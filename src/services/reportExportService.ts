import * as XLSX from 'xlsx';
import {
  CurrencyCode,
  formatMoney,
  OrderStatus,
  PackingSlip,
  Party,
  PartyAccountStatus,
  SalesOrder,
  AutoAllocationStrategy,
  getDispatchStrategyMeta,
  WaitingItemGroup,
} from '../types';

export interface BalanceDueLineRow {
  orderId: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  orderDate: string;
  dueDate: string;
  orderStatus: OrderStatus;
  partyId: string;
  partyName: string;
  partyCode: string;
  partyStatus: PartyAccountStatus;
  qualityName: string;
  sku: string;
  shade: string;
  unit: string;
  orderedQty: number;
  deliveredQty: number;
  balanceDueQty: number;
  rate: number;
  pendingValue: number;
}

export interface PartyBalanceSummaryRow {
  partyId: string;
  partyName: string;
  partyCode: string;
  city: string;
  accountStatus: PartyAccountStatus;
  orderCount: number;
  openOrderCount: number;
  totalOrderedQty: number;
  totalDeliveredQty: number;
  balanceDueQty: number;
  pendingValue: number;
  fulfillmentPct: number;
}

export interface PartyBalanceReport {
  partySummaries: PartyBalanceSummaryRow[];
  lineRows: BalanceDueLineRow[];
  totals: {
    partyCount: number;
    openOrderCount: number;
    totalOrderedQty: number;
    totalDeliveredQty: number;
    balanceDueQty: number;
    pendingValue: number;
    fulfillmentPct: number;
  };
}

export function buildPartyBalanceReport(
  parties: Party[],
  orders: SalesOrder[],
  options?: {
    partyId?: string;
    includeSettled?: boolean;
    search?: string;
  }
): PartyBalanceReport {
  const targetPartyId = options?.partyId && options.partyId !== 'ALL' ? options.partyId : null;
  const includeSettled = Boolean(options?.includeSettled);
  const queryText = (options?.search || '').trim().toLowerCase();

  const partyById = new Map<string, Party>();
  parties.forEach((p) => partyById.set(p.id, p));

  const summaryMap = new Map<string, PartyBalanceSummaryRow>();
  const partyOrderSets = new Map<string, { all: Set<string>; open: Set<string> }>();
  const lineRows: BalanceDueLineRow[] = [];

  const relevantOrders = orders
    .filter((o) => o.status !== 'Cancelled' && o.status !== 'Draft')
    .filter((o) => (!targetPartyId ? true : o.partyId === targetPartyId))
    .sort((a, b) => a.orderDate.localeCompare(b.orderDate));

  for (const order of relevantOrders) {
    const party = partyById.get(order.partyId);
    const partyStatus: PartyAccountStatus = party?.accountStatus || 'Active';
    const partyName = party?.name || order.partyName;
    const partyCode = party?.code || order.partyCode;
    const city = party?.city || '';

    for (const line of order.lineItems) {
      const orderedQty = Math.max(0, Number(line.orderedQty) || 0);
      const deliveredQty = Math.min(
        orderedQty,
        Math.max(0, Number(line.dispatchedQty) || 0)
      );
      const balanceDueQty = order.toleranceClosed
        ? 0
        : Math.max(0, Math.round((orderedQty - deliveredQty) * 100) / 100);
      const rate = Math.max(0, Number(line.rate) || 0);
      const pendingValue = Math.round(balanceDueQty * rate);

      if (!includeSettled && balanceDueQty <= 0) {
        continue;
      }

      if (queryText) {
        const hay = [
          order.globalOrderNumber,
          order.partyOrderNumber,
          order.poRef,
          partyName,
          partyCode,
          line.itemName,
          line.sku,
          line.shade,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(queryText)) continue;
      }

      lineRows.push({
        orderId: order.id,
        globalOrderNumber: order.globalOrderNumber,
        partyOrderNumber: order.partyOrderNumber,
        orderDate: order.orderDate,
        dueDate: order.dueDate,
        orderStatus: order.status,
        partyId: order.partyId,
        partyName,
        partyCode,
        partyStatus,
        qualityName: line.itemName,
        sku: line.sku,
        shade: line.shade || 'Standard',
        unit: line.unit || 'Mtr',
        orderedQty,
        deliveredQty,
        balanceDueQty,
        rate,
        pendingValue,
      });

      let summary = summaryMap.get(order.partyId);
      if (!summary) {
        summary = {
          partyId: order.partyId,
          partyName,
          partyCode,
          city,
          accountStatus: partyStatus,
          orderCount: 0,
          openOrderCount: 0,
          totalOrderedQty: 0,
          totalDeliveredQty: 0,
          balanceDueQty: 0,
          pendingValue: 0,
          fulfillmentPct: 0,
        };
        summaryMap.set(order.partyId, summary);
      }

      let orderSet = partyOrderSets.get(order.partyId);
      if (!orderSet) {
        orderSet = { all: new Set<string>(), open: new Set<string>() };
        partyOrderSets.set(order.partyId, orderSet);
      }
      orderSet.all.add(order.id);
      if (balanceDueQty > 0) {
        orderSet.open.add(order.id);
      }

      summary.totalOrderedQty += orderedQty;
      summary.totalDeliveredQty += deliveredQty;
      summary.balanceDueQty =
        Math.round((summary.balanceDueQty + balanceDueQty) * 100) / 100;
      summary.pendingValue += pendingValue;
    }
  }

  const partySummaries = Array.from(summaryMap.values())
    .map((s) => {
      const sets = partyOrderSets.get(s.partyId);
      const fulfillmentPct =
        s.totalOrderedQty > 0
          ? Math.min(100, Math.round((s.totalDeliveredQty / s.totalOrderedQty) * 100))
          : 100;
      return {
        ...s,
        orderCount: sets?.all.size || 0,
        openOrderCount: sets?.open.size || 0,
        fulfillmentPct,
      };
    })
    .sort((a, b) => b.balanceDueQty - a.balanceDueQty || b.pendingValue - a.pendingValue);

  const totalOrderedQty = partySummaries.reduce((s, p) => s + p.totalOrderedQty, 0);
  const totalDeliveredQty = partySummaries.reduce((s, p) => s + p.totalDeliveredQty, 0);
  const balanceDueQty =
    Math.round(
      partySummaries.reduce((s, p) => s + p.balanceDueQty, 0) * 100
    ) / 100;
  const pendingValue = partySummaries.reduce((s, p) => s + p.pendingValue, 0);
  const openOrderCount = partySummaries.reduce((s, p) => s + p.openOrderCount, 0);
  const fulfillmentPct =
    totalOrderedQty > 0
      ? Math.min(100, Math.round((totalDeliveredQty / totalOrderedQty) * 100))
      : 100;

  return {
    partySummaries,
    lineRows,
    totals: {
      partyCount: partySummaries.length,
      openOrderCount,
      totalOrderedQty,
      totalDeliveredQty,
      balanceDueQty,
      pendingValue,
      fulfillmentPct,
    },
  };
}

function autoFitColumns(rows: Record<string, unknown>[]): XLSX.ColInfo[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let maxLen = key.length;
    for (const row of rows) {
      const val = row[key];
      const str = val === null || val === undefined ? '' : String(val);
      if (str.length > maxLen) maxLen = str.length;
    }
    return { wch: Math.min(44, Math.max(10, maxLen + 3)) };
  });
}

function makeSafeFilenamePart(label: string): string {
  return (label || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}

export function exportPartyBalanceDueExcel(
  report: PartyBalanceReport,
  currency: CurrencyCode,
  companyTitle: string,
  selectedPartyName?: string,
  options?: { hidePrices?: boolean }
): void {
  const hidePrices = Boolean(options?.hidePrices);
  const wb = XLSX.utils.book_new();
  const today = new Date().toISOString().slice(0, 10);

  const summaryRows: Array<Record<string, string | number>> =
    report.partySummaries.map((p) => {
      const base: Record<string, string | number> = {
        'Party Name': p.partyName,
        'Party Code': p.partyCode,
        City: p.city || '—',
        'Account Status': p.accountStatus,
        'Open Orders': p.openOrderCount,
        'Ordered Qty': p.totalOrderedQty,
        'Delivered Qty': p.totalDeliveredQty,
        'Balance Due Qty': p.balanceDueQty,
        'Fulfillment %': `${p.fulfillmentPct}%`,
      };
      if (!hidePrices) {
        base[`Pending Value (${currency})`] = p.pendingValue;
      }
      return base;
    });

  if (summaryRows.length > 0) {
    const totalRow: Record<string, string | number> = {
      'Party Name': 'GRAND TOTAL',
      'Party Code': `${report.totals.partyCount} Parties`,
      City: '',
      'Account Status': '',
      'Open Orders': report.totals.openOrderCount,
      'Ordered Qty': report.totals.totalOrderedQty,
      'Delivered Qty': report.totals.totalDeliveredQty,
      'Balance Due Qty': report.totals.balanceDueQty,
      'Fulfillment %': `${report.totals.fulfillmentPct}%`,
    };
    if (!hidePrices) {
      totalRow[`Pending Value (${currency})`] = report.totals.pendingValue;
    }
    summaryRows.push(totalRow);
  }

  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length > 0
      ? summaryRows
      : [{ Info: `No balance due records as of ${today}` }]
  );
  wsSummary['!cols'] = autoFitColumns(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Party Summary');

  const detailRows = report.lineRows.map((r) => {
    const base: Record<string, string | number> = {
      'Party Name': r.partyName,
      'Party Code': r.partyCode,
      'Account Status': r.partyStatus,
      'Global SO#': r.globalOrderNumber,
      'Partywise SO#': r.partyOrderNumber,
      'Order Date': r.orderDate,
      'Due Date': r.dueDate || '—',
      'Order Status': r.orderStatus,
      'Item ID / SKU': r.sku,
      'Quality Name': r.qualityName,
      Shade: r.shade,
      Unit: r.unit,
      'Ordered Qty': r.orderedQty,
      'Delivered Qty': r.deliveredQty,
      'Balance Due Qty': r.balanceDueQty,
    };
    if (!hidePrices) {
      base[`Rate (${currency})`] = r.rate;
      base[`Pending Value (${currency})`] = r.pendingValue;
    }
    return base;
  });

  const wsDetail = XLSX.utils.json_to_sheet(
    detailRows.length > 0
      ? detailRows
      : [{ Info: `No line-item balance due entries as of ${today}` }]
  );
  wsDetail['!cols'] = autoFitColumns(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Line-Item Balance Due');

  const prefix = makeSafeFilenamePart(companyTitle);
  const scope = selectedPartyName
    ? makeSafeFilenamePart(selectedPartyName)
    : 'all-parties';
  const suffix = hidePrices ? '-qty-only' : '';
  XLSX.writeFile(wb, `${prefix}-balance-due-${scope}-${today}${suffix}.xlsx`);
}

export function exportOrdersExcel(
  orders: SalesOrder[],
  currency: CurrencyCode,
  companyTitle: string,
  options?: { hidePrices?: boolean }
): void {
  const hidePrices = Boolean(options?.hidePrices);
  const wb = XLSX.utils.book_new();
  const today = new Date().toISOString().slice(0, 10);

  const orderRows = orders.map((o) => {
    const balanceDue =
      o.status === 'Cancelled' || o.toleranceClosed
        ? 0
        : Math.max(0, o.totalOrderedQty - o.totalDispatchedQty);
    const base: Record<string, string | number> = {
      'Global SO#': o.globalOrderNumber,
      'Partywise SO#': o.partyOrderNumber,
      'Agent Serial#': o.agentOrderNumber || '—',
      'Order Date': o.orderDate,
      'Due Date': o.dueDate || '—',
      Party: o.partyName,
      'Party Code': o.partyCode,
      Agent: o.submittedByAgentName || o.agentName || '—',
      'PO Ref': o.poRef || '—',
      Status: o.status,
      'Ordered Qty': o.totalOrderedQty,
      'Delivered Qty': o.totalDispatchedQty,
      'Balance Due Qty': balanceDue,
      Transporter: o.transport || '—',
      'Invoice #': o.invoiceNumber || '—',
      'LR #': o.lrNumber || '—',
      Bales: o.baleCount || 0,
    };
    if (!hidePrices) {
      base[`Total Amount (${currency})`] = o.totalAmount;
    }
    return base;
  });

  const wsOrders = XLSX.utils.json_to_sheet(
    orderRows.length > 0 ? orderRows : [{ Info: 'No sales orders to export' }]
  );
  wsOrders['!cols'] = autoFitColumns(orderRows);
  XLSX.utils.book_append_sheet(wb, wsOrders, 'Sales Orders');

  const lineRows: Record<string, unknown>[] = [];
  orders.forEach((o) => {
    o.lineItems.forEach((l) => {
      const balDue =
        o.status === 'Cancelled' || o.toleranceClosed
          ? 0
          : Math.max(0, l.orderedQty - l.dispatchedQty);
      const base: Record<string, unknown> = {
        'Global SO#': o.globalOrderNumber,
        'Partywise SO#': o.partyOrderNumber,
        Party: o.partyName,
        'Order Status': o.status,
        'Item ID / SKU': l.sku,
        'Quality Name': l.itemName,
        Shade: l.shade,
        Unit: l.unit,
        'Ordered Qty': l.orderedQty,
        'Delivered Qty': l.dispatchedQty,
        'Balance Due Qty': balDue,
      };
      if (!hidePrices) {
        base[`Rate (${currency})`] = l.rate;
        base[`Line Amount (${currency})`] = l.amount;
      }
      lineRows.push(base);
    });
  });

  const wsLines = XLSX.utils.json_to_sheet(
    lineRows.length > 0 ? lineRows : [{ Info: 'No order line items' }]
  );
  wsLines['!cols'] = autoFitColumns(lineRows);
  XLSX.utils.book_append_sheet(wb, wsLines, 'Order Line Items');

  const prefix = makeSafeFilenamePart(companyTitle);
  const suffix = hidePrices ? '-qty-only' : '';
  XLSX.writeFile(wb, `${prefix}-sales-orders-${today}${suffix}.xlsx`);
}

export function exportWaitingListExcel(
  waitingGroups: WaitingItemGroup[],
  companyTitle: string,
  strategy: AutoAllocationStrategy = 'auto_fifo',
  options?: { hidePrices?: boolean }
): void {
  const hidePrices = Boolean(options?.hidePrices);
  const wb = XLSX.utils.book_new();
  const today = new Date().toISOString().slice(0, 10);
  const strategyMeta = getDispatchStrategyMeta(strategy);
  const rankHeader = `${strategyMeta.queueBadge} #`;

  const groupRows = waitingGroups.map((g) => ({
    'Item ID / SKU': g.sku,
    'Quality Name': g.itemName,
    Category: g.category || 'Uncategorized',
    Unit: g.unit,
    'Parties Waiting': g.partyCount,
    'Ordered Qty': g.totalOrderedQty,
    'Dispatched Qty': g.totalDispatchedQty,
    'Waiting Balance Qty': g.totalPendingQty,
    'Completion %': `${g.completionPct}%`,
  }));

  const wsGroups = XLSX.utils.json_to_sheet(
    groupRows.length > 0 ? groupRows : [{ Info: 'No waiting items pending' }]
  );
  wsGroups['!cols'] = autoFitColumns(groupRows);
  XLSX.utils.book_append_sheet(wb, wsGroups, 'Item Summary');

  const queueRows: Record<string, unknown>[] = [];
  waitingGroups.forEach((g) => {
    g.entries.forEach((e, idx) => {
      const base: Record<string, unknown> = {
        'Quality Name': g.itemName,
        'Item ID / SKU': g.sku,
        Category: g.category || 'Uncategorized',
        [rankHeader]: idx + 1,
        'Global SO#': e.globalOrderNumber,
        'Partywise SO#': e.partyOrderNumber,
        Party: e.partyName,
        Shade: e.shade,
        'Order Date': e.orderDate,
        'Due Date': e.dueDate || '—',
        Priority: e.priority,
      };
      if (!hidePrices) {
        base.Rate = e.rate || 0;
      }
      base.Unit = e.unit;
      base['Ordered Qty'] = e.orderedQty;
      base['Dispatched Qty'] = e.dispatchedQty;
      base['Balance Due Qty'] = e.pendingQty;
      queueRows.push(base);
    });
  });

  const wsQueue = XLSX.utils.json_to_sheet(
    queueRows.length > 0 ? queueRows : [{ Info: 'No queue entries' }]
  );
  wsQueue['!cols'] = autoFitColumns(queueRows);
  XLSX.utils.book_append_sheet(
    wb,
    wsQueue,
    `${strategyMeta.queueBadge} Party Queue`.slice(0, 31)
  );

  const prefix = makeSafeFilenamePart(companyTitle);
  const suffix = hidePrices ? '-qty-only' : '';
  XLSX.writeFile(wb, `${prefix}-waiting-list-${today}${suffix}.xlsx`);
}

export function exportWaitingListCSV(
  waitingGroups: WaitingItemGroup[],
  companyTitle: string,
  strategy: AutoAllocationStrategy = 'auto_fifo',
  options?: { hidePrices?: boolean }
): void {
  const hidePrices = Boolean(options?.hidePrices);
  const today = new Date().toISOString().slice(0, 10);
  const strategyMeta = getDispatchStrategyMeta(strategy);
  const headers = hidePrices
    ? [
        'Item ID / SKU',
        'Quality Name',
        'Category',
        `${strategyMeta.queueBadge} #`,
        'Global SO#',
        'Partywise SO#',
        'Party',
        'Shade',
        'Order Date',
        'Due Date',
        'Priority',
        'Unit',
        'Ordered Qty',
        'Dispatched Qty',
        'Balance Due Qty',
      ]
    : [
        'Item ID / SKU',
        'Quality Name',
        'Category',
        `${strategyMeta.queueBadge} #`,
        'Global SO#',
        'Partywise SO#',
        'Party',
        'Shade',
        'Order Date',
        'Due Date',
        'Priority',
        'Rate',
        'Unit',
        'Ordered Qty',
        'Dispatched Qty',
        'Balance Due Qty',
      ];

  const escapeCsv = (val: string | number | undefined | null): string => {
    const s = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const rows: string[] = [];
  waitingGroups.forEach((g) => {
    g.entries.forEach((e, idx) => {
      const rowCols = hidePrices
        ? [
            escapeCsv(g.sku),
            escapeCsv(g.itemName),
            escapeCsv(g.category || 'Uncategorized'),
            idx + 1,
            escapeCsv(e.globalOrderNumber),
            escapeCsv(e.partyOrderNumber),
            escapeCsv(e.partyName),
            escapeCsv(e.shade),
            escapeCsv(e.orderDate),
            escapeCsv(e.dueDate || ''),
            escapeCsv(e.priority),
            escapeCsv(e.unit),
            e.orderedQty,
            e.dispatchedQty,
            e.pendingQty,
          ]
        : [
            escapeCsv(g.sku),
            escapeCsv(g.itemName),
            escapeCsv(g.category || 'Uncategorized'),
            idx + 1,
            escapeCsv(e.globalOrderNumber),
            escapeCsv(e.partyOrderNumber),
            escapeCsv(e.partyName),
            escapeCsv(e.shade),
            escapeCsv(e.orderDate),
            escapeCsv(e.dueDate || ''),
            escapeCsv(e.priority),
            e.rate || 0,
            escapeCsv(e.unit),
            e.orderedQty,
            e.dispatchedQty,
            e.pendingQty,
          ];
      rows.push(rowCols.join(','));
    });
  });

  const csv = [headers.map(escapeCsv).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const suffix = hidePrices ? '-qty-only' : '';
  a.download = `${makeSafeFilenamePart(companyTitle)}-waiting-list-${today}${suffix}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function buildPartyBalanceWhatsAppText(
  report: PartyBalanceReport,
  currency: CurrencyCode,
  companyTitle: string,
  selectedParty?: Party | null,
  options?: { hidePrices?: boolean }
): string {
  const hidePrices = Boolean(options?.hidePrices);
  const today = new Date().toISOString().slice(0, 10);
  const header = selectedParty
    ? `${companyTitle} — Balance Due Statement (${selectedParty.name} · ${selectedParty.code})`
    : `${companyTitle} — Consolidated Partywise Balance Due Report`;

  const summaryLine = hidePrices
    ? `Pending Orders: ${report.totals.openOrderCount} | Total Balance Due: ${report.totals.balanceDueQty.toLocaleString('en-IN')} units`
    : `Pending Orders: ${report.totals.openOrderCount} | Total Balance Due: ${report.totals.balanceDueQty.toLocaleString('en-IN')} units | Pending Value: ${formatMoney(report.totals.pendingValue, currency)}`;

  const lines: string[] = [header, `As of: ${today}`, summaryLine, ''];

  if (selectedParty) {
    report.lineRows.slice(0, 30).forEach((row) => {
      lines.push(
        `• ${row.globalOrderNumber} (${row.partyOrderNumber}) · ${row.qualityName} [${row.shade}] — Bal Due: ${row.balanceDueQty} ${row.unit} (Ord: ${row.orderedQty}, Del: ${row.deliveredQty})`
      );
    });
    if (report.lineRows.length > 30) {
      lines.push(`… +${report.lineRows.length - 30} more lines in full statement.`);
    }
  } else {
    report.partySummaries.slice(0, 25).forEach((p) => {
      lines.push(
        hidePrices
          ? `• ${p.partyName} (${p.partyCode}) [${p.accountStatus}] — ${p.openOrderCount} open SO · Bal Due: ${p.balanceDueQty.toLocaleString('en-IN')}`
          : `• ${p.partyName} (${p.partyCode}) [${p.accountStatus}] — ${p.openOrderCount} open SO · Bal Due: ${p.balanceDueQty.toLocaleString('en-IN')} · Est: ${formatMoney(p.pendingValue, currency)}`
      );
    });
    if (report.partySummaries.length > 25) {
      lines.push(`… +${report.partySummaries.length - 25} more parties.`);
    }
  }

  return lines.join('\n');
}

export function resolvePackingSlipFromQr(
  rawInput: string,
  packingSlips: PackingSlip[]
): { slip: PackingSlip | null; extractedToken: string } {
  const raw = (rawInput || '').trim();
  if (!raw) return { slip: null, extractedToken: '' };

  const candidates: string[] = [];

  // 1. Check URL query parameters (?ps=... or ?slip=...)
  try {
    if (/^https?:\/\//i.test(raw) || raw.includes('?ps=') || raw.includes('?slip=')) {
      const normalizedUrl = /^https?:\/\//i.test(raw) ? raw : `https://local.host/${raw.replace(/^\/+/, '')}`;
      const url = new URL(normalizedUrl);
      const psParam = url.searchParams.get('ps') || url.searchParams.get('slip');
      if (psParam) candidates.push(psParam.trim());
    }
  } catch {
    // ignore URL parse error
  }

  // 2. Check structured text lines (`Serial: PS-1001 | Party Seq: RYMD-PS-01`)
  const serialLineMatch = raw.match(/Serial:\s*([^\s|\n]+)/i);
  if (serialLineMatch?.[1]) {
    candidates.push(serialLineMatch[1].trim());
  }
  const partySeqMatch = raw.match(/Party\s*Seq:\s*([^\s|\n]+)/i);
  if (partySeqMatch?.[1]) {
    candidates.push(partySeqMatch[1].trim());
  }

  // 3. Check `PS:PS-1001` prefix
  if (/^PS:/i.test(raw)) {
    candidates.push(raw.replace(/^PS:/i, '').trim());
  }

  // 4. Raw text itself (and first token before whitespace)
  candidates.push(raw);
  const firstToken = raw.split(/[\s|,]+/)[0]?.trim();
  if (firstToken && firstToken !== raw) {
    candidates.push(firstToken);
  }

  for (const token of candidates) {
    const clean = token.trim().toLowerCase();
    if (!clean) continue;
    const found = packingSlips.find(
      (s) =>
        s.id.toLowerCase() === clean ||
        s.serialNumber.toLowerCase() === clean ||
        (s.partySerialNumber || '').toLowerCase() === clean
    );
    if (found) {
      return { slip: found, extractedToken: token };
    }
  }

  // Partial fallback match when user types e.g. "1004" for "PS-1004"
  const lowerRaw = raw.toLowerCase();
  if (lowerRaw.length >= 3) {
    const partial = packingSlips.find(
      (s) =>
        s.serialNumber.toLowerCase().includes(lowerRaw) ||
        (s.partySerialNumber || '').toLowerCase().includes(lowerRaw)
    );
    if (partial) {
      return { slip: partial, extractedToken: raw };
    }
  }

  return { slip: null, extractedToken: candidates[0] || raw };
}
