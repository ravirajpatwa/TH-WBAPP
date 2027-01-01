import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  BALE_MOVEMENT_STATUSES,
  BaleMovement,
  buildPackingSlipQrPayload,
  CurrencyCode,
  formatMoney,
  getBaleMovementStageIndex,
  getPackingSlipDeliveryInfo,
  normalizeBaleMovementStatus,
  PackingSlip,
  PackingSlipCopyMode,
} from '../types';

interface PrintablePackingSlipProps {
  slip: PackingSlip;
  baleMovements?: BaleMovement[];
  copyMode: PackingSlipCopyMode;
  qrMode: 'details' | 'link';
  currency: CurrencyCode;
  companyTitle: string;
  hidePrices?: boolean;
}

interface SingleCopyProps {
  slip: PackingSlip;
  linkedMovements: BaleMovement[];
  variant: 'bale' | 'billing';
  qrMode: 'details' | 'link';
  currency: CurrencyCode;
  companyTitle: string;
  pageBreakAfter?: boolean;
  hidePrices?: boolean;
}

const SinglePackingSlipCopy: React.FC<SingleCopyProps> = ({
  slip,
  linkedMovements,
  variant,
  qrMode,
  currency,
  companyTitle,
  pageBreakAfter = false,
  hidePrices = false,
}) => {
  const isBaleCopy = variant === 'bale';
  const omitRates = isBaleCopy || hidePrices;
  const copyBannerTitle = isBaleCopy
    ? 'COPY 1 — PACKED BALE CHALAN COPY'
    : 'COPY 2 — BACKEND OFFICE / BILLING COPY';
  const copyBannerSubtitle = isBaleCopy
    ? 'For keeping inside packed bale (Rates omitted)'
    : hidePrices
    ? 'Quantity-only print (Rates & totals hidden)'
    : 'For backend office invoicing & accounts billing';

  const highestStageIndex = linkedMovements.reduce(
    (max, bm) => Math.max(max, getBaleMovementStageIndex(bm.status)),
    -1
  );

  return (
    <div
      className={`voucher-sheet max-w-3xl mx-auto border border-slate-900 p-6 space-y-4 text-xs text-slate-900 bg-white ${
        pageBreakAfter ? 'print-page-break mb-8' : ''
      }`}
    >
      {/* Top Copy Identification Strip */}
      <div className="flex items-center justify-between border border-slate-900 bg-slate-100 px-3 py-1.5">
        <span className="font-bold tracking-wider uppercase text-[11px]">
          {copyBannerTitle}
        </span>
        <span className="text-[11px] text-slate-700">{copyBannerSubtitle}</span>
      </div>

      {/* Header + Serial Numbers + Scannable QR Code */}
      <div className="flex justify-between items-start gap-4 border-b border-slate-900 pb-3">
        <div>
          <h1 className="text-lg font-bold">{companyTitle}</h1>
          <p className="text-slate-600 uppercase tracking-wider font-semibold">
            Bale Chalan / Packing Slip
          </p>
        </div>

        <div className="flex items-start gap-4">
          <div className="text-right font-mono space-y-0.5">
            <div className="font-bold text-sm">
              Serial #: {slip.serialNumber}
            </div>
            {slip.partySerialNumber && (
              <div className="font-semibold">
                Party Seq #: {slip.partySerialNumber}
              </div>
            )}
            <div>Date: {slip.date}</div>
            {slip.orderNumber && <div>Order #: {slip.orderNumber}</div>}
          </div>

          <div className="flex flex-col items-center border border-slate-300 p-1.5 bg-white">
            <QRCodeSVG
              value={buildPackingSlipQrPayload(
                slip,
                qrMode,
                currency,
                companyTitle,
                omitRates
              )}
              size={78}
              level="M"
              fgColor="#0F172A"
              bgColor="#FFFFFF"
            />
            <span className="text-[9px] font-mono text-slate-600 mt-1">
              {isBaleCopy ? 'Scan Bale' : 'Scan Billing'}
            </span>
          </div>
        </div>
      </div>

      {/* Party, Order, Transport & Booking Station Metadata */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-3">
        <div className="space-y-1">
          <div>
            <strong>Party Name:</strong> {slip.partyName}
            {slip.partyCode ? ` (${slip.partyCode})` : ''}
          </div>
          <div>
            <strong>Order Number:</strong>{' '}
            <span className="font-mono">{slip.orderNumber || '—'}</span>
          </div>
          {slip.baleCount > 0 && (
            <div>
              <strong>Bales Packed:</strong>{' '}
              <span className="font-mono">{slip.baleCount}</span>
            </div>
          )}
          {slip.packingSupervisor && (
            <div>
              <strong>Packing Supervisor:</strong> {slip.packingSupervisor}
            </div>
          )}
        </div>
        <div className="space-y-1 text-right">
          <div>
            <strong>Transport:</strong> {slip.transport || '—'}
          </div>
          <div>
            <strong>Booking Station:</strong> {slip.bookingStation || '—'}
          </div>
          {slip.lrNumber && (
            <div>
              <strong>LR / Bilty #:</strong>{' '}
              <span className="font-mono">{slip.lrNumber}</span>
            </div>
          )}
          {!isBaleCopy && slip.billingManager && (
            <div>
              <strong>Billing Manager:</strong> {slip.billingManager}
            </div>
          )}
        </div>
      </div>

      {/* Itemized Packing Table: Copy 1 omits Rates/Totals, Copy 2 includes Rates/Totals */}
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-y border-slate-900 bg-slate-100">
            <th className="py-2 px-2 text-left w-10">SR</th>
            <th className="py-2 px-2 text-left">Quality Name</th>
            <th className="py-2 px-2 text-left">Item Description</th>
            <th className="py-2 px-2 text-right">Quantity</th>
            <th className="py-2 px-2 text-left">Unit</th>
            {!omitRates && (
              <>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 px-2 text-right">Total</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {slip.items.map((row, idx) => (
            <tr key={idx} className="border-b border-slate-200">
              <td className="py-2 px-2 font-mono">{row.sr || idx + 1}</td>
              <td className="py-2 px-2 font-medium">{row.qualityName}</td>
              <td className="py-2 px-2">{row.itemDescription || '—'}</td>
              <td className="py-2 px-2 text-right font-mono tabular-nums">
                {row.quantity.toLocaleString('en-IN')}
              </td>
              <td className="py-2 px-2">{row.unit}</td>
              {!omitRates && (
                <>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">
                    {formatMoney(row.rate, currency)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums font-medium">
                    {formatMoney(row.total, currency)}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-900 font-bold">
            <td colSpan={3} className="py-2 px-2 text-right">
              Total Quantity
            </td>
            <td className="py-2 px-2 text-right font-mono tabular-nums">
              {slip.totalQuantity.toLocaleString('en-IN')}
            </td>
            {omitRates ? (
              <td className="py-2 px-2 text-left font-normal text-slate-600">
                ({slip.items.length} {slip.items.length === 1 ? 'item' : 'items'})
              </td>
            ) : (
              <>
                <td colSpan={2} className="py-2 px-2 text-right">
                  Grand Total
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums">
                  {formatMoney(slip.grandTotal, currency)}
                </td>
              </>
            )}
          </tr>
        </tfoot>
      </table>

      {slip.remarks && (
        <div className="pt-1 text-slate-700">
          <strong>Remarks:</strong> {slip.remarks}
        </div>
      )}

      {/* Office Billing Control Strip (Copy 2 only) */}
      {!isBaleCopy && (
        <div className="grid grid-cols-3 gap-4 border border-slate-300 bg-slate-50 px-3 py-2 text-[11px] font-mono">
          <div>GST Invoice #: ________________</div>
          <div>Bill Date: ________________</div>
          <div>
            Billing Manager:{' '}
            {slip.billingManager ? (
              <span className="font-sans font-semibold text-slate-900">
                {slip.billingManager}
              </span>
            ) : (
              '________________'
            )}
          </div>
        </div>
      )}

      {/* Designated Bale Movement Trail Box at Bottom of Bale Chalan */}
      <div className="border border-slate-900 bg-white">
        <div className="flex items-center justify-between bg-slate-100 border-b border-slate-900 px-3 py-1.5">
          <span className="font-bold uppercase tracking-wider text-[10px] text-slate-900">
            Bale Movement Trail
          </span>
          <span className="font-mono text-[10px] text-slate-700">
            {linkedMovements.length > 0
              ? `${linkedMovements.length} ${
                  linkedMovements.length === 1 ? 'entry' : 'entries'
                } logged`
              : 'In Godown → To Transport → LR Received'}
          </span>
        </div>

        {/* 3-Stage Movement Checkpoint Bar */}
        <div className="grid grid-cols-3 border-b border-slate-300 divide-x divide-slate-300 text-[10px]">
          {BALE_MOVEMENT_STATUSES.map((stage, idx) => {
            const reached = highestStageIndex >= idx;
            return (
              <div
                key={stage}
                className={`px-2.5 py-1.5 flex items-center gap-1.5 ${
                  reached ? 'bg-slate-50 font-semibold text-slate-900' : 'text-slate-600'
                }`}
              >
                <span className="font-mono text-[11px] leading-none">
                  {reached ? '☑' : '☐'}
                </span>
                <span className="truncate">
                  {idx + 1}. {stage}
                </span>
              </div>
            );
          })}
        </div>

        {/* Movement Trail Rows (Logged Entries or Physical Floor Handover Table) */}
        {linkedMovements.length > 0 ? (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-700">
                <th className="py-1.5 px-2 text-left">Bale No.</th>
                <th className="py-1.5 px-2 text-left">Date &amp; Time</th>
                <th className="py-1.5 px-2 text-left">Transport &amp; LR</th>
                <th className="py-1.5 px-2 text-left">Carrier</th>
                <th className="py-1.5 px-2 text-left">Supervisor</th>
                {!isBaleCopy && <th className="py-1.5 px-2 text-left">Invoice #</th>}
                <th className="py-1.5 px-2 text-right">Stage</th>
              </tr>
            </thead>
            <tbody>
              {linkedMovements.map((bm) => (
                <tr key={bm.id} className="border-b border-slate-200 last:border-b-0">
                  <td className="py-1.5 px-2 font-mono font-semibold">
                    {bm.baleNumber}
                  </td>
                  <td className="py-1.5 px-2 font-mono tabular-nums whitespace-nowrap">
                    {bm.movementDate}
                    {bm.movementTime ? ` ${bm.movementTime}` : ''}
                  </td>
                  <td className="py-1.5 px-2">
                    <div>{bm.transport || '—'}</div>
                    {bm.lrNumber && (
                      <div className="font-mono text-[9px] text-slate-600">
                        LR: {bm.lrNumber}
                        {bm.lrDate ? ` (${bm.lrDate})` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-1.5 px-2">{bm.carrier || '—'}</td>
                  <td className="py-1.5 px-2">{bm.supervisor || '—'}</td>
                  {!isBaleCopy && (
                    <td className="py-1.5 px-2 font-mono">
                      {bm.invoiceNumber || '—'}
                    </td>
                  )}
                  <td className="py-1.5 px-2 text-right font-semibold whitespace-nowrap">
                    {normalizeBaleMovementStatus(bm.status)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-700">
                <th className="py-1.5 px-2 text-left">Bale No.</th>
                <th className="py-1.5 px-2 text-left">Date / Time</th>
                <th className="py-1.5 px-2 text-left">Carrier / Vehicle</th>
                <th className="py-1.5 px-2 text-left">Supervisor</th>
                <th className="py-1.5 px-2 text-left">Stage / Initials</th>
              </tr>
            </thead>
            <tbody>
              {[0, 1].map((rowIdx) => (
                <tr
                  key={rowIdx}
                  className="border-b border-slate-200 last:border-b-0 h-6"
                >
                  <td className="py-2 px-2 font-mono text-slate-400">
                    {rowIdx === 0 ? '________________' : '________________'}
                  </td>
                  <td className="py-2 px-2 font-mono text-slate-400">
                    ____/____ &nbsp;__:__
                  </td>
                  <td className="py-2 px-2 text-slate-400">__________________</td>
                  <td className="py-2 px-2 text-slate-400">______________</td>
                  <td className="py-2 px-2 text-slate-400">______________</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Copy-Specific Signatures */}
      <div className="voucher-keep-together pt-6 flex justify-between text-[11px] text-slate-700">
        {isBaleCopy ? (
          <>
            <div>Packed &amp; Checked By</div>
            <div className="text-center">
              <div>Bale Packing Supervisor</div>
              {slip.packingSupervisor && (
                <div className="font-semibold text-slate-900 mt-0.5">
                  ({slip.packingSupervisor})
                </div>
              )}
            </div>
            <div className="text-right">
              <div>Party / Receiver Verification</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {slip.partyName}
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <div>Packing Supervisor</div>
              {slip.packingSupervisor && (
                <div className="font-semibold text-slate-900 mt-0.5">
                  ({slip.packingSupervisor})
                </div>
              )}
            </div>
            <div className="text-center">
              <div>Backend Billing Manager</div>
              {slip.billingManager && (
                <div className="font-semibold text-slate-900 mt-0.5">
                  ({slip.billingManager})
                </div>
              )}
            </div>
            <div className="text-right">
              For {companyTitle} (Authorized Signatory)
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export const PrintablePackingSlip: React.FC<PrintablePackingSlipProps> = ({
  slip,
  baleMovements = [],
  copyMode,
  qrMode,
  currency,
  companyTitle,
  hidePrices = false,
}) => {
  const linkedMovements = [...getPackingSlipDeliveryInfo(slip, baleMovements).linkedBales].sort(
    (a, b) => {
      const dateDiff = (a.movementDate || '').localeCompare(b.movementDate || '');
      if (dateDiff !== 0) return dateDiff;
      return (a.movementTime || '').localeCompare(b.movementTime || '');
    }
  );

  if (copyMode === 'bale') {
    return (
      <SinglePackingSlipCopy
        slip={slip}
        linkedMovements={linkedMovements}
        variant="bale"
        qrMode={qrMode}
        currency={currency}
        companyTitle={companyTitle}
        hidePrices={hidePrices}
      />
    );
  }

  if (copyMode === 'billing') {
    return (
      <SinglePackingSlipCopy
        slip={slip}
        linkedMovements={linkedMovements}
        variant="billing"
        qrMode={qrMode}
        currency={currency}
        companyTitle={companyTitle}
        hidePrices={hidePrices}
      />
    );
  }

  return (
    <div>
      <SinglePackingSlipCopy
        slip={slip}
        linkedMovements={linkedMovements}
        variant="bale"
        qrMode={qrMode}
        currency={currency}
        companyTitle={companyTitle}
        pageBreakAfter
        hidePrices={hidePrices}
      />
      <SinglePackingSlipCopy
        slip={slip}
        linkedMovements={linkedMovements}
        variant="billing"
        qrMode={qrMode}
        currency={currency}
        companyTitle={companyTitle}
        hidePrices={hidePrices}
      />
    </div>
  );
};
