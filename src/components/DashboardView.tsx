import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  Copy,
  Mail,
  MessageSquarePlus,
  Pause,
  Play,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  Agent,
  BaleMovement,
  CurrencyCode,
  DashboardHomePreset,
  DispatchAlertLogRecord,
  DispatchAlertRules,
  formatMoney,
  getRolePermissions,
  getStatusTextClass,
  getTicketPriorityTextClass,
  LoomRecord,
  ManufacturingUnitConfig,
  OrderStatus,
  PackingSlip,
  Party,
  SalesOrder,
  SupportTicket,
  UserRole,
  WaitingItemGroup,
  WorkspaceView,
} from '../types';
import {
  computeLiveDispatchAlerts,
  DEFAULT_DISPATCH_ALERT_RULES,
  type LiveDispatchAlert,
} from '../services/dispatchAlertsService';
import { CircleProgress } from './CircleProgress';
import { DashboardKpiStrip } from './DashboardKpiStrip';
import { ItemProfileRef } from './ItemProfileDrawer';
import { LiveFlipTile, useStaggeredTileWave } from './LiveFlipTile';
import { LoomHemicycleChart } from './LoomHemicycleChart';
import {
  CityOrderFilterSelection,
  RegionalOrderHeatmap,
} from './RegionalOrderHeatmap';
import { PartyStoriesStrip } from './PartyStoriesStrip';

const LIVE_TILES_PREF_KEY = 'orderbook_dashboard_live_tiles_v1';
const HOME_PRESET_PREF_KEY_PREFIX = 'orderbook_home_preset_v1_';
const STATUS_TILE_IDS: readonly OrderStatus[] = [
  'Draft',
  'Open',
  'Partially Shipped',
  'Ready to Close',
  'Closed',
];
const RING_TILE_IDS = ['unitFulfillment', 'ordersClosed', 'docsVerified'] as const;

interface DashboardViewProps {
  role: UserRole;
  currency: CurrencyCode;
  orders: SalesOrder[];
  parties?: Party[];
  agents?: Agent[];
  packingSlips?: PackingSlip[];
  baleMovements?: BaleMovement[];
  alertRules?: DispatchAlertRules;
  alertLogs?: DispatchAlertLogRecord[];
  companyName?: string;
  tickets: SupportTicket[];
  waitingGroups: WaitingItemGroup[];
  looms: LoomRecord[];
  manufacturingUnits: ManufacturingUnitConfig[];
  partyCount: number;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpenNewOrder: () => void;
  onOpenNewTicket: () => void;
  onOpenOrder: (orderId: string) => void;
  onOpenTicket: (ticketId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: ItemProfileRef) => void;
  onNavigate: (view: WorkspaceView) => void;
  onNavigateFilteredOrders?: (status: 'ALL' | OrderStatus) => void;
  onFilterOrdersByParty?: (partyId: string) => void;
  onNavigateCityOrders?: (selection: CityOrderFilterSelection) => void;
  onNavigateWaitingSearch?: (searchText: string) => void;
  onQuickCopyWhatsAppAlert?: (alert: LiveDispatchAlert) => Promise<void> | void;
  onQuickSendGmailAlert?: (alert: LiveDispatchAlert) => Promise<void> | void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  role,
  currency,
  orders,
  parties = [],
  agents = [],
  packingSlips = [],
  baleMovements = [],
  alertRules,
  alertLogs = [],
  companyName = 'Thakur Handloom',
  tickets,
  waitingGroups,
  looms,
  manufacturingUnits,
  partyCount,
  loading,
  error = null,
  onRetry,
  onOpenNewOrder,
  onOpenNewTicket,
  onOpenOrder,
  onOpenTicket,
  onOpenPartyProfile,
  onOpenItemProfile,
  onNavigate,
  onNavigateFilteredOrders,
  onFilterOrdersByParty,
  onNavigateCityOrders,
  onNavigateWaitingSearch,
  onQuickCopyWhatsAppAlert,
  onQuickSendGmailAlert,
}) => {
  const perms = getRolePermissions(role);

  const defaultPresetForRole: DashboardHomePreset =
    role === 'data_operator' ? 'dispatch-desk' : 'overview';

  const [homePreset, setHomePreset] = useState<DashboardHomePreset>(() => {
    if (!perms.isStaff) return 'overview';
    try {
      const saved = localStorage.getItem(`${HOME_PRESET_PREF_KEY_PREFIX}${role}`);
      if (
        saved === 'overview' ||
        saved === 'dispatch-desk' ||
        saved === 'order-desk' ||
        saved === 'production-desk'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return defaultPresetForRole;
  });

  const [copiedQuickAlertId, setCopiedQuickAlertId] = useState<string | null>(null);
  const [sendingQuickAlertId, setSendingQuickAlertId] = useState<string | null>(null);

  const handleSelectHomePreset = (next: DashboardHomePreset) => {
    setHomePreset(next);
    try {
      localStorage.setItem(`${HOME_PRESET_PREF_KEY_PREFIX}${role}`, next);
    } catch {
      // ignore storage errors
    }
  };

  const liveDispatchAlerts = useMemo(() => {
    if (!perms.isStaff) return [];
    return computeLiveDispatchAlerts({
      orders,
      packingSlips,
      baleMovements,
      parties,
      agents,
      rules: alertRules || DEFAULT_DISPATCH_ALERT_RULES,
      logs: alertLogs,
      companyName,
    });
  }, [
    perms.isStaff,
    orders,
    packingSlips,
    baleMovements,
    parties,
    agents,
    alertRules,
    alertLogs,
    companyName,
  ]);

  const overdueAlerts = useMemo(
    () => liveDispatchAlerts.filter((a) => a.triggerType === 'delay_overdue'),
    [liveDispatchAlerts]
  );

  const recentDispatchAlerts = useMemo(
    () =>
      liveDispatchAlerts
        .filter((a) => a.triggerType === 'dispatch_packing')
        .slice(0, 4),
    [liveDispatchAlerts]
  );

  const [autoFlipEnabled, setAutoFlipEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(LIVE_TILES_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const statusWave = useStaggeredTileWave(STATUS_TILE_IDS, {
    enabled: autoFlipEnabled && !loading && orders.length > 0,
    stepIntervalMs: 3800,
    holdBackMs: 4600,
    initialDelayMs: 1400,
  });

  const ringWave = useStaggeredTileWave(RING_TILE_IDS, {
    enabled: autoFlipEnabled && !loading && orders.length > 0,
    stepIntervalMs: 4600,
    holdBackMs: 5200,
    initialDelayMs: 3600,
  });

  const toggleAutoFlip = () => {
    setAutoFlipEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(LIVE_TILES_PREF_KEY, String(next));
      } catch {
        // ignore storage restrictions
      }
      if (!next) {
        statusWave.resetAllToFront();
        ringWave.resetAllToFront();
      }
      return next;
    });
  };

  /* ----------------------------------------------------------------------- */
  /* STATE 1: LOADING SKELETON (Geometry-matched to Above-the-Fold & Ledger) */
  /* ----------------------------------------------------------------------- */
  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Loading orderbook overview"
        className="space-y-10"
      >
        <section className="space-y-8 pb-8 border-b border-[#141923]/10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-xl w-full">
              <div className="skeleton-block h-9 w-80 max-w-full" />
              <div className="skeleton-block h-4 w-96 max-w-full" />
            </div>
            <div className="flex items-center gap-3">
              <div className="skeleton-block h-11 w-40 rounded-[6px]" />
              <div className="skeleton-block h-11 w-32 rounded-[6px]" />
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="space-y-2.5">
                <div className="skeleton-block h-3 w-24" />
                <div className="skeleton-block h-7 w-36" />
                <div className="skeleton-block h-3 w-28" />
              </div>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8 space-y-4">
            <div className="skeleton-block h-5 w-44" />
            <div className="divide-y divide-[#141923]/10 border-t border-[#141923]/10">
              {[0, 1, 2, 3, 4].map((row) => (
                <div key={row} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="skeleton-block h-3.5 w-32" />
                    <div className="skeleton-block h-3 w-48" />
                  </div>
                  <div className="skeleton-block h-4 w-24" />
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-4 space-y-4">
            <div className="skeleton-block h-5 w-36" />
            <div className="divide-y divide-[#141923]/10 border-t border-[#141923]/10">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="py-3.5 space-y-1.5">
                  <div className="skeleton-block h-3.5 w-40" />
                  <div className="skeleton-block h-3 w-24" />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    );
  }

  /* ----------------------------------------------------------------------- */
  /* STATE 2: FULL ERROR STATE (When no orders loaded and sync failed)       */
  /* ----------------------------------------------------------------------- */
  if (error && orders.length === 0) {
    return (
      <section
        role="alert"
        className="max-w-xl py-14 space-y-6 border-t border-[#141923]/12"
      >
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-2 text-[12px] font-semibold text-[#B81D38]">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Unable to load live orderbook</span>
          </div>
          <h2 className="font-display text-[length:var(--text-display)] font-semibold text-[#141923] leading-[1.15]">
            Your order data could not be reached.
          </h2>
          <p className="text-[14px] text-[#596273] leading-relaxed">{error}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="btn-primary min-h-[44px] px-5 py-2.5 text-[14px]"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Retry sync
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-[14px] font-medium text-[#141923] hover:text-[#B81D38] underline underline-offset-4 cursor-pointer"
          >
            Open Sales Register
          </button>
        </div>
      </section>
    );
  }

  /* ----------------------------------------------------------------------- */
  /* STATE 3: EMPTY STATE (Unboxed Editorial Prompt + Primary CTA)           */
  /* ----------------------------------------------------------------------- */
  if (orders.length === 0) {
    return (
      <div className="space-y-12">
        <section className="max-w-2xl py-10 space-y-6 border-b border-[#141923]/10">
          <div className="space-y-3">
            <h2 className="font-display text-[length:var(--text-display)] font-semibold text-[#141923] leading-[1.12]">
              {perms.isStaff
                ? 'Start the season ledger with your first sales order.'
                : 'No sales orders are recorded on your account yet.'}
            </h2>
            <p className="text-[14px] text-[#596273] leading-relaxed max-w-xl">
              {perms.isStaff
                ? 'Record a buyer demand to generate dual Global and Partywise numbers, populate the itemwise waiting queue, and track bale dispatch completion.'
                : 'Once sales orders are booked for your party account, you can track fulfillment progress, partywise serial numbers, and pending items here.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="btn-primary min-h-[44px] px-5 py-2.5 text-[14px]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {role === 'client' ? 'Request First Draft Order' : 'New Sales Order'}
            </button>

            {role === 'client' ? (
              <button
                type="button"
                onClick={onOpenNewTicket}
                className="btn-secondary min-h-[44px] px-4 py-2.5 text-[14px]"
              >
                <MessageSquarePlus className="w-4 h-4 text-[#B81D38]" aria-hidden="true" />
                Raise CRM Ticket
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('parties')}
                className="text-[14px] font-medium text-[#141923] hover:text-[#B81D38] underline underline-offset-4 cursor-pointer"
              >
                Review Buyer Parties ({partyCount})
              </button>
            )}
          </div>
        </section>

        {perms.isStaff && (
          <LoomHemicycleChart
            looms={looms}
            manufacturingUnits={manufacturingUnits}
            onNavigate={onNavigate}
          />
        )}
      </div>
    );
  }

  /* ----------------------------------------------------------------------- */
  /* POPULATED ORDERBOOK METRICS                                             */
  /* ----------------------------------------------------------------------- */
  const activeOrders = orders.filter((o) => o.status !== 'Cancelled');
  const totalBookValue = activeOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
  const totalOrderedUnits = activeOrders.reduce((s, o) => s + o.totalOrderedQty, 0);
  const totalDispatchedUnits = activeOrders.reduce(
    (s, o) => s + o.totalDispatchedQty,
    0
  );

  const overallFulfillmentPct =
    totalOrderedUnits > 0
      ? Math.round((totalDispatchedUnits / totalOrderedUnits) * 100)
      : 0;

  const closedOrdersCount = activeOrders.filter((o) => o.status === 'Closed').length;
  const completedOrderPct =
    activeOrders.length > 0
      ? Math.round((closedOrdersCount / activeOrders.length) * 100)
      : 0;

  const docsVerifiedCount = activeOrders.filter(
    (o) => Boolean(o.invoiceNumber) && Boolean(o.lrNumber)
  ).length;
  const docsVerifiedPct =
    activeOrders.length > 0
      ? Math.round((docsVerifiedCount / activeOrders.length) * 100)
      : 0;

  const recentOrders = orders.slice(0, 6);
  const topWaiting = waitingGroups.slice(0, 5);

  const navigateByOrderStatus = (status: 'ALL' | OrderStatus) => {
    if (onNavigateFilteredOrders) {
      onNavigateFilteredOrders(status);
    } else {
      onNavigate('orders');
    }
  };

  const orderStatusTiles: Array<{
    status: OrderStatus;
    label: string;
    count: number;
    amount: number;
    sharePct: number;
    orderedQty: number;
    dispatchedQty: number;
    leadRef: string;
    leadParty: string;
  }> = (
    [
      { status: 'Draft', label: 'Draft' },
      { status: 'Open', label: 'Open' },
      { status: 'Partially Shipped', label: 'Partially Shipped' },
      { status: 'Ready to Close', label: 'Ready to Close' },
      { status: 'Closed', label: 'Closed' },
    ] as const
  ).map((cfg) => {
    const matching = activeOrders.filter((o) => o.status === cfg.status);
    const amount = matching.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const orderedQty = matching.reduce(
      (sum, o) => sum + (o.totalOrderedQty || 0),
      0
    );
    const dispatchedQty = matching.reduce(
      (sum, o) => sum + (o.totalDispatchedQty || 0),
      0
    );
    const leadOrder = [...matching].sort(
      (a, b) => (b.totalAmount || 0) - (a.totalAmount || 0)
    )[0];
    const sharePct =
      activeOrders.length > 0
        ? Math.round((matching.length / activeOrders.length) * 100)
        : 0;
    return {
      status: cfg.status,
      label: cfg.label,
      count: matching.length,
      amount,
      sharePct,
      orderedQty,
      dispatchedQty,
      leadRef: leadOrder?.globalOrderNumber || '',
      leadParty: leadOrder?.partyName || '',
    };
  });

  const draftOrdersCount = activeOrders.filter((o) => o.status === 'Draft').length;
  const openOrdersCount = activeOrders.filter((o) => o.status === 'Open').length;
  const partialOrdersCount = activeOrders.filter(
    (o) => o.status === 'Partially Shipped'
  ).length;
  const readyOrdersCount = activeOrders.filter(
    (o) => o.status === 'Ready to Close'
  ).length;
  const actionQueueCount = draftOrdersCount + readyOrdersCount;
  const totalPendingUnits = waitingGroups.reduce(
    (s, g) => s + g.totalPendingQty,
    0
  );
  const unverifiedDocsCount = Math.max(
    0,
    activeOrders.length - docsVerifiedCount
  );

  const activePreset: DashboardHomePreset = perms.isStaff ? homePreset : 'overview';
  const showKpiStrip = activePreset === 'overview' || activePreset === 'order-desk';
  const showHeatmap = activePreset === 'overview';
  const showFulfillmentRings =
    activePreset === 'overview' || activePreset === 'production-desk';
  const showOrderStatusTiles = activePreset !== 'production-desk';
  const showBottomLoomChart = perms.isStaff && activePreset === 'overview';

  const handleQuickCopy = async (alert: LiveDispatchAlert) => {
    if (onQuickCopyWhatsAppAlert) {
      await onQuickCopyWhatsAppAlert(alert);
    } else {
      try {
        await navigator.clipboard.writeText(alert.whatsappMessages.party);
      } catch {
        // ignore
      }
    }
    setCopiedQuickAlertId(alert.id);
    window.setTimeout(() => {
      setCopiedQuickAlertId((prev) => (prev === alert.id ? null : prev));
    }, 2000);
  };

  const handleQuickSendGmail = async (alert: LiveDispatchAlert) => {
    if (!onQuickSendGmailAlert) {
      onNavigate('dispatch-alerts');
      return;
    }
    setSendingQuickAlertId(alert.id);
    try {
      await onQuickSendGmailAlert(alert);
    } finally {
      setSendingQuickAlertId(null);
    }
  };

  const heroHeadline =
    activePreset === 'dispatch-desk'
      ? overdueAlerts.length > 0
        ? `${overdueAlerts.length} overdue ${overdueAlerts.length === 1 ? 'dispatch needs' : 'dispatches need'} follow-up.`
        : 'All scheduled dispatches are on track.'
      : activePreset === 'production-desk'
      ? `${looms.length} looms tracked against ${totalPendingUnits.toLocaleString('en-IN')} waiting units.`
      : perms.isStaff
      ? `${openOrdersCount + partialOrdersCount} active orders moving from loom to dispatch.`
      : `${activeOrders.length} ${activeOrders.length === 1 ? 'order' : 'orders'} on your ledger, ${overallFulfillmentPct}% dispatched.`;

  const heroSummary =
    perms.isStaff
      ? `${formatMoney(totalBookValue, currency)} active book across ${partyCount} ${partyCount === 1 ? 'party' : 'parties'} · ${totalPendingUnits.toLocaleString('en-IN')} units pending in ${waitingGroups.length} waiting ${waitingGroups.length === 1 ? 'quality' : 'qualities'}.`
      : `${totalDispatchedUnits.toLocaleString('en-IN')} of ${totalOrderedUnits.toLocaleString('en-IN')} ordered units shipped · ${totalPendingUnits.toLocaleString('en-IN')} units currently awaiting dispatch.`;

  return (
    <div className="space-y-10">
      {/* Inline Non-Blocking Sync Error Banner (if background refresh fails) */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 py-3 px-4 bg-[#B81D38]/[0.06] border border-[#B81D38]/25 rounded-[6px] text-[12px] text-[#141923]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#B81D38] shrink-0" aria-hidden="true" />
            <span className="truncate">{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 font-semibold text-[#B81D38] hover:underline whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry sync
            </button>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* ABOVE-THE-FOLD EDITORIAL COMMAND SECTION (Unboxed, Hierarchy by   */}
      {/* Type Weight, Spacing & Alignment — Clear Single-Primary CTA)      */}
      {/* ================================================================= */}
      <section
        aria-label="Orderbook command summary"
        className="space-y-8 pb-8 border-b border-[#141923]/10"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <h2 className="font-display text-[length:var(--text-display)] font-semibold text-[#141923] leading-[1.12] tracking-[-0.025em] text-balance">
              {heroHeadline}
            </h2>
            <p className="text-[14px] text-[#596273] leading-relaxed tabular-nums max-w-[65ch] text-pretty">
              {heroSummary}
            </p>
          </div>

          {/* Clear CTA Hierarchy: 1 Primary Madder Crimson Action + Quiet Text Links */}
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="btn-primary min-h-[44px] px-5 py-2.5 text-[14px]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {role === 'client' ? 'Request Draft Order' : 'New Sales Order'}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('waiting')}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-[14px] font-medium text-[#141923] hover:text-[#B81D38] transition-opacity duration-150 cursor-pointer whitespace-nowrap"
            >
              <span>Waiting Queue</span>
              <span className="font-mono tabular-nums text-[12px] text-[#596273]">
                ({waitingGroups.length})
              </span>
            </button>

            {perms.isStaff && (
              <button
                type="button"
                onClick={() => onNavigate('dispatch-alerts')}
                className={`min-h-[40px] inline-flex items-center gap-1.5 text-[14px] font-medium transition-opacity duration-150 cursor-pointer whitespace-nowrap ${
                  overdueAlerts.length > 0
                    ? 'text-[#B81D38] font-semibold'
                    : 'text-[#596273] hover:text-[#141923]'
                }`}
              >
                <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {overdueAlerts.length > 0
                    ? `${overdueAlerts.length} Overdue`
                    : 'Dispatch Alerts'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Open 4-Column Typographic Ledger Strip (Zero Card Boxes, Subtle Column Dividers) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-6 gap-x-4 lg:gap-x-0 lg:divide-x divide-[#141923]/10 pt-1">
          <button
            type="button"
            onClick={() => navigateByOrderStatus('ALL')}
            className="group text-left py-1.5 px-2 -mx-2 lg:mx-0 lg:pl-0 lg:pr-6 space-y-1 cursor-pointer rounded-[6px] hover:bg-[#141923]/[0.025] active:scale-[0.99] transition-[background-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-4"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-[#596273] group-hover:text-[#141923] transition-colors duration-150">
              <span>Active Book Value</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 text-[#B81D38] transition-opacity duration-150 shrink-0" />
            </div>
            <div className="font-display text-[22px] sm:text-[26px] font-semibold text-[#141923] tabular-nums tracking-[-0.02em] truncate">
              {formatMoney(totalBookValue, currency)}
            </div>
            <div className="text-[12px] text-[#596273] tabular-nums">
              {activeOrders.length} active · {partyCount}{' '}
              {partyCount === 1 ? 'party' : 'parties'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('waiting')}
            className="group text-left py-1.5 px-2 -mx-2 lg:mx-0 lg:px-6 space-y-1 cursor-pointer rounded-[6px] hover:bg-[#141923]/[0.025] active:scale-[0.99] transition-[background-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-4"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-[#596273] group-hover:text-[#141923] transition-colors duration-150">
              <span>Pending Dispatch</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 text-[#B81D38] transition-opacity duration-150 shrink-0" />
            </div>
            <div className="font-display text-[22px] sm:text-[26px] font-semibold text-[#141923] tabular-nums tracking-[-0.02em] truncate">
              {totalPendingUnits.toLocaleString('en-IN')}
            </div>
            <div className="text-[12px] text-[#596273] tabular-nums">
              Across {waitingGroups.length} waiting{' '}
              {waitingGroups.length === 1 ? 'quality' : 'qualities'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigateByOrderStatus('Partially Shipped')}
            className="group text-left py-1.5 px-2 -mx-2 lg:mx-0 lg:px-6 space-y-1 cursor-pointer rounded-[6px] hover:bg-[#141923]/[0.025] active:scale-[0.99] transition-[background-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-4"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-[#596273] group-hover:text-[#141923] transition-colors duration-150">
              <span>Unit Fulfillment</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 text-[#B81D38] transition-opacity duration-150 shrink-0" />
            </div>
            <div className="font-display text-[22px] sm:text-[26px] font-semibold text-[#141923] tabular-nums tracking-[-0.02em]">
              {overallFulfillmentPct}%
            </div>
            <div className="text-[12px] text-[#596273] tabular-nums truncate">
              {totalDispatchedUnits.toLocaleString('en-IN')} /{' '}
              {totalOrderedUnits.toLocaleString('en-IN')} units
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              navigateByOrderStatus(
                readyOrdersCount > 0
                  ? 'Ready to Close'
                  : draftOrdersCount > 0
                  ? 'Draft'
                  : 'Open'
              )
            }
            className="group text-left py-1.5 px-2 -mx-2 lg:mx-0 lg:pl-6 lg:pr-0 space-y-1 cursor-pointer rounded-[6px] hover:bg-[#141923]/[0.025] active:scale-[0.99] transition-[background-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-4"
          >
            <div className="flex items-center justify-between gap-2 text-[12px] text-[#596273] group-hover:text-[#141923] transition-colors duration-150">
              <span>Action Queue</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 text-[#B81D38] transition-opacity duration-150 shrink-0" />
            </div>
            <div
              className={`font-display text-[22px] sm:text-[26px] font-semibold tabular-nums tracking-[-0.02em] ${
                actionQueueCount > 0 ? 'text-[#B81D38]' : 'text-[#141923]'
              }`}
            >
              {actionQueueCount.toLocaleString('en-IN')}
            </div>
            <div className="text-[12px] text-[#596273] tabular-nums">
              {draftOrdersCount} draft · {readyOrdersCount} ready to close
            </div>
          </button>
        </div>

        {/* Clean Unboxed Desk View Tabs with Fluid Sliding Indicator (Staff Only) */}
        {perms.isStaff && (
          <nav
            aria-label="Workspace desk view"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2"
          >
            {(
              [
                { id: 'overview', label: 'Overview' },
                {
                  id: 'dispatch-desk',
                  label:
                    overdueAlerts.length > 0
                      ? `Dispatch Desk (${overdueAlerts.length})`
                      : 'Dispatch Desk',
                },
                { id: 'order-desk', label: 'Order Entry Desk' },
                { id: 'production-desk', label: 'Production & Looms' },
              ] as const
            ).map((preset) => {
              const selected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectHomePreset(preset.id)}
                  className={`relative pb-2 text-[14px] transition-colors duration-150 active:scale-[0.985] cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'font-semibold text-[#141923]'
                      : 'font-medium text-[#596273] hover:text-[#141923]'
                  }`}
                >
                  {preset.label}
                  {selected && (
                    <motion.span
                      layoutId="dashboard-desk-active-indicator"
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-0 h-[2px] bg-[#B81D38]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </section>

      {/* DISPATCH DESK PRESET LEAD PANEL (Unboxed 2-Column Split) */}
      {perms.isStaff && activePreset === 'dispatch-desk' && (
        <section className="space-y-6 pb-8 border-b border-[#141923]/10">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h3 className="font-display text-[18px] font-semibold text-[#141923]">
              Priority Delays &amp; Dispatch Alerts
            </h3>
            <div className="flex flex-wrap items-center gap-4 text-[12px]">
              <button
                type="button"
                onClick={() => onNavigate('packing')}
                className="font-medium text-[#596273] hover:text-[#141923] transition-colors duration-150 cursor-pointer"
              >
                Packing Slips ({packingSlips.length})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('bale-movement')}
                className="font-medium text-[#596273] hover:text-[#141923] transition-colors duration-150 cursor-pointer"
              >
                Bale Movement ({baleMovements.length})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('dispatch-alerts')}
                className="font-semibold text-[#B81D38] hover:underline transition-colors duration-150 cursor-pointer"
              >
                Open Alerts Center →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:divide-x divide-[#141923]/10">
            {/* Overdue & Delayed Follow-Ups */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[#B81D38]">
                  Overdue &amp; Delayed Pending ({overdueAlerts.length})
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('dispatch-alerts')}
                  className="font-medium text-[#596273] hover:text-[#141923] transition-colors duration-150 cursor-pointer"
                >
                  View all
                </button>
              </div>
              {overdueAlerts.length === 0 ? (
                <p className="text-[14px] text-[#596273] py-3">
                  All active orders are on schedule with zero overdue dispatches.
                </p>
              ) : (
                <div className="divide-y divide-[#141923]/10 border-t border-[#141923]/10">
                  {overdueAlerts.slice(0, 4).map((alert) => (
                    <div
                      key={alert.id}
                      className="py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => alert.orderId && onOpenOrder(alert.orderId)}
                            className="text-[12px] font-semibold text-[#141923] hover:text-[#B81D38] font-mono cursor-pointer shrink-0"
                          >
                            {alert.entityRef}
                          </button>
                          <span className="text-[14px] font-medium text-[#141923] truncate">
                            {alert.partyName}
                          </span>
                        </div>
                        <div className="text-[12px] text-[#B81D38] truncate mt-0.5">
                          {alert.title} · {alert.subtitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleQuickCopy(alert)}
                          title="Copy WhatsApp follow-up message"
                          className="btn-secondary px-2.5 py-1 text-[12px]"
                        >
                          {copiedQuickAlertId === alert.id ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          WA
                        </button>
                        <button
                          type="button"
                          disabled={sendingQuickAlertId === alert.id}
                          onClick={() => void handleQuickSendGmail(alert)}
                          title="Send delay alert via Gmail"
                          className="btn-dark px-2.5 py-1 text-[12px]"
                        >
                          <Mail className="w-3 h-3" />
                          {sendingQuickAlertId === alert.id ? '...' : 'Gmail'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Latest Dispatches & LR Notifications */}
            <div className="lg:pl-8 space-y-3">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[#141923]">
                  Recent Packing Slips &amp; LR Dispatches ({recentDispatchAlerts.length})
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('packing')}
                  className="font-medium text-[#596273] hover:text-[#141923] cursor-pointer"
                >
                  Open Packing
                </button>
              </div>
              {recentDispatchAlerts.length === 0 ? (
                <p className="text-[14px] text-[#596273] py-3">
                  No recent packing slips or dispatched bales logged in the last 21 days.
                </p>
              ) : (
                <div className="divide-y divide-[#141923]/10 border-t border-[#141923]/10">
                  {recentDispatchAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-[14px] font-medium text-[#141923] truncate">
                          <span className="font-mono text-[12px] text-[#596273]">
                            {alert.entityRef}
                          </span>{' '}
                          · {alert.partyName}
                        </div>
                        <div className="text-[12px] text-[#596273] truncate mt-0.5">
                          {alert.title} · {alert.subtitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleQuickCopy(alert)}
                          className="btn-secondary px-2.5 py-1 text-[12px]"
                        >
                          {copiedQuickAlertId === alert.id ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          WA
                        </button>
                        <button
                          type="button"
                          disabled={sendingQuickAlertId === alert.id}
                          onClick={() => void handleQuickSendGmail(alert)}
                          className="btn-dark px-2.5 py-1 text-[12px]"
                        >
                          <Mail className="w-3 h-3" />
                          {sendingQuickAlertId === alert.id ? '...' : 'Gmail'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ORDER ENTRY DESK PRESET LEAD PANEL */}
      {perms.isStaff && activePreset === 'order-desk' && (
        <section className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#141923]/10">
          <div className="space-y-1">
            <h3 className="font-display text-[18px] font-semibold text-[#141923]">
              Fast Daily Booking Shortcuts
            </h3>
            <p className="text-[12px] text-[#596273] tabular-nums">
              {openOrdersCount} open · {partialOrdersCount} partially shipped ·{' '}
              {waitingGroups.length} waiting qualities
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[14px]">
            <button
              type="button"
              onClick={() => onNavigate('parties')}
              className="font-medium text-[#141923] hover:text-[#B81D38] cursor-pointer"
            >
              Buyer Parties ({partyCount})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pricelists')}
              className="font-medium text-[#141923] hover:text-[#B81D38] cursor-pointer"
            >
              Pricelists
            </button>
          </div>
        </section>
      )}

      {/* PRODUCTION & LOOMS PRESET LEAD PANEL */}
      {perms.isStaff && activePreset === 'production-desk' && (
        <section className="space-y-6 pb-8 border-b border-[#141923]/10">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-[18px] font-semibold text-[#141923]">
                Production &amp; Loom Floor
              </h3>
              <p className="text-[12px] text-[#596273] tabular-nums">
                {looms.length} looms tracked · {waitingGroups.length} waiting
                qualities · {totalPendingUnits.toLocaleString('en-IN')} pending units
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[14px]">
              <button
                type="button"
                onClick={() => onNavigate('looms')}
                className="font-semibold text-[#B81D38] hover:underline cursor-pointer"
              >
                Open Looms
              </button>
              <button
                type="button"
                onClick={() => onNavigate('warp')}
                className="font-medium text-[#141923] hover:text-[#B81D38] cursor-pointer"
              >
                Warp &amp; Beams
              </button>
              <button
                type="button"
                onClick={() => onNavigate('duties')}
                className="font-medium text-[#141923] hover:text-[#B81D38] cursor-pointer"
              >
                Duties
              </button>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="font-medium text-[#141923] hover:text-[#B81D38] cursor-pointer"
              >
                Attendance
              </button>
            </div>
          </div>
          <LoomHemicycleChart
            looms={looms}
            manufacturingUnits={manufacturingUnits}
            onNavigate={onNavigate}
          />
        </section>
      )}

      {/* Pending Party Stories Strip (Staff) */}
      {perms.isStaff && activePreset !== 'production-desk' && (
        <PartyStoriesStrip
          orders={orders}
          parties={parties}
          currency={currency}
          onOpenOrder={onOpenOrder}
          onOpenPartyProfile={onOpenPartyProfile}
          onOpenItemProfile={onOpenItemProfile}
          onFilterOrdersByParty={onFilterOrdersByParty}
        />
      )}

      {/* ================================================================= */}
      {/* TWO-COLUMN OPERATIONAL LEDGER (Unboxed Tables Separated by Rules) */}
      {/* ================================================================= */}
      <motion.section
        aria-label="Recent orders and waiting queue"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start"
      >
        {/* Recent Sales Orders (8 Columns — Open Table on Canvas) */}
        <div className="lg:col-span-8 space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-display text-[18px] font-semibold text-[#141923]">
              Recent Sales Orders
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-[12px] font-semibold text-[#B81D38] hover:underline whitespace-nowrap cursor-pointer"
            >
              View all orders →
            </button>
          </div>

          {/* Mobile Recent Orders List */}
          <div className="sm:hidden divide-y divide-[#141923]/10 border-t border-[#141923]/12">
            {recentOrders.map((order) => {
              const pct = order.toleranceClosed
                ? 100
                : order.totalOrderedQty > 0
                ? Math.round((order.totalDispatchedQty / order.totalOrderedQty) * 100)
                : 0;
              return (
                <div
                  key={order.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenOrder(order.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenOrder(order.id);
                    }
                  }}
                  className="py-3.5 cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-[#B81D38]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap font-mono tabular-nums text-[12px]">
                      <span className="font-semibold text-[#141923]">
                        {order.globalOrderNumber}
                      </span>
                      <span className="text-[#B81D38]">
                        {order.partyOrderNumber}
                      </span>
                    </div>
                    <div className="text-[14px] font-semibold text-[#141923] truncate">
                      {order.partyName}
                    </div>
                    <div className="flex items-center gap-2 text-[12px] text-[#596273]">
                      <span>{order.orderDate}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${getStatusTextClass(order.status)}`}>
                        {order.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <div className="font-mono tabular-nums text-[12px] font-semibold text-[#141923]">
                        {formatMoney(order.totalAmount, currency)}
                      </div>
                      <div className="text-[12px] text-[#596273]">
                        {order.lineItems.length}{' '}
                        {order.lineItems.length === 1 ? 'item' : 'items'}
                      </div>
                    </div>
                    <CircleProgress percentage={pct} size={34} strokeWidth={3} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Open Ledger Table */}
          <div className="hidden sm:block overflow-x-auto border-t border-[#141923]/15">
            <table className="w-full text-left border-collapse text-[14px]">
              <thead>
                <tr className="border-b border-[#141923]/12 text-[12px] text-[#596273] font-medium">
                  <th className="py-2.5 pr-4">Global / Party SO#</th>
                  <th className="py-2.5 px-3">Party</th>
                  <th className="py-2.5 px-3 text-center">Progress</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#141923]/10">
                {recentOrders.map((order) => {
                  const pct = order.toleranceClosed
                    ? 100
                    : order.totalOrderedQty > 0
                    ? Math.round((order.totalDispatchedQty / order.totalOrderedQty) * 100)
                    : 0;
                  return (
                    <tr
                      key={order.id}
                      tabIndex={0}
                      role="button"
                      onClick={() => onOpenOrder(order.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenOrder(order.id);
                        }
                      }}
                      className="hover:bg-[#141923]/[0.03] transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B81D38] focus-visible:outline-offset-[-2px]"
                    >
                      <td className="py-3.5 pr-4 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-[12px] font-semibold text-[#141923]">
                          {order.globalOrderNumber}
                        </div>
                        <div className="font-mono tabular-nums text-[12px] text-[#B81D38]">
                          {order.partyOrderNumber}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        {onOpenPartyProfile ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenPartyProfile({
                                partyId: order.partyId,
                                partyName: order.partyName,
                              });
                            }}
                            title={`Open ${order.partyName} profile`}
                            className="block font-semibold text-[#141923] hover:text-[#B81D38] hover:underline underline-offset-2 truncate max-w-[220px] text-left cursor-pointer"
                          >
                            {order.partyName}
                          </button>
                        ) : (
                          <div className="font-semibold text-[#141923] truncate max-w-[220px]">
                            {order.partyName}
                          </div>
                        )}
                        <div className="text-[12px] text-[#596273]">
                          {order.orderDate} · {order.lineItems.length}{' '}
                          {order.lineItems.length === 1 ? 'item' : 'items'}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <CircleProgress percentage={pct} size={34} strokeWidth={3} />
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap text-[12px]">
                        <span className={`font-medium ${getStatusTextClass(order.status)}`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="py-3.5 pl-4 text-right font-mono tabular-nums text-[14px] font-semibold text-[#141923] whitespace-nowrap">
                        {formatMoney(order.totalAmount, currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column (4 Columns): Itemwise Waiting Queue + CRM Tickets (Unboxed) */}
        <div className="lg:col-span-4 space-y-10">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-[18px] font-semibold text-[#141923]">
                Itemwise Waiting List
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('waiting')}
                className="text-[12px] font-semibold text-[#B81D38] hover:underline whitespace-nowrap cursor-pointer"
              >
                Manage queue
              </button>
            </div>
            {topWaiting.length === 0 ? (
              <p className="py-4 border-t border-[#141923]/12 text-[14px] text-[#596273]">
                All confirmed line items have been fully dispatched.
              </p>
            ) : (
              <div className="divide-y divide-[#141923]/10 border-t border-[#141923]/15">
                {topWaiting.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (onOpenItemProfile) {
                        onOpenItemProfile({
                          itemName: item.itemName,
                          sku: item.sku,
                        });
                      } else {
                        onNavigate('waiting');
                      }
                    }}
                    title={`Open ${item.itemName} item profile`}
                    className="group w-full py-3 px-2 -mx-2 rounded-[6px] hover:bg-[#141923]/[0.03] transition-colors duration-150 text-left flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-[#141923] group-hover:text-[#B81D38] truncate">
                        {item.itemName}
                      </div>
                      <div className="text-[12px] text-[#596273] mt-0.5">
                        <span className="font-mono">{item.sku}</span> · {item.partyCount}{' '}
                        {item.partyCount === 1 ? 'party' : 'parties'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-[12px] font-semibold text-[#B81D38]">
                        {item.totalPendingQty.toLocaleString('en-IN')} {item.unit}
                      </div>
                      <div className="font-mono tabular-nums text-[12px] text-[#596273]">
                        {item.completionPct}% done
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* CRM Support Queue (Unboxed) */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-[18px] font-semibold text-[#141923]">
                {role === 'client' ? 'My CRM Tickets' : 'CRM Support Queue'}
              </h3>
              <button
                type="button"
                onClick={onOpenNewTicket}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#B81D38] hover:underline whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Raise Ticket
              </button>
            </div>
            {tickets.length === 0 ? (
              <div className="py-4 border-t border-[#141923]/12 text-[14px] text-[#596273] space-y-2.5">
                <p>
                  {role === 'client'
                    ? 'Need an LR copy, GST invoice, ledger statement, or dispatch update? Raise a CRM ticket anytime.'
                    : 'No open CRM tickets from client portal parties.'}
                </p>
                <button
                  type="button"
                  onClick={onOpenNewTicket}
                  className="text-[12px] font-semibold text-[#B81D38] hover:underline cursor-pointer"
                >
                  Generate first CRM ticket →
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#141923]/10 border-t border-[#141923]/15">
                {tickets.slice(0, 4).map((ticket) => (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => onOpenTicket(ticket.id)}
                    className="w-full py-3 px-2 -mx-2 rounded-[6px] hover:bg-[#141923]/[0.03] transition-colors duration-150 text-left space-y-1 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-mono font-semibold text-[#B81D38]">
                        {ticket.ticketNumber}
                      </span>
                      <span className="font-medium text-[#596273]">
                        {ticket.status}
                      </span>
                    </div>
                    <div className="text-[14px] font-medium text-[#141923] truncate">
                      {ticket.subject}
                    </div>
                    <div className="text-[12px] text-[#596273] truncate">
                      <span className="font-medium text-[#141923]">
                        {ticket.partyName}
                      </span>
                      {ticket.orderRef ? ` · ${ticket.orderRef}` : ''}
                      {' · '}
                      <span className={getTicketPriorityTextClass(ticket.priority)}>
                        {ticket.priority || 'Normal'}
                      </span>
                    </div>
                  </button>
                ))}
                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('tickets')}
                    className="text-[12px] font-semibold text-[#B81D38] hover:underline cursor-pointer"
                  >
                    Open CRM Helpdesk ({tickets.length}) →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.section>

      {/* ================================================================= */}
      {/* ORDER STATUS STAGE STRIP (De-boxed with Single Top/Bottom Rule)   */}
      {/* ================================================================= */}
      {showOrderStatusTiles && (
        <motion.section
          aria-label="Sales Order Status"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-3 pt-6 border-t border-[#141923]/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 min-w-0">
              <h3 className="font-display text-[18px] font-semibold text-[#141923] whitespace-nowrap">
                Order Pipeline by Stage
              </h3>
              <button
                type="button"
                onClick={toggleAutoFlip}
                title={
                  autoFlipEnabled
                    ? 'Pause automatic live tile flips'
                    : 'Resume automatic staggered live tile flips'
                }
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#596273] hover:text-[#141923] cursor-pointer whitespace-nowrap shrink-0"
              >
                {autoFlipEnabled ? (
                  <Pause className="w-3 h-3 text-[#B81D38]" />
                ) : (
                  <Play className="w-3 h-3 text-[#596273]" />
                )}
                <span>{autoFlipEnabled ? 'Live Tiles: Auto' : 'Live Tiles: Paused'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => navigateByOrderStatus('ALL')}
              className="text-[12px] font-semibold text-[#B81D38] hover:underline whitespace-nowrap cursor-pointer shrink-0"
            >
              All {activeOrders.length} active orders
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border-y border-[#141923]/12 divide-x divide-y lg:divide-y-0 divide-[#141923]/10 bg-white">
            {orderStatusTiles.map((tile) => (
              <div key={tile.status} className="min-w-0">
                <LiveFlipTile
                  flipped={statusWave.isFlipped(tile.status)}
                  axis="x"
                  backTone="parchment"
                  ariaLabel={`${tile.label} sales orders`}
                  onClick={() => navigateByOrderStatus(tile.status)}
                  onManualFlip={() => statusWave.toggleFlip(tile.status)}
                  onHoverChange={(paused) => statusWave.setPaused(tile.status, paused)}
                  frontClassName="p-4"
                  backClassName="p-4"
                  front={
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-medium text-[#596273] truncate">
                          {tile.label}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#596273] group-hover/tile:text-[#B81D38] transition-opacity shrink-0" />
                      </div>
                      <div className="text-[22px] font-semibold font-mono tabular-nums text-[#141923]">
                        {tile.count.toLocaleString('en-IN')}
                      </div>
                      <div className="text-[12px] text-[#596273] font-mono tabular-nums truncate pr-8">
                        {formatMoney(tile.amount, currency)} · {tile.sharePct}%
                      </div>
                    </div>
                  }
                  back={
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-[#141923] truncate">
                          {tile.label} Volume
                        </span>
                        <span className="font-mono text-[12px] font-semibold text-[#B81D38] shrink-0">
                          {tile.sharePct}%
                        </span>
                      </div>
                      <div className="text-[14px] font-semibold font-mono tabular-nums text-[#141923] truncate">
                        {tile.dispatchedQty.toLocaleString('en-IN')} /{' '}
                        {tile.orderedQty.toLocaleString('en-IN')} units
                      </div>
                      <div className="text-[12px] text-[#596273] truncate pr-8">
                        {tile.leadParty
                          ? `${tile.leadRef} · ${tile.leadParty}`
                          : `No ${tile.label.toLowerCase()} orders`}
                      </div>
                    </div>
                  }
                />
              </div>
            ))}
          </div>
        </motion.section>
      )}

      {/* Detailed Interactive KPI Strip with Drill-Down Popovers */}
      {showKpiStrip && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <DashboardKpiStrip
            role={role}
            currency={currency}
            orders={orders}
            packingSlips={packingSlips}
            waitingGroups={waitingGroups}
            partyCount={partyCount}
            autoFlipEnabled={autoFlipEnabled}
            onNavigateFilteredOrders={navigateByOrderStatus}
            onNavigateWaitingSearch={(searchText) => {
              if (onNavigateWaitingSearch) {
                onNavigateWaitingSearch(searchText);
              } else {
                onNavigate('waiting');
              }
            }}
            onNavigatePacking={() => onNavigate('packing')}
            onOpenOrder={onOpenOrder}
            onOpenPartyProfile={onOpenPartyProfile}
            onOpenItemProfile={onOpenItemProfile}
          />
        </motion.div>
      )}

      {/* Regional Order City Heatmap */}
      {showHeatmap && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          <RegionalOrderHeatmap
            orders={orders}
            parties={parties}
            currency={currency}
            manufacturingUnits={manufacturingUnits}
            onFilterCityOrders={(selection) => {
              if (onNavigateCityOrders) {
                onNavigateCityOrders(selection);
              } else {
                onNavigate('orders');
              }
            }}
            onOpenOrder={onOpenOrder}
            onOpenPartyProfile={onOpenPartyProfile}
            onOpenNewOrder={onOpenNewOrder}
          />
        </motion.div>
      )}

      {/* Fulfillment Progress Rings (De-boxed Open Grid) */}
      {showFulfillmentRings && (
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-6 pt-6 border-t border-[#141923]/10"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-[18px] font-semibold text-[#141923]">
                Fulfillment &amp; Documentation Progress
              </h3>
              <p className="text-[12px] text-[#596273] mt-0.5">
                Live completion across units dispatched, closed orders, and verified invoices
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('waiting')}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#B81D38] hover:underline shrink-0 cursor-pointer"
            >
              Open waiting list
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 border-y border-[#141923]/12 divide-y md:divide-y-0 md:divide-x divide-[#141923]/10 bg-white">
            <LiveFlipTile
              flipped={ringWave.isFlipped('unitFulfillment')}
              axis="y"
              backTone="obsidian"
              ariaLabel="Unit Fulfillment progress"
              onClick={() => onNavigate('waiting')}
              onManualFlip={() => ringWave.toggleFlip('unitFulfillment')}
              onHoverChange={(paused) =>
                ringWave.setPaused('unitFulfillment', paused)
              }
              frontClassName="p-5 flex items-center"
              backClassName="p-5 flex flex-col justify-between"
              front={
                <div className="flex items-center gap-4 min-w-0 pr-6">
                  <CircleProgress
                    percentage={overallFulfillmentPct}
                    size={76}
                    strokeWidth={6}
                    label="Unit Fulfillment"
                    sublabel={`${totalDispatchedUnits.toLocaleString('en-IN')} / ${totalOrderedUnits.toLocaleString('en-IN')} dispatched`}
                  />
                </div>
              }
              back={
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-white/75">
                      Remaining Backlog
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-white">
                      {Math.max(0, 100 - overallFulfillmentPct)}% left
                    </span>
                  </div>
                  <div className="text-[18px] font-semibold font-mono tabular-nums text-white">
                    {totalPendingUnits.toLocaleString('en-IN')} units
                  </div>
                  <div className="text-[12px] text-white/70 font-mono tabular-nums truncate pr-10">
                    {waitingGroups.length} waiting{' '}
                    {waitingGroups.length === 1 ? 'SKU' : 'SKUs'} · Open queue →
                  </div>
                </div>
              }
            />

            <LiveFlipTile
              flipped={ringWave.isFlipped('ordersClosed')}
              axis="y"
              backTone="obsidian"
              ariaLabel="Orders Closed progress"
              onClick={() => navigateByOrderStatus('Ready to Close')}
              onManualFlip={() => ringWave.toggleFlip('ordersClosed')}
              onHoverChange={(paused) =>
                ringWave.setPaused('ordersClosed', paused)
              }
              frontClassName="p-5 flex items-center"
              backClassName="p-5 flex flex-col justify-between"
              front={
                <div className="flex items-center gap-4 min-w-0 pr-6">
                  <CircleProgress
                    percentage={completedOrderPct}
                    size={76}
                    strokeWidth={6}
                    label="Orders Closed"
                    sublabel={`${closedOrdersCount} of ${activeOrders.length} complete`}
                  />
                </div>
              }
              back={
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-white/75">
                      Active Pipeline Split
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-white">
                      {closedOrdersCount} closed
                    </span>
                  </div>
                  <div className="text-[14px] font-semibold font-mono tabular-nums text-white">
                    Open {openOrdersCount} · Partial {partialOrdersCount} · Ready{' '}
                    {readyOrdersCount}
                  </div>
                  <div className="text-[12px] text-white/70 truncate pr-10">
                    {readyOrdersCount > 0
                      ? `${readyOrdersCount} ready for closure →`
                      : 'Inspect active pipeline →'}
                  </div>
                </div>
              }
            />

            <LiveFlipTile
              flipped={ringWave.isFlipped('docsVerified')}
              axis="y"
              backTone="obsidian"
              ariaLabel="Invoice and LR Verified progress"
              onClick={() => navigateByOrderStatus('ALL')}
              onManualFlip={() => ringWave.toggleFlip('docsVerified')}
              onHoverChange={(paused) =>
                ringWave.setPaused('docsVerified', paused)
              }
              frontClassName="p-5 flex items-center"
              backClassName="p-5 flex flex-col justify-between"
              front={
                <div className="flex items-center gap-4 min-w-0 pr-6">
                  <CircleProgress
                    percentage={docsVerifiedPct}
                    size={76}
                    strokeWidth={6}
                    label="Invoice & LR Verified"
                    sublabel={`${docsVerifiedCount} of ${activeOrders.length} documented`}
                  />
                </div>
              }
              back={
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-white/75">
                      Documentation Gap
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-white">
                      {docsVerifiedPct}% verified
                    </span>
                  </div>
                  <div className="text-[18px] font-semibold font-mono tabular-nums text-white">
                    {unverifiedDocsCount.toLocaleString('en-IN')}{' '}
                    {unverifiedDocsCount === 1 ? 'order' : 'orders'}
                  </div>
                  <div className="text-[12px] text-white/70 truncate pr-10">
                    {unverifiedDocsCount > 0
                      ? 'Awaiting Invoice # or LR # →'
                      : 'All orders fully documented'}
                  </div>
                </div>
              }
            />
          </div>
        </motion.section>
      )}

      {/* Loom Floor Live Status (Bottom — Staff Overview Preset) */}
      {showBottomLoomChart && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          <LoomHemicycleChart
            looms={looms}
            manufacturingUnits={manufacturingUnits}
            onNavigate={onNavigate}
          />
        </motion.div>
      )}
    </div>
  );
};
