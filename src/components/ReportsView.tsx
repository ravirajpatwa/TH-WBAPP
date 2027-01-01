import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  BookOpenCheck,
  Bookmark,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  Loader2,
  Lock,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  isAdminOrAbove,
  PackingSlip,
  PurchaseEntry,
  PurchaseOrder,
  ReportDatePreset,
  ReportDomainId,
  ReportFilterMode,
  ReportFilterState,
  ReportId,
  ReportPresetRecord,
  SalesOrder,
  UserProfile,
} from '../types';
import {
  applyReportFilters,
  buildActiveConditionChips,
  buildGroupedBuckets,
  buildReportRows,
  computeColumnTotals,
  createDefaultFilterState,
  extractFilterOptions,
  formatReportValue,
  getReportDef,
  REPORT_CATALOG,
  REPORT_DATE_PRESETS,
  REPORT_DOMAINS,
  ReportColumnDef,
  ReportDatasetBundle,
  ReportFilterFieldDef,
} from '../utils/reportEngine';
import {
  exportReportCsv,
  exportReportExcel,
  exportReportPdf,
} from '../utils/reportExports';
import {
  deleteReportPreset,
  saveReportPreset,
  subscribeReportPresets,
} from '../services/reportPresetService';
import {
  loadHidePricesPreference,
  resolveEffectiveHidePrices,
  saveHidePricesPreference,
  subscribeHidePricesPreference,
} from '../utils/reportPriceVisibility';
import { DailyDaybookView } from './DailyDaybookView';

interface ReportsViewProps {
  bundle: ReportDatasetBundle;
  profile: UserProfile;
  companyName: string;
  canExport: boolean;
  hidePricesLocked?: boolean;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onInspectSalesOrder?: (order: SalesOrder) => void;
  onInspectPackingSlip?: (slip: PackingSlip) => void;
  onInspectPurchaseOrder?: (po: PurchaseOrder) => void;
  onInspectPurchaseEntry?: (entry: PurchaseEntry) => void;
  onJumpToBaleMovement?: (baleNumber: string) => void;
}

interface FilterDropdownProps {
  field: ReportFilterFieldDef;
  options: { value: string; count: number }[];
  mode: ReportFilterMode;
  selected: string[];
  onChange: (nextMode: ReportFilterMode, nextValues: string[]) => void;
}

const IncludeExcludeDropdown: React.FC<FilterDropdownProps> = ({
  field,
  options,
  mode,
  selected,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.value.toLowerCase().includes(q));
  }, [options, query]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const hasActive = selected.length > 0;

  const toggleValue = (val: string) => {
    const next = new Set(selectedSet);
    if (next.has(val)) next.delete(val);
    else next.add(val);
    onChange(mode, Array.from(next));
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          hasActive
            ? mode === 'exclude'
              ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
              : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46]'
            : 'bg-white border-[#D8E0EE] text-[#2D3B63] hover:border-[#C8102E] hover:text-[#14204A]'
        }`}
      >
        {hasActive && (
          <span
            className={`font-mono text-[10px] font-semibold uppercase tracking-tight ${
              mode === 'exclude' ? 'text-[#B91C1C]' : 'text-[#047857]'
            }`}
          >
            {mode === 'exclude' ? 'BUT NOT' : 'IF'}
          </span>
        )}
        <span>{field.label}</span>
        {hasActive && (
          <span className="font-mono text-[11px] tabular-nums opacity-90">
            ({selected.length})
          </span>
        )}
        <ChevronDown className="w-3.5 h-3.5 opacity-70" />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1.5 z-40 w-72 bg-white border border-[#C5D2EC] rounded-xl shadow-lg overflow-hidden">
          {/* IF / BUT NOT Mode Switch */}
          <div className="p-2 bg-[#F8FAFD] border-b border-[#D8E0EE] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#14204A]">{field.label}</span>
              <div className="inline-flex items-center p-0.5 bg-[#E8EEF7] rounded-md">
                <button
                  type="button"
                  onClick={() => onChange('include', selected)}
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'include'
                      ? 'bg-white text-[#047857] shadow-xs'
                      : 'text-[#44537A] hover:text-[#14204A]'
                  }`}
                >
                  IF (Include)
                </button>
                <button
                  type="button"
                  onClick={() => onChange('exclude', selected)}
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'exclude'
                      ? 'bg-white text-[#B91C1C] shadow-xs'
                      : 'text-[#44537A] hover:text-[#14204A]'
                  }`}
                >
                  BUT NOT
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${field.label.toLowerCase()}…`}
                className="w-full h-7 pl-7 pr-2 text-xs bg-white border border-[#D8E0EE] rounded-md text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
              />
            </div>
          </div>

          {/* Options List */}
          <div className="max-h-56 overflow-y-auto divide-y divide-[#EDF1F8]">
            {filteredOptions.length === 0 ? (
              <div className="py-5 px-3 text-center text-xs text-[#5C6B8A]">
                No matching values found.
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isChecked = selectedSet.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleValue(opt.value)}
                    className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                      isChecked
                        ? mode === 'exclude'
                          ? 'bg-[#FEF2F2]/70 text-[#991B1B]'
                          : 'bg-[#ECFDF5]/65 text-[#065F46]'
                        : 'hover:bg-[#F8FAFD] text-[#243673]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          isChecked
                            ? mode === 'exclude'
                              ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                              : 'bg-[#047857] border-[#047857] text-white'
                            : 'border-[#C5D2EC] bg-white'
                        }`}
                      >
                        {isChecked && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span className="truncate">{opt.value}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#5C6B8A] tabular-nums shrink-0">
                      {opt.count}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Controls */}
          <div className="px-2.5 py-1.5 bg-[#F8FAFD] border-t border-[#D8E0EE] flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={() =>
                onChange(
                  mode,
                  filteredOptions.map((o) => o.value)
                )
              }
              className="text-[#A51931] hover:text-[#8C1428] font-medium cursor-pointer"
            >
              Select visible
            </button>
            <div className="flex items-center gap-3">
              {selected.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange(mode, [])}
                  className="text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="font-semibold text-[#14204A] hover:text-[#A51931] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function getStatusTextTone(val: string): string {
  const s = val.toLowerCase();
  if (
    s.includes('cancel') ||
    s.includes('absent') ||
    s.includes('halt') ||
    s.includes('hold') ||
    s === 'open'
  ) {
    return 'text-[#B91C1C] font-medium';
  }
  if (
    s.includes('closed') ||
    s.includes('complete') ||
    s.includes('resolved') ||
    s.includes('final') ||
    s === 'present' ||
    s === 'running' ||
    s === 'active' ||
    s === 'lr received' ||
    s === 'in stock'
  ) {
    return 'text-[#047857] font-medium';
  }
  if (
    s.includes('partial') ||
    s.includes('progress') ||
    s.includes('draft') ||
    s.includes('half') ||
    s.includes('leave') ||
    s === 'to transport' ||
    s === 'loaded on powerloom'
  ) {
    return 'text-[#B45309] font-medium';
  }
  return 'text-[#2D3B63] font-medium';
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  bundle,
  profile,
  companyName,
  canExport,
  hidePricesLocked = false,
  onNotify,
  onInspectSalesOrder,
  onInspectPackingSlip,
  onInspectPurchaseOrder,
  onInspectPurchaseEntry,
  onJumpToBaleMovement,
}) => {
  const [activeTab, setActiveTab] = useState<'daybook' | ReportDomainId>('daybook');
  const [activeDomain, setActiveDomain] = useState<ReportDomainId>('sales');
  const [activeReportId, setActiveReportId] = useState<ReportId>('sales_orders');
  const [filterState, setFilterState] = useState<ReportFilterState>(() =>
    createDefaultFilterState('sales_orders')
  );
  const [userHidePrices, setUserHidePrices] = useState<boolean>(() => loadHidePricesPreference());
  const [showRangesAndSwitches, setShowRangesAndSwitches] = useState(true);
  const [showChart, setShowChart] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(100);

  useEffect(() => subscribeHidePricesPreference(setUserHidePrices), []);
  const effectiveHidePrices = resolveEffectiveHidePrices(userHidePrices, hidePricesLocked);

  const handleToggleHidePrices = () => {
    if (hidePricesLocked) return;
    const next = !effectiveHidePrices;
    setUserHidePrices(next);
    saveHidePricesPreference(next);
    setFilterState((prev) => ({ ...prev, hidePricesInExports: next }));
  };

  // Saved Presets state (Cloud SQL backed)
  const [presets, setPresets] = useState<ReportPresetRecord[]>([]);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [presetShared, setPresetShared] = useState(true);
  const [savingPreset, setSavingPreset] = useState(false);
  const [deletingPresetId, setDeletingPresetId] = useState<string | null>(null);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const presetsPopoverRef = useRef<HTMLDivElement | null>(null);

  const canManageAllPresets = isAdminOrAbove(profile.role);

  useEffect(() => {
    const unsub = subscribeReportPresets(
      (list) => setPresets(list),
      () => {
        // Keep silent if transient fetch error occurs
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!presetsOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (presetsPopoverRef.current && !presetsPopoverRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [presetsOpen]);

  const def = useMemo(() => getReportDef(activeReportId), [activeReportId]);
  const domainReports = useMemo(
    () => REPORT_CATALOG.filter((r) => r.domain === activeDomain),
    [activeDomain]
  );

  // Build normalized rows for active report
  const rawRows = useMemo(
    () => buildReportRows(activeReportId, bundle),
    [activeReportId, bundle]
  );

  // Extract live options for every Include/Exclude dropdown
  const filterOptionsByField = useMemo(
    () => extractFilterOptions(rawRows, def.filterFields),
    [rawRows, def.filterFields]
  );

  // Evaluate IF / BUT NOT filters, switches, ranges, date bounds & sort
  const filteredRows = useMemo(
    () => applyReportFilters(rawRows, def, filterState),
    [rawRows, def, filterState]
  );

  // Compute totals & grouped buckets
  const grandTotals = useMemo(
    () => computeColumnTotals(filteredRows, def.columns),
    [filteredRows, def.columns]
  );

  const groupedBuckets = useMemo(
    () => buildGroupedBuckets(filteredRows, def, filterState.groupBy, filterState.chartMetricKey),
    [filteredRows, def, filterState.groupBy, filterState.chartMetricKey]
  );

  const activeChips = useMemo(
    () => buildActiveConditionChips(def, filterState),
    [def, filterState]
  );

  const activeChartMetric = useMemo(
    () =>
      def.chartMetrics.find((m) => m.key === filterState.chartMetricKey) || def.chartMetrics[0],
    [def.chartMetrics, filterState.chartMetricKey]
  );

  const chartGroupLabel = useMemo(() => {
    const key =
      filterState.groupBy !== 'none'
        ? filterState.groupBy
        : def.groupOptions.find((g) => g.key !== 'none')?.key || 'status';
    const found = def.groupOptions.find((g) => g.key === key);
    return found ? found.label.replace(/^Group by\s+/i, '') : key;
  }, [def.groupOptions, filterState.groupBy]);

  // Reset pagination whenever filters/report change
  useEffect(() => {
    setPage(1);
  }, [activeReportId, filterState]);

  const handleSelectDomain = (domain: ReportDomainId) => {
    setActiveTab(domain);
    setActiveDomain(domain);
    const first = REPORT_CATALOG.find((r) => r.domain === domain);
    if (first && first.id !== activeReportId) {
      setActiveReportId(first.id);
      setFilterState(createDefaultFilterState(first.id));
      setCollapsedGroups({});
      setActivePresetId(null);
    }
  };

  const handleSelectReport = (reportId: ReportId) => {
    const nextDef = getReportDef(reportId);
    setActiveTab(nextDef.domain);
    setActiveDomain(nextDef.domain);
    setActiveReportId(reportId);
    setFilterState(createDefaultFilterState(reportId));
    setCollapsedGroups({});
    setActivePresetId(null);
  };

  const handleUpdateClause = (
    fieldKey: string,
    mode: ReportFilterMode,
    values: string[]
  ) => {
    setActivePresetId(null);
    setFilterState((prev) => ({
      ...prev,
      clauses: {
        ...prev.clauses,
        [fieldKey]: { mode, values },
      },
    }));
  };

  const handleToggleSwitch = (switchKey: string) => {
    setActivePresetId(null);
    setFilterState((prev) => ({
      ...prev,
      switches: {
        ...prev.switches,
        [switchKey]: !prev.switches[switchKey],
      },
    }));
  };

  const handleUpdateRange = (rangeKey: string, bound: 'min' | 'max', value: string) => {
    setActivePresetId(null);
    setFilterState((prev) => ({
      ...prev,
      ranges: {
        ...prev.ranges,
        [rangeKey]: {
          ...(prev.ranges[rangeKey] || {}),
          [bound]: value,
        },
      },
    }));
  };

  const handleRemoveChip = (chipId: string, kind: string, targetKey: string) => {
    setActivePresetId(null);
    setFilterState((prev) => {
      if (kind === 'date') {
        return { ...prev, datePreset: 'all', dateFrom: '', dateTo: '' };
      }
      if (kind === 'search') return { ...prev, searchText: '' };
      if (kind === 'excludeText') return { ...prev, excludeText: '' };
      if (kind === 'clause') {
        const nextClauses = { ...prev.clauses };
        delete nextClauses[targetKey];
        return { ...prev, clauses: nextClauses };
      }
      if (kind === 'switch') {
        const nextSwitches = { ...prev.switches };
        delete nextSwitches[targetKey];
        return { ...prev, switches: nextSwitches };
      }
      if (kind === 'range') {
        const nextRanges = { ...prev.ranges };
        delete nextRanges[targetKey];
        return { ...prev, ranges: nextRanges };
      }
      return prev;
    });
    void chipId;
  };

  const handleResetAllFilters = () => {
    setActivePresetId(null);
    setFilterState(createDefaultFilterState(activeReportId));
    setCollapsedGroups({});
  };

  const handleSortColumn = (col: ReportColumnDef) => {
    setFilterState((prev) => ({
      ...prev,
      sortKey: col.key,
      sortDir: prev.sortKey === col.key && prev.sortDir === 'desc' ? 'asc' : 'desc',
    }));
  };

  const handleChartBarDrilldown = (groupKey: string, groupLabel: string) => {
    const matchingFilter = def.filterFields.find(
      (f) => f.key === groupKey || f.rowField === groupKey
    );
    if (!matchingFilter) return;

    const existing = filterState.clauses[matchingFilter.key];
    const alreadyExact =
      existing &&
      existing.mode === 'include' &&
      existing.values.length === 1 &&
      existing.values[0] === groupLabel;

    handleUpdateClause(
      matchingFilter.key,
      'include',
      alreadyExact ? [] : [groupLabel]
    );
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = presetName.trim();
    if (!cleanName) {
      setPresetError('Enter a short preset name first.');
      return;
    }
    setSavingPreset(true);
    setPresetError(null);
    try {
      const saved = await saveReportPreset({
        name: cleanName,
        reportId: activeReportId,
        filterConfig: {
          ...filterState,
          hidePricesInExports: effectiveHidePrices,
        },
        isShared: presetShared,
      });
      setPresets((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setActivePresetId(saved.id);
      setPresetName('');
      onNotify?.(`Saved report preset "${saved.name}".`, 'success');
    } catch (err) {
      setPresetError(err instanceof Error ? err.message : 'Failed to save preset.');
    } finally {
      setSavingPreset(false);
    }
  };

  const handleApplyPreset = (preset: ReportPresetRecord) => {
    const targetDef = getReportDef(preset.reportId);
    const defaults = createDefaultFilterState(preset.reportId);
    const cfg = preset.filterConfig || {};
    setActiveTab(targetDef.domain);
    setActiveDomain(targetDef.domain);
    setActiveReportId(preset.reportId);
    setFilterState({
      ...defaults,
      ...cfg,
      clauses: cfg.clauses && typeof cfg.clauses === 'object' ? cfg.clauses : {},
      switches: cfg.switches && typeof cfg.switches === 'object' ? cfg.switches : {},
      ranges: cfg.ranges && typeof cfg.ranges === 'object' ? cfg.ranges : {},
    });
    if (typeof cfg.hidePricesInExports === 'boolean' && !hidePricesLocked) {
      setUserHidePrices(cfg.hidePricesInExports);
      saveHidePricesPreference(cfg.hidePricesInExports);
    }
    setActivePresetId(preset.id);
    setCollapsedGroups({});
    setPresetsOpen(false);
    onNotify?.(`Loaded preset "${preset.name}".`, 'info');
  };

  const handleDeletePreset = async (preset: ReportPresetRecord) => {
    setDeletingPresetId(preset.id);
    setPresetError(null);
    try {
      await deleteReportPreset(preset.id);
      setPresets((prev) => prev.filter((p) => p.id !== preset.id));
      if (activePresetId === preset.id) setActivePresetId(null);
      onNotify?.(`Deleted preset "${preset.name}".`, 'info');
    } catch (err) {
      setPresetError(err instanceof Error ? err.message : 'Failed to delete preset.');
    } finally {
      setDeletingPresetId(null);
    }
  };

  const handleExport = (kind: 'xlsx' | 'csv' | 'pdf') => {
    if (!canExport) {
      onNotify?.('Exports are disabled by your workspace access policy.', 'error');
      return;
    }
    if (filteredRows.length === 0) {
      onNotify?.('No rows match the current filters to export.', 'info');
      return;
    }
    const payload = {
      def,
      rows: filteredRows,
      groupedBuckets,
      filterState,
      activeChips,
      companyName,
      currency: bundle.currency,
      generatedBy: profile.displayName || profile.email,
      hidePrices: effectiveHidePrices,
    };
    const suffixNote = effectiveHidePrices ? ' (prices hidden)' : '';
    if (kind === 'xlsx') {
      exportReportExcel(payload);
      onNotify?.(`Exported ${def.title} to Excel (.xlsx)${suffixNote}.`, 'success');
    } else if (kind === 'csv') {
      exportReportCsv(payload);
      onNotify?.(`Exported ${def.title} to CSV${suffixNote}.`, 'success');
    } else {
      exportReportPdf(payload);
      onNotify?.(`Generated landscape PDF for ${def.title}${suffixNote}.`, 'success');
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const paginatedFlatRows = useMemo(() => {
    if (filterState.groupBy !== 'none') return filteredRows;
    const start = (page - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, filterState.groupBy, page, pageSize]);

  const topChartBuckets = useMemo(() => groupedBuckets.slice(0, 8), [groupedBuckets]);
  const maxChartVal = useMemo(
    () => Math.max(1, ...topChartBuckets.map((b) => Math.max(0, b.chartValue))),
    [topChartBuckets]
  );
  const totalChartSum = useMemo(
    () => topChartBuckets.reduce((acc, b) => acc + Math.max(0, b.chartValue), 0),
    [topChartBuckets]
  );

  const reportPresets = useMemo(
    () => presets.filter((p) => p.reportId === activeReportId),
    [presets, activeReportId]
  );
  const otherPresets = useMemo(
    () => presets.filter((p) => p.reportId !== activeReportId),
    [presets, activeReportId]
  );

  return (
    <div className="space-y-4">
      {/* Top Header: Domain Selector + Report Switcher + Presets & Export Actions */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-visible">
        {/* Row 1: Domain Tabs + Action Bar */}
        <div
          className={`px-4 py-3 ${
            activeTab === 'daybook' ? '' : 'border-b border-[#E8EEF7]'
          } flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-1 p-1 bg-[#EDF1F8] rounded-lg overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setActiveTab('daybook')}
              className={`px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'daybook'
                  ? 'bg-[#1B2A5E] text-[#F8FAFD]'
                  : 'text-[#44537A] hover:text-[#14204A]'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Daily Daybook</span>
            </button>
            {REPORT_DOMAINS.map((domain) => {
              const isActive = activeTab === domain.id;
              return (
                <button
                  key={domain.id}
                  type="button"
                  onClick={() => handleSelectDomain(domain.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#1B2A5E] text-[#F8FAFD]'
                      : 'text-[#44537A] hover:text-[#14204A]'
                  }`}
                >
                  {domain.label}
                </button>
              );
            })}
          </div>

          {/* Saved Presets + Export Controls (for analytical domains) */}
          {activeTab !== 'daybook' && (
          <div className="flex items-center gap-2 flex-wrap">
            {/* Saved Presets Popover */}
            <div ref={presetsPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setPresetsOpen((prev) => !prev)}
                className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activePresetId
                    ? 'bg-[#FDF2F4] border-[#C8102E] text-[#A51931]'
                    : 'bg-white border-[#D8E0EE] text-[#243673] hover:border-[#C8102E]'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>Presets</span>
                {presets.length > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[#5C6B8A]">
                    · {presets.length}
                  </span>
                )}
              </button>

              {presetsOpen && (
                <div className="absolute right-0 top-full mt-1.5 z-40 w-80 sm:w-96 bg-white border border-[#C5D2EC] rounded-xl shadow-lg overflow-hidden">
                  <div className="p-3 bg-[#F8FAFD] border-b border-[#D8E0EE]">
                    <p className="text-xs font-semibold text-[#14204A] mb-2">
                      Save Current Filter View
                    </p>
                    <form onSubmit={handleSavePreset} className="space-y-2">
                      <input
                        type="text"
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value)}
                        maxLength={80}
                        placeholder={`e.g. Surat Pending excl. Cancelled`}
                        className="w-full h-8 px-2.5 text-xs bg-white border border-[#D8E0EE] rounded-lg text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#44537A] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={presetShared}
                            onChange={(e) => setPresetShared(e.target.checked)}
                            className="rounded border-[#C5D2EC] accent-[#C8102E]"
                          />
                          <Users className="w-3 h-3 text-[#5C6B8A]" />
                          <span>Share with all staff</span>
                        </label>
                        <button
                          type="submit"
                          disabled={savingPreset}
                          className="h-7 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1B2A5E] text-[#F8FAFD] text-xs font-medium hover:bg-[#243673] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {savingPreset ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <BookmarkPlus className="w-3 h-3" />
                          )}
                          <span>Save Preset</span>
                        </button>
                      </div>
                      {presetError && (
                        <p className="text-[11px] text-[#B91C1C]">{presetError}</p>
                      )}
                    </form>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EDF1F8]">
                    {presets.length === 0 ? (
                      <div className="py-6 px-4 text-center text-xs text-[#5C6B8A]">
                        No saved presets yet. Configure your IF / BUT NOT filters and save them for
                        one-click reuse.
                      </div>
                    ) : (
                      <>
                        {reportPresets.length > 0 && (
                          <div className="px-3 py-1.5 bg-[#F4F6FA] text-[10px] font-semibold text-[#5C6B8A]">
                            For {def.shortTitle} ({reportPresets.length})
                          </div>
                        )}
                        {reportPresets.map((p) => {
                          const canDelete = canManageAllPresets || p.ownerUid === profile.uid;
                          const isCurrent = activePresetId === p.id;
                          return (
                            <div
                              key={p.id}
                              className={`px-3 py-2 flex items-center justify-between gap-2 ${
                                isCurrent ? 'bg-[#FDF2F4]' : 'hover:bg-[#F8FAFD]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleApplyPreset(p)}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <p className="text-xs font-semibold text-[#14204A] truncate">
                                  {p.name}
                                </p>
                                <p className="text-[11px] text-[#5C6B8A] truncate">
                                  {p.isShared ? 'Shared' : 'Personal'} · {p.ownerName || p.ownerEmail}
                                </p>
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={deletingPresetId === p.id}
                                  onClick={() => void handleDeletePreset(p)}
                                  title="Delete preset"
                                  className="p-1.5 rounded text-[#5C6B8A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                >
                                  {deletingPresetId === p.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {otherPresets.length > 0 && (
                          <div className="px-3 py-1.5 bg-[#F4F6FA] text-[10px] font-semibold text-[#5C6B8A]">
                            Other Reports ({otherPresets.length})
                          </div>
                        )}
                        {otherPresets.map((p) => {
                          const pDef = getReportDef(p.reportId);
                          const canDelete = canManageAllPresets || p.ownerUid === profile.uid;
                          return (
                            <div
                              key={p.id}
                              className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-[#F8FAFD]"
                            >
                              <button
                                type="button"
                                onClick={() => handleApplyPreset(p)}
                                className="min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <p className="text-xs font-medium text-[#14204A] truncate">
                                  {p.name}
                                </p>
                                <p className="text-[11px] text-[#5C6B8A] truncate">
                                  {pDef.shortTitle} · {p.isShared ? 'Shared' : 'Personal'}
                                </p>
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={deletingPresetId === p.id}
                                  onClick={() => void handleDeletePreset(p)}
                                  title="Delete preset"
                                  className="p-1.5 rounded text-[#5C6B8A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleHidePrices}
              disabled={hidePricesLocked}
              aria-pressed={effectiveHidePrices}
              title={
                hidePricesLocked
                  ? 'Locked on by Super Admin Access Control — prices, rates & values are always hidden in prints & exports'
                  : effectiveHidePrices
                  ? 'Prices, rates & values are hidden in PDF, Excel & CSV exports (click to include)'
                  : 'Hide prices, rates & values in PDF, Excel & CSV exports'
              }
              className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                effectiveHidePrices
                  ? 'bg-[#14204A] border-[#14204A] text-white'
                  : 'bg-white border-[#D8E0EE] text-[#243673] hover:border-[#C8102E]'
              } ${hidePricesLocked ? 'opacity-85 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {hidePricesLocked ? (
                <Lock className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{effectiveHidePrices ? 'Prices Hidden' : 'Hide Prices'}</span>
            </button>

            <button
              type="button"
              disabled={!canExport || filteredRows.length === 0}
              onClick={() => handleExport('xlsx')}
              title={
                canExport
                  ? 'Export multi-sheet Excel workbook (Summary + Rows + Groups)'
                  : 'Exports disabled by access policy'
              }
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#C8102E] text-white text-xs font-medium hover:bg-[#A51931] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              disabled={!canExport || filteredRows.length === 0}
              onClick={() => handleExport('csv')}
              title={canExport ? 'Download CSV spreadsheet' : 'Exports disabled by access policy'}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-[#243673] text-xs font-medium hover:border-[#C8102E] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              disabled={!canExport || filteredRows.length === 0}
              onClick={() => handleExport('pdf')}
              title={
                canExport
                  ? 'Generate landscape Print/PDF statement'
                  : 'Exports disabled by access policy'
              }
              className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#D8E0EE] bg-white text-[#243673] text-xs font-medium hover:border-[#C8102E] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          </div>
          )}
        </div>

        {/* Row 2: Vital Reports in Active Domain + Description */}
        {activeTab !== 'daybook' && (
        <div className="px-4 py-2.5 bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {domainReports.map((rpt) => {
              const isSelected = rpt.id === activeReportId;
              return (
                <button
                  key={rpt.id}
                  type="button"
                  onClick={() => handleSelectReport(rpt.id)}
                  className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white border-[#C8102E] text-[#14204A] shadow-2xs'
                      : 'bg-transparent border-transparent text-[#44537A] hover:bg-white/70 hover:text-[#14204A]'
                  }`}
                >
                  <FileText
                    className={`w-3.5 h-3.5 ${isSelected ? 'text-[#C8102E]' : 'text-[#8A96B3]'}`}
                  />
                  <span>{rpt.title}</span>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-[#5C6B8A] flex items-center gap-2 font-mono tabular-nums">
            <span>
              {filteredRows.length.toLocaleString('en-IN')} of{' '}
              {rawRows.length.toLocaleString('en-IN')} rows
            </span>
            {activeChips.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#A51931] font-sans font-medium">
                  {activeChips.length} active {activeChips.length === 1 ? 'rule' : 'rules'}
                </span>
              </>
            )}
          </div>
        </div>
        )}
      </div>

      {activeTab === 'daybook' ? (
        <DailyDaybookView
          bundle={bundle}
          profile={profile}
          companyName={companyName}
          canExport={canExport}
          hidePricesLocked={hidePricesLocked}
          onNotify={onNotify}
          onInspectSalesOrder={onInspectSalesOrder}
          onInspectPackingSlip={onInspectPackingSlip}
          onInspectPurchaseOrder={onInspectPurchaseOrder}
          onInspectPurchaseEntry={onInspectPurchaseEntry}
          onJumpToBaleMovement={onJumpToBaleMovement}
        />
      ) : (
        <>
      {/* KPI Strip (Single-Elevation Divided Grid) */}
      <div
        className="bg-white border border-[#D8E0EE] rounded-xl grid divide-y sm:divide-y-0 sm:divide-x divide-[#E8EEF7]"
        style={{
          gridTemplateColumns: `repeat(${Math.min(5, def.kpis.length)}, minmax(0, 1fr))`,
        }}
      >
        {def.kpis.map((kpi) => {
          const val = kpi.compute(filteredRows);
          const toneClass =
            kpi.tone === 'bronze'
              ? 'text-[#A51931]'
              : kpi.tone === 'emerald'
              ? 'text-[#047857]'
              : kpi.tone === 'amber'
              ? 'text-[#B45309]'
              : kpi.tone === 'crimson'
              ? 'text-[#B91C1C]'
              : 'text-[#14204A]';

          return (
            <div key={kpi.key} className="px-4 py-3 min-w-0">
              <p className="text-xs text-[#5C6B8A] truncate">{kpi.label}</p>
              <p className={`mt-1 text-xl font-semibold font-mono tabular-nums truncate ${toneClass}`}>
                {formatReportValue(val, kpi.format, bundle.currency)}
              </p>
            </div>
          );
        })}
      </div>

      {/* "If & But" Quick Filter Command Bar */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl p-4 space-y-3">
        {/* Row 1: Date Range + IF Search + BUT NOT Exclude + Group By + Visual Toggle */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          {/* Date Preset */}
          <div className="md:col-span-3 flex items-center gap-1.5">
            <select
              aria-label="Date range preset"
              value={filterState.datePreset}
              onChange={(e) => {
                setActivePresetId(null);
                setFilterState((prev) => ({
                  ...prev,
                  datePreset: e.target.value as ReportDatePreset,
                }));
              }}
              className="h-9 flex-1 min-w-0 px-2.5 text-xs bg-[#F8FAFD] border border-[#D8E0EE] rounded-lg text-[#14204A] focus:outline-none focus:border-[#C8102E]"
            >
              {REPORT_DATE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {def.dateFieldLabel}: {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* IF Contains Search */}
          <div className="md:col-span-3 relative">
            <Search className="w-3.5 h-3.5 text-[#047857] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterState.searchText}
              onChange={(e) => {
                setActivePresetId(null);
                setFilterState((prev) => ({ ...prev, searchText: e.target.value }));
              }}
              placeholder="IF contains keyword, SO#, party…"
              className="w-full h-9 pl-8 pr-7 text-xs bg-white border border-[#D8E0EE] rounded-lg text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#047857]"
            />
            {filterState.searchText && (
              <button
                type="button"
                onClick={() => setFilterState((prev) => ({ ...prev, searchText: '' }))}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8A96B3] hover:text-[#14204A] cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* BUT NOT Contains Exclude */}
          <div className="md:col-span-3 relative">
            <Filter className="w-3.5 h-3.5 text-[#B91C1C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterState.excludeText}
              onChange={(e) => {
                setActivePresetId(null);
                setFilterState((prev) => ({ ...prev, excludeText: e.target.value }));
              }}
              placeholder="BUT NOT keyword (comma separated)…"
              className="w-full h-9 pl-8 pr-7 text-xs bg-white border border-[#D8E0EE] rounded-lg text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#B91C1C]"
            />
            {filterState.excludeText && (
              <button
                type="button"
                onClick={() => setFilterState((prev) => ({ ...prev, excludeText: '' }))}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8A96B3] hover:text-[#14204A] cursor-pointer"
                aria-label="Clear exclude text"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Group By & Chart Toggle */}
          <div className="md:col-span-3 flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Layers className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                aria-label="Group report rows by"
                value={filterState.groupBy}
                onChange={(e) => {
                  setActivePresetId(null);
                  setCollapsedGroups({});
                  setFilterState((prev) => ({ ...prev, groupBy: e.target.value }));
                }}
                className="w-full h-9 pl-8 pr-2 text-xs bg-[#F8FAFD] border border-[#D8E0EE] rounded-lg text-[#14204A] focus:outline-none focus:border-[#C8102E]"
              >
                {def.groupOptions.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowChart((prev) => !prev)}
              title={showChart ? 'Hide summary chart' : 'Show summary chart'}
              className={`h-9 px-2.5 inline-flex items-center gap-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showChart
                  ? 'bg-[#FDF2F4] border-[#C8102E] text-[#A51931]'
                  : 'bg-white border-[#D8E0EE] text-[#44537A] hover:text-[#14204A]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Chart</span>
            </button>
          </div>
        </div>

        {/* Custom Date Inputs when Custom Range is active */}
        {filterState.datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-[#5C6B8A] font-medium">{def.dateFieldLabel} Range:</span>
            <input
              type="date"
              value={filterState.dateFrom}
              onChange={(e) => {
                setActivePresetId(null);
                setFilterState((prev) => ({ ...prev, dateFrom: e.target.value }));
              }}
              className="h-8 px-2.5 bg-[#F8FAFD] border border-[#D8E0EE] rounded-lg text-xs font-mono text-[#14204A] focus:outline-none focus:border-[#C8102E]"
            />
            <span className="text-[#5C6B8A]">to</span>
            <input
              type="date"
              value={filterState.dateTo}
              onChange={(e) => {
                setActivePresetId(null);
                setFilterState((prev) => ({ ...prev, dateTo: e.target.value }));
              }}
              className="h-8 px-2.5 bg-[#F8FAFD] border border-[#D8E0EE] rounded-lg text-xs font-mono text-[#14204A] focus:outline-none focus:border-[#C8102E]"
            />
          </div>
        )}

        {/* Row 2: Preset Quick Filter Dropdowns with Include (IF) / Exclude (BUT NOT) Toggles */}
        <div className="pt-1 border-t border-[#EDF1F8] flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-[#5C6B8A] mr-0.5">
            IF / BUT NOT Filters:
          </span>
          {def.filterFields.map((field) => {
            const clause = filterState.clauses[field.key];
            return (
              <IncludeExcludeDropdown
                key={`${activeReportId}:${field.key}`}
                field={field}
                options={filterOptionsByField[field.key] || []}
                mode={clause?.mode || 'include'}
                selected={clause?.values || []}
                onChange={(nextMode, nextValues) =>
                  handleUpdateClause(field.key, nextMode, nextValues)
                }
              />
            );
          })}

          {(def.switches.length > 0 || def.ranges.length > 0) && (
            <button
              type="button"
              onClick={() => setShowRangesAndSwitches((prev) => !prev)}
              className="ml-auto h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-[#44537A] hover:text-[#14204A] hover:bg-[#F4F6FA] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showRangesAndSwitches ? 'Hide Conditions' : 'Conditions & Ranges'}</span>
            </button>
          )}
        </div>

        {/* Row 3: Quick Condition Switches & Min/Max Numeric Ranges */}
        {showRangesAndSwitches && (def.switches.length > 0 || def.ranges.length > 0) && (
          <div className="pt-2.5 border-t border-[#EDF1F8] flex flex-wrap items-center justify-between gap-3">
            {def.switches.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {def.switches.map((sw) => {
                  const active = Boolean(filterState.switches[sw.key]);
                  const isExclude = sw.label.toLowerCase().startsWith('exclude');
                  return (
                    <button
                      key={sw.key}
                      type="button"
                      title={sw.description}
                      onClick={() => handleToggleSwitch(sw.key)}
                      className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? isExclude
                            ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                            : 'bg-[#1B2A5E] border-[#1B2A5E] text-[#F8FAFD]'
                          : 'bg-[#F8FAFD] border-[#D8E0EE] text-[#44537A] hover:border-[#C8102E] hover:text-[#14204A]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      <span>{sw.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {def.ranges.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                {def.ranges.map((rg) => {
                  const rVal = filterState.ranges[rg.key] || {};
                  return (
                    <div key={rg.key} className="inline-flex items-center gap-1 text-[11px]">
                      <span className="text-[#5C6B8A] font-medium whitespace-nowrap">
                        {rg.label}:
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={rVal.min || ''}
                        onChange={(e) => handleUpdateRange(rg.key, 'min', e.target.value)}
                        placeholder="Min"
                        aria-label={`Minimum ${rg.label}`}
                        className="w-18 h-7 px-2 text-xs font-mono tabular-nums bg-[#F8FAFD] border border-[#D8E0EE] rounded-md text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                      />
                      <span className="text-[#8A96B3]">–</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={rVal.max || ''}
                        onChange={(e) => handleUpdateRange(rg.key, 'max', e.target.value)}
                        placeholder="Max"
                        aria-label={`Maximum ${rg.label}`}
                        className="w-18 h-7 px-2 text-xs font-mono tabular-nums bg-[#F8FAFD] border border-[#D8E0EE] rounded-md text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Active Logic Summary Strip */}
        {activeChips.length > 0 && (
          <div className="pt-2.5 border-t border-[#E8EEF7] flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            <span className="text-[11px] font-semibold text-[#44537A]">Active Logic:</span>
            {activeChips.map((chip, idx) => (
              <span key={chip.id} className="inline-flex items-center gap-1">
                {idx > 0 && (
                  <span className="text-[#8A96B3] mr-1" aria-hidden="true">
                    ·
                  </span>
                )}
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    chip.mode === 'exclude'
                      ? 'text-[#B91C1C]'
                      : chip.mode === 'include'
                      ? 'text-[#047857]'
                      : 'text-[#A51931]'
                  }`}
                >
                  {chip.label}
                </span>
                <span className="text-[#243673]">{chip.detail}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveChip(chip.id, chip.kind, chip.targetKey)}
                  title={`Remove ${chip.label}`}
                  className="ml-0.5 text-[#8A96B3] hover:text-[#14204A] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            <button
              type="button"
              onClick={handleResetAllFilters}
              className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-[#A51931] hover:text-[#8C1428] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset All</span>
            </button>
          </div>
        )}
      </div>

      {/* Visual Group Summary Chart Panel */}
      {showChart && filteredRows.length > 0 && topChartBuckets.length > 0 && (
        <div className="bg-white border border-[#D8E0EE] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#14204A]">
                Top {topChartBuckets.length} by {chartGroupLabel}
              </h3>
              <p className="text-xs text-[#5C6B8A]">
                Click any bar to isolate that {chartGroupLabel.toLowerCase()} with an IF filter.
              </p>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-[#EDF1F8] rounded-lg">
              {def.chartMetrics.map((m) => {
                const isSelected = m.key === activeChartMetric.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() =>
                      setFilterState((prev) => ({ ...prev, chartMetricKey: m.key }))
                    }
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-white text-[#14204A] shadow-2xs'
                        : 'text-[#44537A] hover:text-[#14204A]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            {topChartBuckets.map((bucket) => {
              const pctOfMax = Math.max(2, Math.round((bucket.chartValue / maxChartVal) * 100));
              const sharePct =
                totalChartSum > 0 ? Math.round((bucket.chartValue / totalChartSum) * 100) : 0;
              const isDrillable = def.filterFields.some(
                (f) => f.key === bucket.groupKey || f.rowField === bucket.groupKey
              );
              return (
                <button
                  key={bucket.groupLabel}
                  type="button"
                  disabled={!isDrillable}
                  onClick={() => handleChartBarDrilldown(bucket.groupKey, bucket.groupLabel)}
                  className={`w-full group text-left grid grid-cols-12 items-center gap-3 py-1 rounded-md transition-colors ${
                    isDrillable ? 'hover:bg-[#F8FAFD] cursor-pointer px-1.5 -mx-1.5' : ''
                  }`}
                >
                  <div className="col-span-4 sm:col-span-3 min-w-0">
                    <p className="text-xs font-medium text-[#14204A] truncate group-hover:text-[#A51931]">
                      {bucket.groupLabel}
                    </p>
                    <p className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                      {bucket.rows.length} {bucket.rows.length === 1 ? 'row' : 'rows'}
                    </p>
                  </div>
                  <div className="col-span-5 sm:col-span-6">
                    <div className="h-3 w-full bg-[#EDF1F8] rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-[#C8102E] group-hover:bg-[#A51931] transition-all duration-200 rounded-sm"
                        style={{ width: `${pctOfMax}%` }}
                      />
                    </div>
                  </div>
                  <div className="col-span-3 text-right font-mono tabular-nums">
                    <span className="text-xs font-semibold text-[#14204A]">
                      {formatReportValue(
                        bucket.chartValue,
                        activeChartMetric.format,
                        bundle.currency
                      )}
                    </span>
                    <span className="ml-1.5 text-[10px] text-[#5C6B8A]">{sharePct}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Sortable & Groupable Data Table */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
        {/* Table Sub-Toolbar */}
        <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#E8EEF7] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[#44537A]">
            <span className="font-semibold text-[#14204A]">{def.title}</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#5C6B8A] hidden sm:inline">{def.description}</span>
          </div>

          {filterState.groupBy !== 'none' && groupedBuckets.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[11px] tabular-nums text-[#5C6B8A]">
                {groupedBuckets.length} groups
              </span>
              <span aria-hidden="true" className="text-[#C5D2EC]">
                ·
              </span>
              <button
                type="button"
                onClick={() => setCollapsedGroups({})}
                className="text-[#A51931] hover:text-[#8C1428] font-medium cursor-pointer"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  for (const b of groupedBuckets) next[b.groupLabel] = true;
                  setCollapsedGroups(next);
                }}
                className="text-[#44537A] hover:text-[#14204A] font-medium cursor-pointer"
              >
                Collapse all
              </button>
            </div>
          )}
        </div>

        {filteredRows.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2.5">
            <p className="text-sm font-semibold text-[#14204A]">
              {rawRows.length === 0
                ? `No records in ${def.title} yet`
                : 'No records match your IF / BUT NOT filter rules'}
            </p>
            <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
              {rawRows.length === 0
                ? 'Entries added in this module will automatically populate here in real time.'
                : 'Try relaxing one of your exclude conditions, widening the date window, or resetting all filters.'}
            </p>
            {activeChips.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#1B2A5E] text-[#F8FAFD] text-xs font-medium hover:bg-[#243673] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear All Filters</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[#EDF1F8] border-b border-[#D8E0EE]">
                  <tr>
                    {def.columns.map((col) => {
                      const isSorted = filterState.sortKey === col.key;
                      return (
                        <th
                          key={col.key}
                          className={`px-3 py-2.5 font-semibold text-[#2D3B63] whitespace-nowrap select-none ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSortColumn(col)}
                            className={`inline-flex items-center gap-1 hover:text-[#14204A] cursor-pointer ${
                              col.align === 'right' ? 'flex-row-reverse' : ''
                            }`}
                          >
                            <span>{col.label}</span>
                            {isSorted ? (
                              filterState.sortDir === 'asc' ? (
                                <ArrowUp className="w-3 h-3 text-[#A51931]" />
                              ) : (
                                <ArrowDown className="w-3 h-3 text-[#A51931]" />
                              )
                            ) : (
                              <ArrowUpDown className="w-3 h-3 text-[#8A96B3] opacity-60" />
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#F0EDE5]">
                  {filterState.groupBy === 'none'
                    ? paginatedFlatRows.map((row) => (
                        <tr key={row.id} className="hover:bg-[#F8FAFD] transition-colors">
                          {def.columns.map((col) => {
                            const raw = row.values[col.key];
                            const formatted = formatReportValue(
                              raw,
                              col.format,
                              bundle.currency
                            );
                            const isMono =
                              col.format === 'mono' ||
                              col.format === 'date' ||
                              col.format === 'number' ||
                              col.format === 'decimal' ||
                              col.format === 'money' ||
                              col.format === 'percent';
                            return (
                              <td
                                key={col.key}
                                className={`px-3 py-2 whitespace-nowrap ${
                                  col.align === 'right' ? 'text-right' : 'text-left'
                                } ${isMono ? 'font-mono tabular-nums' : ''} ${
                                  col.format === 'status'
                                    ? getStatusTextTone(String(raw || ''))
                                    : 'text-[#14204A]'
                                }`}
                              >
                                <span
                                  className={
                                    col.format === 'text' || !col.format
                                      ? 'block max-w-[220px] truncate'
                                      : ''
                                  }
                                  title={formatted}
                                >
                                  {formatted}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    : groupedBuckets.map((bucket) => {
                        const isCollapsed = Boolean(collapsedGroups[bucket.groupLabel]);
                        return (
                          <React.Fragment key={bucket.groupLabel}>
                            {/* Group Subtotal Header Row */}
                            <tr
                              onClick={() =>
                                setCollapsedGroups((prev) => ({
                                  ...prev,
                                  [bucket.groupLabel]: !prev[bucket.groupLabel],
                                }))
                              }
                              className="bg-[#FDF2F4] hover:bg-[#EFEADF] border-y border-[#D8E0EE] cursor-pointer"
                            >
                              {def.columns.map((col, cIdx) => {
                                if (cIdx === 0) {
                                  return (
                                    <td
                                      key={col.key}
                                      className="px-3 py-2 font-semibold text-[#14204A] whitespace-nowrap"
                                    >
                                      <span className="inline-flex items-center gap-1.5">
                                        {isCollapsed ? (
                                          <ChevronRight className="w-3.5 h-3.5 text-[#A51931]" />
                                        ) : (
                                          <ChevronDown className="w-3.5 h-3.5 text-[#A51931]" />
                                        )}
                                        <span>{bucket.groupLabel}</span>
                                        <span className="font-mono text-[11px] font-normal text-[#5C6B8A] tabular-nums">
                                          · {bucket.rows.length}
                                        </span>
                                      </span>
                                    </td>
                                  );
                                }
                                if (col.summable || col.averageInSubtotal) {
                                  return (
                                    <td
                                      key={col.key}
                                      className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-[#14204A] whitespace-nowrap"
                                    >
                                      {formatReportValue(
                                        bucket.subtotals[col.key],
                                        col.format,
                                        bundle.currency
                                      )}
                                    </td>
                                  );
                                }
                                return <td key={col.key} className="px-3 py-2" />;
                              })}
                            </tr>

                            {/* Member Rows */}
                            {!isCollapsed &&
                              bucket.rows.map((row) => (
                                <tr
                                  key={row.id}
                                  className="hover:bg-[#F8FAFD] transition-colors"
                                >
                                  {def.columns.map((col) => {
                                    const raw = row.values[col.key];
                                    const formatted = formatReportValue(
                                      raw,
                                      col.format,
                                      bundle.currency
                                    );
                                    const isMono =
                                      col.format === 'mono' ||
                                      col.format === 'date' ||
                                      col.format === 'number' ||
                                      col.format === 'decimal' ||
                                      col.format === 'money' ||
                                      col.format === 'percent';
                                    return (
                                      <td
                                        key={col.key}
                                        className={`px-3 py-2 whitespace-nowrap ${
                                          col.align === 'right' ? 'text-right' : 'text-left'
                                        } ${isMono ? 'font-mono tabular-nums' : ''} ${
                                          col.format === 'status'
                                            ? getStatusTextTone(String(raw || ''))
                                            : 'text-[#243673]'
                                        }`}
                                      >
                                        <span
                                          className={
                                            col.format === 'text' || !col.format
                                              ? 'block max-w-[220px] truncate'
                                              : ''
                                          }
                                          title={formatted}
                                        >
                                          {formatted}
                                        </span>
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                          </React.Fragment>
                        );
                      })}
                </tbody>

                {/* Sticky Grand Totals Footer */}
                <tfoot className="sticky bottom-0 z-10 bg-[#EDF1F8] border-t-2 border-[#C8102E]">
                  <tr>
                    {def.columns.map((col, idx) => {
                      if (idx === 0) {
                        return (
                          <td
                            key={col.key}
                            className="px-3 py-2.5 font-semibold text-[#14204A] whitespace-nowrap"
                          >
                            Grand Total · {filteredRows.length.toLocaleString('en-IN')} rows
                          </td>
                        );
                      }
                      if (col.summable || col.averageInSubtotal) {
                        return (
                          <td
                            key={col.key}
                            className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-[#14204A] whitespace-nowrap"
                          >
                            {col.averageInSubtotal ? 'Avg ' : ''}
                            {formatReportValue(
                              grandTotals[col.key],
                              col.format,
                              bundle.currency
                            )}
                          </td>
                        );
                      }
                      return <td key={col.key} className="px-3 py-2.5" />;
                    })}
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Flat Table Pagination Controls */}
            {filterState.groupBy === 'none' && filteredRows.length > 50 && (
              <div className="px-4 py-2.5 bg-[#F8FAFD] border-t border-[#E8EEF7] flex flex-wrap items-center justify-between gap-2 text-xs text-[#44537A]">
                <span className="font-mono tabular-nums">
                  Showing {(page - 1) * pageSize + 1}–
                  {Math.min(page * pageSize, filteredRows.length)} of{' '}
                  {filteredRows.length.toLocaleString('en-IN')}
                </span>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Rows per page"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setPage(1);
                    }}
                    className="h-7 px-2 bg-white border border-[#D8E0EE] rounded-md text-xs text-[#14204A]"
                  >
                    <option value={50}>50 / page</option>
                    <option value={100}>100 / page</option>
                    <option value={250}>250 / page</option>
                    <option value={1000}>1000 / page</option>
                  </select>
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-7 px-2.5 rounded-md border border-[#D8E0EE] bg-white text-[#14204A] disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <span className="font-mono tabular-nums text-[11px]">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-7 px-2.5 rounded-md border border-[#D8E0EE] bg-white text-[#14204A] disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
        </>
      )}
    </div>
  );
};
