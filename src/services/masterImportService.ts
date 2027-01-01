import * as XLSX from 'xlsx';
import {
  CatalogItem,
  generateUniqueItemCode,
  isValidGmailAddress,
  isValidItemCode,
  normalizeCityCode,
  normalizeGmail,
  normalizePartyAccountStatus,
  Party,
  stripCityCodeSuffix,
  suggestCityCode,
} from '../types';
import { BulkCatalogItemInput, BulkPartyInput } from './firestoreService';

export const MAX_MASTER_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_MASTER_IMPORT_ROWS = 500;

export type MasterEntityType = 'parties' | 'items';

export interface ParsedPartyRow {
  rowNumber: number;
  status: 'new' | 'update' | 'error';
  reason?: string;
  warning?: string;
  data: BulkPartyInput;
}

export interface ParsedItemRow {
  rowNumber: number;
  status: 'new' | 'update' | 'error';
  reason?: string;
  warning?: string;
  data: BulkCatalogItemInput;
}

type RawRecord = Record<string, unknown>;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sanitizeRecord(obj: unknown): RawRecord | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const clean: RawRecord = Object.create(null);
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    clean[normalizeKey(k)] = v;
  }
  return clean;
}

function pickString(row: RawRecord, aliases: string[]): string {
  for (const alias of aliases) {
    const val = row[normalizeKey(alias)];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pickNumber(row: RawRecord, aliases: string[], fallback = 0): number {
  const raw = pickString(row, aliases);
  if (!raw) return fallback;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function pickBoolean(row: RawRecord, aliases: string[], fallback: boolean): boolean {
  const raw = pickString(row, aliases).toLowerCase();
  if (!raw) return fallback;
  if (['true', 'yes', 'y', '1', 'active', 'enabled'].includes(raw)) return true;
  if (['false', 'no', 'n', '0', 'inactive', 'disabled'].includes(raw)) return false;
  return fallback;
}

function derivePartyCode(name: string, usedCodes: Set<string>): string {
  const letters = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const base = (letters.slice(0, 4) || 'PRTY').padEnd(2, 'X');
  if (!usedCodes.has(base)) {
    usedCodes.add(base);
    return base;
  }
  for (let i = 1; i <= 99; i++) {
    const candidate = `${base.slice(0, 6)}${i}`.slice(0, 12);
    if (!usedCodes.has(candidate)) {
      usedCodes.add(candidate);
      return candidate;
    }
  }
  return `${base.slice(0, 4)}${Date.now().toString().slice(-4)}`;
}

async function readRawRowsFromFile(file: File): Promise<RawRecord[]> {
  if (file.size <= 0) {
    throw new Error('The selected file is empty.');
  }
  if (file.size > MAX_MASTER_IMPORT_BYTES) {
    throw new Error('File exceeds the 5 MB limit.');
  }

  const lowerName = file.name.toLowerCase();
  const isJson =
    lowerName.endsWith('.json') || file.type === 'application/json';
  const isSpreadsheet =
    lowerName.endsWith('.xls') ||
    lowerName.endsWith('.xlsx') ||
    lowerName.endsWith('.csv');

  if (!isJson && !isSpreadsheet) {
    throw new Error(
      'Unsupported file format. Please upload an Excel (.xls, .xlsx), CSV, or JSON (.json) file.'
    );
  }

  let rawArray: unknown[] = [];

  if (isJson) {
    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Invalid JSON syntax. Please check the JSON file and try again.');
    }

    if (Array.isArray(parsed)) {
      rawArray = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const nested =
        obj.parties || obj.items || obj.data || obj.records || obj.rows;
      if (Array.isArray(nested)) {
        rawArray = nested;
      } else {
        throw new Error(
          'JSON must be an array of records (or an object containing a "parties", "items", or "data" array).'
        );
      }
    } else {
      throw new Error('JSON must contain an array of records.');
    }
  } else {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('No worksheets found inside the spreadsheet.');
    }
    const sheet = workbook.Sheets[firstSheetName];
    rawArray = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  }

  if (rawArray.length === 0) {
    throw new Error('No data rows found in the uploaded file.');
  }
  if (rawArray.length > MAX_MASTER_IMPORT_ROWS) {
    throw new Error(
      `Maximum ${MAX_MASTER_IMPORT_ROWS} rows allowed per upload (file contains ${rawArray.length} rows).`
    );
  }

  const cleaned: RawRecord[] = [];
  for (const entry of rawArray) {
    const rec = sanitizeRecord(entry);
    if (rec) cleaned.push(rec);
  }
  return cleaned;
}

export async function parsePartiesImportFile(
  file: File,
  existingParties: Party[]
): Promise<ParsedPartyRow[]> {
  const rawRows = await readRawRowsFromFile(file);
  const existingCodeSet = new Set(existingParties.map((p) => p.code.toUpperCase()));
  const usedCodesInFile = new Set<string>(existingCodeSet);

  return rawRows.map((row, idx) => {
    const rowNumber = idx + 1;
    const name = pickString(row, [
      'name',
      'partyName',
      'party_name',
      'companyName',
      'company',
      'party',
      'buyer',
      'ledgerName',
    ]).slice(0, 120);

    const rawCode = pickString(row, [
      'code',
      'partyCode',
      'party_code',
      'prefix',
      'shortCode',
      'alias',
    ])
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 12);

    const code = rawCode || (name ? derivePartyCode(name, usedCodesInFile) : '');
    const city = pickString(row, ['city', 'location']).slice(0, 80);
    const rawCityCode = pickString(row, [
      'cityCode',
      'city_code',
      'stationCode',
      'station_code',
      'cityShort',
    ]);
    const cityCode = normalizeCityCode(rawCityCode) || suggestCityCode(city);
    const cleanBaseName = stripCityCodeSuffix(name, cityCode);
    const gstin = pickString(row, ['gstin', 'gst', 'gstNo', 'gstNumber'])
      .toUpperCase()
      .slice(0, 30);
    const contactName = pickString(row, [
      'contactName',
      'contactPerson',
      'contact',
      'person',
    ]).slice(0, 100);
    const phone = pickString(row, [
      'phone',
      'mobile',
      'tel',
      'telephone',
      'contactNo',
    ]).slice(0, 30);
    const rawEmail = normalizeGmail(
      pickString(row, ['portalGmail', 'gmail', 'email', 'clientGmail', 'portalEmail'])
    );
    const accountStatus = normalizePartyAccountStatus(
      pickString(row, [
        'accountStatus',
        'account_status',
        'status',
        'partyStatus',
        'party_status',
        'state',
      ])
    );

    let portalGmail = '';
    let warning: string | undefined;
    if (rawEmail) {
      if (isValidGmailAddress(rawEmail)) {
        portalGmail = rawEmail;
      } else {
        warning = `Ignored non-Gmail address "${rawEmail}" (Client Portal requires @gmail.com)`;
      }
    }

    const portalEnabled = pickBoolean(
      row,
      ['portalEnabled', 'portalActive', 'enabled', 'portal'],
      Boolean(portalGmail)
    );

    const preferredTransport = pickString(row, [
      'preferredTransport',
      'preferred_transport',
      'transport',
      'transporter',
      'defaultTransport',
      'default_transport',
    ]).slice(0, 100);

    const bookingStation = pickString(row, [
      'bookingStation',
      'booking_station',
      'station',
      'destinationHub',
      'destination_hub',
    ]).slice(0, 100);

    const data: BulkPartyInput = {
      name: cleanBaseName,
      code,
      city,
      cityCode,
      gstin,
      contactName,
      phone,
      portalGmail,
      portalEnabled: Boolean(portalEnabled && portalGmail),
      accountStatus,
      preferredTransport,
      bookingStation,
    };

    if (!name) {
      return {
        rowNumber,
        status: 'error',
        reason: 'Missing Party Name',
        data,
      };
    }
    if (code.length < 2) {
      return {
        rowNumber,
        status: 'error',
        reason: 'Party Code must be 2–12 alphanumeric characters',
        data,
      };
    }

    const isUpdate = existingCodeSet.has(code);
    return {
      rowNumber,
      status: isUpdate ? 'update' : 'new',
      warning,
      data,
    };
  });
}

export async function parseItemsImportFile(
  file: File,
  existingItems: CatalogItem[]
): Promise<ParsedItemRow[]> {
  const rawRows = await readRawRowsFromFile(file);
  const existingCodeSet = new Set<string>();
  for (const it of existingItems) {
    if (it.sku) existingCodeSet.add(it.sku.toUpperCase());
    if (it.itemCode) existingCodeSet.add(it.itemCode.toUpperCase());
  }
  const usedCodes = new Set<string>(existingCodeSet);

  return rawRows.map((row, idx) => {
    const rowNumber = idx + 1;
    const name = pickString(row, [
      'qualityName',
      'quality_name',
      'quality',
      'name',
      'itemName',
      'item_name',
      'productName',
      'description',
    ]).slice(0, 140);

    const rawCode = pickString(row, [
      'itemCode',
      'item_code',
      'uniqueId',
      'unique_id',
      'id',
      'sku',
      'code',
      'qualityCode',
    ])
      .toUpperCase()
      .slice(0, 32);

    const isUpdate = Boolean(rawCode && existingCodeSet.has(rawCode));
    let resolvedCode = rawCode;
    if (!isUpdate) {
      const cleaned = rawCode.replace(/[^A-Z0-9]/g, '');
      if (isValidItemCode(cleaned) && !usedCodes.has(cleaned)) {
        resolvedCode = cleaned;
      } else {
        resolvedCode = generateUniqueItemCode(usedCodes, name);
      }
      usedCodes.add(resolvedCode);
    }

    const unit =
      pickString(row, ['unit', 'uom', 'units']).slice(0, 20) || 'Mtr';
    const group = pickString(row, [
      'group',
      'itemGroup',
      'item_group',
      'category',
      'type',
    ]).slice(0, 80);
    const fabrics = pickString(row, [
      'fabrics',
      'fabric',
      'fabricType',
      'fabric_type',
      'composition',
      'material',
    ]).slice(0, 120);
    const displayName =
      pickString(row, [
        'displayName',
        'display_name',
        'printName',
        'alias',
      ]).slice(0, 160) || name;
    const gsm = pickString(row, ['gsm', 'spec', 'specification', 'weight']).slice(0, 40);
    const defaultRate = pickNumber(
      row,
      ['defaultRate', 'default_rate', 'rate', 'price', 'unitPrice'],
      0
    );
    const baleSizeSmall = pickNumber(
      row,
      ['baleSizeSmall', 'bale_size_small', 'smallBale', 'small_bale', 'railwayBale', 'railway_bale'],
      0
    );
    const baleSizeMedium = pickNumber(
      row,
      ['baleSizeMedium', 'bale_size_medium', 'mediumBale', 'medium_bale', 'busBale', 'bus_bale', 'transportBale'],
      0
    );
    const baleSizeLarge = pickNumber(
      row,
      ['baleSizeLarge', 'bale_size_large', 'largeBale', 'large_bale', 'truckBale', 'truck_bale'],
      0
    );

    const itemBadge = pickString(row, ['itemBadge', 'item_badge', 'badge', 'tag', 'movement']).slice(0, 48);

    const data: BulkCatalogItemInput = {
      sku: resolvedCode,
      itemCode: isValidItemCode(resolvedCode) ? resolvedCode : undefined,
      name,
      displayName,
      ...(itemBadge ? { itemBadge } : {}),
      category: group,
      group,
      subGroup: '',
      fabrics,
      gsm,
      unit,
      defaultRate,
      baleSizeSmall,
      baleSizeMedium,
      baleSizeLarge,
    };

    if (!name) {
      return {
        rowNumber,
        status: 'error',
        reason: 'Missing Quality Name',
        data,
      };
    }

    return {
      rowNumber,
      status: isUpdate ? 'update' : 'new',
      data,
    };
  });
}

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadMasterSampleTemplate(
  entity: MasterEntityType,
  format: 'xlsx' | 'json'
) {
  const sampleRows =
    entity === 'parties'
      ? [
          {
            name: 'Siyaram Silk Mills Ltd',
            code: 'SYRM',
            city: 'Mumbai',
            cityCode: 'MUM',
            gstin: '27AAACS1234F1Z5',
            contactName: 'Karan Mehta',
            phone: '+91 98201 44556',
            preferredTransport: 'VRL Logistics Ltd',
            bookingStation: 'Mumbai Bhiwandi Hub',
            portalGmail: 'sourcing.siyaram@gmail.com',
            portalEnabled: true,
            accountStatus: 'Active',
          },
          {
            name: 'Biba Apparels Pvt Ltd',
            code: 'BIBA',
            city: 'Kolkata',
            cityCode: 'KOL',
            gstin: '19AAACB4421K1Z9',
            contactName: 'Neha Kapoor',
            phone: '+91 98112 77889',
            preferredTransport: 'TCI Freight',
            bookingStation: 'Kolkata Burrabazar',
            portalGmail: 'fabric.biba@gmail.com',
            portalEnabled: true,
            accountStatus: 'On Hold',
          },
        ]
      : [
          {
            qualityName: '120s Fine Handspun Khadi Cotton',
            unit: 'Mtr',
            group: 'Khadi & Mulmul',
            fabrics: '100% Pure Cotton',
            displayName: '120s Handspun Khadi — Natural',
            defaultRate: 185,
            baleSizeSmall: 300,
            baleSizeMedium: 400,
            baleSizeLarge: 500,
          },
          {
            qualityName: 'Chanderi Silk Cotton Blend',
            unit: 'Mtr',
            group: 'Silk & Tussar',
            fabrics: 'Silk Cotton Blend',
            displayName: 'Chanderi Silk Cotton 44"',
            defaultRate: 340,
            baleSizeSmall: 250,
            baleSizeMedium: 320,
            baleSizeLarge: 400,
          },
        ];

  if (format === 'json') {
    const blob = new Blob([JSON.stringify(sampleRows, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerFileDownload(blob, `sample_${entity}_master.json`);
    return;
  }

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, entity === 'parties' ? 'Parties' : 'Items');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerFileDownload(blob, `sample_${entity}_master.xlsx`);
}
