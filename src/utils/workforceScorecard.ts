import crypto from 'crypto';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { attendanceRecords, loomProductionLogs, masters } from '../db/schema.ts';
import {
  computeAttendanceMonthSummary,
  computeWorkerLoomOutput,
  getMonthKeyFromDate,
  isWorkforceMasterCategory,
  type AttendanceLeaveType,
  type AttendancePunctuality,
  type AttendancePunchSource,
  type AttendanceRecord,
  type AttendanceShift,
  type AttendanceStatus,
  type WorkforcePortalScorecardPayload,
  type WorkforceProfileSummary,
} from '../types.ts';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;

const WEAK_PIN_SEQUENCES = new Set([
  '0000',
  '1111',
  '2222',
  '3333',
  '4444',
  '5555',
  '6666',
  '7777',
  '8888',
  '9999',
  '1234',
  '4321',
  '0123',
  '12345',
  '123456',
  '654321',
  '000000',
  '111111',
]);

export function validateAttendancePinStrength(rawPin: string): string | null {
  const clean = rawPin.trim();
  if (!/^\d{4,6}$/.test(clean)) {
    return 'Attendance PIN must be 4 to 6 numeric digits.';
  }
  if (WEAK_PIN_SEQUENCES.has(clean) || /^(\d)\1+$/.test(clean)) {
    return 'Choose a stronger Attendance PIN (avoid repeated or sequential digits like 1234 or 0000).';
  }
  return null;
}

export function hashAttendancePin(rawPin: string): string {
  const clean = rawPin.trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(clean, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P })
    .toString('hex');
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyAttendancePinHash(rawPin: string, storedHash: string): boolean {
  const clean = rawPin.trim();
  if (!clean || !storedHash) return false;
  try {
    // Modern versioned format: scrypt$N$r$p$salt$derivedHex
    if (storedHash.startsWith('scrypt$')) {
      const parts = storedHash.split('$');
      if (parts.length !== 6) return false;
      const n = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      const salt = parts[4];
      const expectedHex = parts[5];
      if (!salt || !expectedHex || !Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p)) {
        return false;
      }
      const derived = crypto.scryptSync(clean, salt, SCRYPT_KEYLEN, { N: n, r, p });
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    }

    // Legacy format: salt:derivedHex
    if (!storedHash.includes(':')) return false;
    const [salt, expectedHex] = storedHash.split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(clean, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyPhoneLast4(submittedDigits: string, rawPhone: string): boolean {
  const cleanSubmitted = submittedDigits.replace(/\D/g, '');
  const phoneDigits = (rawPhone || '').replace(/\D/g, '');
  if (cleanSubmitted.length !== 4 || phoneDigits.length < 4) return false;
  const last4 = phoneDigits.slice(-4);
  const a = Buffer.from(cleanSubmitted, 'utf8');
  const b = Buffer.from(last4, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sanitizeMasterRow<T extends { attendancePinHash?: string }>(
  row: T
): Omit<T, 'attendancePinHash'> {
  const { attendancePinHash: _hidden, ...safe } = row;
  return safe;
}

export function normalizeAttendanceRow(
  row: typeof attendanceRecords.$inferSelect
): AttendanceRecord {
  return {
    id: row.id,
    workerId: row.workerId,
    workerCode: row.workerCode,
    workerName: row.workerName,
    workerCategory: row.workerCategory,
    department: row.department,
    designation: row.designation,
    attendanceDate: row.attendanceDate,
    monthKey: row.monthKey,
    shift: (row.shift as AttendanceShift) || 'Day Shift',
    status: (row.status as AttendanceStatus) || 'Present',
    punctuality: (row.punctuality as AttendancePunctuality) || 'On Time',
    lateMinutes: Number(row.lateMinutes) || 0,
    overtimeHours: Number(row.overtimeHours) || 0,
    inTime: row.inTime || '',
    outTime: row.outTime || '',
    workHours: Number(row.workHours) || 0,
    punchSource: (row.punchSource as AttendancePunchSource) || 'Manual',
    leaveType: (row.leaveType as AttendanceLeaveType) || 'None',
    remarks: row.remarks || '',
    markedByUid: row.markedByUid || '',
    markedByName: row.markedByName || '',
    markedByEmail: row.markedByEmail || '',
    ownerUid: row.ownerUid || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function buildWorkforceScorecard(params: {
  workerRow: typeof masters.$inferSelect;
  requestedMonthKey?: string;
  accessMode: 'gmail_portal' | 'staff_code_lookup' | 'staff_erp';
  includeEmail?: boolean;
}): Promise<WorkforcePortalScorecardPayload> {
  const { workerRow, accessMode, includeEmail = false } = params;
  const monthKey =
    params.requestedMonthKey && /^\d{4}-\d{2}$/.test(params.requestedMonthKey.trim())
      ? params.requestedMonthKey.trim()
      : getMonthKeyFromDate();

  const [allWorkerAttendanceRows, allLoomLogs] = await Promise.all([
    db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.workerId, workerRow.id))
      .orderBy(desc(attendanceRecords.attendanceDate)),
    db
      .select({
        id: loomProductionLogs.id,
        logDate: loomProductionLogs.logDate,
        shift: loomProductionLogs.shift,
        unit: loomProductionLogs.unit,
        loomNumber: loomProductionLogs.loomNumber,
        runningQuality: loomProductionLogs.runningQuality,
        operatorName: loomProductionLogs.operatorName,
        supervisorName: loomProductionLogs.supervisorName,
        producedQty: loomProductionLogs.producedQty,
        outputUnit: loomProductionLogs.outputUnit,
        efficiencyNote: loomProductionLogs.efficiencyNote,
      })
      .from(loomProductionLogs),
  ]);

  const normalizedAll = allWorkerAttendanceRows.map(normalizeAttendanceRow);
  const monthSet = new Set<string>([monthKey, getMonthKeyFromDate()]);
  for (const r of normalizedAll) {
    if (r.monthKey) monthSet.add(r.monthKey);
  }
  const workerLower = workerRow.name.trim().toLowerCase();
  for (const l of allLoomLogs) {
    if (
      l.logDate &&
      l.logDate.length >= 7 &&
      (l.operatorName.trim().toLowerCase() === workerLower ||
        l.supervisorName.trim().toLowerCase() === workerLower)
    ) {
      monthSet.add(l.logDate.slice(0, 7));
    }
  }

  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  const monthRecords = normalizedAll
    .filter((r) => r.monthKey === monthKey)
    .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));

  const summary = computeAttendanceMonthSummary(monthRecords, monthKey);
  const loomOutput = computeWorkerLoomOutput(workerRow.name, monthKey, allLoomLogs);

  const worker: WorkforceProfileSummary = {
    id: workerRow.id,
    code: workerRow.code,
    name: workerRow.name,
    category: workerRow.category,
    department: workerRow.department,
    designation: workerRow.designation,
    shiftOrRoute: workerRow.shiftOrRoute,
    status: workerRow.status,
    ...(includeEmail
      ? {
          portalEmail: workerRow.portalEmail || workerRow.email || '',
          attendancePinSet: Boolean(workerRow.attendancePinSet),
        }
      : {}),
  };

  return {
    worker,
    monthKey,
    availableMonths,
    summary,
    records: monthRecords,
    loomOutput,
    accessMode,
  };
}

export async function findWorkforceMasterByEmail(
  cleanEmail: string
): Promise<typeof masters.$inferSelect | null> {
  if (!cleanEmail) return null;
  const allRows = await db.select().from(masters);
  const matches = allRows.filter((row) => {
    if (!isWorkforceMasterCategory(row.category)) return false;
    const pEmail = (row.portalEmail || '').trim().toLowerCase();
    const rEmail = (row.email || '').trim().toLowerCase();
    return pEmail === cleanEmail || rEmail === cleanEmail;
  });
  if (matches.length === 0) return null;
  const active = matches.find((m) => m.status === 'Active');
  return active || matches[0];
}
