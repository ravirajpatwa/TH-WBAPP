import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  Download,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  List,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  BALE_GODOWN_PRESETS,
  BALE_MOVEMENT_STATUSES,
  BaleMovement,
  BaleMovementStatus,
  CatalogItem,
  CreateBaleMovementInput,
  getBaleMovementStageIndex,
  getBaleMovementStatusDotClass,
  getBaleMovementStatusTextClass,
  getPartyDisplayName,
  getRolePermissions,
  normalizeBaleMovementStatus,
  PackingSlip,
  Party,
  SalesOrder,
  TRANSPORTERS,
  UserRole,
} from '../types';
import { BaleMovementSpreadsheet } from './BaleMovementSpreadsheet';
import { PackingSlipQrSearchPicker } from './PackingSlipQrSearchPicker';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';

export interface DaybookPrintPayload {
  dateLabel: string;
  movements: BaleMovement[];
  transportFilter?: string;
  supervisorFilter?: string;
}

export interface BaleStageUpdateDetails {
  transport?: string;
  lrNumber?: string;
  lrDate?: string;
}

interface BaleMovementViewProps {
  role: UserRole;
  companyTitle: string;
  movements: BaleMovement[];
  packingSlips: PackingSlip[];
  orders: SalesOrder[];
  parties: Party[];
  items: CatalogItem[];
  onCreateMovement: (input: CreateBaleMovementInput) => Promise<void>;
  onUpdateMovement: (
    movement: BaleMovement,
    input: CreateBaleMovementInput
  ) => Promise<void>;
  onQuickChangeStatus: (
    movement: BaleMovement,
    nextStatus: BaleMovementStatus,
    stageDetails?: BaleStageUpdateDetails
  ) => Promise<void>;
  onDeleteMovement: (movement: BaleMovement) => Promise<void>;
  onPrintDaybook: (
    payload: DaybookPrintPayload,
    action?: VoucherQuickAction
  ) => void;
  prefillSlip?: PackingSlip | null;
  onClearPrefillSlip?: () => void;
  initialSearch?: string;
  onClearInitialSearch?: () => void;
  masterTransports?: string[];
  masterCarriers?: string[];
  masterSupervisors?: string[];
  openNewSignal?: number;
  onClearOpenNewSignal?: () => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
}

type QuickFilterTab =
  | 'ALL'
  | 'IN_GODOWN'
  | 'TO_TRANSPORT'
  | 'LR_RECEIVED'
  | 'TODAY'
  | 'PENDING_INVOICE';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
}

function suggestNextBaleNumber(movements: BaleMovement[]): string {
  let maxNum = 1000;
  for (const m of movements) {
    const match = m.baleNumber.match(/(\d+)$/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (parsed > maxNum && parsed < 999999) {
        maxNum = parsed;
      }
    }
  }
  return `BL-${maxNum + 1}`;
}

export const BaleMovementView: React.FC<BaleMovementViewProps> = ({
  role,
  companyTitle,
  movements,
  packingSlips,
  orders,
  parties,
  items,
  onCreateMovement,
  onUpdateMovement,
  onQuickChangeStatus,
  onDeleteMovement,
  onPrintDaybook,
  prefillSlip,
  onClearPrefillSlip,
  initialSearch,
  onClearInitialSearch,
  masterTransports,
  masterCarriers,
  masterSupervisors,
  openNewSignal,
  onClearOpenNewSignal,
  onOpenPartyProfile,
  onOpenItemProfile,
}) => {
  const perms = getRolePermissions(role);
  const canManage = perms.canManageBaleMovements;
  const canDelete = perms.canDeleteBaleMovements;
  const todayIso = getTodayIso();

  // View Mode (Register vs Spreadsheet)
  const [viewMode, setViewMode] = useState<'register' | 'spreadsheet'>(() => {
    try {
      const saved = localStorage.getItem('bale_movement_view_mode_v1');
      return saved === 'spreadsheet' ? 'spreadsheet' : 'register';
    } catch {
      return 'register';
    }
  });

  function handleChangeViewMode(next: 'register' | 'spreadsheet') {
    setViewMode(next);
    try {
      localStorage.setItem('bale_movement_view_mode_v1', next);
    } catch {
      // ignore storage errors
    }
  }

  // Table Filters
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<QuickFilterTab>('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [godownFilter, setGodownFilter] = useState('ALL');
  const [transportFilter, setTransportFilter] = useState('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [openStatusId, setOpenStatusId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openStatusId) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        statusMenuRef.current &&
        !statusMenuRef.current.contains(e.target as Node)
      ) {
        setOpenStatusId(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenStatusId(null);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openStatusId]);

  // Quick stage progression prompt (when moving to "To Transport" or "LR Received" from table)
  const [stagePrompt, setStagePrompt] = useState<{
    movement: BaleMovement;
    targetStatus: 'To Transport' | 'LR Received';
    transport: string;
    lrNumber: string;
    lrDate: string;
    error: string | null;
  } | null>(null);
  const [savingStagePrompt, setSavingStagePrompt] = useState(false);

  async function handleSelectStatus(
    movement: BaleMovement,
    nextStatus: BaleMovementStatus
  ) {
    setOpenStatusId(null);
    const currentNorm = normalizeBaleMovementStatus(movement.status);
    if (currentNorm === nextStatus) return;

    if (nextStatus === 'To Transport' || nextStatus === 'LR Received') {
      setStagePrompt({
        movement,
        targetStatus: nextStatus,
        transport: movement.transport || '',
        lrNumber: movement.lrNumber || '',
        lrDate: movement.lrDate || movement.movementDate || getTodayIso(),
        error: null,
      });
      return;
    }

    setUpdatingStatusId(movement.id);
    try {
      await onQuickChangeStatus(movement, nextStatus);
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleConfirmStagePrompt(e: React.FormEvent) {
    e.preventDefault();
    if (!stagePrompt) return;

    const cleanTransport = stagePrompt.transport.trim();
    const cleanLrNumber = stagePrompt.lrNumber.trim();
    const cleanLrDate = stagePrompt.lrDate.trim();

    if (!cleanTransport) {
      setStagePrompt({
        ...stagePrompt,
        error: 'Please select or enter which transport this bale is going to.',
      });
      return;
    }

    if (stagePrompt.targetStatus === 'LR Received') {
      if (!cleanLrNumber) {
        setStagePrompt({
          ...stagePrompt,
          error: 'Please enter the LR No. before marking LR Received.',
        });
        return;
      }
      if (!cleanLrDate) {
        setStagePrompt({
          ...stagePrompt,
          error: 'Please select the LR Date.',
        });
        return;
      }
    }

    setSavingStagePrompt(true);
    setUpdatingStatusId(stagePrompt.movement.id);
    try {
      await onQuickChangeStatus(
        stagePrompt.movement,
        stagePrompt.targetStatus,
        stagePrompt.targetStatus === 'LR Received'
          ? {
              transport: cleanTransport,
              lrNumber: cleanLrNumber,
              lrDate: cleanLrDate,
            }
          : {
              transport: cleanTransport,
            }
      );
      setStagePrompt(null);
    } catch (err) {
      setStagePrompt({
        ...stagePrompt,
        error:
          err instanceof Error ? err.message : 'Unable to update movement stage.',
      });
    } finally {
      setSavingStagePrompt(false);
      setUpdatingStatusId(null);
    }
  }

  // Create / Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingMovement, setEditingMovement] = useState<BaleMovement | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [autoFetchedNote, setAutoFetchedNote] = useState<string | null>(null);
  const [availableSlipQualities, setAvailableSlipQualities] = useState<string[]>([]);

  // Form Fields
  const [selectedSlipId, setSelectedSlipId] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [baleNumber, setBaleNumber] = useState('');
  const [movementDate, setMovementDate] = useState(todayIso);
  const [movementTime, setMovementTime] = useState(getCurrentTimeHHMM());
  const [quality, setQuality] = useState('');
  const [godown, setGodown] = useState('');
  const [transport, setTransport] = useState('');
  const [lrNumber, setLrNumber] = useState('');
  const [lrDate, setLrDate] = useState(todayIso);
  const [carrier, setCarrier] = useState('');
  const [supervisor, setSupervisor] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [packingSlipNumber, setPackingSlipNumber] = useState('');
  const [status, setStatus] = useState<BaleMovementStatus>('In Godown');
  const [remarks, setRemarks] = useState('');

  // Daybook Report Modal
  const [daybookOpen, setDaybookOpen] = useState(false);
  const [daybookMode, setDaybookMode] = useState<'single' | 'range'>('single');
  const [daybookDate, setDaybookDate] = useState(() => {
    const hasToday = movements.some((m) => m.movementDate === todayIso);
    return hasToday ? todayIso : movements[0]?.movementDate || todayIso;
  });
  const [daybookFromDate, setDaybookFromDate] = useState(() => {
    const earliest = movements[movements.length - 1]?.movementDate || todayIso;
    return earliest;
  });
  const [daybookToDate, setDaybookToDate] = useState(todayIso);
  const [daybookTransport, setDaybookTransport] = useState('ALL');
  const [daybookSupervisor, setDaybookSupervisor] = useState('ALL');

  // Unique dropdown / autocomplete helpers (merged with Masters directory)
  const allTransports = useMemo(() => {
    const set = new Set<string>(TRANSPORTERS);
    (masterTransports || []).forEach((t) => t && set.add(t));
    movements.forEach((m) => m.transport && set.add(m.transport));
    packingSlips.forEach((s) => s.transport && set.add(s.transport));
    orders.forEach((o) => o.transport && set.add(o.transport));
    return Array.from(set).sort();
  }, [movements, packingSlips, orders, masterTransports]);

  const knownCarriers = useMemo(() => {
    const set = new Set<string>();
    (masterCarriers || []).forEach((c) => c && set.add(c));
    movements.forEach((m) => m.carrier && set.add(m.carrier));
    return Array.from(set).sort();
  }, [movements, masterCarriers]);

  const knownSupervisors = useMemo(() => {
    const set = new Set<string>();
    (masterSupervisors || []).forEach((s) => s && set.add(s));
    movements.forEach((m) => m.supervisor && set.add(m.supervisor));
    return Array.from(set).sort();
  }, [movements, masterSupervisors]);

  const knownQualities = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => i.name && set.add(i.name));
    packingSlips.forEach((s) =>
      s.items.forEach((line) => line.qualityName && set.add(line.qualityName))
    );
    orders.forEach((o) =>
      o.lineItems.forEach((line) => line.itemName && set.add(line.itemName))
    );
    movements.forEach((m) => m.quality && set.add(m.quality));
    return Array.from(set).sort();
  }, [items, packingSlips, orders, movements]);

  const allGodowns = useMemo(() => {
    const presets: string[] = [...BALE_GODOWN_PRESETS];
    const presetLower = new Set(presets.map((g) => g.toLowerCase()));
    const custom = new Set<string>();
    movements.forEach((m) => {
      const val = (m.godown || '').trim();
      if (val && !presetLower.has(val.toLowerCase())) {
        custom.add(val);
      }
    });
    return [...presets, ...Array.from(custom).sort()];
  }, [movements]);

  // KPIs
  const kpis = useMemo(() => {
    const total = movements.length;
    const todayCount = movements.filter((m) => m.movementDate === todayIso).length;
    const inGodownCount = movements.filter(
      (m) => normalizeBaleMovementStatus(m.status) === 'In Godown'
    ).length;
    const toTransportCount = movements.filter(
      (m) => normalizeBaleMovementStatus(m.status) === 'To Transport'
    ).length;
    const lrReceivedCount = movements.filter(
      (m) => normalizeBaleMovementStatus(m.status) === 'LR Received'
    ).length;
    const billedCount = movements.filter((m) => m.invoiceNumber.trim() !== '').length;
    const pendingInvoiceCount = total - billedCount;
    const activeTransports = new Set(
      movements.map((m) => m.transport.trim()).filter(Boolean)
    ).size;
    return {
      total,
      todayCount,
      inGodownCount,
      toTransportCount,
      lrReceivedCount,
      billedCount,
      pendingInvoiceCount,
      activeTransports,
    };
  }, [movements, todayIso]);

  // Filtered table rows
  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      const normStatus = normalizeBaleMovementStatus(m.status);
      if (activeTab === 'IN_GODOWN' && normStatus !== 'In Godown') return false;
      if (activeTab === 'TO_TRANSPORT' && normStatus !== 'To Transport') return false;
      if (activeTab === 'LR_RECEIVED' && normStatus !== 'LR Received') return false;
      if (activeTab === 'TODAY' && m.movementDate !== todayIso) return false;
      if (activeTab === 'PENDING_INVOICE' && m.invoiceNumber.trim()) return false;
      if (dateFilter && m.movementDate !== dateFilter) return false;
      if (godownFilter !== 'ALL' && (m.godown || '').trim() !== godownFilter) {
        return false;
      }
      if (transportFilter !== 'ALL' && m.transport !== transportFilter) return false;

      if (!q) return true;
      const hay = [
        m.baleNumber,
        m.quality,
        m.godown || '',
        m.transport,
        m.lrNumber || '',
        m.lrDate || '',
        m.carrier,
        m.supervisor,
        m.invoiceNumber,
        m.partyName,
        m.packingSlipNumber,
        m.orderNumber,
        normStatus,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    movements,
    search,
    activeTab,
    dateFilter,
    godownFilter,
    transportFilter,
    todayIso,
  ]);

  // Daybook Report filtered list
  const daybookMovements = useMemo(() => {
    return movements
      .filter((m) => {
        if (daybookMode === 'single') {
          if (daybookDate && m.movementDate !== daybookDate) return false;
        } else {
          if (daybookFromDate && m.movementDate < daybookFromDate) return false;
          if (daybookToDate && m.movementDate > daybookToDate) return false;
        }
        if (daybookTransport !== 'ALL' && m.transport !== daybookTransport) {
          return false;
        }
        if (daybookSupervisor !== 'ALL' && m.supervisor !== daybookSupervisor) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const d = a.movementDate.localeCompare(b.movementDate);
        if (d !== 0) return d;
        return (a.movementTime || '').localeCompare(b.movementTime || '');
      });
  }, [
    movements,
    daybookMode,
    daybookDate,
    daybookFromDate,
    daybookToDate,
    daybookTransport,
    daybookSupervisor,
  ]);

  const daybookDateLabel =
    daybookMode === 'single'
      ? daybookDate || 'All Dates'
      : `${daybookFromDate || 'Start'} to ${daybookToDate || 'Today'}`;

  // Auto-fetch helper when selecting a Packing Slip
  function applyPackingSlipAutoFetch(slipId: string) {
    setSelectedSlipId(slipId);
    if (!slipId) {
      setAvailableSlipQualities([]);
      setAutoFetchedNote(null);
      setPackingSlipNumber('');
      setSelectedOrderId('');
      setOrderNumber('');
      return;
    }

    const slip = packingSlips.find((s) => s.id === slipId);
    if (!slip) return;

    const matchedOrder =
      orders.find((o) => o.id === slip.orderId) ||
      orders.find(
        (o) =>
          slip.orderNumber &&
          (slip.orderNumber.includes(o.globalOrderNumber) ||
            slip.orderNumber.includes(o.partyOrderNumber))
      );

    const uniqueQualities = Array.from(
      new Set(slip.items.map((row) => row.qualityName.trim()).filter(Boolean))
    );
    setAvailableSlipQualities(uniqueQualities);
    const fetchedQuality = uniqueQualities.join(', ');
    const fetchedTransport = slip.transport || matchedOrder?.transport || '';
    const fetchedLr = slip.lrNumber || matchedOrder?.lrNumber || '';
    const fetchedInvoice = matchedOrder?.invoiceNumber || '';

    setQuality(fetchedQuality);
    setTransport(fetchedTransport);
    if (fetchedLr) {
      setLrNumber(fetchedLr);
    }
    if (fetchedInvoice) {
      setInvoiceNumber(fetchedInvoice);
    }
    setPackingSlipNumber(slip.serialNumber);
    setSelectedOrderId(matchedOrder?.id || slip.orderId || '');
    setOrderNumber(slip.orderNumber || matchedOrder?.globalOrderNumber || '');
    setPartyId(slip.partyId || '');
    setPartyName(slip.partyName || '');

    // If creating a new entry and baleNumber is blank or default, suggest slip-linked bale no.
    if (!editingMovement && (!baleNumber.trim() || baleNumber.startsWith('BL-'))) {
      const existingForSlip = movements.filter(
        (m) => m.packingSlipId === slip.id
      ).length;
      if (existingForSlip > 0) {
        setBaleNumber(`${slip.serialNumber}/B${existingForSlip + 1}`);
      }
    }

    setAutoFetchedNote(
      `Auto-fetched Quality${fetchedTransport ? ' & Transport' : ''}${
        fetchedInvoice ? ' & Invoice #' : ''
      } from Packing Slip ${slip.serialNumber}${
        slip.partySerialNumber ? ` (${slip.partySerialNumber})` : ''
      }.`
    );
  }

  // Smart auto-fetch when user types a Bale No. matching a Packing Slip serial
  function handleBaleNumberChange(val: string) {
    setBaleNumber(val);
    const cleaned = val.trim().toLowerCase();
    if (!cleaned || cleaned.length < 4) return;

    const baseCode = cleaned.split('/')[0];
    const matchedSlip = packingSlips.find(
      (s) =>
        s.serialNumber.toLowerCase() === cleaned ||
        s.serialNumber.toLowerCase() === baseCode ||
        (s.partySerialNumber || '').toLowerCase() === cleaned ||
        (s.partySerialNumber || '').toLowerCase() === baseCode
    );
    if (matchedSlip && matchedSlip.id !== selectedSlipId) {
      applyPackingSlipAutoFetch(matchedSlip.id);
    }
  }

  function openNewMovementModal() {
    const today = getTodayIso();
    setEditingMovement(null);
    setSelectedSlipId('');
    setSelectedOrderId('');
    setBaleNumber(suggestNextBaleNumber(movements));
    setMovementDate(today);
    setMovementTime(getCurrentTimeHHMM());
    setQuality('');
    setGodown('');
    setTransport('');
    setLrNumber('');
    setLrDate(today);
    setCarrier('');
    setSupervisor('');
    setInvoiceNumber('');
    setPartyId('');
    setPartyName('');
    setOrderNumber('');
    setPackingSlipNumber('');
    setStatus('In Godown');
    setRemarks('');
    setAvailableSlipQualities([]);
    setAutoFetchedNote(null);
    setEditorError(null);
    setEditorOpen(true);
  }

  useEffect(() => {
    if (openNewSignal && openNewSignal > 0 && canManage) {
      openNewMovementModal();
      onClearOpenNewSignal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSignal, canManage]);

  // Handle cross-module prefill from Packing Slips or QR Floor Scanner
  useEffect(() => {
    if (!prefillSlip || !canManage) return;
    const today = getTodayIso();
    setEditingMovement(null);
    setSelectedSlipId('');
    setSelectedOrderId('');
    setBaleNumber(suggestNextBaleNumber(movements));
    setMovementDate(today);
    setMovementTime(getCurrentTimeHHMM());
    setQuality('');
    setGodown('');
    setTransport('');
    setLrNumber('');
    setLrDate(today);
    setCarrier('');
    setSupervisor('');
    setInvoiceNumber('');
    setPartyId('');
    setPartyName('');
    setOrderNumber('');
    setPackingSlipNumber('');
    setStatus('In Godown');
    setRemarks('');
    setAvailableSlipQualities([]);
    setAutoFetchedNote(null);
    setEditorError(null);
    applyPackingSlipAutoFetch(prefillSlip.id);
    setEditorOpen(true);
    onClearPrefillSlip?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillSlip, canManage]);

  // Handle jump-to-bale search from Global Command Palette (Ctrl+K)
  useEffect(() => {
    if (!initialSearch) return;
    setSearch(initialSearch);
    setActiveTab('ALL');
    setDateFilter('');
    setGodownFilter('ALL');
    setTransportFilter('ALL');
    onClearInitialSearch?.();
  }, [initialSearch, onClearInitialSearch]);

  function openEditMovementModal(m: BaleMovement) {
    setEditingMovement(m);
    setSelectedSlipId(m.packingSlipId || '');
    setSelectedOrderId(m.orderId || '');
    setBaleNumber(m.baleNumber);
    setMovementDate(m.movementDate);
    setMovementTime(m.movementTime || '');
    setQuality(m.quality);
    setGodown(m.godown || '');
    setTransport(m.transport);
    setLrNumber(m.lrNumber || '');
    setLrDate(m.lrDate || m.movementDate || getTodayIso());
    setCarrier(m.carrier);
    setSupervisor(m.supervisor);
    setInvoiceNumber(m.invoiceNumber);
    setPartyId(m.partyId || '');
    setPartyName(m.partyName || '');
    setOrderNumber(m.orderNumber || '');
    setPackingSlipNumber(m.packingSlipNumber || '');
    setStatus(normalizeBaleMovementStatus(m.status));
    setRemarks(m.remarks || '');
    setAvailableSlipQualities([]);
    setAutoFetchedNote(null);
    setEditorError(null);
    setEditorOpen(true);
  }

  function openDaybookReport() {
    const hasToday = movements.some((m) => m.movementDate === todayIso);
    setDaybookDate(hasToday ? todayIso : movements[0]?.movementDate || todayIso);
    setDaybookFromDate(movements[movements.length - 1]?.movementDate || todayIso);
    setDaybookToDate(todayIso);
    setDaybookTransport('ALL');
    setDaybookSupervisor('ALL');
    setDaybookMode('single');
    setDaybookOpen(true);
  }

  async function handleSaveMovement(e: React.FormEvent) {
    e.preventDefault();
    setEditorError(null);

    if (!baleNumber.trim()) {
      setEditorError('Please enter a Bale No.');
      return;
    }
    if (!quality.trim()) {
      setEditorError('Please enter or auto-fetch Quality.');
      return;
    }
    if ((status === 'To Transport' || status === 'LR Received') && !transport.trim()) {
      setEditorError('Please select or enter which Transport this bale is sent to.');
      return;
    }
    if (status === 'LR Received') {
      if (!lrNumber.trim()) {
        setEditorError('Please enter the LR No. for LR Received stage.');
        return;
      }
      if (!lrDate.trim()) {
        setEditorError('Please enter the LR Date for LR Received stage.');
        return;
      }
    }

    const linkedParty = parties.find((p) => p.id === partyId) || null;
    const payload: CreateBaleMovementInput = {
      baleNumber: baleNumber.trim(),
      movementDate: movementDate || getTodayIso(),
      movementTime: movementTime || getCurrentTimeHHMM(),
      quality: quality.trim(),
      godown: godown.trim(),
      transport: transport.trim(),
      lrNumber: status === 'LR Received' ? lrNumber.trim() : lrNumber.trim(),
      lrDate: status === 'LR Received' ? lrDate.trim() : lrNumber.trim() ? lrDate.trim() : '',
      carrier: carrier.trim(),
      supervisor: supervisor.trim(),
      invoiceNumber: invoiceNumber.trim(),
      packingSlipId: selectedSlipId,
      packingSlipNumber: packingSlipNumber.trim(),
      orderId: selectedOrderId,
      orderNumber: orderNumber.trim(),
      party: linkedParty,
      partyName: linkedParty ? getPartyDisplayName(linkedParty) : partyName.trim(),
      status,
      remarks: remarks.trim(),
    };

    setSaving(true);
    try {
      if (editingMovement) {
        await onUpdateMovement(editingMovement, payload);
      } else {
        await onCreateMovement(payload);
      }
      setEditorOpen(false);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Unable to save bale movement.'
      );
    } finally {
      setSaving(false);
    }
  }

  function handleExportDaybookCSV() {
    const headers = [
      'SR',
      'Date',
      'Time',
      'BaleNo',
      'Quality',
      'Godown',
      'Stage',
      'Transport',
      'LRNo',
      'LRDate',
      'Carrier',
      'Supervisor',
      'InvoiceNo',
      'Party',
      'PackingSlipNo',
      'OrderNo',
      'Remarks',
    ];
    const csvEscape = (v: string | number) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;

    const rows = daybookMovements.map((m, idx) =>
      [
        idx + 1,
        m.movementDate,
        m.movementTime || '',
        csvEscape(m.baleNumber),
        csvEscape(m.quality),
        csvEscape(m.godown || ''),
        csvEscape(normalizeBaleMovementStatus(m.status)),
        csvEscape(m.transport),
        csvEscape(m.lrNumber || ''),
        csvEscape(m.lrDate || ''),
        csvEscape(m.carrier),
        csvEscape(m.supervisor),
        csvEscape(m.invoiceNumber),
        csvEscape(m.partyName),
        csvEscape(m.packingSlipNumber),
        csvEscape(m.orderNumber),
        csvEscape(m.remarks),
      ].join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeLabel = daybookDateLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
    a.download = `BaleMovement_Daybook_${safeLabel}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Top View Mode Switcher Bar: Register vs Spreadsheet */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          className="arcline-segmented self-start"
          role="tablist"
          aria-label="Bale Movement view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'register'}
            onClick={() => handleChangeViewMode('register')}
            className={`${
              viewMode === 'register' ? 'arcline-tab-active' : 'arcline-tab'
            } inline-flex items-center gap-1.5`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Register</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'spreadsheet'}
            onClick={() => handleChangeViewMode('spreadsheet')}
            className={`${
              viewMode === 'spreadsheet' ? 'arcline-tab-active' : 'arcline-tab'
            } inline-flex items-center gap-1.5`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Spreadsheet</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openDaybookReport}
            className="btn-dark h-9 px-4 text-xs shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Daybook Report</span>
          </button>

          {canManage && (
            <button
              type="button"
              onClick={openNewMovementModal}
              className="btn-primary h-9 px-4 text-xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Bale Movement</span>
            </button>
          )}
        </div>
      </div>

      {/* Unified Single-Elevation Arcline Metric Bar */}
      <div className="arcline-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E0EE]">
        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-[#5C6B8A] uppercase tracking-wider">
            Total Bales Logged
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#14204A] font-mono tabular-nums tracking-tight">
            {kpis.total}
          </div>
          <div className="mt-1 text-xs text-[#5C6B8A]">
            {kpis.todayCount} today · {kpis.activeTransports}{' '}
            {kpis.activeTransports === 1 ? 'transport' : 'transports'}
          </div>
        </div>

        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-[#5C6B8A] uppercase tracking-wider">
            1. In Godown
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-700 font-mono tabular-nums tracking-tight">
            {kpis.inGodownCount}
          </div>
          <div className="mt-1 text-xs text-[#5C6B8A]">
            Awaiting transport handover
          </div>
        </div>

        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-[#5C6B8A] uppercase tracking-wider">
            2. To Transport
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#C8102E] font-mono tabular-nums tracking-tight">
            {kpis.toTransportCount}
          </div>
          <div className="mt-1 text-xs text-[#5C6B8A]">
            Handed over, awaiting LR
          </div>
        </div>

        <div className="px-6 py-4">
          <div className="text-[11px] font-medium text-[#5C6B8A] uppercase tracking-wider">
            3. LR Received
          </div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 font-mono tabular-nums tracking-tight">
            {kpis.lrReceivedCount}
          </div>
          <div className="mt-1 text-xs text-[#5C6B8A]">
            {kpis.billedCount} invoiced · {kpis.pendingInvoiceCount} unbilled
          </div>
        </div>
      </div>

      {/* Arcline Prospects-Table Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Left: Recessed Segmented Tabs */}
        <div className="arcline-segmented self-start overflow-x-auto max-w-full">
          {(
            [
              { id: 'ALL', label: `All (${kpis.total})` },
              { id: 'IN_GODOWN', label: `In Godown (${kpis.inGodownCount})` },
              { id: 'TO_TRANSPORT', label: `To Transport (${kpis.toTransportCount})` },
              { id: 'LR_RECEIVED', label: `LR Received (${kpis.lrReceivedCount})` },
              { id: 'TODAY', label: `Today (${kpis.todayCount})` },
              {
                id: 'PENDING_INVOICE',
                label: `No Invoice (${kpis.pendingInvoiceCount})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={
                activeTab === tab.id ? 'arcline-tab-active' : 'arcline-tab'
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Right: Search & Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bale, party, godown, transport..."
              className="arcline-input h-9 pl-9 pr-3 text-xs w-full"
            />
          </div>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="arcline-input h-9 px-3 text-xs font-mono"
          />

          <select
            value={godownFilter}
            onChange={(e) => setGodownFilter(e.target.value)}
            aria-label="Filter by godown"
            className="arcline-input h-9 px-3 text-xs max-w-[144px]"
          >
            <option value="ALL">All Godowns</option>
            {allGodowns.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={transportFilter}
            onChange={(e) => setTransportFilter(e.target.value)}
            aria-label="Filter by transport"
            className="arcline-input h-9 px-3 text-xs max-w-[176px]"
          >
            <option value="ALL">All Transports</option>
            {allTransports.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Content Surface: Spreadsheet Tab vs Register Table */}
      {viewMode === 'spreadsheet' ? (
        <BaleMovementSpreadsheet
          movements={filteredMovements}
          allMovements={movements}
          parties={parties}
          knownQualities={knownQualities}
          allTransports={allTransports}
          allGodowns={allGodowns}
          canManage={canManage}
          canDelete={canDelete}
          todayIso={todayIso}
          suggestedNextBaleNumber={suggestNextBaleNumber(movements)}
          onCreateMovement={onCreateMovement}
          onUpdateMovement={onUpdateMovement}
          onDeleteMovement={onDeleteMovement}
          onOpenFullEdit={openEditMovementModal}
        />
      ) : (
      <div className="arcline-surface overflow-visible">
        <div className="overflow-x-auto overflow-y-visible">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                <th className="py-3 px-4">Bale No. &amp; Date</th>
                <th className="py-3 px-4">Quality (Auto-Fetch)</th>
                <th className="py-3 px-4">Transport &amp; LR</th>
                <th className="py-3 px-4">Carrier</th>
                <th className="py-3 px-4">Supervisor</th>
                <th className="py-3 px-4">Invoice No.</th>
                <th className="py-3 px-4">Movement Stage</th>
                {canManage && (
                  <th className="py-3 px-4 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F7] text-xs">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage ? 8 : 7}
                    className="py-14 px-4 text-center"
                  >
                    <Truck className="w-8 h-8 text-[#CBD5E1] mx-auto mb-2.5" />
                    <div className="text-sm font-medium text-[#14204A]">
                      No bale movements found
                    </div>
                    <p className="text-xs text-[#5C6B8A] mt-1 max-w-md mx-auto">
                      {movements.length === 0
                        ? 'Log your first bale dispatch to track In Godown → To Transport → LR Received and generate daily Daybook Reports.'
                        : 'Try clearing your search or date filter.'}
                    </p>
                    {canManage && movements.length === 0 && (
                      <button
                        type="button"
                        onClick={openNewMovementModal}
                        className="btn-primary px-4 py-2 text-xs mt-4"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Log First Bale Movement
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => {
                  const normStatus = normalizeBaleMovementStatus(m.status);
                  return (
                  <tr
                    key={m.id}
                    className="hover:bg-[#F6F9FE] transition-colors align-top"
                  >
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#14204A]">
                          {m.baleNumber}
                        </span>
                        {m.godown && (
                          <span className="px-1.5 py-0.5 rounded bg-[#EEF2F8] border border-[#D8E0EE] text-[10px] font-mono font-semibold text-[#14204A]">
                            {m.godown}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums mt-0.5">
                        {m.movementDate}
                        {m.movementTime ? ` · ${m.movementTime}` : ''}
                      </div>
                      {m.packingSlipNumber && (
                        <div className="text-[11px] text-[#C8102E] font-mono mt-0.5">
                          Slip: {m.packingSlipNumber}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 max-w-[260px]">
                      <div className="font-medium text-[#14204A] leading-snug">
                        {m.quality && onOpenItemProfile ? (
                          m.quality
                            .split(',')
                            .map((part) => part.trim())
                            .filter(Boolean)
                            .map((qName, qIdx) => (
                              <React.Fragment key={`${m.id}-q-${qIdx}`}>
                                {qIdx > 0 && <span className="text-[#5C6B8A]">, </span>}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenItemProfile({ itemName: qName });
                                  }}
                                  title={`Open ${qName} item profile`}
                                  className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                >
                                  {qName}
                                </button>
                              </React.Fragment>
                            ))
                        ) : (
                          m.quality
                        )}
                      </div>
                      {(m.partyName || m.orderNumber) && (
                        <div className="text-[11px] text-[#5C6B8A] mt-0.5 truncate">
                          {m.partyName && onOpenPartyProfile ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenPartyProfile({
                                  partyId: m.partyId,
                                  partyName: m.partyName,
                                })
                              }
                              title={`Open ${m.partyName} profile`}
                              className="font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                            >
                              {m.partyName}
                            </button>
                          ) : (
                            <span className="font-bold font-sans text-[#14204A]">
                              {m.partyName}
                            </span>
                          )}
                          {m.orderNumber ? ` · ${m.orderNumber}` : ''}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="text-[#14204A] font-medium">
                        {m.transport || '—'}
                      </div>
                      {m.lrNumber && (
                        <div className="text-[11px] font-mono text-emerald-700 mt-0.5 whitespace-nowrap">
                          LR: {m.lrNumber}
                          {m.lrDate ? ` · ${m.lrDate}` : ''}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="text-[#2D3B63]">{m.carrier || '—'}</div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="text-[#2D3B63] font-medium">
                        {m.supervisor || '—'}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {m.invoiceNumber ? (
                        <span className="font-mono font-medium text-emerald-700 inline-flex items-center gap-1">
                          <FileCheck2 className="w-3.5 h-3.5" />
                          {m.invoiceNumber}
                        </span>
                      ) : (
                        <span className="text-[#8A96B3] text-[11px]">
                          Not Billed
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {canManage ? (
                        <div
                          className="relative inline-block"
                          ref={openStatusId === m.id ? statusMenuRef : undefined}
                        >
                          <button
                            type="button"
                            disabled={updatingStatusId === m.id}
                            onClick={() =>
                              setOpenStatusId(openStatusId === m.id ? null : m.id)
                            }
                            aria-haspopup="menu"
                            aria-expanded={openStatusId === m.id}
                            className="btn-secondary px-2.5 py-1 text-xs min-w-[144px] justify-between"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${getBaleMovementStatusDotClass(
                                  normStatus
                                )}`}
                              />
                              <span
                                className={`font-semibold ${getBaleMovementStatusTextClass(
                                  normStatus
                                )}`}
                              >
                                {updatingStatusId === m.id
                                  ? 'Syncing...'
                                  : normStatus}
                              </span>
                            </span>
                            <ChevronDown className="w-3.5 h-3.5 text-[#5C6B8A]" />
                          </button>

                          {openStatusId === m.id && (
                            <div
                              role="menu"
                              className="absolute right-0 sm:left-0 mt-1.5 w-52 bg-white border border-[#D8E0EE] rounded-lg shadow-lg py-1 z-30"
                            >
                              {BALE_MOVEMENT_STATUSES.map((option, stageIdx) => {
                                const selected = option === normStatus;
                                return (
                                  <button
                                    key={option}
                                    type="button"
                                    role="menuitem"
                                    onClick={() => handleSelectStatus(m, option)}
                                    className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-[#F6F9FE] transition-colors ${
                                      selected ? 'bg-[#F7F9FC] font-medium' : ''
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-2">
                                      <span className="font-mono text-[10px] text-[#5C6B8A]">
                                        {stageIdx + 1}.
                                      </span>
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${getBaleMovementStatusDotClass(
                                          option
                                        )}`}
                                      />
                                      <span
                                        className={getBaleMovementStatusTextClass(
                                          option
                                        )}
                                      >
                                        {option}
                                      </span>
                                    </span>
                                    {selected && (
                                      <Check className="w-3.5 h-3.5 text-[#C8102E]" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span
                          className={`text-xs font-semibold inline-flex items-center gap-1.5 ${getBaleMovementStatusTextClass(
                            normStatus
                          )}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${getBaleMovementStatusDotClass(
                              normStatus
                            )}`}
                          />
                          {normStatus}
                        </span>
                      )}
                      {normStatus === 'LR Received' &&
                        (m.packingSlipId || m.orderId) && (
                          <div className="text-[10px] text-emerald-700 mt-1 inline-flex items-center gap-1">
                            <RefreshCw className="w-2.5 h-2.5" />
                            <span>SO &amp; Balance Due synced</span>
                          </div>
                        )}
                    </td>

                    {canManage && (
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditMovementModal(m)}
                            title="Edit movement"
                            className="btn-secondary p-1.5 text-[#44537A]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canDelete &&
                            (confirmDeleteId === m.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onDeleteMovement(m);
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
                                onClick={() => setConfirmDeleteId(m.id)}
                                title="Delete movement"
                                className="btn-danger p-1.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    )}
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* ================================================================= */}
      {/* Quick Stage Transition Modal (To Transport / LR Received)         */}
      {/* ================================================================= */}
      {stagePrompt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingStagePrompt) {
              setStagePrompt(null);
            }
          }}
        >
          <div className="bg-white rounded-2xl border border-[#D8E0EE] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  {stagePrompt.targetStatus === 'LR Received' ? (
                    <FileText className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <Truck className="w-4 h-4 text-[#C8102E]" />
                  )}
                  <h3 className="text-sm font-semibold text-[#14204A]">
                    {stagePrompt.targetStatus === 'LR Received'
                      ? 'Mark Stage: LR Received'
                      : 'Move Stage: To Transport'}
                  </h3>
                </div>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5 font-mono">
                  Bale {stagePrompt.movement.baleNumber}
                  {stagePrompt.movement.partyName
                    ? ` · ${stagePrompt.movement.partyName}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={savingStagePrompt}
                onClick={() => setStagePrompt(null)}
                aria-label="Close stage prompt"
                className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EAECF0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmStagePrompt} className="p-5 space-y-4">
              {/* Stage Series Mini-Indicator */}
              <div className="flex items-center justify-between gap-1 text-[11px] bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg px-3 py-2">
                {BALE_MOVEMENT_STATUSES.map((st, i) => {
                  const targetIdx = getBaleMovementStageIndex(
                    stagePrompt.targetStatus
                  );
                  const reached = i <= targetIdx;
                  const isCurrent = i === targetIdx;
                  return (
                    <React.Fragment key={st}>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isCurrent
                            ? st === 'LR Received'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-[#A51931] font-semibold'
                            : reached
                              ? 'text-[#14204A]'
                              : 'text-[#8A96B3]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            reached
                              ? getBaleMovementStatusDotClass(st)
                              : 'bg-[#C6D2E6]'
                          }`}
                        />
                        {st}
                      </span>
                      {i < BALE_MOVEMENT_STATUSES.length - 1 && (
                        <ArrowRight className="w-3 h-3 text-[#8A96B3] shrink-0" />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Which Transport */}
              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Which Transport? <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus={stagePrompt.targetStatus === 'To Transport'}
                  list="quick-stage-transport-options"
                  value={stagePrompt.transport}
                  onChange={(e) =>
                    setStagePrompt({
                      ...stagePrompt,
                      transport: e.target.value,
                      error: null,
                    })
                  }
                  placeholder="Select or type transport name..."
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
                <datalist id="quick-stage-transport-options">
                  {allTransports.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>

                {allTransports.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {allTransports.slice(0, 6).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          setStagePrompt({
                            ...stagePrompt,
                            transport: t,
                            error: null,
                          })
                        }
                        className={`px-2 py-1 text-[11px] rounded-md border transition-colors cursor-pointer ${
                          stagePrompt.transport === t
                            ? 'bg-[#FDF2F4] border-[#C8102E] text-[#14204A] font-medium'
                            : 'bg-white border-[#D8E0EE] text-[#44537A] hover:bg-[#F4F6FA]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* LR No. & LR Date (for LR Received) */}
              {stagePrompt.targetStatus === 'LR Received' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[#F1F3F7]">
                  <div>
                    <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                      LR No. <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={stagePrompt.lrNumber}
                      onChange={(e) =>
                        setStagePrompt({
                          ...stagePrompt,
                          lrNumber: e.target.value,
                          error: null,
                        })
                      }
                      placeholder="e.g. LR-2026-8841"
                      className="arcline-input w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                      LR Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={stagePrompt.lrDate}
                      onChange={(e) =>
                        setStagePrompt({
                          ...stagePrompt,
                          lrDate: e.target.value,
                          error: null,
                        })
                      }
                      className="arcline-input w-full px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {stagePrompt.error && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {stagePrompt.error}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingStagePrompt}
                  onClick={() => setStagePrompt(null)}
                  className="btn-secondary px-3.5 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStagePrompt}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  {savingStagePrompt
                    ? 'Saving...'
                    : stagePrompt.targetStatus === 'LR Received'
                      ? 'Save LR & Complete'
                      : 'Confirm To Transport'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* Create / Edit Bale Movement Modal (Search & QR Packing Slip Flow) */}
      {/* ================================================================= */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorOpen(false);
          }}
        >
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#D8E0EE] shadow-2xl w-full sm:max-w-2xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between bg-[#F8FAFD] shrink-0">
              <div>
                <h2 className="text-base font-semibold text-[#14204A] tracking-tight">
                  {editingMovement
                    ? `Edit Bale Movement — ${editingMovement.baleNumber}`
                    : 'Log Bale Movement'}
                </h2>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  Search a Packing Slip to auto-fetch Quality, Transport &amp; Order link
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Close bale movement modal"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EAECF0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveMovement}
              className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5"
            >
              {/* Section 1: Packing Slip Search Picker */}
              <div className="rounded-xl bg-[#F4F7FD] border border-[#D7E4FA] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#174FB3]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Packing Slip (Search by Serial or Party)</span>
                  </div>
                  {autoFetchedNote && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      Auto-fetched
                    </span>
                  )}
                </div>

                <PackingSlipQrSearchPicker
                  packingSlips={packingSlips}
                  selectedSlipId={selectedSlipId}
                  onSelectSlip={(slip) =>
                    applyPackingSlipAutoFetch(slip ? slip.id : '')
                  }
                />

                {autoFetchedNote && (
                  <div className="text-[11px] text-[#174FB3]">
                    {autoFetchedNote}
                  </div>
                )}

                {availableSlipQualities.length > 1 && (
                  <div className="pt-1">
                    <div className="text-[11px] text-[#44537A] mb-1.5">
                      Pick a single quality for this bale or keep all:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setQuality(availableSlipQualities.join(', '))
                        }
                        className="btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        All ({availableSlipQualities.length})
                      </button>
                      {availableSlipQualities.map((qName) => (
                        <button
                          key={qName}
                          type="button"
                          onClick={() => setQuality(qName)}
                          className={`px-2.5 py-1 text-[11px] rounded-lg border transition-colors cursor-pointer ${
                            quality === qName
                              ? 'bg-[#1B2A5E] text-white border-[#C8102E]'
                              : 'bg-white text-[#2D3B63] border-[#C6D2E6] hover:bg-[#F9FAFB]'
                          }`}
                        >
                          {qName}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Section 2: Sequential 3-Stage Movement Series */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-[#2D3B63]">
                    Movement Stage Series
                  </label>
                  <span className="text-[11px] text-[#5C6B8A]">
                    In Godown → To Transport → LR Received
                  </span>
                </div>

                {/* Connected 3-Step Series Bar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                  {BALE_MOVEMENT_STATUSES.map((stage, idx) => {
                    const currentIdx = getBaleMovementStageIndex(status);
                    const active = status === stage;
                    const passed = idx < currentIdx;
                    return (
                      <React.Fragment key={stage}>
                        <button
                          type="button"
                          onClick={() => {
                            setStatus(stage);
                            if (stage === 'LR Received' && !lrDate) {
                              setLrDate(movementDate || getTodayIso());
                            }
                          }}
                          className={`flex-1 min-h-[42px] px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            active
                              ? stage === 'LR Received'
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-900 shadow-xs'
                                : stage === 'To Transport'
                                  ? 'bg-[#FDF2F4] border-[#C8102E] text-[#14204A] shadow-xs'
                                  : 'bg-[#F3F4F6] border-[#64748B] text-[#14204A] shadow-xs'
                              : passed
                                ? 'bg-[#F8FAFD] border-[#C6D2E6] text-[#2D3B63]'
                                : 'bg-white border-[#C6D2E6] text-[#5C6B8A] hover:bg-[#F4F6FA]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-mono shrink-0 ${
                              active
                                ? stage === 'LR Received'
                                  ? 'bg-emerald-600 text-white'
                                  : stage === 'To Transport'
                                    ? 'bg-[#C8102E] text-white'
                                    : 'bg-slate-600 text-white'
                                : passed
                                  ? 'bg-[#1B2A5E] text-white'
                                  : 'border border-[#C6D2E6] text-[#5C6B8A]'
                            }`}
                          >
                            {passed ? '✓' : idx + 1}
                          </span>
                          <span className="truncate">{stage}</span>
                        </button>
                        {idx < BALE_MOVEMENT_STATUSES.length - 1 && (
                          <ArrowRight className="hidden sm:block w-3.5 h-3.5 text-[#8A96B3] shrink-0" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Stage-Specific Dynamic Details Box */}
                {status === 'In Godown' && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#F4F6FA] border border-[#D8E0EE] text-xs text-[#44537A] flex items-center gap-2">
                    <Package className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>
                      Stage 1: Bale is logged in godown. Switch to{' '}
                      <strong>To Transport</strong> once handed over to a transport.
                    </span>
                  </div>
                )}

                {status === 'To Transport' && (
                  <div className="p-4 rounded-xl bg-[#FDF9F3] border border-[#E7CFAF] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#A51931]">
                        <Truck className="w-3.5 h-3.5" />
                        <span>
                          Stage 2: Which Transport?{' '}
                          <span className="text-rose-600">*</span>
                        </span>
                      </div>
                      <span className="text-[11px] text-[#5C6B8A]">
                        Select or type transport
                      </span>
                    </div>

                    <input
                      type="text"
                      required
                      list="bale-transport-options"
                      value={transport}
                      onChange={(e) => setTransport(e.target.value)}
                      placeholder="e.g. VRL Logistics Ltd"
                      className="arcline-input w-full px-3 py-2 text-xs bg-white"
                    />

                    {allTransports.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {allTransports.slice(0, 8).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setTransport(t)}
                            className={`px-2 py-1 text-[11px] rounded-md border transition-colors cursor-pointer ${
                              transport === t
                                ? 'bg-[#1B2A5E] text-white border-[#1B2A5E]'
                                : 'bg-white text-[#44537A] border-[#D8E0EE] hover:bg-[#F5EFE4]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {status === 'LR Received' && (
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                        <FileText className="w-3.5 h-3.5" />
                        <span>Stage 3: LR Details (with Date)</span>
                      </div>
                      <span className="text-[11px] text-emerald-700">
                        Transport + LR No. &amp; Date required
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                          Transport <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          list="bale-transport-options"
                          value={transport}
                          onChange={(e) => setTransport(e.target.value)}
                          placeholder="e.g. VRL Logistics Ltd"
                          className="arcline-input w-full px-3 py-2 text-xs bg-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                          LR No. <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={lrNumber}
                          onChange={(e) => setLrNumber(e.target.value)}
                          placeholder="e.g. LR-2026-8841"
                          className="arcline-input w-full px-3 py-2 text-xs font-mono bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                          LR Date <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="date"
                          required
                          value={lrDate}
                          onChange={(e) => setLrDate(e.target.value)}
                          className="arcline-input w-full px-2.5 py-2 text-xs font-mono bg-white"
                        />
                      </div>
                    </div>

                    {(selectedSlipId || selectedOrderId) && (
                      <div className="pt-2 border-t border-emerald-200/80 text-xs text-emerald-800 flex items-start gap-2">
                        <RefreshCw className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-700" />
                        <span>
                          Saving as <strong>LR Received</strong> will automatically
                          sync the LR No. &amp; linked Sales Order dispatch status.
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <datalist id="bale-transport-options">
                  {allTransports.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              {/* Section 3: Core Bale Movement Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* 1. Bale No. */}
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    1. Bale No. <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={baleNumber}
                    onChange={(e) => handleBaleNumberChange(e.target.value)}
                    placeholder="e.g. BL-1003 or PS-1001/B1"
                    className="arcline-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>

                {/* Date & Time */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                      Movement Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={movementDate}
                      onChange={(e) => setMovementDate(e.target.value)}
                      className="arcline-input w-full px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                      Time
                    </label>
                    <input
                      type="time"
                      value={movementTime}
                      onChange={(e) => setMovementTime(e.target.value)}
                      className="arcline-input w-full px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                {/* 2. Quality (auto fetch) */}
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#2D3B63]">
                      2. Quality (Auto-Fetch){' '}
                      <span className="text-rose-600">*</span>
                    </label>
                    <span className="text-[11px] text-[#5C6B8A]">
                      Auto-filled from Packing Slip or pick from catalog
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    list="bale-quality-options"
                    value={quality}
                    onChange={(e) => setQuality(e.target.value)}
                    placeholder="e.g. 60s Cambric Cotton Poplin"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                  <datalist id="bale-quality-options">
                    {knownQualities.map((qName) => (
                      <option key={qName} value={qName} />
                    ))}
                  </datalist>
                </div>

                {/* Godown (Presets G1 / G2 + Custom Entry) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#2D3B63]">
                      Godown
                    </label>
                    <div className="inline-flex items-center gap-1">
                      {BALE_GODOWN_PRESETS.map((preset) => {
                        const active = godown.trim().toUpperCase() === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setGodown(active ? '' : preset)}
                            className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border transition-colors ${
                              active
                                ? 'bg-[#141923] text-white border-[#141923]'
                                : 'bg-[#F7F8FA] text-[#596273] border-[#D8E0EE] hover:border-[#94A3B8]'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <input
                    type="text"
                    list="bale-godown-options"
                    value={godown}
                    onChange={(e) => setGodown(e.target.value)}
                    placeholder="G1, G2, or custom godown..."
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                  <datalist id="bale-godown-options">
                    {allGodowns.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>

                {/* Optional pre-assigned Transport only when In Godown (avoid duplicate when shown in Stage 2/3 box) */}
                {status === 'In Godown' && (
                  <div>
                    <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                      3. Planned Transport (Optional)
                    </label>
                    <input
                      type="text"
                      list="bale-transport-options"
                      value={transport}
                      onChange={(e) => setTransport(e.target.value)}
                      placeholder="e.g. VRL Logistics Ltd"
                      className="arcline-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                )}

                {/* 4. Carrier */}
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    4. Carrier (Tempo / Vehicle / Loader)
                  </label>
                  <input
                    type="text"
                    list="bale-carrier-options"
                    value={carrier}
                    onChange={(e) => setCarrier(e.target.value)}
                    placeholder="e.g. MH-04-DK-4821 (Ramesh Tempo)"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                  <datalist id="bale-carrier-options">
                    {knownCarriers.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                {/* 5. Supervisor */}
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    5. Supervisor
                  </label>
                  <input
                    type="text"
                    list="bale-supervisor-options"
                    value={supervisor}
                    onChange={(e) => setSupervisor(e.target.value)}
                    placeholder="e.g. Mahesh Thakur"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                  <datalist id="bale-supervisor-options">
                    {knownSupervisors.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                {/* 6. Invoice No. (if any) */}
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    6. Invoice No. (if any)
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="e.g. TH/26-27/0412 (optional)"
                    className="arcline-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>

                {/* Party (only shown for manual entry when no Packing Slip is linked) */}
                {!selectedSlipId && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                      Party (Optional — auto-filled when a Packing Slip is linked)
                    </label>
                    <select
                      value={partyId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setPartyId(pid);
                        const found = parties.find((p) => p.id === pid);
                        setPartyName(found ? getPartyDisplayName(found) : '');
                      }}
                      className="arcline-input w-full px-3 py-2 text-xs bg-white"
                    >
                      <option value="">— General / Unassigned —</option>
                      {parties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {getPartyDisplayName(p)} ({p.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Remarks */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Remarks (Optional)
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Gate pass note, bale condition, booking hub details..."
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {editorError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {editorError}
                </div>
              )}

              {/* Footer Buttons */}
              <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="btn-secondary px-4 min-h-[40px] text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary px-5 min-h-[40px] text-xs"
                >
                  {saving
                    ? 'Saving...'
                    : editingMovement
                    ? 'Update Movement'
                    : 'Save Bale Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* Daybook Report Modal (Preview + Print + CSV Export)               */}
      {/* ================================================================= */}
      {daybookOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#D8E0EE] shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#C8102E]" />
                  <h2 className="text-base font-semibold text-[#14204A] tracking-tight">
                    Bale Movement Daybook Report
                  </h2>
                </div>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  {companyTitle} · Daily dispatch ledger for supervisor verification &amp; transport reconciliation
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportDaybookCSV}
                  disabled={daybookMovements.length === 0}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
                <VoucherActionButton
                  label="Print / Share"
                  title="Print, Share, or Download Bale Movement Daybook"
                  variant="primary"
                  onAction={(action) =>
                    onPrintDaybook(
                      {
                        dateLabel: daybookDateLabel,
                        movements: daybookMovements,
                        transportFilter: daybookTransport,
                        supervisorFilter: daybookSupervisor,
                      },
                      action
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() => setDaybookOpen(false)}
                  className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EAECF0]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Daybook Filter Controls */}
            <div className="px-6 py-3.5 border-b border-[#D8E0EE] bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="arcline-segmented">
                  <button
                    type="button"
                    onClick={() => setDaybookMode('single')}
                    className={
                      daybookMode === 'single'
                        ? 'arcline-tab-active'
                        : 'arcline-tab'
                    }
                  >
                    Single Day
                  </button>
                  <button
                    type="button"
                    onClick={() => setDaybookMode('range')}
                    className={
                      daybookMode === 'range'
                        ? 'arcline-tab-active'
                        : 'arcline-tab'
                    }
                  >
                    Date Range
                  </button>
                </div>

                {daybookMode === 'single' ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={daybookDate}
                      onChange={(e) => setDaybookDate(e.target.value)}
                      className="arcline-input px-2.5 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setDaybookDate(todayIso)}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => setDaybookDate('')}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      All Dates
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-[#5C6B8A]">
                    <input
                      type="date"
                      value={daybookFromDate}
                      onChange={(e) => setDaybookFromDate(e.target.value)}
                      className="arcline-input px-2.5 py-1.5 text-xs font-mono"
                    />
                    <span>to</span>
                    <input
                      type="date"
                      value={daybookToDate}
                      onChange={(e) => setDaybookToDate(e.target.value)}
                      className="arcline-input px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={daybookTransport}
                  onChange={(e) => setDaybookTransport(e.target.value)}
                  className="arcline-input px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">All Transports</option>
                  {allTransports.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <select
                  value={daybookSupervisor}
                  onChange={(e) => setDaybookSupervisor(e.target.value)}
                  className="arcline-input px-2.5 py-1.5 text-xs"
                >
                  <option value="ALL">All Supervisors</option>
                  {knownSupervisors.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Daybook Summary Banner */}
            <div className="px-6 py-3 bg-[#F4F6FA] border-b border-[#D8E0EE] grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
              <div className="bg-white rounded-lg border border-[#D8E0EE] px-3.5 py-2.5">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                  Bales in Daybook
                </div>
                <div className="text-lg font-semibold font-mono tabular-nums text-[#14204A] mt-0.5">
                  {daybookMovements.length}
                </div>
              </div>
              <div className="bg-white rounded-lg border border-[#D8E0EE] px-3.5 py-2.5">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                  With Invoice No.
                </div>
                <div className="text-lg font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
                  {
                    daybookMovements.filter((m) => m.invoiceNumber.trim() !== '')
                      .length
                  }
                </div>
              </div>
              <div className="bg-white rounded-lg border border-[#D8E0EE] px-3.5 py-2.5">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                  Pending Invoice
                </div>
                <div className="text-lg font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
                  {
                    daybookMovements.filter((m) => m.invoiceNumber.trim() === '')
                      .length
                  }
                </div>
              </div>
              <div className="bg-white rounded-lg border border-[#D8E0EE] px-3.5 py-2.5">
                <div className="text-[10px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                  Transports Used
                </div>
                <div className="text-lg font-semibold font-mono tabular-nums text-[#C8102E] mt-0.5">
                  {
                    new Set(
                      daybookMovements
                        .map((m) => m.transport.trim())
                        .filter(Boolean)
                    ).size
                  }
                </div>
              </div>
            </div>

            {/* Daybook Table Preview */}
            <div className="flex-1 overflow-auto p-6">
              <div className="border border-[#D8E0EE] rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                      <th className="py-2.5 px-3 w-10">SR</th>
                      <th className="py-2.5 px-3">Date / Time</th>
                      <th className="py-2.5 px-3">Bale No.</th>
                      <th className="py-2.5 px-3">Quality</th>
                      <th className="py-2.5 px-3">Transport</th>
                      <th className="py-2.5 px-3">Carrier</th>
                      <th className="py-2.5 px-3">Supervisor</th>
                      <th className="py-2.5 px-3">Invoice No.</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F3F7]">
                    {daybookMovements.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="py-12 text-center text-[#5C6B8A]"
                        >
                          No bale movements recorded for{' '}
                          <span className="font-mono font-medium text-[#14204A]">
                            {daybookDateLabel}
                          </span>
                          . Try clicking &ldquo;All Dates&rdquo; or switching to
                          Date Range.
                        </td>
                      </tr>
                    ) : (
                      daybookMovements.map((m, idx) => (
                        <tr key={m.id} className="hover:bg-[#F6F9FE]">
                          <td className="py-2.5 px-3 font-mono tabular-nums text-[#5C6B8A]">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-[#44537A]">
                            <div>{m.movementDate}</div>
                            {m.movementTime && (
                              <div className="text-[10px] text-[#8792A4]">
                                {m.movementTime}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-[#14204A] whitespace-nowrap">
                            {m.baleNumber}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-[#14204A]">
                              {m.quality && onOpenItemProfile ? (
                                m.quality
                                  .split(',')
                                  .map((part) => part.trim())
                                  .filter(Boolean)
                                  .map((qName, qIdx) => (
                                    <React.Fragment key={`db-${m.id}-q-${qIdx}`}>
                                      {qIdx > 0 && <span className="text-[#5C6B8A]">, </span>}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onOpenItemProfile({ itemName: qName });
                                        }}
                                        title={`Open ${qName} item profile`}
                                        className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                      >
                                        {qName}
                                      </button>
                                    </React.Fragment>
                                  ))
                              ) : (
                                m.quality
                              )}
                            </div>
                            {m.partyName && (
                              <div className="text-[11px] text-[#5C6B8A]">
                                {onOpenPartyProfile ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenPartyProfile({
                                        partyId: m.partyId,
                                        partyName: m.partyName,
                                      })
                                    }
                                    title={`Open ${m.partyName} profile`}
                                    className="font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                  >
                                    {m.partyName}
                                  </button>
                                ) : (
                                  <span className="font-bold font-sans text-[#14204A]">
                                    {m.partyName}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[#2D3B63]">
                            <div>{m.transport || '—'}</div>
                            {m.lrNumber && (
                              <div className="text-[10px] font-mono text-emerald-700 mt-0.5">
                                LR: {m.lrNumber}
                                {m.lrDate ? ` · ${m.lrDate}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[#2D3B63]">
                            {m.carrier || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-[#2D3B63]">
                            {m.supervisor || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap text-emerald-700">
                            {m.invoiceNumber || '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`font-semibold ${getBaleMovementStatusTextClass(
                                m.status
                              )}`}
                            >
                              {normalizeBaleMovementStatus(m.status)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
