import React, { useMemo, useState } from 'react';
import {
  Ban,
  Eye,
  Filter,
  PackageX,
  RotateCcw,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import {
  computeOrderMetrics,
  CurrencyCode,
  formatMoney,
  formatQualityWithSub,
  getOrderScrappedMetrics,
  getPartyDisplayName,
  Party,
  SalesOrder,
} from '../types';

interface ScrappedOrdersViewProps {
  orders: SalesOrder[];
  parties: Party[];
  currency: CurrencyCode;
  canScrapAndRestore: boolean;
  onOpenOrder: (orderId: string) => void;
  onOpenRestoreModal: (order: SalesOrder) => void;
  onOpenScrapModal: (order: SalesOrder) => void;
}

type RegisterTab = 'ALL' | 'CANCELLED' | 'PARTIAL';

export const ScrappedOrdersView: React.FC<ScrappedOrdersViewProps> = ({
  orders,
  parties,
  currency,
  canScrapAndRestore,
  onOpenOrder,
  onOpenRestoreModal,
  onOpenScrapModal,
}) => {
  const [activeTab, setActiveTab] = useState<RegisterTab>('ALL');
  const [searchText, setSearchText] = useState('');
  const [partyFilter, setPartyFilter] = useState<string>('ALL');
  const [reasonFilter, setReasonFilter] = useState<string>('ALL');

  const partyById = useMemo(() => {
    const map = new Map<string, Party>();
    parties.forEach((p) => map.set(p.id, p));
    return map;
  }, [parties]);

  const affectedRecords = useMemo(() => {
    return orders
      .map((order) => {
        const scrap = getOrderScrappedMetrics(order);
        if (!scrap.hasAnyScrap) return null;
        const metrics = computeOrderMetrics(
          order.lineItems,
          order.toleranceClosed,
          { type: order.discountType, value: order.discountValue },
          { transportCharges: order.transportCharges, roundOff: order.roundOff }
        );
        const latestEvent =
          order.scrapHistory && order.scrapHistory.length > 0
            ? order.scrapHistory[order.scrapHistory.length - 1]
            : null;
        const effectiveReason =
          order.scrapReason?.trim() || latestEvent?.reason?.trim() || 'Not specified';
        const effectiveActor =
          order.scrappedByName?.trim() || latestEvent?.actorName?.trim() || 'Admin';
        const effectiveDateLabel =
          latestEvent?.timestampLabel ||
          (order.scrappedAtIso ? order.scrappedAtIso.slice(0, 10) : order.orderDate);
        const sortKey =
          order.scrappedAtIso ||
          latestEvent?.timestampIso ||
          order.orderDate ||
          '';

        return {
          order,
          scrap,
          metrics,
          effectiveReason,
          effectiveActor,
          effectiveDateLabel,
          sortKey,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [orders]);

  const summary = useMemo(() => {
    let fullCancelledCount = 0;
    let partialScrappedCount = 0;
    let totalScrappedQty = 0;
    let totalScrappedValue = 0;

    for (const rec of affectedRecords) {
      if (rec.scrap.isFullCancelled) fullCancelledCount += 1;
      else partialScrappedCount += 1;
      totalScrappedQty += rec.scrap.totalScrappedQty;
      totalScrappedValue += rec.scrap.totalScrappedAmount;
    }

    return {
      totalAffected: affectedRecords.length,
      fullCancelledCount,
      partialScrappedCount,
      totalScrappedQty: Math.round(totalScrappedQty * 100) / 100,
      totalScrappedValue: Math.round(totalScrappedValue),
    };
  }, [affectedRecords]);

  const availableParties = useMemo(() => {
    const map = new Map<string, string>();
    affectedRecords.forEach(({ order }) => {
      const party = partyById.get(order.partyId);
      const label = party ? getPartyDisplayName(party) : order.partyName;
      map.set(order.partyId, label);
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [affectedRecords, partyById]);

  const availableReasons = useMemo(() => {
    const set = new Set<string>();
    affectedRecords.forEach(({ effectiveReason }) => {
      if (effectiveReason) set.add(effectiveReason);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [affectedRecords]);

  const filteredRecords = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return affectedRecords.filter((rec) => {
      if (activeTab === 'CANCELLED' && !rec.scrap.isFullCancelled) return false;
      if (activeTab === 'PARTIAL' && !rec.scrap.isPartiallyScrapped) return false;
      if (partyFilter !== 'ALL' && rec.order.partyId !== partyFilter) return false;
      if (reasonFilter !== 'ALL' && rec.effectiveReason !== reasonFilter) return false;
      if (!q) return true;
      const party = partyById.get(rec.order.partyId);
      const partyLabel = party ? getPartyDisplayName(party) : rec.order.partyName;
      const itemHaystack = rec.order.lineItems
        .map((l) => `${l.itemName} ${l.subQuality || ''} ${l.shade}`)
        .join(' ');
      const haystack = [
        rec.order.globalOrderNumber,
        rec.order.partyOrderNumber,
        rec.order.poRef,
        partyLabel,
        rec.effectiveReason,
        rec.effectiveActor,
        itemHaystack,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [affectedRecords, activeTab, partyFilter, reasonFilter, searchText, partyById]);

  const hasActiveFilters =
    searchText.trim().length > 0 || partyFilter !== 'ALL' || reasonFilter !== 'ALL';

  const resetFilters = () => {
    setSearchText('');
    setPartyFilter('ALL');
    setReasonFilter('ALL');
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#D8E0EE] rounded-md px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6B8A]">
            Full Cancelled Orders
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono tabular-nums text-[22px] font-bold text-[#C8102E]">
              {summary.fullCancelledCount}
            </span>
            <span className="text-[11px] text-[#5C6B8A]">100% scrapped</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-md px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6B8A]">
            Partially Scrapped
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono tabular-nums text-[22px] font-bold text-amber-700">
              {summary.partialScrappedCount}
            </span>
            <span className="text-[11px] text-[#5C6B8A]">Active / short-closed</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-md px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6B8A]">
            Total Scrapped Qty
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono tabular-nums text-[22px] font-bold text-[#14204A]">
              {summary.totalScrappedQty.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] text-[#5C6B8A]">Units across lines</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-md px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6B8A]">
            Total Scrapped Value
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono tabular-nums text-[22px] font-bold text-[#C8102E]">
              {formatMoney(summary.totalScrappedValue, currency)}
            </span>
            <span className="text-[11px] text-[#5C6B8A]">Base line value</span>
          </div>
        </div>
      </div>

      {/* Filter & Tabs Bar */}
      <div className="bg-white border border-[#D8E0EE] rounded-md p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Segmented Scope Tabs */}
          <div className="inline-flex rounded border border-[#D8E0EE] bg-[#F4F6FA] p-0.5 self-start">
            {(
              [
                { id: 'ALL', label: 'All Affected', count: summary.totalAffected },
                { id: 'CANCELLED', label: 'Full Cancelled', count: summary.fullCancelledCount },
                {
                  id: 'PARTIAL',
                  label: 'Partially Scrapped',
                  count: summary.partialScrappedCount,
                },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded text-[12px] font-semibold transition-colors inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#14204A] text-white'
                      : 'text-[#5C6B8A] hover:text-[#14204A]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] px-1.5 py-0.2 rounded ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white text-[#5C6B8A]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search & Dropdowns */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search order #, party, item, reason..."
                className="w-full pl-8 pr-7 py-1.5 text-[12px] border border-[#D8E0EE] rounded bg-white text-[#14204A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#14204A]"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8792A4] hover:text-[#14204A]"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              aria-label="Filter by party"
              className="px-2.5 py-1.5 text-[12px] border border-[#D8E0EE] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#14204A]"
            >
              <option value="ALL">All Parties</option>
              {availableParties.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={reasonFilter}
              onChange={(e) => setReasonFilter(e.target.value)}
              aria-label="Filter by reason"
              className="px-2.5 py-1.5 text-[12px] border border-[#D8E0EE] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#14204A] max-w-[200px]"
            >
              <option value="ALL">All Reasons</option>
              {availableReasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1.5 text-[12px] font-semibold text-[#C8102E] hover:bg-[#FFF5F6] rounded border border-[#F5C6CE] inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Register Table / Empty State */}
      {affectedRecords.length === 0 ? (
        <div className="bg-white border border-[#D8E0EE] rounded-md p-12 text-center">
          <div className="w-11 h-11 rounded-md bg-[#F4F6FA] border border-[#D8E0EE] text-[#5C6B8A] flex items-center justify-center mx-auto">
            <PackageX className="w-5 h-5" />
          </div>
          <h3 className="mt-3 text-[15px] font-bold text-[#14204A]">
            No Scrapped or Cancelled Orders
          </h3>
          <p className="mt-1 text-[13px] text-[#5C6B8A] max-w-md mx-auto">
            Orders that are cancelled in full or have partial line quantities scrapped by an Admin or Super Admin will appear here with full audit details and restore controls.
          </p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="bg-white border border-[#D8E0EE] rounded-md p-10 text-center">
          <div className="w-10 h-10 rounded-md bg-[#F4F6FA] border border-[#D8E0EE] text-[#5C6B8A] flex items-center justify-center mx-auto">
            <Filter className="w-4.5 h-4.5" />
          </div>
          <h3 className="mt-3 text-[14px] font-bold text-[#14204A]">
            No matching records found
          </h3>
          <p className="mt-1 text-[12px] text-[#5C6B8A]">
            Adjust your tab, search query, party, or reason filters to see scrapped orders.
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveTab('ALL');
              resetFilters();
            }}
            className="mt-3 px-3 py-1.5 rounded text-[12px] font-semibold bg-[#14204A] text-white"
          >
            Show All Affected Orders
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#D8E0EE] rounded-md overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  <th className="py-2.5 px-3.5">Order #</th>
                  <th className="py-2.5 px-3">Party &amp; Items</th>
                  <th className="py-2.5 px-3">Scope &amp; Status</th>
                  <th className="py-2.5 px-3 text-right">Orig / Disp / Scrap</th>
                  <th className="py-2.5 px-3 text-right">Scrapped Value</th>
                  <th className="py-2.5 px-3">Latest Reason &amp; Audit</th>
                  <th className="py-2.5 px-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F7] text-[12px]">
                {filteredRecords.map((rec) => {
                  const { order, scrap, metrics } = rec;
                  const party = partyById.get(order.partyId);
                  const partyLabel = party ? getPartyDisplayName(party) : order.partyName;
                  const scrappedItemsSummary = order.lineItems
                    .filter((l) => (l.scrappedQty || 0) > 0)
                    .slice(0, 2)
                    .map((l) => formatQualityWithSub(l.itemName, l.subQuality))
                    .join(', ');
                  const canScrapMore =
                    canScrapAndRestore &&
                    order.status !== 'Closed' &&
                    order.status !== 'Cancelled' &&
                    metrics.pendingQty > 0;

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-[#F8FAFD] transition-colors align-top"
                    >
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenOrder(order.id)}
                          className="font-mono font-bold text-[#14204A] hover:text-[#C8102E] text-left block"
                        >
                          {order.globalOrderNumber}
                        </button>
                        {order.partyOrderNumber && (
                          <div className="font-mono text-[11px] text-[#5C6B8A]">
                            {order.partyOrderNumber}
                          </div>
                        )}
                        <div className="text-[10px] text-[#8792A4] mt-0.5">
                          Dated {order.orderDate}
                        </div>
                      </td>

                      <td className="py-3 px-3 max-w-[230px]">
                        <div className="font-semibold text-[#14204A] truncate" title={partyLabel}>
                          {partyLabel}
                        </div>
                        <div
                          className="text-[11px] text-[#5C6B8A] truncate mt-0.5"
                          title={scrappedItemsSummary}
                        >
                          {scrappedItemsSummary || `${order.lineItems.length} line item(s)`}
                          {scrap.scrappedLineCount > 2
                            ? ` +${scrap.scrappedLineCount - 2} more`
                            : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {scrap.isFullCancelled ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-[#FFF5F6] text-[#C8102E] border border-[#F5C6CE]">
                            <Ban className="w-3 h-3" />
                            Full Cancelled
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            <PackageX className="w-3 h-3" />
                            Partial Scrap · {scrap.scrappedLineCount}/{order.lineItems.length} lines
                          </span>
                        )}
                        <div className="text-[11px] text-[#5C6B8A] mt-1">
                          Status: <span className="font-semibold text-[#14204A]">{order.status}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-[#14204A]">
                          {metrics.totalOrderedQty.toLocaleString('en-IN')}{' '}
                          <span className="text-[#94A3B8]">/</span>{' '}
                          <span className="text-emerald-700">
                            {metrics.totalDispatchedQty.toLocaleString('en-IN')}
                          </span>{' '}
                          <span className="text-[#94A3B8]">/</span>{' '}
                          <span className="font-bold text-[#C8102E]">
                            −{scrap.totalScrappedQty.toLocaleString('en-IN')}
                          </span>
                        </div>
                        {metrics.pendingQty > 0 && (
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                            Pending: {metrics.pendingQty.toLocaleString('en-IN')}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-[#C8102E]">
                          −{formatMoney(scrap.totalScrappedAmount, currency)}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                          Net: {formatMoney(metrics.totalAmount, currency)}
                        </div>
                      </td>

                      <td className="py-3 px-3 max-w-[240px]">
                        <div
                          className="text-[#14204A] font-medium line-clamp-2"
                          title={rec.effectiveReason}
                        >
                          {rec.effectiveReason}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                          By {rec.effectiveActor} · {rec.effectiveDateLabel}
                        </div>
                      </td>

                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenOrder(order.id)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold text-[#14204A] bg-white border border-[#D8E0EE] hover:border-[#14204A] inline-flex items-center gap-1"
                            title="Inspect full order & scrap history"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspect
                          </button>

                          {canScrapAndRestore && (
                            <button
                              type="button"
                              onClick={() => onOpenRestoreModal(order)}
                              className="px-2.5 py-1 rounded text-[11px] font-bold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] hover:bg-[#059669] hover:text-white inline-flex items-center gap-1 transition-colors"
                              title="Restore cancelled order or scrapped quantities"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                              Restore
                            </button>
                          )}

                          {canScrapMore && (
                            <button
                              type="button"
                              onClick={() => onOpenScrapModal(order)}
                              className="p-1.5 rounded text-[#C8102E] bg-[#FFF5F6] border border-[#F5C6CE] hover:bg-[#C8102E] hover:text-white transition-colors"
                              title="Scrap additional pending quantity"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-[#EDF1F7]">
            {filteredRecords.map((rec) => {
              const { order, scrap, metrics } = rec;
              const party = partyById.get(order.partyId);
              const partyLabel = party ? getPartyDisplayName(party) : order.partyName;
              const canScrapMore =
                canScrapAndRestore &&
                order.status !== 'Closed' &&
                order.status !== 'Cancelled' &&
                metrics.pendingQty > 0;

              return (
                <div key={order.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenOrder(order.id)}
                        className="font-mono text-[13px] font-bold text-[#14204A] hover:text-[#C8102E]"
                      >
                        {order.globalOrderNumber}
                      </button>
                      <div className="text-[12px] font-semibold text-[#14204A] truncate">
                        {partyLabel}
                      </div>
                    </div>
                    {scrap.isFullCancelled ? (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#FFF5F6] text-[#C8102E] border border-[#F5C6CE]">
                        Full Cancelled
                      </span>
                    ) : (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        Partial ({scrap.scrappedLineCount}/{order.lineItems.length})
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#F8FAFD] border border-[#E2E8F0] rounded p-2 font-mono tabular-nums">
                    <div>
                      <span className="text-[#5C6B8A] block font-sans text-[10px]">Scrapped Qty</span>
                      <span className="font-bold text-[#C8102E]">
                        −{scrap.totalScrappedQty.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5C6B8A] block font-sans text-[10px]">Scrapped Val</span>
                      <span className="font-bold text-[#C8102E]">
                        −{formatMoney(scrap.totalScrappedAmount, currency)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#5C6B8A] block font-sans text-[10px]">Net Active</span>
                      <span className="font-bold text-[#14204A]">
                        {formatMoney(metrics.totalAmount, currency)}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] text-[#475569]">
                    <span className="font-semibold text-[#14204A]">Reason:</span>{' '}
                    {rec.effectiveReason}
                    <div className="text-[#8792A4] mt-0.5">
                      By {rec.effectiveActor} · {rec.effectiveDateLabel}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenOrder(order.id)}
                      className="flex-1 py-1.5 rounded text-[11px] font-semibold text-[#14204A] bg-white border border-[#D8E0EE]"
                    >
                      Inspect Order
                    </button>
                    {canScrapAndRestore && (
                      <button
                        type="button"
                        onClick={() => onOpenRestoreModal(order)}
                        className="flex-1 py-1.5 rounded text-[11px] font-bold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0]"
                      >
                        Restore
                      </button>
                    )}
                    {canScrapMore && (
                      <button
                        type="button"
                        onClick={() => onOpenScrapModal(order)}
                        className="px-3 py-1.5 rounded text-[11px] font-bold text-[#C8102E] bg-[#FFF5F6] border border-[#F5C6CE]"
                      >
                        Scrap
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
