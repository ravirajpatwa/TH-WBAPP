import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type QueryConstraint,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  emailToStaffDocId,
  formatIstTimestamp,
  formatTimestampLabel,
  isStaffRole,
  MasterRecord,
  PACKING_SLIP_STAKEHOLDERS,
  PackingSlipStakeholder,
  parseAnyTimestampMs,
  StaffRoleAssignment,
  UserRole,
  WORKFORCE_MASTER_CATEGORIES,
} from '../types';
import { extractMentions, normalizeUsername, suggestUsername } from '../utils/mentions';
import { emitDbChange, type Unsubscribe } from './dbClient';

export type InboxRealtimeChannel = 'order' | 'ticket' | 'packing' | 'operation';

export interface InboxRealtimeEvent {
  id: string;
  channel: InboxRealtimeChannel;
  entityId: string;
  refNumber: string;
  partyName: string;
  partyPortalGmail: string;
  portalEnabled: boolean;
  agentPortalGmail: string;
  agentPortalEnabled: boolean;
  senderUid: string;
  senderName: string;
  senderUsername: string;
  senderRole: UserRole;
  preview: string;
  mentions: string[];
  taggedStakeholders: PackingSlipStakeholder[];
  timeLabel: string;
  sentAtIso: string;
  createdAtMs: number;
}

export interface PublishInboxEventInput {
  channel: InboxRealtimeChannel;
  entityId: string;
  refNumber: string;
  partyName: string;
  partyPortalGmail?: string;
  portalEnabled?: boolean;
  agentPortalGmail?: string;
  agentPortalEnabled?: boolean;
  senderName: string;
  senderUsername?: string;
  senderRole: UserRole;
  text: string;
  taggedStakeholders?: PackingSlipStakeholder[];
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const GMAIL_RE = /^[^@\s]+@gmail\.com$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function sanitizeFirestoreId(raw: string, fallbackPrefix = 'id', maxLen = 128): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, maxLen);
  if (cleaned && VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function clampString(raw: unknown, maxLen: number, fallback = ''): string {
  const s = String(raw ?? '').trim();
  if (!s) return fallback;
  return s.slice(0, maxLen);
}

function sanitizeOptionalGmail(raw: unknown): string {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 200);
  if (!clean) return '';
  return GMAIL_RE.test(clean) ? clean : '';
}

function sanitizeStakeholders(list?: PackingSlipStakeholder[]): PackingSlipStakeholder[] {
  if (!Array.isArray(list)) return [];
  const allowed = new Set<string>(PACKING_SLIP_STAKEHOLDERS);
  const out: PackingSlipStakeholder[] = [];
  for (const item of list) {
    if (allowed.has(item) && !out.includes(item)) {
      out.push(item);
    }
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * Generates a reverse-chronological document ID matching `^[a-zA-Z0-9_\-]+$`
 * so ascending `__name__` order naturally returns newest events first even
 * on equality-only client/agent queries without needing composite indexes.
 */
function makeReverseChronEventId(): string {
  const inverted = String(Math.max(0, 9999999999999 - Date.now())).padStart(13, '0');
  const rand = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return `evt_${inverted}_${rand}`;
}

function channelToDbTopics(channel: InboxRealtimeChannel): string[] {
  if (channel === 'order') return ['orders'];
  if (channel === 'ticket') return ['tickets'];
  if (channel === 'operation') return ['operationChats'];
  return ['packingSlips'];
}

function logFirestoreErrorSafely(
  err: unknown,
  op: OperationType,
  path: string
): void {
  try {
    handleFirestoreError(err, op, path);
  } catch {
    // handleFirestoreError already logged structured FirestoreErrorInfo JSON.
    // Swallow re-throw for non-fatal realtime mirror writes/subscriptions so ERP UI stays resilient.
  }
}

/**
 * Publishes a compact, blueprint-validated InboxEvent document to Firestore `/inboxEvents/{eventId}`
 * so every authorized user's `onSnapshot` listener receives an instant push notification without refresh.
 */
export async function publishInboxRealtimeEvent(
  input: PublishInboxEventInput
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const eventId = makeReverseChronEventId();
  const path = `inboxEvents/${eventId}`;
  const now = new Date();

  const partyPortalGmail = sanitizeOptionalGmail(input.partyPortalGmail);
  const agentPortalGmail = sanitizeOptionalGmail(input.agentPortalGmail);
  const portalEnabled = Boolean(input.portalEnabled && partyPortalGmail);
  const agentPortalEnabled = Boolean(input.agentPortalEnabled && agentPortalGmail);

  // If a client user is publishing, guarantee their verified Gmail matches one of the portal slots
  const userEmailLower = sanitizeOptionalGmail(user.email);
  let effectivePartyGmail = partyPortalGmail;
  let effectivePartyEnabled = portalEnabled;
  let effectiveAgentGmail = agentPortalGmail;
  let effectiveAgentEnabled = agentPortalEnabled;

  if (input.channel === 'operation') {
    if (!isStaffRole(input.senderRole)) return;
    effectivePartyGmail = '';
    effectivePartyEnabled = false;
    effectiveAgentGmail = '';
    effectiveAgentEnabled = false;
  } else if (input.senderRole === 'client' && userEmailLower) {
    const matchesParty = effectivePartyEnabled && effectivePartyGmail === userEmailLower;
    const matchesAgent = effectiveAgentEnabled && effectiveAgentGmail === userEmailLower;
    if (!matchesParty && !matchesAgent) {
      effectivePartyGmail = userEmailLower;
      effectivePartyEnabled = true;
    }
  }

  const mentions = extractMentions(input.text).slice(0, 15);
  const senderUsername = clampString(
    normalizeUsername(input.senderUsername) ||
      suggestUsername(input.senderName, user.email || ''),
    60
  );

  const payload = {
    id: eventId,
    channel: input.channel,
    entityId: sanitizeFirestoreId(input.entityId, input.channel),
    refNumber: clampString(input.refNumber, 40, input.channel.toUpperCase()),
    partyName: clampString(input.partyName, 120),
    partyPortalGmail: effectivePartyGmail,
    portalEnabled: effectivePartyEnabled,
    agentPortalGmail: effectiveAgentGmail,
    agentPortalEnabled: effectiveAgentEnabled,
    senderUid: sanitizeFirestoreId(user.uid, 'uid'),
    senderName: clampString(input.senderName || user.displayName || 'User', 120, 'User'),
    senderUsername,
    senderRole: input.senderRole,
    preview: clampString(input.text, 300, 'New message'),
    mentions,
    taggedStakeholders: sanitizeStakeholders(input.taggedStakeholders),
    timeLabel: clampString(formatTimestampLabel(now), 40),
    sentAtIso: clampString(now.toISOString(), 40),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'inboxEvents', eventId), payload);
  } catch (err) {
    logFirestoreErrorSafely(err, OperationType.CREATE, path);
  }
}

export interface SubscribeInboxRealtimeOptions {
  role: UserRole;
  userEmail: string;
  userUid: string;
  isAgentPortal?: boolean;
  onIncomingEvent: (event: InboxRealtimeEvent) => void;
  onSnapshotEvents?: (events: InboxRealtimeEvent[]) => void;
}

/**
 * Attaches a Firestore real-time `onSnapshot` listener to `/inboxEvents` scoped to the
 * authenticated user's role and tenant boundary.
 * - Initial snapshot seeds seen IDs silently (no notification spam on page load).
 * - Subsequent newly added documents immediately refresh the matching ERP collection via
 *   `emitDbChange` and invoke `onIncomingEvent` for messages sent by other users.
 */
export function subscribeInboxRealtimeEvents(
  options: SubscribeInboxRealtimeOptions
): Unsubscribe {
  const { role, userEmail, userUid, isAgentPortal = false, onIncomingEvent, onSnapshotEvents } =
    options;
  const currentUser = auth.currentUser;
  if (!currentUser || !userUid || !currentUser.emailVerified) {
    return () => {};
  }

  const cleanEmail = (userEmail || currentUser.email || '').trim().toLowerCase();
  const isStaff = isStaffRole(role);

  const constraints: QueryConstraint[] = [];
  if (isStaff) {
    constraints.push(orderBy('createdAt', 'desc'), limit(40));
  } else {
    if (!GMAIL_RE.test(cleanEmail)) {
      return () => {};
    }
    if (isAgentPortal) {
      constraints.push(
        where('agentPortalGmail', '==', cleanEmail),
        where('agentPortalEnabled', '==', true),
        limit(40)
      );
    } else {
      constraints.push(
        where('partyPortalGmail', '==', cleanEmail),
        where('portalEnabled', '==', true),
        limit(40)
      );
    }
  }

  const liveQuery = query(collection(db, 'inboxEvents'), ...constraints);
  let initialSnapshotHandled = false;
  const seenEventIds = new Set<string>();
  const listenerStartedMs = Date.now();

  const parseDoc = (id: string, raw: Record<string, unknown>): InboxRealtimeEvent => {
    const channel: InboxRealtimeChannel =
      raw.channel === 'ticket' ||
      raw.channel === 'packing' ||
      raw.channel === 'operation'
        ? raw.channel
        : 'order';
    const createdAtVal = raw.createdAt;
    const createdAtMs =
      createdAtVal instanceof Timestamp
        ? createdAtVal.toMillis()
        : parseAnyTimestampMs(raw.sentAtIso || raw.timeLabel) || Date.now();
    const sentAtIso =
      typeof raw.sentAtIso === 'string' && raw.sentAtIso
        ? raw.sentAtIso
        : new Date(createdAtMs).toISOString();
    const rawTime =
      typeof raw.timeLabel === 'string' && raw.timeLabel ? raw.timeLabel : sentAtIso;

    return {
      id,
      channel,
      entityId: String(raw.entityId || ''),
      refNumber: String(raw.refNumber || ''),
      partyName: String(raw.partyName || ''),
      partyPortalGmail: String(raw.partyPortalGmail || ''),
      portalEnabled: Boolean(raw.portalEnabled),
      agentPortalGmail: String(raw.agentPortalGmail || ''),
      agentPortalEnabled: Boolean(raw.agentPortalEnabled),
      senderUid: String(raw.senderUid || ''),
      senderName: String(raw.senderName || 'Staff'),
      senderUsername: String(raw.senderUsername || ''),
      senderRole:
        raw.senderRole === 'super_admin' ||
        raw.senderRole === 'admin' ||
        raw.senderRole === 'data_operator' ||
        raw.senderRole === 'client'
          ? raw.senderRole
          : 'admin',
      preview: String(raw.preview || ''),
      mentions: Array.isArray(raw.mentions)
        ? raw.mentions.map((m) => String(m))
        : [],
      taggedStakeholders: sanitizeStakeholders(
        Array.isArray(raw.taggedStakeholders)
          ? (raw.taggedStakeholders as PackingSlipStakeholder[])
          : []
      ),
      timeLabel: formatIstTimestamp(sentAtIso || rawTime, rawTime),
      sentAtIso,
      createdAtMs,
    };
  };

  const unsubscribe = onSnapshot(
    liveQuery,
    (snapshot) => {
      const parsedAll: InboxRealtimeEvent[] = snapshot.docs
        .map((d) => parseDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);

      if (onSnapshotEvents) {
        onSnapshotEvents(parsedAll);
      }

      if (!initialSnapshotHandled) {
        for (const evt of parsedAll) {
          seenEventIds.add(evt.id);
        }
        initialSnapshotHandled = true;
        return;
      }

      const topicsToRefresh = new Set<string>();
      const newlyAdded: InboxRealtimeEvent[] = [];

      for (const change of snapshot.docChanges()) {
        if (change.type !== 'added') continue;
        const docId = change.doc.id;
        if (seenEventIds.has(docId)) continue;
        seenEventIds.add(docId);

        const evt = parseDoc(docId, change.doc.data() as Record<string, unknown>);
        channelToDbTopics(evt.channel).forEach((t) => topicsToRefresh.add(t));

        // Notify immediately for incoming events sent by other users after listener mounted
        if (
          evt.senderUid !== userUid &&
          evt.createdAtMs >= listenerStartedMs - 15000
        ) {
          newlyAdded.push(evt);
        }
      }

      if (topicsToRefresh.size > 0) {
        emitDbChange(Array.from(topicsToRefresh), { fromRemote: true });
      }

      newlyAdded
        .sort((a, b) => a.createdAtMs - b.createdAtMs)
        .forEach((evt) => {
          onIncomingEvent(evt);
        });
    },
    (error) => {
      logFirestoreErrorSafely(error, OperationType.LIST, 'inboxEvents');
    }
  );

  return unsubscribe;
}

/**
 * Mirrors an individual staff role assignment to Firestore `/staffRoles/{emailDocId}`
 * so `firestore.rules` RBAC (`isDataOperator()`) recognizes Cloud SQL-managed staff
 * accounts for real-time `onSnapshot` subscriptions.
 */
export async function mirrorSingleStaffRoleToFirestore(
  assignment: StaffRoleAssignment,
  actorUser: User | null
): Promise<void> {
  const actor = actorUser || auth.currentUser;
  if (!actor || !actor.emailVerified || !actor.email) return;

  const cleanEmail = (assignment.email || '').trim().toLowerCase();
  const actorEmail = actor.email.trim().toLowerCase();
  if (!EMAIL_RE.test(cleanEmail) || !EMAIL_RE.test(actorEmail)) return;
  if (
    assignment.role !== 'super_admin' &&
    assignment.role !== 'admin' &&
    assignment.role !== 'data_operator'
  ) {
    return;
  }

  const docId = sanitizeFirestoreId(emailToStaffDocId(cleanEmail), 'staff');
  const ref = doc(db, 'staffRoles', docId);
  const path = `staffRoles/${docId}`;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (
        existingData.role === assignment.role &&
        existingData.active === Boolean(assignment.active) &&
        existingData.displayName === clampString(assignment.displayName, 120, cleanEmail)
      ) {
        return;
      }
      await updateDoc(ref, {
        displayName: clampString(assignment.displayName, 120, cleanEmail),
        role: assignment.role,
        active: Boolean(assignment.active),
        department: clampString(assignment.department, 80),
        notes: clampString(assignment.notes, 300),
        assignedByUid: sanitizeFirestoreId(actor.uid, 'uid'),
        assignedByEmail: actorEmail.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: docId,
        email: cleanEmail.slice(0, 200),
        displayName: clampString(assignment.displayName, 120, cleanEmail),
        role: assignment.role,
        active: Boolean(assignment.active),
        department: clampString(assignment.department, 80),
        notes: clampString(assignment.notes, 300),
        assignedByUid: sanitizeFirestoreId(actor.uid, 'uid'),
        assignedByEmail: actorEmail.slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    logFirestoreErrorSafely(err, OperationType.WRITE, path);
  }
}

const syncedStaffSessions = new Set<string>();

/**
 * Runs at most once per super_admin browser session to ensure active Cloud SQL staff roles
 * AND portal-enabled workforce employees are mirrored to Firestore `/staffRoles`
 * so Firestore real-time `onSnapshot` listeners work cleanly without permission errors.
 */
export async function syncActiveStaffRolesToFirestoreOnce(
  staffList: StaffRoleAssignment[],
  actorUser: User | null,
  masterRecords: MasterRecord[] = []
): Promise<void> {
  if (!actorUser || !actorUser.emailVerified) return;

  const workforceCategories = new Set<string>(WORKFORCE_MASTER_CATEGORIES);
  const byEmail = new Map<string, StaffRoleAssignment>();

  for (const s of staffList) {
    const email = (s.email || '').trim().toLowerCase();
    if (email) byEmail.set(email, s);
  }

  for (const m of masterRecords) {
    if (m.status !== 'Active' || !m.portalEnabled || !m.portalEmail) continue;
    if (!workforceCategories.has(m.category)) continue;
    const email = m.portalEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(email) || byEmail.has(email)) continue;
    byEmail.set(email, {
      id: emailToStaffDocId(email),
      email,
      displayName: m.name || email.split('@')[0],
      role: 'data_operator',
      active: true,
      department: m.department || m.category || '',
      notes: `Workforce portal (${m.category})`,
      assignedByUid: actorUser.uid,
      assignedByEmail: (actorUser.email || '').toLowerCase(),
    });
  }

  const merged = Array.from(byEmail.values());
  if (merged.length === 0) return;

  const sessionKey = `${actorUser.uid}:${merged.length}`;
  if (syncedStaffSessions.has(sessionKey)) return;
  syncedStaffSessions.add(sessionKey);

  const bounded = merged.slice(0, 40);
  for (const item of bounded) {
    await mirrorSingleStaffRoleToFirestore(item, actorUser);
  }
}

