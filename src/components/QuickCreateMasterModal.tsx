import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Loader2,
  PackagePlus,
  Truck,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CatalogItemInput,
  CreateMasterRecordInput,
  CurrencyCode,
  INDIAN_STATES_AND_UTS,
  isValidIndianState,
  Party,
  UNITS,
} from '../types';
import { PartyGroupFields } from './PartyGroupFields';

export type QuickCreateMasterKind = 'item' | 'party' | 'transport';

export interface QuickCreatePartyInput {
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
  preferredTransport?: string;
  bookingStation?: string;
  creditLimit?: number;
  creditDays?: number;
}

interface QuickCreateMasterModalProps {
  kind: QuickCreateMasterKind | null;
  onChangeKind: (next: QuickCreateMasterKind) => void;
  onClose: () => void;
  currency: CurrencyCode;
  existingItems: CatalogItem[];
  existingParties: Party[];
  masterTransports: string[];
  canCreateItem: boolean;
  canCreateParty: boolean;
  canCreateTransport: boolean;
  onCreateItem: (input: CatalogItemInput) => Promise<void>;
  onCreateParty: (input: QuickCreatePartyInput) => Promise<void>;
  onCreateTransport: (input: CreateMasterRecordInput) => Promise<void>;
}

const KIND_META: Record<
  QuickCreateMasterKind,
  {
    label: string;
    title: string;
    subtitle: string;
    submitLabel: string;
  }
> = {
  item: {
    label: 'Item',
    title: 'New Catalog Item',
    subtitle: 'Register a fabric quality, SKU, unit, and default rate without leaving this page.',
    submitLabel: 'Save Item',
  },
  party: {
    label: 'Party',
    title: 'New Buyer Party',
    subtitle: 'Add a buyer party with city, contact, GSTIN, and preferred transport.',
    submitLabel: 'Save Party',
  },
  transport: {
    label: 'Transport',
    title: 'New Transport Master',
    subtitle: 'Register a transport carrier, hub city, booking route, and contact details.',
    submitLabel: 'Save Transport',
  },
};

export const QuickCreateMasterModal: React.FC<QuickCreateMasterModalProps> = ({
  kind,
  onChangeKind,
  onClose,
  currency,
  existingItems,
  existingParties,
  masterTransports,
  canCreateItem,
  canCreateParty,
  canCreateTransport,
  onCreateItem,
  onCreateParty,
  onCreateTransport,
}) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Item form fields
  const [itemName, setItemName] = useState('');
  const [itemCode, setItemCode] = useState('');
  const [itemGroup, setItemGroup] = useState('');
  const [itemUnit, setItemUnit] = useState<string>('Mtr');
  const [itemRate, setItemRate] = useState('');
  const [itemFabrics, setItemFabrics] = useState('');
  const [itemGsm, setItemGsm] = useState('');

  // Party form fields
  const [partyName, setPartyName] = useState('');
  const [partyCode, setPartyCode] = useState('');
  const [partyCity, setPartyCity] = useState('');
  const [partyState, setPartyState] = useState('');
  const [partyGroup, setPartyGroup] = useState('');
  const [partySubGroup, setPartySubGroup] = useState('');
  const [partyContact, setPartyContact] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [partyTransport, setPartyTransport] = useState('');
  const [partyStation, setPartyStation] = useState('');
  const [partyCreditLimit, setPartyCreditLimit] = useState('');
  const [partyCreditDays, setPartyCreditDays] = useState('');
  const [partyPortalEnabled, setPartyPortalEnabled] = useState(false);
  const [partyPortalGmail, setPartyPortalGmail] = useState('');

  // Transport form fields
  const [transportName, setTransportName] = useState('');
  const [transportCode, setTransportCode] = useState('');
  const [transportCity, setTransportCity] = useState('');
  const [transportRoute, setTransportRoute] = useState('');
  const [transportContact, setTransportContact] = useState('');
  const [transportPhone, setTransportPhone] = useState('');
  const [transportGstId, setTransportGstId] = useState('');
  const [transportNotes, setTransportNotes] = useState('');

  const existingGroups = useMemo(() => {
    const set = new Set<string>();
    existingItems.forEach((it) => {
      const g = (it.group || '').trim();
      if (g) set.add(g);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [existingItems]);

  const availableKinds = useMemo<QuickCreateMasterKind[]>(() => {
    const list: QuickCreateMasterKind[] = [];
    if (canCreateItem) list.push('item');
    if (canCreateParty) list.push('party');
    if (canCreateTransport) list.push('transport');
    return list;
  }, [canCreateItem, canCreateParty, canCreateTransport]);

  // Reset form fields cleanly whenever the modal opens or switches tabs
  useEffect(() => {
    if (!kind) return;
    setError(null);
    setSaving(false);
    setItemName('');
    setItemCode('');
    setItemGroup('');
    setItemUnit('Mtr');
    setItemRate('');
    setItemFabrics('');
    setItemGsm('');

    setPartyName('');
    setPartyCode('');
    setPartyCity('');
    setPartyState('');
    setPartyGroup('');
    setPartySubGroup('');
    setPartyContact('');
    setPartyPhone('');
    setPartyGstin('');
    setPartyTransport('');
    setPartyStation('');
    setPartyCreditLimit('');
    setPartyCreditDays('');
    setPartyPortalEnabled(false);
    setPartyPortalGmail('');

    setTransportName('');
    setTransportCode('');
    setTransportCity('');
    setTransportRoute('');
    setTransportContact('');
    setTransportPhone('');
    setTransportGstId('');
    setTransportNotes('');
  }, [kind]);

  // Close on Escape
  useEffect(() => {
    if (!kind) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [kind, saving, onClose]);

  if (!kind) return null;

  const meta = KIND_META[kind];
  const currencySymbol = currency === 'USD' ? '$' : '₹';

  const autoTransportCode = (() => {
    const slug = transportName
      .trim()
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6);
    return slug ? `TRN-${slug}` : '';
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !kind) return;
    setError(null);

    if (kind === 'item') {
      const cleanName = itemName.trim();
      if (!cleanName) {
        setError('Enter an Item / Quality name.');
        return;
      }
      const cleanCode = itemCode.trim().toUpperCase();
      if (
        cleanCode &&
        existingItems.some(
          (it) =>
            (it.itemCode || it.sku || '').trim().toUpperCase() === cleanCode
        )
      ) {
        setError(`Item Code "${cleanCode}" already exists in the catalog.`);
        return;
      }
      const parsedRate = itemRate.trim() === '' ? 0 : Number(itemRate);
      if (!Number.isFinite(parsedRate) || parsedRate < 0) {
        setError('Enter a valid non-negative default rate.');
        return;
      }

      setSaving(true);
      try {
        await onCreateItem({
          itemCode: cleanCode || undefined,
          sku: cleanCode || undefined,
          name: cleanName,
          displayName: cleanName,
          group: itemGroup.trim() || 'General',
          unit: itemUnit || 'Mtr',
          defaultRate: parsedRate,
          fabrics: itemFabrics.trim() || undefined,
          gsm: itemGsm.trim() || undefined,
          itemStatus: 'Active',
        });
        onClose();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to save catalog item.'
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    if (kind === 'party') {
      const cleanName = partyName.trim();
      if (!cleanName) {
        setError('Enter a Party / Buyer name.');
        return;
      }
      const cleanCode = partyCode.trim().toUpperCase();
      if (
        cleanCode &&
        existingParties.some(
          (p) => (p.code || '').trim().toUpperCase() === cleanCode
        )
      ) {
        setError(`Party Code "${cleanCode}" is already assigned to another party.`);
        return;
      }
      if (!isValidIndianState(partyState)) {
        setError('Select an Indian State / Union Territory for this party.');
        return;
      }
      const cleanPortalEmail = partyPortalGmail.trim().toLowerCase();
      if (
        partyPortalEnabled &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanPortalEmail)
      ) {
        setError('Enter a valid Client Portal Gmail address or turn off Portal access.');
        return;
      }

      setSaving(true);
      try {
        await onCreateParty({
          name: cleanName,
          code: cleanCode,
          city: partyCity.trim(),
          state: partyState,
          partyGroup: partyGroup.trim(),
          partySubGroup: partySubGroup.trim(),
          gstin: partyGstin.trim().toUpperCase(),
          contactName: partyContact.trim(),
          phone: partyPhone.trim(),
          portalGmail: cleanPortalEmail,
          portalEnabled: partyPortalEnabled,
          preferredTransport: partyTransport.trim() || undefined,
          bookingStation: partyStation.trim() || undefined,
          creditLimit: Math.max(0, Number(partyCreditLimit) || 0),
          creditDays: Math.max(0, Math.floor(Number(partyCreditDays) || 0)),
        });
        onClose();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to save buyer party.'
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    // Transport master
    const cleanName = transportName.trim();
    if (!cleanName) {
      setError('Enter a Transport company name.');
      return;
    }
    if (
      masterTransports.some(
        (t) => t.trim().toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      setError(`Transport "${cleanName}" already exists in Transport Master.`);
      return;
    }

    setSaving(true);
    try {
      await onCreateTransport({
        category: 'Transport',
        code: transportCode.trim().toUpperCase() || autoTransportCode,
        name: cleanName,
        contactPerson: transportContact.trim(),
        phone: transportPhone.trim(),
        email: '',
        department: '',
        designation: '',
        shiftOrRoute: transportRoute.trim(),
        city: transportCity.trim(),
        gstOrIdNumber: transportGstId.trim().toUpperCase(),
        status: 'Active',
        notes: transportNotes.trim(),
        portalEnabled: false,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save transport master.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[75] bg-[#1B2A5E]/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-xl max-h-[92vh] bg-white border border-[#D8E0EE] rounded-xl shadow-[0_24px_60px_-16px_rgba(20,32,74,0.28)] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#14204A] tracking-[-0.02em]">
              {meta.title}
            </h2>
            <p className="text-xs text-[#5C6B8A] mt-0.5 leading-relaxed">
              {meta.subtitle}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close quick create modal"
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Permitted Entity Switcher */}
        {availableKinds.length > 1 && (
          <div className="px-5 pt-3 pb-2 border-b border-[#E8EEF7] bg-[#F8FAFD] shrink-0">
            <div
              className="inline-flex items-center gap-1 p-1 bg-[#EDF1F8] rounded-lg"
              role="tablist"
              aria-label="Master record type"
            >
              {availableKinds.map((tabKind) => {
                const isActive = tabKind === kind;
                const Icon =
                  tabKind === 'item'
                    ? PackagePlus
                    : tabKind === 'party'
                      ? Building2
                      : Truck;
                return (
                  <button
                    key={tabKind}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    disabled={saving}
                    onClick={() => onChangeKind(tabKind)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white text-[#14204A] shadow-sm'
                        : 'text-[#5C6B8A] hover:text-[#14204A]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#C8102E]' : 'text-[#5C6B8A]'
                      }`}
                    />
                    <span>New {KIND_META[tabKind].label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Scrollable Form Body */}
        <form
          id="quick-create-master-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* NEW ITEM FORM */}
          {kind === 'item' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="qc-item-name"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Quality / Item Name <span className="text-[#C8102E]">*</span>
                </label>
                <input
                  id="qc-item-name"
                  type="text"
                  required
                  autoFocus
                  disabled={saving}
                  value={itemName}
                  onChange={(e) => {
                    setItemName(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. 60x60 Cotton Cambric White"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-item-code"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Item Code / SKU
                </label>
                <input
                  id="qc-item-code"
                  type="text"
                  disabled={saving}
                  value={itemCode}
                  onChange={(e) => {
                    setItemCode(e.target.value.toUpperCase());
                    setError(null);
                  }}
                  placeholder="Auto-generated if blank"
                  className="w-full px-3 py-2 text-sm font-mono uppercase tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:normal-case placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-item-group"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Category / Group
                </label>
                <input
                  id="qc-item-group"
                  type="text"
                  list="qc-item-groups-list"
                  disabled={saving}
                  value={itemGroup}
                  onChange={(e) => setItemGroup(e.target.value)}
                  placeholder="e.g. Shirting, Suiting, Dhoti"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
                <datalist id="qc-item-groups-list">
                  {existingGroups.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="qc-item-unit"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Primary Unit
                </label>
                <select
                  id="qc-item-unit"
                  disabled={saving}
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="qc-item-rate"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Default Rate ({currencySymbol})
                </label>
                <input
                  id="qc-item-rate"
                  type="number"
                  min="0"
                  step="0.01"
                  disabled={saving}
                  value={itemRate}
                  onChange={(e) => setItemRate(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-item-fabrics"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Fabric / Construction
                </label>
                <input
                  id="qc-item-fabrics"
                  type="text"
                  disabled={saving}
                  value={itemFabrics}
                  onChange={(e) => setItemFabrics(e.target.value)}
                  placeholder="e.g. 100% Cotton, PC Blend"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-item-gsm"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  GSM / Width
                </label>
                <input
                  id="qc-item-gsm"
                  type="text"
                  disabled={saving}
                  value={itemGsm}
                  onChange={(e) => setItemGsm(e.target.value)}
                  placeholder="e.g. 120 GSM / 58 in"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>
            </div>
          )}

          {/* NEW PARTY FORM */}
          {kind === 'party' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="qc-party-name"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Party / Buyer Name <span className="text-[#C8102E]">*</span>
                </label>
                <input
                  id="qc-party-name"
                  type="text"
                  required
                  autoFocus
                  disabled={saving}
                  value={partyName}
                  onChange={(e) => {
                    setPartyName(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. Shree Laxmi Textiles Pvt. Ltd."
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-party-code"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Party Code
                </label>
                <input
                  id="qc-party-code"
                  type="text"
                  disabled={saving}
                  value={partyCode}
                  onChange={(e) => {
                    setPartyCode(e.target.value.toUpperCase());
                    setError(null);
                  }}
                  placeholder="Auto-generated if blank"
                  className="w-full px-3 py-2 text-sm font-mono uppercase tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:normal-case placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-party-city"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  City / Market
                </label>
                <input
                  id="qc-party-city"
                  type="text"
                  disabled={saving}
                  value={partyCity}
                  onChange={(e) => setPartyCity(e.target.value)}
                  placeholder="e.g. Surat, Mumbai, Ichalkaranji"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="qc-party-state"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  State <span className="text-[#C8102E]">*</span>
                </label>
                <select
                  id="qc-party-state"
                  required
                  disabled={saving}
                  value={partyState}
                  onChange={(e) => {
                    setPartyState(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                >
                  <option value="">Select Indian State / UT...</option>
                  {INDIAN_STATES_AND_UTS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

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
                parties={existingParties}
                disabled={saving}
                idPrefix="qc-party"
              />

              <div>
                <label
                  htmlFor="qc-party-contact"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Contact Person
                </label>
                <input
                  id="qc-party-contact"
                  type="text"
                  disabled={saving}
                  value={partyContact}
                  onChange={(e) => setPartyContact(e.target.value)}
                  placeholder="Primary buyer / manager"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-party-phone"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Phone / WhatsApp
                </label>
                <input
                  id="qc-party-phone"
                  type="tel"
                  disabled={saving}
                  value={partyPhone}
                  onChange={(e) => setPartyPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-party-gstin"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  GSTIN
                </label>
                <input
                  id="qc-party-gstin"
                  type="text"
                  maxLength={15}
                  disabled={saving}
                  value={partyGstin}
                  onChange={(e) => setPartyGstin(e.target.value.toUpperCase())}
                  placeholder="24ABCDE1234F1Z5"
                  className="w-full px-3 py-2 text-sm font-mono uppercase tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:normal-case placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-party-transport"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Preferred Transport
                </label>
                <input
                  id="qc-party-transport"
                  type="text"
                  list="qc-party-transports-list"
                  disabled={saving}
                  value={partyTransport}
                  onChange={(e) => setPartyTransport(e.target.value)}
                  placeholder="Select or type transport"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
                <datalist id="qc-party-transports-list">
                  {masterTransports.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="qc-party-station"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Booking Station / Delivery Hub
                </label>
                <input
                  id="qc-party-station"
                  type="text"
                  disabled={saving}
                  value={partyStation}
                  onChange={(e) => setPartyStation(e.target.value)}
                  placeholder="e.g. Bhiwandi Naka, Ring Road Surat"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-party-credit-limit"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Credit Limit ({currency === 'USD' ? '$' : '₹'})
                </label>
                <input
                  id="qc-party-credit-limit"
                  type="number"
                  min={0}
                  step="any"
                  disabled={saving}
                  value={partyCreditLimit}
                  onChange={(e) => setPartyCreditLimit(e.target.value)}
                  placeholder="0 = Unlimited"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-party-credit-days"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Credit Period (Days)
                </label>
                <input
                  id="qc-party-credit-days"
                  type="number"
                  min={0}
                  step={1}
                  disabled={saving}
                  value={partyCreditDays}
                  onChange={(e) => setPartyCreditDays(e.target.value)}
                  placeholder="e.g. 30 or 45"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              {/* Optional Client Portal Toggle */}
              <div className="sm:col-span-2 pt-2 border-t border-[#E8EEF7] space-y-2.5">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-xs font-medium text-[#14204A]">
                    Enable Client Portal Access (Google Sign-In)
                  </span>
                  <input
                    type="checkbox"
                    disabled={saving}
                    checked={partyPortalEnabled}
                    onChange={(e) => setPartyPortalEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-[#CBD5E1] text-[#1B2A5E] focus:ring-[#1B2A5E] cursor-pointer"
                  />
                </label>
                {partyPortalEnabled && (
                  <input
                    type="email"
                    disabled={saving}
                    value={partyPortalGmail}
                    onChange={(e) => setPartyPortalGmail(e.target.value)}
                    placeholder="buyer@gmail.com"
                    className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                  />
                )}
              </div>
            </div>
          )}

          {/* NEW TRANSPORT FORM */}
          {kind === 'transport' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label
                  htmlFor="qc-transport-name"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Transport Company Name <span className="text-[#C8102E]">*</span>
                </label>
                <input
                  id="qc-transport-name"
                  type="text"
                  required
                  autoFocus
                  disabled={saving}
                  value={transportName}
                  onChange={(e) => {
                    setTransportName(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. VRL Logistics, Patel Roadways"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-transport-code"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Short Code
                </label>
                <input
                  id="qc-transport-code"
                  type="text"
                  disabled={saving}
                  value={transportCode}
                  onChange={(e) =>
                    setTransportCode(e.target.value.toUpperCase())
                  }
                  placeholder={autoTransportCode || 'Auto TRN-code if blank'}
                  className="w-full px-3 py-2 text-sm font-mono uppercase tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:normal-case placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-transport-city"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  City / Main Hub
                </label>
                <input
                  id="qc-transport-city"
                  type="text"
                  disabled={saving}
                  value={transportCity}
                  onChange={(e) => setTransportCity(e.target.value)}
                  placeholder="e.g. Surat, Ahmedabad, Bhiwandi"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="qc-transport-route"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Booking Office / Route Coverage
                </label>
                <input
                  id="qc-transport-route"
                  type="text"
                  disabled={saving}
                  value={transportRoute}
                  onChange={(e) => setTransportRoute(e.target.value)}
                  placeholder="e.g. Sahara Darwaja Booking — Gujarat & Maharashtra daily"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-transport-contact"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Booking Clerk / Contact
                </label>
                <input
                  id="qc-transport-contact"
                  type="text"
                  disabled={saving}
                  value={transportContact}
                  onChange={(e) => setTransportContact(e.target.value)}
                  placeholder="Booking counter contact"
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-transport-phone"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Phone Number
                </label>
                <input
                  id="qc-transport-phone"
                  type="tel"
                  disabled={saving}
                  value={transportPhone}
                  onChange={(e) => setTransportPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-transport-gst"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  GSTIN / Transporter ID
                </label>
                <input
                  id="qc-transport-gst"
                  type="text"
                  maxLength={20}
                  disabled={saving}
                  value={transportGstId}
                  onChange={(e) =>
                    setTransportGstId(e.target.value.toUpperCase())
                  }
                  placeholder="Optional GST / E-Way ID"
                  className="w-full px-3 py-2 text-sm font-mono uppercase tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:font-sans placeholder:normal-case placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div>
                <label
                  htmlFor="qc-transport-notes"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Remarks / Notes
                </label>
                <input
                  id="qc-transport-notes"
                  type="text"
                  disabled={saving}
                  value={transportNotes}
                  onChange={(e) => setTransportNotes(e.target.value)}
                  placeholder="Cutoff time, freight terms, etc."
                  className="w-full px-3 py-2 text-sm rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                />
              </div>
            </div>
          )}
        </form>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 border-t border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn-secondary px-4 py-2 text-xs whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="quick-create-master-form"
            disabled={saving}
            className="btn-primary px-4 py-2 text-xs whitespace-nowrap shrink-0"
          >
            {saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Saving…</span>
              </>
            ) : (
              <span>{meta.submitLabel}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
