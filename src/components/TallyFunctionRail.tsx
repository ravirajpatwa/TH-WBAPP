import React from 'react';
import {
  Calculator,
  Calendar,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Copy,
  FilePlus2,
  Plus,
  Search,
  ShoppingCart,
} from 'lucide-react';

export interface TallyFunctionRailProps {
  expanded: boolean;
  onToggleExpanded: () => void;
  activePeriodLabel: string;
  isPeriodFiltered: boolean;
  calculatorOpen: boolean;
  canCreateSalesOrder: boolean;
  canCreatePurchaseOrder: boolean;
  canCreateMaster: boolean;
  canDuplicateOrder: boolean;
  onOpenPeriodModal: (mode: 'period' | 'fy') => void;
  onOpenGoTo: () => void;
  onNewSalesOrder: () => void;
  onNewPurchaseOrder: () => void;
  onQuickCreateMaster: () => void;
  onDuplicateOrder: () => void;
  onToggleCalculator: () => void;
}

interface RailActionItem {
  id: string;
  keyLabel: string;
  title: string;
  sublabel?: string;
  icon: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export const TallyFunctionRail: React.FC<TallyFunctionRailProps> = ({
  expanded,
  onToggleExpanded,
  activePeriodLabel,
  isPeriodFiltered,
  calculatorOpen,
  canCreateSalesOrder,
  canCreatePurchaseOrder,
  canCreateMaster,
  canDuplicateOrder,
  onOpenPeriodModal,
  onOpenGoTo,
  onNewSalesOrder,
  onNewPurchaseOrder,
  onQuickCreateMaster,
  onDuplicateOrder,
  onToggleCalculator,
}) => {
  const actions: RailActionItem[] = [
    {
      id: 'f2-period',
      keyLabel: 'F2',
      title: 'Period',
      sublabel: isPeriodFiltered ? activePeriodLabel : 'Date Range',
      icon: <Calendar className="w-3.5 h-3.5 shrink-0" />,
      active: isPeriodFiltered,
      onClick: () => onOpenPeriodModal('period'),
    },
    {
      id: 'alt-f2-fy',
      keyLabel: 'Alt+F2',
      title: 'Fin. Year',
      sublabel: 'Switch FY',
      icon: <CalendarRange className="w-3.5 h-3.5 shrink-0" />,
      onClick: () => onOpenPeriodModal('fy'),
    },
    {
      id: 'alt-g',
      keyLabel: 'Alt+G',
      title: 'Go To',
      sublabel: 'Search All',
      icon: <Search className="w-3.5 h-3.5 shrink-0" />,
      onClick: onOpenGoTo,
    },
    {
      id: 'f8-so',
      keyLabel: 'F8',
      title: 'Sales Order',
      sublabel: 'New Voucher',
      icon: <FilePlus2 className="w-3.5 h-3.5 shrink-0" />,
      disabled: !canCreateSalesOrder,
      onClick: onNewSalesOrder,
    },
    {
      id: 'f9-po',
      keyLabel: 'F9',
      title: 'Purchase',
      sublabel: 'New PO',
      icon: <ShoppingCart className="w-3.5 h-3.5 shrink-0" />,
      disabled: !canCreatePurchaseOrder,
      onClick: onNewPurchaseOrder,
    },
    {
      id: 'alt-c',
      keyLabel: 'Alt+C',
      title: 'Create',
      sublabel: 'Item / Party',
      icon: <Plus className="w-3.5 h-3.5 shrink-0" />,
      disabled: !canCreateMaster,
      onClick: onQuickCreateMaster,
    },
    {
      id: 'alt-2',
      keyLabel: 'Alt+2',
      title: 'Duplicate',
      sublabel: canDuplicateOrder ? 'Copy Active SO' : 'Open an SO',
      icon: <Copy className="w-3.5 h-3.5 shrink-0" />,
      disabled: !canDuplicateOrder,
      onClick: onDuplicateOrder,
    },
    {
      id: 'ctrl-n',
      keyLabel: 'Ctrl+N',
      title: 'Calculator',
      sublabel: calculatorOpen ? 'Open' : 'Math Tape',
      icon: <Calculator className="w-3.5 h-3.5 shrink-0" />,
      active: calculatorOpen,
      onClick: onToggleCalculator,
    },
  ];

  if (!expanded) {
    return (
      <div className="app-shell-print-hide hidden xl:flex fixed right-0 top-1/2 -translate-y-1/2 z-30">
        <button
          type="button"
          onClick={onToggleExpanded}
          title="Expand Tally F-Key Function Rail"
          aria-label="Expand Tally Function Keys"
          className="bg-[#14204A] hover:bg-[#1B2A5E] text-white border border-r-0 border-[#243673] rounded-l-xl px-1.5 py-3 shadow-md flex flex-col items-center gap-1.5 cursor-pointer transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-[#FF8A9D]" />
          <span
            className="font-mono text-[10px] font-semibold tracking-widest uppercase"
            style={{ writingMode: 'vertical-rl' }}
          >
            F-Keys
          </span>
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Tally Function Keys"
      className="app-shell-print-hide hidden xl:flex flex-col w-[156px] shrink-0 bg-white border-l border-[#D8E0EE] select-none"
    >
      <div className="px-3 py-2.5 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-1.5">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#14204A]">
          Tally Keys
        </span>
        <button
          type="button"
          onClick={onToggleExpanded}
          title="Collapse Tally F-Key Rail"
          aria-label="Collapse Tally Function Keys"
          className="p-1 rounded-md text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#E8EEF8] transition-colors cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {actions.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            onClick={item.onClick}
            className={`w-full px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              item.active
                ? 'bg-[#14204A] text-white border-[#14204A] shadow-xs'
                : 'bg-white hover:bg-[#F4F7FC] text-[#14204A] border-[#E4EAF4] hover:border-[#B6C5DF]'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span
                className={`font-mono text-[10px] font-semibold tracking-tight ${
                  item.active ? 'text-[#FF8A9D]' : 'text-[#C8102E]'
                }`}
              >
                {item.keyLabel}
              </span>
              <span className={item.active ? 'text-white/80' : 'text-[#5C6B8A]'}>
                {item.icon}
              </span>
            </div>
            <div className="text-xs font-semibold truncate mt-0.5 leading-tight">
              {item.title}
            </div>
            {item.sublabel && (
              <div
                className={`text-[10px] truncate mt-0.5 ${
                  item.active ? 'text-slate-300' : 'text-[#5C6B8A]'
                }`}
              >
                {item.sublabel}
              </div>
            )}
          </button>
        ))}
      </div>

      <div className="px-3 py-2 border-t border-[#D8E0EE] bg-[#F8FAFD] text-[10px] text-[#5C6B8A] font-mono">
        Esc closes modals
      </div>
    </aside>
  );
};
