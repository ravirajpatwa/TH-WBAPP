import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Copy,
  History,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  addDaysIso,
  Agent,
  ALT_UNITS,
  calcQtyFromBales,
  calcWholeBalesFromQty,
  CatalogItem,
  CatalogItemInput,
  computeContiguousItemGroups,
  computeOrderMetrics,
  CurrencyCode,
  DEFAULT_SUB_QUALITY,
  DEFAULT_TRANSPORT_MODE,
  diffCalendarDaysIso,
  formatAgentOrderNumber,
  formatAltQtySummary,
  formatGlobalOrderNumber,
  formatMoney,
  formatPartyOrderNumber,
  generateUniqueItemCode,
  getActivePricelistsForParty,
  getItemBaleSizeForMode,
  getItemSubQualities,
  getLocalIsoDate,
  getPartyDisplayName,
  getPartyStatusTextClass,
  getRolePermissions,
  getSubQualityOptions,
  getTransportModeMeta,
  GlobalCounter,
  INDIAN_STATES_AND_UTS,
  isItemBookingOnHold,
  isItemDeactivated,
  isValidGmailAddress,
  isValidIndianState,
  isValidItemCode,
  normalizeItemBadge,
  OrderDiscountType,
  OrderLineItem,
  OrderPriority,
  parseSubQualities,
  Party,
  PARTY_ACCOUNT_STATUSES,
  PartyAccountStatus,
  PAYMENT_TERMS,
  Pricelist,
  SalesOrder,
  serializeSubQualities,
  TRANSPORT_MODES,
  TRANSPORTERS,
  TransportMode,
  UNITS,
  UserRole,
} from '../types';
import { ItemBadge } from './ItemBadge';
import { ItemVlookupCombobox } from './ItemVlookupCombobox';
import { SubQualityCombobox } from './SubQualityCombobox';
import { PartyGroupFields } from './PartyGroupFields';
import { computePartyCreditSnapshot } from '../utils/tallyEngine';
import { MentionInput } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';

interface NewOrderDrawerProps {
  open: boolean;
  onClose: () => void;
  role: UserRole;
  currency: CurrencyCode;
  counter: GlobalCounter;
  parties: Party[];
  items: CatalogItem[];
  orders: SalesOrder[];
  pricelists?: Pricelist[];
  masterTransports?: string[];
  initialPartyId?: string | null;
  duplicateFromOrder?: SalesOrder | null;
  isAgentPortal?: boolean;
  agentName?: string;
  agentCode?: string;
  agentNextOrderSeq?: number;
  agents?: Agent[];
  maxDiscountPct?: number;
  mentionParticipants?: MentionParticipant[];
  onCreatePartyInline: (input: {
    name: string;
    code: string;
    city: string;
    state: string;
    partyGroup?: string;
    partySubGroup?: string;
    gstin: string;
    contactName: string;
    phone: string;
    portalGmail: string;
    portalEnabled: boolean;
    accountStatus: PartyAccountStatus;
    preferredTransport?: string;
    bookingStation?: string;
  }) => Promise<Party>;
  onCreateItemInline?: (input: CatalogItemInput) => Promise<CatalogItem>;
  onCreateTransportInline?: (input: {
    name: string;
    city: string;
    phone: string;
  }) => Promise<string>;
  onManagePartyStatus?: () => void;
  onSubmitOrder: (payload: {
    party: Party;
    poRef: string;
    orderDate: string;
    dueDate: string;
    priority: OrderPriority;
    status: 'Draft' | 'Open';
    transport: string;
    transportMode: TransportMode;
    bookingStation?: string;
    paymentTerms: string;
    baleCount?: number;
    discountType?: OrderDiscountType;
    discountValue?: number;
    transportCharges?: number;
    roundOff?: number;
    notes: string;
    lineItems: OrderLineItem[];
    onHoldOverrideNote?: string;
  }) => Promise<void>;
}

export const NewOrderDrawer: React.FC<NewOrderDrawerProps> = ({
  open,
  onClose,
  role,
  currency,
  counter,
  parties,
  items,
  orders,
  pricelists,
  masterTransports,
  initialPartyId,
  duplicateFromOrder = null,
  isAgentPortal = false,
  agentName,
  agentCode,
  agentNextOrderSeq,
  agents = [],
  maxDiscountPct = 100,
  mentionParticipants = [],
  onCreatePartyInline,
  onCreateItemInline,
  onCreateTransportInline,
  onManagePartyStatus,
  onSubmitOrder,
}) => {
  const perms = getRolePermissions(role);
  const today = new Date().toISOString().slice(0, 10);
  const defaultDue = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const wasOpenRef = useRef(false);

  const [partyId, setPartyId] = useState('');
  const [partyLookupOpen, setPartyLookupOpen] = useState(false);
  const [partySearch, setPartySearch] = useState('');
  const [partyHighlightIdx, setPartyHighlightIdx] = useState(0);
  const partyLookupRef = useRef<HTMLDivElement | null>(null);
  const partySearchInputRef = useRef<HTMLInputElement | null>(null);
  const [poRef, setPoRef] = useState('');
  const [orderDate, setOrderDate] = useState(today);
  const [dueDate, setDueDate] = useState(defaultDue);
  const [priority, setPriority] = useState<OrderPriority>('Normal');
  const [transport, setTransport] = useState<string>(TRANSPORTERS[0]);
  const [transportMode, setTransportMode] = useState<TransportMode>(DEFAULT_TRANSPORT_MODE);
  const [bookingStation, setBookingStation] = useState<string>('');
  const [paymentTerms, setPaymentTerms] = useState<string>(PAYMENT_TERMS[0]);
  const [baleCountInput, setBaleCountInput] = useState<string>('');
  const [discountType, setDiscountType] = useState<OrderDiscountType>('percent');
  const [discountInput, setDiscountInput] = useState<string>('');
  const [transportChargesInput, setTransportChargesInput] = useState<string>('');
  const [roundOffInput, setRoundOffInput] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [lineItems, setLineItems] = useState<
    Array<
      OrderLineItem & {
        _baleOverridden?: boolean;
        _qtyDriver?: 'bales' | 'qty';
      }
    >
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<'close' | 'new' | 'draft'>('close');
  const [savedAndNewBanner, setSavedAndNewBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onHoldAcknowledged, setOnHoldAcknowledged] = useState(false);
  const [creditOverrideReason, setCreditOverrideReason] = useState('');
  const [subQualityAutoOpen, setSubQualityAutoOpen] = useState<{
    rowIdx: number;
    nonce: number;
  }>({ rowIdx: -1, nonce: 0 });
  const [itemAutoFocus, setItemAutoFocus] = useState<{
    rowIdx: number;
    nonce: number;
  }>({ rowIdx: -1, nonce: 0 });

  // Fast keyboard cell refs (desktop grid)
  const baleInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const qtyInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const rateInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const partyTriggerBtnRef = useRef<HTMLButtonElement | null>(null);

  // Inline Quick Add Party
  const [showInlineParty, setShowInlineParty] = useState(false);
  const [inlineName, setInlineName] = useState('');
  const [inlineCode, setInlineCode] = useState('');
  const [inlineCity, setInlineCity] = useState('');
  const [inlineState, setInlineState] = useState('');
  const [inlinePartyGroup, setInlinePartyGroup] = useState('');
  const [inlinePartySubGroup, setInlinePartySubGroup] = useState('');
  const [inlineGmail, setInlineGmail] = useState('');
  const [inlineAccountStatus, setInlineAccountStatus] =
    useState<PartyAccountStatus>('Active');
  const [inlinePreferredTransport, setInlinePreferredTransport] = useState('');
  const [inlineBookingStation, setInlineBookingStation] = useState('');
  const [inlineBookingSameAsCity, setInlineBookingSameAsCity] = useState(true);
  const inlineBookingInputRef = useRef<HTMLInputElement | null>(null);

  // Inline Quick Add Item (Catalog Master)
  const [showInlineItem, setShowInlineItem] = useState(false);
  const [inlineItemName, setInlineItemName] = useState('');
  const [inlineItemCode, setInlineItemCode] = useState('');
  const [inlineItemUnit, setInlineItemUnit] = useState<string>('PAIRS');
  const [inlineItemGroup, setInlineItemGroup] = useState('');
  const [inlineItemFabrics, setInlineItemFabrics] = useState('');
  const [inlineItemSubQualities, setInlineItemSubQualities] = useState('');
  const [inlineItemDisplayName, setInlineItemDisplayName] = useState('');
  const [inlineItemRate, setInlineItemRate] = useState('');
  const [inlineItemQty, setInlineItemQty] = useState('');
  const [inlineItemBaleSmall, setInlineItemBaleSmall] = useState('');
  const [inlineItemBaleMedium, setInlineItemBaleMedium] = useState('');
  const [inlineItemBaleLarge, setInlineItemBaleLarge] = useState('');
  const [savingInlineItem, setSavingInlineItem] = useState(false);

  // Inline Quick Add Transport (Transports Master)
  const [showInlineTransport, setShowInlineTransport] = useState(false);
  const [inlineTransportName, setInlineTransportName] = useState('');
  const [inlineTransportCity, setInlineTransportCity] = useState('');
  const [inlineTransportPhone, setInlineTransportPhone] = useState('');
  const [savingInlineTransport, setSavingInlineTransport] = useState(false);

  const transportOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...(transport ? [transport] : []),
          ...(masterTransports || []),
          ...TRANSPORTERS,
        ])
      ),
    [transport, masterTransports]
  );

  const existingGroups = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      const g = (it.group || it.category || '').trim();
      if (g) set.add(g);
    });
    return Array.from(set).sort();
  }, [items]);

  const previewAutoItemCode = useMemo(() => {
    const used = new Set<string>();
    items.forEach((it) => {
      if (it.itemCode) used.add(it.itemCode.toUpperCase());
      if (it.sku) used.add(it.sku.toUpperCase());
    });
    return generateUniqueItemCode(used, inlineItemName);
  }, [items, inlineItemName]);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      setError(null);
      setSavedAndNewBanner(null);
      setPartyLookupOpen(false);
      setPartySearch('');
      setPartyHighlightIdx(0);
      setShowInlineParty(false);
      setInlinePreferredTransport('');
      setInlineBookingStation('');
      setShowInlineItem(false);
      setShowInlineTransport(false);
      setInlineTransportName('');
      setInlineTransportCity('');
      setInlineTransportPhone('');
      setCreditOverrideReason('');
      setItemAutoFocus({ rowIdx: -1, nonce: 0 });
      if (duplicateFromOrder) {
        const dupPartyExists = parties.some((p) => p.id === duplicateFromOrder.partyId);
        setPartyId(dupPartyExists ? duplicateFromOrder.partyId : parties[0]?.id || '');
        setPoRef(duplicateFromOrder.poRef || '');
        setOrderDate(new Date().toISOString().slice(0, 10));
        setDueDate(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
        setPriority(duplicateFromOrder.priority || 'Normal');
        setTransport(duplicateFromOrder.transport || TRANSPORTERS[0]);
        setTransportMode(duplicateFromOrder.transportMode || DEFAULT_TRANSPORT_MODE);
        setBookingStation(duplicateFromOrder.bookingStation || '');
        setPaymentTerms(duplicateFromOrder.paymentTerms || PAYMENT_TERMS[0]);
        setBaleCountInput(
          duplicateFromOrder.baleCount && duplicateFromOrder.baleCount > 0
            ? String(duplicateFromOrder.baleCount)
            : ''
        );
        setDiscountType(duplicateFromOrder.discountType || 'percent');
        setDiscountInput(
          duplicateFromOrder.discountValue && duplicateFromOrder.discountValue > 0
            ? String(duplicateFromOrder.discountValue)
            : ''
        );
        setTransportChargesInput(
          duplicateFromOrder.transportCharges && duplicateFromOrder.transportCharges > 0
            ? String(duplicateFromOrder.transportCharges)
            : ''
        );
        setRoundOffInput(
          duplicateFromOrder.roundOff ? String(duplicateFromOrder.roundOff) : ''
        );
        setNotes(
          duplicateFromOrder.notes
            ? `${duplicateFromOrder.notes}`
            : `Duplicated from ${duplicateFromOrder.globalOrderNumber}`
        );
        setLineItems(
          duplicateFromOrder.lineItems.length > 0
            ? duplicateFromOrder.lineItems.map((line) => ({
                itemId: line.itemId || '',
                sku: line.sku || '',
                itemName: line.itemName || '',
                subQuality: line.subQuality || DEFAULT_SUB_QUALITY,
                shade: line.shade || '',
                unit: line.unit || 'Mtr',
                baleSize: line.baleSize,
                orderedQty: Number(line.orderedQty) || 0,
                dispatchedQty: 0,
                altQty: line.altQty,
                altUnit: line.altUnit,
                rate: Number(line.rate) || 0,
                amount: (Number(line.orderedQty) || 0) * (Number(line.rate) || 0),
              }))
            : [
                {
                  itemId: '',
                  sku: '',
                  itemName: '',
                  subQuality: DEFAULT_SUB_QUALITY,
                  shade: '',
                  unit: 'Mtr',
                  orderedQty: 0,
                  dispatchedQty: 0,
                  rate: 0,
                  amount: 0,
                },
              ]
        );
      } else {
        setPartyId((prev) => {
          if (initialPartyId && parties.some((p) => p.id === initialPartyId)) {
            return initialPartyId;
          }
          return prev && parties.some((p) => p.id === prev)
            ? prev
            : parties[0]?.id || '';
        });
        setPoRef('');
        setOrderDate(new Date().toISOString().slice(0, 10));
        setDueDate(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
        setPriority('Normal');
        setTransportMode(DEFAULT_TRANSPORT_MODE);
        setBaleCountInput('');
        setDiscountType('percent');
        setDiscountInput('');
        setTransportChargesInput('');
        setRoundOffInput('');
        setNotes('');

        setLineItems([
          {
            itemId: '',
            sku: '',
            itemName: '',
            subQuality: DEFAULT_SUB_QUALITY,
            shade: '',
            unit: 'Mtr',
            orderedQty: 0,
            dispatchedQty: 0,
            rate: 0,
            amount: 0,
          },
        ]);
      }
      setSubQualityAutoOpen({ rowIdx: -1, nonce: 0 });
    }
  }, [open, parties, items, duplicateFromOrder, initialPartyId]);

  const selectedParty = useMemo(
    () => parties.find((p) => p.id === partyId) || parties[0] || null,
    [parties, partyId]
  );

  const isPartyLocked = role === 'client' && !isAgentPortal;

  // Recent parties (up to 5 most recently ordered active parties) for 1-click selection
  const recentParties = useMemo(() => {
    if (isPartyLocked || parties.length <= 1) return [];
    const partyMap = new Map(parties.map((p) => [p.id, p]));
    const picked: Party[] = [];
    const seen = new Set<string>();
    const sortedOrders = [...orders].sort((a, b) =>
      String(b.orderDate || '').localeCompare(String(a.orderDate || ''))
    );
    for (const o of sortedOrders) {
      if (!o.partyId || seen.has(o.partyId)) continue;
      const p = partyMap.get(o.partyId);
      if (!p || p.accountStatus === 'Suspended') continue;
      seen.add(o.partyId);
      picked.push(p);
      if (picked.length >= 5) break;
    }
    return picked;
  }, [orders, parties, isPartyLocked]);

  // Most recent order for the currently selected party (for 1-click "Repeat Last Order")
  const lastOrderForParty = useMemo(() => {
    if (!selectedParty) return null;
    const partyOrders = orders
      .filter((o) => o.partyId === selectedParty.id && (o.lineItems?.length || 0) > 0)
      .sort((a, b) =>
        String(b.orderDate || '').localeCompare(String(a.orderDate || ''))
      );
    return partyOrders[0] || null;
  }, [orders, selectedParty]);

  // Historical & standard shades for instant shade autocomplete
  const shadeSuggestions = useMemo(() => {
    const set = new Set<string>([
      'White',
      'Assorted',
      'Ivory',
      'Maroon',
      'Navy',
      'Red',
      'Green',
      'Blue',
      'Black',
      'Check',
      'Striped',
    ]);
    for (const o of orders) {
      for (const l of o.lineItems || []) {
        const s = (l.shade || '').trim();
        if (s) set.add(s);
      }
    }
    return Array.from(set).slice(0, 40);
  }, [orders]);

  function focusLineQtyOrBales(idx: number, hasBaleSize: boolean) {
    requestAnimationFrame(() => {
      const target = hasBaleSize
        ? baleInputRefs.current[idx] || qtyInputRefs.current[idx]
        : qtyInputRefs.current[idx];
      if (target) {
        target.focus();
        target.select();
      }
    });
  }

  function appendBlankRowAndFocus() {
    setLineItems((prev) => {
      const nextIdx = prev.length;
      const next = [
        ...prev,
        {
          itemId: '',
          sku: '',
          itemName: '',
          subQuality: DEFAULT_SUB_QUALITY,
          shade: '',
          unit: 'Mtr',
          orderedQty: 0,
          dispatchedQty: 0,
          rate: 0,
          amount: 0,
        },
      ];
      setItemAutoFocus({ rowIdx: nextIdx, nonce: Date.now() });
      return next;
    });
  }

  function handleDuplicateLineRow(idx: number) {
    setLineItems((prev) => {
      const src = prev[idx];
      if (!src) return prev;
      const copy = {
        ...src,
        dispatchedQty: 0,
      };
      const next = [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
      requestAnimationFrame(() => {
        const target =
          getLineBaleSize(copy, transportMode) > 0
            ? baleInputRefs.current[idx + 1] || qtyInputRefs.current[idx + 1]
            : qtyInputRefs.current[idx + 1];
        target?.focus();
        target?.select();
      });
      return next;
    });
  }

  function handleRepeatLastOrder() {
    if (!lastOrderForParty) return;
    setError(null);
    if (lastOrderForParty.transport) setTransport(lastOrderForParty.transport);
    if (lastOrderForParty.transportMode) {
      setTransportMode(lastOrderForParty.transportMode);
    }
    if (lastOrderForParty.bookingStation) {
      setBookingStation(lastOrderForParty.bookingStation);
    }
    if (lastOrderForParty.paymentTerms) {
      setPaymentTerms(lastOrderForParty.paymentTerms);
    }
    if (lastOrderForParty.priority) {
      setPriority(lastOrderForParty.priority);
    }
    const modeToUse = lastOrderForParty.transportMode || transportMode;
    const repeatedLines = lastOrderForParty.lineItems
      .filter((line) => {
        const cat = resolveCatalogItemForOrderLine(line);
        return !(cat && isItemDeactivated(cat));
      })
      .map((line) => {
        const plHit = findPricelistRateForItem(line.itemId, line.itemName);
        const effRate = plHit ? plHit.rate : Number(line.rate) || 0;
        const effUnit = plHit?.unit || line.unit || 'Mtr';
        const cat = resolveCatalogItemForOrderLine(line);
        const baleSize =
          Number(line.baleSize || 0) ||
          getItemBaleSizeForMode(cat, modeToUse);
        const orderedQty = Number(line.orderedQty) || 0;
        const altQty =
          line.altQty ??
          (baleSize > 0 && orderedQty > 0
            ? calcWholeBalesFromQty(orderedQty, baleSize)
            : undefined);
        return {
          itemId: line.itemId || '',
          sku: line.sku || '',
          itemName: line.itemName || '',
          subQuality: line.subQuality || DEFAULT_SUB_QUALITY,
          shade: line.shade || '',
          unit: effUnit,
          baleSize: baleSize > 0 ? baleSize : undefined,
          _baleOverridden: false,
          _qtyDriver: 'qty' as const,
          orderedQty,
          dispatchedQty: 0,
          altQty,
          altUnit: altQty ? line.altUnit || 'Bales' : line.altUnit,
          rate: effRate,
          amount: orderedQty * effRate,
        };
      });
    if (repeatedLines.length > 0) {
      setLineItems(repeatedLines);
      focusLineQtyOrBales(0, Number(repeatedLines[0].baleSize || 0) > 0);
    }
  }

  function advanceFromNumericCell(idx: number, fromField: 'bales' | 'qty' | 'rate') {
    const row = lineItems[idx];
    if (!row) return;
    if ((fromField === 'bales' || fromField === 'qty') && row.rate <= 0) {
      const rateEl = rateInputRefs.current[idx];
      if (rateEl) {
        rateEl.focus();
        rateEl.select();
        return;
      }
    }
    if (idx + 1 < lineItems.length) {
      setItemAutoFocus({ rowIdx: idx + 1, nonce: Date.now() });
    } else {
      appendBlankRowAndFocus();
    }
  }

  const filteredLookupParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter((p) => {
      const haystack = [
        getPartyDisplayName(p),
        p.name,
        p.code,
        p.city,
        p.gstin,
        p.phone,
        p.accountStatus,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [parties, partySearch]);

  useEffect(() => {
    setPartyHighlightIdx(0);
  }, [partySearch, partyLookupOpen]);

  useEffect(() => {
    if (!partyLookupOpen) return;
    const focusTimer = window.setTimeout(() => {
      partySearchInputRef.current?.focus();
    }, 10);
    const handleOutsideMouseDown = (e: MouseEvent) => {
      if (partyLookupRef.current && !partyLookupRef.current.contains(e.target as Node)) {
        setPartyLookupOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleOutsideMouseDown);
    };
  }, [partyLookupOpen]);

  const selectableItems = useMemo(
    () => items.filter((it) => !isItemDeactivated(it)),
    [items]
  );

  function resolveCatalogItemForOrderLine(
    line: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName'>
  ): CatalogItem | undefined {
    if (line.itemId) {
      const byId = items.find((it) => it.id === line.itemId);
      if (byId) return byId;
    }
    const cleanSku = (line.sku || '').trim().toLowerCase();
    if (cleanSku && cleanSku !== 'itm' && cleanSku !== 'item') {
      const bySku = items.find(
        (it) =>
          (it.itemCode || '').trim().toLowerCase() === cleanSku ||
          (it.sku || '').trim().toLowerCase() === cleanSku
      );
      if (bySku) return bySku;
    }
    const cleanName = (line.itemName || '').trim().toLowerCase();
    if (cleanName) {
      return items.find(
        (it) =>
          it.name.trim().toLowerCase() === cleanName ||
          (it.displayName || '').trim().toLowerCase() === cleanName
      );
    }
    return undefined;
  }

  const heldOrderItems = useMemo(() => {
    const seen = new Map<string, { name: string; reason: string }>();
    for (const line of lineItems) {
      const cat = resolveCatalogItemForOrderLine(line);
      if (cat && isItemBookingOnHold(cat) && !seen.has(cat.id)) {
        seen.set(cat.id, {
          name: cat.displayName || cat.name,
          reason: cat.statusReason || '',
        });
      }
    }
    return Array.from(seen.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineItems, items]);

  const deactivatedOrderItems = useMemo(() => {
    const seen = new Map<string, string>();
    for (const line of lineItems) {
      const cat = resolveCatalogItemForOrderLine(line);
      if (cat && isItemDeactivated(cat) && !seen.has(cat.id)) {
        seen.set(cat.id, cat.displayName || cat.name);
      }
    }
    return Array.from(seen.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineItems, items]);

  const selectedPartyStatus: PartyAccountStatus =
    selectedParty?.accountStatus || 'Active';
  const isSuspendedParty = selectedPartyStatus === 'Suspended';
  const isOnHoldParty = selectedPartyStatus === 'On Hold';
  const isInactiveParty = selectedPartyStatus === 'Inactive';
  const isOrderBookingBlocked =
    isSuspendedParty ||
    (isOnHoldParty && !onHoldAcknowledged) ||
    deactivatedOrderItems.length > 0;

  const lastSyncedTransportPartyRef = useRef<string>('');

  useEffect(() => {
    setOnHoldAcknowledged(false);
  }, [selectedParty?.id, open]);

  useEffect(() => {
    if (!open) {
      lastSyncedTransportPartyRef.current = '';
      return;
    }
    const nextPartyId = selectedParty?.id || '';
    if (!nextPartyId || lastSyncedTransportPartyRef.current === nextPartyId) {
      return;
    }
    lastSyncedTransportPartyRef.current = nextPartyId;
    const preferred = selectedParty?.preferredTransport?.trim();
    if (preferred) {
      setTransport(preferred);
    } else {
      setTransport(masterTransports?.[0] || TRANSPORTERS[0]);
    }
    setBookingStation(
      selectedParty?.bookingStation?.trim() || selectedParty?.city?.trim() || ''
    );
  }, [
    open,
    selectedParty?.id,
    selectedParty?.preferredTransport,
    selectedParty?.bookingStation,
    selectedParty?.city,
    masterTransports,
  ]);

  const activePartyPricelists = useMemo(
    () =>
      selectedParty && pricelists
        ? getActivePricelistsForParty(
            pricelists,
            selectedParty.id,
            selectedParty.defaultPricelistId
          )
        : [],
    [pricelists, selectedParty]
  );

  const [selectedPricelistId, setSelectedPricelistId] = useState<string>('');

  useEffect(() => {
    setSelectedPricelistId(activePartyPricelists[0]?.id || '');
  }, [selectedParty?.id, selectedParty?.defaultPricelistId, activePartyPricelists]);

  const activePricelist = useMemo(
    () =>
      activePartyPricelists.find((pl) => pl.id === selectedPricelistId) ||
      activePartyPricelists[0] ||
      null,
    [activePartyPricelists, selectedPricelistId]
  );

  function findPricelistRateForItem(
    itemId: string,
    qualityName: string
  ): { rate: number; unit: string } | null {
    if (!activePricelist) return null;
    const normalizedName = qualityName.trim().toLowerCase();
    const matched = activePricelist.items.find(
      (row) =>
        (itemId && row.itemId === itemId) ||
        row.quality.trim().toLowerCase() === normalizedName
    );
    return matched ? { rate: matched.rate, unit: matched.unit } : null;
  }

  function handleApplyActivePricelist() {
    if (!activePricelist) return;
    if (activePricelist.paymentTerms) {
      setPaymentTerms(activePricelist.paymentTerms);
    }
    setLineItems((prev) =>
      prev.map((line) => {
        const hit = findPricelistRateForItem(line.itemId, line.itemName);
        if (!hit) return line;
        return {
          ...line,
          rate: hit.rate,
          unit: hit.unit || line.unit,
          amount: line.orderedQty * hit.rate,
        };
      })
    );
  }

  const parsedDiscountValue = useMemo(() => {
    const num = Number(discountInput);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [discountInput]);

  const parsedTransportCharges = useMemo(() => {
    const num = Number(transportChargesInput);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
  }, [transportChargesInput]);

  const parsedRoundOff = useMemo(() => {
    const num = Number(roundOffInput);
    return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
  }, [roundOffInput]);

  const totals = useMemo(
    () =>
      computeOrderMetrics(
        lineItems,
        false,
        {
          type: discountType,
          value: parsedDiscountValue,
        },
        {
          transportCharges: parsedTransportCharges,
          roundOff: parsedRoundOff,
        }
      ),
    [
      lineItems,
      discountType,
      parsedDiscountValue,
      parsedTransportCharges,
      parsedRoundOff,
    ]
  );

  const effectiveDiscountPct = useMemo(() => {
    if (totals.subtotal <= 0 || totals.discountAmount <= 0) return 0;
    return Math.round((totals.discountAmount / totals.subtotal) * 10000) / 100;
  }, [totals.subtotal, totals.discountAmount]);

  const creditSnap = useMemo(
    () => computePartyCreditSnapshot(selectedParty, orders, totals.totalAmount),
    [selectedParty, orders, totals.totalAmount]
  );

  useEffect(() => {
    setCreditOverrideReason('');
  }, [selectedParty?.id]);

  const currencySymbol = currency === 'INR' ? '₹' : '$';

  const derivedLineBales = useMemo(() => {
    const sum = lineItems.reduce((acc, line) => {
      if ((line.altUnit || '').toLowerCase().startsWith('bale') && Number(line.altQty || 0) > 0) {
        return acc + Number(line.altQty || 0);
      }
      if ((line.unit || '').toLowerCase().startsWith('bale') && Number(line.orderedQty || 0) > 0) {
        return acc + Number(line.orderedQty || 0);
      }
      return acc;
    }, 0);
    return Math.round(sum * 100) / 100;
  }, [lineItems]);

  const resolvedBaleCount = useMemo(() => {
    if (baleCountInput.trim() !== '') {
      const parsed = Number(baleCountInput);
      return Number.isFinite(parsed) && parsed > 0
        ? Math.round(parsed * 100) / 100
        : 0;
    }
    return derivedLineBales;
  }, [baleCountInput, derivedLineBales]);

  const activeModeMeta = useMemo(
    () => getTransportModeMeta(transportMode) || TRANSPORT_MODES[1],
    [transportMode]
  );

  function findCatalogItemForLine(line: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName'>): CatalogItem | undefined {
    if (line.itemId) {
      const byId = items.find((it) => it.id === line.itemId);
      if (byId) return byId;
    }
    const cleanSku = (line.sku || '').trim().toUpperCase();
    if (cleanSku) {
      const bySku = items.find(
        (it) =>
          (it.itemCode || '').toUpperCase() === cleanSku ||
          (it.sku || '').toUpperCase() === cleanSku
      );
      if (bySku) return bySku;
    }
    const cleanName = (line.itemName || '').trim().toLowerCase();
    if (cleanName) {
      return items.find(
        (it) =>
          (it.displayName || '').trim().toLowerCase() === cleanName ||
          it.name.trim().toLowerCase() === cleanName
      );
    }
    return undefined;
  }

  function getCatalogBaleSize(
    line: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName'>,
    mode: TransportMode = transportMode
  ): number {
    return getItemBaleSizeForMode(findCatalogItemForLine(line), mode);
  }

  function getLineBaleSize(
    line: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName' | 'baleSize'> & {
      _baleOverridden?: boolean;
    },
    mode: TransportMode = transportMode
  ): number {
    if (line._baleOverridden) {
      return Math.max(0, Number(line.baleSize) || 0);
    }
    const explicit = Math.max(0, Number(line.baleSize) || 0);
    if (explicit > 0) return explicit;
    return getCatalogBaleSize(line, mode);
  }

  function handleTransportModeChange(nextMode: TransportMode) {
    const prevAutoBales = derivedLineBales;
    setTransportMode(nextMode);
    setLineItems((prev) =>
      prev.map((line) => {
        if (line._baleOverridden) return line;
        const nextBaleSize = getCatalogBaleSize(line, nextMode);
        const isBaleAltUnit =
          !line.altUnit || line.altUnit.toLowerCase().startsWith('bale');
        if (!isBaleAltUnit) {
          return {
            ...line,
            baleSize: nextBaleSize > 0 ? nextBaleSize : undefined,
          };
        }
        if (nextBaleSize <= 0) {
          return {
            ...line,
            baleSize: undefined,
          };
        }
        const currentBales = Number(line.altQty || 0);
        if (line._qtyDriver === 'bales' && currentBales > 0) {
          const nextOrderedQty = calcQtyFromBales(currentBales, nextBaleSize);
          return {
            ...line,
            baleSize: nextBaleSize,
            orderedQty: nextOrderedQty,
            amount: nextOrderedQty * line.rate,
            altUnit: 'Bales',
          };
        }
        if (line.orderedQty > 0) {
          return {
            ...line,
            baleSize: nextBaleSize,
            altUnit: 'Bales',
            altQty: calcWholeBalesFromQty(line.orderedQty, nextBaleSize),
          };
        }
        return {
          ...line,
          baleSize: nextBaleSize,
        };
      })
    );
    if (
      baleCountInput.trim() !== '' &&
      Number(baleCountInput) === prevAutoBales
    ) {
      setBaleCountInput('');
    }
  }

  function handleLineItemSelect(idx: number, selectedId: string) {
    if (!selectedId) {
      setLineItems((prev) => {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          itemId: '',
          sku: '',
          itemName: '',
          subQuality: DEFAULT_SUB_QUALITY,
          baleSize: undefined,
          _baleOverridden: false,
          rate: 0,
          amount: 0,
        };
        return next;
      });
      return;
    }
    const found = items.find((i) => i.id === selectedId);
    if (!found) return;
    if (isItemDeactivated(found)) {
      setError(
        `"${found.displayName || found.name}" is Deactivated and cannot be booked on new orders.`
      );
      return;
    }
    const resolvedName = found.displayName || found.name;
    const plMatch = findPricelistRateForItem(found.id, resolvedName);
    const nextRate = plMatch ? plMatch.rate : found.defaultRate;
    const nextUnit = plMatch?.unit || found.unit;
    const baleSize = getItemBaleSizeForMode(found, transportMode);

    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[idx];
      const isBaleAlt = !cur.altUnit || cur.altUnit.toLowerCase().startsWith('bale');
      let nextOrderedQty = cur.orderedQty;
      let nextAltQty = cur.altQty;
      let nextAltUnit = cur.altUnit;
      let nextDriver = cur._qtyDriver;

      if (baleSize > 0 && isBaleAlt) {
        if (cur._qtyDriver === 'bales' && Number(cur.altQty || 0) > 0) {
          nextOrderedQty = calcQtyFromBales(Number(cur.altQty), baleSize);
          nextAltUnit = 'Bales';
        } else if (nextOrderedQty > 0) {
          nextAltQty = calcWholeBalesFromQty(nextOrderedQty, baleSize);
          nextAltUnit = 'Bales';
        } else if (Number(cur.altQty || 0) > 0) {
          nextOrderedQty = calcQtyFromBales(Number(cur.altQty), baleSize);
          nextAltUnit = 'Bales';
          nextDriver = 'bales';
        }
      }

      const nextSubs = getItemSubQualities(found);
      const keepSub =
        cur.subQuality &&
        nextSubs.some((s) => s.toLowerCase() === cur.subQuality!.trim().toLowerCase())
          ? cur.subQuality
          : DEFAULT_SUB_QUALITY;

      next[idx] = {
        ...cur,
        itemId: found.id,
        sku: found.itemCode || found.sku,
        itemName: resolvedName,
        subQuality: keepSub,
        unit: nextUnit,
        baleSize: baleSize > 0 ? baleSize : undefined,
        _baleOverridden: false,
        _qtyDriver: nextDriver,
        orderedQty: nextOrderedQty,
        altQty: nextAltQty,
        altUnit: nextAltUnit,
        rate: nextRate,
        amount: nextOrderedQty * nextRate,
      };
      return next;
    });

    // Smart keyboard flow: only pop open Sub-Quality if this item has custom sub-qualities;
    // otherwise jump straight into Bales (if baleSize > 0) or Total Qty!
    const customSubs = getItemSubQualities(found).filter(
      (s) => s.trim().toLowerCase() !== DEFAULT_SUB_QUALITY.toLowerCase()
    );
    if (customSubs.length > 0) {
      setSubQualityAutoOpen({ rowIdx: idx, nonce: Date.now() });
    } else {
      focusLineQtyOrBales(idx, baleSize > 0);
    }
  }

  function handleLineBaleSizeChange(idx: number, rawValue: string) {
    const trimmed = rawValue.trim();
    const parsed = trimmed === '' ? 0 : Math.max(0, Number(trimmed) || 0);
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[idx];
      const catalogSize = getCatalogBaleSize(cur, transportMode);
      const isBaleAlt = !cur.altUnit || cur.altUnit.toLowerCase().startsWith('bale');
      let nextOrderedQty = cur.orderedQty;
      let nextAltQty = cur.altQty;
      let nextAltUnit = cur.altUnit;

      if (parsed > 0 && isBaleAlt) {
        const currentBales = Number(cur.altQty || 0);
        if (cur._qtyDriver === 'bales' && currentBales > 0) {
          nextOrderedQty = calcQtyFromBales(currentBales, parsed);
          nextAltUnit = 'Bales';
        } else if (cur.orderedQty > 0) {
          nextAltQty = calcWholeBalesFromQty(cur.orderedQty, parsed);
          nextAltUnit = 'Bales';
        } else if (currentBales > 0) {
          nextOrderedQty = calcQtyFromBales(currentBales, parsed);
          nextAltUnit = 'Bales';
        }
      }

      next[idx] = {
        ...cur,
        baleSize: parsed > 0 ? parsed : undefined,
        _baleOverridden: parsed !== catalogSize,
        orderedQty: nextOrderedQty,
        amount: nextOrderedQty * cur.rate,
        altQty: nextAltQty,
        altUnit: nextAltUnit,
      };
      return next;
    });
  }

  function handleResetLineBaleSize(idx: number) {
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[idx];
      const catalogSize = getCatalogBaleSize(cur, transportMode);
      const isBaleAlt = !cur.altUnit || cur.altUnit.toLowerCase().startsWith('bale');
      let nextOrderedQty = cur.orderedQty;
      let nextAltQty = cur.altQty;
      let nextAltUnit = cur.altUnit;

      if (catalogSize > 0 && isBaleAlt) {
        const currentBales = Number(cur.altQty || 0);
        if (cur._qtyDriver === 'bales' && currentBales > 0) {
          nextOrderedQty = calcQtyFromBales(currentBales, catalogSize);
          nextAltUnit = 'Bales';
        } else if (cur.orderedQty > 0) {
          nextAltQty = calcWholeBalesFromQty(cur.orderedQty, catalogSize);
          nextAltUnit = 'Bales';
        }
      }

      next[idx] = {
        ...cur,
        baleSize: catalogSize > 0 ? catalogSize : undefined,
        _baleOverridden: false,
        orderedQty: nextOrderedQty,
        amount: nextOrderedQty * cur.rate,
        altQty: nextAltQty,
        altUnit: nextAltUnit,
      };
      return next;
    });
  }

  function handleLineQtyChange(idx: number, rawValue: string) {
    const qty = Math.max(0, Number(rawValue) || 0);
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[idx];
      const baleSize = getLineBaleSize(cur, transportMode);
      const isBaleAlt = !cur.altUnit || cur.altUnit.toLowerCase().startsWith('bale');
      const shouldSyncBales = baleSize > 0 && isBaleAlt;

      next[idx] = {
        ...cur,
        _qtyDriver: 'qty',
        orderedQty: qty,
        amount: qty * cur.rate,
        altQty: shouldSyncBales
          ? calcWholeBalesFromQty(qty, baleSize)
          : cur.altQty,
        altUnit: shouldSyncBales && qty > 0 ? 'Bales' : cur.altUnit,
      };
      return next;
    });
  }

  function handleLineAltQtyChange(idx: number, rawValue: string) {
    const trimmed = rawValue.trim();
    const parsed = trimmed === '' ? undefined : Math.max(0, Number(trimmed) || 0);
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[idx];
      const effectiveAltUnit = cur.altUnit || 'Bales';
      const baleSize = getLineBaleSize(cur, transportMode);
      const isBaleAlt = effectiveAltUnit.toLowerCase().startsWith('bale');

      let nextOrderedQty = cur.orderedQty;
      if (baleSize > 0 && isBaleAlt) {
        nextOrderedQty = parsed && parsed > 0 ? calcQtyFromBales(parsed, baleSize) : 0;
      }

      next[idx] = {
        ...cur,
        _qtyDriver: 'bales',
        orderedQty: nextOrderedQty,
        amount: nextOrderedQty * cur.rate,
        altQty: parsed && parsed > 0 ? parsed : undefined,
        altUnit: parsed && parsed > 0 ? effectiveAltUnit : cur.altUnit,
      };
      return next;
    });
  }

  function handleLineAltUnitChange(idx: number, nextAltUnit: string) {
    setLineItems((prev) => {
      const next = [...prev];
      const cur = next[idx];
      const baleSize = getLineBaleSize(cur, transportMode);
      const isBaleAlt = nextAltUnit.toLowerCase().startsWith('bale');

      next[idx] = {
        ...cur,
        altUnit: nextAltUnit,
        altQty:
          isBaleAlt && baleSize > 0 && cur.orderedQty > 0
            ? calcWholeBalesFromQty(cur.orderedQty, baleSize)
            : cur.altQty,
      };
      return next;
    });
  }

  // Sub-quality suggestions per item (Catalog predefined + historical order sub-qualities)
  const historicalSubQualitiesByItem = useMemo(() => {
    const map = new Map<string, string[]>();
    const addForKey = (key: string, sub?: string) => {
      const cleanKey = key.trim().toLowerCase();
      const cleanSub = (sub || '').trim();
      if (!cleanKey || !cleanSub) return;
      const cur = map.get(cleanKey) || [];
      if (!cur.some((v) => v.toLowerCase() === cleanSub.toLowerCase())) {
        cur.push(cleanSub);
        map.set(cleanKey, cur);
      }
    };
    for (const o of orders) {
      for (const l of o.lineItems || []) {
        if (!l.subQuality) continue;
        if (l.itemId) addForKey(`id:${l.itemId}`, l.subQuality);
        if (l.itemName) addForKey(`name:${l.itemName}`, l.subQuality);
      }
    }
    return map;
  }, [orders]);

  function getLineSubQualitySuggestions(
    line: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName'>
  ): string[] {
    const cat = resolveCatalogItemForOrderLine(line);
    const catalogSubs = getItemSubQualities(cat);
    const fromId = line.itemId
      ? historicalSubQualitiesByItem.get(`id:${line.itemId.trim().toLowerCase()}`) || []
      : [];
    const fromName = line.itemName
      ? historicalSubQualitiesByItem.get(`name:${line.itemName.trim().toLowerCase()}`) || []
      : [];
    return parseSubQualities([...catalogSubs, ...fromId, ...fromName]);
  }

  const lineItemGroups = useMemo(
    () =>
      computeContiguousItemGroups(
        lineItems,
        (l) => l.itemId || l.itemName.trim()
      ),
    [lineItems]
  );

  function handleAddSubCategoryRow(idx: number) {
    const src = lineItems[idx];
    if (!src || (!src.itemId && !src.itemName.trim())) return;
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
    const candidateSubs = getSubQualityOptions(getLineSubQualitySuggestions(src));
    const nextUnusedSub =
      candidateSubs.find((s) => !usedSubs.has(s.toLowerCase())) || '';

    const newRow: OrderLineItem & {
      _baleOverridden?: boolean;
      _qtyDriver?: 'bales' | 'qty';
    } = {
      itemId: src.itemId,
      sku: src.sku,
      itemName: src.itemName,
      subQuality: nextUnusedSub,
      shade: src.shade,
      unit: src.unit,
      baleSize: src.baleSize,
      _baleOverridden: src._baleOverridden,
      _qtyDriver: 'qty',
      orderedQty: 0,
      dispatchedQty: 0,
      altQty: undefined,
      altUnit: src.altUnit || 'Bales',
      rate: src.rate,
      amount: 0,
    };

    setLineItems((prev) => [
      ...prev.slice(0, insertAt),
      newRow,
      ...prev.slice(insertAt),
    ]);
    setSubQualityAutoOpen({ rowIdx: insertAt, nonce: Date.now() });
  }

  // Smart regular item suggestions based on party history
  const suggestedItems = useMemo(() => {
    if (!selectedParty) return [];
    const map = new Map<
      string,
      { itemId: string; sku: string; itemName: string; subQuality: string; shade: string; unit: string; rate: number; avgQty: number; count: number }
    >();
    orders
      .filter((o) => o.partyId === selectedParty.id)
      .forEach((o) => {
        o.lineItems.forEach((l) => {
          const matchedCat = resolveCatalogItemForOrderLine(l);
          if (matchedCat && isItemDeactivated(matchedCat)) return;
          const suggestionKey = `${l.itemName}::${(l.subQuality || '').trim().toLowerCase()}`;
          const cur = map.get(suggestionKey);
          if (!cur) {
            map.set(suggestionKey, {
              itemId: l.itemId,
              sku: l.sku,
              itemName: l.itemName,
              subQuality: (l.subQuality || '').trim(),
              shade: l.shade,
              unit: l.unit,
              rate: l.rate,
              avgQty: l.orderedQty,
              count: 1,
            });
          } else {
            cur.avgQty = Math.round((cur.avgQty * cur.count + l.orderedQty) / (cur.count + 1));
            cur.count += 1;
          }
        });
      });
    return Array.from(map.values()).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedParty, orders, items]);

  async function handleSaveInlineParty() {
    setError(null);
    const trimmedName = inlineName.trim();
    const cleanCode = inlineCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const cleanGmail = inlineGmail.trim().toLowerCase();

    if (!trimmedName || cleanCode.length < 2) {
      setError('Enter a party name and a 2–12 character party prefix code.');
      return;
    }
    if (!isValidIndianState(inlineState)) {
      setError('Select an Indian State / Union Territory for this party.');
      return;
    }
    if (cleanGmail && !isValidGmailAddress(cleanGmail)) {
      setError('Client Portal email must be a valid @gmail.com address.');
      return;
    }

    const resolvedBookingStation = (
      inlineBookingSameAsCity ? inlineCity : inlineBookingStation
    ).trim();

    try {
      const created = await onCreatePartyInline({
        name: trimmedName,
        code: cleanCode,
        city: inlineCity.trim(),
        state: inlineState,
        partyGroup: inlinePartyGroup.trim(),
        partySubGroup: inlinePartySubGroup.trim(),
        gstin: '',
        contactName: '',
        phone: '',
        portalGmail: cleanGmail,
        portalEnabled: Boolean(cleanGmail),
        accountStatus: inlineAccountStatus,
        preferredTransport: inlinePreferredTransport.trim(),
        bookingStation: resolvedBookingStation,
      });
      setPartyId(created.id);
      lastSyncedTransportPartyRef.current = created.id;
      const nextPref =
        created.preferredTransport?.trim() || inlinePreferredTransport.trim();
      if (nextPref) {
        setTransport(nextPref);
      }
      setBookingStation(
        created.bookingStation?.trim() ||
          resolvedBookingStation ||
          created.city?.trim() ||
          ''
      );
      setShowInlineParty(false);
      setInlineName('');
      setInlineCode('');
      setInlineCity('');
      setInlineState('');
      setInlinePartyGroup('');
      setInlinePartySubGroup('');
      setInlineGmail('');
      setInlineAccountStatus('Active');
      setInlinePreferredTransport('');
      setInlineBookingStation('');
      setInlineBookingSameAsCity(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create party.');
    }
  }

  async function handleSaveInlineItem() {
    if (!onCreateItemInline) return;
    setError(null);
    const trimmedQuality = inlineItemName.trim();
    const trimmedGroup = inlineItemGroup.trim();
    const cleanedCode = inlineItemCode
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 3);

    if (!trimmedQuality) {
      setError('Enter a Quality Name to create a new item.');
      return;
    }
    if (!trimmedGroup) {
      setError('Enter an Item Group (e.g. Cotton Handloom) for the new item.');
      return;
    }
    if (cleanedCode && !isValidItemCode(cleanedCode)) {
      setError('Custom Unique ID must be exactly 3 alphanumeric characters (or leave blank to auto-assign).');
      return;
    }

    const rateNum = Math.max(0, Number(inlineItemRate) || 0);
    const qtyNum = Math.max(0, Number(inlineItemQty) || 0);

    setSavingInlineItem(true);
    try {
      const parsedInlineSubs = parseSubQualities(inlineItemSubQualities);
      const created = await onCreateItemInline({
        name: trimmedQuality,
        itemCode: cleanedCode || undefined,
        unit: inlineItemUnit || 'Mtr',
        group: trimmedGroup,
        subGroup: serializeSubQualities(parsedInlineSubs),
        subQualities: parsedInlineSubs,
        fabrics: inlineItemFabrics.trim(),
        displayName: inlineItemDisplayName.trim() || trimmedQuality,
        defaultRate: rateNum,
        baleSizeSmall: Math.max(0, Number(inlineItemBaleSmall) || 0),
        baleSizeMedium: Math.max(0, Number(inlineItemBaleMedium) || 0),
        baleSizeLarge: Math.max(0, Number(inlineItemBaleLarge) || 0),
      });

      const createdBaleSize = getItemBaleSizeForMode(created, transportMode);
      const autoBales =
        createdBaleSize > 0 && qtyNum > 0
          ? calcWholeBalesFromQty(qtyNum, createdBaleSize)
          : undefined;

      const newOrderLine: OrderLineItem & {
        _baleOverridden?: boolean;
        _qtyDriver?: 'bales' | 'qty';
      } = {
        itemId: created.id,
        sku: created.itemCode || created.sku,
        itemName: created.displayName || created.name,
        subQuality:
          parsedInlineSubs.length === 1 ? parsedInlineSubs[0] : DEFAULT_SUB_QUALITY,
        shade: '',
        unit: created.unit || 'PAIRS',
        baleSize: createdBaleSize > 0 ? createdBaleSize : undefined,
        _baleOverridden: false,
        _qtyDriver: qtyNum > 0 ? 'qty' : undefined,
        orderedQty: qtyNum,
        dispatchedQty: 0,
        altQty: autoBales,
        altUnit: autoBales ? 'Bales' : undefined,
        rate: created.defaultRate || rateNum,
        amount: qtyNum * (created.defaultRate || rateNum),
      };

      setLineItems((prev) => {
        if (
          prev.length === 1 &&
          !prev[0].itemName.trim() &&
          prev[0].orderedQty === 0
        ) {
          return [newOrderLine];
        }
        return [...prev, newOrderLine];
      });

      setShowInlineItem(false);
      setInlineItemName('');
      setInlineItemCode('');
      setInlineItemUnit('PAIRS');
      setInlineItemGroup('');
      setInlineItemFabrics('');
      setInlineItemSubQualities('');
      setInlineItemDisplayName('');
      setInlineItemRate('');
      setInlineItemQty('');
      setInlineItemBaleSmall('');
      setInlineItemBaleMedium('');
      setInlineItemBaleLarge('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create item.');
    } finally {
      setSavingInlineItem(false);
    }
  }

  async function handleSaveInlineTransport() {
    if (!onCreateTransportInline) return;
    setError(null);
    const trimmedName = inlineTransportName.trim();
    if (!trimmedName) {
      setError('Enter a transport company name to add.');
      return;
    }

    const existingMatch = transportOptions.find(
      (t) => t.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (existingMatch) {
      setTransport(existingMatch);
      setShowInlineTransport(false);
      setInlineTransportName('');
      setInlineTransportCity('');
      setInlineTransportPhone('');
      return;
    }

    setSavingInlineTransport(true);
    try {
      const createdName = await onCreateTransportInline({
        name: trimmedName,
        city: inlineTransportCity.trim(),
        phone: inlineTransportPhone.trim(),
      });
      setTransport(createdName || trimmedName);
      setShowInlineTransport(false);
      setInlineTransportName('');
      setInlineTransportCity('');
      setInlineTransportPhone('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create transport.'
      );
    } finally {
      setSavingInlineTransport(false);
    }
  }

  async function handleSubmit(
    requestedStatus: 'Draft' | 'Open',
    options?: { keepOpenForNext?: boolean }
  ) {
    setError(null);
    setSavedAndNewBanner(null);
    if (!selectedParty) {
      setError('Please select or create a Buyer Party.');
      return;
    }
    if (isSuspendedParty) {
      setError(
        `New orders are blocked while ${getPartyDisplayName(selectedParty)} is Suspended. Reactivate the party account before booking.`
      );
      return;
    }
    if (isOnHoldParty && !onHoldAcknowledged) {
      setError(
        `Confirm the On Hold acknowledgment checkbox to authorize booking an order for ${getPartyDisplayName(selectedParty)}.`
      );
      return;
    }
    if (lineItems.length === 0) {
      setError('Add at least one line item.');
      return;
    }
    if (lineItems.some((l) => !l.itemName.trim() || l.orderedQty <= 0)) {
      setError('Every line item requires an item name and positive quantity.');
      return;
    }
    if (deactivatedOrderItems.length > 0) {
      setError(
        `Cannot place order with deactivated item${deactivatedOrderItems.length === 1 ? '' : 's'}: ${deactivatedOrderItems.join(', ')}. Please remove or replace before submitting.`
      );
      return;
    }
    if (
      totals.discountAmount > 0 &&
      Number.isFinite(maxDiscountPct) &&
      effectiveDiscountPct > maxDiscountPct + 0.01
    ) {
      setError(
        `Discount (${effectiveDiscountPct.toFixed(1)}%) exceeds your allowed limit of ${maxDiscountPct}%.`
      );
      return;
    }

    if (
      perms.isStaff &&
      creditSnap.requiresOverride &&
      !creditOverrideReason.trim()
    ) {
      setError(
        `Credit Control warning: enter a brief Credit Override Reason to proceed with booking for ${getPartyDisplayName(selectedParty)}.`
      );
      return;
    }

    const keepOpenForNext = Boolean(options?.keepOpenForNext);
    setSubmitting(true);
    setSubmittingMode(
      keepOpenForNext ? 'new' : requestedStatus === 'Draft' ? 'draft' : 'close'
    );
    try {
      const cleanLineItems: OrderLineItem[] = lineItems.map(
        ({ _baleOverridden: _ignoredOverride, _qtyDriver: _ignoredDriver, ...rest }) => {
          const effSize = Number(rest.baleSize || 0);
          const resolvedSub = (rest.subQuality || '').trim() || DEFAULT_SUB_QUALITY;
          return effSize > 0
            ? { ...rest, subQuality: resolvedSub, baleSize: effSize }
            : { ...rest, subQuality: resolvedSub, baleSize: undefined };
        }
      );

      const overrideParts: string[] = [];
      if (isOnHoldParty) {
        overrideParts.push(
          `On Hold account override acknowledged for ${getPartyDisplayName(selectedParty)}`
        );
      }
      if (perms.isStaff && creditSnap.requiresOverride && creditOverrideReason.trim()) {
        const breachTags: string[] = [];
        if (creditSnap.exceedsLimit) {
          breachTags.push(
            `Credit Limit exceeded by ${formatMoney(creditSnap.excessAmount, currency)}`
          );
        }
        if (creditSnap.hasOverdueBreach) {
          breachTags.push(
            `${creditSnap.overdueOrders.length} overdue order(s) > ${creditSnap.creditDays}d`
          );
        }
        overrideParts.push(
          `Tally Credit Override (${breachTags.join('; ')}): ${creditOverrideReason.trim()}`
        );
      }

      const finalNotes =
        perms.isStaff && creditSnap.requiresOverride && creditOverrideReason.trim()
          ? [notes.trim(), `[Credit Override: ${creditOverrideReason.trim()}]`]
              .filter(Boolean)
              .join(' | ')
          : notes;

      const savedPartyLabel = getPartyDisplayName(selectedParty);
      const savedItemCount = cleanLineItems.length;

      await onSubmitOrder({
        party: selectedParty,
        poRef,
        orderDate,
        dueDate,
        priority,
        status: role === 'client' ? 'Draft' : requestedStatus,
        transport,
        transportMode,
        bookingStation: bookingStation.trim(),
        paymentTerms,
        baleCount: resolvedBaleCount,
        discountType,
        discountValue: totals.discountValue,
        transportCharges: totals.transportCharges,
        roundOff: totals.roundOff,
        notes: finalNotes,
        lineItems: cleanLineItems,
        onHoldOverrideNote:
          overrideParts.length > 0 ? overrideParts.join(' · ') : undefined,
      });

      if (keepOpenForNext) {
        setPoRef('');
        setPriority('Normal');
        setBaleCountInput('');
        setDiscountType('percent');
        setDiscountInput('');
        setTransportChargesInput('');
        setRoundOffInput('');
        setNotes('');
        setCreditOverrideReason('');
        setOnHoldAcknowledged(false);
        setLineItems([
          {
            itemId: '',
            sku: '',
            itemName: '',
            subQuality: DEFAULT_SUB_QUALITY,
            shade: '',
            unit: 'Mtr',
            orderedQty: 0,
            dispatchedQty: 0,
            rate: 0,
            amount: 0,
          },
        ]);
        setSavedAndNewBanner(
          `Saved ${savedItemCount} ${savedItemCount === 1 ? 'item' : 'items'} for ${savedPartyLabel}. Ready for next order.`
        );
        requestAnimationFrame(() => {
          if (!isPartyLocked && partyTriggerBtnRef.current) {
            partyTriggerBtnRef.current.focus();
          } else {
            setItemAutoFocus({ rowIdx: 0, nonce: Date.now() });
          }
        });
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create sales order.');
    } finally {
      setSubmitting(false);
    }
  }

  const shortcutActionsRef = useRef({
    submit: () => void handleSubmit('Open'),
    addRow: () => appendBlankRowAndFocus(),
    canSubmit: false,
  });
  shortcutActionsRef.current = {
    submit: () => void handleSubmit('Open'),
    addRow: () => appendBlankRowAndFocus(),
    canSubmit: !submitting && !isOrderBookingBlocked,
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (!shortcutActionsRef.current.canSubmit) return;
        e.preventDefault();
        shortcutActionsRef.current.submit();
      } else if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        shortcutActionsRef.current.addRow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const previewGlobal =
    role === 'client'
      ? isAgentPortal
        ? 'IND (Pending Approval)'
        : 'DRAFT (Auto on approval)'
      : formatGlobalOrderNumber(counter.nextGlobalSeq, counter.prefix);
  const previewParty = selectedParty
    ? role === 'client'
      ? `${selectedParty.code}-${isAgentPortal ? 'IND' : 'REQ'}`
      : formatPartyOrderNumber(selectedParty.code, selectedParty.nextOrderSeq || 1)
    : '—';

  const linkedPartyAgent = selectedParty?.agentId
    ? agents.find((a) => a.id === selectedParty.agentId) || null
    : null;
  const previewAgentSerial = isAgentPortal
    ? formatAgentOrderNumber(agentCode || 'AGT', agentNextOrderSeq || 1)
    : linkedPartyAgent
    ? formatAgentOrderNumber(
        linkedPartyAgent.code || 'AGT',
        linkedPartyAgent.nextOrderSeq || 1
      )
    : '';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-motion-managed="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-5xl bg-white h-full border-l border-[#D8E0EE] shadow-2xl flex flex-col"
          >
        {/* Compact Sticky Header with Live Serials */}
        <div className="px-4 sm:px-6 py-3 border-b border-[#D8E0EE] bg-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 className="text-base font-semibold text-[#14204A] tracking-tight whitespace-nowrap">
              {isAgentPortal
                ? 'Place Sales Order / Indent'
                : role === 'client'
                ? 'Request New Draft Order'
                : 'New Sales Order'}
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-[#5C6B8A]">
              <span>
                Global <strong className="text-[#14204A]">{previewGlobal}</strong>
              </span>
              <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
              <span>
                Party <strong className="text-[#1B2A5E]">{previewParty}</strong>
              </span>
              {previewAgentSerial && (
                <>
                  <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                  <span>
                    Agent <strong className="text-[#C8102E]">{previewAgentSerial}</strong>
                  </span>
                </>
              )}
              {isAgentPortal && agentName && (
                <>
                  <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
                  <span className="font-sans text-[#44537A]">{agentName}</span>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden lg:inline-flex items-center gap-1.5 text-[10px] font-mono text-[#6B7A99] whitespace-nowrap">
              <kbd className="px-1.5 py-0.5 bg-[#F4F6FA] border border-[#D8E0EE] rounded text-[#14204A]">
                Ctrl+Enter
              </kbd>
              <span>Save</span>
              <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
              <kbd className="px-1.5 py-0.5 bg-[#F4F6FA] border border-[#D8E0EE] rounded text-[#14204A]">
                Alt+A
              </kbd>
              <span>Add Row</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close new order drawer"
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 -mr-1.5 sm:mr-0 inline-flex items-center justify-center p-1.5 text-slate-400 hover:text-[#14204A] hover:bg-[#F4F6FA] rounded-md shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:px-6 sm:py-4 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-rose-500 hover:text-rose-800 shrink-0 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {savedAndNewBanner && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-medium truncate">{savedAndNewBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setSavedAndNewBanner(null)}
                className="text-emerald-600 hover:text-emerald-900 shrink-0 cursor-pointer"
                aria-label="Dismiss saved banner"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Express Buyer Party & Order Schedule Card */}
          <div className="p-3.5 sm:p-4 bg-[#F8FAFD] border border-[#D8E0EE] rounded-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#14204A]">
                Buyer Party
              </label>
              <div className="flex items-center gap-3">
                {lastOrderForParty && (
                  <button
                    type="button"
                    onClick={handleRepeatLastOrder}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#14204A] bg-white hover:bg-[#EDF1F8] border border-[#C6D2E6] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title={`Load items, transport & terms from ${lastOrderForParty.globalOrderNumber}`}
                  >
                    <RotateCcw className="w-3 h-3 text-[#C8102E]" />
                    <span>
                      Repeat Last Order ({lastOrderForParty.lineItems.length}{' '}
                      {lastOrderForParty.lineItems.length === 1 ? 'item' : 'items'})
                    </span>
                  </button>
                )}
                {perms.canManageParties && (
                  <button
                    type="button"
                    onClick={() => setShowInlineParty((v) => !v)}
                    className="text-xs font-medium text-[#1B2A5E] hover:text-[#C8102E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {showInlineParty ? 'Cancel new party' : '+ Quick add party'}
                  </button>
                )}
              </div>
            </div>

            {showInlineParty && perms.canManageParties && (
              <div className="p-4 bg-[#F4F6FA] border border-slate-200 rounded-md space-y-3">
                <div className="text-xs font-medium text-slate-800">
                  Register Buyer Party
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={inlineName}
                    onChange={(e) => {
                      setInlineName(e.target.value);
                      if (!inlineCode) {
                        setInlineCode(
                          e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4)
                        );
                      }
                    }}
                    placeholder="Party Name *"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    value={inlineCode}
                    onChange={(e) => setInlineCode(e.target.value.toUpperCase())}
                    maxLength={10}
                    placeholder="Unique Prefix Code (e.g. RYMD) *"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono uppercase"
                  />
                  <input
                    type="text"
                    value={inlineCity}
                    onChange={(e) => {
                      const nextCity = e.target.value;
                      setInlineCity(nextCity);
                      if (inlineBookingSameAsCity) {
                        setInlineBookingStation(nextCity);
                      }
                    }}
                    placeholder="City / Hub"
                    aria-label="City or Hub"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#C8102E]"
                  />
                  <select
                    required
                    value={inlineState}
                    onChange={(e) => {
                      setInlineState(e.target.value);
                      setError(null);
                    }}
                    aria-label="Indian State or Union Territory"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#C8102E]"
                  >
                    <option value="">State (Indian State / UT) *</option>
                    {INDIAN_STATES_AND_UTS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <PartyGroupFields
                    compact
                    groupValue={inlinePartyGroup}
                    subGroupValue={inlinePartySubGroup}
                    onChangeGroup={(next) => {
                      setInlinePartyGroup(next);
                      setError(null);
                    }}
                    onChangeSubGroup={(next) => {
                      setInlinePartySubGroup(next);
                      setError(null);
                    }}
                    parties={parties}
                    idPrefix="inline-party"
                  />
                  <input
                    type="email"
                    value={inlineGmail}
                    onChange={(e) => setInlineGmail(e.target.value)}
                    placeholder="Client Portal Gmail (optional @gmail.com)"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  <select
                    value={inlineAccountStatus}
                    onChange={(e) =>
                      setInlineAccountStatus(e.target.value as PartyAccountStatus)
                    }
                    aria-label="Party Account Status"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                  >
                    {PARTY_ACCOUNT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        Status: {st}
                      </option>
                    ))}
                  </select>
                  <select
                    value={inlinePreferredTransport}
                    onChange={(e) => setInlinePreferredTransport(e.target.value)}
                    aria-label="Preferred Transport"
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                  >
                    <option value="">Preferred Transport (optional)</option>
                    {transportOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <div className="space-y-1.5">
                    <input
                      ref={inlineBookingInputRef}
                      type="text"
                      maxLength={100}
                      value={inlineBookingSameAsCity ? inlineCity : inlineBookingStation}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setInlineBookingStation(nextVal);
                        const matchesCity =
                          inlineCity.trim() !== '' &&
                          nextVal.trim().toLowerCase() === inlineCity.trim().toLowerCase();
                        setInlineBookingSameAsCity(matchesCity);
                      }}
                      placeholder={
                        inlineBookingSameAsCity
                          ? 'Booking Station (same as City / Hub — type if different)'
                          : 'Booking Station (different from City / Hub)'
                      }
                      aria-label="Booking Station"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#C8102E]"
                    />
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 text-[#44537A] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={inlineBookingSameAsCity}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setInlineBookingSameAsCity(checked);
                            if (checked) {
                              setInlineBookingStation(inlineCity);
                            } else {
                              requestAnimationFrame(() => {
                                inlineBookingInputRef.current?.focus();
                                inlineBookingInputRef.current?.select();
                              });
                            }
                          }}
                          className="rounded border-slate-300 text-[#1B2A5E] focus:ring-[#1B2A5E]"
                        />
                        <span>Same as City / Hub</span>
                      </label>
                      {!inlineBookingSameAsCity &&
                        inlineBookingStation.trim() !== '' &&
                        inlineCity.trim() !== '' &&
                        inlineBookingStation.trim().toLowerCase() !==
                          inlineCity.trim().toLowerCase() && (
                          <span className="text-[10px] font-medium text-[#C8102E] truncate">
                            Separate station
                          </span>
                        )}
                    </div>
                  </div>
                  <div className="flex justify-end items-start">
                    <button
                      type="button"
                      onClick={handleSaveInlineParty}
                      className="btn-primary px-3.5 py-1.5 text-xs"
                    >
                      Save &amp; Select
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Prominent Buyer Party Picker + Recent Parties Strip */}
            <div className="space-y-2">
              <div ref={partyLookupRef} className="relative w-full">
                <button
                  ref={partyTriggerBtnRef}
                  type="button"
                  disabled={isPartyLocked}
                  aria-haspopup="listbox"
                  aria-expanded={partyLookupOpen}
                  aria-label="Search and select Buyer Party"
                  onClick={() => {
                    if (isPartyLocked) return;
                    setPartyLookupOpen((prev) => !prev);
                  }}
                  onKeyDown={(e) => {
                    if (isPartyLocked) return;
                    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPartyLookupOpen(true);
                    }
                  }}
                  className={`w-full h-9 px-3 py-1.5 text-xs border rounded-md bg-white text-[#14204A] flex items-center justify-between gap-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B2A5E]/25 ${
                    partyLookupOpen
                      ? 'border-[#C8102E] ring-2 ring-[#C8102E]/15'
                      : 'border-[#C6D2E6] hover:border-[#8FA1C2]'
                  } ${isPartyLocked ? 'opacity-65 cursor-not-allowed bg-slate-50' : 'cursor-pointer'}`}
                >
                  <span className="truncate flex items-center gap-1.5 min-w-0">
                    <Search className="w-3.5 h-3.5 text-[#6B7A99] shrink-0" />
                    {selectedParty ? (
                      <span className="truncate">
                        <strong className="font-semibold text-[#14204A]">
                          {getPartyDisplayName(selectedParty)}
                        </strong>{' '}
                        <span className="font-mono text-[11px] text-[#5C6B8A]">
                          ({selectedParty.code})
                        </span>
                        {selectedParty.city ? ` · ${selectedParty.city}` : ''}
                        {selectedParty.accountStatus && selectedParty.accountStatus !== 'Active'
                          ? ` [${selectedParty.accountStatus}]`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        {parties.length === 0 ? 'No parties available' : 'Search & select buyer party by name, code, city…'}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      partyLookupOpen ? 'rotate-180 text-[#C8102E]' : ''
                    }`}
                  />
                </button>

                {partyLookupOpen && !isPartyLocked && (
                  <div
                    role="listbox"
                    aria-label="Buyer party lookup options"
                    className="absolute left-0 top-full mt-1 z-40 w-full bg-white border border-[#C6D2E6] rounded-md shadow-xl overflow-hidden"
                  >
                    <div className="p-2 border-b border-slate-200 bg-[#F8FAFD]">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          ref={partySearchInputRef}
                          type="text"
                          value={partySearch}
                          onChange={(e) => setPartySearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              setPartyLookupOpen(false);
                            } else if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setPartyHighlightIdx((idx) =>
                                filteredLookupParties.length > 0
                                  ? (idx + 1) % filteredLookupParties.length
                                  : 0
                              );
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setPartyHighlightIdx((idx) =>
                                filteredLookupParties.length > 0
                                  ? (idx - 1 + filteredLookupParties.length) %
                                    filteredLookupParties.length
                                  : 0
                              );
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              const target = filteredLookupParties[partyHighlightIdx];
                              if (target) {
                                setPartyId(target.id);
                                setPartySearch('');
                                setPartyLookupOpen(false);
                              }
                            }
                          }}
                          placeholder="Type party name, code, city, GST…"
                          aria-label="Search buyer party"
                          className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-slate-300 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C8102E]"
                        />
                        {partySearch && (
                          <button
                            type="button"
                            onClick={() => {
                              setPartySearch('');
                              partySearchInputRef.current?.focus();
                            }}
                            aria-label="Clear party search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                        <span>
                          {filteredLookupParties.length} of {parties.length}{' '}
                          {parties.length === 1 ? 'party' : 'parties'}
                        </span>
                        <span className="font-mono">↑↓ navigate · Enter select</span>
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {filteredLookupParties.length === 0 ? (
                        <div className="p-3 text-center space-y-2">
                          <div className="text-xs text-slate-500">
                            No matching parties for &ldquo;{partySearch.trim()}&rdquo;
                          </div>
                          {perms.canManageParties && partySearch.trim() && (
                            <button
                              type="button"
                              onClick={() => {
                                const q = partySearch.trim();
                                setInlineName(q);
                                setInlineCode(
                                  q.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4)
                                );
                                setShowInlineParty(true);
                                setPartyLookupOpen(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              Quick add &ldquo;{partySearch.trim()}&rdquo;
                            </button>
                          )}
                        </div>
                      ) : (
                        filteredLookupParties.map((p, idx) => {
                          const isSelected = selectedParty?.id === p.id;
                          const isHighlighted = idx === partyHighlightIdx;
                          const nonActiveStatus =
                            p.accountStatus && p.accountStatus !== 'Active'
                              ? p.accountStatus
                              : '';
                          return (
                            <button
                              key={p.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onMouseEnter={() => setPartyHighlightIdx(idx)}
                              onClick={() => {
                                setPartyId(p.id);
                                setPartySearch('');
                                setPartyLookupOpen(false);
                              }}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isHighlighted
                                  ? 'bg-[#F0F4FB] text-[#14204A]'
                                  : isSelected
                                  ? 'bg-[#F8FAFD] text-[#14204A]'
                                  : 'bg-white text-slate-800 hover:bg-[#F8FAFD]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className={`truncate ${
                                      isSelected ? 'font-semibold text-[#14204A]' : 'font-medium'
                                    }`}
                                  >
                                    {getPartyDisplayName(p)}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                    ({p.code})
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 flex items-center gap-1.5 truncate mt-0.5">
                                  {p.city && <span>{p.city}</span>}
                                  {p.city && nonActiveStatus && <span aria-hidden="true">·</span>}
                                  {nonActiveStatus && (
                                    <span
                                      className={`font-semibold ${getPartyStatusTextClass(
                                        nonActiveStatus
                                      )}`}
                                    >
                                      {nonActiveStatus}
                                    </span>
                                  )}
                                  {!p.city && !nonActiveStatus && p.gstin && (
                                    <span className="font-mono">GST: {p.gstin}</span>
                                  )}
                                </div>
                              </div>
                              {isSelected && (
                                <Check className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 1-Click Recent Parties Bar */}
              {!isPartyLocked && recentParties.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-[#6B7A99] whitespace-nowrap shrink-0 mr-0.5">
                    <History className="w-3 h-3" />
                    Recent:
                  </span>
                  {recentParties.map((rp) => {
                    const active = selectedParty?.id === rp.id;
                    return (
                      <button
                        key={rp.id}
                        type="button"
                        onClick={() => {
                          setPartyId(rp.id);
                          setPartyLookupOpen(false);
                        }}
                        className={`px-2 py-1 text-[11px] rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#14204A] border-[#14204A] text-white font-semibold'
                            : 'bg-white border-[#D8E0EE] text-[#2D3B63] hover:border-[#14204A] hover:text-[#14204A]'
                        }`}
                      >
                        {getPartyDisplayName(rp)}{' '}
                        <span
                          className={`font-mono text-[10px] ${
                            active ? 'text-white/75' : 'text-[#6B7A99]'
                          }`}
                        >
                          {rp.code}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inline Order Schedule, PO Ref & 1-Click Priority Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2.5 border-t border-[#E4EAF4] items-end">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Order Date
                </label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="w-full h-8 px-2 text-xs bg-white border border-[#C6D2E6] rounded text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>
              <div className="lg:col-span-4">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-[11px] font-medium text-[#44537A] flex items-center gap-1 whitespace-nowrap">
                    <Clock className="w-3 h-3 text-[#C8102E]" />
                    Deadline
                  </label>
                  <div className="flex items-center gap-1">
                    {[7, 15, 30].map((days) => {
                      const baseDate = orderDate || getLocalIsoDate();
                      const targetDate = addDaysIso(baseDate, days);
                      const isActive = dueDate === targetDate;
                      return (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setDueDate(targetDate)}
                          className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#14204A] border-[#14204A] text-white font-semibold'
                              : 'bg-white border-[#D8E0EE] text-[#44537A] hover:border-[#14204A]'
                          }`}
                        >
                          +{days}d
                        </button>
                      );
                    })}
                    {dueDate && (
                      <button
                        type="button"
                        onClick={() => setDueDate('')}
                        className="text-[10px] text-slate-400 hover:text-[#C8102E] ml-0.5 cursor-pointer"
                        title="Clear deadline"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-[#C6D2E6] rounded text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  />
                  {dueDate && (() => {
                    const span = diffCalendarDaysIso(dueDate, orderDate || getLocalIsoDate());
                    if (span === null) return null;
                    return (
                      <span className="text-[10px] font-mono tabular-nums text-[#5C6B8A] whitespace-nowrap shrink-0">
                        {span >= 0 ? `${span}d` : `-${Math.abs(span)}d`}
                      </span>
                    );
                  })()}
                </div>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Buyer PO / Ref #
                </label>
                <input
                  type="text"
                  value={poRef}
                  onChange={(e) => setPoRef(e.target.value)}
                  placeholder="Optional PO #"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-[#C6D2E6] rounded font-mono text-[#14204A] placeholder:text-slate-400 focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>
              <div className="col-span-2 lg:col-span-4">
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Dispatch Priority
                </label>
                <div className="grid grid-cols-3 h-8 rounded border border-[#C6D2E6] overflow-hidden bg-white">
                  {(['Normal', 'Urgent', 'VIP Dispatch'] as OrderPriority[]).map((p) => {
                    const active = priority === p;
                    const activeCls =
                      p === 'VIP Dispatch'
                        ? 'bg-[#C8102E] text-white font-semibold'
                        : p === 'Urgent'
                        ? 'bg-amber-600 text-white font-semibold'
                        : 'bg-[#14204A] text-white font-semibold';
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`px-2 text-[11px] transition-colors whitespace-nowrap cursor-pointer border-r last:border-r-0 border-[#D8E0EE] ${
                          active
                            ? activeCls
                            : 'text-[#44537A] hover:bg-[#F4F6FA] hover:text-[#14204A]'
                        }`}
                      >
                        {p === 'VIP Dispatch' ? 'VIP' : p}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {selectedParty && isSuspendedParty && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-rose-800">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-rose-900">
                        Account Suspended — New Orders Blocked
                      </div>
                      <p className="text-rose-700 mt-0.5 leading-relaxed">
                        {getPartyDisplayName(selectedParty)} is currently marked{' '}
                        <span className="font-semibold">Suspended</span>. New sales orders cannot be created until an Admin reactivates this party account.
                      </p>
                    </div>
                  </div>
                  {perms.canManageParties && onManagePartyStatus && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onManagePartyStatus();
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs shrink-0"
                    >
                      Manage Status
                    </button>
                  )}
                </div>
              </div>
            )}

            {selectedParty && isOnHoldParty && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-amber-950">
                        Account On Hold — Authorization Required
                      </div>
                      <p className="text-amber-800 mt-0.5 leading-relaxed">
                        {getPartyDisplayName(selectedParty)} is marked{' '}
                        <span className="font-semibold">On Hold</span>. Confirm below to proceed; this override will be logged in the order timeline.
                      </p>
                    </div>
                  </div>
                  {perms.canManageParties && onManagePartyStatus && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onManagePartyStatus();
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs shrink-0"
                    >
                      Manage Status
                    </button>
                  )}
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-amber-950 cursor-pointer select-none pt-1 border-t border-amber-200/80">
                  <input
                    type="checkbox"
                    checked={onHoldAcknowledged}
                    onChange={(e) => setOnHoldAcknowledged(e.target.checked)}
                    className="rounded border-amber-400 text-amber-700 focus:ring-amber-600"
                  />
                  <span>
                    I acknowledge this party is On Hold and authorize booking this order
                  </span>
                </label>
              </div>
            )}

            {selectedParty && isInactiveParty && (
              <div
                className={`p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs ${getPartyStatusTextClass(
                  selectedParty.accountStatus
                )}`}
              >
                <span className="font-semibold text-slate-800">
                  Inactive Account Notice:
                </span>{' '}
                {getPartyDisplayName(selectedParty)} is currently marked{' '}
                <span className="font-medium underline">Inactive</span>. Confirm whether this buyer should be reactivated in Parties.
              </div>
            )}

            {/* Tally Credit Limit & Overdue Days Control Strip */}
            {selectedParty && (creditSnap.creditLimit > 0 || creditSnap.creditDays > 0) && (
              <div
                className={`p-3.5 rounded-lg border space-y-2.5 text-xs ${
                  creditSnap.requiresOverride
                    ? 'bg-[#FDF2F4] border-[#F4C2CA]'
                    : 'bg-[#F8FAFD] border-[#D8E0EE]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[#14204A]">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        creditSnap.requiresOverride ? 'text-[#C8102E]' : 'text-[#5C6B8A]'
                      }`}
                    />
                    <span>
                      {creditSnap.requiresOverride
                        ? 'Tally Credit Control Warning — Override Required'
                        : 'Party Credit Control Summary'}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-[#44537A]">
                    {creditSnap.creditLimit > 0 && (
                      <span>
                        Limit: <strong className="text-[#14204A]">{formatMoney(creditSnap.creditLimit, currency)}</strong>
                      </span>
                    )}
                    {creditSnap.creditLimit > 0 && creditSnap.creditDays > 0 && ' · '}
                    {creditSnap.creditDays > 0 && (
                      <span>
                        Period: <strong className="text-[#14204A]">{creditSnap.creditDays}d</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono tabular-nums text-[11px]">
                  <div>
                    <div className="font-sans text-[#5C6B8A]">Current Exposure</div>
                    <div className="font-semibold text-[#14204A]">
                      {formatMoney(creditSnap.currentExposure, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[#5C6B8A]">With This Order</div>
                    <div
                      className={`font-semibold ${
                        creditSnap.exceedsLimit ? 'text-[#C8102E]' : 'text-[#14204A]'
                      }`}
                    >
                      {formatMoney(creditSnap.projectedExposure, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[#5C6B8A]">
                      {creditSnap.exceedsLimit ? 'Limit Excess' : 'Available Limit'}
                    </div>
                    <div
                      className={`font-semibold ${
                        creditSnap.exceedsLimit ? 'text-[#C8102E]' : 'text-emerald-700'
                      }`}
                    >
                      {creditSnap.creditLimit > 0
                        ? formatMoney(
                            creditSnap.exceedsLimit
                              ? creditSnap.excessAmount
                              : Math.max(0, creditSnap.creditLimit - creditSnap.projectedExposure),
                            currency
                          )
                        : 'Unlimited'}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[#5C6B8A]">Overdue Bills</div>
                    <div
                      className={`font-semibold ${
                        creditSnap.hasOverdueBreach ? 'text-[#C8102E]' : 'text-[#14204A]'
                      }`}
                    >
                      {creditSnap.overdueOrders.length > 0
                        ? `${creditSnap.overdueOrders.length} (${creditSnap.overdueOrders[0].ageDays}d max)`
                        : 'None'}
                    </div>
                  </div>
                </div>

                {perms.isStaff && creditSnap.requiresOverride && (
                  <div className="pt-2 border-t border-[#F4C2CA] space-y-1.5">
                    <label className="block text-[11px] font-semibold text-[#A51931]">
                      Credit Override Reason ({perms.isAdminOrAbove ? 'Admin Authorization' : 'Operator Escalation Note'}) *
                    </label>
                    <input
                      type="text"
                      value={creditOverrideReason}
                      onChange={(e) => setCreditOverrideReason(e.target.value)}
                      placeholder="e.g. Admin verbal approval / RTGS payment received today"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#E5A3AF] rounded-md text-[#14204A] placeholder:text-[#8A96B3]"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Tagged Party Active Pricelist Strip */}
            {activePricelist && (
              <div className="p-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 text-xs text-[#14204A]">
                    <span className="font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#C8102E] mr-2">
                      {selectedParty?.defaultPricelistId &&
                      activePricelist.id === selectedParty.defaultPricelistId
                        ? 'Primary Pricelist'
                        : 'Tagged Pricelist'}
                    </span>
                    {activePartyPricelists.length > 1 ? (
                      <select
                        value={activePricelist.id}
                        onChange={(e) => setSelectedPricelistId(e.target.value)}
                        className="px-2 py-1 text-xs bg-white border border-[#C6D2E6] rounded-[2px] text-[#14204A] font-medium"
                      >
                        {activePartyPricelists.map((pl) => (
                          <option key={pl.id} value={pl.id}>
                            {pl.pricelistNumber} · {pl.name}
                            {selectedParty?.defaultPricelistId === pl.id
                              ? ' (Primary)'
                              : ''}{' '}
                            — Valid till {pl.validUntil}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-medium">
                        {activePricelist.pricelistNumber} · {activePricelist.name}
                      </span>
                    )}
                    <span className="text-[#5C6B8A] font-mono text-[11px] ml-2">
                      Valid till {activePricelist.validUntil} · {activePricelist.paymentTerms}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyActivePricelist}
                    className="btn-secondary px-2.5 py-1 text-[11px] shrink-0"
                  >
                    Apply Rates &amp; Terms
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activePricelist.items
                    .filter((plItem) => {
                      const matchedCat = items.find(
                        (it) =>
                          (plItem.itemId && it.id === plItem.itemId) ||
                          (it.displayName || it.name).toLowerCase() ===
                            plItem.quality.toLowerCase()
                      );
                      return !(matchedCat && isItemDeactivated(matchedCat));
                    })
                    .slice(0, 6)
                    .map((plItem, idx) => {
                      const matchedCat = items.find(
                        (it) =>
                          (plItem.itemId && it.id === plItem.itemId) ||
                          (it.displayName || it.name).toLowerCase() ===
                            plItem.quality.toLowerCase()
                      );
                      const isHold = matchedCat ? isItemBookingOnHold(matchedCat) : false;
                      return (
                        <button
                          key={`${plItem.quality}-${idx}`}
                          type="button"
                          onClick={() => {
                            const baleSize = getItemBaleSizeForMode(matchedCat, transportMode);
                            const nextRow = {
                              itemId: matchedCat?.id || plItem.itemId || `pl-item-${idx}`,
                              sku: matchedCat?.itemCode || matchedCat?.sku || `PL-${idx + 1}`,
                              itemName: plItem.quality,
                              subQuality: DEFAULT_SUB_QUALITY,
                              shade: '',
                              unit: plItem.unit || 'Mtr',
                              baleSize: baleSize > 0 ? baleSize : undefined,
                              _baleOverridden: false,
                              _qtyDriver: 'qty' as const,
                              orderedQty: 0,
                              dispatchedQty: 0,
                              rate: plItem.rate,
                              amount: 0,
                            };
                            let targetIdx = lineItems.length;
                            setLineItems((prev) => {
                              const replaceFirst =
                                prev.length === 1 &&
                                !prev[0].itemName.trim() &&
                                prev[0].orderedQty === 0;
                              targetIdx = replaceFirst ? 0 : prev.length;
                              return replaceFirst ? [nextRow] : [...prev, nextRow];
                            });
                            if (activePricelist.paymentTerms) {
                              setPaymentTerms(activePricelist.paymentTerms);
                            }
                            focusLineQtyOrBales(targetIdx, baleSize > 0);
                          }}
                          className={`px-2 py-1 text-[11px] bg-white border rounded-[2px] transition-colors font-mono tabular-nums cursor-pointer inline-flex items-center gap-1.5 ${
                            isHold
                              ? 'text-amber-800 border-amber-300 hover:bg-amber-50'
                              : 'text-[#2D3B63] border-[#D8E0EE] hover:bg-[#FDF2F4] hover:text-[#14204A]'
                          }`}
                        >
                          <span>
                            + {plItem.quality} ({formatMoney(plItem.rate, currency)}/{plItem.unit})
                            {isHold ? ' · Hold' : ''}
                          </span>
                          <ItemBadge badge={matchedCat?.itemBadge} />
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Regular Item Suggestions */}
            {suggestedItems.length > 0 && (
              <div className="pt-1 space-y-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C6B8A]">
                  <Zap className="w-3 h-3 text-[#C8102E]" />
                  Quick-add frequent items for {getPartyDisplayName(selectedParty)}:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedItems.map((s) => (
                    <button
                      key={`${s.itemName}-${s.subQuality}`}
                      type="button"
                      onClick={() => {
                        const matchedCat = findCatalogItemForLine({
                          itemId: s.itemId,
                          sku: s.sku,
                          itemName: s.itemName,
                        });
                        const baleSize = getItemBaleSizeForMode(matchedCat, transportMode);
                        const autoBales = calcWholeBalesFromQty(s.avgQty, baleSize);
                        const nextRow = {
                          itemId: s.itemId,
                          sku: s.sku,
                          itemName: s.itemName,
                          subQuality: s.subQuality || DEFAULT_SUB_QUALITY,
                          shade: s.shade,
                          unit: s.unit,
                          baleSize: baleSize > 0 ? baleSize : undefined,
                          _baleOverridden: false,
                          _qtyDriver: 'qty' as const,
                          orderedQty: s.avgQty,
                          dispatchedQty: 0,
                          altQty: autoBales,
                          altUnit: autoBales ? 'Bales' : undefined,
                          rate: s.rate,
                          amount: s.avgQty * s.rate,
                        };
                        let targetIdx = lineItems.length;
                        setLineItems((prev) => {
                          const replaceFirst =
                            prev.length === 1 &&
                            !prev[0].itemName.trim() &&
                            prev[0].orderedQty === 0;
                          targetIdx = replaceFirst ? 0 : prev.length;
                          return replaceFirst ? [nextRow] : [...prev, nextRow];
                        });
                        focusLineQtyOrBales(targetIdx, baleSize > 0);
                      }}
                      className="px-2.5 py-1 text-[11px] text-[#14204A] bg-white hover:bg-[#EDF1F8] hover:border-[#1B2A5E] border border-[#D8E0EE] rounded transition-colors cursor-pointer"
                    >
                      + {s.itemName}
                      {s.subQuality ? ` · ${s.subQuality}` : ''}{' '}
                      <span className="font-mono text-[#5C6B8A]">
                        ({s.avgQty} {s.unit})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Line Items Grid + Inline 1-Click Transport Mode Bar */}
          <div className="space-y-2.5">
            <datalist id="new-order-shade-suggestions">
              {shadeSuggestions.map((sh) => (
                <option key={sh} value={sh} />
              ))}
            </datalist>

            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-[#14204A] whitespace-nowrap">
                  Line Items ({lineItems.length})
                </span>
                <div
                  role="group"
                  aria-label="Mode of Transport (drives bale size)"
                  className="inline-flex rounded border border-[#C6D2E6] overflow-hidden bg-white"
                >
                  {TRANSPORT_MODES.map((m) => {
                    const active = transportMode === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => handleTransportModeChange(m.value)}
                        className={`px-2 py-1 text-[11px] transition-colors whitespace-nowrap cursor-pointer border-r last:border-r-0 border-[#D8E0EE] ${
                          active
                            ? 'bg-[#14204A] text-white font-semibold'
                            : 'text-[#44537A] hover:bg-[#F4F6FA] hover:text-[#14204A]'
                        }`}
                        title={`${m.label} — ${m.sizeLabel} Bale (${m.weightLimitKg} kg)`}
                      >
                        {m.shortLabel}{' '}
                        <span
                          className={`font-mono text-[10px] ${
                            active ? 'text-white/80' : 'text-[#6B7A99]'
                          }`}
                        >
                          {m.weightLimitKg}kg
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                {perms.canManageItems && onCreateItemInline && (
                  <button
                    type="button"
                    onClick={() => setShowInlineItem((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#C8102E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    {showInlineItem ? 'Cancel new item' : '+ Quick add new item'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={appendBlankRowAndFocus}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#14204A] bg-[#EDF1F8] hover:bg-[#DCE4F2] border border-[#C6D2E6] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
              </div>
            </div>

            {showInlineItem && perms.canManageItems && onCreateItemInline && (
              <div className="p-4 bg-[#F4F6FA] border border-slate-200 rounded-md space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-medium text-slate-800">
                    Create New Item &amp; Add to Order
                  </div>
                  <span className="text-[11px] font-mono text-[#C8102E]">
                    Auto ID: {inlineItemCode.trim() || previewAutoItemCode}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={inlineItemName}
                      onChange={(e) => setInlineItemName(e.target.value)}
                      placeholder="1. Quality Name *"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <input
                      type="text"
                      value={inlineItemCode}
                      maxLength={3}
                      onChange={(e) =>
                        setInlineItemCode(
                          e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
                        )
                      }
                      placeholder={`1b. ID (${previewAutoItemCode})`}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono uppercase"
                    />
                  </div>

                  <div>
                    <select
                      value={inlineItemUnit}
                      onChange={(e) => setInlineItemUnit(e.target.value)}
                      aria-label="New Item Unit"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          2. Unit: {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <input
                      type="text"
                      list="inline-item-group-list"
                      value={inlineItemGroup}
                      onChange={(e) => setInlineItemGroup(e.target.value)}
                      placeholder="3. Group (e.g. Cotton) *"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                    <datalist id="inline-item-group-list">
                      {existingGroups.map((g) => (
                        <option key={g} value={g} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={inlineItemFabrics}
                      onChange={(e) => setInlineItemFabrics(e.target.value)}
                      placeholder="4. Fabrics (optional)"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={inlineItemDisplayName}
                      onChange={(e) => setInlineItemDisplayName(e.target.value)}
                      placeholder="5. Display Name (defaults to Quality Name)"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <input
                      type="text"
                      value={inlineItemSubQualities}
                      onChange={(e) => setInlineItemSubQualities(e.target.value)}
                      placeholder="Sub-Qualities (e.g. A1, A2)"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className="sm:col-span-3 pt-1.5 border-t border-[#D8E0EE]">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[11px] font-medium text-[#2D3B63]">
                        6. Bale Packing Size ({inlineItemUnit || 'PAIRS'} per bale)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setInlineItemBaleSmall('70');
                          setInlineItemBaleMedium('80');
                          setInlineItemBaleLarge('100');
                        }}
                        className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                      >
                        Use 70 / 80 / 100
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-[#5C6B8A] mb-0.5">
                          Railways · Small (90 kg)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={inlineItemBaleSmall}
                          onChange={(e) => setInlineItemBaleSmall(e.target.value)}
                          placeholder={`e.g. 70 ${inlineItemUnit || 'PAIRS'}`}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#5C6B8A] mb-0.5">
                          Transport/Bus · Medium (110 kg)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={inlineItemBaleMedium}
                          onChange={(e) => setInlineItemBaleMedium(e.target.value)}
                          placeholder={`e.g. 80 ${inlineItemUnit || 'PAIRS'}`}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#5C6B8A] mb-0.5">
                          Truck · Large (120 kg)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={inlineItemBaleLarge}
                          onChange={(e) => setInlineItemBaleLarge(e.target.value)}
                          placeholder={`e.g. 100 ${inlineItemUnit || 'PAIRS'}`}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <input
                      type="number"
                      min={0}
                      value={inlineItemRate}
                      onChange={(e) => setInlineItemRate(e.target.value)}
                      placeholder="Rate per unit"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <input
                      type="number"
                      min={1}
                      value={inlineItemQty}
                      onChange={(e) => setInlineItemQty(e.target.value)}
                      placeholder="Order Qty"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono"
                    />
                  </div>
                  <div className="flex justify-end items-center">
                    <button
                      type="button"
                      disabled={savingInlineItem}
                      onClick={handleSaveInlineItem}
                      className="btn-primary px-3.5 py-1.5 text-xs w-full justify-center"
                    >
                      {savingInlineItem ? 'Saving...' : 'Save & Add to Order'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Mobile Stacked Line Item Cards */}
            <div className="sm:hidden space-y-2.5">
              {lineItems.map((line, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-[#F8FAFD] border border-slate-200 rounded-md space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-500">
                      Item #{idx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(line.orderedQty * line.rate, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDuplicateLineRow(idx)}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-[#14204A] rounded cursor-pointer"
                        aria-label="Duplicate line"
                        title="Duplicate line"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLineItems((prev) =>
                            prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                          )
                        }
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                        aria-label="Remove line"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      Item / Quality
                    </label>
                    {selectableItems.length > 0 ? (
                      <ItemVlookupCombobox
                        value={line.itemId}
                        items={selectableItems}
                        onChange={(selectedId) => handleLineItemSelect(idx, selectedId)}
                        currency={currency}
                        transportMode={transportMode}
                        resolvePricelistRate={findPricelistRateForItem}
                        autoFocusNonce={
                          itemAutoFocus.rowIdx === idx ? itemAutoFocus.nonce : 0
                        }
                        fallbackLabel={
                          line.itemName
                            ? `${line.itemName}${line.sku ? ` (${line.sku})` : ''}`
                            : undefined
                        }
                        ariaLabel={`Search item or quality for row ${idx + 1}`}
                        mobile
                      />
                    ) : (
                      <input
                        type="text"
                        value={line.itemName}
                        placeholder="Enter item / quality..."
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx] = { ...next[idx], itemName: e.target.value };
                          setLineItems(next);
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-200 rounded bg-white text-xs"
                      />
                    )}
                    {(() => {
                      const cat = resolveCatalogItemForOrderLine(line);
                      const badgeNode =
                        cat && normalizeItemBadge(cat.itemBadge) ? (
                          <div className="mt-1">
                            <ItemBadge badge={cat.itemBadge} />
                          </div>
                        ) : null;
                      if (cat && isItemDeactivated(cat)) {
                        return (
                          <>
                            {badgeNode}
                            <div className="mt-1.5 px-2.5 py-1.5 rounded border border-rose-200 bg-rose-50 text-[11px] text-rose-800 flex items-start gap-1.5">
                              <ShieldAlert className="w-3.5 h-3.5 text-rose-700 shrink-0 mt-0.5" />
                              <span>
                                <strong>Deactivated:</strong> Remove or replace this item to place the order.
                                {cat.statusReason ? ` (${cat.statusReason})` : ''}
                              </span>
                            </div>
                          </>
                        );
                      }
                      if (cat && isItemBookingOnHold(cat)) {
                        return (
                          <>
                            {badgeNode}
                            <div className="mt-1.5 px-2.5 py-1.5 rounded border border-amber-200 bg-amber-50 text-[11px] text-amber-900 flex items-start gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                              <span>
                                <strong>Booking on Hold</strong>
                                {cat.statusReason ? ` — ${cat.statusReason}` : ' — Further booking is currently on hold; confirm lead time before proceeding.'}
                              </span>
                            </div>
                          </>
                        );
                      }
                      return badgeNode;
                    })()}
                    {(() => {
                      const catalogBaleSize = getCatalogBaleSize(line, transportMode);
                      const effBaleSize = getLineBaleSize(line, transportMode);
                      if (line._baleOverridden && catalogBaleSize > 0) {
                        return (
                          <div className="mt-1 flex items-center justify-between text-[11px] text-[#C8102E]">
                            <span>
                              Custom bale size ({effBaleSize || 0} {line.unit}/bale)
                            </span>
                            <button
                              type="button"
                              onClick={() => handleResetLineBaleSize(idx)}
                              className="underline cursor-pointer"
                            >
                              Reset to {catalogBaleSize}
                            </button>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="block text-[11px] text-slate-500">
                          Sub-Quality
                        </label>
                        {(line.itemId || line.itemName.trim()) &&
                          lineItemGroups[idx]?.isLastInGroup && (
                            <button
                              type="button"
                              onClick={() => handleAddSubCategoryRow(idx)}
                              className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                            >
                              <Plus className="w-2.5 h-2.5" />
                              Sub-Cat
                            </button>
                          )}
                      </div>
                      <SubQualityCombobox
                        value={line.subQuality || DEFAULT_SUB_QUALITY}
                        options={getLineSubQualitySuggestions(line)}
                        autoOpenNonce={
                          subQualityAutoOpen.rowIdx === idx
                            ? subQualityAutoOpen.nonce
                            : 0
                        }
                        onCommit={() =>
                          focusLineQtyOrBales(
                            idx,
                            getLineBaleSize(line, transportMode) > 0
                          )
                        }
                        ariaLabel={`Sub-quality for row ${idx + 1}`}
                        onChange={(nextVal) => {
                          const next = [...lineItems];
                          next[idx] = { ...next[idx], subQuality: nextVal };
                          setLineItems(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Shade
                      </label>
                      <input
                        type="text"
                        list="new-order-shade-suggestions"
                        value={line.shade}
                        placeholder="Shade / Finish"
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx] = { ...next[idx], shade: e.target.value };
                          setLineItems(next);
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 border border-slate-200 rounded bg-white text-xs"
                      />
                    </div>
                  </div>

                  {/* Side-by-Side: Bale Size | Bales | Total Qty (Mobile) */}
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1 truncate">
                        Bale Size
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={getLineBaleSize(line, transportMode) || ''}
                        placeholder={`${line.unit}/bale`}
                        onChange={(e) => handleLineBaleSizeChange(idx, e.target.value)}
                        className={`w-full min-h-[38px] px-2 py-1.5 border rounded bg-white text-xs font-mono tabular-nums text-right ${
                          line._baleOverridden
                            ? 'border-[#C8102E] bg-[#FDF9F3]'
                            : 'border-slate-200'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1 truncate">
                        Bales
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={line.altQty ?? ''}
                        placeholder="Bales"
                        onChange={(e) => handleLineAltQtyChange(idx, e.target.value)}
                        className="w-full min-h-[38px] px-2 py-1.5 border border-slate-200 rounded bg-white text-xs font-mono tabular-nums text-right"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1 truncate">
                        Total Qty
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={line.orderedQty > 0 ? line.orderedQty : ''}
                        placeholder="Qty"
                        onChange={(e) => handleLineQtyChange(idx, e.target.value)}
                        className="w-full min-h-[38px] px-2 py-1.5 border border-slate-200 rounded bg-white text-xs font-mono tabular-nums text-right font-semibold"
                      />
                    </div>
                  </div>

                  {/* Unit, Alt Unit & Rate (Mobile) */}
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Unit
                      </label>
                      <select
                        value={line.unit}
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx] = { ...next[idx], unit: e.target.value };
                          setLineItems(next);
                        }}
                        className="w-full min-h-[38px] px-2 py-1.5 border border-slate-200 rounded bg-white text-xs"
                      >
                        {line.unit &&
                          !UNITS.includes(line.unit as (typeof UNITS)[number]) && (
                            <option value={line.unit}>{line.unit}</option>
                          )}
                        {UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Alt. Unit
                      </label>
                      <select
                        value={line.altUnit || 'Bales'}
                        onChange={(e) => handleLineAltUnitChange(idx, e.target.value)}
                        className="w-full min-h-[38px] px-2 py-1.5 border border-slate-200 rounded bg-white text-xs"
                      >
                        {ALT_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Rate
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={line.rate > 0 ? line.rate : ''}
                        placeholder="Rate"
                        onChange={(e) => {
                          const rate = Math.max(0, Number(e.target.value) || 0);
                          const next = [...lineItems];
                          next[idx] = {
                            ...next[idx],
                            rate,
                            amount: next[idx].orderedQty * rate,
                          };
                          setLineItems(next);
                        }}
                        className="w-full min-h-[38px] px-2 py-1.5 border border-slate-200 rounded bg-white text-xs font-mono tabular-nums text-right"
                      />
                    </div>
                  </div>
                  {(() => {
                    const grp = lineItemGroups[idx];
                    if (!grp || grp.count <= 1 || !grp.isLastInGroup) return null;
                    const slice = lineItems.slice(grp.startIndex, grp.endIndex + 1);
                    const grpQty = slice.reduce((s, r) => s + (Number(r.orderedQty) || 0), 0);
                    const grpAmt = slice.reduce(
                      (s, r) => s + (Number(r.orderedQty) || 0) * (Number(r.rate) || 0),
                      0
                    );
                    return (
                      <div className="mt-2 px-2.5 py-2 rounded bg-[#EEF2FA] border border-[#D8E0EE] flex items-center justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#14204A] truncate">
                            {line.itemName} · {grp.count} Sub-Categories
                          </div>
                          <div className="text-[10px] text-[#5C6B8A] truncate">
                            {slice
                              .map(
                                (r) =>
                                  `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${
                                    Number(r.orderedQty) || 0
                                  }`
                              )
                              .join(' + ')}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="font-semibold text-[#14204A]">
                            Total {grpQty.toLocaleString('en-IN')} {line.unit}
                          </div>
                          <div className="text-[10px] text-[#5C6B8A]">
                            {formatMoney(grpAmt, currency)}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ))}
            </div>

            {/* Desktop Line Items Table (Side-by-Side: Bale Size | Bales | Total Qty) */}
            <div className="hidden sm:block border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F4F6FA] border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 px-2.5 min-w-[200px]">Item / Quality</th>
                    <th className="py-2.5 px-2 min-w-[115px]">Sub-Quality</th>
                    <th className="py-2.5 px-2 w-[88px] text-right whitespace-nowrap">
                      Bale Size
                    </th>
                    <th className="py-2.5 px-2 w-[74px] text-right whitespace-nowrap">
                      Bales
                    </th>
                    <th className="py-2.5 px-2 w-[88px] text-right whitespace-nowrap">
                      Total Qty
                    </th>
                    <th className="py-2.5 px-2 w-[82px]">Unit</th>
                    <th className="py-2.5 px-2 w-[82px] text-right">Rate</th>
                    <th className="py-2 px-2.5 w-[96px] text-right">Amount</th>
                    <th className="py-2 px-1.5 w-14"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lineItems.map((line, idx) => {
                    const catalogBaleSize = getCatalogBaleSize(line, transportMode);
                    const rowBaleSize = getLineBaleSize(line, transportMode);
                    const rowSubQualities = getLineSubQualitySuggestions(line);
                    const grp = lineItemGroups[idx];
                    const isSubRow = Boolean(grp && !grp.isFirstInGroup);
                    const showGroupTotal = Boolean(
                      grp && grp.count > 1 && grp.isLastInGroup
                    );
                    const groupSlice = showGroupTotal && grp
                      ? lineItems.slice(grp.startIndex, grp.endIndex + 1)
                      : [];
                    const groupTotalQty = groupSlice.reduce(
                      (sum, r) => sum + (Number(r.orderedQty) || 0),
                      0
                    );
                    const groupTotalBales = groupSlice.reduce(
                      (sum, r) => sum + (Number(r.altQty) || 0),
                      0
                    );
                    const groupTotalAmt = groupSlice.reduce(
                      (sum, r) =>
                        sum + (Number(r.orderedQty) || 0) * (Number(r.rate) || 0),
                      0
                    );

                    return (
                    <React.Fragment key={idx}>
                    <tr className={`align-top ${isSubRow ? 'bg-[#FAFBFD]' : 'hover:bg-[#FAFBFD]/60'}`}>
                      <td className="p-2">
                        {isSubRow ? (
                          <div className="pl-2.5 border-l-2 border-[#C8102E]/40 py-0.5">
                            <div className="text-[11px] font-medium text-[#44537A] truncate">
                              {line.itemName}
                            </div>
                            <div className="text-[10px] font-mono text-[#8A96B3]">
                              Sub-category #{grp.positionInGroup}
                            </div>
                          </div>
                        ) : selectableItems.length > 0 ? (
                          <ItemVlookupCombobox
                            value={line.itemId}
                            items={selectableItems}
                            onChange={(selectedId) => handleLineItemSelect(idx, selectedId)}
                            currency={currency}
                            transportMode={transportMode}
                            resolvePricelistRate={findPricelistRateForItem}
                            autoFocusNonce={
                              itemAutoFocus.rowIdx === idx ? itemAutoFocus.nonce : 0
                            }
                            fallbackLabel={
                              line.itemName
                                ? `${line.itemName}${line.sku ? ` (${line.sku})` : ''}`
                                : undefined
                            }
                            ariaLabel={`Search item or quality for row ${idx + 1}`}
                          />
                        ) : (
                          <input
                            type="text"
                            value={line.itemName}
                            placeholder="Enter item / quality..."
                            onChange={(e) => {
                              const next = [...lineItems];
                              next[idx] = { ...next[idx], itemName: e.target.value };
                              setLineItems(next);
                            }}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                          />
                        )}
                        <input
                          type="text"
                          list="new-order-shade-suggestions"
                          value={line.shade}
                          placeholder="Shade (e.g. White, Assorted)"
                          aria-label={`Shade for row ${idx + 1}`}
                          onChange={(e) => {
                            const next = [...lineItems];
                            next[idx] = { ...next[idx], shade: e.target.value };
                            setLineItems(next);
                          }}
                          className="mt-1.5 w-full px-2 py-1 border border-slate-200 rounded bg-white text-xs focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                        />
                        {!isSubRow && (() => {
                          const cat = resolveCatalogItemForOrderLine(line);
                          const badgeNode =
                            cat && normalizeItemBadge(cat.itemBadge) ? (
                              <div className="mt-1">
                                <ItemBadge badge={cat.itemBadge} />
                              </div>
                            ) : null;
                          if (cat && isItemDeactivated(cat)) {
                            return (
                              <>
                                {badgeNode}
                                <div className="mt-1 px-2 py-1 rounded border border-rose-200 bg-rose-50 text-[10px] text-rose-800 flex items-start gap-1">
                                  <ShieldAlert className="w-3 h-3 text-rose-700 shrink-0 mt-0.5" />
                                  <span>
                                    <strong>Deactivated</strong> — cannot book
                                    {cat.statusReason ? ` (${cat.statusReason})` : ''}
                                  </span>
                                </div>
                              </>
                            );
                          }
                          if (cat && isItemBookingOnHold(cat)) {
                            return (
                              <>
                                {badgeNode}
                                <div className="mt-1 px-2 py-1 rounded border border-amber-200 bg-amber-50 text-[10px] text-amber-900 flex items-start gap-1">
                                  <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0 mt-0.5" />
                                  <span>
                                    <strong>Booking on Hold</strong>
                                    {cat.statusReason ? ` · ${cat.statusReason}` : ''}
                                  </span>
                                </div>
                              </>
                            );
                          }
                          return badgeNode;
                        })()}
                        {rowBaleSize > 0 && Number(line.altQty || 0) > 0 && (
                          <div className="mt-1 text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                            {Number(line.altQty).toLocaleString('en-IN')}{' '}
                            {line.altUnit || 'Bales'} × {rowBaleSize.toLocaleString('en-IN')}{' '}
                            {line.unit}/bale
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        <SubQualityCombobox
                          value={line.subQuality || DEFAULT_SUB_QUALITY}
                          options={rowSubQualities}
                          autoOpenNonce={
                            subQualityAutoOpen.rowIdx === idx
                              ? subQualityAutoOpen.nonce
                              : 0
                          }
                          onCommit={() => focusLineQtyOrBales(idx, rowBaleSize > 0)}
                          ariaLabel={`Sub-quality for row ${idx + 1}`}
                          onChange={(nextVal) => {
                            const next = [...lineItems];
                            next[idx] = { ...next[idx], subQuality: nextVal };
                            setLineItems(next);
                          }}
                        />
                        {(line.itemId || line.itemName.trim()) && grp?.isLastInGroup && (
                          <button
                            type="button"
                            onClick={() => handleAddSubCategoryRow(idx)}
                            className="mt-1.5 inline-flex items-center gap-0.5 text-[10px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                            title={`Add another sub-category under ${line.itemName}`}
                          >
                            <Plus className="w-3 h-3" />
                            Sub-Category
                          </button>
                        )}
                      </td>
                      {/* Bale Size (Qty/Bale) — Auto-filled from Item, editable override */}
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={rowBaleSize > 0 ? rowBaleSize : ''}
                          placeholder={`${line.unit}/bale`}
                          aria-label={`Bale packing size for row ${idx + 1}`}
                          onChange={(e) => handleLineBaleSizeChange(idx, e.target.value)}
                          className={`w-full px-2 py-1.5 border rounded text-xs font-mono tabular-nums text-right focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15 ${
                            line._baleOverridden
                              ? 'border-[#C8102E] bg-[#FDF9F3] text-[#A51931] font-semibold'
                              : 'border-slate-200 bg-[#F8FAFD] text-slate-700'
                          }`}
                        />
                        {line._baleOverridden && catalogBaleSize > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleResetLineBaleSize(idx)}
                            className="mt-1 block w-full text-right text-[10px] text-[#C8102E] hover:underline cursor-pointer"
                          >
                            Reset ({catalogBaleSize})
                          </button>
                        ) : (
                          <div className="mt-1 text-right text-[10px] text-[#8792A4] truncate">
                            {line.unit}/bale
                          </div>
                        )}
                      </td>
                      {/* Bales */}
                      <td className="p-2">
                        <input
                          ref={(el) => {
                            baleInputRefs.current[idx] = el;
                          }}
                          type="number"
                          min={0}
                          step="1"
                          value={line.altQty ?? ''}
                          placeholder="0"
                          aria-label={`Bales for row ${idx + 1}`}
                          onChange={(e) => handleLineAltQtyChange(idx, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              advanceFromNumericCell(idx, 'bales');
                            }
                          }}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-xs font-mono tabular-nums text-right text-slate-900 focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                        />
                        <div className="mt-1 text-right text-[10px] text-[#8792A4] truncate">
                          {line.altUnit || 'Bales'}
                        </div>
                      </td>
                      {/* Total Qty */}
                      <td className="p-2">
                        <input
                          ref={(el) => {
                            qtyInputRefs.current[idx] = el;
                          }}
                          type="number"
                          min={1}
                          step="any"
                          value={line.orderedQty > 0 ? line.orderedQty : ''}
                          placeholder="Qty"
                          aria-label={`Total quantity for row ${idx + 1}`}
                          onChange={(e) => handleLineQtyChange(idx, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              advanceFromNumericCell(idx, 'qty');
                            }
                          }}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white text-xs font-mono tabular-nums text-right font-semibold text-slate-900 focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                        />
                        <div className="mt-1 text-right text-[10px] text-[#8792A4] truncate">
                          {line.unit}
                        </div>
                      </td>
                      <td className="p-2">
                        <select
                          value={line.unit}
                          onChange={(e) => {
                            const next = [...lineItems];
                            next[idx] = { ...next[idx], unit: e.target.value };
                            setLineItems(next);
                          }}
                          className="w-full px-1.5 py-1.5 border border-slate-200 rounded bg-white text-xs"
                        >
                          {line.unit &&
                            !UNITS.includes(line.unit as (typeof UNITS)[number]) && (
                              <option value={line.unit}>{line.unit}</option>
                            )}
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <select
                          value={line.altUnit || 'Bales'}
                          aria-label={`Alternate unit for row ${idx + 1}`}
                          onChange={(e) => handleLineAltUnitChange(idx, e.target.value)}
                          className="mt-1 w-full px-1.5 py-0.5 border border-slate-200 rounded bg-[#F8FAFD] text-[10px] text-slate-600"
                        >
                          {ALT_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          ref={(el) => {
                            rateInputRefs.current[idx] = el;
                          }}
                          type="number"
                          min={0}
                          step="any"
                          value={line.rate > 0 ? line.rate : ''}
                          placeholder="Rate"
                          aria-label={`Rate for row ${idx + 1}`}
                          onChange={(e) => {
                            const rate = Math.max(0, Number(e.target.value) || 0);
                            const next = [...lineItems];
                            next[idx] = {
                              ...next[idx],
                              rate,
                              amount: next[idx].orderedQty * rate,
                            };
                            setLineItems(next);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              advanceFromNumericCell(idx, 'rate');
                            }
                          }}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono tabular-nums text-right focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                        />
                      </td>
                      <td className="p-2 px-2.5 text-right font-mono tabular-nums font-medium text-slate-900 pt-3">
                        {formatMoney(line.orderedQty * line.rate, currency)}
                      </td>
                      <td className="p-1.5 text-center pt-2.5">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDuplicateLineRow(idx)}
                            className="p-1 text-slate-400 hover:text-[#14204A] hover:bg-[#EDF1F8] rounded cursor-pointer"
                            aria-label="Duplicate line"
                            title="Duplicate row"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLineItems((prev) =>
                                prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                              )
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            aria-label="Remove line"
                            title="Remove row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {showGroupTotal && (
                      <tr className="bg-[#EEF2FA]/75 border-t border-[#D8E0EE]">
                        <td colSpan={3} className="py-1.5 px-2.5 text-[11px] text-[#14204A]">
                          <span className="font-semibold">{line.itemName}</span>
                          <span className="text-[#5C6B8A]">
                            {' '}
                            · {grp.count} sub-categories (
                            {groupSlice
                              .map(
                                (r) =>
                                  `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${
                                    Number(r.orderedQty) || 0
                                  }`
                              )
                              .join(' + ')}
                            )
                          </span>
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[11px] text-[#44537A]">
                          {groupTotalBales > 0
                            ? `${groupTotalBales.toLocaleString('en-IN')}`
                            : '—'}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums text-xs font-bold text-[#14204A]">
                          {groupTotalQty.toLocaleString('en-IN')}
                        </td>
                        <td className="py-1.5 px-2 text-[11px] text-[#5C6B8A]">
                          {line.unit}
                        </td>
                        <td />
                        <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[11px] font-semibold text-[#14204A]">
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
                  <tr className="border-t border-slate-200 bg-[#FAFBFD]">
                    <td colSpan={9} className="px-2.5 py-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={appendBlankRowAndFocus}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1B2A5E] hover:text-[#C8102E] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add another item row (Alt+A)
                        </button>
                        <span className="text-[10px] font-mono text-[#6B7A99]">
                          Tip: Press Enter in Bales, Qty, or Rate to jump to the next row
                        </span>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Compact 2-Column Bottom Split: Logistics & Notes (Left) + Ledger Summary (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-[#D8E0EE] items-start">
            {/* Left: Logistics & Packing Notes */}
            <div className="lg:col-span-7 space-y-3">
              <div className="grid grid-cols-2 gap-2.5 items-start">
                <div>
                  <div className="h-4 flex items-center justify-between gap-1 mb-0.5">
                    <label
                      htmlFor="new-order-total-bales"
                      className="block text-[11px] font-medium text-[#44537A] truncate"
                    >
                      Total Bales
                    </label>
                    {derivedLineBales > 0 &&
                      baleCountInput.trim() !== '' &&
                      Number(baleCountInput) !== derivedLineBales && (
                        <button
                          type="button"
                          onClick={() => setBaleCountInput(String(derivedLineBales))}
                          className="text-[10px] font-medium text-[#C8102E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Use {derivedLineBales}
                        </button>
                      )}
                  </div>
                  <input
                    id="new-order-total-bales"
                    type="number"
                    min={0}
                    step="any"
                    value={baleCountInput}
                    onChange={(e) => setBaleCountInput(e.target.value)}
                    placeholder={
                      derivedLineBales > 0 ? `Auto: ${derivedLineBales}` : 'e.g. 5'
                    }
                    className="w-full h-8 px-2.5 text-xs font-mono tabular-nums border border-[#C6D2E6] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  />
                </div>
                <div>
                  <div className="h-4 flex items-center justify-between gap-1 mb-0.5">
                    <label className="block text-[11px] font-medium text-[#44537A] truncate">
                      Transporter
                    </label>
                    {perms.isStaff && onCreateTransportInline && (
                      <button
                        type="button"
                        onClick={() => setShowInlineTransport((v) => !v)}
                        className="text-[10px] font-medium text-[#1B2A5E] hover:text-[#C8102E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {showInlineTransport ? 'Cancel' : '+ Add'}
                      </button>
                    )}
                  </div>
                  <select
                    value={transport}
                    onChange={(e) => {
                      if (e.target.value === '__ADD_NEW_TRANSPORT__') {
                        setShowInlineTransport(true);
                        return;
                      }
                      setTransport(e.target.value);
                    }}
                    className="w-full h-8 px-2 text-xs border border-[#C6D2E6] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  >
                    {transportOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    {perms.isStaff && onCreateTransportInline && (
                      <option value="__ADD_NEW_TRANSPORT__">
                        + Add new transport...
                      </option>
                    )}
                  </select>
                </div>
                <div>
                  <div className="h-4 flex items-center mb-0.5">
                    <label
                      htmlFor="new-order-booking-station"
                      className="block text-[11px] font-medium text-[#44537A] truncate"
                    >
                      Booking Station
                    </label>
                  </div>
                  <input
                    id="new-order-booking-station"
                    type="text"
                    maxLength={100}
                    value={bookingStation}
                    onChange={(e) => setBookingStation(e.target.value)}
                    placeholder="e.g. Mumbai Bhiwandi"
                    className="w-full h-8 px-2.5 text-xs border border-[#C6D2E6] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  />
                </div>
                <div>
                  <div className="h-4 flex items-center mb-0.5">
                    <label className="block text-[11px] font-medium text-[#44537A] truncate">
                      Payment Terms
                    </label>
                  </div>
                  <select
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    className="w-full h-8 px-2 text-xs border border-[#C6D2E6] rounded bg-white text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  >
                    {Array.from(
                      new Set([
                        ...(paymentTerms ? [paymentTerms] : []),
                        ...PAYMENT_TERMS,
                      ])
                    ).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {showInlineTransport && perms.isStaff && onCreateTransportInline && (
                <div className="p-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-md space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-medium text-[#14204A]">
                      Quick Add Transport
                    </div>
                    <span className="text-[11px] text-[#5C6B8A]">
                      Saved to Transports master
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={inlineTransportName}
                      onChange={(e) => setInlineTransportName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveInlineTransport();
                        }
                      }}
                      placeholder="Transport Company Name *"
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      autoFocus
                    />
                    <input
                      type="text"
                      value={inlineTransportCity}
                      onChange={(e) => setInlineTransportCity(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveInlineTransport();
                        }
                      }}
                      placeholder="Booking City / Hub (optional)"
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                    <input
                      type="text"
                      value={inlineTransportPhone}
                      onChange={(e) => setInlineTransportPhone(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveInlineTransport();
                        }
                      }}
                      placeholder="Booking Phone (optional)"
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
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingInlineTransport}
                      onClick={handleSaveInlineTransport}
                      className="btn-primary px-3.5 py-1.5 text-xs"
                    >
                      {savingInlineTransport ? 'Saving...' : 'Save & Select'}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Weaving / Packing Instructions{' '}
                  {mentionParticipants && mentionParticipants.length > 0
                    ? '(type @ to tag staff or party)'
                    : ''}
                </label>
                {mentionParticipants && mentionParticipants.length > 0 ? (
                  <MentionInput
                    value={notes}
                    onChange={setNotes}
                    participants={mentionParticipants}
                    maxLength={600}
                    popupPlacement="top"
                    placeholder="e.g. Fold in 20m thaans, double poly-packing… type @username to notify"
                    ariaLabel="Weaving or packing instructions with @mentions"
                    className="w-full px-3 py-2 pr-8 text-xs border border-[#C6D2E6] rounded-md bg-white"
                  />
                ) : (
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Fold in 20m thaans, double poly-packing, selvedge stamp..."
                    className="w-full px-3 py-2 text-xs border border-[#C6D2E6] rounded-md bg-white focus:outline-none focus:border-[#1B2A5E]"
                  />
                )}
              </div>
            </div>

            {/* Right: Compact Ledger Summary Card */}
            <div className="lg:col-span-5 p-3.5 bg-[#F8FAFD] border border-[#D8E0EE] rounded-md space-y-1.5 text-xs">
              <div className="flex justify-between text-[#44537A] font-medium">
                <span>Transport Mode</span>
                <span className="font-mono text-[#14204A]">
                  {activeModeMeta.shortLabel} ({activeModeMeta.weightLimitKg} kg)
                </span>
              </div>
              <div className="flex justify-between text-[#44537A] font-medium">
                <span>Total Bales</span>
                <span className="font-mono tabular-nums text-[#C8102E]">
                  {resolvedBaleCount > 0
                    ? `${resolvedBaleCount.toLocaleString('en-IN')} ${
                        resolvedBaleCount === 1 ? 'Bale' : 'Bales'
                      }`
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Total Quantity</span>
                <span className="font-mono tabular-nums">
                  {totals.totalOrderedQty.toLocaleString()}
                </span>
              </div>
              {formatAltQtySummary(lineItems) && (
                <div className="flex justify-between text-[#C8102E]">
                  <span>Alt. Quantity</span>
                  <span className="font-mono tabular-nums font-medium">
                    = {formatAltQtySummary(lineItems)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600 pt-1 border-t border-[#E4EAF4]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(totals.subtotal, currency)}
                </span>
              </div>
              {maxDiscountPct > 0 && (
                <div className="flex items-center justify-between gap-2 text-slate-600 py-0.5">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="new-order-discount-input" className="text-slate-600">
                      Discount
                    </label>
                    <div className="inline-flex rounded border border-slate-300 overflow-hidden bg-white">
                      <button
                        type="button"
                        onClick={() => setDiscountType('percent')}
                        className={`px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                          discountType === 'percent'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                        title="Percentage discount"
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscountType('flat')}
                        className={`px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                          discountType === 'flat'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                        title="Flat amount discount"
                      >
                        {currencySymbol}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="new-order-discount-input"
                      type="number"
                      min={0}
                      max={discountType === 'percent' ? maxDiscountPct : undefined}
                      step="any"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      placeholder="0"
                      className="w-16 h-6 px-1.5 py-0 text-right text-[11px] font-mono tabular-nums border border-slate-300 rounded bg-white text-slate-900"
                    />
                    <span className="font-mono tabular-nums text-emerald-700 min-w-[58px] text-right">
                      {totals.discountAmount > 0
                        ? `−${formatMoney(totals.discountAmount, currency)}`
                        : '—'}
                    </span>
                  </div>
                </div>
              )}
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Taxable Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(totals.taxableSubtotal, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>GST (5%)</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(totals.gstAmount, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-600 py-0.5">
                <label
                  htmlFor="new-order-transport-charges"
                  className="text-slate-600 whitespace-nowrap"
                >
                  Transport Charges ({currencySymbol})
                </label>
                <input
                  id="new-order-transport-charges"
                  type="number"
                  min={0}
                  step="any"
                  value={transportChargesInput}
                  onChange={(e) => setTransportChargesInput(e.target.value)}
                  placeholder="0"
                  className="w-24 h-6 px-1.5 py-0 text-right text-[11px] font-mono tabular-nums border border-slate-300 rounded bg-white text-slate-900"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-600 py-0.5">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="new-order-round-off"
                    className="text-slate-600 whitespace-nowrap"
                  >
                    Round Off ({currencySymbol})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const base = totals.preRoundTotal;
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
                  id="new-order-round-off"
                  type="number"
                  step="0.01"
                  value={roundOffInput}
                  onChange={(e) => setRoundOffInput(e.target.value)}
                  placeholder="0.00"
                  className="w-24 h-6 px-1.5 py-0 text-right text-[11px] font-mono tabular-nums border border-slate-300 rounded bg-white text-slate-900"
                />
              </div>
              <div className="flex justify-between pt-2 border-t border-[#D8E0EE] text-sm font-semibold text-[#14204A]">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(totals.totalAmount, currency)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Consolidated Item Hold / Deactivated Caution Banner */}
        {(deactivatedOrderItems.length > 0 || heldOrderItems.length > 0) && (
          <div className="px-4 sm:px-6 py-2.5 border-t border-[#D8E0EE] bg-white shrink-0 space-y-2">
            {deactivatedOrderItems.length > 0 && (
              <div className="p-2.5 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-900 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Booking blocked — Deactivated item(s):</span>{' '}
                  {deactivatedOrderItems.join(', ')}. Remove or replace these items to continue.
                </div>
              </div>
            )}
            {heldOrderItems.length > 0 && (
              <div className="p-2.5 rounded-md border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Booking on Hold caution ({heldOrderItems.length}{' '}
                    {heldOrderItems.length === 1 ? 'item' : 'items'})
                  </div>
                  <div className="text-[11px] text-amber-800 mt-0.5">
                    {heldOrderItems
                      .map((h) => (h.reason ? `${h.name} (${h.reason})` : h.name))
                      .join(' · ')}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Live Sticky Footer Bar */}
        <div className="px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#F8FAFD] border-t border-[#D8E0EE] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-3 text-xs font-mono tabular-nums text-[#44537A]">
            <span>
              <strong className="text-[#14204A]">
                {lineItems.filter((l) => l.itemName.trim()).length}
              </strong>{' '}
              {lineItems.filter((l) => l.itemName.trim()).length === 1 ? 'item' : 'items'}
            </span>
            <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
            <span>
              <strong className="text-[#C8102E]">
                {resolvedBaleCount > 0 ? resolvedBaleCount.toLocaleString('en-IN') : '0'}
              </strong>{' '}
              Bales
            </span>
            <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
            <span>
              <strong className="text-[#14204A]">
                {totals.totalOrderedQty.toLocaleString('en-IN')}
              </strong>{' '}
              Qty
            </span>
            <span aria-hidden="true" className="text-[#C6D2E6]">·</span>
            <span className="text-sm font-semibold text-[#14204A]">
              {formatMoney(totals.totalAmount, currency)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 w-full md:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary min-h-[38px] sm:min-h-0 px-3 py-2 text-xs whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            {perms.isStaff && (
              <button
                type="button"
                disabled={submitting || isOrderBookingBlocked}
                onClick={() => handleSubmit('Draft')}
                className="btn-secondary min-h-[38px] sm:min-h-0 px-3 py-2 text-xs whitespace-nowrap shrink-0"
              >
                {submitting && submittingMode === 'draft' ? 'Saving Draft...' : 'Save as Draft'}
              </button>
            )}
            {perms.isStaff && (
              <button
                type="button"
                disabled={submitting || isOrderBookingBlocked}
                onClick={() => handleSubmit('Open', { keepOpenForNext: true })}
                className="min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#14204A] bg-white hover:bg-[#EDF1F8] border border-[#14204A] rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
                title="Save this order and immediately clear the form for the next order"
              >
                <Zap className="w-3.5 h-3.5 text-[#C8102E]" />
                {submitting && submittingMode === 'new' ? 'Saving...' : 'Save & New'}
              </button>
            )}
            <button
              type="button"
              disabled={submitting || isOrderBookingBlocked}
              onClick={() => handleSubmit('Open')}
              className="btn-primary min-h-[38px] sm:min-h-0 px-4 py-2 text-xs flex-1 sm:flex-initial whitespace-nowrap shrink-0"
            >
              {submitting && submittingMode === 'close'
                ? 'Saving...'
                : isSuspendedParty
                ? 'Blocked (Suspended)'
                : deactivatedOrderItems.length > 0
                ? 'Blocked (Deactivated Item)'
                : isAgentPortal
                ? 'Submit Order Indent'
                : role === 'client'
                ? 'Submit Draft Request'
                : 'Confirm & Save Order'}
            </button>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
