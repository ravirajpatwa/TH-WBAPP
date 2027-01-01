import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';

export interface AuditReasonModalProps {
  open: boolean;
  title: string;
  targetSummary: string;
  actionLabel: string;
  tone?: 'danger' | 'warning';
  presets?: string[];
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

const DEFAULT_PRESETS = [
  'Duplicate entry created by mistake',
  'Authorized cancellation by management',
  'Incorrect party / item data entered',
  'Security review / credential reset request',
];

export const AuditReasonModal: React.FC<AuditReasonModalProps> = ({
  open,
  title,
  targetSummary,
  actionLabel,
  tone = 'danger',
  presets = DEFAULT_PRESETS,
  onConfirm,
  onClose,
}) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
      setSubmitting(false);
    }
  }, [open, title, targetSummary]);

  if (!open) return null;

  const trimmed = reason.trim();
  const canSubmit = trimmed.length >= 4 && !submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (trimmed.length < 4) {
      setError('Please enter an audit reason of at least 4 characters.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onConfirm(trimmed);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete action. Please try again.'
      );
      setSubmitting(false);
    }
  };

  const isDanger = tone === 'danger';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-reason-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-stone-200 bg-white shadow-2xl">
        <div
          className={`h-[3px] w-full ${isDanger ? 'bg-red-600' : 'bg-[#C8102E]'}`}
        />

        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
                isDanger
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-amber-200 bg-amber-50 text-[#C8102E]'
              }`}
            >
              {isDanger ? (
                <ShieldAlert className="h-4.5 w-4.5" />
              ) : (
                <AlertTriangle className="h-4.5 w-4.5" />
              )}
            </div>
            <div>
              <h3
                id="audit-reason-modal-title"
                className="text-base font-semibold text-stone-900"
              >
                {title}
              </h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Mandatory Audit Trail check — this action and your reason will be permanently recorded.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md p-1.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div className="rounded-md border border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Affected Record
            </div>
            <div className="mt-0.5 text-sm font-medium text-stone-900 break-words">
              {targetSummary}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="audit-reason-input"
                className="text-xs font-semibold uppercase tracking-wider text-stone-700"
              >
                Reason for Audit Log <span className="text-red-600">*</span>
              </label>
              <span className="text-[11px] tabular-nums text-stone-400">
                {trimmed.length}/400
              </span>
            </div>
            <textarea
              id="audit-reason-input"
              rows={3}
              maxLength={400}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              placeholder="Explain why this change or deletion is required (min. 4 characters)..."
              className="mt-1.5 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-[#8A96B3] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20"
              autoFocus
            />

            {presets.length > 0 && (
              <div className="mt-2">
                <div className="mb-1.5 text-[11px] font-medium text-stone-500">
                  Quick compliance reasons:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setReason(preset);
                        if (error) setError('');
                      }}
                      className="rounded border border-stone-200 bg-stone-50 px-2.5 py-1 text-left text-xs text-stone-700 transition-colors hover:border-[#C8102E]/50 hover:bg-amber-50/70 hover:text-stone-900"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 pt-3.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className={`rounded-md px-4 py-2 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isDanger
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[#C8102E] hover:bg-[#C8102E]'
              }`}
            >
              {submitting ? 'Recording & Applying...' : actionLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
