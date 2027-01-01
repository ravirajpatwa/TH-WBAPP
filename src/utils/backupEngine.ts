import * as XLSX from 'xlsx';
import {
  BACKUP_FORMAT_VERSION,
  BACKUP_TABLE_KEYS,
  BACKUP_TABLE_SPECS,
  canonicalizeBackupTablesJson,
  computeBackupCounts,
  type BackupArchive,
  type BackupTableCounts,
  type BackupTableKey,
} from './backupSchema';

const IDB_NAME = 'orderbook_crash_backup_v1';
const IDB_STORE = 'snapshots';
const IDB_KEY = 'latest';
const META_STORAGE_KEY = 'orderbook_backup_meta_v1';

export type BackupExportFormat = 'json' | 'xlsx' | 'html';

export interface LocalBackupMeta {
  cachedAt: string;
  exportedAt: string;
  exportedByEmail: string;
  exportedByName: string;
  totalRecords: number;
  sizeBytes: number;
  checksumSha256: string;
  counts: BackupTableCounts;
  lastManualDownloadAt: string;
  lastManualDownloadFormat: BackupExportFormat | '';
}

export interface ParsedBackupVerification {
  archive: BackupArchive;
  checksumValid: boolean;
  hasChecksum: boolean;
  computedChecksum: string;
  counts: BackupTableCounts;
  totalRecords: number;
  warnings: string[];
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatBackupFileTimestamp(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${safe.getFullYear()}-${pad(safe.getMonth() + 1)}-${pad(safe.getDate())}_${pad(
    safe.getHours()
  )}-${pad(safe.getMinutes())}`;
}

export function formatBackupReadableTime(iso?: string): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function computeBackupChecksumBrowser(
  tables: Partial<Record<BackupTableKey, unknown>>
): Promise<string> {
  const canonical = canonicalizeBackupTablesJson(tables);
  const bytes = new TextEncoder().encode(canonical);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

function openBackupDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local backup store.'));
  });
}

export function readLocalBackupMeta(): LocalBackupMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalBackupMeta;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalBackupMeta(meta: LocalBackupMeta): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

export function recordManualBackupDownload(
  format: BackupExportFormat
): LocalBackupMeta | null {
  const existing = readLocalBackupMeta();
  const nowIso = new Date().toISOString();
  const emptyCounts = {} as BackupTableCounts;
  for (const key of BACKUP_TABLE_KEYS) emptyCounts[key] = 0;

  const updated: LocalBackupMeta = existing
    ? {
        ...existing,
        lastManualDownloadAt: nowIso,
        lastManualDownloadFormat: format,
      }
    : {
        cachedAt: '',
        exportedAt: nowIso,
        exportedByEmail: '',
        exportedByName: '',
        totalRecords: 0,
        sizeBytes: 0,
        checksumSha256: '',
        counts: emptyCounts,
        lastManualDownloadAt: nowIso,
        lastManualDownloadFormat: format,
      };
  writeLocalBackupMeta(updated);
  return updated;
}

export async function saveLocalBackupSnapshot(
  archive: BackupArchive
): Promise<LocalBackupMeta> {
  const serialized = JSON.stringify(archive);
  const sizeBytes = new TextEncoder().encode(serialized).length;
  const cachedAt = new Date().toISOString();
  const existingMeta = readLocalBackupMeta();

  try {
    const idb = await openBackupDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(archive, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to write backup snapshot.'));
    });
    idb.close();
  } catch {
    // IndexedDB unavailable (e.g. private browsing); metadata still tracked gracefully
  }

  const meta: LocalBackupMeta = {
    cachedAt,
    exportedAt: archive.exportedAt,
    exportedByEmail: archive.exportedByEmail,
    exportedByName: archive.exportedByName,
    totalRecords: archive.totalRecords,
    sizeBytes,
    checksumSha256: archive.checksumSha256,
    counts: archive.counts,
    lastManualDownloadAt: existingMeta?.lastManualDownloadAt || '',
    lastManualDownloadFormat: existingMeta?.lastManualDownloadFormat || '',
  };
  writeLocalBackupMeta(meta);
  return meta;
}

export async function loadLocalBackupSnapshot(): Promise<BackupArchive | null> {
  try {
    const idb = await openBackupDb();
    const data = await new Promise<BackupArchive | null>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as BackupArchive) || null);
      req.onerror = () => reject(req.error || new Error('Failed to read local backup.'));
    });
    idb.close();
    if (!data || data.formatVersion !== BACKUP_FORMAT_VERSION || !data.tables) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export async function clearLocalBackupSnapshot(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(META_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  try {
    const idb = await openBackupDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore
  }
}

export async function parseAndVerifyBackupFile(
  file: File
): Promise<ParsedBackupVerification> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON. Please select an OrderBook .json backup file.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup archive structure.');
  }

  const candidate = parsed as Partial<BackupArchive>;
  if (candidate.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error(
      `Unsupported backup format (${String(candidate.formatVersion || 'unknown')}). Expected ${BACKUP_FORMAT_VERSION}.`
    );
  }
  if (!candidate.tables || typeof candidate.tables !== 'object') {
    throw new Error('Backup file is missing the database tables payload.');
  }

  const { counts, totalRecords } = computeBackupCounts(candidate.tables);
  const computedChecksum = await computeBackupChecksumBrowser(candidate.tables);
  const declaredChecksum =
    typeof candidate.checksumSha256 === 'string'
      ? candidate.checksumSha256.trim().toLowerCase()
      : '';
  const hasChecksum = declaredChecksum.length > 0;
  const checksumValid =
    !hasChecksum || !computedChecksum || declaredChecksum === computedChecksum;

  const warnings: string[] = [];
  if (!hasChecksum) {
    warnings.push('No SHA-256 checksum header found in this archive.');
  } else if (!checksumValid) {
    warnings.push(
      'SHA-256 checksum mismatch detected. This file may have been edited or truncated.'
    );
  }
  if (totalRecords === 0) {
    warnings.push('This backup archive contains 0 records across all tables.');
  }

  const normalizedTables = {} as BackupArchive['tables'];
  for (const key of BACKUP_TABLE_KEYS) {
    const raw = (candidate.tables as Record<string, unknown>)[key];
    normalizedTables[key] = Array.isArray(raw)
      ? (raw as Record<string, unknown>[])
      : [];
  }

  const archive: BackupArchive = {
    formatVersion: BACKUP_FORMAT_VERSION,
    appName: String(candidate.appName || 'Thakur Handloom OrderBook'),
    exportedAt: String(candidate.exportedAt || ''),
    exportedByEmail: String(candidate.exportedByEmail || ''),
    exportedByName: String(candidate.exportedByName || ''),
    checksumSha256: declaredChecksum || computedChecksum,
    totalRecords,
    counts,
    tables: normalizedTables,
  };

  return {
    archive,
    checksumValid,
    hasChecksum,
    computedChecksum,
    counts,
    totalRecords,
    warnings,
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBackupJson(
  archive: BackupArchive,
  filenamePrefix = 'OrderBook_Full_Backup'
): string {
  const filename = `${filenamePrefix}_${formatBackupFileTimestamp(archive.exportedAt)}.json`;
  const blob = new Blob([JSON.stringify(archive, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, filename);
  return filename;
}

function strVal(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return '';
  }
}

function numVal(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function summarizeOrderLines(raw: unknown): string {
  if (!Array.isArray(raw) || raw.length === 0) return '';
  return raw
    .map((line) => {
      if (!line || typeof line !== 'object') return '';
      const l = line as Record<string, unknown>;
      const name = strVal(l.itemName || l.quality || l.sku);
      const shade = strVal(l.shade);
      const qty = numVal(l.orderedQty || l.quantity);
      const unit = strVal(l.unit);
      return `${name}${shade ? ` (${shade})` : ''}: ${qty}${unit ? ` ${unit}` : ''}`;
    })
    .filter(Boolean)
    .join('; ');
}

function appendSheet(
  wb: XLSX.WorkBook,
  sheetName: string,
  rows: Record<string, string | number | boolean>[]
) {
  const safeName = sheetName.slice(0, 31);
  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([['No records in this module']]);
  if (rows.length > 0) {
    const cols = Object.keys(rows[0]).map((key) => {
      const maxLen = Math.min(
        42,
        Math.max(
          key.length + 2,
          ...rows.slice(0, 60).map((r) => String(r[key] ?? '').length + 2)
        )
      );
      return { wch: Math.max(10, maxLen) };
    });
    ws['!cols'] = cols;
  }
  XLSX.utils.book_append_sheet(wb, ws, safeName);
}

/**
 * Generates an office-ready multi-sheet Excel workbook (.xlsx).
 * Sensitive internal hashes (e.g. attendancePinHash) are stripped automatically.
 */
export function downloadBackupExcel(archive: BackupArchive): string {
  const wb = XLSX.utils.book_new();
  const t = archive.tables;

  // 1. Summary Sheet
  const summaryRows = BACKUP_TABLE_SPECS.map((spec) => ({
    Module: spec.label,
    Domain: spec.domain,
    Records: archive.counts[spec.key] ?? (t[spec.key]?.length || 0),
    ExportedAt: formatBackupReadableTime(archive.exportedAt),
    ExportedBy: archive.exportedByEmail || 'Super Admin',
  }));
  appendSheet(wb, 'Summary', summaryRows);

  // 2. Sales Orders
  appendSheet(
    wb,
    'Sales Orders',
    (t.orders || []).map((o) => ({
      'Global SO#': strVal(o.globalOrderNumber),
      'Party SO#': strVal(o.partyOrderNumber),
      Date: strVal(o.orderDate),
      'Due Date': strVal(o.dueDate),
      Party: strVal(o.partyName),
      Agent: strVal(o.agentName),
      Status: strVal(o.status),
      Stage: strVal(o.productionStage),
      Priority: strVal(o.priority),
      'Ordered Qty': numVal(o.totalOrderedQty),
      'Dispatched Qty': numVal(o.totalDispatchedQty),
      'Pending Qty': Math.max(0, numVal(o.totalOrderedQty) - numVal(o.totalDispatchedQty)),
      'Total Amount': numVal(o.totalAmount),
      Transport: strVal(o.transport),
      'LR Number': strVal(o.lrNumber),
      'Invoice Number': strVal(o.invoiceNumber),
      Items: summarizeOrderLines(o.lineItems),
      Notes: strVal(o.notes),
    }))
  );

  // 3. Parties
  appendSheet(
    wb,
    'Parties',
    (t.parties || []).map((p) => ({
      Code: strVal(p.code),
      'Party Name': strVal(p.name),
      City: strVal(p.city),
      'City Code': strVal(p.cityCode),
      GSTIN: strVal(p.gstin),
      Contact: strVal(p.contactName),
      Phone: strVal(p.phone),
      Agent: strVal(p.agentName),
      Transport: strVal(p.preferredTransport),
      Station: strVal(p.bookingStation),
      Status: strVal(p.accountStatus),
      'Portal Gmail': strVal(p.portalGmail),
    }))
  );

  // 4. Agents
  appendSheet(
    wb,
    'Agents',
    (t.agents || []).map((a) => ({
      Code: strVal(a.code),
      Name: strVal(a.name),
      Phone: strVal(a.phone),
      City: strVal(a.city),
      Territory: strVal(a.territory),
      'Commission %': numVal(a.commissionPct),
      Status: strVal(a.approvalStatus),
      'Portal Gmail': strVal(a.portalGmail),
    }))
  );

  // 5. Items Catalog
  appendSheet(
    wb,
    'Items Catalog',
    (t.items || []).map((i) => ({
      SKU: strVal(i.sku),
      Code: strVal(i.itemCode),
      Name: strVal(i.name),
      Category: strVal(i.category),
      Group: strVal(i.group),
      Fabrics: strVal(i.fabrics),
      GSM: strVal(i.gsm),
      Unit: strVal(i.unit),
      'Default Rate': numVal(i.defaultRate),
      Status: strVal(i.itemStatus),
    }))
  );

  // 6. Packing Slips
  appendSheet(
    wb,
    'Packing Slips',
    (t.packingSlips || []).map((ps) => ({
      'Slip #': strVal(ps.serialNumber),
      'Party Slip #': strVal(ps.partySerialNumber),
      Date: strVal(ps.date),
      Party: strVal(ps.partyName),
      'Order #': strVal(ps.orderNumber),
      'Total Qty': numVal(ps.totalQuantity),
      Bales: numVal(ps.baleCount),
      'Grand Total': numVal(ps.grandTotal),
      Transport: strVal(ps.transport),
      'LR Number': strVal(ps.lrNumber),
      Supervisor: strVal(ps.packingSupervisor),
      Remarks: strVal(ps.remarks),
    }))
  );

  // 7. Bale Movements
  appendSheet(
    wb,
    'Bale Movements',
    (t.baleMovements || []).map((b) => ({
      'Bale #': strVal(b.baleNumber),
      Date: strVal(b.movementDate),
      Quality: strVal(b.quality),
      Party: strVal(b.partyName),
      'Order #': strVal(b.orderNumber),
      'Slip #': strVal(b.packingSlipNumber),
      Status: strVal(b.status),
      Transport: strVal(b.transport),
      'LR #': strVal(b.lrNumber),
      Invoice: strVal(b.invoiceNumber),
      Supervisor: strVal(b.supervisor),
      Remarks: strVal(b.remarks),
    }))
  );

  // 8. Pricelists
  appendSheet(
    wb,
    'Pricelists',
    (t.pricelists || []).map((pl) => ({
      'Pricelist #': strVal(pl.pricelistNumber),
      Name: strVal(pl.name),
      Created: strVal(pl.createdDate),
      'Valid Until': strVal(pl.validUntil),
      Status: strVal(pl.status),
      'Payment Terms': strVal(pl.paymentTerms),
      Parties: Array.isArray(pl.partyNames) ? pl.partyNames.join(', ') : '',
      Remarks: strVal(pl.remarks),
    }))
  );

  // 9. Vendors
  appendSheet(
    wb,
    'Vendors',
    (t.vendors || []).map((v) => ({
      Code: strVal(v.code),
      Name: strVal(v.name),
      'Market / City': strVal(v.marketOrCity),
      GSTIN: strVal(v.gstin),
      Contact: strVal(v.contactName),
      Phone: strVal(v.phone),
      Status: strVal(v.status),
    }))
  );

  // 10. Purchases
  appendSheet(
    wb,
    'Purchases',
    (t.purchases || []).map((p) => ({
      'Entry #': strVal(p.entryNumber),
      Date: strVal(p.purchaseDate),
      Godown: strVal(p.godown),
      Vendor: strVal(p.vendorName),
      'PO #': strVal(p.purchaseOrderNumber),
      'Chalan #': strVal(p.chalanNumber),
      'Invoice #': strVal(p.invoiceNumber),
      'Total Qty': numVal(p.totalQuantity),
      'Total Amount': numVal(p.totalAmount),
      Status: strVal(p.status),
      'Received By': strVal(p.goodsReceivedBy),
      Remarks: strVal(p.remarks),
    }))
  );

  // 11. Purchase Orders
  appendSheet(
    wb,
    'Purchase Orders',
    (t.purchaseOrders || []).map((po) => ({
      'PO #': strVal(po.poNumber),
      Date: strVal(po.poDate),
      'Expected Delivery': strVal(po.expectedDeliveryDate),
      Godown: strVal(po.godown),
      Vendor: strVal(po.vendorName),
      'Linked SO#': strVal(po.salesOrderNumber),
      'Total Qty': numVal(po.totalQuantity),
      'Total Amount': numVal(po.totalAmount),
      Status: strVal(po.status),
      Remarks: strVal(po.remarks),
    }))
  );

  // 12. Looms
  appendSheet(
    wb,
    'Looms',
    (t.looms || []).map((l) => ({
      Unit: strVal(l.unit),
      'Loom #': strVal(l.loomNumber),
      Type: strVal(l.loomType),
      Quality: strVal(l.runningQuality),
      Shade: strVal(l.runningQualityShade),
      'Beam #': strVal(l.beamNumber),
      Operator: strVal(l.operatorName || l.dayShiftOperator),
      Supervisor: strVal(l.supervisorName),
      Status: strVal(l.status),
      Remarks: strVal(l.remarks),
    }))
  );

  // 13. Warp Beams
  appendSheet(
    wb,
    'Warp Beams',
    (t.warpBeams || []).map((w) => ({
      'Beam #': strVal(w.beamNumber),
      Date: strVal(w.beamDate),
      Unit: strVal(w.millUnit),
      Quality: strVal(w.quality),
      Status: strVal(w.status),
      Length: numVal(w.length),
      'Net Weight': numVal(w.netWeight),
      'Loom #': strVal(w.loomNumber),
      Warper: strVal(w.warperName),
      Remarks: strVal(w.remarks),
    }))
  );

  // 14. Production Logs
  appendSheet(
    wb,
    'Production Logs',
    (t.loomProductionLogs || []).map((log) => ({
      Date: strVal(log.logDate),
      Shift: strVal(log.shift),
      Unit: strVal(log.unit),
      'Loom #': strVal(log.loomNumber),
      Quality: strVal(log.runningQuality),
      'Produced Qty': numVal(log.producedQty),
      UnitType: strVal(log.outputUnit),
      Operator: strVal(log.operatorName),
      Supervisor: strVal(log.supervisorName),
    }))
  );

  // 15. Duties
  appendSheet(
    wb,
    'Duties',
    (t.dutyAssignments || []).map((d) => ({
      'Duty #': strVal(d.dutyNumber),
      Title: strVal(d.title),
      Category: strVal(d.dutyCategory),
      Date: strVal(d.dutyDate),
      Due: strVal(d.dueDate),
      Priority: strVal(d.priority),
      Status: strVal(d.status),
      'Linked Ref': strVal(d.linkedRefNumber),
      Instructions: strVal(d.instructions),
    }))
  );

  // 16. Attendance
  appendSheet(
    wb,
    'Attendance',
    (t.attendanceRecords || []).map((a) => ({
      Date: strVal(a.attendanceDate),
      Code: strVal(a.workerCode),
      Worker: strVal(a.workerName),
      Department: strVal(a.department),
      Shift: strVal(a.shift),
      Status: strVal(a.status),
      'In Time': strVal(a.inTime),
      'Out Time': strVal(a.outTime),
      'Work Hours': numVal(a.workHours),
      'OT Hours': numVal(a.overtimeHours),
      Remarks: strVal(a.remarks),
    }))
  );

  // 17. My Day Tasks
  appendSheet(
    wb,
    'My Day Tasks',
    (t.tasks || []).map((tk) => ({
      Title: strVal(tk.title),
      Bucket: strVal(tk.bucket),
      Status: strVal(tk.status),
      Priority: strVal(tk.priority),
      'Due Date': strVal(tk.dueDate),
      'Due Time': strVal(tk.dueTime),
      Assignee: strVal(tk.assigneeName),
      'Linked Voucher': strVal(tk.linkedEntityLabel),
      Notes: strVal(tk.notes),
    }))
  );

  // 18. Masters (sanitized - never exports attendancePinHash)
  appendSheet(
    wb,
    'Masters',
    (t.masters || []).map((m) => ({
      Category: strVal(m.category),
      Code: strVal(m.code),
      Name: strVal(m.name),
      Department: strVal(m.department),
      Designation: strVal(m.designation),
      Phone: strVal(m.phone),
      Email: strVal(m.email),
      City: strVal(m.city),
      Status: strVal(m.status),
    }))
  );

  // 19. CRM Tickets
  appendSheet(
    wb,
    'CRM Tickets',
    (t.tickets || []).map((tk) => ({
      'Ticket #': strVal(tk.ticketNumber),
      Party: strVal(tk.partyName),
      'Order Ref': strVal(tk.orderRef),
      Category: strVal(tk.category),
      Priority: strVal(tk.priority),
      Status: strVal(tk.status),
      Subject: strVal(tk.subject),
      Resolution: strVal(tk.resolutionSummary),
    }))
  );

  // 20. Audit Trail
  appendSheet(
    wb,
    'Audit Trail',
    (t.auditLogs || []).map((a) => ({
      'Audit #': strVal(a.auditNumber),
      Timestamp: strVal(a.createdAtIso),
      Module: strVal(a.module),
      Action: strVal(a.action),
      Severity: strVal(a.severity),
      Entity: strVal(a.entityRef || a.entityType),
      Summary: strVal(a.summary),
      Reason: strVal(a.reason),
      Actor: strVal(a.actorName || a.actorEmail),
      Role: strVal(a.actorRole),
    }))
  );

  const filename = `OrderBook_Backup_Workbook_${formatBackupFileTimestamp(archive.exportedAt)}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

function escapeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Generates a completely self-contained, zero-dependency offline HTML viewer.
 * All dynamic business fields are embedded as escaped JSON and rendered exclusively
 * via safe DOM text nodes (`textContent`) so the file is safe and works with zero internet.
 */
export function downloadBackupOfflineHtml(archive: BackupArchive): string {
  const t = archive.tables;

  const registers = [
    {
      id: 'orders',
      label: 'Sales Orders',
      columns: [
        'Global SO#',
        'Party SO#',
        'Date',
        'Party',
        'Status',
        'Stage',
        'Ordered',
        'Dispatched',
        'Pending',
        'Amount',
        'Transport / LR',
      ],
      rows: (t.orders || []).map((o) => [
        strVal(o.globalOrderNumber),
        strVal(o.partyOrderNumber),
        strVal(o.orderDate),
        strVal(o.partyName),
        strVal(o.status),
        strVal(o.productionStage),
        numVal(o.totalOrderedQty).toLocaleString('en-IN'),
        numVal(o.totalDispatchedQty).toLocaleString('en-IN'),
        Math.max(0, numVal(o.totalOrderedQty) - numVal(o.totalDispatchedQty)).toLocaleString('en-IN'),
        `₹${numVal(o.totalAmount).toLocaleString('en-IN')}`,
        [strVal(o.transport), strVal(o.lrNumber)].filter(Boolean).join(' · '),
      ]),
    },
    {
      id: 'parties',
      label: 'Parties',
      columns: ['Code', 'Party Name', 'City', 'GSTIN', 'Contact', 'Phone', 'Agent', 'Transport', 'Status'],
      rows: (t.parties || []).map((p) => [
        strVal(p.code),
        strVal(p.name),
        strVal(p.city),
        strVal(p.gstin),
        strVal(p.contactName),
        strVal(p.phone),
        strVal(p.agentName),
        strVal(p.preferredTransport),
        strVal(p.accountStatus),
      ]),
    },
    {
      id: 'packingSlips',
      label: 'Packing Slips',
      columns: ['Slip #', 'Date', 'Party', 'Order #', 'Qty', 'Bales', 'Total', 'Transport', 'LR #'],
      rows: (t.packingSlips || []).map((ps) => [
        strVal(ps.serialNumber),
        strVal(ps.date),
        strVal(ps.partyName),
        strVal(ps.orderNumber),
        numVal(ps.totalQuantity).toLocaleString('en-IN'),
        numVal(ps.baleCount).toLocaleString('en-IN'),
        `₹${numVal(ps.grandTotal).toLocaleString('en-IN')}`,
        strVal(ps.transport),
        strVal(ps.lrNumber),
      ]),
    },
    {
      id: 'baleMovements',
      label: 'Bale Dispatch',
      columns: ['Bale #', 'Date', 'Quality', 'Party', 'Order #', 'Slip #', 'Status', 'Transport', 'LR #'],
      rows: (t.baleMovements || []).map((b) => [
        strVal(b.baleNumber),
        strVal(b.movementDate),
        strVal(b.quality),
        strVal(b.partyName),
        strVal(b.orderNumber),
        strVal(b.packingSlipNumber),
        strVal(b.status),
        strVal(b.transport),
        strVal(b.lrNumber),
      ]),
    },
    {
      id: 'purchases',
      label: 'Purchases',
      columns: ['Entry #', 'Date', 'Godown', 'Vendor', 'PO #', 'Chalan #', 'Invoice #', 'Qty', 'Amount', 'Status'],
      rows: (t.purchases || []).map((p) => [
        strVal(p.entryNumber),
        strVal(p.purchaseDate),
        strVal(p.godown),
        strVal(p.vendorName),
        strVal(p.purchaseOrderNumber),
        strVal(p.chalanNumber),
        strVal(p.invoiceNumber),
        numVal(p.totalQuantity).toLocaleString('en-IN'),
        `₹${numVal(p.totalAmount).toLocaleString('en-IN')}`,
        strVal(p.status),
      ]),
    },
    {
      id: 'purchaseOrders',
      label: 'Purchase Orders',
      columns: ['PO #', 'Date', 'Expected', 'Godown', 'Vendor', 'Linked SO#', 'Qty', 'Amount', 'Status'],
      rows: (t.purchaseOrders || []).map((po) => [
        strVal(po.poNumber),
        strVal(po.poDate),
        strVal(po.expectedDeliveryDate),
        strVal(po.godown),
        strVal(po.vendorName),
        strVal(po.salesOrderNumber),
        numVal(po.totalQuantity).toLocaleString('en-IN'),
        `₹${numVal(po.totalAmount).toLocaleString('en-IN')}`,
        strVal(po.status),
      ]),
    },
    {
      id: 'items',
      label: 'Items Catalog',
      columns: ['SKU', 'Code', 'Quality Name', 'Category', 'Fabrics', 'GSM', 'Unit', 'Rate', 'Status'],
      rows: (t.items || []).map((i) => [
        strVal(i.sku),
        strVal(i.itemCode),
        strVal(i.name),
        strVal(i.category),
        strVal(i.fabrics),
        strVal(i.gsm),
        strVal(i.unit),
        `₹${numVal(i.defaultRate).toLocaleString('en-IN')}`,
        strVal(i.itemStatus),
      ]),
    },
    {
      id: 'looms',
      label: 'Looms & Beams',
      columns: ['Unit', 'Loom #', 'Type', 'Quality', 'Shade', 'Beam #', 'Operator', 'Supervisor', 'Status'],
      rows: (t.looms || []).map((l) => [
        strVal(l.unit),
        strVal(l.loomNumber),
        strVal(l.loomType),
        strVal(l.runningQuality),
        strVal(l.runningQualityShade),
        strVal(l.beamNumber),
        strVal(l.operatorName || l.dayShiftOperator),
        strVal(l.supervisorName),
        strVal(l.status),
      ]),
    },
    {
      id: 'vendors',
      label: 'Vendors',
      columns: ['Code', 'Vendor Name', 'Market / City', 'GSTIN', 'Contact', 'Phone', 'Status'],
      rows: (t.vendors || []).map((v) => [
        strVal(v.code),
        strVal(v.name),
        strVal(v.marketOrCity),
        strVal(v.gstin),
        strVal(v.contactName),
        strVal(v.phone),
        strVal(v.status),
      ]),
    },
    {
      id: 'attendance',
      label: 'Attendance',
      columns: ['Date', 'Code', 'Worker', 'Department', 'Shift', 'Status', 'In', 'Out', 'Hours'],
      rows: (t.attendanceRecords || []).map((a) => [
        strVal(a.attendanceDate),
        strVal(a.workerCode),
        strVal(a.workerName),
        strVal(a.department),
        strVal(a.shift),
        strVal(a.status),
        strVal(a.inTime),
        strVal(a.outTime),
        String(numVal(a.workHours)),
      ]),
    },
    {
      id: 'tasks',
      label: 'My Day Tasks',
      columns: ['Title', 'Bucket', 'Status', 'Priority', 'Due Date', 'Time', 'Assignee', 'Linked Voucher'],
      rows: (t.tasks || []).map((tk) => [
        strVal(tk.title),
        strVal(tk.bucket),
        strVal(tk.status),
        strVal(tk.priority),
        strVal(tk.dueDate),
        strVal(tk.dueTime),
        strVal(tk.assigneeName),
        strVal(tk.linkedEntityLabel),
      ]),
    },
    {
      id: 'audit',
      label: 'Audit Trail',
      columns: ['Audit #', 'Timestamp', 'Module', 'Action', 'Entity', 'Summary', 'Actor'],
      rows: (t.auditLogs || []).slice(0, 500).map((a) => [
        strVal(a.auditNumber),
        strVal(a.createdAtIso),
        strVal(a.module),
        strVal(a.action),
        strVal(a.entityRef || a.entityType),
        strVal(a.summary),
        strVal(a.actorName || a.actorEmail),
      ]),
    },
  ];

  const payload = {
    meta: {
      appName: archive.appName || 'Thakur Handloom OrderBook',
      exportedAt: formatBackupReadableTime(archive.exportedAt),
      exportedBy: archive.exportedByEmail || 'Super Admin',
      totalRecords: archive.totalRecords,
      checksumShort: (archive.checksumSha256 || '').slice(0, 16),
    },
    registers,
  };

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Thakur Handloom OrderBook — Offline Backup Viewer</title>
<style>
  :root {
    --navy: #14204A;
    --navy-mid: #1B2A5E;
    --crimson: #C8102E;
    --bg: #F6F8FC;
    --surface: #FFFFFF;
    --border: #D5DDEC;
    --text: #14204A;
    --muted: #5C6B8A;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.45;
  }
  .ribbon { height: 4px; background: linear-gradient(90deg, #C8102E 0%, #FFFFFF 35%, #1B2A5E 65%, #C8102E 100%); }
  header {
    background: var(--navy);
    color: #fff;
    padding: 18px 24px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  header h1 { margin: 0; font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
  .meta { font-size: 12px; color: #C5D2EC; margin-top: 4px; }
  .actions { display: flex; gap: 8px; }
  .btn {
    border: 1px solid rgba(255,255,255,0.25);
    background: rgba(255,255,255,0.1);
    color: #fff;
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn:hover { background: rgba(255,255,255,0.2); }
  .container { max-width: 1400px; margin: 0 auto; padding: 20px 24px 40px; }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
  }
  .tabs { display: flex; flex-wrap: wrap; gap: 6px; }
  .tab {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    padding: 7px 12px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .tab.active {
    background: var(--navy);
    border-color: var(--navy);
    color: #fff;
  }
  .search {
    min-width: 260px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    font-size: 13px;
    background: var(--surface);
    color: var(--text);
  }
  .summary-bar {
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 10px;
    font-variant-numeric: tabular-nums;
  }
  .table-wrap {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    overflow: auto;
  }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th {
    text-align: left;
    padding: 10px 12px;
    background: #F1F5FB;
    border-bottom: 1px solid var(--border);
    font-weight: 600;
    color: var(--navy);
    white-space: nowrap;
  }
  td {
    padding: 9px 12px;
    border-bottom: 1px solid #EEF2F8;
    vertical-align: top;
    font-variant-numeric: tabular-nums;
  }
  tr:hover td { background: #F8FAFE; }
  .empty { padding: 32px; text-align: center; color: var(--muted); font-size: 13px; }
  @media print {
    .actions, .tabs, .search { display: none !important; }
    header { background: #fff; color: #000; border-bottom: 2px solid #14204A; padding: 10px 0; }
    .meta { color: #333; }
    body { background: #fff; }
    .container { padding: 10px 0; }
  }
</style>
</head>
<body>
<div class="ribbon"></div>
<header>
  <div>
    <h1 id="app-title">Offline ERP Backup Viewer</h1>
    <div class="meta" id="app-meta"></div>
  </div>
  <div class="actions">
    <button type="button" class="btn" id="btn-csv">Export Current Tab CSV</button>
    <button type="button" class="btn" id="btn-print">Print View</button>
  </div>
</header>
<main class="container">
  <div class="toolbar">
    <div class="tabs" id="tabs"></div>
    <input type="search" id="search" class="search" placeholder="Search current register..." />
  </div>
  <div class="summary-bar" id="summary"></div>
  <div class="table-wrap" id="table-wrap"></div>
</main>
<script type="application/json" id="erp-backup-data">${escapeJsonForHtmlScript(payload)}</script>
<script>
(function() {
  var raw = document.getElementById('erp-backup-data').textContent || '{}';
  var data = JSON.parse(raw);
  var activeId = (data.registers && data.registers[0] && data.registers[0].id) || 'orders';
  var query = '';

  document.getElementById('app-title').textContent = (data.meta.appName || 'OrderBook') + ' — Offline Backup';
  document.getElementById('app-meta').textContent =
    'Exported ' + data.meta.exportedAt + ' · ' + data.meta.totalRecords + ' total ERP records · Checksum ' + data.meta.checksumShort;

  var tabsEl = document.getElementById('tabs');
  var searchEl = document.getElementById('search');
  var summaryEl = document.getElementById('summary');
  var wrapEl = document.getElementById('table-wrap');

  function getActiveReg() {
    for (var i = 0; i < data.registers.length; i++) {
      if (data.registers[i].id === activeId) return data.registers[i];
    }
    return data.registers[0];
  }

  function getFilteredRows(reg) {
    var q = query.trim().toLowerCase();
    if (!q) return reg.rows;
    return reg.rows.filter(function(r) {
      for (var i = 0; i < r.length; i++) {
        if (String(r[i] || '').toLowerCase().indexOf(q) !== -1) return true;
      }
      return false;
    });
  }

  function renderTabs() {
    tabsEl.textContent = '';
    data.registers.forEach(function(reg) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab' + (reg.id === activeId ? ' active' : '');
      btn.textContent = reg.label + ' (' + reg.rows.length + ')';
      btn.addEventListener('click', function() {
        activeId = reg.id;
        renderTabs();
        renderTable();
      });
      tabsEl.appendChild(btn);
    });
  }

  function renderTable() {
    var reg = getActiveReg();
    var rows = getFilteredRows(reg);
    summaryEl.textContent = reg.label + ' · Showing ' + rows.length + ' of ' + reg.rows.length + ' records (Read-Only Offline Snapshot)';
    wrapEl.textContent = '';

    if (rows.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No matching records found in this register.';
      wrapEl.appendChild(empty);
      return;
    }

    var table = document.createElement('table');
    var thead = document.createElement('thead');
    var htr = document.createElement('tr');
    reg.columns.forEach(function(col) {
      var th = document.createElement('th');
      th.textContent = col;
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    rows.slice(0, 1500).forEach(function(row) {
      var tr = document.createElement('tr');
      row.forEach(function(cell) {
        var td = document.createElement('td');
        td.textContent = cell === undefined || cell === null ? '' : String(cell);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrapEl.appendChild(table);
  }

  searchEl.addEventListener('input', function(e) {
    query = e.target.value || '';
    renderTable();
  });

  document.getElementById('btn-print').addEventListener('click', function() {
    window.print();
  });

  document.getElementById('btn-csv').addEventListener('click', function() {
    var reg = getActiveReg();
    var rows = getFilteredRows(reg);
    var esc = function(v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; };
    var lines = [reg.columns.map(esc).join(',')];
    rows.forEach(function(r) { lines.push(r.map(esc).join(',')); });
    var blob = new Blob([lines.join('\\n')], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Offline_' + reg.id + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  });

  renderTabs();
  renderTable();
})();
</script>
</body>
</html>`;

  const filename = `OrderBook_Offline_Viewer_${formatBackupFileTimestamp(archive.exportedAt)}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}
