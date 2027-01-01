import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AUDIT_ACTIONS,
  AUDIT_MODULES,
  getAuditActionLabel,
  getRoleLabel,
  type AuditAction,
  type AuditChainIntegrityReport,
  type AuditLogEntry,
  type AuditModule,
  type AuditSeverity,
} from '../types';
import {
  exportAuditLogsCsv,
  exportAuditLogsExcel,
  verifyAuditChainIntegrity,
} from '../services/auditService';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';

interface AuditTrailsViewProps {
  entries: AuditLogEntry[];
  actorName: string;
  actorEmail: string;
  onPrintAuditPack: (
    payload: {
      entries: AuditLogEntry[];
      scopeSummary: string;
      integrityReport: AuditChainIntegrityReport | null;
    },
    action?: VoucherQuickAction
  ) => void;
  onAuditExport: (format: 'Excel (.xlsx)' | 'CSV (.csv)' | 'A4 Audit Pack', rowCount: number, scopeSummary: string) => void;
}

const PAGE_SIZE = 50;

function formatLocalDateTime(iso: string): { date: string; time: string } {
  if (!iso) return { date: '—', time: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: iso, time: '' };
  return {
    date: d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    time: d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }),
  };
}

function getSeverityDotClass(severity: AuditSeverity): string {
  switch (severity) {
    case 'critical':
      return 'bg-red-600';
    case 'warning':
      return 'bg-[#C8102E]';
    case 'info':
    default:
      return 'bg-emerald-600';
  }
}

function getSeverityTextClass(severity: AuditSeverity): string {
  switch (severity) {
    case 'critical':
      return 'text-red-700';
    case 'warning':
      return 'text-[#C8102E]';
    case 'info':
    default:
      return 'text-stone-700';
  }
}

export const AuditTrailsView: React.FC<AuditTrailsViewProps> = ({
  entries,
  actorName,
  actorEmail,
  onPrintAuditPack,
  onAuditExport,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [moduleFilter, setModuleFilter] = useState<AuditModule | 'ALL'>('ALL');
  const [actionFilter, setActionFilter] = useState<AuditAction | 'ALL'>('ALL');
  const [severityFilter, setSeverityFilter] = useState<AuditSeverity | 'ALL'>('ALL');
  const [actorFilter, setActorFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [integrityReport, setIntegrityReport] =
    useState<AuditChainIntegrityReport | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const distinctActors = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of entries) {
      if (e.actorEmail && !map.has(e.actorEmail)) {
        map.set(e.actorEmail, `${e.actorName} (${e.actorEmail})`);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return entries.filter((e) => {
      if (moduleFilter !== 'ALL' && e.module !== moduleFilter) return false;
      if (actionFilter !== 'ALL' && e.action !== actionFilter) return false;
      if (severityFilter !== 'ALL' && e.severity !== severityFilter) return false;
      if (actorFilter !== 'ALL' && e.actorEmail !== actorFilter) return false;

      if (dateFrom) {
        const entryDate = (e.createdAtIso || '').slice(0, 10);
        if (entryDate && entryDate < dateFrom) return false;
      }
      if (dateTo) {
        const entryDate = (e.createdAtIso || '').slice(0, 10);
        if (entryDate && entryDate > dateTo) return false;
      }

      if (q) {
        const hay = [
          e.auditNumber,
          e.module,
          e.action,
          getAuditActionLabel(e.action),
          e.entityType,
          e.entityRef,
          e.entityId,
          e.summary,
          e.reason,
          e.actorName,
          e.actorEmail,
          ...e.changes.map((c) => `${c.field} ${c.before} ${c.after}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    entries,
    searchTerm,
    moduleFilter,
    actionFilter,
    severityFilter,
    actorFilter,
    dateFrom,
    dateTo,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageEntries = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredEntries.slice(start, start + PAGE_SIZE);
  }, [filteredEntries, safePage]);

  const kpis = useMemo(() => {
    const sensitiveCount = entries.filter(
      (e) =>
        e.severity === 'critical' ||
        e.action === 'DELETE' ||
        e.action === 'TOTP_RESET' ||
        e.action === 'ROLE_CHANGE'
    ).length;
    const authCount = entries.filter((e) => e.module === 'Auth & 2FA').length;
    const diffCount = entries.filter((e) => e.changes && e.changes.length > 0).length;
    return {
      total: entries.length,
      sensitiveCount,
      authCount,
      diffCount,
    };
  }, [entries]);

  const scopeSummary = useMemo(() => {
    const parts: string[] = [];
    if (dateFrom || dateTo) {
      parts.push(`Date: ${dateFrom || 'Start'} to ${dateTo || 'Today'}`);
    } else {
      parts.push('Date: All recorded history');
    }
    if (moduleFilter !== 'ALL') parts.push(`Module: ${moduleFilter}`);
    if (actionFilter !== 'ALL') parts.push(`Action: ${getAuditActionLabel(actionFilter)}`);
    if (severityFilter !== 'ALL') parts.push(`Severity: ${severityFilter.toUpperCase()}`);
    if (actorFilter !== 'ALL') parts.push(`Actor: ${actorFilter}`);
    if (searchTerm.trim()) parts.push(`Search: "${searchTerm.trim()}"`);
    return parts.join(' | ');
  }, [dateFrom, dateTo, moduleFilter, actionFilter, severityFilter, actorFilter, searchTerm]);

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    moduleFilter !== 'ALL' ||
    actionFilter !== 'ALL' ||
    severityFilter !== 'ALL' ||
    actorFilter !== 'ALL' ||
    dateFrom !== '' ||
    dateTo !== '';

  const resetFilters = () => {
    setSearchTerm('');
    setModuleFilter('ALL');
    setActionFilter('ALL');
    setSeverityFilter('ALL');
    setActorFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const handleRunIntegrityCheck = async () => {
    setVerifying(true);
    try {
      const report = await verifyAuditChainIntegrity(entries);
      setIntegrityReport(report);
    } finally {
      setVerifying(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredEntries.length === 0) return;
    exportAuditLogsExcel(filteredEntries, {
      scopeSummary,
      exportedBy: `${actorName} (${actorEmail})`,
      integrityReport,
    });
    onAuditExport('Excel (.xlsx)', filteredEntries.length, scopeSummary);
  };

  const handleExportCsv = () => {
    if (filteredEntries.length === 0) return;
    exportAuditLogsCsv(filteredEntries);
    onAuditExport('CSV (.csv)', filteredEntries.length, scopeSummary);
  };

  const handlePrintPack = (action: VoucherQuickAction = 'preview') => {
    onPrintAuditPack(
      {
        entries: filteredEntries,
        scopeSummary,
        integrityReport,
      },
      action
    );
    onAuditExport('A4 Audit Pack', filteredEntries.length, scopeSummary);
  };

  const copyHash = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedHash(val);
      setTimeout(() => setCopiedHash(null), 1800);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="rounded-lg border border-stone-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C8102E]">
              <Lock className="h-3.5 w-3.5" />
              <span>Super Admin Exclusive • Append-Only SHA-256 Ledger</span>
            </div>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-stone-900">
              Audit Trails &amp; Statutory Compliance Console
            </h2>
            <p className="mt-0.5 text-sm text-stone-500">
              Every commercial edit, deletion, sign-in, and access change is cryptographically hash-chained and permanently locked against modification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunIntegrityCheck}
              disabled={verifying}
              className="inline-flex items-center gap-1.5 rounded-md bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#14204A] disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#C8102E]" />
              {verifying ? 'Verifying Chain...' : 'Run Integrity Check'}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredEntries.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredEntries.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-stone-600" />
              Export CSV
            </button>
            <VoucherActionButton
              label="Audit Pack"
              title="Print, Share, or Download A4 Audit Pack"
              variant="primary"
              disabled={filteredEntries.length === 0}
              onAction={handlePrintPack}
            />
          </div>
        </div>
      </div>

      {/* Integrity Check Result Banner */}
      {integrityReport && (
        <div
          className={`rounded-lg border px-4 py-3.5 ${
            integrityReport.status === 'verified'
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
              : integrityReport.status === 'empty'
                ? 'border-stone-200 bg-stone-50 text-stone-700'
                : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {integrityReport.status === 'verified' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              )}
              <div>
                <div className="text-sm font-semibold">
                  {integrityReport.status === 'verified'
                    ? `SHA-256 Chain Intact — ${integrityReport.verifiedCount} of ${integrityReport.totalCount} records verified (${integrityReport.firstAuditNumber} → ${integrityReport.lastAuditNumber})`
                    : integrityReport.status === 'empty'
                      ? 'No audit records exist yet to verify.'
                      : `Integrity Alert — ${integrityReport.issues.length} discrepancy(ies) detected across ${integrityReport.totalCount} records`}
                </div>
                <div className="mt-0.5 text-xs opacity-80 tabular-nums">
                  Verified at {formatLocalDateTime(integrityReport.checkedAtIso).date}{' '}
                  {formatLocalDateTime(integrityReport.checkedAtIso).time} • Sequence continuity, prevHash links, and SHA-256 payload digests checked.
                </div>
                {integrityReport.issues.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs font-medium text-red-800">
                    {integrityReport.issues.slice(0, 6).map((iss, idx) => (
                      <li key={`${iss.auditNumber}-${idx}`}>
                        {iss.auditNumber} (#{iss.seqNumber}): {iss.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIntegrityReport(null)}
              className="rounded p-1 text-current opacity-60 hover:opacity-100"
              aria-label="Dismiss integrity report"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Total Logged Events
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-stone-900">
            {kpis.total.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            {kpis.diffCount} event(s) with before/after diffs
          </div>
        </div>

        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Sensitive &amp; Deletions
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-red-700">
            {kpis.sensitiveCount.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            Deletions, revocations &amp; role overrides
          </div>
        </div>

        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Auth &amp; Login Events
          </div>
          <div className="mt-1.5 text-2xl font-semibold tabular-nums text-stone-900">
            {kpis.authCount.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            Verified Google sign-ins &amp; session events
          </div>
        </div>

        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Chain Integrity Status
          </div>
          <div
            className={`mt-1.5 text-xl font-semibold ${
              integrityReport?.status === 'verified'
                ? 'text-emerald-700'
                : integrityReport?.status === 'tampered'
                  ? 'text-red-700'
                  : 'text-stone-800'
            }`}
          >
            {integrityReport?.status === 'verified'
              ? 'Verified Intact'
              : integrityReport?.status === 'tampered'
                ? 'Alert Found'
                : 'Ready to Verify'}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            Firestore rules block all edits &amp; deletes
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-lg border border-stone-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-600">
            <Filter className="h-3.5 w-3.5 text-[#C8102E]" />
            <span>Auditor Filters</span>
            <span className="font-normal normal-case text-stone-400">
              Showing {filteredEntries.length} of {entries.length} event(s)
            </span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#C8102E] hover:text-[#A51931]"
            >
              <RotateCcw className="h-3 w-3" />
              Reset filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search AUD#, ref, actor, reason, field..."
              className="w-full rounded-md border border-stone-300 bg-white py-2 pl-8 pr-3 text-xs text-stone-900 placeholder:text-[#8A96B3] focus:border-[#C8102E] focus:outline-none"
            />
          </div>

          <select
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value as AuditModule | 'ALL');
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-800 focus:border-[#C8102E] focus:outline-none"
            aria-label="Filter by module"
          >
            <option value="ALL">All Modules</option>
            {AUDIT_MODULES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value as AuditAction | 'ALL');
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-800 focus:border-[#C8102E] focus:outline-none"
            aria-label="Filter by action"
          >
            <option value="ALL">All Actions</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {getAuditActionLabel(a)}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value as AuditSeverity | 'ALL');
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-800 focus:border-[#C8102E] focus:outline-none"
            aria-label="Filter by severity"
          >
            <option value="ALL">All Severities</option>
            <option value="critical">Critical (Deletes / Resets)</option>
            <option value="warning">Warning (Status / Roles / Exports)</option>
            <option value="info">Info (Standard Activity)</option>
          </select>

          <select
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-2 text-xs text-stone-800 focus:border-[#C8102E] focus:outline-none"
            aria-label="Filter by actor"
          >
            <option value="ALL">All Users</option>
            {distinctActors.map(([email, label]) => (
              <option key={email} value={email}>
                {label}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Date from"
              className="w-full rounded-md border border-stone-300 bg-white px-2 py-2 text-[11px] tabular-nums text-stone-800 focus:border-[#C8102E] focus:outline-none"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="Date to"
              className="w-full rounded-md border border-stone-300 bg-white px-2 py-2 text-[11px] tabular-nums text-stone-800 focus:border-[#C8102E] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Audit Register Table */}
      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead>
              <tr className="border-b border-stone-200 bg-[#FAF8F5] text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                <th className="px-4 py-3">Audit #</th>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Actor &amp; Role</th>
                <th className="px-4 py-3">Module &amp; Action</th>
                <th className="px-4 py-3">Record &amp; Summary</th>
                <th className="px-4 py-3">Diff / Compliance Reason</th>
                <th className="px-4 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {pageEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-stone-500">
                    <FileText className="mx-auto mb-2 h-6 w-6 text-stone-300" />
                    <div className="font-medium text-stone-700">
                      {entries.length === 0
                        ? 'No audit trail entries recorded yet'
                        : 'No audit events match your current filters'}
                    </div>
                    <p className="mt-0.5 text-xs text-stone-400">
                      {entries.length === 0
                        ? 'Actions across orders, masters, packing, looms, purchases, and logins will appear here automatically.'
                        : 'Try clearing one or more filter criteria.'}
                    </p>
                  </td>
                </tr>
              ) : (
                pageEntries.map((entry) => {
                  const dt = formatLocalDateTime(entry.createdAtIso);
                  const isSelected = selectedEntry?.id === entry.id;
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedEntry(entry)}
                      className={`cursor-pointer transition-colors hover:bg-amber-50/40 ${
                        isSelected ? 'bg-amber-50/70' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3 align-top font-mono text-xs font-semibold tabular-nums text-stone-900">
                        <div>{entry.auditNumber}</div>
                        <div className="mt-0.5 text-[10px] font-normal text-stone-400">
                          {entry.entryHash.slice(0, 10)}…
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top tabular-nums">
                        <div className="font-medium text-stone-800">{dt.date}</div>
                        <div className="text-[11px] text-stone-500">{dt.time}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-stone-900">{entry.actorName}</div>
                        <div className="text-[11px] text-stone-500">
                          {getRoleLabel(entry.actorRole)} • {entry.actorEmail}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top">
                        <div className="font-medium text-stone-800">{entry.module}</div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${getSeverityDotClass(
                              entry.severity
                            )}`}
                          />
                          <span
                            className={`text-[11px] font-semibold ${getSeverityTextClass(
                              entry.severity
                            )}`}
                          >
                            {getAuditActionLabel(entry.action)}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-[290px] px-4 py-3 align-top">
                        {entry.entityRef && (
                          <div className="font-mono text-[11px] font-semibold text-stone-700">
                            {entry.entityType}: {entry.entityRef}
                          </div>
                        )}
                        <div className="mt-0.5 text-stone-800">{entry.summary}</div>
                      </td>
                      <td className="max-w-[260px] px-4 py-3 align-top">
                        {entry.changes && entry.changes.length > 0 ? (
                          <div className="text-[11px] text-stone-700">
                            <span className="font-semibold text-stone-900">
                              {entry.changes.length} field(s) changed:
                            </span>{' '}
                            {entry.changes
                              .slice(0, 2)
                              .map((c) => c.field)
                              .join(', ')}
                            {entry.changes.length > 2 ? ` +${entry.changes.length - 2}` : ''}
                          </div>
                        ) : (
                          <div className="text-[11px] text-stone-400">No field diff</div>
                        )}
                        {entry.reason && (
                          <div className="mt-1 line-clamp-2 text-[11px] font-medium text-[#A51931]">
                            Reason: {entry.reason}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedEntry(entry);
                          }}
                          className="rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 transition-colors hover:border-[#C8102E] hover:text-[#C8102E]"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredEntries.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-stone-200 bg-[#FAF8F5] px-4 py-2.5 text-xs text-stone-600">
            <span className="tabular-nums">
              Page {safePage} of {totalPages} • {filteredEntries.length} matching records
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right-Hand Event Diff & Hash Inspector Drawer */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-[80] flex justify-end bg-stone-950/45 backdrop-blur-[1px]"
          onClick={() => setSelectedEntry(null)}
        >
          <aside
            className="flex h-full w-full max-w-xl flex-col border-l border-stone-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-[3px] w-full bg-[#C8102E]" />
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-stone-900">
                    {selectedEntry.auditNumber}
                  </span>
                  <span className="text-xs text-stone-400">•</span>
                  <span className="text-xs font-semibold text-stone-600">
                    {selectedEntry.module}
                  </span>
                </div>
                <h3 className="mt-1 text-base font-semibold text-stone-900">
                  {selectedEntry.summary}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                aria-label="Close inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-stone-200 bg-[#FAF8F5] p-3.5">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Action &amp; Severity
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-stone-900">
                    <span
                      className={`h-2 w-2 rounded-full ${getSeverityDotClass(
                        selectedEntry.severity
                      )}`}
                    />
                    {getAuditActionLabel(selectedEntry.action)} (
                    {selectedEntry.severity.toUpperCase()})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Timestamp (Local / UTC)
                  </div>
                  <div className="mt-0.5 font-medium tabular-nums text-stone-900">
                    {formatLocalDateTime(selectedEntry.createdAtIso).date}{' '}
                    {formatLocalDateTime(selectedEntry.createdAtIso).time}
                  </div>
                  <div className="font-mono text-[10px] text-stone-500">
                    {selectedEntry.createdAtIso}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Performed By
                  </div>
                  <div className="mt-0.5 font-semibold text-stone-900">
                    {selectedEntry.actorName}
                  </div>
                  <div className="text-[11px] text-stone-600">
                    {selectedEntry.actorEmail} ({getRoleLabel(selectedEntry.actorRole)})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Target Record
                  </div>
                  <div className="mt-0.5 font-semibold text-stone-900">
                    {selectedEntry.entityType}
                  </div>
                  <div className="font-mono text-[11px] text-stone-600">
                    {selectedEntry.entityRef || selectedEntry.entityId || '—'}
                  </div>
                </div>
              </div>

              {/* Mandatory Reason Block */}
              {selectedEntry.reason && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#A51931]">
                    Recorded Compliance Reason
                  </div>
                  <div className="mt-1 text-sm font-medium text-stone-900">
                    {selectedEntry.reason}
                  </div>
                </div>
              )}

              {/* Before -> After Diff Table */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-stone-600">
                    Before → After Field Changes
                  </h4>
                  <span className="text-[11px] tabular-nums text-stone-400">
                    {selectedEntry.changes.length} change(s)
                  </span>
                </div>

                {selectedEntry.changes.length === 0 ? (
                  <div className="rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-4 text-center text-stone-500">
                    No field-level diff attached to this event.
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-stone-200">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-stone-200 bg-[#FAF8F5] text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          <th className="px-3 py-2">Field</th>
                          <th className="px-3 py-2">Before</th>
                          <th className="px-3 py-2">After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {selectedEntry.changes.map((chg, idx) => (
                          <tr key={`${chg.field}-${idx}`}>
                            <td className="px-3 py-2 align-top font-semibold text-stone-800">
                              {chg.field}
                            </td>
                            <td className="break-words px-3 py-2 align-top text-red-700/90">
                              {chg.before || '—'}
                            </td>
                            <td className="break-words px-3 py-2 align-top font-medium text-emerald-800">
                              {chg.after || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Cryptographic Chain Proof */}
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-600">
                    Tamper-Evident SHA-256 Chain Proof
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-stone-500">
                    Seq #{selectedEntry.seqNumber}
                  </span>
                </div>
                <div className="mt-2.5 space-y-2">
                  <div>
                    <div className="text-[10px] font-medium text-stone-500">
                      Previous Entry Hash (prevHash)
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 rounded border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-stone-700">
                      <span className="truncate">{selectedEntry.prevHash}</span>
                      <button
                        type="button"
                        onClick={() => copyHash(selectedEntry.prevHash)}
                        className="shrink-0 text-stone-400 hover:text-stone-800"
                        title="Copy prevHash"
                      >
                        {copiedHash === selectedEntry.prevHash ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-medium text-stone-500">
                      Current Entry Hash (entryHash)
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 rounded border border-stone-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-stone-900">
                      <span className="truncate">{selectedEntry.entryHash}</span>
                      <button
                        type="button"
                        onClick={() => copyHash(selectedEntry.entryHash)}
                        className="shrink-0 text-stone-400 hover:text-stone-800"
                        title="Copy entryHash"
                      >
                        {copiedHash === selectedEntry.entryHash ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
