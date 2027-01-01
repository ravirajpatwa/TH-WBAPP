import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileSpreadsheet,
  Link2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import {
  Agent,
  CurrencyCode,
  formatContactPhoneForRole,
  formatPartyDisplayName,
  formatPartyOrderNumber,
  formatPartyPackingSlipNumber,
  getActivePricelistsForParty,
  getPartyDisplayName,
  getPartyStatusDotClass,
  getPartyStatusTextClass,
  getPricelistEffectiveStatus,
  getRolePermissions,
  INDIAN_STATES_AND_UTS,
  isPricelistCurrentlyActiveValid,
  isValidGmailAddress,
  isValidIndianState,
  normalizeCityCode,
  Party,
  PARTY_ACCOUNT_STATUSES,
  PartyAccountStatus,
  PartyFormPayload,
  Pricelist,
  SalesOrder,
  stripCityCodeSuffix,
  suggestCityCode,
  TRANSPORTERS,
  UserRole,
} from '../types';
import { BulkPartyInput } from '../services/firestoreService';
import { MasterImportModal } from './MasterImportModal';
import { UsernameInput } from './MentionComposer';
import { PartyGroupFields } from './PartyGroupFields';

interface PartiesViewProps {
  role: UserRole;
  currency: CurrencyCode;
  parties: Party[];
  orders: SalesOrder[];
  pricelists?: Pricelist[];
  agents?: Agent[];
  masterTransports?: string[];
  isAgentPortal?: boolean;
  onPlaceOrderForParty?: (partyId: string) => void;
  onCreateParty: (input: PartyFormPayload) => Promise<void>;
  onUpdateParty: (party: Party, updates: PartyFormPayload) => Promise<void>;
  onCreateTransportInline?: (input: {
    name: string;
    city: string;
    phone: string;
  }) => Promise<string>;
  onChangePartyStatus: (
    party: Party,
    status: PartyAccountStatus
  ) => Promise<void>;
  onDeleteParty?: (party: Party) => Promise<void>;
  onBulkImportParties: (
    records: BulkPartyInput[]
  ) => Promise<{ created: number; updated: number }>;
  onFilterByParty: (partyId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenBalanceReport: (partyId?: string) => void;
  onOpenPricelists?: () => void;
  onShareOrderLink?: (party: Party) => void;
}

export const PartiesView: React.FC<PartiesViewProps> = ({
  role,
  currency,
  parties,
  orders,
  pricelists = [],
  agents = [],
  masterTransports,
  isAgentPortal = false,
  onPlaceOrderForParty,
  onCreateParty,
  onUpdateParty,
  onCreateTransportInline,
  onChangePartyStatus,
  onDeleteParty,
  onBulkImportParties,
  onFilterByParty,
  onOpenPartyProfile,
  onOpenBalanceReport,
  onOpenPricelists,
  onShareOrderLink,
}) => {
  const perms = getRolePermissions(role);
  const [confirmDeleteParty, setConfirmDeleteParty] = useState<Party | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | PartyAccountStatus>('ALL');
  const [pricelistFilter, setPricelistFilter] = useState<'ALL' | 'TAGGED' | 'UNASSIGNED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [openStatusPartyId, setOpenStatusPartyId] = useState<string | null>(null);
  const [updatingStatusPartyId, setUpdatingStatusPartyId] = useState<string | null>(null);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [cityCode, setCityCode] = useState('');
  const [cityCodeTouched, setCityCodeTouched] = useState(false);
  const [partyState, setPartyState] = useState('');
  const [partyGroup, setPartyGroup] = useState('');
  const [partySubGroup, setPartySubGroup] = useState('');
  const [gstin, setGstin] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [portalGmail, setPortalGmail] = useState('');
  const [portalEnabled, setPortalEnabled] = useState(true);
  const [accountStatus, setAccountStatus] = useState<PartyAccountStatus>('Active');
  const [preferredTransport, setPreferredTransport] = useState<string>('');
  const [bookingStation, setBookingStation] = useState<string>('');
  const [creditLimit, setCreditLimit] = useState<string>('');
  const [creditDays, setCreditDays] = useState<string>('');
  const [showInlineTransport, setShowInlineTransport] = useState(false);
  const [inlineTransportName, setInlineTransportName] = useState('');
  const [inlineTransportCity, setInlineTransportCity] = useState('');
  const [inlineTransportPhone, setInlineTransportPhone] = useState('');
  const [savingInlineTransport, setSavingInlineTransport] = useState(false);
  const [agentId, setAgentId] = useState<string>('');
  const [selectedActivePricelistIds, setSelectedActivePricelistIds] = useState<string[]>([]);
  const [keptLegacyPricelistIds, setKeptLegacyPricelistIds] = useState<string[]>([]);
  const [defaultPricelistId, setDefaultPricelistId] = useState<string>('');
  const [pricelistSearch, setPricelistSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transportOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...(preferredTransport.trim() ? [preferredTransport.trim()] : []),
          ...(masterTransports || []),
          ...TRANSPORTERS,
        ])
      ),
    [preferredTransport, masterTransports]
  );

  const activeValidPricelists = useMemo(
    () => pricelists.filter((pl) => isPricelistCurrentlyActiveValid(pl)),
    [pricelists]
  );

  const activeValidPricelistIdSet = useMemo(
    () => new Set(activeValidPricelists.map((pl) => pl.id)),
    [activeValidPricelists]
  );

  const activePricelistsByPartyId = useMemo(() => {
    const map = new Map<string, Pricelist[]>();
    for (const party of parties) {
      map.set(
        party.id,
        getActivePricelistsForParty(pricelists, party.id, party.defaultPricelistId)
      );
    }
    return map;
  }, [parties, pricelists]);

  const filteredDrawerPricelists = useMemo(() => {
    const q = pricelistSearch.trim().toLowerCase();
    if (!q) return activeValidPricelists;
    return activeValidPricelists.filter(
      (pl) =>
        pl.pricelistNumber.toLowerCase().includes(q) ||
        pl.name.toLowerCase().includes(q) ||
        pl.paymentTerms.toLowerCase().includes(q)
    );
  }, [activeValidPricelists, pricelistSearch]);

  const keptLegacyPricelists = useMemo(
    () =>
      pricelists.filter(
        (pl) =>
          keptLegacyPricelistIds.includes(pl.id) &&
          !activeValidPricelistIdSet.has(pl.id)
      ),
    [pricelists, keptLegacyPricelistIds, activeValidPricelistIdSet]
  );

  useEffect(() => {
    if (!openStatusPartyId) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        statusMenuRef.current &&
        !statusMenuRef.current.contains(e.target as Node)
      ) {
        setOpenStatusPartyId(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpenStatusPartyId(null);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openStatusPartyId]);

  const taggedPartyCount = useMemo(
    () =>
      parties.filter((p) => (activePricelistsByPartyId.get(p.id)?.length || 0) > 0)
        .length,
    [parties, activePricelistsByPartyId]
  );

  const filteredParties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return parties.filter((p) => {
      if (statusFilter !== 'ALL' && (p.accountStatus || 'Active') !== statusFilter) {
        return false;
      }
      const activeCount = activePricelistsByPartyId.get(p.id)?.length || 0;
      if (pricelistFilter === 'TAGGED' && activeCount === 0) return false;
      if (pricelistFilter === 'UNASSIGNED' && activeCount > 0) return false;
      if (q) {
        const displayName = getPartyDisplayName(p).toLowerCase();
        const hay = `${displayName} ${p.name} ${p.code} ${p.city} ${p.cityCode || ''} ${p.username || ''} ${p.gstin || ''} ${p.portalGmail || ''} ${p.preferredTransport || ''} ${p.bookingStation || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [parties, statusFilter, pricelistFilter, searchQuery, activePricelistsByPartyId]);

  async function handleQuickStatusSelect(
    party: Party,
    nextStatus: PartyAccountStatus
  ) {
    setOpenStatusPartyId(null);
    const currentStatus = party.accountStatus || 'Active';
    if (currentStatus === nextStatus) return;
    setUpdatingStatusPartyId(party.id);
    try {
      await onChangePartyStatus(party, nextStatus);
    } finally {
      setUpdatingStatusPartyId(null);
    }
  }

  function openCreate() {
    setEditingParty(null);
    setName('');
    setUsername('');
    setCode('');
    setCity('');
    setCityCode('');
    setCityCodeTouched(false);
    setPartyState('');
    setPartyGroup('');
    setPartySubGroup('');
    setGstin('');
    setContactName('');
    setPhone('');
    setPortalGmail('');
    setPortalEnabled(true);
    setAccountStatus('Active');
    setPreferredTransport('');
    setBookingStation('');
    setCreditLimit('');
    setCreditDays('');
    setShowInlineTransport(false);
    setInlineTransportName('');
    setInlineTransportCity('');
    setInlineTransportPhone('');
    setAgentId('');
    setSelectedActivePricelistIds([]);
    setKeptLegacyPricelistIds([]);
    setDefaultPricelistId('');
    setPricelistSearch('');
    setError(null);
    setDrawerOpen(true);
  }

  function openEdit(party: Party) {
    const currentlyTaggedActive = activeValidPricelists
      .filter((pl) => pl.partyIds.includes(party.id))
      .map((pl) => pl.id);
    const currentlyTaggedLegacy = pricelists
      .filter(
        (pl) =>
          pl.partyIds.includes(party.id) && !activeValidPricelistIdSet.has(pl.id)
      )
      .map((pl) => pl.id);
    const initialDefault =
      party.defaultPricelistId &&
      currentlyTaggedActive.includes(party.defaultPricelistId)
        ? party.defaultPricelistId
        : currentlyTaggedActive[0] || '';

    const resolvedCityCode = normalizeCityCode(party.cityCode) || suggestCityCode(party.city);
    setEditingParty(party);
    setName(stripCityCodeSuffix(party.name, resolvedCityCode));
    setUsername(party.username || '');
    setCode(party.code);
    setCity(party.city || '');
    setCityCode(resolvedCityCode);
    setCityCodeTouched(Boolean(party.cityCode));
    setPartyState(party.state || '');
    setPartyGroup(party.partyGroup || '');
    setPartySubGroup(party.partySubGroup || '');
    setGstin(party.gstin || '');
    setContactName(party.contactName || '');
    setPhone(
      perms.canViewFullContactPhones
        ? party.phone || ''
        : formatContactPhoneForRole(party.phone, role)
    );
    setPortalGmail(party.portalGmail || '');
    setPortalEnabled(party.portalEnabled);
    setAccountStatus(party.accountStatus || 'Active');
    setPreferredTransport(party.preferredTransport || '');
    setBookingStation(party.bookingStation || '');
    setCreditLimit(
      party.creditLimit && party.creditLimit > 0 ? String(party.creditLimit) : ''
    );
    setCreditDays(
      party.creditDays && party.creditDays > 0 ? String(party.creditDays) : ''
    );
    setShowInlineTransport(false);
    setInlineTransportName('');
    setInlineTransportCity('');
    setInlineTransportPhone('');
    setAgentId(party.agentId || '');
    setSelectedActivePricelistIds(currentlyTaggedActive);
    setKeptLegacyPricelistIds(currentlyTaggedLegacy);
    setDefaultPricelistId(initialDefault);
    setPricelistSearch('');
    setError(null);
    setDrawerOpen(true);
  }

  async function handleSaveInlineTransport() {
    if (!onCreateTransportInline) return;
    setError(null);
    const trimmedName = inlineTransportName.trim();
    if (!trimmedName) {
      setError('Enter a transport company name to add to the Transport Master.');
      return;
    }

    const existingMatch = transportOptions.find(
      (t) => t.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (existingMatch) {
      setPreferredTransport(existingMatch);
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
      setPreferredTransport(createdName || trimmedName);
      setShowInlineTransport(false);
      setInlineTransportName('');
      setInlineTransportCity('');
      setInlineTransportPhone('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not add transport to master.'
      );
    } finally {
      setSavingInlineTransport(false);
    }
  }

  function handleToggleActivePricelist(plId: string) {
    setSelectedActivePricelistIds((prev) => {
      const exists = prev.includes(plId);
      const next = exists ? prev.filter((id) => id !== plId) : [...prev, plId];
      if (!exists) {
        if (!defaultPricelistId || !next.includes(defaultPricelistId)) {
          setDefaultPricelistId(plId);
        }
      } else if (defaultPricelistId === plId) {
        setDefaultPricelistId(next[0] || '');
      }
      return next;
    });
  }

  function handleSelectPrimaryPricelist(plId: string) {
    setSelectedActivePricelistIds((prev) =>
      prev.includes(plId) ? prev : [...prev, plId]
    );
    setDefaultPricelistId(plId);
  }

  function handleRemoveLegacyPricelist(plId: string) {
    setKeptLegacyPricelistIds((prev) => prev.filter((id) => id !== plId));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanCityCode = normalizeCityCode(cityCode);
    const cleanName = stripCityCodeSuffix(name.trim(), cleanCityCode);
    const cleanCode = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const cleanGmail = portalGmail.trim().toLowerCase();

    if (!cleanName || cleanCode.length < 2) {
      setError('Party name and a 2–12 character alphanumeric code are required.');
      return;
    }

    if (!isValidIndianState(partyState)) {
      setError('Select an Indian State / Union Territory for this party.');
      return;
    }

    const duplicateCode = parties.find(
      (p) => p.code.toUpperCase() === cleanCode && p.id !== editingParty?.id
    );
    if (duplicateCode) {
      setError(`Party code "${cleanCode}" is already used by ${getPartyDisplayName(duplicateCode)}.`);
      return;
    }

    if (cleanGmail && !isValidGmailAddress(cleanGmail)) {
      setError('Client Portal Gmail must be a valid @gmail.com address.');
      return;
    }

    const combinedTaggedIds = Array.from(
      new Set([...selectedActivePricelistIds, ...keptLegacyPricelistIds])
    );
    const resolvedDefaultId =
      defaultPricelistId && selectedActivePricelistIds.includes(defaultPricelistId)
        ? defaultPricelistId
        : selectedActivePricelistIds[0] || '';

    setSaving(true);
    try {
      const payload: PartyFormPayload = {
        name: cleanName,
        username: username.trim(),
        code: cleanCode,
        city: city.trim(),
        cityCode: cleanCityCode,
        state: partyState,
        partyGroup: partyGroup.trim(),
        partySubGroup: partySubGroup.trim(),
        gstin: gstin.trim().toUpperCase(),
        contactName: contactName.trim(),
        phone:
          editingParty && !perms.canViewFullContactPhones
            ? editingParty.phone || ''
            : phone.trim(),
        portalGmail: cleanGmail,
        portalEnabled: Boolean(portalEnabled && cleanGmail),
        accountStatus,
        preferredTransport: preferredTransport.trim(),
        bookingStation: bookingStation.trim(),
        creditLimit: Math.max(0, Number(creditLimit) || 0),
        creditDays: Math.max(0, Math.floor(Number(creditDays) || 0)),
        agentId: agentId || '',
        taggedPricelistIds: combinedTaggedIds,
        defaultPricelistId: resolvedDefaultId,
      };

      if (editingParty) {
        await onUpdateParty(editingParty, payload);
      } else {
        await onCreateParty(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save party.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          {isAgentPortal ? (
            <>
              Buyer Parties mapped under your Agent → Party portfolio. Place draft order indents or open party statements directly.
            </>
          ) : perms.canManageParties ? (
            <>
              Assign each party a unique order prefix, map an optional Sales Agent, and link their{' '}
              <span className="font-mono text-slate-900">@gmail.com</span> address for
              isolated Client Portal access.
            </>
          ) : (
            <>
              Read-only party directory. Contact an Admin or Super Admin to add parties or update Client Portal Gmail links.
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search party, city, or KOL..."
              aria-label="Search parties by name, city, or 3-letter city code"
              className="arcline-input pl-8 pr-2.5 py-1.5 text-xs bg-white text-[#2D3B63] w-48"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | PartyAccountStatus)
            }
            aria-label="Filter parties by account status"
            className="arcline-input px-2.5 py-1.5 text-xs bg-white text-[#2D3B63]"
          >
            <option value="ALL">All Statuses ({parties.length})</option>
            {PARTY_ACCOUNT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st} ({parties.filter((p) => (p.accountStatus || 'Active') === st).length})
              </option>
            ))}
          </select>
          <select
            value={pricelistFilter}
            onChange={(e) =>
              setPricelistFilter(e.target.value as 'ALL' | 'TAGGED' | 'UNASSIGNED')
            }
            aria-label="Filter parties by pricelist assignment"
            className="arcline-input px-2.5 py-1.5 text-xs bg-white text-[#2D3B63]"
          >
            <option value="ALL">All Pricelists</option>
            <option value="TAGGED">Pricelist Tagged ({taggedPartyCount})</option>
            <option value="UNASSIGNED">
              Unassigned ({Math.max(0, parties.length - taggedPartyCount)})
            </option>
          </select>
          <button
            type="button"
            onClick={() => onOpenBalanceReport()}
            className="btn-secondary px-3 py-1.5 text-xs shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Balance Due Report
          </button>
          {perms.canManageParties && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="btn-secondary px-3 py-1.5 text-xs shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-[#C8102E]" />
                Import XLS / JSON
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="btn-primary px-3.5 py-1.5 text-xs shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Party
              </button>
            </>
          )}
        </div>
      </div>

      <div className="arcline-surface overflow-visible">
        {filteredParties.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#14204A]">
              {parties.length === 0
                ? 'No parties registered'
                : 'No matching buyer parties'}
            </p>
            <p className="text-xs text-[#5C6B8A]">
              {parties.length === 0
                ? 'Add your first buyer party with a unique prefix code to generate partywise sale order numbers.'
                : 'Adjust the status or pricelist filter above to view other buyer parties.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto overflow-y-visible">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] uppercase tracking-wider text-[#5C6B8A] font-medium">
                  <th className="py-3 px-4">Party Name</th>
                  <th className="py-3 px-3">Next Partywise SO / PS#</th>
                  <th className="py-3 px-3">Client Portal Gmail</th>
                  <th className="py-3 px-3">Pricelists</th>
                  <th className="py-3 px-3">Orders</th>
                  <th className="py-3 px-3">Account Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F7]">
                {filteredParties.map((party) => {
                  const partyOrders = orders.filter((o) => o.partyId === party.id);
                  const partyActivePricelists =
                    activePricelistsByPartyId.get(party.id) || [];
                  const primaryPricelist = partyActivePricelists[0] || null;
                  const extraPricelistCount = Math.max(
                    0,
                    partyActivePricelists.length - 1
                  );
                  const currentStatus: PartyAccountStatus =
                    party.accountStatus || 'Active';
                  const isMenuOpen = openStatusPartyId === party.id;
                  const isUpdating = updatingStatusPartyId === party.id;

                  const partyDisplayName = getPartyDisplayName(party);
                  return (
                    <tr key={party.id} className="hover:bg-[#F6F9FE] transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          {onOpenPartyProfile ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenPartyProfile({
                                  partyId: party.id,
                                  partyName: partyDisplayName,
                                })
                              }
                              title={`Open ${partyDisplayName} full profile`}
                              className="font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                            >
                              {partyDisplayName}
                            </button>
                          ) : (
                            <span className="font-bold font-sans text-[#14204A]">{partyDisplayName}</span>
                          )}
                          {party.username && (
                            <span className="font-mono text-[11px] font-medium text-[#A51931]">
                              @{party.username}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {party.city || '—'}
                          {party.cityCode ? ` (${party.cityCode})` : ''}
                          {party.gstin ? ` · GSTIN ${party.gstin}` : ''}
                          {party.phone
                            ? ` · ${formatContactPhoneForRole(party.phone, role)}`
                            : ''}
                          {party.preferredTransport && (
                            <span className="inline-flex items-center gap-1 text-[#2D3B63]">
                              {' '}
                              · <Truck className="w-3 h-3 inline text-[#5C6B8A]" />{' '}
                              {party.preferredTransport}
                            </span>
                          )}
                          {party.bookingStation && (
                            <span className="text-[#2D3B63]">
                              {' '}
                              · Station: {party.bookingStation}
                            </span>
                          )}
                          {!isAgentPortal && party.agentName && (
                            <span className="text-[#C8102E] font-medium">
                              {' '}
                              · Agent: {party.agentName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-blue-600">
                          {formatPartyOrderNumber(party.code, party.nextOrderSeq || 1)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {formatPartyPackingSlipNumber(
                            party.code,
                            party.nextPackingSlipSeq || 1
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {party.portalGmail ? (
                          <div>
                            <div className="font-mono text-slate-800">
                              {party.portalGmail}
                            </div>
                            <div
                              className={`text-[11px] ${
                                party.portalEnabled
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {party.portalEnabled
                                ? 'Portal access active'
                                : 'Portal access disabled'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Not linked</span>
                        )}
                      </td>
                      <td className="py-3 px-3 min-w-[180px] max-w-[240px]">
                        {primaryPricelist ? (
                          <div>
                            <div
                              className="truncate text-[#14204A] font-medium"
                              title={`${primaryPricelist.pricelistNumber} · ${primaryPricelist.name}`}
                            >
                              <span className="font-mono tabular-nums text-[#2D3B63]">
                                {primaryPricelist.pricelistNumber}
                              </span>
                              <span className="text-[#8A96B3] mx-1">·</span>
                              <span>{primaryPricelist.name}</span>
                            </div>
                            <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span className="text-[#C8102E] font-medium">
                                Primary
                              </span>
                              {extraPricelistCount > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums text-[#2D3B63]">
                                    +{extraPricelistCount} more
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                till {primaryPricelist.validUntil}
                              </span>
                            </div>
                          </div>
                        ) : perms.canManageParties ? (
                          <button
                            type="button"
                            onClick={() => openEdit(party)}
                            className="text-[11px] text-[#5C6B8A] hover:text-[#C8102E] hover:underline transition-colors"
                          >
                            Unassigned · Tag pricelist
                          </button>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => onFilterByParty(party.id)}
                          className="font-mono tabular-nums text-blue-600 hover:underline"
                        >
                          {partyOrders.length} orders
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {perms.canManageParties ? (
                          <div
                            className="relative inline-block"
                            ref={isMenuOpen ? statusMenuRef : undefined}
                          >
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() =>
                                setOpenStatusPartyId(isMenuOpen ? null : party.id)
                              }
                              aria-haspopup="menu"
                              aria-expanded={isMenuOpen}
                              className="btn-secondary px-2.5 py-1 text-xs min-w-[122px] justify-between"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${getPartyStatusDotClass(
                                    currentStatus
                                  )}`}
                                />
                                <span
                                  className={`font-medium ${getPartyStatusTextClass(
                                    currentStatus
                                  )}`}
                                >
                                  {isUpdating ? 'Updating...' : currentStatus}
                                </span>
                              </span>
                              <ChevronDown className="w-3.5 h-3.5 text-[#5C6B8A]" />
                            </button>

                            {isMenuOpen && (
                              <div
                                role="menu"
                                className="absolute left-0 mt-1.5 w-40 bg-white border border-[#D8E0EE] rounded-lg shadow-lg py-1 z-30"
                              >
                                {PARTY_ACCOUNT_STATUSES.map((option) => {
                                  const selected = option === currentStatus;
                                  return (
                                    <button
                                      key={option}
                                      type="button"
                                      role="menuitem"
                                      onClick={() =>
                                        handleQuickStatusSelect(party, option)
                                      }
                                      className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-[#F6F9FE] transition-colors ${
                                        selected ? 'bg-[#F7F9FC] font-medium' : ''
                                      }`}
                                    >
                                      <span className="inline-flex items-center gap-2">
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${getPartyStatusDotClass(
                                            option
                                          )}`}
                                        />
                                        <span className={getPartyStatusTextClass(option)}>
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
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${getPartyStatusDotClass(
                                currentStatus
                              )}`}
                            />
                            <span
                              className={`font-medium ${getPartyStatusTextClass(
                                currentStatus
                              )}`}
                            >
                              {currentStatus}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isAgentPortal && onPlaceOrderForParty && (
                            <button
                              type="button"
                              onClick={() => onPlaceOrderForParty(party.id)}
                              className="btn-primary px-2.5 py-1 text-xs"
                            >
                              <Plus className="w-3 h-3" />
                              Place Indent
                            </button>
                          )}
                          {perms.isStaff && onShareOrderLink && currentStatus === 'Active' && (
                            <button
                              type="button"
                              onClick={() => onShareOrderLink(party)}
                              title="Generate a direct no-login Sales Order link for this party"
                              className="btn-secondary px-2.5 py-1 text-xs"
                            >
                              <Link2 className="w-3 h-3 text-[#C8102E]" />
                              Share Link
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenBalanceReport(party.id)}
                            title="View Party Balance Due Statement & Excel Export"
                            className="btn-secondary px-2.5 py-1 text-xs"
                          >
                            <FileSpreadsheet className="w-3 h-3 text-emerald-600" />
                            Statement
                          </button>
                          {perms.canManageParties && (
                            <button
                              type="button"
                              onClick={() => openEdit(party)}
                              className="btn-secondary px-2.5 py-1 text-xs"
                            >
                              <Pencil className="w-3 h-3 text-[#5C6B8A]" />
                              Edit / Portal
                            </button>
                          )}
                          {perms.canDeleteParties && onDeleteParty && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteParty(party)}
                              className="btn-danger p-1.5"
                              title="Delete party (Super Admin)"
                              aria-label={`Delete ${partyDisplayName}`}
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

      {/* Add / Edit Party Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/30 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full max-w-lg bg-white h-full border-l border-[#D8E0EE] flex flex-col">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#14204A] tracking-tight">
                {editingParty ? 'Edit Party & Client Portal' : 'Add Buyer Party'}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 overflow-y-auto p-6 space-y-4 text-xs"
            >
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-[4px] text-rose-700">
                  {error}
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Party / Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!editingParty && !code) {
                      setCode(
                        e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4)
                      );
                    }
                  }}
                  placeholder="e.g. Raymond Lifestyle Ltd"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <UsernameInput
                value={username}
                onChange={setUsername}
                sourceName={name}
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
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="RYMD"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono uppercase"
                  />
                </div>
                <div className="col-span-5">
                  <label className="block font-medium text-slate-700 mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => {
                      const nextCity = e.target.value;
                      setCity(nextCity);
                      if (!cityCodeTouched) {
                        setCityCode(suggestCityCode(nextCity));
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
                    {cityCodeTouched &&
                      city.trim() &&
                      suggestCityCode(city) &&
                      normalizeCityCode(cityCode) !== suggestCityCode(city) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCityCode(suggestCityCode(city));
                            setCityCodeTouched(false);
                          }}
                          title={`Use suggested code ${suggestCityCode(city)}`}
                          className="text-[10px] font-mono text-[#C8102E] hover:underline"
                        >
                          Auto
                        </button>
                      )}
                  </div>
                  <input
                    type="text"
                    maxLength={3}
                    value={cityCode}
                    onChange={(e) => {
                      const normalized = normalizeCityCode(e.target.value);
                      setCityCode(normalized);
                      setCityCodeTouched(normalized.length > 0);
                    }}
                    placeholder="KOL"
                    aria-label="3-letter City Code"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md font-mono uppercase tracking-wider text-center"
                  />
                </div>
              </div>

              <div className="px-3 py-2 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#5C6B8A]">Display Name Preview</span>
                <span className="font-sans font-semibold text-xs text-[#14204A] truncate">
                  {formatPartyDisplayName(
                    stripCityCodeSuffix(name.trim(), cityCode),
                    cityCode
                  ) || 'PARTYNAME_CITYCODE'}
                </span>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  State <span className="text-[#C8102E]">*</span>
                </label>
                <select
                  required
                  value={partyState}
                  onChange={(e) => {
                    setPartyState(e.target.value);
                    setError(null);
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
                  groupValue={partyGroup}
                  subGroupValue={partySubGroup}
                  onChangeGroup={(next) => {
                    setPartyGroup(next);
                    setError(null);
                  }}
                  onChangeSubGroup={(next) => {
                    setPartySubGroup(next);
                    setError(null);
                  }}
                  parties={parties}
                  idPrefix="parties-modal"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
                  <input
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="27AAACR5055K1Z2"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Account Status
                  </label>
                  <select
                    value={accountStatus}
                    onChange={(e) =>
                      setAccountStatus(e.target.value as PartyAccountStatus)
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
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Buyer contact"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Phone
                    {editingParty && !perms.canViewFullContactPhones && (
                      <span className="ml-1.5 text-[10px] font-normal text-[#5C6B8A]">
                        (Super Admin only)
                      </span>
                    )}
                  </label>
                  {editingParty && !perms.canViewFullContactPhones ? (
                    <div className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-md font-mono text-slate-600 select-none">
                      {formatContactPhoneForRole(editingParty.phone, role) || '—'}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                    />
                  )}
                </div>
              </div>

              {/* Preferred Transport (Common Transport Master) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <Truck className="w-3.5 h-3.5 text-[#5C6B8A]" />
                    <span>Preferred Transport</span>
                  </label>
                  {perms.canManageParties && onCreateTransportInline && (
                    <button
                      type="button"
                      onClick={() => setShowInlineTransport((v) => !v)}
                      className="text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      {showInlineTransport ? 'Cancel' : '+ Quick add transport'}
                    </button>
                  )}
                </div>
                <select
                  value={preferredTransport}
                  onChange={(e) => {
                    if (e.target.value === '__ADD_NEW_TRANSPORT__') {
                      setShowInlineTransport(true);
                      return;
                    }
                    setPreferredTransport(e.target.value);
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
                  {perms.canManageParties && onCreateTransportInline && (
                    <option value="__ADD_NEW_TRANSPORT__">
                      + Add new transport to Master...
                    </option>
                  )}
                </select>
                <p className="text-[11px] text-[#5C6B8A]">
                  Synced with the common Transport Master. Auto-fills Transport on new Sales Orders &amp; Packing Slips (editable per order).
                </p>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Booking Station
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={bookingStation}
                    onChange={(e) => setBookingStation(e.target.value)}
                    placeholder="e.g. Mumbai Bhiwandi Hub / Kolkata Burrabazar"
                    aria-label="Booking Station"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                  <p className="text-[11px] text-[#5C6B8A] mt-1">
                    Default transport booking station / destination hub. Auto-fills on new Sales Orders &amp; Packing Slips.
                  </p>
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
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      placeholder="0 = Unlimited"
                      aria-label="Party Credit Limit"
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
                      value={creditDays}
                      onChange={(e) => setCreditDays(e.target.value)}
                      placeholder="e.g. 30, 45, 60 (0 = None)"
                      aria-label="Party Credit Days"
                      className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums"
                    />
                  </div>
                  <p className="sm:col-span-2 text-[11px] text-[#5C6B8A]">
                    Tally Credit Control: warns operators with Admin override logging when active exposure exceeds Credit Limit or orders age past Credit Days.
                  </p>
                </div>

                {showInlineTransport &&
                  perms.canManageParties &&
                  onCreateTransportInline && (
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
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveInlineTransport();
                            }
                          }}
                          placeholder="Transport Name *"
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
                          placeholder="Booking City / Hub"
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
              </div>

              {/* Assigned Sales Agent (Agent -> Party Hierarchy) */}
              {agents.length > 0 && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Assigned Sales Agent (Optional)
                  </label>
                  <select
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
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
                  <p className="text-[11px] text-[#5C6B8A] mt-1">
                    Assigning an Agent mirrors this party&apos;s orders, pricelists, packing slips, and bale movements into their Agent Portal.
                  </p>
                </div>
              )}

              {/* Client Portal Gmail Provisioning Section */}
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
                    value={portalGmail}
                    onChange={(e) => setPortalGmail(e.target.value)}
                    placeholder="buyer.account@gmail.com"
                    className="w-full px-3 py-2 bg-white border border-[#C6D2E6] rounded-[4px] font-mono"
                  />
                </div>
                <label className="flex items-center gap-2 text-[#2D3B63] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={portalEnabled}
                    onChange={(e) => setPortalEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E]"
                  />
                  <span>Enable Client Portal login for this Gmail</span>
                </label>
                <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
                  Saving updates automatically syncs party name and Gmail permissions
                  across all orders, packing slips, tickets, and tagged pricelists.
                </p>
              </div>

              {/* Pricelist Tagging Section (Currently Active Valid Only) */}
              <div className="pt-4 border-t border-[#D8E0EE] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-medium text-[#14204A]">
                    <Tag className="w-4 h-4 text-[#C8102E]" />
                    <span>Tagged Pricelists</span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                    {selectedActivePricelistIds.length} active tagged
                  </span>
                </div>
                <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
                  Tag one or more currently active, valid pricelists and mark one as{' '}
                  <span className="text-[#14204A] font-medium">Primary Default</span>{' '}
                  for Sales Order booking.
                </p>

                {activeValidPricelists.length > 4 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={pricelistSearch}
                      onChange={(e) => setPricelistSearch(e.target.value)}
                      placeholder="Filter active pricelists by number, name, or terms..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px]"
                    />
                  </div>
                )}

                {activeValidPricelists.length === 0 ? (
                  <div className="py-4 px-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#5C6B8A]">
                      No currently active, valid pricelists available to tag.
                    </span>
                    {onOpenPricelists && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          onOpenPricelists();
                        }}
                        className="btn-secondary px-2.5 py-1 text-[11px] shrink-0"
                      >
                        Open Pricelists
                      </button>
                    )}
                  </div>
                ) : filteredDrawerPricelists.length === 0 ? (
                  <div className="py-4 px-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] text-[11px] text-[#5C6B8A]">
                    No active pricelists match &ldquo;{pricelistSearch.trim()}&rdquo;.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#F1F3F7] border border-[#D8E0EE] rounded-[4px] bg-white">
                    {filteredDrawerPricelists.map((pl) => {
                      const isChecked = selectedActivePricelistIds.includes(pl.id);
                      const isPrimary =
                        isChecked &&
                        (defaultPricelistId
                          ? defaultPricelistId === pl.id
                          : selectedActivePricelistIds[0] === pl.id);
                      const effectiveStatus = getPricelistEffectiveStatus(pl);

                      return (
                        <div
                          key={pl.id}
                          className={`px-3 py-2.5 flex items-start justify-between gap-3 transition-colors ${
                            isChecked ? 'bg-[#FDF2F4]/35' : 'hover:bg-[#F4F6FA]'
                          }`}
                        >
                          <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleActivePricelist(pl.id)}
                              className="mt-0.5 rounded border-[#C6D2E6] text-[#C8102E] focus:ring-[#C8102E]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[#14204A] font-medium truncate">
                                <span className="font-mono tabular-nums text-[#2D3B63]">
                                  {pl.pricelistNumber}
                                </span>
                                <span className="text-[#8A96B3] mx-1">·</span>
                                <span>{pl.name}</span>
                              </div>
                              <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="font-mono tabular-nums">
                                  {pl.items.length}{' '}
                                  {pl.items.length === 1 ? 'quality' : 'qualities'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{pl.paymentTerms}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-mono tabular-nums ${
                                    effectiveStatus === 'Expiring Soon'
                                      ? 'text-[#C8102E] font-medium'
                                      : ''
                                  }`}
                                >
                                  Valid till {pl.validUntil}
                                </span>
                              </div>
                            </div>
                          </label>

                          {isChecked && (
                            <button
                              type="button"
                              onClick={() => handleSelectPrimaryPricelist(pl.id)}
                              className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-[2px] whitespace-nowrap transition-colors ${
                                isPrimary
                                  ? 'bg-[#FDF2F4] text-[#A51931] font-medium'
                                  : 'text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#F1F0EC]'
                              }`}
                              title={
                                isPrimary
                                  ? 'Primary Default pricelist for this party'
                                  : 'Make this the Primary Default pricelist'
                              }
                            >
                              <Star
                                className={`w-3 h-3 ${
                                  isPrimary ? 'fill-[#C8102E] text-[#C8102E]' : ''
                                }`}
                              />
                              {isPrimary ? 'Primary Default' : 'Set Primary'}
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
                    {keptLegacyPricelists.map((pl) => {
                      const statusLabel = getPricelistEffectiveStatus(pl);
                      return (
                        <div
                          key={pl.id}
                          className="flex items-center justify-between gap-2 text-[11px] text-[#5C6B8A]"
                        >
                          <span className="truncate">
                            <span className="font-mono text-[#2D3B63]">
                              {pl.pricelistNumber}
                            </span>{' '}
                            · {pl.name} ·{' '}
                            <span className="text-rose-700">{statusLabel}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveLegacyPricelist(pl.id)}
                            className="text-rose-700 hover:underline shrink-0"
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
                  {portalEnabled && portalGmail.trim()
                    ? `Active tagged pricelists will automatically appear read-only in the Client Portal for ${portalGmail.trim().toLowerCase()}.`
                    : 'Enable Client Portal Gmail above to share active tagged pricelists directly with this buyer.'}
                </p>
              </div>

              <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  {saving ? 'Saving...' : 'Save Party'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Super Admin Delete Party Confirmation */}
      {confirmDeleteParty && onDeleteParty && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="arcline-surface w-full max-w-sm p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#14204A]">
                Delete Buyer Party?
              </h3>
              <p className="text-xs text-[#44537A] leading-relaxed">
                Permanently remove <strong className="text-[#14204A]">{getPartyDisplayName(confirmDeleteParty)}</strong> ({confirmDeleteParty.code}) from the party master? Existing historical orders will retain their snapshot.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteParty(null)}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteParty;
                  setConfirmDeleteParty(null);
                  await onDeleteParty(target);
                }}
                className="btn-danger px-3.5 py-1.5 text-xs"
              >
                Delete Party
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Party Import Modal (XLS / XLSX / CSV / JSON) */}
      <MasterImportModal
        open={importOpen && perms.canManageParties}
        entity="parties"
        currency={currency}
        existingParties={parties}
        onClose={() => setImportOpen(false)}
        onConfirmImportParties={onBulkImportParties}
      />
    </div>
  );
};
