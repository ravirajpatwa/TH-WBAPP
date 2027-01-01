import React, { useMemo } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Factory,
  LogOut,
  Printer,
  RefreshCw,
  StickyNote,
} from 'lucide-react';
import {
  AttendanceRecord,
  formatMonthKeyLabel,
  getDaysInMonthKey,
  shiftMonthKey,
  WorkforcePortalScorecardPayload,
} from '../types';
import { sanitizeSpreadsheetCell } from '../services/auditService';

interface WorkforceScorecardViewProps {
  payload: WorkforcePortalScorecardPayload;
  loading?: boolean;
  standalonePortal?: boolean;
  onChangeMonth: (nextMonthKey: string) => void;
  onBack?: () => void;
  onSignOut?: () => void;
  onSwitchWorker?: () => void;
  onOpenMyNotes?: () => void;
  notesCount?: number;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getStatusShortCode(status: AttendanceRecord['status']): string {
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

function getStatusTextClass(status: AttendanceRecord['status']): string {
  switch (status) {
    case 'Present':
      return 'text-[#6f9954]';
    case 'Half Day':
      return 'text-[#C8102E]';
    case 'Leave':
      return 'text-[#987da5]';
    default:
      return 'text-rose-700';
  }
}

function getCalendarCellStyle(record?: AttendanceRecord): string {
  if (!record) return 'bg-[#F4F6FA]/70 border-[#E8EEF7] text-[#8A96B3]';
  switch (record.status) {
    case 'Present':
      return 'bg-[#6f9954]/10 border-[#6f9954]/35 text-[#14204A]';
    case 'Half Day':
      return 'bg-[#C8102E]/12 border-[#C8102E]/40 text-[#14204A]';
    case 'Leave':
      return 'bg-[#987da5]/12 border-[#987da5]/40 text-[#14204A]';
    default:
      return 'bg-rose-50 border-rose-200 text-rose-900';
  }
}

export const WorkforceScorecardView: React.FC<WorkforceScorecardViewProps> = ({
  payload,
  loading = false,
  standalonePortal = false,
  onChangeMonth,
  onBack,
  onSignOut,
  onSwitchWorker,
  onOpenMyNotes,
  notesCount = 0,
}) => {
  const { worker, monthKey, summary, records, loomOutput, accessMode } = payload;

  const recordByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records) {
      map.set(r.attendanceDate, r);
    }
    return map;
  }, [records]);

  const calendarCells = useMemo(() => {
    const totalDays = getDaysInMonthKey(monthKey);
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const firstWeekday = new Date(year, monthIdx, 1).getDay();

    const cells: Array<{ day: number | null; isoDate: string; record?: AttendanceRecord }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, isoDate: '' });
    }
    for (let d = 1; d <= totalDays; d++) {
      const isoDate = `${monthKey}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, isoDate, record: recordByDate.get(isoDate) });
    }
    return cells;
  }, [monthKey, recordByDate]);

  function handleExportCsv() {
    const header = [
      'Staff Code',
      'Worker Name',
      'Category',
      'Department',
      'Date',
      'Shift',
      'Status',
      'Punctuality',
      'Late Mins',
      'In Time',
      'Out Time',
      'Work Hrs',
      'Overtime Hrs',
      'Leave Type',
      'Source',
      'Remarks',
    ];
    const lines = [header.join(',')];
    const sorted = [...records].sort((a, b) =>
      a.attendanceDate.localeCompare(b.attendanceDate)
    );
    for (const r of sorted) {
      const cols = [
        worker.code,
        worker.name,
        worker.category,
        worker.department,
        r.attendanceDate,
        r.shift,
        r.status,
        r.punctuality,
        r.lateMinutes,
        r.inTime,
        r.outTime,
        r.workHours,
        r.overtimeHours,
        r.leaveType,
        r.punchSource,
        r.remarks,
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
    link.download = `Attendance_${worker.code || worker.name.replace(/\s+/g, '_')}_${monthKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handlePrint() {
    window.print();
  }

  const content = (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          {onBack && !standalonePortal && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#44537A] hover:text-[#14204A] mb-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to Attendance Register
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6B8A]">
            <span className="font-mono font-semibold text-[#C8102E]">
              {worker.code || 'NO CODE'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{worker.category}</span>
            {worker.department && (
              <>
                <span aria-hidden="true">·</span>
                <span>{worker.department}</span>
              </>
            )}
            {worker.designation && (
              <>
                <span aria-hidden="true">·</span>
                <span>{worker.designation}</span>
              </>
            )}
            {worker.shiftOrRoute && (
              <>
                <span aria-hidden="true">·</span>
                <span>{worker.shiftOrRoute}</span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#14204A] tracking-[-0.025em] leading-tight">
            {worker.name}
          </h1>
          <p className="text-xs text-[#44537A]">
            Personal Attendance Sheet &amp; Mill Performance Scorecard
            {accessMode === 'staff_code_lookup'
              ? ' · Verified via Staff Code Lookup'
              : accessMode === 'gmail_portal'
              ? ' · Verified via Personal Gmail Portal'
              : ''}
          </p>
        </div>

        {/* Month Switcher + Actions */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 print:hidden">
          <div className="inline-flex items-center bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
              aria-label="Previous month"
              className="p-2 text-[#44537A] hover:text-[#14204A] hover:bg-white rounded-md transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-semibold text-[#14204A] whitespace-nowrap font-mono tabular-nums">
              {formatMonthKeyLabel(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
              aria-label="Next month"
              className="p-2 text-[#44537A] hover:text-[#14204A] hover:bg-white rounded-md transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14204A] bg-white hover:bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#6f9954]" aria-hidden="true" />
            Export CSV
          </button>

          {onOpenMyNotes && (
            <button
              type="button"
              onClick={onOpenMyNotes}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#14204A] bg-white hover:bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <StickyNote className="w-3.5 h-3.5 text-[#C8102E]" aria-hidden="true" />
              My Notes
              {notesCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                  ({notesCount})
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C8102E] hover:bg-[#ad7642] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Print Sheet
          </button>
        </div>
      </div>

      {/* 4-Metric Executive Performance Strip */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#D8E0EE]">
        {/* Metric 1: Attendance Rate */}
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-[#44537A]">
            Monthly Attendance Rate
          </p>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-2xl sm:text-3xl font-bold text-[#6f9954] tabular-nums">
              {loading ? '—' : `${summary.attendanceRatePct}%`}
            </span>
            <span className="text-xs font-mono text-[#5C6B8A] tabular-nums">
              {summary.payableDays} payable d
            </span>
          </div>
          <p className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            {summary.presentDays} P · {summary.halfDays} HD · {summary.leaveDays} L ·{' '}
            {summary.absentDays} A
          </p>
        </div>

        {/* Metric 2: Punctuality Rate */}
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-[#44537A]">
            Punctuality &amp; On-Time Score
          </p>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-2xl sm:text-3xl font-bold text-[#88a4b8] tabular-nums">
              {loading ? '—' : `${summary.punctualityRatePct}%`}
            </span>
            <span className="text-xs font-mono text-[#5C6B8A] tabular-nums">
              {summary.onTimeDays} on-time
            </span>
          </div>
          <p className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            {summary.lateDays} late arrivals
            {summary.totalLateMinutes > 0 ? ` · ${summary.totalLateMinutes} mins total` : ''}
          </p>
        </div>

        {/* Metric 3: Overtime & Shift Breakdown */}
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-[#44537A]">
            Overtime &amp; Shift Split
          </p>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-2xl sm:text-3xl font-bold text-[#C8102E] tabular-nums">
              {loading ? '—' : `${summary.totalOvertimeHours}h`}
            </span>
            <span className="text-xs font-mono text-[#5C6B8A] tabular-nums">
              OT logged
            </span>
          </div>
          <p className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            Day {summary.dayShiftCount} · Night {summary.nightShiftCount} · Gen{' '}
            {summary.generalShiftCount}
          </p>
        </div>

        {/* Metric 4: Live Loom Production Output */}
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-[#44537A]">
            Loom Production Output
          </p>
          {loomOutput.totalsByUnit.length > 0 ? (
            <>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="font-mono text-2xl sm:text-3xl font-bold text-[#987da5] tabular-nums">
                  {loomOutput.totalsByUnit[0].totalQty.toLocaleString('en-IN')}
                </span>
                <span className="text-xs font-mono font-semibold text-[#987da5]">
                  {loomOutput.totalsByUnit[0].unit}
                </span>
              </div>
              <p className="text-xs text-[#5C6B8A] font-mono tabular-nums">
                {loomOutput.totalShiftsLogged} shifts · Avg{' '}
                {loomOutput.totalsByUnit[0].avgPerShift} {loomOutput.totalsByUnit[0].unit}/shift ·{' '}
                {loomOutput.uniqueLoomsCount} looms
              </p>
            </>
          ) : (
            <>
              <div className="font-mono text-2xl font-bold text-[#8A96B3] tabular-nums">
                0
              </div>
              <p className="text-xs text-[#5C6B8A]">
                No loom shift logs recorded this month
              </p>
            </>
          )}
        </div>
      </div>

      {/* Visual Monthly Attendance Calendar */}
      <div className="bg-white border border-[#D8E0EE] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14204A]">
              Monthly Attendance Calendar — {formatMonthKeyLabel(monthKey)}
            </h2>
            <p className="text-xs text-[#5C6B8A]">
              Day-by-day presence, shift, biometric punch timing, and overtime record
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#44537A]">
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
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {WEEKDAY_LABELS.map((wd) => (
            <div
              key={wd}
              className="text-center text-[11px] font-semibold text-[#5C6B8A] py-1"
            >
              {wd}
            </div>
          ))}
          {calendarCells.map((cell, idx) =>
            cell.day === null ? (
              <div key={`pad-${idx}`} className="min-h-[68px] sm:min-h-[76px]" />
            ) : (
              <div
                key={cell.isoDate}
                className={`min-h-[68px] sm:min-h-[76px] rounded-lg border p-2 flex flex-col justify-between transition-colors ${getCalendarCellStyle(
                  cell.record
                )}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    {cell.day}
                  </span>
                  {cell.record && (
                    <span
                      className={`font-mono text-[11px] font-bold ${getStatusTextClass(
                        cell.record.status
                      )}`}
                    >
                      {getStatusShortCode(cell.record.status)}
                    </span>
                  )}
                </div>

                {cell.record ? (
                  <div className="space-y-0.5 text-[10px] leading-tight">
                    <div className="text-[#44537A] truncate">
                      {cell.record.shift === 'Night Shift'
                        ? 'Night'
                        : cell.record.shift === 'General'
                        ? 'General'
                        : 'Day'}
                      {cell.record.punctuality === 'Late' ? ' · Late' : ''}
                    </div>
                    {(cell.record.inTime || cell.record.overtimeHours > 0) && (
                      <div className="font-mono text-[#5C6B8A] tabular-nums truncate">
                        {cell.record.inTime
                          ? `${cell.record.inTime}${
                              cell.record.outTime ? `–${cell.record.outTime}` : ''
                            }`
                          : ''}
                        {cell.record.overtimeHours > 0
                          ? ` +${cell.record.overtimeHours}h`
                          : ''}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-[10px] text-[#8A96B3]">—</span>
                )}
              </div>
            )
          )}
        </div>
      </div>

      {/* Daily Attendance Log Table + Loom Production Shift Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Daily Attendance Sheet Table */}
        <div className="lg:col-span-7 bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#14204A]">
                Daily Attendance Register
              </h3>
              <p className="text-xs text-[#5C6B8A]">
                {records.length} marked {records.length === 1 ? 'day' : 'days'} in{' '}
                {formatMonthKeyLabel(monthKey)}
              </p>
            </div>
            {summary.biometricImportCount > 0 && (
              <span className="text-xs font-mono text-[#88a4b8]">
                {summary.biometricImportCount} face-scanner punches
              </span>
            )}
          </div>

          {records.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5C6B8A]">
              No attendance entries have been marked for {formatMonthKeyLabel(monthKey)} yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F4F6FA] border-b border-[#D8E0EE] text-[#44537A]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Shift</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Punch / Punctuality</th>
                    <th className="py-2.5 px-3 font-semibold text-right">OT</th>
                    <th className="py-2.5 px-4 font-semibold">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF7]">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F4F6FA]/60">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-[#14204A] whitespace-nowrap">
                        {r.attendanceDate}
                      </td>
                      <td className="py-2.5 px-3 text-[#2D3B63] whitespace-nowrap">
                        {r.shift}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`font-semibold ${getStatusTextClass(r.status)}`}>
                          {r.status}
                        </span>
                        {r.status === 'Leave' && r.leaveType !== 'None' && (
                          <span className="text-[#5C6B8A] ml-1">({r.leaveType})</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#44537A] whitespace-nowrap">
                        {r.inTime || r.outTime ? (
                          <span>
                            {r.inTime || '--:--'}–{r.outTime || '--:--'}
                          </span>
                        ) : null}
                        {r.punctuality === 'Late' ? (
                          <span className="text-rose-700 ml-1.5">
                            Late {r.lateMinutes > 0 ? `${r.lateMinutes}m` : ''}
                          </span>
                        ) : r.status === 'Present' || r.status === 'Half Day' ? (
                          <span className="text-[#6f9954] ml-1.5">On Time</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#C8102E] font-medium whitespace-nowrap">
                        {r.overtimeHours > 0 ? `+${r.overtimeHours}h` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-[#44537A] max-w-[180px] truncate">
                        {r.remarks || (r.punchSource === 'Biometric Excel' ? 'Face Scanner' : '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Loom Production Shift Output Breakdown */}
        <div className="lg:col-span-5 bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#D8E0EE]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#14204A]">
                Loom Production Output
              </h3>
              <span className="text-xs font-mono text-[#987da5] tabular-nums">
                {loomOutput.totalShiftsLogged} shift{' '}
                {loomOutput.totalShiftsLogged === 1 ? 'log' : 'logs'}
              </span>
            </div>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Synced live from mill shift production logs for {formatMonthKeyLabel(monthKey)}
            </p>
          </div>

          {loomOutput.totalsByUnit.length > 0 && (
            <div className="px-5 py-3 bg-[#F4F6FA] border-b border-[#D8E0EE] flex flex-wrap gap-4 text-xs">
              {loomOutput.totalsByUnit.map((u) => (
                <div key={u.unit} className="font-mono tabular-nums">
                  <span className="font-bold text-[#14204A]">
                    {u.totalQty.toLocaleString('en-IN')} {u.unit}
                  </span>{' '}
                  <span className="text-[#5C6B8A]">
                    (avg {u.avgPerShift}/shift)
                  </span>
                </div>
              ))}
            </div>
          )}

          {loomOutput.logs.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <Factory className="w-6 h-6 text-[#8A96B3] mx-auto" aria-hidden="true" />
              <p className="text-xs font-medium text-[#2D3B63]">
                No loom production logs for {formatMonthKeyLabel(monthKey)}
              </p>
              <p className="text-[11px] text-[#5C6B8A] max-w-xs mx-auto">
                Shift output appears automatically here whenever Loom Floor production is logged under {worker.name}.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[380px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F4F6FA] border-b border-[#D8E0EE] sticky top-0 text-[#44537A]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Date / Shift</th>
                    <th className="py-2.5 px-3 font-semibold">Loom &amp; Quality</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Output</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF7]">
                  {loomOutput.logs.map((l) => (
                    <tr key={l.id} className="hover:bg-[#F4F6FA]/60">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono tabular-nums font-medium text-[#14204A]">
                          {l.logDate}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A]">
                          {l.shift} · {l.matchedRole}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#14204A]">
                          {l.loomNumber} · {l.unit}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] truncate max-w-[160px]">
                          {l.runningQuality || 'Standard Quality'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#987da5] whitespace-nowrap">
                        {l.producedQty.toLocaleString('en-IN')} {l.outputUnit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (!standalonePortal) {
    return content;
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#14204A] flex flex-col">
      {/* Clean 3-Zone Workforce Portal Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#D8E0EE] print:hidden">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <div className="font-display font-bold text-lg text-[#14204A] tracking-[-0.02em] whitespace-nowrap shrink-0">
            Thakur Handloom
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#44537A] truncate">
            <span>Workforce Attendance &amp; Performance Portal</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[#14204A] font-medium">
              {worker.code || worker.name}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSwitchWorker && (
              <button
                type="button"
                onClick={onSwitchWorker}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#14204A] bg-[#F4F6FA] hover:bg-[#E8EEF7] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Switch Worker
              </button>
            )}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#44537A] hover:text-[#14204A] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                {accessMode === 'staff_code_lookup' ? 'Exit Portal' : 'Sign Out'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {content}
      </main>
    </div>
  );
};
