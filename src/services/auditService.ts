import * as XLSX from 'xlsx';
import { apiRequest, emitDbChange, subscribeDbTopic, type Unsubscribe } from './dbClient';
import {
  formatAuditNumber,
  getAuditActionLabel,
  getRoleLabel,
  type AuditAction,
  type AuditChainIntegrityReport,
  type AuditFieldChange,
  type AuditIntegrityIssue,
  type AuditLogEntry,
  type AuditSeverity,
  type RecordAuditInput,
  type UserProfile,
  type UserRole,
} from '../types';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export interface AuditActorContext {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
}

function clampString(val: unknown, maxLen: number): string {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  return str.length > maxLen ? `${str.slice(0, maxLen - 3)}...` : str;
}

function formatDiffScalar(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '—';
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return '—';
    const primitive = val.every(
      (v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
    );
    if (primitive) {
      return clampString(val.join(', '), 220);
    }
    return `${val.length} item(s)`;
  }
  if (typeof val === 'object') {
    try {
      return clampString(JSON.stringify(val), 220);
    } catch {
      return '[Object]';
    }
  }
  return clampString(val, 220);
}

export interface DiffFieldSpec<T> {
  label: string;
  get: (record: T) => unknown;
}

/**
 * Computes a bounded structured before/after diff array (max 25 entries)
 * suitable for storing inside an immutable PostgreSQL AuditLog entry.
 */
export function computeFieldChanges<T>(
  before: T,
  after: T,
  specs: DiffFieldSpec<T>[]
): AuditFieldChange[] {
  const changes: AuditFieldChange[] = [];
  for (const spec of specs) {
    if (changes.length >= 25) break;
    const prevVal = formatDiffScalar(spec.get(before));
    const nextVal = formatDiffScalar(spec.get(after));
    if (prevVal !== nextVal) {
      changes.push({
        field: clampString(spec.label, 80),
        before: clampString(prevVal, 220),
        after: clampString(nextVal, 220),
      });
    }
  }
  return changes;
}

export function normalizeAuditChanges(changes?: AuditFieldChange[]): AuditFieldChange[] {
  if (!Array.isArray(changes) || changes.length === 0) return [];
  return changes.slice(0, 25).map((c) => ({
    field: clampString(c.field || 'Field', 80),
    before: clampString(c.before ?? '—', 220),
    after: clampString(c.after ?? '—', 220),
  }));
}

interface HashableAuditPayload {
  id: string;
  auditNumber: string;
  seqNumber: number;
  module: string;
  action: string;
  severity: string;
  entityType: string;
  entityId: string;
  entityRef: string;
  summary: string;
  reason: string;
  changes: AuditFieldChange[];
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  prevHash: string;
  createdAtIso: string;
}

function buildCanonicalAuditString(p: HashableAuditPayload): string {
  const normalizedChanges = (p.changes || []).map((c) => ({
    field: String(c.field ?? ''),
    before: String(c.before ?? ''),
    after: String(c.after ?? ''),
  }));
  return JSON.stringify([
    p.id,
    p.auditNumber,
    p.seqNumber,
    p.module,
    p.action,
    p.severity,
    p.entityType,
    p.entityId,
    p.entityRef,
    p.summary,
    p.reason,
    normalizedChanges,
    p.actorUid,
    p.actorName,
    p.actorEmail,
    p.actorRole,
    p.prevHash,
    p.createdAtIso,
  ]);
}

/**
 * Computes a 64-char lowercase hex SHA-256 hash using Web Crypto.
 */
export async function computeAuditEntryHash(
  payload: HashableAuditPayload
): Promise<string> {
  const canonical = buildCanonicalAuditString(payload);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = Array.from(new Uint8Array(digest));
  return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function defaultSeverityForAction(action: AuditAction): AuditSeverity {
  if (action === 'DELETE' || action === 'TOTP_RESET') return 'critical';
  if (action === 'ROLE_CHANGE' || action === 'STATUS_CHANGE' || action === 'EXPORT') {
    return 'warning';
  }
  return 'info';
}

/**
 * Records an immutable SHA-256 hash-chained audit entry in PostgreSQL via the Express API.
 */
export async function recordAuditEvent(
  actor: AuditActorContext | UserProfile | null | undefined,
  input: RecordAuditInput
): Promise<AuditLogEntry | null> {
  if (!actor || !actor.uid || !actor.email) return null;

  const severity: AuditSeverity = input.severity || defaultSeverityForAction(input.action);
  const payload = {
    module: input.module,
    action: input.action,
    severity,
    entityType: clampString(input.entityType || 'Record', 60),
    entityId: clampString(input.entityId || '', 128),
    entityRef: clampString(input.entityRef || '', 120),
    summary: clampString(input.summary || `${input.action} ${input.entityType || 'Record'}`, 320),
    reason: clampString(input.reason || '', 400),
    changes: normalizeAuditChanges(input.changes),
  };

  try {
    const createdEntry = await apiRequest<AuditLogEntry>('/audit/record', {
      method: 'POST',
      body: payload,
    });
    emitDbChange(['auditLogs']);
    return createdEntry;
  } catch (err) {
    console.warn('Audit log write skipped:', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Super Admin ONLY subscription to PostgreSQL audit_logs ordered newest-first.
 * Non-Super Admin callers immediately receive an empty no-op unsubscribe.
 */
export function subscribeAuditLogs(
  role: UserRole | undefined,
  onData: (entries: AuditLogEntry[]) => void,
  onError?: (err: Error) => void,
  maxRows = 1000
): Unsubscribe {
  if (role !== 'super_admin') {
    onData([]);
    return () => {};
  }

  const clampedLimit = Math.max(1, Math.min(2000, maxRows));

  return subscribeDbTopic<AuditLogEntry[]>(
    ['auditLogs'],
    async () => {
      const rawRows = await apiRequest<Partial<AuditLogEntry>[]>(
        `/collections/auditLogs?limit=${clampedLimit}`
      );
      return rawRows.map((raw) => ({
        id: raw.id || '',
        auditNumber: raw.auditNumber || formatAuditNumber(raw.seqNumber || 1),
        seqNumber: typeof raw.seqNumber === 'number' ? raw.seqNumber : 0,
        module: raw.module || 'Audit & Compliance',
        action: raw.action || 'UPDATE',
        severity: raw.severity || 'info',
        entityType: raw.entityType || 'Record',
        entityId: raw.entityId || '',
        entityRef: raw.entityRef || '',
        summary: raw.summary || '',
        reason: raw.reason || '',
        changes: Array.isArray(raw.changes) ? raw.changes : [],
        actorUid: raw.actorUid || '',
        actorName: raw.actorName || 'Unknown',
        actorEmail: raw.actorEmail || '',
        actorRole: raw.actorRole || 'client',
        prevHash: raw.prevHash || GENESIS_AUDIT_HASH,
        entryHash: raw.entryHash || '',
        createdAtIso: raw.createdAtIso || '',
        createdAt: raw.createdAt,
      }));
    },
    onData,
    onError
  );
}

/**
 * Re-computes SHA-256 hashes across every audit record in ascending sequence order
 * and validates monotonic sequence numbers and prevHash -> entryHash continuity.
 */
export async function verifyAuditChainIntegrity(
  entries: AuditLogEntry[]
): Promise<AuditChainIntegrityReport> {
  const checkedAtIso = new Date().toISOString();
  if (!entries.length) {
    return {
      status: 'empty',
      verifiedCount: 0,
      totalCount: 0,
      firstAuditNumber: '—',
      lastAuditNumber: '—',
      checkedAtIso,
      issues: [],
    };
  }

  const sorted = [...entries].sort((a, b) => a.seqNumber - b.seqNumber);
  const issues: AuditIntegrityIssue[] = [];
  let verifiedCount = 0;

  let expectedPrevHash: string | null =
    sorted[0].seqNumber === 1 ? GENESIS_AUDIT_HASH : sorted[0].prevHash;

  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i];
    let entryValid = true;

    if (i > 0) {
      const prev = sorted[i - 1];
      if (entry.seqNumber !== prev.seqNumber + 1) {
        entryValid = false;
        issues.push({
          auditNumber: entry.auditNumber,
          seqNumber: entry.seqNumber,
          message: `Sequence gap detected between ${prev.auditNumber} (#${prev.seqNumber}) and ${entry.auditNumber} (#${entry.seqNumber}).`,
        });
      }
      if (entry.prevHash !== prev.entryHash) {
        entryValid = false;
        issues.push({
          auditNumber: entry.auditNumber,
          seqNumber: entry.seqNumber,
          message: `Broken hash link: prevHash does not match ${prev.auditNumber}'s entryHash.`,
        });
      }
    } else if (expectedPrevHash !== null && entry.prevHash !== expectedPrevHash) {
      entryValid = false;
      issues.push({
        auditNumber: entry.auditNumber,
        seqNumber: entry.seqNumber,
        message: 'Genesis entry does not reference the zero genesis hash.',
      });
    }

    const recomputed = await computeAuditEntryHash({
      id: entry.id,
      auditNumber: entry.auditNumber,
      seqNumber: entry.seqNumber,
      module: entry.module,
      action: entry.action,
      severity: entry.severity,
      entityType: entry.entityType,
      entityId: entry.entityId,
      entityRef: entry.entityRef,
      summary: entry.summary,
      reason: entry.reason,
      changes: entry.changes || [],
      actorUid: entry.actorUid,
      actorName: entry.actorName,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      prevHash: entry.prevHash,
      createdAtIso: entry.createdAtIso,
    });

    if (recomputed !== entry.entryHash) {
      entryValid = false;
      issues.push({
        auditNumber: entry.auditNumber,
        seqNumber: entry.seqNumber,
        message: 'SHA-256 content hash mismatch (record fields altered after write).',
      });
    }

    if (entryValid) {
      verifiedCount += 1;
    }
    expectedPrevHash = entry.entryHash;
  }

  return {
    status: issues.length === 0 ? 'verified' : 'tampered',
    verifiedCount,
    totalCount: sorted.length,
    firstAuditNumber: sorted[0].auditNumber,
    lastAuditNumber: sorted[sorted.length - 1].auditNumber,
    checkedAtIso,
    issues,
  };
}

/**
 * Neutralizes spreadsheet formula injection (CSV / Excel cells starting with =, +, -, @, tab, CR).
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function formatChangesInline(changes: AuditFieldChange[]): string {
  if (!changes || changes.length === 0) return '';
  return changes.map((c) => `${c.field}: "${c.before}" -> "${c.after}"`).join(' | ');
}

function formatTimestampLocal(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function exportAuditLogsExcel(
  entries: AuditLogEntry[],
  meta: {
    scopeSummary: string;
    exportedBy: string;
    integrityReport: AuditChainIntegrityReport | null;
  }
): string {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['THAKUR HANDLOOM — STATUTORY AUDIT TRAIL EXPORT'],
    ['Generated At (UTC)', new Date().toISOString()],
    ['Exported By', sanitizeSpreadsheetCell(meta.exportedBy)],
    ['Filter Scope', sanitizeSpreadsheetCell(meta.scopeSummary)],
    ['Total Entries Exported', entries.length],
    [
      'SHA-256 Hash-Chain Status',
      meta.integrityReport
        ? meta.integrityReport.status === 'verified'
          ? `VERIFIED (${meta.integrityReport.verifiedCount}/${meta.integrityReport.totalCount} intact)`
          : meta.integrityReport.status === 'empty'
            ? 'NO ENTRIES'
            : `ALERT (${meta.integrityReport.issues.length} issue(s) found)`
        : 'Not Run Before Export',
    ],
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 28 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Audit Summary');

  const ledgerRows = entries.map((e) => ({
    'Audit #': sanitizeSpreadsheetCell(e.auditNumber),
    Seq: e.seqNumber,
    'Timestamp (IST/Local)': sanitizeSpreadsheetCell(formatTimestampLocal(e.createdAtIso)),
    'Timestamp (UTC ISO)': sanitizeSpreadsheetCell(e.createdAtIso),
    Module: sanitizeSpreadsheetCell(e.module),
    Action: sanitizeSpreadsheetCell(getAuditActionLabel(e.action)),
    Severity: sanitizeSpreadsheetCell(e.severity.toUpperCase()),
    'Entity Type': sanitizeSpreadsheetCell(e.entityType),
    'Entity Reference': sanitizeSpreadsheetCell(e.entityRef || e.entityId || '—'),
    Summary: sanitizeSpreadsheetCell(e.summary),
    'Before -> After Changes': sanitizeSpreadsheetCell(formatChangesInline(e.changes)),
    'Compliance Reason': sanitizeSpreadsheetCell(e.reason || ''),
    'Actor Name': sanitizeSpreadsheetCell(e.actorName),
    'Actor Email': sanitizeSpreadsheetCell(e.actorEmail),
    'Actor Role': sanitizeSpreadsheetCell(getRoleLabel(e.actorRole)),
    'Prev SHA-256': sanitizeSpreadsheetCell(e.prevHash),
    'Entry SHA-256': sanitizeSpreadsheetCell(e.entryHash),
  }));

  const ledgerSheet = XLSX.utils.json_to_sheet(ledgerRows);
  ledgerSheet['!cols'] = [
    { wch: 12 },
    { wch: 7 },
    { wch: 24 },
    { wch: 26 },
    { wch: 20 },
    { wch: 15 },
    { wch: 11 },
    { wch: 18 },
    { wch: 22 },
    { wch: 44 },
    { wch: 52 },
    { wch: 34 },
    { wch: 20 },
    { wch: 28 },
    { wch: 15 },
    { wch: 24 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, ledgerSheet, 'Audit Trail Register');

  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `Thakur_Handloom_Audit_Trail_${stamp}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

function escapeCsvField(val: unknown): string {
  const safe = sanitizeSpreadsheetCell(val);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportAuditLogsCsv(entries: AuditLogEntry[]): string {
  const headers = [
    'Audit #',
    'Seq',
    'Timestamp (UTC ISO)',
    'Module',
    'Action',
    'Severity',
    'Entity Type',
    'Entity Ref',
    'Summary',
    'Before -> After Changes',
    'Reason',
    'Actor Name',
    'Actor Email',
    'Actor Role',
    'Prev SHA-256',
    'Entry SHA-256',
  ];

  const lines: string[] = [headers.map(escapeCsvField).join(',')];
  for (const e of entries) {
    lines.push(
      [
        e.auditNumber,
        e.seqNumber,
        e.createdAtIso,
        e.module,
        getAuditActionLabel(e.action),
        e.severity.toUpperCase(),
        e.entityType,
        e.entityRef || e.entityId || '',
        e.summary,
        formatChangesInline(e.changes),
        e.reason || '',
        e.actorName,
        e.actorEmail,
        getRoleLabel(e.actorRole),
        e.prevHash,
        e.entryHash,
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `Thakur_Handloom_Audit_Trail_${stamp}.csv`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
