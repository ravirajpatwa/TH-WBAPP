import {
  Agent,
  AttendanceRecord,
  BaleMovement,
  calcWholeBalesFromQty,
  CatalogItem,
  CurrencyCode,
  DutyAssignment,
  formatContactPhoneForRole,
  formatMoney,
  getItemBaleSizeForMode,
  getLocalIsoDate,
  LoomProductionLog,
  LoomRecord,
  ManufacturingUnitConfig,
  MasterRecord,
  normalizeBaleMovementStatus,
  normalizeTransportMode,
  PackingSlip,
  Party,
  PurchaseEntry,
  PurchaseOrder,
  ReportClauseState,
  ReportDatePreset,
  ReportDomainId,
  ReportFilterState,
  ReportId,
  SalesOrder,
  SupportTicket,
  Vendor,
  WaitingItemGroup,
  WarpBeam,
} from '../types';

export interface ReportDatasetBundle {
  orders: SalesOrder[];
  waitingGroups: WaitingItemGroup[];
  parties: Party[];
  agents: Agent[];
  items: CatalogItem[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  looms: LoomRecord[];
  loomProductionLogs: LoomProductionLog[];
  warpBeams: WarpBeam[];
  manufacturingUnits: ManufacturingUnitConfig[];
  vendors: Vendor[];
  purchases: PurchaseEntry[];
  purchaseOrders: PurchaseOrder[];
  attendanceRecords: AttendanceRecord[];
  dutyAssignments: DutyAssignment[];
  tickets: SupportTicket[];
  masterRecords: MasterRecord[];
  currency: CurrencyCode;
  canViewFullContactPhones: boolean;
}

export type ReportColumnFormat =
  | 'text'
  | 'mono'
  | 'date'
  | 'number'
  | 'decimal'
  | 'money'
  | 'percent'
  | 'status';

export interface ReportColumnDef {
  key: string;
  label: string;
  align?: 'left' | 'right';
  format?: ReportColumnFormat;
  summable?: boolean;
  averageInSubtotal?: boolean;
  widthHint?: string;
}

export interface ReportFilterFieldDef {
  key: string;
  label: string;
  rowField: string;
  multiValueField?: boolean; // when row value is an array of strings
}

export interface ReportSwitchDef {
  key: string;
  label: string;
  description: string;
  predicate: (row: ReportRow) => boolean;
}

export interface ReportRangeDef {
  key: string;
  label: string;
  rowField: string;
  unitHint?: string;
}

export interface ReportGroupOption {
  key: string;
  label: string;
}

export interface ReportChartMetricDef {
  key: string;
  label: string;
  format: 'money' | 'number' | 'decimal' | 'percent';
  aggregator: 'sum' | 'count' | 'avg';
  rowField?: string;
}

export interface ReportKpiDef {
  key: string;
  label: string;
  sublabel?: string;
  format: 'money' | 'number' | 'decimal' | 'percent';
  tone?: 'neutral' | 'emerald' | 'amber' | 'crimson' | 'bronze';
  compute: (rows: ReportRow[]) => number;
}

export interface ReportCatalogItem {
  id: ReportId;
  domain: ReportDomainId;
  title: string;
  shortTitle: string;
  description: string;
  dateFieldLabel: string;
  defaultSortKey: string;
  defaultSortDir: 'asc' | 'desc';
  defaultGroupBy: string;
  defaultChartMetricKey: string;
  columns: ReportColumnDef[];
  filterFields: ReportFilterFieldDef[];
  switches: ReportSwitchDef[];
  ranges: ReportRangeDef[];
  groupOptions: ReportGroupOption[];
  chartMetrics: ReportChartMetricDef[];
  kpis: ReportKpiDef[];
}

export interface ReportRow {
  id: string;
  dateIso: string; // YYYY-MM-DD for date filtering
  searchBlob: string;
  values: Record<string, string | number | boolean | string[]>;
}

export interface ReportGroupBucket {
  groupKey: string;
  groupLabel: string;
  rows: ReportRow[];
  subtotals: Record<string, number>;
  chartValue: number;
}

export interface ActiveConditionChip {
  id: string;
  kind: 'date' | 'search' | 'excludeText' | 'clause' | 'switch' | 'range';
  mode: 'include' | 'exclude' | 'neutral';
  label: string;
  detail: string;
  targetKey: string;
}

export interface ReportDomainMeta {
  id: ReportDomainId;
  label: string;
  shortLabel: string;
}

export const REPORT_DOMAINS: readonly ReportDomainMeta[] = [
  { id: 'sales', label: 'Sales & Ledger', shortLabel: 'Sales' },
  { id: 'dispatch', label: 'Dispatch & Bales', shortLabel: 'Dispatch' },
  { id: 'production', label: 'Production & Looms', shortLabel: 'Production' },
  { id: 'procurement', label: 'Procurement & POs', shortLabel: 'Procurement' },
  { id: 'workforce', label: 'Workforce & CRM', shortLabel: 'Workforce' },
] as const;

export const REPORT_DATE_PRESETS: readonly { value: ReportDatePreset; label: string }[] = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'last_7d', label: 'Last 7 Days' },
  { value: 'last_30d', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_quarter', label: 'This Quarter' },
  { value: 'this_fy', label: 'Financial Year' },
  { value: 'custom', label: 'Custom Range' },
] as const;

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function toIsoDate(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const clean = raw.trim();
    const match = clean.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
    const parsed = Date.parse(clean);
    if (!Number.isNaN(parsed)) return getLocalIsoDate(new Date(parsed));
    return '';
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return getLocalIsoDate(raw);
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const secs = Number((raw as { seconds?: unknown }).seconds);
    if (Number.isFinite(secs)) return getLocalIsoDate(new Date(secs * 1000));
  }
  return '';
}

function sumField(rows: ReportRow[], key: string): number {
  let total = 0;
  for (const r of rows) {
    total += num(r.values[key]);
  }
  return total;
}

function avgField(rows: ReportRow[], key: string): number {
  if (rows.length === 0) return 0;
  return sumField(rows, key) / rows.length;
}

export function resolveDateBounds(
  preset: ReportDatePreset,
  customFrom: string,
  customTo: string,
  todayIso: string = getLocalIsoDate()
): { from: string; to: string } {
  if (preset === 'all') return { from: '', to: '' };
  if (preset === 'custom') return { from: customFrom.trim(), to: customTo.trim() };

  const base = new Date(`${todayIso}T12:00:00`);
  const year = base.getFullYear();
  const month = base.getMonth(); // 0-indexed

  if (preset === 'today') return { from: todayIso, to: todayIso };

  if (preset === 'last_7d') {
    const d = new Date(base);
    d.setDate(d.getDate() - 6);
    return { from: getLocalIsoDate(d), to: todayIso };
  }

  if (preset === 'last_30d') {
    const d = new Date(base);
    d.setDate(d.getDate() - 29);
    return { from: getLocalIsoDate(d), to: todayIso };
  }

  if (preset === 'this_month') {
    const from = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    return { from, to: todayIso };
  }

  if (preset === 'last_month') {
    const start = new Date(year, month - 1, 1, 12);
    const end = new Date(year, month, 0, 12);
    return { from: getLocalIsoDate(start), to: getLocalIsoDate(end) };
  }

  if (preset === 'this_quarter') {
    const qStartMonth = Math.floor(month / 3) * 3;
    const start = new Date(year, qStartMonth, 1, 12);
    return { from: getLocalIsoDate(start), to: todayIso };
  }

  // Indian Financial Year (Apr 1 -> Mar 31)
  const fyStartYear = month >= 3 ? year : year - 1;
  return { from: `${fyStartYear}-04-01`, to: todayIso };
}

export const REPORT_CATALOG: readonly ReportCatalogItem[] = [
  // =========================================================================
  // 1. SALES, PENDING QUEUE & PARTY/AGENT LEDGER
  // =========================================================================
  {
    id: 'sales_orders',
    domain: 'sales',
    title: 'Sales Orders Register',
    shortTitle: 'Sales Orders',
    description:
      'Complete order book with fulfillment progress, pending quantities, transport, invoices, and overdue flags.',
    dateFieldLabel: 'Order Date',
    defaultSortKey: 'orderDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'none',
    defaultChartMetricKey: 'totalAmount',
    columns: [
      { key: 'orderNumber', label: 'Global SO#', format: 'mono' },
      { key: 'partyOrderNumber', label: 'Party SO#', format: 'mono' },
      { key: 'orderDate', label: 'Order Date', format: 'date' },
      { key: 'dueDate', label: 'Due Date', format: 'date' },
      { key: 'partyName', label: 'Party' },
      { key: 'city', label: 'City' },
      { key: 'agentName', label: 'Agent' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'priority', label: 'Priority' },
      { key: 'transport', label: 'Transport' },
      { key: 'orderedQty', label: 'Ordered', align: 'right', format: 'number', summable: true },
      { key: 'dispatchedQty', label: 'Dispatched', align: 'right', format: 'number', summable: true },
      { key: 'pendingQty', label: 'Pending', align: 'right', format: 'number', summable: true },
      { key: 'fulfillmentPct', label: 'Done %', align: 'right', format: 'percent', averageInSubtotal: true },
      { key: 'baleCount', label: 'Bales', align: 'right', format: 'number', summable: true },
      { key: 'totalAmount', label: 'Order Value', align: 'right', format: 'money', summable: true },
      { key: 'pendingValue', label: 'Pending Val', align: 'right', format: 'money', summable: true },
    ],
    filterFields: [
      { key: 'status', label: 'Status', rowField: 'status' },
      { key: 'partyName', label: 'Party', rowField: 'partyName' },
      { key: 'agentName', label: 'Agent', rowField: 'agentName' },
      { key: 'city', label: 'City', rowField: 'city' },
      { key: 'priority', label: 'Priority', rowField: 'priority' },
      { key: 'transport', label: 'Transport', rowField: 'transport' },
      { key: 'productionStage', label: 'Stage', rowField: 'productionStage' },
      { key: 'paymentTerms', label: 'Terms', rowField: 'paymentTerms' },
    ],
    switches: [
      {
        key: 'excludeCancelled',
        label: 'Exclude Cancelled',
        description: 'Hide cancelled sales orders',
        predicate: (r) => r.values.status !== 'Cancelled',
      },
      {
        key: 'excludeClosed',
        label: 'Exclude Closed',
        description: 'Hide already closed orders',
        predicate: (r) => r.values.status !== 'Closed',
      },
      {
        key: 'overdueOnly',
        label: 'Overdue Only',
        description: 'Due date passed with pending balance',
        predicate: (r) => Boolean(r.values.isOverdue),
      },
      {
        key: 'pendingOnly',
        label: 'Has Pending Qty',
        description: 'Pending quantity greater than 0',
        predicate: (r) => num(r.values.pendingQty) > 0,
      },
      {
        key: 'vipOrUrgent',
        label: 'VIP / Urgent Only',
        description: 'Only Urgent or VIP Dispatch priority',
        predicate: (r) => r.values.priority === 'Urgent' || r.values.priority === 'VIP Dispatch',
      },
    ],
    ranges: [
      { key: 'totalAmount', label: 'Order Value', rowField: 'totalAmount' },
      { key: 'pendingQty', label: 'Pending Qty', rowField: 'pendingQty' },
      { key: 'fulfillmentPct', label: 'Done %', rowField: 'fulfillmentPct', unitHint: '%' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping (Flat Register)' },
      { key: 'partyName', label: 'Group by Party' },
      { key: 'agentName', label: 'Group by Agent' },
      { key: 'city', label: 'Group by City' },
      { key: 'status', label: 'Group by Status' },
      { key: 'priority', label: 'Group by Priority' },
      { key: 'transport', label: 'Group by Transporter' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [
      { key: 'totalAmount', label: 'Order Value', format: 'money', aggregator: 'sum', rowField: 'totalAmount' },
      { key: 'pendingValue', label: 'Pending Value', format: 'money', aggregator: 'sum', rowField: 'pendingValue' },
      { key: 'pendingQty', label: 'Pending Qty', format: 'number', aggregator: 'sum', rowField: 'pendingQty' },
      { key: 'count', label: 'Order Count', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'count', label: 'Orders', format: 'number', compute: (rows) => rows.length },
      {
        key: 'totalValue',
        label: 'Total Booked Value',
        format: 'money',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'totalAmount'),
      },
      {
        key: 'pendingValue',
        label: 'Pending Dispatch Value',
        format: 'money',
        tone: 'amber',
        compute: (rows) => sumField(rows, 'pendingValue'),
      },
      {
        key: 'pendingQty',
        label: 'Pending Qty',
        format: 'number',
        compute: (rows) => sumField(rows, 'pendingQty'),
      },
      {
        key: 'overdue',
        label: 'Overdue Orders',
        format: 'number',
        tone: 'crimson',
        compute: (rows) => rows.filter((r) => Boolean(r.values.isOverdue)).length,
      },
    ],
  },

  {
    id: 'pending_queue',
    domain: 'sales',
    title: 'Pending Queue & Bales Report',
    shortTitle: 'Pending Queue',
    description:
      'Line-by-line unshipped backlog showing exact pending quantities, calculated pending bales, shades, and estimated pending value.',
    dateFieldLabel: 'Order Date',
    defaultSortKey: 'pendingQty',
    defaultSortDir: 'desc',
    defaultGroupBy: 'itemName',
    defaultChartMetricKey: 'pendingQty',
    columns: [
      { key: 'itemName', label: 'Quality / Item' },
      { key: 'sku', label: 'Code', format: 'mono' },
      { key: 'shade', label: 'Shade' },
      { key: 'orderNumber', label: 'Global SO#', format: 'mono' },
      { key: 'partyName', label: 'Party' },
      { key: 'city', label: 'City' },
      { key: 'agentName', label: 'Agent' },
      { key: 'dueDate', label: 'Due Date', format: 'date' },
      { key: 'priority', label: 'Priority' },
      { key: 'orderedQty', label: 'Ordered', align: 'right', format: 'number', summable: true },
      { key: 'dispatchedQty', label: 'Dispatched', align: 'right', format: 'number', summable: true },
      { key: 'pendingQty', label: 'Pending Qty', align: 'right', format: 'number', summable: true },
      { key: 'pendingBales', label: 'Pending Bales', align: 'right', format: 'decimal', summable: true },
      { key: 'unit', label: 'Unit' },
      { key: 'rate', label: 'Rate', align: 'right', format: 'money', averageInSubtotal: true },
      { key: 'pendingValue', label: 'Pending Val', align: 'right', format: 'money', summable: true },
    ],
    filterFields: [
      { key: 'itemName', label: 'Quality / Item', rowField: 'itemName' },
      { key: 'shade', label: 'Shade', rowField: 'shade' },
      { key: 'partyName', label: 'Party', rowField: 'partyName' },
      { key: 'agentName', label: 'Agent', rowField: 'agentName' },
      { key: 'city', label: 'City', rowField: 'city' },
      { key: 'priority', label: 'Priority', rowField: 'priority' },
      { key: 'unit', label: 'Unit', rowField: 'unit' },
      { key: 'transport', label: 'Transport', rowField: 'transport' },
    ],
    switches: [
      {
        key: 'overdueOnly',
        label: 'Overdue Due Date',
        description: 'Lines past their order due date',
        predicate: (r) => Boolean(r.values.isOverdue),
      },
      {
        key: 'vipOrUrgent',
        label: 'VIP / Urgent Only',
        description: 'High priority queue lines only',
        predicate: (r) => r.values.priority === 'Urgent' || r.values.priority === 'VIP Dispatch',
      },
      {
        key: 'fullBaleOnly',
        label: '≥ 1 Bale Pending',
        description: 'Show lines with at least 1 bale pending',
        predicate: (r) => num(r.values.pendingBales) >= 1,
      },
    ],
    ranges: [
      { key: 'pendingQty', label: 'Pending Qty', rowField: 'pendingQty' },
      { key: 'pendingBales', label: 'Pending Bales', rowField: 'pendingBales' },
      { key: 'pendingValue', label: 'Pending Value', rowField: 'pendingValue' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping (Line Items)' },
      { key: 'itemName', label: 'Group by Quality / Item' },
      { key: 'partyName', label: 'Group by Party' },
      { key: 'agentName', label: 'Group by Agent' },
      { key: 'city', label: 'Group by City' },
      { key: 'priority', label: 'Group by Priority' },
      { key: 'shade', label: 'Group by Shade' },
    ],
    chartMetrics: [
      { key: 'pendingQty', label: 'Pending Qty', format: 'number', aggregator: 'sum', rowField: 'pendingQty' },
      { key: 'pendingBales', label: 'Pending Bales', format: 'decimal', aggregator: 'sum', rowField: 'pendingBales' },
      { key: 'pendingValue', label: 'Pending Value', format: 'money', aggregator: 'sum', rowField: 'pendingValue' },
      { key: 'count', label: 'Pending Lines', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'lines', label: 'Pending Lines', format: 'number', compute: (rows) => rows.length },
      {
        key: 'pendingQty',
        label: 'Total Pending Qty',
        format: 'number',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'pendingQty'),
      },
      {
        key: 'pendingBales',
        label: 'Est. Pending Bales',
        format: 'decimal',
        tone: 'amber',
        compute: (rows) => sumField(rows, 'pendingBales'),
      },
      {
        key: 'pendingValue',
        label: 'Pending Backlog Value',
        format: 'money',
        compute: (rows) => sumField(rows, 'pendingValue'),
      },
      {
        key: 'overdueLines',
        label: 'Overdue Lines',
        format: 'number',
        tone: 'crimson',
        compute: (rows) => rows.filter((r) => Boolean(r.values.isOverdue)).length,
      },
    ],
  },

  {
    id: 'party_agent_ledger',
    domain: 'sales',
    title: 'Party & Agent Performance Ledger',
    shortTitle: 'Party / Agent Ledger',
    description:
      'Account-wise sales volume, pending dispatch balances, bales, packing slips, and CRM ticket load rolled up per buyer party and agent.',
    dateFieldLabel: 'Last Order Date',
    defaultSortKey: 'totalValue',
    defaultSortDir: 'desc',
    defaultGroupBy: 'agentName',
    defaultChartMetricKey: 'totalValue',
    columns: [
      { key: 'partyName', label: 'Party' },
      { key: 'partyCode', label: 'Code', format: 'mono' },
      { key: 'city', label: 'City' },
      { key: 'agentName', label: 'Agent' },
      { key: 'accountStatus', label: 'Status', format: 'status' },
      { key: 'phone', label: 'Phone', format: 'mono' },
      { key: 'orderCount', label: 'Orders', align: 'right', format: 'number', summable: true },
      { key: 'openOrderCount', label: 'Open', align: 'right', format: 'number', summable: true },
      { key: 'orderedQty', label: 'Ordered Qty', align: 'right', format: 'number', summable: true },
      { key: 'pendingQty', label: 'Pending Qty', align: 'right', format: 'number', summable: true },
      { key: 'fulfillmentPct', label: 'Done %', align: 'right', format: 'percent', averageInSubtotal: true },
      { key: 'slipCount', label: 'Slips', align: 'right', format: 'number', summable: true },
      { key: 'openTickets', label: 'Open Tkt', align: 'right', format: 'number', summable: true },
      { key: 'totalValue', label: 'Total Business', align: 'right', format: 'money', summable: true },
      { key: 'pendingValue', label: 'Pending Val', align: 'right', format: 'money', summable: true },
    ],
    filterFields: [
      { key: 'partyName', label: 'Party', rowField: 'partyName' },
      { key: 'agentName', label: 'Agent', rowField: 'agentName' },
      { key: 'city', label: 'City', rowField: 'city' },
      { key: 'accountStatus', label: 'Account Status', rowField: 'accountStatus' },
      { key: 'portalStatus', label: 'Portal Access', rowField: 'portalStatus' },
      { key: 'preferredTransport', label: 'Pref. Transport', rowField: 'preferredTransport' },
    ],
    switches: [
      {
        key: 'excludeZeroOrders',
        label: 'Exclude Zero-Order Parties',
        description: 'Hide parties with 0 booked orders',
        predicate: (r) => num(r.values.orderCount) > 0,
      },
      {
        key: 'hasPending',
        label: 'Has Pending Balance',
        description: 'Parties with open pending qty > 0',
        predicate: (r) => num(r.values.pendingQty) > 0,
      },
      {
        key: 'hasOpenTickets',
        label: 'Has Open Tickets',
        description: 'Parties with unresolved CRM tickets',
        predicate: (r) => num(r.values.openTickets) > 0,
      },
      {
        key: 'portalEnabledOnly',
        label: 'Portal Enabled Only',
        description: 'Client portal active accounts only',
        predicate: (r) => r.values.portalStatus === 'Active',
      },
    ],
    ranges: [
      { key: 'totalValue', label: 'Total Business', rowField: 'totalValue' },
      { key: 'pendingValue', label: 'Pending Val', rowField: 'pendingValue' },
      { key: 'orderCount', label: 'Orders', rowField: 'orderCount' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping (Per Party)' },
      { key: 'agentName', label: 'Group by Agent' },
      { key: 'city', label: 'Group by City' },
      { key: 'accountStatus', label: 'Group by Account Status' },
      { key: 'preferredTransport', label: 'Group by Transport' },
    ],
    chartMetrics: [
      { key: 'totalValue', label: 'Total Business', format: 'money', aggregator: 'sum', rowField: 'totalValue' },
      { key: 'pendingValue', label: 'Pending Value', format: 'money', aggregator: 'sum', rowField: 'pendingValue' },
      { key: 'orderCount', label: 'Total Orders', format: 'number', aggregator: 'sum', rowField: 'orderCount' },
      { key: 'count', label: 'Party Count', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'parties', label: 'Parties', format: 'number', compute: (rows) => rows.length },
      {
        key: 'totalValue',
        label: 'Total Business',
        format: 'money',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'totalValue'),
      },
      {
        key: 'pendingValue',
        label: 'Pending Value',
        format: 'money',
        tone: 'amber',
        compute: (rows) => sumField(rows, 'pendingValue'),
      },
      {
        key: 'orders',
        label: 'Orders',
        format: 'number',
        compute: (rows) => sumField(rows, 'orderCount'),
      },
      {
        key: 'openTickets',
        label: 'Open CRM Tickets',
        format: 'number',
        tone: 'crimson',
        compute: (rows) => sumField(rows, 'openTickets'),
      },
    ],
  },

  // =========================================================================
  // 2. DISPATCH, PACKING SLIPS & BALE MOVEMENTS
  // =========================================================================
  {
    id: 'packing_slips',
    domain: 'dispatch',
    title: 'Packing Slips & Bale Register',
    shortTitle: 'Packing Slips',
    description:
      'Complete dispatch register of bale chalans, transporters, LR numbers, supervisors, unallocated excess, and invoice totals.',
    dateFieldLabel: 'Slip Date',
    defaultSortKey: 'date',
    defaultSortDir: 'desc',
    defaultGroupBy: 'none',
    defaultChartMetricKey: 'grandTotal',
    columns: [
      { key: 'serialNumber', label: 'PS#', format: 'mono' },
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'orderNumber', label: 'Order#', format: 'mono' },
      { key: 'partyName', label: 'Party' },
      { key: 'agentName', label: 'Agent' },
      { key: 'qualitiesSummary', label: 'Qualities' },
      { key: 'transport', label: 'Transport' },
      { key: 'bookingStation', label: 'Station' },
      { key: 'lrNumber', label: 'LR No.', format: 'mono' },
      { key: 'packingSupervisor', label: 'Supervisor' },
      { key: 'baleCount', label: 'Bales', align: 'right', format: 'number', summable: true },
      { key: 'totalQuantity', label: 'Total Qty', align: 'right', format: 'number', summable: true },
      { key: 'unallocatedQty', label: 'Unalloc.', align: 'right', format: 'number', summable: true },
      { key: 'grandTotal', label: 'Grand Total', align: 'right', format: 'money', summable: true },
    ],
    filterFields: [
      { key: 'partyName', label: 'Party', rowField: 'partyName' },
      { key: 'agentName', label: 'Agent', rowField: 'agentName' },
      { key: 'transport', label: 'Transport', rowField: 'transport' },
      { key: 'bookingStation', label: 'Station', rowField: 'bookingStation' },
      { key: 'packingSupervisor', label: 'Supervisor', rowField: 'packingSupervisor' },
      { key: 'billingManager', label: 'Billing Mgr', rowField: 'billingManager' },
      { key: 'qualities', label: 'Quality', rowField: 'qualities', multiValueField: true },
    ],
    switches: [
      {
        key: 'missingLrOnly',
        label: 'Missing LR Only',
        description: 'Slips where LR number is not yet entered',
        predicate: (r) => !str(r.values.lrNumber) || str(r.values.lrNumber) === '—',
      },
      {
        key: 'hasUnallocated',
        label: 'Has Unallocated Excess',
        description: 'Slips with unallocated quantity > 0',
        predicate: (r) => num(r.values.unallocatedQty) > 0,
      },
      {
        key: 'multiBaleOnly',
        label: 'Multi-Bale (≥ 2)',
        description: 'Dispatches containing 2 or more bales',
        predicate: (r) => num(r.values.baleCount) >= 2,
      },
    ],
    ranges: [
      { key: 'baleCount', label: 'Bales', rowField: 'baleCount' },
      { key: 'totalQuantity', label: 'Total Qty', rowField: 'totalQuantity' },
      { key: 'grandTotal', label: 'Grand Total', rowField: 'grandTotal' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping' },
      { key: 'partyName', label: 'Group by Party' },
      { key: 'transport', label: 'Group by Transporter' },
      { key: 'bookingStation', label: 'Group by Booking Station' },
      { key: 'packingSupervisor', label: 'Group by Supervisor' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [
      { key: 'grandTotal', label: 'Dispatch Value', format: 'money', aggregator: 'sum', rowField: 'grandTotal' },
      { key: 'baleCount', label: 'Total Bales', format: 'number', aggregator: 'sum', rowField: 'baleCount' },
      { key: 'totalQuantity', label: 'Total Qty', format: 'number', aggregator: 'sum', rowField: 'totalQuantity' },
      { key: 'count', label: 'Slips Count', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'slips', label: 'Packing Slips', format: 'number', compute: (rows) => rows.length },
      {
        key: 'bales',
        label: 'Total Bales',
        format: 'number',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'baleCount'),
      },
      {
        key: 'qty',
        label: 'Dispatched Qty',
        format: 'number',
        compute: (rows) => sumField(rows, 'totalQuantity'),
      },
      {
        key: 'value',
        label: 'Dispatch Value',
        format: 'money',
        tone: 'emerald',
        compute: (rows) => sumField(rows, 'grandTotal'),
      },
      {
        key: 'missingLr',
        label: 'Pending LR',
        format: 'number',
        tone: 'amber',
        compute: (rows) =>
          rows.filter((r) => !str(r.values.lrNumber) || str(r.values.lrNumber) === '—').length,
      },
    ],
  },

  {
    id: 'bale_movements',
    domain: 'dispatch',
    title: 'Bale Movement & Transporter Daybook',
    shortTitle: 'Bale Movements',
    description:
      'Godown-to-transport tracking ledger for every physical bale with carrier, supervisor, GST invoice, and LR confirmation status.',
    dateFieldLabel: 'Movement Date',
    defaultSortKey: 'movementDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'status',
    defaultChartMetricKey: 'count',
    columns: [
      { key: 'baleNumber', label: 'Bale#', format: 'mono' },
      { key: 'movementDate', label: 'Date', format: 'date' },
      { key: 'status', label: 'Stage', format: 'status' },
      { key: 'partyName', label: 'Party' },
      { key: 'quality', label: 'Quality' },
      { key: 'transport', label: 'Transporter' },
      { key: 'carrier', label: 'Carrier' },
      { key: 'supervisor', label: 'Supervisor' },
      { key: 'packingSlipNumber', label: 'PS#', format: 'mono' },
      { key: 'orderNumber', label: 'Order#', format: 'mono' },
      { key: 'invoiceNumber', label: 'Invoice#', format: 'mono' },
      { key: 'lrNumber', label: 'LR No.', format: 'mono' },
    ],
    filterFields: [
      { key: 'status', label: 'Stage', rowField: 'status' },
      { key: 'partyName', label: 'Party', rowField: 'partyName' },
      { key: 'agentName', label: 'Agent', rowField: 'agentName' },
      { key: 'quality', label: 'Quality', rowField: 'quality' },
      { key: 'transport', label: 'Transporter', rowField: 'transport' },
      { key: 'carrier', label: 'Carrier', rowField: 'carrier' },
      { key: 'supervisor', label: 'Supervisor', rowField: 'supervisor' },
    ],
    switches: [
      {
        key: 'pendingLrOnly',
        label: 'Not Yet LR Received',
        description: 'Bales still in Godown or To Transport',
        predicate: (r) => r.values.status !== 'LR Received',
      },
      {
        key: 'inGodownOnly',
        label: 'In Godown Only',
        description: 'Bales awaiting carrier loading',
        predicate: (r) => r.values.status === 'In Godown',
      },
      {
        key: 'missingInvoice',
        label: 'Missing Invoice#',
        description: 'Bales without GST invoice number',
        predicate: (r) => !str(r.values.invoiceNumber) || str(r.values.invoiceNumber) === '—',
      },
    ],
    ranges: [],
    groupOptions: [
      { key: 'none', label: 'No Grouping' },
      { key: 'status', label: 'Group by Stage' },
      { key: 'transport', label: 'Group by Transporter' },
      { key: 'partyName', label: 'Group by Party' },
      { key: 'quality', label: 'Group by Quality' },
      { key: 'supervisor', label: 'Group by Supervisor' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [{ key: 'count', label: 'Bale Count', format: 'number', aggregator: 'count' }],
    kpis: [
      { key: 'total', label: 'Logged Bales', format: 'number', compute: (rows) => rows.length },
      {
        key: 'inGodown',
        label: 'In Godown',
        format: 'number',
        tone: 'amber',
        compute: (rows) => rows.filter((r) => r.values.status === 'In Godown').length,
      },
      {
        key: 'toTransport',
        label: 'To Transport',
        format: 'number',
        tone: 'bronze',
        compute: (rows) => rows.filter((r) => r.values.status === 'To Transport').length,
      },
      {
        key: 'lrReceived',
        label: 'LR Received',
        format: 'number',
        tone: 'emerald',
        compute: (rows) => rows.filter((r) => r.values.status === 'LR Received').length,
      },
    ],
  },

  // =========================================================================
  // 3. PRODUCTION, LOOM EFFICIENCY & WARP BEAMS
  // =========================================================================
  {
    id: 'loom_efficiency',
    domain: 'production',
    title: 'Loom Production & Efficiency Report',
    shortTitle: 'Loom Efficiency',
    description:
      'Shift-wise weaving output across manufacturing units, loom numbers, qualities, operators, supervisors, and downtime notes.',
    dateFieldLabel: 'Production Date',
    defaultSortKey: 'logDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'unit',
    defaultChartMetricKey: 'producedQty',
    columns: [
      { key: 'logDate', label: 'Date', format: 'date' },
      { key: 'shift', label: 'Shift' },
      { key: 'unit', label: 'Unit / House' },
      { key: 'loomNumber', label: 'Loom#', format: 'mono' },
      { key: 'loomStatus', label: 'Loom Status', format: 'status' },
      { key: 'runningQuality', label: 'Quality' },
      { key: 'beamNumber', label: 'Beam#', format: 'mono' },
      { key: 'operatorName', label: 'Operator' },
      { key: 'supervisorName', label: 'Supervisor' },
      { key: 'producedQty', label: 'Produced Qty', align: 'right', format: 'decimal', summable: true },
      { key: 'outputUnit', label: 'Unit' },
      { key: 'downtimeRemarks', label: 'Downtime / Note' },
    ],
    filterFields: [
      { key: 'unit', label: 'Unit / House', rowField: 'unit' },
      { key: 'shift', label: 'Shift', rowField: 'shift' },
      { key: 'loomNumber', label: 'Loom#', rowField: 'loomNumber' },
      { key: 'runningQuality', label: 'Quality', rowField: 'runningQuality' },
      { key: 'operatorName', label: 'Operator', rowField: 'operatorName' },
      { key: 'supervisorName', label: 'Supervisor', rowField: 'supervisorName' },
      { key: 'outputUnit', label: 'Output Unit', rowField: 'outputUnit' },
      { key: 'loomStatus', label: 'Loom Status', rowField: 'loomStatus' },
    ],
    switches: [
      {
        key: 'hasDowntime',
        label: 'Has Downtime Remarks',
        description: 'Logs that recorded machine stoppages or issues',
        predicate: (r) => Boolean(r.values.hasDowntime),
      },
      {
        key: 'excludeZero',
        label: 'Exclude Zero Output',
        description: 'Hide shift entries with 0 production',
        predicate: (r) => num(r.values.producedQty) > 0,
      },
      {
        key: 'runningLoomsOnly',
        label: 'Running Looms Only',
        description: 'Exclude halted/stopped looms',
        predicate: (r) => r.values.loomStatus === 'Running',
      },
    ],
    ranges: [{ key: 'producedQty', label: 'Produced Qty', rowField: 'producedQty' }],
    groupOptions: [
      { key: 'none', label: 'No Grouping (Shift Logs)' },
      { key: 'unit', label: 'Group by Unit / House' },
      { key: 'runningQuality', label: 'Group by Quality' },
      { key: 'loomNumber', label: 'Group by Loom#' },
      { key: 'operatorName', label: 'Group by Operator' },
      { key: 'shift', label: 'Group by Shift' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [
      { key: 'producedQty', label: 'Produced Qty', format: 'decimal', aggregator: 'sum', rowField: 'producedQty' },
      { key: 'avgQty', label: 'Avg / Shift', format: 'decimal', aggregator: 'avg', rowField: 'producedQty' },
      { key: 'count', label: 'Shift Logs', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'logs', label: 'Production Logs', format: 'number', compute: (rows) => rows.length },
      {
        key: 'totalProduced',
        label: 'Total Produced Qty',
        format: 'decimal',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'producedQty'),
      },
      {
        key: 'avgPerShift',
        label: 'Avg Output / Log',
        format: 'decimal',
        tone: 'emerald',
        compute: (rows) => avgField(rows, 'producedQty'),
      },
      {
        key: 'downtimeCount',
        label: 'Downtime Events',
        format: 'number',
        tone: 'crimson',
        compute: (rows) => rows.filter((r) => Boolean(r.values.hasDowntime)).length,
      },
    ],
  },

  {
    id: 'warp_beams',
    domain: 'production',
    title: 'Warp & Beam Inventory Report',
    shortTitle: 'Warp & Beams',
    description:
      'Beam stock, powerloom assignments, net yarn weights, warp lengths, reed space, and warper tracking across mill units.',
    dateFieldLabel: 'Beam Date',
    defaultSortKey: 'beamDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'status',
    defaultChartMetricKey: 'netWeight',
    columns: [
      { key: 'beamNumber', label: 'Beam#', format: 'mono' },
      { key: 'warpNumber', label: 'Warp#', format: 'mono' },
      { key: 'beamDate', label: 'Date', format: 'date' },
      { key: 'millUnit', label: 'Mill Unit' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'quality', label: 'Quality' },
      { key: 'yarnCount', label: 'Yarn Count' },
      { key: 'reedSpace', label: 'Reed Space' },
      { key: 'warperName', label: 'Warper' },
      { key: 'loomNumber', label: 'Loom#', format: 'mono' },
      { key: 'quantityPairs', label: 'Pairs', align: 'right', format: 'number', summable: true },
      { key: 'length', label: 'Length', align: 'right', format: 'decimal', summable: true },
      { key: 'netWeight', label: 'Net Wt (Kg)', align: 'right', format: 'decimal', summable: true },
    ],
    filterFields: [
      { key: 'status', label: 'Status', rowField: 'status' },
      { key: 'millUnit', label: 'Mill Unit', rowField: 'millUnit' },
      { key: 'quality', label: 'Quality', rowField: 'quality' },
      { key: 'yarnCount', label: 'Yarn Count', rowField: 'yarnCount' },
      { key: 'reedSpace', label: 'Reed Space', rowField: 'reedSpace' },
      { key: 'warperName', label: 'Warper', rowField: 'warperName' },
      { key: 'loomNumber', label: 'Loom#', rowField: 'loomNumber' },
    ],
    switches: [
      {
        key: 'excludeCompleted',
        label: 'Exclude Completed',
        description: 'Hide beams already woven out',
        predicate: (r) => r.values.status !== 'Completed',
      },
      {
        key: 'inStockOnly',
        label: 'In Stock Only',
        description: 'Ready-to-issue beams in stock',
        predicate: (r) => r.values.status === 'In Stock',
      },
      {
        key: 'loadedOnly',
        label: 'Loaded on Loom Only',
        description: 'Currently mounted on powerlooms',
        predicate: (r) => r.values.status === 'Loaded on Powerloom',
      },
    ],
    ranges: [
      { key: 'length', label: 'Length', rowField: 'length' },
      { key: 'netWeight', label: 'Net Wt (Kg)', rowField: 'netWeight', unitHint: 'Kg' },
      { key: 'quantityPairs', label: 'Pairs', rowField: 'quantityPairs' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping' },
      { key: 'status', label: 'Group by Status' },
      { key: 'millUnit', label: 'Group by Mill Unit' },
      { key: 'quality', label: 'Group by Quality' },
      { key: 'yarnCount', label: 'Group by Yarn Count' },
      { key: 'warperName', label: 'Group by Warper' },
    ],
    chartMetrics: [
      { key: 'netWeight', label: 'Net Weight (Kg)', format: 'decimal', aggregator: 'sum', rowField: 'netWeight' },
      { key: 'length', label: 'Total Length', format: 'decimal', aggregator: 'sum', rowField: 'length' },
      { key: 'quantityPairs', label: 'Total Pairs', format: 'number', aggregator: 'sum', rowField: 'quantityPairs' },
      { key: 'count', label: 'Beam Count', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'beams', label: 'Beams', format: 'number', compute: (rows) => rows.length },
      {
        key: 'inStock',
        label: 'In Stock',
        format: 'number',
        tone: 'emerald',
        compute: (rows) => rows.filter((r) => r.values.status === 'In Stock').length,
      },
      {
        key: 'loaded',
        label: 'On Powerlooms',
        format: 'number',
        tone: 'bronze',
        compute: (rows) => rows.filter((r) => r.values.status === 'Loaded on Powerloom').length,
      },
      {
        key: 'netWeight',
        label: 'Total Net Wt (Kg)',
        format: 'decimal',
        compute: (rows) => sumField(rows, 'netWeight'),
      },
      {
        key: 'length',
        label: 'Total Length',
        format: 'decimal',
        compute: (rows) => sumField(rows, 'length'),
      },
    ],
  },

  // =========================================================================
  // 4. PROCUREMENT, VENDORS & PURCHASE ORDERS
  // =========================================================================
  {
    id: 'vendor_purchases',
    domain: 'procurement',
    title: 'Vendor Purchase & Inward Ledger',
    shortTitle: 'Vendor Purchases',
    description:
      'Godown G1/G2 inward purchase challans, vendor billing, GST invoice tracking, and draft-vs-finalised procurement totals.',
    dateFieldLabel: 'Purchase Date',
    defaultSortKey: 'purchaseDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'vendorName',
    defaultChartMetricKey: 'totalAmount',
    columns: [
      { key: 'entryNumber', label: 'Entry#', format: 'mono' },
      { key: 'purchaseDate', label: 'Date', format: 'date' },
      { key: 'godown', label: 'Godown' },
      { key: 'vendorName', label: 'Vendor' },
      { key: 'marketOrCity', label: 'Market / City' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'chalanNumber', label: 'Chalan#', format: 'mono' },
      { key: 'invoiceNumber', label: 'Invoice#', format: 'mono' },
      { key: 'purchaseOrderNumber', label: 'Linked PO', format: 'mono' },
      { key: 'qualitiesSummary', label: 'Qualities' },
      { key: 'goodsReceivedBy', label: 'Received By' },
      { key: 'totalQuantity', label: 'Total Qty', align: 'right', format: 'number', summable: true },
      { key: 'totalAmount', label: 'Amount', align: 'right', format: 'money', summable: true },
    ],
    filterFields: [
      { key: 'vendorName', label: 'Vendor', rowField: 'vendorName' },
      { key: 'marketOrCity', label: 'Market / City', rowField: 'marketOrCity' },
      { key: 'godown', label: 'Godown', rowField: 'godown' },
      { key: 'status', label: 'Status', rowField: 'status' },
      { key: 'goodsReceivedBy', label: 'Received By', rowField: 'goodsReceivedBy' },
      { key: 'qualities', label: 'Quality', rowField: 'qualities', multiValueField: true },
    ],
    switches: [
      {
        key: 'excludeDrafts',
        label: 'Exclude Drafts',
        description: 'Show only finalised inward entries',
        predicate: (r) => r.values.status !== 'Draft',
      },
      {
        key: 'missingInvoice',
        label: 'Missing Invoice#',
        description: 'Inward challans awaiting vendor bill/invoice',
        predicate: (r) => !str(r.values.invoiceNumber) || str(r.values.invoiceNumber) === '—',
      },
      {
        key: 'linkedPoOnly',
        label: 'Linked to PO Only',
        description: 'Entries raised against a Purchase Order',
        predicate: (r) => Boolean(r.values.hasLinkedPo),
      },
    ],
    ranges: [
      { key: 'totalAmount', label: 'Amount', rowField: 'totalAmount' },
      { key: 'totalQuantity', label: 'Total Qty', rowField: 'totalQuantity' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping' },
      { key: 'vendorName', label: 'Group by Vendor' },
      { key: 'godown', label: 'Group by Godown' },
      { key: 'status', label: 'Group by Status' },
      { key: 'marketOrCity', label: 'Group by Market / City' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [
      { key: 'totalAmount', label: 'Purchase Value', format: 'money', aggregator: 'sum', rowField: 'totalAmount' },
      { key: 'totalQuantity', label: 'Inward Qty', format: 'number', aggregator: 'sum', rowField: 'totalQuantity' },
      { key: 'count', label: 'Challan Count', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'entries', label: 'Inward Entries', format: 'number', compute: (rows) => rows.length },
      {
        key: 'totalAmount',
        label: 'Total Purchase Value',
        format: 'money',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'totalAmount'),
      },
      {
        key: 'qty',
        label: 'Inward Qty',
        format: 'number',
        compute: (rows) => sumField(rows, 'totalQuantity'),
      },
      {
        key: 'drafts',
        label: 'Pending Drafts',
        format: 'number',
        tone: 'amber',
        compute: (rows) => rows.filter((r) => r.values.status === 'Draft').length,
      },
    ],
  },

  {
    id: 'purchase_orders',
    domain: 'procurement',
    title: 'Purchase Orders Fulfillment Report',
    shortTitle: 'Purchase Orders',
    description:
      'Vendor purchase orders linked to Godowns and Sales Orders, highlighting expected delivery dates, overdue POs, and spend.',
    dateFieldLabel: 'PO Date',
    defaultSortKey: 'poDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'status',
    defaultChartMetricKey: 'totalAmount',
    columns: [
      { key: 'poNumber', label: 'PO#', format: 'mono' },
      { key: 'poDate', label: 'PO Date', format: 'date' },
      { key: 'expectedDeliveryDate', label: 'Expected', format: 'date' },
      { key: 'vendorName', label: 'Vendor' },
      { key: 'godown', label: 'Godown' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'salesOrderNumber', label: 'Sales Order#', format: 'mono' },
      { key: 'salesOrderPartyName', label: 'Buyer Party' },
      { key: 'qualitiesSummary', label: 'Qualities' },
      { key: 'paymentTerms', label: 'Terms' },
      { key: 'totalQuantity', label: 'Qty', align: 'right', format: 'number', summable: true },
      { key: 'totalAmount', label: 'PO Value', align: 'right', format: 'money', summable: true },
    ],
    filterFields: [
      { key: 'status', label: 'Status', rowField: 'status' },
      { key: 'vendorName', label: 'Vendor', rowField: 'vendorName' },
      { key: 'godown', label: 'Godown', rowField: 'godown' },
      { key: 'salesOrderPartyName', label: 'Buyer Party', rowField: 'salesOrderPartyName' },
      { key: 'paymentTerms', label: 'Payment Terms', rowField: 'paymentTerms' },
      { key: 'qualities', label: 'Quality', rowField: 'qualities', multiValueField: true },
    ],
    switches: [
      {
        key: 'excludeCancelled',
        label: 'Exclude Cancelled',
        description: 'Hide cancelled POs',
        predicate: (r) => r.values.status !== 'Cancelled',
      },
      {
        key: 'excludeCompleted',
        label: 'Exclude Completed',
        description: 'Show open / in-flight POs only',
        predicate: (r) => r.values.status !== 'Completed',
      },
      {
        key: 'overdueOnly',
        label: 'Overdue Delivery',
        description: 'Expected delivery date passed while open',
        predicate: (r) => Boolean(r.values.isOverdue),
      },
    ],
    ranges: [
      { key: 'totalAmount', label: 'PO Value', rowField: 'totalAmount' },
      { key: 'totalQuantity', label: 'Qty', rowField: 'totalQuantity' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping' },
      { key: 'vendorName', label: 'Group by Vendor' },
      { key: 'status', label: 'Group by Status' },
      { key: 'godown', label: 'Group by Godown' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [
      { key: 'totalAmount', label: 'PO Value', format: 'money', aggregator: 'sum', rowField: 'totalAmount' },
      { key: 'totalQuantity', label: 'PO Qty', format: 'number', aggregator: 'sum', rowField: 'totalQuantity' },
      { key: 'count', label: 'PO Count', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'pos', label: 'Purchase Orders', format: 'number', compute: (rows) => rows.length },
      {
        key: 'value',
        label: 'Total PO Value',
        format: 'money',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'totalAmount'),
      },
      {
        key: 'openPos',
        label: 'Open POs',
        format: 'number',
        tone: 'amber',
        compute: (rows) =>
          rows.filter((r) => r.values.status !== 'Completed' && r.values.status !== 'Cancelled')
            .length,
      },
      {
        key: 'overdue',
        label: 'Overdue POs',
        format: 'number',
        tone: 'crimson',
        compute: (rows) => rows.filter((r) => Boolean(r.values.isOverdue)).length,
      },
    ],
  },

  // =========================================================================
  // 5. WORKFORCE ATTENDANCE, DUTY & CRM TICKETS
  // =========================================================================
  {
    id: 'attendance_summary',
    domain: 'workforce',
    title: 'Attendance & Overtime Summary',
    shortTitle: 'Attendance & OT',
    description:
      'Daily roll-call and biometric punch ledger with punctuality, late minutes, work hours, overtime, and leave breakdown.',
    dateFieldLabel: 'Attendance Date',
    defaultSortKey: 'attendanceDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'workerName',
    defaultChartMetricKey: 'overtimeHours',
    columns: [
      { key: 'attendanceDate', label: 'Date', format: 'date' },
      { key: 'workerCode', label: 'Code', format: 'mono' },
      { key: 'workerName', label: 'Employee' },
      { key: 'department', label: 'Department' },
      { key: 'workerCategory', label: 'Role' },
      { key: 'shift', label: 'Shift' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'punctuality', label: 'Punctuality' },
      { key: 'inTime', label: 'In', format: 'mono' },
      { key: 'outTime', label: 'Out', format: 'mono' },
      { key: 'workHours', label: 'Work Hrs', align: 'right', format: 'decimal', summable: true },
      { key: 'overtimeHours', label: 'OT Hrs', align: 'right', format: 'decimal', summable: true },
      { key: 'lateMinutes', label: 'Late Min', align: 'right', format: 'number', summable: true },
      { key: 'punchSource', label: 'Source' },
    ],
    filterFields: [
      { key: 'workerName', label: 'Employee', rowField: 'workerName' },
      { key: 'department', label: 'Department', rowField: 'department' },
      { key: 'workerCategory', label: 'Role', rowField: 'workerCategory' },
      { key: 'shift', label: 'Shift', rowField: 'shift' },
      { key: 'status', label: 'Status', rowField: 'status' },
      { key: 'punctuality', label: 'Punctuality', rowField: 'punctuality' },
      { key: 'punchSource', label: 'Source', rowField: 'punchSource' },
      { key: 'leaveType', label: 'Leave Type', rowField: 'leaveType' },
    ],
    switches: [
      {
        key: 'lateOnly',
        label: 'Late Arrivals Only',
        description: 'Records marked Late or lateMinutes > 0',
        predicate: (r) => r.values.punctuality === 'Late' || num(r.values.lateMinutes) > 0,
      },
      {
        key: 'overtimeOnly',
        label: 'Overtime > 0 Hrs',
        description: 'Only shifts with logged overtime',
        predicate: (r) => num(r.values.overtimeHours) > 0,
      },
      {
        key: 'absentOrLeave',
        label: 'Absent / Leave Only',
        description: 'Highlight absences and leave records',
        predicate: (r) => r.values.status === 'Absent' || r.values.status === 'Leave',
      },
      {
        key: 'biometricOnly',
        label: 'Biometric Scanner Only',
        description: 'Filter to imported biometric scanner entries',
        predicate: (r) => r.values.punchSource === 'Biometric Excel',
      },
    ],
    ranges: [
      { key: 'workHours', label: 'Work Hrs', rowField: 'workHours', unitHint: 'h' },
      { key: 'overtimeHours', label: 'OT Hrs', rowField: 'overtimeHours', unitHint: 'h' },
      { key: 'lateMinutes', label: 'Late Min', rowField: 'lateMinutes', unitHint: 'm' },
    ],
    groupOptions: [
      { key: 'none', label: 'No Grouping (Daily Entries)' },
      { key: 'workerName', label: 'Group by Employee' },
      { key: 'department', label: 'Group by Department' },
      { key: 'shift', label: 'Group by Shift' },
      { key: 'status', label: 'Group by Status' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [
      { key: 'workHours', label: 'Work Hours', format: 'decimal', aggregator: 'sum', rowField: 'workHours' },
      { key: 'overtimeHours', label: 'Overtime Hours', format: 'decimal', aggregator: 'sum', rowField: 'overtimeHours' },
      { key: 'lateMinutes', label: 'Late Minutes', format: 'number', aggregator: 'sum', rowField: 'lateMinutes' },
      { key: 'count', label: 'Attendance Days', format: 'number', aggregator: 'count' },
    ],
    kpis: [
      { key: 'records', label: 'Records', format: 'number', compute: (rows) => rows.length },
      {
        key: 'present',
        label: 'Present Days',
        format: 'number',
        tone: 'emerald',
        compute: (rows) => rows.filter((r) => r.values.status === 'Present').length,
      },
      {
        key: 'absentLeave',
        label: 'Absent / Leave',
        format: 'number',
        tone: 'crimson',
        compute: (rows) =>
          rows.filter((r) => r.values.status === 'Absent' || r.values.status === 'Leave').length,
      },
      {
        key: 'workHours',
        label: 'Total Work Hrs',
        format: 'decimal',
        compute: (rows) => sumField(rows, 'workHours'),
      },
      {
        key: 'otHours',
        label: 'Total OT Hrs',
        format: 'decimal',
        tone: 'bronze',
        compute: (rows) => sumField(rows, 'overtimeHours'),
      },
    ],
  },

  {
    id: 'duty_tracker',
    domain: 'workforce',
    title: 'Duty Assignments Tracker',
    shortTitle: 'Duty Tracker',
    description:
      'Operational duty assignments across shifts, mill units, linked orders/slips, tagged assignees, and completion status.',
    dateFieldLabel: 'Duty Date',
    defaultSortKey: 'dutyDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'status',
    defaultChartMetricKey: 'count',
    columns: [
      { key: 'dutyNumber', label: 'Duty#', format: 'mono' },
      { key: 'dutyDate', label: 'Duty Date', format: 'date' },
      { key: 'dueDate', label: 'Due Date', format: 'date' },
      { key: 'title', label: 'Assignment' },
      { key: 'dutyCategory', label: 'Category' },
      { key: 'shift', label: 'Shift' },
      { key: 'locationOrUnit', label: 'Unit / Location' },
      { key: 'priority', label: 'Priority' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'assigneesSummary', label: 'Assignees' },
      { key: 'linkedRefNumber', label: 'Linked Ref', format: 'mono' },
      { key: 'assignedByName', label: 'Assigned By' },
    ],
    filterFields: [
      { key: 'status', label: 'Status', rowField: 'status' },
      { key: 'priority', label: 'Priority', rowField: 'priority' },
      { key: 'dutyCategory', label: 'Category', rowField: 'dutyCategory' },
      { key: 'shift', label: 'Shift', rowField: 'shift' },
      { key: 'locationOrUnit', label: 'Unit / Location', rowField: 'locationOrUnit' },
      { key: 'linkedModule', label: 'Linked Module', rowField: 'linkedModule' },
      { key: 'assignees', label: 'Assignee', rowField: 'assignees', multiValueField: true },
      { key: 'assignedByName', label: 'Assigned By', rowField: 'assignedByName' },
    ],
    switches: [
      {
        key: 'excludeCancelled',
        label: 'Exclude Cancelled',
        description: 'Hide cancelled duty entries',
        predicate: (r) => r.values.status !== 'Cancelled',
      },
      {
        key: 'excludeCompleted',
        label: 'Exclude Completed',
        description: 'Show active/pending duties only',
        predicate: (r) => r.values.status !== 'Completed',
      },
      {
        key: 'overdueOnly',
        label: 'Overdue Only',
        description: 'Due date passed while still open',
        predicate: (r) => Boolean(r.values.isOverdue),
      },
      {
        key: 'urgentHigh',
        label: 'Urgent / High Only',
        description: 'High-priority duties only',
        predicate: (r) => r.values.priority === 'Urgent' || r.values.priority === 'High',
      },
    ],
    ranges: [],
    groupOptions: [
      { key: 'none', label: 'No Grouping' },
      { key: 'status', label: 'Group by Status' },
      { key: 'dutyCategory', label: 'Group by Category' },
      { key: 'priority', label: 'Group by Priority' },
      { key: 'locationOrUnit', label: 'Group by Unit / Location' },
      { key: 'shift', label: 'Group by Shift' },
    ],
    chartMetrics: [{ key: 'count', label: 'Duty Count', format: 'number', aggregator: 'count' }],
    kpis: [
      { key: 'total', label: 'Total Duties', format: 'number', compute: (rows) => rows.length },
      {
        key: 'open',
        label: 'Open / Active',
        format: 'number',
        tone: 'amber',
        compute: (rows) =>
          rows.filter((r) => r.values.status !== 'Completed' && r.values.status !== 'Cancelled')
            .length,
      },
      {
        key: 'completed',
        label: 'Completed',
        format: 'number',
        tone: 'emerald',
        compute: (rows) => rows.filter((r) => r.values.status === 'Completed').length,
      },
      {
        key: 'overdue',
        label: 'Overdue',
        format: 'number',
        tone: 'crimson',
        compute: (rows) => rows.filter((r) => Boolean(r.values.isOverdue)).length,
      },
    ],
  },

  {
    id: 'crm_tickets',
    domain: 'workforce',
    title: 'CRM Support Tickets SLA Report',
    shortTitle: 'CRM Tickets',
    description:
      'Buyer and staff support tickets across departments, priorities, response activity, and resolution tracking.',
    dateFieldLabel: 'Created Date',
    defaultSortKey: 'createdDate',
    defaultSortDir: 'desc',
    defaultGroupBy: 'status',
    defaultChartMetricKey: 'count',
    columns: [
      { key: 'ticketNumber', label: 'Ticket#', format: 'mono' },
      { key: 'createdDate', label: 'Created', format: 'date' },
      { key: 'partyName', label: 'Party' },
      { key: 'agentName', label: 'Agent' },
      { key: 'orderRef', label: 'Order Ref', format: 'mono' },
      { key: 'department', label: 'Department' },
      { key: 'category', label: 'Category' },
      { key: 'priority', label: 'Priority' },
      { key: 'status', label: 'Status', format: 'status' },
      { key: 'subject', label: 'Subject' },
      { key: 'raisedByName', label: 'Raised By' },
      { key: 'replyCount', label: 'Replies', align: 'right', format: 'number', summable: true },
    ],
    filterFields: [
      { key: 'status', label: 'Status', rowField: 'status' },
      { key: 'priority', label: 'Priority', rowField: 'priority' },
      { key: 'department', label: 'Department', rowField: 'department' },
      { key: 'category', label: 'Category', rowField: 'category' },
      { key: 'partyName', label: 'Party', rowField: 'partyName' },
      { key: 'agentName', label: 'Agent', rowField: 'agentName' },
      { key: 'raisedByRole', label: 'Raised Role', rowField: 'raisedByRole' },
    ],
    switches: [
      {
        key: 'excludeResolved',
        label: 'Exclude Resolved',
        description: 'Hide already resolved tickets',
        predicate: (r) => r.values.status !== 'Resolved',
      },
      {
        key: 'urgentHigh',
        label: 'Urgent / High Only',
        description: 'Only Urgent or High priority tickets',
        predicate: (r) => r.values.priority === 'Urgent' || r.values.priority === 'High',
      },
      {
        key: 'hasAttachments',
        label: 'Has Attachments',
        description: 'Tickets with photos or PDFs attached',
        predicate: (r) => num(r.values.attachmentCount) > 0,
      },
      {
        key: 'noRepliesYet',
        label: 'Unanswered (0 Replies)',
        description: 'Tickets waiting for first reply',
        predicate: (r) => num(r.values.replyCount) === 0,
      },
    ],
    ranges: [{ key: 'replyCount', label: 'Replies', rowField: 'replyCount' }],
    groupOptions: [
      { key: 'none', label: 'No Grouping' },
      { key: 'status', label: 'Group by Status' },
      { key: 'department', label: 'Group by Department' },
      { key: 'category', label: 'Group by Category' },
      { key: 'priority', label: 'Group by Priority' },
      { key: 'partyName', label: 'Group by Party' },
      { key: 'monthKey', label: 'Group by Month' },
    ],
    chartMetrics: [
      { key: 'count', label: 'Ticket Count', format: 'number', aggregator: 'count' },
      { key: 'replyCount', label: 'Total Replies', format: 'number', aggregator: 'sum', rowField: 'replyCount' },
    ],
    kpis: [
      { key: 'total', label: 'Tickets', format: 'number', compute: (rows) => rows.length },
      {
        key: 'open',
        label: 'Open',
        format: 'number',
        tone: 'crimson',
        compute: (rows) => rows.filter((r) => r.values.status === 'Open').length,
      },
      {
        key: 'inProgress',
        label: 'In Progress',
        format: 'number',
        tone: 'amber',
        compute: (rows) => rows.filter((r) => r.values.status === 'In Progress').length,
      },
      {
        key: 'resolved',
        label: 'Resolved',
        format: 'number',
        tone: 'emerald',
        compute: (rows) => rows.filter((r) => r.values.status === 'Resolved').length,
      },
      {
        key: 'replies',
        label: 'Total Replies',
        format: 'number',
        compute: (rows) => sumField(rows, 'replyCount'),
      },
    ],
  },
];

export function getReportDef(reportId: ReportId): ReportCatalogItem {
  return REPORT_CATALOG.find((r) => r.id === reportId) || REPORT_CATALOG[0];
}

export function createDefaultFilterState(reportId: ReportId): ReportFilterState {
  const def = getReportDef(reportId);
  return {
    datePreset: 'all',
    dateFrom: '',
    dateTo: '',
    searchText: '',
    excludeText: '',
    clauses: {},
    switches: {},
    ranges: {},
    groupBy: def.defaultGroupBy,
    sortKey: def.defaultSortKey,
    sortDir: def.defaultSortDir,
    chartMetricKey: def.defaultChartMetricKey,
  };
}

export function buildReportRows(
  reportId: ReportId,
  bundle: ReportDatasetBundle,
  todayIso: string = getLocalIsoDate()
): ReportRow[] {
  const partyById = new Map<string, Party>();
  for (const p of bundle.parties) partyById.set(p.id, p);

  const itemById = new Map<string, CatalogItem>();
  const itemBySku = new Map<string, CatalogItem>();
  for (const it of bundle.items) {
    itemById.set(it.id, it);
    if (it.sku) itemBySku.set(it.sku.trim().toLowerCase(), it);
  }

  const orderById = new Map<string, SalesOrder>();
  for (const o of bundle.orders) orderById.set(o.id, o);

  const vendorById = new Map<string, Vendor>();
  for (const v of bundle.vendors) vendorById.set(v.id, v);

  const loomById = new Map<string, LoomRecord>();
  for (const l of bundle.looms) loomById.set(l.id, l);

  const unitLabelMap = new Map<string, string>();
  for (const u of bundle.manufacturingUnits) {
    unitLabelMap.set(u.unitKey, u.plantName ? `${u.unitKey} (${u.plantName})` : u.unitKey);
  }

  switch (reportId) {
    case 'sales_orders': {
      return bundle.orders.map((o) => {
        const party = partyById.get(o.partyId);
        const city = str(party?.city || o.bookingStation || '—');
        const agentName = str(o.agentName || party?.agentName || 'Direct / No Agent');
        const orderedQty = num(o.totalOrderedQty);
        const dispatchedQty = num(o.totalDispatchedQty);
        const pendingQty = Math.max(0, orderedQty - dispatchedQty);
        const fulfillmentPct =
          orderedQty > 0 ? Math.min(100, Math.round((dispatchedQty / orderedQty) * 100)) : 0;
        const totalAmount = num(o.totalAmount);
        const pendingValue =
          orderedQty > 0 ? Math.round((pendingQty / orderedQty) * totalAmount) : 0;
        const orderDate = toIsoDate(o.orderDate || o.createdAt);
        const dueDate = toIsoDate(o.dueDate);
        const isOverdue =
          Boolean(dueDate) &&
          dueDate < todayIso &&
          pendingQty > 0 &&
          o.status !== 'Closed' &&
          o.status !== 'Cancelled';
        const transport = str(o.transport || 'Unspecified');
        const productionStage = str(o.productionStage || 'Unspecified');
        const paymentTerms = str(o.paymentTerms || 'Unspecified');
        const monthKey = orderDate ? orderDate.slice(0, 7) : 'Unknown';

        const values: ReportRow['values'] = {
          orderNumber: str(o.globalOrderNumber),
          partyOrderNumber: str(o.partyOrderNumber || '—'),
          orderDate,
          dueDate: dueDate || '—',
          partyName: str(o.partyName || 'Unknown Party'),
          city,
          agentName,
          status: str(o.status),
          priority: str(o.priority || 'Normal'),
          transport,
          productionStage,
          paymentTerms,
          orderedQty,
          dispatchedQty,
          pendingQty,
          fulfillmentPct,
          baleCount: num(o.baleCount),
          totalAmount,
          pendingValue,
          isOverdue,
          monthKey,
        };
        return {
          id: o.id,
          dateIso: orderDate,
          searchBlob: [
            o.globalOrderNumber,
            o.partyOrderNumber,
            o.partyName,
            city,
            agentName,
            o.status,
            o.priority,
            transport,
            o.poRef,
            o.lrNumber,
            o.invoiceNumber,
            o.notes,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'pending_queue': {
      const rows: ReportRow[] = [];
      for (const group of bundle.waitingGroups) {
        const catalogItem =
          itemById.get(group.itemId) ||
          (group.sku ? itemBySku.get(group.sku.trim().toLowerCase()) : undefined);
        for (const entry of group.entries) {
          const order = orderById.get(entry.orderId);
          const party = partyById.get(entry.partyId);
          const city = str(party?.city || order?.bookingStation || '—');
          const agentName = str(order?.agentName || party?.agentName || 'Direct / No Agent');
          const transport = str(order?.transport || party?.preferredTransport || 'Unspecified');
          const mode = normalizeTransportMode(order?.transportMode);
          const baleSize = catalogItem ? getItemBaleSizeForMode(catalogItem, mode) : 0;
          const pendingBales: number =
            typeof entry.pendingBales === 'number'
              ? entry.pendingBales
              : baleSize > 0
              ? Number((entry.pendingQty / baleSize).toFixed(2))
              : calcWholeBalesFromQty(entry.pendingQty, baleSize) ?? 0;
          const pendingValue = Math.round(num(entry.pendingQty) * num(entry.rate));
          const orderDate = toIsoDate(entry.orderDate);
          const dueDate = toIsoDate(entry.dueDate);
          const isOverdue = Boolean(dueDate) && dueDate < todayIso && num(entry.pendingQty) > 0;

          const values: ReportRow['values'] = {
            itemName: str(group.itemName),
            sku: str(group.sku || catalogItem?.itemCode || '—'),
            shade: str(entry.shade || 'Natural'),
            orderNumber: str(entry.globalOrderNumber),
            partyName: str(entry.partyName),
            city,
            agentName,
            transport,
            dueDate: dueDate || '—',
            priority: str(entry.priority || 'Normal'),
            orderedQty: num(entry.orderedQty),
            dispatchedQty: num(entry.dispatchedQty),
            pendingQty: num(entry.pendingQty),
            pendingBales: Number(pendingBales.toFixed(2)),
            unit: str(entry.unit || group.unit || 'Mtr'),
            rate: num(entry.rate),
            pendingValue,
            isOverdue,
          };
          rows.push({
            id: `${group.key}:${entry.orderId}:${entry.lineIndex}`,
            dateIso: orderDate,
            searchBlob: [
              group.itemName,
              group.sku,
              entry.shade,
              entry.globalOrderNumber,
              entry.partyOrderNumber,
              entry.partyName,
              city,
              agentName,
              transport,
              entry.priority,
            ]
              .join(' ')
              .toLowerCase(),
            values,
          });
        }
      }
      return rows;
    }

    case 'party_agent_ledger': {
      const ordersByParty = new Map<string, SalesOrder[]>();
      for (const o of bundle.orders) {
        const list = ordersByParty.get(o.partyId) || [];
        list.push(o);
        ordersByParty.set(o.partyId, list);
      }
      const slipsByParty = new Map<string, number>();
      for (const s of bundle.packingSlips) {
        slipsByParty.set(s.partyId, (slipsByParty.get(s.partyId) || 0) + 1);
      }
      const openTicketsByParty = new Map<string, number>();
      for (const t of bundle.tickets) {
        if (t.status !== 'Resolved') {
          openTicketsByParty.set(t.partyId, (openTicketsByParty.get(t.partyId) || 0) + 1);
        }
      }

      return bundle.parties.map((p) => {
        const pOrders = ordersByParty.get(p.id) || [];
        const nonCancelled = pOrders.filter((o) => o.status !== 'Cancelled');
        const openOrders = nonCancelled.filter((o) => o.status !== 'Closed');
        let orderedQty = 0;
        let dispatchedQty = 0;
        let pendingQty = 0;
        let totalValue = 0;
        let pendingValue = 0;
        let latestDate = '';
        for (const o of nonCancelled) {
          const oq = num(o.totalOrderedQty);
          const dq = num(o.totalDispatchedQty);
          const pq = Math.max(0, oq - dq);
          const val = num(o.totalAmount);
          orderedQty += oq;
          dispatchedQty += dq;
          pendingQty += pq;
          totalValue += val;
          pendingValue += oq > 0 ? Math.round((pq / oq) * val) : 0;
          const d = toIsoDate(o.orderDate || o.createdAt);
          if (d && d > latestDate) latestDate = d;
        }
        const fulfillmentPct =
          orderedQty > 0 ? Math.min(100, Math.round((dispatchedQty / orderedQty) * 100)) : 0;
        const phoneDisplay = bundle.canViewFullContactPhones
          ? str(p.phone || '—')
          : formatContactPhoneForRole(p.phone, 'data_operator') || '—';
        const agentName = str(p.agentName || 'Direct / No Agent');
        const city = str(p.city || '—');
        const accountStatus = str(p.accountStatus || 'Active');
        const portalStatus = p.portalEnabled ? 'Active' : 'Disabled';
        const preferredTransport = str(p.preferredTransport || 'Unspecified');

        const values: ReportRow['values'] = {
          partyName: str(p.name),
          partyCode: str(p.code || '—'),
          city,
          agentName,
          accountStatus,
          portalStatus,
          preferredTransport,
          phone: phoneDisplay,
          orderCount: nonCancelled.length,
          openOrderCount: openOrders.length,
          orderedQty,
          pendingQty,
          fulfillmentPct,
          slipCount: slipsByParty.get(p.id) || 0,
          openTickets: openTicketsByParty.get(p.id) || 0,
          totalValue,
          pendingValue,
        };
        return {
          id: p.id,
          dateIso: latestDate,
          searchBlob: [p.name, p.code, city, agentName, p.gstin, p.contactName, preferredTransport]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'packing_slips': {
      return bundle.packingSlips.map((s) => {
        const slipDate = toIsoDate(s.date || s.createdAt);
        const qualities = Array.from(
          new Set((s.items || []).map((it) => str(it.qualityName)).filter(Boolean))
        );
        const party = partyById.get(s.partyId);
        const agentName = str(s.agentName || party?.agentName || 'Direct / No Agent');
        const transport = str(s.transport || 'Unspecified');
        const bookingStation = str(s.bookingStation || '—');
        const packingSupervisor = str(s.packingSupervisor || 'Unassigned');
        const billingManager = str(s.billingManager || 'Unassigned');
        const monthKey = slipDate ? slipDate.slice(0, 7) : 'Unknown';

        const values: ReportRow['values'] = {
          serialNumber: str(s.serialNumber),
          date: slipDate,
          orderNumber: str(s.orderNumber || '—'),
          partyName: str(s.partyName),
          agentName,
          qualities,
          qualitiesSummary: qualities.length > 0 ? qualities.join(', ') : '—',
          transport,
          bookingStation,
          lrNumber: str(s.lrNumber || '—'),
          packingSupervisor,
          billingManager,
          baleCount: num(s.baleCount),
          totalQuantity: num(s.totalQuantity),
          unallocatedQty: num(s.unallocatedQty),
          grandTotal: num(s.grandTotal),
          monthKey,
        };
        return {
          id: s.id,
          dateIso: slipDate,
          searchBlob: [
            s.serialNumber,
            s.orderNumber,
            s.partyName,
            agentName,
            transport,
            bookingStation,
            s.lrNumber,
            packingSupervisor,
            billingManager,
            qualities.join(' '),
            s.remarks,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'bale_movements': {
      return bundle.baleMovements.map((b) => {
        const mDate = toIsoDate(b.movementDate || b.createdAt);
        const normStatus = normalizeBaleMovementStatus(b.status);
        const party = partyById.get(b.partyId);
        const agentName = str(b.agentName || party?.agentName || 'Direct / No Agent');
        const transport = str(b.transport || 'Unspecified');
        const carrier = str(b.carrier || 'Unspecified');
        const supervisor = str(b.supervisor || 'Unassigned');
        const quality = str(b.quality || 'Unspecified');
        const monthKey = mDate ? mDate.slice(0, 7) : 'Unknown';

        const values: ReportRow['values'] = {
          baleNumber: str(b.baleNumber),
          movementDate: mDate,
          status: normStatus,
          partyName: str(b.partyName || '—'),
          agentName,
          quality,
          transport,
          carrier,
          supervisor,
          packingSlipNumber: str(b.packingSlipNumber || '—'),
          orderNumber: str(b.orderNumber || '—'),
          invoiceNumber: str(b.invoiceNumber || '—'),
          lrNumber: str(b.lrNumber || '—'),
          monthKey,
        };
        return {
          id: b.id,
          dateIso: mDate,
          searchBlob: [
            b.baleNumber,
            b.partyName,
            agentName,
            quality,
            transport,
            carrier,
            supervisor,
            b.packingSlipNumber,
            b.orderNumber,
            b.invoiceNumber,
            b.lrNumber,
            b.remarks,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'loom_efficiency': {
      return bundle.loomProductionLogs.map((log) => {
        const loom = loomById.get(log.loomId);
        const lDate = toIsoDate(log.logDate || log.createdAt);
        const unit = unitLabelMap.get(log.unit) || str(log.unit || 'Unit 1');
        const loomStatus = str(loom?.status || 'Running');
        const downtimeRemarks = str(log.downtimeRemarks || log.efficiencyNote || '');
        const hasDowntime = Boolean(str(log.downtimeRemarks));
        const monthKey = lDate ? lDate.slice(0, 7) : 'Unknown';

        const values: ReportRow['values'] = {
          logDate: lDate,
          shift: str(log.shift || 'Day Shift'),
          unit,
          loomNumber: str(log.loomNumber || loom?.loomNumber || '—'),
          loomStatus,
          runningQuality: str(log.runningQuality || 'Unspecified'),
          beamNumber: str(log.beamNumber || '—'),
          operatorName: str(log.operatorName || 'Unassigned'),
          supervisorName: str(log.supervisorName || 'Unassigned'),
          producedQty: num(log.producedQty),
          outputUnit: str(log.outputUnit || 'Mtr'),
          downtimeRemarks: downtimeRemarks || '—',
          hasDowntime,
          monthKey,
        };
        return {
          id: log.id,
          dateIso: lDate,
          searchBlob: [
            log.loomNumber,
            unit,
            log.shift,
            log.runningQuality,
            log.beamNumber,
            log.operatorName,
            log.supervisorName,
            log.downtimeRemarks,
            log.efficiencyNote,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'warp_beams': {
      return bundle.warpBeams.map((w) => {
        const bDate = toIsoDate(w.beamDate || w.createdAt);
        const millUnit = unitLabelMap.get(w.millUnit) || str(w.millUnit || 'Unit 1');
        const values: ReportRow['values'] = {
          beamNumber: str(w.beamNumber),
          warpNumber: str(w.warpNumber || '—'),
          beamDate: bDate,
          millUnit,
          status: str(w.status || 'In Stock'),
          quality: str(w.quality || 'Unspecified'),
          yarnCount: str(w.yarnCount || 'Unspecified'),
          reedSpace: str(w.reedSpace || 'Unspecified'),
          warperName: str(w.warperName || 'Unassigned'),
          loomNumber: str(w.loomNumber || '—'),
          quantityPairs: num(w.quantityPairs),
          length: num(w.length),
          netWeight: num(w.netWeight),
        };
        return {
          id: w.id,
          dateIso: bDate,
          searchBlob: [
            w.beamNumber,
            w.warpNumber,
            millUnit,
            w.status,
            w.quality,
            w.yarnCount,
            w.reedSpace,
            w.warperName,
            w.loomNumber,
            w.remarks,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'vendor_purchases': {
      return bundle.purchases.map((p) => {
        const vendor = vendorById.get(p.vendorId);
        const pDate = toIsoDate(p.purchaseDate || p.createdAt);
        const qualities = Array.from(
          new Set((p.items || []).map((it) => str(it.quality)).filter(Boolean))
        );
        const marketOrCity = str(vendor?.marketOrCity || '—');
        const monthKey = pDate ? pDate.slice(0, 7) : 'Unknown';

        const values: ReportRow['values'] = {
          entryNumber: str(p.entryNumber),
          purchaseDate: pDate,
          godown: str(p.godown || 'G1'),
          vendorName: str(p.vendorName || vendor?.name || 'Unknown Vendor'),
          marketOrCity,
          status: str(p.status || 'Draft'),
          chalanNumber: str(p.chalanNumber || '—'),
          invoiceNumber: str(p.invoiceNumber || '—'),
          purchaseOrderNumber: str(p.purchaseOrderNumber || '—'),
          hasLinkedPo: Boolean(str(p.purchaseOrderNumber)),
          qualities,
          qualitiesSummary: qualities.length > 0 ? qualities.join(', ') : '—',
          goodsReceivedBy: str(p.goodsReceivedBy || 'Unassigned'),
          totalQuantity: num(p.totalQuantity),
          totalAmount: num(p.totalAmount),
          monthKey,
        };
        return {
          id: p.id,
          dateIso: pDate,
          searchBlob: [
            p.entryNumber,
            p.vendorName,
            marketOrCity,
            p.godown,
            p.chalanNumber,
            p.invoiceNumber,
            p.purchaseOrderNumber,
            qualities.join(' '),
            p.goodsReceivedBy,
            p.remarks,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'purchase_orders': {
      return bundle.purchaseOrders.map((po) => {
        const poDate = toIsoDate(po.poDate || po.createdAt);
        const expectedDeliveryDate = toIsoDate(po.expectedDeliveryDate);
        const qualities = Array.from(
          new Set((po.items || []).map((it) => str(it.quality)).filter(Boolean))
        );
        const isOverdue =
          Boolean(expectedDeliveryDate) &&
          expectedDeliveryDate < todayIso &&
          po.status !== 'Completed' &&
          po.status !== 'Cancelled';
        const monthKey = poDate ? poDate.slice(0, 7) : 'Unknown';

        const values: ReportRow['values'] = {
          poNumber: str(po.poNumber),
          poDate,
          expectedDeliveryDate: expectedDeliveryDate || '—',
          vendorName: str(po.vendorName || 'Unknown Vendor'),
          godown: str(po.godown || 'G1'),
          status: str(po.status || 'Draft'),
          salesOrderNumber: str(po.salesOrderNumber || '—'),
          salesOrderPartyName: str(po.salesOrderPartyName || 'Stock / General'),
          qualities,
          qualitiesSummary: qualities.length > 0 ? qualities.join(', ') : '—',
          paymentTerms: str(po.paymentTerms || 'Unspecified'),
          totalQuantity: num(po.totalQuantity),
          totalAmount: num(po.totalAmount),
          isOverdue,
          monthKey,
        };
        return {
          id: po.id,
          dateIso: poDate,
          searchBlob: [
            po.poNumber,
            po.vendorName,
            po.godown,
            po.status,
            po.salesOrderNumber,
            po.salesOrderPartyName,
            qualities.join(' '),
            po.paymentTerms,
            po.remarks,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'attendance_summary': {
      return bundle.attendanceRecords.map((a) => {
        const aDate = toIsoDate(a.attendanceDate || a.createdAt);
        const monthKey = str(a.monthKey) || (aDate ? aDate.slice(0, 7) : 'Unknown');
        const values: ReportRow['values'] = {
          attendanceDate: aDate,
          workerCode: str(a.workerCode || '—'),
          workerName: str(a.workerName || 'Unknown'),
          department: str(a.department || 'General'),
          workerCategory: str(a.workerCategory || 'Staff'),
          shift: str(a.shift || 'General'),
          status: str(a.status || 'Present'),
          punctuality: str(a.punctuality || 'On Time'),
          inTime: str(a.inTime || '—'),
          outTime: str(a.outTime || '—'),
          workHours: num(a.workHours),
          overtimeHours: num(a.overtimeHours),
          lateMinutes: num(a.lateMinutes),
          punchSource: str(a.punchSource || 'Manual'),
          leaveType: str(a.leaveType || 'None'),
          monthKey,
        };
        return {
          id: a.id,
          dateIso: aDate,
          searchBlob: [
            a.workerCode,
            a.workerName,
            a.department,
            a.workerCategory,
            a.designation,
            a.shift,
            a.status,
            a.punctuality,
            a.punchSource,
            a.remarks,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'duty_tracker': {
      return bundle.dutyAssignments.map((d) => {
        const dDate = toIsoDate(d.dutyDate || d.createdAt);
        const dueDate = toIsoDate(d.dueDate);
        const assignees = Array.from(
          new Set((d.taggedAssignees || []).map((t) => str(t.name)).filter(Boolean))
        );
        const isOverdue =
          Boolean(dueDate) &&
          dueDate < todayIso &&
          d.status !== 'Completed' &&
          d.status !== 'Cancelled';

        const values: ReportRow['values'] = {
          dutyNumber: str(d.dutyNumber),
          dutyDate: dDate,
          dueDate: dueDate || '—',
          title: str(d.title),
          dutyCategory: str(d.dutyCategory || 'General'),
          shift: str(d.shift || 'General'),
          locationOrUnit: str(d.locationOrUnit || 'General'),
          priority: str(d.priority || 'Normal'),
          status: str(d.status || 'Assigned'),
          linkedModule: str(d.linkedModule || 'None'),
          linkedRefNumber: str(d.linkedRefNumber || '—'),
          assignees,
          assigneesSummary: assignees.length > 0 ? assignees.join(', ') : 'Unassigned',
          assignedByName: str(d.assignedByName || '—'),
          isOverdue,
        };
        return {
          id: d.id,
          dateIso: dDate,
          searchBlob: [
            d.dutyNumber,
            d.title,
            d.dutyCategory,
            d.shift,
            d.locationOrUnit,
            d.priority,
            d.status,
            assignees.join(' '),
            d.linkedRefNumber,
            d.assignedByName,
            d.instructions,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }

    case 'crm_tickets': {
      return bundle.tickets.map((t) => {
        const cDate = toIsoDate(t.createdAt);
        const party = partyById.get(t.partyId);
        const agentName = str(t.agentName || party?.agentName || 'Direct / No Agent');
        const monthKey = cDate ? cDate.slice(0, 7) : 'Unknown';
        const values: ReportRow['values'] = {
          ticketNumber: str(t.ticketNumber),
          createdDate: cDate,
          partyName: str(t.partyName),
          agentName,
          orderRef: str(t.orderRef || '—'),
          department: str(t.department || 'General CRM'),
          category: str(t.category || 'General CRM Support'),
          priority: str(t.priority || 'Normal'),
          status: str(t.status || 'Open'),
          subject: str(t.subject),
          raisedByName: str(t.raisedByName || '—'),
          raisedByRole: str(t.raisedByRole || 'client'),
          replyCount: Array.isArray(t.replies) ? t.replies.length : 0,
          attachmentCount: Array.isArray(t.attachments) ? t.attachments.length : 0,
          monthKey,
        };
        return {
          id: t.id,
          dateIso: cDate,
          searchBlob: [
            t.ticketNumber,
            t.partyName,
            agentName,
            t.orderRef,
            t.department,
            t.category,
            t.priority,
            t.status,
            t.subject,
            t.description,
            t.raisedByName,
          ]
            .join(' ')
            .toLowerCase(),
          values,
        };
      });
    }
  }
}

export function extractFilterOptions(
  rows: ReportRow[],
  filterFields: ReportFilterFieldDef[]
): Record<string, { value: string; count: number }[]> {
  const result: Record<string, { value: string; count: number }[]> = {};
  for (const field of filterFields) {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const raw = row.values[field.rowField];
      if (field.multiValueField && Array.isArray(raw)) {
        for (const item of raw) {
          const clean = str(item);
          if (!clean) continue;
          counts.set(clean, (counts.get(clean) || 0) + 1);
        }
      } else {
        const clean = str(raw);
        if (!clean || clean === '—') continue;
        counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    result[field.key] = Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }
  return result;
}

export function applyReportFilters(
  rows: ReportRow[],
  def: ReportCatalogItem,
  state: ReportFilterState,
  todayIso: string = getLocalIsoDate()
): ReportRow[] {
  const { from, to } = resolveDateBounds(state.datePreset, state.dateFrom, state.dateTo, todayIso);
  const searchTerms = state.searchText
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const excludeTerms = state.excludeText
    .trim()
    .toLowerCase()
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const activeClauses = def.filterFields
    .map((f) => ({ field: f, clause: state.clauses[f.key] }))
    .filter(
      (item): item is { field: ReportFilterFieldDef; clause: ReportClauseState } =>
        Boolean(item.clause && item.clause.values.length > 0)
    );

  const activeSwitches = def.switches.filter((sw) => Boolean(state.switches[sw.key]));

  const activeRanges = def.ranges
    .map((rg) => {
      const rState = state.ranges[rg.key];
      const minVal = rState?.min !== undefined && rState.min.trim() !== '' ? Number(rState.min) : null;
      const maxVal = rState?.max !== undefined && rState.max.trim() !== '' ? Number(rState.max) : null;
      return {
        rg,
        minVal: minVal !== null && Number.isFinite(minVal) ? minVal : null,
        maxVal: maxVal !== null && Number.isFinite(maxVal) ? maxVal : null,
      };
    })
    .filter((item) => item.minVal !== null || item.maxVal !== null);

  const filtered = rows.filter((row) => {
    // 1. Date bounds
    if (from || to) {
      if (!row.dateIso) return false;
      if (from && row.dateIso < from) return false;
      if (to && row.dateIso > to) return false;
    }

    // 2. Include keyword search (all space-separated terms must match)
    if (searchTerms.length > 0) {
      for (const term of searchTerms) {
        if (!row.searchBlob.includes(term)) return false;
      }
    }

    // 3. Exclude keyword (BUT NOT — if any excluded term matches, drop row)
    if (excludeTerms.length > 0) {
      for (const term of excludeTerms) {
        if (row.searchBlob.includes(term)) return false;
      }
    }

    // 4. Dropdown clauses (IF Include vs BUT NOT Exclude)
    for (const { field, clause } of activeClauses) {
      const selectedSet = new Set(clause.values);
      const raw = row.values[field.rowField];
      let matched = false;
      if (field.multiValueField && Array.isArray(raw)) {
        matched = raw.some((item) => selectedSet.has(str(item)));
      } else {
        matched = selectedSet.has(str(raw));
      }
      if (clause.mode === 'include' && !matched) return false;
      if (clause.mode === 'exclude' && matched) return false;
    }

    // 5. Boolean quick condition switches
    for (const sw of activeSwitches) {
      if (!sw.predicate(row)) return false;
    }

    // 6. Numeric min/max ranges
    for (const { rg, minVal, maxVal } of activeRanges) {
      const val = num(row.values[rg.rowField]);
      if (minVal !== null && val < minVal) return false;
      if (maxVal !== null && val > maxVal) return false;
    }

    return true;
  });

  // Sort
  const sortKey = state.sortKey || def.defaultSortKey;
  const sortDir = state.sortDir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    const av = a.values[sortKey];
    const bv = b.values[sortKey];
    if (typeof av === 'number' && typeof bv === 'number') {
      return (av - bv) * sortDir;
    }
    return str(av).localeCompare(str(bv), undefined, { numeric: true, sensitivity: 'base' }) * sortDir;
  });

  return filtered;
}

export function computeColumnTotals(
  rows: ReportRow[],
  columns: ReportColumnDef[]
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const col of columns) {
    if (col.summable) {
      totals[col.key] = sumField(rows, col.key);
    } else if (col.averageInSubtotal) {
      totals[col.key] = Math.round(avgField(rows, col.key) * 10) / 10;
    }
  }
  return totals;
}

export function computeChartMetricValue(
  rows: ReportRow[],
  metric: ReportChartMetricDef
): number {
  if (metric.aggregator === 'count') return rows.length;
  if (!metric.rowField) return rows.length;
  if (metric.aggregator === 'avg') return Math.round(avgField(rows, metric.rowField) * 100) / 100;
  return Math.round(sumField(rows, metric.rowField) * 100) / 100;
}

export function buildGroupedBuckets(
  rows: ReportRow[],
  def: ReportCatalogItem,
  groupByKey: string,
  chartMetricKey: string
): ReportGroupBucket[] {
  const metric =
    def.chartMetrics.find((m) => m.key === chartMetricKey) || def.chartMetrics[0];

  const effectiveGroupKey =
    groupByKey && groupByKey !== 'none'
      ? groupByKey
      : def.groupOptions.find((g) => g.key !== 'none')?.key || 'status';

  const bucketMap = new Map<string, ReportRow[]>();
  for (const row of rows) {
    const raw = row.values[effectiveGroupKey];
    const label = str(raw) || 'Unspecified';
    const list = bucketMap.get(label) || [];
    list.push(row);
    bucketMap.set(label, list);
  }

  return Array.from(bucketMap.entries())
    .map(([groupLabel, groupRows]) => ({
      groupKey: effectiveGroupKey,
      groupLabel,
      rows: groupRows,
      subtotals: computeColumnTotals(groupRows, def.columns),
      chartValue: computeChartMetricValue(groupRows, metric),
    }))
    .sort((a, b) => b.chartValue - a.chartValue || a.groupLabel.localeCompare(b.groupLabel));
}

export function buildActiveConditionChips(
  def: ReportCatalogItem,
  state: ReportFilterState,
  todayIso: string = getLocalIsoDate()
): ActiveConditionChip[] {
  const chips: ActiveConditionChip[] = [];

  if (state.datePreset !== 'all') {
    const presetLabel =
      REPORT_DATE_PRESETS.find((p) => p.value === state.datePreset)?.label || state.datePreset;
    const { from, to } = resolveDateBounds(state.datePreset, state.dateFrom, state.dateTo, todayIso);
    chips.push({
      id: 'date',
      kind: 'date',
      mode: 'neutral',
      label: def.dateFieldLabel,
      detail:
        state.datePreset === 'custom'
          ? `${from || 'Start'} → ${to || 'End'}`
          : `${presetLabel} (${from} → ${to})`,
      targetKey: 'date',
    });
  }

  if (state.searchText.trim()) {
    chips.push({
      id: 'search',
      kind: 'search',
      mode: 'include',
      label: 'IF Contains',
      detail: `"${state.searchText.trim()}"`,
      targetKey: 'searchText',
    });
  }

  if (state.excludeText.trim()) {
    chips.push({
      id: 'excludeText',
      kind: 'excludeText',
      mode: 'exclude',
      label: 'BUT NOT Contains',
      detail: `"${state.excludeText.trim()}"`,
      targetKey: 'excludeText',
    });
  }

  for (const field of def.filterFields) {
    const clause = state.clauses[field.key];
    if (!clause || clause.values.length === 0) continue;
    const preview =
      clause.values.length <= 2
        ? clause.values.join(', ')
        : `${clause.values.slice(0, 2).join(', ')} +${clause.values.length - 2}`;
    chips.push({
      id: `clause:${field.key}`,
      kind: 'clause',
      mode: clause.mode,
      label: `${clause.mode === 'include' ? 'IF' : 'BUT NOT'} ${field.label}`,
      detail: preview,
      targetKey: field.key,
    });
  }

  for (const sw of def.switches) {
    if (!state.switches[sw.key]) continue;
    const isExclude = sw.label.toLowerCase().startsWith('exclude');
    chips.push({
      id: `switch:${sw.key}`,
      kind: 'switch',
      mode: isExclude ? 'exclude' : 'include',
      label: isExclude ? 'BUT NOT' : 'IF',
      detail: sw.label,
      targetKey: sw.key,
    });
  }

  for (const rg of def.ranges) {
    const r = state.ranges[rg.key];
    if (!r) continue;
    const hasMin = r.min !== undefined && r.min.trim() !== '';
    const hasMax = r.max !== undefined && r.max.trim() !== '';
    if (!hasMin && !hasMax) continue;
    const detail =
      hasMin && hasMax
        ? `${r.min} – ${r.max}${rg.unitHint || ''}`
        : hasMin
        ? `≥ ${r.min}${rg.unitHint || ''}`
        : `≤ ${r.max}${rg.unitHint || ''}`;
    chips.push({
      id: `range:${rg.key}`,
      kind: 'range',
      mode: 'include',
      label: `IF ${rg.label}`,
      detail,
      targetKey: rg.key,
    });
  }

  return chips;
}

export function formatReportValue(
  value: unknown,
  format: ReportColumnFormat | 'money' | 'number' | 'decimal' | 'percent' | undefined,
  currency: CurrencyCode
): string {
  if (value === null || value === undefined || value === '') return '—';
  switch (format) {
    case 'money':
      return formatMoney(num(value), currency);
    case 'number':
      return Math.round(num(value)).toLocaleString('en-IN');
    case 'decimal': {
      const n = num(value);
      return Number.isInteger(n)
        ? n.toLocaleString('en-IN')
        : n.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    }
    case 'percent':
      return `${Math.round(num(value))}%`;
    default:
      return str(value) || '—';
  }
}
