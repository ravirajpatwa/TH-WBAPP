import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Factory,
  FileText,
  Hourglass,
  Layers,
  Package,
  Pencil,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import {
  BaleMovement,
  CatalogItem,
  CurrencyCode,
  formatItemBaleSizesSummary,
  formatMoney,
  generateUniqueItemCode,
  getBaleMovementStatusTextClass,
  getItemStatusTextClass,
  getItemSubQualities,
  getPricelistEffectiveStatus,
  getPricelistStatusTextClass,
  getRolePermissions,
  getStatusTextClass,
  isValidItemCode,
  ItemStatus,
  LoomRecord,
  normalizeBaleMovementStatus,
  normalizeItemBadge,
  normalizeItemStatus,
  OrderStatus,
  PackingSlip,
  Pricelist,
  SalesOrder,
  UserRole,
  WarpBeam,
} from '../types';
import { ItemStatusModal } from './ItemStatusModal';
import { ItemBadge } from './ItemBadge';
import { ItemBadgeModal } from './ItemBadgeModal';

export interface ItemProfileRef {
  itemId?: string;
  itemName?: string;
  sku?: string;
}

export interface ResolvedItemProfile {
  item: CatalogItem | null;
  displayName: string;
  canonicalName: string;
  sku: string;
}

type ItemProfileTab = 'orders' | 'pricelists' | 'dispatch' | 'production';

interface ItemProfileDrawerProps {
  resolvedItem: ResolvedItemProfile | null;
  allItems?: CatalogItem[];
  role: UserRole;
  currency: CurrencyCode;
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  pricelists: Pricelist[];
  looms: LoomRecord[];
  warpBeams: WarpBeam[];
  onClose: () => void;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenPackingSlip: (slipId: string) => void;
  onOpenBaleMovement: (baleNumber: string) => void;
  onOpenFilteredOrders: (searchText: string) => void;
  onOpenWaitingList: (searchText: string) => void;
  onOpenItemsCatalog?: () => void;
  onUpdateItemStatus?: (
    item: CatalogItem,
    nextStatus: ItemStatus,
    reason: string
  ) => Promise<void>;
  onUpdateItemBadge?: (item: CatalogItem, nextBadge: string) => Promise<void>;
  onUpdateItemCode?: (item: CatalogItem, nextCode: string) => Promise<void>;
  onOpenLooms?: () => void;
  onOpenWarp?: () => void;
}

interface MatchedOrderLine {
  orderId: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  orderDate: string;
  dueDate: string;
  status: OrderStatus;
  partyId: string;
  partyName: string;
  subQuality?: string;
  shade: string;
  unit: string;
  orderedQty: number;
  dispatchedQty: number;
  pendingQty: number;
  rate: number;
  amount: number;
}

function norm(val: string | undefined | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export const ItemProfileDrawer: React.FC<ItemProfileDrawerProps> = ({
  resolvedItem,
  allItems = [],
  role,
  currency,
  orders,
  packingSlips,
  baleMovements,
  pricelists,
  looms,
  warpBeams,
  onClose,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenPackingSlip,
  onOpenBaleMovement,
  onOpenFilteredOrders,
  onOpenWaitingList,
  onOpenItemsCatalog,
  onUpdateItemStatus,
  onUpdateItemBadge,
  onUpdateItemCode,
  onOpenLooms,
  onOpenWarp,
}) => {
  const perms = getRolePermissions(role);
  const [activeTab, setActiveTab] = useState<ItemProfileTab>('orders');
  const [orderSearch, setOrderSearch] = useState('');
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [badgeModalOpen, setBadgeModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const [savingCode, setSavingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab('orders');
    setOrderSearch('');
    setStatusModalOpen(false);
    setBadgeModalOpen(false);
    setEditingCode(false);
    setCodeDraft('');
    setCodeError(null);
  }, [resolvedItem?.item?.id, resolvedItem?.canonicalName]);

  useEffect(() => {
    if (!resolvedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (editingCode) {
          setEditingCode(false);
          setCodeError(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resolvedItem, onClose, editingCode]);

  const matchSet = useMemo(() => {
    const names = new Set<string>();
    const codes = new Set<string>();
    if (!resolvedItem) return { itemId: '', names, codes };

    const addName = (v?: string) => {
      const n = norm(v);
      if (n) names.add(n);
    };
    const addCode = (v?: string) => {
      const n = norm(v);
      if (n) codes.add(n);
    };

    addName(resolvedItem.canonicalName);
    addName(resolvedItem.displayName);
    addCode(resolvedItem.sku);

    if (resolvedItem.item) {
      addName(resolvedItem.item.name);
      addName(resolvedItem.item.displayName);
      addCode(resolvedItem.item.sku);
      addCode(resolvedItem.item.itemCode);
    }

    return {
      itemId: resolvedItem.item?.id || '',
      names,
      codes,
    };
  }, [resolvedItem]);

  const matchesQualityText = (text?: string, itemId?: string, sku?: string): boolean => {
    if (matchSet.itemId && itemId && itemId === matchSet.itemId) return true;
    const cleanSku = norm(sku);
    if (cleanSku && matchSet.codes.has(cleanSku)) return true;
    const cleanText = norm(text);
    if (!cleanText) return false;
    if (matchSet.names.has(cleanText) || matchSet.codes.has(cleanText)) return true;
    return false;
  };

  // 1. All Sales Order lines referencing this item
  const matchedOrderLines = useMemo<MatchedOrderLine[]>(() => {
    if (!resolvedItem) return [];
    const out: MatchedOrderLine[] = [];
    for (const order of orders) {
      for (const line of order.lineItems || []) {
        if (!matchesQualityText(line.itemName, line.itemId, line.sku)) continue;
        const orderedQty = Number(line.orderedQty) || 0;
        const dispatchedQty = Number(line.dispatchedQty) || 0;
        const isDone =
          order.status === 'Closed' ||
          order.status === 'Cancelled' ||
          Boolean(order.toleranceClosed) ||
          Boolean(line.toleranceSettled);
        const pendingQty = isDone ? 0 : Math.max(0, orderedQty - dispatchedQty);
        out.push({
          orderId: order.id,
          globalOrderNumber: order.globalOrderNumber,
          partyOrderNumber: order.partyOrderNumber,
          orderDate: order.orderDate,
          dueDate: order.dueDate,
          status: order.status,
          partyId: order.partyId,
          partyName: order.partyName,
          subQuality: line.subQuality || '',
          shade: line.shade || '',
          unit: line.unit || resolvedItem.item?.unit || 'Mtr',
          orderedQty,
          dispatchedQty,
          pendingQty,
          rate: Number(line.rate) || 0,
          amount: Number(line.amount) || orderedQty * (Number(line.rate) || 0),
        });
      }
    }
    return out.sort((a, b) => (b.orderDate || '').localeCompare(a.orderDate || ''));
  }, [resolvedItem, orders, matchSet]);

  // 2. Pricelists carrying this item
  const matchedPricelists = useMemo(() => {
    if (!resolvedItem) return [];
    const out: Array<{
      pricelist: Pricelist;
      rate: number;
      unit: string;
      remarks: string;
      effectiveStatus: ReturnType<typeof getPricelistEffectiveStatus>;
    }> = [];
    for (const pl of pricelists) {
      const entry = (pl.items || []).find((it) =>
        matchesQualityText(it.quality, it.itemId)
      );
      if (entry) {
        out.push({
          pricelist: pl,
          rate: Number(entry.rate) || 0,
          unit: entry.unit || resolvedItem.item?.unit || 'Mtr',
          remarks: entry.remarks || '',
          effectiveStatus: getPricelistEffectiveStatus(pl),
        });
      }
    }
    return out;
  }, [resolvedItem, pricelists, matchSet]);

  // 3. Packing Slips containing this item
  const matchedPackingSlips = useMemo(() => {
    if (!resolvedItem) return [];
    const out: Array<{
      slip: PackingSlip;
      qty: number;
      unit: string;
      rate: number;
    }> = [];
    for (const slip of packingSlips) {
      const matchingLines = (slip.items || []).filter((it) =>
        matchesQualityText(it.qualityName)
      );
      if (matchingLines.length > 0) {
        const qty = matchingLines.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
        out.push({
          slip,
          qty,
          unit: matchingLines[0].unit || resolvedItem.item?.unit || 'Mtr',
          rate: Number(matchingLines[0].rate) || 0,
        });
      }
    }
    return out.sort((a, b) => (b.slip.date || '').localeCompare(a.slip.date || ''));
  }, [resolvedItem, packingSlips, matchSet]);

  // 4. Bale Movements containing this quality
  const matchedBales = useMemo(() => {
    if (!resolvedItem) return [];
    return baleMovements
      .filter((bm) => matchesQualityText(bm.quality))
      .sort((a, b) => (b.movementDate || '').localeCompare(a.movementDate || ''));
  }, [resolvedItem, baleMovements, matchSet]);

  // 5. Looms currently running or previously weaving this quality
  const matchedLooms = useMemo(() => {
    if (!resolvedItem || !perms.isStaff) return [];
    return looms.filter((loom) => {
      if (matchesQualityText(loom.runningQuality)) return true;
      return (loom.qualityHistory || []).some((h) => matchesQualityText(h.quality));
    });
  }, [resolvedItem, looms, perms.isStaff, matchSet]);

  const runningLoomsCount = useMemo(
    () =>
      matchedLooms.filter(
        (l) => l.status === 'Running' && matchesQualityText(l.runningQuality)
      ).length,
    [matchedLooms, matchSet]
  );

  // 6. Warp Beams matching this quality
  const matchedWarpBeams = useMemo(() => {
    if (!resolvedItem || !perms.isStaff) return [];
    return warpBeams
      .filter(
        (wb) =>
          matchesQualityText(wb.quality) || matchesQualityText(wb.runningQuality)
      )
      .sort((a, b) => (b.beamDate || '').localeCompare(a.beamDate || ''));
  }, [resolvedItem, warpBeams, perms.isStaff, matchSet]);

  // Summary Metrics
  const summary = useMemo(() => {
    const activeOrderIds = new Set<string>();
    let totalOrdered = 0;
    let totalDispatched = 0;
    let totalPending = 0;
    for (const line of matchedOrderLines) {
      if (line.status === 'Cancelled') continue;
      totalOrdered += line.orderedQty;
      totalDispatched += line.dispatchedQty;
      totalPending += line.pendingQty;
      if (line.status !== 'Closed') {
        activeOrderIds.add(line.orderId);
      }
    }
    return {
      activeOrderCount: activeOrderIds.size,
      totalOrdered,
      totalDispatched,
      totalPending,
      primaryUnit:
        resolvedItem?.item?.unit ||
        matchedOrderLines[0]?.unit ||
        matchedPackingSlips[0]?.unit ||
        'Mtr',
    };
  }, [matchedOrderLines, matchedPackingSlips, resolvedItem]);

  const filteredOrderLines = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return matchedOrderLines;
    return matchedOrderLines.filter((l) =>
      `${l.globalOrderNumber} ${l.partyOrderNumber} ${l.partyName} ${l.subQuality || ''} ${l.shade} ${l.status}`
        .toLowerCase()
        .includes(q)
    );
  }, [matchedOrderLines, orderSearch]);

  if (!resolvedItem) return null;

  const catalogItem = resolvedItem.item;
  const baleSummary = catalogItem ? formatItemBaleSizesSummary(catalogItem) : '';
  const groupLabel = catalogItem?.group || catalogItem?.category || '';
  const codeLabel = catalogItem?.itemCode || catalogItem?.sku || resolvedItem.sku || '';
  const canEditCode = Boolean(perms.canManageItems && catalogItem && onUpdateItemCode);
  const cleanCodeDraft = codeDraft.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  const reservedCodeSet = new Set(['ITM', 'ITEM', 'SKU']);
  const codeDraftConflict =
    cleanCodeDraft && catalogItem
      ? allItems.find(
          (it) =>
            it.id !== catalogItem.id &&
            ((it.itemCode && it.itemCode.trim().toUpperCase() === cleanCodeDraft) ||
              (it.sku && it.sku.trim().toUpperCase() === cleanCodeDraft))
        ) || null
      : null;
  const isCodeUnchanged =
    Boolean(cleanCodeDraft) && cleanCodeDraft === codeLabel.trim().toUpperCase();

  const startEditingCode = () => {
    setCodeDraft(codeLabel.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3));
    setCodeError(null);
    setEditingCode(true);
  };

  const regenerateDraftCode = () => {
    if (!catalogItem) return;
    const blocked = new Set<string>(['ITM', 'ITEM', 'SKU']);
    for (const it of allItems) {
      if (it.id === catalogItem.id) continue;
      if (it.itemCode) blocked.add(it.itemCode.toUpperCase());
      if (it.sku) blocked.add(it.sku.toUpperCase());
    }
    if (cleanCodeDraft) blocked.add(cleanCodeDraft);
    setCodeDraft(generateUniqueItemCode(blocked, catalogItem.name));
    setCodeError(null);
  };

  const handleSaveCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!catalogItem || !onUpdateItemCode) return;
    setCodeError(null);
    if (!isValidItemCode(cleanCodeDraft)) {
      setCodeError('Enter exactly 3 digits or letters (0–9, A–Z).');
      return;
    }
    if (reservedCodeSet.has(cleanCodeDraft)) {
      setCodeError(`"${cleanCodeDraft}" is reserved. Choose another code.`);
      return;
    }
    if (codeDraftConflict) {
      setCodeError(`Already assigned to "${codeDraftConflict.name}".`);
      return;
    }
    if (cleanCodeDraft === codeLabel.trim().toUpperCase()) {
      setEditingCode(false);
      return;
    }
    setSavingCode(true);
    try {
      await onUpdateItemCode(catalogItem, cleanCodeDraft);
      setEditingCode(false);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Failed to update item code.');
    } finally {
      setSavingCode(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-black/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Item profile for ${resolvedItem.displayName}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white h-full shadow-2xl border-l border-[#D8E0EE] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C6B8A]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#2D3B63]">
                <Package className="w-3.5 h-3.5 text-[#C8102E]" />
                Item 360° Profile
              </span>
              {editingCode && canEditCode ? (
                <>
                  <span aria-hidden="true">·</span>
                  <form
                    onSubmit={handleSaveCode}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={3}
                      value={codeDraft}
                      onChange={(e) => {
                        setCodeDraft(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 3)
                        );
                        setCodeError(null);
                      }}
                      placeholder="101"
                      aria-label="Edit unique 3-character item code"
                      className="arcline-input w-16 px-1.5 py-0.5 text-xs font-mono font-semibold uppercase tracking-widest text-center text-[#14204A]"
                    />
                    <button
                      type="button"
                      onClick={regenerateDraftCode}
                      disabled={savingCode}
                      title="Auto-generate unique 3-character code"
                      className="p-1 rounded border border-[#D8E0EE] bg-white hover:bg-[#F1F5FB] text-[#5C6B8A]"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                    <button
                      type="submit"
                      disabled={
                        savingCode ||
                        Boolean(codeDraftConflict) ||
                        reservedCodeSet.has(cleanCodeDraft) ||
                        !isValidItemCode(cleanCodeDraft) ||
                        isCodeUnchanged
                      }
                      title="Save new item code"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14204A] hover:bg-[#1B2A5E] disabled:opacity-50 text-white text-[11px] font-medium"
                    >
                      <Check className="w-3 h-3" />
                      {savingCode ? 'Saving' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCode(false);
                        setCodeError(null);
                      }}
                      disabled={savingCode}
                      title="Cancel"
                      className="p-1 rounded border border-[#D8E0EE] bg-white hover:bg-[#F1F5FB] text-[#5C6B8A]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </form>
                </>
              ) : (codeLabel || canEditCode) ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="font-mono font-semibold text-[#1B2A5E] tracking-wider">
                      {codeLabel || '---'}
                    </span>
                    {canEditCode && (
                      <button
                        type="button"
                        onClick={startEditingCode}
                        title="Change unique 3-character item code"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EBF0FA] transition-colors"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                        <span>Code</span>
                      </button>
                    )}
                  </span>
                </>
              ) : null}
              {groupLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{groupLabel}</span>
                </>
              )}
              {catalogItem?.fabrics && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{catalogItem.fabrics}</span>
                </>
              )}
              {catalogItem && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${getItemStatusTextClass(
                      normalizeItemStatus(
                        catalogItem.itemStatus ??
                          (catalogItem.catalogVisible === false ? 'Deactivated' : 'Active')
                      )
                    )}`}
                  >
                    {normalizeItemStatus(
                      catalogItem.itemStatus ??
                        (catalogItem.catalogVisible === false ? 'Deactivated' : 'Active')
                    )}
                  </span>
                </>
              )}
              {!catalogItem && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700">Ad-hoc / Historical Quality</span>
                </>
              )}
            </div>

            {editingCode && canEditCode && (
              <div className="text-[11px]">
                {codeError ? (
                  <span className="text-rose-600 font-medium">{codeError}</span>
                ) : codeDraftConflict ? (
                  <span className="text-rose-600 font-medium">
                    Code <span className="font-mono font-semibold">{cleanCodeDraft}</span> is already used by{' '}
                    <span className="font-semibold">{codeDraftConflict.name}</span>.
                  </span>
                ) : reservedCodeSet.has(cleanCodeDraft) ? (
                  <span className="text-rose-600 font-medium">
                    Code <span className="font-mono font-semibold">{cleanCodeDraft}</span> is reserved — choose another 3-character code.
                  </span>
                ) : !isValidItemCode(cleanCodeDraft) ? (
                  <span className="text-[#5C6B8A]">
                    Enter 3 digits or letters (0–9, A–Z), e.g. 101 or B72.
                  </span>
                ) : isCodeUnchanged ? (
                  <span className="text-[#5C6B8A]">
                    Current code:{' '}
                    <span className="font-mono font-semibold text-[#1B2A5E]">{cleanCodeDraft}</span>{' '}
                    — enter a new 3-character code to change.
                  </span>
                ) : (
                  <span className="text-emerald-700 font-medium">
                    Code <span className="font-mono font-semibold">{cleanCodeDraft}</span> is available.
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold text-[#14204A] tracking-tight truncate">
                {resolvedItem.displayName}
              </h2>
              <ItemBadge badge={catalogItem?.itemBadge} size="sm" />
            </div>

            {catalogItem?.displayName &&
              catalogItem.displayName.trim() !== catalogItem.name.trim() && (
                <p className="text-xs text-[#5C6B8A]">
                  Quality Name: <span className="text-[#1B2A5E] font-medium">{catalogItem.name}</span>
                </p>
              )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#2D3B63] pt-0.5 font-mono tabular-nums">
              <span>Unit: {summary.primaryUnit}</span>
              {catalogItem && catalogItem.defaultRate > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                  <span>
                    Base Rate: <strong className="text-[#14204A]">{formatMoney(catalogItem.defaultRate, currency)}</strong>/{catalogItem.unit}
                  </span>
                </>
              )}
              {baleSummary && (
                <>
                  <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                  <span className="font-sans text-[#2D3B63]">Bales: {baleSummary}</span>
                </>
              )}
              {catalogItem && getItemSubQualities(catalogItem).length > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                  <span className="font-sans text-[#2D3B63]">
                    Sub-Qualities:{' '}
                    <strong className="font-mono text-[#14204A]">
                      {getItemSubQualities(catalogItem).join(', ')}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close item profile"
            className="p-2 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#ECEEF2] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Callout Banner (when Booking on Hold or Deactivated) */}
        {catalogItem &&
          (() => {
            const st = normalizeItemStatus(
              catalogItem.itemStatus ??
                (catalogItem.catalogVisible === false ? 'Deactivated' : 'Active')
            );
            if (st === 'Active') return null;
            const isHold = st === 'Booking on Hold';
            return (
              <div
                className={`px-5 sm:px-6 py-2.5 border-b text-xs flex items-start gap-2.5 shrink-0 ${
                  isHold
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {isHold ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <Ban className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold">
                    {isHold
                      ? 'Further booking is on Hold for this quality'
                      : 'This item is Deactivated — new bookings are blocked'}
                  </div>
                  {catalogItem.statusReason && (
                    <div className="text-[11px] opacity-90 mt-0.5">
                      Reason: {catalogItem.statusReason}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        {/* Action Strip */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-[#D8E0EE] bg-white flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onOpenWaitingList(resolvedItem.canonicalName);
              onClose();
            }}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            <Hourglass className="w-3.5 h-3.5 text-[#C8102E]" />
            Waiting List
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenFilteredOrders(resolvedItem.canonicalName);
              onClose();
            }}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            <ClipboardList className="w-3.5 h-3.5 text-[#2D3B63]" />
            Filter Orders
          </button>
          {perms.isStaff && onOpenItemsCatalog && (
            <button
              type="button"
              onClick={() => {
                onOpenItemsCatalog();
                onClose();
              }}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#2D3B63]" />
              Items Catalog
            </button>
          )}
          {perms.canManageItems && catalogItem && onUpdateItemBadge && (
            <button
              type="button"
              onClick={() => setBadgeModalOpen(true)}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <Tag className="w-3.5 h-3.5 text-[#C8102E]" />
              {normalizeItemBadge(catalogItem.itemBadge) ? 'Change Badge' : 'Add Badge'}
            </button>
          )}
          {perms.isAdminOrAbove && catalogItem && onUpdateItemStatus && (
            <button
              type="button"
              onClick={() => setStatusModalOpen(true)}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              {normalizeItemStatus(
                catalogItem.itemStatus ??
                  (catalogItem.catalogVisible === false ? 'Deactivated' : 'Active')
              ) === 'Active' ? (
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2D3B63]" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              )}
              Change Status
            </button>
          )}
        </div>

        {/* 4-Metric KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-[#D8E0EE] border-b border-[#D8E0EE] bg-white shrink-0">
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">
              Pending / Waiting
            </div>
            <div className="mt-0.5 text-base sm:text-lg font-semibold font-mono tabular-nums text-[#14204A]">
              {summary.totalPending.toLocaleString('en-IN')}{' '}
              <span className="text-xs font-normal text-[#5C6B8A]">
                {summary.primaryUnit}
              </span>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">
              Active Orders
            </div>
            <div className="mt-0.5 text-base sm:text-lg font-semibold font-mono tabular-nums text-[#14204A]">
              {summary.activeOrderCount.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">
              Total Dispatched
            </div>
            <div className="mt-0.5 text-base sm:text-lg font-semibold font-mono tabular-nums text-[#14204A]">
              {summary.totalDispatched.toLocaleString('en-IN')}{' '}
              <span className="text-xs font-normal text-[#5C6B8A]">
                {summary.primaryUnit}
              </span>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] font-medium text-[#5C6B8A]">
              {perms.isStaff ? 'Running Looms' : 'Active Pricelists'}
            </div>
            <div className="mt-0.5 text-base sm:text-lg font-semibold font-mono tabular-nums text-[#14204A]">
              {perms.isStaff
                ? runningLoomsCount.toLocaleString('en-IN')
                : matchedPricelists
                    .filter((p) => p.effectiveStatus === 'Active')
                    .length.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Segmented Navigation Tabs */}
        <div className="px-5 sm:px-6 py-2.5 border-b border-[#D8E0EE] bg-[#F8FAFD] shrink-0 overflow-x-auto">
          <div className="arcline-segmented inline-flex">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`arcline-tab ${activeTab === 'orders' ? 'arcline-tab-active' : ''}`}
            >
              Orders{' '}
              <span className="font-mono tabular-nums text-[11px] opacity-65">
                {matchedOrderLines.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pricelists')}
              className={`arcline-tab ${activeTab === 'pricelists' ? 'arcline-tab-active' : ''}`}
            >
              Pricelists{' '}
              <span className="font-mono tabular-nums text-[11px] opacity-65">
                {matchedPricelists.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dispatch')}
              className={`arcline-tab ${activeTab === 'dispatch' ? 'arcline-tab-active' : ''}`}
            >
              Dispatches &amp; Bales{' '}
              <span className="font-mono tabular-nums text-[11px] opacity-65">
                {matchedPackingSlips.length + matchedBales.length}
              </span>
            </button>
            {perms.isStaff && (
              <button
                type="button"
                onClick={() => setActiveTab('production')}
                className={`arcline-tab ${activeTab === 'production' ? 'arcline-tab-active' : ''}`}
              >
                Looms &amp; Warp{' '}
                <span className="font-mono tabular-nums text-[11px] opacity-65">
                  {matchedLooms.length + matchedWarpBeams.length}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-white">
          {/* TAB 1: ORDERS */}
          {activeTab === 'orders' && (
            <div className="space-y-3">
              {matchedOrderLines.length > 4 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Filter orders by SO#, party, shade, status..."
                    className="arcline-input w-full pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
              )}

              {filteredOrderLines.length === 0 ? (
                <div className="py-12 text-center border border-[#D8E0EE] rounded-xl text-xs text-[#5C6B8A]">
                  No sales order lines found for this item.
                </div>
              ) : (
                <div className="border border-[#D8E0EE] rounded-xl overflow-hidden divide-y divide-[#ECEEF2]">
                  {filteredOrderLines.map((line, idx) => (
                    <div
                      key={`${line.orderId}-${idx}`}
                      className="px-4 py-3 hover:bg-[#F8FAFD] transition-colors flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              onOpenOrder(line.orderId);
                              onClose();
                            }}
                            className="font-mono tabular-nums text-xs font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline cursor-pointer"
                          >
                            {line.globalOrderNumber}
                          </button>
                          <span className="font-mono text-[11px] text-[#5C6B8A]">
                            {line.partyOrderNumber}
                          </span>
                          <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                          <span className={`text-[11px] font-semibold ${getStatusTextClass(line.status)}`}>
                            {line.status}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#2D3B63]">
                          {onOpenPartyProfile ? (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenPartyProfile({
                                  partyId: line.partyId,
                                  partyName: line.partyName,
                                });
                                onClose();
                              }}
                              className="font-medium text-[#1B2A5E] hover:text-[#C8102E] hover:underline cursor-pointer text-left"
                            >
                              {line.partyName}
                            </button>
                          ) : (
                            <span className="font-medium text-[#1B2A5E]">
                              {line.partyName}
                            </span>
                          )}
                          {line.subQuality && (
                            <>
                              <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                              <span className="font-mono font-medium text-[#14204A]">
                                Sub: {line.subQuality}
                              </span>
                            </>
                          )}
                          {line.shade && (
                            <>
                              <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                              <span>Shade: {line.shade}</span>
                            </>
                          )}
                          {line.orderDate && (
                            <>
                              <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                              <span className="font-mono text-[11px] text-[#5C6B8A]">
                                {line.orderDate}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums text-xs shrink-0 space-y-0.5">
                        <div className="text-[#14204A] font-semibold">
                          {line.dispatchedQty.toLocaleString('en-IN')} /{' '}
                          {line.orderedQty.toLocaleString('en-IN')} {line.unit}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A]">
                          {line.pendingQty > 0 ? (
                            <span className="text-amber-700 font-semibold">
                              Bal {line.pendingQty.toLocaleString('en-IN')}
                            </span>
                          ) : (
                            <span className="text-emerald-700">Settled</span>
                          )}{' '}
                          · @ {formatMoney(line.rate, currency)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PRICELISTS */}
          {activeTab === 'pricelists' && (
            <div className="space-y-3">
              {matchedPricelists.length === 0 ? (
                <div className="py-12 text-center border border-[#D8E0EE] rounded-xl text-xs text-[#5C6B8A]">
                  This item is not listed in any pricelist yet.
                </div>
              ) : (
                <div className="border border-[#D8E0EE] rounded-xl overflow-hidden divide-y divide-[#ECEEF2]">
                  {matchedPricelists.map(({ pricelist, rate, unit, remarks, effectiveStatus }) => (
                    <div
                      key={pricelist.id}
                      className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs">
                          <Tag className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                          <span className="font-semibold text-[#14204A]">
                            {pricelist.name}
                          </span>
                          <span className="font-mono text-[11px] text-[#5C6B8A]">
                            {pricelist.pricelistNumber}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${getPricelistStatusTextClass(
                              effectiveStatus
                            )}`}
                          >
                            {effectiveStatus}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] flex flex-wrap items-center gap-x-2">
                          <span>Valid until: {pricelist.validUntil || 'Open'}</span>
                          {pricelist.paymentTerms && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{pricelist.paymentTerms}</span>
                            </>
                          )}
                          {pricelist.partyNames.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{pricelist.partyNames.length} linked part{pricelist.partyNames.length === 1 ? 'y' : 'ies'}</span>
                            </>
                          )}
                        </div>
                        {remarks && (
                          <div className="text-[11px] text-[#2D3B63]">{remarks}</div>
                        )}
                      </div>

                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-sm font-bold text-[#14204A]">
                          {formatMoney(rate, currency)}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A]">per {unit}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PACKING SLIPS & BALE MOVEMENTS */}
          {activeTab === 'dispatch' && (
            <div className="space-y-5">
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-[#1B2A5E] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#C8102E]" />
                  Packing Slips ({matchedPackingSlips.length})
                </h3>
                {matchedPackingSlips.length === 0 ? (
                  <div className="py-8 text-center border border-[#D8E0EE] rounded-xl text-xs text-[#5C6B8A]">
                    No packing slips logged for this quality yet.
                  </div>
                ) : (
                  <div className="border border-[#D8E0EE] rounded-xl overflow-hidden divide-y divide-[#ECEEF2]">
                    {matchedPackingSlips.map(({ slip, qty, unit }) => (
                      <div
                        key={slip.id}
                        className="px-4 py-3 hover:bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenPackingSlip(slip.id);
                                onClose();
                              }}
                              className="font-mono font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline cursor-pointer"
                            >
                              {slip.serialNumber}
                            </button>
                            {slip.partySerialNumber && (
                              <span className="font-mono text-[11px] text-[#5C6B8A]">
                                {slip.partySerialNumber}
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-[#5C6B8A]">
                              · {slip.date}
                            </span>
                          </div>
                          <div className="text-xs text-[#2D3B63] flex flex-wrap items-center gap-x-2">
                            {onOpenPartyProfile ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenPartyProfile({
                                    partyId: slip.partyId,
                                    partyName: slip.partyName,
                                  });
                                  onClose();
                                }}
                                className="font-medium text-[#1B2A5E] hover:text-[#C8102E] hover:underline cursor-pointer"
                              >
                                {slip.partyName}
                              </button>
                            ) : (
                              <span className="font-medium text-[#1B2A5E]">
                                {slip.partyName}
                              </span>
                            )}
                            {slip.transport && (
                              <>
                                <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                                <span>{slip.transport}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="text-right font-mono tabular-nums text-xs shrink-0">
                          <div className="font-semibold text-[#14204A]">
                            {qty.toLocaleString('en-IN')} {unit}
                          </div>
                          {slip.orderNumber && (
                            <div className="text-[11px] text-[#5C6B8A]">
                              SO: {slip.orderNumber}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-[#1B2A5E] flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#C8102E]" />
                  Bale Movements ({matchedBales.length})
                </h3>
                {matchedBales.length === 0 ? (
                  <div className="py-8 text-center border border-[#D8E0EE] rounded-xl text-xs text-[#5C6B8A]">
                    No bale movements recorded for this quality yet.
                  </div>
                ) : (
                  <div className="border border-[#D8E0EE] rounded-xl overflow-hidden divide-y divide-[#ECEEF2]">
                    {matchedBales.map((bm) => {
                      const st = normalizeBaleMovementStatus(bm.status);
                      return (
                        <div
                          key={bm.id}
                          className="px-4 py-3 hover:bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenBaleMovement(bm.baleNumber);
                                  onClose();
                                }}
                                className="font-mono font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline cursor-pointer"
                              >
                                {bm.baleNumber}
                              </button>
                              <span className="font-mono text-[11px] text-[#5C6B8A]">
                                {bm.movementDate}
                              </span>
                              <span
                                className={`text-[11px] font-semibold ${getBaleMovementStatusTextClass(
                                  st
                                )}`}
                              >
                                {st}
                              </span>
                            </div>
                            <div className="text-xs text-[#2D3B63] flex flex-wrap items-center gap-x-2">
                              {bm.partyName && <span>{bm.partyName}</span>}
                              {bm.transport && (
                                <>
                                  <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                                  <span>{bm.transport}</span>
                                </>
                              )}
                              {bm.lrNumber && (
                                <>
                                  <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                                  <span className="font-mono text-[11px]">LR: {bm.lrNumber}</span>
                                </>
                              )}
                            </div>
                          </div>

                          {bm.packingSlipNumber && (
                            <span className="font-mono text-[11px] text-[#5C6B8A] shrink-0">
                              Slip {bm.packingSlipNumber}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: LOOMS & WARP BEAMS (STAFF ONLY) */}
          {activeTab === 'production' && perms.isStaff && (
            <div className="space-y-5">
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#1B2A5E] flex items-center gap-1.5">
                    <Factory className="w-3.5 h-3.5 text-[#C8102E]" />
                    Looms ({matchedLooms.length})
                  </h3>
                  {onOpenLooms && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenLooms();
                        onClose();
                      }}
                      className="text-xs text-[#C8102E] hover:underline cursor-pointer"
                    >
                      Open Loom Floor
                    </button>
                  )}
                </div>

                {matchedLooms.length === 0 ? (
                  <div className="py-8 text-center border border-[#D8E0EE] rounded-xl text-xs text-[#5C6B8A]">
                    No looms are currently weaving or have recently woven this quality.
                  </div>
                ) : (
                  <div className="border border-[#D8E0EE] rounded-xl overflow-hidden divide-y divide-[#ECEEF2]">
                    {matchedLooms.map((loom) => {
                      const isCurrent = matchesQualityText(loom.runningQuality);
                      return (
                        <div
                          key={loom.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-[#14204A]">
                                {loom.loomNumber}
                              </span>
                              <span className="text-[#5C6B8A]">· {loom.unit}</span>
                              <span
                                className={`font-semibold ${
                                  loom.status === 'Running'
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {loom.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#5C6B8A]">
                              {isCurrent
                                ? `Currently running${loom.beamNumber ? ` · Beam ${loom.beamNumber}` : ''}`
                                : `In recent quality history (currently: ${loom.runningQuality || 'Idle'})`}
                            </div>
                          </div>
                          {loom.supervisorName && (
                            <span className="text-[11px] text-[#2D3B63]">
                              Sup: {loom.supervisorName}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#1B2A5E] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#C8102E]" />
                    Warp Beams ({matchedWarpBeams.length})
                  </h3>
                  {onOpenWarp && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenWarp();
                        onClose();
                      }}
                      className="text-xs text-[#C8102E] hover:underline cursor-pointer"
                    >
                      Open Warp Beams
                    </button>
                  )}
                </div>

                {matchedWarpBeams.length === 0 ? (
                  <div className="py-8 text-center border border-[#D8E0EE] rounded-xl text-xs text-[#5C6B8A]">
                    No warp beams logged for this quality yet.
                  </div>
                ) : (
                  <div className="border border-[#D8E0EE] rounded-xl overflow-hidden divide-y divide-[#ECEEF2]">
                    {matchedWarpBeams.map((wb) => (
                      <div
                        key={wb.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[#14204A]">
                              Beam {wb.beamNumber}
                            </span>
                            <span className="text-[#5C6B8A]">· {wb.millUnit}</span>
                            <span className="font-semibold text-[#1B2A5E]">
                              {wb.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                            {wb.length} {wb.lengthUnit}
                            {wb.loomNumber ? ` · Loom ${wb.loomNumber}` : ''}
                            {wb.beamDate ? ` · ${wb.beamDate}` : ''}
                          </div>
                        </div>
                        {wb.warperName && (
                          <span className="text-[11px] text-[#2D3B63]">
                            Warper: {wb.warperName}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>

      {perms.isAdminOrAbove && catalogItem && onUpdateItemStatus && statusModalOpen && (
        <ItemStatusModal
          item={catalogItem}
          onClose={() => setStatusModalOpen(false)}
          onConfirm={onUpdateItemStatus}
        />
      )}

      {perms.canManageItems && catalogItem && onUpdateItemBadge && badgeModalOpen && (
        <ItemBadgeModal
          item={catalogItem}
          onClose={() => setBadgeModalOpen(false)}
          onConfirm={onUpdateItemBadge}
        />
      )}
    </div>
  );
};
