import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  AtSign,
  Bell,
  BellOff,
  CheckCheck,
  Circle,
  CircleDot,
  Clock,
  MessageSquare,
  Moon,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  isDndCurrentlyActive,
  type NotificationDndMode,
  type NotificationSourceType,
  type UpdateNotificationPreferencesInput,
  type UserNotification,
  type UserNotificationPreferences,
} from '../types';
import { playMentionAlertChime, playReplyNotificationChime } from '../utils/inboxAlerts';

type NotificationTab = 'all' | 'unread' | 'mentions' | 'replies';

export interface BlackberryRedAsteriskProps {
  size?: number;
  pulse?: boolean;
  className?: string;
}

/**
 * Iconic 6-point BlackBerry Crimson Red Asterisk (*) splat indicator.
 * Crisp white halo ensures instant visibility on both light silk and deep navy buttons.
 */
export const BlackberryRedAsterisk: React.FC<BlackberryRedAsteriskProps> = ({
  size = 14,
  pulse = false,
  className = '',
}) => (
  <span
    className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    {pulse && (
      <span className="absolute inset-0 rounded-full bg-[#DC143C]/35 animate-ping motion-reduce:animate-none" />
    )}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className="relative block drop-shadow-[0_1px_1px_rgba(20,32,74,0.22)]"
    >
      {/* Crisp white halo */}
      <g
        stroke="#FFFFFF"
        strokeWidth="6.2"
        strokeLinecap="round"
        transform="translate(12 12)"
      >
        <line x1="0" y1="-7.6" x2="0" y2="7.6" />
        <line x1="-6.6" y1="-3.8" x2="6.6" y2="3.8" />
        <line x1="-6.6" y1="3.8" x2="6.6" y2="-3.8" />
      </g>
      {/* Classic BlackBerry Crimson Red Asterisk */}
      <g
        stroke="#DC143C"
        strokeWidth="3.4"
        strokeLinecap="round"
        transform="translate(12 12)"
      >
        <line x1="0" y1="-7.6" x2="0" y2="7.6" />
        <line x1="-6.6" y1="-3.8" x2="6.6" y2="3.8" />
        <line x1="-6.6" y1="3.8" x2="6.6" y2="-3.8" />
      </g>
    </svg>
  </span>
);

const SOURCE_LABELS: Record<NotificationSourceType, string> = {
  order_chat: 'Order Chat',
  order_remark: 'Order Remarks',
  ticket: 'Support Ticket',
  packing_slip: 'Packing Slip',
  direct_chat: 'Direct Chat',
  team_note: 'Team Note',
  task: 'My Day Task',
  duty_assignment: 'Duty Assignment',
};

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

function formatDndUntilLabel(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function renderExcerptWithMentions(text: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/(@[a-zA-Z0-9][a-zA-Z0-9._-]{0,31})/g);
  return parts.map((part, idx) =>
    part.startsWith('@') ? (
      <span key={idx} className="font-semibold text-[#C8102E]">
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export interface NotificationCenterPopoverProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  notifications: UserNotification[];
  preferences: UserNotificationPreferences;
  loading?: boolean;
  onNavigate: (notification: UserNotification) => void;
  onToggleRead: (notification: UserNotification, nextIsRead: boolean) => Promise<void> | void;
  onMarkAllRead: () => Promise<void> | void;
  onUpdatePreferences: (patch: UpdateNotificationPreferencesInput) => Promise<void> | void;
}

export const NotificationCenterPopover: React.FC<NotificationCenterPopoverProps> = ({
  open,
  onOpenChange,
  notifications,
  preferences,
  loading = false,
  onNavigate,
  onToggleRead,
  onMarkAllRead,
  onUpdatePreferences,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<NotificationTab>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [busyMarkAll, setBusyMarkAll] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const dndActive = isDndCurrentlyActive(preferences);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showPrefs) {
          setShowPrefs(false);
        } else {
          onOpenChange(false);
        }
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, showPrefs, onOpenChange]);

  const counts = useMemo(() => {
    let unreadAll = 0;
    let unreadMentions = 0;
    let unreadReplies = 0;
    let totalMentions = 0;
    let totalReplies = 0;

    for (const n of notifications) {
      const isMention = n.kind === 'mention';
      if (isMention) totalMentions += 1;
      else totalReplies += 1;
      if (!n.isRead) {
        unreadAll += 1;
        if (isMention) unreadMentions += 1;
        else unreadReplies += 1;
      }
    }
    return {
      total: notifications.length,
      unreadAll,
      unreadMentions,
      unreadReplies,
      totalMentions,
      totalReplies,
    };
  }, [notifications]);

  // Respect Mentions-Only mode for the Red Asterisk trigger alert count
  const alertBadgeCount = preferences.mentionsOnly
    ? counts.unreadMentions
    : counts.unreadAll;
  const showRedAsterisk = alertBadgeCount > 0 && !dndActive;
  const pulseRedAsterisk = counts.unreadMentions > 0 && !dndActive;

  const filteredItems = useMemo(() => {
    return notifications.filter((n) => {
      if (activeTab === 'unread') return !n.isRead;
      if (activeTab === 'mentions') return n.kind === 'mention';
      if (activeTab === 'replies') return n.kind !== 'mention';
      return true;
    });
  }, [notifications, activeTab]);

  const handleMarkAll = async () => {
    if (counts.unreadAll === 0 || busyMarkAll) return;
    setBusyMarkAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setBusyMarkAll(false);
    }
  };

  const applyPrefPatch = async (patch: UpdateNotificationPreferencesInput) => {
    setSavingPrefs(true);
    try {
      await onUpdatePreferences(patch);
    } finally {
      setSavingPrefs(false);
    }
  };

  const applyDndPreset = async (preset: 'off' | '1h' | 'tomorrow9' | 'always') => {
    let dndMode: NotificationDndMode = 'off';
    let dndUntil: string | null = null;
    if (preset === '1h') {
      dndMode = 'until';
      dndUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    } else if (preset === 'tomorrow9') {
      dndMode = 'until';
      const next = new Date();
      next.setDate(next.getDate() + 1);
      next.setHours(9, 0, 0, 0);
      dndUntil = next.toISOString();
    } else if (preset === 'always') {
      dndMode = 'always';
      dndUntil = null;
    }
    await applyPrefPatch({ dndMode, dndUntil });
  };

  const handleItemClick = (item: UserNotification) => {
    if (!item.isRead) {
      void onToggleRead(item, true);
    }
    onOpenChange(false);
    onNavigate(item);
  };

  return (
    <div ref={containerRef} className="relative flex items-center shrink-0">
      {/* Header Trigger with Iconic BlackBerry Red Asterisk (*) */}
      <button
        type="button"
        onClick={() => {
          setShowPrefs(false);
          onOpenChange(!open);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          alertBadgeCount > 0
            ? `Notifications (${alertBadgeCount} unread${
                counts.unreadMentions > 0 ? `, ${counts.unreadMentions} mentions` : ''
              })`
            : 'Notifications'
        }
        title={
          dndActive
            ? 'Notifications — Do Not Disturb active (Alt+N)'
            : alertBadgeCount > 0
            ? `${alertBadgeCount} unread alert${alertBadgeCount === 1 ? '' : 's'} (Alt+N)`
            : 'Notifications (Alt+N)'
        }
        className={`relative h-9 ${
          alertBadgeCount > 0 ? 'min-w-[36px] px-2 gap-1' : 'w-9'
        } flex items-center justify-center leading-none rounded-[6px] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
          open
            ? 'bg-[#141923] text-white'
            : showRedAsterisk
            ? 'text-[#141923] hover:bg-[#141923]/[0.06]'
            : 'text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06]'
        }`}
      >
        <span className="relative flex items-center justify-center w-[17px] h-[17px] shrink-0">
          {dndActive ? (
            <Moon
              className={`w-[17px] h-[17px] block shrink-0 ${
                open ? 'text-white' : 'text-[#596273]'
              }`}
            />
          ) : preferences.muted ? (
            <BellOff
              className={`w-[17px] h-[17px] block shrink-0 ${
                open ? 'text-white/80' : 'text-[#596273]'
              }`}
            />
          ) : (
            <Bell
              className={`w-[17px] h-[17px] block shrink-0 ${
                open
                  ? 'text-white'
                  : showRedAsterisk
                  ? 'text-[#141923]'
                  : 'text-current'
              }`}
            />
          )}

          {/* Classic BlackBerry Red Asterisk (*) Splat */}
          {showRedAsterisk && (
            <BlackberryRedAsterisk
              size={13}
              pulse={pulseRedAsterisk}
              className="absolute -top-1.5 -right-1.5"
            />
          )}
        </span>

        {alertBadgeCount > 0 && (
          <span
            className={`font-mono tabular-nums text-[11px] font-bold leading-none ${
              open
                ? 'text-white/90'
                : 'text-[#B81D38]'
            }`}
          >
            {alertBadgeCount > 99 ? '99+' : alertBadgeCount}
          </span>
        )}
      </button>

      {/* Single-Elevation Notification Center Popover */}
      {open && (
        <div
          role="dialog"
          aria-label="Notification Center"
          className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 z-50 sm:w-[430px] bg-white border border-[#D8E0EE] rounded-lg shadow-[0_18px_40px_-14px_rgba(20,32,74,0.24)] overflow-hidden transition-opacity duration-150"
        >
          {/* Top Bar */}
          <div className="px-4 py-3.5 border-b border-[#E5ECF6] bg-[#FAFBFD] flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              {showRedAsterisk && (
                <BlackberryRedAsterisk size={15} pulse={pulseRedAsterisk} />
              )}
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-[#14204A] leading-tight">
                  {showPrefs ? 'Notification Preferences' : 'Notifications'}
                </h2>
                <p className="text-[11px] text-[#5C6B8A] font-mono tabular-nums mt-0.5 truncate">
                  {showPrefs
                    ? 'Saved per account across devices'
                    : counts.unreadAll > 0
                    ? `${counts.unreadAll} unread${
                        counts.unreadMentions > 0
                          ? ` · ${counts.unreadMentions} @tag${
                              counts.unreadMentions === 1 ? '' : 's'
                            }`
                          : ''
                      }`
                    : 'All clear · No unread alerts'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {!showPrefs && counts.unreadAll > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAll()}
                  disabled={busyMarkAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#1B2A5E] hover:bg-[#EDF1F8] rounded-md transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  title="Mark all notifications as read"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all read</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowPrefs((prev) => !prev)}
                aria-label={showPrefs ? 'Back to notifications' : 'Notification preferences'}
                title={showPrefs ? 'Back to feed' : 'Alert preferences (Mute, Mentions-only, DND)'}
                className={`min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                  showPrefs
                    ? 'bg-[#1B2A5E] text-white'
                    : 'text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Close notifications"
                className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] rounded-md transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Do Not Disturb Active Strip */}
          {dndActive && !showPrefs && (
            <div className="px-4 py-2 bg-[#FFFBEB] border-b border-[#FDE68A] flex items-center justify-between gap-2 text-xs text-[#92400E]">
              <span className="inline-flex items-center gap-1.5 font-medium truncate">
                <Moon className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
                {preferences.dndMode === 'always'
                  ? 'Do Not Disturb is on (chimes & red asterisk paused)'
                  : `Do Not Disturb until ${formatDndUntilLabel(preferences.dndUntil)}`}
              </span>
              <button
                type="button"
                onClick={() => void applyDndPreset('off')}
                className="font-semibold text-[#92400E] underline hover:text-[#78350F] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Resume
              </button>
            </div>
          )}

          {/* Preferences View */}
          {showPrefs ? (
            <div className="p-4 space-y-4 bg-white">
              {/* Sound Mute */}
              <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[#EDF1F8]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14204A]">
                    {preferences.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#5C6B8A]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#1B2A5E]" />
                    )}
                    <span>Alert Chimes</span>
                  </div>
                  <p className="text-[11px] text-[#5C6B8A] mt-0.5 leading-relaxed">
                    Play a distinct high-priority ping for @tags and a softer tone for normal replies.
                  </p>
                  {!preferences.muted && (
                    <div className="flex items-center gap-3 mt-2">
                      <button
                        type="button"
                        onClick={() => playMentionAlertChime()}
                        className="text-[11px] font-semibold text-[#C8102E] hover:underline cursor-pointer"
                      >
                        Preview @tag chime
                      </button>
                      <span aria-hidden="true" className="text-[#CBD5E1] text-xs">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => playReplyNotificationChime()}
                        className="text-[11px] font-semibold text-[#1B2A5E] hover:underline cursor-pointer"
                      >
                        Preview reply chime
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!preferences.muted}
                  disabled={savingPrefs}
                  onClick={() => void applyPrefPatch({ muted: !preferences.muted })}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    !preferences.muted
                      ? 'bg-[#1B2A5E] text-white border-[#1B2A5E]'
                      : 'bg-white text-[#5C6B8A] border-[#D8E0EE] hover:border-[#1B2A5E]'
                  }`}
                >
                  {preferences.muted ? 'Muted' : 'Sound On'}
                </button>
              </div>

              {/* Mentions-Only Mode */}
              <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[#EDF1F8]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14204A]">
                    <AtSign className="w-3.5 h-3.5 text-[#DC143C]" />
                    <span>Mentions-Only Mode</span>
                  </div>
                  <p className="text-[11px] text-[#5C6B8A] mt-0.5 leading-relaxed">
                    Light up the BlackBerry Red Asterisk and play chimes only when someone directly @tags you. Normal replies remain logged in the Replies tab.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={preferences.mentionsOnly}
                  disabled={savingPrefs}
                  onClick={() =>
                    void applyPrefPatch({ mentionsOnly: !preferences.mentionsOnly })
                  }
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    preferences.mentionsOnly
                      ? 'bg-[#DC143C] text-white border-[#DC143C]'
                      : 'bg-white text-[#5C6B8A] border-[#D8E0EE] hover:border-[#1B2A5E]'
                  }`}
                >
                  {preferences.mentionsOnly ? 'On' : 'Off'}
                </button>
              </div>

              {/* Do Not Disturb */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14204A]">
                    <Moon className="w-3.5 h-3.5 text-[#D97706]" />
                    <span>Do Not Disturb</span>
                  </div>
                  {dndActive && (
                    <span className="text-[11px] font-medium text-[#B45309]">
                      {preferences.dndMode === 'always'
                        ? 'Always On'
                        : `Until ${formatDndUntilLabel(preferences.dndUntil)}`}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#5C6B8A] mb-2.5 leading-relaxed">
                  Pause the Red Asterisk, browser tab alert, and chimes while keeping all notifications saved here.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'off', label: 'Off', active: !dndActive },
                      {
                        id: '1h',
                        label: '1 Hour',
                        active: dndActive && preferences.dndMode === 'until',
                      },
                      { id: 'tomorrow9', label: 'Until 9 AM', active: false },
                      {
                        id: 'always',
                        label: 'Always On',
                        active: preferences.dndMode === 'always',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={savingPrefs}
                      onClick={() => void applyDndPreset(opt.id)}
                      className={`px-2.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        opt.active
                          ? 'bg-[#14204A] text-white border-[#14204A]'
                          : 'bg-[#FAFBFD] text-[#44537A] border-[#D8E0EE] hover:border-[#1B2A5E] hover:bg-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPrefs(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1B2A5E] hover:bg-[#14204A] rounded-md transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Segmented Filter Tabs */}
              <div className="px-3 py-2 border-b border-[#EDF1F8] bg-white">
                <div
                  role="tablist"
                  aria-label="Filter notifications"
                  className="grid grid-cols-4 gap-1 p-1 bg-[#F1F5FA] rounded-md"
                >
                  {(
                    [
                      { id: 'all', label: 'All', count: counts.total },
                      { id: 'unread', label: 'Unread', count: counts.unreadAll },
                      {
                        id: 'mentions',
                        label: 'Mentions',
                        count: counts.unreadMentions > 0 ? counts.unreadMentions : counts.totalMentions,
                        highlight: counts.unreadMentions > 0,
                      },
                      {
                        id: 'replies',
                        label: 'Replies',
                        count: counts.unreadReplies > 0 ? counts.unreadReplies : counts.totalReplies,
                      },
                    ] as Array<{
                      id: NotificationTab;
                      label: string;
                      count: number;
                      highlight?: boolean;
                    }>
                  ).map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-2 py-1.5 text-[11px] font-semibold rounded-[4px] transition-colors flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'bg-white text-[#14204A] shadow-xs'
                            : 'text-[#5C6B8A] hover:text-[#14204A]'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {tab.count > 0 && (
                          <span
                            className={`font-mono tabular-nums text-[10px] ${
                              tab.highlight
                                ? 'text-[#DC143C] font-bold'
                                : isActive
                                ? 'text-[#1B2A5E]'
                                : 'text-[#7C8BA8]'
                            }`}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Feed List */}
              <div className="max-h-[430px] overflow-y-auto divide-y divide-[#EDF1F8] bg-white">
                {loading && notifications.length === 0 ? (
                  <div className="p-4 space-y-3">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="animate-pulse space-y-2 py-1">
                        <div className="h-3 w-36 bg-[#EDF1F8] rounded" />
                        <div className="h-3.5 w-3/4 bg-[#E5ECF6] rounded" />
                        <div className="h-3 w-1/2 bg-[#F1F5FA] rounded" />
                      </div>
                    ))}
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="px-6 py-10 text-center">
                    <div className="w-10 h-10 mx-auto rounded-full bg-[#F1F5FA] flex items-center justify-center text-[#7C8BA8] mb-3">
                      {activeTab === 'mentions' ? (
                        <AtSign className="w-5 h-5" />
                      ) : activeTab === 'replies' ? (
                        <MessageSquare className="w-5 h-5" />
                      ) : (
                        <Bell className="w-5 h-5" />
                      )}
                    </div>
                    <p className="text-sm font-semibold text-[#14204A]">
                      {activeTab === 'unread'
                        ? 'All caught up'
                        : activeTab === 'mentions'
                        ? 'No @mentions yet'
                        : activeTab === 'replies'
                        ? 'No replies yet'
                        : 'No notifications yet'}
                    </p>
                    <p className="text-xs text-[#5C6B8A] mt-1 max-w-[270px] mx-auto leading-relaxed">
                      {activeTab === 'mentions'
                        ? 'Whenever someone tags you with @username across chats, order remarks, team notes, tasks, or duties, it will light up here.'
                        : 'Replies and @tags from Orders, Tickets, Packing Slips, Chat, Team Notes, Tasks, and Duties appear here instantly.'}
                    </p>
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const isMention = item.kind === 'mention';
                    const isUnread = !item.isRead;
                    const sourceLabel = SOURCE_LABELS[item.sourceType] || 'Workspace';

                    return (
                      <div
                        key={item.id}
                        className={`group px-4 py-3 transition-colors flex items-start gap-2.5 ${
                          isUnread
                            ? isMention
                              ? 'bg-[#FFF8F9] hover:bg-[#FFF1F3]'
                              : 'bg-[#F7FAFF] hover:bg-[#EEF4FF]'
                            : 'bg-white hover:bg-[#FAFBFD]'
                        }`}
                      >
                        {/* Main Clickable Content (One-Click Deep Link) */}
                        <button
                          type="button"
                          onClick={() => handleItemClick(item)}
                          className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
                        >
                          {/* Clean Unboxed Metadata Line (Zero Pill Clutter) */}
                          <div className="flex items-center gap-1.5 text-[11px] leading-none mb-1.5 flex-wrap">
                            {isMention ? (
                              <span className="inline-flex items-center gap-1 font-bold text-[#DC143C] tracking-[0.04em]">
                                <BlackberryRedAsterisk size={11} />
                                <span>@TAG</span>
                              </span>
                            ) : item.kind === 'assignment' ? (
                              <span className="font-bold text-[#0F766E] tracking-[0.04em]">
                                ASSIGNED
                              </span>
                            ) : (
                              <span className="font-semibold text-[#1B2A5E] tracking-[0.04em]">
                                REPLY
                              </span>
                            )}
                            <span aria-hidden="true" className="text-[#CBD5E1]">
                              ·
                            </span>
                            <span className="font-medium text-[#5C6B8A] truncate">
                              {sourceLabel}
                            </span>
                            {item.sourceRef && (
                              <>
                                <span aria-hidden="true" className="text-[#CBD5E1]">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums text-[#14204A] font-medium truncate max-w-[130px]">
                                  {item.sourceRef}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true" className="text-[#CBD5E1]">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-[#7C8BA8] inline-flex items-center gap-0.5 whitespace-nowrap">
                              <Clock className="w-2.5 h-2.5" />
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>

                          {/* Title */}
                          <p
                            className={`text-xs leading-snug ${
                              isUnread
                                ? 'font-semibold text-[#14204A]'
                                : 'font-medium text-[#44537A]'
                            }`}
                          >
                            {item.title}
                          </p>

                          {/* Excerpt */}
                          {item.excerpt && (
                            <p className="text-[11px] text-[#5C6B8A] mt-1 line-clamp-2 leading-relaxed">
                              {renderExcerptWithMentions(item.excerpt)}
                            </p>
                          )}
                        </button>

                        {/* Right Actions: Read/Unread Toggle + Jump Arrow */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onToggleRead(item, !item.isRead);
                            }}
                            title={isUnread ? 'Mark as read' : 'Mark as unread'}
                            aria-label={
                              isUnread
                                ? `Mark "${item.title}" as read`
                                : `Mark "${item.title}" as unread`
                            }
                            className={`min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                              isUnread
                                ? isMention
                                  ? 'text-[#DC143C] hover:bg-[#DC143C]/10'
                                  : 'text-[#1B2A5E] hover:bg-[#1B2A5E]/10'
                                : 'text-[#94A3B8] hover:text-[#14204A] hover:bg-[#EDF1F8]'
                            }`}
                          >
                            {isUnread ? (
                              <CircleDot className="w-3.5 h-3.5" />
                            ) : (
                              <Circle className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleItemClick(item)}
                            title={`Open ${sourceLabel}`}
                            aria-label={`Open ${sourceLabel}`}
                            className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center text-[#94A3B8] group-hover:text-[#1B2A5E] hover:bg-[#EDF1F8] rounded-md transition-colors cursor-pointer"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quiet Footer Summary */}
              <div className="px-4 py-2 border-t border-[#EDF1F8] bg-[#FAFBFD] flex items-center justify-between text-[11px] text-[#5C6B8A]">
                <span className="truncate">
                  {preferences.mentionsOnly
                    ? 'Mentions-only mode active'
                    : preferences.muted
                    ? 'Chimes muted'
                    : 'Real-time @tag & reply alerts active'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPrefs(true)}
                  className="font-semibold text-[#1B2A5E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Preferences
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
