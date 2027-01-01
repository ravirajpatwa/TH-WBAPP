import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { CatalogueShareLinkRecord } from '../types';
import {
  buildPublicCatalogueUrl,
  createCatalogueShareLink,
  listCatalogueShareLinks,
  revokeCatalogueShareLink,
} from '../services/catalogueService';

interface ShareCatalogueLinkModalProps {
  open: boolean;
  onClose: () => void;
  totalVisibleItems: number;
  totalPhotographedItems: number;
}

const EXPIRY_OPTIONS: Array<{ label: string; days: number | null }> = [
  { label: 'No Expiry (Recommended)', days: null },
  { label: '7 Days', days: 7 },
  { label: '30 Days', days: 30 },
  { label: '90 Days', days: 90 },
];

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'No expiry';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export const ShareCatalogueLinkModal: React.FC<ShareCatalogueLinkModalProps> = ({
  open,
  onClose,
  totalVisibleItems,
  totalPhotographedItems,
}) => {
  const [links, setLinks] = useState<CatalogueShareLinkRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [label, setLabel] = useState('Thakur Handloom Design Catalogue');
  const [noteForVisitors, setNoteForVisitors] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmRevokeId(null);
    let cancelled = false;
    setLoading(true);
    listCatalogueShareLinks()
      .then((rows) => {
        if (!cancelled) setLinks(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load share links.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async (link: CatalogueShareLinkRecord) => {
    const url = buildPublicCatalogueUrl(link.token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(link.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === link.id ? null : curr));
      }, 2000);
    } catch {
      setError('Could not copy automatically. Please select and copy the URL manually.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await createCatalogueShareLink({
        label: label.trim() || 'Thakur Handloom Design Catalogue',
        noteForVisitors: noteForVisitors.trim(),
        expiresInDays,
      });
      setLinks((prev) => [created, ...prev]);
      setNoteForVisitors('');
      await handleCopy(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create share link.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (link: CatalogueShareLinkRecord) => {
    setRevokingId(link.id);
    setError(null);
    try {
      const updated = await revokeCatalogueShareLink(link.id);
      setLinks((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setConfirmRevokeId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke link.');
    } finally {
      setRevokingId(null);
    }
  };

  const isExpired = (link: CatalogueShareLinkRecord) =>
    Boolean(link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141923]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Share Item Design Catalogue Link"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#141923]/10 bg-[#F7F8FA] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#141923]/10 bg-white px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#596273]">
              Public & Client Access
            </p>
            <h2 className="mt-0.5 font-serif text-xl font-semibold text-[#141923]">
              Share Visual Design Catalogue
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#596273] hover:bg-[#141923]/5 hover:text-[#141923]"
            aria-label="Close share modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Privacy Assurance Strip */}
          <div className="flex items-start gap-3 rounded-xl border border-[#141923]/10 bg-white px-4 py-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B81D38]" />
            <div className="text-xs leading-relaxed text-[#596273]">
              <span className="font-semibold text-[#141923]">Price-Free Visual Lookbook:</span>{' '}
              Shared links show design photos, individual photo captions, and fabric specs only — all commercial rates are strictly hidden. Currently{' '}
              <span className="font-mono font-semibold tabular-nums text-[#141923]">
                {totalVisibleItems}
              </span>{' '}
              active items are published ({totalPhotographedItems} with photos).
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-[#B81D38]/25 bg-[#B81D38]/5 px-4 py-2.5 text-xs font-medium text-[#B81D38]">
              {error}
            </div>
          )}

          {/* Create Form */}
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-[#141923]/10 bg-white p-5 space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#141923]">
                  Catalogue Link Title
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g., Autumn Handloom Showcase"
                  className="mt-1.5 w-full rounded-lg border border-[#141923]/15 bg-[#F7F8FA] px-3 py-2 text-xs text-[#141923] focus:border-[#B81D38] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#141923]">
                  Link Validity
                </label>
                <select
                  value={expiresInDays === null ? 'none' : String(expiresInDays)}
                  onChange={(e) =>
                    setExpiresInDays(e.target.value === 'none' ? null : Number(e.target.value))
                  }
                  className="mt-1.5 w-full rounded-lg border border-[#141923]/15 bg-[#F7F8FA] px-3 py-2 text-xs text-[#141923] focus:border-[#B81D38] focus:bg-white focus:outline-none"
                >
                  {EXPIRY_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.days === null ? 'none' : String(opt.days)}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#141923]">
                Header Note for Buyers <span className="font-normal text-[#596273]">(optional)</span>
              </label>
              <input
                type="text"
                maxLength={360}
                value={noteForVisitors}
                onChange={(e) => setNoteForVisitors(e.target.value)}
                placeholder="e.g., New festive khadi & cotton collection — tap any design to zoom and view weave details."
                className="mt-1.5 w-full rounded-lg border border-[#141923]/15 bg-[#F7F8FA] px-3 py-2 text-xs text-[#141923] focus:border-[#B81D38] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-2 rounded-lg bg-[#B81D38] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9E1730] disabled:opacity-50"
              >
                {creating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                {creating ? 'Generating…' : 'Generate & Copy Link'}
              </button>
            </div>
          </form>

          {/* Issued Links List */}
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-[#596273]">
              Shareable Catalogue Links ({links.length})
            </h3>
            {loading ? (
              <div className="h-24 animate-pulse rounded-xl border border-[#141923]/8 bg-white" />
            ) : links.length === 0 ? (
              <div className="rounded-xl border border-[#141923]/8 bg-white px-5 py-8 text-center text-xs text-[#596273]">
                No public catalogue links created yet. Generate one above to share with buyers.
              </div>
            ) : (
              <div className="space-y-3">
                {links.map((link) => {
                  const expired = isExpired(link);
                  const active = !link.revoked && !expired;
                  const url = buildPublicCatalogueUrl(link.token);
                  const waText = encodeURIComponent(
                    `Explore the ${link.label} from Thakur Handloom:\n${url}`
                  );

                  return (
                    <div
                      key={link.id}
                      className={`rounded-xl border p-4 transition-colors ${
                        active
                          ? 'border-[#141923]/10 bg-white'
                          : 'border-[#141923]/8 bg-[#F7F8FA] opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-semibold text-[#141923]">
                              {link.label}
                            </p>
                            <span
                              className={`text-[11px] font-semibold ${
                                active ? 'text-emerald-700' : 'text-[#596273]'
                              }`}
                            >
                              · {link.revoked ? 'Revoked' : expired ? 'Expired' : 'Active'}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#596273] font-mono tabular-nums">
                            Created {formatShortDate(link.createdAt)} ·{' '}
                            {link.expiresAt ? `Expires ${formatShortDate(link.expiresAt)}` : 'No expiry'} ·{' '}
                            {link.viewCount} {link.viewCount === 1 ? 'view' : 'views'}
                          </p>
                        </div>

                        {active && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopy(link)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#141923] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#232B3A]"
                            >
                              {copiedId === link.id ? (
                                <>
                                  <Check className="h-3 w-3" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy Link
                                </>
                              )}
                            </button>
                            <a
                              href={`https://wa.me/?text=${waText}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#141923]/15 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#141923] hover:bg-[#F7F8FA]"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WhatsApp
                            </a>
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#141923]/15 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#141923] hover:bg-[#F7F8FA]"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Preview
                            </a>
                          </div>
                        )}
                      </div>

                      {active && (
                        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-[#F7F8FA] px-3 py-2">
                          <code className="truncate font-mono text-[11px] text-[#596273]">
                            {url}
                          </code>
                          {confirmRevokeId === link.id ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                disabled={revokingId === link.id}
                                onClick={() => handleRevoke(link)}
                                className="rounded bg-[#B81D38] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#9E1730]"
                              >
                                {revokingId === link.id ? 'Revoking…' : 'Confirm Revoke'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="rounded border border-[#141923]/15 px-2 py-1 text-[11px] text-[#596273]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(link.id)}
                              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#596273] hover:text-[#B81D38]"
                            >
                              <Trash2 className="h-3 w-3" />
                              Revoke
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
