import React, { useEffect, useState } from 'react';
import { Check, Tag, X } from 'lucide-react';
import {
  CatalogItem,
  ITEM_BADGE_PRESETS,
  normalizeItemBadge,
} from '../types';
import { ItemBadge } from './ItemBadge';

interface ItemBadgeModalProps {
  item: CatalogItem | null;
  onClose: () => void;
  onConfirm: (item: CatalogItem, nextBadge: string) => Promise<void>;
}

export const ItemBadgeModal: React.FC<ItemBadgeModalProps> = ({
  item,
  onClose,
  onConfirm,
}) => {
  const [badge, setBadge] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setBadge(normalizeItemBadge(item.itemBadge));
    setError(null);
    setSaving(false);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, saving, onClose]);

  if (!item) return null;

  const normalizedDraft = normalizeItemBadge(badge);
  const normalizedCurrent = normalizeItemBadge(item.itemBadge);
  const unchanged = normalizedDraft === normalizedCurrent;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);
    setSaving(true);
    try {
      await onConfirm(item, normalizedDraft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update item badge.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Set badge for ${item.displayName || item.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white border border-[#D8E0EE] rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5C6B8A]">
              <Tag className="w-3.5 h-3.5 text-[#C8102E]" />
              <span>Item Movement &amp; Merchandising Badge</span>
            </div>
            <h3 className="text-base font-semibold text-[#14204A] tracking-tight mt-0.5 truncate">
              {item.displayName || item.name}
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close item badge modal"
            className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#ECEEF2] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700">
              {error}
            </div>
          )}

          {/* Live Inline Preview */}
          <div className="px-3.5 py-2.5 rounded-lg bg-[#F8FAFD] border border-[#D8E0EE] space-y-1">
            <div className="text-[11px] font-medium text-[#5C6B8A]">
              Preview beside item name
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-[#14204A]">
                {item.displayName || item.name}
              </span>
              {normalizedDraft ? (
                <ItemBadge badge={normalizedDraft} size="sm" />
              ) : (
                <span className="text-[11px] text-[#8A96B3]">No badge</span>
              )}
            </div>
          </div>

          {/* Preset Selection Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="font-medium text-[#2D3B63]">
                Choose a preset badge
              </label>
              {normalizedDraft && (
                <button
                  type="button"
                  onClick={() => setBadge('')}
                  className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                >
                  Clear badge
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ITEM_BADGE_PRESETS.map((preset) => {
                const selected =
                  normalizedDraft.toLowerCase() === preset.label.toLowerCase();
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setBadge(selected ? '' : preset.label)
                    }
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[#1B2A5E] bg-[#F5F8FD] ring-1 ring-[#1B2A5E]/20'
                        : 'border-[#D8E0EE] bg-white hover:bg-[#F8FAFD]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <ItemBadge badge={preset.label} />
                      <div className="text-[11px] text-[#5C6B8A] leading-snug">
                        {preset.description}
                      </div>
                    </div>
                    {selected && (
                      <Check className="w-3.5 h-3.5 text-[#1B2A5E] shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Badge Text */}
          <div className="space-y-1.5">
            <label
              htmlFor="item-badge-custom-input"
              className="block font-medium text-[#2D3B63]"
            >
              Or enter a custom badge label{' '}
              <span className="font-normal text-[#8792A4]">(max 48 chars)</span>
            </label>
            <input
              id="item-badge-custom-input"
              type="text"
              maxLength={48}
              value={badge}
              onChange={(e) => setBadge(e.target.value)}
              placeholder="e.g. Hottest Selling, Turtle Movement, In Momentum, Festive Pick"
              className="arcline-input w-full px-3 py-2 text-xs"
            />
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || unchanged}
              className="btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : normalizedDraft
                ? 'Save Badge'
                : 'Remove Badge'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
