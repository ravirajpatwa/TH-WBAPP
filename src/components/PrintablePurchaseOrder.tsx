import React from 'react';
import {
  computeContiguousItemGroups,
  CurrencyCode,
  DEFAULT_SUB_QUALITY,
  formatContactPhoneForRole,
  formatMoney,
  GODOWN_LABELS,
  PurchaseOrder,
  UserRole,
  Vendor,
} from '../types';

interface PrintablePurchaseOrderProps {
  po: PurchaseOrder;
  vendor?: Vendor | null;
  currency: CurrencyCode;
  companyTitle: string;
  isVendorPortal?: boolean;
  role?: UserRole;
  hidePrices?: boolean;
}

export const PrintablePurchaseOrder: React.FC<PrintablePurchaseOrderProps> = ({
  po,
  vendor,
  currency,
  companyTitle,
  isVendorPortal = false,
  role = 'client',
  hidePrices = false,
}) => {
  return (
    <div className="voucher-sheet max-w-3xl mx-auto border border-slate-900 p-6 space-y-4 text-xs text-slate-900 bg-white">
      {/* Top Banner */}
      <div className="flex items-center justify-between border border-slate-900 bg-slate-100 px-3 py-1.5">
        <span className="font-bold tracking-wider uppercase text-[11px]">
          PURCHASE ORDER · {GODOWN_LABELS[po.godown]}
          {hidePrices ? ' · QUANTITY-ONLY' : ''}
        </span>
        <span className="font-mono font-bold text-[11px] uppercase">
          STATUS: {po.status}
        </span>
      </div>

      {/* Header */}
      <div className="flex justify-between items-start gap-4 border-b border-slate-900 pb-3">
        <div>
          <h1 className="text-lg font-bold">{companyTitle}</h1>
          <p className="text-slate-600 uppercase tracking-wider font-semibold">
            Finished Textile Goods — Vendor Purchase Order
          </p>
        </div>
        <div className="text-right font-mono space-y-0.5">
          <div className="font-bold text-sm">PO #: {po.poNumber}</div>
          <div>PO Date: {po.poDate}</div>
          <div>
            Expected Delivery: {po.expectedDeliveryDate || 'As agreed'}
          </div>
        </div>
      </div>

      {/* Vendor & Order Metadata */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-3">
        <div className="space-y-1">
          <div>
            <strong>To Vendor:</strong> {po.vendorName}
            {po.vendorCode ? ` (${po.vendorCode})` : ''}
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
              <strong>Contact:</strong>{' '}
              {vendor.contactName ? `${vendor.contactName} · ` : ''}
              <span className="font-mono">
                {formatContactPhoneForRole(vendor.phone, role)}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1 text-right">
          <div>
            <strong>Delivery Godown:</strong>{' '}
            <span className="font-mono font-semibold">
              {GODOWN_LABELS[po.godown]}
            </span>
          </div>
          <div>
            <strong>Payment Terms:</strong>{' '}
            <span>{po.paymentTerms || 'Standard Market Terms'}</span>
          </div>
          {po.salesOrderNumber && (
            <div>
              <strong>Sales Order Ref:</strong>{' '}
              <span className="font-mono font-semibold">
                {po.salesOrderNumber}
              </span>
              {!isVendorPortal && po.salesOrderPartyName
                ? ` (${po.salesOrderPartyName})`
                : ''}
            </div>
          )}
        </div>
      </div>

      {/* Itemized Table */}
      {(() => {
        const hasSubQuality = po.items.some((r) => Boolean(r.subQuality?.trim()));
        const lineGroups = computeContiguousItemGroups(
          po.items,
          (r) => (r.quality || '').trim()
        );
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
          {po.items.map((row, idx) => {
            const grp = lineGroups[idx];
            const isContinuation = Boolean(grp && grp.count > 1 && !grp.isFirstInGroup);
            const showGroupSubtotal = Boolean(grp && grp.count > 1 && grp.isLastInGroup);
            const groupSlice = showGroupSubtotal
              ? po.items.slice(grp.startIndex, grp.endIndex + 1)
              : [];
            const groupQty = groupSlice.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
            const groupAmount = groupSlice.reduce((s, r) => s + (Number(r.amount) || 0), 0);
            const groupBreakdown = groupSlice
              .map((r) => `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${Number(r.quantity) || 0}`)
              .join(' + ');

            return (
              <React.Fragment key={idx}>
                <tr className="border-b border-slate-200">
                  <td className="py-2 px-2 font-mono">{row.sr || idx + 1}</td>
                  <td className={`py-2 px-2 ${isContinuation ? 'pl-4 text-slate-600' : 'font-medium'}`}>
                    {isContinuation ? `↳ ${row.quality}` : row.quality}
                  </td>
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
                {showGroupSubtotal && (
                  <tr className="bg-slate-50 border-b border-slate-400 font-semibold text-[11px]">
                    <td colSpan={hasSubQuality ? 4 : 3} className="py-1.5 px-2 text-slate-800">
                      <span>
                        Subtotal · {row.quality} ({grp.count} sub-categories)
                      </span>
                      <span className="ml-2 font-mono font-normal text-[10px] text-slate-600">
                        {groupBreakdown}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {groupQty.toLocaleString('en-IN')}
                    </td>
                    <td className="py-1.5 px-2">{row.unit}</td>
                    {!hidePrices && (
                      <>
                        <td className="py-1.5 px-2" />
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatMoney(groupAmount, currency)}
                        </td>
                      </>
                    )}
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
        <tfoot>
          {!hidePrices &&
            (Number(po.transportCharges || 0) > 0 ||
              Number(po.roundOff || 0) !== 0) && (
              <>
                <tr className="border-t border-slate-400 text-[11px]">
                  <td
                    colSpan={hasSubQuality ? 7 : 6}
                    className="py-1.5 px-2 text-right text-slate-600"
                  >
                    Items Subtotal
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                    {formatMoney(
                      po.subtotal && po.subtotal > 0
                        ? po.subtotal
                        : po.items.reduce(
                            (sum, r) => sum + (Number(r.amount) || 0),
                            0
                          ),
                      currency
                    )}
                  </td>
                </tr>
                {Number(po.transportCharges || 0) > 0 && (
                  <tr className="text-[11px]">
                    <td
                      colSpan={hasSubQuality ? 7 : 6}
                      className="py-1 px-2 text-right text-slate-600"
                    >
                      Transport Charges
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {formatMoney(Number(po.transportCharges || 0), currency)}
                    </td>
                  </tr>
                )}
                {Number(po.roundOff || 0) !== 0 && (
                  <tr className="text-[11px]">
                    <td
                      colSpan={hasSubQuality ? 7 : 6}
                      className="py-1 px-2 text-right text-slate-600"
                    >
                      Round Off
                    </td>
                    <td className="py-1 px-2 text-right font-mono tabular-nums">
                      {Number(po.roundOff || 0) > 0 ? '+' : '−'}
                      {formatMoney(Math.abs(Number(po.roundOff || 0)), currency)}
                    </td>
                  </tr>
                )}
              </>
            )}
          <tr className="border-t border-slate-900 font-bold">
            <td colSpan={hasSubQuality ? 4 : 3} className="py-2 px-2 text-right">
              Total Ordered Quantity
            </td>
            <td className="py-2 px-2 text-right font-mono tabular-nums">
              {po.totalQuantity.toLocaleString('en-IN')}
            </td>
            {hidePrices ? (
              <td className="py-2 px-2 text-left font-normal text-slate-600">
                ({po.items.length} {po.items.length === 1 ? 'item' : 'items'})
              </td>
            ) : (
              <>
                <td colSpan={2} className="py-2 px-2 text-right">
                  Total Order Value
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums">
                  {formatMoney(po.totalAmount, currency)}
                </td>
              </>
            )}
          </tr>
        </tfoot>
      </table>
        );
      })()}

      {/* Delivery & Remarks Instructions */}
      <div className="voucher-keep-together border border-slate-900 bg-slate-50 p-3 space-y-1.5">
        <div className="font-bold uppercase tracking-wider text-[10px] border-b border-slate-300 pb-1">
          Delivery Instructions &amp; Remarks
        </div>
        <div className="text-slate-700">
          Please supply the above finished textile goods to{' '}
          <strong>{GODOWN_LABELS[po.godown]}</strong> with a physical Delivery
          Chalan mentioning PO Reference{' '}
          <strong className="font-mono">{po.poNumber}</strong>.
        </div>
        {po.remarks && (
          <div className="pt-1 text-slate-800">
            <strong>Remarks:</strong> {po.remarks}
          </div>
        )}
      </div>

      {/* Signatures */}
      <div className="voucher-keep-together pt-8 flex justify-between text-[11px] text-slate-700">
        <div>Vendor Acceptance</div>
        <div>Purchase Department</div>
        <div>For {companyTitle} (Authorized Signatory)</div>
      </div>
    </div>
  );
};
