import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ScanFace,
  Upload,
  X,
} from 'lucide-react';
import {
  AttendanceLeaveType,
  AttendancePunctuality,
  AttendanceShift,
  AttendanceStatus,
  AttendanceUpsertItem,
  getLocalIsoDate,
  inferDefaultAttendanceShift,
  MasterRecord,
} from '../types';

interface AttendanceExcelImportModalProps {
  open: boolean;
  workers: MasterRecord[];
  defaultDate: string;
  onClose: () => void;
  onImport: (
    entries: AttendanceUpsertItem[],
    meta: { fileName: string; matchedCount: number; skippedCount: number }
  ) => Promise<void>;
}

interface RawSheetRow {
  rowNumber: number;
  cells: Record<string, unknown>;
}

interface ColumnMapping {
  code: string;
  name: string;
  date: string;
  inTime: string;
  outTime: string;
  shift: string;
  status: string;
  overtime: string;
  remarks: string;
}

interface PunchRules {
  dayShiftStart: string;
  nightShiftStart: string;
  standardShiftHours: number;
  halfDayThresholdHours: number;
  lateGraceMinutes: number;
  autoDetectNightShift: boolean;
}

interface ParsedImportRow {
  rowKey: string;
  rowNumber: number;
  rawCode: string;
  rawName: string;
  matchedWorkerId: string;
  matchedBy: 'code' | 'id_number' | 'name' | 'manual' | 'unmatched';
  attendanceDate: string;
  inTime: string;
  outTime: string;
  workHours: number;
  shift: AttendanceShift;
  status: AttendanceStatus;
  punctuality: AttendancePunctuality;
  lateMinutes: number;
  overtimeHours: number;
  leaveType: AttendanceLeaveType;
  remarks: string;
  error?: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function autoDetectColumn(headers: string[], patterns: string[]): string {
  for (const p of patterns) {
    const exact = headers.find((h) => normalizeHeader(h) === p);
    if (exact) return exact;
  }
  for (const p of patterns) {
    const partial = headers.find((h) => normalizeHeader(h).includes(p));
    if (partial) return partial;
  }
  return '';
}

function parseDateValue(raw: unknown, fallbackDate: string): string {
  if (raw === null || raw === undefined || raw === '') return fallbackDate;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return getLocalIsoDate(raw);
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(raw).trim();
  if (!s) return fallbackDate;

  // YYYY-MM-DD or YYYY/MM/DD (optionally with timestamp)
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/.exec(s);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    // Prefer Indian DD-MM-YYYY unless first <= 12 and second > 12
    const m = second > 12 && first <= 12 ? first : second;
    const d = second > 12 && first <= 12 ? second : first;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD-MMM-YYYY or DD MMM YYYY
  const dMonY = /^(\d{1,2})[\s-/]([a-zA-Z]{3,4})[\s-/](\d{2,4})/.exec(s);
  if (dMonY) {
    const d = Number(dMonY[1]);
    const m = MONTH_MAP[dMonY[2].toLowerCase()];
    let y = Number(dMonY[3]);
    if (y < 100) y += 2000;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

function parseTimeValue(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${String(raw.getHours()).padStart(2, '0')}:${String(raw.getMinutes()).padStart(2, '0')}`;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const frac = raw >= 1 ? raw % 1 : raw;
    if (frac > 0 && frac < 1) {
      const totalMins = Math.round(frac * 24 * 60);
      const hh = Math.floor(totalMins / 60) % 24;
      const mm = totalMins % 60;
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }
  const s = String(raw).trim();
  if (!s || s === '-' || s === '--' || s.toLowerCase() === 'n/a') return '';

  // Match hh:mm[:ss] [AM|PM] anywhere in string (handles biometric "2026-12-04 08:12:00" too)
  const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i.exec(s);
  if (!m) return '';
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const meridiem = (m[3] || '').toLowerCase();
  if (meridiem === 'pm' && hh < 12) hh += 12;
  if (meridiem === 'am' && hh === 12) hh = 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return '';
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function timeToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function computeWorkedHours(inTime: string, outTime: string): number {
  const inMin = timeToMinutes(inTime);
  const outMin = timeToMinutes(outTime);
  if (inMin === null || outMin === null) return 0;
  let diff = outMin - inMin;
  if (diff < 0) diff += 24 * 60; // Night shift crossing midnight
  if (diff > 22 * 60) return 0;
  return Math.round((diff / 60) * 100) / 100;
}

function parseExplicitStatus(raw: unknown): {
  status: AttendanceStatus | null;
  leaveType: AttendanceLeaveType;
} {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return { status: null, leaveType: 'None' };
  if (s === 'p' || s === 'present' || s === 'pr' || s === 'in' || s === 'full' || s === 'fd') {
    return { status: 'Present', leaveType: 'None' };
  }
  if (s === 'hd' || s === 'half' || s === 'half day' || s === 'halfday' || s === '0.5' || s === 'p/2') {
    return { status: 'Half Day', leaveType: 'None' };
  }
  if (s === 'a' || s === 'ab' || s === 'absent' || s === 'abs' || s === 'no punch') {
    return { status: 'Absent', leaveType: 'None' };
  }
  if (s === 'sl' || s.includes('sick')) {
    return { status: 'Leave', leaveType: 'Sick' };
  }
  if (s === 'cl' || s.includes('casual')) {
    return { status: 'Leave', leaveType: 'Casual' };
  }
  if (s === 'pl' || s.includes('paid') || s === 'wo' || s.includes('week off') || s.includes('holiday')) {
    return { status: 'Leave', leaveType: 'Paid' };
  }
  if (s === 'l' || s === 'lv' || s.includes('leave') || s === 'lwp') {
    return { status: 'Leave', leaveType: s === 'lwp' ? 'Unpaid' : 'Casual' };
  }
  return { status: null, leaveType: 'None' };
}

function parseShiftValue(raw: unknown): AttendanceShift | null {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('night') || s === 'n' || s === 'ns' || s === 'shift b' || s === 'b') {
    return 'Night Shift';
  }
  if (s.includes('gen') || s === 'g' || s === 'gs' || s.includes('full')) {
    return 'General';
  }
  if (s.includes('day') || s === 'd' || s === 'ds' || s === 'shift a' || s === 'a') {
    return 'Day Shift';
  }
  return null;
}

export const AttendanceExcelImportModal: React.FC<AttendanceExcelImportModalProps> = ({
  open,
  workers,
  defaultDate,
  onClose,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [workbookRef, setWorkbookRef] = useState<XLSX.WorkBook | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<RawSheetRow[]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    code: '',
    name: '',
    date: '',
    inTime: '',
    outTime: '',
    shift: '',
    status: '',
    overtime: '',
    remarks: '',
  });
  const [rules, setRules] = useState<PunchRules>({
    dayShiftStart: '08:00',
    nightShiftStart: '20:00',
    standardShiftHours: 8,
    halfDayThresholdHours: 4.5,
    lateGraceMinutes: 15,
    autoDetectNightShift: true,
  });
  const [manualWorkerLinks, setManualWorkerLinks] = useState<Record<string, string>>({});
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const workerLookup = useMemo(() => {
    const byCode = new Map<string, MasterRecord>();
    const byIdNum = new Map<string, MasterRecord>();
    const byName = new Map<string, MasterRecord>();
    for (const w of workers) {
      if (w.code.trim()) byCode.set(w.code.trim().toUpperCase(), w);
      if (w.gstOrIdNumber.trim()) byIdNum.set(w.gstOrIdNumber.trim().toUpperCase(), w);
      if (w.name.trim()) byName.set(w.name.trim().toLowerCase(), w);
    }
    return { byCode, byIdNum, byName };
  }, [workers]);

  function loadSheetFromWorkbook(wb: XLSX.WorkBook, sheetName: string) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) return;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
    });

    if (matrix.length === 0) {
      setHeaders([]);
      setRawRows([]);
      setParseError('Selected worksheet is empty.');
      return;
    }

    // Detect header row (face-scanner exports often put 1-4 report title rows above headers)
    let headerIdx = 0;
    let bestScore = -1;
    const headerKeywords = [
      'code',
      'emp',
      'staff',
      'bio',
      'enroll',
      'name',
      'date',
      'punch',
      'in',
      'out',
      'status',
      'shift',
      'ot',
    ];
    for (let i = 0; i < Math.min(matrix.length, 10); i++) {
      const row = matrix[i] || [];
      const nonEmpty = row.map((c) => String(c || '').trim()).filter(Boolean);
      if (nonEmpty.length < 2) continue;
      const score = nonEmpty.reduce((acc, cell) => {
        const norm = normalizeHeader(cell);
        return acc + (headerKeywords.some((k) => norm.includes(k)) ? 2 : 0);
      }, 0);
      if (score > bestScore) {
        bestScore = score;
        headerIdx = i;
      }
    }

    const headerRow = (matrix[headerIdx] || []).map((cell, idx) => {
      const clean = String(cell || '').trim();
      return clean || `Column ${idx + 1}`;
    });

    // Deduplicate identical column headers cleanly
    const seen = new Map<string, number>();
    const uniqueHeaders = headerRow.map((h) => {
      const count = seen.get(h) || 0;
      seen.set(h, count + 1);
      return count === 0 ? h : `${h} (${count + 1})`;
    });

    const parsedRows: RawSheetRow[] = [];
    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const rowArr = matrix[r] || [];
      const hasAnyValue = rowArr.some((v) => String(v ?? '').trim() !== '');
      if (!hasAnyValue) continue;
      const cells: Record<string, unknown> = {};
      uniqueHeaders.forEach((h, cIdx) => {
        cells[h] = rowArr[cIdx] ?? '';
      });
      parsedRows.push({ rowNumber: r + 1, cells });
    }

    setHeaders(uniqueHeaders);
    setRawRows(parsedRows);
    setManualWorkerLinks({});
    setParseError(null);

    setMapping({
      code: autoDetectColumn(uniqueHeaders, [
        'staffcode',
        'empcode',
        'employeecode',
        'empid',
        'employeeid',
        'bioid',
        'biometricid',
        'deviceid',
        'enrollno',
        'userid',
        'code',
      ]),
      name: autoDetectColumn(uniqueHeaders, [
        'employeename',
        'workername',
        'staffname',
        'fullname',
        'name',
      ]),
      date: autoDetectColumn(uniqueHeaders, [
        'attendancedate',
        'punchdate',
        'logdate',
        'date',
      ]),
      inTime: autoDetectColumn(uniqueHeaders, [
        'intime',
        'firstin',
        'punchin',
        'checkin',
        'clockin',
        'in',
      ]),
      outTime: autoDetectColumn(uniqueHeaders, [
        'outtime',
        'lastout',
        'punchout',
        'checkout',
        'clockout',
        'out',
      ]),
      shift: autoDetectColumn(uniqueHeaders, ['shift', 'shiftname', 'millshift']),
      status: autoDetectColumn(uniqueHeaders, [
        'status',
        'attendancestatus',
        'attstatus',
        'presentabsent',
      ]),
      overtime: autoDetectColumn(uniqueHeaders, [
        'overtimehours',
        'othours',
        'overtime',
        'ot',
      ]),
      remarks: autoDetectColumn(uniqueHeaders, ['remarks', 'notes', 'comment', 'device']),
    });
  }

  async function handleFileSelect(file: File) {
    setParseError(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      if (!wb.SheetNames.length) {
        setParseError('No worksheets found in this file.');
        return;
      }
      setFileName(file.name);
      setWorkbookRef(wb);
      setSheetNames(wb.SheetNames);
      setSelectedSheet(wb.SheetNames[0]);
      loadSheetFromWorkbook(wb, wb.SheetNames[0]);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Could not read Excel/CSV file. Please upload a valid .xlsx, .xls, or .csv export.'
      );
    }
  }

  function handleDownloadTemplate() {
    const sampleWorkers = workers.slice(0, 8);
    const rows =
      sampleWorkers.length > 0
        ? sampleWorkers.map((w, i) => ({
            'Staff Code': w.code || `EMP-${String(i + 1).padStart(3, '0')}`,
            'Employee Name': w.name,
            'Attendance Date': defaultDate,
            'In Time': i % 3 === 1 ? '20:05' : i === 2 ? '08:25' : '07:58',
            'Out Time': i % 3 === 1 ? '06:15' : i === 2 ? '16:30' : '18:05',
            Shift: inferDefaultAttendanceShift(w.shiftOrRoute),
            Status: 'Present',
            'OT Hours': i === 0 ? 2 : 0,
            Remarks: 'Face Scanner Punch',
          }))
        : [
            {
              'Staff Code': 'LOM-001',
              'Employee Name': 'Sample Loom Operator',
              'Attendance Date': defaultDate,
              'In Time': '07:58',
              'Out Time': '18:05',
              Shift: 'Day Shift',
              Status: 'Present',
              'OT Hours': 2,
              Remarks: 'Face Scanner Punch',
            },
          ];

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 24 },
      { wch: 16 },
      { wch: 10 },
      { wch: 10 },
      { wch: 13 },
      { wch: 12 },
      { wch: 10 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Face_Scanner_Attendance');
    XLSX.writeFile(wb, `Thakur_Handloom_FaceScanner_Template_${defaultDate}.xlsx`);
  }

  const parsedRows: ParsedImportRow[] = useMemo(() => {
    const dayStartMin = timeToMinutes(rules.dayShiftStart) ?? 8 * 60;
    const nightStartMin = timeToMinutes(rules.nightShiftStart) ?? 20 * 60;

    return rawRows.map((row) => {
      const rowKey = `r-${row.rowNumber}`;
      const rawCode = mapping.code ? String(row.cells[mapping.code] ?? '').trim() : '';
      const rawName = mapping.name ? String(row.cells[mapping.name] ?? '').trim() : '';

      let matchedWorker: MasterRecord | undefined;
      let matchedBy: ParsedImportRow['matchedBy'] = 'unmatched';

      const manualId = manualWorkerLinks[rowKey];
      if (manualId) {
        matchedWorker = workers.find((w) => w.id === manualId);
        if (matchedWorker) matchedBy = 'manual';
      }
      if (!matchedWorker && rawCode) {
        const up = rawCode.toUpperCase();
        matchedWorker = workerLookup.byCode.get(up);
        if (matchedWorker) {
          matchedBy = 'code';
        } else {
          matchedWorker = workerLookup.byIdNum.get(up);
          if (matchedWorker) matchedBy = 'id_number';
        }
      }
      if (!matchedWorker && rawName) {
        matchedWorker = workerLookup.byName.get(rawName.toLowerCase());
        if (matchedWorker) matchedBy = 'name';
      }

      const attendanceDate = parseDateValue(
        mapping.date ? row.cells[mapping.date] : defaultDate,
        defaultDate
      );
      const inTime = mapping.inTime ? parseTimeValue(row.cells[mapping.inTime]) : '';
      const outTime = mapping.outTime ? parseTimeValue(row.cells[mapping.outTime]) : '';
      const workHours = computeWorkedHours(inTime, outTime);

      const explicitShift = mapping.shift ? parseShiftValue(row.cells[mapping.shift]) : null;
      const inMin = timeToMinutes(inTime);
      let shift: AttendanceShift =
        explicitShift ||
        (matchedWorker ? inferDefaultAttendanceShift(matchedWorker.shiftOrRoute) : 'Day Shift');

      if (!explicitShift && rules.autoDetectNightShift && inMin !== null && inMin >= 17 * 60) {
        shift = 'Night Shift';
      }

      const explicitStatusObj = mapping.status
        ? parseExplicitStatus(row.cells[mapping.status])
        : { status: null, leaveType: 'None' as AttendanceLeaveType };

      let status: AttendanceStatus = explicitStatusObj.status || 'Absent';
      const leaveType: AttendanceLeaveType = explicitStatusObj.leaveType;

      if (!explicitStatusObj.status) {
        if (inTime || outTime) {
          if (workHours > 0 && workHours < rules.halfDayThresholdHours) {
            status = 'Half Day';
          } else {
            status = 'Present';
          }
        } else {
          status = 'Absent';
        }
      }

      // Auto-compute punctuality from punch-in time vs shift start
      let punctuality: AttendancePunctuality = 'On Time';
      let lateMinutes = 0;
      if ((status === 'Present' || status === 'Half Day') && inMin !== null) {
        const expectedStart = shift === 'Night Shift' ? nightStartMin : dayStartMin;
        const diffLate = inMin - expectedStart;
        if (diffLate > rules.lateGraceMinutes && diffLate < 8 * 60) {
          punctuality = 'Late';
          lateMinutes = diffLate;
        }
      }

      // Overtime: honor explicit column first, else compute from worked hours above standard shift
      let overtimeHours = 0;
      const rawOt = mapping.overtime ? row.cells[mapping.overtime] : '';
      if (rawOt !== '' && rawOt !== null && rawOt !== undefined) {
        const otNum = Number(String(rawOt).replace(/[^\d.]/g, ''));
        if (Number.isFinite(otNum) && otNum > 0) {
          overtimeHours = Math.min(16, Math.round(otNum * 100) / 100);
        }
      } else if (
        (status === 'Present' || status === 'Half Day') &&
        workHours > rules.standardShiftHours + 0.25
      ) {
        overtimeHours =
          Math.round(Math.min(16, workHours - rules.standardShiftHours) * 4) / 4;
      }

      const remarks = mapping.remarks ? String(row.cells[mapping.remarks] ?? '').trim() : '';

      let error: string | undefined;
      if (!attendanceDate) error = 'Invalid date';
      else if (!matchedWorker) error = 'Worker not matched';

      return {
        rowKey,
        rowNumber: row.rowNumber,
        rawCode,
        rawName,
        matchedWorkerId: matchedWorker?.id || '',
        matchedBy,
        attendanceDate,
        inTime,
        outTime,
        workHours,
        shift,
        status,
        punctuality,
        lateMinutes,
        overtimeHours,
        leaveType,
        remarks,
        error,
      };
    });
  }, [rawRows, mapping, rules, manualWorkerLinks, workers, workerLookup, defaultDate]);

  const stats = useMemo(() => {
    const matched = parsedRows.filter((r) => !r.error && r.matchedWorkerId);
    const unmatched = parsedRows.filter((r) => Boolean(r.error || !r.matchedWorkerId));
    const present = matched.filter((r) => r.status === 'Present').length;
    const halfDay = matched.filter((r) => r.status === 'Half Day').length;
    const late = matched.filter((r) => r.punctuality === 'Late').length;
    const totalOt =
      Math.round(matched.reduce((acc, r) => acc + r.overtimeHours, 0) * 100) / 100;
    return { matched, unmatched, present, halfDay, late, totalOt };
  }, [parsedRows]);

  async function handleCommitImport() {
    if (stats.matched.length === 0) return;
    setImporting(true);
    try {
      const payload: AttendanceUpsertItem[] = stats.matched.map((r) => ({
        workerId: r.matchedWorkerId,
        attendanceDate: r.attendanceDate,
        shift: r.shift,
        status: r.status,
        punctuality: r.punctuality,
        lateMinutes: r.lateMinutes,
        overtimeHours: r.overtimeHours,
        inTime: r.inTime,
        outTime: r.outTime,
        workHours: r.workHours,
        punchSource: 'Biometric Excel',
        leaveType: r.leaveType,
        remarks: r.remarks || 'Imported from Face Scanner Excel',
      }));
      await onImport(payload, {
        fileName: fileName || 'face_scanner_attendance.xlsx',
        matchedCount: stats.matched.length,
        skippedCount: stats.unmatched.length,
      });
      onClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to import attendance rows.');
    } finally {
      setImporting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B2A5E]/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-import-title"
    >
      <div className="bg-white border border-[#D8E0EE] rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#5C6B8A] flex items-center gap-1.5">
              <ScanFace className="w-3.5 h-3.5 text-[#C8102E]" aria-hidden="true" />
              <span>Face Scanner / Biometric Punch Import</span>
              <span aria-hidden="true">·</span>
              <span>Excel (.xlsx / .xls) &amp; CSV</span>
            </p>
            <h2
              id="biometric-import-title"
              className="font-display text-xl font-bold text-[#14204A] tracking-[-0.02em] mt-0.5"
            >
              Import Biometric Attendance Sheet
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#14204A] bg-[#F4F6FA] hover:bg-[#E8EEF7] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#6f9954]" aria-hidden="true" />
              Download Template
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close biometric import modal"
              className="p-2 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#F4F6FA] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#F4F6FA]">
          {/* Upload Dropzone */}
          <div className="bg-white border border-dashed border-[#C8102E]/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#C8102E]/10 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5 text-[#C8102E]" aria-hidden="true" />
              </div>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[#14204A]">
                  {fileName
                    ? `Loaded: ${fileName} (${rawRows.length} rows)`
                    : 'Upload Face Scanner Punch Export (.xlsx, .xls, or .csv)'}
                </p>
                <p className="text-xs text-[#44537A]">
                  Works with eSSL, ZKTeco, Hikvision, Realtime, and custom Excel logs. Matches Staff Code, Employee/Bio ID, or Full Name automatically.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {sheetNames.length > 1 && (
                <select
                  value={selectedSheet}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSelectedSheet(next);
                    if (workbookRef) loadSheetFromWorkbook(workbookRef, next);
                  }}
                  aria-label="Select Excel worksheet"
                  className="px-3 py-2 text-xs rounded-lg border border-[#D8E0EE] bg-white text-[#14204A]"
                >
                  {sheetNames.map((sn) => (
                    <option key={sn} value={sn}>
                      Sheet: {sn}
                    </option>
                  ))}
                </select>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileSelect(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C8102E] hover:bg-[#ad7642] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {fileName ? 'Choose Another File' : 'Select Excel File'}
              </button>
            </div>
          </div>

          {parseError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{parseError}</span>
            </div>
          )}

          {headers.length > 0 && (
            <>
              {/* Column Mapping & Shift Rules */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 bg-white border border-[#D8E0EE] rounded-xl p-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-sm font-bold text-[#14204A]">
                      Column Mapping
                    </h3>
                    <span className="text-xs text-[#5C6B8A]">
                      Auto-detected from header row
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        ['code', 'Staff / Bio Code'],
                        ['name', 'Employee Name'],
                        ['date', 'Punch Date'],
                        ['inTime', 'In Time / Punch In'],
                        ['outTime', 'Out Time / Punch Out'],
                        ['shift', 'Shift (Optional)'],
                        ['status', 'Status (Optional)'],
                        ['overtime', 'OT Hrs (Optional)'],
                        ['remarks', 'Remarks (Optional)'],
                      ] as Array<[keyof ColumnMapping, string]>
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                          {label}
                        </label>
                        <select
                          value={mapping[key]}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                        >
                          <option value="">-- Not mapped --</option>
                          {headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white border border-[#D8E0EE] rounded-xl p-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-sm font-bold text-[#14204A]">
                      Shift &amp; Punch Rules
                    </h3>
                    <span className="text-xs text-[#5C6B8A]">
                      Auto Late &amp; OT calculation
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                        Day Shift Start
                      </label>
                      <input
                        type="time"
                        value={rules.dayShiftStart}
                        onChange={(e) =>
                          setRules((p) => ({ ...p, dayShiftStart: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#D8E0EE]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                        Night Shift Start
                      </label>
                      <input
                        type="time"
                        value={rules.nightShiftStart}
                        onChange={(e) =>
                          setRules((p) => ({ ...p, nightShiftStart: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#D8E0EE]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                        Standard Shift (hrs)
                      </label>
                      <input
                        type="number"
                        min={4}
                        max={14}
                        step={0.5}
                        value={rules.standardShiftHours}
                        onChange={(e) =>
                          setRules((p) => ({
                            ...p,
                            standardShiftHours: Math.max(4, Number(e.target.value) || 8),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#D8E0EE]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                        Late Grace (mins)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        value={rules.lateGraceMinutes}
                        onChange={(e) =>
                          setRules((p) => ({
                            ...p,
                            lateGraceMinutes: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#D8E0EE]"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#2D3B63] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rules.autoDetectNightShift}
                      onChange={(e) =>
                        setRules((p) => ({
                          ...p,
                          autoDetectNightShift: e.target.checked,
                        }))
                      }
                      className="rounded border-[#D8E0EE] accent-[#C8102E]"
                    />
                    <span>Auto-assign Night Shift when Punch-In is after 17:00</span>
                  </label>
                </div>
              </div>

              {/* Preview Summary Bar */}
              <div className="bg-white border border-[#D8E0EE] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-[#44537A]">
                  <span className="font-semibold text-[#6f9954] font-mono tabular-nums">
                    {stats.matched.length} Matched
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold font-mono tabular-nums ${
                      stats.unmatched.length > 0 ? 'text-rose-700' : 'text-[#5C6B8A]'
                    }`}
                  >
                    {stats.unmatched.length} Unmatched
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {stats.present} Present / {stats.halfDay} Half Day
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{stats.late} Late</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#C8102E] font-semibold">
                    {stats.totalOt}h OT
                  </span>
                </div>
                <span className="text-[11px] text-[#5C6B8A]">
                  Unmatched rows can be linked manually below before importing
                </span>
              </div>

              {/* Preview Table */}
              <div className="bg-white border border-[#D8E0EE] rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-[300px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F4F6FA] border-b border-[#D8E0EE] sticky top-0 z-10 text-[#44537A]">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Row</th>
                        <th className="py-2.5 px-3 font-semibold">Excel Code / Name</th>
                        <th className="py-2.5 px-3 font-semibold">Matched Workforce</th>
                        <th className="py-2.5 px-3 font-semibold">Date</th>
                        <th className="py-2.5 px-3 font-semibold">Punch In – Out</th>
                        <th className="py-2.5 px-3 font-semibold">Shift</th>
                        <th className="py-2.5 px-3 font-semibold">Status &amp; Punctuality</th>
                        <th className="py-2.5 px-3 font-semibold text-right">OT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EEF7]">
                      {parsedRows.slice(0, 150).map((r) => {
                        const matchedObj = workers.find((w) => w.id === r.matchedWorkerId);
                        return (
                          <tr
                            key={r.rowKey}
                            className={
                              r.error ? 'bg-rose-50/40' : 'hover:bg-[#F4F6FA]/60'
                            }
                          >
                            <td className="py-2 px-3 font-mono text-[#5C6B8A] tabular-nums">
                              {r.rowNumber}
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-medium text-[#14204A]">
                                {r.rawName || '—'}
                              </div>
                              <div className="text-[11px] font-mono text-[#5C6B8A]">
                                {r.rawCode || 'No code'}
                              </div>
                            </td>
                            <td className="py-2 px-3 min-w-[200px]">
                              {matchedObj ? (
                                <div className="flex items-center gap-1.5">
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-[#6f9954] shrink-0"
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-[#14204A] truncate">
                                      {matchedObj.name}
                                    </div>
                                    <div className="text-[11px] text-[#5C6B8A] font-mono">
                                      {matchedObj.code} · {matchedObj.category}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <select
                                  value={manualWorkerLinks[r.rowKey] || ''}
                                  onChange={(e) =>
                                    setManualWorkerLinks((prev) => ({
                                      ...prev,
                                      [r.rowKey]: e.target.value,
                                    }))
                                  }
                                  className="w-full px-2 py-1 text-xs rounded border border-rose-300 bg-white text-[#14204A]"
                                >
                                  <option value="">Link worker manually...</option>
                                  {workers.map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.name} ({w.code || w.category})
                                    </option>
                                  ))}
                                </select>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-[#14204A]">
                              {r.attendanceDate || (
                                <span className="text-rose-700">Invalid</span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-[#2D3B63]">
                              {r.inTime || r.outTime
                                ? `${r.inTime || '--:--'} – ${r.outTime || '--:--'}${
                                    r.workHours > 0 ? ` (${r.workHours}h)` : ''
                                  }`
                                : '—'}
                            </td>
                            <td className="py-2 px-3 text-[#2D3B63]">{r.shift}</td>
                            <td className="py-2 px-3">
                              <span
                                className={`font-semibold ${
                                  r.status === 'Present'
                                    ? 'text-[#6f9954]'
                                    : r.status === 'Half Day'
                                    ? 'text-[#C8102E]'
                                    : r.status === 'Leave'
                                    ? 'text-[#987da5]'
                                    : 'text-rose-700'
                                }`}
                              >
                                {r.status}
                              </span>
                              {r.punctuality === 'Late' && (
                                <span className="text-rose-700 ml-1.5 font-mono tabular-nums">
                                  · Late {r.lateMinutes}m
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-[#C8102E] font-medium">
                              {r.overtimeHours > 0 ? `+${r.overtimeHours}h` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {parsedRows.length > 150 && (
                  <div className="px-4 py-2 bg-[#F4F6FA] border-t border-[#D8E0EE] text-[11px] text-[#5C6B8A]">
                    Showing first 150 of {parsedRows.length} rows in preview. All {stats.matched.length} matched rows will be imported.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#D8E0EE] bg-white flex items-center justify-between gap-3">
          <p className="text-xs text-[#44537A]">
            Imported records update existing entries for the same worker &amp; date automatically.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#44537A] hover:text-[#14204A] border border-[#D8E0EE] rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || stats.matched.length === 0}
              onClick={handleCommitImport}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C8102E] hover:bg-[#ad7642] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <ScanFace className="w-3.5 h-3.5" aria-hidden="true" />
              {importing
                ? 'Importing Punch Logs...'
                : `Import ${stats.matched.length} Attendance ${
                    stats.matched.length === 1 ? 'Record' : 'Records'
                  }`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
