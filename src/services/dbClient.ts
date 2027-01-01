import { auth } from '../firebase';
import type {
  InboxMessageDeltaEvent,
  InboxReadReceipt,
  InboxTypingSignal,
  OnlinePresenceUser,
  UserNotification,
} from '../types';

export type Unsubscribe = () => void;

type TopicListener = () => void;
type DeltaMessageListener = (delta: InboxMessageDeltaEvent) => void;
type ReadReceiptListener = (receipt: InboxReadReceipt) => void;
type TypingListener = (typing: InboxTypingSignal) => void;
type PresenceListener = (users: OnlinePresenceUser[]) => void;
type UserNotificationListener = (notification: UserNotification) => void;

const topicListeners = new Map<string, Set<TopicListener>>();
const deltaMessageListeners = new Set<DeltaMessageListener>();
const readReceiptListeners = new Set<ReadReceiptListener>();
const typingListeners = new Set<TypingListener>();
const presenceListeners = new Set<PresenceListener>();
const userNotificationListeners = new Set<UserNotificationListener>();

let latestPresenceUsers: OnlinePresenceUser[] = [];
let activeWsSender: ((payload: Record<string, unknown>) => boolean) | null = null;
let realtimeTransportConnected = false;

// Strictly in-memory WhatsApp session token (never persisted to localStorage/sessionStorage)
let inMemoryWhatsAppSessionToken: string | null = null;

export function setWhatsAppSessionToken(token: string | null): void {
  const clean = typeof token === 'string' ? token.trim() : '';
  inMemoryWhatsAppSessionToken = clean || null;
}

export function getWhatsAppSessionToken(): string | null {
  return inMemoryWhatsAppSessionToken;
}

export function hasActiveAuthSession(): boolean {
  return Boolean(auth.currentUser || inMemoryWhatsAppSessionToken);
}

const REALTIME_BROADCAST_CHANNEL = 'orderbook_realtime_v1';
let sharedBroadcastChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel(REALTIME_BROADCAST_CHANNEL);
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
}

/**
 * Notifies all active subscribers watching any of the provided topics (or '*').
 * Local mutations are also echoed to sibling browser tabs via BroadcastChannel.
 */
export function emitDbChange(
  topics: string[],
  options?: { fromRemote?: boolean }
): void {
  if (!Array.isArray(topics) || topics.length === 0) return;

  const toInvoke = new Set<TopicListener>();
  const all = topicListeners.get('*');
  if (all) {
    all.forEach((fn) => toInvoke.add(fn));
  }
  for (const topic of topics) {
    if (topic === '*') {
      topicListeners.forEach((set) => set.forEach((fn) => toInvoke.add(fn)));
      break;
    }
    const set = topicListeners.get(topic);
    if (set) {
      set.forEach((fn) => toInvoke.add(fn));
    }
  }
  toInvoke.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener scheduling errors
    }
  });

  if (!options?.fromRemote) {
    const ch = getBroadcastChannel();
    if (ch) {
      try {
        ch.postMessage({ type: 'db:change', topics });
      } catch {
        // ignore closed channel errors
      }
    }
  }
}

export function subscribeInboxMessageDeltas(
  listener: DeltaMessageListener
): Unsubscribe {
  deltaMessageListeners.add(listener);
  return () => {
    deltaMessageListeners.delete(listener);
  };
}

export function subscribeInboxReadReceipts(
  listener: ReadReceiptListener
): Unsubscribe {
  readReceiptListeners.add(listener);
  return () => {
    readReceiptListeners.delete(listener);
  };
}

export function subscribeInboxTyping(listener: TypingListener): Unsubscribe {
  typingListeners.add(listener);
  return () => {
    typingListeners.delete(listener);
  };
}

export function subscribeOnlinePresence(
  listener: PresenceListener
): Unsubscribe {
  presenceListeners.add(listener);
  if (latestPresenceUsers.length > 0) {
    try {
      listener(latestPresenceUsers);
    } catch {
      // ignore initial emit error
    }
  }
  return () => {
    presenceListeners.delete(listener);
  };
}

export function subscribeUserNotificationEvents(
  listener: UserNotificationListener
): Unsubscribe {
  userNotificationListeners.add(listener);
  return () => {
    userNotificationListeners.delete(listener);
  };
}

export function sendTypingIndicator(
  threadKey: string,
  isTyping: boolean,
  allowedPortalGmails?: string[]
): void {
  if (!activeWsSender) return;
  activeWsSender({
    type: 'typing',
    threadKey,
    isTyping,
    ...(allowedPortalGmails && allowedPortalGmails.length > 0
      ? { allowedPortalGmails }
      : {}),
  });
}

function dispatchInboxMessageDelta(
  delta: InboxMessageDeltaEvent,
  options?: { fromTab?: boolean }
): void {
  deltaMessageListeners.forEach((fn) => {
    try {
      fn(delta);
    } catch {
      // ignore listener errors
    }
  });
  if (!options?.fromTab) {
    const ch = getBroadcastChannel();
    if (ch) {
      try {
        ch.postMessage({ type: 'inbox:message', delta });
      } catch {
        // ignore
      }
    }
  }
}

function dispatchInboxReadReceipt(
  receipt: InboxReadReceipt,
  options?: { fromTab?: boolean }
): void {
  readReceiptListeners.forEach((fn) => {
    try {
      fn(receipt);
    } catch {
      // ignore
    }
  });
  if (!options?.fromTab) {
    const ch = getBroadcastChannel();
    if (ch) {
      try {
        ch.postMessage({ type: 'inbox:read', receipt });
      } catch {
        // ignore
      }
    }
  }
}

function dispatchInboxTyping(typing: InboxTypingSignal): void {
  typingListeners.forEach((fn) => {
    try {
      fn(typing);
    } catch {
      // ignore
    }
  });
}

function dispatchPresenceUpdate(users: OnlinePresenceUser[]): void {
  latestPresenceUsers = Array.isArray(users) ? users : [];
  presenceListeners.forEach((fn) => {
    try {
      fn(latestPresenceUsers);
    } catch {
      // ignore
    }
  });
}

function dispatchUserNotificationEvent(
  notification: UserNotification,
  options?: { fromTab?: boolean }
): void {
  userNotificationListeners.forEach((fn) => {
    try {
      fn(notification);
    } catch {
      // ignore listener errors
    }
  });
  if (!options?.fromTab) {
    const ch = getBroadcastChannel();
    if (ch) {
      try {
        ch.postMessage({ type: 'notification:new', notification });
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Starts real-time synchronization for the authenticated session:
 * 1. Primary: WebSocket push channel (`/ws/realtime`) backed by PostgreSQL LISTEN/NOTIFY
 * 2. Automatic fallback: authenticated SSE stream (`GET /api/db/events`) if WebSocket upgrades fail
 * 3. Instant cross-tab sync via BroadcastChannel
 * 4. Adaptive 10s safety refresh only while disconnected
 */
export function startRealtimeSync(): Unsubscribe {
  if (typeof window === 'undefined') return () => {};

  let stopped = false;
  let ws: WebSocket | null = null;
  let pingTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let sseController: AbortController | null = null;
  let reconnectAttempts = 0;
  let consecutiveWsFailures = 0;
  let hasConnectedOnce = false;

  const INBOX_TOPICS = [
    'orders',
    'tickets',
    'packingSlips',
    'operationChats',
    'userNotifications',
    'userNotes',
  ];
  const BACKOFF_MS = [1000, 2000, 5000, 10000];

  const clearTimers = () => {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const dispatchRemoteTopics = (rawTopics: unknown) => {
    if (!Array.isArray(rawTopics)) return;
    const topics = rawTopics.filter(
      (t): t is string => typeof t === 'string' && t.length > 0
    );
    if (topics.length > 0) {
      emitDbChange(topics, { fromRemote: true });
    }
  };

  const handleRealtimeFrame = (msg: {
    type?: string;
    topics?: unknown;
    delta?: InboxMessageDeltaEvent;
    receipt?: InboxReadReceipt;
    typing?: InboxTypingSignal;
    users?: OnlinePresenceUser[];
    presence?: OnlinePresenceUser[];
    notification?: UserNotification;
  }) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'db:change') {
      dispatchRemoteTopics(msg.topics);
    } else if (msg.type === 'inbox:message' && msg.delta) {
      dispatchInboxMessageDelta(msg.delta);
    } else if (msg.type === 'inbox:read' && msg.receipt) {
      dispatchInboxReadReceipt(msg.receipt);
    } else if (msg.type === 'inbox:typing' && msg.typing) {
      dispatchInboxTyping(msg.typing);
    } else if (msg.type === 'inbox:presence' && Array.isArray(msg.users)) {
      dispatchPresenceUpdate(msg.users);
    } else if (msg.type === 'notification:new' && msg.notification) {
      dispatchUserNotificationEvent(msg.notification);
    } else if (
      (msg.type === 'connected' || msg.type === 'auth:ok') &&
      Array.isArray(msg.presence)
    ) {
      dispatchPresenceUpdate(msg.presence);
    }
  };

  // Adaptive 30s safety fallback ONLY while both WS & SSE are disconnected (respects 429 cooldown)
  const fallbackSafetyTimer = window.setInterval(() => {
    if (stopped || realtimeTransportConnected) return;
    if (Date.now() < rateLimitPauseUntilMs) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    emitDbChange(INBOX_TOPICS, { fromRemote: true });
  }, 30000);

  // Cross-tab BroadcastChannel listener
  let tabChannel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      tabChannel = new BroadcastChannel(REALTIME_BROADCAST_CHANNEL);
      tabChannel.onmessage = (event: MessageEvent) => {
        if (stopped) return;
        const payload = event.data as {
          type?: string;
          topics?: unknown;
          delta?: InboxMessageDeltaEvent;
          receipt?: InboxReadReceipt;
          notification?: UserNotification;
        } | null;
        if (payload?.type === 'db:change') {
          dispatchRemoteTopics(payload.topics);
        } else if (payload?.type === 'inbox:message' && payload.delta) {
          dispatchInboxMessageDelta(payload.delta, { fromTab: true });
        } else if (payload?.type === 'inbox:read' && payload.receipt) {
          dispatchInboxReadReceipt(payload.receipt, { fromTab: true });
        } else if (payload?.type === 'notification:new' && payload.notification) {
          dispatchUserNotificationEvent(payload.notification, { fromTab: true });
        }
      };
    } catch {
      tabChannel = null;
    }
  }

  const scheduleReconnect = () => {
    if (stopped || reconnectTimer !== null) return;
    const delay =
      BACKOFF_MS[Math.min(reconnectAttempts, BACKOFF_MS.length - 1)];
    reconnectAttempts += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      if (stopped) return;
      if (consecutiveWsFailures >= 2) {
        void connectSse();
      } else {
        void connectWs();
      }
    }, delay);
  };

  const connectSse = async () => {
    if (stopped || !hasActiveAuthSession()) {
      scheduleReconnect();
      return;
    }
    sseController?.abort();
    const controller = new AbortController();
    sseController = controller;

    try {
      const token = await getBearerToken(false);
      if (stopped) return;

      const res = await fetch('/api/db/events', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`SSE stream failed (${res.status})`);
      }

      realtimeTransportConnected = true;
      if (hasConnectedOnce) {
        emitDbChange(INBOX_TOPICS, { fromRemote: true });
      }
      hasConnectedOnce = true;
      reconnectAttempts = 0;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIdx = buffer.indexOf('\n');
        while (newlineIdx !== -1) {
          const line = buffer.slice(0, newlineIdx).trim();
          buffer = buffer.slice(newlineIdx + 1);
          if (line.startsWith('data:')) {
            const jsonText = line.slice(5).trim();
            if (jsonText) {
              try {
                const msg = JSON.parse(jsonText);
                handleRealtimeFrame(msg);
              } catch {
                // ignore malformed SSE frame
              }
            }
          }
          newlineIdx = buffer.indexOf('\n');
        }
      }
    } catch {
      // connection aborted or dropped; schedule reconnect below
    } finally {
      realtimeTransportConnected = false;
    }

    if (!stopped) {
      scheduleReconnect();
    }
  };

  const connectWs = async () => {
    if (stopped) return;
    if (!hasActiveAuthSession() || typeof WebSocket === 'undefined') {
      consecutiveWsFailures += 1;
      scheduleReconnect();
      return;
    }

    clearTimers();
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore close errors
      }
      ws = null;
    }

    let token: string;
    try {
      token = await getBearerToken(false);
    } catch {
      scheduleReconnect();
      return;
    }
    if (stopped) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/realtime`;
    let authedThisSocket = false;

    try {
      const socket = new WebSocket(wsUrl);
      ws = socket;

      socket.onopen = () => {
        if (stopped || ws !== socket) {
          socket.close();
          return;
        }
        try {
          socket.send(JSON.stringify({ type: 'auth', token }));
        } catch {
          socket.close();
        }
      };

      socket.onmessage = (event: MessageEvent) => {
        if (stopped || ws !== socket) return;
        let msg: {
          type?: string;
          topics?: unknown;
          delta?: InboxMessageDeltaEvent;
          receipt?: InboxReadReceipt;
          typing?: InboxTypingSignal;
          users?: OnlinePresenceUser[];
          presence?: OnlinePresenceUser[];
        } | null = null;
        try {
          msg = JSON.parse(String(event.data || ''));
        } catch {
          return;
        }
        if (!msg) return;

        // Match both 'connected' (server handshake) and 'auth:ok' for resilience
        if (msg.type === 'connected' || msg.type === 'auth:ok') {
          authedThisSocket = true;
          realtimeTransportConnected = true;
          consecutiveWsFailures = 0;
          reconnectAttempts = 0;
          activeWsSender = (payload) => {
            if (ws === socket && socket.readyState === WebSocket.OPEN) {
              try {
                socket.send(JSON.stringify(payload));
                return true;
              } catch {
                return false;
              }
            }
            return false;
          };

          if (Array.isArray(msg.presence)) {
            dispatchPresenceUpdate(msg.presence);
          }
          if (hasConnectedOnce) {
            emitDbChange(INBOX_TOPICS, { fromRemote: true });
          }
          hasConnectedOnce = true;

          if (pingTimer !== null) window.clearInterval(pingTimer);
          pingTimer = window.setInterval(() => {
            if (ws === socket && socket.readyState === WebSocket.OPEN) {
              try {
                socket.send(JSON.stringify({ type: 'ping' }));
              } catch {
                // ignore
              }
            }
          }, 25000);
          return;
        }

        handleRealtimeFrame(msg);
      };

      socket.onerror = () => {
        // handled on close
      };

      socket.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (ws === socket) {
          ws = null;
          activeWsSender = null;
          realtimeTransportConnected = false;
        }
        if (!authedThisSocket) {
          consecutiveWsFailures += 1;
        }
        if (!stopped) {
          scheduleReconnect();
        }
      };
    } catch {
      consecutiveWsFailures += 1;
      scheduleReconnect();
    }
  };

  const handleOnline = () => {
    if (stopped) return;
    emitDbChange(INBOX_TOPICS, { fromRemote: true });
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      reconnectAttempts = 0;
      consecutiveWsFailures = 0;
      void connectWs();
    }
  };

  window.addEventListener('online', handleOnline);
  void connectWs();

  return () => {
    stopped = true;
    realtimeTransportConnected = false;
    activeWsSender = null;
    window.clearInterval(fallbackSafetyTimer);
    clearTimers();
    window.removeEventListener('online', handleOnline);
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
      ws = null;
    }
    if (sseController) {
      sseController.abort();
      sseController = null;
    }
    if (tabChannel) {
      try {
        tabChannel.close();
      } catch {
        // ignore
      }
      tabChannel = null;
    }
  };
}

let inflightTokenPromise: Promise<string> | null = null;
let activeGets = 0;
const MAX_CONCURRENT_GETS = 6;
const pendingGetQueue: Array<() => void> = [];

function acquireGetSlot(): Promise<void> {
  if (activeGets < MAX_CONCURRENT_GETS) {
    activeGets += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    pendingGetQueue.push(() => {
      activeGets += 1;
      resolve();
    });
  });
}

function releaseGetSlot(): void {
  activeGets = Math.max(0, activeGets - 1);
  const next = pendingGetQueue.shift();
  if (next) next();
}

async function getBearerToken(forceRefresh = false): Promise<string> {
  if (inMemoryWhatsAppSessionToken) {
    return inMemoryWhatsAppSessionToken;
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required. Please sign in again.');
  }
  if (forceRefresh) {
    return currentUser.getIdToken(true);
  }
  if (!inflightTokenPromise) {
    inflightTokenPromise = currentUser.getIdToken(false).finally(() => {
      inflightTokenPromise = null;
    });
  }
  return inflightTokenPromise;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

const BATCHABLE_READ_PATH_PATTERN =
  /^\/(?:collections\/[a-zA-Z0-9_-]+|counters\/[a-zA-Z0-9_-]+|packing-allocations|operation-chats|inbox\/read-receipts|report-presets|notes|notifications(?:\/preferences)?|order-share-links|integrations\/tawk|dispatch-alerts\/(?:rules|logs)|workforce\/me|auth\/role)(?:\?[a-zA-Z0-9_=&.,:%+-]*)?$/;

const BATCH_COALESCE_WINDOW_MS = 40;
const MAX_CLIENT_BATCH_SIZE = 45;
const TAB_AWAY_REFRESH_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes
const LIVE_SYNC_HEARTBEAT_MS = 5 * 60 * 1000; // 5 minutes when live WS/SSE push is connected

let rateLimitPauseUntilMs = 0;

interface ApiStatusError extends Error {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseRetryAfterMs(res: Response, parsed?: unknown): number {
  const headerVal = res.headers.get('Retry-After');
  let seconds = headerVal ? Number(headerVal) : NaN;
  if (
    (!Number.isFinite(seconds) || seconds <= 0) &&
    parsed &&
    typeof parsed === 'object' &&
    'retryAfterSeconds' in parsed
  ) {
    seconds = Number((parsed as { retryAfterSeconds?: unknown }).retryAfterSeconds);
  }
  if (!Number.isFinite(seconds) || seconds <= 0) {
    seconds = 4;
  }
  return Math.min(30_000, Math.max(2_000, Math.ceil(seconds * 1000)));
}

function registerRateLimitCooldown(waitMs: number): number {
  const jitterMs = 150 + Math.floor(Math.random() * 350);
  const targetUntil = Date.now() + waitMs + jitterMs;
  if (targetUntil > rateLimitPauseUntilMs) {
    rateLimitPauseUntilMs = targetUntil;
  }
  return Math.max(0, rateLimitPauseUntilMs - Date.now());
}

async function waitForRateLimitCooldown(signal?: AbortSignal): Promise<void> {
  const remaining = rateLimitPauseUntilMs - Date.now();
  if (remaining > 0) {
    await sleep(remaining, signal);
  }
}

function isRateLimitError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'status' in err &&
      (err as { status?: number }).status === 429
  );
}

// Centralized 2-minute tab-away visibility refresh gate (replaces 40+ per-topic visibility listeners)
let lastTabHiddenAtMs = 0;
let visibilityGateInitialized = false;

function ensureCentralVisibilityGate(): void {
  if (visibilityGateInitialized || typeof document === 'undefined') return;
  visibilityGateInitialized = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      lastTabHiddenAtMs = Date.now();
      return;
    }
    if (document.visibilityState === 'visible') {
      const awayMs = lastTabHiddenAtMs > 0 ? Date.now() - lastTabHiddenAtMs : 0;
      lastTabHiddenAtMs = 0;
      if (!hasActiveAuthSession()) return;
      if (Date.now() < rateLimitPauseUntilMs) return;
      // Only trigger a coalesced refresh if away > 2 minutes OR live push transport is disconnected
      if (awayMs >= TAB_AWAY_REFRESH_THRESHOLD_MS || !realtimeTransportConnected) {
        emitDbChange(['*'], { fromRemote: true });
      }
    }
  });
}

function extractBatchableSubPath(path: string): string | null {
  let candidate = path.trim();
  if (candidate.startsWith('/api/db/')) {
    candidate = candidate.slice('/api/db'.length);
  } else if (candidate.startsWith('/api/')) {
    return null;
  } else if (!candidate.startsWith('/')) {
    candidate = `/${candidate}`;
  }
  if (candidate.length > 260) return null;
  return BATCHABLE_READ_PATH_PATTERN.test(candidate) ? candidate : null;
}

async function executeRawApiRequest<T = unknown>(
  url: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const isRead = method === 'GET';

  if (isRead) {
    await waitForRateLimitCooldown(signal);
    await acquireGetSlot();
  }

  try {
    const execute = async (forceRefresh: boolean): Promise<Response> => {
      const token = await getBearerToken(forceRefresh);
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      };
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      return fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      });
    };

    let attempt = 0;
    while (true) {
      let res = await execute(false);
      if (res.status === 401 && auth.currentUser) {
        res = await execute(true);
      }

      const text = await res.text();
      let parsed: unknown = null;
      let parseFailed = false;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parseFailed = true;
          parsed = { error: text };
        }
      }

      // Quiet single auto-retry after cooldown on HTTP 429 for read operations
      if (res.status === 429 && isRead) {
        const waitMs = registerRateLimitCooldown(parseRetryAfterMs(res, parsed));
        if (attempt === 0) {
          attempt += 1;
          await sleep(waitMs, signal);
          continue;
        }
      }

      if (!res.ok) {
        const msg =
          parsed &&
          typeof parsed === 'object' &&
          'error' in parsed &&
          typeof (parsed as { error: unknown }).error === 'string'
            ? (parsed as { error: string }).error
            : `Request failed (${res.status})`;
        const apiErr = new Error(msg) as ApiStatusError;
        apiErr.status = res.status;
        if (
          parsed &&
          typeof parsed === 'object' &&
          'code' in parsed &&
          typeof (parsed as { code: unknown }).code === 'string'
        ) {
          apiErr.code = (parsed as { code: string }).code;
        }
        if (res.status === 429) {
          apiErr.retryAfterSeconds = Math.ceil(parseRetryAfterMs(res, parsed) / 1000);
        }
        throw apiErr;
      }

      if (parseFailed) {
        throw new Error('Server returned an unexpected non-JSON response. Please retry.');
      }

      if (isRead && res.status !== 204 && !text.trim()) {
        throw new Error('Server returned an empty response. Please retry.');
      }

      return parsed as T;
    }
  } finally {
    if (isRead) {
      releaseGetSlot();
    }
  }
}

interface PendingBatchRead {
  subPath: string;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

const inflightReadPromises = new Map<string, Promise<unknown>>();
let pendingBatchReads: PendingBatchRead[] = [];
let batchFlushTimer: number | null = null;

async function executeBatchedReadChunk(chunk: PendingBatchRead[]): Promise<void> {
  if (chunk.length === 0) return;
  if (chunk.length === 1) {
    const [single] = chunk;
    try {
      const data = await executeRawApiRequest(`/api/db${single.subPath}`, {
        method: 'GET',
      });
      single.resolve(data);
    } catch (err) {
      single.reject(err);
    }
    return;
  }

  await waitForRateLimitCooldown();

  const paths = chunk.map((entry) => entry.subPath);
  const runBatchFetch = async (forceRefresh: boolean): Promise<Response> => {
    const token = await getBearerToken(forceRefresh);
    return fetch('/api/db/batch-read', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paths }),
    });
  };

  try {
    let attempt = 0;
    let res: Response;
    let parsed: {
      results?: Record<string, { status: number; data?: unknown; error?: string }>;
      error?: string;
      retryAfterSeconds?: number;
    } | null = null;

    while (true) {
      res = await runBatchFetch(false);
      if (res.status === 401 && auth.currentUser) {
        res = await runBatchFetch(true);
      }

      const text = await res.text();
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }

      if (res.status === 429) {
        const waitMs = registerRateLimitCooldown(parseRetryAfterMs(res, parsed));
        if (attempt === 0) {
          attempt += 1;
          await sleep(waitMs);
          continue;
        }
        const rateErr = new Error(
          parsed?.error || 'Too many API read requests in a short window. Please retry in a few seconds.'
        ) as ApiStatusError;
        rateErr.status = 429;
        rateErr.retryAfterSeconds = Math.ceil(waitMs / 1000);
        chunk.forEach((entry) => entry.reject(rateErr));
        return;
      }

      break;
    }

    if (!res.ok || !parsed || !parsed.results || typeof parsed.results !== 'object') {
      // On auth failures propagate directly; on transient transport/5xx fall back to individual GETs
      if (res.status === 401 || res.status === 403) {
        const authErr = new Error(
          parsed?.error || `Request failed (${res.status})`
        ) as ApiStatusError;
        authErr.status = res.status;
        chunk.forEach((entry) => entry.reject(authErr));
        return;
      }
      await Promise.all(
        chunk.map(async (entry) => {
          try {
            const data = await executeRawApiRequest(`/api/db${entry.subPath}`, {
              method: 'GET',
            });
            entry.resolve(data);
          } catch (err) {
            entry.reject(err);
          }
        })
      );
      return;
    }

    for (const entry of chunk) {
      const outcome = parsed.results[entry.subPath];
      if (!outcome) {
        entry.reject(new Error(`Missing batch result for ${entry.subPath}`));
      } else if (outcome.status >= 400) {
        const itemErr = new Error(
          outcome.error || `Request failed (${outcome.status})`
        ) as ApiStatusError;
        itemErr.status = outcome.status;
        entry.reject(itemErr);
      } else {
        entry.resolve(outcome.data);
      }
    }
  } catch (err) {
    // Fallback to individual reads if the batch POST encountered a transient network hiccup
    await Promise.all(
      chunk.map(async (entry) => {
        try {
          const data = await executeRawApiRequest(`/api/db${entry.subPath}`, {
            method: 'GET',
          });
          entry.resolve(data);
        } catch (fallbackErr) {
          entry.reject(fallbackErr || err);
        }
      })
    );
  }
}

function flushPendingBatchReads(): void {
  if (batchFlushTimer !== null) {
    window.clearTimeout(batchFlushTimer);
    batchFlushTimer = null;
  }
  if (pendingBatchReads.length === 0) return;

  const chunk = pendingBatchReads.slice(0, MAX_CLIENT_BATCH_SIZE);
  pendingBatchReads = pendingBatchReads.slice(MAX_CLIENT_BATCH_SIZE);

  if (pendingBatchReads.length > 0) {
    batchFlushTimer = window.setTimeout(flushPendingBatchReads, 0);
  }

  void executeBatchedReadChunk(chunk);
}

function enqueueBatchableRead<T>(subPath: string): Promise<T> {
  const existing = inflightReadPromises.get(subPath);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = new Promise<T>((resolve, reject) => {
    pendingBatchReads.push({
      subPath,
      resolve: (val) => resolve(val as T),
      reject,
    });

    if (pendingBatchReads.length >= MAX_CLIENT_BATCH_SIZE) {
      flushPendingBatchReads();
    } else if (batchFlushTimer === null) {
      batchFlushTimer = window.setTimeout(
        flushPendingBatchReads,
        BATCH_COALESCE_WINDOW_MS
      );
    }
  }).finally(() => {
    inflightReadPromises.delete(subPath);
  });

  inflightReadPromises.set(subPath, promise);
  return promise;
}

/**
 * Authenticated JSON HTTP client for the PostgreSQL backend API (`/api/db/*`).
 * Automatically deduplicates & micro-batches concurrent GET reads into a single
 * `/api/db/batch-read` call, respects HTTP 429 Retry-After cooldowns quietly,
 * and retries once on 401 token expiry.
 */
export async function apiRequest<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const { method = 'GET', signal } = options;

  if (method === 'GET' && !signal) {
    const batchableSubPath = extractBatchableSubPath(path);
    if (batchableSubPath) {
      return enqueueBatchableRead<T>(batchableSubPath);
    }
  }

  const url = path.startsWith('/api/')
    ? path
    : `/api/db${path.startsWith('/') ? path : `/${path}`}`;
  return executeRawApiRequest<T>(url, options);
}

let subscriptionCounter = 0;

/**
 * Subscribes a React component to a PostgreSQL API query with:
 * - Coalesced batched initial fetch (40ms micro-batcher)
 * - Instant refetch whenever a local mutation or live WebSocket/SSE push emits a matching topic
 * - Redundant 45s polling PAUSED while live sync is connected (only 5-minute safety heartbeat)
 * - Centralized 2-minute tab-away visibility refresh gate (no quick-switch refetch storms)
 * - Quiet automatic 429 cooldown recovery without error toast spam
 */
export function subscribeDbTopic<T>(
  topics: string[],
  fetcher: () => Promise<T>,
  onData: (data: T) => void,
  onError?: (err: Error) => void,
  pollIntervalMs = 45000
): Unsubscribe {
  ensureCentralVisibilityGate();

  let active = true;
  let inFlight = false;
  let queued = false;
  let hasLoadedOnce = false;
  let lastSyncedAtMs = 0;
  let deferred429RetryTimer: number | null = null;
  let deferred429RetryCount = 0;
  const jitterMs = ((subscriptionCounter++) % 10) * 900;

  const run = async (isBackgroundPoll = false) => {
    if (!active) return;
    if (!hasActiveAuthSession()) return;
    if (inFlight) {
      queued = true;
      return;
    }
    inFlight = true;
    try {
      const data = await fetcher();
      if (active) {
        hasLoadedOnce = true;
        lastSyncedAtMs = Date.now();
        deferred429RetryCount = 0;
        onData(data);
      }
    } catch (err) {
      if (!active) return;
      // Quietly recover from 429 without spamming error toasts
      if (isRateLimitError(err)) {
        if (!hasLoadedOnce && deferred429RetryCount < 1 && deferred429RetryTimer === null) {
          deferred429RetryCount += 1;
          const waitMs = Math.max(3_000, rateLimitPauseUntilMs - Date.now() + 400);
          deferred429RetryTimer = window.setTimeout(() => {
            deferred429RetryTimer = null;
            if (active) void run(true);
          }, waitMs);
        }
        return;
      }
      // Suppress transient background-poll error storms once initial data is loaded
      if (onError && (!isBackgroundPoll || !hasLoadedOnce)) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      inFlight = false;
      if (active && queued) {
        queued = false;
        void run(false);
      }
    }
  };

  const trigger = () => {
    void run(false);
  };

  for (const topic of topics) {
    let set = topicListeners.get(topic);
    if (!set) {
      set = new Set();
      topicListeners.set(topic, set);
    }
    set.add(trigger);
  }

  // Initial load (automatically coalesced into a single /batch-read by apiRequest)
  void run(false);

  const timer =
    pollIntervalMs > 0
      ? window.setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
            return;
          }
          if (Date.now() < rateLimitPauseUntilMs) {
            return;
          }
          // Pause routine 45s polling while real-time WebSocket/SSE push is connected;
          // only run a gentle 5-minute safety reconciliation heartbeat.
          if (realtimeTransportConnected) {
            if (Date.now() - lastSyncedAtMs < LIVE_SYNC_HEARTBEAT_MS) {
              return;
            }
          }
          void run(true);
        }, pollIntervalMs + jitterMs)
      : null;

  return () => {
    active = false;
    if (timer !== null) {
      window.clearInterval(timer);
    }
    if (deferred429RetryTimer !== null) {
      window.clearTimeout(deferred429RetryTimer);
      deferred429RetryTimer = null;
    }
    for (const topic of topics) {
      const set = topicListeners.get(topic);
      if (set) {
        set.delete(trigger);
        if (set.size === 0) {
          topicListeners.delete(topic);
        }
      }
    }
  };
}
