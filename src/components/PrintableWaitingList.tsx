import React from 'react';
import {
  AutoAllocationStrategy,
  CurrencyCode,
  formatMoney,
  getDispatchStrategyMeta,
  WaitingItemGroup,
} from '../types';

interface PrintableWaitingListProps {
  companyTitle: string;
  currency?: CurrencyCode;
  waitingGroups: WaitingItemGroup[];
  categoryLabel: string;
  searchText?: string;
  strategy?: AutoAllocationStrategy;
  hidePrices?: boolean;
}

export const PrintableWaitingList: React.FC<PrintableWaitingListProps> = ({
  companyTitle,
  currency = 'INR',
  waitingGroups,
  categoryLabel,
  searchText = '',
  strategy = 'auto_fifo',
  hidePrices = false,
}) => {
  const strategyMeta = getDispatchStrategyMeta(strategy);
  const today = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const totalOrdered = waitingGroups.reduce((sum, g) => sum + g.totalOrderedQty, 0);
  const totalDispatched = waitingGroups.reduce(
    (sum, g) => sum + g.totalDispatchedQty,
    0
  );
  const totalPending = waitingGroups.reduce((sum, g) => sum + g.totalPendingQty, 0);
  const totalQueueRows = waitingGroups.reduce(
    (sum, g) => sum + g.entries.length,
    0
  );

  return (
    <div className="voucher-sheet max-w-4xl mx-auto border border-slate-900 p-6 space-y-5 text-xs text-slate-900 bg-white">
      {/* Top Banner */}
      <div className="voucher-banner flex items-center justify-between border border-slate-900 bg-slate-100 px-3 py-1.5">
        <span className="font-bold tracking-wider uppercase text-[11px]">
          ITEMWISE WAITING LIST · {strategyMeta.shortLabel.toUpperCase()} QUEUE
        </span>
        <span className="font-mono font-bold text-[11px] uppercase">
          CATEGORY: {categoryLabel} · {waitingGroups.length}{' '}
          {waitingGroups.length === 1 ? 'ITEM' : 'ITEMS'}
        </span>
      </div>

      {/* Company Header */}
      <div className="flex justify-between items-start gap-4 border-b-2 border-slate-900 pb-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight">{companyTitle}</h1>
          <p className="text-slate-600 uppercase tracking-wider font-semibold text-[11px]">
            Pending Production &amp; Dispatch Schedule ({strategyMeta.label})
          </p>
          {searchText.trim() && (
            <p className="text-[11px] text-slate-600 mt-1">
              Search Filter: <span className="font-mono font-semibold">{searchText.trim()}</span>
            </p>
          )}
        </div>
        <div className="text-right font-mono space-y-0.5 tabular-nums text-[11px]">
          <div className="font-bold text-xs">Date: {today}</div>
          <div>Waiting Qualities: {waitingGroups.length}</div>
          <div>Open Queue Lines: {totalQueueRows}</div>
          <div className="font-bold">
            Total Pending: {totalPending.toLocaleString('en-IN')} units
          </div>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-4 gap-2 border border-slate-300 bg-slate-50 px-3 py-2 font-mono tabular-nums">
        <div>
          <div className="text-[10px] uppercase text-slate-500 font-sans">
            Waiting Items
          </div>
          <div className="text-sm font-bold">{waitingGroups.length}</div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase text-slate-500 font-sans">
            Total Ordered
          </div>
          <div className="text-sm font-semibold">
            {totalOrdered.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase text-slate-500 font-sans">
            Dispatched
          </div>
          <div className="text-sm font-semibold">
            {totalDispatched.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase text-slate-500 font-sans">
            Waiting Balance
          </div>
          <div className="text-sm font-bold">
            {totalPending.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Section 1: Itemwise Summary Table */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
          1. Itemwise Waiting Summary
        </div>
        <table className="w-full border-collapse border border-slate-900 text-[11px]">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-900">
              <th className="py-1.5 px-2 text-left border-r border-slate-300 w-8">#</th>
              <th className="py-1.5 px-2 text-left border-r border-slate-300">ID / SKU</th>
              <th className="py-1.5 px-2 text-left border-r border-slate-300">Quality Name</th>
              <th className="py-1.5 px-2 text-left border-r border-slate-300">Category</th>
              <th className="py-1.5 px-2 text-center border-r border-slate-300">Parties</th>
              <th className="py-1.5 px-2 text-right border-r border-slate-300">Ordered</th>
              <th className="py-1.5 px-2 text-right border-r border-slate-300">Dispatched</th>
              <th className="py-1.5 px-2 text-right border-r border-slate-300">Waiting Bal</th>
              <th className="py-1.5 px-2 text-right">%</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300">
            {waitingGroups.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-4 px-2 text-center text-slate-500">
                  No waiting items match the selected filter.
                </td>
              </tr>
            ) : (
              waitingGroups.map((g, idx) => (
                <tr key={g.key}>
                  <td className="py-1.5 px-2 font-mono border-r border-slate-300">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-2 font-mono font-semibold border-r border-slate-300 whitespace-nowrap">
                    {g.sku}
                  </td>
                  <td className="py-1.5 px-2 font-medium border-r border-slate-300">
                    {g.itemName}
                  </td>
                  <td className="py-1.5 px-2 border-r border-slate-300">
                    {g.category || 'Uncategorized'}
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono border-r border-slate-300">
                    {g.partyCount}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums border-r border-slate-300 whitespace-nowrap">
                    {g.totalOrderedQty.toLocaleString('en-IN')} {g.unit}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums border-r border-slate-300 whitespace-nowrap">
                    {g.totalDispatchedQty.toLocaleString('en-IN')} {g.unit}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums font-bold border-r border-slate-300 whitespace-nowrap">
                    {g.totalPendingQty.toLocaleString('en-IN')} {g.unit}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {g.completionPct}%
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Section 2: Detailed Party Queue */}
      {waitingGroups.length > 0 && (
        <div className="space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
            2. Detailed {strategyMeta.shortLabel} Party Queue Breakdown
          </div>
          {waitingGroups.map((group) => (
            <div
              key={`queue-${group.key}`}
              className="voucher-keep-together border border-slate-900"
            >
              <div className="bg-slate-100 border-b border-slate-900 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                <div>
                  <span className="font-bold">{group.itemName}</span>{' '}
                  <span className="font-mono text-slate-600">({group.sku})</span>
                  {group.category && (
                    <span className="text-slate-600"> · {group.category}</span>
                  )}
                </div>
                <div className="font-mono font-bold tabular-nums whitespace-nowrap">
                  Waiting: {group.totalPendingQty.toLocaleString('en-IN')} {group.unit}
                </div>
              </div>
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-50 text-[10px] uppercase text-slate-600">
                    <th className="py-1 px-2 text-left w-12">{strategyMeta.queueBadge}</th>
                    <th className="py-1 px-2 text-left">Global / Party SO#</th>
                    <th className="py-1 px-2 text-left">Party &amp; Shade</th>
                    <th className="py-1 px-2 text-left">Order / Due</th>
                    {!hidePrices && <th className="py-1 px-2 text-right">Rate</th>}
                    <th className="py-1 px-2 text-right">Disp / Ord</th>
                    <th className="py-1 px-2 text-right">Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {group.entries.map((entry, idx) => (
                    <tr key={`${entry.orderId}-${entry.lineIndex}`}>
                      <td className="py-1 px-2 font-mono">{idx + 1}</td>
                      <td className="py-1 px-2 font-mono whitespace-nowrap">
                        {entry.globalOrderNumber} / {entry.partyOrderNumber}
                      </td>
                      <td className="py-1 px-2">
                        <span className="font-medium">{entry.partyName}</span>{' '}
                        <span className="text-slate-600">({entry.shade})</span>
                        {entry.priority !== 'Normal' && (
                          <span className="font-semibold"> · {entry.priority}</span>
                        )}
                      </td>
                      <td className="py-1 px-2 font-mono whitespace-nowrap">
                        {entry.orderDate}
                        {entry.dueDate ? ` / Due ${entry.dueDate}` : ''}
                      </td>
                      {!hidePrices && (
                        <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {Number(entry.rate) > 0
                            ? formatMoney(entry.rate, currency)
                            : '—'}
                        </td>
                      )}
                      <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {entry.dispatchedQty.toLocaleString('en-IN')} /{' '}
                        {entry.orderedQty.toLocaleString('en-IN')} {entry.unit}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                        {entry.pendingQty.toLocaleString('en-IN')} {entry.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* Signatures */}
      <div className="voucher-keep-together grid grid-cols-3 gap-6 pt-6 border-t border-slate-300 text-[11px] text-center">
        <div className="pt-8 border-t border-slate-400">Prepared By</div>
        <div className="pt-8 border-t border-slate-400">Production / Dispatch Desk</div>
        <div className="pt-8 border-t border-slate-400">
          For {companyTitle} (Authorized Signatory)
        </div>
      </div>
    </div>
  );
};
