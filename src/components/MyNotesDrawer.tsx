import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Lock,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  CreateUserNoteInput,
  UpdateUserNoteInput,
  USER_NOTE_COLORS,
  UserNote,
  UserNoteColor,
  UserNoteVisibility,
} from '../types';
import { MentionInput, MentionText } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';

interface MyNotesDrawerProps {
  open: boolean;
  onClose: () => void;
  userEmail: string;
  userDisplayName: string;
  currentUserUid?: string;
  canShareWithTeam?: boolean;
  isAdminOrAbove?: boolean;
  mentionParticipants?: MentionParticipant[];
  highlightNoteId?: string | null;
  onClearHighlightNote?: () => void;
  notes: UserNote[];
  loading: boolean;
  onCreateNote: (input: CreateUserNoteInput) => Promise<UserNote>;
  onUpdateNote: (noteId: string, input: UpdateUserNoteInput) => Promise<UserNote>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const NOTE_COLOR_STYLES: Record<
  UserNoteColor,
  {
    label: string;
    surface: string;
    border: string;
    swatch: string;
  }
> = {
  silk: {
    label: 'Silk White',
    surface: 'bg-white',
    border: 'border-[#D8E0EE]',
    swatch: 'bg-white border-[#B8C4DC]',
  },
  amber: {
    label: 'Warm Amber',
    surface: 'bg-[#FFFBF0]',
    border: 'border-[#F3DFB0]',
    swatch: 'bg-[#FDE68A] border-[#D97706]/50',
  },
  crimson: {
    label: 'Siam Rose',
    surface: 'bg-[#FDF4F6]',
    border: 'border-[#F2C8D0]',
    swatch: 'bg-[#FECDD3] border-[#C8102E]/45',
  },
  navy: {
    label: 'Indigo Tint',
    surface: 'bg-[#F3F6FC]',
    border: 'border-[#C7D4EC]',
    swatch: 'bg-[#CBD8F0] border-[#1B2A5E]/45',
  },
  moss: {
    label: 'Sage Mint',
    surface: 'bg-[#F2FAF6]',
    border: 'border-[#BCE3D1]',
    swatch: 'bg-[#A7F3D0] border-[#047857]/45',
  },
};

function normalizeNoteColor(raw?: string): UserNoteColor {
  if (raw && (USER_NOTE_COLORS as readonly string[]).includes(raw)) {
    return raw as UserNoteColor;
  }
  return 'silk';
}

function formatNoteTimestamp(raw?: unknown): string {
  if (!raw) return 'Just now';
  const date = new Date(String(raw));
  if (!Number.isFinite(date.getTime())) return 'Just now';

  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (isToday) return `Today · ${timeStr}`;

  const dateStr = date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
  return `${dateStr} · ${timeStr}`;
}

export const MyNotesDrawer: React.FC<MyNotesDrawerProps> = ({
  open,
  onClose,
  userEmail,
  userDisplayName,
  currentUserUid = '',
  canShareWithTeam = false,
  isAdminOrAbove = false,
  mentionParticipants = [],
  highlightNoteId = null,
  onClearHighlightNote,
  notes,
  loading,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newColor, setNewColor] = useState<UserNoteColor>('silk');
  const [newPinned, setNewPinned] = useState(false);
  const [newVisibility, setNewVisibility] = useState<UserNoteVisibility>('personal');
  const [savingNew, setSavingNew] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchText, setSearchText] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'personal' | 'team' | 'pinned'>('all');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editColor, setEditColor] = useState<UserNoteColor>('silk');
  const [editVisibility, setEditVisibility] = useState<UserNoteVisibility>('personal');
  const [savingEdit, setSavingEdit] = useState(false);

  // Confirm delete & copy feedback
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);

  const quickInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Deep-link highlight when jumping from a BlackBerry Red Asterisk notification
  useEffect(() => {
    if (!open || !highlightNoteId) return;
    const target = notes.find((n) => n.id === highlightNoteId);
    if (target) {
      setSearchText('');
      setFilterTab(target.visibility === 'team' ? 'team' : 'all');
      setActiveHighlightId(highlightNoteId);
      const scrollTimer = window.setTimeout(() => {
        const el = document.getElementById(`note-card-${highlightNoteId}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      const clearTimer = window.setTimeout(() => {
        setActiveHighlightId(null);
        onClearHighlightNote?.();
      }, 3200);
      return () => {
        window.clearTimeout(scrollTimer);
        window.clearTimeout(clearTimer);
      };
    }
  }, [open, highlightNoteId, notes, onClearHighlightNote]);

  // Focus textarea when opened & handle Escape to close
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      if (!highlightNoteId) {
        quickInputRef.current?.focus();
      }
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingId) {
          setEditingId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, editingId, highlightNoteId, onClose]);

  const counts = useMemo(() => {
    let pinned = 0;
    let team = 0;
    let personal = 0;
    for (const n of notes) {
      if (n.pinned) pinned += 1;
      if (n.visibility === 'team') team += 1;
      else personal += 1;
    }
    return { pinned, team, personal };
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return notes.filter((note) => {
      if (filterTab === 'pinned' && !note.pinned) return false;
      if (filterTab === 'team' && note.visibility !== 'team') return false;
      if (filterTab === 'personal' && note.visibility === 'team') return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        (note.authorName || '').toLowerCase().includes(q)
      );
    });
  }, [notes, searchText, filterTab]);

  const staffMentionParticipants = useMemo(
    () =>
      mentionParticipants.filter(
        (p) =>
          p.category === 'Office / Dept' ||
          p.category === 'Admin' ||
          p.category === 'Workforce'
      ),
    [mentionParticipants]
  );

  const handleSaveNewNote = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanTitle = newTitle.trim();
    const cleanContent = newContent.trim();
    if (!cleanTitle && !cleanContent) {
      setErrorMsg('Type a note title or message first.');
      return;
    }

    setSavingNew(true);
    setErrorMsg(null);
    try {
      await onCreateNote({
        title: cleanTitle,
        content: cleanContent,
        color: newColor,
        pinned: newPinned,
        visibility: canShareWithTeam ? newVisibility : 'personal',
      });
      setNewTitle('');
      setNewContent('');
      setNewColor('silk');
      setNewPinned(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save note. Please try again.'
      );
    } finally {
      setSavingNew(false);
    }
  };

  const startEditing = (note: UserNote) => {
    setEditingId(note.id);
    setEditTitle(note.title || '');
    setEditContent(note.content || '');
    setEditColor(normalizeNoteColor(note.color));
    setEditVisibility(note.visibility === 'team' ? 'team' : 'personal');
    setConfirmDeleteId(null);
    setErrorMsg(null);
  };

  const handleSaveEdit = async (noteId: string) => {
    const cleanTitle = editTitle.trim();
    const cleanContent = editContent.trim();
    if (!cleanTitle && !cleanContent) {
      setErrorMsg('Note cannot be empty.');
      return;
    }
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      await onUpdateNote(noteId, {
        title: cleanTitle,
        content: cleanContent,
        color: editColor,
        ...(canShareWithTeam ? { visibility: editVisibility } : {}),
      });
      setEditingId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to update note.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTogglePin = async (note: UserNote) => {
    setErrorMsg(null);
    try {
      await onUpdateNote(note.id, { pinned: !note.pinned });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to update pin state.'
      );
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    setDeletingId(noteId);
    setErrorMsg(null);
    try {
      await onDeleteNote(noteId);
      setConfirmDeleteId(null);
      if (editingId === noteId) setEditingId(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to delete note.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyNote = async (note: UserNote) => {
    const combined = note.title
      ? note.content
        ? `${note.title}\n${note.content}`
        : note.title
      : note.content;
    try {
      await navigator.clipboard.writeText(combined);
      setCopiedId(note.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === note.id ? null : prev));
      }, 1500);
    } catch {
      // ignore clipboard denial
    }
  };

  if (!open) return null;

  const composerStyle = NOTE_COLOR_STYLES[newColor];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#14204A]/35 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="My Quick Notes"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md sm:max-w-lg bg-[#F8FAFD] h-full shadow-2xl border-l border-[#D8E0EE] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-[#D8E0EE] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-[#C8102E] shrink-0" />
              <h2 className="text-base font-semibold text-[#14204A] truncate">
                {canShareWithTeam ? 'Notes & Team Board' : 'My Notes'}
              </h2>
              <span className="font-mono tabular-nums text-xs text-[#5C6B8A]">
                · {notes.length}
              </span>
            </div>
            <p className="text-[11px] text-[#5C6B8A] mt-0.5 truncate">
              {canShareWithTeam
                ? `${userDisplayName || userEmail} · Personal notes stay private; Team notes notify @tagged staff`
                : `Private to ${userDisplayName || userEmail} · Synced automatically`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close My Notes"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Note Composer */}
        <form
          onSubmit={handleSaveNewNote}
          className="p-4 bg-white border-b border-[#D8E0EE] space-y-2.5"
        >
          {canShareWithTeam && (
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex items-center p-0.5 bg-[#EDF1F8] rounded-md"
                role="group"
                aria-label="Note visibility"
              >
                <button
                  type="button"
                  onClick={() => setNewVisibility('personal')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-[4px] transition-colors cursor-pointer ${
                    newVisibility === 'personal'
                      ? 'bg-white text-[#14204A] shadow-xs'
                      : 'text-[#5C6B8A] hover:text-[#14204A]'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  <span>Private</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewVisibility('team')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-[4px] transition-colors cursor-pointer ${
                    newVisibility === 'team'
                      ? 'bg-[#1B2A5E] text-white shadow-xs'
                      : 'text-[#5C6B8A] hover:text-[#14204A]'
                  }`}
                >
                  <Users className="w-3 h-3" />
                  <span>Shared Team</span>
                </button>
              </div>
              {newVisibility === 'team' && (
                <span className="text-[11px] text-[#C8102E] font-medium truncate">
                  Type @ to alert teammates
                </span>
              )}
            </div>
          )}

          <div
            className={`rounded-xl border p-3 transition-colors ${composerStyle.surface} ${composerStyle.border}`}
          >
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              maxLength={140}
              placeholder="Note title (optional)"
              aria-label="New note title"
              className="w-full bg-transparent text-xs font-semibold text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none mb-1.5"
            />
            {canShareWithTeam && newVisibility === 'team' && staffMentionParticipants.length > 0 ? (
              <MentionInput
                value={newContent}
                onChange={setNewContent}
                participants={staffMentionParticipants}
                multiline
                rows={3}
                maxLength={10000}
                popupPlacement="bottom"
                onSubmit={() => void handleSaveNewNote()}
                placeholder="Write a shared team note… type @username or @dispatch to alert colleagues"
                ariaLabel="New shared team note content"
                className="w-full bg-transparent text-xs text-[#14204A] placeholder:text-[#8A96B3] leading-relaxed resize-none focus:outline-none pr-7"
              />
            ) : (
              <textarea
                ref={quickInputRef}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleSaveNewNote();
                  }
                }}
                rows={3}
                maxLength={10000}
                placeholder="Write a quick note, rate reminder, party call-back, or dispatch memo..."
                aria-label="New note content"
                className="w-full bg-transparent text-xs text-[#14204A] placeholder:text-[#8A96B3] leading-relaxed resize-none focus:outline-none"
              />
            )}

            <div className="mt-2 pt-2 border-t border-black/5 flex items-center justify-between gap-2 flex-wrap">
              {/* Color swatches + Pin toggle */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5" role="group" aria-label="Note tint">
                  {USER_NOTE_COLORS.map((colorKey) => {
                    const st = NOTE_COLOR_STYLES[colorKey];
                    const selected = newColor === colorKey;
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        onClick={() => setNewColor(colorKey)}
                        title={st.label}
                        aria-label={`Select ${st.label} tint`}
                        aria-pressed={selected}
                        className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${st.swatch} ${
                          selected ? 'ring-2 ring-[#14204A] ring-offset-1 scale-105' : 'hover:scale-105'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="w-px h-4 bg-[#D8E0EE]" aria-hidden="true" />

                <button
                  type="button"
                  onClick={() => setNewPinned((prev) => !prev)}
                  aria-pressed={newPinned}
                  title={newPinned ? 'Pinned to top' : 'Pin note to top'}
                  className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md transition-colors cursor-pointer ${
                    newPinned
                      ? 'bg-[#14204A] text-white'
                      : 'text-[#5C6B8A] hover:text-[#14204A] hover:bg-black/5'
                  }`}
                >
                  <Pin className="w-3 h-3" />
                  <span>{newPinned ? 'Pinned' : 'Pin'}</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={savingNew || (!newTitle.trim() && !newContent.trim())}
                className="btn-primary px-3 py-1.5 text-[11px]"
              >
                <Plus className="w-3.5 h-3.5" />
                {savingNew
                  ? 'Saving...'
                  : canShareWithTeam && newVisibility === 'team'
                  ? 'Share Team Note'
                  : 'Save Note'}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="text-xs text-[#C8102E] font-medium px-1">
              {errorMsg}
            </div>
          )}
        </form>

        {/* Search & Filter Strip */}
        <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E0EE] space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search notes, @mentions, or authors..."
              aria-label="Search notes"
              className="arcline-input w-full pl-8 pr-7 py-1.5 text-xs bg-white"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="Clear note search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="arcline-segmented w-full flex">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`arcline-tab flex-1 text-xs py-1 px-2 whitespace-nowrap ${
                filterTab === 'all' ? 'arcline-tab-active' : ''
              }`}
            >
              All ({notes.length})
            </button>
            {canShareWithTeam && (
              <>
                <button
                  type="button"
                  onClick={() => setFilterTab('team')}
                  className={`arcline-tab flex-1 text-xs py-1 px-2 whitespace-nowrap ${
                    filterTab === 'team' ? 'arcline-tab-active' : ''
                  }`}
                >
                  Team ({counts.team})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTab('personal')}
                  className={`arcline-tab flex-1 text-xs py-1 px-2 whitespace-nowrap ${
                    filterTab === 'personal' ? 'arcline-tab-active' : ''
                  }`}
                >
                  Private ({counts.personal})
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setFilterTab('pinned')}
              className={`arcline-tab flex-1 text-xs py-1 px-2 whitespace-nowrap ${
                filterTab === 'pinned' ? 'arcline-tab-active' : ''
              }`}
            >
              Pinned ({counts.pinned})
            </button>
          </div>
        </div>

        {/* Saved Notes List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-xl bg-white border border-[#D8E0EE]"
                />
              ))}
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <StickyNote className="w-7 h-7 text-[#8A96B3] mx-auto" />
              <div className="text-sm font-semibold text-[#14204A]">
                {notes.length === 0
                  ? 'No quick notes saved yet'
                  : 'No matching notes'}
              </div>
              <p className="text-xs text-[#5C6B8A] max-w-xs mx-auto leading-relaxed">
                {notes.length === 0
                  ? 'Jot down party callbacks, rate discussions, or switch to Shared Team to collaborate and @tag staff.'
                  : 'Try clearing your search text or switching back to All notes.'}
              </p>
            </div>
          ) : (
            filteredNotes.map((note) => {
              const colorKey = normalizeNoteColor(note.color);
              const style = NOTE_COLOR_STYLES[colorKey];
              const isEditing = editingId === note.id;
              const isConfirmingDelete = confirmDeleteId === note.id;
              const isTeamNote = note.visibility === 'team';
              const isOwner = !currentUserUid || note.ownerUid === currentUserUid;
              const canDeleteThis = isOwner || (isTeamNote && isAdminOrAbove);
              const isHighlighted = activeHighlightId === note.id;

              if (isEditing) {
                const editStyle = NOTE_COLOR_STYLES[editColor];
                return (
                  <div
                    key={note.id}
                    id={`note-card-${note.id}`}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${editStyle.surface} ${editStyle.border}`}
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      maxLength={140}
                      placeholder="Note title (optional)"
                      className="w-full bg-white/80 border border-[#D8E0EE] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#14204A] focus:outline-none focus:border-[#1B2A5E]"
                    />
                    {canShareWithTeam &&
                    editVisibility === 'team' &&
                    staffMentionParticipants.length > 0 ? (
                      <MentionInput
                        value={editContent}
                        onChange={setEditContent}
                        participants={staffMentionParticipants}
                        multiline
                        rows={4}
                        maxLength={10000}
                        popupPlacement="bottom"
                        placeholder="Edit shared team note… type @ to tag colleagues"
                        className="w-full bg-white/80 border border-[#D8E0EE] rounded-lg px-2.5 py-2 pr-8 text-xs text-[#14204A] leading-relaxed resize-y focus:outline-none focus:border-[#1B2A5E]"
                      />
                    ) : (
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        rows={4}
                        maxLength={10000}
                        placeholder="Note content..."
                        className="w-full bg-white/80 border border-[#D8E0EE] rounded-lg px-2.5 py-2 text-xs text-[#14204A] leading-relaxed resize-y focus:outline-none focus:border-[#1B2A5E]"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          {USER_NOTE_COLORS.map((ck) => {
                            const st = NOTE_COLOR_STYLES[ck];
                            return (
                              <button
                                key={ck}
                                type="button"
                                onClick={() => setEditColor(ck)}
                                title={st.label}
                                className={`w-5 h-5 rounded-full border cursor-pointer ${st.swatch} ${
                                  editColor === ck
                                    ? 'ring-2 ring-[#14204A] ring-offset-1'
                                    : ''
                                }`}
                              />
                            );
                          })}
                        </div>
                        {canShareWithTeam && isOwner && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditVisibility((prev) =>
                                prev === 'team' ? 'personal' : 'team'
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border border-[#D8E0EE] bg-white text-[#14204A] hover:border-[#1B2A5E] cursor-pointer"
                          >
                            {editVisibility === 'team' ? (
                              <>
                                <Users className="w-3 h-3 text-[#1B2A5E]" />
                                <span>Team</span>
                              </>
                            ) : (
                              <>
                                <Lock className="w-3 h-3 text-[#5C6B8A]" />
                                <span>Private</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="btn-secondary px-3 py-1.5 text-xs"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void handleSaveEdit(note.id)}
                          className="btn-primary px-3 py-1.5 text-[11px]"
                        >
                          {savingEdit ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <article
                  key={note.id}
                  id={`note-card-${note.id}`}
                  className={`rounded-xl border p-3.5 transition-all ${style.surface} ${
                    isHighlighted
                      ? 'border-[#DC143C] ring-2 ring-[#DC143C]/25'
                      : style.border
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {note.title && (
                        <h3 className="text-xs font-semibold text-[#14204A] break-words">
                          {note.title}
                        </h3>
                      )}
                      {note.content && (
                        <p
                          className={`text-xs text-[#2D3B63] whitespace-pre-wrap break-words leading-relaxed ${
                            note.title ? 'mt-1' : ''
                          }`}
                        >
                          {isTeamNote ? (
                            <MentionText
                              text={note.content}
                              participants={mentionParticipants}
                            />
                          ) : (
                            note.content
                          )}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleTogglePin(note)}
                      title={note.pinned ? 'Unpin note' : 'Pin note to top'}
                      aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                        note.pinned
                          ? 'text-[#C8102E] bg-[#FDF2F4]'
                          : 'text-[#8A96B3] hover:text-[#14204A] hover:bg-black/5'
                      }`}
                    >
                      {note.pinned ? (
                        <PinOff className="w-3.5 h-3.5" />
                      ) : (
                        <Pin className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Footer Metadata & Actions */}
                  <div className="mt-3 pt-2 border-t border-black/5 flex items-center justify-between gap-2">
                    <div className="text-[11px] font-mono tabular-nums text-[#5C6B8A] truncate">
                      {isTeamNote && (
                        <span className="font-sans font-semibold text-[#1B2A5E] mr-1.5">
                          Team{note.authorName ? ` · ${note.authorName}` : ''} ·
                        </span>
                      )}
                      {note.pinned && (
                        <span className="text-[#C8102E] font-medium mr-1.5">
                          Pinned ·
                        </span>
                      )}
                      <span>{formatNoteTimestamp(note.updatedAt || note.createdAt)}</span>
                    </div>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[11px] font-medium text-[#5C6B8A] hover:text-[#14204A] px-1.5 py-0.5 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === note.id}
                          onClick={() => void handleDeleteNote(note.id)}
                          className="text-[11px] font-semibold text-[#C8102E] hover:underline px-1.5 py-0.5 cursor-pointer"
                        >
                          {deletingId === note.id ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyNote(note)}
                          title="Copy note text"
                          aria-label="Copy note text"
                          className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-black/5 transition-colors cursor-pointer"
                        >
                          {copiedId === note.id ? (
                            <Check className="w-3.5 h-3.5 text-[#047857]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditing(note)}
                          title="Edit note"
                          aria-label="Edit note"
                          className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-black/5 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {canDeleteThis && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(note.id)}
                            title="Delete note"
                            aria-label="Delete note"
                            className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#C8102E] hover:bg-[#FDF2F4] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Subtle Footer Shortcut Tip */}
        <div className="px-4 py-2.5 bg-white border-t border-[#D8E0EE] flex items-center justify-between text-[11px] text-[#5C6B8A]">
          <span>Press Ctrl+Enter to save · Alt+M toggles Notes</span>
          <span className="font-mono tabular-nums">
            {notes.length} {notes.length === 1 ? 'note' : 'notes'}
          </span>
        </div>
      </div>
    </div>
  );
};
