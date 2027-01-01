import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Eye,
  Pause,
  Play,
} from 'lucide-react';
import {
  CurrencyCode,
  formatMoney,
  getLocalIsoDate,
  getPartyDisplayName,
  getStatusTextClass,
  Party,
  SalesOrder,
} from '../types';
import {
  PartyPendingStory,
  PartyStoryViewerModal,
} from './PartyStoryViewerModal';

interface PartyStoriesStripProps {
  orders: SalesOrder[];
  parties?: Party[];
  currency: CurrencyCode;
  title?: string;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onFilterOrdersByParty?: (partyId: string) => void;
}

interface HoveredPreviewState {
  story: PartyPendingStory;
  partyIndex: number;
  rect: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
  };
}

function stripHonoricPrefix(raw: string): string {
  return raw
    .trim()
    .replace(/^(m\/s\.?|messrs\.?)\s+/i, '')
    .trim();
}

function getPartyInitials(rawName: string): string {
  const cleaned = stripHonoricPrefix(rawName).replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  if (!cleaned) return 'PT';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getPartyShortLabel(rawName: string): string {
  const cleaned = stripHonoricPrefix(rawName);
  return cleaned || rawName.trim() || 'Party';
}

function getPendingQty(order: SalesOrder): number {
  return Math.max(
    0,
    (Number(order.totalOrderedQty) || 0) - (Number(order.totalDispatchedQty) || 0)
  );
}

function getPendingValue(order: SalesOrder): number {
  const ordered = Number(order.totalOrderedQty) || 0;
  const pending = getPendingQty(order);
  if (ordered <= 0) return Number(order.totalAmount) || 0;
  return Math.round(((Number(order.totalAmount) || 0) * pending) / ordered);
}

export const PartyStoriesStrip: React.FC<PartyStoriesStripProps> = ({
  orders,
  parties = [],
  currency,
  title = 'Pending Party Stories',
  onOpenOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  onFilterOrdersByParty,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const firstTrackRef = useRef<HTMLDivElement | null>(null);
  const closeHoverTimerRef = useRef<number | null>(null);

  const [isOverflowing, setIsOverflowing] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [stripHovered, setStripHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [hoveredPreview, setHoveredPreview] = useState<HoveredPreviewState | null>(null);
  const [activeSlide, setActiveSlide] = useState<{
    partyIndex: number;
    orderIndex: number;
  } | null>(null);
  const [viewedPartyIds, setViewedPartyIds] = useState<Set<string>>(() => new Set());
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Respect user's OS reduced-motion setting
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  // Aggregate strictly parties with active pending orders
  const stories = useMemo<PartyPendingStory[]>(() => {
    const todayIso = getLocalIsoDate();
    const partyById = new Map<string, Party>();
    for (const p of parties) {
      partyById.set(p.id, p);
    }

    const buckets = new Map<string, SalesOrder[]>();
    for (const order of orders) {
      if (order.status === 'Closed' || order.status === 'Cancelled') continue;
      if (order.toleranceClosed) continue;
      const pendingQty = getPendingQty(order);
      if (order.status !== 'Draft' && pendingQty <= 0) continue;

      const key = order.partyId || order.partyName?.trim().toLowerCase() || '';
      if (!key) continue;
      const list = buckets.get(key);
      if (list) {
        list.push(order);
      } else {
        buckets.set(key, [order]);
      }
    }

    const result: PartyPendingStory[] = [];
    for (const [key, partyOrders] of buckets.entries()) {
      const matchedParty = partyById.get(key);
      const sample = partyOrders[0];
      const fullName = matchedParty
        ? getPartyDisplayName(matchedParty)
        : sample.partyName || 'Unnamed Party';
      const baseName = matchedParty?.name || sample.partyName || fullName;

      // Sort each party's pending orders: overdue first, then urgent, then earliest due date
      const sortedOrders = [...partyOrders].sort((a, b) => {
        const aOverdue = Boolean(a.dueDate && a.dueDate < todayIso);
        const bOverdue = Boolean(b.dueDate && b.dueDate < todayIso);
        if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
        const aUrg = a.priority === 'Urgent' || a.priority === 'VIP Dispatch';
        const bUrg = b.priority === 'Urgent' || b.priority === 'VIP Dispatch';
        if (aUrg !== bUrg) return aUrg ? -1 : 1;
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        return (b.orderDate || '').localeCompare(a.orderDate || '');
      });

      let totalPendingQty = 0;
      let totalOrderedQty = 0;
      let totalDispatchedQty = 0;
      let totalPendingValue = 0;
      let hasOverdue = false;
      let hasUrgent = false;
      let earliestDueDate = '';

      for (const ord of sortedOrders) {
        totalPendingQty += getPendingQty(ord);
        totalOrderedQty += Number(ord.totalOrderedQty) || 0;
        totalDispatchedQty += Number(ord.totalDispatchedQty) || 0;
        totalPendingValue += getPendingValue(ord);
        if (ord.dueDate && ord.dueDate < todayIso) hasOverdue = true;
        if (ord.priority === 'Urgent' || ord.priority === 'VIP Dispatch') {
          hasUrgent = true;
        }
        if (ord.dueDate && (!earliestDueDate || ord.dueDate < earliestDueDate)) {
          earliestDueDate = ord.dueDate;
        }
      }

      const primaryUnit =
        sortedOrders[0]?.lineItems?.[0]?.unit || 'Mtr';

      result.push({
        partyId: matchedParty?.id || sample.partyId || key,
        partyName: fullName,
        shortName: getPartyShortLabel(baseName),
        partyCode: matchedParty?.code || sample.partyCode || '',
        city: matchedParty?.city || '',
        initials: getPartyInitials(baseName),
        pendingOrders: sortedOrders,
        pendingOrderCount: sortedOrders.length,
        totalPendingQty,
        totalOrderedQty,
        totalDispatchedQty,
        totalPendingValue,
        primaryUnit,
        hasOverdue,
        hasUrgent,
        earliestDueDate,
      });
    }

    // Rank parties: overdue -> urgent -> highest pending order count -> highest pending qty -> name
    return result.sort((a, b) => {
      if (a.hasOverdue !== b.hasOverdue) return a.hasOverdue ? -1 : 1;
      if (a.hasUrgent !== b.hasUrgent) return a.hasUrgent ? -1 : 1;
      if (b.pendingOrderCount !== a.pendingOrderCount) {
        return b.pendingOrderCount - a.pendingOrderCount;
      }
      if (b.totalPendingQty !== a.totalPendingQty) {
        return b.totalPendingQty - a.totalPendingQty;
      }
      return a.partyName.localeCompare(b.partyName);
    });
  }, [orders, parties]);

  // Measure whether circles exceed container width -> enable adaptive marquee
  useEffect(() => {
    const viewport = viewportRef.current;
    const track = firstTrackRef.current;
    if (!viewport || !track) {
      setIsOverflowing(false);
      return;
    }

    const measure = () => {
      const containerW = viewport.clientWidth;
      const contentW = track.scrollWidth;
      setIsOverflowing(stories.length > 1 && contentW > containerW + 6);
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const ro = new ResizeObserver(measure);
    ro.observe(viewport);
    ro.observe(track);
    return () => ro.disconnect();
  }, [stories.length]);

  // Dismiss hover preview on page scroll so anchor never floats detached
  useEffect(() => {
    if (!hoveredPreview) return;
    const closeOnScroll = () => setHoveredPreview(null);
    window.addEventListener('scroll', closeOnScroll, true);
    window.addEventListener('resize', closeOnScroll);
    return () => {
      window.removeEventListener('scroll', closeOnScroll, true);
      window.removeEventListener('resize', closeOnScroll);
    };
  }, [hoveredPreview]);

  useEffect(() => {
    return () => {
      if (closeHoverTimerRef.current !== null) {
        window.clearTimeout(closeHoverTimerRef.current);
      }
    };
  }, []);

  if (stories.length === 0) {
    return null;
  }

  const totalPendingOrders = stories.reduce((s, st) => s + st.pendingOrderCount, 0);
  const overduePartiesCount = stories.filter((s) => s.hasOverdue).length;

  const shouldMarquee = isOverflowing && !prefersReducedMotion;
  const isMarqueePaused =
    userPaused ||
    stripHovered ||
    focusWithin ||
    hoveredPreview !== null ||
    activeSlide !== null;
  const marqueeDurationSec = Math.max(24, Math.round(stories.length * 3.8));

  const cancelCloseHover = () => {
    if (closeHoverTimerRef.current !== null) {
      window.clearTimeout(closeHoverTimerRef.current);
      closeHoverTimerRef.current = null;
    }
  };

  const scheduleCloseHover = () => {
    cancelCloseHover();
    closeHoverTimerRef.current = window.setTimeout(() => {
      setHoveredPreview(null);
    }, 220);
  };

  const openHoverForButton = (
    el: HTMLButtonElement,
    story: PartyPendingStory,
    partyIndex: number
  ) => {
    // Only show hover preview on non-touch / fine pointer environments
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(hover: none)').matches
    ) {
      return;
    }
    cancelCloseHover();
    const r = el.getBoundingClientRect();
    setHoveredPreview({
      story,
      partyIndex,
      rect: {
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        width: r.width,
      },
    });
  };

  const openStoryModal = (partyIndex: number, orderIndex = 0) => {
    cancelCloseHover();
    setHoveredPreview(null);
    const target = stories[partyIndex];
    if (target) {
      setViewedPartyIds((prev) => {
        if (prev.has(target.partyId)) return prev;
        const next = new Set(prev);
        next.add(target.partyId);
        return next;
      });
    }
    setActiveSlide({ partyIndex, orderIndex });
  };

  const handleChangeSlide = (nextPartyIndex: number, nextOrderIndex: number) => {
    const target = stories[nextPartyIndex];
    if (target) {
      setViewedPartyIds((prev) => {
        if (prev.has(target.partyId)) return prev;
        const next = new Set(prev);
        next.add(target.partyId);
        return next;
      });
    }
    setActiveSlide({ partyIndex: nextPartyIndex, orderIndex: nextOrderIndex });
  };

  const renderStoryCircle = (
    story: PartyPendingStory,
    idx: number,
    isDuplicate = false
  ) => {
    const isViewed = viewedPartyIds.has(story.partyId);
    const isActiveHover = hoveredPreview?.story.partyId === story.partyId;

    const ringGradientClass = isViewed
      ? 'bg-[#C4D0E4]'
      : story.hasOverdue || story.hasUrgent
      ? 'bg-gradient-to-tr from-[#C8102E] via-[#DC2626] to-[#D97706]'
      : 'bg-gradient-to-tr from-[#1B2A5E] via-[#2B438F] to-[#C8102E]';

    const avatarBgClass = isViewed
      ? 'bg-[#354670] text-white/95'
      : story.hasOverdue
      ? 'bg-[#14204A] text-white'
      : 'bg-[#1B2A5E] text-white';

    const counterBgClass =
      story.hasOverdue || story.hasUrgent ? 'bg-[#C8102E]' : 'bg-[#1B2A5E]';

    return (
      <button
        key={`${isDuplicate ? 'dup-' : ''}${story.partyId}`}
        type="button"
        tabIndex={isDuplicate ? -1 : 0}
        aria-label={`${story.partyName}: ${story.pendingOrderCount} pending ${
          story.pendingOrderCount === 1 ? 'order' : 'orders'
        }${story.hasOverdue ? ', includes overdue order' : ''}`}
        onMouseEnter={(e) => openHoverForButton(e.currentTarget, story, idx)}
        onMouseLeave={scheduleCloseHover}
        onFocus={(e) => openHoverForButton(e.currentTarget, story, idx)}
        onBlur={scheduleCloseHover}
        onClick={() => openStoryModal(idx, 0)}
        className="group flex flex-col items-center gap-1.5 w-[74px] shrink-0 cursor-pointer focus-visible:outline-none"
      >
        {/* Outer Instagram/Snapchat Story Ring */}
        <div className="relative">
          <div
            className={`p-[2.5px] rounded-full transition-transform duration-150 ease-out group-hover:scale-[1.06] group-focus-visible:scale-[1.06] group-focus-visible:ring-2 group-focus-visible:ring-[#C8102E] group-focus-visible:ring-offset-2 ${ringGradientClass} ${
              isActiveHover ? 'scale-[1.06]' : ''
            }`}
          >
            <div className="p-[2px] rounded-full bg-white">
              <div
                className={`w-[52px] h-[52px] rounded-full flex items-center justify-center text-[15px] font-bold tracking-tight select-none transition-colors ${avatarBgClass}`}
              >
                {story.initials}
              </div>
            </div>
          </div>

          {/* Compact Pending Order Count Counter */}
          <span
            className={`absolute -bottom-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-full border-2 border-white flex items-center justify-center font-mono tabular-nums text-[10px] font-bold text-white shadow-sm ${counterBgClass}`}
          >
            {story.pendingOrderCount > 99 ? '99+' : story.pendingOrderCount}
          </span>
        </div>

        {/* Single-line Party Short Name */}
        <span
          className={`text-[11px] leading-tight w-full text-center truncate transition-colors ${
            isViewed
              ? 'font-normal text-[#5C6B8A]'
              : 'font-medium text-[#14204A] group-hover:text-[#C8102E]'
          }`}
        >
          {story.shortName}
        </span>
      </button>
    );
  };

  // Compute clamped viewport coordinates for the floating hover popover
  const popoverStyle = (() => {
    if (!hoveredPreview || typeof window === 'undefined') return null;
    const POPOVER_W = 320;
    const MARGIN = 12;
    const centerX = hoveredPreview.rect.left + hoveredPreview.rect.width / 2;
    const clampedLeft = Math.min(
      Math.max(MARGIN, centerX - POPOVER_W / 2),
      Math.max(MARGIN, window.innerWidth - POPOVER_W - MARGIN)
    );
    const spaceBelow = window.innerHeight - hoveredPreview.rect.bottom;
    const placeAbove = spaceBelow < 280 && hoveredPreview.rect.top > 280;
    const top = placeAbove
      ? Math.max(MARGIN, hoveredPreview.rect.top - 6)
      : Math.min(window.innerHeight - MARGIN, hoveredPreview.rect.bottom + 6);

    return {
      left: clampedLeft,
      top,
      placeAbove,
      width: POPOVER_W,
    };
  })();

  const todayIso = getLocalIsoDate();

  return (
    <>
      <section
        aria-label={title}
        className="arcline-surface overflow-hidden"
        onMouseEnter={() => setStripHovered(true)}
        onMouseLeave={() => setStripHovered(false)}
        onFocusCapture={() => setFocusWithin(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setFocusWithin(false);
          }
        }}
      >
        {/* Compact Strip Heading Bar */}
        <div className="px-4 sm:px-5 py-2 border-b border-[#D8E0EE] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0 text-xs">
            <span className="font-semibold text-[#14204A] whitespace-nowrap">
              {title}
            </span>
            <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
            <span className="font-mono tabular-nums text-[11px] text-[#44537A] whitespace-nowrap">
              {stories.length} {stories.length === 1 ? 'party' : 'parties'} ·{' '}
              {totalPendingOrders} pending {totalPendingOrders === 1 ? 'order' : 'orders'}
            </span>
            {overduePartiesCount > 0 && (
              <>
                <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[11px] text-[#C8102E] whitespace-nowrap">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span className="font-mono tabular-nums">{overduePartiesCount}</span> overdue
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-[11px] text-[#5C6B8A] whitespace-nowrap">
              Hover to peek · Click for story
            </span>
            {shouldMarquee && (
              <button
                type="button"
                onClick={() => setUserPaused((p) => !p)}
                title={
                  userPaused
                    ? 'Resume slow marquee scroll'
                    : 'Pause marquee scroll (also pauses automatically on hover)'
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#44537A] hover:text-[#14204A] transition-colors cursor-pointer whitespace-nowrap"
              >
                {userPaused ? (
                  <Play className="w-3 h-3 text-[#5C6B8A]" />
                ) : (
                  <Pause className="w-3 h-3 text-[#C8102E]" />
                )}
                <span>{userPaused ? 'Marquee Paused' : 'Auto Scroll'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Circular Party Stories Track (Static when fitting, Adaptive Marquee on overflow) */}
        <div className="relative py-3.5 px-3 sm:px-4">
          {/* Subtle edge fade masks when marquee is scrolling */}
          {shouldMarquee && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-8 z-10 bg-gradient-to-r from-white to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-8 z-10 bg-gradient-to-l from-white to-transparent"
              />
            </>
          )}

          <div
            ref={viewportRef}
            className={
              shouldMarquee
                ? 'overflow-hidden w-full'
                : 'overflow-x-auto w-full'
            }
          >
            <div
              className={
                shouldMarquee
                  ? `party-story-marquee-track ${
                      isMarqueePaused ? 'party-story-marquee-paused' : ''
                    }`
                  : 'flex w-max'
              }
              style={
                shouldMarquee
                  ? { animationDuration: `${marqueeDurationSec}s` }
                  : undefined
              }
            >
              {/* Primary Track (always measured) */}
              <div
                ref={firstTrackRef}
                className="flex items-start gap-3.5 pr-3.5 shrink-0"
              >
                {stories.map((story, idx) => renderStoryCircle(story, idx, false))}
              </div>

              {/* Seamless Loop Duplicate Track (only when overflowing) */}
              {shouldMarquee && (
                <div
                  aria-hidden="true"
                  className="flex items-start gap-3.5 pr-3.5 shrink-0"
                >
                  {stories.map((story, idx) => renderStoryCircle(story, idx, true))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Viewport-Anchored Hover Quick Preview Card */}
      {hoveredPreview &&
        popoverStyle &&
        !activeSlide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            onMouseEnter={cancelCloseHover}
            onMouseLeave={scheduleCloseHover}
            style={{
              position: 'fixed',
              left: `${popoverStyle.left}px`,
              top: `${popoverStyle.top}px`,
              width: `${popoverStyle.width}px`,
              transform: popoverStyle.placeAbove ? 'translateY(-100%)' : undefined,
              zIndex: 80,
            }}
            className="bg-white border border-[#D8E0EE] rounded-xl shadow-2xl overflow-hidden text-xs"
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 bg-[#F8FAFD] border-b border-[#D8E0EE] flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-[#14204A] truncate">
                  {hoveredPreview.story.partyName}
                </div>
                <div className="text-[11px] text-[#5C6B8A] flex items-center gap-1.5 mt-0.5 font-mono tabular-nums">
                  {hoveredPreview.story.city && (
                    <>
                      <span className="font-sans truncate">
                        {hoveredPreview.story.city}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="font-semibold text-[#1B2A5E]">
                    {hoveredPreview.story.pendingOrderCount} pending
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {hoveredPreview.story.totalPendingQty.toLocaleString('en-IN')}{' '}
                    {hoveredPreview.story.primaryUnit}
                  </span>
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="font-semibold text-[#14204A]">
                  {formatMoney(hoveredPreview.story.totalPendingValue, currency)}
                </div>
                <div className="text-[10px] text-[#5C6B8A]">pending bal</div>
              </div>
            </div>

            {/* Top 3 Pending Orders List */}
            <div className="divide-y divide-[#ECEEF2]">
              {hoveredPreview.story.pendingOrders.slice(0, 3).map((ord) => {
                const remQty = getPendingQty(ord);
                const ordUnit =
                  ord.lineItems?.[0]?.unit || hoveredPreview.story.primaryUnit;
                const isOverdue = Boolean(ord.dueDate && ord.dueDate < todayIso);
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => {
                      setHoveredPreview(null);
                      onOpenOrder(ord.id);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#F6F9FE] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                          {ord.globalOrderNumber}
                        </span>
                        <span
                          className={`text-[10px] font-semibold ${getStatusTextClass(
                            ord.status
                          )}`}
                        >
                          {ord.status}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#5C6B8A] truncate mt-0.5">
                        {ord.lineItems?.[0]?.itemName || 'Order items'}
                        {(ord.lineItems?.length || 0) > 1
                          ? ` +${(ord.lineItems?.length || 1) - 1} more`
                          : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-[11px] font-semibold text-amber-700">
                        {remQty.toLocaleString('en-IN')} {ordUnit}
                      </div>
                      {ord.dueDate && (
                        <div
                          className={`text-[10px] ${
                            isOverdue ? 'font-semibold text-rose-700' : 'text-[#5C6B8A]'
                          }`}
                        >
                          {isOverdue ? `Overdue ${ord.dueDate}` : `Due ${ord.dueDate}`}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
              {hoveredPreview.story.pendingOrderCount > 3 && (
                <div className="px-3.5 py-1.5 text-[11px] text-[#5C6B8A] bg-[#FAFBFD] text-center">
                  +{hoveredPreview.story.pendingOrderCount - 3} more pending{' '}
                  {hoveredPreview.story.pendingOrderCount - 3 === 1 ? 'order' : 'orders'}
                </div>
              )}
            </div>

            {/* Quick Action Footer */}
            <div className="px-3.5 py-2 bg-[#F8FAFD] border-t border-[#D8E0EE] flex items-center justify-between gap-2">
              {onOpenPartyProfile ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = hoveredPreview.story;
                    setHoveredPreview(null);
                    onOpenPartyProfile({
                      partyId: target.partyId,
                      partyName: target.partyName,
                    });
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2D3B63] hover:text-[#14204A] hover:underline cursor-pointer"
                >
                  <Building2 className="w-3 h-3 text-[#5C6B8A]" />
                  Party Profile
                </button>
              ) : (
                <span className="text-[11px] text-[#5C6B8A]">
                  Click circle for full story
                </span>
              )}
              <button
                type="button"
                onClick={() => openStoryModal(hoveredPreview.partyIndex, 0)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C8102E] hover:underline cursor-pointer"
              >
                <Eye className="w-3 h-3" />
                Open Story
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Full Interactive Story Viewer Modal */}
      {activeSlide && (
        <PartyStoryViewerModal
          stories={stories}
          partyIndex={activeSlide.partyIndex}
          orderIndex={activeSlide.orderIndex}
          currency={currency}
          viewedPartyIds={viewedPartyIds}
          onChangeSlide={handleChangeSlide}
          onClose={() => setActiveSlide(null)}
          onOpenOrder={onOpenOrder}
          onOpenPartyProfile={onOpenPartyProfile}
          onOpenItemProfile={onOpenItemProfile}
          onFilterOrdersByParty={onFilterOrdersByParty}
        />
      )}
    </>
  );
};
