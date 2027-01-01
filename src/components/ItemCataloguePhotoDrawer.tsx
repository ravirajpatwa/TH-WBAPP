import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Eraser,
  Eye,
  EyeOff,
  Gauge,
  ImagePlus,
  Loader2,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CatalogItem, ItemCataloguePhoto } from '../types';
import {
  deleteItemCataloguePhoto,
  fetchItemCataloguePhotos,
  reorderItemCataloguePhotos,
  replaceItemCataloguePhotoImage,
  updateItemCataloguePhoto,
  uploadItemCataloguePhoto,
} from '../services/catalogueService';
import {
  COMPRESSION_PRESETS,
  DEFAULT_IMAGE_PROCESSING_OPTIONS,
  processCatalogueImage,
  type BgBackdropMode,
  type CompressionPresetId,
  type ImageProcessingOptions,
  type ProcessedImageResult,
} from '../utils/imageStudioProcessor';

interface ItemCataloguePhotoDrawerProps {
  item: CatalogItem | null;
  open: boolean;
  canManage: boolean;
  onClose: () => void;
  onPhotosChanged?: (itemId: string, photos: ItemCataloguePhoto[]) => void;
  onToggleCatalogVisible?: (item: CatalogItem, nextVisible: boolean) => Promise<void>;
}

type StagingSession =
  | {
      kind: 'new';
      files: File[];
      previewOriginalUrl: string;
      caption: string;
    }
  | {
      kind: 'existing';
      photo: ItemCataloguePhoto;
    };

function formatByteSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const BACKDROP_OPTIONS: Array<{ id: BgBackdropMode; label: string }> = [
  { id: 'white', label: 'Pure White' },
  { id: 'transparent', label: 'Transparent' },
  { id: 'canvas', label: 'Soft Studio' },
];

export const ItemCataloguePhotoDrawer: React.FC<ItemCataloguePhotoDrawerProps> = ({
  item,
  open,
  canManage,
  onClose,
  onPhotosChanged,
  onToggleCatalogVisible,
}) => {
  const [photos, setPhotos] = useState<ItemCataloguePhoto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadingStatus, setUploadingStatus] = useState<string | null>(null);
  const [lastSavingsBanner, setLastSavingsBanner] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  const [savingCaptionId, setSavingCaptionId] = useState<string | null>(null);
  const [savedCaptionId, setSavedCaptionId] = useState<string | null>(null);
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [localVisible, setLocalVisible] = useState<boolean>(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Background removal & web compression studio state
  const [procOptions, setProcOptions] = useState<ImageProcessingOptions>(
    DEFAULT_IMAGE_PROCESSING_OPTIONS
  );
  const [staging, setStaging] = useState<StagingSession | null>(null);
  const [previewResult, setPreviewResult] = useState<ProcessedImageResult | null>(null);
  const [previewProcessing, setPreviewProcessing] = useState(false);
  const [showOriginalCompare, setShowOriginalCompare] = useState(false);

  const clearStaging = () => {
    setStaging((prev) => {
      if (prev?.kind === 'new' && prev.previewOriginalUrl) {
        URL.revokeObjectURL(prev.previewOriginalUrl);
      }
      return null;
    });
    setPreviewResult(null);
    setShowOriginalCompare(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (!open || !item) return;
    setLocalVisible(item.catalogVisible !== false);
    setError(null);
    setLastSavingsBanner(null);
    setConfirmDeleteId(null);
    clearStaging();
    let cancelled = false;
    setLoading(true);
    fetchItemCataloguePhotos(item.id)
      .then((list) => {
        if (cancelled) return;
        setPhotos(list);
        const drafts: Record<string, string> = {};
        list.forEach((p) => {
          drafts[p.id] = p.caption || '';
        });
        setCaptionDrafts(drafts);
        onPhotosChanged?.(item.id, list);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load design photos.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, item?.id]);

  // Live debounced preview whenever staging image or BG/compression controls change
  useEffect(() => {
    if (!staging) {
      setPreviewResult(null);
      return;
    }
    let cancelled = false;
    setPreviewProcessing(true);
    const timer = window.setTimeout(async () => {
      try {
        const result =
          staging.kind === 'new'
            ? await processCatalogueImage(staging.files[0], procOptions)
            : await processCatalogueImage(
                {
                  imageUrl: staging.photo.imageUrl,
                  fileName: staging.photo.fileName || 'design.webp',
                  originalBytes: staging.photo.byteSize,
                },
                procOptions
              );
        if (!cancelled) {
          setPreviewResult(result);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not process image preview.');
        }
      } finally {
        if (!cancelled) setPreviewProcessing(false);
      }
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [staging, procOptions]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (staging) {
          clearStaging();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, staging, onClose]);

  if (!open || !item) return null;

  const syncPhotos = (next: ItemCataloguePhoto[]) => {
    setPhotos(next);
    onPhotosChanged?.(item.id, next);
  };

  const handleFilesSelected = (fileList: FileList | File[]) => {
    if (!canManage) return;
    const files = Array.from(fileList || []).filter((f) => f && f.size > 0);
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 20 - photos.length);
    if (remainingSlots <= 0) {
      setError('Maximum 20 design photos reached for this item. Remove a photo to upload more.');
      return;
    }

    const queue = files.slice(0, remainingSlots);
    setError(null);
    setLastSavingsBanner(null);
    clearStaging();
    setStaging({
      kind: 'new',
      files: queue,
      previewOriginalUrl: URL.createObjectURL(queue[0]),
      caption: '',
    });
  };

  const openExistingOptimizer = (photo: ItemCataloguePhoto) => {
    if (!canManage) return;
    setError(null);
    setLastSavingsBanner(null);
    clearStaging();
    setStaging({
      kind: 'existing',
      photo,
    });
  };

  const handleConfirmStaging = async () => {
    if (!staging || !canManage) return;
    setError(null);

    if (staging.kind === 'existing') {
      try {
        setUploadingStatus('Applying background removal & light compression…');
        const processed =
          previewResult ||
          (await processCatalogueImage(
            {
              imageUrl: staging.photo.imageUrl,
              fileName: staging.photo.fileName || 'design.webp',
              originalBytes: staging.photo.byteSize,
            },
            procOptions
          ));
        const updated = await replaceItemCataloguePhotoImage({
          photoId: staging.photo.id,
          imageDataUrl: processed.dataUrl,
          fileName: processed.fileName,
        });
        const nextList = photos.map((p) => (p.id === updated.id ? updated : p));
        syncPhotos(nextList);
        const savedLabel =
          processed.savingsPercent > 0
            ? `Saved ${processed.savingsPercent}% (${formatByteSize(
                processed.originalBytes
              )} → ${formatByteSize(processed.optimizedBytes)})`
            : `Optimized to ${formatByteSize(processed.optimizedBytes)} WebP`;
        setLastSavingsBanner(savedLabel);
        clearStaging();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update photo.');
      } finally {
        setUploadingStatus(null);
      }
      return;
    }

    // Batch upload new staged files using active BG removal + compression settings
    const queue = staging.files;
    let updatedList = [...photos];
    let totalOrig = 0;
    let totalOpt = 0;

    try {
      for (let i = 0; i < queue.length; i++) {
        const file = queue[i];
        setUploadingStatus(
          `${procOptions.removeBackground ? 'Removing BG & compressing' : 'Compressing'} ${
            i + 1
          } of ${queue.length}…`
        );
        const processed =
          i === 0 && previewResult
            ? previewResult
            : await processCatalogueImage(file, procOptions);
        totalOrig += processed.originalBytes;
        totalOpt += processed.optimizedBytes;

        const created = await uploadItemCataloguePhoto({
          itemId: item.id,
          imageDataUrl: processed.dataUrl,
          fileName: processed.fileName,
          caption: i === 0 ? staging.caption.trim() : '',
          isCover: updatedList.length === 0,
        });
        updatedList = [...updatedList, created];
        setCaptionDrafts((prev) => ({ ...prev, [created.id]: created.caption || '' }));
        syncPhotos(updatedList);
      }

      const pct = totalOrig > 0 ? Math.max(0, Math.round(((totalOrig - totalOpt) / totalOrig) * 100)) : 0;
      setLastSavingsBanner(
        `Uploaded ${queue.length} ${queue.length === 1 ? 'photo' : 'photos'} · ${formatByteSize(
          totalOrig
        )} → ${formatByteSize(totalOpt)}${pct > 0 ? ` (${pct}% lighter)` : ''}`
      );
      clearStaging();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingStatus(null);
    }
  };

  const handleSaveCaption = async (photo: ItemCataloguePhoto) => {
    if (!canManage) return;
    const nextCaption = (captionDrafts[photo.id] ?? '').trim();
    if (nextCaption === (photo.caption || '').trim()) return;
    setSavingCaptionId(photo.id);
    setError(null);
    try {
      const updated = await updateItemCataloguePhoto(photo.id, { caption: nextCaption });
      const nextList = photos.map((p) => (p.id === photo.id ? updated : p));
      syncPhotos(nextList);
      setCaptionDrafts((prev) => ({ ...prev, [photo.id]: updated.caption }));
      setSavedCaptionId(photo.id);
      window.setTimeout(() => {
        setSavedCaptionId((curr) => (curr === photo.id ? null : curr));
      }, 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save photo caption.');
    } finally {
      setSavingCaptionId(null);
    }
  };

  const handleSetCover = async (photo: ItemCataloguePhoto) => {
    if (!canManage || photo.isCover) return;
    setBusyPhotoId(photo.id);
    setError(null);
    try {
      await updateItemCataloguePhoto(photo.id, { isCover: true });
      const nextList = photos
        .map((p) => ({ ...p, isCover: p.id === photo.id }))
        .sort((a, b) => Number(b.isCover) - Number(a.isCover) || a.sortOrder - b.sortOrder);
      syncPhotos(nextList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not set cover photo.');
    } finally {
      setBusyPhotoId(null);
    }
  };

  const handleMovePhoto = async (index: number, direction: -1 | 1) => {
    if (!canManage) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= photos.length) return;
    const reordered = [...photos];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    const normalized = reordered.map((p, idx) => ({ ...p, sortOrder: idx }));
    syncPhotos(normalized);
    try {
      await reorderItemCataloguePhotos(
        item.id,
        normalized.map((p) => p.id)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reorder photos.');
    }
  };

  const handleDeletePhoto = async (photo: ItemCataloguePhoto) => {
    if (!canManage) return;
    setBusyPhotoId(photo.id);
    setError(null);
    try {
      await deleteItemCataloguePhoto(photo.id);
      const remaining = photos.filter((p) => p.id !== photo.id);
      if (photo.isCover && remaining.length > 0) {
        remaining[0] = { ...remaining[0], isCover: true };
      }
      setConfirmDeleteId(null);
      syncPhotos(remaining);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove photo.');
    } finally {
      setBusyPhotoId(null);
    }
  };

  const handleVisibilityToggle = async () => {
    if (!onToggleCatalogVisible || !canManage) return;
    const nextVal = !localVisible;
    setTogglingVisibility(true);
    setError(null);
    try {
      await onToggleCatalogVisible(item, nextVal);
      setLocalVisible(nextVal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update catalogue visibility.');
    } finally {
      setTogglingVisibility(false);
    }
  };

  const activePreset = COMPRESSION_PRESETS[procOptions.preset];
  const effectiveQualityPct = Math.round(
    (procOptions.customQuality ?? activePreset.quality) * 100
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141923]/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Design Catalogue Photos for ${item.displayName || item.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-[#F7F8FA] shadow-2xl border-l border-[#141923]/10">
        {/* Sticky Frosted Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#141923]/10 bg-white/95 px-6 py-4 backdrop-blur-md">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#596273]">
              Design Catalogue Manager
            </p>
            <h2 className="mt-0.5 truncate font-serif text-xl font-semibold text-[#141923]">
              {item.displayName || item.name}
            </h2>
            <p className="mt-1 text-xs text-[#596273] font-mono tabular-nums">
              {item.itemCode || item.sku}
              {item.group ? ` · ${item.group}` : ''}
              {item.fabrics ? ` · ${item.fabrics}` : ''}
              {item.gsm ? ` · ${item.gsm} GSM` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#596273] transition-colors hover:bg-[#141923]/5 hover:text-[#141923]"
            aria-label="Close photo manager"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Catalogue Visibility Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#141923]/8 bg-white px-6 py-3">
          <div className="flex items-center gap-2 text-xs text-[#596273]">
            {localVisible ? (
              <Eye className="h-4 w-4 text-[#141923]" />
            ) : (
              <EyeOff className="h-4 w-4 text-[#596273]" />
            )}
            <span>
              {localVisible
                ? 'Visible to Clients & Public Catalogue Links (prices always hidden)'
                : 'Hidden from Client Portal & Public Catalogue Links'}
            </span>
          </div>
          {canManage && onToggleCatalogVisible && (
            <button
              type="button"
              disabled={togglingVisibility}
              onClick={handleVisibilityToggle}
              className="rounded-md border border-[#141923]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#141923] transition-colors hover:bg-[#F7F8FA] disabled:opacity-50"
            >
              {togglingVisibility
                ? 'Saving…'
                : localVisible
                ? 'Hide from Catalogue'
                : 'Publish to Catalogue'}
            </button>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {error && (
            <div className="rounded-lg border border-[#B81D38]/25 bg-[#B81D38]/5 px-4 py-3 text-xs font-medium text-[#B81D38]">
              {error}
            </div>
          )}

          {lastSavingsBanner && !staging && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-700/20 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-900">
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-emerald-700" />
                {lastSavingsBanner}
              </span>
              <button
                type="button"
                onClick={() => setLastSavingsBanner(null)}
                className="text-emerald-800/70 hover:text-emerald-950"
                aria-label="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Live Background Removal & Compression Studio (shown when staging new files or editing an existing photo) */}
          {canManage && staging && (
            <div className="rounded-xl border border-[#B81D38]/25 bg-white p-5 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#B81D38]">
                    <Sparkles className="h-3.5 w-3.5" />
                    {staging.kind === 'existing'
                      ? 'Optimize Existing Photo'
                      : `Photo Prep Studio · ${staging.files.length} ${
                          staging.files.length === 1 ? 'File' : 'Files'
                        } Selected`}
                  </p>
                  <p className="mt-0.5 text-xs text-[#596273]">
                    Preview background removal and lightweight WebP compression before saving.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearStaging}
                  className="rounded-md p-1.5 text-[#596273] hover:bg-[#F7F8FA] hover:text-[#141923]"
                  aria-label="Cancel photo studio"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Preview Stage */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
                <div className="sm:col-span-3 space-y-2">
                  <div
                    className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-[#141923]/12"
                    style={
                      procOptions.removeBackground &&
                      procOptions.backdrop === 'transparent' &&
                      !showOriginalCompare
                        ? {
                            backgroundImage:
                              'linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)',
                            backgroundSize: '16px 16px',
                            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                            backgroundColor: '#ffffff',
                          }
                        : { backgroundColor: '#F7F8FA' }
                    }
                  >
                    <img
                      src={
                        showOriginalCompare
                          ? staging.kind === 'new'
                            ? staging.previewOriginalUrl
                            : staging.photo.imageUrl
                          : previewResult?.dataUrl ||
                            (staging.kind === 'new'
                              ? staging.previewOriginalUrl
                              : staging.photo.imageUrl)
                      }
                      alt="Live optimization preview"
                      className="h-full w-full object-contain"
                    />
                    {previewProcessing && (
                      <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
                        <Loader2 className="h-5 w-5 animate-spin text-[#B81D38]" />
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseDown={() => setShowOriginalCompare(true)}
                      onMouseUp={() => setShowOriginalCompare(false)}
                      onMouseLeave={() => setShowOriginalCompare(false)}
                      onClick={() => setShowOriginalCompare((v) => !v)}
                      className="absolute bottom-2.5 right-2.5 rounded bg-[#141923]/80 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm hover:bg-[#141923]"
                    >
                      {showOriginalCompare ? 'Showing Original' : 'Compare Original'}
                    </button>
                  </div>

                  {/* Live Size Telemetry Strip */}
                  {previewResult && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F8FA] px-3 py-2 text-[11px] font-mono tabular-nums text-[#596273]">
                      <span>
                        {formatByteSize(previewResult.originalBytes)} →{' '}
                        <strong className="text-[#141923]">
                          {formatByteSize(previewResult.optimizedBytes)}
                        </strong>
                        {previewResult.savingsPercent > 0 && (
                          <span className="ml-1.5 font-semibold text-emerald-700">
                            (-{previewResult.savingsPercent}% lighter)
                          </span>
                        )}
                      </span>
                      <span>
                        {previewResult.width}×{previewResult.height} ·{' '}
                        {previewResult.mimeType.replace('image/', '').toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>

                {/* BG Removal & Compression Controls */}
                <div className="sm:col-span-2 space-y-4">
                  {/* Remove Background Switch */}
                  <div className="rounded-lg border border-[#141923]/10 bg-[#F7F8FA] p-3 space-y-3">
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141923]">
                        <Eraser className="h-3.5 w-3.5 text-[#B81D38]" />
                        Remove Background
                      </span>
                      <input
                        type="checkbox"
                        checked={procOptions.removeBackground}
                        onChange={(e) =>
                          setProcOptions((prev) => ({
                            ...prev,
                            removeBackground: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#B81D38]"
                      />
                    </label>

                    {procOptions.removeBackground && (
                      <div className="space-y-3 border-t border-[#141923]/8 pt-2.5">
                        <div>
                          <span className="block text-[11px] font-medium text-[#596273]">
                            Backdrop Style
                          </span>
                          <div className="mt-1.5 grid grid-cols-3 gap-1">
                            {BACKDROP_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setProcOptions((prev) => ({ ...prev, backdrop: opt.id }))
                                }
                                className={`rounded border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                                  procOptions.backdrop === opt.id
                                    ? 'border-[#B81D38] bg-[#B81D38] text-white'
                                    : 'border-[#141923]/12 bg-white text-[#141923] hover:bg-[#F7F8FA]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-[#596273]">BG Sensitivity</span>
                            <span className="font-mono tabular-nums text-[#141923]">
                              {procOptions.bgTolerance}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={12}
                            max={62}
                            step={2}
                            value={procOptions.bgTolerance}
                            onChange={(e) =>
                              setProcOptions((prev) => ({
                                ...prev,
                                bgTolerance: Number(e.target.value),
                              }))
                            }
                            className="mt-1 w-full accent-[#B81D38]"
                          />
                        </div>

                        <label className="flex cursor-pointer items-center justify-between text-[11px] text-[#596273]">
                          <span>Smooth Anti-Aliased Edges</span>
                          <input
                            type="checkbox"
                            checked={procOptions.bgSoftEdge}
                            onChange={(e) =>
                              setProcOptions((prev) => ({
                                ...prev,
                                bgSoftEdge: e.target.checked,
                              }))
                            }
                            className="h-3.5 w-3.5 accent-[#B81D38]"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Compression Preset & Quality */}
                  <div className="rounded-lg border border-[#141923]/10 bg-[#F7F8FA] p-3 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141923]">
                      <Gauge className="h-3.5 w-3.5 text-[#141923]" />
                      Web Compression
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      {(['light', 'balanced', 'detail'] as CompressionPresetId[]).map((pid) => {
                        const cfg = COMPRESSION_PRESETS[pid];
                        const active = procOptions.preset === pid;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() =>
                              setProcOptions((prev) => ({
                                ...prev,
                                preset: pid,
                                customQuality: undefined,
                              }))
                            }
                            className={`rounded border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                              active
                                ? 'border-[#141923] bg-[#141923] text-white'
                                : 'border-[#141923]/12 bg-white text-[#141923] hover:bg-[#F7F8FA]'
                            }`}
                          >
                            {cfg.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] leading-snug text-[#596273]">
                      {activePreset.description}
                    </p>

                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[#596273]">Quality</span>
                        <span className="font-mono tabular-nums text-[#141923]">
                          {effectiveQualityPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={48}
                        max={92}
                        step={2}
                        value={effectiveQualityPct}
                        onChange={(e) =>
                          setProcOptions((prev) => ({
                            ...prev,
                            customQuality: Number(e.target.value) / 100,
                          }))
                        }
                        className="mt-1 w-full accent-[#141923]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Caption Input for New Uploads */}
              {staging.kind === 'new' && (
                <div>
                  <label className="block text-xs font-semibold text-[#141923]">
                    Caption{staging.files.length > 1 ? ' for First Photo' : ''}{' '}
                    <span className="font-normal text-[#596273]">(optional — editable anytime)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={staging.caption}
                    onChange={(e) =>
                      setStaging((prev) =>
                        prev?.kind === 'new' ? { ...prev, caption: e.target.value } : prev
                      )
                    }
                    placeholder="e.g., Natural Ivory Khadi — 2-inch antique zari border close-up"
                    className="mt-1 w-full rounded-lg border border-[#141923]/15 bg-[#F7F8FA] px-3 py-2 text-xs text-[#141923] focus:border-[#B81D38] focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              {/* Confirm Studio Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#141923]/8 pt-3">
                <span className="text-[11px] text-[#596273]">
                  {staging.kind === 'new' && staging.files.length > 1
                    ? `These settings will optimize all ${staging.files.length} selected photos.`
                    : 'WebP encoding keeps the website fast and smooth.'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(uploadingStatus)}
                    onClick={clearStaging}
                    className="rounded-lg border border-[#141923]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#596273] hover:text-[#141923]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(uploadingStatus) || previewProcessing}
                    onClick={handleConfirmStaging}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#B81D38] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#9E1730] disabled:opacity-50"
                  >
                    {uploadingStatus ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {uploadingStatus}
                      </>
                    ) : staging.kind === 'existing' ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Save Optimized Photo
                      </>
                    ) : (
                      <>
                        <Upload className="h-3.5 w-3.5" />
                        Upload{' '}
                        {staging.files.length > 1
                          ? `${staging.files.length} Photos`
                          : 'Optimized Photo'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Upload Dropzone (hidden while studio staging is open) */}
          {canManage && !staging && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer?.files?.length) {
                  handleFilesSelected(e.dataTransfer.files);
                }
              }}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                dragActive
                  ? 'border-[#B81D38] bg-[#B81D38]/5'
                  : 'border-[#141923]/15 bg-white hover:border-[#141923]/30'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleFilesSelected(e.target.files);
                  }
                }}
              />

              <div className="flex flex-col items-center gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F7F8FA] text-[#141923]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-[#141923]">
                  Upload Design Photographs
                </p>
                <p className="max-w-md text-xs text-[#596273]">
                  Drag & drop JPG, PNG, or WEBP photos. Includes built-in{' '}
                  <strong className="text-[#141923]">Remove Background</strong> and{' '}
                  <strong className="text-[#141923]">Ultra-Light WebP Compression</strong> for smooth, fast catalogue loading.
                </p>

                {/* Quick Pre-Upload Defaults Bar */}
                <div className="mt-2 flex flex-wrap items-center justify-center gap-3 rounded-lg border border-[#141923]/8 bg-[#F7F8FA] px-3 py-2 text-[11px]">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[#141923]">
                    <input
                      type="checkbox"
                      checked={procOptions.removeBackground}
                      onChange={(e) =>
                        setProcOptions((prev) => ({
                          ...prev,
                          removeBackground: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-[#B81D38]"
                    />
                    Auto Remove BG
                  </label>
                  <span className="text-[#141923]/20">·</span>
                  <span className="text-[#596273]">
                    Compression:{' '}
                    <strong className="text-[#141923]">{activePreset.label}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-2 inline-flex items-center gap-2 rounded-lg bg-[#B81D38] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9E1730]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Choose Photos
                </button>
              </div>
            </div>
          )}

          {/* Photos List */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#596273]">
                Uploaded Design Photos ({photos.length} / 20)
              </h3>
              {photos.length > 0 && (
                <span className="text-xs text-[#596273]">
                  Each photo supports its own caption & optimization
                </span>
              )}
            </div>

            {loading ? (
              <div className="space-y-4">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-36 animate-pulse rounded-xl border border-[#141923]/8 bg-white"
                  />
                ))}
              </div>
            ) : photos.length === 0 ? (
              <div className="rounded-xl border border-[#141923]/8 bg-white px-6 py-10 text-center">
                <p className="text-sm font-medium text-[#141923]">No design photos uploaded yet</p>
                <p className="mt-1 text-xs text-[#596273]">
                  Upload photos above, optionally remove backgrounds & compress for fast web loading, and add captions.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {photos.map((photo, index) => {
                  const draft = captionDrafts[photo.id] ?? photo.caption ?? '';
                  const isDirty = draft.trim() !== (photo.caption || '').trim();
                  const isBusy = busyPhotoId === photo.id;
                  const isSavingCaption = savingCaptionId === photo.id;
                  const isSaved = savedCaptionId === photo.id;

                  return (
                    <div
                      key={photo.id}
                      className="rounded-xl border border-[#141923]/10 bg-white p-4 transition-colors"
                    >
                      <div className="flex flex-col gap-4 sm:flex-row">
                        {/* 4:3 Thumbnail */}
                        <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-lg bg-[#F7F8FA] sm:w-44">
                          <img
                            src={photo.imageUrl}
                            alt={photo.caption || item.displayName || item.name}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                          {photo.isCover && (
                            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-[#B81D38] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white shadow-sm">
                              <Star className="h-3 w-3 fill-current" />
                              Cover
                            </span>
                          )}
                          <span className="absolute bottom-2 right-2 rounded bg-[#141923]/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                        </div>

                        {/* Caption & Controls */}
                        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor={`caption-${photo.id}`}
                                className="text-xs font-semibold text-[#141923]"
                              >
                                Photo Caption
                              </label>
                              <span className="font-mono text-[11px] tabular-nums text-[#596273]">
                                {formatByteSize(photo.byteSize)} ·{' '}
                                {(photo.mimeType || 'image/webp').replace('image/', '').toUpperCase()}
                              </span>
                            </div>
                            <textarea
                              id={`caption-${photo.id}`}
                              rows={2}
                              maxLength={300}
                              disabled={!canManage}
                              value={draft}
                              onChange={(e) =>
                                setCaptionDrafts((prev) => ({
                                  ...prev,
                                  [photo.id]: e.target.value,
                                }))
                              }
                              onBlur={() => {
                                if (isDirty) handleSaveCaption(photo);
                              }}
                              placeholder="e.g., Natural Ivory Khadi — 2-inch antique zari border close-up"
                              className="mt-1.5 w-full resize-none rounded-lg border border-[#141923]/15 bg-[#F7F8FA] px-3 py-2 text-xs text-[#141923] placeholder:text-[#596273]/60 focus:border-[#B81D38] focus:bg-white focus:outline-none disabled:opacity-60"
                            />
                            <div className="mt-1 flex items-center justify-between">
                              <span className="font-mono text-[10px] tabular-nums text-[#596273]">
                                {draft.length}/300
                              </span>
                              {canManage && (
                                <div className="flex items-center gap-2">
                                  {isSaved && !isDirty && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                                      <Check className="h-3 w-3" />
                                      Saved
                                    </span>
                                  )}
                                  {isDirty && (
                                    <button
                                      type="button"
                                      disabled={isSavingCaption}
                                      onClick={() => handleSaveCaption(photo)}
                                      className="inline-flex items-center gap-1 rounded bg-[#141923] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#232B3A] disabled:opacity-50"
                                    >
                                      {isSavingCaption ? 'Saving…' : 'Save Caption'}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Action Row */}
                          {canManage && (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#141923]/8 pt-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openExistingOptimizer(photo)}
                                  title="Remove background or compress this photo lighter"
                                  className="inline-flex items-center gap-1 rounded-md border border-[#B81D38]/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#B81D38] hover:bg-[#B81D38]/5 disabled:opacity-50"
                                >
                                  <Eraser className="h-3 w-3" />
                                  BG & Compress
                                </button>
                                {!photo.isCover && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleSetCover(photo)}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#141923]/15 px-2.5 py-1 text-[11px] font-medium text-[#141923] hover:bg-[#F7F8FA] disabled:opacity-50"
                                  >
                                    <Star className="h-3 w-3" />
                                    Set Cover
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={index === 0 || isBusy}
                                  onClick={() => handleMovePhoto(index, -1)}
                                  title="Move photo earlier"
                                  className="rounded-md border border-[#141923]/15 p-1 text-[#596273] hover:bg-[#F7F8FA] hover:text-[#141923] disabled:opacity-35"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={index === photos.length - 1 || isBusy}
                                  onClick={() => handleMovePhoto(index, 1)}
                                  title="Move photo later"
                                  className="rounded-md border border-[#141923]/15 p-1 text-[#596273] hover:bg-[#F7F8FA] hover:text-[#141923] disabled:opacity-35"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {confirmDeleteId === photo.id ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeletePhoto(photo)}
                                    className="rounded-md bg-[#B81D38] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#9E1730]"
                                  >
                                    {isBusy ? 'Removing…' : 'Confirm Delete'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded-md border border-[#141923]/15 px-2 py-1 text-[11px] text-[#596273] hover:text-[#141923]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(photo.id)}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#596273] hover:bg-[#B81D38]/8 hover:text-[#B81D38]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Remove
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#141923]/10 bg-white px-6 py-3.5">
          <p className="text-xs text-[#596273]">
            WebP-optimized photos stay cached & lightweight across all portals.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#141923] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232B3A]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
