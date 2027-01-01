import React, { useEffect, useRef, useState } from 'react';
import { Calculator, Check, Copy, CornerDownLeft, Trash2, X } from 'lucide-react';
import { evaluateTallyExpression } from '../utils/tallyEngine';

interface CalcHistoryEntry {
  id: string;
  expr: string;
  result: number;
}

interface TallyCalculatorBarProps {
  open: boolean;
  onClose: () => void;
}

export const TallyCalculatorBar: React.FC<TallyCalculatorBarProps> = ({
  open,
  onClose,
}) => {
  const [expr, setExpr] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<number | null>(null);
  const [history, setHistory] = useState<CalcHistoryEntry[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  const copyValue = async (val: number, tag: string) => {
    try {
      await navigator.clipboard.writeText(String(val));
      setCopiedId(tag);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === tag ? null : prev));
      }, 1400);
    } catch {
      // clipboard blocked in sandbox
    }
  };

  const handleEvaluate = () => {
    const clean = expr.trim();
    if (!clean) return;
    const evalRes = evaluateTallyExpression(clean);
    if (!evalRes.ok) {
      setError(evalRes.error);
      return;
    }
    setError(null);
    setLastResult(evalRes.value);
    const entry: CalcHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      expr: clean,
      result: evalRes.value,
    };
    setHistory((prev) => [entry, ...prev].slice(0, 12));
    setHistoryCursor(-1);
    setExpr(String(evalRes.value));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleEvaluate();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowUp' && history.length > 0) {
      e.preventDefault();
      const nextIdx = Math.min(history.length - 1, historyCursor + 1);
      setHistoryCursor(nextIdx);
      setExpr(history[nextIdx].expr);
      setError(null);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyCursor <= 0) {
        setHistoryCursor(-1);
        setExpr('');
      } else {
        const nextIdx = historyCursor - 1;
        setHistoryCursor(nextIdx);
        setExpr(history[nextIdx].expr);
      }
      setError(null);
    }
  };

  return (
    <div
      role="region"
      aria-label="Tally Expression Calculator"
      className="app-shell-print-hide fixed bottom-0 inset-x-0 z-40 bg-[#14204A] text-white border-t-2 border-[#C8102E] shadow-2xl"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-col gap-2">
        {/* Main Input Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 shrink-0">
            <Calculator className="w-4 h-4 text-[#FF8A9D]" />
            <span className="font-mono text-xs font-semibold tracking-wide uppercase">
              Calculator
            </span>
            <span className="font-mono text-[10px] text-slate-400 hidden sm:inline">
              Ctrl+N · supports +5% / -10%
            </span>
          </div>

          <div className="flex-1 min-w-[220px] flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={expr}
              onChange={(e) => {
                setExpr(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={handleKeyDown}
              placeholder="e.g. 240 * 185 + 5%  (Enter to calculate, ↑↓ history)"
              className="w-full bg-[#0E1738] border border-[#2C4182] focus:border-[#FF8A9D] rounded-lg px-3 py-1.5 text-xs font-mono text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleEvaluate}
              className="px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A51931] text-white text-xs font-mono font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              Eval
            </button>
          </div>

          {lastResult !== null && (
            <div className="flex items-center gap-2 shrink-0 bg-[#1B2A5E] border border-[#2C4182] rounded-lg px-3 py-1">
              <span className="text-[11px] text-slate-300">=</span>
              <span className="font-mono tabular-nums text-sm font-semibold text-white">
                {lastResult.toLocaleString('en-IN', { maximumFractionDigits: 4 })}
              </span>
              <button
                type="button"
                onClick={() => copyValue(lastResult, 'latest')}
                title="Copy result to clipboard"
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                {copiedId === 'latest' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}

          {error && (
            <span className="text-xs text-[#FF8A9D] font-medium shrink-0">
              {error}
            </span>
          )}

          <div className="flex items-center gap-1 shrink-0 ml-auto">
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setHistory([]);
                  setLastResult(null);
                  setExpr('');
                  setError(null);
                }}
                title="Clear calculator tape"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Close calculator (Esc or Ctrl+N)"
              aria-label="Close calculator"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Tape Row */}
        {history.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-[11px] font-mono tabular-nums">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 shrink-0">
              Tape:
            </span>
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setExpr(String(item.result));
                  copyValue(item.result, item.id);
                }}
                title="Click to copy & insert into expression"
                className="px-2 py-0.5 rounded bg-white/8 hover:bg-white/15 border border-white/10 text-slate-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <span className="text-slate-400">{item.expr} = </span>
                <span className="font-semibold text-white">
                  {item.result.toLocaleString('en-IN', { maximumFractionDigits: 4 })}
                </span>
                {copiedId === item.id && (
                  <span className="ml-1 text-emerald-400">✓</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
