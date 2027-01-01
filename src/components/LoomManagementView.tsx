import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Factory,
  History,
  Layers,
  LayoutGrid,
  Moon,
  OctagonAlert,
  Plus,
  Power,
  Search,
  Settings2,
  Sun,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  BulkLoomProductionLogInput,
  CatalogItem,
  ChangeLoomQualityInput,
  CORE_LOOM_TYPES,
  CreateLoomBundleInput,
  CreateLoomInput,
  CreateLoomProductionLogInput,
  getLoomStatusDotClass,
  getLoomStatusTextClass,
  getRolePermissions,
  isLoomRunning,
  isManufacturingUnitActive,
  LOOM_ADDON_MACHINERY_PRESETS,
  LOOM_SIZE_SUGGESTIONS,
  LOOM_STATUSES,
  LOOM_TYPE_SUGGESTIONS,
  LOOM_WIDTH_INCHES_PRESETS,
  LoomBundle,
  LoomProductionLog,
  LoomQualityHistoryEntry,
  LoomRecord,
  LoomStatus,
  MANUFACTURING_UNIT_COLORS,
  MANUFACTURING_UNITS,
  ManufacturingUnit,
  ManufacturingUnitConfig,
  MasterRecord,
  PRODUCTION_OUTPUT_UNITS,
  PRODUCTION_SHIFTS,
  ProductionOutputUnit,
  ProductionShift,
  UpsertManufacturingUnitInput,
  UserRole,
} from '../types';
import { LoomBundlesPanel } from './LoomBundlesPanel';

interface LoomManagementViewProps {
  role: UserRole;
  currentUserName: string;
  currentMasterProfile: MasterRecord | null;
  manufacturingUnits: ManufacturingUnitConfig[];
  looms: LoomRecord[];
  loomBundles: LoomBundle[];
  productionLogs: LoomProductionLog[];
  catalogItems: CatalogItem[];
  operatorSuggestions: string[];
  supervisorSuggestions: string[];
  onSaveManufacturingUnits: (units: UpsertManufacturingUnitInput[]) => Promise<void>;
  onToggleManufacturingUnitActive: (
    unit: ManufacturingUnitConfig,
    isActive: boolean
  ) => Promise<void>;
  onCreateLoomBundle: (input: CreateLoomBundleInput) => Promise<LoomBundle>;
  onUpdateLoomBundle: (
    existing: LoomBundle,
    input: CreateLoomBundleInput
  ) => Promise<LoomBundle>;
  onDeleteLoomBundle: (bundle: LoomBundle) => Promise<void>;
  onCreateProductionLogsBatch: (
    input: BulkLoomProductionLogInput
  ) => Promise<LoomProductionLog[]>;
  onCreateLoom: (input: CreateLoomInput) => Promise<LoomRecord>;
  onUpdateLoom: (
    existing: LoomRecord,
    input: CreateLoomInput,
    archivePreviousQualityIfChanged?: boolean
  ) => Promise<void>;
  onChangeLoomQuality: (
    existing: LoomRecord,
    input: ChangeLoomQualityInput
  ) => Promise<void>;
  onUpdateLoomStatus: (loomId: string, status: LoomStatus) => Promise<void>;
  onDeleteLoom: (loom: LoomRecord) => Promise<void>;
  onCreateProductionLog: (
    input: CreateLoomProductionLogInput
  ) => Promise<LoomProductionLog>;
  onUpdateProductionLog: (
    existing: LoomProductionLog,
    patch: {
      logDate: string;
      shift: ProductionShift;
      runningQuality: string;
      beamNumber: string;
      operatorName: string;
      supervisorName: string;
      producedQty: number;
      outputUnit: ProductionOutputUnit;
      efficiencyNote: string;
      downtimeRemarks: string;
    }
  ) => Promise<void>;
  onDeleteProductionLog: (log: LoomProductionLog) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDaysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function createEmptyHistoryEntry(): LoomQualityHistoryEntry {
  return {
    quality: '',
    shade: '',
    beamNumber: '',
    warpWeftSpec: '',
    startedAt: '',
    endedAt: '',
    shiftName: 'Day & Night Shift',
    operatorName: '',
    dayShiftOperator: '',
    nightShiftOperator: '',
    remarks: '',
  };
}

function buildInitialLoomForm(
  defaultUnit: ManufacturingUnit,
  unitSupervisor = ''
): CreateLoomInput {
  return {
    unit: defaultUnit,
    loomNumber: '',
    loomType: 'Gamcha',
    loomSize: '56"',
    loomWidthInches: '56"',
    reedSpace: '',
    addonMachinery: [],
    machineSerialNo: '',
    addonMachineryNotes: '',
    bundleId: '',
    bundleName: '',
    runningQuality: '',
    runningQualityShade: '',
    beamNumber: '',
    warpWeftSpec: '',
    runningSince: getTodayIso(),
    dayShiftOperator: '',
    dayShiftTiming: '08:00 AM – 08:00 PM',
    nightShiftOperator: '',
    nightShiftTiming: '08:00 PM – 08:00 AM',
    supervisorName: unitSupervisor,
    status: 'Running',
    qualityHistory: [],
    remarks: '',
  };
}

export const LoomManagementView: React.FC<LoomManagementViewProps> = ({
  role,
  currentUserName,
  currentMasterProfile,
  manufacturingUnits,
  looms,
  loomBundles,
  productionLogs,
  catalogItems,
  operatorSuggestions,
  supervisorSuggestions,
  onSaveManufacturingUnits,
  onToggleManufacturingUnitActive,
  onCreateLoomBundle,
  onUpdateLoomBundle,
  onDeleteLoomBundle,
  onCreateProductionLogsBatch,
  onCreateLoom,
  onUpdateLoom,
  onChangeLoomQuality,
  onUpdateLoomStatus,
  onDeleteLoom,
  onCreateProductionLog,
  onUpdateProductionLog,
  onDeleteProductionLog,
  onNotify,
  onOpenItemProfile,
}) => {
  const perms = getRolePermissions(role);
  const todayIso = getTodayIso();

  // Detect Portal Supervisor / Loom Operator context
  const isFloorPortalUser = Boolean(
    currentMasterProfile &&
      (currentMasterProfile.category === 'Loom Operator' ||
        currentMasterProfile.category === 'Warper' ||
        currentMasterProfile.category === 'Supervisor')
  );
  const portalIdentityName = (
    currentMasterProfile?.name ||
    currentUserName ||
    ''
  )
    .trim()
    .toLowerCase();

  // Active Sub-View Tab
  const [activeTab, setActiveTab] = useState<'register' | 'bundles' | 'production'>('register');

  // Filters & Unit Selection
  const [selectedUnit, setSelectedUnit] = useState<'ALL' | ManufacturingUnit>('ALL');
  const [showInactiveUnits, setShowInactiveUnits] = useState<boolean>(false);
  const [togglingUnitId, setTogglingUnitId] = useState<string | null>(null);
  const [myLoomsOnly, setMyLoomsOnly] = useState<boolean>(false);
  const [search, setSearch] = useState('');
  const [loomTypeFilter, setLoomTypeFilter] = useState<string>('ALL');
  const [bundleFilter, setBundleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'HALTED' | LoomStatus>('ALL');
  const [floorBoardExpanded, setFloorBoardExpanded] = useState<boolean>(true);
  const [customAddonInput, setCustomAddonInput] = useState('');

  // Production Tab Filters
  const [prodFromDate, setProdFromDate] = useState<string>(getDaysAgoIso(6));
  const [prodToDate, setProdToDate] = useState<string>(todayIso);
  const [prodShiftFilter, setProdShiftFilter] = useState<'ALL' | ProductionShift>('ALL');
  const [prodSearch, setProdSearch] = useState('');

  // Manage 7 Units Modal (Admin / Super Admin)
  const [unitsModalOpen, setUnitsModalOpen] = useState(false);
  const [unitDrafts, setUnitDrafts] = useState<UpsertManufacturingUnitInput[]>([]);
  const [savingUnits, setSavingUnits] = useState(false);

  // Add / Edit Loom Slide-Over Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingLoom, setEditingLoom] = useState<LoomRecord | null>(null);
  const [form, setForm] = useState<CreateLoomInput>(() =>
    buildInitialLoomForm('Unit 1')
  );
  const [archivePrevOnEdit, setArchivePrevOnEdit] = useState(true);
  const [showHistoryEditor, setShowHistoryEditor] = useState(false);
  const [savingLoom, setSavingLoom] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Beam / Running Quality Change Modal
  const [changeQualityLoom, setChangeQualityLoom] = useState<LoomRecord | null>(null);
  const [qualityChangeForm, setQualityChangeForm] = useState<ChangeLoomQualityInput>({
    newQuality: '',
    newShade: '',
    newBeamNumber: '',
    newWarpWeftSpec: '',
    changeDate: todayIso,
    dayShiftOperator: '',
    dayShiftTiming: '08:00 AM – 08:00 PM',
    nightShiftOperator: '',
    nightShiftTiming: '08:00 PM – 08:00 AM',
    supervisorName: '',
    outgoingRemarks: '',
    nextStatus: 'Running',
  });
  const [savingQualityChange, setSavingQualityChange] = useState(false);

  // Daily Shift Production Log Modal (Create or Edit)
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProdLog, setEditingProdLog] = useState<LoomProductionLog | null>(null);
  const [prodLoomId, setProdLoomId] = useState<string>('');
  const [prodDate, setProdDate] = useState<string>(todayIso);
  const [prodShift, setProdShift] = useState<ProductionShift>('Day Shift');
  const [prodQuality, setProdQuality] = useState<string>('');
  const [prodBeam, setProdBeam] = useState<string>('');
  const [prodOperator, setProdOperator] = useState<string>('');
  const [prodSupervisor, setProdSupervisor] = useState<string>('');
  const [prodQty, setProdQty] = useState<string>('');
  const [prodOutputUnit, setProdOutputUnit] = useState<ProductionOutputUnit>('Mtr');
  const [prodEfficiency, setProdEfficiency] = useState<string>('');
  const [prodDowntime, setProdDowntime] = useState<string>('');
  const [savingProdLog, setSavingProdLog] = useState(false);

  // Loom Detail & Last 5 Quality History Slide-Over
  const [inspectLoomId, setInspectLoomId] = useState<string | null>(null);

  // Delete Confirmation Modal (Loom or Production Log)
  const [deleteLoomTarget, setDeleteLoomTarget] = useState<LoomRecord | null>(null);
  const [deleteLogTarget, setDeleteLogTarget] = useState<LoomProductionLog | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Unit config lookup map (unitKey -> ManufacturingUnitConfig)
  const unitConfigByKey = useMemo(() => {
    const map = new Map<ManufacturingUnit, ManufacturingUnitConfig>();
    for (const cfg of manufacturingUnits) {
      map.set(cfg.unitKey, cfg);
    }
    return map;
  }, [manufacturingUnits]);

  function getUnitDisplayLabel(unitKey: ManufacturingUnit): string {
    const cfg = unitConfigByKey.get(unitKey);
    if (!cfg) return unitKey;
    return cfg.plantName && cfg.plantName !== cfg.unitCode
      ? `${cfg.unitCode} · ${cfg.plantName}`
      : cfg.plantName || unitKey;
  }

  function getUnitCode(unitKey: ManufacturingUnit): string {
    return unitConfigByKey.get(unitKey)?.unitCode || unitKey.replace('Unit ', 'U');
  }

  function getUnitPlantName(unitKey: ManufacturingUnit): string {
    return unitConfigByKey.get(unitKey)?.plantName || unitKey;
  }

  const inspectLoom = useMemo(
    () => (inspectLoomId ? looms.find((l) => l.id === inspectLoomId) || null : null),
    [looms, inspectLoomId]
  );

  // Suggestions
  const qualitySuggestions = useMemo(() => {
    const names = new Set<string>();
    for (const item of catalogItems) {
      if (item.name?.trim()) names.add(item.name.trim());
      if (item.displayName?.trim()) names.add(item.displayName.trim());
    }
    for (const l of looms) {
      if (l.runningQuality?.trim()) names.add(l.runningQuality.trim());
      for (const h of l.qualityHistory || []) {
        if (h.quality?.trim()) names.add(h.quality.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [catalogItems, looms]);

  const allOperatorSuggestions = useMemo(() => {
    const set = new Set<string>(operatorSuggestions);
    for (const l of looms) {
      if (l.dayShiftOperator?.trim()) set.add(l.dayShiftOperator.trim());
      if (l.nightShiftOperator?.trim()) set.add(l.nightShiftOperator.trim());
      if (l.operatorName?.trim()) set.add(l.operatorName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [operatorSuggestions, looms]);

  const allSupervisorSuggestions = useMemo(() => {
    const set = new Set<string>(supervisorSuggestions);
    for (const l of looms) {
      if (l.supervisorName?.trim()) set.add(l.supervisorName.trim());
    }
    for (const u of manufacturingUnits) {
      if (u.supervisorName?.trim()) set.add(u.supervisorName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [supervisorSuggestions, looms, manufacturingUnits]);

  // Active / Inactive Mill Units
  const activeUnits = useMemo(
    () => manufacturingUnits.filter((u) => isManufacturingUnitActive(u)),
    [manufacturingUnits]
  );

  const inactiveUnits = useMemo(
    () => manufacturingUnits.filter((u) => !isManufacturingUnitActive(u)),
    [manufacturingUnits]
  );

  const visibleUnits = useMemo(
    () => (showInactiveUnits ? manufacturingUnits : activeUnits),
    [showInactiveUnits, manufacturingUnits, activeUnits]
  );

  const activeUnitKeys = useMemo(
    () => new Set<ManufacturingUnit>(activeUnits.map((u) => u.unitKey)),
    [activeUnits]
  );

  const visibleLoomsPool = useMemo(
    () =>
      showInactiveUnits
        ? looms
        : looms.filter((l) => activeUnitKeys.has(l.unit)),
    [showInactiveUnits, looms, activeUnitKeys]
  );

  const distinctLoomTypes = useMemo(() => {
    const set = new Set<string>(CORE_LOOM_TYPES);
    looms.forEach((l) => {
      if (l.loomType.trim()) set.add(l.loomType.trim());
    });
    const core = CORE_LOOM_TYPES.filter((t) => set.has(t));
    const extras = Array.from(set)
      .filter((t) => !(CORE_LOOM_TYPES as readonly string[]).includes(t))
      .sort((a, b) => a.localeCompare(b));
    return [...core, ...extras];
  }, [looms]);

  // Check if a loom belongs to the signed-in Operator / Supervisor
  function isMyAssignedLoom(loom: LoomRecord): boolean {
    if (!portalIdentityName) return false;
    const unitSup = (unitConfigByKey.get(loom.unit)?.supervisorName || '')
      .trim()
      .toLowerCase();
    return (
      loom.dayShiftOperator.trim().toLowerCase().includes(portalIdentityName) ||
      loom.nightShiftOperator.trim().toLowerCase().includes(portalIdentityName) ||
      loom.operatorName.trim().toLowerCase().includes(portalIdentityName) ||
      loom.supervisorName.trim().toLowerCase().includes(portalIdentityName) ||
      (unitSup.length > 0 && unitSup.includes(portalIdentityName))
    );
  }

  const myAssignedLoomCount = useMemo(
    () => looms.filter(isMyAssignedLoom).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [looms, portalIdentityName, unitConfigByKey]
  );

  // Per-unit stats across all 7 Manufacturing Houses (machines + running/halted + today's meters)
  const unitStats = useMemo(() => {
    const map: Record<
      ManufacturingUnit,
      {
        total: number;
        running: number;
        halted: number;
        beamChange: number;
        maintenance: number;
        idle: number;
        todayMeters: number;
      }
    > = {
      'Unit 1': { total: 0, running: 0, halted: 0, beamChange: 0, maintenance: 0, idle: 0, todayMeters: 0 },
      'Unit 2': { total: 0, running: 0, halted: 0, beamChange: 0, maintenance: 0, idle: 0, todayMeters: 0 },
      'Unit 3': { total: 0, running: 0, halted: 0, beamChange: 0, maintenance: 0, idle: 0, todayMeters: 0 },
      'Unit 4': { total: 0, running: 0, halted: 0, beamChange: 0, maintenance: 0, idle: 0, todayMeters: 0 },
      'Unit 5': { total: 0, running: 0, halted: 0, beamChange: 0, maintenance: 0, idle: 0, todayMeters: 0 },
      'Unit 6': { total: 0, running: 0, halted: 0, beamChange: 0, maintenance: 0, idle: 0, todayMeters: 0 },
      'Unit 7': { total: 0, running: 0, halted: 0, beamChange: 0, maintenance: 0, idle: 0, todayMeters: 0 },
    };

    for (const l of looms) {
      const bucket = map[l.unit];
      if (!bucket) continue;
      bucket.total += 1;
      if (isLoomRunning(l.status)) {
        bucket.running += 1;
      } else {
        bucket.halted += 1;
        if (l.status === 'Beam Change') bucket.beamChange += 1;
        else if (l.status === 'Maintenance') bucket.maintenance += 1;
        else bucket.idle += 1;
      }
    }

    for (const log of productionLogs) {
      if (log.logDate === todayIso && log.outputUnit === 'Mtr') {
        const bucket = map[log.unit];
        if (bucket) {
          bucket.todayMeters += Number(log.producedQty) || 0;
        }
      }
    }

    return map;
  }, [looms, productionLogs, todayIso]);

  // Scoped looms & logs for KPIs (respects active units unless Show Inactive is toggled on)
  const unitScopedLooms = useMemo(
    () =>
      selectedUnit === 'ALL'
        ? visibleLoomsPool
        : looms.filter((l) => l.unit === selectedUnit),
    [visibleLoomsPool, looms, selectedUnit]
  );

  const kpis = useMemo(() => {
    const total = unitScopedLooms.length;
    const running = unitScopedLooms.filter((l) => isLoomRunning(l.status)).length;
    const halted = total - running;
    const beamChange = unitScopedLooms.filter((l) => l.status === 'Beam Change').length;
    const maintenance = unitScopedLooms.filter((l) => l.status === 'Maintenance').length;
    const idle = unitScopedLooms.filter((l) => l.status === 'Idle').length;
    const activeHouses = new Set(unitScopedLooms.map((l) => l.unit)).size;
    const dayOpsAssigned = unitScopedLooms.filter((l) => l.dayShiftOperator.trim()).length;
    const nightOpsAssigned = unitScopedLooms.filter((l) => l.nightShiftOperator.trim()).length;

    const qualityCountMap = new Map<string, number>();
    const typeCountMap = new Map<string, number>();
    for (const l of unitScopedLooms) {
      const qName = l.runningQuality.trim();
      if (qName) {
        qualityCountMap.set(qName, (qualityCountMap.get(qName) || 0) + 1);
      }
      const tName = l.loomType.trim();
      if (tName) {
        typeCountMap.set(tName, (typeCountMap.get(tName) || 0) + 1);
      }
    }

    const topQualities = Array.from(qualityCountMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6);
    const loomTypeBreakdown = Array.from(typeCountMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

    let todayDayMeters = 0;
    let todayNightMeters = 0;
    for (const log of productionLogs) {
      if (log.logDate !== todayIso) continue;
      if (!showInactiveUnits && selectedUnit === 'ALL' && !activeUnitKeys.has(log.unit)) continue;
      if (selectedUnit !== 'ALL' && log.unit !== selectedUnit) continue;
      if (log.outputUnit !== 'Mtr') continue;
      if (log.shift === 'Day Shift') todayDayMeters += Number(log.producedQty) || 0;
      else todayNightMeters += Number(log.producedQty) || 0;
    }

    const runningPct = total > 0 ? Math.round((running / total) * 100) : 0;
    const haltedPct = total > 0 ? 100 - runningPct : 0;
    const todayTotalMeters = Math.round((todayDayMeters + todayNightMeters) * 100) / 100;
    const avgMetersPerRunning =
      running > 0 && todayTotalMeters > 0
        ? Math.round((todayTotalMeters / running) * 10) / 10
        : 0;

    return {
      total,
      running,
      halted,
      runningPct,
      haltedPct,
      beamChange,
      maintenance,
      idle,
      activeHouses,
      dayOpsAssigned,
      nightOpsAssigned,
      uniqueQualities: qualityCountMap.size,
      topQualities,
      loomTypeBreakdown,
      todayDayMeters: Math.round(todayDayMeters * 100) / 100,
      todayNightMeters: Math.round(todayNightMeters * 100) / 100,
      todayTotalMeters,
      avgMetersPerRunning,
    };
  }, [unitScopedLooms, productionLogs, todayIso, selectedUnit, showInactiveUnits, activeUnitKeys]);

  // Filtered Loom Register rows
  const filteredLooms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unitScopedLooms.filter((loom) => {
      if (myLoomsOnly && !isMyAssignedLoom(loom)) return false;
      if (loomTypeFilter !== 'ALL' && loom.loomType !== loomTypeFilter) return false;
      if (bundleFilter === 'UNBUNDLED') {
        if (loom.bundleId) return false;
      } else if (bundleFilter !== 'ALL' && loom.bundleId !== bundleFilter) {
        return false;
      }
      if (statusFilter === 'HALTED') {
        if (isLoomRunning(loom.status)) return false;
      } else if (statusFilter !== 'ALL' && loom.status !== statusFilter) {
        return false;
      }
      if (!q) return true;

      const unitCfg = unitConfigByKey.get(loom.unit);
      const historyMatches = (loom.qualityHistory || [])
        .slice(0, 5)
        .some(
          (h) =>
            h.quality.toLowerCase().includes(q) ||
            h.shade.toLowerCase().includes(q) ||
            (h.beamNumber || '').toLowerCase().includes(q) ||
            h.operatorName.toLowerCase().includes(q) ||
            (h.dayShiftOperator || '').toLowerCase().includes(q) ||
            (h.nightShiftOperator || '').toLowerCase().includes(q)
        );

      return (
        loom.unit.toLowerCase().includes(q) ||
        (unitCfg?.unitCode || '').toLowerCase().includes(q) ||
        (unitCfg?.plantName || '').toLowerCase().includes(q) ||
        loom.loomNumber.toLowerCase().includes(q) ||
        loom.loomType.toLowerCase().includes(q) ||
        loom.loomSize.toLowerCase().includes(q) ||
        (loom.loomWidthInches || '').toLowerCase().includes(q) ||
        (loom.reedSpace || '').toLowerCase().includes(q) ||
        (loom.machineSerialNo || '').toLowerCase().includes(q) ||
        (loom.addonMachineryNotes || '').toLowerCase().includes(q) ||
        (loom.addonMachinery || []).some((m) => m.toLowerCase().includes(q)) ||
        (loom.bundleName || '').toLowerCase().includes(q) ||
        loom.runningQuality.toLowerCase().includes(q) ||
        loom.runningQualityShade.toLowerCase().includes(q) ||
        loom.beamNumber.toLowerCase().includes(q) ||
        loom.warpWeftSpec.toLowerCase().includes(q) ||
        loom.dayShiftOperator.toLowerCase().includes(q) ||
        loom.nightShiftOperator.toLowerCase().includes(q) ||
        loom.operatorName.toLowerCase().includes(q) ||
        loom.supervisorName.toLowerCase().includes(q) ||
        historyMatches
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitScopedLooms, myLoomsOnly, loomTypeFilter, bundleFilter, statusFilter, search, unitConfigByKey]);

  // Group filtered looms by house for the Live Visual Machine Floor Board
  const loomsByHouse = useMemo(() => {
    const groups: Array<{
      unitCfg: ManufacturingUnitConfig;
      machines: LoomRecord[];
      runningCount: number;
      haltedCount: number;
    }> = [];

    for (const unitCfg of visibleUnits) {
      if (selectedUnit !== 'ALL' && unitCfg.unitKey !== selectedUnit) continue;
      const machines = filteredLooms.filter((l) => l.unit === unitCfg.unitKey);
      if (machines.length === 0 && selectedUnit === 'ALL') continue;
      const runningCount = machines.filter((l) => isLoomRunning(l.status)).length;
      groups.push({
        unitCfg,
        machines,
        runningCount,
        haltedCount: machines.length - runningCount,
      });
    }
    return groups;
  }, [visibleUnits, filteredLooms, selectedUnit]);

  // Filtered Daily Shift Production Logs
  const filteredProductionLogs = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return productionLogs.filter((log) => {
      if (!showInactiveUnits && selectedUnit === 'ALL' && !activeUnitKeys.has(log.unit)) return false;
      if (selectedUnit !== 'ALL' && log.unit !== selectedUnit) return false;
      if (prodFromDate && log.logDate < prodFromDate) return false;
      if (prodToDate && log.logDate > prodToDate) return false;
      if (prodShiftFilter !== 'ALL' && log.shift !== prodShiftFilter) return false;
      if (myLoomsOnly && portalIdentityName) {
        const opMatch =
          log.operatorName.toLowerCase().includes(portalIdentityName) ||
          log.supervisorName.toLowerCase().includes(portalIdentityName) ||
          log.recordedByName.toLowerCase().includes(portalIdentityName);
        if (!opMatch) return false;
      }
      if (!q) return true;

      const unitCfg = unitConfigByKey.get(log.unit);
      return (
        log.loomNumber.toLowerCase().includes(q) ||
        (log.bundleName || '').toLowerCase().includes(q) ||
        log.runningQuality.toLowerCase().includes(q) ||
        log.beamNumber.toLowerCase().includes(q) ||
        log.operatorName.toLowerCase().includes(q) ||
        log.supervisorName.toLowerCase().includes(q) ||
        (unitCfg?.unitCode || '').toLowerCase().includes(q) ||
        (unitCfg?.plantName || '').toLowerCase().includes(q) ||
        log.downtimeRemarks.toLowerCase().includes(q)
      );
    });
  }, [
    productionLogs,
    showInactiveUnits,
    activeUnitKeys,
    selectedUnit,
    prodFromDate,
    prodToDate,
    prodShiftFilter,
    myLoomsOnly,
    portalIdentityName,
    prodSearch,
    unitConfigByKey,
  ]);

  const productionSummary = useMemo(() => {
    let dayMtr = 0;
    let nightMtr = 0;
    let otherUnitCount = 0;
    for (const log of filteredProductionLogs) {
      if (log.outputUnit === 'Mtr') {
        if (log.shift === 'Day Shift') dayMtr += log.producedQty;
        else nightMtr += log.producedQty;
      } else {
        otherUnitCount += 1;
      }
    }
    return {
      entries: filteredProductionLogs.length,
      dayMtr: Math.round(dayMtr * 100) / 100,
      nightMtr: Math.round(nightMtr * 100) / 100,
      totalMtr: Math.round((dayMtr + nightMtr) * 100) / 100,
      otherUnitCount,
    };
  }, [filteredProductionLogs]);

  // Recent production logs for the inspected loom
  const inspectedLoomLogs = useMemo(() => {
    if (!inspectLoom) return [];
    return productionLogs
      .filter((log) => log.loomId === inspectLoom.id)
      .slice(0, 10);
  }, [inspectLoom, productionLogs]);

  // Latest production log per loom (for subtle display in register)
  const latestLogByLoomId = useMemo(() => {
    const map = new Map<string, LoomProductionLog>();
    for (const log of productionLogs) {
      if (!map.has(log.loomId)) {
        map.set(log.loomId, log);
      }
    }
    return map;
  }, [productionLogs]);

  // =========================================================================
  // Modal / Drawer Openers
  // =========================================================================

  function openManageUnitsModal() {
    setUnitDrafts(
      manufacturingUnits.map((u) => ({
        id: u.id,
        unitKey: u.unitKey,
        unitCode: u.unitCode,
        plantName: u.plantName,
        isActive: isManufacturingUnitActive(u),
        supervisorName: u.supervisorName,
        location: u.location,
        notes: u.notes,
      }))
    );
    setUnitsModalOpen(true);
  }

  async function handleSaveUnits(e: React.FormEvent) {
    e.preventDefault();
    setSavingUnits(true);
    try {
      await onSaveManufacturingUnits(unitDrafts);
      if (selectedUnit !== 'ALL' && !showInactiveUnits) {
        const currentDraft = unitDrafts.find((u) => u.unitKey === selectedUnit);
        if (currentDraft && !currentDraft.isActive) {
          setSelectedUnit('ALL');
        }
      }
      setUnitsModalOpen(false);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to save manufacturing units.',
        'error'
      );
    } finally {
      setSavingUnits(false);
    }
  }

  async function handleQuickToggleUnitActive(
    e: React.MouseEvent,
    unitCfg: ManufacturingUnitConfig,
    nextActive: boolean
  ) {
    e.stopPropagation();
    if (!perms.isAdminOrAbove) return;
    setTogglingUnitId(unitCfg.id);
    try {
      await onToggleManufacturingUnitActive(unitCfg, nextActive);
      if (!nextActive && selectedUnit === unitCfg.unitKey && !showInactiveUnits) {
        setSelectedUnit('ALL');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update Mill Unit status.',
        'error'
      );
    } finally {
      setTogglingUnitId(null);
    }
  }

  function openCreateLoomDrawer(unitOverride?: ManufacturingUnit) {
    const targetUnit =
      unitOverride ||
      (selectedUnit !== 'ALL'
        ? selectedUnit
        : activeUnits[0]?.unitKey || manufacturingUnits[0]?.unitKey || 'Unit 1');
    const unitCfg = unitConfigByKey.get(targetUnit);
    const existingInUnit = looms.filter((l) => l.unit === targetUnit).length;
    const codePrefix = (unitCfg?.unitCode || targetUnit.replace('Unit ', 'U'))
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 8);
    const suggestedLoomNo = `${codePrefix}-L${String(existingInUnit + 1).padStart(2, '0')}`;

    setEditingLoom(null);
    setForm({
      ...buildInitialLoomForm(targetUnit, unitCfg?.supervisorName || ''),
      loomNumber: suggestedLoomNo,
    });
    setCustomAddonInput('');
    setArchivePrevOnEdit(true);
    setShowHistoryEditor(false);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditLoomDrawer(loom: LoomRecord) {
    setEditingLoom(loom);
    setForm({
      unit: loom.unit,
      loomNumber: loom.loomNumber,
      loomType: loom.loomType || 'Gamcha',
      loomSize: loom.loomSize || loom.loomWidthInches || '',
      loomWidthInches: loom.loomWidthInches || loom.loomSize || '',
      reedSpace: loom.reedSpace || '',
      addonMachinery: Array.isArray(loom.addonMachinery) ? [...loom.addonMachinery] : [],
      machineSerialNo: loom.machineSerialNo || '',
      addonMachineryNotes: loom.addonMachineryNotes || '',
      bundleId: loom.bundleId || '',
      bundleName: loom.bundleName || '',
      runningQuality: loom.runningQuality,
      runningQualityShade: loom.runningQualityShade,
      beamNumber: loom.beamNumber || '',
      warpWeftSpec: loom.warpWeftSpec || '',
      runningSince: loom.runningSince || todayIso,
      dayShiftOperator: loom.dayShiftOperator || loom.operatorName || '',
      dayShiftTiming: loom.dayShiftTiming || '08:00 AM – 08:00 PM',
      nightShiftOperator: loom.nightShiftOperator || '',
      nightShiftTiming: loom.nightShiftTiming || '08:00 PM – 08:00 AM',
      supervisorName: loom.supervisorName || '',
      status: loom.status,
      qualityHistory: (loom.qualityHistory || []).slice(0, 5).map((h) => ({ ...h })),
      remarks: loom.remarks || '',
    });
    setCustomAddonInput('');
    setArchivePrevOnEdit(true);
    setShowHistoryEditor((loom.qualityHistory || []).length > 0);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openChangeQualityModal(loom: LoomRecord) {
    setChangeQualityLoom(loom);
    setQualityChangeForm({
      newQuality: '',
      newShade: '',
      newBeamNumber: '',
      newWarpWeftSpec: loom.warpWeftSpec || '',
      changeDate: todayIso,
      dayShiftOperator: loom.dayShiftOperator || '',
      dayShiftTiming: loom.dayShiftTiming || '08:00 AM – 08:00 PM',
      nightShiftOperator: loom.nightShiftOperator || '',
      nightShiftTiming: loom.nightShiftTiming || '08:00 PM – 08:00 AM',
      supervisorName: loom.supervisorName || '',
      outgoingRemarks: '',
      nextStatus: 'Running',
    });
  }

  function openLogProductionModal(preselectedLoom?: LoomRecord) {
    const candidateLoom =
      preselectedLoom ||
      filteredLooms[0] ||
      unitScopedLooms[0] ||
      looms[0] ||
      null;

    if (!candidateLoom) {
      onNotify('Register at least one loom first before logging shift production.', 'error');
      return;
    }

    const defaultShift: ProductionShift =
      new Date().getHours() >= 20 || new Date().getHours() < 8
        ? 'Night Shift'
        : 'Day Shift';
    const shiftOperator =
      defaultShift === 'Day Shift'
        ? candidateLoom.dayShiftOperator || candidateLoom.operatorName
        : candidateLoom.nightShiftOperator || candidateLoom.operatorName;

    setEditingProdLog(null);
    setProdLoomId(candidateLoom.id);
    setProdDate(todayIso);
    setProdShift(defaultShift);
    setProdQuality(candidateLoom.runningQuality || '');
    setProdBeam(candidateLoom.beamNumber || '');
    setProdOperator(
      shiftOperator ||
        (currentMasterProfile?.category === 'Loom Operator'
          ? currentMasterProfile.name
          : '')
    );
    setProdSupervisor(
      candidateLoom.supervisorName ||
        unitConfigByKey.get(candidateLoom.unit)?.supervisorName ||
        ''
    );
    setProdQty('');
    setProdOutputUnit('Mtr');
    setProdEfficiency('');
    setProdDowntime('');
    setProdModalOpen(true);
  }

  function openEditProductionModal(log: LoomProductionLog) {
    setEditingProdLog(log);
    setProdLoomId(log.loomId);
    setProdDate(log.logDate);
    setProdShift(log.shift);
    setProdQuality(log.runningQuality);
    setProdBeam(log.beamNumber);
    setProdOperator(log.operatorName);
    setProdSupervisor(log.supervisorName);
    setProdQty(String(log.producedQty));
    setProdOutputUnit(log.outputUnit);
    setProdEfficiency(log.efficiencyNote);
    setProdDowntime(log.downtimeRemarks);
    setProdModalOpen(true);
  }

  function handleProductionLoomSelect(nextLoomId: string) {
    setProdLoomId(nextLoomId);
    const chosen = looms.find((l) => l.id === nextLoomId);
    if (!chosen) return;
    setProdQuality(chosen.runningQuality || '');
    setProdBeam(chosen.beamNumber || '');
    setProdOperator(
      prodShift === 'Day Shift'
        ? chosen.dayShiftOperator || chosen.operatorName || ''
        : chosen.nightShiftOperator || chosen.operatorName || ''
    );
    setProdSupervisor(
      chosen.supervisorName ||
        unitConfigByKey.get(chosen.unit)?.supervisorName ||
        ''
    );
  }

  function handleProductionShiftChange(nextShift: ProductionShift) {
    setProdShift(nextShift);
    const chosen = looms.find((l) => l.id === prodLoomId);
    if (!chosen) return;
    const matchedOp =
      nextShift === 'Day Shift'
        ? chosen.dayShiftOperator
        : chosen.nightShiftOperator;
    if (matchedOp) {
      setProdOperator(matchedOp);
    }
  }

  // =========================================================================
  // Submit Handlers
  // =========================================================================

  async function handleSaveLoom(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const resolvedWidth =
      (form.loomWidthInches || '').trim() || (form.loomSize || '').trim();

    if (!form.loomNumber.trim()) {
      setFormError('Enter a Loom Number (e.g. U1-L01 or L-14).');
      return;
    }
    if (!form.loomType.trim()) {
      setFormError('Select a Loom Type (Gamcha, Plain Tikken, or Rapier).');
      return;
    }
    if (!resolvedWidth) {
      setFormError('Enter or select a Loom Width (in inches).');
      return;
    }

    const duplicate = looms.find(
      (l) =>
        l.id !== editingLoom?.id &&
        l.unit === form.unit &&
        l.loomNumber.trim().toLowerCase() === form.loomNumber.trim().toLowerCase()
    );
    if (duplicate) {
      setFormError(
        `Loom ${form.loomNumber.trim()} already exists in ${getUnitDisplayLabel(
          form.unit
        )}. Use a unique Loom Number per unit.`
      );
      return;
    }

    const payload: CreateLoomInput = {
      ...form,
      loomSize: resolvedWidth,
      loomWidthInches: resolvedWidth,
      reedSpace: (form.reedSpace || '').trim(),
      machineSerialNo: (form.machineSerialNo || '').trim(),
      addonMachinery: Array.isArray(form.addonMachinery)
        ? form.addonMachinery.map((item) => item.trim()).filter(Boolean)
        : [],
      addonMachineryNotes: (form.addonMachineryNotes || '').trim(),
      bundleId: (form.bundleId || '').trim(),
      bundleName: (form.bundleName || '').trim(),
    };

    setSavingLoom(true);
    try {
      if (editingLoom) {
        await onUpdateLoom(editingLoom, payload, archivePrevOnEdit);
      } else {
        await onCreateLoom(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save loom.');
    } finally {
      setSavingLoom(false);
    }
  }

  async function handleConfirmQualityChange(e: React.FormEvent) {
    e.preventDefault();
    if (!changeQualityLoom) return;
    if (!qualityChangeForm.newQuality.trim()) {
      onNotify('Enter the New Running Quality to load on this loom.', 'error');
      return;
    }

    setSavingQualityChange(true);
    try {
      await onChangeLoomQuality(changeQualityLoom, qualityChangeForm);
      setChangeQualityLoom(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to change running quality.',
        'error'
      );
    } finally {
      setSavingQualityChange(false);
    }
  }

  async function handleSaveProductionLog(e: React.FormEvent) {
    e.preventDefault();
    const numericQty = Number(prodQty);
    if (Number.isNaN(numericQty) || numericQty < 0) {
      onNotify('Enter a valid produced quantity (0 or greater).', 'error');
      return;
    }

    setSavingProdLog(true);
    try {
      if (editingProdLog) {
        await onUpdateProductionLog(editingProdLog, {
          logDate: prodDate,
          shift: prodShift,
          runningQuality: prodQuality,
          beamNumber: prodBeam,
          operatorName: prodOperator,
          supervisorName: prodSupervisor,
          producedQty: numericQty,
          outputUnit: prodOutputUnit,
          efficiencyNote: prodEfficiency,
          downtimeRemarks: prodDowntime,
        });
      } else {
        const chosenLoom = looms.find((l) => l.id === prodLoomId);
        if (!chosenLoom) {
          onNotify('Select a valid loom.', 'error');
          setSavingProdLog(false);
          return;
        }
        await onCreateProductionLog({
          logDate: prodDate,
          shift: prodShift,
          loom: chosenLoom,
          runningQuality: prodQuality,
          beamNumber: prodBeam,
          operatorName: prodOperator,
          supervisorName: prodSupervisor,
          producedQty: numericQty,
          outputUnit: prodOutputUnit,
          efficiencyNote: prodEfficiency,
          downtimeRemarks: prodDowntime,
        });
      }
      setProdModalOpen(false);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to save shift production log.',
        'error'
      );
    } finally {
      setSavingProdLog(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      if (deleteLoomTarget) {
        await onDeleteLoom(deleteLoomTarget);
        if (inspectLoomId === deleteLoomTarget.id) setInspectLoomId(null);
        setDeleteLoomTarget(null);
      } else if (deleteLogTarget) {
        await onDeleteProductionLog(deleteLogTarget);
        setDeleteLogTarget(null);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to delete record.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  // =========================================================================
  // CSV Exports
  // =========================================================================

  function handleExportLoomsCsv() {
    const esc = (v?: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'UnitCode',
      'PlantName',
      'LoomNumber',
      'LoomType',
      'LoomWidthInches',
      'ReedSpace',
      'AddonMachinery',
      'MachineSerialNo',
      'AddonMachineryNotes',
      'LoomBundle',
      'Status',
      'RunningQuality',
      'Shade',
      'BeamNumber',
      'WarpWeftSpec',
      'RunningSince',
      'DayShiftOperator',
      'DayShiftTiming',
      'NightShiftOperator',
      'NightShiftTiming',
      'Supervisor',
      'LastQuality1',
      'LastQuality2',
      'LastQuality3',
      'LastQuality4',
      'LastQuality5',
      'Remarks',
    ];

    const rows = filteredLooms.map((l) => {
      const last5 = (l.qualityHistory || []).slice(0, 5);
      const qCol = (idx: number) => {
        const h = last5[idx];
        if (!h) return '""';
        const beamPart = h.beamNumber ? ` [Beam: ${h.beamNumber}]` : '';
        const period =
          h.startedAt || h.endedAt
            ? ` (${h.startedAt || '?'} to ${h.endedAt || '?'})`
            : '';
        return esc(`${h.quality}${h.shade ? ` - ${h.shade}` : ''}${beamPart}${period}`);
      };
      return [
        esc(getUnitCode(l.unit)),
        esc(getUnitPlantName(l.unit)),
        esc(l.loomNumber),
        esc(l.loomType),
        esc(l.loomWidthInches || l.loomSize),
        esc(l.reedSpace || ''),
        esc((l.addonMachinery || []).join('; ')),
        esc(l.machineSerialNo || ''),
        esc(l.addonMachineryNotes || ''),
        esc(l.bundleName || ''),
        esc(l.status),
        esc(l.runningQuality),
        esc(l.runningQualityShade),
        esc(l.beamNumber),
        esc(l.warpWeftSpec),
        esc(l.runningSince),
        esc(l.dayShiftOperator),
        esc(l.dayShiftTiming),
        esc(l.nightShiftOperator),
        esc(l.nightShiftTiming),
        esc(l.supervisorName),
        qCol(0),
        qCol(1),
        qCol(2),
        qCol(3),
        qCol(4),
        esc(l.remarks),
      ].join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Loom_Register_${
      selectedUnit === 'ALL' ? 'Active_Mill_Units' : getUnitCode(selectedUnit)
    }_${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filteredLooms.length} loom record(s) to CSV.`);
  }

  function handleExportProductionCsv() {
    const esc = (v?: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Date',
      'Shift',
      'UnitCode',
      'PlantName',
      'LoomNumber',
      'RunningQuality',
      'BeamNumber',
      'Operator',
      'Supervisor',
      'ProducedQty',
      'Unit',
      'EfficiencyNote',
      'DowntimeRemarks',
      'RecordedBy',
    ];
    const rows = filteredProductionLogs.map((log) =>
      [
        esc(log.logDate),
        esc(log.shift),
        esc(getUnitCode(log.unit)),
        esc(getUnitPlantName(log.unit)),
        esc(log.loomNumber),
        esc(log.runningQuality),
        esc(log.beamNumber),
        esc(log.operatorName),
        esc(log.supervisorName),
        log.producedQty,
        esc(log.outputUnit),
        esc(log.efficiencyNote),
        esc(log.downtimeRemarks),
        esc(log.recordedByName),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Shift_Production_Log_${prodFromDate || 'All'}_to_${prodToDate || todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filteredProductionLogs.length} shift production log(s) to CSV.`);
  }

  // History Editor Helpers
  function handleAddHistoryRow() {
    setForm((prev) => {
      if (prev.qualityHistory.length >= 5) return prev;
      return {
        ...prev,
        qualityHistory: [...prev.qualityHistory, createEmptyHistoryEntry()],
      };
    });
  }

  function handleUpdateHistoryRow(
    index: number,
    patch: Partial<LoomQualityHistoryEntry>
  ) {
    setForm((prev) => ({
      ...prev,
      qualityHistory: prev.qualityHistory.map((item, i) =>
        i === index ? { ...item, ...patch } : item
      ),
    }));
  }

  function handleRemoveHistoryRow(index: number) {
    setForm((prev) => ({
      ...prev,
      qualityHistory: prev.qualityHistory.filter((_, i) => i !== index),
    }));
  }

  return (
    <div className="space-y-5">
      {/* Shared Datalists for Fast Textile Floor Entry */}
      <datalist id="loom-type-suggestions">
        {LOOM_TYPE_SUGGESTIONS.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <datalist id="loom-size-suggestions">
        {LOOM_SIZE_SUGGESTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="loom-quality-suggestions">
        {qualitySuggestions.map((q) => (
          <option key={q} value={q} />
        ))}
      </datalist>
      <datalist id="loom-operator-suggestions">
        {allOperatorSuggestions.map((op) => (
          <option key={op} value={op} />
        ))}
      </datalist>
      <datalist id="loom-supervisor-suggestions">
        {allSupervisorSuggestions.map((sup) => (
          <option key={sup} value={sup} />
        ))}
      </datalist>

      {/* Supervisor / Loom Operator Portal Quick Strip */}
      {(isFloorPortalUser || myAssignedLoomCount > 0) && (
        <div className="arcline-surface px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFF] border-[#D6E4FF]">
          <div className="flex items-center gap-2.5 text-xs min-w-0">
            <UserCheck className="w-4 h-4 text-[#C8102E] shrink-0" />
            <span className="font-semibold text-[#14204A] truncate">
              {currentMasterProfile
                ? `${currentMasterProfile.category} Floor Portal · ${currentMasterProfile.name}`
                : `${currentUserName} · Floor View`}
            </span>
            <span className="text-[#8A96B3]">·</span>
            <span className="text-[#44537A] font-mono tabular-nums whitespace-nowrap">
              {myAssignedLoomCount} assigned {myAssignedLoomCount === 1 ? 'loom' : 'looms'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="arcline-segmented inline-flex p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMyLoomsOnly(false)}
                className={`px-2.5 py-1 rounded-[6px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                  !myLoomsOnly ? 'arcline-tab-active' : 'text-[#5C6B8A] hover:text-[#14204A]'
                }`}
              >
                All Looms
              </button>
              <button
                type="button"
                onClick={() => setMyLoomsOnly(true)}
                className={`px-2.5 py-1 rounded-[6px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                  myLoomsOnly ? 'arcline-tab-active' : 'text-[#5C6B8A] hover:text-[#14204A]'
                }`}
              >
                My Assigned Looms ({myAssignedLoomCount})
              </button>
            </div>
            <button
              type="button"
              onClick={() => openLogProductionModal()}
              className="btn-primary px-3 py-1 text-[11px] whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Log Shift Meters
            </button>
          </div>
        </div>
      )}

      {/* Top KPI Strip (4 Informative Flat Cards — House-Wise Totals + Green Running / Red Halt) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1: Total Machines with House-Wise Color Bar */}
        <button
          type="button"
          onClick={() => {
            setStatusFilter('ALL');
            setActiveTab('register');
          }}
          className={`arcline-surface px-4 py-3.5 text-left transition-colors cursor-pointer ${
            statusFilter === 'ALL'
              ? 'border-[#1B2A5E]/40'
              : 'hover:border-[#8A96B3]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#5C6B8A]">
            <span className="truncate">
              {selectedUnit === 'ALL'
                ? showInactiveUnits
                  ? `Total Machines (${manufacturingUnits.length} Houses)`
                  : `Total Machines (${activeUnits.length} Active ${activeUnits.length === 1 ? 'House' : 'Houses'})`
                : `${getUnitCode(selectedUnit)} · ${getUnitPlantName(selectedUnit)}`}
            </span>
            <span className="font-mono tabular-nums shrink-0 text-[#44537A]">
              {selectedUnit === 'ALL'
                ? `${kpis.activeHouses}/${visibleUnits.length} houses`
                : `${kpis.uniqueQualities} ${kpis.uniqueQualities === 1 ? 'quality' : 'qualities'}`}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-[#14204A] font-mono tabular-nums">
              {kpis.total}
            </span>
            <span className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
              {kpis.uniqueQualities}{' '}
              {kpis.uniqueQualities === 1 ? 'quality' : 'qualities'}
            </span>
          </div>
          {/* Proportional House-Wise Color Distribution Bar */}
          <div className="mt-2.5 h-1.5 w-full rounded-[2px] bg-[#ECEAE4] overflow-hidden flex">
            {selectedUnit === 'ALL' ? (
              kpis.total > 0 ? (
                visibleUnits.map((u) => {
                  const cnt = unitStats[u.unitKey].total;
                  if (cnt <= 0) return null;
                  const theme = MANUFACTURING_UNIT_COLORS[u.unitKey];
                  const widthPct = (cnt / kpis.total) * 100;
                  return (
                    <div
                      key={u.id}
                      style={{ width: `${widthPct}%` }}
                      title={`${u.unitCode} (${u.plantName}): ${cnt} machines`}
                      className={`${theme.barBgClass} h-full`}
                    />
                  );
                })
              ) : null
            ) : (
              <div
                style={{ width: kpis.total > 0 ? '100%' : '0%' }}
                className={`${MANUFACTURING_UNIT_COLORS[selectedUnit].barBgClass} h-full`}
              />
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums text-[#5C6B8A]">
            {selectedUnit === 'ALL' ? (
              visibleUnits.some((u) => unitStats[u.unitKey].total > 0) ? (
                visibleUnits.map((u) => {
                  const cnt = unitStats[u.unitKey].total;
                  if (cnt === 0) return null;
                  const theme = MANUFACTURING_UNIT_COLORS[u.unitKey];
                  return (
                    <span key={u.id} className="inline-flex items-center gap-1">
                      <span className={`w-1.5 h-1.5 rounded-[1px] ${theme.dotClass}`} />
                      <span className={theme.textClass}>{u.unitCode}</span>
                      <span className="text-[#2D3B63]">{cnt}</span>
                    </span>
                  );
                })
              ) : (
                <span>No machines added yet</span>
              )
            ) : (
              <span>
                Day ops {kpis.dayOpsAssigned}/{kpis.total} · Night ops{' '}
                {kpis.nightOpsAssigned}/{kpis.total}
              </span>
            )}
          </div>
        </button>

        {/* Card 2: Running Machines (GREEN) */}
        <button
          type="button"
          onClick={() => {
            setStatusFilter((prev) => (prev === 'Running' ? 'ALL' : 'Running'));
            setActiveTab('register');
          }}
          className={`arcline-surface px-4 py-3.5 text-left transition-colors cursor-pointer ${
            statusFilter === 'Running'
              ? 'border-emerald-600 bg-emerald-50/40'
              : 'hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-emerald-800">
            <span className="inline-flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Running Machines</span>
            </span>
            <span className="font-mono tabular-nums font-semibold text-emerald-700">
              {kpis.runningPct}%
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">
              {kpis.running}
            </span>
            <span className="text-[11px] text-emerald-800/80 font-mono tabular-nums">
              of {kpis.total} active
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-[2px] bg-emerald-100 overflow-hidden">
            <div
              style={{ width: `${kpis.runningPct}%` }}
              className="h-full bg-emerald-600 transition-all"
            />
          </div>
          <div className="mt-1.5 text-[10px] text-[#44537A] flex items-center justify-between gap-2">
            <span>Green indicates running</span>
            <span className="font-mono text-emerald-700">
              {statusFilter === 'Running' ? 'Filtered' : 'Click to filter'}
            </span>
          </div>
        </button>

        {/* Card 3: Halt / Stopped Machines (RED) */}
        <button
          type="button"
          onClick={() => {
            setStatusFilter((prev) => (prev === 'HALTED' ? 'ALL' : 'HALTED'));
            setActiveTab('register');
          }}
          className={`arcline-surface px-4 py-3.5 text-left transition-colors cursor-pointer ${
            statusFilter === 'HALTED'
              ? 'border-red-600 bg-red-50/45'
              : 'hover:border-red-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-red-800">
            <span className="inline-flex items-center gap-1.5">
              <OctagonAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Halt / Stopped</span>
            </span>
            <span className="font-mono tabular-nums font-semibold text-red-700">
              {kpis.haltedPct}%
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-red-700 font-mono tabular-nums">
              {kpis.halted}
            </span>
            <span className="text-[11px] text-red-800/80 font-mono tabular-nums">
              {kpis.beamChange} Beam · {kpis.maintenance} Maint · {kpis.idle} Idle
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-[2px] bg-red-100 overflow-hidden">
            <div
              style={{ width: `${kpis.haltedPct}%` }}
              className="h-full bg-red-600 transition-all"
            />
          </div>
          <div className="mt-1.5 text-[10px] text-[#44537A] flex items-center justify-between gap-2">
            <span>Red indicates halt / stopped</span>
            <span className="font-mono text-red-700">
              {statusFilter === 'HALTED' ? 'Filtered' : 'Click to filter'}
            </span>
          </div>
        </button>

        {/* Card 4: Today's Shift Output & Staffing */}
        <div className="arcline-surface px-4 py-3.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#5C6B8A]">
            <span>Today&apos;s Shift Output</span>
            <span className="font-mono tabular-nums text-[#44537A]">
              {kpis.avgMetersPerRunning > 0
                ? `${kpis.avgMetersPerRunning} m/loom`
                : 'Mtr logged'}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-[#C8102E] font-mono tabular-nums">
              {kpis.todayTotalMeters.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] text-[#5C6B8A] font-mono tabular-nums whitespace-nowrap">
              D {kpis.todayDayMeters.toLocaleString('en-IN')} · N{' '}
              {kpis.todayNightMeters.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-[2px] bg-[#ECEAE4] overflow-hidden flex">
            {kpis.todayTotalMeters > 0 && (
              <>
                <div
                  style={{
                    width: `${(kpis.todayDayMeters / kpis.todayTotalMeters) * 100}%`,
                  }}
                  className="h-full bg-[#C8102E]"
                />
                <div
                  style={{
                    width: `${(kpis.todayNightMeters / kpis.todayTotalMeters) * 100}%`,
                  }}
                  className="h-full bg-[#1B2A5E]"
                />
              </>
            )}
          </div>
          <div className="mt-1.5 text-[10px] font-mono tabular-nums text-[#5C6B8A] flex items-center justify-between gap-2">
            <span>
              Day Ops {kpis.dayOpsAssigned}/{kpis.total}
            </span>
            <span>
              Night Ops {kpis.nightOpsAssigned}/{kpis.total}
            </span>
          </div>
        </div>
      </div>

      {/* House-Wise Machine Summary (Active / Inactive Manufacturing Units) */}
      <div className="arcline-surface p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
              <Factory className="w-4 h-4 text-[#C8102E]" />
              <span>
                House-Wise Machine Overview ({activeUnits.length} Active /{' '}
                {manufacturingUnits.length} Mill Units)
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#44537A]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-[2px] bg-emerald-600" />
                <span className="text-emerald-700 font-medium">Running</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-[2px] bg-red-600" />
                <span className="text-red-700 font-medium">Halt / Stopped</span>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {inactiveUnits.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = !showInactiveUnits;
                  setShowInactiveUnits(next);
                  if (!next && selectedUnit !== 'ALL' && !activeUnitKeys.has(selectedUnit)) {
                    setSelectedUnit('ALL');
                  }
                }}
                className={`px-2.5 py-1 rounded-[4px] border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  showInactiveUnits
                    ? 'bg-[#1B2A5E] border-[#1B2A5E] text-white'
                    : 'bg-white border-[#D8E0EE] text-[#44537A] hover:border-[#8A96B3]'
                }`}
              >
                {showInactiveUnits ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                <span>
                  {showInactiveUnits
                    ? `Hide Inactive (${inactiveUnits.length})`
                    : `Show Inactive (${inactiveUnits.length})`}
                </span>
              </button>
            )}
            {perms.isAdminOrAbove && (
              <button
                type="button"
                onClick={openManageUnitsModal}
                className="btn-secondary px-2.5 py-1 text-[11px] whitespace-nowrap"
              >
                <Settings2 className="w-3.5 h-3.5 text-[#C8102E]" />
                Manage Mill Units
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {/* All Visible Houses Summary Card */}
          {(() => {
            const totalAll = visibleLoomsPool.length;
            const runAll = visibleLoomsPool.filter((l) => isLoomRunning(l.status)).length;
            const haltAll = totalAll - runAll;
            const runPctAll = totalAll > 0 ? (runAll / totalAll) * 100 : 0;
            const isSelected = selectedUnit === 'ALL';
            return (
              <button
                type="button"
                onClick={() => setSelectedUnit('ALL')}
                className={`rounded-[4px] border text-left transition-all cursor-pointer overflow-hidden flex flex-col ${
                  isSelected
                    ? 'bg-[#1B2A5E] border-[#1B2A5E] text-white'
                    : 'bg-[#F4F6FA] border-[#D8E0EE] text-[#14204A] hover:bg-white'
                }`}
              >
                <div className="h-[3px] w-full flex bg-[#C6D2E6]">
                  {totalAll > 0 &&
                    visibleUnits.map((u) => {
                      const c = unitStats[u.unitKey].total;
                      if (c <= 0) return null;
                      return (
                        <div
                          key={u.id}
                          style={{ width: `${(c / totalAll) * 100}%` }}
                          className={MANUFACTURING_UNIT_COLORS[u.unitKey].barBgClass}
                        />
                      );
                    })}
                </div>
                <div className="p-2.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${
                          isSelected ? 'text-[#FDE68A]' : 'text-[#5C6B8A]'
                        }`}
                      >
                        {showInactiveUnits ? `ALL ${visibleUnits.length}` : `ACTIVE ${activeUnits.length}`}
                      </span>
                      <span
                        className={`font-mono tabular-nums text-sm font-bold ${
                          isSelected ? 'text-white' : 'text-[#14204A]'
                        }`}
                      >
                        {totalAll}
                      </span>
                    </div>
                    <div
                      className={`text-xs font-medium truncate mt-0.5 ${
                        isSelected ? 'text-white' : 'text-[#14204A]'
                      }`}
                    >
                      {showInactiveUnits ? 'All Houses' : 'Active Houses'}
                    </div>
                  </div>
                  <div className="mt-2 space-y-1">
                    <div className="h-1.5 w-full rounded-[1px] bg-black/10 overflow-hidden flex">
                      {totalAll > 0 && (
                        <>
                          <div
                            style={{ width: `${runPctAll}%` }}
                            className="h-full bg-emerald-500"
                          />
                          <div
                            style={{ width: `${100 - runPctAll}%` }}
                            className="h-full bg-red-500"
                          />
                        </>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span
                        className={
                          isSelected
                            ? 'text-emerald-300 font-semibold'
                            : 'text-emerald-700 font-semibold'
                        }
                      >
                        {runAll} Run
                      </span>
                      <span
                        className={
                          isSelected
                            ? 'text-red-300 font-semibold'
                            : 'text-red-700 font-semibold'
                        }
                      >
                        {haltAll} Stop
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            );
          })()}

          {/* Visible Mill Unit Cards (Active + Optional Inactive) */}
          {visibleUnits.map((unitCfg) => {
            const st = unitStats[unitCfg.unitKey];
            const theme = MANUFACTURING_UNIT_COLORS[unitCfg.unitKey];
            const isUnitActive = isManufacturingUnitActive(unitCfg);
            const active = selectedUnit === unitCfg.unitKey;
            const runPct = st.total > 0 ? (st.running / st.total) * 100 : 0;
            const isToggling = togglingUnitId === unitCfg.id;

            return (
              <div
                key={unitCfg.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedUnit(unitCfg.unitKey)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedUnit(unitCfg.unitKey);
                  }
                }}
                title={`${unitCfg.unitCode} — ${unitCfg.plantName} (${
                  isUnitActive ? 'Active' : 'Inactive'
                }): ${st.total} machines (${st.running} Running, ${st.halted} Halt/Stopped)${
                  unitCfg.supervisorName ? ` · Sup: ${unitCfg.supervisorName}` : ''
                }`}
                className={`rounded-[4px] border text-left transition-all cursor-pointer overflow-hidden min-w-0 flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B2A5E] ${
                  active
                    ? 'bg-[#1B2A5E] border-[#1B2A5E] text-white'
                    : isUnitActive
                    ? `${theme.softBgClass} ${theme.borderClass} text-[#14204A] hover:bg-white`
                    : 'bg-[#F4F5F7] border-[#D8DCE6] text-[#5C6B8A] hover:bg-white'
                }`}
              >
                {/* Distinct House-Wise Top Accent Bar */}
                <div
                  className={`h-[3px] w-full ${
                    isUnitActive ? theme.barBgClass : 'bg-[#B8C2D6]'
                  }`}
                />
                <div className="p-2.5 flex-1 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold truncate ${
                          active
                            ? 'text-white/90'
                            : isUnitActive
                            ? theme.textClass
                            : 'text-[#6E7C99]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-[1px] shrink-0 ${
                            isUnitActive ? theme.dotClass : 'bg-[#94A3B8]'
                          }`}
                        />
                        <span className="truncate">{unitCfg.unitCode}</span>
                      </span>
                      <span
                        className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
                          active
                            ? 'text-white'
                            : st.total > 0 && isUnitActive
                            ? 'text-[#14204A]'
                            : 'text-[#8A96B3]'
                        }`}
                      >
                        {st.total}
                      </span>
                    </div>
                    <div
                      className={`text-xs font-medium truncate mt-0.5 ${
                        active
                          ? 'text-white'
                          : isUnitActive
                          ? 'text-[#14204A]'
                          : 'text-[#5C6B8A]'
                      }`}
                    >
                      {unitCfg.plantName}
                    </div>
                    {!isUnitActive && (
                      <div
                        className={`text-[10px] font-medium mt-0.5 ${
                          active ? 'text-amber-200' : 'text-[#6E7C99]'
                        }`}
                      >
                        Inactive
                      </div>
                    )}
                  </div>

                  <div className="mt-2 space-y-1">
                    {/* Running (Green) vs Halt/Stopped (Red) Live Ratio Bar */}
                    <div
                      className={`h-1.5 w-full rounded-[1px] overflow-hidden flex ${
                        active ? 'bg-white/15' : 'bg-white/80 border border-black/5'
                      }`}
                    >
                      {st.total > 0 && (
                        <>
                          <div
                            style={{ width: `${runPct}%` }}
                            className="h-full bg-emerald-500"
                          />
                          <div
                            style={{ width: `${100 - runPct}%` }}
                            className="h-full bg-red-500"
                          />
                        </>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
                      {!isUnitActive && perms.isAdminOrAbove ? (
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={(e) => handleQuickToggleUnitActive(e, unitCfg, true)}
                          className={`inline-flex items-center gap-1 font-sans font-semibold text-[10px] cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                            active
                              ? 'text-emerald-300 hover:text-white'
                              : 'text-emerald-700 hover:underline'
                          }`}
                        >
                          <Power className="w-2.5 h-2.5" />
                          {isToggling ? 'Activating...' : 'Activate'}
                        </button>
                      ) : (
                        <>
                          <span
                            className={
                              active
                                ? 'text-emerald-300 font-semibold'
                                : 'text-emerald-700 font-semibold'
                            }
                          >
                            {st.running} Run
                          </span>
                          <span
                            className={
                              active
                                ? 'text-red-300 font-semibold'
                                : st.halted > 0
                                ? 'text-red-700 font-semibold'
                                : 'text-[#5C6B8A]'
                            }
                          >
                            {st.halted} Stop
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Running Quality & Machine Type Distribution Footer inside Overview */}
        {(kpis.topQualities.length > 0 || kpis.loomTypeBreakdown.length > 0) && (
          <div className="pt-2.5 border-t border-[#ECEAE4] flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[11px]">
            {kpis.loomTypeBreakdown.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#44537A]">
                <span className="font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A]">
                  Machine Types
                </span>
                {kpis.loomTypeBreakdown.map(([type, count], idx) => (
                  <React.Fragment key={type}>
                    {idx > 0 && <span className="text-[#C6D2E6]">·</span>}
                    <button
                      type="button"
                      onClick={() =>
                        setLoomTypeFilter((prev) => (prev === type ? 'ALL' : type))
                      }
                      className={`hover:text-[#14204A] cursor-pointer ${
                        loomTypeFilter === type
                          ? 'text-[#C8102E] font-semibold underline'
                          : ''
                      }`}
                    >
                      <span>{type}</span>{' '}
                      <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                        {count}
                      </span>
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
            {kpis.topQualities.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#44537A]">
                <span className="font-display text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5C6B8A]">
                  Top Running Qualities
                </span>
                {kpis.topQualities.map(([qName, count], idx) => (
                  <React.Fragment key={qName}>
                    {idx > 0 && <span className="text-[#C6D2E6]">·</span>}
                    <button
                      type="button"
                      onClick={() =>
                        setSearch((prev) => (prev === qName ? '' : qName))
                      }
                      className="hover:text-[#14204A] cursor-pointer"
                    >
                      <span>{qName}</span>{' '}
                      <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                        ({count})
                      </span>
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live Machine Floor Board (Green = Running, Red = Halt / Stopped, Grouped by House Color) */}
      {looms.length > 0 && (
        <div className="arcline-surface overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D8E0EE] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <LayoutGrid className="w-4 h-4 text-[#C8102E]" />
              <span className="text-xs font-semibold text-[#14204A]">
                Live Machine Floor Board
              </span>
              <span className="text-[#C6D2E6]">·</span>
              <span className="text-[11px] font-mono tabular-nums text-[#44537A]">
                {filteredLooms.length}{' '}
                {filteredLooms.length === 1 ? 'machine' : 'machines'} shown
              </span>
              <span className="text-[#C6D2E6]">·</span>
              <span className="text-[11px] font-mono tabular-nums text-emerald-700 font-semibold">
                {filteredLooms.filter((l) => isLoomRunning(l.status)).length} Running
              </span>
              <span className="text-[#C6D2E6]">/</span>
              <span className="text-[11px] font-mono tabular-nums text-red-700 font-semibold">
                {filteredLooms.filter((l) => !isLoomRunning(l.status)).length} Halt / Stopped
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFloorBoardExpanded((prev) => !prev)}
              className="btn-secondary px-2.5 py-1 text-[11px] whitespace-nowrap"
            >
              {floorBoardExpanded ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  Hide Floor Board
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  Show Floor Board
                </>
              )}
            </button>
          </div>

          {floorBoardExpanded && (
            <div className="p-4 space-y-4">
              {loomsByHouse.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#5C6B8A]">
                  No machines match the current unit or status filter.
                </div>
              ) : (
                loomsByHouse.map(({ unitCfg, machines, runningCount, haltedCount }) => {
                  const houseTheme = MANUFACTURING_UNIT_COLORS[unitCfg.unitKey];
                  return (
                    <div key={unitCfg.id} className="space-y-2">
                      {/* House Group Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#ECEAE4]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-[2px] shrink-0 ${houseTheme.dotClass}`}
                          />
                          <span
                            className={`font-mono text-xs font-bold ${houseTheme.textClass}`}
                          >
                            {unitCfg.unitCode}
                          </span>
                          <span className="text-xs font-semibold text-[#14204A] truncate">
                            {unitCfg.plantName}
                          </span>
                          {unitCfg.supervisorName && (
                            <span className="text-[11px] text-[#5C6B8A] truncate">
                              · Sup: {unitCfg.supervisorName}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums shrink-0">
                          <span className="text-[#2D3B63] font-semibold">
                            {machines.length} total
                          </span>
                          <span className="text-[#C6D2E6]">·</span>
                          <span className="text-emerald-700 font-semibold">
                            {runningCount} running
                          </span>
                          <span className="text-[#C6D2E6]">·</span>
                          <span className="text-red-700 font-semibold">
                            {haltedCount} stopped
                          </span>
                        </div>
                      </div>

                      {machines.length === 0 ? (
                        <div className="py-3 px-3 text-[11px] text-[#5C6B8A] bg-[#F4F6FA] rounded-[4px] border border-[#D8E0EE]">
                          No machines registered in {unitCfg.plantName} yet.
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2">
                          {machines.map((loom) => {
                            const running = isLoomRunning(loom.status);
                            return (
                              <div
                                key={loom.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => setInspectLoomId(loom.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setInspectLoomId(loom.id);
                                  }
                                }}
                                title={`${loom.loomNumber} (${loom.loomType} ${loom.loomSize}) — ${
                                  running ? 'Running' : `Halt / Stopped (${loom.status})`
                                }${loom.runningQuality ? ` · ${loom.runningQuality}` : ''}`}
                                className={`rounded-[4px] border text-left transition-all cursor-pointer overflow-hidden flex flex-col ${
                                  running
                                    ? 'bg-emerald-50/75 border-emerald-300 hover:border-emerald-600'
                                    : 'bg-red-50/85 border-red-300 hover:border-red-600'
                                }`}
                              >
                                <div
                                  className={`h-[3px] w-full ${
                                    running ? 'bg-emerald-600' : 'bg-red-600'
                                  }`}
                                />
                                <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                                  <div>
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="font-mono text-xs font-bold text-[#14204A] truncate">
                                        {loom.loomNumber}
                                      </span>
                                      <span
                                        className={`font-mono text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                                          running
                                            ? 'text-emerald-700'
                                            : 'text-red-700'
                                        }`}
                                      >
                                        {running ? 'RUN' : 'HALT'}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-medium text-[#14204A] truncate mt-0.5">
                                      {loom.runningQuality && onOpenItemProfile ? (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenItemProfile({ itemName: loom.runningQuality });
                                          }}
                                          title={`Open ${loom.runningQuality} item profile`}
                                          className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 truncate max-w-full block text-left cursor-pointer"
                                        >
                                          {loom.runningQuality}
                                        </button>
                                      ) : (
                                        loom.runningQuality || 'No quality assigned'
                                      )}
                                    </div>
                                    <div className="text-[10px] text-[#44537A] font-mono tabular-nums truncate">
                                      {loom.loomType} · {loom.loomSize}
                                    </div>
                                  </div>
                                  <div className="pt-1 border-t border-black/5 flex items-center justify-between gap-1 text-[10px]">
                                    <span
                                      className={`font-medium truncate ${
                                        running
                                          ? 'text-emerald-800'
                                          : 'text-red-800'
                                      }`}
                                    >
                                      {running ? 'Running' : loom.status}
                                    </span>
                                    {loom.beamNumber && (
                                      <span className="font-mono text-[#44537A] truncate">
                                        {loom.beamNumber}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Sub-View Switcher (Loom Register vs Loom Bundles vs Daily Shift Production) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="arcline-segmented inline-flex p-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className={`px-3.5 py-1.5 rounded-[7px] font-medium transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'register'
                ? 'arcline-tab-active'
                : 'text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            <span>Loom Floor Register</span>
            <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
              {filteredLooms.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bundles')}
            className={`px-3.5 py-1.5 rounded-[7px] font-medium transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'bundles'
                ? 'arcline-tab-active'
                : 'text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            <span>Loom Bundles</span>
            <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
              {
                loomBundles.filter((b) => {
                  const uCfg = unitConfigByKey.get(b.unit);
                  if (!showInactiveUnits && uCfg && !isManufacturingUnitActive(uCfg)) return false;
                  if (selectedUnit !== 'ALL' && b.unit !== selectedUnit) return false;
                  return true;
                }).length
              }
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('production')}
            className={`px-3.5 py-1.5 rounded-[7px] font-medium transition-all cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              activeTab === 'production'
                ? 'arcline-tab-active'
                : 'text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            <span>Daily Shift Production</span>
            <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
              {filteredProductionLogs.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeTab === 'register' ? (
            <>
              <button
                type="button"
                onClick={handleExportLoomsCsv}
                disabled={filteredLooms.length === 0}
                className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => openLogProductionModal()}
                disabled={looms.length === 0}
                className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap disabled:opacity-50"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-[#C8102E]" />
                Log Shift Meters
              </button>
              <button
                type="button"
                onClick={() => openCreateLoomDrawer()}
                className="btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Loom
              </button>
            </>
          ) : activeTab === 'bundles' ? (
            <button
              type="button"
              onClick={() => openCreateLoomDrawer()}
              className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Loom
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleExportProductionCsv}
                disabled={filteredProductionLogs.length === 0}
                className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => openLogProductionModal()}
                disabled={looms.length === 0}
                className="btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Shift Production
              </button>
            </>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1B: NAMED LOOM BUNDLES (OPERATOR SETS & BULK SHIFT LOGGING)   */}
      {/* ================================================================= */}
      {activeTab === 'bundles' && (
        <LoomBundlesPanel
          isAdminOrAbove={perms.isAdminOrAbove}
          todayIso={todayIso}
          selectedUnit={selectedUnit}
          showInactiveUnits={showInactiveUnits}
          manufacturingUnits={manufacturingUnits}
          looms={looms}
          bundles={loomBundles}
          productionLogs={productionLogs}
          operatorSuggestions={allOperatorSuggestions}
          supervisorSuggestions={allSupervisorSuggestions}
          onCreateBundle={onCreateLoomBundle}
          onUpdateBundle={onUpdateLoomBundle}
          onDeleteBundle={onDeleteLoomBundle}
          onBulkLogShiftProduction={onCreateProductionLogsBatch}
          onInspectLoom={(loomId) => setInspectLoomId(loomId)}
          onNotify={onNotify}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 1: LOOM FLOOR REGISTER                                        */}
      {/* ================================================================= */}
      {activeTab === 'register' && (
        <>
          <div className="arcline-surface p-3.5 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search loom #, type, width, add-ons, serial #, bundle, quality, operator..."
                className="arcline-input pl-8 py-1.5 text-xs w-full"
              />
            </div>

            <select
              value={loomTypeFilter}
              onChange={(e) => setLoomTypeFilter(e.target.value)}
              aria-label="Filter by Loom Type"
              className="arcline-input py-1.5 text-xs w-auto min-w-[135px]"
            >
              <option value="ALL">All Loom Types</option>
              {distinctLoomTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={bundleFilter}
              onChange={(e) => setBundleFilter(e.target.value)}
              aria-label="Filter by Loom Bundle"
              className="arcline-input py-1.5 text-xs w-auto min-w-[140px]"
            >
              <option value="ALL">All Bundles</option>
              <option value="UNBUNDLED">Unbundled Looms</option>
              {loomBundles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bundleName} ({getUnitCode(b.unit)})
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | 'HALTED' | LoomStatus)
              }
              aria-label="Filter by Status"
              className="arcline-input py-1.5 text-xs w-auto min-w-[155px]"
            >
              <option value="ALL">All Statuses</option>
              <option value="Running">Running (Green)</option>
              <option value="HALTED">All Halt / Stopped (Red)</option>
              {LOOM_STATUSES.filter((s) => s !== 'Running').map((s) => (
                <option key={s} value={s}>
                  Halt — {s}
                </option>
              ))}
            </select>

            {(search ||
              loomTypeFilter !== 'ALL' ||
              bundleFilter !== 'ALL' ||
              statusFilter !== 'ALL' ||
              myLoomsOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setLoomTypeFilter('ALL');
                  setBundleFilter('ALL');
                  setStatusFilter('ALL');
                  setMyLoomsOnly(false);
                }}
                className="text-xs text-[#C8102E] hover:underline px-2 cursor-pointer whitespace-nowrap"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="arcline-surface overflow-hidden">
            {filteredLooms.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-3">
                <div className="w-10 h-10 rounded-[4px] bg-[#EDF1F8] border border-[#D8E0EE] flex items-center justify-center mx-auto text-[#5C6B8A]">
                  <Factory className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#14204A]">
                    {looms.length === 0
                      ? 'No looms registered across your active Mill Units yet'
                      : selectedUnit !== 'ALL' && unitStats[selectedUnit].total === 0
                      ? `No looms registered in ${getUnitDisplayLabel(selectedUnit)} yet`
                      : 'No looms match your active filters'}
                  </div>
                  <p className="text-xs text-[#5C6B8A] max-w-lg mx-auto">
                    Activate the Mill Units you run, register each Gamcha, Plain Tikken, or
                    Rapier loom with width, reed space, and add-on machinery specs, and bundle
                    looms under shared Day &amp; Night operators.
                  </p>
                </div>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  {perms.isAdminOrAbove && looms.length === 0 && (
                    <button
                      type="button"
                      onClick={openManageUnitsModal}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      Manage Mill Units
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openCreateLoomDrawer()}
                    className="btn-primary px-3.5 py-1.5 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {selectedUnit !== 'ALL'
                      ? `Add First Loom to ${getUnitCode(selectedUnit)}`
                      : 'Register First Loom'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8E0EE] bg-[#F4F6FA] text-[11px] font-semibold text-[#5C6B8A] uppercase tracking-wider">
                      <th className="py-2.5 px-4 whitespace-nowrap">Plant, Loom &amp; Bundle</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Type, Width &amp; Add-Ons</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">
                        Running Quality &amp; Beam
                      </th>
                      <th className="py-2.5 px-4 whitespace-nowrap">
                        Day &amp; Night Operators
                      </th>
                      <th className="py-2.5 px-4 whitespace-nowrap">
                        Last 5 Running Qualities
                      </th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8E0EE] text-xs">
                    {filteredLooms.map((loom) => {
                      const last5 = (loom.qualityHistory || []).slice(0, 5);
                      const latestLog = latestLogByLoomId.get(loom.id);
                      const widthLabel = loom.loomWidthInches || loom.loomSize;
                      const addons = Array.isArray(loom.addonMachinery)
                        ? loom.addonMachinery
                        : [];
                      return (
                        <tr
                          key={loom.id}
                          className="hover:bg-[#F9FAFB] transition-colors align-top"
                        >
                          {/* Plant, Loom # & Bundle (House-Wise Color Tagged) */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            {(() => {
                              const houseTheme = MANUFACTURING_UNIT_COLORS[loom.unit];
                              return (
                                <button
                                  type="button"
                                  onClick={() => setInspectLoomId(loom.id)}
                                  className="text-left group cursor-pointer"
                                >
                                  <div className="font-mono font-semibold text-[#14204A] group-hover:text-[#C8102E] transition-colors">
                                    {loom.loomNumber}
                                  </div>
                                  <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex items-center gap-1.5">
                                    <span
                                      className={`w-2 h-2 rounded-[2px] shrink-0 ${houseTheme.dotClass}`}
                                    />
                                    <span
                                      className={`font-mono font-semibold ${houseTheme.textClass}`}
                                    >
                                      {getUnitCode(loom.unit)}
                                    </span>
                                    <span>· {getUnitPlantName(loom.unit)}</span>
                                  </div>
                                  {loom.bundleName && (
                                    <div className="text-[10px] text-[#1B2A5E] font-medium mt-0.5 flex items-center gap-1">
                                      <Layers className="w-3 h-3 text-[#5C6B8A] shrink-0" />
                                      <span className="truncate max-w-[165px]">
                                        {loom.bundleName}
                                      </span>
                                    </div>
                                  )}
                                </button>
                              );
                            })()}
                          </td>

                          {/* Loom Type, Width, Reed Space, Add-On Machinery & Serial */}
                          <td className="py-3 px-4 min-w-[185px] max-w-[240px]">
                            <div className="font-medium text-[#14204A]">
                              {loom.loomType}
                            </div>
                            <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1.5">
                              <span>W: {widthLabel || '—'}</span>
                              {loom.reedSpace && (
                                <>
                                  <span className="text-[#C6D2E6]">·</span>
                                  <span>RS: {loom.reedSpace}</span>
                                </>
                              )}
                            </div>
                            {addons.length > 0 && (
                              <div className="text-[10px] text-[#44537A] mt-0.5 truncate" title={addons.join(', ')}>
                                {addons.join(' · ')}
                              </div>
                            )}
                            {loom.machineSerialNo && (
                              <div className="text-[10px] text-[#8A96B3] font-mono tabular-nums mt-0.5 truncate">
                                S/N {loom.machineSerialNo}
                              </div>
                            )}
                          </td>

                          {/* Running Quality, Beam # & Warp/Weft Spec */}
                          <td className="py-3 px-4 min-w-[205px]">
                            <div className="font-medium text-[#14204A]">
                              {loom.runningQuality ? (
                                onOpenItemProfile ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenItemProfile({ itemName: loom.runningQuality });
                                    }}
                                    title={`Open ${loom.runningQuality} item profile`}
                                    className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                                  >
                                    {loom.runningQuality}
                                  </button>
                                ) : (
                                  loom.runningQuality
                                )
                              ) : (
                                <span className="text-[#8A96B3] italic">
                                  Not Assigned
                                </span>
                              )}
                              {loom.runningQualityShade && (
                                <span className="font-normal text-[#44537A]">
                                  {' '}
                                  · {loom.runningQualityShade}
                                </span>
                              )}
                            </div>
                            {(loom.beamNumber || loom.warpWeftSpec) && (
                              <div className="text-[11px] text-[#44537A] mt-0.5 flex flex-wrap items-center gap-1.5">
                                {loom.beamNumber && (
                                  <span className="font-mono tabular-nums text-[#14204A]">
                                    Beam {loom.beamNumber}
                                  </span>
                                )}
                                {loom.beamNumber && loom.warpWeftSpec && (
                                  <span className="text-[#C6D2E6]">·</span>
                                )}
                                {loom.warpWeftSpec && <span>{loom.warpWeftSpec}</span>}
                              </div>
                            )}
                            <div className="text-[10px] text-[#8A96B3] font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-1.5">
                              {loom.runningSince && <span>Since {loom.runningSince}</span>}
                              {latestLog && (
                                <>
                                  {loom.runningSince && <span>·</span>}
                                  <span className="text-[#44537A]">
                                    Last log: {latestLog.producedQty}{' '}
                                    {latestLog.outputUnit} (
                                    {latestLog.shift === 'Day Shift' ? 'Day' : 'Night'},{' '}
                                    {latestLog.logDate})
                                  </span>
                                </>
                              )}
                            </div>
                          </td>

                          {/* Separate Day & Night Shift Operators */}
                          <td className="py-3 px-4 min-w-[195px]">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <Sun className="w-3 h-3 text-amber-600 shrink-0" />
                                <span className="text-[#5C6B8A] shrink-0">Day:</span>
                                <span className="font-medium text-[#14204A] truncate">
                                  {loom.dayShiftOperator || 'Unassigned'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <Moon className="w-3 h-3 text-indigo-600 shrink-0" />
                                <span className="text-[#5C6B8A] shrink-0">Night:</span>
                                <span className="font-medium text-[#14204A] truncate">
                                  {loom.nightShiftOperator || 'Unassigned'}
                                </span>
                              </div>
                              {loom.supervisorName && (
                                <div className="text-[10px] text-[#8A96B3]">
                                  Sup: {loom.supervisorName}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Last 5 Running Quality Details */}
                          <td className="py-3 px-4 min-w-[200px] max-w-[260px]">
                            {last5.length === 0 ? (
                              <span className="text-[11px] text-[#8A96B3]">
                                No past qualities yet
                              </span>
                            ) : (
                              <div className="space-y-1">
                                <div className="text-[11px] text-[#2D3B63] truncate">
                                  <span className="font-mono text-[10px] text-[#5C6B8A] mr-1">
                                    #1
                                  </span>
                                  {last5[0].quality && onOpenItemProfile ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onOpenItemProfile({ itemName: last5[0].quality });
                                      }}
                                      title={`Open ${last5[0].quality} item profile`}
                                      className="font-medium text-[#2D3B63] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                    >
                                      {last5[0].quality}
                                    </button>
                                  ) : (
                                    <span className="font-medium">{last5[0].quality}</span>
                                  )}
                                  {last5[0].endedAt && (
                                    <span className="text-[#8A96B3] font-mono tabular-nums ml-1">
                                      ({last5[0].endedAt})
                                    </span>
                                  )}
                                </div>
                                {last5[1] && (
                                  <div className="text-[11px] text-[#5C6B8A] truncate">
                                    <span className="font-mono text-[10px] text-[#8A96B3] mr-1">
                                      #2
                                    </span>
                                    {last5[1].quality && onOpenItemProfile ? (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onOpenItemProfile({ itemName: last5[1].quality });
                                        }}
                                        title={`Open ${last5[1].quality} item profile`}
                                        className="text-[#5C6B8A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                                      >
                                        {last5[1].quality}
                                      </button>
                                    ) : (
                                      last5[1].quality
                                    )}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setInspectLoomId(loom.id)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                                >
                                  <History className="w-3 h-3" />
                                  Last {last5.length}{' '}
                                  {last5.length === 1 ? 'Quality' : 'Qualities'}
                                </button>
                              </div>
                            )}
                          </td>

                          {/* Inline Status Dropdown (Green = Running, Red = Halt / Stopped) */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="space-y-0.5">
                              <div className="inline-flex items-center gap-1.5">
                                <span
                                  className={`w-2 h-2 rounded-[2px] shrink-0 ${getLoomStatusDotClass(
                                    loom.status
                                  )}`}
                                />
                                <select
                                  value={loom.status}
                                  onChange={(e) =>
                                    onUpdateLoomStatus(
                                      loom.id,
                                      e.target.value as LoomStatus
                                    )
                                  }
                                  aria-label={`Status for ${loom.loomNumber}`}
                                  className={`bg-transparent text-xs font-semibold cursor-pointer focus:outline-none hover:underline ${getLoomStatusTextClass(
                                    loom.status
                                  )}`}
                                >
                                  {LOOM_STATUSES.map((st) => (
                                    <option key={st} value={st} className="text-[#14204A]">
                                      {st === 'Running' ? 'Running' : `Halt · ${st}`}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div
                                className={`text-[10px] font-mono ${
                                  isLoomRunning(loom.status)
                                    ? 'text-emerald-700/80'
                                    : 'text-red-700/80'
                                }`}
                              >
                                {isLoomRunning(loom.status) ? 'Active' : 'Stopped'}
                              </div>
                            </div>
                          </td>

                          {/* Row Actions */}
                          <td className="py-3 px-4 whitespace-nowrap text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openLogProductionModal(loom)}
                                title="Log Daily Day/Night Shift Production Meters"
                                className="btn-secondary px-2 py-1 text-[11px] whitespace-nowrap"
                              >
                                <ClipboardCheck className="w-3 h-3 text-emerald-600" />
                                Output
                              </button>
                              <button
                                type="button"
                                onClick={() => openChangeQualityModal(loom)}
                                title="Change Running Quality / Beam (auto-saves current to Last 5)"
                                className="btn-secondary px-2 py-1 text-[11px] whitespace-nowrap"
                              >
                                <ArrowLeftRight className="w-3 h-3 text-[#C8102E]" />
                                Change
                              </button>
                              <button
                                type="button"
                                onClick={() => setInspectLoomId(loom.id)}
                                title="Inspect Loom, Last 5 Qualities & Shift Logs"
                                className="p-1.5 text-[#5C6B8A] hover:text-[#C8102E] hover:bg-[#F2F4F7] rounded-md cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditLoomDrawer(loom)}
                                title="Edit Loom"
                                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#F2F4F7] rounded-md cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {perms.isAdminOrAbove && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteLoomTarget(loom)}
                                  title="Delete Loom"
                                  className="p-1.5 text-[#5C6B8A] hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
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
        </>
      )}

      {/* ================================================================= */}
      {/* TAB 2: DAILY SHIFT PRODUCTION LOG (DAY & NIGHT METERS)            */}
      {/* ================================================================= */}
      {activeTab === 'production' && (
        <>
          <div className="arcline-surface p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Search loom #, quality, beam #, operator..."
                  className="arcline-input pl-8 py-1.5 text-xs w-full"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <input
                  type="date"
                  value={prodFromDate}
                  onChange={(e) => setProdFromDate(e.target.value)}
                  aria-label="From Date"
                  className="arcline-input py-1.5 text-xs font-mono"
                />
                <span className="text-[#8A96B3]">to</span>
                <input
                  type="date"
                  value={prodToDate}
                  onChange={(e) => setProdToDate(e.target.value)}
                  aria-label="To Date"
                  className="arcline-input py-1.5 text-xs font-mono"
                />
              </div>

              <select
                value={prodShiftFilter}
                onChange={(e) =>
                  setProdShiftFilter(e.target.value as 'ALL' | ProductionShift)
                }
                aria-label="Filter by Production Shift"
                className="arcline-input py-1.5 text-xs w-auto min-w-[120px]"
              >
                <option value="ALL">All Shifts</option>
                <option value="Day Shift">Day Shift</option>
                <option value="Night Shift">Night Shift</option>
              </select>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setProdFromDate(todayIso);
                    setProdToDate(todayIso);
                  }}
                  className="btn-secondary px-2 py-1 text-[11px]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProdFromDate(getDaysAgoIso(6));
                    setProdToDate(todayIso);
                  }}
                  className="btn-secondary px-2 py-1 text-[11px]"
                >
                  7 Days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProdFromDate('');
                    setProdToDate('');
                  }}
                  className="btn-secondary px-2 py-1 text-[11px]"
                >
                  All
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#D8E0EE]">
              <div>
                <span className="text-[#5C6B8A]">Day Shift: </span>
                <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                  {productionSummary.dayMtr.toLocaleString('en-IN')} Mtr
                </span>
              </div>
              <div>
                <span className="text-[#5C6B8A]">Night Shift: </span>
                <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                  {productionSummary.nightMtr.toLocaleString('en-IN')} Mtr
                </span>
              </div>
              <div>
                <span className="text-[#5C6B8A]">Total: </span>
                <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                  {productionSummary.totalMtr.toLocaleString('en-IN')} Mtr
                </span>
              </div>
            </div>
          </div>

          <div className="arcline-surface overflow-hidden">
            {filteredProductionLogs.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-3">
                <div className="w-10 h-10 rounded-[4px] bg-[#EDF1F8] border border-[#D8E0EE] flex items-center justify-center mx-auto text-[#5C6B8A]">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#14204A]">
                    No shift production entries found for this filter
                  </div>
                  <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
                    Record Day Shift and Night Shift meter output per loom with beam
                    numbers, operator accountability, efficiency, and downtime notes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openLogProductionModal()}
                  disabled={looms.length === 0}
                  className="btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Log First Shift Production
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#D8E0EE] bg-[#F4F6FA] text-[11px] font-semibold text-[#5C6B8A] uppercase tracking-wider">
                      <th className="py-2.5 px-4 whitespace-nowrap">Date &amp; Shift</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Plant &amp; Loom</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">
                        Quality &amp; Beam
                      </th>
                      <th className="py-2.5 px-4 whitespace-nowrap">
                        Operator &amp; Supervisor
                      </th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">
                        Produced Output
                      </th>
                      <th className="py-2.5 px-4 whitespace-nowrap">
                        Efficiency / Downtime
                      </th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8E0EE] text-xs">
                    {filteredProductionLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="hover:bg-[#F9FAFB] transition-colors align-top"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono tabular-nums font-semibold text-[#14204A]">
                            {log.logDate}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5 inline-flex items-center gap-1">
                            {log.shift === 'Day Shift' ? (
                              <Sun className="w-3 h-3 text-amber-600" />
                            ) : (
                              <Moon className="w-3 h-3 text-indigo-600" />
                            )}
                            <span>{log.shift}</span>
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[#14204A]">
                            {log.loomNumber}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                            <span className="font-mono font-medium text-[#2D3B63]">
                              {getUnitCode(log.unit)}
                            </span>{' '}
                            · {getUnitPlantName(log.unit)}
                          </div>
                        </td>

                        <td className="py-3 px-4 min-w-[170px]">
                          <div className="font-medium text-[#14204A]">
                            {log.runningQuality && onOpenItemProfile ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenItemProfile({ itemName: log.runningQuality });
                                }}
                                title={`Open ${log.runningQuality} item profile`}
                                className="font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                              >
                                {log.runningQuality}
                              </button>
                            ) : (
                              log.runningQuality || '—'
                            )}
                          </div>
                          {log.beamNumber && (
                            <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums mt-0.5">
                              Beam: {log.beamNumber}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 min-w-[155px]">
                          <div className="font-medium text-[#14204A]">
                            {log.operatorName || 'Unassigned'}
                          </div>
                          {log.supervisorName && (
                            <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                              Sup: {log.supervisorName}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <div className="font-mono tabular-nums font-semibold text-[#14204A]">
                            {log.producedQty.toLocaleString('en-IN')}{' '}
                            <span className="text-[11px] font-normal text-[#5C6B8A]">
                              {log.outputUnit}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4 min-w-[170px] max-w-[260px]">
                          {log.efficiencyNote && (
                            <div className="text-[11px] font-medium text-[#2D3B63]">
                              {log.efficiencyNote}
                            </div>
                          )}
                          {log.downtimeRemarks && (
                            <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                              {log.downtimeRemarks}
                            </div>
                          )}
                          {!log.efficiencyNote && !log.downtimeRemarks && (
                            <span className="text-[11px] text-[#8A96B3]">—</span>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openEditProductionModal(log)}
                              title="Edit Shift Log"
                              className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#F2F4F7] rounded-md cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {perms.isAdminOrAbove && (
                              <button
                                type="button"
                                onClick={() => setDeleteLogTarget(log)}
                                title="Delete Shift Log"
                                className="p-1.5 text-[#5C6B8A] hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* MODAL 1: MANAGE MILL UNITS (ACTIVATE / DEACTIVATE & PLANT CONFIG) */}
      {/* ================================================================= */}
      {unitsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-[#14204A]">
                  Manage Mill Units (Activate / Deactivate &amp; Custom Plant Names)
                </h2>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Activate or deactivate any unit at will. Deactivated units are hidden from
                  the active floor and KPI totals while keeping all loom profiles and history
                  intact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnitsModalOpen(false)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveUnits}
              className="flex-1 overflow-y-auto p-6 space-y-3"
            >
              {unitDrafts.map((draft, idx) => {
                const isUnitOn = draft.isActive !== false;
                return (
                  <div
                    key={draft.id}
                    className={`p-3.5 rounded-[4px] border space-y-2.5 transition-colors ${
                      isUnitOn
                        ? 'bg-[#F4F6FA] border-[#D8E0EE]'
                        : 'bg-slate-50/80 border-slate-200 opacity-85'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E3E8F2]">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#14204A]">
                          {draft.unitKey}
                        </span>
                        <span className="text-[#C6D2E6]">·</span>
                        <span
                          className={`text-[11px] font-medium ${
                            isUnitOn ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {isUnitOn ? 'Active on Floor' : 'Deactivated (Hidden from Floor)'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setUnitDrafts((prev) =>
                            prev.map((u, i) =>
                              i === idx ? { ...u, isActive: !(u.isActive !== false) } : u
                            )
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-[11px] font-medium border whitespace-nowrap transition-colors cursor-pointer ${
                          isUnitOn
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {isUnitOn ? 'Active · Click to Deactivate' : 'Inactive · Click to Activate'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                          Unit Code *
                        </label>
                        <input
                          type="text"
                          value={draft.unitCode}
                          onChange={(e) =>
                            setUnitDrafts((prev) =>
                              prev.map((u, i) =>
                                i === idx
                                  ? { ...u, unitCode: e.target.value.toUpperCase() }
                                  : u
                              )
                            )
                          }
                          placeholder={`U${idx + 1}`}
                          maxLength={16}
                          required
                          className="arcline-input text-xs font-mono uppercase w-full"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                          Custom Plant / Shed Name *
                        </label>
                        <input
                          type="text"
                          value={draft.plantName}
                          onChange={(e) =>
                            setUnitDrafts((prev) =>
                              prev.map((u, i) =>
                                i === idx ? { ...u, plantName: e.target.value } : u
                              )
                            )
                          }
                          placeholder="e.g. Main Rapier Plant"
                          maxLength={80}
                          required
                          className="arcline-input text-xs w-full"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                          Unit Supervisor
                        </label>
                        <input
                          type="text"
                          list="loom-supervisor-suggestions"
                          value={draft.supervisorName}
                          onChange={(e) =>
                            setUnitDrafts((prev) =>
                              prev.map((u, i) =>
                                i === idx ? { ...u, supervisorName: e.target.value } : u
                              )
                            )
                          }
                          placeholder="Supervisor name"
                          maxLength={120}
                          className="arcline-input text-xs w-full"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-medium text-[#5C6B8A] mb-1">
                          Location / Shed
                        </label>
                        <input
                          type="text"
                          value={draft.location}
                          onChange={(e) =>
                            setUnitDrafts((prev) =>
                              prev.map((u, i) =>
                                i === idx ? { ...u, location: e.target.value } : u
                              )
                            )
                          }
                          placeholder="e.g. Sector 2 / Plot 14"
                          maxLength={120}
                          className="arcline-input text-xs w-full"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="pt-3 border-t border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                  {unitDrafts.filter((u) => u.isActive !== false).length} of {unitDrafts.length}{' '}
                  Mill Units Active
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setUnitsModalOpen(false)}
                    className="btn-secondary px-3.5 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingUnits}
                    className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                  >
                    {savingUnits ? 'Saving...' : 'Save Mill Units'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DRAWER 2: ADD / EDIT LOOM SLIDE-OVER                              */}
      {/* ================================================================= */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-[#D8E0EE] flex flex-col">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-[#14204A]">
                  {editingLoom
                    ? `Edit Loom · ${getUnitCode(editingLoom.unit)} · ${editingLoom.loomNumber}`
                    : 'Register New Loom'}
                </h2>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Loom specs, Running Quality, Beam #, Warp/Weft, separate Day &amp; Night
                  Operators &amp; Last 5 Quality History.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveLoom}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {formError && (
                <div className="px-3.5 py-2.5 rounded-[4px] bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {formError}
                </div>
              )}

              {/* Unit, Loom #, Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Manufacturing Unit *
                  </label>
                  <select
                    value={form.unit}
                    onChange={(e) => {
                      const nextUnit = e.target.value as ManufacturingUnit;
                      const unitSup = unitConfigByKey.get(nextUnit)?.supervisorName || '';
                      setForm((prev) => {
                        const existingBundle = loomBundles.find(
                          (b) => b.id === prev.bundleId && b.unit === nextUnit
                        );
                        return {
                          ...prev,
                          unit: nextUnit,
                          supervisorName: prev.supervisorName || unitSup,
                          bundleId: existingBundle ? existingBundle.id : '',
                          bundleName: existingBundle ? existingBundle.bundleName : '',
                        };
                      });
                    }}
                    className="arcline-input text-xs w-full"
                    required
                  >
                    {manufacturingUnits.map((u) => (
                      <option key={u.id} value={u.unitKey}>
                        {u.unitCode} · {u.plantName}
                        {!isManufacturingUnitActive(u) ? ' (Inactive)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Loom Number *
                  </label>
                  <input
                    type="text"
                    value={form.loomNumber}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, loomNumber: e.target.value }))
                    }
                    placeholder="e.g. U1-L01 or L-14"
                    className="arcline-input text-xs font-mono w-full"
                    maxLength={40}
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Status *
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        status: e.target.value as LoomStatus,
                      }))
                    }
                    className="arcline-input text-xs w-full"
                  >
                    {LOOM_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3 Core Loom Types */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-[#44537A]">
                  Loom Type *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CORE_LOOM_TYPES.map((typeOption, idx) => {
                    const selected =
                      form.loomType.trim().toLowerCase() === typeOption.toLowerCase();
                    return (
                      <button
                        key={typeOption}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, loomType: typeOption }))
                        }
                        className={`px-3 py-2 rounded-[4px] border text-xs font-medium text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#14204A] border-[#14204A] text-white'
                            : 'bg-white border-[#D8E0EE] text-[#2D3B63] hover:border-[#8FA3C8] hover:bg-[#F4F6FA]'
                        }`}
                      >
                        <span
                          className={`font-mono text-[10px] mr-1.5 ${
                            selected ? 'text-white/75' : 'text-[#5C6B8A]'
                          }`}
                        >
                          {idx + 1}.
                        </span>
                        {typeOption}
                      </button>
                    );
                  })}
                </div>
                {form.loomType.trim() &&
                  !CORE_LOOM_TYPES.some(
                    (t) => t.toLowerCase() === form.loomType.trim().toLowerCase()
                  ) && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-[4px] px-2.5 py-1.5">
                      Legacy loom type currently set:{' '}
                      <strong className="font-mono">{form.loomType}</strong>. Select one of the
                      3 standard types above to standardize this profile.
                    </div>
                  )}
              </div>

              {/* Loom Width, Reed Space, Serial No. & Add-On Machinery */}
              <div className="pt-3 border-t border-[#D8E0EE] space-y-3.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14204A]">
                  <Wrench className="w-3.5 h-3.5 text-[#C8102E]" />
                  Loom Width &amp; Add-On Machinery Details
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Loom Width (Inches) *
                    </label>
                    <input
                      type="text"
                      list="loom-size-suggestions"
                      value={form.loomWidthInches || form.loomSize}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          loomWidthInches: val,
                          loomSize: val,
                        }));
                      }}
                      placeholder='e.g. 56", 64", 72"'
                      className="arcline-input text-xs font-mono w-full"
                      maxLength={40}
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Reed Space
                    </label>
                    <input
                      type="text"
                      value={form.reedSpace || ''}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, reedSpace: e.target.value }))
                      }
                      placeholder='e.g. 60" RS / 190 cm'
                      className="arcline-input text-xs font-mono w-full"
                      maxLength={40}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Machine Serial No.
                    </label>
                    <input
                      type="text"
                      value={form.machineSerialNo || ''}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, machineSerialNo: e.target.value }))
                      }
                      placeholder="e.g. RP-2024-089"
                      className="arcline-input text-xs font-mono w-full"
                      maxLength={80}
                    />
                  </div>
                </div>

                {/* Width Quick-Pick Row */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-medium text-[#5C6B8A] mr-1">
                    Quick Width:
                  </span>
                  {LOOM_WIDTH_INCHES_PRESETS.map((preset) => {
                    const isPicked =
                      (form.loomWidthInches || form.loomSize).trim() === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            loomWidthInches: preset,
                            loomSize: preset,
                          }))
                        }
                        className={`px-2 py-0.5 rounded-[3px] border text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                          isPicked
                            ? 'bg-[#14204A] border-[#14204A] text-white'
                            : 'bg-[#F4F6FA] border-[#D8E0EE] text-[#44537A] hover:border-[#8FA3C8]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                {/* Add-On Machinery Attachments Matrix */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-[#44537A]">
                    Add-On Machinery Attachments
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {LOOM_ADDON_MACHINERY_PRESETS.map((addon) => {
                      const currentAddons = form.addonMachinery || [];
                      const isActiveAddon = currentAddons.some(
                        (a) => a.toLowerCase() === addon.toLowerCase()
                      );
                      return (
                        <button
                          key={addon}
                          type="button"
                          onClick={() => {
                            setForm((prev) => {
                              const list = prev.addonMachinery || [];
                              const exists = list.some(
                                (a) => a.toLowerCase() === addon.toLowerCase()
                              );
                              return {
                                ...prev,
                                addonMachinery: exists
                                  ? list.filter(
                                      (a) => a.toLowerCase() !== addon.toLowerCase()
                                    )
                                  : [...list, addon],
                              };
                            });
                          }}
                          className={`px-2.5 py-1 rounded-[4px] border text-[11px] font-medium transition-colors cursor-pointer ${
                            isActiveAddon
                              ? 'bg-[#EEF2F9] border-[#14204A] text-[#14204A]'
                              : 'bg-white border-[#D8E0EE] text-[#5C6B8A] hover:border-[#8FA3C8] hover:text-[#14204A]'
                          }`}
                        >
                          {isActiveAddon ? '✓ ' : '+ '}
                          {addon}
                        </button>
                      );
                    })}

                    {/* Render any custom attachments not in presets */}
                    {(form.addonMachinery || [])
                      .filter(
                        (item) =>
                          !LOOM_ADDON_MACHINERY_PRESETS.some(
                            (p) => p.toLowerCase() === item.toLowerCase()
                          )
                      )
                      .map((customItem) => (
                        <span
                          key={customItem}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-[#14204A] bg-[#EEF2F9] text-[11px] font-medium text-[#14204A]"
                        >
                          ✓ {customItem}
                          <button
                            type="button"
                            onClick={() =>
                              setForm((prev) => ({
                                ...prev,
                                addonMachinery: (prev.addonMachinery || []).filter(
                                  (a) => a.toLowerCase() !== customItem.toLowerCase()
                                ),
                              }))
                            }
                            className="text-[#5C6B8A] hover:text-[#C8102E] cursor-pointer"
                            title="Remove attachment"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                  </div>

                  {/* Add Custom Attachment Inline */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={customAddonInput}
                      onChange={(e) => setCustomAddonInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const trimmed = customAddonInput.trim();
                          if (!trimmed) return;
                          setForm((prev) => {
                            const list = prev.addonMachinery || [];
                            if (
                              list.some(
                                (a) => a.toLowerCase() === trimmed.toLowerCase()
                              )
                            ) {
                              return prev;
                            }
                            return { ...prev, addonMachinery: [...list, trimmed] };
                          });
                          setCustomAddonInput('');
                        }
                      }}
                      placeholder="Add custom attachment (e.g. 16-Shaft Staubli Dobby, Extra Beam)..."
                      maxLength={60}
                      className="arcline-input text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = customAddonInput.trim();
                        if (!trimmed) return;
                        setForm((prev) => {
                          const list = prev.addonMachinery || [];
                          if (
                            list.some(
                              (a) => a.toLowerCase() === trimmed.toLowerCase()
                            )
                          ) {
                            return prev;
                          }
                          return { ...prev, addonMachinery: [...list, trimmed] };
                        });
                        setCustomAddonInput('');
                      }}
                      className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                {/* Custom Add-On Machinery Notes */}
                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Custom Add-On Machinery Notes
                  </label>
                  <textarea
                    rows={2}
                    value={form.addonMachineryNotes || ''}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        addonMachineryNotes: e.target.value,
                      }))
                    }
                    placeholder="Optional notes on dobby capacity, cam box, weft feeder count, motor HP, or custom attachments..."
                    maxLength={400}
                    className="arcline-input text-xs w-full resize-none"
                  />
                </div>
              </div>

              {/* Running Quality, Beam # & Warp/Weft Specs */}
              <div className="pt-3 border-t border-[#D8E0EE] space-y-3.5">
                <div className="text-xs font-semibold text-[#14204A]">
                  Running Quality, Beam &amp; Warp/Weft Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Current Running Quality
                    </label>
                    <input
                      type="text"
                      list="loom-quality-suggestions"
                      value={form.runningQuality}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          runningQuality: e.target.value,
                        }))
                      }
                      placeholder="Select from Items Catalog or type running fabric quality"
                      className="arcline-input text-xs w-full"
                      maxLength={140}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Shade / Variant
                    </label>
                    <input
                      type="text"
                      value={form.runningQualityShade}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          runningQualityShade: e.target.value,
                        }))
                      }
                      placeholder="e.g. Natural Beige, Kora White"
                      className="arcline-input text-xs w-full"
                      maxLength={80}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Beam Number
                    </label>
                    <input
                      type="text"
                      value={form.beamNumber}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, beamNumber: e.target.value }))
                      }
                      placeholder="e.g. BM-204 / W-18"
                      className="arcline-input text-xs font-mono w-full"
                      maxLength={60}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Warp / Weft &amp; Reed-Pick Spec
                    </label>
                    <input
                      type="text"
                      value={form.warpWeftSpec}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, warpWeftSpec: e.target.value }))
                      }
                      placeholder="e.g. 60s × 60s · 92×80 Reed/Pick"
                      className="arcline-input text-xs w-full"
                      maxLength={140}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Running Since Date
                    </label>
                    <input
                      type="date"
                      value={form.runningSince}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, runningSince: e.target.value }))
                      }
                      className="arcline-input text-xs font-mono w-full"
                    />
                  </div>
                </div>

                {editingLoom &&
                  editingLoom.runningQuality &&
                  form.runningQuality.trim().toLowerCase() !==
                    editingLoom.runningQuality.trim().toLowerCase() && (
                    <label className="flex items-start gap-2 text-xs text-[#2D3B63] bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] px-3 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={archivePrevOnEdit}
                        onChange={(e) => setArchivePrevOnEdit(e.target.checked)}
                        className="mt-0.5 rounded border-[#C6D2E6] text-[#C8102E]"
                      />
                      <span>
                        Automatically archive outgoing quality{' '}
                        <strong className="text-[#14204A]">
                          {editingLoom.runningQuality}
                        </strong>{' '}
                        {editingLoom.beamNumber ? `(Beam ${editingLoom.beamNumber}) ` : ''}
                        as #1 in Last 5 Running Quality Details
                      </span>
                    </label>
                  )}
              </div>

              {/* Loom Bundle & Separate Day / Night Shift Operators */}
              <div className="pt-3 border-t border-[#D8E0EE] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#14204A]">
                    Loom Bundle &amp; Day / Night Shift Operators
                  </div>
                  {form.bundleName && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14204A]">
                      <Layers className="w-3 h-3 text-[#C8102E]" />
                      {form.bundleName}
                    </span>
                  )}
                </div>

                {/* Optional Loom Bundle Assignment */}
                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Assign to Loom Bundle (Optional — Auto-fills Shared Operators)
                  </label>
                  <select
                    value={form.bundleId || ''}
                    onChange={(e) => {
                      const pickedId = e.target.value;
                      if (!pickedId) {
                        setForm((prev) => ({ ...prev, bundleId: '', bundleName: '' }));
                        return;
                      }
                      const chosen = loomBundles.find((b) => b.id === pickedId);
                      if (!chosen) return;
                      setForm((prev) => ({
                        ...prev,
                        bundleId: chosen.id,
                        bundleName: chosen.bundleName,
                        dayShiftOperator:
                          chosen.dayShiftOperator || prev.dayShiftOperator,
                        dayShiftTiming:
                          chosen.dayShiftTiming || prev.dayShiftTiming,
                        nightShiftOperator:
                          chosen.nightShiftOperator || prev.nightShiftOperator,
                        nightShiftTiming:
                          chosen.nightShiftTiming || prev.nightShiftTiming,
                        supervisorName: chosen.supervisorName || prev.supervisorName,
                      }));
                    }}
                    className="arcline-input text-xs w-full"
                  >
                    <option value="">Standalone Loom (No Bundle)</option>
                    {loomBundles
                      .filter((b) => b.unit === form.unit)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bundleName}
                          {b.dayShiftOperator ? ` · Day: ${b.dayShiftOperator}` : ''}
                          {b.nightShiftOperator ? ` · Night: ${b.nightShiftOperator}` : ''}
                        </option>
                      ))}
                  </select>
                  {loomBundles.filter((b) => b.unit === form.unit).length === 0 && (
                    <p className="text-[10px] text-[#5C6B8A] mt-1">
                      No bundles created for {getUnitCode(form.unit)} yet. Create one in the{' '}
                      <strong>Loom Bundles</strong> tab to group looms (e.g. Loom 1–4 under 1
                      operator).
                    </p>
                  )}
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
                      value={form.dayShiftOperator}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          dayShiftOperator: e.target.value,
                        }))
                      }
                      placeholder="Select from Masters → Loom Operator"
                      className="arcline-input text-xs w-full"
                      maxLength={120}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Day Shift Timing
                    </label>
                    <input
                      type="text"
                      value={form.dayShiftTiming}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, dayShiftTiming: e.target.value }))
                      }
                      placeholder="08:00 AM – 08:00 PM"
                      className="arcline-input text-xs font-mono w-full"
                      maxLength={60}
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
                      value={form.nightShiftOperator}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          nightShiftOperator: e.target.value,
                        }))
                      }
                      placeholder="Select from Masters → Loom Operator"
                      className="arcline-input text-xs w-full"
                      maxLength={120}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Night Shift Timing
                    </label>
                    <input
                      type="text"
                      value={form.nightShiftTiming}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          nightShiftTiming: e.target.value,
                        }))
                      }
                      placeholder="08:00 PM – 08:00 AM"
                      className="arcline-input text-xs font-mono w-full"
                      maxLength={60}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                      Unit / Floor Supervisor (Optional)
                    </label>
                    <input
                      type="text"
                      list="loom-supervisor-suggestions"
                      value={form.supervisorName}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          supervisorName: e.target.value,
                        }))
                      }
                      placeholder="Auto-suggested from Masters → Supervisor"
                      className="arcline-input text-xs w-full"
                      maxLength={120}
                    />
                  </div>
                </div>
              </div>

              {/* Last 5 Running Quality History (Collapsible Manual Editor) */}
              <div className="pt-3 border-t border-[#D8E0EE] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      Last 5 Running Quality Details ({form.qualityHistory.length}/5)
                    </div>
                    <div className="text-[11px] text-[#5C6B8A]">
                      Auto-recorded on every Quality/Beam Change, or enter past qualities
                      manually.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowHistoryEditor((prev) => !prev)}
                    className="btn-secondary px-2.5 py-1 text-[11px] whitespace-nowrap"
                  >
                    {showHistoryEditor ? 'Hide History' : 'Edit Past 5'}
                  </button>
                </div>

                {showHistoryEditor && (
                  <div className="space-y-2.5">
                    {form.qualityHistory.map((entry, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono font-semibold text-[#44537A]">
                            Past Quality #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveHistoryRow(idx)}
                            className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            list="loom-quality-suggestions"
                            value={entry.quality}
                            onChange={(e) =>
                              handleUpdateHistoryRow(idx, { quality: e.target.value })
                            }
                            placeholder="Past Quality Name *"
                            className="arcline-input text-xs w-full"
                            maxLength={140}
                          />
                          <input
                            type="text"
                            value={entry.beamNumber || ''}
                            onChange={(e) =>
                              handleUpdateHistoryRow(idx, { beamNumber: e.target.value })
                            }
                            placeholder="Beam # (Optional)"
                            className="arcline-input text-xs font-mono w-full"
                            maxLength={60}
                          />
                          <input
                            type="date"
                            value={entry.startedAt}
                            onChange={(e) =>
                              handleUpdateHistoryRow(idx, { startedAt: e.target.value })
                            }
                            title="Started Date"
                            className="arcline-input text-xs font-mono w-full"
                          />
                          <input
                            type="date"
                            value={entry.endedAt}
                            onChange={(e) =>
                              handleUpdateHistoryRow(idx, { endedAt: e.target.value })
                            }
                            title="Ended Date"
                            className="arcline-input text-xs font-mono w-full"
                          />
                          <input
                            type="text"
                            list="loom-operator-suggestions"
                            value={entry.dayShiftOperator || entry.operatorName || ''}
                            onChange={(e) =>
                              handleUpdateHistoryRow(idx, {
                                dayShiftOperator: e.target.value,
                                operatorName: e.target.value,
                              })
                            }
                            placeholder="Day Operator"
                            className="arcline-input text-xs w-full"
                            maxLength={120}
                          />
                          <input
                            type="text"
                            list="loom-operator-suggestions"
                            value={entry.nightShiftOperator || ''}
                            onChange={(e) =>
                              handleUpdateHistoryRow(idx, {
                                nightShiftOperator: e.target.value,
                              })
                            }
                            placeholder="Night Operator"
                            className="arcline-input text-xs w-full"
                            maxLength={120}
                          />
                        </div>
                      </div>
                    ))}

                    {form.qualityHistory.length < 5 && (
                      <button
                        type="button"
                        onClick={handleAddHistoryRow}
                        className="btn-secondary px-3 py-1.5 text-xs w-full justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Past Quality Row ({form.qualityHistory.length}/5)
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Remarks */}
              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Floor Remarks / Maintenance Notes
                </label>
                <textarea
                  value={form.remarks}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, remarks: e.target.value }))
                  }
                  rows={2}
                  maxLength={600}
                  placeholder="Optional mechanical notes, spare parts, or yarn instructions..."
                  className="arcline-input text-xs w-full"
                />
              </div>

              <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-secondary px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLoom}
                  className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
                >
                  {savingLoom
                    ? 'Saving...'
                    : editingLoom
                    ? 'Save Loom Changes'
                    : 'Register Loom'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 3: CHANGE RUNNING QUALITY / BEAM CHANGE                     */}
      {/* ================================================================= */}
      {changeQualityLoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#14204A]">
                  Change Quality / Beam · {getUnitCode(changeQualityLoom.unit)} ·{' '}
                  <span className="font-mono">{changeQualityLoom.loomNumber}</span>
                </h3>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Automatically saves the outgoing quality &amp; beam as #1 in Last 5
                  Running Quality Details.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChangeQualityLoom(null)}
                className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmQualityChange} className="p-5 space-y-4">
              {changeQualityLoom.runningQuality && (
                <div className="p-3 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] text-xs space-y-1">
                  <div className="text-[11px] font-medium text-[#5C6B8A]">
                    Outgoing Running Quality (Archived as Past #1)
                  </div>
                  <div className="font-semibold text-[#14204A]">
                    {changeQualityLoom.runningQuality}
                    {changeQualityLoom.runningQualityShade
                      ? ` · ${changeQualityLoom.runningQualityShade}`
                      : ''}
                    {changeQualityLoom.beamNumber
                      ? ` · Beam ${changeQualityLoom.beamNumber}`
                      : ''}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                    Since {changeQualityLoom.runningSince || '—'} · Day:{' '}
                    {changeQualityLoom.dayShiftOperator || '—'} · Night:{' '}
                    {changeQualityLoom.nightShiftOperator || '—'}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    New Running Quality *
                  </label>
                  <input
                    type="text"
                    list="loom-quality-suggestions"
                    value={qualityChangeForm.newQuality}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        newQuality: e.target.value,
                      }))
                    }
                    placeholder="Select or enter new running quality"
                    className="arcline-input text-xs w-full"
                    maxLength={140}
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    New Shade / Variant
                  </label>
                  <input
                    type="text"
                    value={qualityChangeForm.newShade}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        newShade: e.target.value,
                      }))
                    }
                    placeholder="e.g. Ivory, Dyed Navy"
                    className="arcline-input text-xs w-full"
                    maxLength={80}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    New Beam Number
                  </label>
                  <input
                    type="text"
                    value={qualityChangeForm.newBeamNumber}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        newBeamNumber: e.target.value,
                      }))
                    }
                    placeholder="e.g. BM-315"
                    className="arcline-input text-xs font-mono w-full"
                    maxLength={60}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    New Warp / Weft Spec
                  </label>
                  <input
                    type="text"
                    value={qualityChangeForm.newWarpWeftSpec}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        newWarpWeftSpec: e.target.value,
                      }))
                    }
                    placeholder="e.g. 60s × 60s · 92×80"
                    className="arcline-input text-xs w-full"
                    maxLength={140}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Change Date
                  </label>
                  <input
                    type="date"
                    value={qualityChangeForm.changeDate}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        changeDate: e.target.value,
                      }))
                    }
                    className="arcline-input text-xs font-mono w-full"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Day Shift Operator
                  </label>
                  <input
                    type="text"
                    list="loom-operator-suggestions"
                    value={qualityChangeForm.dayShiftOperator}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        dayShiftOperator: e.target.value,
                      }))
                    }
                    className="arcline-input text-xs w-full"
                    maxLength={120}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Night Shift Operator
                  </label>
                  <input
                    type="text"
                    list="loom-operator-suggestions"
                    value={qualityChangeForm.nightShiftOperator}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        nightShiftOperator: e.target.value,
                      }))
                    }
                    className="arcline-input text-xs w-full"
                    maxLength={120}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Outgoing Beam / Quality Remarks
                  </label>
                  <input
                    type="text"
                    value={qualityChangeForm.outgoingRemarks}
                    onChange={(e) =>
                      setQualityChangeForm((prev) => ({
                        ...prev,
                        outgoingRemarks: e.target.value,
                      }))
                    }
                    placeholder="e.g. Beam finished (920 Mtr), new warp gaited"
                    className="arcline-input text-xs w-full"
                    maxLength={240}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setChangeQualityLoom(null)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingQualityChange}
                  className="btn-primary px-4 py-1.5 text-xs disabled:opacity-50"
                >
                  {savingQualityChange ? 'Updating...' : 'Confirm Quality Change'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 4: LOG / EDIT DAILY SHIFT PRODUCTION METERS                 */}
      {/* ================================================================= */}
      {prodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#14204A]">
                  {editingProdLog
                    ? `Edit Shift Output · ${editingProdLog.loomNumber}`
                    : 'Log Daily Shift Production'}
                </h3>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Record Day Shift or Night Shift meters produced per loom.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProdModalOpen(false)}
                className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProductionLog} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Loom *
                  </label>
                  <select
                    value={prodLoomId}
                    onChange={(e) => handleProductionLoomSelect(e.target.value)}
                    disabled={Boolean(editingProdLog)}
                    className="arcline-input text-xs w-full disabled:bg-[#F4F6FA]"
                    required
                  >
                    {looms.map((l) => (
                      <option key={l.id} value={l.id}>
                        {getUnitCode(l.unit)} ({getUnitPlantName(l.unit)}) · {l.loomNumber}
                        {l.runningQuality ? ` — ${l.runningQuality}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Production Date *
                  </label>
                  <input
                    type="date"
                    value={prodDate}
                    onChange={(e) => setProdDate(e.target.value)}
                    className="arcline-input text-xs font-mono w-full"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Shift *
                  </label>
                  <select
                    value={prodShift}
                    onChange={(e) =>
                      handleProductionShiftChange(e.target.value as ProductionShift)
                    }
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
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Produced Quantity *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={prodQty}
                    onChange={(e) => setProdQty(e.target.value)}
                    placeholder="e.g. 145.5"
                    className="arcline-input text-xs font-mono w-full"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Unit
                  </label>
                  <select
                    value={prodOutputUnit}
                    onChange={(e) =>
                      setProdOutputUnit(e.target.value as ProductionOutputUnit)
                    }
                    className="arcline-input text-xs w-full"
                  >
                    {PRODUCTION_OUTPUT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Running Quality
                  </label>
                  <input
                    type="text"
                    list="loom-quality-suggestions"
                    value={prodQuality}
                    onChange={(e) => setProdQuality(e.target.value)}
                    className="arcline-input text-xs w-full"
                    maxLength={140}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Beam Number
                  </label>
                  <input
                    type="text"
                    value={prodBeam}
                    onChange={(e) => setProdBeam(e.target.value)}
                    placeholder="e.g. BM-204"
                    className="arcline-input text-xs font-mono w-full"
                    maxLength={60}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Shift Operator
                  </label>
                  <input
                    type="text"
                    list="loom-operator-suggestions"
                    value={prodOperator}
                    onChange={(e) => setProdOperator(e.target.value)}
                    className="arcline-input text-xs w-full"
                    maxLength={120}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Shift Supervisor
                  </label>
                  <input
                    type="text"
                    list="loom-supervisor-suggestions"
                    value={prodSupervisor}
                    onChange={(e) => setProdSupervisor(e.target.value)}
                    className="arcline-input text-xs w-full"
                    maxLength={120}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Efficiency / Picks Note
                  </label>
                  <input
                    type="text"
                    value={prodEfficiency}
                    onChange={(e) => setProdEfficiency(e.target.value)}
                    placeholder="e.g. 88% eff / 320 RPM"
                    className="arcline-input text-xs w-full"
                    maxLength={120}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Downtime / Stoppage Remarks
                  </label>
                  <input
                    type="text"
                    value={prodDowntime}
                    onChange={(e) => setProdDowntime(e.target.value)}
                    placeholder="e.g. 45 min warp breakage"
                    className="arcline-input text-xs w-full"
                    maxLength={400}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProdModalOpen(false)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProdLog}
                  className="btn-primary px-4 py-1.5 text-xs disabled:opacity-50"
                >
                  {savingProdLog
                    ? 'Saving...'
                    : editingProdLog
                    ? 'Update Shift Log'
                    : 'Save Shift Output'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DRAWER 5: LOOM DETAIL, LAST 5 QUALITIES & RECENT SHIFT OUTPUT     */}
      {/* ================================================================= */}
      {inspectLoom && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-[#D8E0EE] flex flex-col">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-[#14204A] font-mono">
                    {inspectLoom.loomNumber}
                  </h2>
                  <span className="text-xs text-[#5C6B8A]">
                    · {getUnitDisplayLabel(inspectLoom.unit)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${getLoomStatusTextClass(
                      inspectLoom.status
                    )}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${getLoomStatusDotClass(
                        inspectLoom.status
                      )}`}
                    />
                    {inspectLoom.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span>{inspectLoom.loomType}</span>
                  <span>·</span>
                  <span className="font-mono">
                    Width {inspectLoom.loomWidthInches || inspectLoom.loomSize}
                  </span>
                  {inspectLoom.reedSpace && (
                    <>
                      <span>·</span>
                      <span className="font-mono">Reed {inspectLoom.reedSpace}</span>
                    </>
                  )}
                  {inspectLoom.bundleName && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#14204A]">
                        <Layers className="w-3 h-3 text-[#C8102E]" />
                        {inspectLoom.bundleName}
                      </span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectLoomId(null)}
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Current Running Specs */}
              <div className="grid grid-cols-2 gap-3.5 p-4 rounded-[4px] bg-[#F4F6FA] border border-[#D8E0EE] text-xs">
                <div className="col-span-2">
                  <div className="text-[11px] text-[#5C6B8A]">Current Running Quality</div>
                  <div className="text-sm font-semibold text-[#14204A] mt-0.5">
                    {inspectLoom.runningQuality && onOpenItemProfile ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenItemProfile({ itemName: inspectLoom.runningQuality })
                        }
                        title={`Open ${inspectLoom.runningQuality} item profile`}
                        className="font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                      >
                        {inspectLoom.runningQuality}
                      </button>
                    ) : (
                      inspectLoom.runningQuality || 'Not Assigned'
                    )}
                    {inspectLoom.runningQualityShade && (
                      <span className="font-normal text-[#44537A]">
                        {' '}
                        · {inspectLoom.runningQualityShade}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-2">
                    {inspectLoom.beamNumber && (
                      <span>Beam: {inspectLoom.beamNumber}</span>
                    )}
                    {inspectLoom.warpWeftSpec && (
                      <span>Spec: {inspectLoom.warpWeftSpec}</span>
                    )}
                    {inspectLoom.runningSince && (
                      <span>Since {inspectLoom.runningSince}</span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1 text-[11px] text-[#5C6B8A]">
                    <Sun className="w-3 h-3 text-amber-600" />
                    Day Shift Operator
                  </div>
                  <div className="font-medium text-[#14204A] mt-0.5">
                    {inspectLoom.dayShiftOperator || 'Unassigned'}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                    {inspectLoom.dayShiftTiming || '08:00 AM – 08:00 PM'}
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1 text-[11px] text-[#5C6B8A]">
                    <Moon className="w-3 h-3 text-indigo-600" />
                    Night Shift Operator
                  </div>
                  <div className="font-medium text-[#14204A] mt-0.5">
                    {inspectLoom.nightShiftOperator || 'Unassigned'}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                    {inspectLoom.nightShiftTiming || '08:00 PM – 08:00 AM'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-[#5C6B8A]">
                    Loom Type, Width &amp; Reed Space
                  </div>
                  <div className="font-medium text-[#14204A] mt-0.5">
                    {inspectLoom.loomType} ·{' '}
                    <span className="font-mono">
                      {inspectLoom.loomWidthInches || inspectLoom.loomSize}
                    </span>
                    {inspectLoom.reedSpace ? (
                      <span className="font-mono text-[#44537A]">
                        {' '}
                        · Reed {inspectLoom.reedSpace}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Loom Bundle &amp; Supervisor</div>
                  <div className="font-medium text-[#14204A] mt-0.5">
                    {inspectLoom.bundleName ? (
                      <span className="inline-flex items-center gap-1">
                        <Layers className="w-3 h-3 text-[#C8102E]" />
                        {inspectLoom.bundleName}
                      </span>
                    ) : (
                      <span className="text-[#5C6B8A] font-normal">Standalone Loom</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A]">
                    Sup:{' '}
                    {inspectLoom.supervisorName ||
                      unitConfigByKey.get(inspectLoom.unit)?.supervisorName ||
                      '—'}
                  </div>
                </div>

                {(inspectLoom.machineSerialNo ||
                  (inspectLoom.addonMachinery && inspectLoom.addonMachinery.length > 0) ||
                  inspectLoom.addonMachineryNotes) && (
                  <div className="col-span-2 pt-2 border-t border-[#D8E0EE] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#5C6B8A] inline-flex items-center gap-1">
                        <Wrench className="w-3 h-3 text-[#C8102E]" />
                        Add-On Machinery &amp; Serial Spec
                      </span>
                      {inspectLoom.machineSerialNo && (
                        <span className="text-[11px] font-mono text-[#14204A]">
                          S/N {inspectLoom.machineSerialNo}
                        </span>
                      )}
                    </div>
                    {inspectLoom.addonMachinery && inspectLoom.addonMachinery.length > 0 && (
                      <div className="text-xs font-medium text-[#14204A]">
                        {inspectLoom.addonMachinery.join(' · ')}
                      </div>
                    )}
                    {inspectLoom.addonMachineryNotes && (
                      <div className="text-[11px] text-[#44537A]">
                        {inspectLoom.addonMachineryNotes}
                      </div>
                    )}
                  </div>
                )}

                {inspectLoom.remarks && (
                  <div className="col-span-2 pt-2 border-t border-[#D8E0EE]">
                    <div className="text-[11px] text-[#5C6B8A]">Floor Remarks</div>
                    <div className="text-xs text-[#2D3B63] mt-0.5">
                      {inspectLoom.remarks}
                    </div>
                  </div>
                )}
              </div>

              {/* Last 5 Running Quality Details Ledger */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-[#C8102E]" />
                    <h3 className="text-xs font-semibold text-[#14204A]">
                      Last 5 Running Quality Details
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => openChangeQualityModal(inspectLoom)}
                    className="btn-secondary px-2.5 py-1 text-[11px] whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3 h-3 text-[#C8102E]" />
                    Change Quality / Beam
                  </button>
                </div>

                {(inspectLoom.qualityHistory || []).length === 0 ? (
                  <div className="p-5 rounded-[4px] border border-dashed border-[#C6D2E6] text-center text-xs text-[#5C6B8A]">
                    No past running qualities logged yet for{' '}
                    <span className="font-mono font-medium text-[#14204A]">
                      {inspectLoom.loomNumber}
                    </span>
                    . Use <strong>Change Quality / Beam</strong> to log transitions
                    automatically.
                  </div>
                ) : (
                  <div className="divide-y divide-[#D8E0EE] border border-[#D8E0EE] rounded-[4px] overflow-hidden">
                    {(inspectLoom.qualityHistory || []).slice(0, 5).map((entry, idx) => (
                      <div key={idx} className="p-3.5 bg-white text-xs space-y-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="font-semibold text-[#14204A]">
                            <span className="font-mono text-[11px] text-[#C8102E] mr-1.5">
                              #{idx + 1}
                            </span>
                            {entry.quality && onOpenItemProfile ? (
                              <button
                                type="button"
                                onClick={() => onOpenItemProfile({ itemName: entry.quality })}
                                title={`Open ${entry.quality} item profile`}
                                className="font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                              >
                                {entry.quality}
                              </button>
                            ) : (
                              entry.quality
                            )}
                            {entry.shade && (
                              <span className="font-normal text-[#44537A]">
                                {' '}
                                · {entry.shade}
                              </span>
                            )}
                            {entry.beamNumber && (
                              <span className="font-mono text-[11px] font-normal text-[#5C6B8A] ml-1.5">
                                [Beam {entry.beamNumber}]
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums whitespace-nowrap flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {entry.startedAt || '—'} → {entry.endedAt || '—'}
                          </div>
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] flex flex-wrap items-center gap-2">
                          {entry.dayShiftOperator || entry.nightShiftOperator ? (
                            <>
                              <span>Day: {entry.dayShiftOperator || '—'}</span>
                              <span className="text-[#C6D2E6]">·</span>
                              <span>Night: {entry.nightShiftOperator || '—'}</span>
                            </>
                          ) : (
                            <>
                              <span>Shift: {entry.shiftName || '—'}</span>
                              <span className="text-[#C6D2E6]">·</span>
                              <span>Operator: {entry.operatorName || '—'}</span>
                            </>
                          )}
                        </div>
                        {entry.remarks && (
                          <div className="text-[11px] text-[#44537A] pt-0.5">
                            {entry.remarks}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Shift Production Logs for This Loom */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-xs font-semibold text-[#14204A]">
                      Recent Daily Shift Production ({inspectedLoomLogs.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => openLogProductionModal(inspectLoom)}
                    className="btn-secondary px-2.5 py-1 text-[11px] whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3 text-emerald-600" />
                    Log Shift Output
                  </button>
                </div>

                {inspectedLoomLogs.length === 0 ? (
                  <div className="p-4 rounded-[4px] border border-dashed border-[#C6D2E6] text-center text-xs text-[#5C6B8A]">
                    No shift production logged for this loom yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#D8E0EE] border border-[#D8E0EE] rounded-[4px] overflow-hidden">
                    {inspectedLoomLogs.map((log) => (
                      <div
                        key={log.id}
                        className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono tabular-nums text-[11px] text-[#14204A] font-medium">
                            {log.logDate} · {log.shift}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] truncate">
                            {log.operatorName || 'Unassigned'} ·{' '}
                            {log.runningQuality && onOpenItemProfile ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenItemProfile({ itemName: log.runningQuality })
                                }
                                title={`Open ${log.runningQuality} item profile`}
                                className="font-medium text-[#2D3B63] hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                              >
                                {log.runningQuality}
                              </button>
                            ) : (
                              log.runningQuality || '—'
                            )}
                            {log.beamNumber ? ` · Beam ${log.beamNumber}` : ''}
                          </div>
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-[#14204A] shrink-0">
                          {log.producedQty.toLocaleString('en-IN')} {log.outputUnit}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#D8E0EE] flex items-center justify-between gap-2 shrink-0 bg-[#F9FAFB]">
              <button
                type="button"
                onClick={() => {
                  const target = inspectLoom;
                  setInspectLoomId(null);
                  openEditLoomDrawer(target);
                }}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit Loom
              </button>
              <button
                type="button"
                onClick={() => setInspectLoomId(null)}
                className="btn-primary px-4 py-1.5 text-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL 6: DELETE CONFIRMATION (LOOM OR SHIFT PRODUCTION LOG)       */}
      {/* ================================================================= */}
      {(deleteLoomTarget || deleteLogTarget) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white rounded-[4px] border border-[#D8E0EE] shadow-xl w-full max-w-md p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#14204A]">
                {deleteLoomTarget
                  ? `Delete Loom ${deleteLoomTarget.loomNumber}?`
                  : `Delete Shift Production Log?`}
              </h3>
              <p className="text-xs text-[#5C6B8A] mt-1">
                {deleteLoomTarget ? (
                  <>
                    This permanently removes{' '}
                    <strong className="text-[#14204A]">
                      {getUnitDisplayLabel(deleteLoomTarget.unit)} ·{' '}
                      {deleteLoomTarget.loomNumber}
                    </strong>{' '}
                    ({deleteLoomTarget.loomType}, {deleteLoomTarget.loomSize}) and its
                    running quality history.
                  </>
                ) : deleteLogTarget ? (
                  <>
                    This permanently deletes the{' '}
                    <strong className="text-[#14204A]">
                      {deleteLogTarget.logDate} ({deleteLogTarget.shift})
                    </strong>{' '}
                    output record ({deleteLogTarget.producedQty}{' '}
                    {deleteLogTarget.outputUnit}) for Loom{' '}
                    <strong className="text-[#14204A]">
                      {deleteLogTarget.loomNumber}
                    </strong>
                    .
                  </>
                ) : null}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteLoomTarget(null);
                  setDeleteLogTarget(null);
                }}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-3.5 py-1.5 rounded-[4px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
