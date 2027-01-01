import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BellRing,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  Files,
  History,
  Layers,
  MessageSquarePlus,
  PackageX,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  addDaysIso,
  BaleMovement,
  BookmarkTag,
  buildLineDispatchEntry,
  computeContiguousItemGroups,
  computeOrderDeadlineSummary,
  computeOrderMetrics,
  CurrencyCode,
  DEFAULT_SUB_QUALITY,
  DispatchReferenceInput,
  formatAllocationModeLabel,
  formatAltQty,
  formatDispatchTimelineNote,
  formatIstTimestamp,
  formatMoney,
  getBookmarkColorScheme,
  getLineNetOrderedQty,
  getLinePendingQty,
  getLineScrappedQty,
  getLocalIsoDate,
  getOrderScrappedMetrics,
  getRolePermissions,
  getStatusTextClass,
  isStaffRole,
  MyDayReminderDraft,
  normalizeIsoDateOnly,
  OrderBookmark,
  OrderDeadlineRevision,
  OrderLineItem,
  OrderStatus,
  PackingAllocation,
  PackingSlip,
  SalesOrder,
  UpdateOrderDeadlineInput,
  UserRole,
} from '../types';
import { CircleProgress } from './CircleProgress';
import {
  VoucherActionButton,
  VoucherQuickAction,
} from './VoucherActionButton';
import { MentionInput, MentionText } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';
import { BaleChalanCombobox } from './BaleChalanCombobox';
import { type TawkSupportContext } from './TawkWidgetController';

interface OrderDetailDrawerProps {
  order: SalesOrder | null;
  role: UserRole;
  currency: CurrencyCode;
  currentUserName?: string;
  baleMovements?: BaleMovement[];
  packingSlips?: PackingSlip[];
  onClose: () => void;
  onAcceptDraft: (order: SalesOrder) => Promise<void>;
  onUpdateOrder: (
    order: SalesOrder,
    patch: {
      lineItems?: OrderLineItem[];
      transport?: string;
      lrNumber?: string;
      invoiceNumber?: string;
      baleCount?: number;
      toleranceClosed?: boolean;
      notes?: string;
      statusOverride?: OrderStatus;
      dispatchMeta?: {
        itemName: string;
        shade: string;
        unit: string;
        prevQty: number;
        nextQty: number;
        baleOrChalan?: string;
      };
    },
    stepLabel: string
  ) => Promise<void>;
  onSendMessage: (order: SalesOrder, text: string) => Promise<void>;
  onCloneOrder: (order: SalesOrder) => Promise<void>;
  onDuplicateInForm?: (order: SalesOrder) => void;
  onDeleteOrder: (order: SalesOrder) => Promise<void>;
  onPrintSlip: (order: SalesOrder, action?: VoucherQuickAction) => void;
  onCopyWhatsApp: (order: SalesOrder) => void;
  onRaiseTicketForOrder: (order: SalesOrder) => void;
  onCreatePackingSlip?: (order: SalesOrder) => void;
  onAssignDuty?: (order: SalesOrder) => void;
  onEditOrder?: (order: SalesOrder) => void;
  linkedPackingSlipCount?: number;
  packingAllocations?: PackingAllocation[];
  onOpenPackingSlip?: (slipId: string) => void;
  onSyncFromDeliveredBales?: (order: SalesOrder) => Promise<void>;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  onRemindInMyDay?: (draft: MyDayReminderDraft) => void;
  onUpdateOrderDeadline?: (
    order: SalesOrder,
    input: UpdateOrderDeadlineInput
  ) => Promise<void>;
  mentionParticipants?: MentionParticipant[];
  tawkLiveSupportEnabled?: boolean;
  onOpenLiveSupport?: (ctx: TawkSupportContext) => void;
  bookmark?: OrderBookmark | null;
  bookmarkTag?: BookmarkTag | null;
  onOpenBookmarkModal?: (order: SalesOrder) => void;
  onOpenScrapOrder?: (order: SalesOrder) => void;
  onOpenRestoreOrder?: (order: SalesOrder) => void;
}

export const OrderDetailDrawer: React.FC<OrderDetailDrawerProps> = ({
  order,
  role,
  currency,
  currentUserName = '',
  baleMovements = [],
  packingSlips = [],
  onClose,
  onAcceptDraft,
  onUpdateOrder,
  onSendMessage,
  onCloneOrder,
  onDuplicateInForm,
  onDeleteOrder,
  onPrintSlip,
  onCopyWhatsApp,
  onRaiseTicketForOrder,
  onCreatePackingSlip,
  onAssignDuty,
  onEditOrder,
  linkedPackingSlipCount = 0,
  packingAllocations = [],
  onOpenPackingSlip,
  onSyncFromDeliveredBales,
  onOpenPartyProfile,
  onOpenItemProfile,
  onRemindInMyDay,
  onUpdateOrderDeadline,
  mentionParticipants = [],
  tawkLiveSupportEnabled = false,
  onOpenLiveSupport,
  bookmark = null,
  bookmarkTag = null,
  onOpenBookmarkModal,
  onOpenScrapOrder,
  onOpenRestoreOrder,
}) => {
  const [messageText, setMessageText] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmCloseOrder, setConfirmCloseOrder] = useState(false);
  const [lineQtyDrafts, setLineQtyDrafts] = useState<Record<number, string>>({});
  const [lineRefDrafts, setLineRefDrafts] = useState<
    Record<number, DispatchReferenceInput>
  >({});
  const [expandedHistoryLines, setExpandedHistoryLines] = useState<
    Record<number, boolean>
  >({});
  const [deadlineEditorOpen, setDeadlineEditorOpen] = useState(false);
  const [deadlineHistoryOpen, setDeadlineHistoryOpen] = useState(false);
  const [draftOrderDueDate, setDraftOrderDueDate] = useState('');
  const [deadlineReason, setDeadlineReason] = useState('');
  const [deadlineError, setDeadlineError] = useState('');
  const [savingDeadline, setSavingDeadline] = useState(false);

  useEffect(() => {
    if (order) {
      setMessageText('');
      setConfirmDelete(false);
      setConfirmCloseOrder(false);
      setLineQtyDrafts({});
      setLineRefDrafts({});
      setExpandedHistoryLines({});
      setDeadlineEditorOpen(false);
      setDeadlineHistoryOpen(false);
      setDraftOrderDueDate(normalizeIsoDateOnly(order.dueDate));
      setDeadlineReason('');
      setDeadlineError('');
    }
  }, [order?.id]);

  if (!order) return null;

  const perms = getRolePermissions(role);
  const deadlineSummary = computeOrderDeadlineSummary(order);
  const deadlineRevisions: OrderDeadlineRevision[] = Array.isArray(order.deadlineHistory)
    ? [...order.deadlineHistory].reverse()
    : [];
  const canManageDeadlines =
    perms.isAdminOrAbove &&
    order.status !== 'Closed' &&
    order.status !== 'Cancelled' &&
    Boolean(onUpdateOrderDeadline);

  const openDeadlineEditor = () => {
    setDraftOrderDueDate(normalizeIsoDateOnly(order.dueDate));
    setDeadlineReason('');
    setDeadlineError('');
    setDeadlineEditorOpen(true);
  };

  const handleSaveDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateOrderDeadline) return;
    const cleanReason = deadlineReason.trim();
    if (cleanReason.length < 5) {
      setDeadlineError('Please enter a reason (at least 5 characters) for this deadline change.');
      return;
    }

    const hasOrderChange =
      (draftOrderDueDate || '').trim() !== normalizeIsoDateOnly(order.dueDate);
    if (!hasOrderChange) {
      setDeadlineError('Change the order deadline before saving.');
      return;
    }

    setSavingDeadline(true);
    setDeadlineError('');
    try {
      await onUpdateOrderDeadline(order, {
        dueDate: (draftOrderDueDate || '').trim(),
        reason: cleanReason,
      });
      setDeadlineEditorOpen(false);
      setDeadlineReason('');
    } catch (err) {
      setDeadlineError(
        err instanceof Error ? err.message : 'Unable to save deadline revision.'
      );
    } finally {
      setSavingDeadline(false);
    }
  };
  const canEditActiveOrder =
    perms.canDispatchWaitingList &&
    (perms.isAdminOrAbove || (order.status !== 'Closed' && order.status !== 'Cancelled'));
  const orderMetrics = computeOrderMetrics(
    order.lineItems,
    order.toleranceClosed,
    {
      type: order.discountType,
      value: order.discountValue,
    },
    {
      transportCharges: order.transportCharges,
      roundOff: order.roundOff,
    }
  );
  const rawPct = orderMetrics.rawPct;
  const pct = orderMetrics.pct;
  const effectivePendingQty = orderMetrics.pendingQty;
  const orderAllocations = packingAllocations.filter((a) => a.orderId === order.id);
  const hasInvoice = Boolean(order.invoiceNumber.trim());
  const hasLR = Boolean(order.lrNumber.trim());
  const canCloseThisOrder =
    perms.canEditInvoicesAndCloseOrders &&
    order.status !== 'Draft' &&
    order.status !== 'Closed' &&
    order.status !== 'Cancelled';
  const canToleranceClose =
    perms.canEditInvoicesAndCloseOrders &&
    order.status !== 'Draft' &&
    order.status !== 'Closed' &&
    !order.toleranceClosed &&
    !orderMetrics.allLinesSettled &&
    rawPct >= 95 &&
    rawPct < 100;

  const scrapMetrics = getOrderScrappedMetrics(order);
  const canScrapThisOrder =
    perms.isAdminOrAbove &&
    Boolean(onOpenScrapOrder) &&
    order.status !== 'Closed' &&
    order.status !== 'Cancelled' &&
    effectivePendingQty > 0;
  const canRestoreThisOrder =
    perms.isAdminOrAbove &&
    Boolean(onOpenRestoreOrder) &&
    scrapMetrics.hasAnyScrap;

  async function handleLineDispatchChange(
    idx: number,
    nextQty: number,
    baleRef?: DispatchReferenceInput
  ) {
    if (!order) return;
    const target = order.lineItems[idx];
    if (!target) return;
    const maxDispatchable = getLineNetOrderedQty(target);
    const clamped = Math.max(
      0,
      Math.min(maxDispatchable, Math.round(nextQty * 100) / 100)
    );
    const cleanRef = (baleRef?.value || '').trim();
    if (clamped === target.dispatchedQty && !cleanRef) return;

    const historyEntry = buildLineDispatchEntry({
      prevDispatchedQty: target.dispatchedQty,
      nextDispatchedQty: clamped,
      baleOrChalan: cleanRef || undefined,
      refType: cleanRef ? baleRef?.refType || 'custom' : undefined,
      refId: cleanRef ? baleRef?.refId : undefined,
      actorName: currentUserName,
      source: 'order_drawer',
    });

    const updatedLines = order.lineItems.map((line, i) =>
      i === idx
        ? {
            ...line,
            dispatchedQty: clamped,
            dispatchEntries: [...(line.dispatchEntries || []), historyEntry],
          }
        : line
    );
    const stepLabel = formatDispatchTimelineNote({
      itemName: target.itemName,
      unit: target.unit,
      prevQty: target.dispatchedQty,
      nextQty: clamped,
      orderedQty: target.orderedQty,
      baleOrChalan: cleanRef || undefined,
    });
    setBusy(true);
    try {
      await onUpdateOrder(
        order,
        {
          lineItems: updatedLines,
          dispatchMeta: {
            itemName: target.itemName,
            shade: target.shade,
            unit: target.unit,
            prevQty: target.dispatchedQty,
            nextQty: clamped,
            baleOrChalan: cleanRef || undefined,
          },
        },
        stepLabel
      );
      setLineQtyDrafts((prev) => {
        if (!(idx in prev)) return prev;
        const next = { ...prev };
        delete next[idx];
        return next;
      });
      setLineRefDrafts((prev) => {
        if (!(idx in prev)) return prev;
        const next = { ...prev };
        delete next[idx];
        return next;
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleLineTolerance(idx: number, settle: boolean) {
    if (!order) return;
    const target = order.lineItems[idx];
    const updatedLines = order.lineItems.map((line, i) => {
      if (i !== idx) return line;
      if (settle) {
        return {
          ...line,
          toleranceSettled: true,
          toleranceReopened: false,
          settlementNote: 'Settled (±5% tolerance)',
        };
      }
      const nextLine: OrderLineItem = {
        ...line,
        toleranceSettled: false,
        toleranceReopened: true,
      };
      delete nextLine.settlementNote;
      return nextLine;
    });
    setBusy(true);
    try {
      await onUpdateOrder(
        order,
        {
          lineItems: updatedLines,
          toleranceClosed: settle ? order.toleranceClosed : false,
        },
        settle
          ? `Short-closed ${target.itemName} under ±5% tolerance`
          : `Reopened balance on ${target.itemName}`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseOrder() {
    if (!order) return;
    setBusy(true);
    try {
      await onUpdateOrder(
        order,
        { statusOverride: 'Closed' },
        'Closed Sales Order manually'
      );
      setConfirmCloseOrder(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendMsg(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !messageText.trim()) return;
    const text = messageText.trim();
    setMessageText('');
    await onSendMessage(order, text);
  }

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/30 flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white h-full border-l border-slate-200 flex flex-col">
        {/* Responsive Header: Title Row + Wrapping Action Toolbar */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 space-y-3 shrink-0 bg-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                <span className="font-mono font-semibold text-slate-900">
                  {order.globalOrderNumber}
                </span>
                <span className="text-slate-300">/</span>
                <span className="font-mono font-medium text-blue-600">
                  {order.partyOrderNumber}
                </span>
                {order.agentOrderNumber && (
                  <>
                    <span className="text-slate-300">/</span>
                    <span
                      title="Separate Agent Order Serial Number"
                      className="font-mono font-semibold text-indigo-700"
                    >
                      {order.agentOrderNumber}
                    </span>
                  </>
                )}
                <span className="text-slate-300">·</span>
                <span className={`text-xs font-medium ${getStatusTextClass(order.status)}`}>
                  {order.status}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {onOpenPartyProfile ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPartyProfile({
                        partyId: order.partyId,
                        partyName: order.partyName,
                      });
                    }}
                    title={`Open ${order.partyName} profile`}
                    className="font-bold font-sans text-slate-800 hover:text-[#C8102E] hover:underline underline-offset-2 cursor-pointer text-left"
                  >
                    {order.partyName}
                  </button>
                ) : (
                  <span className="font-bold font-sans text-slate-800">{order.partyName}</span>
                )}
                <span>· Ordered {order.orderDate}</span>
                {order.dueDate && <span>· Due {order.dueDate}</span>}
                {order.poRef && <span className="font-mono">· PO {order.poRef}</span>}
                {order.bookingStation && (
                  <span>· Station: {order.bookingStation}</span>
                )}
                {(order.submittedByAgentName || order.agentName) && (
                  <span className="text-[#C8102E] font-medium">
                    · Agent: {order.submittedByAgentName || order.agentName}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close order details"
              className="min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {perms.canEditSalesOrders && onEditOrder && (
              <button
                type="button"
                onClick={() => onEditOrder(order)}
                className="btn-primary px-3 py-1.5 text-xs whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Order
              </button>
            )}
            <VoucherActionButton
              label="Voucher"
              title="Print, Share, or Send Sales Order Voucher"
              variant="secondary"
              showWhatsApp
              onAction={(action) => onPrintSlip(order, action)}
            />
            <button
              type="button"
              onClick={() => onRaiseTicketForOrder(order)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50/50 hover:bg-blue-50 rounded-md whitespace-nowrap cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Raise Ticket
            </button>
            <button
              type="button"
              onClick={() => onCopyWhatsApp(order)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Update
            </button>
            {perms.canManagePackingSlips && onCreatePackingSlip && (
              <button
                type="button"
                onClick={() => onCreatePackingSlip(order)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5 text-blue-600" />
                Packing Slip
              </button>
            )}
            {onRemindInMyDay && (
              <button
                type="button"
                onClick={() => {
                  const pendingQty = Math.max(
                    0,
                    (order.totalOrderedQty || 0) - (order.totalDispatchedQty || 0)
                  );
                  onRemindInMyDay({
                    title: `Follow up on ${order.globalOrderNumber} — ${order.partyName}`,
                    notes: [
                      `Sales Order ${order.globalOrderNumber} (${order.partyOrderNumber})`,
                      `Status: ${order.status}`,
                      pendingQty > 0
                        ? `Pending Qty: ${pendingQty.toLocaleString('en-IN')}`
                        : `Total Qty: ${(order.totalOrderedQty || 0).toLocaleString('en-IN')}`,
                      order.dueDate ? `Due: ${order.dueDate}` : '',
                      order.transport ? `Transport: ${order.transport}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · '),
                    priority:
                      order.priority === 'VIP Dispatch'
                        ? 'urgent'
                        : order.priority === 'Urgent'
                          ? 'high'
                          : 'normal',
                    linkedEntityType: 'order',
                    linkedEntityId: order.id,
                    linkedEntityLabel: `${order.globalOrderNumber} · ${order.partyName}`,
                    sourceLabel: `Sales Order ${order.globalOrderNumber}`,
                  });
                }}
                title="Add a linked reminder for this Sales Order in My Day"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#14204A] border border-[#C8102E]/35 bg-[#FDF2F4]/70 hover:bg-[#FDF2F4] hover:border-[#C8102E] rounded-md whitespace-nowrap cursor-pointer transition-colors"
              >
                <BellRing className="w-3.5 h-3.5 text-[#C8102E]" />
                Remind in My Day
              </button>
            )}
            {onOpenBookmarkModal && (() => {
              const bScheme = bookmarkTag
                ? getBookmarkColorScheme(bookmarkTag.colorKey)
                : null;
              return (
                <button
                  type="button"
                  onClick={() => onOpenBookmarkModal(order)}
                  title={
                    bookmarkTag
                      ? `Bookmarked as ${bookmarkTag.name}${bookmark?.note ? ` — ${bookmark.note}` : ''}`
                      : 'Bookmark this Sales Order with a color-coded tag'
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                    bScheme
                      ? `${bScheme.surfaceClass} ${bScheme.borderClass} ${bScheme.textClass}`
                      : 'text-[#14204A] border-[#D8E0EE] bg-white hover:border-[#1B2A5E] hover:bg-[#F8FAFD]'
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${bScheme ? bScheme.iconClass : 'text-[#1B2A5E]'}`}
                    fill={bScheme ? bScheme.hex : 'none'}
                  />
                  <span>{bookmarkTag ? bookmarkTag.name : 'Bookmark'}</span>
                </button>
              );
            })()}
            {perms.isStaff && onAssignDuty && (
              <button
                type="button"
                onClick={() => onAssignDuty(order)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C8102E] border border-amber-200 bg-amber-50/60 hover:bg-amber-50 rounded-md whitespace-nowrap cursor-pointer"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-[#C8102E]" />
                Assign Duty
              </button>
            )}
            {perms.canCreateConfirmedOrders && (
              <button
                type="button"
                onClick={() =>
                  onDuplicateInForm ? onDuplicateInForm(order) : onCloneOrder(order)
                }
                title="Duplicate order into New Sales Order form (Alt+2)"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
              >
                <Files className="w-3.5 h-3.5" />
                Duplicate (Alt+2)
              </button>
            )}
            {canCloseThisOrder && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmCloseOrder((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 rounded-md whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Close this Order
              </button>
            )}
            {canScrapThisOrder && onOpenScrapOrder && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onOpenScrapOrder(order)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#C8102E] border border-[#F5C6CE] bg-[#FFF5F6] hover:bg-[#C8102E] hover:text-white rounded-md whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                Scrap / Cancel
              </button>
            )}
            {canRestoreThisOrder && onOpenRestoreOrder && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onOpenRestoreOrder(order)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[#065F46] border border-[#A7F3D0] bg-[#ECFDF5] hover:bg-[#059669] hover:text-white rounded-md whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Restore
              </button>
            )}
          </div>

          {confirmCloseOrder && canCloseThisOrder && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-emerald-50/80 border border-emerald-200 rounded-md text-xs">
              <span className="text-emerald-900 font-medium">
                Close {order.globalOrderNumber}? This removes it from active waiting lists.
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCloseOrder}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Closing...' : 'Confirm Close'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmCloseOrder(false)}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 rounded text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Draft Acceptance Callout */}
          {order.status === 'Draft' && (
            <div className="p-4 bg-[#F4F6FA] border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-amber-700">
                  {order.submittedByAgentName
                    ? `Agent Order Indent · Pending Confirmation`
                    : `Draft Order · Pending Confirmation`}
                </div>
                <p className="text-xs text-slate-600">
                  Submitted by {order.placedByName}
                  {order.submittedByAgentName
                    ? ` (Agent: ${order.submittedByAgentName})`
                    : ''}
                  . Items remain excluded from the Waiting List until accepted.
                </p>
              </div>
              {perms.canApproveDrafts && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onAcceptDraft(order);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="btn-primary px-3.5 py-1.5 text-xs"
                >
                  Accept &amp; Release Order
                </button>
              )}
            </div>
          )}

          {/* Scrap & Cancellation Audit Summary Card */}
          {(scrapMetrics.hasAnyScrap || (order.scrapHistory && order.scrapHistory.length > 0)) && (
            <div
              className={`rounded-lg border p-3.5 space-y-2.5 ${
                scrapMetrics.isFullCancelled
                  ? 'border-[#F5C6CE] bg-[#FFF5F6]'
                  : scrapMetrics.isPartiallyScrapped
                  ? 'border-amber-200 bg-amber-50/60'
                  : 'border-[#D8E0EE] bg-[#F8FAFD]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${
                      scrapMetrics.isFullCancelled
                        ? 'bg-[#C8102E] text-white'
                        : scrapMetrics.isPartiallyScrapped
                        ? 'bg-amber-600 text-white'
                        : 'bg-[#14204A] text-white'
                    }`}
                  >
                    {scrapMetrics.isFullCancelled ? (
                      <Ban className="w-4 h-4" />
                    ) : (
                      <PackageX className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="text-xs font-bold text-[#14204A]">
                        {scrapMetrics.isFullCancelled
                          ? 'Order Cancelled (100% Scrapped)'
                          : scrapMetrics.isPartiallyScrapped
                          ? `Partial Scrap · ${scrapMetrics.scrappedLineCount} of ${order.lineItems.length} lines`
                          : 'Scrap & Restore Audit History'}
                      </span>
                      {scrapMetrics.totalScrappedQty > 0 && (
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[#C8102E] bg-white border border-[#F5C6CE] px-1.5 py-0.5 rounded">
                          −{scrapMetrics.totalScrappedQty.toLocaleString('en-IN')} qty · −
                          {formatMoney(scrapMetrics.totalScrappedAmount, currency)}
                        </span>
                      )}
                    </div>
                    {order.scrapReason && (
                      <div className="text-xs text-[#475569] mt-1">
                        <span className="font-semibold text-[#14204A]">Reason:</span>{' '}
                        {order.scrapReason}
                        {order.scrappedByName ? ` · By ${order.scrappedByName}` : ''}
                      </div>
                    )}
                  </div>
                </div>

                {canRestoreThisOrder && onOpenRestoreOrder && (
                  <button
                    type="button"
                    onClick={() => onOpenRestoreOrder(order)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-bold bg-[#059669] hover:bg-[#047857] text-white shrink-0 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Restore Order / Qty
                  </button>
                )}
              </div>

              {order.scrapHistory && order.scrapHistory.length > 0 && (
                <div className="border-t border-[#D8E0EE]/80 pt-2 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                    Scrap &amp; Restore Ledger ({order.scrapHistory.length})
                  </div>
                  <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                    {[...order.scrapHistory].reverse().map((ev) => (
                      <div
                        key={ev.id}
                        className="text-[11px] flex flex-wrap items-center justify-between gap-2 bg-white/80 border border-[#E2E8F0] rounded px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <span
                            className={`font-bold ${
                              ev.kind === 'restore'
                                ? 'text-[#059669]'
                                : 'text-[#C8102E]'
                            }`}
                          >
                            {ev.kind === 'restore'
                              ? 'Restored'
                              : ev.kind === 'full_cancel'
                              ? 'Full Cancel'
                              : 'Partial Scrap'}
                          </span>
                          <span className="font-mono tabular-nums text-[#14204A] ml-1.5">
                            {ev.kind === 'restore' ? '+' : '−'}
                            {ev.totalQtyDelta.toLocaleString('en-IN')} qty
                          </span>
                          <span className="text-[#5C6B8A] ml-1.5">· {ev.reason}</span>
                        </div>
                        <span className="text-[10px] text-[#8792A4] whitespace-nowrap">
                          {ev.actorName} · {ev.timestampLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sales Order Deadline Provision & Governed Extension Panel */}
          <div
            className={`rounded-lg border p-3.5 space-y-3 ${
              deadlineSummary.isOverdue
                ? 'border-[#C8102E]/40 bg-rose-50/35'
                : deadlineSummary.isDueSoon
                  ? 'border-amber-300 bg-amber-50/35'
                  : 'border-[#DCE3F1] bg-[#FAFBFD]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    deadlineSummary.isOverdue
                      ? 'bg-[#C8102E] text-white'
                      : deadlineSummary.isDueSoon
                        ? 'bg-amber-600 text-white'
                        : 'bg-[#14204A] text-white'
                  }`}
                >
                  {deadlineSummary.isOverdue ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <CalendarClock className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
                    <span className="text-xs font-bold text-[#14204A]">
                      Order Deadline:{' '}
                      <span className="font-mono tabular-nums">
                        {deadlineSummary.orderDeadlineDate || 'Not set'}
                      </span>
                    </span>
                    {deadlineSummary.urgency !== 'none' &&
                      deadlineSummary.urgency !== 'completed' && (
                        <span
                          className={`text-[11px] font-mono tabular-nums font-semibold ${
                            deadlineSummary.isOverdue
                              ? 'text-[#C8102E]'
                              : deadlineSummary.isDueSoon
                                ? 'text-amber-800'
                                : 'text-[#4B5B7A]'
                          }`}
                        >
                          · {deadlineSummary.label}
                        </span>
                      )}
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span>Order-level delivery deadline</span>
                    {deadlineRevisions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDeadlineHistoryOpen((v) => !v)}
                        className="inline-flex items-center gap-1 font-medium text-[#14204A] hover:text-[#C8102E] cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        <span>
                          {deadlineRevisions.length} revision
                          {deadlineRevisions.length === 1 ? '' : 's'}
                        </span>
                        {deadlineHistoryOpen ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {canManageDeadlines && (
                <button
                  type="button"
                  onClick={() =>
                    deadlineEditorOpen
                      ? setDeadlineEditorOpen(false)
                      : openDeadlineEditor()
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs shrink-0"
                >
                  <Clock className="w-3.5 h-3.5 text-[#C8102E]" />
                  {deadlineEditorOpen ? 'Cancel' : 'Extend / Edit Deadline'}
                </button>
              )}
            </div>

            {/* Admin / Super Admin Extension Editor */}
            {deadlineEditorOpen && canManageDeadlines && (
              <form
                onSubmit={handleSaveDeadline}
                className="pt-3 border-t border-[#DCE3F1] space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#14204A] mb-1">
                      Order-Level Deadline
                    </label>
                    <input
                      type="date"
                      value={draftOrderDueDate}
                      onChange={(e) => setDraftOrderDueDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD6EC] rounded-md text-[#14204A]"
                    />
                    <div className="mt-1.5 flex items-center flex-wrap gap-1">
                      {[7, 15, 30].map((days) => {
                        const todayIso = getLocalIsoDate();
                        const base =
                          draftOrderDueDate && draftOrderDueDate > todayIso
                            ? draftOrderDueDate
                            : todayIso;
                        const extended = addDaysIso(base, days);
                        return (
                          <button
                            key={days}
                            type="button"
                            onClick={() => setDraftOrderDueDate(extended)}
                            className="px-2 py-0.5 text-[10px] font-mono tabular-nums rounded border border-[#CBD6EC] bg-white hover:border-[#14204A] text-[#14204A] cursor-pointer"
                          >
                            +{days}d
                          </button>
                        );
                      })}
                      {draftOrderDueDate && (
                        <button
                          type="button"
                          onClick={() => setDraftOrderDueDate('')}
                          className="text-[10px] text-[#64748B] hover:text-[#C8102E] ml-auto cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#14204A] mb-1">
                      Reason for Deadline Change *
                    </label>
                    <textarea
                      rows={2}
                      value={deadlineReason}
                      onChange={(e) => setDeadlineReason(e.target.value)}
                      maxLength={300}
                      placeholder="Required: explain why this deadline is being extended or adjusted..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD6EC] rounded-md text-[#14204A] placeholder:text-[#8A96AE] focus:outline-none focus:border-[#14204A]"
                    />
                  </div>
                </div>

                {deadlineError && (
                  <div className="text-xs text-[#C8102E] font-medium">
                    {deadlineError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-[#5C6B8A]">
                    Logged to Order Revision History, Activity Timeline &amp; Audit Trail.
                  </span>
                  <button
                    type="submit"
                    disabled={savingDeadline || deadlineReason.trim().length < 5}
                    className="btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
                  >
                    {savingDeadline ? 'Saving...' : 'Save Deadline Revision'}
                  </button>
                </div>
              </form>
            )}

            {/* Collapsible Revision History */}
            {deadlineHistoryOpen && deadlineRevisions.length > 0 && (
              <div className="pt-2.5 border-t border-[#DCE3F1] space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6B8A]">
                  Deadline Revision History
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {deadlineRevisions.map((rev) => (
                    <div
                      key={rev.id}
                      className="px-3 py-2 rounded-md bg-white border border-[#E2E8F4] text-xs space-y-0.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#14204A]">
                          {rev.scope === 'order'
                            ? 'Order Deadline'
                            : `Line #${(rev.lineIndex ?? 0) + 1}${
                                rev.itemName ? ` (${rev.itemName})` : ''
                              }`}
                          :{' '}
                          <span className="font-mono font-normal text-[#64748B]">
                            {rev.previousDate}
                          </span>{' '}
                          →{' '}
                          <span className="font-mono text-[#C8102E]">
                            {rev.newDate}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-[#64748B]">
                          {rev.timestampLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#334155]">
                        Reason: {rev.reason}
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        Updated by {rev.changedByName} ({rev.changedByRole})
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Fulfillment Progress & Closure Summary */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <CircleProgress
              percentage={pct}
              size={64}
              strokeWidth={4.5}
              label={`${order.totalDispatchedQty.toLocaleString()} of ${order.totalOrderedQty.toLocaleString()} units dispatched · ${
                effectivePendingQty > 0
                  ? `Balance Due: ${effectivePendingQty.toLocaleString()}`
                  : orderMetrics.allLinesSettled && rawPct < 100
                    ? 'Settled (±5% tolerance)'
                    : 'Balance Due: 0'
              }`}
              sublabel={(() => {
                if (order.status === 'Closed') {
                  return hasInvoice && hasLR
                    ? 'Order closed · Invoice & LR verified'
                    : 'Order closed';
                }
                const parts: string[] = [];
                if (order.discountAmount && order.discountAmount > 0) {
                  parts.push(
                    `after ${
                      order.discountType === 'percent' && order.discountValue
                        ? `${order.discountValue}% `
                        : ''
                    }discount −${formatMoney(order.discountAmount, currency)}`
                  );
                }
                parts.push('5% GST');
                if (Number(order.transportCharges || 0) > 0) {
                  parts.push(
                    `Transport ${formatMoney(Number(order.transportCharges || 0), currency)}`
                  );
                }
                if (Number(order.roundOff || 0) !== 0) {
                  const ro = Number(order.roundOff || 0);
                  parts.push(
                    `Round Off ${ro > 0 ? '+' : '−'}${formatMoney(Math.abs(ro), currency)}`
                  );
                }
                return `Order total ${formatMoney(order.totalAmount, currency)} (${parts.join(' · ')})`;
              })()}
            />

            <div className="text-xs space-y-1.5 text-right">
              <div className="flex items-center justify-end gap-2 text-slate-700">
                <span className="text-slate-500">Booked Bales:</span>
                {canEditActiveOrder ? (
                  <input
                    type="number"
                    min={0}
                    step="any"
                    defaultValue={order.baleCount || 0}
                    key={`${order.id}-bales-${order.baleCount || 0}`}
                    aria-label="Total Number of Bale"
                    onBlur={async (e) => {
                      const val = Math.max(
                        0,
                        Math.round((Number(e.target.value) || 0) * 100) / 100
                      );
                      if (val !== (order.baleCount || 0)) {
                        setBusy(true);
                        try {
                          await onUpdateOrder(
                            order,
                            { baleCount: val },
                            `Updated Total Number of Bale to ${val}`
                          );
                        } finally {
                          setBusy(false);
                        }
                      }
                    }}
                    className="w-20 px-2 py-0.5 text-xs font-mono tabular-nums text-right border border-slate-300 rounded bg-white text-[#C8102E] font-semibold"
                  />
                ) : (
                  <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                    {(order.baleCount || 0).toLocaleString('en-IN')}{' '}
                    {order.baleCount === 1 ? 'Bale' : 'Bales'}
                  </span>
                )}
              </div>
              <div className="text-slate-600 font-mono tabular-nums text-[11px]">
                Dispatched Bales:{' '}
                <span className="font-semibold text-slate-900">
                  {Number(order.dispatchedBales || 0).toLocaleString('en-IN')}
                </span>
                {(order.baleCount || 0) > 0 && (
                  <span className="text-slate-400">
                    {' '}
                    / {order.baleCount.toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              <div className={hasInvoice ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                {hasInvoice ? `✓ GST Invoice: ${order.invoiceNumber}` : '○ GST Invoice pending'}
              </div>
              <div className={hasLR ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                {hasLR ? `✓ LR / Bilty: ${order.lrNumber}` : '○ LR number pending'}
              </div>
              {canEditActiveOrder &&
                order.status !== 'Draft' &&
                linkedPackingSlipCount > 0 &&
                onSyncFromDeliveredBales && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onSyncFromDeliveredBales(order);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="btn-secondary px-2.5 py-1 text-[11px] mt-1 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3 h-3 text-[#C8102E]" />
                    Sync from Delivered Bales ({linkedPackingSlipCount} slips)
                  </button>
                )}
            </div>
          </div>

          {/* Line Items with Per-Line Circle Progress */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">
                Line Items &amp; Dispatch Progress
              </span>
              {canToleranceClose && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onUpdateOrder(
                        order,
                        { toleranceClosed: true },
                        `Fulfilled under ±5% shortage tolerance (${rawPct}%)`
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Close under ±5% tolerance ({rawPct}%)
                </button>
              )}
            </div>

            <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
              {(() => {
                const orderLineGroups = computeContiguousItemGroups(
                  order.lineItems,
                  (l) => l.itemId || l.itemName.trim()
                );
                return order.lineItems.map((line, idx) => {
                const grp = orderLineGroups[idx];
                const showGroupTotal = Boolean(grp && grp.count > 1 && grp.isLastInGroup);
                const groupSlice = showGroupTotal
                  ? order.lineItems.slice(grp.startIndex, grp.endIndex + 1)
                  : [];
                const groupOrdered = groupSlice.reduce((s, r) => s + (Number(r.orderedQty) || 0), 0);
                const groupDispatched = groupSlice.reduce((s, r) => s + (Number(r.dispatchedQty) || 0), 0);
                const groupAmount = groupSlice.reduce((s, r) => s + (Number(r.amount) || 0), 0);
                const groupBreakdown = groupSlice
                  .map((r) => `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${Number(r.orderedQty) || 0}`)
                  .join(' + ');
                const lineScrappedQty = getLineScrappedQty(line);
                const lineNetOrdered = getLineNetOrderedQty(line);
                const isLineFullyScrapped = lineScrappedQty > 0 && lineNetOrdered <= 0;
                const lineRawPct =
                  lineNetOrdered > 0
                    ? Math.round((line.dispatchedQty / lineNetOrdered) * 100)
                    : 0;
                const isLineToleranceSettled = Boolean(line.toleranceSettled);
                const linePct =
                  order.toleranceClosed || isLineToleranceSettled
                    ? 100
                    : Math.min(100, lineRawPct);
                const rawRemaining = getLinePendingQty(line, false);
                const remaining = getLinePendingQty(line, order.toleranceClosed);
                const canLineShortClose =
                  canEditActiveOrder &&
                  order.status !== 'Draft' &&
                  !isLineToleranceSettled &&
                  !isLineFullyScrapped &&
                  lineRawPct >= 95 &&
                  lineRawPct < 100;

                const draftQtyStr =
                  lineQtyDrafts[idx] !== undefined
                    ? lineQtyDrafts[idx]
                    : String(line.dispatchedQty);
                const parsedDraftQty = Number(draftQtyStr);
                const draftRef = lineRefDrafts[idx];
                const draftRefVal = (draftRef?.value || '').trim();
                const hasQtyChange =
                  draftQtyStr.trim() !== '' &&
                  Number.isFinite(parsedDraftQty) &&
                  parsedDraftQty >= 0 &&
                  Math.round(parsedDraftQty * 100) / 100 !== line.dispatchedQty;
                const canSaveLine =
                  !busy &&
                  !isLineFullyScrapped &&
                  draftQtyStr.trim() !== '' &&
                  Number.isFinite(parsedDraftQty) &&
                  parsedDraftQty >= 0 &&
                  (hasQtyChange || (draftRefVal !== '' && parsedDraftQty > 0));
                const lineHistory = Array.isArray(line.dispatchEntries)
                  ? [...line.dispatchEntries].reverse()
                  : [];
                const showAllHistory = Boolean(expandedHistoryLines[idx]);
                const visibleHistory = showAllHistory
                  ? lineHistory
                  : lineHistory.slice(0, 3);

                return (
                  <React.Fragment key={`${line.itemId}-${idx}`}>
                  <div
                    className={`p-3.5 space-y-2.5 ${
                      isLineFullyScrapped ? 'bg-[#FFF5F6]/55' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <CircleProgress percentage={linePct} size={38} strokeWidth={3} />
                        <div className="min-w-0">
                          {onOpenItemProfile ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenItemProfile({
                                  itemId: line.itemId,
                                  itemName: line.itemName,
                                  sku: line.sku,
                                })
                              }
                              title={`Open ${line.itemName} item profile`}
                              className={`block text-xs font-semibold hover:text-[#C8102E] hover:underline underline-offset-2 truncate text-left cursor-pointer max-w-full ${
                                isLineFullyScrapped
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900'
                              }`}
                            >
                              {line.itemName}
                              {line.subQuality ? (
                                <span className="font-mono font-medium text-[#1B2A5E]">
                                  {' '}
                                  · {line.subQuality}
                                </span>
                              ) : null}
                            </button>
                          ) : (
                            <div
                              className={`text-xs font-medium truncate ${
                                isLineFullyScrapped
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900'
                              }`}
                            >
                              {line.itemName}
                              {line.subQuality ? (
                                <span className="font-mono font-medium text-[#1B2A5E]">
                                  {' '}
                                  · {line.subQuality}
                                </span>
                              ) : null}
                            </div>
                          )}
                          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                            <span>
                              {line.sku}
                              {line.subQuality ? ` · Sub: ${line.subQuality}` : ''} · Shade: {line.shade} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatMoney(line.rate, currency)}/{line.unit}
                              </span>
                            </span>
                            {lineScrappedQty > 0 && (
                              <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                                · {isLineFullyScrapped
                                  ? `Scrapped (${lineScrappedQty} ${line.unit})`
                                  : `−${lineScrappedQty} ${line.unit} scrapped (Net ${lineNetOrdered})`}
                              </span>
                            )}
                            {isLineFullyScrapped ? null : isLineToleranceSettled ? (
                              <span className="font-medium text-teal-700">
                                · Auto-Settled (±5% · {rawRemaining} {line.unit} variance waived)
                              </span>
                            ) : (
                              <span
                                className={`font-mono tabular-nums font-medium ${
                                  remaining > 0 ? 'text-amber-700' : 'text-emerald-700'
                                }`}
                              >
                                · {remaining > 0 ? `Bal Due: ${remaining} ${line.unit}` : 'Settled (0 Due)'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {!(canEditActiveOrder && order.status !== 'Draft' && !isLineFullyScrapped) && (
                        <span className="text-xs font-mono tabular-nums font-medium text-slate-900 shrink-0">
                          {line.dispatchedQty} / {lineNetOrdered} {line.unit}
                          {lineScrappedQty > 0 && (
                            <span className="ml-1 text-[#8792A4] font-normal">
                              (Orig {line.orderedQty})
                            </span>
                          )}
                          {formatAltQty(line) && (
                            <span className="ml-1 text-[#C8102E] font-normal">
                              (= {formatAltQty(line)})
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    {canEditActiveOrder && order.status !== 'Draft' && !isLineFullyScrapped && (
                      <div className="flex flex-wrap items-center gap-2 pl-0 sm:pl-[50px]">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={lineNetOrdered}
                            step="any"
                            disabled={busy}
                            value={draftQtyStr}
                            onChange={(e) =>
                              setLineQtyDrafts((prev) => ({
                                ...prev,
                                [idx]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && canSaveLine) {
                                e.preventDefault();
                                void handleLineDispatchChange(
                                  idx,
                                  parsedDraftQty,
                                  draftRef
                                );
                              }
                            }}
                            aria-label={`Dispatched quantity for ${line.itemName}`}
                            className="arcline-input w-20 min-h-[34px] px-2 py-1 text-xs font-mono tabular-nums text-right bg-white"
                          />
                          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            / {lineNetOrdered} {line.unit}
                            {lineScrappedQty > 0 && (
                              <span className="ml-1 text-[#C8102E]">
                                (Orig {line.orderedQty})
                              </span>
                            )}
                            {formatAltQty(line) && (
                              <span className="ml-1 text-[#C8102E]">
                                (= {formatAltQty(line)})
                              </span>
                            )}
                          </span>
                        </div>

                        <BaleChalanCombobox
                          compact
                          value={draftRef?.value ?? ''}
                          onChange={(nextRef) =>
                            setLineRefDrafts((prev) => ({
                              ...prev,
                              [idx]: nextRef,
                            }))
                          }
                          baleMovements={baleMovements}
                          packingSlips={packingSlips}
                          orderId={order.id}
                          partyId={order.partyId}
                          disabled={busy}
                          placeholder="Bale / Chalan # (opt.)"
                          ariaLabel={`Bale No. or Chalan No. for ${line.itemName}`}
                          className="w-44 sm:w-48"
                        />

                        <button
                          type="button"
                          disabled={!canSaveLine}
                          onClick={() =>
                            handleLineDispatchChange(idx, parsedDraftQty, draftRef)
                          }
                          className="btn-secondary min-h-[34px] px-2.5 py-1 text-xs disabled:opacity-40 whitespace-nowrap"
                        >
                          Save
                        </button>

                        {isLineToleranceSettled ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleLineTolerance(idx, false)}
                            className="px-2.5 py-1 min-h-[34px] text-xs font-medium text-amber-700 hover:bg-amber-50 rounded border border-slate-200 whitespace-nowrap cursor-pointer"
                          >
                            Reopen Balance
                          </button>
                        ) : canLineShortClose ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleLineTolerance(idx, true)}
                            className="px-2.5 py-1 min-h-[34px] text-xs font-medium text-teal-700 hover:bg-teal-50 rounded border border-slate-200 whitespace-nowrap cursor-pointer"
                          >
                            Short-Close (±5%)
                          </button>
                        ) : remaining > 0 ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleLineDispatchChange(idx, line.orderedQty, draftRef)
                            }
                            className="px-2.5 py-1 min-h-[34px] text-xs font-medium text-blue-600 hover:bg-blue-50 rounded border border-slate-200 whitespace-nowrap cursor-pointer"
                          >
                            Ship Full
                          </button>
                        ) : null}
                      </div>
                    )}

                    {lineHistory.length > 0 && (
                      <div className="pl-0 sm:pl-[50px] pt-2 border-t border-slate-100 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-medium text-slate-600">
                            Line Dispatch History ({lineHistory.length})
                          </span>
                          {lineHistory.length > 3 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedHistoryLines((prev) => ({
                                  ...prev,
                                  [idx]: !prev[idx],
                                }))
                              }
                              className="text-[11px] text-[#C8102E] hover:underline cursor-pointer"
                            >
                              {showAllHistory
                                ? 'Show recent'
                                : `Show all ${lineHistory.length}`}
                            </button>
                          )}
                        </div>
                        <div className="space-y-1">
                          {visibleHistory.map((entry) => {
                            const deltaSign = entry.qtyDelta > 0 ? '+' : '';
                            const canJumpSlip =
                              entry.refType === 'packing_slip' &&
                              Boolean(entry.refId) &&
                              Boolean(onOpenPackingSlip);
                            return (
                              <div
                                key={entry.id}
                                className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-600"
                              >
                                <span
                                  className={`font-mono tabular-nums font-semibold ${
                                    entry.qtyDelta > 0
                                      ? 'text-emerald-700'
                                      : entry.qtyDelta < 0
                                        ? 'text-amber-700'
                                        : 'text-slate-700'
                                  }`}
                                >
                                  {entry.qtyDelta !== 0
                                    ? `${deltaSign}${entry.qtyDelta} ${line.unit}`
                                    : `${entry.totalDispatchedAfter} ${line.unit}`}
                                </span>
                                <span className="font-mono tabular-nums text-slate-400">
                                  ({entry.totalDispatchedAfter}/{line.orderedQty})
                                </span>
                                {entry.baleOrChalan && (
                                  <>
                                    <span className="text-slate-300">·</span>
                                    <span className="text-slate-500">
                                      Bale/Chalan:
                                    </span>
                                    {canJumpSlip ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenPackingSlip?.(entry.refId!)
                                        }
                                        className="font-mono tabular-nums font-semibold text-[#C8102E] hover:underline cursor-pointer"
                                      >
                                        {entry.baleOrChalan}
                                      </button>
                                    ) : (
                                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                                        {entry.baleOrChalan}
                                      </span>
                                    )}
                                  </>
                                )}
                                <span className="text-slate-300">·</span>
                                <span className="font-mono tabular-nums text-slate-500">
                                  {entry.timestamp || entry.date}
                                </span>
                                {entry.actorName && (
                                  <>
                                    <span className="text-slate-300">·</span>
                                    <span className="text-slate-500">
                                      {entry.actorName}
                                    </span>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  {showGroupTotal && (
                    <div className="bg-[#EEF2FA]/85 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-[#14204A]">
                          {line.itemName} · {grp.count} Sub-Categories Total
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-[#5C6B8A]">
                          {groupBreakdown}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                        <span className="font-semibold text-[#14204A]">
                          Total: {groupOrdered.toLocaleString('en-IN')} {line.unit}
                        </span>
                        <span className="text-[#5C6B8A]">
                          Disp: {groupDispatched.toLocaleString('en-IN')}
                        </span>
                        <span className="font-semibold text-[#1B2A5E]">
                          {formatMoney(groupAmount, currency)}
                        </span>
                      </div>
                    </div>
                  )}
                  </React.Fragment>
                );
                });
              })()}
            </div>
          </div>

          {/* Allocated Packing Slips Ledger */}
          {orderAllocations.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <Layers className="w-3.5 h-3.5 text-[#C8102E]" />
                  Allocated Packing Slips Ledger
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {orderAllocations.length}{' '}
                  {orderAllocations.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F4F6FA] border-b border-slate-200 text-[11px] font-medium text-slate-500">
                        <th className="py-2 px-3">Packing Slip</th>
                        <th className="py-2 px-3">Quality</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Bales</th>
                        <th className="py-2 px-3 text-right">Settlement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {orderAllocations.map((alloc) => (
                        <tr key={alloc.id}>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {onOpenPackingSlip ? (
                              <button
                                type="button"
                                onClick={() => onOpenPackingSlip(alloc.packingSlipId)}
                                className="inline-flex items-center gap-1 font-mono font-semibold text-[#C8102E] hover:underline"
                              >
                                {alloc.packingSlipNumber}
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="font-mono font-semibold text-slate-900">
                                {alloc.packingSlipNumber}
                              </span>
                            )}
                            <div className="text-[10px] font-mono text-slate-500">
                              {alloc.packingSlipDate} ·{' '}
                              {formatAllocationModeLabel(alloc.allocationMode)}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-800">
                            {onOpenItemProfile && alloc.qualityName ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenItemProfile({ itemName: alloc.qualityName })
                                }
                                title={`Open ${alloc.qualityName} item profile`}
                                className="font-medium text-slate-900 hover:text-[#C8102E] hover:underline underline-offset-2 text-left cursor-pointer"
                              >
                                {alloc.qualityName}
                              </button>
                            ) : (
                              alloc.qualityName
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                            {Number(alloc.allocatedQty).toLocaleString('en-IN')} {alloc.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {Number(alloc.allocatedBales) > 0
                              ? Number(alloc.allocatedBales).toLocaleString('en-IN')
                              : '—'}
                          </td>
                          <td className="py-2 px-3 text-right text-[11px] font-medium whitespace-nowrap">
                            {alloc.settlementEffect === 'settled' ? (
                              <span className="text-emerald-700">Settled 100%</span>
                            ) : alloc.settlementEffect === 'tolerance_settled' ? (
                              <span className="text-teal-700">Auto-Settled (±5%)</span>
                            ) : (
                              <span className="text-slate-600">Partial</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Order Communication Thread */}
          <div className="space-y-2.5">
            <span className="text-xs font-medium text-slate-700 block">
              Order Notes &amp; Messages
            </span>
            {order.notes && (
              <p className="text-xs text-slate-600 bg-[#F4F6FA] px-3 py-2 rounded-md border border-slate-200">
                Instructions: {order.notes}
              </p>
            )}

            <div className="border border-slate-200 rounded-md p-3 space-y-2 max-h-44 overflow-y-auto">
              {order.messages.length === 0 ? (
                <p className="text-xs text-slate-400">No messages on this order yet.</p>
              ) : (
                order.messages.map((msg, i) => (
                  <div
                    key={i}
                    className={`p-2.5 rounded-md text-xs ${
                      isStaffRole(msg.role)
                        ? 'bg-blue-50/70 text-slate-800 ml-6'
                        : 'bg-[#F4F6FA] text-slate-800 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-0.5">
                      <span className="font-medium text-slate-700 inline-flex flex-wrap items-baseline gap-1.5">
                        <span>{msg.sender}</span>
                        {msg.senderUsername && (
                          <span className="font-mono text-[10px] font-medium text-[#A51931]">
                            @{msg.senderUsername}
                          </span>
                        )}
                      </span>
                      <span className="font-mono">
                        {formatIstTimestamp(msg.sentAtIso || msg.time, msg.time)}
                      </span>
                    </div>
                    <p className="leading-relaxed">
                      <MentionText
                        text={msg.text}
                        participants={mentionParticipants}
                      />
                    </p>
                  </div>
                ))
              )}
            </div>

            {!perms.isStaff ? (
              <div className="border border-[#D8E0EE] bg-[#F8FAFD] rounded-md px-3.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-[#14204A]">
                    Live Support for {order.globalOrderNumber}
                  </div>
                  <p className="text-[11px] text-[#5C6B8A]">
                    {tawkLiveSupportEnabled
                      ? 'Customer queries for this order are handled directly in Live Support with your order reference attached.'
                      : 'Live Support is currently offline. Please contact our sales office directly.'}
                  </p>
                </div>
                {tawkLiveSupportEnabled && onOpenLiveSupport && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLiveSupport({
                        entityType: 'order',
                        reference: order.globalOrderNumber,
                        partyName: order.partyName,
                        status: order.status,
                        summary: `Order ${order.globalOrderNumber} · ${order.status} · Pending ${Math.max(0, order.totalOrderedQty - order.totalDispatchedQty)}`,
                      })
                    }
                    className="btn-primary px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>Chat on Live Support</span>
                  </button>
                )}
              </div>
            ) : (
              (perms.isAdminOrAbove || (order.status !== 'Closed' && order.status !== 'Cancelled')) && (
                <form onSubmit={handleSendMsg} className="flex gap-2 items-center">
                  <MentionInput
                    value={messageText}
                    onChange={setMessageText}
                    participants={mentionParticipants}
                    placeholder="Write a dispatch or order message… type @ to tag anyone"
                    ariaLabel="Order message"
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600 bg-white"
                  />
                  <button
                    type="submit"
                    disabled={!messageText.trim()}
                    className="btn-primary px-3.5 py-1.5 text-xs shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </form>
              )
            )}
          </div>

          {/* Step-Wise Activity Log */}
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">Order Activity Log</span>
              <span className="font-mono text-slate-400">
                {order.timeline.length} entries
              </span>
            </div>
            <div className="space-y-2.5">
              {order.timeline.map((step, i) => (
                <div
                  key={i}
                  className="flex items-baseline justify-between gap-3 text-xs pb-2 border-b border-slate-100 last:border-b-0"
                >
                  <div>
                    <div className="text-slate-800">{step.label}</div>
                    <div className="text-[11px] text-slate-400">{step.actor}</div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    {step.timestamp}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Super Admin Danger Action */}
          {perms.canDeleteOrders && (
            <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-rose-600 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete order
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-rose-700 font-medium">
                    Permanently delete {order.globalOrderNumber}?
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteOrder(order)}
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
    </div>
  );
};
