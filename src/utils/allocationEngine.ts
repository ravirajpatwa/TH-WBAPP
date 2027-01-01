import {
  type AllocationMode,
  type AllocationPreviewRow,
  type AutoAllocationStrategy,
  type ManualPackingAllocationInput,
  type OrderLineItem,
  type OrderStatus,
  type PackingAllocation,
  type PackingAllocationInputMode,
  type PackingSettlementSummary,
  type PackingSlipLineItem,
  type SalesOrder,
  computeOrderMetrics,
  getOrderPriorityRank,
  normalizeAutoAllocationStrategy,
  normalizePackingAllocationMode,
  recomputeOrderStatus,
} from '../types';

export const TOLERANCE_SETTLEMENT_RATIO = 0.95;

export function roundQty(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

function normalizeMatchText(value?: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findMatchingOrderLineIndices(
  psItem: Pick<PackingSlipLineItem, 'qualityName' | 'itemDescription'>,
  orderLines: OrderLineItem[],
  isPreferredOrder = false
): number[] {
  if (!Array.isArray(orderLines) || orderLines.length === 0) return [];
  const psQ = normalizeMatchText(psItem.qualityName);
  const psDesc = normalizeMatchText(psItem.itemDescription);

  if (!psQ && !psDesc) {
    return isPreferredOrder && orderLines.length === 1 ? [0] : [];
  }

  // 1. Exact quality name match (could match multiple shades on the same SO)
  const exactMatches: number[] = [];
  orderLines.forEach((line, idx) => {
    if (normalizeMatchText(line.itemName) === psQ) {
      exactMatches.push(idx);
    }
  });
  if (exactMatches.length > 0) return exactMatches;

  // 2. SKU token match in description or quality name
  const skuMatches: number[] = [];
  orderLines.forEach((line, idx) => {
    const sku = normalizeMatchText(line.sku);
    if (sku.length >= 2 && (psDesc.includes(sku) || psQ.includes(sku))) {
      skuMatches.push(idx);
    }
  });
  if (skuMatches.length > 0) return skuMatches;

  // 3. Substring match on item name
  const partialMatches: number[] = [];
  orderLines.forEach((line, idx) => {
    const lineName = normalizeMatchText(line.itemName);
    if (
      lineName.length >= 3 &&
      psQ.length >= 3 &&
      (lineName.includes(psQ) || psQ.includes(lineName))
    ) {
      partialMatches.push(idx);
    }
  });
  if (partialMatches.length > 0) return partialMatches;

  // 4. Single-line fallback ONLY when explicitly linked to a preferred Sales Order
  if (isPreferredOrder && orderLines.length === 1) {
    return [0];
  }
  return [];
}

function getCreatedTimestampSortKey(order: SalesOrder): string {
  const raw = order.createdAt;
  if (typeof raw === 'string') return raw;
  if (raw instanceof Date) return raw.toISOString();
  return '';
}

function compareOrdersFifoTieBreak(a: SalesOrder, b: SalesOrder): number {
  const dateCmp = (a.orderDate || '').localeCompare(b.orderDate || '');
  if (dateCmp !== 0) return dateCmp;
  const createdCmp = getCreatedTimestampSortKey(a).localeCompare(
    getCreatedTimestampSortKey(b)
  );
  if (createdCmp !== 0) return createdCmp;
  return (a.globalOrderNumber || a.id).localeCompare(
    b.globalOrderNumber || b.id
  );
}

function getOrderMaxLineRate(order: SalesOrder): number {
  const lines = order.lineItems || [];
  let maxRate = 0;
  for (const l of lines) {
    const r = Number(l.rate) || 0;
    if (r > maxRate) maxRate = r;
  }
  return maxRate;
}

export function sortOrdersByStrategy(
  orders: SalesOrder[],
  strategy: AutoAllocationStrategy = 'auto_fifo',
  preferredOrderId?: string
): SalesOrder[] {
  const pref = (preferredOrderId || '').trim();
  return [...orders].sort((a, b) => {
    if (pref) {
      const aPref = a.id === pref ? 0 : 1;
      const bPref = b.id === pref ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
    }
    if (strategy === 'auto_edd') {
      const aDue = (a.dueDate || '').trim() || '9999-99-99';
      const bDue = (b.dueDate || '').trim() || '9999-99-99';
      const dueCmp = aDue.localeCompare(bDue);
      if (dueCmp !== 0) return dueCmp;
      return compareOrdersFifoTieBreak(a, b);
    }
    if (strategy === 'auto_priority') {
      const prioCmp =
        getOrderPriorityRank(a.priority) - getOrderPriorityRank(b.priority);
      if (prioCmp !== 0) return prioCmp;
      return compareOrdersFifoTieBreak(a, b);
    }
    if (strategy === 'auto_highest_rate') {
      const rateDiff = getOrderMaxLineRate(b) - getOrderMaxLineRate(a);
      if (Math.abs(rateDiff) > 0.0001) return rateDiff;
      return compareOrdersFifoTieBreak(a, b);
    }
    return compareOrdersFifoTieBreak(a, b);
  });
}

export function sortOrdersFifo(
  orders: SalesOrder[],
  preferredOrderId?: string
): SalesOrder[] {
  return sortOrdersByStrategy(orders, 'auto_fifo', preferredOrderId);
}

export interface ComputeAllocationPlanInput {
  partyOrders: SalesOrder[];
  slipItems: PackingSlipLineItem[];
  slipBaleCount: number;
  preferredOrderId?: string;
  otherSlipAllocations?: PackingAllocation[];
  previousSlipAllocations?: PackingAllocation[];
  allocationMode?: PackingAllocationInputMode;
  manualAllocations?: ManualPackingAllocationInput[];
}

export interface ComputedAllocationPlan {
  rows: AllocationPreviewRow[];
  totalSlipQty: number;
  totalAllocatedQty: number;
  unallocatedQty: number;
  impactedOrderIds: string[];
  eligibleOrders: SalesOrder[];
}

interface LineWorkingState {
  order: SalesOrder;
  lineIndex: number;
  line: OrderLineItem;
  orderedQty: number;
  baseDispatched: number;
  allocatedNow: number;
  alreadySettledBeforeSlip: boolean;
  toleranceReopened: boolean;
}

export function computeFifoAllocationPlan(
  input: ComputeAllocationPlanInput
): ComputedAllocationPlan {
  const {
    partyOrders,
    slipItems,
    slipBaleCount,
    preferredOrderId = '',
    otherSlipAllocations = [],
    previousSlipAllocations = [],
    allocationMode: rawAllocationMode = 'auto_fifo',
    manualAllocations = [],
  } = input;

  const allocationMode = normalizePackingAllocationMode(rawAllocationMode);
  const activeAutoStrategy: AutoAllocationStrategy =
    allocationMode === 'manual'
      ? 'auto_fifo'
      : normalizeAutoAllocationStrategy(allocationMode);

  const otherMap = new Map<string, number>();
  for (const alloc of otherSlipAllocations) {
    if (!alloc.orderId || alloc.orderLineIndex < 0) continue;
    const key = `${alloc.orderId}:${alloc.orderLineIndex}`;
    otherMap.set(key, roundQty((otherMap.get(key) || 0) + (Number(alloc.allocatedQty) || 0)));
  }

  const prevSlipMap = new Map<string, number>();
  const prevSlipOrderIds = new Set<string>();
  for (const alloc of previousSlipAllocations) {
    if (!alloc.orderId || alloc.orderLineIndex < 0) continue;
    prevSlipOrderIds.add(alloc.orderId);
    const key = `${alloc.orderId}:${alloc.orderLineIndex}`;
    prevSlipMap.set(
      key,
      roundQty((prevSlipMap.get(key) || 0) + (Number(alloc.allocatedQty) || 0))
    );
  }

  const manualOrderIds = new Set(
    manualAllocations.map((m) => (m.orderId || '').trim()).filter(Boolean)
  );

  // Eligible orders for automatic allocation: active (not Draft/Cancelled/Closed), plus any order previously linked by this slip or explicitly chosen manually
  const eligibleOrders = sortOrdersByStrategy(
    partyOrders.filter((order) => {
      if (order.status === 'Draft' || order.status === 'Cancelled') return false;
      if (order.status === 'Closed') {
        return prevSlipOrderIds.has(order.id) || manualOrderIds.has(order.id);
      }
      return true;
    }),
    activeAutoStrategy,
    preferredOrderId
  );

  const lineStateMap = new Map<string, LineWorkingState>();
  for (const order of eligibleOrders) {
    (order.lineItems || []).forEach((line, lineIndex) => {
      const key = `${order.id}:${lineIndex}`;
      const orderedQty = roundQty(Math.max(0, Number(line.orderedQty) || 0));
      const currentDispatched = roundQty(Math.max(0, Number(line.dispatchedQty) || 0));
      const otherQty = otherMap.get(key) || 0;
      const prevThisSlipQty = prevSlipMap.get(key) || 0;
      // Preserve any legacy manual dispatch while accurately removing this slip's previous allocation on edit
      const baseDispatched = roundQty(
        Math.min(
          orderedQty,
          Math.max(otherQty, Math.max(0, currentDispatched - prevThisSlipQty))
        )
      );
      const toleranceReopened = Boolean(line.toleranceReopened);
      const alreadyToleranceSettled =
        !toleranceReopened &&
        prevThisSlipQty === 0 &&
        (Boolean(order.toleranceClosed) ||
          Boolean(line.toleranceSettled) ||
          (orderedQty > 0 && baseDispatched >= orderedQty * TOLERANCE_SETTLEMENT_RATIO));
      const alreadySettledBeforeSlip =
        orderedQty <= 0 || baseDispatched >= orderedQty || alreadyToleranceSettled;

      lineStateMap.set(key, {
        order,
        lineIndex,
        line,
        orderedQty,
        baseDispatched,
        allocatedNow: 0,
        alreadySettledBeforeSlip,
        toleranceReopened,
      });
    });
  }

  interface DraftAllocEntry {
    packingItemIndex: number;
    qualityName: string;
    unit: string;
    state: LineWorkingState | null;
    allocatedQty: number;
    allocationMode: AllocationMode;
    carriedExcess: boolean;
  }

  const draftEntries: DraftAllocEntry[] = [];
  let totalSlipQty = 0;

  // Group manual overrides by packingItemIndex
  const manualByItem = new Map<number, ManualPackingAllocationInput[]>();
  if (allocationMode === 'manual') {
    for (const m of manualAllocations) {
      const idx = Number(m.packingItemIndex);
      const qty = roundQty(Math.max(0, Number(m.allocatedQty) || 0));
      if (!Number.isInteger(idx) || idx < 0 || qty <= 0) continue;
      const list = manualByItem.get(idx) || [];
      list.push({ ...m, allocatedQty: qty });
      manualByItem.set(idx, list);
    }
  }

  const prefOrderIdTrimmed = (preferredOrderId || '').trim();

  slipItems.forEach((psItem, packingItemIndex) => {
    const packedQty = roundQty(Math.max(0, Number(psItem.quantity) || 0));
    if (packedQty <= 0) return;
    totalSlipQty = roundQty(totalSlipQty + packedQty);

    const qualityName = (psItem.qualityName || psItem.itemDescription || 'Item').trim();
    const unit = (psItem.unit || 'PAIRS').trim() || 'PAIRS';

    let remaining = packedQty;

    if (allocationMode === 'manual') {
      const overrides = manualByItem.get(packingItemIndex) || [];
      let allocatedOrderCount = 0;
      for (const override of overrides) {
        if (remaining <= 0) break;
        const key = `${override.orderId}:${override.orderLineIndex}`;
        const state = lineStateMap.get(key);
        if (!state) continue;
        const take = roundQty(Math.min(remaining, override.allocatedQty));
        if (take <= 0) continue;
        state.allocatedNow = roundQty(state.allocatedNow + take);
        remaining = roundQty(remaining - take);
        draftEntries.push({
          packingItemIndex,
          qualityName,
          unit,
          state,
          allocatedQty: take,
          allocationMode: 'manual',
          carriedExcess: allocatedOrderCount > 0,
        });
        allocatedOrderCount += 1;
      }
      if (remaining > 0) {
        draftEntries.push({
          packingItemIndex,
          qualityName,
          unit,
          state: null,
          allocatedQty: remaining,
          allocationMode: 'excess',
          carriedExcess: false,
        });
      }
      return;
    }

    // Collect candidate matching lines across eligible party orders
    const candidateStates: LineWorkingState[] = [];
    for (const order of eligibleOrders) {
      if (order.status === 'Closed' || order.toleranceClosed) continue;
      const isPref = Boolean(prefOrderIdTrimmed && order.id === prefOrderIdTrimmed);
      const matchingIndices = findMatchingOrderLineIndices(
        psItem,
        order.lineItems || [],
        isPref
      );
      for (const lineIdx of matchingIndices) {
        const state = lineStateMap.get(`${order.id}:${lineIdx}`);
        if (!state || state.alreadySettledBeforeSlip) continue;
        candidateStates.push(state);
      }
    }

    // For Highest Rate First, rank candidate lines directly by each line's booked unit rate DESC
    // (still honoring an explicitly linked preferredOrderId first, with FIFO tie-breaker).
    if (activeAutoStrategy === 'auto_highest_rate' && candidateStates.length > 1) {
      candidateStates.sort((a, b) => {
        if (prefOrderIdTrimmed) {
          const aPref = a.order.id === prefOrderIdTrimmed ? 0 : 1;
          const bPref = b.order.id === prefOrderIdTrimmed ? 0 : 1;
          if (aPref !== bPref) return aPref - bPref;
        }
        const rateDiff = (Number(b.line.rate) || 0) - (Number(a.line.rate) || 0);
        if (Math.abs(rateDiff) > 0.0001) return rateDiff;
        const fifoCmp = compareOrdersFifoTieBreak(a.order, b.order);
        if (fifoCmp !== 0) return fifoCmp;
        return a.lineIndex - b.lineIndex;
      });
    }

    let matchedCountForItem = 0;
    for (const state of candidateStates) {
      if (remaining <= 0) break;

      const lineRemaining = roundQty(
        Math.max(0, state.orderedQty - (state.baseDispatched + state.allocatedNow))
      );
      if (lineRemaining <= 0) continue;

      const take = roundQty(Math.min(remaining, lineRemaining));
      if (take <= 0) continue;

      state.allocatedNow = roundQty(state.allocatedNow + take);
      remaining = roundQty(remaining - take);
      draftEntries.push({
        packingItemIndex,
        qualityName,
        unit,
        state,
        allocatedQty: take,
        allocationMode: activeAutoStrategy,
        carriedExcess: matchedCountForItem > 0,
      });
      matchedCountForItem += 1;
    }

    if (remaining > 0) {
      draftEntries.push({
        packingItemIndex,
        qualityName,
        unit,
        state: null,
        allocatedQty: remaining,
        allocationMode: 'excess',
        carriedExcess: false,
      });
    }
  });

  // Compute proportional bales per row and final settlement effects
  const safeSlipBales = roundQty(Math.max(0, Number(slipBaleCount) || 0));
  const runningDispatchedByKey = new Map<string, number>();
  const rows: AllocationPreviewRow[] = [];
  const impactedOrderSet = new Set<string>();
  let totalAllocatedQty = 0;
  let unallocatedQty = 0;

  for (const entry of draftEntries) {
    const allocatedBales =
      totalSlipQty > 0 && safeSlipBales > 0
        ? roundQty((entry.allocatedQty / totalSlipQty) * safeSlipBales)
        : 0;

    if (!entry.state) {
      unallocatedQty = roundQty(unallocatedQty + entry.allocatedQty);
      rows.push({
        packingItemIndex: entry.packingItemIndex,
        qualityName: entry.qualityName,
        unit: entry.unit,
        orderId: '',
        orderNumber: '',
        partyOrderNumber: '',
        orderDate: '',
        orderDueDate: '',
        orderPriority: undefined,
        orderLineIndex: -1,
        orderLineName: '',
        orderLineShade: '',
        orderLineRate: 0,
        orderedQty: 0,
        dispatchedBefore: 0,
        pendingBefore: 0,
        allocatedQty: entry.allocatedQty,
        allocatedBales,
        dispatchedAfter: 0,
        pendingAfter: 0,
        allocationMode: 'excess',
        settlementEffect: 'unallocated_excess',
        carriedExcess: false,
      });
      continue;
    }

    const { order, lineIndex, line, orderedQty, baseDispatched, toleranceReopened } =
      entry.state;
    const key = `${order.id}:${lineIndex}`;
    const prevRunning = runningDispatchedByKey.has(key)
      ? runningDispatchedByKey.get(key)!
      : baseDispatched;
    const dispatchedAfter = roundQty(prevRunning + entry.allocatedQty);
    runningDispatchedByKey.set(key, dispatchedAfter);

    const finalLineDispatched = roundQty(baseDispatched + entry.state.allocatedNow);
    let settlementEffect: AllocationPreviewRow['settlementEffect'] = 'partial';
    if (orderedQty > 0 && finalLineDispatched >= orderedQty) {
      settlementEffect = 'settled';
    } else if (
      orderedQty > 0 &&
      finalLineDispatched >= orderedQty * TOLERANCE_SETTLEMENT_RATIO &&
      !toleranceReopened
    ) {
      settlementEffect = 'tolerance_settled';
    }

    const pendingBefore = roundQty(Math.max(0, orderedQty - prevRunning));
    const pendingAfter =
      settlementEffect === 'settled' || settlementEffect === 'tolerance_settled'
        ? 0
        : roundQty(Math.max(0, orderedQty - dispatchedAfter));

    totalAllocatedQty = roundQty(totalAllocatedQty + entry.allocatedQty);
    impactedOrderSet.add(order.id);

    rows.push({
      packingItemIndex: entry.packingItemIndex,
      qualityName: entry.qualityName,
      unit: entry.unit || line.unit || 'PAIRS',
      orderId: order.id,
      orderNumber: order.globalOrderNumber,
      partyOrderNumber: order.partyOrderNumber || '',
      orderDate: order.orderDate,
      orderDueDate: order.dueDate || '',
      orderPriority: order.priority,
      orderLineIndex: lineIndex,
      orderLineName: line.itemName,
      orderLineShade: line.shade || 'Standard',
      orderLineRate: Math.max(0, Number(line.rate) || 0),
      orderedQty,
      dispatchedBefore: prevRunning,
      pendingBefore,
      allocatedQty: entry.allocatedQty,
      allocatedBales,
      dispatchedAfter,
      pendingAfter,
      allocationMode: entry.allocationMode,
      settlementEffect,
      carriedExcess: entry.carriedExcess,
    });
  }

  return {
    rows,
    totalSlipQty,
    totalAllocatedQty,
    unallocatedQty,
    impactedOrderIds: Array.from(impactedOrderSet),
    eligibleOrders,
  };
}

export interface RecomputedOrderSettlement {
  lineItems: OrderLineItem[];
  totalOrderedQty: number;
  totalDispatchedQty: number;
  dispatchedBales: number;
  toleranceClosed: boolean;
  status: OrderStatus;
  previousStatus: OrderStatus;
  settledFully: boolean;
  settledByTolerance: boolean;
}

export function recomputeOrderAfterAllocations(params: {
  order: SalesOrder;
  previousSlipAllocationsForOrder: PackingAllocation[];
  nextSlipAllocationsForOrder: Array<
    Pick<PackingAllocation, 'orderLineIndex' | 'allocatedQty' | 'allocatedBales'>
  >;
  otherSlipAllocationsForOrder: PackingAllocation[];
}): RecomputedOrderSettlement {
  const {
    order,
    previousSlipAllocationsForOrder,
    nextSlipAllocationsForOrder,
    otherSlipAllocationsForOrder,
  } = params;

  const prevByLine = new Map<number, number>();
  for (const a of previousSlipAllocationsForOrder) {
    if (a.orderLineIndex < 0) continue;
    prevByLine.set(
      a.orderLineIndex,
      roundQty((prevByLine.get(a.orderLineIndex) || 0) + (Number(a.allocatedQty) || 0))
    );
  }

  const otherByLine = new Map<number, number>();
  let otherBales = 0;
  for (const a of otherSlipAllocationsForOrder) {
    otherBales = roundQty(otherBales + (Number(a.allocatedBales) || 0));
    if (a.orderLineIndex < 0) continue;
    otherByLine.set(
      a.orderLineIndex,
      roundQty((otherByLine.get(a.orderLineIndex) || 0) + (Number(a.allocatedQty) || 0))
    );
  }

  const nextByLine = new Map<number, number>();
  let nextBales = 0;
  for (const a of nextSlipAllocationsForOrder) {
    nextBales = roundQty(nextBales + (Number(a.allocatedBales) || 0));
    if (a.orderLineIndex < 0) continue;
    nextByLine.set(
      a.orderLineIndex,
      roundQty((nextByLine.get(a.orderLineIndex) || 0) + (Number(a.allocatedQty) || 0))
    );
  }

  const updatedLines: OrderLineItem[] = (order.lineItems || []).map((line, idx) => {
    const orderedQty = roundQty(Math.max(0, Number(line.orderedQty) || 0));
    const currentDispatched = roundQty(Math.max(0, Number(line.dispatchedQty) || 0));
    const prevSlipQty = prevByLine.get(idx) || 0;
    const otherQty = otherByLine.get(idx) || 0;
    const nextSlipQty = nextByLine.get(idx) || 0;

    const baseWithoutThisSlip = roundQty(
      Math.max(otherQty, Math.max(0, currentDispatched - prevSlipQty))
    );
    const nextDispatched = roundQty(
      Math.min(orderedQty, baseWithoutThisSlip + nextSlipQty)
    );

    const reopened = Boolean(line.toleranceReopened);
    let toleranceSettled = false;
    let settlementNote = '';

    if (orderedQty > 0 && nextDispatched >= orderedQty) {
      toleranceSettled = false;
      settlementNote = '';
    } else if (
      orderedQty > 0 &&
      nextDispatched >= orderedQty * TOLERANCE_SETTLEMENT_RATIO &&
      !reopened
    ) {
      toleranceSettled = true;
      settlementNote = 'Auto-settled (±5% tolerance)';
    }

    const nextLine: OrderLineItem = {
      ...line,
      orderedQty,
      dispatchedQty: nextDispatched,
    };
    if (toleranceSettled) {
      nextLine.toleranceSettled = true;
      nextLine.settlementNote = settlementNote;
    } else {
      delete nextLine.toleranceSettled;
      if (nextLine.settlementNote === 'Auto-settled (±5% tolerance)') {
        delete nextLine.settlementNote;
      }
    }
    return nextLine;
  });

  const allLinesPositive = updatedLines.filter((l) => l.orderedQty > 0);
  const allLinesSettled =
    allLinesPositive.length > 0 &&
    allLinesPositive.every(
      (l) => l.dispatchedQty >= l.orderedQty || Boolean(l.toleranceSettled)
    );
  const anyLineToleranceSettled = allLinesPositive.some((l) =>
    Boolean(l.toleranceSettled)
  );

  // Order-level toleranceClosed is true when all lines are settled and at least one relied on ±5% tolerance
  // (or preserved if the user manually set toleranceClosed on a >=95% order without reopening)
  const rawTotalOrdered = allLinesPositive.reduce((s, l) => s + l.orderedQty, 0);
  const rawTotalDispatched = allLinesPositive.reduce((s, l) => s + l.dispatchedQty, 0);
  const nextToleranceClosed =
    (allLinesSettled && anyLineToleranceSettled) ||
    (Boolean(order.toleranceClosed) &&
      rawTotalOrdered > 0 &&
      rawTotalDispatched >= rawTotalOrdered * TOLERANCE_SETTLEMENT_RATIO &&
      rawTotalDispatched < rawTotalOrdered);

  const metrics = computeOrderMetrics(updatedLines, nextToleranceClosed);
  const nextStatus = recomputeOrderStatus(
    order.status,
    metrics.totalOrderedQty,
    metrics.totalDispatchedQty,
    order.invoiceNumber || '',
    order.lrNumber || '',
    nextToleranceClosed,
    metrics.lineItems
  );

  const dispatchedBales = roundQty(Math.max(0, otherBales + nextBales));

  return {
    lineItems: metrics.lineItems,
    totalOrderedQty: metrics.totalOrderedQty,
    totalDispatchedQty: metrics.totalDispatchedQty,
    dispatchedBales,
    toleranceClosed: nextToleranceClosed,
    status: nextStatus,
    previousStatus: order.status,
    settledFully: allLinesSettled && !anyLineToleranceSettled,
    settledByTolerance: allLinesSettled && anyLineToleranceSettled,
  };
}

export function buildSettlementSummary(params: {
  settledOrders: string[];
  toleranceSettledOrders: string[];
  partiallyUpdatedOrders: string[];
  totalAllocatedQty: number;
  unallocatedQty: number;
}): PackingSettlementSummary {
  const parts: string[] = [];
  if (params.settledOrders.length > 0) {
    parts.push(`Settled ${params.settledOrders.join(', ')}`);
  }
  if (params.toleranceSettledOrders.length > 0) {
    parts.push(
      `Auto-settled (±5%) ${params.toleranceSettledOrders.join(', ')}`
    );
  }
  if (params.partiallyUpdatedOrders.length > 0) {
    parts.push(`Allocated to ${params.partiallyUpdatedOrders.join(', ')}`);
  }
  if (params.unallocatedQty > 0) {
    parts.push(`${params.unallocatedQty} unallocated excess`);
  }
  return {
    ...params,
    message:
      parts.length > 0
        ? parts.join(' · ')
        : 'Packing slip saved (no matching open Sales Orders)',
  };
}
