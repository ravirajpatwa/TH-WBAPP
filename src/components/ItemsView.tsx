import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Camera,
  CheckCircle2,
  Images,
  Link2,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CatalogItemInput,
  CurrencyCode,
  formatItemBaleSizesSummary,
  formatMoney,
  generateUniqueItemCode,
  getItemStatusTextClass,
  getItemSubQualities,
  getRolePermissions,
  isValidItemCode,
  ITEM_BADGE_PRESETS,
  ITEM_FABRIC_SUGGESTIONS,
  ITEM_GROUP_SUGGESTIONS,
  ITEM_STATUSES,
  ItemCataloguePhoto,
  ItemStatus,
  normalizeItemBadge,
  normalizeItemStatus,
  parseSubQualities,
  serializeSubQualities,
  UNITS,
  UserRole,
  WaitingItemGroup,
} from '../types';
import { BulkCatalogItemInput } from '../services/firestoreService';
import { subscribeDbTopic } from '../services/dbClient';
import {
  fetchAuthenticatedCatalogueItems,
  updateItemCatalogueVisibility,
  type StaffCatalogueItem,
} from '../services/catalogueService';
import { MasterImportModal } from './MasterImportModal';
import { ItemStatusModal } from './ItemStatusModal';
import { ItemBadge } from './ItemBadge';
import { ItemBadgeModal } from './ItemBadgeModal';
import { ItemCatalogueGallery } from './ItemCatalogueGallery';
import { ItemCataloguePhotoDrawer } from './ItemCataloguePhotoDrawer';
import { ShareCatalogueLinkModal } from './ShareCatalogueLinkModal';

interface ItemsViewProps {
  role: UserRole;
  currency: CurrencyCode;
  items: CatalogItem[];
  waitingGroups: WaitingItemGroup[];
  onCreateItem: (input: CatalogItemInput) => Promise<void>;
  onUpdateItem: (itemId: string, updates: CatalogItemInput) => Promise<void>;
  onUpdateItemStatus?: (
    item: CatalogItem,
    nextStatus: ItemStatus,
    reason: string
  ) => Promise<void>;
  onUpdateItemBadge?: (item: CatalogItem, nextBadge: string) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onBulkImportItems: (
    records: BulkCatalogItemInput[]
  ) => Promise<{ created: number; updated: number }>;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
}

export const ItemsView: React.FC<ItemsViewProps> = ({
  role,
  currency,
  items,
  waitingGroups,
  onCreateItem,
  onUpdateItem,
  onUpdateItemStatus,
  onUpdateItemBadge,
  onDeleteItem,
  onBulkImportItems,
  onOpenItemProfile,
}) => {
  const perms = getRolePermissions(role);
  const canChangeStatus = perms.isAdminOrAbove && Boolean(onUpdateItemStatus);
  const canChangeBadge = perms.canManageItems && Boolean(onUpdateItemBadge);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [statusModalItem, setStatusModalItem] = useState<CatalogItem | null>(null);
  const [badgeModalItem, setBadgeModalItem] = useState<CatalogItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Visual Design Catalogue state
  const [viewMode, setViewMode] = useState<'register' | 'catalogue'>('register');
  const [photoDrawerItem, setPhotoDrawerItem] = useState<CatalogItem | null>(null);
  const [shareCatalogueOpen, setShareCatalogueOpen] = useState(false);
  const [catalogueItems, setCatalogueItems] = useState<StaffCatalogueItem[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(false);

  const loadCataloguePhotos = useCallback(async () => {
    setCatalogueLoading(true);
    try {
      const list = await fetchAuthenticatedCatalogueItems({ includeHiddenForStaff: true });
      setCatalogueItems(list);
    } catch {
      // keep existing state on transient error
    } finally {
      setCatalogueLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeDbTopic(
      ['catalogue', 'items'],
      () => fetchAuthenticatedCatalogueItems({ includeHiddenForStaff: true }),
      (list) => {
        setCatalogueItems(list);
        setCatalogueLoading(false);
      },
      () => {
        setCatalogueLoading(false);
      }
    );
    return () => unsub();
  }, [items.length]);

  const photoCountByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const ci of catalogueItems) {
      map.set(ci.id, ci.photos.length);
    }
    return map;
  }, [catalogueItems]);

  const handlePhotosChanged = useCallback(
    (itemId: string, nextPhotos: ItemCataloguePhoto[]) => {
      setCatalogueItems((prev) => {
        const exists = prev.some((it) => it.id === itemId);
        if (!exists) {
          loadCataloguePhotos();
          return prev;
        }
        return prev.map((it) => (it.id === itemId ? { ...it, photos: nextPhotos } : it));
      });
    },
    [loadCataloguePhotos]
  );

  const catalogueSummary = useMemo(() => {
    const visible = items.filter(
      (it) =>
        it.catalogVisible !== false &&
        normalizeItemStatus(it.itemStatus ?? 'Active') !== 'Deactivated'
    );
    const photographed = visible.filter((it) => (photoCountByItemId.get(it.id) || 0) > 0).length;
    return {
      totalVisible: visible.length,
      totalPhotographed: photographed,
    };
  }, [items, photoCountByItemId]);

  // List filters
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [badgeFilter, setBadgeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ItemStatus>('ALL');

  // Item creation / edit form fields
  const [name, setName] = useState(''); // 1. Quality Name
  const [itemCode, setItemCode] = useState(''); // Unique 3-char / 3-digit code
  const [itemCodeTouched, setItemCodeTouched] = useState(false);
  const [unit, setUnit] = useState('Mtr'); // 2. Unit
  const [group, setGroup] = useState(''); // 3. Group
  const [fabrics, setFabrics] = useState(''); // 4. Fabrics (optional)
  const [subQualities, setSubQualities] = useState<string[]>([]); // Optional sub-categories e.g. A1, A2
  const [subQualityDraft, setSubQualityDraft] = useState('');
  const [displayName, setDisplayName] = useState(''); // 5. Display Name
  const [displayNameTouched, setDisplayNameTouched] = useState(false);
  const [itemBadge, setItemBadge] = useState(''); // Optional movement/merchandising badge
  const [defaultRate, setDefaultRate] = useState(''); // Optional commercial rate
  const [baleSizeSmall, setBaleSizeSmall] = useState(''); // Railway - Small - 90 kg limit
  const [baleSizeMedium, setBaleSizeMedium] = useState(''); // Transport/Bus - Medium - 110 kg limit
  const [baleSizeLarge, setBaleSizeLarge] = useState(''); // Truck - Large - 120 kg limit
  const [itemStatus, setItemStatus] = useState<ItemStatus>('Active');
  const [statusReason, setStatusReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  const setFormError = (msg: string) => {
    setError(msg);
    formRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const RESERVED_ITEM_CODES = useMemo(() => new Set(['ITM', 'ITEM', 'SKU']), []);

  const existingCodeSet = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (it.itemCode) set.add(it.itemCode.toUpperCase());
      if (it.sku) set.add(it.sku.toUpperCase());
    }
    return set;
  }, [items]);

  const otherCodeSet = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) {
      if (editing && it.id === editing.id) continue;
      if (it.itemCode) set.add(it.itemCode.toUpperCase());
      if (it.sku) set.add(it.sku.toUpperCase());
    }
    return set;
  }, [items, editing]);

  const cleanCodeInput = useMemo(
    () => itemCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3),
    [itemCode]
  );

  const codeConflictItem = useMemo(() => {
    if (!cleanCodeInput) return null;
    return (
      items.find(
        (it) =>
          it.id !== editing?.id &&
          ((it.itemCode && it.itemCode.trim().toUpperCase() === cleanCodeInput) ||
            (it.sku && it.sku.trim().toUpperCase() === cleanCodeInput))
      ) || null
    );
  }, [items, editing, cleanCodeInput]);

  const originalEditingCode = useMemo(
    () =>
      editing
        ? (editing.itemCode || editing.sku || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 3)
        : '',
    [editing]
  );

  const allGroups = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      const g = (it.group || it.category || '').trim();
      if (g) set.add(g);
    });
    return Array.from(set).sort();
  }, [items]);

  const groupSuggestions = useMemo(() => {
    const set = new Set<string>(ITEM_GROUP_SUGGESTIONS);
    allGroups.forEach((g) => set.add(g));
    return Array.from(set);
  }, [allGroups]);

  const fabricSuggestions = useMemo(() => {
    const set = new Set<string>(ITEM_FABRIC_SUGGESTIONS);
    items.forEach((it) => {
      const f = (it.fabrics || '').trim();
      if (f) set.add(f);
    });
    return Array.from(set);
  }, [items]);

  const statusCounts = useMemo(() => {
    let active = 0;
    let onHold = 0;
    let deactivated = 0;
    for (const it of items) {
      const st = normalizeItemStatus(it.itemStatus ?? (it.catalogVisible === false ? 'Deactivated' : 'Active'));
      if (st === 'Booking on Hold') onHold++;
      else if (st === 'Deactivated') deactivated++;
      else active++;
    }
    return {
      ALL: items.length,
      Active: active,
      'Booking on Hold': onHold,
      Deactivated: deactivated,
    };
  }, [items]);

  const allBadges = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      const b = normalizeItemBadge(it.itemBadge);
      if (b) set.add(b);
    });
    return Array.from(set).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const itGroup = (it.group || it.category || '').trim();
      if (groupFilter !== 'ALL' && itGroup !== groupFilter) return false;
      const itBadge = normalizeItemBadge(it.itemBadge);
      if (badgeFilter === '__ANY_BADGE__' && !itBadge) return false;
      if (badgeFilter === '__NO_BADGE__' && itBadge) return false;
      if (
        badgeFilter !== 'ALL' &&
        badgeFilter !== '__ANY_BADGE__' &&
        badgeFilter !== '__NO_BADGE__' &&
        itBadge.toLowerCase() !== badgeFilter.toLowerCase()
      ) {
        return false;
      }
      const st = normalizeItemStatus(
        it.itemStatus ?? (it.catalogVisible === false ? 'Deactivated' : 'Active')
      );
      if (statusFilter !== 'ALL' && st !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        it.itemCode || it.sku,
        it.sku,
        it.name,
        it.displayName || '',
        itBadge,
        itGroup,
        getItemSubQualities(it).join(' '),
        it.fabrics || '',
        it.unit,
        st,
        it.statusReason || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, groupFilter, badgeFilter, statusFilter]);

  function openNew() {
    setEditing(null);
    setName('');
    setItemCode(generateUniqueItemCode(existingCodeSet, ''));
    setItemCodeTouched(false);
    setUnit('Mtr');
    setGroup('');
    setFabrics('');
    setSubQualities([]);
    setSubQualityDraft('');
    setDisplayName('');
    setDisplayNameTouched(false);
    setItemBadge('');
    setDefaultRate('');
    setBaleSizeSmall('');
    setBaleSizeMedium('');
    setBaleSizeLarge('');
    setItemStatus('Active');
    setStatusReason('');
    setError(null);
    setDrawerOpen(true);
  }

  function openEdit(item: CatalogItem, focusCode = false) {
    setEditing(item);
    setName(item.name);
    const currentCode = (item.itemCode || item.sku || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3);
    setItemCode(currentCode);
    setItemCodeTouched(true);
    setUnit(item.unit || 'Mtr');
    setGroup(item.group || item.category || '');
    setFabrics(item.fabrics || '');
    setSubQualities(getItemSubQualities(item));
    setSubQualityDraft('');
    setDisplayName(item.displayName || item.name);
    setDisplayNameTouched(
      Boolean(item.displayName && item.displayName.trim() !== item.name.trim())
    );
    setItemBadge(normalizeItemBadge(item.itemBadge));
    setDefaultRate(item.defaultRate > 0 ? String(item.defaultRate) : '');
    setBaleSizeSmall(
      Number(item.baleSizeSmall || 0) > 0 ? String(item.baleSizeSmall) : ''
    );
    setBaleSizeMedium(
      Number(item.baleSizeMedium || 0) > 0 ? String(item.baleSizeMedium) : ''
    );
    setBaleSizeLarge(
      Number(item.baleSizeLarge || 0) > 0 ? String(item.baleSizeLarge) : ''
    );
    setItemStatus(
      normalizeItemStatus(
        item.itemStatus ?? (item.catalogVisible === false ? 'Deactivated' : 'Active')
      )
    );
    setStatusReason(item.statusReason || '');
    setError(null);
    setDrawerOpen(true);
    if (focusCode) {
      window.setTimeout(() => {
        codeInputRef.current?.focus();
        codeInputRef.current?.select();
      }, 60);
    }
  }

  function handleQualityNameChange(nextVal: string) {
    const prevLeadChar = (name.toUpperCase().replace(/[^A-Z]/g, '')[0] || '');
    const nextLeadChar = (nextVal.toUpperCase().replace(/[^A-Z]/g, '')[0] || '');
    setName(nextVal);
    if (!displayNameTouched) {
      setDisplayName(nextVal);
    }
    if (!editing && !itemCodeTouched && (nextLeadChar !== prevLeadChar || !itemCode)) {
      setItemCode(generateUniqueItemCode(existingCodeSet, nextVal));
    }
  }

  function handleRegenerateItemCode() {
    const blocked = new Set<string>([...otherCodeSet, ...RESERVED_ITEM_CODES]);
    if (cleanCodeInput) blocked.add(cleanCodeInput);
    const nextCode = generateUniqueItemCode(blocked, name);
    setItemCode(nextCode);
    setItemCodeTouched(true);
  }

  function commitSubQualityDraft(raw?: string) {
    const text = (raw ?? subQualityDraft).trim();
    if (!text) return;
    const incoming = parseSubQualities(text);
    if (incoming.length === 0) {
      setSubQualityDraft('');
      return;
    }
    setSubQualities((prev) => parseSubQualities([...prev, ...incoming]));
    setSubQualityDraft('');
  }

  function removeSubQualityTag(label: string) {
    setSubQualities((prev) => prev.filter((s) => s !== label));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanGroup = group.trim();
    const cleanFabrics = fabrics.trim();
    const cleanDisplayName = (displayName.trim() || cleanName).slice(0, 160);
    const cleanBadge = normalizeItemBadge(itemBadge);

    if (!cleanName) {
      setFormError('1. Quality Name is required.');
      return;
    }
    if (!isValidItemCode(cleanCodeInput)) {
      setFormError(
        'Unique 3-character item code is required (digits 0–9 or letters A–Z, e.g. 101 or B72).'
      );
      return;
    }
    if (RESERVED_ITEM_CODES.has(cleanCodeInput)) {
      setFormError(
        `Code "${cleanCodeInput}" is reserved. Please choose a unique 3-character code.`
      );
      return;
    }
    if (codeConflictItem) {
      setFormError(
        `Item code "${cleanCodeInput}" is already assigned to "${codeConflictItem.name}". Choose a unique 3-character code.`
      );
      return;
    }
    if (!cleanGroup) {
      setFormError('3. Group is required.');
      return;
    }

    const internalCode = cleanCodeInput;
    const finalSubQualities = parseSubQualities([
      ...subQualities,
      ...parseSubQualities(subQualityDraft),
    ]);

    setSaving(true);
    try {
      const payload: CatalogItemInput = {
        itemCode: internalCode,
        sku: internalCode,
        name: cleanName,
        displayName: cleanDisplayName,
        itemBadge: cleanBadge,
        unit: unit.trim() || 'Mtr',
        group: cleanGroup,
        subGroup: serializeSubQualities(finalSubQualities),
        subQualities: finalSubQualities,
        fabrics: cleanFabrics,
        gsm: editing?.gsm || '',
        defaultRate: Math.max(0, Number(defaultRate) || 0),
        baleSizeSmall: Math.max(0, Number(baleSizeSmall) || 0),
        baleSizeMedium: Math.max(0, Number(baleSizeMedium) || 0),
        baleSizeLarge: Math.max(0, Number(baleSizeLarge) || 0),
        ...(perms.isAdminOrAbove
          ? {
              itemStatus,
              statusReason:
                itemStatus === 'Active' ? '' : statusReason.trim().slice(0, 240),
            }
          : {}),
      };
      if (editing) {
        await onUpdateItem(editing.id, payload);
      } else {
        await onCreateItem(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Mode Switcher: Item Register vs Visual Design Catalogue + Share Link */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#141923]/8 pb-3">
        <div
          className="inline-flex items-center gap-1 rounded-lg border border-[#141923]/10 bg-[#EDF1F8] p-1"
          role="tablist"
          aria-label="Items module view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'register'}
            onClick={() => setViewMode('register')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'register'
                ? 'bg-white text-[#141923] shadow-sm'
                : 'text-[#596273] hover:text-[#141923]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            Item Register
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'catalogue'}
            onClick={() => setViewMode('catalogue')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === 'catalogue'
                ? 'bg-white text-[#141923] shadow-sm'
                : 'text-[#596273] hover:text-[#141923]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 text-[#B81D38]" />
            Design Catalogue
            <span className="font-mono text-[11px] tabular-nums text-[#596273]">
              ({catalogueSummary.totalPhotographed})
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {perms.canManageItems && (
            <button
              type="button"
              onClick={() => setShareCatalogueOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B81D38]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#B81D38] transition-colors hover:bg-[#B81D38]/5"
            >
              <Link2 className="h-3.5 w-3.5" />
              Share Catalogue Link
            </button>
          )}
          {viewMode === 'catalogue' && perms.canManageItems && (
            <button
              type="button"
              onClick={openNew}
              className="btn-primary min-h-[34px] px-3.5 py-1.5 text-xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Item
            </button>
          )}
        </div>
      </div>

      {viewMode === 'catalogue' ? (
        <ItemCatalogueGallery
          items={catalogueItems}
          loading={catalogueLoading}
          mode="staff"
          canManage={perms.canManageItems}
          onManagePhotos={(itemId) => {
            const target = items.find((it) => it.id === itemId);
            if (target) setPhotoDrawerItem(target);
          }}
        />
      ) : (
        <>
          {/* Toolbar: Search, Group Filter & Action CTAs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[180px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search quality, badge, group, fabric..."
              className="arcline-input w-full min-h-[38px] sm:min-h-0 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>

          {allGroups.length > 0 && (
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              aria-label="Filter items by group"
              className="arcline-input w-full sm:w-auto min-h-[38px] sm:min-h-0 px-2.5 py-1.5 text-xs text-[#2D3B63] sm:max-w-[190px]"
            >
              <option value="ALL">All Groups ({items.length})</option>
              {allGroups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}

          {allBadges.length > 0 && (
            <select
              value={badgeFilter}
              onChange={(e) => setBadgeFilter(e.target.value)}
              aria-label="Filter items by badge"
              className="arcline-input w-full sm:w-auto min-h-[38px] sm:min-h-0 px-2.5 py-1.5 text-xs text-[#2D3B63] sm:max-w-[190px]"
            >
              <option value="ALL">All Badges</option>
              <option value="__ANY_BADGE__">With Any Badge</option>
              <option value="__NO_BADGE__">No Badge</option>
              {allBadges.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}
        </div>

        {perms.canManageItems ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="btn-secondary min-h-[38px] sm:min-h-0 px-3 py-1.5 text-xs shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#C8102E]" />
              Import XLS / JSON
            </button>
            <button
              type="button"
              onClick={openNew}
              className="btn-primary min-h-[38px] sm:min-h-0 px-3.5 py-1.5 text-xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Item
            </button>
          </div>
        ) : (
          <div className="text-xs text-[#5C6B8A]">
            Read-only catalog · Contact Admin to edit qualities
          </div>
        )}
      </div>

      {/* Segmented Availability Status Filter */}
      {items.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF1F8] border border-[#D8E0EE] rounded-lg w-fit"
          role="tablist"
          aria-label="Filter items by availability status"
        >
          {(['ALL', ...ITEM_STATUSES] as const).map((tab) => {
            const active = statusFilter === tab;
            const label = tab === 'ALL' ? 'All Items' : tab;
            const count = statusCounts[tab];
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-[#14204A] shadow-sm'
                    : 'text-[#44537A] hover:text-[#14204A]'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    active ? 'text-[#1B2A5E]' : 'text-[#5C6B8A]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Arcline Catalog Table */}
      <div className="arcline-surface overflow-hidden">
        {items.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <div className="text-sm font-semibold text-[#14204A]">
              No catalog items added yet
            </div>
            <p className="text-xs text-[#5C6B8A] max-w-md mx-auto leading-relaxed">
              Create qualities with Unit, Group, optional Fabrics, and Display Name.
            </p>
            {perms.canManageItems && (
              <button
                type="button"
                onClick={openNew}
                className="btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Item
              </button>
            )}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <div className="text-xs text-[#5C6B8A]">
              No items match your search, group, or status filter.
            </div>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setGroupFilter('ALL');
                setBadgeFilter('ALL');
                setStatusFilter('ALL');
              }}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Catalog Card List */}
            <div className="md:hidden divide-y divide-[#E8EEF7]">
              {filteredItems.map((item) => {
                const code = (item.itemCode || item.sku || '').trim();
                const isGenericCode =
                  !code || code.toUpperCase() === 'ITM' || code.toUpperCase() === 'ITEM';
                const itemGroup = item.group || item.category || '—';
                const waiting = waitingGroups.find(
                  (g) =>
                    (g.itemId && g.itemId === item.id) ||
                    g.itemName.trim().toLowerCase() === item.name.trim().toLowerCase() ||
                    (!isGenericCode && (g.sku === item.sku || g.sku === code))
                );
                const showSeparateDisplay =
                  item.displayName &&
                  item.displayName.trim() !== '' &&
                  item.displayName.trim() !== item.name.trim();
                const currentItemStatus = normalizeItemStatus(
                  item.itemStatus ?? (item.catalogVisible === false ? 'Deactivated' : 'Active')
                );
                const isDeactivated = currentItemStatus === 'Deactivated';
                const isOnHold = currentItemStatus === 'Booking on Hold';

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 space-y-2.5 ${isDeactivated ? 'bg-[#FAFBFD]' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5C6B8A]">
                          {!isGenericCode && code && (
                            <>
                              <span className="font-mono font-semibold text-[#1B2A5E] tracking-wider tabular-nums">
                                {code}
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="truncate">{itemGroup}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${getItemStatusTextClass(currentItemStatus)}`}>
                            {currentItemStatus}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {onOpenItemProfile ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenItemProfile({
                                  itemId: item.id,
                                  itemName: item.name,
                                  sku: code,
                                });
                              }}
                              title={`Open ${item.name} item profile`}
                              className={`text-sm font-semibold hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer ${
                                isDeactivated ? 'text-[#5C6B8A] line-through' : 'text-[#14204A]'
                              }`}
                            >
                              {item.name}
                            </button>
                          ) : (
                            <div
                              className={`text-sm font-semibold ${
                                isDeactivated ? 'text-[#5C6B8A] line-through' : 'text-[#14204A]'
                              }`}
                            >
                              {item.name}
                            </div>
                          )}
                          <ItemBadge badge={item.itemBadge} />
                        </div>
                        {showSeparateDisplay && (
                          <div className="text-[11px] text-[#5C6B8A]">
                            Display: {item.displayName}
                          </div>
                        )}
                        {(() => {
                          const subs = getItemSubQualities(item);
                          return subs.length > 0 ? (
                            <div className="text-[11px] text-[#44537A] mt-0.5">
                              Sub-Qualities:{' '}
                              <span className="font-mono text-[#1B2A5E]">
                                {subs.join(', ')}
                              </span>
                            </div>
                          ) : null;
                        })()}
                        {(isOnHold || isDeactivated) && item.statusReason && (
                          <div
                            className={`text-[11px] mt-1 ${
                              isOnHold ? 'text-amber-700' : 'text-rose-700'
                            }`}
                          >
                            Note: {item.statusReason}
                          </div>
                        )}
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-semibold text-[#14204A]">
                          {item.defaultRate > 0
                            ? `${formatMoney(item.defaultRate, currency)} / ${item.unit}`
                            : item.unit}
                        </div>
                        <div className="text-[11px] mt-0.5">
                          {waiting ? (
                            (() => {
                              const fallbackBaleSize =
                                Number(item.baleSizeMedium || 0) ||
                                Number(item.baleSizeLarge || 0) ||
                                Number(item.baleSizeSmall || 0);
                              const waitingBales =
                                Number(waiting.totalPendingBales || 0) > 0
                                  ? Math.round(Number(waiting.totalPendingBales) * 100) / 100
                                  : fallbackBaleSize > 0
                                    ? Math.round((waiting.totalPendingQty / fallbackBaleSize) * 100) / 100
                                    : 0;
                              return (
                                <div>
                                  <span className="font-semibold text-amber-700">
                                    {waiting.totalPendingQty.toLocaleString()} {item.unit} waiting
                                  </span>
                                  {waitingBales > 0 && (
                                    <div className="text-[10px] text-[#5C6B8A] mt-0.5">
                                      {waitingBales.toLocaleString('en-IN', {
                                        maximumFractionDigits: 2,
                                      })}{' '}
                                      {waitingBales === 1 ? 'Bale' : 'Bales'}
                                    </div>
                                  )}
                                </div>
                              );
                            })()
                          ) : (
                            <span className="text-[#8A96B3]">0 waiting</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {(() => {
                      const baleSummary = formatItemBaleSizesSummary(item);
                      return baleSummary ? (
                        <div className="text-[11px] font-mono tabular-nums text-[#44537A]">
                          Bale ({item.unit}):{' '}
                          <span className="font-medium text-[#14204A]">{baleSummary}</span>
                        </div>
                      ) : null;
                    })()}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1EFE9]">
                      <span className="text-[11px] text-[#44537A] truncate">
                        {item.fabrics ? `Fabrics: ${item.fabrics}` : `Unit: ${item.unit}`}
                      </span>
                      {perms.canManageItems && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPhotoDrawerItem(item)}
                            className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs"
                          >
                            <Camera className="w-3 h-3 text-[#B81D38]" />
                            Photos
                            {(photoCountByItemId.get(item.id) || 0) > 0 && (
                              <span className="font-mono text-[10px] tabular-nums">
                                ({photoCountByItemId.get(item.id)})
                              </span>
                            )}
                          </button>
                          {canChangeBadge && (
                            <button
                              type="button"
                              onClick={() => setBadgeModalItem(item)}
                              className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs"
                            >
                              <Tag className="w-3 h-3 text-[#C8102E]" />
                              Badge
                            </button>
                          )}
                          {canChangeStatus && (
                            <button
                              type="button"
                              onClick={() => setStatusModalItem(item)}
                              className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs"
                            >
                              <SlidersHorizontal className="w-3 h-3 text-[#5C6B8A]" />
                              Status
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="btn-secondary min-h-[36px] px-2.5 py-1 text-xs"
                          >
                            <Pencil className="w-3 h-3 text-[#5C6B8A]" />
                            Edit
                          </button>
                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteItem(item.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="min-h-[36px] px-2.5 py-1 text-[11px] font-medium bg-rose-600 hover:bg-rose-700 text-white rounded"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-2 py-1 text-[11px] text-slate-600 border border-slate-300 rounded"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="btn-danger min-h-[36px] min-w-[36px] p-1.5"
                              aria-label={`Delete ${item.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Catalog Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] uppercase tracking-wider text-[#5C6B8A] font-medium">
                    <th className="py-3 px-4">Code &amp; Quality Name</th>
                    <th className="py-3 px-3">Group</th>
                    <th className="py-3 px-3">Availability</th>
                    <th className="py-3 px-3">Fabrics</th>
                    <th className="py-3 px-3 whitespace-nowrap">Bale Size (S / M / L)</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Unit / Rate</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Live Waiting / Bales</th>
                    {perms.canManageItems && (
                      <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F3F7]">
                  {filteredItems.map((item) => {
                    const code = (item.itemCode || item.sku || '').trim();
                    const isGenericCode =
                      !code || code.toUpperCase() === 'ITM' || code.toUpperCase() === 'ITEM';
                    const itemGroup = item.group || item.category || '—';
                    const waiting = waitingGroups.find(
                      (g) =>
                        (g.itemId && g.itemId === item.id) ||
                        g.itemName.trim().toLowerCase() === item.name.trim().toLowerCase() ||
                        (!isGenericCode && (g.sku === item.sku || g.sku === code))
                    );
                    const showSeparateDisplay =
                      item.displayName &&
                      item.displayName.trim() !== '' &&
                      item.displayName.trim() !== item.name.trim();
                    const baleSummary = formatItemBaleSizesSummary(item);
                    const currentItemStatus = normalizeItemStatus(
                      item.itemStatus ?? (item.catalogVisible === false ? 'Deactivated' : 'Active')
                    );
                    const isDeactivated = currentItemStatus === 'Deactivated';
                    const isOnHold = currentItemStatus === 'Booking on Hold';

                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-[#F6F9FE] transition-colors align-top ${
                          isDeactivated ? 'bg-[#FAFBFD]' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-2">
                            {perms.canManageItems ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEdit(item, true);
                                }}
                                title={
                                  !isGenericCode && code
                                    ? `Unique 3-character code: ${code} — click to edit`
                                    : 'No unique 3-character code assigned — click to assign'
                                }
                                className={
                                  !isGenericCode && code
                                    ? 'inline-flex items-center justify-center min-w-[38px] px-1.5 py-0.5 rounded-[4px] border border-[#D8E0EE] bg-[#F8FAFD] hover:border-[#1B2A5E] hover:bg-[#EBF0FA] font-mono text-[11px] font-semibold tracking-wider text-[#1B2A5E] tabular-nums shrink-0 transition-colors cursor-pointer'
                                    : 'inline-flex items-center justify-center min-w-[38px] px-1.5 py-0.5 rounded-[4px] border border-dashed border-amber-300 bg-amber-50 hover:border-amber-500 font-mono text-[10px] font-medium text-amber-700 shrink-0 transition-colors cursor-pointer'
                                }
                              >
                                {!isGenericCode && code ? code : '---'}
                              </button>
                            ) : !isGenericCode && code ? (
                              <span
                                title={`Unique 3-character code: ${code}`}
                                className="inline-flex items-center justify-center min-w-[38px] px-1.5 py-0.5 rounded-[4px] border border-[#D8E0EE] bg-[#F8FAFD] font-mono text-[11px] font-semibold tracking-wider text-[#1B2A5E] tabular-nums shrink-0"
                              >
                                {code}
                              </span>
                            ) : (
                              <span
                                title="No unique 3-character code assigned"
                                className="inline-flex items-center justify-center min-w-[38px] px-1.5 py-0.5 rounded-[4px] border border-dashed border-amber-300 bg-amber-50 font-mono text-[10px] font-medium text-amber-700 shrink-0"
                              >
                                ---
                              </span>
                            )}
                            {onOpenItemProfile ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenItemProfile({
                                    itemId: item.id,
                                    itemName: item.name,
                                    sku: code,
                                  });
                                }}
                                title={`Open ${item.name} item profile`}
                                className={`font-medium hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer ${
                                  isDeactivated ? 'text-[#5C6B8A] line-through' : 'text-[#14204A]'
                                }`}
                              >
                                {item.name}
                              </button>
                            ) : (
                              <div
                                className={`font-medium ${
                                  isDeactivated ? 'text-[#5C6B8A] line-through' : 'text-[#14204A]'
                                }`}
                              >
                                {item.name}
                              </div>
                            )}
                            <ItemBadge badge={item.itemBadge} />
                          </div>
                          {showSeparateDisplay && (
                            <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                              Display: {item.displayName}
                            </div>
                          )}
                          {(() => {
                            const subs = getItemSubQualities(item);
                            return subs.length > 0 ? (
                              <div className="text-[11px] text-[#44537A] mt-0.5">
                                Sub-Qualities:{' '}
                                <span className="font-mono text-[#1B2A5E]">
                                  {subs.join(', ')}
                                </span>
                              </div>
                            ) : null;
                          })()}
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="text-[#14204A] font-medium">{itemGroup}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div
                            className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${getItemStatusTextClass(
                              currentItemStatus
                            )}`}
                          >
                            {isOnHold ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            ) : isDeactivated ? (
                              <Ban className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{currentItemStatus}</span>
                          </div>
                          {(isOnHold || isDeactivated) && item.statusReason && (
                            <div
                              className="text-[11px] text-[#5C6B8A] mt-0.5 max-w-[200px] truncate"
                              title={item.statusReason}
                            >
                              {item.statusReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-[#44537A]">
                          {item.fabrics || (
                            <span className="text-[#8A96B3]">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          {baleSummary ? (
                            <div>
                              <div className="text-[#14204A] font-medium">{baleSummary}</div>
                              <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                {item.unit} / bale
                              </div>
                            </div>
                          ) : (
                            <span className="text-[#8A96B3]">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="text-[#14204A] font-medium">{item.unit}</div>
                          {item.defaultRate > 0 && (
                            <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                              {formatMoney(item.defaultRate, currency)} / {item.unit}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {waiting ? (
                            (() => {
                              const fallbackBaleSize =
                                Number(item.baleSizeMedium || 0) ||
                                Number(item.baleSizeLarge || 0) ||
                                Number(item.baleSizeSmall || 0);
                              const waitingBales =
                                Number(waiting.totalPendingBales || 0) > 0
                                  ? Math.round(Number(waiting.totalPendingBales) * 100) / 100
                                  : fallbackBaleSize > 0
                                    ? Math.round((waiting.totalPendingQty / fallbackBaleSize) * 100) / 100
                                    : 0;
                              return (
                                <>
                                  <span className="font-semibold text-amber-700">
                                    {waiting.totalPendingQty.toLocaleString()} {item.unit}
                                  </span>
                                  <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                    {waitingBales > 0 ? (
                                      <>
                                        {waitingBales.toLocaleString('en-IN', {
                                          maximumFractionDigits: 2,
                                        })}{' '}
                                        {waitingBales === 1 ? 'Bale' : 'Bales'}
                                      </>
                                    ) : (
                                      <span className="text-[#8A96B3]">— Bales</span>
                                    )}
                                  </div>
                                </>
                              );
                            })()
                          ) : (
                            <span className="text-[#8A96B3]">0</span>
                          )}
                        </td>
                        {perms.canManageItems && (
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPhotoDrawerItem(item)}
                                title="Upload design catalogue photos and captions"
                                className="btn-secondary px-2.5 py-1 text-xs"
                              >
                                <Images className="w-3 h-3 text-[#B81D38]" />
                                Photos
                                {(photoCountByItemId.get(item.id) || 0) > 0 && (
                                  <span className="font-mono text-[10px] tabular-nums text-[#596273]">
                                    ({photoCountByItemId.get(item.id)})
                                  </span>
                                )}
                              </button>
                              {canChangeBadge && (
                                <button
                                  type="button"
                                  onClick={() => setBadgeModalItem(item)}
                                  title="Assign or change item badge (Hottest Selling, Turtle Movement, In Momentum)"
                                  className="btn-secondary px-2.5 py-1 text-xs"
                                >
                                  <Tag className="w-3 h-3 text-[#C8102E]" />
                                  Badge
                                </button>
                              )}
                              {canChangeStatus && (
                                <button
                                  type="button"
                                  onClick={() => setStatusModalItem(item)}
                                  title="Set Active, Booking on Hold, or Deactivated"
                                  className="btn-secondary px-2.5 py-1 text-xs"
                                >
                                  <SlidersHorizontal className="w-3 h-3 text-[#5C6B8A]" />
                                  Status
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="btn-secondary px-2.5 py-1 text-xs"
                              >
                                <Pencil className="w-3 h-3 text-[#5C6B8A]" />
                                Edit
                              </button>
                              {confirmDeleteId === item.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onDeleteItem(item.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="px-2 py-1 text-[11px] font-medium bg-rose-600 hover:bg-rose-700 text-white rounded"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-1 text-[11px] text-slate-600 border border-slate-300 rounded"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  className="btn-danger p-1.5"
                                  aria-label={`Delete ${item.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
          </>
        )}
      </div>
        </>
      )}

      {/* New / Edit Item Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full max-w-lg bg-white h-full border-l border-[#D8E0EE] flex flex-col shadow-xl">
            {/* Drawer Header */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#14204A] tracking-tight">
                  {editing ? 'Edit Catalog Item' : 'New Catalog Item'}
                </h3>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  Configure quality details, unit, group, fabrics, and bale packing sizes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close item drawer"
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 -mr-1.5 sm:mr-0 inline-flex items-center justify-center p-1.5 text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EAECF0] rounded-lg shrink-0"
              >
                <X className="w-5 h-5 sm:w-4 sm:h-4" />
              </button>
            </div>

            {/* Form Body */}
            <form
              ref={formRef}
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs"
            >
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700">
                  {error}
                </div>
              )}

              {/* 1. Quality Name & Unique 3-Char Code */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_168px] gap-3.5 items-start">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    1. Quality Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={name}
                    onChange={(e) => handleQualityNameChange(e.target.value)}
                    placeholder="e.g. 60s Cambric Cotton Poplin"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    Unique 3-Digit Code <span className="text-rose-600">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={codeInputRef}
                      type="text"
                      required
                      minLength={3}
                      maxLength={3}
                      value={itemCode}
                      onChange={(e) => {
                        const sanitized = e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 3);
                        setItemCode(sanitized);
                        setItemCodeTouched(true);
                      }}
                      placeholder="101"
                      aria-label="Unique 3-character item code"
                      className={`arcline-input w-full px-2.5 py-2 text-xs font-mono font-semibold uppercase tracking-[0.2em] text-center tabular-nums ${
                        codeConflictItem || RESERVED_ITEM_CODES.has(cleanCodeInput)
                          ? 'border-rose-400 focus:border-rose-500 text-rose-700'
                          : isValidItemCode(cleanCodeInput)
                            ? 'text-[#14204A]'
                            : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleRegenerateItemCode}
                      title="Auto-generate a unique 3-character code"
                      className="btn-secondary px-2 py-2 text-[11px] shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#5C6B8A]" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Live 3-Char Code Validation Feedback */}
              <div className="-mt-2 text-[11px]">
                {codeConflictItem ? (
                  <p className="text-rose-600 font-medium">
                    Code <span className="font-mono font-semibold">{cleanCodeInput}</span> is already used by{' '}
                    <span className="font-semibold">{codeConflictItem.name}</span>.
                  </p>
                ) : RESERVED_ITEM_CODES.has(cleanCodeInput) ? (
                  <p className="text-rose-600 font-medium">
                    Code <span className="font-mono font-semibold">{cleanCodeInput}</span> is reserved — choose another 3-character code.
                  </p>
                ) : !isValidItemCode(cleanCodeInput) ? (
                  <p className="text-[#5C6B8A]">
                    Enter exactly 3 digits or letters (0–9, A–Z), e.g.{' '}
                    <span className="font-mono font-semibold text-[#1B2A5E]">101</span> or{' '}
                    <span className="font-mono font-semibold text-[#1B2A5E]">B72</span>.
                  </p>
                ) : editing && cleanCodeInput === originalEditingCode ? (
                  <p className="text-[#5C6B8A]">
                    Current unique code: <span className="font-mono font-semibold text-[#1B2A5E]">{cleanCodeInput}</span> — type any new 3-character code to change it.
                  </p>
                ) : (
                  <p className="text-emerald-700 font-medium">
                    Unique code <span className="font-mono font-semibold">{cleanCodeInput}</span> is available.
                  </p>
                )}
              </div>

              {/* 2. Unit & 3. Group */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    2. Unit <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="arcline-input w-full px-3 py-2 text-xs"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    3. Group <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    list="item-group-suggestions"
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    placeholder="e.g. Cotton Handloom"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                  <datalist id="item-group-suggestions">
                    {groupSuggestions.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* 4. Fabrics (optional) */}
              <div>
                <label className="block font-medium text-[#2D3B63] mb-1">
                  4. Fabrics <span className="font-normal text-[#8792A4]">(Optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={120}
                  list="item-fabric-suggestions"
                  value={fabrics}
                  onChange={(e) => setFabrics(e.target.value)}
                  placeholder="e.g. 100% Pure Cotton"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
                <datalist id="item-fabric-suggestions">
                  {fabricSuggestions.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>

              {/* 5. Display Name */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-[#2D3B63]">
                    5. Display Name
                  </label>
                  <span className="text-[11px] text-[#8792A4]">
                    {displayNameTouched ? 'Custom display name' : 'Auto-synced from Quality Name'}
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={160}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setDisplayNameTouched(e.target.value.trim() !== name.trim());
                  }}
                  placeholder="Customer-facing name for orders & packing slips"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
              </div>

              {/* Sub-Qualities / Sub-Categories (Optional) */}
              <div className="pt-3 border-t border-[#E8EEF7] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="item-drawer-sub-qualities"
                    className="font-medium text-[#2D3B63]"
                  >
                    Sub-Qualities / Sub-Categories{' '}
                    <span className="font-normal text-[#8792A4]">(Optional)</span>
                  </label>
                  {subQualities.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubQualities([]);
                        setSubQualityDraft('');
                      }}
                      className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="item-drawer-sub-qualities"
                    type="text"
                    maxLength={160}
                    value={subQualityDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.includes(',')) {
                        commitSubQualityDraft(val);
                      } else {
                        setSubQualityDraft(val);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitSubQualityDraft();
                      }
                    }}
                    placeholder="e.g. A1, A2, A3 (press Enter or comma to add)"
                    className="arcline-input flex-1 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => commitSubQualityDraft()}
                    disabled={!subQualityDraft.trim()}
                    className="btn-secondary px-3 py-2 text-xs shrink-0 disabled:opacity-45"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#C8102E]" />
                    Add
                  </button>
                </div>
                {subQualities.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {subQualities.map((sq) => (
                      <span
                        key={sq}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-[#C6D2E6] bg-[#F4F7FC] text-[#14204A] font-mono text-[11px] font-medium"
                      >
                        <span>{sq}</span>
                        <button
                          type="button"
                          onClick={() => removeSubQualityTag(sq)}
                          aria-label={`Remove sub-quality ${sq}`}
                          className="text-[#5C6B8A] hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-[#5C6B8A]">
                  Define sub-categories under this quality (e.g. <span className="font-mono text-[#1B2A5E]">A1</span>, <span className="font-mono text-[#1B2A5E]">A2</span>) for one-click selection in Sales Orders &amp; Purchase Orders.
                </p>
              </div>

              {/* Item Name Badge (Optional) */}
              <div className="pt-3 border-t border-[#E8EEF7] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="item-drawer-badge"
                    className="font-medium text-[#2D3B63]"
                  >
                    Item Name Badge{' '}
                    <span className="font-normal text-[#8792A4]">(Optional)</span>
                  </label>
                  {normalizeItemBadge(itemBadge) && (
                    <button
                      type="button"
                      onClick={() => setItemBadge('')}
                      className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ITEM_BADGE_PRESETS.map((preset) => {
                    const selected =
                      normalizeItemBadge(itemBadge).toLowerCase() ===
                      preset.label.toLowerCase();
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setItemBadge(selected ? '' : preset.label)
                        }
                        className={`px-2 py-1 rounded-[4px] border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'border-[#1B2A5E] bg-[#1B2A5E] text-white'
                            : 'border-[#D8E0EE] bg-white text-[#2D3B63] hover:bg-[#F4F7FC]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  id="item-drawer-badge"
                  type="text"
                  maxLength={48}
                  value={itemBadge}
                  onChange={(e) => setItemBadge(e.target.value)}
                  placeholder="e.g. Hottest Selling, Turtle Movement, In Momentum (or custom)"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
                {(name.trim() || normalizeItemBadge(itemBadge)) && (
                  <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#F8FAFD] border border-[#E8EEF7] text-[11px] text-[#5C6B8A]">
                    <span>Preview:</span>
                    <span className="font-semibold text-[#14204A]">
                      {displayName.trim() || name.trim() || 'Quality Name'}
                    </span>
                    <ItemBadge badge={itemBadge} />
                  </div>
                )}
              </div>

              {/* 6. Bale Packing Size by Mode of Transport */}
              <div className="pt-3 border-t border-[#E8EEF7] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium text-[#2D3B63]">
                    6. Bale Packing Size by Mode of Transport{' '}
                    <span className="font-normal text-[#8792A4]">({unit} per bale)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBaleSizeSmall('70');
                      setBaleSizeMedium('80');
                      setBaleSizeLarge('100');
                    }}
                    className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Use 70 / 80 / 100
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="item-bale-small"
                      className="block font-medium text-[#14204A] mb-0.5"
                    >
                      Railways · Small
                    </label>
                    <div className="text-[11px] text-[#5C6B8A] mb-1.5">
                      90 kg limit ({unit}/bale)
                    </div>
                    <input
                      id="item-bale-small"
                      type="number"
                      min={0}
                      step="any"
                      value={baleSizeSmall}
                      onChange={(e) => setBaleSizeSmall(e.target.value)}
                      placeholder={`e.g. 70 ${unit}`}
                      className="arcline-input w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="item-bale-medium"
                      className="block font-medium text-[#14204A] mb-0.5"
                    >
                      Transport/Bus · Medium
                    </label>
                    <div className="text-[11px] text-[#5C6B8A] mb-1.5">
                      110 kg limit ({unit}/bale)
                    </div>
                    <input
                      id="item-bale-medium"
                      type="number"
                      min={0}
                      step="any"
                      value={baleSizeMedium}
                      onChange={(e) => setBaleSizeMedium(e.target.value)}
                      placeholder={`e.g. 80 ${unit}`}
                      className="arcline-input w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="item-bale-large"
                      className="block font-medium text-[#14204A] mb-0.5"
                    >
                      Truck · Large
                    </label>
                    <div className="text-[11px] text-[#5C6B8A] mb-1.5">
                      120 kg limit ({unit}/bale)
                    </div>
                    <input
                      id="item-bale-large"
                      type="number"
                      min={0}
                      step="any"
                      value={baleSizeLarge}
                      onChange={(e) => setBaleSizeLarge(e.target.value)}
                      placeholder={`e.g. 100 ${unit}`}
                      className="arcline-input w-full min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
                  Example: for 78&quot; qualities packed in {unit}, Railways = 70, Transport/Bus = 80, Truck = 100 per bale. Auto-fills on Sales Orders (with per-order override).
                </p>
              </div>

              {/* Optional Default Rate */}
              <div className="pt-3 border-t border-[#E8EEF7]">
                <label className="block font-medium text-[#2D3B63] mb-1">
                  Default Rate ({currency} / {unit}){' '}
                  <span className="font-normal text-[#8792A4]">(Optional)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={defaultRate}
                  onChange={(e) => setDefaultRate(e.target.value)}
                  placeholder="0 (optional — auto-fills on sales orders & packing slips)"
                  className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                />
              </div>

              {/* Availability Status (Admin & Super Admin only) */}
              {perms.isAdminOrAbove && (
                <div className="pt-3 border-t border-[#E8EEF7] space-y-2.5">
                  <div>
                    <label
                      htmlFor="item-drawer-status"
                      className="block font-medium text-[#2D3B63] mb-1"
                    >
                      Availability &amp; Booking Status
                    </label>
                    <select
                      id="item-drawer-status"
                      value={itemStatus}
                      onChange={(e) => setItemStatus(e.target.value as ItemStatus)}
                      className="arcline-input w-full px-3 py-2 text-xs"
                    >
                      {ITEM_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#5C6B8A] mt-1 leading-relaxed">
                      {itemStatus === 'Active'
                        ? 'Open for new bookings across staff, pricelists, and client/agent portals.'
                        : itemStatus === 'Booking on Hold'
                        ? 'Visible everywhere with a hold caution warning before booking.'
                        : 'Blocked completely from new sales orders and hidden from client & sales agent portals.'}
                    </p>
                  </div>

                  {itemStatus !== 'Active' && (
                    <div>
                      <label
                        htmlFor="item-drawer-status-reason"
                        className="block font-medium text-[#2D3B63] mb-1"
                      >
                        Reason Note{' '}
                        <span className="font-normal text-[#8792A4]">(Optional)</span>
                      </label>
                      <input
                        id="item-drawer-status-reason"
                        type="text"
                        maxLength={240}
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        placeholder={
                          itemStatus === 'Booking on Hold'
                            ? 'e.g. Yarn shortage — pause new bookings until restock'
                            : 'e.g. Discontinued quality'
                        }
                        className="arcline-input w-full px-3 py-2 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-4 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    Boolean(codeConflictItem) ||
                    RESERVED_ITEM_CODES.has(cleanCodeInput)
                  }
                  className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Item Availability Status Modal (Admin / Super Admin) */}
      {canChangeStatus && onUpdateItemStatus && (
        <ItemStatusModal
          item={statusModalItem}
          onClose={() => setStatusModalItem(null)}
          onConfirm={onUpdateItemStatus}
        />
      )}

      {/* Quick Item Badge Modal (Admin / Super Admin) */}
      {canChangeBadge && onUpdateItemBadge && (
        <ItemBadgeModal
          item={badgeModalItem}
          onClose={() => setBadgeModalItem(null)}
          onConfirm={onUpdateItemBadge}
        />
      )}

      {/* Bulk Items Import Modal (XLS / XLSX / CSV / JSON) */}
      <MasterImportModal
        open={importOpen && perms.canManageItems}
        entity="items"
        currency={currency}
        existingItems={items}
        onClose={() => setImportOpen(false)}
        onConfirmImportItems={onBulkImportItems}
      />

      {/* Design Catalogue Photo & Caption Manager Drawer */}
      <ItemCataloguePhotoDrawer
        item={photoDrawerItem}
        open={Boolean(photoDrawerItem)}
        canManage={perms.canManageItems}
        onClose={() => setPhotoDrawerItem(null)}
        onPhotosChanged={handlePhotosChanged}
        onToggleCatalogVisible={
          perms.canManageItems
            ? async (targetItem, nextVisible) => {
                await updateItemCatalogueVisibility(targetItem.id, nextVisible);
                loadCataloguePhotos();
              }
            : undefined
        }
      />

      {/* Shareable Public Catalogue Link Modal */}
      <ShareCatalogueLinkModal
        open={shareCatalogueOpen}
        onClose={() => setShareCatalogueOpen(false)}
        totalVisibleItems={catalogueSummary.totalVisible}
        totalPhotographedItems={catalogueSummary.totalPhotographed}
      />
    </div>
  );
};
