import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  Printer,
  Save,
  ScanFace,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  addDaysIso,
  ATTENDANCE_LEAVE_TYPES,
  ATTENDANCE_SHIFTS,
  ATTENDANCE_STATUSES,
  AttendanceLeaveType,
  AttendancePunctuality,
  AttendanceRecord,
  AttendanceShift,
  AttendanceStatus,
  AttendanceUpsertItem,
  computeAttendanceMonthSummary,
  computeWorkerLoomOutput,
  formatMonthKeyLabel,
  getDaysInMonthKey,
  getLocalIsoDate,
  getMonthKeyFromDate,
  inferDefaultAttendanceShift,
  isWorkforceMasterCategory,
  LoomProductionLog,
  MasterRecord,
  shiftMonthKey,
  UserProfile,
  WORKFORCE_MASTER_CATEGORIES,
  WorkforcePortalScorecardPayload,
} from '../types';
import { sanitizeSpreadsheetCell } from '../services/auditService';
import { AttendanceExcelImportModal } from './AttendanceExcelImportModal';
import { WorkforceScorecardView } from './WorkforceScorecardView';

interface AttendanceViewProps {
  profile: UserProfile;
  masters: MasterRecord[];
  attendanceRecords: AttendanceRecord[];
  loomProductionLogs: LoomProductionLog[];
  canMarkAttendance: boolean;
  onSaveAttendanceBatch: (
    entries: AttendanceUpsertItem[],
    meta?: { sourceLabel?: string; fileName?: string }
  ) => Promise<void>;
  onNavigateToMasters: () => void;
}

type AttendanceTab = 'roll-call' | 'monthly-sheet' | 'scorecards';

interface RollCallDraftRow {
  workerId: string;
  shift: AttendanceShift;
  status: AttendanceStatus;
  punctuality: AttendancePunctuality;
  lateMinutes: number;
  overtimeHours: number;
  inTime: string;
  outTime: string;
  workHours: number;
  punchSource: 'Manual' | 'Biometric Excel';
  leaveType: AttendanceLeaveType;
  remarks: string;
  dirty: boolean;
  existsInDb: boolean;
}

function getStatusCode(status: AttendanceStatus): string {
  switch (status) {
    case 'Present':
      return 'P';
    case 'Half Day':
      return 'HD';
    case 'Leave':
      return 'L';
    default:
      return 'A';
  }
}

function getMatrixCellClasses(record?: AttendanceRecord): string {
  if (!record) return 'text-[#C4BDB3] hover:bg-[#F4F6FA]';
  switch (record.status) {
    case 'Present':
      return 'bg-[#6f9954]/12 text-[#4c6f36] font-semibold hover:bg-[#6f9954]/20';
    case 'Half Day':
      return 'bg-[#C8102E]/14 text-[#A51931] font-semibold hover:bg-[#C8102E]/22';
    case 'Leave':
      return 'bg-[#987da5]/14 text-[#6d537a] font-semibold hover:bg-[#987da5]/22';
    default:
      return 'bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100';
  }
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  profile,
  masters,
  attendanceRecords,
  loomProductionLogs,
  canMarkAttendance,
  onSaveAttendanceBatch,
  onNavigateToMasters,
}) => {
  const todayIso = getLocalIsoDate();
  const [activeTab, setActiveTab] = useState<AttendanceTab>('roll-call');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedMonth, setSelectedMonth] = useState<string>(
    getMonthKeyFromDate(todayIso)
  );
  const [shiftFilter, setShiftFilter] = useState<'All' | AttendanceShift>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, RollCallDraftRow>>({});
  const [saving, setSaving] = useState(false);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [selectedWorkerIdForScorecard, setSelectedWorkerIdForScorecard] =
    useState<string | null>(null);

  // Active workforce roster from Masters (excludes Client category)
  const workforceMasters = useMemo(() => {
    return masters
      .filter((m) => isWorkforceMasterCategory(m.category) && m.status !== 'Inactive')
      .sort((a, b) => {
        const catCmp = a.category.localeCompare(b.category);
        if (catCmp !== 0) return catCmp;
        return a.name.localeCompare(b.name);
      });
  }, [masters]);

  // Own master record if signed-in user is listed in Masters
  const ownMaster = useMemo(() => {
    const cleanEmail = (profile.email || '').trim().toLowerCase();
    if (!cleanEmail) return null;
    return (
      workforceMasters.find(
        (m) =>
          (m.portalEmail || '').trim().toLowerCase() === cleanEmail ||
          (m.email || '').trim().toLowerCase() === cleanEmail
      ) || null
    );
  }, [workforceMasters, profile.email]);

  // Lookup map for selectedDate existing attendance
  const dayRecordMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of attendanceRecords) {
      if (r.attendanceDate === selectedDate) {
        map.set(r.workerId, r);
      }
    }
    return map;
  }, [attendanceRecords, selectedDate]);

  // Hydrate roll call drafts whenever date or saved records change
  useEffect(() => {
    setDrafts(() => {
      const next: Record<string, RollCallDraftRow> = {};
      for (const w of workforceMasters) {
        const existing = dayRecordMap.get(w.id);
        if (existing) {
          next[w.id] = {
            workerId: w.id,
            shift: existing.shift,
            status: existing.status,
            punctuality: existing.punctuality,
            lateMinutes: existing.lateMinutes,
            overtimeHours: existing.overtimeHours,
            inTime: existing.inTime || '',
            outTime: existing.outTime || '',
            workHours: existing.workHours || 0,
            punchSource: existing.punchSource || 'Manual',
            leaveType: existing.leaveType || 'None',
            remarks: existing.remarks || '',
            dirty: false,
            existsInDb: true,
          };
        } else {
          next[w.id] = {
            workerId: w.id,
            shift: inferDefaultAttendanceShift(w.shiftOrRoute),
            status: 'Present',
            punctuality: 'On Time',
            lateMinutes: 0,
            overtimeHours: 0,
            inTime: '',
            outTime: '',
            workHours: 0,
            punchSource: 'Manual',
            leaveType: 'None',
            remarks: '',
            dirty: false,
            existsInDb: false,
          };
        }
      }
      return next;
    });
  }, [selectedDate, workforceMasters, dayRecordMap]);

  const filteredWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workforceMasters.filter((w) => {
      if (categoryFilter !== 'All' && w.category !== categoryFilter) return false;
      if (shiftFilter !== 'All') {
        const rowShift = drafts[w.id]?.shift || inferDefaultAttendanceShift(w.shiftOrRoute);
        if (rowShift !== shiftFilter) return false;
      }
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.code.toLowerCase().includes(q) ||
        w.department.toLowerCase().includes(q) ||
        w.designation.toLowerCase().includes(q) ||
        w.category.toLowerCase().includes(q)
      );
    });
  }, [workforceMasters, categoryFilter, shiftFilter, searchQuery, drafts]);

  const dirtyRows = useMemo(
    () => Object.values(drafts).filter((d) => d.dirty),
    [drafts]
  );

  // Daily summary counts for selectedDate
  const dailySummary = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let leave = 0;
    let absent = 0;
    let late = 0;
    let unmarked = 0;
    let totalOt = 0;

    for (const w of filteredWorkers) {
      const d = drafts[w.id];
      if (!d) continue;
      if (!d.existsInDb && !d.dirty) {
        unmarked += 1;
        continue;
      }
      if (d.status === 'Present') present += 1;
      else if (d.status === 'Half Day') halfDay += 1;
      else if (d.status === 'Leave') leave += 1;
      else absent += 1;
      if ((d.status === 'Present' || d.status === 'Half Day') && d.punctuality === 'Late') {
        late += 1;
      }
      totalOt += Number(d.overtimeHours) || 0;
    }

    return {
      total: filteredWorkers.length,
      present,
      halfDay,
      leave,
      absent,
      late,
      unmarked,
      totalOt: Math.round(totalOt * 100) / 100,
    };
  }, [filteredWorkers, drafts]);

  function updateDraft(workerId: string, patch: Partial<RollCallDraftRow>) {
    setDrafts((prev) => {
      const cur = prev[workerId];
      if (!cur) return prev;
      const next: RollCallDraftRow = {
        ...cur,
        ...patch,
        dirty: true,
      };
      if (patch.status && patch.status !== 'Present' && patch.status !== 'Half Day') {
        next.punctuality = 'On Time';
        next.lateMinutes = 0;
        next.overtimeHours = 0;
      }
      if (patch.status && patch.status !== 'Leave') {
        next.leaveType = 'None';
      } else if (patch.status === 'Leave' && next.leaveType === 'None') {
        next.leaveType = 'Casual';
      }
      if (patch.punctuality === 'On Time') {
        next.lateMinutes = 0;
      }
      return { ...prev, [workerId]: next };
    });
  }

  function handleMarkFilteredPresent() {
    setDrafts((prev) => {
      const copy = { ...prev };
      for (const w of filteredWorkers) {
        const cur = copy[w.id];
        if (!cur) continue;
        copy[w.id] = {
          ...cur,
          status: 'Present',
          punctuality: 'On Time',
          lateMinutes: 0,
          leaveType: 'None',
          dirty: true,
        };
      }
      return copy;
    });
  }

  function handleCopyYesterday() {
    const yesterdayIso = addDaysIso(selectedDate, -1);
    const yMap = new Map<string, AttendanceRecord>();
    for (const r of attendanceRecords) {
      if (r.attendanceDate === yesterdayIso) {
        yMap.set(r.workerId, r);
      }
    }
    if (yMap.size === 0) return;

    setDrafts((prev) => {
      const copy = { ...prev };
      for (const w of filteredWorkers) {
        const prevRec = yMap.get(w.id);
        const cur = copy[w.id];
        if (!prevRec || !cur) continue;
        copy[w.id] = {
          ...cur,
          shift: prevRec.shift,
          status: prevRec.status,
          punctuality: 'On Time',
          lateMinutes: 0,
          overtimeHours: 0,
          leaveType: prevRec.leaveType,
          dirty: true,
        };
      }
      return copy;
    });
  }

  async function handleSaveRollCall() {
    if (!canMarkAttendance || dirtyRows.length === 0) return;
    setSaving(true);
    try {
      const entries: AttendanceUpsertItem[] = dirtyRows.map((d) => ({
        workerId: d.workerId,
        attendanceDate: selectedDate,
        shift: d.shift,
        status: d.status,
        punctuality: d.punctuality,
        lateMinutes: d.lateMinutes,
        overtimeHours: d.overtimeHours,
        inTime: d.inTime,
        outTime: d.outTime,
        workHours: d.workHours,
        punchSource: d.punchSource,
        leaveType: d.leaveType,
        remarks: d.remarks,
      }));
      await onSaveAttendanceBatch(entries, {
        sourceLabel: `Daily Roll Call (${selectedDate})`,
      });
    } finally {
      setSaving(false);
    }
  }

  // Monthly Matrix calculations
  const daysInSelectedMonth = useMemo(
    () => getDaysInMonthKey(selectedMonth),
    [selectedMonth]
  );

  const monthRecordsByWorker = useMemo(() => {
    const map = new Map<string, Map<string, AttendanceRecord>>();
    for (const r of attendanceRecords) {
      if (r.monthKey !== selectedMonth) continue;
      let wMap = map.get(r.workerId);
      if (!wMap) {
        wMap = new Map<string, AttendanceRecord>();
        map.set(r.workerId, wMap);
      }
      wMap.set(r.attendanceDate, r);
    }
    return map;
  }, [attendanceRecords, selectedMonth]);

  const monthlyWorkerMetrics = useMemo(() => {
    return filteredWorkers.map((worker) => {
      const dayMap = monthRecordsByWorker.get(worker.id);
      const workerMonthRecords = dayMap ? Array.from(dayMap.values()) : [];
      const summary = computeAttendanceMonthSummary(workerMonthRecords, selectedMonth);
      const loomOutput = computeWorkerLoomOutput(
        worker.name,
        selectedMonth,
        loomProductionLogs
      );
      return {
        worker,
        dayMap: dayMap || new Map<string, AttendanceRecord>(),
        summary,
        loomOutput,
      };
    });
  }, [filteredWorkers, monthRecordsByWorker, selectedMonth, loomProductionLogs]);

  // Selected worker full scorecard payload (computed live from local collections!)
  const activeScorecardPayload: WorkforcePortalScorecardPayload | null = useMemo(() => {
    if (!selectedWorkerIdForScorecard) return null;
    const worker = workforceMasters.find((w) => w.id === selectedWorkerIdForScorecard);
    if (!worker) return null;
    const workerAllRecords = attendanceRecords.filter((r) => r.workerId === worker.id);
    const monthSet = new Set<string>([selectedMonth, getMonthKeyFromDate(todayIso)]);
    for (const r of workerAllRecords) {
      if (r.monthKey) monthSet.add(r.monthKey);
    }
    const monthRecords = workerAllRecords
      .filter((r) => r.monthKey === selectedMonth)
      .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));

    return {
      worker: {
        id: worker.id,
        code: worker.code,
        name: worker.name,
        category: worker.category,
        department: worker.department,
        designation: worker.designation,
        shiftOrRoute: worker.shiftOrRoute,
        status: worker.status,
        portalEmail: worker.portalEmail || worker.email,
        attendancePinSet: worker.attendancePinSet,
      },
      monthKey: selectedMonth,
      availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
      summary: computeAttendanceMonthSummary(monthRecords, selectedMonth),
      records: monthRecords,
      loomOutput: computeWorkerLoomOutput(worker.name, selectedMonth, loomProductionLogs),
      accessMode: 'staff_erp',
    };
  }, [
    selectedWorkerIdForScorecard,
    workforceMasters,
    attendanceRecords,
    loomProductionLogs,
    selectedMonth,
    todayIso,
  ]);

  function handleExportMonthlyRegisterCsv() {
    const dayHeaders = Array.from({ length: daysInSelectedMonth }, (_, i) =>
      String(i + 1).padStart(2, '0')
    );
    const header = [
      'Staff Code',
      'Worker Name',
      'Category',
      'Department',
      ...dayHeaders,
      'Present',
      'Half Day',
      'Leave',
      'Absent',
      'OT Hours',
      'Payable Days',
      'Attendance %',
      'Punctuality %',
    ];
    const lines = [header.join(',')];

    for (const row of monthlyWorkerMetrics) {
      const dayCols = dayHeaders.map((dd) => {
        const iso = `${selectedMonth}-${dd}`;
        const rec = row.dayMap.get(iso);
        if (!rec) return '';
        const code = getStatusCode(rec.status);
        return rec.overtimeHours > 0 ? `${code}+${rec.overtimeHours}h` : code;
      });
      const cols = [
        row.worker.code,
        row.worker.name,
        row.worker.category,
        row.worker.department,
        ...dayCols,
        row.summary.presentDays,
        row.summary.halfDays,
        row.summary.leaveDays,
        row.summary.absentDays,
        row.summary.totalOvertimeHours,
        row.summary.payableDays,
        `${row.summary.attendanceRatePct}%`,
        `${row.summary.punctualityRatePct}%`,
      ].map((v) => {
        const clean = sanitizeSpreadsheetCell(String(v ?? ''));
        return `"${clean.replace(/"/g, '""')}"`;
      });
      lines.push(cols.join(','));
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Thakur_Handloom_Attendance_Register_${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // If viewing an individual worker's full scorecard inside the Attendance module
  if (activeScorecardPayload) {
    return (
      <WorkforceScorecardView
        payload={activeScorecardPayload}
        standalonePortal={false}
        onChangeMonth={(nextMonth) => setSelectedMonth(nextMonth)}
        onBack={() => setSelectedWorkerIdForScorecard(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6B8A]">
            <span>Production &amp; Team</span>
            <span aria-hidden="true">/</span>
            <span className="font-mono text-[#C8102E] font-semibold tabular-nums">
              {workforceMasters.length} Active Workforce
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#14204A] tracking-[-0.025em] leading-tight">
            Staff &amp; Workforce Attendance
          </h1>
          <p className="text-xs text-[#44537A]">
            Daily Day/Night shift roll call, face-scanner biometric Excel import, monthly payroll register, and individual workforce scorecards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 print:hidden">
          {ownMaster && (
            <button
              type="button"
              onClick={() => setSelectedWorkerIdForScorecard(ownMaster.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14204A] bg-[#F4F6FA] hover:bg-[#E8EEF7] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#987da5]" aria-hidden="true" />
              My Scorecard
            </button>
          )}

          {canMarkAttendance && (
            <button
              type="button"
              onClick={() => setExcelModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C8102E] hover:bg-[#ad7642] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <ScanFace className="w-3.5 h-3.5" aria-hidden="true" />
              Import Face Scanner Excel
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher Tabs + Shared Filters */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl p-4 space-y-4 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* 3-Tab Segmented Control */}
          <div
            role="tablist"
            aria-label="Attendance workspace views"
            className="inline-flex items-center gap-1 p-1 bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'roll-call'}
              onClick={() => setActiveTab('roll-call')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'roll-call'
                  ? 'bg-white text-[#14204A] shadow-xs'
                  : 'text-[#44537A] hover:text-[#14204A]'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-[#6f9954]" aria-hidden="true" />
              Daily Roll Call
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'monthly-sheet'}
              onClick={() => setActiveTab('monthly-sheet')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'monthly-sheet'
                  ? 'bg-white text-[#14204A] shadow-xs'
                  : 'text-[#44537A] hover:text-[#14204A]'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5 text-[#88a4b8]" aria-hidden="true" />
              Monthly Sheet
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'scorecards'}
              onClick={() => setActiveTab('scorecards')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'scorecards'
                  ? 'bg-white text-[#14204A] shadow-xs'
                  : 'text-[#44537A] hover:text-[#14204A]'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-[#987da5]" aria-hidden="true" />
              Workforce Scorecards
            </button>
          </div>

          {/* Date or Month Picker depending on active tab */}
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'roll-call' ? (
              <div className="inline-flex items-center bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysIso(selectedDate, -1))}
                  aria-label="Previous day"
                  className="p-2 text-[#44537A] hover:text-[#14204A] hover:bg-white rounded-md cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                      setSelectedMonth(getMonthKeyFromDate(e.target.value));
                    }
                  }}
                  aria-label="Roll call date"
                  className="bg-transparent px-2 text-xs font-mono font-semibold text-[#14204A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysIso(selectedDate, 1))}
                  aria-label="Next day"
                  className="p-2 text-[#44537A] hover:text-[#14204A] hover:bg-white rounded-md cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                {selectedDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(todayIso);
                      setSelectedMonth(getMonthKeyFromDate(todayIso));
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-[#C8102E] hover:bg-white rounded-md cursor-pointer"
                  >
                    Today
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, -1))}
                    aria-label="Previous month"
                    className="p-2 text-[#44537A] hover:text-[#14204A] hover:bg-white rounded-md cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-3 text-xs font-mono font-semibold text-[#14204A] whitespace-nowrap">
                    {formatMonthKeyLabel(selectedMonth)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, 1))}
                    aria-label="Next month"
                    className="p-2 text-[#44537A] hover:text-[#14204A] hover:bg-white rounded-md cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {activeTab === 'monthly-sheet' && (
                  <>
                    <button
                      type="button"
                      onClick={handleExportMonthlyRegisterCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#14204A] bg-white hover:bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-[#6f9954]" aria-hidden="true" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#14204A] bg-white hover:bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#88a4b8]" aria-hidden="true" />
                      Print
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Search + Category + Shift Filters */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#E8EEF7]">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search worker name, staff code, or department..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#D8E0EE] bg-[#F4F6FA]/60 focus:bg-white focus:outline-none focus:border-[#C8102E]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by workforce category"
            className="px-3 py-2 text-xs rounded-lg border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
          >
            <option value="All">All Categories</option>
            {WORKFORCE_MASTER_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {activeTab === 'roll-call' && (
            <select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value as 'All' | AttendanceShift)}
              aria-label="Filter by shift"
              className="px-3 py-2 text-xs rounded-lg border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
            >
              <option value="All">All Shifts</option>
              {ATTENDANCE_SHIFTS.map((sh) => (
                <option key={sh} value={sh}>
                  {sh}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Empty State if no workforce records exist in Masters */}
      {workforceMasters.length === 0 ? (
        <div className="bg-white border border-[#D8E0EE] rounded-xl p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-[#8A96B3] mx-auto" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#14204A]">
            No Staff or Workforce Members Found
          </h2>
          <p className="text-xs text-[#44537A] max-w-md mx-auto leading-relaxed">
            Attendance rosters sync automatically from your Masters directory (Loom Operators, Warpers, Supervisors, Staff, Employees, Managers, and Transport). Add your team in Masters to start marking roll call or importing face-scanner Excel sheets.
          </p>
          <button
            type="button"
            onClick={onNavigateToMasters}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C8102E] hover:bg-[#ad7642] rounded-lg transition-colors cursor-pointer"
          >
            Open Masters Directory
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* TAB 1: DAILY ROLL CALL WORKBENCH                                    */}
      {/* =================================================================== */}
      {workforceMasters.length > 0 && activeTab === 'roll-call' && (
        <div className="space-y-4">
          {/* Daily Strength Summary + Batch Actions */}
          <div className="bg-white border border-[#D8E0EE] rounded-xl px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-[#14204A] font-semibold">
                {dailySummary.total} Roster
              </span>
              <span className="text-[#C6D2E6]" aria-hidden="true">
                |
              </span>
              <span className="text-[#6f9954] font-semibold">
                {dailySummary.present} Present
              </span>
              <span className="text-[#C6D2E6]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#C8102E] font-semibold">
                {dailySummary.halfDay} Half Day
              </span>
              <span className="text-[#C6D2E6]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#987da5] font-semibold">
                {dailySummary.leave} Leave
              </span>
              <span className="text-[#C6D2E6]" aria-hidden="true">
                ·
              </span>
              <span className="text-rose-700 font-semibold">
                {dailySummary.absent} Absent
              </span>
              {dailySummary.late > 0 && (
                <>
                  <span className="text-[#C6D2E6]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-rose-700">{dailySummary.late} Late</span>
                </>
              )}
              {dailySummary.totalOt > 0 && (
                <>
                  <span className="text-[#C6D2E6]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#C8102E]">{dailySummary.totalOt}h OT</span>
                </>
              )}
              {dailySummary.unmarked > 0 && (
                <>
                  <span className="text-[#C6D2E6]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#5C6B8A]">{dailySummary.unmarked} Unmarked</span>
                </>
              )}
            </div>

            {canMarkAttendance && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleMarkFilteredPresent}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#14204A] bg-[#F4F6FA] hover:bg-[#E8EEF7] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-[#6f9954]" aria-hidden="true" />
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={handleCopyYesterday}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#14204A] bg-[#F4F6FA] hover:bg-[#E8EEF7] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 text-[#88a4b8]" aria-hidden="true" />
                  Copy Yesterday
                </button>
                <button
                  type="button"
                  disabled={saving || dirtyRows.length === 0}
                  onClick={handleSaveRollCall}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#6f9954] hover:bg-[#5c8244] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  {saving
                    ? 'Saving...'
                    : dirtyRows.length > 0
                    ? `Save Roll Call (${dirtyRows.length})`
                    : 'All Saved'}
                </button>
              </div>
            )}
          </div>

          {/* Roll Call Table */}
          <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[#44537A]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Staff / Workforce</th>
                    <th className="py-3 px-3 font-semibold">Shift</th>
                    <th className="py-3 px-3 font-semibold">Status</th>
                    <th className="py-3 px-3 font-semibold">Punctuality / Leave</th>
                    <th className="py-3 px-3 font-semibold">Punch In – Out</th>
                    <th className="py-3 px-3 font-semibold">OT (Hrs)</th>
                    <th className="py-3 px-4 font-semibold">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF7]">
                  {filteredWorkers.map((worker) => {
                    const row = drafts[worker.id];
                    if (!row) return null;
                    const isAttended =
                      row.status === 'Present' || row.status === 'Half Day';
                    return (
                      <tr
                        key={worker.id}
                        className={`transition-colors ${
                          row.dirty
                            ? 'bg-[#C8102E]/[0.05]'
                            : !row.existsInDb
                            ? 'bg-[#F4F6FA]/35 hover:bg-[#F4F6FA]/70'
                            : 'hover:bg-[#F4F6FA]/50'
                        }`}
                      >
                        <td className="py-2.5 px-4 min-w-[200px]">
                          <button
                            type="button"
                            onClick={() => setSelectedWorkerIdForScorecard(worker.id)}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-semibold text-[#14204A] group-hover:text-[#C8102E] transition-colors">
                              {worker.name}
                            </div>
                            <div className="text-[11px] text-[#5C6B8A] flex items-center gap-1.5">
                              <span className="font-mono text-[#44537A]">
                                {worker.code || '—'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{worker.category}</span>
                              {worker.department && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{worker.department}</span>
                                </>
                              )}
                            </div>
                          </button>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <select
                            disabled={!canMarkAttendance}
                            value={row.shift}
                            onChange={(e) =>
                              updateDraft(worker.id, {
                                shift: e.target.value as AttendanceShift,
                              })
                            }
                            aria-label={`Shift for ${worker.name}`}
                            className="px-2 py-1.5 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#14204A] disabled:opacity-60"
                          >
                            {ATTENDANCE_SHIFTS.map((sh) => (
                              <option key={sh} value={sh}>
                                {sh}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 p-0.5 bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg">
                            {ATTENDANCE_STATUSES.map((st) => {
                              const active =
                                (row.existsInDb || row.dirty) && row.status === st;
                              const activeClass =
                                st === 'Present'
                                  ? 'bg-[#6f9954] text-white'
                                  : st === 'Half Day'
                                  ? 'bg-[#C8102E] text-white'
                                  : st === 'Leave'
                                  ? 'bg-[#987da5] text-white'
                                  : 'bg-rose-700 text-white';
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={!canMarkAttendance}
                                  onClick={() => updateDraft(worker.id, { status: st })}
                                  className={`px-2 py-1 text-[11px] font-mono font-semibold rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                    active
                                      ? activeClass
                                      : 'text-[#44537A] hover:bg-white hover:text-[#14204A]'
                                  }`}
                                  title={st}
                                >
                                  {getStatusCode(st)}
                                </button>
                              );
                            })}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isAttended ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!canMarkAttendance}
                                onClick={() =>
                                  updateDraft(worker.id, {
                                    punctuality:
                                      row.punctuality === 'Late' ? 'On Time' : 'Late',
                                    lateMinutes:
                                      row.punctuality === 'Late'
                                        ? 0
                                        : row.lateMinutes || 15,
                                  })
                                }
                                className={`px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                                  row.punctuality === 'Late'
                                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                                    : 'bg-white border-[#D8E0EE] text-[#6f9954]'
                                }`}
                              >
                                {row.punctuality}
                              </button>
                              {row.punctuality === 'Late' && (
                                <input
                                  type="number"
                                  min={1}
                                  max={480}
                                  disabled={!canMarkAttendance}
                                  value={row.lateMinutes || ''}
                                  onChange={(e) =>
                                    updateDraft(worker.id, {
                                      lateMinutes: Math.max(
                                        0,
                                        Number(e.target.value) || 0
                                      ),
                                    })
                                  }
                                  placeholder="min"
                                  aria-label={`Late minutes for ${worker.name}`}
                                  className="w-14 px-1.5 py-1 text-xs font-mono tabular-nums rounded-md border border-rose-200 bg-white"
                                />
                              )}
                            </div>
                          ) : row.status === 'Leave' ? (
                            <select
                              disabled={!canMarkAttendance}
                              value={row.leaveType}
                              onChange={(e) =>
                                updateDraft(worker.id, {
                                  leaveType: e.target.value as AttendanceLeaveType,
                                })
                              }
                              aria-label={`Leave type for ${worker.name}`}
                              className="px-2 py-1 text-xs rounded-md border border-[#D8E0EE] bg-white text-[#6d537a]"
                            >
                              {ATTENDANCE_LEAVE_TYPES.filter((l) => l !== 'None').map(
                                (lt) => (
                                  <option key={lt} value={lt}>
                                    {lt} Leave
                                  </option>
                                )
                              )}
                            </select>
                          ) : (
                            <span className="text-[#8A96B3]">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <input
                              type="time"
                              disabled={!canMarkAttendance || !isAttended}
                              value={row.inTime}
                              onChange={(e) =>
                                updateDraft(worker.id, { inTime: e.target.value })
                              }
                              aria-label={`In time for ${worker.name}`}
                              className="w-[86px] px-1.5 py-1 text-[11px] font-mono rounded border border-[#D8E0EE] bg-white disabled:opacity-45"
                            />
                            <span className="text-[#8A96B3]">–</span>
                            <input
                              type="time"
                              disabled={!canMarkAttendance || !isAttended}
                              value={row.outTime}
                              onChange={(e) =>
                                updateDraft(worker.id, { outTime: e.target.value })
                              }
                              aria-label={`Out time for ${worker.name}`}
                              className="w-[86px] px-1.5 py-1 text-[11px] font-mono rounded border border-[#D8E0EE] bg-white disabled:opacity-45"
                            />
                          </div>
                          {row.punchSource === 'Biometric Excel' && (
                            <span className="block text-[10px] font-mono text-[#88a4b8] mt-0.5">
                              Face Scan
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <input
                            type="number"
                            min={0}
                            max={16}
                            step={0.5}
                            disabled={!canMarkAttendance || !isAttended}
                            value={row.overtimeHours || ''}
                            placeholder="0"
                            onChange={(e) =>
                              updateDraft(worker.id, {
                                overtimeHours: Math.max(
                                  0,
                                  Math.min(16, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            aria-label={`Overtime hours for ${worker.name}`}
                            className="w-16 px-2 py-1 text-xs font-mono tabular-nums rounded-md border border-[#D8E0EE] bg-white text-right disabled:opacity-45"
                          />
                        </td>

                        <td className="py-2.5 px-4 min-w-[150px]">
                          <input
                            type="text"
                            disabled={!canMarkAttendance}
                            value={row.remarks}
                            onChange={(e) =>
                              updateDraft(worker.id, { remarks: e.target.value })
                            }
                            placeholder="Optional note..."
                            aria-label={`Remarks for ${worker.name}`}
                            className="w-full px-2.5 py-1 text-xs rounded-md border border-[#D8E0EE] bg-white focus:outline-none focus:border-[#C8102E] disabled:opacity-50"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: MONTHLY ATTENDANCE SHEET MATRIX (1–31)                       */}
      {/* =================================================================== */}
      {workforceMasters.length > 0 && activeTab === 'monthly-sheet' && (
        <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-[#14204A]">
              Monthly Attendance Register · {formatMonthKeyLabel(selectedMonth)}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[#44537A]">
              <span>
                <strong className="text-[#6f9954] font-mono">P</strong> Present
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-[#C8102E] font-mono">HD</strong> Half Day
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-[#987da5] font-mono">L</strong> Leave
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-rose-700 font-mono">A</strong> Absent
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#5C6B8A]">Click any day cell to edit roll call</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[#44537A]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold sticky left-0 z-10 bg-[#F4F6FA] border-r border-[#D8E0EE] min-w-[190px]">
                    Staff / Workforce
                  </th>
                  {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map(
                    (day) => (
                      <th
                        key={day}
                        className="py-2.5 px-1 text-center font-mono tabular-nums font-medium min-w-[30px]"
                      >
                        {day}
                      </th>
                    )
                  )}
                  <th className="py-2.5 px-2.5 text-right font-mono font-semibold border-l border-[#D8E0EE]">
                    P
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-mono font-semibold">
                    HD
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-mono font-semibold">
                    L
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-mono font-semibold">
                    A
                  </th>
                  <th className="py-2.5 px-2.5 text-right font-mono font-semibold">
                    OT
                  </th>
                  <th className="py-2.5 px-3 text-right font-mono font-semibold">
                    Payable
                  </th>
                  <th className="py-2.5 px-3 text-right font-mono font-semibold">
                    Att %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF7]">
                {monthlyWorkerMetrics.map(({ worker, dayMap, summary }) => (
                  <tr key={worker.id} className="hover:bg-[#F4F6FA]/50">
                    <td className="py-2 px-4 sticky left-0 z-10 bg-white border-r border-[#D8E0EE]">
                      <button
                        type="button"
                        onClick={() => setSelectedWorkerIdForScorecard(worker.id)}
                        className="text-left group cursor-pointer block w-full"
                      >
                        <div className="font-semibold text-[#14204A] group-hover:text-[#C8102E] truncate max-w-[175px]">
                          {worker.name}
                        </div>
                        <div className="text-[10px] font-mono text-[#5C6B8A] truncate max-w-[175px]">
                          {worker.code || '—'} · {worker.category}
                        </div>
                      </button>
                    </td>

                    {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map(
                      (day) => {
                        const iso = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                        const rec = dayMap.get(iso);
                        const title = rec
                          ? `${iso}: ${rec.status} (${rec.shift})${
                              rec.inTime ? ` · ${rec.inTime}–${rec.outTime || '--:--'}` : ''
                            }${rec.punctuality === 'Late' ? ` · Late ${rec.lateMinutes}m` : ''}${
                              rec.overtimeHours > 0 ? ` · +${rec.overtimeHours}h OT` : ''
                            }`
                          : `${iso}: Unmarked — click to mark`;
                        return (
                          <td key={day} className="p-0.5 text-center">
                            <button
                              type="button"
                              title={title}
                              onClick={() => {
                                setSelectedDate(iso);
                                setActiveTab('roll-call');
                              }}
                              className={`w-7 h-7 rounded text-[10px] font-mono tabular-nums transition-colors cursor-pointer ${getMatrixCellClasses(
                                rec
                              )}`}
                            >
                              {rec ? getStatusCode(rec.status) : '·'}
                            </button>
                          </td>
                        );
                      }
                    )}

                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#6f9954] font-semibold border-l border-[#D8E0EE]">
                      {summary.presentDays}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#C8102E]">
                      {summary.halfDays}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#987da5]">
                      {summary.leaveDays}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-rose-700">
                      {summary.absentDays}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[#C8102E]">
                      {summary.totalOvertimeHours > 0
                        ? `${summary.totalOvertimeHours}h`
                        : '0'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#14204A]">
                      {summary.payableDays}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#14204A]">
                      {summary.markedDays > 0 ? `${summary.attendanceRatePct}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: WORKFORCE SCORECARDS & PERFORMANCE LEADERBOARD               */}
      {/* =================================================================== */}
      {workforceMasters.length > 0 && activeTab === 'scorecards' && (
        <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#14204A]">
                Workforce Attendance &amp; Performance Scorecards
              </h2>
              <p className="text-xs text-[#5C6B8A]">
                Monthly attendance rate, punctuality, overtime, and live loom production output for{' '}
                {formatMonthKeyLabel(selectedMonth)}. Click any worker to open their portal sheet.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[#44537A]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Worker</th>
                  <th className="py-3 px-3 font-semibold text-right">Attendance %</th>
                  <th className="py-3 px-3 font-semibold text-right">Punctuality %</th>
                  <th className="py-3 px-3 font-semibold text-right">Payable Days</th>
                  <th className="py-3 px-3 font-semibold text-right">OT Hours</th>
                  <th className="py-3 px-3 font-semibold text-right">Loom Shift Output</th>
                  <th className="py-3 px-4 font-semibold text-right">Portal Sheet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF7]">
                {monthlyWorkerMetrics.map(({ worker, summary, loomOutput }) => (
                  <tr key={worker.id} className="hover:bg-[#F4F6FA]/60">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#14204A]">{worker.name}</div>
                      <div className="text-[11px] text-[#5C6B8A] flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[#C8102E]">
                          {worker.code || 'No Code'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{worker.category}</span>
                        {worker.department && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{worker.department}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#6f9954]">
                      {summary.markedDays > 0 ? `${summary.attendanceRatePct}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#88a4b8] font-semibold">
                      {summary.presentDays + summary.halfDays > 0
                        ? `${summary.punctualityRatePct}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#14204A]">
                      {summary.payableDays}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#C8102E] font-medium">
                      {summary.totalOvertimeHours > 0
                        ? `+${summary.totalOvertimeHours}h`
                        : '0h'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      {loomOutput.totalsByUnit.length > 0 ? (
                        <div>
                          <span className="font-semibold text-[#987da5]">
                            {loomOutput.totalsByUnit[0].totalQty.toLocaleString('en-IN')}{' '}
                            {loomOutput.totalsByUnit[0].unit}
                          </span>
                          <span className="block text-[10px] text-[#5C6B8A]">
                            {loomOutput.totalShiftsLogged} shifts ·{' '}
                            {loomOutput.uniqueLoomsCount} looms
                          </span>
                        </div>
                      ) : (
                        <span className="text-[#8A96B3]">No shift logs</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedWorkerIdForScorecard(worker.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#14204A] bg-[#F4F6FA] hover:bg-[#E8EEF7] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        View Sheet
                        <ExternalLink className="w-3 h-3 text-[#C8102E]" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Face Scanner / Biometric Excel Import Modal */}
      <AttendanceExcelImportModal
        open={excelModalOpen}
        workers={workforceMasters}
        defaultDate={selectedDate}
        onClose={() => setExcelModalOpen(false)}
        onImport={async (entries, meta) => {
          await onSaveAttendanceBatch(entries, {
            sourceLabel: `Face Scanner Excel (${meta.fileName})`,
            fileName: meta.fileName,
          });
        }}
      />
    </div>
  );
};
