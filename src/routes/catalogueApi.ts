import crypto from 'crypto';
import express from 'express';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  accessPolicies,
  catalogueShareLinks,
  itemCataloguePhotos,
  items,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest, type CallerIdentity } from '../middleware/auth.ts';
import { broadcastDbEvent } from '../lib/realtimeBus.ts';
import {
  consumeRateLimit,
  getTrustedClientIp,
  isRateLimitExceeded,
  recordRateLimitHit,
} from '../lib/rateLimiter.ts';
import {
  getRolePolicyDocId,
  getUserPolicyDocId,
  parseSubQualities,
  type CatalogueShareLinkRecord,
  type ItemCataloguePhoto,
  type PublicCatalogueContext,
  type PublicCatalogueItem,
} from '../types.ts';

const router = express.Router();

const TOKEN_REGEX = /^[A-Za-z0-9_-]{24,96}$/;
const PHOTO_ID_REGEX = /^catphoto_[0-9]+_[a-f0-9]{12,16}$/;
const MAX_PHOTOS_PER_ITEM = 20;
const MAX_IMAGE_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB decoded binary cap
const SIGNED_MEDIA_TTL_SECONDS = 12 * 60 * 60; // 12 hours

const ALLOWED_IMAGE_MIME_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// Process-scoped signing key derived from environment secret (never hardcoded)
const MEDIA_SIGNING_SECRET = crypto
  .createHash('sha256')
  .update(
    `${process.env.SESSION_SECRET || ''}:${process.env.DATABASE_URL || ''}:orderbook_catalogue_media_v1:${crypto
      .randomBytes(16)
      .toString('hex')}`
  )
  .digest();

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function sanitizeFileName(raw: unknown, fallbackExt: string): string {
  const cleaned = clampStr(raw, 120)
    .replace(/[^a-zA-Z0-9._\- ]+/g, '_')
    .trim();
  if (!cleaned) return `design${fallbackExt}`;
  return cleaned;
}

function verifyImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function signPhotoMediaUrl(photoId: string, updatedAt?: Date | null): string {
  const exp = Math.floor(Date.now() / 1000) + SIGNED_MEDIA_TTL_SECONDS;
  const payload = `${photoId}:${exp}`;
  const sig = crypto
    .createHmac('sha256', MEDIA_SIGNING_SECRET)
    .update(payload)
    .digest('hex')
    .slice(0, 32);
  const v = updatedAt ? `&v=${updatedAt.getTime()}` : '';
  return `/api/catalogue/media/${encodeURIComponent(photoId)}?exp=${exp}&sig=${sig}${v}`;
}

function verifySignedPhotoMediaParams(photoId: string, expRaw: unknown, sigRaw: unknown): boolean {
  const exp = Number(expRaw);
  const sig = typeof sigRaw === 'string' ? sigRaw.trim() : '';
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!/^[a-f0-9]{32}$/.test(sig)) return false;
  const expected = crypto
    .createHmac('sha256', MEDIA_SIGNING_SECRET)
    .update(`${photoId}:${exp}`)
    .digest('hex')
    .slice(0, 32);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function resolveCanManageItems(caller: CallerIdentity): Promise<boolean> {
  if (!caller.isStaff) return false;
  if (caller.isSuperAdmin) return true;

  const userPolicyId = getUserPolicyDocId(caller.email);
  const governedType =
    caller.role === 'admin'
      ? 'manager'
      : caller.role === 'data_operator'
      ? 'staff'
      : 'client';
  const rolePolicyId = getRolePolicyDocId(governedType);
  const rows = await db
    .select()
    .from(accessPolicies)
    .where(inArray(accessPolicies.id, [userPolicyId, rolePolicyId]));

  const userPolicy = rows.find((r) => r.id === userPolicyId);
  const rolePolicy = rows.find((r) => r.id === rolePolicyId);
  const effectivePolicy = userPolicy || rolePolicy;

  if (!effectivePolicy) {
    return caller.isAdminOrAbove;
  }
  const limitations = (effectivePolicy.limitations || {}) as Record<string, unknown>;
  if (limitations.readOnlyMode === true) {
    return false;
  }
  const powers = (effectivePolicy.powers || {}) as Record<string, unknown>;
  if (typeof powers.canManageItems === 'boolean') {
    return powers.canManageItems;
  }
  return caller.isAdminOrAbove;
}

function mapPhotoMetadata(
  row: {
    id: string;
    itemId: string;
    caption: string;
    sortOrder: number;
    isCover: boolean;
    mimeType: string;
    fileName: string;
    byteSize: number;
    uploadedByName: string;
    createdAt: Date;
    updatedAt: Date;
  },
  imageUrl: string
): ItemCataloguePhoto {
  return {
    id: row.id,
    itemId: row.itemId,
    caption: row.caption,
    sortOrder: row.sortOrder,
    isCover: row.isCover,
    mimeType: row.mimeType,
    fileName: row.fileName,
    byteSize: row.byteSize,
    imageUrl,
    uploadedByName: row.uploadedByName || undefined,
    createdAt: row.createdAt ? row.createdAt.toISOString() : undefined,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
  };
}

function mapShareLinkRow(row: typeof catalogueShareLinks.$inferSelect): CatalogueShareLinkRecord {
  return {
    id: row.id,
    token: row.token,
    label: row.label,
    noteForVisitors: row.noteForVisitors,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revoked: Boolean(row.revoked),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    revokedByName: row.revokedByName || undefined,
    viewCount: row.viewCount || 0,
    lastViewedAt: row.lastViewedAt ? row.lastViewedAt.toISOString() : null,
    createdByName: row.createdByName || '',
    createdByEmail: row.createdByEmail || '',
    createdAt: row.createdAt.toISOString(),
  };
}

// =========================================================================
// 1. PUBLIC SHAREABLE CATALOGUE ENDPOINTS (NO LOGIN — STRICTLY NO PRICES)
// =========================================================================

async function resolveActiveShareLink(token: string) {
  const rows = await db
    .select()
    .from(catalogueShareLinks)
    .where(eq(catalogueShareLinks.token, token))
    .limit(1);
  return rows[0] || null;
}

router.get('/public/catalogue/:token', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const clientIp = getTrustedClientIp(req);
    const limit = isRateLimitExceeded('public_catalogue_read', clientIp, {
      path: req.originalUrl,
      method: req.method,
    });
    if (limit.exceeded) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      return res.status(429).json({
        valid: false,
        code: 'RATE_LIMITED',
        error: 'Too many requests from your network. Please wait a moment and try again.',
      });
    }

    const token = clampStr(req.params.token, 128);
    if (!TOKEN_REGEX.test(token)) {
      recordRateLimitHit('public_catalogue_read', clientIp);
      return res.status(404).json({
        valid: false,
        code: 'NOT_FOUND',
        error: 'This design catalogue link is invalid or incomplete.',
      });
    }

    const link = await resolveActiveShareLink(token);
    if (!link) {
      recordRateLimitHit('public_catalogue_read', clientIp);
      return res.status(404).json({
        valid: false,
        code: 'NOT_FOUND',
        error: 'This design catalogue link could not be found.',
      });
    }

    if (link.revoked) {
      return res.status(410).json({
        valid: false,
        code: 'REVOKED',
        error: 'This catalogue link has been revoked by Thakur Handloom. Please request an updated link.',
      });
    }

    if (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now()) {
      return res.status(410).json({
        valid: false,
        code: 'EXPIRED',
        error: 'This catalogue link has expired. Please contact Thakur Handloom for a fresh link.',
      });
    }

    // Increment visit counter asynchronously (non-blocking if transient failure)
    db.update(catalogueShareLinks)
      .set({
        viewCount: sql`${catalogueShareLinks.viewCount} + 1`,
        lastViewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(catalogueShareLinks.id, link.id))
      .catch(() => {});

    // Strictly select ONLY non-commercial visual & specification columns (NO defaultRate)
    const visibleItems = await db
      .select({
        id: items.id,
        sku: items.sku,
        itemCode: items.itemCode,
        name: items.name,
        displayName: items.displayName,
        itemBadge: items.itemBadge,
        category: items.category,
        group: items.group,
        subGroup: items.subGroup,
        fabrics: items.fabrics,
        gsm: items.gsm,
        unit: items.unit,
        baleSizeSmall: items.baleSizeSmall,
        baleSizeMedium: items.baleSizeMedium,
        baleSizeLarge: items.baleSizeLarge,
        itemStatus: items.itemStatus,
      })
      .from(items)
      .where(and(eq(items.catalogVisible, true), ne(items.itemStatus, 'Deactivated')))
      .orderBy(asc(items.name));

    const itemIds = visibleItems.map((it) => it.id);
    const photoRows =
      itemIds.length > 0
        ? await db
            .select({
              id: itemCataloguePhotos.id,
              itemId: itemCataloguePhotos.itemId,
              caption: itemCataloguePhotos.caption,
              sortOrder: itemCataloguePhotos.sortOrder,
              isCover: itemCataloguePhotos.isCover,
              mimeType: itemCataloguePhotos.mimeType,
              fileName: itemCataloguePhotos.fileName,
              byteSize: itemCataloguePhotos.byteSize,
              uploadedByName: itemCataloguePhotos.uploadedByName,
              createdAt: itemCataloguePhotos.createdAt,
              updatedAt: itemCataloguePhotos.updatedAt,
            })
            .from(itemCataloguePhotos)
            .where(inArray(itemCataloguePhotos.itemId, itemIds))
            .orderBy(desc(itemCataloguePhotos.isCover), asc(itemCataloguePhotos.sortOrder), asc(itemCataloguePhotos.createdAt))
        : [];

    const photosByItem = new Map<string, ItemCataloguePhoto[]>();
    for (const p of photoRows) {
      const v = p.updatedAt ? `?v=${p.updatedAt.getTime()}` : '';
      const url = `/api/public/catalogue/${encodeURIComponent(token)}/photo/${encodeURIComponent(p.id)}${v}`;
      const mapped = mapPhotoMetadata(p, url);
      const list = photosByItem.get(p.itemId) || [];
      list.push(mapped);
      photosByItem.set(p.itemId, list);
    }

    const publicItems: PublicCatalogueItem[] = visibleItems.map((it) => ({
      id: it.id,
      sku: it.sku,
      itemCode: it.itemCode,
      name: it.name,
      displayName: it.displayName || it.name,
      itemBadge: it.itemBadge || '',
      category: it.category || '',
      group: it.group || '',
      subGroup: it.subGroup || '',
      subQualities: parseSubQualities(it.subGroup),
      fabrics: it.fabrics || '',
      gsm: it.gsm || '',
      unit: it.unit || 'Mtr',
      baleSizeSmall: it.baleSizeSmall || 0,
      baleSizeMedium: it.baleSizeMedium || 0,
      baleSizeLarge: it.baleSizeLarge || 0,
      itemStatus: it.itemStatus || 'Active',
      photos: photosByItem.get(it.id) || [],
    }));

    const payload: PublicCatalogueContext = {
      valid: true,
      linkId: link.id,
      label: link.label || 'Design Catalogue',
      noteForVisitors: link.noteForVisitors || '',
      expiresAt: link.expiresAt ? link.expiresAt.toISOString() : null,
      items: publicItems,
    };

    return res.json(payload);
  } catch (error) {
    console.error('Public catalogue fetch error:', error);
    return res.status(500).json({
      valid: false,
      code: 'SERVER_ERROR',
      error: 'Unable to load the design catalogue right now. Please try again shortly.',
    });
  }
});

router.get('/public/catalogue/:token/photo/:photoId', async (req, res) => {
  try {
    const token = clampStr(req.params.token, 128);
    const photoId = clampStr(req.params.photoId, 80);

    if (!TOKEN_REGEX.test(token) || !PHOTO_ID_REGEX.test(photoId)) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    const link = await resolveActiveShareLink(token);
    if (!link || link.revoked || (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now())) {
      return res.status(410).json({ error: 'Catalogue link is no longer active.' });
    }

    const rows = await db
      .select({
        mimeType: itemCataloguePhotos.mimeType,
        imageBase64: itemCataloguePhotos.imageBase64,
        itemId: itemCataloguePhotos.itemId,
        updatedAt: itemCataloguePhotos.updatedAt,
      })
      .from(itemCataloguePhotos)
      .where(eq(itemCataloguePhotos.id, photoId))
      .limit(1);

    const photo = rows[0];
    if (!photo) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    // Verify parent item is still catalogue-visible & active
    const parentRows = await db
      .select({ id: items.id })
      .from(items)
      .where(
        and(
          eq(items.id, photo.itemId),
          eq(items.catalogVisible, true),
          ne(items.itemStatus, 'Deactivated')
        )
      )
      .limit(1);

    if (parentRows.length === 0) {
      return res.status(404).json({ error: 'Photo not available.' });
    }

    const etag = `"cat-${photoId}-${photo.updatedAt ? photo.updatedAt.getTime() : 0}"`;
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const mime = ALLOWED_IMAGE_MIME_TYPES[photo.mimeType] ? photo.mimeType : 'image/jpeg';
    const buf = Buffer.from(photo.imageBase64, 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch (error) {
    console.error('Public catalogue photo fetch error:', error);
    return res.status(500).json({ error: 'Unable to load photo.' });
  }
});

// =========================================================================
// 2. SIGNED AUTHENTICATED PHOTO MEDIA DELIVERY
// =========================================================================

router.get('/catalogue/media/:photoId', async (req, res) => {
  try {
    const photoId = clampStr(req.params.photoId, 80);
    if (!PHOTO_ID_REGEX.test(photoId)) {
      return res.status(400).json({ error: 'Invalid photo identifier.' });
    }

    if (!verifySignedPhotoMediaParams(photoId, req.query.exp, req.query.sig)) {
      return res.status(403).json({ error: 'Photo link expired or invalid.' });
    }

    const rows = await db
      .select({
        mimeType: itemCataloguePhotos.mimeType,
        imageBase64: itemCataloguePhotos.imageBase64,
        updatedAt: itemCataloguePhotos.updatedAt,
      })
      .from(itemCataloguePhotos)
      .where(eq(itemCataloguePhotos.id, photoId))
      .limit(1);

    const photo = rows[0];
    if (!photo) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    const etag = `"cat-${photoId}-${photo.updatedAt ? photo.updatedAt.getTime() : 0}"`;
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const mime = ALLOWED_IMAGE_MIME_TYPES[photo.mimeType] ? photo.mimeType : 'image/jpeg';
    const buf = Buffer.from(photo.imageBase64, 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.send(buf);
  } catch (error) {
    console.error('Authenticated catalogue media error:', error);
    return res.status(500).json({ error: 'Unable to load photo.' });
  }
});

// =========================================================================
// 3. AUTHENTICATED CATALOGUE READS (STAFF, CLIENT & AGENT PORTALS — NO PRICES)
// =========================================================================

router.get('/catalogue/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const includeHiddenForStaff = caller.isStaff && req.query.includeHidden === 'true';

    const whereClause = includeHiddenForStaff
      ? ne(items.itemStatus, 'Deactivated')
      : and(eq(items.catalogVisible, true), ne(items.itemStatus, 'Deactivated'));

    // Strictly omit defaultRate from visual catalogue responses
    const itemRows = await db
      .select({
        id: items.id,
        sku: items.sku,
        itemCode: items.itemCode,
        name: items.name,
        displayName: items.displayName,
        itemBadge: items.itemBadge,
        category: items.category,
        group: items.group,
        subGroup: items.subGroup,
        fabrics: items.fabrics,
        gsm: items.gsm,
        unit: items.unit,
        baleSizeSmall: items.baleSizeSmall,
        baleSizeMedium: items.baleSizeMedium,
        baleSizeLarge: items.baleSizeLarge,
        itemStatus: items.itemStatus,
        catalogVisible: items.catalogVisible,
      })
      .from(items)
      .where(whereClause)
      .orderBy(asc(items.name));

    const itemIds = itemRows.map((it) => it.id);
    const photoRows =
      itemIds.length > 0
        ? await db
            .select({
              id: itemCataloguePhotos.id,
              itemId: itemCataloguePhotos.itemId,
              caption: itemCataloguePhotos.caption,
              sortOrder: itemCataloguePhotos.sortOrder,
              isCover: itemCataloguePhotos.isCover,
              mimeType: itemCataloguePhotos.mimeType,
              fileName: itemCataloguePhotos.fileName,
              byteSize: itemCataloguePhotos.byteSize,
              uploadedByName: itemCataloguePhotos.uploadedByName,
              createdAt: itemCataloguePhotos.createdAt,
              updatedAt: itemCataloguePhotos.updatedAt,
            })
            .from(itemCataloguePhotos)
            .where(inArray(itemCataloguePhotos.itemId, itemIds))
            .orderBy(desc(itemCataloguePhotos.isCover), asc(itemCataloguePhotos.sortOrder), asc(itemCataloguePhotos.createdAt))
        : [];

    const photosByItem = new Map<string, ItemCataloguePhoto[]>();
    for (const p of photoRows) {
      const mapped = mapPhotoMetadata(p, signPhotoMediaUrl(p.id, p.updatedAt));
      const list = photosByItem.get(p.itemId) || [];
      list.push(mapped);
      photosByItem.set(p.itemId, list);
    }

    const result = itemRows.map((it) => ({
      id: it.id,
      sku: it.sku,
      itemCode: it.itemCode,
      name: it.name,
      displayName: it.displayName || it.name,
      itemBadge: it.itemBadge || '',
      category: it.category || '',
      group: it.group || '',
      subGroup: it.subGroup || '',
      subQualities: parseSubQualities(it.subGroup),
      fabrics: it.fabrics || '',
      gsm: it.gsm || '',
      unit: it.unit || 'Mtr',
      baleSizeSmall: it.baleSizeSmall || 0,
      baleSizeMedium: it.baleSizeMedium || 0,
      baleSizeLarge: it.baleSizeLarge || 0,
      itemStatus: it.itemStatus || 'Active',
      ...(includeHiddenForStaff ? { catalogVisible: it.catalogVisible } : {}),
      photos: photosByItem.get(it.id) || [],
    }));

    return res.json({ items: result });
  } catch (error) {
    console.error('Catalogue items read error:', error);
    return res.status(500).json({ error: 'Unable to load item catalogue.' });
  }
});

router.get('/catalogue/items/:itemId/photos', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const itemId = clampStr(req.params.itemId, 120);
    if (!itemId) {
      return res.status(400).json({ error: 'Missing item ID.' });
    }

    const itemRows = await db
      .select({
        id: items.id,
        catalogVisible: items.catalogVisible,
        itemStatus: items.itemStatus,
      })
      .from(items)
      .where(eq(items.id, itemId))
      .limit(1);

    const targetItem = itemRows[0];
    if (!targetItem) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    if (!caller.isStaff && (!targetItem.catalogVisible || targetItem.itemStatus === 'Deactivated')) {
      return res.status(403).json({ error: 'This item is not visible in the catalogue.' });
    }

    const rows = await db
      .select({
        id: itemCataloguePhotos.id,
        itemId: itemCataloguePhotos.itemId,
        caption: itemCataloguePhotos.caption,
        sortOrder: itemCataloguePhotos.sortOrder,
        isCover: itemCataloguePhotos.isCover,
        mimeType: itemCataloguePhotos.mimeType,
        fileName: itemCataloguePhotos.fileName,
        byteSize: itemCataloguePhotos.byteSize,
        uploadedByName: itemCataloguePhotos.uploadedByName,
        createdAt: itemCataloguePhotos.createdAt,
        updatedAt: itemCataloguePhotos.updatedAt,
      })
      .from(itemCataloguePhotos)
      .where(eq(itemCataloguePhotos.itemId, itemId))
      .orderBy(desc(itemCataloguePhotos.isCover), asc(itemCataloguePhotos.sortOrder), asc(itemCataloguePhotos.createdAt));

    return res.json({
      photos: rows.map((p) => mapPhotoMetadata(p, signPhotoMediaUrl(p.id, p.updatedAt))),
    });
  } catch (error) {
    console.error('Item photos read error:', error);
    return res.status(500).json({ error: 'Unable to load photos for this item.' });
  }
});

// =========================================================================
// 4. STAFF PHOTO & CAPTION MUTATIONS (REQUIRES canManageItems)
// =========================================================================

router.post('/catalogue/items/:itemId/photos', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to manage item catalogue photos.' });
    }

    const uploadLimit = consumeRateLimit('catalogue_photo_upload', `uid:${caller.uid}`, {
      path: req.originalUrl,
      method: req.method,
    });
    if (!uploadLimit.allowed) {
      res.setHeader('Retry-After', String(uploadLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'Photo upload rate limit reached. Please pause briefly before uploading more photos.',
      });
    }

    const itemId = clampStr(req.params.itemId, 120);
    const parentRows = await db
      .select({ id: items.id })
      .from(items)
      .where(eq(items.id, itemId))
      .limit(1);

    if (parentRows.length === 0) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const existingPhotos = await db
      .select({ id: itemCataloguePhotos.id, sortOrder: itemCataloguePhotos.sortOrder })
      .from(itemCataloguePhotos)
      .where(eq(itemCataloguePhotos.itemId, itemId));

    if (existingPhotos.length >= MAX_PHOTOS_PER_ITEM) {
      return res.status(400).json({
        error: `Maximum ${MAX_PHOTOS_PER_ITEM} design photos allowed per item.`,
      });
    }

    const body = req.body as {
      imageDataUrl?: string;
      caption?: string;
      fileName?: string;
      isCover?: boolean;
    };

    const dataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) {
      return res.status(400).json({
        error: 'Invalid image format. Only JPG, PNG, and WEBP design photos are accepted.',
      });
    }

    const mimeType = match[1].toLowerCase();
    const fallbackExt = ALLOWED_IMAGE_MIME_TYPES[mimeType];
    if (!fallbackExt) {
      return res.status(400).json({ error: 'Unsupported image MIME type.' });
    }

    const cleanBase64 = match[2].replace(/\s+/g, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'Uploaded photo is empty.' });
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({
        error: 'Photo exceeds the 3.5 MB compressed size limit. Please upload a smaller image.',
      });
    }
    if (!verifyImageMagicBytes(buffer, mimeType)) {
      return res.status(400).json({
        error: 'Uploaded file contents do not match a valid JPG, PNG, or WEBP image.',
      });
    }

    const caption = clampStr(body.caption, 300, '');
    const fileName = sanitizeFileName(body.fileName, fallbackExt);
    const shouldBeCover = existingPhotos.length === 0 || Boolean(body.isCover);
    const nextSortOrder =
      existingPhotos.length === 0
        ? 0
        : Math.max(...existingPhotos.map((p) => p.sortOrder)) + 1;

    const photoId = `catphoto_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date();

    if (shouldBeCover && existingPhotos.length > 0) {
      await db
        .update(itemCataloguePhotos)
        .set({ isCover: false, updatedAt: now })
        .where(eq(itemCataloguePhotos.itemId, itemId));
    }

    const inserted = await db
      .insert(itemCataloguePhotos)
      .values({
        id: photoId,
        itemId,
        caption,
        sortOrder: nextSortOrder,
        isCover: shouldBeCover,
        mimeType,
        fileName,
        byteSize: buffer.length,
        imageBase64: buffer.toString('base64'),
        uploadedByUid: caller.uid,
        uploadedByName: caller.displayName,
        uploadedByEmail: caller.email,
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: itemCataloguePhotos.id,
        itemId: itemCataloguePhotos.itemId,
        caption: itemCataloguePhotos.caption,
        sortOrder: itemCataloguePhotos.sortOrder,
        isCover: itemCataloguePhotos.isCover,
        mimeType: itemCataloguePhotos.mimeType,
        fileName: itemCataloguePhotos.fileName,
        byteSize: itemCataloguePhotos.byteSize,
        uploadedByName: itemCataloguePhotos.uploadedByName,
        createdAt: itemCataloguePhotos.createdAt,
        updatedAt: itemCataloguePhotos.updatedAt,
      });

    broadcastDbEvent(['items', 'catalogue'], { senderUid: caller.uid });
    const row = inserted[0];
    return res.status(201).json({
      photo: mapPhotoMetadata(row, signPhotoMediaUrl(row.id)),
    });
  } catch (error) {
    console.error('Upload catalogue photo error:', error);
    return res.status(500).json({ error: 'Unable to save design photo.' });
  }
});

router.patch('/catalogue/photos/:photoId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to edit catalogue photos.' });
    }

    const photoId = clampStr(req.params.photoId, 80);
    if (!PHOTO_ID_REGEX.test(photoId)) {
      return res.status(400).json({ error: 'Invalid photo identifier.' });
    }

    const existingRows = await db
      .select({
        id: itemCataloguePhotos.id,
        itemId: itemCataloguePhotos.itemId,
      })
      .from(itemCataloguePhotos)
      .where(eq(itemCataloguePhotos.id, photoId))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    const body = req.body as {
      caption?: string;
      isCover?: boolean;
      sortOrder?: number;
    };

    const now = new Date();
    const updates: Partial<typeof itemCataloguePhotos.$inferInsert> = {
      updatedAt: now,
    };

    if (typeof body.caption === 'string') {
      updates.caption = clampStr(body.caption, 300, '');
    }
    if (typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)) {
      updates.sortOrder = Math.max(0, Math.min(999, Math.round(body.sortOrder)));
    }
    if (body.isCover === true) {
      await db
        .update(itemCataloguePhotos)
        .set({ isCover: false, updatedAt: now })
        .where(eq(itemCataloguePhotos.itemId, existing.itemId));
      updates.isCover = true;
    }

    const updated = await db
      .update(itemCataloguePhotos)
      .set(updates)
      .where(eq(itemCataloguePhotos.id, photoId))
      .returning({
        id: itemCataloguePhotos.id,
        itemId: itemCataloguePhotos.itemId,
        caption: itemCataloguePhotos.caption,
        sortOrder: itemCataloguePhotos.sortOrder,
        isCover: itemCataloguePhotos.isCover,
        mimeType: itemCataloguePhotos.mimeType,
        fileName: itemCataloguePhotos.fileName,
        byteSize: itemCataloguePhotos.byteSize,
        uploadedByName: itemCataloguePhotos.uploadedByName,
        createdAt: itemCataloguePhotos.createdAt,
        updatedAt: itemCataloguePhotos.updatedAt,
      });

    broadcastDbEvent(['items', 'catalogue'], { senderUid: caller.uid });
    const row = updated[0];
    return res.json({
      photo: mapPhotoMetadata(row, signPhotoMediaUrl(row.id, row.updatedAt)),
    });
  } catch (error) {
    console.error('Update catalogue photo error:', error);
    return res.status(500).json({ error: 'Unable to update photo details.' });
  }
});

router.put('/catalogue/photos/:photoId/image', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to edit catalogue photos.' });
    }

    const uploadLimit = consumeRateLimit('catalogue_photo_upload', `uid:${caller.uid}`, {
      path: req.originalUrl,
      method: req.method,
    });
    if (!uploadLimit.allowed) {
      res.setHeader('Retry-After', String(uploadLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'Photo optimization rate limit reached. Please pause briefly and retry.',
      });
    }

    const photoId = clampStr(req.params.photoId, 80);
    if (!PHOTO_ID_REGEX.test(photoId)) {
      return res.status(400).json({ error: 'Invalid photo identifier.' });
    }

    const body = req.body as {
      imageDataUrl?: string;
      fileName?: string;
    };

    const dataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) {
      return res.status(400).json({
        error: 'Invalid image format. Only JPG, PNG, and WEBP design photos are accepted.',
      });
    }

    const mimeType = match[1].toLowerCase();
    const fallbackExt = ALLOWED_IMAGE_MIME_TYPES[mimeType];
    if (!fallbackExt) {
      return res.status(400).json({ error: 'Unsupported image MIME type.' });
    }

    const cleanBase64 = match[2].replace(/\s+/g, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'Optimized photo payload is empty.' });
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: 'Photo exceeds the 3.5 MB compressed size limit.' });
    }
    if (!verifyImageMagicBytes(buffer, mimeType)) {
      return res.status(400).json({
        error: 'Uploaded image bytes do not match a valid JPG, PNG, or WEBP image.',
      });
    }

    const fileName = sanitizeFileName(body.fileName, fallbackExt);
    const now = new Date();

    const updated = await db
      .update(itemCataloguePhotos)
      .set({
        mimeType,
        fileName,
        byteSize: buffer.length,
        imageBase64: buffer.toString('base64'),
        updatedAt: now,
      })
      .where(eq(itemCataloguePhotos.id, photoId))
      .returning({
        id: itemCataloguePhotos.id,
        itemId: itemCataloguePhotos.itemId,
        caption: itemCataloguePhotos.caption,
        sortOrder: itemCataloguePhotos.sortOrder,
        isCover: itemCataloguePhotos.isCover,
        mimeType: itemCataloguePhotos.mimeType,
        fileName: itemCataloguePhotos.fileName,
        byteSize: itemCataloguePhotos.byteSize,
        uploadedByName: itemCataloguePhotos.uploadedByName,
        createdAt: itemCataloguePhotos.createdAt,
        updatedAt: itemCataloguePhotos.updatedAt,
      });

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    broadcastDbEvent(['items', 'catalogue'], { senderUid: caller.uid });
    const row = updated[0];
    return res.json({
      photo: mapPhotoMetadata(row, signPhotoMediaUrl(row.id, row.updatedAt)),
    });
  } catch (error) {
    console.error('Replace catalogue photo image error:', error);
    return res.status(500).json({ error: 'Unable to save optimized photo.' });
  }
});

router.post('/catalogue/items/:itemId/photos/reorder', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to reorder catalogue photos.' });
    }

    const itemId = clampStr(req.params.itemId, 120);
    const photoIds = Array.isArray(req.body?.photoIds)
      ? (req.body.photoIds as unknown[])
          .map((id) => clampStr(id, 80))
          .filter((id) => PHOTO_ID_REGEX.test(id))
      : [];

    if (photoIds.length === 0) {
      return res.status(400).json({ error: 'No photo order provided.' });
    }

    const now = new Date();
    for (let idx = 0; idx < photoIds.length; idx++) {
      await db
        .update(itemCataloguePhotos)
        .set({ sortOrder: idx, updatedAt: now })
        .where(
          and(eq(itemCataloguePhotos.id, photoIds[idx]), eq(itemCataloguePhotos.itemId, itemId))
        );
    }

    broadcastDbEvent(['items', 'catalogue'], { senderUid: caller.uid });
    return res.json({ reordered: true });
  } catch (error) {
    console.error('Reorder catalogue photos error:', error);
    return res.status(500).json({ error: 'Unable to reorder photos.' });
  }
});

router.delete('/catalogue/photos/:photoId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to delete catalogue photos.' });
    }

    const photoId = clampStr(req.params.photoId, 80);
    if (!PHOTO_ID_REGEX.test(photoId)) {
      return res.status(400).json({ error: 'Invalid photo identifier.' });
    }

    const existingRows = await db
      .select({
        id: itemCataloguePhotos.id,
        itemId: itemCataloguePhotos.itemId,
        isCover: itemCataloguePhotos.isCover,
      })
      .from(itemCataloguePhotos)
      .where(eq(itemCataloguePhotos.id, photoId))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Photo not found.' });
    }

    await db.delete(itemCataloguePhotos).where(eq(itemCataloguePhotos.id, photoId));

    // If the deleted photo was cover, automatically promote the next remaining photo
    if (existing.isCover) {
      const remaining = await db
        .select({ id: itemCataloguePhotos.id })
        .from(itemCataloguePhotos)
        .where(eq(itemCataloguePhotos.itemId, existing.itemId))
        .orderBy(asc(itemCataloguePhotos.sortOrder), asc(itemCataloguePhotos.createdAt))
        .limit(1);
      if (remaining[0]) {
        await db
          .update(itemCataloguePhotos)
          .set({ isCover: true, updatedAt: new Date() })
          .where(eq(itemCataloguePhotos.id, remaining[0].id));
      }
    }

    broadcastDbEvent(['items', 'catalogue'], { senderUid: caller.uid });
    return res.json({ deleted: true });
  } catch (error) {
    console.error('Delete catalogue photo error:', error);
    return res.status(500).json({ error: 'Unable to delete photo.' });
  }
});

router.patch('/catalogue/items/:itemId/visibility', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to update catalogue visibility.' });
    }

    const itemId = clampStr(req.params.itemId, 120);
    const catalogVisible = Boolean(req.body?.catalogVisible);
    const updated = await db
      .update(items)
      .set({ catalogVisible, updatedAt: new Date() })
      .where(eq(items.id, itemId))
      .returning({ id: items.id, catalogVisible: items.catalogVisible });

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    broadcastDbEvent(['items', 'catalogue'], { senderUid: caller.uid });
    return res.json({ id: updated[0].id, catalogVisible: updated[0].catalogVisible });
  } catch (error) {
    console.error('Update catalogue visibility error:', error);
    return res.status(500).json({ error: 'Unable to update catalogue visibility.' });
  }
});

// =========================================================================
// 5. STAFF SHAREABLE CATALOGUE LINK MANAGEMENT (REQUIRES canManageItems)
// =========================================================================

router.get('/catalogue/share-links', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to view catalogue share links.' });
    }

    const rows = await db
      .select()
      .from(catalogueShareLinks)
      .orderBy(desc(catalogueShareLinks.createdAt))
      .limit(50);

    return res.json({ links: rows.map(mapShareLinkRow) });
  } catch (error) {
    console.error('List catalogue share links error:', error);
    return res.status(500).json({ error: 'Unable to load catalogue share links.' });
  }
});

router.post('/catalogue/share-links', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to create catalogue share links.' });
    }

    const body = req.body as {
      label?: string;
      noteForVisitors?: string;
      expiresInDays?: number | null;
    };

    const label = clampStr(body.label, 120, 'Thakur Handloom Design Catalogue');
    const noteForVisitors = clampStr(body.noteForVisitors, 360, '');
    const days =
      typeof body.expiresInDays === 'number' && Number.isFinite(body.expiresInDays) && body.expiresInDays > 0
        ? Math.min(365, Math.round(body.expiresInDays))
        : null;

    const now = new Date();
    const expiresAt = days ? new Date(now.getTime() + days * 86400000) : null;
    const id = `catlink_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const token = crypto.randomBytes(24).toString('base64url');

    const inserted = await db
      .insert(catalogueShareLinks)
      .values({
        id,
        token,
        label,
        noteForVisitors,
        expiresAt,
        revoked: false,
        viewCount: 0,
        createdByUid: caller.uid,
        createdByName: caller.displayName,
        createdByEmail: caller.email,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return res.status(201).json({ link: mapShareLinkRow(inserted[0]) });
  } catch (error) {
    console.error('Create catalogue share link error:', error);
    return res.status(500).json({ error: 'Unable to generate catalogue share link.' });
  }
});

router.post('/catalogue/share-links/:id/revoke', requireAuth, async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const allowed = await resolveCanManageItems(caller);
    if (!allowed) {
      return res.status(403).json({ error: 'You do not have permission to revoke catalogue share links.' });
    }

    const id = clampStr(req.params.id, 120);
    const now = new Date();
    const updated = await db
      .update(catalogueShareLinks)
      .set({
        revoked: true,
        revokedAt: now,
        revokedByName: caller.displayName,
        revokedByEmail: caller.email,
        updatedAt: now,
      })
      .where(eq(catalogueShareLinks.id, id))
      .returning();

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Share link not found.' });
    }

    return res.json({ link: mapShareLinkRow(updated[0]) });
  } catch (error) {
    console.error('Revoke catalogue share link error:', error);
    return res.status(500).json({ error: 'Unable to revoke share link.' });
  }
});

export default router;
