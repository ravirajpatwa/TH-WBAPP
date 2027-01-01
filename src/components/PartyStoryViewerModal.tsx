import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Filter,
  Pause,
  Play,
  Truck,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  formatMoney,
  getLocalIsoDate,
  getStatusTextClass,
  SalesOrder,
} from '../types';
import { CircleProgress } from './CircleProgress';

export interface PartyPendingStory {
  partyId: string;
  partyName: string;
  shortName: string;
  partyCode: string;
  city: string;
  initials: string;
  pendingOrders: SalesOrder[];
  pendingOrderCount: number;
  totalPendingQty: number;
  totalOrderedQty: number;
  totalDispatchedQty: number;
  totalPendingValue: number;
  primaryUnit: string;
  hasOverdue: boolean;
  hasUrgent: boolean;
  earliestDueDate: string;
}

interface PartyStoryViewerModalProps {
  stories: PartyPendingStory[];
  partyIndex: number;
  orderIndex: number;
  currency: CurrencyCode;
  viewedPartyIds: Set<string>;
  onChangeSlide: (nextPartyIndex: number, nextOrderIndex: number) => void;
  onClose: () => void;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onFilterOrdersByParty?: (partyId: string) => void;
}

const SLIDE_DURATION_MS = 7500;

function getOrderPendingQty(order: SalesOrder): number {
  return Math.max(
    0,
    (Number(order.totalOrderedQty) || 0) - (Number(order.totalDispatchedQty) || 0)
  );
}

function getOrderPendingValue(order: SalesOrder): number {
  const ordered = Number(order.totalOrderedQty) || 0;
  const pending = getOrderPendingQty(order);
  if (ordered <= 0) return Number(order.totalAmount) || 0;
  return Math.round(((Number(order.totalAmount) || 0) * pending) / ordered);
}

function getOverdueDays(dueDate?: string): number {
  if (!dueDate) return 0;
  const todayIso = getLocalIsoDate();
  if (dueDate >= todayIso) return 0;
  const dueMs = new Date(`${dueDate}T00:00:00`).getTime();
  const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) return 0;
  return Math.max(0, Math.round((todayMs - dueMs) / 86_400_000));
}

export const PartyStoryViewerModal: React.FC<PartyStoryViewerModalProps> = ({
  stories,
  partyIndex,
  orderIndex,
  currency,
  viewedPartyIds,
  onChangeSlide,
  onClose,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  onFilterOrdersByParty,
}) => {
  const [paused, setPaused] = useState(false);

  const safePartyIdx = Math.min(Math.max(0, partyIndex), Math.max(0, stories.length - 1));
  const currentStory = stories[safePartyIdx];
  const currentOrders = currentStory?.pendingOrders || [];
  const safeOrderIdx = Math.min(
    Math.max(0, orderIndex),
    Math.max(0, currentOrders.length - 1)
  );
  const currentOrder = currentOrders[safeOrderIdx];

  const hasPrev = safeOrderIdx > 0 || safePartyIdx > 0;
  const hasNext =
    safeOrderIdx < currentOrders.length - 1 || safePartyIdx < stories.length - 1;

  const goNext = () => {
    if (!currentStory) return;
    if (safeOrderIdx < currentOrders.length - 1) {
      onChangeSlide(safePartyIdx, safeOrderIdx + 1);
    } else if (safePartyIdx < stories.length - 1) {
      onChangeSlide(safePartyIdx + 1, 0);
    } else {
      onClose();
    }
  };

  const goPrev = () => {
    if (!currentStory) return;
    if (safeOrderIdx > 0) {
      onChangeSlide(safePartyIdx, safeOrderIdx - 1);
    } else if (safePartyIdx > 0) {
      const prevStory = stories[safePartyIdx - 1];
      onChangeSlide(
        safePartyIdx - 1,
        Math.max(0, (prevStory?.pendingOrders.length || 1) - 1)
      );
    }
  };

  const navRef = useRef({ goNext, goPrev, onClose });
  navRef.current = { goNext, goPrev, onClose };

  // Auto-advance timer (respects paused state and reduced motion)
  useEffect(() => {
    if (!currentOrder || paused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      navRef.current.goNext();
    }, SLIDE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [safePartyIdx, safeOrderIdx, currentOrder?.id, paused, stories.length, currentOrders.length]);

  // Keyboard navigation: Escape, ArrowLeft, ArrowRight, Space
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        navRef.current.onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        navRef.current.goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navRef.current.goPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!currentStory || !currentOrder || typeof document === 'undefined') {
    return null;
  }

  const orderedQty = Number(currentOrder.totalOrderedQty) || 0;
  const dispatchedQty = Number(currentOrder.totalDispatchedQty) || 0;
  const pendingQty = getOrderPendingQty(currentOrder);
  const pendingValue = getOrderPendingValue(currentOrder);
  const completionPct =
    orderedQty > 0 ? Math.min(100, Math.round((dispatchedQty / orderedQty) * 100)) : 0;
  const overdueDays = getOverdueDays(currentOrder.dueDate);
  const orderUnit = currentOrder.lineItems?.[0]?.unit || currentStory.primaryUnit || 'Mtr';

  const pendingLines = (currentOrder.lineItems || []).filter((line) => {
    const rem = Math.max(0, (Number(line.orderedQty) || 0) - (Number(line.dispatchedQty) || 0));
    return currentOrder.status === 'Draft' || rem > 0;
  });
  const displayLines = pendingLines.slice(0, 6);
  const extraLinesCount = Math.max(0, pendingLines.length - displayLines.length);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-[#0B132B]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Pending order story for ${currentStory.partyName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-xl flex flex-col gap-3">
        {/* Desktop Side Prev/Next Arrows */}
        {hasPrev && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous pending order story"
            className="hidden md:flex items-center justify-center w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#14204A] shadow-lg border border-[#D8E0EE] absolute -left-14 top-1/2 -translate-y-1/2 transition-transform hover:scale-105 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Next pending order story"
            className="hidden md:flex items-center justify-center w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#14204A] shadow-lg border border-[#D8E0EE] absolute -right-14 top-1/2 -translate-y-1/2 transition-transform hover:scale-105 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {/* Main Story Card */}
        <div
          className="bg-white border border-[#D8E0EE] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          {/* Top Story Progress Bar Header (Royal Siam Navy surface) */}
          <div className="bg-[#14204A] text-white px-4 sm:px-5 pt-3 pb-3.5 space-y-3 shrink-0">
            {/* Segmented Order Progress Bars */}
            <div className="flex items-center gap-1.5" aria-label="Order story progress">
              {currentOrders.map((ord, idx) => {
                const isPast = idx < safeOrderIdx;
                const isActive = idx === safeOrderIdx;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onChangeSlide(safePartyIdx, idx)}
                    aria-label={`Jump to order ${ord.globalOrderNumber}`}
                    className="flex-1 h-1.5 rounded-full bg-white/25 overflow-hidden cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  >
                    {isPast && <div className="h-full w-full bg-white rounded-full" />}
                    {isActive && (
                      <div
                        key={`${currentStory.partyId}-${ord.id}`}
                        className={`h-full w-full bg-[#FDE047] rounded-full party-story-progress-bar ${
                          paused ? 'party-story-marquee-paused' : ''
                        }`}
                        style={{ animationDuration: `${SLIDE_DURATION_MS}ms` }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Party Identity Header */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`p-[2px] rounded-full shrink-0 ${
                    currentStory.hasOverdue || currentStory.hasUrgent
                      ? 'bg-gradient-to-tr from-[#C8102E] via-[#EA580C] to-[#F59E0B]'
                      : 'bg-gradient-to-tr from-[#C8102E] via-white to-[#60A5FA]'
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-[#1B2A5E] border-2 border-[#14204A] flex items-center justify-center text-sm font-bold text-white tracking-tight">
                    {currentStory.initials}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-sm sm:text-base font-semibold text-white truncate">
                      {currentStory.partyName}
                    </h3>
                    {currentStory.partyCode && (
                      <span className="font-mono text-[11px] text-white/75 shrink-0">
                        {currentStory.partyCode}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-white/75 flex flex-wrap items-center gap-x-1.5 font-mono tabular-nums">
                    {currentStory.city && (
                      <>
                        <span className="font-sans">{currentStory.city}</span>
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>
                      Order {safeOrderIdx + 1} of {currentOrders.length}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Party {safePartyIdx + 1}/{stories.length}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Resume story auto-advance' : 'Pause story auto-advance'}
                  title={paused ? 'Resume auto-advance (Space)' : 'Pause auto-advance (Space)'}
                  className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close party story viewer"
                  className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Order Briefing Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* Order Ref + Status + Fulfillment Ring */}
            <div className="flex items-start justify-between gap-4 pb-3.5 border-b border-[#E8EEF7]">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono tabular-nums text-base font-bold text-[#14204A]">
                    {currentOrder.globalOrderNumber}
                  </span>
                  {currentOrder.partyOrderNumber && (
                    <span className="font-mono text-xs text-[#5C6B8A]">
                      {currentOrder.partyOrderNumber}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className={`font-semibold ${getStatusTextClass(currentOrder.status)}`}>
                    {currentOrder.status}
                  </span>
                  {currentOrder.priority && currentOrder.priority !== 'Normal' && (
                    <>
                      <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                      <span className="font-semibold text-[#C8102E]">
                        {currentOrder.priority}
                      </span>
                    </>
                  )}
                  {currentOrder.poRef && (
                    <>
                      <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                      <span className="font-mono text-[11px] text-[#5C6B8A]">
                        PO: {currentOrder.poRef}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                  {currentOrder.orderDate && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#8A96B3]" />
                      Booked {currentOrder.orderDate}
                    </span>
                  )}
                  {currentOrder.dueDate && (
                    <span
                      className={
                        overdueDays > 0
                          ? 'inline-flex items-center gap-1 font-semibold text-rose-700'
                          : 'inline-flex items-center gap-1 text-[#2D3B63]'
                      }
                    >
                      {overdueDays > 0 && <AlertTriangle className="w-3 h-3 shrink-0" />}
                      Due {currentOrder.dueDate}
                      {overdueDays > 0 ? ` (${overdueDays}d overdue)` : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="shrink-0 flex flex-col items-center">
                <CircleProgress
                  percentage={completionPct}
                  size={56}
                  strokeWidth={4.5}
                />
                <span className="text-[10px] text-[#5C6B8A] mt-1 font-medium">
                  Dispatched
                </span>
              </div>
            </div>

            {/* Compact Tabular Metrics Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-[#D8E0EE] bg-[#F8FAFD] px-3 py-2.5">
                <div className="text-[11px] text-[#5C6B8A]">Pending Qty</div>
                <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 mt-0.5 truncate">
                  {pendingQty.toLocaleString('en-IN')}{' '}
                  <span className="text-[11px] font-normal text-[#5C6B8A]">{orderUnit}</span>
                </div>
              </div>
              <div className="rounded-xl border border-[#D8E0EE] bg-[#F8FAFD] px-3 py-2.5">
                <div className="text-[11px] text-[#5C6B8A]">Dispatched</div>
                <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-[#14204A] mt-0.5 truncate">
                  {dispatchedQty.toLocaleString('en-IN')}
                  <span className="text-[11px] font-normal text-[#5C6B8A]">
                    /{orderedQty.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-[#D8E0EE] bg-[#F8FAFD] px-3 py-2.5">
                <div className="text-[11px] text-[#5C6B8A]">Pending Value</div>
                <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-[#14204A] mt-0.5 truncate">
                  {formatMoney(pendingValue, currency)}
                </div>
              </div>
            </div>

            {/* Pending Line Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#14204A]">
                  Pending Qualities ({pendingLines.length})
                </span>
                {currentOrder.transport && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#5C6B8A] truncate max-w-[200px]">
                    <Truck className="w-3 h-3 text-[#C8102E] shrink-0" />
                    <span className="truncate">{currentOrder.transport}</span>
                  </span>
                )}
              </div>

              {displayLines.length === 0 ? (
                <div className="py-4 text-center text-xs text-[#5C6B8A] border border-[#E8EEF7] rounded-xl">
                  All line items settled on this order.
                </div>
              ) : (
                <div className="border border-[#D8E0EE] rounded-xl divide-y divide-[#ECEEF2] overflow-hidden">
                  {displayLines.map((line, i) => {
                    const lineOrdered = Number(line.orderedQty) || 0;
                    const lineDispatched = Number(line.dispatchedQty) || 0;
                    const lineRem = Math.max(0, lineOrdered - lineDispatched);
                    return (
                      <div
                        key={`${currentOrder.id}-line-${i}`}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white hover:bg-[#F8FAFD] transition-colors"
                      >
                        <div className="min-w-0">
                          {onOpenItemProfile ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenItemProfile({
                                  itemId: line.itemId,
                                  itemName: line.itemName,
                                  sku: line.sku,
                                });
                              }}
                              className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline text-left truncate block max-w-full cursor-pointer"
                            >
                              {line.itemName}
                            </button>
                          ) : (
                            <div className="font-medium text-[#14204A] truncate">
                              {line.itemName}
                            </div>
                          )}
                          {line.shade && (
                            <div className="text-[11px] text-[#5C6B8A] truncate">
                              Shade: {line.shade}
                            </div>
                          )}
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="font-semibold text-amber-700">
                            {lineRem.toLocaleString('en-IN')} {line.unit || orderUnit}
                          </div>
                          <div className="text-[10px] text-[#5C6B8A]">
                            of {lineOrdered.toLocaleString('en-IN')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {extraLinesCount > 0 && (
                    <div className="px-3.5 py-2 text-[11px] text-[#5C6B8A] bg-[#F8FAFD] text-center">
                      +{extraLinesCount} more pending line{' '}
                      {extraLinesCount === 1 ? 'item' : 'items'} — open full order to view all
                    </div>
                  )}
                </div>
              )}
            </div>

            {currentOrder.notes && (
              <div className="text-xs text-[#44537A] bg-[#F8FAFD] border border-[#E8EEF7] rounded-xl px-3.5 py-2.5 leading-relaxed">
                <span className="font-semibold text-[#14204A]">Note:</span>{' '}
                {currentOrder.notes}
              </div>
            )}
          </div>

          {/* Action Footer + Mobile Prev/Next */}
          <div className="px-4 sm:px-5 py-3 border-t border-[#D8E0EE] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 md:hidden">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={goPrev}
                aria-label="Previous order"
                className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={goNext}
                aria-label="Next order"
                className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {onOpenPartyProfile && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPartyProfile({
                      partyId: currentStory.partyId,
                      partyName: currentStory.partyName,
                    });
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Building2 className="w-3.5 h-3.5 text-[#1B2A5E]" />
                  Party Profile
                </button>
              )}
              {onFilterOrdersByParty && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onFilterOrdersByParty(currentStory.partyId);
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Filter className="w-3.5 h-3.5 text-[#5C6B8A]" />
                  All Party Orders
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrder(currentOrder.id);
                }}
                className="btn-primary px-3.5 py-1.5 text-xs"
              >
                Open Full Order
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Party Switcher Rail */}
        {stories.length > 1 && (
          <div className="bg-[#14204A]/90 border border-white/15 rounded-xl px-3 py-2 overflow-x-auto">
            <div className="flex items-center gap-2.5 w-max mx-auto">
              {stories.map((st, idx) => {
                const isCurrent = idx === safePartyIdx;
                const isViewed = viewedPartyIds.has(st.partyId);
                return (
                  <button
                    key={st.partyId}
                    type="button"
                    onClick={() => onChangeSlide(idx, 0)}
                    title={`${st.partyName} (${st.pendingOrderCount} pending)`}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isCurrent
                        ? 'bg-white text-[#14204A] font-semibold'
                        : isViewed
                        ? 'text-white/65 hover:text-white hover:bg-white/10'
                        : 'text-white hover:bg-white/10'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                        isCurrent
                          ? 'bg-[#C8102E] text-white'
                          : 'bg-white/15 text-white'
                      }`}
                    >
                      {st.initials}
                    </span>
                    <span className="text-[11px] max-w-[90px] truncate">
                      {st.shortName}
                    </span>
                    <span
                      className={`font-mono tabular-nums text-[10px] ${
                        isCurrent ? 'text-[#C8102E]' : 'text-white/65'
                      }`}
                    >
                      {st.pendingOrderCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
