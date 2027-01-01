import crypto from 'crypto';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from './firebase-admin.ts';
import type { PortalSelection, UserRole } from '../types.ts';

const WA_TOKEN_PREFIX = 'wa_sess.';
const DEFAULT_SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

// Process-lifetime fallback signing key when SESSION_SIGNING_SECRET env var is unset
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getSigningKey(): Buffer {
  const envSecret = (process.env.SESSION_SIGNING_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

export interface WhatsAppSessionPayload {
  v: 1;
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  portal: PortalSelection;
  role: UserRole;
  partyId?: string;
  partyCode?: string;
  iat: number;
  exp: number;
}

export interface VerifiedUnifiedAuth {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  authMethod: 'firebase' | 'whatsapp';
  phone?: string;
  portal?: PortalSelection;
  whatsappRole?: UserRole;
  partyId?: string;
  partyCode?: string;
  firebaseDecoded?: DecodedIdToken;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

function computeSignature(encodedPayload: string): Buffer {
  return crypto
    .createHmac('sha256', getSigningKey())
    .update(encodedPayload, 'utf8')
    .digest();
}

export function signWhatsAppSessionToken(params: {
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  portal: PortalSelection;
  role: UserRole;
  partyId?: string;
  partyCode?: string;
  ttlSec?: number;
}): { token: string; expiresAtIso: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = Math.max(300, Math.min(24 * 60 * 60, params.ttlSec || DEFAULT_SESSION_TTL_SEC));
  const payload: WhatsAppSessionPayload = {
    v: 1,
    uid: params.uid.trim().slice(0, 128),
    email: params.email.trim().toLowerCase().slice(0, 200),
    displayName: params.displayName.trim().slice(0, 120),
    phone: params.phone.trim().slice(0, 32),
    portal: params.portal,
    role: params.role,
    ...(params.partyId ? { partyId: params.partyId.trim().slice(0, 128) } : {}),
    ...(params.partyCode ? { partyCode: params.partyCode.trim().slice(0, 24) } : {}),
    iat: nowSec,
    exp: nowSec + ttl,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const sig = toBase64Url(computeSignature(encodedPayload));
  return {
    token: `${WA_TOKEN_PREFIX}${encodedPayload}.${sig}`,
    expiresAtIso: new Date(payload.exp * 1000).toISOString(),
  };
}

export function verifyWhatsAppSessionToken(token: string): WhatsAppSessionPayload | null {
  if (!token || !token.startsWith(WA_TOKEN_PREFIX)) return null;
  const rest = token.slice(WA_TOKEN_PREFIX.length);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0 || dotIdx === rest.length - 1) return null;

  const encodedPayload = rest.slice(0, dotIdx);
  const providedSigB64 = rest.slice(dotIdx + 1);
  if (!encodedPayload || !providedSigB64 || providedSigB64.includes('.')) {
    return null;
  }

  let providedSig: Buffer;
  try {
    providedSig = fromBase64Url(providedSigB64);
  } catch {
    return null;
  }

  const expectedSig = computeSignature(encodedPayload);
  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(encodedPayload).toString('utf8'));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const p = parsed as Partial<WhatsAppSessionPayload>;
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    p.v !== 1 ||
    typeof p.uid !== 'string' ||
    !p.uid.trim() ||
    typeof p.email !== 'string' ||
    !p.email.trim() ||
    typeof p.exp !== 'number' ||
    p.exp <= nowSec
  ) {
    return null;
  }

  return {
    v: 1,
    uid: p.uid.trim(),
    email: p.email.trim().toLowerCase(),
    displayName: String(p.displayName || p.email.split('@')[0] || 'User').slice(0, 120),
    phone: String(p.phone || '').slice(0, 32),
    portal: (p.portal || 'client') as PortalSelection,
    role: (p.role || 'client') as UserRole,
    ...(typeof p.partyId === 'string' && p.partyId.trim()
      ? { partyId: p.partyId.trim().slice(0, 128) }
      : {}),
    ...(typeof p.partyCode === 'string' && p.partyCode.trim()
      ? { partyCode: p.partyCode.trim().slice(0, 24) }
      : {}),
    iat: typeof p.iat === 'number' ? p.iat : nowSec,
    exp: p.exp,
  };
}

/**
 * Verifies either a signed session Bearer token (`wa_sess.*`)
 * or a Firebase Google ID token via Firebase Admin SDK.
 */
export async function verifyUnifiedBearerToken(
  token: string
): Promise<VerifiedUnifiedAuth> {
  const clean = (token || '').trim();
  if (!clean) {
    throw new Error('Missing authentication token.');
  }

  if (clean.startsWith(WA_TOKEN_PREFIX)) {
    const payload = verifyWhatsAppSessionToken(clean);
    if (!payload) {
      throw new Error('Session token is invalid or expired.');
    }
    return {
      uid: payload.uid,
      email: payload.email,
      displayName: payload.displayName,
      emailVerified: true,
      authMethod: 'whatsapp',
      phone: payload.phone,
      portal: payload.portal,
      whatsappRole: payload.role,
      partyId: payload.partyId,
      partyCode: payload.partyCode,
    };
  }

  const decoded = await adminAuth.verifyIdToken(clean);
  const email = (decoded.email || '').trim().toLowerCase();
  const displayName = String(
    decoded.name || email.split('@')[0] || 'User'
  ).slice(0, 120);

  return {
    uid: decoded.uid,
    email,
    displayName,
    emailVerified: decoded.email_verified === true,
    authMethod: 'firebase',
    firebaseDecoded: decoded,
  };
}
