import React from 'react';
import {
  getAuditActionLabel,
  getRoleLabel,
  type AuditPackPrintPayload,
} from '../types';

interface PrintableAuditPackProps {
  payload: AuditPackPrintPayload;
}

function formatPrintDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export const PrintableAuditPack: React.FC<PrintableAuditPackProps> = ({ payload }) => {
  const { entries, generatedAtIso, generatedByName, generatedByEmail, scopeSummary, integrityReport } =
    payload;

  return (
    <div className="voucher-sheet bg-white p-6 text-black">
      {/* Formal Header */}
      <div className="border-b-2 border-black pb-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-lg font-bold uppercase tracking-wide">
              Thakur Handloom — OrderBook
            </div>
            <div className="text-xs font-semibold uppercase tracking-wider text-neutral-700">
              Statutory &amp; Internal Audit Trail Pack (Immutable Ledger Extract)
            </div>
          </div>
          <div className="text-right text-[11px] tabular-nums">
            <div>
              <span className="font-semibold">Generated:</span> {formatPrintDate(generatedAtIso)}
            </div>
            <div>
              <span className="font-semibold">Prepared By:</span> {generatedByName} (
              {generatedByEmail})
            </div>
            <div>
              <span className="font-semibold">Records Included:</span> {entries.length}
            </div>
          </div>
        </div>
      </div>

      {/* Scope & Integrity Attestation */}
      <div className="mt-3 grid grid-cols-2 gap-3 border border-neutral-400 p-2.5 text-[11px]">
        <div>
          <div className="font-bold uppercase text-neutral-700">Audit Extract Scope</div>
          <div className="mt-0.5">{scopeSummary}</div>
        </div>
        <div>
          <div className="font-bold uppercase text-neutral-700">
            SHA-256 Hash-Chain Integrity Attestation
          </div>
          <div className="mt-0.5">
            {integrityReport ? (
              integrityReport.status === 'verified' ? (
                <span>
                  <strong>VERIFIED INTACT</strong> — {integrityReport.verifiedCount}/
                  {integrityReport.totalCount} entries ({integrityReport.firstAuditNumber} to{' '}
                  {integrityReport.lastAuditNumber}) checked at{' '}
                  {formatPrintDate(integrityReport.checkedAtIso)}.
                </span>
              ) : integrityReport.status === 'empty' ? (
                <span>No records present in ledger.</span>
              ) : (
                <span>
                  <strong>DISCREPANCY FLAGGED</strong> — {integrityReport.issues.length} issue(s)
                  detected at {formatPrintDate(integrityReport.checkedAtIso)}.
                </span>
              )
            ) : (
              <span>
                Append-only Firestore rules active (update/delete blocked). Run on-screen
                Integrity Check prior to printing for cryptographic attestation.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Chronological Ledger Table */}
      <table className="mt-4 w-full border-collapse text-[10px]">
        <thead>
          <tr className="border-y border-black bg-neutral-100 text-left uppercase">
            <th className="border-x border-neutral-300 px-1.5 py-1.5">Audit #</th>
            <th className="border-r border-neutral-300 px-1.5 py-1.5">Date / Time</th>
            <th className="border-r border-neutral-300 px-1.5 py-1.5">Actor &amp; Role</th>
            <th className="border-r border-neutral-300 px-1.5 py-1.5">Module / Action</th>
            <th className="border-r border-neutral-300 px-1.5 py-1.5">
              Summary, Field Diffs &amp; Reason
            </th>
            <th className="border-r border-neutral-300 px-1.5 py-1.5">SHA-256</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id} className="border-b border-neutral-300 align-top">
              <td className="whitespace-nowrap border-x border-neutral-300 px-1.5 py-1.5 font-mono font-semibold tabular-nums">
                {entry.auditNumber}
              </td>
              <td className="whitespace-nowrap border-r border-neutral-300 px-1.5 py-1.5 tabular-nums">
                {formatPrintDate(entry.createdAtIso)}
              </td>
              <td className="border-r border-neutral-300 px-1.5 py-1.5">
                <div className="font-semibold">{entry.actorName}</div>
                <div className="text-[9px] text-neutral-600">
                  {getRoleLabel(entry.actorRole)} • {entry.actorEmail}
                </div>
              </td>
              <td className="border-r border-neutral-300 px-1.5 py-1.5">
                <div className="font-semibold">{entry.module}</div>
                <div>
                  {getAuditActionLabel(entry.action)} ({entry.severity.toUpperCase()})
                </div>
              </td>
              <td className="border-r border-neutral-300 px-1.5 py-1.5">
                <div className="font-semibold">
                  {entry.entityRef ? `[${entry.entityRef}] ` : ''}
                  {entry.summary}
                </div>
                {entry.changes.length > 0 && (
                  <div className="mt-0.5 text-[9px] text-neutral-700">
                    {entry.changes.map((c, idx) => (
                      <span key={`${c.field}-${idx}`} className="mr-2 inline-block">
                        <strong>{c.field}:</strong> {c.before} → {c.after}
                      </span>
                    ))}
                  </div>
                )}
                {entry.reason && (
                  <div className="mt-0.5 text-[9px] italic">
                    <strong>Reason:</strong> {entry.reason}
                  </div>
                )}
              </td>
              <td className="whitespace-nowrap border-r border-neutral-300 px-1.5 py-1.5 font-mono text-[9px]">
                {entry.entryHash.slice(0, 12)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Statutory Sign-off Footer */}
      <div className="voucher-keep-together mt-8 grid grid-cols-2 gap-12 pt-6 text-[11px]">
        <div>
          <div className="border-t border-black pt-1.5 font-semibold">
            Certified By (Super Admin — Thakur Handloom)
          </div>
          <div className="text-[10px] text-neutral-600">
            {generatedByName} ({generatedByEmail})
          </div>
        </div>
        <div>
          <div className="border-t border-black pt-1.5 font-semibold">
            Verified By (Statutory / Internal Auditor)
          </div>
          <div className="text-[10px] text-neutral-600">Name, Seal &amp; Date</div>
        </div>
      </div>
    </div>
  );
};
