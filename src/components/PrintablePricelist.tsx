import React from 'react';
import { CurrencyCode, formatMoney, Pricelist } from '../types';

interface PrintablePricelistProps {
  pricelist: Pricelist;
  currency: CurrencyCode;
  companyTitle: string;
  hidePrices?: boolean;
}

export const PrintablePricelist: React.FC<PrintablePricelistProps> = ({
  pricelist,
  currency,
  companyTitle,
  hidePrices = false,
}) => {
  return (
    <div className="voucher-sheet max-w-3xl mx-auto border border-slate-900 p-6 space-y-5 text-xs text-slate-900 bg-white">
      {/* Header */}
      <div className="flex justify-between items-start border-b-2 border-slate-900 pb-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight">{companyTitle}</h1>
          <p className="text-slate-600 mt-0.5">
            {hidePrices
              ? 'Official Quality Catalog (Rates Hidden)'
              : 'Official Quality Rate Card / Pricelist'}
          </p>
        </div>
        <div className="text-right font-mono space-y-0.5">
          <div className="text-sm font-bold">{pricelist.pricelistNumber}</div>
          <div>Created: {pricelist.createdDate}</div>
          <div className="font-semibold">Valid Until: {pricelist.validUntil}</div>
        </div>
      </div>

      {/* Pricelist Metadata */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-3">
        <div className="space-y-1">
          <div>
            <span className="text-slate-500">Pricelist Name:</span>{' '}
            <strong className="text-slate-900">{pricelist.name}</strong>
          </div>
          <div>
            <span className="text-slate-500">Tagged Party / Parties:</span>{' '}
            <strong className="text-slate-900">
              {pricelist.partyNames.length > 0
                ? pricelist.partyNames.join(', ')
                : 'General / Standard Rate Card'}
            </strong>
          </div>
        </div>
        <div className="space-y-1 text-right">
          <div>
            <span className="text-slate-500">Payment Terms:</span>{' '}
            <strong className="text-slate-900">{pricelist.paymentTerms}</strong>
          </div>
          <div>
            <span className="text-slate-500">Status:</span>{' '}
            <strong className="text-slate-900">{pricelist.status}</strong>
          </div>
        </div>
      </div>

      {/* Quality / Rate / Unit Table */}
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-y border-slate-900 bg-slate-100">
            <th className="py-2 px-2 text-left w-10">Sr</th>
            <th className="py-2 px-2 text-left">Quality</th>
            {!hidePrices && <th className="py-2 px-2 text-right w-28">Rate</th>}
            <th className="py-2 px-2 text-left w-20">Unit</th>
            <th className="py-2 px-2 text-left">Remarks</th>
          </tr>
        </thead>
        <tbody>
          {pricelist.items.map((row, idx) => (
            <tr key={`${row.sr}-${idx}`} className="border-b border-slate-200">
              <td className="py-2 px-2 font-mono">{idx + 1}</td>
              <td className="py-2 px-2 font-medium">{row.quality}</td>
              {!hidePrices && (
                <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">
                  {formatMoney(row.rate, currency)}
                </td>
              )}
              <td className="py-2 px-2 font-mono">{row.unit}</td>
              <td className="py-2 px-2 text-slate-600">{row.remarks || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {pricelist.remarks && (
        <div className="border border-slate-300 p-3 text-slate-700">
          <strong className="text-slate-900">Terms &amp; Remarks:</strong>{' '}
          {pricelist.remarks}
        </div>
      )}

      {/* Footer Signature */}
      <div className="voucher-keep-together flex justify-between items-end pt-6 text-[11px] text-slate-600">
        <div>
          Rates valid through <strong className="text-slate-900">{pricelist.validUntil}</strong> ·
          Payment Terms: <strong className="text-slate-900">{pricelist.paymentTerms}</strong>
        </div>
        <div className="text-right">
          <div className="w-44 border-t border-slate-900 pt-1 font-medium text-slate-900">
            Authorized Signatory ({companyTitle})
          </div>
        </div>
      </div>
    </div>
  );
};
