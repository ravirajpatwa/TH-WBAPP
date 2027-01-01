import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AtSign } from 'lucide-react';
import {
  MentionCategory,
  MentionParticipant,
  normalizeUsername,
  suggestUsername,
} from '../utils/mentions';

interface MentionTrigger {
  start: number;
  end: number;
  query: string;
}

function detectMentionTrigger(text: string, caret: number): MentionTrigger | null {
  if (caret < 0) return null;
  const before = text.slice(0, caret);
  const match = before.match(/(?:^|[\s([{"'])@([a-zA-Z0-9._-]{0,32})$/);
  if (!match) return null;
  const query = match[1] || '';
  const atIndex = caret - query.length - 1;
  if (atIndex < 0 || text[atIndex] !== '@') return null;
  return {
    start: atIndex,
    end: caret,
    query,
  };
}

function getCategoryTextClass(category: MentionCategory): string {
  switch (category) {
    case 'Office / Dept':
      return 'text-[#1B2A5E]';
    case 'Admin':
      return 'text-[#6f547d]';
    case 'Workforce':
      return 'text-[#A51931]';
    case 'Party / Client':
      return 'text-[#1D4ED8]';
    case 'Agent':
      return 'text-[#047857]';
    case 'Vendor':
      return 'text-[#B45309]';
    default:
      return 'text-[#6B6560]';
  }
}

interface MentionInputProps {
  value: string;
  onChange: (next: string) => void;
  participants: MentionParticipant[];
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  disabled?: boolean;
  maxLength?: number;
  className?: string;
  wrapperClassName?: string;
  popupPlacement?: 'top' | 'bottom';
  onSubmit?: () => void;
  ariaLabel?: string;
}

export const MentionInput: React.FC<MentionInputProps> = ({
  value,
  onChange,
  participants,
  placeholder = 'Type a message… use @ to tag anyone',
  multiline = false,
  rows = 2,
  disabled = false,
  maxLength = 600,
  className = '',
  wrapperClassName = '',
  popupPlacement = 'top',
  onSubmit,
  ariaLabel,
}) => {
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [trigger, setTrigger] = useState<MentionTrigger | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    if (!trigger) return [];
    const q = trigger.query.trim().toLowerCase();
    if (!q) return participants.slice(0, 8);
    return participants
      .filter((p) => {
        const hay = `${p.username} ${p.displayName} ${p.category} ${p.roleLabel} ${p.subtitle || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8);
  }, [trigger, participants]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trigger?.query]);

  useEffect(() => {
    if (!trigger) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setTrigger(null);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [trigger]);

  function syncTriggerFromEl(el: HTMLInputElement | HTMLTextAreaElement, nextVal: string) {
    const caret = el.selectionStart ?? nextVal.length;
    setTrigger(detectMentionTrigger(nextVal, caret));
  }

  function insertMention(participant: MentionParticipant) {
    if (!trigger) return;
    const before = value.slice(0, trigger.start);
    const after = value.slice(trigger.end);
    const spacer = after.startsWith(' ') ? '' : ' ';
    const inserted = `@${participant.username}${spacer}`;
    const nextValue = `${before}${inserted}${after}`.slice(0, maxLength);
    const nextCaret = Math.min(nextValue.length, before.length + inserted.length);

    onChange(nextValue);
    setTrigger(null);

    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        try {
          el.setSelectionRange(nextCaret, nextCaret);
        } catch {
          // Ignore selection range errors
        }
      }
    });
  }

  function openMentionPickerViaButton() {
    const el = inputRef.current;
    if (!el || disabled) return;
    const caret = el.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const after = value.slice(caret);
    const needsSpace = before.length > 0 && !/[\s([{"']$/.test(before);
    const inserted = needsSpace ? ' @' : '@';
    const nextVal = `${before}${inserted}${after}`.slice(0, maxLength);
    const nextCaret = Math.min(nextVal.length, before.length + inserted.length);
    onChange(nextVal);
    setTrigger({ start: nextCaret - 1, end: nextCaret, query: '' });
    window.requestAnimationFrame(() => {
      el.focus();
      try {
        el.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // Ignore
      }
    });
  }

  function handleKeyDown(
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>
  ) {
    if (trigger && filtered.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev + 1) % filtered.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = filtered[activeIndex] || filtered[0];
        if (chosen) insertMention(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setTrigger(null);
        return;
      }
    }

    if (e.key === 'Enter') {
      if (multiline) {
        if ((e.metaKey || e.ctrlKey) && onSubmit) {
          e.preventDefault();
          onSubmit();
        }
      } else if (!e.shiftKey && onSubmit) {
        e.preventDefault();
        onSubmit();
      }
    }
  }

  const popupPositionClass =
    popupPlacement === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5';

  return (
    <div ref={containerRef} className={`relative flex-1 min-w-0 ${wrapperClassName}`}>
      {trigger && participants.length > 0 && (
        <div
          role="listbox"
          aria-label="Tag and mention participant"
          className={`absolute left-0 right-0 ${popupPositionClass} z-50 bg-white border border-[#D8E0EE] rounded-md shadow-[0_14px_34px_-10px_rgba(20,32,74,0.2)] overflow-hidden animate-popover-in`}
        >
          <div className="px-3 py-1.5 bg-[#F8FAFD] border-b border-[#E8EEF7] flex items-center justify-between gap-2 text-[11px] text-[#5C6B8A]">
            <span>
              Tag &amp; mention{trigger.query ? ` matching “@${trigger.query}”` : ' anyone'}
            </span>
            <span className="hidden sm:inline font-mono text-[10px]">
              ↑↓ select · Enter insert · Esc close
            </span>
          </div>
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-[#5C6B8A]">
              No user matches @{trigger.query}
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-[#EDF1F8]">
              {filtered.map((p, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertMention(p);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active ? 'bg-[#FDF2F4]' : 'bg-white hover:bg-[#F8FAFD]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-semibold text-[#A51931] shrink-0">
                          @{p.username}
                        </span>
                        <span className="text-xs font-medium text-[#14204A] truncate">
                          {p.displayName}
                        </span>
                      </div>
                      {p.subtitle && (
                        <div className="text-[11px] text-[#5C6B8A] truncate mt-0.5">
                          {p.subtitle}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`text-[11px] font-medium ${getCategoryTextClass(
                          p.category
                        )}`}
                      >
                        {p.category}
                      </span>
                      {p.roleLabel && p.roleLabel !== p.category && (
                        <div className="text-[10px] text-[#5C6B8A] truncate max-w-[130px]">
                          {p.roleLabel}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="relative flex items-center">
        {multiline ? (
          <textarea
            ref={inputRef as React.RefObject<HTMLTextAreaElement>}
            rows={rows}
            value={value}
            disabled={disabled}
            maxLength={maxLength}
            aria-label={ariaLabel}
            data-kbd-ignore-enter="true"
            placeholder={placeholder}
            onChange={(e) => {
              onChange(e.target.value);
              syncTriggerFromEl(e.target, e.target.value);
            }}
            onClick={(e) => syncTriggerFromEl(e.currentTarget, value)}
            onKeyUp={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                syncTriggerFromEl(e.currentTarget, value);
              }
            }}
            onKeyDown={handleKeyDown}
            className={`w-full pr-8 ${className}`}
          />
        ) : (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement>}
            type="text"
            value={value}
            disabled={disabled}
            maxLength={maxLength}
            aria-label={ariaLabel}
            data-kbd-ignore-enter="true"
            placeholder={placeholder}
            onChange={(e) => {
              onChange(e.target.value);
              syncTriggerFromEl(e.target, e.target.value);
            }}
            onClick={(e) => syncTriggerFromEl(e.currentTarget, value)}
            onKeyUp={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                syncTriggerFromEl(e.currentTarget, value);
              }
            }}
            onKeyDown={handleKeyDown}
            className={`w-full pr-8 ${className}`}
          />
        )}
        {participants.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={openMentionPickerViaButton}
            title="Tag & mention someone (@username)"
            aria-label="Insert @mention"
            tabIndex={-1}
            className={`absolute right-1.5 ${
              multiline ? 'top-2' : 'top-1/2 -translate-y-1/2'
            } p-1 text-[#5C6B8A] hover:text-[#A51931] rounded transition-colors cursor-pointer disabled:opacity-40`}
          >
            <AtSign className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

interface MentionTextProps {
  text: string;
  participants?: MentionParticipant[];
  className?: string;
  onMentionClick?: (participant: MentionParticipant) => void;
}

export const MentionText: React.FC<MentionTextProps> = ({
  text,
  participants = [],
  className = '',
  onMentionClick,
}) => {
  const byHandle = useMemo(() => {
    const map = new Map<string, MentionParticipant>();
    participants.forEach((p) => map.set(p.username.toLowerCase(), p));
    return map;
  }, [participants]);

  if (!text) return null;

  const regex = /(@[a-zA-Z0-9][a-zA-Z0-9._-]{0,31})/g;
  const parts = text.split(regex);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('@') && part.length > 1) {
          const cleanHandle = normalizeUsername(part.slice(1));
          const matched = byHandle.get(cleanHandle);
          const tooltip = matched
            ? `${matched.displayName} (${matched.category} · ${matched.roleLabel})${
                onMentionClick ? ' — click to chat' : ''
              }`
            : `Mention ${part}`;
          if (matched && onMentionClick) {
            return (
              <button
                key={idx}
                type="button"
                title={tooltip}
                onClick={(e) => {
                  e.stopPropagation();
                  onMentionClick(matched);
                }}
                className="inline font-mono font-semibold text-[#A51931] bg-[#FDF2F4] hover:bg-[#FCE4E8] hover:underline px-1 py-[1px] rounded-[3px] cursor-pointer transition-colors"
              >
                {part}
              </button>
            );
          }
          return (
            <span
              key={idx}
              title={tooltip}
              className="inline font-mono font-semibold text-[#A51931] bg-[#FDF2F4] px-1 py-[1px] rounded-[3px]"
            >
              {part}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
};

interface UsernameInputProps {
  value: string;
  onChange: (next: string) => void;
  sourceName?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
}

export const UsernameInput: React.FC<UsernameInputProps> = ({
  value,
  onChange,
  sourceName = '',
  label = 'Username (@mention)',
  placeholder = 'e.g. rajesh.kumar',
  disabled = false,
  compact = false,
}) => {
  const suggested = suggestUsername(sourceName);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-xs font-medium text-[#44537A]">
          {label}
        </label>
        {suggested && normalizeUsername(value) !== suggested && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => onChange(suggested)}
            className="text-[11px] font-mono text-[#C8102E] hover:underline cursor-pointer"
          >
            Use @{suggested}
          </button>
        )}
      </div>
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="absolute left-2.5 text-xs font-mono font-semibold text-[#A51931] select-none pointer-events-none"
        >
          @
        </span>
        <input
          type="text"
          value={value}
          disabled={disabled}
          maxLength={32}
          onChange={(e) => {
            const cleaned = e.target.value
              .replace(/^@+/, '')
              .toLowerCase()
              .replace(/\s+/g, '.')
              .replace(/[^a-z0-9._-]/g, '')
              .slice(0, 32);
            onChange(cleaned);
          }}
          placeholder={suggested || placeholder}
          className={`arcline-input w-full pl-6 pr-2.5 font-mono text-xs ${
            compact ? 'py-1.5' : 'py-2'
          }`}
        />
      </div>
    </div>
  );
};
