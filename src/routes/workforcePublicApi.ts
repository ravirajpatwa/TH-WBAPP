import express from 'express';
import { db } from '../db/index.ts';
import { masters } from '../db/schema.ts';
import { isWorkforceMasterCategory } from '../types.ts';
import {
  buildWorkforceScorecard,
  verifyAttendancePinHash,
  verifyPhoneLast4,
} from '../utils/workforceScorecard.ts';

import {
  clearRateLimitKey,
  getTrustedClientIp,
  isRateLimitExceeded,
  recordRateLimitHit,
} from '../lib/rateLimiter.ts';

const router = express.Router();

const IP_WINDOW_MS = 15 * 60 * 1000;
const IP_MAX_FAILURES = 15;
const CODE_WINDOW_MS = 10 * 60 * 1000;
const CODE_MAX_FAILURES = 8;

const UNIFORM_AUTH_ERROR =
  'Invalid Staff Code or verification digits. Check your Staff Code and the last 4 digits of your registered mobile (or Attendance PIN).';

router.post('/workforce-lookup', async (req, res) => {
  try {
    const clientIp = getTrustedClientIp(req);

    const rawCode = String(req.body?.staffCode || '').trim().toUpperCase().slice(0, 32);
    const rawPasscode = String(req.body?.passcode || '').trim().slice(0, 12);
    const rawMonthKey = String(req.body?.monthKey || '').trim().slice(0, 10);

    if (!rawCode || !rawPasscode) {
      return res.status(400).json({
        error:
          'Enter both your Staff Code and your 4-digit mobile suffix or Attendance PIN.',
      });
    }

    const ipKey = `ip:${clientIp}`;
    const codeKey = `code:${rawCode}`;
    const ipExceeded = isRateLimitExceeded('workforce_lookup', ipKey, {
      maxOverride: IP_MAX_FAILURES,
      windowMsOverride: IP_WINDOW_MS,
      path: req.originalUrl,
      method: req.method,
    });
    const codeExceeded = isRateLimitExceeded('workforce_lookup', codeKey, {
      maxOverride: CODE_MAX_FAILURES,
      windowMsOverride: CODE_WINDOW_MS,
      path: req.originalUrl,
      method: req.method,
    });

    if (ipExceeded.exceeded || codeExceeded.exceeded) {
      const retryAfter = Math.max(ipExceeded.retryAfterSeconds, codeExceeded.retryAfterSeconds, 60);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error:
          'Too many lookup attempts. Please wait 10 minutes or ask your Supervisor for assistance.',
        retryAfterSeconds: retryAfter,
      });
    }

    const allMasters = await db.select().from(masters);
    const matchedWorker = allMasters.find(
      (m) =>
        isWorkforceMasterCategory(m.category) &&
        m.code.trim().toUpperCase() === rawCode
    );

    if (!matchedWorker || matchedWorker.status === 'Inactive') {
      recordRateLimitHit('workforce_lookup', ipKey, IP_WINDOW_MS);
      recordRateLimitHit('workforce_lookup', codeKey, CODE_WINDOW_MS);
      return res.status(401).json({ error: UNIFORM_AUTH_ERROR });
    }

    let verified = false;
    if (matchedWorker.attendancePinSet && matchedWorker.attendancePinHash) {
      verified = verifyAttendancePinHash(rawPasscode, matchedWorker.attendancePinHash);
    } else {
      verified = verifyPhoneLast4(rawPasscode, matchedWorker.phone);
    }

    if (!verified) {
      recordRateLimitHit('workforce_lookup', ipKey, IP_WINDOW_MS);
      recordRateLimitHit('workforce_lookup', codeKey, CODE_WINDOW_MS);
      return res.status(401).json({ error: UNIFORM_AUTH_ERROR });
    }

    // Clear per-code failure count upon successful verification
    clearRateLimitKey('workforce_lookup', codeKey);

    const payload = await buildWorkforceScorecard({
      workerRow: matchedWorker,
      requestedMonthKey: rawMonthKey,
      accessMode: 'staff_code_lookup',
      includeEmail: false,
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.json(payload);
  } catch (err) {
    console.error('Workforce Staff Code lookup error:', err);
    return res.status(500).json({
      error: 'Unable to load attendance scorecard right now. Please retry shortly.',
    });
  }
});

export default router;
