import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { agents, masters, parties, staffRoles, users, vendors } from '../db/schema.ts';
import { getOrCreateUserRecord, resolveServerUserRole } from '../middleware/auth.ts';
import { signWhatsAppSessionToken } from '../lib/whatsappSession.ts';
import { consumeRateLimit, getTrustedClientIp } from '../lib/rateLimiter.ts';
import {
  isStaffRole,
  type PortalSelection,
  type UserProfile,
  type UserRole,
} from '../types.ts';

const router = express.Router();

const OTPLESS_USER_DETAILS_URL = 'https://api.otpless.com/api/v1/user/getUserDetails';
const ALLOWED_PORTALS = new Set<PortalSelection>([
  'staff',
  'workforce',
  'agent',
  'client',
  'vendor',
]);

function getOtplessConfig() {
  const appId = (process.env.OTPLESS_APP_ID || '').trim();
  const clientId = (process.env.OTPLESS_CLIENT_ID || '').trim();
  const clientSecret = (process.env.OTPLESS_CLIENT_SECRET || '').trim();

  const isPlaceholder = (v: string) =>
    !v || v.startsWith('MY_OTPLESS_') || v === 'YOUR_OTPLESS_APP_ID';

  const missing: string[] = [];
  if (isPlaceholder(appId)) missing.push('OTPLESS_APP_ID');
  if (isPlaceholder(clientId)) missing.push('OTPLESS_CLIENT_ID');
  if (isPlaceholder(clientSecret)) missing.push('OTPLESS_CLIENT_SECRET');

  return {
    appId: isPlaceholder(appId) ? '' : appId,
    clientId: isPlaceholder(clientId) ? '' : clientId,
    clientSecret: isPlaceholder(clientSecret) ? '' : clientSecret,
    configured: missing.length === 0,
    missing,
  };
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

function extractOtplessPhoneAndName(payload: unknown): {
  phone: string;
  name: string;
  email: string;
} {
  if (!payload || typeof payload !== 'object') {
    return { phone: '', name: '', email: '' };
  }
  const root = payload as Record<string, unknown>;
  const data =
    root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root;

  const waObj =
    data.whatsapp && typeof data.whatsapp === 'object'
      ? (data.whatsapp as Record<string, unknown>)
      : null;

  const identities = Array.isArray(data.identities)
    ? (data.identities as Array<Record<string, unknown>>)
    : [];
  const waIdentity = identities.find(
    (id) =>
      String(id.channel || '').toUpperCase() === 'WHATSAPP' ||
      String(id.identityType || '').toUpperCase() === 'MOBILE'
  );

  const phoneCandidates = [
    waObj?.phone_number,
    waObj?.phoneNumber,
    waIdentity?.identityValue,
    data.phone_number,
    data.phoneNumber,
    data.mobile,
    data.waNumber,
  ];
  const phone = phoneCandidates
    .map((c) => normalizePhoneDigits(c))
    .find((d) => d.length >= 10) || '';

  const nameCandidates = [
    waObj?.name,
    waIdentity?.name,
    data.name,
    data.waName,
  ];
  const name =
    nameCandidates.map((c) => String(c || '').trim()).find(Boolean) || '';

  const emailObj =
    data.email && typeof data.email === 'object'
      ? (data.email as Record<string, unknown>)
      : null;
  const email = String(
    emailObj?.email || (typeof data.email === 'string' ? data.email : '') || ''
  )
    .trim()
    .toLowerCase();

  return { phone, name, email };
}

/**
 * GET /api/auth/whatsapp/config
 * Public endpoint returning ONLY whether OTPLess is configured and the public App ID.
 * Never exposes OTPLESS_CLIENT_ID or OTPLESS_CLIENT_SECRET.
 */
router.get('/config', (_req, res) => {
  const cfg = getOtplessConfig();
  return res.json({
    configured: cfg.configured,
    appId: cfg.configured ? cfg.appId : '',
    missing: cfg.missing,
  });
});

/**
 * POST /api/auth/whatsapp/verify
 * Verifies an opaque OTPLess auth token server-side via api.otpless.com,
 * matches the verified WhatsApp phone number against pre-registered ERP accounts,
 * and mints a short-lived HMAC-signed Bearer session token.
 */
router.post('/verify', async (req, res) => {
  const clientIp = getTrustedClientIp(req);
  const rateCheck = consumeRateLimit('whatsapp_auth_verify', clientIp, {
    path: req.originalUrl,
    method: req.method,
  });
  if (!rateCheck.allowed) {
    res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
    return res.status(429).json({
      error: 'Too many WhatsApp login attempts. Please wait a few minutes and try again.',
      retryAfterSeconds: rateCheck.retryAfterSeconds,
    });
  }

  const cfg = getOtplessConfig();
  if (!cfg.configured) {
    return res.status(503).json({
      error:
        'WhatsApp Sign-In is not configured yet. Add OTPLESS_APP_ID, OTPLESS_CLIENT_ID, and OTPLESS_CLIENT_SECRET in Settings → Secrets.',
    });
  }

  const body = (req.body || {}) as { token?: unknown; portal?: unknown };
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const requestedPortal = (
    typeof body.portal === 'string' ? body.portal.trim().toLowerCase() : 'client'
  ) as PortalSelection;

  if (!token || token.length > 4096) {
    return res.status(400).json({ error: 'Valid WhatsApp verification token is required.' });
  }
  if (!ALLOWED_PORTALS.has(requestedPortal)) {
    return res.status(400).json({ error: 'Invalid portal selection.' });
  }

  // 1. Verify opaque token server-side with OTPLess REST API
  let otplessPayload: unknown;
  try {
    const resp = await fetch(OTPLESS_USER_DETAILS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        clientId: cfg.clientId,
        clientSecret: cfg.clientSecret,
      },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(10_000),
    });

    const text = await resp.text();
    try {
      otplessPayload = text ? JSON.parse(text) : null;
    } catch {
      otplessPayload = null;
    }

    if (!resp.ok || !otplessPayload) {
      return res.status(401).json({
        error: 'WhatsApp verification failed or expired. Please try signing in again.',
      });
    }
  } catch (err) {
    console.warn(
      'OTPLess verification network error:',
      err instanceof Error ? err.message : String(err)
    );
    return res.status(502).json({
      error: 'Could not reach WhatsApp verification service. Please retry in a moment.',
    });
  }

  const extracted = extractOtplessPhoneAndName(otplessPayload);
  const verifiedLast10 = phoneLast10(extracted.phone);
  if (!verifiedLast10) {
    return res.status(401).json({
      error: 'No verified WhatsApp mobile number was returned. Please try again.',
    });
  }

  const formattedPhone =
    extracted.phone.length > 10 ? `+${extracted.phone}` : `+91${verifiedLast10}`;

  try {
    let matchedEmail = '';
    let matchedName = extracted.name || '';
    let resolvedRole: UserRole = 'client';
    let effectivePortal: PortalSelection = requestedPortal;

    if (requestedPortal === 'staff' || requestedPortal === 'workforce') {
      const allMasters = await db.select().from(masters);
      const matchedMaster = allMasters.find(
        (m) => m.status !== 'Inactive' && phonesMatch(m.phone, verifiedLast10)
      );

      if (!matchedMaster) {
        return res.status(403).json({
          error: `WhatsApp number ${formattedPhone} is not registered in Workforce / Staff Masters. Ask an Admin to add your mobile number in Workforce Masters first.`,
        });
      }

      const candidateEmail = (matchedMaster.portalEmail || matchedMaster.email || '')
        .trim()
        .toLowerCase();

      if (requestedPortal === 'staff') {
        let serverRole: UserRole = candidateEmail
          ? await resolveServerUserRole(candidateEmail, true)
          : 'client';

        // Also allow active Master records with Portal Access explicitly enabled
        if (!isStaffRole(serverRole) && matchedMaster.portalEnabled) {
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
          return res.status(403).json({
            error: `WhatsApp number ${formattedPhone} (${matchedMaster.name}) does not have Staff Portal access enabled. Ask an Admin to enable Portal Access on your Master record, or switch to the Workforce portal.`,
          });
        }

        resolvedRole = serverRole;
        matchedEmail = candidateEmail || `wa.staff.${verifiedLast10}@whatsapp.orderbook`;
        matchedName = matchedMaster.name || matchedName || 'Staff User';
      } else {
        // Workforce portal
        const serverRole: UserRole = candidateEmail
          ? await resolveServerUserRole(candidateEmail, true)
          : 'client';
        resolvedRole = isStaffRole(serverRole) ? serverRole : 'client';
        matchedEmail = candidateEmail || `wa.wf.${verifiedLast10}@whatsapp.orderbook`;
        matchedName = matchedMaster.name || matchedName || 'Workforce Member';
      }
    } else if (requestedPortal === 'agent') {
      const allAgents = await db.select().from(agents);
      const matchedAgent = allAgents.find((a) => phonesMatch(a.phone, verifiedLast10));

      if (!matchedAgent) {
        return res.status(403).json({
          error: `WhatsApp number ${formattedPhone} is not linked to any Sales Agent record. Ask an Admin to add your mobile number under Agents.`,
        });
      }
      if (!matchedAgent.portalEnabled) {
        return res.status(403).json({
          error: `Agent Portal access is currently disabled for ${matchedAgent.name}. Please contact your Admin.`,
        });
      }
      if (!matchedAgent.portalGmail.trim()) {
        return res.status(403).json({
          error: `Agent ${matchedAgent.name} needs a linked Portal Gmail on file so orders and assigned parties can load. Ask an Admin to set Portal Gmail on your Agent record.`,
        });
      }

      matchedEmail = matchedAgent.portalGmail.trim().toLowerCase();
      matchedName = matchedAgent.name || matchedName || 'Sales Agent';
      resolvedRole = 'client';
    } else if (requestedPortal === 'client') {
      const allParties = await db.select().from(parties);
      const matchedParty = allParties.find((p) => phonesMatch(p.phone, verifiedLast10));

      if (!matchedParty) {
        return res.status(403).json({
          error: `WhatsApp number ${formattedPhone} is not registered with any Buyer Party account. Ask Thakur Handloom to save your WhatsApp number on your Party profile.`,
        });
      }
      if (!matchedParty.portalEnabled) {
        return res.status(403).json({
          error: `Client Portal access is not enabled yet for ${matchedParty.name}. Please contact your account manager.`,
        });
      }
      if (!matchedParty.portalGmail.trim()) {
        return res.status(403).json({
          error: `Party ${matchedParty.name} needs a Portal Gmail configured on file so your orders and packing slips can sync. Ask an Admin to update your Party profile.`,
        });
      }

      matchedEmail = matchedParty.portalGmail.trim().toLowerCase();
      matchedName = matchedParty.name || matchedName || 'Client';
      resolvedRole = 'client';
    } else if (requestedPortal === 'vendor') {
      const allVendors = await db.select().from(vendors);
      const matchedVendor = allVendors.find((v) => phonesMatch(v.phone, verifiedLast10));

      if (!matchedVendor) {
        return res.status(403).json({
          error: `WhatsApp number ${formattedPhone} is not registered with any Vendor account. Ask an Admin to add your number under Vendors.`,
        });
      }
      if (!matchedVendor.portalEnabled) {
        return res.status(403).json({
          error: `Vendor Portal access is currently disabled for ${matchedVendor.name}. Please contact Admin.`,
        });
      }
      if (!matchedVendor.portalGmail.trim()) {
        return res.status(403).json({
          error: `Vendor ${matchedVendor.name} needs a Portal Gmail configured on file. Ask an Admin to update your Vendor profile.`,
        });
      }

      matchedEmail = matchedVendor.portalGmail.trim().toLowerCase();
      matchedName = matchedVendor.name || matchedName || 'Vendor';
      resolvedRole = 'client';
    }

    // Reuse existing user UID if this email already has a users record, else deterministic WA uid
    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.email, matchedEmail))
      .limit(1);

    // Also check active staffRoles if email exists there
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

    const uid = existingUsers[0]?.uid || `wa_${verifiedLast10}`;

    const userRow = await getOrCreateUserRecord({
      uid,
      email: matchedEmail,
      displayName: matchedName,
      role: resolvedRole,
      companyName: 'Thakur Handloom',
      currency: existingUsers[0]?.currency || 'INR',
    });

    const { token: sessionToken, expiresAtIso } = signWhatsAppSessionToken({
      uid: userRow.uid,
      email: userRow.email,
      displayName: userRow.displayName || matchedName,
      phone: formattedPhone,
      portal: effectivePortal,
      role: resolvedRole,
    });

    const profile: UserProfile = {
      uid: userRow.uid,
      email: userRow.email,
      username: userRow.username || '',
      displayName: userRow.displayName || matchedName,
      role: resolvedRole,
      companyName: userRow.companyName || (isStaffRole(resolvedRole) ? 'Thakur Handloom' : ''),
      currency: userRow.currency === 'USD' ? 'USD' : 'INR',
      totpEnabled: Boolean(userRow.totpEnabled),
      totpEnrolledAt: userRow.totpEnrolledAt || '',
    };

    return res.json({
      token: sessionToken,
      expiresAtIso,
      portal: effectivePortal,
      phone: formattedPhone,
      user: {
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName || matchedName,
        emailVerified: true,
        phoneNumber: formattedPhone,
      },
      profile,
    });
  } catch (error) {
    console.error('WhatsApp login resolution failed:', error);
    return res.status(500).json({
      error: 'Unable to complete WhatsApp sign-in right now. Please try again.',
    });
  }
});

export default router;
