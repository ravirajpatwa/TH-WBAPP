import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownUp,
  ArrowUpRight,
  BookOpenCheck,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Package,
  Printer,
  RotateCcw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  BaleMovement,
  formatMoney,
  getLocalIsoDate,
  normalizeBaleMovementStatus,
  PackingSlip,
  PurchaseEntry,
  PurchaseOrder,
  SalesOrder,
  UserProfile,
} from '../types';
import type { ReportDatasetBundle } from '../utils/reportEngine';
import {
  buildDailyDaybookEntries,
  computeDailyDaybookSummary,
  DailyDaybookEntry,
  DAYBOOK_TYPE_MAP,
  DAYBOOK_VOUCHER_TYPES,
  DaybookDateMode,
  DaybookGroupBy,
  DaybookVoucherType,
  exportDailyDaybookCsv,
  exportDailyDaybookExcel,
  exportDailyDaybookPdf,
  filterDaybookByDate,
  findLatestDaybookDate,
  formatDaybookDateHuman,
  groupDaybookEntries,
  shiftIsoDate,
} from '../utils/dailyDaybookEngine';
import {
  loadHidePricesPreference,
  resolveEffectiveHidePrices,
  saveHidePricesPreference,
  subscribeHidePricesPreference,
} from '../utils/reportPriceVisibility';
import { PrintableVoucherDaybook } from './PrintableVoucherDaybook';

export interface DailyDaybookViewProps {
  bundle: ReportDatasetBundle;
  profile: UserProfile;
  companyName: string;
  canExport: boolean;
  hidePricesLocked?: boolean;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onInspectSalesOrder?: (order: SalesOrder) => void;
  onInspectPackingSlip?: (slip: PackingSlip) => void;
  onInspectPurchaseOrder?: (po: PurchaseOrder) => void;
  onInspectPurchaseEntry?: (entry: PurchaseEntry) => void;
  onJumpToBaleMovement?: (baleNumber: string) => void;
}

function getStatusInkClass(status: string): string {
  const s = (status || '').toLowerCase();
  if (
    s.includes('cancel') ||
    s.includes('overdue') ||
    s.includes('reject') ||
    s.includes('hold')
  ) {
    return 'text-[#B91C1C]';
  }
  if (
    s.includes('closed') ||
    s.includes('complete') ||
    s.includes('lr received') ||
    s.includes('lr linked') ||
    s.includes('finalis') ||
    s.includes('dispatched') ||
    s.includes('received')
  ) {
    return 'text-[#047857]';
  }
  if (
    s.includes('partial') ||
    s.includes('pending') ||
    s.includes('draft') ||
    s.includes('to transport') ||
    s.includes('godown')
  ) {
    return 'text-[#B45309]';
  }
  return 'text-[#1B2A5E]';
}

export const DailyDaybookView: React.FC<DailyDaybookViewProps> = ({
  bundle,
  profile,
  companyName,
  canExport,
  hidePricesLocked = false,
  onNotify,
  onInspectSalesOrder,
  onInspectPackingSlip,
  onInspectPurchaseOrder,
  onInspectPurchaseEntry,
  onJumpToBaleMovement,
}) => {
  const todayIso = getLocalIsoDate();

  const [dateMode, setDateMode] = useState<DaybookDateMode>('single');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [fromDate, setFromDate] = useState<string>(() => shiftIsoDate(todayIso, -6));
  const [toDate, setToDate] = useState<string>(todayIso);
  const [selectedTypes, setSelectedTypes] = useState<DaybookVoucherType[]>([]); // empty = All 5 types
  const [searchQuery, setSearchQuery] = useState('');
  const [groupBy, setGroupBy] = useState<DaybookGroupBy>('none');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [inspectedBale, setInspectedBale] = useState<BaleMovement | null>(null);
  const [userHidePrices, setUserHidePrices] = useState<boolean>(() => loadHidePricesPreference());

  useEffect(() => subscribeHidePricesPreference(setUserHidePrices), []);
  const effectiveHidePrices = resolveEffectiveHidePrices(userHidePrices, hidePricesLocked);

  const handleToggleHidePrices = () => {
    if (hidePricesLocked) return;
    const next = !effectiveHidePrices;
    setUserHidePrices(next);
    saveHidePricesPreference(next);
  };

  // Build normalized entries across all 5 core voucher collections
  const allEntries = useMemo(
    () =>
      buildDailyDaybookEntries({
        orders: bundle.orders,
        packingSlips: bundle.packingSlips,
        baleMovements: bundle.baleMovements,
        purchaseOrders: bundle.purchaseOrders,
        purchases: bundle.purchases,
      }),
    [
      bundle.orders,
      bundle.packingSlips,
      bundle.baleMovements,
      bundle.purchaseOrders,
      bundle.purchases,
    ]
  );

  const latestAvailableDate = useMemo(() => findLatestDaybookDate(allEntries), [allEntries]);

  // Date-scoped entries (used to show accurate counts per voucher type button)
  const dateScopedEntries = useMemo(
    () => filterDaybookByDate(allEntries, dateMode, selectedDate, fromDate, toDate),
    [allEntries, dateMode, selectedDate, fromDate, toDate]
  );

  const dateTypeCounts = useMemo(() => {
    const counts: Record<DaybookVoucherType, number> = {
      sales_order: 0,
      packing_slip: 0,
      bale_movement: 0,
      purchase_order: 0,
      purchase_entry: 0,
    };
    for (const e of dateScopedEntries) {
      counts[e.voucherType] += 1;
    }
    return counts;
  }, [dateScopedEntries]);

  // Apply voucher type filter, live search, and chronological sort
  const filteredEntries = useMemo(() => {
    const typeSet = selectedTypes.length > 0 ? new Set(selectedTypes) : null;
    const q = searchQuery.trim().toLowerCase();

    const list = dateScopedEntries.filter((entry) => {
      if (typeSet && !typeSet.has(entry.voucherType)) return false;
      if (q && !entry.searchBlob.includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      const diff = a.sortKey - b.sortKey;
      if (diff !== 0) return sortDir === 'desc' ? -diff : diff;
      const numCmp = a.voucherNumber.localeCompare(b.voucherNumber);
      return sortDir === 'desc' ? -numCmp : numCmp;
    });
  }, [dateScopedEntries, selectedTypes, searchQuery, sortDir]);

  const summary = useMemo(() => computeDailyDaybookSummary(filteredEntries), [filteredEntries]);

  const groupedBuckets = useMemo(
    () => groupDaybookEntries(filteredEntries, groupBy),
    [filteredEntries, groupBy]
  );

  const periodLabel = useMemo(() => {
    if (dateMode === 'single') {
      return selectedDate ? formatDaybookDateHuman(selectedDate) : 'All Dates';
    }
    if (fromDate && toDate) return `${fromDate} to ${toDate}`;
    if (fromDate) return `From ${fromDate}`;
    if (toDate) return `Up to ${toDate}`;
    return 'All Dates';
  }, [dateMode, selectedDate, fromDate, toDate]);

  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedTypes.length === 0) {
      parts.push('All Core Vouchers');
    } else {
      parts.push(selectedTypes.map((t) => DAYBOOK_TYPE_MAP[t].shortLabel).join(', '));
    }
    if (searchQuery.trim()) {
      parts.push(`Search: "${searchQuery.trim()}"`);
    }
    return parts.join(' · ');
  }, [selectedTypes, searchQuery]);

  // Close print preview or bale modal on Escape
  useEffect(() => {
    if (!printPreviewOpen && !inspectedBale) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (printPreviewOpen) setPrintPreviewOpen(false);
        else if (inspectedBale) setInspectedBale(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [printPreviewOpen, inspectedBale]);

  // Inject landscape A4 print page rule while Print Preview is open
  useEffect(() => {
    if (!printPreviewOpen) return;
    const styleId = 'daily-daybook-print-page-rule';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 landscape; margin: 9mm; } }`;
    return () => {
      styleEl?.remove();
    };
  }, [printPreviewOpen]);

  const toggleVoucherType = (type: DaybookVoucherType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(type)) {
        return prev.filter((t) => t !== type);
      }
      const next = [...prev, type];
      // If all 5 selected individually, normalize back to empty ("All")
      return next.length === DAYBOOK_VOUCHER_TYPES.length ? [] : next;
    });
  };

  const handleRowClick = (entry: DailyDaybookEntry) => {
    if (entry.voucherType === 'sales_order' && entry.sourceOrder && onInspectSalesOrder) {
      onInspectSalesOrder(entry.sourceOrder);
      return;
    }
    if (entry.voucherType === 'packing_slip' && entry.sourcePackingSlip && onInspectPackingSlip) {
      onInspectPackingSlip(entry.sourcePackingSlip);
      return;
    }
    if (
      entry.voucherType === 'purchase_order' &&
      entry.sourcePurchaseOrder &&
      onInspectPurchaseOrder
    ) {
      onInspectPurchaseOrder(entry.sourcePurchaseOrder);
      return;
    }
    if (
      entry.voucherType === 'purchase_entry' &&
      entry.sourcePurchaseEntry &&
      onInspectPurchaseEntry
    ) {
      onInspectPurchaseEntry(entry.sourcePurchaseEntry);
      return;
    }
    if (entry.voucherType === 'bale_movement' && entry.sourceBaleMovement) {
      setInspectedBale(entry.sourceBaleMovement);
    }
  };

  const handleExport = (kind: 'print' | 'pdf' | 'xlsx' | 'csv') => {
    if (!canExport) {
      onNotify?.('Print and export actions are disabled by your workspace access policy.', 'error');
      return;
    }
    if (filteredEntries.length === 0) {
      onNotify?.('No voucher movements match the current Daybook filters.', 'info');
      return;
    }
    const payload = {
      entries: filteredEntries,
      summary,
      periodLabel,
      filterSummary,
      companyName,
      currency: bundle.currency,
      generatedBy: profile.displayName || profile.email,
      hidePrices: effectiveHidePrices,
    };

    if (kind === 'print') {
      setPrintPreviewOpen(true);
      return;
    }
    const suffixNote = effectiveHidePrices ? ' (prices hidden)' : '';
    if (kind === 'pdf') {
      exportDailyDaybookPdf(payload);
      onNotify?.(`Generated PDF for Daily Daybook (${periodLabel})${suffixNote}.`, 'success');
      return;
    }
    if (kind === 'xlsx') {
      exportDailyDaybookExcel(payload);
      onNotify?.(
        `Exported Daily Daybook (${periodLabel}) to Excel (.xlsx)${suffixNote}.`,
        'success'
      );
      return;
    }
    exportDailyDaybookCsv(payload);
    onNotify?.(`Exported Daily Daybook (${periodLabel}) to CSV${suffixNote}.`, 'success');
  };

  const hasSubFilters = selectedTypes.length > 0 || searchQuery.trim().length > 0;
  const isTodaySelected = dateMode === 'single' && selectedDate === todayIso;

  const renderDesktopRow = (entry: DailyDaybookEntry) => {
    const typeMeta = DAYBOOK_TYPE_MAP[entry.voucherType];
    const qtyLabel =
      entry.voucherType === 'bale_movement'
        ? '1 Bale'
        : `${entry.quantityValue.toLocaleString('en-IN')} ${entry.quantityUnit}`;

    return (
      <tr
        key={entry.id}
        onClick={() => handleRowClick(entry)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleRowClick(entry);
          }
        }}
        title={`Open ${entry.voucherTypeLabel} ${entry.voucherNumber}`}
        className="group hover:bg-[#F6F9FE] focus-visible:bg-[#F6F9FE] focus-visible:outline-none transition-colors cursor-pointer align-middle"
      >
        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
          <div className="text-xs font-medium text-[#14204A]">{entry.dateIso}</div>
          {entry.timeLabel && (
            <div className="text-[11px] text-[#5C6B8A]">{entry.timeLabel}</div>
          )}
        </td>
        <td className="py-2.5 px-3 whitespace-nowrap">
          <span className={`text-xs font-semibold ${typeMeta.inkClass}`}>
            {entry.voucherTypeLabel}
          </span>
        </td>
        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
          <div className="text-xs font-semibold text-[#14204A] group-hover:text-[#C8102E] transition-colors">
            {entry.voucherNumber}
          </div>
          {entry.secondaryRef && (
            <div className="text-[11px] text-[#5C6B8A] max-w-[170px] truncate">
              {entry.secondaryRef}
            </div>
          )}
        </td>
        <td className="py-2.5 px-3 max-w-[200px]">
          <div className="text-xs font-medium text-[#14204A] truncate">
            {entry.counterpartyName}
          </div>
          <div className="text-[11px] text-[#5C6B8A]">
            {entry.counterpartyRole}
            {entry.actorName ? ` · ${entry.actorName}` : ''}
          </div>
        </td>
        <td className="py-2.5 px-3 max-w-[280px]">
          <div className="text-xs text-[#2D3B63] truncate">{entry.particulars}</div>
        </td>
        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
          <div className="text-xs font-medium text-[#14204A]">{qtyLabel}</div>
          {entry.voucherType !== 'bale_movement' && entry.baleCount > 0 && (
            <div className="text-[11px] text-[#5C6B8A]">
              {entry.baleCount} {entry.baleCount === 1 ? 'Bale' : 'Bales'}
            </div>
          )}
        </td>
        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
          <span className="text-xs font-semibold text-[#14204A]">
            {entry.amountValue != null
              ? formatMoney(entry.amountValue, bundle.currency)
              : '—'}
          </span>
        </td>
        <td className="py-2.5 px-3 whitespace-nowrap">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-semibold ${getStatusInkClass(entry.status)}`}>
              {entry.status}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] transition-colors shrink-0" />
          </div>
        </td>
      </tr>
    );
  };

  const renderMobileCard = (entry: DailyDaybookEntry) => {
    const typeMeta = DAYBOOK_TYPE_MAP[entry.voucherType];
    const qtyLabel =
      entry.voucherType === 'bale_movement'
        ? '1 Bale'
        : `${entry.quantityValue.toLocaleString('en-IN')} ${entry.quantityUnit}`;

    return (
      <button
        key={entry.id}
        type="button"
        onClick={() => handleRowClick(entry)}
        className="w-full text-left px-4 py-3 hover:bg-[#F6F9FE] active:bg-[#EDF1F8] transition-colors space-y-1.5 cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`font-semibold whitespace-nowrap ${typeMeta.inkClass}`}>
              {entry.voucherTypeLabel}
            </span>
            <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
            <span className="font-mono tabular-nums font-semibold text-[#14204A] truncate">
              {entry.voucherNumber}
            </span>
          </div>
          <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A] shrink-0">
            {entry.dateIso}
            {entry.timeLabel ? ` · ${entry.timeLabel}` : ''}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#14204A] truncate">
              {entry.counterpartyName}
            </div>
            <div className="text-[11px] text-[#5C6B8A] truncate">{entry.particulars}</div>
          </div>
          <div className="text-right font-mono tabular-nums shrink-0">
            <div className="text-xs font-bold text-[#14204A]">
              {entry.amountValue != null
                ? formatMoney(entry.amountValue, bundle.currency)
                : qtyLabel}
            </div>
            {entry.amountValue != null && (
              <div className="text-[11px] text-[#5C6B8A]">{qtyLabel}</div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono text-[#5C6B8A] truncate">
            {entry.secondaryRef || entry.counterpartyRole}
          </span>
          <span className={`font-semibold shrink-0 ${getStatusInkClass(entry.status)}`}>
            {entry.status}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Unified Daybook Workspace Surface */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
        {/* Top Row: Daybook Heading + Date Stepper + Print & Export Actions */}
        <div className="px-4 py-3.5 border-b border-[#E8EEF7] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BookOpenCheck className="w-4 h-4 text-[#C8102E] shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-[#14204A] tracking-tight">
                Daily Voucher Daybook
              </h2>
              <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#1B2A5E]">
                {periodLabel}
              </span>
            </div>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Chronological register of Sales Orders, Packing Slips, Bale Movements, Purchase Orders, and Purchase Entries. Click any row to open the voucher.
            </p>
          </div>

          {/* Print / PDF / Excel / CSV Controls */}
          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <button
              type="button"
              onClick={handleToggleHidePrices}
              disabled={hidePricesLocked}
              aria-pressed={effectiveHidePrices}
              title={
                hidePricesLocked
                  ? 'Locked on by Super Admin Access Control — amounts are always hidden in prints & exports'
                  : effectiveHidePrices
                  ? 'Amounts are hidden in Print, PDF, Excel & CSV outputs (click to include)'
                  : 'Hide amounts in Print, PDF, Excel & CSV outputs'
              }
              className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                effectiveHidePrices
                  ? 'bg-[#14204A] border-[#14204A] text-white'
                  : 'bg-white border-[#D8E0EE] text-[#243673] hover:border-[#C8102E]'
              } ${hidePricesLocked ? 'opacity-85 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {hidePricesLocked ? (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{effectiveHidePrices ? 'Prices Hidden' : 'Hide Prices'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('print')}
              disabled={!canExport || filteredEntries.length === 0}
              title={
                canExport
                  ? 'Open print-ready A4 Daily Daybook sheet'
                  : 'Printing disabled by workspace policy'
              }
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#14204A] text-white text-xs font-medium hover:bg-[#1B2A5E] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={!canExport || filteredEntries.length === 0}
              title={
                canExport
                  ? 'Download landscape A4 PDF Daybook'
                  : 'Exports disabled by workspace policy'
              }
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-[#243673] text-xs font-medium hover:border-[#C8102E] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-[#C8102E]" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              disabled={!canExport || filteredEntries.length === 0}
              title={
                canExport
                  ? 'Download multi-sheet Excel Daybook (.xlsx)'
                  : 'Exports disabled by workspace policy'
              }
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-[#243673] text-xs font-medium hover:border-[#C8102E] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#047857]" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={!canExport || filteredEntries.length === 0}
              title={
                canExport
                  ? 'Download formula-safe CSV'
                  : 'Exports disabled by workspace policy'
              }
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-[#243673] text-xs font-medium hover:border-[#C8102E] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#5C6B8A]" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Date Controls + Search + Grouping + Sort Bar */}
        <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Left: Single Day / Range Switch + Date Stepper */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-[#EDF1F8] rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => setDateMode('single')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    dateMode === 'single'
                      ? 'bg-white text-[#14204A] shadow-xs'
                      : 'text-[#44537A] hover:text-[#14204A]'
                  }`}
                >
                  Single Day
                </button>
                <button
                  type="button"
                  onClick={() => setDateMode('range')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    dateMode === 'range'
                      ? 'bg-white text-[#14204A] shadow-xs'
                      : 'text-[#44537A] hover:text-[#14204A]'
                  }`}
                >
                  Date Range
                </button>
              </div>

              {dateMode === 'single' ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDate((d) => shiftIsoDate(d || todayIso, -1))}
                    title="Previous Day"
                    aria-label="Previous day"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#D8E0EE] bg-white text-[#2D3B63] hover:border-[#C8102E] hover:text-[#14204A] transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      aria-label="Daybook date"
                      className="h-8 pl-8 pr-2.5 rounded-lg border border-[#D8E0EE] bg-white font-mono tabular-nums text-xs text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDate((d) => shiftIsoDate(d || todayIso, 1))}
                    title="Next Day"
                    aria-label="Next day"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#D8E0EE] bg-white text-[#2D3B63] hover:border-[#C8102E] hover:text-[#14204A] transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayIso)}
                    disabled={isTodaySelected}
                    className="h-8 px-2.5 rounded-lg border border-[#D8E0EE] bg-white text-xs font-medium text-[#243673] hover:border-[#C8102E] disabled:opacity-45 disabled:cursor-default transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Today
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    aria-label="From date"
                    className="h-8 px-2.5 rounded-lg border border-[#D8E0EE] bg-white font-mono tabular-nums text-xs text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                  <span className="text-xs text-[#5C6B8A]">to</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    aria-label="To date"
                    className="h-8 px-2.5 rounded-lg border border-[#D8E0EE] bg-white font-mono tabular-nums text-xs text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate(shiftIsoDate(todayIso, -6));
                      setToDate(todayIso);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#D8E0EE] bg-white text-xs font-medium text-[#243673] hover:border-[#C8102E] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Last 7d
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate(`${todayIso.slice(0, 7)}-01`);
                      setToDate(todayIso);
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[#D8E0EE] bg-white text-xs font-medium text-[#243673] hover:border-[#C8102E] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    This Month
                  </button>
                </div>
              )}
            </div>

            {/* Right: Search, Grouping & Order */}
            <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
              <div className="relative min-w-[200px] flex-1 sm:w-60 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search voucher#, party, quality, LR…"
                  className="w-full h-8 pl-8 pr-7 rounded-lg border border-[#D8E0EE] bg-white text-xs text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#D8E0EE] bg-white text-xs text-[#2D3B63]">
                <Layers className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as DaybookGroupBy)}
                  aria-label="Group Daybook entries"
                  className="bg-transparent text-xs font-medium text-[#14204A] focus:outline-none cursor-pointer"
                >
                  <option value="none">Chronological</option>
                  <option value="voucherType">By Voucher Type</option>
                  <option value="counterparty">By Party / Vendor</option>
                  <option value="dateIso">By Date</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                title="Toggle chronological order"
                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-xs font-medium text-[#2D3B63] hover:border-[#C8102E] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowDownUp className="w-3.5 h-3.5 text-[#5C6B8A]" />
                <span>{sortDir === 'desc' ? 'Latest First' : 'Oldest First'}</span>
              </button>
            </div>
          </div>

          {/* Interactive Voucher Type Filter Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedTypes([])}
              className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedTypes.length === 0
                  ? 'bg-[#1B2A5E] border-[#1B2A5E] text-white'
                  : 'bg-white border-[#D8E0EE] text-[#44537A] hover:border-[#1B2A5E] hover:text-[#14204A]'
              }`}
            >
              <span>All Vouchers</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  selectedTypes.length === 0 ? 'text-white/80' : 'text-[#5C6B8A]'
                }`}
              >
                {dateScopedEntries.length}
              </span>
            </button>

            {DAYBOOK_VOUCHER_TYPES.map((meta) => {
              const isSelected = selectedTypes.includes(meta.type);
              const count = dateTypeCounts[meta.type];
              return (
                <button
                  key={meta.type}
                  type="button"
                  onClick={() => toggleVoucherType(meta.type)}
                  className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-[#FDF2F4] border-[#C8102E] text-[#A51931]'
                      : 'bg-white border-[#D8E0EE] text-[#2D3B63] hover:border-[#C8102E] hover:text-[#14204A]'
                  }`}
                >
                  <span>{meta.shortLabel}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      isSelected ? 'text-[#A51931]' : 'text-[#5C6B8A]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}

            {hasSubFilters && (
              <button
                type="button"
                onClick={() => {
                  setSelectedTypes([]);
                  setSearchQuery('');
                }}
                className="h-7 px-2 inline-flex items-center gap-1 text-xs font-medium text-[#C8102E] hover:underline cursor-pointer whitespace-nowrap shrink-0 ml-auto"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* 5-Metric Single-Elevation Daily Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#E8EEF7] border-b border-[#D8E0EE] bg-[#FAFBFD]">
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">Voucher Movements</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#14204A] mt-0.5">
              {summary.totalVouchers}
            </div>
            <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums truncate">
              {summary.countByType.sales_order} SO · {summary.countByType.packing_slip} PS ·{' '}
              {summary.countByType.bale_movement} Bale
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">Sales Booked</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#047857] mt-0.5 truncate">
              {formatMoney(summary.salesOrderValue, bundle.currency)}
            </div>
            <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
              {summary.countByType.sales_order}{' '}
              {summary.countByType.sales_order === 1 ? 'order' : 'orders'}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">Packing Dispatched</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#1B2A5E] mt-0.5 truncate">
              {formatMoney(summary.packingSlipValue, bundle.currency)}
            </div>
            <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
              {summary.countByType.packing_slip}{' '}
              {summary.countByType.packing_slip === 1 ? 'slip' : 'slips'}
            </div>
          </div>

          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">Purchases (PO + PUR)</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#B45309] mt-0.5 truncate">
              {formatMoney(summary.purchaseValue, bundle.currency)}
            </div>
            <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
              {summary.countByType.purchase_order} PO · {summary.countByType.purchase_entry} Entry
            </div>
          </div>

          <div className="px-4 py-3 col-span-2 sm:col-span-1">
            <div className="text-[11px] font-medium text-[#5C6B8A]">Bales &amp; Counterparties</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#14204A] mt-0.5">
              {summary.totalBales} Bales
            </div>
            <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
              {summary.uniqueCounterparties}{' '}
              {summary.uniqueCounterparties === 1 ? 'party / vendor' : 'parties & vendors'}
            </div>
          </div>
        </div>

        {/* Empty State vs Chronological Register */}
        {filteredEntries.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-[#EDF1F8] text-[#1B2A5E] flex items-center justify-center mx-auto">
              <BookOpenCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#14204A]">
                {hasSubFilters && dateScopedEntries.length > 0
                  ? 'No vouchers match your current filter'
                  : `No voucher movements enacted on ${periodLabel}`}
              </h3>
              <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
                {hasSubFilters && dateScopedEntries.length > 0
                  ? `${dateScopedEntries.length} voucher movements exist for ${periodLabel}, but they are hidden by your active type or search filter.`
                  : 'Sales Orders, Packing Slips, Bale Movements, Purchase Orders, and Purchase Entries appear here automatically as they are recorded.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {hasSubFilters && dateScopedEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTypes([]);
                    setSearchQuery('');
                  }}
                  className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#14204A] text-white text-xs font-medium hover:bg-[#1B2A5E] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Show All {dateScopedEntries.length} Vouchers</span>
                </button>
              )}
              {latestAvailableDate &&
                !(dateMode === 'single' && selectedDate === latestAvailableDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateMode('single');
                      setSelectedDate(latestAvailableDate);
                      setSelectedTypes([]);
                      setSearchQuery('');
                    }}
                    className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#14204A] text-white text-xs font-medium hover:bg-[#1B2A5E] transition-colors cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Jump to Latest Activity ({latestAvailableDate})</span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  setDateMode('range');
                  setFromDate(shiftIsoDate(latestAvailableDate || todayIso, -6));
                  setToDate(latestAvailableDate || todayIso);
                  setSelectedTypes([]);
                  setSearchQuery('');
                }}
                className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-[#243673] text-xs font-medium hover:border-[#C8102E] transition-colors cursor-pointer"
              >
                <span>View 7-Day Range</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Ledger */}
            <div className="md:hidden divide-y divide-[#E8EEF7]">
              {groupBy === 'none'
                ? filteredEntries.map(renderMobileCard)
                : groupedBuckets.map((bucket) => (
                    <div key={bucket.key}>
                      <div className="px-4 py-2 bg-[#F4F6FA] border-y border-[#D8E0EE] flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#14204A]">
                          {bucket.label}{' '}
                          <span className="font-mono text-[#5C6B8A] font-normal">
                            ({bucket.entries.length})
                          </span>
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[#1B2A5E]">
                          {formatMoney(bucket.totalAmount, bundle.currency)}
                        </span>
                      </div>
                      <div className="divide-y divide-[#E8EEF7]">
                        {bucket.entries.map(renderMobileCard)}
                      </div>
                    </div>
                  ))}
            </div>

            {/* Desktop High-Density Chronological Register */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[11px] font-semibold text-[#44537A]">
                    <th className="py-2.5 px-3 whitespace-nowrap">Date / Time</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Voucher Type</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Voucher No.</th>
                    <th className="py-2.5 px-3">Party / Vendor</th>
                    <th className="py-2.5 px-3">Particulars</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Qty / Bales</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Amount</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F8]">
                  {groupBy === 'none'
                    ? filteredEntries.map(renderDesktopRow)
                    : groupedBuckets.map((bucket) => (
                        <React.Fragment key={bucket.key}>
                          <tr className="bg-[#F4F6FA] border-y border-[#D8E0EE]">
                            <td colSpan={5} className="py-2 px-3 text-xs font-semibold text-[#14204A]">
                              {bucket.label}{' '}
                              <span className="font-mono font-normal text-[#5C6B8A]">
                                · {bucket.entries.length}{' '}
                                {bucket.entries.length === 1 ? 'voucher' : 'vouchers'}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#2D3B63] whitespace-nowrap">
                              {bucket.totalQuantity > 0
                                ? bucket.totalQuantity.toLocaleString('en-IN')
                                : ''}
                              {bucket.totalBales > 0
                                ? `${bucket.totalQuantity > 0 ? ' · ' : ''}${bucket.totalBales}B`
                                : ''}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-xs font-bold text-[#14204A] whitespace-nowrap">
                              {bucket.totalAmount > 0
                                ? formatMoney(bucket.totalAmount, bundle.currency)
                                : '—'}
                            </td>
                            <td className="py-2 px-3" />
                          </tr>
                          {bucket.entries.map(renderDesktopRow)}
                        </React.Fragment>
                      ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F8FAFD] border-t-2 border-[#D8E0EE] text-xs font-bold text-[#14204A]">
                    <td colSpan={5} className="py-2.5 px-3">
                      Daybook Total ·{' '}
                      <span className="font-mono tabular-nums">
                        {filteredEntries.length}{' '}
                        {filteredEntries.length === 1 ? 'movement' : 'movements'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {summary.totalQuantity.toLocaleString('en-IN')}
                      {summary.totalBales > 0 ? ` · ${summary.totalBales}B` : ''}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatMoney(summary.totalFinancialValue, bundle.currency)}
                    </td>
                    <td className="py-2.5 px-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Inline Bale Movement Voucher Quick-Inspection Modal */}
      {inspectedBale &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-[#0B132B]/55 backdrop-blur-[1px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Bale Movement ${inspectedBale.baleNumber}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setInspectedBale(null);
            }}
          >
            <div className="w-full max-w-lg bg-white border border-[#D8E0EE] rounded-xl shadow-2xl overflow-hidden">
              <div className="px-5 py-3.5 bg-[#14204A] text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Package className="w-4 h-4 text-[#FDE047] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-white/75">Bale Movement Voucher</div>
                    <h3 className="text-sm font-bold font-mono tabular-nums truncate">
                      {inspectedBale.baleNumber}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedBale(null)}
                  aria-label="Close bale movement voucher"
                  className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 pb-3.5 border-b border-[#E8EEF7]">
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Movement Date &amp; Time</div>
                    <div className="font-mono tabular-nums font-semibold text-[#14204A] mt-0.5">
                      {inspectedBale.movementDate}
                      {inspectedBale.movementTime ? ` · ${inspectedBale.movementTime}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Dispatch Stage</div>
                    <div
                      className={`font-semibold mt-0.5 ${getStatusInkClass(
                        normalizeBaleMovementStatus(inspectedBale.status)
                      )}`}
                    >
                      {normalizeBaleMovementStatus(inspectedBale.status)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Party</div>
                    <div className="font-medium text-[#14204A] mt-0.5">
                      {inspectedBale.partyName || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Quality</div>
                    <div className="font-medium text-[#14204A] mt-0.5">
                      {inspectedBale.quality || '—'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pb-3.5 border-b border-[#E8EEF7]">
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Transporter</div>
                    <div className="font-medium text-[#14204A] mt-0.5 flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                      <span>{inspectedBale.transport || '—'}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">LR No. / Date</div>
                    <div className="font-mono tabular-nums font-medium text-[#14204A] mt-0.5">
                      {inspectedBale.lrNumber || 'Pending'}
                      {inspectedBale.lrDate ? ` · ${inspectedBale.lrDate}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Carrier</div>
                    <div className="text-[#2D3B63] mt-0.5">{inspectedBale.carrier || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Supervisor</div>
                    <div className="text-[#2D3B63] mt-0.5">{inspectedBale.supervisor || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">GST Invoice #</div>
                    <div className="font-mono tabular-nums text-[#14204A] mt-0.5">
                      {inspectedBale.invoiceNumber || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">Linked Slip / Order</div>
                    <div className="font-mono tabular-nums text-[#14204A] mt-0.5">
                      {[inspectedBale.packingSlipNumber, inspectedBale.orderNumber]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </div>
                  </div>
                </div>

                {inspectedBale.remarks && (
                  <div className="bg-[#F8FAFD] border border-[#E8EEF7] rounded-lg px-3 py-2 text-[#44537A]">
                    <span className="font-semibold text-[#14204A]">Remarks:</span>{' '}
                    {inspectedBale.remarks}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {inspectedBale.orderId && onInspectSalesOrder && (
                    (() => {
                      const linkedOrder = bundle.orders.find((o) => o.id === inspectedBale.orderId);
                      if (!linkedOrder) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setInspectedBale(null);
                            onInspectSalesOrder(linkedOrder);
                          }}
                          className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-[#243673] text-xs font-medium hover:border-[#C8102E] cursor-pointer"
                        >
                          <span>Open Linked Order</span>
                        </button>
                      );
                    })()
                  )}
                  {onJumpToBaleMovement && (
                    <button
                      type="button"
                      onClick={() => {
                        const bNo = inspectedBale.baleNumber;
                        setInspectedBale(null);
                        onJumpToBaleMovement(bNo);
                      }}
                      className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#14204A] text-white text-xs font-medium hover:bg-[#1B2A5E] cursor-pointer"
                    >
                      <span>Open in Bale Movement</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Printable A4 Daily Daybook Studio Modal (uses #print-voucher-root for clean printing) */}
      {printPreviewOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="print-voucher-root"
            className="fixed inset-0 z-[95] bg-[#0B132B]/70 backdrop-blur-[1px] flex flex-col overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Print Daily Voucher Daybook"
          >
            {/* Non-printable Studio Toolbar */}
            <div className="print:hidden px-4 sm:px-6 py-3 bg-[#14204A] text-white border-b border-white/15 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold truncate">
                  Print Preview · Daily Voucher Daybook ({periodLabel})
                </div>
                <div className="text-[11px] text-white/75 font-mono tabular-nums">
                  {filteredEntries.length} voucher movements · A4 Landscape
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={handleToggleHidePrices}
                  disabled={hidePricesLocked}
                  aria-pressed={effectiveHidePrices}
                  title={
                    hidePricesLocked
                      ? 'Locked on by Super Admin Access Control'
                      : effectiveHidePrices
                      ? 'Prices hidden in print & PDF (click to show)'
                      : 'Hide prices & amounts in print & PDF'
                  }
                  className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    effectiveHidePrices
                      ? 'bg-white text-[#14204A] border-white'
                      : 'border-white/25 bg-white/10 hover:bg-white/20 text-white'
                  } ${hidePricesLocked ? 'opacity-85 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  {hidePricesLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{effectiveHidePrices ? 'Prices Hidden' : 'Hide Prices'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('pdf')}
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A51931] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  aria-label="Close print preview"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-white/80 hover:text-white hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Scrollable Sheet Stage */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:p-0 print:overflow-visible">
              <div className="max-w-[1120px] mx-auto bg-white shadow-2xl rounded-lg overflow-hidden print:shadow-none print:rounded-none print:max-w-none">
                <PrintableVoucherDaybook
                  companyName={companyName}
                  periodLabel={periodLabel}
                  filterSummary={filterSummary}
                  entries={filteredEntries}
                  summary={summary}
                  currency={bundle.currency}
                  generatedBy={profile.displayName || profile.email}
                  hidePrices={effectiveHidePrices}
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
