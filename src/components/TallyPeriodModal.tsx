import React, { useEffect, useState } from 'react';
import { Calendar, CalendarRange, RotateCcw, X } from 'lucide-react';
import {
  buildPeriodFromPreset,
  formatIndianFyLabel,
  getIndianFyYear,
  TallyPeriodPreset,
  TallyPeriodState,
} from '../utils/tallyEngine';

interface TallyPeriodModalProps {
  open: boolean;
  initialFocus: 'period' | 'fy';
  currentPeriod: TallyPeriodState;
  onApply: (next: TallyPeriodState) => void;
  onClose: () => void;
}

export const TallyPeriodModal: React.FC<TallyPeriodModalProps> = ({
  open,
  initialFocus,
  currentPeriod,
  onApply,
  onClose,
}) => {
  const [fromDate, setFromDate] = useState(currentPeriod.fromDate);
  const [toDate, setToDate] = useState(currentPeriod.toDate);

  useEffect(() => {
    if (!open) return;
    setFromDate(currentPeriod.fromDate);
    setToDate(currentPeriod.toDate);
  }, [open, currentPeriod]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const fyStart = getIndianFyYear();

  const fyChoices: Array<{ preset: TallyPeriodPreset; label: string; sub: string }> = [
    {
      preset: 'FY_PREV',
      label: formatIndianFyLabel(fyStart - 1),
      sub: `01 Apr ${fyStart - 1} – 31 Mar ${fyStart}`,
    },
    {
      preset: 'FY_CURRENT',
      label: formatIndianFyLabel(fyStart),
      sub: `01 Apr ${fyStart} – 31 Mar ${fyStart + 1}`,
    },
    {
      preset: 'FY_NEXT',
      label: formatIndianFyLabel(fyStart + 1),
      sub: `01 Apr ${fyStart + 1} – 31 Mar ${fyStart + 2}`,
    },
    {
      preset: 'ALL',
      label: 'All Financial Years',
      sub: 'No date boundary',
    },
  ];

  const quickPresets: Array<{ preset: TallyPeriodPreset; label: string }> = [
    { preset: 'TODAY', label: 'Today' },
    { preset: 'THIS_MONTH', label: 'This Month' },
    { preset: 'THIS_QUARTER', label: 'This Quarter' },
    { preset: 'ALL', label: 'All Periods' },
  ];

  const handleSelectPreset = (preset: TallyPeriodPreset) => {
    onApply(buildPeriodFromPreset(preset));
    onClose();
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromDate && !toDate) {
      onApply(buildPeriodFromPreset('ALL'));
      onClose();
      return;
    }
    onApply(buildPeriodFromPreset('CUSTOM', fromDate, toDate));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Change Accounting Period or Financial Year"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-[#D8E0EE] rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {initialFocus === 'fy' ? (
              <CalendarRange className="w-4 h-4 text-[#C8102E] shrink-0" />
            ) : (
              <Calendar className="w-4 h-4 text-[#14204A] shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#14204A] truncate">
                {initialFocus === 'fy'
                  ? 'Switch Financial Year (Alt+F2)'
                  : 'Change Active Period (F2)'}
              </h2>
              <p className="text-[11px] text-[#5C6B8A]">
                Filters Dashboard KPIs, Sales Orders, Daybook &amp; Reports globally
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close period dialog"
            className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Indian Financial Year Selector */}
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#5C6B8A]">
              Financial Year (April – March)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {fyChoices.map((choice) => {
                const isActive = currentPeriod.preset === choice.preset;
                return (
                  <button
                    key={choice.preset}
                    type="button"
                    onClick={() => handleSelectPreset(choice.preset)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#14204A] text-white border-[#14204A]'
                        : 'bg-white hover:bg-[#F4F7FC] text-[#14204A] border-[#D8E0EE]'
                    }`}
                  >
                    <div className="text-xs font-semibold font-mono">
                      {choice.label}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        isActive ? 'text-slate-300' : 'text-[#5C6B8A]'
                      }`}
                    >
                      {choice.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Accounting Periods */}
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#5C6B8A]">
              Quick Period Presets
            </div>
            <div className="grid grid-cols-4 gap-2">
              {quickPresets.map((item) => {
                const active = currentPeriod.preset === item.preset;
                return (
                  <button
                    key={item.preset}
                    type="button"
                    onClick={() => handleSelectPreset(item.preset)}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#C8102E] text-white border-[#C8102E]'
                        : 'bg-white hover:bg-[#F4F7FC] text-[#14204A] border-[#D8E0EE]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom From / To Period */}
          <form onSubmit={handleApplyCustom} className="space-y-3 pt-3 border-t border-[#ECEEF2]">
            <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#5C6B8A]">
              Custom Date Period
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#2D3B63]">From Date</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="arcline-input w-full px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#2D3B63]">To Date</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="arcline-input w-full px-3 py-2 text-xs font-mono"
                />
              </label>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleSelectPreset('ALL')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset to All Periods
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary px-3.5 py-2 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary px-4 py-2 text-xs">
                  Apply Period
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
