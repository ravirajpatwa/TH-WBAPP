import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Copy,
  FilePlus2,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BaleMovement,
  CurrencyCode,
  PackingSlip,
  Party,
  Pricelist,
  PurchaseEntry,
  PurchaseOrder,
  SalesOrder,
  SupportTicket,
  UserProfile,
  Vendor,
  WaitingItemGroup,
} from '../types';
import {
  buildClientPortalChatContext,
  ClientChatMessage,
  ClientChatMode,
  sendClientPortalChatMessage,
} from '../services/clientChatService';

interface ClientPortalChatbotProps {
  open: boolean;
  onOpenChange: (nextOpen: boolean) => void;
  firebaseUser: User;
  profile: UserProfile;
  companyTitle: string;
  currency: CurrencyCode;
  isVendorOnlyPortal: boolean;
  parties: Party[];
  vendors: Vendor[];
  orders: SalesOrder[];
  waitingGroups: WaitingItemGroup[];
  pricelists: Pricelist[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  tickets: SupportTicket[];
  purchases: PurchaseEntry[];
  purchaseOrders: PurchaseOrder[];
  onOpenNewOrder: () => void;
  onOpenNewTicket: () => void;
  tawkActive?: boolean;
}

function formatTimeShort(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function makeMessageId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Safely renders inline **bold** and `code` segments into React nodes (no raw HTML injection).
 */
function renderInlineTokens(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${match.index}-b`} className="font-semibold text-[#14204A]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${match.index}-c`}
          className="font-mono text-[11px] px-1 py-0.5 rounded bg-[#EDF1F8] text-[#14204A] border border-[#D8E0EE]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

/**
 * Safely renders structured assistant responses (paragraphs, bullet lists, numbered lists, headings).
 */
function FormattedAssistantText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown heading (### or ##)
    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <p
          key={`h-${i}`}
          className="font-display text-xs font-semibold uppercase tracking-[0.06em] text-[#44537A] pt-1"
        >
          {renderInlineTokens(headingMatch[1])}
        </p>
      );
      i += 1;
      continue;
    }

    // Unordered list block
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${startIdx}`} className="space-y-1.5 pl-4 list-disc marker:text-[#C8102E]">
          {items.map((itemText, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineTokens(itemText)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list block
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${startIdx}`}
          className="space-y-1.5 pl-4 list-decimal marker:text-[#5C6B8A] marker:font-mono marker:text-[11px]"
        >
          {items.map((itemText, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineTokens(itemText)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph (group adjacent plain lines)
    const paraLines: string[] = [];
    const startIdx = i;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${startIdx}`} className="leading-relaxed">
        {renderInlineTokens(paraLines.join(' '))}
      </p>
    );
  }

  return <div className="space-y-2 text-[13px] text-[#243673] tabular-nums">{blocks}</div>;
}

export const ClientPortalChatbot: React.FC<ClientPortalChatbotProps> = ({
  open,
  onOpenChange,
  firebaseUser,
  profile,
  companyTitle,
  currency,
  isVendorOnlyPortal,
  parties,
  vendors,
  orders,
  waitingGroups,
  pricelists,
  packingSlips,
  baleMovements,
  tickets,
  purchases,
  purchaseOrders,
  onOpenNewOrder,
  onOpenNewTicket,
  tawkActive = false,
}) => {
  const storageKey = `orderbook_client_chat_v1_${profile.uid}`;

  const accountDisplayName = useMemo(() => {
    if (isVendorOnlyPortal && vendors[0]) return vendors[0].name;
    if (parties[0]) return parties[0].name;
    return profile.displayName || profile.email;
  }, [isVendorOnlyPortal, parties, profile.displayName, profile.email, vendors]);

  const defaultGreeting = useMemo<ClientChatMessage>(() => {
    const scopeLine = isVendorOnlyPortal
      ? 'your Purchase Orders, Godown challans, and payment/finalisation status'
      : 'your Sales Orders, waiting list items, active pricelist rates, packing slips, bale dispatches, and CRM tickets';
    return {
      id: 'welcome-msg',
      role: 'model',
      text: `Hello **${accountDisplayName}** — I'm your ${companyTitle} Portal Assistant. Ask me anything about ${scopeLine}.`,
      timestamp: formatTimeShort(),
    };
  }, [accountDisplayName, companyTitle, isVendorOnlyPortal]);

  const [messages, setMessages] = useState<ClientChatMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ClientChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.slice(-30);
        }
      }
    } catch {
      // Ignore storage errors
    }
    return [defaultGreeting];
  });

  const [mode, setMode] = useState<ClientChatMode>('balanced');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Sync welcome greeting if account name finishes loading and user hasn't started chatting
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome-msg') {
        return [defaultGreeting];
      }
      return prev;
    });
  }, [defaultGreeting]);

  // Persist thread in sessionStorage per user UID
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore quota errors
    }
  }, [messages, storageKey]);

  // Scroll to bottom when opening or receiving new messages
  useEffect(() => {
    if (!open) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, open, sending]);

  // Focus input when opening drawer
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  // Cleanup any active request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const portalContext = useMemo(
    () =>
      buildClientPortalChatContext({
        companyTitle,
        currency,
        isVendorOnlyPortal,
        parties,
        vendors,
        orders,
        waitingGroups,
        pricelists,
        packingSlips,
        baleMovements,
        tickets,
        purchases,
        purchaseOrders,
      }),
    [
      baleMovements,
      companyTitle,
      currency,
      isVendorOnlyPortal,
      orders,
      packingSlips,
      parties,
      pricelists,
      purchaseOrders,
      purchases,
      tickets,
      vendors,
      waitingGroups,
    ]
  );

  const starterPrompts = useMemo(() => {
    if (isVendorOnlyPortal) {
      return [
        'Summarize my recent purchase challans & POs',
        'Which challans are still in Draft status?',
        'Show my pending Purchase Order deliveries',
      ];
    }
    return [
      'Summarize my open orders & pending balance',
      'Which items are currently on my waiting list?',
      'Check my latest bale dispatches & LR status',
      'Show my active pricelist rates & validity',
    ];
  }, [isVendorOnlyPortal]);

  const hasUserMessages = messages.some((m) => m.role === 'user');

  const scopeSummaryLine = useMemo(() => {
    if (isVendorOnlyPortal) {
      return `${purchases.length} challans · ${purchaseOrders.length} POs`;
    }
    const openCount = orders.filter(
      (o) => o.status !== 'Closed' && o.status !== 'Cancelled' && o.status !== 'Draft'
    ).length;
    const openTicketCount = tickets.filter((t) => t.status !== 'Resolved').length;
    return `${openCount} open orders · ${waitingGroups.length} waiting · ${openTicketCount} open tickets`;
  }, [
    isVendorOnlyPortal,
    orders,
    purchaseOrders.length,
    purchases.length,
    tickets,
    waitingGroups.length,
  ]);

  function handleClearChat() {
    abortRef.current?.abort();
    setSending(false);
    setErrorMsg(null);
    setLastFailedPrompt(null);
    setInput('');
    setMessages([{ ...defaultGreeting, timestamp: formatTimeShort() }]);
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  }

  async function handleCopyReply(msg: ClientChatMessage) {
    try {
      await navigator.clipboard?.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === msg.id ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  async function sendPrompt(rawText: string, retryExistingUserTurn = false) {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    setLastFailedPrompt(null);
    setSending(true);

    let nextMessages: ClientChatMessage[];
    if (retryExistingUserTurn) {
      nextMessages = messages;
    } else {
      const userMsg: ClientChatMessage = {
        id: makeMessageId('user'),
        role: 'user',
        text: trimmed,
        timestamp: formatTimeShort(),
      };
      nextMessages = [...messages, userMsg];
      setMessages(nextMessages);
      setInput('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Exclude the local synthetic welcome greeting so Gemini history always starts with a real user turn
      const apiMessages = nextMessages
        .filter((m) => m.id !== 'welcome-msg')
        .slice(-28)
        .map((m) => ({ role: m.role, text: m.text }));

      const { reply, model } = await sendClientPortalChatMessage({
        firebaseUser,
        messages: apiMessages,
        portalContext,
        mode,
        signal: controller.signal,
      });

      const assistantMsg: ClientChatMessage = {
        id: makeMessageId('model'),
        role: 'model',
        text: reply,
        timestamp: formatTimeShort(),
        model,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach the assistant right now. Please try again.';
      setErrorMsg(message);
      setLastFailedPrompt(trimmed);
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendPrompt(input);
  }

  function handleTextareaKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendPrompt(input);
    }
  }

  function handleTextareaChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(120, el.scrollHeight)}px`;
  }

  return (
    <>
      {/* Floating Docked Launcher (Hidden when panel is open or printing) */}
      {!open && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          aria-label="Open Client Portal Gemini Assistant"
          className={`print:hidden fixed ${
            tawkActive ? 'bottom-[92px]' : 'bottom-[72px]'
          } right-5 z-40 inline-flex items-center gap-2.5 h-10 px-3.5 rounded-xl bg-white text-[#14204A] border border-[#D8E0EE] shadow-[0_8px_24px_-8px_rgba(20,32,74,0.22)] hover:bg-[#F8FAFD] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E] focus-visible:ring-offset-2 transition-colors cursor-pointer`}
        >
          <Sparkles className="w-4 h-4 text-[#C8102E] shrink-0" />
          <span className="text-xs font-medium tracking-[0.01em] whitespace-nowrap">
            Ask Assistant
          </span>
        </button>
      )}

      {/* Slide-Over / Floating Chat Drawer */}
      {open && (
        <div
          role="dialog"
          aria-label="Client Portal Assistant"
          aria-modal="false"
          className="print:hidden fixed inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[430px] sm:h-[min(660px,calc(100vh-5rem))] z-50 flex flex-col bg-white sm:rounded-xl border border-[#D8E0EE] shadow-[0_24px_60px_-14px_rgba(20,32,74,0.28)] overflow-hidden"
        >
          {/* Obsidian Header */}
          <div className="bg-[#1B2A5E] text-[#F4F6FA] px-4 py-3 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#243673] border border-[#2D3B63] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#C8102E]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold tracking-[-0.01em] text-[#F4F6FA] truncate">
                  OrderBook Assistant
                </h2>
                <p className="text-[11px] text-[#8A96B3] truncate">
                  {companyTitle} · Gemini Client Portal
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleClearChat}
                title="Start a new conversation"
                aria-label="Clear conversation"
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[#8A96B3] hover:text-[#F4F6FA] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                title="Close assistant (Esc)"
                aria-label="Close assistant"
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[#8A96B3] hover:text-[#F4F6FA] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Account Scope & Speed Selector Bar */}
          <div className="bg-[#F4F6FA] border-b border-[#D8E0EE] px-4 py-2 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-[#14204A] truncate">
                {accountDisplayName}
              </div>
              <div className="text-[11px] text-[#5C6B8A] tabular-nums truncate">
                {scopeSummaryLine}
              </div>
            </div>

            <div
              role="group"
              aria-label="Response speed mode"
              className="inline-flex items-center rounded-md border border-[#D8E0EE] bg-white p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setMode('balanced')}
                className={`px-2 py-1 text-[11px] font-medium rounded-[4px] transition-colors cursor-pointer ${
                  mode === 'balanced'
                    ? 'bg-[#1B2A5E] text-[#F4F6FA]'
                    : 'text-[#44537A] hover:text-[#14204A]'
                }`}
              >
                Balanced
              </button>
              <button
                type="button"
                onClick={() => setMode('fast')}
                className={`px-2 py-1 text-[11px] font-medium rounded-[4px] transition-colors cursor-pointer ${
                  mode === 'fast'
                    ? 'bg-[#1B2A5E] text-[#F4F6FA]'
                    : 'text-[#44537A] hover:text-[#14204A]'
                }`}
              >
                Fast
              </button>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div
            className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-[#F8FAFD]"
            aria-live="polite"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 mb-1 px-0.5">
                    <span className="text-[11px] font-medium text-[#5C6B8A]">
                      {isUser ? 'You' : 'Assistant'}
                    </span>
                    <span className="text-[10px] font-mono text-[#8A96B3] tabular-nums">
                      {msg.timestamp}
                    </span>
                  </div>

                  <div
                    className={`group relative max-w-[90%] rounded-xl px-3.5 py-2.5 ${
                      isUser
                        ? 'bg-[#1B2A5E] text-[#F4F6FA] rounded-tr-sm text-[13px] leading-relaxed whitespace-pre-wrap break-words'
                        : 'bg-white border border-[#D8E0EE] text-[#14204A] rounded-tl-sm shadow-[0_1px_2px_rgba(20,32,74,0.04)]'
                    }`}
                  >
                    {isUser ? (
                      msg.text
                    ) : (
                      <>
                        <FormattedAssistantText text={msg.text} />
                        {msg.id !== 'welcome-msg' && (
                          <div className="mt-2 pt-1.5 border-t border-[#EDF1F8] flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() => void handleCopyReply(msg)}
                              className="inline-flex items-center gap-1 text-[11px] text-[#5C6B8A] hover:text-[#14204A] transition-colors cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  <span className="text-emerald-700">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Contextual Starter Prompts (shown before first user turn) */}
            {!hasUserMessages && !sending && (
              <div className="pt-1 space-y-2">
                <p className="text-[11px] font-medium text-[#5C6B8A] px-0.5">
                  Try asking:
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendPrompt(prompt)}
                      className="w-full text-left px-3 py-2 rounded-lg bg-white border border-[#D8E0EE] hover:border-[#C8102E] hover:bg-[#FFFBEB]/50 text-xs text-[#243673] transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Loading Indicator */}
            {sending && (
              <div className="flex flex-col items-start">
                <div className="flex items-center gap-2 mb-1 px-0.5">
                  <span className="text-[11px] font-medium text-[#5C6B8A]">
                    Assistant
                  </span>
                </div>
                <div className="bg-white border border-[#D8E0EE] rounded-xl rounded-tl-sm px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#44537A]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8102E] shrink-0" />
                  <span>Checking your account records…</span>
                </div>
              </div>
            )}

            {/* Error Banner with Retry */}
            {errorMsg && !sending && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="leading-relaxed">{errorMsg}</p>
                  {lastFailedPrompt && (
                    <button
                      type="button"
                      onClick={() => void sendPrompt(lastFailedPrompt, true)}
                      className="font-medium underline underline-offset-2 text-rose-900 hover:text-rose-700 cursor-pointer"
                    >
                      Retry last message
                    </button>
                  )}
                </div>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {/* Quick Portal Action Shortcuts (Buyer Clients only) */}
          {!isVendorOnlyPortal && (
            <div className="px-3.5 py-2 bg-[#F4F6FA] border-t border-[#D8E0EE] flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onOpenNewOrder();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-white border border-[#D8E0EE] hover:border-[#1B2A5E]/40 text-[11px] font-medium text-[#14204A] transition-colors cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                <span>Request Draft Order</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onOpenNewTicket();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-white border border-[#D8E0EE] hover:border-[#1B2A5E]/40 text-[11px] font-medium text-[#14204A] transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                <span>Raise CRM Ticket</span>
              </button>
            </div>
          )}

          {/* Composer Footer */}
          <form
            onSubmit={handleFormSubmit}
            className="p-3 bg-white border-t border-[#D8E0EE] flex items-end gap-2 shrink-0"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              maxLength={2000}
              value={input}
              onChange={handleTextareaChange}
              onKeyDown={handleTextareaKeyDown}
              disabled={sending}
              placeholder="Ask about your orders, rates, waiting list, or bales…"
              aria-label="Message to Client Portal Assistant"
              className="flex-1 resize-none rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] px-3 py-2.5 text-[13px] text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#1B2A5E] focus:bg-white transition-colors min-h-[40px] max-h-[120px] leading-snug"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg bg-[#1B2A5E] text-[#F4F6FA] hover:bg-[#243673] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>
        </div>
      )}
    </>
  );
};
