import React from 'react';
import { CurrencyCode, formatIstTimestamp, formatMoney } from '../types';
import {
  DailyDaybookEntry,
  DailyDaybookSummary,
  DAYBOOK_VOUCHER_TYPES,
} from '../utils/dailyDaybookEngine';

interface PrintableVoucherDaybookProps {
  companyName: string;
  periodLabel: string;
  filterSummary: string;
  entries: DailyDaybookEntry[];
  summary: DailyDaybookSummary;
  currency: CurrencyCode;
  generatedBy: string;
  hidePrices?: boolean;
}

export const PrintableVoucherDaybook: React.FC<PrintableVoucherDaybookProps> = ({
  companyName,
  periodLabel,
  filterSummary,
  entries,
  summary,
  currency,
  generatedBy,
  hidePrices = false,
}) => {
  const generatedAt = formatIstTimestamp(new Date());

  return (
    <div className="voucher-sheet max-w-5xl mx-auto p-6 text-slate-900 bg-white">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3.5">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">
            Daily Operations &amp; Voucher Register
          </div>
          <h1 className="text-xl font-bold tracking-tight mt-0.5 text-slate-950">
            {companyName || 'OrderBook ERP'}
          </h1>
          <div className="text-sm font-semibold text-slate-800 mt-0.5">
            DAILY VOUCHER DAYBOOK
            {hidePrices ? ' — QUANTITY-ONLY (PRICES HIDDEN)' : ''}
          </div>
        </div>
        <div className="text-right text-xs font-mono tabular-nums space-y-0.5">
          <div>
            <span className="text-slate-500">Period:</span>{' '}
            <strong className="text-slate-900">{periodLabel}</strong>
          </div>
          <div className="text-[11px] font-sans text-slate-600">
            Scope: {filterSummary || 'All Core Vouchers'}
          </div>
          <div className="text-[10px] text-slate-500">
            Generated: {generatedAt} · By: {generatedBy || 'Staff'}
          </div>
        </div>
      </div>

      {/* 5-Column Financial & Movement Summary Strip */}
      <div className="grid grid-cols-5 border-b border-slate-900 divide-x divide-slate-300 text-center py-2.5 text-xs bg-slate-50">
        <div className="px-2">
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            Total Vouchers
          </div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5">
            {summary.totalVouchers}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            {hidePrices ? 'Sales Orders' : 'Sales Booked'}
          </div>
          <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
            {hidePrices
              ? `${summary.countByType.sales_order} Orders`
              : formatMoney(summary.salesOrderValue, currency)}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            {hidePrices ? 'Packing Slips' : 'Packing Dispatched'}
          </div>
          <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
            {hidePrices
              ? `${summary.countByType.packing_slip} Slips`
              : formatMoney(summary.packingSlipValue, currency)}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            Purchases (PO + PUR)
          </div>
          <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
            {hidePrices
              ? `${summary.countByType.purchase_order} PO · ${summary.countByType.purchase_entry} Entry`
              : formatMoney(summary.purchaseValue, currency)}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            Bales / Accounts
          </div>
          <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
            {summary.totalBales}B · {summary.uniqueCounterparties}
          </div>
        </div>
      </div>

      {/* Voucher Type Count Breakdown */}
      <div className="flex flex-wrap items-center justify-between gap-2 py-2 px-2 border-b border-slate-300 text-[11px] text-slate-700">
        {DAYBOOK_VOUCHER_TYPES.map((meta) => (
          <div key={meta.type} className="font-mono tabular-nums">
            <span className="font-sans font-medium text-slate-600">{meta.shortLabel}:</span>{' '}
            <strong className="text-slate-900">{summary.countByType[meta.type]}</strong>
          </div>
        ))}
      </div>

      {/* Chronological Ledger Table */}
      <div className="mt-3">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-slate-900 bg-slate-100 text-slate-800">
              <th className="py-2 px-1.5 text-left font-semibold w-7">SR</th>
              <th className="py-2 px-1.5 text-left font-semibold whitespace-nowrap">Date / Time</th>
              <th className="py-2 px-1.5 text-left font-semibold whitespace-nowrap">Voucher Type</th>
              <th className="py-2 px-1.5 text-left font-semibold whitespace-nowrap">Voucher No.</th>
              <th className="py-2 px-1.5 text-left font-semibold">Party / Vendor</th>
              <th className="py-2 px-1.5 text-left font-semibold">Particulars &amp; Linked Ref</th>
              <th className="py-2 px-1.5 text-right font-semibold whitespace-nowrap">Qty / Bales</th>
              {!hidePrices && (
                <th className="py-2 px-1.5 text-right font-semibold whitespace-nowrap">Amount</th>
              )}
              <th className="py-2 px-1.5 text-left font-semibold whitespace-nowrap">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={hidePrices ? 8 : 9} className="py-8 text-center text-slate-500">
                  No voucher movements recorded for {periodLabel}.
                </td>
              </tr>
            ) : (
              entries.map((entry, idx) => (
                <tr key={entry.id} className="align-top">
                  <td className="py-1.5 px-1.5 font-mono tabular-nums text-slate-500">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-1.5 font-mono tabular-nums whitespace-nowrap">
                    <div>{entry.dateIso}</div>
                    {entry.timeLabel && (
                      <div className="text-[10px] text-slate-500">{entry.timeLabel}</div>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5 font-semibold whitespace-nowrap text-slate-900">
                    {entry.voucherTypeLabel}
                  </td>
                  <td className="py-1.5 px-1.5 font-mono tabular-nums font-semibold whitespace-nowrap">
                    {entry.voucherNumber}
                  </td>
                  <td className="py-1.5 px-1.5">
                    <div className="font-medium text-slate-900">{entry.counterpartyName}</div>
                    <div className="text-[10px] text-slate-500">{entry.counterpartyRole}</div>
                  </td>
                  <td className="py-1.5 px-1.5">
                    <div className="text-slate-800">{entry.particulars}</div>
                    {entry.secondaryRef && (
                      <div className="text-[10px] font-mono text-slate-500">
                        {entry.secondaryRef}
                      </div>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {entry.voucherType === 'bale_movement'
                      ? '1 Bale'
                      : `${entry.quantityValue.toLocaleString('en-IN')} ${entry.quantityUnit}`}
                  </td>
                  {!hidePrices && (
                    <td className="py-1.5 px-1.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                      {entry.amountValue != null
                        ? formatMoney(entry.amountValue, currency)
                        : '—'}
                    </td>
                  )}
                  <td className="py-1.5 px-1.5 whitespace-nowrap text-slate-800">
                    {entry.status}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {entries.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-900 bg-slate-100 font-bold text-slate-900">
                <td colSpan={6} className="py-2 px-1.5">
                  GRAND TOTAL ({entries.length}{' '}
                  {entries.length === 1 ? 'voucher' : 'vouchers'})
                </td>
                <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {summary.totalQuantity.toLocaleString('en-IN')}
                  {summary.totalBales > 0 ? ` · ${summary.totalBales}B` : ''}
                </td>
                {!hidePrices && (
                  <td className="py-2 px-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatMoney(summary.totalFinancialValue, currency)}
                  </td>
                )}
                <td className="py-2 px-1.5" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Footer Signatories */}
      <div className="voucher-keep-together mt-10 pt-4 border-t border-slate-300 grid grid-cols-3 gap-8 text-xs">
        <div>
          <div className="h-9" />
          <div className="border-t border-slate-700 pt-1 font-semibold">Prepared By</div>
          <div className="text-[10px] text-slate-500">{generatedBy || 'Accounts / Dispatch Desk'}</div>
        </div>
        <div>
          <div className="h-9" />
          <div className="border-t border-slate-700 pt-1 font-semibold">Verified By</div>
          <div className="text-[10px] text-slate-500">Operations Manager</div>
        </div>
        <div className="text-right">
          <div className="h-9" />
          <div className="border-t border-slate-700 pt-1 font-semibold">
            For {companyName || 'OrderBook ERP'}
          </div>
          <div className="text-[10px] text-slate-500">Authorized Signatory</div>
        </div>
      </div>
    </div>
  );
};
