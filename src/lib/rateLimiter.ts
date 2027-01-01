import type { NextFunction, Request, Response } from 'express';

export type RateLimitTierId =
  | 'public_order_link_read'
  | 'public_order_link_submit'
  | 'public_catalogue_read'
  | 'catalogue_photo_upload'
  | 'workforce_lookup'
  | 'client_code_signin'
  | 'whatsapp_auth_verify'
  | 'mojoauth_oauth'
  | 'bulk_import_writes'
  | 'ai_endpoints'
  | 'whatsapp_dispatch'
  | 'crm_file_upload'
  | 'api_mutations'
  | 'api_reads';

export interface RateLimitTierConfig {
  id: RateLimitTierId;
  label: string;
  scope: string;
  windowMs: number;
  maxRequests: number;
  batchCapLabel?: string;
  message: string;
}

export interface BlockedAttemptEvent {
  tierId: RateLimitTierId;
  tierLabel: string;
  actorHint: string;
  path: string;
  method: string;
  timestamp: string;
}

export interface RateLimitTierTelemetry {
  id: RateLimitTierId;
  label: string;
  scope: string;
  windowSeconds: number;
  maxRequests: number;
  batchCapLabel: string;
  activeKeys: number;
  totalAllowed: number;
  totalBlocked: number;
  lastBlockedAt: string | null;
}

export const RATE_LIMIT_TIERS: Record<RateLimitTierId, RateLimitTierConfig> = {
  public_order_link_read: {
    id: 'public_order_link_read',
    label: 'Public Order Links (Invalid Lookups)',
    scope: 'Per IP',
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    batchCapLabel: '1 link / req',
    message: 'Too many link lookup attempts from your network. Please wait a few minutes and try again.',
  },
  public_order_link_submit: {
    id: 'public_order_link_submit',
    label: 'Public Order Link Submissions',
    scope: 'Per IP',
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
    batchCapLabel: 'Max 60 lines / order',
    message: 'Too many order submissions in a short time. Please wait a few minutes before sending another.',
  },
  public_catalogue_read: {
    id: 'public_catalogue_read',
    label: 'Public Design Catalogue Lookups',
    scope: 'Per IP',
    windowMs: 5 * 60 * 1000,
    maxRequests: 60,
    batchCapLabel: '1 catalogue / req',
    message: 'Too many catalogue requests from your network. Please wait a moment and try again.',
  },
  catalogue_photo_upload: {
    id: 'catalogue_photo_upload',
    label: 'Item Catalogue Design Photo Uploads',
    scope: 'Per Staff User',
    windowMs: 10 * 60 * 1000,
    maxRequests: 60,
    batchCapLabel: 'Max 4 MB / photo',
    message: 'Photo upload limit reached briefly. Please pause a moment before uploading more photos.',
  },
  workforce_lookup: {
    id: 'workforce_lookup',
    label: 'Workforce Staff Code & PIN Login',
    scope: 'Per IP & Staff Code',
    windowMs: 15 * 60 * 1000,
    maxRequests: 15,
    batchCapLabel: '8 fails / code / 10m',
    message: 'Too many lookup attempts. Please wait 10–15 minutes or ask your Supervisor for assistance.',
  },
  client_code_signin: {
    id: 'client_code_signin',
    label: 'Client Code & Mobile Suffix Sign-In',
    scope: 'Per IP & Client Code',
    windowMs: 15 * 60 * 1000,
    maxRequests: 15,
    batchCapLabel: '8 fails / code / 10m',
    message: 'Too many Client Code sign-in attempts. Please wait 10–15 minutes and try again.',
  },
  whatsapp_auth_verify: {
    id: 'whatsapp_auth_verify',
    label: 'WhatsApp Sign-In Verification',
    scope: 'Per IP',
    windowMs: 5 * 60 * 1000,
    maxRequests: 15,
    batchCapLabel: '1 token / req',
    message: 'Too many WhatsApp login attempts. Please wait a few minutes and try again.',
  },
  mojoauth_oauth: {
    id: 'mojoauth_oauth',
    label: 'MojoAuth OIDC Sign-In & Callback',
    scope: 'Per IP',
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    batchCapLabel: 'Single-use PKCE + state',
    message: 'Too many MojoAuth sign-in attempts. Please wait a few minutes and try again.',
  },
  bulk_import_writes: {
    id: 'bulk_import_writes',
    label: 'Bulk Imports & Batch Operations',
    scope: 'Per Authenticated User',
    windowMs: 10 * 60 * 1000,
    maxRequests: 12,
    batchCapLabel: 'Max 500 parties/items · 600 attendance · 50 looms',
    message: 'Bulk operation rate limit reached. Please pause briefly before running another batch import.',
  },
  ai_endpoints: {
    id: 'ai_endpoints',
    label: 'Gemini AI Quick Entry & Client Chat',
    scope: 'Per Authenticated User',
    windowMs: 5 * 60 * 1000,
    maxRequests: 25,
    batchCapLabel: 'Max 800 chars / query',
    message: 'AI assistant request limit reached. Please wait a moment before sending another prompt.',
  },
  whatsapp_dispatch: {
    id: 'whatsapp_dispatch',
    label: 'WhatsApp Commercial Voucher Dispatch',
    scope: 'Per Staff User',
    windowMs: 10 * 60 * 1000,
    maxRequests: 20,
    batchCapLabel: 'Max 8 MB PDF / msg',
    message: 'WhatsApp dispatch burst limit reached. Please wait a few minutes before sending more vouchers.',
  },
  crm_file_upload: {
    id: 'crm_file_upload',
    label: 'CRM Attachment Uploads',
    scope: 'Per Authenticated User',
    windowMs: 10 * 60 * 1000,
    maxRequests: 25,
    batchCapLabel: 'Max 6 MB / file',
    message: 'Too many file uploads in a short period. Please wait a few minutes before uploading again.',
  },
  api_mutations: {
    id: 'api_mutations',
    label: 'ERP Write Mutations (POST/PUT/PATCH/DELETE)',
    scope: 'Per Authenticated User / IP',
    windowMs: 60 * 1000,
    maxRequests: 180,
    batchCapLabel: 'Max 1 MB JSON body',
    message: 'Write rate limit exceeded. Slow down automated or rapid submissions and retry shortly.',
  },
  api_reads: {
    id: 'api_reads',
    label: 'ERP Data Reads (GET & Batch Read)',
    scope: 'Per Authenticated User / IP',
    windowMs: 60 * 1000,
    maxRequests: 600,
    batchCapLabel: 'Max 50 reads / batch · Bounded row caps',
    message: 'Too many API read requests in a short window. Please retry in a few seconds.',
  },
};

const MAX_KEYS_PER_TIER = 4000;
const MAX_RECENT_BLOCKS = 20;

interface TierRuntimeState {
  buckets: Map<string, number[]>;
  totalAllowed: number;
  totalBlocked: number;
  lastBlockedAt: string | null;
}

const tierStates = new Map<RateLimitTierId, TierRuntimeState>();
const recentBlockedEvents: BlockedAttemptEvent[] = [];

function getTierState(tierId: RateLimitTierId): TierRuntimeState {
  let state = tierStates.get(tierId);
  if (!state) {
    state = {
      buckets: new Map<string, number[]>(),
      totalAllowed: 0,
      totalBlocked: 0,
      lastBlockedAt: null,
    };
    tierStates.set(tierId, state);
  }
  return state;
}

/**
 * Resolves the trusted client IP using Express's `req.ip` (configured with
 * `app.set('trust proxy', 1)`), preventing spoofed X-Forwarded-For bypasses.
 */
export function getTrustedClientIp(req: Request): string {
  const raw = String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
  const normalized = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  return normalized.slice(0, 64) || 'unknown';
}

function maskActorHint(rawKey: string): string {
  const clean = String(rawKey || 'unknown').trim();
  if (clean.startsWith('uid:')) {
    const uid = clean.slice(4);
    return uid.length > 8 ? `user:${uid.slice(0, 4)}…${uid.slice(-3)}` : `user:${uid}`;
  }
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.***`;
  }
  if (clean.includes(':')) {
    return `${clean.slice(0, 10)}:***`;
  }
  return clean.length > 8 ? `${clean.slice(0, 4)}…${clean.slice(-2)}` : clean;
}

function pruneTierBuckets(state: TierRuntimeState, windowMs: number, now: number) {
  if (state.buckets.size <= MAX_KEYS_PER_TIER) return;
  for (const [k, hits] of state.buckets.entries()) {
    const valid = hits.filter((ts) => now - ts < windowMs);
    if (valid.length === 0) {
      state.buckets.delete(k);
    } else {
      state.buckets.set(k, valid);
    }
  }
  // If still above ceiling under extreme attack, evict oldest entries
  while (state.buckets.size > MAX_KEYS_PER_TIER) {
    const firstKey = state.buckets.keys().next().value;
    if (!firstKey) break;
    state.buckets.delete(firstKey);
  }
}

function recordBlockedEvent(
  tierId: RateLimitTierId,
  actorKey: string,
  meta?: { path?: string; method?: string }
) {
  const cfg = RATE_LIMIT_TIERS[tierId];
  const state = getTierState(tierId);
  const nowIso = new Date().toISOString();
  state.totalBlocked += 1;
  state.lastBlockedAt = nowIso;
  recentBlockedEvents.unshift({
    tierId,
    tierLabel: cfg.label,
    actorHint: maskActorHint(actorKey),
    path: String(meta?.path || '').slice(0, 120),
    method: String(meta?.method || 'POST').slice(0, 12),
    timestamp: nowIso,
  });
  if (recentBlockedEvents.length > MAX_RECENT_BLOCKS) {
    recentBlockedEvents.length = MAX_RECENT_BLOCKS;
  }
}

export interface RateCheckResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Checks whether `key` is within `tierId` limit and records a hit if allowed.
 */
export function consumeRateLimit(
  tierId: RateLimitTierId,
  key: string,
  meta?: { path?: string; method?: string; maxOverride?: number; windowMsOverride?: number }
): RateCheckResult {
  const cfg = RATE_LIMIT_TIERS[tierId];
  const windowMs = meta?.windowMsOverride ?? cfg.windowMs;
  const maxReq = meta?.maxOverride ?? cfg.maxRequests;
  const state = getTierState(tierId);
  const now = Date.now();

  const existing = (state.buckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (existing.length >= maxReq) {
    state.buckets.set(key, existing);
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    recordBlockedEvent(tierId, key, meta);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  existing.push(now);
  state.buckets.set(key, existing);
  state.totalAllowed += 1;
  pruneTierBuckets(state, windowMs, now);

  return {
    allowed: true,
    remaining: Math.max(0, maxReq - existing.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Read-only check (does not consume a hit). Useful when recording only failures
 * or successful submissions separately.
 */
export function isRateLimitExceeded(
  tierId: RateLimitTierId,
  key: string,
  opts?: { maxOverride?: number; windowMsOverride?: number; recordIfBlocked?: boolean; path?: string; method?: string }
): { exceeded: boolean; retryAfterSeconds: number } {
  const cfg = RATE_LIMIT_TIERS[tierId];
  const windowMs = opts?.windowMsOverride ?? cfg.windowMs;
  const maxReq = opts?.maxOverride ?? cfg.maxRequests;
  const state = getTierState(tierId);
  const now = Date.now();

  const existing = (state.buckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (existing.length === 0) {
    state.buckets.delete(key);
    return { exceeded: false, retryAfterSeconds: 0 };
  }
  state.buckets.set(key, existing);
  if (existing.length >= maxReq) {
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    if (opts?.recordIfBlocked !== false) {
      recordBlockedEvent(tierId, key, { path: opts?.path, method: opts?.method });
    }
    return { exceeded: true, retryAfterSeconds };
  }
  return { exceeded: false, retryAfterSeconds: 0 };
}

export function recordRateLimitHit(
  tierId: RateLimitTierId,
  key: string,
  windowMsOverride?: number
): void {
  const cfg = RATE_LIMIT_TIERS[tierId];
  const windowMs = windowMsOverride ?? cfg.windowMs;
  const state = getTierState(tierId);
  const now = Date.now();
  const existing = (state.buckets.get(key) || []).filter((ts) => now - ts < windowMs);
  existing.push(now);
  state.buckets.set(key, existing);
  state.totalAllowed += 1;
  pruneTierBuckets(state, windowMs, now);
}

export function clearRateLimitKey(tierId: RateLimitTierId, key: string): void {
  const state = tierStates.get(tierId);
  if (state) {
    state.buckets.delete(key);
  }
}

export function createRateLimitMiddleware(
  tierId: RateLimitTierId,
  keyExtractor?: (req: Request) => string
) {
  const cfg = RATE_LIMIT_TIERS[tierId];
  return (req: Request, res: Response, next: NextFunction) => {
    const key = keyExtractor ? keyExtractor(req) : getTrustedClientIp(req);
    const result = consumeRateLimit(tierId, key, {
      path: req.originalUrl || req.path,
      method: req.method,
    });
    res.setHeader('X-RateLimit-Limit', String(cfg.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      return res.status(429).json({
        error: cfg.message,
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
    return next();
  };
}

export function getRateLimiterTelemetry(): {
  tiers: RateLimitTierTelemetry[];
  recentBlockedEvents: BlockedAttemptEvent[];
  totalBlockedAcrossAllTiers: number;
} {
  const now = Date.now();
  const tiers: RateLimitTierTelemetry[] = [];
  let totalBlockedAcrossAllTiers = 0;

  for (const cfg of Object.values(RATE_LIMIT_TIERS)) {
    const state = getTierState(cfg.id);
    // Clean stale buckets for accurate active count
    let activeKeys = 0;
    for (const [k, hits] of state.buckets.entries()) {
      const valid = hits.filter((ts) => now - ts < cfg.windowMs);
      if (valid.length === 0) {
        state.buckets.delete(k);
      } else {
        state.buckets.set(k, valid);
        activeKeys += 1;
      }
    }
    totalBlockedAcrossAllTiers += state.totalBlocked;
    tiers.push({
      id: cfg.id,
      label: cfg.label,
      scope: cfg.scope,
      windowSeconds: Math.round(cfg.windowMs / 1000),
      maxRequests: cfg.maxRequests,
      batchCapLabel: cfg.batchCapLabel || 'Standard',
      activeKeys,
      totalAllowed: state.totalAllowed,
      totalBlocked: state.totalBlocked,
      lastBlockedAt: state.lastBlockedAt,
    });
  }

  return {
    tiers,
    recentBlockedEvents: [...recentBlockedEvents],
    totalBlockedAcrossAllTiers,
  };
}
