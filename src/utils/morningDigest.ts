import {
  AccessPolicyRecord,
  AttendanceRecord,
  BaleMovement,
  DutyAssignment,
  EffectiveAccessResolution,
  getLocalIsoDate,
  isLoomRunning,
  LoomProductionLog,
  LoomRecord,
  MasterRecord,
  normalizeBaleMovementStatus,
  PackingSlip,
  Pricelist,
  PurchaseEntry,
  PurchaseOrder,
  resolveEffectiveAccess,
  resolveGovernedUserType,
  resolveTaskSmartBucket,
  ROLE_LABELS,
  SalesOrder,
  StaffRoleAssignment,
  SupportTicket,
  TaskItem,
  UserProfile,
  UserRole,
  WarpBeam,
  WorkspaceView,
} from '../types';

export type DigestPriorityTone = 'critical' | 'attention' | 'normal';

export interface DigestAlertItem {
  id: string;
  moduleId: WorkspaceView;
  moduleLabel: string;
  title: string;
  meta: string;
  tone: DigestPriorityTone;
  actionLabel: string;
}

export interface DigestModuleMetric {
  label: string;
  value: string;
  tone?: DigestPriorityTone;
}

export interface DigestModuleSection {
  id: string;
  title: string;
  primaryView: WorkspaceView;
  coveredModules: WorkspaceView[];
  summaryLine: string;
  urgentCount: number;
  dueTodayCount: number;
  metrics: DigestModuleMetric[];
  highlights: DigestAlertItem[];
  emptyMessage: string;
}

export interface StaffMemberDigestTarget {
  key: string;
  displayName: string;
  email: string;
  role: UserRole;
  roleLabel: string;
  department: string;
  designation: string;
  code: string;
  access: EffectiveAccessResolution;
  isCurrentUser: boolean;
}

export interface MorningDigestReport {
  generatedAtIso: string;
  todayIso: string;
  dateDisplay: string;
  greeting: string;
  target: StaffMemberDigestTarget;
  dailyActionNote: string;
  unlockedModuleLabels: string[];
  totals: {
    urgentCount: number;
    dueTodayCount: number;
    activeWorkCount: number;
    sectionsCount: number;
  };
  priorityQueue: DigestAlertItem[];
  sections: DigestModuleSection[];
}

export interface MorningDigestDataSource {
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  looms: LoomRecord[];
  loomProductionLogs: LoomProductionLog[];
  warpBeams: WarpBeam[];
  dutyAssignments: DutyAssignment[];
  attendanceRecords: AttendanceRecord[];
  purchases: PurchaseEntry[];
  purchaseOrders: PurchaseOrder[];
  pricelists: Pricelist[];
  tickets: SupportTicket[];
  tasks: TaskItem[];
  masterRecords: MasterRecord[];
}

const MODULE_DISPLAY_LABELS: Partial<Record<WorkspaceView, string>> = {
  dashboard: 'Overview',
  'my-day': 'My Day',
  reports: 'Reports',
  orders: 'Sales Orders',
  pricelists: 'Pricelists',
  waiting: 'Waiting List',
  supply: 'Supply & Dispatch',
  packing: 'Packing Slips',
  'bale-movement': 'Bale Movement',
  'dispatch-alerts': 'Dispatch Alerts',
  looms: 'Looms & Production',
  warp: 'Warp & Beams',
  duties: 'Duty Roster',
  attendance: 'Attendance',
  purchases: 'Purchases & POs',
  parties: 'Parties',
  agents: 'Agents',
  items: 'Catalog',
  masters: 'Masters',
  tickets: 'CRM Tickets',
  'access-control': 'Access Rights',
  audit: 'Audit Trail',
  backup: 'Backup',
};

function normEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

function normName(name?: string | null): string {
  return (name || '').trim().toLowerCase();
}

function formatReadableDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getTimeGreeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatQty(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-IN');
}

function isOrderActive(order: SalesOrder): boolean {
  return (
    order.status === 'Open' ||
    order.status === 'Partially Shipped' ||
    order.status === 'Ready to Close'
  );
}

function isDutyOpen(duty: DutyAssignment): boolean {
  return duty.status !== 'Completed' && duty.status !== 'Cancelled';
}

function isDutyAssignedToTarget(
  duty: DutyAssignment,
  target: StaffMemberDigestTarget
): boolean {
  const email = normEmail(target.email);
  const name = normName(target.displayName);
  if (
    email &&
    Array.isArray(duty.taggedEmails) &&
    duty.taggedEmails.some((e) => normEmail(e) === email)
  ) {
    return true;
  }
  if (
    Array.isArray(duty.taggedAssignees) &&
    duty.taggedAssignees.some(
      (a) =>
        (email && normEmail(a.email) === email) ||
        (name && normName(a.name) === name)
    )
  ) {
    return true;
  }
  return false;
}

function isTaskForTarget(task: TaskItem, target: StaffMemberDigestTarget): boolean {
  const email = normEmail(target.email);
  const name = normName(target.displayName);
  if (!email && !name) return true;
  const assigneeEmail = normEmail(task.assigneeEmail);
  const ownerEmail = normEmail(task.ownerEmail);
  if (email && (assigneeEmail === email || ownerEmail === email)) return true;
  if (name && normName(task.assigneeName) === name) return true;
  // Shared unassigned team tasks are also visible to managers/admins
  if (
    task.scope === 'shared' &&
    !assigneeEmail &&
    (target.role === 'super_admin' || target.role === 'admin')
  ) {
    return true;
  }
  return false;
}

function resolveAccessForStaffMember(
  role: UserRole,
  email: string,
  accessPolicies: AccessPolicyRecord[]
): EffectiveAccessResolution {
  if (role === 'super_admin') {
    return resolveEffectiveAccess('super_admin');
  }
  const userType = resolveGovernedUserType(role, false, false);
  const cleanEmail = normEmail(email);
  const rolePolicy =
    accessPolicies.find(
      (p) => p.scope === 'role' && p.userType === userType
    ) || null;
  const userOverride =
    cleanEmail
      ? accessPolicies.find(
          (p) =>
            p.scope === 'user' &&
            normEmail(p.targetKey) === cleanEmail
        ) || null
      : null;

  return resolveEffectiveAccess(role, {
    rolePolicy,
    userOverride,
  });
}

/**
 * Builds the complete roster of active working staff with each person's
 * effective module access resolved from Access Rights policies.
 */
export function buildWorkingStaffTargets(params: {
  currentProfile: UserProfile;
  currentEffectiveAccess: EffectiveAccessResolution;
  currentMasterProfile: MasterRecord | null;
  staffRoles: StaffRoleAssignment[];
  workspaceUsers: UserProfile[];
  masterRecords: MasterRecord[];
  accessPolicies: AccessPolicyRecord[];
}): StaffMemberDigestTarget[] {
  const {
    currentProfile,
    currentEffectiveAccess,
    currentMasterProfile,
    staffRoles,
    workspaceUsers,
    masterRecords,
    accessPolicies,
  } = params;

  const byEmail = new Map<string, StaffMemberDigestTarget>();
  const currentEmail = normEmail(currentProfile.email);

  const findMasterByEmail = (email: string): MasterRecord | null => {
    const clean = normEmail(email);
    if (!clean) return null;
    return (
      masterRecords.find(
        (m) => normEmail(m.email) === clean || normEmail(m.portalEmail) === clean
      ) || null
    );
  };

  // 1. Always include current signed-in staff member first
  if (currentEmail) {
    byEmail.set(currentEmail, {
      key: currentEmail,
      displayName: currentProfile.displayName || currentProfile.email,
      email: currentEmail,
      role: currentProfile.role,
      roleLabel: ROLE_LABELS[currentProfile.role] || currentProfile.role,
      department: currentMasterProfile?.department || '',
      designation:
        currentMasterProfile?.designation || currentMasterProfile?.category || '',
      code: currentMasterProfile?.code || '',
      access: currentEffectiveAccess,
      isCurrentUser: true,
    });
  }

  // 2. Active staff role assignments
  for (const assignment of staffRoles) {
    if (assignment.active === false) continue;
    const email = normEmail(assignment.email);
    if (!email || byEmail.has(email)) continue;
    const master = findMasterByEmail(email);
    byEmail.set(email, {
      key: email,
      displayName: assignment.displayName || master?.name || assignment.email,
      email,
      role: assignment.role,
      roleLabel: ROLE_LABELS[assignment.role] || assignment.role,
      department: master?.department || '',
      designation: master?.designation || master?.category || '',
      code: master?.code || '',
      access: resolveAccessForStaffMember(assignment.role, email, accessPolicies),
      isCurrentUser: email === currentEmail,
    });
  }

  // 3. Any additional staff workspace users
  for (const user of workspaceUsers) {
    if (user.role === 'client') continue;
    const email = normEmail(user.email);
    if (!email || byEmail.has(email)) continue;
    const master = findMasterByEmail(email);
    byEmail.set(email, {
      key: email,
      displayName: user.displayName || master?.name || user.email,
      email,
      role: user.role,
      roleLabel: ROLE_LABELS[user.role] || user.role,
      department: master?.department || '',
      designation: master?.designation || master?.category || '',
      code: master?.code || '',
      access: resolveAccessForStaffMember(user.role, email, accessPolicies),
      isCurrentUser: email === currentEmail,
    });
  }

  // 4. Portal-enabled active staff master records
  for (const master of masterRecords) {
    if (master.status === 'Inactive' || !master.portalEnabled) continue;
    const role = master.portalRole;
    if (!role || role === 'client') continue;
    const email = normEmail(master.portalEmail || master.email);
    if (!email || byEmail.has(email)) continue;
    byEmail.set(email, {
      key: email,
      displayName: master.name || email,
      email,
      role,
      roleLabel: ROLE_LABELS[role] || role,
      department: master.department || '',
      designation: master.designation || master.category || '',
      code: master.code || '',
      access: resolveAccessForStaffMember(role, email, accessPolicies),
      isCurrentUser: email === currentEmail,
    });
  }

  const list = Array.from(byEmail.values());
  list.sort((a, b) => {
    if (a.isCurrentUser !== b.isCurrentUser) return a.isCurrentUser ? -1 : 1;
    return a.displayName.localeCompare(b.displayName);
  });
  return list;
}

/**
 * Generates a real-time, module-access-filtered Morning Digest for a staff member.
 */
export function buildMorningDigestForStaff(
  target: StaffMemberDigestTarget,
  data: MorningDigestDataSource,
  now: Date = new Date()
): MorningDigestReport {
  const todayIso = getLocalIsoDate(now);
  const allowed = new Set<WorkspaceView>(target.access.allowedModules);
  const hasAny = (...views: WorkspaceView[]) => views.some((v) => allowed.has(v));
  const sections: DigestModuleSection[] = [];
  const allHighlights: DigestAlertItem[] = [];

  // -------------------------------------------------------------------------
  // 1. My Day & Personal Priorities
  // -------------------------------------------------------------------------
  if (hasAny('my-day', 'dashboard')) {
    const myOpenTasks = data.tasks.filter(
      (t) => t.status === 'open' && isTaskForTarget(t, target)
    );
    const overdueTasks = myOpenTasks.filter(
      (t) => resolveTaskSmartBucket(t, todayIso) === 'overdue'
    );
    const todayTasks = myOpenTasks.filter(
      (t) => resolveTaskSmartBucket(t, todayIso) === 'today'
    );
    const urgentTasks = myOpenTasks.filter(
      (t) => t.priority === 'urgent' || t.priority === 'high'
    );

    const highlights: DigestAlertItem[] = [];
    for (const t of overdueTasks.slice(0, 3)) {
      highlights.push({
        id: `task-overdue-${t.id}`,
        moduleId: 'my-day',
        moduleLabel: 'My Day',
        title: t.title,
        meta: `Overdue since ${t.dueDate}${t.linkedEntityLabel ? ` · ${t.linkedEntityLabel}` : ''}`,
        tone: 'critical',
        actionLabel: 'Open My Day',
      });
    }
    for (const t of todayTasks.slice(0, Math.max(1, 4 - highlights.length))) {
      highlights.push({
        id: `task-today-${t.id}`,
        moduleId: 'my-day',
        moduleLabel: 'My Day',
        title: t.title,
        meta: `Due today${t.dueTime ? ` at ${t.dueTime}` : ''}${t.priority !== 'normal' ? ` · ${t.priority}` : ''}`,
        tone: t.priority === 'urgent' ? 'critical' : 'attention',
        actionLabel: 'Open My Day',
      });
    }

    sections.push({
      id: 'sec-my-day',
      title: 'My Day & Personal Tasks',
      primaryView: 'my-day',
      coveredModules: ['my-day'],
      summaryLine:
        myOpenTasks.length === 0
          ? 'Your task list is clear for this morning.'
          : `${overdueTasks.length} overdue · ${todayTasks.length} scheduled today · ${myOpenTasks.length} open total`,
      urgentCount: overdueTasks.length,
      dueTodayCount: todayTasks.length,
      metrics: [
        {
          label: 'Overdue',
          value: String(overdueTasks.length),
          tone: overdueTasks.length > 0 ? 'critical' : 'normal',
        },
        {
          label: 'Due Today',
          value: String(todayTasks.length),
          tone: todayTasks.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'High / Urgent',
          value: String(urgentTasks.length),
          tone: urgentTasks.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'All Open',
          value: String(myOpenTasks.length),
        },
      ],
      highlights,
      emptyMessage: 'No overdue or due-today tasks on your list.',
    });
    allHighlights.push(...highlights);
  }

  // -------------------------------------------------------------------------
  // 2. Sales & Order Book
  // -------------------------------------------------------------------------
  if (hasAny('orders', 'waiting', 'pricelists')) {
    const covered: WorkspaceView[] = (
      ['orders', 'waiting', 'pricelists'] as WorkspaceView[]
    ).filter((m) => allowed.has(m));
    const activeOrders = data.orders.filter(isOrderActive);
    const draftOrders = data.orders.filter((o) => o.status === 'Draft');
    const overdueOrders = activeOrders.filter(
      (o) => Boolean(o.dueDate) && o.dueDate < todayIso
    );
    const dueTodayOrders = activeOrders.filter((o) => o.dueDate === todayIso);
    const vipUrgentOrders = activeOrders.filter(
      (o) => o.priority === 'Urgent' || o.priority === 'VIP Dispatch'
    );
    const readyToCloseOrders = data.orders.filter(
      (o) => o.status === 'Ready to Close'
    );
    const pendingQty = activeOrders.reduce(
      (sum, o) =>
        sum +
        Math.max(
          0,
          (o.totalOrderedQty || 0) -
            (o.totalDispatchedQty || 0) -
            (o.totalScrappedQty || 0)
        ),
      0
    );

    const highlights: DigestAlertItem[] = [];
    if (draftOrders.length > 0 && target.access.perms.canApproveDrafts) {
      highlights.push({
        id: 'orders-drafts',
        moduleId: 'orders',
        moduleLabel: 'Sales Orders',
        title: `${draftOrders.length} draft ${draftOrders.length === 1 ? 'order' : 'orders'} awaiting approval`,
        meta: draftOrders
          .slice(0, 3)
          .map((o) => `${o.globalOrderNumber} (${o.partyName})`)
          .join(' · '),
        tone: 'attention',
        actionLabel: 'Review Drafts',
      });
    }
    for (const o of overdueOrders.slice(0, 3)) {
      const bal = Math.max(
        0,
        (o.totalOrderedQty || 0) - (o.totalDispatchedQty || 0)
      );
      highlights.push({
        id: `order-overdue-${o.id}`,
        moduleId: allowed.has('orders') ? 'orders' : 'waiting',
        moduleLabel: 'Sales Orders',
        title: `${o.globalOrderNumber} · ${o.partyName}`,
        meta: `Overdue EDD ${o.dueDate} · Balance ${formatQty(bal)} · ${o.priority}`,
        tone: 'critical',
        actionLabel: 'Open Orders',
      });
    }
    for (const o of dueTodayOrders.slice(0, 2)) {
      highlights.push({
        id: `order-today-${o.id}`,
        moduleId: allowed.has('orders') ? 'orders' : 'waiting',
        moduleLabel: 'Sales Orders',
        title: `${o.globalOrderNumber} · ${o.partyName}`,
        meta: `Delivery due today · ${o.status} · ${o.transport || 'Transport TBD'}`,
        tone: 'attention',
        actionLabel: 'Open Orders',
      });
    }
    if (readyToCloseOrders.length > 0 && highlights.length < 4) {
      highlights.push({
        id: 'orders-ready-close',
        moduleId: 'orders',
        moduleLabel: 'Sales Orders',
        title: `${readyToCloseOrders.length} ${readyToCloseOrders.length === 1 ? 'order' : 'orders'} ready to close`,
        meta: readyToCloseOrders
          .slice(0, 3)
          .map((o) => o.globalOrderNumber)
          .join(' · '),
        tone: 'normal',
        actionLabel: 'Close Orders',
      });
    }

    const salesUrgent =
      overdueOrders.length +
      (target.access.perms.canApproveDrafts ? draftOrders.length : 0);

    sections.push({
      id: 'sec-sales',
      title: 'Sales & Order Book',
      primaryView: allowed.has('orders') ? 'orders' : covered[0],
      coveredModules: covered,
      summaryLine:
        activeOrders.length === 0 && draftOrders.length === 0
          ? 'No active or draft sales orders on the book.'
          : `${activeOrders.length} active orders (${formatQty(pendingQty)} balance qty) · ${overdueOrders.length} overdue`,
      urgentCount: salesUrgent,
      dueTodayCount: dueTodayOrders.length,
      metrics: [
        {
          label: 'Overdue EDD',
          value: String(overdueOrders.length),
          tone: overdueOrders.length > 0 ? 'critical' : 'normal',
        },
        {
          label: 'Due Today',
          value: String(dueTodayOrders.length),
          tone: dueTodayOrders.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'VIP / Urgent',
          value: String(vipUrgentOrders.length),
          tone: vipUrgentOrders.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'Drafts Pending',
          value: String(draftOrders.length),
          tone: draftOrders.length > 0 ? 'attention' : 'normal',
        },
      ],
      highlights,
      emptyMessage: 'All active orders are on schedule with no urgent backlog.',
    });
    allHighlights.push(...highlights);
  }

  // -------------------------------------------------------------------------
  // 3. Dispatch, Packing Slips & Bale Movement
  // -------------------------------------------------------------------------
  if (hasAny('packing', 'bale-movement', 'supply', 'dispatch-alerts')) {
    const covered: WorkspaceView[] = (
      ['packing', 'bale-movement', 'supply', 'dispatch-alerts'] as WorkspaceView[]
    ).filter((m) => allowed.has(m));

    const inGodown = data.baleMovements.filter(
      (m) => normalizeBaleMovementStatus(m.status) === 'In Godown'
    );
    const toTransport = data.baleMovements.filter(
      (m) => normalizeBaleMovementStatus(m.status) === 'To Transport'
    );
    const todayBales = data.baleMovements.filter(
      (m) => m.movementDate === todayIso
    );
    const slipsMissingLr = data.packingSlips.filter(
      (s) => !(s.lrNumber || '').trim()
    );
    const unbilledBales = data.baleMovements.filter(
      (m) => !(m.invoiceNumber || '').trim()
    );

    // Godown breakdown for In Godown bales (G1, G2, custom)
    const godownCounts = new Map<string, number>();
    for (const m of inGodown) {
      const g = (m.godown || '').trim() || 'Unassigned';
      godownCounts.set(g, (godownCounts.get(g) || 0) + 1);
    }
    const godownBreakdown = Array.from(godownCounts.entries())
      .map(([g, c]) => `${g}: ${c}`)
      .join(' · ');

    const highlights: DigestAlertItem[] = [];
    if (toTransport.length > 0 && allowed.has('bale-movement')) {
      highlights.push({
        id: 'bales-to-transport',
        moduleId: 'bale-movement',
        moduleLabel: 'Bale Movement',
        title: `${toTransport.length} ${toTransport.length === 1 ? 'bale' : 'bales'} at transport awaiting LR`,
        meta: toTransport
          .slice(0, 3)
          .map((m) => `${m.baleNumber}${m.transport ? ` (${m.transport})` : ''}`)
          .join(' · '),
        tone: 'critical',
        actionLabel: 'Update LRs',
      });
    }
    if (inGodown.length > 0 && allowed.has('bale-movement')) {
      highlights.push({
        id: 'bales-in-godown',
        moduleId: 'bale-movement',
        moduleLabel: 'Bale Movement',
        title: `${inGodown.length} ${inGodown.length === 1 ? 'bale' : 'bales'} ready in godown for handover`,
        meta: godownBreakdown || 'Ready for transport dispatch',
        tone: 'attention',
        actionLabel: 'Open Bale Log',
      });
    }
    if (slipsMissingLr.length > 0 && allowed.has('packing')) {
      highlights.push({
        id: 'slips-missing-lr',
        moduleId: 'packing',
        moduleLabel: 'Packing Slips',
        title: `${slipsMissingLr.length} packing ${slipsMissingLr.length === 1 ? 'slip' : 'slips'} pending LR entry`,
        meta: slipsMissingLr
          .slice(0, 3)
          .map((s) => `${s.serialNumber} (${s.partyName})`)
          .join(' · '),
        tone: 'attention',
        actionLabel: 'Open Packing',
      });
    }

    sections.push({
      id: 'sec-dispatch',
      title: 'Dispatch, Packing & Bale Log',
      primaryView: allowed.has('bale-movement')
        ? 'bale-movement'
        : allowed.has('packing')
        ? 'packing'
        : covered[0],
      coveredModules: covered,
      summaryLine:
        inGodown.length === 0 && toTransport.length === 0 && slipsMissingLr.length === 0
          ? 'No pending bales in godown or missing transport LRs.'
          : `${inGodown.length} in godown · ${toTransport.length} awaiting LR · ${slipsMissingLr.length} slips missing LR`,
      urgentCount: toTransport.length,
      dueTodayCount: inGodown.length + todayBales.length,
      metrics: [
        {
          label: 'In Godown',
          value: String(inGodown.length),
          tone: inGodown.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'Awaiting LR',
          value: String(toTransport.length),
          tone: toTransport.length > 0 ? 'critical' : 'normal',
        },
        {
          label: 'Slips No LR',
          value: String(slipsMissingLr.length),
          tone: slipsMissingLr.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'Unbilled Bales',
          value: String(unbilledBales.length),
        },
      ],
      highlights,
      emptyMessage: 'Dispatch floor is clear — all logged bales have LRs recorded.',
    });
    allHighlights.push(...highlights);
  }

  // -------------------------------------------------------------------------
  // 4. Production — Looms & Warp Beams
  // -------------------------------------------------------------------------
  if (hasAny('looms', 'warp')) {
    const covered: WorkspaceView[] = (['looms', 'warp'] as WorkspaceView[]).filter(
      (m) => allowed.has(m)
    );
    const runningLooms = data.looms.filter((l) => isLoomRunning(l.status));
    const stoppedLooms = data.looms.filter((l) => !isLoomRunning(l.status));
    const beamsInStock = data.warpBeams.filter((b) => b.status === 'In Stock');
    const beamsLoaded = data.warpBeams.filter(
      (b) => b.status === 'Loaded on Powerloom'
    );
    const todayLogs = data.loomProductionLogs.filter(
      (log) => log.logDate === todayIso
    );
    const todayProducedQty = todayLogs.reduce(
      (sum, log) => sum + (Number(log.producedQty) || 0),
      0
    );

    const highlights: DigestAlertItem[] = [];
    for (const loom of stoppedLooms.slice(0, 3)) {
      highlights.push({
        id: `loom-stopped-${loom.id}`,
        moduleId: 'looms',
        moduleLabel: 'Looms',
        title: `${loom.unit} · Loom ${loom.loomNumber} (${loom.status})`,
        meta: `${loom.runningQuality || 'No quality set'}${loom.operatorName ? ` · ${loom.operatorName}` : ''}`,
        tone: 'critical',
        actionLabel: 'Inspect Loom',
      });
    }
    if (beamsInStock.length > 0 && allowed.has('warp')) {
      highlights.push({
        id: 'warp-in-stock',
        moduleId: 'warp',
        moduleLabel: 'Warp & Beams',
        title: `${beamsInStock.length} warp ${beamsInStock.length === 1 ? 'beam' : 'beams'} in stock ready for mounting`,
        meta: beamsInStock
          .slice(0, 3)
          .map((b) => `${b.beamNumber} (${b.quality})`)
          .join(' · '),
        tone: 'normal',
        actionLabel: 'Open Warp',
      });
    }

    sections.push({
      id: 'sec-production',
      title: 'Production — Looms & Warp',
      primaryView: allowed.has('looms') ? 'looms' : 'warp',
      coveredModules: covered,
      summaryLine:
        data.looms.length === 0 && data.warpBeams.length === 0
          ? 'No looms or warp beams registered yet.'
          : `${runningLooms.length}/${data.looms.length} looms running · ${stoppedLooms.length} stopped · ${beamsInStock.length} beams ready`,
      urgentCount: stoppedLooms.length,
      dueTodayCount: todayLogs.length,
      metrics: [
        {
          label: 'Running Looms',
          value: `${runningLooms.length}/${data.looms.length}`,
        },
        {
          label: 'Stopped / Down',
          value: String(stoppedLooms.length),
          tone: stoppedLooms.length > 0 ? 'critical' : 'normal',
        },
        {
          label: 'Beams In Stock',
          value: String(beamsInStock.length),
        },
        {
          label: 'Today Output',
          value: todayProducedQty > 0 ? formatQty(todayProducedQty) : `${beamsLoaded.length} loaded`,
        },
      ],
      highlights,
      emptyMessage: 'All looms are running smoothly with no downtime reported.',
    });
    allHighlights.push(...highlights);
  }

  // -------------------------------------------------------------------------
  // 5. Workforce — Duties & Attendance
  // -------------------------------------------------------------------------
  if (hasAny('duties', 'attendance')) {
    const covered: WorkspaceView[] = (
      ['duties', 'attendance'] as WorkspaceView[]
    ).filter((m) => allowed.has(m));

    const openDutiesAll = data.dutyAssignments.filter(isDutyOpen);
    const myOpenDuties = openDutiesAll.filter((d) =>
      isDutyAssignedToTarget(d, target)
    );
    const relevantDuties =
      target.role === 'super_admin' || target.role === 'admin'
        ? openDutiesAll
        : myOpenDuties;

    const overdueDuties = relevantDuties.filter(
      (d) => Boolean(d.dueDate) && d.dueDate < todayIso
    );
    const todayDuties = relevantDuties.filter(
      (d) => d.dutyDate === todayIso || d.dueDate === todayIso
    );

    const todayAttendance = data.attendanceRecords.filter(
      (r) => r.attendanceDate === todayIso
    );
    const presentToday = todayAttendance.filter(
      (r) => r.status === 'Present' || r.status === 'Half Day'
    ).length;
    const absentOrLeaveToday = todayAttendance.filter(
      (r) => r.status === 'Absent' || r.status === 'Leave'
    ).length;
    const lateToday = todayAttendance.filter(
      (r) => r.punctuality === 'Late'
    ).length;

    const highlights: DigestAlertItem[] = [];
    for (const d of overdueDuties.slice(0, 2)) {
      highlights.push({
        id: `duty-overdue-${d.id}`,
        moduleId: 'duties',
        moduleLabel: 'Duties',
        title: `${d.dutyNumber} · ${d.title}`,
        meta: `Overdue ${d.dueDate} · ${d.shift} · ${d.priority}`,
        tone: 'critical',
        actionLabel: 'Open Duties',
      });
    }
    for (const d of todayDuties.slice(0, 2)) {
      highlights.push({
        id: `duty-today-${d.id}`,
        moduleId: 'duties',
        moduleLabel: 'Duties',
        title: `${d.dutyNumber} · ${d.title}`,
        meta: `Today · ${d.shift}${d.locationOrUnit ? ` · ${d.locationOrUnit}` : ''}`,
        tone: d.priority === 'Urgent' ? 'critical' : 'attention',
        actionLabel: 'Open Duties',
      });
    }
    if (allowed.has('attendance') && todayAttendance.length === 0) {
      highlights.push({
        id: 'attendance-unmarked',
        moduleId: 'attendance',
        moduleLabel: 'Attendance',
        title: "Today's attendance roll call not marked yet",
        meta: `Date ${todayIso} · Mark morning shift check-ins`,
        tone: 'attention',
        actionLabel: 'Mark Attendance',
      });
    } else if (allowed.has('attendance') && (absentOrLeaveToday > 0 || lateToday > 0)) {
      highlights.push({
        id: 'attendance-summary',
        moduleId: 'attendance',
        moduleLabel: 'Attendance',
        title: `${presentToday} present · ${absentOrLeaveToday} absent/leave · ${lateToday} late`,
        meta: `Morning roll call recorded for ${todayIso}`,
        tone: absentOrLeaveToday > 0 ? 'attention' : 'normal',
        actionLabel: 'View Roll Call',
      });
    }

    sections.push({
      id: 'sec-workforce',
      title: 'Workforce — Duties & Attendance',
      primaryView: allowed.has('duties') ? 'duties' : 'attendance',
      coveredModules: covered,
      summaryLine: `${relevantDuties.length} active duties (${myOpenDuties.length} assigned to you) · ${
        todayAttendance.length > 0
          ? `${presentToday} present today`
          : 'attendance pending today'
      }`,
      urgentCount: overdueDuties.length,
      dueTodayCount:
        todayDuties.length + (allowed.has('attendance') && todayAttendance.length === 0 ? 1 : 0),
      metrics: [
        {
          label: 'Overdue Duties',
          value: String(overdueDuties.length),
          tone: overdueDuties.length > 0 ? 'critical' : 'normal',
        },
        {
          label: 'Today Duties',
          value: String(todayDuties.length),
          tone: todayDuties.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'Present Today',
          value: todayAttendance.length > 0 ? String(presentToday) : 'Pending',
          tone: todayAttendance.length === 0 ? 'attention' : 'normal',
        },
        {
          label: 'Absent / Late',
          value: `${absentOrLeaveToday} / ${lateToday}`,
        },
      ],
      highlights,
      emptyMessage: 'No pending duties or attendance exceptions for this morning.',
    });
    allHighlights.push(...highlights);
  }

  // -------------------------------------------------------------------------
  // 6. Procurement — Purchase Orders & Inward Entries
  // -------------------------------------------------------------------------
  if (hasAny('purchases')) {
    const openPos = data.purchaseOrders.filter(
      (po) => po.status === 'Issued' || po.status === 'Partially Received'
    );
    const overduePos = openPos.filter(
      (po) => Boolean(po.expectedDeliveryDate) && po.expectedDeliveryDate < todayIso
    );
    const dueTodayPos = openPos.filter(
      (po) => po.expectedDeliveryDate === todayIso
    );
    const draftPurchases = data.purchases.filter((p) => p.status === 'Draft');

    const highlights: DigestAlertItem[] = [];
    for (const po of overduePos.slice(0, 2)) {
      highlights.push({
        id: `po-overdue-${po.id}`,
        moduleId: 'purchases',
        moduleLabel: 'Purchases',
        title: `${po.poNumber} · ${po.vendorName}`,
        meta: `Overdue inward delivery (${po.expectedDeliveryDate}) · ${po.godown}`,
        tone: 'critical',
        actionLabel: 'Open Purchases',
      });
    }
    for (const po of dueTodayPos.slice(0, 2)) {
      highlights.push({
        id: `po-today-${po.id}`,
        moduleId: 'purchases',
        moduleLabel: 'Purchases',
        title: `${po.poNumber} · ${po.vendorName}`,
        meta: `Expected inward today · ${po.godown}`,
        tone: 'attention',
        actionLabel: 'Open Purchases',
      });
    }
    if (draftPurchases.length > 0) {
      highlights.push({
        id: 'purchases-drafts',
        moduleId: 'purchases',
        moduleLabel: 'Purchases',
        title: `${draftPurchases.length} draft inward ${draftPurchases.length === 1 ? 'entry' : 'entries'} awaiting finalisation`,
        meta: draftPurchases
          .slice(0, 3)
          .map((p) => `${p.entryNumber} (${p.vendorName})`)
          .join(' · '),
        tone: 'attention',
        actionLabel: 'Finalise Entries',
      });
    }

    sections.push({
      id: 'sec-purchases',
      title: 'Procurement & Inward',
      primaryView: 'purchases',
      coveredModules: ['purchases'],
      summaryLine:
        openPos.length === 0 && draftPurchases.length === 0
          ? 'No pending purchase orders or draft inward entries.'
          : `${openPos.length} open POs · ${overduePos.length} overdue · ${draftPurchases.length} draft receipts`,
      urgentCount: overduePos.length,
      dueTodayCount: dueTodayPos.length + draftPurchases.length,
      metrics: [
        {
          label: 'Open POs',
          value: String(openPos.length),
        },
        {
          label: 'Overdue POs',
          value: String(overduePos.length),
          tone: overduePos.length > 0 ? 'critical' : 'normal',
        },
        {
          label: 'Expected Today',
          value: String(dueTodayPos.length),
          tone: dueTodayPos.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'Draft Receipts',
          value: String(draftPurchases.length),
          tone: draftPurchases.length > 0 ? 'attention' : 'normal',
        },
      ],
      highlights,
      emptyMessage: 'All inward purchase orders and entries are up to date.',
    });
    allHighlights.push(...highlights);
  }

  // -------------------------------------------------------------------------
  // 7. CRM & Support Tickets
  // -------------------------------------------------------------------------
  if (hasAny('tickets')) {
    const openTickets = data.tickets.filter((t) => t.status !== 'Resolved');
    const urgentTickets = openTickets.filter(
      (t) => t.priority === 'Urgent' || t.priority === 'High'
    );
    const awaitingReply = openTickets.filter((t) => t.status === 'Open');

    const highlights: DigestAlertItem[] = [];
    for (const t of urgentTickets.slice(0, 3)) {
      highlights.push({
        id: `ticket-${t.id}`,
        moduleId: 'tickets',
        moduleLabel: 'CRM Tickets',
        title: `${t.ticketNumber} · ${t.subject}`,
        meta: `${t.partyName} · ${t.priority || 'Normal'} · ${t.status}`,
        tone: t.priority === 'Urgent' ? 'critical' : 'attention',
        actionLabel: 'Reply Ticket',
      });
    }
    if (highlights.length === 0 && awaitingReply.length > 0) {
      const first = awaitingReply[0];
      highlights.push({
        id: `ticket-open-${first.id}`,
        moduleId: 'tickets',
        moduleLabel: 'CRM Tickets',
        title: `${first.ticketNumber} · ${first.subject}`,
        meta: `${first.partyName} · Open ticket awaiting response`,
        tone: 'attention',
        actionLabel: 'Open CRM',
      });
    }

    sections.push({
      id: 'sec-tickets',
      title: 'CRM & Support Tickets',
      primaryView: 'tickets',
      coveredModules: ['tickets'],
      summaryLine:
        openTickets.length === 0
          ? 'No open client tickets this morning.'
          : `${openTickets.length} open tickets · ${urgentTickets.length} urgent/high priority`,
      urgentCount: urgentTickets.length,
      dueTodayCount: awaitingReply.length,
      metrics: [
        {
          label: 'Open Tickets',
          value: String(openTickets.length),
          tone: openTickets.length > 0 ? 'attention' : 'normal',
        },
        {
          label: 'Urgent / High',
          value: String(urgentTickets.length),
          tone: urgentTickets.length > 0 ? 'critical' : 'normal',
        },
        {
          label: 'Unassigned / New',
          value: String(awaitingReply.length),
        },
        {
          label: 'In Progress',
          value: String(
            openTickets.filter((t) => t.status === 'In Progress').length
          ),
        },
      ],
      highlights,
      emptyMessage: 'Client inbox is clear — zero open support tickets.',
    });
    allHighlights.push(...highlights);
  }

  // Sort priority queue: critical -> attention -> normal
  const toneRank: Record<DigestPriorityTone, number> = {
    critical: 0,
    attention: 1,
    normal: 2,
  };
  const priorityQueue = [...allHighlights]
    .sort((a, b) => toneRank[a.tone] - toneRank[b.tone])
    .slice(0, 6);

  const urgentCount = sections.reduce((sum, s) => sum + s.urgentCount, 0);
  const dueTodayCount = sections.reduce((sum, s) => sum + s.dueTodayCount, 0);
  const activeWorkCount = allHighlights.length;

  const unlockedModuleLabels = target.access.allowedModules
    .filter((m) => m !== 'dashboard')
    .map((m) => MODULE_DISPLAY_LABELS[m] || m);

  return {
    generatedAtIso: now.toISOString(),
    todayIso,
    dateDisplay: formatReadableDate(todayIso),
    greeting: getTimeGreeting(now),
    target,
    dailyActionNote: (target.access.limitations.dailyActionNote || '').trim(),
    unlockedModuleLabels,
    totals: {
      urgentCount,
      dueTodayCount,
      activeWorkCount,
      sectionsCount: sections.length,
    },
    priorityQueue,
    sections,
  };
}

/**
 * Formats a clean plain-text Morning Briefing ready to share via WhatsApp or Email.
 */
export function formatMorningDigestAsText(
  report: MorningDigestReport,
  companyTitle: string
): string {
  const lines: string[] = [];
  lines.push(`${companyTitle} — MORNING BRIEFING`);
  lines.push(`${report.dateDisplay}`);
  lines.push(
    `Staff: ${report.target.displayName} (${report.target.roleLabel}${
      report.target.department ? ` · ${report.target.department}` : ''
    })`
  );
  if (report.dailyActionNote) {
    lines.push(`Directive: ${report.dailyActionNote}`);
  }
  lines.push(
    `Summary: ${report.totals.urgentCount} Urgent · ${report.totals.dueTodayCount} Due Today · ${report.totals.sectionsCount} Active Modules`
  );
  lines.push('');

  for (const sec of report.sections) {
    lines.push(`[${sec.title.toUpperCase()}]`);
    lines.push(`  ${sec.summaryLine}`);
    for (const h of sec.highlights) {
      const marker = h.tone === 'critical' ? '!' : '-';
      lines.push(`  ${marker} ${h.title} (${h.meta})`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
