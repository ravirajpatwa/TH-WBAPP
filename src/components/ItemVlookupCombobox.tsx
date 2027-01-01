import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, ChevronDown, Search, X } from 'lucide-react';
import {
  CatalogItem,
  CurrencyCode,
  formatMoney,
  getItemBaleSizeForMode,
  getItemSubQualities,
  isItemBookingOnHold,
  normalizeItemBadge,
  TransportMode,
} from '../types';
import { ItemBadge } from './ItemBadge';

interface ItemVlookupComboboxProps {
  value: string;
  items: CatalogItem[];
  onChange: (itemId: string) => void;
  currency: CurrencyCode;
  transportMode: TransportMode;
  resolvePricelistRate?: (
    itemId: string,
    qualityName: string
  ) => { rate: number; unit: string } | null;
  fallbackLabel?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  mobile?: boolean;
  autoFocusNonce?: number;
  className?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

interface RankedItem {
  item: CatalogItem;
  code: string;
  displayName: string;
  score: number;
}

function renderHighlightedText(text: string, tokens: string[]): React.ReactNode {
  if (!text || tokens.length === 0) return text;
  const escaped = tokens
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return text;
  const regex = new RegExp(`(${escaped.join('|')})`, 'ig');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="bg-amber-100 text-[#14204A] rounded-[2px] px-0.5 font-semibold"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

/**
 * VLOOKUP-style searchable combobox for selecting Catalog Items / Qualities inside
 * sales order line-item tables without clipping inside horizontally scrollable containers.
 */
export const ItemVlookupCombobox: React.FC<ItemVlookupComboboxProps> = ({
  value,
  items,
  onChange,
  currency,
  transportMode,
  resolvePricelistRate,
  fallbackLabel,
  placeholder = 'Search item, code, group...',
  ariaLabel = 'Item or Quality VLOOKUP search',
  disabled = false,
  mobile = false,
  autoFocusNonce = 0,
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
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastFocusNonceRef = useRef<number>(autoFocusNonce || 0);

  const selectedItem = useMemo(
    () => (value ? items.find((it) => it.id === value) || null : null),
    [items, value]
  );

  const selectedLabel = useMemo(() => {
    if (selectedItem) {
      const code = selectedItem.itemCode || selectedItem.sku || '';
      const name = selectedItem.displayName || selectedItem.name;
      return code ? `${name} (${code})` : name;
    }
    if (value && fallbackLabel) return fallbackLabel;
    return '';
  }, [selectedItem, value, fallbackLabel]);

  const queryTokens = useMemo(() => {
    if (!isTyping) return [];
    return query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
  }, [isTyping, query]);

  const rankedMatches = useMemo<RankedItem[]>(() => {
    const rawQ = isTyping ? query.trim().toLowerCase() : '';
    const results: RankedItem[] = [];

    for (const item of items) {
      const code = (item.itemCode || item.sku || '').trim();
      const displayName = (item.displayName || item.name || '').trim();
      const codeLower = code.toLowerCase();
      const nameLower = displayName.toLowerCase();
      const altNameLower = (item.name || '').toLowerCase();
      const groupLower = (item.group || '').toLowerCase();
      const fabricsLower = (item.fabrics || '').toLowerCase();
      const badgeLower = (normalizeItemBadge(item.itemBadge) || '').toLowerCase();
      const subQualsLower = getItemSubQualities(item).join(' ').toLowerCase();
      const unitLower = (item.unit || '').toLowerCase();

      if (!rawQ) {
        results.push({ item, code, displayName, score: 0 });
        continue;
      }

      const haystack = `${codeLower} ${nameLower} ${altNameLower} ${groupLower} ${fabricsLower} ${badgeLower} ${subQualsLower} ${unitLower}`;
      const allMatch = queryTokens.every((tok) => haystack.includes(tok));
      if (!allMatch) continue;

      let score = 10;
      if (codeLower === rawQ) {
        score = 100;
      } else if (codeLower.startsWith(rawQ)) {
        score = 85;
      } else if (nameLower === rawQ || altNameLower === rawQ) {
        score = 80;
      } else if (nameLower.startsWith(rawQ) || altNameLower.startsWith(rawQ)) {
        score = 65;
      } else if (codeLower.includes(rawQ)) {
        score = 50;
      } else if (nameLower.includes(rawQ)) {
        score = 40;
      } else if (groupLower.startsWith(rawQ)) {
        score = 30;
      } else if (groupLower.includes(rawQ) || fabricsLower.includes(rawQ)) {
        score = 20;
      }

      results.push({ item, code, displayName, score });
    }

    if (rawQ) {
      results.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.displayName.localeCompare(b.displayName);
      });
    }

    return results;
  }, [items, isTyping, query, queryTokens]);

  // Clamp highlight index whenever filtered list shrinks
  useEffect(() => {
    if (highlightIdx >= rankedMatches.length) {
      setHighlightIdx(0);
    }
  }, [rankedMatches.length, highlightIdx]);

  // Keep keyboard-highlighted row visible inside the scroll container
  useEffect(() => {
    if (!open || !listRef.current) return;
    const rowEl = listRef.current.querySelector<HTMLElement>(
      `[data-vlookup-idx="${highlightIdx}"]`
    );
    rowEl?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightIdx]);

  const updateMenuPosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setMenuPos(null);
      return;
    }

    const desiredWidth = Math.min(
      Math.max(rect.width, mobile ? 320 : 520),
      window.innerWidth - 20
    );
    const estHeight = 320;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estHeight && rect.top > estHeight;
    const maxLeft = Math.max(10, window.innerWidth - desiredWidth - 10);

    setMenuPos({
      top: openUpward ? Math.max(10, rect.top - 4) : rect.bottom + 4,
      left: Math.min(Math.max(10, rect.left), maxLeft),
      width: desiredWidth,
      openUpward,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const handleReposition = () => updateMenuPosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mobile]);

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
      setIsTyping(false);
      setQuery('');
      setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (
      autoFocusNonce &&
      autoFocusNonce !== lastFocusNonceRef.current &&
      !disabled
    ) {
      lastFocusNonceRef.current = autoFocusNonce;
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [autoFocusNonce, disabled]);

  function openDropdown(initialSelectedIndex = true) {
    if (disabled) return;
    setIsTyping(false);
    setQuery('');
    if (initialSelectedIndex && value) {
      const curIdx = items.findIndex((it) => it.id === value);
      setHighlightIdx(curIdx >= 0 ? curIdx : 0);
    } else {
      setHighlightIdx(0);
    }
    setOpen(true);
    requestAnimationFrame(() => updateMenuPosition());
  }

  function handleSelect(itemId: string) {
    onChange(itemId);
    setIsTyping(false);
    setQuery('');
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openDropdown(true);
      } else if (rankedMatches.length > 0) {
        setHighlightIdx((prev) => (prev + 1) % rankedMatches.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openDropdown(true);
      } else if (rankedMatches.length > 0) {
        setHighlightIdx(
          (prev) => (prev - 1 + rankedMatches.length) % rankedMatches.length
        );
      }
    } else if (e.key === 'Enter') {
      if (open) {
        e.preventDefault();
        const picked = rankedMatches[highlightIdx];
        if (picked) {
          handleSelect(picked.item.id);
        }
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setIsTyping(false);
        setQuery('');
        setOpen(false);
      }
    } else if (e.key === 'Tab') {
      setIsTyping(false);
      setQuery('');
      setOpen(false);
    }
  }

  const inputValue = isTyping ? query : selectedLabel;

  return (
    <div ref={triggerRef} className={`relative w-full ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-[#8A96B3] pointer-events-none absolute left-2 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          disabled={disabled}
          value={inputValue}
          placeholder={placeholder}
          onFocus={(e) => {
            if (disabled) return;
            openDropdown(true);
            requestAnimationFrame(() => {
              e.target.select();
            });
          }}
          onClick={() => {
            if (disabled) return;
            if (!open) {
              openDropdown(true);
            }
          }}
          onChange={(e) => {
            setIsTyping(true);
            setQuery(e.target.value);
            setHighlightIdx(0);
            if (!open) {
              setOpen(true);
              requestAnimationFrame(() => updateMenuPosition());
            }
          }}
          onKeyDown={handleKeyDown}
          className={`w-full pl-7 ${
            value && !isTyping ? 'pr-11' : 'pr-7'
          } border rounded bg-white text-xs text-[#14204A] placeholder:text-[#8A96B3] transition-colors focus:outline-none focus:border-[#C8102E] disabled:bg-[#F9FAFB] ${
            mobile
              ? 'min-h-[38px] py-1.5 border-slate-200'
              : 'py-1.5 border-slate-200'
          }`}
        />

        <div className="absolute right-1 inset-y-0 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Clear selected item"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect('');
                requestAnimationFrame(() => inputRef.current?.focus());
              }}
              className="p-0.5 text-[#8A96B3] hover:text-[#C8102E] rounded cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="Toggle item lookup"
            onMouseDown={(e) => {
              e.preventDefault();
              if (disabled) return;
              if (open) {
                setIsTyping(false);
                setQuery('');
                setOpen(false);
              } else {
                openDropdown(true);
                requestAnimationFrame(() => {
                  inputRef.current?.focus();
                  inputRef.current?.select();
                });
              }
            }}
            className="p-0.5 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                open ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label="Catalog Item VLOOKUP Results"
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              transform: menuPos.openUpward ? 'translateY(-100%)' : undefined,
            }}
            className="z-[95] bg-white border border-[#C6D2E6] rounded-lg shadow-[0_22px_50px_-14px_rgba(20,32,74,0.28)] overflow-hidden"
          >
            {/* VLOOKUP Top Status Strip */}
            <div className="px-3 py-1.5 bg-[#14204A] text-white flex items-center justify-between gap-2 text-[10px]">
              <span className="font-display font-semibold uppercase tracking-[0.12em] flex items-center gap-1.5">
                <Search className="w-3 h-3 text-[#C8102E]" />
                Item VLOOKUP
              </span>
              <span className="font-mono tabular-nums text-white/80">
                {rankedMatches.length} / {items.length} items
              </span>
            </div>

            {/* Column Header Bar */}
            <div className="grid grid-cols-[62px_minmax(0,1fr)_88px_76px] gap-2 px-3 py-1.5 bg-[#F4F6FA] border-b border-[#D8E0EE] text-[10px] font-semibold uppercase tracking-[0.06em] text-[#5C6B8A]">
              <span>Code</span>
              <span>Quality / Group</span>
              <span className="text-right">Pack / Unit</span>
              <span className="text-right">Rate</span>
            </div>

            {/* Scrollable VLOOKUP Rows */}
            <div
              ref={listRef}
              className="max-h-64 overflow-y-auto divide-y divide-[#EEF2FA]"
            >
              {rankedMatches.length === 0 ? (
                <div className="px-4 py-6 text-center">
                  <div className="text-xs font-medium text-[#14204A]">
                    No matching item for &ldquo;{query.trim()}&rdquo;
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                    Try searching by 3-char code, quality name, fabric, or group.
                  </div>
                </div>
              ) : (
                rankedMatches.map(({ item, code, displayName }, idx) => {
                  const isSelected = item.id === value;
                  const isHighlighted = idx === highlightIdx;
                  const onHold = isItemBookingOnHold(item);
                  const badge = normalizeItemBadge(item.itemBadge);
                  const plMatch = resolvePricelistRate
                    ? resolvePricelistRate(item.id, displayName)
                    : null;
                  const effectiveRate = plMatch ? plMatch.rate : item.defaultRate;
                  const effectiveUnit = plMatch?.unit || item.unit;
                  const baleSize = getItemBaleSizeForMode(item, transportMode);
                  const metaLine = [item.group, item.fabrics]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      data-vlookup-idx={idx}
                      aria-selected={isSelected}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelect(item.id);
                      }}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      className={`w-full grid grid-cols-[62px_minmax(0,1fr)_88px_76px] gap-2 items-center px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-[#EDF2FA] text-[#14204A]'
                          : isSelected
                          ? 'bg-[#F8FAFD] text-[#14204A]'
                          : 'bg-white text-[#2D3B63] hover:bg-[#F8FAFD]'
                      }`}
                    >
                      {/* Code Column */}
                      <span className="font-mono text-[11px] font-semibold text-[#14204A] tabular-nums truncate flex items-center gap-1">
                        {isSelected && (
                          <Check className="w-3 h-3 text-[#C8102E] shrink-0" />
                        )}
                        <span className="truncate">
                          {code ? renderHighlightedText(code, queryTokens) : '—'}
                        </span>
                      </span>

                      {/* Quality / Group / Badges Column */}
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`truncate ${
                              isSelected || isHighlighted
                                ? 'font-semibold text-[#14204A]'
                                : 'font-medium text-[#14204A]'
                            }`}
                          >
                            {renderHighlightedText(displayName, queryTokens)}
                          </span>
                          {badge && (
                            <span className="shrink-0">
                              <ItemBadge badge={badge} />
                            </span>
                          )}
                          {onHold && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1 py-0.2 rounded-[2px] shrink-0">
                              <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                              Hold
                            </span>
                          )}
                        </span>
                        {metaLine && (
                          <span className="block text-[10px] text-[#5C6B8A] truncate mt-0.5">
                            {renderHighlightedText(metaLine, queryTokens)}
                          </span>
                        )}
                      </span>

                      {/* Pack / Unit Column */}
                      <span className="text-right font-mono tabular-nums text-[10px] text-[#44537A] leading-tight">
                        <span className="block font-medium text-[#14204A]">
                          {effectiveUnit || '—'}
                        </span>
                        <span className="block text-[#8A96B3]">
                          {baleSize > 0 ? `${baleSize}/bale` : 'No bale'}
                        </span>
                      </span>

                      {/* Rate Column */}
                      <span className="text-right font-mono tabular-nums leading-tight">
                        <span className="block text-[11px] font-semibold text-[#14204A]">
                          {formatMoney(effectiveRate || 0, currency)}
                        </span>
                        {plMatch ? (
                          <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#C8102E]">
                            Pricelist
                          </span>
                        ) : (
                          <span className="block text-[9px] text-[#8A96B3]">
                            Catalog
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer Keyboard Hint */}
            <div className="px-3 py-1.5 bg-[#F8FAFD] border-t border-[#E8EEF7] flex items-center justify-between text-[10px] text-[#5C6B8A]">
              <span>Type code, quality, group, or fabric to filter</span>
              <span className="hidden sm:inline font-mono text-[9px] text-[#8A96B3]">
                ↑↓ Navigate · ↵ Pick · Esc Close
              </span>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
