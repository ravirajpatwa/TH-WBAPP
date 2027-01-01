export const BACKUP_FORMAT_VERSION = 'orderbook-backup-v1' as const;

export type BackupDomain =
  | 'Sales & Dispatch'
  | 'Procurement & Godown'
  | 'Manufacturing & Workforce'
  | 'Governance & Collaboration';

export const BACKUP_TABLE_SPECS = [
  {
    key: 'users',
    label: 'User Accounts',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'uid',
  },
  {
    key: 'staffRoles',
    label: 'Staff Roles',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'accessPolicies',
    label: 'Access Policies',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'counters',
    label: 'Voucher Sequence Counters',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'agents',
    label: 'Sales Agents',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'parties',
    label: 'Buyer Parties',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'items',
    label: 'Items & Qualities Catalog',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'pricelists',
    label: 'Rate Pricelists',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'orders',
    label: 'Sales Orders',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'tickets',
    label: 'CRM Support Tickets',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'packingSlips',
    label: 'Packing Slips',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'packingAllocations',
    label: 'Packing Allocations',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'baleMovements',
    label: 'Bale Movements & Dispatch',
    domain: 'Sales & Dispatch' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'masters',
    label: 'Masters & Transporters',
    domain: 'Procurement & Godown' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'vendors',
    label: 'Suppliers & Vendors',
    domain: 'Procurement & Godown' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'purchaseOrders',
    label: 'Purchase Orders',
    domain: 'Procurement & Godown' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'purchases',
    label: 'Godown Purchases (G1 / G2)',
    domain: 'Procurement & Godown' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'manufacturingUnits',
    label: 'Manufacturing Units',
    domain: 'Manufacturing & Workforce' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'looms',
    label: 'Looms Register',
    domain: 'Manufacturing & Workforce' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'loomProductionLogs',
    label: 'Loom Production Logs',
    domain: 'Manufacturing & Workforce' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'warpBeams',
    label: 'Warp Beams',
    domain: 'Manufacturing & Workforce' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'dutyAssignments',
    label: 'Duty Assignments',
    domain: 'Manufacturing & Workforce' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'attendanceRecords',
    label: 'Workforce Attendance',
    domain: 'Manufacturing & Workforce' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'taskLists',
    label: 'My Day Task Lists',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'tasks',
    label: 'My Day Tasks & Reminders',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'operationChats',
    label: 'Inter-Office Operation Chats',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'inboxReadReceipts',
    label: 'Message Read Receipts',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'reportPresets',
    label: 'Saved Report Presets',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
  {
    key: 'auditLogs',
    label: 'SHA-256 Audit Trails',
    domain: 'Governance & Collaboration' as BackupDomain,
    pk: 'id',
  },
] as const;

export type BackupTableKey = (typeof BACKUP_TABLE_SPECS)[number]['key'];

export const BACKUP_TABLE_KEYS: BackupTableKey[] = BACKUP_TABLE_SPECS.map((s) => s.key);

export type BackupTablesPayload = Record<BackupTableKey, Record<string, unknown>[]>;
export type BackupTableCounts = Record<BackupTableKey, number>;

export interface BackupArchive {
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  appName: string;
  exportedAt: string;
  exportedByEmail: string;
  exportedByName: string;
  checksumSha256: string;
  totalRecords: number;
  counts: BackupTableCounts;
  tables: BackupTablesPayload;
}

export type BackupRestoreMode = 'merge' | 'replace';

export interface BackupRestoreResult {
  ok: true;
  mode: BackupRestoreMode;
  restoredAt: string;
  totalRestored: number;
  counts: BackupTableCounts;
}

/**
 * Produces a deterministic JSON string for the 29 ERP backup tables in canonical
 * key order so server (Node crypto) and browser (Web Crypto) compute identical
 * SHA-256 integrity checksums.
 */
export function canonicalizeBackupTablesJson(
  tables: Partial<Record<BackupTableKey, unknown>>
): string {
  const ordered: Record<string, unknown[]> = {};
  for (const key of BACKUP_TABLE_KEYS) {
    const raw = tables[key];
    ordered[key] = Array.isArray(raw) ? raw : [];
  }
  return JSON.stringify(ordered);
}

export function computeBackupCounts(
  tables: Partial<Record<BackupTableKey, unknown>>
): { counts: BackupTableCounts; totalRecords: number } {
  const counts = {} as BackupTableCounts;
  let totalRecords = 0;
  for (const key of BACKUP_TABLE_KEYS) {
    const raw = tables[key];
    const len = Array.isArray(raw) ? raw.length : 0;
    counts[key] = len;
    totalRecords += len;
  }
  return { counts, totalRecords };
}
