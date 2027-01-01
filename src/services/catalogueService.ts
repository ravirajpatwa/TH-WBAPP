import { apiRequest, emitDbChange } from './dbClient';
import type {
  CatalogueShareLinkRecord,
  ItemCataloguePhoto,
  PublicCatalogueContext,
  PublicCatalogueItem,
} from '../types';

export interface StaffCatalogueItem extends PublicCatalogueItem {
  catalogVisible?: boolean;
}

const ALLOWED_INPUT_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_DIMENSION = 1600;

/**
 * Compresses and resizes a user-selected image file in the browser using Canvas
 * so design photography stays razor-sharp for 2x zoom while loading fast.
 */
export async function compressImageForCatalogue(
  file: File
): Promise<{ dataUrl: string; mimeType: string; fileName: string }> {
  const rawMime = (file.type || '').toLowerCase();
  if (!ALLOWED_INPUT_MIME.has(rawMime)) {
    throw new Error('Only JPG, PNG, and WEBP image files are supported.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image file is larger than 20 MB. Please choose a smaller photo.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Invalid image dimensions.');
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image processing.');
    }

    // Fill white background when converting transparent PNG to JPEG if needed
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP when supported, fallback to JPEG for crisp textile detail & compact size
    let outputMime = 'image/webp';
    let dataUrl = canvas.toDataURL('image/webp', 0.84);
    if (!dataUrl.startsWith('data:image/webp;base64,')) {
      outputMime = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    }

    // If still larger than ~2.8MB base64 (~2.1MB binary), step quality down once
    if (dataUrl.length > 3_800_000) {
      outputMime = 'image/jpeg';
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    }

    const ext = outputMime === 'image/webp' ? '.webp' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'design';
    return {
      dataUrl,
      mimeType: outputMime,
      fileName: `${baseName}${ext}`,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function fetchAuthenticatedCatalogueItems(
  options: { includeHiddenForStaff?: boolean } = {}
): Promise<StaffCatalogueItem[]> {
  const qs = options.includeHiddenForStaff ? '?includeHidden=true' : '';
  const data = await apiRequest<{ items: StaffCatalogueItem[] }>(
    `/api/catalogue/items${qs}`,
    { method: 'GET' }
  );
  return Array.isArray(data?.items) ? data.items : [];
}

export async function fetchItemCataloguePhotos(itemId: string): Promise<ItemCataloguePhoto[]> {
  const data = await apiRequest<{ photos: ItemCataloguePhoto[] }>(
    `/api/catalogue/items/${encodeURIComponent(itemId)}/photos`,
    { method: 'GET' }
  );
  return Array.isArray(data?.photos) ? data.photos : [];
}

export async function uploadItemCataloguePhoto(params: {
  itemId: string;
  imageDataUrl: string;
  fileName: string;
  caption: string;
  isCover?: boolean;
}): Promise<ItemCataloguePhoto> {
  const data = await apiRequest<{ photo: ItemCataloguePhoto }>(
    `/api/catalogue/items/${encodeURIComponent(params.itemId)}/photos`,
    {
      method: 'POST',
      body: {
        imageDataUrl: params.imageDataUrl,
        fileName: params.fileName,
        caption: params.caption,
        isCover: params.isCover,
      },
    }
  );
  emitDbChange(['items', 'catalogue']);
  return data.photo;
}

export async function updateItemCataloguePhoto(
  photoId: string,
  patch: { caption?: string; isCover?: boolean; sortOrder?: number }
): Promise<ItemCataloguePhoto> {
  const data = await apiRequest<{ photo: ItemCataloguePhoto }>(
    `/api/catalogue/photos/${encodeURIComponent(photoId)}`,
    {
      method: 'PATCH',
      body: patch,
    }
  );
  emitDbChange(['items', 'catalogue']);
  return data.photo;
}

export async function reorderItemCataloguePhotos(
  itemId: string,
  photoIds: string[]
): Promise<void> {
  await apiRequest(`/api/catalogue/items/${encodeURIComponent(itemId)}/photos/reorder`, {
    method: 'POST',
    body: { photoIds },
  });
  emitDbChange(['items', 'catalogue']);
}

export async function deleteItemCataloguePhoto(photoId: string): Promise<void> {
  await apiRequest(`/api/catalogue/photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['items', 'catalogue']);
}

export async function updateItemCatalogueVisibility(
  itemId: string,
  catalogVisible: boolean
): Promise<void> {
  await apiRequest(`/api/catalogue/items/${encodeURIComponent(itemId)}/visibility`, {
    method: 'PATCH',
    body: { catalogVisible },
  });
  emitDbChange(['items', 'catalogue']);
}

export async function replaceItemCataloguePhotoImage(params: {
  photoId: string;
  imageDataUrl: string;
  fileName: string;
}): Promise<ItemCataloguePhoto> {
  const data = await apiRequest<{ photo: ItemCataloguePhoto }>(
    `/api/catalogue/photos/${encodeURIComponent(params.photoId)}/image`,
    {
      method: 'PUT',
      body: {
        imageDataUrl: params.imageDataUrl,
        fileName: params.fileName,
      },
    }
  );
  emitDbChange(['items', 'catalogue']);
  return data.photo;
}

export async function listCatalogueShareLinks(): Promise<CatalogueShareLinkRecord[]> {
  const data = await apiRequest<{ links: CatalogueShareLinkRecord[] }>(
    '/api/catalogue/share-links',
    { method: 'GET' }
  );
  return Array.isArray(data?.links) ? data.links : [];
}

export async function createCatalogueShareLink(input: {
  label?: string;
  noteForVisitors?: string;
  expiresInDays?: number | null;
}): Promise<CatalogueShareLinkRecord> {
  const data = await apiRequest<{ link: CatalogueShareLinkRecord }>(
    '/api/catalogue/share-links',
    {
      method: 'POST',
      body: input,
    }
  );
  return data.link;
}

export async function revokeCatalogueShareLink(id: string): Promise<CatalogueShareLinkRecord> {
  const data = await apiRequest<{ link: CatalogueShareLinkRecord }>(
    `/api/catalogue/share-links/${encodeURIComponent(id)}/revoke`,
    { method: 'POST' }
  );
  return data.link;
}

export async function fetchPublicCatalogueContext(
  token: string
): Promise<PublicCatalogueContext> {
  const res = await fetch(`/api/public/catalogue/${encodeURIComponent(token.trim())}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof payload?.error === 'string'
        ? payload.error
        : 'This design catalogue link is invalid or no longer active.'
    );
  }
  return payload as PublicCatalogueContext;
}

export function buildPublicCatalogueUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  return `${origin}/?catalogue=${encodeURIComponent(token)}`;
}
