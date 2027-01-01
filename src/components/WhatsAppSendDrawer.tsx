import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  MessageCircle,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { CurrencyCode, Party, UserRole, Vendor } from '../types';
import {
  ActiveVoucherPayload,
  buildVoucherShareText,
  getVoucherMeta,
  VoucherPaperFormat,
} from '../services/voucherExportService';
import {
  fetchWhatsAppCloudStatus,
  formatNormalizedPhoneDisplay,
  isCommercialWhatsAppVoucher,
  normalizeWhatsAppPhoneDigits,
  resolveCommercialVoucherRecipients,
  sendCommercialVoucherViaWhatsApp,
  WhatsAppCloudStatus,
  WhatsAppSendResult,
} from '../services/whatsappCloudService';
import {
  loadHidePricesPreference,
  resolveEffectiveHidePrices,
  saveHidePricesPreference,
  subscribeHidePricesPreference,
} from '../utils/reportPriceVisibility';

interface WhatsAppSendDrawerProps {
  voucher: ActiveVoucherPayload | null;
  companyTitle: string;
  currency: CurrencyCode;
  role?: UserRole;
  hidePricesLocked?: boolean;
  parties: Party[];
  vendors: Vendor[];
  onSent?: (details: {
    voucher: ActiveVoucherPayload;
    recipientName: string;
    recipientPhone: string;
    result: WhatsAppSendResult;
  }) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
  onClose: () => void;
}

const PAPER_FORMAT_LABELS: Record<VoucherPaperFormat, string> = {
  'a4-portrait': 'A4 Portrait',
  'a4-landscape': 'A4 Landscape',
  'a5-portrait': 'A5 Compact',
  'thermal-80mm': 'Thermal 80mm',
  'thermal-58mm': 'Thermal 58mm',
};

export const WhatsAppSendDrawer: React.FC<WhatsAppSendDrawerProps> = ({
  voucher,
  companyTitle,
  currency,
  role = 'admin',
  hidePricesLocked = false,
  parties,
  vendors,
  onSent,
  onNotify,
  onClose,
}) => {
  const isSupported = isCommercialWhatsAppVoucher(voucher);
  const meta = useMemo(
    () => (voucher && isSupported ? getVoucherMeta(voucher) : null),
    [voucher, isSupported]
  );

  const [userHidePrices, setUserHidePrices] = useState<boolean>(() =>
    loadHidePricesPreference()
  );
  const [drawerHidePrices, setDrawerHidePrices] = useState<boolean>(() =>
    loadHidePricesPreference()
  );

  useEffect(() => {
    return subscribeHidePricesPreference((next) => {
      setUserHidePrices(next);
      setDrawerHidePrices((prev) => (voucher?.kind === 'pricelist' ? prev : next));
    });
  }, [voucher?.kind]);

  const effectiveHidePrices = resolveEffectiveHidePrices(
    drawerHidePrices,
    hidePricesLocked
  );

  const exportCtx = useMemo(
    () => ({ companyTitle, currency, role, hidePrices: effectiveHidePrices }),
    [companyTitle, currency, role, effectiveHidePrices]
  );

  const defaultMessage = useMemo(
    () => (voucher && isSupported ? buildVoucherShareText(voucher, exportCtx) : ''),
    [voucher, isSupported, exportCtx]
  );

  const recipients = useMemo(
    () =>
      voucher && isSupported
        ? resolveCommercialVoucherRecipients(voucher, parties, vendors, currency)
        : [],
    [voucher, isSupported, parties, vendors, currency]
  );

  const [selectedRecipientId, setSelectedRecipientId] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState<string>('');
  const [messageText, setMessageText] = useState<string>('');
  const [attachPdf, setAttachPdf] = useState<boolean>(true);
  const [paperFormat, setPaperFormat] = useState<VoucherPaperFormat>('a4-portrait');

  // Optional Meta Approved Template mode (for contacts outside 24h customer window)
  const [showTemplateSection, setShowTemplateSection] = useState<boolean>(false);
  const [useTemplate, setUseTemplate] = useState<boolean>(false);
  const [templateName, setTemplateName] = useState<string>('');
  const [templateLang, setTemplateLang] = useState<string>('en');

  // Server status & send lifecycle
  const [cloudStatus, setCloudStatus] = useState<WhatsAppCloudStatus | null>(null);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(false);
  const [sendStage, setSendStage] = useState<'idle' | 'generating-pdf' | 'sending'>('idle');
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentReceipt, setSentReceipt] = useState<{
    result: WhatsAppSendResult;
    recipientName: string;
  } | null>(null);

  // Reset form state whenever a new voucher is opened in the drawer
  useEffect(() => {
    if (!voucher || !isSupported || !meta) return;
    const firstRecipient = recipients[0];
    setSelectedRecipientId(firstRecipient?.id || '');
    setPhoneInput(firstRecipient?.rawPhone || '');
    setDrawerHidePrices(
      voucher.kind === 'pricelist' ? Boolean(hidePricesLocked) : userHidePrices
    );
    setAttachPdf(true);
    setPaperFormat(meta.defaultPaperFormat);
    setUseTemplate(false);
    setShowTemplateSection(false);
    setSendStage('idle');
    setSendError(null);
    setSentReceipt(null);
  }, [voucher, isSupported, meta, recipients, hidePricesLocked, userHidePrices]);

  // Keep message body synced whenever voucher or Hide Prices state changes
  useEffect(() => {
    if (!voucher || !isSupported) return;
    setMessageText(defaultMessage);
  }, [voucher, isSupported, defaultMessage]);

  // Check server-side Meta Cloud API configuration status when drawer opens
  useEffect(() => {
    if (!voucher || !isSupported) return;
    let cancelled = false;
    setCheckingStatus(true);
    fetchWhatsAppCloudStatus()
      .then((status) => {
        if (!cancelled) setCloudStatus(status);
      })
      .catch(() => {
        if (!cancelled) setCloudStatus(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingStatus(false);
      });
    return () => {
      cancelled = true;
    };
  }, [voucher, isSupported]);

  // Close drawer on Escape
  useEffect(() => {
    if (!voucher || !isSupported) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sendStage === 'idle') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [voucher, isSupported, sendStage, onClose]);

  if (!voucher || !isSupported || !meta) return null;

  const selectedRecipient = recipients.find((r) => r.id === selectedRecipientId) || null;
  const normalizedDigits = normalizeWhatsAppPhoneDigits(phoneInput, currency);
  const phoneIsValid = /^\d{10,15}$/.test(normalizedDigits);
  const isBusy = sendStage !== 'idle';
  const willSplitCaption = attachPdf && !useTemplate && messageText.trim().length > 1024;
  const pdfFilenamePreview = `${meta.filenameBase}${effectiveHidePrices ? '-qty-only' : ''}.pdf`;

  function handleSelectRecipient(nextId: string) {
    setSelectedRecipientId(nextId);
    const match = recipients.find((r) => r.id === nextId);
    if (match) {
      setPhoneInput(match.rawPhone);
    }
    setSendError(null);
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!voucher || !meta || isBusy) return;
    setSendError(null);

    if (!phoneIsValid) {
      setSendError(
        'Enter a valid WhatsApp phone number with country code (10–15 digits, e.g. +91 9876543210).'
      );
      return;
    }

    if (!useTemplate && !messageText.trim()) {
      setSendError('Enter a message to send with this voucher.');
      return;
    }

    if (useTemplate && !/^[a-z0-9_]{1,128}$/.test(templateName.trim().toLowerCase())) {
      setSendError(
        'Enter a valid Meta-approved template name (lowercase letters, numbers, and underscores).'
      );
      return;
    }

    try {
      const result = await sendCommercialVoucherViaWhatsApp({
        voucher,
        exportCtx,
        printOptions: { paperFormat, inkSaver: true },
        recipientDigits: normalizedDigits,
        message: messageText.trim(),
        attachPdf,
        useTemplate,
        templateName: templateName.trim().toLowerCase(),
        templateLang: templateLang.trim() || 'en',
        onStageChange: (stage) => setSendStage(stage),
      });

      const recipientName =
        selectedRecipient?.label || formatNormalizedPhoneDisplay(normalizedDigits);
      setSentReceipt({ result, recipientName });
      onSent?.({
        voucher,
        recipientName,
        recipientPhone: result.recipientPhone,
        result,
      });
      onNotify(
        `Sent ${meta.refNumber} on WhatsApp to ${formatNormalizedPhoneDisplay(
          result.recipientPhone
        )}.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to send WhatsApp message.';
      setSendError(msg);
      if (msg.toLowerCase().includes('24-hour')) {
        setShowTemplateSection(true);
      }
    } finally {
      setSendStage('idle');
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#1B2A5E]/45 backdrop-blur-[1px] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Send ${meta.title} on WhatsApp`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg bg-white h-full border-l border-[#D8E0EE] shadow-2xl flex flex-col">
        {/* Sticky Drawer Header */}
        <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#14204A]">
              <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Send on WhatsApp</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5C6B8A]">
              <span className="font-medium text-[#14204A]">{meta.title}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold text-[#C8102E] tabular-nums">
                {meta.refNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{meta.subtitle}</span>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close WhatsApp send drawer"
            className="p-1.5 rounded-[4px] text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Drawer Body */}
        <form
          id="whatsapp-cloud-send-form"
          onSubmit={handleSend}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
        >
          {/* Meta Cloud API Configuration Status Notice */}
          {!checkingStatus && cloudStatus && !cloudStatus.configured && (
            <div className="p-3.5 rounded-lg border border-amber-300 bg-amber-50/80 text-xs text-amber-950 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Meta WhatsApp Cloud API secrets not configured</span>
              </div>
              <p className="text-amber-900 leading-relaxed">
                {cloudStatus.invalidPhoneNumberId
                  ? 'WHATSAPP_PHONE_NUMBER_ID must be a numeric Meta Phone Number ID.'
                  : `Add ${cloudStatus.missing.join(
                      ' and '
                    )} in Settings → Secrets to enable automated background WhatsApp delivery.`}
              </p>
            </div>
          )}

          {/* Delivery Receipt State */}
          {sentReceipt && (
            <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50/70 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-semibold text-emerald-950">
                    Voucher dispatched via WhatsApp Cloud API
                  </div>
                  <div className="text-xs text-emerald-900 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{sentReceipt.recipientName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatNormalizedPhoneDisplay(sentReceipt.result.recipientPhone)}
                    </span>
                    {sentReceipt.result.attachedPdf && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>PDF attached</span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-emerald-800/80 truncate">
                    Message ID: {sentReceipt.result.messageId}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSentReceipt(null);
                    setSendError(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-[4px] border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50 transition-colors cursor-pointer"
                >
                  Send to Another Number
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium rounded-[4px] bg-emerald-700 text-white hover:bg-emerald-800 transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Recipient Section */}
          <div className="space-y-3">
            {recipients.length > 1 && (
              <div>
                <label
                  htmlFor="wa-recipient-select"
                  className="block text-xs font-medium text-[#14204A] mb-1"
                >
                  Linked Contact
                </label>
                <select
                  id="wa-recipient-select"
                  value={selectedRecipientId}
                  disabled={isBusy}
                  onChange={(e) => handleSelectRecipient(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                >
                  {recipients.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                      {r.rawPhone ? ` (${r.rawPhone})` : ' (No phone saved)'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="wa-recipient-phone"
                  className="text-xs font-medium text-[#14204A]"
                >
                  Recipient WhatsApp Number
                </label>
                {selectedRecipient && (
                  <span className="text-[11px] text-[#5C6B8A] truncate">
                    {selectedRecipient.roleLabel}: {selectedRecipient.label}
                  </span>
                )}
              </div>
              <input
                id="wa-recipient-phone"
                type="tel"
                value={phoneInput}
                disabled={isBusy}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  setSendError(null);
                }}
                placeholder={currency === 'USD' ? '+1 555 123 4567' : '+91 98765 43210'}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] placeholder:text-[#8A96B3] focus:outline-none focus:border-[#C8102E]"
              />
              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#5C6B8A]">
                {phoneInput.trim() === '' ? (
                  <span className="text-amber-700">
                    {selectedRecipient
                      ? `No phone saved on ${selectedRecipient.label}. Type a WhatsApp number above.`
                      : 'Enter a 10-digit mobile number or full country code.'}
                  </span>
                ) : phoneIsValid ? (
                  <span>
                    Will send to{' '}
                    <span className="font-mono font-medium text-[#14204A] tabular-nums">
                      {formatNormalizedPhoneDisplay(normalizedDigits)}
                    </span>
                  </span>
                ) : (
                  <span className="text-rose-700">
                    Enter 10–15 digits including country code.
                  </span>
                )}
                <span className="font-mono tabular-nums shrink-0">
                  {currency === 'USD' ? 'Default +1' : 'Default +91'}
                </span>
              </div>
            </div>
          </div>

          {/* PDF Attachment Toggle */}
          <div className="p-3.5 rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] space-y-3">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-[#C8102E] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#14204A]">
                    Attach official voucher PDF
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] font-mono truncate mt-0.5">
                    {pdfFilenamePreview} · {PAPER_FORMAT_LABELS[paperFormat]}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={attachPdf}
                disabled={isBusy}
                onChange={(e) => setAttachPdf(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
              />
            </label>

            {attachPdf && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#D8E0EE]/80">
                <span className="text-[11px] text-[#5C6B8A]">PDF paper layout</span>
                <div className="inline-flex items-center gap-1">
                  {(Object.keys(PAPER_FORMAT_LABELS) as VoucherPaperFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      disabled={isBusy}
                      onClick={() => setPaperFormat(fmt)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                        paperFormat === fmt
                          ? 'bg-[#1B2A5E] text-white'
                          : 'bg-white text-[#44537A] border border-[#D8E0EE] hover:text-[#14204A]'
                      }`}
                    >
                      {PAPER_FORMAT_LABELS[fmt]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label
              title={
                hidePricesLocked
                  ? 'Prices, rates, and values are locked hidden by Access Control policy'
                  : 'Omit prices, rates, and monetary totals from both the WhatsApp text and attached PDF'
              }
              className={`flex items-center justify-between gap-3 pt-2 border-t border-[#D8E0EE]/80 text-xs ${
                hidePricesLocked ? 'opacity-85 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-[#14204A]">
                {hidePricesLocked ? (
                  <Lock className="w-3.5 h-3.5 text-[#1B2A5E] shrink-0" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-[#44537A] shrink-0" />
                )}
                <span>
                  {hidePricesLocked
                    ? 'Hide prices, rates & values (Locked)'
                    : 'Hide prices, rates & values in PDF & message'}
                </span>
              </span>
              <input
                type="checkbox"
                checked={effectiveHidePrices}
                disabled={isBusy || hidePricesLocked}
                onChange={(e) => {
                  if (hidePricesLocked) return;
                  const next = e.target.checked;
                  setDrawerHidePrices(next);
                  if (voucher.kind !== 'pricelist') {
                    saveHidePricesPreference(next);
                  }
                }}
                className="h-4 w-4 rounded border-stone-300 text-[#1B2A5E] focus:ring-[#1B2A5E]"
              />
            </label>
          </div>

          {/* Editable Message Textarea */}
          {!useTemplate && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="wa-message-body"
                  className="text-xs font-medium text-[#14204A]"
                >
                  {attachPdf ? 'Message / PDF Caption' : 'WhatsApp Message'}
                </label>
                <div className="flex items-center gap-3 text-[11px]">
                  {messageText !== defaultMessage && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setMessageText(defaultMessage)}
                      className="inline-flex items-center gap-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                  <span className="font-mono tabular-nums text-[#5C6B8A]">
                    {messageText.length} / 4096
                  </span>
                </div>
              </div>
              <textarea
                id="wa-message-body"
                rows={10}
                maxLength={4096}
                disabled={isBusy}
                value={messageText}
                onChange={(e) => {
                  setMessageText(e.target.value);
                  setSendError(null);
                }}
                className="w-full px-3 py-2.5 text-xs leading-relaxed font-mono rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E] resize-y"
              />
              {willSplitCaption && (
                <p className="text-[11px] text-[#5C6B8A]">
                  Over 1,024 characters: Meta Cloud API will deliver the PDF first, followed
                  immediately by this full text summary so nothing is truncated.
                </p>
              )}
            </div>
          )}

          {/* Collapsible Meta Approved Template Mode */}
          <div className="border-t border-[#D8E0EE] pt-3">
            <button
              type="button"
              onClick={() => setShowTemplateSection((prev) => !prev)}
              className="flex items-center gap-1.5 text-xs font-medium text-[#44537A] hover:text-[#14204A] cursor-pointer"
            >
              {showTemplateSection ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <span>Approved Template Mode (outside 24-hour window)</span>
            </button>

            {showTemplateSection && (
              <div className="mt-3 p-3.5 rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] space-y-3">
                <label className="flex items-center justify-between gap-2 text-xs text-[#14204A] cursor-pointer">
                  <span className="font-medium">Send using a Meta-approved template</span>
                  <input
                    type="checkbox"
                    checked={useTemplate}
                    disabled={isBusy}
                    onChange={(e) => {
                      setUseTemplate(e.target.checked);
                      setSendError(null);
                    }}
                    className="h-4 w-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
                  />
                </label>

                {useTemplate && (
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="col-span-2">
                      <label
                        htmlFor="wa-template-name"
                        className="block text-[11px] font-medium text-[#44537A] mb-1"
                      >
                        Template Name *
                      </label>
                      <input
                        id="wa-template-name"
                        type="text"
                        value={templateName}
                        disabled={isBusy}
                        onChange={(e) => setTemplateName(e.target.value)}
                        placeholder="e.g. voucher_document_send"
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="wa-template-lang"
                        className="block text-[11px] font-medium text-[#44537A] mb-1"
                      >
                        Language
                      </label>
                      <input
                        id="wa-template-lang"
                        type="text"
                        value={templateLang}
                        disabled={isBusy}
                        onChange={(e) => setTemplateLang(e.target.value)}
                        placeholder="en"
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-[4px] border border-[#D8E0EE] bg-white text-[#14204A] focus:outline-none focus:border-[#C8102E]"
                      />
                    </div>
                    <p className="col-span-3 text-[11px] text-[#5C6B8A]">
                      {attachPdf
                        ? 'Your Meta template must accept a PDF Document header parameter.'
                        : 'Sends your approved Meta template without a document attachment.'}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Inline Error Alert */}
          {sendError && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-800 leading-relaxed flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{sendError}</span>
            </div>
          )}
        </form>

        {/* Sticky Footer Action Bar */}
        <div className="px-5 py-3.5 border-t border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium rounded-[4px] border border-[#D8E0EE] bg-white text-[#44537A] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="whatsapp-cloud-send-form"
            disabled={isBusy || !phoneIsValid}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-[4px] bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {sendStage === 'generating-pdf'
                    ? 'Generating PDF…'
                    : 'Sending via WhatsApp…'}
                </span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>{sentReceipt ? 'Send Again' : 'Send via WhatsApp'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
