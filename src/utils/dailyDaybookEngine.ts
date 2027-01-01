import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  BaleMovement,
  CurrencyCode,
  formatIstTimestamp,
  formatMoney,
  getLocalIsoDate,
  normalizeBaleMovementStatus,
  PackingSlip,
  PurchaseEntry,
  PurchaseOrder,
  SalesOrder,
} from '../types';
import type { ReportDatasetBundle } from './reportEngine';

export type DaybookVoucherType =
  | 'sales_order'
  | 'packing_slip'
  | 'bale_movement'
  | 'purchase_order'
  | 'purchase_entry';

export type DaybookFlowDirection = 'outward' | 'inward' | 'movement';
export type DaybookGroupBy = 'none' | 'voucherType' | 'counterparty' | 'dateIso';
export type DaybookDateMode = 'single' | 'range';

export interface DailyDaybookTypeMeta {
  type: DaybookVoucherType;
  label: string;
  shortLabel: string;
  code: string;
  flow: DaybookFlowDirection;
  inkClass: string;
  pdfRgb: [number, number, number];
}

export const DAYBOOK_VOUCHER_TYPES: readonly DailyDaybookTypeMeta[] = [
  {
    type: 'sales_order',
    label: 'Sales Order',
    shortLabel: 'Sales Orders',
    code: 'SO',
    flow: 'outward',
    inkClass: 'text-[#047857]',
    pdfRgb: [4, 120, 87],
  },
  {
    type: 'packing_slip',
    label: 'Packing Slip',
    shortLabel: 'Packing Slips',
    code: 'PS',
    flow: 'outward',
    inkClass: 'text-[#1B2A5E]',
    pdfRgb: [27, 42, 94],
  },
  {
    type: 'bale_movement',
    label: 'Bale Movement',
    shortLabel: 'Bale Movements',
    code: 'BALE',
    flow: 'movement',
    inkClass: 'text-[#7C3AED]',
    pdfRgb: [124, 58, 237],
  },
  {
    type: 'purchase_order',
    label: 'Purchase Order',
    shortLabel: 'Purchase Orders',
    code: 'PO',
    flow: 'inward',
    inkClass: 'text-[#B45309]',
    pdfRgb: [180, 83, 9],
  },
  {
    type: 'purchase_entry',
    label: 'Purchase Entry',
    shortLabel: 'Purchase Entries',
    code: 'PUR',
    flow: 'inward',
    inkClass: 'text-[#C8102E]',
    pdfRgb: [200, 16, 46],
  },
] as const;

export const DAYBOOK_TYPE_MAP: Record<DaybookVoucherType, DailyDaybookTypeMeta> = {
  sales_order: DAYBOOK_VOUCHER_TYPES[0],
  packing_slip: DAYBOOK_VOUCHER_TYPES[1],
  bale_movement: DAYBOOK_VOUCHER_TYPES[2],
  purchase_order: DAYBOOK_VOUCHER_TYPES[3],
  purchase_entry: DAYBOOK_VOUCHER_TYPES[4],
};

export interface DailyDaybookEntry {
  id: string;
  sourceId: string;
  voucherType: DaybookVoucherType;
  voucherTypeLabel: string;
  voucherCode: string;
  flow: DaybookFlowDirection;
  dateIso: string; // YYYY-MM-DD
  timeLabel: string; // HH:MM (24h local/IST) or ''
  sortKey: number; // ms timestamp for deterministic intra-day sorting
  voucherNumber: string;
  secondaryRef: string;
  counterpartyName: string;
  counterpartyRole: 'Party' | 'Vendor';
  particulars: string;
  quantityValue: number;
  quantityUnit: string;
  baleCount: number;
  amountValue: number | null; // null for pure physical movements with no amount
  status: string;
  actorName: string;
  searchBlob: string;
  sourceOrder?: SalesOrder;
  sourcePackingSlip?: PackingSlip;
  sourceBaleMovement?: BaleMovement;
  sourcePurchaseOrder?: PurchaseOrder;
  sourcePurchaseEntry?: PurchaseEntry;
}

export interface DailyDaybookSummary {
  totalVouchers: number;
  salesOrderValue: number;
  packingSlipValue: number;
  purchaseValue: number;
  totalFinancialValue: number;
  totalQuantity: number;
  totalBales: number;
  uniqueCounterparties: number;
  countByType: Record<DaybookVoucherType, number>;
  valueByType: Record<DaybookVoucherType, number>;
}

export interface DailyDaybookGroupBucket {
  key: string;
  label: string;
  entries: DailyDaybookEntry[];
  totalAmount: number;
  totalQuantity: number;
  totalBales: number;
}

/**
 * Pure calendar date arithmetic on YYYY-MM-DD strings without UTC off-by-one drift.
 */
export function shiftIsoDate(iso: string, deltaDays: number): string {
  const clean = (iso || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  base.setDate(base.getDate() + deltaDays);
  return getLocalIsoDate(base);
}

export function formatDaybookDateHuman(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!match) return iso || 'All Dates';
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function normalizeIsoDate(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalIsoDate(parsed);
  }
  return '';
}

function extractTimestampMs(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'object') {
    const obj = raw as { seconds?: number; _seconds?: number; toMillis?: () => number };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    const secs = obj.seconds ?? obj._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) {
      return secs * 1000;
    }
  }
  return null;
}

function formatTime24h(ms: number | null): string {
  if (ms == null) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseMovementTimeToMinutes(rawTime: string): number | null {
  const clean = (rawTime || '').trim();
  if (!clean) return null;
  const m = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i.exec(clean);
  if (!m) return null;
  let hours = Number(m[1]);
  const mins = Number(m[2]);
  const meridiem = m[3]?.toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
  return hours * 60 + mins;
}

function computeSortKey(dateIso: string, fallbackMs: number | null, explicitTime?: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const baseMs = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
    : 0;

  if (explicitTime) {
    const mins = parseMovementTimeToMinutes(explicitTime);
    if (mins != null) return baseMs + mins * 60_000;
  }

  if (fallbackMs != null) {
    // Keep same-day chronological order by taking time-of-day from createdAt when dates match
    const d = new Date(fallbackMs);
    if (!Number.isNaN(d.getTime())) {
      const sameDayOffset =
        (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) * 1000;
      return baseMs + sameDayOffset;
    }
  }

  return baseMs;
}

function summarizeLines(names: string[], extraParts: string[] = []): string {
  const cleanNames = names.map((n) => n.trim()).filter(Boolean);
  const uniqueNames = Array.from(new Set(cleanNames));
  let head = '';
  if (uniqueNames.length === 1) {
    head = uniqueNames[0];
  } else if (uniqueNames.length > 1) {
    head = `${uniqueNames[0]} +${uniqueNames.length - 1} more`;
  }
  const extras = extraParts.map((p) => p.trim()).filter(Boolean);
  return [head, ...extras].filter(Boolean).join(' · ') || '—';
}

export function buildDailyDaybookEntries(
  bundle: Pick<
    ReportDatasetBundle,
    'orders' | 'packingSlips' | 'baleMovements' | 'purchaseOrders' | 'purchases'
  >
): DailyDaybookEntry[] {
  const entries: DailyDaybookEntry[] = [];

  // 1. Sales Orders
  for (const order of bundle.orders || []) {
    const dateIso =
      normalizeIsoDate(order.orderDate) ||
      normalizeIsoDate(
        extractTimestampMs(order.createdAt)
          ? new Date(extractTimestampMs(order.createdAt)!).toISOString()
          : ''
      );
    if (!dateIso) continue;
    const createdMs = extractTimestampMs(order.createdAt);
    const timeLabel = formatTime24h(createdMs);
    const unit = order.lineItems?.[0]?.unit || 'Mtr';
    const qty = Number(order.totalOrderedQty) || 0;
    const amount = Number(order.totalAmount) || 0;
    const secondaryParts = [
      order.partyOrderNumber ? order.partyOrderNumber : '',
      order.poRef ? `PO: ${order.poRef}` : '',
    ].filter(Boolean);
    const particulars = summarizeLines(
      (order.lineItems || []).map((li) => li.itemName || ''),
      [order.transport ? order.transport : '', order.priority && order.priority !== 'Normal' ? order.priority : '']
    );
    const voucherNumber = order.globalOrderNumber || order.id;
    const counterpartyName = order.partyName || 'Unnamed Party';
    const secondaryRef = secondaryParts.join(' · ');

    entries.push({
      id: `sales_order:${order.id}`,
      sourceId: order.id,
      voucherType: 'sales_order',
      voucherTypeLabel: 'Sales Order',
      voucherCode: 'SO',
      flow: 'outward',
      dateIso,
      timeLabel,
      sortKey: computeSortKey(dateIso, createdMs),
      voucherNumber,
      secondaryRef,
      counterpartyName,
      counterpartyRole: 'Party',
      particulars,
      quantityValue: qty,
      quantityUnit: unit,
      baleCount: Number(order.baleCount) || 0,
      amountValue: amount,
      status: order.status || 'Confirmed',
      actorName: order.placedByName || order.agentName || '',
      searchBlob: [
        'sales order',
        voucherNumber,
        secondaryRef,
        counterpartyName,
        order.partyCode,
        order.agentName,
        particulars,
        order.transport,
        order.lrNumber,
        order.invoiceNumber,
        order.status,
        order.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      sourceOrder: order,
    });
  }

  // 2. Packing Slips
  for (const slip of bundle.packingSlips || []) {
    const dateIso =
      normalizeIsoDate(slip.date) ||
      normalizeIsoDate(
        extractTimestampMs(slip.createdAt)
          ? new Date(extractTimestampMs(slip.createdAt)!).toISOString()
          : ''
      );
    if (!dateIso) continue;
    const createdMs = extractTimestampMs(slip.createdAt);
    const timeLabel = formatTime24h(createdMs);
    const unit = slip.items?.[0]?.unit || 'Mtr';
    const qty = Number(slip.totalQuantity) || 0;
    const amount = Number(slip.grandTotal) || 0;
    const bales = Number(slip.baleCount) || 0;
    const secondaryParts = [
      slip.orderNumber ? `SO: ${slip.orderNumber}` : '',
      slip.lrNumber ? `LR: ${slip.lrNumber}` : '',
      slip.partySerialNumber ? slip.partySerialNumber : '',
    ].filter(Boolean);
    const particulars = summarizeLines(
      (slip.items || []).map((it) => it.qualityName || ''),
      [
        bales > 0 ? `${bales} ${bales === 1 ? 'Bale' : 'Bales'}` : '',
        slip.transport || '',
      ]
    );
    const voucherNumber = slip.serialNumber || slip.id;
    const counterpartyName = slip.partyName || 'Unnamed Party';
    const secondaryRef = secondaryParts.join(' · ');
    const status = slip.lrNumber?.trim() ? 'LR Linked' : 'Packed';

    entries.push({
      id: `packing_slip:${slip.id}`,
      sourceId: slip.id,
      voucherType: 'packing_slip',
      voucherTypeLabel: 'Packing Slip',
      voucherCode: 'PS',
      flow: 'outward',
      dateIso,
      timeLabel,
      sortKey: computeSortKey(dateIso, createdMs),
      voucherNumber,
      secondaryRef,
      counterpartyName,
      counterpartyRole: 'Party',
      particulars,
      quantityValue: qty,
      quantityUnit: unit,
      baleCount: bales,
      amountValue: amount,
      status,
      actorName: slip.packingSupervisor || slip.billingManager || '',
      searchBlob: [
        'packing slip',
        voucherNumber,
        secondaryRef,
        counterpartyName,
        slip.partyCode,
        slip.orderNumber,
        particulars,
        slip.transport,
        slip.bookingStation,
        slip.lrNumber,
        slip.packingSupervisor,
        slip.billingManager,
        slip.remarks,
        status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      sourcePackingSlip: slip,
    });
  }

  // 3. Bale Movements
  for (const bale of bundle.baleMovements || []) {
    const dateIso =
      normalizeIsoDate(bale.movementDate) ||
      normalizeIsoDate(
        extractTimestampMs(bale.createdAt)
          ? new Date(extractTimestampMs(bale.createdAt)!).toISOString()
          : ''
      );
    if (!dateIso) continue;
    const createdMs = extractTimestampMs(bale.createdAt);
    const timeLabel = (bale.movementTime || '').trim() || formatTime24h(createdMs);
    const status = normalizeBaleMovementStatus(bale.status);
    const secondaryParts = [
      bale.packingSlipNumber ? `PS: ${bale.packingSlipNumber}` : '',
      bale.orderNumber ? `SO: ${bale.orderNumber}` : '',
      bale.lrNumber ? `LR: ${bale.lrNumber}` : '',
      bale.invoiceNumber ? `Inv: ${bale.invoiceNumber}` : '',
    ].filter(Boolean);
    const particulars = summarizeLines(
      [bale.quality || ''],
      [bale.transport || '', bale.carrier ? `Carrier: ${bale.carrier}` : '']
    );
    const voucherNumber = bale.baleNumber || bale.id;
    const counterpartyName = bale.partyName || bale.transport || 'Godown Movement';
    const secondaryRef = secondaryParts.join(' · ');

    entries.push({
      id: `bale_movement:${bale.id}`,
      sourceId: bale.id,
      voucherType: 'bale_movement',
      voucherTypeLabel: 'Bale Movement',
      voucherCode: 'BALE',
      flow: 'movement',
      dateIso,
      timeLabel,
      sortKey: computeSortKey(dateIso, createdMs, bale.movementTime),
      voucherNumber,
      secondaryRef,
      counterpartyName,
      counterpartyRole: 'Party',
      particulars,
      quantityValue: 1,
      quantityUnit: 'Bale',
      baleCount: 1,
      amountValue: null,
      status,
      actorName: bale.supervisor || bale.carrier || '',
      searchBlob: [
        'bale movement',
        voucherNumber,
        secondaryRef,
        counterpartyName,
        bale.quality,
        bale.transport,
        bale.carrier,
        bale.supervisor,
        bale.lrNumber,
        bale.invoiceNumber,
        bale.packingSlipNumber,
        bale.orderNumber,
        status,
        bale.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      sourceBaleMovement: bale,
    });
  }

  // 4. Purchase Orders
  for (const po of bundle.purchaseOrders || []) {
    const dateIso =
      normalizeIsoDate(po.poDate) ||
      normalizeIsoDate(
        extractTimestampMs(po.createdAt)
          ? new Date(extractTimestampMs(po.createdAt)!).toISOString()
          : ''
      );
    if (!dateIso) continue;
    const createdMs = extractTimestampMs(po.createdAt);
    const timeLabel = formatTime24h(createdMs);
    const unit = po.items?.[0]?.unit || 'Mtr';
    const qty = Number(po.totalQuantity) || 0;
    const amount = Number(po.totalAmount) || 0;
    const secondaryParts = [
      po.salesOrderNumber ? `SO: ${po.salesOrderNumber}` : '',
      po.godown ? `Godown: ${po.godown}` : '',
    ].filter(Boolean);
    const particulars = summarizeLines(
      (po.items || []).map((it) => it.quality || ''),
      [po.expectedDeliveryDate ? `ETA: ${po.expectedDeliveryDate}` : '']
    );
    const voucherNumber = po.poNumber || po.id;
    const counterpartyName = po.vendorName || 'Unnamed Vendor';
    const secondaryRef = secondaryParts.join(' · ');

    entries.push({
      id: `purchase_order:${po.id}`,
      sourceId: po.id,
      voucherType: 'purchase_order',
      voucherTypeLabel: 'Purchase Order',
      voucherCode: 'PO',
      flow: 'inward',
      dateIso,
      timeLabel,
      sortKey: computeSortKey(dateIso, createdMs),
      voucherNumber,
      secondaryRef,
      counterpartyName,
      counterpartyRole: 'Vendor',
      particulars,
      quantityValue: qty,
      quantityUnit: unit,
      baleCount: 0,
      amountValue: amount,
      status: po.status || 'Issued',
      actorName: po.godown || '',
      searchBlob: [
        'purchase order',
        voucherNumber,
        secondaryRef,
        counterpartyName,
        po.vendorCode,
        po.salesOrderNumber,
        po.salesOrderPartyName,
        particulars,
        po.godown,
        po.status,
        po.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      sourcePurchaseOrder: po,
    });
  }

  // 5. Purchase Entries / Chalans
  for (const entry of bundle.purchases || []) {
    const dateIso =
      normalizeIsoDate(entry.purchaseDate) ||
      normalizeIsoDate(
        extractTimestampMs(entry.createdAt)
          ? new Date(extractTimestampMs(entry.createdAt)!).toISOString()
          : ''
      );
    if (!dateIso) continue;
    const createdMs = extractTimestampMs(entry.createdAt);
    const timeLabel = formatTime24h(createdMs);
    const unit = entry.items?.[0]?.unit || 'Mtr';
    const qty = Number(entry.totalQuantity) || 0;
    const amount = Number(entry.totalAmount) || 0;
    const secondaryParts = [
      entry.chalanNumber ? `Chalan: ${entry.chalanNumber}` : '',
      entry.invoiceNumber ? `Inv: ${entry.invoiceNumber}` : '',
      entry.purchaseOrderNumber ? `PO: ${entry.purchaseOrderNumber}` : '',
    ].filter(Boolean);
    const particulars = summarizeLines(
      (entry.items || []).map((it) => it.quality || ''),
      [entry.godown ? `Godown: ${entry.godown}` : '']
    );
    const voucherNumber = entry.entryNumber || entry.chalanNumber || entry.id;
    const counterpartyName = entry.vendorName || 'Unnamed Vendor';
    const secondaryRef = secondaryParts.join(' · ');

    entries.push({
      id: `purchase_entry:${entry.id}`,
      sourceId: entry.id,
      voucherType: 'purchase_entry',
      voucherTypeLabel: 'Purchase Entry',
      voucherCode: 'PUR',
      flow: 'inward',
      dateIso,
      timeLabel,
      sortKey: computeSortKey(dateIso, createdMs),
      voucherNumber,
      secondaryRef,
      counterpartyName,
      counterpartyRole: 'Vendor',
      particulars,
      quantityValue: qty,
      quantityUnit: unit,
      baleCount: 0,
      amountValue: amount,
      status: entry.status || 'Received',
      actorName: entry.goodsReceivedBy || entry.finalisedBy || '',
      searchBlob: [
        'purchase entry chalan',
        voucherNumber,
        secondaryRef,
        counterpartyName,
        entry.vendorCode,
        entry.chalanNumber,
        entry.invoiceNumber,
        entry.purchaseOrderNumber,
        particulars,
        entry.godown,
        entry.goodsReceivedBy,
        entry.status,
        entry.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
      sourcePurchaseEntry: entry,
    });
  }

  return entries;
}

export function findLatestDaybookDate(allEntries: DailyDaybookEntry[]): string | null {
  let latest = '';
  for (const e of allEntries) {
    if (e.dateIso && e.dateIso > latest) {
      latest = e.dateIso;
    }
  }
  return latest || null;
}

export function filterDaybookByDate(
  entries: DailyDaybookEntry[],
  dateMode: DaybookDateMode,
  selectedDate: string,
  fromDate: string,
  toDate: string
): DailyDaybookEntry[] {
  return entries.filter((entry) => {
    if (dateMode === 'single') {
      if (!selectedDate) return true;
      return entry.dateIso === selectedDate;
    }
    if (fromDate && entry.dateIso < fromDate) return false;
    if (toDate && entry.dateIso > toDate) return false;
    return true;
  });
}

export function computeDailyDaybookSummary(
  entries: DailyDaybookEntry[]
): DailyDaybookSummary {
  const countByType: Record<DaybookVoucherType, number> = {
    sales_order: 0,
    packing_slip: 0,
    bale_movement: 0,
    purchase_order: 0,
    purchase_entry: 0,
  };
  const valueByType: Record<DaybookVoucherType, number> = {
    sales_order: 0,
    packing_slip: 0,
    bale_movement: 0,
    purchase_order: 0,
    purchase_entry: 0,
  };

  let salesOrderValue = 0;
  let packingSlipValue = 0;
  let purchaseValue = 0;
  let totalFinancialValue = 0;
  let totalQuantity = 0;
  let totalBales = 0;
  const counterparties = new Set<string>();

  for (const e of entries) {
    countByType[e.voucherType] += 1;
    const amt = e.amountValue ?? 0;
    valueByType[e.voucherType] += amt;
    totalFinancialValue += amt;
    if (e.voucherType === 'sales_order') salesOrderValue += amt;
    if (e.voucherType === 'packing_slip') packingSlipValue += amt;
    if (e.voucherType === 'purchase_order' || e.voucherType === 'purchase_entry') {
      purchaseValue += amt;
    }
    if (e.voucherType !== 'bale_movement') {
      totalQuantity += e.quantityValue;
    }
    totalBales += e.baleCount;
    if (e.counterpartyName.trim()) {
      counterparties.add(`${e.counterpartyRole}:${e.counterpartyName.trim().toLowerCase()}`);
    }
  }

  return {
    totalVouchers: entries.length,
    salesOrderValue,
    packingSlipValue,
    purchaseValue,
    totalFinancialValue,
    totalQuantity,
    totalBales,
    uniqueCounterparties: counterparties.size,
    countByType,
    valueByType,
  };
}

export function groupDaybookEntries(
  entries: DailyDaybookEntry[],
  groupBy: DaybookGroupBy
): DailyDaybookGroupBucket[] {
  if (groupBy === 'none') return [];
  const map = new Map<string, DailyDaybookGroupBucket>();
  for (const entry of entries) {
    let key = '';
    let label = '';
    if (groupBy === 'voucherType') {
      key = entry.voucherType;
      label = DAYBOOK_TYPE_MAP[entry.voucherType].shortLabel;
    } else if (groupBy === 'counterparty') {
      key = `${entry.counterpartyRole}:${entry.counterpartyName.toLowerCase()}`;
      label = `${entry.counterpartyName} (${entry.counterpartyRole})`;
    } else {
      key = entry.dateIso;
      label = formatDaybookDateHuman(entry.dateIso);
    }

    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        key,
        label,
        entries: [],
        totalAmount: 0,
        totalQuantity: 0,
        totalBales: 0,
      };
      map.set(key, bucket);
    }
    bucket.entries.push(entry);
    bucket.totalAmount += entry.amountValue ?? 0;
    if (entry.voucherType !== 'bale_movement') {
      bucket.totalQuantity += entry.quantityValue;
    }
    bucket.totalBales += entry.baleCount;
  }

  const buckets = Array.from(map.values());
  if (groupBy === 'dateIso') {
    buckets.sort((a, b) => b.key.localeCompare(a.key));
  } else if (groupBy === 'voucherType') {
    const order: Record<string, number> = {
      sales_order: 0,
      packing_slip: 1,
      bale_movement: 2,
      purchase_order: 3,
      purchase_entry: 4,
    };
    buckets.sort((a, b) => (order[a.key] ?? 99) - (order[b.key] ?? 99));
  } else {
    buckets.sort((a, b) => b.entries.length - a.entries.length || a.label.localeCompare(b.label));
  }
  return buckets;
}

// ============================================================================
// EXPORTS: CSV, EXCEL (.xlsx), AND LANDSCAPE A4 PDF
// ============================================================================

function neutralizeCell(val: string | number): string | number {
  if (typeof val === 'number') return val;
  const trimmed = val.trimStart();
  if (/^[=+\-@\t\r]/.test(trimmed)) return `'${val}`;
  return val;
}

function escapeCsvCell(val: string | number): string {
  const safe = String(neutralizeCell(val));
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

function makeDaybookFileSlug(periodLabel: string, hidePrices?: boolean): string {
  const cleanPeriod = periodLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const suffix = hidePrices ? '_qty_only' : '';
  return `daily_daybook_${cleanPeriod || getLocalIsoDate()}${suffix}`;
}

export interface DailyDaybookExportPayload {
  entries: DailyDaybookEntry[];
  summary: DailyDaybookSummary;
  periodLabel: string;
  filterSummary: string;
  companyName: string;
  currency: CurrencyCode;
  generatedBy: string;
  hidePrices?: boolean;
}

export function exportDailyDaybookCsv(payload: DailyDaybookExportPayload): void {
  const { entries, summary, periodLabel, hidePrices = false } = payload;
  const headers = hidePrices
    ? [
        'SR',
        'Date',
        'Time',
        'Voucher Type',
        'Voucher No.',
        'Ref / Linked Doc',
        'Party / Vendor',
        'Role',
        'Particulars',
        'Quantity',
        'Unit',
        'Bales',
        'Status',
        'Handled By',
      ]
    : [
        'SR',
        'Date',
        'Time',
        'Voucher Type',
        'Voucher No.',
        'Ref / Linked Doc',
        'Party / Vendor',
        'Role',
        'Particulars',
        'Quantity',
        'Unit',
        'Bales',
        'Amount',
        'Status',
        'Handled By',
      ];

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  entries.forEach((e, idx) => {
    const row = hidePrices
      ? [
          idx + 1,
          e.dateIso,
          e.timeLabel || '',
          e.voucherTypeLabel,
          e.voucherNumber,
          e.secondaryRef || '',
          e.counterpartyName,
          e.counterpartyRole,
          e.particulars,
          e.quantityValue,
          e.quantityUnit,
          e.baleCount,
          e.status,
          e.actorName || '',
        ]
      : [
          idx + 1,
          e.dateIso,
          e.timeLabel || '',
          e.voucherTypeLabel,
          e.voucherNumber,
          e.secondaryRef || '',
          e.counterpartyName,
          e.counterpartyRole,
          e.particulars,
          e.quantityValue,
          e.quantityUnit,
          e.baleCount,
          e.amountValue ?? '',
          e.status,
          e.actorName || '',
        ];
    lines.push(row.map(escapeCsvCell).join(','));
  });

  const totalRow = hidePrices
    ? [
        `TOTAL (${entries.length} vouchers)`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        summary.totalQuantity,
        '',
        summary.totalBales,
        '',
        '',
      ]
    : [
        `TOTAL (${entries.length} vouchers)`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        summary.totalQuantity,
        '',
        summary.totalBales,
        summary.totalFinancialValue,
        '',
        '',
      ];
  lines.push(totalRow.map(escapeCsvCell).join(','));

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${makeDaybookFileSlug(periodLabel, hidePrices)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportDailyDaybookExcel(payload: DailyDaybookExportPayload): void {
  const {
    entries,
    summary,
    periodLabel,
    filterSummary,
    companyName,
    currency,
    generatedBy,
    hidePrices = false,
  } = payload;
  const wb = XLSX.utils.book_new();
  const generatedIst = formatIstTimestamp(new Date());

  // Sheet 1: Daybook Summary
  const summarySheet: Array<Array<string | number>> = [
    [neutralizeCell(companyName || 'OrderBook ERP')],
    [hidePrices ? 'Daily Voucher Daybook (Quantity-Only · Prices Hidden)' : 'Daily Voucher Daybook'],
    ['Period', neutralizeCell(periodLabel)],
    ['Filters', neutralizeCell(filterSummary || 'All Core Vouchers')],
    ['Generated (IST)', generatedIst],
    ['Generated By', neutralizeCell(generatedBy || 'Staff')],
    ...(hidePrices ? [['Pricing Mode', 'Quantity-Only (Prices, Rates & Values Hidden)']] : []),
    [],
    ['Summary Metric', 'Value'],
    ['Total Voucher Movements', summary.totalVouchers],
    ...(hidePrices
      ? [
          ['Sales Orders Logged', summary.countByType.sales_order],
          ['Packing Slips Logged', summary.countByType.packing_slip],
          [
            'Purchase Docs (PO + Entries)',
            summary.countByType.purchase_order + summary.countByType.purchase_entry,
          ],
          ['Total Quantity Logged', summary.totalQuantity],
        ]
      : [
          ['Sales Order Value', formatMoney(summary.salesOrderValue, currency)],
          ['Packing Slip Value', formatMoney(summary.packingSlipValue, currency)],
          ['Purchase Value (PO + Entries)', formatMoney(summary.purchaseValue, currency)],
        ]),
    ['Total Bales Logged', summary.totalBales],
    ['Active Parties & Vendors', summary.uniqueCounterparties],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheet);
  wsSummary['!cols'] = [{ wch: 30 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Daybook Summary');

  // Sheet 2: Chronological Voucher Register
  const registerHeader = hidePrices
    ? [
        'SR',
        'Date',
        'Time',
        'Voucher Type',
        'Voucher No.',
        'Linked Ref',
        'Party / Vendor',
        'Role',
        'Particulars',
        'Qty',
        'Unit',
        'Bales',
        'Status',
        'Handled By',
      ]
    : [
        'SR',
        'Date',
        'Time',
        'Voucher Type',
        'Voucher No.',
        'Linked Ref',
        'Party / Vendor',
        'Role',
        'Particulars',
        'Qty',
        'Unit',
        'Bales',
        'Amount',
        'Status',
        'Handled By',
      ];

  const registerRows: Array<Array<string | number>> = [
    registerHeader,
    ...entries.map((e, idx) =>
      hidePrices
        ? [
            idx + 1,
            e.dateIso,
            e.timeLabel || '',
            e.voucherTypeLabel,
            neutralizeCell(e.voucherNumber),
            neutralizeCell(e.secondaryRef || '—'),
            neutralizeCell(e.counterpartyName),
            e.counterpartyRole,
            neutralizeCell(e.particulars),
            e.quantityValue,
            e.quantityUnit,
            e.baleCount,
            neutralizeCell(e.status),
            neutralizeCell(e.actorName || '—'),
          ]
        : [
            idx + 1,
            e.dateIso,
            e.timeLabel || '',
            e.voucherTypeLabel,
            neutralizeCell(e.voucherNumber),
            neutralizeCell(e.secondaryRef || '—'),
            neutralizeCell(e.counterpartyName),
            e.counterpartyRole,
            neutralizeCell(e.particulars),
            e.quantityValue,
            e.quantityUnit,
            e.baleCount,
            e.amountValue ?? '',
            neutralizeCell(e.status),
            neutralizeCell(e.actorName || '—'),
          ]
    ),
    hidePrices
      ? [
          `GRAND TOTAL (${entries.length} vouchers)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          summary.totalQuantity,
          '',
          summary.totalBales,
          '',
          '',
        ]
      : [
          `GRAND TOTAL (${entries.length} vouchers)`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          summary.totalQuantity,
          '',
          summary.totalBales,
          summary.totalFinancialValue,
          '',
          '',
        ],
  ];
  const wsRegister = XLSX.utils.aoa_to_sheet(registerRows);
  wsRegister['!cols'] = hidePrices
    ? [
        { wch: 6 },
        { wch: 12 },
        { wch: 8 },
        { wch: 16 },
        { wch: 16 },
        { wch: 22 },
        { wch: 26 },
        { wch: 9 },
        { wch: 32 },
        { wch: 11 },
        { wch: 8 },
        { wch: 8 },
        { wch: 16 },
        { wch: 18 },
      ]
    : [
        { wch: 6 },
        { wch: 12 },
        { wch: 8 },
        { wch: 16 },
        { wch: 16 },
        { wch: 22 },
        { wch: 26 },
        { wch: 9 },
        { wch: 32 },
        { wch: 11 },
        { wch: 8 },
        { wch: 8 },
        { wch: 15 },
        { wch: 16 },
        { wch: 18 },
      ];
  XLSX.utils.book_append_sheet(wb, wsRegister, 'Voucher Register');

  // Sheet 3: Breakdown by Voucher Type
  const breakdownRows: Array<Array<string | number>> = hidePrices
    ? [
        ['Voucher Type', 'Voucher Count'],
        ...DAYBOOK_VOUCHER_TYPES.map((meta) => [meta.shortLabel, summary.countByType[meta.type]]),
        ['TOTAL', summary.totalVouchers],
      ]
    : [
        ['Voucher Type', 'Voucher Count', 'Total Value'],
        ...DAYBOOK_VOUCHER_TYPES.map((meta) => [
          meta.shortLabel,
          summary.countByType[meta.type],
          summary.valueByType[meta.type],
        ]),
        ['TOTAL', summary.totalVouchers, summary.totalFinancialValue],
      ];
  const wsBreakdown = XLSX.utils.aoa_to_sheet(breakdownRows);
  wsBreakdown['!cols'] = hidePrices
    ? [{ wch: 24 }, { wch: 16 }]
    : [{ wch: 22 }, { wch: 15 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsBreakdown, 'By Voucher Type');

  XLSX.writeFile(wb, `${makeDaybookFileSlug(periodLabel, hidePrices)}.xlsx`);
}

export function exportDailyDaybookPdf(payload: DailyDaybookExportPayload): void {
  const {
    entries,
    summary,
    periodLabel,
    filterSummary,
    companyName,
    currency,
    generatedBy,
    hidePrices = false,
  } = payload;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 28;
  const usableWidth = pageWidth - marginX * 2;
  const generatedIst = formatIstTimestamp(new Date());

  const drawHeader = (pageNum: number) => {
    doc.setFillColor(27, 42, 94); // Royal Siam Indigo #1B2A5E
    doc.rect(0, 0, pageWidth, 48, 'F');
    doc.setFillColor(165, 25, 49); // Regal Siam Crimson #A51931
    doc.rect(0, 48, pageWidth, 2.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(
      `${companyName || 'OrderBook ERP'} — Daily Voucher Daybook${
        hidePrices ? ' (Quantity-Only)' : ''
      }`,
      marginX,
      22
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(197, 210, 236);
    doc.text(
      `Period: ${periodLabel} · Generated: ${generatedIst} · By: ${generatedBy || 'Staff'} · Vouchers: ${entries.length}${
        hidePrices ? ' · Prices Hidden' : ''
      }`,
      marginX,
      38
    );
    doc.text(`Page ${pageNum}`, pageWidth - marginX, 38, { align: 'right' });
  };

  let pageNum = 1;
  drawHeader(pageNum);
  let y = 64;

  // Filter summary line
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(92, 107, 138);
  const filterLine = doc.splitTextToSize(
    `Scope: ${filterSummary || 'All Core Vouchers (Sales, Packing, Bales, POs, Purchases)'}`,
    usableWidth
  );
  doc.text(filterLine.slice(0, 2), marginX, y);
  y += filterLine.slice(0, 2).length * 10 + 6;

  // 5-KPI Summary Strip
  const kpis = hidePrices
    ? [
        { label: 'TOTAL VOUCHERS', value: String(summary.totalVouchers) },
        { label: 'SALES ORDERS', value: `${summary.countByType.sales_order} Orders` },
        { label: 'PACKING SLIPS', value: `${summary.countByType.packing_slip} Slips` },
        {
          label: 'PURCHASES (PO + PUR)',
          value: `${summary.countByType.purchase_order} PO · ${summary.countByType.purchase_entry} Entry`,
        },
        {
          label: 'BALES / PARTIES',
          value: `${summary.totalBales} Bales · ${summary.uniqueCounterparties} Accts`,
        },
      ]
    : [
        { label: 'TOTAL VOUCHERS', value: String(summary.totalVouchers) },
        { label: 'SALES BOOKED', value: formatMoney(summary.salesOrderValue, currency) },
        { label: 'PACKING DISPATCHED', value: formatMoney(summary.packingSlipValue, currency) },
        { label: 'PURCHASES (PO + PUR)', value: formatMoney(summary.purchaseValue, currency) },
        {
          label: 'BALES / PARTIES',
          value: `${summary.totalBales} Bales · ${summary.uniqueCounterparties} Accts`,
        },
      ];
  const kpiWidth = usableWidth / kpis.length;
  doc.setFillColor(244, 246, 250);
  doc.setDrawColor(216, 224, 238);
  doc.rect(marginX, y, usableWidth, 34, 'FD');

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * kpiWidth + 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(92, 107, 138);
    doc.text(kpi.label, x, y + 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(20, 32, 74);
    doc.text(kpi.value, x, y + 26);
  });
  y += 46;

  // Column definitions summing to usableWidth (~786pt)
  const baseCols: Array<{
    key: string;
    label: string;
    width: number;
    align: 'left' | 'right';
  }> = [
    { key: 'sr', label: 'SR', width: 24, align: 'left' },
    { key: 'date', label: 'Date / Time', width: 68, align: 'left' },
    { key: 'type', label: 'Voucher Type', width: 78, align: 'left' },
    { key: 'vno', label: 'Voucher No.', width: 88, align: 'left' },
    { key: 'party', label: 'Party / Vendor', width: 130, align: 'left' },
    { key: 'part', label: 'Particulars & Linked Ref', width: 184, align: 'left' },
    { key: 'qty', label: 'Qty / Bales', width: 72, align: 'right' },
    { key: 'amt', label: 'Amount', width: 78, align: 'right' },
    { key: 'status', label: 'Status', width: 64, align: 'left' },
  ];
  const cols = hidePrices ? baseCols.filter((c) => c.key !== 'amt') : baseCols;
  const totalDefinedW = cols.reduce((s, c) => s + c.width, 0);
  const scale = usableWidth / totalDefinedW;
  const scaledCols = cols.map((c) => ({ ...c, width: c.width * scale }));

  const drawTableHeader = () => {
    doc.setFillColor(237, 241, 248);
    doc.setDrawColor(216, 224, 238);
    doc.rect(marginX, y, usableWidth, 20, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(20, 32, 74);

    let cx = marginX;
    for (const c of scaledCols) {
      if (c.align === 'right') {
        doc.text(c.label, cx + c.width - 5, y + 13, { align: 'right' });
      } else {
        doc.text(c.label, cx + 5, y + 13);
      }
      cx += c.width;
    }
    y += 20;
  };

  drawTableHeader();

  const rowH = 19;
  const truncate = (text: string, maxPts: number) => {
    const clean = (text || '—').replace(/\s+/g, ' ').trim();
    if (doc.getTextWidth(clean) <= maxPts) return clean;
    let lo = 0;
    let hi = clean.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (doc.getTextWidth(clean.slice(0, mid) + '…') <= maxPts) lo = mid;
      else hi = mid - 1;
    }
    return clean.slice(0, Math.max(1, lo)) + '…';
  };

  entries.forEach((e, idx) => {
    if (y + rowH > pageHeight - 40) {
      doc.addPage();
      pageNum += 1;
      drawHeader(pageNum);
      y = 64;
      drawTableHeader();
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 253);
      doc.rect(marginX, y, usableWidth, rowH, 'F');
    }

    doc.setDrawColor(232, 238, 247);
    doc.line(marginX, y + rowH, marginX + usableWidth, y + rowH);

    const qtyText =
      e.voucherType === 'bale_movement'
        ? '1 Bale'
        : `${e.quantityValue.toLocaleString('en-IN')} ${e.quantityUnit}`;
    const amtText = e.amountValue != null ? formatMoney(e.amountValue, currency) : '—';
    const particularsText = [e.particulars, e.secondaryRef].filter(Boolean).join(' · ');

    const cellMap: Record<string, string> = {
      sr: String(idx + 1),
      date: e.timeLabel ? `${e.dateIso} ${e.timeLabel}` : e.dateIso,
      type: e.voucherTypeLabel,
      vno: e.voucherNumber,
      party: e.counterpartyName,
      part: particularsText || '—',
      qty: qtyText,
      amt: amtText,
      status: e.status,
    };

    doc.setFontSize(7.5);
    let cx = marginX;
    scaledCols.forEach((c) => {
      if (c.key === 'type') {
        const [r, g, b] = DAYBOOK_TYPE_MAP[e.voucherType].pdfRgb;
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(r, g, b);
      } else if (c.key === 'vno' || c.key === 'amt') {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(20, 32, 74);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(45, 59, 99);
      }
      const txt = truncate(cellMap[c.key] || '—', c.width - 9);
      if (c.align === 'right') {
        doc.text(txt, cx + c.width - 5, y + 12.5, { align: 'right' });
      } else {
        doc.text(txt, cx + 5, y + 12.5);
      }
      cx += c.width;
    });

    y += rowH;
  });

  // Grand Total row
  if (y + 22 > pageHeight - 32) {
    doc.addPage();
    pageNum += 1;
    drawHeader(pageNum);
    y = 64;
  }
  doc.setFillColor(237, 241, 248);
  doc.setDrawColor(197, 210, 236);
  doc.rect(marginX, y, usableWidth, 22, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(20, 32, 74);
  doc.text(`TOTAL (${entries.length} voucher movements)`, marginX + 6, y + 14);

  let runningX = marginX;
  for (const c of scaledCols) {
    if (c.key === 'qty') {
      doc.text(
        summary.totalBales > 0
          ? `${summary.totalQuantity.toLocaleString('en-IN')} · ${summary.totalBales}B`
          : summary.totalQuantity.toLocaleString('en-IN'),
        runningX + c.width - 5,
        y + 14,
        { align: 'right' }
      );
    } else if (c.key === 'amt' && !hidePrices) {
      doc.text(
        formatMoney(summary.totalFinancialValue, currency),
        runningX + c.width - 5,
        y + 14,
        { align: 'right' }
      );
    }
    runningX += c.width;
  }

  doc.save(`${makeDaybookFileSlug(periodLabel, hidePrices)}.pdf`);
}
