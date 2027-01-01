import { apiRequest, emitDbChange } from './dbClient';
import type {
  BackupArchive,
  BackupRestoreMode,
  BackupRestoreResult,
} from '../utils/backupSchema';
import type { BackupExportFormat } from '../utils/backupEngine';

export async function fetchServerBackupSnapshot(options?: {
  silent?: boolean;
  format?: BackupExportFormat;
}): Promise<BackupArchive> {
  const params = new URLSearchParams();
  if (options?.silent) params.set('silent', '1');
  if (options?.format) params.set('format', options.format);
  const qs = params.toString();
  return apiRequest<BackupArchive>(`/backup/export${qs ? `?${qs}` : ''}`, {
    method: 'GET',
  });
}

export async function restoreServerBackupSnapshot(payload: {
  archive: BackupArchive;
  mode: BackupRestoreMode;
  reason: string;
  confirmPhrase?: string;
}): Promise<BackupRestoreResult> {
  const result = await apiRequest<BackupRestoreResult>('/backup/restore', {
    method: 'POST',
    body: payload,
  });
  emitDbChange(['*']);
  return result;
}
