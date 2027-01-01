import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatContactPhoneForRole,
  formatFileSize,
  formatIstTimestamp,
  getPartyDisplayName,
  getRolePermissions,
  getTicketPriorityTextClass,
  isStaffRole,
  Party,
  ROLE_LABELS,
  SalesOrder,
  SupportTicket,
  TICKET_DEPARTMENTS,
  TICKET_PRIORITIES,
  TicketAttachment,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '../types';
import {
  deleteCrmAttachmentFile,
  fetchAuthenticatedCrmBlobUrl,
  uploadCrmAttachment,
  validateCrmUploadFile,
} from '../services/crmUploadService';
import { CircleProgress } from './CircleProgress';
import { MentionInput, MentionText } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';
import { type TawkSupportContext } from './TawkWidgetController';

interface TicketsViewProps {
  role: UserRole;
  tickets: SupportTicket[];
  parties: Party[];
  orders: SalesOrder[];
  selectedTicketId: string | null;
  onSelectTicket: (ticketId: string | null) => void;
  onOpenNewTicket: (prefill?: { partyId?: string; orderRef?: string }) => void;
  onOpenOrder: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onUpdateStatus: (ticket: SupportTicket, status: TicketStatus) => Promise<void>;
  onUpdateAdminFields: (
    ticket: SupportTicket,
    updates: {
      status?: TicketStatus;
      priority?: TicketPriority;
      department?: string;
      resolutionSummary?: string;
    }
  ) => Promise<void>;
  onResolveByParty: (ticket: SupportTicket) => Promise<void>;
  onDeleteTicket: (ticket: SupportTicket) => Promise<void>;
  onUploadAttachments: (
    ticket: SupportTicket,
    attachments: TicketAttachment[]
  ) => Promise<void>;
  onReply: (
    ticket: SupportTicket,
    text: string,
    attachments?: TicketAttachment[]
  ) => Promise<void>;
  onCopyTicketSummary: (ticket: SupportTicket) => void;
  mentionParticipants?: MentionParticipant[];
  tawkLiveSupportEnabled?: boolean;
  onOpenLiveSupport?: (ctx: TawkSupportContext) => void;
}

const AuthenticatedAttachmentCard: React.FC<{
  attachment: TicketAttachment;
  onPreview: (attachment: TicketAttachment) => void;
}> = ({ attachment, onPreview }) => {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (attachment.kind === 'photo') {
      fetchAuthenticatedCrmBlobUrl(attachment.url)
        .then((url) => {
          if (!active) {
            URL.revokeObjectURL(url);
            return;
          }
          createdUrl = url;
          setThumbUrl(url);
        })
        .catch(() => {
          // Thumbnail fallback handled silently
        });
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.kind, attachment.url]);

  return (
    <button
      type="button"
      onClick={() => onPreview(attachment)}
      className="group text-left border border-slate-200 hover:border-blue-300 rounded-md bg-white overflow-hidden transition-colors flex items-center gap-2.5 p-2"
    >
      {attachment.kind === 'photo' ? (
        thumbUrl ? (
          <img
            src={thumbUrl}
            alt={attachment.name}
            className="w-11 h-11 rounded object-cover border border-slate-200 shrink-0"
          />
        ) : (
          <div className="w-11 h-11 rounded bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
            <ImageIcon className="w-4 h-4 text-blue-600" />
          </div>
        )
      ) : (
        <div className="w-11 h-11 rounded bg-rose-50 border border-rose-100 flex items-center justify-center shrink-0">
          <FileText className="w-4 h-4 text-rose-600" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-slate-900 truncate group-hover:text-blue-700">
          {attachment.name}
        </div>
        <div className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
          {attachment.kind === 'pdf' ? 'PDF' : 'PHOTO'} ·{' '}
          {formatFileSize(attachment.size)}
        </div>
        <div className="text-[10px] text-slate-400 truncate">
          {attachment.uploadedBy}
        </div>
      </div>
      <Eye className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0 mr-1" />
    </button>
  );
};

const AttachmentPreviewModal: React.FC<{
  attachment: TicketAttachment | null;
  onClose: () => void;
}> = ({ attachment, onClose }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment) return;
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBlobUrl(null);

    fetchAuthenticatedCrmBlobUrl(attachment.url)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setBlobUrl(url);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Unable to load attachment.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment]);

  if (!attachment) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">
              {attachment.name}
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              {attachment.kind === 'pdf' ? 'PDF Document' : 'Image Photo'} ·{' '}
              {formatFileSize(attachment.size)} · Uploaded by {attachment.uploadedBy}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {blobUrl && (
              <a
                href={blobUrl}
                download={attachment.name}
                className="btn-primary px-3 py-1.5 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close attachment preview"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#F4F6FA] flex items-center justify-center p-4 min-h-[360px]">
          {loading ? (
            <div className="text-xs text-slate-500">Loading document securely...</div>
          ) : error ? (
            <div className="text-xs text-rose-600">{error}</div>
          ) : blobUrl ? (
            attachment.kind === 'photo' ? (
              <img
                src={blobUrl}
                alt={attachment.name}
                className="max-w-full max-h-[74vh] object-contain rounded border border-slate-200 bg-white"
              />
            ) : (
              <iframe
                src={blobUrl}
                title={attachment.name}
                className="w-full h-[74vh] bg-white border border-slate-200 rounded"
              />
            )
          ) : null}
        </div>
      </div>
    </div>
  );
};

export const TicketsView: React.FC<TicketsViewProps> = ({
  role,
  tickets,
  parties,
  orders,
  selectedTicketId,
  onSelectTicket,
  onOpenNewTicket,
  onOpenOrder,
  onOpenPartyProfile,
  onUpdateStatus,
  onUpdateAdminFields,
  onResolveByParty,
  onDeleteTicket,
  onUploadAttachments,
  onReply,
  onCopyTicketSummary,
  mentionParticipants = [],
  tawkLiveSupportEnabled = false,
  onOpenLiveSupport,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TicketStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TicketPriority>('ALL');
  const [partyFilter, setPartyFilter] = useState<'ALL' | string>('ALL');
  const [replyText, setReplyText] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<TicketAttachment[]>([]);
  const [uploadingReplyFile, setUploadingReplyFile] = useState(false);
  const [uploadingTicketFile, setUploadingTicketFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] =
    useState<TicketAttachment | null>(null);
  const [resolutionDraft, setResolutionDraft] = useState('');
  const [savingResolution, setSavingResolution] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [resolvingByClient, setResolvingByClient] = useState(false);

  const ticketFileInputRef = useRef<HTMLInputElement | null>(null);
  const replyFileInputRef = useRef<HTMLInputElement | null>(null);

  const perms = getRolePermissions(role);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      const tPriority = t.priority || 'Normal';
      if (priorityFilter !== 'ALL' && tPriority !== priorityFilter) return false;
      if (perms.isStaff && partyFilter !== 'ALL' && t.partyId !== partyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.partyName.toLowerCase().includes(q) ||
        (t.orderRef || '').toLowerCase().includes(q) ||
        (t.department || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, search, statusFilter, priorityFilter, partyFilter, perms.isStaff]);

  const activeTicket = useMemo(() => {
    if (selectedTicketId) {
      const found = filteredTickets.find((t) => t.id === selectedTicketId);
      if (found) return found;
    }
    return filteredTickets[0] || null;
  }, [filteredTickets, selectedTicketId]);

  useEffect(() => {
    if (activeTicket) {
      setResolutionDraft(activeTicket.resolutionSummary || '');
      setConfirmDelete(false);
      setUploadError(null);
      setReplyAttachments([]);
    }
  }, [activeTicket?.id, activeTicket?.resolutionSummary]);

  const linkedOrder = useMemo(() => {
    if (!activeTicket?.orderRef) return null;
    return (
      orders.find(
        (o) =>
          o.globalOrderNumber === activeTicket.orderRef ||
          o.partyOrderNumber === activeTicket.orderRef
      ) || null
    );
  }, [activeTicket, orders]);

  const openCount = tickets.filter((t) => t.status === 'Open').length;
  const inProgressCount = tickets.filter((t) => t.status === 'In Progress').length;
  const resolvedCount = tickets.filter((t) => t.status === 'Resolved').length;
  const resolutionPct =
    tickets.length > 0 ? Math.round((resolvedCount / tickets.length) * 100) : 0;

  async function handleDirectTicketUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (ticketFileInputRef.current) ticketFileInputRef.current.value = '';
    if (!activeTicket || files.length === 0) return;

    const existingCount = (activeTicket.attachments || []).length;
    const remaining = Math.max(0, 20 - existingCount);
    if (remaining === 0) {
      setUploadError('This ticket already has the maximum of 20 attachments.');
      return;
    }

    setUploadError(null);
    setUploadingTicketFile(true);
    const uploadedList: TicketAttachment[] = [];
    try {
      for (const file of files.slice(0, remaining)) {
        const err = validateCrmUploadFile(file);
        if (err) {
          setUploadError(err);
          continue;
        }
        const uploaded = await uploadCrmAttachment(
          file,
          activeTicket.partyPortalGmail || ''
        );
        uploadedList.push(uploaded);
      }
      if (uploadedList.length > 0) {
        await onUploadAttachments(activeTicket, uploadedList);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to upload file.'
      );
    } finally {
      setUploadingTicketFile(false);
    }
  }

  async function handleReplyFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (replyFileInputRef.current) replyFileInputRef.current.value = '';
    if (!activeTicket || files.length === 0) return;

    const remaining = Math.max(0, 5 - replyAttachments.length);
    if (remaining === 0) {
      setUploadError('Attach up to 5 files per reply.');
      return;
    }

    setUploadError(null);
    setUploadingReplyFile(true);
    try {
      for (const file of files.slice(0, remaining)) {
        const err = validateCrmUploadFile(file);
        if (err) {
          setUploadError(err);
          continue;
        }
        const uploaded = await uploadCrmAttachment(
          file,
          activeTicket.partyPortalGmail || ''
        );
        setReplyAttachments((prev) => [...prev, uploaded]);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to upload attachment.'
      );
    } finally {
      setUploadingReplyFile(false);
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTicket || (!replyText.trim() && replyAttachments.length === 0)) {
      return;
    }
    const text = replyText.trim();
    const filesToSend = [...replyAttachments];
    setSendingReply(true);
    setReplyText('');
    setReplyAttachments([]);
    try {
      await onReply(activeTicket, text, filesToSend);
    } finally {
      setSendingReply(false);
    }
  }

  async function handleSaveResolution(markResolved: boolean) {
    if (!activeTicket) return;
    setSavingResolution(true);
    try {
      await onUpdateAdminFields(activeTicket, {
        resolutionSummary: resolutionDraft.trim(),
        ...(markResolved ? { status: 'Resolved' as TicketStatus } : {}),
      });
    } finally {
      setSavingResolution(false);
    }
  }

  function getStatusColor(status: TicketStatus): string {
    if (status === 'Resolved') return 'text-emerald-700';
    if (status === 'In Progress') return 'text-blue-600';
    return 'text-amber-700';
  }

  const canUploadToActiveTicket =
    Boolean(activeTicket) && (perms.isStaff || activeTicket?.status !== 'Resolved');

  return (
    <div className="space-y-6">
      {/* 4-Column Flat CRM KPI Strip with CircleProgress */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-white">
        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs text-slate-500">Open Tickets</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-amber-700">
            {openCount}
          </div>
          <div className="text-xs text-slate-500">Awaiting first action</div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs text-slate-500">In Progress</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-blue-600">
            {inProgressCount}
          </div>
          <div className="text-xs text-slate-500">Active CRM threads</div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs text-slate-500">Resolved</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700">
            {resolvedCount}
          </div>
          <div className="text-xs text-slate-500">Closed requests</div>
        </div>

        <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
          <CircleProgress
            percentage={resolutionPct}
            size={48}
            strokeWidth={4}
            label="Resolution Rate"
            sublabel={`${resolvedCount} of ${tickets.length} tickets`}
          />
        </div>
      </section>

      {/* Toolbar: Search, Filters & Generate CRM Ticket CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticket #, order SO#, subject..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="inline-flex items-center p-0.5 bg-[#F4F6FA] border border-slate-200 rounded-md">
            {(['ALL', 'Open', 'In Progress', 'Resolved'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 font-medium shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'ALL' ? 'All' : st}
              </button>
            ))}
          </div>

          <select
            value={priorityFilter}
            onChange={(e) =>
              setPriorityFilter(e.target.value as 'ALL' | TicketPriority)
            }
            aria-label="Filter by priority"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
          >
            <option value="ALL">All Priorities</option>
            {TICKET_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {perms.isStaff && parties.length > 0 && (
            <select
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value)}
              aria-label="Filter by party"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 max-w-[190px]"
            >
              <option value="ALL">All Parties</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {getPartyDisplayName(p)} ({p.code})
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenNewTicket()}
          disabled={parties.length === 0}
          className="btn-primary px-3.5 py-2 text-xs shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Generate CRM Ticket
        </button>
      </div>

      {/* Empty State vs Two-Pane CRM Workspace */}
      {tickets.length === 0 ? (
        <div className="arcline-surface py-14 px-6 text-center space-y-3">
          <div className="text-sm font-semibold text-[#14204A]">
            {role === 'client'
              ? 'No CRM support tickets raised yet'
              : 'No CRM tickets in the queue'}
          </div>
          <p className="text-xs text-[#5C6B8A] max-w-md mx-auto leading-relaxed">
            {role === 'client'
              ? 'Generate a CRM ticket to request GST invoices, LR / Bilty scans, ledger statements, shade cards, or upload fabric photos & PDFs directly from your portal.'
              : 'Tickets raised by parties from their Gmail Client Portal will appear here in real time.'}
          </p>
          <button
            type="button"
            onClick={() => onOpenNewTicket()}
            disabled={parties.length === 0}
            className="btn-primary px-4 py-2 text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Generate First CRM Ticket
          </button>
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="border border-slate-200 rounded-lg bg-white py-12 px-6 text-center space-y-2">
          <div className="text-xs text-slate-600">
            No CRM tickets match the current search or filter criteria.
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('ALL');
              setPriorityFilter('ALL');
              setPartyFilter('ALL');
            }}
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Pane: CRM Ticket Queue */}
          <div className="lg:col-span-5 border border-slate-200 rounded-lg bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-[#F4F6FA] flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">CRM Ticket Queue</span>
              <span className="font-mono tabular-nums text-slate-500">
                {filteredTickets.length}{' '}
                {filteredTickets.length === 1 ? 'ticket' : 'tickets'}
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredTickets.map((ticket) => {
                const isActive = activeTicket?.id === ticket.id;
                const priority = ticket.priority || 'Normal';
                const fileCount = (ticket.attachments || []).length;
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => onSelectTicket(ticket.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors space-y-1.5 ${
                      isActive ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono tabular-nums font-semibold text-blue-600 shrink-0">
                          {ticket.ticketNumber}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`font-medium shrink-0 ${getTicketPriorityTextClass(
                            priority
                          )}`}
                        >
                          {priority}
                        </span>
                      </div>
                      <span
                        className={`font-medium shrink-0 ${getStatusColor(
                          ticket.status
                        )}`}
                      >
                        {ticket.status}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {ticket.subject}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">
                        {onOpenPartyProfile ? (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenPartyProfile({
                                partyId: ticket.partyId,
                                partyName: ticket.partyName,
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                onOpenPartyProfile({
                                  partyId: ticket.partyId,
                                  partyName: ticket.partyName,
                                });
                              }
                            }}
                            title={`Open ${ticket.partyName} profile`}
                            className="font-bold font-sans text-slate-800 hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                          >
                            {ticket.partyName}
                          </span>
                        ) : (
                          <span className="font-bold font-sans text-slate-800">
                            {ticket.partyName}
                          </span>
                        )}
                        {ticket.orderRef ? ` · ${ticket.orderRef}` : ''}
                      </span>
                      <span className="font-mono tabular-nums shrink-0 inline-flex items-center gap-2">
                        {fileCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-blue-600">
                            <Paperclip className="w-3 h-3" />
                            {fileCount}
                          </span>
                        )}
                        <span>
                          {ticket.replies.length}{' '}
                          {ticket.replies.length === 1 ? 'msg' : 'msgs'}
                        </span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Pane: Active CRM Ticket Inspector & Conversation */}
          {activeTicket && (
            <div className="lg:col-span-7 border border-slate-200 rounded-lg bg-white overflow-hidden">
              {/* Ticket Header */}
              <div className="p-5 border-b border-slate-200 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums font-semibold text-blue-600">
                        {activeTicket.ticketNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{activeTicket.category}</span>
                      {activeTicket.department && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeTicket.department}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium ${getTicketPriorityTextClass(
                          activeTicket.priority || 'Normal'
                        )}`}
                      >
                        {activeTicket.priority || 'Normal'} Priority
                      </span>
                    </div>

                    <h2 className="text-base font-semibold text-slate-900">
                      {activeTicket.subject}
                    </h2>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      {onOpenPartyProfile ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPartyProfile({
                              partyId: activeTicket.partyId,
                              partyName: activeTicket.partyName,
                            })
                          }
                          title={`Open ${activeTicket.partyName} profile`}
                          className="font-bold font-sans text-slate-800 hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer"
                        >
                          {activeTicket.partyName}
                          {activeTicket.partyCode ? ` (${activeTicket.partyCode})` : ''}
                        </button>
                      ) : (
                        <span className="font-bold font-sans text-slate-800">
                          {activeTicket.partyName}
                          {activeTicket.partyCode ? ` (${activeTicket.partyCode})` : ''}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>Raised by {activeTicket.raisedByName}</span>
                      {activeTicket.contactPhone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {formatContactPhoneForRole(activeTicket.contactPhone, role)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopyTicketSummary(activeTicket)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy Ref
                    </button>

                    {role === 'client' && activeTicket.status !== 'Resolved' && (
                      <button
                        type="button"
                        disabled={resolvingByClient}
                        onClick={async () => {
                          setResolvingByClient(true);
                          try {
                            await onResolveByParty(activeTicket);
                          } finally {
                            setResolvingByClient(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 disabled:opacity-50 rounded-md whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {resolvingByClient ? 'Closing...' : 'Mark Resolved'}
                      </button>
                    )}

                    {role === 'client' && activeTicket.status === 'Resolved' && (
                      <span className="text-xs font-medium text-emerald-700">
                        Resolved
                      </span>
                    )}
                  </div>
                </div>

                {/* Linked Order & Admin Controls Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center gap-2 text-slate-600">
                    <span className="text-slate-500">Linked Order:</span>
                    {linkedOrder ? (
                      <button
                        type="button"
                        onClick={() => onOpenOrder(linkedOrder.id)}
                        className="inline-flex items-center gap-1 font-mono font-medium text-blue-600 hover:underline"
                      >
                        {linkedOrder.globalOrderNumber} ({linkedOrder.partyOrderNumber})
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : activeTicket.orderRef ? (
                      <span className="font-mono text-slate-800">
                        {activeTicket.orderRef}
                      </span>
                    ) : (
                      <span className="text-slate-400">General Account</span>
                    )}
                  </div>

                  {perms.canManageTicketMeta && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={activeTicket.status}
                        onChange={(e) =>
                          onUpdateStatus(activeTicket, e.target.value as TicketStatus)
                        }
                        aria-label="Ticket status"
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                      >
                        <option value="Open">Open</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Resolved">Resolved</option>
                      </select>

                      <select
                        value={activeTicket.priority || 'Normal'}
                        onChange={(e) =>
                          onUpdateAdminFields(activeTicket, {
                            priority: e.target.value as TicketPriority,
                          })
                        }
                        aria-label="Ticket priority"
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                      >
                        {TICKET_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>

                      <select
                        value={activeTicket.department || 'General CRM'}
                        onChange={(e) =>
                          onUpdateAdminFields(activeTicket, {
                            department: e.target.value,
                          })
                        }
                        aria-label="Ticket department"
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                      >
                        {TICKET_DEPARTMENTS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Ticket Body */}
              <div className="p-5 space-y-5">
                {activeTicket.description && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-700">
                      Issue Description
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed bg-[#F4F6FA] p-3.5 rounded-md border border-slate-200 whitespace-pre-wrap">
                      <MentionText
                        text={activeTicket.description}
                        participants={mentionParticipants}
                      />
                    </p>
                  </div>
                )}

                {/* Photos & PDFs Section */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700 inline-flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                      Photos &amp; PDF Documents
                      <span className="font-mono text-slate-400">
                        ({(activeTicket.attachments || []).length})
                      </span>
                    </span>
                    {canUploadToActiveTicket && (
                      <>
                        <input
                          ref={ticketFileInputRef}
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={handleDirectTicketUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingTicketFile}
                          onClick={() => ticketFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md whitespace-nowrap"
                        >
                          <Upload className="w-3.5 h-3.5 text-blue-600" />
                          {uploadingTicketFile ? 'Uploading...' : 'Upload Photo / PDF'}
                        </button>
                      </>
                    )}
                  </div>

                  {uploadError && (
                    <div className="px-3 py-2 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-700 flex items-center justify-between gap-2">
                      <span>{uploadError}</span>
                      <button
                        type="button"
                        onClick={() => setUploadError(null)}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {(activeTicket.attachments || []).length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(activeTicket.attachments || []).map((att) => (
                        <AuthenticatedAttachmentCard
                          key={att.id}
                          attachment={att}
                          onPreview={setPreviewAttachment}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 bg-[#F4F6FA] border border-slate-200 rounded-md px-3.5 py-2.5">
                      No photos or PDF documents uploaded on this ticket yet.
                    </div>
                  )}
                </div>

                {/* Resolution Summary (Admin/Super Admin Editable / Read-Only when present) */}
                {perms.canManageTicketMeta ? (
                  <div className="space-y-2 p-3.5 bg-[#F4F6FA] border border-slate-200 rounded-md">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-700">
                        CRM Resolution Note (Visible to Party)
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {activeTicket.partyPortalGmail || 'Portal Gmail not linked'}
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={resolutionDraft}
                      onChange={(e) => setResolutionDraft(e.target.value)}
                      placeholder="Add invoice reference, LR tracking details, or final CRM resolution summary..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                    />
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={savingResolution}
                        onClick={() => handleSaveResolution(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md"
                      >
                        Save Note
                      </button>
                      {activeTicket.status !== 'Resolved' && (
                        <button
                          type="button"
                          disabled={savingResolution}
                          onClick={() => handleSaveResolution(true)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-md"
                        >
                          Save &amp; Mark Resolved
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  activeTicket.resolutionSummary && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-emerald-700">
                        Resolution Summary
                      </div>
                      <p className="text-xs text-slate-700 bg-emerald-50/50 border border-emerald-200 p-3.5 rounded-md whitespace-pre-wrap">
                        {activeTicket.resolutionSummary}
                      </p>
                    </div>
                  )
                )}

                {/* CRM Conversation Thread */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      CRM Activity &amp; Replies
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {activeTicket.replies.length}{' '}
                      {activeTicket.replies.length === 1 ? 'message' : 'messages'}
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-md p-3.5 space-y-2.5 max-h-64 overflow-y-auto">
                    {activeTicket.replies.map((reply, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-md text-xs ${
                          isStaffRole(reply.role)
                            ? 'bg-blue-50/70 text-slate-800 ml-6'
                            : 'bg-[#F4F6FA] text-slate-800 mr-6'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-1">
                          <span className="font-medium text-slate-700 inline-flex flex-wrap items-baseline gap-1.5">
                            <span>{reply.sender}</span>
                            {reply.senderUsername && (
                              <span className="font-mono text-[10px] font-medium text-[#A51931]">
                                @{reply.senderUsername}
                              </span>
                            )}
                            <span className="font-normal text-slate-400">
                              · {isStaffRole(reply.role) ? ROLE_LABELS[reply.role] : 'Party Portal'}
                            </span>
                          </span>
                          <span className="font-mono">
                            {formatIstTimestamp(reply.sentAtIso || reply.time, reply.time)}
                          </span>
                        </div>
                        <p className="leading-relaxed whitespace-pre-wrap">
                          <MentionText
                            text={reply.text}
                            participants={mentionParticipants}
                          />
                        </p>
                        {reply.attachments && reply.attachments.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {reply.attachments.map((att) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => setPreviewAttachment(att)}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 bg-white hover:border-blue-300 text-[11px] text-slate-700 max-w-[220px]"
                              >
                                {att.kind === 'pdf' ? (
                                  <FileText className="w-3 h-3 text-rose-600 shrink-0" />
                                ) : (
                                  <ImageIcon className="w-3 h-3 text-blue-600 shrink-0" />
                                )}
                                <span className="truncate">{att.name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {!perms.isStaff ? (
                    <div className="border border-[#D8E0EE] bg-[#F8FAFD] rounded-md px-3.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-[#14204A]">
                          Live Support for {activeTicket.ticketNumber}
                        </div>
                        <p className="text-[11px] text-[#5C6B8A]">
                          {tawkLiveSupportEnabled
                            ? 'Continue this support conversation directly in Live Support with your ticket reference attached automatically.'
                            : 'Live Support is currently offline. Please contact our support office directly.'}
                        </p>
                      </div>
                      {tawkLiveSupportEnabled && onOpenLiveSupport && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLiveSupport({
                              entityType: 'ticket',
                              reference: activeTicket.ticketNumber,
                              partyName: activeTicket.partyName,
                              status: activeTicket.status,
                              summary: `${activeTicket.ticketNumber} · ${activeTicket.subject} (${activeTicket.priority})`,
                            })
                          }
                          className="btn-primary px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Chat on Live Support</span>
                        </button>
                      )}
                    </div>
                  ) : perms.isStaff || activeTicket.status !== 'Resolved' ? (
                    <div className="space-y-2">
                      {replyAttachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {replyAttachments.map((att) => (
                            <div
                              key={att.id}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-blue-200 bg-blue-50/50 text-[11px] text-slate-700 max-w-[220px]"
                            >
                              {att.kind === 'pdf' ? (
                                <FileText className="w-3 h-3 text-rose-600 shrink-0" />
                              ) : (
                                <ImageIcon className="w-3 h-3 text-blue-600 shrink-0" />
                              )}
                              <span className="truncate">{att.name}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyAttachments((prev) =>
                                    prev.filter((item) => item.id !== att.id)
                                  );
                                  deleteCrmAttachmentFile(att.id).catch(() => {});
                                }}
                                aria-label={`Remove ${att.name}`}
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <form onSubmit={handleSendReply} className="flex gap-2">
                        <input
                          ref={replyFileInputRef}
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={handleReplyFileSelect}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingReplyFile}
                          onClick={() => replyFileInputRef.current?.click()}
                          title="Attach Photo or PDF"
                          aria-label="Attach Photo or PDF to reply"
                          className="inline-flex items-center justify-center px-2.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 rounded-md text-slate-600 shrink-0"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                        </button>
                        <MentionInput
                          maxLength={500}
                          value={replyText}
                          onChange={setReplyText}
                          participants={mentionParticipants}
                          ariaLabel="Ticket reply message"
                          placeholder={
                            uploadingReplyFile
                              ? 'Uploading attachment...'
                              : 'Reply to party… type @ to tag workforce, admin, or party'
                          }
                          className="px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600 bg-white"
                        />
                        <button
                          type="submit"
                          disabled={
                            sendingReply ||
                            uploadingReplyFile ||
                            (!replyText.trim() && replyAttachments.length === 0)
                          }
                          className="btn-primary px-3.5 py-2 text-xs"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Send Reply
                        </button>
                      </form>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 bg-[#F4F6FA] border border-slate-200 rounded-md px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span>
                        This CRM ticket is marked Resolved. Need further help?
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNewTicket({
                            partyId: activeTicket.partyId,
                            orderRef: activeTicket.orderRef,
                          })
                        }
                        className="font-medium text-blue-600 hover:underline whitespace-nowrap"
                      >
                        Generate follow-up ticket
                      </button>
                    </div>
                  )}
                </div>

                {/* Super Admin Delete Action */}
                {perms.canDeleteTickets && (
                  <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 text-xs text-rose-600 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete ticket
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-rose-700 font-medium">
                          Delete {activeTicket.ticketNumber}?
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteTicket(activeTicket);
                            setConfirmDelete(false);
                          }}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded font-medium"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-2.5 py-1 border border-slate-300 rounded text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* In-App Authenticated Photo & PDF Viewer Modal */}
      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
};

