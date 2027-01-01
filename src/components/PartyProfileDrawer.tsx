import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Building2,
  ClipboardList,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Hourglass,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  MessageSquarePlus,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Tag,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  Agent,
  BaleMovement,
  CurrencyCode,
  formatContactPhoneForRole,
  formatMoney,
  formatPartyDisplayName,
  formatPartyOrderNumber,
  formatPartyPackingSlipNumber,
  getActivePricelistsForParty,
  getBaleMovementStatusDotClass,
  getBaleMovementStatusTextClass,
  getPackingSlipDeliveryInfo,
  getPartyDisplayName,
  getPartyStatusDotClass,
  getPartyStatusTextClass,
  getPricelistEffectiveStatus,
  getPricelistStatusTextClass,
  getRolePermissions,
  getStatusTextClass,
  getTicketPriorityTextClass,
  INDIAN_STATES_AND_UTS,
  isPricelistCurrentlyActiveValid,
  isValidGmailAddress,
  isValidIndianState,
  MyDayReminderDraft,
  normalizeBaleMovementStatus,
  normalizeCityCode,
  OrderStatus,
  PackingSlip,
  PARTY_ACCOUNT_STATUSES,
  Party,
  PartyAccountStatus,
  PartyFormPayload,
  Pricelist,
  SalesOrder,
  stripCityCodeSuffix,
  suggestCityCode,
  SupportTicket,
  TRANSPORTERS,
  UserRole,
} from '../types';
import { computePartyCreditSnapshot } from '../utils/tallyEngine';
import { suggestUsername } from '../utils/mentions';
import { CircleProgress } from './CircleProgress';
import { UsernameInput } from './MentionComposer';
import { PartyGroupFields } from './PartyGroupFields';

export type PartyProfileTab =
  | 'overview'
  | 'pending'
  | 'transactions'
  | 'dispatch'
  | 'pricelists'
  | 'tickets';

interface PartyProfileDrawerProps {
  party: Party | null;
  allParties?: Party[];
  agents?: Agent[];
  masterTransports?: string[];
  role: UserRole;
  currency: CurrencyCode;
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  pricelists: Pricelist[];
  tickets: SupportTicket[];
  onClose: () => void;
  onOpenOrder: (orderId: string) => void;
  onOpenNewOrderForParty: (partyId: string) => void;
  onOpenBalanceReport: (partyId: string) => void;
  onOpenNewTicketForParty: (partyId: string) => void;
  onOpenTicket: (ticketId: string) => void;
  onOpenPackingSlip: (slipId: string) => void;
  onOpenBaleMovement: (baleNumber: string) => void;
  onOpenFilteredOrdersView: (partyId: string) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onRemindInMyDay?: (draft: MyDayReminderDraft) => void;
  onUpdateParty?: (party: Party, updates: PartyFormPayload) => Promise<void>;
  onCreateTransportInline?: (input: {
    name: string;
    city: string;
    phone: string;
  }) => Promise<string>;
}

interface PendingLineItemRow {
  orderId: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  orderDate: string;
  dueDate: string;
  orderStatus: OrderStatus;
  priority: string;
  itemName: string;
  sku: string;
  shade: string;
  unit: string;
  orderedQty: number;
  dispatchedQty: number;
  pendingQty: number;
  rate: number;
  pendingValue: number;
}

interface ActivityTimelineItem {
  id: string;
  date: string;
  kind: 'Order' | 'Packing Slip' | 'Bale' | 'Ticket';
  ref: string;
  title: string;
  detail: string;
  statusLabel: string;
  statusClass: string;
  onClick: () => void;
}

export const PartyProfileDrawer: React.FC<PartyProfileDrawerProps> = ({
  party,
  allParties = [],
  agents = [],
  masterTransports = [],
  role,
  currency,
  orders,
  packingSlips,
  baleMovements,
  pricelists,
  tickets,
  onClose,
  onOpenOrder,
  onOpenNewOrderForParty,
  onOpenBalanceReport,
  onOpenNewTicketForParty,
  onOpenTicket,
  onOpenPackingSlip,
  onOpenBaleMovement,
  onOpenFilteredOrdersView,
  onOpenItemProfile,
  onRemindInMyDay,
  onUpdateParty,
  onCreateTransportInline,
}) => {
  const [activeTab, setActiveTab] = useState<PartyProfileTab>('overview');
  const [txSearch, setTxSearch] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState<'ALL' | OrderStatus>('ALL');

  // Inline Edit Party Profile overlay state
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editCityCode, setEditCityCode] = useState('');
  const [editCityCodeTouched, setEditCityCodeTouched] = useState(false);
  const [editState, setEditState] = useState('');
  const [editPartyGroup, setEditPartyGroup] = useState('');
  const [editPartySubGroup, setEditPartySubGroup] = useState('');
  const [editGstin, setEditGstin] = useState('');
  const [editContactName, setEditContactName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPreferredTransport, setEditPreferredTransport] = useState('');
  const [editBookingStation, setEditBookingStation] = useState('');
  const [editCreditLimit, setEditCreditLimit] = useState('');
  const [editCreditDays, setEditCreditDays] = useState('');
  const [editAgentId, setEditAgentId] = useState('');
  const [editPortalGmail, setEditPortalGmail] = useState('');
  const [editPortalEnabled, setEditPortalEnabled] = useState(true);
  const [editAccountStatus, setEditAccountStatus] =
    useState<PartyAccountStatus>('Active');
  const [editActivePricelistIds, setEditActivePricelistIds] = useState<string[]>([]);
  const [editLegacyPricelistIds, setEditLegacyPricelistIds] = useState<string[]>([]);
  const [editDefaultPricelistId, setEditDefaultPricelistId] = useState('');
  const [editPricelistSearch, setEditPricelistSearch] = useState('');
  const [showInlineTransport, setShowInlineTransport] = useState(false);
  const [inlineTransportName, setInlineTransportName] = useState('');
  const [inlineTransportCity, setInlineTransportCity] = useState('');
  const [inlineTransportPhone, setInlineTransportPhone] = useState('');
  const [savingInlineTransport, setSavingInlineTransport] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Reset sub-filters when switching to a different party
  useEffect(() => {
    if (party?.id) {
      setActiveTab('overview');
      setTxSearch('');
      setTxStatusFilter('ALL');
      setEditOpen(false);
      setEditError(null);
    }
  }, [party?.id]);

  // Close edit overlay first on Escape, otherwise close drawer
  useEffect(() => {
    if (!party) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (editOpen) {
          setEditOpen(false);
        } else {
          onClose();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [party, editOpen, onClose]);

  const perms = getRolePermissions(role);
  const canEditParty = perms.canManageParties && Boolean(onUpdateParty);

  const activeValidPricelists = useMemo(
    () =>
      pricelists
        .filter((pl) => isPricelistCurrentlyActiveValid(pl))
        .sort((a, b) => a.pricelistNumber.localeCompare(b.pricelistNumber)),
    [pricelists]
  );

  const filteredEditPricelists = useMemo(() => {
    const q = editPricelistSearch.trim().toLowerCase();
    if (!q) return activeValidPricelists;
    return activeValidPricelists.filter((pl) =>
      `${pl.pricelistNumber} ${pl.name} ${pl.paymentTerms}`
        .toLowerCase()
        .includes(q)
    );
  }, [activeValidPricelists, editPricelistSearch]);

  const keptLegacyPricelists = useMemo(
    () =>
      editLegacyPricelistIds
        .map((id) => pricelists.find((pl) => pl.id === id))
        .filter((pl): pl is Pricelist => Boolean(pl)),
    [editLegacyPricelistIds, pricelists]
  );

  const transportOptions = useMemo(() => {
    const seen = new Map<string, string>();
    const add = (raw?: string) => {
      const clean = (raw || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    };
    masterTransports.forEach((name) => add(name));
    TRANSPORTERS.forEach((name) => add(name));
    allParties.forEach((p) => add(p.preferredTransport));
    add(party?.preferredTransport);
    add(editPreferredTransport);
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [masterTransports, allParties, party?.preferredTransport, editPreferredTransport]);

  function openEditPartyForm() {
    if (!party || !canEditParty) return;
    const resolvedCityCode = normalizeCityCode(
      party.cityCode || suggestCityCode(party.city || '')
    );
    const taggedForParty = pricelists.filter((pl) => pl.partyIds.includes(party.id));
    const activeIds = taggedForParty
      .filter((pl) => isPricelistCurrentlyActiveValid(pl))
      .map((pl) => pl.id);
    const legacyIds = taggedForParty
      .filter((pl) => !isPricelistCurrentlyActiveValid(pl))
      .map((pl) => pl.id);
    const resolvedDefault =
      party.defaultPricelistId && activeIds.includes(party.defaultPricelistId)
        ? party.defaultPricelistId
        : activeIds[0] || '';

    setEditName(stripCityCodeSuffix(party.name, resolvedCityCode));
    setEditUsername(
      party.username || suggestUsername(party.name, party.portalGmail || party.code)
    );
    setEditCode(party.code);
    setEditCity(party.city || '');
    setEditCityCode(resolvedCityCode);
    setEditCityCodeTouched(Boolean(party.cityCode));
    setEditState(party.state || '');
    setEditPartyGroup(party.partyGroup || '');
    setEditPartySubGroup(party.partySubGroup || '');
    setEditGstin(party.gstin || '');
    setEditContactName(party.contactName || '');
    setEditPhone(perms.canViewFullContactPhones ? party.phone || '' : '');
    setEditPreferredTransport(party.preferredTransport || '');
    setEditBookingStation(party.bookingStation || '');
    setEditCreditLimit(
      party.creditLimit && party.creditLimit > 0 ? String(party.creditLimit) : ''
    );
    setEditCreditDays(
      party.creditDays && party.creditDays > 0 ? String(party.creditDays) : ''
    );
    setEditAgentId(party.agentId || '');
    setEditPortalGmail(party.portalGmail || '');
    setEditPortalEnabled(Boolean(party.portalEnabled));
    setEditAccountStatus(party.accountStatus || 'Active');
    setEditActivePricelistIds(activeIds);
    setEditLegacyPricelistIds(legacyIds);
    setEditDefaultPricelistId(resolvedDefault);
    setEditPricelistSearch('');
    setShowInlineTransport(false);
    setInlineTransportName('');
    setInlineTransportCity('');
    setInlineTransportPhone('');
    setEditError(null);
    setEditOpen(true);
  }

  function handleToggleEditPricelist(plId: string) {
    setEditActivePricelistIds((prev) => {
      const exists = prev.includes(plId);
      const next = exists ? prev.filter((id) => id !== plId) : [...prev, plId];
      if (!exists) {
        if (!editDefaultPricelistId || !next.includes(editDefaultPricelistId)) {
          setEditDefaultPricelistId(plId);
        }
      } else if (editDefaultPricelistId === plId) {
        setEditDefaultPricelistId(next[0] || '');
      }
      return next;
    });
  }

  function handleSelectPrimaryEditPricelist(plId: string) {
    setEditActivePricelistIds((prev) =>
      prev.includes(plId) ? prev : [...prev, plId]
    );
    setEditDefaultPricelistId(plId);
  }

  async function handleSaveInlineTransport() {
    if (!onCreateTransportInline) return;
    const cleanName = inlineTransportName.trim();
    if (!cleanName) {
      setEditError('Enter a Transport Name to add to the common Transport Master.');
      return;
    }
    setEditError(null);
    setSavingInlineTransport(true);
    try {
      const createdName = await onCreateTransportInline({
        name: cleanName,
        city: inlineTransportCity.trim(),
        phone: inlineTransportPhone.trim(),
      });
      setEditPreferredTransport(createdName);
      setShowInlineTransport(false);
      setInlineTransportName('');
      setInlineTransportCity('');
      setInlineTransportPhone('');
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Could not save new transport.'
      );
    } finally {
      setSavingInlineTransport(false);
    }
  }

  async function handleSavePartyEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!party || !onUpdateParty) return;
    setEditError(null);
    const cleanCityCode = normalizeCityCode(editCityCode);
    const cleanName = stripCityCodeSuffix(editName.trim(), cleanCityCode);
    const cleanCode = editCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const cleanGmail = editPortalGmail.trim().toLowerCase();

    if (!cleanName || cleanCode.length < 2) {
      setEditError(
        'Party name and a 2–12 character alphanumeric code are required.'
      );
      return;
    }

    if (!isValidIndianState(editState)) {
      setEditError('Select an Indian State / Union Territory for this party.');
      return;
    }

    const duplicateCode = allParties.find(
      (p) => p.code.toUpperCase() === cleanCode && p.id !== party.id
    );
    if (duplicateCode) {
      setEditError(
        `Party code "${cleanCode}" is already used by ${getPartyDisplayName(duplicateCode)}.`
      );
      return;
    }

    if (cleanGmail && !isValidGmailAddress(cleanGmail)) {
      setEditError('Client Portal Gmail must be a valid @gmail.com address.');
      return;
    }

    const combinedTaggedIds = Array.from(
      new Set([...editActivePricelistIds, ...editLegacyPricelistIds])
    );
    const resolvedDefaultId =
      editDefaultPricelistId &&
      editActivePricelistIds.includes(editDefaultPricelistId)
        ? editDefaultPricelistId
        : editActivePricelistIds[0] || '';

    setSavingEdit(true);
    try {
      const payload: PartyFormPayload = {
        name: cleanName,
        username: editUsername.trim(),
        code: cleanCode,
        city: editCity.trim(),
        cityCode: cleanCityCode,
        state: editState,
        partyGroup: editPartyGroup.trim(),
        partySubGroup: editPartySubGroup.trim(),
        gstin: editGstin.trim().toUpperCase(),
        contactName: editContactName.trim(),
        phone: !perms.canViewFullContactPhones
          ? party.phone || ''
          : editPhone.trim(),
        portalGmail: cleanGmail,
        portalEnabled: Boolean(editPortalEnabled && cleanGmail),
        accountStatus: editAccountStatus,
        preferredTransport: editPreferredTransport.trim(),
        bookingStation: editBookingStation.trim(),
        creditLimit: Math.max(0, Number(editCreditLimit) || 0),
        creditDays: Math.max(0, Math.floor(Number(editCreditDays) || 0)),
        agentId: editAgentId || '',
        taggedPricelistIds: combinedTaggedIds,
        defaultPricelistId: resolvedDefaultId,
      };
      await onUpdateParty(party, payload);
      setEditOpen(false);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Could not update party profile.'
      );
    } finally {
      setSavingEdit(false);
    }
  }

  const partyData = useMemo(() => {
    if (!party) return null;

    const partyNameLower = party.name.trim().toLowerCase();
    const partyDisplayLower = getPartyDisplayName(party).trim().toLowerCase();

    const partyOrders = orders
      .filter((o) => o.partyId === party.id)
      .sort((a, b) => (b.orderDate || '').localeCompare(a.orderDate || ''));

    const nonCancelledOrders = partyOrders.filter((o) => o.status !== 'Cancelled');
    const pendingOrders = partyOrders.filter(
      (o) =>
        o.status === 'Draft' ||
        o.status === 'Open' ||
        o.status === 'Partially Shipped' ||
        o.status === 'Ready to Close'
    );
    const closedOrders = partyOrders.filter((o) => o.status === 'Closed');
    const draftOrders = partyOrders.filter((o) => o.status === 'Draft');
    const cancelledOrders = partyOrders.filter((o) => o.status === 'Cancelled');

    let totalOrderValue = 0;
    let totalOrderedQty = 0;
    let totalDispatchedQty = 0;
    let totalPendingQty = 0;
    let totalPendingValue = 0;
    let billedInvoicedValue = 0;
    const pendingLines: PendingLineItemRow[] = [];

    for (const order of nonCancelledOrders) {
      totalOrderValue += Number(order.totalAmount) || 0;
      totalOrderedQty += Number(order.totalOrderedQty) || 0;
      totalDispatchedQty += Number(order.totalDispatchedQty) || 0;

      if (order.invoiceNumber?.trim()) {
        billedInvoicedValue += Number(order.totalAmount) || 0;
      }

      if (order.status !== 'Closed') {
        for (const line of order.lineItems || []) {
          const ordered = Math.max(0, Number(line.orderedQty) || 0);
          const dispatched = Math.max(0, Number(line.dispatchedQty) || 0);
          const pending = Math.max(0, ordered - dispatched);
          if (pending > 0) {
            const rate = Number(line.rate) || 0;
            const pendingVal = Math.round(pending * rate * 1.05);
            totalPendingQty += pending;
            totalPendingValue += pendingVal;
            pendingLines.push({
              orderId: order.id,
              globalOrderNumber: order.globalOrderNumber,
              partyOrderNumber: order.partyOrderNumber,
              orderDate: order.orderDate,
              dueDate: order.dueDate,
              orderStatus: order.status,
              priority: order.priority,
              itemName: line.itemName,
              sku: line.sku || '',
              shade: line.shade || 'Standard',
              unit: line.unit || 'Mtr',
              orderedQty: ordered,
              dispatchedQty: dispatched,
              pendingQty: pending,
              rate,
              pendingValue: pendingVal,
            });
          }
        }
      }
    }

    const fulfillmentPct =
      totalOrderedQty > 0
        ? Math.min(100, Math.round((totalDispatchedQty / totalOrderedQty) * 100))
        : 0;

    const partyPackingSlips = packingSlips
      .filter(
        (s) =>
          s.partyId === party.id ||
          (s.partyName &&
            (s.partyName.trim().toLowerCase() === partyNameLower ||
              s.partyName.trim().toLowerCase() === partyDisplayLower))
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const partyBales = baleMovements
      .filter(
        (bm) =>
          bm.partyId === party.id ||
          (bm.partyName &&
            (bm.partyName.trim().toLowerCase() === partyNameLower ||
              bm.partyName.trim().toLowerCase() === partyDisplayLower))
      )
      .sort((a, b) => (b.movementDate || '').localeCompare(a.movementDate || ''));

    const deliveredBalesCount = partyBales.filter(
      (bm) => normalizeBaleMovementStatus(bm.status) === 'LR Received'
    ).length;
    const inTransitBalesCount = partyBales.filter(
      (bm) => normalizeBaleMovementStatus(bm.status) === 'To Transport'
    ).length;

    const partyPricelists = pricelists
      .filter((pl) => pl.partyIds.includes(party.id))
      .sort((a, b) => {
        const aDefault = a.id === party.defaultPricelistId ? 0 : 1;
        const bDefault = b.id === party.defaultPricelistId ? 0 : 1;
        if (aDefault !== bDefault) return aDefault - bDefault;
        return (b.validUntil || '').localeCompare(a.validUntil || '');
      });

    const activePricelists = getActivePricelistsForParty(
      pricelists,
      party.id,
      party.defaultPricelistId
    );

    const partyTickets = tickets.filter((t) => t.partyId === party.id);
    const openTicketsCount = partyTickets.filter(
      (t) => t.status !== 'Resolved'
    ).length;

    // Unified recent commercial timeline
    const timeline: ActivityTimelineItem[] = [];
    for (const o of partyOrders.slice(0, 8)) {
      timeline.push({
        id: `so-${o.id}`,
        date: o.orderDate || '',
        kind: 'Order',
        ref: `${o.globalOrderNumber} / ${o.partyOrderNumber}`,
        title: `${o.lineItems.length} ${o.lineItems.length === 1 ? 'item' : 'items'}${o.poRef ? ` · PO ${o.poRef}` : ''}`,
        detail: `${o.totalDispatchedQty.toLocaleString('en-IN')}/${o.totalOrderedQty.toLocaleString('en-IN')} qty · ${formatMoney(o.totalAmount, currency)}`,
        statusLabel: o.status,
        statusClass: getStatusTextClass(o.status),
        onClick: () => onOpenOrder(o.id),
      });
    }
    for (const slip of partyPackingSlips.slice(0, 5)) {
      const delivery = getPackingSlipDeliveryInfo(slip, baleMovements);
      timeline.push({
        id: `ps-${slip.id}`,
        date: slip.date || '',
        kind: 'Packing Slip',
        ref: slip.serialNumber,
        title: `${slip.baleCount || 0} bales · ${slip.totalQuantity.toLocaleString('en-IN')} qty${slip.orderNumber ? ` · ${slip.orderNumber}` : ''}`,
        detail: `${slip.transport || 'Transport —'}${slip.lrNumber ? ` · LR ${slip.lrNumber}` : ''}`,
        statusLabel: delivery.label,
        statusClass: delivery.textClass,
        onClick: () => {
          onClose();
          onOpenPackingSlip(slip.id);
        },
      });
    }
    for (const bm of partyBales.slice(0, 5)) {
      timeline.push({
        id: `bm-${bm.id}`,
        date: bm.movementDate || '',
        kind: 'Bale',
        ref: bm.baleNumber,
        title: bm.quality || 'Bale Dispatch',
        detail: `${bm.transport || '—'}${bm.carrier ? ` · ${bm.carrier}` : ''}${bm.invoiceNumber ? ` · INV ${bm.invoiceNumber}` : ''}`,
        statusLabel: bm.status,
        statusClass: getBaleMovementStatusTextClass(bm.status),
        onClick: () => {
          onClose();
          onOpenBaleMovement(bm.baleNumber);
        },
      });
    }
    for (const t of partyTickets.slice(0, 4)) {
      timeline.push({
        id: `tk-${t.id}`,
        date: '',
        kind: 'Ticket',
        ref: t.ticketNumber,
        title: t.subject,
        detail: `${t.category}${t.orderRef ? ` · ${t.orderRef}` : ''}`,
        statusLabel: t.status,
        statusClass:
          t.status === 'Resolved'
            ? 'text-emerald-700'
            : t.status === 'In Progress'
            ? 'text-[#C8102E]'
            : 'text-amber-700',
        onClick: () => {
          onClose();
          onOpenTicket(t.id);
        },
      });
    }

    timeline.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return {
      partyOrders,
      nonCancelledOrders,
      pendingOrders,
      closedOrders,
      draftOrders,
      cancelledOrders,
      totalOrderValue,
      billedInvoicedValue,
      totalOrderedQty,
      totalDispatchedQty,
      totalPendingQty,
      totalPendingValue,
      fulfillmentPct,
      pendingLines,
      partyPackingSlips,
      partyBales,
      deliveredBalesCount,
      inTransitBalesCount,
      partyPricelists,
      activePricelists,
      partyTickets,
      openTicketsCount,
      timeline: timeline.slice(0, 12),
    };
  }, [
    party,
    orders,
    packingSlips,
    baleMovements,
    pricelists,
    tickets,
    currency,
    onClose,
    onOpenOrder,
    onOpenPackingSlip,
    onOpenBaleMovement,
    onOpenTicket,
  ]);

  const filteredTransactions = useMemo(() => {
    if (!partyData) return [];
    const q = txSearch.trim().toLowerCase();
    return partyData.partyOrders.filter((o) => {
      if (txStatusFilter !== 'ALL' && o.status !== txStatusFilter) return false;
      if (!q) return true;
      const lineStr = (o.lineItems || [])
        .map((l) => `${l.itemName} ${l.sku} ${l.shade}`)
        .join(' ');
      const hay = `${o.globalOrderNumber} ${o.partyOrderNumber} ${o.poRef} ${o.invoiceNumber} ${o.lrNumber} ${lineStr}`.toLowerCase();
      return hay.includes(q);
    });
  }, [partyData, txSearch, txStatusFilter]);

  if (!party || !partyData) return null;

  const partyDisplayName = getPartyDisplayName(party);
  const accountStatus = party.accountStatus || 'Active';

  const tabs: Array<{ id: PartyProfileTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview' },
    {
      id: 'pending',
      label: 'Pending Orders',
      count: partyData.pendingOrders.length,
    },
    {
      id: 'transactions',
      label: 'Transactions',
      count: partyData.partyOrders.length,
    },
    {
      id: 'dispatch',
      label: 'Packing & Bales',
      count: partyData.partyPackingSlips.length + partyData.partyBales.length,
    },
    {
      id: 'pricelists',
      label: 'Pricelists',
      count: partyData.partyPricelists.length,
    },
    {
      id: 'tickets',
      label: 'CRM Tickets',
      count: partyData.partyTickets.length,
    },
  ];

  const txTotals = filteredTransactions.reduce(
    (acc, o) => {
      if (o.status === 'Cancelled') return acc;
      acc.ordered += o.totalOrderedQty || 0;
      acc.dispatched += o.totalDispatchedQty || 0;
      acc.pending += Math.max(0, (o.totalOrderedQty || 0) - (o.totalDispatchedQty || 0));
      acc.value += o.totalAmount || 0;
      return acc;
    },
    { ordered: 0, dispatched: 0, pending: 0, value: 0 }
  );

  return (
    <div
      className="fixed inset-0 z-[45] bg-[#1B2A5E]/40 backdrop-blur-[1px] flex justify-end print:hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${partyDisplayName} Party Profile`}
        className="w-full max-w-5xl bg-[#F4F6FA] h-full border-l border-[#D8E0EE] shadow-[0_24px_64px_-16px_rgba(20,32,74,0.28)] flex flex-col overflow-hidden"
      >
        {/* Top Profile Header */}
        <header className="bg-white border-b border-[#D8E0EE] px-5 sm:px-7 py-4 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#14204A] tracking-[-0.02em] truncate">
                  <button
                    type="button"
                    onClick={() => {
                      if (canEditParty) {
                        openEditPartyForm();
                      } else {
                        setActiveTab('overview');
                      }
                    }}
                    title={
                      canEditParty
                        ? `Click to edit ${partyDisplayName} profile`
                        : `View ${partyDisplayName} overview`
                    }
                    className="group inline-flex items-center gap-1.5 max-w-full text-left text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-4 decoration-[#C8102E]/60 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/40 rounded"
                  >
                    <span className="truncate">{partyDisplayName}</span>
                    {canEditParty && (
                      <Pencil className="w-3.5 h-3.5 text-[#8A96B3] group-hover:text-[#C8102E] transition-colors shrink-0" />
                    )}
                  </button>
                </h2>
                <span className="font-mono text-xs font-semibold text-[#C8102E]">
                  {party.code}
                </span>
                {party.username && (
                  <span className="font-mono text-xs font-medium text-[#A51931]">
                    @{party.username}
                  </span>
                )}
                <span aria-hidden="true" className="text-[#C6D2E6]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${getPartyStatusDotClass(
                      accountStatus
                    )}`}
                  />
                  <span
                    className={`font-medium ${getPartyStatusTextClass(
                      accountStatus
                    )}`}
                  >
                    {accountStatus}
                  </span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C6B8A]">
                {party.city && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#8A96B3]" />
                    {party.city}
                    {party.cityCode ? (
                      <span className="font-mono text-[#2D3B63]">({party.cityCode})</span>
                    ) : null}
                  </span>
                )}
                {party.gstin && (
                  <>
                    <span aria-hidden="true" className="text-[#C6D2E6]">
                      ·
                    </span>
                    <span className="font-mono text-[#2D3B63]">
                      GSTIN {party.gstin}
                    </span>
                  </>
                )}
                {party.contactName && (
                  <>
                    <span aria-hidden="true" className="text-[#C6D2E6]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <UserIcon className="w-3.5 h-3.5 text-[#8A96B3]" />
                      {party.contactName}
                    </span>
                  </>
                )}
                {party.phone && (
                  <>
                    <span aria-hidden="true" className="text-[#C6D2E6]">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[#2D3B63]">
                      <Phone className="w-3 h-3 text-[#8A96B3]" />
                      {formatContactPhoneForRole(party.phone, role)}
                    </span>
                  </>
                )}
                {party.preferredTransport && (
                  <>
                    <span aria-hidden="true" className="text-[#C6D2E6]">
                      ·
                    </span>
                    <span
                      className="inline-flex items-center gap-1 text-[#2D3B63]"
                      title="Preferred Transport"
                    >
                      <Truck className="w-3.5 h-3.5 text-[#8A96B3]" />
                      {party.preferredTransport}
                    </span>
                  </>
                )}
                {party.bookingStation && (
                  <>
                    <span aria-hidden="true" className="text-[#C6D2E6]">
                      ·
                    </span>
                    <span
                      className="inline-flex items-center gap-1 text-[#2D3B63]"
                      title="Booking Station"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#8A96B3]" />
                      Station: {party.bookingStation}
                    </span>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close party profile"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quick Action Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {perms.canCreateOrders && (
                <button
                  type="button"
                  onClick={() => onOpenNewOrderForParty(party.id)}
                  className="btn-primary px-3 py-1.5 text-xs whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {role === 'client' ? 'Request Draft Order' : 'New Sales Order'}
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenBalanceReport(party.id)}
                className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Balance Due Statement
              </button>

              <button
                type="button"
                onClick={() => onOpenNewTicketForParty(party.id)}
                className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
              >
                <MessageSquarePlus className="w-3.5 h-3.5 text-[#C8102E]" />
                Raise CRM Ticket
              </button>

              {onRemindInMyDay && (
                <button
                  type="button"
                  onClick={() =>
                    onRemindInMyDay({
                      title: `Follow up with ${partyDisplayName}`,
                      notes: [
                        `Party Code: ${party.code}`,
                        party.city ? `City: ${party.city}` : '',
                        partyData.totalPendingQty > 0
                          ? `Pending Balance: ${partyData.totalPendingQty.toLocaleString('en-IN')} qty (${formatMoney(partyData.totalPendingValue, currency)})`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · '),
                      linkedEntityType: 'party',
                      linkedEntityId: party.id,
                      linkedEntityLabel: party.code
                        ? `${partyDisplayName} (${party.code})`
                        : partyDisplayName,
                      sourceLabel: `Party ${party.code}`,
                    })
                  }
                  className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
                >
                  <BellRing className="w-3.5 h-3.5 text-[#C8102E]" />
                  Remind in My Day
                </button>
              )}

              {canEditParty && (
                <button
                  type="button"
                  onClick={openEditPartyForm}
                  className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5 text-[#14204A]" />
                  Edit Party Profile
                </button>
              )}

              {perms.isStaff && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFilteredOrdersView(party.id);
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#5C6B8A]" />
                  Open in Sales Orders
                </button>
              )}
            </div>

            {party.portalGmail && (
              <div className="text-[11px] text-[#5C6B8A] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#8A96B3]" />
                <span className="font-mono text-[#2D3B63]">{party.portalGmail}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    party.portalEnabled
                      ? 'text-emerald-700 font-medium'
                      : 'text-[#5C6B8A]'
                  }
                >
                  {party.portalEnabled ? 'Portal Active' : 'Portal Disabled'}
                </span>
              </div>
            )}
          </div>
        </header>

        {/* Executive KPI Summary Strip */}
        <section className="bg-white border-b border-[#D8E0EE] grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#D8E0EE] shrink-0">
          <div className="px-4 py-3 space-y-0.5">
            <div className="text-[11px] text-[#5C6B8A]">Total Business</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[#14204A]">
              {formatMoney(partyData.totalOrderValue, currency)}
            </div>
            <div className="text-[11px] text-[#5C6B8A] tabular-nums">
              {partyData.nonCancelledOrders.length} orders · {partyData.closedOrders.length} closed
            </div>
          </div>

          <div className="px-4 py-3 space-y-0.5">
            <div className="text-[11px] text-[#5C6B8A]">Pending Balance Qty</div>
            <div
              className={`text-base font-semibold font-mono tabular-nums ${
                partyData.totalPendingQty > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {partyData.totalPendingQty.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-[#5C6B8A] tabular-nums">
              {partyData.pendingOrders.length} active{' '}
              {partyData.pendingOrders.length === 1 ? 'order' : 'orders'}
            </div>
          </div>

          <div className="px-4 py-3 space-y-0.5">
            <div className="text-[11px] text-[#5C6B8A]">Pending Value (Est.)</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[#C8102E]">
              {formatMoney(partyData.totalPendingValue, currency)}
            </div>
            <div className="text-[11px] text-[#5C6B8A] tabular-nums">
              Invoiced: {formatMoney(partyData.billedInvoicedValue, currency)}
            </div>
          </div>

          <div className="px-4 py-3 space-y-0.5">
            <div className="text-[11px] text-[#5C6B8A]">Fulfillment &amp; Dispatch</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[#14204A]">
              {partyData.fulfillmentPct}%
            </div>
            <div className="text-[11px] text-[#5C6B8A] tabular-nums">
              {partyData.totalDispatchedQty.toLocaleString('en-IN')} /{' '}
              {partyData.totalOrderedQty.toLocaleString('en-IN')} qty
            </div>
          </div>

          <div className="px-4 py-3 space-y-0.5 col-span-2 md:col-span-1">
            <div className="text-[11px] text-[#5C6B8A]">Logistics &amp; Support</div>
            <div className="text-base font-semibold font-mono tabular-nums text-[#14204A]">
              {partyData.partyBales.length} bales
            </div>
            <div className="text-[11px] text-[#5C6B8A] tabular-nums">
              {partyData.partyPackingSlips.length} slips · {partyData.openTicketsCount} open CRM
            </div>
          </div>
        </section>

        {/* Sub-Navigation Tabs */}
        <div className="bg-[#F4F6FA] border-b border-[#D8E0EE] px-5 sm:px-7 py-2.5 shrink-0 overflow-x-auto">
          <div className="arcline-segmented inline-flex">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`arcline-tab whitespace-nowrap shrink-0 ${
                    active ? 'arcline-tab-active' : ''
                  }`}
                >
                  {tab.label}
                  {typeof tab.count === 'number' && (
                    <span className="ml-1.5 font-mono tabular-nums text-[11px] opacity-70">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Row 1: Commercial Profile + Fulfillment Snapshot */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Party Master Details */}
                <div className="lg:col-span-7 bg-white border border-[#D8E0EE] rounded-lg p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E8EEF7] pb-2.5">
                    <h3 className="text-xs font-semibold text-[#14204A] flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#C8102E]" />
                      Party Profile &amp; Numbering Sequence
                    </h3>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[11px] text-[#5C6B8A]">
                        Code {party.code}
                      </span>
                      {canEditParty && (
                        <button
                          type="button"
                          onClick={openEditPartyForm}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14204A] hover:text-[#C8102E] transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      )}
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3.5 text-xs">
                    <div>
                      <dt className="text-[11px] text-[#5C6B8A]">Contact Person</dt>
                      <dd className="font-medium text-[#14204A] mt-0.5">
                        {party.contactName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#5C6B8A]">Phone</dt>
                      <dd className="font-mono text-[#14204A] mt-0.5">
                        {formatContactPhoneForRole(party.phone, role) || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#5C6B8A]">City / Code</dt>
                      <dd className="font-medium text-[#14204A] mt-0.5">
                        {party.city || '—'}
                        {party.cityCode ? (
                          <span className="ml-1.5 font-mono text-[11px] text-[#C8102E]">
                            {party.cityCode}
                          </span>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#5C6B8A]">GSTIN</dt>
                      <dd className="font-mono text-[#14204A] mt-0.5 break-all">
                        {party.gstin || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#5C6B8A]">Next Party SO#</dt>
                      <dd className="font-mono font-medium text-[#C8102E] mt-0.5">
                        {formatPartyOrderNumber(party.code, party.nextOrderSeq || 1)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#5C6B8A]">Next Packing Slip#</dt>
                      <dd className="font-mono text-[#2D3B63] mt-0.5">
                        {formatPartyPackingSlipNumber(
                          party.code,
                          party.nextPackingSlipSeq || 1
                        )}
                      </dd>
                    </div>
                    <div className="col-span-2 sm:col-span-2">
                      <dt className="text-[11px] text-[#5C6B8A]">Client Portal Gmail</dt>
                      <dd className="font-mono text-[#14204A] mt-0.5 truncate">
                        {party.portalGmail || 'Not configured'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#5C6B8A]">Active Rate Cards</dt>
                      <dd className="font-medium text-[#14204A] mt-0.5">
                        {partyData.activePricelists.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab('pricelists')}
                            className="text-[#C8102E] hover:underline cursor-pointer"
                          >
                            {partyData.activePricelists[0].pricelistNumber}
                            {partyData.activePricelists.length > 1
                              ? ` +${partyData.activePricelists.length - 1}`
                              : ''}
                          </button>
                        ) : (
                          <span className="text-[#5C6B8A]">Standard Rates</span>
                        )}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Fulfillment Ring & Order Status Breakdown */}
                <div className="lg:col-span-5 bg-white border border-[#D8E0EE] rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <CircleProgress
                      percentage={partyData.fulfillmentPct}
                      size={74}
                      strokeWidth={5.5}
                      label="Overall Fulfillment"
                      sublabel={`${partyData.totalDispatchedQty.toLocaleString('en-IN')} of ${partyData.totalOrderedQty.toLocaleString('en-IN')} units`}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E8EEF7] text-xs">
                    <div>
                      <div className="text-[11px] text-[#5C6B8A]">Draft</div>
                      <div className="font-mono tabular-nums font-semibold text-amber-700 mt-0.5">
                        {partyData.draftOrders.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6B8A]">In Progress</div>
                      <div className="font-mono tabular-nums font-semibold text-[#14204A] mt-0.5">
                        {partyData.pendingOrders.length - partyData.draftOrders.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6B8A]">Closed</div>
                      <div className="font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">
                        {partyData.closedOrders.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6B8A]">Bales Delivered</div>
                      <div className="font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">
                        {partyData.deliveredBalesCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6B8A]">In Transit</div>
                      <div className="font-mono tabular-nums font-semibold text-[#C8102E] mt-0.5">
                        {partyData.inTransitBalesCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C6B8A]">Cancelled</div>
                      <div className="font-mono tabular-nums font-semibold text-[#5C6B8A] mt-0.5">
                        {partyData.cancelledOrders.length}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tally Credit Utilization & Bill-wise Ageing Split */}
              {(() => {
                const creditSnap = computePartyCreditSnapshot(party, orders, 0);
                const barWidth = Math.min(100, creditSnap.utilizationPct);
                return (
                  <div className="bg-white border border-[#D8E0EE] rounded-lg p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8EEF7] pb-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <ShieldCheck
                          className={`w-4 h-4 shrink-0 ${
                            creditSnap.exceedsLimit || creditSnap.hasOverdueBreach
                              ? 'text-[#C8102E]'
                              : 'text-[#14204A]'
                          }`}
                        />
                        <h3 className="text-xs font-semibold text-[#14204A]">
                          Credit Control &amp; Active Order Ageing
                        </h3>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#5C6B8A]">
                        Limit:{' '}
                        <strong className="text-[#14204A]">
                          {creditSnap.creditLimit > 0
                            ? formatMoney(creditSnap.creditLimit, currency)
                            : 'Unlimited'}
                        </strong>
                        {' · '}
                        Terms:{' '}
                        <strong className="text-[#14204A]">
                          {creditSnap.creditDays > 0
                            ? `${creditSnap.creditDays} days`
                            : 'No limit'}
                        </strong>
                      </div>
                    </div>

                    {creditSnap.creditLimit > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className="text-[#5C6B8A]">
                            Active Exposure:{' '}
                            <strong className="text-[#14204A]">
                              {formatMoney(creditSnap.currentExposure, currency)}
                            </strong>
                          </span>
                          <span
                            className={
                              creditSnap.exceedsLimit
                                ? 'text-[#C8102E] font-semibold'
                                : 'text-[#2D3B63] font-medium'
                            }
                          >
                            {creditSnap.exceedsLimit
                              ? `Exceeded by ${formatMoney(creditSnap.excessAmount, currency)}`
                              : `Available: ${formatMoney(creditSnap.availableHeadroom, currency)} (${creditSnap.utilizationPct}% used)`}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#EEF2F8] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${
                              creditSnap.exceedsLimit
                                ? 'bg-[#C8102E]'
                                : creditSnap.utilizationPct >= 80
                                ? 'bg-amber-500'
                                : 'bg-[#14204A]'
                            }`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                      {creditSnap.ageingBuckets.map((bucket) => {
                        const isHighAge =
                          (bucket.key === '61_90' || bucket.key === '90_PLUS') &&
                          bucket.count > 0;
                        return (
                          <div
                            key={bucket.key}
                            className="p-3 rounded-lg border border-[#E8EEF7] bg-[#F8FAFD]"
                          >
                            <div className="text-[11px] text-[#5C6B8A]">
                              {bucket.label}
                            </div>
                            <div
                              className={`text-sm font-semibold font-mono tabular-nums mt-0.5 ${
                                isHighAge ? 'text-[#C8102E]' : 'text-[#14204A]'
                              }`}
                            >
                              {formatMoney(bucket.amount, currency)}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#5C6B8A] mt-0.5">
                              {bucket.count} {bucket.count === 1 ? 'order' : 'orders'}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {creditSnap.hasOverdueBreach && (
                      <div className="pt-2 border-t border-[#F1E4E6] flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[#C8102E] font-medium">
                          {creditSnap.overdueOrders.length} active{' '}
                          {creditSnap.overdueOrders.length === 1 ? 'order' : 'orders'} past{' '}
                          {creditSnap.creditDays}-day credit period (
                          {formatMoney(creditSnap.overdueAmount, currency)})
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenOrder(creditSnap.overdueOrders[0].orderId)}
                          className="font-mono text-[11px] font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline cursor-pointer"
                        >
                          Oldest: {creditSnap.overdueOrders[0].globalOrderNumber} (
                          {creditSnap.overdueOrders[0].ageDays}d) →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Row 2: Pending Items Quick Snapshot */}
              <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E8EEF7] flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-[#14204A] flex items-center gap-2">
                      <Hourglass className="w-3.5 h-3.5 text-amber-600" />
                      Pending Items &amp; Balance Due ({partyData.pendingLines.length})
                    </h3>
                  </div>
                  {partyData.pendingLines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('pending')}
                      className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                    >
                      View all pending →
                    </button>
                  )}
                </div>

                {partyData.pendingLines.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5C6B8A]">
                    No pending balance due items for {partyDisplayName}. All confirmed orders are fulfilled.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                          <th className="py-2.5 px-4">Order#</th>
                          <th className="py-2.5 px-3">Quality &amp; Shade</th>
                          <th className="py-2.5 px-3 text-right">Dispatched / Ord</th>
                          <th className="py-2.5 px-3 text-right">Pending Qty</th>
                          <th className="py-2.5 px-4 text-right">Pending Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8EEF7]">
                        {partyData.pendingLines.slice(0, 6).map((row, idx) => (
                          <tr
                            key={`${row.orderId}-${row.sku}-${idx}`}
                            onClick={() => onOpenOrder(row.orderId)}
                            className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums">
                              <span className="font-semibold text-[#14204A]">
                                {row.globalOrderNumber}
                              </span>
                              <span className="text-[#8A96B3] mx-1">/</span>
                              <span className="text-[#C8102E]">
                                {row.partyOrderNumber}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              {onOpenItemProfile ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenItemProfile({
                                      itemName: row.itemName,
                                      sku: row.sku,
                                    });
                                  }}
                                  title={`Open ${row.itemName} item profile`}
                                  className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                >
                                  {row.itemName}
                                </button>
                              ) : (
                                <div className="font-medium text-[#14204A]">
                                  {row.itemName}
                                </div>
                              )}
                              <div className="text-[11px] text-[#5C6B8A]">
                                {row.shade}
                                {row.dueDate ? ` · Due ${row.dueDate}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#44537A] whitespace-nowrap">
                              {row.dispatchedQty.toLocaleString('en-IN')} /{' '}
                              {row.orderedQty.toLocaleString('en-IN')} {row.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-700 whitespace-nowrap">
                              {row.pendingQty.toLocaleString('en-IN')} {row.unit}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                              {formatMoney(row.pendingValue, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Row 3: Unified Recent Activity Feed */}
              <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E8EEF7] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#14204A]">
                    Recent Activity Across Modules
                  </h3>
                  <span className="text-[11px] text-[#5C6B8A]">
                    Orders · Packing Slips · Bales · CRM
                  </span>
                </div>

                {partyData.timeline.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5C6B8A]">
                    No commercial activity recorded for this party yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E8EEF7]">
                    {partyData.timeline.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onClick}
                        className="w-full px-5 py-3 hover:bg-[#F6F9FE] text-left flex flex-wrap items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-[11px] font-medium text-[#5C6B8A]">
                              {item.kind}
                            </span>
                            <span aria-hidden="true" className="text-[#C6D2E6]">
                              ·
                            </span>
                            <span className="font-mono font-semibold text-[#14204A]">
                              {item.ref}
                            </span>
                            {item.date && (
                              <>
                                <span aria-hidden="true" className="text-[#C6D2E6]">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                                  {item.date}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-xs text-[#2D3B63] mt-0.5 truncate">
                            {item.title}
                            {item.detail ? ` — ${item.detail}` : ''}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-medium whitespace-nowrap ${item.statusClass}`}
                        >
                          {item.statusLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PENDING ORDERS & ITEMWISE BALANCE */}
          {activeTab === 'pending' && (
            <div className="space-y-6">
              {/* Active / Pending Sales Orders */}
              <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E8EEF7] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#14204A]">
                    Pending &amp; Active Sales Orders ({partyData.pendingOrders.length})
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-amber-700 font-medium">
                    {partyData.totalPendingQty.toLocaleString('en-IN')} qty pending ·{' '}
                    {formatMoney(partyData.totalPendingValue, currency)}
                  </span>
                </div>

                {partyData.pendingOrders.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <p className="text-sm font-medium text-[#14204A]">
                      No pending orders
                    </p>
                    <p className="text-xs text-[#5C6B8A]">
                      All sales orders for {partyDisplayName} are closed or settled.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                          <th className="py-2.5 px-4">Global / Party SO#</th>
                          <th className="py-2.5 px-3">Date / Due</th>
                          <th className="py-2.5 px-3">Items</th>
                          <th className="py-2.5 px-3 text-center">Progress</th>
                          <th className="py-2.5 px-3 text-right">Bal Due Qty</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-4 text-right">Order Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8EEF7]">
                        {partyData.pendingOrders.map((order) => {
                          const pct = order.toleranceClosed
                            ? 100
                            : order.totalOrderedQty > 0
                            ? Math.round(
                                (order.totalDispatchedQty / order.totalOrderedQty) *
                                  100
                              )
                            : 0;
                          const balQty = Math.max(
                            0,
                            order.totalOrderedQty - order.totalDispatchedQty
                          );
                          return (
                            <tr
                              key={order.id}
                              onClick={() => onOpenOrder(order.id)}
                              className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                            >
                              <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums">
                                <div className="font-semibold text-[#14204A]">
                                  {order.globalOrderNumber}
                                </div>
                                <div className="text-[11px] text-[#C8102E]">
                                  {order.partyOrderNumber}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-[#2D3B63]">
                                <div>{order.orderDate}</div>
                                {order.dueDate && (
                                  <div className="text-[11px] text-[#5C6B8A]">
                                    Due {order.dueDate}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                <div className="text-[#14204A] font-medium truncate max-w-[220px]">
                                  {order.lineItems.slice(0, 2).map((l, lIdx) => (
                                    <React.Fragment key={`${order.id}-li-${lIdx}`}>
                                      {lIdx > 0 && <span className="text-[#5C6B8A]">, </span>}
                                      {onOpenItemProfile ? (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenItemProfile({
                                              itemId: l.itemId,
                                              itemName: l.itemName,
                                              sku: l.sku,
                                            });
                                          }}
                                          title={`Open ${l.itemName} item profile`}
                                          className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                        >
                                          {l.itemName}
                                        </button>
                                      ) : (
                                        <span>{l.itemName}</span>
                                      )}
                                    </React.Fragment>
                                  ))}
                                  {order.lineItems.length > 2
                                    ? ` +${order.lineItems.length - 2}`
                                    : ''}
                                </div>
                                {order.poRef && (
                                  <div className="text-[11px] text-[#5C6B8A] font-mono">
                                    PO {order.poRef}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <CircleProgress
                                  percentage={pct}
                                  size={34}
                                  strokeWidth={3}
                                />
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-amber-700 whitespace-nowrap">
                                {balQty.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={`font-medium ${getStatusTextClass(
                                    order.status
                                  )}`}
                                >
                                  {order.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                                {formatMoney(order.totalAmount, currency)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Full Itemwise Pending Breakdown */}
              {partyData.pendingLines.length > 0 && (
                <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#E8EEF7]">
                    <h3 className="text-xs font-semibold text-[#14204A]">
                      Itemwise Pending Quality Lines ({partyData.pendingLines.length})
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                          <th className="py-2.5 px-4">SO#</th>
                          <th className="py-2.5 px-3">Quality &amp; Shade</th>
                          <th className="py-2.5 px-3">Due Date</th>
                          <th className="py-2.5 px-3 text-right">Ordered</th>
                          <th className="py-2.5 px-3 text-right">Dispatched</th>
                          <th className="py-2.5 px-3 text-right">Pending</th>
                          <th className="py-2.5 px-4 text-right">Est. Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8EEF7]">
                        {partyData.pendingLines.map((row, idx) => (
                          <tr
                            key={`${row.orderId}-${row.sku}-${idx}`}
                            onClick={() => onOpenOrder(row.orderId)}
                            className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums">
                              <span className="font-semibold text-[#14204A]">
                                {row.globalOrderNumber}
                              </span>
                              <div className="text-[11px] text-[#C8102E]">
                                {row.partyOrderNumber}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              {onOpenItemProfile ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenItemProfile({
                                      itemName: row.itemName,
                                      sku: row.sku,
                                    });
                                  }}
                                  title={`Open ${row.itemName} item profile`}
                                  className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                >
                                  {row.itemName}
                                </button>
                              ) : (
                                <div className="font-medium text-[#14204A]">
                                  {row.itemName}
                                </div>
                              )}
                              <div className="text-[11px] text-[#5C6B8A]">
                                {row.sku ? `${row.sku} · ` : ''}
                                {row.shade} · {formatMoney(row.rate, currency)}/{row.unit}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums">
                              <div className="text-[#2D3B63]">
                                {row.dueDate || row.orderDate}
                              </div>
                              {row.dueDate && (
                                <div className="text-[11px] text-[#5C6B8A]">
                                  Ord {row.orderDate}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#2D3B63] whitespace-nowrap">
                              {row.orderedQty.toLocaleString('en-IN')} {row.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                              {row.dispatchedQty.toLocaleString('en-IN')} {row.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-amber-700 whitespace-nowrap">
                              {row.pendingQty.toLocaleString('en-IN')} {row.unit}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                              {formatMoney(row.pendingValue, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: ALL TRANSACTIONS / SALES ORDERS LEDGER */}
          {activeTab === 'transactions' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    placeholder="Search SO#, PO#, Invoice#, LR#, item…"
                    className="arcline-input w-full pl-8 pr-3 py-1.5 text-xs bg-white"
                  />
                </div>
                <select
                  value={txStatusFilter}
                  onChange={(e) =>
                    setTxStatusFilter(e.target.value as 'ALL' | OrderStatus)
                  }
                  aria-label="Filter transactions by status"
                  className="arcline-input px-2.5 py-1.5 text-xs text-[#2D3B63] bg-white"
                >
                  <option value="ALL">All Statuses ({partyData.partyOrders.length})</option>
                  <option value="Draft">Draft</option>
                  <option value="Open">Open</option>
                  <option value="Partially Shipped">Partially Shipped</option>
                  <option value="Ready to Close">Ready to Close</option>
                  <option value="Closed">Closed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
                {filteredTransactions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#5C6B8A]">
                    No sales orders match these filters for {party.name}.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                          <th className="py-2.5 px-4">Global / Party SO#</th>
                          <th className="py-2.5 px-3">Date / Due</th>
                          <th className="py-2.5 px-3">Items &amp; PO Ref</th>
                          <th className="py-2.5 px-3">Invoice / LR#</th>
                          <th className="py-2.5 px-3 text-right">Disp / Ord</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8EEF7]">
                        {filteredTransactions.map((order) => (
                          <tr
                            key={order.id}
                            onClick={() => onOpenOrder(order.id)}
                            className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums">
                              <div className="font-semibold text-[#14204A]">
                                {order.globalOrderNumber}
                              </div>
                              <div className="text-[11px] text-[#C8102E]">
                                {order.partyOrderNumber}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-[#2D3B63]">
                              <div>{order.orderDate}</div>
                              {order.dueDate && (
                                <div className="text-[11px] text-[#5C6B8A]">
                                  Due {order.dueDate}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <div className="text-[#14204A] truncate max-w-[200px]">
                                {order.lineItems[0]?.itemName && onOpenItemProfile ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const first = order.lineItems[0];
                                      onOpenItemProfile({
                                        itemId: first.itemId,
                                        itemName: first.itemName,
                                        sku: first.sku,
                                      });
                                    }}
                                    title={`Open ${order.lineItems[0].itemName} item profile`}
                                    className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                  >
                                    {order.lineItems[0].itemName}
                                  </button>
                                ) : (
                                  <span>{order.lineItems[0]?.itemName || 'Line Item'}</span>
                                )}
                                {order.lineItems.length > 1
                                  ? ` +${order.lineItems.length - 1}`
                                  : ''}
                              </div>
                              {order.poRef && (
                                <div className="text-[11px] text-[#5C6B8A] font-mono">
                                  PO {order.poRef}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                              <div
                                className={
                                  order.invoiceNumber
                                    ? 'text-emerald-700'
                                    : 'text-[#8A96B3]'
                                }
                              >
                                INV: {order.invoiceNumber || '—'}
                              </div>
                              <div
                                className={
                                  order.lrNumber
                                    ? 'text-emerald-700'
                                    : 'text-[#8A96B3]'
                                }
                              >
                                LR: {order.lrNumber || '—'}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[#2D3B63]">
                              {order.totalDispatchedQty.toLocaleString('en-IN')} /{' '}
                              {order.totalOrderedQty.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={`font-medium ${getStatusTextClass(
                                  order.status
                                )}`}
                              >
                                {order.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                              {formatMoney(order.totalAmount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#F4F6FA] border-t border-[#D8E0EE] text-xs font-semibold text-[#14204A]">
                          <td colSpan={4} className="py-2.5 px-4">
                            Totals (excl. Cancelled)
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {txTotals.dispatched.toLocaleString('en-IN')} /{' '}
                            {txTotals.ordered.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-amber-700 whitespace-nowrap">
                            Bal {txTotals.pending.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatMoney(txTotals.value, currency)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: PACKING SLIPS & BALE MOVEMENTS */}
          {activeTab === 'dispatch' && (
            <div className="space-y-6">
              {/* Packing Slips */}
              <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E8EEF7] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#14204A] flex items-center gap-2">
                    <ClipboardList className="w-3.5 h-3.5 text-[#C8102E]" />
                    Packing Slips ({partyData.partyPackingSlips.length})
                  </h3>
                </div>
                {partyData.partyPackingSlips.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5C6B8A]">
                    No packing slips issued for {party.name} yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                          <th className="py-2.5 px-4">Slip #</th>
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3">Order #</th>
                          <th className="py-2.5 px-3">Transport &amp; LR#</th>
                          <th className="py-2.5 px-3 text-right">Bales / Qty</th>
                          <th className="py-2.5 px-3">Delivery</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8EEF7]">
                        {partyData.partyPackingSlips.map((slip) => {
                          const delivery = getPackingSlipDeliveryInfo(
                            slip,
                            baleMovements
                          );
                          return (
                            <tr
                              key={slip.id}
                              onClick={() => {
                                onClose();
                                onOpenPackingSlip(slip.id);
                              }}
                              className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                            >
                              <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums">
                                <div className="font-semibold text-[#C8102E]">
                                  {slip.serialNumber}
                                </div>
                                {slip.partySerialNumber && (
                                  <div className="text-[11px] text-[#5C6B8A]">
                                    {slip.partySerialNumber}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-mono tabular-nums text-[#2D3B63] whitespace-nowrap">
                                {slip.date}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#2D3B63] whitespace-nowrap">
                                {slip.orderNumber || '—'}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="text-[#14204A]">
                                  {slip.transport || '—'}
                                </div>
                                <div className="font-mono text-[11px] text-[#5C6B8A]">
                                  LR: {slip.lrNumber || 'Pending'}
                                  {slip.bookingStation
                                    ? ` · ${slip.bookingStation}`
                                    : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap text-[#2D3B63]">
                                {slip.baleCount || 0} bales ·{' '}
                                {slip.totalQuantity.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className={`font-medium ${delivery.textClass}`}
                                >
                                  {delivery.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                                {formatMoney(slip.grandTotal, currency)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Bale Movements */}
              <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E8EEF7] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#14204A] flex items-center gap-2">
                    <Truck className="w-3.5 h-3.5 text-[#C8102E]" />
                    Bale Movements ({partyData.partyBales.length})
                  </h3>
                  <span className="text-[11px] text-[#5C6B8A] tabular-nums">
                    {partyData.deliveredBalesCount} delivered ·{' '}
                    {partyData.inTransitBalesCount} in transit
                  </span>
                </div>
                {partyData.partyBales.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5C6B8A]">
                    No bale movements recorded for {party.name} yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                          <th className="py-2.5 px-4">Bale # / Date</th>
                          <th className="py-2.5 px-3">Quality</th>
                          <th className="py-2.5 px-3">Slip / Order</th>
                          <th className="py-2.5 px-3">Transport &amp; Carrier</th>
                          <th className="py-2.5 px-3">Invoice #</th>
                          <th className="py-2.5 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8EEF7]">
                        {partyData.partyBales.map((bm) => (
                          <tr
                            key={bm.id}
                            onClick={() => {
                              onClose();
                              onOpenBaleMovement(bm.baleNumber);
                            }}
                            className="hover:bg-[#F6F9FE] cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums">
                              <div className="font-semibold text-[#14204A]">
                                {bm.baleNumber}
                              </div>
                              <div className="text-[11px] text-[#5C6B8A]">
                                {bm.movementDate}
                                {bm.movementTime ? ` · ${bm.movementTime}` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#14204A]">
                              {bm.quality && onOpenItemProfile ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenItemProfile({ itemName: bm.quality });
                                  }}
                                  title={`Open ${bm.quality} item profile`}
                                  className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                >
                                  {bm.quality}
                                </button>
                              ) : (
                                bm.quality || '—'
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                              <div className="text-[#C8102E]">
                                {bm.packingSlipNumber || '—'}
                              </div>
                              {bm.orderNumber && (
                                <div className="text-[#5C6B8A]">{bm.orderNumber}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="text-[#14204A]">
                                {bm.transport || '—'}
                              </div>
                              {bm.carrier && (
                                <div className="text-[11px] text-[#5C6B8A]">
                                  {bm.carrier}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-emerald-700 whitespace-nowrap">
                              {bm.invoiceNumber || '—'}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${getBaleMovementStatusDotClass(
                                    bm.status
                                  )}`}
                                />
                                <span
                                  className={`font-medium ${getBaleMovementStatusTextClass(
                                    bm.status
                                  )}`}
                                >
                                  {bm.status}
                                </span>
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: TAGGED PRICELISTS & RATES */}
          {activeTab === 'pricelists' && (
            <div className="space-y-4">
              {partyData.partyPricelists.length === 0 ? (
                <div className="bg-white border border-[#D8E0EE] rounded-lg p-8 text-center space-y-1.5">
                  <Tag className="w-5 h-5 text-[#8A96B3] mx-auto" />
                  <p className="text-sm font-medium text-[#14204A]">
                    No party-specific pricelists tagged
                  </p>
                  <p className="text-xs text-[#5C6B8A]">
                    Orders for {party.name} currently use default catalog rates.
                  </p>
                </div>
              ) : (
                partyData.partyPricelists.map((pl) => {
                  const effStatus = getPricelistEffectiveStatus(pl);
                  const isPrimary = pl.id === party.defaultPricelistId;
                  return (
                    <div
                      key={pl.id}
                      className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden"
                    >
                      <div className="px-5 py-3.5 border-b border-[#E8EEF7] flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#14204A]">
                              {pl.pricelistNumber}
                            </span>
                            <span aria-hidden="true" className="text-[#C6D2E6]">
                              ·
                            </span>
                            <span className="font-semibold text-[#14204A]">
                              {pl.name}
                            </span>
                            {isPrimary && (
                              <>
                                <span aria-hidden="true" className="text-[#C6D2E6]">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 text-[#C8102E] font-medium">
                                  <Star className="w-3 h-3 fill-[#C8102E] text-[#C8102E]" />
                                  Primary Rate Card
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5 font-mono tabular-nums">
                            Valid until {pl.validUntil} · {pl.paymentTerms}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-medium ${getPricelistStatusTextClass(
                            effStatus
                          )}`}
                        >
                          {effStatus}
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                              <th className="py-2 px-4 w-10">#</th>
                              <th className="py-2 px-3">Quality</th>
                              <th className="py-2 px-3 text-right">Rate</th>
                              <th className="py-2 px-3">Unit</th>
                              <th className="py-2 px-4">Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E8EEF7]">
                            {(pl.items || []).map((row, idx) => (
                              <tr key={idx}>
                                <td className="py-2 px-4 font-mono text-[#5C6B8A]">
                                  {row.sr || idx + 1}
                                </td>
                                <td className="py-2 px-3 font-medium text-[#14204A]">
                                  {row.quality && onOpenItemProfile ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenItemProfile({
                                          itemId: row.itemId,
                                          itemName: row.quality,
                                        });
                                      }}
                                      title={`Open ${row.quality} item profile`}
                                      className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                    >
                                      {row.quality}
                                    </button>
                                  ) : (
                                    row.quality
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#14204A]">
                                  {formatMoney(row.rate, currency)}
                                </td>
                                <td className="py-2 px-3 text-[#44537A]">
                                  {row.unit}
                                </td>
                                <td className="py-2 px-4 text-[#5C6B8A]">
                                  {row.remarks || '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 6: CRM SUPPORT TICKETS */}
          {activeTab === 'tickets' && (
            <div className="bg-white border border-[#D8E0EE] rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-[#E8EEF7] flex items-center justify-between gap-3">
                <h3 className="text-xs font-semibold text-[#14204A] flex items-center gap-2">
                  <MessageSquare className="w-3.5 h-3.5 text-[#C8102E]" />
                  CRM Support Tickets ({partyData.partyTickets.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onOpenNewTicketForParty(party.id)}
                  className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                >
                  + Raise Ticket
                </button>
              </div>

              {partyData.partyTickets.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <FileText className="w-5 h-5 text-[#8A96B3] mx-auto" />
                  <p className="text-sm font-medium text-[#14204A]">
                    No CRM tickets for {party.name}
                  </p>
                  <p className="text-xs text-[#5C6B8A]">
                    Support queries, LR/invoice requests, and quality follow-ups appear here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E8EEF7]">
                  {partyData.partyTickets.map((ticket) => (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenTicket(ticket.id);
                      }}
                      className="w-full px-5 py-3.5 hover:bg-[#F6F9FE] text-left flex flex-wrap items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5C6B8A]">
                          <span className="font-mono font-semibold text-[#C8102E]">
                            {ticket.ticketNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ticket.category}</span>
                          {ticket.orderRef && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#2D3B63]">
                                {ticket.orderRef}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${getTicketPriorityTextClass(
                              ticket.priority
                            )}`}
                          >
                            {ticket.priority || 'Normal'}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[#14204A] truncate">
                          {ticket.subject}
                        </div>
                        {ticket.resolutionSummary && (
                          <div className="text-[11px] text-emerald-700 truncate">
                            Resolution: {ticket.resolutionSummary}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0 space-y-0.5">
                        <div
                          className={`text-xs font-medium ${
                            ticket.status === 'Resolved'
                              ? 'text-emerald-700'
                              : ticket.status === 'In Progress'
                              ? 'text-[#C8102E]'
                              : 'text-amber-700'
                          }`}
                        >
                          {ticket.status}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#5C6B8A]">
                          {ticket.replies.length}{' '}
                          {ticket.replies.length === 1 ? 'reply' : 'replies'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Inline Edit Party Profile Slide-Over Panel */}
        {editOpen && canEditParty && (
          <div
            className="fixed inset-0 z-[55] bg-[#14204A]/35 backdrop-blur-[1px] flex justify-end"
            onClick={(e) => {
              if (e.target === e.currentTarget && !savingEdit) {
                setEditOpen(false);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Edit ${partyDisplayName} Profile`}
              className="w-full max-w-lg bg-white h-full border-l border-[#D8E0EE] shadow-[0_24px_64px_-16px_rgba(20,32,74,0.3)] flex flex-col"
            >
              <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-semibold text-[#14204A] tracking-tight">
                    Edit Party Profile
                  </h3>
                  <p className="text-[11px] text-[#5C6B8A] truncate mt-0.5">
                    {partyDisplayName} · Code {party.code}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditOpen(false)}
                  aria-label="Close edit party profile"
                  className="p-1.5 rounded-md text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={handleSavePartyEdit}
                className="flex-1 overflow-y-auto p-6 space-y-4 text-xs"
              >
                {editError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-[4px] text-rose-700">
                    {editError}
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Party / Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="e.g. Raymond Lifestyle Ltd"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>

                <UsernameInput
                  value={editUsername}
                  onChange={setEditUsername}
                  sourceName={editName}
                  label="Party Username (@mention)"
                  placeholder="e.g. raymond.lifestyle"
                />

                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-4">
                    <label className="block font-medium text-slate-700 mb-1">
                      Prefix Code *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={12}
                      value={editCode}
                      onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                      placeholder="RYMD"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono uppercase"
                    />
                  </div>
                  <div className="col-span-5">
                    <label className="block font-medium text-slate-700 mb-1">
                      City
                    </label>
                    <input
                      type="text"
                      value={editCity}
                      onChange={(e) => {
                        const nextCity = e.target.value;
                        setEditCity(nextCity);
                        if (!editCityCodeTouched) {
                          setEditCityCode(suggestCityCode(nextCity));
                        }
                      }}
                      placeholder="Kolkata"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="col-span-3">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-medium text-slate-700">
                        City Code
                      </label>
                      {editCityCodeTouched &&
                        editCity.trim() &&
                        suggestCityCode(editCity) &&
                        normalizeCityCode(editCityCode) !==
                          suggestCityCode(editCity) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditCityCode(suggestCityCode(editCity));
                              setEditCityCodeTouched(false);
                            }}
                            title={`Use suggested code ${suggestCityCode(editCity)}`}
                            className="text-[10px] font-mono text-[#C8102E] hover:underline"
                          >
                            Auto
                          </button>
                        )}
                    </div>
                    <input
                      type="text"
                      maxLength={3}
                      value={editCityCode}
                      onChange={(e) => {
                        const normalized = normalizeCityCode(e.target.value);
                        setEditCityCode(normalized);
                        setEditCityCodeTouched(normalized.length > 0);
                      }}
                      placeholder="KOL"
                      aria-label="3-letter City Code"
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-md font-mono uppercase tracking-wider text-center"
                    />
                  </div>
                </div>

                <div className="px-3 py-2 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#5C6B8A]">
                    Display Name Preview
                  </span>
                  <span className="font-sans font-semibold text-xs text-[#14204A] truncate">
                    {formatPartyDisplayName(
                      stripCityCodeSuffix(editName.trim(), editCityCode),
                      editCityCode
                    ) || 'PARTYNAME_CITYCODE'}
                  </span>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    State <span className="text-[#C8102E]">*</span>
                  </label>
                  <select
                    required
                    value={editState}
                    onChange={(e) => {
                      setEditState(e.target.value);
                      setEditError(null);
                    }}
                    aria-label="Indian State or Union Territory"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    <option value="">Select Indian State / UT...</option>
                    {INDIAN_STATES_AND_UTS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <PartyGroupFields
                    groupValue={editPartyGroup}
                    subGroupValue={editPartySubGroup}
                    onChangeGroup={(next) => {
                      setEditPartyGroup(next);
                      setEditError(null);
                    }}
                    onChangeSubGroup={(next) => {
                      setEditPartySubGroup(next);
                      setEditError(null);
                    }}
                    parties={allParties}
                    idPrefix="party-drawer-edit"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      GSTIN
                    </label>
                    <input
                      type="text"
                      value={editGstin}
                      onChange={(e) => setEditGstin(e.target.value.toUpperCase())}
                      placeholder="27AAACR5055K1Z2"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Account Status
                    </label>
                    <select
                      value={editAccountStatus}
                      onChange={(e) =>
                        setEditAccountStatus(e.target.value as PartyAccountStatus)
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                    >
                      {PARTY_ACCOUNT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Contact Person
                    </label>
                    <input
                      type="text"
                      value={editContactName}
                      onChange={(e) => setEditContactName(e.target.value)}
                      placeholder="Buyer contact"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Phone
                      {!perms.canViewFullContactPhones && (
                        <span className="ml-1.5 text-[10px] font-normal text-[#5C6B8A]">
                          (Super Admin only)
                        </span>
                      )}
                    </label>
                    {!perms.canViewFullContactPhones ? (
                      <div className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-md font-mono text-slate-600 select-none">
                        {formatContactPhoneForRole(party.phone, role) || '—'}
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="+91 98..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                      />
                    )}
                  </div>
                </div>

                {/* Preferred Transport & Booking Station */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <Truck className="w-3.5 h-3.5 text-[#5C6B8A]" />
                      <span>Preferred Transport</span>
                    </label>
                    {onCreateTransportInline && (
                      <button
                        type="button"
                        onClick={() => setShowInlineTransport((v) => !v)}
                        className="text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
                      >
                        {showInlineTransport ? 'Cancel' : '+ Quick add transport'}
                      </button>
                    )}
                  </div>
                  <select
                    value={editPreferredTransport}
                    onChange={(e) => {
                      if (e.target.value === '__ADD_NEW_TRANSPORT__') {
                        setShowInlineTransport(true);
                        return;
                      }
                      setEditPreferredTransport(e.target.value);
                    }}
                    aria-label="Preferred Transport"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    <option value="">None (Select per order)</option>
                    {transportOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    {onCreateTransportInline && (
                      <option value="__ADD_NEW_TRANSPORT__">
                        + Add new transport to Master...
                      </option>
                    )}
                  </select>

                  {showInlineTransport && onCreateTransportInline && (
                    <div className="p-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#14204A]">
                          Add New Transport Master
                        </span>
                        <span className="text-[10px] text-[#5C6B8A]">
                          Available across Parties &amp; Orders
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={inlineTransportName}
                          onChange={(e) => setInlineTransportName(e.target.value)}
                          placeholder="Transport Name *"
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                        <input
                          type="text"
                          value={inlineTransportCity}
                          onChange={(e) => setInlineTransportCity(e.target.value)}
                          placeholder="Booking City / Hub"
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                        <input
                          type="text"
                          value={inlineTransportPhone}
                          onChange={(e) => setInlineTransportPhone(e.target.value)}
                          placeholder="Phone (optional)"
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowInlineTransport(false);
                            setInlineTransportName('');
                            setInlineTransportCity('');
                            setInlineTransportPhone('');
                          }}
                          className="btn-secondary px-2.5 py-1 text-xs"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingInlineTransport}
                          onClick={handleSaveInlineTransport}
                          className="btn-primary px-3 py-1 text-xs"
                        >
                          {savingInlineTransport ? 'Saving...' : 'Save & Select'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Booking Station
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={editBookingStation}
                      onChange={(e) => setEditBookingStation(e.target.value)}
                      placeholder="e.g. Mumbai Bhiwandi Hub / Kolkata Burrabazar"
                      aria-label="Booking Station"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Credit Limit ({currency === 'USD' ? '$' : '₹'})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={editCreditLimit}
                        onChange={(e) => setEditCreditLimit(e.target.value)}
                        placeholder="0 = Unlimited"
                        className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Credit Period (Days)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={editCreditDays}
                        onChange={(e) => setEditCreditDays(e.target.value)}
                        placeholder="e.g. 30, 45, 60"
                        className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* Assigned Sales Agent */}
                {agents.length > 0 && (
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Assigned Sales Agent (Optional)
                    </label>
                    <select
                      value={editAgentId}
                      onChange={(e) => setEditAgentId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                    >
                      <option value="">Direct Party (No Agent Assigned)</option>
                      {agents.map((ag) => (
                        <option key={ag.id} value={ag.id}>
                          {ag.name} ({ag.code})
                          {ag.approvalStatus !== 'Active'
                            ? ` · ${ag.approvalStatus}`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Client Portal Gmail Provisioning */}
                <div className="pt-4 border-t border-[#D8E0EE] space-y-3">
                  <div className="flex items-center gap-1.5 font-medium text-[#14204A]">
                    <ShieldCheck className="w-4 h-4 text-[#C8102E]" />
                    <span>Client Portal Access (Gmail Only)</span>
                  </div>
                  <div>
                    <label className="block text-[#44537A] mb-1">
                      Authorized @gmail.com Address
                    </label>
                    <input
                      type="email"
                      value={editPortalGmail}
                      onChange={(e) => setEditPortalGmail(e.target.value)}
                      placeholder="buyer.account@gmail.com"
                      className="w-full px-3 py-2 bg-white border border-[#C6D2E6] rounded-[4px] font-mono"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[#2D3B63] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editPortalEnabled}
                      onChange={(e) => setEditPortalEnabled(e.target.checked)}
                      className="rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E]"
                    />
                    <span>Enable Client Portal login for this Gmail</span>
                  </label>
                </div>

                {/* Tagged Pricelists */}
                <div className="pt-4 border-t border-[#D8E0EE] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-medium text-[#14204A]">
                      <Tag className="w-4 h-4 text-[#C8102E]" />
                      <span>Tagged Pricelists</span>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                      {editActivePricelistIds.length} active tagged
                    </span>
                  </div>

                  {activeValidPricelists.length > 4 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={editPricelistSearch}
                        onChange={(e) => setEditPricelistSearch(e.target.value)}
                        placeholder="Filter active pricelists..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px]"
                      />
                    </div>
                  )}

                  {activeValidPricelists.length === 0 ? (
                    <div className="py-3 px-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] text-[11px] text-[#5C6B8A]">
                      No currently active, valid pricelists available to tag.
                    </div>
                  ) : filteredEditPricelists.length === 0 ? (
                    <div className="py-3 px-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] text-[11px] text-[#5C6B8A]">
                      No active pricelists match &ldquo;{editPricelistSearch.trim()}&rdquo;.
                    </div>
                  ) : (
                    <div className="max-h-48 overflow-y-auto divide-y divide-[#F1F3F7] border border-[#D8E0EE] rounded-[4px] bg-white">
                      {filteredEditPricelists.map((pl) => {
                        const isChecked = editActivePricelistIds.includes(pl.id);
                        const isPrimary =
                          isChecked &&
                          (editDefaultPricelistId
                            ? editDefaultPricelistId === pl.id
                            : editActivePricelistIds[0] === pl.id);
                        return (
                          <div
                            key={pl.id}
                            className={`px-3 py-2 flex items-start justify-between gap-2 transition-colors ${
                              isChecked ? 'bg-[#FDF2F4]/35' : 'hover:bg-[#F4F6FA]'
                            }`}
                          >
                            <label className="flex items-start gap-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleEditPricelist(pl.id)}
                                className="mt-0.5 rounded border-[#C6D2E6] text-[#C8102E] focus:ring-[#C8102E]"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-[#14204A] font-medium truncate">
                                  <span className="font-mono text-[#2D3B63]">
                                    {pl.pricelistNumber}
                                  </span>{' '}
                                  · {pl.name}
                                </div>
                                <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                  {pl.items.length} qualities · Valid till {pl.validUntil}
                                </div>
                              </div>
                            </label>
                            {isChecked && (
                              <button
                                type="button"
                                onClick={() => handleSelectPrimaryEditPricelist(pl.id)}
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-[2px] whitespace-nowrap cursor-pointer ${
                                  isPrimary
                                    ? 'bg-[#FDF2F4] text-[#A51931] font-medium'
                                    : 'text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#F1F0EC]'
                                }`}
                              >
                                <Star
                                  className={`w-3 h-3 ${
                                    isPrimary ? 'fill-[#C8102E] text-[#C8102E]' : ''
                                  }`}
                                />
                                {isPrimary ? 'Primary' : 'Set Primary'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {keptLegacyPricelists.length > 0 && (
                    <div className="px-3 py-2 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] space-y-1.5">
                      <div className="text-[11px] font-medium text-[#44537A]">
                        Inactive / Expired Tags on Record
                      </div>
                      {keptLegacyPricelists.map((pl) => (
                        <div
                          key={pl.id}
                          className="flex items-center justify-between gap-2 text-[11px] text-[#5C6B8A]"
                        >
                          <span className="truncate">
                            <span className="font-mono text-[#2D3B63]">
                              {pl.pricelistNumber}
                            </span>{' '}
                            · {pl.name}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEditLegacyPricelistIds((prev) =>
                                prev.filter((id) => id !== pl.id)
                              )
                            }
                            className="text-rose-700 hover:underline shrink-0 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2 sticky bottom-0 bg-white pb-1">
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => setEditOpen(false)}
                    className="btn-secondary px-4 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="btn-primary px-4 py-2 text-xs"
                  >
                    {savingEdit ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      'Save Changes'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
