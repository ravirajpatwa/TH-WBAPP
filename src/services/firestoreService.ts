import type { User } from 'firebase/auth';
import { apiRequest, emitDbChange, subscribeDbTopic } from './dbClient';
import {
  mirrorSingleStaffRoleToFirestore,
  publishInboxRealtimeEvent,
} from './inboxRealtimeService';
import {
  AccessPolicyRecord,
  Agent,
  AgentFormPayload,
  AgentSelfSignupPayload,
  AttendanceRecord,
  AttendanceUpsertItem,
  BaleMovement,
  BaleMovementStatus,
  BookmarkColorKey,
  BookmarkTag,
  BulkAttendanceUpsertResponse,
  BulkLoomProductionLogInput,
  WorkforcePortalScorecardPayload,
  CatalogItem,
  CatalogItemInput,
  ChangeLoomQualityInput,
  CreateBaleMovementInput,
  CreateDutyAssignmentInput,
  CreateLoomBundleInput,
  CreateLoomInput,
  CreateLoomProductionLogInput,
  CreateMasterRecordInput,
  CreateOperationChatInput,
  CreatePackingSlipInput,
  CreatePricelistInput,
  CreatePurchaseEntryInput,
  CreatePurchaseOrderInput,
  CreateTaskInput,
  CreateTaskListInput,
  CreateTicketInput,
  CreateUserNoteInput,
  CreateVendorInput,
  CreateWarpBeamInput,
  CurrencyCode,
  DEFAULT_MANUFACTURING_UNITS,
  DutyAssignment,
  DutyStatus,
  getRolePolicyDocId,
  getUserPolicyDocId,
  GlobalCounter,
  GovernedUserType,
  InboxLiveChannel,
  InboxReadReceipt,
  isAdminOrAbove,
  isStaffRole,
  IssueWarpBeamToLoomInput,
  LoomBundle,
  LoomProductionLog,
  LoomRecord,
  LoomStatus,
  ManufacturingUnitConfig,
  mergeManufacturingUnitConfigs,
  MasterRecord,
  MasterRecordStatus,
  OperationChatStatus,
  OperationChatThread,
  OrderBookmark,
  OrderBookmarkVisibility,
  OrderDeliverySyncSummary,
  OrderLineItem,
  OrderPriority,
  OrderStatus,
  RestoreOrderPayload,
  ScrapOrderPayload,
  PackingAllocation,
  PackingSettlementSummary,
  PackingSlip,
  PackingSlipStakeholder,
  Party,
  PartyAccountStatus,
  getPartyDisplayName,
  PortalSelection,
  Pricelist,
  PricelistStatus,
  ProductionOutputUnit,
  ProductionShift,
  PurchaseEntry,
  PurchaseOrder,
  PurchaseOrderStatus,
  SalesOrder,
  SaveAccessPolicyInput,
  StaffRole,
  StaffRoleAssignment,
  SupportTicket,
  TaskItem,
  TaskList,
  TaskTriageAction,
  TicketAttachment,
  TicketPriority,
  TicketStatus,
  ToggleTaskCompletionResponse,
  UpdateTaskInput,
  UpdateTaskListInput,
  UpdateUserNoteInput,
  UpsertManufacturingUnitInput,
  UpsertStaffRoleInput,
  UserNote,
  UserProfile,
  UserRole,
  CreateOrderShareLinkInput,
  OrderShareLinkRecord,
  PublicOrderLinkContext,
  PublicOrderSubmissionInput,
  PublicOrderSubmissionResponse,
  UpdateOrderDeadlineInput,
  UpdateNotificationPreferencesInput,
  UpdateTawkIntegrationInput,
  UserNotification,
  UserNotificationPreferences,
  DEFAULT_TAWK_INTEGRATION_SETTINGS,
  PublicTawkIntegrationSettings,
  TawkIntegrationSettings,
  NotificationKind,
  Vendor,
  WarpBeam,
  WarpBeamStatus,
} from '../types';

function portalQuery(role: UserRole, isAgentPortal = false): string {
  if (isStaffRole(role)) return 'staff';
  return isAgentPortal ? 'agent' : 'client';
}

function normalizeEmail(value: string): string {
  return (value || '').trim().toLowerCase();
}

function ensureArrayResponse<T>(data: unknown, resourceName: string): T[] {
  if (!Array.isArray(data)) {
    throw new Error(`Invalid ${resourceName} response from server.`);
  }
  return data as T[];
}

// =========================================================================
// Auth, Role Resolution & User Profile
// =========================================================================

export async function resolveUserRole(_user: User): Promise<UserRole> {
  const res = await apiRequest<{ role: UserRole }>('/auth/role');
  return res.role;
}

export async function checkIsAdminUser(user: User): Promise<boolean> {
  const role = await resolveUserRole(user);
  return isAdminOrAbove(role);
}

export async function ensureUserProfile(
  _user: User,
  requestedPortal: PortalSelection,
  companyName = 'Thakur Handloom',
  currency: CurrencyCode = 'INR'
): Promise<UserProfile> {
  const profile = await apiRequest<UserProfile>('/auth/ensure-profile', {
    method: 'POST',
    body: { requestedPortal, companyName, currency },
  });
  emitDbChange(['users']);
  return profile;
}

export async function updateUserCompanyProfile(
  _uid: string,
  companyName: string,
  currency: CurrencyCode,
  username?: string
): Promise<UserProfile> {
  const updated = await apiRequest<UserProfile>('/users/me', {
    method: 'PATCH',
    body: {
      companyName,
      currency,
      ...(username !== undefined ? { username } : {}),
    },
  });
  emitDbChange(['users']);
  return updated;
}

export async function updateCurrentUserUsername(
  username: string
): Promise<UserProfile> {
  const updated = await apiRequest<UserProfile>('/users/me', {
    method: 'PATCH',
    body: { username },
  });
  emitDbChange(['users']);
  return updated;
}

// =========================================================================
// Counters & Core Subscriptions
// =========================================================================

export function subscribeGlobalCounter(
  onData: (counter: GlobalCounter) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<GlobalCounter>(
    ['counters', 'orders'],
    () => apiRequest<GlobalCounter>('/counters/global'),
    onData,
    onError
  );
}

export function subscribeParties(
  role: UserRole,
  _clientGmail: string,
  onData: (parties: Party[]) => void,
  onError: (err: Error) => void,
  isAgentPortal = false
) {
  const portal = portalQuery(role, isAgentPortal);
  return subscribeDbTopic<Party[]>(
    ['parties'],
    async () => {
      const list = await apiRequest<Party[]>(`/collections/parties?portal=${portal}`);
      return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    },
    onData,
    onError
  );
}

export function subscribeItems(
  role: UserRole,
  onData: (items: CatalogItem[]) => void,
  onError: (err: Error) => void
) {
  const portal = isStaffRole(role) ? 'staff' : 'client';
  return subscribeDbTopic<CatalogItem[]>(
    ['items'],
    async () => {
      const list = await apiRequest<CatalogItem[]>(`/collections/items?portal=${portal}`);
      return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    },
    onData,
    onError
  );
}

export function subscribeOrders(
  role: UserRole,
  _clientGmail: string,
  onData: (orders: SalesOrder[]) => void,
  onError: (err: Error) => void,
  isAgentPortal = false
) {
  const portal = portalQuery(role, isAgentPortal);
  return subscribeDbTopic<SalesOrder[]>(
    ['orders'],
    async () => {
      const list = await apiRequest<SalesOrder[]>(`/collections/orders?portal=${portal}`);
      return [...list].sort((a, b) => {
        const dateDiff = (b.orderDate || '').localeCompare(a.orderDate || '');
        if (dateDiff !== 0) return dateDiff;
        return (b.globalOrderNumber || '').localeCompare(a.globalOrderNumber || '');
      });
    },
    onData,
    onError
  );
}

export function subscribeTickets(
  role: UserRole,
  _clientGmail: string,
  onData: (tickets: SupportTicket[]) => void,
  onError: (err: Error) => void,
  isAgentPortal = false
) {
  const portal = portalQuery(role, isAgentPortal);
  return subscribeDbTopic<SupportTicket[]>(
    ['tickets'],
    async () => {
      const list = await apiRequest<SupportTicket[]>(`/collections/tickets?portal=${portal}`);
      return [...list].sort((a, b) => (b.ticketNumber || '').localeCompare(a.ticketNumber || ''));
    },
    onData,
    onError
  );
}

export function subscribePackingSlipCounter(
  onData: (counter: GlobalCounter) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<GlobalCounter>(
    ['counters', 'packingSlips'],
    () => apiRequest<GlobalCounter>('/counters/packing_slip'),
    onData,
    onError
  );
}

export function subscribePackingSlips(
  role: UserRole,
  _clientGmail: string,
  onData: (slips: PackingSlip[]) => void,
  onError: (err: Error) => void,
  isAgentPortal = false
) {
  const portal = portalQuery(role, isAgentPortal);
  return subscribeDbTopic<PackingSlip[]>(
    ['packingSlips'],
    async () => {
      const list = await apiRequest<PackingSlip[]>(`/collections/packingSlips?portal=${portal}`);
      return [...list].sort((a, b) => {
        const dateDiff = (b.date || '').localeCompare(a.date || '');
        if (dateDiff !== 0) return dateDiff;
        return (b.serialNumber || '').localeCompare(a.serialNumber || '');
      });
    },
    onData,
    onError
  );
}

export function subscribeBaleMovements(
  role: UserRole,
  _clientGmail: string,
  onData: (movements: BaleMovement[]) => void,
  onError: (err: Error) => void,
  isAgentPortal = false
) {
  const portal = portalQuery(role, isAgentPortal);
  return subscribeDbTopic<BaleMovement[]>(
    ['baleMovements'],
    async () => {
      const list = await apiRequest<BaleMovement[]>(`/collections/baleMovements?portal=${portal}`);
      return [...list].sort((a, b) => {
        const dateDiff = (b.movementDate || '').localeCompare(a.movementDate || '');
        if (dateDiff !== 0) return dateDiff;
        const timeDiff = (b.movementTime || '').localeCompare(a.movementTime || '');
        if (timeDiff !== 0) return timeDiff;
        return (b.baleNumber || '').localeCompare(a.baleNumber || '');
      });
    },
    onData,
    onError
  );
}

// =========================================================================
// Access Rights Registry (staff_roles & users)
// =========================================================================

export function subscribeStaffRoles(
  onData: (roles: StaffRoleAssignment[]) => void,
  onError: (err: Error) => void
) {
  const rankOrder: Record<StaffRole, number> = {
    super_admin: 0,
    admin: 1,
    data_operator: 2,
  };
  return subscribeDbTopic<StaffRoleAssignment[]>(
    ['staffRoles'],
    async () => {
      const list = await apiRequest<StaffRoleAssignment[]>('/collections/staffRoles');
      return [...list].sort((a, b) => {
        const rankDiff = (rankOrder[a.role] ?? 9) - (rankOrder[b.role] ?? 9);
        if (rankDiff !== 0) return rankDiff;
        return (a.email || '').localeCompare(b.email || '');
      });
    },
    onData,
    onError
  );
}

export function subscribeWorkspaceUsers(
  onData: (users: UserProfile[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<UserProfile[]>(
    ['users'],
    async () => {
      const list = await apiRequest<UserProfile[]>('/collections/users');
      return [...list].sort((a, b) => (a.email || '').localeCompare(b.email || ''));
    },
    onData,
    onError
  );
}

export async function upsertStaffRoleAssignment(
  input: UpsertStaffRoleInput,
  actor: User
): Promise<StaffRoleAssignment> {
  const saved = await apiRequest<StaffRoleAssignment>('/staff-roles', {
    method: 'POST',
    body: input,
  });
  void mirrorSingleStaffRoleToFirestore(saved, actor);
  emitDbChange(['staffRoles', 'users']);
  return saved;
}

export async function toggleStaffRoleActive(
  assignment: StaffRoleAssignment,
  active: boolean,
  actor: User
): Promise<void> {
  await apiRequest(`/staff-roles/${encodeURIComponent(assignment.id)}/toggle`, {
    method: 'PATCH',
    body: { active },
  });
  void mirrorSingleStaffRoleToFirestore({ ...assignment, active }, actor);
  emitDbChange(['staffRoles']);
}

export async function deleteStaffRoleAssignment(staffId: string): Promise<void> {
  await apiRequest(`/staff-roles/${encodeURIComponent(staffId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['staffRoles']);
}

// =========================================================================
// Parties Master & Bulk Import
// =========================================================================

export async function createPartyRecord(
  input: {
    name: string;
    code: string;
    username?: string;
    city: string;
    cityCode?: string;
    state: string;
    partyGroup?: string;
    partySubGroup?: string;
    gstin: string;
    contactName: string;
    phone: string;
    portalGmail: string;
    portalEnabled: boolean;
    accountStatus?: PartyAccountStatus;
    preferredTransport?: string;
    bookingStation?: string;
    creditLimit?: number;
    creditDays?: number;
    taggedPricelistIds?: string[];
    defaultPricelistId?: string;
    agentId?: string;
  },
  _ownerUid: string,
  _allParties: Party[] = [],
  _allAgents: Agent[] = []
): Promise<Party> {
  const created = await apiRequest<Party>('/parties', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['parties', 'pricelists']);
  return created;
}

export async function updatePartyWithPortalSync(
  party: Party,
  updates: {
    name: string;
    code: string;
    username?: string;
    city: string;
    cityCode?: string;
    state: string;
    partyGroup?: string;
    partySubGroup?: string;
    gstin: string;
    contactName: string;
    phone: string;
    portalGmail: string;
    portalEnabled: boolean;
    accountStatus?: PartyAccountStatus;
    preferredTransport?: string;
    bookingStation?: string;
    creditLimit?: number;
    creditDays?: number;
    taggedPricelistIds?: string[];
    defaultPricelistId?: string;
    agentId?: string;
  },
  _allParties: Party[] = [],
  _allAgents: Agent[] = []
): Promise<void> {
  await apiRequest(`/parties/${encodeURIComponent(party.id)}`, {
    method: 'PUT',
    body: updates,
  });
  emitDbChange(['parties', 'orders', 'tickets', 'packingSlips', 'baleMovements', 'pricelists', 'purchaseOrders']);
}

export async function updatePartyAccountStatus(
  partyId: string,
  accountStatus: PartyAccountStatus
): Promise<void> {
  await apiRequest(`/parties/${encodeURIComponent(partyId)}/status`, {
    method: 'PATCH',
    body: { accountStatus },
  });
  emitDbChange(['parties']);
}

export async function deletePartyRecord(
  partyId: string,
  _allParties: Party[] = []
): Promise<void> {
  await apiRequest(`/parties/${encodeURIComponent(partyId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['parties']);
}

export interface BulkPartyInput {
  name: string;
  code: string;
  username?: string;
  city: string;
  cityCode?: string;
  gstin: string;
  contactName: string;
  phone: string;
  portalGmail: string;
  portalEnabled: boolean;
  accountStatus: PartyAccountStatus;
  preferredTransport?: string;
  bookingStation?: string;
}

export async function bulkImportParties(
  records: BulkPartyInput[],
  _existingParties: Party[],
  _ownerUid: string
): Promise<{ created: number; updated: number }> {
  const result = await apiRequest<{ created: number; updated: number }>('/parties/bulk-import', {
    method: 'POST',
    body: { records },
  });
  emitDbChange(['parties']);
  return result;
}

// =========================================================================
// Catalog Items Master & Bulk Import
// =========================================================================

export async function createCatalogItemRecord(
  input: CatalogItemInput,
  _ownerUid: string,
  _existingItems: CatalogItem[] = []
): Promise<CatalogItem> {
  const created = await apiRequest<CatalogItem>('/items', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['items']);
  return created;
}

export async function updateCatalogItemRecord(
  itemId: string,
  updates: CatalogItemInput
): Promise<void> {
  await apiRequest(`/items/${encodeURIComponent(itemId)}`, {
    method: 'PUT',
    body: updates,
  });
  emitDbChange(['items', 'orders']);
}

export async function updateCatalogItemStatusRecord(
  itemId: string,
  payload: {
    itemStatus: 'Active' | 'Booking on Hold' | 'Deactivated';
    statusReason?: string;
  }
): Promise<CatalogItem> {
  const updated = await apiRequest<CatalogItem>(
    `/items/${encodeURIComponent(itemId)}/status`,
    {
      method: 'PATCH',
      body: payload,
    }
  );
  emitDbChange(['items', 'pricelists']);
  return updated;
}

export async function updateCatalogItemBadgeRecord(
  itemId: string,
  itemBadge: string
): Promise<CatalogItem> {
  const updated = await apiRequest<CatalogItem>(
    `/items/${encodeURIComponent(itemId)}/badge`,
    {
      method: 'PATCH',
      body: { itemBadge },
    }
  );
  emitDbChange(['items']);
  return updated;
}

export async function updateCatalogItemCodeRecord(
  itemId: string,
  itemCode: string
): Promise<CatalogItem> {
  const updated = await apiRequest<CatalogItem>(
    `/items/${encodeURIComponent(itemId)}/code`,
    {
      method: 'PATCH',
      body: { itemCode },
    }
  );
  emitDbChange(['items', 'orders']);
  return updated;
}

export async function deleteCatalogItemRecord(itemId: string): Promise<void> {
  await apiRequest(`/items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['items']);
}

export interface BulkCatalogItemInput {
  sku: string;
  itemCode?: string;
  name: string;
  displayName: string;
  itemBadge?: string;
  category: string;
  group: string;
  subGroup: string;
  fabrics: string;
  gsm: string;
  unit: string;
  defaultRate: number;
  baleSizeSmall?: number;
  baleSizeMedium?: number;
  baleSizeLarge?: number;
}

export async function bulkImportCatalogItems(
  records: BulkCatalogItemInput[],
  _existingItems: CatalogItem[],
  _ownerUid: string
): Promise<{ created: number; updated: number }> {
  const result = await apiRequest<{ created: number; updated: number }>('/items/bulk-import', {
    method: 'POST',
    body: { records },
  });
  emitDbChange(['items']);
  return result;
}

// =========================================================================
// Sales Orders Atomic Lifecycle
// =========================================================================

export interface CreateOrderInput {
  party: Party;
  poRef: string;
  orderDate: string;
  dueDate: string;
  priority: OrderPriority;
  status: 'Draft' | 'Open';
  transport: string;
  transportMode?: string;
  bookingStation?: string;
  paymentTerms: string;
  baleCount?: number;
  discountType?: 'percent' | 'flat';
  discountValue?: number;
  transportCharges?: number;
  roundOff?: number;
  notes: string;
  lineItems: OrderLineItem[];
  sourceLabel?: string;
  onHoldOverrideNote?: string;
  agentContext?: {
    agentId: string;
    agentName: string;
    agentCode?: string;
    agentPortalGmail: string;
  } | null;
}

export async function createSalesOrderAtomic(
  input: CreateOrderInput,
  _user: User,
  role: UserRole,
  _actorDisplayName: string
): Promise<{
  id: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  agentOrderNumber: string;
}> {
  if (input.party.accountStatus === 'Suspended') {
    throw new Error(
      `New orders are blocked because ${getPartyDisplayName(input.party)} is currently Suspended.`
    );
  }
  const notesWithOverride = input.onHoldOverrideNote
    ? [input.notes, `On-Hold Override: ${input.onHoldOverrideNote}`].filter(Boolean).join(' | ')
    : input.notes;

  const created = await apiRequest<SalesOrder>('/orders/atomic', {
    method: 'POST',
    body: {
      partyId: input.party.id,
      poRef: input.poRef,
      orderDate: input.orderDate,
      dueDate: input.dueDate,
      priority: input.priority,
      paymentTerms: input.paymentTerms,
      transport: input.transport,
      transportMode: input.transportMode || '',
      bookingStation: input.bookingStation ?? '',
      baleCount: Math.max(0, Number(input.baleCount) || 0),
      discountType: input.discountType === 'flat' ? 'flat' : 'percent',
      discountValue: Math.max(0, Number(input.discountValue) || 0),
      transportCharges: Math.max(0, Number(input.transportCharges) || 0),
      roundOff: Number.isFinite(Number(input.roundOff)) ? Number(input.roundOff) : 0,
      notes: notesWithOverride,
      lineItems: input.lineItems,
      asDraft: role === 'client' || input.status === 'Draft',
      agentContext: input.agentContext || null,
    },
  });
  emitDbChange(['orders', 'parties', 'agents', 'counters']);
  return {
    id: created.id,
    globalOrderNumber: created.globalOrderNumber,
    partyOrderNumber: created.partyOrderNumber,
    agentOrderNumber: created.agentOrderNumber || '',
  };
}

export async function acceptDraftOrderAtomic(
  order: SalesOrder,
  _actorName: string
): Promise<{ globalOrderNumber: string; partyOrderNumber: string }> {
  const updated = await apiRequest<SalesOrder>(
    `/orders/${encodeURIComponent(order.id)}/accept-draft`,
    { method: 'POST' }
  );
  emitDbChange(['orders', 'parties', 'agents', 'counters']);
  return {
    globalOrderNumber: updated.globalOrderNumber,
    partyOrderNumber: updated.partyOrderNumber,
  };
}

export async function updateOrderFulfillment(
  order: SalesOrder,
  patch: {
    lineItems?: OrderLineItem[];
    productionStage?: string;
    transport?: string;
    transportMode?: string;
    bookingStation?: string;
    lrNumber?: string;
    invoiceNumber?: string;
    baleCount?: number;
    toleranceClosed?: boolean;
    notes?: string;
    statusOverride?: OrderStatus;
  },
  stepLabel: string,
  _actorName: string,
  _actorRole: UserRole = 'admin'
): Promise<OrderStatus> {
  const updated = await apiRequest<SalesOrder>(
    `/orders/${encodeURIComponent(order.id)}/fulfillment`,
    {
      method: 'PATCH',
      body: {
        lineItems: patch.lineItems,
        productionStage: patch.productionStage,
        transport: patch.transport,
        transportMode: patch.transportMode,
        bookingStation: patch.bookingStation,
        lrNumber: patch.lrNumber,
        invoiceNumber: patch.invoiceNumber,
        baleCount: patch.baleCount,
        toleranceClosed: patch.toleranceClosed,
        notes: patch.notes,
        status: patch.statusOverride,
        timelineNote: stepLabel,
      },
    }
  );
  emitDbChange(['orders']);
  return updated.status;
}

export async function editSalesOrderAsSuperAdmin(
  order: SalesOrder,
  updates: {
    orderDate: string;
    dueDate: string;
    poRef: string;
    priority: 'Normal' | 'Urgent' | 'VIP Dispatch';
    paymentTerms: string;
    transport: string;
    transportMode?: string;
    bookingStation?: string;
    lrNumber: string;
    invoiceNumber: string;
    baleCount: number;
    toleranceClosed: boolean;
    notes: string;
    statusMode: 'auto' | OrderStatus;
    transportCharges?: number;
    roundOff?: number;
    lineItems: OrderLineItem[];
    editReason?: string;
  },
  _actorName: string,
  _actorRole: UserRole
): Promise<{ nextStatus: OrderStatus; totalAmount: number; totalOrderedQty: number }> {
  const updated = await apiRequest<SalesOrder>(
    `/orders/${encodeURIComponent(order.id)}/super-admin-edit`,
    {
      method: 'PUT',
      body: updates,
    }
  );
  emitDbChange(['orders']);
  return {
    nextStatus: updated.status,
    totalAmount: updated.totalAmount,
    totalOrderedQty: updated.totalOrderedQty,
  };
}

export async function scrapOrCancelSalesOrder(
  orderId: string,
  payload: ScrapOrderPayload
): Promise<SalesOrder> {
  const updated = await apiRequest<SalesOrder>(
    `/orders/${encodeURIComponent(orderId)}/scrap`,
    {
      method: 'POST',
      body: payload,
    }
  );
  emitDbChange(['orders']);
  return updated;
}

export async function restoreScrappedSalesOrder(
  orderId: string,
  payload: RestoreOrderPayload
): Promise<SalesOrder> {
  const updated = await apiRequest<SalesOrder>(
    `/orders/${encodeURIComponent(orderId)}/restore`,
    {
      method: 'POST',
      body: payload,
    }
  );
  emitDbChange(['orders']);
  return updated;
}

export async function appendOrderMessageRecord(
  order: SalesOrder,
  senderName: string,
  role: UserRole,
  text: string
): Promise<void> {
  await apiRequest(`/orders/${encodeURIComponent(order.id)}/messages`, {
    method: 'POST',
    body: { text },
  });
  emitDbChange(['orders']);
  void publishInboxRealtimeEvent({
    channel: 'order',
    entityId: order.id,
    refNumber: order.globalOrderNumber,
    partyName: order.partyName,
    partyPortalGmail: order.partyPortalGmail,
    portalEnabled: order.portalEnabled,
    agentPortalGmail: order.agentPortalGmail,
    agentPortalEnabled: order.agentPortalEnabled,
    senderName,
    senderRole: role,
    text,
  });
}

export async function deleteOrderRecord(orderId: string): Promise<void> {
  await apiRequest(`/orders/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['orders']);
}

// =========================================================================
// CRM Support Tickets
// =========================================================================

export async function createSupportTicketRecord(
  input: CreateTicketInput,
  _user: User,
  role: UserRole,
  actorName: string,
  agentContext?: {
    agentId: string;
    agentName: string;
    agentPortalGmail: string;
  } | null
): Promise<{ id: string; ticketNumber: string }> {
  const created = await apiRequest<SupportTicket>('/tickets', {
    method: 'POST',
    body: {
      ...input,
      partyId: input.party.id,
      agentContext: agentContext || null,
    },
  });
  emitDbChange(['tickets']);
  void publishInboxRealtimeEvent({
    channel: 'ticket',
    entityId: created.id,
    refNumber: created.ticketNumber,
    partyName: created.partyName || getPartyDisplayName(input.party),
    partyPortalGmail: created.partyPortalGmail || input.party.portalGmail,
    portalEnabled: created.portalEnabled ?? input.party.portalEnabled,
    agentPortalGmail:
      created.agentPortalGmail ||
      agentContext?.agentPortalGmail ||
      input.party.agentPortalGmail,
    agentPortalEnabled:
      created.agentPortalEnabled ??
      Boolean(agentContext?.agentPortalGmail || input.party.agentPortalEnabled),
    senderName: actorName,
    senderRole: role,
    text: input.description?.trim() || input.subject,
  });
  return { id: created.id, ticketNumber: created.ticketNumber };
}

export async function updateSupportTicketStatus(
  ticket: SupportTicket,
  status: TicketStatus
): Promise<void> {
  await apiRequest(`/tickets/${encodeURIComponent(ticket.id)}`, {
    method: 'PATCH',
    body: { action: 'admin_update', status },
  });
  emitDbChange(['tickets']);
}

export async function updateSupportTicketAdminFields(
  ticket: SupportTicket,
  updates: {
    status?: TicketStatus;
    priority?: TicketPriority;
    department?: string;
    resolutionSummary?: string;
  }
): Promise<void> {
  await apiRequest(`/tickets/${encodeURIComponent(ticket.id)}`, {
    method: 'PATCH',
    body: { action: 'admin_update', ...updates },
  });
  emitDbChange(['tickets']);
}

export async function resolveSupportTicketByParty(
  ticket: SupportTicket,
  actorName: string
): Promise<void> {
  const note = `Confirmed resolved by ${actorName}`;
  await apiRequest(`/tickets/${encodeURIComponent(ticket.id)}`, {
    method: 'PATCH',
    body: {
      action: 'resolve_by_party',
      note,
    },
  });
  emitDbChange(['tickets']);
  void publishInboxRealtimeEvent({
    channel: 'ticket',
    entityId: ticket.id,
    refNumber: ticket.ticketNumber,
    partyName: ticket.partyName,
    partyPortalGmail: ticket.partyPortalGmail,
    portalEnabled: ticket.portalEnabled,
    agentPortalGmail: ticket.agentPortalGmail,
    agentPortalEnabled: ticket.agentPortalEnabled,
    senderName: actorName,
    senderRole: 'client',
    text: `Marked resolved: ${note}`,
  });
}

export async function deleteSupportTicketRecord(ticketId: string): Promise<void> {
  await apiRequest(`/tickets/${encodeURIComponent(ticketId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['tickets']);
}

export async function appendSupportTicketAttachments(
  ticket: SupportTicket,
  newAttachments: TicketAttachment[]
): Promise<void> {
  await apiRequest(`/tickets/${encodeURIComponent(ticket.id)}`, {
    method: 'PATCH',
    body: { action: 'attachments', attachments: newAttachments },
  });
  emitDbChange(['tickets']);
}

export async function appendSupportTicketReply(
  ticket: SupportTicket,
  senderName: string,
  role: UserRole,
  text: string,
  attachments: TicketAttachment[] = []
): Promise<void> {
  await apiRequest(`/tickets/${encodeURIComponent(ticket.id)}`, {
    method: 'PATCH',
    body: { action: 'reply', text, attachments },
  });
  emitDbChange(['tickets']);
  void publishInboxRealtimeEvent({
    channel: 'ticket',
    entityId: ticket.id,
    refNumber: ticket.ticketNumber,
    partyName: ticket.partyName,
    partyPortalGmail: ticket.partyPortalGmail,
    portalEnabled: ticket.portalEnabled,
    agentPortalGmail: ticket.agentPortalGmail,
    agentPortalEnabled: ticket.agentPortalEnabled,
    senderName,
    senderRole: role,
    text:
      text.trim() ||
      (attachments.length > 0
        ? `Shared ${attachments.length} attachment${attachments.length === 1 ? '' : 's'}`
        : 'New ticket reply'),
  });
}

// =========================================================================
// Packing Slips, FIFO Order Allocations & Bale Movements
// =========================================================================

export function subscribePackingAllocations(
  role: UserRole,
  _userEmail: string,
  onData: (allocations: PackingAllocation[]) => void,
  onError?: (err: Error) => void,
  isAgentPortal = false
) {
  const portal = portalQuery(role, isAgentPortal);
  return subscribeDbTopic<PackingAllocation[]>(
    ['packingAllocations', 'packingSlips', 'orders'],
    () =>
      apiRequest<PackingAllocation[]>(
        `/collections/packingAllocations?portal=${portal}`
      ),
    onData,
    onError
  );
}

export async function reconcilePartyOrderAllocations(
  partyId?: string
): Promise<{ slipsReconciled: number; ordersUpdated: number; message: string }> {
  const res = await apiRequest<{
    slipsReconciled: number;
    ordersUpdated: number;
    message: string;
  }>('/orders/reconcile-party', {
    method: 'POST',
    body: partyId ? { partyId } : {},
  });
  emitDbChange(['packingAllocations', 'packingSlips', 'orders']);
  return res;
}

export async function createPackingSlipAtomic(
  input: CreatePackingSlipInput,
  _ownerUid: string
): Promise<{
  id: string;
  serialNumber: string;
  partySerialNumber: string;
  settlementSummary?: PackingSettlementSummary;
}> {
  const created = await apiRequest<
    PackingSlip & { settlementSummary?: PackingSettlementSummary }
  >('/packing-slips/atomic', {
    method: 'POST',
    body: {
      ...input,
      partyId: input.party.id,
    },
  });
  emitDbChange(['packingSlips', 'packingAllocations', 'orders', 'parties', 'counters']);
  return {
    id: created.id,
    serialNumber: created.serialNumber,
    partySerialNumber: created.partySerialNumber || '',
    settlementSummary: created.settlementSummary,
  };
}

export async function syncSalesOrderFromDeliveredPackingSlips(
  orderId: string,
  _actorName: string,
  _actorRole: UserRole = 'admin',
  _options?: { allowZeroDeliveredReset?: boolean }
): Promise<OrderDeliverySyncSummary | null> {
  if (!orderId) return null;
  const summary = await apiRequest<OrderDeliverySyncSummary | null>(
    `/packing-slips/sync-order/${encodeURIComponent(orderId)}`,
    { method: 'POST' }
  );
  emitDbChange(['orders']);
  return summary;
}

export async function updatePackingSlipRecord(
  slip: PackingSlip,
  input: CreatePackingSlipInput,
  _actorName = 'System',
  _actorRole: UserRole = 'admin'
): Promise<{ settlementSummary?: PackingSettlementSummary }> {
  const updated = await apiRequest<
    PackingSlip & { settlementSummary?: PackingSettlementSummary }
  >(`/packing-slips/${encodeURIComponent(slip.id)}`, {
    method: 'PUT',
    body: {
      ...input,
      partyId: input.party.id,
    },
  });
  emitDbChange(['packingSlips', 'packingAllocations', 'orders']);
  return { settlementSummary: updated.settlementSummary };
}

export async function deletePackingSlipRecord(
  slip: PackingSlip,
  _actorName = 'System',
  _actorRole: UserRole = 'admin'
): Promise<{ reversedOrders?: string[] }> {
  const res = await apiRequest<{ deleted: boolean; reversedOrders?: string[] }>(
    `/packing-slips/${encodeURIComponent(slip.id)}`,
    {
      method: 'DELETE',
    }
  );
  emitDbChange(['packingSlips', 'packingAllocations', 'orders']);
  return { reversedOrders: res.reversedOrders || [] };
}

export async function updatePackingSlipStakeholdersRecord(
  slip: PackingSlip,
  patch: {
    packingSupervisor?: string;
    billingManager?: string;
    taggedStakeholders?: PackingSlipStakeholder[];
  }
): Promise<void> {
  await apiRequest(`/packing-slips/${encodeURIComponent(slip.id)}/stakeholders`, {
    method: 'PATCH',
    body: patch,
  });
  emitDbChange(['packingSlips']);
}

export async function appendPackingSlipMessageRecord(
  slip: PackingSlip,
  senderName: string,
  senderRole: UserRole,
  text: string,
  taggedStakeholders: PackingSlipStakeholder[]
): Promise<void> {
  await apiRequest(`/packing-slips/${encodeURIComponent(slip.id)}/messages`, {
    method: 'POST',
    body: { text, taggedStakeholders },
  });
  emitDbChange(['packingSlips']);
  void publishInboxRealtimeEvent({
    channel: 'packing',
    entityId: slip.id,
    refNumber: slip.serialNumber,
    partyName: slip.partyName,
    partyPortalGmail: slip.partyPortalGmail,
    portalEnabled: slip.portalEnabled,
    agentPortalGmail: slip.agentPortalGmail,
    agentPortalEnabled: slip.agentPortalEnabled,
    senderName,
    senderRole,
    text,
    taggedStakeholders,
  });
}

export async function createBaleMovementRecord(
  input: CreateBaleMovementInput,
  _ownerUid: string,
  actorName = 'System',
  actorRole: UserRole = 'admin'
): Promise<{ movement: BaleMovement; syncSummary: OrderDeliverySyncSummary | null }> {
  const movement = await apiRequest<BaleMovement>('/bale-movements', {
    method: 'POST',
    body: {
      ...input,
      partyId: input.party?.id || '',
      partyName: input.party ? getPartyDisplayName(input.party) : input.partyName || '',
    },
  });
  emitDbChange(['baleMovements']);
  let syncSummary: OrderDeliverySyncSummary | null = null;
  if (movement.orderId) {
    syncSummary = await syncSalesOrderFromDeliveredPackingSlips(
      movement.orderId,
      actorName,
      actorRole
    );
  }
  return { movement, syncSummary };
}

export async function updateBaleMovementRecord(
  movement: BaleMovement,
  input: CreateBaleMovementInput,
  actorName = 'System',
  actorRole: UserRole = 'admin'
): Promise<OrderDeliverySyncSummary | null> {
  await apiRequest(`/bale-movements/${encodeURIComponent(movement.id)}`, {
    method: 'PUT',
    body: {
      ...input,
      partyId: input.party?.id || '',
      partyName: input.party ? getPartyDisplayName(input.party) : input.partyName || '',
    },
  });
  emitDbChange(['baleMovements']);
  const targetOrderId = input.orderId || movement.orderId;
  if (targetOrderId) {
    return syncSalesOrderFromDeliveredPackingSlips(targetOrderId, actorName, actorRole);
  }
  return null;
}

export async function updateBaleMovementStatus(
  movement: BaleMovement,
  nextStatus: BaleMovementStatus,
  actorName: string,
  actorRole: UserRole = 'admin',
  stageDetails?: {
    transport?: string;
    lrNumber?: string;
    lrDate?: string;
  }
): Promise<OrderDeliverySyncSummary | null> {
  await apiRequest(`/bale-movements/${encodeURIComponent(movement.id)}/status`, {
    method: 'PATCH',
    body: {
      status: nextStatus,
      ...(stageDetails?.transport !== undefined
        ? { transport: stageDetails.transport }
        : {}),
      ...(stageDetails?.lrNumber !== undefined
        ? { lrNumber: stageDetails.lrNumber }
        : {}),
      ...(stageDetails?.lrDate !== undefined
        ? { lrDate: stageDetails.lrDate }
        : {}),
    },
  });
  emitDbChange(['baleMovements']);
  if (movement.orderId) {
    return syncSalesOrderFromDeliveredPackingSlips(movement.orderId, actorName, actorRole);
  }
  return null;
}

export async function deleteBaleMovementRecord(
  movement: BaleMovement,
  actorName = 'System',
  actorRole: UserRole = 'admin'
): Promise<OrderDeliverySyncSummary | null> {
  await apiRequest(`/bale-movements/${encodeURIComponent(movement.id)}`, {
    method: 'DELETE',
  });
  emitDbChange(['baleMovements']);
  if (movement.orderId) {
    return syncSalesOrderFromDeliveredPackingSlips(movement.orderId, actorName, actorRole);
  }
  return null;
}


// =========================================================================
// Masters Hub
// =========================================================================

export function subscribeToMasters(
  role: UserRole,
  _userEmail: string,
  onData: (records: MasterRecord[]) => void,
  onError?: (err: Error) => void
) {
  const portal = isStaffRole(role) ? 'staff' : 'client';
  return subscribeDbTopic<MasterRecord[]>(
    ['masters'],
    async () => {
      const list = await apiRequest<MasterRecord[]>(`/collections/masters?portal=${portal}`);
      return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    },
    onData,
    onError
  );
}

function inferMasterSyncedTarget(record: {
  portalEnabled?: boolean;
  portalEmail?: string;
  portalRole?: string;
  linkedPartyId?: string;
}): 'staff' | 'client_party' | 'client_only' | 'disabled' {
  if (!record.portalEnabled || !record.portalEmail) return 'disabled';
  if (record.portalRole === 'client') {
    return record.linkedPartyId ? 'client_party' : 'client_only';
  }
  return 'staff';
}

export async function createMasterRecord(
  input: CreateMasterRecordInput,
  _actor: User,
  _actorRole: UserRole,
  _parties: Party[] = []
): Promise<{
  record: MasterRecord;
  syncedTarget: 'staff' | 'client_party' | 'client_only' | 'disabled';
}> {
  const record = await apiRequest<MasterRecord>('/masters', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['masters', 'staffRoles', 'parties']);
  return { record, syncedTarget: inferMasterSyncedTarget(record) };
}

export async function updateMasterRecord(
  previousRecord: MasterRecord,
  input: CreateMasterRecordInput,
  _actor: User,
  _actorRole: UserRole,
  _parties: Party[] = []
): Promise<{
  syncedTarget: 'staff' | 'client_party' | 'client_only' | 'disabled';
}> {
  const updated = await apiRequest<MasterRecord>(
    `/masters/${encodeURIComponent(previousRecord.id)}`,
    {
      method: 'PUT',
      body: input,
    }
  );
  emitDbChange(['masters', 'staffRoles', 'parties']);
  return { syncedTarget: inferMasterSyncedTarget(updated) };
}

export async function toggleMasterPortalAccess(
  record: MasterRecord,
  portalEnabled: boolean,
  _actor: User,
  _actorRole: UserRole,
  _parties: Party[] = []
): Promise<{
  syncedTarget: 'staff' | 'client_party' | 'client_only' | 'disabled';
}> {
  const updated = await apiRequest<MasterRecord>(
    `/masters/${encodeURIComponent(record.id)}/portal`,
    {
      method: 'PATCH',
      body: { enabled: portalEnabled },
    }
  );
  emitDbChange(['masters', 'staffRoles']);
  return { syncedTarget: inferMasterSyncedTarget(updated) };
}

export async function updateMasterRecordStatus(
  record: MasterRecord,
  status: MasterRecordStatus,
  _actor: User,
  _actorRole: UserRole,
  _parties: Party[] = []
): Promise<void> {
  await apiRequest(`/masters/${encodeURIComponent(record.id)}/status`, {
    method: 'PATCH',
    body: { status },
  });
  emitDbChange(['masters']);
}

export async function deleteMasterRecord(
  record: MasterRecord,
  _actor: User,
  _actorRole: UserRole
): Promise<void> {
  await apiRequest(`/masters/${encodeURIComponent(record.id)}`, {
    method: 'DELETE',
  });
  emitDbChange(['masters', 'staffRoles']);
}

// =========================================================================
// Vendors, Purchases & Purchase Orders
// =========================================================================

export function subscribePurchaseCounter(
  onData: (counter: GlobalCounter) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<GlobalCounter>(
    ['counters', 'purchases'],
    () => apiRequest<GlobalCounter>('/counters/purchase'),
    onData,
    onError
  );
}

export function subscribeVendors(
  role: UserRole,
  _userEmail: string,
  onData: (vendors: Vendor[]) => void,
  onError?: (err: Error) => void
) {
  const portal = isStaffRole(role) ? 'staff' : 'vendor';
  return subscribeDbTopic<Vendor[]>(
    ['vendors'],
    async () => {
      const list = await apiRequest<Vendor[]>(`/collections/vendors?portal=${portal}`);
      return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    },
    onData,
    onError
  );
}

export async function createVendorRecord(
  input: CreateVendorInput,
  _ownerUid: string,
  _actorRole: UserRole = 'admin'
): Promise<Vendor> {
  const created = await apiRequest<Vendor>('/vendors', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['vendors']);
  return created;
}

export async function updateVendorWithPortalSync(
  vendor: Vendor,
  updates: CreateVendorInput
): Promise<void> {
  await apiRequest(`/vendors/${encodeURIComponent(vendor.id)}`, {
    method: 'PUT',
    body: updates,
  });
  emitDbChange(['vendors', 'purchases', 'purchaseOrders']);
}

export async function updateVendorStatus(
  vendorId: string,
  status: MasterRecordStatus
): Promise<void> {
  await apiRequest(`/vendors/${encodeURIComponent(vendorId)}/status`, {
    method: 'PATCH',
    body: { status },
  });
  emitDbChange(['vendors']);
}

export async function deleteVendorRecord(vendorId: string): Promise<void> {
  await apiRequest(`/vendors/${encodeURIComponent(vendorId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['vendors']);
}

export function subscribePurchases(
  role: UserRole,
  _userEmail: string,
  onData: (entries: PurchaseEntry[]) => void,
  onError?: (err: Error) => void
) {
  const portal = isStaffRole(role) ? 'staff' : 'vendor';
  return subscribeDbTopic<PurchaseEntry[]>(
    ['purchases'],
    async () => {
      const list = await apiRequest<PurchaseEntry[]>(`/collections/purchases?portal=${portal}`);
      return [...list].sort((a, b) => {
        const d = (b.purchaseDate || '').localeCompare(a.purchaseDate || '');
        if (d !== 0) return d;
        return (b.entryNumber || '').localeCompare(a.entryNumber || '');
      });
    },
    onData,
    onError
  );
}

export async function createPurchaseEntryAtomic(
  input: CreatePurchaseEntryInput,
  _ownerUid: string,
  _actorDisplayName: string
): Promise<PurchaseEntry> {
  const created = await apiRequest<PurchaseEntry>('/purchases/atomic', {
    method: 'POST',
    body: {
      ...input,
      vendorId: input.vendor.id,
    },
  });
  emitDbChange(['purchases', 'purchaseOrders', 'counters']);
  return created;
}

export async function updatePurchaseEntryRecord(
  existing: PurchaseEntry,
  input: CreatePurchaseEntryInput,
  _actorDisplayName: string
): Promise<void> {
  await apiRequest(`/purchases/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    body: {
      ...input,
      vendorId: input.vendor.id,
    },
  });
  emitDbChange(['purchases', 'purchaseOrders']);
}

export async function finalisePurchaseChalan(
  entry: PurchaseEntry,
  payload: {
    goodsReceivedBy: string;
    invoiceNumber?: string;
    remarks?: string;
    attachments?: TicketAttachment[];
  },
  _actorDisplayName: string
): Promise<void> {
  await apiRequest(`/purchases/${encodeURIComponent(entry.id)}/finalise`, {
    method: 'PATCH',
    body: payload,
  });
  emitDbChange(['purchases', 'purchaseOrders']);
}

export async function updatePurchaseAttachmentsAndInvoice(
  entry: PurchaseEntry,
  attachments: TicketAttachment[],
  invoiceNumber?: string
): Promise<void> {
  await apiRequest(`/purchases/${encodeURIComponent(entry.id)}/attachments`, {
    method: 'PATCH',
    body: { attachments, invoiceNumber },
  });
  emitDbChange(['purchases']);
}

export async function deletePurchaseEntryRecord(
  purchaseId: string,
  _linkedPoId?: string
): Promise<void> {
  await apiRequest(`/purchases/${encodeURIComponent(purchaseId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['purchases', 'purchaseOrders']);
}

export function subscribePurchaseOrderCounter(
  onData: (counter: GlobalCounter) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<GlobalCounter>(
    ['counters', 'purchaseOrders'],
    () => apiRequest<GlobalCounter>('/counters/purchase_order'),
    onData,
    onError
  );
}

export function subscribePurchaseOrders(
  role: UserRole,
  _userEmail: string,
  onData: (orders: PurchaseOrder[]) => void,
  onError?: (err: Error) => void
) {
  const portal = isStaffRole(role) ? 'staff' : 'vendor';
  return subscribeDbTopic<PurchaseOrder[]>(
    ['purchaseOrders'],
    async () => {
      const list = await apiRequest<PurchaseOrder[]>(
        `/collections/purchaseOrders?portal=${portal}`
      );
      return [...list].sort((a, b) => {
        const d = (b.poDate || '').localeCompare(a.poDate || '');
        if (d !== 0) return d;
        return (b.poNumber || '').localeCompare(a.poNumber || '');
      });
    },
    onData,
    onError
  );
}

export async function createPurchaseOrderAtomic(
  input: CreatePurchaseOrderInput,
  _ownerUid: string,
  _actorRole: UserRole = 'admin'
): Promise<PurchaseOrder> {
  const created = await apiRequest<PurchaseOrder>('/purchase-orders/atomic', {
    method: 'POST',
    body: {
      ...input,
      vendorId: input.vendor.id,
      salesOrderId: input.salesOrder?.id || '',
      salesOrderNumber: input.salesOrder?.globalOrderNumber || '',
      salesOrderPartyName: input.salesOrder?.partyName || '',
    },
  });
  emitDbChange(['purchaseOrders', 'counters']);
  return created;
}

export async function updatePurchaseOrderRecord(
  existing: PurchaseOrder,
  input: CreatePurchaseOrderInput,
  _actorRole: UserRole = 'admin'
): Promise<void> {
  await apiRequest(`/purchase-orders/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    body: {
      ...input,
      vendorId: input.vendor.id,
      salesOrderId: input.salesOrder?.id || '',
      salesOrderNumber: input.salesOrder?.globalOrderNumber || '',
      salesOrderPartyName: input.salesOrder?.partyName || '',
    },
  });
  emitDbChange(['purchaseOrders']);
}

export async function updatePurchaseOrderStatus(
  po: PurchaseOrder,
  nextStatus: PurchaseOrderStatus,
  _actorRole: UserRole = 'admin'
): Promise<void> {
  await apiRequest(`/purchase-orders/${encodeURIComponent(po.id)}/status`, {
    method: 'PATCH',
    body: { status: nextStatus },
  });
  emitDbChange(['purchaseOrders']);
}

export async function deletePurchaseOrderRecord(poId: string): Promise<void> {
  await apiRequest(`/purchase-orders/${encodeURIComponent(poId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['purchaseOrders']);
}

export async function syncPurchaseOrderReceiptStatus(poId: string): Promise<void> {
  if (!poId) return;
  await apiRequest(`/purchase-orders/${encodeURIComponent(poId)}/sync-receipt`, {
    method: 'POST',
  });
  emitDbChange(['purchaseOrders']);
}

// =========================================================================
// Loom Management & Production Floor
// =========================================================================

export function subscribeManufacturingUnits(
  role: UserRole,
  onData: (units: ManufacturingUnitConfig[]) => void,
  onError?: (err: Error) => void
) {
  if (!isStaffRole(role)) {
    onData([...DEFAULT_MANUFACTURING_UNITS]);
    return () => {};
  }
  return subscribeDbTopic<ManufacturingUnitConfig[]>(
    ['manufacturingUnits'],
    async () => {
      const list = await apiRequest<ManufacturingUnitConfig[]>('/collections/manufacturingUnits');
      if (!list || list.length === 0) return [...DEFAULT_MANUFACTURING_UNITS];
      return mergeManufacturingUnitConfigs(list);
    },
    onData,
    onError
  );
}

export async function saveManufacturingUnitsBatch(
  units: UpsertManufacturingUnitInput[],
  _updatedByUid: string
): Promise<void> {
  await apiRequest('/manufacturing-units/batch', {
    method: 'POST',
    body: { units },
  });
  emitDbChange(['manufacturingUnits']);
}

export async function toggleManufacturingUnitActive(
  unit: ManufacturingUnitConfig,
  isActive: boolean
): Promise<ManufacturingUnitConfig> {
  const updated = await apiRequest<ManufacturingUnitConfig>(
    `/manufacturing-units/${encodeURIComponent(unit.id)}/active`,
    {
      method: 'PATCH',
      body: {
        isActive,
        unitKey: unit.unitKey,
        unitCode: unit.unitCode,
        plantName: unit.plantName,
        supervisorName: unit.supervisorName,
        location: unit.location,
        notes: unit.notes,
      },
    }
  );
  emitDbChange(['manufacturingUnits']);
  return updated;
}

export function subscribeLooms(
  role: UserRole,
  onData: (looms: LoomRecord[]) => void,
  onError?: (err: Error) => void
) {
  if (!isStaffRole(role)) {
    onData([]);
    return () => {};
  }
  return subscribeDbTopic<LoomRecord[]>(
    ['looms'],
    async () => {
      const list = await apiRequest<LoomRecord[]>('/collections/looms');
      return [...list].sort((a, b) => {
        const u = (a.unit || '').localeCompare(b.unit || '');
        if (u !== 0) return u;
        return (a.loomNumber || '').localeCompare(b.loomNumber || '', undefined, {
          numeric: true,
        });
      });
    },
    onData,
    onError
  );
}

export function subscribeLoomBundles(
  role: UserRole,
  onData: (bundles: LoomBundle[]) => void,
  onError?: (err: Error) => void
) {
  if (!isStaffRole(role)) {
    onData([]);
    return () => {};
  }
  return subscribeDbTopic<LoomBundle[]>(
    ['loomBundles'],
    async () => {
      const list = await apiRequest<LoomBundle[]>('/collections/loomBundles');
      return [...list].sort((a, b) => {
        const u = (a.unit || '').localeCompare(b.unit || '');
        if (u !== 0) return u;
        return (a.bundleName || '').localeCompare(b.bundleName || '', undefined, {
          numeric: true,
        });
      });
    },
    onData,
    onError
  );
}

export async function createLoomBundleRecord(
  input: CreateLoomBundleInput
): Promise<LoomBundle> {
  const created = await apiRequest<LoomBundle>('/loom-bundles', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['loomBundles', 'looms']);
  return created;
}

export async function updateLoomBundleRecord(
  bundleId: string,
  input: CreateLoomBundleInput
): Promise<LoomBundle> {
  const updated = await apiRequest<LoomBundle>(
    `/loom-bundles/${encodeURIComponent(bundleId)}`,
    {
      method: 'PUT',
      body: input,
    }
  );
  emitDbChange(['loomBundles', 'looms']);
  return updated;
}

export async function deleteLoomBundleRecord(bundleId: string): Promise<void> {
  await apiRequest(`/loom-bundles/${encodeURIComponent(bundleId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['loomBundles', 'looms']);
}

export async function createLoomRecord(
  input: CreateLoomInput,
  _ownerUid: string
): Promise<LoomRecord> {
  const created = await apiRequest<LoomRecord>('/looms', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['looms']);
  return created;
}

export async function updateLoomRecord(
  existing: LoomRecord,
  input: CreateLoomInput,
  archivePreviousQualityIfChanged = true
): Promise<void> {
  await apiRequest(`/looms/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    body: { ...input, archivePreviousQualityIfChanged },
  });
  emitDbChange(['looms']);
}

export async function changeLoomRunningQuality(
  existing: LoomRecord,
  input: ChangeLoomQualityInput
): Promise<void> {
  await apiRequest(`/looms/${encodeURIComponent(existing.id)}/change-quality`, {
    method: 'PATCH',
    body: input,
  });
  emitDbChange(['looms']);
}

export async function updateLoomStatus(loomId: string, status: LoomStatus): Promise<void> {
  await apiRequest(`/looms/${encodeURIComponent(loomId)}/status`, {
    method: 'PATCH',
    body: { status },
  });
  emitDbChange(['looms']);
}

export async function deleteLoomRecord(loomId: string): Promise<void> {
  await apiRequest(`/looms/${encodeURIComponent(loomId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['looms']);
}

export function subscribeLoomProductionLogs(
  role: UserRole,
  onData: (logs: LoomProductionLog[]) => void,
  onError?: (err: Error) => void
) {
  if (!isStaffRole(role)) {
    onData([]);
    return () => {};
  }
  return subscribeDbTopic<LoomProductionLog[]>(
    ['loomProductionLogs'],
    async () => {
      const list = await apiRequest<LoomProductionLog[]>('/collections/loomProductionLogs');
      return [...list].sort((a, b) => (b.logDate || '').localeCompare(a.logDate || ''));
    },
    onData,
    onError
  );
}

export async function createLoomProductionLog(
  input: CreateLoomProductionLogInput,
  _ownerUid: string,
  _recordedByName: string,
  _recordedByEmail: string
): Promise<LoomProductionLog> {
  const created = await apiRequest<LoomProductionLog>('/loom-production-logs', {
    method: 'POST',
    body: {
      ...input,
      loomId: input.loom.id,
      loomNumber: input.loom.loomNumber,
      unit: input.loom.unit,
      bundleId: input.loom.bundleId || '',
      bundleName: input.loom.bundleName || '',
    },
  });
  emitDbChange(['loomProductionLogs']);
  return created;
}

export async function createLoomProductionLogsBatch(
  input: BulkLoomProductionLogInput
): Promise<LoomProductionLog[]> {
  const resp = await apiRequest<{ created: LoomProductionLog[] }>(
    '/loom-production-logs/batch',
    {
      method: 'POST',
      body: input,
    }
  );
  emitDbChange(['loomProductionLogs']);
  return Array.isArray(resp?.created) ? resp.created : [];
}

export async function updateLoomProductionLog(
  existing: LoomProductionLog,
  patch: {
    logDate: string;
    shift: ProductionShift;
    runningQuality: string;
    beamNumber: string;
    operatorName: string;
    supervisorName: string;
    producedQty: number;
    outputUnit: ProductionOutputUnit;
    efficiencyNote: string;
    downtimeRemarks: string;
  }
): Promise<void> {
  await apiRequest(`/loom-production-logs/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    body: patch,
  });
  emitDbChange(['loomProductionLogs']);
}

export async function deleteLoomProductionLog(logId: string): Promise<void> {
  await apiRequest(`/loom-production-logs/${encodeURIComponent(logId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['loomProductionLogs']);
}

// =========================================================================
// Warp Beams / Beam Stock
// =========================================================================

export function subscribeWarpBeamCounter(
  onData: (counter: GlobalCounter) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<GlobalCounter>(
    ['counters', 'warpBeams'],
    () => apiRequest<GlobalCounter>('/counters/warp_beam'),
    onData,
    onError
  );
}

export function subscribeWarpBeams(
  role: UserRole,
  onData: (beams: WarpBeam[]) => void,
  onError?: (err: Error) => void
) {
  if (!isStaffRole(role)) {
    onData([]);
    return () => {};
  }
  return subscribeDbTopic<WarpBeam[]>(
    ['warpBeams'],
    async () => {
      const list = await apiRequest<WarpBeam[]>('/collections/warpBeams');
      return [...list].sort((a, b) => (b.beamNumber || '').localeCompare(a.beamNumber || ''));
    },
    onData,
    onError
  );
}

export async function createWarpBeamAtomic(
  input: CreateWarpBeamInput,
  _ownerUid: string
): Promise<WarpBeam> {
  const created = await apiRequest<WarpBeam>('/warp-beams/atomic', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['warpBeams', 'counters']);
  return created;
}

export async function updateWarpBeamRecord(
  existing: WarpBeam,
  input: CreateWarpBeamInput
): Promise<void> {
  await apiRequest(`/warp-beams/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    body: input,
  });
  emitDbChange(['warpBeams']);
}

export async function issueWarpBeamToLoom(
  beam: WarpBeam,
  input: IssueWarpBeamToLoomInput
): Promise<void> {
  await apiRequest(`/warp-beams/${encodeURIComponent(beam.id)}/issue`, {
    method: 'PATCH',
    body: input,
  });
  emitDbChange(['warpBeams', 'looms']);
}

export async function updateWarpBeamStatus(
  beam: WarpBeam,
  nextStatus: WarpBeamStatus
): Promise<void> {
  await apiRequest(`/warp-beams/${encodeURIComponent(beam.id)}/status`, {
    method: 'PATCH',
    body: { status: nextStatus },
  });
  emitDbChange(['warpBeams']);
}

export async function deleteWarpBeamRecord(beamId: string): Promise<void> {
  await apiRequest(`/warp-beams/${encodeURIComponent(beamId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['warpBeams']);
}

// =========================================================================
// Pricelist & Rate Card Management
// =========================================================================

export function subscribePricelistCounter(
  onData: (counter: GlobalCounter) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<GlobalCounter>(
    ['counters', 'pricelists'],
    () => apiRequest<GlobalCounter>('/counters/pricelist'),
    onData,
    onError
  );
}

export function subscribePricelists(
  role: UserRole,
  _userEmail: string,
  onData: (pricelists: Pricelist[]) => void,
  onError?: (err: Error) => void,
  isAgentPortal = false
) {
  const portal = portalQuery(role, isAgentPortal);
  return subscribeDbTopic<Pricelist[]>(
    ['pricelists'],
    async () => {
      const list = await apiRequest<Pricelist[]>(`/collections/pricelists?portal=${portal}`);
      return [...list].sort((a, b) =>
        (b.pricelistNumber || '').localeCompare(a.pricelistNumber || '')
      );
    },
    onData,
    onError
  );
}

export async function createPricelistAtomic(
  input: CreatePricelistInput,
  _parties: Party[],
  _ownerUid: string
): Promise<Pricelist> {
  const created = await apiRequest<Pricelist>('/pricelists/atomic', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['pricelists', 'counters']);
  return created;
}

export async function updatePricelistRecord(
  existing: Pricelist,
  input: CreatePricelistInput,
  _parties: Party[]
): Promise<void> {
  await apiRequest(`/pricelists/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    body: input,
  });
  emitDbChange(['pricelists']);
}

export async function updatePricelistStatus(
  pricelistId: string,
  status: PricelistStatus
): Promise<void> {
  await apiRequest(`/pricelists/${encodeURIComponent(pricelistId)}/status`, {
    method: 'PATCH',
    body: { status },
  });
  emitDbChange(['pricelists']);
}

export async function deletePricelistRecord(pricelistId: string): Promise<void> {
  await apiRequest(`/pricelists/${encodeURIComponent(pricelistId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['pricelists']);
}

// =========================================================================
// Duty Assignment & Shift Roster
// =========================================================================

export function subscribeDutyAssignmentCounter(
  onData: (counter: GlobalCounter) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<GlobalCounter>(
    ['counters', 'dutyAssignments'],
    () => apiRequest<GlobalCounter>('/counters/duty_assignment'),
    onData,
    onError
  );
}

export function subscribeDutyAssignments(
  role: UserRole,
  onData: (duties: DutyAssignment[]) => void,
  onError?: (err: Error) => void
) {
  if (!isStaffRole(role)) {
    onData([]);
    return () => {};
  }
  return subscribeDbTopic<DutyAssignment[]>(
    ['dutyAssignments'],
    async () => {
      const list = await apiRequest<DutyAssignment[]>('/collections/dutyAssignments');
      return [...list].sort((a, b) => {
        const d = (b.dutyDate || '').localeCompare(a.dutyDate || '');
        if (d !== 0) return d;
        return (b.dutyNumber || '').localeCompare(a.dutyNumber || '');
      });
    },
    onData,
    onError
  );
}

export async function createDutyAssignmentAtomic(
  input: CreateDutyAssignmentInput,
  _ownerUid: string,
  _assignedByName: string,
  _assignedByEmail: string,
  _assignedByRole: UserRole
): Promise<DutyAssignment> {
  const created = await apiRequest<DutyAssignment>('/duty-assignments/atomic', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['dutyAssignments', 'counters']);
  return created;
}

export async function updateDutyAssignmentRecord(
  existing: DutyAssignment,
  input: CreateDutyAssignmentInput,
  _actorName: string,
  _actorRole: UserRole
): Promise<void> {
  await apiRequest(`/duty-assignments/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    body: input,
  });
  emitDbChange(['dutyAssignments']);
}

export async function updateDutyAssignmentStatus(
  existing: DutyAssignment,
  nextStatus: DutyStatus,
  _actorName: string,
  _actorRole: UserRole,
  completionNotes?: string
): Promise<void> {
  await apiRequest(`/duty-assignments/${encodeURIComponent(existing.id)}/status`, {
    method: 'PATCH',
    body: { status: nextStatus, completionNotes },
  });
  emitDbChange(['dutyAssignments']);
}

export async function deleteDutyAssignmentRecord(dutyId: string): Promise<void> {
  await apiRequest(`/duty-assignments/${encodeURIComponent(dutyId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['dutyAssignments']);
}

// =========================================================================
// Access Policies & Governance
// =========================================================================

export function subscribeAllAccessPolicies(
  onData: (policies: AccessPolicyRecord[]) => void,
  onError?: (err: Error) => void
) {
  return subscribeDbTopic<AccessPolicyRecord[]>(
    ['accessPolicies'],
    async () =>
      ensureArrayResponse<AccessPolicyRecord>(
        await apiRequest<AccessPolicyRecord[]>('/collections/accessPolicies'),
        'access policies'
      ),
    onData,
    onError
  );
}

export function subscribeUserEffectivePolicies(
  userEmail: string,
  userType: GovernedUserType,
  onData: (data: {
    rolePolicy: AccessPolicyRecord | null;
    userOverride: AccessPolicyRecord | null;
  }) => void,
  onError?: (err: Error) => void
) {
  const cleanEmail = normalizeEmail(userEmail);
  const roleDocId = getRolePolicyDocId(userType);
  const userDocId = cleanEmail ? getUserPolicyDocId(cleanEmail) : '';

  return subscribeDbTopic<{
    rolePolicy: AccessPolicyRecord | null;
    userOverride: AccessPolicyRecord | null;
  }>(
    ['accessPolicies'],
    async () => {
      const list = ensureArrayResponse<AccessPolicyRecord>(
        await apiRequest<AccessPolicyRecord[]>(
          `/collections/accessPolicies?userType=${encodeURIComponent(userType)}`
        ),
        'access policies'
      );
      const rolePolicy = list.find((p) => p.id === roleDocId) || null;
      const userOverride = userDocId ? list.find((p) => p.id === userDocId) || null : null;
      return { rolePolicy, userOverride };
    },
    onData,
    onError
  );
}

export async function saveAccessPolicyRecord(
  input: SaveAccessPolicyInput,
  _actor: User
): Promise<AccessPolicyRecord> {
  const saved = await apiRequest<AccessPolicyRecord>('/access-policies', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['accessPolicies']);
  return saved;
}

export async function deleteAccessPolicyRecord(policyId: string): Promise<void> {
  await apiRequest(`/access-policies/${encodeURIComponent(policyId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['accessPolicies']);
}

// =========================================================================
// Sales Agents (Agent -> Party Hierarchy)
// =========================================================================

export function subscribeAgents(
  role: UserRole,
  _userEmail: string,
  onData: (agents: Agent[]) => void,
  onError?: (err: Error) => void
) {
  const portal = isStaffRole(role) ? 'staff' : 'agent';
  return subscribeDbTopic<Agent[]>(
    ['agents'],
    async () => {
      const list = await apiRequest<Agent[]>(`/collections/agents?portal=${portal}`);
      return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    },
    onData,
    onError
  );
}

export async function registerAgentSelfSignup(
  _user: User,
  input: AgentSelfSignupPayload
): Promise<Agent> {
  const created = await apiRequest<Agent>('/agents/self-signup', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['agents']);
  return created;
}

export async function assignPartyToAgent(
  party: Party,
  agent: Agent | null,
  _allParties: Party[] = []
): Promise<void> {
  await apiRequest(`/parties/${encodeURIComponent(party.id)}/assign-agent`, {
    method: 'POST',
    body: { agentId: agent ? agent.id : null },
  });
  emitDbChange(['parties', 'agents', 'orders', 'tickets', 'packingSlips', 'baleMovements', 'pricelists']);
}

export async function createAgentRecord(
  input: AgentFormPayload,
  _ownerUid: string,
  _allParties: Party[] = []
): Promise<Agent> {
  const created = await apiRequest<Agent>('/agents', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['agents']);
  return created;
}

export async function updateAgentRecord(
  agent: Agent,
  input: AgentFormPayload,
  _allParties: Party[] = []
): Promise<Agent> {
  const updated = await apiRequest<Agent>(`/agents/${encodeURIComponent(agent.id)}`, {
    method: 'PUT',
    body: input,
  });
  emitDbChange(['agents', 'parties', 'orders', 'tickets', 'packingSlips', 'baleMovements', 'pricelists']);
  return updated;
}

export async function deleteAgentRecord(
  agent: Agent,
  _allParties: Party[] = []
): Promise<void> {
  await apiRequest(`/agents/${encodeURIComponent(agent.id)}`, {
    method: 'DELETE',
  });
  emitDbChange(['agents', 'parties', 'orders', 'tickets', 'packingSlips', 'baleMovements', 'pricelists']);
}

// =========================================================================
// My Day Planner & Smart Task Lists (Personal + Shared Team)
// =========================================================================

export function subscribeTaskLists(
  onData: (lists: TaskList[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<TaskList[]>(
    ['taskLists'],
    async () =>
      ensureArrayResponse<TaskList>(
        await apiRequest<TaskList[]>('/collections/taskLists'),
        'task lists'
      ),
    onData,
    onError
  );
}

export function subscribeTasks(
  onData: (items: TaskItem[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<TaskItem[]>(
    ['tasks', 'taskLists'],
    async () =>
      ensureArrayResponse<TaskItem>(
        await apiRequest<TaskItem[]>('/collections/tasks'),
        'tasks'
      ),
    onData,
    onError
  );
}

export async function createTaskListRecord(input: CreateTaskListInput): Promise<TaskList> {
  const created = await apiRequest<TaskList>('/task-lists', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['taskLists']);
  return created;
}

export async function updateTaskListRecord(
  listId: string,
  input: UpdateTaskListInput
): Promise<TaskList> {
  const updated = await apiRequest<TaskList>(`/task-lists/${encodeURIComponent(listId)}`, {
    method: 'PUT',
    body: input,
  });
  emitDbChange(['taskLists']);
  return updated;
}

export async function deleteTaskListRecord(
  listId: string
): Promise<{ deleted: boolean; reassignedCount: number }> {
  const res = await apiRequest<{ deleted: boolean; reassignedCount: number }>(
    `/task-lists/${encodeURIComponent(listId)}`,
    { method: 'DELETE' }
  );
  emitDbChange(['taskLists', 'tasks']);
  return res;
}

export async function createTaskRecord(input: CreateTaskInput): Promise<TaskItem> {
  const created = await apiRequest<TaskItem>('/tasks', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['tasks', 'taskLists']);
  return created;
}

export async function updateTaskRecord(
  taskId: string,
  input: UpdateTaskInput
): Promise<TaskItem> {
  const updated = await apiRequest<TaskItem>(`/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PUT',
    body: input,
  });
  emitDbChange(['tasks']);
  return updated;
}

export async function toggleTaskCompletionRecord(
  taskId: string
): Promise<ToggleTaskCompletionResponse> {
  const res = await apiRequest<ToggleTaskCompletionResponse>(
    `/tasks/${encodeURIComponent(taskId)}/toggle`,
    { method: 'PATCH' }
  );
  emitDbChange(['tasks']);
  return res;
}

export async function triageTaskRecord(
  taskId: string,
  action: TaskTriageAction
): Promise<ToggleTaskCompletionResponse> {
  const res = await apiRequest<ToggleTaskCompletionResponse>(
    `/tasks/${encodeURIComponent(taskId)}/triage`,
    {
      method: 'PATCH',
      body: { action },
    }
  );
  emitDbChange(['tasks']);
  return res;
}

export async function deleteTaskRecord(taskId: string): Promise<void> {
  await apiRequest(`/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });
  emitDbChange(['tasks']);
}

// =========================================================================
// Staff & Workforce Attendance + Performance Portal API
// =========================================================================

export function subscribeAttendanceRecords(
  onData: (records: AttendanceRecord[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<AttendanceRecord[]>(
    ['attendanceRecords'],
    async () =>
      ensureArrayResponse<AttendanceRecord>(
        await apiRequest<AttendanceRecord[]>('/collections/attendanceRecords'),
        'attendance records'
      ),
    onData,
    onError
  );
}

export async function saveAttendanceBatch(
  entries: AttendanceUpsertItem[]
): Promise<BulkAttendanceUpsertResponse> {
  const result = await apiRequest<BulkAttendanceUpsertResponse>('/attendance/bulk', {
    method: 'POST',
    body: { entries },
  });
  emitDbChange(['attendanceRecords']);
  return result;
}

export async function deleteAttendanceRecord(id: string): Promise<void> {
  await apiRequest(`/attendance/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  emitDbChange(['attendanceRecords']);
}

export async function fetchMyWorkforceScorecard(
  monthKey?: string
): Promise<WorkforcePortalScorecardPayload | null> {
  try {
    const query = monthKey ? `?month=${encodeURIComponent(monthKey)}` : '';
    return await apiRequest<WorkforcePortalScorecardPayload>(`/workforce/me${query}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('No workforce profile') || msg.includes('404')) {
      return null;
    }
    throw err;
  }
}

export async function fetchWorkerScorecard(
  workerId: string,
  monthKey?: string
): Promise<WorkforcePortalScorecardPayload> {
  const query = monthKey ? `?month=${encodeURIComponent(monthKey)}` : '';
  return apiRequest<WorkforcePortalScorecardPayload>(
    `/workforce/worker/${encodeURIComponent(workerId)}${query}`
  );
}

export async function lookupWorkforceByStaffCode(params: {
  staffCode: string;
  passcode: string;
  monthKey?: string;
}): Promise<WorkforcePortalScorecardPayload> {
  const res = await fetch('/api/public/workforce-lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      staffCode: params.staffCode.trim().toUpperCase(),
      passcode: params.passcode.trim(),
      monthKey: params.monthKey || '',
    }),
  });
  const data = (await res.json().catch(() => ({}))) as WorkforcePortalScorecardPayload & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      data?.error || 'Unable to verify Staff Code and verification digits.'
    );
  }
  return data;
}

// =========================================================================
// Internal Operation Chat (Users <-> Employees in Unified Inbox Hub)
// =========================================================================

export function subscribeOperationChats(
  onData: (threads: OperationChatThread[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<OperationChatThread[]>(
    ['operationChats'],
    async () => {
      const list = await apiRequest<OperationChatThread[]>('/operation-chats');
      return Array.isArray(list) ? list : [];
    },
    onData,
    onError
  );
}

export async function createOperationChatRecord(
  input: CreateOperationChatInput,
  senderName: string,
  senderRole: UserRole
): Promise<OperationChatThread> {
  const created = await apiRequest<OperationChatThread>('/operation-chats', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['operationChats']);
  if (input.initialMessage && input.initialMessage.trim()) {
    void publishInboxRealtimeEvent({
      channel: 'operation',
      entityId: created.id,
      refNumber: created.chatNumber,
      partyName: created.subject || created.targetName || created.department,
      senderName,
      senderRole,
      text: input.initialMessage.trim(),
    });
  }
  return created;
}

export async function appendOperationChatMessageRecord(
  thread: OperationChatThread,
  senderName: string,
  senderRole: UserRole,
  text: string
): Promise<OperationChatThread> {
  const updated = await apiRequest<OperationChatThread>(
    `/operation-chats/${encodeURIComponent(thread.id)}/messages`,
    {
      method: 'POST',
      body: { text },
    }
  );
  emitDbChange(['operationChats']);
  void publishInboxRealtimeEvent({
    channel: 'operation',
    entityId: thread.id,
    refNumber: thread.chatNumber,
    partyName: thread.subject || thread.targetName || thread.department,
    senderName,
    senderRole,
    text,
  });
  return updated;
}

export async function updateOperationChatStatusRecord(
  threadId: string,
  status: OperationChatStatus
): Promise<OperationChatThread> {
  const updated = await apiRequest<OperationChatThread>(
    `/operation-chats/${encodeURIComponent(threadId)}/status`,
    {
      method: 'PATCH',
      body: { status },
    }
  );
  emitDbChange(['operationChats']);
  return updated;
}

// =========================================================================
// Durable Inbox Read Receipts
// =========================================================================

export async function fetchInboxReadReceipts(): Promise<InboxReadReceipt[]> {
  const list = await apiRequest<InboxReadReceipt[]>('/inbox/read-receipts');
  return Array.isArray(list) ? list : [];
}

export async function markInboxThreadRead(
  channel: InboxLiveChannel,
  entityId: string
): Promise<InboxReadReceipt> {
  return apiRequest<InboxReadReceipt>('/inbox/read-receipts', {
    method: 'POST',
    body: { channel, entityId },
  });
}

// =========================================================================
// Personal Quick Notes (My Notes — All Users, Admins & Super Admins)
// =========================================================================

export function subscribeUserNotes(
  onData: (notes: UserNote[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<UserNote[]>(
    ['userNotes'],
    async () => {
      const list = await apiRequest<UserNote[]>('/notes');
      return Array.isArray(list) ? list : [];
    },
    onData,
    onError
  );
}

export async function createUserNoteRecord(
  input: CreateUserNoteInput
): Promise<UserNote> {
  const created = await apiRequest<UserNote>('/notes', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['userNotes']);
  return created;
}

export async function updateUserNoteRecord(
  noteId: string,
  input: UpdateUserNoteInput
): Promise<UserNote> {
  const updated = await apiRequest<UserNote>(
    `/notes/${encodeURIComponent(noteId)}`,
    {
      method: 'PATCH',
      body: input,
    }
  );
  emitDbChange(['userNotes']);
  return updated;
}

export async function deleteUserNoteRecord(noteId: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(
    `/notes/${encodeURIComponent(noteId)}`,
    {
      method: 'DELETE',
    }
  );
  emitDbChange(['userNotes']);
}

// =========================================================================
// BlackBerry Red Asterisk User Notifications & Preferences
// =========================================================================

export function subscribeUserNotifications(
  onData: (notifications: UserNotification[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<UserNotification[]>(
    ['userNotifications'],
    async () => {
      const list = await apiRequest<UserNotification[]>('/notifications');
      return Array.isArray(list) ? list : [];
    },
    onData,
    onError,
    30000
  );
}

export function subscribeUserNotificationPreferences(
  onData: (prefs: UserNotificationPreferences) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<UserNotificationPreferences>(
    ['userNotificationPrefs'],
    async () => apiRequest<UserNotificationPreferences>('/notifications/preferences'),
    onData,
    onError,
    60000
  );
}

export async function setNotificationReadStatus(
  notificationId: string,
  isRead: boolean
): Promise<UserNotification> {
  const updated = await apiRequest<UserNotification>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    {
      method: 'PATCH',
      body: { isRead },
    }
  );
  emitDbChange(['userNotifications']);
  return updated;
}

export async function markAllNotificationsRead(
  kind?: NotificationKind
): Promise<{ updatedCount: number }> {
  const res = await apiRequest<{ updatedCount: number }>(
    '/notifications/read-all',
    {
      method: 'POST',
      body: kind ? { kind } : {},
    }
  );
  emitDbChange(['userNotifications']);
  return res;
}

export async function updateUserNotificationPreferences(
  input: UpdateNotificationPreferencesInput
): Promise<UserNotificationPreferences> {
  const saved = await apiRequest<UserNotificationPreferences>(
    '/notifications/preferences',
    {
      method: 'PUT',
      body: input,
    }
  );
  emitDbChange(['userNotificationPrefs']);
  return saved;
}

export async function updateOrderDeadlineRecord(
  orderId: string,
  input: UpdateOrderDeadlineInput
): Promise<SalesOrder> {
  const updated = await apiRequest<SalesOrder>(
    `/orders/${encodeURIComponent(orderId)}/deadline`,
    {
      method: 'PATCH',
      body: input,
    }
  );
  emitDbChange(['orders', 'auditLogs']);
  return updated;
}

// =========================================================================
// Shareable Direct Party Sales Order Requirement Links
// =========================================================================

export function subscribeOrderShareLinks(
  onData: (links: OrderShareLinkRecord[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<OrderShareLinkRecord[]>(
    ['orderShareLinks'],
    async () => {
      const list = await apiRequest<OrderShareLinkRecord[]>('/order-share-links');
      return Array.isArray(list) ? list : [];
    },
    onData,
    onError
  );
}

export async function fetchOrderShareLinks(): Promise<OrderShareLinkRecord[]> {
  const list = await apiRequest<OrderShareLinkRecord[]>('/order-share-links');
  return Array.isArray(list) ? list : [];
}

export async function createOrderShareLinkRecord(
  input: CreateOrderShareLinkInput
): Promise<OrderShareLinkRecord> {
  const created = await apiRequest<OrderShareLinkRecord>('/order-share-links', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['orderShareLinks']);
  return created;
}

export async function revokeOrderShareLinkRecord(
  linkId: string
): Promise<OrderShareLinkRecord> {
  const updated = await apiRequest<OrderShareLinkRecord>(
    `/order-share-links/${encodeURIComponent(linkId)}/revoke`,
    {
      method: 'POST',
    }
  );
  emitDbChange(['orderShareLinks']);
  return updated;
}

export async function deleteOrderShareLinkRecord(linkId: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(
    `/order-share-links/${encodeURIComponent(linkId)}`,
    {
      method: 'DELETE',
    }
  );
  emitDbChange(['orderShareLinks']);
}

export async function fetchPublicOrderLinkContext(
  token: string
): Promise<PublicOrderLinkContext> {
  const res = await fetch(
    `/api/public/order-link/${encodeURIComponent(token.trim())}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );
  const data = (await res.json().catch(() => ({}))) as Partial<PublicOrderLinkContext> & {
    error?: string;
    code?: string;
  };
  if (!res.ok || !data?.valid) {
    const err = new Error(
      data?.error || 'This sales order link is invalid, expired, or has been revoked.'
    ) as Error & { code?: string };
    err.code = data?.code || 'INVALID';
    throw err;
  }
  return data as PublicOrderLinkContext;
}

export async function submitPublicOrderRequirement(
  token: string,
  payload: PublicOrderSubmissionInput
): Promise<PublicOrderSubmissionResponse> {
  const res = await fetch(
    `/api/public/order-link/${encodeURIComponent(token.trim())}/submit`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  const data = (await res.json().catch(() => ({}))) as Partial<PublicOrderSubmissionResponse> & {
    error?: string;
  };
  if (!res.ok || !data?.submitted) {
    throw new Error(
      data?.error || 'Unable to submit your requirement right now. Please try again.'
    );
  }
  return data as PublicOrderSubmissionResponse;
}

// =========================================================================
// Tawk.to Live Support Integration Settings
// =========================================================================

export function subscribeTawkIntegrationSettings(
  onData: (settings: TawkIntegrationSettings) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<TawkIntegrationSettings>(
    ['tawkSettings'],
    async () => {
      const data = await apiRequest<TawkIntegrationSettings>('/integrations/tawk');
      return data || { ...DEFAULT_TAWK_INTEGRATION_SETTINGS };
    },
    onData,
    onError,
    60000
  );
}

export async function saveTawkIntegrationSettings(
  input: UpdateTawkIntegrationInput
): Promise<TawkIntegrationSettings> {
  const saved = await apiRequest<TawkIntegrationSettings>('/integrations/tawk', {
    method: 'PUT',
    body: input,
  });
  emitDbChange(['tawkSettings']);
  return saved;
}

export async function fetchPublicTawkIntegrationSettings(): Promise<PublicTawkIntegrationSettings> {
  try {
    const res = await fetch('/api/public/integrations/tawk', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        enabled: false,
        propertyId: '',
        widgetId: '',
        enableClientPortals: false,
        enablePublicOrderForm: false,
        autoIdentify: false,
        defaultTags: [],
      };
    }
    return (await res.json()) as PublicTawkIntegrationSettings;
  } catch {
    return {
      enabled: false,
      propertyId: '',
      widgetId: '',
      enableClientPortals: false,
      enablePublicOrderForm: false,
      autoIdentify: false,
      defaultTags: [],
    };
  }
}

// =========================================================================
// Order Bookmarks & Color-Coded Tags
// =========================================================================

export function subscribeBookmarkTags(
  onData: (tags: BookmarkTag[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<BookmarkTag[]>(
    ['bookmarkTags'],
    async () => {
      const data = await apiRequest<BookmarkTag[]>('/bookmark-tags');
      return Array.isArray(data) ? data : [];
    },
    onData,
    onError,
    45000
  );
}

export async function createBookmarkTagRecord(input: {
  name: string;
  colorKey: BookmarkColorKey;
  description?: string;
}): Promise<BookmarkTag> {
  const created = await apiRequest<BookmarkTag>('/bookmark-tags', {
    method: 'POST',
    body: input,
  });
  emitDbChange(['bookmarkTags']);
  return created;
}

export async function updateBookmarkTagRecord(
  tagId: string,
  input: {
    name?: string;
    colorKey?: BookmarkColorKey;
    description?: string;
  }
): Promise<BookmarkTag> {
  const updated = await apiRequest<BookmarkTag>(
    `/bookmark-tags/${encodeURIComponent(tagId)}`,
    {
      method: 'PUT',
      body: input,
    }
  );
  emitDbChange(['bookmarkTags']);
  return updated;
}

export async function deleteBookmarkTagRecord(
  tagId: string,
  reassignTagId?: string
): Promise<void> {
  const qs = reassignTagId
    ? `?reassignTagId=${encodeURIComponent(reassignTagId)}`
    : '';
  await apiRequest<{ deleted: boolean }>(
    `/bookmark-tags/${encodeURIComponent(tagId)}${qs}`,
    {
      method: 'DELETE',
    }
  );
  emitDbChange(['bookmarkTags', 'orderBookmarks']);
}

export function subscribeOrderBookmarks(
  onData: (bookmarks: OrderBookmark[]) => void,
  onError: (err: Error) => void
) {
  return subscribeDbTopic<OrderBookmark[]>(
    ['orderBookmarks'],
    async () => {
      const data = await apiRequest<OrderBookmark[]>('/bookmarks');
      return Array.isArray(data) ? data : [];
    },
    onData,
    onError,
    30000
  );
}

export async function saveOrderBookmarkRecord(
  orderId: string,
  input: {
    tagId: string;
    note?: string;
    visibility?: OrderBookmarkVisibility;
    bookmarkId?: string;
  }
): Promise<OrderBookmark> {
  const saved = await apiRequest<OrderBookmark>(
    `/bookmarks/${encodeURIComponent(orderId)}`,
    {
      method: 'PUT',
      body: input,
    }
  );
  emitDbChange(['orderBookmarks']);
  return saved;
}

export async function removeOrderBookmarkRecord(
  orderId: string,
  bookmarkId?: string
): Promise<void> {
  const qs = bookmarkId
    ? `?bookmarkId=${encodeURIComponent(bookmarkId)}`
    : '';
  await apiRequest<{ deleted: boolean }>(
    `/bookmarks/${encodeURIComponent(orderId)}${qs}`,
    {
      method: 'DELETE',
    }
  );
  emitDbChange(['orderBookmarks']);
}

