import { jsPDF } from 'jspdf';
import type { BalanceStatementPrintPayload } from '../components/BalanceDueReportModal';
import type { DaybookPrintPayload } from '../components/BaleMovementView';
import {
  AuditPackPrintPayload,
  BaleMovement,
  CurrencyCode,
  formatAltQty,
  formatAltQtySummary,
  formatContactPhoneForRole,
  formatMoney,
  getAuditActionLabel,
  getPackingSlipDeliveryInfo,
  getRoleLabel,
  GODOWN_LABELS,
  PackingSlip,
  PackingSlipCopyMode,
  Party,
  Pricelist,
  PurchaseEntry,
  PurchaseOrder,
  SalesOrder,
  UserRole,
  Vendor,
  AutoAllocationStrategy,
  getDispatchStrategyMeta,
  WaitingItemGroup,
} from '../types';

export type VoucherPaperFormat =
  | 'a4-portrait'
  | 'a4-landscape'
  | 'a5-portrait'
  | 'thermal-80mm'
  | 'thermal-58mm';

export interface VoucherPrintOptions {
  paperFormat: VoucherPaperFormat;
  inkSaver: boolean;
}

export type ActiveVoucherPayload =
  | {
      kind: 'sales_order';
      order: SalesOrder;
      party?: Party | null;
    }
  | {
      kind: 'packing_slip';
      slip: PackingSlip;
      copyMode: PackingSlipCopyMode;
      baleMovements: BaleMovement[];
    }
  | {
      kind: 'purchase_order';
      po: PurchaseOrder;
      vendor?: Vendor | null;
      isVendorPortal?: boolean;
    }
  | {
      kind: 'purchase_chalan';
      entry: PurchaseEntry;
      vendor?: Vendor | null;
    }
  | {
      kind: 'pricelist';
      pricelist: Pricelist;
    }
  | {
      kind: 'balance_statement';
      payload: BalanceStatementPrintPayload;
    }
  | {
      kind: 'daybook';
      payload: DaybookPrintPayload;
    }
  | {
      kind: 'audit_pack';
      payload: AuditPackPrintPayload;
    }
  | {
      kind: 'waiting_list';
      waitingGroups: WaitingItemGroup[];
      categoryLabel: string;
      searchText?: string;
      strategy?: AutoAllocationStrategy;
    };

export interface VoucherExportContext {
  companyTitle: string;
  currency: CurrencyCode;
  role?: UserRole;
  hidePrices?: boolean;
}

export interface VoucherMeta {
  title: string;
  refNumber: string;
  subtitle: string;
  filenameBase: string;
  defaultPaperFormat: VoucherPaperFormat;
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .replace(/[^A-Za-z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'voucher'
  );
}

/**
 * Formats monetary figures cleanly for jsPDF's built-in Helvetica font
 * (which does not include the Unicode ₹ glyph in standard WinAnsi encoding).
 */
function pdfMoney(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'INR') {
    return `Rs. ${safe.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  const formatted = formatMoney(safe, currency);
  return formatted.replace(/₹/g, 'Rs. ');
}

function safePdfText(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/[•·]/g, '|')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/✓/g, 'OK')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .trim();
}

export function getVoucherMeta(voucher: ActiveVoucherPayload): VoucherMeta {
  const today = new Date().toISOString().slice(0, 10);
  switch (voucher.kind) {
    case 'sales_order':
      return {
        title: 'Sales Order Voucher',
        refNumber: voucher.order.globalOrderNumber,
        subtitle: `${voucher.order.partyName} (${voucher.order.partyOrderNumber})`,
        filenameBase: sanitizeFilename(
          `SalesOrder-${voucher.order.globalOrderNumber}-${voucher.order.partyCode}`
        ),
        defaultPaperFormat: 'a4-portrait',
      };
    case 'packing_slip':
      return {
        title: 'Bale Packing Slip',
        refNumber: voucher.slip.serialNumber,
        subtitle: `${voucher.slip.partyName} · ${
          voucher.copyMode === 'both'
            ? '2 Copies (Bale + Billing)'
            : voucher.copyMode === 'bale'
              ? 'Copy 1 (Bale)'
              : 'Copy 2 (Billing)'
        }`,
        filenameBase: sanitizeFilename(
          `PackingSlip-${voucher.slip.serialNumber}-${voucher.copyMode}`
        ),
        defaultPaperFormat: 'a4-portrait',
      };
    case 'purchase_order':
      return {
        title: 'Vendor Purchase Order',
        refNumber: voucher.po.poNumber,
        subtitle: `${voucher.po.vendorName} · ${GODOWN_LABELS[voucher.po.godown]}`,
        filenameBase: sanitizeFilename(`PurchaseOrder-${voucher.po.poNumber}`),
        defaultPaperFormat: 'a4-portrait',
      };
    case 'purchase_chalan':
      return {
        title: 'Purchase Inward Chalan / GRN',
        refNumber: voucher.entry.entryNumber,
        subtitle: `${voucher.entry.vendorName} · Chalan ${voucher.entry.chalanNumber}`,
        filenameBase: sanitizeFilename(
          `PurchaseChalan-${voucher.entry.entryNumber}`
        ),
        defaultPaperFormat: 'a4-portrait',
      };
    case 'pricelist':
      return {
        title: 'Official Rate Card / Pricelist',
        refNumber: voucher.pricelist.pricelistNumber,
        subtitle: `${voucher.pricelist.name} · Valid until ${voucher.pricelist.validUntil}`,
        filenameBase: sanitizeFilename(
          `Pricelist-${voucher.pricelist.pricelistNumber}`
        ),
        defaultPaperFormat: 'a4-portrait',
      };
    case 'balance_statement':
      return {
        title: 'Goods Balance Due Statement',
        refNumber: voucher.payload.selectedParty
          ? voucher.payload.selectedParty.code
          : 'ALL-PARTIES',
        subtitle: voucher.payload.selectedParty
          ? `${voucher.payload.selectedParty.name} · ${today}`
          : `Consolidated Partywise Statement · ${today}`,
        filenameBase: sanitizeFilename(
          `BalanceDue-${
            voucher.payload.selectedParty?.code || 'Consolidated'
          }-${today}`
        ),
        defaultPaperFormat: 'a4-landscape',
      };
    case 'daybook':
      return {
        title: 'Bale Movement Daybook',
        refNumber: voucher.payload.dateLabel,
        subtitle: `${voucher.payload.movements.length} bale movements`,
        filenameBase: sanitizeFilename(
          `BaleDaybook-${voucher.payload.dateLabel}`
        ),
        defaultPaperFormat: 'a4-landscape',
      };
    case 'audit_pack':
      return {
        title: 'Audit Trail Compliance Pack',
        refNumber: `${voucher.payload.entries.length} Entries`,
        subtitle: voucher.payload.scopeSummary,
        filenameBase: sanitizeFilename(`AuditPack-${today}`),
        defaultPaperFormat: 'a4-landscape',
      };
    case 'waiting_list': {
      const strategyMeta = getDispatchStrategyMeta(voucher.strategy);
      const catSlug =
        voucher.categoryLabel && voucher.categoryLabel !== 'All Categories'
          ? voucher.categoryLabel
          : 'All-Categories';
      const totalPending = voucher.waitingGroups.reduce(
        (sum, g) => sum + g.totalPendingQty,
        0
      );
      return {
        title: `Itemwise Waiting List (${strategyMeta.shortLabel})`,
        refNumber: voucher.categoryLabel || 'All Categories',
        subtitle: `${voucher.waitingGroups.length} waiting ${
          voucher.waitingGroups.length === 1 ? 'item' : 'items'
        } · ${totalPending.toLocaleString('en-IN')} pending units · ${strategyMeta.label} · ${today}`,
        filenameBase: sanitizeFilename(`WaitingList-${catSlug}-${today}`),
        defaultPaperFormat: 'a4-portrait',
      };
    }
  }
}

export function buildVoucherShareText(
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext
): string {
  const { companyTitle, currency } = ctx;
  const hidePrices = Boolean(ctx.hidePrices);

  switch (voucher.kind) {
    case 'sales_order': {
      const o = voucher.order;
      const pct =
        o.totalOrderedQty > 0
          ? Math.round((o.totalDispatchedQty / o.totalOrderedQty) * 100)
          : 0;
      const items = o.lineItems
        .map((l, idx) => {
          const alt = formatAltQty(l);
          const base = `${idx + 1}. ${l.itemName} (${l.shade}) — ${l.orderedQty} ${l.unit}${
            alt ? ` (= ${alt})` : ''
          }`;
          return hidePrices
            ? base
            : `${base} @ ${formatMoney(l.rate, currency)} = ${formatMoney(l.amount, currency)}`;
        })
        .join('\n');
      return [
        `*${companyTitle} — Sales Order Voucher*`,
        `Order#: *${o.globalOrderNumber}* (${o.partyOrderNumber})`,
        `Party: *${o.partyName}* (${o.partyCode})`,
        `Date: ${o.orderDate}${o.dueDate ? ` | Due: ${o.dueDate}` : ''}`,
        `Status: *${o.status}* (${pct}% dispatched)`,
        `PO Ref: ${o.poRef || '—'} | Transport: ${o.transport || '—'}`,
        `Invoice#: ${o.invoiceNumber || 'Pending'} | LR#: ${o.lrNumber || 'Pending'}`,
        '',
        items,
        '',
        ...(hidePrices
          ? [
              `*Total Ordered: ${o.totalOrderedQty.toLocaleString('en-IN')} | Dispatched: ${o.totalDispatchedQty.toLocaleString('en-IN')}*`,
            ]
          : [
              `Subtotal: ${formatMoney(o.subtotal, currency)}${
                Number(o.discountAmount || 0) > 0
                  ? ` | Discount${
                      o.discountType === 'percent' && o.discountValue
                        ? ` (${o.discountValue}%)`
                        : ''
                    }: -${formatMoney(Number(o.discountAmount || 0), currency)}`
                  : ''
              } | GST 5%: ${formatMoney(o.gstAmount, currency)}`,
              `*Grand Total: ${formatMoney(o.totalAmount, currency)}*`,
            ]),
      ].join('\n');
    }

    case 'packing_slip': {
      const s = voucher.slip;
      const omitRates = voucher.copyMode === 'bale' || hidePrices;
      const delivery = getPackingSlipDeliveryInfo(s, voucher.baleMovements);
      const lines = s.items
        .map((row, idx) => {
          const base = `${idx + 1}. ${row.qualityName} — ${row.quantity} ${row.unit}`;
          return omitRates
            ? base
            : `${base} @ ${formatMoney(row.rate, currency)} = ${formatMoney(
                row.total,
                currency
              )}`;
        })
        .join('\n');
      return [
        `*${companyTitle} — Bale Packing Slip*`,
        `Serial#: *${s.serialNumber}*${s.partySerialNumber ? ` (${s.partySerialNumber})` : ''}`,
        `Date: ${s.date}${s.orderNumber ? ` | Order#: ${s.orderNumber}` : ''}`,
        `Party: *${s.partyName}* (${s.partyCode})`,
        `Transport: ${s.transport || '—'} | Station: ${s.bookingStation || '—'} | Bales: ${s.baleCount} | LR#: ${s.lrNumber || 'Pending'}`,
        `Dispatch Status: ${delivery.label}`,
        '',
        lines,
        '',
        `Total Qty: ${s.totalQuantity.toLocaleString('en-IN')}${
          omitRates ? '' : ` | Total Value: *${formatMoney(s.grandTotal, currency)}*`
        }`,
      ].join('\n');
    }

    case 'purchase_order': {
      const po = voucher.po;
      const lines = po.items
        .map((row, idx) => {
          const base = `${idx + 1}. ${row.quality} — ${row.quantity} ${row.unit}`;
          return hidePrices
            ? base
            : `${base} @ ${formatMoney(row.rate, currency)} = ${formatMoney(
                row.amount,
                currency
              )}`;
        })
        .join('\n');
      return [
        `*${companyTitle} — Vendor Purchase Order*`,
        `PO#: *${po.poNumber}* | Status: ${po.status}`,
        `Vendor: *${po.vendorName}*${po.vendorCode ? ` (${po.vendorCode})` : ''}`,
        `PO Date: ${po.poDate} | Expected: ${po.expectedDeliveryDate || 'As agreed'}`,
        `Godown: ${GODOWN_LABELS[po.godown]} | Terms: ${po.paymentTerms || 'Standard'}`,
        '',
        lines,
        '',
        `Total Qty: ${po.totalQuantity.toLocaleString('en-IN')}${
          hidePrices ? '' : ` | *Total Amount: ${formatMoney(po.totalAmount, currency)}*`
        }`,
      ].join('\n');
    }

    case 'purchase_chalan': {
      const e = voucher.entry;
      const lines = e.items
        .map((row, idx) => {
          const base = `${idx + 1}. ${row.quality} — ${row.quantity} ${row.unit}`;
          return hidePrices
            ? base
            : `${base} @ ${formatMoney(row.rate, currency)} = ${formatMoney(
                row.amount,
                currency
              )}`;
        })
        .join('\n');
      return [
        `*${companyTitle} — Purchase Inward Chalan / GRN*`,
        `Entry#: *${e.entryNumber}* | Chalan#: *${e.chalanNumber}*`,
        `Vendor: *${e.vendorName}* | Date: ${e.purchaseDate}`,
        `Godown: ${GODOWN_LABELS[e.godown]} | Status: ${e.status}`,
        `Invoice#: ${e.invoiceNumber || 'Pending'} | Received By: ${e.goodsReceivedBy || 'Pending'}`,
        '',
        lines,
        '',
        `Total Qty: ${e.totalQuantity.toLocaleString('en-IN')}${
          hidePrices ? '' : ` | *Total Amount: ${formatMoney(e.totalAmount, currency)}*`
        }`,
      ].join('\n');
    }

    case 'pricelist': {
      const pl = voucher.pricelist;
      const lines = pl.items
        .map((row, idx) =>
          hidePrices
            ? `${idx + 1}. ${row.quality} — ${row.unit}${row.remarks ? ` (${row.remarks})` : ''}`
            : `${idx + 1}. ${row.quality} — *${formatMoney(row.rate, currency)}* / ${row.unit}${
                row.remarks ? ` (${row.remarks})` : ''
              }`
        )
        .join('\n');
      return [
        `*${companyTitle} — ${hidePrices ? 'Quality Catalog' : 'Rate Card'} (${pl.pricelistNumber})*`,
        `*${pl.name}*`,
        pl.partyNames.length > 0 ? `Party: ${pl.partyNames.join(', ')}` : 'General Rate Card',
        `Created: ${pl.createdDate} | Valid Until: *${pl.validUntil}*`,
        `Payment Terms: *${pl.paymentTerms}*`,
        '',
        lines,
        pl.remarks ? `\nTerms: ${pl.remarks}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'balance_statement': {
      const { report, selectedParty, includeSettled } = voucher.payload;
      const topLines = report.lineRows
        .slice(0, 15)
        .map(
          (r, idx) =>
            `${idx + 1}. ${r.globalOrderNumber} · ${r.qualityName} (${r.shade}): Bal *${r.balanceDueQty.toLocaleString(
              'en-IN'
            )} ${r.unit}*${hidePrices ? '' : ` (${formatMoney(r.pendingValue, currency)})`}`
        )
        .join('\n');
      return [
        `*${companyTitle} — Goods Balance Due Statement*`,
        selectedParty
          ? `Party: *${selectedParty.name}* (${selectedParty.code})`
          : 'Scope: Consolidated Partywise Statement',
        `Scope Mode: ${includeSettled ? 'All Confirmed Lines' : 'Pending Balance Only'}`,
        `Open Orders: ${report.totals.openOrderCount} | Ordered: ${report.totals.totalOrderedQty.toLocaleString(
          'en-IN'
        )} | Delivered: ${report.totals.totalDeliveredQty.toLocaleString('en-IN')}`,
        `*Net Balance Due: ${report.totals.balanceDueQty.toLocaleString('en-IN')}*${
          hidePrices
            ? ''
            : ` | Pending Value: *${formatMoney(report.totals.pendingValue, currency)}*`
        }`,
        topLines ? `\n${topLines}` : '',
        report.lineRows.length > 15
          ? `...and ${report.lineRows.length - 15} more line items.`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'daybook': {
      const { dateLabel, movements, transportFilter, supervisorFilter } =
        voucher.payload;
      const billed = movements.filter((m) => m.invoiceNumber.trim() !== '').length;
      const lines = movements
        .slice(0, 15)
        .map(
          (m, idx) =>
            `${idx + 1}. ${m.baleNumber} · ${m.quality} (${m.partyName || 'Stock'}) · ${m.transport || '—'} · ${m.status}`
        )
        .join('\n');
      return [
        `*${companyTitle} — Bale Movement Daybook*`,
        `Period: *${dateLabel}* | Total Bales: *${movements.length}* (Invoiced: ${billed}, Pending: ${
          movements.length - billed
        })`,
        transportFilter && transportFilter !== 'ALL' ? `Transport: ${transportFilter}` : '',
        supervisorFilter && supervisorFilter !== 'ALL' ? `Supervisor: ${supervisorFilter}` : '',
        lines ? `\n${lines}` : '',
        movements.length > 15 ? `...and ${movements.length - 15} more bales.` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'audit_pack': {
      const p = voucher.payload;
      return [
        `*${companyTitle} — Statutory Audit Trail Pack*`,
        `Scope: ${p.scopeSummary}`,
        `Entries Included: ${p.entries.length}`,
        `Prepared By: ${p.generatedByName} (${p.generatedByEmail})`,
        p.integrityReport
          ? `SHA-256 Chain Status: ${p.integrityReport.status.toUpperCase()} (${p.integrityReport.verifiedCount}/${p.integrityReport.totalCount})`
          : 'Append-only immutable ledger extract.',
      ].join('\n');
    }

    case 'waiting_list': {
      const { waitingGroups, categoryLabel, searchText, strategy } = voucher;
      const strategyMeta = getDispatchStrategyMeta(strategy);
      const totalPending = waitingGroups.reduce(
        (sum, g) => sum + g.totalPendingQty,
        0
      );
      const lines = waitingGroups
        .slice(0, 15)
        .map(
          (g, idx) =>
            `${idx + 1}. *${g.itemName}* (${g.sku}${
              g.category ? ` · ${g.category}` : ''
            }) — Waiting: *${g.totalPendingQty.toLocaleString('en-IN')} ${
              g.unit
            }* (${g.partyCount} ${g.partyCount === 1 ? 'party' : 'parties'})`
        )
        .join('\n');
      return [
        `*${companyTitle} — Itemwise Waiting List (${strategyMeta.shortLabel})*`,
        `Queue Method: *${strategyMeta.label}* | Category: *${
          categoryLabel || 'All Categories'
        }*${searchText?.trim() ? ` | Filter: "${searchText.trim()}"` : ''}`,
        `Waiting Qualities: *${waitingGroups.length}* | Total Pending: *${totalPending.toLocaleString(
          'en-IN'
        )} units*`,
        lines ? `\n${lines}` : '',
        waitingGroups.length > 15
          ? `...and ${waitingGroups.length - 15} more items.`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    }
  }
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildEmailShareUrl(subject: string, body: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    body
  )}`;
}

/**
 * Converts an inline SVG element (e.g., QRCodeSVG) into a PNG data URL
 * so jsPDF can embed a crisp, scannable QR code in downloaded PDFs.
 */
async function svgElementToPngDataUrl(svg: SVGElement, sizePx = 180): Promise<string | null> {
  try {
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svg);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = sizePx;
          canvas.height = sizePx;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, sizePx, sizePx);
          ctx.drawImage(img, 0, 0, sizePx, sizePx);
          const png = canvas.toDataURL('image/png');
          URL.revokeObjectURL(url);
          resolve(png);
        } catch {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  } catch {
    return null;
  }
}

interface PdfCol {
  header: string;
  widthWeight: number;
  align?: 'left' | 'right' | 'center';
}

interface PdfCursor {
  doc: jsPDF;
  pageW: number;
  pageH: number;
  margin: number;
  contentW: number;
  y: number;
  inkSaver: boolean;
}

function createPdfCursor(options: VoucherPrintOptions): PdfCursor {
  const isLandscape = options.paperFormat === 'a4-landscape';
  const isA5 =
    options.paperFormat === 'a5-portrait' ||
    options.paperFormat === 'thermal-80mm' ||
    options.paperFormat === 'thermal-58mm';
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: isA5 ? 'a5' : 'a4',
    compress: true,
  });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = isA5 ? 9 : 12;
  return {
    doc,
    pageW,
    pageH,
    margin,
    contentW: pageW - margin * 2,
    y: margin,
    inkSaver: options.inkSaver,
  };
}

function ensureSpace(c: PdfCursor, neededMm: number) {
  if (c.y + neededMm > c.pageH - c.margin - 8) {
    c.doc.addPage();
    c.y = c.margin;
  }
}

function drawVoucherHeader(
  c: PdfCursor,
  opts: {
    bannerLeft: string;
    bannerRight: string;
    companyTitle: string;
    docSubtitle: string;
    rightMetaLines: string[];
    qrPngDataUrl?: string | null;
    qrCaption?: string;
  }
) {
  const { doc, margin, contentW, inkSaver } = c;

  // Top banner strip
  if (!inkSaver) {
    doc.setFillColor(244, 244, 245);
    doc.rect(margin, c.y, contentW, 6.5, 'FD');
  } else {
    doc.setDrawColor(20, 20, 20);
    doc.setLineWidth(0.35);
    doc.rect(margin, c.y, contentW, 6.5, 'S');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(safePdfText(opts.bannerLeft), margin + 2.5, c.y + 4.4);
  doc.setFont('helvetica', 'normal');
  doc.text(safePdfText(opts.bannerRight), margin + contentW - 2.5, c.y + 4.4, {
    align: 'right',
  });
  c.y += 9.5;

  const startY = c.y;
  const qrSize = opts.qrPngDataUrl ? 20 : 0;
  const rightEdge = opts.qrPngDataUrl ? margin + contentW - qrSize - 4 : margin + contentW;

  // Left: Company title + subtitle
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(10, 10, 10);
  doc.text(safePdfText(opts.companyTitle), margin, startY + 3.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(70, 70, 70);
  doc.text(safePdfText(opts.docSubtitle), margin, startY + 8.2);

  // Right: Meta lines
  let ry = startY + 2.5;
  opts.rightMetaLines.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(idx === 0 ? 9.5 : 8);
    doc.setTextColor(15, 23, 42);
    doc.text(safePdfText(line), rightEdge, ry, { align: 'right' });
    ry += 4.1;
  });

  // Optional QR code
  if (opts.qrPngDataUrl) {
    const qx = margin + contentW - qrSize;
    doc.setDrawColor(160, 160, 160);
    doc.setLineWidth(0.2);
    doc.rect(qx - 1, startY - 1, qrSize + 2, qrSize + 4.5, 'S');
    doc.addImage(opts.qrPngDataUrl, 'PNG', qx, startY, qrSize, qrSize);
    if (opts.qrCaption) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(60, 60, 60);
      doc.text(safePdfText(opts.qrCaption), qx + qrSize / 2, startY + qrSize + 2.6, {
        align: 'center',
      });
    }
  }

  const blockBottom = Math.max(startY + 12, ry, opts.qrPngDataUrl ? startY + qrSize + 5.5 : 0);
  c.y = blockBottom + 1.5;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, c.y, margin + contentW, c.y);
  c.y += 4;
}

function drawTwoColMeta(c: PdfCursor, leftLines: string[], rightLines: string[]) {
  const { doc, margin, contentW } = c;
  const colW = contentW / 2 - 3;
  const startY = c.y;
  let ly = startY;
  let ry = startY;

  doc.setFontSize(8);
  doc.setTextColor(20, 20, 20);

  leftLines.filter(Boolean).forEach((line) => {
    const wrapped = doc.splitTextToSize(safePdfText(line), colW);
    doc.setFont('helvetica', 'normal');
    doc.text(wrapped, margin, ly);
    ly += wrapped.length * 3.8 + 0.6;
  });

  rightLines.filter(Boolean).forEach((line) => {
    const wrapped = doc.splitTextToSize(safePdfText(line), colW);
    doc.setFont('helvetica', 'normal');
    doc.text(wrapped, margin + contentW, ry, { align: 'right' });
    ry += wrapped.length * 3.8 + 0.6;
  });

  c.y = Math.max(ly, ry) + 1.5;
  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.25);
  doc.line(margin, c.y, margin + contentW, c.y);
  c.y += 4;
}

function drawTable(
  c: PdfCursor,
  cols: PdfCol[],
  rows: string[][],
  footerRow?: string[]
) {
  const { doc, margin, contentW, pageH, inkSaver } = c;
  const totalWeight = cols.reduce((s, col) => s + col.widthWeight, 0);
  const colWidths = cols.map((col) => (col.widthWeight / totalWeight) * contentW);
  const fontSize = cols.length >= 8 ? 7 : 8;
  const lineH = cols.length >= 8 ? 3.3 : 3.7;

  const renderHeader = () => {
    const h = 6.5;
    if (!inkSaver) {
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, c.y, contentW, h, 'F');
    }
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.35);
    doc.line(margin, c.y, margin + contentW, c.y);
    doc.line(margin, c.y + h, margin + contentW, c.y + h);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontSize);
    doc.setTextColor(15, 23, 42);

    let x = margin;
    cols.forEach((col, i) => {
      const pad = 1.6;
      const textX =
        col.align === 'right'
          ? x + colWidths[i] - pad
          : col.align === 'center'
            ? x + colWidths[i] / 2
            : x + pad;
      doc.text(safePdfText(col.header), textX, c.y + 4.4, {
        align: col.align || 'left',
      });
      x += colWidths[i];
    });
    c.y += h;
  };

  ensureSpace(c, 14);
  renderHeader();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fontSize);
  doc.setTextColor(20, 20, 20);

  rows.forEach((row) => {
    const wrappedCells = row.map((cell, i) =>
      doc.splitTextToSize(safePdfText(cell), Math.max(8, colWidths[i] - 3.2))
    );
    const maxLines = Math.max(1, ...wrappedCells.map((w) => w.length));
    const rowH = maxLines * lineH + 2.8;

    if (c.y + rowH > pageH - margin - 10) {
      doc.addPage();
      c.y = margin;
      renderHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fontSize);
      doc.setTextColor(20, 20, 20);
    }

    let x = margin;
    wrappedCells.forEach((lines, i) => {
      const col = cols[i];
      const pad = 1.6;
      const textX =
        col.align === 'right'
          ? x + colWidths[i] - pad
          : col.align === 'center'
            ? x + colWidths[i] / 2
            : x + pad;
      doc.text(lines, textX, c.y + lineH + 0.5, {
        align: col.align || 'left',
      });
      x += colWidths[i];
    });

    c.y += rowH;
    doc.setDrawColor(215, 215, 215);
    doc.setLineWidth(0.18);
    doc.line(margin, c.y, margin + contentW, c.y);
  });

  if (footerRow) {
    ensureSpace(c, 9);
    const h = 7;
    if (!inkSaver) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, c.y, contentW, h, 'F');
    }
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(margin, c.y, margin + contentW, c.y);
    doc.line(margin, c.y + h, margin + contentW, c.y + h);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontSize);
    doc.setTextColor(15, 23, 42);

    let x = margin;
    footerRow.forEach((cell, i) => {
      if (cell) {
        const col = cols[i];
        const pad = 1.6;
        const textX =
          col.align === 'right'
            ? x + colWidths[i] - pad
            : col.align === 'center'
              ? x + colWidths[i] / 2
              : x + pad;
        doc.text(safePdfText(cell), textX, c.y + 4.7, {
          align: col.align || 'left',
        });
      }
      x += colWidths[i];
    });
    c.y += h + 3;
  } else {
    c.y += 3;
  }
}

function drawSignatures(c: PdfCursor, labels: string[]) {
  ensureSpace(c, 22);
  const { doc, margin, contentW } = c;
  c.y += 9;
  const colW = contentW / labels.length;

  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(0.25);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(50, 50, 50);

  labels.forEach((label, idx) => {
    const startX = margin + idx * colW + (idx === 0 ? 0 : 4);
    const endX = margin + (idx + 1) * colW - (idx === labels.length - 1 ? 0 : 4);
    doc.line(startX, c.y, endX, c.y);
    const align =
      idx === 0 ? 'left' : idx === labels.length - 1 ? 'right' : 'center';
    const textX =
      align === 'left'
        ? startX
        : align === 'right'
          ? endX
          : (startX + endX) / 2;
    doc.text(safePdfText(label), textX, c.y + 3.8, { align });
  });
  c.y += 8;
}

function stampPageNumbers(c: PdfCursor, companyTitle: string, refLabel: string) {
  const totalPages = c.doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    c.doc.setPage(i);
    c.doc.setFont('helvetica', 'normal');
    c.doc.setFontSize(7);
    c.doc.setTextColor(110, 110, 110);
    c.doc.text(
      safePdfText(`${companyTitle} | ${refLabel}`),
      c.margin,
      c.pageH - 5
    );
    c.doc.text(
      `Page ${i} of ${totalPages}`,
      c.pageW - c.margin,
      c.pageH - 5,
      { align: 'right' }
    );
  }
}

function drawNoteBox(c: PdfCursor, title: string, lines: string[]) {
  const cleanLines = lines.map(safePdfText).filter(Boolean);
  if (cleanLines.length === 0) return;

  const { doc, margin, contentW, inkSaver } = c;
  const wrapped: string[] = [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  cleanLines.forEach((line) => {
    wrapped.push(...doc.splitTextToSize(line, contentW - 6));
  });

  const boxH = 6 + wrapped.length * 3.6 + 2.5;
  ensureSpace(c, boxH + 3);

  if (!inkSaver) {
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, c.y, contentW, boxH, 'FD');
  } else {
    doc.setDrawColor(80, 80, 80);
    doc.setLineWidth(0.25);
    doc.rect(margin, c.y, contentW, boxH, 'S');
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(safePdfText(title), margin + 3, c.y + 4.3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(35, 35, 35);
  doc.text(wrapped, margin + 3, c.y + 8.3);

  c.y += boxH + 3;
}

export async function generateVoucherPdfBlob(
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext,
  options: VoucherPrintOptions,
  sourceContainer?: HTMLElement | null
): Promise<{ blob: Blob; filename: string }> {
  const c = createPdfCursor(options);
  const meta = getVoucherMeta(voucher);
  const { companyTitle, currency } = ctx;
  const hidePrices = Boolean(ctx.hidePrices);

  switch (voucher.kind) {
    case 'sales_order': {
      const o = voucher.order;
      const party = voucher.party;
      drawVoucherHeader(c, {
        bannerLeft: `SALES ORDER VOUCHER | PRIORITY: ${o.priority.toUpperCase()}${
          hidePrices ? ' | QUANTITY-ONLY' : ''
        }`,
        bannerRight: `STATUS: ${o.status.toUpperCase()}`,
        companyTitle,
        docSubtitle: 'Sales Order & Dispatch Confirmation Voucher',
        rightMetaLines: [
          `${o.globalOrderNumber} / ${o.partyOrderNumber}`,
          `Order Date: ${o.orderDate}`,
          o.dueDate ? `Due Date: ${o.dueDate}` : '',
        ].filter(Boolean),
      });

      drawTwoColMeta(
        c,
        [
          `Party: ${o.partyName} (${o.partyCode})`,
          party?.city ? `City / Market: ${party.city}` : '',
          party?.gstin ? `GSTIN: ${party.gstin}` : '',
          party?.phone
            ? `Contact: ${party.contactName ? `${party.contactName} | ` : ''}${formatContactPhoneForRole(
                party.phone,
                ctx.role || 'client'
              )}`
            : '',
          `PO Ref: ${o.poRef || '-'}`,
        ],
        [
          `Transporter: ${o.transport || '-'}`,
          `GST Invoice #: ${o.invoiceNumber || 'Pending'}`,
          `LR / Bilty #: ${o.lrNumber || 'Pending'}`,
          `Bales: ${o.baleCount}`,
          `Payment Terms: ${o.paymentTerms || 'Standard'}`,
        ]
      );

      drawTable(
        c,
        [
          { header: 'SR', widthWeight: 0.5, align: 'left' },
          { header: 'Item / Quality', widthWeight: hidePrices ? 3.8 : 3.0, align: 'left' },
          { header: 'Shade', widthWeight: hidePrices ? 1.8 : 1.5, align: 'left' },
          { header: 'Ordered', widthWeight: 1.5, align: 'right' },
          { header: 'Dispatched', widthWeight: 1.5, align: 'right' },
          ...(!hidePrices
            ? [
                { header: 'Rate', widthWeight: 1.4, align: 'right' as const },
                { header: 'Amount', widthWeight: 1.7, align: 'right' as const },
              ]
            : []),
        ],
        o.lineItems.map((l, idx) => {
          const alt = formatAltQty(l);
          return [
            String(idx + 1),
            l.itemName,
            l.shade || '-',
            `${l.orderedQty.toLocaleString('en-IN')} ${l.unit}${
              alt ? ` (= ${alt})` : ''
            }`,
            `${l.dispatchedQty.toLocaleString('en-IN')} ${l.unit}`,
            ...(!hidePrices ? [pdfMoney(l.rate, currency), pdfMoney(l.amount, currency)] : []),
          ];
        }),
        [
          '',
          'Totals',
          '',
          `${o.totalOrderedQty.toLocaleString('en-IN')}${
            formatAltQtySummary(o.lineItems)
              ? ` (= ${formatAltQtySummary(o.lineItems)})`
              : ''
          }`,
          o.totalDispatchedQty.toLocaleString('en-IN'),
          ...(!hidePrices ? ['', pdfMoney(o.subtotal, currency)] : []),
        ]
      );

      if (!hidePrices) {
        ensureSpace(c, 16);
        c.doc.setFont('helvetica', 'normal');
        c.doc.setFontSize(8.5);
        c.doc.setTextColor(30, 30, 30);
        c.doc.text(
          `Subtotal: ${pdfMoney(o.subtotal, currency)}${
            Number(o.discountAmount || 0) > 0
              ? `   |   Discount${
                  o.discountType === 'percent' && o.discountValue
                    ? ` (${o.discountValue}%)`
                    : ''
                }: -${pdfMoney(Number(o.discountAmount || 0), currency)}`
              : ''
          }   |   GST (5%): ${pdfMoney(o.gstAmount, currency)}`,
          c.margin + c.contentW,
          c.y,
          { align: 'right' }
        );
        c.y += 5;
        c.doc.setFont('helvetica', 'bold');
        c.doc.setFontSize(10.5);
        c.doc.text(
          `Grand Total: ${pdfMoney(o.totalAmount, currency)}`,
          c.margin + c.contentW,
          c.y,
          { align: 'right' }
        );
        c.y += 5;
      }

      if (o.notes) {
        drawNoteBox(c, 'ORDER NOTES & SPECIAL INSTRUCTIONS', [o.notes]);
      }

      drawSignatures(c, [
        'Buyer / Party Confirmation',
        'Dispatch / Accounts Check',
        `For ${companyTitle} (Authorized Signatory)`,
      ]);
      break;
    }

    case 'packing_slip': {
      const { slip, copyMode, baleMovements } = voucher;
      const svgs = sourceContainer
        ? Array.from(sourceContainer.querySelectorAll('svg'))
        : [];
      const qrPngs: Array<string | null> = [];
      for (const svg of svgs) {
        if (svg.getAttribute('height') === '78' || svg.getAttribute('width') === '78') {
          qrPngs.push(await svgElementToPngDataUrl(svg));
        }
      }

      const copies: Array<'bale' | 'billing'> =
        copyMode === 'both' ? ['bale', 'billing'] : [copyMode];
      const delivery = getPackingSlipDeliveryInfo(slip, baleMovements);

      copies.forEach((variant, copyIdx) => {
        if (copyIdx > 0) {
          c.doc.addPage();
          c.y = c.margin;
        }
        const isBale = variant === 'bale';
        const omitRates = isBale || hidePrices;
        const qrPng = qrPngs[copyIdx] ?? qrPngs[0] ?? null;

        drawVoucherHeader(c, {
          bannerLeft: isBale
            ? 'COPY 1 - PACKED BALE CHALAN COPY'
            : hidePrices
              ? 'COPY 2 - BACKEND OFFICE / BILLING COPY (RATES HIDDEN)'
              : 'COPY 2 - BACKEND OFFICE / BILLING COPY',
          bannerRight: omitRates
            ? 'Quantity-only packing slip (Rates omitted)'
            : 'For backend office invoicing & accounts billing',
          companyTitle,
          docSubtitle: 'Bale Chalan / Packing Slip',
          rightMetaLines: [
            `Serial #: ${slip.serialNumber}`,
            slip.partySerialNumber ? `Party Seq #: ${slip.partySerialNumber}` : '',
            `Date: ${slip.date}`,
            slip.orderNumber ? `Order #: ${slip.orderNumber}` : '',
          ].filter(Boolean),
          qrPngDataUrl: qrPng,
          qrCaption: isBale ? 'Scan Bale' : 'Scan Billing',
        });

        drawTwoColMeta(
          c,
          [
            `Party: ${slip.partyName} (${slip.partyCode})`,
            `Booking Station: ${slip.bookingStation || '-'}`,
            `LR / Bilty #: ${slip.lrNumber || 'Pending'}`,
          ],
          [
            `Transport: ${slip.transport || '-'}`,
            `Total Bales: ${slip.baleCount}`,
            `Dispatch Status: ${delivery.label}`,
          ]
        );

        if (omitRates) {
          drawTable(
            c,
            [
              { header: 'SR', widthWeight: 0.6, align: 'left' },
              { header: 'Quality / Fabric', widthWeight: 3.4, align: 'left' },
              { header: 'Description / Shade', widthWeight: 3.0, align: 'left' },
              { header: 'Quantity', widthWeight: 1.4, align: 'right' },
              { header: 'Unit', widthWeight: 1.0, align: 'left' },
            ],
            slip.items.map((row, idx) => [
              String(row.sr || idx + 1),
              row.qualityName,
              row.itemDescription || '-',
              row.quantity.toLocaleString('en-IN'),
              row.unit,
            ]),
            [
              '',
              'Total Packed Quantity',
              '',
              slip.totalQuantity.toLocaleString('en-IN'),
              '',
            ]
          );
        } else {
          drawTable(
            c,
            [
              { header: 'SR', widthWeight: 0.5, align: 'left' },
              { header: 'Quality / Fabric', widthWeight: 2.6, align: 'left' },
              { header: 'Description', widthWeight: 2.2, align: 'left' },
              { header: 'Qty', widthWeight: 1.1, align: 'right' },
              { header: 'Unit', widthWeight: 0.8, align: 'left' },
              { header: 'Rate', widthWeight: 1.3, align: 'right' },
              { header: 'Amount', widthWeight: 1.5, align: 'right' },
            ],
            slip.items.map((row, idx) => [
              String(row.sr || idx + 1),
              row.qualityName,
              row.itemDescription || '-',
              row.quantity.toLocaleString('en-IN'),
              row.unit,
              pdfMoney(row.rate, currency),
              pdfMoney(row.total, currency),
            ]),
            [
              '',
              'Totals',
              '',
              slip.totalQuantity.toLocaleString('en-IN'),
              '',
              '',
              pdfMoney(slip.grandTotal, currency),
            ]
          );
        }

        if (slip.remarks) {
          drawNoteBox(c, 'PACKING & DISPATCH REMARKS', [slip.remarks]);
        }

        drawSignatures(c, [
          'Packed & Checked By',
          'Transporter / Receiver',
          `For ${companyTitle} (Authorized Signatory)`,
        ]);
      });
      break;
    }

    case 'purchase_order': {
      const { po, vendor, isVendorPortal } = voucher;
      drawVoucherHeader(c, {
        bannerLeft: `PURCHASE ORDER | ${GODOWN_LABELS[po.godown]}`,
        bannerRight: `STATUS: ${po.status.toUpperCase()}`,
        companyTitle,
        docSubtitle: 'Finished Textile Goods - Vendor Purchase Order',
        rightMetaLines: [
          `PO #: ${po.poNumber}`,
          `PO Date: ${po.poDate}`,
          `Expected Delivery: ${po.expectedDeliveryDate || 'As agreed'}`,
        ],
      });

      drawTwoColMeta(
        c,
        [
          `To Vendor: ${po.vendorName}${po.vendorCode ? ` (${po.vendorCode})` : ''}`,
          vendor?.marketOrCity ? `Market / City: ${vendor.marketOrCity}` : '',
          vendor?.gstin ? `GSTIN: ${vendor.gstin}` : '',
          vendor?.phone
            ? `Contact: ${vendor.contactName ? `${vendor.contactName} | ` : ''}${formatContactPhoneForRole(
                vendor.phone,
                ctx.role || 'client'
              )}`
            : '',
        ],
        [
          `Delivery Godown: ${GODOWN_LABELS[po.godown]}`,
          `Payment Terms: ${po.paymentTerms || 'Standard Market Terms'}`,
          po.salesOrderNumber
            ? `Sales Order Ref: ${po.salesOrderNumber}${
                !isVendorPortal && po.salesOrderPartyName
                  ? ` (${po.salesOrderPartyName})`
                  : ''
              }`
            : '',
        ]
      );

      drawTable(
        c,
        [
          { header: 'SR', widthWeight: 0.5, align: 'left' },
          { header: 'Quality', widthWeight: hidePrices ? 3.4 : 2.6, align: 'left' },
          { header: 'Description', widthWeight: hidePrices ? 3.1 : 2.3, align: 'left' },
          { header: 'Quantity', widthWeight: 1.4, align: 'right' },
          { header: 'Unit', widthWeight: 0.9, align: 'left' },
          ...(!hidePrices
            ? [
                { header: 'Rate', widthWeight: 1.3, align: 'right' as const },
                { header: 'Amount', widthWeight: 1.5, align: 'right' as const },
              ]
            : []),
        ],
        po.items.map((row, idx) => [
          String(row.sr || idx + 1),
          row.quality,
          row.description || '-',
          row.quantity.toLocaleString('en-IN'),
          row.unit,
          ...(!hidePrices ? [pdfMoney(row.rate, currency), pdfMoney(row.amount, currency)] : []),
        ]),
        [
          '',
          'Total Ordered Quantity',
          '',
          po.totalQuantity.toLocaleString('en-IN'),
          '',
          ...(!hidePrices ? ['Total', pdfMoney(po.totalAmount, currency)] : []),
        ]
      );

      drawNoteBox(c, 'DELIVERY & BILLING INSTRUCTIONS', [
        `1. Deliver goods strictly to ${GODOWN_LABELS[po.godown]} quoting PO# ${po.poNumber} on chalan & invoice.`,
        `2. Payment Terms: ${po.paymentTerms || 'As per agreed market terms'}.`,
        po.remarks ? `Remarks: ${po.remarks}` : '',
      ]);

      drawSignatures(c, [
        'Vendor Acceptance & Stamp',
        `For ${companyTitle} (Purchase Authorized Signatory)`,
      ]);
      break;
    }

    case 'purchase_chalan': {
      const { entry, vendor } = voucher;
      drawVoucherHeader(c, {
        bannerLeft: `PURCHASE INWARD CHALAN / GRN | ${GODOWN_LABELS[entry.godown]}`,
        bannerRight: `STATUS: ${entry.status.toUpperCase()}`,
        companyTitle,
        docSubtitle: 'Finished Textile Goods - Purchase & Godown Receipt',
        rightMetaLines: [
          `Entry #: ${entry.entryNumber}`,
          `Date: ${entry.purchaseDate}`,
          `Godown: ${GODOWN_LABELS[entry.godown]}`,
        ],
      });

      drawTwoColMeta(
        c,
        [
          `Vendor: ${entry.vendorName}${entry.vendorCode ? ` (${entry.vendorCode})` : ''}`,
          vendor?.marketOrCity ? `Market / City: ${vendor.marketOrCity}` : '',
          vendor?.gstin ? `GSTIN: ${vendor.gstin}` : '',
          vendor?.phone
            ? `Contact: ${vendor.contactName ? `${vendor.contactName} | ` : ''}${formatContactPhoneForRole(
                vendor.phone,
                ctx.role || 'client'
              )}`
            : '',
        ],
        [
          `Chalan No.: ${entry.chalanNumber}`,
          `Invoice No.: ${entry.invoiceNumber || 'Pending / External'}`,
          `Receiving Godown: ${entry.godown}`,
          entry.purchaseOrderNumber
            ? `Purchase Order #: ${entry.purchaseOrderNumber}`
            : '',
        ]
      );

      drawTable(
        c,
        [
          { header: 'SR', widthWeight: 0.5, align: 'left' },
          { header: 'Quality', widthWeight: hidePrices ? 3.4 : 2.6, align: 'left' },
          { header: 'Description', widthWeight: hidePrices ? 3.1 : 2.3, align: 'left' },
          { header: 'Quantity', widthWeight: 1.4, align: 'right' },
          { header: 'Unit', widthWeight: 0.9, align: 'left' },
          ...(!hidePrices
            ? [
                { header: 'Rate', widthWeight: 1.3, align: 'right' as const },
                { header: 'Amount', widthWeight: 1.5, align: 'right' as const },
              ]
            : []),
        ],
        entry.items.map((row, idx) => [
          String(row.sr || idx + 1),
          row.quality,
          row.description || '-',
          row.quantity.toLocaleString('en-IN'),
          row.unit,
          ...(!hidePrices ? [pdfMoney(row.rate, currency), pdfMoney(row.amount, currency)] : []),
        ]),
        [
          '',
          'Total Received Qty',
          '',
          entry.totalQuantity.toLocaleString('en-IN'),
          '',
          ...(!hidePrices ? ['Total', pdfMoney(entry.totalAmount, currency)] : []),
        ]
      );

      drawNoteBox(c, 'GODOWN GOODS RECEIPT & CHALAN FINALISATION', [
        `Goods Received By: ${entry.goodsReceivedBy || 'Pending'}   |   Finalised By: ${entry.finalisedBy || 'Pending'}`,
        entry.status === 'Finalised'
          ? `Finalised At: ${entry.finalisedAt || 'Verified'}`
          : 'Status: Draft - Pending Finalisation',
        entry.remarks ? `Remarks: ${entry.remarks}` : '',
      ]);

      drawSignatures(c, [
        'Vendor Representative',
        `Godown In-charge (${entry.godown})`,
        `For ${companyTitle} (Authorized Signatory)`,
      ]);
      break;
    }

    case 'pricelist': {
      const pl = voucher.pricelist;
      drawVoucherHeader(c, {
        bannerLeft: hidePrices
          ? `OFFICIAL QUALITY CATALOG (RATES HIDDEN) | ${pl.pricelistNumber}`
          : `OFFICIAL QUALITY RATE CARD | ${pl.pricelistNumber}`,
        bannerRight: `STATUS: ${pl.status.toUpperCase()}`,
        companyTitle,
        docSubtitle: hidePrices
          ? 'Official Quality Catalog (Rates Hidden)'
          : 'Official Textile Quality Rate Card / Pricelist',
        rightMetaLines: [
          pl.pricelistNumber,
          `Created: ${pl.createdDate}`,
          `Valid Until: ${pl.validUntil}`,
        ],
      });

      drawTwoColMeta(
        c,
        [
          `Pricelist Name: ${pl.name}`,
          `Tagged Party: ${
            pl.partyNames.length > 0
              ? pl.partyNames.join(', ')
              : 'General / Standard Rate Card'
          }`,
        ],
        [`Payment Terms: ${pl.paymentTerms}`, `Status: ${pl.status}`]
      );

      drawTable(
        c,
        [
          { header: 'SR', widthWeight: 0.5, align: 'left' },
          { header: 'Quality / Specification', widthWeight: hidePrices ? 4.4 : 3.8, align: 'left' },
          ...(!hidePrices ? [{ header: 'Rate', widthWeight: 1.6, align: 'right' as const }] : []),
          { header: 'Unit', widthWeight: 1.0, align: 'left' },
          { header: 'Remarks', widthWeight: hidePrices ? 3.4 : 2.8, align: 'left' },
        ],
        pl.items.map((row, idx) => [
          String(idx + 1),
          row.quality,
          ...(!hidePrices ? [pdfMoney(row.rate, currency)] : []),
          row.unit,
          row.remarks || '-',
        ])
      );

      if (pl.remarks) {
        drawNoteBox(c, 'TERMS & REMARKS', [pl.remarks]);
      }

      drawSignatures(c, [
        `Rates Valid Through: ${pl.validUntil} | Terms: ${pl.paymentTerms}`,
        `Authorized Signatory (${companyTitle})`,
      ]);
      break;
    }

    case 'balance_statement': {
      const { report, selectedParty, includeSettled } = voucher.payload;
      const today = new Date().toISOString().slice(0, 10);
      drawVoucherHeader(c, {
        bannerLeft: selectedParty
          ? `PARTYWISE BALANCE DUE STATEMENT | ${selectedParty.code}`
          : 'CONSOLIDATED PARTYWISE GOODS BALANCE DUE STATEMENT',
        bannerRight: `DATE: ${today}`,
        companyTitle,
        docSubtitle: selectedParty
          ? `${selectedParty.name} (${selectedParty.code})`
          : 'Consolidated Open Goods Ledger',
        rightMetaLines: [
          `Open Orders: ${report.totals.openOrderCount}`,
          `Scope: ${includeSettled ? 'All Confirmed Lines' : 'Pending Balance Only'}`,
          ...(!hidePrices
            ? [`Pending Value: ${pdfMoney(report.totals.pendingValue, currency)}`]
            : []),
        ],
      });

      drawTwoColMeta(
        c,
        [
          `Total Ordered Qty: ${report.totals.totalOrderedQty.toLocaleString('en-IN')}`,
          `Total Delivered Qty: ${report.totals.totalDeliveredQty.toLocaleString('en-IN')}`,
          selectedParty?.gstin ? `Party GSTIN: ${selectedParty.gstin}` : '',
        ],
        [
          `Net Balance Due Qty: ${report.totals.balanceDueQty.toLocaleString('en-IN')}`,
          ...(!hidePrices
            ? [`Pending Value: ${pdfMoney(report.totals.pendingValue, currency)}`]
            : []),
        ]
      );

      if (!selectedParty && report.partySummaries.length > 0) {
        drawTable(
          c,
          [
            { header: 'Party', widthWeight: hidePrices ? 3.4 : 2.8, align: 'left' },
            { header: 'Status', widthWeight: 1.1, align: 'left' },
            { header: 'Open SOs', widthWeight: 1.0, align: 'right' },
            { header: 'Ordered', widthWeight: 1.3, align: 'right' },
            { header: 'Delivered', widthWeight: 1.3, align: 'right' },
            { header: 'Balance Due', widthWeight: 1.3, align: 'right' },
            ...(!hidePrices
              ? [{ header: 'Pending Value', widthWeight: 1.7, align: 'right' as const }]
              : []),
          ],
          report.partySummaries.map((p) => [
            `${p.partyName} (${p.partyCode})`,
            p.accountStatus,
            String(p.openOrderCount),
            p.totalOrderedQty.toLocaleString('en-IN'),
            p.totalDeliveredQty.toLocaleString('en-IN'),
            p.balanceDueQty.toLocaleString('en-IN'),
            ...(!hidePrices ? [pdfMoney(p.pendingValue, currency)] : []),
          ])
        );
      }

      drawTable(
        c,
        [
          { header: 'SO #', widthWeight: 1.8, align: 'left' },
          { header: 'Date', widthWeight: 1.1, align: 'left' },
          ...(!selectedParty
            ? [{ header: 'Party', widthWeight: 2.0, align: 'left' as const }]
            : []),
          { header: 'Quality / Shade', widthWeight: hidePrices ? 3.4 : 2.8, align: 'left' },
          { header: 'Ordered', widthWeight: 1.2, align: 'right' },
          { header: 'Delivered', widthWeight: 1.2, align: 'right' },
          { header: 'Bal Due', widthWeight: 1.2, align: 'right' },
          ...(!hidePrices
            ? [{ header: 'Pending Value', widthWeight: 1.6, align: 'right' as const }]
            : []),
        ],
        report.lineRows.map((r) => [
          `${r.globalOrderNumber} / ${r.partyOrderNumber}`,
          r.orderDate,
          ...(!selectedParty ? [r.partyName] : []),
          `${r.qualityName} (${r.shade})`,
          `${r.orderedQty.toLocaleString('en-IN')} ${r.unit}`,
          `${r.deliveredQty.toLocaleString('en-IN')} ${r.unit}`,
          `${r.balanceDueQty.toLocaleString('en-IN')} ${r.unit}`,
          ...(!hidePrices ? [pdfMoney(r.pendingValue, currency)] : []),
        ])
      );

      drawSignatures(c, [
        'Accounts Verification',
        `For ${companyTitle} (Authorized Signatory)`,
      ]);
      break;
    }

    case 'daybook': {
      const { dateLabel, movements, transportFilter, supervisorFilter } =
        voucher.payload;
      const billed = movements.filter((m) => m.invoiceNumber.trim() !== '').length;
      drawVoucherHeader(c, {
        bannerLeft: 'BALE MOVEMENT DAYBOOK REPORT',
        bannerRight: `PERIOD: ${dateLabel}`,
        companyTitle,
        docSubtitle: 'Daily Godown & Dispatch Register',
        rightMetaLines: [
          `Total Bales: ${movements.length}`,
          `Invoiced: ${billed} | Pending: ${movements.length - billed}`,
          transportFilter && transportFilter !== 'ALL'
            ? `Transport: ${transportFilter}`
            : '',
          supervisorFilter && supervisorFilter !== 'ALL'
            ? `Supervisor: ${supervisorFilter}`
            : '',
        ].filter(Boolean),
      });

      drawTable(
        c,
        [
          { header: 'SR', widthWeight: 0.45, align: 'left' },
          { header: 'Date / Time', widthWeight: 1.2, align: 'left' },
          { header: 'Bale / Slip #', widthWeight: 1.4, align: 'left' },
          { header: 'Quality & Party', widthWeight: 2.5, align: 'left' },
          { header: 'Transport', widthWeight: 1.3, align: 'left' },
          { header: 'Carrier', widthWeight: 1.2, align: 'left' },
          { header: 'Supervisor', widthWeight: 1.1, align: 'left' },
          { header: 'Invoice #', widthWeight: 1.1, align: 'left' },
          { header: 'Status', widthWeight: 1.1, align: 'left' },
        ],
        movements.map((m, idx) => [
          String(idx + 1),
          `${m.movementDate}${m.movementTime ? ` ${m.movementTime}` : ''}`,
          `${m.baleNumber}${m.packingSlipNumber ? ` (${m.packingSlipNumber})` : ''}`,
          `${m.quality}${m.partyName ? ` - ${m.partyName}` : ''}`,
          m.transport || '-',
          m.carrier || '-',
          m.supervisor || '-',
          m.invoiceNumber || '-',
          m.status,
        ])
      );

      drawSignatures(c, [
        'Godown / Dispatch Supervisor',
        'Carrier / Tempo Receiver',
        `For ${companyTitle} (Authorized Signatory)`,
      ]);
      break;
    }

    case 'audit_pack': {
      const p = voucher.payload;
      drawVoucherHeader(c, {
        bannerLeft: 'STATUTORY & INTERNAL AUDIT TRAIL PACK',
        bannerRight: `RECORDS: ${p.entries.length}`,
        companyTitle,
        docSubtitle: 'Append-Only SHA-256 Hash-Chained Ledger Extract',
        rightMetaLines: [
          `Generated: ${new Date(p.generatedAtIso).toLocaleString('en-IN')}`,
          `Prepared By: ${p.generatedByName}`,
          p.integrityReport
            ? `Chain: ${p.integrityReport.status.toUpperCase()} (${p.integrityReport.verifiedCount}/${p.integrityReport.totalCount})`
            : 'Immutable Ledger Extract',
        ],
      });

      drawNoteBox(c, 'AUDIT EXTRACT SCOPE & ATTESTATION', [
        `Scope: ${p.scopeSummary}`,
        p.integrityReport
          ? `Integrity Check: ${p.integrityReport.status.toUpperCase()} — ${p.integrityReport.verifiedCount}/${p.integrityReport.totalCount} entries (${p.integrityReport.firstAuditNumber} to ${p.integrityReport.lastAuditNumber})`
          : 'Append-only Firestore security rules enforced.',
      ]);

      drawTable(
        c,
        [
          { header: 'Audit #', widthWeight: 1.0, align: 'left' },
          { header: 'Date / Time', widthWeight: 1.3, align: 'left' },
          { header: 'Actor & Role', widthWeight: 1.6, align: 'left' },
          { header: 'Module / Action', widthWeight: 1.5, align: 'left' },
          { header: 'Summary & Reason', widthWeight: 3.4, align: 'left' },
          { header: 'SHA-256', widthWeight: 1.1, align: 'left' },
        ],
        p.entries.map((e) => [
          e.auditNumber,
          e.createdAtIso ? new Date(e.createdAtIso).toLocaleString('en-IN') : '-',
          `${e.actorName} (${getRoleLabel(e.actorRole)})`,
          `${e.module} | ${getAuditActionLabel(e.action)}`,
          `${e.summary}${e.reason ? ` [Reason: ${e.reason}]` : ''}`,
          (e.entryHash || '').slice(0, 14),
        ])
      );

      drawSignatures(c, [
        `Prepared By: ${p.generatedByName}`,
        'Statutory / Internal Auditor',
        `For ${companyTitle} (Super Admin)`,
      ]);
      break;
    }

    case 'waiting_list': {
      const { waitingGroups, categoryLabel, searchText, strategy } = voucher;
      const strategyMeta = getDispatchStrategyMeta(strategy);
      const totalOrdered = waitingGroups.reduce(
        (sum, g) => sum + g.totalOrderedQty,
        0
      );
      const totalDispatched = waitingGroups.reduce(
        (sum, g) => sum + g.totalDispatchedQty,
        0
      );
      const totalPending = waitingGroups.reduce(
        (sum, g) => sum + g.totalPendingQty,
        0
      );
      const totalQueueRows = waitingGroups.reduce(
        (sum, g) => sum + g.entries.length,
        0
      );
      const todayLabel = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      drawVoucherHeader(c, {
        bannerLeft: `ITEMWISE WAITING LIST · ${strategyMeta.shortLabel.toUpperCase()} QUEUE`,
        bannerRight: `CATEGORY: ${(categoryLabel || 'ALL CATEGORIES').toUpperCase()}`,
        companyTitle,
        docSubtitle: `Pending Production & Dispatch Schedule (${strategyMeta.label})`,
        rightMetaLines: [
          `Date: ${todayLabel}`,
          `Queue Order: ${strategyMeta.label}`,
          `Waiting Qualities: ${waitingGroups.length} | Open Lines: ${totalQueueRows}`,
          `Total Pending: ${totalPending.toLocaleString('en-IN')} units`,
          searchText?.trim() ? `Search: ${searchText.trim()}` : '',
        ].filter(Boolean),
      });

      drawTable(
        c,
        [
          { header: '#', widthWeight: 0.45, align: 'left' },
          { header: 'ID / SKU', widthWeight: 1.0, align: 'left' },
          { header: 'Quality Name', widthWeight: 2.5, align: 'left' },
          { header: 'Category', widthWeight: 1.5, align: 'left' },
          { header: 'Parties', widthWeight: 0.75, align: 'right' },
          { header: 'Ordered', widthWeight: 1.2, align: 'right' },
          { header: 'Dispatched', widthWeight: 1.2, align: 'right' },
          { header: 'Waiting Bal', widthWeight: 1.25, align: 'right' },
          { header: '%', widthWeight: 0.65, align: 'right' },
        ],
        waitingGroups.map((g, idx) => [
          String(idx + 1),
          g.sku,
          g.itemName,
          g.category || 'Uncategorized',
          String(g.partyCount),
          `${g.totalOrderedQty.toLocaleString('en-IN')} ${g.unit}`,
          `${g.totalDispatchedQty.toLocaleString('en-IN')} ${g.unit}`,
          `${g.totalPendingQty.toLocaleString('en-IN')} ${g.unit}`,
          `${g.completionPct}%`,
        ]),
        [
          '',
          '',
          `TOTAL (${waitingGroups.length} ITEMS)`,
          '',
          '',
          totalOrdered.toLocaleString('en-IN'),
          totalDispatched.toLocaleString('en-IN'),
          totalPending.toLocaleString('en-IN'),
          '',
        ]
      );

      const queuePdfRows: string[][] = [];
      waitingGroups.forEach((g) => {
        g.entries.forEach((e, idx) => {
          queuePdfRows.push([
            `${g.itemName} (${g.sku})`,
            `#${idx + 1}`,
            `${e.globalOrderNumber} / ${e.partyOrderNumber}`,
            `${e.partyName} (${e.shade})${
              e.priority !== 'Normal' ? ` · ${e.priority}` : ''
            }`,
            `${e.orderDate}${e.dueDate ? ` | Due ${e.dueDate}` : ''}`,
            ...(!hidePrices
              ? [Number(e.rate) > 0 ? pdfMoney(e.rate, currency) : '-']
              : []),
            `${e.dispatchedQty.toLocaleString('en-IN')}/${e.orderedQty.toLocaleString('en-IN')}`,
            `${e.pendingQty.toLocaleString('en-IN')} ${e.unit}`,
          ]);
        });
      });

      if (queuePdfRows.length > 0) {
        drawNoteBox(
          c,
          `DETAILED ${strategyMeta.shortLabel.toUpperCase()} PARTY QUEUE BREAKDOWN`,
          [
            `Ordered by ${strategyMeta.label} across ${queuePdfRows.length} open sales order line${
              queuePdfRows.length === 1 ? '' : 's'
            }.`,
          ]
        );
        drawTable(
          c,
          [
            { header: 'Quality (ID)', widthWeight: 2.0, align: 'left' },
            { header: strategyMeta.queueBadge, widthWeight: 0.6, align: 'left' },
            { header: 'SO# / Party SO#', widthWeight: 1.45, align: 'left' },
            { header: 'Party & Shade', widthWeight: hidePrices ? 2.6 : 2.25, align: 'left' },
            { header: 'Order / Due', widthWeight: 1.5, align: 'left' },
            ...(!hidePrices
              ? [{ header: 'Rate', widthWeight: 0.85, align: 'right' as const }]
              : []),
            { header: 'Disp / Ord', widthWeight: 1.1, align: 'right' },
            { header: 'Pending', widthWeight: 1.2, align: 'right' },
          ],
          queuePdfRows
        );
      }

      drawSignatures(c, [
        'Prepared By',
        'Production / Dispatch Desk',
        `For ${companyTitle} (Authorized Signatory)`,
      ]);
      break;
    }
  }

  stampPageNumbers(c, companyTitle, `${meta.title} (${meta.refNumber})`);
  const blob = c.doc.output('blob');
  return { blob, filename: `${meta.filenameBase}${hidePrices ? '-qty-only' : ''}.pdf` };
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadVoucherPdf(
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext,
  options: VoucherPrintOptions,
  sourceContainer?: HTMLElement | null
): Promise<string> {
  const { blob, filename } = await generateVoucherPdfBlob(
    voucher,
    ctx,
    options,
    sourceContainer
  );
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Downloads a self-contained, printer-friendly HTML snapshot of the exact
 * rendered voucher (including inline QRCodeSVG vectors & @page margins).
 */
export function downloadVoucherHtml(
  sourceEl: HTMLElement | null,
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext,
  options: VoucherPrintOptions
): string | null {
  if (!sourceEl) return null;
  const meta = getVoucherMeta(voucher);
  const pageRule =
    options.paperFormat === 'thermal-80mm'
      ? '@page { size: 80mm auto; margin: 2mm; }'
      : options.paperFormat === 'thermal-58mm'
        ? '@page { size: 58mm auto; margin: 2mm; }'
        : options.paperFormat === 'a4-landscape'
          ? '@page { size: A4 landscape; margin: 10mm; }'
          : options.paperFormat === 'a5-portrait'
            ? '@page { size: A5 portrait; margin: 8mm; }'
            : '@page { size: A4 portrait; margin: 10mm; }';

  // Gather active document stylesheet rules so the exported file renders identically offline
  const styleTexts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = Array.from(sheet.cssRules || []);
      styleTexts.push(rules.map((r) => r.cssText).join('\n'));
    } catch {
      // Cross-origin stylesheet (e.g. Google Fonts) — skip safely
    }
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${meta.title} — ${meta.refNumber} | ${ctx.companyTitle}</title>
  <style>
    ${styleTexts.join('\n')}
    ${pageRule}
    body { background: #EDF1F8; margin: 0; padding: 20px; color: #0f172a; font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; }
    .standalone-bar { max-width: 900px; margin: 0 auto 14px; display: flex; justify-content: space-between; align-items: center; background: #1B2A5E; color: #fff; padding: 10px 16px; border-radius: 4px; font-size: 12px; }
    .standalone-bar button { background: #C8102E; color: #1B2A5E; border: none; padding: 6px 14px; font-weight: 600; border-radius: 3px; cursor: pointer; }
    .standalone-sheet { background: #fff; margin: 0 auto; }
    @media print {
      body { background: #fff !important; padding: 0 !important; }
      .standalone-bar { display: none !important; }
      thead { display: table-header-group; }
      tr, .voucher-keep-together { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body class="${options.inkSaver ? 'voucher-ink-saver' : ''}">
  <div class="standalone-bar">
    <span><strong>${ctx.companyTitle}</strong> · ${meta.title} (${meta.refNumber})</span>
    <button type="button" onclick="window.print()">Print / Save PDF</button>
  </div>
  <div class="standalone-sheet">${sourceEl.innerHTML}</div>
</body>
</html>`;

  const filename = `${meta.filenameBase}${ctx.hidePrices ? '-qty-only' : ''}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function shareVoucherSmart(
  voucher: ActiveVoucherPayload,
  ctx: VoucherExportContext,
  options: VoucherPrintOptions,
  sourceContainer?: HTMLElement | null
): Promise<'shared-pdf' | 'shared-text' | 'copied'> {
  const meta = getVoucherMeta(voucher);
  const text = buildVoucherShareText(voucher, ctx);
  const title = `${ctx.companyTitle} — ${meta.title} (${meta.refNumber})`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const { blob, filename } = await generateVoucherPdfBlob(
        voucher,
        ctx,
        options,
        sourceContainer
      );
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ title, text, files: [file] });
        return 'shared-pdf';
      }
      await navigator.share({ title, text });
      return 'shared-text';
    } catch (err) {
      // If user dismissed native share dialog, do not overwrite clipboard silently
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared-text';
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
  return 'copied';
}
