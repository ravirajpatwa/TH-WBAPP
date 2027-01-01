import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Printer,
  Search,
  Share2,
  X,
} from 'lucide-react';
import {
  AutoAllocationStrategy,
  BaleMovement,
  CatalogItem,
  CurrencyCode,
  DISPATCH_STRATEGIES,
  DispatchReferenceInput,
  formatMoney,
  getDispatchStrategyMeta,
  getRolePermissions,
  PackingSlip,
  SalesOrder,
  sortWaitingQueueEntries,
  UserRole,
  WaitingItemGroup,
} from '../types';
import { CircleProgress } from './CircleProgress';
import { BaleChalanCombobox } from './BaleChalanCombobox';
import { ItemBadge } from './ItemBadge';

export type WaitingListExportAction =
  | 'pdf'
  | 'excel'
  | 'csv'
  | 'preview'
  | 'print'
  | 'share'
  | 'copy';

const UNCATEGORIZED_VALUE = '__UNCATEGORIZED__';

interface WaitingListViewProps {
  role: UserRole;
  currency?: CurrencyCode;
  waitingGroups: WaitingItemGroup[];
  items?: CatalogItem[];
  orders: SalesOrder[];
  baleMovements?: BaleMovement[];
  packingSlips?: PackingSlip[];
  searchText: string;
  onSearchChange: (val: string) => void;
  onQuickDispatch: (
    orderId: string,
    lineIndex: number,
    newDispatchedQty: number,
    baleRef?: DispatchReferenceInput
  ) => Promise<void>;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onExportAction?: (
    action: WaitingListExportAction,
    filteredGroups: WaitingItemGroup[],
    selectedCategory: string,
    searchText: string,
    strategy?: AutoAllocationStrategy
  ) => void;
}

export const WaitingListView: React.FC<WaitingListViewProps> = ({
  role,
  currency = 'INR',
  waitingGroups,
  items = [],
  baleMovements = [],
  packingSlips = [],
  searchText,
  onSearchChange,
  onQuickDispatch,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  onExportAction,
}) => {
  const canDispatch = getRolePermissions(role).canDispatchWaitingList;
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [dispatchStrategy, setDispatchStrategy] =
    useState<AutoAllocationStrategy>('auto_fifo');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [dispatchQtyInputs, setDispatchQtyInputs] = useState<Record<string, string>>({});
  const [dispatchRefInputs, setDispatchRefInputs] = useState<
    Record<string, DispatchReferenceInput>
  >({});
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const activeStrategyMeta = useMemo(
    () => getDispatchStrategyMeta(dispatchStrategy),
    [dispatchStrategy]
  );
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    if (!exportMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setExportMenuOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [exportMenuOpen]);

  const catalogItemLookup = useMemo(() => {
    const byId = new Map<string, CatalogItem>();
    const bySku = new Map<string, CatalogItem>();
    const byName = new Map<string, CatalogItem>();
    for (const it of items) {
      byId.set(it.id, it);
      if (it.sku) bySku.set(it.sku.trim().toLowerCase(), it);
      if (it.itemCode) bySku.set(it.itemCode.trim().toLowerCase(), it);
      if (it.name) byName.set(it.name.trim().toLowerCase(), it);
      if (it.displayName) byName.set(it.displayName.trim().toLowerCase(), it);
    }
    return { byId, bySku, byName };
  }, [items]);

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, { itemCount: number; pendingQty: number }>();

    // Seed with catalog item categories so every defined category is available to filter
    for (const it of items) {
      const cat = (it.group || it.category || '').trim();
      if (cat && !counts.has(cat)) {
        counts.set(cat, { itemCount: 0, pendingQty: 0 });
      }
    }

    let uncategorizedCount = 0;
    let uncategorizedPending = 0;

    for (const wg of waitingGroups) {
      const cat = (wg.category || '').trim();
      if (!cat) {
        uncategorizedCount += 1;
        uncategorizedPending += wg.totalPendingQty;
      } else {
        const cur = counts.get(cat) || { itemCount: 0, pendingQty: 0 };
        cur.itemCount += 1;
        cur.pendingQty += wg.totalPendingQty;
        counts.set(cat, cur);
      }
    }

    const sorted = Array.from(counts.entries())
      .map(([value, stats]) => ({
        value,
        label: value,
        itemCount: stats.itemCount,
        pendingQty: stats.pendingQty,
      }))
      .sort((a, b) => {
        if (b.itemCount !== a.itemCount) return b.itemCount - a.itemCount;
        return a.label.localeCompare(b.label);
      });

    if (uncategorizedCount > 0) {
      sorted.push({
        value: UNCATEGORIZED_VALUE,
        label: 'Uncategorized',
        itemCount: uncategorizedCount,
        pendingQty: uncategorizedPending,
      });
    }

    return sorted;
  }, [waitingGroups, items]);

  const activeCategoryLabel = useMemo(() => {
    if (selectedCategory === 'ALL') return 'All Categories';
    if (selectedCategory === UNCATEGORIZED_VALUE) return 'Uncategorized';
    return selectedCategory;
  }, [selectedCategory]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return waitingGroups
      .filter((g) => {
        const cat = (g.category || '').trim();
        if (selectedCategory === UNCATEGORIZED_VALUE) {
          if (cat !== '') return false;
        } else if (selectedCategory !== 'ALL') {
          if (cat.toLowerCase() !== selectedCategory.toLowerCase()) return false;
        }

        if (!q) return true;
        return (
          g.itemName.toLowerCase().includes(q) ||
          g.sku.toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q) ||
          g.entries.some(
            (e) =>
              e.partyName.toLowerCase().includes(q) ||
              e.globalOrderNumber.toLowerCase().includes(q) ||
              e.partyOrderNumber.toLowerCase().includes(q) ||
              e.shade.toLowerCase().includes(q)
          )
        );
      })
      .map((g) => ({
        ...g,
        entries: sortWaitingQueueEntries(g.entries, dispatchStrategy),
      }));
  }, [waitingGroups, selectedCategory, searchText, dispatchStrategy]);

  const totalPendingAll = useMemo(
    () => filtered.reduce((sum, g) => sum + g.totalPendingQty, 0),
    [filtered]
  );

  const allExpanded =
    filtered.length > 0 && filtered.every((g) => Boolean(expandedKeys[g.key]));

  function toggleExpand(key: string) {
    setExpandedKeys((prev) => ({
      ...prev,
      [key]: !(prev[key] ?? false),
    }));
  }

  function handleToggleExpandAll() {
    const nextVal = !allExpanded;
    setExpandedKeys((prev) => {
      const next = { ...prev };
      for (const g of filtered) {
        next[g.key] = nextVal;
      }
      return next;
    });
  }

  async function handleDispatchAction(
    orderId: string,
    lineIndex: number,
    targetQty: number
  ) {
    const opKey = `${orderId}-${lineIndex}`;
    const currentRef = dispatchRefInputs[opKey];
    const cleanRef =
      currentRef && currentRef.value.trim()
        ? { ...currentRef, value: currentRef.value.trim() }
        : undefined;
    setBusyKey(opKey);
    try {
      await onQuickDispatch(orderId, lineIndex, targetQty, cleanRef);
      setDispatchQtyInputs((prev) => {
        if (!(opKey in prev)) return prev;
        const next = { ...prev };
        delete next[opKey];
        return next;
      });
      setDispatchRefInputs((prev) => {
        if (!(opKey in prev)) return prev;
        const next = { ...prev };
        delete next[opKey];
        return next;
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleManualDispatch(
    orderId: string,
    lineIndex: number,
    dispatchedQty: number,
    orderedQty: number,
    pendingQty: number
  ) {
    const opKey = `${orderId}-${lineIndex}`;
    const raw = (dispatchQtyInputs[opKey] ?? '').trim();
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const addQty = Math.min(pendingQty, parsed);
    const nextDispatched = Math.min(orderedQty, dispatchedQty + addQty);
    await handleDispatchAction(orderId, lineIndex, nextDispatched);
  }

  const hasActiveFilters = selectedCategory !== 'ALL' || searchText.trim() !== '';

  return (
    <div className="space-y-2.5">
      {/* Compact Single-Row Filter & Controls Toolbar */}
      <div className="arcline-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[180px] sm:max-w-[260px]">
            <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search item, SKU, shade, or party..."
              className="arcline-input w-full h-8 pl-8 pr-2.5 py-1 text-xs"
            />
          </div>

          {/* Category Dropdown */}
          <div className="relative inline-flex items-center w-full sm:w-auto">
            <Filter className="w-3.5 h-3.5 text-[#C8102E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter waiting list by item category"
              className="arcline-input w-full sm:w-auto h-8 pl-8 pr-3 py-1 text-xs font-medium text-[#14204A] sm:max-w-[190px]"
            >
              <option value="ALL">All Categories ({waitingGroups.length})</option>
              {categoryOptions.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label} ({cat.itemCount})
                </option>
              ))}
            </select>
          </div>

          {/* Queue Priority Dropdown */}
          <div className="relative inline-flex items-center w-full sm:w-auto">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#C8102E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={dispatchStrategy}
              onChange={(e) =>
                setDispatchStrategy(e.target.value as AutoAllocationStrategy)
              }
              aria-label="Select waiting list dispatch priority method"
              title="Switch queue dispatch order (FIFO, Earliest Due Date, Priority, or Highest Rate)"
              className="arcline-input w-full sm:w-auto h-8 pl-8 pr-3 py-1 text-xs font-medium text-[#14204A] sm:max-w-[205px]"
            >
              {DISPATCH_STRATEGIES.map((s) => (
                <option key={s.value} value={s.value}>
                  Queue: {s.label}
                </option>
              ))}
            </select>
          </div>

          {/* Inline Live Summary (Desktop) */}
          <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-[#44537A] whitespace-nowrap ml-auto">
            <span className="font-mono tabular-nums font-semibold text-[#14204A]">
              {filtered.length}
            </span>
            <span>{filtered.length === 1 ? 'item' : 'items'}</span>
            <span aria-hidden="true" className="text-[#C6C0B4]">·</span>
            <span className="font-mono tabular-nums font-semibold text-amber-700">
              {totalPendingAll.toLocaleString()} pending
            </span>
            {hasActiveFilters && (
              <>
                <span aria-hidden="true" className="text-[#C6C0B4]">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('ALL');
                    onSearchChange('');
                  }}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#5C6B8A] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Reset
                </button>
              </>
            )}
          </div>

          {/* Right Action Cluster: Expand/Collapse All + Export */}
          <div className="flex items-center gap-1.5 ml-auto xl:ml-0 shrink-0">
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="btn-secondary h-8 px-2.5 py-1 text-xs whitespace-nowrap shrink-0"
              >
                {allExpanded ? (
                  <>
                    <ChevronsDownUp className="w-3.5 h-3.5 text-[#5C6B8A]" />
                    <span>Collapse all</span>
                  </>
                ) : (
                  <>
                    <ChevronsUpDown className="w-3.5 h-3.5 text-[#5C6B8A]" />
                    <span>Expand all</span>
                  </>
                )}
              </button>
            )}

            {onExportAction && (
              <div ref={exportMenuRef} className="relative inline-flex shrink-0">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={exportMenuOpen}
                  title="Export as PDF, Excel, CSV, Print, or Share"
                  className="btn-secondary h-8 px-2.5 py-1 text-xs whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#C8102E]" />
                  <span>Export / PDF</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#5C6B8A] transition-transform duration-150 ${
                      exportMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {exportMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1.5 z-50 w-60 max-w-[calc(100vw-2rem)] bg-white border border-[#1B2A5E]/15 rounded-[4px] shadow-lg py-1 text-left"
                  >
                    <div className="px-3 py-1.5 border-b border-[#D8E0EE] text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                      Export · Print · Share
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportAction(
                          'pdf',
                          filtered,
                          activeCategoryLabel,
                          searchText,
                          dispatchStrategy
                        );
                      }}
                      className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium">Download PDF (.pdf)</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Summary + {activeStrategyMeta.shortLabel} party queue sheet
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportAction(
                          'excel',
                          filtered,
                          activeCategoryLabel,
                          searchText,
                          dispatchStrategy
                        );
                      }}
                      className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium">Export Excel (.xlsx)</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Multi-sheet Item Summary + {activeStrategyMeta.shortLabel}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportAction(
                          'csv',
                          filtered,
                          activeCategoryLabel,
                          searchText,
                          dispatchStrategy
                        );
                      }}
                      className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#44537A] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium">Export CSV (.csv)</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Spreadsheet table in {activeStrategyMeta.shortLabel} order
                        </div>
                      </div>
                    </button>

                    <div className="my-1 border-t border-[#D8E0EE]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportAction(
                          'preview',
                          filtered,
                          activeCategoryLabel,
                          searchText,
                          dispatchStrategy
                        );
                      }}
                      className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium">Preview &amp; Print Studio</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Paper size, Ink-Saver &amp; live sheet
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportAction(
                          'print',
                          filtered,
                          activeCategoryLabel,
                          searchText,
                          dispatchStrategy
                        );
                      }}
                      className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#14204A] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium">Print Now</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Printer-friendly monochrome A4
                        </div>
                      </div>
                    </button>

                    <div className="my-1 border-t border-[#D8E0EE]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportAction(
                          'share',
                          filtered,
                          activeCategoryLabel,
                          searchText,
                          dispatchStrategy
                        );
                      }}
                      className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium">Share Waiting List</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          PDF file share or summary
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportAction(
                          'copy',
                          filtered,
                          activeCategoryLabel,
                          searchText,
                          dispatchStrategy
                        );
                      }}
                      className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium">Copy Summary Text</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Formatted for WhatsApp / Email
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Slim Compact Summary Strip for Narrower Viewports */}
        <div className="xl:hidden pt-1.5 mt-1.5 border-t border-[#E8EEF7] flex items-center justify-between gap-2 text-[11px] text-[#44537A]">
          <div className="truncate">
            <span className="font-mono tabular-nums font-semibold text-[#14204A]">
              {filtered.length}
            </span>{' '}
            {filtered.length === 1 ? 'item' : 'items'} ·{' '}
            <span className="font-mono tabular-nums font-semibold text-amber-700">
              {totalPendingAll.toLocaleString()} pending
            </span>{' '}
            · {activeStrategyMeta.shortLabel}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                onSearchChange('');
              }}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#5C6B8A] hover:text-[#14204A] shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Unified Compact Itemwise Waiting List */}
      {filtered.length === 0 ? (
        <div className="arcline-surface py-10 px-6 text-center space-y-2">
          <p className="text-sm font-medium text-[#14204A]">
            {hasActiveFilters
              ? `No pending waiting items in ${activeCategoryLabel}`
              : 'No pending waiting items'}
          </p>
          <p className="text-xs text-[#5C6B8A]">
            {hasActiveFilters
              ? 'Try selecting a different item category or clearing the search filter.'
              : 'Confirmed open orders with remaining unfulfilled quantities appear here automatically.'}
          </p>
          {hasActiveFilters && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('ALL');
                  onSearchChange('');
                }}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Show All Categories
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="arcline-surface overflow-hidden divide-y divide-[#D8E0EE]">
          {/* Slim Column Header Bar */}
          <div className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_96px_96px_104px] items-center gap-2 px-3 py-1.5 bg-[#F8FAFD] text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
            <div>Item / Quality</div>
            <div className="text-right">Ordered</div>
            <div className="text-right">Dispatched</div>
            <div className="text-right">Waiting</div>
          </div>

          {filtered.map((group) => {
            const isExpanded = Boolean(expandedKeys[group.key]);

            return (
              <div key={group.key}>
                {/* Compact Item Group Row */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onClick={() => toggleExpand(group.key)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpand(group.key);
                    }
                  }}
                  className={`w-full px-3 py-2 hover:bg-[#F6F9FE] transition-colors grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_96px_96px_104px] items-center gap-2 text-left cursor-pointer ${
                    isExpanded ? 'bg-[#FAF9F5]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span
                      title={`${Math.round(group.completionPct)}% dispatched`}
                      className="shrink-0 flex items-center"
                    >
                      <CircleProgress
                        percentage={group.completionPct}
                        size={22}
                        strokeWidth={2.5}
                        showPercent={false}
                      />
                    </span>
                    <div className="min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {onOpenItemProfile ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenItemProfile({
                                itemId: group.itemId,
                                itemName: group.itemName,
                                sku: group.sku,
                              });
                            }}
                            title={`Open ${group.itemName} item profile`}
                            className="text-[13px] font-semibold text-slate-900 hover:text-[#C8102E] hover:underline underline-offset-2 truncate max-w-full text-left cursor-pointer"
                          >
                            {group.itemName}
                          </button>
                        ) : (
                          <span className="text-[13px] font-semibold text-slate-900 truncate">
                            {group.itemName}
                          </span>
                        )}
                        {(() => {
                          const matched =
                            (group.itemId ? catalogItemLookup.byId.get(group.itemId) : undefined) ||
                            catalogItemLookup.byName.get(group.itemName.trim().toLowerCase()) ||
                            (group.sku ? catalogItemLookup.bySku.get(group.sku.trim().toLowerCase()) : undefined);
                          return <ItemBadge badge={matched?.itemBadge} />;
                        })()}
                      </div>
                      <span className="text-[11px] text-slate-500 truncate">
                        <span className="font-mono">{group.sku}</span>
                        {' · '}
                        <span>{group.category || 'Uncategorized'}</span>
                        {' · '}
                        <span className="font-mono tabular-nums">
                          {group.partyCount}{' '}
                          {group.partyCount === 1 ? 'party' : 'parties'}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Compact Mobile Summary */}
                  <div className="sm:hidden text-right font-mono tabular-nums shrink-0 leading-tight">
                    <div className="text-xs font-semibold text-amber-700">
                      {group.totalPendingQty.toLocaleString()} {group.unit}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {group.totalDispatchedQty.toLocaleString()}/
                      {group.totalOrderedQty.toLocaleString()}
                    </div>
                  </div>

                  {/* Desktop Aligned Tabular Totals */}
                  <div className="hidden sm:block text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                    {group.totalOrderedQty.toLocaleString()}{' '}
                    <span className="text-[10px] text-slate-400">{group.unit}</span>
                  </div>
                  <div className="hidden sm:block text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                    {group.totalDispatchedQty.toLocaleString()}{' '}
                    <span className="text-[10px] text-slate-400">{group.unit}</span>
                  </div>
                  <div className="hidden sm:block text-right font-mono tabular-nums text-xs font-semibold text-amber-700 whitespace-nowrap">
                    {group.totalPendingQty.toLocaleString()}{' '}
                    <span className="text-[10px] font-normal text-amber-700/80">
                      {group.unit}
                    </span>
                  </div>
                </div>

                {/* Expanded Party Queue Breakdown: Mobile Compact Rows + Desktop High-Density Table */}
                {isExpanded && (
                  <div className="border-t border-[#E8EEF7] bg-white">
                    {/* Mobile Compact Queue Rows */}
                    <div className="md:hidden divide-y divide-[#E8EEF7]">
                      {group.entries.map((entry, idx) => {
                        const opKey = `${entry.orderId}-${entry.lineIndex}`;
                        const isBusy = busyKey === opKey;
                        const rawVal = dispatchQtyInputs[opKey] ?? '';
                        const parsedVal = Number(rawVal);
                        const canSubmitManual =
                          rawVal.trim() !== '' &&
                          Number.isFinite(parsedVal) &&
                          parsedVal > 0;

                        return (
                          <div key={opKey} className="p-2.5 space-y-1.5 bg-white">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 leading-snug">
                                <div className="flex items-center flex-wrap gap-x-1 text-[11px]">
                                  <span className="font-mono text-slate-400">
                                    #{idx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onOpenOrder(entry.orderId)}
                                    className="font-mono font-semibold text-slate-900 hover:text-blue-600 hover:underline cursor-pointer"
                                  >
                                    {entry.globalOrderNumber}
                                  </button>
                                  <span className="text-slate-300">/</span>
                                  <span className="font-mono text-blue-600">
                                    {entry.partyOrderNumber}
                                  </span>
                                </div>
                                {onOpenPartyProfile ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenPartyProfile({
                                        partyId: entry.partyId,
                                        partyName: entry.partyName,
                                      })
                                    }
                                    className="block text-xs font-bold font-sans text-slate-900 hover:text-[#C8102E] text-left cursor-pointer truncate max-w-full"
                                  >
                                    {entry.partyName}
                                  </button>
                                ) : (
                                  <div className="text-xs font-bold font-sans text-slate-900 truncate">
                                    {entry.partyName}
                                  </div>
                                )}
                                <div className="text-[10px] text-slate-500">
                                  {entry.shade}
                                  {entry.priority !== 'Normal' ? (
                                    <span
                                      className={
                                        entry.priority === 'VIP Dispatch'
                                          ? ' font-semibold text-[#A51931]'
                                          : ' font-semibold text-rose-700'
                                      }
                                    >
                                      {' '}· {entry.priority}
                                    </span>
                                  ) : null}{' '}
                                  · {entry.orderDate}
                                  {entry.dueDate && (
                                    <span
                                      className={
                                        entry.dueDate < todayIso
                                          ? ' font-medium text-rose-700'
                                          : dispatchStrategy === 'auto_edd'
                                            ? ' font-semibold text-[#14204A]'
                                            : ''
                                      }
                                    >
                                      {' '}(Due {entry.dueDate}
                                      {entry.dueDate < todayIso ? ' · Overdue' : ''})
                                    </span>
                                  )}
                                  {Number(entry.rate) > 0 && (
                                    <span
                                      className={
                                        dispatchStrategy === 'auto_highest_rate'
                                          ? ' font-mono font-semibold text-[#14204A]'
                                          : ' font-mono'
                                      }
                                    >
                                      {' '}· {formatMoney(entry.rate, currency)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono tabular-nums leading-tight">
                                <div className="text-xs font-semibold text-amber-700">
                                  {entry.pendingQty.toLocaleString()} {entry.unit}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {entry.dispatchedQty.toLocaleString()}/
                                  {entry.orderedQty.toLocaleString()}
                                </div>
                              </div>
                            </div>

                            {canDispatch && (
                              <div className="space-y-1.5 pt-0.5">
                                <BaleChalanCombobox
                                  compact
                                  value={dispatchRefInputs[opKey]?.value ?? ''}
                                  onChange={(nextRef) =>
                                    setDispatchRefInputs((prev) => ({
                                      ...prev,
                                      [opKey]: nextRef,
                                    }))
                                  }
                                  baleMovements={baleMovements}
                                  packingSlips={packingSlips}
                                  orderId={entry.orderId}
                                  partyId={entry.partyId}
                                  disabled={isBusy}
                                  placeholder="Bale / Chalan # (optional)"
                                  ariaLabel={`Bale No. or Chalan No. for ${entry.globalOrderNumber}`}
                                  className="w-full"
                                />
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={1}
                                    max={entry.pendingQty}
                                    step="any"
                                    disabled={isBusy}
                                    value={rawVal}
                                    onChange={(e) =>
                                      setDispatchQtyInputs((prev) => ({
                                        ...prev,
                                        [opKey]: e.target.value,
                                      }))
                                    }
                                    placeholder={`Qty (max ${entry.pendingQty})`}
                                    aria-label={`Dispatch quantity for ${entry.globalOrderNumber}`}
                                    className="arcline-input flex-1 min-w-0 min-h-[36px] px-2 py-1 text-xs font-mono tabular-nums bg-white disabled:opacity-60"
                                  />
                                  <button
                                    type="button"
                                    disabled={isBusy || !canSubmitManual}
                                    onClick={() =>
                                      handleManualDispatch(
                                        entry.orderId,
                                        entry.lineIndex,
                                        entry.dispatchedQty,
                                        entry.orderedQty,
                                        entry.pendingQty
                                      )
                                    }
                                    className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs disabled:opacity-45 shrink-0"
                                  >
                                    Dispatch
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleDispatchAction(
                                        entry.orderId,
                                        entry.lineIndex,
                                        entry.orderedQty
                                      )
                                    }
                                    className="btn-primary min-h-[36px] px-2.5 py-1 text-xs shrink-0"
                                  >
                                    Ship All
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop High-Density Queue Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F8FAFD] border-b border-[#E8EEF7] text-[10px] uppercase tracking-wider text-[#5C6B8A] font-semibold">
                            <th className="py-1.5 pl-8 pr-2 w-10">#</th>
                            <th className="py-1.5 px-2.5">SO#</th>
                            <th className="py-1.5 px-2.5">Party &amp; Shade</th>
                            <th className="py-1.5 px-2.5">Order / Due</th>
                            <th className="py-1.5 px-2.5 text-right">Rate</th>
                            <th className="py-1.5 px-2.5 text-right">Disp / Ord</th>
                            <th className="py-1.5 px-2.5 text-right">Pending</th>
                            {canDispatch && (
                              <th className="py-1.5 pl-2.5 pr-3 text-right">
                                Quick Dispatch
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F3F7]">
                          {group.entries.map((entry, idx) => {
                            const opKey = `${entry.orderId}-${entry.lineIndex}`;
                            const isBusy = busyKey === opKey;
                            const isOverdue = Boolean(
                              entry.dueDate && entry.dueDate < todayIso
                            );

                            return (
                              <tr
                                key={opKey}
                                className="hover:bg-[#F6F9FE] transition-colors"
                              >
                                <td className="py-1.5 pl-8 pr-2 font-mono text-[11px] text-slate-400 tabular-nums">
                                  {idx + 1}
                                </td>
                                <td className="py-1.5 px-2.5 whitespace-nowrap text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => onOpenOrder(entry.orderId)}
                                    className="font-mono font-medium text-slate-900 hover:text-blue-600 hover:underline cursor-pointer"
                                  >
                                    {entry.globalOrderNumber}
                                  </button>
                                  <span className="mx-1 text-slate-300">/</span>
                                  <span className="font-mono text-blue-600">
                                    {entry.partyOrderNumber}
                                  </span>
                                </td>
                                <td className="py-1.5 px-2.5 leading-tight">
                                  {onOpenPartyProfile ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenPartyProfile({
                                          partyId: entry.partyId,
                                          partyName: entry.partyName,
                                        })
                                      }
                                      title={`Open ${entry.partyName} profile`}
                                      className="block font-semibold font-sans text-xs text-slate-900 hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                    >
                                      {entry.partyName}
                                    </button>
                                  ) : (
                                    <div className="font-semibold font-sans text-xs text-slate-900">
                                      {entry.partyName}
                                    </div>
                                  )}
                                  <div className="text-[10px] text-slate-500">
                                    {entry.shade}
                                    {entry.priority !== 'Normal' ? (
                                      <span
                                        className={
                                          entry.priority === 'VIP Dispatch'
                                            ? ' font-semibold text-[#A51931]'
                                            : ' font-semibold text-rose-700'
                                        }
                                      >
                                        {' '}· {entry.priority}
                                      </span>
                                    ) : dispatchStrategy === 'auto_priority' ? (
                                      <span className="text-slate-400"> · Normal</span>
                                    ) : null}
                                  </div>
                                </td>
                                <td className="py-1.5 px-2.5 font-mono tabular-nums whitespace-nowrap text-[11px] text-slate-600 leading-tight">
                                  <div>{entry.orderDate}</div>
                                  {entry.dueDate ? (
                                    <div
                                      className={`text-[10px] ${
                                        isOverdue
                                          ? 'text-rose-700 font-semibold'
                                          : dispatchStrategy === 'auto_edd'
                                            ? 'text-[#14204A] font-semibold'
                                            : 'text-slate-400'
                                      }`}
                                    >
                                      Due {entry.dueDate}
                                      {isOverdue ? ' · Overdue' : ''}
                                    </div>
                                  ) : (
                                    dispatchStrategy === 'auto_edd' && (
                                      <div className="text-[10px] text-slate-400">
                                        No due date
                                      </div>
                                    )
                                  )}
                                </td>
                                <td
                                  className={`py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap text-[11px] ${
                                    dispatchStrategy === 'auto_highest_rate'
                                      ? 'font-semibold text-[#14204A]'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {Number(entry.rate) > 0
                                    ? formatMoney(entry.rate, currency)
                                    : '—'}
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                                  {entry.dispatchedQty.toLocaleString()} /{' '}
                                  {entry.orderedQty.toLocaleString()} {entry.unit}
                                </td>
                                <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                                  {entry.pendingQty.toLocaleString()} {entry.unit}
                                </td>
                                {canDispatch && (
                                  <td className="py-1.5 pl-2.5 pr-3 text-right whitespace-nowrap">
                                    {(() => {
                                      const rawVal = dispatchQtyInputs[opKey] ?? '';
                                      const parsedVal = Number(rawVal);
                                      const canSubmitManual =
                                        rawVal.trim() !== '' &&
                                        Number.isFinite(parsedVal) &&
                                        parsedVal > 0;
                                      return (
                                        <div className="inline-flex items-center gap-1">
                                          <BaleChalanCombobox
                                            compact
                                            value={dispatchRefInputs[opKey]?.value ?? ''}
                                            onChange={(nextRef) =>
                                              setDispatchRefInputs((prev) => ({
                                                ...prev,
                                                [opKey]: nextRef,
                                              }))
                                            }
                                            baleMovements={baleMovements}
                                            packingSlips={packingSlips}
                                            orderId={entry.orderId}
                                            partyId={entry.partyId}
                                            disabled={isBusy}
                                            placeholder="Bale / Chalan"
                                            ariaLabel={`Bale No. or Chalan No. for ${entry.globalOrderNumber}`}
                                            className="w-28"
                                          />
                                          <input
                                            type="number"
                                            min={1}
                                            max={entry.pendingQty}
                                            step="any"
                                            disabled={isBusy}
                                            value={rawVal}
                                            onChange={(e) =>
                                              setDispatchQtyInputs((prev) => ({
                                                ...prev,
                                                [opKey]: e.target.value,
                                              }))
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter' && canSubmitManual && !isBusy) {
                                                e.preventDefault();
                                                void handleManualDispatch(
                                                  entry.orderId,
                                                  entry.lineIndex,
                                                  entry.dispatchedQty,
                                                  entry.orderedQty,
                                                  entry.pendingQty
                                                );
                                              }
                                            }}
                                            placeholder="Qty"
                                            aria-label={`Dispatch quantity for ${entry.globalOrderNumber}`}
                                            title={`Enter quantity to dispatch (max ${entry.pendingQty} ${entry.unit})`}
                                            className="arcline-input w-16 h-[26px] px-1.5 py-0.5 text-right text-[11px] font-mono tabular-nums bg-white disabled:opacity-60"
                                          />
                                          <button
                                            type="button"
                                            disabled={isBusy || !canSubmitManual}
                                            onClick={() =>
                                              handleManualDispatch(
                                                entry.orderId,
                                                entry.lineIndex,
                                                entry.dispatchedQty,
                                                entry.orderedQty,
                                                entry.pendingQty
                                              )
                                            }
                                            className="btn-secondary h-[26px] px-2 py-0.5 text-[11px] whitespace-nowrap disabled:opacity-45"
                                          >
                                            Dispatch
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() =>
                                              handleDispatchAction(
                                                entry.orderId,
                                                entry.lineIndex,
                                                entry.orderedQty
                                              )
                                            }
                                            className="btn-primary h-[26px] px-2 py-0.5 text-[11px] whitespace-nowrap"
                                          >
                                            Ship All
                                          </button>
                                        </div>
                                      );
                                    })()}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
