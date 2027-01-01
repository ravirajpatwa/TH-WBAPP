import React from 'react';
import { CurrencyCode, formatMoney, getPartyDisplayName, Party } from '../types';
import { PartyBalanceReport } from '../services/reportExportService';

interface PrintableBalanceStatementProps {
  companyTitle: string;
  currency: CurrencyCode;
  report: PartyBalanceReport;
  selectedParty: Party | null;
  includeSettled: boolean;
  hidePrices?: boolean;
}

export const PrintableBalanceStatement: React.FC<
  PrintableBalanceStatementProps
> = ({
  companyTitle,
  currency,
  report,
  selectedParty,
  includeSettled,
  hidePrices = false,
}) => {
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="voucher-sheet max-w-4xl mx-auto p-6 space-y-5 text-xs text-slate-900 bg-white">
      <div className="flex justify-between items-start border-b-2 border-slate-900 pb-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight">{companyTitle}</h1>
          <p className="text-slate-600 font-medium">
            {selectedParty
              ? `Partywise Goods Balance Due Statement — ${getPartyDisplayName(selectedParty)} (${selectedParty.code})`
              : 'Consolidated Partywise Goods Balance Due Statement'}
          </p>
          {selectedParty && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              {selectedParty.city
                ? `${selectedParty.city}${selectedParty.cityCode ? ` (${selectedParty.cityCode})` : ''} · `
                : ''}
              {selectedParty.gstin ? `GSTIN: ${selectedParty.gstin} · ` : ''}
              Status: {selectedParty.accountStatus || 'Active'}
            </p>
          )}
        </div>
        <div className="text-right font-mono">
          <div className="font-bold">Date: {today}</div>
          <div>Open Orders: {report.totals.openOrderCount}</div>
          <div>
            Scope: {includeSettled ? 'All Confirmed Lines' : 'Pending Balance Only'}
          </div>
          {hidePrices && (
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600 mt-0.5">
              Quantity-Only · Prices Hidden
            </div>
          )}
        </div>
      </div>

      {/* KPI Summary Bar */}
      <div
        className={`grid ${
          hidePrices ? 'grid-cols-3' : 'grid-cols-4'
        } gap-3 border border-slate-300 p-3 bg-slate-50`}
      >
        <div>
          <div className="text-[10px] uppercase text-slate-500">Ordered Qty</div>
          <div className="font-mono font-bold text-sm">
            {report.totals.totalOrderedQty.toLocaleString('en-IN')}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-slate-500">Delivered Qty</div>
          <div className="font-mono font-bold text-sm">
            {report.totals.totalDeliveredQty.toLocaleString('en-IN')}
          </div>
        </div>
        <div className={hidePrices ? 'text-right' : ''}>
          <div className="text-[10px] uppercase text-slate-500">
            Net Balance Due
          </div>
          <div className="font-mono font-bold text-sm">
            {report.totals.balanceDueQty.toLocaleString('en-IN')}
          </div>
        </div>
        {!hidePrices && (
          <div className="text-right">
            <div className="text-[10px] uppercase text-slate-500">
              Pending Value
            </div>
            <div className="font-mono font-bold text-sm">
              {formatMoney(report.totals.pendingValue, currency)}
            </div>
          </div>
        )}
      </div>

      {/* Party Summary Table when consolidated */}
      {!selectedParty && report.partySummaries.length > 0 && (
        <div className="space-y-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider">
            Party Summary
          </h2>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-y border-slate-900 bg-slate-100">
                <th className="py-1.5 px-2 text-left">Party</th>
                <th className="py-1.5 px-2 text-left">Status</th>
                <th className="py-1.5 px-2 text-right">Open SOs</th>
                <th className="py-1.5 px-2 text-right">Ordered</th>
                <th className="py-1.5 px-2 text-right">Delivered</th>
                <th className="py-1.5 px-2 text-right">Balance Due</th>
                {!hidePrices && (
                  <th className="py-1.5 px-2 text-right">Pending Value</th>
                )}
              </tr>
            </thead>
            <tbody>
              {report.partySummaries.map((p) => (
                <tr key={p.partyId} className="border-b border-slate-200">
                  <td className="py-1.5 px-2 font-medium">
                    {p.partyName} ({p.partyCode})
                  </td>
                  <td className="py-1.5 px-2">{p.accountStatus}</td>
                  <td className="py-1.5 px-2 text-right font-mono">
                    {p.openOrderCount}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono">
                    {p.totalOrderedQty.toLocaleString('en-IN')}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono">
                    {p.totalDeliveredQty.toLocaleString('en-IN')}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono font-bold">
                    {p.balanceDueQty.toLocaleString('en-IN')}
                  </td>
                  {!hidePrices && (
                    <td className="py-1.5 px-2 text-right font-mono">
                      {formatMoney(p.pendingValue, currency)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Line-Item Ledger */}
      <div className="space-y-1.5">
        <h2 className="text-xs font-bold uppercase tracking-wider">
          Order &amp; Quality Balance Due Ledger
        </h2>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-slate-900 bg-slate-100">
              <th className="py-1.5 px-2 text-left">SO#</th>
              <th className="py-1.5 px-2 text-left">Date</th>
              {!selectedParty && <th className="py-1.5 px-2 text-left">Party</th>}
              <th className="py-1.5 px-2 text-left">Quality / Shade</th>
              <th className="py-1.5 px-2 text-right">Ordered</th>
              <th className="py-1.5 px-2 text-right">Delivered</th>
              <th className="py-1.5 px-2 text-right">Bal Due</th>
              {!hidePrices && (
                <th className="py-1.5 px-2 text-right">Pending Value</th>
              )}
            </tr>
          </thead>
          <tbody>
            {report.lineRows.map((r, idx) => (
              <tr
                key={`${r.orderId}-${idx}`}
                className="border-b border-slate-200"
              >
                <td className="py-1.5 px-2 font-mono">
                  {r.globalOrderNumber} / {r.partyOrderNumber}
                </td>
                <td className="py-1.5 px-2 font-mono">{r.orderDate}</td>
                {!selectedParty && (
                  <td className="py-1.5 px-2">{r.partyName}</td>
                )}
                <td className="py-1.5 px-2">
                  {r.qualityName} ({r.shade})
                </td>
                <td className="py-1.5 px-2 text-right font-mono">
                  {r.orderedQty.toLocaleString('en-IN')} {r.unit}
                </td>
                <td className="py-1.5 px-2 text-right font-mono">
                  {r.deliveredQty.toLocaleString('en-IN')} {r.unit}
                </td>
                <td className="py-1.5 px-2 text-right font-mono font-bold">
                  {r.balanceDueQty.toLocaleString('en-IN')} {r.unit}
                </td>
                {!hidePrices && (
                  <td className="py-1.5 px-2 text-right font-mono">
                    {formatMoney(r.pendingValue, currency)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Authorized Signatory Footer */}
      <div className="voucher-keep-together pt-8 grid grid-cols-2 gap-10 text-[11px] text-slate-700">
        <div>
          <div className="border-t border-slate-700 pt-1 font-medium text-slate-900">
            Accounts Verification
          </div>
        </div>
        <div className="text-right">
          <div className="border-t border-slate-700 pt-1 font-medium text-slate-900">
            For {companyTitle} (Authorized Signatory)
          </div>
        </div>
      </div>
    </div>
  );
};
