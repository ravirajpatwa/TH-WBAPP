import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agents,
  masters,
  parties,
  staffRoles,
  userNotifications,
  users,
  vendors,
} from '../db/schema.ts';
import { broadcastUserNotification } from './realtimeBus.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  isStaffRole,
  type NotificationKind,
  type NotificationPriority,
  type NotificationSourceType,
  type UserNotification,
} from '../types.ts';

const SUPER_ADMIN_EMAILS = [BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()];

const OFFICE_DEPARTMENT_CHANNELS: Record<string, string[]> = {
  office: ['Head Office', 'Accounts & Office', 'General Operations'],
  accounts: ['Accounts & Office', 'Accounts', 'Billing'],
  dispatch: ['Packing & Dispatch', 'Dispatch', 'Godown & Stock'],
  weaving: ['Weaving Floor', 'Weaving'],
  godown: ['Godown & Stock', 'Godown'],
  warping: ['Warping & Beam', 'Warping'],
  quality: ['Quality & Finishing', 'Quality'],
  operations: ['General Operations', 'Head Office'],
};

export function normalizeMentionHandle(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/[._-]{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32);
}

export function extractMentionsFromText(text?: string | null): string[] {
  if (!text) return [];
  const matches = String(text).match(
    /(?:^|[\s([{"'])@([a-zA-Z0-9][a-zA-Z0-9._-]{0,31})/g
  );
  if (!matches) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const m of matches) {
    const idx = m.lastIndexOf('@');
    const handle = normalizeMentionHandle(m.slice(idx + 1));
    if (handle && !seen.has(handle)) {
      seen.add(handle);
      result.push(handle);
    }
  }
  return result;
}

function clampExcerpt(text: string, maxLen = 220): string {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function normalizeEmail(raw?: string | null): string {
  return String(raw || '').trim().toLowerCase();
}

interface ResolvedRecipient {
  uid: string;
  email: string;
  isStaff: boolean;
  handles: Set<string>;
  department: string;
}

function addDerivedHandles(
  set: Set<string>,
  rawUsername?: string | null,
  displayName?: string | null,
  email?: string | null
) {
  const u = normalizeMentionHandle(rawUsername);
  if (u) set.add(u);
  const d = normalizeMentionHandle(displayName);
  if (d.length >= 2) set.add(d);
  const e = normalizeMentionHandle((email || '').split('@')[0]);
  if (e.length >= 2) set.add(e);
}

async function buildAuthorizedRecipientIndex(
  staffOnly: boolean
): Promise<Map<string, ResolvedRecipient>> {
  const byEmail = new Map<string, ResolvedRecipient>();

  const upsert = (entry: {
    email?: string | null;
    uid?: string | null;
    isStaff: boolean;
    username?: string | null;
    displayName?: string | null;
    department?: string | null;
  }) => {
    const email = normalizeEmail(entry.email);
    if (!email || !email.includes('@')) return;
    if (staffOnly && !entry.isStaff) return;

    let rec = byEmail.get(email);
    if (!rec) {
      rec = {
        uid: String(entry.uid || '').trim(),
        email,
        isStaff: entry.isStaff,
        handles: new Set<string>(),
        department: String(entry.department || '').trim(),
      };
      byEmail.set(email, rec);
    } else {
      if (!rec.uid && entry.uid) rec.uid = String(entry.uid).trim();
      if (entry.isStaff) rec.isStaff = true;
      if (!rec.department && entry.department) {
        rec.department = String(entry.department).trim();
      }
    }
    addDerivedHandles(rec.handles, entry.username, entry.displayName, email);
  };

  const [userRows, staffRows, masterRows] = await Promise.all([
    db.select().from(users),
    db.select().from(staffRoles).where(eq(staffRoles.active, true)),
    db.select().from(masters),
  ]);

  // Seed default super admin emails so they are always reachable even before first login
  for (const saEmail of SUPER_ADMIN_EMAILS) {
    upsert({
      email: saEmail,
      isStaff: true,
      department: 'Head Office',
    });
  }

  for (const u of userRows) {
    const staff =
      isStaffRole(u.role as 'super_admin' | 'admin' | 'data_operator' | 'client') ||
      SUPER_ADMIN_EMAILS.includes(normalizeEmail(u.email));
    upsert({
      email: u.email,
      uid: u.uid,
      isStaff: staff,
      username: u.username,
      displayName: u.displayName,
      department: staff ? 'Head Office' : '',
    });
  }

  for (const s of staffRows) {
    upsert({
      email: s.email,
      isStaff: true,
      username: s.username,
      displayName: s.displayName,
      department: s.department || 'Head Office',
    });
  }

  for (const m of masterRows) {
    if (m.status === 'Inactive') continue;
    const isClientMaster = m.category === 'Client';
    const mail = m.portalEmail || m.email;
    if (!mail) continue;
    upsert({
      email: mail,
      isStaff: !isClientMaster,
      username: m.username,
      displayName: m.name,
      department: m.department || 'General Operations',
    });
  }

  if (!staffOnly) {
    const [partyRows, agentRows, vendorRows] = await Promise.all([
      db.select().from(parties),
      db.select().from(agents),
      db.select().from(vendors),
    ]);

    for (const p of partyRows) {
      if (p.accountStatus === 'Inactive' || p.accountStatus === 'Suspended') continue;
      if (!p.portalGmail) continue;
      upsert({
        email: p.portalGmail,
        isStaff: false,
        username: p.username,
        displayName: p.name,
      });
    }

    for (const a of agentRows) {
      if (a.approvalStatus === 'Suspended') continue;
      if (!a.portalGmail) continue;
      upsert({
        email: a.portalGmail,
        isStaff: false,
        username: a.username,
        displayName: a.name,
      });
    }

    for (const v of vendorRows) {
      if (v.status === 'Inactive') continue;
      if (!v.portalGmail) continue;
      upsert({
        email: v.portalGmail,
        isStaff: false,
        username: v.username,
        displayName: v.name,
      });
    }
  }

  return byEmail;
}

export interface DispatchNotificationParams {
  sourceType: NotificationSourceType;
  sourceId: string;
  sourceRef: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  /** Raw text to extract @mentions from (merged with explicitMentions) */
  text?: string;
  /** Optional explicit list of normalized mention handles */
  explicitMentions?: string[];
  /** Previously saved mention handles — only newly added handles notify on edits */
  previousMentions?: string[];
  /** Emails of reply participants (will receive 'reply' unless also @mentioned) */
  replyRecipientEmails?: string[];
  /** Emails of directly assigned users (will receive 'assignment' unless @mentioned) */
  assignmentRecipientEmails?: string[];
  /** Restrict notifications strictly to internal staff accounts */
  staffOnly?: boolean;
  /** Optional allowlist of external portal emails permitted on this record (e.g., order's party & agent) */
  allowedExternalEmails?: string[];
  /** Custom title builders */
  mentionTitle?: string;
  replyTitle?: string;
  assignmentTitle?: string;
  excerpt?: string;
}

/**
 * Resolves @mentions, reply recipients, and assignment targets on the server,
 * enforces role/record visibility boundaries, persists rows in `user_notifications`,
 * and pushes instant recipient-targeted WebSocket/SSE frames.
 */
export async function dispatchUserNotifications(
  params: DispatchNotificationParams
): Promise<UserNotification[]> {
  try {
    const actorEmail = normalizeEmail(params.actorEmail);
    const actorUid = String(params.actorUid || '').trim();
    const staffOnly = Boolean(params.staffOnly);

    // 1. Collect newly added @mentions (diffed against previousMentions when provided)
    const rawMentions = new Set<string>();
    for (const h of extractMentionsFromText(params.text)) rawMentions.add(h);
    for (const h of params.explicitMentions || []) {
      const clean = normalizeMentionHandle(h);
      if (clean) rawMentions.add(clean);
    }
    const prevSet = new Set(
      (params.previousMentions || []).map((h) => normalizeMentionHandle(h)).filter(Boolean)
    );
    const activeMentions = Array.from(rawMentions).filter((h) => !prevSet.has(h));

    const replyEmails = new Set(
      (params.replyRecipientEmails || []).map(normalizeEmail).filter(Boolean)
    );
    const assignEmails = new Set(
      (params.assignmentRecipientEmails || []).map(normalizeEmail).filter(Boolean)
    );

    if (activeMentions.length === 0 && replyEmails.size === 0 && assignEmails.size === 0) {
      return [];
    }

    const allowedExternal = new Set(
      (params.allowedExternalEmails || []).map(normalizeEmail).filter(Boolean)
    );

    const directory = await buildAuthorizedRecipientIndex(staffOnly);

    // Helper: check if an external user is allowed to receive notifications for this entity
    const isExternalAllowed = (rec: ResolvedRecipient): boolean => {
      if (rec.isStaff) return true;
      if (staffOnly) return false;
      if (allowedExternal.size === 0) return true;
      return allowedExternal.has(rec.email);
    };

    const planned = new Map<
      string,
      {
        recipientUid: string;
        recipientEmail: string;
        kind: NotificationKind;
        priority: NotificationPriority;
        mentionedHandle: string;
      }
    >();

    const enqueue = (
      email: string,
      uid: string,
      kind: NotificationKind,
      mentionedHandle = ''
    ) => {
      const cleanEmail = normalizeEmail(email);
      if (!cleanEmail || !cleanEmail.includes('@')) return;
      // Never notify the actor about their own action
      if (cleanEmail === actorEmail || (actorUid && uid && uid === actorUid)) {
        return;
      }
      const existing = planned.get(cleanEmail);
      // Priority promotion: mention > assignment > reply
      if (existing) {
        if (kind === 'mention' && existing.kind !== 'mention') {
          existing.kind = 'mention';
          existing.priority = 'high';
          existing.mentionedHandle = mentionedHandle || existing.mentionedHandle;
        } else if (kind === 'assignment' && existing.kind === 'reply') {
          existing.kind = 'assignment';
        }
        if (!existing.recipientUid && uid) existing.recipientUid = uid;
        return;
      }
      planned.set(cleanEmail, {
        recipientUid: uid,
        recipientEmail: cleanEmail,
        kind,
        priority: kind === 'mention' ? 'high' : 'normal',
        mentionedHandle,
      });
    };

    // 2. Resolve @mentions (both individual handles and @office/@dispatch department desks)
    for (const handle of activeMentions) {
      const deptTargets = OFFICE_DEPARTMENT_CHANNELS[handle];
      if (deptTargets) {
        let matchedAnyDeptStaff = false;
        for (const rec of directory.values()) {
          if (!rec.isStaff) continue;
          const deptLower = rec.department.toLowerCase();
          if (
            deptTargets.some(
              (d) =>
                deptLower === d.toLowerCase() ||
                deptLower.includes(handle) ||
                handle === 'office' ||
                handle === 'operations'
            )
          ) {
            enqueue(rec.email, rec.uid, 'mention', handle);
            matchedAnyDeptStaff = true;
          }
        }
        // Fallback: notify active staff/admins if department has no explicitly tagged members yet
        if (!matchedAnyDeptStaff) {
          for (const rec of directory.values()) {
            if (rec.isStaff) {
              enqueue(rec.email, rec.uid, 'mention', handle);
            }
          }
        }
        continue;
      }

      // Direct handle match against authorized recipients
      for (const rec of directory.values()) {
        if (!isExternalAllowed(rec)) continue;
        if (rec.handles.has(handle)) {
          enqueue(rec.email, rec.uid, 'mention', handle);
        }
      }
    }

    // 3. Enqueue direct assignment recipients
    for (const email of assignEmails) {
      const rec = directory.get(email);
      if (rec) {
        if (isExternalAllowed(rec)) {
          enqueue(rec.email, rec.uid, 'assignment');
        }
      } else if (!staffOnly && (allowedExternal.size === 0 || allowedExternal.has(email))) {
        enqueue(email, '', 'assignment');
      }
    }

    // 4. Enqueue reply participants (only if not already upgraded to 'mention')
    for (const email of replyEmails) {
      const rec = directory.get(email);
      if (rec) {
        if (isExternalAllowed(rec)) {
          enqueue(rec.email, rec.uid, 'reply');
        }
      } else if (!staffOnly && (allowedExternal.size === 0 || allowedExternal.has(email))) {
        enqueue(email, '', 'reply');
      }
    }

    if (planned.size === 0) return [];

    // Cap batch size defensively to prevent accidental fan-out storms
    const targets = Array.from(planned.values()).slice(0, 40);
    const now = new Date();
    const cleanActorName =
      String(params.actorName || '').trim() ||
      (actorEmail ? actorEmail.split('@')[0] : 'Team Member');
    const cleanExcerpt = clampExcerpt(params.excerpt ?? params.text ?? '', 220);
    const cleanRef = String(params.sourceRef || '').trim().slice(0, 120);

    const rowsToInsert = targets.map((t) => {
      const id = `ntf_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
      const title =
        t.kind === 'mention'
          ? params.mentionTitle ||
            `${cleanActorName} tagged @${t.mentionedHandle || 'you'}${
              cleanRef ? ` in ${cleanRef}` : ''
            }`
          : t.kind === 'assignment'
          ? params.assignmentTitle ||
            `${cleanActorName} assigned ${cleanRef || 'an item'} to you`
          : params.replyTitle ||
            `${cleanActorName} replied${cleanRef ? ` on ${cleanRef}` : ''}`;

      return {
        id,
        recipientUid: t.recipientUid,
        recipientEmail: t.recipientEmail,
        kind: t.kind,
        priority: t.priority,
        sourceType: params.sourceType,
        sourceId: String(params.sourceId || '').slice(0, 128),
        sourceRef: cleanRef,
        actorUid,
        actorName: cleanActorName.slice(0, 120),
        actorEmail,
        actorRole: String(params.actorRole || '').slice(0, 40),
        title: title.slice(0, 200),
        excerpt: cleanExcerpt,
        mentionedHandle: t.mentionedHandle.slice(0, 40),
        isRead: false,
        readAt: null as Date | null,
        createdAt: now,
      };
    });

    await db.insert(userNotifications).values(rowsToInsert);

    const created: UserNotification[] = rowsToInsert.map((r) => ({
      id: r.id,
      recipientUid: r.recipientUid,
      recipientEmail: r.recipientEmail,
      kind: r.kind as NotificationKind,
      priority: r.priority as NotificationPriority,
      sourceType: r.sourceType as NotificationSourceType,
      sourceId: r.sourceId,
      sourceRef: r.sourceRef,
      actorUid: r.actorUid,
      actorName: r.actorName,
      actorEmail: r.actorEmail,
      actorRole: r.actorRole,
      title: r.title,
      excerpt: r.excerpt,
      mentionedHandle: r.mentionedHandle,
      isRead: false,
      readAt: null,
      createdAt: r.createdAt.toISOString(),
    }));

    // Push instant BlackBerry Red Asterisk real-time frames to each recipient
    for (const notif of created) {
      broadcastUserNotification(notif);
    }

    return created;
  } catch (err) {
    console.error('[notificationDispatcher] Failed to dispatch notifications:', err);
    return [];
  }
}
