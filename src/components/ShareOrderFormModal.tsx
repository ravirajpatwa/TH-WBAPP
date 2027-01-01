import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  createOrderShareLinkRecord,
  deleteOrderShareLinkRecord,
  fetchOrderShareLinks,
  revokeOrderShareLinkRecord,
} from '../services/firestoreService';
import { OrderShareLinkRecord, Party, getPartyDisplayName } from '../types';

interface ShareOrderFormModalProps {
  open: boolean;
  onClose: () => void;
  parties: Party[];
  initialPartyId?: string;
}

type ExpiryPreset = '1' | '3' | '7' | '30' | 'custom';

function buildShareUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  return `${origin}/?order-link=${encodeURIComponent(token)}`;
}

function formatShortDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildWhatsAppHref(params: {
  partyName: string;
  phone?: string;
  shareUrl: string;
  expiresAtIso: string;
  noteForParty?: string;
}): string {
  const digits = (params.phone || '').replace(/\D+/g, '');
  const cleanPhone =
    digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
  const expiryLabel = formatShortDateTime(params.expiresAtIso);
  const lines = [
    `Namaste ${params.partyName},`,
    '',
    'Please submit your Sales Order fabric requirements directly using this secure Thakur Handloom link (no login required):',
    params.shareUrl,
    '',
    params.noteForParty ? `Note: ${params.noteForParty}` : '',
    `Link valid until: ${expiryLabel}`,
    '— Thakur Handloom, Gayaji (Bihar)',
  ].filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''));
  const text = encodeURIComponent(lines.join('\n'));
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

export const ShareOrderFormModal: React.FC<ShareOrderFormModalProps> = ({
  open,
  onClose,
  parties,
  initialPartyId = '',
}) => {
  const [activeTab, setActiveTab] = useState<'create' | 'manage'>('create');
  const [partySearch, setPartySearch] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>('7');
  const [customExpiryDate, setCustomExpiryDate] = useState(() => {
    const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [noteForParty, setNoteForParty] = useState('');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [justCreated, setJustCreated] = useState<OrderShareLinkRecord | null>(null);

  const [links, setLinks] = useState<OrderShareLinkRecord[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Expired' | 'Revoked'>('All');
  const [copiedId, setCopiedId] = useState<string>('');
  const [busyLinkId, setBusyLinkId] = useState<string>('');

  const activeParties = useMemo(() => {
    return [...parties]
      .filter((p) => {
        const s = (p.accountStatus || 'Active').toLowerCase();
        return s !== 'suspended' && s !== 'inactive';
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [parties]);

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return activeParties;
    return activeParties.filter((p) =>
      [p.name, p.code, p.city, p.contactName, p.phone]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [activeParties, partySearch]);

  const partyPhoneMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of parties) {
      map.set(p.id, p.phone || '');
    }
    return map;
  }, [parties]);

  const loadLinks = async () => {
    setLoadingLinks(true);
    try {
      const list = await fetchOrderShareLinks();
      setLinks(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load existing share links.'
      );
    } finally {
      setLoadingLinks(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setJustCreated(null);
    setActiveTab('create');
    if (initialPartyId) {
      setSelectedPartyId(initialPartyId);
    } else if (!selectedPartyId && activeParties.length > 0) {
      setSelectedPartyId(activeParties[0].id);
    }
    void loadLinks();
  }, [open, initialPartyId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const activeCount = useMemo(
    () => links.filter((l) => l.status === 'Active').length,
    [links]
  );

  const filteredLinks = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return links.filter((link) => {
      if (statusFilter !== 'All' && link.status !== statusFilter) return false;
      if (!q) return true;
      return [
        link.partyName,
        link.partyCode,
        link.partyCity,
        link.noteForParty,
        link.lastOrderNumber,
        link.createdByName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [links, linkSearch, statusFilter]);

  if (!open) return null;

  const handleCopy = async (text: string, idKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      setTimeout(() => setCopiedId((prev) => (prev === idKey ? '' : prev)), 2200);
    } catch {
      setErrorMsg('Clipboard copy was blocked by the browser. Please copy the link manually.');
    }
  };

  const handleGenerateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!selectedPartyId) {
      setErrorMsg('Please select a party first.');
      return;
    }

    let expiresInDays: number | undefined;
    let expiresAtIso: string | undefined;

    if (expiryPreset === 'custom') {
      if (!customExpiryDate) {
        setErrorMsg('Please choose a valid custom expiry date.');
        return;
      }
      // Set expiry to end of chosen local day (23:59:59)
      const endOfDay = new Date(`${customExpiryDate}T23:59:59`);
      if (Number.isNaN(endOfDay.getTime()) || endOfDay.getTime() <= Date.now()) {
        setErrorMsg('Custom expiry date must be today or in the future.');
        return;
      }
      expiresAtIso = endOfDay.toISOString();
    } else {
      expiresInDays = Number(expiryPreset);
    }

    setCreating(true);
    try {
      const created = await createOrderShareLinkRecord({
        partyId: selectedPartyId,
        expiresInDays,
        expiresAtIso,
        noteForParty: noteForParty.trim(),
      });
      setJustCreated(created);
      setLinks((prev) => [created, ...prev]);
      setNoteForParty('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate share link.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (linkId: string) => {
    setBusyLinkId(linkId);
    setErrorMsg('');
    try {
      const updated = await revokeOrderShareLinkRecord(linkId);
      setLinks((prev) => prev.map((l) => (l.id === linkId ? updated : l)));
      if (justCreated?.id === linkId) {
        setJustCreated(updated);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to revoke link.');
    } finally {
      setBusyLinkId('');
    }
  };

  const handleDelete = async (linkId: string) => {
    setBusyLinkId(linkId);
    setErrorMsg('');
    try {
      await deleteOrderShareLinkRecord(linkId);
      setLinks((prev) => prev.filter((l) => l.id !== linkId));
      if (justCreated?.id === linkId) {
        setJustCreated(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete link.');
    } finally {
      setBusyLinkId('');
    }
  };

  const minCustomDate = new Date().toISOString().slice(0, 10);
  const maxCustomDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B132B]/55 backdrop-blur-[2px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-order-form-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white border border-[#D8E0EE] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="h-1 w-full bg-gradient-to-r from-[#14204A] via-[#1B2A5E] to-[#C8102E]" />

        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#E5ECF7] flex items-start justify-between gap-3 bg-[#FAFBFD]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#14204A] text-white flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="share-order-form-title"
                className="text-base font-bold text-[#14204A] leading-tight"
              >
                Share Direct Sales Order Link
              </h2>
              <p className="text-xs text-[#5C6B8A] mt-0.5">
                Send a party-locked requirement form link — no login required, rates
                hidden, saved as Draft Sales Order.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EEF2FA] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 border-b border-[#E5ECF7] flex items-center gap-4 bg-white">
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'create'
                ? 'border-[#C8102E] text-[#14204A]'
                : 'border-transparent text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            Generate New Link
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('manage');
              void loadLinks();
            }}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'manage'
                ? 'border-[#C8102E] text-[#14204A]'
                : 'border-transparent text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            <span>Active & Past Links</span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#EEF2FA] text-[#14204A] tabular-nums">
              {activeCount} active
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#A50D26]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTab === 'create' ? (
            <>
              <form onSubmit={handleGenerateLink} className="space-y-4">
                {/* Party Selector */}
                <div>
                  <label className="block text-xs font-semibold text-[#14204A] mb-1.5">
                    Select Buyer Party *
                  </label>
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={partySearch}
                      onChange={(e) => setPartySearch(e.target.value)}
                      placeholder="Filter parties by name, code, or city..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-[#F8FAFE] border border-[#D8E0EE] rounded-lg text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:bg-white focus:border-[#1B2A5E]"
                    />
                  </div>
                  <select
                    value={selectedPartyId}
                    onChange={(e) => setSelectedPartyId(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] font-medium focus:outline-none focus:border-[#1B2A5E] focus:ring-2 focus:ring-[#1B2A5E]/15"
                  >
                    <option value="">Choose an active party...</option>
                    {filteredParties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {getPartyDisplayName(p)}
                        {p.code ? ` (${p.code})` : ''}
                        {p.city ? ` — ${p.city}` : ''}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 text-[11px] text-[#5C6B8A]">
                    All {activeParties.length} active parties are supported — no buyer
                    Gmail account required.
                  </div>
                </div>

                {/* Expiry Presets */}
                <div>
                  <label className="block text-xs font-semibold text-[#14204A] mb-1.5">
                    Link Expiry
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {(
                      [
                        { id: '1', label: '24 Hours' },
                        { id: '3', label: '3 Days' },
                        { id: '7', label: '7 Days' },
                        { id: '30', label: '30 Days' },
                        { id: 'custom', label: 'Custom Date' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExpiryPreset(opt.id)}
                        className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                          expiryPreset === opt.id
                            ? 'bg-[#14204A] border-[#14204A] text-white'
                            : 'bg-white border-[#D8E0EE] text-[#334155] hover:border-[#1B2A5E]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {expiryPreset === 'custom' && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#5C6B8A]" />
                      <input
                        type="date"
                        min={minCustomDate}
                        max={maxCustomDate}
                        value={customExpiryDate}
                        onChange={(e) => setCustomExpiryDate(e.target.value)}
                        className="px-3 py-1.5 text-xs bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                      />
                      <span className="text-[11px] text-[#5C6B8A]">
                        Expires at 11:59 PM on selected date (max 90 days)
                      </span>
                    </div>
                  )}
                </div>

                {/* Optional Note for Party */}
                <div>
                  <label className="block text-xs font-semibold text-[#14204A] mb-1">
                    Note for Party{' '}
                    <span className="font-normal text-[#64748B]">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={noteForParty}
                    onChange={(e) => setNoteForParty(e.target.value)}
                    maxLength={300}
                    placeholder="e.g., Please feed your festive dispatch requirements by Friday"
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-[#CBD6EC] rounded-lg text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:border-[#1B2A5E]"
                  />
                </div>

                {/* Safeguard strip */}
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#F7F9FD] border border-[#E2E8F4] text-[11px] text-[#4B5B7A]">
                  <ShieldCheck className="w-4 h-4 text-[#1B2A5E] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-[#14204A]">Built-in Controls:</strong>{' '}
                    Rates & totals remain hidden from the buyer. Submissions arrive
                    instantly as <strong className="text-[#14204A]">Draft Sales Orders</strong>{' '}
                    with catalog + custom rows, and you can revoke any link in one click.
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={creating || !selectedPartyId}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C8102E] hover:bg-[#A60D26] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    {creating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Generating Link...
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4" />
                        Generate Shareable Link
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Newly Generated Link Ready Box */}
              {justCreated && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/45 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                        Share Link Ready · {justCreated.partyName}
                      </div>
                      <div className="text-[11px] text-[#4B5B7A] mt-0.5">
                        Valid until {formatShortDateTime(justCreated.expiresAt)}
                      </div>
                    </div>
                    {justCreated.status === 'Active' && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(justCreated.id)}
                        disabled={busyLinkId === justCreated.id}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C8102E] hover:bg-rose-100/70 px-2.5 py-1 rounded-lg transition-colors"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={buildShareUrl(justCreated.token)}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-white border border-emerald-200 rounded-lg text-[#14204A]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(buildShareUrl(justCreated.token), justCreated.id)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14204A] hover:bg-[#1B2A5E] text-white text-xs font-semibold shrink-0 transition-colors"
                    >
                      {copiedId === justCreated.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={buildWhatsAppHref({
                        partyName: justCreated.partyName,
                        phone: partyPhoneMap.get(justCreated.partyId),
                        shareUrl: buildShareUrl(justCreated.token),
                        expiresAtIso: justCreated.expiresAt,
                        noteForParty: justCreated.noteForParty,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Share on WhatsApp
                    </a>
                    <a
                      href={buildShareUrl(justCreated.token)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD6EC] bg-white hover:bg-[#F7F9FD] text-[#14204A] text-xs font-semibold transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Preview Buyer Form
                    </a>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Manage Links Tab */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={linkSearch}
                    onChange={(e) => setLinkSearch(e.target.value)}
                    placeholder="Search links by party, code, or draft ref..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-[#F8FAFE] border border-[#D8E0EE] rounded-lg text-[#14204A] focus:outline-none focus:bg-white focus:border-[#1B2A5E]"
                  />
                </div>
                <div className="flex items-center gap-1 bg-[#F5F7FB] p-1 rounded-lg border border-[#E2E8F4]">
                  {(['All', 'Active', 'Expired', 'Revoked'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                        statusFilter === st
                          ? 'bg-white text-[#14204A] shadow-xs'
                          : 'text-[#5C6B8A] hover:text-[#14204A]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {loadingLinks ? (
                <div className="py-10 text-center text-xs text-[#5C6B8A] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading shared links...
                </div>
              ) : filteredLinks.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#5C6B8A] border border-dashed border-[#D8E0EE] rounded-xl">
                  No shared links match this filter yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredLinks.map((link) => {
                    const url = buildShareUrl(link.token);
                    const isBusy = busyLinkId === link.id;
                    const statusStyles =
                      link.status === 'Active'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : link.status === 'Revoked'
                          ? 'bg-rose-50 text-[#A50D26] border-rose-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200';

                    return (
                      <div
                        key={link.id}
                        className="rounded-xl border border-[#DCE3F1] bg-white p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold text-[#14204A] truncate">
                                {link.partyName}
                              </span>
                              {link.partyCode && (
                                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EEF2FA] text-[#14204A]">
                                  {link.partyCode}
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${statusStyles}`}
                              >
                                {link.status}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5C6B8A]">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                Expires {formatShortDateTime(link.expiresAt)}
                              </span>
                              <span className="tabular-nums">
                                {link.submissionCount}{' '}
                                {link.submissionCount === 1
                                  ? 'order submitted'
                                  : 'orders submitted'}
                                {link.lastOrderNumber ? ` (${link.lastOrderNumber})` : ''}
                              </span>
                            </div>
                            {link.noteForParty && (
                              <div className="mt-1 text-[11px] text-[#4B5B7A] italic truncate">
                                “{link.noteForParty}”
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {link.status === 'Active' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(url, link.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#CBD6EC] bg-white hover:bg-[#F7F9FD] text-[#14204A] text-[11px] font-semibold transition-colors"
                                  title="Copy share link"
                                >
                                  {copiedId === link.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  <span>{copiedId === link.id ? 'Copied' : 'Copy'}</span>
                                </button>
                                <a
                                  href={buildWhatsAppHref({
                                    partyName: link.partyName,
                                    phone: partyPhoneMap.get(link.partyId),
                                    shareUrl: url,
                                    expiresAtIso: link.expiresAt,
                                    noteForParty: link.noteForParty,
                                  })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-semibold transition-colors"
                                  title="Share via WhatsApp"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">WhatsApp</span>
                                </a>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRevoke(link.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[#C8102E] text-[11px] font-semibold transition-colors disabled:opacity-50"
                                  title="Revoke link immediately"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Revoke</span>
                                </button>
                              </>
                            )}
                            {link.status !== 'Active' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(link.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8E0EE] text-[#5C6B8A] hover:text-[#C8102E] hover:border-rose-200 text-[11px] font-semibold transition-colors disabled:opacity-50"
                                title="Remove link record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
