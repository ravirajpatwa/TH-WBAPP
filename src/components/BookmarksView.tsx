import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Clock,
  Lock,
  Palette,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BOOKMARK_COLOR_SCHEMES,
  BookmarkColorKey,
  BookmarkTag,
  computeOrderDeadlineSummary,
  computeOrderMetrics,
  CurrencyCode,
  formatMoney,
  formatQualityWithSub,
  getBookmarkColorScheme,
  getPartyDisplayName,
  getStatusTextClass,
  isAdminOrAbove,
  isStaffRole,
  OrderBookmark,
  OrderDeadlineSummary,
  Party,
  SalesOrder,
  UserRole,
} from '../types';
import { isActiveInProgressOrder } from '../utils/eastIndiaGeo';
import { CircleProgress } from './CircleProgress';

interface BookmarksViewProps {
  role: UserRole;
  currentUid: string;
  currency: CurrencyCode;
  orders: SalesOrder[];
  parties: Party[];
  bookmarks: OrderBookmark[];
  tags: BookmarkTag[];
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenBookmarkModal: (order: SalesOrder) => void;
  onQuickChangeTag: (
    orderId: string,
    bookmark: OrderBookmark,
    nextTagId: string
  ) => Promise<void>;
  onRemoveBookmark: (orderId: string, bookmarkId?: string) => Promise<void>;
  onCreateTag: (input: {
    name: string;
    colorKey: BookmarkColorKey;
    description?: string;
  }) => Promise<BookmarkTag>;
  onUpdateTag: (
    tagId: string,
    input: {
      name: string;
      colorKey: BookmarkColorKey;
      description?: string;
    }
  ) => Promise<BookmarkTag>;
  onDeleteTag: (tagId: string, reassignTagId?: string) => Promise<void>;
}

type ModuleSubTab = 'orders' | 'tags';
type StatusScope = 'ALL' | 'ACTIVE' | 'OVERDUE' | 'Closed';
type VisibilityScope = 'ALL' | 'team' | 'personal';

function getDeadlineTextClass(urgency: OrderDeadlineSummary['urgency']): string {
  switch (urgency) {
    case 'overdue':
      return 'text-[#C8102E] font-semibold';
    case 'due_today':
      return 'text-[#B45309] font-semibold';
    case 'due_soon':
      return 'text-amber-700 font-medium';
    case 'on_track':
      return 'text-[#5C6B8A]';
    case 'completed':
      return 'text-[#8792A4]';
    default:
      return 'text-[#94A3B8]';
  }
}

export const BookmarksView: React.FC<BookmarksViewProps> = ({
  role,
  currentUid,
  currency,
  orders,
  parties,
  bookmarks,
  tags,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenBookmarkModal,
  onQuickChangeTag,
  onRemoveBookmark,
  onCreateTag,
  onUpdateTag,
  onDeleteTag,
}) => {
  const staff = isStaffRole(role);
  const adminOrAbove = isAdminOrAbove(role);

  const [subTab, setSubTab] = useState<ModuleSubTab>('orders');
  const [selectedTagId, setSelectedTagId] = useState<string>('ALL');
  const [statusScope, setStatusScope] = useState<StatusScope>('ALL');
  const [visibilityScope, setVisibilityScope] = useState<VisibilityScope>('ALL');
  const [searchText, setSearchText] = useState('');
  const [busyBookmarkId, setBusyBookmarkId] = useState<string | null>(null);

  // Quick Order Picker modal (to bookmark any order directly from the Bookmarks module)
  const [showOrderPicker, setShowOrderPicker] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  // Tag Manager states
  const [createName, setCreateName] = useState('');
  const [createColor, setCreateColor] = useState<BookmarkColorKey>('sky');
  const [createDesc, setCreateDesc] = useState('');
  const [creatingTag, setCreatingTag] = useState(false);
  const [tagFeedback, setTagFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);

  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<BookmarkColorKey>('indigo');
  const [editDesc, setEditDesc] = useState('');
  const [savingTagEdit, setSavingTagEdit] = useState(false);

  const [deletingTagId, setDeletingTagId] = useState<string | null>(null);
  const [reassignTagId, setReassignTagId] = useState<string>('');
  const [deletingBusy, setDeletingBusy] = useState(false);

  const partyById = useMemo(() => {
    const map = new Map<string, Party>();
    parties.forEach((p) => map.set(p.id, p));
    return map;
  }, [parties]);

  const orderById = useMemo(() => {
    const map = new Map<string, SalesOrder>();
    orders.forEach((o) => map.set(o.id, o));
    return map;
  }, [orders]);

  const tagById = useMemo(() => {
    const map = new Map<string, BookmarkTag>();
    tags.forEach((t) => map.set(t.id, t));
    return map;
  }, [tags]);

  // Joined records (bookmarks that correspond to visible orders)
  const bookmarkedRows = useMemo(() => {
    return bookmarks
      .map((bookmark) => {
        const order = orderById.get(bookmark.orderId);
        if (!order) return null;
        const tag = tagById.get(bookmark.tagId) || null;
        const scheme = getBookmarkColorScheme(tag?.colorKey);
        const deadline = computeOrderDeadlineSummary(order);
        const metrics = computeOrderMetrics(
          order.lineItems || [],
          order.toleranceClosed
        );
        const isActive = isActiveInProgressOrder(order);
        return {
          bookmark,
          order,
          tag,
          scheme,
          deadline,
          metrics,
          isActive,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [bookmarks, orderById, tagById]);

  const bookmarkedOrderIds = useMemo(() => {
    const set = new Set<string>();
    bookmarkedRows.forEach((r) => set.add(r.order.id));
    return set;
  }, [bookmarkedRows]);

  const countsByTagId = useMemo(() => {
    const map = new Map<string, number>();
    bookmarkedRows.forEach((r) => {
      map.set(r.bookmark.tagId, (map.get(r.bookmark.tagId) || 0) + 1);
    });
    return map;
  }, [bookmarkedRows]);

  // KPIs
  const kpis = useMemo(() => {
    const uniqueOrderIds = new Set<string>();
    let activeCount = 0;
    let overdueCount = 0;
    let pendingValue = 0;

    bookmarkedRows.forEach((row) => {
      if (uniqueOrderIds.has(row.order.id)) return;
      uniqueOrderIds.add(row.order.id);
      if (row.isActive) activeCount += 1;
      if (row.deadline.isOverdue) overdueCount += 1;
      if (row.order.status !== 'Closed' && row.order.status !== 'Cancelled') {
        const pctRemaining = Math.max(0, 100 - row.metrics.pct) / 100;
        pendingValue += (Number(row.order.totalAmount) || 0) * pctRemaining;
      }
    });

    return {
      total: uniqueOrderIds.size,
      activeCount,
      overdueCount,
      pendingValue: Math.round(pendingValue),
    };
  }, [bookmarkedRows]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return bookmarkedRows.filter((row) => {
      if (selectedTagId !== 'ALL' && row.bookmark.tagId !== selectedTagId) {
        return false;
      }
      if (statusScope === 'ACTIVE' && !row.isActive) return false;
      if (statusScope === 'OVERDUE' && !row.deadline.isOverdue) return false;
      if (statusScope === 'Closed' && row.order.status !== 'Closed') return false;

      if (staff && visibilityScope !== 'ALL') {
        if (visibilityScope === 'team' && row.bookmark.visibility !== 'team') {
          return false;
        }
        if (
          visibilityScope === 'personal' &&
          !(row.bookmark.visibility === 'personal' && row.bookmark.ownerUid === currentUid)
        ) {
          return false;
        }
      }

      if (q) {
        const party = partyById.get(row.order.partyId);
        const partyDisplay = party ? getPartyDisplayName(party) : row.order.partyName;
        const itemText = (row.order.lineItems || [])
          .map((l) => `${l.itemName} ${l.subQuality || ''} ${l.shade}`)
          .join(' ');
        const haystack = [
          row.order.globalOrderNumber,
          row.order.partyOrderNumber,
          row.order.agentOrderNumber || '',
          partyDisplay,
          row.order.partyName,
          row.order.agentName || '',
          itemText,
          row.tag?.name || '',
          row.bookmark.note || '',
          row.bookmark.ownerName || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    bookmarkedRows,
    selectedTagId,
    statusScope,
    visibilityScope,
    staff,
    currentUid,
    searchText,
    partyById,
  ]);

  const pickerOrders = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (!q) return true;
        const party = partyById.get(o.partyId);
        const partyDisplay = party ? getPartyDisplayName(party) : o.partyName;
        return (
          o.globalOrderNumber.toLowerCase().includes(q) ||
          o.partyOrderNumber.toLowerCase().includes(q) ||
          partyDisplay.toLowerCase().includes(q) ||
          (o.lineItems || []).some((l) => l.itemName.toLowerCase().includes(q))
        );
      })
      .slice(0, 40);
  }, [orders, pickerSearch, partyById]);

  const activeSelectedTag =
    selectedTagId !== 'ALL' ? tagById.get(selectedTagId) || null : null;
  const activeTagScheme = activeSelectedTag
    ? getBookmarkColorScheme(activeSelectedTag.colorKey)
    : null;

  const handleQuickTagSelect = async (
    orderId: string,
    bookmark: OrderBookmark,
    nextTagId: string
  ) => {
    if (!nextTagId || nextTagId === bookmark.tagId) return;
    setBusyBookmarkId(bookmark.id);
    try {
      await onQuickChangeTag(orderId, bookmark, nextTagId);
    } finally {
      setBusyBookmarkId(null);
    }
  };

  const handleRemoveRow = async (orderId: string, bookmarkId: string) => {
    setBusyBookmarkId(bookmarkId);
    try {
      await onRemoveBookmark(orderId, bookmarkId);
    } finally {
      setBusyBookmarkId(null);
    }
  };

  const handleCreateTagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = createName.trim();
    if (!trimmed) {
      setTagFeedback({ type: 'error', text: 'Enter a tag name first.' });
      return;
    }
    setCreatingTag(true);
    setTagFeedback(null);
    try {
      await onCreateTag({
        name: trimmed,
        colorKey: createColor,
        description: createDesc.trim(),
      });
      setCreateName('');
      setCreateDesc('');
      setTagFeedback({
        type: 'success',
        text: `Tag "${trimmed}" created with the ${getBookmarkColorScheme(createColor).label} scheme.`,
      });
    } catch (err) {
      setTagFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create tag.',
      });
    } finally {
      setCreatingTag(false);
    }
  };

  const startEditTag = (tag: BookmarkTag) => {
    setEditingTagId(tag.id);
    setEditName(tag.name);
    setEditColor(tag.colorKey);
    setEditDesc(tag.description || '');
    setDeletingTagId(null);
    setTagFeedback(null);
  };

  const handleSaveTagEdit = async (tagId: string) => {
    if (!editName.trim()) {
      setTagFeedback({ type: 'error', text: 'Tag name cannot be empty.' });
      return;
    }
    setSavingTagEdit(true);
    setTagFeedback(null);
    try {
      await onUpdateTag(tagId, {
        name: editName.trim(),
        colorKey: editColor,
        description: editDesc.trim(),
      });
      setEditingTagId(null);
      setTagFeedback({ type: 'success', text: 'Bookmark tag updated.' });
    } catch (err) {
      setTagFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update tag.',
      });
    } finally {
      setSavingTagEdit(false);
    }
  };

  const handleConfirmDeleteTag = async (tagId: string) => {
    setDeletingBusy(true);
    setTagFeedback(null);
    try {
      await onDeleteTag(tagId, reassignTagId || undefined);
      if (selectedTagId === tagId) {
        setSelectedTagId('ALL');
      }
      setDeletingTagId(null);
      setReassignTagId('');
      setTagFeedback({ type: 'success', text: 'Bookmark tag removed.' });
    } catch (err) {
      setTagFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete tag.',
      });
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#14204A]">
            Bookmarked Orders
          </h1>
          <p className="mt-0.5 text-xs text-[#5C6B8A]">
            Organize priority sales orders with custom color-coded tags and follow-up notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#D8E0EE] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setSubTab('orders')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'orders'
                  ? 'bg-[#1B2A5E] text-white'
                  : 'text-[#5C6B8A] hover:text-[#14204A]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              Orders ({kpis.total})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('tags')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subTab === 'tags'
                  ? 'bg-[#1B2A5E] text-white'
                  : 'text-[#5C6B8A] hover:text-[#14204A]'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              Tags & Colors ({tags.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setPickerSearch('');
              setShowOrderPicker(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#C8102E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A60D26] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Bookmark Order
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#D8E0EE] bg-white px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
            Bookmarked Orders
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#14204A] tabular-nums">
            {kpis.total}
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">
            Across {tags.filter((t) => (countsByTagId.get(t.id) || 0) > 0).length} active tags
          </div>
        </div>

        <div className="rounded-xl border border-[#D8E0EE] bg-white px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
            Active In-Progress
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#1B2A5E] tabular-nums">
            {kpis.activeCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">
            Open or partially dispatched
          </div>
        </div>

        <div className="rounded-xl border border-[#D8E0EE] bg-white px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
            Overdue Bookmarked
          </div>
          <div
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              kpis.overdueCount > 0 ? 'text-[#C8102E]' : 'text-[#14204A]'
            }`}
          >
            {kpis.overdueCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">
            Past promised delivery date
          </div>
        </div>

        <div className="rounded-xl border border-[#D8E0EE] bg-white px-4 py-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
            Pending Order Value
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-[#14204A] tabular-nums">
            {formatMoney(kpis.pendingValue, currency)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">
            Undispatched value on bookmarked orders
          </div>
        </div>
      </div>

      {subTab === 'orders' ? (
        <div className="space-y-3">
          {/* Color-Coded Tag Filter Bar */}
          <div className="rounded-xl border border-[#D8E0EE] bg-white p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedTagId('ALL')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedTagId === 'ALL'
                    ? 'border-[#14204A] bg-[#14204A] text-white'
                    : 'border-[#D8E0EE] bg-white text-[#475569] hover:border-[#94A3B8]'
                }`}
              >
                <Tag className="h-3.5 w-3.5" />
                All Tags
                <span className="font-mono text-[11px] opacity-80 tabular-nums">
                  {bookmarkedRows.length}
                </span>
              </button>

              {tags.map((tag) => {
                const scheme = getBookmarkColorScheme(tag.colorKey);
                const count = countsByTagId.get(tag.id) || 0;
                const active = selectedTagId === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setSelectedTagId(tag.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? scheme.activeTabClass
                        : `${scheme.surfaceClass} ${scheme.borderClass} ${scheme.textClass} hover:opacity-90`
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        active ? 'bg-white' : scheme.dotClass
                      }`}
                    />
                    <span>{tag.name}</span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-white/90' : 'opacity-75'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeSelectedTag && activeTagScheme && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${activeTagScheme.surfaceClass} ${activeTagScheme.borderClass} ${activeTagScheme.textClass}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${activeTagScheme.dotClass}`}
                  />
                  <span className="font-semibold">{activeSelectedTag.name}</span>
                  <span className="opacity-60">•</span>
                  <span className="truncate opacity-90">
                    {activeSelectedTag.description ||
                      `${activeTagScheme.label} color scheme`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('tags');
                    startEditTag(activeSelectedTag);
                  }}
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 hover:opacity-80 whitespace-nowrap shrink-0"
                >
                  <Palette className="h-3 w-3" />
                  Edit Tag Color
                </button>
              </div>
            )}

            {/* Search & Secondary Filters */}
            <div className="flex flex-col gap-2.5 border-t border-[#EDF1F8] pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search SO#, Party, Item, Tag, or Note..."
                  className="w-full rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] py-1.5 pl-8 pr-8 text-xs text-[#14204A] placeholder:text-[#94A3B8] focus:border-[#1B2A5E] focus:bg-white focus:outline-none"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569]"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] p-0.5">
                  {(['ALL', 'ACTIVE', 'OVERDUE', 'Closed'] as StatusScope[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusScope(st)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          statusScope === st
                            ? 'bg-white text-[#14204A] shadow-xs'
                            : 'text-[#64748B] hover:text-[#14204A]'
                        }`}
                      >
                        {st === 'ALL'
                          ? 'All Status'
                          : st === 'ACTIVE'
                            ? 'Active'
                            : st === 'OVERDUE'
                              ? 'Overdue'
                              : 'Closed'}
                      </button>
                    )
                  )}
                </div>

                {staff && (
                  <div className="inline-flex rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] p-0.5">
                    {(
                      [
                        { key: 'ALL', label: 'All Scopes' },
                        { key: 'team', label: 'Team' },
                        { key: 'personal', label: 'Mine' },
                      ] as Array<{ key: VisibilityScope; label: string }>
                    ).map((sc) => (
                      <button
                        key={sc.key}
                        type="button"
                        onClick={() => setVisibilityScope(sc.key)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          visibilityScope === sc.key
                            ? 'bg-white text-[#14204A] shadow-xs'
                            : 'text-[#64748B] hover:text-[#14204A]'
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bookmarked Orders List */}
          {filteredRows.length === 0 ? (
            <div className="rounded-xl border border-[#D8E0EE] bg-white px-6 py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#D8E0EE] bg-[#F8FAFD] text-[#1B2A5E]">
                <Bookmark className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-bold text-[#14204A]">
                {bookmarkedRows.length === 0
                  ? 'No bookmarked orders yet'
                  : 'No bookmarked orders match your filters'}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-[#5C6B8A]">
                {bookmarkedRows.length === 0
                  ? 'Bookmark important sales orders from here or directly from the Orders screen and tag them with distinct color schemes for quick tracking.'
                  : 'Try switching tag filters or clearing your search query.'}
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                {bookmarkedRows.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPickerSearch('');
                      setShowOrderPicker(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B2A5E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14204A]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Bookmark Your First Order
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTagId('ALL');
                      setStatusScope('ALL');
                      setVisibilityScope('ALL');
                      setSearchText('');
                    }}
                    className="rounded-lg border border-[#D8E0EE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#14204A] hover:bg-[#F8FAFD]"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-hidden rounded-xl border border-[#D8E0EE] bg-white md:block">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#D8E0EE] bg-[#F8FAFD] text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                        <th className="px-4 py-2.5">Tag Scheme</th>
                        <th className="px-3 py-2.5">Order Ref</th>
                        <th className="px-3 py-2.5">Party & Agent</th>
                        <th className="px-3 py-2.5">Items & Qty</th>
                        <th className="px-3 py-2.5">Status / Deadline</th>
                        <th className="px-3 py-2.5 text-center">Progress</th>
                        <th className="px-3 py-2.5 text-right">Order Value</th>
                        <th className="px-3 py-2.5">Bookmark Note</th>
                        <th className="px-4 py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EBF5] text-xs">
                      {filteredRows.map(
                        ({ bookmark, order, tag, scheme, deadline, metrics }) => {
                          const party = partyById.get(order.partyId);
                          const partyDisplay = party
                            ? getPartyDisplayName(party)
                            : order.partyName;
                          const firstLine = order.lineItems?.[0];
                          const extraLines = Math.max(
                            0,
                            (order.lineItems?.length || 0) - 1
                          );
                          const isBusy = busyBookmarkId === bookmark.id;

                          return (
                            <tr
                              key={bookmark.id}
                              onClick={() => onOpenOrder(order.id)}
                              className={`cursor-pointer transition-colors ${scheme.rowTintClass}`}
                            >
                              {/* Color-Coded Tag Selector */}
                              <td
                                className="px-4 py-3 align-middle"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${scheme.dotClass}`}
                                  />
                                  <select
                                    aria-label={`Change bookmark tag for ${order.globalOrderNumber}`}
                                    value={bookmark.tagId}
                                    disabled={isBusy}
                                    onChange={(e) =>
                                      handleQuickTagSelect(
                                        order.id,
                                        bookmark,
                                        e.target.value
                                      )
                                    }
                                    className={`max-w-[165px] cursor-pointer truncate rounded-md border px-2 py-1 text-[11px] font-semibold focus:outline-none ${scheme.surfaceClass} ${scheme.borderClass} ${scheme.textClass}`}
                                  >
                                    {tags.map((t) => (
                                      <option key={t.id} value={t.id}>
                                        {t.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="mt-1 flex items-center gap-1 text-[10px] text-[#64748B]">
                                  {bookmark.visibility === 'team' ? (
                                    <Users className="h-2.5 w-2.5" />
                                  ) : (
                                    <Lock className="h-2.5 w-2.5" />
                                  )}
                                  <span>
                                    {bookmark.visibility === 'team'
                                      ? 'Team'
                                      : 'Personal'}
                                  </span>
                                  {bookmark.ownerName && (
                                    <span className="truncate max-w-[100px]">
                                      · {bookmark.ownerName}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Order Ref */}
                              <td className="px-3 py-3 align-middle whitespace-nowrap">
                                <div className="font-mono text-xs font-bold text-[#14204A] tabular-nums">
                                  {order.globalOrderNumber}
                                </div>
                                <div className="mt-0.5 font-mono text-[11px] text-[#5C6B8A] tabular-nums">
                                  {order.partyOrderNumber}
                                </div>
                                <div className="mt-0.5 text-[10px] text-[#8792A4] tabular-nums">
                                  {order.orderDate}
                                </div>
                              </td>

                              {/* Party & Agent */}
                              <td className="px-3 py-3 align-middle max-w-[200px]">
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
                                    className="truncate block max-w-full text-left font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline"
                                  >
                                    {partyDisplay}
                                  </button>
                                ) : (
                                  <div className="truncate font-semibold text-[#14204A]">
                                    {partyDisplay}
                                  </div>
                                )}
                                {order.agentName && (
                                  <div className="mt-0.5 truncate text-[11px] text-[#64748B]">
                                    Agent: {order.agentName}
                                  </div>
                                )}
                              </td>

                              {/* Items */}
                              <td className="px-3 py-3 align-middle max-w-[200px]">
                                <div className="truncate font-medium text-[#1E293B]">
                                  {firstLine
                                    ? formatQualityWithSub(
                                        firstLine.itemName,
                                        firstLine.subQuality
                                      )
                                    : 'No line items'}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
                                  {(order.totalDispatchedQty || 0).toLocaleString('en-IN')}/
                                  {(order.totalOrderedQty || 0).toLocaleString('en-IN')}{' '}
                                  {firstLine?.unit || 'Qty'}
                                  {extraLines > 0 ? ` · +${extraLines} more` : ''}
                                </div>
                              </td>

                              {/* Status & Deadline */}
                              <td className="px-3 py-3 align-middle whitespace-nowrap">
                                <div
                                  className={`text-xs font-semibold ${getStatusTextClass(
                                    order.status
                                  )}`}
                                >
                                  {order.status}
                                </div>
                                <div
                                  className={`mt-0.5 flex items-center gap-1 text-[11px] ${getDeadlineTextClass(
                                    deadline.urgency
                                  )}`}
                                >
                                  {deadline.isOverdue ? (
                                    <AlertTriangle className="h-3 w-3 shrink-0" />
                                  ) : (
                                    <Clock className="h-3 w-3 shrink-0" />
                                  )}
                                  <span>{deadline.label}</span>
                                </div>
                              </td>

                              {/* Progress */}
                              <td className="px-3 py-3 align-middle text-center">
                                <div className="inline-flex items-center justify-center">
                                  <CircleProgress
                                    percentage={metrics.pct}
                                    size={34}
                                    strokeWidth={3}
                                  />
                                </div>
                              </td>

                              {/* Value */}
                              <td className="px-3 py-3 align-middle text-right whitespace-nowrap">
                                <div className="font-mono text-xs font-bold text-[#14204A] tabular-nums">
                                  {formatMoney(order.totalAmount || 0, currency)}
                                </div>
                              </td>

                              {/* Note */}
                              <td className="px-3 py-3 align-middle max-w-[200px]">
                                {bookmark.note ? (
                                  <p className="line-clamp-2 text-[11px] text-[#334155]">
                                    {bookmark.note}
                                  </p>
                                ) : (
                                  <span className="text-[11px] italic text-[#94A3B8]">
                                    {tag ? `${scheme.label} tag` : 'No note'}
                                  </span>
                                )}
                              </td>

                              {/* Actions */}
                              <td
                                className="px-4 py-3 align-middle text-right whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onOpenBookmarkModal(order)}
                                    title="Edit bookmark tag & note"
                                    className="rounded-md border border-[#D8E0EE] bg-white p-1.5 text-[#475569] transition-colors hover:border-[#1B2A5E] hover:text-[#1B2A5E]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRemoveRow(order.id, bookmark.id)
                                    }
                                    title="Remove bookmark"
                                    className="rounded-md border border-[#F3C4CE] bg-white p-1.5 text-[#C8102E] transition-colors hover:bg-[#FDF2F4] disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Cards */}
              <div className="space-y-2.5 md:hidden">
                {filteredRows.map(
                  ({ bookmark, order, tag, scheme, deadline, metrics }) => {
                    const party = partyById.get(order.partyId);
                    const partyDisplay = party
                      ? getPartyDisplayName(party)
                      : order.partyName;
                    return (
                      <div
                        key={bookmark.id}
                        onClick={() => onOpenOrder(order.id)}
                        className={`rounded-xl border p-3.5 transition-colors ${scheme.borderClass} ${scheme.rowTintClass}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${scheme.dotClass}`}
                            />
                            <span
                              className={`truncate rounded border px-2 py-0.5 text-[11px] font-semibold ${scheme.surfaceClass} ${scheme.borderClass} ${scheme.textClass}`}
                            >
                              {tag?.name || 'Bookmarked'}
                            </span>
                          </div>
                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onOpenBookmarkModal(order)}
                              className="rounded-md border border-[#D8E0EE] bg-white p-1.5 text-[#475569]"
                              aria-label="Edit bookmark"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveRow(order.id, bookmark.id)
                              }
                              className="rounded-md border border-[#F3C4CE] bg-white p-1.5 text-[#C8102E]"
                              aria-label="Remove bookmark"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex items-baseline justify-between gap-2">
                          <div>
                            <div className="font-mono text-sm font-bold text-[#14204A] tabular-nums">
                              {order.globalOrderNumber}
                            </div>
                            <div className="text-xs font-semibold text-[#334155]">
                              {partyDisplay}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono text-xs font-bold text-[#14204A] tabular-nums">
                              {formatMoney(order.totalAmount || 0, currency)}
                            </div>
                            <div
                              className={`text-[11px] font-semibold ${getStatusTextClass(
                                order.status
                              )}`}
                            >
                              {order.status} · {metrics.pct}%
                            </div>
                          </div>
                        </div>

                        {bookmark.note && (
                          <div className="mt-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-[#334155]">
                            {bookmark.note}
                          </div>
                        )}

                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B]">
                          <span className={getDeadlineTextClass(deadline.urgency)}>
                            {deadline.label}
                          </span>
                          <span>
                            {bookmark.visibility === 'team' ? 'Team' : 'Personal'}
                            {bookmark.ownerName ? ` · ${bookmark.ownerName}` : ''}
                          </span>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Tag & Color Scheme Manager */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Create New Tag Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleCreateTagSubmit}
              className="rounded-xl border border-[#D8E0EE] bg-white p-5 space-y-4"
            >
              <div>
                <h2 className="text-sm font-bold text-[#14204A]">
                  Create Bookmark Tag
                </h2>
                <p className="mt-0.5 text-xs text-[#5C6B8A]">
                  Assign a dedicated color scheme so bookmarked orders stand out immediately.
                </p>
              </div>

              {tagFeedback && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                    tagFeedback.type === 'error'
                      ? 'border-[#F3C4CE] bg-[#FDF2F4] text-[#9E142B]'
                      : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                  }`}
                >
                  {tagFeedback.text}
                </div>
              )}

              {/* Live Preview */}
              <div
                className={`rounded-lg border p-3 transition-colors ${getBookmarkColorScheme(createColor).surfaceClass} ${getBookmarkColorScheme(createColor).borderClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${getBookmarkColorScheme(createColor).dotClass}`}
                    />
                    <span
                      className={`truncate text-xs font-bold ${getBookmarkColorScheme(createColor).textClass}`}
                    >
                      {createName.trim() || 'New Tag Preview'}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[10px] font-semibold uppercase ${getBookmarkColorScheme(createColor).textClass}`}
                  >
                    {getBookmarkColorScheme(createColor).label}
                  </span>
                </div>
                {createDesc.trim() && (
                  <p className="mt-1 text-[11px] text-[#475569]">
                    {createDesc.trim()}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#14204A]">
                  Tag Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Urgent Mill Hold, Festival Lot"
                  className="w-full rounded-lg border border-[#D8E0EE] bg-white px-3 py-2 text-xs text-[#14204A] placeholder:text-[#94A3B8] focus:border-[#1B2A5E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#14204A]">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={createDesc}
                  onChange={(e) => setCreateDesc(e.target.value)}
                  placeholder="When should staff use this tag?"
                  className="w-full rounded-lg border border-[#D8E0EE] bg-white px-3 py-2 text-xs text-[#14204A] placeholder:text-[#94A3B8] focus:border-[#1B2A5E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#14204A]">
                  Color Scheme
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {BOOKMARK_COLOR_SCHEMES.map((scheme) => {
                    const active = createColor === scheme.key;
                    return (
                      <button
                        key={scheme.key}
                        type="button"
                        onClick={() => setCreateColor(scheme.key)}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-all ${
                          active
                            ? `${scheme.surfaceClass} ${scheme.borderClass} ${scheme.textClass} font-bold`
                            : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`h-3 w-3 shrink-0 rounded-full ${scheme.dotClass}`}
                          />
                          <span className="truncate">{scheme.label}</span>
                        </span>
                        {active && (
                          <Check className={`h-3.5 w-3.5 shrink-0 ${scheme.iconClass}`} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingTag || !createName.trim()}
                className="w-full rounded-lg bg-[#1B2A5E] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#14204A] disabled:opacity-50"
              >
                {creatingTag ? 'Creating Tag...' : 'Create Bookmark Tag'}
              </button>
            </form>
          </div>

          {/* Existing Tags Directory */}
          <div className="lg:col-span-7">
            <div className="rounded-xl border border-[#D8E0EE] bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#14204A]">
                    Configured Tags & Color Schemes
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C6B8A]">
                    Click edit on any tag to adjust its name, color scheme, or description.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#5C6B8A] tabular-nums">
                  {tags.length} tags
                </span>
              </div>

              <div className="space-y-2.5">
                {tags.map((tag) => {
                  const scheme = getBookmarkColorScheme(tag.colorKey);
                  const count = countsByTagId.get(tag.id) || 0;
                  const isEditing = editingTagId === tag.id;
                  const isDeleting = deletingTagId === tag.id;
                  const canEdit = tag.isSystem
                    ? staff
                    : tag.ownerUid === currentUid || staff;
                  const canDelete = tag.isSystem
                    ? adminOrAbove
                    : tag.ownerUid === currentUid || adminOrAbove;

                  if (isEditing) {
                    return (
                      <div
                        key={tag.id}
                        className="rounded-xl border border-[#1B2A5E] bg-[#F8FAFD] p-3.5 space-y-3"
                      >
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            maxLength={40}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="rounded-lg border border-[#D8E0EE] bg-white px-3 py-1.5 text-xs font-semibold text-[#14204A] focus:border-[#1B2A5E] focus:outline-none"
                            placeholder="Tag name"
                          />
                          <input
                            type="text"
                            maxLength={160}
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            className="rounded-lg border border-[#D8E0EE] bg-white px-3 py-1.5 text-xs text-[#14204A] focus:border-[#1B2A5E] focus:outline-none"
                            placeholder="Description (optional)"
                          />
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          {BOOKMARK_COLOR_SCHEMES.map((cs) => {
                            const active = editColor === cs.key;
                            return (
                              <button
                                key={cs.key}
                                type="button"
                                onClick={() => setEditColor(cs.key)}
                                className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium ${
                                  active
                                    ? `${cs.surfaceClass} ${cs.borderClass} ${cs.textClass} font-bold`
                                    : 'border-[#E2E8F0] bg-white text-[#475569]'
                                }`}
                              >
                                <span
                                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${cs.dotClass}`}
                                />
                                <span className="truncate">{cs.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingTagId(null)}
                            className="rounded-lg border border-[#D8E0EE] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingTagEdit || !editName.trim()}
                            onClick={() => handleSaveTagEdit(tag.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#1B2A5E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#14204A] disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {savingTagEdit ? 'Saving...' : 'Save Changes'}
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={tag.id}
                      className={`rounded-xl border p-3.5 transition-colors ${scheme.surfaceClass} ${scheme.borderClass}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-1 h-3 w-3 shrink-0 rounded-full ${scheme.dotClass}`}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-bold ${scheme.textClass}`}
                              >
                                {tag.name}
                              </span>
                              <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums">
                                {count} {count === 1 ? 'order' : 'orders'}
                              </span>
                              <span className="text-[11px] text-[#64748B]">
                                · {scheme.label}
                              </span>
                            </div>
                            {tag.description && (
                              <p className="mt-0.5 text-xs text-[#475569]">
                                {tag.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => startEditTag(tag)}
                              className="rounded-md border border-white/80 bg-white/90 p-1.5 text-[#334155] transition-colors hover:bg-white hover:text-[#14204A]"
                              title="Edit tag name & color scheme"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingTagId(isDeleting ? null : tag.id);
                                setReassignTagId('');
                                setEditingTagId(null);
                              }}
                              className="rounded-md border border-white/80 bg-white/90 p-1.5 text-[#C8102E] transition-colors hover:bg-white"
                              title="Delete tag"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isDeleting && (
                        <div className="mt-3 rounded-lg border border-[#F3C4CE] bg-white p-3 space-y-2.5">
                          <div className="text-xs font-semibold text-[#9E142B]">
                            Delete "{tag.name}"?
                            {count > 0
                              ? ` ${count} bookmarked ${count === 1 ? 'order uses' : 'orders use'} this tag.`
                              : ''}
                          </div>
                          {count > 0 && tags.length > 1 && (
                            <div>
                              <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                                What should happen to its bookmarked orders?
                              </label>
                              <select
                                value={reassignTagId}
                                onChange={(e) => setReassignTagId(e.target.value)}
                                className="w-full rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] px-2.5 py-1.5 text-xs text-[#14204A]"
                              >
                                <option value="">
                                  Remove bookmarks using this tag
                                </option>
                                {tags
                                  .filter((other) => other.id !== tag.id)
                                  .map((other) => (
                                    <option key={other.id} value={other.id}>
                                      Move them to "{other.name}"
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setDeletingTagId(null)}
                              className="rounded-lg border border-[#D8E0EE] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deletingBusy}
                              onClick={() => handleConfirmDeleteTag(tag.id)}
                              className="rounded-lg bg-[#C8102E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#A60D26] disabled:opacity-50"
                            >
                              {deletingBusy ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Order Picker Modal */}
      {showOrderPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-xl overflow-hidden rounded-xl border border-[#D8E0EE] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5EBF5] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#14204A]">
                  Select Sales Order to Bookmark
                </h2>
                <p className="text-xs text-[#5C6B8A]">
                  Pick any order below to assign a color-coded tag and note.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOrderPicker(false)}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#14204A]"
                aria-label="Close picker"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#E5EBF5] px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  type="text"
                  autoFocus
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search by Global SO#, Party SO#, Party name, or Item..."
                  className="w-full rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] py-2 pl-9 pr-3 text-xs text-[#14204A] placeholder:text-[#94A3B8] focus:border-[#1B2A5E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="max-h-[55vh] overflow-y-auto divide-y divide-[#EDF1F8]">
              {pickerOrders.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-[#64748B]">
                  No sales orders match "{pickerSearch}".
                </div>
              ) : (
                pickerOrders.map((order) => {
                  const party = partyById.get(order.partyId);
                  const partyDisplay = party
                    ? getPartyDisplayName(party)
                    : order.partyName;
                  const alreadyMarked = bookmarkedOrderIds.has(order.id);
                  const existing = bookmarkedRows.find(
                    (r) => r.order.id === order.id
                  );

                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => {
                        setShowOrderPicker(false);
                        onOpenBookmarkModal(order);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors hover:bg-[#F8FAFD]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#14204A] tabular-nums">
                            {order.globalOrderNumber}
                          </span>
                          <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                            {order.partyOrderNumber}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${getStatusTextClass(
                              order.status
                            )}`}
                          >
                            {order.status}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-xs font-medium text-[#334155]">
                          {partyDisplay}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {alreadyMarked && existing?.tag ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${existing.scheme.surfaceClass} ${existing.scheme.borderClass} ${existing.scheme.textClass}`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${existing.scheme.dotClass}`}
                            />
                            {existing.tag.name}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#D8E0EE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1B2A5E]">
                            <Bookmark className="h-3 w-3" />
                            Bookmark
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
