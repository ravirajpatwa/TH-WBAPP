import crypto from 'crypto';
import express, { type Response } from 'express';
import { and, asc, desc, eq, getTableColumns, inArray, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  BACKUP_FORMAT_VERSION,
  BACKUP_TABLE_KEYS,
  canonicalizeBackupTablesJson,
  computeBackupCounts,
  type BackupArchive,
  type BackupRestoreMode,
  type BackupTableKey,
  type BackupTablesPayload,
} from '../utils/backupSchema.ts';
import {
  accessPolicies,
  agents,
  attendanceRecords,
  auditLogs,
  baleMovements,
  bookmarkTags,
  counters,
  dispatchAlertLogs,
  dispatchAlertRules,
  dutyAssignments,
  encryptedIntegrationSecrets,
  inboxReadReceipts,
  items,
  loomBundles,
  loomProductionLogs,
  looms,
  manufacturingUnits,
  masters,
  operationChats,
  orderBookmarks,
  orders,
  orderShareLinks,
  packingAllocations,
  packingSlips,
  parties,
  pricelists,
  purchaseOrders,
  purchases,
  reportPresets,
  staffRoles,
  taskLists,
  tasks,
  tawkIntegrationSettings,
  tickets,
  userNotificationPreferences,
  userNotifications,
  userNotes,
  users,
  vendors,
  warpBeams,
} from '../db/schema.ts';
import {
  dispatchUserNotifications,
  extractMentionsFromText,
} from '../lib/notificationDispatcher.ts';
import {
  consumeRateLimit,
  getRateLimiterTelemetry,
  getTrustedClientIp,
} from '../lib/rateLimiter.ts';
import {
  encryptSecretValue,
  getAllowedSecretSlot,
  getEncryptionPosture,
  INTEGRATION_SECRET_SLOTS,
} from '../lib/secretVault.ts';
import {
  buildWorkforceScorecard,
  findWorkforceMasterByEmail,
  hashAttendancePin,
  normalizeAttendanceRow,
  sanitizeMasterRow,
  validateAttendancePinStrength,
} from '../utils/workforceScorecard.ts';
import {
  formatPartyDisplayName,
  normalizeCityCode,
  stripCityCodeSuffix,
  suggestCityCode,
} from '../utils/partyDisplay.ts';
import {
  getOrCreateUserRecord,
  requireAuth,
  type AuthRequest,
  type CallerIdentity,
} from '../middleware/auth.ts';
import {
  broadcastDbEvent,
  broadcastInboxMessageDelta,
  broadcastInboxReadReceipt,
  registerSseClient,
} from '../lib/realtimeBus.ts';
import {
  addDaysIso,
  BOOKMARK_COLOR_KEY_SET,
  BOOTSTRAPPED_ADMIN_EMAIL,
  computeDeliveredOrderQuantities,
  type PackingSlipStakeholder,
  computeNextRecurringDate,
  computeOrderMetrics,
  computePurchaseMetrics,
  emailToStaffDocId,
  formatAgentOrderNumber,
  normalizeItemBadge,
  formatAuditNumber,
  formatDutyNumber,
  formatGlobalOrderNumber,
  formatPartyOrderNumber,
  formatPartyPackingSlipNumber,
  formatPricelistNumber,
  formatPurchaseEntryNumber,
  formatPurchaseOrderNumber,
  formatTimestampLabel,
  formatWarpBeamNumber,
  generateUniqueItemCode,
  DEFAULT_TAWK_INTEGRATION_SETTINGS,
  getLinePendingQty,
  getLineScrappedQty,
  getLocalIsoDate,
  getRolePolicyDocId,
  getUserPolicyDocId,
  type OrderScrapEvent,
  type OrderScrapLineDelta,
  isStaffRole,
  isValidEmailAddress,
  isValidIndianState,
  isValidItemCode,
  isValidPartyGroup,
  isValidPartySubGroupForGroup,
  isValidTawkPropertyId,
  isValidTawkWidgetId,
  sanitizeTawkTags,
  type TawkIntegrationSettings,
  normalizeGmail,
  normalizeIsoDateOnly,
  normalizePackingAllocationMode,
  type OrderDeadlineRevision,
  normalizePartyAccountStatus,
  recomputeOrderStatus,
  serializeSubQualities,
  TASK_LIST_COLORS,
  TASK_PRIORITIES,
  TASK_RECURRENCES,
  type BaleMovement,
  type ManualPackingAllocationInput,
  type OrderLineItem,
  type OrderStatus,
  type PackingAllocation,
  type PackingAllocationInputMode,
  type PackingSlip,
  type PackingSlipLineItem,
  type SalesOrder,
  type StaffRole,
  type TaskBucket,
  type TaskLinkedEntityType,
  type TaskListColor,
  type TaskListScope,
  type TaskPriority,
  type TaskRecurrence,
  type TaskSubtask,
  type TaskTriageAction,
  type UserRole,
} from '../types.ts';
import {
  buildSettlementSummary,
  computeFifoAllocationPlan,
  recomputeOrderAfterAllocations,
  roundQty,
} from '../utils/allocationEngine.ts';

const router = express.Router();

// =========================================================================
// Helpers
// =========================================================================

const GENESIS_AUDIT_HASH = '0'.repeat(64);

const COUNTER_DEFAULTS: Record<string, { nextSeq: number; prefix: string }> = {
  global: { nextSeq: 1001, prefix: 'SO' },
  packing_slip: { nextSeq: 1001, prefix: 'PS' },
  purchase: { nextSeq: 1001, prefix: 'PUR' },
  purchase_order: { nextSeq: 1001, prefix: 'PO' },
  warp_beam: { nextSeq: 1001, prefix: 'BM' },
  pricelist: { nextSeq: 1001, prefix: 'PL' },
  duty_assignment: { nextSeq: 1001, prefix: 'DTY' },
  operation_chat: { nextSeq: 1001, prefix: 'OPS' },
  auditChainHead: { nextSeq: 1, prefix: 'AUD' },
};

function makeSafeId(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex');
  return `${prefix}-${Date.now()}-${rand}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function normalizeUsernameServer(raw: unknown, fallbackSeed = ''): string {
  const clean = (input: string) =>
    input
      .trim()
      .replace(/^@+/, '')
      .toLowerCase()
      .replace(/\s+/g, '.')
      .replace(/[^a-z0-9._-]/g, '')
      .replace(/[._-]{2,}/g, '.')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 32);

  const primary = clean(raw === null || raw === undefined ? '' : String(raw));
  if (primary) return primary;
  return clean(fallbackSeed);
}

function extractMentionsServer(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/(?:^|[\s([{"'])@([a-zA-Z0-9][a-zA-Z0-9._-]{0,31})/g);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const idx = m.lastIndexOf('@');
    const handle = normalizeUsernameServer(m.slice(idx + 1));
    if (handle && !seen.has(handle)) {
      seen.add(handle);
      out.push(handle);
    }
  }
  return out;
}

async function resolveCallerUsername(uid: string, fallbackName: string, email: string): Promise<string> {
  const rows = await db.select({ username: users.username }).from(users).where(eq(users.uid, uid)).limit(1);
  if (rows[0]?.username) return rows[0].username;
  return normalizeUsernameServer(fallbackName, email.split('@')[0] || 'user');
}

function toNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toInt(val: unknown, fallback = 0): number {
  const n = Math.floor(Number(val));
  return Number.isFinite(n) ? n : fallback;
}

function toDateOrNow(val: unknown): Date {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val === 'string' && val.trim()) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (val && typeof val === 'object') {
    const obj = val as { seconds?: number; _seconds?: number };
    const sec = obj.seconds ?? obj._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      return new Date(sec * 1000);
    }
  }
  return new Date();
}

function normalizePartyRow(row: typeof parties.$inferSelect) {
  return {
    ...row,
    cityCode: normalizeCityCode(row.cityCode),
    agentId: row.agentId ?? '',
    creditLimit: Math.max(0, Number(row.creditLimit) || 0),
    creditDays: Math.max(0, Math.floor(Number(row.creditDays) || 0)),
  };
}

function computeAuditSha256(p: {
  id: string;
  auditNumber: string;
  seqNumber: number;
  module: string;
  action: string;
  severity: string;
  entityType: string;
  entityId: string;
  entityRef: string;
  summary: string;
  reason: string;
  changes: Array<{ field: string; before: string; after: string }>;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  prevHash: string;
  createdAtIso: string;
}): string {
  const normalizedChanges = (p.changes || []).map((c) => ({
    field: String(c.field ?? ''),
    before: String(c.before ?? ''),
    after: String(c.after ?? ''),
  }));
  const canonical = JSON.stringify([
    p.id,
    p.auditNumber,
    p.seqNumber,
    p.module,
    p.action,
    p.severity,
    p.entityType,
    p.entityId,
    p.entityRef,
    p.summary,
    p.reason,
    normalizedChanges,
    p.actorUid,
    p.actorName,
    p.actorEmail,
    p.actorRole,
    p.prevHash,
    p.createdAtIso,
  ]);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { message?: string; code?: string; cause?: { message?: string; code?: string } };
  const msg = `${e.message || ''} ${e.cause?.message || ''}`.toLowerCase();
  const code = `${e.code || ''} ${e.cause?.code || ''}`.toUpperCase();
  return (
    msg.includes('connection terminated') ||
    msg.includes('connection refused') ||
    msg.includes('timeout exceeded when trying to connect') ||
    msg.includes('the database system is starting up') ||
    msg.includes('the database system is shutting down') ||
    code.includes('ECONNRESET') ||
    code.includes('EPIPE') ||
    code.includes('ETIMEDOUT') ||
    code.includes('57P01') ||
    code.includes('57P02') ||
    code.includes('57P03')
  );
}

async function handleDbError(res: Response, err: unknown, fallbackMessage: string) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (isTransientDbError(err)) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`${fallbackMessage} (transient SQL reconnect): ${msg}`);
    return res.status(503).json({
      error: 'Database is reconnecting. Please try again in a moment.',
    });
  }
  const pgCode =
    err && typeof err === 'object'
      ? (err as { code?: string; cause?: { code?: string } }).code ||
        (err as { cause?: { code?: string } }).cause?.code
      : undefined;
  if (pgCode === '23505') {
    return res.status(409).json({ error: 'A record with these unique details already exists.' });
  }
  if (pgCode === '23503') {
    return res.status(400).json({ error: 'Referenced record does not exist or is in use.' });
  }
  console.error(fallbackMessage, err instanceof Error ? err.message : err);
  return res.status(500).json({ error: fallbackMessage });
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function assertStaff(caller: CallerIdentity) {
  if (!caller.isStaff) {
    throw new HttpError(403, 'Staff access is required for this operation.');
  }
}

function assertAdmin(caller: CallerIdentity) {
  if (!caller.isAdminOrAbove) {
    throw new HttpError(403, 'Admin or Super Admin access is required.');
  }
}

function assertSuperAdmin(caller: CallerIdentity) {
  if (!caller.isSuperAdmin) {
    throw new HttpError(403, 'Super Admin authority is required.');
  }
}

async function getNextCounterTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  counterId: string
): Promise<{ seq: number; prefix: string }> {
  const def = COUNTER_DEFAULTS[counterId] || { nextSeq: 1001, prefix: 'DOC' };
  const rows = await tx
    .select()
    .from(counters)
    .where(eq(counters.id, counterId))
    .for('update')
    .limit(1);

  const now = new Date();
  if (rows.length === 0) {
    await tx
      .insert(counters)
      .values({
        id: counterId,
        nextSeq: def.nextSeq + 1,
        prefix: def.prefix,
        lastHash: '',
        updatedAt: now,
      })
      .onConflictDoNothing();
    return { seq: def.nextSeq, prefix: def.prefix };
  }

  const current = rows[0];
  const seq = Math.max(1, current.nextSeq || def.nextSeq);
  const prefix = current.prefix || def.prefix;
  await tx
    .update(counters)
    .set({ nextSeq: seq + 1, updatedAt: now })
    .where(eq(counters.id, counterId));

  return { seq, prefix };
}

async function recomputePricelistPortalArraysTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
) {
  const [allParties, allPricelists] = await Promise.all([
    tx.select().from(parties),
    tx.select().from(pricelists),
  ]);
  const partyMap = new Map(allParties.map((p) => [p.id, p]));
  const now = new Date();

  for (const pl of allPricelists) {
    const pids = Array.isArray(pl.partyIds) ? pl.partyIds : [];
    const nextPartyIds: string[] = [];
    const nextPartyNames: string[] = [];
    const nextPartyGmails = new Set<string>();
    const nextAgentGmails = new Set<string>();

    for (const pid of pids) {
      const p = partyMap.get(pid);
      if (!p) continue;
      nextPartyIds.push(p.id);
      nextPartyNames.push(formatPartyDisplayName(p.name, p.cityCode));
      if (p.portalEnabled && p.portalGmail) {
        nextPartyGmails.add(normalizeGmail(p.portalGmail));
      }
      if (p.agentPortalEnabled && p.agentPortalGmail) {
        nextAgentGmails.add(normalizeGmail(p.agentPortalGmail));
      }
    }

    await tx
      .update(pricelists)
      .set({
        partyIds: nextPartyIds,
        partyNames: nextPartyNames,
        partyPortalGmails: Array.from(nextPartyGmails),
        agentPortalGmails: Array.from(nextAgentGmails),
        updatedAt: now,
      })
      .where(eq(pricelists.id, pl.id));
  }
}

async function syncPurchaseOrderReceiptTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  poId: string
) {
  const cleanId = poId.trim();
  if (!cleanId) return;
  const poRows = await tx
    .select()
    .from(purchaseOrders)
    .where(eq(purchaseOrders.id, cleanId))
    .limit(1);
  if (poRows.length === 0) return;
  const po = poRows[0];
  if (po.status === 'Cancelled' || po.status === 'Draft') return;

  const linked = await tx
    .select()
    .from(purchases)
    .where(eq(purchases.purchaseOrderId, cleanId));

  const receivedQty = linked.reduce((acc, p) => acc + toNum(p.totalQuantity), 0);
  const orderedQty = toNum(po.totalQuantity);
  let nextStatus = po.status;
  if (receivedQty <= 0) {
    nextStatus = 'Issued';
  } else if (orderedQty > 0 && receivedQty >= orderedQty * 0.98) {
    nextStatus = 'Completed';
  } else {
    nextStatus = 'Partially Received';
  }

  if (nextStatus !== po.status) {
    await tx
      .update(purchaseOrders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(purchaseOrders.id, cleanId));
  }
}

const INTERNAL_BATCH_SUBREQUEST = Symbol('internalBatchSubrequest');

type InternalBatchRequest = AuthRequest & {
  [INTERNAL_BATCH_SUBREQUEST]?: boolean;
};

// All routes below require verified Firebase Auth ID token or signed WhatsApp/ClientCode session token
router.use((req: AuthRequest, res, next) => {
  if ((req as InternalBatchRequest)[INTERNAL_BATCH_SUBREQUEST]) {
    return next();
  }
  return requireAuth(req, res, next);
});

const BULK_WRITE_PATH_PATTERN =
  /^\/(?:parties\/bulk-import|items\/bulk-import|attendance\/bulk|loom-production-logs\/batch|manufacturing-units\/batch|backup\/restore|migrate-from-firestore)(?:\/|$)/;

// Server-wide per-user rate limiting & bot/bulk-entry burst throttling across all /api/db/* routes
router.use((req: AuthRequest, res, next) => {
  if (
    req.path === '/events' ||
    (req as InternalBatchRequest)[INTERNAL_BATCH_SUBREQUEST]
  ) {
    return next();
  }
  const actorKey = req.caller?.uid
    ? `uid:${req.caller.uid}`
    : getTrustedClientIp(req);
  const method = req.method.toUpperCase();
  const isBatchRead = method === 'POST' && req.path === '/batch-read';
  const isMutation =
    !isBatchRead && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';

  if (isMutation && BULK_WRITE_PATH_PATTERN.test(req.path)) {
    const bulkCheck = consumeRateLimit('bulk_import_writes', actorKey, {
      path: req.originalUrl,
      method,
    });
    if (!bulkCheck.allowed) {
      res.setHeader('Retry-After', String(bulkCheck.retryAfterSeconds));
      return res.status(429).json({
        error:
          'Bulk operation rate limit reached. Please pause briefly before running another batch import.',
        retryAfterSeconds: bulkCheck.retryAfterSeconds,
      });
    }
  }

  const tier = isMutation ? 'api_mutations' : 'api_reads';
  const check = consumeRateLimit(tier, actorKey, {
    path: req.originalUrl,
    method,
  });
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSeconds));
    return res.status(429).json({
      error: isMutation
        ? 'Write rate limit exceeded. Slow down automated or rapid submissions and retry shortly.'
        : 'Too many API read requests in a short window. Please retry in a few seconds.',
      retryAfterSeconds: check.retryAfterSeconds,
    });
  }
  return next();
});

// Strict read-only allowlist for POST /api/db/batch-read (excludes streams, exports, and mutations)
const ALLOWED_BATCH_READ_PATH_PATTERN =
  /^\/(?:collections\/[a-zA-Z0-9_-]+|counters\/[a-zA-Z0-9_-]+|packing-allocations|operation-chats|inbox\/read-receipts|report-presets|notes|notifications(?:\/preferences)?|order-share-links|integrations\/tawk|dispatch-alerts\/(?:rules|logs)|workforce\/me|auth\/role)(?:\?[a-zA-Z0-9_=&.,:%+-]*)?$/;

const MAX_BATCH_READ_PATHS = 50;
const BATCH_READ_CONCURRENCY = 6;

function dispatchInternalBatchRead(
  parentReq: AuthRequest,
  subPath: string
): Promise<{ status: number; data?: unknown; error?: string }> {
  return new Promise((resolve) => {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(subPath, 'http://internal.local');
    } catch {
      resolve({ status: 400, error: 'Invalid batch read path.' });
      return;
    }

    const queryObj: Record<string, string> = {};
    parsedUrl.searchParams.forEach((value, key) => {
      queryObj[key] = value;
    });

    let statusCode = 200;
    let settled = false;

    const finalize = (payload: unknown) => {
      if (settled) return;
      settled = true;
      if (statusCode >= 400) {
        const errMsg =
          payload &&
          typeof payload === 'object' &&
          'error' in payload &&
          typeof (payload as { error: unknown }).error === 'string'
            ? (payload as { error: string }).error
            : `Request failed (${statusCode})`;
        resolve({ status: statusCode, error: errMsg });
      } else {
        resolve({ status: statusCode, data: payload });
      }
    };

    const subReq = {
      method: 'GET',
      url: subPath,
      originalUrl: `/api/db${subPath}`,
      baseUrl: '/api/db',
      path: parsedUrl.pathname,
      query: queryObj,
      params: {},
      headers: parentReq.headers,
      ip: parentReq.ip,
      socket: parentReq.socket,
      caller: parentReq.caller,
      [INTERNAL_BATCH_SUBREQUEST]: true,
    } as unknown as InternalBatchRequest;

    const subRes = {
      get statusCode() {
        return statusCode;
      },
      set statusCode(code: number) {
        statusCode = code;
      },
      status(code: number) {
        statusCode = code;
        return this;
      },
      setHeader() {
        return this;
      },
      getHeader() {
        return undefined;
      },
      removeHeader() {
        return this;
      },
      set() {
        return this;
      },
      header() {
        return this;
      },
      type() {
        return this;
      },
      json(payload: unknown) {
        finalize(payload);
        return this;
      },
      send(payload: unknown) {
        finalize(payload);
        return this;
      },
      sendStatus(code: number) {
        statusCode = code;
        finalize(null);
        return this;
      },
      end(payload?: unknown) {
        finalize(payload ?? null);
        return this;
      },
    } as unknown as Response;

    try {
      (router as unknown as (req: unknown, res: unknown, done: (err?: unknown) => void) => void)(
        subReq,
        subRes,
        (err?: unknown) => {
          if (settled) return;
          if (err) {
            statusCode = 500;
            finalize({
              error: err instanceof Error ? err.message : 'Batch sub-request failed.',
            });
          } else {
            statusCode = 404;
            finalize({ error: 'Read endpoint not found.' });
          }
        }
      );
    } catch (err) {
      statusCode = 500;
      finalize({
        error: err instanceof Error ? err.message : 'Batch sub-request failed.',
      });
    }
  });
}

// Batched read-only endpoint: coalesces startup and post-away multi-collection loads into 1 HTTP request
router.post('/batch-read', async (req: AuthRequest, res) => {
  try {
    const rawPaths = Array.isArray(req.body?.paths) ? req.body.paths : null;
    if (!rawPaths || rawPaths.length === 0) {
      throw new HttpError(400, 'Provide at least one read path in paths[].');
    }
    if (rawPaths.length > MAX_BATCH_READ_PATHS) {
      throw new HttpError(
        400,
        `Batch read is capped at ${MAX_BATCH_READ_PATHS} paths per request.`
      );
    }

    const uniquePaths: string[] = [];
    const seen = new Set<string>();
    for (const item of rawPaths) {
      if (typeof item !== 'string') continue;
      const clean = item.trim();
      if (!clean || clean.length > 260) continue;
      if (!ALLOWED_BATCH_READ_PATH_PATTERN.test(clean)) {
        throw new HttpError(400, `Path is not permitted in batch-read: ${clean.slice(0, 80)}`);
      }
      if (!seen.has(clean)) {
        seen.add(clean);
        uniquePaths.push(clean);
      }
    }

    if (uniquePaths.length === 0) {
      throw new HttpError(400, 'No valid read paths provided.');
    }

    const results: Record<string, { status: number; data?: unknown; error?: string }> = {};
    let cursor = 0;

    const worker = async () => {
      while (cursor < uniquePaths.length) {
        const idx = cursor++;
        const targetPath = uniquePaths[idx];
        results[targetPath] = await dispatchInternalBatchRead(req, targetPath);
      }
    };

    const workerCount = Math.min(BATCH_READ_CONCURRENCY, uniquePaths.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    return res.json({ results });
  } catch (err) {
    return handleDbError(res, err, 'Failed to execute batched read.');
  }
});

// Authenticated SSE stream fallback for real-time updates (primary channel is /ws/realtime)
router.get('/events', (req: AuthRequest, res) => {
  const caller = req.caller!;
  registerSseClient(caller, res);
});

// =========================================================================
// Auth & Profile Routes
// =========================================================================

router.get('/auth/role', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    return res.json({ role: caller.role, isStaff: caller.isStaff });
  } catch (err) {
    return handleDbError(res, err, 'Failed to resolve user role.');
  }
});

router.post('/auth/ensure-profile', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = req.body as {
      requestedPortal?: string;
      companyName?: string;
      currency?: string;
    };

    // Bootstrap root Super Admin in staff_roles if not yet present
    if (caller.email === BOOTSTRAPPED_ADMIN_EMAIL && caller.emailVerified) {
      const staffId = emailToStaffDocId(caller.email);
      const now = new Date();
      await db
        .insert(staffRoles)
        .values({
          id: staffId,
          email: caller.email,
          displayName: caller.displayName,
          role: 'super_admin',
          active: true,
          department: 'Executive & Ownership',
          notes: 'Primary root Super Admin account (protected).',
          assignedByUid: caller.uid,
          assignedByEmail: caller.email,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }

    const requestedPortal = body?.requestedPortal || 'staff';
    const resolvedRole: UserRole =
      requestedPortal === 'client' ||
      requestedPortal === 'vendor' ||
      requestedPortal === 'agent'
        ? 'client'
        : isStaffRole(caller.role)
        ? caller.role
        : 'client';

    const profile = await getOrCreateUserRecord({
      uid: caller.uid,
      email: caller.email,
      displayName: caller.displayName,
      role: resolvedRole,
      companyName: body?.companyName || 'Thakur Handloom',
      currency: body?.currency === 'USD' ? 'USD' : 'INR',
    });

    return res.json(profile);
  } catch (err) {
    return handleDbError(res, err, 'Failed to ensure user profile.');
  }
});

router.patch('/users/me', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const { companyName, currency, username, displayName } = req.body as {
      companyName?: string;
      currency?: string;
      username?: string;
      displayName?: string;
    };
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (companyName !== undefined) {
      patch.companyName = clampStr(companyName, 120);
    }
    if (currency !== undefined) {
      patch.currency = currency === 'USD' ? 'USD' : 'INR';
    }
    if (displayName !== undefined) {
      const cleanName = clampStr(displayName, 120);
      if (cleanName) patch.displayName = cleanName;
    }
    if (username !== undefined) {
      const normalized = normalizeUsernameServer(username);
      if (username.trim() && normalized.length < 2) {
        throw new HttpError(400, 'Username must be at least 2 characters (letters, numbers, ., _, -).');
      }
      patch.username = normalized;
    }
    const [updated] = await db
      .update(users)
      .set(patch)
      .where(eq(users.uid, caller.uid))
      .returning();

    return res.json(updated || { ok: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to update profile.');
  }
});

// =========================================================================
// Counters Read Route
// =========================================================================

router.get('/counters/:id', async (req: AuthRequest, res) => {
  try {
    const id = clampStr(req.params.id, 60);
    const def = COUNTER_DEFAULTS[id];
    if (!def) {
      return res.status(404).json({ error: 'Unknown counter.' });
    }
    const rows = await db
      .select()
      .from(counters)
      .where(eq(counters.id, id))
      .limit(1);
    const row = rows[0];
    return res.json({
      id,
      nextSeq: row ? row.nextSeq : def.nextSeq,
      nextGlobalSeq: row ? row.nextSeq : def.nextSeq,
      prefix: row ? row.prefix : def.prefix,
      updatedAt: row?.updatedAt ?? null,
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to load counter.');
  }
});

// =========================================================================
// Tenant-Isolated Collection Read Routes
// =========================================================================

router.get('/collections/:name', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const name = String(req.params.name || '');
    const portal = String(req.query.portal || 'auto');
    const isAgentPortal = portal === 'agent';
    const cleanEmail = caller.email;

    switch (name) {
      case 'users': {
        if (caller.isAdminOrAbove) {
          const rows = await db.select().from(users);
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(users)
          .where(eq(users.uid, caller.uid));
        return res.json(rows);
      }

      case 'staffRoles': {
        if (caller.isStaff) {
          const rows = await db.select().from(staffRoles);
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(staffRoles)
          .where(eq(staffRoles.email, cleanEmail));
        return res.json(rows);
      }

      case 'accessPolicies': {
        if (caller.isSuperAdmin) {
          const rows = await db.select().from(accessPolicies);
          return res.json(rows);
        }
        const userType = String(req.query.userType || 'client');
        const roleDocId = getRolePolicyDocId(userType as Parameters<typeof getRolePolicyDocId>[0]);
        const userDocId = getUserPolicyDocId(cleanEmail);
        const rows = await db
          .select()
          .from(accessPolicies)
          .where(inArray(accessPolicies.id, [roleDocId, userDocId]));
        return res.json(rows);
      }

      case 'agents': {
        if (caller.isStaff) {
          const rows = await db.select().from(agents);
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(agents)
          .where(eq(agents.portalGmail, cleanEmail));
        return res.json(rows);
      }

      case 'parties': {
        if (caller.isStaff && portal === 'staff') {
          const rows = await db.select().from(parties);
          return res.json(rows.map(normalizePartyRow));
        }
        if (caller.isStaff && portal === 'auto') {
          const rows = await db.select().from(parties);
          return res.json(rows.map(normalizePartyRow));
        }
        if (isAgentPortal) {
          const rows = await db
            .select()
            .from(parties)
            .where(
              and(
                eq(parties.agentPortalEnabled, true),
                eq(parties.agentPortalGmail, cleanEmail)
              )
            );
          return res.json(rows.map(normalizePartyRow));
        }
        if (caller.partyId) {
          const rows = await db
            .select()
            .from(parties)
            .where(eq(parties.id, caller.partyId));
          return res.json(rows.map(normalizePartyRow));
        }
        const rows = await db
          .select()
          .from(parties)
          .where(
            and(
              eq(parties.portalEnabled, true),
              eq(parties.portalGmail, cleanEmail)
            )
          );
        return res.json(rows.map(normalizePartyRow));
      }

      case 'items': {
        if (caller.isStaff && portal !== 'client' && portal !== 'agent') {
          const rows = await db.select().from(items);
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(items)
          .where(
            and(
              eq(items.catalogVisible, true),
              ne(items.itemStatus, 'Deactivated')
            )
          );
        return res.json(rows);
      }

      case 'orders': {
        if (caller.isStaff && portal !== 'client' && portal !== 'agent') {
          const rows = await db.select().from(orders);
          return res.json(rows);
        }
        if (isAgentPortal) {
          const rows = await db
            .select()
            .from(orders)
            .where(
              and(
                eq(orders.agentPortalEnabled, true),
                eq(orders.agentPortalGmail, cleanEmail)
              )
            );
          return res.json(rows);
        }
        if (caller.partyId) {
          const rows = await db
            .select()
            .from(orders)
            .where(eq(orders.partyId, caller.partyId));
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.portalEnabled, true),
              eq(orders.partyPortalGmail, cleanEmail)
            )
          );
        return res.json(rows);
      }

      case 'tickets': {
        if (caller.isStaff && portal !== 'client' && portal !== 'agent') {
          const rows = await db.select().from(tickets);
          return res.json(rows);
        }
        if (isAgentPortal) {
          const rows = await db
            .select()
            .from(tickets)
            .where(
              and(
                eq(tickets.agentPortalEnabled, true),
                eq(tickets.agentPortalGmail, cleanEmail)
              )
            );
          return res.json(rows);
        }
        if (caller.partyId) {
          const rows = await db
            .select()
            .from(tickets)
            .where(eq(tickets.partyId, caller.partyId));
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(tickets)
          .where(
            and(
              eq(tickets.portalEnabled, true),
              eq(tickets.partyPortalGmail, cleanEmail)
            )
          );
        return res.json(rows);
      }

      case 'packingSlips': {
        if (caller.isStaff && portal !== 'client' && portal !== 'agent') {
          const rows = await db.select().from(packingSlips);
          return res.json(rows);
        }
        if (isAgentPortal) {
          const rows = await db
            .select()
            .from(packingSlips)
            .where(
              and(
                eq(packingSlips.agentPortalEnabled, true),
                eq(packingSlips.agentPortalGmail, cleanEmail)
              )
            );
          return res.json(rows);
        }
        if (caller.partyId) {
          const rows = await db
            .select()
            .from(packingSlips)
            .where(eq(packingSlips.partyId, caller.partyId));
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(packingSlips)
          .where(
            and(
              eq(packingSlips.portalEnabled, true),
              eq(packingSlips.partyPortalGmail, cleanEmail)
            )
          );
        return res.json(rows);
      }

      case 'packingAllocations': {
        if (caller.isStaff && portal !== 'client' && portal !== 'agent') {
          const rows = await db
            .select()
            .from(packingAllocations)
            .orderBy(desc(packingAllocations.packingSlipDate), desc(packingAllocations.createdAt));
          return res.json(rows);
        }
        const accessibleOrders = isAgentPortal
          ? await db
              .select({ id: orders.id })
              .from(orders)
              .where(
                and(
                  eq(orders.agentPortalEnabled, true),
                  eq(orders.agentPortalGmail, cleanEmail)
                )
              )
          : caller.partyId
          ? await db
              .select({ id: orders.id })
              .from(orders)
              .where(eq(orders.partyId, caller.partyId))
          : await db
              .select({ id: orders.id })
              .from(orders)
              .where(
                and(
                  eq(orders.portalEnabled, true),
                  eq(orders.partyPortalGmail, cleanEmail)
                )
              );
        const accessibleSlips = isAgentPortal
          ? await db
              .select({ id: packingSlips.id })
              .from(packingSlips)
              .where(
                and(
                  eq(packingSlips.agentPortalEnabled, true),
                  eq(packingSlips.agentPortalGmail, cleanEmail)
                )
              )
          : caller.partyId
          ? await db
              .select({ id: packingSlips.id })
              .from(packingSlips)
              .where(eq(packingSlips.partyId, caller.partyId))
          : await db
              .select({ id: packingSlips.id })
              .from(packingSlips)
              .where(
                and(
                  eq(packingSlips.portalEnabled, true),
                  eq(packingSlips.partyPortalGmail, cleanEmail)
                )
              );
        const orderIds = accessibleOrders.map((r) => r.id);
        const slipIds = accessibleSlips.map((r) => r.id);
        if (orderIds.length === 0 && slipIds.length === 0) {
          return res.json([]);
        }
        const conditions = [];
        if (orderIds.length > 0) conditions.push(inArray(packingAllocations.orderId, orderIds));
        if (slipIds.length > 0) conditions.push(inArray(packingAllocations.packingSlipId, slipIds));
        const rows = await db
          .select()
          .from(packingAllocations)
          .where(conditions.length === 1 ? conditions[0] : or(...conditions))
          .orderBy(desc(packingAllocations.packingSlipDate), desc(packingAllocations.createdAt));
        return res.json(rows);
      }

      case 'baleMovements': {
        if (caller.isStaff && portal !== 'client' && portal !== 'agent') {
          const rows = await db.select().from(baleMovements);
          return res.json(rows);
        }
        if (isAgentPortal) {
          const rows = await db
            .select()
            .from(baleMovements)
            .where(
              and(
                eq(baleMovements.agentPortalEnabled, true),
                eq(baleMovements.agentPortalGmail, cleanEmail)
              )
            );
          return res.json(rows);
        }
        if (caller.partyId) {
          const rows = await db
            .select()
            .from(baleMovements)
            .where(eq(baleMovements.partyId, caller.partyId));
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(baleMovements)
          .where(
            and(
              eq(baleMovements.portalEnabled, true),
              eq(baleMovements.partyPortalGmail, cleanEmail)
            )
          );
        return res.json(rows);
      }

      case 'pricelists': {
        if (caller.isStaff && portal !== 'client' && portal !== 'agent') {
          const rows = await db.select().from(pricelists);
          return res.json(rows);
        }
        const [activeRows, callerPartyRows] = await Promise.all([
          db.select().from(pricelists).where(eq(pricelists.status, 'Active')),
          caller.partyId
            ? db
                .select({ defaultPricelistId: parties.defaultPricelistId })
                .from(parties)
                .where(eq(parties.id, caller.partyId))
                .limit(1)
            : Promise.resolve([]),
        ]);
        const callerDefaultPricelistId = callerPartyRows[0]?.defaultPricelistId || '';
        const catalogRows = await db
          .select({
            id: items.id,
            name: items.name,
            displayName: items.displayName,
            itemStatus: items.itemStatus,
            catalogVisible: items.catalogVisible,
          })
          .from(items);
        const deactivatedIds = new Set<string>();
        const deactivatedNames = new Set<string>();
        for (const c of catalogRows) {
          if (c.itemStatus === 'Deactivated' || c.catalogVisible === false) {
            deactivatedIds.add(c.id);
            if (c.name) deactivatedNames.add(c.name.trim().toLowerCase());
            if (c.displayName) deactivatedNames.add(c.displayName.trim().toLowerCase());
          }
        }
        const filtered = activeRows
          .filter((pl) => {
            if (isAgentPortal) {
              const list = Array.isArray(pl.agentPortalGmails) ? pl.agentPortalGmails : [];
              return list.map((g) => normalizeGmail(g)).includes(cleanEmail);
            }
            if (caller.partyId) {
              const pIds = Array.isArray(pl.partyIds) ? pl.partyIds : [];
              if (
                pIds.includes(caller.partyId) ||
                (callerDefaultPricelistId && pl.id === callerDefaultPricelistId)
              ) {
                return true;
              }
            }
            const list = Array.isArray(pl.partyPortalGmails) ? pl.partyPortalGmails : [];
            return list.map((g) => normalizeGmail(g)).includes(cleanEmail);
          })
          .map((pl) => {
            const rawItems = Array.isArray(pl.items)
              ? (pl.items as Array<{ itemId?: string; quality?: string }>)
              : [];
            const visibleItems = rawItems.filter((it) => {
              if (it.itemId && deactivatedIds.has(it.itemId)) return false;
              const qName = (it.quality || '').trim().toLowerCase();
              if (qName && deactivatedNames.has(qName)) return false;
              return true;
            });
            return { ...pl, items: visibleItems };
          });
        return res.json(filtered);
      }

      case 'masters': {
        if (!caller.isStaff) return res.json([]);
        const rows = await db.select().from(masters);
        return res.json(rows.map((r) => sanitizeMasterRow(r)));
      }

      case 'attendanceRecords': {
        if (!caller.isStaff) {
          const ownWorker = await findWorkforceMasterByEmail(cleanEmail);
          if (!ownWorker) return res.json([]);
          const ownRows = await db
            .select()
            .from(attendanceRecords)
            .where(eq(attendanceRecords.workerId, ownWorker.id))
            .orderBy(desc(attendanceRecords.attendanceDate));
          return res.json(ownRows.map(normalizeAttendanceRow));
        }
        const rows = await db
          .select()
          .from(attendanceRecords)
          .orderBy(desc(attendanceRecords.attendanceDate));
        return res.json(rows.map(normalizeAttendanceRow));
      }

      case 'vendors': {
        if (caller.isStaff && portal !== 'vendor' && portal !== 'client') {
          const rows = await db.select().from(vendors);
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(vendors)
          .where(
            and(
              eq(vendors.portalEnabled, true),
              eq(vendors.portalGmail, cleanEmail)
            )
          );
        return res.json(rows);
      }

      case 'purchases': {
        if (caller.isStaff && portal !== 'vendor' && portal !== 'client') {
          const rows = await db.select().from(purchases);
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(purchases)
          .where(
            and(
              eq(purchases.portalEnabled, true),
              eq(purchases.vendorPortalGmail, cleanEmail)
            )
          );
        return res.json(rows);
      }

      case 'purchaseOrders': {
        if (caller.isStaff && portal !== 'vendor' && portal !== 'client') {
          const rows = await db.select().from(purchaseOrders);
          return res.json(rows);
        }
        const rows = await db
          .select()
          .from(purchaseOrders)
          .where(
            and(
              eq(purchaseOrders.portalEnabled, true),
              eq(purchaseOrders.vendorPortalGmail, cleanEmail)
            )
          );
        return res.json(rows);
      }

      case 'manufacturingUnits': {
        if (!caller.isStaff) return res.json([]);
        const rows = await db.select().from(manufacturingUnits);
        return res.json(rows);
      }

      case 'looms': {
        if (!caller.isStaff) return res.json([]);
        const rows = await db.select().from(looms);
        return res.json(rows);
      }

      case 'loomBundles': {
        if (!caller.isStaff) return res.json([]);
        const rows = await db.select().from(loomBundles);
        return res.json(rows);
      }

      case 'loomProductionLogs': {
        if (!caller.isStaff) return res.json([]);
        const rows = await db.select().from(loomProductionLogs);
        return res.json(rows);
      }

      case 'warpBeams': {
        if (!caller.isStaff) return res.json([]);
        const rows = await db.select().from(warpBeams);
        return res.json(rows);
      }

      case 'dutyAssignments': {
        if (caller.isStaff) {
          const rows = await db.select().from(dutyAssignments);
          return res.json(rows);
        }
        const all = await db.select().from(dutyAssignments);
        return res.json(
          all.filter(
            (d) =>
              Array.isArray(d.taggedEmails) &&
              d.taggedEmails.map((e) => normalizeGmail(e)).includes(cleanEmail)
          )
        );
      }

      case 'auditLogs': {
        if (!caller.isSuperAdmin) {
          return res.json([]);
        }
        const maxRows = Math.max(1, Math.min(2000, toInt(req.query.limit, 1000)));
        const rows = await db
          .select()
          .from(auditLogs)
          .orderBy(desc(auditLogs.seqNumber))
          .limit(maxRows);
        return res.json(rows);
      }

      case 'taskLists': {
        await ensureStarterTaskLists(caller);
        const personalCondition = and(
          eq(taskLists.scope, 'personal'),
          or(eq(taskLists.ownerUid, caller.uid), eq(taskLists.ownerEmail, cleanEmail))
        );
        const rows = await db
          .select()
          .from(taskLists)
          .where(
            caller.isStaff
              ? or(eq(taskLists.scope, 'shared'), personalCondition)
              : personalCondition
          )
          .orderBy(asc(taskLists.scope), asc(taskLists.sortOrder), asc(taskLists.createdAt));
        return res.json(rows);
      }

      case 'tasks': {
        const personalCondition = and(
          eq(tasks.scope, 'personal'),
          or(eq(tasks.ownerUid, caller.uid), eq(tasks.ownerEmail, cleanEmail))
        );
        const rows = await db
          .select()
          .from(tasks)
          .where(
            caller.isStaff
              ? or(eq(tasks.scope, 'shared'), personalCondition)
              : personalCondition
          )
          .orderBy(asc(tasks.status), asc(tasks.dueDate), desc(tasks.createdAt));
        return res.json(rows);
      }

      default:
        return res.status(404).json({ error: `Unknown collection: ${name}` });
    }
  } catch (err) {
    return handleDbError(res, err, 'Failed to fetch records.');
  }
});

// =========================================================================
// Staff Roles & Access Policies
// =========================================================================

router.post('/staff-roles', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = req.body as {
      email?: string;
      username?: string;
      displayName?: string;
      role?: StaffRole;
      active?: boolean;
      department?: string;
      notes?: string;
    };
    const cleanEmail = normalizeGmail(body.email || '');
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      throw new HttpError(400, 'Please enter a valid email address.');
    }
    const targetRole: StaffRole =
      body.role === 'super_admin' || body.role === 'admin'
        ? body.role
        : 'data_operator';

    if (
      (targetRole === 'super_admin' || targetRole === 'admin') &&
      !caller.isSuperAdmin
    ) {
      throw new HttpError(403, 'Only Super Admin can assign Admin or Super Admin roles.');
    }
    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL && targetRole !== 'super_admin') {
      throw new HttpError(400, 'The primary root Super Admin role cannot be downgraded.');
    }

    const staffId = emailToStaffDocId(cleanEmail);
    const now = new Date();
    const displayName = clampStr(body.displayName || cleanEmail.split('@')[0], 120);
    const username = normalizeUsernameServer(body.username, displayName || cleanEmail.split('@')[0]);
    const record = {
      id: staffId,
      email: cleanEmail,
      username,
      displayName,
      role: targetRole,
      active: cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL ? true : Boolean(body.active ?? true),
      department: clampStr(body.department, 80),
      notes: clampStr(body.notes, 300),
      assignedByUid: caller.uid,
      assignedByEmail: caller.email,
      createdAt: now,
      updatedAt: now,
    };

    const [saved] = await db
      .insert(staffRoles)
      .values(record)
      .onConflictDoUpdate({
        target: staffRoles.id,
        set: {
          username: record.username,
          displayName: record.displayName,
          role: record.role,
          active: record.active,
          department: record.department,
          notes: record.notes,
          assignedByUid: record.assignedByUid,
          assignedByEmail: record.assignedByEmail,
          updatedAt: now,
        },
      })
      .returning();

    return res.json(saved);
  } catch (err) {
    return handleDbError(res, err, 'Failed to save staff role.');
  }
});

router.patch('/staff-roles/:id/toggle', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const rows = await db.select().from(staffRoles).where(eq(staffRoles.id, id)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Staff assignment not found.');
    const existing = rows[0];
    if (existing.email === BOOTSTRAPPED_ADMIN_EMAIL) {
      throw new HttpError(400, 'Primary root Super Admin cannot be deactivated.');
    }
    if (existing.role !== 'data_operator' && !caller.isSuperAdmin) {
      throw new HttpError(403, 'Only Super Admin can toggle Admin or Super Admin access.');
    }
    const active = Boolean(req.body?.active);
    const [updated] = await db
      .update(staffRoles)
      .set({ active, updatedAt: new Date() })
      .where(eq(staffRoles.id, id))
      .returning();
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update staff role status.');
  }
});

router.delete('/staff-roles/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const rows = await db.select().from(staffRoles).where(eq(staffRoles.id, id)).limit(1);
    if (rows.length === 0) return res.json({ deleted: true });
    const existing = rows[0];
    if (existing.email === BOOTSTRAPPED_ADMIN_EMAIL) {
      throw new HttpError(400, 'Primary root Super Admin cannot be removed.');
    }
    if (existing.role !== 'data_operator' && !caller.isSuperAdmin) {
      throw new HttpError(403, 'Only Super Admin can remove Admin or Super Admin roles.');
    }
    await db.delete(staffRoles).where(eq(staffRoles.id, id));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete staff role.');
  }
});

router.post('/access-policies', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);
    const body = req.body as Record<string, unknown>;
    const scope = body.scope === 'user' ? 'user' : 'role';
    const userType = clampStr(body.userType, 30, 'client');
    const targetKey =
      scope === 'user'
        ? normalizeGmail(String(body.targetKey || ''))
        : userType;
    const policyId =
      scope === 'user'
        ? getUserPolicyDocId(targetKey)
        : getRolePolicyDocId(userType as Parameters<typeof getRolePolicyDocId>[0]);
    const now = new Date();
    const record = {
      id: policyId,
      scope,
      targetKey,
      targetLabel: clampStr(body.targetLabel || targetKey, 120),
      userType,
      enabled: body.enabled !== false,
      allowedModules: Array.isArray(body.allowedModules)
        ? body.allowedModules.map((m) => String(m))
        : [],
      powers: (body.powers && typeof body.powers === 'object' ? body.powers : {}) as Record<
        string,
        boolean
      >,
      limitations:
        body.limitations && typeof body.limitations === 'object'
          ? {
              ...(body.limitations as Record<string, unknown>),
              hideRatesAndValuesInReports: Boolean(
                (body.limitations as Record<string, unknown>).hideRatesAndValuesInReports
              ),
            }
          : {},
      notes: clampStr(body.notes, 300),
      updatedByUid: caller.uid,
      updatedByEmail: caller.email,
      createdAt: now,
      updatedAt: now,
    };

    const [saved] = await db
      .insert(accessPolicies)
      .values(record)
      .onConflictDoUpdate({
        target: accessPolicies.id,
        set: {
          targetLabel: record.targetLabel,
          userType: record.userType,
          enabled: record.enabled,
          allowedModules: record.allowedModules,
          powers: record.powers,
          limitations: record.limitations,
          notes: record.notes,
          updatedByUid: record.updatedByUid,
          updatedByEmail: record.updatedByEmail,
          updatedAt: now,
        },
      })
      .returning();

    return res.json(saved);
  } catch (err) {
    return handleDbError(res, err, 'Failed to save access policy.');
  }
});

router.delete('/access-policies/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);
    await db
      .delete(accessPolicies)
      .where(eq(accessPolicies.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete access policy.');
  }
});

// =========================================================================
// Agents & Agent -> Party Hierarchy Routes
// =========================================================================

router.post('/agents/self-signup', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = req.body as Record<string, unknown>;
    const cleanGmail = caller.email;
    const existing = await db
      .select()
      .from(agents)
      .where(eq(agents.portalGmail, cleanGmail))
      .limit(1);
    if (existing.length > 0) {
      return res.json(existing[0]);
    }
    const name = clampStr(body.name || caller.displayName, 120);
    if (!name) throw new HttpError(400, 'Agent name is required.');
    const codeSeed = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'AGT';
    const id = makeSafeId('agent');
    const now = new Date();
    const [created] = await db
      .insert(agents)
      .values({
        id,
        name,
        code: `AGT-${codeSeed}`,
        phone: clampStr(body.phone, 30),
        city: clampStr(body.city, 80),
        territory: clampStr(body.territory, 100),
        portalGmail: cleanGmail,
        portalEnabled: false,
        approvalStatus: 'Pending',
        commissionPct: 0,
        nextOrderSeq: 1,
        notes: 'Self-registered via Agent Portal.',
        ownerUid: caller.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to register agent profile.');
  }
});

router.post('/agents', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = req.body as Record<string, unknown>;
    const name = clampStr(body.name, 120);
    if (!name) throw new HttpError(400, 'Agent name is required.');
    const portalGmail = normalizeGmail(String(body.portalGmail || ''));
    const codeSeed = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'AGT';
    const code = clampStr(body.code || `AGT-${codeSeed}`, 24).toUpperCase();
    const id = makeSafeId('agent');
    const now = new Date();
    const assignedPartyIds = Array.isArray(body.assignedPartyIds)
      ? body.assignedPartyIds.map((p) => String(p)).filter(Boolean)
      : [];

    const created = await db.transaction(async (tx) => {
      const [agent] = await tx
        .insert(agents)
        .values({
          id,
          name,
          code,
          username: normalizeUsernameServer(body.username, name),
          phone: clampStr(body.phone, 30),
          city: clampStr(body.city, 80),
          territory: clampStr(body.territory, 100),
          portalGmail,
          portalEnabled: Boolean(body.portalEnabled && portalGmail),
          approvalStatus: clampStr(body.approvalStatus, 20, 'Active'),
          commissionPct: Math.max(0, Math.min(100, toNum(body.commissionPct, 0))),
          nextOrderSeq: Math.max(1, toInt(body.nextOrderSeq, 1)),
          notes: clampStr(body.notes, 400),
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const effectiveEnabled = agent.approvalStatus === 'Active' && agent.portalEnabled && Boolean(agent.portalGmail);
      for (const partyId of assignedPartyIds) {
        const patch = {
          agentId: agent.id,
          agentName: agent.name,
          agentPortalGmail: agent.portalGmail,
          agentPortalEnabled: effectiveEnabled,
          updatedAt: now,
        };
        await tx.update(parties).set(patch).where(eq(parties.id, partyId));
        await tx.update(orders).set(patch).where(eq(orders.partyId, partyId));
        await tx.update(tickets).set(patch).where(eq(tickets.partyId, partyId));
        await tx.update(packingSlips).set(patch).where(eq(packingSlips.partyId, partyId));
        await tx.update(baleMovements).set(patch).where(eq(baleMovements.partyId, partyId));
      }
      if (assignedPartyIds.length > 0) {
        await recomputePricelistPortalArraysTx(tx);
      }
      return agent;
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create agent.');
  }
});

router.put('/agents/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const agentId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const portalGmail = normalizeGmail(String(body.portalGmail || ''));
    const approvalStatus = clampStr(body.approvalStatus, 20, 'Active');
    const portalEnabled = Boolean(body.portalEnabled && portalGmail);
    const name = clampStr(body.name, 120);
    if (!name) throw new HttpError(400, 'Agent name is required.');
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const [agent] = await tx
        .update(agents)
        .set({
          name,
          code: clampStr(body.code, 24).toUpperCase(),
          username: normalizeUsernameServer(body.username, name),
          phone: clampStr(body.phone, 30),
          city: clampStr(body.city, 80),
          territory: clampStr(body.territory, 100),
          portalGmail,
          portalEnabled,
          approvalStatus,
          commissionPct: Math.max(0, Math.min(100, toNum(body.commissionPct, 0))),
          notes: clampStr(body.notes, 400),
          updatedAt: now,
        })
        .where(eq(agents.id, agentId))
        .returning();

      if (!agent) throw new HttpError(404, 'Agent not found.');

      const effectiveEnabled = agent.approvalStatus === 'Active' && agent.portalEnabled && Boolean(agent.portalGmail);
      const assignedPartyIds = Array.isArray(body.assignedPartyIds)
        ? new Set(body.assignedPartyIds.map((p) => String(p)).filter(Boolean))
        : null;

      const currentlyAssigned = await tx
        .select()
        .from(parties)
        .where(eq(parties.agentId, agent.id));

      if (assignedPartyIds) {
        for (const p of currentlyAssigned) {
          if (!assignedPartyIds.has(p.id)) {
            await tx
              .update(parties)
              .set({
                agentId: null,
                agentName: '',
                agentPortalGmail: '',
                agentPortalEnabled: false,
                updatedAt: now,
              })
              .where(eq(parties.id, p.id));
            const clearChild = {
              agentId: '',
              agentName: '',
              agentPortalGmail: '',
              agentPortalEnabled: false,
              updatedAt: now,
            };
            await tx.update(orders).set(clearChild).where(eq(orders.partyId, p.id));
            await tx.update(tickets).set(clearChild).where(eq(tickets.partyId, p.id));
            await tx.update(packingSlips).set(clearChild).where(eq(packingSlips.partyId, p.id));
            await tx.update(baleMovements).set(clearChild).where(eq(baleMovements.partyId, p.id));
          }
        }
        for (const pid of assignedPartyIds) {
          const patch = {
            agentId: agent.id,
            agentName: agent.name,
            agentPortalGmail: agent.portalGmail,
            agentPortalEnabled: effectiveEnabled,
            updatedAt: now,
          };
          await tx.update(parties).set(patch).where(eq(parties.id, pid));
          await tx.update(orders).set(patch).where(eq(orders.partyId, pid));
          await tx.update(tickets).set(patch).where(eq(tickets.partyId, pid));
          await tx.update(packingSlips).set(patch).where(eq(packingSlips.partyId, pid));
          await tx.update(baleMovements).set(patch).where(eq(baleMovements.partyId, pid));
        }
      } else {
        const patch = {
          agentName: agent.name,
          agentPortalGmail: agent.portalGmail,
          agentPortalEnabled: effectiveEnabled,
          updatedAt: now,
        };
        await tx.update(parties).set(patch).where(eq(parties.agentId, agent.id));
        await tx.update(orders).set(patch).where(eq(orders.agentId, agent.id));
        await tx.update(tickets).set(patch).where(eq(tickets.agentId, agent.id));
        await tx.update(packingSlips).set(patch).where(eq(packingSlips.agentId, agent.id));
        await tx.update(baleMovements).set(patch).where(eq(baleMovements.agentId, agent.id));
      }

      await recomputePricelistPortalArraysTx(tx);
      return agent;
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update agent.');
  }
});

router.delete('/agents/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);
    const agentId = clampStr(req.params.id, 128);
    const now = new Date();

    await db.transaction(async (tx) => {
      const clearChild = {
        agentId: '',
        agentName: '',
        agentPortalGmail: '',
        agentPortalEnabled: false,
        updatedAt: now,
      };
      await tx
        .update(parties)
        .set({
          agentId: null,
          agentName: '',
          agentPortalGmail: '',
          agentPortalEnabled: false,
          updatedAt: now,
        })
        .where(eq(parties.agentId, agentId));
      await tx.update(orders).set(clearChild).where(eq(orders.agentId, agentId));
      await tx.update(tickets).set(clearChild).where(eq(tickets.agentId, agentId));
      await tx.update(packingSlips).set(clearChild).where(eq(packingSlips.agentId, agentId));
      await tx.update(baleMovements).set(clearChild).where(eq(baleMovements.agentId, agentId));
      await tx.delete(agents).where(eq(agents.id, agentId));
      await recomputePricelistPortalArraysTx(tx);
    });

    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete agent.');
  }
});

// =========================================================================
// Parties Routes
// =========================================================================

router.post('/parties', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = req.body as Record<string, unknown>;
    const city = clampStr(body.city, 80);
    const cityCode =
      body.cityCode !== undefined
        ? normalizeCityCode(String(body.cityCode))
        : suggestCityCode(city);
    const name = stripCityCodeSuffix(clampStr(body.name, 120), cityCode);
    const code = clampStr(body.code, 12).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!name || code.length < 2) {
      throw new HttpError(400, 'Party name and a 2+ character code are required.');
    }
    const state = clampStr(body.state, 80);
    const partyGroup = clampStr(body.partyGroup, 80);
    const partySubGroup = clampStr(body.partySubGroup, 80);
    if (!isValidIndianState(state)) {
      throw new HttpError(400, 'Please select a valid Indian State / UT.');
    }
    const portalGmail = normalizeGmail(String(body.portalGmail || ''));
    const portalEnabled = Boolean(body.portalEnabled && portalGmail);
    const id = makeSafeId('party');
    const now = new Date();
    const rawAgentId = clampStr(body.agentId, 128);
    const taggedPricelistIds = Array.isArray(body.taggedPricelistIds)
      ? body.taggedPricelistIds.map((p) => String(p)).filter(Boolean)
      : [];

    const created = await db.transaction(async (tx) => {
      let agentRow: typeof agents.$inferSelect | null = null;
      if (rawAgentId) {
        const found = await tx.select().from(agents).where(eq(agents.id, rawAgentId)).limit(1);
        agentRow = found[0] || null;
      }

      const [party] = await tx
        .insert(parties)
        .values({
          id,
          name,
          code,
          username: normalizeUsernameServer(body.username, name),
          city,
          cityCode,
          state,
          partyGroup,
          partySubGroup,
          gstin: clampStr(body.gstin, 30).toUpperCase(),
          contactName: clampStr(body.contactName, 100),
          phone: clampStr(body.phone, 30),
          portalGmail,
          portalEnabled,
          accountStatus: normalizePartyAccountStatus(String(body.accountStatus || 'Active')),
          preferredTransport: clampStr(body.preferredTransport, 100),
          bookingStation: clampStr(body.bookingStation, 100),
          creditLimit: Math.max(0, Number(body.creditLimit) || 0),
          creditDays: Math.max(0, toInt(body.creditDays, 0)),
          defaultPricelistId: clampStr(body.defaultPricelistId, 128),
          agentId: agentRow ? agentRow.id : null,
          agentName: agentRow ? agentRow.name : '',
          agentPortalGmail: agentRow ? agentRow.portalGmail : '',
          agentPortalEnabled: agentRow
            ? agentRow.approvalStatus === 'Active' &&
              agentRow.portalEnabled &&
              Boolean(agentRow.portalGmail)
            : false,
          nextOrderSeq: 1,
          nextPackingSlipSeq: 1,
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (taggedPricelistIds.length > 0) {
        const allPls = await tx.select().from(pricelists);
        for (const pl of allPls) {
          const has = taggedPricelistIds.includes(pl.id);
          if (has && !pl.partyIds.includes(party.id)) {
            await tx
              .update(pricelists)
              .set({
                partyIds: [...pl.partyIds, party.id],
                updatedAt: now,
              })
              .where(eq(pricelists.id, pl.id));
          }
        }
        await recomputePricelistPortalArraysTx(tx);
      }

      return normalizePartyRow(party);
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create party.');
  }
});

router.put('/parties/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const partyId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const city = clampStr(body.city, 80);
    const cityCode =
      body.cityCode !== undefined
        ? normalizeCityCode(String(body.cityCode))
        : suggestCityCode(city);
    const name = stripCityCodeSuffix(clampStr(body.name, 120), cityCode);
    const code = clampStr(body.code, 12).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!name || code.length < 2) {
      throw new HttpError(400, 'Party name and valid code are required.');
    }
    const state = clampStr(body.state, 80);
    const partyGroup = clampStr(body.partyGroup, 80);
    const partySubGroup = clampStr(body.partySubGroup, 80);
    if (!isValidIndianState(state)) {
      throw new HttpError(400, 'Please select a valid Indian State / UT.');
    }
    const portalGmail = normalizeGmail(String(body.portalGmail || ''));
    const portalEnabled = Boolean(body.portalEnabled && portalGmail);
    const rawAgentId = clampStr(body.agentId, 128);
    const taggedPricelistIds = Array.isArray(body.taggedPricelistIds)
      ? body.taggedPricelistIds.map((p) => String(p)).filter(Boolean)
      : null;
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      let agentRow: typeof agents.$inferSelect | null = null;
      if (rawAgentId) {
        const found = await tx.select().from(agents).where(eq(agents.id, rawAgentId)).limit(1);
        agentRow = found[0] || null;
      }
      const agentPortalEnabled = agentRow
        ? agentRow.approvalStatus === 'Active' &&
          agentRow.portalEnabled &&
          Boolean(agentRow.portalGmail)
        : false;

      const [party] = await tx
        .update(parties)
        .set({
          name,
          code,
          username: normalizeUsernameServer(body.username, name),
          city,
          cityCode,
          state,
          partyGroup,
          partySubGroup,
          gstin: clampStr(body.gstin, 30).toUpperCase(),
          contactName: clampStr(body.contactName, 100),
          phone: clampStr(body.phone, 30),
          portalGmail,
          portalEnabled,
          accountStatus: normalizePartyAccountStatus(String(body.accountStatus || 'Active')),
          preferredTransport: clampStr(body.preferredTransport, 100),
          bookingStation: clampStr(body.bookingStation, 100),
          creditLimit:
            body.creditLimit !== undefined
              ? Math.max(0, Number(body.creditLimit) || 0)
              : undefined,
          creditDays:
            body.creditDays !== undefined
              ? Math.max(0, toInt(body.creditDays, 0))
              : undefined,
          defaultPricelistId: clampStr(body.defaultPricelistId, 128),
          agentId: agentRow ? agentRow.id : null,
          agentName: agentRow ? agentRow.name : '',
          agentPortalGmail: agentRow ? agentRow.portalGmail : '',
          agentPortalEnabled,
          updatedAt: now,
        })
        .where(eq(parties.id, partyId))
        .returning();

      if (!party) throw new HttpError(404, 'Party not found.');

      const formattedPartyName = formatPartyDisplayName(party.name, party.cityCode);
      const syncChild = {
        partyName: formattedPartyName,
        partyCode: party.code,
        partyPortalGmail: party.portalGmail,
        portalEnabled: party.portalEnabled,
        agentId: party.agentId || '',
        agentName: party.agentName,
        agentPortalGmail: party.agentPortalGmail,
        agentPortalEnabled: party.agentPortalEnabled,
        updatedAt: now,
      };
      const updatedOrders = await tx
        .update(orders)
        .set(syncChild)
        .where(eq(orders.partyId, partyId))
        .returning({ id: orders.id });
      if (updatedOrders.length > 0) {
        await tx
          .update(purchaseOrders)
          .set({ salesOrderPartyName: formattedPartyName, updatedAt: now })
          .where(
            inArray(
              purchaseOrders.salesOrderId,
              updatedOrders.map((o) => o.id)
            )
          );
      }
      await tx.update(tickets).set(syncChild).where(eq(tickets.partyId, partyId));
      await tx.update(packingSlips).set(syncChild).where(eq(packingSlips.partyId, partyId));
      await tx
        .update(baleMovements)
        .set({
          partyName: formattedPartyName,
          partyPortalGmail: party.portalGmail,
          portalEnabled: party.portalEnabled,
          agentId: party.agentId || '',
          agentName: party.agentName,
          agentPortalGmail: party.agentPortalGmail,
          agentPortalEnabled: party.agentPortalEnabled,
          updatedAt: now,
        })
        .where(eq(baleMovements.partyId, partyId));

      if (taggedPricelistIds !== null) {
        const allPls = await tx.select().from(pricelists);
        const wanted = new Set(taggedPricelistIds);
        for (const pl of allPls) {
          const cur = Array.isArray(pl.partyIds) ? pl.partyIds : [];
          const has = cur.includes(partyId);
          if (wanted.has(pl.id) && !has) {
            await tx
              .update(pricelists)
              .set({ partyIds: [...cur, partyId], updatedAt: now })
              .where(eq(pricelists.id, pl.id));
          } else if (!wanted.has(pl.id) && has) {
            await tx
              .update(pricelists)
              .set({ partyIds: cur.filter((id) => id !== partyId), updatedAt: now })
              .where(eq(pricelists.id, pl.id));
          }
        }
      }
      await recomputePricelistPortalArraysTx(tx);
      return normalizePartyRow(party);
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update party.');
  }
});

router.patch('/parties/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const partyId = clampStr(req.params.id, 128);
    const accountStatus = normalizePartyAccountStatus(String(req.body?.accountStatus || 'Active'));
    const [updated] = await db
      .update(parties)
      .set({ accountStatus, updatedAt: new Date() })
      .where(eq(parties.id, partyId))
      .returning();
    if (!updated) throw new HttpError(404, 'Party not found.');
    return res.json(normalizePartyRow(updated));
  } catch (err) {
    return handleDbError(res, err, 'Failed to update party status.');
  }
});

router.post('/parties/:id/assign-agent', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const partyId = clampStr(req.params.id, 128);
    const agentId = clampStr(req.body?.agentId, 128);
    const now = new Date();

    const result = await db.transaction(async (tx) => {
      let agentRow: typeof agents.$inferSelect | null = null;
      if (agentId) {
        const found = await tx.select().from(agents).where(eq(agents.id, agentId)).limit(1);
        if (found.length === 0) throw new HttpError(404, 'Agent not found.');
        agentRow = found[0];
      }
      const effectiveEnabled = agentRow
        ? agentRow.approvalStatus === 'Active' &&
          agentRow.portalEnabled &&
          Boolean(agentRow.portalGmail)
        : false;

      const [updatedParty] = await tx
        .update(parties)
        .set({
          agentId: agentRow ? agentRow.id : null,
          agentName: agentRow ? agentRow.name : '',
          agentPortalGmail: agentRow ? agentRow.portalGmail : '',
          agentPortalEnabled: effectiveEnabled,
          updatedAt: now,
        })
        .where(eq(parties.id, partyId))
        .returning();

      if (!updatedParty) throw new HttpError(404, 'Party not found.');

      const childPatch = {
        agentId: agentRow ? agentRow.id : '',
        agentName: agentRow ? agentRow.name : '',
        agentPortalGmail: agentRow ? agentRow.portalGmail : '',
        agentPortalEnabled: effectiveEnabled,
        updatedAt: now,
      };
      await tx.update(orders).set(childPatch).where(eq(orders.partyId, partyId));
      await tx.update(tickets).set(childPatch).where(eq(tickets.partyId, partyId));
      await tx.update(packingSlips).set(childPatch).where(eq(packingSlips.partyId, partyId));
      await tx.update(baleMovements).set(childPatch).where(eq(baleMovements.partyId, partyId));
      await recomputePricelistPortalArraysTx(tx);
      return normalizePartyRow(updatedParty);
    });

    return res.json(result);
  } catch (err) {
    return handleDbError(res, err, 'Failed to assign party to agent.');
  }
});

router.delete('/parties/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);
    const partyId = clampStr(req.params.id, 128);
    await db.transaction(async (tx) => {
      await tx.delete(parties).where(eq(parties.id, partyId));
      await recomputePricelistPortalArraysTx(tx);
    });
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete party.');
  }
});

router.post('/parties/bulk-import', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const rows = Array.isArray(req.body?.records)
      ? req.body.records
      : Array.isArray(req.body?.rows)
      ? req.body.rows
      : [];
    if (rows.length > 500) {
      throw new HttpError(400, 'Maximum 500 buyer parties allowed per bulk import batch.');
    }
    const now = new Date();
    let created = 0;
    let updated = 0;

    await db.transaction(async (tx) => {
      const existing = await tx.select().from(parties);
      const byCode = new Map(existing.map((p) => [p.code.toUpperCase(), p]));
      const byName = new Map(existing.map((p) => [p.name.toLowerCase(), p]));

      for (const row of rows) {
        const rawCity = clampStr(row?.city, 80);
        const explicitCityCode = normalizeCityCode(row?.cityCode);
        const rawName = clampStr(row?.name, 120);
        const code = clampStr(row?.code, 12).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        if (!rawName || code.length < 2) continue;
        const match = byCode.get(code) || byName.get(rawName.toLowerCase());
        const nextCity = rawCity || match?.city || '';
        const nextCityCode =
          explicitCityCode ||
          (rawCity ? suggestCityCode(rawCity) : match?.cityCode || suggestCityCode(nextCity));
        const name = stripCityCodeSuffix(rawName, nextCityCode);
        const portalGmail = normalizeGmail(String(row?.portalGmail || ''));
        const portalEnabled = Boolean(row?.portalEnabled && portalGmail);
        if (match) {
          await tx
            .update(parties)
            .set({
              name,
              code,
              city: nextCity,
              cityCode: nextCityCode,
              gstin: clampStr(row?.gstin ?? match.gstin, 30).toUpperCase(),
              contactName: clampStr(row?.contactName ?? match.contactName, 100),
              phone: clampStr(row?.phone ?? match.phone, 30),
              portalGmail: portalGmail || match.portalGmail,
              portalEnabled: portalGmail ? portalEnabled : match.portalEnabled,
              accountStatus: normalizePartyAccountStatus(
                String(row?.accountStatus || match.accountStatus || 'Active')
              ),
              preferredTransport: clampStr(
                row?.preferredTransport ?? match.preferredTransport,
                100
              ),
              bookingStation: clampStr(
                row?.bookingStation ?? match.bookingStation,
                100
              ),
              creditLimit:
                row?.creditLimit !== undefined
                  ? Math.max(0, Number(row.creditLimit) || 0)
                  : match.creditLimit,
              creditDays:
                row?.creditDays !== undefined
                  ? Math.max(0, toInt(row.creditDays, 0))
                  : match.creditDays,
              updatedAt: now,
            })
            .where(eq(parties.id, match.id));
          const formattedPartyName = formatPartyDisplayName(name, nextCityCode);
          await tx
            .update(orders)
            .set({ partyName: formattedPartyName, partyCode: code, updatedAt: now })
            .where(eq(orders.partyId, match.id));
          await tx
            .update(tickets)
            .set({ partyName: formattedPartyName, partyCode: code, updatedAt: now })
            .where(eq(tickets.partyId, match.id));
          await tx
            .update(packingSlips)
            .set({ partyName: formattedPartyName, partyCode: code, updatedAt: now })
            .where(eq(packingSlips.partyId, match.id));
          await tx
            .update(baleMovements)
            .set({ partyName: formattedPartyName, updatedAt: now })
            .where(eq(baleMovements.partyId, match.id));
          updated++;
        } else {
          const id = makeSafeId('party');
          const inserted = {
            id,
            name,
            code,
            username: normalizeUsernameServer(row?.username || name || code),
            city: nextCity,
            cityCode: nextCityCode,
            state: '',
            partyGroup: '',
            partySubGroup: '',
            gstin: clampStr(row?.gstin, 30).toUpperCase(),
            contactName: clampStr(row?.contactName, 100),
            phone: clampStr(row?.phone, 30),
            portalGmail,
            portalEnabled,
            accountStatus: normalizePartyAccountStatus(String(row?.accountStatus || 'Active')),
            preferredTransport: clampStr(row?.preferredTransport, 100),
            bookingStation: clampStr(row?.bookingStation, 100),
            creditLimit: Math.max(0, Number(row?.creditLimit) || 0),
            creditDays: Math.max(0, toInt(row?.creditDays, 0)),
            defaultPricelistId: '',
            agentId: null,
            agentName: '',
            agentPortalGmail: '',
            agentPortalEnabled: false,
            nextOrderSeq: 1,
            nextPackingSlipSeq: 1,
            ownerUid: caller.uid,
            createdAt: now,
            updatedAt: now,
          };
          await tx.insert(parties).values(inserted);
          byCode.set(code, inserted);
          byName.set(name.toLowerCase(), inserted);
          created++;
        }
      }
      if (updated > 0) {
        await recomputePricelistPortalArraysTx(tx);
      }
    });

    return res.json({ created, updated });
  } catch (err) {
    return handleDbError(res, err, 'Failed to bulk import parties.');
  }
});

// =========================================================================
// Catalog Items Routes
// =========================================================================

const RESERVED_GENERIC_ITEM_CODES = new Set(['ITM', 'ITEM', 'SKU']);

function validateExplicitItemCode(
  rawCode: string,
  otherItems: Array<{ name: string; sku: string | null; itemCode: string | null }>
): string {
  const clean = clampStr(rawCode, 32).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!isValidItemCode(clean)) {
    throw new HttpError(
      400,
      'Item code must be exactly 3 characters (digits 0–9 or letters A–Z), e.g. 101 or B72.'
    );
  }
  if (RESERVED_GENERIC_ITEM_CODES.has(clean)) {
    throw new HttpError(
      400,
      `Code "${clean}" is reserved. Please choose a unique 3-character item code.`
    );
  }
  const conflict = otherItems.find(
    (r) =>
      (r.itemCode && r.itemCode.trim().toUpperCase() === clean) ||
      (r.sku && r.sku.trim().toUpperCase() === clean)
  );
  if (conflict) {
    throw new HttpError(
      409,
      `Item code "${clean}" is already assigned to "${conflict.name}". Choose a unique 3-character code.`
    );
  }
  return clean;
}

function resolveUniqueItemSku(
  existingCodes: Set<string>,
  requested: string,
  name: string
): string {
  const clean = clampStr(requested, 32).toUpperCase();
  if (
    clean &&
    !RESERVED_GENERIC_ITEM_CODES.has(clean) &&
    !existingCodes.has(clean)
  ) {
    existingCodes.add(clean);
    return clean;
  }
  const blocked = new Set<string>([
    ...existingCodes,
    ...RESERVED_GENERIC_ITEM_CODES,
  ]);
  const generated = generateUniqueItemCode(blocked, name);
  existingCodes.add(generated);
  return generated;
}

async function syncOrderLineItemCodesTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  itemId: string,
  previousCodes: string[],
  itemNames: string[],
  nextCode: string,
  now: Date
): Promise<number> {
  const prevCodeSet = new Set(
    previousCodes
      .map((c) => c.trim().toUpperCase())
      .filter((c) => Boolean(c) && !RESERVED_GENERIC_ITEM_CODES.has(c))
  );
  const nameSet = new Set(
    itemNames.map((n) => n.trim().toLowerCase()).filter(Boolean)
  );
  const allOrders = await tx
    .select({ id: orders.id, lineItems: orders.lineItems })
    .from(orders);

  let updatedOrderCount = 0;
  for (const ord of allOrders) {
    const rawLines = Array.isArray(ord.lineItems)
      ? (ord.lineItems as OrderLineItem[])
      : [];
    if (rawLines.length === 0) continue;

    let orderChanged = false;
    const nextLines = rawLines.map((line) => {
      const lineItemId = (line.itemId || '').trim();
      const lineSku = (line.sku || '').trim().toUpperCase();
      const lineName = (line.itemName || '').trim().toLowerCase();
      const matchedById = lineItemId === itemId;
      const matchedByLegacyCodeAndName =
        !lineItemId &&
        lineSku !== '' &&
        prevCodeSet.has(lineSku) &&
        (nameSet.size === 0 || nameSet.has(lineName));

      if (!matchedById && !matchedByLegacyCodeAndName) {
        return line;
      }

      if (lineSku === nextCode && lineItemId === itemId) {
        return line;
      }

      orderChanged = true;
      return {
        ...line,
        itemId: lineItemId || itemId,
        sku: nextCode,
      };
    });

    if (orderChanged) {
      await tx
        .update(orders)
        .set({
          lineItems: nextLines,
          updatedAt: now,
        })
        .where(eq(orders.id, ord.id));
      updatedOrderCount += 1;
    }
  }

  return updatedOrderCount;
}

router.post('/items', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = req.body as Record<string, unknown>;
    const name = clampStr(body.name, 140);
    if (!name) throw new HttpError(400, 'Item name is required.');
    const existingRows = await db
      .select({ name: items.name, sku: items.sku, itemCode: items.itemCode })
      .from(items);
    const usedCodes = new Set<string>();
    for (const r of existingRows) {
      if (r.sku) usedCodes.add(r.sku.toUpperCase());
      if (r.itemCode) usedCodes.add(r.itemCode.toUpperCase());
    }
    const rawRequested = clampStr(body.itemCode || body.sku, 32).toUpperCase();
    const uniqueSku = rawRequested
      ? validateExplicitItemCode(rawRequested, existingRows)
      : resolveUniqueItemSku(usedCodes, '', name);
    const id = makeSafeId('item');
    const now = new Date();
    const group = clampStr(body.group || body.category, 80);

    const itemStatus =
      body.itemStatus === 'Booking on Hold' ||
      body.itemStatus === 'Deactivated' ||
      body.itemStatus === 'Active'
        ? body.itemStatus
        : 'Active';
    const statusReason =
      itemStatus === 'Active' ? '' : clampStr(body.statusReason, 240);
    const catalogVisible = itemStatus !== 'Deactivated' && body.catalogVisible !== false;

    const [created] = await db
      .insert(items)
      .values({
        id,
        sku: uniqueSku,
        itemCode: uniqueSku.slice(0, 3),
        name,
        displayName: clampStr(body.displayName || name, 160),
        itemBadge: normalizeItemBadge(body.itemBadge),
        category: group,
        group,
        subGroup: serializeSubQualities(
          (body.subQualities ?? body.subGroup) as string | string[] | undefined
        ),
        fabrics: clampStr(body.fabrics, 120),
        gsm: clampStr(body.gsm, 40),
        unit: clampStr(body.unit, 20, 'Mtr') || 'Mtr',
        defaultRate: Math.max(0, toNum(body.defaultRate, 0)),
        baleSizeSmall: Math.max(0, toNum(body.baleSizeSmall, 0)),
        baleSizeMedium: Math.max(0, toNum(body.baleSizeMedium, 0)),
        baleSizeLarge: Math.max(0, toNum(body.baleSizeLarge, 0)),
        catalogVisible,
        itemStatus,
        statusReason,
        statusUpdatedAt: itemStatus !== 'Active' ? now.toISOString() : '',
        statusUpdatedBy: itemStatus !== 'Active' ? caller.displayName || caller.email : '',
        ownerUid: caller.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    broadcastDbEvent(['items']);
    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create catalog item.');
  }
});

router.put('/items/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const group = clampStr(body.group || body.category, 80);
    const name = clampStr(body.name, 140);
    const now = new Date();

    const { updated, syncedOrders } = await db.transaction(async (tx) => {
      const allRows = await tx
        .select({
          id: items.id,
          name: items.name,
          displayName: items.displayName,
          sku: items.sku,
          itemCode: items.itemCode,
          itemBadge: items.itemBadge,
          itemStatus: items.itemStatus,
          statusReason: items.statusReason,
          statusUpdatedAt: items.statusUpdatedAt,
          statusUpdatedBy: items.statusUpdatedBy,
        })
        .from(items);
      const usedCodes = new Set<string>();
      const otherRows: typeof allRows = [];
      let currentExistingSku = '';
      let existingRow: (typeof allRows)[number] | undefined;
      for (const r of allRows) {
        if (r.id === id) {
          currentExistingSku = (r.itemCode || r.sku || '').trim().toUpperCase();
          existingRow = r;
          continue;
        }
        otherRows.push(r);
        if (r.sku) usedCodes.add(r.sku.toUpperCase());
        if (r.itemCode) usedCodes.add(r.itemCode.toUpperCase());
      }
      if (!existingRow) throw new HttpError(404, 'Item not found.');

      const rawRequested = clampStr(body.itemCode || body.sku, 32).toUpperCase();
      const uniqueSku = rawRequested
        ? validateExplicitItemCode(rawRequested, otherRows)
        : resolveUniqueItemSku(usedCodes, currentExistingSku, name);
      const cleanCode = uniqueSku.slice(0, 3);
      const codeChanged =
        cleanCode !== (existingRow.itemCode || '').trim().toUpperCase() ||
        cleanCode !== (existingRow.sku || '').trim().toUpperCase();

      const prevStatus = existingRow.itemStatus || 'Active';
      const nextStatus =
        body.itemStatus === 'Booking on Hold' ||
        body.itemStatus === 'Deactivated' ||
        body.itemStatus === 'Active'
          ? body.itemStatus
          : prevStatus;
      const prevReason = existingRow.statusReason || '';
      const nextReason =
        nextStatus === 'Active'
          ? ''
          : body.statusReason !== undefined
          ? clampStr(body.statusReason, 240)
          : prevReason;
      const statusChanged = nextStatus !== prevStatus || nextReason !== prevReason;

      const [updatedRow] = await tx
        .update(items)
        .set({
          sku: cleanCode,
          itemCode: cleanCode,
          name,
          displayName: clampStr(body.displayName || name, 160),
          itemBadge:
            body.itemBadge !== undefined
              ? normalizeItemBadge(body.itemBadge)
              : existingRow.itemBadge || '',
          category: group,
          group,
          subGroup: serializeSubQualities(
            (body.subQualities ?? body.subGroup) as string | string[] | undefined
          ),
          fabrics: clampStr(body.fabrics, 120),
          gsm: clampStr(body.gsm, 40),
          unit: clampStr(body.unit, 20, 'Mtr') || 'Mtr',
          defaultRate: Math.max(0, toNum(body.defaultRate, 0)),
          baleSizeSmall: Math.max(0, toNum(body.baleSizeSmall, 0)),
          baleSizeMedium: Math.max(0, toNum(body.baleSizeMedium, 0)),
          baleSizeLarge: Math.max(0, toNum(body.baleSizeLarge, 0)),
          catalogVisible: nextStatus !== 'Deactivated',
          itemStatus: nextStatus,
          statusReason: nextReason,
          statusUpdatedAt: statusChanged
            ? now.toISOString()
            : existingRow.statusUpdatedAt || '',
          statusUpdatedBy: statusChanged
            ? caller.displayName || caller.email
            : existingRow.statusUpdatedBy || '',
          updatedAt: now,
        })
        .where(eq(items.id, id))
        .returning();
      if (!updatedRow) throw new HttpError(404, 'Item not found.');

      const orderUpdates = codeChanged
        ? await syncOrderLineItemCodesTx(
            tx,
            id,
            [existingRow.itemCode || '', existingRow.sku || ''],
            [existingRow.name || '', existingRow.displayName || '', name],
            cleanCode,
            now
          )
        : 0;

      return { updated: updatedRow, syncedOrders: orderUpdates };
    });

    broadcastDbEvent(syncedOrders > 0 ? ['items', 'orders'] : ['items']);
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update catalog item.');
  }
});

router.patch('/items/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const rawStatus = typeof body.itemStatus === 'string' ? body.itemStatus.trim() : '';
    if (
      rawStatus !== 'Active' &&
      rawStatus !== 'Booking on Hold' &&
      rawStatus !== 'Deactivated'
    ) {
      throw new HttpError(
        400,
        'Invalid item status. Expected Active, Booking on Hold, or Deactivated.'
      );
    }
    const statusReason =
      rawStatus === 'Active' ? '' : clampStr(body.statusReason, 240);
    const now = new Date();

    const [updated] = await db
      .update(items)
      .set({
        itemStatus: rawStatus,
        statusReason,
        catalogVisible: rawStatus !== 'Deactivated',
        statusUpdatedAt: now.toISOString(),
        statusUpdatedBy: caller.displayName || caller.email,
        updatedAt: now,
      })
      .where(eq(items.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Item not found.');
    broadcastDbEvent(['items', 'pricelists']);
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update catalog item status.');
  }
});

router.patch('/items/:id/badge', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const itemBadge = normalizeItemBadge(body.itemBadge);
    const now = new Date();

    const [updated] = await db
      .update(items)
      .set({
        itemBadge,
        updatedAt: now,
      })
      .where(eq(items.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Item not found.');
    broadcastDbEvent(['items']);
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update catalog item badge.');
  }
});

router.patch('/items/:id/code', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const rawCode = clampStr(body.itemCode || body.sku, 32).toUpperCase();
    const now = new Date();

    const { updated, syncedOrders } = await db.transaction(async (tx) => {
      const allRows = await tx
        .select({
          id: items.id,
          name: items.name,
          displayName: items.displayName,
          sku: items.sku,
          itemCode: items.itemCode,
        })
        .from(items);

      const target = allRows.find((r) => r.id === id);
      if (!target) throw new HttpError(404, 'Item not found.');

      const otherRows = allRows.filter((r) => r.id !== id);
      const cleanCode = validateExplicitItemCode(rawCode, otherRows);

      const [updatedRow] = await tx
        .update(items)
        .set({
          sku: cleanCode,
          itemCode: cleanCode,
          updatedAt: now,
        })
        .where(eq(items.id, id))
        .returning();
      if (!updatedRow) throw new HttpError(404, 'Item not found.');

      const orderUpdates = await syncOrderLineItemCodesTx(
        tx,
        id,
        [target.itemCode || '', target.sku || ''],
        [target.name || '', target.displayName || ''],
        cleanCode,
        now
      );

      return { updated: updatedRow, syncedOrders: orderUpdates };
    });

    broadcastDbEvent(syncedOrders > 0 ? ['items', 'orders'] : ['items']);
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update catalog item code.');
  }
});

router.delete('/items/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db.delete(items).where(eq(items.id, clampStr(req.params.id, 128)));
    broadcastDbEvent(['items']);
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete catalog item.');
  }
});

router.post('/items/bulk-import', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const rows = Array.isArray(req.body?.records)
      ? req.body.records
      : Array.isArray(req.body?.rows)
      ? req.body.rows
      : [];
    if (rows.length > 500) {
      throw new HttpError(400, 'Maximum 500 catalog items allowed per bulk import batch.');
    }
    const now = new Date();
    let created = 0;
    let updated = 0;

    await db.transaction(async (tx) => {
      const existing = await tx.select().from(items);
      const usedCodes = new Set<string>();
      const bySku = new Map<string, (typeof existing)[number]>();
      for (const i of existing) {
        const s = (i.sku || '').toUpperCase();
        const c = (i.itemCode || '').toUpperCase();
        if (s) usedCodes.add(s);
        if (c) usedCodes.add(c);
        if (s && !RESERVED_GENERIC_ITEM_CODES.has(s)) {
          bySku.set(s, i);
        }
      }
      const byName = new Map(existing.map((i) => [i.name.toLowerCase(), i]));

      for (const row of rows) {
        const name = clampStr(row?.name, 140);
        if (!name) continue;
        const sku = clampStr(row?.sku || row?.itemCode, 32).toUpperCase();
        const match =
          (sku && !RESERVED_GENERIC_ITEM_CODES.has(sku) ? bySku.get(sku) : undefined) ||
          byName.get(name.toLowerCase());
        const group = clampStr(row?.group || row?.category, 80);
        if (match) {
          const matchSku = (match.sku || '').toUpperCase();
          const fixedSku =
            !matchSku || RESERVED_GENERIC_ITEM_CODES.has(matchSku)
              ? resolveUniqueItemSku(usedCodes, '', name)
              : matchSku;
          await tx
            .update(items)
            .set({
              sku: fixedSku,
              itemCode: fixedSku.slice(0, 3),
              name,
              displayName: clampStr(row?.displayName || name, 160),
              itemBadge:
                row?.itemBadge !== undefined
                  ? normalizeItemBadge(row.itemBadge)
                  : match.itemBadge,
              category: group || match.category,
              group: group || match.group,
              subGroup: serializeSubQualities(
                ((row as Record<string, unknown>)?.subQualities ??
                  row?.subGroup ??
                  match.subGroup) as string | string[] | undefined
              ),
              fabrics: clampStr(row?.fabrics ?? match.fabrics, 120),
              gsm: clampStr(row?.gsm ?? match.gsm, 40),
              unit: clampStr(row?.unit || match.unit, 20, 'Mtr'),
              defaultRate: Math.max(0, toNum(row?.defaultRate, match.defaultRate)),
              baleSizeSmall:
                row?.baleSizeSmall !== undefined
                  ? Math.max(0, toNum(row.baleSizeSmall, match.baleSizeSmall))
                  : match.baleSizeSmall,
              baleSizeMedium:
                row?.baleSizeMedium !== undefined
                  ? Math.max(0, toNum(row.baleSizeMedium, match.baleSizeMedium))
                  : match.baleSizeMedium,
              baleSizeLarge:
                row?.baleSizeLarge !== undefined
                  ? Math.max(0, toNum(row.baleSizeLarge, match.baleSizeLarge))
                  : match.baleSizeLarge,
              updatedAt: now,
            })
            .where(eq(items.id, match.id));
          updated++;
        } else {
          const id = makeSafeId('item');
          const safeSku = resolveUniqueItemSku(usedCodes, sku, name);
          const rec = {
            id,
            sku: safeSku,
            itemCode: safeSku.slice(0, 3),
            name,
            displayName: clampStr(row?.displayName || name, 160),
            itemBadge: normalizeItemBadge(row?.itemBadge),
            category: group,
            group,
            subGroup: serializeSubQualities(
              ((row as Record<string, unknown>)?.subQualities ??
                row?.subGroup) as string | string[] | undefined
            ),
            fabrics: clampStr(row?.fabrics, 120),
            gsm: clampStr(row?.gsm, 40),
            unit: clampStr(row?.unit, 20, 'Mtr') || 'Mtr',
            defaultRate: Math.max(0, toNum(row?.defaultRate, 0)),
            baleSizeSmall: Math.max(0, toNum(row?.baleSizeSmall, 0)),
            baleSizeMedium: Math.max(0, toNum(row?.baleSizeMedium, 0)),
            baleSizeLarge: Math.max(0, toNum(row?.baleSizeLarge, 0)),
            catalogVisible: true,
            itemStatus: 'Active',
            statusReason: '',
            statusUpdatedAt: '',
            statusUpdatedBy: '',
            ownerUid: caller.uid,
            createdAt: now,
            updatedAt: now,
          };
          await tx.insert(items).values(rec);
          bySku.set(safeSku, rec);
          byName.set(name.toLowerCase(), rec);
          created++;
        }
      }
    });

    return res.json({ created, updated });
  } catch (err) {
    return handleDbError(res, err, 'Failed to bulk import items.');
  }
});

// =========================================================================
// Sales Orders Routes (Atomic Global + Partywise + Per-Agent Serial Numbers)
// =========================================================================

router.post('/orders/atomic', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = req.body as {
      partyId?: string;
      orderDate?: string;
      dueDate?: string;
      poRef?: string;
      priority?: string;
      paymentTerms?: string;
      baleCount?: number;
      discountType?: string;
      discountValue?: number;
      transportCharges?: number;
      roundOff?: number;
      transport?: string;
      transportMode?: string;
      bookingStation?: string;
      notes?: string;
      lineItems?: OrderLineItem[];
      asDraft?: boolean;
      agentContext?: { agentId: string; agentName: string; agentCode?: string } | null;
    };

    const partyId = clampStr(body.partyId, 128);
    if (!partyId) throw new HttpError(400, 'Party is required.');
    const rawLines = Array.isArray(body.lineItems) ? body.lineItems : [];
    if (rawLines.length === 0) throw new HttpError(400, 'At least one line item is required.');

    const created = await db.transaction(async (tx) => {
      const partyRows = await tx.select().from(parties).where(eq(parties.id, partyId)).limit(1);
      if (partyRows.length === 0) throw new HttpError(404, 'Party not found.');
      const party = partyRows[0];

      // Block new orders containing any Deactivated catalog items
      const catalogRows = await tx
        .select({
          id: items.id,
          sku: items.sku,
          itemCode: items.itemCode,
          name: items.name,
          displayName: items.displayName,
          itemStatus: items.itemStatus,
          catalogVisible: items.catalogVisible,
        })
        .from(items);
      const deactivatedById = new Map<string, string>();
      const deactivatedBySku = new Map<string, string>();
      const deactivatedByName = new Map<string, string>();
      for (const c of catalogRows) {
        if (c.itemStatus === 'Deactivated' || c.catalogVisible === false) {
          const label = c.displayName || c.name;
          deactivatedById.set(c.id, label);
          if (c.sku) deactivatedBySku.set(c.sku.trim().toLowerCase(), label);
          if (c.itemCode) deactivatedBySku.set(c.itemCode.trim().toLowerCase(), label);
          if (c.name) deactivatedByName.set(c.name.trim().toLowerCase(), label);
          if (c.displayName) deactivatedByName.set(c.displayName.trim().toLowerCase(), label);
        }
      }
      const blockedItems: string[] = [];
      for (const li of rawLines) {
        const hit =
          (li.itemId && deactivatedById.get(li.itemId)) ||
          (li.sku && deactivatedBySku.get(li.sku.trim().toLowerCase())) ||
          (li.itemName && deactivatedByName.get(li.itemName.trim().toLowerCase()));
        if (hit && !blockedItems.includes(hit)) {
          blockedItems.push(hit);
        }
      }
      if (blockedItems.length > 0) {
        throw new HttpError(
          400,
          `Cannot place order with deactivated item${blockedItems.length === 1 ? '' : 's'}: ${blockedItems.join(', ')}. Please remove them to continue.`
        );
      }

      // Determine portal authority for non-staff callers
      let verifiedAgent: typeof agents.$inferSelect | null = null;
      const isClientDraft = !caller.isStaff || Boolean(body.asDraft);

      if (!caller.isStaff) {
        const isOwnParty =
          (Boolean(caller.partyId) && party.id === caller.partyId) ||
          (party.portalEnabled && party.portalGmail === caller.email);
        const isAgentForParty =
          party.agentPortalEnabled && party.agentPortalGmail === caller.email;
        if (!isOwnParty && !isAgentForParty) {
          throw new HttpError(403, 'You are not authorized to place an order for this party.');
        }
        const partyStatus = normalizePartyAccountStatus(party.accountStatus);
        if (partyStatus === 'Suspended' || partyStatus === 'Inactive') {
          throw new HttpError(
            403,
            `This party account is currently ${partyStatus}. Please contact the Thakur Handloom office.`
          );
        }
        if (isAgentForParty) {
          const agRows = await tx
            .select()
            .from(agents)
            .where(eq(agents.portalGmail, caller.email))
            .limit(1);
          if (agRows[0] && agRows[0].approvalStatus === 'Active' && agRows[0].portalEnabled) {
            verifiedAgent = agRows[0];
          }
        }
      } else {
        const linkedAgentId = body.agentContext?.agentId || party.agentId || '';
        if (linkedAgentId) {
          const agRows = await tx
            .select()
            .from(agents)
            .where(eq(agents.id, linkedAgentId))
            .limit(1);
          verifiedAgent = agRows[0] || null;
        }
      }

      const discountType = body.discountType === 'flat' ? 'flat' : 'percent';
      const discountValue = Math.max(0, toNum(body.discountValue, 0));
      const transportCharges = Math.max(0, toNum(body.transportCharges, 0));
      const roundOff = toNum(body.roundOff, 0);
      const metrics = computeOrderMetrics(
        rawLines,
        false,
        {
          type: discountType,
          value: discountValue,
        },
        {
          transportCharges,
          roundOff,
        }
      );
      const orderId = makeSafeId('so');
      const now = new Date();
      const timestampLabel = formatTimestampLabel();

      let globalOrderNumber = `DRF-${Date.now().toString().slice(-5)}`;
      let partyOrderNumber = `${party.code}-DRF`;
      let agentOrderNumber = '';

      if (!isClientDraft) {
        const globalCounter = await getNextCounterTx(tx, 'global');
        globalOrderNumber = formatGlobalOrderNumber(globalCounter.seq, globalCounter.prefix);
        const partySeq = Math.max(1, party.nextOrderSeq || 1);
        partyOrderNumber = formatPartyOrderNumber(party.code, partySeq);
        await tx
          .update(parties)
          .set({ nextOrderSeq: partySeq + 1, updatedAt: now })
          .where(eq(parties.id, party.id));
      }

      // Per-Agent separate order serial number (for both confirmed orders & agent-submitted indents)
      if (verifiedAgent) {
        const agentSeq = Math.max(1, verifiedAgent.nextOrderSeq || 1);
        agentOrderNumber = formatAgentOrderNumber(
          verifiedAgent.code || verifiedAgent.name,
          agentSeq
        );
        await tx
          .update(agents)
          .set({ nextOrderSeq: agentSeq + 1, updatedAt: now })
          .where(eq(agents.id, verifiedAgent.id));
      }

      const timelineLabel = isClientDraft
        ? verifiedAgent
          ? `Agent Indent Submitted (${verifiedAgent.name})`
          : 'Client Draft Requested'
        : 'Sales Order Confirmed';

      const [inserted] = await tx
        .insert(orders)
        .values({
          id: orderId,
          globalOrderNumber,
          partyOrderNumber,
          agentOrderNumber,
          partyId: party.id,
          partyName: formatPartyDisplayName(party.name, party.cityCode),
          partyCode: party.code,
          partyPortalGmail: party.portalGmail,
          portalEnabled: party.portalEnabled,
          agentId: verifiedAgent?.id || party.agentId || '',
          agentName: verifiedAgent?.name || party.agentName || '',
          agentPortalGmail: verifiedAgent?.portalGmail || party.agentPortalGmail || '',
          agentPortalEnabled: verifiedAgent
            ? verifiedAgent.approvalStatus === 'Active' && verifiedAgent.portalEnabled
            : party.agentPortalEnabled,
          submittedByAgentId: verifiedAgent && !caller.isStaff ? verifiedAgent.id : body.agentContext?.agentId || '',
          submittedByAgentName:
            verifiedAgent && !caller.isStaff ? verifiedAgent.name : body.agentContext?.agentName || '',
          poRef: clampStr(body.poRef, 60),
          orderDate: clampStr(body.orderDate, 20, new Date().toISOString().slice(0, 10)),
          dueDate: clampStr(body.dueDate, 20),
          priority: clampStr(body.priority, 30, 'Normal'),
          status: isClientDraft ? 'Draft' : 'Open',
          productionStage: isClientDraft ? 'Pending Approval' : 'Confirmed',
          transport: clampStr(body.transport, 100),
          transportMode: clampStr(body.transportMode, 40),
          bookingStation: clampStr(
            body.bookingStation !== undefined
              ? body.bookingStation
              : party.bookingStation || party.city,
            100
          ),
          lrNumber: '',
          invoiceNumber: '',
          baleCount: Math.max(0, Math.round(toNum(body.baleCount, 0) * 100) / 100),
          toleranceClosed: false,
          paymentTerms: clampStr(body.paymentTerms, 80, 'Net 30 Days'),
          notes: clampStr(body.notes, 600),
          placedByRole: caller.role,
          placedByName: caller.displayName,
          lineItems: metrics.lineItems,
          totalOrderedQty: metrics.totalOrderedQty,
          totalDispatchedQty: metrics.totalDispatchedQty,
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
              label: timelineLabel,
              timestamp: timestampLabel,
              actor: caller.displayName,
            },
          ],
          messages: [],
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return inserted;
    });

    if (created.notes) {
      const remarkMentions = extractMentionsFromText(created.notes);
      if (remarkMentions.length > 0) {
        const allowedExternalEmails = [
          created.portalEnabled ? created.partyPortalGmail : '',
          created.agentPortalEnabled ? created.agentPortalGmail : '',
        ].filter(Boolean);
        void dispatchUserNotifications({
          sourceType: 'order_remark',
          sourceId: created.id,
          sourceRef: created.globalOrderNumber,
          actorUid: caller.uid,
          actorName: caller.displayName,
          actorEmail: caller.email,
          actorRole: caller.role,
          text: created.notes,
          explicitMentions: remarkMentions,
          staffOnly: false,
          allowedExternalEmails,
          mentionTitle: `${caller.displayName} tagged you in ${created.globalOrderNumber} remarks`,
          excerpt: created.notes,
        });
      }
    }

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create sales order.');
  }
});

router.post('/orders/:id/accept-draft', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const orderId = clampStr(req.params.id, 128);
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const orderRows = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (orderRows.length === 0) throw new HttpError(404, 'Order not found.');
      const order = orderRows[0];
      if (order.status !== 'Draft') {
        throw new HttpError(400, 'Only Draft orders can be approved.');
      }

      const partyRows = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, order.partyId))
        .limit(1);
      const party = partyRows[0];
      const globalCounter = await getNextCounterTx(tx, 'global');
      const globalOrderNumber = formatGlobalOrderNumber(globalCounter.seq, globalCounter.prefix);
      const partySeq = party ? Math.max(1, party.nextOrderSeq || 1) : 1;
      const partyOrderNumber = formatPartyOrderNumber(
        party?.code || order.partyCode || 'PTY',
        partySeq
      );
      if (party) {
        await tx
          .update(parties)
          .set({ nextOrderSeq: partySeq + 1, updatedAt: now })
          .where(eq(parties.id, party.id));
      }

      let agentOrderNumber = order.agentOrderNumber || '';
      const linkedAgentId = order.submittedByAgentId || order.agentId || party?.agentId || '';
      if (!agentOrderNumber && linkedAgentId) {
        const agRows = await tx
          .select()
          .from(agents)
          .where(eq(agents.id, linkedAgentId))
          .limit(1);
        if (agRows[0]) {
          const agSeq = Math.max(1, agRows[0].nextOrderSeq || 1);
          agentOrderNumber = formatAgentOrderNumber(agRows[0].code || agRows[0].name, agSeq);
          await tx
            .update(agents)
            .set({ nextOrderSeq: agSeq + 1, updatedAt: now })
            .where(eq(agents.id, agRows[0].id));
        }
      }

      const timeline = [
        ...(Array.isArray(order.timeline) ? order.timeline : []),
        {
          label: `Draft Approved (${globalOrderNumber} / ${partyOrderNumber})`,
          timestamp: formatTimestampLabel(),
          actor: caller.displayName,
        },
      ];

      const [saved] = await tx
        .update(orders)
        .set({
          globalOrderNumber,
          partyOrderNumber,
          agentOrderNumber,
          status: 'Open',
          productionStage: 'Confirmed',
          timeline,
          updatedAt: now,
        })
        .where(eq(orders.id, orderId))
        .returning();

      return saved;
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to approve draft order.');
  }
});

router.patch('/orders/:id/fulfillment', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const orderId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;

    const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (orderRows.length === 0) throw new HttpError(404, 'Order not found.');
    const existing = orderRows[0];

    const requestedStatus = body.status ? (String(body.status) as OrderStatus) : existing.status as OrderStatus;
    if (
      (requestedStatus === 'Closed' || requestedStatus === 'Cancelled') &&
      !caller.isAdminOrAbove
    ) {
      throw new HttpError(403, 'Admin authority is required to close or cancel orders.');
    }

    const lineItems = Array.isArray(body.lineItems)
      ? (body.lineItems as OrderLineItem[])
      : (existing.lineItems as OrderLineItem[]);
    const toleranceClosed =
      typeof body.toleranceClosed === 'boolean'
        ? body.toleranceClosed
        : existing.toleranceClosed;
    const invoiceNumber =
      body.invoiceNumber !== undefined
        ? clampStr(body.invoiceNumber, 60)
        : existing.invoiceNumber;
    const lrNumber =
      body.lrNumber !== undefined ? clampStr(body.lrNumber, 60) : existing.lrNumber;

    const metrics = computeOrderMetrics(
      lineItems,
      toleranceClosed,
      {
        type: existing.discountType,
        value: existing.discountValue,
      },
      {
        transportCharges: existing.transportCharges,
        roundOff: existing.roundOff,
      }
    );
    const nextStatus =
      body.status === 'Cancelled' || body.status === 'Closed'
        ? (body.status as OrderStatus)
        : recomputeOrderStatus(
            existing.status as OrderStatus,
            metrics.totalOrderedQty,
            metrics.totalDispatchedQty,
            invoiceNumber,
            lrNumber,
            toleranceClosed,
            metrics.lineItems
          );

    const timeline = [...(Array.isArray(existing.timeline) ? existing.timeline : [])];
    if (body.timelineNote) {
      timeline.push({
        label: clampStr(body.timelineNote, 240),
        timestamp: formatTimestampLabel(),
        actor: caller.displayName,
      });
    }

    const [updated] = await db
      .update(orders)
      .set({
        lineItems: metrics.lineItems,
        totalOrderedQty: metrics.totalOrderedQty,
        totalDispatchedQty: metrics.totalDispatchedQty,
        totalScrappedQty: metrics.totalScrappedQty,
        subtotal: metrics.subtotal,
        discountType: metrics.discountType,
        discountValue: metrics.discountValue,
        discountAmount: metrics.discountAmount,
        gstAmount: metrics.gstAmount,
        transportCharges: metrics.transportCharges,
        roundOff: metrics.roundOff,
        totalAmount: metrics.totalAmount,
        productionStage:
          body.productionStage !== undefined
            ? clampStr(body.productionStage, 60)
            : existing.productionStage,
        transport:
          body.transport !== undefined ? clampStr(body.transport, 100) : existing.transport,
        transportMode:
          body.transportMode !== undefined
            ? clampStr(body.transportMode, 40)
            : existing.transportMode,
        bookingStation:
          body.bookingStation !== undefined
            ? clampStr(body.bookingStation, 100)
            : existing.bookingStation,
        lrNumber,
        invoiceNumber,
        baleCount:
          body.baleCount !== undefined
            ? Math.max(0, Math.round(toNum(body.baleCount, 0) * 100) / 100)
            : existing.baleCount,
        toleranceClosed,
        notes: body.notes !== undefined ? clampStr(body.notes, 600) : existing.notes,
        status: nextStatus,
        timeline,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update order fulfillment.');
  }
});

router.post('/orders/:id/scrap', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const orderId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const mode = body.mode === 'full' ? 'full' : 'partial';
    const reason = clampStr(body.reason, 300).trim();
    if (!reason) {
      throw new HttpError(400, 'Please provide a reason for scrapping or cancelling.');
    }

    const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (orderRows.length === 0) throw new HttpError(404, 'Order not found.');
    const existing = orderRows[0];

    if (existing.status === 'Closed') {
      throw new HttpError(400, 'Closed orders cannot be scrapped. Reopen the order first if needed.');
    }
    if (existing.status === 'Cancelled') {
      throw new HttpError(400, 'This order is already fully cancelled.');
    }

    const existingLines = Array.isArray(existing.lineItems)
      ? (existing.lineItems as OrderLineItem[])
      : [];
    if (existingLines.length === 0) {
      throw new HttpError(400, 'Order has no line items to scrap.');
    }

    const requestedMap = new Map<number, number>();
    if (mode === 'partial' && Array.isArray(body.lineScraps)) {
      for (const item of body.lineScraps) {
        if (!item || typeof item !== 'object') continue;
        const idx = Number((item as Record<string, unknown>).lineIndex);
        const delta = Number((item as Record<string, unknown>).scrapQtyDelta);
        if (Number.isInteger(idx) && idx >= 0 && idx < existingLines.length && Number.isFinite(delta) && delta > 0) {
          requestedMap.set(idx, Math.round(delta * 100) / 100);
        }
      }
    }

    const nowIso = new Date().toISOString();
    const nowLabel = formatTimestampLabel();
    const lineDeltas: OrderScrapLineDelta[] = [];
    let totalQtyDelta = 0;
    let totalValueDelta = 0;

    const updatedLines: OrderLineItem[] = existingLines.map((line, idx) => {
      const pendingQty = getLinePendingQty(line, existing.toleranceClosed);
      const currentScrapped = getLineScrappedQty(line);
      const rawDelta =
        mode === 'full'
          ? pendingQty
          : requestedMap.get(idx) ?? 0;
      const clampedDelta = Math.max(
        0,
        Math.min(pendingQty, Math.round(rawDelta * 100) / 100)
      );
      if (clampedDelta <= 0) return line;

      const nextScrapped = Math.round((currentScrapped + clampedDelta) * 100) / 100;
      totalQtyDelta += clampedDelta;
      totalValueDelta += Math.round(clampedDelta * (Number(line.rate) || 0));
      lineDeltas.push({
        lineIndex: idx,
        itemName: clampStr(line.itemName, 140),
        subQuality: line.subQuality ? clampStr(line.subQuality, 80) : undefined,
        unit: clampStr(line.unit, 20),
        qtyDelta: clampedDelta,
        scrappedAfter: nextScrapped,
      });

      return {
        ...line,
        scrappedQty: nextScrapped,
        scrapReason: clampStr(reason, 240),
        scrappedAt: nowIso,
      };
    });

    totalQtyDelta = Math.round(totalQtyDelta * 100) / 100;
    if (totalQtyDelta <= 0 && !(mode === 'full' && existing.totalDispatchedQty <= 0)) {
      throw new HttpError(400, 'Select at least one pending quantity to scrap.');
    }

    const metrics = computeOrderMetrics(
      updatedLines,
      existing.toleranceClosed,
      {
        type: existing.discountType,
        value: existing.discountValue,
      },
      {
        transportCharges:
          metricsWillBeFullCancel(updatedLines, existing.totalDispatchedQty)
            ? 0
            : existing.transportCharges,
        roundOff:
          metricsWillBeFullCancel(updatedLines, existing.totalDispatchedQty)
            ? 0
            : existing.roundOff,
      }
    );

    const isFullCancel =
      metrics.netOrderedQty <= 0 && metrics.totalDispatchedQty <= 0;

    let nextStatus: OrderStatus;
    if (isFullCancel) {
      nextStatus = 'Cancelled';
    } else if (existing.status === 'Draft') {
      nextStatus = 'Draft';
    } else {
      nextStatus = recomputeOrderStatus(
        existing.status as OrderStatus,
        metrics.totalOrderedQty,
        metrics.totalDispatchedQty,
        existing.invoiceNumber,
        existing.lrNumber,
        existing.toleranceClosed,
        metrics.lineItems
      );
    }

    const eventKind: OrderScrapEvent['kind'] = isFullCancel
      ? 'full_cancel'
      : 'partial_scrap';
    const scrapEvent: OrderScrapEvent = {
      id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: eventKind,
      reason,
      totalQtyDelta,
      totalValueDelta: Math.round(totalValueDelta),
      lineDeltas,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      timestampIso: nowIso,
      timestampLabel: nowLabel,
    };

    const nextScrapHistory = [
      ...(Array.isArray(existing.scrapHistory) ? existing.scrapHistory : []),
      scrapEvent,
    ].slice(-30);

    const timelineLabel = isFullCancel
      ? `Order Cancelled (${totalQtyDelta.toLocaleString('en-IN')} qty scrapped) — ${reason}`
      : `Partial Scrap: ${totalQtyDelta.toLocaleString('en-IN')} qty across ${lineDeltas.length} ${
          lineDeltas.length === 1 ? 'line' : 'lines'
        } — ${reason}`;

    const timeline = [
      ...(Array.isArray(existing.timeline) ? existing.timeline : []),
      {
        label: clampStr(timelineLabel, 240),
        timestamp: nowLabel,
        actor: caller.displayName,
      },
    ].slice(-50);

    const prevStatusBeforeCancel = isFullCancel
      ? existing.status
      : existing.previousStatusBeforeCancel || '';

    const [updated] = await db
      .update(orders)
      .set({
        lineItems: metrics.lineItems,
        totalOrderedQty: metrics.totalOrderedQty,
        totalDispatchedQty: metrics.totalDispatchedQty,
        totalScrappedQty: metrics.totalScrappedQty,
        subtotal: metrics.subtotal,
        discountType: metrics.discountType,
        discountValue: metrics.discountValue,
        discountAmount: metrics.discountAmount,
        gstAmount: metrics.gstAmount,
        transportCharges: metrics.transportCharges,
        roundOff: metrics.roundOff,
        totalAmount: metrics.totalAmount,
        status: nextStatus,
        scrapReason: reason,
        scrappedAtIso: nowIso,
        scrappedByName: caller.displayName,
        scrappedByEmail: caller.email,
        previousStatusBeforeCancel: prevStatusBeforeCancel,
        scrapHistory: nextScrapHistory,
        timeline,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to scrap or cancel order.');
  }
});

function metricsWillBeFullCancel(lines: OrderLineItem[], totalDispatchedQty: number): boolean {
  if (totalDispatchedQty > 0) return false;
  return lines.every((l) => {
    const ordered = Math.max(0, Number(l.orderedQty) || 0);
    const scrapped = getLineScrappedQty(l);
    return ordered - scrapped <= 0;
  });
}

router.post('/orders/:id/restore', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const orderId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const mode = body.mode === 'partial' ? 'partial' : 'full';
    const reason = clampStr(body.reason, 300).trim();
    if (!reason) {
      throw new HttpError(400, 'Please provide a reason for restoring this order or quantity.');
    }

    const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (orderRows.length === 0) throw new HttpError(404, 'Order not found.');
    const existing = orderRows[0];

    const existingLines = Array.isArray(existing.lineItems)
      ? (existing.lineItems as OrderLineItem[])
      : [];
    const currentTotalScrapped = existingLines.reduce(
      (sum, l) => sum + getLineScrappedQty(l),
      0
    );

    if (existing.status !== 'Cancelled' && currentTotalScrapped <= 0) {
      throw new HttpError(400, 'This order has no cancelled status or scrapped quantity to restore.');
    }

    const requestedMap = new Map<number, number>();
    if (mode === 'partial' && Array.isArray(body.lineRestores)) {
      for (const item of body.lineRestores) {
        if (!item || typeof item !== 'object') continue;
        const idx = Number((item as Record<string, unknown>).lineIndex);
        const delta = Number((item as Record<string, unknown>).restoreQtyDelta);
        if (Number.isInteger(idx) && idx >= 0 && idx < existingLines.length && Number.isFinite(delta) && delta > 0) {
          requestedMap.set(idx, Math.round(delta * 100) / 100);
        }
      }
    }

    const nowIso = new Date().toISOString();
    const nowLabel = formatTimestampLabel();
    const lineDeltas: OrderScrapLineDelta[] = [];
    let totalQtyRestored = 0;
    let totalValueRestored = 0;

    const updatedLines: OrderLineItem[] = existingLines.map((line, idx) => {
      const currentScrapped = getLineScrappedQty(line);
      if (currentScrapped <= 0) return line;
      const rawRestore =
        mode === 'full' ? currentScrapped : requestedMap.get(idx) ?? 0;
      const clampedRestore = Math.max(
        0,
        Math.min(currentScrapped, Math.round(rawRestore * 100) / 100)
      );
      if (clampedRestore <= 0) return line;

      const nextScrapped = Math.max(
        0,
        Math.round((currentScrapped - clampedRestore) * 100) / 100
      );
      totalQtyRestored += clampedRestore;
      totalValueRestored += Math.round(clampedRestore * (Number(line.rate) || 0));
      lineDeltas.push({
        lineIndex: idx,
        itemName: clampStr(line.itemName, 140),
        subQuality: line.subQuality ? clampStr(line.subQuality, 80) : undefined,
        unit: clampStr(line.unit, 20),
        qtyDelta: -clampedRestore,
        scrappedAfter: nextScrapped,
      });

      const nextLine: OrderLineItem = {
        ...line,
        scrappedQty: nextScrapped > 0 ? nextScrapped : undefined,
      };
      if (nextScrapped <= 0) {
        delete nextLine.scrappedQty;
        delete nextLine.scrapReason;
        delete nextLine.scrappedAt;
      }
      return nextLine;
    });

    totalQtyRestored = Math.round(totalQtyRestored * 100) / 100;
    if (totalQtyRestored <= 0 && existing.status !== 'Cancelled') {
      throw new HttpError(400, 'Select at least one scrapped quantity to restore.');
    }

    const metrics = computeOrderMetrics(
      updatedLines,
      existing.toleranceClosed,
      {
        type: existing.discountType,
        value: existing.discountValue,
      },
      {
        transportCharges: existing.transportCharges,
        roundOff: existing.roundOff,
      }
    );

    let nextStatus: OrderStatus;
    if (metrics.netOrderedQty <= 0 && metrics.totalDispatchedQty <= 0) {
      nextStatus = 'Cancelled';
    } else if (existing.status === 'Cancelled') {
      if (existing.previousStatusBeforeCancel === 'Draft') {
        nextStatus = 'Draft';
      } else {
        nextStatus = recomputeOrderStatus(
          'Open',
          metrics.totalOrderedQty,
          metrics.totalDispatchedQty,
          existing.invoiceNumber,
          existing.lrNumber,
          existing.toleranceClosed,
          metrics.lineItems
        );
      }
    } else {
      const baseStatus: OrderStatus =
        existing.status === 'Ready to Close' || existing.status === 'Closed'
          ? 'Open'
          : (existing.status as OrderStatus);
      nextStatus = recomputeOrderStatus(
        baseStatus,
        metrics.totalOrderedQty,
        metrics.totalDispatchedQty,
        existing.invoiceNumber,
        existing.lrNumber,
        existing.toleranceClosed,
        metrics.lineItems
      );
    }

    const restoreEvent: OrderScrapEvent = {
      id: `rst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'restore',
      reason,
      totalQtyDelta: -totalQtyRestored,
      totalValueDelta: -Math.round(totalValueRestored),
      lineDeltas,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      timestampIso: nowIso,
      timestampLabel: nowLabel,
    };

    const nextScrapHistory = [
      ...(Array.isArray(existing.scrapHistory) ? existing.scrapHistory : []),
      restoreEvent,
    ].slice(-30);

    const timelineLabel =
      existing.status === 'Cancelled' && nextStatus !== 'Cancelled'
        ? `Order Restored to ${nextStatus} (+${totalQtyRestored.toLocaleString('en-IN')} qty) — ${reason}`
        : `Scrapped Qty Restored (+${totalQtyRestored.toLocaleString('en-IN')} qty) — ${reason}`;

    const timeline = [
      ...(Array.isArray(existing.timeline) ? existing.timeline : []),
      {
        label: clampStr(timelineLabel, 240),
        timestamp: nowLabel,
        actor: caller.displayName,
      },
    ].slice(-50);

    const hasRemainingScrap = metrics.totalScrappedQty > 0;

    const [updated] = await db
      .update(orders)
      .set({
        lineItems: metrics.lineItems,
        totalOrderedQty: metrics.totalOrderedQty,
        totalDispatchedQty: metrics.totalDispatchedQty,
        totalScrappedQty: metrics.totalScrappedQty,
        subtotal: metrics.subtotal,
        discountType: metrics.discountType,
        discountValue: metrics.discountValue,
        discountAmount: metrics.discountAmount,
        gstAmount: metrics.gstAmount,
        transportCharges: metrics.transportCharges,
        roundOff: metrics.roundOff,
        totalAmount: metrics.totalAmount,
        status: nextStatus,
        scrapReason: hasRemainingScrap ? existing.scrapReason : '',
        scrappedAtIso: hasRemainingScrap ? existing.scrappedAtIso : '',
        scrappedByName: hasRemainingScrap ? existing.scrappedByName : '',
        scrappedByEmail: hasRemainingScrap ? existing.scrappedByEmail : '',
        previousStatusBeforeCancel: nextStatus === 'Cancelled' ? existing.previousStatusBeforeCancel : '',
        scrapHistory: nextScrapHistory,
        timeline,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to restore order.');
  }
});

router.put('/orders/:id/super-admin-edit', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);
    const orderId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (orderRows.length === 0) throw new HttpError(404, 'Order not found.');
    const existing = orderRows[0];

    const lineItems = Array.isArray(body.lineItems)
      ? (body.lineItems as OrderLineItem[])
      : (existing.lineItems as OrderLineItem[]);
    const toleranceClosed = Boolean(body.toleranceClosed);
    const invoiceNumber = clampStr(body.invoiceNumber, 60);
    const lrNumber = clampStr(body.lrNumber, 60);
    const nextDiscountType =
      body.discountType !== undefined
        ? body.discountType === 'flat'
          ? 'flat'
          : 'percent'
        : existing.discountType;
    const nextDiscountValue =
      body.discountValue !== undefined
        ? Math.max(0, toNum(body.discountValue, 0))
        : existing.discountValue;
    const nextTransportCharges =
      body.transportCharges !== undefined
        ? Math.max(0, toNum(body.transportCharges, 0))
        : existing.transportCharges;
    const nextRoundOff =
      body.roundOff !== undefined
        ? toNum(body.roundOff, 0)
        : existing.roundOff;
    const metrics = computeOrderMetrics(
      lineItems,
      toleranceClosed,
      {
        type: nextDiscountType,
        value: nextDiscountValue,
      },
      {
        transportCharges: nextTransportCharges,
        roundOff: nextRoundOff,
      }
    );

    const statusMode = String(body.statusMode || 'auto');
    const nextStatus =
      statusMode === 'auto'
        ? recomputeOrderStatus(
            existing.status === 'Closed' ? 'Open' : (existing.status as OrderStatus),
            metrics.totalOrderedQty,
            metrics.totalDispatchedQty,
            invoiceNumber,
            lrNumber,
            toleranceClosed,
            metrics.lineItems
          )
        : (statusMode as OrderStatus);

    const timeline = [
      ...(Array.isArray(existing.timeline) ? existing.timeline : []),
      {
        label: body.editReason
          ? `Edited by Super Admin: ${clampStr(body.editReason, 120)}`
          : 'Order updated by Super Admin',
        timestamp: formatTimestampLabel(),
        actor: caller.displayName,
      },
    ];

    const [updated] = await db
      .update(orders)
      .set({
        orderDate: clampStr(body.orderDate, 20, existing.orderDate),
        dueDate: clampStr(body.dueDate, 20),
        poRef: clampStr(body.poRef, 60),
        priority: clampStr(body.priority, 30, existing.priority),
        paymentTerms: clampStr(body.paymentTerms, 80, existing.paymentTerms),
        transport: clampStr(body.transport, 100),
        transportMode:
          body.transportMode !== undefined
            ? clampStr(body.transportMode, 40)
            : existing.transportMode,
        bookingStation:
          body.bookingStation !== undefined
            ? clampStr(body.bookingStation, 100)
            : existing.bookingStation,
        lrNumber,
        invoiceNumber,
        baleCount: Math.max(0, Math.round(toNum(body.baleCount, 0) * 100) / 100),
        toleranceClosed,
        notes: clampStr(body.notes, 600),
        status: nextStatus,
        lineItems: metrics.lineItems,
        totalOrderedQty: metrics.totalOrderedQty,
        totalDispatchedQty: metrics.totalDispatchedQty,
        totalScrappedQty: metrics.totalScrappedQty,
        subtotal: metrics.subtotal,
        discountType: metrics.discountType,
        discountValue: metrics.discountValue,
        discountAmount: metrics.discountAmount,
        gstAmount: metrics.gstAmount,
        transportCharges: metrics.transportCharges,
        roundOff: metrics.roundOff,
        totalAmount: metrics.totalAmount,
        timeline,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    if (updated.notes) {
      const prevMentions = extractMentionsFromText(existing.notes);
      const nextMentions = extractMentionsFromText(updated.notes);
      if (nextMentions.length > 0) {
        const allowedExternalEmails = [
          updated.portalEnabled ? updated.partyPortalGmail : '',
          updated.agentPortalEnabled ? updated.agentPortalGmail : '',
        ].filter(Boolean);
        void dispatchUserNotifications({
          sourceType: 'order_remark',
          sourceId: updated.id,
          sourceRef: updated.globalOrderNumber,
          actorUid: caller.uid,
          actorName: caller.displayName,
          actorEmail: caller.email,
          actorRole: caller.role,
          text: updated.notes,
          explicitMentions: nextMentions,
          previousMentions: prevMentions,
          staffOnly: false,
          allowedExternalEmails,
          mentionTitle: `${caller.displayName} tagged you in ${updated.globalOrderNumber} remarks`,
          excerpt: updated.notes,
        });
      }
    }

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to edit sales order.');
  }
});

// =========================================================================
// Sales Order Deadline Extension / Revision (Admin & Super Admin Only)
// =========================================================================

router.patch('/orders/:id/deadline', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);

    const orderId = clampStr(req.params.id, 128);
    if (!orderId) throw new HttpError(400, 'Order ID is required.');

    const body = (req.body || {}) as {
      dueDate?: string;
      lineDeadlines?: Array<{ lineIndex?: number; lineDeadline?: string }>;
      reason?: string;
    };

    const reason = clampStr(body.reason, 300);
    if (reason.length < 5) {
      throw new HttpError(
        400,
        'Please provide a clear reason (at least 5 characters) for changing the deadline.'
      );
    }

    const rawDue = body.dueDate !== undefined ? String(body.dueDate || '').trim() : undefined;
    let nextOrderDueDate: string | undefined;
    if (rawDue !== undefined) {
      if (rawDue === '') {
        nextOrderDueDate = '';
      } else {
        const validDue = normalizeIsoDateOnly(rawDue);
        if (!validDue) {
          throw new HttpError(400, 'Order deadline must be a valid YYYY-MM-DD date.');
        }
        nextOrderDueDate = validDue;
      }
    }

    const updatedOrder = await db.transaction(async (tx) => {
      const rows = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      if (rows.length === 0) throw new HttpError(404, 'Sales order not found.');
      const existing = rows[0];

      if (existing.status === 'Closed' || existing.status === 'Cancelled') {
        throw new HttpError(
          400,
          `Cannot modify deadlines on a ${existing.status} sales order.`
        );
      }

      const currentLines: OrderLineItem[] = Array.isArray(existing.lineItems)
        ? (existing.lineItems as OrderLineItem[]).map((l) => ({ ...l }))
        : [];

      const now = new Date();
      const nowIso = now.toISOString();
      const tsLabel = formatTimestampLabel();
      const newRevisions: OrderDeadlineRevision[] = [];
      const auditChanges: Array<{ field: string; before: string; after: string }> = [];

      const prevOrderDue = normalizeIsoDateOnly(existing.dueDate);
      const finalOrderDue =
        nextOrderDueDate !== undefined ? nextOrderDueDate : prevOrderDue;

      if (finalOrderDue !== prevOrderDue) {
        newRevisions.push({
          id: makeSafeId('dlr'),
          scope: 'order',
          previousDate: prevOrderDue || 'None',
          newDate: finalOrderDue || 'None',
          reason,
          changedByName: caller.displayName,
          changedByEmail: caller.email,
          changedByRole: caller.role,
          changedAtIso: nowIso,
          timestampLabel: tsLabel,
        });
        auditChanges.push({
          field: 'Order Deadline',
          before: prevOrderDue || 'None',
          after: finalOrderDue || 'None',
        });
      }

      if (Array.isArray(body.lineDeadlines)) {
        for (const entry of body.lineDeadlines) {
          if (!entry || typeof entry !== 'object') continue;
          const idx = Math.floor(Number(entry.lineIndex));
          if (!Number.isInteger(idx) || idx < 0 || idx >= currentLines.length) {
            throw new HttpError(400, 'Invalid line item index in deadline update.');
          }
          const rawLineDate = String(entry.lineDeadline || '').trim();
          let normalizedLineDate = '';
          if (rawLineDate !== '') {
            normalizedLineDate = normalizeIsoDateOnly(rawLineDate);
            if (!normalizedLineDate) {
              throw new HttpError(
                400,
                `Line #${idx + 1} deadline must be a valid YYYY-MM-DD date.`
              );
            }
          }

          const line = currentLines[idx];
          const prevLineDate = normalizeIsoDateOnly(line.lineDeadline);
          if (normalizedLineDate !== prevLineDate) {
            if (normalizedLineDate) {
              line.lineDeadline = normalizedLineDate;
            } else {
              delete line.lineDeadline;
            }
            newRevisions.push({
              id: makeSafeId('dlr'),
              scope: 'line',
              lineIndex: idx,
              itemName: line.itemName || `Line #${idx + 1}`,
              previousDate: prevLineDate || 'Order Default',
              newDate: normalizedLineDate || 'Order Default',
              reason,
              changedByName: caller.displayName,
              changedByEmail: caller.email,
              changedByRole: caller.role,
              changedAtIso: nowIso,
              timestampLabel: tsLabel,
            });
            auditChanges.push({
              field: `Line #${idx + 1} (${line.itemName || 'Item'}) Deadline`,
              before: prevLineDate || 'Order Default',
              after: normalizedLineDate || 'Order Default',
            });
          }
        }
      }

      if (newRevisions.length === 0) {
        throw new HttpError(400, 'No deadline changes detected.');
      }

      const existingHistory = Array.isArray(existing.deadlineHistory)
        ? (existing.deadlineHistory as OrderDeadlineRevision[])
        : [];
      const nextHistory = [...existingHistory, ...newRevisions];

      const summaryParts = auditChanges.map((c) => `${c.field}: ${c.before} → ${c.after}`);
      const timelineLabel = `Deadline Updated (${summaryParts.join('; ')}) — Reason: ${reason}`;

      const nextTimeline = [
        ...(Array.isArray(existing.timeline) ? existing.timeline : []),
        {
          label: timelineLabel.slice(0, 260),
          timestamp: tsLabel,
          actor: caller.displayName,
        },
      ];

      const [updated] = await tx
        .update(orders)
        .set({
          dueDate: finalOrderDue,
          lineItems: currentLines,
          deadlineHistory: nextHistory,
          timeline: nextTimeline,
          updatedAt: now,
        })
        .where(eq(orders.id, orderId))
        .returning();

      await appendServerAuditEntryTx(tx, caller, {
        module: 'Sales Orders',
        action: 'UPDATE',
        severity: 'warning',
        entityType: 'Sales Order Deadline',
        entityId: existing.id,
        entityRef: existing.globalOrderNumber,
        summary: `Updated deadline on ${existing.globalOrderNumber} (${existing.partyName}): ${summaryParts.join('; ')}`,
        reason,
        changes: auditChanges,
      });

      return updated;
    });

    broadcastDbEvent(['orders', 'auditLogs']);
    return res.json(updatedOrder);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update sales order deadline.');
  }
});

router.post('/orders/:id/messages', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const orderId = clampStr(req.params.id, 128);
    const text = clampStr(req.body?.text, 600);
    if (!text) throw new HttpError(400, 'Message cannot be empty.');

    const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (orderRows.length === 0) throw new HttpError(404, 'Order not found.');
    const existing = orderRows[0];

    if (!caller.isStaff) {
      const canAccess =
        (Boolean(caller.partyId) && existing.partyId === caller.partyId) ||
        (existing.portalEnabled && existing.partyPortalGmail === caller.email) ||
        (existing.agentPortalEnabled && existing.agentPortalGmail === caller.email);
      if (!canAccess) throw new HttpError(403, 'Access denied to this order.');
    }

    const senderUsername = await resolveCallerUsername(
      caller.uid,
      caller.displayName,
      caller.email
    );
    const mentions = extractMentionsServer(text);

    const now = new Date();
    const newMsg = {
      sender: caller.displayName,
      senderUsername,
      role: caller.role,
      text,
      ...(mentions.length > 0 ? { mentions } : {}),
      time: formatTimestampLabel(now),
      sentAtIso: now.toISOString(),
    };
    const nextMessages = [
      ...(Array.isArray(existing.messages) ? existing.messages : []),
      newMsg,
    ];

    const [updated] = await db
      .update(orders)
      .set({ messages: nextMessages, updatedAt: now })
      .where(eq(orders.id, orderId))
      .returning();

    const allowedPortalGmails = [
      existing.portalEnabled ? existing.partyPortalGmail : '',
      existing.agentPortalEnabled ? existing.agentPortalGmail : '',
    ].filter(Boolean);

    broadcastInboxMessageDelta(
      {
        channel: 'order',
        entityId: orderId,
        threadKey: `order:${orderId}`,
        refNumber: existing.globalOrderNumber,
        partyName: existing.partyName,
        senderUid: caller.uid,
        senderName: caller.displayName,
        senderUsername,
        senderRole: caller.role,
        message: newMsg,
        updatedAtIso: now.toISOString(),
        status: updated.status,
      },
      { staffOnly: false, allowedPortalGmails }
    );

    const orderReplyRecipients: string[] = caller.isStaff
      ? [...allowedPortalGmails]
      : [BOOTSTRAPPED_ADMIN_EMAIL, ...allowedPortalGmails];
    void dispatchUserNotifications({
      sourceType: 'order_chat',
      sourceId: orderId,
      sourceRef: existing.globalOrderNumber,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      text,
      explicitMentions: mentions,
      replyRecipientEmails: orderReplyRecipients,
      staffOnly: false,
      allowedExternalEmails: allowedPortalGmails,
      mentionTitle: `${caller.displayName} tagged you on Order ${existing.globalOrderNumber}`,
      replyTitle: `${caller.displayName} replied on Order ${existing.globalOrderNumber}`,
      excerpt: text,
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to append order message.');
  }
});

router.delete('/orders/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);
    await db.delete(orders).where(eq(orders.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete order.');
  }
});

// =========================================================================
// Support Tickets (CRM) Routes
// =========================================================================

router.post('/tickets', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = req.body as Record<string, unknown>;
    const nestedParty =
      body.party && typeof body.party === 'object' ? (body.party as Record<string, unknown>) : null;
    const partyId = clampStr(body.partyId || nestedParty?.id, 128);
    const subject = clampStr(body.subject, 160);
    if (!partyId || !subject) throw new HttpError(400, 'Party and subject are required.');

    const partyRows = await db.select().from(parties).where(eq(parties.id, partyId)).limit(1);
    if (partyRows.length === 0) throw new HttpError(404, 'Party not found.');
    const party = partyRows[0];

    if (!caller.isStaff) {
      const allowed =
        (Boolean(caller.partyId) && party.id === caller.partyId) ||
        (party.portalEnabled && party.portalGmail === caller.email) ||
        (party.agentPortalEnabled && party.agentPortalGmail === caller.email);
      if (!allowed) throw new HttpError(403, 'Not authorized to raise a ticket for this party.');
    }

    const id = makeSafeId('tkt');
    const ticketNumber = `TKT-${Date.now().toString().slice(-4)}`;
    const now = new Date();
    const [created] = await db
      .insert(tickets)
      .values({
        id,
        ticketNumber,
        partyId: party.id,
        partyName: formatPartyDisplayName(party.name, party.cityCode),
        partyCode: party.code,
        partyPortalGmail: party.portalGmail,
        portalEnabled: party.portalEnabled,
        agentId: party.agentId || '',
        agentName: party.agentName,
        agentPortalGmail: party.agentPortalGmail,
        agentPortalEnabled: party.agentPortalEnabled,
        orderRef: clampStr(body.orderRef, 40),
        category: clampStr(body.category, 80, 'General CRM Support'),
        department: clampStr(body.department, 60, 'General CRM'),
        priority: clampStr(body.priority, 20, 'Normal'),
        contactPhone: clampStr(body.contactPhone, 30),
        subject,
        description: clampStr(body.description, 1200),
        resolutionSummary: '',
        status: 'Open',
        raisedByRole: caller.role,
        raisedByName: caller.displayName,
        attachments: Array.isArray(body.attachments) ? body.attachments.slice(0, 20) : [],
        replies: [],
        ownerUid: caller.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const ticketAllowedGmails = [
      created.portalEnabled ? created.partyPortalGmail : '',
      created.agentPortalEnabled ? created.agentPortalGmail : '',
    ].filter(Boolean);
    broadcastDbEvent(['tickets'], {
      channel: 'ticket',
      entityId: created.id,
      senderUid: caller.uid,
      scope: { staffOnly: false, allowedPortalGmails: ticketAllowedGmails },
    });
    broadcastInboxMessageDelta(
      {
        channel: 'ticket',
        entityId: created.id,
        threadKey: `ticket:${created.id}`,
        refNumber: created.ticketNumber,
        partyName: created.partyName,
        senderUid: caller.uid,
        senderName: caller.displayName,
        senderRole: caller.role,
        message: {
          id: `ticket:${created.id}:desc`,
          sender: caller.displayName,
          role: caller.role,
          text: created.description || created.subject,
          time: formatTimestampLabel(now),
          sentAtIso: now.toISOString(),
        },
        updatedAtIso: now.toISOString(),
        status: created.status,
      },
      { staffOnly: false, allowedPortalGmails: ticketAllowedGmails }
    );

    const ticketInitMentions = extractMentionsFromText(
      `${created.subject || ''} ${created.description || ''}`
    );
    const ticketInitReplies = caller.isStaff
      ? [...ticketAllowedGmails]
      : [BOOTSTRAPPED_ADMIN_EMAIL];
    void dispatchUserNotifications({
      sourceType: 'ticket',
      sourceId: created.id,
      sourceRef: created.ticketNumber,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      text: created.description || created.subject,
      explicitMentions: ticketInitMentions,
      replyRecipientEmails: ticketInitReplies,
      staffOnly: false,
      allowedExternalEmails: ticketAllowedGmails,
      mentionTitle: `${caller.displayName} tagged you in Ticket ${created.ticketNumber}`,
      replyTitle: `${caller.displayName} opened Ticket ${created.ticketNumber}`,
      excerpt: created.description || created.subject,
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create support ticket.');
  }
});

router.patch('/tickets/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const ticketId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const rows = await db.select().from(tickets).where(eq(tickets.id, ticketId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Ticket not found.');
    const existing = rows[0];

    const isOwner =
      (Boolean(caller.partyId) && existing.partyId === caller.partyId) ||
      (existing.portalEnabled && existing.partyPortalGmail === caller.email) ||
      (existing.agentPortalEnabled && existing.agentPortalGmail === caller.email);

    if (!caller.isStaff && !isOwner) {
      throw new HttpError(403, 'Access denied to this ticket.');
    }

    const action = String(body.action || 'admin_update');
    const now = new Date();

    if (action === 'reply') {
      const text = clampStr(body.text, 1000);
      const replyAttachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 10) : [];
      if (!text && replyAttachments.length === 0) {
        throw new HttpError(400, 'Reply text or attachment is required.');
      }
      const senderUsername = await resolveCallerUsername(
        caller.uid,
        caller.displayName,
        caller.email
      );
      const mentions = extractMentionsServer(text);
      const newReply = {
        sender: caller.displayName,
        senderUsername,
        role: caller.role,
        text,
        ...(mentions.length > 0 ? { mentions } : {}),
        time: formatTimestampLabel(now),
        sentAtIso: now.toISOString(),
        ...(replyAttachments.length > 0 ? { attachments: replyAttachments } : {}),
      };
      const nextReplies = [
        ...(Array.isArray(existing.replies) ? existing.replies : []),
        newReply,
      ];
      const nextStatus =
        caller.isStaff && existing.status === 'Open' ? 'In Progress' : existing.status;
      const [updated] = await db
        .update(tickets)
        .set({ replies: nextReplies, status: nextStatus, updatedAt: now })
        .where(eq(tickets.id, ticketId))
        .returning();

      const allowedPortalGmails = [
        existing.portalEnabled ? existing.partyPortalGmail : '',
        existing.agentPortalEnabled ? existing.agentPortalGmail : '',
      ].filter(Boolean);
      broadcastInboxMessageDelta(
        {
          channel: 'ticket',
          entityId: ticketId,
          threadKey: `ticket:${ticketId}`,
          refNumber: existing.ticketNumber,
          partyName: existing.partyName,
          senderUid: caller.uid,
          senderName: caller.displayName,
          senderUsername,
          senderRole: caller.role,
          message: newReply,
          updatedAtIso: now.toISOString(),
          status: nextStatus,
        },
        { staffOnly: false, allowedPortalGmails }
      );

      const ticketReplyRecipients: string[] = caller.isStaff
        ? [...allowedPortalGmails]
        : [BOOTSTRAPPED_ADMIN_EMAIL, ...allowedPortalGmails];
      void dispatchUserNotifications({
        sourceType: 'ticket',
        sourceId: ticketId,
        sourceRef: existing.ticketNumber,
        actorUid: caller.uid,
        actorName: caller.displayName,
        actorEmail: caller.email,
        actorRole: caller.role,
        text,
        explicitMentions: mentions,
        replyRecipientEmails: ticketReplyRecipients,
        staffOnly: false,
        allowedExternalEmails: allowedPortalGmails,
        mentionTitle: `${caller.displayName} tagged you in Ticket ${existing.ticketNumber}`,
        replyTitle: `${caller.displayName} replied on Ticket ${existing.ticketNumber}`,
        excerpt: text || 'Sent an attachment',
      });

      return res.json(updated);
    }

    if (action === 'attachments') {
      const added = Array.isArray(body.attachments) ? body.attachments : [];
      const merged = [...(Array.isArray(existing.attachments) ? existing.attachments : []), ...added].slice(
        0,
        20
      );
      const [updated] = await db
        .update(tickets)
        .set({ attachments: merged, updatedAt: now })
        .where(eq(tickets.id, ticketId))
        .returning();
      broadcastDbEvent(['tickets'], {
        channel: 'ticket',
        entityId: ticketId,
        senderUid: caller.uid,
      });
      return res.json(updated);
    }

    if (action === 'resolve_by_party') {
      const note = clampStr(body.note, 600);
      const nextReplies = note
        ? [
            ...(Array.isArray(existing.replies) ? existing.replies : []),
            {
              sender: caller.displayName,
              role: caller.role,
              text: `Marked resolved: ${note}`,
              time: formatTimestampLabel(now),
              sentAtIso: now.toISOString(),
            },
          ]
        : existing.replies;
      const [updated] = await db
        .update(tickets)
        .set({
          status: 'Resolved',
          resolutionSummary: note || existing.resolutionSummary || 'Resolved by party',
          replies: nextReplies,
          updatedAt: now,
        })
        .where(eq(tickets.id, ticketId))
        .returning();
      broadcastDbEvent(['tickets'], {
        channel: 'ticket',
        entityId: ticketId,
        senderUid: caller.uid,
      });
      return res.json(updated);
    }

    // Admin/Staff field updates
    assertStaff(caller);
    const patch: Partial<typeof tickets.$inferInsert> = { updatedAt: now };
    if (body.status !== undefined) patch.status = clampStr(body.status, 30, existing.status);
    if (body.priority !== undefined) patch.priority = clampStr(body.priority, 20, existing.priority);
    if (body.department !== undefined)
      patch.department = clampStr(body.department, 60, existing.department);
    if (body.resolutionSummary !== undefined)
      patch.resolutionSummary = clampStr(body.resolutionSummary, 600);

    const [updated] = await db
      .update(tickets)
      .set(patch)
      .where(eq(tickets.id, ticketId))
      .returning();
    broadcastDbEvent(['tickets'], {
      channel: 'ticket',
      entityId: ticketId,
      senderUid: caller.uid,
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update support ticket.');
  }
});

router.delete('/tickets/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);
    await db.delete(tickets).where(eq(tickets.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete support ticket.');
  }
});

// =========================================================================
// Packing Slips & FIFO Order Allocation / Settlement Routes
// =========================================================================

type TxClient = Parameters<Parameters<typeof db.transaction>[0]>[0];

function parseManualAllocationsInput(
  raw: unknown,
  normItems: PackingSlipLineItem[],
  partyOrderMap: Map<string, SalesOrder>
): ManualPackingAllocationInput[] {
  if (!Array.isArray(raw)) return [];
  const parsed: ManualPackingAllocationInput[] = [];
  const sumByItem = new Map<number, number>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const packingItemIndex = Number(rec.packingItemIndex);
    const orderId = clampStr(rec.orderId, 128);
    const orderLineIndex = Number(rec.orderLineIndex);
    const allocatedQty = roundQty(Math.max(0, toNum(rec.allocatedQty, 0)));

    if (!Number.isInteger(packingItemIndex) || packingItemIndex < 0 || packingItemIndex >= normItems.length) {
      throw new HttpError(400, 'Manual allocation references an invalid packing slip item.');
    }
    if (allocatedQty <= 0) continue;

    const targetOrder = partyOrderMap.get(orderId);
    if (!targetOrder) {
      throw new HttpError(
        400,
        'Manual allocation order must belong to the selected party.'
      );
    }
    const orderLines = Array.isArray(targetOrder.lineItems) ? targetOrder.lineItems : [];
    if (!Number.isInteger(orderLineIndex) || orderLineIndex < 0 || orderLineIndex >= orderLines.length) {
      throw new HttpError(400, 'Manual allocation references an invalid sales order line.');
    }

    const nextSum = roundQty((sumByItem.get(packingItemIndex) || 0) + allocatedQty);
    const maxItemQty = roundQty(Number(normItems[packingItemIndex].quantity) || 0);
    if (nextSum > maxItemQty + 0.01) {
      throw new HttpError(
        400,
        `Manual allocation (${nextSum}) exceeds packed quantity (${maxItemQty}) for ${normItems[packingItemIndex].qualityName || 'item'}.`
      );
    }
    sumByItem.set(packingItemIndex, nextSum);

    parsed.push({
      packingItemIndex,
      orderId,
      orderLineIndex,
      allocatedQty,
    });
  }

  return parsed;
}

async function settlePackingSlipInTx(
  tx: TxClient,
  params: {
    slip: typeof packingSlips.$inferSelect;
    normItems: PackingSlipLineItem[];
    preferredOrderId: string;
    allocationMode: PackingAllocationInputMode;
    rawManualAllocations: unknown;
    previousAllocations: PackingAllocation[];
    caller: CallerIdentity;
    now: Date;
    actionVerb: 'allocated' | 'updated' | 'reconciled';
  }
) {
  const {
    slip,
    normItems,
    preferredOrderId,
    allocationMode,
    rawManualAllocations,
    previousAllocations,
    caller,
    now,
    actionVerb,
  } = params;

  const prevOrderIds = Array.from(
    new Set(previousAllocations.map((a) => a.orderId).filter(Boolean))
  );

  // Lock all orders belonging to this party (and any previously linked orders if party changed)
  const lockCondition =
    prevOrderIds.length > 0
      ? or(eq(orders.partyId, slip.partyId), inArray(orders.id, prevOrderIds))
      : eq(orders.partyId, slip.partyId);

  const lockedOrdersRaw = await tx
    .select()
    .from(orders)
    .where(lockCondition)
    .for('update');

  const lockedOrders = lockedOrdersRaw as unknown as SalesOrder[];
  const partyOrders = lockedOrders.filter((o) => o.partyId === slip.partyId);
  const partyOrderMap = new Map<string, SalesOrder>(partyOrders.map((o) => [o.id, o]));
  const allLockedOrderIds = lockedOrders.map((o) => o.id);

  const otherSlipAllocations =
    allLockedOrderIds.length > 0
      ? ((await tx
          .select()
          .from(packingAllocations)
          .where(
            and(
              inArray(packingAllocations.orderId, allLockedOrderIds),
              ne(packingAllocations.packingSlipId, slip.id)
            )
          )) as unknown as PackingAllocation[])
      : [];

  const manualAllocations =
    allocationMode === 'manual'
      ? parseManualAllocationsInput(rawManualAllocations, normItems, partyOrderMap)
      : [];

  const plan = computeFifoAllocationPlan({
    partyOrders,
    slipItems: normItems,
    slipBaleCount: Number(slip.baleCount) || 0,
    preferredOrderId,
    otherSlipAllocations,
    previousSlipAllocations: previousAllocations,
    allocationMode,
    manualAllocations,
  });

  // Replace this slip's allocations cleanly inside the transaction
  await tx
    .delete(packingAllocations)
    .where(eq(packingAllocations.packingSlipId, slip.id));

  const insertedAllocations: (typeof packingAllocations.$inferSelect)[] = [];
  if (plan.rows.length > 0) {
    const rowsToInsert = plan.rows.map((row) => ({
      id: makeSafeId('pal'),
      packingSlipId: slip.id,
      packingSlipNumber: slip.serialNumber,
      packingSlipDate: slip.date,
      packingItemIndex: row.packingItemIndex,
      partyId: slip.partyId,
      orderId: row.orderId,
      orderNumber: row.orderNumber,
      orderLineIndex: row.orderLineIndex,
      qualityName: row.qualityName,
      unit: row.unit,
      allocatedQty: row.allocatedQty,
      allocatedBales: row.allocatedBales,
      allocationMode: row.allocationMode,
      settlementEffect: row.settlementEffect,
      ownerUid: caller.uid,
      createdAt: now,
      updatedAt: now,
    }));
    const saved = await tx
      .insert(packingAllocations)
      .values(rowsToInsert)
      .returning();
    insertedAllocations.push(...saved);
  }

  // Update slip's unallocatedQty and primary orderId/orderNumber if blank
  const firstAllocatedRow = plan.rows.find((r) => Boolean(r.orderId));
  const resolvedOrderId = slip.orderId || firstAllocatedRow?.orderId || '';
  const resolvedOrderNumber = slip.orderNumber || firstAllocatedRow?.orderNumber || '';

  const [updatedSlip] = await tx
    .update(packingSlips)
    .set({
      orderId: resolvedOrderId,
      orderNumber: resolvedOrderNumber,
      unallocatedQty: plan.unallocatedQty,
      updatedAt: now,
    })
    .where(eq(packingSlips.id, slip.id))
    .returning();

  // Recompute EVERY impacted order (union of previous and new order IDs)
  const impactedOrderIds = Array.from(
    new Set([...prevOrderIds, ...plan.impactedOrderIds])
  );
  const lockedOrderMap = new Map<string, SalesOrder>(lockedOrders.map((o) => [o.id, o]));

  const settledOrders: string[] = [];
  const toleranceSettledOrders: string[] = [];
  const partiallyUpdatedOrders: string[] = [];

  for (const orderId of impactedOrderIds) {
    const order = lockedOrderMap.get(orderId);
    if (!order) continue;

    const prevForOrder = previousAllocations.filter((a) => a.orderId === orderId);
    const nextForOrder = insertedAllocations.filter((a) => a.orderId === orderId);
    const otherForOrder = otherSlipAllocations.filter((a) => a.orderId === orderId);

    const recomputed = recomputeOrderAfterAllocations({
      order,
      previousSlipAllocationsForOrder: prevForOrder,
      nextSlipAllocationsForOrder: nextForOrder,
      otherSlipAllocationsForOrder: otherForOrder,
    });

    const allocatedQtyForOrder = roundQty(
      nextForOrder.reduce((s, a) => s + (Number(a.allocatedQty) || 0), 0)
    );
    const allocatedBalesForOrder = roundQty(
      nextForOrder.reduce((s, a) => s + (Number(a.allocatedBales) || 0), 0)
    );

    let timelineLabel = '';
    if (allocatedQtyForOrder > 0) {
      const effectTag = recomputed.settledByTolerance
        ? ' · Auto-settled (±5%)'
        : recomputed.settledFully
          ? ' · Settled 100%'
          : '';
      const baleTag = allocatedBalesForOrder > 0 ? `, ${allocatedBalesForOrder} bales` : '';
      timelineLabel = `Packing Slip ${slip.serialNumber} ${actionVerb} (${allocatedQtyForOrder} units${baleTag}${effectTag})`;
    } else {
      timelineLabel = `Packing Slip ${slip.serialNumber} allocation adjusted`;
    }

    const nextTimeline = [
      ...(Array.isArray(order.timeline) ? order.timeline : []),
      {
        label: timelineLabel,
        timestamp: formatTimestampLabel(),
        actor: caller.displayName,
      },
    ];

    const syncedLR =
      (order.lrNumber || '').trim() ||
      (allocatedQtyForOrder > 0 ? (slip.lrNumber || '').trim() : '');
    const syncedTransport =
      (order.transport || '').trim() ||
      (allocatedQtyForOrder > 0 ? (slip.transport || '').trim() : '');

    await tx
      .update(orders)
      .set({
        lineItems: recomputed.lineItems,
        totalOrderedQty: recomputed.totalOrderedQty,
        totalDispatchedQty: recomputed.totalDispatchedQty,
        dispatchedBales: recomputed.dispatchedBales,
        toleranceClosed: recomputed.toleranceClosed,
        lrNumber: syncedLR,
        transport: syncedTransport,
        status: recomputed.status,
        timeline: nextTimeline,
        updatedAt: now,
      })
      .where(eq(orders.id, orderId));

    if (allocatedQtyForOrder > 0) {
      if (recomputed.settledFully) {
        settledOrders.push(order.globalOrderNumber);
      } else if (recomputed.settledByTolerance) {
        toleranceSettledOrders.push(order.globalOrderNumber);
      } else {
        partiallyUpdatedOrders.push(order.globalOrderNumber);
      }
    }
  }

  const settlementSummary = buildSettlementSummary({
    settledOrders,
    toleranceSettledOrders,
    partiallyUpdatedOrders,
    totalAllocatedQty: plan.totalAllocatedQty,
    unallocatedQty: plan.unallocatedQty,
  });

  return {
    slip: updatedSlip || slip,
    allocations: insertedAllocations,
    settlementSummary,
  };
}

router.get('/packing-allocations', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const cleanEmail = caller.email;
    const orderIdFilter = clampStr(req.query.orderId, 128);
    const packingSlipIdFilter = clampStr(req.query.packingSlipId, 128);
    const partyIdFilter = clampStr(req.query.partyId, 128);

    const filters = [];
    if (orderIdFilter) filters.push(eq(packingAllocations.orderId, orderIdFilter));
    if (packingSlipIdFilter) filters.push(eq(packingAllocations.packingSlipId, packingSlipIdFilter));
    if (partyIdFilter) filters.push(eq(packingAllocations.partyId, partyIdFilter));

    if (!caller.isStaff) {
      const accessibleOrders = await db
        .select({ id: orders.id })
        .from(orders)
        .where(
          or(
            and(eq(orders.portalEnabled, true), eq(orders.partyPortalGmail, cleanEmail)),
            and(eq(orders.agentPortalEnabled, true), eq(orders.agentPortalGmail, cleanEmail))
          )
        );
      const accessibleSlips = await db
        .select({ id: packingSlips.id })
        .from(packingSlips)
        .where(
          or(
            and(eq(packingSlips.portalEnabled, true), eq(packingSlips.partyPortalGmail, cleanEmail)),
            and(eq(packingSlips.agentPortalEnabled, true), eq(packingSlips.agentPortalGmail, cleanEmail))
          )
        );
      const orderIds = accessibleOrders.map((r) => r.id);
      const slipIds = accessibleSlips.map((r) => r.id);
      if (orderIds.length === 0 && slipIds.length === 0) {
        return res.json([]);
      }
      const tenantConds = [];
      if (orderIds.length > 0) tenantConds.push(inArray(packingAllocations.orderId, orderIds));
      if (slipIds.length > 0) tenantConds.push(inArray(packingAllocations.packingSlipId, slipIds));
      filters.push(tenantConds.length === 1 ? tenantConds[0] : or(...tenantConds)!);
    }

    const query =
      filters.length > 0
        ? db
            .select()
            .from(packingAllocations)
            .where(filters.length === 1 ? filters[0] : and(...filters))
            .orderBy(desc(packingAllocations.packingSlipDate), desc(packingAllocations.createdAt))
        : db
            .select()
            .from(packingAllocations)
            .orderBy(desc(packingAllocations.packingSlipDate), desc(packingAllocations.createdAt));

    const rows = await query;
    return res.json(rows);
  } catch (err) {
    return handleDbError(res, err, 'Failed to fetch packing allocations.');
  }
});

router.post('/packing-slips/atomic', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const nestedParty =
      body.party && typeof body.party === 'object' ? (body.party as Record<string, unknown>) : null;
    const partyId = clampStr(body.partyId || nestedParty?.id, 128);
    if (!partyId) throw new HttpError(400, 'Party is required.');
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const allocationMode = normalizePackingAllocationMode(body.allocationMode);

    const result = await db.transaction(async (tx) => {
      const partyRows = await tx.select().from(parties).where(eq(parties.id, partyId)).limit(1);
      if (partyRows.length === 0) throw new HttpError(404, 'Party not found.');
      const party = partyRows[0];
      const now = new Date();

      const counter = await getNextCounterTx(tx, 'packing_slip');
      const serialNumber =
        clampStr(body.serialNumber, 30) || `${counter.prefix}-${counter.seq}`;
      const partySeq = Math.max(1, party.nextPackingSlipSeq || 1);
      const partySerialNumber =
        clampStr(body.partySerialNumber, 40) ||
        formatPartyPackingSlipNumber(party.code, partySeq);

      await tx
        .update(parties)
        .set({ nextPackingSlipSeq: partySeq + 1, updatedAt: now })
        .where(eq(parties.id, party.id));

      let totalQuantity = 0;
      let grandTotal = 0;
      const normItems: PackingSlipLineItem[] = rawItems.map((it: Record<string, unknown>, idx: number) => {
        const quantity = Math.max(0, toNum(it?.quantity, 0));
        const rate = Math.max(0, toNum(it?.rate, 0));
        const total = Math.round(quantity * rate * 100) / 100;
        totalQuantity += quantity;
        grandTotal += total;
        return {
          sr: idx + 1,
          qualityName: clampStr(it?.qualityName, 140),
          itemDescription: clampStr(it?.itemDescription, 200),
          quantity,
          unit: clampStr(it?.unit, 20, 'PAIRS') || 'PAIRS',
          rate,
          total,
        };
      });

      const preferredOrderId = clampStr(body.orderId, 128);
      const [slip] = await tx
        .insert(packingSlips)
        .values({
          id: makeSafeId('ps'),
          serialNumber,
          partySerialNumber,
          date: clampStr(body.date, 20, new Date().toISOString().slice(0, 10)),
          partyId: party.id,
          partyName: formatPartyDisplayName(party.name, party.cityCode),
          partyCode: party.code,
          partyPortalGmail: party.portalGmail,
          portalEnabled: party.portalEnabled,
          agentId: party.agentId || '',
          agentName: party.agentName,
          agentPortalGmail: party.agentPortalGmail,
          agentPortalEnabled: party.agentPortalEnabled,
          orderId: preferredOrderId,
          orderNumber: clampStr(body.orderNumber, 60),
          transport: clampStr(body.transport, 100),
          bookingStation: clampStr(body.bookingStation, 100),
          baleCount: Math.max(0, roundQty(toNum(body.baleCount, 0))),
          lrNumber: clampStr(body.lrNumber, 60),
          remarks: clampStr(body.remarks, 600),
          items: normItems,
          totalQuantity: Math.round(totalQuantity * 100) / 100,
          unallocatedQty: 0,
          grandTotal: Math.round(grandTotal * 100) / 100,
          packingSupervisor: clampStr(body.packingSupervisor, 120),
          billingManager: clampStr(body.billingManager, 120),
          taggedStakeholders: Array.isArray(body.taggedStakeholders)
            ? body.taggedStakeholders.map((s) => String(s))
            : ['Party'],
          stakeholderMessages: [],
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return settlePackingSlipInTx(tx, {
        slip,
        normItems,
        preferredOrderId,
        allocationMode,
        rawManualAllocations: body.manualAllocations,
        previousAllocations: [],
        caller,
        now,
        actionVerb: 'allocated',
      });
    });

    return res.status(201).json({
      ...result.slip,
      allocations: result.allocations,
      settlementSummary: result.settlementSummary,
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to create packing slip.');
  }
});

router.put('/packing-slips/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const nestedParty =
      body.party && typeof body.party === 'object' ? (body.party as Record<string, unknown>) : null;
    const requestedPartyId = clampStr(body.partyId || nestedParty?.id, 128);
    const allocationMode = normalizePackingAllocationMode(body.allocationMode);

    const result = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(packingSlips)
        .where(eq(packingSlips.id, id))
        .limit(1);
      if (existingRows.length === 0) throw new HttpError(404, 'Packing slip not found.');

      const previousAllocations = (await tx
        .select()
        .from(packingAllocations)
        .where(eq(packingAllocations.packingSlipId, id))) as unknown as PackingAllocation[];

      let partyPatch: Partial<typeof packingSlips.$inferInsert> = {};
      if (requestedPartyId) {
        const partyRows = await tx
          .select()
          .from(parties)
          .where(eq(parties.id, requestedPartyId))
          .limit(1);
        if (partyRows.length === 0) throw new HttpError(404, 'Party not found.');
        const party = partyRows[0];
        partyPatch = {
          partyId: party.id,
          partyName: formatPartyDisplayName(party.name, party.cityCode),
          partyCode: party.code,
          partyPortalGmail: party.portalGmail,
          portalEnabled: party.portalEnabled,
          agentId: party.agentId || '',
          agentName: party.agentName,
          agentPortalGmail: party.agentPortalGmail,
          agentPortalEnabled: party.agentPortalEnabled,
        };
      }

      const rawItems = Array.isArray(body.items) ? body.items : [];
      let totalQuantity = 0;
      let grandTotal = 0;
      const normItems: PackingSlipLineItem[] = rawItems.map((it: Record<string, unknown>, idx: number) => {
        const quantity = Math.max(0, toNum(it?.quantity, 0));
        const rate = Math.max(0, toNum(it?.rate, 0));
        const total = Math.round(quantity * rate * 100) / 100;
        totalQuantity += quantity;
        grandTotal += total;
        return {
          sr: idx + 1,
          qualityName: clampStr(it?.qualityName, 140),
          itemDescription: clampStr(it?.itemDescription, 200),
          quantity,
          unit: clampStr(it?.unit, 20, 'PAIRS') || 'PAIRS',
          rate,
          total,
        };
      });

      const now = new Date();
      const preferredOrderId = clampStr(body.orderId, 128);
      const [updated] = await tx
        .update(packingSlips)
        .set({
          ...partyPatch,
          date: clampStr(body.date, 20),
          orderId: preferredOrderId,
          orderNumber: clampStr(body.orderNumber, 60),
          transport: clampStr(body.transport, 100),
          bookingStation: clampStr(body.bookingStation, 100),
          baleCount: Math.max(0, roundQty(toNum(body.baleCount, 0))),
          lrNumber: clampStr(body.lrNumber, 60),
          remarks: clampStr(body.remarks, 600),
          items: normItems,
          totalQuantity: Math.round(totalQuantity * 100) / 100,
          grandTotal: Math.round(grandTotal * 100) / 100,
          packingSupervisor: clampStr(body.packingSupervisor, 120),
          billingManager: clampStr(body.billingManager, 120),
          taggedStakeholders: Array.isArray(body.taggedStakeholders)
            ? body.taggedStakeholders.map((s) => String(s))
            : undefined,
          updatedAt: now,
        })
        .where(eq(packingSlips.id, id))
        .returning();

      if (!updated) throw new HttpError(404, 'Packing slip not found.');

      return settlePackingSlipInTx(tx, {
        slip: updated,
        normItems,
        preferredOrderId,
        allocationMode,
        rawManualAllocations: body.manualAllocations,
        previousAllocations,
        caller,
        now,
        actionVerb: 'updated',
      });
    });

    return res.json({
      ...result.slip,
      allocations: result.allocations,
      settlementSummary: result.settlementSummary,
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to update packing slip.');
  }
});

router.patch('/packing-slips/:id/stakeholders', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const [updated] = await db
      .update(packingSlips)
      .set({
        taggedStakeholders: Array.isArray(body.taggedStakeholders)
          ? body.taggedStakeholders.map((s) => String(s))
          : [],
        packingSupervisor: clampStr(body.packingSupervisor, 120),
        billingManager: clampStr(body.billingManager, 120),
        updatedAt: new Date(),
      })
      .where(eq(packingSlips.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Packing slip not found.');
    broadcastDbEvent(['packingSlips'], {
      channel: 'packing',
      entityId: id,
      senderUid: caller.uid,
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update packing slip stakeholders.');
  }
});

router.post('/packing-slips/:id/messages', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const id = clampStr(req.params.id, 128);
    const rows = await db.select().from(packingSlips).where(eq(packingSlips.id, id)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Packing slip not found.');
    const slip = rows[0];

    if (!caller.isStaff) {
      const allowed =
        (Boolean(caller.partyId) && slip.partyId === caller.partyId) ||
        (slip.portalEnabled && slip.partyPortalGmail === caller.email) ||
        (slip.agentPortalEnabled && slip.agentPortalGmail === caller.email);
      if (!allowed) throw new HttpError(403, 'Access denied to this packing slip.');
    }

    const text = clampStr(req.body?.text, 600);
    if (!text) throw new HttpError(400, 'Message cannot be empty.');
    const senderUsername = await resolveCallerUsername(
      caller.uid,
      caller.displayName,
      caller.email
    );
    const mentions = extractMentionsServer(text);
    const now = new Date();
    const newSlipMsg = {
      id: makeSafeId('psm'),
      sender: caller.displayName,
      senderUsername,
      senderRole: caller.role,
      text,
      ...(mentions.length > 0 ? { mentions } : {}),
      taggedStakeholders: Array.isArray(req.body?.taggedStakeholders)
        ? req.body.taggedStakeholders.map((s: unknown) => String(s))
        : ['Party'],
      time: formatTimestampLabel(now),
      sentAtIso: now.toISOString(),
    };
    const nextMsgs = [
      ...(Array.isArray(slip.stakeholderMessages) ? slip.stakeholderMessages : []),
      newSlipMsg,
    ];
    const [updated] = await db
      .update(packingSlips)
      .set({ stakeholderMessages: nextMsgs, updatedAt: now })
      .where(eq(packingSlips.id, id))
      .returning();

    const allowedPortalGmails = [
      slip.portalEnabled ? slip.partyPortalGmail : '',
      slip.agentPortalEnabled ? slip.agentPortalGmail : '',
    ].filter(Boolean);
    broadcastInboxMessageDelta(
      {
        channel: 'packing',
        entityId: id,
        threadKey: `packing:${id}`,
        refNumber: slip.serialNumber,
        partyName: slip.partyName,
        senderUid: caller.uid,
        senderName: caller.displayName,
        senderUsername,
        senderRole: caller.role,
        message: {
          id: newSlipMsg.id,
          sender: newSlipMsg.sender,
          senderUsername: newSlipMsg.senderUsername,
          role: newSlipMsg.senderRole,
          text: newSlipMsg.text,
          mentions: newSlipMsg.mentions,
          taggedStakeholders: newSlipMsg.taggedStakeholders as PackingSlipStakeholder[],
          time: newSlipMsg.time,
          sentAtIso: newSlipMsg.sentAtIso,
        },
        updatedAtIso: now.toISOString(),
      },
      { staffOnly: false, allowedPortalGmails }
    );

    const slipReplyRecipients: string[] = caller.isStaff
      ? [...allowedPortalGmails]
      : [BOOTSTRAPPED_ADMIN_EMAIL, ...allowedPortalGmails];
    void dispatchUserNotifications({
      sourceType: 'packing_slip',
      sourceId: id,
      sourceRef: slip.serialNumber,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      text,
      explicitMentions: mentions,
      replyRecipientEmails: slipReplyRecipients,
      staffOnly: false,
      allowedExternalEmails: allowedPortalGmails,
      mentionTitle: `${caller.displayName} tagged you on Packing Slip ${slip.serialNumber}`,
      replyTitle: `${caller.displayName} replied on Packing Slip ${slip.serialNumber}`,
      excerpt: text,
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to add packing slip message.');
  }
});

router.post('/packing-slips/sync-order/:orderId', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const orderId = clampStr(req.params.orderId, 128);
    const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (orderRows.length === 0) return res.json(null);
    const order = orderRows[0] as unknown as SalesOrder;
    if (order.status === 'Draft' || order.status === 'Cancelled') return res.json(null);

    const existingLedgerRows = await db
      .select({ id: packingAllocations.id })
      .from(packingAllocations)
      .where(eq(packingAllocations.orderId, orderId))
      .limit(1);

    const orderSlips = (await db
      .select()
      .from(packingSlips)
      .where(eq(packingSlips.orderId, orderId))) as unknown as PackingSlip[];
    const slipIds = orderSlips.map((s) => s.id);
    const orderBales = await db
      .select()
      .from(baleMovements)
      .where(eq(baleMovements.orderId, orderId));
    const slipBales =
      slipIds.length > 0
        ? await db
            .select()
            .from(baleMovements)
            .where(inArray(baleMovements.packingSlipId, slipIds))
        : [];
    const baleMap = new Map<string, BaleMovement>();
    for (const b of [...orderBales, ...slipBales]) {
      baleMap.set(b.id, b as unknown as BaleMovement);
    }
    const relatedMovements = Array.from(baleMap.values());

    const computed = computeDeliveredOrderQuantities(order, orderSlips, relatedMovements);

    // If order is governed by the Packing Allocation Ledger, only sync transport/LR/invoice from delivered bales
    // without overwriting immediate Packing Slip settled quantities or Booked Bales.
    if (existingLedgerRows.length > 0) {
      const nextStatus = recomputeOrderStatus(
        order.status,
        order.totalOrderedQty,
        order.totalDispatchedQty,
        computed.syncedInvoice,
        computed.syncedLR,
        order.toleranceClosed,
        order.lineItems
      );
      const changed =
        nextStatus !== order.status ||
        computed.syncedLR !== order.lrNumber ||
        computed.syncedTransport !== order.transport ||
        computed.syncedInvoice !== order.invoiceNumber;

      if (changed) {
        await db
          .update(orders)
          .set({
            lrNumber: computed.syncedLR,
            transport: computed.syncedTransport,
            invoiceNumber: computed.syncedInvoice,
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, orderId));
      }
      const metrics = computeOrderMetrics(
        order.lineItems,
        order.toleranceClosed,
        {
          type: order.discountType,
          value: order.discountValue,
        },
        {
          transportCharges: order.transportCharges,
          roundOff: order.roundOff,
        }
      );
      return res.json({
        orderId: order.id,
        globalOrderNumber: order.globalOrderNumber,
        previousStatus: order.status,
        nextStatus,
        totalOrderedQty: metrics.totalOrderedQty,
        totalDispatchedQty: metrics.totalDispatchedQty,
        balanceDueQty: metrics.pendingQty,
        deliveredSlipCount: computed.deliveredSlips.length,
        deliveredBaleCount: computed.deliveredBales.length,
        changed,
      });
    }

    const metrics = computeOrderMetrics(
      computed.updatedLineItems,
      order.toleranceClosed,
      {
        type: order.discountType,
        value: order.discountValue,
      },
      {
        transportCharges: order.transportCharges,
        roundOff: order.roundOff,
      }
    );
    const nextStatus = recomputeOrderStatus(
      order.status,
      metrics.totalOrderedQty,
      metrics.totalDispatchedQty,
      computed.syncedInvoice,
      computed.syncedLR,
      order.toleranceClosed,
      metrics.lineItems
    );

    const changed =
      metrics.totalDispatchedQty !== order.totalDispatchedQty ||
      nextStatus !== order.status ||
      computed.syncedLR !== order.lrNumber ||
      computed.syncedInvoice !== order.invoiceNumber;

    if (changed) {
      await db
        .update(orders)
        .set({
          lineItems: metrics.lineItems,
          totalOrderedQty: metrics.totalOrderedQty,
          totalDispatchedQty: metrics.totalDispatchedQty,
          subtotal: metrics.subtotal,
          discountType: metrics.discountType,
          discountValue: metrics.discountValue,
          discountAmount: metrics.discountAmount,
          gstAmount: metrics.gstAmount,
          transportCharges: metrics.transportCharges,
          roundOff: metrics.roundOff,
          totalAmount: metrics.totalAmount,
          lrNumber: computed.syncedLR,
          transport: computed.syncedTransport,
          invoiceNumber: computed.syncedInvoice,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId));
    }

    return res.json({
      orderId: order.id,
      globalOrderNumber: order.globalOrderNumber,
      previousStatus: order.status,
      nextStatus,
      totalOrderedQty: metrics.totalOrderedQty,
      totalDispatchedQty: metrics.totalDispatchedQty,
      balanceDueQty: metrics.pendingQty,
      deliveredSlipCount: computed.deliveredSlips.length,
      deliveredBaleCount: computed.deliveredBales.length,
      changed,
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to sync sales order from packing slips.');
  }
});

router.post('/orders/reconcile-party', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const partyId = clampStr(req.body?.partyId, 128);

    const summary = await db.transaction(async (tx) => {
      const now = new Date();
      const targetSlips = partyId
        ? await tx
            .select()
            .from(packingSlips)
            .where(eq(packingSlips.partyId, partyId))
            .orderBy(asc(packingSlips.date), asc(packingSlips.createdAt))
        : await tx
            .select()
            .from(packingSlips)
            .orderBy(asc(packingSlips.date), asc(packingSlips.createdAt));

      if (targetSlips.length === 0) {
        return { slipsReconciled: 0, ordersUpdated: 0, message: 'No packing slips found to reconcile.' };
      }

      const existingAllocRows = await tx
        .select({ packingSlipId: packingAllocations.packingSlipId })
        .from(packingAllocations);
      const allocatedSlipSet = new Set(existingAllocRows.map((r) => r.packingSlipId));

      const unallocatedSlips = targetSlips.filter((s) => !allocatedSlipSet.has(s.id));
      let slipsReconciled = 0;
      const impactedOrders = new Set<string>();

      for (const slip of unallocatedSlips) {
        const normItems = Array.isArray(slip.items)
          ? (slip.items as PackingSlipLineItem[])
          : [];
        if (normItems.length === 0) continue;

        const settled = await settlePackingSlipInTx(tx, {
          slip,
          normItems,
          preferredOrderId: slip.orderId || '',
          allocationMode: 'auto_fifo',
          rawManualAllocations: [],
          previousAllocations: [],
          caller,
          now,
          actionVerb: 'reconciled',
        });

        slipsReconciled += 1;
        for (const a of settled.allocations) {
          if (a.orderId) impactedOrders.add(a.orderId);
        }
      }

      return {
        slipsReconciled,
        ordersUpdated: impactedOrders.size,
        message:
          slipsReconciled > 0
            ? `Reconciled ${slipsReconciled} packing slip${slipsReconciled === 1 ? '' : 's'} across ${impactedOrders.size} sales order${impactedOrders.size === 1 ? '' : 's'}.`
            : 'All packing slips are already reconciled in the allocation ledger.',
      };
    });

    return res.json(summary);
  } catch (err) {
    return handleDbError(res, err, 'Failed to reconcile sales order allocations.');
  }
});

router.delete('/packing-slips/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);

    const result = await db.transaction(async (tx) => {
      const slipRows = await tx
        .select()
        .from(packingSlips)
        .where(eq(packingSlips.id, id))
        .limit(1);
      if (slipRows.length === 0) throw new HttpError(404, 'Packing slip not found.');
      const slip = slipRows[0];

      const previousAllocations = (await tx
        .select()
        .from(packingAllocations)
        .where(eq(packingAllocations.packingSlipId, id))) as unknown as PackingAllocation[];

      await tx.delete(packingAllocations).where(eq(packingAllocations.packingSlipId, id));
      await tx.delete(packingSlips).where(eq(packingSlips.id, id));

      const impactedOrderIds = Array.from(
        new Set(previousAllocations.map((a) => a.orderId).filter(Boolean))
      );
      const reversedOrders: string[] = [];
      const now = new Date();

      if (impactedOrderIds.length > 0) {
        const lockedOrders = (await tx
          .select()
          .from(orders)
          .where(inArray(orders.id, impactedOrderIds))
          .for('update')) as unknown as SalesOrder[];

        const remainingAllocations = (await tx
          .select()
          .from(packingAllocations)
          .where(inArray(packingAllocations.orderId, impactedOrderIds))) as unknown as PackingAllocation[];

        for (const order of lockedOrders) {
          const prevForOrder = previousAllocations.filter((a) => a.orderId === order.id);
          const remainingForOrder = remainingAllocations.filter((a) => a.orderId === order.id);

          const recomputed = recomputeOrderAfterAllocations({
            order,
            previousSlipAllocationsForOrder: prevForOrder,
            nextSlipAllocationsForOrder: [],
            otherSlipAllocationsForOrder: remainingForOrder,
          });

          const nextTimeline = [
            ...(Array.isArray(order.timeline) ? order.timeline : []),
            {
              label: `Packing Slip ${slip.serialNumber} deleted — allocation reversed`,
              timestamp: formatTimestampLabel(),
              actor: caller.displayName,
            },
          ];

          await tx
            .update(orders)
            .set({
              lineItems: recomputed.lineItems,
              totalOrderedQty: recomputed.totalOrderedQty,
              totalDispatchedQty: recomputed.totalDispatchedQty,
              dispatchedBales: recomputed.dispatchedBales,
              toleranceClosed: recomputed.toleranceClosed,
              status: recomputed.status,
              timeline: nextTimeline,
              updatedAt: now,
            })
            .where(eq(orders.id, order.id));

          reversedOrders.push(order.globalOrderNumber);
        }
      }

      return { deleted: true, reversedOrders };
    });

    return res.json(result);
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete packing slip.');
  }
});

// =========================================================================
// Bale Movements Routes
// =========================================================================

router.post('/bale-movements', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const nestedParty =
      body.party && typeof body.party === 'object' ? (body.party as Record<string, unknown>) : null;
    const partyId = clampStr(body.partyId || nestedParty?.id, 128);
    let party: typeof parties.$inferSelect | null = null;
    if (partyId) {
      const found = await db.select().from(parties).where(eq(parties.id, partyId)).limit(1);
      party = found[0] || null;
    }
    const now = new Date();
    const [created] = await db
      .insert(baleMovements)
      .values({
        id: makeSafeId('bm'),
        baleNumber: clampStr(body.baleNumber, 60) || `BL-${Date.now().toString().slice(-4)}`,
        movementDate: clampStr(body.movementDate, 20, new Date().toISOString().slice(0, 10)),
        movementTime: clampStr(body.movementTime, 20),
        quality: clampStr(body.quality, 240) || 'Mixed Quality',
        godown: clampStr(body.godown, 80),
        transport: clampStr(body.transport, 120),
        lrNumber: clampStr(body.lrNumber, 80),
        lrDate: clampStr(body.lrDate, 20),
        carrier: clampStr(body.carrier, 120),
        supervisor: clampStr(body.supervisor, 120),
        invoiceNumber: clampStr(body.invoiceNumber, 60),
        packingSlipId: clampStr(body.packingSlipId, 128),
        packingSlipNumber: clampStr(body.packingSlipNumber, 60),
        orderId: clampStr(body.orderId, 128),
        orderNumber: clampStr(body.orderNumber, 60),
        partyId: party?.id || partyId,
        partyName: party
          ? formatPartyDisplayName(party.name, party.cityCode)
          : clampStr(body.partyName, 120),
        partyPortalGmail: party?.portalGmail || '',
        portalEnabled: party?.portalEnabled || false,
        agentId: party?.agentId || '',
        agentName: party?.agentName || '',
        agentPortalGmail: party?.agentPortalGmail || '',
        agentPortalEnabled: party?.agentPortalEnabled || false,
        status: clampStr(body.status, 30, 'In Godown'),
        remarks: clampStr(body.remarks, 600),
        ownerUid: caller.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create bale movement.');
  }
});

router.put('/bale-movements/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const nestedParty =
      body.party && typeof body.party === 'object' ? (body.party as Record<string, unknown>) : null;
    const partyId = clampStr(body.partyId || nestedParty?.id, 128);
    let party: typeof parties.$inferSelect | null = null;
    if (partyId) {
      const found = await db.select().from(parties).where(eq(parties.id, partyId)).limit(1);
      party = found[0] || null;
    }

    const [updated] = await db
      .update(baleMovements)
      .set({
        baleNumber: clampStr(body.baleNumber, 60),
        movementDate: clampStr(body.movementDate, 20),
        movementTime: clampStr(body.movementTime, 20),
        quality: clampStr(body.quality, 240),
        godown: clampStr(body.godown, 80),
        transport: clampStr(body.transport, 120),
        lrNumber: clampStr(body.lrNumber, 80),
        lrDate: clampStr(body.lrDate, 20),
        carrier: clampStr(body.carrier, 120),
        supervisor: clampStr(body.supervisor, 120),
        invoiceNumber: clampStr(body.invoiceNumber, 60),
        packingSlipId: clampStr(body.packingSlipId, 128),
        packingSlipNumber: clampStr(body.packingSlipNumber, 60),
        orderId: clampStr(body.orderId, 128),
        orderNumber: clampStr(body.orderNumber, 60),
        partyId: party?.id || partyId,
        partyName: party
          ? formatPartyDisplayName(party.name, party.cityCode)
          : clampStr(body.partyName, 120),
        ...(party
          ? {
              partyPortalGmail: party.portalGmail,
              portalEnabled: party.portalEnabled,
              agentId: party.agentId || '',
              agentName: party.agentName,
              agentPortalGmail: party.agentPortalGmail,
              agentPortalEnabled: party.agentPortalEnabled,
            }
          : {}),
        status: clampStr(body.status, 30, 'In Godown'),
        remarks: clampStr(body.remarks, 600),
        updatedAt: new Date(),
      })
      .where(eq(baleMovements.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Bale movement not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update bale movement.');
  }
});

router.patch('/bale-movements/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = (req.body || {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {
      status: clampStr(body.status, 30, 'In Godown'),
      updatedAt: new Date(),
    };
    if (body.transport !== undefined) {
      patch.transport = clampStr(body.transport, 120);
    }
    if (body.godown !== undefined) {
      patch.godown = clampStr(body.godown, 80);
    }
    if (body.lrNumber !== undefined) {
      patch.lrNumber = clampStr(body.lrNumber, 80);
    }
    if (body.lrDate !== undefined) {
      patch.lrDate = clampStr(body.lrDate, 20);
    }
    const [updated] = await db
      .update(baleMovements)
      .set(patch)
      .where(eq(baleMovements.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Bale movement not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update bale status.');
  }
});

router.delete('/bale-movements/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db
      .delete(baleMovements)
      .where(eq(baleMovements.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete bale movement.');
  }
});

// =========================================================================
// Masters Hub Routes
// =========================================================================

router.post('/masters', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = req.body as Record<string, unknown>;
    const name = clampStr(body.name, 120);
    if (!name) throw new HttpError(400, 'Master name is required.');
    const now = new Date();
    const portalEmail = normalizeGmail(String(body.portalEmail || body.email || ''));
    const portalEnabled = Boolean(body.portalEnabled && portalEmail);
    const portalRole = clampStr(body.portalRole, 30, 'data_operator');
    const rawPin = clampStr(body.attendancePin, 12).replace(/\s+/g, '');
    if (rawPin) {
      const pinErr = validateAttendancePinStrength(rawPin);
      if (pinErr) throw new HttpError(400, pinErr);
    }
    const attendancePinHash = rawPin ? hashAttendancePin(rawPin) : '';
    const attendancePinSet = Boolean(rawPin);

    const username = normalizeUsernameServer(body.username, name);
    const created = await db.transaction(async (tx) => {
      const [rec] = await tx
        .insert(masters)
        .values({
          id: makeSafeId('mst'),
          category: clampStr(body.category, 40, 'Other'),
          code: clampStr(body.code, 24),
          name,
          username,
          contactPerson: clampStr(body.contactPerson, 100),
          phone: clampStr(body.phone, 30),
          email: normalizeGmail(String(body.email || '')),
          department: clampStr(body.department, 80),
          designation: clampStr(body.designation, 80),
          shiftOrRoute: clampStr(body.shiftOrRoute, 80),
          city: clampStr(body.city, 80),
          gstOrIdNumber: clampStr(body.gstOrIdNumber, 40),
          status: clampStr(body.status, 20, 'Active'),
          notes: clampStr(body.notes, 400),
          portalEnabled,
          portalEmail,
          portalRole,
          linkedPartyId: clampStr(body.linkedPartyId, 128),
          attendancePinHash,
          attendancePinSet,
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (
        portalEnabled &&
        portalEmail &&
        (portalRole === 'data_operator' || (portalRole === 'admin' && caller.isSuperAdmin))
      ) {
        const staffId = emailToStaffDocId(portalEmail);
        await tx
          .insert(staffRoles)
          .values({
            id: staffId,
            email: portalEmail,
            username,
            displayName: name,
            role: portalRole,
            active: true,
            department: clampStr(body.department || body.category, 80),
            notes: `Provisioned via Masters Hub (${rec.category}).`,
            assignedByUid: caller.uid,
            assignedByEmail: caller.email,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: staffRoles.id,
            set: { username, displayName: name, role: portalRole, active: true, updatedAt: now },
          });
      }
      return rec;
    });

    return res.status(201).json(sanitizeMasterRow(created));
  } catch (err) {
    return handleDbError(res, err, 'Failed to create master record.');
  }
});

router.put('/masters/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const portalEmail = normalizeGmail(String(body.portalEmail || body.email || ''));
    const portalEnabled = Boolean(body.portalEnabled && portalEmail);
    const portalRole = clampStr(body.portalRole, 30, 'data_operator');
    const rawPin = clampStr(body.attendancePin, 12).replace(/\s+/g, '');
    const clearPin = Boolean(body.clearAttendancePin);
    if (rawPin) {
      const pinErr = validateAttendancePinStrength(rawPin);
      if (pinErr) throw new HttpError(400, pinErr);
    }
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(masters).where(eq(masters.id, id)).limit(1);
      if (existingRows.length === 0) throw new HttpError(404, 'Master record not found.');
      const previous = existingRows[0];

      const pinPatch = clearPin
        ? { attendancePinHash: '', attendancePinSet: false }
        : rawPin
        ? { attendancePinHash: hashAttendancePin(rawPin), attendancePinSet: true }
        : {};

      const cleanName = clampStr(body.name, 120);
      const username = normalizeUsernameServer(body.username, cleanName || previous.name);

      const [rec] = await tx
        .update(masters)
        .set({
          category: clampStr(body.category, 40, 'Other'),
          code: clampStr(body.code, 24),
          name: cleanName,
          username,
          contactPerson: clampStr(body.contactPerson, 100),
          phone: clampStr(body.phone, 30),
          email: normalizeGmail(String(body.email || '')),
          department: clampStr(body.department, 80),
          designation: clampStr(body.designation, 80),
          shiftOrRoute: clampStr(body.shiftOrRoute, 80),
          city: clampStr(body.city, 80),
          gstOrIdNumber: clampStr(body.gstOrIdNumber, 40),
          status: clampStr(body.status, 20, 'Active'),
          notes: clampStr(body.notes, 400),
          portalEnabled,
          portalEmail,
          portalRole,
          linkedPartyId: clampStr(body.linkedPartyId, 128),
          ...pinPatch,
          updatedAt: now,
        })
        .where(eq(masters.id, id))
        .returning();

      const canManageRole =
        portalRole === 'data_operator' || (portalRole === 'admin' && caller.isSuperAdmin);
      if (portalEnabled && portalEmail && canManageRole && portalEmail !== BOOTSTRAPPED_ADMIN_EMAIL) {
        const staffId = emailToStaffDocId(portalEmail);
        await tx
          .insert(staffRoles)
          .values({
            id: staffId,
            email: portalEmail,
            username,
            displayName: rec.name,
            role: portalRole,
            active: true,
            department: clampStr(body.department || body.category, 80),
            notes: `Provisioned via Masters Hub (${rec.category}).`,
            assignedByUid: caller.uid,
            assignedByEmail: caller.email,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: staffRoles.id,
            set: { username, displayName: rec.name, role: portalRole, active: true, updatedAt: now },
          });
      } else if (
        previous.portalEmail &&
        previous.portalEmail !== BOOTSTRAPPED_ADMIN_EMAIL &&
        (!portalEnabled || previous.portalEmail !== portalEmail)
      ) {
        const prevStaffId = emailToStaffDocId(previous.portalEmail);
        await tx
          .update(staffRoles)
          .set({ active: false, updatedAt: now })
          .where(eq(staffRoles.id, prevStaffId));
      }

      return rec;
    });

    return res.json(sanitizeMasterRow(updated));
  } catch (err) {
    return handleDbError(res, err, 'Failed to update master record.');
  }
});

router.patch('/masters/:id/portal', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const enabled = Boolean(req.body?.enabled);
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const [rec] = await tx
        .update(masters)
        .set({ portalEnabled: enabled, updatedAt: now })
        .where(eq(masters.id, id))
        .returning();
      if (!rec) throw new HttpError(404, 'Master record not found.');

      const email = normalizeGmail(rec.portalEmail || rec.email || '');
      const canManageRole =
        rec.portalRole === 'data_operator' || (rec.portalRole === 'admin' && caller.isSuperAdmin);
      if (email && email !== BOOTSTRAPPED_ADMIN_EMAIL && canManageRole) {
        const staffId = emailToStaffDocId(email);
        if (enabled) {
          await tx
            .insert(staffRoles)
            .values({
              id: staffId,
              email,
              displayName: rec.name,
              role: rec.portalRole,
              active: true,
              department: rec.department || rec.category,
              notes: `Provisioned via Masters Hub (${rec.category}).`,
              assignedByUid: caller.uid,
              assignedByEmail: caller.email,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoUpdate({
              target: staffRoles.id,
              set: { active: true, role: rec.portalRole, updatedAt: now },
            });
        } else {
          await tx
            .update(staffRoles)
            .set({ active: false, updatedAt: now })
            .where(eq(staffRoles.id, staffId));
        }
      }
      return rec;
    });
    return res.json(sanitizeMasterRow(updated));
  } catch (err) {
    return handleDbError(res, err, 'Failed to toggle master portal access.');
  }
});

router.patch('/masters/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const [updated] = await db
      .update(masters)
      .set({ status: clampStr(req.body?.status, 20, 'Active'), updatedAt: new Date() })
      .where(eq(masters.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Master record not found.');
    return res.json(sanitizeMasterRow(updated));
  } catch (err) {
    return handleDbError(res, err, 'Failed to update master status.');
  }
});

router.delete('/masters/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db.delete(masters).where(eq(masters.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete master record.');
  }
});

// =========================================================================
// Vendors, Purchases & Purchase Orders Routes
// =========================================================================

router.post('/vendors', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = req.body as Record<string, unknown>;
    const name = clampStr(body.name, 120);
    const code = clampStr(body.code, 16).toUpperCase();
    if (!name || !code) throw new HttpError(400, 'Vendor name and code are required.');
    const portalGmail = normalizeGmail(String(body.portalGmail || ''));
    const now = new Date();
    const [created] = await db
      .insert(vendors)
      .values({
        id: makeSafeId('vnd'),
        code,
        name,
        username: normalizeUsernameServer(body.username, name),
        marketOrCity: clampStr(body.marketOrCity, 80),
        gstin: clampStr(body.gstin, 30).toUpperCase(),
        contactName: clampStr(body.contactName, 100),
        phone: clampStr(body.phone, 30),
        portalGmail,
        portalEnabled: Boolean(body.portalEnabled && portalGmail),
        status: clampStr(body.status, 20, 'Active'),
        notes: clampStr(body.notes, 400),
        ownerUid: caller.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create vendor.');
  }
});

router.put('/vendors/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const portalGmail = normalizeGmail(String(body.portalGmail || ''));
    const portalEnabled = Boolean(body.portalEnabled && portalGmail);
    const now = new Date();
    const cleanName = clampStr(body.name, 120);

    const updated = await db.transaction(async (tx) => {
      const [vendor] = await tx
        .update(vendors)
        .set({
          code: clampStr(body.code, 16).toUpperCase(),
          name: cleanName,
          username: normalizeUsernameServer(body.username, cleanName),
          marketOrCity: clampStr(body.marketOrCity, 80),
          gstin: clampStr(body.gstin, 30).toUpperCase(),
          contactName: clampStr(body.contactName, 100),
          phone: clampStr(body.phone, 30),
          portalGmail,
          portalEnabled,
          status: clampStr(body.status, 20, 'Active'),
          notes: clampStr(body.notes, 400),
          updatedAt: now,
        })
        .where(eq(vendors.id, id))
        .returning();
      if (!vendor) throw new HttpError(404, 'Vendor not found.');

      const syncPatch = {
        vendorName: vendor.name,
        vendorCode: vendor.code,
        vendorPortalGmail: vendor.portalGmail,
        portalEnabled: vendor.portalEnabled,
        updatedAt: now,
      };
      await tx.update(purchases).set(syncPatch).where(eq(purchases.vendorId, id));
      await tx.update(purchaseOrders).set(syncPatch).where(eq(purchaseOrders.vendorId, id));
      return vendor;
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update vendor.');
  }
});

router.patch('/vendors/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const [updated] = await db
      .update(vendors)
      .set({ status: clampStr(req.body?.status, 20, 'Active'), updatedAt: new Date() })
      .where(eq(vendors.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Vendor not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update vendor status.');
  }
});

router.delete('/vendors/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db.delete(vendors).where(eq(vendors.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete vendor.');
  }
});

router.post('/purchases/atomic', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const nestedVendor =
      body.vendor && typeof body.vendor === 'object' ? (body.vendor as Record<string, unknown>) : null;
    const vendorId = clampStr(body.vendorId || nestedVendor?.id, 128);
    if (!vendorId) throw new HttpError(400, 'Vendor is required.');

    const created = await db.transaction(async (tx) => {
      const vRows = await tx.select().from(vendors).where(eq(vendors.id, vendorId)).limit(1);
      if (vRows.length === 0) throw new HttpError(404, 'Vendor not found.');
      const vendor = vRows[0];
      const counter = await getNextCounterTx(tx, 'purchase');
      const entryNumber = formatPurchaseEntryNumber(counter.seq, counter.prefix);
      const metrics = computePurchaseMetrics(
        Array.isArray(body.items) ? (body.items as Parameters<typeof computePurchaseMetrics>[0]) : []
      );
      const status = body.status === 'Finalised' ? 'Finalised' : 'Draft';
      const now = new Date();
      const poId = clampStr(body.purchaseOrderId, 128);

      const [entry] = await tx
        .insert(purchases)
        .values({
          id: makeSafeId('pur'),
          entryNumber,
          purchaseDate: clampStr(body.purchaseDate, 20, new Date().toISOString().slice(0, 10)),
          godown: body.godown === 'G2' ? 'G2' : 'G1',
          vendorId: vendor.id,
          vendorName: vendor.name,
          vendorCode: vendor.code,
          vendorPortalGmail: vendor.portalGmail,
          portalEnabled: vendor.portalEnabled,
          chalanNumber: clampStr(body.chalanNumber, 60),
          invoiceNumber: clampStr(body.invoiceNumber, 60),
          items: metrics.items,
          totalQuantity: metrics.totalQuantity,
          totalAmount: metrics.totalAmount,
          status,
          goodsReceivedBy: clampStr(body.goodsReceivedBy, 120),
          finalisedAt: status === 'Finalised' ? formatTimestampLabel() : '',
          finalisedBy: status === 'Finalised' ? caller.displayName : '',
          remarks: clampStr(body.remarks, 600),
          attachments: Array.isArray(body.attachments) ? body.attachments.slice(0, 20) : [],
          purchaseOrderId: poId,
          purchaseOrderNumber: clampStr(body.purchaseOrderNumber, 40),
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (poId) await syncPurchaseOrderReceiptTx(tx, poId);
      return entry;
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create purchase entry.');
  }
});

router.put('/purchases/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const nestedVendor =
      body.vendor && typeof body.vendor === 'object' ? (body.vendor as Record<string, unknown>) : null;
    const requestedVendorId = clampStr(body.vendorId || nestedVendor?.id, 128);

    const updated = await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(purchases).where(eq(purchases.id, id)).limit(1);
      if (existingRows.length === 0) throw new HttpError(404, 'Purchase entry not found.');
      const existing = existingRows[0];

      let vendorPatch: Partial<typeof purchases.$inferInsert> = {};
      if (requestedVendorId) {
        const vRows = await tx
          .select()
          .from(vendors)
          .where(eq(vendors.id, requestedVendorId))
          .limit(1);
        if (vRows.length === 0) throw new HttpError(404, 'Vendor not found.');
        const vendor = vRows[0];
        vendorPatch = {
          vendorId: vendor.id,
          vendorName: vendor.name,
          vendorCode: vendor.code,
          vendorPortalGmail: vendor.portalGmail,
          portalEnabled: vendor.portalEnabled,
        };
      }

      const metrics = computePurchaseMetrics(
        Array.isArray(body.items) ? (body.items as Parameters<typeof computePurchaseMetrics>[0]) : []
      );
      const status = body.status === 'Finalised' ? 'Finalised' : 'Draft';
      const poId = clampStr(body.purchaseOrderId, 128);

      const [saved] = await tx
        .update(purchases)
        .set({
          ...vendorPatch,
          purchaseDate: clampStr(body.purchaseDate, 20, existing.purchaseDate),
          godown: body.godown === 'G2' ? 'G2' : 'G1',
          chalanNumber: clampStr(body.chalanNumber, 60),
          invoiceNumber: clampStr(body.invoiceNumber, 60),
          items: metrics.items,
          totalQuantity: metrics.totalQuantity,
          totalAmount: metrics.totalAmount,
          status,
          goodsReceivedBy: clampStr(body.goodsReceivedBy, 120),
          finalisedAt:
            status === 'Finalised'
              ? existing.finalisedAt || formatTimestampLabel()
              : existing.finalisedAt,
          finalisedBy:
            status === 'Finalised' ? existing.finalisedBy || caller.displayName : existing.finalisedBy,
          remarks: clampStr(body.remarks, 600),
          attachments: Array.isArray(body.attachments)
            ? body.attachments.slice(0, 20)
            : existing.attachments,
          purchaseOrderId: poId,
          purchaseOrderNumber: clampStr(body.purchaseOrderNumber, 40),
          updatedAt: new Date(),
        })
        .where(eq(purchases.id, id))
        .returning();

      if (existing.purchaseOrderId && existing.purchaseOrderId !== poId) {
        await syncPurchaseOrderReceiptTx(tx, existing.purchaseOrderId);
      }
      if (poId) await syncPurchaseOrderReceiptTx(tx, poId);
      return saved;
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update purchase entry.');
  }
});

router.patch('/purchases/:id/finalise', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const goodsReceivedBy = clampStr(req.body?.goodsReceivedBy, 120);
    if (!goodsReceivedBy) throw new HttpError(400, 'Goods Received By is required.');
    const updated = await db.transaction(async (tx) => {
      const [saved] = await tx
        .update(purchases)
        .set({
          status: 'Finalised',
          goodsReceivedBy,
          ...(req.body?.invoiceNumber !== undefined
            ? { invoiceNumber: clampStr(req.body.invoiceNumber, 60) }
            : {}),
          ...(req.body?.remarks !== undefined
            ? { remarks: clampStr(req.body.remarks, 600) }
            : {}),
          ...(Array.isArray(req.body?.attachments)
            ? { attachments: req.body.attachments.slice(0, 20) }
            : {}),
          finalisedAt: formatTimestampLabel(),
          finalisedBy: caller.displayName,
          updatedAt: new Date(),
        })
        .where(eq(purchases.id, id))
        .returning();
      if (!saved) throw new HttpError(404, 'Purchase entry not found.');
      if (saved.purchaseOrderId) {
        await syncPurchaseOrderReceiptTx(tx, saved.purchaseOrderId);
      }
      return saved;
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to finalise purchase chalan.');
  }
});

router.patch('/purchases/:id/attachments', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const [updated] = await db
      .update(purchases)
      .set({
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 20) : [],
        ...(req.body?.invoiceNumber !== undefined
          ? { invoiceNumber: clampStr(req.body.invoiceNumber, 60) }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(purchases.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Purchase entry not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update purchase attachments.');
  }
});

router.delete('/purchases/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    await db.transaction(async (tx) => {
      const rows = await tx.select().from(purchases).where(eq(purchases.id, id)).limit(1);
      await tx.delete(purchases).where(eq(purchases.id, id));
      if (rows[0]?.purchaseOrderId) {
        await syncPurchaseOrderReceiptTx(tx, rows[0].purchaseOrderId);
      }
    });
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete purchase entry.');
  }
});

router.post('/purchase-orders/atomic', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const nestedVendor =
      body.vendor && typeof body.vendor === 'object' ? (body.vendor as Record<string, unknown>) : null;
    const nestedSo =
      body.salesOrder && typeof body.salesOrder === 'object'
        ? (body.salesOrder as Record<string, unknown>)
        : null;
    const vendorId = clampStr(body.vendorId || nestedVendor?.id, 128);
    if (!vendorId) throw new HttpError(400, 'Vendor is required.');

    const created = await db.transaction(async (tx) => {
      const vRows = await tx.select().from(vendors).where(eq(vendors.id, vendorId)).limit(1);
      if (vRows.length === 0) throw new HttpError(404, 'Vendor not found.');
      const vendor = vRows[0];
      const counter = await getNextCounterTx(tx, 'purchase_order');
      const poNumber = formatPurchaseOrderNumber(counter.seq, counter.prefix);
      const metrics = computePurchaseMetrics(
        Array.isArray(body.items) ? (body.items as Parameters<typeof computePurchaseMetrics>[0]) : [],
        {
          transportCharges: Math.max(0, toNum(body.transportCharges, 0)),
          roundOff: toNum(body.roundOff, 0),
        }
      );
      const now = new Date();
      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          id: makeSafeId('po'),
          poNumber,
          poDate: clampStr(body.poDate, 20, new Date().toISOString().slice(0, 10)),
          expectedDeliveryDate: clampStr(body.expectedDeliveryDate, 20),
          godown: body.godown === 'G2' ? 'G2' : 'G1',
          vendorId: vendor.id,
          vendorName: vendor.name,
          vendorCode: vendor.code,
          vendorPortalGmail: vendor.portalGmail,
          portalEnabled: vendor.portalEnabled,
          salesOrderId: clampStr(body.salesOrderId || nestedSo?.id, 128),
          salesOrderNumber: clampStr(body.salesOrderNumber || nestedSo?.globalOrderNumber, 60),
          salesOrderPartyName: clampStr(body.salesOrderPartyName || nestedSo?.partyName, 120),
          items: metrics.items,
          totalQuantity: metrics.totalQuantity,
          subtotal: metrics.subtotal,
          transportCharges: metrics.transportCharges,
          roundOff: metrics.roundOff,
          totalAmount: metrics.totalAmount,
          status: clampStr(body.status, 30, 'Issued'),
          paymentTerms: clampStr(body.paymentTerms, 80, 'Net 30 Days'),
          remarks: clampStr(body.remarks, 600),
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return po;
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create purchase order.');
  }
});

router.put('/purchase-orders/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const nestedVendor =
      body.vendor && typeof body.vendor === 'object' ? (body.vendor as Record<string, unknown>) : null;
    const requestedVendorId = clampStr(body.vendorId || nestedVendor?.id, 128);
    let vendorPatch: Partial<typeof purchaseOrders.$inferInsert> = {};
    if (requestedVendorId) {
      const vRows = await db
        .select()
        .from(vendors)
        .where(eq(vendors.id, requestedVendorId))
        .limit(1);
      if (vRows.length === 0) throw new HttpError(404, 'Vendor not found.');
      const vendor = vRows[0];
      vendorPatch = {
        vendorId: vendor.id,
        vendorName: vendor.name,
        vendorCode: vendor.code,
        vendorPortalGmail: vendor.portalGmail,
        portalEnabled: vendor.portalEnabled,
      };
    }

    const nestedSo =
      body.salesOrder && typeof body.salesOrder === 'object'
        ? (body.salesOrder as Record<string, unknown>)
        : null;
    const metrics = computePurchaseMetrics(
      Array.isArray(body.items) ? (body.items as Parameters<typeof computePurchaseMetrics>[0]) : [],
      {
        transportCharges: Math.max(0, toNum(body.transportCharges, 0)),
        roundOff: toNum(body.roundOff, 0),
      }
    );
    const [updated] = await db
      .update(purchaseOrders)
      .set({
        ...vendorPatch,
        poDate: clampStr(body.poDate, 20),
        expectedDeliveryDate: clampStr(body.expectedDeliveryDate, 20),
        godown: body.godown === 'G2' ? 'G2' : 'G1',
        salesOrderId: clampStr(body.salesOrderId || nestedSo?.id, 128),
        salesOrderNumber: clampStr(body.salesOrderNumber || nestedSo?.globalOrderNumber, 60),
        salesOrderPartyName: clampStr(body.salesOrderPartyName || nestedSo?.partyName, 120),
        items: metrics.items,
        totalQuantity: metrics.totalQuantity,
        subtotal: metrics.subtotal,
        transportCharges: metrics.transportCharges,
        roundOff: metrics.roundOff,
        totalAmount: metrics.totalAmount,
        status: clampStr(body.status, 30, 'Issued'),
        paymentTerms: clampStr(body.paymentTerms, 80),
        remarks: clampStr(body.remarks, 600),
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Purchase order not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update purchase order.');
  }
});

router.patch('/purchase-orders/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const [updated] = await db
      .update(purchaseOrders)
      .set({ status: clampStr(req.body?.status, 30, 'Issued'), updatedAt: new Date() })
      .where(eq(purchaseOrders.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Purchase order not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update purchase order status.');
  }
});

router.post('/purchase-orders/:id/sync-receipt', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    await db.transaction(async (tx) => {
      await syncPurchaseOrderReceiptTx(tx, id);
    });
    return res.json({ synced: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to sync purchase order receipt status.');
  }
});

router.delete('/purchase-orders/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db
      .delete(purchaseOrders)
      .where(eq(purchaseOrders.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete purchase order.');
  }
});

// =========================================================================
// Manufacturing Units, Looms, Production Logs, Warp Beams
// =========================================================================

function sanitizeAddonMachineryList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = clampStr(item, 60).trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 20) break;
  }
  return out;
}

router.post('/manufacturing-units/batch', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const units = Array.isArray(req.body?.units) ? req.body.units : [];
    const now = new Date();
    await db.transaction(async (tx) => {
      for (const u of units) {
        const id = clampStr(u?.id, 20);
        if (!id) continue;
        const isActive = u?.isActive !== false;
        await tx
          .insert(manufacturingUnits)
          .values({
            id,
            unitKey: clampStr(u?.unitKey, 20, 'Unit 1'),
            unitCode: clampStr(u?.unitCode, 16, 'U1'),
            plantName: clampStr(u?.plantName, 80, 'Unit 1'),
            isActive,
            supervisorName: clampStr(u?.supervisorName, 120),
            location: clampStr(u?.location, 120),
            notes: clampStr(u?.notes, 300),
            updatedByUid: caller.uid,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: manufacturingUnits.id,
            set: {
              unitCode: clampStr(u?.unitCode, 16, 'U1'),
              plantName: clampStr(u?.plantName, 80, 'Unit 1'),
              isActive,
              supervisorName: clampStr(u?.supervisorName, 120),
              location: clampStr(u?.location, 120),
              notes: clampStr(u?.notes, 300),
              updatedByUid: caller.uid,
              updatedAt: now,
            },
          });
      }
    });
    return res.json({ saved: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to save manufacturing units.');
  }
});

router.patch('/manufacturing-units/:id/active', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 20);
    if (!id) throw new HttpError(400, 'Unit ID is required.');
    const isActive = req.body?.isActive !== false;
    const unitKey = clampStr(req.body?.unitKey, 20, 'Unit 1');
    const unitCode = clampStr(req.body?.unitCode, 16, 'U1');
    const plantName = clampStr(req.body?.plantName, 80, unitKey);
    const now = new Date();
    const [updated] = await db
      .insert(manufacturingUnits)
      .values({
        id,
        unitKey,
        unitCode,
        plantName,
        isActive,
        supervisorName: clampStr(req.body?.supervisorName, 120),
        location: clampStr(req.body?.location, 120),
        notes: clampStr(req.body?.notes, 300),
        updatedByUid: caller.uid,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: manufacturingUnits.id,
        set: {
          isActive,
          updatedByUid: caller.uid,
          updatedAt: now,
        },
      })
      .returning();
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to toggle manufacturing unit status.');
  }
});

router.post('/looms', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const now = new Date();
    let dayOp = clampStr(body.dayShiftOperator, 120);
    let dayTiming = clampStr(body.dayShiftTiming, 60);
    let nightOp = clampStr(body.nightShiftOperator, 120);
    let nightTiming = clampStr(body.nightShiftTiming, 60);
    let supervisorName = clampStr(body.supervisorName, 120);
    let bundleId = clampStr(body.bundleId, 128);
    let bundleName = clampStr(body.bundleName, 120);

    if (bundleId) {
      const bundleRows = await db
        .select()
        .from(loomBundles)
        .where(eq(loomBundles.id, bundleId))
        .limit(1);
      if (bundleRows.length > 0) {
        const b = bundleRows[0];
        bundleName = b.bundleName;
        if (!dayOp && b.dayShiftOperator) dayOp = b.dayShiftOperator;
        if (!dayTiming && b.dayShiftTiming) dayTiming = b.dayShiftTiming;
        if (!nightOp && b.nightShiftOperator) nightOp = b.nightShiftOperator;
        if (!nightTiming && b.nightShiftTiming) nightTiming = b.nightShiftTiming;
        if (!supervisorName && b.supervisorName) supervisorName = b.supervisorName;
      } else {
        bundleId = '';
        bundleName = '';
      }
    }

    const loomWidthInches = clampStr(body.loomWidthInches, 30);
    const loomSize =
      clampStr(body.loomSize, 40) ||
      (loomWidthInches ? (loomWidthInches.endsWith('"') ? loomWidthInches : `${loomWidthInches}"`) : '');

    const [created] = await db
      .insert(looms)
      .values({
        id: makeSafeId('loom'),
        unit: clampStr(body.unit, 20, 'Unit 1'),
        loomNumber: clampStr(body.loomNumber, 40) || 'L-01',
        loomType: clampStr(body.loomType, 60, 'Gamcha'),
        loomSize,
        loomWidthInches,
        reedSpace: clampStr(body.reedSpace, 40),
        addonMachinery: sanitizeAddonMachineryList(body.addonMachinery),
        machineSerialNo: clampStr(body.machineSerialNo, 80),
        addonMachineryNotes: clampStr(body.addonMachineryNotes, 500),
        bundleId,
        bundleName,
        runningQuality: clampStr(body.runningQuality, 140),
        runningQualityShade: clampStr(body.runningQualityShade, 80),
        beamNumber: clampStr(body.beamNumber, 60),
        warpWeftSpec: clampStr(body.warpWeftSpec, 140),
        runningSince: clampStr(body.runningSince, 20),
        shiftName: dayOp && nightOp ? 'Day & Night Shift' : dayOp ? 'Day Shift' : nightOp ? 'Night Shift' : 'Day Shift',
        shiftTiming: [dayTiming, nightTiming].filter(Boolean).join(' / '),
        operatorName: [dayOp, nightOp].filter(Boolean).join(' / '),
        dayShiftOperator: dayOp,
        dayShiftTiming: dayTiming,
        nightShiftOperator: nightOp,
        nightShiftTiming: nightTiming,
        supervisorName,
        status: clampStr(body.status, 30, 'Running'),
        qualityHistory: Array.isArray(body.qualityHistory) ? body.qualityHistory.slice(0, 5) : [],
        remarks: clampStr(body.remarks, 600),
        ownerUid: caller.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create loom.');
  }
});

router.put('/looms/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const existingRows = await db.select().from(looms).where(eq(looms.id, id)).limit(1);
    if (existingRows.length === 0) throw new HttpError(404, 'Loom not found.');
    const existing = existingRows[0];

    const dayOp = clampStr(body.dayShiftOperator, 120);
    const dayTiming = clampStr(body.dayShiftTiming, 60);
    const nightOp = clampStr(body.nightShiftOperator, 120);
    const nightTiming = clampStr(body.nightShiftTiming, 60);
    const nextQuality = clampStr(body.runningQuality, 140);
    let bundleId = body.bundleId !== undefined ? clampStr(body.bundleId, 128) : existing.bundleId;
    let bundleName = body.bundleName !== undefined ? clampStr(body.bundleName, 120) : existing.bundleName;

    if (bundleId) {
      const bundleRows = await db
        .select()
        .from(loomBundles)
        .where(eq(loomBundles.id, bundleId))
        .limit(1);
      if (bundleRows.length > 0) {
        bundleName = bundleRows[0].bundleName;
      } else {
        bundleId = '';
        bundleName = '';
      }
    } else {
      bundleName = '';
    }

    const loomWidthInches =
      body.loomWidthInches !== undefined
        ? clampStr(body.loomWidthInches, 30)
        : existing.loomWidthInches;
    const loomSize =
      clampStr(body.loomSize, 40) ||
      (loomWidthInches ? (loomWidthInches.endsWith('"') ? loomWidthInches : `${loomWidthInches}"`) : '');

    let nextHistory = Array.isArray(body.qualityHistory)
      ? [...body.qualityHistory]
      : Array.isArray(existing.qualityHistory)
      ? [...existing.qualityHistory]
      : [];

    const shouldArchive = body.archivePreviousQualityIfChanged !== false;
    if (
      shouldArchive &&
      existing.runningQuality &&
      nextQuality &&
      existing.runningQuality.trim().toLowerCase() !== nextQuality.trim().toLowerCase()
    ) {
      nextHistory.unshift({
        quality: existing.runningQuality,
        shade: existing.runningQualityShade,
        beamNumber: existing.beamNumber,
        warpWeftSpec: existing.warpWeftSpec,
        startedAt: existing.runningSince,
        endedAt: clampStr(body.runningSince, 20, new Date().toISOString().slice(0, 10)),
        shiftName: existing.shiftName,
        operatorName: existing.operatorName,
        dayShiftOperator: existing.dayShiftOperator,
        nightShiftOperator: existing.nightShiftOperator,
        remarks: 'Archived automatically on quality edit',
      });
    }

    const [updated] = await db
      .update(looms)
      .set({
        unit: clampStr(body.unit, 20, 'Unit 1'),
        loomNumber: clampStr(body.loomNumber, 40),
        loomType: clampStr(body.loomType, 60),
        loomSize,
        loomWidthInches,
        reedSpace:
          body.reedSpace !== undefined ? clampStr(body.reedSpace, 40) : existing.reedSpace,
        addonMachinery:
          body.addonMachinery !== undefined
            ? sanitizeAddonMachineryList(body.addonMachinery)
            : existing.addonMachinery,
        machineSerialNo:
          body.machineSerialNo !== undefined
            ? clampStr(body.machineSerialNo, 80)
            : existing.machineSerialNo,
        addonMachineryNotes:
          body.addonMachineryNotes !== undefined
            ? clampStr(body.addonMachineryNotes, 500)
            : existing.addonMachineryNotes,
        bundleId,
        bundleName,
        runningQuality: nextQuality,
        runningQualityShade: clampStr(body.runningQualityShade, 80),
        beamNumber: clampStr(body.beamNumber, 60),
        warpWeftSpec: clampStr(body.warpWeftSpec, 140),
        runningSince: clampStr(body.runningSince, 20),
        shiftName: dayOp && nightOp ? 'Day & Night Shift' : dayOp ? 'Day Shift' : nightOp ? 'Night Shift' : 'Day Shift',
        shiftTiming: [dayTiming, nightTiming].filter(Boolean).join(' / '),
        operatorName: [dayOp, nightOp].filter(Boolean).join(' / '),
        dayShiftOperator: dayOp,
        dayShiftTiming: dayTiming,
        nightShiftOperator: nightOp,
        nightShiftTiming: nightTiming,
        supervisorName: clampStr(body.supervisorName, 120),
        status: clampStr(body.status, 30, 'Running'),
        qualityHistory: nextHistory.slice(0, 5),
        remarks: clampStr(body.remarks, 600),
        updatedAt: new Date(),
      })
      .where(eq(looms.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Loom not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update loom.');
  }
});

router.post('/loom-bundles', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const bundleName = clampStr(body.bundleName, 120).trim();
    if (!bundleName) throw new HttpError(400, 'Bundle name is required.');
    const unit = clampStr(body.unit, 20, 'Unit 1');
    const dayOp = clampStr(body.dayShiftOperator, 120);
    const dayTiming = clampStr(body.dayShiftTiming, 60, '08:00 AM – 08:00 PM');
    const nightOp = clampStr(body.nightShiftOperator, 120);
    const nightTiming = clampStr(body.nightShiftTiming, 60, '08:00 PM – 08:00 AM');
    const supervisorName = clampStr(body.supervisorName, 120);
    const notes = clampStr(body.notes, 400);
    const rawLoomIds = Array.isArray(body.loomIds) ? body.loomIds : [];
    const loomIds = Array.from(
      new Set(rawLoomIds.map((x) => clampStr(x, 128)).filter(Boolean))
    ).slice(0, 40);

    const now = new Date();
    const id = makeSafeId('lbd');
    const shiftName =
      dayOp && nightOp ? 'Day & Night Shift' : dayOp ? 'Day Shift' : nightOp ? 'Night Shift' : 'Day Shift';
    const shiftTiming = [dayTiming, nightTiming].filter(Boolean).join(' / ');
    const operatorName = [dayOp, nightOp].filter(Boolean).join(' / ');

    const created = await db.transaction(async (tx) => {
      const [bundle] = await tx
        .insert(loomBundles)
        .values({
          id,
          unit,
          bundleName,
          dayShiftOperator: dayOp,
          dayShiftTiming: dayTiming,
          nightShiftOperator: nightOp,
          nightShiftTiming: nightTiming,
          supervisorName,
          notes,
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (loomIds.length > 0) {
        const updateSet: Record<string, unknown> = {
          bundleId: id,
          bundleName,
          dayShiftOperator: dayOp,
          dayShiftTiming: dayTiming,
          nightShiftOperator: nightOp,
          nightShiftTiming: nightTiming,
          operatorName,
          shiftName,
          shiftTiming,
          updatedAt: now,
        };
        if (supervisorName) {
          updateSet.supervisorName = supervisorName;
        }
        await tx
          .update(looms)
          .set(updateSet)
          .where(inArray(looms.id, loomIds));
      }

      return bundle;
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create loom bundle.');
  }
});

router.put('/loom-bundles/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const existingRows = await db
      .select()
      .from(loomBundles)
      .where(eq(loomBundles.id, id))
      .limit(1);
    if (existingRows.length === 0) throw new HttpError(404, 'Loom bundle not found.');

    const bundleName = clampStr(body.bundleName, 120).trim();
    if (!bundleName) throw new HttpError(400, 'Bundle name is required.');
    const unit = clampStr(body.unit, 20, existingRows[0].unit);
    const dayOp = clampStr(body.dayShiftOperator, 120);
    const dayTiming = clampStr(body.dayShiftTiming, 60, '08:00 AM – 08:00 PM');
    const nightOp = clampStr(body.nightShiftOperator, 120);
    const nightTiming = clampStr(body.nightShiftTiming, 60, '08:00 PM – 08:00 AM');
    const supervisorName = clampStr(body.supervisorName, 120);
    const notes = clampStr(body.notes, 400);
    const syncOperatorsToLooms = body.syncOperatorsToLooms !== false;
    const rawLoomIds = Array.isArray(body.loomIds) ? body.loomIds : [];
    const loomIds = Array.from(
      new Set(rawLoomIds.map((x) => clampStr(x, 128)).filter(Boolean))
    ).slice(0, 40);

    const now = new Date();
    const shiftName =
      dayOp && nightOp ? 'Day & Night Shift' : dayOp ? 'Day Shift' : nightOp ? 'Night Shift' : 'Day Shift';
    const shiftTiming = [dayTiming, nightTiming].filter(Boolean).join(' / ');
    const operatorName = [dayOp, nightOp].filter(Boolean).join(' / ');

    const updated = await db.transaction(async (tx) => {
      const [bundle] = await tx
        .update(loomBundles)
        .set({
          unit,
          bundleName,
          dayShiftOperator: dayOp,
          dayShiftTiming: dayTiming,
          nightShiftOperator: nightOp,
          nightShiftTiming: nightTiming,
          supervisorName,
          notes,
          updatedAt: now,
        })
        .where(eq(loomBundles.id, id))
        .returning();

      // Unlink looms previously in this bundle that are no longer selected
      await tx
        .update(looms)
        .set({
          bundleId: '',
          bundleName: '',
          updatedAt: now,
        })
        .where(eq(looms.bundleId, id));

      // Link all selected member looms and sync shared Day/Night operators
      if (loomIds.length > 0) {
        const memberPatch: Record<string, unknown> = {
          bundleId: id,
          bundleName,
          updatedAt: now,
        };
        if (syncOperatorsToLooms) {
          memberPatch.dayShiftOperator = dayOp;
          memberPatch.dayShiftTiming = dayTiming;
          memberPatch.nightShiftOperator = nightOp;
          memberPatch.nightShiftTiming = nightTiming;
          memberPatch.operatorName = operatorName;
          memberPatch.shiftName = shiftName;
          memberPatch.shiftTiming = shiftTiming;
          if (supervisorName) {
            memberPatch.supervisorName = supervisorName;
          }
        }
        await tx
          .update(looms)
          .set(memberPatch)
          .where(inArray(looms.id, loomIds));
      }

      return bundle;
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update loom bundle.');
  }
});

router.delete('/loom-bundles/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(looms)
        .set({ bundleId: '', bundleName: '', updatedAt: now })
        .where(eq(looms.bundleId, id));
      await tx.delete(loomBundles).where(eq(loomBundles.id, id));
    });
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete loom bundle.');
  }
});

router.patch('/looms/:id/change-quality', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const rows = await db.select().from(looms).where(eq(looms.id, id)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Loom not found.');
    const existing = rows[0];

    const history = Array.isArray(existing.qualityHistory) ? [...existing.qualityHistory] : [];
    if (existing.runningQuality) {
      history.unshift({
        quality: existing.runningQuality,
        shade: existing.runningQualityShade,
        beamNumber: existing.beamNumber,
        warpWeftSpec: existing.warpWeftSpec,
        startedAt: existing.runningSince,
        endedAt: clampStr(body.changeDate, 20, new Date().toISOString().slice(0, 10)),
        shiftName: existing.shiftName,
        operatorName: existing.operatorName,
        dayShiftOperator: existing.dayShiftOperator,
        nightShiftOperator: existing.nightShiftOperator,
        remarks: clampStr(body.outgoingRemarks, 200),
      });
    }

    const dayOp = clampStr(body.dayShiftOperator ?? existing.dayShiftOperator, 120);
    const nightOp = clampStr(body.nightShiftOperator ?? existing.nightShiftOperator, 120);
    const [updated] = await db
      .update(looms)
      .set({
        runningQuality: clampStr(body.newQuality, 140),
        runningQualityShade: clampStr(body.newShade, 80),
        beamNumber: clampStr(body.newBeamNumber, 60),
        warpWeftSpec: clampStr(body.newWarpWeftSpec, 140),
        runningSince: clampStr(body.changeDate, 20, new Date().toISOString().slice(0, 10)),
        dayShiftOperator: dayOp,
        dayShiftTiming: clampStr(body.dayShiftTiming ?? existing.dayShiftTiming, 60),
        nightShiftOperator: nightOp,
        nightShiftTiming: clampStr(body.nightShiftTiming ?? existing.nightShiftTiming, 60),
        operatorName: [dayOp, nightOp].filter(Boolean).join(' / '),
        supervisorName: clampStr(body.supervisorName ?? existing.supervisorName, 120),
        status: clampStr(body.nextStatus, 30, existing.status),
        qualityHistory: history.slice(0, 5),
        updatedAt: new Date(),
      })
      .where(eq(looms.id, id))
      .returning();
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to change loom running quality.');
  }
});

router.patch('/looms/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const [updated] = await db
      .update(looms)
      .set({ status: clampStr(req.body?.status, 30, 'Running'), updatedAt: new Date() })
      .where(eq(looms.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Loom not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update loom status.');
  }
});

router.delete('/looms/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db.delete(looms).where(eq(looms.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete loom.');
  }
});

router.post('/loom-production-logs', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const nestedLoom =
      body.loom && typeof body.loom === 'object' ? (body.loom as Record<string, unknown>) : null;
    const now = new Date();
    const [created] = await db
      .insert(loomProductionLogs)
      .values({
        id: makeSafeId('lpl'),
        logDate: clampStr(body.logDate, 20, new Date().toISOString().slice(0, 10)),
        shift: body.shift === 'Night Shift' ? 'Night Shift' : 'Day Shift',
        unit: clampStr(body.unit || nestedLoom?.unit, 20, 'Unit 1'),
        loomId: clampStr(body.loomId || nestedLoom?.id, 128),
        loomNumber: clampStr(body.loomNumber || nestedLoom?.loomNumber, 40),
        bundleId: clampStr(body.bundleId || nestedLoom?.bundleId, 128),
        bundleName: clampStr(body.bundleName || nestedLoom?.bundleName, 120),
        runningQuality: clampStr(body.runningQuality, 140),
        beamNumber: clampStr(body.beamNumber, 60),
        operatorName: clampStr(body.operatorName, 120),
        supervisorName: clampStr(body.supervisorName, 120),
        producedQty: Math.max(0, toNum(body.producedQty, 0)),
        outputUnit: clampStr(body.outputUnit, 20, 'Mtr'),
        efficiencyNote: clampStr(body.efficiencyNote, 120),
        downtimeRemarks: clampStr(body.downtimeRemarks, 400),
        recordedByName: caller.displayName,
        recordedByEmail: caller.email,
        ownerUid: caller.uid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create loom production log.');
  }
});

router.post('/loom-production-logs/batch', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    if (rawEntries.length === 0) {
      throw new HttpError(400, 'At least one loom production entry is required.');
    }
    if (rawEntries.length > 50) {
      throw new HttpError(400, 'Cannot bulk-log more than 50 looms in a single batch.');
    }

    const logDate = clampStr(body.logDate, 20, new Date().toISOString().slice(0, 10));
    const shift = body.shift === 'Night Shift' ? 'Night Shift' : 'Day Shift';
    const sharedOperator = clampStr(body.operatorName, 120);
    const sharedSupervisor = clampStr(body.supervisorName, 120);
    const bundleId = clampStr(body.bundleId, 128);
    const bundleName = clampStr(body.bundleName, 120);
    const now = new Date();

    const rowsToInsert = rawEntries
      .map((entry) => {
        const e = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const loomId = clampStr(e.loomId, 128);
        const loomNumber = clampStr(e.loomNumber, 40);
        const qty = Math.max(0, toNum(e.producedQty, 0));
        if (!loomId || !loomNumber) return null;
        return {
          id: makeSafeId('lpl'),
          logDate,
          shift,
          unit: clampStr(e.unit || body.unit, 20, 'Unit 1'),
          loomId,
          loomNumber,
          bundleId: clampStr(e.bundleId || bundleId, 128),
          bundleName: clampStr(e.bundleName || bundleName, 120),
          runningQuality: clampStr(e.runningQuality, 140),
          beamNumber: clampStr(e.beamNumber, 60),
          operatorName: clampStr(e.operatorName || sharedOperator, 120),
          supervisorName: clampStr(e.supervisorName || sharedSupervisor, 120),
          producedQty: qty,
          outputUnit: clampStr(e.outputUnit, 20, 'Mtr'),
          efficiencyNote: clampStr(e.efficiencyNote, 120),
          downtimeRemarks: clampStr(e.downtimeRemarks, 400),
          recordedByName: caller.displayName,
          recordedByEmail: caller.email,
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (rowsToInsert.length === 0) {
      throw new HttpError(400, 'No valid loom entries found to log.');
    }

    const created = await db.transaction(async (tx) => {
      return tx.insert(loomProductionLogs).values(rowsToInsert).returning();
    });

    return res.status(201).json({ created });
  } catch (err) {
    return handleDbError(res, err, 'Failed to bulk-log bundle shift production.');
  }
});

router.put('/loom-production-logs/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const [updated] = await db
      .update(loomProductionLogs)
      .set({
        logDate: clampStr(body.logDate, 20),
        shift: body.shift === 'Night Shift' ? 'Night Shift' : 'Day Shift',
        runningQuality: clampStr(body.runningQuality, 140),
        beamNumber: clampStr(body.beamNumber, 60),
        operatorName: clampStr(body.operatorName, 120),
        supervisorName: clampStr(body.supervisorName, 120),
        producedQty: Math.max(0, toNum(body.producedQty, 0)),
        outputUnit: clampStr(body.outputUnit, 20, 'Mtr'),
        efficiencyNote: clampStr(body.efficiencyNote, 120),
        downtimeRemarks: clampStr(body.downtimeRemarks, 400),
        updatedAt: new Date(),
      })
      .where(eq(loomProductionLogs.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Production log not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update loom production log.');
  }
});

router.delete('/loom-production-logs/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db
      .delete(loomProductionLogs)
      .where(eq(loomProductionLogs.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete production log.');
  }
});

router.post('/warp-beams/atomic', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;

    const created = await db.transaction(async (tx) => {
      const counter = await getNextCounterTx(tx, 'warp_beam');
      const beamNumber = formatWarpBeamNumber(counter.seq, counter.prefix);
      const now = new Date();
      const grossWeight = Math.max(0, toNum(body.grossWeight, 0));
      const beamPipeWeight = Math.max(0, toNum(body.beamPipeWeight, 0));
      const netWeight = Math.max(0, toNum(body.netWeight, grossWeight - beamPipeWeight));
      const loomId = clampStr(body.loomId, 128);

      const [beam] = await tx
        .insert(warpBeams)
        .values({
          id: makeSafeId('wb'),
          beamNumber,
          warpNumber: clampStr(body.warpNumber, 60),
          quality: clampStr(body.quality, 140) || 'Standard Quality',
          beamDate: clampStr(body.beamDate, 20, new Date().toISOString().slice(0, 10)),
          millUnit: clampStr(body.millUnit, 20, 'Unit 1'),
          status: clampStr(body.status, 30, 'In Stock'),
          quantityPairs: Math.max(0, toNum(body.quantityPairs, 1)),
          length: Math.max(0, toNum(body.length, 0)),
          lengthUnit: body.lengthUnit === 'Yds' ? 'Yds' : 'Mtr',
          grossWeight,
          beamPipeWeight,
          netWeight,
          reedSpace: clampStr(body.reedSpace, 60),
          noOfThreads: Math.max(0, toNum(body.noOfThreads, 0)),
          yarnCount: clampStr(body.yarnCount, 80),
          warperName: clampStr(body.warperName, 120),
          loomId,
          loomNumber: clampStr(body.loomNumber, 40),
          runningQuality: clampStr(body.runningQuality, 140),
          issuedToLoomDate: clampStr(body.issuedToLoomDate, 20),
          remarks: clampStr(body.remarks, 600),
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (body.syncToLoom && loomId) {
        await tx
          .update(looms)
          .set({
            beamNumber: beam.beamNumber,
            ...(beam.runningQuality ? { runningQuality: beam.runningQuality } : {}),
            status: 'Running',
            updatedAt: now,
          })
          .where(eq(looms.id, loomId));
      }

      return beam;
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create warp beam.');
  }
});

router.put('/warp-beams/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const grossWeight = Math.max(0, toNum(body.grossWeight, 0));
    const beamPipeWeight = Math.max(0, toNum(body.beamPipeWeight, 0));
    const netWeight = Math.max(0, toNum(body.netWeight, grossWeight - beamPipeWeight));
    const loomId = clampStr(body.loomId, 128);
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const [beam] = await tx
        .update(warpBeams)
        .set({
          warpNumber: clampStr(body.warpNumber, 60),
          quality: clampStr(body.quality, 140),
          beamDate: clampStr(body.beamDate, 20),
          millUnit: clampStr(body.millUnit, 20, 'Unit 1'),
          status: clampStr(body.status, 30, 'In Stock'),
          quantityPairs: Math.max(0, toNum(body.quantityPairs, 1)),
          length: Math.max(0, toNum(body.length, 0)),
          lengthUnit: body.lengthUnit === 'Yds' ? 'Yds' : 'Mtr',
          grossWeight,
          beamPipeWeight,
          netWeight,
          reedSpace: clampStr(body.reedSpace, 60),
          noOfThreads: Math.max(0, toNum(body.noOfThreads, 0)),
          yarnCount: clampStr(body.yarnCount, 80),
          warperName: clampStr(body.warperName, 120),
          loomId,
          loomNumber: clampStr(body.loomNumber, 40),
          runningQuality: clampStr(body.runningQuality, 140),
          issuedToLoomDate: clampStr(body.issuedToLoomDate, 20),
          remarks: clampStr(body.remarks, 600),
          updatedAt: now,
        })
        .where(eq(warpBeams.id, id))
        .returning();
      if (!beam) throw new HttpError(404, 'Warp beam not found.');

      if (body.syncToLoom && loomId) {
        await tx
          .update(looms)
          .set({
            beamNumber: beam.beamNumber,
            ...(beam.runningQuality ? { runningQuality: beam.runningQuality } : {}),
            updatedAt: now,
          })
          .where(eq(looms.id, loomId));
      }
      return beam;
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update warp beam.');
  }
});

router.patch('/warp-beams/:id/issue', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const loomId = clampStr(body.loomId, 128);
    const now = new Date();

    const updated = await db.transaction(async (tx) => {
      const [beam] = await tx
        .update(warpBeams)
        .set({
          millUnit: clampStr(body.millUnit, 20, 'Unit 1'),
          loomId,
          loomNumber: clampStr(body.loomNumber, 40),
          runningQuality: clampStr(body.runningQuality, 140),
          issuedToLoomDate: clampStr(body.issuedToLoomDate, 20, new Date().toISOString().slice(0, 10)),
          status: 'Loaded on Powerloom',
          ...(body.remarks !== undefined ? { remarks: clampStr(body.remarks, 600) } : {}),
          updatedAt: now,
        })
        .where(eq(warpBeams.id, id))
        .returning();
      if (!beam) throw new HttpError(404, 'Warp beam not found.');

      if (body.syncToLoom && loomId) {
        await tx
          .update(looms)
          .set({
            beamNumber: beam.beamNumber,
            ...(beam.runningQuality ? { runningQuality: beam.runningQuality } : {}),
            status: 'Running',
            updatedAt: now,
          })
          .where(eq(looms.id, loomId));
      }
      return beam;
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to issue warp beam to loom.');
  }
});

router.patch('/warp-beams/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const status = clampStr(req.body?.status, 30, 'In Stock');
    const [updated] = await db
      .update(warpBeams)
      .set({ status, updatedAt: new Date() })
      .where(eq(warpBeams.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Warp beam not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update warp beam status.');
  }
});

router.delete('/warp-beams/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db.delete(warpBeams).where(eq(warpBeams.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete warp beam.');
  }
});

// =========================================================================
// Pricelists Routes
// =========================================================================

router.post('/pricelists/atomic', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = req.body as Record<string, unknown>;
    const name = clampStr(body.name, 140);
    if (!name) throw new HttpError(400, 'Pricelist name is required.');
    const partyIds = Array.isArray(body.partyIds)
      ? body.partyIds.map((p) => String(p)).filter(Boolean)
      : [];

    const created = await db.transaction(async (tx) => {
      const counter = await getNextCounterTx(tx, 'pricelist');
      const pricelistNumber = formatPricelistNumber(counter.seq, counter.prefix);
      const taggedParties =
        partyIds.length > 0
          ? await tx.select().from(parties).where(inArray(parties.id, partyIds))
          : [];
      const now = new Date();
      const [pl] = await tx
        .insert(pricelists)
        .values({
          id: makeSafeId('pl'),
          pricelistNumber,
          name,
          createdDate: clampStr(body.createdDate, 20, new Date().toISOString().slice(0, 10)),
          validUntil: clampStr(body.validUntil, 20, new Date().toISOString().slice(0, 10)),
          paymentTerms: clampStr(body.paymentTerms, 80, 'Net 30 Days'),
          status: clampStr(body.status, 20, 'Active'),
          partyIds: taggedParties.map((p) => p.id),
          partyNames: taggedParties.map((p) => formatPartyDisplayName(p.name, p.cityCode)),
          partyPortalGmails: Array.from(
            new Set(
              taggedParties
                .filter((p) => p.portalEnabled && p.portalGmail)
                .map((p) => normalizeGmail(p.portalGmail))
            )
          ),
          agentPortalGmails: Array.from(
            new Set(
              taggedParties
                .filter((p) => p.agentPortalEnabled && p.agentPortalGmail)
                .map((p) => normalizeGmail(p.agentPortalGmail))
            )
          ),
          items: Array.isArray(body.items) ? body.items.slice(0, 200) : [],
          remarks: clampStr(body.remarks, 600),
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return pl;
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create pricelist.');
  }
});

router.put('/pricelists/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;
    const partyIds = Array.isArray(body.partyIds)
      ? body.partyIds.map((p) => String(p)).filter(Boolean)
      : [];

    const updated = await db.transaction(async (tx) => {
      const taggedParties =
        partyIds.length > 0
          ? await tx.select().from(parties).where(inArray(parties.id, partyIds))
          : [];
      const [pl] = await tx
        .update(pricelists)
        .set({
          name: clampStr(body.name, 140),
          createdDate: clampStr(body.createdDate, 20),
          validUntil: clampStr(body.validUntil, 20),
          paymentTerms: clampStr(body.paymentTerms, 80),
          status: clampStr(body.status, 20, 'Active'),
          partyIds: taggedParties.map((p) => p.id),
          partyNames: taggedParties.map((p) => formatPartyDisplayName(p.name, p.cityCode)),
          partyPortalGmails: Array.from(
            new Set(
              taggedParties
                .filter((p) => p.portalEnabled && p.portalGmail)
                .map((p) => normalizeGmail(p.portalGmail))
            )
          ),
          agentPortalGmails: Array.from(
            new Set(
              taggedParties
                .filter((p) => p.agentPortalEnabled && p.agentPortalGmail)
                .map((p) => normalizeGmail(p.agentPortalGmail))
            )
          ),
          items: Array.isArray(body.items) ? body.items.slice(0, 200) : [],
          remarks: clampStr(body.remarks, 600),
          updatedAt: new Date(),
        })
        .where(eq(pricelists.id, id))
        .returning();
      if (!pl) throw new HttpError(404, 'Pricelist not found.');
      return pl;
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update pricelist.');
  }
});

router.patch('/pricelists/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const id = clampStr(req.params.id, 128);
    const [updated] = await db
      .update(pricelists)
      .set({ status: clampStr(req.body?.status, 20, 'Active'), updatedAt: new Date() })
      .where(eq(pricelists.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Pricelist not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update pricelist status.');
  }
});

router.delete('/pricelists/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db.delete(pricelists).where(eq(pricelists.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete pricelist.');
  }
});

// =========================================================================
// Duty Assignments Routes
// =========================================================================

router.post('/duty-assignments/atomic', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = req.body as Record<string, unknown>;
    const assignees = Array.isArray(body.taggedAssignees)
      ? (body.taggedAssignees as Array<Record<string, unknown>>).slice(0, 25)
      : [];
    const roleTags = Array.from(
      new Set(assignees.map((a) => clampStr(a?.roleTag, 30)).filter(Boolean))
    );
    const taggedEmails = Array.from(
      new Set(assignees.map((a) => normalizeGmail(String(a?.email || ''))).filter(Boolean))
    );

    const created = await db.transaction(async (tx) => {
      const counter = await getNextCounterTx(tx, 'duty_assignment');
      const dutyNumber = formatDutyNumber(counter.seq, counter.prefix);
      const now = new Date();
      const status = clampStr(body.status, 30, 'Assigned');
      const [duty] = await tx
        .insert(dutyAssignments)
        .values({
          id: makeSafeId('dty'),
          dutyNumber,
          title: clampStr(body.title, 160) || 'Duty Assignment',
          dutyCategory: clampStr(body.dutyCategory, 60, 'General Mill Duty'),
          dutyDate: clampStr(body.dutyDate, 20, new Date().toISOString().slice(0, 10)),
          dueDate: clampStr(body.dueDate, 20),
          shift: clampStr(body.shift, 30, 'General / Full Day'),
          priority: clampStr(body.priority, 20, 'Normal'),
          status,
          locationOrUnit: clampStr(body.locationOrUnit, 100),
          linkedModule: clampStr(body.linkedModule, 40, 'None'),
          linkedRefId: clampStr(body.linkedRefId, 128),
          linkedRefNumber: clampStr(body.linkedRefNumber, 80),
          taggedAssignees: assignees,
          taggedRoleTags: roleTags,
          taggedEmails,
          instructions: clampStr(body.instructions, 1200),
          completionNotes: clampStr(body.completionNotes, 600),
          assignedByName: caller.displayName,
          assignedByEmail: caller.email,
          assignedByRole: caller.role,
          completedAt: status === 'Completed' ? formatTimestampLabel() : '',
          completedBy: status === 'Completed' ? caller.displayName : '',
          ownerUid: caller.uid,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return duty;
    });

    const dutyText = [created.title, created.instructions, created.completionNotes]
      .filter(Boolean)
      .join(' ');
    void dispatchUserNotifications({
      sourceType: 'duty_assignment',
      sourceId: created.id,
      sourceRef: created.dutyNumber,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      text: dutyText,
      assignmentRecipientEmails: taggedEmails,
      staffOnly: true,
      mentionTitle: `${caller.displayName} tagged you in Duty ${created.dutyNumber}`,
      assignmentTitle: `${caller.displayName} assigned Duty ${created.dutyNumber}: ${created.title}`,
      excerpt: created.instructions || created.title,
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create duty assignment.');
  }
});

router.put('/duty-assignments/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const existingDutyRows = await db
      .select()
      .from(dutyAssignments)
      .where(eq(dutyAssignments.id, id))
      .limit(1);
    if (existingDutyRows.length === 0) throw new HttpError(404, 'Duty assignment not found.');
    const existingDuty = existingDutyRows[0];

    const body = req.body as Record<string, unknown>;
    const assignees = Array.isArray(body.taggedAssignees)
      ? (body.taggedAssignees as Array<Record<string, unknown>>).slice(0, 25)
      : [];
    const roleTags = Array.from(
      new Set(assignees.map((a) => clampStr(a?.roleTag, 30)).filter(Boolean))
    );
    const taggedEmails = Array.from(
      new Set(assignees.map((a) => normalizeGmail(String(a?.email || ''))).filter(Boolean))
    );
    const status = clampStr(body.status, 30, 'Assigned');

    const [updated] = await db
      .update(dutyAssignments)
      .set({
        title: clampStr(body.title, 160),
        dutyCategory: clampStr(body.dutyCategory, 60, 'General Mill Duty'),
        dutyDate: clampStr(body.dutyDate, 20),
        dueDate: clampStr(body.dueDate, 20),
        shift: clampStr(body.shift, 30, 'General / Full Day'),
        priority: clampStr(body.priority, 20, 'Normal'),
        status,
        locationOrUnit: clampStr(body.locationOrUnit, 100),
        linkedModule: clampStr(body.linkedModule, 40, 'None'),
        linkedRefId: clampStr(body.linkedRefId, 128),
        linkedRefNumber: clampStr(body.linkedRefNumber, 80),
        taggedAssignees: assignees,
        taggedRoleTags: roleTags,
        taggedEmails,
        instructions: clampStr(body.instructions, 1200),
        completionNotes: clampStr(body.completionNotes, 600),
        ...(status === 'Completed'
          ? { completedAt: formatTimestampLabel(), completedBy: caller.displayName }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(dutyAssignments.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Duty assignment not found.');

    const prevEmailSet = new Set(
      (Array.isArray(existingDuty.taggedEmails) ? existingDuty.taggedEmails : []).map(
        (e) => normalizeGmail(String(e || ''))
      )
    );
    const newlyAssignedEmails = taggedEmails.filter((e) => !prevEmailSet.has(e));
    const prevDutyText = [
      existingDuty.title,
      existingDuty.instructions,
      existingDuty.completionNotes,
    ]
      .filter(Boolean)
      .join(' ');
    const nextDutyText = [updated.title, updated.instructions, updated.completionNotes]
      .filter(Boolean)
      .join(' ');

    void dispatchUserNotifications({
      sourceType: 'duty_assignment',
      sourceId: updated.id,
      sourceRef: updated.dutyNumber,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      text: nextDutyText,
      previousMentions: extractMentionsFromText(prevDutyText),
      assignmentRecipientEmails: newlyAssignedEmails,
      staffOnly: true,
      mentionTitle: `${caller.displayName} tagged you in Duty ${updated.dutyNumber}`,
      assignmentTitle: `${caller.displayName} assigned Duty ${updated.dutyNumber}: ${updated.title}`,
      excerpt: updated.completionNotes || updated.instructions || updated.title,
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update duty assignment.');
  }
});

router.patch('/duty-assignments/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const id = clampStr(req.params.id, 128);
    const status = clampStr(req.body?.status, 30, 'Assigned');
    const [updated] = await db
      .update(dutyAssignments)
      .set({
        status,
        ...(req.body?.completionNotes !== undefined
          ? { completionNotes: clampStr(req.body.completionNotes, 600) }
          : {}),
        ...(status === 'Completed'
          ? { completedAt: formatTimestampLabel(), completedBy: caller.displayName }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(dutyAssignments.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Duty assignment not found.');
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update duty status.');
  }
});

router.delete('/duty-assignments/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    await db
      .delete(dutyAssignments)
      .where(eq(dutyAssignments.id, clampStr(req.params.id, 128)));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete duty assignment.');
  }
});

// =========================================================================
// Immutable Hash-Chained Audit Log Recording Route
// =========================================================================

router.post('/audit/record', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = req.body as Record<string, unknown>;
    const rawChanges = Array.isArray(body.changes) ? body.changes.slice(0, 25) : [];
    const changes = rawChanges.map((c: Record<string, unknown>) => ({
      field: clampStr(c?.field || 'Field', 80),
      before: clampStr(c?.before ?? '—', 220),
      after: clampStr(c?.after ?? '—', 220),
    }));

    const created = await db.transaction(async (tx) => {
      const headRows = await tx
        .select()
        .from(counters)
        .where(eq(counters.id, 'auditChainHead'))
        .for('update')
        .limit(1);
      const head = headRows[0];
      const seqNumber =
        head && typeof head.nextSeq === 'number' && head.nextSeq >= 2
          ? Math.floor(head.nextSeq)
          : 1;
      const prevHash =
        head && /^[a-f0-9]{64}$/.test(head.lastHash)
          ? head.lastHash
          : GENESIS_AUDIT_HASH;

      const auditId = `aud_${String(seqNumber).padStart(6, '0')}_${crypto
        .randomBytes(5)
        .toString('hex')}`;
      const auditNumber = formatAuditNumber(seqNumber);
      const createdAtIso = new Date().toISOString();

      const payload = {
        id: auditId,
        auditNumber,
        seqNumber,
        module: clampStr(body.module, 60, 'Audit & Compliance'),
        action: clampStr(body.action, 40, 'UPDATE'),
        severity: clampStr(body.severity, 20, 'info'),
        entityType: clampStr(body.entityType, 60, 'Record'),
        entityId: clampStr(body.entityId, 128),
        entityRef: clampStr(body.entityRef, 120),
        summary: clampStr(body.summary, 320) || 'Action recorded',
        reason: clampStr(body.reason, 400),
        changes,
        actorUid: caller.uid,
        actorName: caller.displayName,
        actorEmail: caller.email,
        actorRole: caller.role,
        prevHash,
        createdAtIso,
      };
      const entryHash = computeAuditSha256(payload);
      const now = new Date();

      const [entry] = await tx
        .insert(auditLogs)
        .values({
          ...payload,
          entryHash,
          createdAt: now,
        })
        .returning();

      await tx
        .insert(counters)
        .values({
          id: 'auditChainHead',
          nextSeq: seqNumber + 1,
          prefix: 'AUD',
          lastHash: entryHash,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: counters.id,
          set: {
            nextSeq: seqNumber + 1,
            lastHash: entryHash,
            updatedAt: now,
          },
        });

      return entry;
    });

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to record audit entry.');
  }
});


// =========================================================================
// Super Admin One-Time Firestore -> PostgreSQL Importer
// =========================================================================

router.post(
  '/migrate-from-firestore',
  express.json({ limit: '25mb' }),
  async (req: AuthRequest, res) => {
    try {
      const caller = req.caller!;
      assertSuperAdmin(caller);

      const snapshot = req.body as Record<string, Array<Record<string, unknown>>>;
      if (!snapshot || typeof snapshot !== 'object') {
        throw new HttpError(400, 'Invalid Firestore export snapshot.');
      }

      const counts: Record<string, number> = {};

      await db.transaction(async (tx) => {
        // 1. Users
        const userRows = Array.isArray(snapshot.users) ? snapshot.users : [];
        counts.users = 0;
        for (const r of userRows) {
          const uid = clampStr(r.uid || r.id, 128);
          if (!uid) continue;
          const row = {
            uid,
            email: normalizeGmail(String(r.email || '')),
            displayName: clampStr(r.displayName, 120, 'User'),
            role: clampStr(r.role, 30, 'client'),
            companyName: clampStr(r.companyName, 120),
            currency: r.currency === 'USD' ? 'USD' : 'INR',
            totpEnabled: Boolean(r.totpEnabled),
            totpEnrolledAt: clampStr(r.totpEnrolledAt, 40),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(users)
            .values(row)
            .onConflictDoUpdate({ target: users.uid, set: row });
          counts.users++;
        }

        // 2. Staff Roles
        const staffList = Array.isArray(snapshot.staffRoles) ? snapshot.staffRoles : [];
        counts.staffRoles = 0;
        for (const r of staffList) {
          const id = clampStr(r.id, 128);
          const email = normalizeGmail(String(r.email || ''));
          if (!id || !email) continue;
          const row = {
            id,
            email,
            displayName: clampStr(r.displayName, 120),
            role: clampStr(r.role, 30, 'data_operator'),
            active: r.active !== false,
            department: clampStr(r.department, 80),
            notes: clampStr(r.notes, 300),
            assignedByUid: clampStr(r.assignedByUid, 128),
            assignedByEmail: normalizeGmail(String(r.assignedByEmail || '')),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(staffRoles)
            .values(row)
            .onConflictDoUpdate({ target: staffRoles.id, set: row });
          counts.staffRoles++;
        }

        // 3. Access Policies
        const policyList = Array.isArray(snapshot.accessPolicies) ? snapshot.accessPolicies : [];
        counts.accessPolicies = 0;
        for (const r of policyList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            scope: r.scope === 'user' ? 'user' : 'role',
            targetKey: clampStr(r.targetKey, 200),
            targetLabel: clampStr(r.targetLabel, 120),
            userType: clampStr(r.userType, 30, 'client'),
            enabled: r.enabled !== false,
            allowedModules: Array.isArray(r.allowedModules) ? r.allowedModules.map(String) : [],
            powers: (r.powers && typeof r.powers === 'object' ? r.powers : {}) as Record<string, boolean>,
            limitations: (r.limitations && typeof r.limitations === 'object'
              ? r.limitations
              : {}) as Record<string, unknown>,
            notes: clampStr(r.notes, 300),
            updatedByUid: clampStr(r.updatedByUid, 128),
            updatedByEmail: normalizeGmail(String(r.updatedByEmail || '')),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(accessPolicies)
            .values(row)
            .onConflictDoUpdate({ target: accessPolicies.id, set: row });
          counts.accessPolicies++;
        }

        // 4. Counters (including auditChainHead)
        const counterList = Array.isArray(snapshot.counters) ? snapshot.counters : [];
        counts.counters = 0;
        for (const r of counterList) {
          const id = clampStr(r.id, 64);
          if (!id) continue;
          const def = COUNTER_DEFAULTS[id] || { nextSeq: 1001, prefix: 'DOC' };
          const row = {
            id,
            nextSeq: Math.max(
              1,
              toInt(r.nextSeq ?? r.nextGlobalSeq ?? r.nextPackingSlipSeq ?? r.nextPurchaseSeq ?? r.nextPurchaseOrderSeq ?? r.nextWarpBeamSeq ?? r.nextPricelistSeq ?? r.nextDutySeq, def.nextSeq)
            ),
            prefix: clampStr(r.prefix, 12, def.prefix) || def.prefix,
            lastHash: clampStr(r.lastHash, 64),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(counters)
            .values(row)
            .onConflictDoUpdate({ target: counters.id, set: row });
          counts.counters++;
        }

        // 5. Agents (must insert BEFORE parties for FK integrity!)
        const agentList = Array.isArray(snapshot.agents) ? snapshot.agents : [];
        const validAgentIds = new Set<string>();
        counts.agents = 0;
        for (const r of agentList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          validAgentIds.add(id);
          const row = {
            id,
            name: clampStr(r.name, 120, 'Agent'),
            code: clampStr(r.code, 24),
            phone: clampStr(r.phone, 30),
            city: clampStr(r.city, 80),
            territory: clampStr(r.territory, 100),
            portalGmail: normalizeGmail(String(r.portalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            approvalStatus: clampStr(r.approvalStatus, 20, 'Pending'),
            commissionPct: toNum(r.commissionPct, 0),
            nextOrderSeq: Math.max(1, toInt(r.nextOrderSeq, 1)),
            notes: clampStr(r.notes, 400),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(agents)
            .values(row)
            .onConflictDoUpdate({ target: agents.id, set: row });
          counts.agents++;
        }

        // 6. Parties
        const partyList = Array.isArray(snapshot.parties) ? snapshot.parties : [];
        counts.parties = 0;
        for (const r of partyList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const rawAgentId = clampStr(r.agentId, 128);
          const safeAgentId = rawAgentId && validAgentIds.has(rawAgentId) ? rawAgentId : null;
          const snapCity = clampStr(r.city, 80);
          const snapCityCode =
            r.cityCode !== undefined
              ? normalizeCityCode(String(r.cityCode))
              : suggestCityCode(snapCity);
          const row = {
            id,
            name: stripCityCodeSuffix(clampStr(r.name, 120, 'Party'), snapCityCode),
            code: clampStr(r.code, 12, 'PTY'),
            city: snapCity,
            cityCode: snapCityCode,
            gstin: clampStr(r.gstin, 30),
            contactName: clampStr(r.contactName, 100),
            phone: clampStr(r.phone, 30),
            portalGmail: normalizeGmail(String(r.portalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            accountStatus: normalizePartyAccountStatus(String(r.accountStatus || 'Active')),
            defaultPricelistId: clampStr(r.defaultPricelistId, 128),
            agentId: safeAgentId,
            agentName: safeAgentId ? clampStr(r.agentName, 120) : '',
            agentPortalGmail: safeAgentId ? normalizeGmail(String(r.agentPortalGmail || '')) : '',
            agentPortalEnabled: safeAgentId ? Boolean(r.agentPortalEnabled) : false,
            nextOrderSeq: Math.max(1, toInt(r.nextOrderSeq, 1)),
            nextPackingSlipSeq: Math.max(1, toInt(r.nextPackingSlipSeq, 1)),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(parties)
            .values(row)
            .onConflictDoUpdate({ target: parties.id, set: row });
          counts.parties++;
        }

        // 7. Items
        const itemList = Array.isArray(snapshot.items) ? snapshot.items : [];
        const migratedItemCodes = new Set<string>();
        counts.items = 0;
        for (const r of itemList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const itemName = clampStr(r.name, 140, 'Item');
          const safeSku = resolveUniqueItemSku(
            migratedItemCodes,
            clampStr(r.itemCode || r.sku, 32),
            itemName
          );
          const row = {
            id,
            sku: safeSku,
            itemCode: safeSku.slice(0, 3),
            name: itemName,
            displayName: clampStr(r.displayName || r.name, 160),
            category: clampStr(r.category || r.group, 80),
            group: clampStr(r.group || r.category, 80),
            subGroup: serializeSubQualities(
              (r.subQualities ?? r.subGroup) as string | string[] | undefined
            ),
            fabrics: clampStr(r.fabrics, 120),
            gsm: clampStr(r.gsm, 40),
            unit: clampStr(r.unit, 20, 'Mtr'),
            defaultRate: toNum(r.defaultRate, 0),
            baleSizeSmall: Math.max(0, toNum(r.baleSizeSmall, 0)),
            baleSizeMedium: Math.max(0, toNum(r.baleSizeMedium, 0)),
            baleSizeLarge: Math.max(0, toNum(r.baleSizeLarge, 0)),
            catalogVisible: r.catalogVisible !== false,
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(items)
            .values(row)
            .onConflictDoUpdate({ target: items.id, set: row });
          counts.items++;
        }

        // 8. Orders
        const orderList = Array.isArray(snapshot.orders) ? snapshot.orders : [];
        counts.orders = 0;
        for (const r of orderList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            globalOrderNumber: clampStr(r.globalOrderNumber, 40, 'SO-1001'),
            partyOrderNumber: clampStr(r.partyOrderNumber, 40, 'PTY-01'),
            agentOrderNumber: clampStr(r.agentOrderNumber, 40),
            partyId: clampStr(r.partyId, 128),
            partyName: clampStr(r.partyName, 120),
            partyCode: clampStr(r.partyCode, 12),
            partyPortalGmail: normalizeGmail(String(r.partyPortalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            agentId: clampStr(r.agentId, 128),
            agentName: clampStr(r.agentName, 120),
            agentPortalGmail: normalizeGmail(String(r.agentPortalGmail || '')),
            agentPortalEnabled: Boolean(r.agentPortalEnabled),
            submittedByAgentId: clampStr(r.submittedByAgentId, 128),
            submittedByAgentName: clampStr(r.submittedByAgentName, 120),
            poRef: clampStr(r.poRef, 60),
            orderDate: clampStr(r.orderDate, 20, new Date().toISOString().slice(0, 10)),
            dueDate: clampStr(r.dueDate, 20),
            priority: clampStr(r.priority, 30, 'Normal'),
            status: clampStr(r.status, 30, 'Open'),
            productionStage: clampStr(r.productionStage, 60, 'Confirmed'),
            transport: clampStr(r.transport, 100),
            transportMode: clampStr(r.transportMode, 40),
            bookingStation: clampStr(r.bookingStation, 100),
            lrNumber: clampStr(r.lrNumber, 60),
            invoiceNumber: clampStr(r.invoiceNumber, 60),
            baleCount: toInt(r.baleCount, 0),
            toleranceClosed: Boolean(r.toleranceClosed),
            paymentTerms: clampStr(r.paymentTerms, 80),
            notes: clampStr(r.notes, 600),
            placedByRole: clampStr(r.placedByRole, 30, 'admin'),
            placedByName: clampStr(r.placedByName, 120),
            lineItems: Array.isArray(r.lineItems) ? r.lineItems : [],
            totalOrderedQty: toNum(r.totalOrderedQty, 0),
            totalDispatchedQty: toNum(r.totalDispatchedQty, 0),
            subtotal: toNum(r.subtotal, 0),
            gstAmount: toNum(r.gstAmount, 0),
            totalAmount: toNum(r.totalAmount, 0),
            timeline: Array.isArray(r.timeline) ? r.timeline : [],
            messages: Array.isArray(r.messages) ? r.messages : [],
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(orders)
            .values(row)
            .onConflictDoUpdate({ target: orders.id, set: row });
          counts.orders++;
        }

        // 9. Tickets
        const ticketList = Array.isArray(snapshot.tickets) ? snapshot.tickets : [];
        counts.tickets = 0;
        for (const r of ticketList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            ticketNumber: clampStr(r.ticketNumber, 30, 'TKT-100'),
            partyId: clampStr(r.partyId, 128),
            partyName: clampStr(r.partyName, 120),
            partyCode: clampStr(r.partyCode, 12),
            partyPortalGmail: normalizeGmail(String(r.partyPortalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            agentId: clampStr(r.agentId, 128),
            agentName: clampStr(r.agentName, 120),
            agentPortalGmail: normalizeGmail(String(r.agentPortalGmail || '')),
            agentPortalEnabled: Boolean(r.agentPortalEnabled),
            orderRef: clampStr(r.orderRef, 40),
            category: clampStr(r.category, 80, 'General CRM Support'),
            department: clampStr(r.department, 60, 'General CRM'),
            priority: clampStr(r.priority, 20, 'Normal'),
            contactPhone: clampStr(r.contactPhone, 30),
            subject: clampStr(r.subject, 160, 'Ticket'),
            description: clampStr(r.description, 1200),
            resolutionSummary: clampStr(r.resolutionSummary, 600),
            status: clampStr(r.status, 30, 'Open'),
            raisedByRole: clampStr(r.raisedByRole, 30, 'client'),
            raisedByName: clampStr(r.raisedByName, 120),
            attachments: Array.isArray(r.attachments) ? r.attachments : [],
            replies: Array.isArray(r.replies) ? r.replies : [],
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(tickets)
            .values(row)
            .onConflictDoUpdate({ target: tickets.id, set: row });
          counts.tickets++;
        }

        // 10. Packing Slips
        const slipList = Array.isArray(snapshot.packingSlips) ? snapshot.packingSlips : [];
        counts.packingSlips = 0;
        for (const r of slipList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            serialNumber: clampStr(r.serialNumber, 30, 'PS-1001'),
            partySerialNumber: clampStr(r.partySerialNumber, 40),
            date: clampStr(r.date, 20, new Date().toISOString().slice(0, 10)),
            partyId: clampStr(r.partyId, 128),
            partyName: clampStr(r.partyName, 120),
            partyCode: clampStr(r.partyCode, 12),
            partyPortalGmail: normalizeGmail(String(r.partyPortalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            agentId: clampStr(r.agentId, 128),
            agentName: clampStr(r.agentName, 120),
            agentPortalGmail: normalizeGmail(String(r.agentPortalGmail || '')),
            agentPortalEnabled: Boolean(r.agentPortalEnabled),
            orderId: clampStr(r.orderId, 128),
            orderNumber: clampStr(r.orderNumber, 60),
            transport: clampStr(r.transport, 100),
            bookingStation: clampStr(r.bookingStation, 100),
            baleCount: toInt(r.baleCount, 0),
            lrNumber: clampStr(r.lrNumber, 60),
            remarks: clampStr(r.remarks, 600),
            items: Array.isArray(r.items) ? r.items : [],
            totalQuantity: toNum(r.totalQuantity, 0),
            grandTotal: toNum(r.grandTotal, 0),
            packingSupervisor: clampStr(r.packingSupervisor, 120),
            billingManager: clampStr(r.billingManager, 120),
            taggedStakeholders: Array.isArray(r.taggedStakeholders)
              ? r.taggedStakeholders.map(String)
              : [],
            stakeholderMessages: Array.isArray(r.stakeholderMessages)
              ? r.stakeholderMessages
              : [],
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(packingSlips)
            .values(row)
            .onConflictDoUpdate({ target: packingSlips.id, set: row });
          counts.packingSlips++;
        }

        // 11. Bale Movements
        const baleList = Array.isArray(snapshot.baleMovements) ? snapshot.baleMovements : [];
        counts.baleMovements = 0;
        for (const r of baleList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            baleNumber: clampStr(r.baleNumber, 60, 'BL-1'),
            movementDate: clampStr(r.movementDate, 20, new Date().toISOString().slice(0, 10)),
            movementTime: clampStr(r.movementTime, 20),
            quality: clampStr(r.quality, 240, 'Quality'),
            godown: clampStr(r.godown, 80),
            transport: clampStr(r.transport, 120),
            lrNumber: clampStr(r.lrNumber, 80),
            lrDate: clampStr(r.lrDate, 20),
            carrier: clampStr(r.carrier, 120),
            supervisor: clampStr(r.supervisor, 120),
            invoiceNumber: clampStr(r.invoiceNumber, 60),
            packingSlipId: clampStr(r.packingSlipId, 128),
            packingSlipNumber: clampStr(r.packingSlipNumber, 60),
            orderId: clampStr(r.orderId, 128),
            orderNumber: clampStr(r.orderNumber, 60),
            partyId: clampStr(r.partyId, 128),
            partyName: clampStr(r.partyName, 120),
            partyPortalGmail: normalizeGmail(String(r.partyPortalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            agentId: clampStr(r.agentId, 128),
            agentName: clampStr(r.agentName, 120),
            agentPortalGmail: normalizeGmail(String(r.agentPortalGmail || '')),
            agentPortalEnabled: Boolean(r.agentPortalEnabled),
            status: clampStr(r.status, 30, 'In Godown'),
            remarks: clampStr(r.remarks, 600),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(baleMovements)
            .values(row)
            .onConflictDoUpdate({ target: baleMovements.id, set: row });
          counts.baleMovements++;
        }

        // 12. Pricelists
        const plList = Array.isArray(snapshot.pricelists) ? snapshot.pricelists : [];
        counts.pricelists = 0;
        for (const r of plList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            pricelistNumber: clampStr(r.pricelistNumber, 30, 'PL-1001'),
            name: clampStr(r.name, 140, 'Pricelist'),
            createdDate: clampStr(r.createdDate, 20, new Date().toISOString().slice(0, 10)),
            validUntil: clampStr(r.validUntil, 20, new Date().toISOString().slice(0, 10)),
            paymentTerms: clampStr(r.paymentTerms, 80),
            status: clampStr(r.status, 20, 'Active'),
            partyIds: Array.isArray(r.partyIds) ? r.partyIds.map(String) : [],
            partyNames: Array.isArray(r.partyNames) ? r.partyNames.map(String) : [],
            partyPortalGmails: Array.isArray(r.partyPortalGmails)
              ? r.partyPortalGmails.map(String)
              : [],
            agentPortalGmails: Array.isArray(r.agentPortalGmails)
              ? r.agentPortalGmails.map(String)
              : [],
            items: Array.isArray(r.items) ? r.items : [],
            remarks: clampStr(r.remarks, 600),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(pricelists)
            .values(row)
            .onConflictDoUpdate({ target: pricelists.id, set: row });
          counts.pricelists++;
        }

        // 13. Masters
        const masterList = Array.isArray(snapshot.masters) ? snapshot.masters : [];
        counts.masters = 0;
        for (const r of masterList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            category: clampStr(r.category, 40, 'Other'),
            code: clampStr(r.code, 24),
            name: clampStr(r.name, 120, 'Master'),
            contactPerson: clampStr(r.contactPerson, 100),
            phone: clampStr(r.phone, 30),
            email: normalizeGmail(String(r.email || '')),
            department: clampStr(r.department, 80),
            designation: clampStr(r.designation, 80),
            shiftOrRoute: clampStr(r.shiftOrRoute, 80),
            city: clampStr(r.city, 80),
            gstOrIdNumber: clampStr(r.gstOrIdNumber, 40),
            status: clampStr(r.status, 20, 'Active'),
            notes: clampStr(r.notes, 400),
            portalEnabled: Boolean(r.portalEnabled),
            portalEmail: normalizeGmail(String(r.portalEmail || '')),
            portalRole: clampStr(r.portalRole, 30, 'data_operator'),
            linkedPartyId: clampStr(r.linkedPartyId, 128),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(masters)
            .values(row)
            .onConflictDoUpdate({ target: masters.id, set: row });
          counts.masters++;
        }

        // 14. Vendors
        const vendorList = Array.isArray(snapshot.vendors) ? snapshot.vendors : [];
        counts.vendors = 0;
        for (const r of vendorList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            code: clampStr(r.code, 16, 'VND'),
            name: clampStr(r.name, 120, 'Vendor'),
            marketOrCity: clampStr(r.marketOrCity, 80),
            gstin: clampStr(r.gstin, 30),
            contactName: clampStr(r.contactName, 100),
            phone: clampStr(r.phone, 30),
            portalGmail: normalizeGmail(String(r.portalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            status: clampStr(r.status, 20, 'Active'),
            notes: clampStr(r.notes, 400),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(vendors)
            .values(row)
            .onConflictDoUpdate({ target: vendors.id, set: row });
          counts.vendors++;
        }

        // 15. Purchases
        const purchaseList = Array.isArray(snapshot.purchases) ? snapshot.purchases : [];
        counts.purchases = 0;
        for (const r of purchaseList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            entryNumber: clampStr(r.entryNumber, 30, 'PUR-1001'),
            purchaseDate: clampStr(r.purchaseDate, 20, new Date().toISOString().slice(0, 10)),
            godown: r.godown === 'G2' ? 'G2' : 'G1',
            vendorId: clampStr(r.vendorId, 128),
            vendorName: clampStr(r.vendorName, 120),
            vendorCode: clampStr(r.vendorCode, 16),
            vendorPortalGmail: normalizeGmail(String(r.vendorPortalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            chalanNumber: clampStr(r.chalanNumber, 60),
            invoiceNumber: clampStr(r.invoiceNumber, 60),
            items: Array.isArray(r.items) ? r.items : [],
            totalQuantity: toNum(r.totalQuantity, 0),
            totalAmount: toNum(r.totalAmount, 0),
            status: clampStr(r.status, 20, 'Draft'),
            goodsReceivedBy: clampStr(r.goodsReceivedBy, 120),
            finalisedAt: clampStr(r.finalisedAt, 40),
            finalisedBy: clampStr(r.finalisedBy, 120),
            remarks: clampStr(r.remarks, 600),
            attachments: Array.isArray(r.attachments) ? r.attachments : [],
            purchaseOrderId: clampStr(r.purchaseOrderId, 128),
            purchaseOrderNumber: clampStr(r.purchaseOrderNumber, 40),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(purchases)
            .values(row)
            .onConflictDoUpdate({ target: purchases.id, set: row });
          counts.purchases++;
        }

        // 16. Purchase Orders
        const poList = Array.isArray(snapshot.purchaseOrders) ? snapshot.purchaseOrders : [];
        counts.purchaseOrders = 0;
        for (const r of poList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            poNumber: clampStr(r.poNumber, 30, 'PO-1001'),
            poDate: clampStr(r.poDate, 20, new Date().toISOString().slice(0, 10)),
            expectedDeliveryDate: clampStr(r.expectedDeliveryDate, 20),
            godown: r.godown === 'G2' ? 'G2' : 'G1',
            vendorId: clampStr(r.vendorId, 128),
            vendorName: clampStr(r.vendorName, 120),
            vendorCode: clampStr(r.vendorCode, 16),
            vendorPortalGmail: normalizeGmail(String(r.vendorPortalGmail || '')),
            portalEnabled: Boolean(r.portalEnabled),
            salesOrderId: clampStr(r.salesOrderId, 128),
            salesOrderNumber: clampStr(r.salesOrderNumber, 60),
            salesOrderPartyName: clampStr(r.salesOrderPartyName, 120),
            items: Array.isArray(r.items) ? r.items : [],
            totalQuantity: toNum(r.totalQuantity, 0),
            totalAmount: toNum(r.totalAmount, 0),
            status: clampStr(r.status, 30, 'Issued'),
            paymentTerms: clampStr(r.paymentTerms, 80),
            remarks: clampStr(r.remarks, 600),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(purchaseOrders)
            .values(row)
            .onConflictDoUpdate({ target: purchaseOrders.id, set: row });
          counts.purchaseOrders++;
        }

        // 17. Manufacturing Units
        const muList = Array.isArray(snapshot.manufacturingUnits)
          ? snapshot.manufacturingUnits
          : [];
        counts.manufacturingUnits = 0;
        for (const r of muList) {
          const id = clampStr(r.id, 20);
          if (!id) continue;
          const row = {
            id,
            unitKey: clampStr(r.unitKey, 20, 'Unit 1'),
            unitCode: clampStr(r.unitCode, 16, 'U1'),
            plantName: clampStr(r.plantName, 80, 'Unit 1'),
            supervisorName: clampStr(r.supervisorName, 120),
            location: clampStr(r.location, 120),
            notes: clampStr(r.notes, 300),
            updatedByUid: clampStr(r.updatedByUid, 128, caller.uid),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(manufacturingUnits)
            .values(row)
            .onConflictDoUpdate({ target: manufacturingUnits.id, set: row });
          counts.manufacturingUnits++;
        }

        // 18. Looms
        const loomList = Array.isArray(snapshot.looms) ? snapshot.looms : [];
        counts.looms = 0;
        for (const r of loomList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            unit: clampStr(r.unit, 20, 'Unit 1'),
            loomNumber: clampStr(r.loomNumber, 40, 'L-1'),
            loomType: clampStr(r.loomType, 60, 'Power Loom'),
            loomSize: clampStr(r.loomSize, 40),
            runningQuality: clampStr(r.runningQuality, 140),
            runningQualityShade: clampStr(r.runningQualityShade, 80),
            beamNumber: clampStr(r.beamNumber, 60),
            warpWeftSpec: clampStr(r.warpWeftSpec, 140),
            runningSince: clampStr(r.runningSince, 20),
            shiftName: clampStr(r.shiftName, 60),
            shiftTiming: clampStr(r.shiftTiming, 60),
            operatorName: clampStr(r.operatorName, 120),
            dayShiftOperator: clampStr(r.dayShiftOperator, 120),
            dayShiftTiming: clampStr(r.dayShiftTiming, 60),
            nightShiftOperator: clampStr(r.nightShiftOperator, 120),
            nightShiftTiming: clampStr(r.nightShiftTiming, 60),
            supervisorName: clampStr(r.supervisorName, 120),
            status: clampStr(r.status, 30, 'Running'),
            qualityHistory: Array.isArray(r.qualityHistory) ? r.qualityHistory : [],
            remarks: clampStr(r.remarks, 600),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(looms)
            .values(row)
            .onConflictDoUpdate({ target: looms.id, set: row });
          counts.looms++;
        }

        // 19. Loom Production Logs
        const lplList = Array.isArray(snapshot.loomProductionLogs)
          ? snapshot.loomProductionLogs
          : [];
        counts.loomProductionLogs = 0;
        for (const r of lplList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            logDate: clampStr(r.logDate, 20, new Date().toISOString().slice(0, 10)),
            shift: r.shift === 'Night Shift' ? 'Night Shift' : 'Day Shift',
            unit: clampStr(r.unit, 20, 'Unit 1'),
            loomId: clampStr(r.loomId, 128),
            loomNumber: clampStr(r.loomNumber, 40),
            runningQuality: clampStr(r.runningQuality, 140),
            beamNumber: clampStr(r.beamNumber, 60),
            operatorName: clampStr(r.operatorName, 120),
            supervisorName: clampStr(r.supervisorName, 120),
            producedQty: toNum(r.producedQty, 0),
            outputUnit: clampStr(r.outputUnit, 20, 'Mtr'),
            efficiencyNote: clampStr(r.efficiencyNote, 120),
            downtimeRemarks: clampStr(r.downtimeRemarks, 400),
            recordedByName: clampStr(r.recordedByName, 120),
            recordedByEmail: normalizeGmail(String(r.recordedByEmail || '')),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(loomProductionLogs)
            .values(row)
            .onConflictDoUpdate({ target: loomProductionLogs.id, set: row });
          counts.loomProductionLogs++;
        }

        // 20. Warp Beams
        const beamList = Array.isArray(snapshot.warpBeams) ? snapshot.warpBeams : [];
        counts.warpBeams = 0;
        for (const r of beamList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            beamNumber: clampStr(r.beamNumber, 30, 'BM-1001'),
            warpNumber: clampStr(r.warpNumber, 60),
            quality: clampStr(r.quality, 140, 'Quality'),
            beamDate: clampStr(r.beamDate, 20, new Date().toISOString().slice(0, 10)),
            millUnit: clampStr(r.millUnit, 20, 'Unit 1'),
            status: clampStr(r.status, 30, 'In Stock'),
            quantityPairs: toNum(r.quantityPairs, 1),
            length: toNum(r.length, 0),
            lengthUnit: r.lengthUnit === 'Yds' ? 'Yds' : 'Mtr',
            grossWeight: toNum(r.grossWeight, 0),
            beamPipeWeight: toNum(r.beamPipeWeight, 0),
            netWeight: toNum(r.netWeight, 0),
            reedSpace: clampStr(r.reedSpace, 60),
            noOfThreads: toNum(r.noOfThreads, 0),
            yarnCount: clampStr(r.yarnCount, 80),
            warperName: clampStr(r.warperName, 120),
            loomId: clampStr(r.loomId, 128),
            loomNumber: clampStr(r.loomNumber, 40),
            runningQuality: clampStr(r.runningQuality, 140),
            issuedToLoomDate: clampStr(r.issuedToLoomDate, 20),
            remarks: clampStr(r.remarks, 600),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(warpBeams)
            .values(row)
            .onConflictDoUpdate({ target: warpBeams.id, set: row });
          counts.warpBeams++;
        }

        // 21. Duty Assignments
        const dutyList = Array.isArray(snapshot.dutyAssignments) ? snapshot.dutyAssignments : [];
        counts.dutyAssignments = 0;
        for (const r of dutyList) {
          const id = clampStr(r.id, 128);
          if (!id) continue;
          const row = {
            id,
            dutyNumber: clampStr(r.dutyNumber, 30, 'DTY-1001'),
            title: clampStr(r.title, 160, 'Duty'),
            dutyCategory: clampStr(r.dutyCategory, 60, 'General Mill Duty'),
            dutyDate: clampStr(r.dutyDate, 20, new Date().toISOString().slice(0, 10)),
            dueDate: clampStr(r.dueDate, 20),
            shift: clampStr(r.shift, 30, 'General / Full Day'),
            priority: clampStr(r.priority, 20, 'Normal'),
            status: clampStr(r.status, 30, 'Assigned'),
            locationOrUnit: clampStr(r.locationOrUnit, 100),
            linkedModule: clampStr(r.linkedModule, 40, 'None'),
            linkedRefId: clampStr(r.linkedRefId, 128),
            linkedRefNumber: clampStr(r.linkedRefNumber, 80),
            taggedAssignees: Array.isArray(r.taggedAssignees) ? r.taggedAssignees : [],
            taggedRoleTags: Array.isArray(r.taggedRoleTags) ? r.taggedRoleTags.map(String) : [],
            taggedEmails: Array.isArray(r.taggedEmails) ? r.taggedEmails.map(String) : [],
            instructions: clampStr(r.instructions, 1200),
            completionNotes: clampStr(r.completionNotes, 600),
            assignedByName: clampStr(r.assignedByName, 120),
            assignedByEmail: normalizeGmail(String(r.assignedByEmail || '')),
            assignedByRole: clampStr(r.assignedByRole, 30, 'admin'),
            completedAt: clampStr(r.completedAt, 40),
            completedBy: clampStr(r.completedBy, 120),
            ownerUid: clampStr(r.ownerUid, 128, caller.uid),
            createdAt: toDateOrNow(r.createdAt),
            updatedAt: toDateOrNow(r.updatedAt),
          };
          await tx
            .insert(dutyAssignments)
            .values(row)
            .onConflictDoUpdate({ target: dutyAssignments.id, set: row });
          counts.dutyAssignments++;
        }

        // 22. Audit Logs
        const auditList = Array.isArray(snapshot.auditLogs) ? snapshot.auditLogs : [];
        counts.auditLogs = 0;
        for (const r of auditList) {
          const id = clampStr(r.id, 128);
          const seqNumber = toInt(r.seqNumber, 0);
          if (!id || seqNumber < 1) continue;
          const row = {
            id,
            auditNumber: clampStr(r.auditNumber, 32, formatAuditNumber(seqNumber)),
            seqNumber,
            module: clampStr(r.module, 60, 'Audit & Compliance'),
            action: clampStr(r.action, 40, 'UPDATE'),
            severity: clampStr(r.severity, 20, 'info'),
            entityType: clampStr(r.entityType, 60, 'Record'),
            entityId: clampStr(r.entityId, 128),
            entityRef: clampStr(r.entityRef, 120),
            summary: clampStr(r.summary, 320, 'Imported audit record'),
            reason: clampStr(r.reason, 400),
            changes: Array.isArray(r.changes) ? r.changes : [],
            actorUid: clampStr(r.actorUid, 128),
            actorName: clampStr(r.actorName, 120, 'Unknown'),
            actorEmail: normalizeGmail(String(r.actorEmail || '')),
            actorRole: clampStr(r.actorRole, 30, 'client'),
            prevHash: clampStr(r.prevHash, 64, GENESIS_AUDIT_HASH),
            entryHash: clampStr(r.entryHash, 64),
            createdAtIso: clampStr(r.createdAtIso, 40, new Date().toISOString()),
            createdAt: toDateOrNow(r.createdAt),
          };
          await tx.insert(auditLogs).values(row).onConflictDoNothing();
          counts.auditLogs++;
        }

        // Recompute pricelist portal arrays after importing parties & agents
        await recomputePricelistPortalArraysTx(tx);
      });

      const totalImported = Object.values(counts).reduce((a, b) => a + b, 0);
      return res.json({ imported: true, totalImported, counts });
    } catch (err) {
      return handleDbError(res, err, 'Failed to import Firestore data into PostgreSQL.');
    }
  }
);

// =========================================================================
// My Day Planner & Smart Task Lists Routes (Personal + Shared Team)
// =========================================================================

const VALID_TASK_BUCKETS: readonly TaskBucket[] = ['today', 'tomorrow', 'upcoming', 'someday'];

function isPersonalOwner(
  record: { ownerUid: string; ownerEmail: string },
  caller: CallerIdentity
): boolean {
  const callerEmail = normalizeGmail(caller.email);
  return (
    record.ownerUid === caller.uid ||
    (Boolean(record.ownerEmail) && normalizeGmail(record.ownerEmail) === callerEmail)
  );
}

function assertCanAccessTaskList(
  list: typeof taskLists.$inferSelect,
  caller: CallerIdentity
) {
  if (list.scope === 'shared') {
    assertStaff(caller);
    return;
  }
  if (!isPersonalOwner(list, caller)) {
    throw new HttpError(403, 'You do not have access to this personal task list.');
  }
}

function assertCanAccessTask(
  task: typeof tasks.$inferSelect,
  caller: CallerIdentity
) {
  if (task.scope === 'shared') {
    assertStaff(caller);
    return;
  }
  if (!isPersonalOwner(task, caller)) {
    throw new HttpError(403, 'You do not have access to this personal task.');
  }
}

function sanitizeTaskListColor(raw: unknown, fallback: TaskListColor = 'amber'): TaskListColor {
  const clean = clampStr(raw, 20, fallback) as TaskListColor;
  return (TASK_LIST_COLORS as readonly string[]).includes(clean) ? clean : fallback;
}

function sanitizeTaskPriority(raw: unknown, fallback: TaskPriority = 'normal'): TaskPriority {
  const clean = clampStr(raw, 20, fallback) as TaskPriority;
  return (TASK_PRIORITIES as readonly string[]).includes(clean) ? clean : fallback;
}

function sanitizeTaskRecurrence(raw: unknown, fallback: TaskRecurrence = 'none'): TaskRecurrence {
  const clean = clampStr(raw, 20, fallback) as TaskRecurrence;
  return (TASK_RECURRENCES as readonly string[]).includes(clean) ? clean : fallback;
}

function sanitizeTaskDate(raw: unknown): string {
  const clean = clampStr(raw, 16);
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : '';
}

function sanitizeTaskTime(raw: unknown): string {
  const clean = clampStr(raw, 10);
  return /^\d{2}:\d{2}$/.test(clean) ? clean : '';
}

function deriveTaskBucket(dueDate: string, requestedBucket?: unknown): TaskBucket {
  if (dueDate) {
    const todayIso = getLocalIsoDate();
    if (dueDate <= todayIso) return 'today';
    if (dueDate === addDaysIso(todayIso, 1)) return 'tomorrow';
    return 'upcoming';
  }
  const clean = clampStr(requestedBucket, 20) as TaskBucket;
  return (VALID_TASK_BUCKETS as readonly string[]).includes(clean) ? clean : 'someday';
}

function sanitizeSubtasks(raw: unknown): TaskSubtask[] {
  if (!Array.isArray(raw)) return [];
  const result: TaskSubtask[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = clampStr(rec.title, 160);
    if (!title) continue;
    const id = clampStr(rec.id, 64) || makeSafeId('sub');
    result.push({
      id,
      title,
      done: Boolean(rec.done),
    });
  }
  return result;
}

async function resolveAndAuthorizeLinkedEntity(
  caller: CallerIdentity,
  rawType: unknown,
  rawId: unknown,
  rawLabel: unknown
): Promise<{
  linkedEntityType: TaskLinkedEntityType;
  linkedEntityId: string;
  linkedEntityLabel: string;
}> {
  const cleanType = clampStr(rawType, 24) as TaskLinkedEntityType;
  const cleanId = clampStr(rawId, 128);
  if (!cleanType || !cleanId) {
    return { linkedEntityType: '', linkedEntityId: '', linkedEntityLabel: '' };
  }

  const callerEmail = normalizeGmail(caller.email);
  const fallbackLabel = clampStr(rawLabel, 140);

  if (cleanType === 'party') {
    const rows = await db.select().from(parties).where(eq(parties.id, cleanId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Linked party not found.');
    const party = rows[0];
    if (!caller.isStaff) {
      const canAccess =
        (Boolean(caller.partyId) && party.id === caller.partyId) ||
        (party.portalEnabled && normalizeGmail(party.portalGmail) === callerEmail) ||
        (party.agentPortalEnabled && normalizeGmail(party.agentPortalGmail) === callerEmail);
      if (!canAccess) throw new HttpError(403, 'You cannot link a party outside your portal.');
    }
    return {
      linkedEntityType: 'party',
      linkedEntityId: party.id,
      linkedEntityLabel: fallbackLabel || formatPartyDisplayName(party.name, party.cityCode),
    };
  }

  if (cleanType === 'order') {
    const rows = await db.select().from(orders).where(eq(orders.id, cleanId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Linked sales order not found.');
    const order = rows[0];
    if (!caller.isStaff) {
      const canAccess =
        (Boolean(caller.partyId) && order.partyId === caller.partyId) ||
        (order.portalEnabled && normalizeGmail(order.partyPortalGmail) === callerEmail) ||
        (order.agentPortalEnabled && normalizeGmail(order.agentPortalGmail) === callerEmail);
      if (!canAccess) throw new HttpError(403, 'You cannot link an order outside your portal.');
    }
    return {
      linkedEntityType: 'order',
      linkedEntityId: order.id,
      linkedEntityLabel: fallbackLabel || `${order.globalOrderNumber} · ${order.partyName}`,
    };
  }

  if (cleanType === 'packing_slip') {
    const rows = await db
      .select()
      .from(packingSlips)
      .where(eq(packingSlips.id, cleanId))
      .limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Linked packing slip not found.');
    const slip = rows[0];
    if (!caller.isStaff) {
      const canAccess =
        (Boolean(caller.partyId) && slip.partyId === caller.partyId) ||
        (slip.portalEnabled && normalizeGmail(slip.partyPortalGmail) === callerEmail) ||
        (slip.agentPortalEnabled && normalizeGmail(slip.agentPortalGmail) === callerEmail);
      if (!canAccess) {
        throw new HttpError(403, 'You cannot link a packing slip outside your portal.');
      }
    }
    return {
      linkedEntityType: 'packing_slip',
      linkedEntityId: slip.id,
      linkedEntityLabel: fallbackLabel || `${slip.serialNumber} · ${slip.partyName}`,
    };
  }

  if (cleanType === 'purchase_order') {
    const rows = await db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.id, cleanId))
      .limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Linked purchase order not found.');
    const po = rows[0];
    if (!caller.isStaff) {
      const canAccess =
        po.portalEnabled && normalizeGmail(po.vendorPortalGmail) === callerEmail;
      if (!canAccess) {
        throw new HttpError(403, 'You cannot link a purchase order outside your portal.');
      }
    }
    return {
      linkedEntityType: 'purchase_order',
      linkedEntityId: po.id,
      linkedEntityLabel: fallbackLabel || `${po.poNumber} · ${po.vendorName}`,
    };
  }

  if (cleanType === 'purchase') {
    const rows = await db
      .select()
      .from(purchases)
      .where(eq(purchases.id, cleanId))
      .limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Linked purchase chalan not found.');
    const entry = rows[0];
    if (!caller.isStaff) {
      const canAccess =
        entry.portalEnabled && normalizeGmail(entry.vendorPortalGmail) === callerEmail;
      if (!canAccess) {
        throw new HttpError(403, 'You cannot link a purchase entry outside your portal.');
      }
    }
    return {
      linkedEntityType: 'purchase',
      linkedEntityId: entry.id,
      linkedEntityLabel:
        fallbackLabel ||
        `${entry.entryNumber}${entry.chalanNumber ? ` / CH ${entry.chalanNumber}` : ''} · ${entry.vendorName}`,
    };
  }

  if (cleanType === 'pricelist') {
    const rows = await db
      .select()
      .from(pricelists)
      .where(eq(pricelists.id, cleanId))
      .limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Linked pricelist not found.');
    const pl = rows[0];
    if (!caller.isStaff) {
      const partyGmails = Array.isArray(pl.partyPortalGmails)
        ? pl.partyPortalGmails.map(normalizeGmail)
        : [];
      const agentGmails = Array.isArray(pl.agentPortalGmails)
        ? pl.agentPortalGmails.map(normalizeGmail)
        : [];
      const canAccess =
        partyGmails.includes(callerEmail) || agentGmails.includes(callerEmail);
      if (!canAccess) {
        throw new HttpError(403, 'You cannot link a pricelist outside your portal.');
      }
    }
    return {
      linkedEntityType: 'pricelist',
      linkedEntityId: pl.id,
      linkedEntityLabel: fallbackLabel || `${pl.pricelistNumber} · ${pl.name}`,
    };
  }

  throw new HttpError(400, 'Invalid linked record type.');
}

async function ensureStarterTaskLists(caller: CallerIdentity) {
  const cleanEmail = normalizeGmail(caller.email);
  const now = new Date();

  // Ensure the caller has at least one personal list
  const existingPersonal = await db
    .select({ id: taskLists.id })
    .from(taskLists)
    .where(
      and(
        eq(taskLists.scope, 'personal'),
        or(eq(taskLists.ownerUid, caller.uid), eq(taskLists.ownerEmail, cleanEmail))
      )
    )
    .limit(1);

  if (existingPersonal.length === 0) {
    const personalId = `tl_personal_${emailToStaffDocId(cleanEmail || caller.uid)}`;
    await db
      .insert(taskLists)
      .values({
        id: personalId,
        name: 'Personal',
        scope: 'personal',
        color: 'amber',
        sortOrder: 0,
        isDefault: true,
        ownerUid: caller.uid,
        ownerEmail: cleanEmail,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }

  // Seed starter shared team lists once for the workspace when a staff member visits
  if (caller.isStaff) {
    const seedMarker = await db
      .select({ id: counters.id })
      .from(counters)
      .where(eq(counters.id, 'shared_task_lists_seeded'))
      .limit(1);

    if (seedMarker.length === 0) {
      const existingShared = await db
        .select({ id: taskLists.id })
        .from(taskLists)
        .where(eq(taskLists.scope, 'shared'))
        .limit(1);

      if (existingShared.length === 0) {
        const starterShared = [
          { id: 'tl_shared_dispatch', name: 'Dispatch Follow-ups', color: 'amber', sortOrder: 10 },
          { id: 'tl_shared_billing', name: 'Billing & Payments', color: 'emerald', sortOrder: 20 },
          { id: 'tl_shared_mill', name: 'Mill & Yarn Check', color: 'indigo', sortOrder: 30 },
        ];
        for (const s of starterShared) {
          await db
            .insert(taskLists)
            .values({
              id: s.id,
              name: s.name,
              scope: 'shared',
              color: s.color,
              sortOrder: s.sortOrder,
              isDefault: false,
              ownerUid: caller.uid,
              ownerEmail: cleanEmail,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing();
        }
      }

      await db
        .insert(counters)
        .values({
          id: 'shared_task_lists_seeded',
          nextSeq: 1,
          prefix: 'TL',
          lastHash: '',
          updatedAt: now,
        })
        .onConflictDoNothing();
    }
  }
}

router.post('/task-lists', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = req.body as Record<string, unknown>;
    const name = clampStr(body.name, 60);
    if (!name) throw new HttpError(400, 'List name is required.');

    const scope: TaskListScope = body.scope === 'shared' ? 'shared' : 'personal';
    if (scope === 'shared') {
      assertStaff(caller);
    }
    const color = sanitizeTaskListColor(body.color, 'amber');
    const cleanEmail = normalizeGmail(caller.email);
    const now = new Date();

    const [created] = await db
      .insert(taskLists)
      .values({
        id: makeSafeId('tl'),
        name,
        scope,
        color,
        sortOrder: toInt(body.sortOrder, scope === 'shared' ? 50 : 20),
        isDefault: false,
        ownerUid: caller.uid,
        ownerEmail: cleanEmail,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create task list.');
  }
});

router.put('/task-lists/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const listId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;

    const rows = await db.select().from(taskLists).where(eq(taskLists.id, listId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Task list not found.');
    const existing = rows[0];
    assertCanAccessTaskList(existing, caller);

    const patch: Partial<typeof taskLists.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (body.name !== undefined) {
      const nextName = clampStr(body.name, 60);
      if (!nextName) throw new HttpError(400, 'List name cannot be empty.');
      patch.name = nextName;
    }
    if (body.color !== undefined) {
      patch.color = sanitizeTaskListColor(body.color, existing.color as TaskListColor);
    }
    if (body.sortOrder !== undefined) {
      patch.sortOrder = toInt(body.sortOrder, existing.sortOrder);
    }

    const [updated] = await db
      .update(taskLists)
      .set(patch)
      .where(eq(taskLists.id, listId))
      .returning();

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update task list.');
  }
});

router.delete('/task-lists/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const listId = clampStr(req.params.id, 128);
    const cleanEmail = normalizeGmail(caller.email);

    const rows = await db.select().from(taskLists).where(eq(taskLists.id, listId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Task list not found.');
    const existing = rows[0];
    assertCanAccessTaskList(existing, caller);

    const result = await db.transaction(async (tx) => {
      let fallbackListId = '';
      let fallbackScope: TaskListScope = existing.scope as TaskListScope;

      if (existing.scope === 'personal') {
        const otherPersonal = await tx
          .select()
          .from(taskLists)
          .where(
            and(
              eq(taskLists.scope, 'personal'),
              ne(taskLists.id, listId),
              or(eq(taskLists.ownerUid, caller.uid), eq(taskLists.ownerEmail, cleanEmail))
            )
          )
          .orderBy(desc(taskLists.isDefault), asc(taskLists.sortOrder))
          .limit(1);

        if (otherPersonal.length === 0) {
          throw new HttpError(400, 'You must keep at least one personal list.');
        }
        fallbackListId = otherPersonal[0].id;
        fallbackScope = 'personal';
      } else {
        const otherShared = await tx
          .select()
          .from(taskLists)
          .where(and(eq(taskLists.scope, 'shared'), ne(taskLists.id, listId)))
          .orderBy(asc(taskLists.sortOrder))
          .limit(1);

        if (otherShared.length > 0) {
          fallbackListId = otherShared[0].id;
          fallbackScope = 'shared';
        }
      }

      let reassignedCount = 0;
      if (fallbackListId) {
        const moved = await tx
          .update(tasks)
          .set({ listId: fallbackListId, scope: fallbackScope, updatedAt: new Date() })
          .where(eq(tasks.listId, listId))
          .returning({ id: tasks.id });
        reassignedCount = moved.length;
      } else {
        await tx.delete(tasks).where(eq(tasks.listId, listId));
      }

      await tx.delete(taskLists).where(eq(taskLists.id, listId));
      return { deleted: true, reassignedCount };
    });

    return res.json(result);
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete task list.');
  }
});

router.post('/tasks', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = req.body as Record<string, unknown>;
    const title = clampStr(body.title, 200);
    if (!title) throw new HttpError(400, 'Task title is required.');

    await ensureStarterTaskLists(caller);

    const cleanEmail = normalizeGmail(caller.email);
    let targetListId = clampStr(body.listId, 128);
    let targetList: typeof taskLists.$inferSelect | undefined;

    if (targetListId) {
      const listRows = await db
        .select()
        .from(taskLists)
        .where(eq(taskLists.id, targetListId))
        .limit(1);
      if (listRows.length === 0) throw new HttpError(404, 'Selected task list not found.');
      targetList = listRows[0];
      assertCanAccessTaskList(targetList, caller);
    } else {
      const defaultPersonal = await db
        .select()
        .from(taskLists)
        .where(
          and(
            eq(taskLists.scope, 'personal'),
            or(eq(taskLists.ownerUid, caller.uid), eq(taskLists.ownerEmail, cleanEmail))
          )
        )
        .orderBy(desc(taskLists.isDefault), asc(taskLists.sortOrder))
        .limit(1);
      if (defaultPersonal.length === 0) {
        throw new HttpError(400, 'No task list available.');
      }
      targetList = defaultPersonal[0];
      targetListId = targetList.id;
    }

    const scope: TaskListScope = targetList.scope === 'shared' ? 'shared' : 'personal';
    const dueDate = sanitizeTaskDate(body.dueDate);
    const dueTime = sanitizeTaskTime(body.dueTime);
    const bucket = deriveTaskBucket(dueDate, body.bucket);
    const priority = sanitizeTaskPriority(body.priority, 'normal');
    const recurrence = sanitizeTaskRecurrence(body.recurrence, 'none');
    const subtasks = sanitizeSubtasks(body.subtasks);
    const linked = await resolveAndAuthorizeLinkedEntity(
      caller,
      body.linkedEntityType,
      body.linkedEntityId,
      body.linkedEntityLabel
    );

    const assigneeEmail =
      scope === 'shared' ? normalizeGmail(clampStr(body.assigneeEmail, 120)) : '';
    const assigneeName = scope === 'shared' && assigneeEmail ? clampStr(body.assigneeName, 120) : '';
    const assigneeUid = scope === 'shared' && assigneeEmail ? clampStr(body.assigneeUid, 128) : '';

    const now = new Date();
    const [created] = await db
      .insert(tasks)
      .values({
        id: makeSafeId('tsk'),
        listId: targetListId,
        scope,
        title,
        notes: clampStr(body.notes, 2000),
        status: 'open',
        priority,
        dueDate,
        dueTime,
        bucket,
        recurrence,
        subtasks,
        assigneeUid,
        assigneeName,
        assigneeEmail,
        linkedEntityType: linked.linkedEntityType,
        linkedEntityId: linked.linkedEntityId,
        linkedEntityLabel: linked.linkedEntityLabel,
        ownerUid: caller.uid,
        ownerEmail: cleanEmail,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const taskText = `${created.title || ''} ${created.notes || ''}`.trim();
    const taskMentions = extractMentionsFromText(taskText);
    if (created.assigneeEmail || (caller.isStaff && taskMentions.length > 0)) {
      void dispatchUserNotifications({
        sourceType: 'task',
        sourceId: created.id,
        sourceRef: created.linkedEntityLabel || created.title.slice(0, 48),
        actorUid: caller.uid,
        actorName: caller.displayName,
        actorEmail: caller.email,
        actorRole: caller.role,
        text: taskText,
        explicitMentions: caller.isStaff ? taskMentions : [],
        assignmentRecipientEmails: created.assigneeEmail ? [created.assigneeEmail] : [],
        staffOnly: true,
        mentionTitle: `${caller.displayName} tagged you in Task "${created.title.slice(0, 60)}"`,
        assignmentTitle: `${caller.displayName} assigned you Task "${created.title.slice(0, 60)}"`,
        excerpt: created.notes || created.title,
      });
    }

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create task.');
  }
});

router.put('/tasks/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const taskId = clampStr(req.params.id, 128);
    const body = req.body as Record<string, unknown>;

    const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Task not found.');
    const existing = rows[0];
    assertCanAccessTask(existing, caller);

    const patch: Partial<typeof tasks.$inferInsert> = {
      updatedAt: new Date(),
    };

    let nextScope: TaskListScope = existing.scope === 'shared' ? 'shared' : 'personal';
    if (body.listId !== undefined) {
      const nextListId = clampStr(body.listId, 128);
      if (nextListId && nextListId !== existing.listId) {
        const listRows = await db
          .select()
          .from(taskLists)
          .where(eq(taskLists.id, nextListId))
          .limit(1);
        if (listRows.length === 0) throw new HttpError(404, 'Target task list not found.');
        assertCanAccessTaskList(listRows[0], caller);
        patch.listId = listRows[0].id;
        nextScope = listRows[0].scope === 'shared' ? 'shared' : 'personal';
        patch.scope = nextScope;
        if (nextScope === 'personal') {
          patch.assigneeUid = '';
          patch.assigneeName = '';
          patch.assigneeEmail = '';
        }
      }
    }

    if (body.title !== undefined) {
      const nextTitle = clampStr(body.title, 200);
      if (!nextTitle) throw new HttpError(400, 'Task title cannot be empty.');
      patch.title = nextTitle;
    }
    if (body.notes !== undefined) {
      patch.notes = clampStr(body.notes, 2000);
    }
    if (body.priority !== undefined) {
      patch.priority = sanitizeTaskPriority(body.priority, existing.priority as TaskPriority);
    }
    if (body.recurrence !== undefined) {
      patch.recurrence = sanitizeTaskRecurrence(
        body.recurrence,
        existing.recurrence as TaskRecurrence
      );
    }
    if (body.dueDate !== undefined || body.bucket !== undefined) {
      const nextDueDate =
        body.dueDate !== undefined ? sanitizeTaskDate(body.dueDate) : existing.dueDate;
      patch.dueDate = nextDueDate;
      patch.bucket = deriveTaskBucket(
        nextDueDate,
        body.bucket !== undefined ? body.bucket : existing.bucket
      );
    }
    if (body.dueTime !== undefined) {
      patch.dueTime = sanitizeTaskTime(body.dueTime);
    }
    if (body.subtasks !== undefined) {
      patch.subtasks = sanitizeSubtasks(body.subtasks);
    }
    if (
      body.assigneeEmail !== undefined ||
      body.assigneeName !== undefined ||
      body.assigneeUid !== undefined
    ) {
      if (nextScope === 'shared') {
        const email = normalizeGmail(clampStr(body.assigneeEmail, 120));
        patch.assigneeEmail = email;
        patch.assigneeName = email ? clampStr(body.assigneeName, 120) : '';
        patch.assigneeUid = email ? clampStr(body.assigneeUid, 128) : '';
      } else {
        patch.assigneeEmail = '';
        patch.assigneeName = '';
        patch.assigneeUid = '';
      }
    }
    if (
      body.linkedEntityType !== undefined ||
      body.linkedEntityId !== undefined ||
      body.linkedEntityLabel !== undefined
    ) {
      const linked = await resolveAndAuthorizeLinkedEntity(
        caller,
        body.linkedEntityType,
        body.linkedEntityId,
        body.linkedEntityLabel
      );
      patch.linkedEntityType = linked.linkedEntityType;
      patch.linkedEntityId = linked.linkedEntityId;
      patch.linkedEntityLabel = linked.linkedEntityLabel;
    }
    if (body.status !== undefined) {
      const nextStatus = body.status === 'completed' ? 'completed' : 'open';
      patch.status = nextStatus;
      patch.completedAt = nextStatus === 'completed' ? existing.completedAt || new Date() : null;
    }

    const [updated] = await db
      .update(tasks)
      .set(patch)
      .where(eq(tasks.id, taskId))
      .returning();

    const prevTaskText = `${existing.title || ''} ${existing.notes || ''}`.trim();
    const nextTaskText = `${updated.title || ''} ${updated.notes || ''}`.trim();
    const newAssignee =
      updated.assigneeEmail && updated.assigneeEmail !== existing.assigneeEmail
        ? [updated.assigneeEmail]
        : [];
    const nextTaskMentions = caller.isStaff ? extractMentionsFromText(nextTaskText) : [];

    if (newAssignee.length > 0 || nextTaskMentions.length > 0) {
      void dispatchUserNotifications({
        sourceType: 'task',
        sourceId: updated.id,
        sourceRef: updated.linkedEntityLabel || updated.title.slice(0, 48),
        actorUid: caller.uid,
        actorName: caller.displayName,
        actorEmail: caller.email,
        actorRole: caller.role,
        text: nextTaskText,
        explicitMentions: nextTaskMentions,
        previousMentions: extractMentionsFromText(prevTaskText),
        assignmentRecipientEmails: newAssignee,
        staffOnly: true,
        mentionTitle: `${caller.displayName} tagged you in Task "${updated.title.slice(0, 60)}"`,
        assignmentTitle: `${caller.displayName} assigned you Task "${updated.title.slice(0, 60)}"`,
        excerpt: updated.notes || updated.title,
      });
    }

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update task.');
  }
});

async function completeTaskWithRecurrenceTx(
  tx: TxClient,
  existing: typeof tasks.$inferSelect
): Promise<{
  task: typeof tasks.$inferSelect;
  nextRecurringTask: typeof tasks.$inferSelect | null;
}> {
  const now = new Date();
  const [completedTask] = await tx
    .update(tasks)
    .set({
      status: 'completed',
      completedAt: now,
      updatedAt: now,
    })
    .where(eq(tasks.id, existing.id))
    .returning();

  let nextRecurringTask: typeof tasks.$inferSelect | null = null;
  const recurrence = sanitizeTaskRecurrence(existing.recurrence, 'none');
  if (recurrence !== 'none') {
    const todayIso = getLocalIsoDate();
    const nextDueDate = computeNextRecurringDate(existing.dueDate, recurrence, todayIso);
    const nextBucket = deriveTaskBucket(nextDueDate, 'upcoming');
    const resetSubtasks = (Array.isArray(existing.subtasks) ? existing.subtasks : []).map((s) => ({
      id: makeSafeId('sub'),
      title: String(s.title || ''),
      done: false,
    }));

    const [spawned] = await tx
      .insert(tasks)
      .values({
        id: makeSafeId('tsk'),
        listId: existing.listId,
        scope: existing.scope,
        title: existing.title,
        notes: existing.notes,
        status: 'open',
        priority: existing.priority,
        dueDate: nextDueDate,
        dueTime: existing.dueTime,
        bucket: nextBucket,
        recurrence,
        subtasks: resetSubtasks,
        assigneeUid: existing.assigneeUid,
        assigneeName: existing.assigneeName,
        assigneeEmail: existing.assigneeEmail,
        linkedEntityType: existing.linkedEntityType,
        linkedEntityId: existing.linkedEntityId,
        linkedEntityLabel: existing.linkedEntityLabel,
        ownerUid: existing.ownerUid,
        ownerEmail: existing.ownerEmail,
        completedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    nextRecurringTask = spawned;
  }

  return { task: completedTask, nextRecurringTask };
}

router.patch('/tasks/:id/toggle', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const taskId = clampStr(req.params.id, 128);

    const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Task not found.');
    const existing = rows[0];
    assertCanAccessTask(existing, caller);

    const result = await db.transaction(async (tx) => {
      if (existing.status === 'completed') {
        const [reopened] = await tx
          .update(tasks)
          .set({
            status: 'open',
            completedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, taskId))
          .returning();
        return { task: reopened, nextRecurringTask: null };
      }
      return completeTaskWithRecurrenceTx(tx, existing);
    });

    return res.json(result);
  } catch (err) {
    return handleDbError(res, err, 'Failed to toggle task status.');
  }
});

router.patch('/tasks/:id/triage', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const taskId = clampStr(req.params.id, 128);
    const action = clampStr(req.body?.action, 20) as TaskTriageAction;

    const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Task not found.');
    const existing = rows[0];
    assertCanAccessTask(existing, caller);

    if (action === 'done') {
      const result = await db.transaction((tx) => completeTaskWithRecurrenceTx(tx, existing));
      return res.json(result);
    }

    const todayIso = getLocalIsoDate();
    let dueDate = '';
    let bucket: TaskBucket = 'someday';

    if (action === 'today') {
      dueDate = todayIso;
      bucket = 'today';
    } else if (action === 'tomorrow') {
      dueDate = addDaysIso(todayIso, 1);
      bucket = 'tomorrow';
    } else if (action === 'next_week') {
      dueDate = addDaysIso(todayIso, 7);
      bucket = 'upcoming';
    } else if (action === 'someday') {
      dueDate = '';
      bucket = 'someday';
    } else {
      throw new HttpError(400, 'Invalid triage action.');
    }

    const [updated] = await db
      .update(tasks)
      .set({
        status: 'open',
        dueDate,
        bucket,
        completedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId))
      .returning();

    return res.json({ task: updated, nextRecurringTask: null });
  } catch (err) {
    return handleDbError(res, err, 'Failed to triage task.');
  }
});

router.delete('/tasks/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const taskId = clampStr(req.params.id, 128);

    const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Task not found.');
    assertCanAccessTask(rows[0], caller);

    await db.delete(tasks).where(eq(tasks.id, taskId));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete task.');
  }
});

// =========================================================================
// Staff & Workforce Attendance + Performance Scorecard Routes
// =========================================================================

const VALID_ATTENDANCE_SHIFTS = new Set(['Day Shift', 'Night Shift', 'General']);
const VALID_ATTENDANCE_STATUSES = new Set(['Present', 'Half Day', 'Leave', 'Absent']);
const VALID_ATTENDANCE_PUNCTUALITY = new Set(['On Time', 'Late']);
const VALID_ATTENDANCE_LEAVE_TYPES = new Set(['None', 'Casual', 'Sick', 'Paid', 'Unpaid']);
const VALID_ATTENDANCE_PUNCH_SOURCES = new Set(['Manual', 'Biometric Excel']);

function sanitizeTimeHHMM(raw: unknown): string {
  const s = clampStr(raw, 10);
  if (!s) return '';
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (!m) return '';
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function assertCanMarkAttendance(caller: CallerIdentity) {
  if (!caller.isStaff) {
    throw new HttpError(
      403,
      'Only Supervisors, Admins, and authorized mill staff can mark or import attendance.'
    );
  }
}

router.post('/attendance/bulk', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertCanMarkAttendance(caller);

    const rawEntries = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (rawEntries.length === 0) {
      throw new HttpError(400, 'At least one attendance entry is required.');
    }
    if (rawEntries.length > 600) {
      throw new HttpError(400, 'Please submit at most 600 attendance rows per batch.');
    }

    const workerIds: string[] = Array.from(
      new Set(
        (rawEntries as Array<Record<string, unknown>>)
          .map((e) => clampStr(e?.workerId, 128))
          .filter((id): id is string => Boolean(id))
      )
    );
    if (workerIds.length === 0) {
      throw new HttpError(400, 'Valid worker IDs are required.');
    }

    const workerRows = await db
      .select()
      .from(masters)
      .where(inArray(masters.id, workerIds));
    const workerMap = new Map(workerRows.map((w) => [w.id, w]));

    const now = new Date();
    const dedupMap = new Map<
      string,
      {
        worker: typeof masters.$inferSelect;
        attendanceDate: string;
        monthKey: string;
        shift: string;
        status: string;
        punctuality: string;
        lateMinutes: number;
        overtimeHours: number;
        inTime: string;
        outTime: string;
        workHours: number;
        punchSource: string;
        leaveType: string;
        remarks: string;
      }
    >();

    for (const raw of rawEntries as Array<Record<string, unknown>>) {
      const workerId = clampStr(raw?.workerId, 128);
      const worker = workerMap.get(workerId);
      if (!worker || worker.category === 'Client') continue;

      const attendanceDate = clampStr(raw?.attendanceDate, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDate)) {
        throw new HttpError(400, `Invalid attendance date "${attendanceDate}". Expected YYYY-MM-DD.`);
      }
      const monthKey = attendanceDate.slice(0, 7);

      const shiftRaw = clampStr(raw?.shift, 30, 'Day Shift');
      const shift = VALID_ATTENDANCE_SHIFTS.has(shiftRaw) ? shiftRaw : 'Day Shift';

      const statusRaw = clampStr(raw?.status, 30, 'Present');
      const status = VALID_ATTENDANCE_STATUSES.has(statusRaw) ? statusRaw : 'Present';

      const punctualityRaw = clampStr(raw?.punctuality, 20, 'On Time');
      const punctuality =
        status === 'Present' || status === 'Half Day'
          ? VALID_ATTENDANCE_PUNCTUALITY.has(punctualityRaw)
            ? punctualityRaw
            : 'On Time'
          : 'On Time';

      const lateMinutes =
        punctuality === 'Late'
          ? Math.max(0, Math.min(720, toInt(raw?.lateMinutes, 0)))
          : 0;

      const overtimeHours =
        status === 'Present' || status === 'Half Day'
          ? Math.round(Math.max(0, Math.min(16, toNum(raw?.overtimeHours, 0))) * 100) / 100
          : 0;

      const inTime = sanitizeTimeHHMM(raw?.inTime);
      const outTime = sanitizeTimeHHMM(raw?.outTime);
      const workHours =
        Math.round(Math.max(0, Math.min(24, toNum(raw?.workHours, 0))) * 100) / 100;

      const punchSourceRaw = clampStr(raw?.punchSource, 30, 'Manual');
      const punchSource = VALID_ATTENDANCE_PUNCH_SOURCES.has(punchSourceRaw)
        ? punchSourceRaw
        : 'Manual';

      const leaveTypeRaw = clampStr(raw?.leaveType, 20, 'None');
      const leaveType =
        status === 'Leave' && VALID_ATTENDANCE_LEAVE_TYPES.has(leaveTypeRaw)
          ? leaveTypeRaw
          : 'None';

      const remarks = clampStr(raw?.remarks, 300);

      dedupMap.set(`${worker.id}::${attendanceDate}`, {
        worker,
        attendanceDate,
        monthKey,
        shift,
        status,
        punctuality,
        lateMinutes,
        overtimeHours,
        inTime,
        outTime,
        workHours,
        punchSource,
        leaveType,
        remarks,
      });
    }

    const itemsToSave = Array.from(dedupMap.values());
    if (itemsToSave.length === 0) {
      throw new HttpError(400, 'No valid workforce members matched the submitted rows.');
    }

    const result = await db.transaction(async (tx) => {
      const saved: Array<typeof attendanceRecords.$inferSelect> = [];
      let createdCount = 0;
      let updatedCount = 0;

      for (const item of itemsToSave) {
        const existing = await tx
          .select({ id: attendanceRecords.id })
          .from(attendanceRecords)
          .where(
            and(
              eq(attendanceRecords.workerId, item.worker.id),
              eq(attendanceRecords.attendanceDate, item.attendanceDate)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          const [updated] = await tx
            .update(attendanceRecords)
            .set({
              workerCode: item.worker.code,
              workerName: item.worker.name,
              workerCategory: item.worker.category,
              department: item.worker.department,
              designation: item.worker.designation,
              monthKey: item.monthKey,
              shift: item.shift,
              status: item.status,
              punctuality: item.punctuality,
              lateMinutes: item.lateMinutes,
              overtimeHours: item.overtimeHours,
              inTime: item.inTime,
              outTime: item.outTime,
              workHours: item.workHours,
              punchSource: item.punchSource,
              leaveType: item.leaveType,
              remarks: item.remarks,
              markedByUid: caller.uid,
              markedByName: caller.displayName,
              markedByEmail: caller.email,
              updatedAt: now,
            })
            .where(eq(attendanceRecords.id, existing[0].id))
            .returning();
          if (updated) saved.push(updated);
          updatedCount += 1;
        } else {
          const [inserted] = await tx
            .insert(attendanceRecords)
            .values({
              id: makeSafeId('att'),
              workerId: item.worker.id,
              workerCode: item.worker.code,
              workerName: item.worker.name,
              workerCategory: item.worker.category,
              department: item.worker.department,
              designation: item.worker.designation,
              attendanceDate: item.attendanceDate,
              monthKey: item.monthKey,
              shift: item.shift,
              status: item.status,
              punctuality: item.punctuality,
              lateMinutes: item.lateMinutes,
              overtimeHours: item.overtimeHours,
              inTime: item.inTime,
              outTime: item.outTime,
              workHours: item.workHours,
              punchSource: item.punchSource,
              leaveType: item.leaveType,
              remarks: item.remarks,
              markedByUid: caller.uid,
              markedByName: caller.displayName,
              markedByEmail: caller.email,
              ownerUid: caller.uid,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          if (inserted) saved.push(inserted);
          createdCount += 1;
        }
      }

      return {
        saved: saved.map(normalizeAttendanceRow),
        createdCount,
        updatedCount,
      };
    });

    return res.json(result);
  } catch (err) {
    return handleDbError(res, err, 'Failed to save attendance roll call.');
  }
});

router.delete('/attendance/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertCanMarkAttendance(caller);
    const id = clampStr(req.params.id, 128);
    if (!id) throw new HttpError(400, 'Attendance record ID is required.');
    await db.delete(attendanceRecords).where(eq(attendanceRecords.id, id));
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete attendance entry.');
  }
});

router.get('/workforce/me', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const monthKey = clampStr(req.query.month, 10);
    const matchedWorker = await findWorkforceMasterByEmail(caller.email);
    if (!matchedWorker) {
      return res.status(404).json({
        error:
          'No workforce profile is linked to this Gmail yet. Ask your Admin to link your Gmail on your Master record.',
      });
    }
    const payload = await buildWorkforceScorecard({
      workerRow: matchedWorker,
      requestedMonthKey: monthKey || undefined,
      accessMode: caller.isStaff ? 'staff_erp' : 'gmail_portal',
      includeEmail: true,
    });
    return res.json(payload);
  } catch (err) {
    return handleDbError(res, err, 'Failed to load your workforce attendance scorecard.');
  }
});

router.get('/workforce/worker/:workerId', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertCanMarkAttendance(caller);
    const workerId = clampStr(req.params.workerId, 128);
    const monthKey = clampStr(req.query.month, 10);

    const rows = await db
      .select()
      .from(masters)
      .where(eq(masters.id, workerId))
      .limit(1);
    if (rows.length === 0 || rows[0].category === 'Client') {
      throw new HttpError(404, 'Workforce member not found.');
    }

    const payload = await buildWorkforceScorecard({
      workerRow: rows[0],
      requestedMonthKey: monthKey || undefined,
      accessMode: 'staff_erp',
      includeEmail: true,
    });
    return res.json(payload);
  } catch (err) {
    return handleDbError(res, err, 'Failed to load worker scorecard.');
  }
});

/**
 * Verified Sales Order Form Context (for WhatsApp shareable link).
 * Strictly limited to already onboarded users whose Gmail is registered as:
 *   1. Active Mill Staff / Admin / Super Admin
 *   2. Active Portal-Enabled Sales Agent (@gmail.com)
 *   3. Portal-Enabled Buyer Party (@gmail.com)
 * Returns HTTP 403 with zero catalog/party data for unregistered accounts.
 */
router.get('/order-form/context', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const cleanEmail = normalizeGmail(caller.email);
    const isGmail = /^[^@\s]+@gmail\.com$/i.test(cleanEmail);
    const requestedPartyId = clampStr(req.query.party, 128);

    // 1. Active Staff / Admin / Super Admin
    if (caller.isStaff) {
      const [allParties, allItems, activePricelists, transportMasters] = await Promise.all([
        db.select().from(parties).orderBy(asc(parties.name)),
        db.select().from(items).orderBy(asc(items.name)),
        db.select().from(pricelists).where(eq(pricelists.status, 'Active')),
        db.select().from(masters).where(eq(masters.category, 'Transport')),
      ]);

      const normalizedParties = allParties.map(normalizePartyRow);
      const validRequestedPartyId = requestedPartyId
        ? normalizedParties.find((p) => p.id === requestedPartyId)?.id || ''
        : '';

      return res.json({
        authorized: true,
        actorType: 'staff',
        actorRole: caller.role,
        actorName: caller.displayName,
        email: cleanEmail,
        canConfirmDirectly: true,
        agentContext: null,
        requestedPartyId: validRequestedPartyId,
        parties: normalizedParties,
        items: allItems,
        pricelists: activePricelists,
        transports: transportMasters
          .filter((m) => m.status === 'Active')
          .map((m) => m.name)
          .filter(Boolean),
      });
    }

    // Non-staff external users MUST use a verified @gmail.com address
    if (!isGmail) {
      return res.status(403).json({
        authorized: false,
        code: 'GMAIL_REQUIRED',
        email: cleanEmail,
        error:
          'This Sales Order link requires a registered @gmail.com address linked to your account.',
      });
    }

    // 2. Check for Registered Active Sales Agent
    const agentRows = await db
      .select()
      .from(agents)
      .where(eq(agents.portalGmail, cleanEmail))
      .limit(1);
    const activeAgent =
      agentRows[0] &&
      agentRows[0].portalEnabled &&
      agentRows[0].approvalStatus === 'Active'
        ? agentRows[0]
        : null;

    // 3. Check for Registered Buyer Parties & Agent-Assigned Parties
    const [ownPartyRows, agentPartyRows] = await Promise.all([
      db
        .select()
        .from(parties)
        .where(and(eq(parties.portalEnabled, true), eq(parties.portalGmail, cleanEmail)))
        .orderBy(asc(parties.name)),
      activeAgent
        ? db
            .select()
            .from(parties)
            .where(
              and(
                eq(parties.agentPortalEnabled, true),
                eq(parties.agentPortalGmail, cleanEmail)
              )
            )
            .orderBy(asc(parties.name))
        : Promise.resolve([]),
    ]);

    // Deduplicate authorized parties (agent-mapped + direct buyer parties)
    const partyMap = new Map<string, ReturnType<typeof normalizePartyRow>>();
    for (const row of ownPartyRows) {
      partyMap.set(row.id, normalizePartyRow(row));
    }
    for (const row of agentPartyRows) {
      partyMap.set(row.id, normalizePartyRow(row));
    }
    const authorizedParties = Array.from(partyMap.values());

    if (!activeAgent && authorizedParties.length === 0) {
      return res.status(403).json({
        authorized: false,
        code: 'NOT_ONBOARDED',
        email: cleanEmail,
        error:
          'This Gmail address is not yet registered and onboarded for Sales Order access. Please sign in with your registered Gmail or contact the Thakur Handloom office.',
      });
    }

    const [visibleItems, activePricelistRows, transportMasters] = await Promise.all([
      db
        .select()
        .from(items)
        .where(eq(items.catalogVisible, true))
        .orderBy(asc(items.name)),
      db.select().from(pricelists).where(eq(pricelists.status, 'Active')),
      db.select().from(masters).where(eq(masters.category, 'Transport')),
    ]);

    const authorizedPartyIds = new Set(authorizedParties.map((p) => p.id));
    const scopedPricelists = activePricelistRows.filter((pl) => {
      const partyGmails = Array.isArray(pl.partyPortalGmails)
        ? pl.partyPortalGmails.map((g) => normalizeGmail(g))
        : [];
      const agentGmails = Array.isArray(pl.agentPortalGmails)
        ? pl.agentPortalGmails.map((g) => normalizeGmail(g))
        : [];
      const partyIds = Array.isArray(pl.partyIds) ? pl.partyIds : [];
      return (
        partyGmails.includes(cleanEmail) ||
        agentGmails.includes(cleanEmail) ||
        partyIds.some((pid) => authorizedPartyIds.has(pid))
      );
    });

    const validRequestedPartyId = requestedPartyId
      ? authorizedParties.find((p) => p.id === requestedPartyId)?.id || ''
      : '';

    const actorType = activeAgent ? 'agent' : 'client';
    return res.json({
      authorized: true,
      actorType,
      actorRole: caller.role,
      actorName: activeAgent ? activeAgent.name : caller.displayName,
      email: cleanEmail,
      canConfirmDirectly: false,
      agentContext: activeAgent
        ? {
            agentId: activeAgent.id,
            agentName: activeAgent.name,
            agentCode: activeAgent.code,
          }
        : null,
      requestedPartyId: validRequestedPartyId,
      parties: authorizedParties,
      items: visibleItems,
      pricelists: scopedPricelists,
      transports: transportMasters
        .filter((m) => m.status === 'Active')
        .map((m) => m.name)
        .filter(Boolean),
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to verify Sales Order form access.');
  }
});

// =========================================================================
// Inter-Office & Inter-Organization Chat (Unified Message Hub)
// =========================================================================

function isInterOrgChatRow(row: {
  department?: string | null;
  targetRoleOrCategory?: string | null;
}): boolean {
  const dept = String(row.department || '').trim().toLowerCase();
  const roleCat = String(row.targetRoleOrCategory || '').trim().toLowerCase();
  if (dept === 'inter-organization' || dept.includes('inter-org')) return true;
  return (
    roleCat.includes('party') ||
    roleCat.includes('client') ||
    roleCat.includes('vendor') ||
    roleCat.includes('agent') ||
    roleCat.includes('inter-org')
  );
}

function isCallerParticipantInOpChat(
  caller: NonNullable<AuthRequest['caller']>,
  row: {
    department?: string | null;
    targetRoleOrCategory?: string | null;
    createdByUid?: string | null;
    createdByEmail?: string | null;
    targetEmail?: string | null;
    participantEmails?: unknown;
  }
): boolean {
  if (caller.isStaff) return true;
  if (!isInterOrgChatRow(row)) return false;
  if (row.createdByUid && row.createdByUid === caller.uid) return true;
  const callerEmail = normalizeGmail(caller.email);
  if (!callerEmail) return false;
  if (normalizeGmail(String(row.createdByEmail || '')) === callerEmail) return true;
  if (normalizeGmail(String(row.targetEmail || '')) === callerEmail) return true;
  if (Array.isArray(row.participantEmails)) {
    return row.participantEmails.some(
      (e) => normalizeGmail(String(e || '')) === callerEmail
    );
  }
  return false;
}

function buildOpChatBroadcastScope(row: {
  department?: string | null;
  targetRoleOrCategory?: string | null;
  createdByEmail?: string | null;
  targetEmail?: string | null;
  participantEmails?: unknown;
}): { staffOnly: boolean; allowedPortalGmails: string[] } {
  if (!isInterOrgChatRow(row)) {
    return { staffOnly: true, allowedPortalGmails: [] };
  }
  const emails = Array.from(
    new Set(
      [
        normalizeGmail(String(row.createdByEmail || '')),
        normalizeGmail(String(row.targetEmail || '')),
        ...(Array.isArray(row.participantEmails)
          ? row.participantEmails.map((e) => normalizeGmail(String(e || '')))
          : []),
      ].filter(Boolean)
    )
  );
  return {
    staffOnly: false,
    allowedPortalGmails: emails,
  };
}

router.get('/operation-chats', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const rows = await db
      .select()
      .from(operationChats)
      .orderBy(desc(operationChats.updatedAt))
      .limit(250);
    if (caller.isStaff) {
      return res.json(rows);
    }
    const visible = rows.filter((row) => isCallerParticipantInOpChat(caller, row));
    return res.json(visible);
  } catch (err) {
    return handleDbError(res, err, 'Failed to load operation chats.');
  }
});

router.post('/operation-chats', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;

    const rawChatType = clampStr(req.body?.chatType, 20, 'direct').toLowerCase();
    const chatType: 'direct' | 'group' = rawChatType === 'group' ? 'group' : 'direct';
    const subjectInput = clampStr(req.body?.subject, 120);
    const requestedDepartment =
      clampStr(req.body?.department, 80, 'General Operations') || 'General Operations';
    const targetMasterId = caller.isStaff ? clampStr(req.body?.targetMasterId, 128) : '';
    const targetName = clampStr(req.body?.targetName, 120);
    const targetEmail = normalizeGmail(clampStr(req.body?.targetEmail, 200));
    const requestedRoleOrCategory =
      clampStr(req.body?.targetRoleOrCategory, 60, 'Employee') || 'Employee';
    const initialMessageText = clampStr(req.body?.initialMessage, 600);

    // External (non-staff) users always create Inter-Organization chats with the office
    const department = caller.isStaff ? requestedDepartment : 'Inter-Organization';
    const targetRoleOrCategory = caller.isStaff
      ? requestedRoleOrCategory
      : requestedRoleOrCategory.toLowerCase().includes('inter-org')
      ? requestedRoleOrCategory
      : `Inter-Org · ${requestedDepartment}`;

    if (chatType === 'direct' && !targetName && !targetEmail && !targetMasterId) {
      throw new HttpError(400, 'Select a person, office, or organization to start a chat.');
    }
    if (chatType === 'group' && !subjectInput) {
      throw new HttpError(400, 'Enter a topic or subject for the chat.');
    }

    const callerEmail = normalizeGmail(caller.email);
    const senderUsername = await resolveCallerUsername(
      caller.uid,
      caller.displayName,
      caller.email
    );
    const now = new Date();

    const extraEmails = Array.isArray(req.body?.participantEmails)
      ? req.body.participantEmails
          .slice(0, 25)
          .map((e: unknown) => normalizeGmail(clampStr(e, 200)))
          .filter(Boolean)
      : [];
    const extraNames = Array.isArray(req.body?.participantNames)
      ? req.body.participantNames
          .slice(0, 25)
          .map((n: unknown) => clampStr(n, 120))
          .filter(Boolean)
      : [];

    const appendInitialToExisting = async (matched: typeof operationChats.$inferSelect) => {
      if (!initialMessageText) {
        return matched;
      }
      const mentions = extractMentionsServer(initialMessageText);
      const appendedOpMsg = {
        id: makeSafeId('opm'),
        sender: caller.displayName,
        senderUid: caller.uid,
        senderEmail: callerEmail,
        senderUsername,
        role: caller.role,
        text: initialMessageText,
        ...(mentions.length > 0 ? { mentions } : {}),
        time: formatTimestampLabel(now),
        sentAtIso: now.toISOString(),
      };
      const nextParticipantEmails = Array.from(
        new Set([
          ...(Array.isArray(matched.participantEmails) ? matched.participantEmails : []),
          ...(callerEmail ? [callerEmail] : []),
          ...extraEmails,
        ])
      );
      const nextParticipantNames = Array.from(
        new Set([
          ...(Array.isArray(matched.participantNames) ? matched.participantNames : []),
          ...(caller.displayName ? [caller.displayName] : []),
          ...extraNames,
        ])
      );
      const nextMessages = [
        ...(Array.isArray(matched.messages) ? matched.messages : []),
        appendedOpMsg,
      ];
      const [updated] = await db
        .update(operationChats)
        .set({
          messages: nextMessages,
          participantEmails: nextParticipantEmails,
          participantNames: nextParticipantNames,
          updatedAt: now,
        })
        .where(eq(operationChats.id, matched.id))
        .returning();
      broadcastInboxMessageDelta(
        {
          channel: 'operation',
          entityId: updated.id,
          threadKey: `operation:${updated.id}`,
          refNumber: updated.chatNumber,
          partyName: updated.subject || updated.targetName || updated.department,
          senderUid: caller.uid,
          senderName: caller.displayName,
          senderUsername,
          senderRole: caller.role,
          message: appendedOpMsg,
          updatedAtIso: now.toISOString(),
          status: updated.status,
        },
        buildOpChatBroadcastScope(updated)
      );
      return updated;
    };

    // Reuse an existing Active direct chat with the same person/organization to avoid duplicates
    if (chatType === 'direct') {
      const existingCandidates = await db
        .select()
        .from(operationChats)
        .where(
          and(
            eq(operationChats.chatType, 'direct'),
            eq(operationChats.status, 'Active')
          )
        )
        .orderBy(desc(operationChats.updatedAt))
        .limit(120);

      const matchedDirect = existingCandidates.find((row) => {
        if (!isCallerParticipantInOpChat(caller, row)) return false;

        const sameTargetMaster =
          Boolean(targetMasterId) && row.targetMasterId === targetMasterId;
        const sameTargetEmail =
          Boolean(targetEmail) &&
          (normalizeGmail(row.targetEmail) === targetEmail ||
            (Array.isArray(row.participantEmails) &&
              row.participantEmails.map(normalizeGmail).includes(targetEmail)));
        const sameTargetName =
          Boolean(targetName) &&
          row.targetName.trim().toLowerCase() === targetName.trim().toLowerCase();

        const involvesCaller =
          row.createdByUid === caller.uid ||
          (callerEmail &&
            (normalizeGmail(row.createdByEmail) === callerEmail ||
              normalizeGmail(row.targetEmail) === callerEmail ||
              (Array.isArray(row.participantEmails) &&
                row.participantEmails.map(normalizeGmail).includes(callerEmail))));

        if (sameTargetMaster && (involvesCaller || !targetEmail)) return true;
        if (sameTargetEmail && involvesCaller) return true;
        if (!targetMasterId && !targetEmail && sameTargetName && involvesCaller) return true;
        return false;
      });

      if (matchedDirect) {
        const result = await appendInitialToExisting(matchedDirect);
        return res.json(result);
      }
    } else if (subjectInput) {
      // Reuse an existing Active office/department desk group thread with the exact subject & department
      const existingGroups = await db
        .select()
        .from(operationChats)
        .where(
          and(
            eq(operationChats.chatType, 'group'),
            eq(operationChats.status, 'Active')
          )
        )
        .orderBy(desc(operationChats.updatedAt))
        .limit(100);

      const matchedGroup = existingGroups.find((row) => {
        if (!isCallerParticipantInOpChat(caller, row)) return false;
        const sameSubject =
          row.subject.trim().toLowerCase() === subjectInput.trim().toLowerCase();
        const sameDept =
          row.department.trim().toLowerCase() === department.trim().toLowerCase();
        if (!sameSubject || !sameDept) return false;
        if (!caller.isStaff) {
          return (
            row.createdByUid === caller.uid ||
            (callerEmail &&
              Array.isArray(row.participantEmails) &&
              row.participantEmails.map(normalizeGmail).includes(callerEmail))
          );
        }
        return true;
      });

      if (matchedGroup) {
        const result = await appendInitialToExisting(matchedGroup);
        return res.json(result);
      }
    }

    const participantEmails = Array.from(
      new Set([callerEmail, targetEmail, ...extraEmails].filter(Boolean))
    );
    const participantNames = Array.from(
      new Set(
        [caller.displayName, targetName, ...extraNames]
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    const resolvedSubject =
      subjectInput ||
      (chatType === 'direct'
        ? targetName || targetEmail || 'Direct Chat'
        : `${department} Chat`);

    const initialMessages = initialMessageText
      ? [
          {
            id: makeSafeId('opm'),
            sender: caller.displayName,
            senderUid: caller.uid,
            senderEmail: callerEmail,
            senderUsername,
            role: caller.role,
            text: initialMessageText,
            ...(extractMentionsServer(initialMessageText).length > 0
              ? { mentions: extractMentionsServer(initialMessageText) }
              : {}),
            time: formatTimestampLabel(now),
            sentAtIso: now.toISOString(),
          },
        ]
      : [];

    const created = await db.transaction(async (tx) => {
      const counter = await getNextCounterTx(tx, 'operation_chat');
      const chatNumber = `${counter.prefix || 'OPS'}-${counter.seq}`;
      const id = makeSafeId('ops');
      const [inserted] = await tx
        .insert(operationChats)
        .values({
          id,
          chatNumber,
          chatType,
          subject: resolvedSubject,
          department,
          status: 'Active',
          targetMasterId,
          targetName: targetName || resolvedSubject,
          targetEmail,
          targetRoleOrCategory:
            chatType === 'group'
              ? caller.isStaff
                ? targetRoleOrCategory || 'Office Desk'
                : targetRoleOrCategory
              : targetRoleOrCategory,
          participantEmails,
          participantNames,
          createdByUid: caller.uid,
          createdByName: caller.displayName,
          createdByEmail: callerEmail,
          messages: initialMessages,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return inserted;
    });

    const broadcastScope = buildOpChatBroadcastScope(created);
    broadcastDbEvent(['operationChats'], {
      channel: 'operation',
      entityId: created.id,
      senderUid: caller.uid,
      scope: broadcastScope,
    });
    if (initialMessages.length > 0) {
      broadcastInboxMessageDelta(
        {
          channel: 'operation',
          entityId: created.id,
          threadKey: `operation:${created.id}`,
          refNumber: created.chatNumber,
          partyName: created.subject || created.targetName || created.department,
          senderUid: caller.uid,
          senderName: caller.displayName,
          senderUsername,
          senderRole: caller.role,
          message: initialMessages[0],
          updatedAtIso: now.toISOString(),
          status: created.status,
        },
        broadcastScope
      );

      const chatRecipients = Array.from(
        new Set([
          ...(Array.isArray(created.participantEmails) ? created.participantEmails : []),
          created.targetEmail || '',
        ])
      ).filter(Boolean);
      void dispatchUserNotifications({
        sourceType: 'direct_chat',
        sourceId: created.id,
        sourceRef: created.subject || created.chatNumber,
        actorUid: caller.uid,
        actorName: caller.displayName,
        actorEmail: caller.email,
        actorRole: caller.role,
        text: initialMessages[0].text,
        explicitMentions: initialMessages[0].mentions || [],
        replyRecipientEmails: chatRecipients,
        staffOnly: Boolean(broadcastScope.staffOnly),
        allowedExternalEmails: broadcastScope.allowedPortalGmails,
        mentionTitle: `${caller.displayName} tagged you in ${created.subject || created.chatNumber}`,
        replyTitle: `${caller.displayName} messaged you in ${created.subject || created.chatNumber}`,
        excerpt: initialMessages[0].text,
      });
    }
    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to create operation chat.');
  }
});

router.post('/operation-chats/:id/messages', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;

    const chatId = clampStr(req.params.id, 128);
    const text = clampStr(req.body?.text, 600);
    if (!text) throw new HttpError(400, 'Message cannot be empty.');

    const rows = await db
      .select()
      .from(operationChats)
      .where(eq(operationChats.id, chatId))
      .limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Chat thread not found.');
    const existing = rows[0];

    if (!isCallerParticipantInOpChat(caller, existing)) {
      throw new HttpError(403, 'You do not have access to this chat thread.');
    }

    const callerEmail = normalizeGmail(caller.email);
    const senderUsername = await resolveCallerUsername(
      caller.uid,
      caller.displayName,
      caller.email
    );
    const mentions = extractMentionsServer(text);
    const now = new Date();

    const nextParticipantEmails = Array.from(
      new Set([
        ...(Array.isArray(existing.participantEmails) ? existing.participantEmails : []),
        ...(callerEmail ? [callerEmail] : []),
      ])
    );
    const nextParticipantNames = Array.from(
      new Set([
        ...(Array.isArray(existing.participantNames) ? existing.participantNames : []),
        ...(caller.displayName ? [caller.displayName] : []),
      ])
    );

    const newOpMsg = {
      id: makeSafeId('opm'),
      sender: caller.displayName,
      senderUid: caller.uid,
      senderEmail: callerEmail,
      senderUsername,
      role: caller.role,
      text,
      ...(mentions.length > 0 ? { mentions } : {}),
      time: formatTimestampLabel(now),
      sentAtIso: now.toISOString(),
    };
    const nextMessages = [
      ...(Array.isArray(existing.messages) ? existing.messages : []),
      newOpMsg,
    ];

    const [updated] = await db
      .update(operationChats)
      .set({
        messages: nextMessages,
        participantEmails: nextParticipantEmails,
        participantNames: nextParticipantNames,
        status: existing.status === 'Resolved' ? 'Active' : existing.status,
        updatedAt: now,
      })
      .where(eq(operationChats.id, chatId))
      .returning();

    broadcastInboxMessageDelta(
      {
        channel: 'operation',
        entityId: chatId,
        threadKey: `operation:${chatId}`,
        refNumber: existing.chatNumber,
        partyName: existing.subject || existing.targetName || existing.department,
        senderUid: caller.uid,
        senderName: caller.displayName,
        senderUsername,
        senderRole: caller.role,
        message: newOpMsg,
        updatedAtIso: now.toISOString(),
        status: updated.status,
      },
      buildOpChatBroadcastScope(updated)
    );

    const opScope = buildOpChatBroadcastScope(updated);
    const opReplyRecipients = Array.from(
      new Set([
        ...(Array.isArray(updated.participantEmails) ? updated.participantEmails : []),
        updated.targetEmail || '',
        updated.createdByEmail || '',
      ])
    ).filter(Boolean);
    void dispatchUserNotifications({
      sourceType: 'direct_chat',
      sourceId: chatId,
      sourceRef: existing.subject || existing.chatNumber,
      actorUid: caller.uid,
      actorName: caller.displayName,
      actorEmail: caller.email,
      actorRole: caller.role,
      text,
      explicitMentions: mentions,
      replyRecipientEmails: opReplyRecipients,
      staffOnly: Boolean(opScope.staffOnly),
      allowedExternalEmails: opScope.allowedPortalGmails,
      mentionTitle: `${caller.displayName} tagged you in ${existing.subject || existing.chatNumber}`,
      replyTitle: `${caller.displayName} replied in ${existing.subject || existing.chatNumber}`,
      excerpt: text,
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to send operation chat message.');
  }
});

router.patch('/operation-chats/:id/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;

    const chatId = clampStr(req.params.id, 128);
    const rawStatus = clampStr(req.body?.status, 20);
    if (rawStatus !== 'Active' && rawStatus !== 'Resolved') {
      throw new HttpError(400, 'Invalid operation chat status.');
    }

    const rows = await db
      .select()
      .from(operationChats)
      .where(eq(operationChats.id, chatId))
      .limit(1);
    if (rows.length === 0) throw new HttpError(404, 'Operation chat not found.');
    const existing = rows[0];

    if (!caller.isStaff && existing.createdByUid !== caller.uid) {
      throw new HttpError(403, 'Only staff or the thread creator can change chat status.');
    }

    const now = new Date();
    const [updated] = await db
      .update(operationChats)
      .set({ status: rawStatus, updatedAt: now })
      .where(eq(operationChats.id, chatId))
      .returning();

    broadcastDbEvent(['operationChats'], {
      channel: 'operation',
      entityId: chatId,
      senderUid: caller.uid,
      scope: buildOpChatBroadcastScope(updated),
    });
    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update operation chat status.');
  }
});

// =========================================================================
// Durable Inbox Read Receipts (Double-Tick Delivery & Read Status)
// =========================================================================

router.get('/inbox/read-receipts', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    if (caller.isStaff) {
      const rows = await db
        .select()
        .from(inboxReadReceipts)
        .orderBy(desc(inboxReadReceipts.updatedAt))
        .limit(600);
      return res.json(rows);
    }

    // External client/agent: return receipts ONLY for threads belonging to their authorized records
    const email = normalizeGmail(caller.email);
    const scopedPartyId = caller.partyId || '';
    if (!email && !scopedPartyId) return res.json([]);

    const [myOrders, myTickets, mySlips] = await Promise.all([
      db
        .select({ id: orders.id })
        .from(orders)
        .where(
          scopedPartyId
            ? eq(orders.partyId, scopedPartyId)
            : or(
                and(eq(orders.portalEnabled, true), eq(orders.partyPortalGmail, email)),
                and(eq(orders.agentPortalEnabled, true), eq(orders.agentPortalGmail, email))
              )
        ),
      db
        .select({ id: tickets.id })
        .from(tickets)
        .where(
          scopedPartyId
            ? eq(tickets.partyId, scopedPartyId)
            : or(
                and(eq(tickets.portalEnabled, true), eq(tickets.partyPortalGmail, email)),
                and(eq(tickets.agentPortalEnabled, true), eq(tickets.agentPortalGmail, email))
              )
        ),
      db
        .select({ id: packingSlips.id })
        .from(packingSlips)
        .where(
          scopedPartyId
            ? eq(packingSlips.partyId, scopedPartyId)
            : or(
                and(eq(packingSlips.portalEnabled, true), eq(packingSlips.partyPortalGmail, email)),
                and(eq(packingSlips.agentPortalEnabled, true), eq(packingSlips.agentPortalGmail, email))
              )
        ),
    ]);

    const allowedKeys = [
      ...myOrders.map((r) => `order:${r.id}`),
      ...myTickets.map((r) => `ticket:${r.id}`),
      ...mySlips.map((r) => `packing:${r.id}`),
    ];
    if (allowedKeys.length === 0) return res.json([]);

    const rows = await db
      .select()
      .from(inboxReadReceipts)
      .where(inArray(inboxReadReceipts.threadKey, allowedKeys))
      .orderBy(desc(inboxReadReceipts.updatedAt))
      .limit(400);
    return res.json(rows);
  } catch (err) {
    return handleDbError(res, err, 'Failed to load inbox read receipts.');
  }
});

router.post('/inbox/read-receipts', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const channelRaw = clampStr(req.body?.channel, 20).toLowerCase();
    if (
      channelRaw !== 'operation' &&
      channelRaw !== 'order' &&
      channelRaw !== 'ticket' &&
      channelRaw !== 'packing'
    ) {
      throw new HttpError(400, 'Invalid inbox channel.');
    }
    const entityId = clampStr(req.body?.entityId, 128);
    if (!entityId) throw new HttpError(400, 'Entity ID is required.');

    let scope: { staffOnly: boolean; allowedPortalGmails: string[] } = {
      staffOnly: true,
      allowedPortalGmails: [],
    };

    if (channelRaw === 'operation') {
      const opRows = await db
        .select({
          id: operationChats.id,
          department: operationChats.department,
          targetRoleOrCategory: operationChats.targetRoleOrCategory,
          createdByUid: operationChats.createdByUid,
          createdByEmail: operationChats.createdByEmail,
          targetEmail: operationChats.targetEmail,
          participantEmails: operationChats.participantEmails,
        })
        .from(operationChats)
        .where(eq(operationChats.id, entityId))
        .limit(1);
      if (opRows.length === 0) throw new HttpError(404, 'Operation chat not found.');
      const op = opRows[0];
      if (!isCallerParticipantInOpChat(caller, op)) {
        throw new HttpError(403, 'Access denied to this chat thread.');
      }
      scope = buildOpChatBroadcastScope(op);
    } else if (channelRaw === 'order') {
      const rows = await db
        .select({
          id: orders.id,
          partyId: orders.partyId,
          portalEnabled: orders.portalEnabled,
          partyPortalGmail: orders.partyPortalGmail,
          agentPortalEnabled: orders.agentPortalEnabled,
          agentPortalGmail: orders.agentPortalGmail,
        })
        .from(orders)
        .where(eq(orders.id, entityId))
        .limit(1);
      if (rows.length === 0) throw new HttpError(404, 'Order not found.');
      const ord = rows[0];
      if (!caller.isStaff) {
        const ok =
          (Boolean(caller.partyId) && ord.partyId === caller.partyId) ||
          (ord.portalEnabled && ord.partyPortalGmail === caller.email) ||
          (ord.agentPortalEnabled && ord.agentPortalGmail === caller.email);
        if (!ok) throw new HttpError(403, 'Access denied to this order.');
      }
      scope = {
        staffOnly: false,
        allowedPortalGmails: [
          ord.portalEnabled ? ord.partyPortalGmail : '',
          ord.agentPortalEnabled ? ord.agentPortalGmail : '',
        ].filter(Boolean),
      };
    } else if (channelRaw === 'ticket') {
      const rows = await db
        .select({
          id: tickets.id,
          partyId: tickets.partyId,
          portalEnabled: tickets.portalEnabled,
          partyPortalGmail: tickets.partyPortalGmail,
          agentPortalEnabled: tickets.agentPortalEnabled,
          agentPortalGmail: tickets.agentPortalGmail,
        })
        .from(tickets)
        .where(eq(tickets.id, entityId))
        .limit(1);
      if (rows.length === 0) throw new HttpError(404, 'Ticket not found.');
      const tkt = rows[0];
      if (!caller.isStaff) {
        const ok =
          (Boolean(caller.partyId) && tkt.partyId === caller.partyId) ||
          (tkt.portalEnabled && tkt.partyPortalGmail === caller.email) ||
          (tkt.agentPortalEnabled && tkt.agentPortalGmail === caller.email);
        if (!ok) throw new HttpError(403, 'Access denied to this ticket.');
      }
      scope = {
        staffOnly: false,
        allowedPortalGmails: [
          tkt.portalEnabled ? tkt.partyPortalGmail : '',
          tkt.agentPortalEnabled ? tkt.agentPortalGmail : '',
        ].filter(Boolean),
      };
    } else if (channelRaw === 'packing') {
      const rows = await db
        .select({
          id: packingSlips.id,
          partyId: packingSlips.partyId,
          portalEnabled: packingSlips.portalEnabled,
          partyPortalGmail: packingSlips.partyPortalGmail,
          agentPortalEnabled: packingSlips.agentPortalEnabled,
          agentPortalGmail: packingSlips.agentPortalGmail,
        })
        .from(packingSlips)
        .where(eq(packingSlips.id, entityId))
        .limit(1);
      if (rows.length === 0) throw new HttpError(404, 'Packing slip not found.');
      const slp = rows[0];
      if (!caller.isStaff) {
        const ok =
          (Boolean(caller.partyId) && slp.partyId === caller.partyId) ||
          (slp.portalEnabled && slp.partyPortalGmail === caller.email) ||
          (slp.agentPortalEnabled && slp.agentPortalGmail === caller.email);
        if (!ok) throw new HttpError(403, 'Access denied to this packing slip.');
      }
      scope = {
        staffOnly: false,
        allowedPortalGmails: [
          slp.portalEnabled ? slp.partyPortalGmail : '',
          slp.agentPortalEnabled ? slp.agentPortalGmail : '',
        ].filter(Boolean),
      };
    }

    const threadKey = `${channelRaw}:${entityId}`;
    const now = new Date();
    const id = makeSafeId('rcp');
    const [saved] = await db
      .insert(inboxReadReceipts)
      .values({
        id,
        threadKey,
        channel: channelRaw,
        entityId,
        readerUid: caller.uid,
        readerName: caller.displayName,
        readerEmail: caller.isStaff ? normalizeGmail(caller.email) : '',
        readerRole: caller.role,
        lastReadAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [inboxReadReceipts.threadKey, inboxReadReceipts.readerUid],
        set: {
          readerName: caller.displayName,
          readerRole: caller.role,
          lastReadAt: now,
          updatedAt: now,
        },
      })
      .returning();

    const receiptPayload = {
      id: saved.id,
      threadKey: saved.threadKey,
      channel: channelRaw as 'operation' | 'order' | 'ticket' | 'packing',
      entityId: saved.entityId,
      readerUid: saved.readerUid,
      readerName: saved.readerName,
      readerEmail: saved.readerEmail,
      readerRole: saved.readerRole as typeof caller.role,
      lastReadAt:
        saved.lastReadAt instanceof Date
          ? saved.lastReadAt.toISOString()
          : String(saved.lastReadAt),
      updatedAt:
        saved.updatedAt instanceof Date
          ? saved.updatedAt.toISOString()
          : String(saved.updatedAt),
    };

    broadcastInboxReadReceipt(receiptPayload, scope);
    return res.json(receiptPayload);
  } catch (err) {
    return handleDbError(res, err, 'Failed to save inbox read receipt.');
  }
});

// =========================================================================
// Saved Report Filter Presets (Staff Personal & Team-Shared)
// =========================================================================

const ALLOWED_REPORT_IDS = new Set([
  'sales_orders',
  'pending_queue',
  'party_agent_ledger',
  'packing_slips',
  'bale_movements',
  'loom_efficiency',
  'warp_beams',
  'vendor_purchases',
  'purchase_orders',
  'attendance_summary',
  'duty_tracker',
  'crm_tickets',
]);

router.get('/report-presets', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);

    const rows = await db
      .select()
      .from(reportPresets)
      .where(or(eq(reportPresets.isShared, true), eq(reportPresets.ownerUid, caller.uid)))
      .orderBy(desc(reportPresets.updatedAt));

    return res.json(rows);
  } catch (err) {
    return handleDbError(res, err, 'Failed to load saved report presets.');
  }
});

router.post('/report-presets', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);

    const body = (req.body || {}) as Record<string, unknown>;
    const name = clampStr(body.name, 80);
    const reportId = clampStr(body.reportId, 48);
    if (!name) throw new HttpError(400, 'Preset name is required.');
    if (!ALLOWED_REPORT_IDS.has(reportId)) {
      throw new HttpError(400, 'Invalid report type for preset.');
    }

    const rawConfig = body.filterConfig;
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
      throw new HttpError(400, 'Invalid filter configuration payload.');
    }
    const serialized = JSON.stringify(rawConfig);
    if (serialized.length > 32000) {
      throw new HttpError(400, 'Filter preset configuration is too large.');
    }

    const isShared = Boolean(body.isShared);
    const now = new Date();
    const id = makeSafeId('rpt');

    const [created] = await db
      .insert(reportPresets)
      .values({
        id,
        name,
        reportId,
        filterConfig: JSON.parse(serialized) as Record<string, unknown>,
        isShared,
        ownerUid: caller.uid,
        ownerEmail: normalizeGmail(caller.email),
        ownerName: caller.displayName,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    broadcastDbEvent(['reportPresets'], { scope: { staffOnly: true } });
    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to save report preset.');
  }
});

router.delete('/report-presets/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);

    const id = clampStr(req.params.id, 128);
    if (!id) throw new HttpError(400, 'Preset ID is required.');

    const existingRows = await db
      .select()
      .from(reportPresets)
      .where(eq(reportPresets.id, id))
      .limit(1);
    if (existingRows.length === 0) {
      throw new HttpError(404, 'Saved report preset not found.');
    }
    const existing = existingRows[0];
    if (!caller.isAdminOrAbove && existing.ownerUid !== caller.uid) {
      throw new HttpError(403, 'You can only delete your own saved presets.');
    }

    await db.delete(reportPresets).where(eq(reportPresets.id, id));
    broadcastDbEvent(['reportPresets'], { scope: { staffOnly: true } });
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete report preset.');
  }
});

// =========================================================================
// Personal & Shared Team Quick Notes (My Notes + Team Notes with @mentions)
// =========================================================================

const ALLOWED_USER_NOTE_COLORS = new Set(['silk', 'amber', 'crimson', 'navy', 'moss']);

router.get('/notes', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;

    const rows = await db
      .select()
      .from(userNotes)
      .where(
        caller.isStaff
          ? or(eq(userNotes.ownerUid, caller.uid), eq(userNotes.visibility, 'team'))
          : eq(userNotes.ownerUid, caller.uid)
      )
      .orderBy(desc(userNotes.pinned), desc(userNotes.updatedAt));

    return res.json(rows);
  } catch (err) {
    return handleDbError(res, err, 'Failed to load your notes.');
  }
});

router.post('/notes', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const body = (req.body || {}) as Record<string, unknown>;

    const title = clampStr(body.title, 140);
    const content =
      body.content === null || body.content === undefined
        ? ''
        : String(body.content).trim().slice(0, 10000);

    if (!title && !content) {
      throw new HttpError(400, 'Please enter a note title or text before saving.');
    }

    const rawColor = clampStr(body.color, 24, 'silk').toLowerCase();
    const color = ALLOWED_USER_NOTE_COLORS.has(rawColor) ? rawColor : 'silk';
    const pinned = Boolean(body.pinned);
    const requestedVisibility =
      clampStr(body.visibility, 20, 'personal').toLowerCase() === 'team'
        ? 'team'
        : 'personal';
    const visibility = caller.isStaff ? requestedVisibility : 'personal';
    const mentions =
      visibility === 'team' ? extractMentionsFromText(`${title} ${content}`) : [];

    const now = new Date();
    const id = makeSafeId('note');

    const [created] = await db
      .insert(userNotes)
      .values({
        id,
        ownerUid: caller.uid,
        ownerEmail: normalizeGmail(caller.email),
        ownerRole: caller.role,
        authorName: caller.displayName,
        visibility,
        mentions,
        title,
        content,
        color,
        pinned,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    broadcastDbEvent(['userNotes'], {
      senderUid: caller.uid,
      scope:
        visibility === 'team'
          ? { staffOnly: true }
          : { allowedPortalGmails: [normalizeGmail(caller.email)] },
    });

    if (visibility === 'team' && mentions.length > 0) {
      void dispatchUserNotifications({
        sourceType: 'team_note',
        sourceId: created.id,
        sourceRef: created.title || 'Shared Team Note',
        actorUid: caller.uid,
        actorName: caller.displayName,
        actorEmail: caller.email,
        actorRole: caller.role,
        text: `${created.title} ${created.content}`,
        explicitMentions: mentions,
        staffOnly: true,
        mentionTitle: `${caller.displayName} tagged you in Team Note "${(
          created.title || 'Untitled Note'
        ).slice(0, 60)}"`,
        excerpt: created.content || created.title,
      });
    }

    return res.status(201).json(created);
  } catch (err) {
    return handleDbError(res, err, 'Failed to save quick note.');
  }
});

router.patch('/notes/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const id = clampStr(req.params.id, 128);
    if (!id) throw new HttpError(400, 'Note ID is required.');

    const existingRows = await db
      .select()
      .from(userNotes)
      .where(eq(userNotes.id, id))
      .limit(1);

    if (existingRows.length === 0) {
      throw new HttpError(404, 'Note not found.');
    }

    const existing = existingRows[0];
    const isOwner = existing.ownerUid === caller.uid;
    const canEditTeam = existing.visibility === 'team' && caller.isStaff;
    if (!isOwner && !canEditTeam) {
      throw new HttpError(404, 'Note not found.');
    }

    const body = (req.body || {}) as Record<string, unknown>;

    const nextTitle =
      body.title !== undefined ? clampStr(body.title, 140) : existing.title;
    const nextContent =
      body.content !== undefined
        ? String(body.content ?? '').trim().slice(0, 10000)
        : existing.content;

    if (!nextTitle && !nextContent) {
      throw new HttpError(400, 'Note cannot be completely empty.');
    }

    let nextColor = existing.color;
    if (body.color !== undefined) {
      const rawColor = clampStr(body.color, 24, 'silk').toLowerCase();
      nextColor = ALLOWED_USER_NOTE_COLORS.has(rawColor) ? rawColor : existing.color;
    }

    const nextPinned =
      body.pinned !== undefined ? Boolean(body.pinned) : existing.pinned;

    let nextVisibility = existing.visibility === 'team' ? 'team' : 'personal';
    if (body.visibility !== undefined && isOwner && caller.isStaff) {
      nextVisibility =
        clampStr(body.visibility, 20, 'personal').toLowerCase() === 'team'
          ? 'team'
          : 'personal';
    }

    const nextMentions =
      nextVisibility === 'team'
        ? extractMentionsFromText(`${nextTitle} ${nextContent}`)
        : [];
    const prevMentions =
      existing.visibility === 'team'
        ? Array.isArray(existing.mentions)
          ? existing.mentions
          : extractMentionsFromText(`${existing.title} ${existing.content}`)
        : [];

    const [updated] = await db
      .update(userNotes)
      .set({
        title: nextTitle,
        content: nextContent,
        color: nextColor,
        pinned: nextPinned,
        visibility: nextVisibility,
        mentions: nextMentions,
        updatedAt: new Date(),
      })
      .where(eq(userNotes.id, id))
      .returning();

    broadcastDbEvent(['userNotes'], {
      senderUid: caller.uid,
      scope:
        nextVisibility === 'team' || existing.visibility === 'team'
          ? { staffOnly: true }
          : { allowedPortalGmails: [normalizeGmail(caller.email)] },
    });

    if (nextVisibility === 'team' && nextMentions.length > 0) {
      void dispatchUserNotifications({
        sourceType: 'team_note',
        sourceId: updated.id,
        sourceRef: updated.title || 'Shared Team Note',
        actorUid: caller.uid,
        actorName: caller.displayName,
        actorEmail: caller.email,
        actorRole: caller.role,
        text: `${updated.title} ${updated.content}`,
        explicitMentions: nextMentions,
        previousMentions: prevMentions,
        staffOnly: true,
        mentionTitle: `${caller.displayName} tagged you in Team Note "${(
          updated.title || 'Untitled Note'
        ).slice(0, 60)}"`,
        excerpt: updated.content || updated.title,
      });
    }

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update note.');
  }
});

router.delete('/notes/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const id = clampStr(req.params.id, 128);
    if (!id) throw new HttpError(400, 'Note ID is required.');

    const existingRows = await db
      .select()
      .from(userNotes)
      .where(eq(userNotes.id, id))
      .limit(1);
    if (existingRows.length === 0) {
      throw new HttpError(404, 'Note not found.');
    }
    const existing = existingRows[0];
    const canDelete =
      existing.ownerUid === caller.uid ||
      (existing.visibility === 'team' && caller.isAdminOrAbove);
    if (!canDelete) {
      throw new HttpError(404, 'Note not found.');
    }

    await db.delete(userNotes).where(eq(userNotes.id, id));

    broadcastDbEvent(['userNotes'], {
      senderUid: caller.uid,
      scope:
        existing.visibility === 'team'
          ? { staffOnly: true }
          : { allowedPortalGmails: [normalizeGmail(caller.email)] },
    });
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete note.');
  }
});

// =========================================================================
// BlackBerry Red Asterisk User Notifications & Preferences
// =========================================================================

function buildRecipientCondition(caller: CallerIdentity) {
  const cleanEmail = normalizeGmail(caller.email);
  if (cleanEmail && caller.uid) {
    return or(
      eq(userNotifications.recipientEmail, cleanEmail),
      eq(userNotifications.recipientUid, caller.uid)
    );
  }
  if (cleanEmail) return eq(userNotifications.recipientEmail, cleanEmail);
  return eq(userNotifications.recipientUid, caller.uid);
}

router.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const rows = await db
      .select()
      .from(userNotifications)
      .where(buildRecipientCondition(caller))
      .orderBy(desc(userNotifications.createdAt))
      .limit(120);

    return res.json(rows);
  } catch (err) {
    return handleDbError(res, err, 'Failed to load notifications.');
  }
});

router.get('/notifications/preferences', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const cleanEmail = normalizeGmail(caller.email);
    const rows = await db
      .select()
      .from(userNotificationPreferences)
      .where(
        cleanEmail
          ? eq(userNotificationPreferences.userEmail, cleanEmail)
          : eq(userNotificationPreferences.userUid, caller.uid)
      )
      .limit(1);

    if (rows.length > 0) {
      return res.json(rows[0]);
    }

    return res.json({
      id: `npref_${caller.uid}`,
      userUid: caller.uid,
      userEmail: cleanEmail,
      muted: false,
      mentionsOnly: false,
      dndMode: 'off',
      dndUntil: null,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to load notification preferences.');
  }
});

router.put('/notifications/preferences', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const cleanEmail = normalizeGmail(caller.email);
    if (!cleanEmail) {
      throw new HttpError(400, 'Signed-in account email is required for preferences.');
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const existingRows = await db
      .select()
      .from(userNotificationPreferences)
      .where(eq(userNotificationPreferences.userEmail, cleanEmail))
      .limit(1);
    const existing = existingRows[0];

    const muted =
      body.muted !== undefined ? Boolean(body.muted) : Boolean(existing?.muted);
    const mentionsOnly =
      body.mentionsOnly !== undefined
        ? Boolean(body.mentionsOnly)
        : Boolean(existing?.mentionsOnly);

    const rawDndMode =
      body.dndMode !== undefined
        ? clampStr(body.dndMode, 20, 'off').toLowerCase()
        : existing?.dndMode || 'off';
    const dndMode =
      rawDndMode === 'always' || rawDndMode === 'until' ? rawDndMode : 'off';

    let dndUntil: Date | null = existing?.dndUntil ?? null;
    if (dndMode !== 'until') {
      dndUntil = null;
    } else if (body.dndUntil !== undefined) {
      if (body.dndUntil === null || body.dndUntil === '') {
        dndUntil = null;
      } else {
        const parsed = new Date(String(body.dndUntil));
        if (Number.isNaN(parsed.getTime())) {
          throw new HttpError(400, 'Invalid Do Not Disturb end timestamp.');
        }
        dndUntil = parsed;
      }
    }

    const now = new Date();
    const id = existing?.id || `npref_${caller.uid}`;

    const [saved] = await db
      .insert(userNotificationPreferences)
      .values({
        id,
        userUid: caller.uid,
        userEmail: cleanEmail,
        muted,
        mentionsOnly,
        dndMode,
        dndUntil,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userNotificationPreferences.userEmail,
        set: {
          userUid: caller.uid,
          muted,
          mentionsOnly,
          dndMode,
          dndUntil,
          updatedAt: now,
        },
      })
      .returning();

    broadcastDbEvent(['userNotificationPrefs'], {
      senderUid: caller.uid,
      scope: { targetUids: [caller.uid], targetEmails: [cleanEmail] },
    });

    return res.json(saved);
  } catch (err) {
    return handleDbError(res, err, 'Failed to save notification preferences.');
  }
});

router.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const id = clampStr(req.params.id, 128);
    if (!id) throw new HttpError(400, 'Notification ID is required.');

    const isRead =
      req.body?.isRead !== undefined ? Boolean(req.body.isRead) : true;
    const now = new Date();

    const [updated] = await db
      .update(userNotifications)
      .set({
        isRead,
        readAt: isRead ? now : null,
      })
      .where(and(eq(userNotifications.id, id), buildRecipientCondition(caller)))
      .returning();

    if (!updated) {
      throw new HttpError(404, 'Notification not found.');
    }

    broadcastDbEvent(['userNotifications'], {
      senderUid: caller.uid,
      scope: {
        targetUids: [caller.uid],
        targetEmails: [normalizeGmail(caller.email)],
      },
    });

    return res.json(updated);
  } catch (err) {
    return handleDbError(res, err, 'Failed to update notification read status.');
  }
});

router.post('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const rawKind = clampStr(req.body?.kind, 20).toLowerCase();
    const kindFilter =
      rawKind === 'mention' || rawKind === 'reply' || rawKind === 'assignment'
        ? rawKind
        : '';

    const now = new Date();
    const condition = kindFilter
      ? and(
          buildRecipientCondition(caller),
          eq(userNotifications.isRead, false),
          eq(userNotifications.kind, kindFilter)
        )
      : and(buildRecipientCondition(caller), eq(userNotifications.isRead, false));

    const updated = await db
      .update(userNotifications)
      .set({ isRead: true, readAt: now })
      .where(condition)
      .returning({ id: userNotifications.id });

    broadcastDbEvent(['userNotifications'], {
      senderUid: caller.uid,
      scope: {
        targetUids: [caller.uid],
        targetEmails: [normalizeGmail(caller.email)],
      },
    });

    return res.json({ updatedCount: updated.length });
  } catch (err) {
    return handleDbError(res, err, 'Failed to mark notifications as read.');
  }
});

// =========================================================================
// Super Admin Backup & Disaster Recovery (Full 29-Table Export & Restore)
// =========================================================================

const BACKUP_DRIZZLE_TABLES = {
  users,
  staffRoles,
  accessPolicies,
  counters,
  agents,
  parties,
  items,
  pricelists,
  orders,
  tickets,
  packingSlips,
  packingAllocations,
  baleMovements,
  masters,
  vendors,
  purchaseOrders,
  purchases,
  manufacturingUnits,
  looms,
  loomProductionLogs,
  warpBeams,
  dutyAssignments,
  attendanceRecords,
  taskLists,
  tasks,
  operationChats,
  inboxReadReceipts,
  reportPresets,
  auditLogs,
} as const;

type BackupDrizzleTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function appendServerAuditEntryTx(
  tx: BackupDrizzleTx,
  caller: CallerIdentity,
  opts: {
    module: string;
    action: string;
    severity: 'info' | 'warning' | 'critical';
    entityType: string;
    entityId: string;
    entityRef: string;
    summary: string;
    reason: string;
    changes?: Array<{ field: string; before: string; after: string }>;
  }
) {
  const headRows = await tx
    .select()
    .from(counters)
    .where(eq(counters.id, 'auditChainHead'))
    .for('update')
    .limit(1);
  const latestAuditRows = await tx
    .select({ seqNumber: auditLogs.seqNumber, entryHash: auditLogs.entryHash })
    .from(auditLogs)
    .orderBy(desc(auditLogs.seqNumber))
    .limit(1);

  const head = headRows[0];
  const latestAudit = latestAuditRows[0];

  let seqNumber =
    head && typeof head.nextSeq === 'number' && head.nextSeq >= 2
      ? Math.floor(head.nextSeq)
      : 1;
  let prevHash =
    head && /^[a-f0-9]{64}$/.test(head.lastHash)
      ? head.lastHash
      : GENESIS_AUDIT_HASH;

  if (latestAudit && latestAudit.seqNumber >= seqNumber) {
    seqNumber = latestAudit.seqNumber + 1;
    prevHash = /^[a-f0-9]{64}$/.test(latestAudit.entryHash)
      ? latestAudit.entryHash
      : GENESIS_AUDIT_HASH;
  }

  const auditId = `aud_${String(seqNumber).padStart(6, '0')}_${crypto
    .randomBytes(5)
    .toString('hex')}`;
  const auditNumber = formatAuditNumber(seqNumber);
  const createdAtIso = new Date().toISOString();

  const payload = {
    id: auditId,
    auditNumber,
    seqNumber,
    module: clampStr(opts.module, 60, 'Backup & Recovery'),
    action: clampStr(opts.action, 40, 'BACKUP'),
    severity: opts.severity,
    entityType: clampStr(opts.entityType, 60, 'Database Backup'),
    entityId: clampStr(opts.entityId, 128),
    entityRef: clampStr(opts.entityRef, 120),
    summary: clampStr(opts.summary, 320),
    reason: clampStr(opts.reason, 400),
    changes: (opts.changes || []).slice(0, 30).map((c) => ({
      field: clampStr(c.field, 80),
      before: clampStr(c.before, 220),
      after: clampStr(c.after, 220),
    })),
    actorUid: caller.uid,
    actorName: caller.displayName,
    actorEmail: caller.email,
    actorRole: caller.role,
    prevHash,
    createdAtIso,
  };

  const entryHash = computeAuditSha256(payload);
  const now = new Date();

  await tx.insert(auditLogs).values({
    ...payload,
    entryHash,
    createdAt: now,
  });

  await tx
    .insert(counters)
    .values({
      id: 'auditChainHead',
      nextSeq: seqNumber + 1,
      prefix: 'AUD',
      lastHash: entryHash,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: counters.id,
      set: {
        nextSeq: seqNumber + 1,
        lastHash: entryHash,
        updatedAt: now,
      },
    });
}

function sanitizeRowForBackupTable(
  tableKey: BackupTableKey,
  raw: Record<string, unknown>,
  validAgentIds: Set<string>
): Record<string, unknown> | null {
  const table = BACKUP_DRIZZLE_TABLES[tableKey];
  const cols = getTableColumns(table) as Record<
    string,
    { dataType: string; notNull: boolean; hasDefault: boolean }
  >;
  const pkCol = tableKey === 'users' ? 'uid' : 'id';
  const pkVal = clampStr(raw[pkCol], 256);
  if (!pkVal) return null;

  const out: Record<string, unknown> = {};
  for (const [colName, colMeta] of Object.entries(cols)) {
    const val = raw[colName];

    if (tableKey === 'parties' && colName === 'agentId') {
      const candidate = typeof val === 'string' ? val.trim() : '';
      out[colName] = candidate && validAgentIds.has(candidate) ? candidate : null;
      continue;
    }

    if (colMeta.dataType === 'date') {
      if (val === null || val === undefined || val === '') {
        out[colName] = colMeta.notNull ? new Date() : null;
      } else {
        out[colName] = toDateOrNow(val);
      }
      continue;
    }

    if (colMeta.dataType === 'boolean') {
      if (val === undefined) {
        if (!colMeta.hasDefault) out[colName] = false;
      } else {
        out[colName] = Boolean(val);
      }
      continue;
    }

    if (colMeta.dataType === 'number') {
      if (val === undefined || val === null || val === '') {
        if (!colMeta.hasDefault) out[colName] = 0;
      } else {
        out[colName] = toNum(val, 0);
      }
      continue;
    }

    if (colMeta.dataType === 'json') {
      if (val !== undefined && val !== null && typeof val === 'object') {
        out[colName] = val;
      } else if (!colMeta.hasDefault) {
        out[colName] = [];
      }
      continue;
    }

    // String / text column
    if (val === undefined || val === null) {
      if (colName === pkCol) {
        out[colName] = pkVal;
      } else if (!colMeta.hasDefault) {
        out[colName] = colMeta.notNull ? '' : null;
      }
    } else {
      out[colName] = String(val);
    }
  }

  out[pkCol] = pkVal;
  return out;
}

router.get('/backup/export', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);

    const silent = String(req.query.silent || '') === '1';
    const exportFormat = clampStr(req.query.format, 24, 'json').toLowerCase();

    const rawTables = await db.transaction(async (tx) => {
      const entries = await Promise.all(
        BACKUP_TABLE_KEYS.map(async (key) => {
          const table = BACKUP_DRIZZLE_TABLES[key];
          const rows = await tx.select().from(table);
          return [key, rows] as const;
        })
      );
      const map = {} as BackupTablesPayload;
      for (const [key, rows] of entries) {
        map[key] = rows as unknown as Record<string, unknown>[];
      }
      return map;
    });

    // Normalize Date objects -> ISO strings before computing deterministic SHA-256
    const normalizedTables = JSON.parse(
      JSON.stringify(rawTables)
    ) as BackupTablesPayload;
    const canonicalJson = canonicalizeBackupTablesJson(normalizedTables);
    const checksumSha256 = crypto
      .createHash('sha256')
      .update(canonicalJson, 'utf8')
      .digest('hex');

    const { counts, totalRecords } = computeBackupCounts(normalizedTables);
    const exportedAt = new Date().toISOString();

    if (!silent) {
      try {
        await db.transaction(async (tx) => {
          await appendServerAuditEntryTx(tx, caller, {
            module: 'Backup & Recovery',
            action: 'EXPORT',
            severity: 'info',
            entityType: 'Full ERP Backup',
            entityId: checksumSha256.slice(0, 16),
            entityRef: `${exportFormat.toUpperCase()} Snapshot`,
            summary: `Super Admin downloaded full ERP backup (${exportFormat.toUpperCase()}, ${totalRecords.toLocaleString()} records across ${BACKUP_TABLE_KEYS.length} tables).`,
            reason: 'Manual Super Admin disaster recovery export',
            changes: [
              { field: 'Format', before: '—', after: exportFormat.toUpperCase() },
              { field: 'Total Records', before: '—', after: String(totalRecords) },
              { field: 'SHA-256 Checksum', before: '—', after: checksumSha256.slice(0, 16) },
            ],
          });
        });
        broadcastDbEvent(['auditLogs'], { scope: { staffOnly: true } });
      } catch (auditErr) {
        console.warn('Backup export audit log warning:', auditErr);
      }
    }

    const archive: BackupArchive = {
      formatVersion: BACKUP_FORMAT_VERSION,
      appName: 'Thakur Handloom OrderBook',
      exportedAt,
      exportedByEmail: caller.email,
      exportedByName: caller.displayName,
      checksumSha256,
      totalRecords,
      counts,
      tables: normalizedTables,
    };

    res.setHeader('Cache-Control', 'no-store');
    return res.json(archive);
  } catch (err) {
    return handleDbError(res, err, 'Failed to export database backup.');
  }
});

router.post('/backup/restore', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);

    const body = (req.body || {}) as {
      archive?: Partial<BackupArchive>;
      mode?: string;
      reason?: string;
      confirmPhrase?: string;
    };

    const mode: BackupRestoreMode = body.mode === 'replace' ? 'replace' : 'merge';
    const reason = clampStr(body.reason, 400);
    if (reason.length < 4) {
      throw new HttpError(400, 'Please provide a brief audit reason for restoring this backup.');
    }
    if (mode === 'replace' && clampStr(body.confirmPhrase, 32).toUpperCase() !== 'RESTORE') {
      throw new HttpError(
        400,
        'Full Replace restore requires typing RESTORE in the confirmation box.'
      );
    }

    const archive = body.archive;
    if (!archive || typeof archive !== 'object') {
      throw new HttpError(400, 'Missing backup archive payload.');
    }
    if (archive.formatVersion !== BACKUP_FORMAT_VERSION) {
      throw new HttpError(
        400,
        `Unsupported backup format version. Expected ${BACKUP_FORMAT_VERSION}.`
      );
    }
    if (!archive.tables || typeof archive.tables !== 'object') {
      throw new HttpError(400, 'Backup archive is missing table data.');
    }

    const canonicalJson = canonicalizeBackupTablesJson(archive.tables);
    const computedChecksum = crypto
      .createHash('sha256')
      .update(canonicalJson, 'utf8')
      .digest('hex');

    if (
      typeof archive.checksumSha256 === 'string' &&
      archive.checksumSha256.trim().length > 0 &&
      archive.checksumSha256.trim().toLowerCase() !== computedChecksum
    ) {
      throw new HttpError(
        400,
        'Backup checksum verification failed. The file may be corrupted or modified.'
      );
    }

    const restoredCounts = {} as Record<BackupTableKey, number>;
    let totalRestored = 0;

    await db.transaction(async (tx) => {
      // Capture current Super Admin user record so a Full Replace can never lock them out
      const existingCallerUsers = await tx
        .select()
        .from(users)
        .where(eq(users.uid, caller.uid))
        .limit(1);
      const preservedCallerUser = existingCallerUsers[0] || null;

      // In Full Replace mode, clear tables in reverse FK dependency order
      if (mode === 'replace') {
        const reverseKeys = [...BACKUP_TABLE_KEYS].reverse();
        for (const key of reverseKeys) {
          await tx.delete(BACKUP_DRIZZLE_TABLES[key]);
        }
      }

      // Build valid agent ID set so parties.agentId FK is guaranteed safe
      const validAgentIds = new Set<string>();
      const incomingAgents = Array.isArray(archive.tables!.agents)
        ? archive.tables!.agents
        : [];
      for (const row of incomingAgents) {
        if (row && typeof row === 'object') {
          const aid = clampStr((row as Record<string, unknown>).id, 256);
          if (aid) validAgentIds.add(aid);
        }
      }
      if (mode === 'merge') {
        const existingAgents = await tx.select({ id: agents.id }).from(agents);
        for (const a of existingAgents) validAgentIds.add(a.id);
      }

      for (const key of BACKUP_TABLE_KEYS) {
        const rawRows = Array.isArray(archive.tables![key])
          ? archive.tables![key]!
          : [];
        const table = BACKUP_DRIZZLE_TABLES[key];
        const pkCol = key === 'users' ? 'uid' : 'id';
        let restoredForTable = 0;

        for (const item of rawRows) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
          const sanitized = sanitizeRowForBackupTable(
            key,
            item as Record<string, unknown>,
            validAgentIds
          );
          if (!sanitized) continue;

          const rowId = String(sanitized[pkCol]);

          // Handle secondary unique indexes safely in merge mode
          if (mode === 'merge') {
            if (key === 'auditLogs') {
              await tx
                .insert(auditLogs)
                .values(sanitized as typeof auditLogs.$inferInsert)
                .onConflictDoNothing();
              restoredForTable += 1;
              continue;
            }
            if (key === 'staffRoles' && typeof sanitized.email === 'string') {
              await tx
                .delete(staffRoles)
                .where(
                  and(eq(staffRoles.email, sanitized.email), ne(staffRoles.id, rowId))
                );
            } else if (
              key === 'attendanceRecords' &&
              typeof sanitized.workerId === 'string' &&
              typeof sanitized.attendanceDate === 'string'
            ) {
              await tx
                .delete(attendanceRecords)
                .where(
                  and(
                    eq(attendanceRecords.workerId, sanitized.workerId),
                    eq(attendanceRecords.attendanceDate, sanitized.attendanceDate),
                    ne(attendanceRecords.id, rowId)
                  )
                );
            } else if (
              key === 'operationChats' &&
              typeof sanitized.chatNumber === 'string'
            ) {
              await tx
                .delete(operationChats)
                .where(
                  and(
                    eq(operationChats.chatNumber, sanitized.chatNumber),
                    ne(operationChats.id, rowId)
                  )
                );
            } else if (
              key === 'inboxReadReceipts' &&
              typeof sanitized.threadKey === 'string' &&
              typeof sanitized.readerUid === 'string'
            ) {
              await tx
                .delete(inboxReadReceipts)
                .where(
                  and(
                    eq(inboxReadReceipts.threadKey, sanitized.threadKey),
                    eq(inboxReadReceipts.readerUid, sanitized.readerUid),
                    ne(inboxReadReceipts.id, rowId)
                  )
                );
            }
          }

          const updateSet: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(sanitized)) {
            if (k !== pkCol) updateSet[k] = v;
          }

          const pkTarget = key === 'users' ? users.uid : (table as typeof orders).id;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (tx.insert(table as any).values(sanitized as any) as any).onConflictDoUpdate({
            target: pkTarget,
            set: updateSet,
          });
          restoredForTable += 1;
        }

        restoredCounts[key] = restoredForTable;
        totalRestored += restoredForTable;
      }

      // Guarantee the active Super Admin account stays present after Full Replace
      if (preservedCallerUser) {
        const checkCaller = await tx
          .select({ uid: users.uid })
          .from(users)
          .where(eq(users.uid, caller.uid))
          .limit(1);
        if (checkCaller.length === 0) {
          await tx
            .insert(users)
            .values(preservedCallerUser)
            .onConflictDoNothing();
        }
      }

      // Record an immutable SHA-256 hash-chained audit trail entry for the restore
      await appendServerAuditEntryTx(tx, caller, {
        module: 'Backup & Recovery',
        action: mode === 'replace' ? 'RESTORE_REPLACE' : 'RESTORE_MERGE',
        severity: mode === 'replace' ? 'critical' : 'warning',
        entityType: 'Full ERP Restore',
        entityId: computedChecksum.slice(0, 16),
        entityRef:
          mode === 'replace' ? 'Full Replace Restore' : 'Merge & Upsert Restore',
        summary: `Super Admin restored ${totalRestored.toLocaleString()} ERP records (${
          mode === 'replace' ? 'Full Replace' : 'Merge & Upsert'
        }) from backup dated ${clampStr(archive.exportedAt, 40, 'unknown')}.`,
        reason,
        changes: [
          {
            field: 'Restore Mode',
            before: 'Live Cloud SQL',
            after: mode === 'replace' ? 'Full Replace' : 'Merge & Upsert',
          },
          {
            field: 'Records Processed',
            before: '—',
            after: String(totalRestored),
          },
          {
            field: 'Backup Checksum',
            before: '—',
            after: computedChecksum.slice(0, 16),
          },
        ],
      });
    });

    broadcastDbEvent(['*']);

    return res.json({
      ok: true,
      mode,
      restoredAt: new Date().toISOString(),
      totalRestored,
      counts: restoredCounts,
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to restore database backup.');
  }
});

// =========================================================================
// Shareable Direct Party Sales Order Requirement Links (Staff Management)
// =========================================================================

function formatOrderShareLinkRow(row: typeof orderShareLinks.$inferSelect) {
  const nowMs = Date.now();
  const expMs = new Date(row.expiresAt).getTime();
  const status: 'Active' | 'Expired' | 'Revoked' = row.revoked
    ? 'Revoked'
    : expMs <= nowMs
      ? 'Expired'
      : 'Active';
  return {
    id: row.id,
    token: row.token,
    partyId: row.partyId,
    partyName: row.partyName,
    partyCode: row.partyCode,
    partyCity: row.partyCity,
    noteForParty: row.noteForParty,
    hideRates: row.hideRates,
    expiresAt: new Date(row.expiresAt).toISOString(),
    revoked: row.revoked,
    revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
    revokedByName: row.revokedByName || '',
    revokedByEmail: row.revokedByEmail || '',
    submissionCount: row.submissionCount,
    lastSubmittedAt: row.lastSubmittedAt ? new Date(row.lastSubmittedAt).toISOString() : null,
    lastOrderNumber: row.lastOrderNumber || '',
    createdByUid: row.createdByUid || '',
    createdByName: row.createdByName || '',
    createdByEmail: row.createdByEmail || '',
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    status,
  };
}

router.get('/order-share-links', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    if (!caller.isStaff) {
      throw new HttpError(403, 'Only mill staff can manage shared Sales Order links.');
    }
    const rows = await db
      .select()
      .from(orderShareLinks)
      .orderBy(desc(orderShareLinks.createdAt))
      .limit(200);
    return res.json(rows.map(formatOrderShareLinkRow));
  } catch (err) {
    return handleDbError(res, err, 'Failed to fetch shared order links.');
  }
});

router.post('/order-share-links', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    if (!caller.isStaff) {
      throw new HttpError(403, 'Only mill staff can generate shared Sales Order links.');
    }

    const body = (req.body || {}) as {
      partyId?: string;
      expiresInDays?: number;
      expiresAtIso?: string;
      noteForParty?: string;
    };

    const partyId = clampStr(body.partyId, 128);
    if (!partyId) {
      throw new HttpError(400, 'Please select a party for this share link.');
    }

    const partyRows = await db
      .select()
      .from(parties)
      .where(eq(parties.id, partyId))
      .limit(1);

    const party = partyRows[0];
    if (!party) {
      throw new HttpError(404, 'Selected party not found.');
    }
    const partyStatus = normalizePartyAccountStatus(party.accountStatus);
    if (partyStatus === 'Suspended' || partyStatus === 'Inactive') {
      throw new HttpError(
        400,
        `Cannot create a share link for ${party.name} because the account is ${partyStatus}.`
      );
    }

    const now = new Date();
    let expiresAt: Date;
    if (body.expiresAtIso && typeof body.expiresAtIso === 'string' && body.expiresAtIso.trim()) {
      const parsed = new Date(body.expiresAtIso.trim());
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= now.getTime()) {
        throw new HttpError(400, 'Expiry date must be in the future.');
      }
      const maxFutureMs = now.getTime() + 90 * 24 * 60 * 60 * 1000;
      expiresAt = new Date(Math.min(parsed.getTime(), maxFutureMs));
    } else {
      const days = Math.min(90, Math.max(1, Math.round(toNum(body.expiresInDays, 7))));
      expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    }

    const noteForParty = clampStr(body.noteForParty, 300);
    const id = makeSafeId('osl');
    const token = crypto.randomBytes(32).toString('base64url');

    const [created] = await db
      .insert(orderShareLinks)
      .values({
        id,
        token,
        partyId: party.id,
        partyName: formatPartyDisplayName(party.name, party.cityCode),
        partyCode: party.code || '',
        partyCity: party.city || '',
        noteForParty,
        hideRates: true,
        expiresAt,
        revoked: false,
        submissionCount: 0,
        lastOrderNumber: '',
        createdByUid: caller.uid,
        createdByName: caller.displayName,
        createdByEmail: caller.email,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    broadcastDbEvent(['orderShareLinks']);
    return res.status(201).json(formatOrderShareLinkRow(created));
  } catch (err) {
    return handleDbError(res, err, 'Failed to generate shared order link.');
  }
});

router.post('/order-share-links/:id/revoke', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    if (!caller.isStaff) {
      throw new HttpError(403, 'Only mill staff can revoke shared Sales Order links.');
    }
    const id = clampStr(req.params.id, 128);
    if (!id) throw new HttpError(400, 'Link ID is required.');

    const existing = await db
      .select()
      .from(orderShareLinks)
      .where(eq(orderShareLinks.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new HttpError(404, 'Shared link not found.');
    }

    const now = new Date();
    const [updated] = await db
      .update(orderShareLinks)
      .set({
        revoked: true,
        revokedAt: now,
        revokedByName: caller.displayName,
        revokedByEmail: caller.email,
        updatedAt: now,
      })
      .where(eq(orderShareLinks.id, id))
      .returning();

    broadcastDbEvent(['orderShareLinks']);
    return res.json(formatOrderShareLinkRow(updated));
  } catch (err) {
    return handleDbError(res, err, 'Failed to revoke shared order link.');
  }
});

router.delete('/order-share-links/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    if (!caller.isStaff) {
      throw new HttpError(403, 'Only mill staff can delete shared Sales Order links.');
    }
    const id = clampStr(req.params.id, 128);
    if (!id) throw new HttpError(400, 'Link ID is required.');

    await db.delete(orderShareLinks).where(eq(orderShareLinks.id, id));
    broadcastDbEvent(['orderShareLinks']);
    return res.json({ deleted: true });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete shared order link.');
  }
});

// =========================================================================
// Tawk.to Live Support Integration Settings (Super Admin Configurable)
// =========================================================================

function formatTawkSettingsRow(
  row: typeof tawkIntegrationSettings.$inferSelect | undefined,
  includeAuditMeta: boolean
): TawkIntegrationSettings {
  if (!row) {
    return { ...DEFAULT_TAWK_INTEGRATION_SETTINGS };
  }
  return {
    id: row.id,
    enabled: Boolean(row.enabled),
    propertyId: String(row.propertyId || '').trim(),
    widgetId: String(row.widgetId || '').trim(),
    enableClientPortals: row.enableClientPortals !== false,
    enablePublicOrderForm: row.enablePublicOrderForm !== false,
    autoIdentify: row.autoIdentify !== false,
    defaultTags: sanitizeTawkTags(row.defaultTags),
    ...(includeAuditMeta
      ? {
          updatedByName: row.updatedByName || '',
          updatedByEmail: row.updatedByEmail || '',
          updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
        }
      : {}),
  };
}

router.get('/integrations/tawk', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const rows = await db
      .select()
      .from(tawkIntegrationSettings)
      .where(eq(tawkIntegrationSettings.id, 'default'))
      .limit(1);

    const isSuperAdmin = caller.role === 'super_admin';
    return res.json(formatTawkSettingsRow(rows[0], isSuperAdmin));
  } catch (err) {
    return handleDbError(res, err, 'Failed to load Tawk.to Live Support settings.');
  }
});

router.put('/integrations/tawk', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    if (caller.role !== 'super_admin') {
      throw new HttpError(
        403,
        'Only Super Admin can configure Tawk.to Live Support settings.'
      );
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const enabled = Boolean(body.enabled);
    const propertyId = clampStr(body.propertyId, 64);
    const widgetId = clampStr(body.widgetId, 64);
    const enableClientPortals = body.enableClientPortals !== false;
    const enablePublicOrderForm = body.enablePublicOrderForm !== false;
    const autoIdentify = body.autoIdentify !== false;
    const defaultTags = sanitizeTawkTags(body.defaultTags);

    if (propertyId && !isValidTawkPropertyId(propertyId)) {
      throw new HttpError(
        400,
        'Invalid Tawk.to Property ID. Expected a 24-character hexadecimal ID from your Tawk.to dashboard.'
      );
    }
    if (widgetId && !isValidTawkWidgetId(widgetId)) {
      throw new HttpError(
        400,
        'Invalid Tawk.to Widget ID. Expected 4 to 40 alphanumeric characters (for example, default or 1h...).'
      );
    }
    if (enabled && (!propertyId || !widgetId)) {
      throw new HttpError(
        400,
        'Both Property ID and Widget ID are required before enabling Tawk.to Live Support.'
      );
    }

    const now = new Date();
    const [saved] = await db
      .insert(tawkIntegrationSettings)
      .values({
        id: 'default',
        enabled,
        propertyId,
        widgetId,
        enableClientPortals,
        enablePublicOrderForm,
        autoIdentify,
        defaultTags,
        updatedByName: caller.displayName,
        updatedByEmail: caller.email,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: tawkIntegrationSettings.id,
        set: {
          enabled,
          propertyId,
          widgetId,
          enableClientPortals,
          enablePublicOrderForm,
          autoIdentify,
          defaultTags,
          updatedByName: caller.displayName,
          updatedByEmail: caller.email,
          updatedAt: now,
        },
      })
      .returning();

    broadcastDbEvent(['tawkSettings']);
    return res.json(formatTawkSettingsRow(saved, true));
  } catch (err) {
    return handleDbError(res, err, 'Failed to save Tawk.to Live Support settings.');
  }
});

// =========================================================================
// Admin Security & Protection Status + AES-256-GCM Encrypted Secret Vault
// =========================================================================

function isRealEnvSecret(envName: string): boolean {
  const val = (process.env[envName] || '').trim();
  if (!val) return false;
  if (val.startsWith('MY_') || val.startsWith('YOUR_')) return false;
  return true;
}

router.get('/security/status', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);

    const [masterRows, storedSecrets] = await Promise.all([
      db
        .select({
          category: masters.category,
          status: masters.status,
          attendancePinSet: masters.attendancePinSet,
        })
        .from(masters),
      db
        .select({
          keyId: encryptedIntegrationSecrets.keyId,
          label: encryptedIntegrationSecrets.label,
          maskedHint: encryptedIntegrationSecrets.maskedHint,
          keyMode: encryptedIntegrationSecrets.keyMode,
          updatedByName: encryptedIntegrationSecrets.updatedByName,
          updatedByEmail: encryptedIntegrationSecrets.updatedByEmail,
          updatedAt: encryptedIntegrationSecrets.updatedAt,
        })
        .from(encryptedIntegrationSecrets),
    ]);

    const activeWorkforce = masterRows.filter(
      (m) => m.status !== 'Inactive' && m.category !== 'Client' && m.category !== 'Transport'
    );
    const workersWithHashedPin = activeWorkforce.filter((m) => Boolean(m.attendancePinSet)).length;
    const workersUsingPhoneFallback = Math.max(0, activeWorkforce.length - workersWithHashedPin);

    const encryptionPosture = getEncryptionPosture();
    const otplessConfigured =
      isRealEnvSecret('OTPLESS_APP_ID') &&
      isRealEnvSecret('OTPLESS_CLIENT_ID') &&
      isRealEnvSecret('OTPLESS_CLIENT_SECRET');
    const metaWaConfigured =
      isRealEnvSecret('WHATSAPP_ACCESS_TOKEN') &&
      isRealEnvSecret('WHATSAPP_PHONE_NUMBER_ID');

    const apiKeys = [
      {
        id: 'gemini_api',
        name: 'Gemini AI API Key',
        envVars: 'GEMINI_API_KEY',
        configured: isRealEnvSecret('GEMINI_API_KEY'),
        required: false,
        storageLocation: 'Server Environment Only',
        note: isRealEnvSecret('GEMINI_API_KEY')
          ? 'Loaded on Express server only; protected by per-user rate limit (25 req / 5m).'
          : 'Not set yet. Add GEMINI_API_KEY in Settings → Secrets to enable AI Quick Entry & Client Chat.',
      },
      {
        id: 'otpless_wa_auth',
        name: 'OTPLess WhatsApp Sign-In',
        envVars: 'OTPLESS_APP_ID · OTPLESS_CLIENT_ID · OTPLESS_CLIENT_SECRET',
        configured: otplessConfigured,
        required: false,
        storageLocation: 'Server Environment Only',
        note: otplessConfigured
          ? 'Client ID and Secret stay strictly server-side; verified tokens mint 12h memory-only sessions.'
          : 'Not configured yet. Add the 3 OTPLess keys in Settings → Secrets to activate WhatsApp Sign-In.',
      },
      {
        id: 'meta_whatsapp_cloud',
        name: 'Meta WhatsApp Cloud API',
        envVars: 'WHATSAPP_ACCESS_TOKEN · WHATSAPP_PHONE_NUMBER_ID',
        configured: metaWaConfigured,
        required: false,
        storageLocation: 'Server Environment Only',
        note: metaWaConfigured
          ? 'Restricted strictly to Mill Staff roles with 20 msg / 10m burst throttling.'
          : 'Optional — only needed if sending automated background PDF vouchers via Meta Cloud API.',
      },
      {
        id: 'cloud_sql_db',
        name: 'Cloud SQL PostgreSQL Credentials',
        envVars: 'SQL_PASSWORD',
        configured: isRealEnvSecret('SQL_PASSWORD'),
        required: true,
        storageLocation: 'Server Environment Only',
        note: 'Parameterized Drizzle ORM queries exclusively; database credentials never reach the browser.',
      },
      {
        id: 'session_signing',
        name: 'WhatsApp Session Signing Key',
        envVars: 'SESSION_SIGNING_SECRET',
        configured: isRealEnvSecret('SESSION_SIGNING_SECRET'),
        required: false,
        storageLocation: isRealEnvSecret('SESSION_SIGNING_SECRET')
          ? 'Server Environment Only'
          : 'Process Memory (Random 256-bit Fallback)',
        note: isRealEnvSecret('SESSION_SIGNING_SECRET')
          ? 'Persistent HMAC-SHA256 key configured for 12-hour signed WhatsApp sessions.'
          : 'Using a fresh 256-bit random key per server start; set SESSION_SIGNING_SECRET to survive restarts.',
      },
      {
        id: 'vault_master_key',
        name: 'Encrypted Secret Vault Master Key',
        envVars: 'ENCRYPTION_MASTER_KEY',
        configured: encryptionPosture.masterKeyConfigured,
        required: false,
        storageLocation: encryptionPosture.masterKeyConfigured
          ? 'Server Environment Only (AES-256-GCM)'
          : 'Preview Memory Fallback (AES-256-GCM)',
        note: encryptionPosture.masterKeyConfigured
          ? 'Persistent AES-256-GCM key active for encrypting stored integration secrets in PostgreSQL.'
          : 'Set ENCRYPTION_MASTER_KEY (32+ chars) in Settings → Secrets so encrypted vault keys persist across restarts.',
      },
    ];

    const secretRowById = new Map(storedSecrets.map((s) => [s.keyId, s]));
    const vaultSecrets = INTEGRATION_SECRET_SLOTS.map((slot) => {
      const saved = secretRowById.get(slot.keyId);
      return {
        keyId: slot.keyId,
        label: slot.label,
        description: slot.description,
        placeholder: slot.placeholder,
        configured: Boolean(saved),
        maskedHint: saved?.maskedHint || '',
        keyMode: saved?.keyMode || '',
        updatedByName: saved?.updatedByName || '',
        updatedByEmail: saved?.updatedByEmail || '',
        updatedAt: saved?.updatedAt ? new Date(saved.updatedAt).toISOString() : '',
      };
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      checkedAtIso: new Date().toISOString(),
      isSuperAdmin: caller.isSuperAdmin,
      apiKeys,
      rateLimiting: getRateLimiterTelemetry(),
      credentials: {
        authModes: [
          'Google Sign-In (Firebase OAuth — zero local passwords)',
          'WhatsApp Sign-In (OTPLess server verification + HMAC-SHA256 memory token)',
          'Workforce Staff Code + Salted scrypt Attendance PIN',
        ],
        passwordsStoredInDb: 0,
        pinHashAlgorithm: 'scrypt (N=16384, r=8, p=1, 16-byte random salt, constant-time verify)',
        totalActiveWorkers: activeWorkforce.length,
        workersWithHashedPin,
        workersUsingPhoneFallback,
      },
      encryption: {
        algorithm: encryptionPosture.algorithm,
        masterKeyConfigured: encryptionPosture.masterKeyConfigured,
        keyMode: encryptionPosture.keyMode,
        httpSecurityHeaders: [
          'Express trust proxy (1 hop) — blocks spoofed IP rate-limit bypasses',
          'X-Content-Type-Options: nosniff',
          'Referrer-Policy: strict-origin-when-cross-origin',
          'Permissions-Policy: camera=(), microphone=(), geolocation=()',
          'Strict-Transport-Security (HTTPS HSTS) & X-Powered-By disabled',
        ],
      },
      vaultSecrets,
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to load security status.');
  }
});

router.put('/security/secrets/:keyId', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);

    const keyId = clampStr(req.params.keyId, 64);
    const slot = getAllowedSecretSlot(keyId);
    if (!slot) {
      throw new HttpError(400, 'Unknown integration secret slot.');
    }

    const rawSecret = typeof req.body?.secretValue === 'string' ? req.body.secretValue.trim() : '';
    if (rawSecret.length < 6 || rawSecret.length > 512) {
      throw new HttpError(400, 'Secret value must be between 6 and 512 characters.');
    }

    const encrypted = encryptSecretValue(rawSecret, slot.keyId);
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .insert(encryptedIntegrationSecrets)
        .values({
          keyId: slot.keyId,
          label: slot.label,
          ciphertext: encrypted.ciphertext,
          maskedHint: encrypted.maskedHint,
          keyMode: encrypted.keyMode,
          updatedByUid: caller.uid,
          updatedByEmail: caller.email,
          updatedByName: caller.displayName,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: encryptedIntegrationSecrets.keyId,
          set: {
            label: slot.label,
            ciphertext: encrypted.ciphertext,
            maskedHint: encrypted.maskedHint,
            keyMode: encrypted.keyMode,
            updatedByUid: caller.uid,
            updatedByEmail: caller.email,
            updatedByName: caller.displayName,
            updatedAt: now,
          },
        });

      await appendServerAuditEntryTx(tx, caller, {
        module: 'Security & Protection',
        action: 'UPDATE',
        severity: 'warning',
        entityType: 'Encrypted Integration Secret',
        entityId: slot.keyId,
        entityRef: slot.label,
        summary: `Super Admin encrypted and saved "${slot.label}" (${encrypted.maskedHint}) using AES-256-GCM.`,
        reason: 'Encrypted integration key rotation',
      });
    });

    broadcastDbEvent(['auditLogs'], { scope: { staffOnly: true } });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      keyId: slot.keyId,
      label: slot.label,
      configured: true,
      maskedHint: encrypted.maskedHint,
      keyMode: encrypted.keyMode,
      updatedByName: caller.displayName,
      updatedByEmail: caller.email,
      updatedAt: now.toISOString(),
    });
  } catch (err) {
    return handleDbError(res, err, 'Failed to encrypt and save integration secret.');
  }
});

router.delete('/security/secrets/:keyId', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertSuperAdmin(caller);

    const keyId = clampStr(req.params.keyId, 64);
    const slot = getAllowedSecretSlot(keyId);
    if (!slot) {
      throw new HttpError(400, 'Unknown integration secret slot.');
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(encryptedIntegrationSecrets)
        .where(eq(encryptedIntegrationSecrets.keyId, slot.keyId));

      await appendServerAuditEntryTx(tx, caller, {
        module: 'Security & Protection',
        action: 'DELETE',
        severity: 'warning',
        entityType: 'Encrypted Integration Secret',
        entityId: slot.keyId,
        entityRef: slot.label,
        summary: `Super Admin removed stored encrypted secret "${slot.label}".`,
        reason: 'Encrypted integration key cleared',
      });
    });

    broadcastDbEvent(['auditLogs'], { scope: { staffOnly: true } });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ deleted: true, keyId: slot.keyId });
  } catch (err) {
    return handleDbError(res, err, 'Failed to remove stored integration secret.');
  }
});

// =========================================================================
// Automated Dispatch & Delay Alerts — Rules & Delivery Logs
// =========================================================================

const DEFAULT_WHATSAPP_DISPATCH_TEMPLATE =
  'Hello {{partyName}},\nDispatch Update from {{companyName}}\nRef: {{orderNumber}} ({{slipNumber}})\nBales: {{bales}} | Qty: {{dispatchedQty}}\nTransport: {{transport}}\nLR No: {{lrNumber}}\nStation: {{bookingStation}}\nThank you for your business.';

const DEFAULT_WHATSAPP_DELAY_TEMPLATE =
  'Hello {{partyName}},\nOrder Follow-Up from {{companyName}}\nOrder: {{orderNumber}}\nDue Date: {{dueDate}} ({{delayLabel}})\nPending Qty: {{pendingQty}}\nStatus: {{status}}\nOur dispatch desk is prioritizing your pending balance and will share LR details shortly.';

const DEFAULT_WHATSAPP_MILESTONE_TEMPLATE =
  'Hello {{partyName}},\nOrder Status Update from {{companyName}}\nOrder: {{orderNumber}}\nCurrent Status: {{status}}\nOrdered Qty: {{orderedQty}} | Dispatched: {{dispatchedQty}} | Pending: {{pendingQty}}\nDue Date: {{dueDate}}';

const ALLOWED_ALERT_TRIGGER_TYPES = new Set([
  'dispatch_packing',
  'delay_overdue',
  'order_milestone',
  'daily_digest',
]);
const ALLOWED_ALERT_CHANNELS = new Set(['gmail', 'whatsapp_copy']);
const ALLOWED_ALERT_RECIPIENTS = new Set(['party', 'agent', 'staff']);
const ALLOWED_ALERT_STATUSES = new Set(['sent', 'copied', 'failed']);

function buildDefaultDispatchAlertRulesResponse() {
  return {
    id: 'default',
    enableDispatchPacking: true,
    enableDelayOverdue: true,
    enableOrderMilestone: true,
    enableDailyDigest: true,
    gmailAutoSend: true,
    notifyParty: true,
    notifyAgent: true,
    notifyInternalStaff: true,
    internalStaffEmails: [BOOTSTRAPPED_ADMIN_EMAIL],
    overdueGraceDays: 0,
    stalePendingDays: 5,
    dailyDigestHour: 9,
    lastDigestDate: '',
    whatsappDispatchTemplate: DEFAULT_WHATSAPP_DISPATCH_TEMPLATE,
    whatsappDelayTemplate: DEFAULT_WHATSAPP_DELAY_TEMPLATE,
    whatsappMilestoneTemplate: DEFAULT_WHATSAPP_MILESTONE_TEMPLATE,
    updatedByName: '',
    updatedByEmail: '',
    updatedAt: '',
  };
}

function serializeDispatchAlertRulesRow(row: typeof dispatchAlertRules.$inferSelect) {
  const staffEmails = Array.isArray(row.internalStaffEmails)
    ? row.internalStaffEmails
        .map((e) => normalizeGmail(String(e || '')))
        .filter((e) => isValidEmailAddress(e))
    : [];
  return {
    id: row.id,
    enableDispatchPacking: Boolean(row.enableDispatchPacking),
    enableDelayOverdue: Boolean(row.enableDelayOverdue),
    enableOrderMilestone: Boolean(row.enableOrderMilestone),
    enableDailyDigest: Boolean(row.enableDailyDigest),
    gmailAutoSend: Boolean(row.gmailAutoSend),
    notifyParty: Boolean(row.notifyParty),
    notifyAgent: Boolean(row.notifyAgent),
    notifyInternalStaff: Boolean(row.notifyInternalStaff),
    internalStaffEmails:
      staffEmails.length > 0 ? staffEmails : [BOOTSTRAPPED_ADMIN_EMAIL],
    overdueGraceDays: Math.max(0, Math.min(30, Number(row.overdueGraceDays) || 0)),
    stalePendingDays: Math.max(1, Math.min(60, Number(row.stalePendingDays) || 5)),
    dailyDigestHour: Math.max(0, Math.min(23, Number(row.dailyDigestHour) || 9)),
    lastDigestDate: String(row.lastDigestDate || ''),
    whatsappDispatchTemplate:
      row.whatsappDispatchTemplate?.trim() || DEFAULT_WHATSAPP_DISPATCH_TEMPLATE,
    whatsappDelayTemplate:
      row.whatsappDelayTemplate?.trim() || DEFAULT_WHATSAPP_DELAY_TEMPLATE,
    whatsappMilestoneTemplate:
      row.whatsappMilestoneTemplate?.trim() || DEFAULT_WHATSAPP_MILESTONE_TEMPLATE,
    updatedByName: row.updatedByName || '',
    updatedByEmail: row.updatedByEmail || '',
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : '',
  };
}

function serializeDispatchAlertLogRow(row: typeof dispatchAlertLogs.$inferSelect) {
  return {
    id: row.id,
    dedupeKey: row.dedupeKey || '',
    triggerType: row.triggerType,
    channel: row.channel,
    recipientType: row.recipientType,
    recipientName: row.recipientName || '',
    recipientTarget: row.recipientTarget || '',
    entityType: row.entityType || '',
    entityId: row.entityId || '',
    entityRef: row.entityRef || '',
    partyName: row.partyName || '',
    subject: row.subject || '',
    messagePreview: row.messagePreview || '',
    status: row.status || 'sent',
    errorMessage: row.errorMessage || '',
    autoTriggered: Boolean(row.autoTriggered),
    triggeredByName: row.triggeredByName || '',
    triggeredByEmail: row.triggeredByEmail || '',
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
  };
}

router.get('/dispatch-alerts/rules', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const [row] = await db
      .select()
      .from(dispatchAlertRules)
      .where(eq(dispatchAlertRules.id, 'default'))
      .limit(1);
    if (!row) {
      return res.json(buildDefaultDispatchAlertRulesResponse());
    }
    return res.json(serializeDispatchAlertRulesRow(row));
  } catch (err) {
    return handleDbError(res, err, 'Failed to load dispatch alert rules.');
  }
});

router.put('/dispatch-alerts/rules', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertAdmin(caller);
    const body = (req.body || {}) as Record<string, unknown>;

    const rawStaffEmails = Array.isArray(body.internalStaffEmails)
      ? body.internalStaffEmails
      : [];
    const seenEmails = new Set<string>();
    const internalStaffEmails: string[] = [];
    for (const raw of rawStaffEmails) {
      const normalized = normalizeGmail(String(raw || ''));
      if (normalized && isValidEmailAddress(normalized) && !seenEmails.has(normalized)) {
        seenEmails.add(normalized);
        internalStaffEmails.push(normalized);
        if (internalStaffEmails.length >= 20) break;
      }
    }

    const overdueGraceDays = Math.max(
      0,
      Math.min(30, Math.round(Number(body.overdueGraceDays ?? 0) || 0))
    );
    const stalePendingDays = Math.max(
      1,
      Math.min(60, Math.round(Number(body.stalePendingDays ?? 5) || 5))
    );
    const dailyDigestHour = Math.max(
      0,
      Math.min(23, Math.round(Number(body.dailyDigestHour ?? 9) || 9))
    );

    const whatsappDispatchTemplate =
      clampStr(body.whatsappDispatchTemplate, 1200) || DEFAULT_WHATSAPP_DISPATCH_TEMPLATE;
    const whatsappDelayTemplate =
      clampStr(body.whatsappDelayTemplate, 1200) || DEFAULT_WHATSAPP_DELAY_TEMPLATE;
    const whatsappMilestoneTemplate =
      clampStr(body.whatsappMilestoneTemplate, 1200) || DEFAULT_WHATSAPP_MILESTONE_TEMPLATE;

    const now = new Date();
    const [existing] = await db
      .select({ lastDigestDate: dispatchAlertRules.lastDigestDate })
      .from(dispatchAlertRules)
      .where(eq(dispatchAlertRules.id, 'default'))
      .limit(1);

    const lastDigestDate =
      typeof body.lastDigestDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.lastDigestDate)
        ? body.lastDigestDate
        : existing?.lastDigestDate || '';

    const nextValues = {
      id: 'default',
      enableDispatchPacking: body.enableDispatchPacking !== false,
      enableDelayOverdue: body.enableDelayOverdue !== false,
      enableOrderMilestone: body.enableOrderMilestone !== false,
      enableDailyDigest: body.enableDailyDigest !== false,
      gmailAutoSend: body.gmailAutoSend !== false,
      notifyParty: body.notifyParty !== false,
      notifyAgent: body.notifyAgent !== false,
      notifyInternalStaff: body.notifyInternalStaff !== false,
      internalStaffEmails:
        internalStaffEmails.length > 0 ? internalStaffEmails : [BOOTSTRAPPED_ADMIN_EMAIL],
      overdueGraceDays,
      stalePendingDays,
      dailyDigestHour,
      lastDigestDate,
      whatsappDispatchTemplate,
      whatsappDelayTemplate,
      whatsappMilestoneTemplate,
      updatedByUid: caller.uid,
      updatedByName: caller.displayName,
      updatedByEmail: caller.email,
      updatedAt: now,
    };

    const [saved] = await db.transaction(async (tx) => {
      const result = await tx
        .insert(dispatchAlertRules)
        .values(nextValues)
        .onConflictDoUpdate({
          target: dispatchAlertRules.id,
          set: {
            enableDispatchPacking: nextValues.enableDispatchPacking,
            enableDelayOverdue: nextValues.enableDelayOverdue,
            enableOrderMilestone: nextValues.enableOrderMilestone,
            enableDailyDigest: nextValues.enableDailyDigest,
            gmailAutoSend: nextValues.gmailAutoSend,
            notifyParty: nextValues.notifyParty,
            notifyAgent: nextValues.notifyAgent,
            notifyInternalStaff: nextValues.notifyInternalStaff,
            internalStaffEmails: nextValues.internalStaffEmails,
            overdueGraceDays: nextValues.overdueGraceDays,
            stalePendingDays: nextValues.stalePendingDays,
            dailyDigestHour: nextValues.dailyDigestHour,
            lastDigestDate: nextValues.lastDigestDate,
            whatsappDispatchTemplate: nextValues.whatsappDispatchTemplate,
            whatsappDelayTemplate: nextValues.whatsappDelayTemplate,
            whatsappMilestoneTemplate: nextValues.whatsappMilestoneTemplate,
            updatedByUid: caller.uid,
            updatedByName: caller.displayName,
            updatedByEmail: caller.email,
            updatedAt: now,
          },
        })
        .returning();

      await appendServerAuditEntryTx(tx, caller, {
        module: 'Dispatch & Delay Alerts',
        action: 'UPDATE',
        severity: 'info',
        entityType: 'Dispatch Alert Rules',
        entityId: 'default',
        entityRef: 'Alert Automation Policy',
        summary: `Updated dispatch alert rules (Gmail Auto-Send: ${nextValues.gmailAutoSend ? 'ON' : 'OFF'}, Overdue Grace: ${nextValues.overdueGraceDays}d, Stale Pending: ${nextValues.stalePendingDays}d).`,
        reason: 'Dispatch alert automation policy updated',
      });

      return result;
    });

    broadcastDbEvent(['dispatchAlertRules', 'auditLogs'], { scope: { staffOnly: true } });
    return res.json(serializeDispatchAlertRulesRow(saved));
  } catch (err) {
    return handleDbError(res, err, 'Failed to save dispatch alert rules.');
  }
});

router.get('/dispatch-alerts/logs', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const limitParam = Math.max(
      1,
      Math.min(500, Math.round(Number(req.query.limit ?? 300) || 300))
    );
    const rows = await db
      .select()
      .from(dispatchAlertLogs)
      .orderBy(desc(dispatchAlertLogs.createdAt))
      .limit(limitParam);
    return res.json(rows.map(serializeDispatchAlertLogRow));
  } catch (err) {
    return handleDbError(res, err, 'Failed to load dispatch alert logs.');
  }
});

router.post('/dispatch-alerts/logs', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    assertStaff(caller);
    const body = (req.body || {}) as Record<string, unknown>;

    const triggerType = clampStr(body.triggerType, 40);
    if (!ALLOWED_ALERT_TRIGGER_TYPES.has(triggerType)) {
      throw new HttpError(400, 'Invalid alert trigger type.');
    }
    const channel = clampStr(body.channel, 32);
    if (!ALLOWED_ALERT_CHANNELS.has(channel)) {
      throw new HttpError(400, 'Invalid alert delivery channel.');
    }
    const recipientType = clampStr(body.recipientType, 24);
    if (!ALLOWED_ALERT_RECIPIENTS.has(recipientType)) {
      throw new HttpError(400, 'Invalid alert recipient type.');
    }
    const status = clampStr(body.status || 'sent', 24);
    if (!ALLOWED_ALERT_STATUSES.has(status)) {
      throw new HttpError(400, 'Invalid alert delivery status.');
    }

    const now = new Date();
    const id = makeSafeId('dalert');
    const [inserted] = await db
      .insert(dispatchAlertLogs)
      .values({
        id,
        dedupeKey: clampStr(body.dedupeKey, 160),
        triggerType,
        channel,
        recipientType,
        recipientName: clampStr(body.recipientName, 140),
        recipientTarget: clampStr(body.recipientTarget, 160),
        entityType: clampStr(body.entityType, 40),
        entityId: clampStr(body.entityId, 120),
        entityRef: clampStr(body.entityRef, 120),
        partyName: clampStr(body.partyName, 140),
        subject: clampStr(body.subject, 240),
        messagePreview: clampStr(body.messagePreview, 800),
        status,
        errorMessage: clampStr(body.errorMessage, 320),
        autoTriggered: Boolean(body.autoTriggered),
        triggeredByUid: caller.uid,
        triggeredByName: caller.displayName,
        triggeredByEmail: caller.email,
        createdAt: now,
      })
      .returning();

    const changedTopics = ['dispatchAlertLogs'];
    if (triggerType === 'daily_digest' && status === 'sent') {
      const todayIso = getLocalIsoDate(now);
      await db
        .insert(dispatchAlertRules)
        .values({
          ...buildDefaultDispatchAlertRulesResponse(),
          lastDigestDate: todayIso,
          updatedByUid: caller.uid,
          updatedByName: caller.displayName,
          updatedByEmail: caller.email,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: dispatchAlertRules.id,
          set: {
            lastDigestDate: todayIso,
            updatedAt: now,
          },
        });
      changedTopics.push('dispatchAlertRules');
    }

    broadcastDbEvent(changedTopics, { scope: { staffOnly: true } });
    return res.status(201).json(serializeDispatchAlertLogRow(inserted));
  } catch (err) {
    return handleDbError(res, err, 'Failed to record dispatch alert delivery log.');
  }
});

// =========================================================================
// Order Bookmarks & Color-Coded Tags
// =========================================================================

const DEFAULT_BOOKMARK_TAGS: Array<{
  id: string;
  name: string;
  colorKey: string;
  description: string;
}> = [
  {
    id: 'tag_urgent',
    name: 'Urgent Follow-up',
    colorKey: 'crimson',
    description: 'High-priority orders needing immediate office or dispatch action.',
  },
  {
    id: 'tag_vip',
    name: 'VIP Party',
    colorKey: 'indigo',
    description: 'Key buyer accounts and strategic priority orders.',
  },
  {
    id: 'tag_dispatch',
    name: 'Pending Dispatch',
    colorKey: 'amber',
    description: 'Orders waiting on packing slip, transporter, or bale movement.',
  },
  {
    id: 'tag_ready',
    name: 'Ready to Ship',
    colorKey: 'emerald',
    description: 'Goods packed or ready for final clearance and dispatch.',
  },
  {
    id: 'tag_quality',
    name: 'Shade / Quality Check',
    colorKey: 'violet',
    description: 'Orders requiring shade matching, mill inspection, or quality hold.',
  },
  {
    id: 'tag_payment',
    name: 'Payment Watch',
    colorKey: 'teal',
    description: 'Orders flagged for credit limit, advance, or payment follow-up.',
  },
];

let bookmarkTagsSeededOnce = false;

async function ensureDefaultBookmarkTags() {
  if (bookmarkTagsSeededOnce) return;
  const existing = await db.select({ id: bookmarkTags.id }).from(bookmarkTags).limit(1);
  if (existing.length === 0) {
    const now = new Date();
    await db
      .insert(bookmarkTags)
      .values(
        DEFAULT_BOOKMARK_TAGS.map((t) => ({
          id: t.id,
          name: t.name,
          colorKey: t.colorKey,
          description: t.description,
          isSystem: true,
          ownerUid: '',
          ownerEmail: '',
          createdAt: now,
          updatedAt: now,
        }))
      )
      .onConflictDoNothing();
  }
  bookmarkTagsSeededOnce = true;
}

function serializeBookmarkTagRow(row: typeof bookmarkTags.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    colorKey: BOOKMARK_COLOR_KEY_SET.has(row.colorKey) ? row.colorKey : 'indigo',
    description: row.description || '',
    isSystem: Boolean(row.isSystem),
    ownerUid: row.ownerUid || '',
    ownerEmail: row.ownerEmail || '',
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

function serializeOrderBookmarkRow(row: typeof orderBookmarks.$inferSelect) {
  return {
    id: row.id,
    orderId: row.orderId,
    tagId: row.tagId,
    note: row.note || '',
    visibility: row.visibility === 'personal' ? 'personal' : 'team',
    ownerUid: row.ownerUid,
    ownerName: row.ownerName || '',
    ownerEmail: row.ownerEmail || '',
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

async function assertCallerCanAccessOrderForBookmark(caller: CallerIdentity, orderId: string) {
  const rows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (rows.length === 0) {
    throw new HttpError(404, 'Sales order not found.');
  }
  const order = rows[0];
  if (caller.isStaff) return order;

  const cleanEmail = normalizeGmail(caller.email);
  const matchesPartyId = Boolean(caller.partyId && order.partyId === caller.partyId);
  const matchesPartyEmail = Boolean(
    order.portalEnabled && order.partyPortalGmail && normalizeGmail(order.partyPortalGmail) === cleanEmail
  );
  const matchesAgentEmail = Boolean(
    order.agentPortalEnabled && order.agentPortalGmail && normalizeGmail(order.agentPortalGmail) === cleanEmail
  );

  if (!matchesPartyId && !matchesPartyEmail && !matchesAgentEmail) {
    throw new HttpError(403, 'You do not have permission to bookmark this sales order.');
  }
  return order;
}

router.get('/bookmark-tags', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    await ensureDefaultBookmarkTags();

    const allRows = await db
      .select()
      .from(bookmarkTags)
      .orderBy(desc(bookmarkTags.isSystem), asc(bookmarkTags.name));

    const visible = caller.isStaff
      ? allRows.filter((row) => row.isSystem || row.ownerUid === caller.uid || !row.id.startsWith('ptag-'))
      : allRows.filter((row) => row.isSystem || row.ownerUid === caller.uid);

    return res.json(visible.map(serializeBookmarkTagRow));
  } catch (err) {
    return handleDbError(res, err, 'Failed to load bookmark tags.');
  }
});

router.post('/bookmark-tags', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    await ensureDefaultBookmarkTags();

    const body = (req.body || {}) as Record<string, unknown>;
    const name = clampStr(body.name, 40);
    if (!name) {
      throw new HttpError(400, 'Tag name is required.');
    }
    const colorKey = clampStr(body.colorKey, 24, 'indigo');
    if (!BOOKMARK_COLOR_KEY_SET.has(colorKey)) {
      throw new HttpError(400, 'Invalid tag color scheme selected.');
    }
    const description = clampStr(body.description, 160);

    const existingRows = await db.select().from(bookmarkTags);
    const visibleExisting = caller.isStaff
      ? existingRows.filter((row) => row.isSystem || row.ownerUid === caller.uid || !row.id.startsWith('ptag-'))
      : existingRows.filter((row) => row.isSystem || row.ownerUid === caller.uid);

    const duplicate = visibleExisting.find((r) => r.name.trim().toLowerCase() === name.toLowerCase());
    if (duplicate) {
      throw new HttpError(409, `A bookmark tag named "${duplicate.name}" already exists.`);
    }

    const now = new Date();
    const id = makeSafeId(caller.isStaff ? 'btag' : 'ptag');
    const [created] = await db
      .insert(bookmarkTags)
      .values({
        id,
        name,
        colorKey,
        description,
        isSystem: false,
        ownerUid: caller.uid,
        ownerEmail: caller.email,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    broadcastDbEvent(['bookmarkTags']);
    return res.status(201).json(serializeBookmarkTagRow(created));
  } catch (err) {
    return handleDbError(res, err, 'Failed to create bookmark tag.');
  }
});

router.put('/bookmark-tags/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const tagId = clampStr(req.params.id, 120);
    if (!tagId) {
      throw new HttpError(400, 'Tag ID is required.');
    }

    const [existing] = await db
      .select()
      .from(bookmarkTags)
      .where(eq(bookmarkTags.id, tagId))
      .limit(1);
    if (!existing) {
      throw new HttpError(404, 'Bookmark tag not found.');
    }

    const isPrivateClientTag = existing.id.startsWith('ptag-');
    const canEdit = existing.isSystem
      ? caller.isStaff
      : existing.ownerUid === caller.uid || (caller.isStaff && !isPrivateClientTag);
    if (!canEdit) {
      throw new HttpError(403, 'You do not have permission to edit this bookmark tag.');
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const name = body.name !== undefined ? clampStr(body.name, 40) : existing.name;
    if (!name) {
      throw new HttpError(400, 'Tag name is required.');
    }
    const colorKey = body.colorKey !== undefined ? clampStr(body.colorKey, 24) : existing.colorKey;
    if (!BOOKMARK_COLOR_KEY_SET.has(colorKey)) {
      throw new HttpError(400, 'Invalid tag color scheme selected.');
    }
    const description =
      body.description !== undefined ? clampStr(body.description, 160) : existing.description;

    const allRows = await db.select().from(bookmarkTags);
    const conflict = allRows.find(
      (r) =>
        r.id !== tagId &&
        r.name.trim().toLowerCase() === name.toLowerCase() &&
        (caller.isStaff
          ? r.isSystem || r.ownerUid === caller.uid || !r.id.startsWith('ptag-')
          : r.isSystem || r.ownerUid === caller.uid)
    );
    if (conflict) {
      throw new HttpError(409, `Another bookmark tag named "${conflict.name}" already exists.`);
    }

    const [updated] = await db
      .update(bookmarkTags)
      .set({
        name,
        colorKey,
        description,
        updatedAt: new Date(),
      })
      .where(eq(bookmarkTags.id, tagId))
      .returning();

    broadcastDbEvent(['bookmarkTags']);
    return res.json(serializeBookmarkTagRow(updated));
  } catch (err) {
    return handleDbError(res, err, 'Failed to update bookmark tag.');
  }
});

router.delete('/bookmark-tags/:id', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const tagId = clampStr(req.params.id, 120);
    if (!tagId) {
      throw new HttpError(400, 'Tag ID is required.');
    }

    const [existing] = await db
      .select()
      .from(bookmarkTags)
      .where(eq(bookmarkTags.id, tagId))
      .limit(1);
    if (!existing) {
      throw new HttpError(404, 'Bookmark tag not found.');
    }

    const isPrivateClientTag = existing.id.startsWith('ptag-');
    const canDelete = existing.isSystem
      ? caller.isAdminOrAbove
      : existing.ownerUid === caller.uid || (caller.isAdminOrAbove && !isPrivateClientTag);
    if (!canDelete) {
      throw new HttpError(403, 'You do not have permission to delete this bookmark tag.');
    }

    const reassignTagId = clampStr(req.query.reassignTagId, 120);
    if (reassignTagId) {
      if (reassignTagId === tagId) {
        throw new HttpError(400, 'Replacement tag must be different from the deleted tag.');
      }
      const [replacement] = await db
        .select({ id: bookmarkTags.id })
        .from(bookmarkTags)
        .where(eq(bookmarkTags.id, reassignTagId))
        .limit(1);
      if (!replacement) {
        throw new HttpError(404, 'Replacement bookmark tag not found.');
      }
    }

    await db.transaction(async (tx) => {
      if (reassignTagId) {
        await tx
          .update(orderBookmarks)
          .set({ tagId: reassignTagId, updatedAt: new Date() })
          .where(eq(orderBookmarks.tagId, tagId));
      } else {
        await tx.delete(orderBookmarks).where(eq(orderBookmarks.tagId, tagId));
      }
      await tx.delete(bookmarkTags).where(eq(bookmarkTags.id, tagId));
    });

    broadcastDbEvent(['bookmarkTags', 'orderBookmarks']);
    return res.json({ deleted: true, id: tagId });
  } catch (err) {
    return handleDbError(res, err, 'Failed to delete bookmark tag.');
  }
});

router.get('/bookmarks', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    await ensureDefaultBookmarkTags();

    const rows = caller.isStaff
      ? await db
          .select()
          .from(orderBookmarks)
          .where(
            or(eq(orderBookmarks.ownerUid, caller.uid), eq(orderBookmarks.visibility, 'team'))
          )
          .orderBy(desc(orderBookmarks.updatedAt))
      : await db
          .select()
          .from(orderBookmarks)
          .where(eq(orderBookmarks.ownerUid, caller.uid))
          .orderBy(desc(orderBookmarks.updatedAt));

    return res.json(rows.map(serializeOrderBookmarkRow));
  } catch (err) {
    return handleDbError(res, err, 'Failed to load order bookmarks.');
  }
});

router.put('/bookmarks/:orderId', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    await ensureDefaultBookmarkTags();

    const orderId = clampStr(req.params.orderId, 120);
    if (!orderId) {
      throw new HttpError(400, 'Order ID is required.');
    }

    await assertCallerCanAccessOrderForBookmark(caller, orderId);

    const body = (req.body || {}) as Record<string, unknown>;
    const tagId = clampStr(body.tagId, 120);
    if (!tagId) {
      throw new HttpError(400, 'Please select a bookmark tag.');
    }

    const [tagRow] = await db
      .select()
      .from(bookmarkTags)
      .where(eq(bookmarkTags.id, tagId))
      .limit(1);
    if (!tagRow) {
      throw new HttpError(404, 'Selected bookmark tag was not found.');
    }
    if (!caller.isStaff && !tagRow.isSystem && tagRow.ownerUid !== caller.uid) {
      throw new HttpError(403, 'You cannot use this bookmark tag.');
    }

    const note = clampStr(body.note, 300);
    const requestedVisibility =
      caller.isStaff && body.visibility === 'personal'
        ? 'personal'
        : caller.isStaff
          ? 'team'
          : 'personal';
    const bookmarkIdParam = clampStr(body.bookmarkId, 120);
    const now = new Date();

    if (bookmarkIdParam) {
      const [targetRow] = await db
        .select()
        .from(orderBookmarks)
        .where(and(eq(orderBookmarks.id, bookmarkIdParam), eq(orderBookmarks.orderId, orderId)))
        .limit(1);

      if (targetRow) {
        const canUpdateTarget =
          targetRow.ownerUid === caller.uid ||
          (caller.isStaff && targetRow.visibility === 'team');
        if (!canUpdateTarget) {
          throw new HttpError(403, 'You do not have permission to update this bookmark.');
        }

        const nextVisibility =
          targetRow.ownerUid === caller.uid ? requestedVisibility : 'team';

        const [updated] = await db
          .update(orderBookmarks)
          .set({
            tagId,
            note,
            visibility: nextVisibility,
            updatedAt: now,
          })
          .where(eq(orderBookmarks.id, targetRow.id))
          .returning();

        broadcastDbEvent(['orderBookmarks']);
        return res.json(serializeOrderBookmarkRow(updated));
      }
    }

    if (caller.isStaff && requestedVisibility === 'team') {
      const [existingTeam] = await db
        .select()
        .from(orderBookmarks)
        .where(
          and(eq(orderBookmarks.orderId, orderId), eq(orderBookmarks.visibility, 'team'))
        )
        .limit(1);

      if (existingTeam) {
        const [updatedTeam] = await db
          .update(orderBookmarks)
          .set({
            tagId,
            note,
            updatedAt: now,
          })
          .where(eq(orderBookmarks.id, existingTeam.id))
          .returning();

        broadcastDbEvent(['orderBookmarks']);
        return res.json(serializeOrderBookmarkRow(updatedTeam));
      }
    }

    const id = makeSafeId('bmk');
    const [saved] = await db
      .insert(orderBookmarks)
      .values({
        id,
        orderId,
        tagId,
        note,
        visibility: requestedVisibility,
        ownerUid: caller.uid,
        ownerName: caller.displayName,
        ownerEmail: caller.email,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [orderBookmarks.ownerUid, orderBookmarks.orderId],
        set: {
          tagId,
          note,
          visibility: requestedVisibility,
          ownerName: caller.displayName,
          ownerEmail: caller.email,
          updatedAt: now,
        },
      })
      .returning();

    broadcastDbEvent(['orderBookmarks']);
    return res.json(serializeOrderBookmarkRow(saved));
  } catch (err) {
    return handleDbError(res, err, 'Failed to save order bookmark.');
  }
});

router.delete('/bookmarks/:orderId', async (req: AuthRequest, res) => {
  try {
    const caller = req.caller!;
    const orderId = clampStr(req.params.orderId, 120);
    if (!orderId) {
      throw new HttpError(400, 'Order ID is required.');
    }

    const bookmarkId = clampStr(req.query.bookmarkId, 120);
    if (bookmarkId) {
      const [existing] = await db
        .select()
        .from(orderBookmarks)
        .where(and(eq(orderBookmarks.id, bookmarkId), eq(orderBookmarks.orderId, orderId)))
        .limit(1);

      if (!existing) {
        return res.json({ deleted: false, orderId });
      }
      const canRemove =
        existing.ownerUid === caller.uid ||
        (caller.isStaff && existing.visibility === 'team');
      if (!canRemove) {
        throw new HttpError(403, 'You do not have permission to remove this bookmark.');
      }

      await db.delete(orderBookmarks).where(eq(orderBookmarks.id, existing.id));
      broadcastDbEvent(['orderBookmarks']);
      return res.json({ deleted: true, orderId, id: existing.id });
    }

    const [ownBookmark] = await db
      .select()
      .from(orderBookmarks)
      .where(and(eq(orderBookmarks.orderId, orderId), eq(orderBookmarks.ownerUid, caller.uid)))
      .limit(1);

    if (ownBookmark) {
      await db.delete(orderBookmarks).where(eq(orderBookmarks.id, ownBookmark.id));
      broadcastDbEvent(['orderBookmarks']);
      return res.json({ deleted: true, orderId, id: ownBookmark.id });
    }

    if (caller.isStaff) {
      const [teamBookmark] = await db
        .select()
        .from(orderBookmarks)
        .where(and(eq(orderBookmarks.orderId, orderId), eq(orderBookmarks.visibility, 'team')))
        .limit(1);
      if (teamBookmark) {
        await db.delete(orderBookmarks).where(eq(orderBookmarks.id, teamBookmark.id));
        broadcastDbEvent(['orderBookmarks']);
        return res.json({ deleted: true, orderId, id: teamBookmark.id });
      }
    }

    return res.json({ deleted: false, orderId });
  } catch (err) {
    return handleDbError(res, err, 'Failed to remove order bookmark.');
  }
});

export default router;


