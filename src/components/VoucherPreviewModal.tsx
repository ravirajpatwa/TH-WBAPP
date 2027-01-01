import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronDown,
  Copy,
  Download,
  EyeOff,
  FileCode2,
  FileDown,
  Lock,
  Mail,
  MessageCircle,
  Printer,
  Receipt,
  Share2,
  Usb,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  MyDayReminderDraft,
  PackingSlipCopyMode,
  UserRole,
} from '../types';
import {
  ActiveVoucherPayload,
  buildEmailShareUrl,
  buildVoucherShareText,
  buildWhatsAppShareUrl,
  downloadVoucherHtml,
  downloadVoucherPdf,
  getVoucherMeta,
  shareVoucherSmart,
  VoucherPaperFormat,
  VoucherPrintOptions,
} from '../services/voucherExportService';
import { PrintableAuditPack } from './PrintableAuditPack';
import { PrintableBalanceStatement } from './PrintableBalanceStatement';
import { PrintableDaybookReport } from './PrintableDaybookReport';
import { PrintablePackingSlip } from './PrintablePackingSlip';
import { PrintablePricelist } from './PrintablePricelist';
import { PrintablePurchaseChalan } from './PrintablePurchaseChalan';
import { PrintablePurchaseOrder } from './PrintablePurchaseOrder';
import { PrintableSalesOrder } from './PrintableSalesOrder';
import { PrintableThermalVoucher } from './PrintableThermalVoucher';
import { PrintableWaitingList } from './PrintableWaitingList';
import { VoucherQuickAction } from './VoucherActionButton';
import { isCommercialWhatsAppVoucher } from '../services/whatsappCloudService';
import {
  downloadThermalEscPosFile,
  isWebSerialSupported,
  loadPreferredThermalWidth,
  printDirectViaWebSerial,
  savePreferredThermalWidth,
  ThermalWidthMm,
} from '../services/thermalPrinterService';
import {
  loadHidePricesPreference,
  resolveEffectiveHidePrices,
  saveHidePricesPreference,
  subscribeHidePricesPreference,
} from '../utils/reportPriceVisibility';

interface VoucherPreviewModalProps {
  voucher: ActiveVoucherPayload | null;
  initialAction?: VoucherQuickAction;
  companyTitle: string;
  currency: CurrencyCode;
  role?: UserRole;
  packingQrMode: 'details' | 'link';
  hidePricesLocked?: boolean;
  onChangePackingCopyMode?: (copyMode: PackingSlipCopyMode) => void;
  onOpenWhatsApp?: (voucher: ActiveVoucherPayload) => void;
  onRemindInMyDay?: (draft: MyDayReminderDraft) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
  onClose: () => void;
}

const PAPER_LABELS: Record<VoucherPaperFormat, string> = {
  'a4-portrait': 'A4 Portrait',
  'a4-landscape': 'A4 Landscape',
  'a5-portrait': 'A5 Compact',
  'thermal-80mm': 'Thermal 80mm',
  'thermal-58mm': 'Thermal 58mm',
};

const PAPER_PREVIEW_MAX_W: Record<VoucherPaperFormat, string> = {
  'a4-portrait': 'max-w-[820px]',
  'a4-landscape': 'max-w-[1120px]',
  'a5-portrait': 'max-w-[600px]',
  'thermal-80mm': 'max-w-[332px]',
  'thermal-58mm': 'max-w-[252px]',
};

/**
 * Printer-Friendly Voucher Preview Studio with a unified Multipurpose Toolbar
 * (Print · Share · Download PDF/HTML · Ink-Saver B&W · Paper Size Selector).
 */
export const VoucherPreviewModal: React.FC<VoucherPreviewModalProps> = ({
  voucher,
  initialAction = 'preview',
  companyTitle,
  currency,
  role = 'client',
  packingQrMode,
  hidePricesLocked = false,
  onChangePackingCopyMode,
  onOpenWhatsApp,
  onRemindInMyDay,
  onNotify,
  onClose,
}) => {
  const meta = useMemo(() => (voucher ? getVoucherMeta(voucher) : null), [voucher]);
  const [paperFormat, setPaperFormat] = useState<VoucherPaperFormat>('a4-portrait');
  const [inkSaver, setInkSaver] = useState<boolean>(true);
  const [userHidePrices, setUserHidePrices] = useState<boolean>(() =>
    loadHidePricesPreference()
  );
  const [voucherHidePrices, setVoucherHidePrices] = useState<boolean>(() =>
    loadHidePricesPreference()
  );
  const [busyAction, setBusyAction] = useState<'pdf' | 'share' | 'thermal-usb' | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [openMenu, setOpenMenu] = useState<'thermal' | 'download' | 'share' | null>(null);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const toolbarMenuRef = useRef<HTMLDivElement | null>(null);
  const autoActionHandledRef = useRef<ActiveVoucherPayload | null>(null);

  useEffect(() => {
    return subscribeHidePricesPreference((next) => {
      setUserHidePrices(next);
      setVoucherHidePrices((prev) => (voucher?.kind === 'pricelist' ? prev : next));
    });
  }, [voucher?.kind]);

  const effectiveHidePrices = resolveEffectiveHidePrices(
    voucherHidePrices,
    hidePricesLocked
  );

  const isThermalFormat =
    paperFormat === 'thermal-80mm' || paperFormat === 'thermal-58mm';
  const activeThermalWidth: ThermalWidthMm =
    paperFormat === 'thermal-58mm'
      ? 58
      : paperFormat === 'thermal-80mm'
        ? 80
        : loadPreferredThermalWidth();

  // Reset default paper format & Hide Prices whenever a new voucher opens
  useEffect(() => {
    if (!voucher) return;
    if (initialAction === 'thermal') {
      const pref = loadPreferredThermalWidth();
      setPaperFormat(pref === 58 ? 'thermal-58mm' : 'thermal-80mm');
    } else {
      const nextMeta = getVoucherMeta(voucher);
      setPaperFormat(nextMeta.defaultPaperFormat);
    }
    if (voucher.kind === 'pricelist') {
      setVoucherHidePrices(Boolean(hidePricesLocked));
    } else if (
      voucher.kind === 'balance_statement' &&
      typeof voucher.payload.hidePrices === 'boolean'
    ) {
      setVoucherHidePrices(voucher.payload.hidePrices);
    } else {
      setVoucherHidePrices(userHidePrices);
    }
    setOpenMenu(null);
    setCopiedSummary(false);
  }, [voucher, initialAction, hidePricesLocked, userHidePrices]);

  // Inject dynamic @page orientation rule matching selected paper format
  useEffect(() => {
    if (!voucher) return;
    const styleId = 'voucher-dynamic-page-rule';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    const sizeDecl =
      paperFormat === 'thermal-80mm'
        ? '80mm auto'
        : paperFormat === 'thermal-58mm'
          ? '58mm auto'
          : paperFormat === 'a4-landscape'
            ? 'A4 landscape'
            : paperFormat === 'a5-portrait'
              ? 'A5 portrait'
              : 'A4 portrait';
    const marginDecl =
      paperFormat === 'thermal-80mm' || paperFormat === 'thermal-58mm'
        ? '2mm'
        : paperFormat === 'a5-portrait'
          ? '8mm'
          : '10mm';
    styleEl.textContent = `@media print { @page { size: ${sizeDecl}; margin: ${marginDecl}; } }`;
    return () => {
      if (styleEl && styleEl.parentNode) {
        styleEl.parentNode.removeChild(styleEl);
      }
    };
  }, [voucher, paperFormat]);

  // Close open dropdowns on outside click / Escape
  useEffect(() => {
    if (!voucher) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
        } else {
          onClose();
        }
      }
    }
    function onMouseDown(e: MouseEvent) {
      if (
        openMenu &&
        toolbarMenuRef.current &&
        !toolbarMenuRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [voucher, openMenu, onClose]);

  const exportCtx = useMemo(
    () => ({ companyTitle, currency, role, hidePrices: effectiveHidePrices }),
    [companyTitle, currency, role, effectiveHidePrices]
  );

  const printOptions: VoucherPrintOptions = useMemo(
    () => ({ paperFormat, inkSaver }),
    [paperFormat, inkSaver]
  );

  const shareText = useMemo(
    () => (voucher ? buildVoucherShareText(voucher, exportCtx) : ''),
    [voucher, exportCtx]
  );

  const whatsAppUrl = useMemo(
    () => (shareText ? buildWhatsAppShareUrl(shareText) : '#'),
    [shareText]
  );

  const emailUrl = useMemo(() => {
    if (!meta || !shareText) return '#';
    return buildEmailShareUrl(
      `${companyTitle} — ${meta.title} (${meta.refNumber})`,
      shareText
    );
  }, [companyTitle, meta, shareText]);

  // Support instant quick actions triggered directly from multipurpose split buttons
  useEffect(() => {
    if (!voucher || initialAction === 'preview') return;
    if (autoActionHandledRef.current === voucher) return;
    autoActionHandledRef.current = voucher;

    const timer = window.setTimeout(async () => {
      if (initialAction === 'print') {
        window.print();
      } else if (initialAction === 'thermal') {
        // Ensure thermal layout & @page rule are mounted before opening OS thermal print dialog
        window.requestAnimationFrame(() => {
          window.setTimeout(() => window.print(), 80);
        });
      } else if (initialAction === 'pdf') {
        try {
          setBusyAction('pdf');
          const filename = await downloadVoucherPdf(
            voucher,
            exportCtx,
            {
              paperFormat: getVoucherMeta(voucher).defaultPaperFormat,
              inkSaver: true,
            },
            sheetRef.current
          );
          onNotify(`Downloaded ${filename}`);
        } catch {
          onNotify('Unable to generate voucher PDF.', 'error');
        } finally {
          setBusyAction(null);
        }
      } else if (initialAction === 'share') {
        try {
          setBusyAction('share');
          const result = await shareVoucherSmart(
            voucher,
            exportCtx,
            {
              paperFormat: getVoucherMeta(voucher).defaultPaperFormat,
              inkSaver: true,
            },
            sheetRef.current
          );
          if (result === 'copied') {
            onNotify('Copied voucher summary to clipboard for sharing.');
          } else if (result === 'shared-pdf') {
            onNotify('Shared voucher PDF.');
          }
        } catch {
          onNotify('Could not complete share action.', 'error');
        } finally {
          setBusyAction(null);
        }
      } else if (initialAction === 'copy') {
        try {
          await navigator.clipboard?.writeText(
            buildVoucherShareText(voucher, exportCtx)
          );
          setCopiedSummary(true);
          onNotify('Copied formatted voucher summary to clipboard.');
        } catch {
          onNotify('Clipboard access blocked by browser.', 'error');
        }
      }
    }, 120);

    return () => window.clearTimeout(timer);
  }, [voucher, initialAction, exportCtx, onNotify]);

  if (!voucher || !meta) return null;

  async function handleDownloadPdf() {
    if (!voucher) return;
    setOpenMenu(null);
    setBusyAction('pdf');
    try {
      const filename = await downloadVoucherPdf(
        voucher,
        exportCtx,
        printOptions,
        sheetRef.current
      );
      onNotify(`Downloaded ${filename}`);
    } catch {
      onNotify('Unable to generate voucher PDF.', 'error');
    } finally {
      setBusyAction(null);
    }
  }

  function handleDownloadHtml() {
    if (!voucher) return;
    setOpenMenu(null);
    const filename = downloadVoucherHtml(
      sheetRef.current,
      voucher,
      exportCtx,
      printOptions
    );
    if (filename) {
      onNotify(`Downloaded print-ready ${filename}`);
    }
  }

  async function handleSmartShare() {
    if (!voucher) return;
    setOpenMenu(null);
    setBusyAction('share');
    try {
      const outcome = await shareVoucherSmart(
        voucher,
        exportCtx,
        printOptions,
        sheetRef.current
      );
      if (outcome === 'copied') {
        setCopiedSummary(true);
        setTimeout(() => setCopiedSummary(false), 2000);
        onNotify('Copied voucher summary to clipboard for sharing.');
      } else if (outcome === 'shared-pdf') {
        onNotify('Shared voucher PDF.');
      }
    } catch {
      onNotify('Unable to share voucher.', 'error');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopySummary() {
    setOpenMenu(null);
    try {
      await navigator.clipboard?.writeText(shareText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
      onNotify('Copied voucher summary to clipboard.');
    } catch {
      onNotify('Clipboard copy blocked in this frame.', 'error');
    }
  }

  function triggerThermalBrowserPrint(widthMm: ThermalWidthMm) {
    setOpenMenu(null);
    savePreferredThermalWidth(widthMm);
    const nextFmt: VoucherPaperFormat =
      widthMm === 58 ? 'thermal-58mm' : 'thermal-80mm';
    setPaperFormat(nextFmt);
    // Allow React to mount the thermal receipt & dynamic @page rule before invoking print
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
      }, 90);
    });
  }

  async function handleThermalUsbPrint(widthMm: ThermalWidthMm) {
    if (!voucher || !meta) return;
    setOpenMenu(null);
    savePreferredThermalWidth(widthMm);
    setPaperFormat(widthMm === 58 ? 'thermal-58mm' : 'thermal-80mm');
    setBusyAction('thermal-usb');
    try {
      await printDirectViaWebSerial(voucher, exportCtx, widthMm);
      onNotify(`Sent ${meta.refNumber} directly to ${widthMm}mm ESC/POS thermal printer.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to print via USB thermal printer.';
      if (!msg.toLowerCase().includes('no port selected') && !msg.toLowerCase().includes('cancelled')) {
        onNotify(msg, 'error');
      }
    } finally {
      setBusyAction(null);
    }
  }

  function handleDownloadEscPosBin(widthMm: ThermalWidthMm) {
    if (!voucher || !meta) return;
    setOpenMenu(null);
    savePreferredThermalWidth(widthMm);
    const filename = downloadThermalEscPosFile(
      voucher,
      exportCtx,
      meta.filenameBase,
      widthMm
    );
    onNotify(`Downloaded raw ESC/POS file ${filename}`);
  }

  function renderVoucherBody() {
    if (!voucher) return null;
    if (paperFormat === 'thermal-80mm' || paperFormat === 'thermal-58mm') {
      return (
        <PrintableThermalVoucher
          voucher={voucher}
          companyTitle={companyTitle}
          currency={currency}
          role={role}
          packingQrMode={packingQrMode}
          widthMm={paperFormat === 'thermal-58mm' ? 58 : 80}
          hidePrices={effectiveHidePrices}
        />
      );
    }
    switch (voucher.kind) {
      case 'sales_order':
        return (
          <PrintableSalesOrder
            order={voucher.order}
            party={voucher.party}
            currency={currency}
            companyTitle={companyTitle}
            role={role}
            hidePrices={effectiveHidePrices}
          />
        );
      case 'packing_slip':
        return (
          <PrintablePackingSlip
            slip={voucher.slip}
            baleMovements={voucher.baleMovements}
            copyMode={voucher.copyMode}
            qrMode={packingQrMode}
            currency={currency}
            companyTitle={companyTitle}
            hidePrices={effectiveHidePrices}
          />
        );
      case 'purchase_order':
        return (
          <PrintablePurchaseOrder
            po={voucher.po}
            vendor={voucher.vendor}
            currency={currency}
            companyTitle={companyTitle}
            isVendorPortal={voucher.isVendorPortal}
            role={role}
            hidePrices={effectiveHidePrices}
          />
        );
      case 'purchase_chalan':
        return (
          <PrintablePurchaseChalan
            entry={voucher.entry}
            vendor={voucher.vendor}
            currency={currency}
            companyTitle={companyTitle}
            role={role}
            hidePrices={effectiveHidePrices}
          />
        );
      case 'pricelist':
        return (
          <PrintablePricelist
            pricelist={voucher.pricelist}
            currency={currency}
            companyTitle={companyTitle}
            hidePrices={effectiveHidePrices}
          />
        );
      case 'balance_statement':
        return (
          <PrintableBalanceStatement
            companyTitle={companyTitle}
            currency={currency}
            report={voucher.payload.report}
            selectedParty={voucher.payload.selectedParty}
            includeSettled={voucher.payload.includeSettled}
            hidePrices={effectiveHidePrices}
          />
        );
      case 'daybook':
        return (
          <PrintableDaybookReport
            companyTitle={companyTitle}
            dateLabel={voucher.payload.dateLabel}
            movements={voucher.payload.movements}
            transportFilter={voucher.payload.transportFilter}
            supervisorFilter={voucher.payload.supervisorFilter}
          />
        );
      case 'audit_pack':
        return <PrintableAuditPack payload={voucher.payload} />;
      case 'waiting_list':
        return (
          <PrintableWaitingList
            companyTitle={companyTitle}
            currency={currency}
            waitingGroups={voucher.waitingGroups}
            categoryLabel={voucher.categoryLabel}
            searchText={voucher.searchText}
            strategy={voucher.strategy}
            hidePrices={effectiveHidePrices}
          />
        );
    }
  }

  return (
    <>
      {/* Screen-only Voucher Preview Studio Modal */}
      <div
        className="print:hidden fixed inset-0 z-[70] bg-[#1B2A5E]/60 backdrop-blur-[2px] flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-label={`${meta.title} Preview`}
      >
        {/* Top Multipurpose Studio Toolbar */}
        <div className="bg-white border-b border-[#D8E0EE] px-3 sm:px-6 py-2.5 sm:py-3 shrink-0">
          <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 sm:gap-3">
            {/* Top row on mobile: Voucher Identity + Close */}
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C6B8A]">
                  <span className="font-medium text-[#14204A]">{meta.title}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-[#C8102E] tabular-nums">
                    {meta.refNumber}
                  </span>
                </div>
                <div className="text-[11px] text-[#5C6B8A] truncate mt-0.5">
                  {meta.subtitle}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close voucher preview"
                className="lg:hidden min-h-[44px] min-w-[44px] -mr-1 inline-flex items-center justify-center rounded-[3px] border border-[#1B2A5E]/15 bg-white text-[#44537A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Center: Paper Format, Packing Copy Switcher & Ink-Saver */}
            <div className="flex flex-wrap items-center gap-2">
              {voucher.kind === 'packing_slip' && onChangePackingCopyMode && (
                <div className="arcline-segmented" role="group" aria-label="Packing slip copy mode">
                  {(
                    [
                      ['both', '2 Copies'],
                      ['bale', 'Bale Copy'],
                      ['billing', 'Billing Copy'],
                    ] as const
                  ).map(([mode, text]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangePackingCopyMode(mode)}
                      className={
                        voucher.copyMode === mode
                          ? 'arcline-tab arcline-tab-active'
                          : 'arcline-tab'
                      }
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}

              <div className="arcline-segmented overflow-x-auto max-w-full" role="group" aria-label="Paper format">
                {(Object.keys(PAPER_LABELS) as VoucherPaperFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      setPaperFormat(fmt);
                      if (fmt === 'thermal-80mm') savePreferredThermalWidth(80);
                      if (fmt === 'thermal-58mm') savePreferredThermalWidth(58);
                    }}
                    className={
                      paperFormat === fmt
                        ? 'arcline-tab arcline-tab-active'
                        : 'arcline-tab'
                    }
                  >
                    {PAPER_LABELS[fmt]}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setInkSaver((prev) => !prev)}
                aria-pressed={inkSaver}
                title="Ink-Saver strips shaded fills for crisp monochrome office & thermal printing"
                className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-[3px] border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  inkSaver
                    ? 'bg-[#1B2A5E] text-white border-[#1B2A5E]'
                    : 'bg-white text-[#44537A] border-[#1B2A5E]/18 hover:text-[#14204A] hover:bg-[#EDF1F8]'
                }`}
              >
                {inkSaver ? 'Ink-Saver B&W: On' : 'Ink-Saver B&W: Off'}
              </button>

              {voucher.kind !== 'daybook' && voucher.kind !== 'audit_pack' && (
                <button
                  type="button"
                  disabled={hidePricesLocked}
                  onClick={() => {
                    if (hidePricesLocked) return;
                    const next = !voucherHidePrices;
                    setVoucherHidePrices(next);
                    if (voucher.kind !== 'pricelist') {
                      saveHidePricesPreference(next);
                    }
                  }}
                  aria-pressed={effectiveHidePrices}
                  title={
                    hidePricesLocked
                      ? 'Prices, rates, and values are locked hidden by Access Control policy'
                      : 'Hide prices, rates, and monetary values from printed, PDF, HTML, thermal, and shared outputs'
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-[3px] border whitespace-nowrap shrink-0 transition-colors ${
                    hidePricesLocked
                      ? 'bg-[#1B2A5E] text-white border-[#1B2A5E] opacity-90 cursor-not-allowed'
                      : effectiveHidePrices
                        ? 'bg-[#1B2A5E] text-white border-[#1B2A5E] cursor-pointer'
                        : 'bg-white text-[#44537A] border-[#1B2A5E]/18 hover:text-[#14204A] hover:bg-[#EDF1F8] cursor-pointer'
                  }`}
                >
                  {hidePricesLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {hidePricesLocked
                      ? 'Prices Hidden (Locked)'
                      : effectiveHidePrices
                        ? 'Prices Hidden'
                        : 'Hide Prices'}
                  </span>
                </button>
              )}
            </div>

            {/* Right: Multipurpose Print · Download · Share Controls */}
            <div
              ref={toolbarMenuRef}
              className="flex flex-wrap items-center gap-2 shrink-0"
            >
              {/* Remind in My Day */}
              {onRemindInMyDay && (
                <button
                  type="button"
                  onClick={() => {
                    let draft: MyDayReminderDraft = {
                      title: `Follow up on ${meta.title} (${meta.refNumber})`,
                      notes: meta.subtitle,
                      sourceLabel: `${meta.title} · ${meta.refNumber}`,
                    };
                    if (voucher.kind === 'sales_order') {
                      const o = voucher.order;
                      draft = {
                        title: `Follow up on ${o.globalOrderNumber} — ${o.partyName}`,
                        notes: `Sales Order ${o.globalOrderNumber} (${o.partyOrderNumber}) · Status: ${o.status}${o.dueDate ? ` · Due ${o.dueDate}` : ''}`,
                        priority:
                          o.priority === 'VIP Dispatch'
                            ? 'urgent'
                            : o.priority === 'Urgent'
                              ? 'high'
                              : 'normal',
                        linkedEntityType: 'order',
                        linkedEntityId: o.id,
                        linkedEntityLabel: `${o.globalOrderNumber} · ${o.partyName}`,
                        sourceLabel: `Sales Order ${o.globalOrderNumber}`,
                      };
                    } else if (voucher.kind === 'packing_slip') {
                      const s = voucher.slip;
                      draft = {
                        title: `Follow up on Packing Slip ${s.serialNumber} — ${s.partyName}`,
                        notes: `Packing Slip ${s.serialNumber} · ${s.baleCount || 0} bales · ${s.totalQuantity.toLocaleString('en-IN')} qty${s.orderNumber ? ` · SO ${s.orderNumber}` : ''}${s.lrNumber ? ` · LR ${s.lrNumber}` : ''}`,
                        linkedEntityType: 'packing_slip',
                        linkedEntityId: s.id,
                        linkedEntityLabel: `${s.serialNumber} · ${s.partyName}`,
                        sourceLabel: `Packing Slip ${s.serialNumber}`,
                      };
                    } else if (voucher.kind === 'purchase_order') {
                      const po = voucher.po;
                      draft = {
                        title: `Follow up on Purchase Order ${po.poNumber} — ${po.vendorName}`,
                        notes: `PO ${po.poNumber} (${po.godown}) · Status: ${po.status}${po.expectedDeliveryDate ? ` · Expected ${po.expectedDeliveryDate}` : ''}`,
                        linkedEntityType: 'purchase_order',
                        linkedEntityId: po.id,
                        linkedEntityLabel: `${po.poNumber} · ${po.vendorName}`,
                        sourceLabel: `Purchase Order ${po.poNumber}`,
                      };
                    } else if (voucher.kind === 'purchase_chalan') {
                      const entry = voucher.entry;
                      draft = {
                        title: `Follow up on Purchase Chalan ${entry.entryNumber} — ${entry.vendorName}`,
                        notes: `Inward Chalan ${entry.entryNumber}${entry.chalanNumber ? ` / CH ${entry.chalanNumber}` : ''} (${entry.godown}) · Status: ${entry.status}`,
                        linkedEntityType: 'purchase',
                        linkedEntityId: entry.id,
                        linkedEntityLabel: `${entry.entryNumber} · ${entry.vendorName}`,
                        sourceLabel: `Purchase Chalan ${entry.entryNumber}`,
                      };
                    } else if (voucher.kind === 'pricelist') {
                      const pl = voucher.pricelist;
                      draft = {
                        title: `Follow up on Rate Card ${pl.pricelistNumber} — ${pl.name}`,
                        notes: `Pricelist ${pl.pricelistNumber} · Valid till ${pl.validUntil} · ${pl.items.length} qualities`,
                        linkedEntityType: 'pricelist',
                        linkedEntityId: pl.id,
                        linkedEntityLabel: `${pl.pricelistNumber} · ${pl.name}`,
                        sourceLabel: `Pricelist ${pl.pricelistNumber}`,
                      };
                    } else if (
                      voucher.kind === 'balance_statement' &&
                      voucher.payload.selectedParty
                    ) {
                      const p = voucher.payload.selectedParty;
                      draft = {
                        title: `Balance follow-up — ${p.name}`,
                        notes: `Balance Due Statement (${meta.refNumber}) · ${meta.subtitle}`,
                        linkedEntityType: 'party',
                        linkedEntityId: p.id,
                        linkedEntityLabel: p.code ? `${p.name} (${p.code})` : p.name,
                        sourceLabel: 'Balance Statement',
                      };
                    }
                    onRemindInMyDay(draft);
                  }}
                  title="Schedule a reminder for this voucher in My Day"
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium text-[#14204A] border border-[#C8102E]/35 bg-[#FDF2F4]/80 hover:bg-[#FDF2F4] hover:border-[#C8102E] rounded-[3px] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5 text-[#C8102E]" />
                  <span>Remind in My Day</span>
                </button>
              )}

              {/* Primary Print */}
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-primary px-3.5 py-2 min-h-[38px] text-xs whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isThermalFormat ? `Print (${activeThermalWidth}mm)` : 'Print'}</span>
              </button>

              {/* Print via Thermal Printer Menu */}
              <div className="relative">
                <button
                  type="button"
                  disabled={busyAction === 'thermal-usb'}
                  onClick={() =>
                    setOpenMenu((prev) => (prev === 'thermal' ? null : 'thermal'))
                  }
                  aria-expanded={openMenu === 'thermal'}
                  title="Print via Thermal Receipt Printer (80mm / 58mm / USB ESC/POS)"
                  className="btn-secondary px-3 py-2 min-h-[38px] text-xs whitespace-nowrap shrink-0"
                >
                  <Receipt className="w-3.5 h-3.5 text-[#C8102E]" />
                  <span>
                    {busyAction === 'thermal-usb' ? 'Printing…' : 'Thermal Printer'}
                  </span>
                  <ChevronDown className="w-3 h-3 text-[#5C6B8A]" />
                </button>

                {openMenu === 'thermal' && (
                  <div
                    role="menu"
                    className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-50 w-64 max-w-[calc(100vw-1.5rem)] bg-white border border-[#1B2A5E]/15 rounded-[4px] shadow-lg py-1"
                  >
                    <div className="px-3 py-1.5 border-b border-[#D8E0EE] text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                      Print via Thermal Printer
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerThermalBrowserPrint(80)}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#FDF2F4] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                      <div>
                        <div className="font-medium">Print 80mm Thermal Roll</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Standard 3-inch POS / dispatch printer
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => triggerThermalBrowserPrint(58)}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#FDF2F4] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5 text-[#1B2A5E] shrink-0" />
                      <div>
                        <div className="font-medium">Print 58mm Compact Roll</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Portable 2-inch Bluetooth / mobile printer
                        </div>
                      </div>
                    </button>
                    <div className="my-1 border-t border-[#D8E0EE]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleThermalUsbPrint(activeThermalWidth)}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Usb className="w-3.5 h-3.5 text-[#1B2A5E] shrink-0" />
                      <div>
                        <div className="font-medium">
                          Direct USB / Serial ESC/POS ({activeThermalWidth}mm)
                        </div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          {isWebSerialSupported()
                            ? 'Instant raw print + auto paper cut'
                            : 'Chrome / Edge desktop USB thermal printers'}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleDownloadEscPosBin(activeThermalWidth)}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#44537A] shrink-0" />
                      <div>
                        <div className="font-medium">
                          Download ESC/POS Raw (.bin)
                        </div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          For RawBT / network thermal print spoolers
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {/* Direct WhatsApp Cloud API Send (Commercial Vouchers Only) */}
              {isCommercialWhatsAppVoucher(voucher) && onOpenWhatsApp && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenWhatsApp(voucher);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-medium rounded-[3px] bg-emerald-700 hover:bg-emerald-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </button>
              )}

              {/* Multipurpose Download Menu */}
              <div className="relative">
                <button
                  type="button"
                  disabled={busyAction === 'pdf'}
                  onClick={() =>
                    setOpenMenu((prev) => (prev === 'download' ? null : 'download'))
                  }
                  aria-expanded={openMenu === 'download'}
                  className="btn-secondary px-3 py-2 min-h-[38px] text-xs whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#C8102E]" />
                  <span>{busyAction === 'pdf' ? 'Saving PDF…' : 'Download'}</span>
                  <ChevronDown className="w-3 h-3 text-[#5C6B8A]" />
                </button>

                {openMenu === 'download' && (
                  <div
                    role="menu"
                    className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-50 w-56 max-w-[calc(100vw-1.5rem)] bg-white border border-[#1B2A5E]/15 rounded-[4px] shadow-lg py-1"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleDownloadPdf}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                      <div>
                        <div className="font-medium">Download PDF (.pdf)</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Crisp vector {PAPER_LABELS[paperFormat]} document
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleDownloadHtml}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-[#44537A] shrink-0" />
                      <div>
                        <div className="font-medium">Download Printable HTML</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Offline single-file sheet with QR
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {/* Multipurpose Share Menu */}
              <div className="relative">
                <button
                  type="button"
                  disabled={busyAction === 'share'}
                  onClick={() =>
                    setOpenMenu((prev) => (prev === 'share' ? null : 'share'))
                  }
                  aria-expanded={openMenu === 'share'}
                  className="btn-secondary px-3 py-2 min-h-[38px] text-xs whitespace-nowrap shrink-0"
                >
                  {copiedSummary ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5 text-emerald-700" />
                  )}
                  <span>{busyAction === 'share' ? 'Sharing…' : 'Share'}</span>
                  <ChevronDown className="w-3 h-3 text-[#5C6B8A]" />
                </button>

                {openMenu === 'share' && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1.5 z-50 w-56 max-w-[calc(100vw-1.5rem)] bg-white border border-[#1B2A5E]/15 rounded-[4px] shadow-lg py-1"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSmartShare}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <div>
                        <div className="font-medium">Share PDF / Native Share</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Device share sheet or clipboard
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleCopySummary}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5 text-[#44537A] shrink-0" />
                      <div>
                        <div className="font-medium">Copy Formatted Summary</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Ready to paste anywhere
                        </div>
                      </div>
                    </button>
                    <div className="my-1 border-t border-[#D8E0EE]" />
                    {isCommercialWhatsAppVoucher(voucher) && onOpenWhatsApp ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(null);
                          onOpenWhatsApp(voucher);
                        }}
                        className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-emerald-50/70 flex items-center gap-2.5 text-left cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <div>
                          <div className="font-medium text-emerald-900">
                            Send on WhatsApp
                          </div>
                          <div className="text-[10px] text-[#5C6B8A]">
                            Automated Cloud API with PDF
                          </div>
                        </div>
                      </button>
                    ) : (
                      <a
                        href={whatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setOpenMenu(null)}
                        className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <div>
                          <div className="font-medium">Share on WhatsApp</div>
                          <div className="text-[10px] text-[#5C6B8A]">
                            Pre-filled voucher message
                          </div>
                        </div>
                      </a>
                    )}
                    <a
                      href={emailUrl}
                      onClick={() => setOpenMenu(null)}
                      className="w-full px-3 py-2.5 text-xs text-[#14204A] hover:bg-[#F4F6FA] flex items-center gap-2.5 text-left"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#44537A] shrink-0" />
                      <div>
                        <div className="font-medium">Share via Email</div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Opens default mail draft
                        </div>
                      </div>
                    </a>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close voucher preview"
                className="hidden lg:inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[3px] border border-[#1B2A5E]/15 bg-white text-[#44537A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Centered Paper Sheet Drafting Desk */}
        <div
          className="flex-1 overflow-auto bg-[#E6E3DC] p-2.5 sm:p-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className="overflow-x-auto pb-2">
            <div
              ref={sheetRef}
              className={`mx-auto ${
                isThermalFormat ? 'min-w-0' : 'min-w-[640px] sm:min-w-0'
              } bg-white shadow-[0_8px_30px_rgba(20,32,74,0.16)] border border-[#1B2A5E]/15 ${
                isThermalFormat ? 'p-3' : 'p-3 sm:p-6'
              } transition-all duration-150 ${
                PAPER_PREVIEW_MAX_W[paperFormat]
              } ${inkSaver && !isThermalFormat ? 'voucher-ink-saver' : ''}`}
            >
              {renderVoucherBody()}
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Print-Only Output Container (zero ghost blank pages!) */}
      <div
        id="print-voucher-root"
        className={`hidden print:block ${
          paperFormat === 'thermal-80mm'
            ? 'voucher-thermal-80mm'
            : paperFormat === 'thermal-58mm'
              ? 'voucher-thermal-58mm'
              : inkSaver
                ? 'voucher-ink-saver'
                : ''
        }`}
      >
        {renderVoucherBody()}
      </div>
    </>
  );
};
