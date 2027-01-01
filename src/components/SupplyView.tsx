import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  ExternalLink,
  Filter,
  PackageCheck,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CurrencyCode,
  PackingSlip,
  SalesOrder,
  UserRole,
  formatMoney,
} from '../types';
import { ItemBadge } from './ItemBadge';

type SupplyDatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';
type SupplySortKey =
  | 'supplied_desc'
  | 'latest_date'
  | 'name_asc'
  | 'fulfillment_desc'
  | 'balance_desc';

interface LinkedSlipRef {
  id: string;
  serialNumber: string;
  date: string;
  baleCount: number;
}

interface SupplyEntry {
  entryKey: string;
  source: 'order_dispatch' | 'direct_packing_slip';
  itemKey: string;
  itemId: string;
  sku: string;
  itemName: string;
  subQuality: string;
  category: string;
  shade: string;
  unit: string;
  orderId: string;
  orderNumber: string;
  partyOrderNumber: string;
  orderStatus: string;
  partyId: string;
  partyName: string;
  suppliedQty: number;
  totalLineSuppliedQty: number;
  orderedQty: number;
  remainingQty: number;
  fulfillmentPct: number;
  rate: number;
  suppliedValue: number;
  supplyDate: string;
  linkedSlips: LinkedSlipRef[];
  baleOrChalanRefs: string[];
  directSlip?: PackingSlip;
}

interface SupplyQualityGroup {
  key: string;
  itemId: string;
  sku: string;
  itemName: string;
  category: string;
  catalogItem?: CatalogItem;
  primaryUnit: string;
  unitTotals: Array<{ unit: string; supplied: number; ordered: number; remaining: number }>;
  totalSuppliedQty: number;
  totalOrderedQty: number;
  totalRemainingQty: number;
  totalSuppliedValue: number;
  fulfillmentPct: number;
  shades: string[];
  partyCount: number;
  orderCount: number;
  slipCount: number;
  latestSupplyDate: string;
  entries: SupplyEntry[];
}

export interface SupplyViewProps {
  role: UserRole;
  currency?: CurrencyCode;
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  items?: CatalogItem[];
  searchText: string;
  onSearchChange: (val: string) => void;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onInspectPackingSlip?: (slip: PackingSlip) => void;
  onNavigateToQueue?: () => void;
}

const UNCATEGORIZED_VALUE = '__UNCATEGORIZED__';

function toLocalIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDaysIso(baseIso: string, deltaDays: number): string {
  const parts = baseIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return baseIso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalIsoDate(dt);
}

function normalizeDateOnly(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return toLocalIsoDate(parsed);
  }
  return '';
}

function formatQty(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 100) / 100;
  return rounded.toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  });
}

function normalizeQualityKey(itemId?: string, sku?: string, itemName?: string): string {
  const cleanId = (itemId || '').trim().toLowerCase();
  if (cleanId) return `id:${cleanId}`;
  const cleanSku = (sku || '').trim().toLowerCase();
  if (cleanSku) return `sku:${cleanSku}`;
  return `name:${(itemName || 'unknown').trim().toLowerCase()}`;
}

export const SupplyView: React.FC<SupplyViewProps> = ({
  currency = 'INR',
  orders,
  packingSlips,
  items = [],
  searchText,
  onSearchChange,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  onInspectPackingSlip,
  onNavigateToQueue,
}) => {
  const [datePreset, setDatePreset] = useState<SupplyDatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedShade, setSelectedShade] = useState<string>('ALL');
  const [selectedParty, setSelectedParty] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SupplySortKey>('supplied_desc');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const todayIso = useMemo(() => toLocalIsoDate(), []);

  const effectiveDateRange = useMemo<{ from: string; to: string }>(() => {
    if (datePreset === 'today') return { from: todayIso, to: todayIso };
    if (datePreset === '7d') return { from: shiftDaysIso(todayIso, -6), to: todayIso };
    if (datePreset === '30d') return { from: shiftDaysIso(todayIso, -29), to: todayIso };
    if (datePreset === 'month') return { from: `${todayIso.slice(0, 7)}-01`, to: todayIso };
    if (datePreset === 'custom') return { from: customFrom.trim(), to: customTo.trim() };
    return { from: '', to: '' };
  }, [datePreset, todayIso, customFrom, customTo]);

  const hasDateWindow = Boolean(effectiveDateRange.from || effectiveDateRange.to);

  const isInDateWindow = (isoDate: string): boolean => {
    if (!hasDateWindow) return true;
    if (!isoDate) return false;
    if (effectiveDateRange.from && isoDate < effectiveDateRange.from) return false;
    if (effectiveDateRange.to && isoDate > effectiveDateRange.to) return false;
    return true;
  };

  // Catalog lookup for enriching quality metadata (category, SKU, item badge)
  const catalogLookup = useMemo(() => {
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

  const resolveCatalogItem = (
    itemId?: string,
    sku?: string,
    itemName?: string
  ): CatalogItem | undefined => {
    if (itemId && catalogLookup.byId.has(itemId)) return catalogLookup.byId.get(itemId);
    const s = (sku || '').trim().toLowerCase();
    if (s && catalogLookup.bySku.has(s)) return catalogLookup.bySku.get(s);
    const n = (itemName || '').trim().toLowerCase();
    if (n && catalogLookup.byName.has(n)) return catalogLookup.byName.get(n);
    return undefined;
  };

  // Reconcile Sales Orders (dispatchedQty + dispatchEntries) with Packing Slips (zero double-counting)
  const rawSupplyEntries = useMemo<SupplyEntry[]>(() => {
    const entries: SupplyEntry[] = [];
    const activeOrders = orders.filter(
      (o) => o.status !== 'Cancelled' && o.status !== 'Draft'
    );
    const activeOrderIds = new Set(activeOrders.map((o) => o.id));

    const slipById = new Map<string, PackingSlip>();
    const slipsByOrderId = new Map<string, PackingSlip[]>();

    for (const slip of packingSlips) {
      slipById.set(slip.id, slip);
      if (slip.orderId && activeOrderIds.has(slip.orderId)) {
        const list = slipsByOrderId.get(slip.orderId) || [];
        list.push(slip);
        slipsByOrderId.set(slip.orderId, list);
      }
    }

    // 1. Order-backed dispatches (authoritative for order lines, enriched with linked Packing Slips)
    for (const order of activeOrders) {
      const orderSlips = slipsByOrderId.get(order.id) || [];
      const orderFallbackDate = normalizeDateOnly(order.orderDate);

      (order.lineItems || []).forEach((line, lineIdx) => {
        const totalDispatched = Number(line.dispatchedQty || 0);
        if (totalDispatched <= 0) return;

        const catalog = resolveCatalogItem(line.itemId, line.sku, line.itemName);
        const category = (catalog?.group || catalog?.category || '').trim();
        const resolvedItemId = catalog?.id || line.itemId || '';
        const resolvedSku = line.sku || catalog?.sku || catalog?.itemCode || '';
        const resolvedName = line.itemName || catalog?.name || 'Unnamed Quality';
        const itemKey = normalizeQualityKey(resolvedItemId, resolvedSku, resolvedName);
        const unit = (line.unit || catalog?.unit || 'Mtrs').trim();
        const shade = (line.shade || 'Standard').trim();
        const subQuality = (line.subQuality || '').trim();
        const orderedQty = Number(line.orderedQty || 0);
        const remainingQty = line.toleranceSettled
          ? 0
          : Math.max(0, orderedQty - totalDispatched);
        const fulfillmentPct =
          orderedQty > 0
            ? Math.min(100, Math.round((totalDispatched / orderedQty) * 100))
            : 100;

        // Gather linked packing slips & dispatch references for this line
        const linkedSlipMap = new Map<string, LinkedSlipRef>();
        const baleRefSet = new Set<string>();

        const dispatchLogEntries = Array.isArray(line.dispatchEntries)
          ? line.dispatchEntries
          : [];

        for (const de of dispatchLogEntries) {
          if (de.baleOrChalan) baleRefSet.add(de.baleOrChalan.trim());
          if (de.refId && slipById.has(de.refId)) {
            const matchedSlip = slipById.get(de.refId)!;
            linkedSlipMap.set(matchedSlip.id, {
              id: matchedSlip.id,
              serialNumber: matchedSlip.serialNumber,
              date: normalizeDateOnly(matchedSlip.date),
              baleCount: matchedSlip.baleCount || 0,
            });
          }
        }

        // Also match order-linked packing slips that mention this quality
        const nameLower = resolvedName.toLowerCase();
        for (const slip of orderSlips) {
          if (linkedSlipMap.has(slip.id)) continue;
          const mentionsItem = (slip.items || []).some((si) => {
            const qn = (si.qualityName || '').trim().toLowerCase();
            const desc = (si.itemDescription || '').trim().toLowerCase();
            return (
              qn === nameLower ||
              qn.includes(nameLower) ||
              nameLower.includes(qn) ||
              (resolvedSku && desc.includes(resolvedSku.toLowerCase()))
            );
          });
          if (mentionsItem || orderSlips.length === 1) {
            linkedSlipMap.set(slip.id, {
              id: slip.id,
              serialNumber: slip.serialNumber,
              date: normalizeDateOnly(slip.date),
              baleCount: slip.baleCount || 0,
            });
          }
        }

        const linkedSlips = Array.from(linkedSlipMap.values()).sort((a, b) =>
          b.date.localeCompare(a.date)
        );
        const latestSlipDate = linkedSlips[0]?.date || '';

        // Compute supplied quantity inside the active date window
        let suppliedInWindow = totalDispatched;
        let effectiveSupplyDate = latestSlipDate || orderFallbackDate;

        if (dispatchLogEntries.length > 0) {
          let latestEntryDate = '';
          let loggedTotal = 0;
          let windowTotal = 0;
          let latestWindowDate = '';

          for (const de of dispatchLogEntries) {
            const dIso = normalizeDateOnly(de.date) || latestSlipDate || orderFallbackDate;
            const delta = Number(de.qtyDelta || 0);
            loggedTotal += delta;
            if (dIso && (!latestEntryDate || dIso > latestEntryDate)) {
              latestEntryDate = dIso;
            }
            if (isInDateWindow(dIso)) {
              windowTotal += delta;
              if (dIso && (!latestWindowDate || dIso > latestWindowDate)) {
                latestWindowDate = dIso;
              }
            }
          }

          // Attribute any legacy pre-log baseline dispatch to fallback date
          const unloggedBaseline = Math.max(0, totalDispatched - Math.max(0, loggedTotal));
          if (unloggedBaseline > 0 && isInDateWindow(latestSlipDate || orderFallbackDate)) {
            windowTotal += unloggedBaseline;
            if (!latestWindowDate) {
              latestWindowDate = latestSlipDate || orderFallbackDate;
            }
          }

          if (hasDateWindow) {
            suppliedInWindow = Math.max(0, Math.min(totalDispatched, windowTotal));
            effectiveSupplyDate = latestWindowDate || latestEntryDate || effectiveSupplyDate;
          } else {
            effectiveSupplyDate = latestEntryDate || effectiveSupplyDate;
          }
        } else if (hasDateWindow) {
          if (!isInDateWindow(effectiveSupplyDate)) {
            suppliedInWindow = 0;
          }
        }

        if (suppliedInWindow <= 0) return;

        const rate = Number(line.rate || 0);
        entries.push({
          entryKey: `order:${order.id}:${lineIdx}`,
          source: 'order_dispatch',
          itemKey,
          itemId: resolvedItemId,
          sku: resolvedSku,
          itemName: resolvedName,
          subQuality,
          category,
          shade,
          unit,
          orderId: order.id,
          orderNumber: order.globalOrderNumber || order.id,
          partyOrderNumber: order.partyOrderNumber || '',
          orderStatus: order.status,
          partyId: order.partyId || '',
          partyName: order.partyName || 'Unknown Party',
          suppliedQty: suppliedInWindow,
          totalLineSuppliedQty: totalDispatched,
          orderedQty,
          remainingQty,
          fulfillmentPct,
          rate,
          suppliedValue: suppliedInWindow * rate,
          supplyDate: effectiveSupplyDate,
          linkedSlips,
          baleOrChalanRefs: Array.from(baleRefSet),
        });
      });
    }

    // 2. Standalone Packing Slips not linked to an active Sales Order (captures direct dispatches)
    for (const slip of packingSlips) {
      if (slip.orderId && activeOrderIds.has(slip.orderId)) continue;
      const slipDate = normalizeDateOnly(slip.date);
      if (hasDateWindow && !isInDateWindow(slipDate)) continue;

      (slip.items || []).forEach((si, idx) => {
        const qty = Number(si.quantity || 0);
        if (qty <= 0) return;

        const qualityName = (si.qualityName || '').trim() || 'Direct Supply Item';
        const catalog = resolveCatalogItem(undefined, undefined, qualityName);
        const category = (catalog?.group || catalog?.category || '').trim();
        const resolvedItemId = catalog?.id || '';
        const resolvedSku = catalog?.sku || catalog?.itemCode || '';
        const itemKey = normalizeQualityKey(resolvedItemId, resolvedSku, qualityName);
        const unit = (si.unit || catalog?.unit || 'Mtrs').trim();
        const shade = (si.itemDescription || '').trim() || 'Standard';
        const rate = Number(si.rate || 0);

        entries.push({
          entryKey: `slip:${slip.id}:${idx}`,
          source: 'direct_packing_slip',
          itemKey,
          itemId: resolvedItemId,
          sku: resolvedSku,
          itemName: catalog?.name || qualityName,
          subQuality: '',
          category,
          shade,
          unit,
          orderId: '',
          orderNumber: slip.serialNumber || slip.id,
          partyOrderNumber: slip.partySerialNumber || '',
          orderStatus: 'Direct Slip',
          partyId: slip.partyId || '',
          partyName: slip.partyName || 'Unknown Party',
          suppliedQty: qty,
          totalLineSuppliedQty: qty,
          orderedQty: qty,
          remainingQty: 0,
          fulfillmentPct: 100,
          rate,
          suppliedValue: Number(si.total || qty * rate),
          supplyDate: slipDate,
          linkedSlips: [
            {
              id: slip.id,
              serialNumber: slip.serialNumber,
              date: slipDate,
              baleCount: slip.baleCount || 0,
            },
          ],
          baleOrChalanRefs: slip.lrNumber ? [`LR ${slip.lrNumber}`] : [],
          directSlip: slip,
        });
      });
    }

    return entries;
  }, [orders, packingSlips, catalogLookup, effectiveDateRange, hasDateWindow]);

  // Dynamic filter dropdown options computed from date-scoped entries
  const filterOptions = useMemo(() => {
    const categories = new Map<string, number>();
    const shades = new Map<string, number>();
    const parties = new Map<string, { id: string; name: string; count: number }>();
    let uncategorizedCount = 0;

    for (const e of rawSupplyEntries) {
      if (e.category) {
        categories.set(e.category, (categories.get(e.category) || 0) + 1);
      } else {
        uncategorizedCount += 1;
      }

      if (e.shade) {
        shades.set(e.shade, (shades.get(e.shade) || 0) + 1);
      }

      const pKey = (e.partyId || e.partyName).toLowerCase();
      const existingParty = parties.get(pKey);
      if (existingParty) {
        existingParty.count += 1;
      } else {
        parties.set(pKey, {
          id: e.partyId || e.partyName,
          name: e.partyName,
          count: 1,
        });
      }
    }

    const categoryList = Array.from(categories.entries())
      .map(([value, count]) => ({ value, label: value, count }))
      .sort((a, b) => a.label.localeCompare(b.label));
    if (uncategorizedCount > 0) {
      categoryList.push({
        value: UNCATEGORIZED_VALUE,
        label: 'Uncategorized',
        count: uncategorizedCount,
      });
    }

    const shadeList = Array.from(shades.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value.localeCompare(b.value));

    const partyList = Array.from(parties.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    return { categoryList, shadeList, partyList };
  }, [rawSupplyEntries]);

  // Apply Search, Category, Shade, and Party filters at entry level
  const filteredEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return rawSupplyEntries.filter((e) => {
      if (selectedCategory === UNCATEGORIZED_VALUE) {
        if (e.category !== '') return false;
      } else if (selectedCategory !== 'ALL') {
        if (e.category.toLowerCase() !== selectedCategory.toLowerCase()) return false;
      }

      if (
        selectedShade !== 'ALL' &&
        e.shade.toLowerCase() !== selectedShade.toLowerCase()
      ) {
        return false;
      }

      if (selectedParty !== 'ALL') {
        const entryPartyKey = e.partyId || e.partyName;
        if (entryPartyKey !== selectedParty) return false;
      }

      if (!q) return true;

      return (
        e.itemName.toLowerCase().includes(q) ||
        e.sku.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.shade.toLowerCase().includes(q) ||
        e.subQuality.toLowerCase().includes(q) ||
        e.partyName.toLowerCase().includes(q) ||
        e.orderNumber.toLowerCase().includes(q) ||
        e.partyOrderNumber.toLowerCase().includes(q) ||
        e.linkedSlips.some((s) => s.serialNumber.toLowerCase().includes(q)) ||
        e.baleOrChalanRefs.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [rawSupplyEntries, searchText, selectedCategory, selectedShade, selectedParty]);

  // Group filtered entries by Quality
  const qualityGroups = useMemo<SupplyQualityGroup[]>(() => {
    const map = new Map<
      string,
      {
        key: string;
        itemId: string;
        sku: string;
        itemName: string;
        category: string;
        catalogItem?: CatalogItem;
        unitMap: Map<string, { supplied: number; ordered: number; remaining: number }>;
        totalSuppliedQty: number;
        totalOrderedQty: number;
        totalRemainingQty: number;
        totalSuppliedValue: number;
        shadeSet: Set<string>;
        partySet: Set<string>;
        orderSet: Set<string>;
        slipSet: Set<string>;
        latestSupplyDate: string;
        entries: SupplyEntry[];
      }
    >();

    for (const e of filteredEntries) {
      let grp = map.get(e.itemKey);
      if (!grp) {
        grp = {
          key: e.itemKey,
          itemId: e.itemId,
          sku: e.sku,
          itemName: e.itemName,
          category: e.category,
          catalogItem: resolveCatalogItem(e.itemId, e.sku, e.itemName),
          unitMap: new Map(),
          totalSuppliedQty: 0,
          totalOrderedQty: 0,
          totalRemainingQty: 0,
          totalSuppliedValue: 0,
          shadeSet: new Set(),
          partySet: new Set(),
          orderSet: new Set(),
          slipSet: new Set(),
          latestSupplyDate: '',
          entries: [],
        };
        map.set(e.itemKey, grp);
      }

      const unitAgg = grp.unitMap.get(e.unit) || {
        supplied: 0,
        ordered: 0,
        remaining: 0,
      };
      unitAgg.supplied += e.suppliedQty;
      unitAgg.ordered += e.orderedQty;
      unitAgg.remaining += e.remainingQty;
      grp.unitMap.set(e.unit, unitAgg);

      grp.totalSuppliedQty += e.suppliedQty;
      grp.totalOrderedQty += e.orderedQty;
      grp.totalRemainingQty += e.remainingQty;
      grp.totalSuppliedValue += e.suppliedValue;

      if (e.shade) grp.shadeSet.add(e.shade);
      grp.partySet.add((e.partyId || e.partyName).toLowerCase());
      if (e.orderId) grp.orderSet.add(e.orderId);
      for (const s of e.linkedSlips) grp.slipSet.add(s.id);
      if (e.supplyDate && (!grp.latestSupplyDate || e.supplyDate > grp.latestSupplyDate)) {
        grp.latestSupplyDate = e.supplyDate;
      }
      grp.entries.push(e);
    }

    const result: SupplyQualityGroup[] = Array.from(map.values()).map((grp) => {
      const unitTotals = Array.from(grp.unitMap.entries())
        .map(([unit, stats]) => ({ unit, ...stats }))
        .sort((a, b) => b.supplied - a.supplied);

      const totalSuppliedForPct = grp.entries.reduce(
        (sum, entry) => sum + entry.totalLineSuppliedQty,
        0
      );
      const fulfillmentPct =
        grp.totalOrderedQty > 0
          ? Math.min(100, Math.round((totalSuppliedForPct / grp.totalOrderedQty) * 100))
          : 100;

      grp.entries.sort((a, b) => {
        const dateCmp = b.supplyDate.localeCompare(a.supplyDate);
        if (dateCmp !== 0) return dateCmp;
        return b.suppliedQty - a.suppliedQty;
      });

      return {
        key: grp.key,
        itemId: grp.itemId,
        sku: grp.sku,
        itemName: grp.itemName,
        category: grp.category,
        catalogItem: grp.catalogItem,
        primaryUnit: unitTotals[0]?.unit || 'Mtrs',
        unitTotals,
        totalSuppliedQty: grp.totalSuppliedQty,
        totalOrderedQty: grp.totalOrderedQty,
        totalRemainingQty: grp.totalRemainingQty,
        totalSuppliedValue: grp.totalSuppliedValue,
        fulfillmentPct,
        shades: Array.from(grp.shadeSet).sort((a, b) => a.localeCompare(b)),
        partyCount: grp.partySet.size,
        orderCount: grp.orderSet.size,
        slipCount: grp.slipSet.size,
        latestSupplyDate: grp.latestSupplyDate,
        entries: grp.entries,
      };
    });

    result.sort((a, b) => {
      if (sortBy === 'latest_date') {
        const cmp = b.latestSupplyDate.localeCompare(a.latestSupplyDate);
        if (cmp !== 0) return cmp;
        return b.totalSuppliedQty - a.totalSuppliedQty;
      }
      if (sortBy === 'name_asc') return a.itemName.localeCompare(b.itemName);
      if (sortBy === 'fulfillment_desc') {
        if (b.fulfillmentPct !== a.fulfillmentPct) {
          return b.fulfillmentPct - a.fulfillmentPct;
        }
        return b.totalSuppliedQty - a.totalSuppliedQty;
      }
      if (sortBy === 'balance_desc') {
        if (b.totalRemainingQty !== a.totalRemainingQty) {
          return b.totalRemainingQty - a.totalRemainingQty;
        }
        return b.totalSuppliedQty - a.totalSuppliedQty;
      }
      if (b.totalSuppliedQty !== a.totalSuppliedQty) {
        return b.totalSuppliedQty - a.totalSuppliedQty;
      }
      return a.itemName.localeCompare(b.itemName);
    });

    return result;
  }, [filteredEntries, sortBy, catalogLookup]);

  // Aggregate KPI strip numbers
  const kpi = useMemo(() => {
    const unitMap = new Map<string, { supplied: number; remaining: number }>();
    let totalOrdered = 0;
    let totalLineSupplied = 0;
    let totalValue = 0;
    let completedLineCount = 0;
    const partySet = new Set<string>();
    const slipSet = new Set<string>();

    for (const e of filteredEntries) {
      const cur = unitMap.get(e.unit) || { supplied: 0, remaining: 0 };
      cur.supplied += e.suppliedQty;
      cur.remaining += e.remainingQty;
      unitMap.set(e.unit, cur);
      totalOrdered += e.orderedQty;
      totalLineSupplied += e.totalLineSuppliedQty;
      totalValue += e.suppliedValue;
      if (e.remainingQty <= 0) completedLineCount += 1;
      partySet.add((e.partyId || e.partyName).toLowerCase());
      for (const s of e.linkedSlips) slipSet.add(s.id);
    }

    const unitTotals = Array.from(unitMap.entries())
      .map(([unit, stats]) => ({ unit, ...stats }))
      .sort((a, b) => b.supplied - a.supplied);

    const fulfillmentPct =
      totalOrdered > 0
        ? Math.min(100, Math.round((totalLineSupplied / totalOrdered) * 100))
        : filteredEntries.length > 0
          ? 100
          : 0;

    return {
      unitTotals,
      qualityCount: qualityGroups.length,
      entryCount: filteredEntries.length,
      partyCount: partySet.size,
      slipCount: slipSet.size,
      fulfillmentPct,
      completedLineCount,
      totalValue,
    };
  }, [filteredEntries, qualityGroups.length]);

  const slipLookup = useMemo(() => {
    const map = new Map<string, PackingSlip>();
    for (const slip of packingSlips) map.set(slip.id, slip);
    return map;
  }, [packingSlips]);

  const hasActiveFilters =
    Boolean(searchText.trim()) ||
    datePreset !== 'all' ||
    selectedCategory !== 'ALL' ||
    selectedShade !== 'ALL' ||
    selectedParty !== 'ALL';

  const allExpanded =
    qualityGroups.length > 0 && qualityGroups.every((g) => Boolean(expandedKeys[g.key]));

  function toggleExpand(key: string) {
    setExpandedKeys((prev) => ({
      ...prev,
      [key]: !(prev[key] ?? false),
    }));
  }

  function handleToggleExpandAll() {
    if (allExpanded) {
      setExpandedKeys({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of qualityGroups) next[g.key] = true;
      setExpandedKeys(next);
    }
  }

  function handleResetFilters() {
    onSearchChange('');
    setDatePreset('all');
    setCustomFrom('');
    setCustomTo('');
    setSelectedCategory('ALL');
    setSelectedShade('ALL');
    setSelectedParty('ALL');
  }

  return (
    <div className="space-y-5">
      {/* Top 4-Card KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#D8E0EE] rounded-[4px] px-4 py-3.5">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Total Supplied Quantity
          </div>
          {kpi.unitTotals.length === 0 ? (
            <div className="text-xl font-bold text-[#14204A] font-mono tabular-nums mt-1">
              0
            </div>
          ) : (
            <div className="mt-1 space-y-0.5">
              <div className="text-xl font-bold text-[#14204A] font-mono tabular-nums">
                {formatQty(kpi.unitTotals[0].supplied)}{' '}
                <span className="text-xs font-medium text-[#5C6B8A]">
                  {kpi.unitTotals[0].unit}
                </span>
              </div>
              {kpi.unitTotals.length > 1 && (
                <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                  {kpi.unitTotals
                    .slice(1)
                    .map((u) => `${formatQty(u.supplied)} ${u.unit}`)
                    .join(' · ')}
                </div>
              )}
            </div>
          )}
          <div className="text-[11px] text-[#5C6B8A] mt-1 font-mono tabular-nums">
            {kpi.totalValue > 0 ? formatMoney(kpi.totalValue, currency) : 'Value —'}
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-[4px] px-4 py-3.5">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Supplied Qualities
          </div>
          <div className="text-xl font-bold text-[#14204A] font-mono tabular-nums mt-1">
            {kpi.qualityCount}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-1">
            <span className="font-mono tabular-nums">{kpi.entryCount}</span> supply lines ·{' '}
            <span className="font-mono tabular-nums">{kpi.partyCount}</span> parties
            {kpi.slipCount > 0 ? (
              <>
                {' '}
                · <span className="font-mono tabular-nums">{kpi.slipCount}</span> slips
              </>
            ) : null}
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-[4px] px-4 py-3.5">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Fulfillment Progress
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-xl font-bold text-[#14204A] font-mono tabular-nums">
              {kpi.fulfillmentPct}%
            </span>
            <span className="text-[11px] font-medium text-emerald-700 font-mono tabular-nums">
              {kpi.completedLineCount}/{kpi.entryCount} Complete
            </span>
          </div>
          <div className="w-full h-1.5 bg-[#E6ECF6] rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-600 transition-all duration-200"
              style={{ width: `${kpi.fulfillmentPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-[4px] px-4 py-3.5">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Remaining Open Balance
          </div>
          {kpi.unitTotals.length === 0 ? (
            <div className="text-xl font-bold text-[#14204A] font-mono tabular-nums mt-1">
              0
            </div>
          ) : (
            <div className="mt-1 space-y-0.5">
              <div className="text-xl font-bold text-[#14204A] font-mono tabular-nums">
                {formatQty(kpi.unitTotals[0].remaining)}{' '}
                <span className="text-xs font-medium text-[#5C6B8A]">
                  {kpi.unitTotals[0].unit}
                </span>
              </div>
              {kpi.unitTotals.length > 1 && (
                <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                  {kpi.unitTotals
                    .slice(1)
                    .map((u) => `${formatQty(u.remaining)} ${u.unit}`)
                    .join(' · ')}
                </div>
              )}
            </div>
          )}
          <div className="text-[11px] text-[#5C6B8A] mt-1">
            {hasDateWindow ? 'Across orders supplied in window' : 'Across all supplied orders'}
          </div>
        </div>
      </div>

      {/* Filter & Controls Toolbar */}
      <div className="bg-white border border-[#D8E0EE] rounded-[4px] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search quality, SKU, shade, party, order #, packing slip #..."
              className="arcline-input w-full pl-8 pr-8 py-1.5 text-xs"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Date Range Presets */}
          <div className="flex items-center gap-1 p-0.5 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] shrink-0 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'today', label: 'Today' },
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: 'month', label: 'This Month' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDatePreset(preset.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-[3px] whitespace-nowrap transition-colors cursor-pointer ${
                  datePreset === preset.id
                    ? 'bg-[#14204A] text-white'
                    : 'text-[#4B5B7A] hover:text-[#14204A]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Expand / Collapse All */}
          <button
            type="button"
            onClick={handleToggleExpandAll}
            disabled={qualityGroups.length === 0}
            className="btn-secondary px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {allExpanded ? (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5" />
                Collapse All
              </>
            ) : (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5" />
                Expand All
              </>
            )}
          </button>
        </div>

        {/* Second Filter Row: Custom Dates + Category + Shade + Party + Sort */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EDF1F8]">
          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C6B8A] mr-0.5">
            <Filter className="w-3 h-3" />
            Filters
          </div>

          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#5C6B8A]" />
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="Supply from date"
                className="arcline-input text-xs font-mono py-1 px-2"
              />
              <span className="text-xs text-[#5C6B8A]">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="Supply to date"
                className="arcline-input text-xs font-mono py-1 px-2"
              />
            </div>
          )}

          {/* Quality / Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter by quality category"
            className="arcline-input text-xs py-1.5 px-2.5 min-w-[140px]"
          >
            <option value="ALL">All Categories</option>
            {filterOptions.categoryList.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label} ({c.count})
              </option>
            ))}
          </select>

          {/* Shade Filter */}
          <select
            value={selectedShade}
            onChange={(e) => setSelectedShade(e.target.value)}
            aria-label="Filter by shade"
            className="arcline-input text-xs py-1.5 px-2.5 min-w-[130px]"
          >
            <option value="ALL">All Shades</option>
            {filterOptions.shadeList.map((s) => (
              <option key={s.value} value={s.value}>
                {s.value} ({s.count})
              </option>
            ))}
          </select>

          {/* Party Filter */}
          <select
            value={selectedParty}
            onChange={(e) => setSelectedParty(e.target.value)}
            aria-label="Filter by party"
            className="arcline-input text-xs py-1.5 px-2.5 min-w-[160px] max-w-[230px]"
          >
            <option value="ALL">All Parties</option>
            {filterOptions.partyList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.count})
              </option>
            ))}
          </select>

          {/* Sort */}
          <div className="flex items-center gap-1.5 ml-auto">
            <ArrowUpDown className="w-3.5 h-3.5 text-[#5C6B8A]" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SupplySortKey)}
              aria-label="Sort supply qualities"
              className="arcline-input text-xs py-1.5 px-2.5"
            >
              <option value="supplied_desc">Highest Supplied Qty</option>
              <option value="latest_date">Latest Supply Date</option>
              <option value="name_asc">Quality Name (A–Z)</option>
              <option value="fulfillment_desc">Highest Fulfillment %</option>
              <option value="balance_desc">Highest Remaining Balance</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#C8102E] hover:bg-rose-50 rounded-[4px] whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quality-Wise Supply Table */}
      {qualityGroups.length === 0 ? (
        <div className="bg-white border border-[#D8E0EE] rounded-[4px] px-6 py-12 text-center">
          <div className="w-10 h-10 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] text-[#4B5B7A] flex items-center justify-center mx-auto mb-3">
            <PackageCheck className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-[#14204A]">
            {hasActiveFilters
              ? 'No supplied quantities match your filters'
              : 'No supplied quantities logged yet'}
          </h3>
          <p className="text-xs text-[#5C6B8A] max-w-md mx-auto mt-1">
            {hasActiveFilters
              ? 'Try widening your date window or clearing the category, shade, or party filters.'
              : 'Once quantities are dispatched from Queue, Sales Orders, or Packing Slips, quality-wise supply totals and party breakdowns will appear here automatically.'}
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn-primary px-3.5 py-2 text-xs"
              >
                Reset All Filters
              </button>
            ) : onNavigateToQueue ? (
              <button
                type="button"
                onClick={onNavigateToQueue}
                className="btn-primary px-3.5 py-2 text-xs"
              >
                Open Queue to Dispatch
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#D8E0EE] rounded-[4px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[11px] font-semibold text-[#4B5B7A]">
                  <th className="py-2.5 pl-4 pr-3 w-[38%]">Quality &amp; Shades</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Supplied Qty</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Ordered / Balance
                  </th>
                  <th className="py-2.5 px-3 w-[190px] whitespace-nowrap">Fulfillment</th>
                  <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                    Latest Supply
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6ECF6]">
                {qualityGroups.map((group) => {
                  const isExpanded = Boolean(expandedKeys[group.key]);
                  const isComplete = group.totalRemainingQty <= 0;
                  const shadePreview =
                    group.shades.length <= 3
                      ? group.shades.join(', ')
                      : `${group.shades.slice(0, 3).join(', ')} +${group.shades.length - 3}`;

                  return (
                    <React.Fragment key={group.key}>
                      <tr
                        onClick={() => toggleExpand(group.key)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded ? 'bg-[#F8FAFD]' : 'hover:bg-[#FAFBFD]'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-3 align-top">
                          <div className="flex items-start gap-2.5">
                            <span className="mt-0.5 text-[#5C6B8A] shrink-0">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-[#14204A]" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center flex-wrap gap-2">
                                {onOpenItemProfile ? (
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      onOpenItemProfile({
                                        itemId: group.itemId || undefined,
                                        itemName: group.itemName,
                                        sku: group.sku || undefined,
                                      });
                                    }}
                                    className="text-sm font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                    title={`Open ${group.itemName} item profile`}
                                  >
                                    {group.itemName}
                                  </button>
                                ) : (
                                  <span className="text-sm font-semibold text-[#14204A]">
                                    {group.itemName}
                                  </span>
                                )}
                                {group.catalogItem?.itemBadge ? (
                                  <ItemBadge badge={group.catalogItem.itemBadge} />
                                ) : null}
                              </div>

                              <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                {group.sku ? (
                                  <span className="font-mono text-[#4B5B7A]">{group.sku}</span>
                                ) : null}
                                {group.sku && group.category ? (
                                  <span aria-hidden="true">·</span>
                                ) : null}
                                {group.category ? <span>{group.category}</span> : null}
                                {(group.sku || group.category) && shadePreview ? (
                                  <span aria-hidden="true">·</span>
                                ) : null}
                                {shadePreview ? <span>Shades: {shadePreview}</span> : null}
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {group.partyCount}{' '}
                                  {group.partyCount === 1 ? 'party' : 'parties'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {group.entries.length}{' '}
                                  {group.entries.length === 1 ? 'line' : 'lines'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                          {group.unitTotals.map((ut) => (
                            <div
                              key={ut.unit}
                              className="font-mono tabular-nums text-sm font-bold text-[#14204A]"
                            >
                              {formatQty(ut.supplied)}{' '}
                              <span className="text-[11px] font-medium text-[#5C6B8A]">
                                {ut.unit}
                              </span>
                            </div>
                          ))}
                          {group.totalSuppliedValue > 0 && (
                            <div className="font-mono tabular-nums text-[11px] text-[#5C6B8A] mt-0.5">
                              {formatMoney(group.totalSuppliedValue, currency)}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                          {group.unitTotals.map((ut) => (
                            <div key={ut.unit} className="space-y-0.5">
                              <div className="font-mono tabular-nums text-xs text-[#4B5B7A]">
                                Ord {formatQty(ut.ordered)} {ut.unit}
                              </div>
                              <div
                                className={`font-mono tabular-nums text-[11px] font-medium ${
                                  ut.remaining > 0 ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                {ut.remaining > 0
                                  ? `Bal ${formatQty(ut.remaining)} ${ut.unit}`
                                  : 'Settled (0 Bal)'}
                              </div>
                            </div>
                          ))}
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span
                              className={`font-medium ${
                                isComplete ? 'text-emerald-700' : 'text-[#14204A]'
                              }`}
                            >
                              {isComplete ? 'Complete' : 'Partial'}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                              {group.fulfillmentPct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-[#E6ECF6] rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-200 ${
                                isComplete ? 'bg-emerald-600' : 'bg-[#14204A]'
                              }`}
                              style={{ width: `${group.fulfillmentPct}%` }}
                            />
                          </div>
                        </td>

                        <td className="py-3 pl-3 pr-4 text-right align-top whitespace-nowrap">
                          <div className="font-mono tabular-nums text-xs text-[#14204A]">
                            {group.latestSupplyDate || '—'}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                            {group.slipCount > 0
                              ? `${group.slipCount} packing ${
                                  group.slipCount === 1 ? 'slip' : 'slips'
                                }`
                              : `${group.orderCount} ${
                                  group.orderCount === 1 ? 'order' : 'orders'
                                }`}
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Order & Party Breakdown Sub-Table */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={5} className="p-0 bg-[#F8FAFC]">
                            <div className="border-t border-[#E1E8F4] pl-10 pr-4 py-3 overflow-x-auto">
                              <table className="w-full text-left border-collapse">
                                <thead>
                                  <tr className="border-b border-[#DCE4F2] text-[10px] font-semibold text-[#5C6B8A]">
                                    <th className="py-1.5 pr-3 whitespace-nowrap">
                                      Order / Slip
                                    </th>
                                    <th className="py-1.5 px-3 whitespace-nowrap">Party</th>
                                    <th className="py-1.5 px-3 whitespace-nowrap">
                                      Shade / Sub-Quality
                                    </th>
                                    <th className="py-1.5 px-3 whitespace-nowrap">
                                      Supply Date &amp; Ref
                                    </th>
                                    <th className="py-1.5 px-3 text-right whitespace-nowrap">
                                      Supplied
                                    </th>
                                    <th className="py-1.5 px-3 text-right whitespace-nowrap">
                                      Ordered / Bal
                                    </th>
                                    <th className="py-1.5 pl-3 text-right whitespace-nowrap">
                                      Status
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#E9EFF8] text-xs">
                                  {group.entries.map((entry) => {
                                    const entryDone = entry.remainingQty <= 0;
                                    return (
                                      <tr
                                        key={entry.entryKey}
                                        className="hover:bg-white/80 transition-colors"
                                      >
                                        <td className="py-2 pr-3 whitespace-nowrap align-top">
                                          {entry.source === 'order_dispatch' ? (
                                            <div>
                                              <button
                                                type="button"
                                                onClick={() => onOpenOrder(entry.orderId)}
                                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                                title={`Open order ${entry.orderNumber}`}
                                              >
                                                {entry.orderNumber}
                                                <ExternalLink className="w-3 h-3 opacity-60" />
                                              </button>
                                              {entry.partyOrderNumber && (
                                                <div className="text-[10px] font-mono text-[#5C6B8A]">
                                                  PO {entry.partyOrderNumber}
                                                </div>
                                              )}
                                            </div>
                                          ) : (
                                            <div>
                                              {entry.directSlip && onInspectPackingSlip ? (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    onInspectPackingSlip(entry.directSlip!)
                                                  }
                                                  className="inline-flex items-center gap-1 font-mono font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                                >
                                                  <ClipboardList className="w-3 h-3 text-[#C8102E]" />
                                                  {entry.orderNumber}
                                                </button>
                                              ) : (
                                                <span className="font-mono font-semibold text-[#14204A]">
                                                  {entry.orderNumber}
                                                </span>
                                              )}
                                              <div className="text-[10px] text-[#5C6B8A]">
                                                Direct Packing Slip
                                              </div>
                                            </div>
                                          )}
                                        </td>

                                        <td className="py-2 px-3 align-top">
                                          {onOpenPartyProfile ? (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onOpenPartyProfile({
                                                  partyId: entry.partyId || undefined,
                                                  partyName: entry.partyName,
                                                })
                                              }
                                              className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                              title={`Open ${entry.partyName} profile`}
                                            >
                                              {entry.partyName}
                                            </button>
                                          ) : (
                                            <span className="font-medium text-[#14204A]">
                                              {entry.partyName}
                                            </span>
                                          )}
                                        </td>

                                        <td className="py-2 px-3 align-top text-[#2D3B63]">
                                          <span>{entry.shade}</span>
                                          {entry.subQuality ? (
                                            <span className="text-[#5C6B8A]">
                                              {' '}
                                              · {entry.subQuality}
                                            </span>
                                          ) : null}
                                        </td>

                                        <td className="py-2 px-3 align-top">
                                          <div className="font-mono tabular-nums text-[11px] text-[#14204A]">
                                            {entry.supplyDate || '—'}
                                          </div>
                                          {(entry.linkedSlips.length > 0 ||
                                            entry.baleOrChalanRefs.length > 0) && (
                                            <div className="text-[10px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                              {entry.linkedSlips.map((ls) => {
                                                const fullSlip = slipLookup.get(ls.id);
                                                return fullSlip && onInspectPackingSlip ? (
                                                  <button
                                                    key={ls.id}
                                                    type="button"
                                                    onClick={() =>
                                                      onInspectPackingSlip(fullSlip)
                                                    }
                                                    className="font-mono text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                                    title={`Inspect Packing Slip ${ls.serialNumber}`}
                                                  >
                                                    {ls.serialNumber}
                                                    {ls.baleCount > 0
                                                      ? ` (${ls.baleCount}B)`
                                                      : ''}
                                                  </button>
                                                ) : (
                                                  <span key={ls.id} className="font-mono">
                                                    {ls.serialNumber}
                                                  </span>
                                                );
                                              })}
                                              {entry.baleOrChalanRefs.length > 0 && (
                                                <span className="font-mono">
                                                  {entry.baleOrChalanRefs.slice(0, 2).join(', ')}
                                                </span>
                                              )}
                                            </div>
                                          )}
                                        </td>

                                        <td className="py-2 px-3 text-right align-top whitespace-nowrap font-mono tabular-nums font-semibold text-[#14204A]">
                                          {formatQty(entry.suppliedQty)}{' '}
                                          <span className="text-[10px] font-normal text-[#5C6B8A]">
                                            {entry.unit}
                                          </span>
                                          {hasDateWindow &&
                                            entry.totalLineSuppliedQty !==
                                              entry.suppliedQty && (
                                              <div className="text-[10px] font-normal text-[#5C6B8A]">
                                                Total {formatQty(entry.totalLineSuppliedQty)}
                                              </div>
                                            )}
                                        </td>

                                        <td className="py-2 px-3 text-right align-top whitespace-nowrap font-mono tabular-nums">
                                          <div className="text-[11px] text-[#4B5B7A]">
                                            {formatQty(entry.orderedQty)} {entry.unit}
                                          </div>
                                          <div
                                            className={`text-[10px] font-medium ${
                                              entry.remainingQty > 0
                                                ? 'text-amber-700'
                                                : 'text-emerald-700'
                                            }`}
                                          >
                                            {entry.remainingQty > 0
                                              ? `Bal ${formatQty(entry.remainingQty)}`
                                              : '0 Bal'}
                                          </div>
                                        </td>

                                        <td className="py-2 pl-3 text-right align-top whitespace-nowrap">
                                          <span
                                            className={`font-mono tabular-nums text-[11px] font-semibold ${
                                              entryDone
                                                ? 'text-emerald-700'
                                                : 'text-[#14204A]'
                                            }`}
                                          >
                                            {entry.fulfillmentPct}%{' '}
                                            <span className="font-sans font-medium">
                                              {entryDone ? 'Supplied' : 'Partial'}
                                            </span>
                                          </span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
