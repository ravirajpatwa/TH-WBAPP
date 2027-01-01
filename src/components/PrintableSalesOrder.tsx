import React from 'react';
import {
  computeContiguousItemGroups,
  CurrencyCode,
  DEFAULT_SUB_QUALITY,
  formatAltQty,
  formatAltQtySummary,
  formatContactPhoneForRole,
  formatMoney,
  getPartyDisplayName,
  Party,
  SalesOrder,
  UserRole,
} from '../types';

interface PrintableSalesOrderProps {
  order: SalesOrder;
  party?: Party | null;
  currency: CurrencyCode;
  companyTitle: string;
  role?: UserRole;
  hidePrices?: boolean;
}

export const PrintableSalesOrder: React.FC<PrintableSalesOrderProps> = ({
  order,
  party,
  currency,
  companyTitle,
  role = 'client',
  hidePrices = false,
}) => {
  const fulfillmentPct =
    order.totalOrderedQty > 0
      ? Math.min(100, Math.round((order.totalDispatchedQty / order.totalOrderedQty) * 100))
      : 0;
  const balanceQty = Math.max(0, order.totalOrderedQty - order.totalDispatchedQty);

  return (
    <div className="voucher-sheet max-w-3xl mx-auto border border-slate-900 p-6 space-y-4 text-xs text-slate-900 bg-white">
      {/* Top Voucher Banner */}
      <div className="voucher-banner flex items-center justify-between border border-slate-900 bg-slate-100 px-3 py-1.5">
        <span className="font-bold tracking-wider uppercase text-[11px]">
          SALES ORDER VOUCHER · PRIORITY: {order.priority.toUpperCase()}
          {hidePrices ? ' · QUANTITY-ONLY' : ''}
        </span>
        <span className="font-mono font-bold text-[11px] uppercase">
          STATUS: {order.status} ({fulfillmentPct}%)
        </span>
      </div>

      {/* Company & Dual Order Number Header */}
      <div className="flex justify-between items-start gap-4 border-b-2 border-slate-900 pb-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight">{companyTitle}</h1>
          <p className="text-slate-600 uppercase tracking-wider font-semibold text-[11px]">
            Sales Order Confirmation &amp; Dispatch Voucher
          </p>
        </div>
        <div className="text-right font-mono space-y-0.5 tabular-nums">
          <div className="font-bold text-sm">
            {order.globalOrderNumber} / {order.partyOrderNumber}
          </div>
          <div>Order Date: {order.orderDate}</div>
          {order.dueDate && <div>Due Date: {order.dueDate}</div>}
        </div>
      </div>

      {/* Party & Logistics Metadata */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-3">
        <div className="space-y-1">
          <div>
            <strong>Buyer Party:</strong>{' '}
            {party ? getPartyDisplayName(party) : order.partyName} ({order.partyCode})
          </div>
          {party?.city && (
            <div>
              <strong>City / Market:</strong> {party.city}
              {party.cityCode ? ` (${party.cityCode})` : ''}
            </div>
          )}
          {party?.gstin && (
            <div>
              <strong>GSTIN:</strong>{' '}
              <span className="font-mono">{party.gstin}</span>
            </div>
          )}
          {party?.phone && (
            <div>
              <strong>Contact:</strong>{' '}
              {party.contactName ? `${party.contactName} · ` : ''}
              <span className="font-mono">
                {formatContactPhoneForRole(party.phone, role)}
              </span>
            </div>
          )}
          <div>
            <strong>Buyer PO Ref:</strong>{' '}
            <span className="font-mono">{order.poRef || '—'}</span>
          </div>
        </div>

        <div className="space-y-1 text-right">
          <div>
            <strong>Transporter:</strong> {order.transport || '—'}
          </div>
          <div>
            <strong>Booking Station:</strong> {order.bookingStation || '—'}
          </div>
          <div>
            <strong>GST Invoice #:</strong>{' '}
            <span className="font-mono font-semibold">
              {order.invoiceNumber || 'Pending'}
            </span>
          </div>
          <div>
            <strong>LR / Bilty #:</strong>{' '}
            <span className="font-mono">{order.lrNumber || 'Pending'}</span>
          </div>
          <div>
            <strong>Total Number of Bale:</strong>{' '}
            <span className="font-mono tabular-nums font-semibold">
              {(order.baleCount || 0).toLocaleString('en-IN')}
            </span>{' '}
            · <strong>Terms:</strong> {order.paymentTerms || 'Standard'}
          </div>
        </div>
      </div>

      {/* Itemized Table */}
      {(() => {
        const hasSubQuality = order.lineItems.some((l) => Boolean(l.subQuality?.trim()));
        const lineGroups = computeContiguousItemGroups(
          order.lineItems,
          (l) => l.itemId || l.itemName.trim()
        );
        return (
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="voucher-thead-row border-y border-slate-900 bg-slate-100">
            <th className="py-2 px-2 text-left w-8">SR</th>
            <th className="py-2 px-2 text-left">Item / Quality</th>
            {hasSubQuality && <th className="py-2 px-2 text-left">Sub-Quality</th>}
            <th className="py-2 px-2 text-left">Shade</th>
            <th className="py-2 px-2 text-right">Ordered</th>
            <th className="py-2 px-2 text-right">Dispatched</th>
            {!hidePrices && (
              <>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-2 text-right">Amount</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {order.lineItems.map((l, idx) => {
            const grp = lineGroups[idx];
            const isContinuation = Boolean(grp && grp.count > 1 && !grp.isFirstInGroup);
            const showGroupSubtotal = Boolean(grp && grp.count > 1 && grp.isLastInGroup);
            const groupSlice = showGroupSubtotal
              ? order.lineItems.slice(grp.startIndex, grp.endIndex + 1)
              : [];
            const groupOrdered = groupSlice.reduce((s, r) => s + (Number(r.orderedQty) || 0), 0);
            const groupDispatched = groupSlice.reduce((s, r) => s + (Number(r.dispatchedQty) || 0), 0);
            const groupAmount = groupSlice.reduce((s, r) => s + (Number(r.amount) || 0), 0);
            const groupBreakdown = groupSlice
              .map((r) => `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${Number(r.orderedQty) || 0}`)
              .join(' + ');

            return (
              <React.Fragment key={idx}>
                <tr className="border-b border-slate-200">
                  <td className="py-2 px-2 font-mono tabular-nums">{idx + 1}</td>
                  <td className={`py-2 px-2 ${isContinuation ? 'pl-4 text-slate-600' : 'font-medium'}`}>
                    {isContinuation ? `↳ ${l.itemName}` : l.itemName}
                  </td>
                  {hasSubQuality && (
                    <td className="py-2 px-2 font-mono">{l.subQuality || '—'}</td>
                  )}
                  <td className="py-2 px-2">{l.shade || '—'}</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                    <div>
                      {l.orderedQty.toLocaleString('en-IN')} {l.unit}
                    </div>
                    {formatAltQty(l) && (
                      <div className="text-[10px] text-slate-500">
                        = {formatAltQty(l)}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                    {l.dispatchedQty.toLocaleString('en-IN')} {l.unit}
                  </td>
                  {!hidePrices && (
                    <>
                      <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatMoney(l.rate, currency)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                        {formatMoney(l.amount, currency)}
                      </td>
                    </>
                  )}
                </tr>
                {showGroupSubtotal && (
                  <tr className="bg-slate-50 border-b border-slate-400 font-semibold text-[11px]">
                    <td colSpan={hasSubQuality ? 4 : 3} className="py-1.5 px-2 text-slate-800">
                      <span>
                        Subtotal · {l.itemName} ({grp.count} sub-categories)
                      </span>
                      <span className="ml-2 font-mono font-normal text-[10px] text-slate-600">
                        {groupBreakdown}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {groupOrdered.toLocaleString('en-IN')} {l.unit}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {groupDispatched.toLocaleString('en-IN')} {l.unit}
                    </td>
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
          <tr className="border-t border-slate-900 font-semibold">
            <td colSpan={hasSubQuality ? 4 : 3} className="py-2 px-2 text-right">
              Total Quantities
            </td>
            <td className="py-2 px-2 text-right font-mono tabular-nums">
              <div>{order.totalOrderedQty.toLocaleString('en-IN')}</div>
              {formatAltQtySummary(order.lineItems) && (
                <div className="text-[10px] font-normal text-slate-600">
                  = {formatAltQtySummary(order.lineItems)}
                </div>
              )}
            </td>
            <td className="py-2 px-2 text-right font-mono tabular-nums">
              {order.totalDispatchedQty.toLocaleString('en-IN')}
            </td>
            {!hidePrices && (
              <>
                <td className="py-2 px-2 text-right text-slate-600">Subtotal</td>
                <td className="py-2 px-2 text-right font-mono tabular-nums">
                  {formatMoney(order.subtotal, currency)}
                </td>
              </>
            )}
          </tr>
        </tfoot>
      </table>
        );
      })()}

      {/* Summary & Totals */}
      <div className="voucher-keep-together flex justify-between items-start gap-6 pt-1">
        <div className="text-[11px] text-slate-700 space-y-1 max-w-md">
          <div>
            <strong>Balance Pending Qty:</strong>{' '}
            <span className="font-mono font-semibold tabular-nums">
              {balanceQty.toLocaleString('en-IN')}
            </span>
          </div>
          {order.notes && (
            <div className="border border-slate-300 p-2 bg-slate-50">
              <strong className="text-slate-900">Order Notes:</strong> {order.notes}
            </div>
          )}
        </div>

        {!hidePrices && (
          <div className="text-right font-mono tabular-nums space-y-1 min-w-[210px] border border-slate-900 p-2.5 bg-slate-50">
            <div className="flex justify-between gap-4 text-[11px]">
              <span className="text-slate-600">Subtotal:</span>
              <span>{formatMoney(order.subtotal, currency)}</span>
            </div>
            {Number(order.discountAmount || 0) > 0 && (
              <div className="flex justify-between gap-4 text-[11px] text-emerald-700">
                <span>
                  Discount
                  {order.discountType === 'percent' && order.discountValue
                    ? ` (${order.discountValue}%)`
                    : ''}
                  :
                </span>
                <span>−{formatMoney(Number(order.discountAmount || 0), currency)}</span>
              </div>
            )}
            <div className="flex justify-between gap-4 text-[11px]">
              <span className="text-slate-600">GST (5%):</span>
              <span>{formatMoney(order.gstAmount, currency)}</span>
            </div>
            {Number(order.transportCharges || 0) > 0 && (
              <div className="flex justify-between gap-4 text-[11px]">
                <span className="text-slate-600">Transport Charges:</span>
                <span>{formatMoney(Number(order.transportCharges || 0), currency)}</span>
              </div>
            )}
            {Number(order.roundOff || 0) !== 0 && (
              <div className="flex justify-between gap-4 text-[11px]">
                <span className="text-slate-600">Round Off:</span>
                <span>
                  {Number(order.roundOff || 0) > 0 ? '+' : '−'}
                  {formatMoney(Math.abs(Number(order.roundOff || 0)), currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-4 text-sm font-bold border-t border-slate-900 pt-1">
              <span>Grand Total:</span>
              <span>{formatMoney(order.totalAmount, currency)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Authorized Signatures */}
      <div className="voucher-keep-together pt-8 grid grid-cols-3 gap-6 text-[11px] text-slate-700">
        <div>
          <div className="border-t border-slate-700 pt-1 font-medium text-slate-900">
            Buyer / Party Confirmation
          </div>
        </div>
        <div className="text-center">
          <div className="border-t border-slate-700 pt-1 font-medium text-slate-900">
            Dispatch / Accounts Check
          </div>
        </div>
        <div className="text-right">
          <div className="border-t border-slate-700 pt-1 font-medium text-slate-900">
            For {companyTitle}
          </div>
        </div>
      </div>
    </div>
  );
};
