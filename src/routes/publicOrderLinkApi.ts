import crypto from 'crypto';
import express from 'express';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agents,
  items,
  masters,
  orders,
  orderShareLinks,
  parties,
  pricelists,
  tawkIntegrationSettings,
} from '../db/schema.ts';
import { broadcastDbEvent } from '../lib/realtimeBus.ts';
import {
  computeOrderMetrics,
  formatAgentOrderNumber,
  formatTimestampLabel,
  getItemBaleSizeForMode,
  getLocalIsoDate,
  isValidTawkPropertyId,
  isValidTawkWidgetId,
  normalizeTransportMode,
  parseSubQualities,
  sanitizeTawkTags,
  type OrderLineItem,
  type PublicOrderLinkCatalogItem,
  type PublicOrderLinkContext,
  type PublicOrderRequirementLineInput,
  type PublicOrderSubmissionInput,
  type PublicOrderSubmissionResponse,
  type PublicTawkIntegrationSettings,
} from '../types.ts';
import { formatPartyDisplayName } from '../utils/partyDisplay.ts';
import {
  getTrustedClientIp,
  isRateLimitExceeded,
  recordRateLimitHit,
} from '../lib/rateLimiter.ts';

const router = express.Router();

const TOKEN_REGEX = /^[A-Za-z0-9_-]{24,96}$/;

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  return String(val).trim().slice(0, maxLen);
}

function toFiniteNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function normalizePartyAccountStatus(raw?: string | null): 'Active' | 'Suspended' | 'Inactive' {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (cleaned === 'suspended') return 'Suspended';
  if (cleaned === 'inactive') return 'Inactive';
  return 'Active';
}

interface PricelistItemEntry {
  itemId?: string;
  sku?: string;
  itemName?: string;
  rate?: number;
}

function resolveInternalRate(
  catalogItem: typeof items.$inferSelect,
  partyPricelists: Array<typeof pricelists.$inferSelect>,
  defaultPricelistId: string
): number {
  // Prioritize party's default pricelist, then any other active pricelist assigned to this party
  const sorted = [...partyPricelists].sort((a, b) => {
    if (a.id === defaultPricelistId) return -1;
    if (b.id === defaultPricelistId) return 1;
    return 0;
  });

  const itemSkuLower = (catalogItem.sku || '').trim().toLowerCase();
  const itemNameLower = (catalogItem.name || '').trim().toLowerCase();

  for (const pl of sorted) {
    const plItems = Array.isArray(pl.items) ? (pl.items as PricelistItemEntry[]) : [];
    for (const entry of plItems) {
      if (!entry || typeof entry !== 'object') continue;
      const matched =
        (entry.itemId && entry.itemId === catalogItem.id) ||
        (entry.sku && itemSkuLower && entry.sku.trim().toLowerCase() === itemSkuLower) ||
        (entry.itemName && itemNameLower && entry.itemName.trim().toLowerCase() === itemNameLower);
      if (matched) {
        const rate = toFiniteNum(entry.rate, -1);
        if (rate >= 0) return rate;
      }
    }
  }

  return Math.max(0, toFiniteNum(catalogItem.defaultRate, 0));
}

// =========================================================================
// GET /api/public/order-link/:token
// Returns ONLY linked party's basic identity + active catalog items (NO RATES)
// =========================================================================

router.get('/order-link/:token', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const now = Date.now();
    const clientIp = getTrustedClientIp(req);

    const invalidLimit = isRateLimitExceeded('public_order_link_read', clientIp, {
      path: req.originalUrl,
      method: req.method,
    });
    if (invalidLimit.exceeded) {
      res.setHeader('Retry-After', String(invalidLimit.retryAfterSeconds));
      return res.status(429).json({
        valid: false,
        code: 'RATE_LIMITED',
        error: 'Too many link attempts from your network. Please wait a few minutes and try again.',
        retryAfterSeconds: invalidLimit.retryAfterSeconds,
      });
    }

    const token = clampStr(req.params.token, 128);
    if (!TOKEN_REGEX.test(token)) {
      recordRateLimitHit('public_order_link_read', clientIp);
      return res.status(404).json({
        valid: false,
        code: 'NOT_FOUND',
        error: 'This sales order link is invalid or incomplete. Please check the link shared with you.',
      });
    }

    const linkRows = await db
      .select()
      .from(orderShareLinks)
      .where(eq(orderShareLinks.token, token))
      .limit(1);

    const link = linkRows[0];
    if (!link) {
      recordRateLimitHit('public_order_link_read', clientIp);
      return res.status(404).json({
        valid: false,
        code: 'NOT_FOUND',
        error: 'This sales order link is invalid or has been removed.',
      });
    }

    if (link.revoked) {
      return res.status(410).json({
        valid: false,
        code: 'REVOKED',
        error:
          'This sales order link has been revoked by the Thakur Handloom office. Please request a fresh link.',
      });
    }

    if (new Date(link.expiresAt).getTime() <= now) {
      return res.status(410).json({
        valid: false,
        code: 'EXPIRED',
        error:
          'This sales order link has expired. Please contact the Thakur Handloom office for a new link.',
      });
    }

    const partyRows = await db
      .select({
        id: parties.id,
        name: parties.name,
        code: parties.code,
        city: parties.city,
        cityCode: parties.cityCode,
        contactName: parties.contactName,
        accountStatus: parties.accountStatus,
        preferredTransport: parties.preferredTransport,
        bookingStation: parties.bookingStation,
      })
      .from(parties)
      .where(eq(parties.id, link.partyId))
      .limit(1);

    const party = partyRows[0];
    if (!party) {
      return res.status(404).json({
        valid: false,
        code: 'PARTY_NOT_FOUND',
        error: 'The buyer account linked to this order form could not be found.',
      });
    }

    const partyStatus = normalizePartyAccountStatus(party.accountStatus);
    if (partyStatus === 'Suspended' || partyStatus === 'Inactive') {
      return res.status(403).json({
        valid: false,
        code: 'PARTY_INACTIVE',
        error: `This buyer account is currently ${partyStatus}. Please contact the Thakur Handloom office.`,
      });
    }

    // Explicitly project ONLY non-pricing fields (never select defaultRate or pricelists)
    const [rawItems, transportRows] = await Promise.all([
      db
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
        .where(eq(items.catalogVisible, true))
        .orderBy(asc(items.name)),
      db
        .select({ name: masters.name, status: masters.status })
        .from(masters)
        .where(eq(masters.category, 'Transport'))
        .orderBy(asc(masters.name)),
    ]);

    const catalogItems: PublicOrderLinkCatalogItem[] = rawItems
      .filter((it) => it.itemStatus !== 'Deactivated')
      .map((it) => ({
        id: it.id,
        sku: it.sku,
        itemCode: it.itemCode || it.sku,
        name: it.name,
        displayName: it.displayName || it.name,
        itemBadge: it.itemBadge || '',
        category: it.category || '',
        group: it.group || it.category || '',
        subGroup: it.subGroup || '',
        subQualities: parseSubQualities(it.subGroup),
        fabrics: it.fabrics || '',
        gsm: it.gsm || '',
        unit: it.unit || 'PAIRS',
        baleSizeSmall: Math.max(0, Number(it.baleSizeSmall) || 0),
        baleSizeMedium: Math.max(0, Number(it.baleSizeMedium) || 0),
        baleSizeLarge: Math.max(0, Number(it.baleSizeLarge) || 0),
      }));

    const transports = Array.from(
      new Set(
        transportRows
          .filter((t) => t.status === 'Active' && t.name)
          .map((t) => t.name.trim())
      )
    );

    const payload: PublicOrderLinkContext = {
      valid: true,
      linkId: link.id,
      expiresAt: new Date(link.expiresAt).toISOString(),
      noteForParty: link.noteForParty || '',
      hideRates: true,
      party: {
        id: party.id,
        name: party.name,
        displayName: formatPartyDisplayName(party.name, party.cityCode),
        code: party.code,
        city: party.city || '',
        contactName: party.contactName || '',
        preferredTransport: party.preferredTransport || '',
        bookingStation: party.bookingStation || party.city || '',
      },
      catalogItems,
      transports,
    };

    return res.json(payload);
  } catch (err) {
    console.error('Public order link lookup error:', err);
    return res.status(500).json({
      valid: false,
      code: 'SERVER_ERROR',
      error: 'Unable to load the order form right now. Please try again shortly.',
    });
  }
});

// =========================================================================
// POST /api/public/order-link/:token/submit
// Validates token & party, resolves internal rates server-side, saves Draft SO
// =========================================================================

router.post('/order-link/:token/submit', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const nowMs = Date.now();
    const clientIp = getTrustedClientIp(req);

    const invalidLimit = isRateLimitExceeded('public_order_link_read', clientIp, {
      path: req.originalUrl,
      method: req.method,
    });
    if (invalidLimit.exceeded) {
      res.setHeader('Retry-After', String(invalidLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many invalid attempts from your network. Please wait a few minutes.',
        retryAfterSeconds: invalidLimit.retryAfterSeconds,
      });
    }

    const submitLimit = isRateLimitExceeded('public_order_link_submit', clientIp, {
      path: req.originalUrl,
      method: req.method,
    });
    if (submitLimit.exceeded) {
      res.setHeader('Retry-After', String(submitLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many order submissions in a short time. Please wait a few minutes before sending another.',
        retryAfterSeconds: submitLimit.retryAfterSeconds,
      });
    }

    const token = clampStr(req.params.token, 128);
    if (!TOKEN_REGEX.test(token)) {
      recordRateLimitHit('public_order_link_read', clientIp);
      return res.status(404).json({ error: 'Invalid sales order link.' });
    }

    const body = (req.body || {}) as PublicOrderSubmissionInput;
    const rawLines = Array.isArray(body.lineItems) ? body.lineItems : [];
    if (rawLines.length === 0) {
      return res.status(400).json({ error: 'Please add at least one item or requirement row.' });
    }
    if (rawLines.length > 60) {
      return res.status(400).json({ error: 'Maximum 60 requirement lines allowed per submission.' });
    }

    const contactName = clampStr(body.contactName, 80);
    const contactPhone = clampStr(body.contactPhone, 30);
    const poRef = clampStr(body.poRef, 60);
    const dueDate = clampStr(body.dueDate, 20);
    const priority = body.priority === 'Urgent' ? 'Urgent' : 'Normal';
    const transport = clampStr(body.transport, 100);
    const transportMode = normalizeTransportMode(body.transportMode);
    const bookingStation = clampStr(body.bookingStation, 100);
    const generalNotes = clampStr(body.notes, 450);

    const result = await db.transaction(async (tx) => {
      const linkRows = await tx
        .select()
        .from(orderShareLinks)
        .where(eq(orderShareLinks.token, token))
        .limit(1);

      const link = linkRows[0];
      if (!link) {
        recordRateLimitHit('public_order_link_read', clientIp);
        return { errorStatus: 404 as const, errorMessage: 'This sales order link is invalid or has been removed.' };
      }

      if (link.revoked) {
        return {
          errorStatus: 410 as const,
          errorMessage: 'This sales order link has been revoked by the mill office.',
        };
      }

      if (new Date(link.expiresAt).getTime() <= nowMs) {
        return {
          errorStatus: 410 as const,
          errorMessage: 'This sales order link has expired. Please request a fresh link.',
        };
      }

      const partyRows = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, link.partyId))
        .limit(1);

      const party = partyRows[0];
      if (!party) {
        return { errorStatus: 404 as const, errorMessage: 'Linked buyer party was not found.' };
      }

      const partyStatus = normalizePartyAccountStatus(party.accountStatus);
      if (partyStatus === 'Suspended' || partyStatus === 'Inactive') {
        return {
          errorStatus: 403 as const,
          errorMessage: `This party account is currently ${partyStatus}. Please contact the Thakur Handloom office.`,
        };
      }

      const [allCatalogRows, activePricelistRows] = await Promise.all([
        tx.select().from(items),
        tx.select().from(pricelists).where(eq(pricelists.status, 'Active')),
      ]);

      const catalogById = new Map(allCatalogRows.map((c) => [c.id, c]));
      const partyPricelists = activePricelistRows.filter((pl) => {
        const ids = Array.isArray(pl.partyIds) ? pl.partyIds : [];
        return pl.id === party.defaultPricelistId || ids.includes(party.id);
      });

      const constructedLines: OrderLineItem[] = [];
      const lineSummary: PublicOrderSubmissionResponse['lineSummary'] = [];
      const customLineNotes: string[] = [];
      let totalBales = 0;

      for (let i = 0; i < rawLines.length; i += 1) {
        const row: PublicOrderRequirementLineInput = rawLines[i];
        const kind = row?.kind === 'custom' ? 'custom' : 'catalog';
        const orderedQty = Math.round(toFiniteNum(row?.orderedQty, 0) * 100) / 100;
        if (!Number.isFinite(orderedQty) || orderedQty <= 0 || orderedQty > 1_000_000) {
          return {
            errorStatus: 400 as const,
            errorMessage: `Line #${i + 1}: Please enter a valid quantity greater than 0.`,
          };
        }

        const shade = clampStr(row?.shade, 60, 'Natural') || 'Natural';
        const subQuality = clampStr(row?.subQuality, 60);
        const lineRemarks = clampStr(row?.remarks, 180);
        const rawBales = toFiniteNum(row?.bales, 0);
        const bales = rawBales > 0 && rawBales <= 10_000 ? Math.round(rawBales * 100) / 100 : undefined;

        if (kind === 'catalog') {
          const itemId = clampStr(row?.itemId, 128);
          const catalogItem = catalogById.get(itemId);
          if (!catalogItem) {
            return {
              errorStatus: 400 as const,
              errorMessage: `Line #${i + 1}: Selected catalog item was not found.`,
            };
          }
          if (catalogItem.itemStatus === 'Deactivated' || catalogItem.catalogVisible === false) {
            return {
              errorStatus: 400 as const,
              errorMessage: `Line #${i + 1}: "${catalogItem.displayName || catalogItem.name}" is currently unavailable for ordering.`,
            };
          }

          const internalRate = resolveInternalRate(
            catalogItem,
            partyPricelists,
            party.defaultPricelistId || ''
          );
          const unit = clampStr(row?.unit, 24, catalogItem.unit || 'PAIRS') || catalogItem.unit || 'PAIRS';
          const baleSize = getItemBaleSizeForMode(
            {
              baleSizeSmall: catalogItem.baleSizeSmall,
              baleSizeMedium: catalogItem.baleSizeMedium,
              baleSizeLarge: catalogItem.baleSizeLarge,
            },
            transportMode
          );
          const resolvedAltQty = bales;
          if (resolvedAltQty) totalBales += resolvedAltQty;

          const itemLabel = catalogItem.displayName || catalogItem.name;
          constructedLines.push({
            itemId: catalogItem.id,
            sku: catalogItem.itemCode || catalogItem.sku,
            itemName: itemLabel,
            ...(subQuality ? { subQuality } : {}),
            shade,
            unit,
            orderedQty,
            dispatchedQty: 0,
            ...(resolvedAltQty ? { altQty: resolvedAltQty, altUnit: 'Bales' } : {}),
            ...(baleSize > 0 ? { baleSize } : {}),
            ...(lineRemarks ? { settlementNote: lineRemarks } : {}),
            rate: internalRate,
            amount: Math.round(orderedQty * internalRate * 100) / 100,
          });

          lineSummary.push({
            itemName: itemLabel,
            ...(subQuality ? { subQuality } : {}),
            shade,
            unit,
            orderedQty,
            ...(resolvedAltQty ? { bales: resolvedAltQty } : {}),
            isCustom: false,
            ...(lineRemarks ? { remarks: lineRemarks } : {}),
          });

          if (lineRemarks) {
            customLineNotes.push(`${itemLabel}: ${lineRemarks}`);
          }
        } else {
          // Custom / Free-Text Requirement Row
          const customName = clampStr(row?.itemName, 140);
          if (!customName) {
            return {
              errorStatus: 400 as const,
              errorMessage: `Line #${i + 1}: Please describe your custom requirement.`,
            };
          }
          const unit = clampStr(row?.unit, 24, 'PAIRS') || 'PAIRS';
          if (bales) totalBales += bales;

          constructedLines.push({
            itemId: '',
            sku: 'CUSTOM',
            itemName: `[Custom] ${customName}`,
            ...(subQuality ? { subQuality } : {}),
            shade,
            unit,
            orderedQty,
            dispatchedQty: 0,
            ...(bales ? { altQty: bales, altUnit: 'Bales' } : {}),
            ...(lineRemarks ? { settlementNote: lineRemarks } : {}),
            rate: 0,
            amount: 0,
          });

          lineSummary.push({
            itemName: customName,
            ...(subQuality ? { subQuality } : {}),
            shade,
            unit,
            orderedQty,
            ...(bales ? { bales } : {}),
            isCustom: true,
            ...(lineRemarks ? { remarks: lineRemarks } : {}),
          });

          customLineNotes.push(
            `Custom Req: ${customName}${subQuality ? ` (${subQuality})` : ''} · ${orderedQty} ${unit}${
              lineRemarks ? ` — ${lineRemarks}` : ''
            }`
          );
        }
      }

      const metrics = computeOrderMetrics(
        constructedLines,
        false,
        { type: 'percent', value: 0 },
        { transportCharges: 0, roundOff: 0 }
      );

      // Link party's assigned agent if active
      let linkedAgent: typeof agents.$inferSelect | null = null;
      let agentOrderNumber = '';
      const now = new Date();

      if (party.agentId) {
        const agRows = await tx
          .select()
          .from(agents)
          .where(eq(agents.id, party.agentId))
          .limit(1);
        if (agRows[0]) {
          linkedAgent = agRows[0];
          const agentSeq = Math.max(1, linkedAgent.nextOrderSeq || 1);
          agentOrderNumber = formatAgentOrderNumber(
            linkedAgent.code || linkedAgent.name,
            agentSeq
          );
          await tx
            .update(agents)
            .set({ nextOrderSeq: agentSeq + 1, updatedAt: now })
            .where(eq(agents.id, linkedAgent.id));
        }
      }

      const orderId = `so_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const randomSuffix = String(crypto.randomInt(10000, 99999));
      const globalOrderNumber = `DRF-${randomSuffix}`;
      const partyOrderNumber = `${party.code || 'PTY'}-DRF`;
      const orderDate = getLocalIsoDate(now);
      const timestampLabel = formatTimestampLabel();
      const displayPartyName = formatPartyDisplayName(party.name, party.cityCode);

      const submitterLabel = contactName
        ? `${contactName} (${party.name} · Shared Link)`
        : `${party.name} (Shared Link)`;

      const noteSegments: string[] = ['[Submitted via Shared Order Link]'];
      if (contactName || contactPhone) {
        noteSegments.push(
          `Party Contact: ${[contactName, contactPhone].filter(Boolean).join(' · ')}`
        );
      }
      if (generalNotes) {
        noteSegments.push(`Party Remarks: ${generalNotes}`);
      }
      if (customLineNotes.length > 0) {
        noteSegments.push(`Item Notes: ${customLineNotes.join(' | ')}`);
      }
      const combinedNotes = noteSegments.join(' · ').slice(0, 600);

      const [insertedOrder] = await tx
        .insert(orders)
        .values({
          id: orderId,
          globalOrderNumber,
          partyOrderNumber,
          agentOrderNumber,
          partyId: party.id,
          partyName: displayPartyName,
          partyCode: party.code,
          partyPortalGmail: party.portalGmail || '',
          portalEnabled: party.portalEnabled,
          agentId: linkedAgent?.id || party.agentId || '',
          agentName: linkedAgent?.name || party.agentName || '',
          agentPortalGmail: linkedAgent?.portalGmail || party.agentPortalGmail || '',
          agentPortalEnabled: linkedAgent
            ? linkedAgent.approvalStatus === 'Active' && linkedAgent.portalEnabled
            : party.agentPortalEnabled,
          submittedByAgentId: '',
          submittedByAgentName: '',
          poRef,
          orderDate,
          dueDate,
          priority,
          status: 'Draft',
          productionStage: 'Pending Approval',
          transport: transport || party.preferredTransport || '',
          transportMode,
          bookingStation: bookingStation || party.bookingStation || party.city || '',
          lrNumber: '',
          invoiceNumber: '',
          baleCount: Math.round(totalBales * 100) / 100,
          toleranceClosed: false,
          paymentTerms: 'Net 30 Days',
          notes: combinedNotes,
          placedByRole: 'client',
          placedByName: submitterLabel.slice(0, 120),
          lineItems: metrics.lineItems,
          totalOrderedQty: metrics.totalOrderedQty,
          totalDispatchedQty: 0,
          subtotal: metrics.subtotal,
          discountType: metrics.discountType,
          discountValue: metrics.discountValue,
          discountAmount: metrics.discountAmount,
          gstAmount: metrics.gstAmount,
          transportCharges: metrics.transportCharges,
          roundOff: metrics.roundOff,
          totalAmount: metrics.totalAmount,
          timeline: [
            {
              label: 'Party Requirement Submitted via Shared Order Link',
              timestamp: timestampLabel,
              actor: submitterLabel.slice(0, 100),
            },
          ],
          messages: [],
          ownerUid: link.createdByUid || '',
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await tx
        .update(orderShareLinks)
        .set({
          submissionCount: sql`${orderShareLinks.submissionCount} + 1`,
          lastSubmittedAt: now,
          lastOrderNumber: globalOrderNumber,
          updatedAt: now,
        })
        .where(and(eq(orderShareLinks.id, link.id), eq(orderShareLinks.revoked, false)));

      return {
        errorStatus: null,
        response: {
          submitted: true as const,
          orderId: insertedOrder.id,
          globalOrderNumber: insertedOrder.globalOrderNumber,
          partyOrderNumber: insertedOrder.partyOrderNumber,
          partyName: displayPartyName,
          orderDate: insertedOrder.orderDate,
          dueDate: insertedOrder.dueDate,
          totalLines: lineSummary.length,
          totalOrderedQty: metrics.totalOrderedQty,
          status: 'Draft' as const,
          lineSummary,
        } satisfies PublicOrderSubmissionResponse,
      };
    });

    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ error: result.errorMessage });
    }

    recordRateLimitHit('public_order_link_submit', clientIp);
    broadcastDbEvent(['orders', 'orderShareLinks']);

    return res.status(201).json(result.response);
  } catch (err) {
    console.error('Public order link submit error:', err);
    return res.status(500).json({
      error: 'Unable to submit your requirement right now. Please try again shortly.',
    });
  }
});

// =========================================================================
// Public Read-Only Tawk.to Config (Non-Secret Widget Projection Only)
// =========================================================================
router.get('/integrations/tawk', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(tawkIntegrationSettings)
      .where(eq(tawkIntegrationSettings.id, 'default'))
      .limit(1);

    const row = rows[0];
    const propertyId = String(row?.propertyId || '').trim();
    const widgetId = String(row?.widgetId || '').trim();
    const isValid =
      Boolean(row?.enabled) &&
      row?.enablePublicOrderForm !== false &&
      isValidTawkPropertyId(propertyId) &&
      isValidTawkWidgetId(widgetId);

    const payload: PublicTawkIntegrationSettings = isValid
      ? {
          enabled: true,
          propertyId,
          widgetId,
          enableClientPortals: row.enableClientPortals !== false,
          enablePublicOrderForm: true,
          autoIdentify: row.autoIdentify !== false,
          defaultTags: sanitizeTawkTags(row.defaultTags),
        }
      : {
          enabled: false,
          propertyId: '',
          widgetId: '',
          enableClientPortals: false,
          enablePublicOrderForm: false,
          autoIdentify: false,
          defaultTags: [],
        };

    res.setHeader('Cache-Control', 'no-store');
    return res.json(payload);
  } catch (err) {
    console.error('Public Tawk.to config error:', err);
    return res.json({
      enabled: false,
      propertyId: '',
      widgetId: '',
      enableClientPortals: false,
      enablePublicOrderForm: false,
      autoIdentify: false,
      defaultTags: [],
    } satisfies PublicTawkIntegrationSettings);
  }
});

export default router;
