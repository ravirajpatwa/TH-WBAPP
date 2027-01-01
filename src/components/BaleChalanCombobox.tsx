import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import {
  BaleMovement,
  DispatchReferenceInput,
  DispatchReferenceType,
  PackingSlip,
} from '../types';

export interface BaleChalanOption {
  key: string;
  value: string;
  refType: DispatchReferenceType;
  refId: string;
  group: 0 | 1 | 2;
  meta: string;
  partyName: string;
  sortDate: string;
  searchBlob: string;
}

interface BaleChalanComboboxProps {
  value: string;
  onChange: (next: DispatchReferenceInput) => void;
  baleMovements: BaleMovement[];
  packingSlips: PackingSlip[];
  orderId?: string;
  partyId?: string;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  compact?: boolean;
  className?: string;
}

const GROUP_LABELS: Record<0 | 1 | 2, string> = {
  0: 'This Order',
  1: 'Same Party',
  2: 'Other Recent Bales & Slips',
};

export const BaleChalanCombobox: React.FC<BaleChalanComboboxProps> = ({
  value,
  onChange,
  baleMovements,
  packingSlips,
  orderId,
  partyId,
  disabled = false,
  placeholder = 'Bale / Chalan #',
  ariaLabel = 'Bale No. or Chalan No. (optional)',
  compact = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const allOptions = useMemo<BaleChalanOption[]>(() => {
    const byValue = new Map<string, BaleChalanOption>();

    const upsert = (candidate: BaleChalanOption) => {
      const k = candidate.value.toLowerCase();
      const existing = byValue.get(k);
      if (
        !existing ||
        candidate.group < existing.group ||
        (candidate.group === existing.group &&
          candidate.sortDate > existing.sortDate)
      ) {
        byValue.set(k, candidate);
      }
    };

    for (const b of baleMovements) {
      const baleNo = (b.baleNumber || '').trim();
      if (!baleNo) continue;
      const group: 0 | 1 | 2 =
        orderId && b.orderId === orderId
          ? 0
          : partyId && b.partyId === partyId
            ? 1
            : 2;
      const metaParts = ['Bale', b.status];
      if (b.packingSlipNumber) metaParts.push(b.packingSlipNumber);
      if (b.movementDate) metaParts.push(b.movementDate);
      upsert({
        key: `bale-${b.id}`,
        value: baleNo,
        refType: 'bale',
        refId: b.id,
        group,
        meta: metaParts.filter(Boolean).join(' · '),
        partyName: b.partyName || '',
        sortDate: b.movementDate || '',
        searchBlob: [
          baleNo,
          b.packingSlipNumber,
          b.partyName,
          b.orderNumber,
          b.lrNumber,
          b.invoiceNumber,
          b.status,
          'bale',
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      });
    }

    for (const s of packingSlips) {
      const group: 0 | 1 | 2 =
        orderId && s.orderId === orderId
          ? 0
          : partyId && s.partyId === partyId
            ? 1
            : 2;

      const slipNo = (s.serialNumber || '').trim();
      if (slipNo) {
        const metaParts = ['Packing Slip'];
        if (s.partySerialNumber) metaParts.push(`Chalan ${s.partySerialNumber}`);
        if (s.date) metaParts.push(s.date);
        upsert({
          key: `slip-${s.id}`,
          value: slipNo,
          refType: 'packing_slip',
          refId: s.id,
          group,
          meta: metaParts.join(' · '),
          partyName: s.partyName || '',
          sortDate: s.date || '',
          searchBlob: [
            slipNo,
            s.partySerialNumber,
            s.partyName,
            s.orderNumber,
            s.lrNumber,
            'packing slip chalan',
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase(),
        });
      }

      const partyChalan = (s.partySerialNumber || '').trim();
      if (partyChalan && partyChalan.toLowerCase() !== slipNo.toLowerCase()) {
        const metaParts = ['Party Chalan'];
        if (slipNo) metaParts.push(slipNo);
        if (s.date) metaParts.push(s.date);
        upsert({
          key: `chalan-${s.id}`,
          value: partyChalan,
          refType: 'packing_slip',
          refId: s.id,
          group,
          meta: metaParts.join(' · '),
          partyName: s.partyName || '',
          sortDate: s.date || '',
          searchBlob: [
            partyChalan,
            slipNo,
            s.partyName,
            s.orderNumber,
            s.lrNumber,
            'party chalan slip',
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase(),
        });
      }
    }

    return Array.from(byValue.values()).sort((a, b) => {
      if (a.group !== b.group) return a.group - b.group;
      if (a.sortDate !== b.sortDate) return b.sortDate.localeCompare(a.sortDate);
      return b.value.localeCompare(a.value, undefined, { numeric: true });
    });
  }, [baleMovements, packingSlips, orderId, partyId]);

  const query = filterMode ? value.trim().toLowerCase() : '';

  const filteredOptions = useMemo(() => {
    const list = query
      ? allOptions.filter((opt) => opt.searchBlob.includes(query))
      : allOptions;
    return list.slice(0, 40);
  }, [allOptions, query]);

  const trimmedValue = value.trim();
  const hasExactMatch = useMemo(
    () =>
      trimmedValue !== '' &&
      allOptions.some(
        (opt) => opt.value.toLowerCase() === trimmedValue.toLowerCase()
      ),
    [allOptions, trimmedValue]
  );

  const groupedSections = useMemo(() => {
    const sections: Array<{ group: 0 | 1 | 2; items: BaleChalanOption[] }> = [];
    for (const group of [0, 1, 2] as const) {
      const items = filteredOptions.filter((opt) => opt.group === group);
      if (items.length > 0) {
        sections.push({ group, items });
      }
    }
    return sections;
  }, [filteredOptions]);

  const flatSelectable = useMemo<
    Array<
      | { kind: 'option'; option: BaleChalanOption }
      | { kind: 'custom'; value: string }
    >
  >(() => {
    const items: Array<
      | { kind: 'option'; option: BaleChalanOption }
      | { kind: 'custom'; value: string }
    > = [];
    for (const sec of groupedSections) {
      for (const option of sec.items) {
        items.push({ kind: 'option', option });
      }
    }
    if (trimmedValue && !hasExactMatch) {
      items.push({ kind: 'custom', value: trimmedValue });
    }
    return items;
  }, [groupedSections, trimmedValue, hasExactMatch]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query, open]);

  const updateMenuPosition = () => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const desiredWidth = Math.min(
      Math.max(rect.width, 280),
      Math.max(240, viewportW - 24)
    );
    let left = rect.left;
    if (left + desiredWidth > viewportW - 12) {
      left = Math.max(12, viewportW - 12 - desiredWidth);
    }
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const preferredMaxH = 280;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      140,
      Math.min(preferredMaxH, openUpward ? spaceAbove : spaceBelow)
    );
    const top = openUpward
      ? Math.max(12, rect.top - Math.min(preferredMaxH, maxHeight) - 4)
      : rect.bottom + 4;

    setMenuStyle({
      top,
      left,
      width: desiredWidth,
      maxHeight,
    });
  };

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setFilterMode(false);
    }

    function handleReposition(e: Event) {
      // Ignore scrolling inside the dropdown menu itself
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updateMenuPosition();
    }

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  function selectOption(opt: BaleChalanOption) {
    onChange({
      value: opt.value,
      refType: opt.refType,
      refId: opt.refId,
    });
    setOpen(false);
    setFilterMode(false);
  }

  function selectCustom(customVal: string) {
    onChange({
      value: customVal.trim(),
      refType: 'custom',
    });
    setOpen(false);
    setFilterMode(false);
  }

  function handleInputChange(raw: string) {
    const trimmed = raw.trim();
    const exact = trimmed
      ? allOptions.find((o) => o.value.toLowerCase() === trimmed.toLowerCase())
      : undefined;
    onChange(
      exact
        ? { value: raw, refType: exact.refType, refId: exact.refId }
        : { value: raw, refType: trimmed ? 'custom' : undefined }
    );
    setFilterMode(true);
    if (!open) setOpen(true);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        flatSelectable.length > 0 ? (prev + 1) % flatSelectable.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        flatSelectable.length > 0
          ? (prev - 1 + flatSelectable.length) % flatSelectable.length
          : 0
      );
    } else if (e.key === 'Enter') {
      if (flatSelectable.length > 0 && highlightedIndex < flatSelectable.length) {
        e.preventDefault();
        const picked = flatSelectable[highlightedIndex];
        if (picked.kind === 'option') {
          selectOption(picked.option);
        } else {
          selectCustom(picked.value);
        }
      } else {
        setOpen(false);
        setFilterMode(false);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setFilterMode(false);
    }
  }

  let runningIndex = -1;

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center ${className}`}
    >
      <input
        ref={inputRef}
        type="text"
        disabled={disabled}
        value={value}
        onFocus={() => {
          if (!disabled) {
            setOpen(true);
            setFilterMode(false);
          }
        }}
        onChange={(e) => handleInputChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        className={`arcline-input w-full bg-white text-xs font-mono tabular-nums text-[#14204A] placeholder:font-sans placeholder:text-[#9A948C] disabled:opacity-60 ${
          compact
            ? 'py-1 pl-2 pr-11'
            : 'min-h-[40px] sm:min-h-[34px] py-1.5 pl-2.5 pr-12'
        }`}
      />

      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
        {value.trim() !== '' && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              onChange({ value: '' });
              setFilterMode(false);
              inputRef.current?.focus();
            }}
            aria-label="Clear Bale or Chalan number"
            title="Clear reference"
            className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            setOpen((prev) => {
              const next = !prev;
              if (next) {
                setFilterMode(false);
                inputRef.current?.focus();
              }
              return next;
            });
          }}
          aria-label="Toggle Bale and Chalan suggestions"
          className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer disabled:opacity-40"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {open &&
        menuStyle &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: 'fixed',
              top: menuStyle.top,
              left: menuStyle.left,
              width: menuStyle.width,
              maxHeight: menuStyle.maxHeight,
              zIndex: 9999,
            }}
            className="overflow-y-auto bg-white border border-[#1B2A5E]/15 rounded-[4px] shadow-xl py-1 text-left"
          >
            <div className="px-3 py-1.5 border-b border-[#E8EEF7] flex items-center justify-between text-[10px] font-medium text-[#5C6B8A]">
              <span>Select Bale No. / Chalan No.</span>
              <span className="font-mono tabular-nums">
                {allOptions.length} saved
              </span>
            </div>

            {groupedSections.length === 0 && !trimmedValue && (
              <div className="px-3 py-4 text-xs text-[#5C6B8A] text-center">
                No Bales or Packing Slips found yet. Type any custom Bale or
                Chalan number directly.
              </div>
            )}

            {groupedSections.map((section) => (
              <div key={section.group}>
                <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#9A948C] bg-[#FAF9F7] border-y border-[#F2EFE9] first:border-t-0">
                  {GROUP_LABELS[section.group]}
                </div>
                {section.items.map((opt) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const isActive = idx === highlightedIndex;
                  const isSelected =
                    trimmedValue.toLowerCase() === opt.value.toLowerCase();

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectOption(opt);
                      }}
                      className={`w-full px-3 py-2 text-left flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                        isActive ? 'bg-[#F8F4EE]' : 'hover:bg-[#F4F6FA]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono tabular-nums font-semibold text-[#14204A] truncate">
                          {opt.value}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] truncate">
                          {opt.meta}
                          {section.group === 2 && opt.partyName
                            ? ` · ${opt.partyName}`
                            : ''}
                        </div>
                      </div>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#C8102E] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}

            {trimmedValue !== '' && !hasExactMatch && (() => {
              runningIndex += 1;
              const idx = runningIndex;
              const isActive = idx === highlightedIndex;
              return (
                <div className="border-t border-[#E8EEF7] mt-1 pt-1">
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectCustom(trimmedValue);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center gap-2 text-xs transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#F8F4EE] text-[#14204A]'
                        : 'text-[#2D3B63] hover:bg-[#F4F6FA]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                    <span className="truncate">
                      Use custom ref:{' '}
                      <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                        {trimmedValue}
                      </span>
                    </span>
                  </button>
                </div>
              );
            })()}
          </div>,
          document.body
        )}
    </div>
  );
};
