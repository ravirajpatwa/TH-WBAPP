import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Download,
  Eye,
  FileDown,
  MessageCircle,
  Printer,
  Receipt,
  Share2,
} from 'lucide-react';

export type VoucherQuickAction =
  | 'preview'
  | 'print'
  | 'thermal'
  | 'pdf'
  | 'share'
  | 'copy'
  | 'whatsapp';

interface VoucherActionButtonProps {
  onAction: (action: VoucherQuickAction) => void;
  label?: string;
  title?: string;
  variant?: 'primary' | 'secondary' | 'icon';
  menuAlign?: 'left' | 'right';
  menuDirection?: 'down' | 'up';
  showWhatsApp?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Multipurpose Print · Share · Download split/dropdown button for all vouchers.
 * - Primary click opens the Printer-Friendly Voucher Preview Studio.
 * - Dropdown exposes instant 1-click Print, Download PDF, Share, and Copy actions.
 */
export const VoucherActionButton: React.FC<VoucherActionButtonProps> = ({
  onAction,
  label = 'Print / Share',
  title = 'Print, Share, or Download Voucher',
  variant = 'secondary',
  menuAlign = 'right',
  menuDirection = 'down',
  showWhatsApp = false,
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  function run(action: VoucherQuickAction) {
    setOpen(false);
    onAction(action);
  }

  const menuAlignClass = menuAlign === 'left' ? 'left-0' : 'right-0';
  const menuPosClass =
    menuDirection === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5';

  if (variant === 'icon') {
    return (
      <div
        ref={rootRef}
        className={`relative inline-flex items-center ${className}`}
      >
        <div className="inline-flex items-center rounded-[3px] border border-[#1B2A5E]/15 bg-white overflow-hidden">
          <button
            type="button"
            disabled={disabled}
            onClick={() => run('preview')}
            title={title}
            className="p-1.5 text-[#44537A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5 text-[#C8102E]" />
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((prev) => !prev)}
            aria-label="More voucher actions (Print, Download PDF, Share)"
            aria-expanded={open}
            title="Print, Download PDF, or Share"
            className="px-1 py-1.5 border-l border-[#1B2A5E]/10 text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer disabled:opacity-40"
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>

        {open && (
          <div
            role="menu"
            className={`absolute ${menuAlignClass} ${menuPosClass} z-50 w-52 bg-white border border-[#1B2A5E]/15 rounded-[4px] shadow-lg py-1 text-left`}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => run('preview')}
              className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
              <span>Preview &amp; Print Studio</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => run('print')}
              className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-[#14204A] shrink-0" />
              <span>Print Now (A4 / A5)</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => run('thermal')}
              className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#FDF2F4] flex items-center gap-2.5 cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
              <span className="font-medium">Print via Thermal Printer</span>
            </button>
            <div className="my-1 border-t border-[#D8E0EE]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => run('pdf')}
              className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
              <span>Download PDF (.pdf)</span>
            </button>
            {showWhatsApp && (
              <button
                type="button"
                role="menuitem"
                onClick={() => run('whatsapp')}
                className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-emerald-50/70 flex items-center gap-2.5 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="font-medium text-emerald-900">Send on WhatsApp</span>
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => run('share')}
              className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Share Voucher</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => run('copy')}
              className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
              <span>Copy Summary Text</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const isPrimary = variant === 'primary';

  return (
    <div
      ref={rootRef}
      className={`relative inline-flex items-stretch ${className}`}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => run('preview')}
        title={title}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 rounded-l-[3px] border transition-colors cursor-pointer disabled:opacity-45 ${
          isPrimary
            ? 'bg-[#1B2A5E] text-white border-[#1B2A5E] hover:bg-[#243673]'
            : 'bg-white text-[#14204A] border-[#1B2A5E]/18 hover:bg-[#EDF1F8]'
        }`}
      >
        <Printer className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open multipurpose Print, Share, and Download menu"
        aria-expanded={open}
        title="Print, Download PDF, or Share options"
        className={`inline-flex items-center justify-center px-2 py-1.5 text-xs rounded-r-[3px] border-y border-r transition-colors cursor-pointer disabled:opacity-45 ${
          isPrimary
            ? 'bg-[#1B2A5E] text-white/90 border-[#1B2A5E] border-l border-l-white/20 hover:bg-[#243673]'
            : 'bg-white text-[#44537A] border-[#1B2A5E]/18 hover:bg-[#EDF1F8] hover:text-[#14204A]'
        }`}
      >
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${menuAlignClass} ${menuPosClass} z-50 w-56 bg-white border border-[#1B2A5E]/15 rounded-[4px] shadow-lg py-1 text-left`}
        >
          <div className="px-3 py-1.5 border-b border-[#D8E0EE] text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
            Multipurpose Voucher Actions
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => run('preview')}
            className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
            <div className="min-w-0">
              <div className="font-medium">Preview Studio</div>
              <div className="text-[10px] text-[#5C6B8A]">
                Paper size, Ink-Saver &amp; live sheet
              </div>
            </div>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => run('print')}
            className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#14204A] shrink-0" />
            <div className="min-w-0">
              <div className="font-medium">Print Voucher</div>
              <div className="text-[10px] text-[#5C6B8A]">
                Printer-friendly monochrome A4
              </div>
            </div>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => run('thermal')}
            className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#FDF2F4] flex items-center gap-2.5 cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
            <div className="min-w-0">
              <div className="font-medium">Print via Thermal Printer</div>
              <div className="text-[10px] text-[#5C6B8A]">
                80mm / 58mm roll &amp; USB ESC/POS
              </div>
            </div>
          </button>
          <div className="my-1 border-t border-[#D8E0EE]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => run('pdf')}
            className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
            <div className="min-w-0">
              <div className="font-medium">Download PDF (.pdf)</div>
              <div className="text-[10px] text-[#5C6B8A]">
                Crisp vector voucher file
              </div>
            </div>
          </button>
          {showWhatsApp && (
            <button
              type="button"
              role="menuitem"
              onClick={() => run('whatsapp')}
              className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-emerald-50/70 flex items-center gap-2.5 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium text-emerald-900">Send on WhatsApp</div>
                <div className="text-[10px] text-[#5C6B8A]">
                  Automated Cloud API + PDF
                </div>
              </div>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => run('share')}
            className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium">Share Voucher</div>
              <div className="text-[10px] text-[#5C6B8A]">
                PDF file share or summary
              </div>
            </div>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => run('copy')}
            className="w-full px-3 py-2 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#5C6B8A] shrink-0" />
            <div className="min-w-0">
              <div className="font-medium">Copy Summary Text</div>
              <div className="text-[10px] text-[#5C6B8A]">
                Formatted for WhatsApp / Email
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
};
