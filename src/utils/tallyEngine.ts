import { Party, SalesOrder } from '../types';

// =========================================================================
// 1. Global Financial Year & Accounting Period Helpers (Tally F2 / Alt+F2)
// =========================================================================

export type TallyPeriodPreset =
  | 'ALL'
  | 'FY_CURRENT'
  | 'FY_PREV'
  | 'FY_NEXT'
  | 'TODAY'
  | 'THIS_MONTH'
  | 'THIS_QUARTER'
  | 'CUSTOM';

export interface TallyPeriodState {
  preset: TallyPeriodPreset;
  fromDate: string; // YYYY-MM-DD or ''
  toDate: string;   // YYYY-MM-DD or ''
  label: string;
}

export const TALLY_PERIOD_STORAGE_KEY = 'orderbook_tally_active_period_v1';

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getIndianFyYear(refDate = new Date()): number {
  return refDate.getMonth() >= 3 ? refDate.getFullYear() : refDate.getFullYear() - 1;
}

export function formatIndianFyLabel(startYear: number): string {
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `FY ${startYear}–${endShort}`;
}

export function buildPeriodFromPreset(
  preset: TallyPeriodPreset,
  customFrom = '',
  customTo = '',
  refDate = new Date()
): TallyPeriodState {
  const fyStart = getIndianFyYear(refDate);

  if (preset === 'ALL') {
    return { preset: 'ALL', fromDate: '', toDate: '', label: 'All Periods' };
  }
  if (preset === 'FY_CURRENT') {
    return {
      preset,
      fromDate: `${fyStart}-04-01`,
      toDate: `${fyStart + 1}-03-31`,
      label: formatIndianFyLabel(fyStart),
    };
  }
  if (preset === 'FY_PREV') {
    const prev = fyStart - 1;
    return {
      preset,
      fromDate: `${prev}-04-01`,
      toDate: `${prev + 1}-03-31`,
      label: formatIndianFyLabel(prev),
    };
  }
  if (preset === 'FY_NEXT') {
    const next = fyStart + 1;
    return {
      preset,
      fromDate: `${next}-04-01`,
      toDate: `${next + 1}-03-31`,
      label: formatIndianFyLabel(next),
    };
  }
  if (preset === 'TODAY') {
    const today = toIsoDate(refDate);
    return { preset, fromDate: today, toDate: today, label: 'Today' };
  }
  if (preset === 'THIS_MONTH') {
    const start = new Date(refDate.getFullYear(), refDate.getMonth(), 1);
    const end = new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0);
    const monthName = refDate.toLocaleString('en-IN', { month: 'short', year: 'numeric' });
    return {
      preset,
      fromDate: toIsoDate(start),
      toDate: toIsoDate(end),
      label: monthName,
    };
  }
  if (preset === 'THIS_QUARTER') {
    // Indian FY quarters: Q1 Apr-Jun, Q2 Jul-Sep, Q3 Oct-Dec, Q4 Jan-Mar
    const month = refDate.getMonth();
    const qStartMonth = Math.floor(month / 3) * 3;
    const start = new Date(refDate.getFullYear(), qStartMonth, 1);
    const end = new Date(refDate.getFullYear(), qStartMonth + 3, 0);
    const fyQ =
      month >= 3 && month <= 5
        ? 'Q1'
        : month >= 6 && month <= 8
        ? 'Q2'
        : month >= 9 && month <= 11
        ? 'Q3'
        : 'Q4';
    return {
      preset,
      fromDate: toIsoDate(start),
      toDate: toIsoDate(end),
      label: `${fyQ} ${formatIndianFyLabel(fyStart)}`,
    };
  }

  // CUSTOM
  const cleanFrom = customFrom.trim();
  const cleanTo = customTo.trim();
  const label =
    cleanFrom && cleanTo
      ? `${cleanFrom} → ${cleanTo}`
      : cleanFrom
      ? `From ${cleanFrom}`
      : cleanTo
      ? `Up to ${cleanTo}`
      : 'Custom Period';
  return {
    preset: 'CUSTOM',
    fromDate: cleanFrom,
    toDate: cleanTo,
    label,
  };
}

export function loadSavedTallyPeriod(): TallyPeriodState {
  try {
    const raw = localStorage.getItem(TALLY_PERIOD_STORAGE_KEY);
    if (!raw) return buildPeriodFromPreset('ALL');
    const parsed = JSON.parse(raw) as Partial<TallyPeriodState>;
    if (!parsed || !parsed.preset) return buildPeriodFromPreset('ALL');
    return buildPeriodFromPreset(
      parsed.preset,
      parsed.fromDate || '',
      parsed.toDate || ''
    );
  } catch {
    return buildPeriodFromPreset('ALL');
  }
}

export function saveTallyPeriod(state: TallyPeriodState): void {
  try {
    localStorage.setItem(TALLY_PERIOD_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota restrictions
  }
}

export function parseDateYmd(raw?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const d = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const d = new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const ts = Date.parse(trimmed);
  return Number.isFinite(ts) ? new Date(ts) : null;
}

export function isDateInTallyPeriod(
  dateStr: string | undefined | null,
  period: TallyPeriodState
): boolean {
  if (period.preset === 'ALL' || (!period.fromDate && !period.toDate)) {
    return true;
  }
  const d = parseDateYmd(dateStr);
  if (!d) return true;
  const ymd = toIsoDate(d);
  if (period.fromDate && ymd < period.fromDate) return false;
  if (period.toDate && ymd > period.toDate) return false;
  return true;
}

// =========================================================================
// 2. Party Credit Limit & Bill-wise Overdue Ageing Engine (Tally Credit Control)
// =========================================================================

export interface PartyAgeingBucket {
  key: '0_30' | '31_60' | '61_90' | '90_PLUS';
  label: string;
  count: number;
  amount: number;
}

export interface OverdueOrderItem {
  orderId: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  orderDate: string;
  ageDays: number;
  overdueByDays: number;
  amount: number;
  status: string;
}

export interface PartyCreditSnapshot {
  creditLimit: number;
  creditDays: number;
  currentExposure: number;
  projectedExposure: number;
  availableHeadroom: number;
  utilizationPct: number;
  projectedUtilizationPct: number;
  exceedsLimit: boolean;
  excessAmount: number;
  activeOrderCount: number;
  overdueOrders: OverdueOrderItem[];
  overdueAmount: number;
  oldestOrderAgeDays: number;
  hasOverdueBreach: boolean;
  requiresOverride: boolean;
  ageingBuckets: PartyAgeingBucket[];
}

export function computePartyCreditSnapshot(
  party: Pick<Party, 'id' | 'creditLimit' | 'creditDays'> | null | undefined,
  allOrders: ReadonlyArray<SalesOrder>,
  prospectiveOrderAmount = 0,
  excludeOrderId?: string,
  refDate = new Date()
): PartyCreditSnapshot {
  const creditLimit = Math.max(0, Number(party?.creditLimit) || 0);
  const creditDays = Math.max(0, Math.floor(Number(party?.creditDays) || 0));

  const buckets: PartyAgeingBucket[] = [
    { key: '0_30', label: '0–30 days', count: 0, amount: 0 },
    { key: '31_60', label: '31–60 days', count: 0, amount: 0 },
    { key: '61_90', label: '61–90 days', count: 0, amount: 0 },
    { key: '90_PLUS', label: '90+ days', count: 0, amount: 0 },
  ];

  if (!party?.id) {
    return {
      creditLimit: 0,
      creditDays: 0,
      currentExposure: 0,
      projectedExposure: Math.max(0, prospectiveOrderAmount),
      availableHeadroom: 0,
      utilizationPct: 0,
      projectedUtilizationPct: 0,
      exceedsLimit: false,
      excessAmount: 0,
      activeOrderCount: 0,
      overdueOrders: [],
      overdueAmount: 0,
      oldestOrderAgeDays: 0,
      hasOverdueBreach: false,
      requiresOverride: false,
      ageingBuckets: buckets,
    };
  }

  const refStart = new Date(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  ).getTime();

  let currentExposure = 0;
  let activeOrderCount = 0;
  let oldestOrderAgeDays = 0;
  const overdueOrders: OverdueOrderItem[] = [];

  for (const ord of allOrders) {
    if (ord.partyId !== party.id) continue;
    if (excludeOrderId && ord.id === excludeOrderId) continue;
    if (ord.status === 'Closed' || ord.status === 'Cancelled') continue;

    const amt = Math.max(0, Number(ord.totalAmount) || 0);
    currentExposure += amt;
    activeOrderCount += 1;

    const parsedDate = parseDateYmd(ord.orderDate);
    const ageDays = parsedDate
      ? Math.max(0, Math.floor((refStart - parsedDate.getTime()) / (24 * 60 * 60 * 1000)))
      : 0;

    if (ageDays > oldestOrderAgeDays) {
      oldestOrderAgeDays = ageDays;
    }

    if (ageDays <= 30) {
      buckets[0].count += 1;
      buckets[0].amount += amt;
    } else if (ageDays <= 60) {
      buckets[1].count += 1;
      buckets[1].amount += amt;
    } else if (ageDays <= 90) {
      buckets[2].count += 1;
      buckets[2].amount += amt;
    } else {
      buckets[3].count += 1;
      buckets[3].amount += amt;
    }

    if (creditDays > 0 && ageDays > creditDays) {
      overdueOrders.push({
        orderId: ord.id,
        globalOrderNumber: ord.globalOrderNumber,
        partyOrderNumber: ord.partyOrderNumber,
        orderDate: ord.orderDate,
        ageDays,
        overdueByDays: ageDays - creditDays,
        amount: amt,
        status: ord.status,
      });
    }
  }

  overdueOrders.sort((a, b) => b.overdueByDays - a.overdueByDays);
  const overdueAmount = overdueOrders.reduce((sum, o) => sum + o.amount, 0);

  const safeProspective = Math.max(0, Number(prospectiveOrderAmount) || 0);
  const projectedExposure = currentExposure + safeProspective;

  const exceedsLimit = creditLimit > 0 && projectedExposure > creditLimit;
  const excessAmount = exceedsLimit ? projectedExposure - creditLimit : 0;
  const availableHeadroom =
    creditLimit > 0 ? Math.max(0, creditLimit - currentExposure) : 0;
  const utilizationPct =
    creditLimit > 0 ? Math.min(999, Math.round((currentExposure / creditLimit) * 100)) : 0;
  const projectedUtilizationPct =
    creditLimit > 0 ? Math.min(999, Math.round((projectedExposure / creditLimit) * 100)) : 0;

  const hasOverdueBreach = creditDays > 0 && overdueOrders.length > 0;
  const requiresOverride = exceedsLimit || hasOverdueBreach;

  return {
    creditLimit,
    creditDays,
    currentExposure,
    projectedExposure,
    availableHeadroom,
    utilizationPct,
    projectedUtilizationPct,
    exceedsLimit,
    excessAmount,
    activeOrderCount,
    overdueOrders,
    overdueAmount,
    oldestOrderAgeDays,
    hasOverdueBreach,
    requiresOverride,
    ageingBuckets: buckets,
  };
}

// =========================================================================
// 3. Safe Tally Expression Calculator (Ctrl+N) — Recursive Descent Parser
//    Supports +, -, *, /, parentheses, unary +/-, and Tally % shorthand
//    (e.g. "1000 + 5%" => 1050, "1000 - 10%" => 900, "240 * 185 + 5%" => 46620)
// =========================================================================

type CalcToken =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '%' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenizeCalc(input: string): CalcToken[] | null {
  const cleaned = input.replace(/,/g, '').replace(/[×xX]/g, '*').replace(/÷/g, '/');
  const tokens: CalcToken[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotSeen = false;
      while (i < cleaned.length && ((cleaned[i] >= '0' && cleaned[i] <= '9') || cleaned[i] === '.')) {
        if (cleaned[i] === '.') {
          if (dotSeen) return null;
          dotSeen = true;
        }
        numStr += cleaned[i];
        i++;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    return null;
  }

  return tokens;
}

export function evaluateTallyExpression(
  expression: string
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter an expression' };
  }

  const tokens = tokenizeCalc(trimmed);
  if (!tokens || tokens.length === 0) {
    return { ok: false, error: 'Invalid characters in expression' };
  }

  let pos = 0;
  const peek = (): CalcToken | undefined => tokens[pos];
  const consume = (): CalcToken | undefined => tokens[pos++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        // Check if right-hand term ends with a trailing `%` (Tally shorthand: A + B% = A * (1 + B/100))
        const startPos = pos;
        let right = parseTerm();
        const nextTok = peek();
        if (nextTok && nextTok.type === 'op' && nextTok.value === '%') {
          consume();
          const pctDelta = (left * right) / 100;
          left = tok.value === '+' ? left + pctDelta : left - pctDelta;
        } else {
          void startPos;
          left = tok.value === '+' ? left + right : left - right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        consume();
        let right = parseFactor();
        const nextTok = peek();
        if (nextTok && nextTok.type === 'op' && nextTok.value === '%') {
          consume();
          right = right / 100;
        }
        if (tok.value === '/') {
          if (right === 0) throw new Error('Division by zero');
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseFactor = (): number => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseFactor();
      return tok.value === '-' ? -val : val;
    }
    if (tok.type === 'num') {
      consume();
      return tok.value;
    }
    if (tok.type === 'lparen') {
      consume();
      const val = parseExpression();
      const closing = consume();
      if (!closing || closing.type !== 'rparen') {
        throw new Error('Missing closing parenthesis');
      }
      return val;
    }
    throw new Error('Invalid expression syntax');
  };

  try {
    let result = parseExpression();
    // Handle standalone percentage like "50%" -> 0.5
    const trailing = peek();
    if (trailing && trailing.type === 'op' && trailing.value === '%') {
      consume();
      result = result / 100;
    }
    if (pos < tokens.length) {
      return { ok: false, error: 'Unexpected token in expression' };
    }
    if (!Number.isFinite(result)) {
      return { ok: false, error: 'Result is not finite' };
    }
    const rounded = Math.round(result * 10000) / 10000;
    return { ok: true, value: rounded };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid expression',
    };
  }
}
