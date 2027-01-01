import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Lock,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BOOKMARK_COLOR_SCHEMES,
  BookmarkColorKey,
  BookmarkTag,
  getBookmarkColorScheme,
  OrderBookmark,
  OrderBookmarkVisibility,
  SalesOrder,
} from '../types';

interface BookmarkOrderModalProps {
  isOpen: boolean;
  order: SalesOrder | null;
  existingBookmark: OrderBookmark | null;
  tags: BookmarkTag[];
  isStaff: boolean;
  onClose: () => void;
  onSave: (
    orderId: string,
    input: {
      tagId: string;
      note: string;
      visibility: OrderBookmarkVisibility;
      bookmarkId?: string;
    }
  ) => Promise<void>;
  onRemove: (orderId: string, bookmarkId?: string) => Promise<void>;
  onCreateTag: (input: {
    name: string;
    colorKey: BookmarkColorKey;
    description?: string;
  }) => Promise<BookmarkTag>;
}

export const BookmarkOrderModal: React.FC<BookmarkOrderModalProps> = ({
  isOpen,
  order,
  existingBookmark,
  tags,
  isStaff,
  onClose,
  onSave,
  onRemove,
  onCreateTag,
}) => {
  const [selectedTagId, setSelectedTagId] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [visibility, setVisibility] = useState<OrderBookmarkVisibility>('team');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Inline new tag creator
  const [showNewTagForm, setShowNewTagForm] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<BookmarkColorKey>('crimson');
  const [newTagDesc, setNewTagDesc] = useState('');
  const [creatingTag, setCreatingTag] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    const defaultTagId =
      existingBookmark?.tagId && tags.some((t) => t.id === existingBookmark.tagId)
        ? existingBookmark.tagId
        : tags[0]?.id || '';
    setSelectedTagId(defaultTagId);
    setNote(existingBookmark?.note || '');
    setVisibility(
      isStaff ? existingBookmark?.visibility || 'team' : 'personal'
    );
    setErrorMsg('');
    setShowNewTagForm(false);
    setNewTagName('');
    setNewTagColor('crimson');
    setNewTagDesc('');
  }, [isOpen, order, existingBookmark, tags, isStaff]);

  if (!isOpen || !order) return null;

  const selectedTag = tags.find((t) => t.id === selectedTagId) || tags[0] || null;
  const activeScheme = getBookmarkColorScheme(selectedTag?.colorKey);

  const handleCreateInlineTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed) {
      setErrorMsg('Enter a name for the new tag.');
      return;
    }
    setCreatingTag(true);
    setErrorMsg('');
    try {
      const created = await onCreateTag({
        name: trimmed,
        colorKey: newTagColor,
        description: newTagDesc.trim(),
      });
      setSelectedTagId(created.id);
      setShowNewTagForm(false);
      setNewTagName('');
      setNewTagDesc('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to create bookmark tag.'
      );
    } finally {
      setCreatingTag(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTagId) {
      setErrorMsg('Select a bookmark tag before saving.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onSave(order.id, {
        tagId: selectedTagId,
        note: note.trim(),
        visibility: isStaff ? visibility : 'personal',
        bookmarkId: existingBookmark?.id,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save bookmark.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    setErrorMsg('');
    try {
      await onRemove(order.id, existingBookmark?.id);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to remove bookmark.'
      );
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bookmark-modal-title"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[#D8E0EE] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5EBF5] px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${activeScheme.surfaceClass} ${activeScheme.borderClass}`}
            >
              <Bookmark
                className={`h-4 w-4 ${activeScheme.iconClass}`}
                fill={activeScheme.hex}
              />
            </div>
            <div className="min-w-0">
              <h2
                id="bookmark-modal-title"
                className="text-base font-bold text-[#14204A]"
              >
                {existingBookmark ? 'Edit Order Bookmark' : 'Bookmark Sales Order'}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C6B8A]">
                <span className="font-mono font-semibold text-[#14204A] tabular-nums">
                  {order.globalOrderNumber}
                </span>
                {order.partyOrderNumber && (
                  <>
                    <span className="text-[#CBD5E1]">•</span>
                    <span className="font-mono tabular-nums">
                      {order.partyOrderNumber}
                    </span>
                  </>
                )}
                <span className="text-[#CBD5E1]">•</span>
                <span className="truncate font-medium text-[#334155]">
                  {order.partyName}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#14204A]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[80vh] overflow-y-auto px-5 py-4 space-y-4">
          {errorMsg && (
            <div className="rounded-lg border border-[#F3C4CE] bg-[#FDF2F4] px-3 py-2 text-xs font-medium text-[#9E142B]">
              {errorMsg}
            </div>
          )}

          {/* Tag Selection */}
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#5C6B8A]">
                Select Tag & Color Scheme
              </label>
              <button
                type="button"
                onClick={() => {
                  setShowNewTagForm((v) => !v);
                  setErrorMsg('');
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#1B2A5E] transition-colors hover:bg-[#EDF1F8] whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                {showNewTagForm ? 'Close New Tag' : 'New Tag'}
              </button>
            </div>

            {showNewTagForm && (
              <div className="mb-3 rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#14204A]">
                    Create Custom Tag
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getBookmarkColorScheme(newTagColor).surfaceClass} ${getBookmarkColorScheme(newTagColor).borderClass} ${getBookmarkColorScheme(newTagColor).textClass}`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${getBookmarkColorScheme(newTagColor).dotClass}`}
                    />
                    {newTagName.trim() || 'Tag Preview'}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    maxLength={40}
                    placeholder="Tag name (e.g. Urgent Mill Hold)"
                    className="w-full rounded-lg border border-[#D8E0EE] bg-white px-3 py-2 text-xs text-[#14204A] placeholder:text-[#94A3B8] focus:border-[#1B2A5E] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newTagDesc}
                    onChange={(e) => setNewTagDesc(e.target.value)}
                    maxLength={160}
                    placeholder="Short description (optional)"
                    className="w-full rounded-lg border border-[#D8E0EE] bg-white px-3 py-2 text-xs text-[#14204A] placeholder:text-[#94A3B8] focus:border-[#1B2A5E] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-[#5C6B8A]">
                    Choose Color Scheme
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {BOOKMARK_COLOR_SCHEMES.map((scheme) => {
                      const active = newTagColor === scheme.key;
                      return (
                        <button
                          key={scheme.key}
                          type="button"
                          onClick={() => setNewTagColor(scheme.key)}
                          className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? `${scheme.surfaceClass} ${scheme.borderClass} ${scheme.textClass} font-semibold ring-1 ring-offset-1`
                              : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                          }`}
                        >
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${scheme.dotClass}`}
                          />
                          <span className="truncate">{scheme.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={creatingTag || !newTagName.trim()}
                    onClick={handleCreateInlineTag}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B2A5E] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#14204A] disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {creatingTag ? 'Creating...' : 'Create & Select Tag'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {tags.map((tag) => {
                const scheme = getBookmarkColorScheme(tag.colorKey);
                const isSelected = selectedTagId === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setSelectedTagId(tag.id)}
                    className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-all ${
                      isSelected
                        ? `${scheme.surfaceClass} ${scheme.borderClass} shadow-xs`
                        : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1] hover:bg-[#F8FAFD]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${scheme.dotClass}`}
                      />
                      <div className="min-w-0">
                        <div
                          className={`truncate text-xs font-semibold ${
                            isSelected ? scheme.textClass : 'text-[#14204A]'
                          }`}
                        >
                          {tag.name}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#64748B] truncate">
                          {scheme.label}
                          {tag.description ? ` · ${tag.description}` : ''}
                        </div>
                      </div>
                    </div>
                    {isSelected && (
                      <Check
                        className={`mt-0.5 h-4 w-4 shrink-0 ${scheme.iconClass}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bookmark Note */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="bookmark-note-input"
                className="text-xs font-semibold uppercase tracking-wider text-[#5C6B8A]"
              >
                Follow-up Note (Optional)
              </label>
              <span className="font-mono text-[11px] text-[#8792A4] tabular-nums">
                {note.length}/300
              </span>
            </div>
            <textarea
              id="bookmark-note-input"
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add quick context (e.g. Confirm bale count before dispatch, hold for shade check)..."
              className="w-full rounded-lg border border-[#D8E0EE] bg-white px-3 py-2 text-xs text-[#14204A] placeholder:text-[#94A3B8] focus:border-[#1B2A5E] focus:outline-none"
            />
          </div>

          {/* Visibility Scope for Staff */}
          {isStaff && (
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#5C6B8A]">
                Visibility
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVisibility('team')}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    visibility === 'team'
                      ? 'border-[#1B2A5E] bg-[#EDF1F8] text-[#14204A]'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                  }`}
                >
                  <Users className="h-4 w-4 shrink-0 text-[#1B2A5E]" />
                  <div>
                    <div className="text-xs font-semibold">Team Shared</div>
                    <div className="text-[11px] text-[#64748B]">
                      Visible to all office staff
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('personal')}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                    visibility === 'personal'
                      ? 'border-[#1B2A5E] bg-[#EDF1F8] text-[#14204A]'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]'
                  }`}
                >
                  <Lock className="h-4 w-4 shrink-0 text-[#1B2A5E]" />
                  <div>
                    <div className="text-xs font-semibold">Personal Only</div>
                    <div className="text-[11px] text-[#64748B]">
                      Only visible to your account
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5EBF5] pt-3.5">
            <div>
              {existingBookmark && (
                <button
                  type="button"
                  disabled={removing || saving}
                  onClick={handleRemove}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3C4CE] bg-[#FDF2F4] px-3 py-2 text-xs font-semibold text-[#9E142B] transition-colors hover:bg-[#FCE4E8] disabled:opacity-50 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {removing ? 'Removing...' : 'Remove Bookmark'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#D8E0EE] bg-white px-3.5 py-2 text-xs font-semibold text-[#475569] transition-colors hover:bg-[#F8FAFD] whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || removing || !selectedTagId}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50 whitespace-nowrap ${
                  activeScheme.dotClass
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" fill="currentColor" />
                {saving
                  ? 'Saving...'
                  : existingBookmark
                    ? 'Update Bookmark'
                    : 'Save Bookmark'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
