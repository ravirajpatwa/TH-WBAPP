import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BellRing,
  Calendar,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Plus,
  Printer,
  Search,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CreatePricelistInput,
  CurrencyCode,
  formatMoney,
  formatPricelistNumber,
  getPricelistDaysRemaining,
  getPricelistEffectiveStatus,
  getPricelistStatusDotClass,
  getPricelistStatusTextClass,
  getRolePermissions,
  GlobalCounter,
  isItemBookingOnHold,
  isItemDeactivated,
  MyDayReminderDraft,
  Party,
  PAYMENT_TERMS,
  PRICELIST_STATUSES,
  Pricelist,
  PricelistEffectiveStatus,
  PricelistItem,
  PricelistStatus,
  UNITS,
  UserRole,
} from '../types';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';
import { ItemBadge } from './ItemBadge';

interface PricelistsViewProps {
  role: UserRole;
  currency: CurrencyCode;
  companyTitle: string;
  counter: GlobalCounter;
  pricelists: Pricelist[];
  parties: Party[];
  items: CatalogItem[];
  onCreatePricelist: (input: CreatePricelistInput) => Promise<Pricelist>;
  onUpdatePricelist: (
    existing: Pricelist,
    input: CreatePricelistInput
  ) => Promise<void>;
  onUpdatePricelistStatus: (
    pricelistId: string,
    status: PricelistStatus
  ) => Promise<void>;
  onDeletePricelist: (pricelistId: string) => Promise<void>;
  onPrintPricelist: (
    pricelist: Pricelist,
    action?: VoucherQuickAction
  ) => void;
  onCopyWhatsApp: (pricelist: Pricelist) => void;
  openNewSignal?: number;
  onClearOpenNewSignal?: () => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onRemindInMyDay?: (draft: MyDayReminderDraft) => void;
}

type StatusFilter = 'ALL' | PricelistEffectiveStatus;

function addDays(baseIso: string, days: number): string {
  const ms = Date.parse(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(ms)) {
    return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  }
  return new Date(ms + days * 86400000).toISOString().slice(0, 10);
}

function makeEmptyRow(sr: number): PricelistItem {
  return {
    sr,
    itemId: '',
    quality: '',
    rate: 0,
    unit: 'Mtr',
    remarks: '',
  };
}

export const PricelistsView: React.FC<PricelistsViewProps> = ({
  role,
  currency,
  companyTitle,
  counter,
  pricelists,
  parties,
  items,
  onCreatePricelist,
  onUpdatePricelist,
  onUpdatePricelistStatus,
  onDeletePricelist,
  onPrintPricelist,
  onCopyWhatsApp,
  openNewSignal,
  onClearOpenNewSignal,
  onOpenPartyProfile,
  onOpenItemProfile,
  onRemindInMyDay,
}) => {
  const perms = getRolePermissions(role);
  const today = new Date().toISOString().slice(0, 10);

  // Filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [partyFilter, setPartyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Drawer / Modal states
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingPricelist, setEditingPricelist] = useState<Pricelist | null>(
    null
  );
  const [inspectPricelist, setInspectPricelist] = useState<Pricelist | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<Pricelist | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form State
  const [formName, setFormName] = useState('');
  const [formCreatedDate, setFormCreatedDate] = useState(today);
  const [formValidUntil, setFormValidUntil] = useState(addDays(today, 30));
  const [formPaymentTerms, setFormPaymentTerms] = useState<string>(
    PAYMENT_TERMS[0]
  );
  const [formStatus, setFormStatus] = useState<PricelistStatus>('Active');
  const [formPartyIds, setFormPartyIds] = useState<string[]>([]);
  const [partySearch, setPartySearch] = useState('');
  const [formItems, setFormItems] = useState<PricelistItem[]>([
    makeEmptyRow(1),
  ]);
  const [formRemarks, setFormRemarks] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Computed metrics
  const metrics = useMemo(() => {
    let activeValid = 0;
    let expiringSoon = 0;
    let expired = 0;
    const taggedPartySet = new Set<string>();

    for (const pl of pricelists) {
      const eff = getPricelistEffectiveStatus(pl, today);
      if (eff === 'Active') activeValid += 1;
      else if (eff === 'Expiring Soon') {
        activeValid += 1;
        expiringSoon += 1;
      } else if (eff === 'Expired') {
        expired += 1;
      }
      if (eff === 'Active' || eff === 'Expiring Soon') {
        pl.partyIds.forEach((pid) => taggedPartySet.add(pid));
      }
    }

    return {
      total: pricelists.length,
      activeValid,
      expiringSoon,
      expired,
      partiesCovered: taggedPartySet.size,
    };
  }, [pricelists, today]);

  const filteredPricelists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pricelists.filter((pl) => {
      const eff = getPricelistEffectiveStatus(pl, today);
      if (statusFilter !== 'ALL' && eff !== statusFilter) return false;

      if (partyFilter === 'UNTAGGED') {
        if (pl.partyIds.length > 0) return false;
      } else if (partyFilter !== 'ALL') {
        if (!pl.partyIds.includes(partyFilter)) return false;
      }

      if (!q) return true;
      const inNumber = pl.pricelistNumber.toLowerCase().includes(q);
      const inName = pl.name.toLowerCase().includes(q);
      const inTerms = pl.paymentTerms.toLowerCase().includes(q);
      const inParties = pl.partyNames.some((n) => n.toLowerCase().includes(q));
      const inItems = pl.items.some((it) =>
        it.quality.toLowerCase().includes(q)
      );
      return inNumber || inName || inTerms || inParties || inItems;
    });
  }, [pricelists, statusFilter, partyFilter, searchQuery, today]);

  const filteredFormParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q)
    );
  }, [parties, partySearch]);

  function openNewDrawer(prefill?: Partial<CreatePricelistInput>) {
    const nowDate = new Date().toISOString().slice(0, 10);
    setEditingPricelist(null);
    setFormName(prefill?.name || '');
    setFormCreatedDate(prefill?.createdDate || nowDate);
    setFormValidUntil(prefill?.validUntil || addDays(nowDate, 30));
    setFormPaymentTerms(prefill?.paymentTerms || PAYMENT_TERMS[0]);
    setFormStatus(prefill?.status || 'Active');
    setFormPartyIds(prefill?.partyIds ? [...prefill.partyIds] : []);
    setPartySearch('');
    setFormItems(
      prefill?.items && prefill.items.length > 0
        ? prefill.items.map((row, idx) => ({ ...row, sr: idx + 1 }))
        : [
            items[0]
              ? {
                  sr: 1,
                  itemId: items[0].id,
                  quality: items[0].displayName || items[0].name,
                  rate: items[0].defaultRate || 0,
                  unit: items[0].unit || 'Mtr',
                  remarks: '',
                }
              : makeEmptyRow(1),
          ]
    );
    setFormRemarks(prefill?.remarks || '');
    setFormError(null);
    setDrawerOpen(true);
  }

  useEffect(() => {
    if (openNewSignal && openNewSignal > 0 && perms.isAdminOrAbove) {
      openNewDrawer();
      onClearOpenNewSignal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSignal, perms.isAdminOrAbove]);

  function openEditDrawer(pl: Pricelist) {
    setEditingPricelist(pl);
    setFormName(pl.name);
    setFormCreatedDate(pl.createdDate || today);
    setFormValidUntil(pl.validUntil || addDays(today, 30));
    setFormPaymentTerms(pl.paymentTerms || PAYMENT_TERMS[0]);
    setFormStatus(pl.status);
    setFormPartyIds([...pl.partyIds]);
    setPartySearch('');
    setFormItems(
      pl.items.length > 0
        ? pl.items.map((row, idx) => ({ ...row, sr: idx + 1 }))
        : [makeEmptyRow(1)]
    );
    setFormRemarks(pl.remarks || '');
    setFormError(null);
    setDrawerOpen(true);
  }

  function handleDuplicateRevision(pl: Pricelist) {
    const nowDate = new Date().toISOString().slice(0, 10);
    openNewDrawer({
      name: `${pl.name} (Revised)`,
      createdDate: nowDate,
      validUntil: addDays(nowDate, 30),
      paymentTerms: pl.paymentTerms,
      status: 'Active',
      partyIds: [...pl.partyIds],
      items: pl.items.map((it) => ({ ...it })),
      remarks: pl.remarks,
    });
  }

  function togglePartySelection(partyId: string) {
    setFormPartyIds((prev) =>
      prev.includes(partyId)
        ? prev.filter((id) => id !== partyId)
        : [...prev, partyId]
    );
  }

  const activeCatalogItems = useMemo(
    () => items.filter((it) => !isItemDeactivated(it)),
    [items]
  );

  function resolveCatalogItemForPricelistRow(
    row: Pick<PricelistItem, 'itemId' | 'quality'>
  ): CatalogItem | undefined {
    if (row.itemId) {
      const byId = items.find((it) => it.id === row.itemId);
      if (byId) return byId;
    }
    const q = (row.quality || '').trim().toLowerCase();
    if (!q) return undefined;
    return items.find(
      (it) =>
        it.name.trim().toLowerCase() === q ||
        (it.displayName || '').trim().toLowerCase() === q
    );
  }

  function handleLoadCatalogItems() {
    if (activeCatalogItems.length === 0) return;
    setFormItems((prev) => {
      const existingNonEmpty = prev.filter((r) => r.quality.trim().length > 0);
      const existingKeys = new Set(
        existingNonEmpty.map((r) => (r.itemId || r.quality).toLowerCase())
      );
      const additions: PricelistItem[] = [];
      for (const cat of activeCatalogItems) {
        const display = cat.displayName || cat.name;
        if (
          existingKeys.has(cat.id.toLowerCase()) ||
          existingKeys.has(display.toLowerCase())
        ) {
          continue;
        }
        additions.push({
          sr: existingNonEmpty.length + additions.length + 1,
          itemId: cat.id,
          quality: display,
          rate: cat.defaultRate || 0,
          unit: cat.unit || 'Mtr',
          remarks: '',
        });
      }
      const merged = [...existingNonEmpty, ...additions].slice(0, 200);
      return merged.length > 0
        ? merged.map((r, idx) => ({ ...r, sr: idx + 1 }))
        : [makeEmptyRow(1)];
    });
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('Enter a Pricelist title / name.');
      return;
    }
    if (!formCreatedDate || formCreatedDate.length < 8) {
      setFormError('Select a Date of Creation.');
      return;
    }
    if (!formValidUntil || formValidUntil.length < 8) {
      setFormError('Select a Date of Validity.');
      return;
    }
    if (formValidUntil < formCreatedDate) {
      setFormError(
        'Date of Validity cannot be earlier than the Date of Creation.'
      );
      return;
    }
    if (!formPaymentTerms.trim()) {
      setFormError('Specify Payment Terms for this pricelist.');
      return;
    }

    const validRows = formItems
      .filter((r) => r.quality.trim().length > 0)
      .map((r, idx) => ({
        sr: idx + 1,
        itemId: r.itemId || '',
        quality: r.quality.trim(),
        rate: Math.max(0, Number(r.rate) || 0),
        unit: r.unit.trim() || 'Mtr',
        remarks: r.remarks.trim(),
      }));

    if (validRows.length === 0) {
      setFormError('Add at least one Quality, Rate, and Unit row.');
      return;
    }

    const payload: CreatePricelistInput = {
      name: cleanName,
      createdDate: formCreatedDate,
      validUntil: formValidUntil,
      paymentTerms: formPaymentTerms.trim(),
      status: formStatus,
      partyIds: formPartyIds,
      items: validRows,
      remarks: formRemarks.trim(),
    };

    setSaving(true);
    try {
      if (editingPricelist) {
        await onUpdatePricelist(editingPricelist, payload);
        if (inspectPricelist?.id === editingPricelist.id) {
          setInspectPricelist(null);
        }
      } else {
        await onCreatePricelist(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save pricelist.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeletePricelist(deleteTarget.id);
      if (inspectPricelist?.id === deleteTarget.id) {
        setInspectPricelist(null);
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function handleExportCsv(targetList: Pricelist[]) {
    const headers = [
      'PricelistNo',
      'PricelistName',
      'Status',
      'DateOfCreation',
      'DateOfValidity',
      'PaymentTerms',
      'TaggedParties',
      'Sr',
      'Quality',
      'Rate',
      'Unit',
      'RowRemarks',
    ];
    const rows: string[] = [];
    for (const pl of targetList) {
      const eff = getPricelistEffectiveStatus(pl, today);
      const partiesStr =
        pl.partyNames.length > 0 ? pl.partyNames.join('; ') : 'General';
      for (const it of pl.items) {
        rows.push(
          [
            pl.pricelistNumber,
            `"${pl.name.replace(/"/g, '""')}"`,
            eff,
            pl.createdDate,
            pl.validUntil,
            `"${pl.paymentTerms.replace(/"/g, '""')}"`,
            `"${partiesStr.replace(/"/g, '""')}"`,
            it.sr,
            `"${it.quality.replace(/"/g, '""')}"`,
            it.rate,
            it.unit,
            `"${(it.remarks || '').replace(/"/g, '""')}"`,
          ].join(',')
        );
      }
    }
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${companyTitle.replace(/\s+/g, '_')}_Pricelists_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const nextPreviewNumber = formatPricelistNumber(
    counter.nextGlobalSeq,
    counter.prefix
  );

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="arcline-surface p-5 sm:p-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="font-display text-[10px] uppercase tracking-[0.15em] text-[#5C6B8A]">
              Total Pricelists
            </div>
            <div className="mt-1.5 font-display font-bold text-2xl text-[#14204A] tabular-nums">
              {metrics.total}
            </div>
            <div className="mt-0.5 text-xs text-[#5C6B8A]">
              {perms.isStaff ? 'Rate cards in register' : 'Assigned to your account'}
            </div>
          </div>

          <div className="lg:border-l lg:border-[#D8E0EE] lg:pl-6">
            <div className="font-display text-[10px] uppercase tracking-[0.15em] text-[#5C6B8A]">
              Active &amp; Valid
            </div>
            <div className="mt-1.5 font-display font-bold text-2xl text-emerald-700 tabular-nums">
              {metrics.activeValid}
            </div>
            <div className="mt-0.5 text-xs text-[#5C6B8A]">
              {metrics.expiringSoon > 0
                ? `${metrics.expiringSoon} expiring within 7 days`
                : 'Ready for order booking'}
            </div>
          </div>

          <div className="lg:border-l lg:border-[#D8E0EE] lg:pl-6">
            <div className="font-display text-[10px] uppercase tracking-[0.15em] text-[#5C6B8A]">
              Expired Rate Cards
            </div>
            <div
              className={`mt-1.5 font-display font-bold text-2xl tabular-nums ${
                metrics.expired > 0 ? 'text-rose-700' : 'text-[#14204A]'
              }`}
            >
              {metrics.expired}
            </div>
            <div className="mt-0.5 text-xs text-[#5C6B8A]">
              {metrics.expired > 0 ? 'Need renewal or revision' : 'All active lists in date'}
            </div>
          </div>

          <div className="lg:border-l lg:border-[#D8E0EE] lg:pl-6">
            <div className="font-display text-[10px] uppercase tracking-[0.15em] text-[#5C6B8A]">
              Parties Covered
            </div>
            <div className="mt-1.5 font-display font-bold text-2xl text-[#14204A] tabular-nums">
              {metrics.partiesCovered}
            </div>
            <div className="mt-0.5 text-xs text-[#5C6B8A]">
              {perms.isStaff
                ? `of ${parties.length} registered parties`
                : 'Active valid pricing'}
            </div>
          </div>
        </div>
      </div>

      {/* Main Pricelist Register Card */}
      <div className="arcline-surface">
        {/* Toolbar */}
        <div className="p-4 sm:p-5 border-b border-[#D8E0EE] flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Status Filter Segmented Bar */}
            <div className="arcline-segmented flex-wrap">
              {(
                [
                  'ALL',
                  'Active',
                  'Expiring Soon',
                  'Expired',
                  ...(perms.isStaff ? (['Draft', 'Inactive'] as const) : []),
                ] as StatusFilter[]
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`arcline-tab ${
                    statusFilter === st ? 'arcline-tab-active' : ''
                  }`}
                >
                  {st === 'ALL' ? 'All' : st}
                </button>
              ))}
            </div>

            {/* Right Actions */}
            <div className="flex items-center gap-2">
              {filteredPricelists.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleExportCsv(filteredPricelists)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5 text-[#5C6B8A]" />
                  Export CSV
                </button>
              )}
              {perms.isStaff && (
                <button
                  type="button"
                  onClick={() => openNewDrawer()}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Pricelist
                </button>
              )}
            </div>
          </div>

          {/* Search & Party Filter Row */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Pricelist #, name, quality, payment terms, or party..."
                className="arcline-input w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>

            {perms.isStaff && (
              <div className="sm:w-64 shrink-0">
                <select
                  value={partyFilter}
                  onChange={(e) => setPartyFilter(e.target.value)}
                  aria-label="Filter by tagged party"
                  className="arcline-input w-full px-3 py-2 text-xs"
                >
                  <option value="ALL">All Tagged Parties</option>
                  <option value="UNTAGGED">General / Untagged Only</option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Table */}
        {filteredPricelists.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <FileSpreadsheet className="w-8 h-8 text-[#8A96B3] mx-auto" />
            <div className="font-display text-sm font-semibold text-[#14204A]">
              {pricelists.length === 0
                ? 'No pricelists created yet'
                : 'No pricelists match the current filters'}
            </div>
            <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
              {pricelists.length === 0
                ? perms.isStaff
                  ? 'Create a Quality / Rate / Unit pricelist with validity dates and payment terms, and tag it to one or more buyer parties.'
                  : 'No active pricelists are currently tagged to your account.'
                : 'Try clearing the search query or switching status and party filters.'}
            </p>
            {pricelists.length === 0 && perms.isStaff && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => openNewDrawer()}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create First Pricelist
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D8E0EE] bg-[#F4F6FA]/60">
                  <th className="py-3 px-4 font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A] whitespace-nowrap">
                    Pricelist #
                  </th>
                  <th className="py-3 px-4 font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A]">
                    Title &amp; Qualities
                  </th>
                  <th className="py-3 px-4 font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A]">
                    Tagged Party / Parties
                  </th>
                  <th className="py-3 px-4 font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A] whitespace-nowrap">
                    Created / Validity
                  </th>
                  <th className="py-3 px-4 font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A] whitespace-nowrap">
                    Payment Terms
                  </th>
                  <th className="py-3 px-4 font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A] text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E0EE]/80">
                {filteredPricelists.map((pl) => {
                  const eff = getPricelistEffectiveStatus(pl, today);
                  const daysLeft = getPricelistDaysRemaining(
                    pl.validUntil,
                    today
                  );
                  const visibleParties = pl.partyNames.slice(0, 2);
                  const remainingParties = Math.max(
                    0,
                    pl.partyNames.length - visibleParties.length
                  );
                  const previewItems = pl.items.slice(0, 2);

                  return (
                    <tr
                      key={pl.id}
                      className="hover:bg-[#F4F6FA]/70 transition-colors align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectPricelist(pl)}
                          className="font-mono tabular-nums text-xs font-semibold text-[#14204A] hover:text-[#C8102E] transition-colors cursor-pointer"
                        >
                          {pl.pricelistNumber}
                        </button>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${getPricelistStatusDotClass(
                              eff
                            )}`}
                          />
                          <span className={getPricelistStatusTextClass(eff)}>
                            {eff}
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 min-w-[220px]">
                        <button
                          type="button"
                          onClick={() => setInspectPricelist(pl)}
                          className="text-left font-medium text-sm text-[#14204A] hover:text-[#C8102E] transition-colors cursor-pointer"
                        >
                          {pl.name}
                        </button>
                        <div className="mt-1 text-xs text-[#5C6B8A] line-clamp-1">
                          <span className="font-mono tabular-nums text-[#44537A] font-medium">
                            {pl.items.length}{' '}
                            {pl.items.length === 1 ? 'quality' : 'qualities'}
                          </span>
                          {previewItems.map((it, itIdx) => {
                            const matchedCat = resolveCatalogItemForPricelistRow(it);
                            const isHold = matchedCat ? isItemBookingOnHold(matchedCat) : false;
                            return (
                              <React.Fragment key={`${pl.id}-q-${itIdx}`}>
                                <span aria-hidden="true"> · </span>
                                {onOpenItemProfile ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenItemProfile({
                                        itemId: it.itemId,
                                        itemName: it.quality,
                                      });
                                    }}
                                    title={`Open ${it.quality} item profile`}
                                    className="font-medium text-[#2D3B63] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                  >
                                    {it.quality}
                                  </button>
                                ) : (
                                  <span>{it.quality}</span>
                                )}
                                <ItemBadge badge={matchedCat?.itemBadge} className="ml-1" />
                                <span>
                                  {' '}
                                  ({formatMoney(it.rate, currency)}/{it.unit})
                                </span>
                                {isHold && (
                                  <span className="ml-1 font-semibold text-amber-700">
                                    · On Hold
                                  </span>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 min-w-[180px]">
                        {pl.partyNames.length === 0 ? (
                          <span className="text-xs text-[#5C6B8A]">
                            General / Untagged
                          </span>
                        ) : (
                          <div className="text-xs text-[#14204A] leading-relaxed">
                            {visibleParties.map((pName, pIdx) => (
                              <React.Fragment key={`${pl.id}-p-${pIdx}`}>
                                {pIdx > 0 && <span className="text-[#5C6B8A]">, </span>}
                                {onOpenPartyProfile ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenPartyProfile({
                                        partyId: pl.partyIds[pIdx],
                                        partyName: pName,
                                      });
                                    }}
                                    title={`Open ${pName} profile`}
                                    className="font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                  >
                                    {pName}
                                  </button>
                                ) : (
                                  <span className="font-bold font-sans text-[#14204A]">{pName}</span>
                                )}
                              </React.Fragment>
                            ))}
                            {remainingParties > 0 && (
                              <span className="text-[#C8102E] font-medium ml-1">
                                +{remainingParties} more
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-xs text-[#14204A]">
                          Valid till {pl.validUntil}
                        </div>
                        <div className="mt-0.5 font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                          Created {pl.createdDate}
                          {pl.status === 'Active' && daysLeft !== null && (
                            <span
                              className={
                                daysLeft < 0
                                  ? ' text-rose-700 font-medium'
                                  : daysLeft <= 7
                                  ? ' text-[#C8102E] font-medium'
                                  : ''
                              }
                            >
                              {' '}
                              ·{' '}
                              {daysLeft < 0
                                ? `${Math.abs(daysLeft)}d ago`
                                : daysLeft === 0
                                ? 'Today'
                                : `${daysLeft}d left`}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[#2D3B63]">
                        {pl.paymentTerms}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setInspectPricelist(pl)}
                            title="Inspect Pricelist"
                            className="p-1.5 text-[#44537A] hover:text-[#14204A] hover:bg-[#1B2A5E]/[0.05] rounded-[4px] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <VoucherActionButton
                            variant="icon"
                            showWhatsApp
                            title="Print, Share, or Send Rate Card"
                            onAction={(action) => onPrintPricelist(pl, action)}
                          />
                          <button
                            type="button"
                            onClick={() => onCopyWhatsApp(pl)}
                            title="Copy Rate Card Summary for WhatsApp"
                            className="p-1.5 text-[#44537A] hover:text-[#C8102E] hover:bg-[#FDF2F4] rounded-[4px] cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          {perms.isStaff && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDuplicateRevision(pl)}
                                title="Duplicate as New Revision"
                                className="p-1.5 text-[#44537A] hover:text-[#14204A] hover:bg-[#1B2A5E]/[0.05] rounded-[4px] cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditDrawer(pl)}
                                title="Edit Pricelist"
                                className="p-1.5 text-[#44537A] hover:text-[#14204A] hover:bg-[#1B2A5E]/[0.05] rounded-[4px] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {perms.isAdminOrAbove && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(pl)}
                              title="Delete Pricelist"
                              className="p-1.5 text-[#5C6B8A] hover:text-rose-700 hover:bg-rose-50 rounded-[4px] cursor-pointer"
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

      {/* Create / Edit Pricelist Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1B2A5E]/35 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setDrawerOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitForm}
            className="w-full max-w-3xl bg-white h-full border-l border-[#D8E0EE] flex flex-col"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0 bg-[#F4F6FA]/60">
              <div>
                <h2 className="font-display text-base font-bold text-[#14204A] tracking-[-0.02em]">
                  {editingPricelist
                    ? `Edit Pricelist · ${editingPricelist.pricelistNumber}`
                    : `New Pricelist · ${nextPreviewNumber}`}
                </h2>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  Set creation &amp; validity dates, payment terms, tagged parties, and Quality / Rate / Unit pricing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-[4px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-[4px] text-xs text-rose-800">
                  {formError}
                </div>
              )}

              {/* Basic Info & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8">
                  <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A] mb-1.5">
                    Pricelist Title / Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Q4 Wholesale Cotton Rate Card — Surat Buyers"
                    className="arcline-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A] mb-1.5">
                    Status
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) =>
                      setFormStatus(e.target.value as PricelistStatus)
                    }
                    className="arcline-input w-full px-3 py-2 text-sm"
                  >
                    {PRICELIST_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A] mb-1.5">
                    Date of Creation *
                  </label>
                  <input
                    type="date"
                    required
                    value={formCreatedDate}
                    onChange={(e) => setFormCreatedDate(e.target.value)}
                    className="arcline-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="sm:col-span-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A]">
                      Date of Validity *
                    </label>
                    <div className="flex items-center gap-1 text-[10px] font-mono">
                      {[30, 60, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            setFormValidUntil(addDays(formCreatedDate, d))
                          }
                          className="px-1.5 py-0.5 text-[#44537A] hover:text-[#C8102E] hover:bg-[#FDF2F4] rounded-[2px] cursor-pointer"
                        >
                          +{d}d
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    value={formValidUntil}
                    onChange={(e) => setFormValidUntil(e.target.value)}
                    className="arcline-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A] mb-1.5">
                    Payment Terms *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    list="pricelist-payment-terms"
                    value={formPaymentTerms}
                    onChange={(e) => setFormPaymentTerms(e.target.value)}
                    placeholder="e.g. 30 Days Net"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                  <datalist id="pricelist-payment-terms">
                    {PAYMENT_TERMS.map((term) => (
                      <option key={term} value={term} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Tag Party / Parties Multi-Selector */}
              <div className="space-y-2.5 pt-2 border-t border-[#D8E0EE]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A]">
                      Tag to Party / Parties (Optional)
                    </label>
                    <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                      Leave unselected for a general rate card, or tag specific parties so rates auto-apply on their orders &amp; Client Portal.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono tabular-nums text-[#44537A]">
                      {formPartyIds.length} tagged
                    </span>
                    {parties.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setFormPartyIds(parties.map((p) => p.id))
                          }
                          className="text-[#C8102E] hover:underline cursor-pointer"
                        >
                          Select all
                        </button>
                        {formPartyIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setFormPartyIds([])}
                            className="text-[#5C6B8A] hover:text-[#14204A] hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {parties.length === 0 ? (
                  <div className="p-3 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] text-xs text-[#5C6B8A]">
                    No buyer parties registered yet. This pricelist will be saved as a General rate card.
                  </div>
                ) : (
                  <div className="border border-[#D8E0EE] rounded-[4px] overflow-hidden">
                    <div className="p-2 bg-[#F4F6FA] border-b border-[#D8E0EE] relative">
                      <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={partySearch}
                        onChange={(e) => setPartySearch(e.target.value)}
                        placeholder="Filter parties by name, code, or city..."
                        className="arcline-input w-full pl-8 pr-3 py-1.5 text-xs"
                      />
                    </div>
                    <div className="max-h-40 overflow-y-auto divide-y divide-[#D8E0EE]/60 bg-white">
                      {filteredFormParties.map((p) => {
                        const checked = formPartyIds.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => togglePartySelection(p.id)}
                            className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                              checked
                                ? 'bg-[#FDF2F4]/45 text-[#14204A]'
                                : 'hover:bg-[#F4F6FA] text-[#2D3B63]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0 ${
                                  checked
                                    ? 'bg-[#1B2A5E] border-[#1B2A5E] text-white'
                                    : 'border-[#C6D2E6] bg-white'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                              <span className="font-medium truncate">
                                {p.name}
                              </span>
                              <span className="font-mono text-[11px] text-[#5C6B8A] shrink-0">
                                {p.code}
                              </span>
                              {p.city && (
                                <span className="text-[11px] text-[#5C6B8A] truncate hidden sm:inline">
                                  · {p.city}
                                </span>
                              )}
                            </span>
                            {p.portalEnabled && p.portalGmail && (
                              <span className="text-[10px] font-mono text-emerald-700 shrink-0">
                                Portal Active
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Quality / Rate / Unit Pricing Table */}
              <div className="space-y-2.5 pt-2 border-t border-[#D8E0EE]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A]">
                      Quality · Rate · Unit Rows *
                    </span>
                    <span className="ml-2 text-xs text-[#5C6B8A] font-mono tabular-nums">
                      ({formItems.length})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {items.length > 0 && (
                      <button
                        type="button"
                        onClick={handleLoadCatalogItems}
                        className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                      >
                        + Load Catalog Items
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setFormItems((prev) => [
                          ...prev,
                          makeEmptyRow(prev.length + 1),
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#14204A] hover:text-[#C8102E] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Quality Row
                    </button>
                  </div>
                </div>

                <datalist id="pricelist-catalog-qualities">
                  {activeCatalogItems.map((it) => (
                    <option key={it.id} value={it.displayName || it.name} />
                  ))}
                </datalist>

                <div className="border border-[#D8E0EE] rounded-[4px] overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[#44537A]">
                        <th className="py-2 px-2.5 w-10 font-mono">#</th>
                        <th className="py-2 px-2.5 min-w-[200px]">Quality *</th>
                        <th className="py-2 px-2.5 w-28 text-right">
                          Rate ({currency === 'INR' ? '₹' : '$'}) *
                        </th>
                        <th className="py-2 px-2.5 w-24">Unit *</th>
                        <th className="py-2 px-2.5 min-w-[120px]">Remarks</th>
                        <th className="py-2 px-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D8E0EE]/70">
                      {formItems.map((row, idx) => (
                        <tr key={idx}>
                          <td className="p-2 px-2.5 font-mono text-[#5C6B8A] tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              list="pricelist-catalog-qualities"
                              value={row.quality}
                              onChange={(e) => {
                                const val = e.target.value;
                                const matchedCatalog = items.find(
                                  (cat) =>
                                    (cat.displayName || cat.name).toLowerCase() ===
                                    val.trim().toLowerCase()
                                );
                                setFormItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? {
                                          ...r,
                                          quality: val,
                                          itemId: matchedCatalog?.id || '',
                                          rate:
                                            matchedCatalog && r.rate === 0
                                              ? matchedCatalog.defaultRate || 0
                                              : r.rate,
                                          unit: matchedCatalog
                                            ? matchedCatalog.unit || r.unit
                                            : r.unit,
                                        }
                                      : r
                                  )
                                );
                              }}
                              placeholder="Enter or pick fabric quality"
                              className="arcline-input w-full px-2.5 py-1.5 text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={row.rate}
                              onChange={(e) => {
                                const nextRate = Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                );
                                setFormItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, rate: nextRate } : r
                                  )
                                );
                              }}
                              className="arcline-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-right"
                            />
                          </td>
                          <td className="p-1.5">
                            <select
                              value={row.unit}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, unit: val } : r
                                  )
                                );
                              }}
                              className="arcline-input w-full px-2 py-1.5 text-xs"
                            >
                              {!UNITS.includes(row.unit as (typeof UNITS)[number]) && (
                                <option value={row.unit}>{row.unit}</option>
                              )}
                              {UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              maxLength={160}
                              value={row.remarks}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, remarks: val } : r
                                  )
                                );
                              }}
                              placeholder="Optional note"
                              className="arcline-input w-full px-2.5 py-1.5 text-xs"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setFormItems((prev) =>
                                  prev.length > 1
                                    ? prev
                                        .filter((_, i) => i !== idx)
                                        .map((r, j) => ({ ...r, sr: j + 1 }))
                                    : prev
                                )
                              }
                              aria-label="Remove quality row"
                              className="p-1 text-[#8A96B3] hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Remarks */}
              <div>
                <label className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em] text-[#44537A] mb-1.5">
                  General Terms &amp; Remarks
                </label>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  placeholder="e.g. Ex-Mill rates · GST 5% extra · Packing & transport as actuals"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[#D8E0EE] bg-[#F4F6FA]/60 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-[#5C6B8A]">
                {formPartyIds.length > 0
                  ? `Tagged to ${formPartyIds.length} ${
                      formPartyIds.length === 1 ? 'party' : 'parties'
                    }`
                  : 'General rate card (untagged)'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setDrawerOpen(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary px-5 py-2 text-xs"
                >
                  {saving
                    ? 'Saving...'
                    : editingPricelist
                    ? 'Save Changes'
                    : 'Create Pricelist'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Inspect Pricelist Slide-Over */}
      {inspectPricelist && (
        <div
          className="fixed inset-0 z-50 bg-[#1B2A5E]/35 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectPricelist(null);
          }}
        >
          <div className="w-full max-w-2xl bg-white h-full border-l border-[#D8E0EE] flex flex-col">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-start justify-between gap-3 bg-[#F4F6FA]/60 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-[#C8102E]">
                    {inspectPricelist.pricelistNumber}
                  </span>
                  <span className="text-[#C6D2E6]">·</span>
                  <span
                    className={`text-xs font-medium ${getPricelistStatusTextClass(
                      getPricelistEffectiveStatus(inspectPricelist, today)
                    )}`}
                  >
                    {getPricelistEffectiveStatus(inspectPricelist, today)}
                  </span>
                </div>
                <h2 className="font-display text-lg font-bold text-[#14204A] tracking-[-0.02em] mt-0.5 truncate">
                  {inspectPricelist.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectPricelist(null)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-[4px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Key Dates & Payment Terms */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-[#D8E0EE]">
                <div>
                  <div className="font-display text-[10px] uppercase tracking-[0.14em] text-[#5C6B8A] flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    Date of Creation
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#14204A]">
                    {inspectPricelist.createdDate}
                  </div>
                </div>
                <div>
                  <div className="font-display text-[10px] uppercase tracking-[0.14em] text-[#5C6B8A] flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    Date of Validity
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#14204A]">
                    {inspectPricelist.validUntil}
                  </div>
                </div>
                <div>
                  <div className="font-display text-[10px] uppercase tracking-[0.14em] text-[#5C6B8A]">
                    Payment Terms
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#14204A]">
                    {inspectPricelist.paymentTerms}
                  </div>
                </div>
              </div>

              {/* Tagged Parties */}
              <div className="space-y-1.5">
                <div className="font-display text-[10px] uppercase tracking-[0.14em] text-[#5C6B8A] flex items-center gap-1.5">
                  <Users className="w-3 h-3" />
                  Tagged Party / Parties ({inspectPricelist.partyNames.length})
                </div>
                {inspectPricelist.partyNames.length === 0 ? (
                  <div className="text-xs text-[#5C6B8A]">
                    General Rate Card (not restricted to specific parties)
                  </div>
                ) : (
                  <div className="text-xs text-[#14204A] leading-relaxed flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    {inspectPricelist.partyNames.map((pName, pIdx) => (
                      <React.Fragment key={`insp-p-${pIdx}`}>
                        {pIdx > 0 && (
                          <span aria-hidden="true" className="text-[#8A96B3]">
                            ·
                          </span>
                        )}
                        {onOpenPartyProfile ? (
                          <button
                            type="button"
                            onClick={() => {
                              setInspectPricelist(null);
                              onOpenPartyProfile({
                                partyId: inspectPricelist.partyIds[pIdx],
                                partyName: pName,
                              });
                            }}
                            title={`Open ${pName} profile`}
                            className="font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                          >
                            {pName}
                          </button>
                        ) : (
                          <span>{pName}</span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>

              {/* Quality / Rate / Unit Table */}
              <div className="border border-[#D8E0EE] rounded-[4px] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[#44537A]">
                      <th className="py-2.5 px-3 font-mono w-10">#</th>
                      <th className="py-2.5 px-3">Quality</th>
                      <th className="py-2.5 px-3 text-right w-28">Rate</th>
                      <th className="py-2.5 px-3 w-20">Unit</th>
                      <th className="py-2.5 px-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8E0EE]/70">
                    {inspectPricelist.items
                      .filter((row) => {
                        if (perms.isStaff) return true;
                        const cat = resolveCatalogItemForPricelistRow(row);
                        return !(cat && isItemDeactivated(cat));
                      })
                      .map((row, idx) => {
                        const cat = resolveCatalogItemForPricelistRow(row);
                        const isHold = cat ? isItemBookingOnHold(cat) : false;
                        const isDeactivated = cat ? isItemDeactivated(cat) : false;
                        return (
                          <tr
                            key={idx}
                            className={isDeactivated ? 'bg-[#FAFBFD]' : undefined}
                          >
                            <td className="py-2.5 px-3 font-mono text-[#5C6B8A]">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#14204A]">
                              <div className="flex flex-wrap items-center gap-2">
                                {onOpenItemProfile ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInspectPricelist(null);
                                      onOpenItemProfile({
                                        itemId: row.itemId,
                                        itemName: row.quality,
                                      });
                                    }}
                                    title={`Open ${row.quality} item profile`}
                                    className={`font-medium hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer ${
                                      isDeactivated
                                        ? 'text-[#5C6B8A] line-through'
                                        : 'text-[#14204A]'
                                    }`}
                                  >
                                    {row.quality}
                                  </button>
                                ) : (
                                  <span
                                    className={
                                      isDeactivated
                                        ? 'text-[#5C6B8A] line-through'
                                        : undefined
                                    }
                                  >
                                    {row.quality}
                                  </span>
                                )}
                                <ItemBadge badge={cat?.itemBadge} />
                                {isHold && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 whitespace-nowrap">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    Booking on Hold
                                  </span>
                                )}
                                {isDeactivated && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 whitespace-nowrap">
                                    <Ban className="w-3 h-3 shrink-0" />
                                    Deactivated
                                  </span>
                                )}
                              </div>
                              {(isHold || isDeactivated) && cat?.statusReason && (
                                <div className="text-[11px] font-normal text-[#5C6B8A] mt-0.5">
                                  {cat.statusReason}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#14204A]">
                              {formatMoney(row.rate, currency)}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[#44537A]">
                              {row.unit}
                            </td>
                            <td className="py-2.5 px-3 text-[#5C6B8A]">
                              {row.remarks || '—'}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>

              {inspectPricelist.remarks && (
                <div className="p-3.5 bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] text-xs text-[#2D3B63]">
                  <span className="font-semibold text-[#14204A]">
                    Terms &amp; Remarks:
                  </span>{' '}
                  {inspectPricelist.remarks}
                </div>
              )}

              {/* Quick Status Toggle (Staff) */}
              {perms.isStaff && (
                <div className="pt-2 border-t border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#5C6B8A]">
                    Quick Status Switch:
                  </span>
                  <div className="arcline-segmented">
                    {PRICELIST_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={async () => {
                          await onUpdatePricelistStatus(inspectPricelist.id, st);
                          setInspectPricelist({ ...inspectPricelist, status: st });
                        }}
                        className={`arcline-tab ${
                          inspectPricelist.status === st
                            ? 'arcline-tab-active'
                            : ''
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 border-t border-[#D8E0EE] bg-[#F4F6FA]/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <VoucherActionButton
                  label="Rate Card Voucher"
                  title="Print, Share, or Send Official Rate Card"
                  variant="secondary"
                  menuAlign="left"
                  menuDirection="up"
                  showWhatsApp
                  onAction={(action) =>
                    onPrintPricelist(inspectPricelist, action)
                  }
                />
                {onRemindInMyDay && (
                  <button
                    type="button"
                    onClick={() =>
                      onRemindInMyDay({
                        title: `Follow up on Rate Card ${inspectPricelist.pricelistNumber} — ${inspectPricelist.name}`,
                        notes: `Pricelist ${inspectPricelist.pricelistNumber} · Valid till ${inspectPricelist.validUntil} · ${inspectPricelist.items.length} qualities`,
                        linkedEntityType: 'pricelist',
                        linkedEntityId: inspectPricelist.id,
                        linkedEntityLabel: `${inspectPricelist.pricelistNumber} · ${inspectPricelist.name}`,
                        sourceLabel: `Pricelist ${inspectPricelist.pricelistNumber}`,
                      })
                    }
                    title="Schedule a reminder for this Rate Card in My Day"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#14204A] border border-[#C8102E]/35 bg-[#FDF2F4]/70 hover:bg-[#FDF2F4] hover:border-[#C8102E] rounded-md whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <BellRing className="w-3.5 h-3.5 text-[#C8102E]" />
                    Remind in My Day
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onCopyWhatsApp(inspectPricelist)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#C8102E]" />
                  Copy WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => handleExportCsv([inspectPricelist])}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              </div>
              {perms.isStaff && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectPricelist;
                      setInspectPricelist(null);
                      handleDuplicateRevision(target);
                    }}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Revise
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectPricelist;
                      setInspectPricelist(null);
                      openEditDrawer(target);
                    }}
                    className="btn-primary px-4 py-1.5 text-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#1B2A5E]/40 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteTarget(null);
          }}
        >
          <div className="bg-white border border-[#D8E0EE] rounded-[4px] max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#14204A]">
              Delete Pricelist {deleteTarget.pricelistNumber}?
            </h3>
            <p className="text-xs text-[#44537A] leading-relaxed">
              This will permanently remove{' '}
              <span className="font-semibold text-[#14204A]">
                {deleteTarget.name}
              </span>{' '}
              ({deleteTarget.items.length} quality rates). Existing sales orders will not be altered.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="btn-danger px-4 py-2 text-xs"
              >
                {deleting ? 'Deleting...' : 'Delete Pricelist'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
