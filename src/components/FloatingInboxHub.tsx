import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  AtSign,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  FileText,
  Inbox,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Package,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Send,
  SquarePen,
  Ticket,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  CreateOperationChatInput,
  formatIstCompactTime,
  formatIstTimestamp,
  formatTimestampLabel,
  getRoleLabel,
  InboxLiveChannel,
  InboxMessageDeltaEvent,
  InboxReadReceipt,
  InboxTypingSignal,
  isInterOrgOperationChat,
  OnlinePresenceUser,
  OPERATION_CHAT_DEPARTMENTS,
  OperationChatParticipant,
  OperationChatStatus,
  OperationChatThread,
  PACKING_SLIP_STAKEHOLDERS,
  PackingSlip,
  PackingSlipStakeholder,
  parseAnyTimestampMs,
  SalesOrder,
  SupportTicket,
  UserProfile,
  UserRole,
} from '../types';
import {
  extractMentions,
  MentionParticipant,
  normalizeUsername,
  suggestUsername,
} from '../utils/mentions';
import {
  InboxRealtimeEvent,
  subscribeInboxRealtimeEvents,
} from '../services/inboxRealtimeService';
import { subscribeInboxMessageDeltas } from '../services/dbClient';
import {
  BrowserNotificationState,
  getBrowserNotificationPermission,
  playInboxNotificationChime,
  requestBrowserNotificationPermission,
  showBrowserInboxNotification,
} from '../utils/inboxAlerts';
import { MentionInput, MentionText } from './MentionComposer';
import { BlackberryRedAsterisk } from './NotificationCenterPopover';

type InboxChannel = 'operation' | 'order' | 'ticket' | 'packing';
type ChannelFilter = 'all' | 'mentions' | InboxChannel;

interface UnifiedMessage {
  id: string;
  sender: string;
  senderUsername?: string;
  role: UserRole;
  text: string;
  time: string;
  sentAtMs: number;
  mentions: string[];
  taggedStakeholders?: PackingSlipStakeholder[];
  attachmentNames?: string[];
  isInitialTicketNote?: boolean;
  pending?: boolean;
}

interface UnifiedThread {
  key: string;
  channel: InboxChannel;
  entityId: string;
  refNumber: string;
  secondaryRef?: string;
  title: string;
  partyName: string;
  statusLabel: string;
  messages: UnifiedMessage[];
  lastSender: string;
  lastPreview: string;
  lastTimeLabel: string;
  sortTs: number;
  mentionsMe: boolean;
  lastFromMe: boolean;
  defaultStakeholders?: PackingSlipStakeholder[];
  orgScope?: 'inter_office' | 'inter_org';
}

export interface FloatingInboxHubProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: UserProfile;
  userEmail?: string;
  isAgentPortal?: boolean;
  orders: SalesOrder[];
  tickets: SupportTicket[];
  packingSlips: PackingSlip[];
  operationChats?: OperationChatThread[];
  operationDirectory?: OperationChatParticipant[];
  canUseOperationChat?: boolean;
  mentionParticipants: MentionParticipant[];
  canReplyOrders: boolean;
  canReplyTickets: boolean;
  canReplyPackingSlips: boolean;
  canCreateTicket: boolean;
  onSendOrderMessage: (order: SalesOrder, text: string) => Promise<void>;
  onSendTicketReply: (ticket: SupportTicket, text: string) => Promise<void>;
  onSendPackingSlipMessage: (
    slip: PackingSlip,
    text: string,
    taggedStakeholders: PackingSlipStakeholder[]
  ) => Promise<void>;
  onCreateOperationChat?: (
    input: CreateOperationChatInput
  ) => Promise<OperationChatThread>;
  onSendOperationChatMessage?: (
    thread: OperationChatThread,
    text: string
  ) => Promise<void>;
  onToggleOperationChatStatus?: (
    thread: OperationChatThread,
    status: OperationChatStatus
  ) => Promise<void>;
  onOpenOrder: (orderId: string) => void;
  onOpenTicket: (ticketId: string) => void;
  onOpenPackingSlip: (slipId: string) => void;
  onOpenNewTicket: () => void;
  onlineUsers?: OnlinePresenceUser[];
  typingByThread?: Record<string, InboxTypingSignal[]>;
  readReceiptsByThread?: Record<string, InboxReadReceipt[]>;
  onSendTyping?: (
    threadKey: string,
    isTyping: boolean,
    allowedPortalGmails?: string[]
  ) => void;
  onMarkThreadRead?: (
    channel: InboxLiveChannel,
    entityId: string
  ) => Promise<void>;
  externalOpenThreadKey?: string | null;
  onExternalThreadHandled?: () => void;
}

function toTimestampMs(val: unknown): number {
  return parseAnyTimestampMs(val);
}

function getChannelLabel(channel: InboxChannel): string {
  switch (channel) {
    case 'operation':
      return 'Operation';
    case 'order':
      return 'Order';
    case 'ticket':
      return 'Ticket';
    case 'packing':
      return 'Packing';
  }
}

function getChannelIcon(channel: InboxChannel, className = 'w-3.5 h-3.5') {
  switch (channel) {
    case 'operation':
      return <Users className={className} />;
    case 'order':
      return <FileText className={className} />;
    case 'ticket':
      return <Ticket className={className} />;
    case 'packing':
      return <Package className={className} />;
  }
}

function getChannelIconColorClass(channel: InboxChannel): string {
  switch (channel) {
    case 'operation':
      return 'text-[#6D28D9]';
    case 'order':
      return 'text-[#1D4ED8]';
    case 'ticket':
      return 'text-[#C8102E]';
    case 'packing':
      return 'text-[#047857]';
  }
}

export const FloatingInboxHub: React.FC<FloatingInboxHubProps> = ({
  open,
  onOpenChange,
  profile,
  userEmail,
  isAgentPortal = false,
  orders,
  tickets,
  packingSlips,
  operationChats = [],
  operationDirectory = [],
  canUseOperationChat = false,
  mentionParticipants,
  canReplyOrders,
  canReplyTickets,
  canReplyPackingSlips,
  canCreateTicket,
  onSendOrderMessage,
  onSendTicketReply,
  onSendPackingSlipMessage,
  onCreateOperationChat,
  onSendOperationChatMessage,
  onToggleOperationChatStatus,
  onOpenOrder,
  onOpenTicket,
  onOpenPackingSlip,
  onOpenNewTicket,
  onlineUsers = [],
  typingByThread = {},
  readReceiptsByThread = {},
  onSendTyping,
  onMarkThreadRead,
  externalOpenThreadKey,
  onExternalThreadHandled,
}) => {
  const seenStorageKey = `orderbook_inbox_seen_v1_${profile.uid}`;
  const soundStorageKey = `orderbook_inbox_sound_v1_${profile.uid}`;
  const autoOpenStorageKey = `orderbook_inbox_autoopen_v1_${profile.uid}`;

  const [expanded, setExpanded] = useState(false);
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedThreadKey, setSelectedThreadKey] = useState<string | null>(null);
  const [pinnedThreadKeys, setPinnedThreadKeys] = useState<string[]>([]);
  const [composeMode, setComposeMode] = useState(false);
  const [composeChannel, setComposeChannel] = useState<
    'operation' | 'order' | 'packing'
  >(canUseOperationChat ? 'operation' : 'order');
  const [composeSearch, setComposeSearch] = useState('');
  const [opComposeType, setOpComposeType] = useState<'direct' | 'group'>('direct');
  const [opDirectoryFilter, setOpDirectoryFilter] = useState<
    'all' | 'inter_office' | 'inter_org' | 'office' | 'party' | 'vendor' | 'agent'
  >('all');
  const [quickAtInput, setQuickAtInput] = useState('');
  const [quickAtOpen, setQuickAtOpen] = useState(false);
  const [quickAtActiveIdx, setQuickAtActiveIdx] = useState(0);
  const [quickAtError, setQuickAtError] = useState<string | null>(null);
  const [opGroupSubject, setOpGroupSubject] = useState('');
  const [opGroupDepartment, setOpGroupDepartment] = useState<string>(
    OPERATION_CHAT_DEPARTMENTS[0]
  );
  const [opGroupFirstMessage, setOpGroupFirstMessage] = useState('');
  const [creatingOpChat, setCreatingOpChat] = useState(false);
  const [opComposeError, setOpComposeError] = useState<string | null>(null);
  const [togglingOpStatus, setTogglingOpStatus] = useState(false);
  const [localCreatedOpThreads, setLocalCreatedOpThreads] = useState<
    Record<string, OperationChatThread>
  >({});

  const [replyText, setReplyText] = useState('');
  const [replyStakeholders, setReplyStakeholders] = useState<
    PackingSlipStakeholder[]
  >(['Party', 'Supervisor', 'Manager']);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [pendingLocalMessages, setPendingLocalMessages] = useState<
    Record<string, UnifiedMessage[]>
  >({});
  const [liveIncomingMessages, setLiveIncomingMessages] = useState<
    Record<string, UnifiedMessage[]>
  >({});
  const [incomingAlerts, setIncomingAlerts] = useState<InboxRealtimeEvent[]>([]);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(soundStorageKey);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [autoOpenOnIncoming, setAutoOpenOnIncoming] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(autoOpenStorageKey);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [browserNotifState, setBrowserNotifState] =
    useState<BrowserNotificationState>(() => getBrowserNotificationPermission());

  const openRef = useRef(open);
  openRef.current = open;
  const selectedThreadKeyRef = useRef(selectedThreadKey);
  selectedThreadKeyRef.current = selectedThreadKey;
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    if (!externalOpenThreadKey) return;
    setChannelFilter('all');
    setUnreadOnly(false);
    setSearchQuery('');
    setComposeMode(false);
    setSelectedThreadKey(externalOpenThreadKey);
    if (!open) {
      onOpenChange(true);
    }
    onExternalThreadHandled?.();
  }, [externalOpenThreadKey, open, onOpenChange, onExternalThreadHandled]);
  soundEnabledRef.current = soundEnabled;
  const autoOpenRef = useRef(autoOpenOnIncoming);
  autoOpenRef.current = autoOpenOnIncoming;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const alertTimersRef = useRef<Map<string, number>>(new Map());
  const handledAlertKeysRef = useRef<Map<string, number>>(new Map());
  const lastMarkedReadRef = useRef<Map<string, number>>(new Map());
  const lastTypingSentMsRef = useRef<number>(0);
  const typingStopTimerRef = useRef<number | null>(null);
  const activeTypingTargetRef = useRef<{
    threadKey: string;
    allowedPortalGmails?: string[];
  } | null>(null);

  const [seenCounts, setSeenCounts] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(seenStorageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, number>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Sync persisted user preferences when account changes
  useEffect(() => {
    try {
      const raw = localStorage.getItem(seenStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        setSeenCounts(parsed && typeof parsed === 'object' ? parsed : {});
      } else {
        setSeenCounts({});
      }
      const savedSound = localStorage.getItem(soundStorageKey);
      setSoundEnabled(savedSound === null ? true : savedSound === 'true');
      const savedAutoOpen = localStorage.getItem(autoOpenStorageKey);
      setAutoOpenOnIncoming(savedAutoOpen === null ? true : savedAutoOpen === 'true');
    } catch {
      setSeenCounts({});
    }
  }, [seenStorageKey, soundStorageKey, autoOpenStorageKey]);

  const toggleSoundEnabled = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(soundStorageKey, String(next));
      } catch {
        // ignore storage errors
      }
      if (next) playInboxNotificationChime();
      return next;
    });
  };

  const toggleAutoOpenOnIncoming = () => {
    setAutoOpenOnIncoming((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(autoOpenStorageKey, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleToggleBrowserNotifications = async () => {
    const next = await requestBrowserNotificationPermission();
    setBrowserNotifState(next);
  };

  // Real-time dual-transport incoming listener (WebSocket + Postgres LISTEN/NOTIFY + Firestore onSnapshot)
  const resolvedEmail = (userEmail || profile.email || '').trim().toLowerCase();
  const profileUid = profile.uid;
  const profileRole = profile.role;

  useEffect(() => {
    if (!profileUid) return;

    const dismissAlertById = (alertId: string) => {
      const existingTimer = alertTimersRef.current.get(alertId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        alertTimersRef.current.delete(alertId);
      }
      setIncomingAlerts((prev) => prev.filter((item) => item.id !== alertId));
    };

    const focusIncomingThread = (threadKey: string, alertId?: string) => {
      if (alertId) dismissAlertById(alertId);
      setPinnedThreadKeys((prev) =>
        prev.includes(threadKey) ? prev : [threadKey, ...prev]
      );
      setComposeMode(false);
      setChannelFilter('all');
      setUnreadOnly(false);
      setSelectedThreadKey(threadKey);
      setReplyText('');
      setSendError(null);
      onOpenChangeRef.current(true);
    };

    const handleIncomingAlertOnce = (evt: InboxRealtimeEvent) => {
      if (evt.senderUid && evt.senderUid === profileUid) return;

      const threadKey = `${evt.channel}:${evt.entityId}`;
      const nowMs = Date.now();
      const dedupKey = `${threadKey}|${evt.senderUid || evt.senderName}|${evt.preview
        .trim()
        .slice(0, 80)}`;
      const lastSeenMs = handledAlertKeysRef.current.get(dedupKey);
      if (lastSeenMs && nowMs - lastSeenMs < 20000) {
        return;
      }
      handledAlertKeysRef.current.set(dedupKey, nowMs);
      // Prune expired dedup keys
      if (handledAlertKeysRef.current.size > 120) {
        for (const [k, ts] of handledAlertKeysRef.current.entries()) {
          if (nowMs - ts > 30000) handledAlertKeysRef.current.delete(k);
        }
      }

      const viewingThisThread =
        openRef.current && selectedThreadKeyRef.current === threadKey;

      // 1. Play notification chime if unmuted and not actively reading the exact same open thread (or tab hidden)
      if (
        soundEnabledRef.current &&
        (!viewingThisThread ||
          (typeof document !== 'undefined' && document.hidden))
      ) {
        playInboxNotificationChime();
      }

      // 2. Native desktop/browser popup alert when permission granted and tab hidden or hub closed/on another thread
      if (
        !viewingThisThread ||
        (typeof document !== 'undefined' && document.hidden)
      ) {
        showBrowserInboxNotification({
          title: `${evt.senderName} · ${evt.refNumber}`,
          body: evt.preview,
          tag: `inbox-${threadKey}`,
          onClick: () => focusIncomingThread(threadKey, evt.id),
        });
      }

      // 3. Auto-open floating Inbox Hub directly to the incoming thread when hub is closed & auto-open is enabled
      if (!openRef.current && autoOpenRef.current) {
        focusIncomingThread(threadKey);
        return;
      }

      // 4. Otherwise show clean in-app toast alert when not viewing this exact thread
      if (!viewingThisThread && !openRef.current) {
        setIncomingAlerts((prev) => {
          if (prev.some((a) => a.id === evt.id)) return prev;
          return [evt, ...prev].slice(0, 2);
        });
        const timer = window.setTimeout(() => {
          dismissAlertById(evt.id);
        }, 9000);
        alertTimersRef.current.set(evt.id, timer);
      }
    };

    // Primary real-time stream: WebSocket / Postgres LISTEN-NOTIFY / SSE delta events
    const unsubDelta = subscribeInboxMessageDeltas((delta: InboxMessageDeltaEvent) => {
      if (delta.senderUid && delta.senderUid === profileUid) return;
      const evt: InboxRealtimeEvent = {
        id: delta.eventId || `ws:${delta.threadKey}:${delta.ts}`,
        channel: delta.channel,
        entityId: delta.entityId,
        refNumber: delta.refNumber,
        partyName: delta.partyName,
        partyPortalGmail: '',
        portalEnabled: false,
        agentPortalGmail: '',
        agentPortalEnabled: false,
        senderUid: delta.senderUid,
        senderName: delta.senderName || delta.message.sender || 'Staff',
        senderUsername: delta.senderUsername || delta.message.senderUsername || '',
        senderRole: delta.senderRole || delta.message.role || 'admin',
        preview: delta.message.text || '',
        mentions: Array.isArray(delta.message.mentions)
          ? delta.message.mentions
          : [],
        taggedStakeholders: Array.isArray(delta.message.taggedStakeholders)
          ? delta.message.taggedStakeholders
          : [],
        timeLabel: delta.message.time || '',
        sentAtIso: delta.message.sentAtIso || delta.updatedAtIso,
        createdAtMs: delta.ts || Date.now(),
      };
      handleIncomingAlertOnce(evt);
    });

    // Secondary redundant real-time stream: Firestore onSnapshot
    const unsubFirestore = subscribeInboxRealtimeEvents({
      role: profileRole,
      userEmail: resolvedEmail,
      userUid: profileUid,
      isAgentPortal,
      onIncomingEvent: (evt) => {
        const threadKey = `${evt.channel}:${evt.entityId}`;
        const liveMsg: UnifiedMessage = {
          id: `live:${evt.id}`,
          sender: evt.senderName || 'Staff',
          senderUsername: evt.senderUsername || undefined,
          role: evt.senderRole,
          text: evt.preview,
          time: formatIstTimestamp(evt.sentAtIso || evt.createdAtMs, evt.timeLabel),
          sentAtMs: evt.createdAtMs || Date.now(),
          mentions: evt.mentions,
          taggedStakeholders:
            evt.channel === 'packing' ? evt.taggedStakeholders : undefined,
        };

        // Immediately merge incoming message into local thread feed if WS delta hasn't patched it yet
        setLiveIncomingMessages((prev) => {
          const existingList = prev[threadKey] || [];
          if (existingList.some((m) => m.id === liveMsg.id)) return prev;
          return {
            ...prev,
            [threadKey]: [...existingList, liveMsg].slice(-10),
          };
        });

        handleIncomingAlertOnce(evt);
      },
    });

    return () => {
      unsubDelta();
      unsubFirestore();
      alertTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      alertTimersRef.current.clear();
    };
  }, [profileUid, profileRole, resolvedEmail, isAgentPortal]);

  const dismissIncomingAlert = (alertId: string) => {
    const existingTimer = alertTimersRef.current.get(alertId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      alertTimersRef.current.delete(alertId);
    }
    setIncomingAlerts((prev) => prev.filter((item) => item.id !== alertId));
  };

  const handleOpenAlertThread = (evt: InboxRealtimeEvent) => {
    const key = `${evt.channel}:${evt.entityId}`;
    dismissIncomingAlert(evt.id);
    setPinnedThreadKeys((prev) => (prev.includes(key) ? prev : [key, ...prev]));
    setComposeMode(false);
    setChannelFilter('all');
    setUnreadOnly(false);
    setSelectedThreadKey(key);
    setReplyText('');
    setSendError(null);
    onOpenChange(true);
  };

  const persistSeenCounts = (next: Record<string, number>) => {
    setSeenCounts(next);
    try {
      localStorage.setItem(seenStorageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  };

  // Current user's normalized handles & name for @mention and self-message matching
  const myHandles = useMemo(() => {
    const handles = new Set<string>();
    const fromProfile = normalizeUsername(profile.username);
    if (fromProfile) handles.add(fromProfile);
    const fromName = suggestUsername(profile.displayName, profile.email);
    if (fromName) handles.add(fromName);
    const emailPrefix = normalizeUsername((profile.email || '').split('@')[0]);
    if (emailPrefix) handles.add(emailPrefix);
    return handles;
  }, [profile.username, profile.displayName, profile.email]);

  const myDisplayNameLower = (profile.displayName || '').trim().toLowerCase();

  const orderById = useMemo(() => {
    const map = new Map<string, SalesOrder>();
    orders.forEach((o) => map.set(o.id, o));
    return map;
  }, [orders]);

  const ticketById = useMemo(() => {
    const map = new Map<string, SupportTicket>();
    tickets.forEach((t) => map.set(t.id, t));
    return map;
  }, [tickets]);

  const slipById = useMemo(() => {
    const map = new Map<string, PackingSlip>();
    packingSlips.forEach((s) => map.set(s.id, s));
    return map;
  }, [packingSlips]);

  // Merge server operationChats with any freshly-created local threads until server subscription catches up
  const mergedOperationChats = useMemo<OperationChatThread[]>(() => {
    if (!canUseOperationChat) return [];
    const byId = new Map<string, OperationChatThread>();
    for (const op of operationChats) {
      byId.set(op.id, op);
    }
    for (const local of Object.values(localCreatedOpThreads)) {
      if (!byId.has(local.id)) {
        byId.set(local.id, local);
      }
    }
    return Array.from(byId.values());
  }, [canUseOperationChat, operationChats, localCreatedOpThreads]);

  const opChatById = useMemo(() => {
    const map = new Map<string, OperationChatThread>();
    mergedOperationChats.forEach((op) => map.set(op.id, op));
    return map;
  }, [mergedOperationChats]);

  // Prune locally cached created operation chats once they appear in server operationChats
  useEffect(() => {
    const localIds = Object.keys(localCreatedOpThreads);
    if (localIds.length === 0) return;
    const serverIds = new Set(operationChats.map((o) => o.id));
    if (!localIds.some((id) => serverIds.has(id))) return;
    setLocalCreatedOpThreads((prev) => {
      const next: Record<string, OperationChatThread> = {};
      for (const [id, val] of Object.entries(prev)) {
        if (!serverIds.has(id)) next[id] = val;
      }
      return next;
    });
  }, [operationChats, localCreatedOpThreads]);

  // Build unified thread list across Operation Chats, Sales Orders, CRM Tickets, and Packing Slips
  const allThreads = useMemo<UnifiedThread[]>(() => {
    const pinnedSet = new Set(pinnedThreadKeys);
    const list: UnifiedThread[] = [];

    const checkIsMe = (sender: string, senderUsername?: string): boolean => {
      const normUser = normalizeUsername(senderUsername);
      if (normUser && myHandles.has(normUser)) return true;
      if (myDisplayNameLower && sender.trim().toLowerCase() === myDisplayNameLower) {
        return true;
      }
      return false;
    };

    const checkMentionsMe = (mentions: string[], text: string): boolean => {
      for (const m of mentions) {
        if (myHandles.has(normalizeUsername(m))) return true;
      }
      const extracted = extractMentions(text);
      for (const m of extracted) {
        if (myHandles.has(m)) return true;
      }
      return false;
    };

    const mergePendingMessages = (
      key: string,
      serverMessages: UnifiedMessage[]
    ): UnifiedMessage[] => {
      const pendingList = pendingLocalMessages[key] || [];
      const liveList = liveIncomingMessages[key] || [];
      if (pendingList.length === 0 && liveList.length === 0) return serverMessages;
      const tailServer = serverMessages.slice(-8);

      const extras: UnifiedMessage[] = [];
      for (const lm of liveList) {
        const matched = tailServer.some(
          (sm) =>
            sm.text.trim() === lm.text.trim() &&
            (sm.sentAtMs === 0 || Math.abs(sm.sentAtMs - lm.sentAtMs) < 180000)
        );
        if (!matched) extras.push(lm);
      }
      for (const pm of pendingList) {
        const matched = tailServer.some(
          (sm) =>
            sm.text.trim() === pm.text.trim() &&
            checkIsMe(sm.sender, sm.senderUsername) &&
            (sm.sentAtMs === 0 || Math.abs(sm.sentAtMs - pm.sentAtMs) < 120000)
        );
        if (!matched) extras.push(pm);
      }
      return extras.length > 0 ? [...serverMessages, ...extras] : serverMessages;
    };

    // 1. Sales Order message threads
    for (const order of orders) {
      const key = `order:${order.id}`;
      const rawMsgs = Array.isArray(order.messages) ? order.messages : [];
      const hasPending =
        (pendingLocalMessages[key]?.length || 0) > 0 ||
        (liveIncomingMessages[key]?.length || 0) > 0;
      if (rawMsgs.length === 0 && !pinnedSet.has(key) && !hasPending) continue;

      const serverMessages: UnifiedMessage[] = rawMsgs.map((m, i) => {
        const rawTimeSource = m.sentAtIso || m.time;
        const sentAtMs = toTimestampMs(rawTimeSource);
        return {
          id: `${key}:${i}`,
          sender: m.sender || 'Staff',
          senderUsername: m.senderUsername,
          role: m.role || 'admin',
          text: m.text || '',
          time: formatIstTimestamp(rawTimeSource, m.time || order.orderDate || ''),
          sentAtMs,
          mentions: Array.isArray(m.mentions)
            ? m.mentions
            : extractMentions(m.text || ''),
        };
      });

      const messages = mergePendingMessages(key, serverMessages);
      const last = messages[messages.length - 1];
      const mentionsMe = messages.some((m) => checkMentionsMe(m.mentions, m.text));
      const recordTs =
        toTimestampMs(order.updatedAt) ||
        toTimestampMs(order.createdAt) ||
        toTimestampMs(order.orderDate);
      const sortTs = Math.max(last?.sentAtMs || 0, recordTs);

      list.push({
        key,
        channel: 'order',
        entityId: order.id,
        refNumber: order.globalOrderNumber,
        secondaryRef: order.partyOrderNumber,
        title: `${order.globalOrderNumber} · ${order.partyName}`,
        partyName: order.partyName,
        statusLabel: order.status,
        messages,
        lastSender: last ? last.sender : '',
        lastPreview: last
          ? last.text
          : 'No messages yet — start the conversation on this order.',
        lastTimeLabel: last
          ? formatIstCompactTime(last.sentAtMs || last.time, last.time)
          : formatIstCompactTime(order.updatedAt || order.createdAt, order.orderDate || ''),
        sortTs: sortTs || (pinnedSet.has(key) ? Date.now() : 0),
        mentionsMe,
        lastFromMe: last ? checkIsMe(last.sender, last.senderUsername) : true,
      });
    }

    // 2. CRM Support Ticket threads
    for (const ticket of tickets) {
      const key = `ticket:${ticket.id}`;
      const serverMessages: UnifiedMessage[] = [];
      if (ticket.description && ticket.description.trim()) {
        const createdMs = toTimestampMs(ticket.createdAt);
        serverMessages.push({
          id: `${key}:desc`,
          sender: ticket.raisedByName || ticket.partyName,
          role: ticket.raisedByRole || 'client',
          text: ticket.description.trim(),
          time: createdMs ? formatIstTimestamp(createdMs) : '',
          sentAtMs: createdMs,
          mentions: extractMentions(ticket.description),
          attachmentNames: (ticket.attachments || []).map((a) => a.name),
          isInitialTicketNote: true,
        });
      }
      const replies = Array.isArray(ticket.replies) ? ticket.replies : [];
      replies.forEach((r, i) => {
        const rawTimeSource = r.sentAtIso || r.time;
        const sentAtMs = toTimestampMs(rawTimeSource);
        serverMessages.push({
          id: `${key}:r:${i}`,
          sender: r.sender || 'Staff',
          senderUsername: r.senderUsername,
          role: r.role || 'admin',
          text: r.text || '',
          time: formatIstTimestamp(rawTimeSource, r.time || ''),
          sentAtMs,
          mentions: Array.isArray(r.mentions)
            ? r.mentions
            : extractMentions(r.text || ''),
          attachmentNames: (r.attachments || []).map((a) => a.name),
        });
      });

      const messages = mergePendingMessages(key, serverMessages);
      const last = messages[messages.length - 1];
      const mentionsMe = messages.some((m) => checkMentionsMe(m.mentions, m.text));
      const recordTs =
        toTimestampMs(ticket.updatedAt) || toTimestampMs(ticket.createdAt);
      const sortTs = Math.max(last?.sentAtMs || 0, recordTs);

      list.push({
        key,
        channel: 'ticket',
        entityId: ticket.id,
        refNumber: ticket.ticketNumber,
        secondaryRef: ticket.orderRef || ticket.category,
        title: ticket.subject || ticket.category,
        partyName: ticket.partyName,
        statusLabel: ticket.status,
        messages,
        lastSender: last ? last.sender : ticket.raisedByName,
        lastPreview: last ? last.text : ticket.subject,
        lastTimeLabel: last
          ? formatIstCompactTime(last.sentAtMs || last.time, last.time)
          : formatIstCompactTime(ticket.updatedAt || ticket.createdAt),
        sortTs,
        mentionsMe,
        lastFromMe: last ? checkIsMe(last.sender, last.senderUsername) : true,
      });
    }

    // 3. Packing Slip coordination threads
    for (const slip of packingSlips) {
      const key = `packing:${slip.id}`;
      const rawMsgs = Array.isArray(slip.stakeholderMessages)
        ? slip.stakeholderMessages
        : [];
      const hasPending =
        (pendingLocalMessages[key]?.length || 0) > 0 ||
        (liveIncomingMessages[key]?.length || 0) > 0;
      if (rawMsgs.length === 0 && !pinnedSet.has(key) && !hasPending) continue;

      const serverMessages: UnifiedMessage[] = rawMsgs.map((m, i) => {
        const rawTimeSource = m.sentAtIso || m.time;
        const sentAtMs = toTimestampMs(rawTimeSource);
        return {
          id: m.id || `${key}:${i}`,
          sender: m.sender || 'Staff',
          senderUsername: m.senderUsername,
          role: m.senderRole || 'admin',
          text: m.text || '',
          time: formatIstTimestamp(rawTimeSource, m.time || slip.date || ''),
          sentAtMs,
          mentions: Array.isArray(m.mentions)
            ? m.mentions
            : extractMentions(m.text || ''),
          taggedStakeholders: Array.isArray(m.taggedStakeholders)
            ? m.taggedStakeholders
            : [],
        };
      });

      const messages = mergePendingMessages(key, serverMessages);
      const last = messages[messages.length - 1];
      const mentionsMe = messages.some((m) => checkMentionsMe(m.mentions, m.text));
      const recordTs =
        toTimestampMs(slip.updatedAt) ||
        toTimestampMs(slip.createdAt) ||
        toTimestampMs(slip.date);
      const sortTs = Math.max(last?.sentAtMs || 0, recordTs);

      list.push({
        key,
        channel: 'packing',
        entityId: slip.id,
        refNumber: slip.serialNumber,
        secondaryRef: slip.orderNumber || slip.partySerialNumber,
        title: `${slip.serialNumber} · ${slip.partyName}`,
        partyName: slip.partyName,
        statusLabel: slip.transport || 'Dispatch',
        messages,
        lastSender: last ? last.sender : '',
        lastPreview: last
          ? last.text
          : 'No notes yet — post a packing coordination update.',
        lastTimeLabel: last
          ? formatIstCompactTime(last.sentAtMs || last.time, last.time)
          : formatIstCompactTime(slip.updatedAt || slip.createdAt, slip.date || ''),
        sortTs: sortTs || (pinnedSet.has(key) ? Date.now() : 0),
        mentionsMe,
        lastFromMe: last ? checkIsMe(last.sender, last.senderUsername) : true,
        defaultStakeholders:
          slip.taggedStakeholders && slip.taggedStakeholders.length > 0
            ? slip.taggedStakeholders
            : ['Party', 'Supervisor', 'Manager'],
      });
    }

    // 4. Internal Operation Chats (Users <-> Employees)
    if (canUseOperationChat) {
      for (const op of mergedOperationChats) {
        const key = `operation:${op.id}`;
        const rawMsgs = Array.isArray(op.messages) ? op.messages : [];
        const serverMessages: UnifiedMessage[] = rawMsgs.map((m, i) => {
          const rawTimeSource = m.sentAtIso || m.time;
          const sentAtMs = toTimestampMs(rawTimeSource);
          return {
            id: m.id || `${key}:${i}`,
            sender: m.sender || 'Staff',
            senderUsername: m.senderUsername,
            role: (m.role || 'admin') as UserRole,
            text: m.text || '',
            time: formatIstTimestamp(rawTimeSource, m.time || ''),
            sentAtMs,
            mentions: Array.isArray(m.mentions)
              ? m.mentions
              : extractMentions(m.text || ''),
          };
        });

        const messages = mergePendingMessages(key, serverMessages);
        const last = messages[messages.length - 1];
        const mentionsMe = messages.some((m) => checkMentionsMe(m.mentions, m.text));
        const recordTs =
          toTimestampMs(op.updatedAt) || toTimestampMs(op.createdAt) || Date.now();
        const sortTs = Math.max(last?.sentAtMs || 0, recordTs);

        const interOrg = isInterOrgOperationChat(op);
        const scopeTag = interOrg ? 'Inter-Org' : 'Inter-Office';
        const displayName =
          op.chatType === 'group'
            ? op.subject || `${op.department} Chat`
            : op.targetName || op.subject || 'Direct Chat';
        const subMeta =
          op.chatType === 'group'
            ? `${scopeTag} · ${op.department || 'Office Desk'}`
            : [scopeTag, op.targetRoleOrCategory, op.department !== 'Inter-Organization' ? op.department : '']
                .filter(Boolean)
                .join(' · ');

        list.push({
          key,
          channel: 'operation',
          entityId: op.id,
          refNumber: op.chatNumber,
          secondaryRef: subMeta,
          title:
            op.chatType === 'group'
              ? op.subject || op.department
              : `${displayName}${op.targetRoleOrCategory ? ` (${op.targetRoleOrCategory})` : ''}`,
          partyName: displayName,
          statusLabel: op.status || 'Active',
          messages,
          lastSender: last ? last.sender : op.createdByName || '',
          lastPreview: last
            ? last.text
            : op.chatType === 'group'
              ? `${scopeTag} channel in ${op.department} — post your update below.`
              : `${scopeTag} chat with ${displayName} — send your first message.`,
          lastTimeLabel: last
            ? formatIstCompactTime(last.sentAtMs || last.time, last.time)
            : formatIstCompactTime(op.updatedAt || op.createdAt),
          sortTs,
          mentionsMe,
          lastFromMe: last ? checkIsMe(last.sender, last.senderUsername) : true,
          orgScope: interOrg ? 'inter_org' : 'inter_office',
        });
      }
    }

    list.sort((a, b) => b.sortTs - a.sortTs);
    return list;
  }, [
    orders,
    tickets,
    packingSlips,
    canUseOperationChat,
    mergedOperationChats,
    pinnedThreadKeys,
    pendingLocalMessages,
    liveIncomingMessages,
    myHandles,
    myDisplayNameLower,
  ]);

  // Prune optimistic & live-bridged messages once the authoritative server copy arrives
  useEffect(() => {
    const pruneRecordMap = (
      prev: Record<string, UnifiedMessage[]>
    ): Record<string, UnifiedMessage[]> => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      let changed = false;
      const next: Record<string, UnifiedMessage[]> = {};
      for (const key of keys) {
        const list = prev[key];
        if (!list || list.length === 0) continue;
        const [ch, entityId] = key.split(':');
        let serverTexts: string[] = [];
        if (ch === 'order') {
          const ord = orderById.get(entityId);
          serverTexts = (ord?.messages || []).slice(-8).map((m) => (m.text || '').trim());
        } else if (ch === 'ticket') {
          const tkt = ticketById.get(entityId);
          serverTexts = (tkt?.replies || []).slice(-8).map((r) => (r.text || '').trim());
        } else if (ch === 'packing') {
          const slp = slipById.get(entityId);
          serverTexts = (slp?.stakeholderMessages || [])
            .slice(-8)
            .map((m) => (m.text || '').trim());
        } else if (ch === 'operation') {
          const op = opChatById.get(entityId);
          serverTexts = (op?.messages || [])
            .slice(-8)
            .map((m) => (m.text || '').trim());
        }
        const remaining = list.filter(
          (pm) => !serverTexts.includes(pm.text.trim())
        );
        if (remaining.length !== list.length) changed = true;
        if (remaining.length > 0) next[key] = remaining;
      }
      return changed ? next : prev;
    };

    setPendingLocalMessages(pruneRecordMap);
    setLiveIncomingMessages(pruneRecordMap);
  }, [orderById, ticketById, slipById, opChatById]);

  // Compute unread count per thread
  const unreadByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const thread of allThreads) {
      const msgCount = thread.messages.length;
      if (msgCount === 0) {
        map[thread.key] = 0;
        continue;
      }
      const seen = seenCounts[thread.key];
      if (seen === undefined) {
        // First time seeing this thread: mark unread if the latest message came from someone else
        map[thread.key] = thread.lastFromMe ? 0 : 1;
      } else {
        const diff = Math.max(0, msgCount - seen);
        map[thread.key] = thread.lastFromMe && diff <= 1 ? 0 : diff;
      }
    }
    return map;
  }, [allThreads, seenCounts]);

  const totalUnreadThreads = useMemo(
    () => Object.values(unreadByKey).filter((c) => c > 0).length,
    [unreadByKey]
  );

  const unreadMentionsCount = useMemo(
    () =>
      allThreads.filter((t) => t.mentionsMe && (unreadByKey[t.key] || 0) > 0).length,
    [allThreads, unreadByKey]
  );

  const channelCounts = useMemo(() => {
    let operation = 0;
    let order = 0;
    let ticket = 0;
    let packing = 0;
    let mentions = 0;
    for (const t of allThreads) {
      if (t.channel === 'operation') operation += 1;
      else if (t.channel === 'order') order += 1;
      else if (t.channel === 'ticket') ticket += 1;
      else if (t.channel === 'packing') packing += 1;
      if (t.mentionsMe) mentions += 1;
    }
    return {
      all: allThreads.length,
      mentions,
      operation,
      order,
      ticket,
      packing,
    };
  }, [allThreads]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allThreads.filter((t) => {
      if (channelFilter === 'mentions' && !t.mentionsMe) return false;
      if (
        channelFilter !== 'all' &&
        channelFilter !== 'mentions' &&
        t.channel !== channelFilter
      ) {
        return false;
      }
      if (unreadOnly && !(unreadByKey[t.key] > 0)) return false;
      if (!q) return true;
      return (
        t.refNumber.toLowerCase().includes(q) ||
        (t.secondaryRef || '').toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.partyName.toLowerCase().includes(q) ||
        t.lastSender.toLowerCase().includes(q) ||
        t.lastPreview.toLowerCase().includes(q) ||
        t.messages.some(
          (m) =>
            m.text.toLowerCase().includes(q) ||
            m.sender.toLowerCase().includes(q) ||
            m.mentions.some((h) => h.includes(q.replace(/^@/, '')))
        )
      );
    });
  }, [allThreads, channelFilter, unreadOnly, unreadByKey, searchQuery]);

  const activeThread = useMemo(
    () => allThreads.find((t) => t.key === selectedThreadKey) || null,
    [allThreads, selectedThreadKey]
  );

  // Online presence lookup sets (derived strictly from live WebSocket presence)
  const otherOnlineUsers = useMemo(
    () => onlineUsers.filter((u) => u.uid !== profile.uid),
    [onlineUsers, profile.uid]
  );

  const onlineEmailSet = useMemo(() => {
    const set = new Set<string>();
    for (const u of otherOnlineUsers) {
      if (u.email) set.add(u.email.trim().toLowerCase());
    }
    return set;
  }, [otherOnlineUsers]);

  const onlineNameSet = useMemo(() => {
    const set = new Set<string>();
    for (const u of otherOnlineUsers) {
      if (u.displayName) set.add(u.displayName.trim().toLowerCase());
    }
    return set;
  }, [otherOnlineUsers]);

  const onlineStaffCount = useMemo(
    () => otherOnlineUsers.filter((u) => u.isStaff).length,
    [otherOnlineUsers]
  );

  const isParticipantOnline = (email?: string, name?: string): boolean => {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail && onlineEmailSet.has(cleanEmail)) return true;
    const cleanName = (name || '').trim().toLowerCase();
    if (cleanName && onlineNameSet.has(cleanName)) return true;
    return false;
  };

  // Resolve allowed portal emails for tenant-safe typing indicator routing
  const getThreadAllowedPortalGmails = (
    thread: UnifiedThread | null
  ): string[] | undefined => {
    if (!thread || thread.channel === 'operation') return undefined;
    const emails: string[] = [];
    if (thread.channel === 'order') {
      const ord = orderById.get(thread.entityId);
      if (ord?.portalEnabled && ord.partyPortalGmail) {
        emails.push(ord.partyPortalGmail.trim().toLowerCase());
      }
      if (ord?.agentPortalEnabled && ord.agentPortalGmail) {
        emails.push(ord.agentPortalGmail.trim().toLowerCase());
      }
    } else if (thread.channel === 'ticket') {
      const tkt = ticketById.get(thread.entityId);
      if (tkt?.portalEnabled && tkt.partyPortalGmail) {
        emails.push(tkt.partyPortalGmail.trim().toLowerCase());
      }
      if (tkt?.agentPortalEnabled && tkt.agentPortalGmail) {
        emails.push(tkt.agentPortalGmail.trim().toLowerCase());
      }
    } else if (thread.channel === 'packing') {
      const slp = slipById.get(thread.entityId);
      if (slp?.portalEnabled && slp.partyPortalGmail) {
        emails.push(slp.partyPortalGmail.trim().toLowerCase());
      }
      if (slp?.agentPortalEnabled && slp.agentPortalGmail) {
        emails.push(slp.agentPortalGmail.trim().toLowerCase());
      }
    }
    return emails.length > 0 ? Array.from(new Set(emails)) : undefined;
  };

  const stopActiveTyping = () => {
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (activeTypingTargetRef.current && onSendTyping) {
      const prevTarget = activeTypingTargetRef.current;
      activeTypingTargetRef.current = null;
      onSendTyping(prevTarget.threadKey, false, prevTarget.allowedPortalGmails);
    }
    lastTypingSentMsRef.current = 0;
  };

  const handleReplyTextChange = (nextText: string) => {
    setReplyText(nextText);
    if (!activeThread || !onSendTyping) return;
    const allowedGmails = getThreadAllowedPortalGmails(activeThread);
    if (!nextText.trim()) {
      stopActiveTyping();
      return;
    }
    const now = Date.now();
    activeTypingTargetRef.current = {
      threadKey: activeThread.key,
      allowedPortalGmails: allowedGmails,
    };
    if (now - lastTypingSentMsRef.current > 2000) {
      lastTypingSentMsRef.current = now;
      onSendTyping(activeThread.key, true, allowedGmails);
    }
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
    }
    typingStopTimerRef.current = window.setTimeout(() => {
      stopActiveTyping();
    }, 3000);
  };

  // Clear typing signal when switching threads, closing hub, or unmounting
  useEffect(() => {
    return () => {
      stopActiveTyping();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThread?.key, open]);

  // Mark active thread as read locally + persist durable read receipt to PostgreSQL
  useEffect(() => {
    if (!open || !activeThread) return;
    const count = activeThread.messages.length;
    if ((seenCounts[activeThread.key] ?? -1) < count) {
      persistSeenCounts({ ...seenCounts, [activeThread.key]: count });
    }
    if (!onMarkThreadRead || count === 0) return;
    const prevMarked = lastMarkedReadRef.current.get(activeThread.key) ?? -1;
    if (prevMarked >= count) return;
    const timer = window.setTimeout(() => {
      lastMarkedReadRef.current.set(activeThread.key, count);
      void onMarkThreadRead(activeThread.channel, activeThread.entityId).catch(
        () => {
          // Reset marker so next render/message can retry
          lastMarkedReadRef.current.delete(activeThread.key);
        }
      );
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeThread?.key, activeThread?.messages.length]);

  // Sync default packing slip stakeholder tags when selecting a packing slip thread
  useEffect(() => {
    if (activeThread?.channel === 'packing') {
      setReplyStakeholders(
        activeThread.defaultStakeholders && activeThread.defaultStakeholders.length > 0
          ? activeThread.defaultStakeholders
          : ['Party', 'Supervisor', 'Manager']
      );
    }
    setSendError(null);
  }, [activeThread?.key]);

  // Scroll conversation to bottom when selecting a thread or receiving a new message
  useEffect(() => {
    if (!open || !activeThread) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    open,
    activeThread?.key,
    activeThread?.messages.length,
    (activeThread && typingByThread[activeThread.key]?.length) || 0,
  ]);

  // Escape key closes the floating hub
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  function handleMarkAllRead() {
    const next: Record<string, number> = { ...seenCounts };
    for (const t of allThreads) {
      next[t.key] = t.messages.length;
    }
    persistSeenCounts(next);
  }

  function handleSelectThread(key: string) {
    setComposeMode(false);
    setSelectedThreadKey(key);
    setReplyText('');
    setSendError(null);
  }

  function handleStartThreadForRecord(channel: 'order' | 'packing', id: string) {
    const key = `${channel}:${id}`;
    setPinnedThreadKeys((prev) => (prev.includes(key) ? prev : [key, ...prev]));
    setComposeMode(false);
    setComposeSearch('');
    setChannelFilter('all');
    setUnreadOnly(false);
    setSelectedThreadKey(key);
    setReplyText('');
    setSendError(null);
  }

  function canReplyToActiveThread(thread: UnifiedThread | null): boolean {
    if (!thread) return false;
    if (thread.channel === 'operation') {
      return Boolean(canUseOperationChat && onSendOperationChatMessage);
    }
    if (thread.channel === 'order') return canReplyOrders;
    if (thread.channel === 'ticket') return canReplyTickets;
    if (thread.channel === 'packing') return canReplyPackingSlips;
    return false;
  }

  async function handleStartDirectOperationChat(
    participant: OperationChatParticipant,
    initialMessage?: string
  ) {
    if (!onCreateOperationChat || creatingOpChat) return;
    setCreatingOpChat(true);
    setOpComposeError(null);
    setQuickAtError(null);
    try {
      const mentionedHandles = initialMessage ? extractMentions(initialMessage) : [];
      const extraEmails: string[] = [];
      const extraNames: string[] = [];
      if (mentionedHandles.length > 0) {
        const byHandle = new Map<string, OperationChatParticipant>();
        operationDirectory.forEach((p) => {
          const h = normalizeUsername(p.username);
          if (h) byHandle.set(h, p);
        });
        mentionedHandles.forEach((handle) => {
          const hit = byHandle.get(handle);
          if (hit) {
            if (hit.email) extraEmails.push(hit.email);
            if (hit.name) extraNames.push(hit.name);
          }
        });
      }

      const isOfficeDesk = participant.source === 'office';
      const isExternalOrg =
        participant.scope === 'inter_org' ||
        participant.source === 'party' ||
        participant.source === 'vendor' ||
        participant.source === 'agent';

      const created = await onCreateOperationChat({
        chatType: isOfficeDesk ? 'group' : 'direct',
        subject: participant.name,
        department: isExternalOrg
          ? 'Inter-Organization'
          : participant.department || 'Head Office',
        targetMasterId: participant.masterId || '',
        targetName: participant.name,
        targetEmail: participant.email || '',
        targetRoleOrCategory: isOfficeDesk
          ? isExternalOrg
            ? `Inter-Org · ${participant.department || 'Office Desk'}`
            : 'Office Desk'
          : participant.category || 'Employee',
        ...(extraEmails.length > 0 ? { participantEmails: extraEmails } : {}),
        ...(extraNames.length > 0 ? { participantNames: extraNames } : {}),
        ...(initialMessage && initialMessage.trim()
          ? { initialMessage: initialMessage.trim() }
          : {}),
      });
      setLocalCreatedOpThreads((prev) => ({ ...prev, [created.id]: created }));
      const key = `operation:${created.id}`;
      setPinnedThreadKeys((prev) => (prev.includes(key) ? prev : [key, ...prev]));
      setComposeMode(false);
      setComposeSearch('');
      setQuickAtInput('');
      setQuickAtOpen(false);
      setUnreadOnly(false);
      setSelectedThreadKey(key);
      setReplyText('');
      setSendError(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to start chat right now.';
      setOpComposeError(msg);
      setQuickAtError(msg);
    } finally {
      setCreatingOpChat(false);
    }
  }

  async function handleMentionClickFromMessage(mention: MentionParticipant) {
    if (!canUseOperationChat || !onCreateOperationChat) return;
    const handle = normalizeUsername(mention.username);
    const existing = operationDirectory.find(
      (p) =>
        normalizeUsername(p.username) === handle ||
        (mention.email && p.email && p.email.toLowerCase() === mention.email.toLowerCase())
    );
    if (existing) {
      await handleStartDirectOperationChat(existing);
      return;
    }
    const inferredSource: OperationChatParticipant['source'] =
      mention.category === 'Office / Dept'
        ? 'office'
        : mention.category === 'Party / Client'
          ? 'party'
          : mention.category === 'Vendor'
            ? 'vendor'
            : mention.category === 'Agent'
              ? 'agent'
              : mention.category === 'Workforce'
                ? 'employee'
                : 'user';
    await handleStartDirectOperationChat({
      id: mention.id,
      name: mention.displayName,
      email: mention.email || '',
      username: mention.username,
      category: mention.category,
      department:
        mention.department ||
        (mention.scope === 'inter_org' ? 'Inter-Organization' : 'Head Office'),
      phone: '',
      portalEnabled: Boolean(mention.email),
      source: inferredSource,
      scope: mention.scope,
      masterId: mention.masterId,
    });
  }

  async function handleStartGroupOperationChat(e: React.FormEvent) {
    e.preventDefault();
    if (!onCreateOperationChat || creatingOpChat) return;
    const subject = opGroupSubject.trim();
    if (!subject) {
      setOpComposeError('Enter a topic or subject for the operation chat.');
      return;
    }
    setCreatingOpChat(true);
    setOpComposeError(null);
    try {
      const created = await onCreateOperationChat({
        chatType: 'group',
        subject,
        department: opGroupDepartment || 'General Operations',
        initialMessage: opGroupFirstMessage.trim() || undefined,
      });
      setLocalCreatedOpThreads((prev) => ({ ...prev, [created.id]: created }));
      const key = `operation:${created.id}`;
      setPinnedThreadKeys((prev) => (prev.includes(key) ? prev : [key, ...prev]));
      setOpGroupSubject('');
      setOpGroupFirstMessage('');
      setComposeMode(false);
      setComposeSearch('');
      setUnreadOnly(false);
      setSelectedThreadKey(key);
      setReplyText('');
      setSendError(null);
    } catch (err) {
      setOpComposeError(
        err instanceof Error ? err.message : 'Unable to create operation chat.'
      );
    } finally {
      setCreatingOpChat(false);
    }
  }

  async function handleToggleActiveOpStatus(thread: UnifiedThread) {
    if (
      thread.channel !== 'operation' ||
      !onToggleOperationChatStatus ||
      togglingOpStatus
    ) {
      return;
    }
    const op = opChatById.get(thread.entityId);
    if (!op) return;
    const nextStatus: OperationChatStatus =
      op.status === 'Resolved' ? 'Active' : 'Resolved';
    setTogglingOpStatus(true);
    setSendError(null);
    try {
      await onToggleOperationChatStatus(op, nextStatus);
    } catch (err) {
      setSendError(
        err instanceof Error ? err.message : 'Unable to update chat status.'
      );
    } finally {
      setTogglingOpStatus(false);
    }
  }

  async function handleSendReply() {
    if (!activeThread || sending) return;
    const trimmed = replyText.trim();
    if (!trimmed) return;

    const threadKey = activeThread.key;
    const now = new Date();
    const optimisticId = `pending:${threadKey}:${now.getTime()}`;
    const optimisticMsg: UnifiedMessage = {
      id: optimisticId,
      sender: profile.displayName || 'You',
      senderUsername:
        normalizeUsername(profile.username) ||
        suggestUsername(profile.displayName, profile.email),
      role: profile.role,
      text: trimmed,
      time: formatTimestampLabel(now),
      sentAtMs: now.getTime(),
      mentions: extractMentions(trimmed),
      taggedStakeholders:
        activeThread.channel === 'packing' ? [...replyStakeholders] : undefined,
      pending: true,
    };

    stopActiveTyping();
    setSending(true);
    setSendError(null);
    setReplyText('');
    setPendingLocalMessages((prev) => ({
      ...prev,
      [threadKey]: [...(prev[threadKey] || []), optimisticMsg],
    }));

    try {
      if (activeThread.channel === 'operation') {
        const op = opChatById.get(activeThread.entityId);
        if (!op || !onSendOperationChatMessage) {
          throw new Error('Operation chat is no longer available.');
        }
        await onSendOperationChatMessage(op, trimmed);
      } else if (activeThread.channel === 'order') {
        const order = orderById.get(activeThread.entityId);
        if (!order) throw new Error('Order no longer available.');
        await onSendOrderMessage(order, trimmed);
      } else if (activeThread.channel === 'ticket') {
        const ticket = ticketById.get(activeThread.entityId);
        if (!ticket) throw new Error('Ticket no longer available.');
        await onSendTicketReply(ticket, trimmed);
      } else if (activeThread.channel === 'packing') {
        const slip = slipById.get(activeThread.entityId);
        if (!slip) throw new Error('Packing slip no longer available.');
        await onSendPackingSlipMessage(slip, trimmed, replyStakeholders);
      }
      persistSeenCounts({
        ...seenCounts,
        [threadKey]: activeThread.messages.length + 1,
      });
    } catch (err) {
      setPendingLocalMessages((prev) => {
        const remaining = (prev[threadKey] || []).filter(
          (m) => m.id !== optimisticId
        );
        const next = { ...prev };
        if (remaining.length > 0) next[threadKey] = remaining;
        else delete next[threadKey];
        return next;
      });
      setReplyText(trimmed);
      setSendError(
        err instanceof Error ? err.message : 'Unable to send message right now.'
      );
    } finally {
      setSending(false);
    }
  }

  function handleJumpToSource(thread: UnifiedThread) {
    if (thread.channel === 'order') {
      onOpenOrder(thread.entityId);
    } else if (thread.channel === 'ticket') {
      onOpenTicket(thread.entityId);
    } else if (thread.channel === 'packing') {
      onOpenPackingSlip(thread.entityId);
    }
    onOpenChange(false);
  }

  // Filtered records for the "New Message" quick picker (Inter-Office + Inter-Organization)
  const composeOperationParticipants = useMemo(() => {
    const q = composeSearch.trim().replace(/^@+/, '').toLowerCase();
    return operationDirectory
      .filter((p) => {
        const isInterOrg =
          p.scope === 'inter_org' ||
          p.source === 'party' ||
          p.source === 'vendor' ||
          p.source === 'agent';
        if (opDirectoryFilter === 'inter_office' && isInterOrg) return false;
        if (opDirectoryFilter === 'inter_org' && !isInterOrg) return false;
        if (opDirectoryFilter === 'office' && p.source !== 'office') return false;
        if (opDirectoryFilter === 'party' && p.source !== 'party') return false;
        if (opDirectoryFilter === 'vendor' && p.source !== 'vendor') return false;
        if (opDirectoryFilter === 'agent' && p.source !== 'agent') return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.department.toLowerCase().includes(q) ||
          (p.organizationName || '').toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q)
        );
      })
      .slice(0, 50);
  }, [operationDirectory, opDirectoryFilter, composeSearch]);

  // Quick "@" chat launcher suggestions (supports typing "@handle" or "@handle message")
  const quickAtParsed = useMemo(() => {
    const trimmed = quickAtInput.trim();
    if (!trimmed) return { handleQuery: '', messageText: '' };
    const atMatch = trimmed.match(/^@([a-zA-Z0-9._-]*)(?:\s+(.*))?$/);
    if (atMatch) {
      return {
        handleQuery: (atMatch[1] || '').toLowerCase(),
        messageText: (atMatch[2] || '').trim(),
      };
    }
    return {
      handleQuery: trimmed.toLowerCase(),
      messageText: '',
    };
  }, [quickAtInput]);

  const quickAtMatches = useMemo(() => {
    if (!quickAtOpen) return [];
    const q = quickAtParsed.handleQuery;
    if (!q) return operationDirectory.slice(0, 10);
    return operationDirectory
      .filter((p) => {
        const hay = `${p.username} ${p.name} ${p.category} ${p.department} ${p.organizationName || ''} ${p.email}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 10);
  }, [quickAtOpen, quickAtParsed.handleQuery, operationDirectory]);

  async function handleQuickAtSubmit(chosen?: OperationChatParticipant) {
    if (creatingOpChat || !onCreateOperationChat) return;
    const raw = quickAtInput.trim();
    if (!raw && !chosen) return;

    let target = chosen;
    let initialMsg: string | undefined;

    if (!target) {
      const mentions = extractMentions(raw);
      if (mentions.length > 0) {
        const firstHandle = mentions[0];
        target =
          operationDirectory.find(
            (p) => normalizeUsername(p.username) === firstHandle
          ) || quickAtMatches[quickAtActiveIdx] || quickAtMatches[0];
        // If user typed a message after "@handle", send the full text immediately
        const stripped = raw.replace(/^@[a-zA-Z0-9._-]+\s*/, '').trim();
        if (stripped) {
          initialMsg = raw;
        }
      } else {
        target = quickAtMatches[quickAtActiveIdx] || quickAtMatches[0];
      }
    } else if (quickAtParsed.messageText) {
      initialMsg = `@${target.username} ${quickAtParsed.messageText}`;
    }

    if (!target) {
      setQuickAtError('Pick an @office, team member, party, vendor, or agent from the list.');
      return;
    }

    await handleStartDirectOperationChat(target, initialMsg);
  }

  const composeOrders = useMemo(() => {
    const q = composeSearch.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (!q) return true;
        return (
          o.globalOrderNumber.toLowerCase().includes(q) ||
          o.partyOrderNumber.toLowerCase().includes(q) ||
          o.partyName.toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [orders, composeSearch]);

  const composeSlips = useMemo(() => {
    const q = composeSearch.trim().toLowerCase();
    return packingSlips
      .filter((s) => {
        if (!q) return true;
        return (
          s.serialNumber.toLowerCase().includes(q) ||
          s.partyName.toLowerCase().includes(q) ||
          (s.orderNumber || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [packingSlips, composeSearch]);

  const showSplitPane = expanded;
  const showListPane = showSplitPane || (!activeThread && !composeMode);
  const showDetailPane = showSplitPane || Boolean(activeThread) || composeMode;

  return (
    <>
      {/* Instant Incoming Firestore Snapshot Notifications */}
      {!open && incomingAlerts.length > 0 && (
        <div
          aria-live="polite"
          className={`print:hidden fixed right-5 z-50 flex flex-col gap-2 w-[332px] max-w-[calc(100vw-2.5rem)] ${
            profile.role === 'client' ? 'bottom-[124px]' : 'bottom-[72px]'
          }`}
        >
          {incomingAlerts.map((evt) => {
            const mentionsMe = evt.mentions.some((m) =>
              myHandles.has(normalizeUsername(m))
            );
            return (
              <div
                key={evt.id}
                role="status"
                className="bg-white border border-[#D8E0EE] rounded-xl shadow-[0_18px_40px_-12px_rgba(20,32,74,0.28)] overflow-hidden"
              >
                <div className="flex items-start gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleOpenAlertThread(evt)}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span
                          className={`shrink-0 ${getChannelIconColorClass(evt.channel)}`}
                        >
                          {getChannelIcon(evt.channel, 'w-3.5 h-3.5')}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#14204A] truncate">
                          {evt.refNumber}
                        </span>
                        <span className="text-[11px] text-[#5C6B8A] truncate">
                          · {getChannelLabel(evt.channel)}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-[#5C6B8A] whitespace-nowrap shrink-0">
                        {formatIstCompactTime(evt.createdAtMs, evt.timeLabel)}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center gap-1.5 text-xs">
                      <span className="font-semibold text-[#14204A] truncate">
                        {evt.senderName}
                      </span>
                      {evt.partyName && (
                        <span className="text-[11px] text-[#5C6B8A] truncate">
                          · {evt.partyName}
                        </span>
                      )}
                      {mentionsMe && (
                        <span className="font-mono text-[10px] font-bold text-[#A51931] shrink-0">
                          @you
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-[11px] text-[#2D3B63] line-clamp-2 leading-snug">
                      {evt.preview}
                    </p>
                    <span className="mt-1.5 inline-block text-[10px] font-medium text-[#A51931] group-hover:text-[#14204A] transition-colors">
                      Open conversation →
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => dismissIncomingAlert(evt.id)}
                    aria-label="Dismiss message notification"
                    className="w-6 h-6 inline-flex items-center justify-center rounded-md text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Bottom-Right Inbox Launcher */}
      {!open && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label={
            totalUnreadThreads > 0
              ? `Open Message Hub (${totalUnreadThreads} unread)`
              : 'Open Message Hub'
          }
          className="print:hidden fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 h-11 px-4 rounded-xl bg-[#1B2A5E] text-white border border-[#243673] shadow-[0_12px_32px_-8px_rgba(20,32,74,0.42)] hover:bg-[#14204A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E] focus-visible:ring-offset-2 transition-colors cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 text-[#FF8A9D] shrink-0" />
          <span className="text-xs font-medium tracking-[0.01em] whitespace-nowrap">
            Inbox
          </span>
          {totalUnreadThreads > 0 && (
            <span className="font-mono tabular-nums text-[11px] font-semibold bg-[#C8102E] text-white px-1.5 py-0.5 rounded-md leading-none">
              {totalUnreadThreads > 99 ? '99+' : totalUnreadThreads}
            </span>
          )}
          {unreadMentionsCount > 0 && (
            <span
              title={`${unreadMentionsCount} unread @mention${unreadMentionsCount === 1 ? '' : 's'}`}
              className="inline-flex items-center gap-0.5"
            >
              <BlackberryRedAsterisk size={13} pulse />
            </span>
          )}
        </button>
      )}

      {/* Floating Unified Inbox Hub Drawer */}
      {open && (
        <div
          role="dialog"
          aria-label="Unified Message Hub"
          aria-modal="false"
          className={`print:hidden fixed inset-0 sm:inset-auto sm:bottom-5 sm:right-5 z-50 flex flex-col bg-white sm:rounded-xl border border-[#D8E0EE] shadow-[0_24px_60px_-14px_rgba(20,32,74,0.3)] overflow-hidden transition-all duration-150 ${
            expanded
              ? 'sm:w-[min(780px,calc(100vw-2.5rem))] sm:h-[min(660px,calc(100vh-4rem))]'
              : 'sm:w-[430px] sm:h-[min(620px,calc(100vh-5rem))]'
          }`}
        >
          <div className="h-[2.5px] w-full trairanga-bar shrink-0" aria-hidden="true" />
          {/* Royal Siam Indigo Hub Header */}
          <div className="bg-[#1B2A5E] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {!showSplitPane && (activeThread || composeMode) && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveThreadBack();
                  }}
                  aria-label="Back to inbox list"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[#C5D2EC] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <div className="w-7 h-7 rounded-lg bg-[#14204A] border border-white/15 flex items-center justify-center shrink-0">
                <Inbox className="w-3.5 h-3.5 text-[#FF8A9D]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-white truncate">
                  Message Hub
                </h2>
                <p className="text-[11px] text-[#A8B9DC] font-mono tabular-nums truncate">
                  {allThreads.length} {allThreads.length === 1 ? 'thread' : 'threads'}
                  {totalUnreadThreads > 0
                    ? ` · ${totalUnreadThreads} unread`
                    : ' · All caught up'}
                  {otherOnlineUsers.length > 0
                    ? ` · ${otherOnlineUsers.length} online`
                    : ''}{' '}
                  · IST
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleAutoOpenOnIncoming}
                title={
                  autoOpenOnIncoming
                    ? 'Auto-open on new message: On (click to pause)'
                    : 'Auto-open on new message: Off (click to enable)'
                }
                aria-label={
                  autoOpenOnIncoming
                    ? 'Disable auto-open on incoming message'
                    : 'Enable auto-open on incoming message'
                }
                className={`w-7 h-7 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  autoOpenOnIncoming
                    ? 'text-[#FF8A9D] bg-white/10 hover:bg-white/15'
                    : 'text-[#5C6B8A] hover:text-[#F4F6FA] hover:bg-white/10'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={toggleSoundEnabled}
                title={
                  soundEnabled
                    ? 'Notification chime: On (click to mute)'
                    : 'Notification chime: Muted (click to unmute)'
                }
                aria-label={
                  soundEnabled
                    ? 'Mute inbox notification chime'
                    : 'Unmute inbox notification chime'
                }
                className={`w-7 h-7 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  soundEnabled
                    ? 'text-[#C5D2EC] hover:text-[#F4F6FA] hover:bg-white/10'
                    : 'text-[#5C6B8A] hover:text-[#F4F6FA] hover:bg-white/10'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>

              {browserNotifState !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => {
                    void handleToggleBrowserNotifications();
                  }}
                  title={
                    browserNotifState === 'granted'
                      ? 'Browser popup alerts: Enabled'
                      : browserNotifState === 'denied'
                        ? 'Browser popup alerts blocked in browser settings'
                        : 'Enable browser popup alerts'
                  }
                  aria-label={
                    browserNotifState === 'granted'
                      ? 'Browser popup alerts enabled'
                      : 'Enable browser popup alerts'
                  }
                  className={`w-7 h-7 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    browserNotifState === 'granted'
                      ? 'text-[#FF8A9D] hover:bg-white/10'
                      : 'text-[#5C6B8A] hover:text-[#F4F6FA] hover:bg-white/10'
                  }`}
                >
                  {browserNotifState === 'granted' ? (
                    <Bell className="w-3.5 h-3.5" />
                  ) : (
                    <BellOff className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const nextOpenCompose = !composeMode;
                  setComposeMode(nextOpenCompose);
                  if (nextOpenCompose) {
                    setSelectedThreadKey(null);
                    setComposeSearch('');
                    setOpComposeError(null);
                    if (canUseOperationChat) {
                      setComposeChannel(
                        channelFilter === 'packing'
                          ? 'packing'
                          : channelFilter === 'order'
                            ? 'order'
                            : 'operation'
                      );
                    } else {
                      setComposeChannel(
                        channelFilter === 'packing' ? 'packing' : 'order'
                      );
                    }
                  }
                }}
                title="Start a new message"
                aria-label="Start a new message"
                className={`h-7 px-2 inline-flex items-center gap-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  composeMode
                    ? 'bg-[#C8102E] text-white'
                    : 'text-[#E7E5E4] bg-white/10 hover:bg-white/15'
                }`}
              >
                <SquarePen className="w-3.5 h-3.5" />
                <span>New</span>
              </button>

              {totalUnreadThreads > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  title="Mark all threads as read"
                  aria-label="Mark all threads as read"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[#8A96B3] hover:text-[#F4F6FA] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                title={expanded ? 'Compact view' : 'Expand split inbox'}
                aria-label={expanded ? 'Compact view' : 'Expand split inbox'}
                className="hidden sm:inline-flex w-7 h-7 items-center justify-center rounded-lg text-[#8A96B3] hover:text-[#F4F6FA] hover:bg-white/10 transition-colors cursor-pointer"
              >
                {expanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenChange(false)}
                title="Close Message Hub (Esc)"
                aria-label="Close Message Hub"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[#8A96B3] hover:text-[#F4F6FA] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Main Hub Body (Single-pane compact or Dual-pane expanded) */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* LEFT PANE: Thread List */}
            {showListPane && (
              <div
                className={`flex flex-col min-h-0 bg-white ${
                  showSplitPane
                    ? 'w-[310px] border-r border-[#D8E0EE] shrink-0'
                    : 'w-full'
                }`}
              >
                {/* Channel Filter Tabs + Search */}
                <div className="p-2.5 border-b border-[#E8EEF7] bg-[#F8FAFD] space-y-2 shrink-0">
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    {(
                      [
                        { id: 'all' as const, label: 'All', count: channelCounts.all },
                        ...(canUseOperationChat
                          ? [
                              {
                                id: 'operation' as const,
                                label: 'Office & Org',
                                count: channelCounts.operation,
                              },
                            ]
                          : []),
                        {
                          id: 'mentions' as const,
                          label: '@Mentions',
                          count: channelCounts.mentions,
                        },
                        {
                          id: 'order' as const,
                          label: 'Orders',
                          count: channelCounts.order,
                        },
                        {
                          id: 'ticket' as const,
                          label: 'Tickets',
                          count: channelCounts.ticket,
                        },
                        {
                          id: 'packing' as const,
                          label: 'Packing',
                          count: channelCounts.packing,
                        },
                      ]
                    ).map((tab) => {
                      const active = channelFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setChannelFilter(tab.id)}
                          className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1B2A5E] text-[#F4F6FA]'
                              : 'text-[#44537A] hover:bg-[#E8EEF7]/70 hover:text-[#14204A]'
                          }`}
                        >
                          {tab.label}
                          {tab.count > 0 && (
                            <span
                              className={`ml-1 font-mono tabular-nums text-[10px] ${
                                active ? 'text-[#FF8A9D]' : 'text-[#5C6B8A]'
                              }`}
                            >
                              {tab.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search inbox, party, SO#, @tag..."
                        className="arcline-input w-full h-7.5 pl-8 pr-2 py-1 text-xs bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setUnreadOnly((prev) => !prev)}
                      className={`h-7.5 px-2 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        unreadOnly
                          ? 'bg-[#FDF2F4] border-[#C8102E] text-[#A51931]'
                          : 'bg-white border-[#D8E0EE] text-[#44537A] hover:text-[#14204A]'
                      }`}
                    >
                      Unread
                    </button>
                  </div>

                  {/* Instant "@" Inter-Office / Inter-Organization Quick Chat Bar */}
                  {canUseOperationChat && operationDirectory.length > 0 && (
                    <div className="relative">
                      <div className="flex items-center gap-1">
                        <div className="relative flex-1 min-w-0">
                          <AtSign className="w-3.5 h-3.5 text-[#A51931] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={quickAtInput}
                            disabled={creatingOpChat}
                            onFocus={() => {
                              setQuickAtOpen(true);
                              setQuickAtError(null);
                            }}
                            onBlur={() => {
                              window.setTimeout(() => setQuickAtOpen(false), 160);
                            }}
                            onChange={(e) => {
                              setQuickAtInput(e.target.value);
                              setQuickAtOpen(true);
                              setQuickAtActiveIdx(0);
                              setQuickAtError(null);
                            }}
                            onKeyDown={(e) => {
                              if (quickAtOpen && quickAtMatches.length > 0) {
                                if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  setQuickAtActiveIdx((i) => (i + 1) % quickAtMatches.length);
                                  return;
                                }
                                if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  setQuickAtActiveIdx(
                                    (i) => (i - 1 + quickAtMatches.length) % quickAtMatches.length
                                  );
                                  return;
                                }
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setQuickAtOpen(false);
                                  return;
                                }
                              }
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleQuickAtSubmit();
                              }
                            }}
                            placeholder="@office, @party, @vendor or @name + message..."
                            aria-label="Quick @ chat with any office, staff, party, vendor, or agent"
                            className="arcline-input w-full h-7.5 pl-8 pr-2 py-1 text-xs bg-white border-[#D8E0EE] focus:border-[#A51931]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={creatingOpChat}
                          onClick={() => {
                            if (quickAtInput.trim()) {
                              void handleQuickAtSubmit();
                            } else {
                              setQuickAtInput('@');
                              setQuickAtOpen(true);
                              setQuickAtActiveIdx(0);
                            }
                          }}
                          title="Start or send @ Inter-Office / Inter-Org chat"
                          className="h-7.5 px-2.5 rounded-md bg-[#1B2A5E] hover:bg-[#14204A] text-white text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {creatingOpChat ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Send className="w-3 h-3" />
                          )}
                          <span>@Chat</span>
                        </button>
                      </div>

                      {quickAtError && (
                        <div className="mt-1 text-[10px] text-[#A51931]">
                          {quickAtError}
                        </div>
                      )}

                      {quickAtOpen && (
                        <div
                          role="listbox"
                          aria-label="Inter-Office and Inter-Organization @ handles"
                          className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-[#D8E0EE] rounded-lg shadow-[0_16px_38px_-12px_rgba(20,32,74,0.26)] overflow-hidden"
                        >
                          <div className="px-2.5 py-1.5 bg-[#F8FAFD] border-b border-[#E8EEF7] flex items-center justify-between text-[10px] text-[#5C6B8A]">
                            <span>Inter-Office &amp; Inter-Org @Directory</span>
                            <span className="font-mono">Enter to chat</span>
                          </div>
                          {quickAtMatches.length === 0 ? (
                            <div className="px-3 py-2.5 text-[11px] text-[#5C6B8A]">
                              No office, staff, party, vendor, or agent matches “{quickAtInput.trim()}”.
                            </div>
                          ) : (
                            <div className="max-h-56 overflow-y-auto divide-y divide-[#EDF1F8]">
                              {quickAtMatches.map((person, idx) => {
                                const isActive = idx === quickAtActiveIdx;
                                const isInterOrg =
                                  person.scope === 'inter_org' ||
                                  person.source === 'party' ||
                                  person.source === 'vendor' ||
                                  person.source === 'agent';
                                const personOnline = isParticipantOnline(
                                  person.email,
                                  person.name
                                );
                                return (
                                  <button
                                    key={person.id}
                                    type="button"
                                    role="option"
                                    aria-selected={isActive}
                                    onMouseEnter={() => setQuickAtActiveIdx(idx)}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      void handleQuickAtSubmit(person);
                                    }}
                                    className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                      isActive ? 'bg-[#FDF2F4]' : 'bg-white hover:bg-[#F8FAFD]'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="font-mono text-[11px] font-semibold text-[#A51931] shrink-0">
                                          @{person.username}
                                        </span>
                                        <span className="text-xs font-medium text-[#14204A] truncate">
                                          {person.name}
                                        </span>
                                        {personOnline && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] shrink-0" />
                                        )}
                                      </div>
                                      <div className="text-[10px] text-[#5C6B8A] truncate">
                                        <span
                                          className={`font-medium ${
                                            isInterOrg ? 'text-[#1D4ED8]' : 'text-[#1B2A5E]'
                                          }`}
                                        >
                                          {isInterOrg ? 'Inter-Org' : 'Inter-Office'}
                                        </span>
                                        {' · '}
                                        {person.category}
                                        {person.organizationName && isInterOrg
                                          ? ` · ${person.organizationName}`
                                          : person.department && !isInterOrg
                                            ? ` · ${person.department}`
                                            : ''}
                                      </div>
                                    </div>
                                    <ArrowUpRight className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Scrollable Thread List */}
                <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#E8EEF7]">
                  {filteredThreads.length === 0 ? (
                    <div className="px-5 py-10 text-center space-y-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[#EDF1F8] text-[#5C6B8A] flex items-center justify-center mx-auto">
                        <Inbox className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-medium text-[#14204A]">
                        {allThreads.length === 0
                          ? 'No inbox messages yet'
                          : 'No matching conversations'}
                      </p>
                      <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
                        {channelFilter === 'operation'
                          ? 'Start an Operation Chat with any employee, supervisor, manager, or staff user.'
                          : allThreads.length === 0
                            ? 'Operation chats, order messages, CRM ticket replies, and packing slip updates will appear here in one hub.'
                            : 'Try clearing the search query or switching to All channels.'}
                      </p>
                      <div className="pt-1 flex items-center justify-center gap-2">
                        {(searchQuery || unreadOnly || channelFilter !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setUnreadOnly(false);
                              setChannelFilter('all');
                            }}
                            className="btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            Show All
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setComposeMode(true);
                            setSelectedThreadKey(null);
                            setOpComposeError(null);
                            if (canUseOperationChat && channelFilter === 'operation') {
                              setComposeChannel('operation');
                            }
                          }}
                          className="btn-primary px-2.5 py-1 text-[11px]"
                        >
                          <Plus className="w-3 h-3" />
                          {channelFilter === 'operation'
                            ? 'Operation Chat'
                            : 'New Message'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    filteredThreads.map((thread) => {
                      const unread = unreadByKey[thread.key] || 0;
                      const isSelected = activeThread?.key === thread.key;
                      const threadTypers = typingByThread[thread.key] || [];
                      return (
                        <button
                          key={thread.key}
                          type="button"
                          onClick={() => handleSelectThread(thread.key)}
                          className={`w-full px-3 py-2.5 text-left transition-colors cursor-pointer block ${
                            isSelected
                              ? 'bg-[#FDF2F4]'
                              : unread > 0
                                ? 'bg-[#FFFDF9] hover:bg-[#F8F6F0]'
                                : 'bg-white hover:bg-[#F4F6FA]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span
                                className={`shrink-0 ${getChannelIconColorClass(thread.channel)}`}
                              >
                                {getChannelIcon(thread.channel, 'w-3.5 h-3.5')}
                              </span>
                              <span className="font-mono text-[11px] font-semibold text-[#14204A] truncate">
                                {thread.refNumber}
                              </span>
                              <span className="text-[11px] text-[#5C6B8A] truncate">
                                · {getChannelLabel(thread.channel)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {thread.mentionsMe && (
                                <span
                                  title="You were @mentioned"
                                  className="font-mono text-[11px] font-bold text-[#A51931]"
                                >
                                  @
                                </span>
                              )}
                              {unread > 0 && (
                                <span className="font-mono tabular-nums text-[10px] font-semibold bg-[#C8102E] text-white px-1.5 py-[1px] rounded-md leading-tight">
                                  {unread}
                                </span>
                              )}
                              {thread.lastTimeLabel && (
                                <span className="font-mono text-[10px] text-[#5C6B8A] whitespace-nowrap">
                                  {thread.lastTimeLabel}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-0.5 flex items-baseline justify-between gap-2">
                            <div
                              className={`text-xs truncate ${
                                unread > 0
                                  ? 'font-semibold text-[#14204A]'
                                  : 'font-medium text-[#243673]'
                              }`}
                            >
                              {thread.channel === 'ticket'
                                ? `${thread.partyName} — ${thread.title}`
                                : thread.partyName}
                            </div>
                            <span className="text-[10px] text-[#5C6B8A] whitespace-nowrap shrink-0">
                              {thread.statusLabel}
                            </span>
                          </div>

                          {threadTypers.length > 0 ? (
                            <p className="mt-0.5 text-[11px] italic text-[#A51931] line-clamp-1">
                              {threadTypers.length === 1
                                ? `${threadTypers[0].displayName} is typing…`
                                : `${threadTypers
                                    .slice(0, 2)
                                    .map((t) => t.displayName)
                                    .join(', ')} are typing…`}
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[11px] text-[#44537A] line-clamp-1">
                              {thread.lastSender ? (
                                <span className="font-medium text-[#2D3B63]">
                                  {thread.lastSender}:{' '}
                                </span>
                              ) : null}
                              {thread.lastPreview}
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* RIGHT PANE: New Message Picker OR Active Conversation Thread */}
            {showDetailPane && (
              <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#F8FAFD]">
                {composeMode ? (
                  /* New Message / Thread Picker */
                  <div className="flex-1 min-h-0 flex flex-col bg-white">
                    <div className="px-3.5 py-2.5 border-b border-[#E8EEF7] space-y-2 shrink-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#14204A]">
                          Start a Conversation
                        </span>
                        {canCreateTicket && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenChange(false);
                              onOpenNewTicket();
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A51931] hover:text-[#14204A] cursor-pointer"
                          >
                            <Ticket className="w-3.5 h-3.5" />
                            New CRM Ticket
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 p-0.5 bg-[#EDF1F8] rounded-lg">
                        {canUseOperationChat && (
                          <button
                            type="button"
                            onClick={() => {
                              setComposeChannel('operation');
                              setOpComposeError(null);
                            }}
                            className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                              composeChannel === 'operation'
                                ? 'bg-white text-[#14204A] shadow-xs'
                                : 'text-[#44537A] hover:text-[#14204A]'
                            }`}
                          >
                            Office &amp; Org ({operationDirectory.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setComposeChannel('order')}
                          className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                            composeChannel === 'order'
                              ? 'bg-white text-[#14204A] shadow-xs'
                              : 'text-[#44537A] hover:text-[#14204A]'
                          }`}
                        >
                          Orders ({orders.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setComposeChannel('packing')}
                          className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                            composeChannel === 'packing'
                              ? 'bg-white text-[#14204A] shadow-xs'
                              : 'text-[#44537A] hover:text-[#14204A]'
                          }`}
                        >
                          Packing ({packingSlips.length})
                        </button>
                      </div>

                      {composeChannel === 'operation' && canUseOperationChat ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpComposeType('direct');
                                  setOpComposeError(null);
                                }}
                                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                  opComposeType === 'direct'
                                    ? 'bg-[#1B2A5E] text-white'
                                    : 'bg-[#EDF1F8] text-[#44537A] hover:text-[#14204A]'
                                }`}
                              >
                                Direct (@Handle)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpComposeType('group');
                                  setOpComposeError(null);
                                }}
                                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                  opComposeType === 'group'
                                    ? 'bg-[#1B2A5E] text-white'
                                    : 'bg-[#EDF1F8] text-[#44537A] hover:text-[#14204A]'
                                }`}
                              >
                                Group / Topic
                              </button>
                            </div>
                          </div>

                          {opComposeType === 'direct' && (
                            <>
                              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                                {(
                                  [
                                    { id: 'all', label: 'All' },
                                    { id: 'inter_office', label: 'Inter-Office' },
                                    { id: 'inter_org', label: 'Inter-Org' },
                                    { id: 'office', label: 'Offices' },
                                    { id: 'party', label: 'Parties' },
                                    { id: 'vendor', label: 'Vendors' },
                                    { id: 'agent', label: 'Agents' },
                                  ] as const
                                ).map((chip) => (
                                  <button
                                    key={chip.id}
                                    type="button"
                                    onClick={() => setOpDirectoryFilter(chip.id)}
                                    className={`px-2 py-0.5 rounded border text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                      opDirectoryFilter === chip.id
                                        ? 'bg-[#EDF1F8] border-[#1B2A5E] text-[#14204A]'
                                        : 'bg-white border-[#D8E0EE] text-[#44537A] hover:text-[#14204A]'
                                    }`}
                                  >
                                    {chip.label}
                                  </button>
                                ))}
                              </div>
                              <div className="relative">
                                <AtSign className="w-3.5 h-3.5 text-[#A51931] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={composeSearch}
                                  onChange={(e) => setComposeSearch(e.target.value)}
                                  placeholder="Search @office, staff, party, vendor, or agent..."
                                  className="arcline-input w-full h-8 pl-8 pr-2.5 py-1 text-xs bg-white"
                                />
                              </div>
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={composeSearch}
                            onChange={(e) => setComposeSearch(e.target.value)}
                            placeholder={
                              composeChannel === 'order'
                                ? 'Pick an order by SO# or party...'
                                : 'Pick a packing slip by PS# or party...'
                            }
                            className="arcline-input w-full h-8 pl-8 pr-2.5 py-1 text-xs bg-white"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#E8EEF7]">
                      {composeChannel === 'operation' && canUseOperationChat ? (
                        opComposeType === 'group' ? (
                          <form
                            onSubmit={(e) => {
                              void handleStartGroupOperationChat(e);
                            }}
                            className="p-3.5 space-y-3"
                          >
                            {opComposeError && (
                              <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1.5">
                                {opComposeError}
                              </div>
                            )}
                            <div>
                              <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                                Operation Topic / Subject
                              </label>
                              <input
                                type="text"
                                value={opGroupSubject}
                                onChange={(e) => setOpGroupSubject(e.target.value)}
                                placeholder="e.g. Loom 14 beam change, Evening dispatch check"
                                maxLength={120}
                                className="arcline-input w-full h-8 px-2.5 text-xs bg-white"
                                required
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                                Department / Floor
                              </label>
                              <select
                                value={opGroupDepartment}
                                onChange={(e) => setOpGroupDepartment(e.target.value)}
                                className="arcline-input w-full h-8 px-2 text-xs bg-white"
                              >
                                {OPERATION_CHAT_DEPARTMENTS.map((dept) => (
                                  <option key={dept} value={dept}>
                                    {dept}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                                First Message (optional · use @ to tag employees/users)
                              </label>
                              <MentionInput
                                value={opGroupFirstMessage}
                                onChange={setOpGroupFirstMessage}
                                participants={mentionParticipants}
                                multiline
                                rows={3}
                                disabled={creatingOpChat}
                                popupPlacement="top"
                                placeholder="Write an instruction or @mention a supervisor/employee..."
                                ariaLabel="First operation chat message"
                                className="arcline-input text-xs py-1.5 px-2.5 resize-none bg-white"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={creatingOpChat || !opGroupSubject.trim()}
                              className="btn-primary w-full h-8 text-xs justify-center disabled:opacity-50"
                            >
                              {creatingOpChat ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Users className="w-3.5 h-3.5" />
                              )}
                              <span>Start Operation Chat</span>
                            </button>
                          </form>
                        ) : (
                          <>
                            {opComposeError && (
                              <div className="m-2.5 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1.5">
                                {opComposeError}
                              </div>
                            )}
                            {composeOperationParticipants.length === 0 ? (
                              <div className="p-6 text-center text-xs text-[#5C6B8A]">
                                No matching users or employees found.
                              </div>
                            ) : (
                              composeOperationParticipants.map((person) => {
                                const personOnline = isParticipantOnline(
                                  person.email,
                                  person.name
                                );
                                return (
                                  <button
                                    key={person.id}
                                    type="button"
                                    disabled={creatingOpChat}
                                    onClick={() => {
                                      void handleStartDirectOperationChat(person);
                                    }}
                                    className="w-full px-3.5 py-2.5 text-left hover:bg-[#FAF7F2] transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 text-xs font-medium text-[#14204A] truncate">
                                        <span className="truncate">{person.name}</span>
                                        {person.username && (
                                          <span className="font-mono text-[10px] text-[#A51931] shrink-0">
                                            @{person.username}
                                          </span>
                                        )}
                                        {personOnline && (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#15803D] shrink-0">
                                            <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                                            Online
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-[#5C6B8A] truncate">
                                        <span
                                          className={`font-medium ${
                                            person.scope === 'inter_org' ||
                                            person.source === 'party' ||
                                            person.source === 'vendor' ||
                                            person.source === 'agent'
                                              ? 'text-[#1D4ED8]'
                                              : 'text-[#1B2A5E]'
                                          }`}
                                        >
                                          {person.scope === 'inter_org' ||
                                          person.source === 'party' ||
                                          person.source === 'vendor' ||
                                          person.source === 'agent'
                                            ? 'Inter-Org'
                                            : 'Inter-Office'}
                                        </span>
                                        {' · '}
                                        <span className="font-medium text-[#44537A]">
                                          {person.category}
                                        </span>
                                        {person.organizationName &&
                                        (person.scope === 'inter_org' ||
                                          person.source === 'party' ||
                                          person.source === 'vendor' ||
                                          person.source === 'agent')
                                          ? ` · ${person.organizationName}`
                                          : person.department
                                            ? ` · ${person.department}`
                                            : ''}
                                        {person.portalEnabled
                                          ? ' · Live Portal'
                                          : person.phone
                                            ? ` · ${person.phone}`
                                            : ''}
                                      </div>
                                    </div>
                                    {creatingOpChat ? (
                                      <Loader2 className="w-3.5 h-3.5 text-[#5C6B8A] animate-spin shrink-0" />
                                    ) : (
                                      <ArrowUpRight className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
                                    )}
                                  </button>
                                );
                              })
                            )}
                          </>
                        )
                      ) : composeChannel === 'order' ? (
                        composeOrders.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[#5C6B8A]">
                            No sales orders found.
                          </div>
                        ) : (
                          composeOrders.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => handleStartThreadForRecord('order', o.id)}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-[#FAF7F2] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[#14204A] truncate">
                                  <span className="font-mono font-semibold">
                                    {o.globalOrderNumber}
                                  </span>{' '}
                                  · {o.partyName}
                                </div>
                                <div className="text-[11px] text-[#5C6B8A] truncate">
                                  {o.partyOrderNumber} · {o.status} ·{' '}
                                  {(o.messages || []).length} msg
                                </div>
                              </div>
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
                            </button>
                          ))
                        )
                      ) : composeSlips.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#5C6B8A]">
                          No packing slips found.
                        </div>
                      ) : (
                        composeSlips.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => handleStartThreadForRecord('packing', s.id)}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-[#FAF7F2] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#14204A] truncate">
                                <span className="font-mono font-semibold">
                                  {s.serialNumber}
                                </span>{' '}
                                · {s.partyName}
                              </div>
                              <div className="text-[11px] text-[#5C6B8A] truncate">
                                {s.orderNumber || s.date} ·{' '}
                                {(s.stakeholderMessages || []).length} msg
                              </div>
                            </div>
                            <ArrowUpRight className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                ) : activeThread ? (
                  /* Active Conversation Thread */
                  <>
                    {/* Thread Subheader */}
                    <div className="px-3.5 py-2.5 bg-white border-b border-[#E8EEF7] flex items-center justify-between gap-2 shrink-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14204A]">
                          <span
                            className={getChannelIconColorClass(activeThread.channel)}
                          >
                            {getChannelIcon(activeThread.channel, 'w-3.5 h-3.5')}
                          </span>
                          <span className="font-mono">{activeThread.refNumber}</span>
                          <span className="text-[#5C6B8A] font-normal">·</span>
                          <span className="truncate">{activeThread.partyName}</span>
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] truncate flex items-center gap-1">
                          <span className="truncate">
                            {getChannelLabel(activeThread.channel)} ·{' '}
                            {activeThread.statusLabel}
                            {activeThread.secondaryRef
                              ? ` · ${activeThread.secondaryRef}`
                              : ''}
                            {activeThread.channel === 'ticket' && activeThread.title
                              ? ` · ${activeThread.title}`
                              : ''}
                          </span>
                          {activeThread.channel === 'operation' &&
                            (() => {
                              const op = opChatById.get(activeThread.entityId);
                              if (!op) return null;
                              if (
                                op.chatType === 'direct' &&
                                isParticipantOnline(op.targetEmail, op.targetName)
                              ) {
                                return (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#15803D] shrink-0">
                                    · <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                                    Online
                                  </span>
                                );
                              }
                              if (op.chatType === 'group' && onlineStaffCount > 0) {
                                return (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#15803D] shrink-0">
                                    · <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                                    {onlineStaffCount} online
                                  </span>
                                );
                              }
                              return null;
                            })()}
                        </div>
                      </div>

                      {activeThread.channel === 'operation' ? (
                        onToggleOperationChatStatus && (
                          <button
                            type="button"
                            disabled={togglingOpStatus}
                            onClick={() => {
                              void handleToggleActiveOpStatus(activeThread);
                            }}
                            title={
                              activeThread.statusLabel === 'Resolved'
                                ? 'Reopen operation chat'
                                : 'Mark operation chat resolved'
                            }
                            className="btn-secondary h-7 px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            {togglingOpStatus ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : activeThread.statusLabel === 'Resolved' ? (
                              <RotateCcw className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3 text-[#047857]" />
                            )}
                            <span>
                              {activeThread.statusLabel === 'Resolved'
                                ? 'Reopen'
                                : 'Resolve'}
                            </span>
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleJumpToSource(activeThread)}
                          title={`Open full ${getChannelLabel(activeThread.channel)}`}
                          className="btn-secondary h-7 px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* Message Feed */}
                    <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-2.5">
                      {activeThread.messages.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[#5C6B8A]">
                          No messages on {activeThread.refNumber} yet. Type below and use{' '}
                          <span className="font-mono text-[#A51931]">@</span> to tag
                          anyone.
                        </div>
                      ) : (
                        activeThread.messages.map((msg) => {
                          const isMine =
                            (msg.senderUsername &&
                              myHandles.has(normalizeUsername(msg.senderUsername))) ||
                            (myDisplayNameLower &&
                              msg.sender.trim().toLowerCase() === myDisplayNameLower);
                          return (
                            <div
                              key={msg.id}
                              className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                                isMine
                                  ? 'bg-[#FDF2F4] border-[#F5C2CB] ml-6'
                                  : 'bg-white border-[#D8E0EE] mr-6'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2 mb-1">
                                <div className="min-w-0 truncate">
                                  <span className="font-semibold text-[#14204A]">
                                    {msg.sender}
                                  </span>
                                  {msg.senderUsername && (
                                    <span className="ml-1 font-mono text-[10px] text-[#A51931]">
                                      @{msg.senderUsername}
                                    </span>
                                  )}
                                  <span className="ml-1.5 text-[10px] text-[#5C6B8A]">
                                    · {getRoleLabel(msg.role)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {msg.time && (
                                    <span className="font-mono text-[10px] text-[#5C6B8A] whitespace-nowrap">
                                      {msg.time}
                                    </span>
                                  )}
                                  {isMine &&
                                    (() => {
                                      if (msg.pending) {
                                        return (
                                          <span title="Sending…" className="text-[#8A96B3]">
                                            <Check className="w-3 h-3" />
                                          </span>
                                        );
                                      }
                                      const threadReceipts =
                                        readReceiptsByThread[activeThread.key] || [];
                                      const otherReaders = threadReceipts.filter(
                                        (r) =>
                                          r.readerUid !== profile.uid &&
                                          parseAnyTimestampMs(r.lastReadAt) >=
                                            (msg.sentAtMs || 0) - 2000
                                      );
                                      if (otherReaders.length > 0) {
                                        const tooltip = `Read by ${otherReaders
                                          .map(
                                            (r) =>
                                              `${r.readerName} (${formatIstCompactTime(
                                                r.lastReadAt
                                              )})`
                                          )
                                          .join(', ')}`;
                                        return (
                                          <span
                                            title={tooltip}
                                            className="text-[#047857]"
                                          >
                                            <CheckCheck className="w-3.5 h-3.5" />
                                          </span>
                                        );
                                      }
                                      if (otherOnlineUsers.length > 0) {
                                        return (
                                          <span
                                            title="Delivered"
                                            className="text-[#5C6B8A]"
                                          >
                                            <CheckCheck className="w-3.5 h-3.5" />
                                          </span>
                                        );
                                      }
                                      return (
                                        <span title="Sent" className="text-[#8A96B3]">
                                          <Check className="w-3 h-3" />
                                        </span>
                                      );
                                    })()}
                                </div>
                              </div>

                              <div className="text-[#243673] whitespace-pre-wrap break-words">
                                <MentionText
                                  text={msg.text}
                                  participants={mentionParticipants}
                                  onMentionClick={
                                    canUseOperationChat
                                      ? (participant) => {
                                          void handleMentionClickFromMessage(participant);
                                        }
                                      : undefined
                                  }
                                />
                              </div>

                              {msg.taggedStakeholders &&
                                msg.taggedStakeholders.length > 0 && (
                                  <div className="mt-1.5 text-[10px] text-[#5C6B8A]">
                                    Tagged:{' '}
                                    {msg.taggedStakeholders
                                      .map((s) => `@${s}`)
                                      .join(' · ')}
                                  </div>
                                )}

                              {msg.attachmentNames && msg.attachmentNames.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-[#44537A]">
                                  <Paperclip className="w-3 h-3 text-[#5C6B8A]" />
                                  {msg.attachmentNames.join(' · ')}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                      {(typingByThread[activeThread.key]?.length || 0) > 0 && (
                        <div className="px-2 py-1 text-[11px] italic text-[#A51931]">
                          {(() => {
                            const typers = typingByThread[activeThread.key] || [];
                            return typers.length === 1
                              ? `${typers[0].displayName} is typing…`
                              : `${typers
                                  .slice(0, 2)
                                  .map((t) => t.displayName)
                                  .join(', ')} are typing…`;
                          })()}
                        </div>
                      )}
                      <div ref={messagesEndRef} />
                    </div>

                    {/* Inline Reply Composer */}
                    <div className="p-2.5 bg-white border-t border-[#D8E0EE] space-y-2 shrink-0">
                      {activeThread.channel === 'packing' &&
                        canReplyToActiveThread(activeThread) && (
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <span className="text-[#5C6B8A] shrink-0">Notify:</span>
                            {PACKING_SLIP_STAKEHOLDERS.map((st) => {
                              const active = replyStakeholders.includes(st);
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() =>
                                    setReplyStakeholders((prev) =>
                                      prev.includes(st)
                                        ? prev.filter((item) => item !== st)
                                        : [...prev, st]
                                    )
                                  }
                                  className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#FDF2F4] border-[#C8102E] text-[#A51931]'
                                      : 'bg-white border-[#D8E0EE] text-[#44537A] hover:text-[#14204A]'
                                  }`}
                                >
                                  @{st}
                                </button>
                              );
                            })}
                          </div>
                        )}

                      {sendError && (
                        <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2.5 py-1.5">
                          {sendError}
                        </div>
                      )}

                      {canReplyToActiveThread(activeThread) ? (
                        <div className="flex items-end gap-1.5">
                          <MentionInput
                            value={replyText}
                            onChange={handleReplyTextChange}
                            participants={mentionParticipants}
                            multiline
                            rows={2}
                            disabled={sending}
                            popupPlacement="top"
                            onSubmit={() => {
                              void handleSendReply();
                            }}
                            placeholder={`Reply on ${activeThread.refNumber}… type @ to mention`}
                            ariaLabel={`Reply on ${activeThread.refNumber}`}
                            wrapperClassName="flex-1 min-w-0"
                            className="arcline-input text-xs py-1.5 px-2.5 resize-none bg-white"
                          />
                          <button
                            type="button"
                            disabled={sending || !replyText.trim()}
                            onClick={() => {
                              void handleSendReply();
                            }}
                            aria-label="Send message"
                            className="btn-primary h-9 px-3 text-xs shrink-0 disabled:opacity-45"
                          >
                            {sending ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#5C6B8A] text-center py-1">
                          Read-only thread — replying is restricted for your account role.
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* Expanded Split-Pane Empty Selection State */
                  <div className="flex-1 flex flex-col items-center justify-center px-6 text-center space-y-2">
                    <div className="w-10 h-10 rounded-xl bg-white border border-[#D8E0EE] flex items-center justify-center text-[#C8102E]">
                      <AtSign className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-semibold text-[#14204A]">
                      Select a conversation
                    </p>
                    <p className="text-[11px] text-[#5C6B8A] max-w-[260px] leading-relaxed">
                      Choose any {canUseOperationChat ? 'Operation Chat, ' : ''}Order,
                      CRM Ticket, or Packing Slip thread on the left—or click{' '}
                      <span className="font-medium text-[#14204A]">New</span> to start a
                      message right away.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );

  function setActiveThreadBack() {
    setComposeMode(false);
    setSelectedThreadKey(null);
    setSendError(null);
  }
};
