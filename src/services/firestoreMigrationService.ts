import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { apiRequest, emitDbChange } from './dbClient';

const LEGACY_COLLECTIONS = [
  'users',
  'staffRoles',
  'accessPolicies',
  'agents',
  'parties',
  'items',
  'orders',
  'tickets',
  'packingSlips',
  'baleMovements',
  'pricelists',
  'masters',
  'vendors',
  'purchases',
  'purchaseOrders',
  'manufacturingUnits',
  'looms',
  'loomProductionLogs',
  'warpBeams',
  'dutyAssignments',
  'auditLogs',
] as const;

const LEGACY_COUNTER_IDS = [
  'global',
  'packing_slip',
  'purchase',
  'purchase_order',
  'warp_beam',
  'pricelist',
  'duty_assignment',
] as const;

function serializeValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.toDate === 'function') {
      try {
        return (obj.toDate as () => Date)().toISOString();
      } catch {
        return null;
      }
    }
    if (
      typeof obj.seconds === 'number' &&
      typeof obj.nanoseconds === 'number' &&
      Object.keys(obj).length <= 3
    ) {
      return new Date(obj.seconds * 1000).toISOString();
    }
    if (Array.isArray(val)) {
      return val.map(serializeValue);
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

export interface LegacyImportResult {
  imported: boolean;
  totalImported: number;
  counts: Record<string, number>;
}

/**
 * Super Admin one-time importer that reads all existing records from the previous
 * Firestore database and atomically upserts them into PostgreSQL.
 */
export async function importLegacyFirestoreData(): Promise<LegacyImportResult> {
  const snapshot: Record<string, Array<Record<string, unknown>>> = {};

  for (const colName of LEGACY_COLLECTIONS) {
    try {
      const snap = await getDocs(collection(db, colName));
      snapshot[colName] = snap.docs.map((d) => {
        const data = serializeValue(d.data()) as Record<string, unknown>;
        return {
          ...data,
          id: data.id || d.id,
          ...(colName === 'users' ? { uid: data.uid || d.id } : {}),
        };
      });
    } catch (err) {
      console.warn(`Skipped reading legacy ${colName}:`, err instanceof Error ? err.message : err);
      snapshot[colName] = [];
    }
  }

  const counterDocs: Array<Record<string, unknown>> = [];
  for (const counterId of LEGACY_COUNTER_IDS) {
    try {
      const snap = await getDoc(doc(db, 'counters', counterId));
      if (snap.exists()) {
        const data = serializeValue(snap.data()) as Record<string, unknown>;
        counterDocs.push({ ...data, id: counterId });
      }
    } catch {
      // ignore missing counters
    }
  }

  try {
    const auditHead = await getDoc(doc(db, 'settings', 'auditChainHead'));
    if (auditHead.exists()) {
      const data = serializeValue(auditHead.data()) as Record<string, unknown>;
      counterDocs.push({ ...data, id: 'auditChainHead', prefix: 'AUD' });
    }
  } catch {
    // ignore missing audit head
  }

  snapshot.counters = counterDocs;

  const result = await apiRequest<LegacyImportResult>('/migrate-from-firestore', {
    method: 'POST',
    body: snapshot,
  });

  emitDbChange(['*']);
  return result;
}
