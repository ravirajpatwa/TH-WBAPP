import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { DEFAULT_SUB_QUALITY, getSubQualityOptions } from '../types';

interface SubQualityComboboxProps {
  value?: string;
  options?: string[];
  onChange: (nextValue: string) => void;
  /** Increment this number to automatically pop down the sub-category list (e.g. after selecting an Item/Quality). */
  autoOpenNonce?: number;
  /** Called right after user commits a choice via Enter or click, enabling fast focus advance. */
  onCommit?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export const SubQualityCombobox: React.FC<SubQualityComboboxProps> = ({
  value,
  options,
  onChange,
  autoOpenNonce,
  onCommit,
  placeholder = DEFAULT_SUB_QUALITY,
  ariaLabel = 'Sub-category',
  compact = false,
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const lastAutoNonceRef = useRef<number>(autoOpenNonce || 0);

  const allOptions = useMemo(() => getSubQualityOptions(options), [options]);

  const effectiveValue = (value || '').trim() || DEFAULT_SUB_QUALITY;

  const filteredOptions = useMemo(() => {
    const q = isTyping ? query.trim().toLowerCase() : '';
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, isTyping, query]);

  const customCandidate = useMemo(() => {
    if (!isTyping) return '';
    const trimmed = query.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!trimmed) return '';
    const exactExists = allOptions.some(
      (opt) => opt.toLowerCase() === trimmed.toLowerCase()
    );
    return exactExists ? '' : trimmed;
  }, [allOptions, isTyping, query]);

  const totalSelectable = filteredOptions.length + (customCandidate ? 1 : 0);

  const updateMenuPosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      // Hidden (e.g. mobile vs desktop duplicate instance)
      setMenuPos(null);
      return;
    }
    const estHeight = Math.min(240, Math.max(84, (allOptions.length + 1) * 32 + 12));
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estHeight && rect.top > estHeight;
    const minWidth = Math.max(rect.width, 168);
    const maxLeft = Math.max(8, window.innerWidth - minWidth - 8);
    setMenuPos({
      top: openUpward ? Math.max(8, rect.top - 4) : rect.bottom + 4,
      left: Math.min(Math.max(8, rect.left), maxLeft),
      width: minWidth,
      openUpward,
    });
  };

  // Auto-open dropdown whenever Item/Quality changes on this row
  useEffect(() => {
    if (
      autoOpenNonce &&
      autoOpenNonce !== lastAutoNonceRef.current &&
      !disabled
    ) {
      lastAutoNonceRef.current = autoOpenNonce;
      // Only open the visible instance (desktop table or mobile card)
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      setIsTyping(false);
      setQuery('');
      setHighlightIdx(0);
      setOpen(true);
      requestAnimationFrame(() => {
        updateMenuPosition();
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenNonce, disabled]);

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const handleScrollOrResize = () => updateMenuPosition();
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, allOptions.length]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      commitAndClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isTyping, query, value]);

  const commitAndClose = () => {
    if (isTyping) {
      const clean = query.trim().replace(/\s+/g, ' ').slice(0, 80);
      onChange(clean || DEFAULT_SUB_QUALITY);
    } else if (!(value || '').trim()) {
      onChange(DEFAULT_SUB_QUALITY);
    }
    setIsTyping(false);
    setQuery('');
    setOpen(false);
  };

  const handleSelectOption = (opt: string) => {
    onChange(opt.trim() || DEFAULT_SUB_QUALITY);
    setIsTyping(false);
    setQuery('');
    setOpen(false);
    onCommit?.();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIdx(0);
      } else if (totalSelectable > 0) {
        setHighlightIdx((prev) => (prev + 1) % totalSelectable);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIdx(Math.max(0, totalSelectable - 1));
      } else if (totalSelectable > 0) {
        setHighlightIdx((prev) => (prev - 1 + totalSelectable) % totalSelectable);
      }
    } else if (e.key === 'Enter') {
      if (open) {
        e.preventDefault();
        if (highlightIdx < filteredOptions.length) {
          handleSelectOption(filteredOptions[highlightIdx]);
        } else if (customCandidate) {
          handleSelectOption(customCandidate);
        } else {
          commitAndClose();
          onCommit?.();
        }
      } else {
        e.preventDefault();
        onCommit?.();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsTyping(false);
      setQuery('');
      setOpen(false);
    } else if (e.key === 'Tab') {
      commitAndClose();
    }
  };

  const inputValue = isTyping ? query : effectiveValue;

  return (
    <div ref={triggerRef} className={`relative w-full ${className}`}>
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          disabled={disabled}
          maxLength={80}
          value={inputValue}
          placeholder={placeholder}
          onFocus={(e) => {
            if (disabled) return;
            setIsTyping(false);
            setQuery('');
            setHighlightIdx(0);
            setOpen(true);
            requestAnimationFrame(() => {
              updateMenuPosition();
              e.target.select();
            });
          }}
          onClick={() => {
            if (disabled) return;
            if (!open) {
              setIsTyping(false);
              setQuery('');
              setHighlightIdx(0);
              setOpen(true);
              requestAnimationFrame(updateMenuPosition);
            }
          }}
          onChange={(e) => {
            setIsTyping(true);
            setQuery(e.target.value);
            setHighlightIdx(0);
            if (!open) {
              setOpen(true);
              requestAnimationFrame(updateMenuPosition);
            }
          }}
          onKeyDown={handleKeyDown}
          className={`w-full pr-6 border rounded bg-white text-xs text-[#14204A] transition-colors focus:outline-none focus:border-[#C8102E] disabled:bg-[#F9FAFB] ${
            compact ? 'px-2 py-1 border-[#C6D2E6]' : 'px-2 py-1.5 border-slate-200'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={`Toggle ${ariaLabel} options`}
          onMouseDown={(e) => {
            e.preventDefault();
            if (disabled) return;
            if (open) {
              commitAndClose();
            } else {
              setIsTyping(false);
              setQuery('');
              setHighlightIdx(0);
              setOpen(true);
              requestAnimationFrame(() => {
                updateMenuPosition();
                inputRef.current?.focus();
              });
            }
          }}
          className="absolute right-1 inset-y-0 px-1 inline-flex items-center text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={`${ariaLabel} options`}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              transform: menuPos.openUpward ? 'translateY(-100%)' : undefined,
            }}
            className="z-[90] bg-white border border-[#C6D2E6] rounded-md shadow-xl overflow-hidden"
          >
            <div className="px-2.5 py-1.5 bg-[#F8FAFD] border-b border-[#E8EEF7] flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              <span>Sub-Category</span>
              <span className="font-mono text-[9px] text-[#8A96B3]">
                {allOptions.length} {allOptions.length === 1 ? 'option' : 'options'}
              </span>
            </div>
            <div className="max-h-48 overflow-y-auto py-1">
              {filteredOptions.map((opt, i) => {
                const isSelected =
                  effectiveValue.toLowerCase() === opt.toLowerCase();
                const isDefault =
                  opt.toLowerCase() === DEFAULT_SUB_QUALITY.toLowerCase();
                const isHighlighted = highlightIdx === i;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectOption(opt);
                    }}
                    onMouseEnter={() => setHighlightIdx(i)}
                    className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isHighlighted
                        ? 'bg-[#EEF2FA] text-[#14204A]'
                        : isSelected
                        ? 'bg-[#F8FAFD] text-[#14204A]'
                        : 'text-[#2D3B63] hover:bg-[#F8FAFD]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <span
                        className={`truncate ${
                          isSelected ? 'font-semibold text-[#14204A]' : ''
                        } ${!isDefault ? 'font-mono' : ''}`}
                      >
                        {opt}
                      </span>
                      {isDefault && (
                        <span className="text-[10px] text-[#8A96B3] shrink-0">
                          Default
                        </span>
                      )}
                    </span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                    )}
                  </button>
                );
              })}

              {customCandidate && (
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectOption(customCandidate);
                  }}
                  onMouseEnter={() => setHighlightIdx(filteredOptions.length)}
                  className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-1.5 border-t border-[#E8EEF7] cursor-pointer ${
                    highlightIdx === filteredOptions.length
                      ? 'bg-[#EEF2FA] text-[#C8102E]'
                      : 'text-[#C8102E] hover:bg-[#F8FAFD]'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate font-medium">
                    Use &ldquo;{customCandidate}&rdquo;
                  </span>
                </button>
              )}

              {filteredOptions.length === 0 && !customCandidate && (
                <div className="px-2.5 py-2 text-[11px] text-[#8A96B3]">
                  Type to add custom sub-category
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
