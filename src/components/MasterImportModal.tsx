import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CurrencyCode,
  formatPartyDisplayName,
  getPartyStatusDotClass,
  getPartyStatusTextClass,
  Party,
} from '../types';
import { BulkCatalogItemInput, BulkPartyInput } from '../services/firestoreService';
import {
  downloadMasterSampleTemplate,
  MasterEntityType,
  ParsedItemRow,
  ParsedPartyRow,
  parseItemsImportFile,
  parsePartiesImportFile,
} from '../services/masterImportService';

interface MasterImportModalProps {
  open: boolean;
  entity: MasterEntityType;
  currency: CurrencyCode;
  existingParties?: Party[];
  existingItems?: CatalogItem[];
  onClose: () => void;
  onConfirmImportParties?: (
    records: BulkPartyInput[]
  ) => Promise<{ created: number; updated: number }>;
  onConfirmImportItems?: (
    records: BulkCatalogItemInput[]
  ) => Promise<{ created: number; updated: number }>;
}

export const MasterImportModal: React.FC<MasterImportModalProps> = ({
  open,
  entity,
  currency,
  existingParties = [],
  existingItems = [],
  onClose,
  onConfirmImportParties,
  onConfirmImportItems,
}) => {
  const [fileName, setFileName] = useState<string>('');
  const [partyRows, setPartyRows] = useState<ParsedPartyRow[]>([]);
  const [itemRows, setItemRows] = useState<ParsedItemRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const isParties = entity === 'parties';
  const rows = isParties ? partyRows : itemRows;
  const newCount = rows.filter((r) => r.status === 'new').length;
  const updateCount = rows.filter((r) => r.status === 'update').length;
  const errorCount = rows.filter((r) => r.status === 'error').length;
  const validCount = newCount + updateCount;

  function resetState() {
    setFileName('');
    setPartyRows([]);
    setItemRows([]);
    setParseError(null);
  }

  function handleClose() {
    resetState();
    onClose();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    setParseError(null);
    setParsing(true);
    setFileName(file.name);
    setPartyRows([]);
    setItemRows([]);

    try {
      if (isParties) {
        const parsed = await parsePartiesImportFile(file, existingParties);
        setPartyRows(parsed);
      } else {
        const parsed = await parseItemsImportFile(file, existingItems);
        setItemRows(parsed);
      }
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Unable to parse uploaded file.'
      );
    } finally {
      setParsing(false);
    }
  }

  async function handleImportConfirm() {
    if (validCount === 0) return;
    setImporting(true);
    setParseError(null);
    try {
      if (isParties && onConfirmImportParties) {
        const valid = partyRows
          .filter((r) => r.status !== 'error')
          .map((r) => r.data);
        await onConfirmImportParties(valid);
      } else if (!isParties && onConfirmImportItems) {
        const valid = itemRows
          .filter((r) => r.status !== 'error')
          .map((r) => r.data);
        await onConfirmImportItems(valid);
      }
      handleClose();
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Failed to import records.'
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Import {isParties ? 'Party Master' : 'Items Catalog'} (XLS / XLSX / JSON)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload Excel (.xls, .xlsx), CSV, or JSON files to bulk-create or update{' '}
              {isParties
                ? 'parties by unique Prefix Code'
                : 'catalog items by unique SKU'}
              .
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close import modal"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* Upload Dropzone & Sample Template Downloads */}
          <div className="p-4 border border-dashed border-slate-300 rounded-md bg-[#F4F6FA] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-medium text-slate-800">
                  {fileName ? `Selected file: ${fileName}` : 'Choose an XLS, XLSX, CSV, or JSON file'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {isParties
                    ? 'Columns: name, code, city, cityCode (optional 3-letter code, auto-filled from city), gstin, contactName, phone, preferredTransport, bookingStation, portalGmail, portalEnabled, accountStatus'
                    : 'Columns: qualityName, unit, group, fabrics (optional), displayName, defaultRate, baleSizeSmall, baleSizeMedium, baleSizeLarge'}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xls,.xlsx,.csv,.json,application/json,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={parsing || importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary px-3.5 py-2 text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {parsing ? 'Reading file...' : fileName ? 'Choose Another File' : 'Upload XLS / JSON'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200 text-[11px]">
              <span className="text-slate-500">Download sample templates:</span>
              <button
                type="button"
                onClick={() => downloadMasterSampleTemplate(entity, 'xlsx')}
                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Sample Excel (.xlsx)
                <Download className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => downloadMasterSampleTemplate(entity, 'json')}
                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
              >
                <FileJson className="w-3.5 h-3.5" />
                Sample JSON (.json)
                <Download className="w-3 h-3" />
              </button>
            </div>
          </div>

          {parseError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Dry-Run Preview Table */}
          {rows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium text-slate-800">
                  Import Preview ({rows.length} {rows.length === 1 ? 'row' : 'rows'} detected)
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-emerald-700 font-medium">
                    +{newCount} new
                  </span>
                  <span className="text-blue-600 font-medium">
                    {updateCount} updates
                  </span>
                  {errorCount > 0 && (
                    <span className="text-rose-600 font-medium">
                      {errorCount} skipped
                    </span>
                  )}
                </div>
              </div>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="max-h-72 overflow-auto">
                  {isParties ? (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#F4F6FA] border-b border-slate-200 text-[11px] text-slate-500 font-medium">
                        <tr>
                          <th className="py-2 px-3">Row</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Code</th>
                          <th className="py-2 px-3">Party Name</th>
                          <th className="py-2 px-3">City / GSTIN</th>
                          <th className="py-2 px-3">Portal Gmail</th>
                          <th className="py-2 px-3">Account Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {partyRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={row.status === 'error' ? 'bg-rose-50/50' : ''}
                          >
                            <td className="py-2 px-3 font-mono text-slate-400">
                              {row.rowNumber}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {row.status === 'new' && (
                                <span className="text-emerald-700 font-medium">New</span>
                              )}
                              {row.status === 'update' && (
                                <span className="text-blue-600 font-medium">Update</span>
                              )}
                              {row.status === 'error' && (
                                <span className="text-rose-600 font-medium">
                                  Skip: {row.reason}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                              {row.data.code || '—'}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900">
                              <div>
                                {formatPartyDisplayName(row.data.name, row.data.cityCode) || '—'}
                              </div>
                              {row.warning && (
                                <div className="text-[11px] text-amber-700 font-normal">
                                  {row.warning}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {row.data.city || '—'}
                              {row.data.cityCode ? ` (${row.data.cityCode})` : ''}
                              {row.data.gstin ? ` · ${row.data.gstin}` : ''}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600">
                              {row.data.portalGmail || '—'}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${getPartyStatusDotClass(
                                    row.data.accountStatus
                                  )}`}
                                />
                                <span
                                  className={`font-medium ${getPartyStatusTextClass(
                                    row.data.accountStatus
                                  )}`}
                                >
                                  {row.data.accountStatus}
                                </span>
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#F4F6FA] border-b border-slate-200 text-[11px] text-slate-500 font-medium">
                        <tr>
                          <th className="py-2 px-3">Row</th>
                          <th className="py-2 px-3">Status</th>
                          <th className="py-2 px-3">Quality &amp; Display Name</th>
                          <th className="py-2 px-3">Group</th>
                          <th className="py-2 px-3">Fabrics</th>
                          <th className="py-2 px-3">Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {itemRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className={row.status === 'error' ? 'bg-rose-50/50' : ''}
                          >
                            <td className="py-2 px-3 font-mono text-slate-400">
                              {row.rowNumber}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {row.status === 'new' && (
                                <span className="text-emerald-700 font-medium">New</span>
                              )}
                              {row.status === 'update' && (
                                <span className="text-blue-600 font-medium">Update</span>
                              )}
                              {row.status === 'error' && (
                                <span className="text-rose-600 font-medium">
                                  Skip: {row.reason}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-900">
                              <div>{row.data.name || '—'}</div>
                              {row.data.displayName &&
                                row.data.displayName !== row.data.name && (
                                  <div className="text-[11px] text-slate-500 font-normal">
                                    Display: {row.data.displayName}
                                  </div>
                                )}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              <div>{row.data.group || row.data.category || '—'}</div>
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {row.data.fabrics || '—'}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {row.data.unit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="text-[11px] text-slate-500">
            {validCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Ready to import {validCount} valid{' '}
                {validCount === 1 ? 'record' : 'records'} into Firestore.
              </span>
            ) : (
              'Select an Excel (.xls/.xlsx), CSV, or JSON file to preview records.'
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={validCount === 0 || importing}
              onClick={handleImportConfirm}
              className="btn-primary px-4 py-2 text-xs"
            >
              {importing
                ? 'Importing...'
                : `Import ${validCount > 0 ? validCount : ''} ${
                    isParties ? 'Parties' : 'Items'
                  }`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
