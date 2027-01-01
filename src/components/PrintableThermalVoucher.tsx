import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  buildPackingSlipQrPayload,
  CurrencyCode,
  formatContactPhoneForRole,
  formatMoney,
  getAuditActionLabel,
  getDispatchStrategyMeta,
  getPartyDisplayName,
  GODOWN_LABELS,
  normalizeBaleMovementStatus,
  UserRole,
} from '../types';
import type { ActiveVoucherPayload } from '../services/voucherExportService';
import type { ThermalWidthMm } from '../services/thermalPrinterService';

interface PrintableThermalVoucherProps {
  voucher: ActiveVoucherPayload;
  companyTitle: string;
  currency: CurrencyCode;
  role?: UserRole;
  packingQrMode: 'details' | 'link';
  widthMm: ThermalWidthMm;
  hidePrices?: boolean;
}

const ThermalRow: React.FC<{
  label: string;
  value: React.ReactNode;
  bold?: boolean;
}> = ({ label, value, bold = false }) => (
  <div
    className={`flex items-baseline justify-between gap-2 leading-snug ${
      bold ? 'font-bold text-black' : 'text-black'
    }`}
  >
    <span className="shrink-0">{label}</span>
    <span className="text-right break-words min-w-0 tabular-nums">{value}</span>
  </div>
);

const ThermalDivider: React.FC<{ double?: boolean }> = ({ double = false }) => (
  <div
    className={`my-1.5 border-t ${
      double ? 'border-solid border-t-2 border-black' : 'border-dashed border-black'
    }`}
  />
);

/**
 * Dedicated monochrome 80mm / 58mm thermal receipt voucher layout covering every voucher type.
 * Optimized for zero-ink-waste high-contrast thermal roll printing with dashed rules and QR codes.
 */
export const PrintableThermalVoucher: React.FC<PrintableThermalVoucherProps> = ({
  voucher,
  companyTitle,
  currency,
  role = 'client',
  packingQrMode,
  widthMm,
  hidePrices = false,
}) => {
  const is58 = widthMm === 58;
  const textSizeClass = is58 ? 'text-[10px]' : 'text-[11px]';
  const titleSizeClass = is58 ? 'text-[12px]' : 'text-[14px]';
  const widthStyle = is58 ? 'w-[54mm]' : 'w-[76mm]';
  const qrSize = is58 ? 84 : 104;

  const printedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const renderPackingSlipCopy = (
    slipVoucher: Extract<ActiveVoucherPayload, { kind: 'packing_slip' }>,
    variant: 'bale' | 'billing',
    pageBreakAfter = false
  ) => {
    const { slip, baleMovements } = slipVoucher;
    const isBale = variant === 'bale';
    const omitRates = isBale || hidePrices;
    const linkedBales = baleMovements.filter(
      (m) =>
        m.packingSlipId === slip.id ||
        (slip.serialNumber && m.packingSlipNumber === slip.serialNumber)
    );
    const qrPayload = buildPackingSlipQrPayload(
      slip,
      packingQrMode,
      currency,
      companyTitle,
      omitRates
    );

    return (
      <div
        key={variant}
        className={`thermal-receipt-sheet ${widthStyle} mx-auto bg-white text-black font-mono ${textSizeClass} leading-snug px-1 py-2 ${
          pageBreakAfter ? 'print-page-break mb-6 border-b-2 border-dashed border-black pb-5' : ''
        }`}
      >
        <div className="text-center space-y-0.5">
          <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
            {companyTitle}
          </div>
          <div className="font-bold uppercase">BALE PACKING SLIP</div>
          <div className="font-bold uppercase">
            {isBale
              ? 'COPY 1 — BALE COPY (NO RATES)'
              : hidePrices
                ? 'COPY 2 — BILLING COPY (NO RATES)'
                : 'COPY 2 — BILLING COPY'}
          </div>
        </div>

        <ThermalDivider double />

        <div className="space-y-0.5">
          <ThermalRow label="Serial #:" value={slip.serialNumber} bold />
          {slip.partySerialNumber && (
            <ThermalRow label="Party Seq #:" value={slip.partySerialNumber} />
          )}
          <ThermalRow label="Date:" value={slip.date} />
          {slip.orderNumber && <ThermalRow label="Order #:" value={slip.orderNumber} />}
          <ThermalRow
            label="Party:"
            value={`${slip.partyName}${slip.partyCode ? ` (${slip.partyCode})` : ''}`}
            bold
          />
          {slip.transport && <ThermalRow label="Transport:" value={slip.transport} />}
          {slip.lrNumber && <ThermalRow label="LR #:" value={slip.lrNumber} />}
        </div>

        <ThermalDivider />

        <div className="flex justify-between font-bold uppercase">
          <span>Quality</span>
          <span>{omitRates ? 'Qty' : 'Qty / Amt'}</span>
        </div>
        <ThermalDivider />

        <div className="space-y-1.5">
          {slip.items.map((item, idx) => {
            const rate = item.rate ?? 0;
            const amount = item.total > 0 ? item.total : rate > 0 ? rate * item.quantity : 0;
            return (
              <div key={`${item.qualityName}-${idx}`} className="voucher-keep-together">
                <div className="font-bold">
                  {idx + 1}. {item.qualityName}
                </div>
                {omitRates ? (
                  <ThermalRow
                    label={item.itemDescription ? `  ${item.itemDescription}` : '  Qty'}
                    value={`${item.quantity.toLocaleString('en-IN')} ${item.unit || ''}`.trim()}
                  />
                ) : (
                  <ThermalRow
                    label={`  ${item.quantity.toLocaleString('en-IN')} ${item.unit || ''}${
                      rate > 0 ? ` x ${formatMoney(rate, currency)}` : ''
                    }`}
                    value={amount > 0 ? formatMoney(amount, currency) : `${item.quantity}`}
                  />
                )}
              </div>
            );
          })}
        </div>

        <ThermalDivider double />

        <ThermalRow
          label="TOTAL QTY:"
          value={slip.totalQuantity.toLocaleString('en-IN')}
          bold
        />

        {linkedBales.length > 0 && (
          <>
            <ThermalDivider />
            <div>
              <span className="font-bold">Bales: </span>
              {linkedBales.map((m) => m.baleNumber).join(', ')}
            </div>
          </>
        )}

        {slip.remarks && (
          <>
            <ThermalDivider />
            <div>
              <span className="font-bold">Remarks: </span>
              {slip.remarks}
            </div>
          </>
        )}

        {/* Scannable QR Code */}
        <ThermalDivider />
        <div className="flex flex-col items-center py-1.5 voucher-keep-together">
          <QRCodeSVG value={qrPayload} size={qrSize} level="M" fgColor="#000000" bgColor="#FFFFFF" />
          <div className="mt-1 text-[9px] text-center">
            Scan to verify {slip.serialNumber}
          </div>
        </div>

        <ThermalDivider />
        <div className="text-center text-[9px] space-y-0.5 pb-4">
          <div>Printed: {printedAt}</div>
          <div>{companyTitle} · OrderBook Thermal</div>
        </div>
      </div>
    );
  };

  if (voucher.kind === 'packing_slip') {
    if (voucher.copyMode === 'both') {
      return (
        <div>
          {renderPackingSlipCopy(voucher, 'bale', true)}
          {renderPackingSlipCopy(voucher, 'billing', false)}
        </div>
      );
    }
    return renderPackingSlipCopy(voucher, voucher.copyMode, false);
  }

  return (
    <div
      className={`thermal-receipt-sheet ${widthStyle} mx-auto bg-white text-black font-mono ${textSizeClass} leading-snug px-1 py-2`}
    >
      {/* SALES ORDER */}
      {voucher.kind === 'sales_order' && (() => {
        const { order, party } = voucher;
        const balanceQty = Math.max(0, order.totalOrderedQty - order.totalDispatchedQty);
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">SALES ORDER VOUCHER</div>
              <div className="font-bold">
                {order.globalOrderNumber} · {order.partyOrderNumber}
              </div>
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow label="Date:" value={order.orderDate} />
              {order.dueDate && <ThermalRow label="Due Date:" value={order.dueDate} />}
              <ThermalRow label="Status:" value={order.status} bold />
              <ThermalRow
                label="Party:"
                value={`${order.partyName} (${order.partyCode})`}
                bold
              />
              {party?.city && <ThermalRow label="City:" value={party.city} />}
              {party?.phone && (
                <ThermalRow
                  label="Phone:"
                  value={formatContactPhoneForRole(party.phone, role)}
                />
              )}
              {order.poRef && <ThermalRow label="PO Ref:" value={order.poRef} />}
              {order.transport && <ThermalRow label="Transport:" value={order.transport} />}
              {order.lrNumber && <ThermalRow label="LR #:" value={order.lrNumber} />}
            </div>
            <ThermalDivider />
            <div className="flex justify-between font-bold uppercase">
              <span>{hidePrices ? 'Item' : 'Item / Qty'}</span>
              <span>{hidePrices ? 'Qty' : 'Amount'}</span>
            </div>
            <ThermalDivider />
            <div className="space-y-1.5">
              {order.lineItems.map((line, idx) => (
                <div key={`${line.sku || line.itemName}-${idx}`} className="voucher-keep-together">
                  <div className="font-bold">
                    {idx + 1}. {line.itemName}
                    {line.shade ? ` (${line.shade})` : ''}
                  </div>
                  {hidePrices ? (
                    <ThermalRow
                      label={`  Disp: ${line.dispatchedQty.toLocaleString('en-IN')} ${line.unit}`}
                      value={`${line.orderedQty.toLocaleString('en-IN')} ${line.unit}`}
                    />
                  ) : (
                    <ThermalRow
                      label={`  ${line.orderedQty} ${line.unit} x ${formatMoney(line.rate, currency)}`}
                      value={formatMoney(line.orderedQty * line.rate, currency)}
                    />
                  )}
                </div>
              ))}
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow
                label="Ordered Qty:"
                value={order.totalOrderedQty.toLocaleString('en-IN')}
              />
              <ThermalRow
                label="Dispatched:"
                value={order.totalDispatchedQty.toLocaleString('en-IN')}
              />
              <ThermalRow
                label="Balance Due:"
                value={balanceQty.toLocaleString('en-IN')}
                bold
              />
              {!hidePrices && (
                <>
                  {Number(order.transportCharges || 0) > 0 && (
                    <ThermalRow
                      label="Transport:"
                      value={formatMoney(Number(order.transportCharges || 0), currency)}
                    />
                  )}
                  {Number(order.roundOff || 0) !== 0 && (
                    <ThermalRow
                      label="Round Off:"
                      value={`${Number(order.roundOff || 0) > 0 ? '+' : '-'}${formatMoney(
                        Math.abs(Number(order.roundOff || 0)),
                        currency
                      )}`}
                    />
                  )}
                  <ThermalRow
                    label="GRAND TOTAL:"
                    value={formatMoney(order.totalAmount, currency)}
                    bold
                  />
                </>
              )}
            </div>
            {order.notes && (
              <>
                <ThermalDivider />
                <div>
                  <span className="font-bold">Notes: </span>
                  {order.notes}
                </div>
              </>
            )}
          </>
        );
      })()}

      {/* PURCHASE ORDER */}
      {voucher.kind === 'purchase_order' && (() => {
        const { po, vendor } = voucher;
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">PURCHASE ORDER</div>
              <div className="font-bold">{po.poNumber}</div>
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow label="PO Date:" value={po.poDate} />
              <ThermalRow label="Expected:" value={po.expectedDeliveryDate || '—'} />
              <ThermalRow label="Status:" value={po.status} bold />
              <ThermalRow label="Godown:" value={GODOWN_LABELS[po.godown] || po.godown} />
              <ThermalRow
                label="Vendor:"
                value={`${po.vendorName} (${po.vendorCode})`}
                bold
              />
              {vendor?.phone && (
                <ThermalRow
                  label="Phone:"
                  value={formatContactPhoneForRole(vendor.phone, role)}
                />
              )}
              {po.salesOrderNumber && (
                <ThermalRow label="Linked SO:" value={po.salesOrderNumber} />
              )}
            </div>
            <ThermalDivider />
            <div className="flex justify-between font-bold uppercase">
              <span>{hidePrices ? 'Item' : 'Item / Qty'}</span>
              <span>{hidePrices ? 'Qty' : 'Amount'}</span>
            </div>
            <ThermalDivider />
            <div className="space-y-1.5">
              {po.items.map((item, idx) => (
                <div key={`${item.quality}-${idx}`} className="voucher-keep-together">
                  <div className="font-bold">
                    {idx + 1}. {item.quality}
                  </div>
                  {hidePrices ? (
                    <ThermalRow
                      label={item.description ? `  ${item.description}` : '  Qty'}
                      value={`${item.quantity.toLocaleString('en-IN')} ${item.unit}`}
                    />
                  ) : (
                    <ThermalRow
                      label={`  ${item.quantity} ${item.unit} x ${formatMoney(item.rate, currency)}`}
                      value={formatMoney(item.amount, currency)}
                    />
                  )}
                </div>
              ))}
            </div>
            <ThermalDivider double />
            <ThermalRow
              label="Total Qty:"
              value={po.totalQuantity.toLocaleString('en-IN')}
              bold={hidePrices}
            />
            {!hidePrices && (
              <>
                {Number(po.transportCharges || 0) > 0 && (
                  <ThermalRow
                    label="Transport:"
                    value={formatMoney(Number(po.transportCharges || 0), currency)}
                  />
                )}
                {Number(po.roundOff || 0) !== 0 && (
                  <ThermalRow
                    label="Round Off:"
                    value={`${Number(po.roundOff || 0) > 0 ? '+' : '-'}${formatMoney(
                      Math.abs(Number(po.roundOff || 0)),
                      currency
                    )}`}
                  />
                )}
                <ThermalRow
                  label="PO TOTAL:"
                  value={formatMoney(po.totalAmount, currency)}
                  bold
                />
              </>
            )}
            {po.paymentTerms && <ThermalRow label="Terms:" value={po.paymentTerms} />}
          </>
        );
      })()}

      {/* PURCHASE CHALAN */}
      {voucher.kind === 'purchase_chalan' && (() => {
        const { entry, vendor } = voucher;
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">PURCHASE INWARD CHALAN</div>
              <div className="font-bold">
                {entry.entryNumber} · {entry.chalanNumber}
              </div>
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow label="Date:" value={entry.purchaseDate} />
              <ThermalRow label="Status:" value={entry.status} bold />
              <ThermalRow
                label="Godown:"
                value={GODOWN_LABELS[entry.godown] || entry.godown}
              />
              <ThermalRow
                label="Vendor:"
                value={`${entry.vendorName} (${entry.vendorCode})`}
                bold
              />
              {entry.invoiceNumber && (
                <ThermalRow label="Invoice #:" value={entry.invoiceNumber} />
              )}
              {entry.purchaseOrderNumber && (
                <ThermalRow label="PO #:" value={entry.purchaseOrderNumber} />
              )}
              {vendor?.gstin && <ThermalRow label="GSTIN:" value={vendor.gstin} />}
            </div>
            <ThermalDivider />
            <div className="flex justify-between font-bold uppercase">
              <span>{hidePrices ? 'Item' : 'Item / Qty'}</span>
              <span>{hidePrices ? 'Qty' : 'Amount'}</span>
            </div>
            <ThermalDivider />
            <div className="space-y-1.5">
              {entry.items.map((item, idx) => (
                <div key={`${item.quality}-${idx}`} className="voucher-keep-together">
                  <div className="font-bold">
                    {idx + 1}. {item.quality}
                  </div>
                  {hidePrices ? (
                    <ThermalRow
                      label={item.description ? `  ${item.description}` : '  Qty'}
                      value={`${item.quantity.toLocaleString('en-IN')} ${item.unit}`}
                    />
                  ) : (
                    <ThermalRow
                      label={`  ${item.quantity} ${item.unit} x ${formatMoney(item.rate, currency)}`}
                      value={formatMoney(item.amount, currency)}
                    />
                  )}
                </div>
              ))}
            </div>
            <ThermalDivider double />
            <ThermalRow
              label="Total Qty:"
              value={entry.totalQuantity.toLocaleString('en-IN')}
              bold={hidePrices}
            />
            {!hidePrices && (
              <ThermalRow
                label="GRAND TOTAL:"
                value={formatMoney(entry.totalAmount, currency)}
                bold
              />
            )}
          </>
        );
      })()}

      {/* PRICELIST */}
      {voucher.kind === 'pricelist' && (() => {
        const { pricelist } = voucher;
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">QUALITY RATE CARD</div>
              <div className="font-bold">{pricelist.pricelistNumber}</div>
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow label="Name:" value={pricelist.name} bold />
              <ThermalRow label="Created:" value={pricelist.createdDate} />
              <ThermalRow label="Valid Until:" value={pricelist.validUntil} bold />
              <ThermalRow label="Terms:" value={pricelist.paymentTerms} />
            </div>
            <ThermalDivider />
            <div className="flex justify-between font-bold uppercase">
              <span>Quality</span>
              <span>{hidePrices ? 'Unit' : 'Rate'}</span>
            </div>
            <ThermalDivider />
            <div className="space-y-1">
              {pricelist.items.map((row, idx) => (
                <ThermalRow
                  key={`${row.sr}-${idx}`}
                  label={`${idx + 1}. ${row.quality}`}
                  value={hidePrices ? row.unit : `${formatMoney(row.rate, currency)}/${row.unit}`}
                />
              ))}
            </div>
            {pricelist.remarks && (
              <>
                <ThermalDivider />
                <div>
                  <span className="font-bold">Remarks: </span>
                  {pricelist.remarks}
                </div>
              </>
            )}
          </>
        );
      })()}

      {/* BALANCE STATEMENT */}
      {voucher.kind === 'balance_statement' && (() => {
        const { report, selectedParty, includeSettled } = voucher.payload;
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">BALANCE DUE STATEMENT</div>
              <div className="font-bold">
                {selectedParty
                  ? `${getPartyDisplayName(selectedParty)} (${selectedParty.code})`
                  : 'All Buyer Parties'}
              </div>
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow label="Open Orders:" value={report.totals.openOrderCount} />
              <ThermalRow
                label="Scope:"
                value={includeSettled ? 'All Confirmed' : 'Pending Only'}
              />
              <ThermalRow
                label="Ordered Qty:"
                value={report.totals.totalOrderedQty.toLocaleString('en-IN')}
              />
              <ThermalRow
                label="Delivered:"
                value={report.totals.totalDeliveredQty.toLocaleString('en-IN')}
              />
              <ThermalRow
                label="NET BALANCE:"
                value={report.totals.balanceDueQty.toLocaleString('en-IN')}
                bold
              />
              {!hidePrices && (
                <ThermalRow
                  label="PENDING VAL:"
                  value={formatMoney(report.totals.pendingValue, currency)}
                  bold
                />
              )}
            </div>
            {report.lineRows.length > 0 && (
              <>
                <ThermalDivider />
                <div className="space-y-1.5">
                  {report.lineRows.map((row, idx) => (
                    <div
                      key={`${row.orderId}-${row.qualityName}-${idx}`}
                      className="voucher-keep-together"
                    >
                      <div className="font-bold">
                        {row.globalOrderNumber} · {row.partyName}
                      </div>
                      <ThermalRow
                        label={`  ${row.qualityName}`}
                        value={`Bal ${row.balanceDueQty.toLocaleString('en-IN')} ${row.unit}`}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        );
      })()}

      {/* BALE MOVEMENT DAYBOOK */}
      {voucher.kind === 'daybook' && (() => {
        const { dateLabel, movements, transportFilter, supervisorFilter } = voucher.payload;
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">BALE MOVEMENT DAYBOOK</div>
              <div className="font-bold">{dateLabel}</div>
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow label="Total Bales:" value={movements.length} bold />
              {transportFilter && transportFilter !== 'ALL' && (
                <ThermalRow label="Transport:" value={transportFilter} />
              )}
              {supervisorFilter && supervisorFilter !== 'ALL' && (
                <ThermalRow label="Supervisor:" value={supervisorFilter} />
              )}
            </div>
            <ThermalDivider />
            <div className="space-y-1.5">
              {movements.map((m, idx) => (
                <div key={m.id} className="voucher-keep-together">
                  <ThermalRow
                    label={`${idx + 1}. ${m.baleNumber}`}
                    value={normalizeBaleMovementStatus(m.status)}
                    bold
                  />
                  <div>
                    {'  '}
                    {m.partyName || m.transport || '—'} · {m.quality}
                  </div>
                </div>
              ))}
            </div>
          </>
        );
      })()}

      {/* AUDIT PACK */}
      {voucher.kind === 'audit_pack' && (() => {
        const { entries, scopeSummary, generatedByName } = voucher.payload;
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">AUDIT TRAIL SUMMARY</div>
              <div className="font-bold">{entries.length} Events</div>
            </div>
            <ThermalDivider double />
            <div className="space-y-0.5">
              <ThermalRow label="Prepared By:" value={generatedByName} />
              <div>
                <span className="font-bold">Scope: </span>
                {scopeSummary}
              </div>
            </div>
            <ThermalDivider />
            <div className="space-y-1.5">
              {entries.slice(0, 60).map((e) => (
                <div key={e.id} className="voucher-keep-together">
                  <ThermalRow
                    label={e.auditNumber || e.module}
                    value={getAuditActionLabel(e.action)}
                    bold
                  />
                  <div>{e.summary}</div>
                </div>
              ))}
            </div>
          </>
        );
      })()}

      {/* WAITING LIST */}
      {voucher.kind === 'waiting_list' && (() => {
        const { waitingGroups, categoryLabel, strategy = 'auto_fifo' } = voucher;
        const strat = getDispatchStrategyMeta(strategy);
        const totalPending = waitingGroups.reduce((s, g) => s + g.totalPendingQty, 0);
        return (
          <>
            <div className="text-center space-y-0.5">
              <div className={`${titleSizeClass} font-bold uppercase tracking-tight`}>
                {companyTitle}
              </div>
              <div className="font-bold uppercase">ITEMWISE WAITING LIST</div>
              <div className="font-bold">
                {categoryLabel} · {strat.shortLabel}
              </div>
            </div>
            <ThermalDivider double />
            <ThermalRow label="Waiting Items:" value={waitingGroups.length} />
            <ThermalRow
              label="TOTAL PENDING:"
              value={totalPending.toLocaleString('en-IN')}
              bold
            />
            <ThermalDivider />
            <div className="space-y-1">
              {waitingGroups.map((g, idx) => (
                <ThermalRow
                  key={`${g.itemName}-${idx}`}
                  label={`${idx + 1}. ${g.itemName}`}
                  value={`${g.totalPendingQty.toLocaleString('en-IN')} ${g.unit}`}
                />
              ))}
            </div>
          </>
        );
      })()}

      {/* Common Footer */}
      <ThermalDivider />
      <div className="text-center text-[9px] space-y-0.5 pb-4">
        <div>Printed: {printedAt}</div>
        <div>{companyTitle} · OrderBook Thermal</div>
      </div>
    </div>
  );
};
