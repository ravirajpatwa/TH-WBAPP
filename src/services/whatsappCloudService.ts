import { auth } from '../firebase';
import { CurrencyCode, Party, Vendor } from '../types';
import {
  ActiveVoucherPayload,
  generateVoucherPdfBlob,
  getVoucherMeta,
  VoucherExportContext,
  VoucherPrintOptions,
} from './voucherExportService';

export type CommercialWhatsAppVoucherKind =
  | 'sales_order'
  | 'packing_slip'
  | 'purchase_order'
  | 'pricelist'
  | 'balance_statement';

export const COMMERCIAL_WHATSAPP_KINDS = new Set<string>([
  'sales_order',
  'packing_slip',
  'purchase_order',
  'pricelist',
  'balance_statement',
]);

export function isCommercialWhatsAppVoucher(
  voucher: ActiveVoucherPayload | null | undefined
): boolean {
  return Boolean(voucher && COMMERCIAL_WHATSAPP_KINDS.has(voucher.kind));
}

export interface WhatsAppRecipientOption {
  id: string;
  label: string;
  sublabel: string;
  rawPhone: string;
  normalizedPhone: string;
  roleLabel: 'Party' | 'Vendor';
}

export interface WhatsAppCloudStatus {
  configured: boolean;
  missing: string[];
  invalidPhoneNumberId?: boolean;
  apiVersion: string;
}

export interface WhatsAppSendResult {
  ok: true;
  messageId: string;
  secondaryMessageId?: string;
  mediaId?: string;
  waId: string;
  recipientPhone: string;
  attachedPdf: boolean;
  usedTemplate: boolean;
  sentAtIso: string;
}

export function normalizeWhatsAppPhoneDigits(
  raw: string,
  currency: CurrencyCode = 'INR'
): string {
  const digits = (raw || '').replace(/\D+/g, '').replace(/^0+/, '');
  if (!digits) return '';
  if (digits.length === 10) {
    const defaultCc = currency === 'USD' ? '1' : '91';
    return `${defaultCc}${digits}`;
  }
  return digits;
}

export function formatNormalizedPhoneDisplay(digits: string): string {
  if (!digits) return '';
  if (digits.startsWith('91') && digits.length === 12) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.startsWith('1') && digits.length === 11) {
    return `+1 ${digits.slice(1, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return `+${digits}`;
}

export function resolveCommercialVoucherRecipients(
  voucher: ActiveVoucherPayload,
  parties: Party[],
  vendors: Vendor[],
  currency: CurrencyCode = 'INR'
): WhatsAppRecipientOption[] {
  const seen = new Set<string>();
  const results: WhatsAppRecipientOption[] = [];

  const pushParty = (p: Party | null | undefined) => {
    if (!p || seen.has(`party:${p.id}`)) return;
    seen.add(`party:${p.id}`);
    const rawPhone = (p.phone || '').trim();
    results.push({
      id: `party:${p.id}`,
      label: p.name,
      sublabel: [p.code, p.contactName, p.city].filter(Boolean).join(' · '),
      rawPhone,
      normalizedPhone: normalizeWhatsAppPhoneDigits(rawPhone, currency),
      roleLabel: 'Party',
    });
  };

  const pushVendor = (v: Vendor | null | undefined) => {
    if (!v || seen.has(`vendor:${v.id}`)) return;
    seen.add(`vendor:${v.id}`);
    const rawPhone = (v.phone || '').trim();
    results.push({
      id: `vendor:${v.id}`,
      label: v.name,
      sublabel: [v.code, v.contactName, v.marketOrCity].filter(Boolean).join(' · '),
      rawPhone,
      normalizedPhone: normalizeWhatsAppPhoneDigits(rawPhone, currency),
      roleLabel: 'Vendor',
    });
  };

  switch (voucher.kind) {
    case 'sales_order': {
      const matched =
        voucher.party ||
        parties.find((p) => p.id === voucher.order.partyId) ||
        parties.find(
          (p) => p.code.toLowerCase() === voucher.order.partyCode.toLowerCase()
        );
      pushParty(matched);
      break;
    }
    case 'packing_slip': {
      const matched =
        parties.find((p) => p.id === voucher.slip.partyId) ||
        parties.find(
          (p) => p.code.toLowerCase() === voucher.slip.partyCode.toLowerCase()
        );
      pushParty(matched);
      break;
    }
    case 'purchase_order': {
      const matched =
        voucher.vendor ||
        vendors.find((v) => v.id === voucher.po.vendorId) ||
        vendors.find(
          (v) =>
            voucher.po.vendorCode &&
            v.code.toLowerCase() === voucher.po.vendorCode.toLowerCase()
        );
      pushVendor(matched);
      break;
    }
    case 'pricelist': {
      const taggedIds = new Set(voucher.pricelist.partyIds || []);
      const taggedParties = parties.filter((p) => taggedIds.has(p.id));
      if (taggedParties.length > 0) {
        taggedParties.forEach(pushParty);
      } else {
        // General pricelist — expose parties that have saved phone numbers
        parties.filter((p) => (p.phone || '').trim() !== '').forEach(pushParty);
      }
      break;
    }
    case 'balance_statement': {
      if (voucher.payload.selectedParty) {
        pushParty(voucher.payload.selectedParty);
      } else {
        // Consolidated statement — expose parties with pending balances first
        const pendingPartyIds = new Set(
          voucher.payload.report.partySummaries.map((s) => s.partyId)
        );
        parties
          .filter((p) => pendingPartyIds.has(p.id))
          .forEach(pushParty);
      }
      break;
    }
    default:
      break;
  }

  return results;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in again to send WhatsApp messages.');
  }
  const idToken = await user.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode voucher PDF.'));
    reader.readAsDataURL(blob);
  });
}

export async function fetchWhatsAppCloudStatus(): Promise<WhatsAppCloudStatus> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/whatsapp/status', {
    method: 'GET',
    headers,
  });
  const data = (await res.json().catch(() => null)) as
    | (WhatsAppCloudStatus & { error?: string })
    | null;
  if (!res.ok || !data) {
    throw new Error(data?.error || 'Unable to check WhatsApp Cloud API status.');
  }
  return data;
}

export interface SendVoucherWhatsAppParams {
  voucher: ActiveVoucherPayload;
  exportCtx: VoucherExportContext;
  printOptions: VoucherPrintOptions;
  recipientDigits: string;
  message: string;
  attachPdf: boolean;
  useTemplate?: boolean;
  templateName?: string;
  templateLang?: string;
  sourceContainer?: HTMLElement | null;
  onStageChange?: (stage: 'generating-pdf' | 'sending') => void;
}

export async function sendCommercialVoucherViaWhatsApp(
  params: SendVoucherWhatsAppParams
): Promise<WhatsAppSendResult> {
  const {
    voucher,
    exportCtx,
    printOptions,
    recipientDigits,
    message,
    attachPdf,
    useTemplate = false,
    templateName = '',
    templateLang = 'en',
    sourceContainer,
    onStageChange,
  } = params;

  if (!isCommercialWhatsAppVoucher(voucher)) {
    throw new Error('WhatsApp Cloud API sending is enabled only for commercial vouchers.');
  }

  const meta = getVoucherMeta(voucher);
  let pdfBase64: string | undefined;
  let pdfFilename: string | undefined;

  if (attachPdf) {
    onStageChange?.('generating-pdf');
    const generated = await generateVoucherPdfBlob(
      voucher,
      exportCtx,
      printOptions,
      sourceContainer
    );
    pdfBase64 = await blobToBase64(generated.blob);
    pdfFilename = generated.filename;
  }

  onStageChange?.('sending');
  const headers = await getAuthHeaders();
  const response = await fetch('/api/whatsapp/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      voucherKind: voucher.kind,
      voucherRef: meta.refNumber,
      voucherTitle: meta.title,
      to: recipientDigits,
      message,
      attachPdf,
      pdfBase64,
      pdfFilename,
      useTemplate,
      templateName,
      templateLang,
    }),
  });

  const data = (await response.json().catch(() => null)) as
    | (WhatsAppSendResult & { error?: string })
    | null;

  if (!response.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to send WhatsApp message via Meta Cloud API.');
  }

  return data;
}
