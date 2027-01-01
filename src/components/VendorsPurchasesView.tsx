import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  History,
  Image as ImageIcon,
  Link2,
  Lock,
  Paperclip,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Warehouse,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  computeContiguousItemGroups,
  computePurchaseMetrics,
  computePurchaseOrderReceiptSummary,
  CreatePurchaseEntryInput,
  CreatePurchaseOrderInput,
  CreateVendorInput,
  CurrencyCode,
  DEFAULT_SUB_QUALITY,
  formatContactPhoneForRole,
  formatFileSize,
  formatMoney,
  formatPurchaseEntryNumber,
  formatQualityWithSub,
  generateNextVendorCode,
  getItemSubQualities,
  getMasterStatusDotClass,
  getMasterStatusTextClass,
  getPurchaseLineReceiptKey,
  getPurchaseStatusDotClass,
  getPurchaseStatusTextClass,
  getRolePermissions,
  getSubQualityOptions,
  GlobalCounter,
  GODOWN_LABELS,
  GodownCode,
  GODOWNS,
  isValidGmailAddress,
  MASTER_RECORD_STATUSES,
  MasterRecordStatus,
  MyDayReminderDraft,
  PurchaseEntry,
  PurchaseLineItem,
  PurchaseOrder,
  PurchaseOrderStatus,
  PurchaseStatus,
  SalesOrder,
  TicketAttachment,
  UNITS,
  UserRole,
  Vendor,
} from '../types';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';
import {
  deleteCrmAttachmentFile,
  fetchAuthenticatedCrmBlobUrl,
  uploadCrmAttachment,
} from '../services/crmUploadService';
import { PurchaseOrdersSection } from './PurchaseOrdersSection';
import { UsernameInput } from './MentionComposer';
import { SubQualityCombobox } from './SubQualityCombobox';

interface VendorsPurchasesViewProps {
  role: UserRole;
  currency: CurrencyCode;
  vendors: Vendor[];
  purchases: PurchaseEntry[];
  purchaseOrders: PurchaseOrder[];
  salesOrders: SalesOrder[];
  purchaseCounter: GlobalCounter;
  poCounter: GlobalCounter;
  catalogItems: CatalogItem[];
  receiverSuggestions: string[];
  onCreateVendor: (input: CreateVendorInput) => Promise<Vendor>;
  onUpdateVendor: (vendor: Vendor, updates: CreateVendorInput) => Promise<void>;
  onUpdateVendorStatus: (vendorId: string, status: MasterRecordStatus) => Promise<void>;
  onDeleteVendor: (vendor: Vendor) => Promise<void>;
  onCreatePurchase: (input: CreatePurchaseEntryInput) => Promise<PurchaseEntry>;
  onUpdatePurchase: (
    existing: PurchaseEntry,
    input: CreatePurchaseEntryInput
  ) => Promise<void>;
  onFinalisePurchase: (
    entry: PurchaseEntry,
    payload: {
      goodsReceivedBy: string;
      invoiceNumber?: string;
      remarks?: string;
      attachments?: TicketAttachment[];
    }
  ) => Promise<void>;
  onUpdatePurchaseAttachments: (
    entry: PurchaseEntry,
    attachments: TicketAttachment[],
    invoiceNumber?: string
  ) => Promise<void>;
  onDeletePurchase: (entry: PurchaseEntry) => Promise<void>;
  onPrintPurchase: (
    entry: PurchaseEntry,
    action?: VoucherQuickAction
  ) => void;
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
  onOpenSalesOrder?: (orderId: string) => void;
  onRemindInMyDay?: (draft: MyDayReminderDraft) => void;
  quickCreateVoucher?: { kind: 'purchase_order' | 'purchase_entry'; nonce: number } | null;
  onClearQuickCreateVoucher?: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

type ActiveTab = 'purchases' | 'purchase_orders' | 'vendors';

interface PriceHistoryTransaction {
  purchaseId: string;
  entryNumber: string;
  purchaseDate: string;
  godown: GodownCode;
  vendorId: string;
  vendorName: string;
  vendorCode: string;
  chalanNumber: string;
  quality: string;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  status: PurchaseStatus;
}

const EMPTY_LINE_ITEM = (sr = 1): PurchaseLineItem => ({
  sr,
  quality: '',
  subQuality: DEFAULT_SUB_QUALITY,
  description: '',
  quantity: 0,
  unit: 'Mtr',
  rate: 0,
  amount: 0,
});

const EMPTY_VENDOR_FORM = (nextCode: string): CreateVendorInput => ({
  code: nextCode,
  name: '',
  username: '',
  marketOrCity: '',
  gstin: '',
  contactName: '',
  phone: '',
  portalGmail: '',
  portalEnabled: false,
  status: 'Active',
  notes: '',
});

export const VendorsPurchasesView: React.FC<VendorsPurchasesViewProps> = ({
  role,
  currency,
  vendors,
  purchases,
  purchaseOrders,
  salesOrders,
  purchaseCounter,
  poCounter,
  catalogItems,
  receiverSuggestions,
  onCreateVendor,
  onUpdateVendor,
  onUpdateVendorStatus,
  onDeleteVendor,
  onCreatePurchase,
  onUpdatePurchase,
  onFinalisePurchase,
  onUpdatePurchaseAttachments,
  onDeletePurchase,
  onPrintPurchase,
  onCreatePurchaseOrder,
  onUpdatePurchaseOrder,
  onUpdatePurchaseOrderStatus,
  onDeletePurchaseOrder,
  onPrintPurchaseOrder,
  onOpenSalesOrder,
  onRemindInMyDay,
  quickCreateVoucher,
  onClearQuickCreateVoucher,
  onNotify,
}) => {
  const perms = getRolePermissions(role);
  const isStaff = perms.isStaff;
  const isAdminOrAbove = perms.isAdminOrAbove;

  const [activeTab, setActiveTab] = useState<ActiveTab>('purchases');
  const [openNewPoSignal, setOpenNewPoSignal] = useState(0);

  // Purchase register filters
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [godownFilter, setGodownFilter] = useState<'ALL' | GodownCode>('ALL');
  const [vendorFilter, setVendorFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PurchaseStatus>('ALL');

  // Vendor directory filters
  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorStatusFilter, setVendorStatusFilter] = useState<'ALL' | MasterRecordStatus>('ALL');

  // Purchase Create / Edit Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseEntry | null>(null);
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [godown, setGodown] = useState<GodownCode>('G1');
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [linkedPoId, setLinkedPoId] = useState('');
  const [linkedPoNumber, setLinkedPoNumber] = useState('');
  const [chalanNumber, setChalanNumber] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [lineItems, setLineItems] = useState<PurchaseLineItem[]>([EMPTY_LINE_ITEM(1)]);
  const [subQualityAutoOpen, setSubQualityAutoOpen] = useState<{
    rowIdx: number;
    nonce: number;
  }>({ rowIdx: -1, nonce: 0 });
  const [purchaseStatus, setPurchaseStatus] = useState<PurchaseStatus>('Draft');
  const [goodsReceivedBy, setGoodsReceivedBy] = useState('');
  const [remarks, setRemarks] = useState('');
  const [formAttachments, setFormAttachments] = useState<TicketAttachment[]>([]);
  const [uploadingFormFile, setUploadingFormFile] = useState(false);
  const [savingPurchase, setSavingPurchase] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick inline vendor creation inside purchase drawer
  const [quickVendorOpen, setQuickVendorOpen] = useState(false);
  const [quickVendorName, setQuickVendorName] = useState('');
  const [quickVendorMarket, setQuickVendorMarket] = useState('');
  const [quickVendorPhone, setQuickVendorPhone] = useState('');
  const [quickVendorGstin, setQuickVendorGstin] = useState('');
  const [savingQuickVendor, setSavingQuickVendor] = useState(false);

  // Last Price History Watch (at least last 5 transactions) inside Purchase Entry drawer
  const [priceHistoryOpen, setPriceHistoryOpen] = useState(false);
  const [priceHistoryRowIdx, setPriceHistoryRowIdx] = useState(0);
  const [priceHistoryScope, setPriceHistoryScope] = useState<'vendor' | 'all'>('vendor');
  const [priceHistoryCustomFilter, setPriceHistoryCustomFilter] = useState('');
  const [priceHistoryShowAll, setPriceHistoryShowAll] = useState(false);

  // Vendor Modal state
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [vendorForm, setVendorForm] = useState<CreateVendorInput>(() =>
    EMPTY_VENDOR_FORM('VND-01')
  );
  const [savingVendor, setSavingVendor] = useState(false);
  const [vendorFormError, setVendorFormError] = useState<string | null>(null);

  // Quick Finalise Chalan Modal state
  const [finalisingEntry, setFinalisingEntry] = useState<PurchaseEntry | null>(null);
  const [finaliseReceivedBy, setFinaliseReceivedBy] = useState('');
  const [finaliseInvoiceNo, setFinaliseInvoiceNo] = useState('');
  const [finaliseRemarks, setFinaliseRemarks] = useState('');
  const [finaliseAttachments, setFinaliseAttachments] = useState<TicketAttachment[]>([]);
  const [uploadingFinaliseFile, setUploadingFinaliseFile] = useState(false);
  const [savingFinalise, setSavingFinalise] = useState(false);
  const [finaliseError, setFinaliseError] = useState<string | null>(null);

  // Detail & Invoices Drawer state
  const [detailPurchaseId, setDetailPurchaseId] = useState<string | null>(null);
  const [detailInvoiceInput, setDetailInvoiceInput] = useState('');
  const [uploadingDetailFile, setUploadingDetailFile] = useState(false);
  const [savingDetailInvoice, setSavingDetailInvoice] = useState(false);

  // Authenticated Attachment Preview Modal
  const [previewState, setPreviewState] = useState<{
    attachment: TicketAttachment;
    blobUrl: string;
  } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'purchase'; item: PurchaseEntry }
    | { kind: 'vendor'; item: Vendor }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const formFileInputRef = useRef<HTMLInputElement | null>(null);
  const finaliseFileInputRef = useRef<HTMLInputElement | null>(null);
  const detailFileInputRef = useRef<HTMLInputElement | null>(null);

  const detailPurchase = useMemo(
    () => purchases.find((p) => p.id === detailPurchaseId) || null,
    [purchases, detailPurchaseId]
  );

  useEffect(() => {
    if (detailPurchase) {
      setDetailInvoiceInput(detailPurchase.invoiceNumber || '');
    }
  }, [detailPurchase]);

  // Cleanup Blob URL on preview close or unmount
  useEffect(() => {
    return () => {
      if (previewState?.blobUrl) {
        URL.revokeObjectURL(previewState.blobUrl);
      }
    };
  }, [previewState]);

  const closePreview = () => {
    if (previewState?.blobUrl) {
      URL.revokeObjectURL(previewState.blobUrl);
    }
    setPreviewState(null);
  };

  // KPIs
  const kpis = useMemo(() => {
    let g1Count = 0;
    let g1Amount = 0;
    let g1Qty = 0;
    let g2Count = 0;
    let g2Amount = 0;
    let g2Qty = 0;
    let finalisedCount = 0;
    let draftCount = 0;
    let totalAmount = 0;
    let totalAttachments = 0;

    for (const p of purchases) {
      totalAmount += p.totalAmount || 0;
      totalAttachments += p.attachments?.length || 0;
      if (p.status === 'Finalised') finalisedCount += 1;
      else draftCount += 1;
      if (p.godown === 'G2') {
        g2Count += 1;
        g2Amount += p.totalAmount || 0;
        g2Qty += p.totalQuantity || 0;
      } else {
        g1Count += 1;
        g1Amount += p.totalAmount || 0;
        g1Qty += p.totalQuantity || 0;
      }
    }

    const activeVendors = vendors.filter((v) => v.status === 'Active').length;
    const portalEnabledVendors = vendors.filter((v) => v.portalEnabled && v.portalGmail).length;

    return {
      totalCount: purchases.length,
      finalisedCount,
      draftCount,
      totalAmount,
      totalAttachments,
      g1Count,
      g1Amount,
      g1Qty,
      g2Count,
      g2Amount,
      g2Qty,
      activeVendors,
      portalEnabledVendors,
    };
  }, [purchases, vendors]);

  // Vendor spend lookup
  const vendorStatsMap = useMemo(() => {
    const map = new Map<string, { count: number; amount: number; g1: number; g2: number }>();
    for (const p of purchases) {
      const prev = map.get(p.vendorId) || { count: 0, amount: 0, g1: 0, g2: 0 };
      prev.count += 1;
      prev.amount += p.totalAmount || 0;
      if (p.godown === 'G2') prev.g2 += 1;
      else prev.g1 += 1;
      map.set(p.vendorId, prev);
    }
    return map;
  }, [purchases]);

  // Filtered purchases
  const filteredPurchases = useMemo(() => {
    const q = purchaseSearch.trim().toLowerCase();
    return purchases.filter((p) => {
      if (godownFilter !== 'ALL' && p.godown !== godownFilter) return false;
      if (vendorFilter !== 'ALL' && p.vendorId !== vendorFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!q) return true;
      const itemText = p.items
        .map((i) => `${i.quality} ${i.subQuality || ''} ${i.description}`)
        .join(' ')
        .toLowerCase();
      return (
        p.entryNumber.toLowerCase().includes(q) ||
        p.chalanNumber.toLowerCase().includes(q) ||
        (p.invoiceNumber || '').toLowerCase().includes(q) ||
        (p.purchaseOrderNumber || '').toLowerCase().includes(q) ||
        p.vendorName.toLowerCase().includes(q) ||
        (p.vendorCode || '').toLowerCase().includes(q) ||
        (p.goodsReceivedBy || '').toLowerCase().includes(q) ||
        p.godown.toLowerCase().includes(q) ||
        itemText.includes(q)
      );
    });
  }, [purchases, purchaseSearch, godownFilter, vendorFilter, statusFilter]);

  // Filtered vendors
  const filteredVendors = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    return vendors.filter((v) => {
      if (vendorStatusFilter !== 'ALL' && v.status !== vendorStatusFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        (v.username || '').toLowerCase().includes(q) ||
        v.code.toLowerCase().includes(q) ||
        (v.marketOrCity || '').toLowerCase().includes(q) ||
        (v.gstin || '').toLowerCase().includes(q) ||
        (v.contactName || '').toLowerCase().includes(q) ||
        formatContactPhoneForRole(v.phone, role).toLowerCase().includes(q) ||
        (v.portalGmail || '').toLowerCase().includes(q)
      );
    });
  }, [vendors, vendorSearch, vendorStatusFilter, role]);

  const liveMetrics = useMemo(() => computePurchaseMetrics(lineItems), [lineItems]);

  const nextEntryNumberPreview = useMemo(
    () =>
      formatPurchaseEntryNumber(
        purchaseCounter.nextGlobalSeq || 1001,
        purchaseCounter.prefix || 'PUR'
      ),
    [purchaseCounter]
  );

  // Open New Purchase Drawer
  const openNewPurchaseDrawer = () => {
    setEditingPurchase(null);
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setGodown('G1');
    setSelectedVendorId(vendors[0]?.id || '');
    setLinkedPoId('');
    setLinkedPoNumber('');
    setChalanNumber('');
    setInvoiceNumber('');
    setLineItems([EMPTY_LINE_ITEM(1)]);
    setPurchaseStatus('Draft');
    setGoodsReceivedBy('');
    setRemarks('');
    setFormAttachments([]);
    setQuickVendorOpen(vendors.length === 0);
    setQuickVendorName('');
    setQuickVendorMarket('');
    setQuickVendorPhone('');
    setQuickVendorGstin('');
    setPriceHistoryOpen(false);
    setPriceHistoryRowIdx(0);
    setPriceHistoryScope(vendors.length > 0 ? 'vendor' : 'all');
    setPriceHistoryCustomFilter('');
    setPriceHistoryShowAll(false);
    setFormError(null);
    setDrawerOpen(true);
  };

  useEffect(() => {
    if (!quickCreateVoucher || !isStaff) return;
    if (quickCreateVoucher.kind === 'purchase_order') {
      setActiveTab('purchase_orders');
      setOpenNewPoSignal((n) => n + 1);
    } else if (quickCreateVoucher.kind === 'purchase_entry') {
      setActiveTab('purchases');
      openNewPurchaseDrawer();
    }
    onClearQuickCreateVoucher?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickCreateVoucher, isStaff]);

  // Receive Goods directly against an open Purchase Order
  const handleReceiveGoodsFromPO = (po: PurchaseOrder) => {
    const rec = computePurchaseOrderReceiptSummary(po, purchases);
    const remainingLines: PurchaseLineItem[] = po.items
      .map((item, idx) => {
        const subKey = getPurchaseLineReceiptKey(item.quality, item.subQuality);
        const receivedForQuality = item.subQuality?.trim()
          ? rec.receivedByQualitySub[subKey] || 0
          : rec.receivedByQuality[(item.quality || '').trim().toLowerCase()] || 0;
        const remaining = Math.max(
          0,
          Math.round((item.quantity - receivedForQuality) * 100) / 100
        );
        const qty = remaining > 0 ? remaining : item.quantity;
        return {
          sr: idx + 1,
          quality: item.quality,
          subQuality: (item.subQuality || '').trim(),
          description: item.description || '',
          quantity: qty,
          unit: item.unit || 'Mtr',
          rate: item.rate || 0,
          amount: Math.round(qty * (item.rate || 0) * 100) / 100,
        };
      })
      .filter((l) => l.quantity > 0);

    setEditingPurchase(null);
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setGodown(po.godown || 'G1');
    setSelectedVendorId(po.vendorId);
    setLinkedPoId(po.id);
    setLinkedPoNumber(po.poNumber);
    setChalanNumber('');
    setInvoiceNumber('');
    setLineItems(
      remainingLines.length > 0 ? remainingLines : [EMPTY_LINE_ITEM(1)]
    );
    setPurchaseStatus('Draft');
    setGoodsReceivedBy('');
    setRemarks(
      po.salesOrderNumber
        ? `Against ${po.poNumber} (SO: ${po.salesOrderNumber})`
        : `Against ${po.poNumber}`
    );
    setFormAttachments([]);
    setQuickVendorOpen(false);
    setPriceHistoryOpen(false);
    setPriceHistoryRowIdx(0);
    setPriceHistoryScope('vendor');
    setPriceHistoryCustomFilter('');
    setPriceHistoryShowAll(false);
    setFormError(null);
    setDrawerOpen(true);
  };

  // Open Edit Purchase Drawer
  const openEditPurchaseDrawer = (entry: PurchaseEntry) => {
    setEditingPurchase(entry);
    setPurchaseDate(entry.purchaseDate || new Date().toISOString().slice(0, 10));
    setGodown(entry.godown || 'G1');
    setSelectedVendorId(entry.vendorId);
    setLinkedPoId(entry.purchaseOrderId || '');
    setLinkedPoNumber(entry.purchaseOrderNumber || '');
    setChalanNumber(entry.chalanNumber);
    setInvoiceNumber(entry.invoiceNumber || '');
    setLineItems(
      entry.items.length > 0
        ? entry.items.map((it, i) => ({ ...it, subQuality: it.subQuality || '', sr: i + 1 }))
        : [EMPTY_LINE_ITEM(1)]
    );
    setPurchaseStatus(entry.status);
    setGoodsReceivedBy(entry.goodsReceivedBy || '');
    setRemarks(entry.remarks || '');
    setFormAttachments(entry.attachments || []);
    setQuickVendorOpen(false);
    setPriceHistoryOpen(false);
    setPriceHistoryRowIdx(0);
    setPriceHistoryScope('vendor');
    setPriceHistoryCustomFilter('');
    setPriceHistoryShowAll(false);
    setFormError(null);
    setDrawerOpen(true);
  };

  // Open Add / Edit Vendor Modal
  const openNewVendorModal = () => {
    setEditingVendor(null);
    setVendorForm(EMPTY_VENDOR_FORM(generateNextVendorCode(vendors)));
    setVendorFormError(null);
    setVendorModalOpen(true);
  };

  const openEditVendorModal = (vendor: Vendor) => {
    setEditingVendor(vendor);
    setVendorForm({
      code: vendor.code,
      name: vendor.name,
      username: vendor.username || '',
      marketOrCity: vendor.marketOrCity || '',
      gstin: vendor.gstin || '',
      contactName: vendor.contactName || '',
      phone: perms.canViewFullContactPhones
        ? vendor.phone || ''
        : formatContactPhoneForRole(vendor.phone, role),
      portalGmail: vendor.portalGmail || '',
      portalEnabled: Boolean(vendor.portalEnabled),
      status: vendor.status || 'Active',
      notes: vendor.notes || '',
    });
    setVendorFormError(null);
    setVendorModalOpen(true);
  };

  // Open Quick Finalise Modal
  const openFinaliseModal = (entry: PurchaseEntry) => {
    setFinalisingEntry(entry);
    setFinaliseReceivedBy(entry.goodsReceivedBy || '');
    setFinaliseInvoiceNo(entry.invoiceNumber || '');
    setFinaliseRemarks(entry.remarks || '');
    setFinaliseAttachments(entry.attachments || []);
    setFinaliseError(null);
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
          if (matchedCatalog) {
            if (!next.unit) next.unit = matchedCatalog.unit || 'Mtr';
            if (!next.rate && matchedCatalog.defaultRate > 0) {
              next.rate = matchedCatalog.defaultRate;
            }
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
    setLineItems((prev) => [...prev, EMPTY_LINE_ITEM(prev.length + 1)]);
  };

  const removeLineItem = (idx: number) => {
    setLineItems((prev) => {
      if (prev.length <= 1) return [EMPTY_LINE_ITEM(1)];
      return prev.filter((_, i) => i !== idx).map((r, i) => ({ ...r, sr: i + 1 }));
    });
  };

  // File Upload helper
  const handleFileUpload = async (
    files: FileList | null,
    targetPortalGmail: string,
    onUploaded: (newAtts: TicketAttachment[]) => Promise<void> | void,
    setBusy: (b: boolean) => void
  ) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const uploaded: TicketAttachment[] = [];
      for (const file of Array.from(files)) {
        const att = await uploadCrmAttachment(file, targetPortalGmail);
        uploaded.push(att);
      }
      if (uploaded.length > 0) {
        await onUploaded(uploaded);
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to upload invoice document.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  // Preview authenticated attachment
  const handlePreviewAttachment = async (att: TicketAttachment) => {
    setLoadingPreviewId(att.id);
    try {
      const blobUrl = await fetchAuthenticatedCrmBlobUrl(att.url);
      if (previewState?.blobUrl) {
        URL.revokeObjectURL(previewState.blobUrl);
      }
      setPreviewState({ attachment: att, blobUrl });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to open invoice file.',
        'error'
      );
    } finally {
      setLoadingPreviewId(null);
    }
  };

  // Quick Add Vendor inside Purchase Drawer
  const handleQuickAddVendor = async () => {
    const cleanName = quickVendorName.trim();
    if (!cleanName) {
      setFormError('Enter a Vendor Name to add a quick vendor.');
      return;
    }
    setSavingQuickVendor(true);
    setFormError(null);
    try {
      const created = await onCreateVendor({
        code: generateNextVendorCode(vendors),
        name: cleanName,
        marketOrCity: quickVendorMarket.trim(),
        gstin: quickVendorGstin.trim().toUpperCase(),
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
      setQuickVendorGstin('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add vendor.');
    } finally {
      setSavingQuickVendor(false);
    }
  };

  // Submit Purchase Create / Edit
  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const vendor = vendors.find((v) => v.id === selectedVendorId);
    if (!vendor) {
      setFormError('Please select a vendor (or create one using Quick Add Vendor).');
      return;
    }
    if (!chalanNumber.trim()) {
      setFormError('Chalan No. is required.');
      return;
    }
    const validLines = lineItems.filter(
      (l) => l.quality.trim().length > 0 && Number(l.quantity) > 0
    );
    if (validLines.length === 0) {
      setFormError('Add at least one Quality line with Quantity greater than 0.');
      return;
    }
    if (purchaseStatus === 'Finalised' && goodsReceivedBy.trim().length < 2) {
      setFormError('Goods Received By is mandatory to finalise this chalan.');
      return;
    }

    setSavingPurchase(true);
    try {
      const normalizedLines = validLines.map((l) => ({
        ...l,
        subQuality: (l.subQuality || '').trim() || DEFAULT_SUB_QUALITY,
      }));
      const payload: CreatePurchaseEntryInput = {
        purchaseDate,
        godown,
        vendor,
        chalanNumber: chalanNumber.trim(),
        invoiceNumber: invoiceNumber.trim(),
        items: normalizedLines,
        status: purchaseStatus,
        goodsReceivedBy: goodsReceivedBy.trim(),
        remarks: remarks.trim(),
        attachments: formAttachments,
        purchaseOrderId: linkedPoId || '',
        purchaseOrderNumber: linkedPoId ? linkedPoNumber : '',
      };
      if (editingPurchase) {
        await onUpdatePurchase(editingPurchase, payload);
      } else {
        await onCreatePurchase(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save purchase entry.'
      );
    } finally {
      setSavingPurchase(false);
    }
  };

  // Submit Quick Finalise Modal
  const handleConfirmFinalise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalisingEntry) return;
    setFinaliseError(null);
    if (finaliseReceivedBy.trim().length < 2) {
      setFinaliseError('Goods Received By is mandatory (enter receiver full name).');
      return;
    }
    setSavingFinalise(true);
    try {
      await onFinalisePurchase(finalisingEntry, {
        goodsReceivedBy: finaliseReceivedBy.trim(),
        invoiceNumber: finaliseInvoiceNo.trim(),
        remarks: finaliseRemarks.trim(),
        attachments: finaliseAttachments,
      });
      setFinalisingEntry(null);
    } catch (err) {
      setFinaliseError(
        err instanceof Error ? err.message : 'Unable to finalise purchase chalan.'
      );
    } finally {
      setSavingFinalise(false);
    }
  };

  // Submit Vendor Modal
  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setVendorFormError(null);
    if (!vendorForm.name.trim()) {
      setVendorFormError('Vendor Name is required.');
      return;
    }
    const cleanGmail = vendorForm.portalGmail.trim().toLowerCase();
    if (cleanGmail && !isValidGmailAddress(cleanGmail)) {
      setVendorFormError('Vendor Portal Gmail must be a valid @gmail.com address.');
      return;
    }
    if (vendorForm.portalEnabled && !cleanGmail) {
      setVendorFormError('Enter a @gmail.com address to enable Vendor Portal access.');
      return;
    }

    setSavingVendor(true);
    try {
      const cleaned: CreateVendorInput = {
        ...vendorForm,
        phone:
          editingVendor && !perms.canViewFullContactPhones
            ? editingVendor.phone || ''
            : vendorForm.phone,
        portalGmail: cleanGmail,
        portalEnabled: Boolean(vendorForm.portalEnabled && cleanGmail),
      };
      if (editingVendor) {
        await onUpdateVendor(editingVendor, cleaned);
      } else {
        await onCreateVendor(cleaned);
      }
      setVendorModalOpen(false);
    } catch (err) {
      setVendorFormError(
        err instanceof Error ? err.message : 'Unable to save vendor.'
      );
    } finally {
      setSavingVendor(false);
    }
  };

  // Export Purchases CSV
  const handleExportCSV = () => {
    const headers = [
      'EntryNumber',
      'PurchaseDate',
      'Godown',
      'VendorCode',
      'VendorName',
      'ChalanNo',
      'InvoiceNo',
      'ItemsCount',
      'Qualities',
      'TotalQty',
      'TotalAmount',
      'Status',
      'GoodsReceivedBy',
      'FinalisedAt',
      'AttachmentsCount',
    ];
    const rows = filteredPurchases.map((p) =>
      [
        p.entryNumber,
        p.purchaseDate,
        p.godown,
        p.vendorCode || '',
        `"${(p.vendorName || '').replace(/"/g, '""')}"`,
        `"${(p.chalanNumber || '').replace(/"/g, '""')}"`,
        `"${(p.invoiceNumber || '').replace(/"/g, '""')}"`,
        p.items.length,
        `"${p.items.map((i) => `${formatQualityWithSub(i.quality, i.subQuality)} (${i.quantity} ${i.unit})`).join('; ').replace(/"/g, '""')}"`,
        p.totalQuantity,
        p.totalAmount,
        p.status,
        `"${(p.goodsReceivedBy || '').replace(/"/g, '""')}"`,
        `"${(p.finalisedAt || '').replace(/"/g, '""')}"`,
        p.attachments?.length || 0,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Purchase_Inward_Register_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported Purchase Inward CSV.');
  };

  // Confirm Delete Execution
  const handleExecuteDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.kind === 'purchase') {
        await onDeletePurchase(confirmDelete.item);
        if (detailPurchaseId === confirmDelete.item.id) setDetailPurchaseId(null);
      } else {
        await onDeleteVendor(confirmDelete.item);
      }
      setConfirmDelete(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to delete record.',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const selectedVendorForForm = useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) || null,
    [vendors, selectedVendorId]
  );

  // Quality autocomplete suggestions combining Catalog Items + previously purchased qualities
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
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [catalogItems, purchases]);

  // Sub-quality suggestions indexed by quality name (catalog + historical POs/purchases/SOs)
  const subQualitySuggestionsByQuality = useMemo(() => {
    const map = new Map<string, string[]>();
    const addSub = (qualityName: string, sub?: string) => {
      const qKey = qualityName.trim().toLowerCase();
      const sVal = (sub || '').trim();
      if (!qKey || !sVal) return;
      const list = map.get(qKey) || [];
      if (!list.some((x) => x.toLowerCase() === sVal.toLowerCase())) {
        list.push(sVal);
        map.set(qKey, list);
      }
    };
    for (const it of catalogItems) {
      const subs = getItemSubQualities(it);
      for (const s of subs) {
        if (it.name) addSub(it.name, s);
        if (it.displayName) addSub(it.displayName, s);
      }
    }
    for (const po of purchaseOrders) {
      for (const line of po.items) addSub(line.quality, line.subQuality);
    }
    for (const p of purchases) {
      for (const line of p.items) addSub(line.quality, line.subQuality);
    }
    for (const so of salesOrders) {
      for (const line of so.lineItems) addSub(line.itemName, line.subQuality);
    }
    return map;
  }, [catalogItems, purchaseOrders, purchases, salesOrders]);

  const getSubQualitiesForQuality = (qualityText: string): string[] => {
    const key = qualityText.trim().toLowerCase();
    if (!key) return [];
    return subQualitySuggestionsByQuality.get(key) || [];
  };

  // All historical line-item transactions sorted newest first (excluding currently edited entry)
  const allHistoricalTransactions = useMemo<PriceHistoryTransaction[]>(() => {
    const rows: PriceHistoryTransaction[] = [];
    for (const p of purchases) {
      if (editingPurchase && p.id === editingPurchase.id) continue;
      for (const item of p.items) {
        if (!item.quality?.trim()) continue;
        rows.push({
          purchaseId: p.id,
          entryNumber: p.entryNumber,
          purchaseDate: p.purchaseDate,
          godown: p.godown,
          vendorId: p.vendorId,
          vendorName: p.vendorName,
          vendorCode: p.vendorCode,
          chalanNumber: p.chalanNumber,
          quality: item.quality,
          description: item.description || '',
          quantity: item.quantity,
          unit: item.unit || 'Mtr',
          rate: item.rate,
          amount: item.amount,
          status: p.status,
        });
      }
    }
    rows.sort((a, b) => {
      const dateDiff = (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
      if (dateDiff !== 0) return dateDiff;
      return (b.entryNumber || '').localeCompare(a.entryNumber || '');
    });
    return rows;
  }, [purchases, editingPurchase]);

  const queryPriceHistory = (
    qualityText: string,
    scope: 'vendor' | 'all'
  ): PriceHistoryTransaction[] => {
    const q = qualityText.trim().toLowerCase();
    const scoped =
      scope === 'vendor' && selectedVendorId
        ? allHistoricalTransactions.filter((t) => t.vendorId === selectedVendorId)
        : allHistoricalTransactions;

    if (!q) return scoped;

    const exact: PriceHistoryTransaction[] = [];
    const partial: PriceHistoryTransaction[] = [];
    for (const tx of scoped) {
      const tq = tx.quality.trim().toLowerCase();
      if (tq === q) {
        exact.push(tx);
      } else if (tq.includes(q) || q.includes(tq)) {
        partial.push(tx);
      }
    }
    return exact.length >= 5 ? exact : [...exact, ...partial];
  };

  const getInlineLastPriceSummary = (qualityText: string) => {
    const q = qualityText.trim();
    if (q.length < 2) return null;
    const vendorMatches = selectedVendorId
      ? queryPriceHistory(q, 'vendor')
      : [];
    if (vendorMatches.length > 0) {
      return {
        latest: vendorMatches[0],
        count: vendorMatches.length,
        fromSelectedVendor: true,
      };
    }
    const allMatches = queryPriceHistory(q, 'all');
    if (allMatches.length > 0) {
      return {
        latest: allMatches[0],
        count: allMatches.length,
        fromSelectedVendor: false,
      };
    }
    return null;
  };

  const openPriceHistoryForRow = (rowIdx: number) => {
    const safeIdx = Math.max(0, Math.min(rowIdx, lineItems.length - 1));
    const rowQuality = lineItems[safeIdx]?.quality || '';
    const vendorMatches = selectedVendorId
      ? queryPriceHistory(rowQuality, 'vendor')
      : [];
    const allMatches = queryPriceHistory(rowQuality, 'all');
    const nextScope: 'vendor' | 'all' =
      selectedVendorId && (vendorMatches.length > 0 || allMatches.length === 0)
        ? 'vendor'
        : 'all';

    setPriceHistoryRowIdx(safeIdx);
    setPriceHistoryScope(nextScope);
    setPriceHistoryCustomFilter('');
    setPriceHistoryShowAll(false);
    setPriceHistoryOpen(true);
  };

  const activePriceHistoryRow =
    lineItems[Math.min(priceHistoryRowIdx, Math.max(0, lineItems.length - 1))] ||
    lineItems[0];

  const effectiveHistoryQuery =
    priceHistoryCustomFilter.trim() || activePriceHistoryRow?.quality?.trim() || '';

  const activeHistoryAllMatches = useMemo(
    () => queryPriceHistory(effectiveHistoryQuery, 'all'),
    [allHistoricalTransactions, effectiveHistoryQuery]
  );

  const activeHistoryVendorMatches = useMemo(
    () => (selectedVendorId ? queryPriceHistory(effectiveHistoryQuery, 'vendor') : []),
    [allHistoricalTransactions, effectiveHistoryQuery, selectedVendorId]
  );

  const activeHistoryList =
    priceHistoryScope === 'vendor' && selectedVendorId
      ? activeHistoryVendorMatches
      : activeHistoryAllMatches;

  const visibleHistoryList = priceHistoryShowAll
    ? activeHistoryList
    : activeHistoryList.slice(0, 5);

  const activeHistoryStats = useMemo(() => {
    const windowRows = activeHistoryList.slice(0, 5);
    if (windowRows.length === 0) return null;
    const rates = windowRows.map((r) => r.rate);
    const lastRate = windowRows[0].rate;
    const minRate = Math.min(...rates);
    const maxRate = Math.max(...rates);
    const avgRate =
      Math.round((rates.reduce((sum, r) => sum + r, 0) / rates.length) * 100) / 100;
    return {
      lastRate,
      lastDate: windowRows[0].purchaseDate,
      minRate,
      maxRate,
      avgRate,
      sampleSize: windowRows.length,
    };
  }, [activeHistoryList]);

  const applyHistoricalRateToRow = (tx: PriceHistoryTransaction) => {
    const targetIdx = Math.max(0, Math.min(priceHistoryRowIdx, lineItems.length - 1));
    setLineItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== targetIdx) return row;
        const quality = row.quality.trim() ? row.quality : tx.quality;
        const unit = row.unit || tx.unit || 'Mtr';
        const rate = tx.rate;
        const qty = Math.max(0, Number(row.quantity) || 0);
        return {
          ...row,
          quality,
          unit,
          rate,
          amount: Math.round(qty * rate * 100) / 100,
        };
      })
    );
    onNotify(
      `Applied rate ${formatMoney(tx.rate, currency)} from ${tx.entryNumber} (${tx.purchaseDate}) to Row #${targetIdx + 1}.`
    );
  };

  const portalVendor = !isStaff ? vendors[0] || null : null;

  return (
    <div className="space-y-6">
      {/* Vendor Portal Profile Header Strip (Non-Staff Vendor View) */}
      {!isStaff && portalVendor && (
        <div className="arcline-surface p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#C8102E]" />
              <span className="text-sm font-semibold text-[#14204A]">
                {portalVendor.name}
              </span>
              <span className="font-mono text-xs text-[#5C6B8A]">
                {portalVendor.code}
              </span>
            </div>
            <div className="text-xs text-[#5C6B8A] flex flex-wrap items-center gap-x-4 gap-y-1">
              {portalVendor.marketOrCity && <span>{portalVendor.marketOrCity}</span>}
              {portalVendor.gstin && (
                <span className="font-mono">GSTIN: {portalVendor.gstin}</span>
              )}
              <span className="font-mono text-[#C8102E]">{portalVendor.portalGmail}</span>
            </div>
          </div>
          <div className="text-xs text-[#44537A] sm:text-right max-w-sm">
            Inspect your finished textile deliveries to Godown G1 &amp; G2, check receiver
            confirmations, print challans, and upload GST invoice PDFs directly on any entry.
          </div>
        </div>
      )}

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="arcline-surface p-4 space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
            Total Purchase Challans
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#14204A]">
            {kpis.totalCount}
          </div>
          <div className="text-xs text-[#5C6B8A] flex items-center gap-2 font-mono tabular-nums">
            <span className="text-emerald-700">{kpis.finalisedCount} Finalised</span>
            <span>·</span>
            <span className="text-amber-700">{kpis.draftCount} Draft</span>
          </div>
        </div>

        <div className="arcline-surface p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Godown G1 Inward
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#C8102E]">G1</span>
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#14204A]">
            {formatMoney(kpis.g1Amount, currency)}
          </div>
          <div className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            {kpis.g1Count} {kpis.g1Count === 1 ? 'chalan' : 'challans'} ·{' '}
            {kpis.g1Qty.toLocaleString('en-IN')} qty
          </div>
        </div>

        <div className="arcline-surface p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Godown G2 Inward
            </span>
            <span className="font-mono text-[11px] font-semibold text-emerald-700">G2</span>
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#14204A]">
            {formatMoney(kpis.g2Amount, currency)}
          </div>
          <div className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            {kpis.g2Count} {kpis.g2Count === 1 ? 'chalan' : 'challans'} ·{' '}
            {kpis.g2Qty.toLocaleString('en-IN')} qty
          </div>
        </div>

        <div className="arcline-surface p-4 space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
            {isStaff ? 'Vendors & Portal' : 'Total Purchase Value'}
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-[#14204A]">
            {isStaff ? vendors.length : formatMoney(kpis.totalAmount, currency)}
          </div>
          <div className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            {isStaff ? (
              <>
                {kpis.activeVendors} Active · {kpis.portalEnabledVendors} Portal Active
              </>
            ) : (
              <>
                {kpis.totalAttachments}{' '}
                {kpis.totalAttachments === 1 ? 'Invoice File' : 'Invoice Files'} attached
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tab Bar & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        {isStaff ? (
          <div className="arcline-segmented inline-flex flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('purchases')}
              className={
                activeTab === 'purchases'
                  ? 'arcline-tab-active px-4 py-1.5 whitespace-nowrap'
                  : 'arcline-tab px-4 py-1.5 whitespace-nowrap'
              }
            >
              Purchase Challans ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('purchase_orders')}
              className={
                activeTab === 'purchase_orders'
                  ? 'arcline-tab-active px-4 py-1.5 whitespace-nowrap'
                  : 'arcline-tab px-4 py-1.5 whitespace-nowrap'
              }
            >
              Purchase Orders ({purchaseOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('vendors')}
              className={
                activeTab === 'vendors'
                  ? 'arcline-tab-active px-4 py-1.5 whitespace-nowrap'
                  : 'arcline-tab px-4 py-1.5 whitespace-nowrap'
              }
            >
              Vendors &amp; Portal ({vendors.length})
            </button>
          </div>
        ) : (
          <div className="arcline-segmented inline-flex">
            <button
              type="button"
              onClick={() => setActiveTab('purchases')}
              className={
                activeTab === 'purchases'
                  ? 'arcline-tab-active px-4 py-1.5 whitespace-nowrap'
                  : 'arcline-tab px-4 py-1.5 whitespace-nowrap'
              }
            >
              Purchase Challans ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('purchase_orders')}
              className={
                activeTab === 'purchase_orders'
                  ? 'arcline-tab-active px-4 py-1.5 whitespace-nowrap'
                  : 'arcline-tab px-4 py-1.5 whitespace-nowrap'
              }
            >
              Purchase Orders ({purchaseOrders.length})
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          {activeTab === 'purchases' && (
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={filteredPurchases.length === 0}
              className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
          {isStaff && activeTab === 'purchases' && (
            <button
              type="button"
              onClick={openNewPurchaseDrawer}
              className="btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Purchase Entry
            </button>
          )}
          {isStaff && activeTab === 'purchase_orders' && (
            <button
              type="button"
              onClick={() => setOpenNewPoSignal((n) => n + 1)}
              className="btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              New Purchase Order (PO)
            </button>
          )}
          {isStaff && activeTab === 'vendors' && (
            <button
              type="button"
              onClick={openNewVendorModal}
              className="btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Vendor
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: PURCHASE CHALLANS REGISTER */}
      {activeTab === 'purchases' && (
        <div className="arcline-surface overflow-hidden">
          {/* Filter Bar */}
          <div className="p-4 border-b border-[#D8E0EE] flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={purchaseSearch}
                onChange={(e) => setPurchaseSearch(e.target.value)}
                placeholder="Search Entry #, Chalan #, Invoice #, Vendor, Quality, Receiver..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Godown G1 / G2 Filter */}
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
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | PurchaseStatus)}
                className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#2D3B63] focus:outline-none focus:border-[#C8102E]"
              >
                <option value="ALL">All Status</option>
                <option value="Draft">Draft (Pending Finalisation)</option>
                <option value="Finalised">Finalised</option>
              </select>
            </div>
          </div>

          {/* Table */}
          {filteredPurchases.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Warehouse className="w-8 h-8 text-[#8A96B3] mx-auto" />
              <div className="text-sm font-medium text-[#14204A]">
                {purchases.length === 0
                  ? isStaff
                    ? 'No purchase challans recorded yet'
                    : 'No purchase challans available for your vendor account yet'
                  : 'No purchase challans match the current filters'}
              </div>
              <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
                {isStaff
                  ? 'Record finished textile goods purchased from local market vendors into Godown G1 or G2, attach external invoice PDFs, and finalise with Goods Received By.'
                  : 'When Thakur Handloom logs inward purchase challans against your vendor profile, they will appear here automatically.'}
              </p>
              {isStaff && purchases.length === 0 && (
                <button
                  type="button"
                  onClick={openNewPurchaseDrawer}
                  className="btn-primary px-4 py-2 text-xs mx-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create First Purchase Entry
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#D8E0EE] bg-[#F9FAFB] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                    <th className="py-2.5 px-4">Entry # &amp; Date</th>
                    <th className="py-2.5 px-3">Godown</th>
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3">Chalan / Invoice #</th>
                    <th className="py-2.5 px-3">Qualities &amp; Qty</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Status &amp; Received By</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E0EE] text-xs">
                  {filteredPurchases.map((entry) => {
                    const firstItem = entry.items[0];
                    const extraItems = Math.max(0, entry.items.length - 1);
                    const attCount = entry.attachments?.length || 0;
                    const canEdit =
                      isStaff && (entry.status !== 'Finalised' || isAdminOrAbove);

                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-[#F9FAFB] transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setDetailPurchaseId(entry.id)}
                            className="font-mono font-semibold text-[#C8102E] hover:underline cursor-pointer block"
                          >
                            {entry.entryNumber}
                          </button>
                          <div className="font-mono text-[11px] text-[#5C6B8A] mt-0.5">
                            {entry.purchaseDate}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block font-mono font-semibold text-[11px] px-2 py-0.5 rounded border ${
                              entry.godown === 'G2'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-blue-50 border-blue-200 text-[#C8102E]'
                            }`}
                          >
                            {entry.godown}
                          </span>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-bold font-sans text-[#14204A] max-w-[180px] truncate">
                            {entry.vendorName}
                          </div>
                          {entry.vendorCode && (
                            <div className="font-mono text-[11px] text-[#5C6B8A]">
                              {entry.vendorCode}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-mono font-medium text-[#14204A]">
                            CH: {entry.chalanNumber}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-[#5C6B8A] mt-0.5">
                            <span className="font-mono">
                              {entry.invoiceNumber ? `INV: ${entry.invoiceNumber}` : 'No Invoice #'}
                            </span>
                            {attCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setDetailPurchaseId(entry.id)}
                                className="inline-flex items-center gap-0.5 text-[#C8102E] hover:underline font-mono cursor-pointer"
                                title="View uploaded invoices/PDFs"
                              >
                                <Paperclip className="w-3 h-3" />
                                {attCount}
                              </button>
                            )}
                          </div>
                          {entry.purchaseOrderNumber && (
                            <div className="inline-flex items-center gap-1 font-mono text-[10px] text-[#C8102E] mt-0.5">
                              <Link2 className="w-2.5 h-2.5" />
                              {entry.purchaseOrderNumber}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <div className="text-[#14204A] font-medium max-w-[230px] truncate">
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
                          <div className="font-mono tabular-nums text-[11px] text-[#5C6B8A] mt-0.5">
                            {entry.totalQuantity.toLocaleString('en-IN')}{' '}
                            {firstItem?.unit || 'Qty'}
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right whitespace-nowrap font-mono tabular-nums font-semibold text-[#14204A]">
                          {formatMoney(entry.totalAmount, currency)}
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${getPurchaseStatusDotClass(
                                entry.status
                              )}`}
                            />
                            <span
                              className={`font-medium ${getPurchaseStatusTextClass(
                                entry.status
                              )}`}
                            >
                              {entry.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5 max-w-[170px] truncate">
                            {entry.goodsReceivedBy
                              ? `Rcvd: ${entry.goodsReceivedBy}`
                              : 'Awaiting receiver'}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isStaff && entry.status === 'Draft' && (
                              <button
                                type="button"
                                onClick={() => openFinaliseModal(entry)}
                                className="px-2 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors cursor-pointer"
                                title="Finalise Chalan (Goods Received By)"
                              >
                                Finalise
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDetailPurchaseId(entry.id)}
                              className="p-1.5 text-[#44537A] hover:text-[#C8102E] hover:bg-[#F2F4F7] rounded cursor-pointer"
                              title="View Chalan & External Invoices"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <VoucherActionButton
                              variant="icon"
                              title="Print, Share, or Download Purchase Chalan"
                              onAction={(action) => onPrintPurchase(entry, action)}
                            />
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditPurchaseDrawer(entry)}
                                className="p-1.5 text-[#44537A] hover:text-[#C8102E] hover:bg-[#F2F4F7] rounded cursor-pointer"
                                title="Edit Purchase Entry"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdminOrAbove && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({ kind: 'purchase', item: entry })
                                }
                                className="p-1.5 text-[#5C6B8A] hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                title="Delete Purchase Entry"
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
      )}

      {/* TAB 2: PURCHASE ORDERS (PO) REGISTER */}
      {activeTab === 'purchase_orders' && (
        <PurchaseOrdersSection
          role={role}
          currency={currency}
          vendors={vendors}
          purchaseOrders={purchaseOrders}
          purchases={purchases}
          salesOrders={salesOrders}
          poCounter={poCounter}
          catalogItems={catalogItems}
          openNewSignal={openNewPoSignal}
          onCreatePurchaseOrder={onCreatePurchaseOrder}
          onUpdatePurchaseOrder={onUpdatePurchaseOrder}
          onUpdatePurchaseOrderStatus={onUpdatePurchaseOrderStatus}
          onDeletePurchaseOrder={onDeletePurchaseOrder}
          onPrintPurchaseOrder={onPrintPurchaseOrder}
          onReceiveGoodsFromPO={handleReceiveGoodsFromPO}
          onOpenPurchaseDetail={(purchaseId) => setDetailPurchaseId(purchaseId)}
          onOpenSalesOrder={onOpenSalesOrder}
          onRemindInMyDay={onRemindInMyDay}
          onCreateVendorInline={onCreateVendor}
          onNotify={onNotify}
        />
      )}

      {/* TAB 3: VENDORS & PORTAL DIRECTORY (STAFF ONLY) */}
      {isStaff && activeTab === 'vendors' && (
        <div className="arcline-surface overflow-hidden">
          <div className="p-4 border-b border-[#D8E0EE] flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={vendorSearch}
                onChange={(e) => setVendorSearch(e.target.value)}
                placeholder="Search Vendor Name, Code, Market, GSTIN, Contact, Portal Gmail..."
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
              />
            </div>
            <select
              value={vendorStatusFilter}
              onChange={(e) =>
                setVendorStatusFilter(e.target.value as 'ALL' | MasterRecordStatus)
              }
              className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#2D3B63] focus:outline-none focus:border-[#C8102E]"
            >
              <option value="ALL">All Status</option>
              {MASTER_RECORD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {filteredVendors.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Building2 className="w-8 h-8 text-[#8A96B3] mx-auto" />
              <div className="text-sm font-medium text-[#14204A]">
                {vendors.length === 0
                  ? 'No local market vendors registered yet'
                  : 'No vendors match your search'}
              </div>
              <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
                Add your local textile market vendors and optionally enable their @gmail.com
                Vendor Portal so they can track godown G1/G2 inward challans and upload GST
                invoices.
              </p>
              {vendors.length === 0 && (
                <button
                  type="button"
                  onClick={openNewVendorModal}
                  className="btn-primary px-4 py-2 text-xs mx-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Vendor
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#D8E0EE] bg-[#F9FAFB] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                    <th className="py-2.5 px-4">Vendor &amp; Market</th>
                    <th className="py-2.5 px-3">GSTIN &amp; Contact</th>
                    <th className="py-2.5 px-3">Purchases (G1 / G2)</th>
                    <th className="py-2.5 px-3">Vendor Portal (Gmail)</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E0EE] text-xs">
                  {filteredVendors.map((v) => {
                    const st = vendorStatsMap.get(v.id) || {
                      count: 0,
                      amount: 0,
                      g1: 0,
                      g2: 0,
                    };
                    return (
                      <tr key={v.id} className="hover:bg-[#F9FAFB] transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="font-mono text-[11px] font-semibold text-[#C8102E]">
                              {v.code}
                            </span>
                            <span className="font-bold font-sans text-[#14204A]">{v.name}</span>
                            {v.username && (
                              <span className="font-mono text-[11px] font-medium text-[#A51931]">
                                @{v.username}
                              </span>
                            )}
                          </div>
                          {v.marketOrCity && (
                            <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                              {v.marketOrCity}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-mono text-[11px] text-[#14204A]">
                            {v.gstin || '—'}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                            {v.contactName || '—'}
                            {v.phone
                              ? ` · ${formatContactPhoneForRole(v.phone, role)}`
                              : ''}
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums">
                          <div className="font-semibold text-[#14204A]">
                            {formatMoney(st.amount, currency)}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A]">
                            {st.count} entries (G1: {st.g1} · G2: {st.g2})
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          {v.portalGmail ? (
                            <>
                              <div className="font-mono text-[11px] text-[#14204A]">
                                {v.portalGmail}
                              </div>
                              <div
                                className={`text-[11px] font-medium mt-0.5 flex items-center gap-1 ${
                                  v.portalEnabled ? 'text-emerald-700' : 'text-[#5C6B8A]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    v.portalEnabled ? 'bg-emerald-500' : 'bg-slate-400'
                                  }`}
                                />
                                {v.portalEnabled ? 'Vendor Portal Active' : 'Portal Disabled'}
                              </div>
                            </>
                          ) : (
                            <span className="text-[11px] text-[#8A96B3]">Not linked</span>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {isAdminOrAbove ? (
                            <select
                              value={v.status || 'Active'}
                              onChange={(e) =>
                                onUpdateVendorStatus(
                                  v.id,
                                  e.target.value as MasterRecordStatus
                                )
                              }
                              className={`text-xs font-medium bg-transparent border border-[#D8E0EE] rounded px-2 py-1 cursor-pointer ${getMasterStatusTextClass(
                                v.status || 'Active'
                              )}`}
                            >
                              {MASTER_RECORD_STATUSES.map((s) => (
                                <option key={s} value={s} className="text-[#14204A]">
                                  {s}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1.5 font-medium ${getMasterStatusTextClass(
                                v.status || 'Active'
                              )}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${getMasterStatusDotClass(
                                  v.status || 'Active'
                                )}`}
                              />
                              {v.status || 'Active'}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isAdminOrAbove && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditVendorModal(v)}
                                  className="p-1.5 text-[#44537A] hover:text-[#C8102E] hover:bg-[#F2F4F7] rounded cursor-pointer"
                                  title="Edit Vendor & Portal Access"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDelete({ kind: 'vendor', item: v })
                                  }
                                  className="p-1.5 text-[#5C6B8A] hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                  title="Delete Vendor"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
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
      )}

      {/* ================================================================= */}
      {/* NEW / EDIT PURCHASE ENTRY SLIDE-OVER DRAWER (STAFF)                */}
      {/* ================================================================= */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-4xl bg-white h-full shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-semibold text-[#14204A]">
                  {editingPurchase
                    ? `Edit Purchase Entry · ${editingPurchase.entryNumber}`
                    : 'New Purchase Inward Entry'}
                </h2>
                <p className="text-xs text-[#5C6B8A] mt-0.5 font-mono">
                  {editingPurchase
                    ? `Unique Entry #: ${editingPurchase.entryNumber}`
                    : `Auto Unique Entry #: ${nextEntryNumberPreview}`}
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

            {/* Drawer Form */}
            <form
              onSubmit={handleSavePurchase}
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

              {/* Godown & Date Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1.5">
                    Receiving Godown <span className="text-rose-600">*</span>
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
                    Purchase Date <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1.5">
                    Chalan No. <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={chalanNumber}
                    onChange={(e) => setChalanNumber(e.target.value)}
                    placeholder="e.g. CH-2041"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              {/* Vendor & Invoice No Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#2D3B63]">
                      Local Market Vendor <span className="text-rose-600">*</span>
                    </label>
                    {!editingPurchase && (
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
                    onChange={(e) => {
                      const nextVendor = e.target.value;
                      setSelectedVendorId(nextVendor);
                      if (linkedPoId) {
                        const matched = purchaseOrders.find((p) => p.id === linkedPoId);
                        if (matched && matched.vendorId !== nextVendor) {
                          setLinkedPoId('');
                          setLinkedPoNumber('');
                        }
                      }
                    }}
                    disabled={Boolean(editingPurchase)}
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
                    Supplier Invoice No.
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="Optional / external bill #"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              {/* Optional Linked Purchase Order (PO) Selector */}
              {selectedVendorId && (() => {
                const vendorPOs = purchaseOrders.filter(
                  (po) =>
                    po.vendorId === selectedVendorId &&
                    (po.status !== 'Cancelled' || po.id === linkedPoId)
                );
                if (vendorPOs.length === 0 && !linkedPoId) return null;
                const activeLinkedPO =
                  vendorPOs.find((po) => po.id === linkedPoId) || null;
                return (
                  <div className="p-3 bg-[#F9FAFB] border border-[#D8E0EE] rounded-lg flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#2D3B63] shrink-0">
                      <Link2 className="w-3.5 h-3.5 text-[#C8102E]" />
                      Against PO (Optional)
                    </div>
                    <select
                      value={linkedPoId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setLinkedPoId(nextId);
                        const found = vendorPOs.find((p) => p.id === nextId);
                        setLinkedPoNumber(found ? found.poNumber : '');
                        if (found) {
                          setGodown(found.godown || 'G1');
                        }
                      }}
                      className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                    >
                      <option value="">Direct Purchase (No PO linked)</option>
                      {vendorPOs.map((po) => (
                        <option key={po.id} value={po.id}>
                          {po.poNumber} · {po.godown} · {po.status} · Qty:{' '}
                          {po.totalQuantity.toLocaleString('en-IN')}
                          {po.salesOrderNumber ? ` · SO: ${po.salesOrderNumber}` : ''}
                        </option>
                      ))}
                    </select>
                    {activeLinkedPO && !editingPurchase && (
                      <button
                        type="button"
                        onClick={() => {
                          const rec = computePurchaseOrderReceiptSummary(
                            activeLinkedPO,
                            purchases
                          );
                          const rows = activeLinkedPO.items.map((it, i) => {
                            const subKey = getPurchaseLineReceiptKey(it.quality, it.subQuality);
                            const rcvd = it.subQuality?.trim()
                              ? rec.receivedByQualitySub[subKey] || 0
                              : rec.receivedByQuality[
                                  (it.quality || '').trim().toLowerCase()
                                ] || 0;
                            const rem = Math.max(
                              0,
                              Math.round((it.quantity - rcvd) * 100) / 100
                            );
                            const qty = rem > 0 ? rem : it.quantity;
                            return {
                              sr: i + 1,
                              quality: it.quality,
                              subQuality: (it.subQuality || '').trim(),
                              description: it.description || '',
                              quantity: qty,
                              unit: it.unit || 'Mtr',
                              rate: it.rate || 0,
                              amount: Math.round(qty * (it.rate || 0) * 100) / 100,
                            };
                          });
                          if (rows.length > 0) {
                            setLineItems(rows);
                            onNotify(
                              `Loaded ${rows.length} ${
                                rows.length === 1 ? 'item' : 'items'
                              } from ${activeLinkedPO.poNumber}.`
                            );
                          }
                        }}
                        className="btn-secondary px-2.5 py-1.5 text-[11px] text-[#C8102E] whitespace-nowrap shrink-0"
                      >
                        Load PO Items
                      </button>
                    )}
                  </div>
                );
              })()}

              {/* Inline Quick Add Vendor Box */}
              {quickVendorOpen && !editingPurchase && (
                <div className="p-3.5 bg-[#F8FAFC] border border-[#C6D2E6] rounded-lg space-y-3">
                  <div className="text-xs font-semibold text-[#14204A]">
                    Quick Add Local Market Vendor
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                      placeholder="Market / City (e.g. Surat Ring Road)"
                      className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded bg-white"
                    />
                    <input
                      type="text"
                      value={quickVendorPhone}
                      onChange={(e) => setQuickVendorPhone(e.target.value)}
                      placeholder="Phone Number"
                      className="px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded bg-white"
                    />
                    <input
                      type="text"
                      value={quickVendorGstin}
                      onChange={(e) => setQuickVendorGstin(e.target.value)}
                      placeholder="GSTIN (Optional)"
                      className="px-2.5 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded bg-white"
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

              {/* Itemized Finished Textile Goods Table */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#14204A]">
                    Purchased Textile Goods Details <span className="text-rose-600">*</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (priceHistoryOpen) {
                          setPriceHistoryOpen(false);
                        } else {
                          openPriceHistoryForRow(priceHistoryRowIdx);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        priceHistoryOpen
                          ? 'bg-[#1B2A5E] text-white border-[#C8102E]'
                          : 'bg-white text-[#C8102E] border-[#C6D2E6] hover:bg-[#FFFBEB] hover:border-[#C8102E]'
                      }`}
                    >
                      <History className="w-3.5 h-3.5" />
                      {priceHistoryOpen ? 'Hide Last Prices' : 'Check Last Prices (5 Txns)'}
                    </button>
                    <button
                      type="button"
                      onClick={addLineItem}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Quality Row
                    </button>
                  </div>
                </div>

                <datalist id="purchase-quality-suggestions">
                  {qualitySuggestions.map((qLabel) => (
                    <option key={qLabel} value={qLabel} />
                  ))}
                </datalist>

                <div className="border border-[#D8E0EE] rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F9FAFB] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                        <th className="py-2 px-2 w-8">#</th>
                        <th className="py-2 px-2 min-w-[145px]">Quality *</th>
                        <th className="py-2 px-2 min-w-[115px]">Sub-Quality</th>
                        <th className="py-2 px-2 min-w-[125px]">Description</th>
                        <th className="py-2 px-2 w-20 text-right">Qty *</th>
                        <th className="py-2 px-2 w-24">Unit</th>
                        <th className="py-2 px-2 w-28 text-right">Rate</th>
                        <th className="py-2 px-2 w-24 text-right">Amount</th>
                        <th className="py-2 px-2 w-14 text-center">Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D8E0EE]">
                      {lineItems.map((row, idx) => {
                        const inlineHint = getInlineLastPriceSummary(row.quality);
                        const rowSubs = getSubQualitiesForQuality(row.quality);
                        const rateDiff =
                          inlineHint && row.rate > 0
                            ? Math.round((row.rate - inlineHint.latest.rate) * 100) / 100
                            : 0;
                        const isInspectingRow =
                          priceHistoryOpen && priceHistoryRowIdx === idx;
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
                          <tr
                            className={
                              isInspectingRow
                                ? 'bg-[#FFFBEB]/70'
                                : isSubRow
                                ? 'bg-[#FAFBFD]'
                                : undefined
                            }
                          >
                            <td className="py-2 px-2 font-mono text-[#5C6B8A] align-top pt-2.5">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-1.5 align-top">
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
                                    list="purchase-quality-suggestions"
                                    value={row.quality}
                                    onFocus={() => {
                                      if (priceHistoryOpen) setPriceHistoryRowIdx(idx);
                                    }}
                                    onChange={(e) =>
                                      updateLineItem(idx, 'quality', e.target.value)
                                    }
                                    placeholder="e.g. 60s Cotton Cambric"
                                    className="w-full px-2 py-1 text-xs border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                                  />
                                  {inlineHint && (
                                    <button
                                      type="button"
                                      onClick={() => openPriceHistoryForRow(idx)}
                                      className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono text-[#C8102E] hover:underline cursor-pointer"
                                      title="Click to inspect last 5 transactions for this quality"
                                    >
                                      <History className="w-2.5 h-2.5 shrink-0" />
                                      <span>
                                        Last: {formatMoney(inlineHint.latest.rate, currency)} (
                                        {inlineHint.count}{' '}
                                        {inlineHint.fromSelectedVendor ? 'vendor' : 'mkt'})
                                      </span>
                                    </button>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="py-2 px-1.5 align-top">
                              <SubQualityCombobox
                                compact
                                value={row.subQuality || DEFAULT_SUB_QUALITY}
                                options={rowSubs}
                                autoOpenNonce={
                                  subQualityAutoOpen.rowIdx === idx
                                    ? subQualityAutoOpen.nonce
                                    : 0
                                }
                                ariaLabel={`Sub-quality for purchase row ${idx + 1}`}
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
                            <td className="py-2 px-1.5 align-top">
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
                            <td className="py-2 px-1.5 align-top">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={row.quantity || ''}
                                onChange={(e) =>
                                  updateLineItem(idx, 'quantity', Number(e.target.value))
                                }
                                placeholder="0"
                                className="w-full px-2 py-1 text-xs text-right font-mono border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                              />
                            </td>
                            <td className="py-2 px-1.5 align-top">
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
                            <td className="py-2 px-1.5 align-top">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={row.rate || ''}
                                onFocus={() => {
                                  if (priceHistoryOpen) setPriceHistoryRowIdx(idx);
                                }}
                                onChange={(e) =>
                                  updateLineItem(idx, 'rate', Number(e.target.value))
                                }
                                placeholder="0"
                                className="w-full px-2 py-1 text-xs text-right font-mono border border-[#C6D2E6] rounded bg-white focus:outline-none focus:border-[#C8102E]"
                              />
                              {inlineHint && row.rate > 0 && rateDiff !== 0 && (
                                <div
                                  className={`mt-1 text-right font-mono text-[10px] ${
                                    rateDiff > 0 ? 'text-rose-600' : 'text-emerald-700'
                                  }`}
                                >
                                  {rateDiff > 0 ? '+' : ''}
                                  {formatMoney(rateDiff, currency)} vs last
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-medium text-[#14204A] align-top pt-2.5">
                              {formatMoney(row.amount, currency)}
                            </td>
                            <td className="py-2 px-1 align-top pt-1.5">
                              <div className="flex items-center justify-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => openPriceHistoryForRow(idx)}
                                  className={`p-1 rounded cursor-pointer ${
                                    isInspectingRow
                                      ? 'text-[#C8102E] bg-blue-50'
                                      : 'text-[#5C6B8A] hover:text-[#C8102E] hover:bg-[#F2F4F7]'
                                  }`}
                                  title="Watch last 5 purchase prices for this row"
                                >
                                  <History className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeLineItem(idx)}
                                  className="p-1 text-[#8A96B3] hover:text-rose-600 cursor-pointer"
                                  title="Remove row"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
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
                              <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[11px] font-semibold text-[#14204A]">
                                {formatMoney(groupTotalAmt, currency)}
                              </td>
                              <td />
                            </tr>
                          )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Live Totals Bar */}
                <div className="flex items-center justify-between px-3 py-2 bg-[#F9FAFB] border border-[#D8E0EE] rounded-md text-xs font-mono">
                  <span className="text-[#44537A]">
                    Total Quantity:{' '}
                    <strong className="text-[#14204A]">
                      {liveMetrics.totalQuantity.toLocaleString('en-IN')}
                    </strong>
                  </span>
                  <span className="text-[#44537A]">
                    Total Amount:{' '}
                    <strong className="text-sm text-[#14204A]">
                      {formatMoney(liveMetrics.totalAmount, currency)}
                    </strong>
                  </span>
                </div>

                {/* LAST PRICE WATCH PANEL (AT LEAST LAST 5 TRANSACTIONS) */}
                {priceHistoryOpen && (
                  <div className="border border-[#C8102E]/30 bg-[#F8FAFF] rounded-lg overflow-hidden">
                    {/* Panel Header */}
                    <div className="px-3.5 py-2.5 bg-white border-b border-[#D8E0EE] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <History className="w-4 h-4 text-[#C8102E] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#14204A] truncate">
                            Last Price Watch · Row #{priceHistoryRowIdx + 1}
                            {effectiveHistoryQuery
                              ? ` (${effectiveHistoryQuery})`
                              : ' (Recent Goods IN)'}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A]">
                            Showing{' '}
                            {visibleHistoryList.length === activeHistoryList.length
                              ? `${activeHistoryList.length}`
                              : `last ${visibleHistoryList.length} of ${activeHistoryList.length}`}{' '}
                            {activeHistoryList.length === 1 ? 'transaction' : 'transactions'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="arcline-segmented inline-flex">
                          <button
                            type="button"
                            disabled={!selectedVendorId}
                            onClick={() => {
                              setPriceHistoryScope('vendor');
                              setPriceHistoryShowAll(false);
                            }}
                            className={
                              priceHistoryScope === 'vendor' && selectedVendorId
                                ? 'arcline-tab-active px-2.5 py-1 text-[11px] whitespace-nowrap'
                                : 'arcline-tab px-2.5 py-1 text-[11px] whitespace-nowrap disabled:opacity-45'
                            }
                          >
                            This Vendor ({activeHistoryVendorMatches.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPriceHistoryScope('all');
                              setPriceHistoryShowAll(false);
                            }}
                            className={
                              priceHistoryScope === 'all' || !selectedVendorId
                                ? 'arcline-tab-active px-2.5 py-1 text-[11px] whitespace-nowrap'
                                : 'arcline-tab px-2.5 py-1 text-[11px] whitespace-nowrap'
                            }
                          >
                            All Vendors ({activeHistoryAllMatches.length})
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setPriceHistoryOpen(false)}
                          className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
                          title="Close price watch"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Row Selector & Quality Filter Strip */}
                    <div className="px-3.5 py-2 border-b border-[#D8E0EE] bg-[#F9FAFB] flex flex-col sm:flex-row sm:items-center gap-2">
                      {lineItems.length > 1 && (
                        <select
                          value={priceHistoryRowIdx}
                          onChange={(e) => {
                            setPriceHistoryRowIdx(Number(e.target.value));
                            setPriceHistoryCustomFilter('');
                            setPriceHistoryShowAll(false);
                          }}
                          className="px-2 py-1 text-[11px] border border-[#C6D2E6] rounded bg-white text-[#2D3B63]"
                        >
                          {lineItems.map((r, i) => (
                            <option key={i} value={i}>
                              Row #{i + 1}: {r.quality.trim() || '(No quality yet)'}
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="relative flex-1">
                        <Search className="w-3 h-3 text-[#8A96B3] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={priceHistoryCustomFilter}
                          onChange={(e) => {
                            setPriceHistoryCustomFilter(e.target.value);
                            setPriceHistoryShowAll(false);
                          }}
                          placeholder="Filter any other quality name to compare past rates..."
                          className="w-full pl-7 pr-2.5 py-1 text-[11px] border border-[#C6D2E6] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                        />
                      </div>
                    </div>

                    {/* Rate Benchmark Summary Strip */}
                    {activeHistoryStats && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E4E7EC] bg-white border-b border-[#D8E0EE] text-[11px]">
                        <div className="px-3 py-2">
                          <div className="text-[#5C6B8A]">Last Price</div>
                          <div className="font-mono font-semibold text-[#14204A] tabular-nums">
                            {formatMoney(activeHistoryStats.lastRate, currency)}
                          </div>
                          <div className="font-mono text-[10px] text-[#5C6B8A]">
                            {activeHistoryStats.lastDate}
                          </div>
                        </div>
                        <div className="px-3 py-2">
                          <div className="text-[#5C6B8A]">
                            Lowest (Last {activeHistoryStats.sampleSize})
                          </div>
                          <div className="font-mono font-semibold text-emerald-700 tabular-nums">
                            {formatMoney(activeHistoryStats.minRate, currency)}
                          </div>
                        </div>
                        <div className="px-3 py-2">
                          <div className="text-[#5C6B8A]">
                            Highest (Last {activeHistoryStats.sampleSize})
                          </div>
                          <div className="font-mono font-semibold text-amber-700 tabular-nums">
                            {formatMoney(activeHistoryStats.maxRate, currency)}
                          </div>
                        </div>
                        <div className="px-3 py-2">
                          <div className="text-[#5C6B8A]">
                            Avg (Last {activeHistoryStats.sampleSize})
                          </div>
                          <div className="font-mono font-semibold text-[#14204A] tabular-nums">
                            {formatMoney(activeHistoryStats.avgRate, currency)}
                          </div>
                          {activePriceHistoryRow?.rate > 0 && (
                            <div
                              className={`font-mono text-[10px] ${
                                activePriceHistoryRow.rate > activeHistoryStats.lastRate
                                  ? 'text-rose-600'
                                  : activePriceHistoryRow.rate < activeHistoryStats.lastRate
                                  ? 'text-emerald-700'
                                  : 'text-[#5C6B8A]'
                              }`}
                            >
                              {activePriceHistoryRow.rate === activeHistoryStats.lastRate
                                ? 'Matches last rate'
                                : `${
                                    activePriceHistoryRow.rate > activeHistoryStats.lastRate
                                      ? '+'
                                      : ''
                                  }${formatMoney(
                                    activePriceHistoryRow.rate - activeHistoryStats.lastRate,
                                    currency
                                  )} vs last`}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Last 5+ Transactions Table */}
                    {visibleHistoryList.length === 0 ? (
                      <div className="p-4 text-center space-y-2 text-xs text-[#5C6B8A]">
                        <div>
                          No prior purchase transactions found
                          {effectiveHistoryQuery ? ` for "${effectiveHistoryQuery}"` : ''}
                          {priceHistoryScope === 'vendor' && selectedVendorForForm
                            ? ` from ${selectedVendorForForm.name}`
                            : ''}
                          .
                        </div>
                        {priceHistoryScope === 'vendor' &&
                          activeHistoryAllMatches.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setPriceHistoryScope('all')}
                              className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                            >
                              View {activeHistoryAllMatches.length} matching{' '}
                              {activeHistoryAllMatches.length === 1
                                ? 'transaction'
                                : 'transactions'}{' '}
                              across All Vendors
                            </button>
                          )}
                      </div>
                    ) : (
                      <>
                        <div className="overflow-x-auto bg-white">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead>
                              <tr className="bg-[#F9FAFB] border-b border-[#D8E0EE] text-[10px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                                <th className="py-1.5 px-3">Date &amp; Entry #</th>
                                <th className="py-1.5 px-2">Vendor</th>
                                <th className="py-1.5 px-2">Godown</th>
                                <th className="py-1.5 px-2">Quality</th>
                                <th className="py-1.5 px-2 text-right">Qty</th>
                                <th className="py-1.5 px-2 text-right">Rate</th>
                                <th className="py-1.5 px-3 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D8E0EE]">
                              {visibleHistoryList.map((tx, txIdx) => (
                                <tr
                                  key={`${tx.purchaseId}-${txIdx}`}
                                  className="hover:bg-[#F9FAFB]"
                                >
                                  <td className="py-2 px-3 whitespace-nowrap font-mono">
                                    <div className="font-medium text-[#14204A]">
                                      {tx.purchaseDate}
                                    </div>
                                    <div className="text-[10px] text-[#5C6B8A]">
                                      {tx.entryNumber} · CH: {tx.chalanNumber}
                                    </div>
                                  </td>
                                  <td className="py-2 px-2">
                                    <div className="font-bold font-sans text-[#14204A] max-w-[130px] truncate">
                                      {tx.vendorName}
                                    </div>
                                    {tx.vendorCode && (
                                      <div className="font-mono text-[10px] text-[#5C6B8A]">
                                        {tx.vendorCode}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 whitespace-nowrap font-mono font-semibold text-[#2D3B63]">
                                    {tx.godown}
                                  </td>
                                  <td className="py-2 px-2">
                                    <div className="text-[#14204A] max-w-[140px] truncate">
                                      {tx.quality}
                                    </div>
                                    {tx.description && (
                                      <div className="text-[10px] text-[#5C6B8A] max-w-[140px] truncate">
                                        {tx.description}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap text-[#2D3B63]">
                                    {tx.quantity.toLocaleString('en-IN')} {tx.unit}
                                  </td>
                                  <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap text-[#14204A]">
                                    {formatMoney(tx.rate, currency)}
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => applyHistoricalRateToRow(tx)}
                                      className="px-2 py-1 text-[10px] font-medium text-[#C8102E] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded cursor-pointer"
                                    >
                                      Use Rate
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {activeHistoryList.length > 5 && (
                          <div className="px-3.5 py-2 bg-[#F9FAFB] border-t border-[#D8E0EE] flex items-center justify-between text-[11px]">
                            <span className="text-[#5C6B8A]">
                              Showing {visibleHistoryList.length} of {activeHistoryList.length}{' '}
                              historical entries
                            </span>
                            <button
                              type="button"
                              onClick={() => setPriceHistoryShowAll((s) => !s)}
                              className="font-medium text-[#C8102E] hover:underline cursor-pointer"
                            >
                              {priceHistoryShowAll
                                ? 'Show Last 5 Only'
                                : `Show All ${activeHistoryList.length} Transactions`}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* External Invoice / PDF Upload Section */}
              <div className="p-4 bg-[#F9FAFB] border border-[#D8E0EE] rounded-lg space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      External Invoices / PDFs / Chalan Scans
                    </div>
                    <p className="text-[11px] text-[#5C6B8A]">
                      Upload supplier GST invoices or physical chalan copies (PDF, JPG, PNG,
                      WEBP · max 6 MB).
                    </p>
                  </div>
                  <input
                    ref={formFileInputRef}
                    type="file"
                    multiple
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const files = e.target.files;
                      handleFileUpload(
                        files,
                        selectedVendorForForm?.portalGmail || '',
                        (uploaded) =>
                          setFormAttachments((prev) => [...prev, ...uploaded].slice(0, 20)),
                        setUploadingFormFile
                      );
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingFormFile}
                    onClick={() => formFileInputRef.current?.click()}
                    className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingFormFile ? 'Uploading...' : 'Upload PDF / Image'}
                  </button>
                </div>

                {formAttachments.length > 0 && (
                  <div className="space-y-1.5">
                    {formAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-[#D8E0EE] rounded-md text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {att.kind === 'pdf' ? (
                            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-[#C8102E] shrink-0" />
                          )}
                          <span className="truncate font-medium text-[#14204A]">
                            {att.name}
                          </span>
                          <span className="font-mono text-[11px] text-[#5C6B8A] shrink-0">
                            {formatFileSize(att.size)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePreviewAttachment(att)}
                            className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormAttachments((prev) =>
                                prev.filter((a) => a.id !== att.id)
                              );
                              deleteCrmAttachmentFile(att.id).catch(() => {});
                            }}
                            className="p-1 text-[#8A96B3] hover:text-rose-600 cursor-pointer"
                            title="Remove attachment"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Chalan Finalisation & Mandatory Goods Received By */}
              <div className="p-4 border border-[#C6D2E6] rounded-lg space-y-3 bg-white">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="text-xs font-semibold text-[#14204A] flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-[#C8102E]" />
                    Chalan Status &amp; Goods Receipt Confirmation
                  </div>
                  <div className="arcline-segmented inline-flex">
                    <button
                      type="button"
                      onClick={() => setPurchaseStatus('Draft')}
                      className={
                        purchaseStatus === 'Draft'
                          ? 'arcline-tab-active px-3 py-1 text-xs'
                          : 'arcline-tab px-3 py-1 text-xs'
                      }
                    >
                      Save as Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => setPurchaseStatus('Finalised')}
                      className={
                        purchaseStatus === 'Finalised'
                          ? 'arcline-tab-active px-3 py-1 text-xs'
                          : 'arcline-tab px-3 py-1 text-xs'
                      }
                    >
                      Finalise Chalan
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Goods Received By{' '}
                    {purchaseStatus === 'Finalised' ? (
                      <span className="text-rose-600">* (Mandatory to Finalise)</span>
                    ) : (
                      <span className="text-[#5C6B8A] font-normal">
                        (Required when finalising chalan)
                      </span>
                    )}
                  </label>
                  <datalist id="goods-receiver-suggestions">
                    {receiverSuggestions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  <input
                    type="text"
                    list="goods-receiver-suggestions"
                    required={purchaseStatus === 'Finalised'}
                    value={goodsReceivedBy}
                    onChange={(e) => setGoodsReceivedBy(e.target.value)}
                    placeholder="Select or type Godown Supervisor / Staff who received goods..."
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Remarks / Checking Notes
                  </label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Bale count, shortage/excess note, quality check remarks..."
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[#D8E0EE]">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPurchase || uploadingFormFile}
                  className="btn-primary px-5 py-2 text-xs"
                >
                  {savingPurchase
                    ? 'Saving...'
                    : editingPurchase
                    ? 'Update Purchase Entry'
                    : purchaseStatus === 'Finalised'
                    ? 'Save & Finalise Chalan'
                    : 'Save Purchase Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* QUICK FINALISE CHALAN MODAL (MANDATORY GOODS RECEIVED BY)          */}
      {/* ================================================================= */}
      {finalisingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg bg-white rounded-xl border border-[#D8E0EE] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#14204A] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Finalise Purchase Chalan · {finalisingEntry.entryNumber}
                </h3>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  {finalisingEntry.vendorName} · {GODOWN_LABELS[finalisingEntry.godown]} · CH:{' '}
                  <span className="font-mono">{finalisingEntry.chalanNumber}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFinalisingEntry(null)}
                className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmFinalise} className="p-5 space-y-4">
              {finaliseError && (
                <div
                  role="alert"
                  className="p-2.5 bg-rose-50 border border-rose-200 rounded text-xs text-rose-700"
                >
                  {finaliseError}
                </div>
              )}

              <div className="p-3 bg-[#F9FAFB] border border-[#D8E0EE] rounded-md flex items-center justify-between text-xs font-mono">
                <span>
                  Qty: <strong>{finalisingEntry.totalQuantity.toLocaleString('en-IN')}</strong>
                </span>
                <span>
                  Total:{' '}
                  <strong>{formatMoney(finalisingEntry.totalAmount, currency)}</strong>
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Goods Received By <span className="text-rose-600">*</span>
                </label>
                <datalist id="finalise-receiver-suggestions">
                  {receiverSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <input
                  type="text"
                  required
                  autoFocus
                  list="finalise-receiver-suggestions"
                  value={finaliseReceivedBy}
                  onChange={(e) => setFinaliseReceivedBy(e.target.value)}
                  placeholder="Enter name of person who verified & received goods..."
                  className="w-full px-3 py-2 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Supplier Invoice No. (Optional)
                </label>
                <input
                  type="text"
                  value={finaliseInvoiceNo}
                  onChange={(e) => setFinaliseInvoiceNo(e.target.value)}
                  placeholder="e.g. INV/2026/0881"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              {/* Optional Invoice PDF Upload during finalisation */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#2D3B63]">
                    Attach External Invoice PDF / Scan ({finaliseAttachments.length})
                  </span>
                  <input
                    ref={finaliseFileInputRef}
                    type="file"
                    multiple
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const files = e.target.files;
                      handleFileUpload(
                        files,
                        finalisingEntry.vendorPortalGmail || '',
                        (uploaded) =>
                          setFinaliseAttachments((prev) =>
                            [...prev, ...uploaded].slice(0, 20)
                          ),
                        setUploadingFinaliseFile
                      );
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingFinaliseFile}
                    onClick={() => finaliseFileInputRef.current?.click()}
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                  >
                    <Upload className="w-3 h-3" />
                    {uploadingFinaliseFile ? 'Uploading...' : 'Upload PDF / Photo'}
                  </button>
                </div>
                {finaliseAttachments.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {finaliseAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between px-2.5 py-1.5 bg-[#F9FAFB] border border-[#D8E0EE] rounded text-[11px]"
                      >
                        <span className="truncate text-[#14204A]">{att.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setFinaliseAttachments((prev) =>
                              prev.filter((a) => a.id !== att.id)
                            )
                          }
                          className="text-[#8A96B3] hover:text-rose-600 ml-2 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Remarks
                </label>
                <textarea
                  rows={2}
                  value={finaliseRemarks}
                  onChange={(e) => setFinaliseRemarks(e.target.value)}
                  placeholder="Optional godown verification remarks"
                  className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#D8E0EE]">
                <button
                  type="button"
                  onClick={() => setFinalisingEntry(null)}
                  className="btn-secondary px-3.5 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFinalise || uploadingFinaliseFile}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  {savingFinalise ? 'Finalising...' : 'Confirm & Finalise Chalan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* PURCHASE DETAIL & EXTERNAL INVOICES DRAWER (STAFF + VENDOR PORTAL) */}
      {/* ================================================================= */}
      {detailPurchase && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold font-mono text-[#14204A]">
                    {detailPurchase.entryNumber}
                  </h2>
                  <span
                    className={`font-mono font-semibold text-[11px] px-2 py-0.5 rounded border ${
                      detailPurchase.godown === 'G2'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-blue-50 border-blue-200 text-[#C8102E]'
                    }`}
                  >
                    {GODOWN_LABELS[detailPurchase.godown]}
                  </span>
                  <span
                    className={`text-xs font-semibold flex items-center gap-1 ${getPurchaseStatusTextClass(
                      detailPurchase.status
                    )}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${getPurchaseStatusDotClass(
                        detailPurchase.status
                      )}`}
                    />
                    {detailPurchase.status}
                  </span>
                </div>
                <div className="text-xs text-[#5C6B8A] mt-0.5">
                  <span className="font-bold font-sans text-[#14204A]">
                    {detailPurchase.vendorName}
                  </span>
                  {detailPurchase.vendorCode ? ` (${detailPurchase.vendorCode})` : ''} ·{' '}
                  {detailPurchase.purchaseDate}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailPurchaseId(null)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 bg-[#F9FAFB] border border-[#D8E0EE] rounded-lg text-xs">
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Chalan No.</div>
                  <div className="font-mono font-semibold text-[#14204A] mt-0.5">
                    {detailPurchase.chalanNumber}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Supplier Invoice No.</div>
                  <div className="font-mono font-semibold text-[#14204A] mt-0.5">
                    {detailPurchase.invoiceNumber || 'Not entered'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Receiving Godown</div>
                  <div className="font-mono font-semibold text-[#14204A] mt-0.5">
                    {GODOWN_LABELS[detailPurchase.godown]}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Goods Received By</div>
                  <div className="font-semibold text-[#14204A] mt-0.5">
                    {detailPurchase.goodsReceivedBy || 'Pending finalisation'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Finalised At</div>
                  <div className="font-mono text-[#14204A] mt-0.5">
                    {detailPurchase.finalisedAt || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Finalised By</div>
                  <div className="text-[#14204A] mt-0.5">
                    {detailPurchase.finalisedBy || '—'}
                  </div>
                </div>
                {detailPurchase.purchaseOrderNumber && (
                  <div className="col-span-2 sm:col-span-3 pt-2 border-t border-[#D8E0EE] flex items-center gap-2">
                    <span className="text-[11px] text-[#5C6B8A]">Linked Purchase Order:</span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#C8102E]">
                      <Link2 className="w-3 h-3" />
                      {detailPurchase.purchaseOrderNumber}
                    </span>
                  </div>
                )}
              </div>

              {/* Itemized Breakdown */}
              <div className="border border-[#D8E0EE] rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F9FAFB] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                      <th className="py-2 px-3 w-8">#</th>
                      <th className="py-2 px-3">Quality &amp; Description</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8E0EE]">
                    {detailPurchase.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-mono text-[#5C6B8A]">
                          {item.sr || idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#14204A]">
                            {item.quality}
                            {item.subQuality && (
                              <span className="font-mono font-semibold text-[#1B2A5E]">
                                {' '}
                                · {item.subQuality}
                              </span>
                            )}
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
                          {formatMoney(item.rate, currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                          {formatMoney(item.amount, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#F9FAFB] border-t border-[#D8E0EE] font-mono font-semibold text-xs">
                      <td colSpan={2} className="py-2.5 px-3 text-right text-[#44537A]">
                        Totals
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#14204A]">
                        {detailPurchase.totalQuantity.toLocaleString('en-IN')}
                      </td>
                      <td />
                      <td className="py-2.5 px-3 text-right tabular-nums text-[#14204A]">
                        {formatMoney(detailPurchase.totalAmount, currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {detailPurchase.remarks && (
                <div className="p-3 bg-[#F9FAFB] border border-[#D8E0EE] rounded-md text-xs text-[#2D3B63]">
                  <span className="font-semibold text-[#14204A]">Remarks: </span>
                  {detailPurchase.remarks}
                </div>
              )}

              {/* External Invoices & PDFs Section (Accessible to Staff AND Portal Vendor) */}
              <div className="p-4 border border-[#D8E0EE] rounded-lg space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      External Invoices / PDF Documents ({detailPurchase.attachments?.length || 0})
                    </div>
                    <p className="text-[11px] text-[#5C6B8A]">
                      {isStaff
                        ? 'Upload external supplier GST invoices (PDF/Photo) or review vendor-uploaded invoices.'
                        : 'Upload your GST Invoice PDF or signed chalan photo directly onto this inward entry.'}
                    </p>
                  </div>
                  <input
                    ref={detailFileInputRef}
                    type="file"
                    multiple
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const files = e.target.files;
                      handleFileUpload(
                        files,
                        detailPurchase.vendorPortalGmail || '',
                        async (uploaded) => {
                          const nextAtts = [
                            ...(detailPurchase.attachments || []),
                            ...uploaded,
                          ].slice(0, 20);
                          await onUpdatePurchaseAttachments(
                            detailPurchase,
                            nextAtts,
                            detailInvoiceInput
                          );
                        },
                        setUploadingDetailFile
                      );
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingDetailFile}
                    onClick={() => detailFileInputRef.current?.click()}
                    className="btn-primary px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingDetailFile ? 'Uploading...' : 'Upload Invoice PDF'}
                  </button>
                </div>

                {/* Inline Supplier Invoice Number Update */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={detailInvoiceInput}
                    onChange={(e) => setDetailInvoiceInput(e.target.value)}
                    placeholder="Supplier Invoice No. (e.g. GST/2026/104)"
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white"
                  />
                  <button
                    type="button"
                    disabled={
                      savingDetailInvoice ||
                      detailInvoiceInput.trim() === (detailPurchase.invoiceNumber || '')
                    }
                    onClick={async () => {
                      setSavingDetailInvoice(true);
                      try {
                        await onUpdatePurchaseAttachments(
                          detailPurchase,
                          detailPurchase.attachments || [],
                          detailInvoiceInput.trim()
                        );
                      } finally {
                        setSavingDetailInvoice(false);
                      }
                    }}
                    className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
                  >
                    {savingDetailInvoice ? 'Saving...' : 'Save Invoice #'}
                  </button>
                </div>

                {/* Attachments List */}
                {(detailPurchase.attachments || []).length === 0 ? (
                  <div className="py-5 text-center text-xs text-[#8A96B3] border border-dashed border-[#C6D2E6] rounded-md">
                    No invoice PDFs or photos uploaded yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(detailPurchase.attachments || []).map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 bg-[#F9FAFB] border border-[#D8E0EE] rounded-md text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {att.kind === 'pdf' ? (
                            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-[#C8102E] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-[#14204A] truncate">
                              {att.name}
                            </div>
                            <div className="text-[11px] text-[#5C6B8A] font-mono">
                              {formatFileSize(att.size)} · {att.uploadedBy} · {att.uploadedAt}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={loadingPreviewId === att.id}
                            onClick={() => handlePreviewAttachment(att)}
                            className="btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            <Eye className="w-3 h-3" />
                            {loadingPreviewId === att.id ? 'Loading...' : 'View'}
                          </button>
                          {isAdminOrAbove && (
                            <button
                              type="button"
                              onClick={async () => {
                                const remaining = (detailPurchase.attachments || []).filter(
                                  (a) => a.id !== att.id
                                );
                                await onUpdatePurchaseAttachments(
                                  detailPurchase,
                                  remaining,
                                  detailPurchase.invoiceNumber
                                );
                                deleteCrmAttachmentFile(att.id).catch(() => {});
                              }}
                              className="p-1 text-[#8A96B3] hover:text-rose-600 cursor-pointer"
                              title="Remove file"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Detail Drawer Footer */}
            <div className="px-6 py-3.5 border-t border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#F9FAFB]">
              <div className="flex flex-wrap items-center gap-2">
                <VoucherActionButton
                  label="Chalan Voucher"
                  title="Print, Share, or Download Purchase Chalan"
                  variant="secondary"
                  menuAlign="left"
                  menuDirection="up"
                  onAction={(action) => onPrintPurchase(detailPurchase, action)}
                />
                {onRemindInMyDay && (
                  <button
                    type="button"
                    onClick={() =>
                      onRemindInMyDay({
                        title: `Follow up on Purchase Chalan ${detailPurchase.entryNumber} — ${detailPurchase.vendorName}`,
                        notes: [
                          `Inward Chalan ${detailPurchase.entryNumber}${detailPurchase.chalanNumber ? ` / CH ${detailPurchase.chalanNumber}` : ''} (${detailPurchase.godown})`,
                          `Status: ${detailPurchase.status}`,
                          detailPurchase.invoiceNumber
                            ? `Invoice: ${detailPurchase.invoiceNumber}`
                            : 'Invoice pending',
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        linkedEntityType: 'purchase',
                        linkedEntityId: detailPurchase.id,
                        linkedEntityLabel: `${detailPurchase.entryNumber} · ${detailPurchase.vendorName}`,
                        sourceLabel: `Purchase Chalan ${detailPurchase.entryNumber}`,
                      })
                    }
                    title="Schedule a reminder for this Purchase Chalan in My Day"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#14204A] border border-[#C8102E]/35 bg-[#FDF2F4]/70 hover:bg-[#FDF2F4] hover:border-[#C8102E] rounded-md whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <BellRing className="w-3.5 h-3.5 text-[#C8102E]" />
                    Remind in My Day
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isStaff && detailPurchase.status === 'Draft' && (
                  <button
                    type="button"
                    onClick={() => openFinaliseModal(detailPurchase)}
                    className="btn-primary px-3.5 py-1.5 text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Finalise Chalan
                  </button>
                )}
                {isStaff && (detailPurchase.status !== 'Finalised' || isAdminOrAbove) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailPurchase;
                      setDetailPurchaseId(null);
                      openEditPurchaseDrawer(target);
                    }}
                    className="btn-secondary px-3.5 py-1.5 text-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ADD / EDIT VENDOR MODAL (WITH VENDOR PORTAL GMAIL ACCESS)          */}
      {/* ================================================================= */}
      {vendorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-xl bg-white rounded-xl border border-[#D8E0EE] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <h3 className="text-sm font-semibold text-[#14204A]">
                {editingVendor
                  ? `Edit Vendor · ${editingVendor.code}`
                  : 'Register Local Market Vendor'}
              </h3>
              <button
                type="button"
                onClick={() => setVendorModalOpen(false)}
                className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveVendor}
              className="p-5 space-y-4 overflow-y-auto flex-1"
            >
              {vendorFormError && (
                <div
                  role="alert"
                  className="p-2.5 bg-rose-50 border border-rose-200 rounded text-xs text-rose-700"
                >
                  {vendorFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Vendor Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={vendorForm.code}
                    onChange={(e) =>
                      setVendorForm((f) => ({
                        ...f,
                        code: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VND-01"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Vendor Firm Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={vendorForm.name}
                    onChange={(e) =>
                      setVendorForm((f) => ({ ...f, name: e.target.value }))
                    }
                    placeholder="e.g. Shree Laxmi Textile Traders"
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md"
                  />
                </div>
              </div>

              <UsernameInput
                value={vendorForm.username || ''}
                onChange={(val) => setVendorForm((f) => ({ ...f, username: val }))}
                sourceName={vendorForm.name}
                label="Vendor Username (@mention)"
                placeholder="e.g. shree.laxmi"
                compact
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Local Market / City
                  </label>
                  <input
                    type="text"
                    value={vendorForm.marketOrCity}
                    onChange={(e) =>
                      setVendorForm((f) => ({ ...f, marketOrCity: e.target.value }))
                    }
                    placeholder="e.g. Bhiwandi / Surat Ring Road"
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    GSTIN
                  </label>
                  <input
                    type="text"
                    value={vendorForm.gstin}
                    onChange={(e) =>
                      setVendorForm((f) => ({
                        ...f,
                        gstin: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="e.g. 27AABCS1429B1Z1"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={vendorForm.contactName}
                    onChange={(e) =>
                      setVendorForm((f) => ({ ...f, contactName: e.target.value }))
                    }
                    placeholder="e.g. Rajesh Agarwal"
                    className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Phone
                    {editingVendor && !perms.canViewFullContactPhones && (
                      <span className="ml-1.5 text-[10px] font-normal text-[#5C6B8A]">
                        (Super Admin only)
                      </span>
                    )}
                  </label>
                  {editingVendor && !perms.canViewFullContactPhones ? (
                    <div className="w-full px-3 py-1.5 text-xs font-mono border border-[#D8E0EE] bg-[#F4F6FA] text-[#44537A] rounded-md select-none">
                      {formatContactPhoneForRole(editingVendor.phone, role) || '—'}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={vendorForm.phone}
                      onChange={(e) =>
                        setVendorForm((f) => ({ ...f, phone: e.target.value }))
                      }
                      placeholder="e.g. 98201XXXXX"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Status
                  </label>
                  <select
                    value={vendorForm.status}
                    onChange={(e) =>
                      setVendorForm((f) => ({
                        ...f,
                        status: e.target.value as MasterRecordStatus,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-[#C6D2E6] rounded-md bg-white"
                  >
                    {MASTER_RECORD_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Vendor Portal Access Block */}
              <div className="p-3.5 bg-[#F8FAFC] border border-[#C6D2E6] rounded-lg space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14204A]">
                    <ShieldCheck className="w-4 h-4 text-[#C8102E]" />
                    Vendor Portal Access (Gmail)
                  </div>
                  {!isAdminOrAbove && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#5C6B8A]">
                      <Lock className="w-3 h-3" />
                      Admin Only
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Vendor Portal Gmail (@gmail.com)
                  </label>
                  <input
                    type="email"
                    disabled={!isAdminOrAbove}
                    value={vendorForm.portalGmail}
                    onChange={(e) =>
                      setVendorForm((f) => ({ ...f, portalGmail: e.target.value }))
                    }
                    placeholder="vendor.firm@gmail.com"
                    className="w-full px-3 py-1.5 text-xs font-mono border border-[#C6D2E6] rounded-md bg-white disabled:bg-[#F2F4F7]"
                  />
                </div>

                <label className="flex items-start gap-2 text-xs text-[#2D3B63] cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!isAdminOrAbove}
                    checked={vendorForm.portalEnabled}
                    onChange={(e) =>
                      setVendorForm((f) => ({ ...f, portalEnabled: e.target.checked }))
                    }
                    className="mt-0.5 rounded border-[#C6D2E6]"
                  />
                  <span>
                    Enable Vendor Portal login for this Gmail (vendor can view their G1/G2
                    inward purchase challans, receipt status, and upload GST Invoice PDFs).
                  </span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={vendorForm.notes}
                  onChange={(e) =>
                    setVendorForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  placeholder="Payment terms, specialty fabrics, shop address..."
                  className="w-full px-3 py-1.5 text-xs border border-[#C6D2E6] rounded-md"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#D8E0EE]">
                <button
                  type="button"
                  onClick={() => setVendorModalOpen(false)}
                  className="btn-secondary px-3.5 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVendor}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  {savingVendor
                    ? 'Saving...'
                    : editingVendor
                    ? 'Save Vendor Changes'
                    : 'Register Vendor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* AUTHENTICATED INVOICE / PDF PREVIEW MODAL (ZERO window.open)       */}
      {/* ================================================================= */}
      {previewState && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-4xl h-[85vh] bg-white rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-[#D8E0EE] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#14204A] truncate">
                  {previewState.attachment.name}
                </div>
                <div className="text-[11px] text-[#5C6B8A] font-mono">
                  {formatFileSize(previewState.attachment.size)} · Uploaded by{' '}
                  {previewState.attachment.uploadedBy}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewState.blobUrl}
                  download={previewState.attachment.name}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={closePreview}
                  className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[#EDF1F8] overflow-auto flex items-center justify-center p-4">
              {previewState.attachment.kind === 'pdf' ? (
                <iframe
                  title={previewState.attachment.name}
                  src={previewState.blobUrl}
                  className="w-full h-full bg-white rounded border border-[#D8E0EE]"
                />
              ) : (
                <img
                  src={previewState.blobUrl}
                  alt={previewState.attachment.name}
                  className="max-w-full max-h-full object-contain rounded border border-[#D8E0EE] bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DELETE CONFIRMATION MODAL                                          */}
      {/* ================================================================= */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-sm bg-white rounded-xl border border-[#D8E0EE] shadow-2xl p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#14204A]">
                {confirmDelete.kind === 'purchase'
                  ? `Delete Purchase ${confirmDelete.item.entryNumber}?`
                  : `Delete Vendor ${confirmDelete.item.name}?`}
              </h3>
              <p className="text-xs text-[#5C6B8A] leading-relaxed">
                {confirmDelete.kind === 'purchase'
                  ? 'This permanently removes the purchase inward record from Firestore. This action cannot be undone.'
                  : 'This permanently removes the vendor record from the directory. Existing purchase history will retain the vendor name snapshot.'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="btn-secondary px-3.5 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleExecuteDelete}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
