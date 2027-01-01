import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { parties, users } from '../db/schema.ts';
import { getOrCreateUserRecord } from '../middleware/auth.ts';
import { signWhatsAppSessionToken } from '../lib/whatsappSession.ts';
import {
  clearRateLimitKey,
  getTrustedClientIp,
  isRateLimitExceeded,
  recordRateLimitHit,
} from '../lib/rateLimiter.ts';
import { verifyPhoneLast4 } from '../utils/workforceScorecard.ts';
import type { UserProfile } from '../types.ts';

const router = express.Router();

const IP_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_FAILURES = 15;
const CODE_WINDOW_MS = 10 * 60 * 1000;
const CODE_MAX_FAILURES = 8;

const UNIFORM_CLIENT_AUTH_ERROR =
  'Invalid Client Code or mobile verification digits. Check your Party Code and the last 4 digits of your registered mobile number.';

/**
 * POST /api/auth/client-code/signin
 * Verifies a Buyer Party's Client Code + last 4 digits of their registered mobile number
 * on the server (with constant-time comparison and per-IP/per-code rate limiting),
 * then mints a 12-hour HMAC-SHA256 signed Bearer session token scoped strictly to that Party.
 */
router.post('/signin', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const clientIp = getTrustedClientIp(req);

    const rawCode = String(req.body?.clientCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 24);
    const rawPasscode = String(req.body?.passcode || '')
      .replace(/\D/g, '')
      .slice(0, 6);

    if (rawCode.length < 2 || rawPasscode.length !== 4) {
      return res.status(400).json({
        error: 'Enter your Client Code and the last 4 digits of your registered mobile number.',
      });
    }

    const ipKey = `ip:${clientIp}`;
    const codeKey = `client:${rawCode}`;

    const ipExceeded = isRateLimitExceeded('client_code_signin', ipKey, {
      maxOverride: IP_MAX_FAILURES,
      windowMsOverride: IP_WINDOW_MS,
      path: req.originalUrl,
      method: req.method,
    });
    const codeExceeded = isRateLimitExceeded('client_code_signin', codeKey, {
      maxOverride: CODE_MAX_FAILURES,
      windowMsOverride: CODE_WINDOW_MS,
      path: req.originalUrl,
      method: req.method,
    });

    if (ipExceeded.exceeded || codeExceeded.exceeded) {
      const retryAfter = Math.max(
        ipExceeded.retryAfterSeconds,
        codeExceeded.retryAfterSeconds,
        60
      );
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error:
          'Too many Client Code sign-in attempts. Please wait 10–15 minutes or contact Thakur Handloom.',
        retryAfterSeconds: retryAfter,
      });
    }

    const allParties = await db.select().from(parties);
    const matchedParty = allParties.find(
      (p) => (p.code || '').trim().toUpperCase() === rawCode
    );

    if (!matchedParty) {
      recordRateLimitHit('client_code_signin', ipKey, IP_WINDOW_MS);
      recordRateLimitHit('client_code_signin', codeKey, CODE_WINDOW_MS);
      return res.status(401).json({ error: UNIFORM_CLIENT_AUTH_ERROR });
    }

    const accountStatus = String(matchedParty.accountStatus || 'Active')
      .trim()
      .toLowerCase();
    if (accountStatus === 'suspended' || accountStatus === 'inactive') {
      return res.status(403).json({
        error: `This Buyer Party account is currently ${matchedParty.accountStatus}. Please contact the Thakur Handloom office.`,
      });
    }

    const verified = verifyPhoneLast4(rawPasscode, matchedParty.phone || '');
    if (!verified) {
      recordRateLimitHit('client_code_signin', ipKey, IP_WINDOW_MS);
      recordRateLimitHit('client_code_signin', codeKey, CODE_WINDOW_MS);
      return res.status(401).json({ error: UNIFORM_CLIENT_AUTH_ERROR });
    }

    // Clear per-code failure counter upon successful verification
    clearRateLimitKey('client_code_signin', codeKey);

    const linkedGmail = (matchedParty.portalGmail || '').trim().toLowerCase();
    const sessionEmail =
      linkedGmail || `client.${rawCode.toLowerCase()}@clientcode.orderbook`;
    const displayName = (matchedParty.name || rawCode).trim().slice(0, 120);

    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.email, sessionEmail))
      .limit(1);

    const uid = existingUsers[0]?.uid || `cli_${matchedParty.id}`;

    const userRow = await getOrCreateUserRecord({
      uid,
      email: sessionEmail,
      displayName,
      role: 'client',
      companyName: displayName,
      currency: existingUsers[0]?.currency || 'INR',
    });

    const { token: sessionToken, expiresAtIso } = signWhatsAppSessionToken({
      uid: userRow.uid,
      email: userRow.email,
      displayName: userRow.displayName || displayName,
      phone: matchedParty.phone || '',
      portal: 'client',
      role: 'client',
      partyId: matchedParty.id,
      partyCode: matchedParty.code,
    });

    const profile: UserProfile = {
      uid: userRow.uid,
      email: userRow.email,
      username: userRow.username || '',
      displayName: userRow.displayName || displayName,
      role: 'client',
      companyName: displayName,
      currency: userRow.currency === 'USD' ? 'USD' : 'INR',
      totpEnabled: Boolean(userRow.totpEnabled),
      totpEnrolledAt: userRow.totpEnrolledAt || '',
    };

    return res.json({
      token: sessionToken,
      expiresAtIso,
      portal: 'client' as const,
      phone: matchedParty.phone || '',
      partyId: matchedParty.id,
      partyCode: matchedParty.code,
      user: {
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName || displayName,
        emailVerified: true,
        phoneNumber: matchedParty.phone || '',
      },
      profile,
    });
  } catch (err) {
    console.error('Client Code sign-in error:', err);
    return res.status(500).json({
      error: 'Unable to complete Client Code sign-in right now. Please retry shortly.',
    });
  }
});

export default router;
