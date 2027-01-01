import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import {
  CurrencyCode,
  formatMoney,
  getRolePermissions,
  getStatusTextClass,
  OrderStatus,
  PackingSlip,
  SalesOrder,
  UserRole,
  WaitingItemGroup,
} from '../types';
import { LiveFlipTile, useStaggeredTileWave } from './LiveFlipTile';

type KpiCardId =
  | 'value'
  | 'pending'
  | 'dispatched'
  | 'queue'
  | 'fulfillmentTime'
  | 'fulfillmentGrowth'
  | 'topTrending';

const KPI_TILE_IDS: readonly KpiCardId[] = [
  'value',
  'pending',
  'dispatched',
  'queue',
  'fulfillmentTime',
  'fulfillmentGrowth',
  'topTrending',
];

type TrendingLens = 'combined' | 'orderwise' | 'packingwise';

function parseIsoDayMs(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const dt = new Date(year, month, day);
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const fallback = new Date(trimmed);
  if (Number.isNaN(fallback.getTime())) return null;
  return new Date(
    fallback.getFullYear(),
    fallback.getMonth(),
    fallback.getDate()
  ).getTime();
}

function parseUnknownDayMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'string') return parseIsoDayMs(value);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(
      value.getFullYear(),
      value.getMonth(),
      value.getDate()
    ).getTime();
  }
  if (typeof value === 'object') {
    const obj = value as { seconds?: number; _seconds?: number };
    const sec = obj.seconds ?? obj._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      const dt = new Date(sec * 1000);
      return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
    }
  }
  return null;
}

function buildSparklineGeometry(
  values: number[],
  width: number,
  height: number,
  padX: number,
  padY: number,
  baselineValue?: number
) {
  const safeValues = values.length >= 2 ? values : [0, ...values, 0];
  const maxVal = Math.max(1, ...safeValues, baselineValue ?? 0);
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const stepX = innerW / Math.max(1, safeValues.length - 1);

  const points = safeValues.map((val, idx) => {
    const x = padX + idx * stepX;
    const ratio = val / maxVal;
    const y = padY + innerH - ratio * innerH;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, val };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  const bottomY = Math.round((height - padY) * 10) / 10;
  const areaPath = `${linePath} L ${last.x} ${bottomY} L ${first.x} ${bottomY} Z`;

  const baselineY =
    baselineValue !== undefined
      ? Math.round((padY + innerH - (baselineValue / maxVal) * innerH) * 10) / 10
      : null;

  return { points, linePath, areaPath, last, baselineY };
}

interface DashboardKpiStripProps {
  role: UserRole;
  currency: CurrencyCode;
  orders: SalesOrder[];
  packingSlips?: PackingSlip[];
  waitingGroups: WaitingItemGroup[];
  partyCount: number;
  onNavigateFilteredOrders: (status: 'ALL' | OrderStatus) => void;
  onNavigateWaitingSearch: (searchText: string) => void;
  onNavigatePacking?: () => void;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  autoFlipEnabled?: boolean;
}

export const DashboardKpiStrip: React.FC<DashboardKpiStripProps> = ({
  role,
  currency,
  orders,
  packingSlips = [],
  waitingGroups,
  partyCount,
  onNavigateFilteredOrders,
  onNavigateWaitingSearch,
  onNavigatePacking,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  autoFlipEnabled = true,
}) => {
  const perms = getRolePermissions(role);
  const [activeCard, setActiveCard] = useState<KpiCardId | null>(null);
  const [trendingLens, setTrendingLens] = useState<TrendingLens>('combined');
  const closeTimerRef = useRef<number | null>(null);

  const kpiWave = useStaggeredTileWave(KPI_TILE_IDS, {
    enabled: autoFlipEnabled,
    stepIntervalMs: 3400,
    holdBackMs: 5200,
    initialDelayMs: 2200,
  });

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openCard = (id: KpiCardId) => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    clearCloseTimer();
    setActiveCard(id);
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setActiveCard(null);
    }, 120);
  };

  useEffect(() => {
    return () => clearCloseTimer();
  }, []);

  useEffect(() => {
    if (!activeCard) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearCloseTimer();
        setActiveCard(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCard]);

  const metrics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'Cancelled');
    const totalBookValue = activeOrders.reduce((s, o) => s + o.totalAmount, 0);
    const totalOrderedUnits = activeOrders.reduce((s, o) => s + o.totalOrderedQty, 0);
    const totalDispatchedUnits = activeOrders.reduce(
      (s, o) => s + o.totalDispatchedQty,
      0
    );
    const totalPendingUnits = waitingGroups.reduce(
      (s, g) => s + g.totalPendingQty,
      0
    );

    const overallFulfillmentPct =
      totalOrderedUnits > 0
        ? Math.min(100, Math.round((totalDispatchedUnits / totalOrderedUnits) * 100))
        : 0;
    const remainingPct =
      totalOrderedUnits > 0
        ? Math.min(100, Math.round((totalPendingUnits / totalOrderedUnits) * 100))
        : 0;

    // Status counts across active orders
    const draftOrders = activeOrders.filter((o) => o.status === 'Draft');
    const openOrders = activeOrders.filter((o) => o.status === 'Open');
    const partialOrders = activeOrders.filter(
      (o) => o.status === 'Partially Shipped'
    );
    const readyOrders = activeOrders.filter((o) => o.status === 'Ready to Close');
    const closedOrders = activeOrders.filter((o) => o.status === 'Closed');

    const draftCount = draftOrders.length;
    const openCount = openOrders.length;
    const partialCount = partialOrders.length;
    const readyToCloseCount = readyOrders.length;
    const closedCount = closedOrders.length;
    const actionQueueCount = draftCount + readyToCloseCount;

    const draftValue = draftOrders.reduce((s, o) => s + o.totalAmount, 0);
    const readyToCloseValue = readyOrders.reduce((s, o) => s + o.totalAmount, 0);

    // Accurate dispatched vs pending financial split across active orders
    let dispatchedValue = 0;
    let pendingValue = 0;

    for (const o of activeOrders) {
      if (o.lineItems.length > 0) {
        const taxFactor = o.subtotal > 0 ? o.totalAmount / o.subtotal : 1;
        let orderDispatchedVal = 0;
        let orderPendingVal = 0;
        for (const line of o.lineItems) {
          const effDispatched = Math.min(line.dispatchedQty, line.orderedQty);
          const effPending = Math.max(0, line.orderedQty - line.dispatchedQty);
          orderDispatchedVal += effDispatched * line.rate * taxFactor;
          if (o.status !== 'Closed') {
            orderPendingVal += effPending * line.rate * taxFactor;
          }
        }
        dispatchedValue += orderDispatchedVal;
        pendingValue += orderPendingVal;
      } else if (o.status === 'Closed') {
        dispatchedValue += o.totalAmount;
      } else {
        const ratio =
          o.totalOrderedQty > 0
            ? Math.min(1, o.totalDispatchedQty / o.totalOrderedQty)
            : 0;
        dispatchedValue += o.totalAmount * ratio;
        pendingValue += o.totalAmount * (1 - ratio);
      }
    }

    const totalSplitValue = dispatchedValue + pendingValue;
    const dispatchedValuePct =
      totalSplitValue > 0 ? Math.round((dispatchedValue / totalSplitValue) * 100) : 0;
    const pendingValuePct =
      totalSplitValue > 0 ? Math.max(0, 100 - dispatchedValuePct) : 0;

    const actionQueueSharePct =
      activeOrders.length > 0
        ? Math.round((actionQueueCount / activeOrders.length) * 100)
        : 0;

    // Top 3 parties by order value & dispatched units (Staff)
    const partyMap = new Map<
      string,
      {
        partyId: string;
        partyName: string;
        orderCount: number;
        totalValue: number;
        orderedQty: number;
        dispatchedQty: number;
      }
    >();

    // Top 3 items by order value & dispatched units (Client portal fallback)
    const itemMap = new Map<
      string,
      {
        key: string;
        itemName: string;
        sku: string;
        unit: string;
        totalValue: number;
        orderedQty: number;
        dispatchedQty: number;
      }
    >();

    for (const o of activeOrders) {
      const pKey = o.partyId || o.partyName;
      const existingParty = partyMap.get(pKey) || {
        partyId: o.partyId,
        partyName: o.partyName,
        orderCount: 0,
        totalValue: 0,
        orderedQty: 0,
        dispatchedQty: 0,
      };
      existingParty.orderCount += 1;
      existingParty.totalValue += o.totalAmount;
      existingParty.orderedQty += o.totalOrderedQty;
      existingParty.dispatchedQty += o.totalDispatchedQty;
      partyMap.set(pKey, existingParty);

      const taxFactor = o.subtotal > 0 ? o.totalAmount / o.subtotal : 1;
      for (const line of o.lineItems) {
        const iKey = line.sku || line.itemName;
        const existingItem = itemMap.get(iKey) || {
          key: iKey,
          itemName: line.itemName,
          sku: line.sku,
          unit: line.unit,
          totalValue: 0,
          orderedQty: 0,
          dispatchedQty: 0,
        };
        existingItem.totalValue += line.orderedQty * line.rate * taxFactor;
        existingItem.orderedQty += line.orderedQty;
        existingItem.dispatchedQty += line.dispatchedQty;
        itemMap.set(iKey, existingItem);
      }
    }

    const topPartiesByValue = Array.from(partyMap.values())
      .sort((a, b) => b.totalValue - a.totalValue)
      .slice(0, 3);

    const topPartiesByDispatched = Array.from(partyMap.values())
      .filter((p) => p.dispatchedQty > 0)
      .sort((a, b) => b.dispatchedQty - a.dispatchedQty)
      .slice(0, 3);

    const topItemsByValue = Array.from(itemMap.values())
      .sort((a, b) => b.totalValue - a.totalValue)
      .slice(0, 3);

    const topItemsByDispatched = Array.from(itemMap.values())
      .filter((i) => i.dispatchedQty > 0)
      .sort((a, b) => b.dispatchedQty - a.dispatchedQty)
      .slice(0, 3);

    const topWaitingItems = [...waitingGroups]
      .sort((a, b) => b.totalPendingQty - a.totalPendingQty)
      .slice(0, 3);

    // Priority actionable orders: Ready to Close first, then Drafts, sorted by value desc
    const topActionOrders = [...readyOrders, ...draftOrders]
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'Ready to Close' ? -1 : 1;
        }
        return b.totalAmount - a.totalAmount;
      })
      .slice(0, 3);

    const dispatchedTargetStatus: 'ALL' | OrderStatus =
      partialCount > 0
        ? 'Partially Shipped'
        : closedCount > 0
        ? 'Closed'
        : 'ALL';

    const dispatchedTargetLabel =
      dispatchedTargetStatus === 'Partially Shipped'
        ? 'Partially Shipped Orders'
        : dispatchedTargetStatus === 'Closed'
        ? 'Closed Orders'
        : 'Sales Orders';

    const queueTargetStatus: 'ALL' | OrderStatus =
      draftCount > 0
        ? 'Draft'
        : readyToCloseCount > 0
        ? 'Ready to Close'
        : 'ALL';

    const queueTargetLabel =
      queueTargetStatus === 'Draft'
        ? 'Draft Orders'
        : queueTargetStatus === 'Ready to Close'
        ? 'Ready to Close Orders'
        : 'Sales Orders';

    // Average Order Fulfillment Time (days) across all open/in-progress orders
    const now = new Date();
    const todayMidnightMs = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const MS_PER_DAY = 86_400_000;

    const openPipelineOrders = activeOrders.filter(
      (o) =>
        o.status === 'Open' ||
        o.status === 'Partially Shipped' ||
        o.status === 'Ready to Close'
    );

    const fulfillmentAges = openPipelineOrders.map((order) => {
      const startMs =
        parseIsoDayMs(order.orderDate) ??
        (typeof order.createdAt === 'string'
          ? parseIsoDayMs(order.createdAt)
          : null) ??
        todayMidnightMs;
      const elapsedDays = Math.max(
        0,
        Math.round((todayMidnightMs - startMs) / MS_PER_DAY)
      );
      const dueMs = parseIsoDayMs(order.dueDate);
      const isOverdue = dueMs !== null && todayMidnightMs > dueMs;
      const overdueDays =
        dueMs !== null && todayMidnightMs > dueMs
          ? Math.round((todayMidnightMs - dueMs) / MS_PER_DAY)
          : 0;
      return {
        order,
        elapsedDays,
        isOverdue,
        overdueDays,
      };
    });

    const openPipelineCount = fulfillmentAges.length;
    const avgFulfillmentDays =
      openPipelineCount > 0
        ? Math.round(
            (fulfillmentAges.reduce((sum, item) => sum + item.elapsedDays, 0) /
              openPipelineCount) *
              10
          ) / 10
        : null;
    const maxFulfillmentDays =
      openPipelineCount > 0
        ? Math.max(...fulfillmentAges.map((item) => item.elapsedDays))
        : 0;
    const overdueOpenCount = fulfillmentAges.filter((item) => item.isOverdue).length;
    const aging0To7Count = fulfillmentAges.filter(
      (item) => item.elapsedDays <= 7
    ).length;
    const aging8To14Count = fulfillmentAges.filter(
      (item) => item.elapsedDays >= 8 && item.elapsedDays <= 14
    ).length;
    const aging15PlusCount = fulfillmentAges.filter(
      (item) => item.elapsedDays >= 15
    ).length;
    const overdueSharePct =
      openPipelineCount > 0
        ? Math.round((overdueOpenCount / openPipelineCount) * 100)
        : 0;

    const slowestOpenOrders = [...fulfillmentAges]
      .sort((a, b) => {
        if (b.elapsedDays !== a.elapsedDays) {
          return b.elapsedDays - a.elapsedDays;
        }
        return b.order.totalAmount - a.order.totalAmount;
      })
      .slice(0, 3);

    const fulfillmentTargetStatus: 'ALL' | OrderStatus =
      openCount > 0
        ? 'Open'
        : partialCount > 0
        ? 'Partially Shipped'
        : readyToCloseCount > 0
        ? 'Ready to Close'
        : 'ALL';

    const fulfillmentTargetLabel =
      fulfillmentTargetStatus === 'Open'
        ? 'Open Orders'
        : fulfillmentTargetStatus === 'Partially Shipped'
        ? 'Partially Shipped Orders'
        : fulfillmentTargetStatus === 'Ready to Close'
        ? 'Ready to Close Orders'
        : 'Sales Orders';

    // Fulfillment Growth Trend: last 30 days vs previous 30 days
    const currentWindowStartMs = todayMidnightMs - 29 * MS_PER_DAY;
    const previousWindowStartMs = todayMidnightMs - 59 * MS_PER_DAY;
    const previousWindowEndMs = todayMidnightMs - 30 * MS_PER_DAY;

    const fulfilledOrdersWithDate = activeOrders
      .filter(
        (o) =>
          o.status === 'Closed' ||
          o.status === 'Ready to Close' ||
          (o.status !== 'Draft' &&
            o.totalOrderedQty > 0 &&
            o.totalDispatchedQty >= o.totalOrderedQty)
      )
      .map((order) => {
        const fulfilledMs =
          parseUnknownDayMs(order.updatedAt) ??
          parseIsoDayMs(order.orderDate) ??
          parseUnknownDayMs(order.createdAt) ??
          todayMidnightMs;
        return { order, fulfilledMs };
      });

    const current30Fulfilled = fulfilledOrdersWithDate.filter(
      (item) =>
        item.fulfilledMs >= currentWindowStartMs &&
        item.fulfilledMs <= todayMidnightMs
    );
    const previous30Fulfilled = fulfilledOrdersWithDate.filter(
      (item) =>
        item.fulfilledMs >= previousWindowStartMs &&
        item.fulfilledMs <= previousWindowEndMs
    );

    const current30FulfilledCount = current30Fulfilled.length;
    const previous30FulfilledCount = previous30Fulfilled.length;
    const current30FulfilledUnits = current30Fulfilled.reduce(
      (sum, item) => sum + item.order.totalDispatchedQty,
      0
    );
    const previous30FulfilledUnits = previous30Fulfilled.reduce(
      (sum, item) => sum + item.order.totalDispatchedQty,
      0
    );

    const fulfillmentGrowthPct =
      previous30FulfilledCount > 0
        ? Math.round(
            ((current30FulfilledCount - previous30FulfilledCount) /
              previous30FulfilledCount) *
              100
          )
        : current30FulfilledCount > 0
        ? 100
        : 0;

    // 10 x 3-day buckets across the last 30 days for the sparkline
    const BUCKET_COUNT = 10;
    const DAYS_PER_BUCKET = 3;
    const sparklineBuckets = Array.from({ length: BUCKET_COUNT }, () => 0);
    for (const item of current30Fulfilled) {
      const daysSinceStart = Math.floor(
        (item.fulfilledMs - currentWindowStartMs) / MS_PER_DAY
      );
      const bucketIdx = Math.max(
        0,
        Math.min(BUCKET_COUNT - 1, Math.floor(daysSinceStart / DAYS_PER_BUCKET))
      );
      sparklineBuckets[bucketIdx] += 1;
    }

    const previous30BucketAvg =
      previous30FulfilledCount > 0
        ? Math.round((previous30FulfilledCount / BUCKET_COUNT) * 100) / 100
        : 0;

    const recentFulfilledOrders = [...current30Fulfilled]
      .sort((a, b) => b.fulfilledMs - a.fulfilledMs)
      .slice(0, 3);

    const growthTargetStatus: 'ALL' | OrderStatus =
      closedCount > 0
        ? 'Closed'
        : readyToCloseCount > 0
        ? 'Ready to Close'
        : 'ALL';

    const growthTargetLabel =
      growthTargetStatus === 'Closed'
        ? 'Closed Orders'
        : growthTargetStatus === 'Ready to Close'
        ? 'Ready to Close Orders'
        : 'Sales Orders';

    // Top Trending Item (Orderwise + Packing wise)
    interface TrendingItemEntry {
      key: string;
      itemName: string;
      sku: string;
      unit: string;
      orderedQty: number;
      orderCount: number;
      orderValue: number;
      packedQty: number;
      packingSlipCount: number;
      packedValue: number;
      combinedQty: number;
      combinedDocs: number;
      combinedValue: number;
    }

    const trendingMap = new Map<string, TrendingItemEntry>();

    for (const o of activeOrders) {
      const seenInOrder = new Set<string>();
      for (const l of o.lineItems) {
        const displayName = (l.itemName || l.sku || '').trim();
        if (!displayName) continue;
        const key = displayName.toLowerCase();
        const existing = trendingMap.get(key) ?? {
          key,
          itemName: displayName,
          sku: l.sku || '',
          unit: l.unit || 'Mtr',
          orderedQty: 0,
          orderCount: 0,
          orderValue: 0,
          packedQty: 0,
          packingSlipCount: 0,
          packedValue: 0,
          combinedQty: 0,
          combinedDocs: 0,
          combinedValue: 0,
        };
        if (!existing.sku && l.sku) existing.sku = l.sku;
        if (!existing.unit && l.unit) existing.unit = l.unit;
        const qty = Math.max(0, Number(l.orderedQty) || 0);
        const val = Math.max(0, Number(l.amount) || qty * (Number(l.rate) || 0));
        existing.orderedQty += qty;
        existing.orderValue += val;
        if (!seenInOrder.has(key)) {
          existing.orderCount += 1;
          seenInOrder.add(key);
        }
        trendingMap.set(key, existing);
      }
    }

    for (const slip of packingSlips) {
      const seenInSlip = new Set<string>();
      const slipItems = Array.isArray(slip.items) ? slip.items : [];
      for (const pItem of slipItems) {
        const displayName = (pItem.qualityName || pItem.itemDescription || '').trim();
        if (!displayName) continue;
        const key = displayName.toLowerCase();
        const existing = trendingMap.get(key) ?? {
          key,
          itemName: displayName,
          sku: '',
          unit: pItem.unit || 'Mtr',
          orderedQty: 0,
          orderCount: 0,
          orderValue: 0,
          packedQty: 0,
          packingSlipCount: 0,
          packedValue: 0,
          combinedQty: 0,
          combinedDocs: 0,
          combinedValue: 0,
        };
        if (!existing.unit && pItem.unit) existing.unit = pItem.unit;
        const qty = Math.max(0, Number(pItem.quantity) || 0);
        const val = Math.max(0, Number(pItem.total) || qty * (Number(pItem.rate) || 0));
        existing.packedQty += qty;
        existing.packedValue += val;
        if (!seenInSlip.has(key)) {
          existing.packingSlipCount += 1;
          seenInSlip.add(key);
        }
        trendingMap.set(key, existing);
      }
    }

    const allTrendingItems = Array.from(trendingMap.values()).map((entry) => ({
      ...entry,
      combinedQty: Math.round((entry.orderedQty + entry.packedQty) * 100) / 100,
      combinedDocs: entry.orderCount + entry.packingSlipCount,
      combinedValue: entry.orderValue + entry.packedValue,
    }));

    const topTrendingCombined = [...allTrendingItems]
      .filter((item) => item.combinedQty > 0)
      .sort(
        (a, b) =>
          b.combinedQty - a.combinedQty ||
          b.combinedDocs - a.combinedDocs ||
          b.combinedValue - a.combinedValue
      )
      .slice(0, 3);

    const topTrendingOrderwise = [...allTrendingItems]
      .filter((item) => item.orderedQty > 0)
      .sort(
        (a, b) =>
          b.orderedQty - a.orderedQty ||
          b.orderCount - a.orderCount ||
          b.orderValue - a.orderValue
      )
      .slice(0, 3);

    const topTrendingPackingwise = [...allTrendingItems]
      .filter((item) => item.packedQty > 0)
      .sort(
        (a, b) =>
          b.packedQty - a.packedQty ||
          b.packingSlipCount - a.packingSlipCount ||
          b.packedValue - a.packedValue
      )
      .slice(0, 3);

    const topTrendingItem = topTrendingCombined[0] ?? null;
    const topOrderwiseItem = topTrendingOrderwise[0] ?? null;
    const topPackingwiseItem = topTrendingPackingwise[0] ?? null;
    const totalTrendingSkuCount = allTrendingItems.length;

    return {
      activeOrderCount: activeOrders.length,
      totalBookValue,
      totalOrderedUnits,
      totalDispatchedUnits,
      totalPendingUnits,
      overallFulfillmentPct,
      remainingPct,
      draftCount,
      openCount,
      partialCount,
      readyToCloseCount,
      closedCount,
      actionQueueCount,
      actionQueueSharePct,
      draftValue,
      readyToCloseValue,
      dispatchedValue,
      pendingValue,
      dispatchedValuePct,
      pendingValuePct,
      topPartiesByValue,
      topPartiesByDispatched,
      topItemsByValue,
      topItemsByDispatched,
      topWaitingItems,
      topActionOrders,
      dispatchedTargetStatus,
      dispatchedTargetLabel,
      queueTargetStatus,
      queueTargetLabel,
      openPipelineCount,
      avgFulfillmentDays,
      maxFulfillmentDays,
      overdueOpenCount,
      overdueSharePct,
      aging0To7Count,
      aging8To14Count,
      aging15PlusCount,
      slowestOpenOrders,
      fulfillmentTargetStatus,
      fulfillmentTargetLabel,
      current30FulfilledCount,
      previous30FulfilledCount,
      current30FulfilledUnits,
      previous30FulfilledUnits,
      fulfillmentGrowthPct,
      sparklineBuckets,
      previous30BucketAvg,
      recentFulfilledOrders,
      growthTargetStatus,
      growthTargetLabel,
      topTrendingCombined,
      topTrendingOrderwise,
      topTrendingPackingwise,
      topTrendingItem,
      topOrderwiseItem,
      topPackingwiseItem,
      totalTrendingSkuCount,
    };
  }, [orders, packingSlips, waitingGroups]);

  const handleCloseAndRun = (fn: () => void) => {
    clearCloseTimer();
    setActiveCard(null);
    fn();
  };

  const popoverPanelClass =
    'animate-popover-in bg-white border border-[#C6D2E6] rounded-md shadow-[0_14px_34px_-10px_rgba(20,32,74,0.16),0_4px_10px_-4px_rgba(20,32,74,0.08)] text-left overflow-hidden';

  const miniSparkline = useMemo(
    () =>
      buildSparklineGeometry(
        metrics.sparklineBuckets,
        76,
        26,
        3,
        3,
        metrics.previous30BucketAvg > 0 ? metrics.previous30BucketAvg : undefined
      ),
    [metrics.sparklineBuckets, metrics.previous30BucketAvg]
  );

  const detailSparkline = useMemo(
    () =>
      buildSparklineGeometry(
        metrics.sparklineBuckets,
        312,
        68,
        8,
        8,
        metrics.previous30BucketAvg > 0 ? metrics.previous30BucketAvg : undefined
      ),
    [metrics.sparklineBuckets, metrics.previous30BucketAvg]
  );

  const growthTone =
    metrics.fulfillmentGrowthPct > 0
      ? {
          text: 'text-emerald-700',
          stroke: '#047857',
          fillStart: 'rgba(4, 120, 87, 0.22)',
          fillEnd: 'rgba(4, 120, 87, 0.01)',
          sign: '+',
          trendLabel: 'Up vs prior 30d',
        }
      : metrics.fulfillmentGrowthPct < 0
      ? {
          text: 'text-red-700',
          stroke: '#B91C1C',
          fillStart: 'rgba(185, 28, 28, 0.18)',
          fillEnd: 'rgba(185, 28, 28, 0.01)',
          sign: '',
          trendLabel: 'Down vs prior 30d',
        }
      : {
          text: 'text-[#44537A]',
          stroke: '#5C6B8A',
          fillStart: 'rgba(120, 113, 108, 0.14)',
          fillEnd: 'rgba(120, 113, 108, 0.01)',
          sign: '',
          trendLabel:
            metrics.current30FulfilledCount === 0
              ? 'No fulfilled orders'
              : 'Steady vs prior 30d',
        };

  return (
    <section
      aria-label="Key Performance Indicators"
      className="arcline-surface relative overflow-visible"
    >
      {/* Row 1: Core Order Book & Dispatch Ledger (4 Columns) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-[#D8E0EE]">
      {/* CARD 1: Total Order Value */}
      <div
        className="relative group"
        onMouseEnter={() => openCard('value')}
        onMouseLeave={scheduleClose}
        onFocusCapture={() => openCard('value')}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setActiveCard((curr) => (curr === 'value' ? null : curr));
          }
        }}
      >
        <LiveFlipTile
          flipped={kpiWave.isFlipped('value')}
          axis="x"
          backTone="obsidian"
          activeAccent={activeCard === 'value'}
          ariaLabel="Total Order Value"
          ariaExpanded={activeCard === 'value'}
          onClick={() =>
            handleCloseAndRun(() => onNavigateFilteredOrders('ALL'))
          }
          onManualFlip={() => kpiWave.toggleFlip('value')}
          onHoverChange={(paused) => kpiWave.setPaused('value', paused)}
          frontClassName={`p-3.5 sm:p-5 rounded-tl-[15px] ${
            activeCard === 'value' ? '!bg-[#F8FAFD]' : ''
          }`}
          backClassName="p-3.5 sm:p-5 rounded-tl-[15px]"
          front={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs text-[#5C6B8A] group-hover:text-[#2D3B63] transition-colors truncate">
                  Total Order Value
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </div>
              <div className="text-base sm:text-xl font-semibold font-mono tabular-nums text-[#14204A] truncate">
                {formatMoney(metrics.totalBookValue, currency)}
              </div>
              <div className="text-[11px] sm:text-xs text-[#5C6B8A] tabular-nums truncate pr-10">
                {metrics.activeOrderCount} orders · {partyCount}{' '}
                {partyCount === 1 ? 'party' : 'parties'}
              </div>
            </div>
          }
          back={
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#FF8A9D] truncate">
                  Realized vs Pending
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#F4F6FA] shrink-0">
                  {metrics.dispatchedValuePct}%
                </span>
              </div>
              <div className="h-1 w-full bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#C8102E] rounded-full"
                  style={{ width: `${metrics.dispatchedValuePct}%` }}
                />
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#C5D2EC] truncate pr-10">
                Shipped {formatMoney(metrics.dispatchedValue, currency)} · Bal{' '}
                {formatMoney(metrics.pendingValue, currency)}
              </div>
            </div>
          }
        />

        {activeCard === 'value' && (
          <div
            role="region"
            aria-label="Total Order Value details"
            className="absolute top-full left-0 z-40 pt-2 w-[348px] max-w-[calc(100vw-2rem)]"
          >
            <div className="relative">
              <div className="w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-[#C6D2E6] absolute -top-[5px] left-8 z-10" />
              <div className={popoverPanelClass}>
                {/* Header & Fulfillment Bar */}
                <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                      Order Book Breakdown
                    </span>
                    <span className="text-xs font-mono font-semibold tabular-nums text-[#14204A]">
                      {metrics.overallFulfillmentPct}% fulfilled
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E8EEF7] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#1B2A5E] rounded-full transition-all"
                      style={{ width: `${metrics.overallFulfillmentPct}%` }}
                    />
                  </div>
                  {/* Status counts */}
                  <div className="grid grid-cols-5 gap-1 pt-1">
                    {(
                      [
                        { label: 'Draft', status: 'Draft' as OrderStatus, count: metrics.draftCount },
                        { label: 'Open', status: 'Open' as OrderStatus, count: metrics.openCount },
                        { label: 'Partial', status: 'Partially Shipped' as OrderStatus, count: metrics.partialCount },
                        { label: 'Ready', status: 'Ready to Close' as OrderStatus, count: metrics.readyToCloseCount },
                        { label: 'Closed', status: 'Closed' as OrderStatus, count: metrics.closedCount },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.status}
                        type="button"
                        onClick={() =>
                          handleCloseAndRun(() => onNavigateFilteredOrders(s.status))
                        }
                        className="px-1.5 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-center cursor-pointer"
                      >
                        <div className="text-[10px] text-[#5C6B8A] truncate">
                          {s.label}
                        </div>
                        <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A]">
                          {s.count}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Financial Split */}
                <div className="grid grid-cols-2 divide-x divide-[#E8EEF7] border-b border-[#E8EEF7] bg-[#F8FAFD]">
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Dispatched Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-emerald-700 mt-0.5">
                      {formatMoney(metrics.dispatchedValue, currency)}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.dispatchedValuePct}% realized
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Pending Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#C8102E] mt-0.5">
                      {formatMoney(metrics.pendingValue, currency)}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.pendingValuePct}% balance
                    </div>
                  </div>
                </div>

                {/* Top 3 Contributors */}
                <div className="px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    {perms.isStaff
                      ? 'Top Parties by Order Value'
                      : 'Top Items by Order Value'}
                  </div>
                  {perms.isStaff ? (
                    metrics.topPartiesByValue.length > 0 ? (
                      <div className="space-y-1.5">
                        {metrics.topPartiesByValue.map((party, idx) => (
                          <button
                            key={party.partyId || party.partyName}
                            type="button"
                            onClick={() =>
                              handleCloseAndRun(() =>
                                onOpenPartyProfile?.({
                                  partyId: party.partyId,
                                  partyName: party.partyName,
                                })
                              )
                            }
                            className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 -mx-1.5 rounded hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="text-[10px] font-mono tabular-nums text-[#8A96B3] w-3">
                                {idx + 1}.
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold font-sans text-[#14204A] truncate">
                                  {party.partyName}
                                </div>
                                <div className="text-[10px] text-[#5C6B8A] tabular-nums">
                                  {party.orderCount}{' '}
                                  {party.orderCount === 1 ? 'order' : 'orders'}
                                </div>
                              </div>
                            </div>
                            <span className="text-xs font-mono font-semibold tabular-nums text-[#14204A] shrink-0">
                              {formatMoney(party.totalValue, currency)}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-[#5C6B8A]">No active orders</div>
                    )
                  ) : metrics.topItemsByValue.length > 0 ? (
                    <div className="space-y-1.5">
                      {metrics.topItemsByValue.map((item, idx) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-2 py-0.5"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-[10px] font-mono tabular-nums text-[#8A96B3] w-3">
                              {idx + 1}.
                            </span>
                            <div className="min-w-0">
                              {onOpenItemProfile ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCloseAndRun(() =>
                                      onOpenItemProfile({ itemName: item.itemName })
                                    );
                                  }}
                                  className="block text-xs font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 truncate text-left cursor-pointer max-w-full"
                                >
                                  {item.itemName}
                                </button>
                              ) : (
                                <div className="text-xs font-medium text-[#14204A] truncate">
                                  {item.itemName}
                                </div>
                              )}
                              <div className="text-[10px] text-[#5C6B8A] tabular-nums">
                                {item.orderedQty.toLocaleString()} {item.unit}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-mono font-semibold tabular-nums text-[#14204A] shrink-0">
                            {formatMoney(item.totalValue, currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[#5C6B8A]">No active items</div>
                  )}
                </div>

                {/* Click Destination Hint */}
                <button
                  type="button"
                  onClick={() =>
                    handleCloseAndRun(() => onNavigateFilteredOrders('ALL'))
                  }
                  className="w-full px-4 py-2.5 border-t border-[#E8EEF7] bg-[#F4F6FA] hover:bg-[#E8EEF7] flex items-center justify-between text-xs font-medium text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span>Click to open all Sales Orders</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CARD 2: Pending Waiting Qty */}
      <div
        className="relative group max-lg:border-l max-lg:border-[#D8E0EE]"
        onMouseEnter={() => openCard('pending')}
        onMouseLeave={scheduleClose}
        onFocusCapture={() => openCard('pending')}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setActiveCard((curr) => (curr === 'pending' ? null : curr));
          }
        }}
      >
        <LiveFlipTile
          flipped={kpiWave.isFlipped('pending')}
          axis="x"
          backTone="parchment"
          activeAccent={activeCard === 'pending'}
          ariaLabel="Pending Waiting Qty"
          ariaExpanded={activeCard === 'pending'}
          onClick={() =>
            handleCloseAndRun(() => onNavigateWaitingSearch(''))
          }
          onManualFlip={() => kpiWave.toggleFlip('pending')}
          onHoverChange={(paused) => kpiWave.setPaused('pending', paused)}
          frontClassName={`p-3.5 sm:p-5 max-lg:rounded-tr-[15px] ${
            activeCard === 'pending' ? '!bg-[#F8FAFD]' : ''
          }`}
          backClassName="p-3.5 sm:p-5 max-lg:rounded-tr-[15px]"
          front={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs text-[#5C6B8A] group-hover:text-[#2D3B63] transition-colors truncate">
                  Pending Waiting Qty
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </div>
              <div className="text-base sm:text-xl font-semibold font-mono tabular-nums text-amber-700 truncate">
                {metrics.totalPendingUnits.toLocaleString()}
              </div>
              <div className="text-[11px] sm:text-xs text-[#5C6B8A] tabular-nums truncate pr-10">
                Across {waitingGroups.length} waiting{' '}
                {waitingGroups.length === 1 ? 'item' : 'items'}
              </div>
            </div>
          }
          back={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#A51931] truncate">
                  Top Waiting Item
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#14204A] shrink-0">
                  {metrics.remainingPct}% left
                </span>
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#14204A] truncate">
                {metrics.topWaitingItems[0]?.itemName || 'All items dispatched'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#44537A] truncate pr-10">
                {metrics.topWaitingItems[0]
                  ? `${metrics.topWaitingItems[0].totalPendingQty.toLocaleString()} ${metrics.topWaitingItems[0].unit} · ${metrics.openCount + metrics.partialCount} orders`
                  : `${metrics.openCount} open · ${metrics.partialCount} partial`}
              </div>
            </div>
          }
        />

        {activeCard === 'pending' && (
          <div
            role="region"
            aria-label="Pending Waiting Qty details"
            className="absolute top-full right-0 lg:right-auto lg:left-1/2 lg:-translate-x-1/2 z-40 pt-2 w-[348px] max-w-[calc(100vw-2rem)]"
          >
            <div className="relative">
              <div className="w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-[#C6D2E6] absolute -top-[5px] right-8 lg:right-auto lg:left-1/2 lg:-translate-x-1/2 z-10" />
              <div className={popoverPanelClass}>
                {/* Header & Remaining Share Bar */}
                <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                      Pending Backlog Breakdown
                    </span>
                    <span className="text-xs font-mono font-semibold tabular-nums text-[#C8102E]">
                      {metrics.remainingPct}% unfulfilled
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E8EEF7] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#C8102E] rounded-full transition-all"
                      style={{ width: `${metrics.remainingPct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() => onNavigateFilteredOrders('Open'))
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">Open Orders</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A]">
                        {metrics.openCount}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() =>
                          onNavigateFilteredOrders('Partially Shipped')
                        )
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">Partial</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A]">
                        {metrics.partialCount}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() => onNavigateWaitingSearch(''))
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">Waiting SKUs</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#C8102E]">
                        {waitingGroups.length}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Financial Split */}
                <div className="grid grid-cols-2 divide-x divide-[#E8EEF7] border-b border-[#E8EEF7] bg-[#F8FAFD]">
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Pending Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#C8102E] mt-0.5">
                      {formatMoney(metrics.pendingValue, currency)}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.pendingValuePct}% of order book
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Dispatched Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-emerald-700 mt-0.5">
                      {formatMoney(metrics.dispatchedValue, currency)}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.dispatchedValuePct}% already shipped
                    </div>
                  </div>
                </div>

                {/* Top 3 Waiting Items */}
                <div className="px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    Top Waiting Items by Volume
                  </div>
                  {metrics.topWaitingItems.length > 0 ? (
                    <div className="space-y-1.5">
                      {metrics.topWaitingItems.map((group, idx) => (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() =>
                            handleCloseAndRun(() =>
                              onNavigateWaitingSearch(group.sku || group.itemName)
                            )
                          }
                          className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 -mx-1.5 rounded hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-[10px] font-mono tabular-nums text-[#8A96B3] w-3">
                              {idx + 1}.
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#14204A] truncate">
                                {group.itemName}
                              </div>
                              <div className="text-[10px] text-[#5C6B8A] tabular-nums truncate">
                                {group.sku ? `${group.sku} · ` : ''}
                                {group.entries.length}{' '}
                                {group.entries.length === 1 ? 'order' : 'orders'} ·{' '}
                                {group.completionPct}% done
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-mono font-semibold tabular-nums text-[#C8102E] shrink-0">
                            {group.totalPendingQty.toLocaleString()} {group.unit}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[#5C6B8A]">
                      No pending items — all ordered quantities dispatched.
                    </div>
                  )}
                </div>

                {/* Click Destination Hint */}
                <button
                  type="button"
                  onClick={() =>
                    handleCloseAndRun(() => onNavigateWaitingSearch(''))
                  }
                  className="w-full px-4 py-2.5 border-t border-[#E8EEF7] bg-[#F4F6FA] hover:bg-[#E8EEF7] flex items-center justify-between text-xs font-medium text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span>Click to open Item Waiting List</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CARD 3: Dispatched Units */}
      <div
        className="relative group max-lg:border-t max-lg:border-[#D8E0EE]"
        onMouseEnter={() => openCard('dispatched')}
        onMouseLeave={scheduleClose}
        onFocusCapture={() => openCard('dispatched')}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setActiveCard((curr) => (curr === 'dispatched' ? null : curr));
          }
        }}
      >
        <LiveFlipTile
          flipped={kpiWave.isFlipped('dispatched')}
          axis="x"
          backTone="obsidian"
          activeAccent={activeCard === 'dispatched'}
          ariaLabel="Dispatched Units"
          ariaExpanded={activeCard === 'dispatched'}
          onClick={() =>
            handleCloseAndRun(() =>
              onNavigateFilteredOrders(metrics.dispatchedTargetStatus)
            )
          }
          onManualFlip={() => kpiWave.toggleFlip('dispatched')}
          onHoverChange={(paused) => kpiWave.setPaused('dispatched', paused)}
          frontClassName={`p-3.5 sm:p-5 ${
            activeCard === 'dispatched' ? '!bg-[#F8FAFD]' : ''
          }`}
          backClassName="p-3.5 sm:p-5"
          front={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs text-[#5C6B8A] group-hover:text-[#2D3B63] transition-colors truncate">
                  Dispatched Units
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </div>
              <div className="text-base sm:text-xl font-semibold font-mono tabular-nums text-[#14204A] truncate">
                {metrics.totalDispatchedUnits.toLocaleString()}
              </div>
              <div className="text-[11px] sm:text-xs text-[#5C6B8A] tabular-nums truncate pr-10">
                Of {metrics.totalOrderedUnits.toLocaleString()} total ordered
              </div>
            </div>
          }
          back={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#FF8A9D] truncate">
                  {perms.isStaff ? 'Top Dispatched Party' : 'Top Shipped Item'}
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-400 shrink-0">
                  {metrics.overallFulfillmentPct}%
                </span>
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#F4F6FA] truncate">
                {perms.isStaff
                  ? metrics.topPartiesByDispatched[0]?.partyName || 'No dispatches yet'
                  : metrics.topItemsByDispatched[0]?.itemName || 'No dispatches yet'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#C5D2EC] truncate pr-10">
                {formatMoney(metrics.dispatchedValue, currency)} · {metrics.closedCount}{' '}
                closed
              </div>
            </div>
          }
        />

        {activeCard === 'dispatched' && (
          <div
            role="region"
            aria-label="Dispatched Units details"
            className="absolute top-full left-0 lg:left-1/2 lg:-translate-x-1/2 z-40 pt-2 w-[348px] max-w-[calc(100vw-2rem)]"
          >
            <div className="relative">
              <div className="w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-[#C6D2E6] absolute -top-[5px] left-8 lg:left-1/2 lg:-translate-x-1/2 z-10" />
              <div className={popoverPanelClass}>
                {/* Header & Dispatch Rate Bar */}
                <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                      Fulfillment & Dispatch Progress
                    </span>
                    <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700">
                      {metrics.overallFulfillmentPct}% shipped
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E8EEF7] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-700 rounded-full transition-all"
                      style={{ width: `${metrics.overallFulfillmentPct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() =>
                          onNavigateFilteredOrders('Partially Shipped')
                        )
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">Partial</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A]">
                        {metrics.partialCount}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() =>
                          onNavigateFilteredOrders('Ready to Close')
                        )
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">Ready</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A]">
                        {metrics.readyToCloseCount}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() => onNavigateFilteredOrders('Closed'))
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">Closed</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-emerald-700">
                        {metrics.closedCount}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Financial Split */}
                <div className="grid grid-cols-2 divide-x divide-[#E8EEF7] border-b border-[#E8EEF7] bg-[#F8FAFD]">
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Dispatched Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-emerald-700 mt-0.5">
                      {formatMoney(metrics.dispatchedValue, currency)}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.dispatchedValuePct}% of active book
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Pending Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#C8102E] mt-0.5">
                      {formatMoney(metrics.pendingValue, currency)}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.pendingValuePct}% remaining
                    </div>
                  </div>
                </div>

                {/* Top 3 Dispatched Contributors */}
                <div className="px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    {perms.isStaff
                      ? 'Top Parties by Dispatched Volume'
                      : 'Top Items by Dispatched Volume'}
                  </div>
                  {perms.isStaff ? (
                    metrics.topPartiesByDispatched.length > 0 ? (
                      <div className="space-y-1.5">
                        {metrics.topPartiesByDispatched.map((party, idx) => {
                          const pct =
                            party.orderedQty > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (party.dispatchedQty / party.orderedQty) * 100
                                  )
                                )
                              : 0;
                          return (
                            <button
                              key={party.partyId || party.partyName}
                              type="button"
                              onClick={() =>
                                handleCloseAndRun(() =>
                                  onOpenPartyProfile?.({
                                    partyId: party.partyId,
                                    partyName: party.partyName,
                                  })
                                )
                              }
                              className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 -mx-1.5 rounded hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="text-[10px] font-mono tabular-nums text-[#8A96B3] w-3">
                                  {idx + 1}.
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold font-sans text-[#14204A] truncate">
                                    {party.partyName}
                                  </div>
                                  <div className="text-[10px] text-[#5C6B8A] tabular-nums">
                                    {pct}% of {party.orderedQty.toLocaleString()} ordered
                                  </div>
                                </div>
                              </div>
                              <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 shrink-0">
                                {party.dispatchedQty.toLocaleString()}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-xs text-[#5C6B8A]">
                        No units dispatched yet.
                      </div>
                    )
                  ) : metrics.topItemsByDispatched.length > 0 ? (
                    <div className="space-y-1.5">
                      {metrics.topItemsByDispatched.map((item, idx) => {
                        const pct =
                          item.orderedQty > 0
                            ? Math.min(
                                100,
                                Math.round((item.dispatchedQty / item.orderedQty) * 100)
                              )
                            : 0;
                        return (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-2 py-0.5"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="text-[10px] font-mono tabular-nums text-[#8A96B3] w-3">
                                {idx + 1}.
                              </span>
                              <div className="min-w-0">
                                {onOpenItemProfile ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCloseAndRun(() =>
                                        onOpenItemProfile({ itemName: item.itemName })
                                      );
                                    }}
                                    className="block text-xs font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 truncate text-left cursor-pointer max-w-full"
                                  >
                                    {item.itemName}
                                  </button>
                                ) : (
                                  <div className="text-xs font-medium text-[#14204A] truncate">
                                    {item.itemName}
                                  </div>
                                )}
                                <div className="text-[10px] text-[#5C6B8A] tabular-nums">
                                  {pct}% fulfilled
                                </div>
                              </div>
                            </div>
                            <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 shrink-0">
                              {item.dispatchedQty.toLocaleString()} {item.unit}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-xs text-[#5C6B8A]">
                      No units dispatched yet.
                    </div>
                  )}
                </div>

                {/* Click Destination Hint */}
                <button
                  type="button"
                  onClick={() =>
                    handleCloseAndRun(() =>
                      onNavigateFilteredOrders(metrics.dispatchedTargetStatus)
                    )
                  }
                  className="w-full px-4 py-2.5 border-t border-[#E8EEF7] bg-[#F4F6FA] hover:bg-[#E8EEF7] flex items-center justify-between text-xs font-medium text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span>Click to view {metrics.dispatchedTargetLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CARD 4: Action Queue */}
      <div
        className="relative group max-lg:border-t max-lg:border-l max-lg:border-[#D8E0EE]"
        onMouseEnter={() => openCard('queue')}
        onMouseLeave={scheduleClose}
        onFocusCapture={() => openCard('queue')}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setActiveCard((curr) => (curr === 'queue' ? null : curr));
          }
        }}
      >
        <LiveFlipTile
          flipped={kpiWave.isFlipped('queue')}
          axis="x"
          backTone="parchment"
          activeAccent={activeCard === 'queue'}
          ariaLabel="Action Queue"
          ariaExpanded={activeCard === 'queue'}
          onClick={() =>
            handleCloseAndRun(() =>
              onNavigateFilteredOrders(metrics.queueTargetStatus)
            )
          }
          onManualFlip={() => kpiWave.toggleFlip('queue')}
          onHoverChange={(paused) => kpiWave.setPaused('queue', paused)}
          frontClassName={`p-3.5 sm:p-5 lg:rounded-tr-[15px] ${
            activeCard === 'queue' ? '!bg-[#F8FAFD]' : ''
          }`}
          backClassName="p-3.5 sm:p-5 lg:rounded-tr-[15px]"
          front={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs text-[#5C6B8A] group-hover:text-[#2D3B63] transition-colors truncate">
                  Action Queue
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </div>
              <div className="text-base sm:text-xl font-semibold font-mono tabular-nums text-[#C8102E] truncate">
                {metrics.actionQueueCount}
              </div>
              <div className="text-[11px] sm:text-xs text-[#5C6B8A] tabular-nums truncate pr-10">
                {metrics.draftCount} drafts · {metrics.readyToCloseCount} ready to close
              </div>
            </div>
          }
          back={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#A51931] truncate">
                  Priority Attention
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#14204A] shrink-0">
                  {metrics.actionQueueSharePct}%
                </span>
              </div>
              <div className="text-xs sm:text-sm font-semibold font-mono text-[#14204A] truncate">
                {metrics.topActionOrders[0]
                  ? `${metrics.topActionOrders[0].globalOrderNumber} · ${metrics.topActionOrders[0].status}`
                  : 'Queue Clear'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#44537A] truncate pr-10">
                Drafts {formatMoney(metrics.draftValue, currency)} · Ready{' '}
                {formatMoney(metrics.readyToCloseValue, currency)}
              </div>
            </div>
          }
        />

        {activeCard === 'queue' && (
          <div
            role="region"
            aria-label="Action Queue details"
            className="absolute top-full right-0 lg:right-auto lg:left-1/2 lg:-translate-x-1/2 z-40 pt-2 w-[348px] max-w-[calc(100vw-2rem)]"
          >
            <div className="relative">
              <div className="w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-[#C6D2E6] absolute -top-[5px] right-8 lg:right-auto lg:left-1/2 lg:-translate-x-1/2 z-10" />
              <div className={popoverPanelClass}>
                {/* Header & Queue Share Bar */}
                <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                      Action Queue Summary
                    </span>
                    <span className="text-xs font-mono font-semibold tabular-nums text-[#C8102E]">
                      {metrics.actionQueueSharePct}% of active orders
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E8EEF7] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#C8102E] rounded-full transition-all"
                      style={{ width: `${metrics.actionQueueSharePct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() => onNavigateFilteredOrders('Draft'))
                      }
                      className="px-2.5 py-1.5 rounded border border-[#E8EEF7] hover:border-[#C6D2E6] hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">
                        Drafts to Confirm
                      </div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A] mt-0.5">
                        {metrics.draftCount}{' '}
                        {metrics.draftCount === 1 ? 'order' : 'orders'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() =>
                          onNavigateFilteredOrders('Ready to Close')
                        )
                      }
                      className="px-2.5 py-1.5 rounded border border-[#E8EEF7] hover:border-[#C6D2E6] hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">
                        Ready to Close
                      </div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#C8102E] mt-0.5">
                        {metrics.readyToCloseCount}{' '}
                        {metrics.readyToCloseCount === 1 ? 'order' : 'orders'}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Financial Split */}
                <div className="grid grid-cols-2 divide-x divide-[#E8EEF7] border-b border-[#E8EEF7] bg-[#F8FAFD]">
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Drafts Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A] mt-0.5">
                      {formatMoney(metrics.draftValue, currency)}
                    </div>
                    <div className="text-[10px] text-[#5C6B8A]">
                      Awaiting approval
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Ready to Close Value
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#C8102E] mt-0.5">
                      {formatMoney(metrics.readyToCloseValue, currency)}
                    </div>
                    <div className="text-[10px] text-[#5C6B8A]">
                      Awaiting closure
                    </div>
                  </div>
                </div>

                {/* Top 3 Priority Actionable Orders */}
                <div className="px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    Priority Orders Requiring Action
                  </div>
                  {metrics.topActionOrders.length > 0 ? (
                    <div className="space-y-1.5">
                      {metrics.topActionOrders.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() =>
                            handleCloseAndRun(() => onOpenOrder(order.id))
                          }
                          className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 -mx-1.5 rounded hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-mono font-semibold text-[#14204A]">
                                {order.globalOrderNumber}
                              </span>
                              <span
                                className={`text-[10px] font-medium ${getStatusTextClass(
                                  order.status
                                )}`}
                              >
                                {order.status}
                              </span>
                            </div>
                            <div className="text-[10px] font-bold font-sans text-[#14204A] truncate">
                              {order.partyName}
                            </div>
                          </div>
                          <span className="text-xs font-mono font-semibold tabular-nums text-[#14204A] shrink-0">
                            {formatMoney(order.totalAmount, currency)}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[#5C6B8A]">
                      All caught up — no drafts or orders awaiting closure.
                    </div>
                  )}
                </div>

                {/* Click Destination Hint */}
                <button
                  type="button"
                  onClick={() =>
                    handleCloseAndRun(() =>
                      onNavigateFilteredOrders(metrics.queueTargetStatus)
                    )
                  }
                  className="w-full px-4 py-2.5 border-t border-[#E8EEF7] bg-[#F4F6FA] hover:bg-[#E8EEF7] flex items-center justify-between text-xs font-medium text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span>Click to review {metrics.queueTargetLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>

      {/* Row 2: Fulfillment Velocity, 30-Day Trend & Top Trending Item (3 Columns) */}
      <div className="grid grid-cols-1 md:grid-cols-3 border-t border-[#D8E0EE] divide-y md:divide-y-0 md:divide-x divide-[#D8E0EE]">
      {/* CARD 5: Average Order Fulfillment Time */}
      <div
        className="relative group"
        onMouseEnter={() => openCard('fulfillmentTime')}
        onMouseLeave={scheduleClose}
        onFocusCapture={() => openCard('fulfillmentTime')}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setActiveCard((curr) => (curr === 'fulfillmentTime' ? null : curr));
          }
        }}
      >
        <LiveFlipTile
          flipped={kpiWave.isFlipped('fulfillmentTime')}
          axis="x"
          backTone="obsidian"
          activeAccent={activeCard === 'fulfillmentTime'}
          ariaLabel="Average Order Fulfillment Time"
          ariaExpanded={activeCard === 'fulfillmentTime'}
          onClick={() =>
            handleCloseAndRun(() =>
              onNavigateFilteredOrders(metrics.fulfillmentTargetStatus)
            )
          }
          onManualFlip={() => kpiWave.toggleFlip('fulfillmentTime')}
          onHoverChange={(paused) => kpiWave.setPaused('fulfillmentTime', paused)}
          frontClassName={`p-3.5 sm:p-5 md:rounded-bl-[15px] ${
            activeCard === 'fulfillmentTime' ? '!bg-[#F8FAFD]' : ''
          }`}
          backClassName="p-3.5 sm:p-5 md:rounded-bl-[15px]"
          front={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  title="Average Order Fulfillment Time"
                  className="text-[11px] sm:text-xs text-[#5C6B8A] group-hover:text-[#2D3B63] transition-colors truncate"
                >
                  Average Order Fulfillment Time
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </div>
              <div
                className={`text-base sm:text-xl font-semibold font-mono tabular-nums truncate ${
                  metrics.overdueOpenCount > 0
                    ? 'text-red-700'
                    : (metrics.avgFulfillmentDays ?? 0) >= 10
                    ? 'text-[#C8102E]'
                    : 'text-[#14204A]'
                }`}
              >
                {metrics.avgFulfillmentDays !== null
                  ? `${metrics.avgFulfillmentDays.toFixed(1)} days`
                  : '—'}
              </div>
              <div className="text-[11px] sm:text-xs text-[#5C6B8A] tabular-nums truncate pr-10">
                {metrics.openPipelineCount === 0
                  ? 'No open orders'
                  : metrics.overdueOpenCount > 0
                  ? `${metrics.openPipelineCount} open · ${metrics.overdueOpenCount} overdue`
                  : `${metrics.openPipelineCount} open · max ${metrics.maxFulfillmentDays}d`}
              </div>
            </div>
          }
          back={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#FF8A9D] truncate">
                  Open Order Aging Buckets
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                    metrics.overdueOpenCount > 0
                      ? 'text-rose-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {metrics.overdueOpenCount > 0
                    ? `${metrics.overdueOpenCount} overdue`
                    : 'On time'}
                </span>
              </div>
              <div className="text-xs sm:text-sm font-mono font-semibold tabular-nums text-[#F4F6FA] truncate">
                0–7d: {metrics.aging0To7Count} · 8–14d: {metrics.aging8To14Count} ·
                15d+: {metrics.aging15PlusCount}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#C5D2EC] truncate pr-10">
                {metrics.slowestOpenOrders[0]
                  ? `Oldest: ${metrics.slowestOpenOrders[0].order.globalOrderNumber} (${metrics.slowestOpenOrders[0].elapsedDays}d)`
                  : 'Pipeline clear'}
              </div>
            </div>
          }
        />

        {activeCard === 'fulfillmentTime' && (
          <div
            role="region"
            aria-label="Average Order Fulfillment Time details"
            className="absolute top-full left-0 z-40 pt-2 w-[348px] max-w-[calc(100vw-2rem)]"
          >
            <div className="relative">
              <div className="w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-[#C6D2E6] absolute -top-[5px] left-8 z-10" />
              <div className={popoverPanelClass}>
                {/* Header & Overdue Risk Bar */}
                <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                      Open Order Aging &amp; Bottlenecks
                    </span>
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums ${
                        metrics.overdueOpenCount > 0
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {metrics.overdueOpenCount > 0
                        ? `${metrics.overdueSharePct}% overdue`
                        : 'On schedule'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E8EEF7] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        metrics.overdueOpenCount > 0
                          ? 'bg-red-600'
                          : 'bg-emerald-700'
                      }`}
                      style={{
                        width: `${
                          metrics.overdueOpenCount > 0
                            ? Math.max(8, metrics.overdueSharePct)
                            : metrics.openPipelineCount > 0
                            ? 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  {/* Aging buckets */}
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() =>
                          onNavigateFilteredOrders(metrics.fulfillmentTargetStatus)
                        )
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">0–7 days</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-emerald-700">
                        {metrics.aging0To7Count}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() =>
                          onNavigateFilteredOrders(metrics.fulfillmentTargetStatus)
                        )
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">8–14 days</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-[#C8102E]">
                        {metrics.aging8To14Count}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCloseAndRun(() =>
                          onNavigateFilteredOrders(metrics.fulfillmentTargetStatus)
                        )
                      }
                      className="px-2 py-1 rounded hover:bg-[#EDF1F8] transition-colors text-left cursor-pointer"
                    >
                      <div className="text-[10px] text-[#5C6B8A]">15+ days</div>
                      <div className="text-xs font-mono font-semibold tabular-nums text-red-700">
                        {metrics.aging15PlusCount}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Avg vs Max Split */}
                <div className="grid grid-cols-2 divide-x divide-[#E8EEF7] border-b border-[#E8EEF7] bg-[#F8FAFD]">
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Average Age
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A] mt-0.5">
                      {metrics.avgFulfillmentDays !== null
                        ? `${metrics.avgFulfillmentDays.toFixed(1)} days`
                        : '—'}
                    </div>
                    <div className="text-[10px] text-[#5C6B8A] tabular-nums">
                      Across {metrics.openPipelineCount} open{' '}
                      {metrics.openPipelineCount === 1 ? 'order' : 'orders'}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Longest Open
                    </div>
                    <div
                      className={`text-xs font-mono font-semibold tabular-nums mt-0.5 ${
                        metrics.maxFulfillmentDays >= 15
                          ? 'text-red-700'
                          : metrics.maxFulfillmentDays >= 8
                          ? 'text-[#C8102E]'
                          : 'text-[#14204A]'
                      }`}
                    >
                      {metrics.openPipelineCount > 0
                        ? `${metrics.maxFulfillmentDays} days`
                        : '—'}
                    </div>
                    <div className="text-[10px] text-[#5C6B8A] tabular-nums">
                      {metrics.overdueOpenCount > 0
                        ? `${metrics.overdueOpenCount} past due date`
                        : 'All within due dates'}
                    </div>
                  </div>
                </div>

                {/* Slowest Open Orders (Bottleneck Watchlist) */}
                <div className="px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    Longest-Waiting Open Orders
                  </div>
                  {metrics.slowestOpenOrders.length > 0 ? (
                    <div className="space-y-1.5">
                      {metrics.slowestOpenOrders.map(
                        ({ order, elapsedDays, isOverdue, overdueDays }) => (
                          <button
                            key={order.id}
                            type="button"
                            onClick={() =>
                              handleCloseAndRun(() => onOpenOrder(order.id))
                            }
                            className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 -mx-1.5 rounded hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-mono font-semibold text-[#14204A]">
                                  {order.globalOrderNumber}
                                </span>
                                <span className="text-[10px] text-[#5C6B8A] truncate">
                                  · {order.productionStage || order.status}
                                </span>
                              </div>
                              <div className="text-[10px] font-semibold text-[#2D3B63] truncate">
                                {order.partyName}
                                {isOverdue ? ` · Overdue ${overdueDays}d` : ''}
                              </div>
                            </div>
                            <span
                              className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                                isOverdue || elapsedDays >= 15
                                  ? 'text-red-700'
                                  : elapsedDays >= 8
                                  ? 'text-[#C8102E]'
                                  : 'text-[#14204A]'
                              }`}
                            >
                              {elapsedDays}d
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-[#5C6B8A]">
                      No open orders in the fulfillment pipeline.
                    </div>
                  )}
                </div>

                {/* Click Destination Hint */}
                <button
                  type="button"
                  onClick={() =>
                    handleCloseAndRun(() =>
                      onNavigateFilteredOrders(metrics.fulfillmentTargetStatus)
                    )
                  }
                  className="w-full px-4 py-2.5 border-t border-[#E8EEF7] bg-[#F4F6FA] hover:bg-[#E8EEF7] flex items-center justify-between text-xs font-medium text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span>Click to inspect {metrics.fulfillmentTargetLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CARD 6: Fulfillment Growth Trend */}
      <div
        className="relative group"
        onMouseEnter={() => openCard('fulfillmentGrowth')}
        onMouseLeave={scheduleClose}
        onFocusCapture={() => openCard('fulfillmentGrowth')}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setActiveCard((curr) =>
              curr === 'fulfillmentGrowth' ? null : curr
            );
          }
        }}
      >
        <LiveFlipTile
          flipped={kpiWave.isFlipped('fulfillmentGrowth')}
          axis="x"
          backTone="parchment"
          activeAccent={activeCard === 'fulfillmentGrowth'}
          ariaLabel="Fulfillment Growth Trend"
          ariaExpanded={activeCard === 'fulfillmentGrowth'}
          onClick={() =>
            handleCloseAndRun(() =>
              onNavigateFilteredOrders(metrics.growthTargetStatus)
            )
          }
          onManualFlip={() => kpiWave.toggleFlip('fulfillmentGrowth')}
          onHoverChange={(paused) =>
            kpiWave.setPaused('fulfillmentGrowth', paused)
          }
          frontClassName={`p-3.5 sm:p-5 ${
            activeCard === 'fulfillmentGrowth' ? '!bg-[#F8FAFD]' : ''
          }`}
          backClassName="p-3.5 sm:p-5"
          front={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  title="Fulfillment Growth Trend (30d vs prior 30d)"
                  className="text-[11px] sm:text-xs text-[#5C6B8A] group-hover:text-[#2D3B63] transition-colors truncate"
                >
                  Fulfillment Growth Trend
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div
                  className={`text-base sm:text-xl font-semibold font-mono tabular-nums truncate ${growthTone.text}`}
                >
                  {`${growthTone.sign}${metrics.fulfillmentGrowthPct}%`}
                </div>
                <svg
                  viewBox="0 0 76 26"
                  className="w-[72px] sm:w-[76px] h-[26px] shrink-0 overflow-visible"
                  role="img"
                  aria-label={`30-day fulfillment sparkline showing ${growthTone.sign}${metrics.fulfillmentGrowthPct}% change`}
                >
                  <defs>
                    <linearGradient
                      id="fulfillmentSparkFill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={growthTone.fillStart} />
                      <stop offset="100%" stopColor={growthTone.fillEnd} />
                    </linearGradient>
                  </defs>
                  {miniSparkline.baselineY !== null && (
                    <line
                      x1="3"
                      x2="73"
                      y1={miniSparkline.baselineY}
                      y2={miniSparkline.baselineY}
                      stroke="#C6D2E6"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                  )}
                  <path
                    d={miniSparkline.areaPath}
                    fill="url(#fulfillmentSparkFill)"
                  />
                  <path
                    d={miniSparkline.linePath}
                    fill="none"
                    stroke={growthTone.stroke}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx={miniSparkline.last.x}
                    cy={miniSparkline.last.y}
                    r="2.25"
                    fill={growthTone.stroke}
                  />
                </svg>
              </div>

              <div className="text-[11px] sm:text-xs text-[#5C6B8A] tabular-nums truncate pr-10">
                {metrics.current30FulfilledCount} vs{' '}
                {metrics.previous30FulfilledCount} prev 30d
              </div>
            </div>
          }
          back={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#A51931] truncate">
                  30-Day Dispatched Volume
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${growthTone.text}`}
                >
                  {growthTone.trendLabel}
                </span>
              </div>
              <div className="text-sm sm:text-base font-semibold font-mono tabular-nums text-[#14204A] truncate">
                {metrics.current30FulfilledUnits.toLocaleString()} units
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#44537A] truncate pr-10">
                Prior 30d: {metrics.previous30FulfilledUnits.toLocaleString()} units ·{' '}
                {metrics.current30FulfilledCount} orders
              </div>
            </div>
          }
        />

        {activeCard === 'fulfillmentGrowth' && (
          <div
            role="region"
            aria-label="Fulfillment Growth Trend details"
            className="absolute top-full left-1/2 -translate-x-1/2 z-40 pt-2 w-[348px] max-w-[calc(100vw-2rem)]"
          >
            <div className="relative">
              <div className="w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-[#C6D2E6] absolute -top-[5px] left-1/2 -translate-x-1/2 z-10" />
              <div className={popoverPanelClass}>
                {/* Header & Expanded Sparkline */}
                <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                      30-Day Fulfillment Trend
                    </span>
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums ${growthTone.text}`}
                    >
                      {`${growthTone.sign}${metrics.fulfillmentGrowthPct}%`} ·{' '}
                      {growthTone.trendLabel}
                    </span>
                  </div>

                  <div className="pt-1">
                    <svg
                      viewBox="0 0 312 68"
                      className="w-full h-[68px] overflow-visible"
                      role="img"
                      aria-label="Fulfilled orders over the last 30 days"
                    >
                      <defs>
                        <linearGradient
                          id="fulfillmentDetailFill"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop offset="0%" stopColor={growthTone.fillStart} />
                          <stop offset="100%" stopColor={growthTone.fillEnd} />
                        </linearGradient>
                      </defs>
                      <line
                        x1="8"
                        x2="304"
                        y1="60"
                        y2="60"
                        stroke="#E8EEF7"
                        strokeWidth="1"
                      />
                      {detailSparkline.baselineY !== null && (
                        <line
                          x1="8"
                          x2="304"
                          y1={detailSparkline.baselineY}
                          y2={detailSparkline.baselineY}
                          stroke="#C7C2B8"
                          strokeWidth="1"
                          strokeDasharray="3 3"
                        />
                      )}
                      <path
                        d={detailSparkline.areaPath}
                        fill="url(#fulfillmentDetailFill)"
                      />
                      <path
                        d={detailSparkline.linePath}
                        fill="none"
                        stroke={growthTone.stroke}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {detailSparkline.points.map((pt, idx) => (
                        <circle
                          key={idx}
                          cx={pt.x}
                          cy={pt.y}
                          r={
                            idx === detailSparkline.points.length - 1 ? 3 : 2
                          }
                          fill={
                            pt.val > 0 ||
                            idx === detailSparkline.points.length - 1
                              ? growthTone.stroke
                              : '#FFFFFF'
                          }
                          stroke={growthTone.stroke}
                          strokeWidth="1.25"
                        />
                      ))}
                    </svg>
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#5C6B8A] pt-1">
                      <span>30d ago</span>
                      <span>15d ago</span>
                      <span>Today</span>
                    </div>
                  </div>
                </div>

                {/* Period Comparison Split */}
                <div className="grid grid-cols-2 divide-x divide-[#E8EEF7] border-b border-[#E8EEF7] bg-[#F8FAFD]">
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Last 30 Days
                    </div>
                    <div
                      className={`text-xs font-mono font-semibold tabular-nums mt-0.5 ${growthTone.text}`}
                    >
                      {metrics.current30FulfilledCount}{' '}
                      {metrics.current30FulfilledCount === 1
                        ? 'order'
                        : 'orders'}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.current30FulfilledUnits.toLocaleString()} units
                      dispatched
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Previous 30 Days
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-[#14204A] mt-0.5">
                      {metrics.previous30FulfilledCount}{' '}
                      {metrics.previous30FulfilledCount === 1
                        ? 'order'
                        : 'orders'}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.previous30FulfilledUnits.toLocaleString()} units
                      dispatched
                    </div>
                  </div>
                </div>

                {/* Recently Fulfilled Orders */}
                <div className="px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    Recently Fulfilled (Last 30 Days)
                  </div>
                  {metrics.recentFulfilledOrders.length > 0 ? (
                    <div className="space-y-1.5">
                      {metrics.recentFulfilledOrders.map(({ order }) => (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() =>
                            handleCloseAndRun(() => onOpenOrder(order.id))
                          }
                          className="w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 -mx-1.5 rounded hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-mono font-semibold text-[#14204A]">
                                {order.globalOrderNumber}
                              </span>
                              <span
                                className={`text-[10px] font-medium ${getStatusTextClass(
                                  order.status
                                )}`}
                              >
                                {order.status}
                              </span>
                            </div>
                            <div className="text-[10px] font-semibold text-[#2D3B63] truncate">
                              {order.partyName}
                            </div>
                          </div>
                          <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 shrink-0">
                            {order.totalDispatchedQty.toLocaleString()} units
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-[#5C6B8A]">
                      No orders fulfilled in the last 30 days yet.
                    </div>
                  )}
                </div>

                {/* Click Destination Hint */}
                <button
                  type="button"
                  onClick={() =>
                    handleCloseAndRun(() =>
                      onNavigateFilteredOrders(metrics.growthTargetStatus)
                    )
                  }
                  className="w-full px-4 py-2.5 border-t border-[#E8EEF7] bg-[#F4F6FA] hover:bg-[#E8EEF7] flex items-center justify-between text-xs font-medium text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span>Click to open {metrics.growthTargetLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CARD 7: Top Trending Item (Orderwise + Packing wise) */}
      <div
        className="relative group"
        onMouseEnter={() => openCard('topTrending')}
        onMouseLeave={scheduleClose}
        onFocusCapture={() => openCard('topTrending')}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setActiveCard((curr) => (curr === 'topTrending' ? null : curr));
          }
        }}
      >
        <LiveFlipTile
          flipped={kpiWave.isFlipped('topTrending')}
          axis="x"
          backTone="obsidian"
          activeAccent={activeCard === 'topTrending'}
          ariaLabel="Top Trending Item"
          ariaExpanded={activeCard === 'topTrending'}
          onClick={() =>
            handleCloseAndRun(() =>
              onNavigateWaitingSearch(
                metrics.topTrendingItem?.sku ||
                  metrics.topTrendingItem?.itemName ||
                  ''
              )
            )
          }
          onManualFlip={() => kpiWave.toggleFlip('topTrending')}
          onHoverChange={(paused) => kpiWave.setPaused('topTrending', paused)}
          frontClassName={`p-3.5 sm:p-5 rounded-b-[15px] md:rounded-bl-none md:rounded-br-[15px] ${
            activeCard === 'topTrending' ? '!bg-[#F8FAFD]' : ''
          }`}
          backClassName="p-3.5 sm:p-5 rounded-b-[15px] md:rounded-bl-none md:rounded-br-[15px]"
          front={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  title="Top Trending Item (Orderwise + Packing wise)"
                  className="text-[11px] sm:text-xs text-[#5C6B8A] group-hover:text-[#2D3B63] transition-colors truncate"
                >
                  Top Trending Item · Order + Packing
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
              </div>

              <div
                title={metrics.topTrendingItem?.itemName || 'No trending items yet'}
                className="text-base sm:text-lg font-semibold text-[#14204A] truncate"
              >
                {metrics.topTrendingItem ? metrics.topTrendingItem.itemName : '—'}
              </div>

              <div className="text-[11px] sm:text-xs text-[#5C6B8A] font-mono tabular-nums truncate pr-10">
                {metrics.topTrendingItem ? (
                  <>
                    <span className="text-[#2D3B63] font-medium">
                      Ord {metrics.topTrendingItem.orderedQty.toLocaleString('en-IN')}
                    </span>
                    {' · '}
                    <span className="text-emerald-700 font-medium">
                      Pack {metrics.topTrendingItem.packedQty.toLocaleString('en-IN')}
                    </span>{' '}
                    {metrics.topTrendingItem.unit}
                  </>
                ) : (
                  'No order or packing volume yet'
                )}
              </div>
            </div>
          }
          back={
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#FF8A9D] truncate">
                  Orderwise vs Packing Leaders
                </span>
                <span className="font-mono text-[10px] tabular-nums text-[#8A96B3] shrink-0">
                  {metrics.totalTrendingSkuCount} SKUs
                </span>
              </div>
              <div className="text-xs font-semibold text-[#F4F6FA] truncate">
                Ord: {metrics.topOrderwiseItem?.itemName || '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#C5D2EC] truncate pr-10">
                Pack: {metrics.topPackingwiseItem?.itemName || '—'}
              </div>
            </div>
          }
        />

        {activeCard === 'topTrending' && (
          <div
            role="region"
            aria-label="Top Trending Item Orderwise and Packing wise details"
            className="absolute top-full right-0 z-40 pt-2 w-[364px] max-w-[calc(100vw-2rem)]"
          >
            <div className="relative">
              <div className="w-2.5 h-2.5 rotate-45 bg-white border-l border-t border-[#C6D2E6] absolute -top-[5px] right-8 z-10" />
              <div className={popoverPanelClass}>
                {/* Header & Segmented Lens Control */}
                <div className="px-4 py-3 border-b border-[#E8EEF7] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                      Trending Items Breakdown
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#5C6B8A]">
                      {metrics.totalTrendingSkuCount}{' '}
                      {metrics.totalTrendingSkuCount === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Trending ranking mode"
                    className="grid grid-cols-3 gap-1 p-0.5 bg-[#F4F2EC] rounded"
                  >
                    {(
                      [
                        { id: 'combined' as TrendingLens, label: 'Combined' },
                        { id: 'orderwise' as TrendingLens, label: 'Orderwise' },
                        { id: 'packingwise' as TrendingLens, label: 'Packing wise' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={trendingLens === tab.id}
                        onClick={() => setTrendingLens(tab.id)}
                        className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                          trendingLens === tab.id
                            ? 'bg-white text-[#14204A] shadow-xs'
                            : 'text-[#5C6B8A] hover:text-[#14204A]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Orderwise Leader vs Packing Wise Leader Split */}
                <div className="grid grid-cols-2 divide-x divide-[#E8EEF7] border-b border-[#E8EEF7] bg-[#F8FAFD]">
                  <div className="px-4 py-2.5 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Top Orderwise
                    </div>
                    <div
                      title={metrics.topOrderwiseItem?.itemName || ''}
                      className="text-xs font-semibold text-[#14204A] truncate mt-0.5"
                    >
                      {metrics.topOrderwiseItem?.itemName || '—'}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#C8102E]">
                      {metrics.topOrderwiseItem
                        ? `${metrics.topOrderwiseItem.orderedQty.toLocaleString('en-IN')} ${
                            metrics.topOrderwiseItem.unit
                          } · ${metrics.topOrderwiseItem.orderCount} ${
                            metrics.topOrderwiseItem.orderCount === 1
                              ? 'order'
                              : 'orders'
                          }`
                        : 'No orders'}
                    </div>
                  </div>
                  <div className="px-4 py-2.5 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#5C6B8A]">
                      Top Packing Wise
                    </div>
                    <div
                      title={metrics.topPackingwiseItem?.itemName || ''}
                      className="text-xs font-semibold text-[#14204A] truncate mt-0.5"
                    >
                      {metrics.topPackingwiseItem?.itemName || '—'}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-emerald-700">
                      {metrics.topPackingwiseItem
                        ? `${metrics.topPackingwiseItem.packedQty.toLocaleString('en-IN')} ${
                            metrics.topPackingwiseItem.unit
                          } · ${metrics.topPackingwiseItem.packingSlipCount} ${
                            metrics.topPackingwiseItem.packingSlipCount === 1
                              ? 'slip'
                              : 'slips'
                          }`
                        : 'No packing slips'}
                    </div>
                  </div>
                </div>

                {/* Top 3 Leaderboard for Active Lens */}
                <div className="px-4 py-3 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                    {trendingLens === 'combined'
                      ? 'Top 3 Combined (Order + Packing)'
                      : trendingLens === 'orderwise'
                      ? 'Top 3 by Sales Order Volume'
                      : 'Top 3 by Packing Slip Volume'}
                  </div>
                  {(() => {
                    const activeList =
                      trendingLens === 'combined'
                        ? metrics.topTrendingCombined
                        : trendingLens === 'orderwise'
                        ? metrics.topTrendingOrderwise
                        : metrics.topTrendingPackingwise;

                    if (activeList.length === 0) {
                      return (
                        <div className="text-xs text-[#5C6B8A]">
                          {trendingLens === 'packingwise'
                            ? 'No packing slip items recorded yet.'
                            : 'No item volume recorded yet.'}
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-1.5">
                        {activeList.map((item, idx) => {
                          const primaryQty =
                            trendingLens === 'orderwise'
                              ? item.orderedQty
                              : trendingLens === 'packingwise'
                              ? item.packedQty
                              : item.combinedQty;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() =>
                                handleCloseAndRun(() => {
                                  if (onOpenItemProfile) {
                                    onOpenItemProfile({
                                      itemName: item.itemName,
                                      sku: item.sku,
                                    });
                                  } else if (
                                    trendingLens === 'packingwise' &&
                                    onNavigatePacking
                                  ) {
                                    onNavigatePacking();
                                  } else {
                                    onNavigateWaitingSearch(
                                      item.sku || item.itemName
                                    );
                                  }
                                })
                              }
                              className="group w-full flex items-center justify-between gap-2 text-left py-1 px-1.5 -mx-1.5 rounded hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                            >
                              <div className="min-w-0 flex items-center gap-2">
                                <span className="text-[10px] font-mono tabular-nums text-[#8A96B3] w-3">
                                  {idx + 1}.
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-[#14204A] group-hover:text-[#C8102E] group-hover:underline underline-offset-2 truncate">
                                    {item.itemName}
                                  </div>
                                  <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A] truncate">
                                    Ord {item.orderedQty.toLocaleString('en-IN')} (
                                    {item.orderCount}) · Pack{' '}
                                    {item.packedQty.toLocaleString('en-IN')} (
                                    {item.packingSlipCount})
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                                  trendingLens === 'packingwise'
                                    ? 'text-emerald-700'
                                    : trendingLens === 'orderwise'
                                    ? 'text-[#C8102E]'
                                    : 'text-[#14204A]'
                                }`}
                              >
                                {primaryQty.toLocaleString('en-IN')} {item.unit}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* Click Destination Hint */}
                <button
                  type="button"
                  onClick={() =>
                    handleCloseAndRun(() => {
                      if (trendingLens === 'packingwise' && onNavigatePacking) {
                        onNavigatePacking();
                      } else {
                        onNavigateWaitingSearch(
                          metrics.topTrendingItem?.sku ||
                            metrics.topTrendingItem?.itemName ||
                            ''
                        );
                      }
                    })
                  }
                  className="w-full px-4 py-2.5 border-t border-[#E8EEF7] bg-[#F4F6FA] hover:bg-[#E8EEF7] flex items-center justify-between text-xs font-medium text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span>
                    {trendingLens === 'packingwise' && onNavigatePacking
                      ? 'Click to open Packing Slips'
                      : 'Click to inspect in Waiting List'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </section>
  );
};
