import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Images,
  Search,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PublicCatalogueItem } from '../types';
import type { StaffCatalogueItem } from '../services/catalogueService';

interface ItemCatalogueGalleryProps {
  items: StaffCatalogueItem[];
  loading?: boolean;
  mode: 'staff' | 'client' | 'public';
  canManage?: boolean;
  onManagePhotos?: (itemId: string) => void;
}

function formatBaleSizes(item: PublicCatalogueItem): string {
  const parts: string[] = [];
  if (item.baleSizeSmall > 0) parts.push(`S ${item.baleSizeSmall}`);
  if (item.baleSizeMedium > 0) parts.push(`M ${item.baleSizeMedium}`);
  if (item.baleSizeLarge > 0) parts.push(`L ${item.baleSizeLarge}`);
  return parts.join(' / ');
}

export const ItemCatalogueGallery: React.FC<ItemCatalogueGalleryProps> = ({
  items,
  loading = false,
  mode,
  canManage = false,
  onManagePhotos,
}) => {
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [fabricFilter, setFabricFilter] = useState('ALL');
  const [badgeFilter, setBadgeFilter] = useState('ALL');
  const [onlyWithPhotos, setOnlyWithPhotos] = useState(false);

  // Lightbox state
  const [lightboxItem, setLightboxItem] = useState<StaffCatalogueItem | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [panOrigin, setPanOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });

  const filterOptions = useMemo(() => {
    const groups = new Set<string>();
    const fabrics = new Set<string>();
    const badges = new Set<string>();
    for (const item of items) {
      if (item.group?.trim()) groups.add(item.group.trim());
      if (item.fabrics?.trim()) fabrics.add(item.fabrics.trim());
      if (item.itemBadge?.trim()) badges.add(item.itemBadge.trim());
    }
    return {
      groups: Array.from(groups).sort((a, b) => a.localeCompare(b)),
      fabrics: Array.from(fabrics).sort((a, b) => a.localeCompare(b)),
      badges: Array.from(badges).sort((a, b) => a.localeCompare(b)),
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        if (onlyWithPhotos && item.photos.length === 0) return false;
        if (groupFilter !== 'ALL' && (item.group || '').trim() !== groupFilter) return false;
        if (fabricFilter !== 'ALL' && (item.fabrics || '').trim() !== fabricFilter) return false;
        if (badgeFilter !== 'ALL' && (item.itemBadge || '').trim() !== badgeFilter) return false;
        if (!q) return true;
        const captionMatch = item.photos.some((p) =>
          (p.caption || '').toLowerCase().includes(q)
        );
        const haystack = [
          item.name,
          item.displayName,
          item.itemCode,
          item.sku,
          item.group,
          item.subGroup,
          item.fabrics,
          item.gsm,
          item.itemBadge,
          ...(item.subQualities || []),
        ]
          .join(' ')
          .toLowerCase();
        return captionMatch || haystack.includes(q);
      })
      .sort((a, b) => {
        // Show photographed designs first in client/public lookbook for immediate visual appeal
        if (mode !== 'staff') {
          const aHas = a.photos.length > 0 ? 1 : 0;
          const bHas = b.photos.length > 0 ? 1 : 0;
          if (aHas !== bHas) return bHas - aHas;
        }
        return (a.displayName || a.name).localeCompare(b.displayName || b.name);
      });
  }, [items, search, groupFilter, fabricFilter, badgeFilter, onlyWithPhotos, mode]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    groupFilter !== 'ALL' ||
    fabricFilter !== 'ALL' ||
    badgeFilter !== 'ALL' ||
    onlyWithPhotos;

  const resetFilters = () => {
    setSearch('');
    setGroupFilter('ALL');
    setFabricFilter('ALL');
    setBadgeFilter('ALL');
    setOnlyWithPhotos(false);
  };

  const openLightbox = (item: StaffCatalogueItem, initialIdx = 0) => {
    setLightboxItem(item);
    setActivePhotoIndex(Math.max(0, Math.min(initialIdx, Math.max(0, item.photos.length - 1))));
    setZoomed(false);
    setPanOrigin({ x: 50, y: 50 });
  };

  const closeLightbox = () => {
    setLightboxItem(null);
    setZoomed(false);
  };

  // Sync updated item photos into an open lightbox if staff updates them
  useEffect(() => {
    if (!lightboxItem) return;
    const fresh = items.find((i) => i.id === lightboxItem.id);
    if (fresh) {
      setLightboxItem(fresh);
      setActivePhotoIndex((prev) =>
        fresh.photos.length === 0 ? 0 : Math.min(prev, fresh.photos.length - 1)
      );
    }
  }, [items, lightboxItem?.id]);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (!lightboxItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowRight' && lightboxItem.photos.length > 1) {
        e.preventDefault();
        setZoomed(false);
        setActivePhotoIndex((prev) => (prev + 1) % lightboxItem.photos.length);
      } else if (e.key === 'ArrowLeft' && lightboxItem.photos.length > 1) {
        e.preventDefault();
        setZoomed(false);
        setActivePhotoIndex(
          (prev) => (prev - 1 + lightboxItem.photos.length) % lightboxItem.photos.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxItem]);

  const totalPhotoCount = useMemo(
    () => items.reduce((sum, item) => sum + item.photos.length, 0),
    [items]
  );

  const activePhoto = lightboxItem?.photos[activePhotoIndex] || null;

  return (
    <div className="space-y-6">
      {/* Filter & Search Bar */}
      <div className="rounded-xl border border-[#141923]/8 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#596273]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search designs, codes, fabrics, GSM, or photo captions…"
              className="w-full rounded-lg border border-[#141923]/12 bg-[#F7F8FA] py-2 pl-9 pr-9 text-xs text-[#141923] placeholder:text-[#596273]/70 focus:border-[#B81D38] focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#596273] hover:text-[#141923]"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filterOptions.groups.length > 0 && (
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                aria-label="Filter by Item Group"
                className="rounded-lg border border-[#141923]/12 bg-[#F7F8FA] px-3 py-2 text-xs font-medium text-[#141923] focus:border-[#B81D38] focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Groups</option>
                {filterOptions.groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            )}

            {filterOptions.fabrics.length > 0 && (
              <select
                value={fabricFilter}
                onChange={(e) => setFabricFilter(e.target.value)}
                aria-label="Filter by Fabric"
                className="rounded-lg border border-[#141923]/12 bg-[#F7F8FA] px-3 py-2 text-xs font-medium text-[#141923] focus:border-[#B81D38] focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Fabrics</option>
                {filterOptions.fabrics.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            )}

            {filterOptions.badges.length > 0 && (
              <select
                value={badgeFilter}
                onChange={(e) => setBadgeFilter(e.target.value)}
                aria-label="Filter by Quality Tier"
                className="rounded-lg border border-[#141923]/12 bg-[#F7F8FA] px-3 py-2 text-xs font-medium text-[#141923] focus:border-[#B81D38] focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Collections</option>
                {filterOptions.badges.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#141923]/12 bg-[#F7F8FA] px-3 py-2 text-xs font-medium text-[#141923] hover:bg-white">
              <input
                type="checkbox"
                checked={onlyWithPhotos}
                onChange={(e) => setOnlyWithPhotos(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#B81D38]"
              />
              Photographed only
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg px-2.5 py-2 text-xs font-semibold text-[#B81D38] hover:bg-[#B81D38]/6"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#141923]/6 pt-2.5 text-[11px] text-[#596273]">
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Showing {filteredItems.length} of {items.length} designs · {totalPhotoCount} photos
          </span>
          <span>Click any design card to inspect high-resolution weave & captions</span>
        </div>
      </div>

      {/* Lookbook Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="overflow-hidden rounded-xl border border-[#141923]/8 bg-white"
            >
              <div className="aspect-[4/3] animate-pulse bg-[#141923]/6" />
              <div className="space-y-2 p-4">
                <div className="h-4 w-2/3 animate-pulse rounded bg-[#141923]/8" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-[#141923]/6" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-[#141923]/8 bg-white px-6 py-16 text-center">
          <Images className="mx-auto h-8 w-8 text-[#596273]/60" />
          <h3 className="mt-3 font-serif text-lg font-semibold text-[#141923]">
            No matching designs found
          </h3>
          <p className="mt-1 text-xs text-[#596273]">
            {hasActiveFilters
              ? 'Try clearing your search or adjusting the group, fabric, or photo filters.'
              : 'Design items will appear here once published to the catalogue.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-lg bg-[#141923] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232B3A]"
            >
              Clear All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const cover = item.photos[0] || null;
            const photoCount = item.photos.length;
            const specParts = [
              item.group,
              item.fabrics,
              item.gsm ? `${item.gsm} GSM` : '',
              item.unit,
            ].filter(Boolean);

            return (
              <article
                key={item.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-[#141923]/8 bg-white transition-all duration-200 hover:border-[#141923]/20 hover:shadow-[0_10px_28px_-14px_rgba(20,25,35,0.18)]"
              >
                {/* Uniform 4:3 Photo Frame */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => openLightbox(item, 0)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openLightbox(item, 0);
                    }
                  }}
                  className="relative aspect-[4/3] w-full cursor-pointer overflow-hidden bg-[#F7F8FA] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#B81D38]"
                >
                  {cover ? (
                    <img
                      src={cover.imageUrl}
                      alt={cover.caption || item.displayName || item.name}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#F2F4F7] px-4 text-center">
                      <Camera className="h-7 w-7 text-[#596273]/45" />
                      <span className="text-[11px] font-medium text-[#596273]">
                        No design photo yet
                      </span>
                    </div>
                  )}

                  {/* Minimal Photo Counter */}
                  {photoCount > 0 && (
                    <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded bg-[#141923]/75 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-white backdrop-blur-sm">
                      <Images className="h-3 w-3" />
                      {photoCount}
                    </span>
                  )}

                  {/* Subtle Staff-Only Hidden Indicator */}
                  {mode === 'staff' && item.catalogVisible === false && (
                    <span className="absolute left-3 top-3 rounded bg-[#141923]/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                      Hidden from Public
                    </span>
                  )}
                </div>

                {/* Unboxed Editorial Card Metadata Footer */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openLightbox(item, 0)}
                        className="truncate text-left font-serif text-base font-semibold text-[#141923] transition-colors group-hover:text-[#B81D38]"
                      >
                        {item.displayName || item.name}
                      </button>
                      <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-[#596273]">
                        {item.itemCode || item.sku}
                      </span>
                    </div>

                    {specParts.length > 0 && (
                      <p className="mt-1 truncate text-xs text-[#596273]">
                        {specParts.join(' · ')}
                        {item.itemBadge ? ` · ${item.itemBadge}` : ''}
                      </p>
                    )}

                    {cover?.caption ? (
                      <p className="mt-2.5 line-clamp-2 border-l-2 border-[#141923]/12 pl-2.5 text-xs leading-relaxed text-[#141923]/85">
                        {cover.caption}
                      </p>
                    ) : (
                      <p className="mt-2.5 text-xs italic text-[#596273]/70">
                        {photoCount > 0
                          ? 'Click to inspect design gallery & specifications'
                          : 'Awaiting design photography'}
                      </p>
                    )}
                  </div>

                  {/* Card Footer Action Row */}
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#141923]/8 pt-3">
                    <button
                      type="button"
                      onClick={() => openLightbox(item, 0)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141923] hover:text-[#B81D38]"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                      {photoCount > 1 ? `View ${photoCount} Photos` : 'Inspect Design'}
                    </button>

                    {mode === 'staff' && canManage && onManagePhotos && (
                      <button
                        type="button"
                        onClick={() => onManagePhotos(item.id)}
                        className="rounded-md border border-[#141923]/15 px-2.5 py-1 text-[11px] font-semibold text-[#141923] transition-colors hover:border-[#B81D38] hover:text-[#B81D38]"
                      >
                        {photoCount > 0 ? 'Manage Photos' : '+ Upload Photos'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full-Viewport Zoom Lightbox Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-[#0F131A]/95 text-white backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={`Design Lightbox — ${lightboxItem.displayName || lightboxItem.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLightbox();
          }}
        >
          {/* Lightbox Top Bar */}
          <div className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2.5">
                <h2 className="truncate font-serif text-lg font-semibold text-white sm:text-xl">
                  {lightboxItem.displayName || lightboxItem.name}
                </h2>
                <span className="shrink-0 font-mono text-xs tabular-nums text-white/60">
                  {lightboxItem.itemCode || lightboxItem.sku}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-white/65">
                {[
                  lightboxItem.group,
                  lightboxItem.subGroup,
                  lightboxItem.fabrics,
                  lightboxItem.gsm ? `${lightboxItem.gsm} GSM` : '',
                  lightboxItem.unit,
                  formatBaleSizes(lightboxItem) ? `Bale: ${formatBaleSizes(lightboxItem)}` : '',
                  lightboxItem.itemBadge,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {lightboxItem.photos.length > 0 && (
                <>
                  <span className="hidden font-mono text-xs tabular-nums text-white/70 sm:inline">
                    {String(activePhotoIndex + 1).padStart(2, '0')} /{' '}
                    {String(lightboxItem.photos.length).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setZoomed((z) => !z);
                      setPanOrigin({ x: 50, y: 50 });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    {zoomed ? (
                      <>
                        <ZoomOut className="h-3.5 w-3.5" />
                        1× Fit
                      </>
                    ) : (
                      <>
                        <ZoomIn className="h-3.5 w-3.5" />
                        2× Zoom
                      </>
                    )}
                  </button>
                </>
              )}

              {mode === 'staff' && canManage && onManagePhotos && (
                <button
                  type="button"
                  onClick={() => {
                    const id = lightboxItem.id;
                    closeLightbox();
                    onManagePhotos(id);
                  }}
                  className="hidden rounded-lg bg-[#B81D38] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#9E1730] sm:inline-flex"
                >
                  Edit Photos & Captions
                </button>
              )}

              <button
                type="button"
                onClick={closeLightbox}
                className="rounded-lg p-2 text-white/75 hover:bg-white/10 hover:text-white"
                aria-label="Close lightbox"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Main Image Stage */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-4 py-4 sm:px-14">
            {lightboxItem.photos.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setZoomed(false);
                  setActivePhotoIndex(
                    (prev) => (prev - 1 + lightboxItem.photos.length) % lightboxItem.photos.length
                  );
                }}
                className="absolute left-3 z-10 rounded-full border border-white/15 bg-[#0F131A]/70 p-2.5 text-white transition-colors hover:bg-white/15 sm:left-5"
                aria-label="Previous photo"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {activePhoto ? (
              <div
                onClick={() => setZoomed((z) => !z)}
                onMouseMove={(e) => {
                  if (!zoomed) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                  const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                  setPanOrigin({ x, y });
                }}
                className={`relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-lg ${
                  zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
                }`}
              >
                <img
                  src={activePhoto.imageUrl}
                  alt={activePhoto.caption || lightboxItem.displayName || lightboxItem.name}
                  decoding="async"
                  style={
                    zoomed
                      ? {
                          transformOrigin: `${panOrigin.x}% ${panOrigin.y}%`,
                          transform: 'scale(2)',
                        }
                      : undefined
                  }
                  className="max-h-[64vh] w-auto max-w-full select-none object-contain transition-transform duration-150 ease-out"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-10 py-14 text-center">
                <Camera className="h-10 w-10 text-white/40" />
                <p className="text-sm font-medium text-white">No design photos uploaded yet</p>
                <p className="max-w-sm text-xs text-white/60">
                  Specifications are shown above. Photos added in MASTERS &gt; ITEMS will appear here automatically.
                </p>
              </div>
            )}

            {lightboxItem.photos.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setZoomed(false);
                  setActivePhotoIndex((prev) => (prev + 1) % lightboxItem.photos.length);
                }}
                className="absolute right-3 z-10 rounded-full border border-white/15 bg-[#0F131A]/70 p-2.5 text-white transition-colors hover:bg-white/15 sm:right-5"
                aria-label="Next photo"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Caption & Filmstrip Footer */}
          <div className="border-t border-white/10 bg-[#0F131A]/90 px-4 py-4 sm:px-6">
            <div className="mx-auto max-w-4xl">
              {activePhoto && (
                <div className="text-center">
                  <p className="text-sm leading-relaxed text-white sm:text-[15px]">
                    {activePhoto.caption ? (
                      activePhoto.caption
                    ) : (
                      <span className="text-white/55">
                        {lightboxItem.displayName || lightboxItem.name} — Photo{' '}
                        {activePhotoIndex + 1} of {lightboxItem.photos.length}
                      </span>
                    )}
                  </p>
                  {lightboxItem.subQualities && lightboxItem.subQualities.length > 0 && (
                    <p className="mt-1 text-xs text-white/55">
                      Sub-Qualities: {lightboxItem.subQualities.join(' · ')}
                    </p>
                  )}
                </div>
              )}

              {/* Thumbnail Filmstrip */}
              {lightboxItem.photos.length > 1 && (
                <div className="mt-3 flex items-center justify-center gap-2 overflow-x-auto pb-1">
                  {lightboxItem.photos.map((photo, idx) => {
                    const isActive = idx === activePhotoIndex;
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => {
                          setZoomed(false);
                          setActivePhotoIndex(idx);
                        }}
                        className={`relative h-14 w-18 shrink-0 overflow-hidden rounded-md border-2 transition-all ${
                          isActive
                            ? 'border-[#B81D38] opacity-100 scale-105'
                            : 'border-transparent opacity-55 hover:opacity-90'
                        }`}
                        aria-label={`View photo ${idx + 1}`}
                      >
                        <img
                          src={photo.imageUrl}
                          alt={photo.caption || `Design angle ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
