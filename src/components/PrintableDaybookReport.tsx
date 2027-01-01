import React from 'react';
import { BaleMovement, normalizeBaleMovementStatus } from '../types';

interface PrintableDaybookReportProps {
  companyTitle: string;
  dateLabel: string;
  movements: BaleMovement[];
  transportFilter?: string;
  supervisorFilter?: string;
}

export const PrintableDaybookReport: React.FC<PrintableDaybookReportProps> = ({
  companyTitle,
  dateLabel,
  movements,
  transportFilter,
  supervisorFilter,
}) => {
  const totalBales = movements.length;
  const billedCount = movements.filter((m) => m.invoiceNumber.trim() !== '').length;
  const unbilledCount = totalBales - billedCount;
  const uniqueTransports = new Set(
    movements.map((m) => m.transport.trim()).filter(Boolean)
  ).size;
  const uniqueCarriers = new Set(
    movements.map((m) => m.carrier.trim()).filter(Boolean)
  ).size;

  const generatedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="voucher-sheet max-w-5xl mx-auto p-6 text-slate-900 bg-white">
      {/* Header */}
      <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">
            Daily Godown &amp; Dispatch Register
          </div>
          <h1 className="text-xl font-bold tracking-tight mt-0.5">{companyTitle}</h1>
          <div className="text-sm font-semibold text-slate-800 mt-0.5">
            BALE MOVEMENT DAYBOOK REPORT
          </div>
        </div>
        <div className="text-right text-xs font-mono space-y-0.5">
          <div>
            <span className="text-slate-500">Period:</span>{' '}
            <strong className="text-slate-900">{dateLabel}</strong>
          </div>
          {transportFilter && transportFilter !== 'ALL' && (
            <div>
              <span className="text-slate-500">Transport:</span>{' '}
              <strong>{transportFilter}</strong>
            </div>
          )}
          {supervisorFilter && supervisorFilter !== 'ALL' && (
            <div>
              <span className="text-slate-500">Supervisor:</span>{' '}
              <strong>{supervisorFilter}</strong>
            </div>
          )}
          <div className="text-[10px] text-slate-500">Generated: {generatedAt}</div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-5 border-b border-slate-900 divide-x divide-slate-300 text-center py-2.5 text-xs bg-slate-50">
        <div>
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            Total Bales
          </div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5">
            {totalBales}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            With Invoice #
          </div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5">
            {billedCount}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            Pending Invoice
          </div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5">
            {unbilledCount}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            Transports
          </div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5">
            {uniqueTransports}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase text-slate-500 font-medium">
            Carriers
          </div>
          <div className="text-base font-bold font-mono tabular-nums mt-0.5">
            {uniqueCarriers}
          </div>
        </div>
      </div>

      {/* Main Daybook Table */}
      <div className="mt-4">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-slate-900 bg-slate-100 text-slate-800">
              <th className="py-2 px-2 text-left font-semibold w-8">SR</th>
              <th className="py-2 px-2 text-left font-semibold">Date / Time</th>
              <th className="py-2 px-2 text-left font-semibold">Bale No.</th>
              <th className="py-2 px-2 text-left font-semibold">Quality</th>
              <th className="py-2 px-2 text-left font-semibold">Transport &amp; LR</th>
              <th className="py-2 px-2 text-left font-semibold">Carrier</th>
              <th className="py-2 px-2 text-left font-semibold">Supervisor</th>
              <th className="py-2 px-2 text-left font-semibold">Invoice No.</th>
              <th className="py-2 px-2 text-left font-semibold">Stage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {movements.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-500">
                  No bale movements recorded for the selected Daybook period.
                </td>
              </tr>
            ) : (
              movements.map((m, index) => (
                <tr key={m.id} className="align-top">
                  <td className="py-2 px-2 font-mono tabular-nums text-slate-500">
                    {index + 1}
                  </td>
                  <td className="py-2 px-2 font-mono tabular-nums whitespace-nowrap">
                    <div>{m.movementDate}</div>
                    {m.movementTime && (
                      <div className="text-[10px] text-slate-500">{m.movementTime}</div>
                    )}
                  </td>
                  <td className="py-2 px-2 font-mono font-semibold whitespace-nowrap">
                    <div>{m.baleNumber}</div>
                    {m.packingSlipNumber && (
                      <div className="text-[10px] font-normal text-slate-500">
                        Slip: {m.packingSlipNumber}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-2">
                    <div className="font-medium text-slate-900">{m.quality}</div>
                    {m.partyName && (
                      <div className="text-[10px] text-slate-500">
                        Party: {m.partyName}
                        {m.orderNumber ? ` · ${m.orderNumber}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-2">
                    <div>{m.transport || '—'}</div>
                    {m.lrNumber && (
                      <div className="text-[10px] font-mono text-slate-600">
                        LR: {m.lrNumber}
                        {m.lrDate ? ` · ${m.lrDate}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-2">{m.carrier || '—'}</td>
                  <td className="py-2 px-2">{m.supervisor || '—'}</td>
                  <td className="py-2 px-2 font-mono whitespace-nowrap">
                    {m.invoiceNumber || '—'}
                  </td>
                  <td className="py-2 px-2 whitespace-nowrap font-medium">
                    {normalizeBaleMovementStatus(m.status)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Signatories */}
      <div className="voucher-keep-together mt-12 pt-4 border-t border-slate-300 grid grid-cols-3 gap-8 text-xs">
        <div>
          <div className="h-10" />
          <div className="border-t border-slate-700 pt-1 font-semibold">
            Godown / Dispatch Supervisor
          </div>
          <div className="text-[10px] text-slate-500">Verified &amp; Checked By</div>
        </div>
        <div>
          <div className="h-10" />
          <div className="border-t border-slate-700 pt-1 font-semibold">
            Carrier / Tempo Receiver
          </div>
          <div className="text-[10px] text-slate-500">Signature &amp; Vehicle No.</div>
        </div>
        <div className="text-right">
          <div className="h-10" />
          <div className="border-t border-slate-700 pt-1 font-semibold">
            For {companyTitle}
          </div>
          <div className="text-[10px] text-slate-500">Authorized Signatory</div>
        </div>
      </div>
    </div>
  );
};
