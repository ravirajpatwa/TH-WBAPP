import {
  formatContactPhoneForRole,
  formatMoney,
  getAuditActionLabel,
  getDispatchStrategyMeta,
  getPartyDisplayName,
  GODOWN_LABELS,
  normalizeBaleMovementStatus,
} from '../types';
import type {
  ActiveVoucherPayload,
  VoucherExportContext,
} from './voucherExportService';

export type ThermalWidthMm = 80 | 58;

const THERMAL_WIDTH_PREF_KEY = 'orderbook_thermal_width_mm_v1';

export function loadPreferredThermalWidth(): ThermalWidthMm {
  try {
    const raw = localStorage.getItem(THERMAL_WIDTH_PREF_KEY);
    if (raw === '58') return 58;
  } catch {
    // ignore storage errors
  }
  return 80;
}

export function savePreferredThermalWidth(width: ThermalWidthMm): void {
  try {
    localStorage.setItem(THERMAL_WIDTH_PREF_KEY, String(width));
  } catch {
    // ignore storage errors
  }
}

export function isWebSerialSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serial' in navigator &&
    typeof (navigator as unknown as { serial?: { requestPort?: unknown } }).serial
      ?.requestPort === 'function'
  );
}

/** Sanitizes text for standard ASCII ESC/POS thermal receipt printers. */
function cleanThermalAscii(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/₹/g, 'Rs.')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '|')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/✓/g, 'OK')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function thermalMoney(amount: number, currency: VoucherExportContext['currency']): string {
  return cleanThermalAscii(formatMoney(Number.isFinite(amount) ? amount : 0, currency));
}

function wrapText(text: string, cols: number): string[] {
  const clean = cleanThermalAscii(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word.length > cols ? word.slice(0, cols) : word;
    } else if (current.length + 1 + word.length <= cols) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word.length > cols ? word.slice(0, cols) : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatTwoCol(left: string, right: string, cols: number): string {
  const l = cleanThermalAscii(left);
  const r = cleanThermalAscii(right);
  const minGap = 1;
  const maxLeft = Math.max(4, cols - r.length - minGap);
  const clippedLeft = l.length > maxLeft ? l.slice(0, maxLeft) : l;
  const spaces = Math.max(minGap, cols - clippedLeft.length - r.length);
  return `${clippedLeft}${' '.repeat(spaces)}${r}`;
}

interface EscPosBuilder {
  init(): void;
  alignLeft(): void;
  alignCenter(): void;
  bold(on: boolean): void;
  doubleHeight(on: boolean): void;
  line(text?: string): void;
  divider(char?: string): void;
  kv(label: string, value: string): void;
  feed(lines?: number): void;
  cut(): void;
  toBytes(): Uint8Array;
}

function createEscPosBuilder(cols: number): EscPosBuilder {
  const chunks: number[] = [];
  const encoder = new TextEncoder();

  const pushBytes = (...bytes: number[]) => {
    for (const b of bytes) chunks.push(b & 0xff);
  };

  const pushText = (text: string) => {
    const encoded = encoder.encode(text);
    for (let i = 0; i < encoded.length; i += 1) {
      chunks.push(encoded[i]);
    }
  };

  return {
    init() {
      pushBytes(0x1b, 0x40); // ESC @ initialize printer
    },
    alignLeft() {
      pushBytes(0x1b, 0x61, 0x00);
    },
    alignCenter() {
      pushBytes(0x1b, 0x61, 0x01);
    },
    bold(on: boolean) {
      pushBytes(0x1b, 0x45, on ? 0x01 : 0x00);
    },
    doubleHeight(on: boolean) {
      pushBytes(0x1b, 0x21, on ? 0x18 : 0x00);
    },
    line(text = '') {
      const clean = cleanThermalAscii(text);
      if (!clean) {
        pushBytes(0x0a);
        return;
      }
      for (const wrapped of wrapText(clean, cols)) {
        pushText(wrapped);
        pushBytes(0x0a);
      }
    },
    divider(char = '-') {
      pushText(char.repeat(cols));
      pushBytes(0x0a);
    },
    kv(label: string, value: string) {
      pushText(formatTwoCol(label, value, cols));
      pushBytes(0x0a);
    },
    feed(lines = 3) {
      pushBytes(0x1b, 0x64, Math.max(1, Math.min(10, lines)));
    },
    cut() {
      pushBytes(0x1d, 0x56, 0x42, 0x00); // GS V B 0 partial cut
    },
    toBytes() {
      return new Uint8Array(chunks);
    },
  };
}

function renderPackingSlipCopyEscPos(
  b: EscPosBuilder,
  voucher: Extract<ActiveVoucherPayload, { kind: 'packing_slip' }>,
  ctx: VoucherExportContext,
  variant: 'bale' | 'billing',
  cols: number
) {
  const { slip } = voucher;
  const isBale = variant === 'bale';
  const omitRates = isBale || Boolean(ctx.hidePrices);
  const linkedBales = voucher.baleMovements.filter(
    (m) =>
      m.packingSlipId === slip.id ||
      (slip.serialNumber && m.packingSlipNumber === slip.serialNumber)
  );

  b.alignCenter();
  b.doubleHeight(true);
  b.bold(true);
  b.line(ctx.companyTitle.toUpperCase());
  b.doubleHeight(false);
  b.line('BALE PACKING SLIP');
  b.line(
    isBale
      ? 'COPY 1 - BALE COPY (NO RATES)'
      : omitRates
        ? 'COPY 2 - BILLING COPY (NO RATES)'
        : 'COPY 2 - BILLING COPY'
  );
  b.bold(false);
  b.alignLeft();
  b.divider('=');

  b.kv('Serial #', slip.serialNumber);
  if (slip.partySerialNumber) b.kv('Party Seq #', slip.partySerialNumber);
  b.kv('Date', slip.date);
  if (slip.orderNumber) b.kv('Order #', slip.orderNumber);
  b.kv('Party', `${slip.partyName}${slip.partyCode ? ` (${slip.partyCode})` : ''}`);
  if (slip.transport) b.kv('Transport', slip.transport);
  if (slip.lrNumber) b.kv('LR #', slip.lrNumber);
  b.divider('-');

  b.bold(true);
  b.line(
    omitRates
      ? formatTwoCol('QUALITY', 'QTY', cols)
      : formatTwoCol('QUALITY', 'QTY / AMT', cols)
  );
  b.bold(false);
  b.divider('-');

  slip.items.forEach((item, idx) => {
    b.line(`${idx + 1}. ${item.qualityName}`);
    const qtyStr = `${item.quantity.toLocaleString('en-IN')} ${item.unit || ''}`.trim();
    if (omitRates) {
      b.kv(item.itemDescription ? `   ${item.itemDescription}` : '   Qty', qtyStr);
    } else {
      const rate = item.rate ?? 0;
      const amt = item.total > 0 ? item.total : rate > 0 ? rate * item.quantity : 0;
      b.kv(
        `   ${qtyStr}${rate > 0 ? ` x ${thermalMoney(rate, ctx.currency)}` : ''}`,
        amt > 0 ? thermalMoney(amt, ctx.currency) : qtyStr
      );
    }
  });

  b.divider('=');
  b.bold(true);
  b.kv('TOTAL QTY', slip.totalQuantity.toLocaleString('en-IN'));
  b.bold(false);

  if (linkedBales.length > 0) {
    b.divider('-');
    b.line(`Bales: ${linkedBales.map((m) => m.baleNumber).join(', ')}`);
  }
  if (slip.remarks) {
    b.divider('-');
    b.line(`Remarks: ${slip.remarks}`);
  }
  b.divider('-');
  b.alignCenter();
  b.line(`Printed ${new Date().toLocaleString('en-IN')}`);
  b.line('OrderBook Thermal Slip');
  b.alignLeft();
  b.feed(4);
  b.cut();
}

/**
 * Generates raw ESC/POS binary bytes for direct thermal printer output (80mm = 48 cols, 58mm = 32 cols).
 */
export function buildThermalEscPosBytes(
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext,
  widthMm: ThermalWidthMm = 80
): Uint8Array {
  const cols = widthMm === 58 ? 32 : 48;
  const hidePrices = Boolean(ctx.hidePrices);
  const b = createEscPosBuilder(cols);
  b.init();

  if (voucher.kind === 'packing_slip') {
    if (voucher.copyMode === 'both') {
      renderPackingSlipCopyEscPos(b, voucher, ctx, 'bale', cols);
      renderPackingSlipCopyEscPos(b, voucher, ctx, 'billing', cols);
    } else {
      renderPackingSlipCopyEscPos(b, voucher, ctx, voucher.copyMode, cols);
    }
    return b.toBytes();
  }

  const nowStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const printHeader = (docTitle: string, refLine: string) => {
    b.alignCenter();
    b.doubleHeight(true);
    b.bold(true);
    b.line(ctx.companyTitle.toUpperCase());
    b.doubleHeight(false);
    b.line(docTitle.toUpperCase());
    b.line(refLine);
    b.bold(false);
    b.alignLeft();
    b.divider('=');
  };

  const printFooter = () => {
    b.divider('-');
    b.alignCenter();
    b.line(`Printed: ${nowStr}`);
    b.line(`${ctx.companyTitle} - OrderBook`);
    b.alignLeft();
    b.feed(4);
    b.cut();
  };

  switch (voucher.kind) {
    case 'sales_order': {
      const { order, party } = voucher;
      const balanceQty = Math.max(0, order.totalOrderedQty - order.totalDispatchedQty);
      printHeader('Sales Order Voucher', `${order.globalOrderNumber} | ${order.partyOrderNumber}`);
      b.kv('Date', order.orderDate);
      if (order.dueDate) b.kv('Due Date', order.dueDate);
      b.kv('Status', order.status);
      b.kv('Party', `${order.partyName} (${order.partyCode})`);
      if (party?.city) b.kv('City', party.city);
      if (party?.phone) {
        b.kv('Phone', formatContactPhoneForRole(party.phone, ctx.role || 'client'));
      }
      if (order.poRef) b.kv('PO Ref', order.poRef);
      if (order.transport) b.kv('Transport', order.transport);
      if (order.lrNumber) b.kv('LR #', order.lrNumber);
      b.divider('-');
      b.bold(true);
      b.kv(hidePrices ? 'ITEM' : 'ITEM / QTY', hidePrices ? 'QTY' : 'AMOUNT');
      b.bold(false);
      b.divider('-');
      order.lineItems.forEach((line, idx) => {
        b.line(`${idx + 1}. ${line.itemName}${line.shade ? ` (${line.shade})` : ''}`);
        if (hidePrices) {
          b.kv(
            `   Disp ${line.dispatchedQty.toLocaleString('en-IN')} ${line.unit}`,
            `${line.orderedQty.toLocaleString('en-IN')} ${line.unit}`
          );
        } else {
          const left = `   ${line.orderedQty} ${line.unit} x ${thermalMoney(line.rate, ctx.currency)}`;
          const right = thermalMoney(line.orderedQty * line.rate, ctx.currency);
          b.kv(left, right);
        }
      });
      b.divider('=');
      b.kv('Ordered Qty', order.totalOrderedQty.toLocaleString('en-IN'));
      b.kv('Dispatched', order.totalDispatchedQty.toLocaleString('en-IN'));
      b.bold(hidePrices);
      b.kv('Balance Due', balanceQty.toLocaleString('en-IN'));
      b.bold(false);
      if (!hidePrices) {
        b.bold(true);
        b.kv('GRAND TOTAL', thermalMoney(order.totalAmount, ctx.currency));
        b.bold(false);
      }
      if (order.notes) {
        b.divider('-');
        b.line(`Notes: ${order.notes}`);
      }
      printFooter();
      break;
    }

    case 'purchase_order': {
      const { po, vendor } = voucher;
      printHeader('Purchase Order', po.poNumber);
      b.kv('PO Date', po.poDate);
      b.kv('Expected', po.expectedDeliveryDate || '-');
      b.kv('Status', po.status);
      b.kv('Godown', GODOWN_LABELS[po.godown] || po.godown);
      b.kv('Vendor', `${po.vendorName} (${po.vendorCode})`);
      if (vendor?.phone) {
        b.kv('Phone', formatContactPhoneForRole(vendor.phone, ctx.role || 'client'));
      }
      if (po.salesOrderNumber) b.kv('Linked SO', po.salesOrderNumber);
      b.divider('-');
      b.bold(true);
      b.kv(hidePrices ? 'ITEM' : 'ITEM / QTY', hidePrices ? 'QTY' : 'AMOUNT');
      b.bold(false);
      b.divider('-');
      po.items.forEach((item, idx) => {
        b.line(`${idx + 1}. ${item.quality}`);
        if (hidePrices) {
          b.kv(
            item.description ? `   ${item.description}` : '   Qty',
            `${item.quantity.toLocaleString('en-IN')} ${item.unit}`
          );
        } else {
          b.kv(
            `   ${item.quantity} ${item.unit} x ${thermalMoney(item.rate, ctx.currency)}`,
            thermalMoney(item.amount, ctx.currency)
          );
        }
      });
      b.divider('=');
      b.bold(hidePrices);
      b.kv('Total Qty', po.totalQuantity.toLocaleString('en-IN'));
      b.bold(false);
      if (!hidePrices) {
        b.bold(true);
        b.kv('PO TOTAL', thermalMoney(po.totalAmount, ctx.currency));
        b.bold(false);
      }
      if (po.paymentTerms) b.kv('Terms', po.paymentTerms);
      printFooter();
      break;
    }

    case 'purchase_chalan': {
      const { entry, vendor } = voucher;
      printHeader('Purchase Inward Chalan', `${entry.entryNumber} | ${entry.chalanNumber}`);
      b.kv('Date', entry.purchaseDate);
      b.kv('Status', entry.status);
      b.kv('Godown', GODOWN_LABELS[entry.godown] || entry.godown);
      b.kv('Vendor', `${entry.vendorName} (${entry.vendorCode})`);
      if (entry.invoiceNumber) b.kv('Invoice #', entry.invoiceNumber);
      if (entry.purchaseOrderNumber) b.kv('PO #', entry.purchaseOrderNumber);
      if (vendor?.gstin) b.kv('GSTIN', vendor.gstin);
      b.divider('-');
      b.bold(true);
      b.kv(hidePrices ? 'ITEM' : 'ITEM / QTY', hidePrices ? 'QTY' : 'AMOUNT');
      b.bold(false);
      b.divider('-');
      entry.items.forEach((item, idx) => {
        b.line(`${idx + 1}. ${item.quality}`);
        if (hidePrices) {
          b.kv(
            item.description ? `   ${item.description}` : '   Qty',
            `${item.quantity.toLocaleString('en-IN')} ${item.unit}`
          );
        } else {
          b.kv(
            `   ${item.quantity} ${item.unit} x ${thermalMoney(item.rate, ctx.currency)}`,
            thermalMoney(item.amount, ctx.currency)
          );
        }
      });
      b.divider('=');
      b.bold(hidePrices);
      b.kv('Total Qty', entry.totalQuantity.toLocaleString('en-IN'));
      b.bold(false);
      if (!hidePrices) {
        b.bold(true);
        b.kv('GRAND TOTAL', thermalMoney(entry.totalAmount, ctx.currency));
        b.bold(false);
      }
      printFooter();
      break;
    }

    case 'pricelist': {
      const { pricelist } = voucher;
      printHeader(hidePrices ? 'Quality Catalog' : 'Quality Rate Card', pricelist.pricelistNumber);
      b.kv('Name', pricelist.name);
      b.kv('Created', pricelist.createdDate);
      b.kv('Valid Until', pricelist.validUntil);
      b.kv('Terms', pricelist.paymentTerms);
      b.divider('-');
      b.bold(true);
      b.kv('QUALITY', hidePrices ? 'UNIT' : 'RATE / UNIT');
      b.bold(false);
      b.divider('-');
      pricelist.items.forEach((row, idx) => {
        b.kv(
          `${idx + 1}. ${row.quality}`,
          hidePrices ? row.unit : `${thermalMoney(row.rate, ctx.currency)}/${row.unit}`
        );
      });
      printFooter();
      break;
    }

    case 'balance_statement': {
      const { report, selectedParty, includeSettled } = voucher.payload;
      printHeader(
        'Balance Due Statement',
        selectedParty ? `${getPartyDisplayName(selectedParty)} (${selectedParty.code})` : 'All Parties'
      );
      b.kv('Open Orders', String(report.totals.openOrderCount));
      b.kv('Scope', includeSettled ? 'All Confirmed' : 'Pending Only');
      b.divider('-');
      b.kv('Ordered Qty', report.totals.totalOrderedQty.toLocaleString('en-IN'));
      b.kv('Delivered Qty', report.totals.totalDeliveredQty.toLocaleString('en-IN'));
      b.bold(true);
      b.kv('NET BALANCE DUE', report.totals.balanceDueQty.toLocaleString('en-IN'));
      if (!hidePrices) {
        b.kv('PENDING VALUE', thermalMoney(report.totals.pendingValue, ctx.currency));
      }
      b.bold(false);
      if (report.lineRows.length > 0) {
        b.divider('-');
        report.lineRows.slice(0, 40).forEach((row) => {
          b.line(`${row.globalOrderNumber} - ${row.partyName}`);
          b.kv(`  ${row.qualityName}`, `Bal ${row.balanceDueQty.toLocaleString('en-IN')} ${row.unit}`);
        });
      }
      printFooter();
      break;
    }

    case 'daybook': {
      const { dateLabel, movements, transportFilter, supervisorFilter } = voucher.payload;
      printHeader('Bale Movement Daybook', dateLabel);
      b.kv('Total Bales', String(movements.length));
      if (transportFilter && transportFilter !== 'ALL') b.kv('Transport', transportFilter);
      if (supervisorFilter && supervisorFilter !== 'ALL') b.kv('Supervisor', supervisorFilter);
      b.divider('-');
      movements.slice(0, 60).forEach((m, idx) => {
        b.kv(`${idx + 1}. ${m.baleNumber}`, normalizeBaleMovementStatus(m.status));
        b.line(`   ${m.partyName || m.transport || '-'} | ${m.quality}`);
      });
      printFooter();
      break;
    }

    case 'audit_pack': {
      const { entries, scopeSummary, generatedByName } = voucher.payload;
      printHeader('Audit Trail Extract', `${entries.length} Events`);
      b.kv('Prepared By', generatedByName);
      b.line(`Scope: ${scopeSummary}`);
      b.divider('-');
      entries.slice(0, 40).forEach((e) => {
        b.kv(e.auditNumber || e.module, getAuditActionLabel(e.action));
        b.line(`  ${e.summary}`);
      });
      printFooter();
      break;
    }

    case 'waiting_list': {
      const { waitingGroups, categoryLabel, strategy = 'auto_fifo' } = voucher;
      const strat = getDispatchStrategyMeta(strategy);
      const totalPending = waitingGroups.reduce((s, g) => s + g.totalPendingQty, 0);
      printHeader('Itemwise Waiting List', `${categoryLabel} | ${strat.shortLabel}`);
      b.kv('Waiting Items', String(waitingGroups.length));
      b.bold(true);
      b.kv('TOTAL PENDING', totalPending.toLocaleString('en-IN'));
      b.bold(false);
      b.divider('-');
      waitingGroups.slice(0, 45).forEach((g, idx) => {
        b.kv(
          `${idx + 1}. ${g.itemName}`,
          `${g.totalPendingQty.toLocaleString('en-IN')} ${g.unit}`
        );
      });
      printFooter();
      break;
    }
  }

  return b.toBytes();
}

/**
 * Connects directly to a USB / Serial ESC/POS thermal receipt printer using the Web Serial API
 * and streams raw ESC/POS bytes with auto paper cut.
 */
export async function printDirectViaWebSerial(
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext,
  widthMm: ThermalWidthMm = 80,
  baudRate = 9600
): Promise<void> {
  if (!isWebSerialSupported()) {
    throw new Error(
      'Direct USB/Serial thermal printing requires Chrome or Edge on desktop. Use "Print Thermal Roll (Browser)" instead.'
    );
  }

  type SerialPortLike = {
    open: (opts: { baudRate: number }) => Promise<void>;
    close: () => Promise<void>;
    writable: WritableStream<Uint8Array> | null;
  };
  const serial = (
    navigator as unknown as { serial: { requestPort: () => Promise<SerialPortLike> } }
  ).serial;

  const port = await serial.requestPort();
  await port.open({ baudRate });

  const writer = port.writable?.getWriter();
  if (!writer) {
    await port.close().catch(() => undefined);
    throw new Error('Selected thermal printer port is not writable.');
  }

  try {
    const bytes = buildThermalEscPosBytes(voucher, ctx, widthMm);
    const chunkSize = 512;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      await writer.write(bytes.subarray(offset, offset + chunkSize));
    }
  } finally {
    writer.releaseLock();
    await port.close().catch(() => undefined);
  }
}

/**
 * Downloads raw ESC/POS commands (.bin) for external thermal print spoolers / bridge tools.
 */
export function downloadThermalEscPosFile(
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext,
  filenameBase: string,
  widthMm: ThermalWidthMm = 80
): string {
  const bytes = buildThermalEscPosBytes(voucher, ctx, widthMm);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/octet-stream',
  });
  const filename = `${filenameBase}${ctx.hidePrices ? '-qty-only' : ''}-thermal-${widthMm}mm.bin`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}
