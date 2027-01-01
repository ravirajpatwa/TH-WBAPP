import { ReportPresetRecord, SaveReportPresetInput } from '../types';
import { apiRequest, emitDbChange, subscribeDbTopic } from './dbClient';

export async function fetchReportPresets(): Promise<ReportPresetRecord[]> {
  return apiRequest<ReportPresetRecord[]>('/api/db/report-presets', { method: 'GET' });
}

export function subscribeReportPresets(
  onData: (presets: ReportPresetRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  return subscribeDbTopic<ReportPresetRecord[]>(
    ['reportPresets'],
    fetchReportPresets,
    onData,
    onError
  );
}

export async function saveReportPreset(
  input: SaveReportPresetInput
): Promise<ReportPresetRecord> {
  const created = await apiRequest<ReportPresetRecord>('/api/db/report-presets', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['reportPresets']);
  return created;
}

export async function deleteReportPreset(id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/db/report-presets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  emitDbChange(['reportPresets']);
}
