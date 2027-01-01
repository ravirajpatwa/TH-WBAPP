import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Info,
  PackageX,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  computeOrderMetrics,
  CurrencyCode,
  formatMoney,
  formatQualityWithSub,
  getLinePendingQty,
  getLineScrappedQty,
  recomputeOrderStatus,
  SalesOrder,
  SCRAP_REASON_PRESETS,
  ScrapOrderPayload,
} from '../types';

interface ScrapOrderModalProps {
  open: boolean;
  order: SalesOrder | null;
  currency: CurrencyCode;
  onClose: () => void;
  onConfirmScrap: (order: SalesOrder, payload: ScrapOrderPayload) => Promise<void>;
}

export const ScrapOrderModal: React.FC<ScrapOrderModalProps> = ({
  open,
  order,
  currency,
  onClose,
  onConfirmScrap,
}) => {
  const [mode, setMode] = useState<'partial' | 'full'>('partial');
  const [lineDrafts, setLineDrafts] = useState<Record<number, string>>({});
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open || !order) return;
    const hasDispatched = (order.totalDispatchedQty || 0) > 0;
    setMode(hasDispatched ? 'partial' : 'partial');
    const initial: Record<number, string> = {};
    order.lineItems.forEach((_, idx) => {
      initial[idx] = '';
    });
    setLineDrafts(initial);
    setReason('');
    setErrorMsg('');
    setSubmitting(false);
  }, [open, order]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, submitting, onClose]);

  const lineRows = useMemo(() => {
    if (!order) return [];
    return order.lineItems.map((line, index) => {
      const ordered = Math.max(0, Number(line.orderedQty) || 0);
      const dispatched = Math.max(0, Number(line.dispatchedQty) || 0);
      const alreadyScrapped = getLineScrappedQty(line);
      const availablePending = getLinePendingQty(line, order.toleranceClosed);
      const rawDraft = lineDrafts[index] ?? '';
      const parsedDraft = rawDraft.trim() === '' ? 0 : Number(rawDraft);
      const validPartialDelta =
        Number.isFinite(parsedDraft) && parsedDraft > 0
          ? Math.min(availablePending, Math.round(parsedDraft * 100) / 100)
          : 0;
      const effectiveDelta = mode === 'full' ? availablePending : validPartialDelta;
      const remainingAfter = Math.max(
        0,
        Math.round((availablePending - effectiveDelta) * 100) / 100
      );
      const scrapValue = Math.round(effectiveDelta * (Number(line.rate) || 0));
      return {
        index,
        line,
        ordered,
        dispatched,
        alreadyScrapped,
        availablePending,
        rawDraft,
        effectiveDelta,
        remainingAfter,
        scrapValue,
      };
    });
  }, [order, lineDrafts, mode]);

  const preview = useMemo(() => {
    if (!order) {
      return {
        totalAvailablePending: 0,
        totalDeltaQty: 0,
        totalDeltaValue: 0,
        affectedLines: 0,
        currentTotalAmount: 0,
        revisedTotalAmount: 0,
        revisedStatus: 'Open' as SalesOrder['status'],
        willBecomeFullCancel: false,
      };
    }

    const totalAvailablePending =
      Math.round(lineRows.reduce((s, r) => s + r.availablePending, 0) * 100) / 100;
    const totalDeltaQty =
      Math.round(lineRows.reduce((s, r) => s + r.effectiveDelta, 0) * 100) / 100;
    const totalDeltaValue = lineRows.reduce((s, r) => s + r.scrapValue, 0);
    const affectedLines = lineRows.filter((r) => r.effectiveDelta > 0).length;

    const simulatedLines = order.lineItems.map((line, idx) => {
      const row = lineRows[idx];
      const nextScrapped =
        Math.round(((row?.alreadyScrapped || 0) + (row?.effectiveDelta || 0)) * 100) / 100;
      return {
        ...line,
        scrappedQty: nextScrapped,
      };
    });

    const currentMetrics = computeOrderMetrics(
      order.lineItems,
      order.toleranceClosed,
      { type: order.discountType, value: order.discountValue },
      { transportCharges: order.transportCharges, roundOff: order.roundOff }
    );
    const nextMetrics = computeOrderMetrics(
      simulatedLines,
      order.toleranceClosed,
      { type: order.discountType, value: order.discountValue },
      { transportCharges: order.transportCharges, roundOff: order.roundOff }
    );

    const revisedStatus: SalesOrder['status'] =
      nextMetrics.netOrderedQty <= 0 &&
      nextMetrics.totalDispatchedQty <= 0 &&
      nextMetrics.totalScrappedQty > 0
        ? 'Cancelled'
        : recomputeOrderStatus(
            order.status,
            nextMetrics.totalOrderedQty,
            nextMetrics.totalDispatchedQty,
            order.invoiceNumber || '',
            order.lrNumber || '',
            order.toleranceClosed,
            simulatedLines
          );

    return {
      totalAvailablePending,
      totalDeltaQty,
      totalDeltaValue,
      affectedLines,
      currentTotalAmount: currentMetrics.totalAmount,
      revisedTotalAmount: nextMetrics.totalAmount,
      revisedStatus,
      willBecomeFullCancel: revisedStatus === 'Cancelled',
    };
  }, [order, lineRows]);

  if (!open || !order) return null;

  const hasDispatched = (order.totalDispatchedQty || 0) > 0;
  const fullModeLabel = hasDispatched
    ? 'Short-Close All Remaining'
    : 'Cancel Entire Order';

  const handleSetLineQty = (index: number, value: string, maxPending: number) => {
    setErrorMsg('');
    if (value.trim() === '') {
      setLineDrafts((prev) => ({ ...prev, [index]: '' }));
      return;
    }
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return;
    if (num > maxPending) {
      setLineDrafts((prev) => ({ ...prev, [index]: String(maxPending) }));
      return;
    }
    setLineDrafts((prev) => ({ ...prev, [index]: value }));
  };

  const handleSelectAllPending = () => {
    const next: Record<number, string> = {};
    lineRows.forEach((row) => {
      next[row.index] = row.availablePending > 0 ? String(row.availablePending) : '';
    });
    setLineDrafts(next);
    setErrorMsg('');
  };

  const handleClearAllDrafts = () => {
    const next: Record<number, string> = {};
    lineRows.forEach((row) => {
      next[row.index] = '';
    });
    setLineDrafts(next);
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setErrorMsg('Please select or enter a clear reason for scrapping or cancelling.');
      return;
    }
    if (preview.totalDeltaQty <= 0) {
      setErrorMsg('Enter a scrap quantity greater than 0 on at least one pending line item.');
      return;
    }

    const lineScraps = lineRows
      .filter((row) => row.effectiveDelta > 0)
      .map((row) => ({
        lineIndex: row.index,
        scrapQtyDelta: row.effectiveDelta,
      }));

    setSubmitting(true);
    setErrorMsg('');
    try {
      await onConfirmScrap(order, {
        mode,
        lineScraps,
        reason: trimmedReason,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to scrap or cancel order. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1437]/55 backdrop-blur-[1px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scrap-order-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-white border border-[#D8E0EE] rounded-md shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#FFF5F6] border-b border-[#F5C6CE] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded bg-[#C8102E] text-white flex items-center justify-center shrink-0 mt-0.5">
              <Ban className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <h2
                  id="scrap-order-modal-title"
                  className="text-[15px] font-bold text-[#14204A] tracking-tight"
                >
                  Scrap / Cancel Order
                </h2>
                <span className="font-mono text-[12px] font-bold text-[#C8102E] bg-white border border-[#F5C6CE] px-2 py-0.5 rounded">
                  {order.globalOrderNumber}
                </span>
                {order.partyOrderNumber && (
                  <span className="font-mono text-[11px] text-[#5C6B8A] bg-white border border-[#D8E0EE] px-2 py-0.5 rounded">
                    {order.partyOrderNumber}
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#5C6B8A] mt-0.5 truncate">
                {order.partyName} · Original ordered qty is preserved in audit history; scrapped qty is tracked separately.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded text-[#5C6B8A] hover:text-[#14204A] hover:bg-white/80 border border-transparent hover:border-[#D8E0EE] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto flex flex-col">
          <div className="p-5 space-y-4 flex-1">
            {/* Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('partial');
                  setErrorMsg('');
                }}
                className={`text-left p-3 rounded border transition-colors ${
                  mode === 'partial'
                    ? 'bg-[#14204A] text-white border-[#14204A]'
                    : 'bg-[#F8FAFD] text-[#14204A] border-[#D8E0EE] hover:border-[#14204A]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold flex items-center gap-1.5">
                    <PackageX className="w-4 h-4" />
                    Partial / Line-Item Scrap
                  </span>
                  {mode === 'partial' && <Check className="w-4 h-4 text-white" />}
                </div>
                <p
                  className={`text-[11px] mt-1 ${
                    mode === 'partial' ? 'text-white/80' : 'text-[#5C6B8A]'
                  }`}
                >
                  Scrap specific pending quantities on individual lines or cancel whole lines.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('full');
                  setErrorMsg('');
                }}
                className={`text-left p-3 rounded border transition-colors ${
                  mode === 'full'
                    ? 'bg-[#C8102E] text-white border-[#C8102E]'
                    : 'bg-[#FFF9FA] text-[#14204A] border-[#F5C6CE] hover:border-[#C8102E]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold flex items-center gap-1.5">
                    <Ban className="w-4 h-4" />
                    {fullModeLabel}
                  </span>
                  {mode === 'full' && <Check className="w-4 h-4 text-white" />}
                </div>
                <p
                  className={`text-[11px] mt-1 ${
                    mode === 'full' ? 'text-white/85' : 'text-[#5C6B8A]'
                  }`}
                >
                  {hasDispatched
                    ? 'Scraps all remaining undispatched balance while keeping already-shipped goods intact.'
                    : 'Scraps 100% of pending quantities and marks this order as Cancelled.'}
                </p>
              </button>
            </div>

            {/* Dispatched protection banner */}
            {hasDispatched && (
              <div className="flex items-start gap-2.5 p-3 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[12px]">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">
                    {order.totalDispatchedQty.toLocaleString('en-IN')} units already dispatched.
                  </span>{' '}
                  Dispatched quantities are locked and cannot be scrapped. Only the remaining undispatched balance ({preview.totalAvailablePending.toLocaleString('en-IN')}) can be scrapped or short-closed.
                </div>
              </div>
            )}

            {preview.totalAvailablePending <= 0 ? (
              <div className="p-4 rounded bg-[#F8FAFD] border border-[#D8E0EE] text-center text-[13px] text-[#5C6B8A]">
                There is no remaining pending quantity available to scrap on this order.
              </div>
            ) : (
              /* Line Items Table */
              <div className="border border-[#D8E0EE] rounded overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F4F6FA] border-b border-[#D8E0EE] flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                    Line Items ({order.lineItems.length})
                  </span>
                  {mode === 'partial' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSelectAllPending}
                        className="text-[11px] font-semibold text-[#C8102E] hover:underline"
                      >
                        Scrap All Pending
                      </button>
                      <span className="text-[#CBD5E1]">|</span>
                      <button
                        type="button"
                        onClick={handleClearAllDrafts}
                        className="text-[11px] font-semibold text-[#5C6B8A] hover:text-[#14204A] inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-white text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                        <th className="py-2 px-3">Item / Quality / Shade</th>
                        <th className="py-2 px-2.5 text-right">Ordered</th>
                        <th className="py-2 px-2.5 text-right">Dispatched</th>
                        <th className="py-2 px-2.5 text-right">Scrapped</th>
                        <th className="py-2 px-2.5 text-right">Pending</th>
                        <th className="py-2 px-3 text-right w-40">Scrap Now</th>
                        <th className="py-2 px-3 text-right">Value Impact</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF1F7] text-[12px]">
                      {lineRows.map((row) => {
                        const isLocked = row.availablePending <= 0;
                        const isFullScrap =
                          row.effectiveDelta > 0 && row.effectiveDelta >= row.availablePending;
                        return (
                          <tr
                            key={`${row.line.itemId}-${row.index}`}
                            className={
                              row.effectiveDelta > 0
                                ? 'bg-[#FFF5F6]/70'
                                : isLocked
                                ? 'bg-[#F8FAFD] text-[#94A3B8]'
                                : 'bg-white'
                            }
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#14204A] leading-tight">
                                {formatQualityWithSub(row.line.itemName, row.line.subQuality)}
                              </div>
                              <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex items-center gap-1.5 flex-wrap">
                                <span>{row.line.shade || 'Standard'}</span>
                                <span>·</span>
                                <span className="font-mono">
                                  {formatMoney(row.line.rate, currency)}/{row.line.unit}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#14204A]">
                              {row.ordered.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {row.dispatched.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#C8102E]">
                              {row.alreadyScrapped > 0
                                ? row.alreadyScrapped.toLocaleString('en-IN')
                                : '—'}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-[#14204A]">
                              {row.availablePending.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {isLocked ? (
                                <span className="text-[11px] text-[#94A3B8] italic">Locked</span>
                              ) : mode === 'full' ? (
                                <span className="inline-flex items-center font-mono tabular-nums font-bold text-[#C8102E] bg-white border border-[#F5C6CE] px-2 py-1 rounded">
                                  −{row.availablePending.toLocaleString('en-IN')} {row.line.unit}
                                </span>
                              ) : (
                                <div className="flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={row.availablePending}
                                    step="any"
                                    value={row.rawDraft}
                                    onChange={(e) =>
                                      handleSetLineQty(
                                        row.index,
                                        e.target.value,
                                        row.availablePending
                                      )
                                    }
                                    placeholder="0"
                                    aria-label={`Scrap quantity for ${row.line.itemName}`}
                                    className="w-20 px-2 py-1 text-right font-mono tabular-nums text-[12px] border border-[#CBD5E1] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSetLineQty(
                                        row.index,
                                        isFullScrap ? '' : String(row.availablePending),
                                        row.availablePending
                                      )
                                    }
                                    className={`px-1.5 py-1 rounded text-[10px] font-bold border transition-colors ${
                                      isFullScrap
                                        ? 'bg-[#C8102E] text-white border-[#C8102E]'
                                        : 'bg-[#F4F6FA] text-[#5C6B8A] border-[#D8E0EE] hover:border-[#C8102E] hover:text-[#C8102E]'
                                    }`}
                                    title={isFullScrap ? 'Clear line scrap' : 'Scrap full pending qty'}
                                  >
                                    {isFullScrap ? 'Max' : 'All'}
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {row.scrapValue > 0 ? (
                                <span className="font-semibold text-[#C8102E]">
                                  −{formatMoney(row.scrapValue, currency)}
                                </span>
                              ) : (
                                <span className="text-[#94A3B8]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Reason Selector + Mandatory Text */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="scrap-reason-input"
                  className="text-[12px] font-bold text-[#14204A]"
                >
                  Reason for Scrap / Cancellation <span className="text-[#C8102E]">*</span>
                </label>
                <span className="text-[11px] text-[#5C6B8A]">
                  Recorded permanently in Order Timeline & Audit Log
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SCRAP_REASON_PRESETS.map((preset) => {
                  const active = reason.trim() === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setReason(preset);
                        setErrorMsg('');
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                        active
                          ? 'bg-[#14204A] text-white border-[#14204A]'
                          : 'bg-[#F8FAFD] text-[#475569] border-[#D8E0EE] hover:border-[#14204A]/50 hover:text-[#14204A]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>

              <input
                id="scrap-reason-input"
                type="text"
                maxLength={280}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Enter specific reason (e.g., Buyer requested short-close on Shade 04 due to dye lot delay)..."
                className="w-full px-3 py-2 text-[13px] border border-[#CBD5E1] rounded bg-white text-[#14204A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#14204A]"
                required
              />
            </div>

            {/* Live Impact Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded bg-[#F8FAFD] border border-[#D8E0EE]">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Scrapping Now
                </div>
                <div className="font-mono tabular-nums text-[15px] font-bold text-[#C8102E] mt-0.5">
                  {preview.totalDeltaQty.toLocaleString('en-IN')} qty
                </div>
                <div className="text-[11px] text-[#5C6B8A]">
                  {preview.affectedLines} line{preview.affectedLines === 1 ? '' : 's'}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Scrapped Value
                </div>
                <div className="font-mono tabular-nums text-[15px] font-bold text-[#C8102E] mt-0.5">
                  −{formatMoney(preview.totalDeltaValue, currency)}
                </div>
                <div className="text-[11px] text-[#5C6B8A]">Base line value</div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Revised Net Total
                </div>
                <div className="font-mono tabular-nums text-[15px] font-bold text-[#14204A] mt-0.5">
                  {formatMoney(preview.revisedTotalAmount, currency)}
                </div>
                <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                  Was {formatMoney(preview.currentTotalAmount, currency)}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Resulting Status
                </div>
                <div
                  className={`text-[14px] font-bold mt-0.5 ${
                    preview.willBecomeFullCancel ? 'text-[#C8102E]' : 'text-[#14204A]'
                  }`}
                >
                  {preview.revisedStatus}
                </div>
                <div className="text-[11px] text-[#5C6B8A] flex items-center gap-1">
                  <Info className="w-3 h-3 shrink-0" />
                  Restorable by Admin
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded bg-[#FFF5F6] border border-[#F5C6CE] text-[#C8102E] text-[12px] font-medium flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 bg-[#F4F6FA] border-t border-[#D8E0EE] flex items-center justify-between gap-3 shrink-0">
            <p className="text-[11px] text-[#5C6B8A] hidden sm:block">
              Super Admin & Admin action · Preserves original ordered qty & full audit trail.
            </p>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-3.5 py-2 rounded text-[12px] font-semibold text-[#5C6B8A] bg-white border border-[#D8E0EE] hover:text-[#14204A] hover:border-[#14204A]/40 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  preview.totalAvailablePending <= 0 ||
                  preview.totalDeltaQty <= 0 ||
                  !reason.trim()
                }
                className="px-4 py-2 rounded text-[12px] font-bold text-white bg-[#C8102E] hover:bg-[#A60D26] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors"
              >
                <Ban className="w-3.5 h-3.5" />
                {submitting
                  ? 'Saving…'
                  : preview.willBecomeFullCancel
                  ? 'Confirm Full Cancellation'
                  : 'Confirm Scrap'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
