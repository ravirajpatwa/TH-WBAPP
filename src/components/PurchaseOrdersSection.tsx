import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  BellRing,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Link2,
  Link2Off,
  PackageCheck,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  computeContiguousItemGroups,
  computePurchaseMetrics,
  computePurchaseOrderReceiptSummary,
  CreatePurchaseOrderInput,
  CreateVendorInput,
  CurrencyCode,
  DEFAULT_SUB_QUALITY,
  formatMoney,
  formatPurchaseOrderNumber,
  formatQualityWithSub,
  generateNextVendorCode,
  getItemSubQualities,
  getPurchaseLineReceiptKey,
  getPurchaseOrderStatusDotClass,
  getPurchaseOrderStatusTextClass,
  getRolePermissions,
  getSubQualityOptions,
  GlobalCounter,
  GODOWN_LABELS,
  GodownCode,
  GODOWNS,
  MyDayReminderDraft,
  parseSubQualities,
  PURCHASE_ORDER_STATUSES,
  PurchaseEntry,
  PurchaseLineItem,
  PurchaseOrder,
  PurchaseOrderStatus,
  SalesOrder,
  UNITS,
  UserRole,
  Vendor,
} from '../types';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';
import { SubQualityCombobox } from './SubQualityCombobox';

export interface PurchaseOrdersSectionProps {
  role: UserRole;
  currency: CurrencyCode;
  vendors: Vendor[];
  purchaseOrders: PurchaseOrder[];
  purchases: PurchaseEntry[];
  salesOrders: SalesOrder[];
  poCounter: GlobalCounter;
  catalogItems: CatalogItem[];
  openNewSignal: number;
  onCreatePurchaseOrder: (input: CreatePurchaseOrderInput) => Promise<PurchaseOrder>;
  onUpdatePurchaseOrder: (
    existing: PurchaseOrder,
    input: CreatePurchaseOrderInput
  ) => Promise<void>;
  onUpdatePurchaseOrderStatus: (
    po: PurchaseOrder,
    status: PurchaseOrderStatus
  ) => Promise<void>;
  onDeletePurchaseOrder: (po: PurchaseOrder) => Promise<void>;
  onPrintPurchaseOrder: (
    po: PurchaseOrder,
    action?: VoucherQuickAction
  ) => void;
  onReceiveGoodsFromPO: (po: PurchaseOrder) => void;
  onOpenPurchaseDetail: (purchaseId: string) => void;
  onOpenSalesOrder?: (orderId: string) => void;
  onRemindInMyDay?: (draft: MyDayReminderDraft) => void;
  onCreateVendorInline: (input: CreateVendorInput) => Promise<Vendor>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const EMPTY_PO_LINE = (sr = 1): PurchaseLineItem => ({
  sr,
  quality: '',
  subQuality: DEFAULT_SUB_QUALITY,
  description: '',
  quantity: 0,
  unit: 'Mtr',
  rate: 0,
  amount: 0,
});

export const PurchaseOrdersSection: React.FC<PurchaseOrdersSectionProps> = ({
  role,
  currency,
  vendors,
  purchaseOrders,
  purchases,
  salesOrders,
  poCounter,
  catalogItems,
  openNewSignal,
  onCreatePurchaseOrder,
  onUpdatePurchaseOrder,
  onUpdatePurchaseOrderStatus,
  onDeletePurchaseOrder,
  onPrintPurchaseOrder,
  onReceiveGoodsFromPO,
  onOpenPurchaseDetail,
  onOpenSalesOrder,
  onRemindInMyDay,
  onCreateVendorInline,
  onNotify,
}) => {
  const perms = getRolePermissions(role);
  const isStaff = perms.isStaff;
  const isAdminOrAbove = perms.isAdminOrAbove;

  // Filters
  const [search, setSearch] = useState('');
  const [godownFilter, setGodownFilter] = useState<'ALL' | GodownCode>('ALL');
  const [vendorFilter, setVendorFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PurchaseOrderStatus>('ALL');
  const [soLinkFilter, setSoLinkFilter] = useState<'ALL' | 'LINKED' | 'STANDALONE'>('ALL');

  // Create / Edit PO Drawer State
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingPO, setEditingPO] = useState<PurchaseOrder | null>(null);
  const [poDate, setPoDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [godown, setGodown] = useState<GodownCode>('G1');
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [poStatus, setPoStatus] = useState<PurchaseOrderStatus>('Issued');
  const [paymentTerms, setPaymentTerms] = useState('30 Days Credit');
  const [transportChargesInput, setTransportChargesInput] = useState('');
  const [roundOffInput, setRoundOffInput] = useState('');
  const [remarks, setRemarks] = useState('');
  const [lineItems, setLineItems] = useState<PurchaseLineItem[]>([EMPTY_PO_LINE(1)]);
  const [subQualityAutoOpen, setSubQualityAutoOpen] = useState<{
    rowIdx: number;
    nonce: number;
  }>({ rowIdx: -1, nonce: 0 });
  const [savingPO, setSavingPO] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Optional Sales Order Link State inside PO Drawer
  const [linkToSalesOrder, setLinkToSalesOrder] = useState(false);
  const [selectedSalesOrderId, setSelectedSalesOrderId] = useState('');
  const [salesOrderSearch, setSalesOrderSearch] = useState('');

  // Quick Add Vendor inside PO Drawer
  const [quickVendorOpen, setQuickVendorOpen] = useState(false);
  const [quickVendorName, setQuickVendorName] = useState('');
  const [quickVendorMarket, setQuickVendorMarket] = useState('');
  const [quickVendorPhone, setQuickVendorPhone] = useState('');
  const [savingQuickVendor, setSavingQuickVendor] = useState(false);

  // Detail & Delete Modal State
  const [detailPoId, setDetailPoId] = useState<string | null>(null);
  const [deletingPO, setDeletingPO] = useState<PurchaseOrder | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const detailPO = useMemo(
    () => purchaseOrders.find((p) => p.id === detailPoId) || null,
    [purchaseOrders, detailPoId]
  );

  const nextPoNumberPreview = useMemo(
    () =>
      formatPurchaseOrderNumber(
        poCounter.nextGlobalSeq || 1001,
        poCounter.prefix || 'PO'
      ),
    [poCounter]
  );

  // Receipt progress map for every PO
  const receiptMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computePurchaseOrderReceiptSummary>>();
    for (const po of purchaseOrders) {
      map.set(po.id, computePurchaseOrderReceiptSummary(po, purchases));
    }
    return map;
  }, [purchaseOrders, purchases]);

  // Quality suggestions combining catalog + past purchases + past POs
  const qualitySuggestions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const it of catalogItems) {
      const label = (it.displayName || it.name || '').trim();
      if (label && !seen.has(label.toLowerCase())) {
        seen.set(label.toLowerCase(), label);
      }
    }
    for (const p of purchases) {
      for (const item of p.items) {
        const label = (item.quality || '').trim();
        if (label && !seen.has(label.toLowerCase())) {
          seen.set(label.toLowerCase(), label);
        }
      }
    }
    for (const po of purchaseOrders) {
      for (const item of po.items) {
        const label = (item.quality || '').trim();
        if (label && !seen.has(label.toLowerCase())) {
          seen.set(label.toLowerCase(), label);
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [catalogItems, purchases, purchaseOrders]);

  // Sub-quality suggestions by quality name (catalog + past POs + past purchases + sales orders)
  const subQualitySuggestionsByQuality = useMemo(() => {
    const map = new Map<string, string[]>();
    const addSubs = (qualityLabel: string, subs: string[]) => {
      const k = qualityLabel.trim().toLowerCase();
      if (!k || subs.length === 0) return;
      map.set(k, parseSubQualities([...(map.get(k) || []), ...subs]));
    };
    for (const it of catalogItems) {
      const subs = getItemSubQualities(it);
      if (subs.length === 0) continue;
      if (it.name) addSubs(it.name, subs);
      if (it.displayName) addSubs(it.displayName, subs);
    }
    for (const po of purchaseOrders) {
      for (const item of po.items || []) {
        if (item.quality && item.subQuality) addSubs(item.quality, [item.subQuality]);
      }
    }
    for (const p of purchases) {
      for (const item of p.items || []) {
        if (item.quality && item.subQuality) addSubs(item.quality, [item.subQuality]);
      }
    }
    for (const so of salesOrders) {
      for (const l of so.lineItems || []) {
        if (l.itemName && l.subQuality) addSubs(l.itemName, [l.subQuality]);
      }
    }
    return map;
  }, [catalogItems, purchaseOrders, purchases, salesOrders]);

  const getSubQualitiesForQuality = (qualityText: string): string[] => {
    const k = qualityText.trim().toLowerCase();
    if (!k) return [];
    return subQualitySuggestionsByQuality.get(k) || [];
  };

  // Latest purchase rate lookup by quality (preferring selected vendor, falling back to any vendor)
  const getLastPurchaseRateHint = (qualityText: string) => {
    const q = qualityText.trim().toLowerCase();
    if (q.length < 2) return null;
    let vendorBest: { rate: number; date: string; entryNumber: string; vendorName: string } | null = null;
    let marketBest: { rate: number; date: string; entryNumber: string; vendorName: string } | null = null;

    for (const p of purchases) {
      for (const item of p.items) {
        const tq = (item.quality || '').trim().toLowerCase();
        if (!tq || !(tq === q || tq.includes(q) || q.includes(tq))) continue;
        const candidate = {
          rate: item.rate,
          date: p.purchaseDate,
          entryNumber: p.entryNumber,
          vendorName: p.vendorName,
        };
        if (selectedVendorId && p.vendorId === selectedVendorId) {
          if (!vendorBest || candidate.date > vendorBest.date) {
            vendorBest = candidate;
          }
        }
        if (!marketBest || candidate.date > marketBest.date) {
          marketBest = candidate;
        }
      }
    }
    if (vendorBest) return { ...vendorBest, fromSelectedVendor: true };
    if (marketBest) return { ...marketBest, fromSelectedVendor: false };
    return null;
  };

  // Filtered POs
  const filteredPOs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchaseOrders.filter((po) => {
      if (godownFilter !== 'ALL' && po.godown !== godownFilter) return false;
      if (vendorFilter !== 'ALL' && po.vendorId !== vendorFilter) return false;
      if (statusFilter !== 'ALL' && po.status !== statusFilter) return false;
      if (soLinkFilter === 'LINKED' && !po.salesOrderId) return false;
      if (soLinkFilter === 'STANDALONE' && Boolean(po.salesOrderId)) return false;
      if (!q) return true;
      const itemText = po.items
        .map((i) => `${i.quality} ${i.subQuality || ''} ${i.description}`)
        .join(' ')
        .toLowerCase();
      return (
        po.poNumber.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        (po.vendorCode || '').toLowerCase().includes(q) ||
        (po.salesOrderNumber || '').toLowerCase().includes(q) ||
        (isStaff && (po.salesOrderPartyName || '').toLowerCase().includes(q)) ||
        (po.remarks || '').toLowerCase().includes(q) ||
        po.godown.toLowerCase().includes(q) ||
        itemText.includes(q)
      );
    });
  }, [purchaseOrders, search, godownFilter, vendorFilter, statusFilter, soLinkFilter, isStaff]);

  // Sorted & filtered Sales Orders for optional linking
  const selectableSalesOrders = useMemo(() => {
    const q = salesOrderSearch.trim().toLowerCase();
    const list = [...salesOrders].sort((a, b) => {
      const aOpen = a.status !== 'Closed' && a.status !== 'Cancelled' ? 0 : 1;
      const bOpen = b.status !== 'Closed' && b.status !== 'Cancelled' ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;
      return (b.orderDate || '').localeCompare(a.orderDate || '');
    });
    if (!q) return list;
    return list.filter(
      (so) =>
        so.globalOrderNumber.toLowerCase().includes(q) ||
        (so.partyOrderNumber || '').toLowerCase().includes(q) ||
        so.partyName.toLowerCase().includes(q) ||
        (so.poRef || '').toLowerCase().includes(q)
    );
  }, [salesOrders, salesOrderSearch]);

  const selectedSalesOrder = useMemo(
    () => salesOrders.find((so) => so.id === selectedSalesOrderId) || null,
    [salesOrders, selectedSalesOrderId]
  );

  const parsedTransportCharges = useMemo(() => {
    const num = Number(transportChargesInput);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
  }, [transportChargesInput]);

  const parsedRoundOff = useMemo(() => {
    const num = Number(roundOffInput);
    return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
  }, [roundOffInput]);

  const liveMetrics = useMemo(
    () =>
      computePurchaseMetrics(lineItems, {
        transportCharges: parsedTransportCharges,
        roundOff: parsedRoundOff,
      }),
    [lineItems, parsedTransportCharges, parsedRoundOff]
  );

  const openNewPoDrawer = () => {
    setEditingPO(null);
    const today = new Date().toISOString().slice(0, 10);
    const defaultExp = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    setPoDate(today);
    setExpectedDeliveryDate(defaultExp);
    setGodown('G1');
    setSelectedVendorId(vendors[0]?.id || '');
    setPoStatus('Issued');
    setPaymentTerms('30 Days Credit');
    setTransportChargesInput('');
    setRoundOffInput('');
    setRemarks('');
    setLineItems([EMPTY_PO_LINE(1)]);
    setLinkToSalesOrder(false);
    setSelectedSalesOrderId('');
    setSalesOrderSearch('');
    setQuickVendorOpen(vendors.length === 0);
    setQuickVendorName('');
    setQuickVendorMarket('');
    setQuickVendorPhone('');
    setFormError(null);
    setDrawerOpen(true);
  };

  // Triggered by parent "+ New Purchase Order" CTA button
  useEffect(() => {
    if (openNewSignal > 0 && isStaff) {
      openNewPoDrawer();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSignal]);

  const openEditPoDrawer = (po: PurchaseOrder) => {
    setEditingPO(po);
    setPoDate(po.poDate || new Date().toISOString().slice(0, 10));
    setExpectedDeliveryDate(po.expectedDeliveryDate || '');
    setGodown(po.godown || 'G1');
    setSelectedVendorId(po.vendorId);
    setPoStatus(po.status);
    setPaymentTerms(po.paymentTerms || '');
    setTransportChargesInput(
      po.transportCharges ? String(po.transportCharges) : ''
    );
    setRoundOffInput(po.roundOff ? String(po.roundOff) : '');
    setRemarks(po.remarks || '');
    setLineItems(
      po.items.length > 0
        ? po.items.map((it, idx) => ({ ...it, sr: idx + 1 }))
        : [EMPTY_PO_LINE(1)]
    );
    const hasLink = Boolean(po.salesOrderId);
    setLinkToSalesOrder(hasLink);
    setSelectedSalesOrderId(po.salesOrderId || '');
    setSalesOrderSearch('');
    setQuickVendorOpen(false);
    setFormError(null);
    setDrawerOpen(true);
  };

  // Import remaining balance items from linked Sales Order into PO lines
  const handleImportSalesOrderItems = () => {
    if (!selectedSalesOrder) return;
    const imported: PurchaseLineItem[] = selectedSalesOrder.lineItems.map((line, idx) => {
      const remaining = Math.max(0, (line.orderedQty || 0) - (line.dispatchedQty || 0));
      const qty = remaining > 0 ? remaining : line.orderedQty || 1;
      const hint = getLastPurchaseRateHint(line.itemName);
      const rate = hint ? hint.rate : 0;
      const descParts = [
        line.shade && line.shade !== 'Standard' ? `Shade: ${line.shade}` : '',
        line.sku ? `Code: ${line.sku}` : '',
      ].filter(Boolean);
      return {
        sr: idx + 1,
        quality: line.itemName,
        subQuality: (line.subQuality || '').trim(),
        description: descParts.join(' · '),
        quantity: qty,
        unit: line.unit || 'Mtr',
        rate,
        amount: Math.round(qty * rate * 100) / 100,
      };
    });

    if (imported.length === 0) {
      onNotify('Selected Sales Order has no line items to import.', 'error');
      return;
    }

    setLineItems(imported);
    onNotify(
      `Imported ${imported.length} ${imported.length === 1 ? 'item' : 'items'} from ${selectedSalesOrder.globalOrderNumber}. Verify vendor purchase rates before saving.`
    );
  };

  // Line Item Handlers
  const updateLineItem = (
    idx: number,
    field: keyof PurchaseLineItem,
    value: string | number
  ) => {
    const currentRow = lineItems[idx];
    const cleanQuality =
      field === 'quality' && typeof value === 'string'
        ? value.trim().toLowerCase()
        : '';
    const prevQuality = (currentRow?.quality || '').trim().toLowerCase();
    const matchedCatalog =
      cleanQuality
        ? catalogItems.find(
            (c) =>
              c.name.toLowerCase() === cleanQuality ||
              (c.displayName || '').toLowerCase() === cleanQuality
          )
        : undefined;
    const matchedSuggestion =
      Boolean(matchedCatalog) ||
      (Boolean(cleanQuality) &&
        qualitySuggestions.some((s) => s.toLowerCase() === cleanQuality));
    const shouldAutoOpenSub =
      field === 'quality' &&
      Boolean(cleanQuality) &&
      cleanQuality !== prevQuality &&
      matchedSuggestion;

    setLineItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, [field]: value };
        if (field === 'quality' && typeof value === 'string') {
          if (matchedCatalog && !next.unit) {
            next.unit = matchedCatalog.unit || 'Mtr';
          }
          if (shouldAutoOpenSub) {
            const nextSubs = getSubQualitiesForQuality(value);
            const curSub = (row.subQuality || '').trim();
            next.subQuality =
              curSub && nextSubs.some((s) => s.toLowerCase() === curSub.toLowerCase())
                ? curSub
                : DEFAULT_SUB_QUALITY;
          }
        }
        const qty = Math.max(0, Number(next.quantity) || 0);
        const rate = Math.max(0, Number(next.rate) || 0);
        next.amount = Math.round(qty * rate * 100) / 100;
        return next;
      })
    );
    if (shouldAutoOpenSub) {
      setSubQualityAutoOpen({ rowIdx: idx, nonce: Date.now() });
    }
  };

  const lineItemGroups = useMemo(
    () =>
      computeContiguousItemGroups(lineItems, (l) => (l.quality || '').trim()),
    [lineItems]
  );

  const addSubCategoryLineItem = (idx: number) => {
    const src = lineItems[idx];
    if (!src || !src.quality.trim()) return;
    const grp = lineItemGroups[idx];
    const insertAt = grp ? grp.endIndex + 1 : idx + 1;
    const groupSlice = grp
      ? lineItems.slice(grp.startIndex, grp.endIndex + 1)
      : [src];
    const usedSubs = new Set(
      groupSlice
        .map((r) => (r.subQuality || DEFAULT_SUB_QUALITY).trim().toLowerCase())
        .filter(Boolean)
    );
    const candidateSubs = getSubQualityOptions(
      getSubQualitiesForQuality(src.quality)
    );
    const nextUnusedSub =
      candidateSubs.find((s) => !usedSubs.has(s.toLowerCase())) || '';

    const newRow: PurchaseLineItem = {
      sr: insertAt + 1,
      quality: src.quality,
      subQuality: nextUnusedSub,
      description: src.description || '',
      quantity: 0,
      unit: src.unit || 'Mtr',
      rate: src.rate || 0,
      amount: 0,
    };

    setLineItems((prev) =>
      [...prev.slice(0, insertAt), newRow, ...prev.slice(insertAt)].map(
        (r, i) => ({ ...r, sr: i + 1 })
      )
    );
    setSubQualityAutoOpen({ rowIdx: insertAt, nonce: Date.now() });
  };

  const addLineItem = () => {
    setLineItems((prev) => [...prev, EMPTY_PO_LINE(prev.length + 1)]);
  };

  const removeLineItem = (idx: number) => {
    setLineItems((prev) => {
      if (prev.length <= 1) return [EMPTY_PO_LINE(1)];
      return prev.filter((_, i) => i !== idx).map((r, i) => ({ ...r, sr: i + 1 }));
    });
  };

  const handleQuickAddVendor = async () => {
    const cleanName = quickVendorName.trim();
    if (!cleanName) {
      setFormError('Enter a Vendor Firm Name to add a quick vendor.');
      return;
    }
    setSavingQuickVendor(true);
    setFormError(null);
    try {
      const created = await onCreateVendorInline({
        code: generateNextVendorCode(vendors),
        name: cleanName,
        marketOrCity: quickVendorMarket.trim(),
        gstin: '',
        contactName: '',
        phone: quickVendorPhone.trim(),
        portalGmail: '',
        portalEnabled: false,
        status: 'Active',
        notes: '',
      });
      setSelectedVendorId(created.id);
      setQuickVendorOpen(false);
      setQuickVendorName('');
      setQuickVendorMarket('');
      setQuickVendorPhone('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add vendor.');
    } finally {
      setSavingQuickVendor(false);
    }
  };

  const handleSavePO = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const vendor = vendors.find((v) => v.id === selectedVendorId);
    if (!vendor) {
      setFormError('Please select a vendor (or use Quick Add Vendor).');
      return;
    }
    const validLines = lineItems.filter(
      (l) => l.quality.trim().length > 0 && Number(l.quantity) > 0
    );
    if (validLines.length === 0) {
      setFormError('Add at least one Quality line with Quantity greater than 0.');
      return;
    }

    const linkedSo =
      linkToSalesOrder && selectedSalesOrderId
        ? salesOrders.find((so) => so.id === selectedSalesOrderId) || null
        : null;

    if (linkToSalesOrder && !linkedSo) {
      setFormError(
        'Select a Sales Order to link, or switch to Standalone Purchase (No SO).'
      );
      return;
    }

    setSavingPO(true);
    try {
      const normalizedLines = validLines.map((l) => ({
        ...l,
        subQuality: (l.subQuality || '').trim() || DEFAULT_SUB_QUALITY,
      }));
      const payload: CreatePurchaseOrderInput = {
        poDate,
        expectedDeliveryDate: expectedDeliveryDate.trim(),
        godown,
        vendor,
        salesOrder: linkedSo,
        items: normalizedLines,
        transportCharges: liveMetrics.transportCharges,
        roundOff: liveMetrics.roundOff,
        status: poStatus,
        paymentTerms: paymentTerms.trim(),
        remarks: remarks.trim(),
      };
      if (editingPO) {
        await onUpdatePurchaseOrder(editingPO, payload);
      } else {
        await onCreatePurchaseOrder(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save Purchase Order.'
      );
    } finally {
      setSavingPO(false);
    }
  };

  const handleExportPOCsv = () => {
    const headers = [
      'PONumber',
      'PODate',
      'ExpectedDelivery',
      'Godown',
      'VendorCode',
      'VendorName',
      'LinkedSalesOrder',
      ...(isStaff ? ['SalesOrderParty'] : []),
      'ItemsCount',
      'OrderedQty',
      'ReceivedQty',
      'TotalAmount',
      'Status',
      'PaymentTerms',
    ];
    const rows = filteredPOs.map((po) => {
      const rec = receiptMap.get(po.id);
      return [
        po.poNumber,
        po.poDate,
        po.expectedDeliveryDate || '',
        po.godown,
        po.vendorCode || '',
        `"${(po.vendorName || '').replace(/"/g, '""')}"`,
        po.salesOrderNumber || 'Standalone',
        ...(isStaff
          ? [`"${(po.salesOrderPartyName || '').replace(/"/g, '""')}"`]
          : []),
        po.items.length,
        po.totalQuantity,
        rec?.receivedQty || 0,
        po.totalAmount,
        po.status,
        `"${(po.paymentTerms || '').replace(/"/g, '""')}"`,
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Purchase_Orders_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported Purchase Orders CSV.');
  };

  const handleConfirmDelete = async () => {
    if (!deletingPO) return;
    setIsDeleting(true);
    try {
      await onDeletePurchaseOrder(deletingPO);
      if (detailPoId === deletingPO.id) setDetailPoId(null);
      setDeletingPO(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to delete Purchase Order.',
        'error'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const allowedFormStatuses: PurchaseOrderStatus[] = isAdminOrAbove
    ? [...PURCHASE_ORDER_STATUSES]
    : ['Draft', 'Issued', 'Partially Received', 'Completed'];

  return (
    <div className="space-y-4">
      <div className="arcline-surface overflow-hidden">
        {/* Filter Bar */}
        <div className="p-4 border-b border-[#D8E0EE] flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isStaff
                  ? 'Search PO #, Vendor, Linked SO #, Buyer Party, Quality...'
                  : 'Search PO #, Quality, Remarks...'
              }
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="arcline-segmented inline-flex">
              {(['ALL', 'G1', 'G2'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGodownFilter(g)}
                  className={
                    godownFilter === g
                      ? 'arcline-tab-active px-2.5 py-1 text-xs whitespace-nowrap'
                      : 'arcline-tab px-2.5 py-1 text-xs whitespace-nowrap'
                  }
                >
                  {g === 'ALL' ? 'All Godowns' : g}
                </button>
              ))}
            </div>

            {isStaff && (
              <select
                value={vendorFilter}
                onChange={(e) => setVendorFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#2D3B63] focus:outline-none focus:border-[#C8102E]"
              >
                <option value="ALL">All Vendors</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.code})
                  </option>
                ))}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | PurchaseOrderStatus)
              }
              className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#2D3B63] focus:outline-none focus:border-[#C8102E]"
            >
              <option value="ALL">All PO Status</option>
              {PURCHASE_ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {isStaff && (
              <select
                value={soLinkFilter}
                onChange={(e) =>
                  setSoLinkFilter(e.target.value as 'ALL' | 'LINKED' | 'STANDALONE')
                }
                className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#2D3B63] focus:outline-none focus:border-[#C8102E]"
              >
                <option value="ALL">All PO Types</option>
                <option value="LINKED">Linked to Sales Order</option>
                <option value="STANDALONE">Standalone Stock PO</option>
              </select>
            )}

            <button
              type="button"
              onClick={handleExportPOCsv}
              disabled={filteredPOs.length === 0}
              className="btn-secondary px-2.5 py-1.5 text-xs whitespace-nowrap"
              title="Export Purchase Orders CSV"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        {/* Register Table */}
        {filteredPOs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <ClipboardList className="w-8 h-8 text-[#8A96B3] mx-auto" />
            <div className="text-sm font-medium text-[#14204A]">
              {purchaseOrders.length === 0
                ? isStaff
                  ? 'No Purchase Orders issued yet'
                  : 'No Purchase Orders assigned to your vendor account yet'
                : 'No Purchase Orders match the current filters'}
            </div>
            <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
              {isStaff
                ? 'Issue formal vendor Purchase Orders for Godown G1 or G2. Optionally link a Sales Order to pull pending buyer requirements, or issue standalone stock POs.'
                : 'Purchase Orders issued by Thakur Handloom for your account will appear here with delivery dates and quantities.'}
            </p>
            {isStaff && purchaseOrders.length === 0 && (
              <button
                type="button"
                onClick={openNewPoDrawer}
                className="btn-primary px-4 py-2 text-xs mx-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Purchase Order
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D8E0EE] bg-[#F9FAFB] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                  <th className="py-2.5 px-4">PO # &amp; Dates</th>
                  <th className="py-2.5 px-3">Godown</th>
                  <th className="py-2.5 px-3">Vendor</th>
                  <th className="py-2.5 px-3">Sales Order Link</th>
                  <th className="py-2.5 px-3">Qualities &amp; Receipt</th>
                  <th className="py-2.5 px-3 text-right">Order Value</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E0EE] text-xs">
                {filteredPOs.map((po) => {
                  const firstItem = po.items[0];
                  const extraItems = Math.max(0, po.items.length - 1);
                  const rec = receiptMap.get(po.id);
                  const isTerminal =
                    po.status === 'Completed' || po.status === 'Cancelled';
                  const canEdit = isStaff && (!isTerminal || isAdminOrAbove);
                  const canReceive =
                    isStaff &&
                    po.status !== 'Cancelled' &&
                    po.status !== 'Completed';

                  return (
                    <tr
                      key={po.id}
                      className="hover:bg-[#F9FAFB] transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailPoId(po.id)}
                          className="font-mono font-semibold text-[#C8102E] hover:underline cursor-pointer block"
                        >
                          {po.poNumber}
                        </button>
                        <div className="font-mono text-[11px] text-[#5C6B8A] mt-0.5">
                          {po.poDate}
                          {po.expectedDeliveryDate
                            ? ` · Due ${po.expectedDeliveryDate}`
                            : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block font-mono font-semibold text-[11px] px-2 py-0.5 rounded border ${
                            po.godown === 'G2'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              : 'bg-blue-50 border-blue-200 text-[#C8102E]'
                          }`}
                        >
                          {po.godown}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-bold font-sans text-[#14204A] max-w-[175px] truncate">
                          {po.vendorName}
                        </div>
                        {po.vendorCode && (
                          <div className="font-mono text-[11px] text-[#5C6B8A]">
                            {po.vendorCode}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {po.salesOrderId && po.salesOrderNumber ? (
                          <div>
                            {isStaff && onOpenSalesOrder ? (
                              <button
                                type="button"
                                onClick={() => onOpenSalesOrder(po.salesOrderId)}
                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#C8102E] hover:underline cursor-pointer"
                                title="Open linked Sales Order"
                              >
                                <Link2 className="w-3 h-3" />
                                {po.salesOrderNumber}
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-mono font-medium text-[#2D3B63]">
                                <Link2 className="w-3 h-3 text-[#5C6B8A]" />
                                {po.salesOrderNumber}
                              </span>
                            )}
                            {isStaff && po.salesOrderPartyName && (
                              <div className="text-[11px] text-[#5C6B8A] max-w-[160px] truncate mt-0.5">
                                {po.salesOrderPartyName}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#5C6B8A]">
                            Standalone Stock
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <div className="text-[#14204A] font-medium max-w-[220px] truncate">
                          {firstItem
                            ? formatQualityWithSub(firstItem.quality, firstItem.subQuality)
                            : '—'}
                          {extraItems > 0 && (
                            <span className="text-[#5C6B8A] font-normal">
                              {' '}
                              +{extraItems} more
                            </span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-[#5C6B8A] mt-0.5 flex items-center gap-2">
                          <span>
                            Ord: {po.totalQuantity.toLocaleString('en-IN')}{' '}
                            {firstItem?.unit || 'Qty'}
                          </span>
                          {rec && rec.receivedQty > 0 && (
                            <span className="text-emerald-700 font-medium">
                              · Rcvd: {rec.receivedQty.toLocaleString('en-IN')} (
                              {rec.receivedPercent}%)
                            </span>
                          )}
                        </div>
                        {rec && rec.receivedQty > 0 && (
                          <div className="w-28 h-1 bg-[#EAECF0] rounded-full overflow-hidden mt-1">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${rec.receivedPercent}%` }}
                            />
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums font-semibold text-[#14204A]">
                        {formatMoney(po.totalAmount, currency)}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {canEdit ? (
                          <select
                            value={po.status}
                            onChange={(e) =>
                              onUpdatePurchaseOrderStatus(
                                po,
                                e.target.value as PurchaseOrderStatus
                              )
                            }
                            className={`text-xs font-medium bg-transparent border border-[#D8E0EE] rounded px-2 py-1 cursor-pointer ${getPurchaseOrderStatusTextClass(
                              po.status
                            )}`}
                          >
                            {allowedFormStatuses.map((s) => (
                              <option key={s} value={s} className="text-[#14204A]">
                                {s}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 font-medium ${getPurchaseOrderStatusTextClass(
                              po.status
                            )}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${getPurchaseOrderStatusDotClass(
                                po.status
                              )}`}
                            />
                            {po.status}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canReceive && (
                            <button
                              type="button"
                              onClick={() => onReceiveGoodsFromPO(po)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#C8102E] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors cursor-pointer"
                              title="Log Goods IN Purchase Chalan against this PO"
                            >
                              <ArrowDownToLine className="w-3 h-3" />
                              Receive
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDetailPoId(po.id)}
                            className="p-1.5 text-[#44537A] hover:text-[#C8102E] hover:bg-[#F2F4F7] rounded cursor-pointer"
                            title="View Purchase Order Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <VoucherActionButton
                            variant="icon"
                            showWhatsApp
                            title="Print, Share, or Send Purchase Order"
                            onAction={(action) => onPrintPurchaseOrder(po, action)}
                          />
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditPoDrawer(po)}
                              className="p-1.5 text-[#44537A] hover:text-[#C8102E] hover:bg-[#F2F4F7] rounded cursor-pointer"
                              title="Edit Purchase Order"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdminOrAbove && (
                            <button
                              type="button"
                              onClick={() => setDeletingPO(po)}
                              className="p-1.5 text-[#5C6B8A] hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                              title="Delete Purchase Order"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* CREATE / EDIT PURCHASE ORDER SLIDE-OVER DRAWER (STAFF)             */}
      {/* ================================================================= */}
      {drawerOpen && isStaff && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-4xl bg-white h-full shadow-2xl flex flex-col">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-semibold text-[#14204A]">
                  {editingPO
                    ? `Edit Purchase Order · ${editingPO.poNumber}`
                    : 'New Purchase Order (PO)'}
                </h2>
                <p className="text-xs text-[#5C6B8A] mt-0.5 font-mono">
                  {editingPO
                    ? `PO #: ${editingPO.poNumber}`
                    : `Auto Unique PO #: ${nextPoNumberPreview}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSavePO}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {formError && (
                <div
                  role="alert"
                  className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700"
                >
                  {formError}
                </div>
              )}

              {/* Godown, PO Date, Expected Delivery */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1.5">
                    Delivery Godown <span className="text-rose-600">*</span>
                  </label>
                  <div className="arcline-segmented grid grid-cols-2 w-full">
                    {GODOWNS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGodown(g)}
                        className={
                          godown === g
                            ? 'arcline-tab-active py-1.5 text-xs font-mono font-semibold text-center'
                            : 'arcline-tab py-1.5 text-xs font-mono text-center'
                        }
                      >
                        {GODOWN_LABELS[g]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1.5">
                    PO Date <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={poDate}
                    onChange={(e) => setPoDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1.5">
                    Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    value={expectedDeliveryDate}
                    onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              {/* Vendor & Payment Terms & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#2D3B63]">
                      Local Market Vendor <span className="text-rose-600">*</span>
                    </label>
                    {!editingPO && (
                      <button
                        type="button"
                        onClick={() => setQuickVendorOpen((o) => !o)}
                        className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                      >
                        {quickVendorOpen ? 'Cancel Quick Add' : '+ Quick Add Vendor'}
                      </button>
                    )}
                  </div>
                  <select
                    value={selectedVendorId}
                    onChange={(e) => setSelectedVendorId(e.target.value)}
                    disabled={Boolean(editingPO)}
                    required
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] disabled:bg-[#F9FAFB] focus:outline-none focus:border-[#C8102E]"
                  >
                    <option value="">Select vendor...</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.code}){v.marketOrCity ? ` · ${v.marketOrCity}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1.5">
                    PO Status
                  </label>
                  <select
                    value={poStatus}
                    onChange={(e) =>
                      setPoStatus(e.target.value as PurchaseOrderStatus)
                    }
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  >
                    {allowedFormStatuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Inline Quick Add Vendor */}
              {quickVendorOpen && !editingPO && (
                <div className="p-3.5 bg-[#F8FAFC] border border-[#C6D2E6] rounded-lg space-y-3">
                  <div className="text-xs font-semibold text-[#14204A]">
                    Quick Add Local Market Vendor
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={quickVendorName}
                      onChange={(e) => setQuickVendorName(e.target.value)}
                      placeholder="Vendor Firm Name *"
                      className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded bg-white"
                    />
                    <input
                      type="text"
                      value={quickVendorMarket}
                      onChange={(e) => setQuickVendorMarket(e.target.value)}
                      placeholder="Market / City"
                      className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded bg-white"
                    />
                    <input
                      type="text"
                      value={quickVendorPhone}
                      onChange={(e) => setQuickVendorPhone(e.target.value)}
                      placeholder="Phone"
                      className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded bg-white"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingQuickVendor}
                      onClick={handleQuickAddVendor}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      {savingQuickVendor ? 'Adding...' : 'Save & Select Vendor'}
                    </button>
                  </div>
                </div>
              )}

              {/* OPTIONAL SALES ORDER LINK SECTION */}
              <div className="p-4 border border-[#C6D2E6] rounded-lg bg-[#F9FAFB] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A] flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[#C8102E]" />
                      Sales Order Reference (Optional)
                    </div>
                    <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                      Leave standalone for general godown stock, or link to a buyer
                      Sales Order to procure specific demand.
                    </p>
                  </div>
                  <div className="arcline-segmented inline-flex shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setLinkToSalesOrder(false);
                        setSelectedSalesOrderId('');
                      }}
                      className={
                        !linkToSalesOrder
                          ? 'arcline-tab-active px-2.5 py-1 text-[11px] whitespace-nowrap'
                          : 'arcline-tab px-2.5 py-1 text-[11px] whitespace-nowrap'
                      }
                    >
                      Standalone (No SO)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkToSalesOrder(true)}
                      className={
                        linkToSalesOrder
                          ? 'arcline-tab-active px-2.5 py-1 text-[11px] whitespace-nowrap'
                          : 'arcline-tab px-2.5 py-1 text-[11px] whitespace-nowrap'
                      }
                    >
                      Link Sales Order
                    </button>
                  </div>
                </div>

                {linkToSalesOrder && (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="relative">
                        <Search className="w-3 h-3 text-[#8A96B3] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={salesOrderSearch}
                          onChange={(e) => setSalesOrderSearch(e.target.value)}
                          placeholder="Filter SO # or Party..."
                          className="w-full pl-7 pr-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                        />
                      </div>
                      <select
                        value={selectedSalesOrderId}
                        onChange={(e) => setSelectedSalesOrderId(e.target.value)}
                        className="sm:col-span-2 px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                      >
                        <option value="">
                          Select a Sales Order ({selectableSalesOrders.length} available)...
                        </option>
                        {selectableSalesOrders.map((so) => {
                          const balDue = Math.max(
                            0,
                            (so.totalOrderedQty || 0) - (so.totalDispatchedQty || 0)
                          );
                          return (
                            <option key={so.id} value={so.id}>
                              {so.globalOrderNumber} ({so.partyOrderNumber}) · {so.partyName} ·{' '}
                              {so.status} · Bal: {balDue.toLocaleString('en-IN')}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {selectedSalesOrder && (
                      <div className="p-3 bg-white border border-blue-200 rounded-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                        <div className="text-xs space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-semibold text-[#C8102E]">
                              {selectedSalesOrder.globalOrderNumber}
                            </span>
                            <span className="font-medium text-[#14204A]">
                              {selectedSalesOrder.partyName}
                            </span>
                            <span className="text-[11px] text-[#5C6B8A] font-mono">
                              Date: {selectedSalesOrder.orderDate}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] font-mono">
                            {selectedSalesOrder.lineItems.length}{' '}
                            {selectedSalesOrder.lineItems.length === 1 ? 'item' : 'items'} ·
                            Ordered: {selectedSalesOrder.totalOrderedQty.toLocaleString('en-IN')} ·
                            Balance Due:{' '}
                            {Math.max(
                              0,
                              (selectedSalesOrder.totalOrderedQty || 0) -
                                (selectedSalesOrder.totalDispatchedQty || 0)
                            ).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={handleImportSalesOrderItems}
                            className="btn-secondary px-2.5 py-1.5 text-[11px] text-[#C8102E] border-blue-200 bg-blue-50/60 hover:bg-blue-50 whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Import SO Items
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSalesOrderId('');
                              setLinkToSalesOrder(false);
                            }}
                            className="p-1.5 text-[#5C6B8A] hover:text-rose-600 rounded cursor-pointer"
                            title="Unlink Sales Order"
                          >
                            <Link2Off className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Itemized PO Goods Table */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#14204A]">
                    Purchase Order Items <span className="text-rose-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={addLineItem}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Quality Row
                  </button>
                </div>

                <datalist id="po-quality-suggestions">
                  {qualitySuggestions.map((qLabel) => (
                    <option key={qLabel} value={qLabel} />
                  ))}
                </datalist>

                <div className="border border-[#D8E0EE] rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F9FAFB] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                        <th className="py-2 px-2 w-8">#</th>
                        <th className="py-2 px-2 min-w-[155px]">Quality *</th>
                        <th className="py-2 px-2 min-w-[115px]">Sub-Quality</th>
                        <th className="py-2 px-2 min-w-[125px]">Description</th>
                        <th className="py-2 px-2 w-20 text-right">Qty *</th>
                        <th className="py-2 px-2 w-24">Unit</th>
                        <th className="py-2 px-2 w-28 text-right">Rate</th>
                        <th className="py-2 px-2 w-24 text-right">Amount</th>
                        <th className="py-2 px-2 w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D8E0EE]">
                      {lineItems.map((row, idx) => {
                        const rateHint = getLastPurchaseRateHint(row.quality);
                        const rowSubs = getSubQualitiesForQuality(row.quality);
                        const grp = lineItemGroups[idx];
                        const isSubRow = Boolean(grp && !grp.isFirstInGroup);
                        const showGroupTotal = Boolean(
                          grp && grp.count > 1 && grp.isLastInGroup
                        );
                        const groupSlice =
                          showGroupTotal && grp
                            ? lineItems.slice(grp.startIndex, grp.endIndex + 1)
                            : [];
                        const groupTotalQty = groupSlice.reduce(
                          (s, r) => s + (Number(r.quantity) || 0),
                          0
                        );
                        const groupTotalAmt = groupSlice.reduce(
                          (s, r) => s + (Number(r.amount) || 0),
                          0
                        );
                        return (
                          <React.Fragment key={idx}>
                          <tr className={`align-top ${isSubRow ? 'bg-[#FAFBFD]' : ''}`}>
                            <td className="py-2 px-2 font-mono text-[#5C6B8A] pt-2.5">
                              {idx + 1}
                            </td>
                            <td className="py-1.5 px-1.5">
                              {isSubRow ? (
                                <div className="pl-2.5 border-l-2 border-[#C8102E]/40 py-0.5">
                                  <div className="text-[11px] font-medium text-[#44537A] truncate">
                                    {row.quality}
                                  </div>
                                  <div className="text-[10px] font-mono text-[#8A96B3]">
                                    Sub-category #{grp.positionInGroup}
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <input
                                    type="text"
                                    list="po-quality-suggestions"
                                    required
                                    value={row.quality}
                                    onChange={(e) =>
                                      updateLineItem(idx, 'quality', e.target.value)
                                    }
                                    placeholder="e.g. Cotton Satin 60x60"
                                    className="w-full px-2 py-1 text-xs border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                                  />
                                  {rateHint && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateLineItem(idx, 'rate', rateHint.rate)
                                      }
                                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono text-[#C8102E] hover:underline cursor-pointer"
                                      title={`Click to use last purchase rate from ${rateHint.entryNumber} (${rateHint.vendorName})`}
                                    >
                                      <History className="w-2.5 h-2.5" />
                                      Last {rateHint.fromSelectedVendor ? 'Vendor' : 'Mkt'}:{' '}
                                      {formatMoney(rateHint.rate, currency)} ({rateHint.date})
                                    </button>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="py-1.5 px-1.5">
                              <SubQualityCombobox
                                compact
                                value={row.subQuality || DEFAULT_SUB_QUALITY}
                                options={rowSubs}
                                autoOpenNonce={
                                  subQualityAutoOpen.rowIdx === idx
                                    ? subQualityAutoOpen.nonce
                                    : 0
                                }
                                ariaLabel={`Sub-quality for PO row ${idx + 1}`}
                                onChange={(nextVal) =>
                                  updateLineItem(idx, 'subQuality', nextVal)
                                }
                              />
                              {row.quality.trim() && grp?.isLastInGroup && (
                                <button
                                  type="button"
                                  onClick={() => addSubCategoryLineItem(idx)}
                                  className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                                  title={`Add another sub-category under ${row.quality}`}
                                >
                                  <Plus className="w-2.5 h-2.5" />
                                  Sub-Category
                                </button>
                              )}
                            </td>
                            <td className="py-1.5 px-1.5">
                              <input
                                type="text"
                                value={row.description}
                                onChange={(e) =>
                                  updateLineItem(idx, 'description', e.target.value)
                                }
                                placeholder="Shade / Width / Finish"
                                className="w-full px-2 py-1 text-xs border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                              />
                            </td>
                            <td className="py-1.5 px-1.5">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                required
                                value={row.quantity || ''}
                                onChange={(e) =>
                                  updateLineItem(
                                    idx,
                                    'quantity',
                                    Number(e.target.value) || 0
                                  )
                                }
                                className="w-full px-2 py-1 text-xs text-right font-mono tabular-nums border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                              />
                            </td>
                            <td className="py-1.5 px-1.5">
                              <select
                                value={row.unit}
                                onChange={(e) =>
                                  updateLineItem(idx, 'unit', e.target.value)
                                }
                                className="w-full px-1.5 py-1 text-xs border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                              >
                                {UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-1.5">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={row.rate || ''}
                                onChange={(e) =>
                                  updateLineItem(
                                    idx,
                                    'rate',
                                    Number(e.target.value) || 0
                                  )
                                }
                                placeholder="0"
                                className="w-full px-2 py-1 text-xs text-right font-mono tabular-nums border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                              />
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-medium text-[#14204A] pt-2.5 whitespace-nowrap">
                              {formatMoney(row.amount, currency)}
                            </td>
                            <td className="py-1.5 px-1 text-center pt-2">
                              {lineItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeLineItem(idx)}
                                  className="text-[#8A96B3] hover:text-rose-600 cursor-pointer"
                                  title="Remove row"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                          {showGroupTotal && (
                            <tr className="bg-[#EEF2FA]/75 border-t border-[#D8E0EE]">
                              <td colSpan={4} className="py-1.5 px-2 text-[11px] text-[#14204A]">
                                <span className="font-semibold">{row.quality}</span>
                                <span className="text-[#5C6B8A]">
                                  {' '}
                                  · {grp.count} sub-categories (
                                  {groupSlice
                                    .map(
                                      (r) =>
                                        `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${
                                          Number(r.quantity) || 0
                                        }`
                                    )
                                    .join(' + ')}
                                  )
                                </span>
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono tabular-nums text-xs font-bold text-[#14204A]">
                                {groupTotalQty.toLocaleString('en-IN')}
                              </td>
                              <td className="py-1.5 px-2 text-[11px] text-[#5C6B8A]">
                                {row.unit}
                              </td>
                              <td />
                              <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[11px] font-semibold text-[#14204A] whitespace-nowrap">
                                {formatMoney(groupTotalAmt, currency)}
                              </td>
                              <td />
                            </tr>
                          )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#F9FAFB] border-t border-[#D8E0EE] font-mono font-semibold text-xs">
                        <td colSpan={4} className="py-2 px-2 text-right text-[#44537A]">
                          Totals
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums text-[#14204A]">
                          {liveMetrics.totalQuantity.toLocaleString('en-IN')}
                        </td>
                        <td colSpan={2} className="py-2 px-2 text-right text-[#44537A]">
                          Items Subtotal
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums text-[#14204A] whitespace-nowrap">
                          {formatMoney(liveMetrics.subtotal, currency)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Payment Terms & Remarks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Payment Terms
                  </label>
                  <input
                    type="text"
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    placeholder="e.g. 30 Days Credit / Cash on Chalan"
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Delivery Remarks / Instructions
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Packing style, finish requirement, cut length..."
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              {/* PO Ledger Summary: Transport Charges & Round Off */}
              <div className="pt-3 border-t border-[#D8E0EE] flex justify-end">
                <div className="w-full sm:max-w-xs space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#44537A]">
                    <span>Items Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(liveMetrics.subtotal, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#44537A] py-0.5">
                    <label
                      htmlFor="po-transport-charges"
                      className="whitespace-nowrap"
                    >
                      Transport Charges ({currency === 'USD' ? '$' : '₹'})
                    </label>
                    <input
                      id="po-transport-charges"
                      type="number"
                      min={0}
                      step="any"
                      value={transportChargesInput}
                      onChange={(e) => setTransportChargesInput(e.target.value)}
                      placeholder="0"
                      className="w-24 h-6 px-1.5 py-0 text-right text-[11px] font-mono tabular-nums border border-[#C6D2E6] rounded bg-white text-[#14204A]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#44537A] py-0.5">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="po-round-off"
                        className="whitespace-nowrap"
                      >
                        Round Off ({currency === 'USD' ? '$' : '₹'})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const base = liveMetrics.preRoundTotal;
                          const diff =
                            Math.abs(base - Math.round(base)) > 0.001
                              ? Math.round((Math.round(base) - base) * 100) / 100
                              : Math.round((Math.round(base / 10) * 10 - base) * 100) / 100;
                          setRoundOffInput(diff === 0 ? '0' : String(diff));
                        }}
                        title="Auto-calculate round off"
                        className="px-1.5 py-0.5 text-[10px] font-medium bg-[#EDF1F8] hover:bg-[#DCE4F2] text-[#14204A] border border-[#C6D2E6] rounded transition-colors cursor-pointer"
                      >
                        Auto
                      </button>
                    </div>
                    <input
                      id="po-round-off"
                      type="number"
                      step="0.01"
                      value={roundOffInput}
                      onChange={(e) => setRoundOffInput(e.target.value)}
                      placeholder="0.00"
                      className="w-24 h-6 px-1.5 py-0 text-right text-[11px] font-mono tabular-nums border border-[#C6D2E6] rounded bg-white text-[#14204A]"
                    />
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#D8E0EE] text-sm font-semibold text-[#14204A]">
                    <span>Grand Total</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(liveMetrics.totalAmount, currency)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-[#D8E0EE]">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPO}
                  className="btn-primary px-5 py-2 text-xs"
                >
                  {savingPO
                    ? 'Saving...'
                    : editingPO
                    ? 'Update Purchase Order'
                    : 'Issue Purchase Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PURCHASE ORDER DETAIL MODAL                                        */}
      {/* ================================================================= */}
      {detailPO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-3xl bg-white rounded-xl border border-[#D8E0EE] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-base font-semibold font-mono text-[#14204A]">
                    {detailPO.poNumber}
                  </h3>
                  <span
                    className={`font-mono font-semibold text-[11px] px-2 py-0.5 rounded border ${
                      detailPO.godown === 'G2'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-blue-50 border-blue-200 text-[#C8102E]'
                    }`}
                  >
                    {GODOWN_LABELS[detailPO.godown]}
                  </span>
                  <span
                    className={`text-xs font-semibold flex items-center gap-1 ${getPurchaseOrderStatusTextClass(
                      detailPO.status
                    )}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${getPurchaseOrderStatusDotClass(
                        detailPO.status
                      )}`}
                    />
                    {detailPO.status}
                  </span>
                </div>
                <div className="text-xs text-[#5C6B8A] mt-0.5">
                  <span className="font-bold font-sans text-[#14204A]">
                    {detailPO.vendorName}
                  </span>
                  {detailPO.vendorCode ? ` (${detailPO.vendorCode})` : ''} · PO Date:{' '}
                  <span className="font-mono">{detailPO.poDate}</span>
                  {detailPO.expectedDeliveryDate && (
                    <>
                      {' '}
                      · Expected:{' '}
                      <span className="font-mono">{detailPO.expectedDeliveryDate}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailPoId(null)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const rec = receiptMap.get(detailPO.id);
              const isTerminal =
                detailPO.status === 'Completed' || detailPO.status === 'Cancelled';
              const canEdit = isStaff && (!isTerminal || isAdminOrAbove);
              const canReceive = isStaff && !isTerminal;

              return (
                <>
                  <div className="flex-1 overflow-y-auto p-6 space-y-5">
                    {/* Metadata & Linked Sales Order Box */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-[#F9FAFB] border border-[#D8E0EE] rounded-lg text-xs">
                      <div>
                        <div className="text-[11px] text-[#5C6B8A]">Sales Order Link</div>
                        {detailPO.salesOrderId && detailPO.salesOrderNumber ? (
                          <div className="mt-0.5">
                            {isStaff && onOpenSalesOrder ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setDetailPoId(null);
                                  onOpenSalesOrder(detailPO.salesOrderId);
                                }}
                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#C8102E] hover:underline cursor-pointer"
                              >
                                <Link2 className="w-3 h-3" />
                                {detailPO.salesOrderNumber}
                              </button>
                            ) : (
                              <span className="font-mono font-semibold text-[#14204A]">
                                {detailPO.salesOrderNumber}
                              </span>
                            )}
                            {isStaff && detailPO.salesOrderPartyName && (
                              <div className="text-[11px] text-[#44537A]">
                                {detailPO.salesOrderPartyName}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="font-medium text-[#44537A] mt-0.5">
                            Standalone Stock PO
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-[11px] text-[#5C6B8A]">Payment Terms</div>
                        <div className="font-medium text-[#14204A] mt-0.5">
                          {detailPO.paymentTerms || 'Standard Market Terms'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#5C6B8A]">Receipt Progress</div>
                        <div className="font-mono font-semibold text-[#14204A] mt-0.5">
                          {(rec?.receivedQty || 0).toLocaleString('en-IN')} /{' '}
                          {detailPO.totalQuantity.toLocaleString('en-IN')} (
                          {rec?.receivedPercent || 0}%)
                        </div>
                      </div>
                    </div>

                    {/* Items Breakdown with Ordered vs Received */}
                    <div className="border border-[#D8E0EE] rounded-lg overflow-hidden">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#F9FAFB] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                            <th className="py-2 px-3 w-8">#</th>
                            <th className="py-2 px-3">Quality &amp; Description</th>
                            <th className="py-2 px-3 text-right">Ordered</th>
                            <th className="py-2 px-3 text-right">Received</th>
                            <th className="py-2 px-3 text-right">Rate</th>
                            <th className="py-2 px-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D8E0EE]">
                          {detailPO.items.map((item, idx) => {
                            const subKey = getPurchaseLineReceiptKey(
                              item.quality,
                              item.subQuality
                            );
                            const rcvd =
                              item.subQuality?.trim()
                                ? rec?.receivedByQualitySub[subKey] || 0
                                : rec?.receivedByQuality[
                                    (item.quality || '').trim().toLowerCase()
                                  ] || 0;
                            return (
                              <tr key={idx}>
                                <td className="py-2.5 px-3 font-mono text-[#5C6B8A]">
                                  {item.sr || idx + 1}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-medium text-[#14204A]">
                                    {item.quality}
                                    {item.subQuality ? (
                                      <span className="font-mono font-semibold text-[#1B2A5E]">
                                        {' '}
                                        · {item.subQuality}
                                      </span>
                                    ) : null}
                                  </div>
                                  {item.description && (
                                    <div className="text-[11px] text-[#5C6B8A]">
                                      {item.description}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  {item.quantity.toLocaleString('en-IN')} {item.unit}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  <span
                                    className={
                                      rcvd >= item.quantity
                                        ? 'text-emerald-700 font-semibold'
                                        : rcvd > 0
                                        ? 'text-amber-700 font-medium'
                                        : 'text-[#5C6B8A]'
                                    }
                                  >
                                    {rcvd.toLocaleString('en-IN')} {item.unit}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  {formatMoney(item.rate, currency)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                                  {formatMoney(item.amount, currency)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          {((detailPO.transportCharges || 0) > 0 ||
                            (detailPO.roundOff || 0) !== 0) && (
                            <>
                              <tr className="bg-white border-t border-[#D8E0EE] font-mono text-xs text-[#44537A]">
                                <td colSpan={5} className="py-1.5 px-3 text-right">
                                  Items Subtotal
                                </td>
                                <td className="py-1.5 px-3 text-right tabular-nums text-[#14204A]">
                                  {formatMoney(
                                    detailPO.subtotal && detailPO.subtotal > 0
                                      ? detailPO.subtotal
                                      : detailPO.items.reduce(
                                          (sum, it) => sum + (Number(it.amount) || 0),
                                          0
                                        ),
                                    currency
                                  )}
                                </td>
                              </tr>
                              {(detailPO.transportCharges || 0) > 0 && (
                                <tr className="bg-white font-mono text-xs text-[#44537A]">
                                  <td colSpan={5} className="py-1 px-3 text-right">
                                    Transport Charges
                                  </td>
                                  <td className="py-1 px-3 text-right tabular-nums text-[#14204A]">
                                    {formatMoney(detailPO.transportCharges || 0, currency)}
                                  </td>
                                </tr>
                              )}
                              {(detailPO.roundOff || 0) !== 0 && (
                                <tr className="bg-white font-mono text-xs text-[#44537A]">
                                  <td colSpan={5} className="py-1 px-3 text-right">
                                    Round Off
                                  </td>
                                  <td className="py-1 px-3 text-right tabular-nums text-[#14204A]">
                                    {(detailPO.roundOff || 0) > 0 ? '+' : '−'}
                                    {formatMoney(Math.abs(detailPO.roundOff || 0), currency)}
                                  </td>
                                </tr>
                              )}
                            </>
                          )}
                          <tr className="bg-[#F9FAFB] border-t border-[#D8E0EE] font-mono font-semibold text-xs">
                            <td colSpan={2} className="py-2.5 px-3 text-right text-[#44537A]">
                              Grand Total
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[#14204A]">
                              {detailPO.totalQuantity.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">
                              {(rec?.receivedQty || 0).toLocaleString('en-IN')}
                            </td>
                            <td />
                            <td className="py-2.5 px-3 text-right tabular-nums text-[#14204A]">
                              {formatMoney(detailPO.totalAmount, currency)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {detailPO.remarks && (
                      <div className="p-3 bg-[#F9FAFB] border border-[#D8E0EE] rounded-md text-xs text-[#2D3B63]">
                        <span className="font-semibold text-[#14204A]">Remarks: </span>
                        {detailPO.remarks}
                      </div>
                    )}

                    {/* Linked Goods IN Challans */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[#14204A] flex items-center gap-1.5">
                        <PackageCheck className="w-3.5 h-3.5 text-[#C8102E]" />
                        Linked Goods IN Challans ({rec?.linkedPurchases.length || 0})
                      </div>
                      {!rec || rec.linkedPurchases.length === 0 ? (
                        <div className="p-3 bg-[#F9FAFB] border border-[#D8E0EE] rounded-md text-xs text-[#5C6B8A]">
                          No inward purchase challans logged against this PO yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#D8E0EE] border border-[#D8E0EE] rounded-lg overflow-hidden">
                          {rec.linkedPurchases.map((p) => (
                            <div
                              key={p.id}
                              className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDetailPoId(null);
                                    onOpenPurchaseDetail(p.id);
                                  }}
                                  className="font-mono font-semibold text-[#C8102E] hover:underline cursor-pointer shrink-0"
                                >
                                  {p.entryNumber}
                                </button>
                                <span className="font-mono text-[#5C6B8A] shrink-0">
                                  {p.purchaseDate} · CH: {p.chalanNumber}
                                </span>
                                <span className="text-[#44537A] truncate">
                                  {p.goodsReceivedBy
                                    ? `Rcvd by ${p.goodsReceivedBy}`
                                    : 'Draft'}
                                </span>
                              </div>
                              <div className="font-mono tabular-nums text-right shrink-0">
                                <span className="font-semibold text-[#14204A]">
                                  {p.totalQuantity.toLocaleString('en-IN')} qty
                                </span>
                                <span className="text-[#5C6B8A] ml-2">
                                  {formatMoney(p.totalAmount, currency)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Modal Footer */}
                  <div className="px-6 py-3.5 border-t border-[#D8E0EE] bg-[#F9FAFB] flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <VoucherActionButton
                        label="PO Voucher"
                        title="Print, Share, or Send Purchase Order"
                        variant="secondary"
                        menuAlign="left"
                        menuDirection="up"
                        showWhatsApp
                        onAction={(action) =>
                          onPrintPurchaseOrder(detailPO, action)
                        }
                      />
                      {onRemindInMyDay && (
                        <button
                          type="button"
                          onClick={() =>
                            onRemindInMyDay({
                              title: `Follow up on Purchase Order ${detailPO.poNumber} — ${detailPO.vendorName}`,
                              notes: [
                                `PO ${detailPO.poNumber} (${detailPO.godown})`,
                                `Status: ${detailPO.status}`,
                                detailPO.expectedDeliveryDate
                                  ? `Expected: ${detailPO.expectedDeliveryDate}`
                                  : '',
                                detailPO.salesOrderNumber
                                  ? `Linked SO: ${detailPO.salesOrderNumber}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · '),
                              dueDate: detailPO.expectedDeliveryDate || undefined,
                              linkedEntityType: 'purchase_order',
                              linkedEntityId: detailPO.id,
                              linkedEntityLabel: `${detailPO.poNumber} · ${detailPO.vendorName}`,
                              sourceLabel: `Purchase Order ${detailPO.poNumber}`,
                            })
                          }
                          title="Schedule a reminder for this Purchase Order in My Day"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#14204A] border border-[#C8102E]/35 bg-[#FDF2F4]/70 hover:bg-[#FDF2F4] hover:border-[#C8102E] rounded-md whitespace-nowrap cursor-pointer transition-colors"
                        >
                          <BellRing className="w-3.5 h-3.5 text-[#C8102E]" />
                          Remind in My Day
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailPoId(null);
                            openEditPoDrawer(detailPO);
                          }}
                          className="btn-secondary px-3 py-1.5 text-xs"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit PO
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {canReceive && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailPoId(null);
                            onReceiveGoodsFromPO(detailPO);
                          }}
                          className="btn-primary px-3.5 py-1.5 text-xs"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                          Receive Goods (Log Inward Chalan)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailPoId(null)}
                        className="btn-secondary px-3.5 py-1.5 text-xs"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DELETE CONFIRMATION MODAL (ADMIN / SUPER ADMIN)                    */}
      {/* ================================================================= */}
      {deletingPO && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-[#D8E0EE] shadow-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#14204A]">
                Delete Purchase Order {deletingPO.poNumber}?
              </h3>
              <p className="text-xs text-[#5C6B8A]">
                This permanently removes PO{' '}
                <span className="font-mono font-semibold text-[#14204A]">
                  {deletingPO.poNumber}
                </span>{' '}
                for {deletingPO.vendorName}. Existing inward purchase challans will not be
                deleted.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingPO(null)}
                className="btn-secondary px-3.5 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? 'Deleting...' : 'Delete PO'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
