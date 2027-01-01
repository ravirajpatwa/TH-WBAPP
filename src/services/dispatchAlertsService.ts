import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  computeOrderDeadlineSummary,
  getLocalIsoDate,
  isValidEmailAddress,
  type Agent,
  type BaleMovement,
  type DispatchAlertChannel,
  type DispatchAlertLogRecord,
  type DispatchAlertRecipientType,
  type DispatchAlertRules,
  type DispatchAlertTriggerType,
  type PackingSlip,
  type Party,
  type SalesOrder,
} from '../types';
import { getGmailAccessToken } from '../firebase';
import { apiRequest, emitDbChange, subscribeDbTopic, type Unsubscribe } from './dbClient';
import { GmailAuthExpiredError } from './emailInviteService';

export const DEFAULT_WHATSAPP_DISPATCH_TEMPLATE =
  'Hello {{partyName}},\nDispatch Update from {{companyName}}\nRef: {{orderNumber}} ({{slipNumber}})\nBales: {{bales}} | Qty: {{dispatchedQty}}\nTransport: {{transport}}\nLR No: {{lrNumber}}\nStation: {{bookingStation}}\nThank you for your business.';

export const DEFAULT_WHATSAPP_DELAY_TEMPLATE =
  'Hello {{partyName}},\nOrder Follow-Up from {{companyName}}\nOrder: {{orderNumber}}\nDue Date: {{dueDate}} ({{delayLabel}})\nPending Qty: {{pendingQty}}\nStatus: {{status}}\nOur dispatch desk is prioritizing your pending balance and will share LR details shortly.';

export const DEFAULT_WHATSAPP_MILESTONE_TEMPLATE =
  'Hello {{partyName}},\nOrder Status Update from {{companyName}}\nOrder: {{orderNumber}}\nCurrent Status: {{status}}\nOrdered Qty: {{orderedQty}} | Dispatched: {{dispatchedQty}} | Pending: {{pendingQty}}\nDue Date: {{dueDate}}';

export const DEFAULT_DISPATCH_ALERT_RULES: DispatchAlertRules = {
  id: 'default',
  enableDispatchPacking: true,
  enableDelayOverdue: true,
  enableOrderMilestone: true,
  enableDailyDigest: true,
  gmailAutoSend: true,
  notifyParty: true,
  notifyAgent: true,
  notifyInternalStaff: true,
  internalStaffEmails: [BOOTSTRAPPED_ADMIN_EMAIL],
  overdueGraceDays: 0,
  stalePendingDays: 5,
  dailyDigestHour: 9,
  lastDigestDate: '',
  whatsappDispatchTemplate: DEFAULT_WHATSAPP_DISPATCH_TEMPLATE,
  whatsappDelayTemplate: DEFAULT_WHATSAPP_DELAY_TEMPLATE,
  whatsappMilestoneTemplate: DEFAULT_WHATSAPP_MILESTONE_TEMPLATE,
};

export interface AlertRecipientTarget {
  type: DispatchAlertRecipientType;
  label: string;
  name: string;
  email: string;
  phone: string;
  enabledByRule: boolean;
}

export interface LiveDispatchAlert {
  id: string;
  dedupeKey: string;
  triggerType: Exclude<DispatchAlertTriggerType, 'daily_digest'>;
  severity: 'critical' | 'warning' | 'info';
  entityType: 'order' | 'packing_slip' | 'bale_movement';
  entityId: string;
  entityRef: string;
  secondaryRef: string;
  partyId: string;
  partyName: string;
  agentName: string;
  title: string;
  subtitle: string;
  statusLabel: string;
  delayDays: number;
  pendingQty: number;
  orderedQty: number;
  dispatchedQty: number;
  pendingValue: number;
  balesCount: number;
  transport: string;
  lrNumber: string;
  bookingStation: string;
  dueDate: string;
  eventDate: string;
  recipients: AlertRecipientTarget[];
  emailSubject: string;
  detailRows: Array<{ label: string; value: string }>;
  whatsappMessages: Record<DispatchAlertRecipientType, string>;
  alreadyEmailed: boolean;
  alreadyCopiedWa: boolean;
  lastEmailedAt: string;
  lastCopiedAt: string;
  orderId?: string;
}

export interface DailyMorningDigestSummary {
  dateIso: string;
  formattedDate: string;
  overdueOrders: Array<{
    order: SalesOrder;
    daysOverdue: number;
    pendingQty: number;
    pendingValue: number;
  }>;
  urgentActiveOrders: SalesOrder[];
  dueTodayOrders: SalesOrder[];
  stalePendingOrders: Array<{
    order: SalesOrder;
    ageDays: number;
    pendingQty: number;
  }>;
  readyToCloseOrders: SalesOrder[];
  recentDispatches: Array<{
    ref: string;
    partyName: string;
    date: string;
    bales: number;
    qty: number;
    transport: string;
    lrNumber: string;
  }>;
  totalActiveOrders: number;
  totalPendingQty: number;
  totalOverdueValue: number;
  emailSubject: string;
  whatsappBriefing: string;
}

export interface AlertAnalyticsReport {
  totalActiveOrders: number;
  onTimeSlaPercent: number;
  overdueOrderCount: number;
  staleOrderCount: number;
  totalOverdueValue: number;
  totalPendingQty: number;
  logsLast7Days: number;
  gmailSentCount: number;
  gmailFailedCount: number;
  whatsappCopiedCount: number;
  autoTriggeredCount: number;
  byTrigger: Array<{
    triggerType: DispatchAlertTriggerType;
    label: string;
    gmailSent: number;
    whatsappCopied: number;
    failed: number;
    total: number;
  }>;
  byRecipient: Array<{
    recipientType: DispatchAlertRecipientType;
    label: string;
    count: number;
  }>;
  overdueByParty: Array<{
    partyId: string;
    partyName: string;
    agentName: string;
    overdueCount: number;
    maxDaysOverdue: number;
    pendingQty: number;
    pendingValue: number;
    notifiedCount: number;
  }>;
  overdueByAgent: Array<{
    agentName: string;
    partyCount: number;
    overdueCount: number;
    maxDaysOverdue: number;
    pendingValue: number;
  }>;
}

// =========================================================================
// DB Subscriptions & API Helpers
// =========================================================================

export function subscribeDispatchAlertRules(
  onData: (rules: DispatchAlertRules) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeDbTopic<DispatchAlertRules>(
    ['dispatchAlertRules'],
    () => apiRequest<DispatchAlertRules>('/dispatch-alerts/rules'),
    onData,
    onError,
    60_000
  );
}

export async function saveDispatchAlertRules(
  rules: Partial<DispatchAlertRules>
): Promise<DispatchAlertRules> {
  const saved = await apiRequest<DispatchAlertRules>('/dispatch-alerts/rules', {
    method: 'PUT',
    body: rules,
  });
  emitDbChange(['dispatchAlertRules']);
  return saved;
}

export function subscribeDispatchAlertLogs(
  onData: (logs: DispatchAlertLogRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return subscribeDbTopic<DispatchAlertLogRecord[]>(
    ['dispatchAlertLogs'],
    () => apiRequest<DispatchAlertLogRecord[]>('/dispatch-alerts/logs?limit=300'),
    onData,
    onError,
    60_000
  );
}

export async function recordDispatchAlertLog(payload: {
  dedupeKey: string;
  triggerType: DispatchAlertTriggerType;
  channel: DispatchAlertChannel;
  recipientType: DispatchAlertRecipientType;
  recipientName: string;
  recipientTarget: string;
  entityType: string;
  entityId: string;
  entityRef: string;
  partyName: string;
  subject: string;
  messagePreview: string;
  status: 'sent' | 'copied' | 'failed';
  errorMessage?: string;
  autoTriggered?: boolean;
}): Promise<DispatchAlertLogRecord> {
  const saved = await apiRequest<DispatchAlertLogRecord>('/dispatch-alerts/logs', {
    method: 'POST',
    body: payload,
  });
  emitDbChange(
    payload.triggerType === 'daily_digest' && payload.status === 'sent'
      ? ['dispatchAlertLogs', 'dispatchAlertRules']
      : ['dispatchAlertLogs']
  );
  return saved;
}

// =========================================================================
// Sanitization & MIME Builders (Strict CRLF Stripping + HTML Escaping)
// =========================================================================

function sanitizeHeaderValue(value: string): string {
  return String(value || '')
    .replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ')
    .trim();
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function encodeMimeHeaderUtf8(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sendRawGmailMessage(params: {
  accessToken: string;
  to: string;
  subject: string;
  plainText: string;
  htmlBody: string;
}): Promise<{ messageId: string }> {
  const toEmail = sanitizeHeaderValue(params.to).toLowerCase();
  if (!isValidEmailAddress(toEmail)) {
    throw new Error(`Invalid recipient email: ${toEmail || '(empty)'}`);
  }
  const subject = sanitizeHeaderValue(params.subject || 'OrderBook Dispatch Alert');
  const boundary = `orderbook_alert_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;

  const mime = [
    `To: ${toEmail}`,
    `Subject: ${encodeMimeHeaderUtf8(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.plainText.replace(/\r?\n/g, '\r\n'),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.htmlBody,
    '',
    `--${boundary}--`,
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(mime);

  const response = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (response.status === 401 || response.status === 403) {
    const errBody = await response.json().catch(() => null);
    const errMsg =
      (errBody as { error?: { message?: string } } | null)?.error?.message || '';
    if (response.status === 401 || errMsg.toLowerCase().includes('insufficient')) {
      throw new GmailAuthExpiredError(
        'Your Gmail session expired or lacks send permission. Click "Reconnect Gmail" to continue sending alerts.'
      );
    }
    throw new Error(errMsg || 'Gmail denied sending this alert.');
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => null);
    const errMsg =
      (errBody as { error?: { message?: string } } | null)?.error?.message ||
      `Gmail API error (${response.status})`;
    throw new Error(errMsg);
  }

  const data = (await response.json()) as { id?: string };
  return { messageId: data.id || 'sent' };
}

// =========================================================================
// Template Rendering & Date Utilities
// =========================================================================

function formatCurrencyInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

function parseIsoDayStart(iso?: string): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

function daysBetweenIso(fromIso?: string, toIso?: string): number {
  const a = parseIsoDayStart(fromIso);
  const b = parseIsoDayStart(toIso);
  if (a === null || b === null) return 0;
  return Math.floor((b - a) / (24 * 60 * 60 * 1000));
}

function renderTemplateString(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    return vars[key] ?? '';
  });
}

function buildRolePrefixedWhatsApp(
  baseText: string,
  recipientType: DispatchAlertRecipientType,
  meta: {
    partyName: string;
    agentName: string;
    entityRef: string;
    triggerLabel: string;
  }
): string {
  if (recipientType === 'party') {
    return baseText.trim();
  }
  if (recipientType === 'agent') {
    const greeting = meta.agentName ? `Hello ${meta.agentName} (Agent Update),` : 'Agent Update,';
    const bodyWithoutHello = baseText.replace(/^Hello\s+[^,\n]+,\s*\n?/i, '').trim();
    return `${greeting}\nParty: ${meta.partyName}\n${bodyWithoutHello}`;
  }
  return `[INTERNAL STAFF ALERT — ${meta.triggerLabel.toUpperCase()}]\nParty: ${meta.partyName}${meta.agentName ? ` | Agent: ${meta.agentName}` : ''}\nRef: ${meta.entityRef}\n---\n${baseText.replace(/^Hello\s+[^,\n]+,\s*\n?/i, '').trim()}`;
}

export function resolveAlertRecipients(params: {
  party?: Party | null;
  agent?: Agent | null;
  fallbackPartyName?: string;
  fallbackPartyEmail?: string;
  fallbackAgentName?: string;
  fallbackAgentEmail?: string;
  rules: DispatchAlertRules;
}): AlertRecipientTarget[] {
  const { party, agent, rules } = params;
  const partyEmail = (party?.portalGmail || params.fallbackPartyEmail || '').trim().toLowerCase();
  const agentEmail = (agent?.portalGmail || params.fallbackAgentEmail || '').trim().toLowerCase();

  const targets: AlertRecipientTarget[] = [
    {
      type: 'party',
      label: 'Buyer Party',
      name: party?.name || params.fallbackPartyName || 'Buyer Party',
      email: isValidEmailAddress(partyEmail) ? partyEmail : '',
      phone: (party?.phone || '').trim(),
      enabledByRule: rules.notifyParty,
    },
  ];

  const resolvedAgentName = agent?.name || params.fallbackAgentName || '';
  if (resolvedAgentName || agentEmail) {
    targets.push({
      type: 'agent',
      label: 'Sales Agent',
      name: resolvedAgentName || 'Sales Agent',
      email: isValidEmailAddress(agentEmail) ? agentEmail : '',
      phone: (agent?.phone || '').trim(),
      enabledByRule: rules.notifyAgent,
    });
  }

  const validStaffEmails = (rules.internalStaffEmails || [])
    .map((e) => e.trim().toLowerCase())
    .filter((e) => isValidEmailAddress(e));

  targets.push({
    type: 'staff',
    label: 'Internal Staff',
    name: validStaffEmails.length > 1 ? `Office Desk (${validStaffEmails.length})` : 'Internal Office Staff',
    email: validStaffEmails.join(', '),
    phone: '',
    enabledByRule: rules.notifyInternalStaff && validStaffEmails.length > 0,
  });

  return targets;
}

// =========================================================================
// Live Dispatch & Delay Alert Computation Engine
// =========================================================================

export function computeLiveDispatchAlerts(params: {
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  parties: Party[];
  agents: Agent[];
  rules: DispatchAlertRules;
  logs: DispatchAlertLogRecord[];
  companyName: string;
}): LiveDispatchAlert[] {
  const { orders, packingSlips, baleMovements, parties, agents, rules, logs, companyName } = params;
  const todayIso = getLocalIsoDate(new Date());
  const partyById = new Map(parties.map((p) => [p.id, p]));
  const agentById = new Map(agents.map((a) => [a.id, a]));
  const orderById = new Map(orders.map((o) => [o.id, o]));

  // Map dedupeKey -> delivery status from logs
  const emailedByDedupe = new Map<string, string>();
  const copiedByDedupe = new Map<string, string>();
  for (const log of logs) {
    if (!log.dedupeKey) continue;
    if (log.channel === 'gmail' && log.status === 'sent' && !emailedByDedupe.has(log.dedupeKey)) {
      emailedByDedupe.set(log.dedupeKey, log.createdAt);
    }
    if (log.channel === 'whatsapp_copy' && log.status === 'copied' && !copiedByDedupe.has(log.dedupeKey)) {
      copiedByDedupe.set(log.dedupeKey, log.createdAt);
    }
  }

  const alerts: LiveDispatchAlert[] = [];

  // 1. Overdue Orders & Delayed Pending Dispatches
  for (const order of orders) {
    if (
      order.status === 'Closed' ||
      order.status === 'Cancelled' ||
      order.status === 'Draft'
    ) {
      continue;
    }
    const pendingQty = Math.max(
      0,
      Math.round(((order.totalOrderedQty || 0) - (order.totalDispatchedQty || 0)) * 100) / 100
    );
    if (pendingQty <= 0) continue;

    const deadline = computeOrderDeadlineSummary(order, todayIso);
    const ageDays = daysBetweenIso(order.orderDate, todayIso);
    const isOverdueBeyondGrace =
      deadline.isOverdue && deadline.daysOverdue > rules.overdueGraceDays;
    const isStalePending =
      !isOverdueBeyondGrace &&
      (order.totalDispatchedQty || 0) === 0 &&
      ageDays >= rules.stalePendingDays;

    if (!isOverdueBeyondGrace && !isStalePending) continue;

    const party = partyById.get(order.partyId);
    const agent = order.agentId
      ? agentById.get(order.agentId)
      : party?.agentId
        ? agentById.get(party.agentId)
        : undefined;

    const pendingRatio =
      order.totalOrderedQty > 0 ? pendingQty / order.totalOrderedQty : 1;
    const pendingValue = Math.round((order.totalAmount || 0) * pendingRatio);
    const delayLabel = isOverdueBeyondGrace
      ? `${deadline.daysOverdue}d overdue`
      : `Pending ${ageDays}d (no dispatch)`;
    const dedupeKey = `delay:${order.id}:${todayIso}`;
    const recipients = resolveAlertRecipients({
      party,
      agent,
      fallbackPartyName: order.partyName,
      fallbackPartyEmail: order.partyPortalGmail,
      fallbackAgentName: order.agentName,
      fallbackAgentEmail: order.agentPortalGmail,
      rules,
    });

    const primaryUnit = order.lineItems?.[0]?.unit || 'Mtr';
    const baseWa = renderTemplateString(
      rules.whatsappDelayTemplate || DEFAULT_WHATSAPP_DELAY_TEMPLATE,
      {
        partyName: order.partyName,
        companyName,
        orderNumber: order.globalOrderNumber,
        slipNumber: order.partyOrderNumber || order.globalOrderNumber,
        dueDate: deadline.effectiveDeadlineDate || order.dueDate || 'Not set',
        delayLabel,
        daysOverdue: String(isOverdueBeyondGrace ? deadline.daysOverdue : ageDays),
        pendingQty: `${pendingQty.toLocaleString('en-IN')} ${primaryUnit}`,
        orderedQty: `${(order.totalOrderedQty || 0).toLocaleString('en-IN')} ${primaryUnit}`,
        dispatchedQty: `${(order.totalDispatchedQty || 0).toLocaleString('en-IN')} ${primaryUnit}`,
        status: order.status,
        transport: order.transport || 'To be assigned',
        lrNumber: order.lrNumber || 'Pending',
        bales: String(order.baleCount || 0),
        bookingStation: order.bookingStation || '-',
      }
    );

    const severity: 'critical' | 'warning' =
      (isOverdueBeyondGrace && (deadline.daysOverdue >= 3 || order.priority === 'Urgent')) ||
      ageDays >= rules.stalePendingDays + 4
        ? 'critical'
        : 'warning';

    alerts.push({
      id: `alert-delay-${order.id}`,
      dedupeKey,
      triggerType: 'delay_overdue',
      severity,
      entityType: 'order',
      entityId: order.id,
      entityRef: order.globalOrderNumber,
      secondaryRef: order.partyOrderNumber || order.poRef || '',
      partyId: order.partyId,
      partyName: order.partyName,
      agentName: agent?.name || order.agentName || '',
      title: isOverdueBeyondGrace
        ? `Overdue by ${deadline.daysOverdue} day${deadline.daysOverdue === 1 ? '' : 's'}`
        : `Delayed Pending Dispatch (${ageDays}d since booking)`,
      subtitle: `${pendingQty.toLocaleString('en-IN')} ${primaryUnit} pending · Due ${deadline.effectiveDeadlineDate || order.dueDate || 'N/A'}`,
      statusLabel: order.status,
      delayDays: isOverdueBeyondGrace ? deadline.daysOverdue : ageDays,
      pendingQty,
      orderedQty: order.totalOrderedQty || 0,
      dispatchedQty: order.totalDispatchedQty || 0,
      pendingValue,
      balesCount: order.baleCount || 0,
      transport: order.transport || '',
      lrNumber: order.lrNumber || '',
      bookingStation: order.bookingStation || '',
      dueDate: deadline.effectiveDeadlineDate || order.dueDate || '',
      eventDate: order.dueDate || order.orderDate || todayIso,
      recipients,
      emailSubject: `[Delay Alert] ${order.globalOrderNumber} — ${order.partyName} (${delayLabel})`,
      detailRows: [
        { label: 'Order Number', value: order.globalOrderNumber },
        { label: 'Buyer Party', value: order.partyName },
        { label: 'Sales Agent', value: agent?.name || order.agentName || 'Direct' },
        { label: 'Status / Priority', value: `${order.status} · ${order.priority}` },
        { label: 'Due Date', value: `${deadline.effectiveDeadlineDate || order.dueDate || '—'} (${delayLabel})` },
        {
          label: 'Pending Balance',
          value: `${pendingQty.toLocaleString('en-IN')} / ${(order.totalOrderedQty || 0).toLocaleString('en-IN')} ${primaryUnit} (${formatCurrencyInr(pendingValue)})`,
        },
        { label: 'Transport', value: order.transport || 'Not assigned yet' },
      ],
      whatsappMessages: {
        party: buildRolePrefixedWhatsApp(baseWa, 'party', {
          partyName: order.partyName,
          agentName: agent?.name || order.agentName || '',
          entityRef: order.globalOrderNumber,
          triggerLabel: 'Delay Alert',
        }),
        agent: buildRolePrefixedWhatsApp(baseWa, 'agent', {
          partyName: order.partyName,
          agentName: agent?.name || order.agentName || '',
          entityRef: order.globalOrderNumber,
          triggerLabel: 'Delay Alert',
        }),
        staff: buildRolePrefixedWhatsApp(baseWa, 'staff', {
          partyName: order.partyName,
          agentName: agent?.name || order.agentName || '',
          entityRef: order.globalOrderNumber,
          triggerLabel: 'Delay Alert',
        }),
      },
      alreadyEmailed: emailedByDedupe.has(dedupeKey),
      alreadyCopiedWa: copiedByDedupe.has(dedupeKey),
      lastEmailedAt: emailedByDedupe.get(dedupeKey) || '',
      lastCopiedAt: copiedByDedupe.get(dedupeKey) || '',
      orderId: order.id,
    });
  }

  // 2. Packing Slips Created & Dispatched (Recent 25 within 21 days)
  const recentSlips = [...packingSlips]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 25);

  for (const slip of recentSlips) {
    const age = daysBetweenIso(slip.date, todayIso);
    if (age > 21) continue;
    const party = partyById.get(slip.partyId);
    const linkedOrder = slip.orderId ? orderById.get(slip.orderId) : undefined;
    const agent = slip.agentId
      ? agentById.get(slip.agentId)
      : party?.agentId
        ? agentById.get(party.agentId)
        : undefined;

    const dedupeKey = `packing_slip:${slip.id}:${slip.lrNumber || 'nolr'}`;
    const recipients = resolveAlertRecipients({
      party,
      agent,
      fallbackPartyName: slip.partyName,
      fallbackPartyEmail: slip.partyPortalGmail,
      fallbackAgentName: slip.agentName,
      fallbackAgentEmail: slip.agentPortalGmail,
      rules,
    });

    const primaryUnit = slip.items?.[0]?.unit || 'Mtr';
    const baseWa = renderTemplateString(
      rules.whatsappDispatchTemplate || DEFAULT_WHATSAPP_DISPATCH_TEMPLATE,
      {
        partyName: slip.partyName,
        companyName,
        orderNumber: slip.orderNumber || linkedOrder?.globalOrderNumber || slip.serialNumber,
        slipNumber: slip.serialNumber,
        bales: String(slip.baleCount || 0),
        dispatchedQty: `${(slip.totalQuantity || 0).toLocaleString('en-IN')} ${primaryUnit}`,
        orderedQty: `${(linkedOrder?.totalOrderedQty || slip.totalQuantity || 0).toLocaleString('en-IN')} ${primaryUnit}`,
        pendingQty: `${Math.max(0, (linkedOrder?.totalOrderedQty || 0) - (linkedOrder?.totalDispatchedQty || 0)).toLocaleString('en-IN')} ${primaryUnit}`,
        transport: slip.transport || 'Mill Dispatch',
        lrNumber: slip.lrNumber || 'Pending LR',
        bookingStation: slip.bookingStation || party?.bookingStation || '-',
        dueDate: linkedOrder?.dueDate || slip.date,
        status: slip.lrNumber ? 'Dispatched with LR' : 'Packed — Ready for LR',
        delayLabel: 'Dispatched',
        daysOverdue: '0',
      }
    );

    alerts.push({
      id: `alert-slip-${slip.id}`,
      dedupeKey,
      triggerType: 'dispatch_packing',
      severity: 'info',
      entityType: 'packing_slip',
      entityId: slip.id,
      entityRef: slip.serialNumber,
      secondaryRef: slip.orderNumber || '',
      partyId: slip.partyId,
      partyName: slip.partyName,
      agentName: agent?.name || slip.agentName || '',
      title: slip.lrNumber
        ? `Packing Slip Dispatched · LR ${slip.lrNumber}`
        : `Packing Slip Created (${slip.baleCount || 0} bales)`,
      subtitle: `${(slip.totalQuantity || 0).toLocaleString('en-IN')} ${primaryUnit} · ${slip.transport || 'Transport pending'} · ${slip.date}`,
      statusLabel: slip.lrNumber ? 'Dispatched' : 'Packed',
      delayDays: 0,
      pendingQty: 0,
      orderedQty: linkedOrder?.totalOrderedQty || slip.totalQuantity || 0,
      dispatchedQty: slip.totalQuantity || 0,
      pendingValue: slip.grandTotal || 0,
      balesCount: slip.baleCount || 0,
      transport: slip.transport || '',
      lrNumber: slip.lrNumber || '',
      bookingStation: slip.bookingStation || '',
      dueDate: slip.date,
      eventDate: slip.date || todayIso,
      recipients,
      emailSubject: `[Dispatch Update] ${slip.serialNumber} — ${slip.partyName}${slip.lrNumber ? ` (LR ${slip.lrNumber})` : ''}`,
      detailRows: [
        { label: 'Packing Slip', value: slip.serialNumber },
        { label: 'Order Reference', value: slip.orderNumber || 'Multi-Order / Direct' },
        { label: 'Buyer Party', value: slip.partyName },
        { label: 'Dispatch Date', value: slip.date },
        { label: 'Bales / Qty', value: `${slip.baleCount || 0} Bales · ${(slip.totalQuantity || 0).toLocaleString('en-IN')} ${primaryUnit}` },
        { label: 'Transporter', value: slip.transport || 'Not specified' },
        { label: 'LR Number', value: slip.lrNumber || 'Pending' },
        { label: 'Booking Station', value: slip.bookingStation || party?.bookingStation || '—' },
      ],
      whatsappMessages: {
        party: buildRolePrefixedWhatsApp(baseWa, 'party', {
          partyName: slip.partyName,
          agentName: agent?.name || slip.agentName || '',
          entityRef: slip.serialNumber,
          triggerLabel: 'Dispatch Update',
        }),
        agent: buildRolePrefixedWhatsApp(baseWa, 'agent', {
          partyName: slip.partyName,
          agentName: agent?.name || slip.agentName || '',
          entityRef: slip.serialNumber,
          triggerLabel: 'Dispatch Update',
        }),
        staff: buildRolePrefixedWhatsApp(baseWa, 'staff', {
          partyName: slip.partyName,
          agentName: agent?.name || slip.agentName || '',
          entityRef: slip.serialNumber,
          triggerLabel: 'Dispatch Update',
        }),
      },
      alreadyEmailed: emailedByDedupe.has(dedupeKey),
      alreadyCopiedWa: copiedByDedupe.has(dedupeKey),
      lastEmailedAt: emailedByDedupe.get(dedupeKey) || '',
      lastCopiedAt: copiedByDedupe.get(dedupeKey) || '',
      orderId: slip.orderId || undefined,
    });
  }

  // 3. Bale Movements Dispatched to Transport or LR Received (Recent 20 within 21 days)
  const recentBales = [...baleMovements]
    .filter(
      (b) =>
        b.status === 'To Transport' ||
        b.status === 'LR Received'
    )
    .sort((a, b) => (b.movementDate || '').localeCompare(a.movementDate || ''))
    .slice(0, 20);

  for (const bale of recentBales) {
    const age = daysBetweenIso(bale.movementDate, todayIso);
    if (age > 21) continue;
    const party = partyById.get(bale.partyId);
    const linkedOrder = bale.orderId ? orderById.get(bale.orderId) : undefined;
    const agent = bale.agentId
      ? agentById.get(bale.agentId)
      : party?.agentId
        ? agentById.get(party.agentId)
        : undefined;

    const dedupeKey = `bale:${bale.id}:${bale.status}:${bale.lrNumber || 'nolr'}`;
    const recipients = resolveAlertRecipients({
      party,
      agent,
      fallbackPartyName: bale.partyName,
      fallbackPartyEmail: bale.partyPortalGmail || party?.portalGmail,
      fallbackAgentName: bale.agentName || party?.agentName || linkedOrder?.agentName,
      fallbackAgentEmail: bale.agentPortalGmail || party?.agentPortalGmail || linkedOrder?.agentPortalGmail,
      rules,
    });

    const baseWa = renderTemplateString(
      rules.whatsappDispatchTemplate || DEFAULT_WHATSAPP_DISPATCH_TEMPLATE,
      {
        partyName: bale.partyName,
        companyName,
        orderNumber: bale.orderNumber || bale.baleNumber,
        slipNumber: bale.packingSlipNumber || bale.baleNumber,
        bales: '1',
        dispatchedQty: bale.quality || '1 Bale',
        orderedQty: `${(linkedOrder?.totalOrderedQty || 0).toLocaleString('en-IN')}`,
        pendingQty: `${Math.max(0, (linkedOrder?.totalOrderedQty || 0) - (linkedOrder?.totalDispatchedQty || 0)).toLocaleString('en-IN')}`,
        transport: bale.transport || bale.carrier || 'Carrier',
        lrNumber: bale.lrNumber || 'Pending LR',
        bookingStation: party?.bookingStation || '-',
        dueDate: bale.movementDate,
        status: bale.status,
        delayLabel: bale.status,
        daysOverdue: '0',
      }
    );

    alerts.push({
      id: `alert-bale-${bale.id}`,
      dedupeKey,
      triggerType: 'dispatch_packing',
      severity: 'info',
      entityType: 'bale_movement',
      entityId: bale.id,
      entityRef: bale.baleNumber,
      secondaryRef: bale.orderNumber || bale.packingSlipNumber || '',
      partyId: bale.partyId,
      partyName: bale.partyName,
      agentName: agent?.name || bale.agentName || party?.agentName || '',
      title: `Bale ${bale.status}${bale.lrNumber ? ` · LR ${bale.lrNumber}` : ''}`,
      subtitle: `${bale.quality || 'Bale dispatch'} · ${bale.transport || bale.carrier || 'Transport pending'} · ${bale.movementDate}`,
      statusLabel: bale.status,
      delayDays: 0,
      pendingQty: 0,
      orderedQty: linkedOrder?.totalOrderedQty || 0,
      dispatchedQty: 1,
      pendingValue: 0,
      balesCount: 1,
      transport: bale.transport || bale.carrier || '',
      lrNumber: bale.lrNumber || '',
      bookingStation: party?.bookingStation || '',
      dueDate: bale.movementDate,
      eventDate: bale.movementDate || todayIso,
      recipients,
      emailSubject: `[Bale ${bale.status}] ${bale.baleNumber} — ${bale.partyName}${bale.lrNumber ? ` (LR ${bale.lrNumber})` : ''}`,
      detailRows: [
        { label: 'Bale Reference', value: bale.baleNumber },
        { label: 'Packing Slip / Order', value: [bale.packingSlipNumber, bale.orderNumber].filter(Boolean).join(' · ') || '—' },
        { label: 'Buyer Party', value: bale.partyName },
        { label: 'Stage', value: bale.status },
        { label: 'Quality', value: bale.quality || '—' },
        { label: 'Transport / Carrier', value: [bale.transport, bale.carrier].filter(Boolean).join(' · ') || 'Not specified' },
        { label: 'LR Number', value: bale.lrNumber || 'Pending' },
        { label: 'Movement Date', value: bale.movementDate },
      ],
      whatsappMessages: {
        party: buildRolePrefixedWhatsApp(baseWa, 'party', {
          partyName: bale.partyName,
          agentName: agent?.name || bale.agentName || party?.agentName || '',
          entityRef: bale.baleNumber,
          triggerLabel: 'Bale Dispatch',
        }),
        agent: buildRolePrefixedWhatsApp(baseWa, 'agent', {
          partyName: bale.partyName,
          agentName: agent?.name || bale.agentName || party?.agentName || '',
          entityRef: bale.baleNumber,
          triggerLabel: 'Bale Dispatch',
        }),
        staff: buildRolePrefixedWhatsApp(baseWa, 'staff', {
          partyName: bale.partyName,
          agentName: agent?.name || bale.agentName || party?.agentName || '',
          entityRef: bale.baleNumber,
          triggerLabel: 'Bale Dispatch',
        }),
      },
      alreadyEmailed: emailedByDedupe.has(dedupeKey),
      alreadyCopiedWa: copiedByDedupe.has(dedupeKey),
      lastEmailedAt: emailedByDedupe.get(dedupeKey) || '',
      lastCopiedAt: copiedByDedupe.get(dedupeKey) || '',
      orderId: bale.orderId || undefined,
    });
  }

  // 4. Order Confirmations & Status Milestones (Recent 20 active/closed orders)
  const recentOrders = [...orders]
    .filter((o) => o.status !== 'Draft' && o.status !== 'Cancelled')
    .sort((a, b) => (b.orderDate || '').localeCompare(a.orderDate || ''))
    .slice(0, 20);

  for (const order of recentOrders) {
    const age = daysBetweenIso(order.orderDate, todayIso);
    if (age > 21 && order.status === 'Closed') continue;

    const party = partyById.get(order.partyId);
    const agent = order.agentId
      ? agentById.get(order.agentId)
      : party?.agentId
        ? agentById.get(party.agentId)
        : undefined;

    const pendingQty = Math.max(
      0,
      Math.round(((order.totalOrderedQty || 0) - (order.totalDispatchedQty || 0)) * 100) / 100
    );
    const primaryUnit = order.lineItems?.[0]?.unit || 'Mtr';
    const dedupeKey = `milestone:${order.id}:${order.status}`;
    const recipients = resolveAlertRecipients({
      party,
      agent,
      fallbackPartyName: order.partyName,
      fallbackPartyEmail: order.partyPortalGmail,
      fallbackAgentName: order.agentName,
      fallbackAgentEmail: order.agentPortalGmail,
      rules,
    });

    const baseWa = renderTemplateString(
      rules.whatsappMilestoneTemplate || DEFAULT_WHATSAPP_MILESTONE_TEMPLATE,
      {
        partyName: order.partyName,
        companyName,
        orderNumber: order.globalOrderNumber,
        slipNumber: order.partyOrderNumber || order.globalOrderNumber,
        status: order.status,
        orderedQty: `${(order.totalOrderedQty || 0).toLocaleString('en-IN')} ${primaryUnit}`,
        dispatchedQty: `${(order.totalDispatchedQty || 0).toLocaleString('en-IN')} ${primaryUnit}`,
        pendingQty: `${pendingQty.toLocaleString('en-IN')} ${primaryUnit}`,
        dueDate: order.dueDate || '—',
        transport: order.transport || '—',
        lrNumber: order.lrNumber || '—',
        bales: String(order.baleCount || 0),
        bookingStation: order.bookingStation || '—',
        delayLabel: order.status,
        daysOverdue: '0',
      }
    );

    alerts.push({
      id: `alert-milestone-${order.id}`,
      dedupeKey,
      triggerType: 'order_milestone',
      severity: order.status === 'Ready to Close' ? 'warning' : 'info',
      entityType: 'order',
      entityId: order.id,
      entityRef: order.globalOrderNumber,
      secondaryRef: order.partyOrderNumber || '',
      partyId: order.partyId,
      partyName: order.partyName,
      agentName: agent?.name || order.agentName || '',
      title: `Order Milestone: ${order.status}`,
      subtitle: `Ordered ${(order.totalOrderedQty || 0).toLocaleString('en-IN')} · Dispatched ${(order.totalDispatchedQty || 0).toLocaleString('en-IN')} ${primaryUnit} · Due ${order.dueDate || '—'}`,
      statusLabel: order.status,
      delayDays: 0,
      pendingQty,
      orderedQty: order.totalOrderedQty || 0,
      dispatchedQty: order.totalDispatchedQty || 0,
      pendingValue: order.totalAmount || 0,
      balesCount: order.baleCount || 0,
      transport: order.transport || '',
      lrNumber: order.lrNumber || '',
      bookingStation: order.bookingStation || '',
      dueDate: order.dueDate || '',
      eventDate: order.orderDate || todayIso,
      recipients,
      emailSubject: `[Order ${order.status}] ${order.globalOrderNumber} — ${order.partyName}`,
      detailRows: [
        { label: 'Order Number', value: order.globalOrderNumber },
        { label: 'Buyer Party', value: order.partyName },
        { label: 'Current Status', value: order.status },
        { label: 'Order Date / Due Date', value: `${order.orderDate || '—'} → ${order.dueDate || '—'}` },
        {
          label: 'Quantity Progress',
          value: `${(order.totalDispatchedQty || 0).toLocaleString('en-IN')} / ${(order.totalOrderedQty || 0).toLocaleString('en-IN')} ${primaryUnit} (Pending: ${pendingQty.toLocaleString('en-IN')})`,
        },
        { label: 'Order Value', value: formatCurrencyInr(order.totalAmount || 0) },
      ],
      whatsappMessages: {
        party: buildRolePrefixedWhatsApp(baseWa, 'party', {
          partyName: order.partyName,
          agentName: agent?.name || order.agentName || '',
          entityRef: order.globalOrderNumber,
          triggerLabel: `Order ${order.status}`,
        }),
        agent: buildRolePrefixedWhatsApp(baseWa, 'agent', {
          partyName: order.partyName,
          agentName: agent?.name || order.agentName || '',
          entityRef: order.globalOrderNumber,
          triggerLabel: `Order ${order.status}`,
        }),
        staff: buildRolePrefixedWhatsApp(baseWa, 'staff', {
          partyName: order.partyName,
          agentName: agent?.name || order.agentName || '',
          entityRef: order.globalOrderNumber,
          triggerLabel: `Order ${order.status}`,
        }),
      },
      alreadyEmailed: emailedByDedupe.has(dedupeKey),
      alreadyCopiedWa: copiedByDedupe.has(dedupeKey),
      lastEmailedAt: emailedByDedupe.get(dedupeKey) || '',
      lastCopiedAt: copiedByDedupe.get(dedupeKey) || '',
      orderId: order.id,
    });
  }

  const severityRank: Record<LiveDispatchAlert['severity'], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  return alerts.sort((a, b) => {
    const sDiff = severityRank[a.severity] - severityRank[b.severity];
    if (sDiff !== 0) return sDiff;
    if (b.delayDays !== a.delayDays) return b.delayDays - a.delayDays;
    return (b.eventDate || '').localeCompare(a.eventDate || '');
  });
}

// =========================================================================
// Daily Morning Staff Digest Builder
// =========================================================================

export function buildDailyMorningDigest(params: {
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  rules: DispatchAlertRules;
  companyName: string;
}): DailyMorningDigestSummary {
  const { orders, packingSlips, baleMovements, rules, companyName } = params;
  const now = new Date();
  const dateIso = getLocalIsoDate(now);
  const formattedDate = now.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const activeOrders = orders.filter(
    (o) => o.status !== 'Closed' && o.status !== 'Cancelled' && o.status !== 'Draft'
  );

  const overdueOrders: DailyMorningDigestSummary['overdueOrders'] = [];
  const urgentActiveOrders: SalesOrder[] = [];
  const dueTodayOrders: SalesOrder[] = [];
  const stalePendingOrders: DailyMorningDigestSummary['stalePendingOrders'] = [];
  const readyToCloseOrders: SalesOrder[] = [];

  let totalPendingQty = 0;
  let totalOverdueValue = 0;

  for (const order of activeOrders) {
    const pendingQty = Math.max(
      0,
      Math.round(((order.totalOrderedQty || 0) - (order.totalDispatchedQty || 0)) * 100) / 100
    );
    totalPendingQty += pendingQty;

    if (order.status === 'Ready to Close') {
      readyToCloseOrders.push(order);
    }
    if (order.priority === 'Urgent') {
      urgentActiveOrders.push(order);
    }

    const deadline = computeOrderDeadlineSummary(order, dateIso);
    if (pendingQty > 0 && deadline.isOverdue && deadline.daysOverdue > rules.overdueGraceDays) {
      const pendingRatio = order.totalOrderedQty > 0 ? pendingQty / order.totalOrderedQty : 1;
      const pendingValue = Math.round((order.totalAmount || 0) * pendingRatio);
      totalOverdueValue += pendingValue;
      overdueOrders.push({
        order,
        daysOverdue: deadline.daysOverdue,
        pendingQty,
        pendingValue,
      });
    } else if (pendingQty > 0 && deadline.urgency === 'due_today') {
      dueTodayOrders.push(order);
    } else if (pendingQty > 0 && (order.totalDispatchedQty || 0) === 0) {
      const ageDays = daysBetweenIso(order.orderDate, dateIso);
      if (ageDays >= rules.stalePendingDays) {
        stalePendingOrders.push({ order, ageDays, pendingQty });
      }
    }
  }

  overdueOrders.sort((a, b) => b.daysOverdue - a.daysOverdue);
  stalePendingOrders.sort((a, b) => b.ageDays - a.ageDays);

  const recentDispatches: DailyMorningDigestSummary['recentDispatches'] = [];
  for (const slip of packingSlips) {
    const age = daysBetweenIso(slip.date, dateIso);
    if (age <= 2) {
      recentDispatches.push({
        ref: slip.serialNumber,
        partyName: slip.partyName,
        date: slip.date,
        bales: slip.baleCount || 0,
        qty: slip.totalQuantity || 0,
        transport: slip.transport || 'Mill Dispatch',
        lrNumber: slip.lrNumber || 'Pending LR',
      });
    }
  }
  for (const bale of baleMovements) {
    const age = daysBetweenIso(bale.movementDate, dateIso);
    if (age <= 2 && (bale.status === 'To Transport' || bale.status === 'LR Received')) {
      recentDispatches.push({
        ref: bale.baleNumber,
        partyName: bale.partyName,
        date: bale.movementDate,
        bales: 1,
        qty: 0,
        transport: bale.transport || bale.carrier || 'Carrier',
        lrNumber: bale.lrNumber || 'Pending LR',
      });
    }
  }
  recentDispatches.sort((a, b) => b.date.localeCompare(a.date));

  const lines: string[] = [
    `${companyName.toUpperCase()} — MORNING DISPATCH DIGEST (${formattedDate})`,
    `Active Orders: ${activeOrders.length} | Overdue: ${overdueOrders.length} | Urgent: ${urgentActiveOrders.length} | Due Today: ${dueTodayOrders.length} | Ready to Close: ${readyToCloseOrders.length}`,
    `Total Pending Qty: ${Math.round(totalPendingQty).toLocaleString('en-IN')} | Overdue Value at Risk: ${formatCurrencyInr(totalOverdueValue)}`,
  ];

  if (overdueOrders.length > 0) {
    lines.push('', 'OVERDUE ORDERS (PRIORITY FOLLOW-UP):');
    overdueOrders.slice(0, 8).forEach((item, idx) => {
      lines.push(
        `${idx + 1}. ${item.order.globalOrderNumber} — ${item.order.partyName} | ${item.daysOverdue}d overdue | Pending: ${item.pendingQty.toLocaleString('en-IN')} | ${formatCurrencyInr(item.pendingValue)}`
      );
    });
    if (overdueOrders.length > 8) {
      lines.push(`...and ${overdueOrders.length - 8} more overdue orders.`);
    }
  }

  if (dueTodayOrders.length > 0) {
    lines.push('', 'DUE TODAY:');
    dueTodayOrders.slice(0, 6).forEach((o, idx) => {
      const pQty = Math.max(0, (o.totalOrderedQty || 0) - (o.totalDispatchedQty || 0));
      lines.push(`${idx + 1}. ${o.globalOrderNumber} — ${o.partyName} | Pending: ${pQty.toLocaleString('en-IN')}`);
    });
  }

  if (stalePendingOrders.length > 0) {
    lines.push('', `DELAYED PENDING (${rules.stalePendingDays}+ DAYS, ZERO DISPATCH):`);
    stalePendingOrders.slice(0, 5).forEach((item, idx) => {
      lines.push(
        `${idx + 1}. ${item.order.globalOrderNumber} — ${item.order.partyName} | ${item.ageDays}d old | Pending: ${item.pendingQty.toLocaleString('en-IN')}`
      );
    });
  }

  if (readyToCloseOrders.length > 0) {
    lines.push('', 'READY TO CLOSE:');
    readyToCloseOrders.slice(0, 5).forEach((o) => {
      lines.push(`- ${o.globalOrderNumber} — ${o.partyName}`);
    });
  }

  if (recentDispatches.length > 0) {
    lines.push('', 'RECENT DISPATCHES (LAST 48H):');
    recentDispatches.slice(0, 6).forEach((d) => {
      lines.push(`- ${d.ref} (${d.partyName}) | ${d.bales} Bales | LR: ${d.lrNumber} | ${d.transport}`);
    });
  }

  const emailSubject = `[Morning Digest] ${companyName} — ${overdueOrders.length} Overdue, ${urgentActiveOrders.length} Urgent (${formattedDate})`;

  return {
    dateIso,
    formattedDate,
    overdueOrders,
    urgentActiveOrders,
    dueTodayOrders,
    stalePendingOrders,
    readyToCloseOrders,
    recentDispatches: recentDispatches.slice(0, 12),
    totalActiveOrders: activeOrders.length,
    totalPendingQty: Math.round(totalPendingQty),
    totalOverdueValue,
    emailSubject,
    whatsappBriefing: lines.join('\n'),
  };
}

// =========================================================================
// Branded HTML Email Builders & Gmail Dispatchers
// =========================================================================

function buildAlertEmailHtml(params: {
  companyName: string;
  badgeText: string;
  accentHex: string;
  heading: string;
  recipientGreeting: string;
  introText: string;
  detailRows: Array<{ label: string; value: string }>;
  footerNote: string;
}): string {
  const rowsHtml = params.detailRows
    .map(
      (r) => `
      <tr>
        <td style="padding:9px 14px;border-bottom:1px solid #E2E8F0;color:#5C6B8A;font-size:12px;font-weight:600;width:38%;">${escapeHtml(
          r.label
        )}</td>
        <td style="padding:9px 14px;border-bottom:1px solid #E2E8F0;color:#14204A;font-size:13px;font-weight:600;">${escapeHtml(
          r.value
        )}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background-color:#F4F6FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14204A;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #D8E0EE;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="height:4px;background:${escapeHtml(params.accentHex)};"></td>
      </tr>
      <tr>
        <td style="background:#14204A;padding:20px 24px;">
          <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#FCA5A5;font-weight:700;">${escapeHtml(
            params.badgeText
          )}</div>
          <div style="margin-top:4px;font-size:19px;font-weight:700;color:#FFFFFF;">${escapeHtml(
            params.heading
          )}</div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 10px;font-size:14px;font-weight:600;color:#14204A;">${escapeHtml(
            params.recipientGreeting
          )}</p>
          <p style="margin:0 0 18px;font-size:13.5px;line-height:1.6;color:#334155;">${escapeHtml(
            params.introText
          ).replace(/\r?\n/g, '<br />')}</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;background:#F8FAFC;">
            ${rowsHtml}
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 24px;background:#F4F6FA;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;">
          ${escapeHtml(params.footerNote)}
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendDispatchAlertViaGmail(params: {
  alert: LiveDispatchAlert;
  accessToken: string;
  companyName: string;
  senderName: string;
  senderEmail: string;
  recipientTypes?: DispatchAlertRecipientType[];
  customNote?: string;
  autoTriggered?: boolean;
  existingLogs?: DispatchAlertLogRecord[];
}): Promise<{ sentCount: number; failedCount: number; skippedCount: number; errors: string[] }> {
  const {
    alert,
    accessToken,
    companyName,
    senderName,
    senderEmail,
    customNote,
    autoTriggered = false,
    existingLogs = [],
  } = params;

  const allowedTypes = new Set<DispatchAlertRecipientType>(
    params.recipientTypes && params.recipientTypes.length > 0
      ? params.recipientTypes
      : alert.recipients.filter((r) => r.enabledByRule).map((r) => r.type)
  );

  // Build flat individual email targets
  const emailDeliveries: Array<{
    type: DispatchAlertRecipientType;
    name: string;
    email: string;
  }> = [];
  const seenEmails = new Set<string>();

  for (const recipient of alert.recipients) {
    if (!allowedTypes.has(recipient.type)) continue;
    if (!recipient.email) continue;
    const rawList = recipient.email
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => isValidEmailAddress(s));
    for (const addr of rawList) {
      if (seenEmails.has(addr)) continue;
      seenEmails.add(addr);
      emailDeliveries.push({
        type: recipient.type,
        name: recipient.type === 'staff' ? addr : recipient.name,
        email: addr,
      });
    }
  }

  if (emailDeliveries.length === 0) {
    return {
      sentCount: 0,
      failedCount: 0,
      skippedCount: 1,
      errors: ['No valid recipient Gmail addresses configured for the selected recipients.'],
    };
  }

  const badgeByTrigger: Record<LiveDispatchAlert['triggerType'], { label: string; accent: string }> = {
    dispatch_packing: { label: 'Dispatch & LR Alert', accent: '#1D4ED8' },
    delay_overdue: { label: 'Delay & Overdue Alert', accent: '#C8102E' },
    order_milestone: { label: 'Order Milestone Update', accent: '#047857' },
  };
  const badge = badgeByTrigger[alert.triggerType];

  let sentCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  for (const target of emailDeliveries) {
    if (autoTriggered) {
      const alreadySent = existingLogs.some(
        (l) =>
          l.dedupeKey === alert.dedupeKey &&
          l.channel === 'gmail' &&
          l.status === 'sent' &&
          l.recipientTarget.toLowerCase() === target.email
      );
      if (alreadySent) {
        skippedCount += 1;
        continue;
      }
    }

    const intro =
      customNote?.trim() ||
      (target.type === 'staff'
        ? `Internal operations alert for ${alert.partyName} (${alert.entityRef}): ${alert.title}. ${alert.subtitle}.`
        : target.type === 'agent'
          ? `Agent copy for Buyer Party ${alert.partyName} (${alert.entityRef}): ${alert.title}. ${alert.subtitle}.`
          : `Here is your latest order & dispatch update from ${companyName} regarding ${alert.entityRef}.`);

    const plainText = [
      `Hello ${target.name},`,
      '',
      intro,
      '',
      ...alert.detailRows.map((r) => `- ${r.label}: ${r.value}`),
      '',
      `Sent by ${senderName || companyName}${senderEmail ? ` (${senderEmail})` : ''} via ${companyName} OrderBook.`,
    ].join('\n');

    const htmlBody = buildAlertEmailHtml({
      companyName,
      badgeText: badge.label,
      accentHex: badge.accent,
      heading: `${alert.entityRef} — ${alert.partyName}`,
      recipientGreeting: `Hello ${target.name},`,
      introText: intro,
      detailRows: alert.detailRows,
      footerNote: `Sent by ${senderName || companyName}${senderEmail ? ` (${senderEmail})` : ''} via ${companyName} OrderBook.`,
    });

    try {
      await sendRawGmailMessage({
        accessToken,
        to: target.email,
        subject: alert.emailSubject,
        plainText,
        htmlBody,
      });
      sentCount += 1;
      await recordDispatchAlertLog({
        dedupeKey: alert.dedupeKey,
        triggerType: alert.triggerType,
        channel: 'gmail',
        recipientType: target.type,
        recipientName: target.name,
        recipientTarget: target.email,
        entityType: alert.entityType,
        entityId: alert.entityId,
        entityRef: alert.entityRef,
        partyName: alert.partyName,
        subject: alert.emailSubject,
        messagePreview: `${alert.title} — ${alert.subtitle}`,
        status: 'sent',
        autoTriggered,
      });
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        throw err;
      }
      failedCount += 1;
      const errMsg = err instanceof Error ? err.message : 'Failed to send via Gmail';
      errors.push(`${target.email}: ${errMsg}`);
      try {
        await recordDispatchAlertLog({
          dedupeKey: alert.dedupeKey,
          triggerType: alert.triggerType,
          channel: 'gmail',
          recipientType: target.type,
          recipientName: target.name,
          recipientTarget: target.email,
          entityType: alert.entityType,
          entityId: alert.entityId,
          entityRef: alert.entityRef,
          partyName: alert.partyName,
          subject: alert.emailSubject,
          messagePreview: `${alert.title} — ${alert.subtitle}`,
          status: 'failed',
          errorMessage: errMsg,
          autoTriggered,
        });
      } catch {
        // Ignore secondary log write failure
      }
    }
  }

  return { sentCount, failedCount, skippedCount, errors };
}

export async function sendDailyMorningDigestViaGmail(params: {
  digest: DailyMorningDigestSummary;
  rules: DispatchAlertRules;
  accessToken: string;
  companyName: string;
  senderName: string;
  senderEmail: string;
  autoTriggered?: boolean;
}): Promise<{ sentCount: number; failedCount: number; errors: string[] }> {
  const { digest, rules, accessToken, companyName, senderName, senderEmail, autoTriggered = false } =
    params;

  const staffEmails = (rules.internalStaffEmails || [])
    .map((e) => e.trim().toLowerCase())
    .filter((e) => isValidEmailAddress(e));

  if (staffEmails.length === 0) {
    return {
      sentCount: 0,
      failedCount: 0,
      errors: ['Add at least one Internal Office Staff email in Rules & Templates to send the Morning Digest.'],
    };
  }

  const overdueRowsHtml =
    digest.overdueOrders.length === 0
      ? `<tr><td colspan="4" style="padding:12px;text-align:center;color:#64748B;font-size:12px;">No overdue orders today.</td></tr>`
      : digest.overdueOrders
          .slice(0, 15)
          .map(
            (item) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-weight:700;color:#14204A;font-size:12px;">${escapeHtml(
              item.order.globalOrderNumber
            )}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#334155;font-size:12px;">${escapeHtml(
              item.order.partyName
            )}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#C8102E;font-weight:700;font-size:12px;">${
              item.daysOverdue
            }d late</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;text-align:right;color:#14204A;font-weight:600;font-size:12px;">${item.pendingQty.toLocaleString(
              'en-IN'
            )} (${escapeHtml(formatCurrencyInr(item.pendingValue))})</td>
          </tr>`
          )
          .join('');

  const dispatchesRowsHtml =
    digest.recentDispatches.length === 0
      ? `<tr><td colspan="4" style="padding:12px;text-align:center;color:#64748B;font-size:12px;">No dispatches logged in the last 48 hours.</td></tr>`
      : digest.recentDispatches
          .slice(0, 10)
          .map(
            (d) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-weight:700;color:#14204A;font-size:12px;">${escapeHtml(
              d.ref
            )}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#334155;font-size:12px;">${escapeHtml(
              d.partyName
            )}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#334155;font-size:12px;">${escapeHtml(
              d.lrNumber
            )} · ${escapeHtml(d.transport)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;text-align:right;color:#14204A;font-weight:600;font-size:12px;">${
              d.bales
            } Bales / ${d.qty.toLocaleString('en-IN')}</td>
          </tr>`
          )
          .join('');

  const htmlBody = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background-color:#F4F6FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#14204A;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #D8E0EE;border-radius:12px;overflow:hidden;">
      <tr><td style="height:4px;background:#C8102E;"></td></tr>
      <tr>
        <td style="background:#14204A;padding:22px 24px;">
          <div style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#FCA5A5;font-weight:700;">Daily Morning Dispatch Digest</div>
          <div style="margin-top:4px;font-size:20px;font-weight:700;color:#FFFFFF;">${escapeHtml(
            companyName
          )} — ${escapeHtml(digest.formattedDate)}</div>
        </td>
      </tr>
      <tr>
        <td style="padding:20px 24px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px;">
            <tr>
              <td style="padding:10px;background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;text-align:center;">
                <div style="font-size:11px;color:#991B1B;font-weight:600;">OVERDUE</div>
                <div style="font-size:22px;font-weight:700;color:#C8102E;">${digest.overdueOrders.length}</div>
              </td>
              <td style="width:10px;"></td>
              <td style="padding:10px;background:#FFF7ED;border:1px solid #FED7AA;border-radius:8px;text-align:center;">
                <div style="font-size:11px;color:#9A3412;font-weight:600;">URGENT</div>
                <div style="font-size:22px;font-weight:700;color:#C2410C;">${digest.urgentActiveOrders.length}</div>
              </td>
              <td style="width:10px;"></td>
              <td style="padding:10px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:8px;text-align:center;">
                <div style="font-size:11px;color:#1E40AF;font-weight:600;">DUE TODAY</div>
                <div style="font-size:22px;font-weight:700;color:#1D4ED8;">${digest.dueTodayOrders.length}</div>
              </td>
              <td style="width:10px;"></td>
              <td style="padding:10px;background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;text-align:center;">
                <div style="font-size:11px;color:#065F46;font-weight:600;">READY TO CLOSE</div>
                <div style="font-size:22px;font-weight:700;color:#047857;">${digest.readyToCloseOrders.length}</div>
              </td>
            </tr>
          </table>

          <div style="font-size:13px;font-weight:700;color:#14204A;margin-bottom:8px;">Overdue Orders (${digest.overdueOrders.length}) · Value at Risk: ${escapeHtml(
            formatCurrencyInr(digest.totalOverdueValue)
          )}</div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;margin-bottom:20px;">
            <tr style="background:#F8FAFC;">
              <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748B;">Order</th>
              <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748B;">Party</th>
              <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748B;">Delay</th>
              <th style="padding:8px 10px;text-align:right;font-size:11px;color:#64748B;">Pending</th>
            </tr>
            ${overdueRowsHtml}
          </table>

          <div style="font-size:13px;font-weight:700;color:#14204A;margin-bottom:8px;">Recent Dispatches (Last 48h)</div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;">
            <tr style="background:#F8FAFC;">
              <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748B;">Ref</th>
              <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748B;">Party</th>
              <th style="padding:8px 10px;text-align:left;font-size:11px;color:#64748B;">LR & Transport</th>
              <th style="padding:8px 10px;text-align:right;font-size:11px;color:#64748B;">Volume</th>
            </tr>
            ${dispatchesRowsHtml}
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 24px;background:#F4F6FA;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;">
          Sent by ${escapeHtml(senderName || companyName)}${
            senderEmail ? ` (${escapeHtml(senderEmail)})` : ''
          } via ${escapeHtml(companyName)} OrderBook.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (const email of staffEmails) {
    try {
      await sendRawGmailMessage({
        accessToken,
        to: email,
        subject: digest.emailSubject,
        plainText: digest.whatsappBriefing,
        htmlBody,
      });
      sentCount += 1;
      await recordDispatchAlertLog({
        dedupeKey: `digest:${digest.dateIso}`,
        triggerType: 'daily_digest',
        channel: 'gmail',
        recipientType: 'staff',
        recipientName: email,
        recipientTarget: email,
        entityType: 'digest',
        entityId: digest.dateIso,
        entityRef: `Morning Digest (${digest.dateIso})`,
        partyName: 'Internal Staff',
        subject: digest.emailSubject,
        messagePreview: `${digest.overdueOrders.length} Overdue · ${digest.urgentActiveOrders.length} Urgent · ${digest.dueTodayOrders.length} Due Today`,
        status: 'sent',
        autoTriggered,
      });
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        throw err;
      }
      failedCount += 1;
      const errMsg = err instanceof Error ? err.message : 'Failed to send digest';
      errors.push(`${email}: ${errMsg}`);
      try {
        await recordDispatchAlertLog({
          dedupeKey: `digest:${digest.dateIso}`,
          triggerType: 'daily_digest',
          channel: 'gmail',
          recipientType: 'staff',
          recipientName: email,
          recipientTarget: email,
          entityType: 'digest',
          entityId: digest.dateIso,
          entityRef: `Morning Digest (${digest.dateIso})`,
          partyName: 'Internal Staff',
          subject: digest.emailSubject,
          messagePreview: `${digest.overdueOrders.length} Overdue · ${digest.urgentActiveOrders.length} Urgent`,
          status: 'failed',
          errorMessage: errMsg,
          autoTriggered,
        });
      } catch {
        // Ignore secondary log write failure
      }
    }
  }

  return { sentCount, failedCount, errors };
}

// =========================================================================
// Non-Blocking Auto-Send Hooks for Live Workflows (App.tsx)
// =========================================================================

export async function triggerAutoAlertIfEnabled(params: {
  triggerType: 'dispatch_packing' | 'order_milestone';
  rules: DispatchAlertRules;
  senderEmail: string;
  senderName: string;
  companyName: string;
  alert: LiveDispatchAlert;
  existingLogs: DispatchAlertLogRecord[];
}): Promise<{ sentCount: number; skippedReason?: string }> {
  const { triggerType, rules, senderEmail, senderName, companyName, alert, existingLogs } = params;
  if (!rules.gmailAutoSend) {
    return { sentCount: 0, skippedReason: 'Gmail auto-send is disabled' };
  }
  if (triggerType === 'dispatch_packing' && !rules.enableDispatchPacking) {
    return { sentCount: 0, skippedReason: 'Dispatch packing trigger is disabled' };
  }
  if (triggerType === 'order_milestone' && !rules.enableOrderMilestone) {
    return { sentCount: 0, skippedReason: 'Order milestone trigger is disabled' };
  }
  const accessToken = getGmailAccessToken(senderEmail);
  if (!accessToken) {
    return { sentCount: 0, skippedReason: 'Gmail token not active in this session' };
  }

  try {
    const result = await sendDispatchAlertViaGmail({
      alert,
      accessToken,
      companyName,
      senderName,
      senderEmail,
      autoTriggered: true,
      existingLogs,
    });
    return { sentCount: result.sentCount };
  } catch {
    // Non-blocking: never interrupt primary order/packing save
    return { sentCount: 0, skippedReason: 'Gmail send skipped (reauth or network)' };
  }
}

// =========================================================================
// Delay & Delivery Analytics Report Engine + CSV Export
// =========================================================================

export function computeAlertAnalyticsReport(params: {
  orders: SalesOrder[];
  parties: Party[];
  agents: Agent[];
  rules: DispatchAlertRules;
  logs: DispatchAlertLogRecord[];
}): AlertAnalyticsReport {
  const { orders, parties, agents, rules, logs } = params;
  const todayIso = getLocalIsoDate(new Date());
  const partyById = new Map(parties.map((p) => [p.id, p]));
  const agentById = new Map(agents.map((a) => [a.id, a]));

  const activeOrders = orders.filter(
    (o) => o.status !== 'Closed' && o.status !== 'Cancelled' && o.status !== 'Draft'
  );

  let overdueOrderCount = 0;
  let staleOrderCount = 0;
  let totalOverdueValue = 0;
  let totalPendingQty = 0;

  const partyDelayMap = new Map<
    string,
    {
      partyId: string;
      partyName: string;
      agentName: string;
      overdueCount: number;
      maxDaysOverdue: number;
      pendingQty: number;
      pendingValue: number;
      notifiedCount: number;
    }
  >();

  const agentDelayMap = new Map<
    string,
    {
      agentName: string;
      partyIds: Set<string>;
      overdueCount: number;
      maxDaysOverdue: number;
      pendingValue: number;
    }
  >();

  const notifiedByPartyName = new Map<string, number>();
  for (const log of logs) {
    if (log.status === 'sent' || log.status === 'copied') {
      const key = (log.partyName || '').trim().toLowerCase();
      if (key) {
        notifiedByPartyName.set(key, (notifiedByPartyName.get(key) || 0) + 1);
      }
    }
  }

  for (const order of activeOrders) {
    const pendingQty = Math.max(
      0,
      Math.round(((order.totalOrderedQty || 0) - (order.totalDispatchedQty || 0)) * 100) / 100
    );
    totalPendingQty += pendingQty;
    if (pendingQty <= 0) continue;

    const deadline = computeOrderDeadlineSummary(order, todayIso);
    const ageDays = daysBetweenIso(order.orderDate, todayIso);
    const isOverdue = deadline.isOverdue && deadline.daysOverdue > rules.overdueGraceDays;
    const isStale = !isOverdue && (order.totalDispatchedQty || 0) === 0 && ageDays >= rules.stalePendingDays;

    if (isStale) staleOrderCount += 1;
    if (!isOverdue) continue;

    overdueOrderCount += 1;
    const pendingRatio = order.totalOrderedQty > 0 ? pendingQty / order.totalOrderedQty : 1;
    const pendingValue = Math.round((order.totalAmount || 0) * pendingRatio);
    totalOverdueValue += pendingValue;

    const party = partyById.get(order.partyId);
    const agent = order.agentId
      ? agentById.get(order.agentId)
      : party?.agentId
        ? agentById.get(party.agentId)
        : undefined;
    const agentName = agent?.name || order.agentName || 'Direct / No Agent';

    const existingParty = partyDelayMap.get(order.partyId) || {
      partyId: order.partyId,
      partyName: order.partyName,
      agentName,
      overdueCount: 0,
      maxDaysOverdue: 0,
      pendingQty: 0,
      pendingValue: 0,
      notifiedCount: notifiedByPartyName.get(order.partyName.trim().toLowerCase()) || 0,
    };
    existingParty.overdueCount += 1;
    existingParty.maxDaysOverdue = Math.max(existingParty.maxDaysOverdue, deadline.daysOverdue);
    existingParty.pendingQty = Math.round((existingParty.pendingQty + pendingQty) * 100) / 100;
    existingParty.pendingValue += pendingValue;
    partyDelayMap.set(order.partyId, existingParty);

    const existingAgent = agentDelayMap.get(agentName) || {
      agentName,
      partyIds: new Set<string>(),
      overdueCount: 0,
      maxDaysOverdue: 0,
      pendingValue: 0,
    };
    existingAgent.partyIds.add(order.partyId);
    existingAgent.overdueCount += 1;
    existingAgent.maxDaysOverdue = Math.max(existingAgent.maxDaysOverdue, deadline.daysOverdue);
    existingAgent.pendingValue += pendingValue;
    agentDelayMap.set(agentName, existingAgent);
  }

  const onTimeCount = Math.max(0, activeOrders.length - overdueOrderCount);
  const onTimeSlaPercent =
    activeOrders.length > 0 ? Math.round((onTimeCount / activeOrders.length) * 100) : 100;

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let logsLast7Days = 0;
  let gmailSentCount = 0;
  let gmailFailedCount = 0;
  let whatsappCopiedCount = 0;
  let autoTriggeredCount = 0;

  const triggerMeta: Array<{ type: DispatchAlertTriggerType; label: string }> = [
    { type: 'dispatch_packing', label: 'Dispatch & LR Alerts' },
    { type: 'delay_overdue', label: 'Overdue & Delay Alerts' },
    { type: 'order_milestone', label: 'Order Milestone Updates' },
    { type: 'daily_digest', label: 'Daily Morning Digests' },
  ];
  const triggerStats = new Map<
    DispatchAlertTriggerType,
    { gmailSent: number; whatsappCopied: number; failed: number; total: number }
  >(triggerMeta.map((t) => [t.type, { gmailSent: 0, whatsappCopied: 0, failed: 0, total: 0 }]));

  const recipientCounts: Record<DispatchAlertRecipientType, number> = {
    party: 0,
    agent: 0,
    staff: 0,
  };

  for (const log of logs) {
    const ts = Date.parse(log.createdAt);
    if (Number.isFinite(ts) && ts >= sevenDaysAgoMs) {
      logsLast7Days += 1;
    }
    if (log.autoTriggered) autoTriggeredCount += 1;
    if (log.channel === 'gmail' && log.status === 'sent') gmailSentCount += 1;
    if (log.status === 'failed') gmailFailedCount += 1;
    if (log.channel === 'whatsapp_copy' && log.status === 'copied') whatsappCopiedCount += 1;

    if (log.recipientType in recipientCounts) {
      recipientCounts[log.recipientType] += 1;
    }

    const bucket = triggerStats.get(log.triggerType);
    if (bucket) {
      bucket.total += 1;
      if (log.status === 'failed') bucket.failed += 1;
      else if (log.channel === 'gmail') bucket.gmailSent += 1;
      else if (log.channel === 'whatsapp_copy') bucket.whatsappCopied += 1;
    }
  }

  return {
    totalActiveOrders: activeOrders.length,
    onTimeSlaPercent,
    overdueOrderCount,
    staleOrderCount,
    totalOverdueValue,
    totalPendingQty: Math.round(totalPendingQty),
    logsLast7Days,
    gmailSentCount,
    gmailFailedCount,
    whatsappCopiedCount,
    autoTriggeredCount,
    byTrigger: triggerMeta.map((t) => ({
      triggerType: t.type,
      label: t.label,
      ...(triggerStats.get(t.type) || { gmailSent: 0, whatsappCopied: 0, failed: 0, total: 0 }),
    })),
    byRecipient: [
      { recipientType: 'party', label: 'Buyer Parties', count: recipientCounts.party },
      { recipientType: 'agent', label: 'Sales Agents', count: recipientCounts.agent },
      { recipientType: 'staff', label: 'Internal Office Staff', count: recipientCounts.staff },
    ],
    overdueByParty: Array.from(partyDelayMap.values()).sort(
      (a, b) => b.maxDaysOverdue - a.maxDaysOverdue || b.pendingValue - a.pendingValue
    ),
    overdueByAgent: Array.from(agentDelayMap.values())
      .map((a) => ({
        agentName: a.agentName,
        partyCount: a.partyIds.size,
        overdueCount: a.overdueCount,
        maxDaysOverdue: a.maxDaysOverdue,
        pendingValue: a.pendingValue,
      }))
      .sort((a, b) => b.overdueCount - a.overdueCount || b.pendingValue - a.pendingValue),
  };
}

function escapeCsvCell(value: string | number): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildAlertDeliveryLogsCsv(logs: DispatchAlertLogRecord[]): string {
  const headers = [
    'Date/Time',
    'Trigger',
    'Channel',
    'Status',
    'Auto-Triggered',
    'Recipient Type',
    'Recipient Name',
    'Recipient Target',
    'Entity Ref',
    'Party Name',
    'Subject',
    'Sent By',
    'Error',
  ];
  const rows = logs.map((l) => [
    l.createdAt,
    l.triggerType,
    l.channel,
    l.status,
    l.autoTriggered ? 'Yes' : 'No',
    l.recipientType,
    l.recipientName,
    l.recipientTarget,
    l.entityRef,
    l.partyName,
    l.subject,
    l.triggeredByName || l.triggeredByEmail,
    l.errorMessage,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function buildOverduePartyReportCsv(report: AlertAnalyticsReport): string {
  const headers = [
    'Buyer Party',
    'Sales Agent',
    'Overdue Orders',
    'Max Days Overdue',
    'Pending Qty',
    'Pending Value (INR)',
    'Alerts Delivered',
  ];
  const rows = report.overdueByParty.map((p) => [
    p.partyName,
    p.agentName,
    p.overdueCount,
    p.maxDaysOverdue,
    p.pendingQty,
    p.pendingValue,
    p.notifiedCount,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}
