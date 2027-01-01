import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { buildPartyGroupDirectory, Party } from '../types';

interface PartyGroupFieldsProps {
  groupValue: string;
  subGroupValue: string;
  onChangeGroup: (next: string) => void;
  onChangeSubGroup: (next: string) => void;
  parties: Array<Pick<Party, 'partyGroup' | 'partySubGroup'>>;
  disabled?: boolean;
  compact?: boolean;
  idPrefix?: string;
}

interface CreatableComboProps {
  id?: string;
  label?: string;
  ariaLabel: string;
  value: string;
  onChange: (next: string) => void;
  options: string[];
  secondaryOptions?: string[];
  placeholder: string;
  disabled?: boolean;
  compact?: boolean;
  createHintLabel: string;
}

const CreatableCombo: React.FC<CreatableComboProps> = ({
  id,
  label,
  ariaLabel,
  value,
  onChange,
  options,
  secondaryOptions = [],
  placeholder,
  disabled = false,
  compact = false,
  createHintLabel,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const query = value.trim().toLowerCase();

  const filteredPrimary = useMemo(() => {
    if (!query) return options;
    return options.filter((opt) => opt.toLowerCase().includes(query));
  }, [options, query]);

  const filteredSecondary = useMemo(() => {
    const primarySet = new Set(options.map((o) => o.toLowerCase()));
    const deduped = secondaryOptions.filter((o) => !primarySet.has(o.toLowerCase()));
    if (!query) return deduped;
    return deduped.filter((opt) => opt.toLowerCase().includes(query));
  }, [options, secondaryOptions, query]);

  const hasExactMatch = useMemo(() => {
    if (!query) return true;
    return (
      options.some((o) => o.toLowerCase() === query) ||
      secondaryOptions.some((o) => o.toLowerCase() === query)
    );
  }, [options, secondaryOptions, query]);

  const hasDropdownItems =
    filteredPrimary.length > 0 ||
    filteredSecondary.length > 0 ||
    (Boolean(query) && !hasExactMatch);

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label
          htmlFor={id}
          className={
            compact
              ? 'block text-[11px] font-medium text-slate-600 mb-0.5'
              : 'block font-medium text-slate-700 mb-1'
          }
        >
          {label}{' '}
          <span className="text-[11px] font-normal text-slate-400">(Optional)</span>
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          type="text"
          maxLength={80}
          disabled={disabled}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            } else if (e.key === 'Enter' && open) {
              e.preventDefault();
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
          autoComplete="off"
          className={
            compact
              ? 'w-full pl-2.5 pr-12 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#C8102E] disabled:bg-slate-50 disabled:text-slate-400'
              : 'w-full pl-3 pr-14 py-2 border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#14204A] disabled:bg-slate-50 disabled:text-slate-400'
          }
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              aria-label={`Clear ${ariaLabel}`}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((v) => !v)}
            aria-label={`Toggle ${ariaLabel} options`}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-[#D8E0EE] rounded-md shadow-lg z-40 py-1 text-xs">
          {!hasDropdownItems ? (
            <div className="px-3 py-2 text-[11px] text-slate-500">
              Type any name to create a new {createHintLabel}.
            </div>
          ) : (
            <>
              {filteredPrimary.map((opt) => {
                const selected = opt.toLowerCase() === query;
                return (
                  <button
                    key={opt}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChange(opt);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                      selected
                        ? 'bg-[#EDF1F8] text-[#14204A] font-semibold'
                        : 'text-slate-700 hover:bg-[#F4F6FA]'
                    }`}
                  >
                    <span className="truncate">{opt}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#14204A] shrink-0" />}
                  </button>
                );
              })}

              {filteredSecondary.length > 0 && (
                <>
                  {filteredPrimary.length > 0 && (
                    <div className="my-1 border-t border-slate-100" />
                  )}
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Other existing sub groups
                  </div>
                  {filteredSecondary.map((opt) => {
                    const selected = opt.toLowerCase() === query;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onChange(opt);
                          setOpen(false);
                        }}
                        className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                          selected
                            ? 'bg-[#EDF1F8] text-[#14204A] font-semibold'
                            : 'text-slate-700 hover:bg-[#F4F6FA]'
                        }`}
                      >
                        <span className="truncate">{opt}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-[#14204A] shrink-0" />}
                      </button>
                    );
                  })}
                </>
              )}

              {Boolean(query) && !hasExactMatch && (
                <>
                  {(filteredPrimary.length > 0 || filteredSecondary.length > 0) && (
                    <div className="my-1 border-t border-slate-100" />
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChange(value.trim());
                      setOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[#14204A] hover:bg-[#EDF1F8] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                    <span className="truncate">
                      Create &ldquo;{value.trim()}&rdquo;
                    </span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

export const PartyGroupFields: React.FC<PartyGroupFieldsProps> = ({
  groupValue,
  subGroupValue,
  onChangeGroup,
  onChangeSubGroup,
  parties,
  disabled = false,
  compact = false,
  idPrefix = 'party',
}) => {
  const directory = useMemo(() => buildPartyGroupDirectory(parties), [parties]);

  const groupKey = groupValue.trim().toLowerCase();
  const matchedSubGroups = groupKey ? directory.subGroupsByGroup[groupKey] || [] : [];

  return (
    <>
      <CreatableCombo
        id={`${idPrefix}-group`}
        label={compact ? undefined : 'Group'}
        ariaLabel="Party Group"
        value={groupValue}
        onChange={onChangeGroup}
        options={directory.groups}
        placeholder={compact ? 'Group (optional — type or pick)' : 'Type or pick Group...'}
        disabled={disabled}
        compact={compact}
        createHintLabel="group"
      />
      <CreatableCombo
        id={`${idPrefix}-subgroup`}
        label={compact ? undefined : 'Sub Group'}
        ariaLabel="Party Sub Group"
        value={subGroupValue}
        onChange={onChangeSubGroup}
        options={matchedSubGroups.length > 0 ? matchedSubGroups : directory.allSubGroups}
        secondaryOptions={matchedSubGroups.length > 0 ? directory.allSubGroups : []}
        placeholder={
          compact ? 'Sub Group (optional — type or pick)' : 'Type or pick Sub Group...'
        }
        disabled={disabled}
        compact={compact}
        createHintLabel="sub group"
      />
    </>
  );
};
