import crypto from 'crypto';
import type { Server as HttpServer, IncomingMessage } from 'http';
import type { Response } from 'express';
import { Client as PgClient } from 'pg';
import { WebSocketServer, WebSocket } from 'ws';
import { createPool } from '../db/index.ts';
import { verifyUnifiedBearerToken } from './whatsappSession.ts';
import { resolveServerUserRole, type CallerIdentity } from '../middleware/auth.ts';
import {
  isStaffRole,
  type InboxLiveChannel,
  type InboxMessageDeltaEvent,
  type InboxReadReceipt,
  type InboxTypingSignal,
  type OnlinePresenceUser,
  type UserNotification,
  type UserRole,
} from '../types.ts';

export interface RealtimeDbEvent {
  type: 'db:change';
  topics: string[];
  channel?: InboxLiveChannel;
  entityId?: string;
  senderUid?: string;
  ts: number;
}

export interface InboxAudienceScope {
  staffOnly?: boolean;
  allowedPortalGmails?: string[];
  targetUids?: string[];
  targetEmails?: string[];
}

interface RealtimeBusEnvelope {
  eventId: string;
  originId: string;
  scope?: InboxAudienceScope;
  frame:
    | RealtimeDbEvent
    | { type: 'inbox:message'; delta: InboxMessageDeltaEvent }
    | { type: 'inbox:read'; receipt: InboxReadReceipt }
    | { type: 'inbox:typing'; typing: InboxTypingSignal }
    | { type: 'notification:new'; notification: UserNotification };
}

interface AuthedWsClient {
  ws: WebSocket;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isStaff: boolean;
  connectedAtMs: number;
  isAlive: boolean;
}

interface AuthedSseClient {
  res: Response;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isStaff: boolean;
  connectedAtMs: number;
}

const INSTANCE_ID = `srv_${crypto.randomBytes(4).toString('hex')}`;
const PG_REALTIME_CHANNEL = 'erp_realtime';

const wsClients = new Set<AuthedWsClient>();
const sseClients = new Set<AuthedSseClient>();

const recentEnvelopeIds = new Set<string>();
const recentEnvelopeOrder: string[] = [];

function markEnvelopeSeen(eventId: string): boolean {
  if (recentEnvelopeIds.has(eventId)) return false;
  recentEnvelopeIds.add(eventId);
  recentEnvelopeOrder.push(eventId);
  if (recentEnvelopeOrder.length > 500) {
    const oldest = recentEnvelopeOrder.shift();
    if (oldest) recentEnvelopeIds.delete(oldest);
  }
  return true;
}

function makeEventId(prefix = 'rt'): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function normalizeScopeGmails(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const raw of list) {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean) out.add(clean);
  }
  return Array.from(out);
}

function canClientReceive(
  client: { uid: string; isStaff: boolean; email: string },
  scope?: InboxAudienceScope
): boolean {
  if (!scope) return true;
  // Strict per-user targeting takes precedence over staff wildcard
  const hasTargets =
    (Array.isArray(scope.targetUids) && scope.targetUids.length > 0) ||
    (Array.isArray(scope.targetEmails) && scope.targetEmails.length > 0);
  if (hasTargets) {
    const cleanEmail = (client.email || '').trim().toLowerCase();
    const uidMatch =
      Array.isArray(scope.targetUids) &&
      Boolean(client.uid) &&
      scope.targetUids.includes(client.uid);
    const emailMatch =
      Array.isArray(scope.targetEmails) &&
      Boolean(cleanEmail) &&
      scope.targetEmails.includes(cleanEmail);
    return uidMatch || emailMatch;
  }
  if (client.isStaff) return true;
  if (scope.staffOnly) return false;
  const allowed = scope.allowedPortalGmails;
  if (!allowed || allowed.length === 0) return false;
  return allowed.includes((client.email || '').trim().toLowerCase());
}

function buildPresenceForClient(viewerIsStaff: boolean): OnlinePresenceUser[] {
  const byUid = new Map<string, OnlinePresenceUser>();
  const ingest = (c: {
    uid: string;
    email: string;
    displayName: string;
    role: UserRole;
    isStaff: boolean;
    connectedAtMs: number;
  }) => {
    if (!viewerIsStaff && !c.isStaff) return;
    if (!byUid.has(c.uid)) {
      byUid.set(c.uid, {
        uid: c.uid,
        email: viewerIsStaff ? c.email : '',
        displayName: c.displayName,
        role: c.role,
        isStaff: c.isStaff,
        connectedAtMs: c.connectedAtMs,
      });
    }
  };
  for (const ws of wsClients) ingest(ws);
  for (const sse of sseClients) ingest(sse);
  return Array.from(byUid.values());
}

let presenceBroadcastTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePresenceBroadcast(): void {
  if (presenceBroadcastTimer) return;
  presenceBroadcastTimer = setTimeout(() => {
    presenceBroadcastTimer = null;
    const staffPayload = JSON.stringify({
      type: 'inbox:presence',
      users: buildPresenceForClient(true),
      ts: Date.now(),
    });
    const clientPayload = JSON.stringify({
      type: 'inbox:presence',
      users: buildPresenceForClient(false),
      ts: Date.now(),
    });

    for (const client of wsClients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(client.isStaff ? staffPayload : clientPayload);
        } catch {
          wsClients.delete(client);
        }
      }
    }

    const staffSse = `event: inbox_presence\ndata: ${staffPayload}\n\n`;
    const clientSse = `event: inbox_presence\ndata: ${clientPayload}\n\n`;
    for (const sse of sseClients) {
      try {
        sse.res.write(sse.isStaff ? staffSse : clientSse);
      } catch {
        sseClients.delete(sse);
      }
    }
  }, 150);
}

function fanOutEnvelopeLocally(envelope: RealtimeBusEnvelope): void {
  if (!markEnvelopeSeen(envelope.eventId)) return;

  const serialized = JSON.stringify(envelope.frame);
  const sseEventName = envelope.frame.type.replace(':', '_');
  const sseChunk = `event: ${sseEventName}\ndata: ${serialized}\n\n`;

  for (const client of wsClients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (!canClientReceive(client, envelope.scope)) continue;
    try {
      client.ws.send(serialized);
    } catch {
      wsClients.delete(client);
    }
  }

  for (const sse of sseClients) {
    if (!canClientReceive(sse, envelope.scope)) continue;
    try {
      sse.res.write(sseChunk);
    } catch {
      sseClients.delete(sse);
    }
  }
}

// =========================================================================
// PostgreSQL LISTEN/NOTIFY Cross-Instance Real-Time Relay
// =========================================================================

let pgListenClient: PgClient | null = null;
let pgListenConnecting = false;
let pgListenReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pgListenBackoffMs = 1500;

function schedulePgListenReconnect(): void {
  if (pgListenReconnectTimer) return;
  const delay = pgListenBackoffMs;
  pgListenBackoffMs = Math.min(pgListenBackoffMs * 2, 15000);
  pgListenReconnectTimer = setTimeout(() => {
    pgListenReconnectTimer = null;
    void ensurePgListenConnected();
  }, delay);
}

async function ensurePgListenConnected(): Promise<void> {
  if (pgListenClient || pgListenConnecting) return;
  if (!process.env.SQL_HOST || !process.env.SQL_DB_NAME) return;
  pgListenConnecting = true;

  const client = new PgClient({
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    connectionTimeoutMillis: 15000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });

  const handleDisconnect = () => {
    if (pgListenClient === client) {
      pgListenClient = null;
    }
    try {
      client.removeAllListeners();
      void client.end().catch(() => {});
    } catch {
      // ignore cleanup errors
    }
    schedulePgListenReconnect();
  };

  client.on('error', () => {
    handleDisconnect();
  });
  client.on('end', () => {
    handleDisconnect();
  });
  client.on('notification', (msg) => {
    if (msg.channel !== PG_REALTIME_CHANNEL || !msg.payload) return;
    try {
      const envelope = JSON.parse(msg.payload) as RealtimeBusEnvelope;
      if (envelope && envelope.eventId && envelope.frame) {
        fanOutEnvelopeLocally(envelope);
      }
    } catch {
      // ignore malformed notification payloads
    }
  });

  try {
    await client.connect();
    await client.query(`LISTEN ${PG_REALTIME_CHANNEL}`);
    pgListenClient = client;
    pgListenBackoffMs = 1500;
  } catch {
    handleDisconnect();
  } finally {
    pgListenConnecting = false;
  }
}

function publishEnvelope(envelope: RealtimeBusEnvelope): void {
  // 1. Immediate 0ms delivery to all clients on this instance
  fanOutEnvelopeLocally(envelope);

  // 2. Cross-instance relay via PostgreSQL pg_notify (bounded under PG's 8KB NOTIFY limit)
  try {
    const serialized = JSON.stringify(envelope);
    if (Buffer.byteLength(serialized, 'utf8') <= 7500) {
      const pool = createPool();
      void pool
        .query('SELECT pg_notify($1, $2)', [PG_REALTIME_CHANNEL, serialized])
        .catch(() => {
          // Local delivery already succeeded; cross-instance relay is best-effort
        });
    }
  } catch {
    // ignore serialization issues
  }
}

let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

function ensureHeartbeat(): void {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    let presenceChanged = false;
    for (const client of wsClients) {
      if (!client.isAlive) {
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
        wsClients.delete(client);
        presenceChanged = true;
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        wsClients.delete(client);
        presenceChanged = true;
      }
    }

    for (const sse of sseClients) {
      try {
        sse.res.write(': ping\n\n');
      } catch {
        sseClients.delete(sse);
        presenceChanged = true;
      }
    }

    if (presenceChanged) {
      schedulePresenceBroadcast();
    }
  }, 25000);
}

/**
 * Broadcasts a database topic change notification across all instances via
 * PostgreSQL LISTEN/NOTIFY + WebSocket/SSE.
 */
export function broadcastDbEvent(
  topics: string[],
  meta?: {
    channel?: InboxLiveChannel;
    entityId?: string;
    senderUid?: string;
    scope?: InboxAudienceScope;
  }
): void {
  if (topics.length === 0) return;
  const frame: RealtimeDbEvent = {
    type: 'db:change',
    topics: Array.from(new Set(topics)),
    ...(meta?.channel ? { channel: meta.channel } : {}),
    ...(meta?.entityId ? { entityId: meta.entityId } : {}),
    ...(meta?.senderUid ? { senderUid: meta.senderUid } : {}),
    ts: Date.now(),
  };

  publishEnvelope({
    eventId: makeEventId('dbc'),
    originId: INSTANCE_ID,
    scope: meta?.scope,
    frame,
  });
}

/**
 * Broadcasts an instant lightweight inbox message delta so authorized clients
 * splice the new message into React state immediately with zero full-list refetch.
 */
export function broadcastInboxMessageDelta(
  delta: Omit<InboxMessageDeltaEvent, 'eventId' | 'ts'>,
  scope: InboxAudienceScope
): void {
  const eventId = makeEventId('msg');
  const fullDelta: InboxMessageDeltaEvent = {
    ...delta,
    eventId,
    ts: Date.now(),
  };

  publishEnvelope({
    eventId,
    originId: INSTANCE_ID,
    scope: {
      staffOnly: Boolean(scope.staffOnly),
      allowedPortalGmails: normalizeScopeGmails(scope.allowedPortalGmails),
    },
    frame: {
      type: 'inbox:message',
      delta: fullDelta,
    },
  });
}

/**
 * Broadcasts a durable read receipt update instantaneously to authorized viewers
 * so outgoing message double-ticks turn read in real time.
 */
export function broadcastInboxReadReceipt(
  receipt: InboxReadReceipt,
  scope: InboxAudienceScope
): void {
  publishEnvelope({
    eventId: makeEventId('rdr'),
    originId: INSTANCE_ID,
    scope: {
      staffOnly: Boolean(scope.staffOnly),
      allowedPortalGmails: normalizeScopeGmails(scope.allowedPortalGmails),
    },
    frame: {
      type: 'inbox:read',
      receipt,
    },
  });
}

/**
 * Broadcasts a persistent BlackBerry Red Asterisk notification strictly to the
 * intended recipient's authenticated WS/SSE connections across instances.
 */
export function broadcastUserNotification(
  notification: UserNotification
): void {
  const targetEmails = normalizeScopeGmails([notification.recipientEmail]);
  const targetUids = notification.recipientUid
    ? [notification.recipientUid.trim()]
    : [];
  if (targetEmails.length === 0 && targetUids.length === 0) return;

  publishEnvelope({
    eventId: makeEventId('ntf'),
    originId: INSTANCE_ID,
    scope: {
      targetUids,
      targetEmails,
    },
    frame: {
      type: 'notification:new',
      notification,
    },
  });
}

/**
 * Registers an authenticated Express SSE response stream on the real-time
 * broadcast bus as a resilient HTTP streaming fallback.
 */
export function registerSseClient(caller: CallerIdentity, res: Response): () => void {
  ensureHeartbeat();
  void ensurePgListenConnected();

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const client: AuthedSseClient = {
    res,
    uid: caller.uid,
    email: caller.email,
    displayName: caller.displayName,
    role: caller.role,
    isStaff: caller.isStaff,
    connectedAtMs: Date.now(),
  };
  sseClients.add(client);

  try {
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        type: 'connected',
        serverTimeIso: new Date().toISOString(),
        presence: buildPresenceForClient(client.isStaff),
      })}\n\n`
    );
  } catch {
    sseClients.delete(client);
  }
  schedulePresenceBroadcast();

  const cleanup = () => {
    if (sseClients.delete(client)) {
      schedulePresenceBroadcast();
    }
  };
  res.on('close', cleanup);
  res.on('error', cleanup);
  return cleanup;
}

const VALID_THREAD_KEY_RE = /^(operation|order|ticket|packing):[a-zA-Z0-9_-]{1,128}$/;

/**
 * Attaches the authenticated WebSocket real-time server at `/ws/realtime`
 * onto the main HTTP server (port 3000) and starts the PostgreSQL LISTEN relay.
 */
export function attachRealtimeWebSocket(server: HttpServer): void {
  ensureHeartbeat();
  void ensurePgListenConnected();

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request: IncomingMessage, socket, head) => {
    try {
      const rawUrl = request.url || '';
      const pathname = rawUrl.split('?')[0];
      if (pathname !== '/ws/realtime') {
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      try {
        socket.destroy();
      } catch {
        // ignore
      }
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let authedClient: AuthedWsClient | null = null;

    const authTimeout = setTimeout(() => {
      if (!authedClient) {
        try {
          ws.close(4001, 'Authentication timeout');
        } catch {
          // ignore
        }
      }
    }, 10000);

    ws.on('pong', () => {
      if (authedClient) {
        authedClient.isAlive = true;
      }
    });

    ws.on('message', async (raw) => {
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        if (text.length > 8192) return;
        const msg = JSON.parse(text) as {
          type?: string;
          token?: string;
          threadKey?: string;
          isTyping?: boolean;
          allowedPortalGmails?: string[];
        };

        if (msg.type === 'ping') {
          if (authedClient) authedClient.isAlive = true;
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
          return;
        }

        if (msg.type === 'auth' && typeof msg.token === 'string' && msg.token.trim()) {
          const verified = await verifyUnifiedBearerToken(msg.token.trim());
          if (!verified.email || !verified.emailVerified) {
            ws.close(4003, 'Verified identity required');
            return;
          }
          clearTimeout(authTimeout);

          const email = verified.email;
          const dbRole = await resolveServerUserRole(email, true);
          const role =
            verified.authMethod === 'whatsapp' &&
            !isStaffRole(dbRole) &&
            verified.whatsappRole &&
            isStaffRole(verified.whatsappRole)
              ? verified.whatsappRole
              : dbRole;
          const staffFlag = isStaffRole(role);
          const displayName = verified.displayName;

          if (!authedClient) {
            authedClient = {
              ws,
              uid: verified.uid,
              email,
              displayName,
              role,
              isStaff: staffFlag,
              connectedAtMs: Date.now(),
              isAlive: true,
            };
            wsClients.add(authedClient);
            schedulePresenceBroadcast();
          } else {
            authedClient.isAlive = true;
            authedClient.role = role;
            authedClient.isStaff = staffFlag;
          }

          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'connected',
                serverTimeIso: new Date().toISOString(),
                presence: buildPresenceForClient(authedClient.isStaff),
              })
            );
          }
          return;
        }

        if (msg.type === 'typing' && authedClient) {
          authedClient.isAlive = true;
          const threadKey = String(msg.threadKey || '').trim();
          if (!VALID_THREAD_KEY_RE.test(threadKey)) return;
          const [chRaw, entityId] = threadKey.split(':');
          const channel = chRaw as InboxLiveChannel;

          // External clients/agents cannot emit typing on internal operation chats
          if (channel === 'operation' && !authedClient.isStaff) return;

          const typing: InboxTypingSignal = {
            threadKey,
            channel,
            entityId,
            uid: authedClient.uid,
            email: authedClient.isStaff ? authedClient.email : '',
            displayName: authedClient.displayName,
            role: authedClient.role,
            isTyping: Boolean(msg.isTyping),
            ts: Date.now(),
          };

          const scope: InboxAudienceScope =
            channel === 'operation'
              ? { staffOnly: true }
              : authedClient.isStaff
                ? {
                    staffOnly: false,
                    allowedPortalGmails: normalizeScopeGmails(msg.allowedPortalGmails),
                  }
                : {
                    staffOnly: false,
                    allowedPortalGmails: [authedClient.email],
                  };

          publishEnvelope({
            eventId: makeEventId('typ'),
            originId: INSTANCE_ID,
            scope,
            frame: {
              type: 'inbox:typing',
              typing,
            },
          });
        }
      } catch {
        if (!authedClient) {
          try {
            ws.close(4003, 'Invalid authentication token');
          } catch {
            // ignore
          }
        }
      }
    });

    const cleanup = () => {
      clearTimeout(authTimeout);
      if (authedClient) {
        wsClients.delete(authedClient);
        authedClient = null;
        schedulePresenceBroadcast();
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });
}
