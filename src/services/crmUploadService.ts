import { auth } from '../firebase';
import { TicketAttachment } from '../types';

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_CRM_FILE_BYTES = 6 * 1024 * 1024; // 6 MB

export function validateCrmUploadFile(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return `"${file.name}" is not supported. Upload JPG, PNG, WEBP photos or PDF files only.`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_CRM_FILE_BYTES) {
    return `"${file.name}" exceeds the 6 MB limit.`;
  }
  return null;
}

export async function uploadCrmAttachment(
  file: File,
  partyPortalGmail: string
): Promise<TicketAttachment> {
  const validationError = validateCrmUploadFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to upload CRM files.');
  }

  const idToken = await user.getIdToken();
  const resp = await fetch('/api/crm/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': file.type,
      'X-File-Name': encodeURIComponent(file.name),
      'X-Party-Gmail': partyPortalGmail.trim().toLowerCase(),
    },
    body: file,
  });

  const data = (await resp.json().catch(() => ({}))) as Partial<TicketAttachment> & {
    error?: string;
  };
  if (!resp.ok || !data.id || !data.url) {
    throw new Error(data.error || `Failed to upload ${file.name}.`);
  }

  return {
    id: data.id,
    name: data.name || file.name,
    mimeType: data.mimeType || file.type,
    kind: data.kind || (file.type === 'application/pdf' ? 'pdf' : 'photo'),
    size: data.size || file.size,
    url: data.url,
    uploadedBy: data.uploadedBy || user.displayName || user.email || 'User',
    uploadedByRole: data.uploadedByRole || 'client',
    uploadedAt: data.uploadedAt || '',
  };
}

export async function fetchAuthenticatedCrmBlobUrl(url: string): Promise<string> {
  if (!/^\/api\/crm\/files\/crm_[0-9]+_[a-f0-9]{16}$/.test(url)) {
    throw new Error('Invalid attachment URL.');
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required to view attachment.');
  }
  const idToken = await user.getIdToken();
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!resp.ok) {
    throw new Error('Unable to load attachment.');
  }
  const blob = await resp.blob();
  return URL.createObjectURL(blob);
}

export async function deleteCrmAttachmentFile(fileId: string): Promise<void> {
  if (!/^crm_[0-9]+_[a-f0-9]{16}$/.test(fileId)) return;
  const user = auth.currentUser;
  if (!user) return;
  const idToken = await user.getIdToken();
  await fetch(`/api/crm/files/${fileId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
}
