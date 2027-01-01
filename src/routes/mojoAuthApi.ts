import crypto from 'node:crypto';
import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { agents, masters, parties, staffRoles, users, vendors } from '../db/schema.ts';
import { getOrCreateUserRecord, resolveServerUserRole } from '../middleware/auth.ts';
import { signWhatsAppSessionToken } from '../lib/whatsappSession.ts';
import { consumeRateLimit, getTrustedClientIp } from '../lib/rateLimiter.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteOAuthSession,
  getMojoAuthConfig,
  getOAuthSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  isSafeMojoAuthUrl,
  renderOAuthCallbackHtml,
  saveOAuthSession,
  type MojoAuthResolvedSession,
} from '../lib/mojoAuthHelpers.ts';
import {
  isStaffRole,
  type PortalSelection,
  type UserProfile,
  type UserRole,
} from '../types.ts';

const ALLOWED_PORTALS = new Set<PortalSelection>([
  'staff',
  'workforce',
  'agent',
  'client',
  'vendor',
]);

// Unpartitioned SameSite=None + Secure cookies so popup callback shares cookie jar with AI Studio preview iframe
const BASE_SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface MojoAuthEndpoints {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string;
  cachedAt: number;
}

let cachedDiscovery: MojoAuthEndpoints | null = null;
const DISCOVERY_CACHE_MS = 30 * 60 * 1000; // 30 minutes

async function resolveMojoAuthEndpoints(issuer: string): Promise<MojoAuthEndpoints> {
  const defaults: MojoAuthEndpoints = {
    authorizationEndpoint: `${issuer}/oauth/authorize`,
    tokenEndpoint: `${issuer}/oauth2/token`,
    userinfoEndpoint: `${issuer}/oauth/userinfo`,
    cachedAt: Date.now(),
  };

  if (cachedDiscovery && Date.now() - cachedDiscovery.cachedAt < DISCOVERY_CACHE_MS) {
    return cachedDiscovery;
  }

  const discoveryUrl = `${issuer}/.well-known/openid-configuration`;
  if (!isSafeMojoAuthUrl(discoveryUrl)) {
    return defaults;
  }

  try {
    const resp = await fetch(discoveryUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!resp.ok) return defaults;
    const doc = (await resp.json()) as {
      authorization_endpoint?: unknown;
      token_endpoint?: unknown;
      userinfo_endpoint?: unknown;
    };

    const authorizationEndpoint =
      typeof doc.authorization_endpoint === 'string' &&
      isSafeMojoAuthUrl(doc.authorization_endpoint)
        ? doc.authorization_endpoint
        : defaults.authorizationEndpoint;
    const tokenEndpoint =
      typeof doc.token_endpoint === 'string' && isSafeMojoAuthUrl(doc.token_endpoint)
        ? doc.token_endpoint
        : defaults.tokenEndpoint;
    const userinfoEndpoint =
      typeof doc.userinfo_endpoint === 'string' && isSafeMojoAuthUrl(doc.userinfo_endpoint)
        ? doc.userinfo_endpoint
        : defaults.userinfoEndpoint;

    cachedDiscovery = {
      authorizationEndpoint,
      tokenEndpoint,
      userinfoEndpoint,
      cachedAt: Date.now(),
    };
    return cachedDiscovery;
  } catch {
    return defaults;
  }
}

function normalizePhoneDigits(raw: unknown): string {
  return String(raw || '').replace(/\D+/g, '');
}

function phoneLast10(raw: unknown): string {
  const digits = normalizePhoneDigits(raw);
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

function phonesMatch(storedRaw: unknown, verifiedLast10: string): boolean {
  if (!verifiedLast10) return false;
  const candidate = phoneLast10(storedRaw);
  return Boolean(candidate && candidate === verifiedLast10);
}

function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

function decodeJwtPayloadUnsafe(jwt: string): Record<string, unknown> | null {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;
    const decoded = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function resolveErpAccountFromMojoIdentity(params: {
  requestedPortal: PortalSelection;
  verifiedEmail: string;
  verifiedPhoneDigits: string;
  displayName: string;
  subjectId: string;
}): Promise<
  | { ok: true; session: MojoAuthResolvedSession }
  | { ok: false; error: string }
> {
  const { requestedPortal, verifiedEmail, verifiedPhoneDigits, displayName, subjectId } = params;
  const verifiedLast10 = phoneLast10(verifiedPhoneDigits);
  const formattedPhone = verifiedLast10
    ? verifiedPhoneDigits.length > 10
      ? `+${verifiedPhoneDigits}`
      : `+91${verifiedLast10}`
    : '';

  let matchedEmail = verifiedEmail;
  let matchedName = displayName;
  let resolvedRole: UserRole = 'client';
  let scopedPartyId: string | undefined;
  let scopedPartyCode: string | undefined;

  if (requestedPortal === 'staff' || requestedPortal === 'workforce') {
    let serverRole: UserRole = verifiedEmail
      ? await resolveServerUserRole(verifiedEmail, true)
      : 'client';

    const allMasters = await db.select().from(masters);
    const matchedMaster =
      allMasters.find(
        (m) =>
          m.status !== 'Inactive' &&
          ((verifiedEmail &&
            (normalizeEmail(m.portalEmail) === verifiedEmail ||
              normalizeEmail(m.email) === verifiedEmail)) ||
            (verifiedLast10 && phonesMatch(m.phone, verifiedLast10)))
      ) || null;

    if (requestedPortal === 'staff') {
      if (!isStaffRole(serverRole) && matchedMaster?.portalEnabled) {
        const masterRole = matchedMaster.portalRole;
        if (
          masterRole === 'super_admin' ||
          masterRole === 'admin' ||
          masterRole === 'data_operator'
        ) {
          serverRole = masterRole;
        }
      }

      if (!isStaffRole(serverRole)) {
        return {
          ok: false,
          error:
            'This MojoAuth account does not have Staff Portal access. Ask an Admin to enable Staff Portal access for your email or mobile number first.',
        };
      }

      resolvedRole = serverRole;
      matchedEmail =
        verifiedEmail ||
        normalizeEmail(matchedMaster?.portalEmail || matchedMaster?.email) ||
        `mojo.staff.${verifiedLast10 || subjectId.slice(0, 10)}@mojoauth.orderbook`;
      matchedName = matchedMaster?.name || matchedName || 'Staff User';
    } else {
      if (!matchedMaster && !isStaffRole(serverRole)) {
        return {
          ok: false,
          error:
            'No active Workforce Master profile matches your MojoAuth email or mobile number.',
        };
      }
      resolvedRole = isStaffRole(serverRole) ? serverRole : 'client';
      matchedEmail =
        verifiedEmail ||
        normalizeEmail(matchedMaster?.portalEmail || matchedMaster?.email) ||
        `mojo.wf.${verifiedLast10 || subjectId.slice(0, 10)}@mojoauth.orderbook`;
      matchedName = matchedMaster?.name || matchedName || 'Workforce Member';
    }
  } else if (requestedPortal === 'agent') {
    const allAgents = await db.select().from(agents);
    const matchedAgent = allAgents.find(
      (a) =>
        (verifiedEmail && normalizeEmail(a.portalGmail) === verifiedEmail) ||
        (verifiedLast10 && phonesMatch(a.phone, verifiedLast10))
    );

    if (!matchedAgent) {
      return {
        ok: false,
        error:
          'No Sales Agent account matches your MojoAuth email or mobile number. Ask an Admin to register your details under Agents.',
      };
    }
    if (!matchedAgent.portalEnabled || matchedAgent.approvalStatus === 'Suspended') {
      return {
        ok: false,
        error: `Agent Portal access is currently inactive for ${matchedAgent.name}. Please contact your Admin.`,
      };
    }
    if (!matchedAgent.portalGmail.trim()) {
      return {
        ok: false,
        error: `Agent ${matchedAgent.name} needs a Portal Gmail configured on file so assigned parties can load.`,
      };
    }

    matchedEmail = normalizeEmail(matchedAgent.portalGmail);
    matchedName = matchedAgent.name || matchedName || 'Sales Agent';
    resolvedRole = 'client';
  } else if (requestedPortal === 'client') {
    const allParties = await db.select().from(parties);
    const matchedParty = allParties.find((p) => {
      const status = String(p.accountStatus || 'Active').toLowerCase();
      if (status === 'suspended' || status === 'inactive') return false;
      return (
        (verifiedEmail && normalizeEmail(p.portalGmail) === verifiedEmail) ||
        (verifiedLast10 && phonesMatch(p.phone, verifiedLast10))
      );
    });

    if (!matchedParty) {
      return {
        ok: false,
        error:
          'No active Buyer Party matches your MojoAuth email or mobile number. Ask Thakur Handloom to save your email or mobile on your Party profile.',
      };
    }

    scopedPartyId = matchedParty.id;
    scopedPartyCode = matchedParty.code;
    matchedEmail =
      normalizeEmail(matchedParty.portalGmail) ||
      verifiedEmail ||
      `client.${matchedParty.code.toLowerCase()}@party.orderbook`;
    matchedName = matchedParty.name || matchedName || 'Client';
    resolvedRole = 'client';
  } else if (requestedPortal === 'vendor') {
    const allVendors = await db.select().from(vendors);
    const matchedVendor = allVendors.find(
      (v) =>
        (verifiedEmail && normalizeEmail(v.portalGmail) === verifiedEmail) ||
        (verifiedLast10 && phonesMatch(v.phone, verifiedLast10))
    );

    if (!matchedVendor) {
      return {
        ok: false,
        error:
          'No Vendor account matches your MojoAuth email or mobile number. Ask an Admin to add your details under Vendors.',
      };
    }
    if (!matchedVendor.portalEnabled) {
      return {
        ok: false,
        error: `Vendor Portal access is currently disabled for ${matchedVendor.name}. Please contact Admin.`,
      };
    }
    if (!matchedVendor.portalGmail.trim()) {
      return {
        ok: false,
        error: `Vendor ${matchedVendor.name} needs a Portal Gmail configured on file.`,
      };
    }

    matchedEmail = normalizeEmail(matchedVendor.portalGmail);
    matchedName = matchedVendor.name || matchedName || 'Vendor';
    resolvedRole = 'client';
  }

  const existingUsers = await db
    .select()
    .from(users)
    .where(eq(users.email, matchedEmail))
    .limit(1);

  if (isStaffRole(resolvedRole) && matchedEmail) {
    const staffMatch = await db
      .select()
      .from(staffRoles)
      .where(eq(staffRoles.email, matchedEmail))
      .limit(1);
    if (staffMatch[0]?.active) {
      const sr = staffMatch[0].role;
      if (sr === 'super_admin' || sr === 'admin' || sr === 'data_operator') {
        resolvedRole = sr;
      }
    }
  }

  const uid =
    existingUsers[0]?.uid ||
    (scopedPartyId ? `party_${scopedPartyId}` : `mojo_${crypto.createHash('sha256').update(subjectId || matchedEmail).digest('hex').slice(0, 16)}`);

  const userRow = await getOrCreateUserRecord({
    uid,
    email: matchedEmail,
    displayName: matchedName,
    role: resolvedRole,
    companyName: isStaffRole(resolvedRole) ? 'Thakur Handloom' : '',
    currency: existingUsers[0]?.currency || 'INR',
  });

  const { token: sessionToken, expiresAtIso } = signWhatsAppSessionToken({
    uid: userRow.uid,
    email: userRow.email,
    displayName: userRow.displayName || matchedName,
    phone: formattedPhone,
    portal: requestedPortal,
    role: resolvedRole,
    ...(scopedPartyId ? { partyId: scopedPartyId } : {}),
    ...(scopedPartyCode ? { partyCode: scopedPartyCode } : {}),
  });

  const profile: UserProfile = {
    uid: userRow.uid,
    email: userRow.email,
    username: userRow.username || '',
    displayName: userRow.displayName || matchedName,
    role: resolvedRole,
    companyName:
      userRow.companyName || (isStaffRole(resolvedRole) ? 'Thakur Handloom' : ''),
    currency: userRow.currency === 'USD' ? 'USD' : 'INR',
    totpEnabled: Boolean(userRow.totpEnabled),
    totpEnrolledAt: userRow.totpEnrolledAt || '',
  };

  return {
    ok: true,
    session: {
      token: sessionToken,
      expiresAtIso,
      portal: requestedPortal,
      phone: formattedPhone,
      ...(scopedPartyId ? { partyId: scopedPartyId } : {}),
      ...(scopedPartyCode ? { partyCode: scopedPartyCode } : {}),
      authProvider: 'mojoauth',
      user: {
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName || matchedName,
        emailVerified: true,
        ...(formattedPhone ? { phoneNumber: formattedPhone } : {}),
      },
      profile,
    },
  };
}

export function mountMojoAuthRoutes(app: express.Express): void {
  // Public config status (never returns MOJOAUTH_CLIENT_ID or MOJOAUTH_CLIENT_SECRET)
  app.get('/api/auth/mojoauth/config', (_req, res) => {
    const cfg = getMojoAuthConfig();
    return res.json({
      configured: cfg.configured,
      missing: cfg.missing,
      issuer: cfg.issuer,
      redirectUri: cfg.redirectUri,
    });
  });

  // 1. Return MojoAuth's authorization URL + set browser-bound CSRF state nonce cookie
  const handleAuthUrl: express.RequestHandler = async (req, res) => {
    const clientIp = getTrustedClientIp(req);
    const rate = consumeRateLimit('mojoauth_oauth', `url:${clientIp}`, {
      path: req.originalUrl,
      method: req.method,
    });
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a few minutes and try again.',
        retryAfterSeconds: rate.retryAfterSeconds,
      });
    }

    const cfg = getMojoAuthConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        error:
          'MojoAuth is not configured yet. Add MOJOAUTH_CLIENT_ID and MOJOAUTH_CLIENT_SECRET in Settings → Secrets.',
        missing: cfg.missing,
      });
    }

    const requestedPortalRaw =
      typeof req.query['portal'] === 'string'
        ? req.query['portal'].trim().toLowerCase()
        : 'client';
    const portal: PortalSelection = ALLOWED_PORTALS.has(
      requestedPortalRaw as PortalSelection
    )
      ? (requestedPortalRaw as PortalSelection)
      : 'client';

    const endpoints = await resolveMojoAuthEndpoints(cfg.issuer);
    const { state, nonce, codeChallenge } = createOAuthState(portal);

    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      response_type: 'code',
      scope: 'openid profile email phone',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    return res.json({
      url: `${endpoints.authorizationEndpoint}?${params.toString()}`,
    });
  };

  app.get('/api/auth/url', handleAuthUrl);
  app.get('/api/auth/mojoauth/url', handleAuthUrl);

  // 2. Callback handler — registered BOTH with and without trailing slash
  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const clientIp = getTrustedClientIp(req);
    const rate = consumeRateLimit('mojoauth_oauth', `cb:${clientIp}`, {
      path: req.originalUrl,
      method: req.method,
    });

    const errorParam =
      typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const errorDescription =
      typeof req.query['error_description'] === 'string'
        ? req.query['error_description']
        : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state =
      typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

    if (!rate.allowed) {
      return res
        .status(429)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'Too many sign-in attempts. Please wait a few minutes and try again.'
          )
        );
    }

    if (errorParam) {
      return res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            errorDescription || errorParam || 'MojoAuth sign-in was cancelled.'
          )
        );
    }

    const verifiedState = consumeOAuthState(state, stateNonce);
    if (!code || !verifiedState) {
      return res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'Invalid or expired sign-in state. Please allow cookies and retry.'
          )
        );
    }

    const cfg = getMojoAuthConfig();
    if (!cfg.configured) {
      return res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'MojoAuth credentials are not configured on the server.'
          )
        );
    }

    try {
      const endpoints = await resolveMojoAuthEndpoints(cfg.issuer);

      // Exchange authorization code + PKCE verifier for tokens on the server
      const tokenResp = await fetch(endpoints.tokenEndpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          code,
          code_verifier: verifiedState.codeVerifier,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
        signal: AbortSignal.timeout(10_000),
      });

      const tokenText = await tokenResp.text();
      let tokenData: {
        access_token?: string;
        id_token?: string;
        error?: string;
        error_description?: string;
      } | null = null;
      try {
        tokenData = tokenText ? JSON.parse(tokenText) : null;
      } catch {
        tokenData = null;
      }

      if (!tokenResp.ok || !tokenData?.access_token) {
        console.warn(
          'MojoAuth token exchange failed:',
          tokenResp.status,
          tokenData?.error || 'no access_token'
        );
        return res
          .status(400)
          .type('html')
          .send(
            renderOAuthCallbackHtml(
              false,
              tokenData?.error_description ||
                'MojoAuth token exchange failed. Check your Client ID, Client Secret, and Callback URL.'
            )
          );
      }

      // Fetch verified user claims from MojoAuth userinfo endpoint
      let userinfo: Record<string, unknown> = {};
      try {
        const uiResp = await fetch(endpoints.userinfoEndpoint, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${tokenData.access_token}`,
          },
          signal: AbortSignal.timeout(8_000),
        });
        if (uiResp.ok) {
          const parsedUi = await uiResp.json();
          if (parsedUi && typeof parsedUi === 'object') {
            userinfo = parsedUi as Record<string, unknown>;
          }
        }
      } catch {
        // Fall back to id_token claims if userinfo call failed transiently
      }

      const idClaims =
        typeof tokenData.id_token === 'string'
          ? decodeJwtPayloadUnsafe(tokenData.id_token) || {}
          : {};

      const verifiedEmail = normalizeEmail(
        userinfo.email || idClaims.email || ''
      );
      const verifiedPhoneDigits = normalizePhoneDigits(
        userinfo.phone ||
          userinfo.phone_number ||
          idClaims.phone ||
          idClaims.phone_number ||
          ''
      );
      const displayName = String(
        userinfo.name ||
          userinfo.given_name ||
          idClaims.name ||
          verifiedEmail.split('@')[0] ||
          'Portal User'
      ).trim();
      const subjectId = String(userinfo.sub || idClaims.sub || '').trim();

      if (!verifiedEmail && !phoneLast10(verifiedPhoneDigits)) {
        return res
          .status(400)
          .type('html')
          .send(
            renderOAuthCallbackHtml(
              false,
              'MojoAuth did not return a verified email or mobile number for your account.'
            )
          );
      }

      const resolved = await resolveErpAccountFromMojoIdentity({
        requestedPortal: verifiedState.portal,
        verifiedEmail,
        verifiedPhoneDigits,
        displayName,
        subjectId,
      });

      if (!resolved.ok) {
        return res
          .status(400)
          .type('html')
          .send(renderOAuthCallbackHtml(false, resolved.error));
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveOAuthSession(sessionId, resolved.session);

      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_SESSION_COOKIE_OPTIONS,
        maxAge: 12 * 60 * 60 * 1000,
      });

      return res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('MojoAuth callback error:', err);
      // Never return 502/503/504 (intercepted by AI Studio Nginx warmup.html)
      return res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'Could not complete MojoAuth sign-in. Please try again.'
          )
        );
    }
  });

  // 3. Session status endpoint (returns resolved OrderBook session over credentialed same-origin fetch)
  app.get('/api/auth/status', (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getOAuthSession(sid);
    if (!session) {
      return res.json({ connected: false });
    }
    return res.json({
      connected: true,
      session,
    });
  });

  // 4. Logout endpoint — strictly enforces exact Origin header against SameSite=None CSRF
  app.post('/api/auth/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteOAuthSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_SESSION_COOKIE_OPTIONS);
    return res.json({ ok: true });
  });
}
