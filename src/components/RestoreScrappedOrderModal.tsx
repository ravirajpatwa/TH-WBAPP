import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Info,
  RotateCcw,
  ShieldAlert,
  Undo2,
  X,
} from 'lucide-react';
import {
  computeOrderMetrics,
  CurrencyCode,
  formatMoney,
  formatQualityWithSub,
  getLineScrappedQty,
  recomputeOrderStatus,
  RestoreOrderPayload,
  SalesOrder,
} from '../types';

interface RestoreScrappedOrderModalProps {
  open: boolean;
  order: SalesOrder | null;
  currency: CurrencyCode;
  onClose: () => void;
  onConfirmRestore: (order: SalesOrder, payload: RestoreOrderPayload) => Promise<void>;
}

const RESTORE_REASON_PRESETS = [
  'Buyer Confirmed Continuation',
  'Stock / Shade Restocked',
  'Cancelled by Mistake',
  'Revised Delivery Date Agreed',
  'Payment / Credit Cleared',
] as const;

export const RestoreScrappedOrderModal: React.FC<RestoreScrappedOrderModalProps> = ({
  open,
  order,
  currency,
  onClose,
  onConfirmRestore,
}) => {
  const [mode, setMode] = useState<'full' | 'partial'>('full');
  const [lineDrafts, setLineDrafts] = useState<Record<number, string>>({});
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open || !order) return;
    setMode('full');
    const initial: Record<number, string> = {};
    order.lineItems.forEach((line, idx) => {
      const sQty = getLineScrappedQty(line);
      initial[idx] = sQty > 0 ? String(sQty) : '';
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

  const scrappedRows = useMemo(() => {
    if (!order) return [];
    return order.lineItems
      .map((line, index) => {
        const scrappedQty = getLineScrappedQty(line);
        const rawDraft = lineDrafts[index] ?? '';
        const parsed = rawDraft.trim() === '' ? 0 : Number(rawDraft);
        const partialDelta =
          Number.isFinite(parsed) && parsed > 0
            ? Math.min(scrappedQty, Math.round(parsed * 100) / 100)
            : 0;
        const effectiveRestore = mode === 'full' ? scrappedQty : partialDelta;
        const restoreValue = Math.round(effectiveRestore * (Number(line.rate) || 0));
        return {
          index,
          line,
          scrappedQty,
          rawDraft,
          effectiveRestore,
          restoreValue,
        };
      })
      .filter((row) => row.scrappedQty > 0);
  }, [order, lineDrafts, mode]);

  const preview = useMemo(() => {
    if (!order) {
      return {
        totalScrappedAvailable: 0,
        totalRestoreQty: 0,
        totalRestoreValue: 0,
        currentTotalAmount: 0,
        revisedTotalAmount: 0,
        revisedStatus: 'Open' as SalesOrder['status'],
      };
    }

    const totalScrappedAvailable =
      Math.round(scrappedRows.reduce((s, r) => s + r.scrappedQty, 0) * 100) / 100;
    const totalRestoreQty =
      Math.round(scrappedRows.reduce((s, r) => s + r.effectiveRestore, 0) * 100) / 100;
    const totalRestoreValue = scrappedRows.reduce((s, r) => s + r.restoreValue, 0);

    const deltaMap = new Map<number, number>();
    scrappedRows.forEach((r) => deltaMap.set(r.index, r.effectiveRestore));

    const simulatedLines = order.lineItems.map((line, idx) => {
      const currentS = getLineScrappedQty(line);
      const restoreDelta = deltaMap.get(idx) || 0;
      const nextScrapped = Math.max(0, Math.round((currentS - restoreDelta) * 100) / 100);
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

    const baseStatus =
      order.status === 'Cancelled'
        ? order.previousStatusBeforeCancel === 'Draft'
          ? 'Draft'
          : 'Open'
        : order.status;
    const revisedStatus: SalesOrder['status'] =
      baseStatus === 'Draft'
        ? 'Draft'
        : recomputeOrderStatus(
            baseStatus,
            nextMetrics.totalOrderedQty,
            nextMetrics.totalDispatchedQty,
            order.invoiceNumber || '',
            order.lrNumber || '',
            order.toleranceClosed,
            simulatedLines
          );

    return {
      totalScrappedAvailable,
      totalRestoreQty,
      totalRestoreValue,
      currentTotalAmount: currentMetrics.totalAmount,
      revisedTotalAmount: nextMetrics.totalAmount,
      revisedStatus,
    };
  }, [order, scrappedRows]);

  if (!open || !order) return null;

  const handleSetLineQty = (index: number, value: string, maxScrapped: number) => {
    setErrorMsg('');
    if (value.trim() === '') {
      setLineDrafts((prev) => ({ ...prev, [index]: '' }));
      return;
    }
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return;
    if (num > maxScrapped) {
      setLineDrafts((prev) => ({ ...prev, [index]: String(maxScrapped) }));
      return;
    }
    setLineDrafts((prev) => ({ ...prev, [index]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setErrorMsg('Please enter or pick a reason for restoring this order.');
      return;
    }
    if (preview.totalRestoreQty <= 0 && order.status !== 'Cancelled') {
      setErrorMsg('Select at least one scrapped quantity greater than 0 to restore.');
      return;
    }

    const lineRestores = scrappedRows
      .filter((r) => r.effectiveRestore > 0)
      .map((r) => ({
        lineIndex: r.index,
        restoreQtyDelta: r.effectiveRestore,
      }));

    setSubmitting(true);
    setErrorMsg('');
    try {
      await onConfirmRestore(order, {
        mode,
        lineRestores,
        reason: trimmedReason,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to restore scrapped quantities.'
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
      aria-labelledby="restore-order-modal-title"
    >
      <div className="w-full max-w-3xl max-h-[92vh] bg-white border border-[#D8E0EE] rounded-md shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#ECFDF5] border-b border-[#A7F3D0] flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded bg-[#059669] text-white flex items-center justify-center shrink-0 mt-0.5">
              <Undo2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <h2
                  id="restore-order-modal-title"
                  className="text-[15px] font-bold text-[#14204A] tracking-tight"
                >
                  Restore Scrapped / Cancelled Order
                </h2>
                <span className="font-mono text-[12px] font-bold text-[#065F46] bg-white border border-[#A7F3D0] px-2 py-0.5 rounded">
                  {order.globalOrderNumber}
                </span>
              </div>
              <p className="text-[12px] text-[#475569] mt-0.5 truncate">
                {order.partyName} · Return scrapped quantities back into active pending balance.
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto flex flex-col">
          <div className="p-5 space-y-4 flex-1">
            {/* Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('full');
                  setErrorMsg('');
                }}
                className={`text-left p-3 rounded border transition-colors ${
                  mode === 'full'
                    ? 'bg-[#059669] text-white border-[#059669]'
                    : 'bg-[#F8FAFD] text-[#14204A] border-[#D8E0EE] hover:border-[#059669]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4" />
                    Restore All Scrapped Qty
                  </span>
                  {mode === 'full' && <Check className="w-4 h-4 text-white" />}
                </div>
                <p
                  className={`text-[11px] mt-1 ${
                    mode === 'full' ? 'text-white/85' : 'text-[#5C6B8A]'
                  }`}
                >
                  Clears all scrapped balances ({preview.totalScrappedAvailable.toLocaleString('en-IN')}) and reopens the order.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('partial');
                  setErrorMsg('');
                }}
                className={`text-left p-3 rounded border transition-colors ${
                  mode === 'partial'
                    ? 'bg-[#14204A] text-white border-[#14204A]'
                    : 'bg-[#F8FAFD] text-[#14204A] border-[#D8E0EE] hover:border-[#14204A]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold flex items-center gap-1.5">
                    <Undo2 className="w-4 h-4" />
                    Restore Specific Lines / Qty
                  </span>
                  {mode === 'partial' && <Check className="w-4 h-4 text-white" />}
                </div>
                <p
                  className={`text-[11px] mt-1 ${
                    mode === 'partial' ? 'text-white/80' : 'text-[#5C6B8A]'
                  }`}
                >
                  Choose exact quantities to bring back while keeping other scrapped items closed.
                </p>
              </button>
            </div>

            {/* Scrapped Lines Table */}
            {scrappedRows.length > 0 ? (
              <div className="border border-[#D8E0EE] rounded overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F4F6FA] border-b border-[#D8E0EE] text-[11px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Scrapped Line Items ({scrappedRows.length})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-white text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                        <th className="py-2 px-3">Item / Quality / Shade</th>
                        <th className="py-2 px-2.5 text-right">Ordered</th>
                        <th className="py-2 px-2.5 text-right">Scrapped</th>
                        <th className="py-2 px-3 text-right w-40">Restore Qty</th>
                        <th className="py-2 px-3 text-right">Value Restored</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF1F7] text-[12px]">
                      {scrappedRows.map((row) => {
                        const isAll = row.effectiveRestore >= row.scrappedQty;
                        return (
                          <tr
                            key={`${row.line.itemId}-${row.index}`}
                            className={row.effectiveRestore > 0 ? 'bg-[#ECFDF5]/60' : 'bg-white'}
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#14204A]">
                                {formatQualityWithSub(row.line.itemName, row.line.subQuality)}
                              </div>
                              <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                {row.line.shade || 'Standard'} · {formatMoney(row.line.rate, currency)}/{row.line.unit}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-[#14204A]">
                              {row.line.orderedQty.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold text-[#C8102E]">
                              {row.scrappedQty.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {mode === 'full' ? (
                                <span className="inline-flex items-center font-mono tabular-nums font-bold text-[#065F46] bg-white border border-[#A7F3D0] px-2 py-1 rounded">
                                  +{row.scrappedQty.toLocaleString('en-IN')} {row.line.unit}
                                </span>
                              ) : (
                                <div className="flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={row.scrappedQty}
                                    step="any"
                                    value={row.rawDraft}
                                    onChange={(e) =>
                                      handleSetLineQty(
                                        row.index,
                                        e.target.value,
                                        row.scrappedQty
                                      )
                                    }
                                    placeholder="0"
                                    aria-label={`Restore quantity for ${row.line.itemName}`}
                                    className="w-20 px-2 py-1 text-right font-mono tabular-nums text-[12px] border border-[#CBD5E1] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#059669]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSetLineQty(
                                        row.index,
                                        isAll ? '' : String(row.scrappedQty),
                                        row.scrappedQty
                                      )
                                    }
                                    className={`px-1.5 py-1 rounded text-[10px] font-bold border transition-colors ${
                                      isAll
                                        ? 'bg-[#059669] text-white border-[#059669]'
                                        : 'bg-[#F4F6FA] text-[#5C6B8A] border-[#D8E0EE] hover:border-[#059669] hover:text-[#059669]'
                                    }`}
                                  >
                                    All
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#065F46]">
                              {row.restoreValue > 0
                                ? `+${formatMoney(row.restoreValue, currency)}`
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded bg-[#F8FAFD] border border-[#D8E0EE] text-[12px] text-[#5C6B8A]">
                This order was previously marked Cancelled with no per-line scrapped counters; restoring will reactivate it to{' '}
                <strong className="text-[#14204A]">{preview.revisedStatus}</strong>.
              </div>
            )}

            {/* Reason Input */}
            <div className="space-y-2">
              <label
                htmlFor="restore-reason-input"
                className="text-[12px] font-bold text-[#14204A] block"
              >
                Reason for Restoration <span className="text-[#C8102E]">*</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {RESTORE_REASON_PRESETS.map((preset) => {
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
                          : 'bg-[#F8FAFD] text-[#475569] border-[#D8E0EE] hover:border-[#14204A]/50'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <input
                id="restore-reason-input"
                type="text"
                maxLength={280}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Explain why these quantities or order are being restored..."
                className="w-full px-3 py-2 text-[13px] border border-[#CBD5E1] rounded bg-white text-[#14204A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#059669]"
                required
              />
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3.5 rounded bg-[#F8FAFD] border border-[#D8E0EE]">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Restoring Qty
                </div>
                <div className="font-mono tabular-nums text-[15px] font-bold text-[#059669] mt-0.5">
                  +{preview.totalRestoreQty.toLocaleString('en-IN')}
                </div>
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
              <div className="col-span-2 sm:col-span-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Status After Restore
                </div>
                <div className="text-[14px] font-bold text-[#065F46] mt-0.5">
                  {preview.revisedStatus}
                </div>
                <div className="text-[11px] text-[#5C6B8A] flex items-center gap-1">
                  <Info className="w-3 h-3 shrink-0" />
                  Audit logged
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
          <div className="px-5 py-3.5 bg-[#F4F6FA] border-t border-[#D8E0EE] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3.5 py-2 rounded text-[12px] font-semibold text-[#5C6B8A] bg-white border border-[#D8E0EE] hover:text-[#14204A]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                !reason.trim() ||
                (preview.totalRestoreQty <= 0 && order.status !== 'Cancelled')
              }
              className="px-4 py-2 rounded text-[12px] font-bold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
              {submitting ? 'Restoring…' : 'Confirm Restore'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
