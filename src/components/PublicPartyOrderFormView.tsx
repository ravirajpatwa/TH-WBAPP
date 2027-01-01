import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  FilePlus2,
  Loader2,
  MessageSquare,
  Package,
  Plus,
  Search,
  Send,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  fetchPublicOrderLinkContext,
  fetchPublicTawkIntegrationSettings,
  submitPublicOrderRequirement,
} from '../services/firestoreService';
import {
  addDaysIso,
  calcWholeBalesFromQty,
  DEFAULT_SUB_QUALITY,
  DEFAULT_TRANSPORT_MODE,
  getItemBaleSizeForMode,
  getLocalIsoDate,
  getSubQualityOptions,
  isTawkIntegrationConfigured,
  PublicOrderLinkCatalogItem,
  PublicOrderLinkContext,
  PublicOrderRequirementLineInput,
  PublicOrderSubmissionResponse,
  PublicTawkIntegrationSettings,
  TRANSPORT_MODES,
  TransportMode,
  UNITS,
} from '../types';
import {
  openTawkSupportWithContext,
  TawkWidgetController,
} from './TawkWidgetController';

interface PublicPartyOrderFormViewProps {
  token: string;
}

interface FormRowState {
  rowKey: string;
  kind: 'catalog' | 'custom';
  itemId: string;
  itemName: string;
  subQuality: string;
  shade: string;
  unit: string;
  orderedQty: string;
  bales: string;
  remarks: string;
}

function makeRowKey(): string {
  return `row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyCatalogRow(): FormRowState {
  return {
    rowKey: makeRowKey(),
    kind: 'catalog',
    itemId: '',
    itemName: '',
    subQuality: '',
    shade: 'Natural',
    unit: 'PAIRS',
    orderedQty: '',
    bales: '',
    remarks: '',
  };
}

function createEmptyCustomRow(): FormRowState {
  return {
    rowKey: makeRowKey(),
    kind: 'custom',
    itemId: '',
    itemName: '',
    subQuality: '',
    shade: 'Natural',
    unit: 'PAIRS',
    orderedQty: '',
    bales: '',
    remarks: '',
  };
}

function formatExpiryDisplay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface CatalogSearchPickerProps {
  items: PublicOrderLinkCatalogItem[];
  selectedItemId: string;
  onSelect: (item: PublicOrderLinkCatalogItem) => void;
}

const CatalogSearchPicker: React.FC<CatalogSearchPickerProps> = ({
  items,
  selectedItemId,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 45);
    return items
      .filter((it) => {
        const hay = [
          it.displayName,
          it.name,
          it.itemCode,
          it.sku,
          it.group,
          it.category,
          it.fabrics,
          it.gsm,
          it.itemBadge,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 45);
  }, [items, query]);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setTimeout(() => inputRef.current?.focus(), 20);
        }}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs sm:text-sm rounded-lg border transition-colors ${
          selectedItem
            ? 'bg-white border-[#CBD6EC] text-[#14204A]'
            : 'bg-[#F8FAFE] border-[#CBD6EC] text-[#5C6B8A]'
        } hover:border-[#1B2A5E] focus:outline-none focus:ring-2 focus:ring-[#1B2A5E]/15`}
      >
        <span className="truncate">
          {selectedItem ? (
            <span className="flex items-center gap-2 truncate">
              <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#EEF2FA] text-[#14204A] shrink-0">
                {selectedItem.itemCode || selectedItem.sku}
              </span>
              <span className="font-semibold text-[#14204A] truncate">
                {selectedItem.displayName || selectedItem.name}
              </span>
            </span>
          ) : (
            'Select fabric / quality from catalog...'
          )}
        </span>
        <ChevronDown className="w-4 h-4 text-[#5C6B8A] shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-40 bg-white border border-[#CBD6EC] rounded-xl shadow-xl overflow-hidden">
          <div className="p-2 border-b border-[#E5ECF7] bg-[#F8FAFE]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by quality name, code, fabric, or GSM..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D8E0EE] rounded-lg text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:border-[#1B2A5E]"
              />
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-[#F0F4FA]">
            {filtered.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-[#64748B]">
                No matching catalog items. Use{' '}
                <span className="font-semibold text-[#14204A]">
                  + Add Custom Requirement
                </span>{' '}
                for unlisted qualities.
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = item.id === selectedItemId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-left transition-colors flex items-start justify-between gap-2 ${
                      isSelected ? 'bg-[#EEF3FC]' : 'hover:bg-[#F7F9FD]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EEF2FA] text-[#14204A]">
                          {item.itemCode || item.sku}
                        </span>
                        <span className="text-xs font-semibold text-[#14204A] truncate">
                          {item.displayName || item.name}
                        </span>
                        {item.itemBadge && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80">
                            {item.itemBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#5C6B8A] mt-0.5 truncate">
                        {[item.group || item.category, item.fabrics, item.gsm]
                          .filter(Boolean)
                          .join(' · ') || 'Handloom Quality'}
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-[#5C6B8A] uppercase tracking-wide shrink-0 mt-0.5">
                      {item.unit}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const PublicPartyOrderFormView: React.FC<PublicPartyOrderFormViewProps> = ({
  token,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ code: string; message: string } | null>(null);
  const [context, setContext] = useState<PublicOrderLinkContext | null>(null);

  const [rows, setRows] = useState<FormRowState[]>([createEmptyCatalogRow()]);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [poRef, setPoRef] = useState('');
  const [dueDate, setDueDate] = useState(() => addDaysIso(getLocalIsoDate(), 10));
  const [priority, setPriority] = useState<'Normal' | 'Urgent'>('Normal');
  const [transportMode, setTransportMode] = useState<TransportMode>(DEFAULT_TRANSPORT_MODE);
  const [transport, setTransport] = useState('');
  const [bookingStation, setBookingStation] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedResult, setSubmittedResult] =
    useState<PublicOrderSubmissionResponse | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [tawkConfig, setTawkConfig] = useState<PublicTawkIntegrationSettings | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicTawkIntegrationSettings().then((cfg) => {
      if (active) setTawkConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const isTawkPublicLive = Boolean(
    tawkConfig &&
      isTawkIntegrationConfigured(tawkConfig) &&
      tawkConfig.enablePublicOrderForm
  );

  const tawkVisitor = useMemo(
    () => ({
      name: (contactName || context?.party.displayName || '').trim(),
      role: 'Buyer Party (Public Order Link)',
      partyName: context?.party.displayName || '',
      city: context?.party.city || '',
      tags: ['public-order-form'],
    }),
    [contactName, context?.party.displayName, context?.party.city]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    fetchPublicOrderLinkContext(token)
      .then((ctx) => {
        if (!active) return;
        setContext(ctx);
        setContactName(ctx.party.contactName || '');
        setTransport(ctx.party.preferredTransport || '');
        setBookingStation(ctx.party.bookingStation || ctx.party.city || '');
        setLoading(false);
      })
      .catch((err: Error & { code?: string }) => {
        if (!active) return;
        setLoadError({
          code: err.code || 'INVALID',
          message:
            err.message ||
            'This sales order link is invalid, expired, or has been revoked.',
        });
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const catalogById = useMemo(() => {
    const map = new Map<string, PublicOrderLinkCatalogItem>();
    for (const item of context?.catalogItems || []) {
      map.set(item.id, item);
    }
    return map;
  }, [context]);

  const updateRow = (rowKey: string, patch: Partial<FormRowState>) => {
    setRows((prev) =>
      prev.map((row) => (row.rowKey === rowKey ? { ...row, ...patch } : row))
    );
  };

  const handleSelectCatalogItem = (
    rowKey: string,
    item: PublicOrderLinkCatalogItem
  ) => {
    const subOpts = item.subQualities.length > 0 ? getSubQualityOptions(item.subQualities) : [];
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        const qtyNum = Number(row.orderedQty) || 0;
        const baleSize = getItemBaleSizeForMode(item, transportMode);
        const suggestedBales =
          qtyNum > 0 && baleSize > 0
            ? calcWholeBalesFromQty(qtyNum, baleSize)
            : undefined;
        return {
          ...row,
          itemId: item.id,
          itemName: item.displayName || item.name,
          unit: item.unit || 'PAIRS',
          subQuality: subOpts.length > 0 ? subOpts[0] : '',
          bales:
            row.bales || !suggestedBales ? row.bales : String(suggestedBales),
        };
      })
    );
  };

  const removeRow = (rowKey: string) => {
    setRows((prev) => {
      const next = prev.filter((r) => r.rowKey !== rowKey);
      return next.length > 0 ? next : [createEmptyCatalogRow()];
    });
  };

  const addCatalogRow = () => {
    setRows((prev) => [...prev, createEmptyCatalogRow()]);
  };

  const addCustomRow = () => {
    setRows((prev) => [...prev, createEmptyCustomRow()]);
  };

  const qtySummaryByUnit = useMemo(() => {
    const totals = new Map<string, number>();
    let validRows = 0;
    let customRows = 0;
    for (const r of rows) {
      const qty = Number(r.orderedQty);
      const hasIdentity =
        r.kind === 'catalog' ? Boolean(r.itemId) : Boolean(r.itemName.trim());
      if (hasIdentity && Number.isFinite(qty) && qty > 0) {
        validRows += 1;
        if (r.kind === 'custom') customRows += 1;
        const u = (r.unit || 'PAIRS').trim();
        totals.set(u, Math.round(((totals.get(u) || 0) + qty) * 100) / 100);
      }
    }
    return {
      validRows,
      customRows,
      unitPairs: Array.from(totals.entries()),
    };
  }, [rows]);

  const handleResetForAnotherOrder = () => {
    setSubmittedResult(null);
    setRows([createEmptyCatalogRow()]);
    setPoRef('');
    setNotes('');
    setPriority('Normal');
    setDueDate(addDaysIso(getLocalIsoDate(), 10));
    setSubmitError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const payloadLines: PublicOrderRequirementLineInput[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const qty = Number(r.orderedQty);
      if (r.kind === 'catalog') {
        if (!r.itemId) {
          setSubmitError(
            `Row #${i + 1}: Please select an item from the catalog or remove the empty row.`
          );
          return;
        }
      } else if (!r.itemName.trim()) {
        setSubmitError(
          `Row #${i + 1}: Please enter a fabric / requirement description.`
        );
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        setSubmitError(`Row #${i + 1}: Please enter a quantity greater than 0.`);
        return;
      }

      const balesNum = Number(r.bales);
      payloadLines.push({
        kind: r.kind,
        ...(r.kind === 'catalog' ? { itemId: r.itemId } : {}),
        itemName: r.itemName.trim(),
        ...(r.subQuality.trim() ? { subQuality: r.subQuality.trim() } : {}),
        shade: r.shade.trim() || 'Natural',
        unit: r.unit.trim() || 'PAIRS',
        orderedQty: qty,
        ...(Number.isFinite(balesNum) && balesNum > 0 ? { bales: balesNum } : {}),
        ...(r.remarks.trim() ? { remarks: r.remarks.trim() } : {}),
      });
    }

    if (payloadLines.length === 0) {
      setSubmitError('Please add at least one item requirement before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPublicOrderRequirement(token, {
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        poRef: poRef.trim(),
        dueDate,
        priority,
        transport: transport.trim(),
        transportMode,
        bookingStation: bookingStation.trim(),
        notes: notes.trim(),
        lineItems: payloadLines,
      });
      setSubmittedResult(res);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your requirement right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // Loading State
  // =========================================================================
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-md bg-white border border-[#D8E0EE] rounded-2xl p-8 text-center shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-[#14204A] text-white flex items-center justify-center mx-auto mb-4">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
          <h1 className="text-base font-bold text-[#14204A]">
            Loading Sales Order Form
          </h1>
          <p className="text-xs text-[#5C6B8A] mt-1.5">
            Verifying your secure party requirement link with Thakur Handloom...
          </p>
        </div>
      </div>
    );
  }

  // =========================================================================
  // Invalid / Expired / Revoked Link State
  // =========================================================================
  if (loadError || !context) {
    const isRevoked = loadError?.code === 'REVOKED';
    const isExpired = loadError?.code === 'EXPIRED';
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white border border-[#D8E0EE] rounded-2xl overflow-hidden shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#14204A] via-[#1B2A5E] to-[#C8102E]" />
          <div className="p-7 text-center">
            <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 text-[#C8102E] flex items-center justify-center mx-auto mb-4">
              {isRevoked ? (
                <ShieldOff className="w-6 h-6" />
              ) : isExpired ? (
                <Clock className="w-6 h-6" />
              ) : (
                <AlertCircle className="w-6 h-6" />
              )}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5C6B8A]">
              Thakur Handloom · Gayaji, Bihar
            </div>
            <h1 className="text-lg font-bold text-[#14204A] mt-1">
              {isRevoked
                ? 'Order Link Revoked'
                : isExpired
                  ? 'Order Link Expired'
                  : 'Order Link Unavailable'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4B5B7A] mt-2 leading-relaxed">
              {loadError?.message ||
                'This sales order link is no longer active. Please contact Thakur Handloom for a fresh link.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // Submission Confirmation State
  // =========================================================================
  if (submittedResult) {
    const copyRef = async () => {
      try {
        await navigator.clipboard.writeText(submittedResult.globalOrderNumber);
        setCopiedRef(true);
        setTimeout(() => setCopiedRef(false), 2000);
      } catch {
        // Ignore clipboard errors in restricted browsers
      }
    };

    return (
      <div className="min-h-screen bg-[#F5F7FB] py-8 px-4">
        <TawkWidgetController
          config={tawkConfig}
          activeSurface="public_order_form"
          visitor={tawkVisitor}
        />
        <div className="max-w-2xl mx-auto bg-white border border-[#D8E0EE] rounded-2xl overflow-hidden shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#14204A] via-[#1B2A5E] to-[#C8102E]" />

          <div className="p-6 sm:p-8 border-b border-[#E5ECF7] bg-[#FAFBFD]">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-700">
                  Requirement Received · Draft Sales Order
                </div>
                <h1 className="text-xl font-bold text-[#14204A] mt-0.5">
                  Thank you, {submittedResult.partyName}
                </h1>
                <p className="text-xs sm:text-sm text-[#4B5B7A] mt-1">
                  Your order requirements have been saved as a{' '}
                  <span className="font-semibold text-[#14204A]">Draft Sales Order</span>.
                  Our sales desk at Thakur Handloom will review rates and dispatch schedules
                  before confirming your order.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white border border-[#D8E0EE] rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                  Draft Ref #
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono text-sm font-bold text-[#14204A]">
                    {submittedResult.globalOrderNumber}
                  </span>
                  <button
                    type="button"
                    onClick={copyRef}
                    title="Copy reference"
                    className="p-1 rounded hover:bg-[#EEF2FA] text-[#5C6B8A]"
                  >
                    {copiedRef ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="bg-white border border-[#D8E0EE] rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                  Party Ref
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#14204A]">
                  {submittedResult.partyOrderNumber}
                </div>
              </div>
              <div className="bg-white border border-[#D8E0EE] rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                  Order Date
                </div>
                <div className="mt-0.5 text-sm font-semibold text-[#14204A] tabular-nums">
                  {submittedResult.orderDate}
                </div>
              </div>
              <div className="bg-white border border-[#D8E0EE] rounded-xl px-3.5 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                  Total Lines
                </div>
                <div className="mt-0.5 text-sm font-bold text-[#14204A] tabular-nums">
                  {submittedResult.totalLines} items
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8">
            <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[#5C6B8A] mb-3">
              Submitted Requirements Summary
            </h2>
            <div className="border border-[#D8E0EE] rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F9FD] border-b border-[#D8E0EE] text-[#4B5B7A]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">#</th>
                    <th className="py-2.5 px-3 font-semibold">Quality / Requirement</th>
                    <th className="py-2.5 px-3 font-semibold">Shade</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Quantity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2FA]">
                  {submittedResult.lineSummary.map((line, idx) => (
                    <tr key={`${line.itemName}-${idx}`} className="bg-white">
                      <td className="py-2.5 px-3 text-[#64748B] tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-[#14204A]">
                          {line.itemName}
                          {line.isCustom && (
                            <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              Custom
                            </span>
                          )}
                        </div>
                        {(line.subQuality || line.remarks) && (
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                            {[line.subQuality, line.remarks].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#334155]">{line.shade}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[#14204A] tabular-nums whitespace-nowrap">
                        {line.orderedQty.toLocaleString('en-IN')} {line.unit}
                        {line.bales ? (
                          <div className="text-[10px] font-normal text-[#5C6B8A]">
                            {line.bales} Bales
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#5C6B8A]">
                Need to send another batch of requirements?
              </div>
              <button
                type="button"
                onClick={handleResetForAnotherOrder}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14204A] text-white text-xs font-semibold hover:bg-[#1B2A5E] transition-colors"
              >
                <FilePlus2 className="w-4 h-4" />
                Submit Another Requirement
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // Main Direct Requirement Form
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#F5F7FB] pb-16">
      {/* Top Branded Header */}
      <header className="bg-white border-b border-[#D8E0EE] sticky top-0 z-30">
        <div className="h-1 w-full bg-gradient-to-r from-[#14204A] via-[#1B2A5E] to-[#C8102E]" />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#14204A] text-white flex items-center justify-center font-bold text-sm tracking-tight shrink-0">
              TH
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-[#14204A] leading-tight truncate">
                Thakur Handloom
              </div>
              <div className="text-[11px] text-[#5C6B8A]">
                Gayaji, Bihar · Direct Party Requirement Form
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isTawkPublicLive && (
              <button
                type="button"
                onClick={() =>
                  openTawkSupportWithContext({
                    entityType: 'order_form',
                    reference: context.party.code || context.party.displayName,
                    partyName: context.party.displayName,
                    status: 'Public Order Form',
                    summary: `Direct Sales Order Form for ${context.party.displayName}`,
                  })
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#1B2A5E] hover:bg-[#14204A] rounded-lg px-3 py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#FF8A9D]" />
                <span>Live Support</span>
              </button>
            )}
            <div className="flex items-center gap-2 text-[11px] text-[#4B5B7A] bg-[#F7F9FD] border border-[#D8E0EE] rounded-lg px-3 py-1.5">
              <Clock className="w-3.5 h-3.5 text-[#1B2A5E] shrink-0" />
              <span>Valid until {formatExpiryDisplay(context.expiresAt)}</span>
            </div>
          </div>
        </div>
      </header>

      <TawkWidgetController
        config={tawkConfig}
        activeSurface="public_order_form"
        visitor={tawkVisitor}
      />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-5">
        {/* Locked Party Identity Card */}
        <section className="bg-white border border-[#D8E0EE] rounded-2xl p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1B2A5E]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#C8102E]" />
                Verified Party Order Link
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#14204A] mt-1">
                {context.party.displayName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5C6B8A] mt-1">
                {context.party.code && (
                  <span>
                    Party Code:{' '}
                    <strong className="font-mono text-[#14204A]">
                      {context.party.code}
                    </strong>
                  </span>
                )}
                {context.party.city && (
                  <span>
                    City: <strong className="text-[#14204A]">{context.party.city}</strong>
                  </span>
                )}
              </div>
            </div>

            <div className="text-xs text-[#4B5B7A] bg-[#F7F9FD] border border-[#E2E8F4] rounded-xl px-3.5 py-2.5 max-w-xs">
              Enter your fabric qualities and quantities below. Your submission is
              saved directly as a <strong className="text-[#14204A]">Draft Sales Order</strong>{' '}
              for our sales team to confirm.
            </div>
          </div>

          {context.noteForParty && (
            <div className="mt-4 px-4 py-3 rounded-xl bg-[#F4F7FC] border-l-4 border-[#14204A] text-xs sm:text-sm text-[#1E2E5C]">
              <span className="font-semibold text-[#14204A] mr-1.5">
                Note from Thakur Handloom:
              </span>
              {context.noteForParty}
            </div>
          )}
        </section>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Requirement Lines Card */}
          <section className="bg-white border border-[#D8E0EE] rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-[#E5ECF7] flex flex-wrap items-center justify-between gap-3 bg-[#FAFBFD]">
              <div>
                <h2 className="text-sm font-bold text-[#14204A] flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#C8102E]" />
                  Item & Fabric Requirements
                </h2>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  Pick from our active catalog or add custom free-text requirements.
                </p>
              </div>
              <div className="text-xs font-semibold text-[#14204A] tabular-nums">
                {rows.length} {rows.length === 1 ? 'Row' : 'Rows'}
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {rows.map((row, idx) => {
                const catalogItem =
                  row.kind === 'catalog' && row.itemId
                    ? catalogById.get(row.itemId) || null
                    : null;
                const subQualityOptions =
                  catalogItem && catalogItem.subQualities.length > 0
                    ? getSubQualityOptions(catalogItem.subQualities)
                    : [];
                const baleSize = catalogItem
                  ? getItemBaleSizeForMode(catalogItem, transportMode)
                  : 0;
                const qtyNum = Number(row.orderedQty) || 0;
                const autoBaleHint =
                  baleSize > 0 && qtyNum > 0
                    ? calcWholeBalesFromQty(qtyNum, baleSize)
                    : undefined;

                return (
                  <div
                    key={row.rowKey}
                    className={`rounded-xl border p-4 transition-colors ${
                      row.kind === 'custom'
                        ? 'border-amber-300/90 bg-amber-50/25'
                        : 'border-[#DCE3F1] bg-[#FCFDFE]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-[#14204A] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-[#14204A]">
                          {row.kind === 'custom'
                            ? 'Custom / Free-Text Requirement'
                            : 'Catalog Quality'}
                        </span>
                        {row.kind === 'custom' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                            <Sparkles className="w-3 h-3" />
                            Custom
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => removeRow(row.rowKey)}
                        className="inline-flex items-center gap-1 text-xs text-[#64748B] hover:text-[#C8102E] px-2 py-1 rounded-md hover:bg-rose-50 transition-colors"
                        title="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Remove</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      {/* Item Picker or Custom Description */}
                      <div className="sm:col-span-6">
                        <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                          {row.kind === 'custom'
                            ? 'Fabric / Requirement Description *'
                            : 'Select Catalog Item *'}
                        </label>
                        {row.kind === 'catalog' ? (
                          <CatalogSearchPicker
                            items={context.catalogItems}
                            selectedItemId={row.itemId}
                            onSelect={(item) =>
                              handleSelectCatalogItem(row.rowKey, item)
                            }
                          />
                        ) : (
                          <input
                            type="text"
                            value={row.itemName}
                            onChange={(e) =>
                              updateRow(row.rowKey, { itemName: e.target.value })
                            }
                            placeholder="e.g., 60x60 Pure Cotton Handloom Check — Special Border"
                            maxLength={140}
                            className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                          />
                        )}
                      </div>

                      {/* Sub-Quality (when catalog item has variants) OR Shade */}
                      {subQualityOptions.length > 0 ? (
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                            Sub-Quality / Design
                          </label>
                          <select
                            value={row.subQuality || DEFAULT_SUB_QUALITY}
                            onChange={(e) =>
                              updateRow(row.rowKey, { subQuality: e.target.value })
                            }
                            className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                          >
                            {subQualityOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}

                      {/* Shade / Color */}
                      <div
                        className={
                          subQualityOptions.length > 0 ? 'sm:col-span-3' : 'sm:col-span-6'
                        }
                      >
                        <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                          Shade / Color
                        </label>
                        <input
                          type="text"
                          value={row.shade}
                          onChange={(e) =>
                            updateRow(row.rowKey, { shade: e.target.value })
                          }
                          placeholder="Natural, Ivory, Maroon, Assorted..."
                          maxLength={60}
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:border-[#1B2A5E]"
                        />
                      </div>

                      {/* Quantity */}
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                          Quantity *
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0.01"
                          step="any"
                          value={row.orderedQty}
                          onChange={(e) =>
                            updateRow(row.rowKey, { orderedQty: e.target.value })
                          }
                          placeholder="0"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] font-semibold tabular-nums focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                        />
                      </div>

                      {/* Unit */}
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                          Unit
                        </label>
                        <select
                          value={row.unit}
                          onChange={(e) =>
                            updateRow(row.rowKey, { unit: e.target.value })
                          }
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                        >
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Optional Bales */}
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                          Bales{' '}
                          <span className="font-normal text-[#8A96AE]">(opt)</span>
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={row.bales}
                          onChange={(e) =>
                            updateRow(row.rowKey, { bales: e.target.value })
                          }
                          placeholder={autoBaleHint ? `~${autoBaleHint}` : '0'}
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] tabular-nums focus:outline-none focus:border-[#1B2A5E]"
                        />
                      </div>

                      {/* Line Remarks */}
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                          Item Remarks / Spec{' '}
                          <span className="font-normal text-[#8A96AE]">(opt)</span>
                        </label>
                        <input
                          type="text"
                          value={row.remarks}
                          onChange={(e) =>
                            updateRow(row.rowKey, { remarks: e.target.value })
                          }
                          placeholder="Packing preference, cut length, border..."
                          maxLength={180}
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:border-[#1B2A5E]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Add Row Buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={addCatalogRow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#14204A] text-[#14204A] bg-white hover:bg-[#EEF2FA] text-xs font-semibold transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Catalog Item
                </button>
                <button
                  type="button"
                  onClick={addCustomRow}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-400 text-amber-900 bg-amber-50 hover:bg-amber-100 text-xs font-semibold transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Add Custom / Unlisted Requirement
                </button>
              </div>
            </div>

            {/* Live Quantity-Only Summary Strip */}
            <div className="px-5 py-3 bg-[#F7F9FD] border-t border-[#E5ECF7] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#4B5B7A]">
                Ready items:{' '}
                <strong className="text-[#14204A] tabular-nums">
                  {qtySummaryByUnit.validRows}
                </strong>
                {qtySummaryByUnit.customRows > 0 && (
                  <span className="ml-1.5 text-amber-800">
                    ({qtySummaryByUnit.customRows} custom)
                  </span>
                )}
              </div>
              <div className="font-semibold text-[#14204A] tabular-nums">
                {qtySummaryByUnit.unitPairs.length > 0
                  ? qtySummaryByUnit.unitPairs
                      .map(([u, total]) => `${total.toLocaleString('en-IN')} ${u}`)
                      .join(' · ')
                  : 'Enter quantities above'}
              </div>
            </div>
          </section>

          {/* Dispatch, Reference & Contact Details */}
          <section className="bg-white border border-[#D8E0EE] rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-[#E5ECF7] bg-[#FAFBFD]">
              <h2 className="text-sm font-bold text-[#14204A] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#1B2A5E]" />
                Delivery, Transport & Contact Details
              </h2>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                  Your Name / Buyer Contact
                </label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Who is submitting this order?"
                  maxLength={80}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                  Mobile / WhatsApp Number
                </label>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Optional contact number for follow-up"
                  maxLength={30}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                  Party PO / Reference No.
                </label>
                <input
                  type="text"
                  value={poRef}
                  onChange={(e) => setPoRef(e.target.value)}
                  placeholder="Optional internal PO or slip reference"
                  maxLength={60}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                    Required By Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                    Urgency
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value === 'Urgent' ? 'Urgent' : 'Normal')
                    }
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgent">Urgent Dispatch</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                  Transport Mode
                </label>
                <select
                  value={transportMode}
                  onChange={(e) => setTransportMode(e.target.value as TransportMode)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                >
                  {TRANSPORT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                  Preferred Transport / Carrier
                </label>
                <input
                  type="text"
                  list="public-order-transports"
                  value={transport}
                  onChange={(e) => setTransport(e.target.value)}
                  placeholder="Transport company name"
                  maxLength={100}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                />
                <datalist id="public-order-transports">
                  {context.transports.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                  Booking Station / Destination
                </label>
                <input
                  type="text"
                  value={bookingStation}
                  onChange={(e) => setBookingStation(e.target.value)}
                  placeholder="Destination station / city"
                  maxLength={100}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#4B5B7A] mb-1">
                  General Instructions / Packing Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={450}
                  placeholder="Any special packing, bale marking, split-dispatch, or shade notes..."
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>
            </div>
          </section>

          {submitError && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-[#A50D26]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Submit Footer */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white border border-[#D8E0EE] rounded-2xl p-4 sm:p-5 shadow-xs">
            <div className="text-xs text-[#5C6B8A]">
              Submitting sends a{' '}
              <strong className="text-[#14204A]">Draft Sales Order</strong> directly to
              the Thakur Handloom office. No login required.
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#C8102E] hover:bg-[#A60D26] disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-colors shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Submitting Requirement...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Submit Requirement
                </>
              )}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
};
