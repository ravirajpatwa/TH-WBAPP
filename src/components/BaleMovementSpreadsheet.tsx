import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  BALE_GODOWN_PRESETS,
  BALE_MOVEMENT_STATUSES,
  BaleMovement,
  BaleMovementStatus,
  CreateBaleMovementInput,
  getBaleMovementStatusDotClass,
  getPartyDisplayName,
  normalizeBaleMovementStatus,
  Party,
} from '../types';
import { sanitizeSpreadsheetCell } from '../services/auditService';

type SheetColKey =
  | 'movementDate'
  | 'baleNumber'
  | 'partyName'
  | 'quality'
  | 'godown'
  | 'transport'
  | 'status';

interface RowDraft {
  movementDate: string;
  baleNumber: string;
  partyName: string;
  quality: string;
  godown: string;
  transport: string;
  status: BaleMovementStatus;
}

interface BaleMovementSpreadsheetProps {
  movements: BaleMovement[];
  allMovements: BaleMovement[];
  parties: Party[];
  knownQualities: string[];
  allTransports: string[];
  allGodowns: string[];
  canManage: boolean;
  canDelete: boolean;
  todayIso: string;
  suggestedNextBaleNumber: string;
  onCreateMovement: (input: CreateBaleMovementInput) => Promise<void>;
  onUpdateMovement: (
    movement: BaleMovement,
    input: CreateBaleMovementInput
  ) => Promise<void>;
  onDeleteMovement: (movement: BaleMovement) => Promise<void>;
  onOpenFullEdit: (movement: BaleMovement) => void;
}

const SHEET_COLUMNS: Array<{
  key: SheetColKey;
  label: string;
  widthClass: string;
}> = [
  { key: 'movementDate', label: '1. Date', widthClass: 'min-w-[134px] w-[134px]' },
  { key: 'baleNumber', label: '2. Bale No.', widthClass: 'min-w-[122px] w-[126px]' },
  { key: 'partyName', label: '3. Party Name', widthClass: 'min-w-[200px]' },
  { key: 'quality', label: '4. Quality', widthClass: 'min-w-[190px]' },
  { key: 'godown', label: '5. Godown', widthClass: 'min-w-[124px] w-[130px]' },
  { key: 'transport', label: '6. Transport', widthClass: 'min-w-[168px]' },
  { key: 'status', label: '7. Status', widthClass: 'min-w-[144px] w-[148px]' },
];

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
}

function movementToDraft(m: BaleMovement): RowDraft {
  return {
    movementDate: m.movementDate || '',
    baleNumber: m.baleNumber || '',
    partyName: m.partyName || '',
    quality: m.quality || '',
    godown: m.godown || '',
    transport: m.transport || '',
    status: normalizeBaleMovementStatus(m.status),
  };
}

function matchPartyByInput(rawName: string, parties: Party[]): Party | null {
  const needle = rawName.trim().toLowerCase();
  if (!needle) return null;
  return (
    parties.find((p) => getPartyDisplayName(p).toLowerCase() === needle) ||
    parties.find((p) => p.name.trim().toLowerCase() === needle) ||
    null
  );
}

export const BaleMovementSpreadsheet: React.FC<BaleMovementSpreadsheetProps> = ({
  movements,
  allMovements,
  parties,
  knownQualities,
  allTransports,
  allGodowns,
  canManage,
  canDelete,
  todayIso,
  suggestedNextBaleNumber,
  onCreateMovement,
  onUpdateMovement,
  onDeleteMovement,
  onOpenFullEdit,
}) => {
  const [sortKey, setSortKey] = useState<SheetColKey>('movementDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Local edits keyed by movement.id while a row is being edited
  const [rowDrafts, setRowDrafts] = useState<Record<string, RowDraft>>({});
  const [savingRowIds, setSavingRowIds] = useState<Record<string, boolean>>({});
  const [savedRowIds, setSavedRowIds] = useState<Record<string, boolean>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Pinned Quick-Add Row state
  const [newRow, setNewRow] = useState<RowDraft>({
    movementDate: todayIso,
    baleNumber: suggestedNextBaleNumber,
    partyName: '',
    quality: '',
    godown: BALE_GODOWN_PRESETS[0],
    transport: '',
    status: 'In Godown',
  });
  const [newRowSaving, setNewRowSaving] = useState(false);
  const [newRowError, setNewRowError] = useState<string | null>(null);
  const newRowBaleRef = useRef<HTMLInputElement | null>(null);
  const newRowPartyRef = useRef<HTMLInputElement | null>(null);

  // Keep auto-suggested next Bale No. synced when the quick-add row hasn't been manually typed
  const lastSuggestedRef = useRef(suggestedNextBaleNumber);
  useEffect(() => {
    setNewRow((prev) => {
      if (!prev.baleNumber || prev.baleNumber === lastSuggestedRef.current) {
        return { ...prev, baleNumber: suggestedNextBaleNumber };
      }
      return prev;
    });
    lastSuggestedRef.current = suggestedNextBaleNumber;
  }, [suggestedNextBaleNumber]);

  const sortedMovements = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...movements].sort((a, b) => {
      const av =
        sortKey === 'status'
          ? normalizeBaleMovementStatus(a.status)
          : String(a[sortKey] || '');
      const bv =
        sortKey === 'status'
          ? normalizeBaleMovementStatus(b.status)
          : String(b[sortKey] || '');
      const cmp = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) return cmp * dir;
      return a.baleNumber.localeCompare(b.baleNumber, undefined, { numeric: true }) * dir;
    });
  }, [movements, sortKey, sortDir]);

  const partyOptions = useMemo(() => {
    const set = new Set<string>();
    parties.forEach((p) => {
      if (p.accountStatus !== 'Inactive') {
        set.add(getPartyDisplayName(p));
      }
    });
    allMovements.forEach((m) => {
      if (m.partyName?.trim()) set.add(m.partyName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [parties, allMovements]);

  const godownOptions = useMemo(() => {
    const set = new Set<string>([...BALE_GODOWN_PRESETS]);
    allGodowns.forEach((g) => g.trim() && set.add(g.trim()));
    return Array.from(set);
  }, [allGodowns]);

  function toggleSort(col: SheetColKey) {
    if (sortKey === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col);
      setSortDir(col === 'movementDate' ? 'desc' : 'asc');
    }
  }

  function getDraftForRow(m: BaleMovement): RowDraft {
    return rowDrafts[m.id] || movementToDraft(m);
  }

  function updateDraftField<K extends keyof RowDraft>(
    m: BaleMovement,
    field: K,
    value: RowDraft[K]
  ) {
    setRowErrors((prev) => {
      if (!prev[m.id]) return prev;
      const next = { ...prev };
      delete next[m.id];
      return next;
    });
    setRowDrafts((prev) => ({
      ...prev,
      [m.id]: {
        ...(prev[m.id] || movementToDraft(m)),
        [field]: value,
      },
    }));
  }

  function revertRowDraft(rowId: string) {
    setRowDrafts((prev) => {
      if (!prev[rowId]) return prev;
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
    setRowErrors((prev) => {
      if (!prev[rowId]) return prev;
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
  }

  async function commitRowDraft(
    movement: BaleMovement,
    overrideDraft?: RowDraft
  ): Promise<boolean> {
    const draft = overrideDraft || rowDrafts[movement.id];
    if (!draft) return true;

    const baseline = movementToDraft(movement);
    const trimmed: RowDraft = {
      movementDate: draft.movementDate.trim() || baseline.movementDate || todayIso,
      baleNumber: draft.baleNumber.trim(),
      partyName: draft.partyName.trim(),
      quality: draft.quality.trim(),
      godown: draft.godown.trim(),
      transport: draft.transport.trim(),
      status: normalizeBaleMovementStatus(draft.status),
    };

    // Skip no-op writes
    if (
      trimmed.movementDate === baseline.movementDate &&
      trimmed.baleNumber === baseline.baleNumber &&
      trimmed.partyName === baseline.partyName &&
      trimmed.quality === baseline.quality &&
      trimmed.godown === baseline.godown &&
      trimmed.transport === baseline.transport &&
      trimmed.status === baseline.status
    ) {
      revertRowDraft(movement.id);
      return true;
    }

    if (!trimmed.baleNumber) {
      setRowErrors((prev) => ({ ...prev, [movement.id]: 'Bale No. is required.' }));
      return false;
    }
    if (!trimmed.quality) {
      setRowErrors((prev) => ({ ...prev, [movement.id]: 'Quality is required.' }));
      return false;
    }

    const matchedParty =
      matchPartyByInput(trimmed.partyName, parties) ||
      (trimmed.partyName === baseline.partyName && movement.partyId
        ? parties.find((p) => p.id === movement.partyId) || null
        : null);

    setSavingRowIds((prev) => ({ ...prev, [movement.id]: true }));
    setRowErrors((prev) => {
      const next = { ...prev };
      delete next[movement.id];
      return next;
    });

    try {
      await onUpdateMovement(movement, {
        baleNumber: trimmed.baleNumber,
        movementDate: trimmed.movementDate,
        movementTime: movement.movementTime || '',
        quality: trimmed.quality,
        godown: trimmed.godown,
        transport: trimmed.transport,
        lrNumber: movement.lrNumber || '',
        lrDate: movement.lrDate || '',
        carrier: movement.carrier || '',
        supervisor: movement.supervisor || '',
        invoiceNumber: movement.invoiceNumber || '',
        packingSlipId: movement.packingSlipId || '',
        packingSlipNumber: movement.packingSlipNumber || '',
        orderId: movement.orderId || '',
        orderNumber: movement.orderNumber || '',
        party: matchedParty,
        partyName: matchedParty ? getPartyDisplayName(matchedParty) : trimmed.partyName,
        status: trimmed.status,
        remarks: movement.remarks || '',
      });

      revertRowDraft(movement.id);
      setSavedRowIds((prev) => ({ ...prev, [movement.id]: true }));
      window.setTimeout(() => {
        setSavedRowIds((prev) => {
          const next = { ...prev };
          delete next[movement.id];
          return next;
        });
      }, 1400);
      return true;
    } catch (err) {
      setRowErrors((prev) => ({
        ...prev,
        [movement.id]:
          err instanceof Error ? err.message : 'Could not save cell edit.',
      }));
      return false;
    } finally {
      setSavingRowIds((prev) => {
        const next = { ...prev };
        delete next[movement.id];
        return next;
      });
    }
  }

  function focusCellBelow(rowIndex: number, colKey: SheetColKey) {
    const nextRow = sortedMovements[rowIndex + 1];
    const targetId = nextRow
      ? `sheet-cell-${nextRow.id}-${colKey}`
      : `sheet-cell-new-${colKey}`;
    window.setTimeout(() => {
      const el = document.getElementById(targetId) as
        | HTMLInputElement
        | HTMLSelectElement
        | null;
      if (el) {
        el.focus();
        if ('select' in el && el.type === 'text') {
          el.select();
        }
      }
    }, 10);
  }

  function handleCellKeyDown(
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    movement: BaleMovement,
    rowIndex: number,
    colKey: SheetColKey
  ) {
    if (e.key === 'Escape') {
      e.preventDefault();
      revertRowDraft(movement.id);
      e.currentTarget.blur();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void commitRowDraft(movement).then((ok) => {
        if (ok) focusCellBelow(rowIndex, colKey);
      });
    }
  }

  async function handleCreateQuickRow(e?: React.FormEvent) {
    e?.preventDefault();
    if (!canManage || newRowSaving) return;

    const baleNo = newRow.baleNumber.trim();
    const quality = newRow.quality.trim();
    if (!baleNo) {
      setNewRowError('Enter a Bale No. before adding the row.');
      newRowBaleRef.current?.focus();
      return;
    }
    if (!quality) {
      setNewRowError('Enter a Quality before adding the row.');
      document.getElementById('sheet-cell-new-quality')?.focus();
      return;
    }

    const matchedParty = matchPartyByInput(newRow.partyName, parties);
    setNewRowSaving(true);
    setNewRowError(null);
    try {
      await onCreateMovement({
        baleNumber: baleNo,
        movementDate: newRow.movementDate.trim() || todayIso,
        movementTime: getCurrentTimeHHMM(),
        quality,
        godown: newRow.godown.trim(),
        transport: newRow.transport.trim(),
        lrNumber: '',
        lrDate: '',
        carrier: '',
        supervisor: '',
        invoiceNumber: '',
        packingSlipId: '',
        packingSlipNumber: '',
        orderId: '',
        orderNumber: '',
        party: matchedParty,
        partyName: matchedParty
          ? getPartyDisplayName(matchedParty)
          : newRow.partyName.trim(),
        status: normalizeBaleMovementStatus(newRow.status),
        remarks: '',
      });

      // Keep Date & Godown sticky for rapid sequential logging; advance Bale No.
      setNewRow((prev) => ({
        movementDate: prev.movementDate || todayIso,
        baleNumber: '',
        partyName: '',
        quality: '',
        godown: prev.godown || BALE_GODOWN_PRESETS[0],
        transport: '',
        status: 'In Godown',
      }));
      window.setTimeout(() => {
        newRowPartyRef.current?.focus();
      }, 30);
    } catch (err) {
      setNewRowError(
        err instanceof Error ? err.message : 'Failed to add bale movement row.'
      );
    } finally {
      setNewRowSaving(false);
    }
  }

  function handleDuplicateIntoNewRow(m: BaleMovement) {
    setNewRow({
      movementDate: m.movementDate || todayIso,
      baleNumber: suggestedNextBaleNumber,
      partyName: m.partyName || '',
      quality: m.quality || '',
      godown: m.godown || BALE_GODOWN_PRESETS[0],
      transport: m.transport || '',
      status: 'In Godown',
    });
    setNewRowError(null);
    window.setTimeout(() => {
      newRowBaleRef.current?.focus();
      newRowBaleRef.current?.select();
    }, 20);
  }

  function buildExportRows() {
    return sortedMovements.map((m) => ({
      Date: sanitizeSpreadsheetCell(m.movementDate || ''),
      'Bale No.': sanitizeSpreadsheetCell(m.baleNumber || ''),
      'Party Name': sanitizeSpreadsheetCell(m.partyName || ''),
      Quality: sanitizeSpreadsheetCell(m.quality || ''),
      Godown: sanitizeSpreadsheetCell(m.godown || ''),
      Transport: sanitizeSpreadsheetCell(m.transport || ''),
      Status: sanitizeSpreadsheetCell(normalizeBaleMovementStatus(m.status)),
    }));
  }

  function handleExportExcel() {
    const rows = buildExportRows();
    const ws = XLSX.utils.json_to_sheet(rows, {
      header: [
        'Date',
        'Bale No.',
        'Party Name',
        'Quality',
        'Godown',
        'Transport',
        'Status',
      ],
    });
    ws['!cols'] = [
      { wch: 13 },
      { wch: 14 },
      { wch: 28 },
      { wch: 26 },
      { wch: 14 },
      { wch: 22 },
      { wch: 15 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bale Log Movement');
    XLSX.writeFile(wb, `bale-log-movement-${todayIso}.xlsx`);
  }

  function handleExportCsv() {
    const headers = [
      'Date',
      'Bale No.',
      'Party Name',
      'Quality',
      'Godown',
      'Transport',
      'Status',
    ];
    const rows = buildExportRows();
    const escapeCsv = (val: string) => {
      const s = String(val ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      headers.map(escapeCsv).join(','),
      ...rows.map((r) =>
        headers.map((h) => escapeCsv(r[h as keyof typeof r])).join(',')
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bale-log-movement-${todayIso}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-2.5">
      {/* Compact Sheet Utility Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#596273]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#141923]">
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#B81D38]" aria-hidden="true" />
            <span>
              <strong className="font-mono tabular-nums">{sortedMovements.length}</strong>{' '}
              row{sortedMovements.length === 1 ? '' : 's'}
            </span>
          </span>
          {canManage ? (
            <span className="hidden sm:inline">
              Click any cell to edit · <kbd className="font-mono text-[11px] text-[#141923]">Tab</kbd> across ·{' '}
              <kbd className="font-mono text-[11px] text-[#141923]">Enter</kbd> to save &amp; move down ·{' '}
              <kbd className="font-mono text-[11px] text-[#141923]">Esc</kbd> to cancel
            </span>
          ) : (
            <span>Read-only sheet view</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {canManage && (
            <button
              type="button"
              onClick={() => {
                newRowBaleRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'nearest',
                });
                newRowPartyRef.current?.focus();
              }}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-[6px] border border-[#141923]/12 bg-white hover:bg-[#F7F8FA] text-[12px] font-medium text-[#141923] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#B81D38]" aria-hidden="true" />
              <span>Jump to New Row</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={sortedMovements.length === 0}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-[6px] border border-[#141923]/12 bg-white hover:bg-[#F7F8FA] disabled:opacity-40 text-[12px] font-medium text-[#141923] cursor-pointer transition-colors duration-150 active:scale-[0.97]"
          >
            <Download className="w-3.5 h-3.5 text-[#596273]" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={sortedMovements.length === 0}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-[6px] border border-[#141923]/12 bg-white hover:bg-[#F7F8FA] disabled:opacity-40 text-[12px] font-medium text-[#141923] cursor-pointer transition-colors duration-150 active:scale-[0.97]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#B81D38]" aria-hidden="true" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Shared Datalists for Fast Keyboard Autocomplete */}
      <datalist id="sheet-bale-parties">
        {partyOptions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <datalist id="sheet-bale-qualities">
        {knownQualities.map((q) => (
          <option key={q} value={q} />
        ))}
      </datalist>
      <datalist id="sheet-bale-godowns">
        {godownOptions.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <datalist id="sheet-bale-transports">
        {allTransports.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      {/* Spreadsheet Grid Surface */}
      <div className="bg-white border border-[#141923]/12 rounded-[6px] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-20 bg-[#F7F8FA]">
              <tr className="border-b border-[#141923]/15">
                <th
                  scope="col"
                  className="w-11 min-w-[44px] px-2 py-2.5 text-center text-[11px] font-mono font-semibold text-[#596273] border-r border-[#141923]/10 select-none"
                >
                  #
                </th>
                {SHEET_COLUMNS.map((col) => {
                  const activeSort = sortKey === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      className={`${col.widthClass} p-0 border-r border-[#141923]/10 select-none`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`w-full px-2.5 py-2.5 flex items-center justify-between gap-1.5 text-[11.5px] font-semibold tracking-[0.01em] uppercase whitespace-nowrap cursor-pointer transition-colors ${
                          activeSort
                            ? 'text-[#141923] bg-[#EEF0F4]'
                            : 'text-[#596273] hover:text-[#141923] hover:bg-[#EEF0F4]/60'
                        }`}
                      >
                        <span>{col.label}</span>
                        {activeSort ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-[#B81D38] shrink-0" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-[#B81D38] shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-40 shrink-0" />
                        )}
                      </button>
                    </th>
                  );
                })}
                {canManage && (
                  <th
                    scope="col"
                    className="w-[88px] min-w-[88px] px-2 py-2.5 text-right text-[11px] font-semibold uppercase text-[#596273] select-none"
                  >
                    Row
                  </th>
                )}
              </tr>
            </thead>

            <tbody>
              {sortedMovements.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManage ? 9 : 8}
                    className="px-4 py-10 text-center text-[13px] text-[#596273] border-b border-[#141923]/10"
                  >
                    No bale log rows match the current filter.
                    {canManage && ' Use the entry row below to add a bale directly.'}
                  </td>
                </tr>
              ) : (
                sortedMovements.map((m, idx) => {
                  const draft = getDraftForRow(m);
                  const isSaving = Boolean(savingRowIds[m.id]);
                  const isSaved = Boolean(savedRowIds[m.id]);
                  const rowError = rowErrors[m.id];
                  const isDirty = Boolean(rowDrafts[m.id]);
                  const normStatus = normalizeBaleMovementStatus(draft.status);

                  return (
                    <React.Fragment key={m.id}>
                      <tr
                        className={`group border-b border-[#141923]/10 ${
                          rowError
                            ? 'bg-[#FFF5F6]'
                            : idx % 2 === 1
                            ? 'bg-[#FAFBFD]'
                            : 'bg-white'
                        } hover:bg-[#F7F8FA]/80`}
                      >
                        {/* Row Number & Live Save State */}
                        <td className="px-2 py-0 text-center font-mono tabular-nums text-[11px] text-[#596273] border-r border-[#141923]/10 bg-[#F7F8FA]/70 select-none">
                          <div className="h-9 flex items-center justify-center">
                            {isSaving ? (
                              <Loader2
                                className="w-3.5 h-3.5 text-[#B81D38] animate-spin"
                                aria-label="Saving row"
                              />
                            ) : isSaved ? (
                              <Check
                                className="w-3.5 h-3.5 text-emerald-700 animate-check-pop"
                                aria-label="Saved"
                              />
                            ) : isDirty ? (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-[#B81D38]"
                                title="Unsaved edit — press Enter or click outside to save"
                              />
                            ) : (
                              idx + 1
                            )}
                          </div>
                        </td>

                        {/* 1. Date */}
                        <td className="p-0 border-r border-[#141923]/10">
                          {canManage ? (
                            <input
                              id={`sheet-cell-${m.id}-movementDate`}
                              type="date"
                              value={draft.movementDate}
                              onChange={(e) =>
                                updateDraftField(m, 'movementDate', e.target.value)
                              }
                              onBlur={() => void commitRowDraft(m)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, m, idx, 'movementDate')
                              }
                              aria-label={`Date for ${m.baleNumber}`}
                              className="w-full h-9 px-2 bg-transparent font-mono tabular-nums text-[12px] text-[#141923] focus:outline-none focus:bg-white focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                            />
                          ) : (
                            <div className="h-9 px-2.5 flex items-center font-mono tabular-nums text-[12px] text-[#141923]">
                              {draft.movementDate || '—'}
                            </div>
                          )}
                        </td>

                        {/* 2. Bale No. */}
                        <td className="p-0 border-r border-[#141923]/10">
                          {canManage ? (
                            <input
                              id={`sheet-cell-${m.id}-baleNumber`}
                              type="text"
                              value={draft.baleNumber}
                              onChange={(e) =>
                                updateDraftField(m, 'baleNumber', e.target.value)
                              }
                              onBlur={() => void commitRowDraft(m)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, m, idx, 'baleNumber')
                              }
                              aria-label={`Bale number row ${idx + 1}`}
                              className="w-full h-9 px-2.5 bg-transparent font-mono tabular-nums text-[12.5px] font-semibold text-[#141923] focus:outline-none focus:bg-white focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                            />
                          ) : (
                            <div className="h-9 px-2.5 flex items-center font-mono tabular-nums text-[12.5px] font-semibold text-[#141923]">
                              {draft.baleNumber}
                            </div>
                          )}
                        </td>

                        {/* 3. Party Name */}
                        <td className="p-0 border-r border-[#141923]/10">
                          {canManage ? (
                            <input
                              id={`sheet-cell-${m.id}-partyName`}
                              type="text"
                              list="sheet-bale-parties"
                              value={draft.partyName}
                              placeholder="Select or type party"
                              onChange={(e) =>
                                updateDraftField(m, 'partyName', e.target.value)
                              }
                              onBlur={() => void commitRowDraft(m)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, m, idx, 'partyName')
                              }
                              aria-label={`Party name for ${m.baleNumber}`}
                              className="w-full h-9 px-2.5 bg-transparent text-[12.5px] font-medium text-[#141923] placeholder:text-[#596273]/50 focus:outline-none focus:bg-white focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                            />
                          ) : (
                            <div className="h-9 px-2.5 flex items-center text-[12.5px] font-medium text-[#141923] truncate">
                              {draft.partyName || '—'}
                            </div>
                          )}
                        </td>

                        {/* 4. Quality */}
                        <td className="p-0 border-r border-[#141923]/10">
                          {canManage ? (
                            <input
                              id={`sheet-cell-${m.id}-quality`}
                              type="text"
                              list="sheet-bale-qualities"
                              value={draft.quality}
                              placeholder="Quality"
                              onChange={(e) =>
                                updateDraftField(m, 'quality', e.target.value)
                              }
                              onBlur={() => void commitRowDraft(m)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, m, idx, 'quality')
                              }
                              aria-label={`Quality for ${m.baleNumber}`}
                              className="w-full h-9 px-2.5 bg-transparent text-[12.5px] text-[#141923] placeholder:text-[#596273]/50 focus:outline-none focus:bg-white focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                            />
                          ) : (
                            <div className="h-9 px-2.5 flex items-center text-[12.5px] text-[#141923] truncate">
                              {draft.quality || '—'}
                            </div>
                          )}
                        </td>

                        {/* 5. Godown (Preset G1, G2 + Custom Entry) */}
                        <td className="p-0 border-r border-[#141923]/10">
                          {canManage ? (
                            <input
                              id={`sheet-cell-${m.id}-godown`}
                              type="text"
                              list="sheet-bale-godowns"
                              value={draft.godown}
                              placeholder="G1 / G2 / custom"
                              onChange={(e) =>
                                updateDraftField(m, 'godown', e.target.value)
                              }
                              onBlur={() => void commitRowDraft(m)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, m, idx, 'godown')
                              }
                              aria-label={`Godown for ${m.baleNumber}`}
                              className="w-full h-9 px-2.5 bg-transparent text-[12.5px] font-medium text-[#141923] placeholder:text-[#596273]/50 focus:outline-none focus:bg-white focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                            />
                          ) : (
                            <div className="h-9 px-2.5 flex items-center text-[12.5px] font-medium text-[#141923]">
                              {draft.godown || '—'}
                            </div>
                          )}
                        </td>

                        {/* 6. Transport */}
                        <td className="p-0 border-r border-[#141923]/10">
                          {canManage ? (
                            <input
                              id={`sheet-cell-${m.id}-transport`}
                              type="text"
                              list="sheet-bale-transports"
                              value={draft.transport}
                              placeholder="Select or type transport"
                              onChange={(e) =>
                                updateDraftField(m, 'transport', e.target.value)
                              }
                              onBlur={() => void commitRowDraft(m)}
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, m, idx, 'transport')
                              }
                              aria-label={`Transport for ${m.baleNumber}`}
                              className="w-full h-9 px-2.5 bg-transparent text-[12.5px] text-[#141923] placeholder:text-[#596273]/50 focus:outline-none focus:bg-white focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                            />
                          ) : (
                            <div className="h-9 px-2.5 flex items-center text-[12.5px] text-[#141923] truncate">
                              {draft.transport || '—'}
                            </div>
                          )}
                        </td>

                        {/* 7. Status */}
                        <td className="p-0 border-r border-[#141923]/10">
                          <div className="relative h-9 flex items-center">
                            <span
                              className={`pointer-events-none absolute left-2.5 w-2 h-2 rounded-full ${getBaleMovementStatusDotClass(
                                normStatus
                              )}`}
                              aria-hidden="true"
                            />
                            {canManage ? (
                              <select
                                id={`sheet-cell-${m.id}-status`}
                                value={normStatus}
                                onChange={(e) => {
                                  const nextStatus = e.target
                                    .value as BaleMovementStatus;
                                  const nextDraft: RowDraft = {
                                    ...draft,
                                    status: nextStatus,
                                  };
                                  updateDraftField(m, 'status', nextStatus);
                                  void commitRowDraft(m, nextDraft);
                                }}
                                onKeyDown={(e) =>
                                  handleCellKeyDown(e, m, idx, 'status')
                                }
                                aria-label={`Status for ${m.baleNumber}`}
                                className="w-full h-9 pl-6 pr-2 bg-transparent text-[12.5px] font-medium text-[#141923] cursor-pointer focus:outline-none focus:bg-white focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                              >
                                {BALE_MOVEMENT_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="pl-6 pr-2 text-[12.5px] font-medium text-[#141923]">
                                {normStatus}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Row Actions */}
                        {canManage && (
                          <td className="px-1.5 py-0 text-right">
                            <div className="h-9 flex items-center justify-end gap-0.5">
                              {confirmDeleteId === m.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setConfirmDeleteId(null);
                                      await onDeleteMovement(m);
                                    }}
                                    className="px-1.5 py-1 rounded-[4px] bg-[#B81D38] text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Del
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-1 text-[11px] text-[#596273] hover:text-[#141923] cursor-pointer"
                                  >
                                    No
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateIntoNewRow(m)}
                                    title="Copy Party, Quality, Godown & Transport into new row"
                                    aria-label={`Duplicate row ${m.baleNumber}`}
                                    className="p-1.5 rounded-[4px] text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06] cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenFullEdit(m)}
                                    title="Open full bale movement details (LR, Slip, Remarks)"
                                    aria-label={`Full details for ${m.baleNumber}`}
                                    className="p-1.5 rounded-[4px] text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06] cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(m.id)}
                                      title="Delete bale row"
                                      aria-label={`Delete ${m.baleNumber}`}
                                      className="p-1.5 rounded-[4px] text-[#596273] hover:text-[#B81D38] hover:bg-[#141923]/[0.06] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>

                      {rowError && (
                        <tr className="bg-[#FFF5F6] border-b border-[#B81D38]/20">
                          <td
                            colSpan={canManage ? 9 : 8}
                            className="px-3 py-1.5 text-[12px] text-[#B81D38] flex items-center justify-between gap-2"
                          >
                            <span>{rowError}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void commitRowDraft(m)}
                                className="font-semibold underline cursor-pointer"
                              >
                                Retry
                              </button>
                              <button
                                type="button"
                                onClick={() => revertRowDraft(m.id)}
                                className="text-[#596273] hover:text-[#141923] cursor-pointer"
                              >
                                Revert
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}

              {/* Pinned Quick-Add Row (Always Ready for Rapid Keyboard Logging) */}
              {canManage && (
                <tr className="sticky bottom-0 z-10 bg-[#F7F8FA] border-t-2 border-[#141923]/20">
                  <td className="px-2 py-0 text-center border-r border-[#141923]/10">
                    <div className="h-10 flex items-center justify-center">
                      <Plus className="w-3.5 h-3.5 text-[#B81D38]" aria-hidden="true" />
                    </div>
                  </td>

                  {/* 1. New Date */}
                  <td className="p-0 border-r border-[#141923]/10 bg-white">
                    <input
                      id="sheet-cell-new-movementDate"
                      type="date"
                      value={newRow.movementDate}
                      onChange={(e) =>
                        setNewRow((prev) => ({ ...prev, movementDate: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateQuickRow();
                        }
                      }}
                      aria-label="New row date"
                      className="w-full h-10 px-2 bg-transparent font-mono tabular-nums text-[12px] text-[#141923] focus:outline-none focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                    />
                  </td>

                  {/* 2. New Bale No. */}
                  <td className="p-0 border-r border-[#141923]/10 bg-white">
                    <input
                      ref={newRowBaleRef}
                      id="sheet-cell-new-baleNumber"
                      type="text"
                      value={newRow.baleNumber}
                      placeholder={suggestedNextBaleNumber}
                      onChange={(e) => {
                        setNewRowError(null);
                        setNewRow((prev) => ({ ...prev, baleNumber: e.target.value }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateQuickRow();
                        }
                      }}
                      aria-label="New row bale number"
                      className="w-full h-10 px-2.5 bg-transparent font-mono tabular-nums text-[12.5px] font-semibold text-[#141923] placeholder:text-[#596273]/50 focus:outline-none focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                    />
                  </td>

                  {/* 3. New Party Name */}
                  <td className="p-0 border-r border-[#141923]/10 bg-white">
                    <input
                      ref={newRowPartyRef}
                      id="sheet-cell-new-partyName"
                      type="text"
                      list="sheet-bale-parties"
                      value={newRow.partyName}
                      placeholder="Party name…"
                      onChange={(e) =>
                        setNewRow((prev) => ({ ...prev, partyName: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateQuickRow();
                        }
                      }}
                      aria-label="New row party name"
                      className="w-full h-10 px-2.5 bg-transparent text-[12.5px] text-[#141923] placeholder:text-[#596273]/55 focus:outline-none focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                    />
                  </td>

                  {/* 4. New Quality */}
                  <td className="p-0 border-r border-[#141923]/10 bg-white">
                    <input
                      id="sheet-cell-new-quality"
                      type="text"
                      list="sheet-bale-qualities"
                      value={newRow.quality}
                      placeholder="Quality (required)…"
                      onChange={(e) => {
                        setNewRowError(null);
                        setNewRow((prev) => ({ ...prev, quality: e.target.value }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateQuickRow();
                        }
                      }}
                      aria-label="New row quality"
                      className="w-full h-10 px-2.5 bg-transparent text-[12.5px] text-[#141923] placeholder:text-[#596273]/55 focus:outline-none focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                    />
                  </td>

                  {/* 5. New Godown (Preset G1/G2 + Custom) */}
                  <td className="p-0 border-r border-[#141923]/10 bg-white">
                    <input
                      id="sheet-cell-new-godown"
                      type="text"
                      list="sheet-bale-godowns"
                      value={newRow.godown}
                      placeholder="G1, G2 or custom"
                      onChange={(e) =>
                        setNewRow((prev) => ({ ...prev, godown: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateQuickRow();
                        }
                      }}
                      aria-label="New row godown"
                      className="w-full h-10 px-2.5 bg-transparent text-[12.5px] font-medium text-[#141923] placeholder:text-[#596273]/55 focus:outline-none focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                    />
                  </td>

                  {/* 6. New Transport */}
                  <td className="p-0 border-r border-[#141923]/10 bg-white">
                    <input
                      id="sheet-cell-new-transport"
                      type="text"
                      list="sheet-bale-transports"
                      value={newRow.transport}
                      placeholder="Transport…"
                      onChange={(e) =>
                        setNewRow((prev) => ({ ...prev, transport: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateQuickRow();
                        }
                      }}
                      aria-label="New row transport"
                      className="w-full h-10 px-2.5 bg-transparent text-[12.5px] text-[#141923] placeholder:text-[#596273]/55 focus:outline-none focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                    />
                  </td>

                  {/* 7. New Status */}
                  <td className="p-0 border-r border-[#141923]/10 bg-white">
                    <div className="relative h-10 flex items-center">
                      <span
                        className={`pointer-events-none absolute left-2.5 w-2 h-2 rounded-full ${getBaleMovementStatusDotClass(
                          newRow.status
                        )}`}
                        aria-hidden="true"
                      />
                      <select
                        id="sheet-cell-new-status"
                        value={newRow.status}
                        onChange={(e) =>
                          setNewRow((prev) => ({
                            ...prev,
                            status: e.target.value as BaleMovementStatus,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleCreateQuickRow();
                          }
                        }}
                        aria-label="New row status"
                        className="w-full h-10 pl-6 pr-2 bg-transparent text-[12.5px] font-medium text-[#141923] cursor-pointer focus:outline-none focus:ring-[1.5px] focus:ring-inset focus:ring-[#B81D38]"
                      >
                        {BALE_MOVEMENT_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </td>

                  {/* Add Row Button */}
                  <td className="px-1.5 py-1 text-right">
                    <button
                      type="button"
                      disabled={newRowSaving}
                      onClick={() => void handleCreateQuickRow()}
                      className="h-8 w-full px-2 inline-flex items-center justify-center gap-1 rounded-[5px] bg-[#B81D38] hover:bg-[#96152C] disabled:opacity-50 text-white text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {newRowSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Inline Quick-Add Error Bar & Godown Preset Shortcuts */}
        {canManage && (
          <div className="px-3 py-2 bg-[#F7F8FA] border-t border-[#141923]/10 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[#596273]">New row Godown preset:</span>
              {BALE_GODOWN_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setNewRow((prev) => ({ ...prev, godown: preset }))
                  }
                  className={`px-2 py-0.5 rounded-[4px] border text-[11.5px] font-mono font-semibold cursor-pointer transition-colors ${
                    newRow.godown === preset
                      ? 'bg-[#141923] text-white border-[#141923]'
                      : 'bg-white text-[#141923] border-[#141923]/15 hover:bg-[#EEF0F4]'
                  }`}
                >
                  {preset}
                </button>
              ))}
              <span className="text-[#596273]/80 text-[11.5px]">
                or type any custom godown in column 5
              </span>
            </div>

            {newRowError && (
              <span className="font-medium text-[#B81D38]">{newRowError}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
