export type CompressionPresetId = 'light' | 'balanced' | 'detail';
export type BgBackdropMode = 'transparent' | 'white' | 'canvas';

export interface ImageProcessingOptions {
  removeBackground: boolean;
  bgTolerance: number; // 12..65 (default 30)
  bgSoftEdge: boolean;
  backdrop: BgBackdropMode;
  preset: CompressionPresetId;
  customQuality?: number; // 0.45..0.92
  customMaxDimension?: number; // 800..1600
}

export interface ProcessedImageResult {
  dataUrl: string;
  mimeType: string;
  fileName: string;
  originalBytes: number;
  optimizedBytes: number;
  savingsPercent: number;
  width: number;
  height: number;
}

export const COMPRESSION_PRESETS: Record<
  CompressionPresetId,
  {
    id: CompressionPresetId;
    label: string;
    shortLabel: string;
    maxDimension: number;
    quality: number;
    softTargetBytes: number;
    description: string;
  }
> = {
  light: {
    id: 'light',
    label: 'Ultra-Light Web',
    shortLabel: 'Ultra-Light',
    maxDimension: 1200,
    quality: 0.72,
    softTargetBytes: 150 * 1024,
    description: 'Fastest page & mobile load (~60–150 KB)',
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced Lookbook',
    shortLabel: 'Balanced',
    maxDimension: 1400,
    quality: 0.8,
    softTargetBytes: 280 * 1024,
    description: 'Crisp zoom with light weight (~130–260 KB)',
  },
  detail: {
    id: 'detail',
    label: 'High Weave Detail',
    shortLabel: 'High Detail',
    maxDimension: 1600,
    quality: 0.88,
    softTargetBytes: 480 * 1024,
    description: 'Maximum thread & zari clarity (~240–450 KB)',
  },
};

export const DEFAULT_IMAGE_PROCESSING_OPTIONS: ImageProcessingOptions = {
  removeBackground: false,
  bgTolerance: 30,
  bgSoftEdge: true,
  backdrop: 'white',
  preset: 'light',
};

interface RgbCluster {
  r: number;
  g: number;
  b: number;
  count: number;
}

/**
 * Perceptual weighted Redmean RGB distance (fast approximation of CIE Lab ΔE, 0..~765 normalized to ~0..255).
 */
function perceptualDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const weighted =
    (2 + rMean / 256) * dr * dr +
    4 * dg * dg +
    (2 + (255 - rMean) / 256) * db * db;
  return Math.sqrt(weighted) * 0.333;
}

/**
 * Samples pixels along the 4 borders of the image and clusters them into up to 3
 * dominant background colors to handle studio lighting gradients and subtle shadows.
 */
function extractBorderBackgroundClusters(
  data: Uint8ClampedArray,
  width: number,
  height: number
): RgbCluster[] {
  const clusters: RgbCluster[] = [];
  const stepX = Math.max(1, Math.floor(width / 80));
  const stepY = Math.max(1, Math.floor(height / 80));
  const borderDepth = Math.max(2, Math.min(8, Math.floor(Math.min(width, height) * 0.015)));

  const addSample = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] < 200) return;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];

    for (const c of clusters) {
      if (perceptualDist(r, g, b, c.r, c.g, c.b) < 22) {
        const nextCount = c.count + 1;
        c.r = (c.r * c.count + r) / nextCount;
        c.g = (c.g * c.count + g) / nextCount;
        c.b = (c.b * c.count + b) / nextCount;
        c.count = nextCount;
        return;
      }
    }
    if (clusters.length < 10) {
      clusters.push({ r, g, b, count: 1 });
    }
  };

  for (let d = 0; d < borderDepth; d++) {
    for (let x = 0; x < width; x += stepX) {
      addSample(x, d);
      addSample(x, height - 1 - d);
    }
    for (let y = 0; y < height; y += stepY) {
      addSample(d, y);
      addSample(width - 1 - d, y);
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  const totalSamples = clusters.reduce((s, c) => s + c.count, 0);
  if (totalSamples === 0) return [];

  // Keep dominant border clusters (at least 10% of border samples, up to top 3)
  const kept = clusters.filter((c, i) => i === 0 || c.count >= totalSamples * 0.1).slice(0, 3);
  return kept;
}

/**
 * Removes border-connected background pixels using perceptual color clustering,
 * typed-array BFS flood fill (protecting interior fabric details), soft edge feathering,
 * and subtle spill decontamination.
 */
function applySmartBackgroundRemoval(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tolerance: number,
  softEdge: boolean,
  backdrop: BgBackdropMode
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const total = width * height;

  const bgClusters = extractBorderBackgroundClusters(data, width, height);
  if (bgClusters.length === 0) return;

  const minDistToBg = (idx4: number): number => {
    const r = data[idx4];
    const g = data[idx4 + 1];
    const b = data[idx4 + 2];
    let best = 999;
    for (let i = 0; i < bgClusters.length; i++) {
      const c = bgClusters[i];
      const d = perceptualDist(r, g, b, c.r, c.g, c.b);
      if (d < best) best = d;
    }
    return best;
  };

  const hardTol = Math.max(10, Math.min(70, tolerance));
  const featherSpan = softEdge ? Math.max(10, Math.round(hardTol * 0.45)) : 4;
  const softTol = hardTol + featherSpan;

  // 0 = unvisited, 1 = definite background, 2 = soft edge fringe
  const mask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const p = y * width + x;
    if (mask[p] !== 0) return;
    const d = minDistToBg(p * 4);
    if (d <= hardTol) {
      mask[p] = 1;
      queue[tail++] = p;
    } else if (d <= softTol) {
      mask[p] = 2;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  // Fast 4-connected BFS flood fill from borders inward
  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;

    const visitNeighbor = (nx: number, ny: number) => {
      const np = ny * width + nx;
      if (mask[np] !== 0) return;
      const d = minDistToBg(np * 4);
      if (d <= hardTol) {
        mask[np] = 1;
        queue[tail++] = np;
      } else if (d <= softTol) {
        mask[np] = 2;
      }
    };

    if (x > 0) visitNeighbor(x - 1, y);
    if (x + 1 < width) visitNeighbor(x + 1, y);
    if (y > 0) visitNeighbor(x, y - 1);
    if (y + 1 < height) visitNeighbor(x, y + 1);
  }

  // Compute alpha map with smooth feather transition
  const alphaMap = new Uint8ClampedArray(total);
  for (let p = 0; p < total; p++) {
    const origA = data[p * 4 + 3];
    if (mask[p] === 1) {
      alphaMap[p] = 0;
    } else if (mask[p] === 2) {
      const d = minDistToBg(p * 4);
      const t = Math.max(0, Math.min(1, (d - hardTol) / featherSpan));
      // Smoothstep curve for natural textile edges
      const smooth = t * t * (3 - 2 * t);
      alphaMap[p] = Math.round(origA * smooth);
    } else {
      alphaMap[p] = origA;
    }
  }

  // 1-pass 3x3 edge alpha anti-aliasing only on boundary pixels
  if (softEdge) {
    const smoothed = new Uint8ClampedArray(alphaMap);
    for (let y = 1; y < height - 1; y++) {
      const rowOffset = y * width;
      for (let x = 1; x < width - 1; x++) {
        const p = rowOffset + x;
        const a = alphaMap[p];
        if (a === 255 && mask[p - 1] === 0 && mask[p + 1] === 0 && mask[p - width] === 0 && mask[p + width] === 0) {
          continue;
        }
        if (a === 0 && mask[p - 1] === 1 && mask[p + 1] === 1 && mask[p - width] === 1 && mask[p + width] === 1) {
          continue;
        }
        const avg =
          (alphaMap[p - width - 1] +
            alphaMap[p - width] * 2 +
            alphaMap[p - width + 1] +
            alphaMap[p - 1] * 2 +
            a * 4 +
            alphaMap[p + 1] * 2 +
            alphaMap[p + width - 1] +
            alphaMap[p + width] * 2 +
            alphaMap[p + width + 1]) >>
          4;
        smoothed[p] = avg;
      }
    }
    alphaMap.set(smoothed);
  }

  const fillRgb: [number, number, number] | null =
    backdrop === 'white'
      ? [255, 255, 255]
      : backdrop === 'canvas'
      ? [247, 248, 250]
      : null;

  for (let p = 0; p < total; p++) {
    const idx4 = p * 4;
    const a = alphaMap[p];
    if (fillRgb) {
      if (a === 0) {
        data[idx4] = fillRgb[0];
        data[idx4 + 1] = fillRgb[1];
        data[idx4 + 2] = fillRgb[2];
        data[idx4 + 3] = 255;
      } else if (a < 255) {
        const ratio = a / 255;
        const inv = 1 - ratio;
        data[idx4] = Math.round(data[idx4] * ratio + fillRgb[0] * inv);
        data[idx4 + 1] = Math.round(data[idx4 + 1] * ratio + fillRgb[1] * inv);
        data[idx4 + 2] = Math.round(data[idx4 + 2] * ratio + fillRgb[2] * inv);
        data[idx4 + 3] = 255;
      }
    } else {
      data[idx4 + 3] = a;
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return 0;
  const b64Len = dataUrl.length - comma - 1;
  return Math.max(1, Math.floor((b64Len * 3) / 4));
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for optimization.'));
    img.src = src;
  });
}

function encodeCanvasLight(
  canvas: HTMLCanvasElement,
  needsAlpha: boolean,
  quality: number,
  softTargetBytes: number
): { dataUrl: string; mimeType: string; bytes: number } {
  // Always prefer WebP first (supports both lossy light compression AND full transparency!)
  let q = Math.max(0.45, Math.min(0.94, quality));
  let dataUrl = canvas.toDataURL('image/webp', q);
  let mimeType = 'image/webp';

  if (!dataUrl.startsWith('data:image/webp;base64,')) {
    if (needsAlpha) {
      mimeType = 'image/png';
      dataUrl = canvas.toDataURL('image/png');
      return { dataUrl, mimeType, bytes: estimateBase64Bytes(dataUrl) };
    }
    mimeType = 'image/jpeg';
    dataUrl = canvas.toDataURL('image/jpeg', q);
  }

  let bytes = estimateBase64Bytes(dataUrl);

  // Adaptive compression pass: gently step down quality if significantly above soft target
  let attempts = 0;
  while (bytes > softTargetBytes * 1.45 && q > 0.5 && attempts < 3) {
    q = Math.max(0.48, q - 0.1);
    dataUrl = canvas.toDataURL(mimeType, q);
    bytes = estimateBase64Bytes(dataUrl);
    attempts++;
  }

  // Hard ceiling safety for database/network smoothness (~2.2 MB)
  while (bytes > 2_200_000 && q > 0.42) {
    q -= 0.08;
    dataUrl = canvas.toDataURL(mimeType, q);
    bytes = estimateBase64Bytes(dataUrl);
  }

  return { dataUrl, mimeType, bytes };
}

/**
 * Processes an uploaded File or existing photo URL with optional Smart Background Removal
 * and high-efficiency WebP compression for smooth, lightweight website loading.
 */
export async function processCatalogueImage(
  source: File | { imageUrl: string; fileName: string; originalBytes?: number },
  options: ImageProcessingOptions = DEFAULT_IMAGE_PROCESSING_OPTIONS
): Promise<ProcessedImageResult> {
  let objectUrlToRevoke: string | null = null;
  let originalBytes = 0;
  let rawName = 'design.webp';

  try {
    let imgSrc: string;
    if (source instanceof File) {
      const mime = (source.type || '').toLowerCase();
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
        throw new Error('Only JPG, PNG, and WEBP image files are supported.');
      }
      if (source.size > 20 * 1024 * 1024) {
        throw new Error('Image file exceeds 20 MB. Please select a smaller file.');
      }
      originalBytes = source.size;
      rawName = source.name;
      objectUrlToRevoke = URL.createObjectURL(source);
      imgSrc = objectUrlToRevoke;
    } else {
      originalBytes = source.originalBytes || 0;
      rawName = source.fileName || 'design.webp';
      imgSrc = source.imageUrl;
    }

    const img = await loadImageElement(imgSrc);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Invalid image dimensions.');
    }

    const presetCfg = COMPRESSION_PRESETS[options.preset] || COMPRESSION_PRESETS.light;
    const maxDim = options.customMaxDimension ?? presetCfg.maxDimension;
    const quality = options.customQuality ?? presetCfg.quality;

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas image processor is unavailable in this browser.');
    }

    const needsAlpha = options.removeBackground && options.backdrop === 'transparent';
    if (!needsAlpha) {
      ctx.fillStyle =
        options.removeBackground && options.backdrop === 'canvas' ? '#F7F8FA' : '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    if (options.removeBackground) {
      applySmartBackgroundRemoval(
        ctx,
        targetW,
        targetH,
        options.bgTolerance,
        options.bgSoftEdge,
        options.backdrop
      );
    }

    const encoded = encodeCanvasLight(canvas, needsAlpha, quality, presetCfg.softTargetBytes);
    const ext =
      encoded.mimeType === 'image/webp'
        ? '.webp'
        : encoded.mimeType === 'image/png'
        ? '.png'
        : '.jpg';
    const baseName = rawName.replace(/\.[^.]+$/, '') || 'design';

    const savingsPercent =
      originalBytes > 0
        ? Math.round(((originalBytes - encoded.bytes) / originalBytes) * 100)
        : 0;

    return {
      dataUrl: encoded.dataUrl,
      mimeType: encoded.mimeType,
      fileName: `${baseName}${ext}`,
      originalBytes: originalBytes || encoded.bytes,
      optimizedBytes: encoded.bytes,
      savingsPercent,
      width: targetW,
      height: targetH,
    };
  } finally {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  }
}
