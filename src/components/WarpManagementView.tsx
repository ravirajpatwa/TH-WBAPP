import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Factory,
  Layers,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CreateWarpBeamInput,
  formatWarpBeamNumber,
  getRolePermissions,
  getWarpBeamStatusDotClass,
  getWarpBeamStatusTextClass,
  GlobalCounter,
  IssueWarpBeamToLoomInput,
  LoomRecord,
  ManufacturingUnit,
  ManufacturingUnitConfig,
  REED_SPACE_SUGGESTIONS,
  UserRole,
  WARP_BEAM_STATUSES,
  WARP_LENGTH_UNITS,
  WarpBeam,
  WarpBeamStatus,
  WarpLengthUnit,
  YARN_COUNT_SUGGESTIONS,
} from '../types';

interface WarpManagementViewProps {
  role: UserRole;
  warpCounter: GlobalCounter;
  beams: WarpBeam[];
  manufacturingUnits: ManufacturingUnitConfig[];
  looms: LoomRecord[];
  catalogItems: CatalogItem[];
  warperSuggestions: string[];
  onCreateBeam: (input: CreateWarpBeamInput) => Promise<WarpBeam>;
  onUpdateBeam: (existing: WarpBeam, input: CreateWarpBeamInput) => Promise<void>;
  onIssueToLoom: (beam: WarpBeam, input: IssueWarpBeamToLoomInput) => Promise<void>;
  onUpdateStatus: (beam: WarpBeam, nextStatus: WarpBeamStatus) => Promise<void>;
  onDeleteBeam: (beam: WarpBeam) => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
  openNewSignal?: number;
  onClearOpenNewSignal?: () => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
}

interface BeamFormState {
  status: WarpBeamStatus;
  warpNumber: string;
  quality: string;
  beamDate: string;
  millUnit: ManufacturingUnit;
  quantityPairs: string;
  length: string;
  lengthUnit: WarpLengthUnit;
  grossWeight: string;
  beamPipeWeight: string;
  netWeight: string;
  manualNetOverride: boolean;
  reedSpace: string;
  noOfThreads: string;
  yarnCount: string;
  warperName: string;
  loomId: string;
  loomNumber: string;
  runningQuality: string;
  issuedToLoomDate: string;
  syncToLoom: boolean;
  remarks: string;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatWeight(val: number): string {
  const safe = Number(val) || 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function calcNetWeightStr(grossStr: string, pipeStr: string): string {
  const g = parseFloat(grossStr);
  const p = parseFloat(pipeStr);
  if (!Number.isFinite(g) && !Number.isFinite(p)) return '';
  const safeG = Number.isFinite(g) ? Math.max(0, g) : 0;
  const safeP = Number.isFinite(p) ? Math.max(0, p) : 0;
  const net = Math.max(0, Math.round((safeG - safeP) * 100) / 100);
  return String(net);
}

function buildEmptyForm(defaultUnit: ManufacturingUnit): BeamFormState {
  const today = getTodayIso();
  return {
    status: 'In Stock',
    warpNumber: '',
    quality: '',
    beamDate: today,
    millUnit: defaultUnit,
    quantityPairs: '',
    length: '',
    lengthUnit: 'Mtr',
    grossWeight: '',
    beamPipeWeight: '',
    netWeight: '',
    manualNetOverride: false,
    reedSpace: '',
    noOfThreads: '',
    yarnCount: '',
    warperName: '',
    loomId: '',
    loomNumber: '',
    runningQuality: '',
    issuedToLoomDate: today,
    syncToLoom: true,
    remarks: '',
  };
}

export const WarpManagementView: React.FC<WarpManagementViewProps> = ({
  role,
  warpCounter,
  beams,
  manufacturingUnits,
  looms,
  catalogItems,
  warperSuggestions,
  onCreateBeam,
  onUpdateBeam,
  onIssueToLoom,
  onUpdateStatus,
  onDeleteBeam,
  onNotify,
  openNewSignal,
  onClearOpenNewSignal,
  onOpenItemProfile,
}) => {
  const perms = getRolePermissions(role);
  const canDelete = perms.isAdminOrAbove;

  const [selectedUnit, setSelectedUnit] = useState<'ALL' | ManufacturingUnit>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WarpBeamStatus>('ALL');
  const [qualityFilter, setQualityFilter] = useState<string>('ALL');
  const [warperFilter, setWarperFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Create / Edit Beam Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingBeam, setEditingBeam] = useState<WarpBeam | null>(null);
  const [form, setForm] = useState<BeamFormState>(() => buildEmptyForm('Unit 1'));
  const [savingBeam, setSavingBeam] = useState(false);

  // Issue to Powerloom Modal
  const [issuingBeam, setIssuingBeam] = useState<WarpBeam | null>(null);
  const [issueMillUnit, setIssueMillUnit] = useState<ManufacturingUnit>('Unit 1');
  const [issueLoomId, setIssueLoomId] = useState('');
  const [issueLoomNumber, setIssueLoomNumber] = useState('');
  const [issueQuality, setIssueQuality] = useState('');
  const [issueDate, setIssueDate] = useState(getTodayIso());
  const [issueSyncLoom, setIssueSyncLoom] = useState(true);
  const [issueRemarks, setIssueRemarks] = useState('');
  const [issuingLoading, setIssuingLoading] = useState(false);

  // Inspection Sheet
  const [inspectBeamId, setInspectBeamId] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<WarpBeam | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Quick status action busy id
  const [busyBeamId, setBusyBeamId] = useState<string | null>(null);

  const unitMap = useMemo(() => {
    const map = new Map<ManufacturingUnit, ManufacturingUnitConfig>();
    for (const u of manufacturingUnits) {
      map.set(u.unitKey, u);
    }
    return map;
  }, [manufacturingUnits]);

  const formatUnitShort = (unitKey: ManufacturingUnit) => {
    const cfg = unitMap.get(unitKey);
    if (!cfg) return unitKey;
    return cfg.plantName && cfg.plantName !== cfg.unitCode
      ? `${cfg.unitCode} · ${cfg.plantName}`
      : cfg.unitCode || unitKey;
  };

  const nextAutoBeamPreview = useMemo(
    () => formatWarpBeamNumber(warpCounter.nextGlobalSeq || 1001, warpCounter.prefix || 'BM'),
    [warpCounter]
  );

  const combinedWarperOptions = useMemo(() => {
    const set = new Set<string>();
    for (const w of warperSuggestions) {
      if (w.trim()) set.add(w.trim());
    }
    for (const b of beams) {
      if (b.warperName.trim()) set.add(b.warperName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [warperSuggestions, beams]);

  const beamQualityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of catalogItems) {
      const label = (item.displayName || item.name || '').trim();
      if (label) set.add(label);
    }
    for (const b of beams) {
      if (b.quality.trim()) set.add(b.quality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [catalogItems, beams]);

  const qualityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of catalogItems) {
      const label = (item.displayName || item.name || '').trim();
      if (label) set.add(label);
    }
    for (const loom of looms) {
      if (loom.runningQuality.trim()) set.add(loom.runningQuality.trim());
    }
    for (const b of beams) {
      if (b.runningQuality.trim()) set.add(b.runningQuality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [catalogItems, looms, beams]);

  const unitStats = useMemo(() => {
    const map = new Map<
      ManufacturingUnit,
      { total: number; stock: number; loaded: number; netWt: number }
    >();
    for (const cfg of manufacturingUnits) {
      map.set(cfg.unitKey, { total: 0, stock: 0, loaded: 0, netWt: 0 });
    }
    for (const b of beams) {
      const entry = map.get(b.millUnit);
      if (!entry) continue;
      entry.total += 1;
      if (b.status === 'In Stock') entry.stock += 1;
      if (b.status === 'Loaded on Powerloom') entry.loaded += 1;
      entry.netWt += Number(b.netWeight) || 0;
    }
    return map;
  }, [beams, manufacturingUnits]);

  const filteredBeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return beams.filter((b) => {
      if (selectedUnit !== 'ALL' && b.millUnit !== selectedUnit) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (qualityFilter !== 'ALL' && b.quality.trim() !== qualityFilter) return false;
      if (warperFilter !== 'ALL' && b.warperName.trim() !== warperFilter) return false;
      if (!q) return true;
      const unitCfg = unitMap.get(b.millUnit);
      const haystack = [
        b.beamNumber,
        b.warpNumber,
        b.quality,
        b.yarnCount,
        b.warperName,
        b.reedSpace,
        b.loomNumber,
        b.runningQuality,
        b.millUnit,
        unitCfg?.unitCode || '',
        unitCfg?.plantName || '',
        b.remarks,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [beams, selectedUnit, statusFilter, qualityFilter, warperFilter, search, unitMap]);

  const kpis = useMemo(() => {
    const scope =
      selectedUnit === 'ALL' ? beams : beams.filter((b) => b.millUnit === selectedUnit);
    let inStockCount = 0;
    let inStockNetWt = 0;
    let loadedCount = 0;
    let loadedNetWt = 0;
    let completedCount = 0;
    let totalPairs = 0;
    let totalNetWt = 0;
    let totalGrossWt = 0;

    for (const b of scope) {
      const net = Number(b.netWeight) || 0;
      const gross = Number(b.grossWeight) || 0;
      totalPairs += Number(b.quantityPairs) || 0;
      totalNetWt += net;
      totalGrossWt += gross;
      if (b.status === 'In Stock') {
        inStockCount += 1;
        inStockNetWt += net;
      } else if (b.status === 'Loaded on Powerloom') {
        loadedCount += 1;
        loadedNetWt += net;
      } else {
        completedCount += 1;
      }
    }

    return {
      totalBeams: scope.length,
      inStockCount,
      inStockNetWt: Math.round(inStockNetWt * 100) / 100,
      loadedCount,
      loadedNetWt: Math.round(loadedNetWt * 100) / 100,
      completedCount,
      totalPairs: Math.round(totalPairs * 100) / 100,
      totalNetWt: Math.round(totalNetWt * 100) / 100,
      totalGrossWt: Math.round(totalGrossWt * 100) / 100,
    };
  }, [beams, selectedUnit]);

  const inspectBeam = useMemo(
    () => beams.find((b) => b.id === inspectBeamId) || null,
    [beams, inspectBeamId]
  );

  // Powerlooms available for the selected millUnit in the drawer (unit looms first, then others)
  const drawerUnitLooms = useMemo(
    () => looms.filter((l) => l.unit === form.millUnit),
    [looms, form.millUnit]
  );
  const drawerOtherLooms = useMemo(
    () => looms.filter((l) => l.unit !== form.millUnit),
    [looms, form.millUnit]
  );

  const issueUnitLooms = useMemo(
    () => looms.filter((l) => l.unit === issueMillUnit),
    [looms, issueMillUnit]
  );
  const issueOtherLooms = useMemo(
    () => looms.filter((l) => l.unit !== issueMillUnit),
    [looms, issueMillUnit]
  );

  function openCreateDrawer(defaultStatus: WarpBeamStatus = 'In Stock') {
    const unit: ManufacturingUnit = selectedUnit === 'ALL' ? 'Unit 1' : selectedUnit;
    setEditingBeam(null);
    setForm({
      ...buildEmptyForm(unit),
      status: defaultStatus,
    });
    setDrawerOpen(true);
  }

  useEffect(() => {
    if (openNewSignal && openNewSignal > 0 && perms.isStaff) {
      openCreateDrawer('In Stock');
      onClearOpenNewSignal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSignal, perms.isStaff]);

  function openEditDrawer(beam: WarpBeam) {
    const expectedNet = Math.max(
      0,
      Math.round(((Number(beam.grossWeight) || 0) - (Number(beam.beamPipeWeight) || 0)) * 100) / 100
    );
    const isCustomNet = Math.abs((Number(beam.netWeight) || 0) - expectedNet) > 0.01;
    setEditingBeam(beam);
    setForm({
      status: beam.status,
      warpNumber: beam.warpNumber || '',
      quality: beam.quality || '',
      beamDate: beam.beamDate || getTodayIso(),
      millUnit: beam.millUnit,
      quantityPairs: beam.quantityPairs ? String(beam.quantityPairs) : '',
      length: beam.length ? String(beam.length) : '',
      lengthUnit: beam.lengthUnit || 'Mtr',
      grossWeight: beam.grossWeight ? String(beam.grossWeight) : '',
      beamPipeWeight: beam.beamPipeWeight ? String(beam.beamPipeWeight) : '',
      netWeight: beam.netWeight ? String(beam.netWeight) : '',
      manualNetOverride: isCustomNet,
      reedSpace: beam.reedSpace || '',
      noOfThreads: beam.noOfThreads ? String(beam.noOfThreads) : '',
      yarnCount: beam.yarnCount || '',
      warperName: beam.warperName || '',
      loomId: beam.loomId || '',
      loomNumber: beam.loomNumber || '',
      runningQuality: beam.runningQuality || '',
      issuedToLoomDate: beam.issuedToLoomDate || beam.beamDate || getTodayIso(),
      syncToLoom: true,
      remarks: beam.remarks || '',
    });
    setDrawerOpen(true);
  }

  function openIssueModal(beam: WarpBeam) {
    setIssuingBeam(beam);
    setIssueMillUnit(beam.millUnit);
    setIssueLoomId(beam.loomId || '');
    setIssueLoomNumber(beam.loomNumber || '');
    setIssueQuality(beam.runningQuality || '');
    setIssueDate(getTodayIso());
    setIssueSyncLoom(true);
    setIssueRemarks(beam.remarks || '');
  }

  function handleGrossChange(nextGross: string) {
    setForm((prev) => ({
      ...prev,
      grossWeight: nextGross,
      netWeight: prev.manualNetOverride
        ? prev.netWeight
        : calcNetWeightStr(nextGross, prev.beamPipeWeight),
    }));
  }

  function handlePipeChange(nextPipe: string) {
    setForm((prev) => ({
      ...prev,
      beamPipeWeight: nextPipe,
      netWeight: prev.manualNetOverride
        ? prev.netWeight
        : calcNetWeightStr(prev.grossWeight, nextPipe),
    }));
  }

  function handleDrawerLoomPick(pickedLoomId: string) {
    if (!pickedLoomId) {
      setForm((prev) => ({ ...prev, loomId: '' }));
      return;
    }
    const found = looms.find((l) => l.id === pickedLoomId);
    if (!found) return;
    setForm((prev) => ({
      ...prev,
      loomId: found.id,
      loomNumber: found.loomNumber,
      millUnit: found.unit,
      runningQuality: prev.runningQuality.trim() || found.runningQuality || '',
    }));
  }

  function handleIssueLoomPick(pickedLoomId: string) {
    if (!pickedLoomId) {
      setIssueLoomId('');
      return;
    }
    const found = looms.find((l) => l.id === pickedLoomId);
    if (!found) return;
    setIssueLoomId(found.id);
    setIssueLoomNumber(found.loomNumber);
    setIssueMillUnit(found.unit);
    if (!issueQuality.trim() && found.runningQuality) {
      setIssueQuality(found.runningQuality);
    }
  }

  async function handleSaveBeam(e: React.FormEvent) {
    e.preventDefault();
    const grossNum = parseFloat(form.grossWeight) || 0;
    const pipeNum = parseFloat(form.beamPipeWeight) || 0;
    const netNum = form.manualNetOverride
      ? parseFloat(form.netWeight) || 0
      : Math.max(0, Math.round((grossNum - pipeNum) * 100) / 100);
    const pairsNum = parseFloat(form.quantityPairs) || 0;
    const lengthNum = parseFloat(form.length) || 0;
    const threadsNum = Math.max(0, Math.round(parseFloat(form.noOfThreads) || 0));

    if (!form.quality.trim()) {
      onNotify('Quality is required for every warp beam. Pick from Items Catalog or type a custom quality.', 'error');
      return;
    }

    if (!form.warpNumber.trim() && !form.yarnCount.trim()) {
      onNotify('Enter at least Warp Number or Yarn Count before saving.', 'error');
      return;
    }

    if (
      form.status === 'Loaded on Powerloom' &&
      !form.loomId.trim() &&
      !form.loomNumber.trim()
    ) {
      onNotify(
        'Select a Powerloom or enter a Powerloom number when beam placement is Input to Powerloom.',
        'error'
      );
      return;
    }

    if (pipeNum > grossNum && grossNum > 0 && !form.manualNetOverride) {
      onNotify('Weight of Beam Pipe cannot exceed Gross Weight.', 'error');
      return;
    }

    const payload: CreateWarpBeamInput = {
      status: form.status,
      warpNumber: form.warpNumber.trim(),
      quality: form.quality.trim(),
      beamDate: form.beamDate || getTodayIso(),
      millUnit: form.millUnit,
      quantityPairs: pairsNum,
      length: lengthNum,
      lengthUnit: form.lengthUnit,
      grossWeight: grossNum,
      beamPipeWeight: pipeNum,
      netWeight: netNum,
      reedSpace: form.reedSpace.trim(),
      noOfThreads: threadsNum,
      yarnCount: form.yarnCount.trim(),
      warperName: form.warperName.trim(),
      loomId: form.status === 'Loaded on Powerloom' ? form.loomId.trim() : '',
      loomNumber: form.status === 'Loaded on Powerloom' ? form.loomNumber.trim() : '',
      runningQuality: form.runningQuality.trim(),
      issuedToLoomDate:
        form.status === 'Loaded on Powerloom'
          ? form.issuedToLoomDate || form.beamDate || getTodayIso()
          : '',
      syncToLoom: form.syncToLoom,
      remarks: form.remarks.trim(),
    };

    setSavingBeam(true);
    try {
      if (editingBeam) {
        await onUpdateBeam(editingBeam, payload);
      } else {
        await onCreateBeam(payload);
      }
      setDrawerOpen(false);
      setEditingBeam(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to save warp beam record.',
        'error'
      );
    } finally {
      setSavingBeam(false);
    }
  }

  async function handleConfirmIssueToLoom(e: React.FormEvent) {
    e.preventDefault();
    if (!issuingBeam) return;
    if (!issueLoomId.trim() && !issueLoomNumber.trim()) {
      onNotify('Select a Powerloom or enter a Powerloom number.', 'error');
      return;
    }

    setIssuingLoading(true);
    try {
      await onIssueToLoom(issuingBeam, {
        millUnit: issueMillUnit,
        loomId: issueLoomId.trim(),
        loomNumber: issueLoomNumber.trim(),
        runningQuality: issueQuality.trim(),
        issuedToLoomDate: issueDate || getTodayIso(),
        syncToLoom: issueSyncLoom,
        remarks: issueRemarks.trim(),
      });
      setIssuingBeam(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to issue beam to powerloom.',
        'error'
      );
    } finally {
      setIssuingLoading(false);
    }
  }

  async function handleQuickStatus(beam: WarpBeam, nextStatus: WarpBeamStatus) {
    setBusyBeamId(beam.id);
    try {
      await onUpdateStatus(beam, nextStatus);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update beam status.',
        'error'
      );
    } finally {
      setBusyBeamId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteBeam(deleteTarget);
      if (inspectBeamId === deleteTarget.id) setInspectBeamId(null);
      setDeleteTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to delete warp beam.',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  }

  function handleExportCsv() {
    const headers = [
      'Beam Number',
      'Warp Number',
      'Quality',
      'Date',
      'Mill Unit',
      'Placement / Status',
      'Powerloom #',
      'Loaded Date',
      'Quantity (Pairs)',
      'Length',
      'Length Unit',
      'Gross Weight (Kg)',
      'Beam Pipe Weight (Kg)',
      'Net Weight (Kg)',
      'Reed Space',
      'No. of Threads',
      'Yarn Count',
      'Warper Name',
      'Powerloom Running Quality',
      'Remarks',
    ];
    const rows = filteredBeams.map((b) =>
      [
        b.beamNumber,
        `"${(b.warpNumber || '').replace(/"/g, '""')}"`,
        `"${(b.quality || '').replace(/"/g, '""')}"`,
        b.beamDate,
        `"${formatUnitShort(b.millUnit).replace(/"/g, '""')}"`,
        b.status,
        `"${(b.loomNumber || '').replace(/"/g, '""')}"`,
        b.issuedToLoomDate || '',
        b.quantityPairs,
        b.length,
        b.lengthUnit,
        b.grossWeight,
        b.beamPipeWeight,
        b.netWeight,
        `"${(b.reedSpace || '').replace(/"/g, '""')}"`,
        b.noOfThreads,
        `"${(b.yarnCount || '').replace(/"/g, '""')}"`,
        `"${(b.warperName || '').replace(/"/g, '""')}"`,
        `"${(b.runningQuality || '').replace(/"/g, '""')}"`,
        `"${(b.remarks || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Warp_Beams_Register_${getTodayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filteredBeams.length} warp beam records to CSV.`);
  }

  const pipeExceedsGross =
    (parseFloat(form.beamPipeWeight) || 0) > (parseFloat(form.grossWeight) || 0) &&
    (parseFloat(form.grossWeight) || 0) > 0;

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#D8E0EE] rounded-[4px] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Total Warp Beams
            </span>
            <Layers className="w-4 h-4 text-[#5C6B8A]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-[#14204A]">
              {kpis.totalBeams}
            </span>
            <span className="font-mono tabular-nums text-xs text-[#5C6B8A]">
              {kpis.totalPairs.toLocaleString('en-IN')} pairs
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#5C6B8A]">
            Next Auto Beam #: <span className="font-mono font-semibold text-[#14204A]">{nextAutoBeamPreview}</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-[4px] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              In Beam Stock
            </span>
            <Package className="w-4 h-4 text-[#C8102E]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-[#C8102E]">
              {kpis.inStockCount}
            </span>
            <span className="font-mono tabular-nums text-xs text-[#44537A]">
              {formatWeight(kpis.inStockNetWt)} Kg net
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#5C6B8A]">
            Ready to issue to powerlooms
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-[4px] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Loaded on Powerloom
            </span>
            <Factory className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-emerald-700">
              {kpis.loadedCount}
            </span>
            <span className="font-mono tabular-nums text-xs text-[#44537A]">
              {formatWeight(kpis.loadedNetWt)} Kg net
            </span>
          </div>
          <div className="mt-1 text-[11px] text-[#5C6B8A]">
            {kpis.completedCount} completed / woven out
          </div>
        </div>

        <div className="bg-white border border-[#D8E0EE] rounded-[4px] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Total Net Yarn Weight
            </span>
            <span className="text-[11px] font-mono text-[#5C6B8A]">Kg</span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-[#14204A]">
              {formatWeight(kpis.totalNetWt)}
            </span>
            <span className="text-xs text-[#5C6B8A]">Kg</span>
          </div>
          <div className="mt-1 text-[11px] text-[#5C6B8A] font-mono tabular-nums">
            Gross: {formatWeight(kpis.totalGrossWt)} Kg
          </div>
        </div>
      </div>

      {/* 7 Mill Units Filter Strip */}
      <div className="bg-white border border-[#D8E0EE] rounded-[4px] p-3">
        <div className="flex items-center justify-between mb-2.5 px-1">
          <span className="text-xs font-semibold text-[#14204A]">
            Mill Units (7 Manufacturing Plants)
          </span>
          {selectedUnit !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedUnit('ALL')}
              className="text-xs text-[#C8102E] hover:underline font-medium whitespace-nowrap"
            >
              Show All 7 Units
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
          <button
            type="button"
            onClick={() => setSelectedUnit('ALL')}
            className={`text-left px-3 py-2 rounded-[4px] border transition-colors ${
              selectedUnit === 'ALL'
                ? 'bg-[#FDF2F4] border-[#C8102E] text-[#14204A]'
                : 'bg-[#F4F6FA] border-[#D8E0EE] hover:bg-white text-[#44537A]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold text-[#C8102E]">ALL</span>
              <span className="font-mono tabular-nums text-xs font-semibold text-[#14204A]">
                {beams.length}
              </span>
            </div>
            <div className="text-[11px] font-medium truncate mt-0.5">All 7 Plants</div>
          </button>

          {manufacturingUnits.map((u) => {
            const st = unitStats.get(u.unitKey) || { total: 0, stock: 0, loaded: 0, netWt: 0 };
            const active = selectedUnit === u.unitKey;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUnit(u.unitKey)}
                className={`text-left px-3 py-2 rounded-[4px] border transition-colors ${
                  active
                    ? 'bg-[#FDF2F4] border-[#C8102E] text-[#14204A]'
                    : 'bg-[#F4F6FA] border-[#D8E0EE] hover:bg-white text-[#44537A]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-semibold text-[#14204A] truncate">
                    {u.unitCode}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                    {st.stock}S · {st.loaded}L
                  </span>
                </div>
                <div className="text-[11px] text-[#44537A] truncate mt-0.5" title={u.plantName}>
                  {u.plantName}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Toolbar + Table Container */}
      <div className="bg-white border border-[#D8E0EE] rounded-[4px] overflow-hidden">
        {/* Toolbar */}
        <div className="p-3.5 border-b border-[#D8E0EE] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex items-center gap-1 bg-[#EDF1F8] p-1 rounded-[4px] overflow-x-auto">
            {(['ALL', ...WARP_BEAM_STATUSES] as const).map((st) => {
              const active = statusFilter === st;
              const label =
                st === 'ALL'
                  ? 'All Beams'
                  : st === 'Loaded on Powerloom'
                  ? 'On Powerloom'
                  : st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-[4px] text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-white text-[#14204A] shadow-[0_1px_2px_rgba(16,24,40,0.06)]'
                      : 'text-[#5C6B8A] hover:text-[#14204A]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Search, Quality Filter, Warper Filter & Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search beam #, warp #, quality, yarn, loom..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
              />
            </div>

            <select
              value={qualityFilter}
              onChange={(e) => setQualityFilter(e.target.value)}
              aria-label="Filter by quality"
              className="h-9 px-2.5 max-w-[190px] text-xs bg-white border border-[#C6D2E6] rounded-[4px] text-[#2D3B63] focus:outline-none focus:border-[#C8102E]"
            >
              <option value="ALL">All Qualities</option>
              {beamQualityOptions.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>

            <select
              value={warperFilter}
              onChange={(e) => setWarperFilter(e.target.value)}
              aria-label="Filter by warper"
              className="h-9 px-2.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px] text-[#2D3B63] focus:outline-none focus:border-[#C8102E]"
            >
              <option value="ALL">All Warpers</option>
              {combinedWarperOptions.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3 rounded-[4px] border border-[#C6D2E6] bg-white hover:bg-[#F4F6FA] text-xs font-medium text-[#2D3B63] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => openCreateDrawer('In Stock')}
              className="h-9 px-3.5 rounded-[4px] bg-[#1B2A5E] hover:bg-[#243673] text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Warp Beam</span>
            </button>
          </div>
        </div>

        {/* Data Table */}
        {filteredBeams.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Layers className="w-8 h-8 text-[#8A96B3] mx-auto mb-2.5" />
            <div className="text-sm font-semibold text-[#14204A]">
              {beams.length === 0
                ? 'No warp beams logged yet'
                : 'No warp beams match your active filters'}
            </div>
            <p className="text-xs text-[#5C6B8A] mt-1 max-w-md mx-auto">
              {beams.length === 0
                ? `Create your first warp beam (${nextAutoBeamPreview}) in Beam Stock or directly as Input to Powerloom.`
                : 'Try clearing the search query, status tab, or Mill Unit filter.'}
            </p>
            {beams.length === 0 && (
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openCreateDrawer('In Stock')}
                  className="h-9 px-4 rounded-[4px] bg-[#1B2A5E] hover:bg-[#243673] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Beam to Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateDrawer('Loaded on Powerloom')}
                  className="h-9 px-4 rounded-[4px] border border-[#C6D2E6] bg-white hover:bg-[#F4F6FA] text-[#2D3B63] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Factory className="w-3.5 h-3.5" />
                  <span>Input Directly to Powerloom</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                  <th className="py-2.5 px-4 whitespace-nowrap">Beam # &amp; Warp #</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Quality</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Mill Unit &amp; Placement</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Qty (Pairs) &amp; Length</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Weight (Kg)</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Reed · Threads · Yarn</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Warper</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF7] text-xs">
                {filteredBeams.map((beam) => {
                  const isBusy = busyBeamId === beam.id;
                  return (
                    <tr
                      key={beam.id}
                      className="hover:bg-[#F8FAFD] transition-colors"
                    >
                      {/* Beam # & Warp # */}
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectBeamId(beam.id)}
                          className="font-mono font-semibold text-[#C8102E] hover:underline text-left block"
                        >
                          {beam.beamNumber}
                        </button>
                        <div className="text-[11px] text-[#2D3B63] mt-0.5 font-mono">
                          Warp: {beam.warpNumber || '—'}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                          {beam.beamDate}
                        </div>
                      </td>

                      {/* Dedicated Beam Quality */}
                      <td className="py-3 px-3 align-top">
                        {beam.quality && onOpenItemProfile ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenItemProfile({ itemName: beam.quality });
                            }}
                            title={`Open ${beam.quality} item profile`}
                            className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 max-w-[190px] truncate block text-left cursor-pointer"
                          >
                            {beam.quality}
                          </button>
                        ) : (
                          <div
                            className="font-medium text-[#14204A] max-w-[190px] truncate"
                            title={beam.quality || undefined}
                          >
                            {beam.quality || '—'}
                          </div>
                        )}
                      </td>

                      {/* Mill Unit & Placement */}
                      <td className="py-3 px-3 align-top">
                        <div className="font-medium text-[#14204A] whitespace-nowrap">
                          {formatUnitShort(beam.millUnit)}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${getWarpBeamStatusDotClass(
                              beam.status
                            )}`}
                          />
                          <span
                            className={`text-[11px] font-medium ${getWarpBeamStatusTextClass(
                              beam.status
                            )}`}
                          >
                            {beam.status === 'Loaded on Powerloom'
                              ? `Powerloom: ${beam.loomNumber || 'Assigned'}`
                              : beam.status}
                          </span>
                        </div>
                        {beam.status === 'Loaded on Powerloom' && beam.issuedToLoomDate && (
                          <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums mt-0.5">
                            Loaded {beam.issuedToLoomDate}
                          </div>
                        )}
                      </td>

                      {/* Qty (Pairs) & Length */}
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap font-mono tabular-nums">
                        <div className="font-semibold text-[#14204A]">
                          {beam.quantityPairs.toLocaleString('en-IN')} Pairs
                        </div>
                        <div className="text-[11px] text-[#44537A] mt-0.5">
                          {beam.length.toLocaleString('en-IN')} {beam.lengthUnit}
                        </div>
                      </td>

                      {/* Gross / Pipe / Net Weight */}
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap font-mono tabular-nums">
                        <div className="font-semibold text-[#14204A]">
                          Net {formatWeight(beam.netWeight)} Kg
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                          Gr {formatWeight(beam.grossWeight)} · Pipe {formatWeight(beam.beamPipeWeight)}
                        </div>
                      </td>

                      {/* Reed Space · No. of Threads · Yarn Count */}
                      <td className="py-3 px-3 align-top">
                        <div className="font-medium text-[#14204A]">
                          {beam.yarnCount || '—'}
                        </div>
                        <div className="text-[11px] text-[#44537A] font-mono tabular-nums mt-0.5 whitespace-nowrap">
                          RS: {beam.reedSpace || '—'} · {beam.noOfThreads.toLocaleString('en-IN')} ends
                        </div>
                        {beam.runningQuality && (
                          <div
                            className="text-[11px] text-[#5C6B8A] truncate max-w-[200px] mt-0.5"
                            title={`Powerloom Running Quality: ${beam.runningQuality}`}
                          >
                            Loom Quality:{' '}
                            {onOpenItemProfile ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenItemProfile({ itemName: beam.runningQuality });
                                }}
                                title={`Open ${beam.runningQuality} item profile`}
                                className="font-medium text-[#2D3B63] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                              >
                                {beam.runningQuality}
                              </button>
                            ) : (
                              beam.runningQuality
                            )}
                          </div>
                        )}
                      </td>

                      {/* Warper */}
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="text-[#14204A] font-medium">
                          {beam.warperName || '—'}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {beam.status === 'In Stock' && (
                            <button
                              type="button"
                              onClick={() => openIssueModal(beam)}
                              className="h-7 px-2.5 rounded-[7px] bg-[#FDF2F4] hover:bg-[#FDE68A] text-[#C8102E] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                              title="Issue stock beam to a Powerloom"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Issue to Loom</span>
                            </button>
                          )}

                          {beam.status === 'Loaded on Powerloom' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickStatus(beam, 'Completed')}
                                className="h-7 px-2.5 rounded-[7px] bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                                title="Mark beam woven out / completed"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Complete</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickStatus(beam, 'In Stock')}
                                className="h-7 px-2 rounded-[7px] border border-[#C6D2E6] bg-white hover:bg-[#F4F6FA] text-[#44537A] text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                                title="Return beam back to stock"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Stock</span>
                              </button>
                            </>
                          )}

                          {beam.status === 'Completed' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickStatus(beam, 'In Stock')}
                              className="h-7 px-2 rounded-[7px] border border-[#C6D2E6] bg-white hover:bg-[#F4F6FA] text-[#44537A] text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                              title="Move back to stock"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reopen</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setInspectBeamId(beam.id)}
                            className="h-7 w-7 rounded-[7px] border border-[#D8E0EE] bg-white hover:bg-[#EDF1F8] text-[#44537A] inline-flex items-center justify-center"
                            title="Inspect beam specs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditDrawer(beam)}
                            className="h-7 w-7 rounded-[7px] border border-[#D8E0EE] bg-white hover:bg-[#EDF1F8] text-[#44537A] inline-flex items-center justify-center"
                            title="Edit beam details"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(beam)}
                              className="h-7 w-7 rounded-[7px] border border-[#D8E0EE] bg-white hover:bg-rose-50 hover:border-rose-200 text-[#5C6B8A] hover:text-rose-600 inline-flex items-center justify-center"
                              title="Delete beam"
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

      {/* ================================================================= */}
      {/* Create / Edit Warp Beam Slide-Over Drawer                          */}
      {/* ================================================================= */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => !savingBeam && setDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-[#D8E0EE]">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-[#14204A]">
                  {editingBeam ? 'Edit Warp Beam' : 'New Warp Beam Entry'}
                </h2>
                <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex items-center gap-2">
                  <span>Beam Number:</span>
                  <span className="font-mono font-semibold text-[#C8102E]">
                    {editingBeam ? editingBeam.beamNumber : nextAutoBeamPreview}
                  </span>
                  {!editingBeam && (
                    <span className="text-[#8A96B3]">(auto-generated on save)</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={savingBeam}
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-[4px] text-[#5C6B8A] hover:bg-[#EDF1F8] hover:text-[#14204A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Body */}
            <form
              id="warp-beam-form"
              onSubmit={handleSaveBeam}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
            >
              {/* Placement Toggle: In Stock vs Input to Powerloom */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#44537A] mb-2">
                  Beam Placement
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, status: 'In Stock' }))}
                    className={`p-3 rounded-[4px] border text-left transition-colors ${
                      form.status === 'In Stock'
                        ? 'bg-[#FDF2F4] border-[#C8102E]'
                        : 'bg-white border-[#C6D2E6] hover:bg-[#F4F6FA]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Package
                        className={`w-4 h-4 ${
                          form.status === 'In Stock' ? 'text-[#C8102E]' : 'text-[#5C6B8A]'
                        }`}
                      />
                      <span className="text-xs font-semibold text-[#14204A]">
                        At Beam Stock
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5C6B8A] mt-1">
                      Keep prepared beam in stock ready for future loom mounting.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        status: 'Loaded on Powerloom',
                        issuedToLoomDate: p.issuedToLoomDate || p.beamDate || getTodayIso(),
                      }))
                    }
                    className={`p-3 rounded-[4px] border text-left transition-colors ${
                      form.status === 'Loaded on Powerloom'
                        ? 'bg-emerald-50 border-emerald-600'
                        : 'bg-white border-[#C6D2E6] hover:bg-[#F4F6FA]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Factory
                        className={`w-4 h-4 ${
                          form.status === 'Loaded on Powerloom'
                            ? 'text-emerald-700'
                            : 'text-[#5C6B8A]'
                        }`}
                      />
                      <span className="text-xs font-semibold text-[#14204A]">
                        Input to Powerloom
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5C6B8A] mt-1">
                      Mount beam directly onto a powerloom and sync Beam #.
                    </p>
                  </button>
                </div>

                {editingBeam && (
                  <div className="mt-2 flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#44537A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.status === 'Completed'}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            status: e.target.checked ? 'Completed' : 'In Stock',
                          }))
                        }
                        className="rounded border-[#C6D2E6]"
                      />
                      <span>Mark this beam as Completed (woven out)</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Identification & Mill Unit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Warp Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.warpNumber}
                    onChange={(e) => setForm((p) => ({ ...p, warpNumber: e.target.value }))}
                    placeholder="e.g. WP-204"
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Beam Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={form.beamDate}
                    onChange={(e) => setForm((p) => ({ ...p, beamDate: e.target.value }))}
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Quality <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    list="warp-beam-quality-suggestions"
                    value={form.quality}
                    onChange={(e) => setForm((p) => ({ ...p, quality: e.target.value }))}
                    placeholder="Pick from Items Catalog or type custom quality..."
                    className="w-full h-9 px-3 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                  />
                  <datalist id="warp-beam-quality-suggestions">
                    {beamQualityOptions.map((q) => (
                      <option key={q} value={q} />
                    ))}
                  </datalist>
                  <p className="text-[11px] text-[#5C6B8A] mt-1">
                    Select a quality from Items Catalog or enter custom text. Stored independently from Powerloom running quality.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Mill Unit <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={form.millUnit}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        millUnit: e.target.value as ManufacturingUnit,
                      }))
                    }
                    className="w-full h-9 px-2.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                  >
                    {manufacturingUnits.map((u) => (
                      <option key={u.id} value={u.unitKey}>
                        {u.unitCode} · {u.plantName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Warper Name
                  </label>
                  <input
                    type="text"
                    list="warp-warper-suggestions"
                    value={form.warperName}
                    onChange={(e) => setForm((p) => ({ ...p, warperName: e.target.value }))}
                    placeholder="Select or type warper name"
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                  />
                  <datalist id="warp-warper-suggestions">
                    {combinedWarperOptions.map((w) => (
                      <option key={w} value={w} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Conditional Powerloom Assignment Block */}
              {form.status === 'Loaded on Powerloom' && (
                <div className="p-3.5 rounded-[4px] bg-emerald-50/60 border border-emerald-200 space-y-3">
                  <div className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                    <Factory className="w-3.5 h-3.5" />
                    <span>Powerloom Input Assignment</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                        Select Registered Powerloom
                      </label>
                      <select
                        value={form.loomId}
                        onChange={(e) => handleDrawerLoomPick(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                      >
                        <option value="">— Custom / Manual Powerloom # —</option>
                        {drawerUnitLooms.length > 0 && (
                          <optgroup label={`In ${formatUnitShort(form.millUnit)}`}>
                            {drawerUnitLooms.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.loomNumber} ({l.loomType} · {l.status})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {drawerOtherLooms.length > 0 && (
                          <optgroup label="Other Mill Units">
                            {drawerOtherLooms.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.loomNumber} · {formatUnitShort(l.unit)} ({l.status})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                        Powerloom Number <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={form.loomNumber}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, loomNumber: e.target.value }))
                        }
                        placeholder="e.g. PL-12"
                        className="w-full h-9 px-3 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                        Loaded Date
                      </label>
                      <input
                        type="date"
                        value={form.issuedToLoomDate}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, issuedToLoomDate: e.target.value }))
                        }
                        className="w-full h-9 px-3 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                        Powerloom Running Quality (Optional)
                      </label>
                      <input
                        type="text"
                        list="warp-quality-suggestions"
                        value={form.runningQuality}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, runningQuality: e.target.value }))
                        }
                        placeholder="e.g. 60s Cambric Cotton"
                        className="w-full h-9 px-3 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                      />
                    </div>
                  </div>

                  {form.loomId && (
                    <label className="flex items-center gap-2 text-xs text-emerald-900 cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={form.syncToLoom}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, syncToLoom: e.target.checked }))
                        }
                        className="rounded border-emerald-400"
                      />
                      <span>
                        Auto-sync Beam # &amp; Warp Spec onto Powerloom{' '}
                        <span className="font-mono font-semibold">{form.loomNumber}</span> in Loom
                        Management
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Quantity, Length & Technical Warp Specs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Quantity (PAIRS)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.quantityPairs}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, quantityPairs: e.target.value }))
                    }
                    placeholder="e.g. 24"
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Length
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form.length}
                      onChange={(e) => setForm((p) => ({ ...p, length: e.target.value }))}
                      placeholder="e.g. 1800"
                      className="flex-1 h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono tabular-nums"
                    />
                    <select
                      value={form.lengthUnit}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          lengthUnit: e.target.value as WarpLengthUnit,
                        }))
                      }
                      className="w-20 h-9 px-2 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                    >
                      {WARP_LENGTH_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Reed Space
                  </label>
                  <input
                    type="text"
                    list="warp-reed-suggestions"
                    value={form.reedSpace}
                    onChange={(e) => setForm((p) => ({ ...p, reedSpace: e.target.value }))}
                    placeholder='e.g. 64" or 190 cm'
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                  />
                  <datalist id="warp-reed-suggestions">
                    {REED_SPACE_SUGGESTIONS.map((rs) => (
                      <option key={rs} value={rs} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    No. of Threads (Ends)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={form.noOfThreads}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, noOfThreads: e.target.value }))
                    }
                    placeholder="e.g. 4200"
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Yarn Count
                  </label>
                  <input
                    type="text"
                    list="warp-yarn-suggestions"
                    value={form.yarnCount}
                    onChange={(e) => setForm((p) => ({ ...p, yarnCount: e.target.value }))}
                    placeholder="e.g. 60s Combed Cotton / 2/80s Cotton"
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                  />
                  <datalist id="warp-yarn-suggestions">
                    {YARN_COUNT_SUGGESTIONS.map((yc) => (
                      <option key={yc} value={yc} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Weight Section: Gross − Beam Pipe = Net Weight */}
              <div className="p-3.5 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#44537A]">
                    Beam Weights (Kg)
                  </span>
                  {form.manualNetOverride ? (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          manualNetOverride: false,
                          netWeight: calcNetWeightStr(p.grossWeight, p.beamPipeWeight),
                        }))
                      }
                      className="text-[11px] font-medium text-[#C8102E] hover:underline"
                    >
                      Reset to Auto (Gross − Pipe)
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#5C6B8A] font-mono">
                      Net = Gross − Pipe
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                      Gross Weight (Kg)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form.grossWeight}
                      onChange={(e) => handleGrossChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-9 px-3 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                      Weight of Beam Pipe (Kg)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form.beamPipeWeight}
                      onChange={(e) => handlePipeChange(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-9 px-3 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                      Net Weight (Kg)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={form.netWeight}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          netWeight: e.target.value,
                          manualNetOverride: true,
                        }))
                      }
                      placeholder="Auto"
                      className="w-full h-9 px-3 text-xs bg-white border border-[#C8102E]/50 rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono font-semibold text-[#14204A] tabular-nums"
                    />
                  </div>
                </div>

                {pipeExceedsGross && (
                  <p className="text-[11px] text-rose-600">
                    Beam Pipe Weight exceeds Gross Weight — please verify both measurements.
                  </p>
                )}
              </div>

              {/* Remarks */}
              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Remarks / Sizing &amp; Shade Notes
                </label>
                <textarea
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Optional sizing lot, yarn batch, or flange notes..."
                  className="w-full px-3 py-2 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] resize-none"
                />
              </div>

              <datalist id="warp-quality-suggestions">
                {qualityOptions.map((q) => (
                  <option key={q} value={q} />
                ))}
              </datalist>
            </form>

            {/* Drawer Footer */}
            <div className="px-5 py-3.5 border-t border-[#D8E0EE] bg-[#F4F6FA] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={savingBeam}
                onClick={() => setDrawerOpen(false)}
                className="h-9 px-4 rounded-[4px] border border-[#C6D2E6] bg-white hover:bg-[#EDF1F8] text-xs font-medium text-[#2D3B63] whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="warp-beam-form"
                disabled={savingBeam}
                className="h-9 px-4 rounded-[4px] bg-[#1B2A5E] hover:bg-[#243673] text-white text-xs font-medium whitespace-nowrap disabled:opacity-60"
              >
                {savingBeam
                  ? 'Saving...'
                  : editingBeam
                  ? `Update ${editingBeam.beamNumber}`
                  : form.status === 'Loaded on Powerloom'
                  ? `Save & Load ${nextAutoBeamPreview}`
                  : `Save ${nextAutoBeamPreview} to Stock`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* Issue Stock Beam to Powerloom Modal                               */}
      {/* ================================================================= */}
      {issuingBeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => !issuingLoading && setIssuingBeam(null)}
          />
          <div className="relative z-10 w-full max-w-md bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#14204A]">
                  Issue Beam to Powerloom
                </h3>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5 font-mono">
                  {issuingBeam.beamNumber} · Warp {issuingBeam.warpNumber || '—'} · Net{' '}
                  {formatWeight(issuingBeam.netWeight)} Kg
                </p>
              </div>
              <button
                type="button"
                disabled={issuingLoading}
                onClick={() => setIssuingBeam(null)}
                className="p-1 rounded-[4px] text-[#5C6B8A] hover:bg-[#EDF1F8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmIssueToLoom} className="p-5 space-y-3.5">
              {/* Compact Beam Summary */}
              <div className="p-3 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div>
                  <span className="text-[#5C6B8A] block">Beam Quality</span>
                  <span className="font-semibold text-[#14204A] truncate block" title={issuingBeam.quality || undefined}>
                    {issuingBeam.quality || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[#5C6B8A] block">Yarn Count</span>
                  <span className="font-semibold text-[#14204A] truncate block">
                    {issuingBeam.yarnCount || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[#5C6B8A] block">Reed / Threads</span>
                  <span className="font-mono font-semibold text-[#14204A]">
                    {issuingBeam.reedSpace || '—'} · {issuingBeam.noOfThreads}
                  </span>
                </div>
                <div>
                  <span className="text-[#5C6B8A] block">Pairs / Length</span>
                  <span className="font-mono font-semibold text-[#14204A]">
                    {issuingBeam.quantityPairs}P · {issuingBeam.length} {issuingBeam.lengthUnit}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Mill Unit
                </label>
                <select
                  value={issueMillUnit}
                  onChange={(e) =>
                    setIssueMillUnit(e.target.value as ManufacturingUnit)
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                >
                  {manufacturingUnits.map((u) => (
                    <option key={u.id} value={u.unitKey}>
                      {u.unitCode} · {u.plantName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Select Powerloom
                </label>
                <select
                  value={issueLoomId}
                  onChange={(e) => handleIssueLoomPick(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                >
                  <option value="">— Custom / Manual Powerloom # —</option>
                  {issueUnitLooms.length > 0 && (
                    <optgroup label={`In ${formatUnitShort(issueMillUnit)}`}>
                      {issueUnitLooms.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.loomNumber} ({l.loomType} · {l.status})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {issueOtherLooms.length > 0 && (
                    <optgroup label="Other Mill Units">
                      {issueOtherLooms.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.loomNumber} · {formatUnitShort(l.unit)} ({l.status})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Powerloom Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={issueLoomNumber}
                    onChange={(e) => setIssueLoomNumber(e.target.value)}
                    placeholder="e.g. PL-08"
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Load Date
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Powerloom Running Quality (Optional)
                </label>
                <input
                  type="text"
                  list="warp-quality-suggestions"
                  value={issueQuality}
                  onChange={(e) => setIssueQuality(e.target.value)}
                  placeholder="e.g. 60s Cambric Poplin"
                  className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              {issueLoomId && (
                <label className="flex items-center gap-2 text-xs text-[#2D3B63] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={issueSyncLoom}
                    onChange={(e) => setIssueSyncLoom(e.target.checked)}
                    className="rounded border-[#C6D2E6]"
                  />
                  <span>
                    Sync <span className="font-mono font-semibold">{issuingBeam.beamNumber}</span>{' '}
                    &amp; Warp Spec to Loom Management
                  </span>
                </label>
              )}

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  value={issueRemarks}
                  onChange={(e) => setIssueRemarks(e.target.value)}
                  placeholder="Optional knotting / gaiting note"
                  className="w-full h-9 px-3 text-xs border border-[#C6D2E6] rounded-[4px] focus:outline-none focus:border-[#C8102E]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={issuingLoading}
                  onClick={() => setIssuingBeam(null)}
                  className="h-9 px-4 rounded-[4px] border border-[#C6D2E6] bg-white hover:bg-[#F4F6FA] text-xs font-medium text-[#2D3B63]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={issuingLoading}
                  className="h-9 px-4 rounded-[4px] bg-[#1B2A5E] hover:bg-[#243673] text-white text-xs font-medium whitespace-nowrap disabled:opacity-60"
                >
                  {issuingLoading ? 'Loading...' : 'Confirm Input to Powerloom'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* Beam Specification Inspection Slide-Over                          */}
      {/* ================================================================= */}
      {inspectBeam && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setInspectBeamId(null)}
          />
          <div className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-[#D8E0EE] flex flex-col">
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-bold text-[#14204A]">
                    {inspectBeam.beamNumber}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${getWarpBeamStatusTextClass(
                      inspectBeam.status
                    )}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${getWarpBeamStatusDotClass(
                        inspectBeam.status
                      )}`}
                    />
                    {inspectBeam.status}
                  </span>
                </div>
                <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Warp #{inspectBeam.warpNumber || '—'} · {inspectBeam.beamDate}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectBeamId(null)}
                className="p-1.5 rounded-[4px] text-[#5C6B8A] hover:bg-[#EDF1F8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Weight Breakdown Card */}
              <div className="p-4 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] grid grid-cols-3 gap-3 text-center">
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Gross Weight</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#14204A] mt-0.5">
                    {formatWeight(inspectBeam.grossWeight)} Kg
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Beam Pipe Wt</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#44537A] mt-0.5">
                    {formatWeight(inspectBeam.beamPipeWeight)} Kg
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#C8102E] font-medium">Net Weight</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-[#C8102E] mt-0.5">
                    {formatWeight(inspectBeam.netWeight)} Kg
                  </div>
                </div>
              </div>

              {/* Complete 12-Element Specification List */}
              <div className="border border-[#D8E0EE] rounded-[4px] divide-y divide-[#E8EEF7] text-xs">
                {[
                  ['Beam Number', inspectBeam.beamNumber, true],
                  ['Warp Number', inspectBeam.warpNumber || '—', true],
                  ['Quality', inspectBeam.quality || '—', false],
                  ['Mill Unit', formatUnitShort(inspectBeam.millUnit), false],
                  ['Quantity (PAIRS)', `${inspectBeam.quantityPairs.toLocaleString('en-IN')} Pairs`, true],
                  ['Length', `${inspectBeam.length.toLocaleString('en-IN')} ${inspectBeam.lengthUnit}`, true],
                  ['Reed Space', inspectBeam.reedSpace || '—', false],
                  ['No. of Threads', `${inspectBeam.noOfThreads.toLocaleString('en-IN')} ends`, true],
                  ['Yarn Count', inspectBeam.yarnCount || '—', false],
                  ['Warper Name', inspectBeam.warperName || '—', false],
                  ['Beam Date', inspectBeam.beamDate || '—', true],
                ].map(([label, value, isMono]) => (
                  <div key={String(label)} className="px-3.5 py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[#5C6B8A]">{label}</span>
                    {label === 'Quality' && inspectBeam.quality && onOpenItemProfile ? (
                      <button
                        type="button"
                        onClick={() => onOpenItemProfile({ itemName: inspectBeam.quality })}
                        title={`Open ${inspectBeam.quality} item profile`}
                        className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-right cursor-pointer"
                      >
                        {inspectBeam.quality}
                      </button>
                    ) : (
                      <span
                        className={`font-medium text-[#14204A] text-right ${
                          isMono ? 'font-mono tabular-nums' : ''
                        }`}
                      >
                        {value}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {/* Powerloom Allocation Box */}
              {inspectBeam.status === 'Loaded on Powerloom' && (
                <div className="p-3.5 rounded-[4px] bg-emerald-50/70 border border-emerald-200 space-y-1.5 text-xs">
                  <div className="font-semibold text-emerald-900 flex items-center gap-1.5">
                    <Factory className="w-3.5 h-3.5" />
                    <span>Input to Powerloom</span>
                  </div>
                  <div className="text-emerald-900">
                    Powerloom:{' '}
                    <span className="font-mono font-semibold">
                      {inspectBeam.loomNumber || '—'}
                    </span>
                    {inspectBeam.issuedToLoomDate && (
                      <span className="text-emerald-700 font-mono">
                        {' '}
                        · Loaded {inspectBeam.issuedToLoomDate}
                      </span>
                    )}
                  </div>
                  {inspectBeam.runningQuality && (
                    <div className="text-emerald-800">
                      Running Quality:{' '}
                      {onOpenItemProfile ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenItemProfile({ itemName: inspectBeam.runningQuality })
                          }
                          title={`Open ${inspectBeam.runningQuality} item profile`}
                          className="font-medium text-emerald-900 hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                        >
                          {inspectBeam.runningQuality}
                        </button>
                      ) : (
                        <span className="font-medium">{inspectBeam.runningQuality}</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {inspectBeam.remarks && (
                <div className="p-3.5 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] text-xs">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A] mb-1">
                    Remarks
                  </div>
                  <p className="text-[#2D3B63] whitespace-pre-wrap">{inspectBeam.remarks}</p>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#D8E0EE] bg-[#F4F6FA] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {inspectBeam.status === 'In Stock' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectBeam;
                      setInspectBeamId(null);
                      openIssueModal(target);
                    }}
                    className="h-9 px-3.5 rounded-[4px] bg-[#1B2A5E] hover:bg-[#243673] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Issue to Powerloom</span>
                  </button>
                )}
                {inspectBeam.status === 'Loaded on Powerloom' && (
                  <button
                    type="button"
                    onClick={() => handleQuickStatus(inspectBeam, 'Completed')}
                    className="h-9 px-3.5 rounded-[4px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Completed</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const target = inspectBeam;
                  setInspectBeamId(null);
                  openEditDrawer(target);
                }}
                className="h-9 px-3.5 rounded-[4px] border border-[#C6D2E6] bg-white hover:bg-[#EDF1F8] text-xs font-medium text-[#2D3B63] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Beam</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* Delete Confirmation Modal                                         */}
      {/* ================================================================= */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => !deleting && setDeleteTarget(null)}
          />
          <div className="relative z-10 w-full max-w-sm bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl p-5">
            <h3 className="text-sm font-semibold text-[#14204A]">
              Delete Warp Beam {deleteTarget.beamNumber}?
            </h3>
            <p className="text-xs text-[#5C6B8A] mt-1.5">
              This permanently removes Warp Beam{' '}
              <span className="font-mono font-semibold text-[#14204A]">
                {deleteTarget.beamNumber}
              </span>{' '}
              (Warp #{deleteTarget.warpNumber || '—'}) from the register.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-3.5 rounded-[4px] border border-[#C6D2E6] bg-white hover:bg-[#F4F6FA] text-xs font-medium text-[#2D3B63]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="h-9 px-3.5 rounded-[4px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Beam'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
