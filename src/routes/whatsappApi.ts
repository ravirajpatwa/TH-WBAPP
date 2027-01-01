import express from 'express';
import { verifyUnifiedBearerToken } from '../lib/whatsappSession.ts';
import { resolveServerUserRole } from '../middleware/auth.ts';
import { consumeRateLimit } from '../lib/rateLimiter.ts';
import { isStaffRole, type UserRole } from '../types.ts';

const router = express.Router();

const COMMERCIAL_VOUCHER_KINDS = new Set([
  'sales_order',
  'packing_slip',
  'purchase_order',
  'pricelist',
  'balance_statement',
]);

const GRAPH_API_HOST = 'https://graph.facebook.com';
const API_VERSION_PATTERN = /^v\d+\.\d+$/;
const PHONE_NUMBER_ID_PATTERN = /^\d{5,25}$/;
const E164_DIGITS_PATTERN = /^\d{10,15}$/;
const TEMPLATE_NAME_PATTERN = /^[a-z0-9_]{1,128}$/;
const TEMPLATE_LANG_PATTERN = /^[a-z]{2}(?:_[A-Z]{2})?$/;
const MAX_PDF_BYTES = 8 * 1024 * 1024;
const MAX_DOCUMENT_CAPTION_LEN = 1024;
const MAX_TEXT_BODY_LEN = 4096;

interface VerifiedCaller {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isStaff: boolean;
}

async function verifyStaffBearer(authHeader: string | undefined): Promise<VerifiedCaller> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing Authorization Bearer token.');
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new Error('Missing Authorization Bearer token.');
  }

  const verified = await verifyUnifiedBearerToken(token);
  if (!verified.emailVerified || !verified.email) {
    throw new Error('Verified account is required to send vouchers.');
  }

  const dbRole = await resolveServerUserRole(verified.email, verified.emailVerified);
  const role: UserRole =
    verified.authMethod === 'whatsapp' &&
    !isStaffRole(dbRole) &&
    verified.whatsappRole &&
    isStaffRole(verified.whatsappRole)
      ? verified.whatsappRole
      : dbRole;

  return {
    uid: verified.uid,
    email: verified.email,
    displayName: verified.displayName,
    role,
    isStaff: isStaffRole(role),
  };
}

function getWhatsAppConfig() {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const rawVersion = (process.env.WHATSAPP_API_VERSION || 'v22.0').trim();
  const apiVersion = API_VERSION_PATTERN.test(rawVersion) ? rawVersion : 'v22.0';

  const missing: string[] = [];
  if (!accessToken || accessToken === 'MY_WHATSAPP_ACCESS_TOKEN') {
    missing.push('WHATSAPP_ACCESS_TOKEN');
  }
  if (!phoneNumberId || phoneNumberId === 'MY_WHATSAPP_PHONE_NUMBER_ID') {
    missing.push('WHATSAPP_PHONE_NUMBER_ID');
  }

  const validPhoneId = PHONE_NUMBER_ID_PATTERN.test(phoneNumberId);
  return {
    accessToken,
    phoneNumberId,
    apiVersion,
    missing,
    configured: missing.length === 0 && validPhoneId,
    invalidPhoneNumberId: missing.length === 0 && !validPhoneId,
  };
}

function sanitizePdfFilename(raw: unknown, fallback = 'voucher.pdf'): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = str
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

function normalizeRecipientDigits(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : '';
  const digits = str.replace(/\D+/g, '');
  return digits;
}

function formatMetaApiError(
  status: number,
  payload: unknown,
  fallback: string
): { status: number; message: string; code?: number; subcode?: number } {
  const errObj =
    payload && typeof payload === 'object' && 'error' in payload
      ? (payload as {
          error?: {
            message?: string;
            code?: number;
            error_subcode?: number;
            error_user_msg?: string;
            error_data?: { details?: string };
          };
        }).error
      : undefined;

  const code = errObj?.code;
  const subcode = errObj?.error_subcode;
  const rawMessage =
    errObj?.error_user_msg ||
    errObj?.error_data?.details ||
    errObj?.message ||
    fallback;

  if (code === 190) {
    return {
      status: 401,
      code,
      subcode,
      message:
        'Meta WhatsApp access token is invalid or expired. Update WHATSAPP_ACCESS_TOKEN in Settings → Secrets.',
    };
  }
  if (code === 131047) {
    return {
      status: 400,
      code,
      subcode,
      message:
        'Recipient is outside Meta’s 24-hour customer service window. Enable "Approved Template" mode below to initiate a new conversation, or wait for the recipient to message your WhatsApp Business number.',
    };
  }
  if (code === 131030) {
    return {
      status: 400,
      code,
      subcode,
      message:
        'Recipient phone number is not in your Meta WhatsApp test allowlist. Add this number in Meta Developer Dashboard or switch to a live WhatsApp Business phone number.',
    };
  }
  if (code === 132001) {
    return {
      status: 400,
      code,
      subcode,
      message:
        'The specified Meta WhatsApp template name or language was not found or is not yet approved.',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 502,
    code,
    subcode,
    message: rawMessage,
  };
}

async function uploadPdfToMetaMedia(params: {
  apiVersion: string;
  phoneNumberId: string;
  accessToken: string;
  pdfBuffer: Buffer;
  filename: string;
}): Promise<string> {
  const { apiVersion, phoneNumberId, accessToken, pdfBuffer, filename } = params;
  const endpoint = `${GRAPH_API_HOST}/${apiVersion}/${phoneNumberId}/media`;

  const formData = new FormData();
  formData.append('messaging_product', 'whatsapp');
  formData.append('type', 'application/pdf');
  const blob = new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' });
  formData.append('file', blob, filename);

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: formData,
  });

  const data = (await response.json().catch(() => null)) as
    | { id?: string; error?: unknown }
    | null;

  if (!response.ok || !data?.id) {
    const formatted = formatMetaApiError(
      response.status,
      data,
      'Failed to upload voucher PDF to Meta WhatsApp Media API.'
    );
    const err = new Error(formatted.message) as Error & {
      httpStatus?: number;
      metaCode?: number;
    };
    err.httpStatus = formatted.status;
    err.metaCode = formatted.code;
    throw err;
  }

  return data.id;
}

async function postMetaWhatsAppMessage(params: {
  apiVersion: string;
  phoneNumberId: string;
  accessToken: string;
  body: Record<string, unknown>;
}): Promise<{ messageId: string; waId: string }> {
  const { apiVersion, phoneNumberId, accessToken, body } = params;
  const endpoint = `${GRAPH_API_HOST}/${apiVersion}/${phoneNumberId}/messages`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => null)) as
    | {
        messages?: Array<{ id?: string }>;
        contacts?: Array<{ wa_id?: string; input?: string }>;
        error?: unknown;
      }
    | null;

  if (!response.ok || !data?.messages?.[0]?.id) {
    const formatted = formatMetaApiError(
      response.status,
      data,
      'Meta WhatsApp Cloud API rejected the message request.'
    );
    const err = new Error(formatted.message) as Error & {
      httpStatus?: number;
      metaCode?: number;
    };
    err.httpStatus = formatted.status;
    err.metaCode = formatted.code;
    throw err;
  }

  return {
    messageId: data.messages[0].id,
    waId: data.contacts?.[0]?.wa_id || String(body.to || ''),
  };
}

// =========================================================================
// GET /api/whatsapp/status — Authenticated server configuration check
// =========================================================================
router.get('/status', async (req, res) => {
  try {
    const caller = await verifyStaffBearer(req.headers.authorization);
    if (!caller.isStaff) {
      return res.status(403).json({ error: 'Staff access is required to check WhatsApp API status.' });
    }
    const cfg = getWhatsAppConfig();
    return res.json({
      configured: cfg.configured,
      missing: cfg.missing,
      invalidPhoneNumberId: cfg.invalidPhoneNumberId,
      apiVersion: cfg.apiVersion,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unauthorized.';
    return res.status(401).json({ error: message });
  }
});

// =========================================================================
// POST /api/whatsapp/send — Authenticated Staff commercial voucher dispatch
// =========================================================================
router.post('/send', express.json({ limit: '12mb' }), async (req, res) => {
  try {
    const caller = await verifyStaffBearer(req.headers.authorization);
    if (!caller.isStaff) {
      return res.status(403).json({
        error: 'Only authorized Mill Staff accounts can dispatch commercial vouchers via WhatsApp Cloud API.',
      });
    }

    const dispatchLimit = consumeRateLimit(
      'whatsapp_dispatch',
      `uid:${caller.uid}`,
      { path: req.originalUrl, method: req.method }
    );
    if (!dispatchLimit.allowed) {
      res.setHeader('Retry-After', String(dispatchLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'WhatsApp dispatch burst limit reached. Please wait a few minutes before sending more vouchers.',
        retryAfterSeconds: dispatchLimit.retryAfterSeconds,
      });
    }

    const cfg = getWhatsAppConfig();

    if (!cfg.configured) {
      return res.status(503).json({
        error: cfg.invalidPhoneNumberId
          ? 'WHATSAPP_PHONE_NUMBER_ID must be a numeric Meta Phone Number ID.'
          : `Meta WhatsApp Cloud API is not configured yet. Set ${cfg.missing.join(
              ' and '
            )} in Settings → Secrets.`,
        missing: cfg.missing,
      });
    }

    const body = (req.body || {}) as {
      voucherKind?: unknown;
      voucherRef?: unknown;
      voucherTitle?: unknown;
      to?: unknown;
      message?: unknown;
      attachPdf?: unknown;
      pdfBase64?: unknown;
      pdfFilename?: unknown;
      useTemplate?: unknown;
      templateName?: unknown;
      templateLang?: unknown;
    };

    const voucherKind = typeof body.voucherKind === 'string' ? body.voucherKind.trim() : '';
    if (!COMMERCIAL_VOUCHER_KINDS.has(voucherKind)) {
      return res.status(400).json({
        error:
          'WhatsApp Cloud API sending is enabled only for commercial vouchers (Sales Order, Packing Slip, Purchase Order, Pricelist, and Balance Due Statement).',
      });
    }

    const recipientDigits = normalizeRecipientDigits(body.to);
    if (!E164_DIGITS_PATTERN.test(recipientDigits)) {
      return res.status(400).json({
        error:
          'Enter a valid WhatsApp phone number with country code (10–15 digits, e.g. 919876543210).',
      });
    }

    const useTemplate = body.useTemplate === true;
    const attachPdf = body.attachPdf === true;
    const messageText =
      typeof body.message === 'string' ? body.message.trim().slice(0, MAX_TEXT_BODY_LEN) : '';
    const voucherRef =
      typeof body.voucherRef === 'string' ? body.voucherRef.trim().slice(0, 80) : '';
    const voucherTitle =
      typeof body.voucherTitle === 'string' ? body.voucherTitle.trim().slice(0, 100) : 'Voucher';

    if (!useTemplate && !messageText) {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }

    let templateName = '';
    let templateLang = 'en';
    if (useTemplate) {
      templateName =
        typeof body.templateName === 'string' ? body.templateName.trim().toLowerCase() : '';
      templateLang =
        typeof body.templateLang === 'string' && body.templateLang.trim()
          ? body.templateLang.trim()
          : 'en';
      if (!TEMPLATE_NAME_PATTERN.test(templateName)) {
        return res.status(400).json({
          error:
            'Template name must use lowercase letters, numbers, and underscores only (e.g. voucher_dispatch_update).',
        });
      }
      if (!TEMPLATE_LANG_PATTERN.test(templateLang)) {
        return res.status(400).json({
          error: 'Template language code must be valid (e.g. en or en_US).',
        });
      }
    }

    // Step 1: Validate & upload PDF if attachPdf is enabled
    let mediaId: string | undefined;
    let pdfFilename = '';
    if (attachPdf) {
      if (typeof body.pdfBase64 !== 'string' || !body.pdfBase64.trim()) {
        return res.status(400).json({
          error: 'PDF attachment data is missing. Try again or disable PDF attachment.',
        });
      }

      const cleanBase64 = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
      const pdfBuffer = Buffer.from(cleanBase64, 'base64');
      if (pdfBuffer.length === 0) {
        return res.status(400).json({ error: 'Generated PDF attachment is empty.' });
      }
      if (pdfBuffer.length > MAX_PDF_BYTES) {
        return res.status(413).json({ error: 'PDF attachment exceeds the 8 MB limit.' });
      }
      if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return res.status(400).json({
          error: 'Invalid PDF file payload. Only genuine PDF documents can be attached.',
        });
      }

      pdfFilename = sanitizePdfFilename(body.pdfFilename, `${voucherKind}.pdf`);
      mediaId = await uploadPdfToMetaMedia({
        apiVersion: cfg.apiVersion,
        phoneNumberId: cfg.phoneNumberId,
        accessToken: cfg.accessToken,
        pdfBuffer,
        filename: pdfFilename,
      });
    }

    // Step 2: Send WhatsApp message via Meta Graph API
    let primaryResult: { messageId: string; waId: string };
    let secondaryMessageId: string | undefined;

    if (useTemplate) {
      const components: Array<Record<string, unknown>> = [];
      if (mediaId) {
        components.push({
          type: 'header',
          parameters: [
            {
              type: 'document',
              document: {
                id: mediaId,
                filename: pdfFilename,
              },
            },
          ],
        });
      }

      primaryResult = await postMetaWhatsAppMessage({
        apiVersion: cfg.apiVersion,
        phoneNumberId: cfg.phoneNumberId,
        accessToken: cfg.accessToken,
        body: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipientDigits,
          type: 'template',
          template: {
            name: templateName,
            language: { code: templateLang },
            ...(components.length > 0 ? { components } : {}),
          },
        },
      });
    } else if (mediaId) {
      const fitsInCaption = messageText.length <= MAX_DOCUMENT_CAPTION_LEN;
      const caption = fitsInCaption
        ? messageText
        : `${voucherTitle}${voucherRef ? ` (${voucherRef})` : ''} — Full summary follows below.`.slice(
            0,
            MAX_DOCUMENT_CAPTION_LEN
          );

      primaryResult = await postMetaWhatsAppMessage({
        apiVersion: cfg.apiVersion,
        phoneNumberId: cfg.phoneNumberId,
        accessToken: cfg.accessToken,
        body: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipientDigits,
          type: 'document',
          document: {
            id: mediaId,
            filename: pdfFilename,
            caption,
          },
        },
      });

      if (!fitsInCaption) {
        const followUp = await postMetaWhatsAppMessage({
          apiVersion: cfg.apiVersion,
          phoneNumberId: cfg.phoneNumberId,
          accessToken: cfg.accessToken,
          body: {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: recipientDigits,
            type: 'text',
            text: {
              preview_url: false,
              body: messageText,
            },
          },
        });
        secondaryMessageId = followUp.messageId;
      }
    } else {
      primaryResult = await postMetaWhatsAppMessage({
        apiVersion: cfg.apiVersion,
        phoneNumberId: cfg.phoneNumberId,
        accessToken: cfg.accessToken,
        body: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipientDigits,
          type: 'text',
          text: {
            preview_url: false,
            body: messageText,
          },
        },
      });
    }

    return res.json({
      ok: true,
      messageId: primaryResult.messageId,
      secondaryMessageId,
      mediaId,
      waId: primaryResult.waId,
      recipientPhone: recipientDigits,
      attachedPdf: Boolean(mediaId),
      usedTemplate: useTemplate,
      sentAtIso: new Date().toISOString(),
    });
  } catch (error) {
    const err = error as Error & { httpStatus?: number; metaCode?: number };
    const message = err?.message || 'Unable to send WhatsApp message right now.';
    const lower = message.toLowerCase();
    const status =
      err?.httpStatus ||
      (lower.includes('missing authorization') ||
      lower.includes('token') ||
      lower.includes('verified google account')
        ? 401
        : 500);
    return res.status(status).json({
      error: message,
      metaCode: err?.metaCode,
    });
  }
});

export default router;
