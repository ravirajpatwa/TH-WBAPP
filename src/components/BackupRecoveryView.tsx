import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  FileText,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BACKUP_TABLE_SPECS,
  type BackupArchive,
  type BackupDomain,
  type BackupRestoreMode,
  type BackupRestoreResult,
  type BackupTableCounts,
} from '../utils/backupSchema';
import {
  clearLocalBackupSnapshot,
  downloadBackupExcel,
  downloadBackupJson,
  downloadBackupOfflineHtml,
  formatBackupReadableTime,
  formatBytesCompact,
  loadLocalBackupSnapshot,
  parseAndVerifyBackupFile,
  readLocalBackupMeta,
  recordManualBackupDownload,
  saveLocalBackupSnapshot,
  type BackupExportFormat,
  type LocalBackupMeta,
  type ParsedBackupVerification,
} from '../utils/backupEngine';
import {
  fetchServerBackupSnapshot,
  restoreServerBackupSnapshot,
} from '../services/backupService';

interface BackupRecoveryViewProps {
  isSuperAdmin: boolean;
  isOffline: boolean;
  localMeta: LocalBackupMeta | null;
  onLocalMetaChange: (meta: LocalBackupMeta | null) => void;
  onOpenOfflineViewer: (archive?: BackupArchive | null) => void;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const DOMAIN_FILTERS: Array<'All' | BackupDomain> = [
  'All',
  'Sales & Dispatch',
  'Procurement & Godown',
  'Manufacturing & Workforce',
  'Governance & Collaboration',
];

export const BackupRecoveryView: React.FC<BackupRecoveryViewProps> = ({
  isSuperAdmin,
  isOffline,
  localMeta,
  onLocalMetaChange,
  onOpenOfflineViewer,
  onNotify,
}) => {
  const [liveArchiveMeta, setLiveArchiveMeta] = useState<{
    counts: BackupTableCounts;
    totalRecords: number;
    checksumSha256: string;
    exportedAt: string;
  } | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [activeExport, setActiveExport] = useState<BackupExportFormat | 'sync' | null>(null);

  // Table coverage inspector filters
  const [domainFilter, setDomainFilter] = useState<'All' | BackupDomain>('All');
  const [tableSearch, setTableSearch] = useState('');

  // Restore workflow state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsedRestore, setParsedRestore] = useState<ParsedBackupVerification | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoreParseError, setRestoreParseError] = useState('');
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [restoreReason, setRestoreReason] = useState('');
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<BackupRestoreResult | null>(null);

  const refreshLiveAndCache = async (options?: { silentToast?: boolean }) => {
    if (!isSuperAdmin) return;
    if (isOffline) {
      if (!options?.silentToast) {
        onNotify('You are offline. You can still export or inspect your local browser cache.', 'info');
      }
      return;
    }
    setLoadingLive(true);
    try {
      const archive = await fetchServerBackupSnapshot({ silent: true, format: 'json' });
      const meta = await saveLocalBackupSnapshot(archive);
      onLocalMetaChange(meta);
      setLiveArchiveMeta({
        counts: archive.counts,
        totalRecords: archive.totalRecords,
        checksumSha256: archive.checksumSha256,
        exportedAt: archive.exportedAt,
      });
      if (!options?.silentToast) {
        onNotify(
          `Synced ${archive.totalRecords.toLocaleString('en-IN')} live records to local browser crash cache.`,
          'success'
        );
      }
    } catch (err) {
      if (!options?.silentToast) {
        onNotify(
          err instanceof Error ? err.message : 'Unable to reach Cloud SQL backup endpoint.',
          'error'
        );
      }
    } finally {
      setLoadingLive(false);
    }
  };

  useEffect(() => {
    if (!isSuperAdmin) return;
    const existing = readLocalBackupMeta();
    if (existing) onLocalMetaChange(existing);
    if (!isOffline) {
      void refreshLiveAndCache({ silentToast: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin]);

  const handleExport = async (format: BackupExportFormat) => {
    if (!isSuperAdmin || activeExport) return;
    setActiveExport(format);
    try {
      let archive: BackupArchive | null = null;
      let usedLocalFallback = false;

      if (!isOffline) {
        try {
          archive = await fetchServerBackupSnapshot({ silent: false, format });
          const meta = await saveLocalBackupSnapshot(archive);
          onLocalMetaChange(meta);
          setLiveArchiveMeta({
            counts: archive.counts,
            totalRecords: archive.totalRecords,
            checksumSha256: archive.checksumSha256,
            exportedAt: archive.exportedAt,
          });
        } catch {
          archive = await loadLocalBackupSnapshot();
          usedLocalFallback = Boolean(archive);
        }
      } else {
        archive = await loadLocalBackupSnapshot();
        usedLocalFallback = Boolean(archive);
      }

      if (!archive) {
        onNotify(
          'No live server connection or local browser snapshot is available to export.',
          'error'
        );
        return;
      }

      let fileName = '';
      if (format === 'json') {
        fileName = downloadBackupJson(archive);
      } else if (format === 'xlsx') {
        fileName = downloadBackupExcel(archive);
      } else {
        fileName = downloadBackupOfflineHtml(archive);
      }

      const updatedMeta = recordManualBackupDownload(format);
      if (updatedMeta) onLocalMetaChange(updatedMeta);

      onNotify(
        usedLocalFallback
          ? `Exported ${fileName} from your local browser crash cache.`
          : `Downloaded ${fileName} (${archive.totalRecords.toLocaleString('en-IN')} records) and recorded in Audit Trail.`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Backup download failed.',
        'error'
      );
    } finally {
      setActiveExport(null);
    }
  };

  const handleClearLocalCache = async () => {
    await clearLocalBackupSnapshot();
    onLocalMetaChange(null);
    onNotify('Cleared local browser crash cache from this device.', 'info');
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoreParseError('');
    setRestoreResult(null);
    setParsedRestore(null);
    setRestoreFileName(file.name);

    try {
      const verified = await parseAndVerifyBackupFile(file);
      setParsedRestore(verified);
      setConfirmPhrase('');
    } catch (err) {
      setRestoreParseError(
        err instanceof Error ? err.message : 'Unable to parse the selected backup file.'
      );
    }
  };

  const handleExecuteRestore = async () => {
    if (!parsedRestore || !isSuperAdmin || restoring) return;
    if (!parsedRestore.checksumValid) {
      onNotify('Restore blocked: this backup file failed SHA-256 integrity verification.', 'error');
      return;
    }
    if (restoreReason.trim().length < 4) {
      onNotify('Please enter a brief audit reason before restoring.', 'error');
      return;
    }
    if (restoreMode === 'replace' && confirmPhrase.trim().toUpperCase() !== 'RESTORE') {
      onNotify('Type RESTORE to confirm Full Replace restore.', 'error');
      return;
    }

    setRestoring(true);
    try {
      // Automatic Pre-Restore Safety Snapshot download before mutating live database
      try {
        const preSnapshot = await fetchServerBackupSnapshot({
          silent: true,
          format: 'json',
        });
        downloadBackupJson(preSnapshot, 'OrderBook_PreRestore_Safety_Snapshot');
      } catch {
        // Proceed if current live DB is empty/unreachable; local cache remains intact
      }

      const result = await restoreServerBackupSnapshot({
        archive: parsedRestore.archive,
        mode: restoreMode,
        reason: restoreReason.trim(),
        confirmPhrase: restoreMode === 'replace' ? confirmPhrase.trim() : undefined,
      });

      setRestoreResult(result);
      setParsedRestore(null);
      setRestoreFileName('');
      setRestoreReason('');
      setConfirmPhrase('');

      onNotify(
        `Restore complete: ${result.totalRestored.toLocaleString('en-IN')} records restored (${
          result.mode === 'replace' ? 'Full Replace' : 'Merge & Update'
        }).`,
        'success'
      );

      await refreshLiveAndCache({ silentToast: true });
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Database restore failed.',
        'error'
      );
    } finally {
      setRestoring(false);
    }
  };

  const daysSinceManualDownload = useMemo(() => {
    if (!localMeta?.lastManualDownloadAt) return null;
    const diffMs = Date.now() - new Date(localMeta.lastManualDownloadAt).getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) return 0;
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }, [localMeta?.lastManualDownloadAt]);

  const isManualBackupStale =
    daysSinceManualDownload === null || daysSinceManualDownload >= 7;

  const filteredTableSpecs = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return BACKUP_TABLE_SPECS.filter((spec) => {
      if (domainFilter !== 'All' && spec.domain !== domainFilter) return false;
      if (!q) return true;
      return (
        spec.label.toLowerCase().includes(q) ||
        spec.domain.toLowerCase().includes(q) ||
        spec.key.toLowerCase().includes(q)
      );
    });
  }, [domainFilter, tableSearch]);

  if (!isSuperAdmin) {
    return (
      <div className="max-w-3xl mx-auto bg-white border border-[#D5DDEC] rounded-xl p-8 text-center space-y-2">
        <ShieldCheck className="w-8 h-8 text-[#14204A] mx-auto" />
        <h2 className="font-display text-lg font-semibold text-[#14204A]">
          Super Admin Authority Required
        </h2>
        <p className="text-sm text-[#5C6B8A]">
          Full database backups, local crash caches, and point-in-time restores are restricted strictly to Super Admin accounts.
        </p>
      </div>
    );
  }

  const effectiveTotalRecords =
    liveArchiveMeta?.totalRecords ?? localMeta?.totalRecords ?? 0;

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Status Summary */}
      <section className="bg-white border border-[#D5DDEC] rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E5ECF6] flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h1 className="font-display text-xl font-bold text-[#14204A] tracking-tight text-balance">
              Backup & Crash Recovery Center
            </h1>
            <p className="text-sm text-[#5C6B8A] leading-relaxed">
              Your live ERP records are stored safely in hosted Cloud SQL PostgreSQL. Download portable backups anytime or rely on your automatic browser crash cache during internet or server outages.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenOfflineViewer()}
              disabled={!localMeta?.cachedAt}
              className="px-3.5 py-2 min-h-[40px] rounded-lg border border-[#D5DDEC] bg-white hover:bg-[#F2F5FB] text-xs font-semibold text-[#14204A] inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview Offline Cache</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshLiveAndCache()}
              disabled={loadingLive || isOffline}
              className="px-3.5 py-2 min-h-[40px] rounded-lg bg-[#14204A] hover:bg-[#1B2A5E] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLive ? 'animate-spin' : ''}`} />
              <span>{loadingLive ? 'Syncing…' : 'Sync Cache Now'}</span>
            </button>
          </div>
        </div>

        {/* 3-Column Health Telemetry Strip (Flat, Hairline Dividers, Tabular Figures) */}
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E5ECF6]">
          <div className="px-6 py-4 space-y-1">
            <div className="text-xs font-medium text-[#5C6B8A]">
              Cloud SQL Live Database
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#14204A]">
              {effectiveTotalRecords.toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-[#5C6B8A] font-mono tabular-nums">
              {BACKUP_TABLE_SPECS.length} ERP tables ·{' '}
              {isOffline
                ? 'Offline (showing cached count)'
                : liveArchiveMeta
                ? `SHA-256 ${liveArchiveMeta.checksumSha256.slice(0, 12)}`
                : 'Connecting…'}
            </div>
          </div>

          <div className="px-6 py-4 space-y-1">
            <div className="text-xs font-medium text-[#5C6B8A]">
              Browser Auto-Cache (IndexedDB)
            </div>
            <div className="font-display text-base font-semibold text-[#14204A] flex items-center gap-2">
              {localMeta?.cachedAt ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                  <span className="font-mono tabular-nums text-sm">
                    {formatBackupReadableTime(localMeta.cachedAt)}
                  </span>
                </>
              ) : (
                <span className="text-sm text-[#5C6B8A]">Not cached on this device</span>
              )}
            </div>
            <div className="text-xs text-[#5C6B8A] flex items-center gap-2 flex-wrap">
              <span className="font-mono tabular-nums">
                {localMeta?.sizeBytes
                  ? `${formatBytesCompact(localMeta.sizeBytes)} stored locally`
                  : 'Syncs automatically while signed in'}
              </span>
              {localMeta?.cachedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => void handleClearLocalCache()}
                    className="text-[#C8102E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear cache</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="px-6 py-4 space-y-1">
            <div className="text-xs font-medium text-[#5C6B8A]">
              Last Manual Off-Site Download
            </div>
            <div className="font-display text-base font-semibold text-[#14204A] flex items-center gap-2">
              {isManualBackupStale ? (
                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
              )}
              <span className="font-mono tabular-nums text-sm">
                {localMeta?.lastManualDownloadAt
                  ? formatBackupReadableTime(localMeta.lastManualDownloadAt)
                  : 'No download recorded yet'}
              </span>
            </div>
            <div className="text-xs text-[#5C6B8A]">
              {isManualBackupStale
                ? 'Recommended: download a weekly copy to your office computer or USB.'
                : `Last exported as ${localMeta?.lastManualDownloadFormat?.toUpperCase() || 'JSON'} · Logged in Audit Trail`}
            </div>
          </div>
        </div>

        {/* One-Click Export Action Bar */}
        <div className="px-6 py-5 border-t border-[#E5ECF6] bg-[#F8FAFD] grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-[#D5DDEC] rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14204A]">
                <FileJson className="w-4 h-4 text-[#1B2A5E] shrink-0" />
                <span>Full Restore Archive (.json)</span>
              </div>
              <p className="text-xs text-[#5C6B8A] leading-relaxed">
                Exact 29-table Cloud SQL snapshot with SHA-256 verification hash. Use this file for one-click database restore.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleExport('json')}
              disabled={activeExport !== null}
              className="w-full px-4 py-2 min-h-[40px] rounded-lg bg-[#14204A] hover:bg-[#1B2A5E] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {activeExport === 'json' ? 'Generating JSON…' : 'Download Restore JSON'}
              </span>
            </button>
          </div>

          <div className="bg-white border border-[#D5DDEC] rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14204A]">
                <FileSpreadsheet className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>Office Excel Workbook (.xlsx)</span>
              </div>
              <p className="text-xs text-[#5C6B8A] leading-relaxed">
                20 structured sheets (Sales Orders, Parties, Packing Slips, Dispatch, Purchases, Looms, Attendance, Audit Trail) ready for Excel.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleExport('xlsx')}
              disabled={activeExport !== null}
              className="w-full px-4 py-2 min-h-[40px] rounded-lg border border-[#14204A] bg-white hover:bg-[#F2F5FB] text-xs font-semibold text-[#14204A] inline-flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {activeExport === 'xlsx' ? 'Building Workbook…' : 'Download Excel (.xlsx)'}
              </span>
            </button>
          </div>

          <div className="bg-white border border-[#D5DDEC] rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14204A]">
                <FileText className="w-4 h-4 text-[#C8102E] shrink-0" />
                <span>Offline HTML Viewer (.html)</span>
              </div>
              <p className="text-xs text-[#5C6B8A] leading-relaxed">
                Standalone searchable ERP book that opens directly in Chrome, Edge, or Safari on any computer with zero internet or server.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleExport('html')}
              disabled={activeExport !== null}
              className="w-full px-4 py-2 min-h-[40px] rounded-lg border border-[#D5DDEC] bg-white hover:bg-[#F2F5FB] text-xs font-semibold text-[#14204A] inline-flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {activeExport === 'html' ? 'Packing HTML Viewer…' : 'Download Offline HTML'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Restore from Backup Section */}
      <section className="bg-white border border-[#D5DDEC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5ECF6] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#14204A]">
              Point-in-Time Database Restore
            </h2>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Upload a previously exported OrderBook <span className="font-mono">.json</span> backup to inspect record counts and verify its SHA-256 checksum before restoring. A Pre-Restore Safety Snapshot downloads automatically first.
            </p>
          </div>

          <div className="shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleSelectRestoreFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isOffline || restoring}
              className="px-4 py-2 min-h-[40px] rounded-lg border border-[#14204A] bg-white hover:bg-[#F2F5FB] text-xs font-semibold text-[#14204A] inline-flex items-center gap-2 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Select Backup JSON File</span>
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {restoreResult && (
            <div className="p-4 rounded-lg border border-[#16A34A]/30 bg-[#F0FDF4] text-xs text-[#14532D] flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">
                  Restore completed cleanly ({restoreResult.mode === 'replace' ? 'Full Replace' : 'Merge & Update'})
                </div>
                <div className="font-mono tabular-nums">
                  {restoreResult.totalRestored.toLocaleString('en-IN')} records processed at{' '}
                  {formatBackupReadableTime(restoreResult.restoredAt)} · All connected clients synced · Audit entry recorded.
                </div>
              </div>
            </div>
          )}

          {restoreParseError && (
            <div className="p-4 rounded-lg border border-[#C8102E]/30 bg-[#FEF2F2] text-xs text-[#991B1B] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#C8102E] shrink-0 mt-0.5" />
              <div>{restoreParseError}</div>
            </div>
          )}

          {!parsedRestore ? (
            <div className="border border-dashed border-[#C7D3E8] rounded-lg p-6 text-center space-y-2 bg-[#FAFBFD]">
              <RotateCcw className="w-6 h-6 text-[#5C6B8A] mx-auto" />
              <div className="text-sm font-medium text-[#14204A]">
                No restore archive loaded
              </div>
              <p className="text-xs text-[#5C6B8A] max-w-lg mx-auto">
                Choose a <span className="font-mono">.json</span> backup file downloaded from OrderBook to run a dry-run comparison against your live Cloud SQL database. Nothing is modified until you confirm.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Verification Summary */}
              <div className="p-4 rounded-lg border border-[#D5DDEC] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#14204A] flex items-center gap-2">
                    {parsedRestore.checksumValid ? (
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-[#C8102E]" />
                    )}
                    <span>{restoreFileName}</span>
                  </div>
                  <div className="text-xs text-[#5C6B8A] font-mono tabular-nums">
                    Exported {formatBackupReadableTime(parsedRestore.archive.exportedAt)} ·{' '}
                    {parsedRestore.totalRecords.toLocaleString('en-IN')} records ·{' '}
                    {parsedRestore.checksumValid
                      ? `SHA-256 Verified (${parsedRestore.computedChecksum.slice(0, 14)})`
                      : 'SHA-256 MISMATCH — Restore Blocked'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setParsedRestore(null);
                    setRestoreFileName('');
                    setRestoreParseError('');
                  }}
                  className="text-xs font-medium text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
                >
                  Clear file
                </button>
              </div>

              {parsedRestore.warnings.length > 0 && (
                <div className="p-3.5 rounded-lg border border-[#D97706]/40 bg-[#FFFBEB] text-xs text-[#92400E] space-y-1">
                  {parsedRestore.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#D97706]" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Side-by-Side Dry-Run Diff */}
              <div className="border border-[#D5DDEC] rounded-lg overflow-hidden max-h-[280px] overflow-y-auto">
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#F2F5FB] border-b border-[#D5DDEC]">
                    <tr>
                      <th className="text-left px-4 py-2.5 font-semibold text-[#14204A]">
                        Module
                      </th>
                      <th className="text-right px-4 py-2.5 font-semibold text-[#14204A]">
                        Current Live
                      </th>
                      <th className="text-right px-4 py-2.5 font-semibold text-[#14204A]">
                        In Backup File
                      </th>
                      <th className="text-right px-4 py-2.5 font-semibold text-[#14204A]">
                        Difference
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F8]">
                    {BACKUP_TABLE_SPECS.map((spec) => {
                      const liveCount = liveArchiveMeta?.counts[spec.key] ?? 0;
                      const fileCount = parsedRestore.counts[spec.key] ?? 0;
                      const delta = fileCount - liveCount;
                      return (
                        <tr key={spec.key} className="hover:bg-[#F8FAFE]">
                          <td className="px-4 py-2 font-medium text-[#14204A]">
                            {spec.label}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums text-[#5C6B8A]">
                            {liveCount.toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums text-[#14204A] font-semibold">
                            {fileCount.toLocaleString('en-IN')}
                          </td>
                          <td
                            className={`px-4 py-2 text-right font-mono tabular-nums ${
                              delta > 0
                                ? 'text-[#16A34A]'
                                : delta < 0
                                ? 'text-[#C8102E]'
                                : 'text-[#8A96B3]'
                            }`}
                          >
                            {delta > 0 ? `+${delta}` : delta === 0 ? '0' : String(delta)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Restore Mode & Safeguard Inputs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block border rounded-lg p-3.5 cursor-pointer transition-colors border-[#D5DDEC] has-[:checked]:border-[#14204A] has-[:checked]:bg-[#F8FAFD]">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="restoreMode"
                      value="merge"
                      checked={restoreMode === 'merge'}
                      onChange={() => setRestoreMode('merge')}
                      className="mt-1 accent-[#14204A]"
                    />
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-[#14204A]">
                        Merge & Update (Recommended)
                      </div>
                      <p className="text-xs text-[#5C6B8A]">
                        Restores missing records and updates matching IDs from the backup while keeping newer entries intact.
                      </p>
                    </div>
                  </div>
                </label>

                <label className="block border rounded-lg p-3.5 cursor-pointer transition-colors border-[#D5DDEC] has-[:checked]:border-[#C8102E] has-[:checked]:bg-[#FEF2F2]/50">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="restoreMode"
                      value="replace"
                      checked={restoreMode === 'replace'}
                      onChange={() => setRestoreMode('replace')}
                      className="mt-1 accent-[#C8102E]"
                    />
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-[#C8102E]">
                        Full Replace (Exact Point-in-Time Rollback)
                      </div>
                      <p className="text-xs text-[#5C6B8A]">
                        Replaces all 29 live tables with this backup inside one atomic transaction. Keeps your current Super Admin login safe.
                      </p>
                    </div>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#14204A]">
                    Audit Reason (Required)
                  </label>
                  <input
                    type="text"
                    value={restoreReason}
                    onChange={(e) => setRestoreReason(e.target.value)}
                    placeholder="e.g. Recovering orders deleted during migration test"
                    maxLength={300}
                    className="w-full px-3 py-2 text-xs border border-[#D5DDEC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                  />
                </div>

                {restoreMode === 'replace' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#C8102E]">
                      Type RESTORE to confirm Full Replace
                    </label>
                    <input
                      type="text"
                      value={confirmPhrase}
                      onChange={(e) => setConfirmPhrase(e.target.value)}
                      placeholder="RESTORE"
                      className="w-full px-3 py-2 text-xs font-mono border border-[#C8102E]/50 rounded-lg text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5ECF6]">
                <span className="text-xs text-[#5C6B8A]">
                  A Pre-Restore Safety Snapshot (.json) will download automatically before any database write.
                </span>
                <button
                  type="button"
                  onClick={() => void handleExecuteRestore()}
                  disabled={
                    restoring ||
                    !parsedRestore.checksumValid ||
                    restoreReason.trim().length < 4 ||
                    (restoreMode === 'replace' &&
                      confirmPhrase.trim().toUpperCase() !== 'RESTORE')
                  }
                  className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-45 whitespace-nowrap cursor-pointer ${
                    restoreMode === 'replace'
                      ? 'bg-[#C8102E] hover:bg-[#A51931]'
                      : 'bg-[#14204A] hover:bg-[#1B2A5E]'
                  }`}
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${restoring ? 'animate-spin' : ''}`} />
                  <span>
                    {restoring
                      ? 'Restoring Transaction…'
                      : restoreMode === 'replace'
                      ? 'Execute Full Replace Restore'
                      : 'Execute Merge & Update Restore'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 29-Table Coverage Inspector */}
      <section className="bg-white border border-[#D5DDEC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5ECF6] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#14204A] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#1B2A5E]" />
              <span>Protected ERP Tables ({BACKUP_TABLE_SPECS.length})</span>
            </h2>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Live Cloud SQL counts compared with your browser&apos;s local crash cache.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-[#F2F5FB] p-1 rounded-lg">
              {DOMAIN_FILTERS.map((dom) => (
                <button
                  key={dom}
                  type="button"
                  onClick={() => setDomainFilter(dom)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    domainFilter === dom
                      ? 'bg-white text-[#14204A] shadow-xs'
                      : 'text-[#5C6B8A] hover:text-[#14204A]'
                  }`}
                >
                  {dom}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter tables…"
                className="pl-8 pr-3 py-1.5 text-xs border border-[#D5DDEC] rounded-lg text-[#14204A] focus:outline-none focus:border-[#1B2A5E] w-44"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[#F8FAFD] border-b border-[#E5ECF6]">
              <tr>
                <th className="text-left px-6 py-2.5 font-semibold text-[#14204A]">
                  ERP Module
                </th>
                <th className="text-left px-4 py-2.5 font-semibold text-[#14204A]">
                  Domain
                </th>
                <th className="text-right px-4 py-2.5 font-semibold text-[#14204A]">
                  Cloud SQL Live
                </th>
                <th className="text-right px-6 py-2.5 font-semibold text-[#14204A]">
                  Local Crash Cache
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F8]">
              {filteredTableSpecs.map((spec) => {
                const live = liveArchiveMeta?.counts[spec.key];
                const cached = localMeta?.counts?.[spec.key];
                return (
                  <tr key={spec.key} className="h-[40px] hover:bg-[#F8FAFE]">
                    <td className="px-6 py-2 font-medium text-[#14204A]">
                      {spec.label}
                    </td>
                    <td className="px-4 py-2 text-[#5C6B8A]">{spec.domain}</td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-[#14204A]">
                      {live !== undefined ? live.toLocaleString('en-IN') : '—'}
                    </td>
                    <td className="px-6 py-2 text-right font-mono tabular-nums text-[#5C6B8A]">
                      {cached !== undefined ? cached.toLocaleString('en-IN') : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Recovery Guidance Footer */}
        <div className="px-6 py-4 border-t border-[#E5ECF6] bg-[#F8FAFD] flex items-start gap-3 text-xs text-[#5C6B8A]">
          <HardDrive className="w-4 h-4 text-[#14204A] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-[#14204A] font-semibold">How crash protection works:</strong>{' '}
            Your browser automatically refreshes a local IndexedDB backup while signed in as Super Admin (and wipes it cleanly when you Sign Out). If the internet drops or the app crashes, you can open or download your Offline HTML book and JSON backup straight from the recovery banner or error screen.
          </p>
        </div>
      </section>
    </div>
  );
};
