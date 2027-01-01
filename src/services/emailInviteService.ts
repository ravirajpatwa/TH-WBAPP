import { isValidEmailAddress } from '../types';

export type InviteRecipientKind = 'employee' | 'agent' | 'staff';

export interface EmailInvitationDraft {
  kind: InviteRecipientKind;
  recipientName: string;
  recipientEmail: string;
  roleLabel: string;
  portalLabel: 'Staff Portal' | 'Agent Portal' | 'Workforce Portal';
  portalDropdownName: 'Staff' | 'Agent' | 'Workforce';
  code?: string;
  department?: string;
  designation?: string;
  territory?: string;
  companyName: string;
  invitedByName: string;
  invitedByEmail: string;
  appUrl: string;
}

export class GmailAuthExpiredError extends Error {
  constructor(message = 'Your Gmail session expired. Please reconnect Gmail to send this invitation.') {
    super(message);
    this.name = 'GmailAuthExpiredError';
  }
}

/** Strips CR/LF and ASCII control characters to prevent MIME header injection. */
function sanitizeHeaderValue(value: string): string {
  return String(value || '')
    .replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ')
    .trim();
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function validateSafeHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback below
  }
  return typeof window !== 'undefined' ? window.location.origin : '';
}

function encodeMimeHeaderUtf8(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function buildDefaultInvitationSubject(draft: EmailInvitationDraft): string {
  const company = sanitizeHeaderValue(draft.companyName || 'Thakur Handloom');
  return `You're invited to ${company} — OrderBook (${draft.portalLabel})`;
}

export function buildDefaultInvitationNote(draft: EmailInvitationDraft): string {
  const company = draft.companyName || 'Thakur Handloom';
  if (draft.kind === 'agent') {
    return `Welcome to ${company}! Your Sales Agent portal access has been configured so you can place party indents, track dispatches, and monitor order balances online.`;
  }
  if (draft.kind === 'staff') {
    return `Your ${draft.roleLabel} account is now ready on ${company} OrderBook. You can sign in right away to access your assigned workspace modules.`;
  }
  return `Welcome to ${company}! Your employee profile has been linked to OrderBook so you can sign in to check your assigned workspace, duties, and attendance records.`;
}

function buildInvitationMimeMessage(params: {
  draft: EmailInvitationDraft;
  subject: string;
  personalNote: string;
}): string {
  const { draft } = params;
  const toEmail = sanitizeHeaderValue(draft.recipientEmail).toLowerCase();
  if (!isValidEmailAddress(toEmail)) {
    throw new Error('Recipient email address is not valid.');
  }

  const company = sanitizeHeaderValue(draft.companyName || 'Thakur Handloom');
  const recipientName = sanitizeHeaderValue(draft.recipientName || 'Team Member');
  const invitedByName = sanitizeHeaderValue(draft.invitedByName || company);
  const invitedByEmail = sanitizeHeaderValue(draft.invitedByEmail);
  const subject = sanitizeHeaderValue(params.subject || buildDefaultInvitationSubject(draft));
  const safeAppUrl = validateSafeHttpUrl(draft.appUrl);
  const personalNote = String(params.personalNote || '').trim();

  const detailLines: Array<{ label: string; value: string }> = [
    { label: 'Portal', value: draft.portalLabel },
    { label: 'Role / Category', value: draft.roleLabel },
    { label: 'Sign-In Email', value: toEmail },
  ];
  if (draft.code) {
    detailLines.push({
      label: draft.kind === 'agent' ? 'Agent Code' : 'Staff / Employee Code',
      value: sanitizeHeaderValue(draft.code),
    });
  }
  if (draft.department) {
    detailLines.push({ label: 'Department', value: sanitizeHeaderValue(draft.department) });
  }
  if (draft.designation) {
    detailLines.push({ label: 'Designation', value: sanitizeHeaderValue(draft.designation) });
  }
  if (draft.territory) {
    detailLines.push({ label: 'Territory', value: sanitizeHeaderValue(draft.territory) });
  }

  const plainText = [
    `Hello ${recipientName},`,
    '',
    personalNote || buildDefaultInvitationNote(draft),
    '',
    'ACCOUNT DETAILS',
    ...detailLines.map((item) => `- ${item.label}: ${item.value}`),
    '',
    'HOW TO SIGN IN',
    `1. Open ${company} OrderBook: ${safeAppUrl}`,
    `2. Select "${draft.portalDropdownName}" in the Portal dropdown.`,
    `3. Sign in with Google using ${toEmail}.`,
    '',
    `Invited by ${invitedByName}${invitedByEmail ? ` (${invitedByEmail})` : ''}`,
    `${company} — OrderBook ERP`,
  ].join('\r\n');

  const detailsRowsHtml = detailLines
    .map(
      (item) => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #D8E0EE;color:#5C6B8A;font-size:12px;font-weight:600;width:40%;">${escapeHtml(
            item.label
          )}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #D8E0EE;color:#14204A;font-size:13px;font-weight:600;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(
            item.value
          )}</td>
        </tr>`
    )
    .join('');

  const noteHtml = escapeHtml(personalNote || buildDefaultInvitationNote(draft)).replace(
    /\r?\n/g,
    '<br />'
  );

  const htmlBody = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background-color:#F4F6FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14204A;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #D8E0EE;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="height:4px;background:linear-gradient(90deg,#A51931 0%,#A51931 16.66%,#FFFFFF 16.66%,#FFFFFF 33.33%,#1B2A5E 33.33%,#1B2A5E 66.66%,#FFFFFF 66.66%,#FFFFFF 83.33%,#A51931 83.33%,#A51931 100%);"></td>
      </tr>
      <tr>
        <td style="background:#1B2A5E;padding:22px 26px;">
          <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#FF8A9D;font-weight:700;">Portal Invitation</div>
          <div style="margin-top:4px;font-size:20px;font-weight:700;color:#FFFFFF;">${escapeHtml(
            company
          )} — OrderBook</div>
        </td>
      </tr>
      <tr>
        <td style="padding:26px;">
          <p style="margin:0 0 12px;font-size:15px;font-weight:600;color:#14204A;">Hello ${escapeHtml(
            recipientName
          )},</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#2D3B63;">${noteHtml}</p>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #D8E0EE;border-radius:10px;overflow:hidden;background:#F8FAFD;margin-bottom:20px;">
            ${detailsRowsHtml}
          </table>

          <div style="margin-bottom:22px;">
            <a href="${escapeHtml(
              safeAppUrl
            )}" style="display:inline-block;padding:12px 22px;background:#1B2A5E;color:#FFFFFF;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;letter-spacing:0.02em;">Open ${escapeHtml(
    draft.portalLabel
  )}</a>
          </div>

          <div style="padding:14px 16px;background:#FDF2F4;border:1px solid #F5C2CB;border-radius:10px;font-size:12px;line-height:1.6;color:#44537A;">
            <strong style="color:#A51931;">How to sign in:</strong><br />
            1. Open <a href="${escapeHtml(
              safeAppUrl
            )}" style="color:#1B2A5E;font-weight:600;">${escapeHtml(safeAppUrl)}</a><br />
            2. Choose <strong>${escapeHtml(
              draft.portalDropdownName
            )}</strong> from the Portal selector.<br />
            3. Sign in with Google using <strong>${escapeHtml(toEmail)}</strong>.
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 26px;background:#F4F6FA;border-top:1px solid #D8E0EE;font-size:11px;color:#5C6B8A;">
          Sent by ${escapeHtml(invitedByName)}${
    invitedByEmail ? ` (${escapeHtml(invitedByEmail)})` : ''
  } via ${escapeHtml(company)} OrderBook.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const boundary = `orderbook_invite_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;

  return [
    `To: ${toEmail}`,
    `Subject: ${encodeMimeHeaderUtf8(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    plainText,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    htmlBody,
    '',
    `--${boundary}--`,
  ].join('\r\n');
}

export async function sendInvitationEmailViaGmail(params: {
  accessToken: string;
  draft: EmailInvitationDraft;
  subject: string;
  personalNote: string;
}): Promise<{ messageId: string; threadId?: string }> {
  const mime = buildInvitationMimeMessage({
    draft: params.draft,
    subject: params.subject,
    personalNote: params.personalNote,
  });

  const raw = encodeBase64UrlUtf8(mime);

  const response = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.json().catch(() => null);
    const errMsg =
      (errBody as { error?: { message?: string } } | null)?.error?.message || '';
    if (response.status === 401 || errMsg.toLowerCase().includes('insufficient')) {
      throw new GmailAuthExpiredError(
        'Gmail permission is required or has expired. Click the Google button below to reconnect Gmail and send this invitation.'
      );
    }
    throw new Error(
      errMsg ||
        'Gmail denied sending this email. Please ensure Gmail API is enabled and your account has permission.'
    );
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => null);
    const errMsg =
      (errBody as { error?: { message?: string } } | null)?.error?.message ||
      `Gmail API error (${response.status})`;
    throw new Error(errMsg);
  }

  const data = (await response.json()) as { id?: string; threadId?: string };
  return {
    messageId: data.id || 'sent',
    threadId: data.threadId,
  };
}
