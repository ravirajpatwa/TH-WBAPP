import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronDown,
  Copy,
  Edit3,
  ExternalLink,
  Layers,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Send,
  Tag,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AutoAllocationStrategy,
  BALE_MOVEMENT_STATUSES,
  BaleMovement,
  BaleMovementStatus,
  buildPackingSlipQrPayload,
  CatalogItem,
  CreatePackingSlipInput,
  CurrencyCode,
  DISPATCH_STRATEGIES,
  formatAllocationModeLabel,
  formatGlobalOrderNumber,
  formatIstTimestamp,
  formatMoney,
  formatPartyPackingSlipNumber,
  getBaleMovementStageIndex,
  getBaleMovementStatusDotClass,
  getBaleMovementStatusTextClass,
  getDispatchStrategyMeta,
  getLineNetOrderedQty,
  getLinePendingQty,
  getPackingSlipDeliveryInfo,
  getPartyDisplayName,
  getRolePermissions,
  GlobalCounter,
  ManualPackingAllocationInput,
  MyDayReminderDraft,
  normalizeAutoAllocationStrategy,
  normalizeBaleMovementStatus,
  PACKING_SLIP_STAKEHOLDER_META,
  PACKING_SLIP_STAKEHOLDERS,
  PackingAllocation,
  PackingAllocationInputMode,
  PackingSlip,
  PackingSlipCopyMode,
  PackingSlipLineItem,
  PackingSlipStakeholder,
  Party,
  ROLE_LABELS,
  SalesOrder,
  TRANSPORTERS,
  UNITS,
  UserRole,
} from '../types';
import { computeFifoAllocationPlan, roundQty } from '../utils/allocationEngine';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';
import { MentionInput, MentionText } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';
import { type TawkSupportContext } from './TawkWidgetController';

interface PackingSlipsViewProps {
  role: UserRole;
  currency: CurrencyCode;
  companyTitle: string;
  packingSlips: PackingSlip[];
  packingAllocations?: PackingAllocation[];
  baleMovements: BaleMovement[];
  packingCounter: GlobalCounter;
  parties: Party[];
  items: CatalogItem[];
  orders: SalesOrder[];
  qrMode: 'details' | 'link';
  onChangeQrMode: (mode: 'details' | 'link') => void;
  prefillOrder: SalesOrder | null;
  onClearPrefillOrder: () => void;
  initialSelectedSlipId?: string | null;
  onClearInitialSelectedSlipId?: () => void;
  openNewSignal?: number;
  onClearOpenNewSignal?: () => void;
  onCreatePackingSlip: (input: CreatePackingSlipInput) => Promise<string | void>;
  onUpdatePackingSlip: (
    slip: PackingSlip,
    input: CreatePackingSlipInput
  ) => Promise<void>;
  onDeletePackingSlip: (slip: PackingSlip) => Promise<void>;
  onPrintPackingSlip: (
    slip: PackingSlip,
    copyMode?: PackingSlipCopyMode,
    action?: VoucherQuickAction
  ) => void;
  onCopyPackingSlip: (slip: PackingSlip) => void;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onLogBaleForSlip?: (slip: PackingSlip) => void;
  masterTransports?: string[];
  masterSupervisors?: string[];
  masterManagers?: string[];
  onUpdatePackingSlipStakeholders?: (
    slip: PackingSlip,
    patch: {
      packingSupervisor?: string;
      billingManager?: string;
      taggedStakeholders?: PackingSlipStakeholder[];
    }
  ) => Promise<void>;
  onAppendPackingSlipMessage?: (
    slip: PackingSlip,
    text: string,
    taggedStakeholders: PackingSlipStakeholder[]
  ) => Promise<void>;
  onCopyStakeholderNotice?: (
    slip: PackingSlip,
    targetStakeholders: PackingSlipStakeholder[]
  ) => void;
  onRemindInMyDay?: (draft: MyDayReminderDraft) => void;
  mentionParticipants?: MentionParticipant[];
  tawkLiveSupportEnabled?: boolean;
  onOpenLiveSupport?: (ctx: TawkSupportContext) => void;
}

interface EditableRow {
  qualityName: string;
  itemDescription: string;
  quantity: number;
  unit: string;
  rate: number;
}

function makeEmptyRow(): EditableRow {
  return {
    qualityName: '',
    itemDescription: '',
    quantity: 0,
    unit: 'PAIRS',
    rate: 0,
  };
}

export const PackingSlipsView: React.FC<PackingSlipsViewProps> = ({
  role,
  currency,
  companyTitle,
  packingSlips,
  packingAllocations = [],
  baleMovements,
  packingCounter,
  parties,
  items,
  orders,
  qrMode,
  onChangeQrMode,
  prefillOrder,
  onClearPrefillOrder,
  initialSelectedSlipId,
  onClearInitialSelectedSlipId,
  openNewSignal,
  onClearOpenNewSignal,
  onCreatePackingSlip,
  onUpdatePackingSlip,
  onDeletePackingSlip,
  onPrintPackingSlip,
  onCopyPackingSlip,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenItemProfile,
  onLogBaleForSlip,
  masterTransports,
  masterSupervisors,
  masterManagers,
  onUpdatePackingSlipStakeholders,
  onAppendPackingSlipMessage,
  onCopyStakeholderNotice,
  onRemindInMyDay,
  mentionParticipants = [],
  tawkLiveSupportEnabled = false,
  onOpenLiveSupport,
}) => {
  const [search, setSearch] = useState('');
  const [partyFilter, setPartyFilter] = useState<'ALL' | string>('ALL');
  const [stakeholderFilter, setStakeholderFilter] = useState<
    'ALL' | 'ANY_TAGGED' | PackingSlipStakeholder
  >('ALL');
  const [selectedSlipId, setSelectedSlipId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [qrCopied, setQrCopied] = useState(false);
  const [detailCopyPreview, setDetailCopyPreview] = useState<'billing' | 'bale'>(
    'billing'
  );

  // Detail modal stakeholder communication & inline assignment state
  const [commText, setCommText] = useState('');
  const [commTags, setCommTags] = useState<PackingSlipStakeholder[]>([
    'Supervisor',
  ]);
  const [sendingComm, setSendingComm] = useState(false);
  const [savingStakeholderQuick, setSavingStakeholderQuick] = useState(false);
  const [editingStakeholderInline, setEditingStakeholderInline] = useState(false);
  const [inlineSupervisor, setInlineSupervisor] = useState('');
  const [inlineManager, setInlineManager] = useState('');

  // Create / Edit Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSlip, setEditingSlip] = useState<PackingSlip | null>(null);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [serialNumber, setSerialNumber] = useState('');
  const [partySerialNumber, setPartySerialNumber] = useState('');
  const [partyId, setPartyId] = useState('');
  const [linkedOrderId, setLinkedOrderId] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [transport, setTransport] = useState('');
  const [bookingStation, setBookingStation] = useState('');
  const [baleCount, setBaleCount] = useState(0);
  const [lrNumber, setLrNumber] = useState('');
  const [remarks, setRemarks] = useState('');
  const [packingSupervisor, setPackingSupervisor] = useState('');
  const [billingManager, setBillingManager] = useState('');
  const [taggedStakeholders, setTaggedStakeholders] = useState<
    PackingSlipStakeholder[]
  >([]);
  const [rows, setRows] = useState<EditableRow[]>([makeEmptyRow()]);
  const [allocationMode, setAllocationMode] =
    useState<PackingAllocationInputMode>('auto_fifo');
  const [lastAutoStrategy, setLastAutoStrategy] =
    useState<AutoAllocationStrategy>('auto_fifo');
  const [manualAllocations, setManualAllocations] = useState<ManualPackingAllocationInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [orderDropdownOpen, setOrderDropdownOpen] = useState(false);
  const orderPickerRef = useRef<HTMLDivElement | null>(null);

  const perms = getRolePermissions(role);
  const canManage = perms.canManagePackingSlips;
  const canDelete = perms.canDeletePackingSlips;
  const nextAutoSerial = formatGlobalOrderNumber(
    packingCounter.nextGlobalSeq || 1001,
    packingCounter.prefix || 'PS'
  );

  const selectedEditorParty = useMemo(
    () => parties.find((p) => p.id === partyId) || null,
    [parties, partyId]
  );

  const nextPartyAutoSerial = selectedEditorParty
    ? formatPartyPackingSlipNumber(
        selectedEditorParty.code,
        selectedEditorParty.nextPackingSlipSeq || 1
      )
    : 'PTY-PS-01';

  const partySalesOrders = useMemo(() => {
    const scoped = partyId
      ? orders.filter((o) => o.partyId === partyId)
      : orders;
    const isClosedLike = (s: SalesOrder['status']) =>
      s === 'Closed' || s === 'Cancelled';
    return [...scoped].sort((a, b) => {
      const aClosed = isClosedLike(a.status) ? 1 : 0;
      const bClosed = isClosedLike(b.status) ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
      return (b.orderDate || '').localeCompare(a.orderDate || '');
    });
  }, [orders, partyId]);

  const openPartyOrderCount = useMemo(
    () =>
      partySalesOrders.filter(
        (o) => o.status !== 'Closed' && o.status !== 'Cancelled'
      ).length,
    [partySalesOrders]
  );

  const filteredOrderSuggestions = useMemo(() => {
    const raw = orderNumber.trim().toLowerCase();
    if (!raw) return partySalesOrders;
    const linkedMatch = partySalesOrders.find((o) => o.id === linkedOrderId);
    if (linkedMatch) {
      const formatted =
        `${linkedMatch.globalOrderNumber} / ${linkedMatch.partyOrderNumber}`.toLowerCase();
      if (raw === formatted) return partySalesOrders;
    }
    return partySalesOrders.filter((o) => {
      const hay = [
        o.globalOrderNumber,
        o.partyOrderNumber,
        o.poRef,
        o.partyName,
        o.transport,
        ...o.lineItems.map((l) => l.itemName),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(raw);
    });
  }, [partySalesOrders, orderNumber, linkedOrderId]);

  useEffect(() => {
    if (!orderDropdownOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        orderPickerRef.current &&
        !orderPickerRef.current.contains(e.target as Node)
      ) {
        setOrderDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [orderDropdownOpen]);

  function applyOrderToForm(order: SalesOrder) {
    const matchedParty = parties.find((p) => p.id === order.partyId);
    setPartyId(order.partyId);
    setLinkedOrderId(order.id);
    setOrderNumber(`${order.globalOrderNumber} / ${order.partyOrderNumber}`);
    setTransport(order.transport || matchedParty?.preferredTransport || '');
    setBookingStation(
      order.bookingStation || matchedParty?.bookingStation || matchedParty?.city || ''
    );
    setBaleCount(order.baleCount || 0);
    setLrNumber(order.lrNumber || '');
    setRemarks(order.notes || '');
    setRows(
      order.lineItems.length > 0
        ? order.lineItems
            .filter((line) => getLineNetOrderedQty(line) > 0)
            .map((line) => {
              const balanceDue = getLinePendingQty(line, order.toleranceClosed);
              const netOrdered = getLineNetOrderedQty(line);
              return {
                qualityName: line.itemName,
                itemDescription: [line.shade, line.sku].filter(Boolean).join(' · '),
                quantity: balanceDue > 0 ? balanceDue : netOrdered,
                unit: line.unit || 'Mtr',
                rate: line.rate || 0,
              };
            })
        : [makeEmptyRow()]
    );
    setOrderDropdownOpen(false);
  }

  function handleSelectOrderSuggestion(order: SalesOrder) {
    if (!editingSlip) {
      applyOrderToForm(order);
      return;
    }
    const matchedParty = parties.find((p) => p.id === order.partyId);
    setPartyId(order.partyId);
    setLinkedOrderId(order.id);
    setOrderNumber(`${order.globalOrderNumber} / ${order.partyOrderNumber}`);
    if (!transport.trim()) {
      const suggestedTransport =
        order.transport || matchedParty?.preferredTransport || '';
      if (suggestedTransport) setTransport(suggestedTransport);
    }
    if (!bookingStation.trim()) {
      const suggestedStation =
        order.bookingStation || matchedParty?.bookingStation || matchedParty?.city || '';
      if (suggestedStation) setBookingStation(suggestedStation);
    }
    setOrderDropdownOpen(false);
  }

  function handleOrderNumberInputChange(value: string) {
    setOrderNumber(value);
    setOrderDropdownOpen(true);
    const clean = value.trim().toLowerCase();
    if (!clean) {
      setLinkedOrderId('');
      return;
    }
    const exact = partySalesOrders.find((o) => {
      const full = `${o.globalOrderNumber} / ${o.partyOrderNumber}`.toLowerCase();
      return (
        o.globalOrderNumber.toLowerCase() === clean ||
        o.partyOrderNumber.toLowerCase() === clean ||
        full === clean
      );
    });
    setLinkedOrderId(exact ? exact.id : '');
  }

  function toggleFormStakeholderTag(stakeholder: PackingSlipStakeholder) {
    setTaggedStakeholders((prev) =>
      prev.includes(stakeholder)
        ? prev.filter((item) => item !== stakeholder)
        : [...prev, stakeholder]
    );
  }

  function toggleCommStakeholderTag(stakeholder: PackingSlipStakeholder) {
    setCommTags((prev) =>
      prev.includes(stakeholder)
        ? prev.filter((item) => item !== stakeholder)
        : [...prev, stakeholder]
    );
  }

  function openNewEditor(sourceOrder?: SalesOrder | null) {
    setEditingSlip(null);
    setDate(new Date().toISOString().slice(0, 10));
    setSerialNumber('');
    setPartySerialNumber('');
    setPackingSupervisor('');
    setBillingManager('');
    setTaggedStakeholders([]);
    setFormError(null);
    setOrderDropdownOpen(false);
    setAllocationMode('auto_fifo');
    setLastAutoStrategy('auto_fifo');
    setManualAllocations([]);
    if (sourceOrder) {
      applyOrderToForm(sourceOrder);
    } else {
      const defaultParty = parties[0] || null;
      const defaultOpenOrders = defaultParty
        ? orders.filter(
            (o) =>
              o.partyId === defaultParty.id &&
              o.status !== 'Closed' &&
              o.status !== 'Cancelled'
          )
        : [];
      if (defaultParty && defaultOpenOrders.length === 1) {
        applyOrderToForm(defaultOpenOrders[0]);
      } else {
        setPartyId(defaultParty?.id || '');
        setLinkedOrderId('');
        setOrderNumber('');
        setTransport(defaultParty?.preferredTransport || '');
        setBookingStation(
          defaultParty?.bookingStation || defaultParty?.city || ''
        );
        setBaleCount(0);
        setLrNumber('');
        setRemarks('');
        setRows([makeEmptyRow()]);
      }
    }
    setEditorOpen(true);
  }

  function openEditEditor(slip: PackingSlip) {
    setEditingSlip(slip);
    setDate(slip.date);
    setSerialNumber(slip.serialNumber);
    setPartySerialNumber(slip.partySerialNumber || '');
    setPartyId(slip.partyId);
    setLinkedOrderId(slip.orderId || '');
    setOrderNumber(slip.orderNumber || '');
    setTransport(slip.transport || '');
    setBookingStation(slip.bookingStation || '');
    setBaleCount(slip.baleCount || 0);
    setLrNumber(slip.lrNumber || '');
    setRemarks(slip.remarks || '');
    setPackingSupervisor(slip.packingSupervisor || '');
    setBillingManager(slip.billingManager || '');
    setTaggedStakeholders(slip.taggedStakeholders || []);
    setRows(
      slip.items.length > 0
        ? slip.items.map((item) => ({
            qualityName: item.qualityName,
            itemDescription: item.itemDescription,
            quantity: item.quantity,
            unit: item.unit || 'PAIRS',
            rate: item.rate,
          }))
        : [makeEmptyRow()]
    );
    const existingSlipAllocs = packingAllocations.filter(
      (a) => a.packingSlipId === slip.id && Boolean(a.orderId) && a.orderLineIndex >= 0
    );
    const wasManual = existingSlipAllocs.some((a) => a.allocationMode === 'manual');
    if (wasManual) {
      setAllocationMode('manual');
      setLastAutoStrategy('auto_fifo');
      setManualAllocations(
        existingSlipAllocs.map((a) => ({
          packingItemIndex: a.packingItemIndex,
          orderId: a.orderId,
          orderLineIndex: a.orderLineIndex,
          allocatedQty: a.allocatedQty,
        }))
      );
    } else {
      const detectedStrategy = normalizeAutoAllocationStrategy(
        existingSlipAllocs.find((a) => a.allocationMode !== 'excess')
          ?.allocationMode
      );
      setAllocationMode(detectedStrategy);
      setLastAutoStrategy(detectedStrategy);
      setManualAllocations([]);
    }
    setFormError(null);
    setOrderDropdownOpen(false);
    setEditorOpen(true);
  }

  useEffect(() => {
    if (prefillOrder && canManage) {
      openNewEditor(prefillOrder);
      onClearPrefillOrder();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillOrder, canManage]);

  useEffect(() => {
    if (initialSelectedSlipId) {
      setSelectedSlipId(initialSelectedSlipId);
      onClearInitialSelectedSlipId?.();
    }
  }, [initialSelectedSlipId, onClearInitialSelectedSlipId]);

  useEffect(() => {
    if (openNewSignal && openNewSignal > 0 && canManage) {
      openNewEditor(null);
      onClearOpenNewSignal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSignal, canManage]);

  const filteredSlips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packingSlips.filter((slip) => {
      if (canManage && partyFilter !== 'ALL' && slip.partyId !== partyFilter) {
        return false;
      }
      const tags = slip.taggedStakeholders || [];
      if (stakeholderFilter === 'ANY_TAGGED' && tags.length === 0) {
        return false;
      }
      if (
        stakeholderFilter !== 'ALL' &&
        stakeholderFilter !== 'ANY_TAGGED' &&
        !tags.includes(stakeholderFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        slip.serialNumber.toLowerCase().includes(q) ||
        (slip.partySerialNumber || '').toLowerCase().includes(q) ||
        slip.partyName.toLowerCase().includes(q) ||
        slip.orderNumber.toLowerCase().includes(q) ||
        slip.transport.toLowerCase().includes(q) ||
        slip.bookingStation.toLowerCase().includes(q) ||
        slip.lrNumber.toLowerCase().includes(q) ||
        (slip.packingSupervisor || '').toLowerCase().includes(q) ||
        (slip.billingManager || '').toLowerCase().includes(q) ||
        slip.items.some(
          (i) =>
            i.qualityName.toLowerCase().includes(q) ||
            i.itemDescription.toLowerCase().includes(q)
        )
      );
    });
  }, [packingSlips, search, partyFilter, stakeholderFilter, canManage]);

  const activeSlip = useMemo(
    () => packingSlips.find((s) => s.id === selectedSlipId) || null,
    [packingSlips, selectedSlipId]
  );

  useEffect(() => {
    setConfirmDelete(false);
    setQrCopied(false);
    setDetailCopyPreview('billing');
    setCommText('');
    setCommTags(role === 'client' ? ['Supervisor', 'Manager'] : ['Party']);
    setEditingStakeholderInline(false);
  }, [selectedSlipId, role]);

  useEffect(() => {
    if (activeSlip) {
      setInlineSupervisor(activeSlip.packingSupervisor || '');
      setInlineManager(activeSlip.billingManager || '');
    }
  }, [activeSlip]);

  async function handleQuickToggleSlipStakeholder(
    slip: PackingSlip,
    stakeholder: PackingSlipStakeholder
  ) {
    if (!onUpdatePackingSlipStakeholders || savingStakeholderQuick) return;
    const current = slip.taggedStakeholders || [];
    const next = current.includes(stakeholder)
      ? current.filter((s) => s !== stakeholder)
      : [...current, stakeholder];
    setSavingStakeholderQuick(true);
    try {
      await onUpdatePackingSlipStakeholders(slip, {
        taggedStakeholders: next,
      });
    } finally {
      setSavingStakeholderQuick(false);
    }
  }

  async function handleSaveInlineStakeholders(slip: PackingSlip) {
    if (!onUpdatePackingSlipStakeholders || savingStakeholderQuick) return;
    setSavingStakeholderQuick(true);
    try {
      await onUpdatePackingSlipStakeholders(slip, {
        packingSupervisor: inlineSupervisor.trim(),
        billingManager: inlineManager.trim(),
      });
      setEditingStakeholderInline(false);
    } finally {
      setSavingStakeholderQuick(false);
    }
  }

  async function handleSendStakeholderComm(
    e: React.FormEvent,
    slip: PackingSlip
  ) {
    e.preventDefault();
    if (!onAppendPackingSlipMessage || !commText.trim() || sendingComm) return;
    setSendingComm(true);
    try {
      await onAppendPackingSlipMessage(slip, commText.trim(), commTags);
      setCommText('');
    } finally {
      setSendingComm(false);
    }
  }

  const summaryStats = useMemo(() => {
    let totalQty = 0;
    let totalValue = 0;
    const stations = new Set<string>();
    for (const s of packingSlips) {
      totalQty += Number(s.totalQuantity) || 0;
      totalValue += Number(s.grandTotal) || 0;
      if (s.bookingStation.trim()) {
        stations.add(s.bookingStation.trim().toLowerCase());
      }
    }
    return {
      count: packingSlips.length,
      totalQty,
      totalValue,
      stationCount: stations.size,
    };
  }, [packingSlips]);

  const editorTotals = useMemo(() => {
    let totalQuantity = 0;
    let grandTotal = 0;
    for (const row of rows) {
      const qty = Math.max(0, Number(row.quantity) || 0);
      const rate = Math.max(0, Number(row.rate) || 0);
      totalQuantity += qty;
      grandTotal += Math.round(qty * rate * 100) / 100;
    }
    return {
      totalQuantity: Math.round(totalQuantity * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100,
    };
  }, [rows]);

  const allocationsBySlipId = useMemo(() => {
    const map = new Map<string, PackingAllocation[]>();
    for (const alloc of packingAllocations) {
      const list = map.get(alloc.packingSlipId) || [];
      list.push(alloc);
      map.set(alloc.packingSlipId, list);
    }
    return map;
  }, [packingAllocations]);

  const previewSlipItems = useMemo<PackingSlipLineItem[]>(() => {
    return rows
      .filter((r) => r.qualityName.trim() || r.itemDescription.trim())
      .map((r, idx) => {
        const qty = Math.max(0, Number(r.quantity) || 0);
        const rate = Math.max(0, Number(r.rate) || 0);
        return {
          sr: idx + 1,
          qualityName: r.qualityName.trim() || r.itemDescription.trim(),
          itemDescription: r.itemDescription.trim(),
          quantity: qty,
          unit: r.unit.trim() || 'PAIRS',
          rate,
          total: Math.round(qty * rate * 100) / 100,
        };
      });
  }, [rows]);

  const editorPartyOrders = useMemo(
    () => (partyId ? orders.filter((o) => o.partyId === partyId) : []),
    [orders, partyId]
  );

  const allocationPlan = useMemo(() => {
    const otherSlipAllocations = editingSlip
      ? packingAllocations.filter((a) => a.packingSlipId !== editingSlip.id)
      : packingAllocations;
    const previousSlipAllocations = editingSlip
      ? packingAllocations.filter((a) => a.packingSlipId === editingSlip.id)
      : [];
    return computeFifoAllocationPlan({
      partyOrders: editorPartyOrders,
      slipItems: previewSlipItems,
      slipBaleCount: Number(baleCount) || 0,
      preferredOrderId: linkedOrderId,
      otherSlipAllocations,
      previousSlipAllocations,
      allocationMode,
      manualAllocations,
    });
  }, [
    editorPartyOrders,
    previewSlipItems,
    baleCount,
    linkedOrderId,
    packingAllocations,
    editingSlip,
    allocationMode,
    manualAllocations,
  ]);

  const manualOrderLineOptions = useMemo(() => {
    const opts: Array<{
      key: string;
      orderId: string;
      orderLineIndex: number;
      label: string;
      pendingQty: number;
    }> = [];
    for (const order of allocationPlan.eligibleOrders) {
      (order.lineItems || []).forEach((line, lineIdx) => {
        const pending = roundQty(getLinePendingQty(line, order.toleranceClosed));
        if (pending <= 0 && getLineNetOrderedQty(line) <= 0) return;
        opts.push({
          key: `${order.id}:${lineIdx}`,
          orderId: order.id,
          orderLineIndex: lineIdx,
          pendingQty: pending,
          label: `${order.globalOrderNumber} (${order.orderDate}) · ${line.itemName}${line.shade ? ` — ${line.shade}` : ''} · Bal ${pending} ${line.unit || 'PAIRS'}`,
        });
      });
    }
    return opts;
  }, [allocationPlan.eligibleOrders]);

  const manualAllocationOverflowError = useMemo(() => {
    if (allocationMode !== 'manual') return null;
    const sumByItem = new Map<number, number>();
    for (const m of manualAllocations) {
      sumByItem.set(
        m.packingItemIndex,
        roundQty((sumByItem.get(m.packingItemIndex) || 0) + (Number(m.allocatedQty) || 0))
      );
    }
    for (const [itemIdx, sum] of sumByItem.entries()) {
      const item = previewSlipItems[itemIdx];
      if (!item) continue;
      if (sum > item.quantity + 0.01) {
        return `Allocated qty (${sum}) exceeds packed qty (${item.quantity}) on row #${itemIdx + 1} (${item.qualityName}).`;
      }
    }
    return null;
  }, [allocationMode, manualAllocations, previewSlipItems]);

  function handleSwitchToManualOverride() {
    if (allocationMode === 'manual') return;
    const seeded: ManualPackingAllocationInput[] = allocationPlan.rows
      .filter((r) => Boolean(r.orderId) && r.orderLineIndex >= 0 && r.allocatedQty > 0)
      .map((r) => ({
        packingItemIndex: r.packingItemIndex,
        orderId: r.orderId,
        orderLineIndex: r.orderLineIndex,
        allocatedQty: r.allocatedQty,
      }));
    setManualAllocations(seeded);
    setAllocationMode('manual');
  }

  function handleSelectAllocationStrategy(nextMode: PackingAllocationInputMode) {
    if (nextMode === 'manual') {
      handleSwitchToManualOverride();
      return;
    }
    setLastAutoStrategy(nextMode);
    setAllocationMode(nextMode);
    setManualAllocations([]);
  }

  function handleResetToAutoStrategy() {
    setAllocationMode(lastAutoStrategy);
    setManualAllocations([]);
  }

  function handleAddManualSplit(packingItemIndex: number) {
    const firstOpt = manualOrderLineOptions[0];
    if (!firstOpt) return;
    const item = previewSlipItems[packingItemIndex];
    const used = manualAllocations
      .filter((m) => m.packingItemIndex === packingItemIndex)
      .reduce((s, m) => s + (Number(m.allocatedQty) || 0), 0);
    const remaining = roundQty(Math.max(0, (item?.quantity || 0) - used));
    setManualAllocations((prev) => [
      ...prev,
      {
        packingItemIndex,
        orderId: firstOpt.orderId,
        orderLineIndex: firstOpt.orderLineIndex,
        allocatedQty: remaining > 0 ? remaining : 0,
      },
    ]);
  }

  function updateRow(idx: number, patch: Partial<EditableRow>) {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        if (patch.qualityName !== undefined) {
          const queryName = patch.qualityName?.trim().toLowerCase();
          const catalogMatch = items.find(
            (it) =>
              it.name.toLowerCase() === queryName ||
              (it.displayName || '').toLowerCase() === queryName
          );
          if (catalogMatch) {
            if (!next.rate) next.rate = catalogMatch.defaultRate;
            if (!next.unit) next.unit = catalogMatch.unit || 'Mtr';
            if (!next.itemDescription) {
              const meta = [
                catalogMatch.itemCode || catalogMatch.sku,
                catalogMatch.fabrics || catalogMatch.gsm,
              ]
                .filter(Boolean)
                .join(' · ');
              if (meta) next.itemDescription = meta;
            }
          }
        }
        return next;
      })
    );
  }

  function handlePartySelect(nextPartyId: string) {
    const prevParty = parties.find((item) => item.id === partyId);
    const nextParty = parties.find((item) => item.id === nextPartyId);
    setPartyId(nextPartyId);

    const currentLinked = orders.find((o) => o.id === linkedOrderId);
    const staleOrder = Boolean(currentLinked && currentLinked.partyId !== nextPartyId);

    if (!editingSlip && nextPartyId) {
      const nextOpenOrders = orders.filter(
        (o) =>
          o.partyId === nextPartyId &&
          o.status !== 'Closed' &&
          o.status !== 'Cancelled'
      );
      if (nextOpenOrders.length === 1) {
        applyOrderToForm(nextOpenOrders[0]);
        return;
      }
      if (staleOrder || !currentLinked) {
        setLinkedOrderId('');
        setOrderNumber('');
      }
      if (nextOpenOrders.length > 1) {
        setOrderDropdownOpen(true);
      }
    } else if (staleOrder) {
      setLinkedOrderId('');
      setOrderNumber('');
    }

    if (nextParty) {
      const prevDefaultStation = (
        prevParty?.bookingStation ||
        prevParty?.city ||
        ''
      ).trim();
      const nextDefaultStation = (
        nextParty.bookingStation ||
        nextParty.city ||
        ''
      ).trim();
      if (
        !editingSlip ||
        !bookingStation.trim() ||
        (prevDefaultStation && bookingStation.trim() === prevDefaultStation)
      ) {
        setBookingStation(nextDefaultStation);
      }
    }

    if (nextParty) {
      const nextPreferred = (nextParty.preferredTransport || '').trim();
      const prevPreferred = (prevParty?.preferredTransport || '').trim();
      const shouldSyncTransport =
        !editingSlip ||
        !transport.trim() ||
        (Boolean(prevPreferred) && transport.trim() === prevPreferred);
      if (shouldSyncTransport) {
        if (nextPreferred) {
          setTransport(nextPreferred);
        } else if (prevPreferred && transport.trim() === prevPreferred) {
          setTransport('');
        }
      }
    }
  }

  async function handleSaveSlip(e: React.FormEvent) {
    e.preventDefault();
    const selectedParty = parties.find((p) => p.id === partyId);
    if (!selectedParty) {
      setFormError('Please select a Party Name.');
      return;
    }
    if (!date.trim()) {
      setFormError('Please select a Packing Slip Date.');
      return;
    }

    const validRows: PackingSlipLineItem[] = rows
      .filter((r) => r.qualityName.trim() || r.itemDescription.trim())
      .map((r, idx) => {
        const qty = Math.max(0, Number(r.quantity) || 0);
        const rate = Math.max(0, Number(r.rate) || 0);
        return {
          sr: idx + 1,
          qualityName: r.qualityName.trim() || r.itemDescription.trim(),
          itemDescription: r.itemDescription.trim(),
          quantity: qty,
          unit: r.unit.trim() || 'Mtr',
          rate,
          total: Math.round(qty * rate * 100) / 100,
        };
      });

    if (validRows.length === 0) {
      setFormError('Add at least one item row with a Quality Name.');
      return;
    }

    if (manualAllocationOverflowError) {
      setFormError(manualAllocationOverflowError);
      return;
    }

    setSaving(true);
    setFormError(null);
    const payload: CreatePackingSlipInput = {
      date: date.trim(),
      serialNumber: serialNumber.trim() || undefined,
      partySerialNumber: partySerialNumber.trim() || undefined,
      party: selectedParty,
      orderId: linkedOrderId,
      orderNumber: orderNumber.trim(),
      transport: transport.trim(),
      bookingStation: bookingStation.trim(),
      baleCount: Math.max(0, Math.round((Number(baleCount) || 0) * 100) / 100),
      lrNumber: lrNumber.trim(),
      remarks: remarks.trim(),
      items: validRows,
      packingSupervisor: packingSupervisor.trim(),
      billingManager: billingManager.trim(),
      taggedStakeholders,
      allocationMode,
      manualAllocations:
        allocationMode === 'manual'
          ? manualAllocations.filter((m) => m.orderId && m.allocatedQty > 0)
          : undefined,
    };

    try {
      if (editingSlip) {
        await onUpdatePackingSlip(editingSlip, payload);
        setSelectedSlipId(editingSlip.id);
      } else {
        const newId = await onCreatePackingSlip(payload);
        if (typeof newId === 'string') {
          setSelectedSlipId(newId);
        }
      }
      setEditorOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save packing slip.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 4-Column Elevated KPI Summary Strip */}
      <section className="arcline-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E0EE] overflow-hidden">
        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[#5C6B8A]">Packing Slips</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-[#14204A]">
            {summaryStats.count}
          </div>
          <div className="text-xs text-[#5C6B8A]">
            Next serial: <span className="font-mono text-[#C8102E]">{nextAutoSerial}</span>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[#5C6B8A]">Total Packed Quantity</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-[#C8102E]">
            {summaryStats.totalQty.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-[#5C6B8A]">Across all slip line items</div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[#5C6B8A]">Total Packing Value</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700">
            {formatMoney(summaryStats.totalValue, currency)}
          </div>
          <div className="text-xs text-[#5C6B8A]">Itemized dispatch value</div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs text-[#5C6B8A]">Booking Stations</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-[#14204A]">
            {summaryStats.stationCount}
          </div>
          <div className="text-xs text-[#5C6B8A]">Unique dispatch destinations</div>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search serial #, party seq #, party, order #, transport, station..."
              className="arcline-input w-full pl-8 pr-3 py-1.5 text-xs"
            />
          </div>

          {canManage && parties.length > 0 && (
            <select
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              aria-label="Filter packing slips by party"
              className="arcline-input px-2.5 py-1.5 text-xs text-[#2D3B63] max-w-[210px]"
            >
              <option value="ALL">All Parties</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {getPartyDisplayName(p)} ({p.code})
                </option>
              ))}
            </select>
          )}

          <select
            value={stakeholderFilter}
            onChange={(e) =>
              setStakeholderFilter(
                e.target.value as 'ALL' | 'ANY_TAGGED' | PackingSlipStakeholder
              )
            }
            aria-label="Filter packing slips by tagged stakeholder"
            className="arcline-input px-2.5 py-1.5 text-xs text-[#2D3B63] max-w-[210px]"
          >
            <option value="ALL">All Stakeholders</option>
            <option value="ANY_TAGGED">Any Stakeholder Tagged</option>
            <option value="Party">Tagged: @Party (Client)</option>
            <option value="Supervisor">Tagged: @Supervisor</option>
            <option value="Manager">Tagged: @Manager (Billing)</option>
          </select>
        </div>

        {canManage && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={parties.length === 0}
              onClick={() => openNewEditor(null)}
              className="btn-primary px-3.5 py-2 text-xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Packing Slip
            </button>
          </div>
        )}
      </div>

      {/* Packing Slips Table */}
      {packingSlips.length === 0 ? (
        <div className="arcline-surface py-14 px-6 text-center space-y-3">
          <div className="text-sm font-semibold text-[#14204A]">
            {canManage ? 'No packing slips created yet' : 'No packing slips available yet'}
          </div>
          <p className="text-xs text-[#5C6B8A] max-w-md mx-auto leading-relaxed">
            {canManage
              ? 'Generate dispatch packing slips with Date, Serial Number, Party Name, Order Number, Transport, Booking Station, and itemized Quality / Rate / Total tables.'
              : 'Packing slips prepared by the dispatch desk for your sales orders will appear here.'}
          </p>
          {canManage && (
            <button
              type="button"
              disabled={parties.length === 0}
              onClick={() => openNewEditor(null)}
              className="btn-primary px-4 py-2 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Packing Slip
            </button>
          )}
        </div>
      ) : filteredSlips.length === 0 ? (
        <div className="arcline-surface py-12 px-6 text-center space-y-2">
          <div className="text-xs text-[#5C6B8A]">
            No packing slips match your current search or party filter.
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setPartyFilter('ALL');
              setStakeholderFilter('ALL');
            }}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="arcline-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                  <th className="py-3 px-4 whitespace-nowrap">Serial # / Party Seq</th>
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Party Name</th>
                  <th className="py-3 px-4 whitespace-nowrap">Order Number</th>
                  <th className="py-3 px-4 whitespace-nowrap">Transport &amp; Booking Station</th>
                  <th className="py-3 px-4 whitespace-nowrap">Stakeholders &amp; Tags</th>
                  <th className="py-3 px-4 whitespace-nowrap">Bale Delivery</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Qty</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF7]">
                {filteredSlips.map((slip) => {
                  const deliveryInfo = getPackingSlipDeliveryInfo(
                    slip,
                    baleMovements
                  );
                  const activeTags = slip.taggedStakeholders || [];
                  const noteCount = (slip.stakeholderMessages || []).length;
                  return (
                  <tr
                    key={slip.id}
                    onClick={() => setSelectedSlipId(slip.id)}
                    className="hover:bg-[#F6F9FE] cursor-pointer transition-colors duration-150"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#C8102E]">
                        {slip.serialNumber}
                      </div>
                      {slip.partySerialNumber && (
                        <div className="text-[11px] font-mono text-[#5C6B8A] mt-0.5">
                          {slip.partySerialNumber}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#2D3B63] whitespace-nowrap">
                      {slip.date}
                    </td>
                    <td className="py-3.5 px-4">
                      {onOpenPartyProfile ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPartyProfile({
                              partyId: slip.partyId,
                              partyName: slip.partyName,
                            });
                          }}
                          title={`Open ${slip.partyName} profile`}
                          className="block font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                        >
                          {slip.partyName}
                        </button>
                      ) : (
                        <div className="font-bold font-sans text-[#14204A]">{slip.partyName}</div>
                      )}
                      {slip.partyCode && (
                        <div className="text-[11px] font-mono text-[#8792A4]">
                          {slip.partyCode}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#2D3B63] whitespace-nowrap">
                      {(() => {
                        const slipAllocs = allocationsBySlipId.get(slip.id) || [];
                        const linkedOrderNums = Array.from(
                          new Set(slipAllocs.map((a) => a.orderNumber).filter(Boolean))
                        );
                        const hasTolerance = slipAllocs.some(
                          (a) => a.settlementEffect === 'tolerance_settled'
                        );
                        const hasSettled = slipAllocs.some(
                          (a) => a.settlementEffect === 'settled'
                        );
                        const excessQty = Number(slip.unallocatedQty || 0);
                        return (
                          <div className="space-y-0.5">
                            <div>
                              {linkedOrderNums.length > 0
                                ? linkedOrderNums.length === 1
                                  ? linkedOrderNums[0]
                                  : `${linkedOrderNums[0]} +${linkedOrderNums.length - 1}`
                                : slip.orderNumber || '—'}
                            </div>
                            {slipAllocs.length > 0 && (
                              <div className="text-[10px] font-sans">
                                {hasTolerance ? (
                                  <span className="text-teal-700 font-medium">
                                    Auto-settled (±5%)
                                  </span>
                                ) : hasSettled ? (
                                  <span className="text-emerald-700 font-medium">
                                    Settled
                                  </span>
                                ) : linkedOrderNums.length > 0 ? (
                                  <span className="text-[#5C6B8A]">Allocated</span>
                                ) : null}
                                {excessQty > 0 && (
                                  <span className="text-amber-700 font-medium">
                                    {linkedOrderNums.length > 0 ? ' · ' : ''}
                                    {excessQty.toLocaleString('en-IN')} excess
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-[#14204A]">{slip.transport || '—'}</div>
                      <div className="text-[11px] text-[#5C6B8A]">
                        Station: {slip.bookingStation || '—'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-[11px] text-[#2D3B63] space-y-0.5">
                        <div className="truncate max-w-[180px]">
                          <span className="text-[#5C6B8A]">Sup:</span>{' '}
                          <span className="font-medium text-[#14204A]">
                            {slip.packingSupervisor || 'Unassigned'}
                          </span>
                        </div>
                        <div className="truncate max-w-[180px]">
                          <span className="text-[#5C6B8A]">Mgr:</span>{' '}
                          <span className="font-medium text-[#14204A]">
                            {slip.billingManager || 'Unassigned'}
                          </span>
                        </div>
                        {(activeTags.length > 0 || noteCount > 0) && (
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pt-0.5 font-mono text-[10px]">
                            {activeTags.map((st, idx) => (
                              <React.Fragment key={st}>
                                {idx > 0 && (
                                  <span className="text-[#8A96B3]">·</span>
                                )}
                                <span
                                  className={`font-semibold ${PACKING_SLIP_STAKEHOLDER_META[st].textClass}`}
                                >
                                  @{PACKING_SLIP_STAKEHOLDER_META[st].shortLabel}
                                </span>
                              </React.Fragment>
                            ))}
                            {noteCount > 0 && (
                              <span className="text-[#5C6B8A]">
                                {activeTags.length > 0 ? '· ' : ''}
                                {noteCount} {noteCount === 1 ? 'note' : 'notes'}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className={`font-medium ${deliveryInfo.textClass}`}>
                        {deliveryInfo.label}
                      </div>
                      {deliveryInfo.linkedBales.length > 0 && (
                        <div className="text-[11px] font-mono text-[#8792A4]">
                          {deliveryInfo.linkedBales
                            .map((b) => b.baleNumber)
                            .slice(0, 2)
                            .join(', ')}
                          {deliveryInfo.linkedBales.length > 2
                            ? ` +${deliveryInfo.linkedBales.length - 2}`
                            : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#14204A] whitespace-nowrap">
                      <div>{slip.totalQuantity.toLocaleString('en-IN')}</div>
                      <div className="text-[11px] font-sans text-[#8792A4] flex items-center justify-end gap-1">
                        {slip.items[0]?.qualityName && onOpenItemProfile ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenItemProfile({
                                itemName: slip.items[0].qualityName,
                              });
                            }}
                            title={`Open ${slip.items[0].qualityName} item profile`}
                            className="font-medium text-[#2D3B63] hover:text-[#C8102E] hover:underline underline-offset-2 truncate max-w-[130px] cursor-pointer"
                          >
                            {slip.items[0].qualityName}
                          </button>
                        ) : (
                          <span>
                            {slip.items.length} {slip.items.length === 1 ? 'item' : 'items'}
                          </span>
                        )}
                        {slip.items[0]?.qualityName && onOpenItemProfile && slip.items.length > 1 && (
                          <span className="font-mono text-[10px] text-[#5C6B8A] shrink-0">
                            +{slip.items.length - 1}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                      {formatMoney(slip.grandTotal, currency)}
                    </td>
                    <td
                      className="py-3.5 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {canManage && onLogBaleForSlip && (
                          <button
                            type="button"
                            onClick={() => onLogBaleForSlip(slip)}
                            title="Log Bale Dispatch for this Packing Slip"
                            className="btn-secondary px-2 py-1 text-[11px] font-medium text-[#14204A]"
                          >
                            <Truck className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="hidden xl:inline">Log Bale</span>
                          </button>
                        )}
                        <VoucherActionButton
                          variant="icon"
                          showWhatsApp
                          title="Print, Share, or Send Packing Slip (2 Copies)"
                          onAction={(action) =>
                            onPrintPackingSlip(slip, 'both', action)
                          }
                        />
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openEditEditor(slip)}
                            title="Edit Packing Slip"
                            className="btn-secondary p-1.5"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#44537A]" />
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
        </div>
      )}

      {/* Packing Slip Detail Slide-Over / Modal */}
      {activeSlip && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedSlipId(null);
          }}
        >
          <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
            {/* Detail Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Packing Slip
                  </span>
                  <span className="font-mono text-sm font-semibold text-blue-600">
                    {activeSlip.serialNumber}
                  </span>
                  {activeSlip.partySerialNumber && (
                    <span className="font-mono text-xs text-slate-500">
                      · {activeSlip.partySerialNumber}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Date: <span className="font-mono">{activeSlip.date}</span> ·{' '}
                  {onOpenPartyProfile ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSlipId(null);
                        onOpenPartyProfile({
                          partyId: activeSlip.partyId,
                          partyName: activeSlip.partyName,
                        });
                      }}
                      title={`Open ${activeSlip.partyName} profile`}
                      className="font-bold font-sans text-slate-800 hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                    >
                      {activeSlip.partyName}
                    </button>
                  ) : (
                    <span className="font-bold font-sans text-slate-800">
                      {activeSlip.partyName}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canManage && onLogBaleForSlip && (
                  <button
                    type="button"
                    onClick={() => {
                      const slipToDispatch = activeSlip;
                      setSelectedSlipId(null);
                      onLogBaleForSlip(slipToDispatch);
                    }}
                    className="btn-dark px-3 py-1.5 text-xs"
                  >
                    <Truck className="w-3.5 h-3.5 text-emerald-400" />
                    Log Bale Dispatch
                  </button>
                )}
                <VoucherActionButton
                  label="Voucher (2 Copies)"
                  title="Print, Share, or Send 2-Copy Packing Slip"
                  variant="primary"
                  showWhatsApp
                  onAction={(action) =>
                    onPrintPackingSlip(activeSlip, 'both', action)
                  }
                />
                <button
                  type="button"
                  onClick={() => onPrintPackingSlip(activeSlip, 'bale', 'preview')}
                  title="Preview / Print Copy 1: Packed Bale Copy (no rates)"
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  Bale Copy
                </button>
                <button
                  type="button"
                  onClick={() => onPrintPackingSlip(activeSlip, 'billing', 'preview')}
                  title="Preview / Print Copy 2: Backend Office Billing Copy (with rates)"
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  Billing Copy
                </button>
                {onRemindInMyDay && (
                  <button
                    type="button"
                    onClick={() =>
                      onRemindInMyDay({
                        title: `Follow up on Packing Slip ${activeSlip.serialNumber} — ${activeSlip.partyName}`,
                        notes: [
                          `Packing Slip ${activeSlip.serialNumber}`,
                          `${activeSlip.baleCount || 0} bales · ${activeSlip.totalQuantity.toLocaleString('en-IN')} qty`,
                          activeSlip.orderNumber ? `SO ${activeSlip.orderNumber}` : '',
                          activeSlip.transport ? `Transport: ${activeSlip.transport}` : '',
                          activeSlip.lrNumber ? `LR ${activeSlip.lrNumber}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        linkedEntityType: 'packing_slip',
                        linkedEntityId: activeSlip.id,
                        linkedEntityLabel: `${activeSlip.serialNumber} · ${activeSlip.partyName}`,
                        sourceLabel: `Packing Slip ${activeSlip.serialNumber}`,
                      })
                    }
                    title="Schedule a reminder for this Packing Slip in My Day"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#14204A] border border-[#C8102E]/35 bg-[#FDF2F4]/70 hover:bg-[#FDF2F4] hover:border-[#C8102E] rounded-md whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <BellRing className="w-3.5 h-3.5 text-[#C8102E]" />
                    Remind in My Day
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onCopyPackingSlip(activeSlip)}
                  className="btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <Copy className="w-3.5 h-3.5 text-[#5C6B8A]" />
                  Copy
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      const slipToEdit = activeSlip;
                      setSelectedSlipId(null);
                      openEditEditor(slipToEdit);
                    }}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#5C6B8A]" />
                    Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSlipId(null)}
                  aria-label="Close packing slip detail"
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Detail Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* 2-Copy Preview Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#D8E0EE]">
                <div className="arcline-segmented">
                  <button
                    type="button"
                    onClick={() => setDetailCopyPreview('bale')}
                    className={`arcline-tab ${
                      detailCopyPreview === 'bale' ? 'arcline-tab-active' : ''
                    }`}
                  >
                    Copy 1 · Packed Bale Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailCopyPreview('billing')}
                    className={`arcline-tab ${
                      detailCopyPreview === 'billing' ? 'arcline-tab-active' : ''
                    }`}
                  >
                    Copy 2 · Office Billing Copy
                  </button>
                </div>
                <span className="text-[11px] text-[#5C6B8A]">
                  {detailCopyPreview === 'bale'
                    ? 'For keeping inside packed bale — commercial rates & totals hidden'
                    : 'For backend office billing — includes item rates, totals & billing control'}
                </span>
              </div>

              {/* 6 Essential Packing Slip Fields Grid + Scannable QR Code Card */}
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 bg-[#F4F6FA] border border-slate-200 rounded-md content-start">
                  <div>
                    <div className="text-[11px] text-slate-500">1. Date</div>
                    <div className="font-mono font-medium text-slate-900 mt-0.5">
                      {activeSlip.date}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">
                      2. Serial / Partywise Seq
                    </div>
                    <div className="font-mono font-semibold text-blue-600 mt-0.5">
                      {activeSlip.serialNumber}
                    </div>
                    {activeSlip.partySerialNumber && (
                      <div className="font-mono text-[11px] text-slate-600 mt-0.5">
                        Party Seq: {activeSlip.partySerialNumber}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">3. Party Name</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {activeSlip.partyName}
                      {activeSlip.partyCode ? ` (${activeSlip.partyCode})` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">4. Order Number</div>
                    <div className="font-mono font-medium text-slate-900 mt-0.5">
                      {activeSlip.orderId ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSlipId(null);
                            onOpenOrder(activeSlip.orderId);
                          }}
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          {activeSlip.orderNumber || activeSlip.orderId}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        activeSlip.orderNumber || '—'
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">5. Transport</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {activeSlip.transport || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">6. Booking Station</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {activeSlip.bookingStation || '—'}
                    </div>
                  </div>
                </div>

                {/* Scannable QR Code Panel */}
                <div className="w-full md:w-[224px] shrink-0 p-3.5 bg-white border border-slate-200 rounded-md flex flex-col items-center justify-between gap-2.5">
                  <div className="w-full flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <QrCode className="w-3.5 h-3.5 text-blue-600" />
                      {detailCopyPreview === 'bale' ? 'Bale QR' : 'Billing QR'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const text = buildPackingSlipQrPayload(
                          activeSlip,
                          qrMode,
                          currency,
                          companyTitle,
                          detailCopyPreview === 'bale'
                        );
                        navigator.clipboard?.writeText(text);
                        setQrCopied(true);
                        setTimeout(() => setQrCopied(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-600"
                    >
                      {qrCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="p-2 bg-white border border-slate-200 rounded">
                    <QRCodeSVG
                      value={buildPackingSlipQrPayload(
                        activeSlip,
                        qrMode,
                        currency,
                        companyTitle,
                        detailCopyPreview === 'bale'
                      )}
                      size={112}
                      level="M"
                      fgColor="#0F172A"
                      bgColor="#FFFFFF"
                    />
                  </div>

                  <div className="arcline-segmented w-full grid grid-cols-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onChangeQrMode('details')}
                      className={`arcline-tab !px-2 !py-1 text-[11px] text-center ${
                        qrMode === 'details' ? 'arcline-tab-active' : ''
                      }`}
                    >
                      Slip Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeQrMode('link')}
                      className={`arcline-tab !px-2 !py-1 text-[11px] text-center ${
                        qrMode === 'link' ? 'arcline-tab-active' : ''
                      }`}
                    >
                      Portal Link
                    </button>
                  </div>

                  <div className="text-[10px] font-mono text-slate-500 text-center truncate w-full">
                    {activeSlip.serialNumber}
                    {activeSlip.partySerialNumber
                      ? ` · ${activeSlip.partySerialNumber}`
                      : ''}
                  </div>
                </div>
              </div>

              {(activeSlip.baleCount > 0 || activeSlip.lrNumber) && (
                <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600">
                  {activeSlip.baleCount > 0 && (
                    <span>
                      <strong className="text-slate-700">Bales Packed:</strong>{' '}
                      <span className="font-mono">{activeSlip.baleCount}</span>
                    </span>
                  )}
                  {activeSlip.lrNumber && (
                    <span>
                      <strong className="text-slate-700">LR / Bilty #:</strong>{' '}
                      <span className="font-mono">{activeSlip.lrNumber}</span>
                    </span>
                  )}
                </div>
              )}

              {/* 3 Bale Packing Slip Stakeholders Panel (Party, Supervisor, Manager) */}
              <div className="border border-[#C6D2E6] rounded-md overflow-hidden bg-white">
                <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-3.5 h-3.5 text-[#C8102E]" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#14204A]">
                      Packing Slip Stakeholders (3 Roles)
                    </span>
                    {(activeSlip.taggedStakeholders || []).length > 0 && (
                      <span className="text-[11px] font-mono text-[#5C6B8A]">
                        · Tagged:{' '}
                        {(activeSlip.taggedStakeholders || [])
                          .map((st) => `@${st}`)
                          .join(', ')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canManage && onUpdatePackingSlipStakeholders && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingStakeholderInline((prev) => !prev)
                        }
                        className="btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <Edit3 className="w-3 h-3 text-[#5C6B8A]" />
                        {editingStakeholderInline
                          ? 'Cancel Edit'
                          : 'Assign Supervisor / Manager'}
                      </button>
                    )}
                    {onCopyStakeholderNotice && (
                      <button
                        type="button"
                        onClick={() =>
                          onCopyStakeholderNotice(
                            activeSlip,
                            (activeSlip.taggedStakeholders || []).length > 0
                              ? activeSlip.taggedStakeholders || []
                              : [...PACKING_SLIP_STAKEHOLDERS]
                          )
                        }
                        className="btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <Copy className="w-3 h-3 text-[#C8102E]" />
                        Copy WhatsApp Notice
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#D8E0EE]">
                  {PACKING_SLIP_STAKEHOLDERS.map((stakeholder, idx) => {
                    const meta = PACKING_SLIP_STAKEHOLDER_META[stakeholder];
                    const isTagged = (
                      activeSlip.taggedStakeholders || []
                    ).includes(stakeholder);
                    const assignedValue =
                      stakeholder === 'Party'
                        ? activeSlip.partyName +
                          (activeSlip.partyCode
                            ? ` (${activeSlip.partyCode})`
                            : '')
                        : stakeholder === 'Supervisor'
                        ? activeSlip.packingSupervisor || ''
                        : activeSlip.billingManager || '';

                    return (
                      <div key={stakeholder} className="relative bg-white">
                        <div className={`h-[3px] w-full ${meta.accentBarClass}`} />
                        <div className="p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[10px] text-[#5C6B8A]">
                                  0{idx + 1}
                                </span>
                                <span className="text-xs font-semibold text-[#14204A]">
                                  {meta.label}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                {meta.responsibility}
                              </div>
                            </div>
                            {canManage && onUpdatePackingSlipStakeholders ? (
                              <button
                                type="button"
                                disabled={savingStakeholderQuick}
                                onClick={() =>
                                  handleQuickToggleSlipStakeholder(
                                    activeSlip,
                                    stakeholder
                                  )
                                }
                                title={
                                  isTagged
                                    ? `Remove @${stakeholder} tag`
                                    : `Tag @${stakeholder} for communication`
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-mono font-medium transition-colors shrink-0 ${
                                  isTagged
                                    ? meta.activeBtnClass
                                    : 'border-[#C6D2E6] bg-white text-[#44537A] hover:bg-[#F4F6FA]'
                                }`}
                              >
                                <Tag className="w-2.5 h-2.5" />
                                {isTagged ? `Tagged` : `Tag`}
                              </button>
                            ) : (
                              isTagged && (
                                <span
                                  className={`font-mono text-[10px] font-semibold shrink-0 ${meta.textClass}`}
                                >
                                  @{meta.shortLabel}
                                </span>
                              )
                            )}
                          </div>

                          {editingStakeholderInline &&
                          canManage &&
                          stakeholder !== 'Party' ? (
                            <div className="pt-0.5">
                              <input
                                type="text"
                                list={
                                  stakeholder === 'Supervisor'
                                    ? 'packing-supervisors-inline-list'
                                    : 'packing-managers-inline-list'
                                }
                                maxLength={120}
                                value={
                                  stakeholder === 'Supervisor'
                                    ? inlineSupervisor
                                    : inlineManager
                                }
                                onChange={(e) =>
                                  stakeholder === 'Supervisor'
                                    ? setInlineSupervisor(e.target.value)
                                    : setInlineManager(e.target.value)
                                }
                                placeholder={
                                  stakeholder === 'Supervisor'
                                    ? 'Select or enter Supervisor...'
                                    : 'Select or enter Billing Manager...'
                                }
                                className="arcline-input w-full px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          ) : (
                            <div className="text-xs font-medium text-[#14204A] truncate">
                              {assignedValue || (
                                <span className="text-[#8A96B3] font-normal italic">
                                  Not assigned yet
                                </span>
                              )}
                            </div>
                          )}

                          {stakeholder === 'Party' &&
                            activeSlip.portalEnabled &&
                            activeSlip.partyPortalGmail && (
                              <div className="text-[10px] font-mono text-[#5C6B8A] truncate">
                                Portal: {activeSlip.partyPortalGmail}
                              </div>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {editingStakeholderInline && canManage && (
                  <div className="px-4 py-2.5 bg-[#F4F6FA] border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                    <datalist id="packing-supervisors-inline-list">
                      {(masterSupervisors || []).map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                    <datalist id="packing-managers-inline-list">
                      {(masterManagers || []).map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineSupervisor(activeSlip.packingSupervisor || '');
                        setInlineManager(activeSlip.billingManager || '');
                        setEditingStakeholderInline(false);
                      }}
                      className="btn-secondary px-3 py-1 text-[11px]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingStakeholderQuick}
                      onClick={() => handleSaveInlineStakeholders(activeSlip)}
                      className="btn-primary px-3 py-1 text-[11px]"
                    >
                      {savingStakeholderQuick ? 'Saving...' : 'Save Stakeholders'}
                    </button>
                  </div>
                )}
              </div>

              {/* Packing Slip Item Table (Copy 1 hides Rate/Total; Copy 2 shows all 7 columns) */}
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F4F6FA] border-b border-slate-200 text-[11px] font-medium text-slate-600">
                        <th className="py-2.5 px-3 w-12">SR</th>
                        <th className="py-2.5 px-3">Quality Name</th>
                        <th className="py-2.5 px-3">Item Description</th>
                        <th className="py-2.5 px-3 text-right">Quantity</th>
                        <th className="py-2.5 px-3">Unit</th>
                        {detailCopyPreview === 'billing' && (
                          <>
                            <th className="py-2.5 px-3 text-right">Rate</th>
                            <th className="py-2.5 px-3 text-right">Total</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeSlip.items.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-2.5 px-3 font-mono text-slate-500">
                            {row.sr || idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {row.qualityName && onOpenItemProfile ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenItemProfile({ itemName: row.qualityName });
                                }}
                                title={`Open ${row.qualityName} item profile`}
                                className="font-medium text-slate-900 hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                              >
                                {row.qualityName}
                              </button>
                            ) : (
                              row.qualityName
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {row.itemDescription || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                            {row.quantity.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{row.unit}</td>
                          {detailCopyPreview === 'billing' && (
                            <>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                                {formatMoney(row.rate, currency)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                                {formatMoney(row.total, currency)}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#F4F6FA] border-t border-slate-200 font-semibold text-slate-900">
                        <td colSpan={3} className="py-2.5 px-3 text-right">
                          Total Quantity
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {activeSlip.totalQuantity.toLocaleString('en-IN')}
                        </td>
                        {detailCopyPreview === 'bale' ? (
                          <td className="py-2.5 px-3 text-slate-500 font-normal">
                            ({activeSlip.items.length}{' '}
                            {activeSlip.items.length === 1 ? 'item' : 'items'})
                          </td>
                        ) : (
                          <>
                            <td className="py-2.5 px-3" />
                            <td className="py-2.5 px-3 text-right text-slate-500 font-normal">
                              Grand Total
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-700">
                              {formatMoney(activeSlip.grandTotal, currency)}
                            </td>
                          </>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Saved Order Allocation & Settlement Breakdown */}
              {(() => {
                const activeSlipAllocs = allocationsBySlipId.get(activeSlip.id) || [];
                if (activeSlipAllocs.length === 0) return null;
                return (
                  <div className="border border-[#D8E0EE] rounded-md overflow-hidden bg-white">
                    <div className="px-3.5 py-2.5 bg-[#F4F6FA] border-b border-[#D8E0EE] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
                        <Layers className="w-3.5 h-3.5 text-[#C8102E]" />
                        <span>Sales Order Allocation &amp; Settlement Ledger</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#5C6B8A]">
                        {activeSlipAllocs.length}{' '}
                        {activeSlipAllocs.length === 1 ? 'allocation' : 'allocations'}
                        {Number(activeSlip.unallocatedQty || 0) > 0 && (
                          <span className="text-amber-700 font-medium">
                            {' '}· {Number(activeSlip.unallocatedQty).toLocaleString('en-IN')} unallocated excess
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A] bg-[#F8FAFD]">
                            <th className="py-2 px-3">Quality</th>
                            <th className="py-2 px-3">Target Sales Order</th>
                            <th className="py-2 px-3 text-right">Allocated Qty</th>
                            <th className="py-2 px-3 text-right">Bales</th>
                            <th className="py-2 px-3">Mode</th>
                            <th className="py-2 px-3 text-right">Settlement</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8EEF7]">
                          {activeSlipAllocs.map((alloc) => (
                            <tr key={alloc.id}>
                              <td className="py-2 px-3 font-medium text-[#14204A]">
                                {alloc.qualityName && onOpenItemProfile ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenItemProfile({ itemName: alloc.qualityName });
                                    }}
                                    title={`Open ${alloc.qualityName} item profile`}
                                    className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                  >
                                    {alloc.qualityName}
                                  </button>
                                ) : (
                                  alloc.qualityName
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono">
                                {alloc.orderId ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedSlipId(null);
                                      onOpenOrder(alloc.orderId);
                                    }}
                                    className="inline-flex items-center gap-1 text-[#C8102E] hover:underline"
                                  >
                                    {alloc.orderNumber || alloc.orderId}
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <span className="text-amber-700 font-sans">
                                    Unallocated Surplus
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-[#14204A]">
                                {Number(alloc.allocatedQty).toLocaleString('en-IN')} {alloc.unit}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-[#44537A]">
                                {Number(alloc.allocatedBales) > 0
                                  ? Number(alloc.allocatedBales).toLocaleString('en-IN')
                                  : '—'}
                              </td>
                              <td className="py-2 px-3 text-[11px] text-[#44537A] whitespace-nowrap">
                                {formatAllocationModeLabel(alloc.allocationMode)}
                              </td>
                              <td className="py-2 px-3 text-right text-[11px] font-medium">
                                {alloc.settlementEffect === 'settled' ? (
                                  <span className="text-emerald-700">Settled (100%)</span>
                                ) : alloc.settlementEffect === 'tolerance_settled' ? (
                                  <span className="text-teal-700">Auto-Settled (±5%)</span>
                                ) : alloc.settlementEffect === 'unallocated_excess' ? (
                                  <span className="text-amber-700">Unallocated Excess</span>
                                ) : (
                                  <span className="text-[#44537A]">Partial Dispatch</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {activeSlip.remarks && (
                <div className="p-3 bg-[#F4F6FA] border border-slate-200 rounded-md text-slate-700">
                  <strong className="text-slate-800">Remarks:</strong> {activeSlip.remarks}
                </div>
              )}

              {/* Stakeholder Communication & Tagging Thread */}
              {onAppendPackingSlipMessage && (
                <div className="border border-[#C6D2E6] rounded-md overflow-visible bg-white">
                  <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E0EE] rounded-t-md flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-[#C8102E]" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#14204A]">
                        Stakeholder Communication Log
                      </span>
                      <span className="font-mono text-[11px] text-[#5C6B8A]">
                        ({(activeSlip.stakeholderMessages || []).length})
                      </span>
                    </div>
                    <span className="text-[11px] text-[#5C6B8A]">
                      Tag Party, Supervisor, or Manager on updates for clearer coordination
                    </span>
                  </div>

                  {/* Message History */}
                  <div className="divide-y divide-[#E8EEF7] max-h-56 overflow-y-auto">
                    {(activeSlip.stakeholderMessages || []).length === 0 ? (
                      <div className="px-4 py-4 text-xs text-[#5C6B8A]">
                        No stakeholder notes yet. Tag{' '}
                        <span className="font-mono text-[#1D4ED8]">@Party</span>,{' '}
                        <span className="font-mono text-[#C8102E]">@Supervisor</span>, or{' '}
                        <span className="font-mono text-[#047857]">@Manager</span> below to coordinate packing or billing.
                      </div>
                    ) : (
                      (activeSlip.stakeholderMessages || []).map((msg) => (
                        <div key={msg.id} className="px-4 py-3 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="font-semibold text-[#14204A]">
                                {msg.sender}
                              </span>
                              {msg.senderUsername && (
                                <span className="font-mono text-[10px] font-medium text-[#A51931]">
                                  @{msg.senderUsername}
                                </span>
                              )}
                              <span className="text-[#8A96B3]">·</span>
                              <span className="text-[#5C6B8A]">
                                {ROLE_LABELS[msg.senderRole] || msg.senderRole}
                              </span>
                              {msg.taggedStakeholders &&
                                msg.taggedStakeholders.length > 0 && (
                                  <>
                                    <span className="text-[#8A96B3]">→</span>
                                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px]">
                                      {msg.taggedStakeholders.map((st, idx) => (
                                        <React.Fragment key={st}>
                                          {idx > 0 && (
                                            <span className="text-[#8A96B3]">
                                              ·
                                            </span>
                                          )}
                                          <span
                                            className={`font-semibold ${PACKING_SLIP_STAKEHOLDER_META[st].textClass}`}
                                          >
                                            @{st}
                                          </span>
                                        </React.Fragment>
                                      ))}
                                    </span>
                                  </>
                                )}
                            </div>
                            <span className="font-mono text-[10px] text-[#5C6B8A]">
                              {formatIstTimestamp(msg.sentAtIso || msg.time, msg.time)}
                            </span>
                          </div>
                          <p className="text-xs text-[#2D3B63] leading-relaxed whitespace-pre-wrap">
                            <MentionText
                              text={msg.text}
                              participants={mentionParticipants}
                            />
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Message Composer (Staff Only) vs. Tawk.to Live Support (Client Portals) */}
                  {!perms.isStaff ? (
                    <div className="p-3.5 bg-[#F8FAFD] border-t border-[#D8E0EE] rounded-b-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-[#14204A]">
                          Live Support for {activeSlip.serialNumber}
                        </div>
                        <p className="text-[11px] text-[#5C6B8A]">
                          {tawkLiveSupportEnabled
                            ? 'Questions about packing, bales, or billing for this slip are handled directly in Live Support.'
                            : 'Live Support is currently offline. Please contact our dispatch desk directly.'}
                        </p>
                      </div>
                      {tawkLiveSupportEnabled && onOpenLiveSupport && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLiveSupport({
                              entityType: 'packing_slip',
                              reference: activeSlip.serialNumber,
                              partyName: activeSlip.partyName,
                              status: activeSlip.orderNumber
                                ? `Order ${activeSlip.orderNumber}`
                                : 'Packing Slip',
                              summary: `Packing Slip ${activeSlip.serialNumber} · ${activeSlip.partyName}`,
                            })
                          }
                          className="btn-primary px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Chat on Live Support</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => handleSendStakeholderComm(e, activeSlip)}
                      className="p-3.5 bg-[#F4F6FA] border-t border-[#D8E0EE] rounded-b-md space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-medium text-[#44537A]">
                          Tag for communication:
                        </span>
                        {PACKING_SLIP_STAKEHOLDERS.map((stakeholder) => {
                          const meta = PACKING_SLIP_STAKEHOLDER_META[stakeholder];
                          const selected = commTags.includes(stakeholder);
                          const personLabel =
                            stakeholder === 'Party'
                              ? activeSlip.partyName
                              : stakeholder === 'Supervisor'
                              ? activeSlip.packingSupervisor
                              : activeSlip.billingManager;
                          return (
                            <button
                              key={stakeholder}
                              type="button"
                              onClick={() => toggleCommStakeholderTag(stakeholder)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium transition-colors ${
                                selected
                                  ? meta.activeBtnClass
                                  : 'border-[#C6D2E6] bg-white text-[#44537A] hover:bg-[#F3F1EB]'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  selected ? meta.dotClass : 'bg-[#8A96B3]'
                                }`}
                              />
                              <span>@{stakeholder}</span>
                              {personLabel && (
                                <span className="text-[10px] opacity-75 max-w-[110px] truncate">
                                  ({personLabel})
                                </span>
                              )}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            setCommTags((prev) =>
                              prev.length === PACKING_SLIP_STAKEHOLDERS.length
                                ? []
                                : [...PACKING_SLIP_STAKEHOLDERS]
                            )
                          }
                          className="text-[11px] font-mono text-[#5C6B8A] hover:text-[#14204A] underline ml-auto"
                        >
                          {commTags.length === PACKING_SLIP_STAKEHOLDERS.length
                            ? 'Clear tags'
                            : 'Tag all 3'}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <MentionInput
                          maxLength={500}
                          value={commText}
                          onChange={setCommText}
                          participants={mentionParticipants}
                          ariaLabel="Packing slip stakeholder message"
                          placeholder={
                            commTags.length > 0
                              ? `Write update for ${commTags
                                  .map((t) => `@${t}`)
                                  .join(', ')}… type @ to mention anyone`
                              : 'Write a bale packing or billing update… type @ to mention anyone'
                          }
                          className="arcline-input px-3 py-2 text-xs bg-white"
                        />
                        <button
                          type="submit"
                          disabled={sendingComm || !commText.trim()}
                          className="btn-primary px-3.5 py-2 text-xs shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {sendingComm ? 'Sending...' : 'Send'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Designated Bale Movement Trail at Bottom of Bale Chalan Preview */}
              {(() => {
                const trailInfo = getPackingSlipDeliveryInfo(
                  activeSlip,
                  baleMovements
                );
                const sortedTrail = [...trailInfo.linkedBales].sort((a, b) => {
                  const dateDiff = (a.movementDate || '').localeCompare(
                    b.movementDate || ''
                  );
                  if (dateDiff !== 0) return dateDiff;
                  return (a.movementTime || '').localeCompare(
                    b.movementTime || ''
                  );
                });
                const highestIdx = sortedTrail.reduce(
                  (max, bm) => Math.max(max, getBaleMovementStageIndex(bm.status)),
                  -1
                );

                return (
                  <div className="border border-[#C6D2E6] rounded-lg overflow-hidden bg-white">
                    <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-[#C8102E]" />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#14204A]">
                          Bale Movement Trail
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-medium ${trailInfo.textClass}`}
                      >
                        {trailInfo.label}
                      </span>
                    </div>

                    {/* 3-Stage Milestone Checkpoints */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-[#D8E0EE] divide-y sm:divide-y-0 sm:divide-x divide-[#D8E0EE]">
                      {BALE_MOVEMENT_STATUSES.map((stage, idx) => {
                        const reached = highestIdx >= idx;
                        return (
                          <div
                            key={stage}
                            className={`px-3 py-2 flex items-center gap-2 text-[11px] ${
                              reached
                                ? 'bg-[#F6F9FE] text-[#14204A] font-medium'
                                : 'text-[#8792A4]'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-mono shrink-0 ${
                                reached
                                  ? 'bg-[#1B2A5E] text-white'
                                  : 'border border-[#C6D2E6] text-[#8A96B3]'
                              }`}
                            >
                              {reached ? '✓' : idx + 1}
                            </span>
                            <span className="truncate">{stage}</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Chronological Bale Movement Trail Table */}
                    {sortedTrail.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                              <th className="py-2 px-3">Bale No.</th>
                              <th className="py-2 px-3">Date &amp; Time</th>
                              <th className="py-2 px-3">Transport &amp; LR</th>
                              <th className="py-2 px-3">Carrier</th>
                              <th className="py-2 px-3">Supervisor</th>
                              {detailCopyPreview === 'billing' && (
                                <th className="py-2 px-3">Invoice #</th>
                              )}
                              <th className="py-2 px-3 text-right">Stage</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F3F7]">
                            {sortedTrail.map((bm) => {
                              const normStage = normalizeBaleMovementStatus(bm.status);
                              return (
                              <tr key={bm.id}>
                                <td className="py-2 px-3 font-mono font-semibold text-[#14204A] whitespace-nowrap">
                                  {bm.baleNumber}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-[#44537A] whitespace-nowrap">
                                  {bm.movementDate}
                                  {bm.movementTime ? ` · ${bm.movementTime}` : ''}
                                </td>
                                <td className="py-2 px-3 text-[#2D3B63]">
                                  <div>{bm.transport || '—'}</div>
                                  {bm.lrNumber && (
                                    <div className="text-[10px] font-mono text-emerald-700 mt-0.5">
                                      LR: {bm.lrNumber}
                                      {bm.lrDate ? ` · ${bm.lrDate}` : ''}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-[#2D3B63]">
                                  {bm.carrier || '—'}
                                </td>
                                <td className="py-2 px-3 text-[#2D3B63]">
                                  {bm.supervisor || '—'}
                                </td>
                                {detailCopyPreview === 'billing' && (
                                  <td className="py-2 px-3 font-mono text-[#2D3B63]">
                                    {bm.invoiceNumber || '—'}
                                  </td>
                                )}
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1.5 font-medium">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${getBaleMovementStatusDotClass(
                                        normStage
                                      )}`}
                                    />
                                    <span
                                      className={getBaleMovementStatusTextClass(
                                        normStage
                                      )}
                                    >
                                      {normStage}
                                    </span>
                                  </span>
                                </td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#5C6B8A]">
                        <span>
                          No bale movement logged yet. Printed Bale Chalan includes designated floor handover rows at the bottom.
                        </span>
                        {canManage && onLogBaleForSlip && (
                          <button
                            type="button"
                            onClick={() => {
                              const target = activeSlip;
                              setSelectedSlipId(null);
                              onLogBaleForSlip(target);
                            }}
                            className="btn-secondary px-2.5 py-1 text-xs shrink-0"
                          >
                            <Truck className="w-3.5 h-3.5 text-emerald-600" />
                            Log Bale Dispatch
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {canDelete && (
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex items-center gap-1.5 text-xs text-rose-600 hover:underline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete packing slip
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-rose-700 font-medium">
                        Delete {activeSlip.serialNumber}?
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeletePackingSlip(activeSlip);
                          setSelectedSlipId(null);
                          setConfirmDelete(false);
                        }}
                        className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded font-medium"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-2.5 py-1 border border-slate-300 rounded text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Packing Slip Modal */}
      {editorOpen && canManage && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorOpen(false);
          }}
        >
          <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[94vh] flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingSlip
                    ? `Edit Packing Slip (${editingSlip.serialNumber})`
                    : 'New Packing Slip'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {editingSlip
                    ? `Serial ${editingSlip.serialNumber}${
                        editingSlip.partySerialNumber
                          ? ` · Party Seq ${editingSlip.partySerialNumber}`
                          : ''
                      }`
                    : `Auto-serial ${nextAutoSerial} · Party seq ${nextPartyAutoSerial}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close packing slip editor"
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveSlip}
              className="flex-1 overflow-y-auto p-6 space-y-5 text-xs"
            >
              {formError && (
                <div className="px-3 py-2 rounded-md border border-rose-200 bg-rose-50 text-rose-700">
                  {formError}
                </div>
              )}

              {/* Quick Auto-Fill From Existing Sales Order */}
              {!editingSlip && orders.length > 0 && (
                <div className="p-3.5 bg-[#F4F6FA] border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-800">
                      Auto-fill from Sales Order (Optional)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Import Party, Order Number, Transport, Booking Station, and all line items in one click.
                    </div>
                  </div>
                  <select
                    value={linkedOrderId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setLinkedOrderId(nextId);
                      const found = orders.find((o) => o.id === nextId);
                      if (found) applyOrderToForm(found);
                    }}
                    className="px-3 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900 font-mono min-w-[240px]"
                  >
                    <option value="">-- Select Sales Order to import --</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.globalOrderNumber} ({o.partyOrderNumber}) · {o.partyName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Essential Packing Slip Header Fields (Date, Global Serial, Partywise Seq, Party) */}
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      1. Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      2. Global Serial #
                    </label>
                    <input
                      type="text"
                      maxLength={30}
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      placeholder={`Auto (${nextAutoSerial})`}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Partywise Seq #
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={partySerialNumber}
                      onChange={(e) => setPartySerialNumber(e.target.value)}
                      placeholder={`Auto (${nextPartyAutoSerial})`}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      3. Party Name *
                    </label>
                    <select
                      required
                      value={partyId}
                      onChange={(e) => handlePartySelect(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      <option value="">Select Party...</option>
                      {parties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {getPartyDisplayName(p)} ({p.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div ref={orderPickerRef} className="relative">
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <label className="block font-medium text-slate-700">
                        4. Order Number
                      </label>
                      {linkedOrderId ? (
                        <span className="text-[10px] font-medium text-emerald-700">
                          SO Linked
                        </span>
                      ) : partySalesOrders.length > 0 ? (
                        <span className="text-[10px] font-medium text-[#C8102E]">
                          {openPartyOrderCount > 0
                            ? `${openPartyOrderCount} open SO${openPartyOrderCount === 1 ? '' : 's'}`
                            : `${partySalesOrders.length} party SO${partySalesOrders.length === 1 ? '' : 's'}`}
                        </span>
                      ) : null}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        maxLength={60}
                        value={orderNumber}
                        onFocus={() => setOrderDropdownOpen(true)}
                        onChange={(e) => handleOrderNumberInputChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setOrderDropdownOpen(false);
                        }}
                        placeholder={
                          partySalesOrders.length > 0
                            ? 'Select or search Party SO#...'
                            : 'e.g. SO-1003 / FAB-01'
                        }
                        autoComplete="off"
                        className="w-full pl-3 pr-14 py-2 border border-slate-300 rounded-md font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                        {orderNumber && (
                          <button
                            type="button"
                            onClick={() => {
                              setOrderNumber('');
                              setLinkedOrderId('');
                              setOrderDropdownOpen(true);
                            }}
                            title="Clear order number"
                            aria-label="Clear order number"
                            className="p-1 text-slate-400 hover:text-slate-700 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setOrderDropdownOpen((prev) => !prev)}
                          title="Show party sales orders"
                          aria-label="Toggle party sales orders dropdown"
                          className="p-1 text-slate-400 hover:text-slate-700 rounded"
                        >
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${
                              orderDropdownOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {orderDropdownOpen && (
                      <div className="absolute left-0 right-0 mt-1 bg-white border border-[#C6D2E6] rounded-lg shadow-lg z-30 max-h-60 overflow-y-auto py-1">
                        {filteredOrderSuggestions.length > 0 ? (
                          <>
                            <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-[#5C6B8A] border-b border-[#F1F3F7]">
                              {selectedEditorParty
                                ? `${getPartyDisplayName(selectedEditorParty)} Sales Orders`
                                : 'Sales Orders'}
                            </div>
                            {filteredOrderSuggestions.map((o) => {
                              const isSelected = linkedOrderId === o.id;
                              const balDue = Math.max(
                                0,
                                (o.totalOrderedQty || 0) - (o.totalDispatchedQty || 0)
                              );
                              const statusTone =
                                o.status === 'Closed'
                                  ? 'text-emerald-700'
                                  : o.status === 'Cancelled'
                                  ? 'text-rose-600'
                                  : o.status === 'Partially Shipped' ||
                                    o.status === 'Ready to Close'
                                  ? 'text-[#C8102E]'
                                  : 'text-amber-700';

                              return (
                                <button
                                  key={o.id}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleSelectOrderSuggestion(o);
                                  }}
                                  className={`w-full px-3 py-2 text-left hover:bg-[#F4F7FD] transition-colors flex items-start justify-between gap-2 ${
                                    isSelected ? 'bg-[#FDF2F4]' : ''
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-mono font-semibold text-[#14204A] truncate">
                                        {o.globalOrderNumber} / {o.partyOrderNumber}
                                      </span>
                                      {isSelected && (
                                        <Check className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                                      )}
                                    </div>
                                    <div className="text-[11px] text-[#5C6B8A] mt-0.5 truncate">
                                      <span className="font-mono">{o.orderDate}</span>
                                      {' · '}
                                      {balDue > 0
                                        ? `Bal: ${balDue.toLocaleString('en-IN')}`
                                        : 'Fully dispatched'}
                                      {o.transport ? ` · ${o.transport}` : ''}
                                    </div>
                                  </div>
                                  <span
                                    className={`text-[10px] font-medium shrink-0 mt-0.5 ${statusTone}`}
                                  >
                                    {o.status}
                                  </span>
                                </button>
                              );
                            })}
                          </>
                        ) : (
                          <div className="px-3 py-2.5 text-[11px] text-[#5C6B8A]">
                            {partySalesOrders.length === 0
                              ? 'No Sales Orders found for this party — type a custom order number.'
                              : 'No matching Sales Order — press Tab to use custom order number.'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      5. Transport
                    </label>
                    <input
                      type="text"
                      list="packing-transporters-list"
                      maxLength={100}
                      value={transport}
                      onChange={(e) => setTransport(e.target.value)}
                      placeholder="e.g. VRL Logistics Ltd"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                    <datalist id="packing-transporters-list">
                      {Array.from(
                        new Set([
                          ...(transport.trim() ? [transport.trim()] : []),
                          ...(selectedEditorParty?.preferredTransport?.trim()
                            ? [selectedEditorParty.preferredTransport.trim()]
                            : []),
                          ...(masterTransports || []),
                          ...TRANSPORTERS,
                        ])
                      ).map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      6. Booking Station
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={bookingStation}
                      onChange={(e) => setBookingStation(e.target.value)}
                      placeholder="e.g. Mumbai Bhiwandi Hub"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              {/* 3 Bale Packing Slip Stakeholders (Party, Supervisor, Manager) */}
              <div className="p-4 bg-[#F4F6FA] border border-[#D8E0EE] rounded-md space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#14204A] flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#C8102E]" />
                      Bale Packing Slip Stakeholders (3 Roles)
                    </div>
                    <div className="text-[11px] text-[#5C6B8A]">
                      Assign the Packing Supervisor &amp; Billing Manager, and tag any of the 3 stakeholders for active communication.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {PACKING_SLIP_STAKEHOLDERS.map((stakeholder) => {
                      const meta = PACKING_SLIP_STAKEHOLDER_META[stakeholder];
                      const isTagged = taggedStakeholders.includes(stakeholder);
                      return (
                        <button
                          key={stakeholder}
                          type="button"
                          onClick={() => toggleFormStakeholderTag(stakeholder)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-mono font-medium transition-colors ${
                            isTagged
                              ? meta.activeBtnClass
                              : 'border-[#C6D2E6] bg-white text-[#44537A] hover:bg-[#F3F1EB]'
                          }`}
                        >
                          <Tag className="w-3 h-3" />
                          @{stakeholder}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-white border border-[#D8E0EE] rounded overflow-hidden">
                    <div className="h-[3px] w-full bg-[#1D4ED8]" />
                    <div className="p-3 space-y-1">
                      <div className="text-[11px] font-semibold text-[#14204A]">
                        1. Party (Client)
                      </div>
                      <div className="text-[10px] text-[#5C6B8A]">
                        Client to whom the order belongs
                      </div>
                      <div className="pt-1 text-xs font-medium text-[#14204A] truncate">
                        {selectedEditorParty
                          ? `${getPartyDisplayName(selectedEditorParty)} (${selectedEditorParty.code})`
                          : 'Select Party above'}
                      </div>
                      {selectedEditorParty?.portalEnabled &&
                        selectedEditorParty?.portalGmail && (
                          <div className="text-[10px] font-mono text-[#5C6B8A] truncate">
                            {selectedEditorParty.portalGmail}
                          </div>
                        )}
                    </div>
                  </div>

                  <div className="bg-white border border-[#D8E0EE] rounded overflow-hidden">
                    <div className="h-[3px] w-full bg-[#C8102E]" />
                    <div className="p-3 space-y-1.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#14204A]">
                          2. Supervisor (Bale Packing)
                        </label>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Supervises bale packing &amp; floor handover
                        </div>
                      </div>
                      <input
                        type="text"
                        list="packing-supervisors-editor-list"
                        maxLength={120}
                        value={packingSupervisor}
                        onChange={(e) => setPackingSupervisor(e.target.value)}
                        placeholder="Select or type Supervisor..."
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs text-slate-900 focus:outline-none focus:border-amber-600"
                      />
                      <datalist id="packing-supervisors-editor-list">
                        {(masterSupervisors || []).map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div className="bg-white border border-[#D8E0EE] rounded overflow-hidden">
                    <div className="h-[3px] w-full bg-[#6f9954]" />
                    <div className="p-3 space-y-1.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#14204A]">
                          3. Manager (Backend Billing)
                        </label>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Handles backend GST billing &amp; invoicing
                        </div>
                      </div>
                      <input
                        type="text"
                        list="packing-managers-editor-list"
                        maxLength={120}
                        value={billingManager}
                        onChange={(e) => setBillingManager(e.target.value)}
                        placeholder="Select or type Billing Manager..."
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                      />
                      <datalist id="packing-managers-editor-list">
                        {(masterManagers || []).map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Packing Remarks */}
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Packing Remarks (Optional)
                </label>
                <input
                  type="text"
                  maxLength={600}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Folding / bale marking notes..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
                />
              </div>

              {/* Exact 7-Column Editable Packing Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-800">
                    Packing Slip Items
                  </span>
                  <button
                    type="button"
                    onClick={() => setRows((prev) => [...prev, makeEmptyRow()])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 border border-blue-200 rounded-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Row
                  </button>
                </div>

                <datalist id="packing-quality-catalog">
                  {items.map((it) => (
                    <option key={it.id} value={it.name} />
                  ))}
                </datalist>

                <div className="border border-slate-200 rounded-md overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[780px]">
                    <thead>
                      <tr className="bg-[#F4F6FA] border-b border-slate-200 text-[11px] font-medium text-slate-600">
                        <th className="py-2.5 px-2.5 w-10">SR</th>
                        <th className="py-2.5 px-2.5 w-[24%]">Quality Name</th>
                        <th className="py-2.5 px-2.5 w-[28%]">Item Description</th>
                        <th className="py-2.5 px-2.5 w-24 text-right">Quantity</th>
                        <th className="py-2.5 px-2.5 w-24">Unit</th>
                        <th className="py-2.5 px-2.5 w-24 text-right">Rate</th>
                        <th className="py-2.5 px-2.5 w-28 text-right">Total</th>
                        <th className="py-2.5 px-2 w-9" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row, idx) => {
                        const rowTotal =
                          Math.round(
                            (Math.max(0, Number(row.quantity) || 0) *
                              Math.max(0, Number(row.rate) || 0)) *
                              100
                          ) / 100;
                        return (
                          <tr key={idx}>
                            <td className="py-2 px-2.5 font-mono text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                list="packing-quality-catalog"
                                maxLength={140}
                                value={row.qualityName}
                                onChange={(e) =>
                                  updateRow(idx, { qualityName: e.target.value })
                                }
                                placeholder="e.g. 60s Cotton Poplin"
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-600"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                maxLength={240}
                                value={row.itemDescription}
                                onChange={(e) =>
                                  updateRow(idx, { itemDescription: e.target.value })
                                }
                                placeholder="Shade, GSM, bale/thaan details"
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-600"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={row.quantity}
                                onChange={(e) =>
                                  updateRow(idx, {
                                    quantity: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-600"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <select
                                value={row.unit}
                                onChange={(e) =>
                                  updateRow(idx, { unit: e.target.value })
                                }
                                className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
                              >
                                {UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={row.rate}
                                onChange={(e) =>
                                  updateRow(idx, {
                                    rate: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-right font-mono tabular-nums text-slate-900 focus:outline-none focus:border-blue-600"
                              />
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                              {formatMoney(rowTotal, currency)}
                            </td>
                            <td className="py-2 px-1.5 text-center">
                              {rows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRows((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  aria-label={`Remove row ${idx + 1}`}
                                  className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#F4F6FA] border-t border-slate-200 font-semibold">
                        <td colSpan={3} className="py-2.5 px-2.5 text-right text-slate-600">
                          Total Quantity
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-900">
                          {editorTotals.totalQuantity.toLocaleString('en-IN')}
                        </td>
                        <td colSpan={2} className="py-2.5 px-2.5 text-right text-slate-600">
                          Grand Total
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-blue-700">
                          {formatMoney(editorTotals.grandTotal, currency)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Live Order Allocation & Settlement Preview (FIFO / EDD / Priority / Highest Rate + Manual Override) */}
              {partyId && (
                <div className="border border-[#D8E0EE] rounded-md overflow-hidden bg-white">
                  <div className="px-3.5 py-2.5 bg-[#F4F6FA] border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
                        <Layers className="w-3.5 h-3.5 text-[#C8102E]" />
                        <span>Order Allocation &amp; Immediate Settlement Preview</span>
                      </div>
                      <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                        {allocationMode === 'manual'
                          ? 'Manual split active · assign exact quantities per open Sales Order line below'
                          : getDispatchStrategyMeta(allocationMode).description}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={allocationMode}
                        onChange={(e) =>
                          handleSelectAllocationStrategy(
                            e.target.value as PackingAllocationInputMode
                          )
                        }
                        aria-label="Select packing slip order allocation method"
                        title="Choose automatic allocation rule or Manual Override"
                        className="px-2.5 py-1.5 text-[11px] font-medium text-[#14204A] bg-white border border-[#C6D2E6] rounded focus:outline-none focus:border-[#C8102E]"
                      >
                        {DISPATCH_STRATEGIES.map((s) => (
                          <option key={s.value} value={s.value}>
                            Auto: {s.label}
                          </option>
                        ))}
                        <option
                          value="manual"
                          disabled={manualOrderLineOptions.length === 0}
                        >
                          Manual Override (Custom Split)
                        </option>
                      </select>
                      {allocationMode === 'manual' && (
                        <button
                          type="button"
                          onClick={handleResetToAutoStrategy}
                          title={`Reset to ${getDispatchStrategyMeta(lastAutoStrategy).autoLabel}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-[#44537A] hover:text-[#14204A] border border-[#D8E0EE] rounded bg-white whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset to {getDispatchStrategyMeta(lastAutoStrategy).shortLabel}
                        </button>
                      )}
                    </div>
                  </div>

                  {manualAllocationOverflowError && (
                    <div className="px-3.5 py-2 bg-rose-50 border-b border-rose-200 text-[11px] text-rose-700 font-medium">
                      {manualAllocationOverflowError}
                    </div>
                  )}

                  {allocationMode === 'manual' && (
                    <div className="p-3 bg-[#F8FAFD] border-b border-[#D8E0EE] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#2D3B63]">
                          Adjust manual allocation per packed row (total allocated cannot exceed packed qty):
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {previewSlipItems.map((it, itemIdx) => (
                            <button
                              key={itemIdx}
                              type="button"
                              onClick={() => handleAddManualSplit(itemIdx)}
                              disabled={manualOrderLineOptions.length === 0}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#C8102E] bg-white hover:bg-amber-50 border border-[#D8E0EE] rounded"
                            >
                              <Plus className="w-3 h-3" />
                              Split #{itemIdx + 1} ({it.qualityName.slice(0, 18)})
                            </button>
                          ))}
                        </div>
                      </div>

                      {manualAllocations.length === 0 ? (
                        <div className="text-[11px] text-[#5C6B8A] py-2">
                          No manual order splits added yet — packed quantity will be logged as Unallocated Excess unless you add a split above.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {manualAllocations.map((entry, mIdx) => {
                            const item = previewSlipItems[entry.packingItemIndex];
                            const selectedKey = `${entry.orderId}:${entry.orderLineIndex}`;
                            return (
                              <div
                                key={mIdx}
                                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white border border-[#D8E0EE] rounded px-2.5 py-1.5"
                              >
                                <div className="sm:col-span-3 text-[11px] font-medium text-[#14204A] truncate">
                                  #{entry.packingItemIndex + 1} · {item?.qualityName || 'Item'}{' '}
                                  <span className="font-mono text-[#5C6B8A]">
                                    ({item?.quantity || 0} {item?.unit || 'PAIRS'})
                                  </span>
                                </div>
                                <div className="sm:col-span-6">
                                  <select
                                    value={selectedKey}
                                    onChange={(e) => {
                                      const [nextOrderId, nextLineStr] = e.target.value.split(':');
                                      const nextLineIdx = Number(nextLineStr);
                                      setManualAllocations((prev) =>
                                        prev.map((row, i) =>
                                          i === mIdx
                                            ? {
                                                ...row,
                                                orderId: nextOrderId,
                                                orderLineIndex: nextLineIdx,
                                              }
                                            : row
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1 border border-slate-300 rounded text-[11px] bg-white text-slate-900"
                                  >
                                    {manualOrderLineOptions.map((opt) => (
                                      <option key={opt.key} value={opt.key}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="sm:col-span-2">
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={entry.allocatedQty}
                                    onChange={(e) => {
                                      const val = Math.max(0, Number(e.target.value) || 0);
                                      setManualAllocations((prev) =>
                                        prev.map((row, i) =>
                                          i === mIdx ? { ...row, allocatedQty: val } : row
                                        )
                                      );
                                    }}
                                    className="w-full px-2 py-1 border border-slate-300 rounded text-right font-mono tabular-nums text-[11px] text-slate-900"
                                  />
                                </div>
                                <div className="sm:col-span-1 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManualAllocations((prev) =>
                                        prev.filter((_, i) => i !== mIdx)
                                      )
                                    }
                                    aria-label="Remove manual allocation"
                                    className="p-1 text-slate-400 hover:text-rose-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {allocationPlan.rows.length === 0 ? (
                    <div className="px-3.5 py-4 text-xs text-[#5C6B8A]">
                      Enter packed item quantities above to preview automatic{' '}
                      {allocationMode === 'manual'
                        ? 'manual'
                        : getDispatchStrategyMeta(allocationMode).shortLabel}{' '}
                      order settlement.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                        <thead>
                          <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                            <th className="py-2 px-3">Packed Item</th>
                            <th className="py-2 px-3">Target Sales Order</th>
                            <th className="py-2 px-3 text-right">Pending Before</th>
                            <th className="py-2 px-3 text-right">Allocated</th>
                            <th className="py-2 px-3 text-right">Bales</th>
                            <th className="py-2 px-3 text-right">Balance After</th>
                            <th className="py-2 px-3 text-right">Settlement</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8EEF7]">
                          {allocationPlan.rows.map((aRow, idx) => (
                            <tr key={`${aRow.packingItemIndex}-${aRow.orderId}-${aRow.orderLineIndex}-${idx}`}>
                              <td className="py-2 px-3 text-[#14204A]">
                                <span className="font-mono text-[#5C6B8A] mr-1">
                                  #{aRow.packingItemIndex + 1}
                                </span>
                                <span className="font-medium">{aRow.qualityName}</span>
                              </td>
                              <td className="py-2 px-3">
                                {aRow.orderId ? (
                                  <div>
                                    <div>
                                      <span className="font-mono font-semibold text-[#14204A]">
                                        {aRow.orderNumber}
                                      </span>
                                      <span className="text-[11px] text-[#5C6B8A]">
                                        {' '}· {aRow.orderDate}
                                        {aRow.orderLineShade ? ` · ${aRow.orderLineShade}` : ''}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                                      {aRow.orderDueDate && (
                                        <span
                                          className={
                                            allocationMode === 'auto_edd'
                                              ? 'font-mono font-semibold text-[#14204A]'
                                              : 'font-mono'
                                          }
                                        >
                                          Due {aRow.orderDueDate}
                                        </span>
                                      )}
                                      {aRow.orderPriority &&
                                        (aRow.orderPriority !== 'Normal' ||
                                          allocationMode === 'auto_priority') && (
                                          <span
                                            className={
                                              aRow.orderPriority === 'VIP Dispatch'
                                                ? 'font-semibold text-[#A51931]'
                                                : aRow.orderPriority === 'Urgent'
                                                  ? 'font-semibold text-rose-700'
                                                  : 'text-[#5C6B8A]'
                                            }
                                          >
                                            {aRow.orderDueDate ? '· ' : ''}
                                            {aRow.orderPriority}
                                          </span>
                                        )}
                                      {Number(aRow.orderLineRate) > 0 && (
                                        <span
                                          className={
                                            allocationMode === 'auto_highest_rate'
                                              ? 'font-mono font-semibold text-[#14204A]'
                                              : 'font-mono'
                                          }
                                        >
                                          {aRow.orderDueDate ||
                                          (aRow.orderPriority &&
                                            (aRow.orderPriority !== 'Normal' ||
                                              allocationMode === 'auto_priority'))
                                            ? '· '
                                            : ''}
                                          {formatMoney(aRow.orderLineRate || 0, currency)}/{aRow.unit}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-amber-700 font-medium">
                                    No open balance remaining
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-[#44537A]">
                                {aRow.orderId
                                  ? `${aRow.pendingBefore.toLocaleString('en-IN')} ${aRow.unit}`
                                  : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-[#14204A]">
                                {aRow.allocatedQty.toLocaleString('en-IN')} {aRow.unit}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-[#44537A]">
                                {aRow.allocatedBales > 0
                                  ? aRow.allocatedBales.toLocaleString('en-IN')
                                  : '—'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-[#14204A]">
                                {aRow.orderId
                                  ? `${aRow.pendingAfter.toLocaleString('en-IN')} ${aRow.unit}`
                                  : '—'}
                              </td>
                              <td className="py-2 px-3 text-right text-[11px] font-medium whitespace-nowrap">
                                {aRow.carriedExcess && aRow.orderId && (
                                  <span className="text-[#C8102E] mr-1">Carried ·</span>
                                )}
                                {aRow.settlementEffect === 'settled' ? (
                                  <span className="text-emerald-700">Settled (100%)</span>
                                ) : aRow.settlementEffect === 'tolerance_settled' ? (
                                  <span className="text-teal-700">Auto-Settled (±5%)</span>
                                ) : aRow.settlementEffect === 'unallocated_excess' ? (
                                  <span className="text-amber-700">Unallocated Excess</span>
                                ) : (
                                  <span className="text-[#44537A]">Partial</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#F4F6FA] border-t border-[#D8E0EE] text-[11px]">
                            <td colSpan={3} className="py-2 px-3 text-[#44537A]">
                              Impacted Orders:{' '}
                              <span className="font-mono font-semibold text-[#14204A]">
                                {allocationPlan.impactedOrderIds.length}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#14204A]">
                              {allocationPlan.totalAllocatedQty.toLocaleString('en-IN')} allocated
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#44537A]">
                              {Number(baleCount || 0) > 0
                                ? `${Number(baleCount).toLocaleString('en-IN')} bales`
                                : '—'}
                            </td>
                            <td colSpan={2} className="py-2 px-3 text-right font-mono tabular-nums">
                              {allocationPlan.unallocatedQty > 0 ? (
                                <span className="text-amber-700 font-semibold">
                                  {allocationPlan.unallocatedQty.toLocaleString('en-IN')} unallocated excess
                                </span>
                              ) : (
                                <span className="text-emerald-700 font-medium">
                                  100% of packed qty allocated
                                </span>
                              )}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#D8E0EE]">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  {saving
                    ? 'Saving...'
                    : editingSlip
                    ? 'Update Packing Slip'
                    : 'Save Packing Slip'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
