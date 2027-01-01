import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileText, Search, X } from 'lucide-react';
import { PackingSlip } from '../types';

interface PackingSlipQrSearchPickerProps {
  packingSlips: PackingSlip[];
  selectedSlipId: string;
  onSelectSlip: (slip: PackingSlip | null) => void;
}

export const PackingSlipQrSearchPicker: React.FC<
  PackingSlipQrSearchPickerProps
> = ({ packingSlips, selectedSlipId, onSelectSlip }) => {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedSlip = useMemo(
    () =>
      selectedSlipId
        ? packingSlips.find((s) => s.id === selectedSlipId) || null
        : null,
    [packingSlips, selectedSlipId]
  );

  const filteredSlips = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return packingSlips.slice(0, 6);
    return packingSlips
      .filter((s) => {
        const itemsText = s.items.map((i) => i.qualityName).join(' ');
        const hay = [
          s.serialNumber,
          s.partySerialNumber || '',
          s.partyName,
          s.partyCode,
          s.orderNumber,
          s.transport,
          s.bookingStation,
          s.lrNumber,
          itemsText,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8);
  }, [packingSlips, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  // Close search suggestions on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    function onDocClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [dropdownOpen]);

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setDropdownOpen(true);
      setActiveIdx((i) =>
        filteredSlips.length > 0 ? (i + 1) % filteredSlips.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setDropdownOpen(true);
      setActiveIdx((i) =>
        filteredSlips.length > 0
          ? (i - 1 + filteredSlips.length) % filteredSlips.length
          : 0
      );
    } else if (e.key === 'Enter') {
      if (!query.trim() && !dropdownOpen) return;
      e.preventDefault();
      if (filteredSlips[activeIdx]) {
        onSelectSlip(filteredSlips[activeIdx]);
        setQuery('');
        setDropdownOpen(false);
      }
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="space-y-2.5">
      {/* Selected Packing Slip Summary Bar */}
      {selectedSlip ? (
        <div className="p-3 bg-white border border-[#C7DAFA] rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FDF2F4] text-[#C8102E] flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-semibold text-xs text-[#C8102E]">
                  {selectedSlip.serialNumber}
                </span>
                {selectedSlip.partySerialNumber && (
                  <span className="font-mono text-[11px] text-[#5C6B8A]">
                    · {selectedSlip.partySerialNumber}
                  </span>
                )}
                <span className="text-xs font-semibold text-[#14204A] truncate">
                  — {selectedSlip.partyName}
                </span>
              </div>
              <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-x-2">
                {selectedSlip.orderNumber && (
                  <span className="font-mono">SO: {selectedSlip.orderNumber}</span>
                )}
                <span>
                  Qty:{' '}
                  <strong className="font-mono tabular-nums text-[#2D3B63]">
                    {selectedSlip.totalQuantity.toLocaleString('en-IN')}
                  </strong>
                </span>
                {selectedSlip.transport && (
                  <span>Transport: {selectedSlip.transport}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onSelectSlip(null);
                setQuery('');
                setTimeout(() => {
                  inputRef.current?.focus();
                  setDropdownOpen(true);
                }, 20);
              }}
              className="btn-secondary px-2.5 py-1.5 text-[11px]"
              title="Unlink packing slip and search another"
            >
              <X className="w-3.5 h-3.5 text-[#5C6B8A]" />
              <span>Change</span>
            </button>
          </div>
        </div>
      ) : (
        /* Search Input */
        <div className="relative">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Search Packing Slip #, Party Seq #, Party, or Transport..."
              className="arcline-input w-full pl-9 pr-8 py-2.5 text-xs bg-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Search Autocomplete Popover */}
          {dropdownOpen && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#C6D2E6] rounded-xl shadow-xl z-30 overflow-hidden max-h-60 overflow-y-auto">
              {filteredSlips.length === 0 ? (
                <div className="px-4 py-5 text-center text-xs text-[#5C6B8A]">
                  {packingSlips.length === 0
                    ? 'No packing slips created yet. You can still enter Bale details manually below.'
                    : `No packing slips match "${query}".`}
                </div>
              ) : (
                <div className="divide-y divide-[#F1F3F7]">
                  <div className="px-3 py-1.5 bg-[#F8FAFD] text-[10px] font-semibold uppercase tracking-wider text-[#8792A4] flex items-center justify-between">
                    <span>
                      {query.trim()
                        ? `Matching Packing Slips (${filteredSlips.length})`
                        : 'Recent Packing Slips'}
                    </span>
                    <span className="font-normal normal-case">
                      Click or press Enter to auto-fetch
                    </span>
                  </div>
                  {filteredSlips.map((slip, idx) => {
                    const active = idx === activeIdx;
                    const primaryQuality = slip.items[0]?.qualityName || '';
                    return (
                      <button
                        key={slip.id}
                        type="button"
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => {
                          onSelectSlip(slip);
                          setQuery('');
                          setDropdownOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          active ? 'bg-[#FDF2F4]' : 'hover:bg-[#F4F6FA]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-[#C8102E] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-[#C8102E]">
                                {slip.serialNumber}
                              </span>
                              {slip.partySerialNumber && (
                                <span className="font-mono text-[11px] text-[#5C6B8A]">
                                  ({slip.partySerialNumber})
                                </span>
                              )}
                              <span className="text-xs font-medium text-[#14204A] truncate">
                                {slip.partyName}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#5C6B8A] truncate mt-0.5">
                              {primaryQuality || 'Packing Slip'}
                              {slip.items.length > 1
                                ? ` +${slip.items.length - 1}`
                                : ''}
                              {slip.transport ? ` · ${slip.transport}` : ''}
                              {slip.orderNumber ? ` · ${slip.orderNumber}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className="text-[11px] font-medium text-[#14204A]">
                            {slip.totalQuantity.toLocaleString('en-IN')} qty
                          </div>
                          <div className="text-[10px] text-[#8792A4]">
                            {slip.date}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
