import React, { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  Edit3,
  Layers,
  Moon,
  Plus,
  Search,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BulkLoomProductionEntryInput,
  BulkLoomProductionLogInput,
  CreateLoomBundleInput,
  isLoomRunning,
  isManufacturingUnitActive,
  LoomBundle,
  LoomProductionLog,
  LoomRecord,
  MANUFACTURING_UNIT_COLORS,
  ManufacturingUnit,
  ManufacturingUnitConfig,
  PRODUCTION_OUTPUT_UNITS,
  PRODUCTION_SHIFTS,
  ProductionOutputUnit,
  ProductionShift,
} from '../types';

interface LoomBundlesPanelProps {
  isAdminOrAbove: boolean;
  todayIso: string;
  selectedUnit: 'ALL' | ManufacturingUnit;
  showInactiveUnits: boolean;
  manufacturingUnits: ManufacturingUnitConfig[];
  looms: LoomRecord[];
  bundles: LoomBundle[];
  productionLogs: LoomProductionLog[];
  operatorSuggestions: string[];
  supervisorSuggestions: string[];
  onCreateBundle: (input: CreateLoomBundleInput) => Promise<LoomBundle>;
  onUpdateBundle: (existing: LoomBundle, input: CreateLoomBundleInput) => Promise<LoomBundle>;
  onDeleteBundle: (bundle: LoomBundle) => Promise<void>;
  onBulkLogShiftProduction: (input: BulkLoomProductionLogInput) => Promise<LoomProductionLog[]>;
  onInspectLoom: (loomId: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

interface BulkRowDraft {
  included: boolean;
  loomId: string;
  loomNumber: string;
  unit: ManufacturingUnit;
  loomType: string;
  loomWidth: string;
  status: string;
  runningQuality: string;
  beamNumber: string;
  producedQty: string;
  outputUnit: ProductionOutputUnit;
  efficiencyNote: string;
  downtimeRemarks: string;
}

export const LoomBundlesPanel: React.FC<LoomBundlesPanelProps> = ({
  isAdminOrAbove,
  todayIso,
  selectedUnit,
  showInactiveUnits,
  manufacturingUnits,
  looms,
  bundles,
  productionLogs,
  onCreateBundle,
  onUpdateBundle,
  onDeleteBundle,
  onBulkLogShiftProduction,
  onInspectLoom,
  onNotify,
}) => {
  const [bundleSearch, setBundleSearch] = useState('');

  // Create / Edit Bundle Modal State
  const [bundleModalOpen, setBundleModalOpen] = useState(false);
  const [editingBundle, setEditingBundle] = useState<LoomBundle | null>(null);
  const [draftUnit, setDraftUnit] = useState<ManufacturingUnit>('Unit 1');
  const [draftName, setDraftName] = useState('');
  const [draftLoomIds, setDraftLoomIds] = useState<string[]>([]);
  const [draftDayOp, setDraftDayOp] = useState('');
  const [draftDayTiming, setDraftDayTiming] = useState('08:00 AM – 08:00 PM');
  const [draftNightOp, setDraftNightOp] = useState('');
  const [draftNightTiming, setDraftNightTiming] = useState('08:00 PM – 08:00 AM');
  const [draftSupervisor, setDraftSupervisor] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftSyncOperators, setDraftSyncOperators] = useState(true);
  const [loomPickerSearch, setLoomPickerSearch] = useState('');
  const [savingBundle, setSavingBundle] = useState(false);
  const [bundleFormError, setBundleFormError] = useState<string | null>(null);

  // Bulk Shift Production Modal State
  const [bulkLogBundle, setBulkLogBundle] = useState<LoomBundle | null>(null);
  const [bulkDate, setBulkDate] = useState(todayIso);
  const [bulkShift, setBulkShift] = useState<ProductionShift>('Day Shift');
  const [bulkOperator, setBulkOperator] = useState('');
  const [bulkSupervisor, setBulkSupervisor] = useState('');
  const [bulkDefaultUnit, setBulkDefaultUnit] = useState<ProductionOutputUnit>('Mtr');
  const [bulkRows, setBulkRows] = useState<BulkRowDraft[]>([]);
  const [savingBulkLog, setSavingBulkLog] = useState(false);
  const [bulkFormError, setBulkFormError] = useState<string | null>(null);

  const unitConfigByKey = useMemo(() => {
    const map = new Map<ManufacturingUnit, ManufacturingUnitConfig>();
    for (const u of manufacturingUnits) map.set(u.unitKey, u);
    return map;
  }, [manufacturingUnits]);

  const activeUnits = useMemo(
    () => manufacturingUnits.filter((u) => isManufacturingUnitActive(u)),
    [manufacturingUnits]
  );

  const loomsByBundleId = useMemo(() => {
    const map = new Map<string, LoomRecord[]>();
    for (const loom of looms) {
      if (!loom.bundleId) continue;
      const list = map.get(loom.bundleId) || [];
      list.push(loom);
      map.set(loom.bundleId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) =>
        (a.loomNumber || '').localeCompare(b.loomNumber || '', undefined, { numeric: true })
      );
    }
    return map;
  }, [looms]);

  const todayMetersByBundleId = useMemo(() => {
    const map = new Map<string, number>();
    const loomIdToBundleId = new Map<string, string>();
    for (const l of looms) {
      if (l.bundleId) loomIdToBundleId.set(l.id, l.bundleId);
    }
    for (const log of productionLogs) {
      if (log.logDate !== todayIso || log.outputUnit !== 'Mtr') continue;
      const bId = log.bundleId || loomIdToBundleId.get(log.loomId);
      if (!bId) continue;
      map.set(bId, Math.round(((map.get(bId) || 0) + (Number(log.producedQty) || 0)) * 100) / 100);
    }
    return map;
  }, [looms, productionLogs, todayIso]);

  const filteredBundles = useMemo(() => {
    const q = bundleSearch.trim().toLowerCase();
    return bundles.filter((bundle) => {
      const unitCfg = unitConfigByKey.get(bundle.unit);
      if (!showInactiveUnits && unitCfg && !isManufacturingUnitActive(unitCfg)) return false;
      if (selectedUnit !== 'ALL' && bundle.unit !== selectedUnit) return false;
      if (!q) return true;
      const members = loomsByBundleId.get(bundle.id) || [];
      const memberMatch = members.some(
        (m) =>
          m.loomNumber.toLowerCase().includes(q) ||
          m.runningQuality.toLowerCase().includes(q) ||
          m.loomType.toLowerCase().includes(q)
      );
      return (
        bundle.bundleName.toLowerCase().includes(q) ||
        bundle.dayShiftOperator.toLowerCase().includes(q) ||
        bundle.nightShiftOperator.toLowerCase().includes(q) ||
        bundle.supervisorName.toLowerCase().includes(q) ||
        (unitCfg?.unitCode || '').toLowerCase().includes(q) ||
        (unitCfg?.plantName || '').toLowerCase().includes(q) ||
        memberMatch
      );
    });
  }, [bundles, bundleSearch, selectedUnit, showInactiveUnits, unitConfigByKey, loomsByBundleId]);

  const unbundledLoomsCount = useMemo(() => {
    return looms.filter((l) => {
      const uCfg = unitConfigByKey.get(l.unit);
      if (!showInactiveUnits && uCfg && !isManufacturingUnitActive(uCfg)) return false;
      if (selectedUnit !== 'ALL' && l.unit !== selectedUnit) return false;
      return !l.bundleId;
    }).length;
  }, [looms, selectedUnit, showInactiveUnits, unitConfigByKey]);

  // Selectable looms inside Bundle Editor Modal (scoped to draftUnit)
  const unitLoomsForPicker = useMemo(() => {
    const q = loomPickerSearch.trim().toLowerCase();
    return looms
      .filter((l) => l.unit === draftUnit)
      .filter((l) => {
        if (!q) return true;
        return (
          l.loomNumber.toLowerCase().includes(q) ||
          l.loomType.toLowerCase().includes(q) ||
          (l.runningQuality || '').toLowerCase().includes(q) ||
          (l.bundleName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        (a.loomNumber || '').localeCompare(b.loomNumber || '', undefined, { numeric: true })
      );
  }, [looms, draftUnit, loomPickerSearch]);

  function openCreateBundleModal() {
    const defaultUnit: ManufacturingUnit =
      selectedUnit !== 'ALL'
        ? selectedUnit
        : activeUnits[0]?.unitKey || manufacturingUnits[0]?.unitKey || 'Unit 1';
    const uCfg = unitConfigByKey.get(defaultUnit);
    const existingInUnit = bundles.filter((b) => b.unit === defaultUnit).length;
    setEditingBundle(null);
    setDraftUnit(defaultUnit);
    setDraftName(`${uCfg?.unitCode || defaultUnit} Bundle ${existingInUnit + 1}`);
    setDraftLoomIds([]);
    setDraftDayOp('');
    setDraftDayTiming('08:00 AM – 08:00 PM');
    setDraftNightOp('');
    setDraftNightTiming('08:00 PM – 08:00 AM');
    setDraftSupervisor(uCfg?.supervisorName || '');
    setDraftNotes('');
    setDraftSyncOperators(true);
    setLoomPickerSearch('');
    setBundleFormError(null);
    setBundleModalOpen(true);
  }

  function openEditBundleModal(bundle: LoomBundle) {
    const memberIds = (loomsByBundleId.get(bundle.id) || []).map((l) => l.id);
    setEditingBundle(bundle);
    setDraftUnit(bundle.unit);
    setDraftName(bundle.bundleName);
    setDraftLoomIds(memberIds);
    setDraftDayOp(bundle.dayShiftOperator || '');
    setDraftDayTiming(bundle.dayShiftTiming || '08:00 AM – 08:00 PM');
    setDraftNightOp(bundle.nightShiftOperator || '');
    setDraftNightTiming(bundle.nightShiftTiming || '08:00 PM – 08:00 AM');
    setDraftSupervisor(bundle.supervisorName || '');
    setDraftNotes(bundle.notes || '');
    setDraftSyncOperators(true);
    setLoomPickerSearch('');
    setBundleFormError(null);
    setBundleModalOpen(true);
  }

  function toggleLoomInDraft(loomId: string) {
    setDraftLoomIds((prev) =>
      prev.includes(loomId) ? prev.filter((id) => id !== loomId) : [...prev, loomId]
    );
  }

  async function handleSaveBundle(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = draftName.trim();
    if (!cleanName) {
      setBundleFormError('Please enter a name for this Loom Bundle (e.g., Bundle A — Looms 1–4).');
      return;
    }
    if (draftLoomIds.length === 0) {
      setBundleFormError('Select at least one loom to include in this bundle.');
      return;
    }

    setSavingBundle(true);
    setBundleFormError(null);
    try {
      const payload: CreateLoomBundleInput = {
        unit: draftUnit,
        bundleName: cleanName,
        loomIds: draftLoomIds,
        dayShiftOperator: draftDayOp.trim(),
        dayShiftTiming: draftDayTiming.trim() || '08:00 AM – 08:00 PM',
        nightShiftOperator: draftNightOp.trim(),
        nightShiftTiming: draftNightTiming.trim() || '08:00 PM – 08:00 AM',
        supervisorName: draftSupervisor.trim(),
        notes: draftNotes.trim(),
        syncOperatorsToLooms: draftSyncOperators,
      };
      if (editingBundle) {
        await onUpdateBundle(editingBundle, payload);
      } else {
        await onCreateBundle(payload);
      }
      setBundleModalOpen(false);
    } catch (err) {
      setBundleFormError(
        err instanceof Error ? err.message : 'Unable to save Loom Bundle.'
      );
    } finally {
      setSavingBundle(false);
    }
  }

  function openBulkLogModal(bundle: LoomBundle) {
    const members = loomsByBundleId.get(bundle.id) || [];
    if (members.length === 0) {
      onNotify('Add at least one loom to this bundle before bulk-logging shift production.', 'error');
      return;
    }
    const defaultShift: ProductionShift =
      new Date().getHours() >= 20 || new Date().getHours() < 8
        ? 'Night Shift'
        : 'Day Shift';
    const op =
      defaultShift === 'Day Shift'
        ? bundle.dayShiftOperator || members[0]?.dayShiftOperator || ''
        : bundle.nightShiftOperator || members[0]?.nightShiftOperator || '';
    const sup =
      bundle.supervisorName ||
      unitConfigByKey.get(bundle.unit)?.supervisorName ||
      members[0]?.supervisorName ||
      '';

    setBulkLogBundle(bundle);
    setBulkDate(todayIso);
    setBulkShift(defaultShift);
    setBulkOperator(op);
    setBulkSupervisor(sup);
    setBulkDefaultUnit('Mtr');
    setBulkRows(
      members.map((l) => ({
        included: true,
        loomId: l.id,
        loomNumber: l.loomNumber,
        unit: l.unit,
        loomType: l.loomType,
        loomWidth: l.loomWidthInches || l.loomSize || '',
        status: l.status,
        runningQuality: l.runningQuality || '',
        beamNumber: l.beamNumber || '',
        producedQty: '',
        outputUnit: 'Mtr',
        efficiencyNote: '',
        downtimeRemarks: '',
      }))
    );
    setBulkFormError(null);
  }

  function handleBulkShiftSwitch(nextShift: ProductionShift) {
    setBulkShift(nextShift);
    if (!bulkLogBundle) return;
    const nextOp =
      nextShift === 'Day Shift'
        ? bulkLogBundle.dayShiftOperator
        : bulkLogBundle.nightShiftOperator;
    if (nextOp) setBulkOperator(nextOp);
  }

  const bulkSummary = useMemo(() => {
    let selectedCount = 0;
    let enteredCount = 0;
    let totalMtr = 0;
    let totalOther = 0;
    for (const r of bulkRows) {
      if (!r.included) continue;
      selectedCount += 1;
      const qty = Number(r.producedQty);
      if (Number.isFinite(qty) && qty > 0) {
        enteredCount += 1;
        if (r.outputUnit === 'Mtr') totalMtr += qty;
        else totalOther += qty;
      }
    }
    return {
      selectedCount,
      enteredCount,
      totalMtr: Math.round(totalMtr * 100) / 100,
      totalOther: Math.round(totalOther * 100) / 100,
    };
  }, [bulkRows]);

  async function handleSubmitBulkLog(e: React.FormEvent) {
    e.preventDefault();
    if (!bulkLogBundle) return;

    const entries: BulkLoomProductionEntryInput[] = [];
    for (const row of bulkRows) {
      if (!row.included) continue;
      const qty = Number(row.producedQty);
      if (!Number.isFinite(qty) || qty < 0 || row.producedQty.trim() === '') continue;
      entries.push({
        loomId: row.loomId,
        loomNumber: row.loomNumber,
        unit: row.unit,
        runningQuality: row.runningQuality.trim(),
        beamNumber: row.beamNumber.trim(),
        producedQty: qty,
        outputUnit: row.outputUnit,
        efficiencyNote: row.efficiencyNote.trim(),
        downtimeRemarks: row.downtimeRemarks.trim(),
      });
    }

    if (entries.length === 0) {
      setBulkFormError('Enter a produced quantity for at least one checked loom.');
      return;
    }

    setSavingBulkLog(true);
    setBulkFormError(null);
    try {
      await onBulkLogShiftProduction({
        logDate: bulkDate,
        shift: bulkShift,
        unit: bulkLogBundle.unit,
        bundleId: bulkLogBundle.id,
        bundleName: bulkLogBundle.bundleName,
        operatorName: bulkOperator.trim(),
        supervisorName: bulkSupervisor.trim(),
        entries,
      });
      setBulkLogBundle(null);
    } catch (err) {
      setBulkFormError(
        err instanceof Error ? err.message : 'Unable to save bulk shift production logs.'
      );
    } finally {
      setSavingBulkLog(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="arcline-surface p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[210px] max-w-md">
            <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={bundleSearch}
              onChange={(e) => setBundleSearch(e.target.value)}
              placeholder="Search bundle name, loom #, operator, supervisor..."
              className="arcline-input pl-8 py-1.5 text-xs w-full"
            />
          </div>
          <div className="text-xs text-[#5C6B8A] flex items-center gap-2 whitespace-nowrap">
            <span className="font-mono tabular-nums font-semibold text-[#14204A]">
              {filteredBundles.length}
            </span>
            <span>{filteredBundles.length === 1 ? 'bundle' : 'bundles'}</span>
            <span className="text-[#C6D2E6]">·</span>
            <span className="font-mono tabular-nums text-[#44537A]">
              {unbundledLoomsCount} unbundled {unbundledLoomsCount === 1 ? 'loom' : 'looms'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateBundleModal}
          className="btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Create Loom Bundle
        </button>
      </div>

      {/* Bundle Grid or Empty State */}
      {filteredBundles.length === 0 ? (
        <div className="arcline-surface px-6 py-14 text-center space-y-3">
          <div className="w-10 h-10 rounded-[4px] bg-[#EDF1F8] border border-[#D8E0EE] flex items-center justify-center mx-auto text-[#5C6B8A]">
            <Layers className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[#14204A]">
              {bundles.length === 0
                ? 'No Loom Bundles configured yet'
                : 'No Loom Bundles match your current filter'}
            </div>
            <p className="text-xs text-[#5C6B8A] max-w-lg mx-auto">
              Bundle sets of looms (for example, Loom 1, Loom 2, Loom 3, Loom 4) operated by a
              single Day or Night Shift operator. Changing the bundle operator automatically
              syncs all member looms and lets you bulk-log shift meters in one click.
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={openCreateBundleModal}
              className="btn-primary px-4 py-2 text-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Loom Bundle
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredBundles.map((bundle) => {
            const unitCfg = unitConfigByKey.get(bundle.unit);
            const theme = MANUFACTURING_UNIT_COLORS[bundle.unit];
            const members = loomsByBundleId.get(bundle.id) || [];
            const runningCount = members.filter((m) => isLoomRunning(m.status)).length;
            const haltedCount = members.length - runningCount;
            const todayMeters = todayMetersByBundleId.get(bundle.id) || 0;
            const unitInactive = unitCfg && !isManufacturingUnitActive(unitCfg);

            return (
              <div
                key={bundle.id}
                className="arcline-surface overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {/* Bundle Card Header */}
                  <div className="px-4 py-3.5 border-b border-[#D8E0EE] bg-[#F8FAFD] flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-[#14204A] truncate">
                          {bundle.bundleName}
                        </h3>
                        {unitInactive && (
                          <span className="text-[11px] font-medium text-[#5C6B8A]">
                            · Inactive Unit
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#5C6B8A] flex flex-wrap items-center gap-1.5">
                        <span className={`font-mono font-semibold ${theme.textClass}`}>
                          {unitCfg?.unitCode || bundle.unit}
                        </span>
                        <span>{unitCfg?.plantName || bundle.unit}</span>
                        <span className="text-[#C6D2E6]">·</span>
                        <span className="font-mono tabular-nums text-[#14204A] font-medium">
                          {members.length} {members.length === 1 ? 'Loom' : 'Looms'}
                        </span>
                        <span className="text-[#C6D2E6]">·</span>
                        <span className="font-mono tabular-nums text-emerald-700 font-medium">
                          {runningCount} Run
                        </span>
                        {haltedCount > 0 && (
                          <>
                            <span className="text-[#C6D2E6]">/</span>
                            <span className="font-mono tabular-nums text-red-700 font-medium">
                              {haltedCount} Stop
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[10px] text-[#5C6B8A]">Today Output</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-[#14204A]">
                        {todayMeters.toLocaleString('en-IN')}{' '}
                        <span className="text-[11px] font-normal text-[#5C6B8A]">Mtr</span>
                      </div>
                    </div>
                  </div>

                  {/* Shared Day / Night Operators Row */}
                  <div className="px-4 py-3 border-b border-[#ECEAE4] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#5C6B8A]">
                        <Sun className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Day Shift Operator</span>
                      </div>
                      <div className="mt-0.5 font-medium text-[#14204A]">
                        {bundle.dayShiftOperator || 'Unassigned'}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[#8A96B3]">
                        {bundle.dayShiftTiming || '08:00 AM – 08:00 PM'}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#5C6B8A]">
                        <Moon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>Night Shift Operator</span>
                      </div>
                      <div className="mt-0.5 font-medium text-[#14204A]">
                        {bundle.nightShiftOperator || 'Unassigned'}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[#8A96B3]">
                        {bundle.nightShiftTiming || '08:00 PM – 08:00 AM'}
                      </div>
                    </div>
                    {(bundle.supervisorName || bundle.notes) && (
                      <div className="sm:col-span-2 pt-1.5 border-t border-[#F0F2F7] text-[11px] text-[#5C6B8A] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {bundle.supervisorName && (
                          <span>
                            Supervisor:{' '}
                            <strong className="font-medium text-[#14204A]">
                              {bundle.supervisorName}
                            </strong>
                          </span>
                        )}
                        {bundle.supervisorName && bundle.notes && (
                          <span className="text-[#C6D2E6]">·</span>
                        )}
                        {bundle.notes && <span className="truncate">{bundle.notes}</span>}
                      </div>
                    )}
                  </div>

                  {/* Bundled Member Looms Compact Table */}
                  <div className="divide-y divide-[#ECEAE4]">
                    {members.length === 0 ? (
                      <div className="px-4 py-4 text-xs text-[#8A96B3]">
                        No looms assigned to this bundle yet. Click Edit &amp; Sync to attach looms.
                      </div>
                    ) : (
                      members.map((loom) => {
                        const running = isLoomRunning(loom.status);
                        const widthDisplay = loom.loomWidthInches || loom.loomSize;
                        return (
                          <div
                            key={loom.id}
                            className="px-4 py-2 flex items-center justify-between gap-3 text-xs hover:bg-[#F9FAFB]"
                          >
                            <div className="min-w-0 flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => onInspectLoom(loom.id)}
                                className="font-mono font-semibold text-[#14204A] hover:text-[#C8102E] cursor-pointer whitespace-nowrap"
                              >
                                {loom.loomNumber}
                              </button>
                              <span className="text-[#C6D2E6]">·</span>
                              <span className="text-[#44537A] truncate">
                                {loom.loomType}
                                {widthDisplay ? ` · ${widthDisplay}` : ''}
                                {loom.reedSpace ? ` · ${loom.reedSpace}` : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0 text-[11px]">
                              <span className="text-[#5C6B8A] max-w-[140px] truncate hidden sm:inline">
                                {loom.runningQuality || 'No quality'}
                              </span>
                              <span
                                className={`font-medium whitespace-nowrap ${
                                  running ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {running ? 'Running' : loom.status}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Bundle Actions Footer */}
                <div className="px-4 py-2.5 border-t border-[#D8E0EE] bg-[#F9FAFB] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openBulkLogModal(bundle)}
                    disabled={members.length === 0}
                    className="btn-primary px-3 py-1.5 text-xs whitespace-nowrap disabled:opacity-50"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Bulk Log Shift ({members.length})
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditBundleModal(bundle)}
                      className="btn-secondary px-2.5 py-1.5 text-xs whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit &amp; Sync
                    </button>
                    {isAdminOrAbove && (
                      <button
                        type="button"
                        onClick={() => onDeleteBundle(bundle)}
                        title="Delete Loom Bundle (keeps member looms)"
                        className="p-1.5 text-[#5C6B8A] hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL A: CREATE / EDIT NAMED LOOM BUNDLE                          */}
      {/* ================================================================= */}
      {bundleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-[#14204A]">
                  {editingBundle
                    ? `Edit Loom Bundle · ${editingBundle.bundleName}`
                    : 'Create Named Loom Bundle'}
                </h2>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Group looms (e.g., Loom 1, Loom 2, Loom 3, Loom 4) under one Day &amp; Night
                  operator. Saving syncs operators automatically across all member looms.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBundleModalOpen(false)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveBundle}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {bundleFormError && (
                <div className="px-3.5 py-2.5 rounded-[4px] bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {bundleFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Mill Unit *
                  </label>
                  <select
                    value={draftUnit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as ManufacturingUnit;
                      setDraftUnit(nextUnit);
                      // Clear selected looms from prior unit when switching unit
                      setDraftLoomIds((prev) =>
                        prev.filter((id) => looms.find((l) => l.id === id)?.unit === nextUnit)
                      );
                      const uSup = unitConfigByKey.get(nextUnit)?.supervisorName || '';
                      if (uSup && !draftSupervisor) setDraftSupervisor(uSup);
                    }}
                    className="arcline-input text-xs w-full"
                    required
                  >
                    {manufacturingUnits.map((u) => {
                      const active = isManufacturingUnitActive(u);
                      return (
                        <option key={u.id} value={u.unitKey}>
                          {u.unitCode} · {u.plantName}
                          {active ? '' : ' (Inactive)'}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Bundle Name *
                  </label>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g. Bundle A (Looms 1–4) or Gamcha Set 1"
                    maxLength={120}
                    required
                    className="arcline-input text-xs w-full"
                  />
                </div>
              </div>

              {/* Shared Day & Night Operators */}
              <div className="pt-3 border-t border-[#D8E0EE] space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
                  <UserCheck className="w-3.5 h-3.5 text-[#C8102E]" />
                  <span>Shared Bundle Operators (1 Operator for Bundled Looms)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#44537A] mb-1">
                      <Sun className="w-3 h-3 text-amber-600" />
                      Day Shift Operator
                    </label>
                    <input
                      type="text"
                      list="loom-operator-suggestions"
                      value={draftDayOp}
                      onChange={(e) => setDraftDayOp(e.target.value)}
                      placeholder="Select or type Day operator"
                      maxLength={120}
                      className="arcline-input text-xs w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Day Shift Timing
                    </label>
                    <input
                      type="text"
                      value={draftDayTiming}
                      onChange={(e) => setDraftDayTiming(e.target.value)}
                      placeholder="08:00 AM – 08:00 PM"
                      maxLength={60}
                      className="arcline-input text-xs font-mono w-full"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#44537A] mb-1">
                      <Moon className="w-3 h-3 text-indigo-600" />
                      Night Shift Operator
                    </label>
                    <input
                      type="text"
                      list="loom-operator-suggestions"
                      value={draftNightOp}
                      onChange={(e) => setDraftNightOp(e.target.value)}
                      placeholder="Select or type Night operator"
                      maxLength={120}
                      className="arcline-input text-xs w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Night Shift Timing
                    </label>
                    <input
                      type="text"
                      value={draftNightTiming}
                      onChange={(e) => setDraftNightTiming(e.target.value)}
                      placeholder="08:00 PM – 08:00 AM"
                      maxLength={60}
                      className="arcline-input text-xs font-mono w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Unit / Floor Supervisor
                    </label>
                    <input
                      type="text"
                      list="loom-supervisor-suggestions"
                      value={draftSupervisor}
                      onChange={(e) => setDraftSupervisor(e.target.value)}
                      placeholder="Supervisor name"
                      maxLength={120}
                      className="arcline-input text-xs w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Bundle Notes
                    </label>
                    <input
                      type="text"
                      value={draftNotes}
                      onChange={(e) => setDraftNotes(e.target.value)}
                      placeholder="e.g. 4-loom Gamcha gang, Shed East row 1"
                      maxLength={400}
                      className="arcline-input text-xs w-full"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2 text-xs text-[#2D3B63] bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftSyncOperators}
                    onChange={(e) => setDraftSyncOperators(e.target.checked)}
                    className="mt-0.5 rounded border-[#C6D2E6] text-[#C8102E]"
                  />
                  <span>
                    Sync Day &amp; Night operators (and supervisor) automatically to every
                    selected loom in this bundle.
                  </span>
                </label>
              </div>

              {/* Member Loom Multi-Selector */}
              <div className="pt-3 border-t border-[#D8E0EE] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#14204A]">
                    Select Member Looms ({draftLoomIds.length} selected)
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        const unbundled = unitLoomsForPicker
                          .filter(
                            (l) => !l.bundleId || (editingBundle && l.bundleId === editingBundle.id)
                          )
                          .map((l) => l.id);
                        setDraftLoomIds(unbundled);
                      }}
                      className="text-[#1B2A5E] hover:text-[#C8102E] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Select Unbundled
                    </button>
                    <span className="text-[#C6D2E6]">·</span>
                    <button
                      type="button"
                      onClick={() => setDraftLoomIds([])}
                      className="text-[#5C6B8A] hover:text-[#14204A] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {unitLoomsForPicker.length > 6 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={loomPickerSearch}
                      onChange={(e) => setLoomPickerSearch(e.target.value)}
                      placeholder="Filter looms in this unit..."
                      className="arcline-input pl-8 py-1.5 text-xs w-full"
                    />
                  </div>
                )}

                {unitLoomsForPicker.length === 0 ? (
                  <div className="p-4 rounded-[4px] border border-dashed border-[#C6D2E6] text-center text-xs text-[#5C6B8A]">
                    No looms registered in {unitConfigByKey.get(draftUnit)?.plantName || draftUnit}{' '}
                    yet. Add looms first in the Loom Floor Register.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#ECEAE4] border border-[#D8E0EE] rounded-[4px]">
                    {unitLoomsForPicker.map((loom) => {
                      const checked = draftLoomIds.includes(loom.id);
                      const inOtherBundle = Boolean(
                        loom.bundleId && (!editingBundle || loom.bundleId !== editingBundle.id)
                      );
                      const widthLabel = loom.loomWidthInches || loom.loomSize;
                      return (
                        <label
                          key={loom.id}
                          className={`px-3 py-2 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors ${
                            checked ? 'bg-[#F0F4FF]' : 'bg-white hover:bg-[#F9FAFB]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLoomInDraft(loom.id)}
                              className="rounded border-[#C6D2E6] text-[#C8102E] shrink-0"
                            />
                            <span className="font-mono font-semibold text-[#14204A] whitespace-nowrap">
                              {loom.loomNumber}
                            </span>
                            <span className="text-[#44537A] truncate">
                              {loom.loomType}
                              {widthLabel ? ` · ${widthLabel}` : ''}
                              {loom.runningQuality ? ` · ${loom.runningQuality}` : ''}
                            </span>
                          </div>
                          <div className="text-[10px] shrink-0 text-right">
                            {inOtherBundle ? (
                              <span className="text-amber-700 font-medium">
                                In {loom.bundleName || 'another bundle'} (will move)
                              </span>
                            ) : loom.dayShiftOperator ? (
                              <span className="text-[#5C6B8A]">{loom.dayShiftOperator}</span>
                            ) : (
                              <span className="text-[#8A96B3]">Unbundled</span>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBundleModalOpen(false)}
                  className="btn-secondary px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBundle}
                  className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {savingBundle
                    ? 'Saving & Syncing...'
                    : editingBundle
                    ? 'Update Bundle & Sync Operators'
                    : 'Create Bundle & Sync Operators'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL B: BULK-LOG SHIFT PRODUCTION PER LOOM BUNDLE                */}
      {/* ================================================================= */}
      {bulkLogBundle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-[#14204A]">
                  Bulk Log Shift Production · {bulkLogBundle.bundleName}
                </h2>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  {unitConfigByKey.get(bulkLogBundle.unit)?.unitCode || bulkLogBundle.unit} ·{' '}
                  {unitConfigByKey.get(bulkLogBundle.unit)?.plantName || bulkLogBundle.unit} ·{' '}
                  Enter produced output across all {bulkRows.length} bundled looms in one step.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkLogBundle(null)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitBulkLog}
              className="flex-1 overflow-y-auto p-6 space-y-4"
            >
              {bulkFormError && (
                <div className="px-3.5 py-2.5 rounded-[4px] bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {bulkFormError}
                </div>
              )}

              {/* Shared Shift Header Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 p-3.5 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE]">
                <div>
                  <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    value={bulkDate}
                    onChange={(e) => setBulkDate(e.target.value)}
                    className="arcline-input text-xs font-mono w-full"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                    Shift *
                  </label>
                  <select
                    value={bulkShift}
                    onChange={(e) => handleBulkShiftSwitch(e.target.value as ProductionShift)}
                    className="arcline-input text-xs w-full"
                  >
                    {PRODUCTION_SHIFTS.map((sh) => (
                      <option key={sh} value={sh}>
                        {sh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                    Bundle Operator
                  </label>
                  <input
                    type="text"
                    list="loom-operator-suggestions"
                    value={bulkOperator}
                    onChange={(e) => setBulkOperator(e.target.value)}
                    placeholder="Operator name"
                    maxLength={120}
                    className="arcline-input text-xs w-full"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                    Supervisor
                  </label>
                  <input
                    type="text"
                    list="loom-supervisor-suggestions"
                    value={bulkSupervisor}
                    onChange={(e) => setBulkSupervisor(e.target.value)}
                    placeholder="Supervisor"
                    maxLength={120}
                    className="arcline-input text-xs w-full"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                    Default Unit
                  </label>
                  <select
                    value={bulkDefaultUnit}
                    onChange={(e) => {
                      const nextU = e.target.value as ProductionOutputUnit;
                      setBulkDefaultUnit(nextU);
                      setBulkRows((prev) => prev.map((r) => ({ ...r, outputUnit: nextU })));
                    }}
                    className="arcline-input text-xs w-full"
                  >
                    {PRODUCTION_OUTPUT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        All {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Per-Loom Tabular Entry Grid */}
              <div className="border border-[#D8E0EE] rounded-[4px] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[10px] font-semibold text-[#5C6B8A] uppercase tracking-wider">
                      <th className="py-2 px-3 w-8">Log</th>
                      <th className="py-2 px-3 whitespace-nowrap">Loom</th>
                      <th className="py-2 px-3 min-w-[155px]">Running Quality</th>
                      <th className="py-2 px-3 w-28">Beam #</th>
                      <th className="py-2 px-3 w-28 text-right">Produced Qty *</th>
                      <th className="py-2 px-3 w-20">Unit</th>
                      <th className="py-2 px-3 min-w-[140px]">Efficiency / Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE4]">
                    {bulkRows.map((row, idx) => (
                      <tr
                        key={row.loomId}
                        className={row.included ? 'bg-white' : 'bg-[#F8FAFD] opacity-60'}
                      >
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            checked={row.included}
                            onChange={(e) =>
                              setBulkRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, included: e.target.checked } : r
                                )
                              )
                            }
                            aria-label={`Include ${row.loomNumber}`}
                            className="rounded border-[#C6D2E6] text-[#C8102E]"
                          />
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[#14204A]">
                            {row.loomNumber}
                          </div>
                          <div className="text-[10px] text-[#5C6B8A]">
                            {row.loomType}
                            {row.loomWidth ? ` · ${row.loomWidth}` : ''}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            list="loom-quality-suggestions"
                            disabled={!row.included}
                            value={row.runningQuality}
                            onChange={(e) =>
                              setBulkRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, runningQuality: e.target.value } : r
                                )
                              )
                            }
                            placeholder="Quality name"
                            maxLength={140}
                            className="arcline-input py-1 text-xs w-full"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            disabled={!row.included}
                            value={row.beamNumber}
                            onChange={(e) =>
                              setBulkRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, beamNumber: e.target.value } : r
                                )
                              )
                            }
                            placeholder="BM-..."
                            maxLength={60}
                            className="arcline-input py-1 text-xs font-mono w-full"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={!row.included}
                            value={row.producedQty}
                            onChange={(e) =>
                              setBulkRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, producedQty: e.target.value } : r
                                )
                              )
                            }
                            placeholder="0.00"
                            className="arcline-input py-1 text-xs font-mono tabular-nums text-right w-full"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <select
                            disabled={!row.included}
                            value={row.outputUnit}
                            onChange={(e) =>
                              setBulkRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? {
                                        ...r,
                                        outputUnit: e.target.value as ProductionOutputUnit,
                                      }
                                    : r
                                )
                              )
                            }
                            className="arcline-input py-1 text-xs w-full"
                          >
                            {PRODUCTION_OUTPUT_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            disabled={!row.included}
                            value={row.downtimeRemarks}
                            onChange={(e) =>
                              setBulkRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, downtimeRemarks: e.target.value } : r
                                )
                              )
                            }
                            placeholder="e.g. 90% eff / warp stop"
                            maxLength={400}
                            className="arcline-input py-1 text-xs w-full"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Combined Bundle Summary & Submit Footer */}
              <div className="pt-3 border-t border-[#D8E0EE] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#44537A] flex flex-wrap items-center gap-2 font-mono tabular-nums">
                  <span>
                    Entries ready:{' '}
                    <strong className="text-[#14204A]">
                      {bulkSummary.enteredCount}/{bulkSummary.selectedCount}
                    </strong>
                  </span>
                  {bulkSummary.totalMtr > 0 && (
                    <>
                      <span className="text-[#C6D2E6]">·</span>
                      <span>
                        Bundle Total:{' '}
                        <strong className="text-emerald-700">
                          {bulkSummary.totalMtr.toLocaleString('en-IN')} Mtr
                        </strong>
                      </span>
                    </>
                  )}
                  {bulkSummary.totalOther > 0 && (
                    <>
                      <span className="text-[#C6D2E6]">·</span>
                      <span>
                        Other Units:{' '}
                        <strong className="text-[#14204A]">
                          {bulkSummary.totalOther.toLocaleString('en-IN')}
                        </strong>
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkLogBundle(null)}
                    className="btn-secondary px-3.5 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingBulkLog || bulkSummary.enteredCount === 0}
                    className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    {savingBulkLog
                      ? 'Saving Shift Logs...'
                      : `Save ${bulkSummary.enteredCount} Shift ${
                          bulkSummary.enteredCount === 1 ? 'Log' : 'Logs'
                        }`}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
