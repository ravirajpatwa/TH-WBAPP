import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  type Agent,
  type BaleMovement,
  type DispatchAlertLogRecord,
  type DispatchAlertRecipientType,
  type DispatchAlertRules,
  type DispatchAlertTriggerType,
  type PackingSlip,
  type Party,
  type SalesOrder,
  isValidEmailAddress,
} from '../types';
import { getGmailAccessToken, requestGmailSendAccessToken } from '../firebase';
import { GmailAuthExpiredError } from '../services/emailInviteService';
import {
  buildAlertDeliveryLogsCsv,
  buildDailyMorningDigest,
  buildOverduePartyReportCsv,
  computeAlertAnalyticsReport,
  computeLiveDispatchAlerts,
  DEFAULT_WHATSAPP_DELAY_TEMPLATE,
  DEFAULT_WHATSAPP_DISPATCH_TEMPLATE,
  DEFAULT_WHATSAPP_MILESTONE_TEMPLATE,
  recordDispatchAlertLog,
  saveDispatchAlertRules,
  sendDailyMorningDigestViaGmail,
  sendDispatchAlertViaGmail,
  type LiveDispatchAlert,
} from '../services/dispatchAlertsService';

interface DispatchAlertsViewProps {
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  parties: Party[];
  agents: Agent[];
  rules: DispatchAlertRules;
  logs: DispatchAlertLogRecord[];
  companyName: string;
  currentUserName: string;
  currentUserEmail: string;
  canManageRules: boolean;
  onSelectOrder: (order: SalesOrder) => void;
  onShowToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type AlertsTab = 'queue' | 'digest' | 'reports' | 'rules';

const TEMPLATE_VARIABLES = [
  '{{partyName}}',
  '{{companyName}}',
  '{{orderNumber}}',
  '{{slipNumber}}',
  '{{bales}}',
  '{{dispatchedQty}}',
  '{{pendingQty}}',
  '{{transport}}',
  '{{lrNumber}}',
  '{{bookingStation}}',
  '{{dueDate}}',
  '{{delayLabel}}',
  '{{status}}',
];

function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatShortDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

export const DispatchAlertsView: React.FC<DispatchAlertsViewProps> = ({
  orders,
  packingSlips,
  baleMovements,
  parties,
  agents,
  rules,
  logs,
  companyName,
  currentUserName,
  currentUserEmail,
  canManageRules,
  onSelectOrder,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<AlertsTab>('queue');
  const [triggerFilter, setTriggerFilter] = useState<'all' | Exclude<DispatchAlertTriggerType, 'daily_digest'>>('all');
  const [unsentOnly, setUnsentOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [waAudienceByAlert, setWaAudienceByAlert] = useState<Record<string, DispatchAlertRecipientType>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sendingAlertId, setSendingAlertId] = useState<string | null>(null);
  const [sendingBatchOverdue, setSendingBatchOverdue] = useState(false);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [gmailConnected, setGmailConnected] = useState<boolean>(() =>
    Boolean(getGmailAccessToken(currentUserEmail))
  );
  const [reconnectingGmail, setReconnectingGmail] = useState(false);

  // Reports log filters
  const [logSearch, setLogSearch] = useState('');
  const [logChannelFilter, setLogChannelFilter] = useState<'all' | 'gmail' | 'whatsapp_copy' | 'failed'>('all');

  // Rules editor state
  const [draftRules, setDraftRules] = useState<DispatchAlertRules>(rules);
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    setDraftRules(rules);
  }, [rules]);

  useEffect(() => {
    setGmailConnected(Boolean(getGmailAccessToken(currentUserEmail)));
  }, [currentUserEmail]);

  const ordersById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  const liveAlerts = useMemo(
    () =>
      computeLiveDispatchAlerts({
        orders,
        packingSlips,
        baleMovements,
        parties,
        agents,
        rules,
        logs,
        companyName,
      }),
    [orders, packingSlips, baleMovements, parties, agents, rules, logs, companyName]
  );

  const morningDigest = useMemo(
    () =>
      buildDailyMorningDigest({
        orders,
        packingSlips,
        baleMovements,
        rules,
        companyName,
      }),
    [orders, packingSlips, baleMovements, rules, companyName]
  );

  const analytics = useMemo(
    () =>
      computeAlertAnalyticsReport({
        orders,
        parties,
        agents,
        rules,
        logs,
      }),
    [orders, parties, agents, rules, logs]
  );

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return liveAlerts.filter((alert) => {
      if (triggerFilter !== 'all' && alert.triggerType !== triggerFilter) return false;
      if (unsentOnly && (alert.alreadyEmailed || alert.alreadyCopiedWa)) return false;
      if (!q) return true;
      return (
        alert.entityRef.toLowerCase().includes(q) ||
        alert.secondaryRef.toLowerCase().includes(q) ||
        alert.partyName.toLowerCase().includes(q) ||
        alert.agentName.toLowerCase().includes(q) ||
        alert.lrNumber.toLowerCase().includes(q) ||
        alert.transport.toLowerCase().includes(q) ||
        alert.title.toLowerCase().includes(q)
      );
    });
  }, [liveAlerts, triggerFilter, unsentOnly, searchQuery]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((log) => {
      if (logChannelFilter === 'gmail' && log.channel !== 'gmail') return false;
      if (logChannelFilter === 'whatsapp_copy' && log.channel !== 'whatsapp_copy') return false;
      if (logChannelFilter === 'failed' && log.status !== 'failed') return false;
      if (!q) return true;
      return (
        log.entityRef.toLowerCase().includes(q) ||
        log.partyName.toLowerCase().includes(q) ||
        log.recipientName.toLowerCase().includes(q) ||
        log.recipientTarget.toLowerCase().includes(q) ||
        log.subject.toLowerCase().includes(q)
      );
    });
  }, [logs, logSearch, logChannelFilter]);

  const unsentOverdueAlerts = useMemo(
    () => liveAlerts.filter((a) => a.triggerType === 'delay_overdue' && !a.alreadyEmailed),
    [liveAlerts]
  );

  const unsentTotalCount = useMemo(
    () => liveAlerts.filter((a) => !a.alreadyEmailed && !a.alreadyCopiedWa).length,
    [liveAlerts]
  );

  const ensureGmailToken = async (): Promise<string | null> => {
    const existing = getGmailAccessToken(currentUserEmail);
    if (existing) {
      setGmailConnected(true);
      return existing;
    }
    setReconnectingGmail(true);
    try {
      const { accessToken } = await requestGmailSendAccessToken(currentUserEmail);
      setGmailConnected(true);
      onShowToast('Gmail connected for automated dispatch and delay alerts.', 'success');
      return accessToken;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect Gmail.';
      if (!msg.toLowerCase().includes('popup-closed')) {
        onShowToast(msg, 'error');
      }
      return null;
    } finally {
      setReconnectingGmail(false);
    }
  };

  const handleCopyWhatsApp = async (
    alert: LiveDispatchAlert,
    recipientType: DispatchAlertRecipientType
  ) => {
    const text = alert.whatsappMessages[recipientType] || alert.whatsappMessages.party;
    try {
      await navigator.clipboard.writeText(text);
      const copyId = `${alert.id}:${recipientType}`;
      setCopiedKey(copyId);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === copyId ? null : prev));
      }, 2200);

      const targetObj = alert.recipients.find((r) => r.type === recipientType);
      await recordDispatchAlertLog({
        dedupeKey: alert.dedupeKey,
        triggerType: alert.triggerType,
        channel: 'whatsapp_copy',
        recipientType,
        recipientName: targetObj?.name || alert.partyName,
        recipientTarget: targetObj?.phone || targetObj?.email || recipientType,
        entityType: alert.entityType,
        entityId: alert.entityId,
        entityRef: alert.entityRef,
        partyName: alert.partyName,
        subject: alert.title,
        messagePreview: text.slice(0, 400),
        status: 'copied',
        autoTriggered: false,
      });
      onShowToast(
        `Copied WhatsApp ${recipientType === 'party' ? 'Buyer Party' : recipientType === 'agent' ? 'Agent' : 'Staff'} message for ${alert.entityRef}.`,
        'success'
      );
    } catch {
      onShowToast('Could not copy to clipboard. Please check browser clipboard permission.', 'error');
    }
  };

  const handleSendAlertGmail = async (alert: LiveDispatchAlert) => {
    setSendingAlertId(alert.id);
    try {
      const token = await ensureGmailToken();
      if (!token) return;

      const result = await sendDispatchAlertViaGmail({
        alert,
        accessToken: token,
        companyName,
        senderName: currentUserName,
        senderEmail: currentUserEmail,
        autoTriggered: false,
      });

      if (result.sentCount > 0) {
        onShowToast(
          `Sent ${result.sentCount} Gmail alert${result.sentCount === 1 ? '' : 's'} for ${alert.entityRef}${result.failedCount > 0 ? ` (${result.failedCount} failed)` : ''}.`,
          'success'
        );
      } else {
        onShowToast(
          result.errors[0] || 'No valid recipient emails enabled for this alert.',
          'error'
        );
      }
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        setGmailConnected(false);
        onShowToast(err.message, 'error');
      } else {
        onShowToast(
          err instanceof Error ? err.message : 'Failed to send Gmail alert.',
          'error'
        );
      }
    } finally {
      setSendingAlertId(null);
    }
  };

  const handleBatchSendOverdueEmails = async () => {
    if (unsentOverdueAlerts.length === 0) {
      onShowToast('All overdue orders have already been emailed today.', 'info');
      return;
    }
    setSendingBatchOverdue(true);
    try {
      const token = await ensureGmailToken();
      if (!token) return;

      let totalSent = 0;
      let totalFailed = 0;
      const batch = unsentOverdueAlerts.slice(0, 15);
      for (const alert of batch) {
        const res = await sendDispatchAlertViaGmail({
          alert,
          accessToken: token,
          companyName,
          senderName: currentUserName,
          senderEmail: currentUserEmail,
          autoTriggered: false,
        });
        totalSent += res.sentCount;
        totalFailed += res.failedCount;
      }
      onShowToast(
        `Overdue batch complete: ${totalSent} Gmail alert${totalSent === 1 ? '' : 's'} sent across ${batch.length} orders${totalFailed > 0 ? ` (${totalFailed} failed)` : ''}.`,
        totalSent > 0 ? 'success' : 'info'
      );
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        setGmailConnected(false);
      }
      onShowToast(
        err instanceof Error ? err.message : 'Batch overdue email send stopped.',
        'error'
      );
    } finally {
      setSendingBatchOverdue(false);
    }
  };

  const handleCopyDigestWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(morningDigest.whatsappBriefing);
      setCopiedKey('daily-digest');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === 'daily-digest' ? null : prev));
      }, 2200);
      await recordDispatchAlertLog({
        dedupeKey: `digest:${morningDigest.dateIso}`,
        triggerType: 'daily_digest',
        channel: 'whatsapp_copy',
        recipientType: 'staff',
        recipientName: 'Internal Staff Group',
        recipientTarget: 'WhatsApp Staff Briefing',
        entityType: 'digest',
        entityId: morningDigest.dateIso,
        entityRef: `Morning Digest (${morningDigest.dateIso})`,
        partyName: 'Internal Staff',
        subject: morningDigest.emailSubject,
        messagePreview: morningDigest.whatsappBriefing.slice(0, 400),
        status: 'copied',
        autoTriggered: false,
      });
      onShowToast('Morning staff WhatsApp briefing copied to clipboard.', 'success');
    } catch {
      onShowToast('Could not copy briefing to clipboard.', 'error');
    }
  };

  const handleSendDigestGmail = async () => {
    setSendingDigest(true);
    try {
      const token = await ensureGmailToken();
      if (!token) return;

      const res = await sendDailyMorningDigestViaGmail({
        digest: morningDigest,
        rules,
        accessToken: token,
        companyName,
        senderName: currentUserName,
        senderEmail: currentUserEmail,
        autoTriggered: false,
      });

      if (res.sentCount > 0) {
        onShowToast(
          `Daily Morning Digest emailed to ${res.sentCount} internal staff address${res.sentCount === 1 ? '' : 'es'}.`,
          'success'
        );
      } else {
        onShowToast(res.errors[0] || 'Could not send Morning Digest.', 'error');
      }
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        setGmailConnected(false);
      }
      onShowToast(
        err instanceof Error ? err.message : 'Failed to send Morning Digest.',
        'error'
      );
    } finally {
      setSendingDigest(false);
    }
  };

  const handleAddStaffEmail = () => {
    const clean = newStaffEmail.trim().toLowerCase();
    if (!isValidEmailAddress(clean)) {
      onShowToast('Enter a valid email address for internal staff alerts.', 'error');
      return;
    }
    if (draftRules.internalStaffEmails.includes(clean)) {
      setNewStaffEmail('');
      return;
    }
    setDraftRules((prev) => ({
      ...prev,
      internalStaffEmails: [...prev.internalStaffEmails, clean],
    }));
    setNewStaffEmail('');
  };

  const handleRemoveStaffEmail = (email: string) => {
    setDraftRules((prev) => ({
      ...prev,
      internalStaffEmails: prev.internalStaffEmails.filter((e) => e !== email),
    }));
  };

  const handleSaveRules = async () => {
    setSavingRules(true);
    try {
      await saveDispatchAlertRules(draftRules);
      onShowToast('Dispatch & delay alert automation rules saved.', 'success');
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : 'Failed to save alert rules.',
        'error'
      );
    } finally {
      setSavingRules(false);
    }
  };

  const triggerCountMap = useMemo(() => {
    let delay = 0;
    let dispatch = 0;
    let milestone = 0;
    for (const a of liveAlerts) {
      if (a.triggerType === 'delay_overdue') delay += 1;
      else if (a.triggerType === 'dispatch_packing') dispatch += 1;
      else if (a.triggerType === 'order_milestone') milestone += 1;
    }
    return { all: liveAlerts.length, delay, dispatch, milestone };
  }, [liveAlerts]);

  const digestSentToday = rules.lastDigestDate === morningDigest.dateIso;

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="arcline-surface p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#14204A] text-white flex items-center justify-center shrink-0">
                <Bell className="w-4.5 h-4.5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#14204A] tracking-tight">
                  Dispatch &amp; Delay Alerts Center
                </h2>
                <p className="text-xs text-[#5C6B8A]">
                  Gmail auto-send + copy-ready WhatsApp templates for Buyer Parties, Sales Agents, and Internal Office Staff.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void ensureGmailToken()}
              disabled={reconnectingGmail}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                gmailConnected
                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]'
                  : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              {reconnectingGmail
                ? 'Connecting Gmail...'
                : gmailConnected
                  ? 'Gmail Auto-Send Active'
                  : 'Connect Gmail to Auto-Send'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyDigestWhatsApp()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#D8E0EE] bg-white text-[#14204A] hover:bg-[#F4F6FA] transition-colors"
            >
              {copiedKey === 'daily-digest' ? (
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#15803D]" />
              )}
              {copiedKey === 'daily-digest' ? 'Briefing Copied' : 'Copy Staff WhatsApp Briefing'}
            </button>

            <button
              type="button"
              onClick={() => void handleSendDigestGmail()}
              disabled={sendingDigest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#14204A] text-white hover:bg-[#1E2E68] disabled:opacity-60 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingDigest
                ? 'Sending Digest...'
                : digestSentToday
                  ? 'Resend Morning Digest'
                  : 'Send Morning Digest'}
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4 pt-4 border-t border-[#E6ECF5]">
          <div className="rounded-lg border border-[#F5C2CB] bg-[#FDF2F4] px-3.5 py-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#A51931] uppercase tracking-wider">
              <span>Overdue &amp; Delayed</span>
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-[#14204A] tabular-nums">
                {analytics.overdueOrderCount + analytics.staleOrderCount}
              </span>
              <span className="text-xs font-semibold text-[#A51931] tabular-nums">
                {formatInr(analytics.totalOverdueValue)} at risk
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] px-3.5 py-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#5C6B8A] uppercase tracking-wider">
              <span>Pending Alerts Queue</span>
              <Clock className="w-3.5 h-3.5 text-[#1D4ED8]" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-[#14204A] tabular-nums">
                {unsentTotalCount}
              </span>
              <span className="text-xs text-[#5C6B8A] tabular-nums">
                {unsentOverdueAlerts.length} overdue unsent
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] px-3.5 py-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#5C6B8A] uppercase tracking-wider">
              <span>Delivered (7 Days)</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-[#14204A] tabular-nums">
                {analytics.logsLast7Days}
              </span>
              <span className="text-xs text-[#5C6B8A] tabular-nums">
                {analytics.gmailSentCount} Gmail · {analytics.whatsappCopiedCount} WA
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] px-3.5 py-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#5C6B8A] uppercase tracking-wider">
              <span>On-Time Dispatch SLA</span>
              <ShieldCheck className="w-3.5 h-3.5 text-[#047857]" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-[#14204A] tabular-nums">
                {analytics.onTimeSlaPercent}%
              </span>
              <span className="text-xs text-[#5C6B8A] tabular-nums">
                {analytics.totalActiveOrders} active orders
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8E0EE] pb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'queue' as const, label: 'Live Alert Queue', count: liveAlerts.length, icon: Bell },
            { id: 'digest' as const, label: 'Daily Morning Digest', count: morningDigest.overdueOrders.length + morningDigest.dueTodayOrders.length, icon: Sparkles },
            { id: 'reports' as const, label: 'Delay & Delivery Reports', count: logs.length, icon: FileSpreadsheet },
            { id: 'rules' as const, label: 'Rules & Templates', icon: Settings2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#14204A] text-white'
                    : 'bg-white text-[#44537A] border border-[#D8E0EE] hover:bg-[#F4F6FA]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-[#EEF2F9] text-[#14204A]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'queue' && unsentOverdueAlerts.length > 0 && (
          <button
            type="button"
            onClick={() => void handleBatchSendOverdueEmails()}
            disabled={sendingBatchOverdue}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#C8102E] text-white hover:bg-[#A51931] disabled:opacity-60 transition-colors"
          >
            <Mail className="w-3.5 h-3.5" />
            {sendingBatchOverdue
              ? 'Sending Overdue Batch...'
              : `Email All Unsent Overdue (${Math.min(15, unsentOverdueAlerts.length)})`}
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: LIVE ALERT QUEUE                                           */}
      {/* ================================================================= */}
      {activeTab === 'queue' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="arcline-surface p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all' as const, label: 'All Triggers', count: triggerCountMap.all },
                { key: 'delay_overdue' as const, label: 'Overdue & Delays', count: triggerCountMap.delay },
                { key: 'dispatch_packing' as const, label: 'Dispatch & LR', count: triggerCountMap.dispatch },
                { key: 'order_milestone' as const, label: 'Order Milestones', count: triggerCountMap.milestone },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTriggerFilter(item.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    triggerFilter === item.key
                      ? 'bg-[#14204A] text-white border-[#14204A]'
                      : 'bg-white text-[#44537A] border-[#D8E0EE] hover:bg-[#F4F6FA]'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="text-[10px] opacity-80 tabular-nums">{item.count}</span>
                </button>
              ))}

              <label className="inline-flex items-center gap-1.5 ml-1 px-2.5 py-1.5 rounded-md border border-[#D8E0EE] bg-[#F8FAFD] text-xs font-medium text-[#14204A] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={unsentOnly}
                  onChange={(e) => setUnsentOnly(e.target.checked)}
                  className="rounded border-[#C5D1E5] text-[#14204A] focus:ring-[#14204A]"
                />
                <span>Unsent Only</span>
              </label>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-[#7A88A8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search order, slip, LR, party, agent..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#D8E0EE] bg-white text-xs text-[#14204A] placeholder:text-[#8C9AB8] focus:outline-none focus:border-[#14204A]"
              />
            </div>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="arcline-surface p-10 text-center">
              <CheckCircle2 className="w-8 h-8 text-[#15803D] mx-auto mb-2" />
              <p className="text-sm font-semibold text-[#14204A]">
                No alerts match your current filter
              </p>
              <p className="text-xs text-[#5C6B8A] mt-1">
                All matching dispatches and orders are either on track or already notified.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAlerts.map((alert) => {
                const selectedAudience: DispatchAlertRecipientType =
                  waAudienceByAlert[alert.id] || 'party';
                const isExpanded = expandedAlertId === alert.id;
                const linkedOrder = alert.orderId ? ordersById.get(alert.orderId) : undefined;
                const copyId = `${alert.id}:${selectedAudience}`;
                const isCopied = copiedKey === copyId;
                const isSending = sendingAlertId === alert.id;
                const enabledEmailCount = alert.recipients.filter(
                  (r) => r.enabledByRule && r.email
                ).length;

                const accentBorder =
                  alert.triggerType === 'delay_overdue'
                    ? alert.severity === 'critical'
                      ? 'border-l-4 border-l-[#C8102E]'
                      : 'border-l-4 border-l-[#D97706]'
                    : alert.triggerType === 'dispatch_packing'
                      ? 'border-l-4 border-l-[#1D4ED8]'
                      : 'border-l-4 border-l-[#047857]';

                return (
                  <div
                    key={alert.id}
                    className={`arcline-surface p-4 ${accentBorder} transition-shadow hover:shadow-sm`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                      {/* Left Info */}
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              alert.triggerType === 'delay_overdue'
                                ? 'bg-[#FDF2F4] text-[#A51931] border border-[#F5C2CB]'
                                : alert.triggerType === 'dispatch_packing'
                                  ? 'bg-[#EFF6FF] text-[#1E40AF] border border-[#BFDBFE]'
                                  : 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                            }`}
                          >
                            {alert.triggerType === 'delay_overdue' ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : alert.triggerType === 'dispatch_packing' ? (
                              <Truck className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            {alert.triggerType === 'delay_overdue'
                              ? 'Delay / Overdue'
                              : alert.triggerType === 'dispatch_packing'
                                ? 'Dispatch & LR'
                                : 'Order Milestone'}
                          </span>

                          {linkedOrder ? (
                            <button
                              type="button"
                              onClick={() => onSelectOrder(linkedOrder)}
                              className="inline-flex items-center gap-1 text-sm font-bold text-[#14204A] hover:text-[#1D4ED8] font-mono"
                            >
                              <span>{alert.entityRef}</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-sm font-bold text-[#14204A] font-mono">
                              {alert.entityRef}
                            </span>
                          )}

                          <span className="text-sm font-semibold text-[#2D3B63] truncate">
                            {alert.partyName}
                          </span>

                          {alert.agentName && (
                            <span className="text-xs text-[#5C6B8A]">
                              · Agent: <strong className="font-medium text-[#14204A]">{alert.agentName}</strong>
                            </span>
                          )}

                          {alert.alreadyEmailed && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F0FDF4] border border-[#BBF7D0] text-[10px] font-semibold text-[#15803D]">
                              <Check className="w-3 h-3" />
                              Emailed {formatShortDateTime(alert.lastEmailedAt)}
                            </span>
                          )}
                          {alert.alreadyCopiedWa && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[10px] font-semibold text-[#1D4ED8]">
                              <Copy className="w-3 h-3" />
                              WA Copied
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-semibold text-[#14204A]">
                          {alert.title}
                          <span className="font-normal text-[#5C6B8A] ml-2">
                            {alert.subtitle}
                          </span>
                        </div>

                        {/* Recipient Targets */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {alert.recipients.map((rec) => (
                            <span
                              key={`${alert.id}-${rec.type}`}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border ${
                                rec.enabledByRule && rec.email
                                  ? 'bg-[#F8FAFD] border-[#D8E0EE] text-[#14204A]'
                                  : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#9CA3AF]'
                              }`}
                              title={rec.email || 'No email configured'}
                            >
                              <Users className="w-3 h-3 shrink-0" />
                              <span className="font-semibold">{rec.label}:</span>
                              <span className="truncate max-w-[160px]">
                                {rec.email || 'No Gmail'}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Right Actions */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="inline-flex items-center rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] p-0.5">
                          {(['party', 'agent', 'staff'] as const).map((aud) => (
                            <button
                              key={aud}
                              type="button"
                              onClick={() =>
                                setWaAudienceByAlert((prev) => ({ ...prev, [alert.id]: aud }))
                              }
                              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                                selectedAudience === aud
                                  ? 'bg-white text-[#14204A] shadow-xs'
                                  : 'text-[#5C6B8A] hover:text-[#14204A]'
                              }`}
                            >
                              {aud === 'party' ? 'Party' : aud === 'agent' ? 'Agent' : 'Staff'}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleCopyWhatsApp(alert, selectedAudience)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7] transition-colors"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5" />
                          )}
                          {isCopied ? 'Copied!' : 'Copy WhatsApp'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSendAlertGmail(alert)}
                          disabled={isSending || enabledEmailCount === 0}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#14204A] text-white hover:bg-[#1E2E68] disabled:opacity-50 transition-colors"
                          title={
                            enabledEmailCount === 0
                              ? 'Add a valid email to the Party, Agent, or Staff list first'
                              : `Send via Gmail to ${enabledEmailCount} recipient group(s)`
                          }
                        >
                          <Mail className="w-3.5 h-3.5" />
                          {isSending
                            ? 'Sending...'
                            : alert.alreadyEmailed
                              ? 'Resend Gmail'
                              : 'Send Gmail'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAlertId((prev) => (prev === alert.id ? null : alert.id))
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#5C6B8A] border border-[#D8E0EE] hover:bg-[#F4F6FA]"
                        >
                          {isExpanded ? 'Hide Preview' : 'Preview'}
                        </button>
                      </div>
                    </div>

                    {/* Expandable WhatsApp + Email Preview */}
                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-[#E6ECF5] grid grid-cols-1 lg:grid-cols-2 gap-3">
                        <div className="rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] p-3">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#15803D]">
                              WhatsApp Template ({selectedAudience})
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyWhatsApp(alert, selectedAudience)}
                              className="text-[11px] font-semibold text-[#15803D] hover:underline"
                            >
                              Copy text
                            </button>
                          </div>
                          <pre className="text-xs text-[#14204A] whitespace-pre-wrap font-sans leading-relaxed">
                            {alert.whatsappMessages[selectedAudience]}
                          </pre>
                        </div>

                        <div className="rounded-lg border border-[#D8E0EE] bg-white p-3">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#14204A] mb-1.5">
                            Gmail Alert Summary
                          </div>
                          <div className="text-xs font-semibold text-[#1D4ED8] mb-2">
                            Subject: {alert.emailSubject}
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                            {alert.detailRows.map((row) => (
                              <React.Fragment key={row.label}>
                                <span className="text-[#5C6B8A]">{row.label}</span>
                                <span className="font-semibold text-[#14204A] truncate">
                                  {row.value}
                                </span>
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: DAILY MORNING DIGEST                                       */}
      {/* ================================================================= */}
      {activeTab === 'digest' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-7 space-y-4">
            {/* Digest Summary Cards */}
            <div className="arcline-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#14204A]">
                    Staff Morning Briefing — {morningDigest.formattedDate}
                  </h3>
                  <p className="text-xs text-[#5C6B8A]">
                    {digestSentToday
                      ? `Digest already emailed today (${morningDigest.dateIso}).`
                      : `Scheduled target hour: ${String(rules.dailyDigestHour).padStart(2, '0')}:00 · Ready to send`}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                    digestSentToday
                      ? 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                      : 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                  }`}
                >
                  {digestSentToday ? 'Sent Today' : 'Pending Today'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-lg bg-[#FDF2F4] border border-[#F5C2CB] p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#A51931]">Overdue</div>
                  <div className="text-xl font-bold text-[#14204A] tabular-nums">
                    {morningDigest.overdueOrders.length}
                  </div>
                </div>
                <div className="rounded-lg bg-[#FFF7ED] border border-[#FED7AA] p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#C2410C]">Urgent</div>
                  <div className="text-xl font-bold text-[#14204A] tabular-nums">
                    {morningDigest.urgentActiveOrders.length}
                  </div>
                </div>
                <div className="rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#1D4ED8]">Due Today</div>
                  <div className="text-xl font-bold text-[#14204A] tabular-nums">
                    {morningDigest.dueTodayOrders.length}
                  </div>
                </div>
                <div className="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] p-2.5">
                  <div className="text-[10px] font-bold uppercase text-[#047857]">Ready Close</div>
                  <div className="text-xl font-bold text-[#14204A] tabular-nums">
                    {morningDigest.readyToCloseOrders.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Overdue Table */}
            <div className="arcline-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6ECF5] flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#A51931]">
                  Overdue Priority Queue ({morningDigest.overdueOrders.length})
                </h4>
                <span className="text-xs font-semibold text-[#14204A] tabular-nums">
                  {formatInr(morningDigest.totalOverdueValue)} at risk
                </span>
              </div>
              {morningDigest.overdueOrders.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#5C6B8A]">
                  Zero overdue orders right now.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAFD] text-[#5C6B8A] border-b border-[#E6ECF5]">
                      <tr>
                        <th className="px-3.5 py-2 text-left font-semibold">Order</th>
                        <th className="px-3.5 py-2 text-left font-semibold">Buyer Party</th>
                        <th className="px-3.5 py-2 text-left font-semibold">Delay</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Pending Qty</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F9]">
                      {morningDigest.overdueOrders.slice(0, 12).map((row) => (
                        <tr
                          key={row.order.id}
                          onClick={() => onSelectOrder(row.order)}
                          className="hover:bg-[#F8FAFD] cursor-pointer"
                        >
                          <td className="px-3.5 py-2.5 font-mono font-bold text-[#14204A]">
                            {row.order.globalOrderNumber}
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-[#2D3B63]">
                            {row.order.partyName}
                          </td>
                          <td className="px-3.5 py-2.5 font-bold text-[#C8102E] tabular-nums">
                            {row.daysOverdue}d overdue
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums text-[#14204A]">
                            {row.pendingQty.toLocaleString('en-IN')}
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-[#14204A]">
                            {formatInr(row.pendingValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Recent Dispatches */}
            <div className="arcline-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6ECF5]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#14204A]">
                  Recent Dispatches Included (Last 48h · {morningDigest.recentDispatches.length})
                </h4>
              </div>
              {morningDigest.recentDispatches.length === 0 ? (
                <div className="p-5 text-center text-xs text-[#5C6B8A]">
                  No packing slips or bale dispatches recorded in the last 48 hours.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAFD] text-[#5C6B8A] border-b border-[#E6ECF5]">
                      <tr>
                        <th className="px-3.5 py-2 text-left font-semibold">Ref</th>
                        <th className="px-3.5 py-2 text-left font-semibold">Party</th>
                        <th className="px-3.5 py-2 text-left font-semibold">LR / Transport</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F9]">
                      {morningDigest.recentDispatches.map((d, idx) => (
                        <tr key={`${d.ref}-${idx}`}>
                          <td className="px-3.5 py-2 font-mono font-semibold text-[#14204A]">
                            {d.ref}
                          </td>
                          <td className="px-3.5 py-2 text-[#2D3B63]">{d.partyName}</td>
                          <td className="px-3.5 py-2 text-[#5C6B8A]">
                            {d.lrNumber} · {d.transport}
                          </td>
                          <td className="px-3.5 py-2 text-right tabular-nums font-semibold text-[#14204A]">
                            {d.bales} Bales · {d.qty.toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right: Copy-Ready WhatsApp & Email Dispatch Panel */}
          <div className="xl:col-span-5 space-y-4">
            <div className="arcline-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#14204A]">
                  Copy-Ready WhatsApp Staff Briefing
                </h4>
                <button
                  type="button"
                  onClick={() => void handleCopyDigestWhatsApp()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] hover:bg-[#DCFCE7]"
                >
                  {copiedKey === 'daily-digest' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'daily-digest' ? 'Copied' : 'Copy Briefing'}
                </button>
              </div>
              <textarea
                readOnly
                value={morningDigest.whatsappBriefing}
                rows={16}
                className="w-full rounded-lg border border-[#D8E0EE] bg-[#F8FAFD] p-3 text-xs font-mono text-[#14204A] leading-relaxed focus:outline-none"
              />
              <div className="rounded-lg border border-[#D8E0EE] bg-white p-3 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6B8A]">
                  Internal Staff Gmail Recipients ({rules.internalStaffEmails.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {rules.internalStaffEmails.map((email) => (
                    <span
                      key={email}
                      className="px-2 py-0.5 rounded bg-[#EEF2F9] text-[11px] font-medium text-[#14204A]"
                    >
                      {email}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleSendDigestGmail()}
                  disabled={sendingDigest}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#14204A] text-white hover:bg-[#1E2E68] disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingDigest
                    ? 'Sending Morning Digest via Gmail...'
                    : `Email Morning Digest to ${rules.internalStaffEmails.length} Staff`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: DELAY & DELIVERY REPORTS                                   */}
      {/* ================================================================= */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          {/* Export Toolbar */}
          <div className="arcline-surface p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#14204A]">
                Delay Exposure &amp; Alert Delivery Reports
              </h3>
              <p className="text-xs text-[#5C6B8A]">
                Track overdue orders by Buyer Party and Sales Agent alongside Gmail and WhatsApp delivery history.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    `overdue-party-report-${morningDigest.dateIso}.csv`,
                    buildOverduePartyReportCsv(analytics)
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D8E0EE] bg-white text-[#14204A] hover:bg-[#F4F6FA]"
              >
                <Download className="w-3.5 h-3.5" />
                Overdue Parties CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadCsvFile(
                    `alert-delivery-logs-${morningDigest.dateIso}.csv`,
                    buildAlertDeliveryLogsCsv(logs)
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D8E0EE] bg-white text-[#14204A] hover:bg-[#F4F6FA]"
              >
                <Download className="w-3.5 h-3.5" />
                Delivery Log CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#14204A] text-white hover:bg-[#1E2E68]"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Report
              </button>
            </div>
          </div>

          {/* Analytics Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Trigger Performance */}
            <div className="arcline-surface p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#14204A]">
                Alert Deliveries by Trigger Type
              </h4>
              <div className="space-y-2.5">
                {analytics.byTrigger.map((row) => {
                  const maxTotal = Math.max(1, ...analytics.byTrigger.map((t) => t.total));
                  const pct = Math.round((row.total / maxTotal) * 100);
                  return (
                    <div key={row.triggerType} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#14204A]">{row.label}</span>
                        <span className="text-[#5C6B8A] tabular-nums">
                          {row.gmailSent} Gmail · {row.whatsappCopied} WA
                          {row.failed > 0 ? ` · ${row.failed} Failed` : ''}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EEF2F9] overflow-hidden">
                        <div
                          className="h-full bg-[#14204A] rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#E6ECF5] grid grid-cols-3 gap-2">
                {analytics.byRecipient.map((rec) => (
                  <div
                    key={rec.recipientType}
                    className="rounded-lg bg-[#F8FAFD] border border-[#E6ECF5] p-2.5 text-center"
                  >
                    <div className="text-[10px] font-semibold uppercase text-[#5C6B8A]">
                      {rec.label}
                    </div>
                    <div className="text-lg font-bold text-[#14204A] tabular-nums mt-0.5">
                      {rec.count}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Overdue by Sales Agent */}
            <div className="arcline-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6ECF5]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#14204A]">
                  Overdue Exposure by Sales Agent
                </h4>
              </div>
              {analytics.overdueByAgent.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#5C6B8A]">
                  No overdue orders across any sales agent.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#F8FAFD] text-[#5C6B8A] border-b border-[#E6ECF5]">
                      <tr>
                        <th className="px-3.5 py-2 text-left font-semibold">Agent</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Parties</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Overdue</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Max Delay</th>
                        <th className="px-3.5 py-2 text-right font-semibold">Value at Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F9]">
                      {analytics.overdueByAgent.map((row) => (
                        <tr key={row.agentName}>
                          <td className="px-3.5 py-2.5 font-semibold text-[#14204A]">
                            {row.agentName}
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums text-[#5C6B8A]">
                            {row.partyCount}
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-[#C8102E]">
                            {row.overdueCount}
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums text-[#A51931]">
                            {row.maxDaysOverdue}d
                          </td>
                          <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-[#14204A]">
                            {formatInr(row.pendingValue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Overdue by Buyer Party Table */}
          <div className="arcline-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E6ECF5] flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#14204A]">
                Overdue Exposure by Buyer Party ({analytics.overdueByParty.length})
              </h4>
              <span className="text-xs text-[#5C6B8A]">
                Sorted by worst delay days &amp; value at risk
              </span>
            </div>
            {analytics.overdueByParty.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5C6B8A]">
                All buyer party orders are currently on schedule.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFD] text-[#5C6B8A] border-b border-[#E6ECF5]">
                    <tr>
                      <th className="px-3.5 py-2 text-left font-semibold">Buyer Party</th>
                      <th className="px-3.5 py-2 text-left font-semibold">Sales Agent</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Overdue Orders</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Max Delay</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Pending Qty</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Pending Value</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Alerts Logged</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F9]">
                    {analytics.overdueByParty.map((row) => (
                      <tr key={row.partyId}>
                        <td className="px-3.5 py-2.5 font-semibold text-[#14204A]">
                          {row.partyName}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#5C6B8A]">{row.agentName}</td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums font-bold text-[#C8102E]">
                          {row.overdueCount}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-[#A51931] font-semibold">
                          {row.maxDaysOverdue}d
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-[#14204A]">
                          {row.pendingQty.toLocaleString('en-IN')}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums font-semibold text-[#14204A]">
                          {formatInr(row.pendingValue)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right tabular-nums text-[#15803D] font-semibold">
                          {row.notifiedCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Delivery Audit Log Table */}
          <div className="arcline-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E6ECF5] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#14204A]">
                  Alert Delivery History ({filteredLogs.length})
                </h4>
                <div className="flex items-center gap-1">
                  {(['all', 'gmail', 'whatsapp_copy', 'failed'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setLogChannelFilter(ch)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        logChannelFilter === ch
                          ? 'bg-[#14204A] text-white border-[#14204A]'
                          : 'bg-white text-[#5C6B8A] border-[#D8E0EE]'
                      }`}
                    >
                      {ch === 'all'
                        ? 'All'
                        : ch === 'gmail'
                          ? 'Gmail'
                          : ch === 'whatsapp_copy'
                            ? 'WhatsApp Copy'
                            : 'Failed'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#7A88A8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Filter history by ref, party, email..."
                  className="w-full pl-8 pr-3 py-1 rounded-lg border border-[#D8E0EE] text-xs text-[#14204A]"
                />
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5C6B8A]">
                No alert deliveries recorded yet. Send a Gmail alert or copy a WhatsApp template from the Live Queue to see history here.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F8FAFD] text-[#5C6B8A] border-b border-[#E6ECF5]">
                    <tr>
                      <th className="px-3.5 py-2 text-left font-semibold">Time</th>
                      <th className="px-3.5 py-2 text-left font-semibold">Channel</th>
                      <th className="px-3.5 py-2 text-left font-semibold">Trigger</th>
                      <th className="px-3.5 py-2 text-left font-semibold">Reference / Party</th>
                      <th className="px-3.5 py-2 text-left font-semibold">Recipient</th>
                      <th className="px-3.5 py-2 text-left font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F9]">
                    {filteredLogs.slice(0, 100).map((log) => (
                      <tr key={log.id}>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-[#5C6B8A] tabular-nums">
                          {formatShortDateTime(log.createdAt)}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              log.channel === 'gmail'
                                ? 'bg-[#EFF6FF] text-[#1E40AF]'
                                : 'bg-[#F0FDF4] text-[#15803D]'
                            }`}
                          >
                            {log.channel === 'gmail' ? 'Gmail' : 'WhatsApp Copy'}
                            {log.autoTriggered ? ' · Auto' : ''}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-[#2D3B63] font-medium">
                          {log.triggerType.replace('_', ' ')}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-mono font-semibold text-[#14204A]">
                            {log.entityRef}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A]">{log.partyName}</div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-[#14204A]">
                            {log.recipientName}{' '}
                            <span className="text-[10px] uppercase text-[#5C6B8A]">
                              ({log.recipientType})
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] truncate max-w-[200px]">
                            {log.recipientTarget}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          {log.status === 'failed' ? (
                            <span
                              className="inline-flex items-center gap-1 text-[#C8102E] font-semibold"
                              title={log.errorMessage}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Failed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {log.status === 'sent' ? 'Sent' : 'Copied'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: AUTOMATION RULES & WHATSAPP TEMPLATES                      */}
      {/* ================================================================= */}
      {activeTab === 'rules' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-6 space-y-4">
            {/* Triggers & Auto-Send */}
            <div className="arcline-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#14204A]">
                  Alert Triggers &amp; Gmail Auto-Send
                </h3>
                {!canManageRules && (
                  <span className="text-[11px] font-semibold text-[#5C6B8A]">
                    Admin / Super Admin editable
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {[
                  {
                    key: 'gmailAutoSend' as const,
                    title: 'Auto-Send Gmail Alerts on Live Events',
                    desc: 'Automatically email enabled recipients when a Packing Slip, Bale LR Dispatch, or Order Milestone is saved (while Gmail is connected).',
                  },
                  {
                    key: 'enableDispatchPacking' as const,
                    title: 'Packing Slip & Bale Dispatched with LR',
                    desc: 'Trigger alerts when packing slips are created or bales are dispatched with LR & transporter details.',
                  },
                  {
                    key: 'enableDelayOverdue' as const,
                    title: 'Overdue Orders & Delayed Pending Dispatches',
                    desc: 'Track active orders past due date or sitting open without dispatch beyond threshold days.',
                  },
                  {
                    key: 'enableOrderMilestone' as const,
                    title: 'Order Confirmed & Status Milestone Changes',
                    desc: 'Trigger updates on order booking and transitions across Partially Shipped, Ready to Close, and Closed.',
                  },
                  {
                    key: 'enableDailyDigest' as const,
                    title: 'Daily Morning Staff Digest',
                    desc: 'Compile overdue, urgent, due-today, and recent dispatches into a morning briefing for internal office staff.',
                  },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start justify-between gap-3 p-3 rounded-lg border border-[#E6ECF5] bg-[#F8FAFD] cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-bold text-[#14204A]">{item.title}</div>
                      <div className="text-[11px] text-[#5C6B8A] mt-0.5">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={!canManageRules}
                      checked={Boolean(draftRules[item.key])}
                      onChange={(e) =>
                        setDraftRules((prev) => ({ ...prev, [item.key]: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-[#C5D1E5] text-[#14204A] focus:ring-[#14204A]"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Recipients & Thresholds */}
            <div className="arcline-surface p-4 space-y-4">
              <h3 className="text-sm font-bold text-[#14204A]">
                Recipients &amp; Delay Thresholds
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { key: 'notifyParty' as const, label: 'Buyer Party' },
                  { key: 'notifyAgent' as const, label: 'Linked Sales Agent' },
                  { key: 'notifyInternalStaff' as const, label: 'Internal Office Staff' },
                ].map((rec) => (
                  <label
                    key={rec.key}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-[#D8E0EE] bg-white text-xs font-semibold text-[#14204A] cursor-pointer"
                  >
                    <span>{rec.label}</span>
                    <input
                      type="checkbox"
                      disabled={!canManageRules}
                      checked={Boolean(draftRules[rec.key])}
                      onChange={(e) =>
                        setDraftRules((prev) => ({ ...prev, [rec.key]: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-[#C5D1E5] text-[#14204A]"
                    />
                  </label>
                ))}
              </div>

              {/* Internal Staff Emails */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#14204A] block">
                  Internal Office Staff Recipient Emails
                </label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    disabled={!canManageRules}
                    value={newStaffEmail}
                    onChange={(e) => setNewStaffEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddStaffEmail();
                      }
                    }}
                    placeholder="office.dispatch@gmail.com"
                    className="flex-1 px-3 py-2 rounded-lg border border-[#D8E0EE] text-xs text-[#14204A]"
                  />
                  <button
                    type="button"
                    disabled={!canManageRules}
                    onClick={handleAddStaffEmail}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-[#14204A] text-white hover:bg-[#1E2E68] disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {draftRules.internalStaffEmails.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EEF2F9] text-xs font-medium text-[#14204A]"
                    >
                      <span>{email}</span>
                      {canManageRules && draftRules.internalStaffEmails.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveStaffEmail(email)}
                          className="text-[#5C6B8A] hover:text-[#C8102E]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              {/* Numeric Thresholds */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#E6ECF5]">
                <div>
                  <label className="text-[11px] font-semibold text-[#5C6B8A] block mb-1">
                    Overdue Grace Days
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    disabled={!canManageRules}
                    value={draftRules.overdueGraceDays}
                    onChange={(e) =>
                      setDraftRules((prev) => ({
                        ...prev,
                        overdueGraceDays: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-[#D8E0EE] text-xs font-semibold text-[#14204A] tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#5C6B8A] block mb-1">
                    Stale Pending Days (0 Dispatch)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    disabled={!canManageRules}
                    value={draftRules.stalePendingDays}
                    onChange={(e) =>
                      setDraftRules((prev) => ({
                        ...prev,
                        stalePendingDays: Math.max(1, Math.min(60, Number(e.target.value) || 5)),
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-[#D8E0EE] text-xs font-semibold text-[#14204A] tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#5C6B8A] block mb-1">
                    Morning Digest Hour (0–23)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    disabled={!canManageRules}
                    value={draftRules.dailyDigestHour}
                    onChange={(e) =>
                      setDraftRules((prev) => ({
                        ...prev,
                        dailyDigestHour: Math.max(0, Math.min(23, Number(e.target.value) || 9)),
                      }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-[#D8E0EE] text-xs font-semibold text-[#14204A] tabular-nums"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right: Copy-Ready WhatsApp Templates */}
          <div className="xl:col-span-6 space-y-4">
            <div className="arcline-surface p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#14204A]">
                    Copy-Ready WhatsApp Message Templates
                  </h3>
                  <p className="text-[11px] text-[#5C6B8A]">
                    Customize wording for Dispatch &amp; LR, Overdue Follow-Up, and Order Milestones.
                  </p>
                </div>
                {canManageRules && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraftRules((prev) => ({
                        ...prev,
                        whatsappDispatchTemplate: DEFAULT_WHATSAPP_DISPATCH_TEMPLATE,
                        whatsappDelayTemplate: DEFAULT_WHATSAPP_DELAY_TEMPLATE,
                        whatsappMilestoneTemplate: DEFAULT_WHATSAPP_MILESTONE_TEMPLATE,
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#D8E0EE] text-[#5C6B8A] hover:text-[#14204A]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Defaults
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1">
                {TEMPLATE_VARIABLES.map((token) => (
                  <span
                    key={token}
                    className="px-1.5 py-0.5 rounded bg-[#F4F6FA] border border-[#E6ECF5] text-[10px] font-mono text-[#44537A]"
                  >
                    {token}
                  </span>
                ))}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-[#14204A] block mb-1">
                    Dispatch &amp; LR WhatsApp Template
                  </label>
                  <textarea
                    rows={5}
                    disabled={!canManageRules}
                    value={draftRules.whatsappDispatchTemplate}
                    onChange={(e) =>
                      setDraftRules((prev) => ({
                        ...prev,
                        whatsappDispatchTemplate: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[#D8E0EE] p-2.5 text-xs font-mono text-[#14204A] leading-relaxed"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#14204A] block mb-1">
                    Overdue &amp; Delayed Dispatch WhatsApp Template
                  </label>
                  <textarea
                    rows={5}
                    disabled={!canManageRules}
                    value={draftRules.whatsappDelayTemplate}
                    onChange={(e) =>
                      setDraftRules((prev) => ({
                        ...prev,
                        whatsappDelayTemplate: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[#D8E0EE] p-2.5 text-xs font-mono text-[#14204A] leading-relaxed"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-[#14204A] block mb-1">
                    Order Milestone WhatsApp Template
                  </label>
                  <textarea
                    rows={5}
                    disabled={!canManageRules}
                    value={draftRules.whatsappMilestoneTemplate}
                    onChange={(e) =>
                      setDraftRules((prev) => ({
                        ...prev,
                        whatsappMilestoneTemplate: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-[#D8E0EE] p-2.5 text-xs font-mono text-[#14204A] leading-relaxed"
                  />
                </div>
              </div>

              {canManageRules && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSaveRules()}
                    disabled={savingRules}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#14204A] text-white hover:bg-[#1E2E68] disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingRules ? 'Saving Rules...' : 'Save Automation Rules & Templates'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
