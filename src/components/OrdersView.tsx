import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ban,
  Bookmark,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  Link2,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import {
  Agent,
  BookmarkTag,
  computeOrderDeadlineSummary,
  computeOrderMetrics,
  CurrencyCode,
  formatMoney,
  formatQualityWithSub,
  getBookmarkColorScheme,
  getOrderScrappedMetrics,
  getPartyDisplayName,
  getRolePermissions,
  getStatusTextClass,
  getTransportModeMeta,
  isStaffRole,
  OrderBookmark,
  OrderDeadlineSummary,
  OrderFilterState,
  OrderStatus,
  Party,
  SalesOrder,
  UserRole,
} from '../types';
import {
  isActiveInProgressOrder,
  resolveOrderCityInfo,
} from '../utils/eastIndiaGeo';

interface OrdersViewProps {
  role: UserRole;
  currency: CurrencyCode;
  orders: SalesOrder[];
  parties: Party[];
  agents?: Agent[];
  isAgentPortal?: boolean;
  filters: OrderFilterState;
  onChangeFilters: (next: OrderFilterState) => void;
  onOpenOrder: (orderId: string) => void;
  onEditOrder?: (order: SalesOrder) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onOpenNewOrder: () => void;
  onExportCSV: () => void;
  onExportExcel: () => void;
  onOpenBalanceReport: () => void;
  onReconcileAllocations?: () => Promise<void>;
  onShareOrderLink?: () => void;
  bookmarks?: OrderBookmark[];
  bookmarkTags?: BookmarkTag[];
  onOpenBookmarkModal?: (order: SalesOrder) => void;
  onOpenScrapOrder?: (order: SalesOrder) => void;
  onOpenRestoreOrder?: (order: SalesOrder) => void;
}

type StatusTabKey = 'ALL' | 'ACTIVE' | 'OVERDUE' | OrderStatus;
type SortField = 'default' | 'orderNo' | 'orderDate' | 'party' | 'progress' | 'amount';
type SortDir = 'asc' | 'desc';

const STATUS_TABS: Array<{ key: StatusTabKey; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'OVERDUE', label: 'Overdue' },
  { key: 'Draft', label: 'Draft' },
  { key: 'Open', label: 'Open' },
  { key: 'Partially Shipped', label: 'Partial' },
  { key: 'Ready to Close', label: 'Ready' },
  { key: 'Closed', label: 'Closed' },
  { key: 'Cancelled', label: 'Cancelled' },
];

function getDeadlineTextClass(urgency: OrderDeadlineSummary['urgency']): string {
  switch (urgency) {
    case 'overdue':
      return 'text-[#B81D38] font-semibold';
    case 'due_today':
      return 'text-[#9A5B04] font-semibold';
    case 'due_soon':
      return 'text-[#9A5B04] font-medium';
    case 'on_track':
      return 'text-[#596273]';
    case 'completed':
      return 'text-[#596273]/75';
    default:
      return 'text-[#596273]/70';
  }
}

function getProgressBarColor(pct: number, status: OrderStatus): string {
  if (status === 'Cancelled') return 'bg-[#141923]/20';
  if (pct >= 100 || status === 'Closed' || status === 'Ready to Close') return 'bg-emerald-600';
  if (pct >= 50) return 'bg-[#141923]';
  if (pct > 0) return 'bg-[#B81D38]';
  return 'bg-[#141923]/15';
}

export const OrdersView: React.FC<OrdersViewProps> = ({
  role,
  currency,
  orders,
  parties,
  agents = [],
  isAgentPortal = false,
  filters,
  onChangeFilters,
  onOpenOrder,
  onEditOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  onOpenNewOrder,
  onExportCSV,
  onExportExcel,
  onOpenBalanceReport,
  onReconcileAllocations,
  onShareOrderLink,
  bookmarks = [],
  bookmarkTags = [],
  onOpenBookmarkModal,
  onOpenScrapOrder,
  onOpenRestoreOrder,
}) => {
  const perms = getRolePermissions(role);
  const canSuperAdminEdit = perms.canEditSalesOrders && Boolean(onEditOrder);
  const canAdminScrap = perms.isAdminOrAbove && Boolean(onOpenScrapOrder || onOpenRestoreOrder);
  const showActionsCol = canSuperAdminEdit || canAdminScrap;

  const [agentFilterId, setAgentFilterId] = useState<string>('ALL');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [sortField, setSortField] = useState<SortField>('default');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const toolsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [toolsMenuOpen]);

  const bookmarkByOrderId = useMemo(() => {
    const map = new Map<string, OrderBookmark>();
    bookmarks.forEach((b) => {
      if (!map.has(b.orderId)) map.set(b.orderId, b);
    });
    return map;
  }, [bookmarks]);

  const bookmarkTagById = useMemo(() => {
    const map = new Map<string, BookmarkTag>();
    bookmarkTags.forEach((t) => map.set(t.id, t));
    return map;
  }, [bookmarkTags]);

  const partyById = useMemo(() => {
    const map = new Map<string, Party>();
    parties.forEach((p) => map.set(p.id, p));
    return map;
  }, [parties]);

  const deadlineByOrderId = useMemo(() => {
    const map = new Map<string, OrderDeadlineSummary>();
    orders.forEach((o) => {
      map.set(o.id, computeOrderDeadlineSummary(o));
    });
    return map;
  }, [orders]);

  const metricsByOrderId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeOrderMetrics>>();
    orders.forEach((o) => {
      map.set(
        o.id,
        computeOrderMetrics(
          o.lineItems,
          o.toleranceClosed,
          { type: o.discountType, value: o.discountValue },
          { transportCharges: o.transportCharges, roundOff: o.roundOff }
        )
      );
    });
    return map;
  }, [orders]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusTabKey, number> = {
      ALL: orders.length,
      ACTIVE: 0,
      OVERDUE: 0,
      Draft: 0,
      Open: 0,
      'Partially Shipped': 0,
      'Ready to Close': 0,
      Closed: 0,
      Cancelled: 0,
    };
    for (const o of orders) {
      if (isActiveInProgressOrder(o)) counts.ACTIVE += 1;
      if (deadlineByOrderId.get(o.id)?.isOverdue) counts.OVERDUE += 1;
      if (o.status in counts) counts[o.status] += 1;
    }
    return counts;
  }, [orders, deadlineByOrderId]);

  const dueSoonCount = useMemo(
    () => orders.filter((o) => deadlineByOrderId.get(o.id)?.isDueSoon).length,
    [orders, deadlineByOrderId]
  );

  const filteredOrders = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const list = orders.filter((o) => {
      const dl = deadlineByOrderId.get(o.id);
      if (filters.status === 'ACTIVE') {
        if (!isActiveInProgressOrder(o)) return false;
      } else if (filters.status === 'OVERDUE') {
        if (!dl?.isOverdue) return false;
      } else if (filters.status !== 'ALL' && o.status !== filters.status) {
        return false;
      }
      if (filters.dueSoonOnly && !dl?.isDueSoon) return false;
      if (bookmarkedOnly && !bookmarkByOrderId.has(o.id)) return false;
      if (filters.partyId !== 'ALL' && o.partyId !== filters.partyId) return false;
      if (filters.cityKey) {
        const cityInfo = resolveOrderCityInfo(o, partyById);
        if (cityInfo.cityKey !== filters.cityKey) return false;
      }
      if (
        agentFilterId !== 'ALL' &&
        o.agentId !== agentFilterId &&
        o.submittedByAgentId !== agentFilterId
      ) {
        return false;
      }
      if (q) {
        const lineText = o.lineItems
          .map((l) => `${l.itemName} ${l.subQuality || ''} ${l.sku} ${l.shade}`)
          .join(' ');
        const hay = `${o.globalOrderNumber} ${o.partyOrderNumber} ${o.agentOrderNumber || ''} ${o.partyName} ${o.partyCode} ${o.agentName || ''} ${o.submittedByAgentName || ''} ${o.poRef} ${o.invoiceNumber} ${o.lrNumber} ${lineText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortField === 'default') return list;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortField) {
        case 'orderNo':
          return a.globalOrderNumber.localeCompare(b.globalOrderNumber, undefined, { numeric: true }) * dir;
        case 'orderDate':
          return a.orderDate.localeCompare(b.orderDate) * dir;
        case 'party':
          return a.partyName.localeCompare(b.partyName) * dir;
        case 'progress': {
          const pa = metricsByOrderId.get(a.id)?.pct ?? 0;
          const pb = metricsByOrderId.get(b.id)?.pct ?? 0;
          return (pa - pb) * dir;
        }
        case 'amount':
          return ((a.totalAmount || 0) - (b.totalAmount || 0)) * dir;
        default:
          return 0;
      }
    });
  }, [
    orders,
    filters,
    agentFilterId,
    bookmarkedOnly,
    bookmarkByOrderId,
    partyById,
    deadlineByOrderId,
    metricsByOrderId,
    sortField,
    sortDir,
  ]);

  const filteredTotals = useMemo(() => {
    let totalAmount = 0;
    let pendingQty = 0;
    let bookedBales = 0;
    let dispatchedBales = 0;
    for (const o of filteredOrders) {
      const m = metricsByOrderId.get(o.id);
      if (o.status !== 'Cancelled') {
        totalAmount += o.totalAmount || 0;
        pendingQty += m?.pendingQty || 0;
      }
      bookedBales += Number(o.baleCount || 0);
      dispatchedBales += Number(o.dispatchedBales || 0);
    }
    return {
      totalAmount: Math.round(totalAmount),
      pendingQty: Math.round(pendingQty * 100) / 100,
      bookedBales: Math.round(bookedBales * 100) / 100,
      dispatchedBales: Math.round(dispatchedBales * 100) / 100,
    };
  }, [filteredOrders, metricsByOrderId]);

  const hasActiveFilters =
    filters.search.trim().length > 0 ||
    filters.status !== 'ALL' ||
    filters.partyId !== 'ALL' ||
    Boolean(filters.dueSoonOnly) ||
    Boolean(filters.cityKey) ||
    agentFilterId !== 'ALL' ||
    bookmarkedOnly;

  const handleResetFilters = () => {
    setAgentFilterId('ALL');
    setBookmarkedOnly(false);
    setSortField('default');
    onChangeFilters({
      search: '',
      status: 'ALL',
      partyId: 'ALL',
      dueSoonOnly: false,
      cityKey: undefined,
      cityLabel: undefined,
    });
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortDir === 'desc') setSortDir('asc');
      else setSortField('default');
    } else {
      setSortField(field);
      setSortDir(field === 'party' || field === 'orderNo' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-[#596273]/55" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#141923]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#141923]" />
    );
  };

  return (
    <div className="arcline-surface overflow-hidden">
      {/* Tier 1: Compact Ledger Header — Status Tabs + Live Metrics + Primary Actions */}
      <div className="px-4 pt-2 border-b border-[#141923]/10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* Clean Underline Status Rail with Sliding Indicator */}
        <div
          className="flex items-center gap-1 overflow-x-auto max-w-full -mb-px scrollbar-none"
          role="tablist"
          aria-label="Filter orders by status"
        >
          {STATUS_TABS.map(({ key, label }) => {
            const count = statusCounts[key];
            const active = filters.status === key;
            const isOverdue = key === 'OVERDUE';
            const isCancelled = key === 'Cancelled';
            if (isCancelled && count === 0 && !active) return null;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    status: key,
                    dueSoonOnly: isOverdue ? false : filters.dueSoonOnly,
                  })
                }
                className={`relative px-2.5 pb-2.5 pt-2 text-[12.5px] whitespace-nowrap shrink-0 transition-colors duration-150 active:scale-[0.985] cursor-pointer ${
                  active
                    ? 'text-[#141923] font-semibold'
                    : isOverdue && count > 0
                      ? 'text-[#B81D38] font-medium hover:text-[#96152C]'
                      : 'text-[#596273] font-medium hover:text-[#141923]'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`ml-1.5 font-mono tabular-nums text-[11px] ${
                    active
                      ? 'text-[#141923]/75'
                      : isOverdue && count > 0
                        ? 'text-[#B81D38]'
                        : 'text-[#596273]/75'
                  }`}
                >
                  {count}
                </span>
                {active && (
                  <motion.span
                    layoutId="orders-status-tab-indicator"
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-1 h-[2px] bg-[#B81D38]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Right: Compact Tabular Summary + Secondary Tools + Primary Crimson CTA */}
        <div className="flex items-center gap-2 pb-2 ml-auto shrink-0">
          <div className="hidden 2xl:flex items-center gap-3 pr-3 border-r border-[#141923]/10 text-[12px] text-[#596273]">
            <span>
              Pending{' '}
              <strong className="font-mono tabular-nums text-[#141923]">
                {filteredTotals.pendingQty.toLocaleString('en-IN')}
              </strong>
            </span>
            <span className="text-[#141923]/20" aria-hidden="true">·</span>
            <span>
              Value{' '}
              <strong className="font-mono tabular-nums text-[#141923]">
                {formatMoney(filteredTotals.totalAmount, currency)}
              </strong>
            </span>
          </div>

          {/* Secondary Tools / Export Menu */}
          <div className="relative" ref={toolsRef}>
            <button
              type="button"
              onClick={() => setToolsMenuOpen((v) => !v)}
              aria-expanded={toolsMenuOpen}
              aria-haspopup="menu"
              className="btn-secondary h-9 px-3 text-[12px]"
            >
              <MoreHorizontal className="w-3.5 h-3.5 text-[#596273]" />
              <span>Export &amp; Tools</span>
              <ChevronDown className="w-3 h-3 text-[#596273]" />
            </button>

            {toolsMenuOpen && (
              <div
                role="menu"
                className="animate-popover-in absolute right-0 mt-1.5 w-56 arcline-elevated py-1.5 z-30 text-[12.5px]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenBalanceReport();
                  }}
                  className="w-full px-3.5 py-2 text-left text-[#141923] hover:bg-[#F7F8FA] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#596273] shrink-0" />
                  <span>Balance Due Statement</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onExportExcel();
                  }}
                  className="w-full px-3.5 py-2 text-left text-[#141923] hover:bg-[#F7F8FA] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#596273] shrink-0" />
                  <span>Export Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onExportCSV();
                  }}
                  className="w-full px-3.5 py-2 text-left text-[#141923] hover:bg-[#F7F8FA] flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#596273] shrink-0" />
                  <span>Export CSV</span>
                </button>

                {(isStaffRole(role) && (onShareOrderLink || onReconcileAllocations)) && (
                  <div className="my-1.5 border-t border-[#141923]/10" />
                )}

                {isStaffRole(role) && onShareOrderLink && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onShareOrderLink();
                    }}
                    className="w-full px-3.5 py-2 text-left text-[#141923] hover:bg-[#F7F8FA] flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5 text-[#596273] shrink-0" />
                    <span>Share Party Order Link</span>
                  </button>
                )}

                {isStaffRole(role) && onReconcileAllocations && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={reconciling}
                    onClick={async () => {
                      setToolsMenuOpen(false);
                      setReconciling(true);
                      try {
                        await onReconcileAllocations();
                      } finally {
                        setReconciling(false);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-left text-[#141923] hover:bg-[#F7F8FA] flex items-center gap-2.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#B81D38] shrink-0 ${
                        reconciling ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{reconciling ? 'Reconciling FIFO…' : 'Reconcile FIFO Ledger'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenNewOrder}
            className="btn-primary h-9 px-3.5 text-[12px]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Order</span>
          </button>
        </div>
      </div>

      {/* Tier 2: Compact Single-Row Filter Strip (Uniform h-9 8pt Rhythm) */}
      <div className="px-4 py-2.5 bg-[#F7F8FA] border-b border-[#141923]/10 flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] sm:max-w-[290px]">
          <Search className="w-3.5 h-3.5 text-[#596273] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) =>
              onChangeFilters({ ...filters, search: e.target.value })
            }
            placeholder="Search SO#, party, quality, PO, LR..."
            className="arcline-input w-full h-9 pl-8.5 pr-8 text-[12.5px] placeholder:text-[#596273]/70"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, search: '' })}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#596273] hover:text-[#141923] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Party Dropdown */}
        {(isStaffRole(role) || isAgentPortal) && (
          <select
            value={filters.partyId}
            onChange={(e) =>
              onChangeFilters({ ...filters, partyId: e.target.value })
            }
            aria-label="Filter by party"
            className="arcline-input h-9 px-3 text-[12.5px] max-w-[220px]"
          >
            <option value="ALL">
              {isAgentPortal ? 'All Assigned Parties' : 'All Parties'}
            </option>
            {parties.map((p) => (
              <option key={p.id} value={p.id}>
                {getPartyDisplayName(p)} ({p.code})
              </option>
            ))}
          </select>
        )}

        {/* Agent Dropdown */}
        {isStaffRole(role) && agents.length > 0 && (
          <select
            value={agentFilterId}
            onChange={(e) => setAgentFilterId(e.target.value)}
            aria-label="Filter by sales agent"
            className="arcline-input h-9 px-3 text-[12.5px] max-w-[190px]"
          >
            <option value="ALL">All Agents</option>
            {agents.map((ag) => (
              <option key={ag.id} value={ag.id}>
                {ag.name} ({ag.code})
              </option>
            ))}
          </select>
        )}

        {/* Quick Toggle Filters */}
        <button
          type="button"
          onClick={() =>
            onChangeFilters({
              ...filters,
              status: filters.dueSoonOnly ? filters.status : 'ALL',
              dueSoonOnly: !filters.dueSoonOnly,
            })
          }
          title="Orders due today or within 3 days"
          className={`h-9 px-3 text-[12px] rounded-[6px] border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 active:scale-[0.98] ${
            filters.dueSoonOnly
              ? 'bg-[#141923] border-[#141923] text-white font-semibold'
              : 'bg-white border-[#141923]/14 text-[#141923] hover:border-[#141923]/30 hover:bg-[#F7F8FA]'
          }`}
        >
          <Clock
            className={`w-3.5 h-3.5 ${
              filters.dueSoonOnly ? 'text-white' : 'text-[#9A5B04]'
            }`}
          />
          <span>Due Soon</span>
          <span
            className={`font-mono tabular-nums text-[11px] ${
              filters.dueSoonOnly ? 'text-white/80' : 'text-[#596273]'
            }`}
          >
            {dueSoonCount}
          </span>
        </button>

        {onOpenBookmarkModal && (
          <button
            type="button"
            onClick={() => setBookmarkedOnly((prev) => !prev)}
            title="Show bookmarked orders only"
            className={`h-9 px-3 text-[12px] rounded-[6px] border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 active:scale-[0.98] ${
              bookmarkedOnly
                ? 'bg-[#141923] border-[#141923] text-white font-semibold'
                : 'bg-white border-[#141923]/14 text-[#141923] hover:border-[#141923]/30 hover:bg-[#F7F8FA]'
            }`}
          >
            <Bookmark
              className={`w-3.5 h-3.5 ${
                bookmarkedOnly ? 'text-white' : 'text-[#596273]'
              }`}
              fill={bookmarkedOnly ? 'currentColor' : 'none'}
            />
            <span>Bookmarked</span>
            {bookmarkByOrderId.size > 0 && (
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  bookmarkedOnly ? 'text-white/80' : 'text-[#596273]'
                }`}
              >
                {bookmarkByOrderId.size}
              </span>
            )}
          </button>
        )}

        {/* Active City Filter Indicator (inline, compact) */}
        {filters.cityKey && (
          <div className="h-9 px-3 rounded-[6px] bg-white border border-[#B81D38]/30 text-[12px] text-[#141923] inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#B81D38] shrink-0" />
            <span className="font-medium truncate max-w-[140px]">
              {filters.cityLabel || filters.cityKey}
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  cityKey: undefined,
                  cityLabel: undefined,
                })
              }
              aria-label="Clear city filter"
              className="text-[#596273] hover:text-[#141923] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="h-9 px-2.5 text-[12px] font-semibold text-[#B81D38] hover:text-[#96152C] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ml-auto active:scale-[0.98]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset filters</span>
          </button>
        )}
      </div>

      {/* Main Data Region */}
      {filteredOrders.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-2.5">
          <p className="font-display text-[17px] font-semibold text-[#141923]">
            No sales orders match these filters
          </p>
          <p className="text-[13px] text-[#596273] max-w-sm mx-auto">
            Clear your active filters or record a new sales order.
          </p>
          <div className="pt-3 flex items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn-secondary h-9 px-3.5 text-[12.5px]"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="btn-primary h-9 px-4 text-[12.5px]"
            >
              <Plus className="w-3.5 h-3.5" />
              New Order
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Compact Mobile List (< md) */}
          <div className="md:hidden divide-y divide-[#141923]/10">
            {filteredOrders.map((order) => {
              const metrics =
                metricsByOrderId.get(order.id) ||
                computeOrderMetrics(order.lineItems, order.toleranceClosed);
              const scrapMetrics = getOrderScrappedMetrics(order);
              const pct = metrics.pct;
              const balDue = metrics.pendingQty;
              const firstLine = order.lineItems[0];
              const dl = deadlineByOrderId.get(order.id);
              const bm = bookmarkByOrderId.get(order.id);
              const bTag = bm ? bookmarkTagById.get(bm.tagId) : null;
              const bScheme = bTag ? getBookmarkColorScheme(bTag.colorKey) : null;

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
                  className={`px-4 py-3 active:bg-[#F7F8FA] cursor-pointer space-y-1.5 transition-colors ${
                    dl?.isOverdue
                      ? 'bg-[#B81D38]/[0.03]'
                      : bScheme
                        ? bScheme.rowTintClass
                        : 'bg-white'
                  }`}
                >
                  {/* Line 1: Order #, Party & Net Amount */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-x-1.5 text-[11px] font-mono tabular-nums">
                        <span className="font-bold text-[#141923]">
                          {order.globalOrderNumber}
                        </span>
                        <span className="text-[#141923]/25">/</span>
                        <span className="font-medium text-[#B81D38]">
                          {order.partyOrderNumber}
                        </span>
                        {order.agentOrderNumber && (
                          <>
                            <span className="text-[#141923]/25">·</span>
                            <span className="text-[#596273] font-medium">
                              {order.agentOrderNumber}
                            </span>
                          </>
                        )}
                        {bTag && bScheme && (
                          <>
                            <span className="text-[#141923]/25">·</span>
                            <span className={`font-sans font-semibold ${bScheme.textClass}`}>
                              {bTag.name}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[13.5px] font-semibold text-[#141923] truncate mt-0.5">
                        {order.partyName}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-[12.5px] font-bold text-[#141923]">
                        {formatMoney(order.totalAmount, currency)}
                      </div>
                      <div className={`text-[11px] font-semibold ${getStatusTextClass(order.status)}`}>
                        {order.status}
                      </div>
                    </div>
                  </div>

                  {/* Line 2: Primary Quality + Slim Progress Bar */}
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <div className="truncate text-[#596273]">
                      {firstLine
                        ? formatQualityWithSub(firstLine.itemName, firstLine.subQuality)
                        : 'Line Item'}
                      {order.lineItems.length > 1 && (
                        <span className="text-[#596273]/75 ml-1">
                          +{order.lineItems.length - 1}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="w-14 h-1.5 rounded-full bg-[#141923]/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${getProgressBarColor(pct, order.status)}`}
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#141923] w-7 text-right">
                        {pct}%
                      </span>
                    </div>
                  </div>

                  {/* Line 3: Compact Meta + Touch-Friendly Quick Actions */}
                  <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[#596273] font-mono tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                      <span>{order.orderDate}</span>
                      {dl && dl.urgency !== 'none' && dl.urgency !== 'completed' && (
                        <span className={`inline-flex items-center gap-0.5 ${getDeadlineTextClass(dl.urgency)}`}>
                          {dl.isOverdue && <AlertTriangle className="w-3 h-3 shrink-0" />}
                          {dl.label}
                        </span>
                      )}
                      <span>
                        {order.totalDispatchedQty}/{order.totalOrderedQty}
                      </span>
                      {scrapMetrics.isPartiallyScrapped && (
                        <span className="font-semibold text-[#B81D38]">
                          −{scrapMetrics.totalScrappedQty.toLocaleString('en-IN')} scrap
                        </span>
                      )}
                      {order.status !== 'Cancelled' && (
                        <span className={balDue > 0 ? 'text-[#9A5B04] font-medium' : 'text-emerald-700 font-medium'}>
                          {balDue > 0 ? `Bal ${balDue.toLocaleString('en-IN')}` : '0 Due'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenBookmarkModal && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenBookmarkModal(order);
                          }}
                          aria-label={`Bookmark ${order.globalOrderNumber}`}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-[6px] border border-[#141923]/14 bg-white text-[#596273] active:scale-[0.96]"
                        >
                          <Bookmark
                            className="w-3.5 h-3.5"
                            style={bScheme ? { color: bScheme.hex } : undefined}
                            fill={bScheme ? bScheme.hex : 'none'}
                          />
                        </button>
                      )}
                      {canSuperAdminEdit && onEditOrder && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditOrder(order);
                          }}
                          aria-label={`Edit ${order.globalOrderNumber}`}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-[6px] border border-[#141923]/14 bg-white text-[#141923] active:scale-[0.96]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {perms.isAdminOrAbove &&
                        onOpenScrapOrder &&
                        order.status !== 'Closed' &&
                        order.status !== 'Cancelled' &&
                        balDue > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenScrapOrder(order);
                            }}
                            aria-label={`Scrap ${order.globalOrderNumber}`}
                            className="w-9 h-9 inline-flex items-center justify-center rounded-[6px] border border-[#B81D38]/25 bg-[#FBF1F3] text-[#B81D38] active:scale-[0.96]"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      {perms.isAdminOrAbove &&
                        onOpenRestoreOrder &&
                        scrapMetrics.hasAnyScrap && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenRestoreOrder(order);
                            }}
                            aria-label={`Restore ${order.globalOrderNumber}`}
                            className="w-8 h-8 inline-flex items-center justify-center rounded border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sleek High-Density Desktop Ledger (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead>
                <tr className="bg-[#F7F8FA] border-b border-[#141923]/10 text-[11.5px] font-medium text-[#596273]">
                  <th className="py-2.5 pl-4 pr-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('orderNo')}
                      className="inline-flex items-center gap-1 hover:text-[#141923] cursor-pointer"
                    >
                      <span>Order #</span>
                      {renderSortIcon('orderNo')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('orderDate')}
                      className="inline-flex items-center gap-1 hover:text-[#141923] cursor-pointer"
                    >
                      <span>Date / Due</span>
                      {renderSortIcon('orderDate')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('party')}
                      className="inline-flex items-center gap-1 hover:text-[#141923] cursor-pointer"
                    >
                      <span>Party</span>
                      {renderSortIcon('party')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Quality &amp; Qty</th>
                  <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Bales</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('progress')}
                      className="inline-flex items-center gap-1 hover:text-[#141923] cursor-pointer"
                    >
                      <span>Fulfillment</span>
                      {renderSortIcon('progress')}
                    </button>
                  </th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Status</th>
                  <th className="py-2.5 pl-2.5 pr-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('amount')}
                      className="inline-flex items-center gap-1 hover:text-[#141923] cursor-pointer ml-auto"
                    >
                      <span>Amount</span>
                      {renderSortIcon('amount')}
                    </button>
                  </th>
                  {showActionsCol && (
                    <th className="py-2.5 pl-1 pr-4 text-right whitespace-nowrap w-[88px]">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#141923]/[0.07]">
                {filteredOrders.map((order) => {
                  const metrics =
                    metricsByOrderId.get(order.id) ||
                    computeOrderMetrics(order.lineItems, order.toleranceClosed);
                  const scrapMetrics = getOrderScrappedMetrics(order);
                  const pct = metrics.pct;
                  const balDue = metrics.pendingQty;
                  const firstLine = order.lineItems[0];
                  const hasToleranceSettled =
                    order.toleranceClosed ||
                    order.lineItems.some((l) => Boolean(l.toleranceSettled));
                  const bookedBales = Number(order.baleCount || 0);
                  const dispatchedBales = Number(order.dispatchedBales || 0);
                  const modeMeta = getTransportModeMeta(order.transportMode);
                  const dl = deadlineByOrderId.get(order.id);
                  const bm = bookmarkByOrderId.get(order.id);
                  const bTag = bm ? bookmarkTagById.get(bm.tagId) : null;
                  const bScheme = bTag ? getBookmarkColorScheme(bTag.colorKey) : null;

                  return (
                    <tr
                      key={order.id}
                      onClick={() => onOpenOrder(order.id)}
                      className={`group cursor-pointer transition-colors duration-150 ${
                        dl?.isOverdue
                          ? 'bg-[#B81D38]/[0.03] hover:bg-[#B81D38]/[0.06]'
                          : bScheme
                            ? bScheme.rowTintClass
                            : 'bg-white hover:bg-[#F7F8FA]'
                      }`}
                    >
                      {/* Col 1: Consolidated Order Numbers + Bookmark Affordance */}
                      <td className="py-2.5 pl-4 pr-2 whitespace-nowrap align-middle">
                        <div className="flex items-center gap-2">
                          {onOpenBookmarkModal && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenBookmarkModal(order);
                              }}
                              title={
                                bTag
                                  ? `Bookmarked: ${bTag.name}${bm?.note ? ` — ${bm.note}` : ''}`
                                  : 'Bookmark order'
                              }
                              aria-label={
                                bTag
                                  ? `Edit bookmark ${bTag.name} on ${order.globalOrderNumber}`
                                  : `Bookmark ${order.globalOrderNumber}`
                              }
                              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded transition-colors cursor-pointer ${
                                bScheme
                                  ? `${bScheme.iconClass} hover:bg-white/80`
                                  : 'text-[#141923]/25 opacity-75 group-hover:opacity-100 hover:text-[#141923]'
                              }`}
                            >
                              <Bookmark
                                className="w-3.5 h-3.5"
                                fill={bScheme ? bScheme.hex : 'none'}
                              />
                            </button>
                          )}
                          <div className="leading-tight">
                            <div className="flex items-center gap-1.5 font-mono tabular-nums">
                              <span className="font-semibold text-[#141923]">
                                {order.globalOrderNumber}
                              </span>
                              <span className="text-[11px] font-medium text-[#B81D38]">
                                {order.partyOrderNumber}
                              </span>
                            </div>
                            {(order.agentOrderNumber || (bTag && bScheme)) && (
                              <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px]">
                                {order.agentOrderNumber && (
                                  <span className="font-mono tabular-nums font-medium text-[#596273]">
                                    {order.agentOrderNumber}
                                  </span>
                                )}
                                {order.agentOrderNumber && bTag && (
                                  <span className="text-[#141923]/25">·</span>
                                )}
                                {bTag && bScheme && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenBookmarkModal?.(order);
                                    }}
                                    className={`font-semibold truncate max-w-[120px] hover:underline cursor-pointer ${bScheme.textClass}`}
                                  >
                                    {bTag.name}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Col 2: Order Date + Deadline */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap align-middle leading-tight">
                        <div className="font-mono tabular-nums text-[12px] text-[#141923]">
                          {order.orderDate}
                        </div>
                        {dl && dl.effectiveDeadlineDate ? (
                          <div className="mt-0.5 flex items-center gap-1 font-mono tabular-nums text-[10.5px]">
                            <span className="text-[#596273]">
                              {dl.effectiveDeadlineDate}
                            </span>
                            {dl.urgency !== 'completed' && (
                              <span
                                className={`inline-flex items-center gap-0.5 ${getDeadlineTextClass(
                                  dl.urgency
                                )}`}
                              >
                                <span className="text-[#141923]/25">·</span>
                                {dl.isOverdue && (
                                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                )}
                                {dl.label}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[10.5px] text-[#596273]/70">
                            No due date
                          </div>
                        )}
                      </td>

                      {/* Col 3: Party + PO / Agent */}
                      <td className="py-2.5 px-2.5 align-middle leading-tight max-w-[205px]">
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
                            className="block font-semibold text-[#141923] hover:text-[#B81D38] hover:underline underline-offset-2 truncate max-w-full text-left cursor-pointer"
                          >
                            {order.partyName}
                          </button>
                        ) : (
                          <div className="font-semibold text-[#141923] truncate">
                            {order.partyName}
                          </div>
                        )}
                        {(order.poRef || order.submittedByAgentName || order.agentName) && (
                          <div className="mt-0.5 text-[11px] text-[#596273] truncate flex items-center gap-1.5">
                            {order.poRef && (
                              <span className="font-mono">PO {order.poRef}</span>
                            )}
                            {order.poRef && (order.submittedByAgentName || order.agentName) && (
                              <span className="text-[#141923]/25">·</span>
                            )}
                            {(order.submittedByAgentName || order.agentName) && (
                              <span className="text-[#B81D38] truncate">
                                {order.submittedByAgentName || order.agentName}
                                {order.status === 'Draft' && order.submittedByAgentName
                                  ? ' (Indent)'
                                  : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Col 4: Primary Quality + Qty / Balance / Scrap */}
                      <td className="py-2.5 px-2.5 align-middle leading-tight max-w-[235px]">
                        <div className="flex items-center gap-1 text-[#141923] min-w-0">
                          {firstLine && onOpenItemProfile ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenItemProfile({
                                  itemId: firstLine.itemId,
                                  itemName: firstLine.itemName,
                                  sku: firstLine.sku,
                                });
                              }}
                              title={`Open ${firstLine.itemName} profile`}
                              className="font-medium hover:text-[#B81D38] hover:underline underline-offset-2 truncate text-left cursor-pointer"
                            >
                              {formatQualityWithSub(firstLine.itemName, firstLine.subQuality)}
                            </button>
                          ) : (
                            <span className="font-medium truncate">
                              {firstLine
                                ? formatQualityWithSub(firstLine.itemName, firstLine.subQuality)
                                : 'Line Item'}
                            </span>
                          )}
                          {order.lineItems.length > 1 && (
                            <span className="text-[11px] font-mono text-[#596273] shrink-0">
                              +{order.lineItems.length - 1}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#596273] font-mono tabular-nums flex items-center gap-1.5 whitespace-nowrap">
                          <span>
                            {order.totalDispatchedQty}/{order.totalOrderedQty}
                          </span>
                          {scrapMetrics.isPartiallyScrapped && (
                            <span
                              className="font-semibold text-[#B81D38]"
                              title={`Scrapped qty: ${scrapMetrics.totalScrappedQty}`}
                            >
                              · −{scrapMetrics.totalScrappedQty.toLocaleString('en-IN')} scrap
                            </span>
                          )}
                          {order.status !== 'Cancelled' && (
                            balDue > 0 ? (
                              <span className="font-medium text-[#9A5B04]">
                                · Bal {balDue.toLocaleString('en-IN')}
                              </span>
                            ) : hasToleranceSettled && metrics.rawPct < 100 ? (
                              <span className="font-sans font-medium text-teal-700">
                                · Settled (±5%)
                              </span>
                            ) : (
                              <span className="font-medium text-emerald-700">
                                · 0 Due
                              </span>
                            )
                          )}
                        </div>
                      </td>

                      {/* Col 5: Bales & Transport Mode */}
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap align-middle leading-tight">
                        {bookedBales > 0 || dispatchedBales > 0 ? (
                          <div>
                            {dispatchedBales > 0 ? (
                              <span className="text-[12px]">
                                <strong className="text-[#141923]">
                                  {dispatchedBales.toLocaleString('en-IN')}
                                </strong>
                                <span className="text-[#596273]/75">
                                  /{bookedBales > 0 ? bookedBales.toLocaleString('en-IN') : '—'}
                                </span>
                              </span>
                            ) : (
                              <span className="text-[12px] font-semibold text-[#B81D38]">
                                {bookedBales.toLocaleString('en-IN')}
                              </span>
                            )}
                            {modeMeta && (
                              <div className="font-sans text-[10.5px] text-[#596273] mt-0.5">
                                {modeMeta.shortLabel}
                              </div>
                            )}
                          </div>
                        ) : modeMeta ? (
                          <span className="font-sans text-[11px] text-[#596273]">
                            {modeMeta.shortLabel}
                          </span>
                        ) : (
                          <span className="text-[#141923]/25">—</span>
                        )}
                      </td>

                      {/* Col 6: Sleek Horizontal Fulfillment Bar */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap align-middle">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-[#141923]/10 overflow-hidden shrink-0">
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${getProgressBarColor(
                                pct,
                                order.status
                              )}`}
                              style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-[11.5px] font-semibold text-[#141923] w-8 text-right">
                            {pct}%
                          </span>
                        </div>
                      </td>

                      {/* Col 7: Clean Unboxed Semantic Status */}
                      <td className="py-2.5 px-2.5 whitespace-nowrap align-middle leading-tight">
                        <div className={`text-[12px] font-semibold ${getStatusTextClass(order.status)}`}>
                          {order.status}
                        </div>
                        {scrapMetrics.isPartiallyScrapped && (
                          <div className="text-[10.5px] font-medium text-[#9A5B04] mt-0.5">
                            Partial scrap
                          </div>
                        )}
                      </td>

                      {/* Col 8: Net Amount */}
                      <td className="py-2.5 pl-2.5 pr-4 text-right font-mono tabular-nums font-semibold text-[#141923] whitespace-nowrap align-middle">
                        {formatMoney(order.totalAmount, currency)}
                      </td>

                      {/* Col 9: Compact Hover-Ready Admin Actions */}
                      {showActionsCol && (
                        <td className="py-2.5 pl-1 pr-4 text-right whitespace-nowrap align-middle">
                          <div className="inline-flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            {canSuperAdminEdit && onEditOrder && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditOrder(order);
                                }}
                                title="Edit Sales Order (Super Admin)"
                                aria-label={`Edit sales order ${order.globalOrderNumber}`}
                                className="h-7 w-7 inline-flex items-center justify-center rounded-[6px] border border-[#141923]/14 bg-white text-[#141923] hover:border-[#141923] hover:bg-[#F7F8FA] cursor-pointer transition-colors active:scale-[0.96]"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                            {perms.isAdminOrAbove &&
                              onOpenScrapOrder &&
                              order.status !== 'Closed' &&
                              order.status !== 'Cancelled' &&
                              balDue > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenScrapOrder(order);
                                  }}
                                  title="Scrap / Cancel Order or Line Qty"
                                  aria-label={`Scrap or cancel ${order.globalOrderNumber}`}
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-[6px] border border-[#B81D38]/25 bg-[#FBF1F3] text-[#B81D38] hover:bg-[#B81D38] hover:text-white cursor-pointer transition-colors active:scale-[0.96]"
                                >
                                  <Ban className="w-3 h-3" />
                                </button>
                              )}
                            {perms.isAdminOrAbove &&
                              onOpenRestoreOrder &&
                              scrapMetrics.hasAnyScrap && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenRestoreOrder(order);
                                  }}
                                  title="Restore Scrapped / Cancelled Order"
                                  aria-label={`Restore ${order.globalOrderNumber}`}
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-[6px] border border-emerald-600/25 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white cursor-pointer transition-colors active:scale-[0.96]"
                                >
                                  <Undo2 className="w-3 h-3" />
                                </button>
                              )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Sleek Ledger Footer Summary */}
          <div className="px-4 py-2.5 bg-[#F7F8FA] border-t border-[#141923]/10 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#596273]">
            <div className="font-mono tabular-nums">
              Showing <strong className="text-[#141923]">{filteredOrders.length}</strong> of{' '}
              {orders.length} order{orders.length === 1 ? '' : 's'}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
              <span>
                Pending Qty:{' '}
                <strong className="text-[#141923]">
                  {filteredTotals.pendingQty.toLocaleString('en-IN')}
                </strong>
              </span>
              {filteredTotals.bookedBales > 0 && (
                <span>
                  Bales:{' '}
                  <strong className="text-[#141923]">
                    {filteredTotals.dispatchedBales.toLocaleString('en-IN')}/
                    {filteredTotals.bookedBales.toLocaleString('en-IN')}
                  </strong>
                </span>
              )}
              <span>
                Active Value:{' '}
                <strong className="text-[#141923]">
                  {formatMoney(filteredTotals.totalAmount, currency)}
                </strong>
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
