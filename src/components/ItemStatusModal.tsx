import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  ITEM_STATUS_REASON_SUGGESTIONS,
  ItemStatus,
  normalizeItemStatus,
} from '../types';

interface ItemStatusModalProps {
  item: CatalogItem | null;
  onClose: () => void;
  onConfirm: (
    item: CatalogItem,
    nextStatus: ItemStatus,
    reason: string
  ) => Promise<void>;
}

const STATUS_OPTIONS: ReadonlyArray<{
  value: ItemStatus;
  title: string;
  description: string;
  activeBorder: string;
  activeBg: string;
  titleColor: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    value: 'Active',
    title: 'Active',
    description:
      'Open for new sales orders and visible in pricelists, client, and sales agent portals.',
    activeBorder: 'border-emerald-600',
    activeBg: 'bg-emerald-50/70',
    titleColor: 'text-emerald-800',
    icon: CheckCircle2,
  },
  {
    value: 'Booking on Hold',
    title: 'Booking on Hold',
    description:
      'Remains visible across portals and order entry with an amber hold warning and optional reason note.',
    activeBorder: 'border-amber-600',
    activeBg: 'bg-amber-50/70',
    titleColor: 'text-amber-800',
    icon: AlertTriangle,
  },
  {
    value: 'Deactivated',
    title: 'Deactivated',
    description:
      'Blocked completely from new sales orders and hidden from client & sales agent portals. Existing orders stay intact.',
    activeBorder: 'border-rose-600',
    activeBg: 'bg-rose-50/70',
    titleColor: 'text-rose-800',
    icon: Ban,
  },
];

export const ItemStatusModal: React.FC<ItemStatusModalProps> = ({
  item,
  onClose,
  onConfirm,
}) => {
  const [selectedStatus, setSelectedStatus] = useState<ItemStatus>('Active');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setSelectedStatus(normalizeItemStatus(item.itemStatus));
    setReason(item.statusReason || '');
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

  const currentStatus = normalizeItemStatus(item.itemStatus);
  const suggestions =
    selectedStatus === 'Active'
      ? []
      : ITEM_STATUS_REASON_SUGGESTIONS[selectedStatus];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item) return;
    setError(null);
    setSaving(true);
    try {
      const cleanReason = selectedStatus === 'Active' ? '' : reason.trim().slice(0, 240);
      await onConfirm(item, selectedStatus, cleanReason);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update item status.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#14204A]/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Update Item Status"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white border border-[#D8E0EE] rounded-lg shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-[#14204A] tracking-tight">
              Update Item Availability
            </h3>
            <p className="text-xs text-[#5C6B8A] mt-0.5 truncate">
              {item.displayName || item.name}
              {item.itemCode || item.sku ? ` · ${item.itemCode || item.sku}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close status modal"
            className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] rounded-md shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-rose-700">
              {error}
            </div>
          )}

          {/* Status Options */}
          <div className="space-y-2">
            <div className="text-[11px] font-medium text-[#5C6B8A]">
              Select availability state (currently{' '}
              <span className="font-semibold text-[#14204A]">{currentStatus}</span>)
            </div>
            <div className="space-y-2">
              {STATUS_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const isSelected = selectedStatus === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedStatus(opt.value)}
                    className={`w-full text-left p-3 rounded-md border transition-colors cursor-pointer flex items-start gap-3 ${
                      isSelected
                        ? `${opt.activeBorder} ${opt.activeBg}`
                        : 'border-[#D8E0EE] bg-white hover:bg-[#F8FAFD]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        isSelected ? opt.titleColor : 'text-[#5C6B8A]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-xs font-semibold ${
                          isSelected ? opt.titleColor : 'text-[#14204A]'
                        }`}
                      >
                        {opt.title}
                      </div>
                      <p className="text-[11px] text-[#44537A] mt-0.5 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Reason Note for Hold / Deactivated */}
          {selectedStatus !== 'Active' && (
            <div className="space-y-2 pt-1">
              <label
                htmlFor="item-status-reason"
                className="block font-medium text-[#2D3B63]"
              >
                Reason Note{' '}
                <span className="font-normal text-[#8792A4]">(Optional)</span>
              </label>
              <textarea
                id="item-status-reason"
                rows={2}
                maxLength={240}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  selectedStatus === 'Booking on Hold'
                    ? 'e.g. Yarn shortage — expected availability next week'
                    : 'e.g. Quality discontinued and replaced by new weave'
                }
                className="arcline-input w-full px-3 py-2 text-xs resize-none"
              />
              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((text) => (
                    <button
                      key={text}
                      type="button"
                      onClick={() => setReason(text)}
                      className="px-2 py-1 text-[11px] text-[#44537A] bg-[#F5F7FB] hover:bg-[#E8EEF7] border border-[#D8E0EE] rounded transition-colors cursor-pointer"
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {item.statusUpdatedBy && (
            <div className="text-[11px] text-[#5C6B8A] pt-1 border-t border-[#EEF2F9]">
              Last updated by <span className="font-medium text-[#2D3B63]">{item.statusUpdatedBy}</span>
              {item.statusUpdatedAt
                ? ` · ${new Date(item.statusUpdatedAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}`
                : ''}
            </div>
          )}

          {/* Footer */}
          <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary px-4 py-2 text-xs"
            >
              {saving ? 'Updating...' : `Set ${selectedStatus}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
