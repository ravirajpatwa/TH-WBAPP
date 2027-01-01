import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  EyeOff,
  FileSpreadsheet,
  Lock,
  Printer,
  Search,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  formatMoney,
  getPartyDisplayName,
  getPartyStatusDotClass,
  getPartyStatusTextClass,
  getStatusTextClass,
  isStaffRole,
  Party,
  SalesOrder,
  UserRole,
} from '../types';
import {
  buildPartyBalanceReport,
  buildPartyBalanceWhatsAppText,
  exportPartyBalanceDueExcel,
  PartyBalanceReport,
} from '../services/reportExportService';
import {
  loadHidePricesPreference,
  resolveEffectiveHidePrices,
  saveHidePricesPreference,
  subscribeHidePricesPreference,
} from '../utils/reportPriceVisibility';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';

export interface BalanceStatementPrintPayload {
  report: PartyBalanceReport;
  selectedParty: Party | null;
  includeSettled: boolean;
  hidePrices?: boolean;
}

interface BalanceDueReportModalProps {
  open: boolean;
  onClose: () => void;
  role: UserRole;
  currency: CurrencyCode;
  companyTitle: string;
  parties: Party[];
  orders: SalesOrder[];
  initialPartyId?: string;
  hidePricesLocked?: boolean;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onPrintStatement: (
    payload: BalanceStatementPrintPayload,
    action?: VoucherQuickAction
  ) => void;
  onNotify?: (message: string) => void;
}

export const BalanceDueReportModal: React.FC<BalanceDueReportModalProps> = ({
  open,
  onClose,
  role,
  currency,
  companyTitle,
  parties,
  orders,
  initialPartyId,
  hidePricesLocked = false,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  onPrintStatement,
  onNotify,
}) => {
  const [partyFilter, setPartyFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [includeSettled, setIncludeSettled] = useState(false);
  const [copied, setCopied] = useState(false);
  const [userHidePrices, setUserHidePrices] = useState<boolean>(() =>
    loadHidePricesPreference()
  );

  useEffect(() => subscribeHidePricesPreference(setUserHidePrices), []);
  const effectiveHidePrices = resolveEffectiveHidePrices(
    userHidePrices,
    hidePricesLocked
  );

  useEffect(() => {
    if (!open) return;
    if (!isStaffRole(role) && parties[0]) {
      setPartyFilter(parties[0].id);
    } else {
      setPartyFilter(initialPartyId || 'ALL');
    }
    setSearch('');
    setIncludeSettled(false);
    setCopied(false);
  }, [open, initialPartyId, role, parties]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const selectedParty = useMemo(
    () =>
      partyFilter !== 'ALL'
        ? parties.find((p) => p.id === partyFilter) || null
        : null,
    [parties, partyFilter]
  );

  const report = useMemo(
    () =>
      buildPartyBalanceReport(parties, orders, {
        partyId: partyFilter,
        includeSettled,
        search,
      }),
    [parties, orders, partyFilter, includeSettled, search]
  );

  if (!open) return null;

  function handleExportExcel() {
    const selectedPartyLabel = selectedParty
      ? getPartyDisplayName(selectedParty)
      : undefined;
    exportPartyBalanceDueExcel(
      report,
      currency,
      companyTitle,
      selectedPartyLabel,
      { hidePrices: effectiveHidePrices }
    );
    onNotify?.(
      `Exported Balance Due Excel (${selectedPartyLabel || 'All Parties'})${
        effectiveHidePrices ? ' — prices hidden' : ''
      }.`
    );
  }

  async function handleCopyWhatsApp() {
    const text = buildPartyBalanceWhatsAppText(
      report,
      currency,
      companyTitle,
      selectedParty,
      { hidePrices: effectiveHidePrices }
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify?.(
        `Copied WhatsApp Balance Due summary${
          effectiveHidePrices ? ' (prices hidden)' : ''
        } to clipboard.`
      );
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify?.('Could not access clipboard in this browser.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-5xl bg-white rounded-t-2xl sm:rounded-xl border border-[#D8E0EE] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#14204A] truncate">
              {selectedParty
                ? `Balance Due Statement · ${getPartyDisplayName(selectedParty)}`
                : 'Partywise Balance Due Report'}
            </h2>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Live goods balance due adjusted automatically from delivered bales &amp; dispatches
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#5C6B8A]" />
              )}
              <span>{copied ? 'Copied' : 'WhatsApp'}</span>
            </button>
            <VoucherActionButton
              label="Print / Share"
              title="Print, Share, or Send Balance Due Statement"
              variant="secondary"
              showWhatsApp
              onAction={(action) =>
                onPrintStatement(
                  {
                    report,
                    selectedParty,
                    includeSettled,
                    hidePrices: effectiveHidePrices,
                  },
                  action
                )
              }
            />
            <button
              type="button"
              onClick={handleExportExcel}
              className="btn-primary px-3.5 py-1.5 text-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close balance due report"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-400 hover:text-slate-800 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-5 sm:px-6 py-3 bg-[#F8FAFD] border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {isStaffRole(role) && (
              <select
                value={partyFilter}
                onChange={(e) => setPartyFilter(e.target.value)}
                aria-label="Filter report by party"
                className="arcline-input px-2.5 py-1.5 text-xs bg-white text-[#14204A] max-w-[240px]"
              >
                <option value="ALL">All Parties ({parties.length})</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {getPartyDisplayName(p)} ({p.code})
                  </option>
                ))}
              </select>
            )}

            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SO#, quality, shade..."
                className="arcline-input w-full pl-8.5 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-[#44537A] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeSettled}
                onChange={(e) => setIncludeSettled(e.target.checked)}
                className="rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E]"
              />
              <span>Include settled (0 due) lines</span>
            </label>

            <label
              title={
                hidePricesLocked
                  ? 'Locked on by Super Admin Access Control — prices & values are hidden in all prints and exports'
                  : 'Hide rates & pending values in Print, PDF, Excel & WhatsApp exports'
              }
              className={`inline-flex items-center gap-2 text-xs select-none whitespace-nowrap ${
                effectiveHidePrices ? 'text-[#14204A] font-semibold' : 'text-[#44537A]'
              } ${hidePricesLocked ? 'opacity-80 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                type="checkbox"
                checked={effectiveHidePrices}
                disabled={hidePricesLocked}
                onChange={(e) => {
                  if (hidePricesLocked) return;
                  const next = e.target.checked;
                  setUserHidePrices(next);
                  saveHidePricesPreference(next);
                }}
                className="rounded border-slate-300 text-[#14204A] focus:ring-[#14204A]"
              />
              {hidePricesLocked ? (
                <Lock className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
              )}
              <span>
                {hidePricesLocked
                  ? 'Prices Hidden (Policy Lock)'
                  : 'Hide Prices in Print & Export'}
              </span>
            </label>
          </div>
        </div>

        {/* Report Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Flat Single-Elevation KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 border border-[#D8E0EE] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#D8E0EE] bg-white">
            <div className="p-3.5">
              <div className="text-[11px] text-[#5C6B8A]">Open Orders</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#14204A] mt-0.5">
                {report.totals.openOrderCount}
              </div>
              <div className="text-[11px] text-[#8792A4]">
                {report.totals.partyCount}{' '}
                {report.totals.partyCount === 1 ? 'party' : 'parties'}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[#5C6B8A]">Ordered Qty</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#14204A] mt-0.5">
                {report.totals.totalOrderedQty.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[#5C6B8A]">Delivered Qty</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-emerald-700 mt-0.5">
                {report.totals.totalDeliveredQty.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[#5C6B8A]">Net Balance Due</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-amber-700 mt-0.5">
                {report.totals.balanceDueQty.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3.5 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-[#5C6B8A]">Pending Value</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#14204A] mt-0.5">
                {formatMoney(report.totals.pendingValue, currency)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#5C6B8A]">
                {report.totals.fulfillmentPct}% fulfilled
              </div>
            </div>
          </div>

          {report.lineRows.length === 0 ? (
            <div className="py-12 px-6 text-center border border-[#D8E0EE] rounded-xl bg-[#F8FAFD] space-y-1.5">
              <p className="text-sm font-medium text-[#14204A]">
                No balance due items match these filters
              </p>
              <p className="text-xs text-[#5C6B8A]">
                All confirmed orders for this selection are fully dispatched or settled.
              </p>
            </div>
          ) : (
            <>
              {/* Partywise Summary Table (when viewing All Parties) */}
              {partyFilter === 'ALL' && report.partySummaries.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#14204A] uppercase tracking-wider">
                      Partywise Balance Summary
                    </h3>
                    <span className="text-[11px] text-[#5C6B8A]">
                      Click any party to drill into their ledger
                    </span>
                  </div>
                  <div className="border border-[#D8E0EE] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                          <th className="py-2.5 px-3.5">Party</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Open SOs</th>
                          <th className="py-2.5 px-3 text-right">Ordered</th>
                          <th className="py-2.5 px-3 text-right">Delivered</th>
                          <th className="py-2.5 px-3 text-right">Balance Due</th>
                          <th className="py-2.5 px-3.5 text-right">Pending Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F3F7]">
                        {report.partySummaries.map((p) => (
                          <tr
                            key={p.partyId}
                            onClick={() => setPartyFilter(p.partyId)}
                            className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-3.5">
                              {onOpenPartyProfile ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onClose();
                                    onOpenPartyProfile({
                                      partyId: p.partyId,
                                      partyName: p.partyName,
                                    });
                                  }}
                                  title={`Open ${p.partyName} profile`}
                                  className="block font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                >
                                  {p.partyName}
                                </button>
                              ) : (
                                <div className="font-bold font-sans text-[#14204A]">
                                  {p.partyName}
                                </div>
                              )}
                              <div className="text-[11px] font-mono text-[#8792A4]">
                                {p.partyCode}
                                {p.city ? ` · ${p.city}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${getPartyStatusDotClass(
                                    p.accountStatus
                                  )}`}
                                />
                                <span
                                  className={`font-medium ${getPartyStatusTextClass(
                                    p.accountStatus
                                  )}`}
                                >
                                  {p.accountStatus}
                                </span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2D3B63]">
                              {p.openOrderCount}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2D3B63]">
                              {p.totalOrderedQty.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                              {p.totalDeliveredQty.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-700">
                              {p.balanceDueQty.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-medium text-[#14204A]">
                              {formatMoney(p.pendingValue, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Order & Quality Line-Item Balance Due Ledger */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#14204A] uppercase tracking-wider">
                    Order &amp; Quality Balance Due Ledger ({report.lineRows.length}{' '}
                    {report.lineRows.length === 1 ? 'line' : 'lines'})
                  </h3>
                  {partyFilter !== 'ALL' && isStaffRole(role) && (
                    <button
                      type="button"
                      onClick={() => setPartyFilter('ALL')}
                      className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                    >
                      View all parties
                    </button>
                  )}
                </div>
                <div className="border border-[#D8E0EE] rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                        <th className="py-2.5 px-3.5">SO# / Date</th>
                        {partyFilter === 'ALL' && (
                          <th className="py-2.5 px-3">Party</th>
                        )}
                        <th className="py-2.5 px-3">Quality &amp; Shade</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Ordered</th>
                        <th className="py-2.5 px-3 text-right">Delivered</th>
                        <th className="py-2.5 px-3 text-right">Bal Due</th>
                        <th className="py-2.5 px-3.5 text-right">Pending Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F3F7]">
                      {report.lineRows.map((row, idx) => (
                        <tr
                          key={`${row.orderId}-${row.sku}-${idx}`}
                          onClick={() => {
                            onClose();
                            onOpenOrder(row.orderId);
                          }}
                          className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                        >
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <div className="font-mono tabular-nums font-semibold text-[#14204A]">
                              {row.globalOrderNumber}{' '}
                              <span className="text-[#C8102E] font-medium">
                                / {row.partyOrderNumber}
                              </span>
                            </div>
                            <div className="font-mono tabular-nums text-[11px] text-[#8792A4]">
                              {row.orderDate}
                              {row.dueDate ? ` · Due ${row.dueDate}` : ''}
                            </div>
                          </td>
                          {partyFilter === 'ALL' && (
                            <td className="py-2.5 px-3">
                              {onOpenPartyProfile ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onClose();
                                    onOpenPartyProfile({
                                      partyId: row.partyId,
                                      partyName: row.partyName,
                                    });
                                  }}
                                  title={`Open ${row.partyName} profile`}
                                  className="block font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 truncate max-w-[160px] text-left cursor-pointer"
                                >
                                  {row.partyName}
                                </button>
                              ) : (
                                <div className="font-bold font-sans text-[#14204A] truncate max-w-[160px]">
                                  {row.partyName}
                                </div>
                              )}
                              <div className="text-[11px] font-mono text-[#8792A4]">
                                {row.partyCode}
                              </div>
                            </td>
                          )}
                          <td className="py-2.5 px-3">
                            {onOpenItemProfile ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onClose();
                                  onOpenItemProfile({
                                    itemName: row.qualityName,
                                    sku: row.sku,
                                  });
                                }}
                                title={`Open ${row.qualityName} item profile`}
                                className="block font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                              >
                                {row.qualityName}
                              </button>
                            ) : (
                              <div className="font-medium text-[#14204A]">
                                {row.qualityName}
                              </div>
                            )}
                            <div className="text-[11px] text-[#5C6B8A]">
                              <span className="font-mono">{row.sku}</span> ·{' '}
                              {row.shade}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`font-medium ${getStatusTextClass(
                                row.orderStatus
                              )}`}
                            >
                              {row.orderStatus}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2D3B63] whitespace-nowrap">
                            {row.orderedQty.toLocaleString('en-IN')} {row.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                            {row.deliveredQty.toLocaleString('en-IN')} {row.unit}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              row.balanceDueQty > 0
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {row.balanceDueQty.toLocaleString('en-IN')} {row.unit}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                            {formatMoney(row.pendingValue, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
