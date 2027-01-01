import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Search,
  X,
} from 'lucide-react';
import type { BackupArchive } from '../utils/backupSchema';
import {
  downloadBackupExcel,
  downloadBackupJson,
  downloadBackupOfflineHtml,
  formatBackupReadableTime,
  loadLocalBackupSnapshot,
} from '../utils/backupEngine';

interface OfflineSnapshotModalProps {
  open: boolean;
  onClose: () => void;
  initialArchive?: BackupArchive | null;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type ViewerTabId =
  | 'orders'
  | 'parties'
  | 'packingSlips'
  | 'baleMovements'
  | 'purchases'
  | 'purchaseOrders'
  | 'looms'
  | 'tasks';

interface RegisterDefinition {
  id: ViewerTabId;
  label: string;
  columns: string[];
  extractRows: (archive: BackupArchive) => string[][];
}

function s(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

function n(v: unknown): number {
  const num = Number(v);
  return Number.isFinite(num) ? num : 0;
}

const REGISTERS: RegisterDefinition[] = [
  {
    id: 'orders',
    label: 'Sales Orders',
    columns: [
      'Global SO#',
      'Party SO#',
      'Date',
      'Party',
      'Status',
      'Ordered',
      'Dispatched',
      'Pending',
      'Amount',
      'Transport / LR',
    ],
    extractRows: (a) =>
      (a.tables.orders || []).map((o) => [
        s(o.globalOrderNumber),
        s(o.partyOrderNumber),
        s(o.orderDate),
        s(o.partyName),
        s(o.status),
        n(o.totalOrderedQty).toLocaleString('en-IN'),
        n(o.totalDispatchedQty).toLocaleString('en-IN'),
        Math.max(0, n(o.totalOrderedQty) - n(o.totalDispatchedQty)).toLocaleString('en-IN'),
        `₹${n(o.totalAmount).toLocaleString('en-IN')}`,
        [s(o.transport), s(o.lrNumber)].filter(Boolean).join(' · '),
      ]),
  },
  {
    id: 'parties',
    label: 'Parties',
    columns: ['Code', 'Party Name', 'City', 'GSTIN', 'Contact', 'Phone', 'Agent', 'Status'],
    extractRows: (a) =>
      (a.tables.parties || []).map((p) => [
        s(p.code),
        s(p.name),
        s(p.city),
        s(p.gstin),
        s(p.contactName),
        s(p.phone),
        s(p.agentName),
        s(p.accountStatus),
      ]),
  },
  {
    id: 'packingSlips',
    label: 'Packing Slips',
    columns: ['Slip #', 'Date', 'Party', 'Order #', 'Qty', 'Bales', 'Grand Total', 'LR #'],
    extractRows: (a) =>
      (a.tables.packingSlips || []).map((ps) => [
        s(ps.serialNumber),
        s(ps.date),
        s(ps.partyName),
        s(ps.orderNumber),
        n(ps.totalQuantity).toLocaleString('en-IN'),
        n(ps.baleCount).toLocaleString('en-IN'),
        `₹${n(ps.grandTotal).toLocaleString('en-IN')}`,
        s(ps.lrNumber),
      ]),
  },
  {
    id: 'baleMovements',
    label: 'Bale Dispatch',
    columns: ['Bale #', 'Date', 'Quality', 'Party', 'Order #', 'Status', 'Transport', 'LR #'],
    extractRows: (a) =>
      (a.tables.baleMovements || []).map((b) => [
        s(b.baleNumber),
        s(b.movementDate),
        s(b.quality),
        s(b.partyName),
        s(b.orderNumber),
        s(b.status),
        s(b.transport),
        s(b.lrNumber),
      ]),
  },
  {
    id: 'purchases',
    label: 'Purchases',
    columns: ['Entry #', 'Date', 'Godown', 'Vendor', 'Chalan #', 'Invoice #', 'Qty', 'Amount', 'Status'],
    extractRows: (a) =>
      (a.tables.purchases || []).map((p) => [
        s(p.entryNumber),
        s(p.purchaseDate),
        s(p.godown),
        s(p.vendorName),
        s(p.chalanNumber),
        s(p.invoiceNumber),
        n(p.totalQuantity).toLocaleString('en-IN'),
        `₹${n(p.totalAmount).toLocaleString('en-IN')}`,
        s(p.status),
      ]),
  },
  {
    id: 'purchaseOrders',
    label: 'Purchase Orders',
    columns: ['PO #', 'Date', 'Godown', 'Vendor', 'Linked SO#', 'Qty', 'Amount', 'Status'],
    extractRows: (a) =>
      (a.tables.purchaseOrders || []).map((po) => [
        s(po.poNumber),
        s(po.poDate),
        s(po.godown),
        s(po.vendorName),
        s(po.salesOrderNumber),
        n(po.totalQuantity).toLocaleString('en-IN'),
        `₹${n(po.totalAmount).toLocaleString('en-IN')}`,
        s(po.status),
      ]),
  },
  {
    id: 'looms',
    label: 'Looms',
    columns: ['Unit', 'Loom #', 'Quality', 'Shade', 'Beam #', 'Operator', 'Status'],
    extractRows: (a) =>
      (a.tables.looms || []).map((l) => [
        s(l.unit),
        s(l.loomNumber),
        s(l.runningQuality),
        s(l.runningQualityShade),
        s(l.beamNumber),
        s(l.operatorName || l.dayShiftOperator),
        s(l.status),
      ]),
  },
  {
    id: 'tasks',
    label: 'My Day Tasks',
    columns: ['Title', 'Bucket', 'Status', 'Priority', 'Due Date', 'Linked Voucher'],
    extractRows: (a) =>
      (a.tables.tasks || []).map((t) => [
        s(t.title),
        s(t.bucket),
        s(t.status),
        s(t.priority),
        [s(t.dueDate), s(t.dueTime)].filter(Boolean).join(' '),
        s(t.linkedEntityLabel),
      ]),
  },
];

export const OfflineSnapshotModal: React.FC<OfflineSnapshotModalProps> = ({
  open,
  onClose,
  initialArchive,
  onNotify,
}) => {
  const [archive, setArchive] = useState<BackupArchive | null>(initialArchive || null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<ViewerTabId>('orders');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialArchive) {
      setArchive(initialArchive);
      return;
    }
    let cancelled = false;
    setLoading(true);
    loadLocalBackupSnapshot()
      .then((snap) => {
        if (!cancelled) setArchive(snap);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, initialArchive]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const activeRegister = useMemo(
    () => REGISTERS.find((r) => r.id === activeTab) || REGISTERS[0],
    [activeTab]
  );

  const allRows = useMemo(() => {
    if (!archive) return [];
    return activeRegister.extractRows(archive);
  }, [archive, activeRegister]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter((row) =>
      row.some((cell) => cell.toLowerCase().includes(q))
    );
  }, [allRows, searchQuery]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[95] bg-[#0E1738]/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Read-Only Local Crash Backup Viewer"
    >
      <div className="w-full max-w-[1280px] h-[90vh] bg-white border border-[#D5DDEC] rounded-xl flex flex-col overflow-hidden">
        <div className="h-[3px] w-full trairanga-bar shrink-0" aria-hidden="true" />

        {/* Modal Header */}
        <header className="px-5 py-4 bg-[#14204A] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold tracking-tight text-white">
              Local Browser Backup Viewer (Read-Only)
            </h2>
            <p className="text-xs text-[#C5D2EC] mt-0.5 font-mono tabular-nums">
              {archive
                ? `Snapshot ${formatBackupReadableTime(archive.exportedAt)} · ${archive.totalRecords.toLocaleString('en-IN')} records · SHA-256 ${archive.checksumSha256.slice(0, 14)}`
                : 'Reading cached IndexedDB snapshot from this browser'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {archive && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const file = downloadBackupOfflineHtml(archive);
                    onNotify?.(`Downloaded offline viewer: ${file}`, 'success');
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 border border-white/20 text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Offline HTML</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const file = downloadBackupExcel(archive);
                    onNotify?.(`Downloaded Excel backup: ${file}`, 'success');
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 border border-white/20 text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const file = downloadBackupJson(archive);
                    onNotify?.(`Downloaded JSON restore archive: ${file}`, 'success');
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium bg-[#C8102E] hover:bg-[#A51931] text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Restore JSON</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close local backup viewer"
              className="p-2 rounded-lg text-[#C5D2EC] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        {loading ? (
          <div className="flex-1 flex items-center justify-center p-10 text-sm text-[#5C6B8A]">
            Loading cached snapshot from browser storage…
          </div>
        ) : !archive ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
            <HardDrive className="w-8 h-8 text-[#8A96B3]" />
            <div className="text-sm font-semibold text-[#14204A]">
              No local crash cache found on this device
            </div>
            <p className="text-xs text-[#5C6B8A] max-w-md">
              Connect to the server as Super Admin to automatically cache a local snapshot in this browser, or open a previously downloaded Offline HTML file from your computer.
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Register Tabs & Search */}
            <div className="px-5 py-3 border-b border-[#E5ECF6] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-1 flex-wrap">
                {REGISTERS.map((reg) => {
                  const count = (archive.tables[reg.id] || []).length;
                  const active = reg.id === activeTab;
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => setActiveTab(reg.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#14204A] text-white'
                          : 'bg-white border border-[#D5DDEC] text-[#37446B] hover:bg-[#EEF2F8]'
                      }`}
                    >
                      {reg.label}{' '}
                      <span className="font-mono tabular-nums opacity-80">
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Search ${activeRegister.label.toLowerCase()}…`}
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#D5DDEC] rounded-lg text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#1B2A5E]"
                />
              </div>
            </div>

            {/* Table Area */}
            <div className="flex-1 overflow-auto">
              {filteredRows.length === 0 ? (
                <div className="p-12 text-center text-xs text-[#5C6B8A]">
                  No matching rows in {activeRegister.label}.
                </div>
              ) : (
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#F2F5FB] border-b border-[#D5DDEC] z-10">
                    <tr>
                      {activeRegister.columns.map((col) => (
                        <th
                          key={col}
                          className="text-left px-3.5 py-2.5 font-semibold text-[#14204A] whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F8]">
                    {filteredRows.slice(0, 600).map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-[#F8FAFE]">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="px-3.5 py-2.5 text-[#1E293B] font-mono tabular-nums whitespace-nowrap max-w-[260px] truncate"
                            title={cell}
                          >
                            {cell || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <footer className="px-5 py-2.5 border-t border-[#E5ECF6] bg-[#F8FAFD] flex items-center justify-between text-xs text-[#5C6B8A] font-mono tabular-nums shrink-0">
              <span>
                Showing {Math.min(filteredRows.length, 600)} of {filteredRows.length} matching records
              </span>
              <span>Offline Read-Only Mirror · Super Admin Session</span>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
};
