import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  deleteEncryptedIntegrationSecret,
  fetchSecurityStatus,
  saveEncryptedIntegrationSecret,
  type SecurityStatusSnapshot,
} from '../services/securityService';

type SecurityFilterTab = 'all' | 'attention' | 'active';

function formatWindowDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  return `${hrs}h`;
}

function formatShortTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SecurityStatusPanel: React.FC = () => {
  const [snapshot, setSnapshot] = useState<SecurityStatusSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<SecurityFilterTab>('all');

  // Vault editing state (plain-text input kept strictly in transient local React state until submit)
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [secretInput, setSecretInput] = useState('');
  const [savingSlotId, setSavingSlotId] = useState<string | null>(null);
  const [confirmClearSlotId, setConfirmClearSlotId] = useState<string | null>(null);
  const [vaultFeedback, setVaultFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadSnapshot = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const data = await fetchSecurityStatus();
      setSnapshot(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load security status right now.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSnapshot(false);
  }, [loadSnapshot]);

  const handleSaveSecret = async (keyId: string) => {
    const clean = secretInput.trim();
    if (clean.length < 6) {
      setVaultFeedback({
        kind: 'error',
        message: 'Enter at least 6 characters before encrypting and saving.',
      });
      return;
    }
    setSavingSlotId(keyId);
    setVaultFeedback(null);
    try {
      const saved = await saveEncryptedIntegrationSecret(keyId, clean);
      setSecretInput('');
      setEditingSlotId(null);
      setVaultFeedback({
        kind: 'success',
        message: `${saved.label} encrypted with AES-256-GCM and saved (${saved.maskedHint}).`,
      });
      await loadSnapshot(true);
    } catch (err) {
      setVaultFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to encrypt and save integration secret.',
      });
    } finally {
      setSavingSlotId(null);
    }
  };

  const handleClearSecret = async (keyId: string, label: string) => {
    setSavingSlotId(keyId);
    setVaultFeedback(null);
    try {
      await deleteEncryptedIntegrationSecret(keyId);
      setConfirmClearSlotId(null);
      setVaultFeedback({
        kind: 'success',
        message: `Removed stored encrypted secret for ${label}.`,
      });
      await loadSnapshot(true);
    } catch (err) {
      setVaultFeedback({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to remove stored secret.',
      });
    } finally {
      setSavingSlotId(null);
    }
  };

  const filteredApiKeys = useMemo(() => {
    if (!snapshot) return [];
    if (filter === 'attention') {
      return snapshot.apiKeys.filter((k) => !k.configured);
    }
    if (filter === 'active') {
      return snapshot.apiKeys.filter((k) => k.configured);
    }
    return snapshot.apiKeys;
  }, [snapshot, filter]);

  const filteredRateTiers = useMemo(() => {
    if (!snapshot) return [];
    if (filter === 'attention') {
      return snapshot.rateLimiting.tiers.filter((t) => t.totalBlocked > 0);
    }
    return snapshot.rateLimiting.tiers;
  }, [snapshot, filter]);

  if (loading && !snapshot) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="arcline-surface p-4 space-y-2 animate-pulse">
              <div className="h-3 w-28 bg-slate-200 rounded" />
              <div className="h-7 w-16 bg-slate-200 rounded" />
              <div className="h-3 w-36 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
        <div className="arcline-surface p-5 space-y-3 animate-pulse">
          <div className="h-4 w-48 bg-slate-200 rounded" />
          <div className="h-10 w-full bg-slate-100 rounded" />
          <div className="h-10 w-full bg-slate-100 rounded" />
          <div className="h-10 w-full bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (error && !snapshot) {
    return (
      <div className="arcline-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-rose-700">
            Could not load Security & Protection status
          </div>
          <p className="text-xs text-[#5C6B8A]">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => loadSnapshot(false)}
          className="px-4 py-2 text-xs font-medium text-white bg-[#14204A] rounded-lg hover:bg-[#1B2A5E] transition-colors whitespace-nowrap shrink-0"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!snapshot) return null;

  const configuredKeysCount = snapshot.apiKeys.filter((k) => k.configured).length;
  const configuredVaultCount = snapshot.vaultSecrets.filter((v) => v.configured).length;

  return (
    <div className="space-y-6">
      {/* Toolbar: Filter Tabs + Last Checked + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F4F6FA] border border-[#1B2A5E]/12 rounded-lg">
          {(
            [
              { id: 'all', label: 'All Checks' },
              { id: 'attention', label: 'Needs Attention' },
              { id: 'active', label: 'Active Safeguards' },
            ] as Array<{ id: SecurityFilterTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-[#14204A] shadow-sm'
                  : 'text-[#5C6B8A] hover:text-[#14204A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-[#5C6B8A]">
          <span className="font-mono tabular-nums">
            Checked {formatShortTimestamp(snapshot.checkedAtIso)}
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => loadSnapshot(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#14204A] bg-white border border-[#1B2A5E]/18 rounded-lg hover:bg-[#F4F6FA] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing' : 'Refresh Status'}</span>
          </button>
        </div>
      </div>

      {/* Top 4-Column Posture Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Active Rate-Limit Tiers
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {snapshot.rateLimiting.tiers.length}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Trusted proxy IP & per-user guards
          </div>
        </div>

        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Blocked Bursts (Current Uptime)
          </div>
          <div
            className={`text-2xl font-mono tabular-nums font-semibold mt-1 ${
              snapshot.rateLimiting.totalBlockedAcrossAllTiers > 0
                ? 'text-amber-700'
                : 'text-[#14204A]'
            }`}
          >
            {snapshot.rateLimiting.totalBlockedAcrossAllTiers}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Automated floods & over-limit requests
          </div>
        </div>

        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Server Environment Keys
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {configuredKeysCount}/{snapshot.apiKeys.length}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Server-only · 0 keys exposed to browser
          </div>
        </div>

        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Workforce Hashed PIN Coverage
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {snapshot.credentials.workersWithHashedPin}/{snapshot.credentials.totalActiveWorkers}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Salted scrypt · {snapshot.credentials.passwordsStoredInDb} raw passwords
          </div>
        </div>
      </div>

      {/* Section 1: API Keys & Server Secret Boundaries */}
      <section className="arcline-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1B2A5E]/12 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#14204A]">
              API Keys & Server Secret Boundaries
            </h3>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Private credentials are read exclusively on the backend server from Settings → Secrets and never bundled into browser code.
            </p>
          </div>
          <div className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            {configuredKeysCount} Configured · {snapshot.apiKeys.length - configuredKeysCount} Optional / Unset
          </div>
        </div>

        {filteredApiKeys.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#5C6B8A]">
            All server API keys match this filter cleanly.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1B2A5E]/12 bg-[#F4F6FA] text-[11px] font-semibold text-[#5C6B8A]">
                  <th className="py-2.5 px-4">Integration</th>
                  <th className="py-2.5 px-4">Server Secret Variable</th>
                  <th className="py-2.5 px-4">Boundary</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Protection Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1B2A5E]/10 text-xs">
                {filteredApiKeys.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F8FAFD] transition-colors">
                    <td className="py-3 px-4 font-medium text-[#14204A] whitespace-nowrap">
                      {entry.name}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#334155]">
                      {entry.envVars}
                    </td>
                    <td className="py-3 px-4 text-[#5C6B8A] whitespace-nowrap">
                      {entry.storageLocation}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {entry.configured ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <Check className="w-3.5 h-3.5" />
                          <span>Configured</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Not Configured</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#5C6B8A] max-w-md">
                      {entry.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Bot & Bulk-Entry Rate Limiting */}
      <section className="arcline-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1B2A5E]/12 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#14204A]">
              Bot & Bulk-Entry Throttling Policies
            </h3>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Sliding-window request limits and batch-size caps active across every public, authenticated, bulk-import, AI, upload, and dispatch route.
            </p>
          </div>
          <div className="text-xs text-[#5C6B8A] font-mono tabular-nums">
            {snapshot.rateLimiting.tiers.length} Active Tiers · {snapshot.rateLimiting.totalBlockedAcrossAllTiers} Blocked
          </div>
        </div>

        {filteredRateTiers.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#5C6B8A]">
            No rate-limit tiers have recorded blocked bursts yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1B2A5E]/12 bg-[#F4F6FA] text-[11px] font-semibold text-[#5C6B8A]">
                  <th className="py-2.5 px-4">Protected Route Tier</th>
                  <th className="py-2.5 px-4">Scope</th>
                  <th className="py-2.5 px-4">Rate Ceiling</th>
                  <th className="py-2.5 px-4">Batch / Payload Cap</th>
                  <th className="py-2.5 px-4 text-right">Allowed</th>
                  <th className="py-2.5 px-4 text-right">Blocked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1B2A5E]/10 text-xs">
                {filteredRateTiers.map((tier) => (
                  <tr key={tier.id} className="hover:bg-[#F8FAFD] transition-colors">
                    <td className="py-3 px-4 font-medium text-[#14204A]">
                      {tier.label}
                    </td>
                    <td className="py-3 px-4 text-[#5C6B8A] whitespace-nowrap">
                      {tier.scope}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#14204A] whitespace-nowrap">
                      {tier.maxRequests} req / {formatWindowDuration(tier.windowSeconds)}
                    </td>
                    <td className="py-3 px-4 text-[#5C6B8A]">
                      {tier.batchCapLabel}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#334155]">
                      {tier.totalAllowed.toLocaleString('en-IN')}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                        tier.totalBlocked > 0 ? 'text-rose-700' : 'text-[#5C6B8A]'
                      }`}
                    >
                      {tier.totalBlocked.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Recent Blocked Events Footer */}
        <div className="px-5 py-3.5 border-t border-[#1B2A5E]/10 bg-[#FAFBFD]">
          <div className="text-[11px] font-semibold text-[#14204A] mb-2">
            Recent Blocked Bursts
          </div>
          {snapshot.rateLimiting.recentBlockedEvents.length === 0 ? (
            <div className="text-xs text-[#5C6B8A]">
              No requests have been rate-limited or blocked since the last server restart.
            </div>
          ) : (
            <div className="space-y-1.5">
              {snapshot.rateLimiting.recentBlockedEvents.slice(0, 8).map((ev, idx) => (
                <div
                  key={`${ev.timestamp}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#334155]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-rose-700 whitespace-nowrap">
                      Blocked
                    </span>
                    <span aria-hidden="true" className="text-[#5C6B8A]">·</span>
                    <span className="font-medium text-[#14204A] truncate">{ev.tierLabel}</span>
                    <span aria-hidden="true" className="text-[#5C6B8A]">·</span>
                    <span className="font-mono text-[11px] text-[#5C6B8A] truncate">
                      {ev.method} {ev.path}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-[#5C6B8A] whitespace-nowrap">
                    {ev.actorHint} · {formatShortTimestamp(ev.timestamp)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section 3: Passwordless Auth, PIN Hashing & HTTP Hardening */}
      <section className="arcline-surface p-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <h3 className="text-sm font-semibold text-[#14204A]">
                Authentication & PIN Hashing Posture
              </h3>
            </div>
            <div className="text-xs text-[#5C6B8A] space-y-1.5">
              {snapshot.credentials.authModes.map((mode) => (
                <div key={mode} className="flex items-start gap-2">
                  <span className="text-emerald-700 font-semibold mt-0.5">✓</span>
                  <span className="text-[#14204A]">{mode}</span>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-[#1B2A5E]/10 text-xs text-[#5C6B8A] space-y-1">
              <div>
                PIN Algorithm:{' '}
                <span className="font-mono text-[#14204A]">
                  {snapshot.credentials.pinHashAlgorithm}
                </span>
              </div>
              <div>
                Active Workforce Coverage:{' '}
                <span className="font-mono tabular-nums text-[#14204A]">
                  {snapshot.credentials.workersWithHashedPin} custom hashed PINs
                </span>{' '}
                ·{' '}
                <span className="font-mono tabular-nums text-[#5C6B8A]">
                  {snapshot.credentials.workersUsingPhoneFallback} using mobile last-4 fallback
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#14204A]" />
              <h3 className="text-sm font-semibold text-[#14204A]">
                Transport & Server Response Hardening
              </h3>
            </div>
            <div className="text-xs text-[#5C6B8A] space-y-1.5">
              {snapshot.encryption.httpSecurityHeaders.map((item) => (
                <div key={item} className="flex items-start gap-2">
                  <span className="text-emerald-700 font-semibold mt-0.5">✓</span>
                  <span className="text-[#14204A]">{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: AES-256-GCM Encrypted Integration Secret Vault */}
      <section className="arcline-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1B2A5E]/12 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#14204A]" />
              <h3 className="text-sm font-semibold text-[#14204A]">
                Encrypted Integration Secret Vault ({snapshot.encryption.algorithm})
              </h3>
            </div>
            <p className="text-xs text-[#5C6B8A] mt-0.5">
              Optional integration keys stored here are encrypted server-side with AES-256-GCM before saving to PostgreSQL. Plaintext values are never returned to the browser.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#5C6B8A]">
            {configuredVaultCount}/{snapshot.vaultSecrets.length} Stored
          </div>
        </div>

        {!snapshot.encryption.masterKeyConfigured && (
          <div className="px-5 py-3 border-b border-amber-200 bg-amber-50/70 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Preview encryption key active:</span> Add a 32+ character{' '}
              <span className="font-mono">ENCRYPTION_MASTER_KEY</span> in{' '}
              <span className="font-semibold">Settings → Secrets</span> before storing long-term production keys so encrypted vault entries remain decryptable across server restarts.
            </div>
          </div>
        )}

        {vaultFeedback && (
          <div
            className={`px-5 py-3 border-b text-xs font-medium ${
              vaultFeedback.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {vaultFeedback.message}
          </div>
        )}

        <div className="divide-y divide-[#1B2A5E]/10">
          {snapshot.vaultSecrets.map((slot) => {
            const isEditing = editingSlotId === slot.keyId;
            const isSaving = savingSlotId === slot.keyId;
            const isConfirmingClear = confirmClearSlotId === slot.keyId;

            return (
              <div key={slot.keyId} className="px-5 py-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#14204A]">{slot.label}</span>
                      <span aria-hidden="true" className="text-[#5C6B8A]">·</span>
                      {slot.configured ? (
                        <span className="font-mono text-emerald-700 font-medium">
                          Encrypted ({slot.maskedHint})
                        </span>
                      ) : (
                        <span className="text-[#5C6B8A]">Not Stored</span>
                      )}
                    </div>
                    <p className="text-xs text-[#5C6B8A]">{slot.description}</p>
                    {slot.configured && slot.updatedAt && (
                      <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                        Updated {formatShortTimestamp(slot.updatedAt)} by {slot.updatedByName || slot.updatedByEmail}
                      </div>
                    )}
                  </div>

                  {snapshot.isSuperAdmin && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingSlotId(null);
                            setSecretInput('');
                          } else {
                            setEditingSlotId(slot.keyId);
                            setConfirmClearSlotId(null);
                            setSecretInput('');
                            setVaultFeedback(null);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-[#14204A] bg-white border border-[#1B2A5E]/18 rounded-lg hover:bg-[#F4F6FA] transition-colors whitespace-nowrap shrink-0"
                      >
                        {isEditing ? 'Cancel' : slot.configured ? 'Rotate Key' : 'Store Encrypted Key'}
                      </button>

                      {slot.configured && !isConfirmingClear && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmClearSlotId(slot.keyId);
                            setEditingSlotId(null);
                          }}
                          disabled={isSaving}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isEditing && snapshot.isSuperAdmin && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={secretInput}
                      onChange={(e) => setSecretInput(e.target.value)}
                      placeholder={slot.placeholder}
                      className="flex-1 px-3 py-2 text-xs font-mono text-[#14204A] bg-[#F8FAFD] border border-[#1B2A5E]/20 rounded-lg focus:outline-none focus:border-[#14204A]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveSecret(slot.keyId)}
                      disabled={isSaving || secretInput.trim().length < 6}
                      className="px-4 py-2 text-xs font-medium text-white bg-[#14204A] rounded-lg hover:bg-[#1B2A5E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {isSaving ? 'Encrypting…' : 'Encrypt & Save'}
                    </button>
                  </div>
                )}

                {isConfirmingClear && snapshot.isSuperAdmin && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1B2A5E]/10 text-xs">
                    <span className="text-rose-700 font-medium">
                      Permanently delete the encrypted value for {slot.label}?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmClearSlotId(null)}
                        className="px-3 py-1 text-xs font-medium text-[#5C6B8A] bg-white border border-[#1B2A5E]/18 rounded-md hover:bg-[#F4F6FA] whitespace-nowrap"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleClearSecret(slot.keyId, slot.label)}
                        disabled={isSaving}
                        className="px-3 py-1 text-xs font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700 whitespace-nowrap disabled:opacity-60"
                      >
                        {isSaving ? 'Removing…' : 'Confirm Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
