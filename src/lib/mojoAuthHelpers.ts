import crypto from 'node:crypto';
import type { PortalSelection, UserProfile } from '../types.ts';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours (aligned with OrderBook Bearer session)
const MAX_SESSIONS = 5000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface PendingOAuthStateEntry {
  nonceHash: string;
  codeVerifier: string;
  portal: PortalSelection;
  expiresAt: number;
}

export interface MojoAuthResolvedSession {
  token: string;
  expiresAtIso: string;
  portal: PortalSelection;
  phone: string;
  partyId?: string;
  partyCode?: string;
  authProvider: 'mojoauth';
  user: {
    uid: string;
    email: string;
    displayName: string;
    emailVerified: boolean;
    phoneNumber?: string;
  };
  profile: UserProfile;
}

interface StoredOAuthSessionEntry {
  session: MojoAuthResolvedSession;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __mojoOAuthPendingStates?: Map<string, PendingOAuthStateEntry>;
  __mojoOAuthSessions?: Map<string, StoredOAuthSessionEntry>;
};

const pendingStates = (globalStore.__mojoOAuthPendingStates ??= new Map());
const sessions = (globalStore.__mojoOAuthSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

/**
 * Strictly validates that an issuer or OIDC endpoint URL uses HTTPS and belongs
 * to the official MojoAuth host allowlist (api.mojoauth.com or *.mojoauth.com).
 * Prevents SSRF if MOJOAUTH_ISSUER is ever misconfigured.
 */
export function resolveSafeMojoAuthIssuer(): string {
  const raw = (process.env['MOJOAUTH_ISSUER'] || 'https://api.mojoauth.com')
    .trim()
    .replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const isAllowedHost =
      host === 'api.mojoauth.com' ||
      host === 'mojoauth.com' ||
      host.endsWith('.mojoauth.com');
    if (parsed.protocol === 'https:' && isAllowedHost) {
      return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    }
  } catch {
    // Fall back to canonical MojoAuth issuer
  }
  return 'https://api.mojoauth.com';
}

export function isSafeMojoAuthUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      (host === 'api.mojoauth.com' ||
        host === 'mojoauth.com' ||
        host.endsWith('.mojoauth.com'))
    );
  } catch {
    return false;
  }
}

export function getMojoAuthConfig() {
  const clientId = (process.env['MOJOAUTH_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['MOJOAUTH_CLIENT_SECRET'] || '').trim();
  const issuer = resolveSafeMojoAuthIssuer();

  const isPlaceholder = (v: string) =>
    !v || v.startsWith('MY_MOJOAUTH_') || v.startsWith('YOUR_MOJOAUTH_');

  const missing: string[] = [];
  if (isPlaceholder(clientId)) missing.push('MOJOAUTH_CLIENT_ID');
  if (isPlaceholder(clientSecret)) missing.push('MOJOAUTH_CLIENT_SECRET');

  return {
    clientId: isPlaceholder(clientId) ? '' : clientId,
    clientSecret: isPlaceholder(clientSecret) ? '' : clientSecret,
    issuer,
    redirectUri: getRedirectUri('/auth/callback'),
    configured: missing.length === 0,
    missing,
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function createPkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}

export function createOAuthState(portal: PortalSelection): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = createPkceChallenge(codeVerifier);

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    portal,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { codeVerifier: string; portal: PortalSelection } | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }

  return {
    codeVerifier: entry.codeVerifier,
    portal: entry.portal,
  };
}

export function saveOAuthSession(
  sessionId: string,
  session: MojoAuthResolvedSession
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    session,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getOAuthSession(
  sessionId: string | undefined
): MojoAuthResolvedSession | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry.session;
}

export function deleteOAuthSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        error: errorMessage || 'Authentication failed. Please try again.',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication could not be completed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>MojoAuth Sign-In</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #F4F6FA; color: #14204A; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      p { max-width: 360px; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
