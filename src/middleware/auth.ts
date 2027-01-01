import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { verifyUnifiedBearerToken } from '../lib/whatsappSession.ts';
import { db } from '../db/index.ts';
import { staffRoles, users } from '../db/schema.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  emailToStaffDocId,
  isAdminOrAbove,
  isStaffRole,
  type UserRole,
} from '../types.ts';

export interface CallerIdentity {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  role: UserRole;
  isStaff: boolean;
  isAdminOrAbove: boolean;
  isSuperAdmin: boolean;
  partyId?: string;
  partyCode?: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  caller?: CallerIdentity;
}

export async function resolveServerUserRole(
  email: string,
  emailVerified: boolean
): Promise<UserRole> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!emailVerified || !cleanEmail) {
    return 'client';
  }
  if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
    return 'super_admin';
  }
  const staffId = emailToStaffDocId(cleanEmail);
  const rows = await db
    .select()
    .from(staffRoles)
    .where(eq(staffRoles.id, staffId))
    .limit(1);

  const row = rows[0];
  if (
    row &&
    row.active &&
    (row.role === 'super_admin' ||
      row.role === 'admin' ||
      row.role === 'data_operator')
  ) {
    return row.role;
  }
  return 'client';
}

export async function getOrCreateUserRecord(params: {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyName?: string;
  currency?: string;
}) {
  const now = new Date();
  const cleanEmail = params.email.trim().toLowerCase();
  const safeName = (params.displayName || cleanEmail.split('@')[0] || 'User').slice(0, 120);
  const safeCompany = (params.companyName ?? '').slice(0, 120);
  const safeCurrency = params.currency === 'USD' ? 'USD' : 'INR';
  const defaultUsername = (safeName || cleanEmail.split('@')[0] || 'user')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/[._-]{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32);

  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      const updated = await db
        .update(users)
        .set({
          email: cleanEmail,
          displayName: current.displayName || safeName,
          username: current.username || defaultUsername,
          role: params.role,
          updatedAt: now,
        })
        .where(eq(users.uid, params.uid))
        .returning();
      return updated[0] || current;
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: cleanEmail,
        username: defaultUsername,
        displayName: safeName,
        role: params.role,
        companyName: isStaffRole(params.role) ? safeCompany || 'Thakur Handloom' : '',
        currency: safeCurrency,
        totpEnabled: false,
        totpEnrolledAt: '',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          role: params.role,
          updatedAt: now,
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUserRecord:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Empty token' });
  }

  let verified;
  try {
    verified = await verifyUnifiedBearerToken(token);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`Auth token rejected: ${msg}`);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }

  const email = verified.email;
  const emailVerified = verified.emailVerified;
  if (!email || !emailVerified) {
    return res.status(401).json({ error: 'Unauthorized: Verified identity is required' });
  }

  let role: UserRole;
  try {
    const dbRole = await resolveServerUserRole(email, emailVerified);
    role =
      verified.authMethod === 'whatsapp' &&
      !isStaffRole(dbRole) &&
      verified.whatsappRole &&
      isStaffRole(verified.whatsappRole)
        ? verified.whatsappRole
        : dbRole;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`Database role lookup temporarily unavailable: ${msg}`);
    return res.status(503).json({
      error: 'Database is waking up. Please retry in a moment.',
    });
  }

  req.user = verified.firebaseDecoded;
  req.caller = {
    uid: verified.uid,
    email,
    displayName: verified.displayName,
    emailVerified,
    role,
    isStaff: isStaffRole(role),
    isAdminOrAbove: isAdminOrAbove(role),
    isSuperAdmin: role === 'super_admin',
    ...(verified.partyId ? { partyId: verified.partyId } : {}),
    ...(verified.partyCode ? { partyCode: verified.partyCode } : {}),
  };
  return next();
};
