import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CreateTicketInput,
  formatFileSize,
  getDefaultDepartmentForCategory,
  getPartyDisplayName,
  Party,
  SalesOrder,
  TICKET_CATEGORIES,
  TICKET_DEPARTMENTS,
  TICKET_PRIORITIES,
  TicketAttachment,
  TicketPriority,
  UserRole,
} from '../types';
import {
  deleteCrmAttachmentFile,
  uploadCrmAttachment,
  validateCrmUploadFile,
} from '../services/crmUploadService';
import { type TawkSupportContext } from './TawkWidgetController';

interface NewTicketModalProps {
  open: boolean;
  onClose: () => void;
  role: UserRole;
  parties: Party[];
  orders: SalesOrder[];
  initialPartyId?: string;
  initialOrderRef?: string;
  isAgentPortal?: boolean;
  tawkLiveSupportEnabled?: boolean;
  onOpenLiveSupport?: (ctx: TawkSupportContext) => void;
  onCreateTicket: (
    input: CreateTicketInput,
    options?: { openTawkLiveChat?: boolean }
  ) => Promise<void>;
}

const CRM_QUICK_TEMPLATES: Array<{
  label: string;
  category: string;
  priority: TicketPriority;
  subjectPrefix: string;
}> = [
  {
    label: 'Dispatch Update',
    category: 'Order Dispatch Delay',
    priority: 'High',
    subjectPrefix: 'Dispatch timeline & bale status request',
  },
  {
    label: 'GST Invoice Copy',
    category: 'GST Tax Invoice Copy',
    priority: 'Normal',
    subjectPrefix: 'Requesting GST Tax Invoice PDF',
  },
  {
    label: 'LR / Bilty Copy',
    category: 'LR / Bilty Copy & Tracking',
    priority: 'Normal',
    subjectPrefix: 'Need transporter LR / Bilty scan',
  },
  {
    label: 'Ledger / SOA',
    category: 'Ledger Statement / SOA',
    priority: 'Normal',
    subjectPrefix: 'Account Ledger Statement required',
  },
  {
    label: 'Quality / Shade',
    category: 'Quality / Shade Discrepancy',
    priority: 'Urgent',
    subjectPrefix: 'Fabric shade / quality inspection query',
  },
];

export const NewTicketModal: React.FC<NewTicketModalProps> = ({
  open,
  onClose,
  role,
  parties,
  orders,
  initialPartyId,
  initialOrderRef,
  isAgentPortal = false,
  tawkLiveSupportEnabled = false,
  onOpenLiveSupport,
  onCreateTicket,
}) => {
  const [partyId, setPartyId] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const [category, setCategory] = useState<string>(TICKET_CATEGORIES[0]);
  const [department, setDepartment] = useState<string>(
    getDefaultDepartmentForCategory(TICKET_CATEGORIES[0])
  );
  const [priority, setPriority] = useState<TicketPriority>('Normal');
  const [contactPhone, setContactPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [openTawkAfterSubmit, setOpenTawkAfterSubmit] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showTawkIntegration = role === 'client' && tawkLiveSupportEnabled;

  useEffect(() => {
    if (!open) return;
    const defaultParty =
      parties.find((p) => p.id === initialPartyId) || parties[0] || null;
    setPartyId(defaultParty?.id || '');
    setOrderRef(initialOrderRef || '');
    const defaultCat = initialOrderRef
      ? 'Order Dispatch Delay'
      : TICKET_CATEGORIES[0];
    setCategory(defaultCat);
    setDepartment(getDefaultDepartmentForCategory(defaultCat));
    setPriority('Normal');
    setContactPhone(role === 'super_admin' ? defaultParty?.phone || '' : '');
    setSubject(initialOrderRef ? `Support request for ${initialOrderRef}` : '');
    setDescription('');
    setAttachments([]);
    setOpenTawkAfterSubmit(true);
    setPreviewUrls((prev) => {
      Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
      return {};
    });
    setErrorMsg(null);
  }, [open, initialPartyId, initialOrderRef, parties, role]);

  useEffect(() => {
    return () => {
      Object.values(previewUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [previewUrls]);

  const selectedParty = useMemo(
    () => parties.find((p) => p.id === partyId) || parties[0] || null,
    [parties, partyId]
  );

  const partyOrders = useMemo(() => {
    if (!selectedParty) return orders;
    return orders.filter((o) => o.partyId === selectedParty.id);
  }, [orders, selectedParty]);

  if (!open) return null;

  function applyTemplate(tpl: (typeof CRM_QUICK_TEMPLATES)[number]) {
    setCategory(tpl.category);
    setDepartment(getDefaultDepartmentForCategory(tpl.category));
    setPriority(tpl.priority);
    setSubject(
      orderRef ? `${tpl.subjectPrefix} (${orderRef})` : tpl.subjectPrefix
    );
  }

  function handlePartyChange(nextPartyId: string) {
    setPartyId(nextPartyId);
    const nextParty = parties.find((p) => p.id === nextPartyId);
    if (nextParty) {
      setContactPhone(role === 'super_admin' ? nextParty.phone || '' : '');
      if (orderRef) {
        const stillMatches = orders.some(
          (o) => o.partyId === nextParty.id && o.globalOrderNumber === orderRef
        );
        if (!stillMatches) setOrderRef('');
      }
    }
  }

  function handleCategoryChange(nextCategory: string) {
    setCategory(nextCategory);
    setDepartment(getDefaultDepartmentForCategory(nextCategory));
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 10 - attachments.length);
    if (remainingSlots === 0) {
      setErrorMsg('Maximum 10 photos/PDFs can be attached when creating a ticket.');
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    setErrorMsg(null);
    setUploadingFiles(true);

    try {
      for (const file of toProcess) {
        const validationError = validateCrmUploadFile(file);
        if (validationError) {
          setErrorMsg(validationError);
          continue;
        }
        const uploaded = await uploadCrmAttachment(
          file,
          selectedParty?.portalGmail || ''
        );
        setAttachments((prev) => [...prev, uploaded]);
        if (uploaded.kind === 'photo') {
          const localUrl = URL.createObjectURL(file);
          setPreviewUrls((prev) => ({ ...prev, [uploaded.id]: localUrl }));
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to upload selected file.'
      );
    } finally {
      setUploadingFiles(false);
    }
  }

  async function handleRemoveAttachment(att: TicketAttachment) {
    setAttachments((prev) => prev.filter((item) => item.id !== att.id));
    setPreviewUrls((prev) => {
      if (prev[att.id]) {
        URL.revokeObjectURL(prev[att.id]);
        const next = { ...prev };
        delete next[att.id];
        return next;
      }
      return prev;
    });
    await deleteCrmAttachmentFile(att.id).catch(() => {});
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedParty) {
      setErrorMsg('No party account available to raise a CRM ticket.');
      return;
    }
    if (!subject.trim()) {
      setErrorMsg('Please enter a ticket subject.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onCreateTicket(
        {
          party: selectedParty,
          orderRef,
          category,
          department,
          priority,
          contactPhone: contactPhone.trim(),
          subject: subject.trim(),
          description: description.trim(),
          attachments,
        },
        showTawkIntegration
          ? { openTawkLiveChat: openTawkAfterSubmit }
          : undefined
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to generate CRM ticket.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              Generate CRM Support Ticket
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {selectedParty
                ? `Ref format TKT-${selectedParty.code}-XXXX · ${getPartyDisplayName(selectedParty)}`
                : 'Log a structured support or document request'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CRM ticket modal"
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-5 space-y-4 text-xs overflow-y-auto"
        >
          {errorMsg && (
            <div className="px-3 py-2 rounded-md border border-rose-200 bg-rose-50 text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Direct Live Support Shortcut for Quick Queries (Client Portals) */}
          {showTawkIntegration && onOpenLiveSupport && (
            <div className="px-3.5 py-2.5 rounded-md border border-[#D8E0EE] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="font-semibold text-[#14204A]">
                  Need an immediate reply without waiting?
                </div>
                <div className="text-[11px] text-[#5C6B8A]">
                  Start a Tawk.to Live Support chat now, or raise a tracked CRM ticket below (auto-synced to Live Support).
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onOpenLiveSupport({
                    entityType: 'ticket',
                    reference: orderRef || (selectedParty ? `PARTY-${selectedParty.code}` : 'CRM-INQUIRY'),
                    partyName: selectedParty ? getPartyDisplayName(selectedParty) : '',
                    category,
                    department,
                    priority,
                    orderRef,
                    status: 'Live Support Pre-Ticket',
                    summary: subject.trim() || `${category} (${department})`,
                  });
                  onClose();
                }}
                className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#C8102E]" />
                <span>Chat Live Now</span>
              </button>
            </div>
          )}

          {/* Quick CRM Presets */}
          <div>
            <div className="font-medium text-slate-700 mb-1.5">
              Quick CRM Presets
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CRM_QUICK_TEMPLATES.map((tpl) => {
                const isSelected = category === tpl.category;
                return (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className={`px-2.5 py-1.5 rounded-md border text-xs transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-blue-50 border-blue-200 text-blue-700 font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {tpl.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Party & Callback Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Party Account
              </label>
              {role === 'client' && !isAgentPortal && selectedParty ? (
                <div className="px-3 py-2 border border-slate-200 rounded-md bg-[#F4F6FA] text-slate-800">
                  <div className="font-bold font-sans truncate">
                    {getPartyDisplayName(selectedParty)}{' '}
                    <span className="font-mono font-normal text-blue-600">
                      ({selectedParty.code})
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                    {selectedParty.portalGmail}
                  </div>
                </div>
              ) : (
                <select
                  value={partyId}
                  onChange={(e) => handlePartyChange(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                >
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {getPartyDisplayName(p)} ({p.code})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Callback Phone
              </label>
              <input
                type="text"
                maxLength={30}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+91 98XXX XXXXX"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-slate-900"
              />
            </div>
          </div>

          {/* Category & Department */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Ticket Category
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Assigned Department
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {TICKET_DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Related Order & Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Linked Sales Order (Optional)
              </label>
              <select
                value={orderRef}
                onChange={(e) => setOrderRef(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white font-mono text-slate-900"
              >
                <option value="">General Account / No Specific Order</option>
                {partyOrders.map((o) => (
                  <option key={o.id} value={o.globalOrderNumber}>
                    {o.globalOrderNumber} ({o.partyOrderNumber}) · {o.status}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Priority Level
              </label>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[#F4F6FA] border border-slate-200 rounded-md">
                {TICKET_PRIORITIES.map((p) => {
                  const active = priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? p === 'Urgent'
                            ? 'bg-white text-rose-700 shadow-xs border border-rose-200'
                            : p === 'High'
                            ? 'bg-white text-amber-700 shadow-xs border border-amber-200'
                            : 'bg-white text-blue-700 shadow-xs border border-slate-200'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Subject */}
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Subject *
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Need GST tax invoice & VRL bilty copy for SO-1003"
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Issue Details &amp; Instructions
            </label>
            <textarea
              rows={3}
              maxLength={1200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share bale numbers, shade code, invoice period, or dispatch instructions..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>

          {/* Photo + PDF Attachments */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-medium text-slate-700 inline-flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                Attach Photos or PDFs (Optional)
              </label>
              <span className="text-[11px] text-slate-500">
                JPG, PNG, WEBP, PDF · Max 6 MB each
              </span>
            </div>

            <div className="border border-dashed border-slate-300 rounded-md bg-[#F4F6FA] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] text-slate-600">
                Attach fabric shade photos, damaged bale pictures, PO PDFs, or LR / invoice scans.
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingFiles || attachments.length >= 10}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" />
                {uploadingFiles ? 'Uploading...' : 'Upload Photo / PDF'}
              </button>
            </div>

            {attachments.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2.5 p-2 border border-slate-200 rounded-md bg-white"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {att.kind === 'photo' && previewUrls[att.id] ? (
                        <img
                          src={previewUrls[att.id]}
                          alt={att.name}
                          className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0"
                        />
                      ) : att.kind === 'photo' ? (
                        <div className="w-9 h-9 rounded bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                          <ImageIcon className="w-4 h-4 text-blue-600" />
                        </div>
                      ) : (
                        <div className="w-9 h-9 rounded bg-rose-50 border border-rose-100 flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4 text-rose-600" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-800 truncate">
                          {att.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {att.kind === 'pdf' ? 'PDF' : 'PHOTO'} · {formatFileSize(att.size)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(att)}
                      aria-label={`Remove ${att.name}`}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tawk.to Live Support Handoff Option (Client Portals Only) */}
          {showTawkIntegration && (
            <label className="flex items-start justify-between gap-3 px-3.5 py-2.5 rounded-md border border-[#D8E0EE] bg-[#F8FAFD] cursor-pointer">
              <div>
                <span className="block font-semibold text-[#14204A]">
                  Connect to Tawk.to Live Support immediately after raising ticket
                </span>
                <span className="block text-[11px] text-[#5C6B8A] mt-0.5">
                  Automatically sends your new ticket number, category, priority, and linked order
                  reference to Live Support and opens the chat window.
                </span>
              </div>
              <input
                type="checkbox"
                checked={openTawkAfterSubmit}
                onChange={(e) => setOpenTawkAfterSubmit(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#B8C4DC] text-[#1B2A5E] focus:ring-[#1B2A5E] shrink-0"
              />
            </label>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
            <span className="text-[11px] text-slate-500">
              {showTawkIntegration
                ? 'Ticket number and details sync automatically to Tawk.to Live Support.'
                : role === 'client'
                ? 'Synced instantly with the supplier CRM desk.'
                : 'Visible immediately in the party Client Portal.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingFiles || !selectedParty}
                className="btn-primary px-4 py-2 text-xs whitespace-nowrap"
              >
                {submitting
                  ? 'Generating...'
                  : showTawkIntegration && openTawkAfterSubmit
                  ? 'Raise Ticket & Open Live Chat'
                  : 'Generate CRM Ticket'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

