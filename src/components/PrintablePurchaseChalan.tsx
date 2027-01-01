import React from 'react';
import {
  CurrencyCode,
  formatContactPhoneForRole,
  formatMoney,
  GODOWN_LABELS,
  PurchaseEntry,
  UserRole,
  Vendor,
} from '../types';

interface PrintablePurchaseChalanProps {
  entry: PurchaseEntry;
  vendor?: Vendor | null;
  currency: CurrencyCode;
  companyTitle: string;
  role?: UserRole;
  hidePrices?: boolean;
}

export const PrintablePurchaseChalan: React.FC<PrintablePurchaseChalanProps> = ({
  entry,
  vendor,
  currency,
  companyTitle,
  role = 'client',
  hidePrices = false,
}) => {
  return (
    <div className="voucher-sheet max-w-3xl mx-auto border border-slate-900 p-6 space-y-4 text-xs text-slate-900 bg-white">
      {/* Top Banner */}
      <div className="flex items-center justify-between border border-slate-900 bg-slate-100 px-3 py-1.5">
        <span className="font-bold tracking-wider uppercase text-[11px]">
          PURCHASE INWARD CHALAN / GRN · {GODOWN_LABELS[entry.godown]}
          {hidePrices ? ' · QUANTITY-ONLY' : ''}
        </span>
        <span className="font-mono font-bold text-[11px] uppercase">
          STATUS: {entry.status}
        </span>
      </div>

      {/* Header */}
      <div className="flex justify-between items-start gap-4 border-b border-slate-900 pb-3">
        <div>
          <h1 className="text-lg font-bold">{companyTitle}</h1>
          <p className="text-slate-600 uppercase tracking-wider font-semibold">
            Finished Textile Goods — Purchase &amp; Godown Receipt
          </p>
        </div>
        <div className="text-right font-mono space-y-0.5">
          <div className="font-bold text-sm">Entry #: {entry.entryNumber}</div>
          <div>Date: {entry.purchaseDate}</div>
          <div>Godown: {GODOWN_LABELS[entry.godown]}</div>
        </div>
      </div>

      {/* Vendor & Chalan Metadata */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-3">
        <div className="space-y-1">
          <div>
            <strong>Vendor:</strong> {entry.vendorName}
            {entry.vendorCode ? ` (${entry.vendorCode})` : ''}
          </div>
          {vendor?.marketOrCity && (
            <div>
              <strong>Market / City:</strong> {vendor.marketOrCity}
            </div>
          )}
          {vendor?.gstin && (
            <div>
              <strong>GSTIN:</strong> <span className="font-mono">{vendor.gstin}</span>
            </div>
          )}
          {vendor?.phone && (
            <div>
              <strong>Contact:</strong> {vendor.contactName ? `${vendor.contactName} · ` : ''}
              <span className="font-mono">
                {formatContactPhoneForRole(vendor.phone, role)}
              </span>
            </div>
          )}
        </div>
        <div className="space-y-1 text-right">
          <div>
            <strong>Chalan No.:</strong>{' '}
            <span className="font-mono font-semibold">{entry.chalanNumber}</span>
          </div>
          <div>
            <strong>Invoice No.:</strong>{' '}
            <span className="font-mono">{entry.invoiceNumber || 'Pending / External'}</span>
          </div>
          <div>
            <strong>Receiving Godown:</strong>{' '}
            <span className="font-mono font-semibold">{entry.godown}</span>
          </div>
          {entry.purchaseOrderNumber && (
            <div>
              <strong>Purchase Order #:</strong>{' '}
              <span className="font-mono font-semibold">
                {entry.purchaseOrderNumber}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Itemized Table */}
      {(() => {
        const hasSubQuality = entry.items.some((r) => Boolean(r.subQuality?.trim()));
        return (
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-y border-slate-900 bg-slate-100">
            <th className="py-2 px-2 text-left w-10">SR</th>
            <th className="py-2 px-2 text-left">Quality</th>
            {hasSubQuality && <th className="py-2 px-2 text-left">Sub-Quality</th>}
            <th className="py-2 px-2 text-left">Description</th>
            <th className="py-2 px-2 text-right">Quantity</th>
            <th className="py-2 px-2 text-left">Unit</th>
            {!hidePrices && (
              <>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-2 text-right">Amount</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {entry.items.map((row, idx) => (
            <tr key={idx} className="border-b border-slate-200">
              <td className="py-2 px-2 font-mono">{row.sr || idx + 1}</td>
              <td className="py-2 px-2 font-medium">{row.quality}</td>
              {hasSubQuality && (
                <td className="py-2 px-2 font-mono">{row.subQuality || '—'}</td>
              )}
              <td className="py-2 px-2">{row.description || '—'}</td>
              <td className="py-2 px-2 text-right font-mono tabular-nums">
                {row.quantity.toLocaleString('en-IN')}
              </td>
              <td className="py-2 px-2">{row.unit}</td>
              {!hidePrices && (
                <>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">
                    {formatMoney(row.rate, currency)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums font-medium">
                    {formatMoney(row.amount, currency)}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-900 font-bold">
            <td colSpan={hasSubQuality ? 4 : 3} className="py-2 px-2 text-right">
              Total Quantity
            </td>
            <td className="py-2 px-2 text-right font-mono tabular-nums">
              {entry.totalQuantity.toLocaleString('en-IN')}
            </td>
            {hidePrices ? (
              <td className="py-2 px-2 text-left font-normal text-slate-600">
                ({entry.items.length} {entry.items.length === 1 ? 'item' : 'items'})
              </td>
            ) : (
              <>
                <td colSpan={2} className="py-2 px-2 text-right">
                  Total Amount
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums">
                  {formatMoney(entry.totalAmount, currency)}
                </td>
              </>
            )}
          </tr>
        </tfoot>
      </table>
        );
      })()}

      {/* Goods Receipt & Finalisation Verification Box */}
      <div className="voucher-keep-together border border-slate-900 bg-slate-50 p-3 space-y-1.5">
        <div className="flex items-center justify-between border-b border-slate-300 pb-1.5">
          <span className="font-bold uppercase tracking-wider text-[10px]">
            Godown Goods Receipt &amp; Chalan Finalisation
          </span>
          <span className="font-mono text-[10px]">
            {entry.status === 'Finalised'
              ? `Finalised: ${entry.finalisedAt || 'Verified'}`
              : 'Draft — Pending Finalisation'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-4 pt-1">
          <div>
            <strong>Goods Received By:</strong>{' '}
            <span className="font-semibold">
              {entry.goodsReceivedBy || '______________________'}
            </span>
          </div>
          <div className="text-right">
            <strong>Finalised By:</strong>{' '}
            <span>{entry.finalisedBy || '______________________'}</span>
          </div>
        </div>
        {entry.remarks && (
          <div className="pt-1 text-slate-700">
            <strong>Remarks:</strong> {entry.remarks}
          </div>
        )}
        {entry.attachments && entry.attachments.length > 0 && (
          <div className="pt-1 text-slate-700">
            <strong>Attached Invoices / PDFs ({entry.attachments.length}):</strong>{' '}
            {entry.attachments.map((a) => a.name).join(', ')}
          </div>
        )}
      </div>

      {/* Signatures */}
      <div className="voucher-keep-together pt-6 flex justify-between text-[11px] text-slate-700">
        <div>Vendor Representative</div>
        <div>Godown In-charge ({entry.godown})</div>
        <div>For {companyTitle} (Authorized Signatory)</div>
      </div>
    </div>
  );
};
