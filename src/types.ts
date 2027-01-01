export type StaffRole = 'super_admin' | 'admin' | 'data_operator';
export type UserRole = StaffRole | 'client';
export type PortalSelection = 'staff' | 'workforce' | 'agent' | 'client' | 'vendor';
export type CurrencyCode = 'INR' | 'USD';

export type OrderStatus =
  | 'Draft'
  | 'Open'
  | 'Partially Shipped'
  | 'Ready to Close'
  | 'Closed'
  | 'Cancelled';

export type OrderPriority = 'Normal' | 'Urgent' | 'VIP Dispatch';

export type TicketStatus = 'Open' | 'In Progress' | 'Resolved';

export type TicketPriority = 'Low' | 'Normal' | 'High' | 'Urgent';

export const TICKET_PRIORITIES: readonly TicketPriority[] = [
  'Low',
  'Normal',
  'High',
  'Urgent',
] as const;

export const TICKET_DEPARTMENTS = [
  'Sales & Dispatch',
  'Accounts & Billing',
  'Logistics & LR',
  'Quality & Shade',
  'General CRM',
] as const;

export type TicketDepartment = (typeof TICKET_DEPARTMENTS)[number];

export type WorkspaceView =
  | 'dashboard'
  | 'my-day'
  | 'reports'
  | 'orders'
  | 'bookmarks'
  | 'scrapped'
  | 'pricelists'
  | 'waiting'
  | 'supply'
  | 'packing'
  | 'bale-movement'
  | 'dispatch-alerts'
  | 'looms'
  | 'warp'
  | 'duties'
  | 'attendance'
  | 'masters'
  | 'purchases'
  | 'agents'
  | 'parties'
  | 'items'
  | 'item-catalogue'
  | 'tickets'
  | 'access-control'
  | 'audit'
  | 'backup';

export type BookmarkColorKey =
  | 'crimson'
  | 'amber'
  | 'emerald'
  | 'indigo'
  | 'sky'
  | 'violet'
  | 'teal'
  | 'slate';

export interface BookmarkColorScheme {
  key: BookmarkColorKey;
  label: string;
  hex: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
  dotClass: string;
  surfaceClass: string;
  borderClass: string;
  textClass: string;
  rowTintClass: string;
  activeTabClass: string;
  iconClass: string;
}

export const BOOKMARK_COLOR_SCHEMES: readonly BookmarkColorScheme[] = [
  {
    key: 'crimson',
    label: 'Crimson',
    hex: '#C8102E',
    bgHex: '#FDF2F4',
    borderHex: '#F3C4CE',
    textHex: '#9E142B',
    dotClass: 'bg-[#C8102E]',
    surfaceClass: 'bg-[#FDF2F4]',
    borderClass: 'border-[#F3C4CE]',
    textClass: 'text-[#9E142B]',
    rowTintClass: 'bg-[#FDF2F4]/45 hover:bg-[#FDF2F4]/75',
    activeTabClass: 'bg-[#C8102E] text-white border-[#C8102E]',
    iconClass: 'text-[#C8102E]',
  },
  {
    key: 'indigo',
    label: 'Royal Indigo',
    hex: '#1B2A5E',
    bgHex: '#EDF1F8',
    borderHex: '#C5D2EA',
    textHex: '#14204A',
    dotClass: 'bg-[#1B2A5E]',
    surfaceClass: 'bg-[#EDF1F8]',
    borderClass: 'border-[#C5D2EA]',
    textClass: 'text-[#14204A]',
    rowTintClass: 'bg-[#EDF1F8]/55 hover:bg-[#EDF1F8]/85',
    activeTabClass: 'bg-[#1B2A5E] text-white border-[#1B2A5E]',
    iconClass: 'text-[#1B2A5E]',
  },
  {
    key: 'amber',
    label: 'Amber',
    hex: '#D97706',
    bgHex: '#FFFBEB',
    borderHex: '#FDE68A',
    textHex: '#92400E',
    dotClass: 'bg-[#D97706]',
    surfaceClass: 'bg-[#FFFBEB]',
    borderClass: 'border-[#FDE68A]',
    textClass: 'text-[#92400E]',
    rowTintClass: 'bg-[#FFFBEB]/55 hover:bg-[#FFFBEB]/85',
    activeTabClass: 'bg-[#D97706] text-white border-[#D97706]',
    iconClass: 'text-[#D97706]',
  },
  {
    key: 'emerald',
    label: 'Emerald',
    hex: '#059669',
    bgHex: '#ECFDF5',
    borderHex: '#A7F3D0',
    textHex: '#065F46',
    dotClass: 'bg-[#059669]',
    surfaceClass: 'bg-[#ECFDF5]',
    borderClass: 'border-[#A7F3D0]',
    textClass: 'text-[#065F46]',
    rowTintClass: 'bg-[#ECFDF5]/50 hover:bg-[#ECFDF5]/80',
    activeTabClass: 'bg-[#059669] text-white border-[#059669]',
    iconClass: 'text-[#059669]',
  },
  {
    key: 'sky',
    label: 'Cobalt',
    hex: '#0284C7',
    bgHex: '#F0F9FF',
    borderHex: '#BAE6FD',
    textHex: '#075985',
    dotClass: 'bg-[#0284C7]',
    surfaceClass: 'bg-[#F0F9FF]',
    borderClass: 'border-[#BAE6FD]',
    textClass: 'text-[#075985]',
    rowTintClass: 'bg-[#F0F9FF]/55 hover:bg-[#F0F9FF]/85',
    activeTabClass: 'bg-[#0284C7] text-white border-[#0284C7]',
    iconClass: 'text-[#0284C7]',
  },
  {
    key: 'violet',
    label: 'Plum',
    hex: '#7C3AED',
    bgHex: '#F5F3FF',
    borderHex: '#DDD6FE',
    textHex: '#5B21B6',
    dotClass: 'bg-[#7C3AED]',
    surfaceClass: 'bg-[#F5F3FF]',
    borderClass: 'border-[#DDD6FE]',
    textClass: 'text-[#5B21B6]',
    rowTintClass: 'bg-[#F5F3FF]/50 hover:bg-[#F5F3FF]/80',
    activeTabClass: 'bg-[#7C3AED] text-white border-[#7C3AED]',
    iconClass: 'text-[#7C3AED]',
  },
  {
    key: 'teal',
    label: 'Teal',
    hex: '#0D9488',
    bgHex: '#F0FDFA',
    borderHex: '#99F6E4',
    textHex: '#115E59',
    dotClass: 'bg-[#0D9488]',
    surfaceClass: 'bg-[#F0FDFA]',
    borderClass: 'border-[#99F6E4]',
    textClass: 'text-[#115E59]',
    rowTintClass: 'bg-[#F0FDFA]/50 hover:bg-[#F0FDFA]/80',
    activeTabClass: 'bg-[#0D9488] text-white border-[#0D9488]',
    iconClass: 'text-[#0D9488]',
  },
  {
    key: 'slate',
    label: 'Graphite',
    hex: '#475569',
    bgHex: '#F8FAFC',
    borderHex: '#CBD5E1',
    textHex: '#334155',
    dotClass: 'bg-[#475569]',
    surfaceClass: 'bg-[#F8FAFC]',
    borderClass: 'border-[#CBD5E1]',
    textClass: 'text-[#334155]',
    rowTintClass: 'bg-[#F8FAFC]/70 hover:bg-[#F1F5F9]',
    activeTabClass: 'bg-[#334155] text-white border-[#334155]',
    iconClass: 'text-[#475569]',
  },
] as const;

export const BOOKMARK_COLOR_KEY_SET: ReadonlySet<string> = new Set(
  BOOKMARK_COLOR_SCHEMES.map((s) => s.key)
);

export function getBookmarkColorScheme(colorKey?: string): BookmarkColorScheme {
  return (
    BOOKMARK_COLOR_SCHEMES.find((s) => s.key === colorKey) ||
    BOOKMARK_COLOR_SCHEMES[1]
  );
}

export interface BookmarkTag {
  id: string;
  name: string;
  colorKey: BookmarkColorKey;
  description?: string;
  isSystem?: boolean;
  ownerUid?: string;
  ownerEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type OrderBookmarkVisibility = 'personal' | 'team';

export interface OrderBookmark {
  id: string;
  orderId: string;
  tagId: string;
  note?: string;
  visibility: OrderBookmarkVisibility;
  ownerUid: string;
  ownerName?: string;
  ownerEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type DashboardHomePreset =
  | 'overview'
  | 'dispatch-desk'
  | 'order-desk'
  | 'production-desk';

export type DispatchAlertTriggerType =
  | 'dispatch_packing'
  | 'delay_overdue'
  | 'order_milestone'
  | 'daily_digest';

export type DispatchAlertChannel = 'gmail' | 'whatsapp_copy';

export type DispatchAlertRecipientType = 'party' | 'agent' | 'staff';

export interface DispatchAlertRules {
  id: string;
  enableDispatchPacking: boolean;
  enableDelayOverdue: boolean;
  enableOrderMilestone: boolean;
  enableDailyDigest: boolean;
  gmailAutoSend: boolean;
  notifyParty: boolean;
  notifyAgent: boolean;
  notifyInternalStaff: boolean;
  internalStaffEmails: string[];
  overdueGraceDays: number;
  stalePendingDays: number;
  dailyDigestHour: number;
  lastDigestDate: string;
  whatsappDispatchTemplate: string;
  whatsappDelayTemplate: string;
  whatsappMilestoneTemplate: string;
  updatedByName?: string;
  updatedByEmail?: string;
  updatedAt?: string;
}

export interface DispatchAlertLogRecord {
  id: string;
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
  errorMessage: string;
  autoTriggered: boolean;
  triggeredByName: string;
  triggeredByEmail: string;
  createdAt: string;
}

export const TRANSPORTERS = [
  'VRL Logistics Ltd',
  'TCI Freight Express',
  'Safeexpress Textile Cargo',
  'Gati KWE Surface',
  'Local Mill Pickup',
] as const;

export type TransportMode = 'railway_small' | 'bus_medium' | 'truck_large';

export interface TransportModeMeta {
  value: TransportMode;
  label: string;
  shortLabel: string;
  modeName: string;
  sizeLabel: 'Small' | 'Medium' | 'Large';
  weightLimitKg: 90 | 110 | 120;
}

export const TRANSPORT_MODES: readonly TransportModeMeta[] = [
  {
    value: 'railway_small',
    label: 'Railway — Small (90 kg limit)',
    shortLabel: 'Railway · Small',
    modeName: 'Railway',
    sizeLabel: 'Small',
    weightLimitKg: 90,
  },
  {
    value: 'bus_medium',
    label: 'Transport / Bus — Medium (110 kg limit)',
    shortLabel: 'Transport/Bus · Medium',
    modeName: 'Transport / Bus',
    sizeLabel: 'Medium',
    weightLimitKg: 110,
  },
  {
    value: 'truck_large',
    label: 'Truck — Large (120 kg limit)',
    shortLabel: 'Truck · Large',
    modeName: 'Truck',
    sizeLabel: 'Large',
    weightLimitKg: 120,
  },
] as const;

export const DEFAULT_TRANSPORT_MODE: TransportMode = 'bus_medium';

export function normalizeTransportMode(
  raw?: string | null
): TransportMode | '' {
  const cleaned = (raw || '').trim().toLowerCase();
  if (
    cleaned === 'railway_small' ||
    cleaned === 'railway' ||
    cleaned === 'small'
  ) {
    return 'railway_small';
  }
  if (
    cleaned === 'bus_medium' ||
    cleaned === 'bus' ||
    cleaned === 'transport_bus' ||
    cleaned === 'transport/bus' ||
    cleaned === 'medium'
  ) {
    return 'bus_medium';
  }
  if (
    cleaned === 'truck_large' ||
    cleaned === 'truck' ||
    cleaned === 'large'
  ) {
    return 'truck_large';
  }
  return '';
}

export function getTransportModeMeta(
  mode?: string | null
): TransportModeMeta | null {
  const normalized = normalizeTransportMode(mode);
  if (!normalized) return null;
  return TRANSPORT_MODES.find((m) => m.value === normalized) || null;
}

export function getItemBaleSizeForMode(
  item:
    | Pick<CatalogItem, 'baleSizeSmall' | 'baleSizeMedium' | 'baleSizeLarge'>
    | null
    | undefined,
  mode?: TransportMode | ''
): number {
  if (!item) return 0;
  const normalized = normalizeTransportMode(mode);
  if (normalized === 'railway_small') {
    return Math.max(0, Number(item.baleSizeSmall) || 0);
  }
  if (normalized === 'bus_medium') {
    return Math.max(0, Number(item.baleSizeMedium) || 0);
  }
  if (normalized === 'truck_large') {
    return Math.max(0, Number(item.baleSizeLarge) || 0);
  }
  return 0;
}

export function calcWholeBalesFromQty(
  orderedQty: number,
  baleSize: number
): number | undefined {
  const qty = Number(orderedQty) || 0;
  const size = Number(baleSize) || 0;
  if (!Number.isFinite(qty) || !Number.isFinite(size) || qty <= 0 || size <= 0) {
    return undefined;
  }
  return Math.ceil(qty / size);
}

export function calcQtyFromBales(bales: number, baleSize: number): number {
  const b = Number(bales) || 0;
  const size = Number(baleSize) || 0;
  if (!Number.isFinite(b) || !Number.isFinite(size) || b <= 0 || size <= 0) {
    return 0;
  }
  return Math.round(b * size * 100) / 100;
}

export function formatItemBaleSizesSummary(
  item: Pick<CatalogItem, 'baleSizeSmall' | 'baleSizeMedium' | 'baleSizeLarge'>
): string {
  const parts: string[] = [];
  const s = Number(item.baleSizeSmall) || 0;
  const m = Number(item.baleSizeMedium) || 0;
  const l = Number(item.baleSizeLarge) || 0;
  if (s > 0) parts.push(`Rly ${s.toLocaleString('en-IN')}`);
  if (m > 0) parts.push(`Bus ${m.toLocaleString('en-IN')}`);
  if (l > 0) parts.push(`Trk ${l.toLocaleString('en-IN')}`);
  return parts.join(' · ');
}

export const PAYMENT_TERMS = [
  'Net 30 Days',
  'Net 45 Days',
  '50% Advance, 50% Against LR',
  '100% Advance',
  'Against Delivery (COD)',
] as const;

export const UNITS = ['PAIRS', 'Set', 'Mtr', 'Kg', 'Thaan', 'Pcs', 'Roll', 'Bale', 'Boxes'] as const;

export const ALT_UNITS = ['Bales', 'PAIRS', 'Set', 'Mtr', 'Kg', 'Thaan', 'Pcs', 'Roll', 'Boxes'] as const;

export const ITEM_GROUP_SUGGESTIONS = [
  'Cotton Handloom',
  'Silk & Tussar',
  'Linen & Slub',
  'Khadi & Mulmul',
  'Shirting',
  'Suiting',
  'Dress Material',
  'Sarees & Dupattas',
  'Home Furnishing',
] as const;

export const ITEM_FABRIC_SUGGESTIONS = [
  '100% Pure Cotton',
  'Pure Linen',
  'Cotton Linen Blend',
  'Bhagalpuri Raw Tussar Silk',
  'Silk Cotton Blend',
  'Handspun Khadi Cotton',
  'Fine Mulmul Cotton',
  'Viscose Modal',
  'Poly Cotton',
] as const;

const ITEM_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ITEM_CODE_DIGITS = '0123456789';
const ITEM_CODE_ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';

export function isValidItemCode(code: string): boolean {
  return /^[A-Z0-9]{3}$/.test(code.trim().toUpperCase());
}

export function generateUniqueItemCode(
  existingCodes: Iterable<string>,
  qualityNameHint = ''
): string {
  const used = new Set<string>();
  for (const c of existingCodes) {
    const clean = (c || '').trim().toUpperCase();
    if (clean) used.add(clean);
  }

  const hintLetter = qualityNameHint
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .charAt(0);
  const firstCharPool =
    hintLetter && ITEM_CODE_LETTERS.includes(hintLetter)
      ? hintLetter
      : '';

  const pick = (chars: string) =>
    chars.charAt(Math.floor(Math.random() * chars.length));

  // Prefer readable alphanumeric format: [Letter][Digit][Alnum] or [Letter][Alnum][Digit]
  for (let attempt = 0; attempt < 250; attempt++) {
    const c1 =
      attempt < 80 && firstCharPool ? firstCharPool : pick(ITEM_CODE_LETTERS);
    const c2 = attempt % 2 === 0 ? pick(ITEM_CODE_DIGITS) : pick(ITEM_CODE_ALNUM);
    const c3 = attempt % 2 === 0 ? pick(ITEM_CODE_ALNUM) : pick(ITEM_CODE_DIGITS);
    const candidate = `${c1}${c2}${c3}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }

  // Deterministic scan fallback across 3-char alphanumeric space
  for (let i = 0; i < ITEM_CODE_LETTERS.length; i++) {
    for (let j = 0; j < ITEM_CODE_DIGITS.length; j++) {
      for (let k = 0; k < ITEM_CODE_ALNUM.length; k++) {
        const candidate = `${ITEM_CODE_LETTERS[i]}${ITEM_CODE_DIGITS[j]}${ITEM_CODE_ALNUM[k]}`;
        if (!used.has(candidate)) {
          return candidate;
        }
      }
    }
  }

  return 'X99';
}

export const TICKET_CATEGORIES = [
  'Order Dispatch Delay',
  'LR / Bilty Copy & Tracking',
  'GST Tax Invoice Copy',
  'Ledger Statement / SOA',
  'Quality / Shade Discrepancy',
  'Bale Packing List',
  'Lab-Dip / Shade Card Request',
  'Rate / Credit Note Query',
  'General CRM Support',
] as const;

export function getDefaultDepartmentForCategory(category: string): TicketDepartment {
  const lower = category.toLowerCase();
  if (lower.includes('invoice') || lower.includes('ledger') || lower.includes('rate') || lower.includes('credit')) {
    return 'Accounts & Billing';
  }
  if (lower.includes('lr') || lower.includes('bilty') || lower.includes('bale') || lower.includes('packing')) {
    return 'Logistics & LR';
  }
  if (lower.includes('quality') || lower.includes('shade') || lower.includes('lab-dip')) {
    return 'Quality & Shade';
  }
  if (lower.includes('dispatch') || lower.includes('order')) {
    return 'Sales & Dispatch';
  }
  return 'General CRM';
}

export function getTicketPriorityTextClass(priority?: TicketPriority): string {
  switch (priority) {
    case 'Urgent':
      return 'text-rose-700';
    case 'High':
      return 'text-amber-700';
    case 'Low':
      return 'text-slate-500';
    default:
      return 'text-slate-700';
  }
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'ryvtex@gmail.com';

export const STAFF_ROLES: readonly StaffRole[] = [
  'super_admin',
  'admin',
  'data_operator',
] as const;

export const ALL_USER_ROLES: readonly UserRole[] = [
  'super_admin',
  'admin',
  'data_operator',
  'client',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  data_operator: 'Data Operator',
  client: 'Client',
};

export const ROLE_RANK: Record<UserRole, number> = {
  super_admin: 4,
  admin: 3,
  data_operator: 2,
  client: 1,
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  super_admin:
    'Unrestricted root authority across all modules, staff hierarchy provisioning (Super Admin, Admin, Data Operator), and destructive record deletion.',
  admin:
    'Full operational & commercial authority: order approvals, GST invoice closure, parties & portal provisioning, items catalog, CRM resolution, and Data Operator onboarding.',
  data_operator:
    'Daily floor & entry operations: create sales orders, update production stages & waiting list dispatches, issue packing slips, log bale movements & daybook reports, and reply on CRM tickets.',
  client:
    'Tenant-isolated @gmail.com party portal: view own orders, waiting lists, packing slips, and bale movements; submit draft order requests and CRM tickets with Photo/PDF uploads.',
};

export function emailToStaffDocId(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_');
}

export function isValidEmailAddress(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(email.trim());
}

export function isStaffRole(role: UserRole): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'data_operator';
}

export function isAdminOrAbove(role: UserRole): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function isSuperAdminRole(role: UserRole): boolean {
  return role === 'super_admin';
}

export function getRoleTextClass(role: UserRole): string {
  switch (role) {
    case 'super_admin':
      return 'text-[#A51931]';
    case 'admin':
      return 'text-[#6f547d]';
    case 'data_operator':
      return 'text-[#506c80]';
    default:
      return 'text-[#4f7339]';
  }
}

export interface RolePermissions {
  isStaff: boolean;
  isAdminOrAbove: boolean;
  isSuperAdmin: boolean;
  canViewAccessRights: boolean;
  canManageSuperAdmins: boolean;
  canManageAdmins: boolean;
  canManageDataOperators: boolean;
  canManageParties: boolean;
  canDeleteParties: boolean;
  canManageItems: boolean;
  canManageMasters: boolean;
  canCreateOrders: boolean;
  canCreateConfirmedOrders: boolean;
  canEditSalesOrders: boolean;
  canViewFullContactPhones: boolean;
  canApproveDrafts: boolean;
  canDispatchWaitingList: boolean;
  canEditInvoicesAndCloseOrders: boolean;
  canCancelOrders: boolean;
  canDeleteOrders: boolean;
  canManagePackingSlips: boolean;
  canDeletePackingSlips: boolean;
  canManageBaleMovements: boolean;
  canDeleteBaleMovements: boolean;
  canManageTicketMeta: boolean;
  canReplyTickets: boolean;
  canDeleteTickets: boolean;
  canSeedWorkspace: boolean;
}

export function getRolePermissions(role: UserRole): RolePermissions {
  const superAdmin = role === 'super_admin';
  const adminOrAbove = role === 'super_admin' || role === 'admin';
  const staff = adminOrAbove || role === 'data_operator';

  return {
    isStaff: staff,
    isAdminOrAbove: adminOrAbove,
    isSuperAdmin: superAdmin,
    canViewAccessRights: adminOrAbove,
    canManageSuperAdmins: superAdmin,
    canManageAdmins: superAdmin,
    canManageDataOperators: adminOrAbove,
    canManageParties: adminOrAbove,
    canDeleteParties: superAdmin,
    canManageItems: adminOrAbove,
    canManageMasters: adminOrAbove,
    canCreateOrders: true,
    canCreateConfirmedOrders: staff,
    canEditSalesOrders: superAdmin,
    canViewFullContactPhones: superAdmin,
    canApproveDrafts: adminOrAbove,
    canDispatchWaitingList: staff,
    canEditInvoicesAndCloseOrders: adminOrAbove,
    canCancelOrders: adminOrAbove,
    canDeleteOrders: superAdmin,
    canManagePackingSlips: staff,
    canDeletePackingSlips: adminOrAbove,
    canManageBaleMovements: staff,
    canDeleteBaleMovements: adminOrAbove,
    canManageTicketMeta: adminOrAbove,
    canReplyTickets: true,
    canDeleteTickets: superAdmin,
    canSeedWorkspace: superAdmin,
  };
}

/**
 * Masks Client & Vendor mobile numbers for everyone except Super Admin.
 * Super Admin sees the full stored phone number; all other roles see 6 X's
 * followed by only the last 4 digits (e.g. XXXXXX4512).
 */
export function formatContactPhoneForRole(
  phone: string | undefined | null,
  role: UserRole,
  canViewFullOverride?: boolean
): string {
  const raw = (phone || '').trim();
  if (!raw) return '';
  if (role === 'super_admin' || canViewFullOverride === true) return raw;
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 4) {
    return `XXXXXX${digits.slice(-4)}`;
  }
  if (digits.length > 0) {
    return `XXXXXX${digits}`;
  }
  return 'XXXXXX';
}

// =========================================================================
// Super Admin Access, Powers & Limitations Governance Types
// =========================================================================

export type GovernedUserType = 'manager' | 'staff' | 'agent' | 'client' | 'vendor';
export type AccessPolicyScope = 'role' | 'user';

export const GOVERNED_USER_TYPES: readonly GovernedUserType[] = [
  'manager',
  'staff',
  'agent',
  'client',
  'vendor',
] as const;

export const GOVERNED_USER_TYPE_META: Record<
  GovernedUserType,
  {
    label: string;
    shortLabel: string;
    systemRoleLabel: string;
    description: string;
  }
> = {
  manager: {
    label: 'Managers (Admin)',
    shortLabel: 'Manager',
    systemRoleLabel: 'admin',
    description:
      'Department heads & commercial managers with operational oversight, approvals, billing, and team supervision.',
  },
  staff: {
    label: 'Staff (Data Operators)',
    shortLabel: 'Staff',
    systemRoleLabel: 'data_operator',
    description:
      'Daily floor, dispatch, packing, loom, and back-office entry operators across workspace modules.',
  },
  agent: {
    label: 'Agents (Sales / Indent Portal)',
    shortLabel: 'Agent',
    systemRoleLabel: 'agent',
    description:
      'Field sales agents and dalals signing in via Gmail to manage their assigned Buyer Parties, place sales order indents, and track bale movements.',
  },
  client: {
    label: 'Clients (Buyer Portal)',
    shortLabel: 'Client',
    systemRoleLabel: 'client',
    description:
      'External wholesale buyers signing in via Gmail to view orders, pricelists, packing slips, and raise drafts or tickets.',
  },
  vendor: {
    label: 'Vendors (Supplier Portal)',
    shortLabel: 'Vendor',
    systemRoleLabel: 'vendor',
    description:
      'Textile market suppliers accessing their Godown G1/G2 purchase orders, inward challans, and GST billing records.',
  },
};

export interface AccessPolicyPowers {
  canCreateOrders: boolean;
  canEditOrders: boolean;
  canCloseOrders: boolean;
  canDeleteOrders: boolean;
  canApproveDrafts: boolean;
  canDispatchWaitingList: boolean;
  canManagePackingSlips: boolean;
  canManageBaleMovements: boolean;
  canManagePricelists: boolean;
  canManageParties: boolean;
  canManageItems: boolean;
  canManageVendorsAndPurchases: boolean;
  canManageProduction: boolean;
  canManageDuties: boolean;
  canManageTickets: boolean;
  canViewFullContactPhones: boolean;
  canExportAndPrint: boolean;
  canManageMasters: boolean;
}

export interface AccessPolicyLimitations {
  readOnlyMode: boolean;
  maxOrderValue: number;
  maxLineItemsPerOrder: number;
  maxDiscountPct: number;
  allowBulkExports: boolean;
  allowVoucherPrintShare: boolean;
  restrictToAssignedOnly: boolean;
  hideRatesAndValuesInReports: boolean;
  dailyActionNote: string;
}

export interface AccessPolicyRecord {
  id: string;
  scope: AccessPolicyScope;
  targetKey: string;
  targetLabel: string;
  userType: GovernedUserType;
  enabled: boolean;
  allowedModules: WorkspaceView[];
  powers: AccessPolicyPowers;
  limitations: AccessPolicyLimitations;
  notes: string;
  updatedByUid: string;
  updatedByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SaveAccessPolicyInput {
  scope: AccessPolicyScope;
  targetKey: string;
  targetLabel: string;
  userType: GovernedUserType;
  enabled: boolean;
  allowedModules: WorkspaceView[];
  powers: AccessPolicyPowers;
  limitations: AccessPolicyLimitations;
  notes: string;
}

export interface GovernableModuleMeta {
  id: WorkspaceView;
  label: string;
  group: 'Overview' | 'Sales & Dispatch' | 'Production & Team' | 'Procurement & Directory';
  applicableTo: readonly GovernedUserType[];
}

export const GOVERNABLE_MODULES: readonly GovernableModuleMeta[] = [
  {
    id: 'dashboard',
    label: 'Dashboard / Overview',
    group: 'Overview',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'my-day',
    label: 'My Day & Tasks',
    group: 'Overview',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'reports',
    label: 'Reports & Analytics',
    group: 'Overview',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'orders',
    label: 'Sales Orders',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'pricelists',
    label: 'Pricelists',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'item-catalogue',
    label: 'Item Design Catalogue',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'bookmarks',
    label: 'Bookmarked Orders',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'scrapped',
    label: 'Scrapped & Cancelled',
    group: 'Sales & Dispatch',
    applicableTo: ['manager'],
  },
  {
    id: 'waiting',
    label: 'Item Waiting List',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'supply',
    label: 'Supply',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'packing',
    label: 'Packing Slips',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'dispatch-alerts',
    label: 'Dispatch & Delay Alerts',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'bale-movement',
    label: 'Bale Movement',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'tickets',
    label: 'CRM Tickets',
    group: 'Sales & Dispatch',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    id: 'looms',
    label: 'Loom Management',
    group: 'Production & Team',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'warp',
    label: 'Warp & Beams',
    group: 'Production & Team',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'duties',
    label: 'Duty Assignments',
    group: 'Production & Team',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'attendance',
    label: 'Attendance & Workforce',
    group: 'Production & Team',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'purchases',
    label: 'Vendors & Purchase',
    group: 'Procurement & Directory',
    applicableTo: ['manager', 'staff', 'vendor', 'client'],
  },
  {
    id: 'agents',
    label: 'Agents & Hierarchy',
    group: 'Procurement & Directory',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'parties',
    label: 'Parties & Portal',
    group: 'Procurement & Directory',
    applicableTo: ['manager', 'staff', 'agent'],
  },
  {
    id: 'items',
    label: 'Items Catalog',
    group: 'Procurement & Directory',
    applicableTo: ['manager', 'staff'],
  },
  {
    id: 'masters',
    label: 'Masters Hub',
    group: 'Procurement & Directory',
    applicableTo: ['manager', 'staff'],
  },
] as const;

export interface PowerFieldMeta {
  key: keyof AccessPolicyPowers;
  label: string;
  description: string;
  group: 'Orders & Commercial' | 'Dispatch & Floor' | 'Directory & CRM' | 'Sensitive Controls';
  applicableTo: readonly GovernedUserType[];
}

export const POWER_FIELD_DEFINITIONS: readonly PowerFieldMeta[] = [
  {
    key: 'canCreateOrders',
    label: 'Create Sales Orders / Drafts',
    description: 'Book new confirmed orders (staff/managers) or submit draft indents / requests (agents/clients).',
    group: 'Orders & Commercial',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    key: 'canEditOrders',
    label: 'Edit Existing Sales Orders',
    description: 'Modify line items, quantities, rates, and commercial order fields after creation.',
    group: 'Orders & Commercial',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canApproveDrafts',
    label: 'Approve Client Draft Orders',
    description: 'Convert client portal draft requests into confirmed Sales Orders.',
    group: 'Orders & Commercial',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canCloseOrders',
    label: 'Close & Cancel Orders',
    description: 'Manually close orders, apply ±5% shortage tolerance, or cancel orders.',
    group: 'Orders & Commercial',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canDeleteOrders',
    label: 'Delete Sales Orders',
    description: 'Permanently delete sales order records (requires Super Admin authority in database rules).',
    group: 'Orders & Commercial',
    applicableTo: ['manager'],
  },
  {
    key: 'canManagePricelists',
    label: 'Manage Pricelists & Rate Cards',
    description: 'Create, revise, and assign partywise textile rate cards.',
    group: 'Orders & Commercial',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canDispatchWaitingList',
    label: 'Dispatch from Waiting List',
    description: 'Log partial or full dispatch quantities directly against pending orders.',
    group: 'Dispatch & Floor',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canManagePackingSlips',
    label: 'Create & Edit Packing Slips',
    description: 'Generate dispatch packing slips with bale counts and QR codes.',
    group: 'Dispatch & Floor',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canManageBaleMovements',
    label: 'Log Bale Movements & Daybook',
    description: 'Record godown loading, carrier dispatch, and delivery status updates.',
    group: 'Dispatch & Floor',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canManageProduction',
    label: 'Manage Looms & Warp Beams',
    description: 'Log daily loom meter shifts, update loom status, and issue warp beams.',
    group: 'Dispatch & Floor',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canManageDuties',
    label: 'Assign & Update Team Duties',
    description: 'Create and manage duty assignments for supervisors, employees, and transporters.',
    group: 'Dispatch & Floor',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canManageParties',
    label: 'Manage Buyer Parties & Portal',
    description: 'Add/edit buyer accounts, GSTIN, credit status, and Gmail portal enablement.',
    group: 'Directory & CRM',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canManageItems',
    label: 'Manage Items Catalog',
    description: 'Add, rename, or update fabric SKUs, groups, and default rates.',
    group: 'Directory & CRM',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canManageVendorsAndPurchases',
    label: 'Manage Vendors & Purchases',
    description: 'Create purchase orders, log Godown G1/G2 inward challans, and upload supplier invoices.',
    group: 'Directory & CRM',
    applicableTo: ['manager', 'staff', 'vendor'],
  },
  {
    key: 'canManageTickets',
    label: 'Raise & Reply on CRM Tickets',
    description: 'Submit CRM tickets, post replies, upload attachments, or update ticket status.',
    group: 'Directory & CRM',
    applicableTo: ['manager', 'staff', 'agent', 'client'],
  },
  {
    key: 'canManageMasters',
    label: 'Manage Masters Directory',
    description: 'Create and edit master records for personnel, supervisors, and transports.',
    group: 'Directory & CRM',
    applicableTo: ['manager', 'staff'],
  },
  {
    key: 'canViewFullContactPhones',
    label: 'View Unmasked Mobile Numbers',
    description: 'Show complete Client & Vendor phone numbers instead of XXXXXX1234 masking.',
    group: 'Sensitive Controls',
    applicableTo: ['manager', 'staff', 'agent'],
  },
  {
    key: 'canExportAndPrint',
    label: 'Print, Share & Export Data',
    description: 'Print vouchers, share summaries, and export Excel/CSV/PDF reports.',
    group: 'Sensitive Controls',
    applicableTo: ['manager', 'staff', 'agent', 'client', 'vendor'],
  },
] as const;

export function getRolePolicyDocId(userType: GovernedUserType): string {
  return `role_${userType}`;
}

export function getUserPolicyDocId(email: string): string {
  return `user_${emailToStaffDocId(email)}`;
}

export function getDefaultAccessPolicy(
  userType: GovernedUserType
): Omit<AccessPolicyRecord, 'id' | 'scope' | 'targetKey' | 'targetLabel' | 'updatedByUid' | 'updatedByEmail'> {
  if (userType === 'manager') {
    return {
      userType: 'manager',
      enabled: true,
      allowedModules: [
        'dashboard',
        'my-day',
        'reports',
        'orders',
        'bookmarks',
        'scrapped',
        'pricelists',
        'waiting',
        'supply',
        'packing',
        'bale-movement',
        'dispatch-alerts',
        'tickets',
        'looms',
        'warp',
        'duties',
        'attendance',
        'purchases',
        'agents',
        'parties',
        'items',
        'masters',
      ],
      powers: {
        canCreateOrders: true,
        canEditOrders: false,
        canCloseOrders: true,
        canDeleteOrders: false,
        canApproveDrafts: true,
        canDispatchWaitingList: true,
        canManagePackingSlips: true,
        canManageBaleMovements: true,
        canManagePricelists: true,
        canManageParties: true,
        canManageItems: true,
        canManageVendorsAndPurchases: true,
        canManageProduction: true,
        canManageDuties: true,
        canManageTickets: true,
        canViewFullContactPhones: false,
        canExportAndPrint: true,
        canManageMasters: true,
      },
      limitations: {
        readOnlyMode: false,
        maxOrderValue: 0,
        maxLineItemsPerOrder: 0,
        maxDiscountPct: 15,
        allowBulkExports: true,
        allowVoucherPrintShare: true,
        restrictToAssignedOnly: false,
        hideRatesAndValuesInReports: false,
        dailyActionNote: '',
      },
      notes: 'Default operational Manager (Admin) access profile.',
    };
  }

  if (userType === 'staff') {
    return {
      userType: 'staff',
      enabled: true,
      allowedModules: [
        'dashboard',
        'my-day',
        'reports',
        'orders',
        'bookmarks',
        'pricelists',
        'waiting',
        'supply',
        'packing',
        'bale-movement',
        'dispatch-alerts',
        'tickets',
        'looms',
        'warp',
        'duties',
        'attendance',
        'purchases',
        'parties',
        'items',
      ],
      powers: {
        canCreateOrders: true,
        canEditOrders: false,
        canCloseOrders: false,
        canDeleteOrders: false,
        canApproveDrafts: false,
        canDispatchWaitingList: true,
        canManagePackingSlips: true,
        canManageBaleMovements: true,
        canManagePricelists: false,
        canManageParties: false,
        canManageItems: false,
        canManageVendorsAndPurchases: true,
        canManageProduction: true,
        canManageDuties: true,
        canManageTickets: true,
        canViewFullContactPhones: false,
        canExportAndPrint: true,
        canManageMasters: false,
      },
      limitations: {
        readOnlyMode: false,
        maxOrderValue: 0,
        maxLineItemsPerOrder: 0,
        maxDiscountPct: 5,
        allowBulkExports: true,
        allowVoucherPrintShare: true,
        restrictToAssignedOnly: false,
        hideRatesAndValuesInReports: false,
        dailyActionNote: '',
      },
      notes: 'Default Staff (Data Operator) floor and entry profile.',
    };
  }

  if (userType === 'agent') {
    return {
      userType: 'agent',
      enabled: true,
      allowedModules: [
        'dashboard',
        'my-day',
        'parties',
        'orders',
        'bookmarks',
        'pricelists',
        'item-catalogue',
        'waiting',
        'supply',
        'packing',
        'bale-movement',
        'tickets',
      ],
      powers: {
        canCreateOrders: true,
        canEditOrders: false,
        canCloseOrders: false,
        canDeleteOrders: false,
        canApproveDrafts: false,
        canDispatchWaitingList: false,
        canManagePackingSlips: false,
        canManageBaleMovements: false,
        canManagePricelists: false,
        canManageParties: false,
        canManageItems: false,
        canManageVendorsAndPurchases: false,
        canManageProduction: false,
        canManageDuties: false,
        canManageTickets: true,
        canViewFullContactPhones: false,
        canExportAndPrint: true,
        canManageMasters: false,
      },
      limitations: {
        readOnlyMode: false,
        maxOrderValue: 0,
        maxLineItemsPerOrder: 0,
        maxDiscountPct: 0,
        allowBulkExports: false,
        allowVoucherPrintShare: true,
        restrictToAssignedOnly: true,
        hideRatesAndValuesInReports: false,
        dailyActionNote: '',
      },
      notes: 'Default Sales Agent Portal access profile scoped to assigned Buyer Parties.',
    };
  }

  if (userType === 'vendor') {
    return {
      userType: 'vendor',
      enabled: true,
      allowedModules: ['purchases'],
      powers: {
        canCreateOrders: false,
        canEditOrders: false,
        canCloseOrders: false,
        canDeleteOrders: false,
        canApproveDrafts: false,
        canDispatchWaitingList: false,
        canManagePackingSlips: false,
        canManageBaleMovements: false,
        canManagePricelists: false,
        canManageParties: false,
        canManageItems: false,
        canManageVendorsAndPurchases: false,
        canManageProduction: false,
        canManageDuties: false,
        canManageTickets: false,
        canViewFullContactPhones: false,
        canExportAndPrint: true,
        canManageMasters: false,
      },
      limitations: {
        readOnlyMode: true,
        maxOrderValue: 0,
        maxLineItemsPerOrder: 0,
        maxDiscountPct: 0,
        allowBulkExports: false,
        allowVoucherPrintShare: true,
        restrictToAssignedOnly: true,
        hideRatesAndValuesInReports: false,
        dailyActionNote: '',
      },
      notes: 'Default Vendor Portal read-only supplier profile.',
    };
  }

  // Client Portal default
  return {
    userType: 'client',
    enabled: true,
    allowedModules: [
      'dashboard',
      'my-day',
      'orders',
      'bookmarks',
      'pricelists',
      'item-catalogue',
      'waiting',
      'supply',
      'packing',
      'bale-movement',
      'tickets',
      'purchases',
    ],
    powers: {
      canCreateOrders: true,
      canEditOrders: false,
      canCloseOrders: false,
      canDeleteOrders: false,
      canApproveDrafts: false,
      canDispatchWaitingList: false,
      canManagePackingSlips: false,
      canManageBaleMovements: false,
      canManagePricelists: false,
      canManageParties: false,
      canManageItems: false,
      canManageVendorsAndPurchases: false,
      canManageProduction: false,
      canManageDuties: false,
      canManageTickets: true,
      canViewFullContactPhones: false,
      canExportAndPrint: true,
      canManageMasters: false,
    },
    limitations: {
      readOnlyMode: false,
      maxOrderValue: 0,
      maxLineItemsPerOrder: 0,
      maxDiscountPct: 0,
      allowBulkExports: false,
      allowVoucherPrintShare: true,
      restrictToAssignedOnly: true,
      hideRatesAndValuesInReports: false,
      dailyActionNote: '',
    },
    notes: 'Default Client Portal buyer access profile.',
  };
}

export interface EffectiveAccessResolution {
  perms: RolePermissions;
  allowedModules: WorkspaceView[];
  powers: AccessPolicyPowers;
  limitations: AccessPolicyLimitations;
  accessEnabled: boolean;
  userType: GovernedUserType | 'super_admin';
  policySource: 'super_admin' | 'user_override' | 'role_policy' | 'default';
}

export function resolveGovernedUserType(
  role: UserRole,
  isVendorOnlyPortal = false,
  isAgentPortal = false
): GovernedUserType | 'super_admin' {
  if (role === 'super_admin') return 'super_admin';
  if (role === 'admin') return 'manager';
  if (role === 'data_operator') return 'staff';
  if (isAgentPortal) return 'agent';
  return isVendorOnlyPortal ? 'vendor' : 'client';
}

export function resolveEffectiveAccess(
  role: UserRole,
  options: {
    isVendorOnlyPortal?: boolean;
    isAgentPortal?: boolean;
    rolePolicy?: AccessPolicyRecord | null;
    userOverride?: AccessPolicyRecord | null;
  } = {}
): EffectiveAccessResolution {
  const basePerms = getRolePermissions(role);

  if (role === 'super_admin') {
    return {
      perms: basePerms,
      allowedModules: [
        'dashboard',
        'my-day',
        'orders',
        'pricelists',
        'waiting',
        'supply',
        'packing',
        'bale-movement',
        'looms',
        'warp',
        'duties',
        'attendance',
        'masters',
        'purchases',
        'agents',
        'parties',
        'items',
        'tickets',
        'access-control',
        'audit',
        'backup',
      ],
      powers: {
        canCreateOrders: true,
        canEditOrders: true,
        canCloseOrders: true,
        canDeleteOrders: true,
        canApproveDrafts: true,
        canDispatchWaitingList: true,
        canManagePackingSlips: true,
        canManageBaleMovements: true,
        canManagePricelists: true,
        canManageParties: true,
        canManageItems: true,
        canManageVendorsAndPurchases: true,
        canManageProduction: true,
        canManageDuties: true,
        canManageTickets: true,
        canViewFullContactPhones: true,
        canExportAndPrint: true,
        canManageMasters: true,
      },
      limitations: {
        readOnlyMode: false,
        maxOrderValue: 0,
        maxLineItemsPerOrder: 0,
        maxDiscountPct: 100,
        allowBulkExports: true,
        allowVoucherPrintShare: true,
        restrictToAssignedOnly: false,
        hideRatesAndValuesInReports: false,
        dailyActionNote: '',
      },
      accessEnabled: true,
      userType: 'super_admin',
      policySource: 'super_admin',
    };
  }

  const userType = resolveGovernedUserType(
    role,
    Boolean(options.isVendorOnlyPortal),
    Boolean(options.isAgentPortal)
  ) as GovernedUserType;
  const fallback = getDefaultAccessPolicy(userType);
  const activePolicy = options.userOverride || options.rolePolicy || null;
  const policySource: EffectiveAccessResolution['policySource'] = options.userOverride
    ? 'user_override'
    : options.rolePolicy
    ? 'role_policy'
    : 'default';

  const powers: AccessPolicyPowers = {
    ...fallback.powers,
    ...(options.rolePolicy?.powers || {}),
    ...(options.userOverride?.powers || {}),
  };

  const limitations: AccessPolicyLimitations = {
    ...fallback.limitations,
    ...(options.rolePolicy?.limitations || {}),
    ...(options.userOverride?.limitations || {}),
    hideRatesAndValuesInReports: Boolean(
      options.userOverride?.limitations?.hideRatesAndValuesInReports ??
        options.rolePolicy?.limitations?.hideRatesAndValuesInReports ??
        fallback.limitations.hideRatesAndValuesInReports
    ),
  };

  const allowedModules: WorkspaceView[] =
    activePolicy && Array.isArray(activePolicy.allowedModules)
      ? activePolicy.allowedModules
      : fallback.allowedModules;

  const accessEnabled =
    options.userOverride !== undefined && options.userOverride !== null
      ? options.userOverride.enabled !== false
      : options.rolePolicy !== undefined && options.rolePolicy !== null
      ? options.rolePolicy.enabled !== false
      : true;

  const ro = Boolean(limitations.readOnlyMode);

  const effectivePerms: RolePermissions = {
    ...basePerms,
    canManageParties: !ro && basePerms.isStaff && powers.canManageParties,
    canManageItems: !ro && basePerms.isStaff && powers.canManageItems,
    canManageMasters: !ro && basePerms.isStaff && powers.canManageMasters,
    canCreateOrders: !ro && powers.canCreateOrders,
    canCreateConfirmedOrders: !ro && basePerms.isStaff && powers.canCreateOrders,
    canEditSalesOrders: !ro && basePerms.isSuperAdmin && powers.canEditOrders,
    canViewFullContactPhones: basePerms.isSuperAdmin || powers.canViewFullContactPhones,
    canApproveDrafts: !ro && basePerms.isAdminOrAbove && powers.canApproveDrafts,
    canDispatchWaitingList: !ro && basePerms.isStaff && powers.canDispatchWaitingList,
    canEditInvoicesAndCloseOrders: !ro && basePerms.isAdminOrAbove && powers.canCloseOrders,
    canCancelOrders: !ro && basePerms.isAdminOrAbove && powers.canCloseOrders,
    canDeleteOrders: !ro && basePerms.isSuperAdmin && powers.canDeleteOrders,
    canManagePackingSlips: !ro && basePerms.isStaff && powers.canManagePackingSlips,
    canDeletePackingSlips: !ro && basePerms.isAdminOrAbove && powers.canManagePackingSlips,
    canManageBaleMovements: !ro && basePerms.isStaff && powers.canManageBaleMovements,
    canDeleteBaleMovements: !ro && basePerms.isAdminOrAbove && powers.canManageBaleMovements,
    canManageTicketMeta: !ro && basePerms.isAdminOrAbove && powers.canManageTickets,
    canReplyTickets: !ro && powers.canManageTickets,
  };

  return {
    perms: effectivePerms,
    allowedModules,
    powers,
    limitations,
    accessEnabled,
    userType,
    policySource,
  };
}

export interface StaffRoleAssignment {
  id: string;
  email: string;
  username?: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  department: string;
  notes: string;
  assignedByUid: string;
  assignedByEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UpsertStaffRoleInput {
  email: string;
  username?: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  department: string;
  notes: string;
}

export interface AccessMatrixRow {
  capability: string;
  module: string;
  super_admin: string;
  admin: string;
  data_operator: string;
  client: string;
}

export const ACCESS_PERMISSION_MATRIX: readonly AccessMatrixRow[] = [
  {
    module: 'Access Rights',
    capability: 'Manage Super Admin & Admin accounts',
    super_admin: 'Full',
    admin: 'No',
    data_operator: 'No',
    client: 'No',
  },
  {
    module: 'Access Rights',
    capability: 'Add, suspend & remove Data Operators',
    super_admin: 'Full',
    admin: 'Full',
    data_operator: 'No',
    client: 'No',
  },
  {
    module: 'Sales Orders',
    capability: 'Create orders, update production stage & dispatch qty',
    super_admin: 'Full',
    admin: 'Full',
    data_operator: 'Full (Active)',
    client: 'Draft Request',
  },
  {
    module: 'Sales Orders',
    capability: 'Approve Drafts, GST Invoice # & Close / Cancel orders',
    super_admin: 'Full',
    admin: 'Full',
    data_operator: 'No',
    client: 'View Only',
  },
  {
    module: 'Sales Orders',
    capability: 'Edit Sales Order terms, dates, items, quantities & rates',
    super_admin: 'Full',
    admin: 'No',
    data_operator: 'No',
    client: 'No',
  },
  {
    module: 'Sales Orders',
    capability: 'Permanently delete Sales Orders',
    super_admin: 'Full',
    admin: 'No',
    data_operator: 'No',
    client: 'No',
  },
  {
    module: 'Privacy & Contacts',
    capability: 'Access full Client & Vendor mobile numbers (masked XXXXXX1234 for others)',
    super_admin: 'Full',
    admin: 'Last 4 Only',
    data_operator: 'Last 4 Only',
    client: 'Last 4 Only',
  },
  {
    module: 'Packing & Bales',
    capability: 'Create, edit & print 2-copy Packing Slips & Bale Movements',
    super_admin: 'Full',
    admin: 'Full',
    data_operator: 'Create & Edit',
    client: 'Own Party Only',
  },
  {
    module: 'Packing & Bales',
    capability: 'Delete Packing Slips & Bale Movement records',
    super_admin: 'Full',
    admin: 'Full',
    data_operator: 'No',
    client: 'No',
  },
  {
    module: 'Masters',
    capability: 'Add, edit, bulk-import Parties / Items & Client Gmail Portal',
    super_admin: 'Full + Delete',
    admin: 'Create & Edit',
    data_operator: 'Read Only',
    client: 'Own Profile',
  },
  {
    module: 'CRM Tickets',
    capability: 'Generate tickets, reply & upload Photo / PDF files',
    super_admin: 'Full + Delete',
    admin: 'Full & Resolve',
    data_operator: 'Create & Reply',
    client: 'Own Party Only',
  },
  {
    module: 'Security & Access',
    capability: 'Google Sign-In & Portal Access',
    super_admin: 'Verified Google',
    admin: 'Verified Google',
    data_operator: 'Verified Google',
    client: 'Verified @gmail.com',
  },
  {
    module: 'Audit & Compliance',
    capability: 'View immutable Audit Trails, run integrity check & export Audit Pack',
    super_admin: 'Full + Verify & Export',
    admin: 'No',
    data_operator: 'No',
    client: 'No',
  },
] as const;


export interface UserProfile {
  uid: string;
  email: string;
  username?: string;
  displayName: string;
  role: UserRole;
  companyName: string;
  currency: CurrencyCode;
  totpEnabled?: boolean;
  totpEnrolledAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GlobalCounter {
  nextGlobalSeq: number;
  prefix: string;
  updatedAt?: unknown;
}

export type PartyAccountStatus = 'Active' | 'Inactive' | 'Suspended' | 'On Hold';

export const PARTY_ACCOUNT_STATUSES: readonly PartyAccountStatus[] = [
  'Active',
  'Inactive',
  'Suspended',
  'On Hold',
] as const;

export function normalizePartyAccountStatus(raw?: string): PartyAccountStatus {
  const cleaned = (raw || '').trim().toLowerCase();
  if (cleaned === 'inactive' || cleaned === 'disabled' || cleaned === 'closed') {
    return 'Inactive';
  }
  if (cleaned === 'suspended' || cleaned === 'blocked' || cleaned === 'banned') {
    return 'Suspended';
  }
  if (
    cleaned === 'on hold' ||
    cleaned === 'on_hold' ||
    cleaned === 'onhold' ||
    cleaned === 'hold'
  ) {
    return 'On Hold';
  }
  return 'Active';
}

export function getPartyStatusTextClass(status?: PartyAccountStatus): string {
  switch (status || 'Active') {
    case 'Active':
      return 'text-[#4f7339]';
    case 'Inactive':
      return 'text-[#506c80]';
    case 'Suspended':
      return 'text-rose-700';
    case 'On Hold':
      return 'text-[#A51931]';
    default:
      return 'text-[#506c80]';
  }
}

export function getPartyStatusDotClass(status?: PartyAccountStatus): string {
  switch (status || 'Active') {
    case 'Active':
      return 'bg-[#6f9954]';
    case 'Inactive':
      return 'bg-[#88a4b8]';
    case 'Suspended':
      return 'bg-rose-500';
    case 'On Hold':
      return 'bg-[#C8102E]';
    default:
      return 'bg-[#88a4b8]';
  }
}

export type AgentApprovalStatus = 'Pending' | 'Active' | 'Suspended';

export const AGENT_APPROVAL_STATUSES: readonly AgentApprovalStatus[] = [
  'Pending',
  'Active',
  'Suspended',
] as const;

export function getAgentStatusTextClass(status?: AgentApprovalStatus): string {
  switch (status) {
    case 'Active':
      return 'text-emerald-700';
    case 'Suspended':
      return 'text-rose-700';
    default:
      return 'text-amber-700';
  }
}

export interface Agent {
  id: string;
  name: string;
  code: string;
  username?: string;
  phone: string;
  city: string;
  territory: string;
  portalGmail: string;
  portalEnabled: boolean;
  approvalStatus: AgentApprovalStatus;
  commissionPct: number;
  nextOrderSeq?: number;
  notes: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentFormPayload {
  name: string;
  code: string;
  username?: string;
  phone: string;
  city: string;
  territory: string;
  portalGmail: string;
  portalEnabled: boolean;
  approvalStatus: AgentApprovalStatus;
  commissionPct: number;
  notes: string;
  assignedPartyIds?: string[];
}

export interface AgentSelfSignupPayload {
  name: string;
  phone: string;
  city: string;
  territory: string;
  portalGmail: string;
}

export {
  normalizeCityCode,
  suggestCityCode,
  stripCityCodeSuffix,
  formatPartyDisplayName,
  getPartyDisplayName,
  resolvePartyDisplayName,
} from './utils/partyDisplay';

export const INDIAN_STATES_AND_UTS = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;

export type IndianStateOrUT = (typeof INDIAN_STATES_AND_UTS)[number];

export const PARTY_GROUP_SUBGROUPS = {
  'Wholesaler / Distributor': [
    'Regional Wholesaler',
    'Super Stockist',
    'Semi-Wholesaler',
    'Mandi Trader',
  ],
  'Retailer / Showroom': [
    'Multi-Brand Showroom',
    'Exclusive Outlet',
    'Local Retail Counter',
    'Chain Store',
  ],
  'Garment Manufacturer': [
    'Export Garment Unit',
    'Domestic Apparel Brand',
    'Job-Work Converter',
    'Uniform & Workwear',
  ],
  'Exporter / Buying House': [
    'Direct Exporter',
    'Merchant Exporter',
    'Buying House',
  ],
  'Institutional / Corporate': [
    'Hotel & Hospitality',
    'Hospital & Healthcare',
    'School & College',
    'Government / PSU',
  ],
  'Commission Agent / Broker': [
    'Regional Agent',
    'Market Broker',
    'Indenting House',
  ],
} as const;

export type PartyGroup = keyof typeof PARTY_GROUP_SUBGROUPS;

export const PARTY_GROUPS = Object.keys(PARTY_GROUP_SUBGROUPS) as PartyGroup[];

const INDIAN_STATE_SET = new Set<string>(INDIAN_STATES_AND_UTS);

export function isValidIndianState(value?: string | null): value is IndianStateOrUT {
  return INDIAN_STATE_SET.has(String(value || '').trim());
}

export function isValidPartyGroup(value?: string | null): value is PartyGroup {
  const clean = String(value || '').trim();
  return Object.prototype.hasOwnProperty.call(PARTY_GROUP_SUBGROUPS, clean);
}

export function getPartySubGroupsForGroup(group?: string | null): readonly string[] {
  const clean = String(group || '').trim();
  if (!isValidPartyGroup(clean)) return [];
  return PARTY_GROUP_SUBGROUPS[clean];
}

export function isValidPartySubGroupForGroup(
  group?: string | null,
  subGroup?: string | null
): boolean {
  const allowed = getPartySubGroupsForGroup(group);
  if (allowed.length === 0) return false;
  return allowed.includes(String(subGroup || '').trim());
}

export function buildPartyGroupDirectory(parties: Array<Pick<Party, 'partyGroup' | 'partySubGroup'>>): {
  groups: string[];
  subGroupsByGroup: Record<string, string[]>;
  allSubGroups: string[];
} {
  const groupMap = new Map<string, string>();
  const subByGroupMap = new Map<string, Map<string, string>>();
  const allSubMap = new Map<string, string>();

  for (const p of parties) {
    const g = String(p.partyGroup || '').trim();
    const s = String(p.partySubGroup || '').trim();
    const gKey = g.toLowerCase();
    const sKey = s.toLowerCase();

    if (g && !groupMap.has(gKey)) {
      groupMap.set(gKey, g);
    }
    if (s && !allSubMap.has(sKey)) {
      allSubMap.set(sKey, s);
    }
    if (g && s) {
      const canonicalGroup = groupMap.get(gKey) || g;
      let subMap = subByGroupMap.get(canonicalGroup.toLowerCase());
      if (!subMap) {
        subMap = new Map<string, string>();
        subByGroupMap.set(canonicalGroup.toLowerCase(), subMap);
      }
      if (!subMap.has(sKey)) {
        subMap.set(sKey, s);
      }
    }
  }

  const groups = Array.from(groupMap.values()).sort((a, b) => a.localeCompare(b));
  const allSubGroups = Array.from(allSubMap.values()).sort((a, b) => a.localeCompare(b));
  const subGroupsByGroup: Record<string, string[]> = {};
  for (const [gKey, subMap] of subByGroupMap.entries()) {
    subGroupsByGroup[gKey] = Array.from(subMap.values()).sort((a, b) => a.localeCompare(b));
  }

  return { groups, subGroupsByGroup, allSubGroups };
}

export interface Party {
  id: string;
  name: string;
  code: string;
  username?: string;
  city: string;
  cityCode?: string;
  state?: string;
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
  defaultPricelistId?: string;
  agentId?: string;
  agentName?: string;
  agentPortalGmail?: string;
  agentPortalEnabled?: boolean;
  nextOrderSeq: number;
  nextPackingSlipSeq?: number;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PartyFormPayload {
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
  accountStatus: PartyAccountStatus;
  preferredTransport?: string;
  bookingStation?: string;
  creditLimit?: number;
  creditDays?: number;
  taggedPricelistIds?: string[];
  defaultPricelistId?: string;
  agentId?: string;
}

export type ItemStatus = 'Active' | 'Booking on Hold' | 'Deactivated';

export const ITEM_STATUSES: readonly ItemStatus[] = [
  'Active',
  'Booking on Hold',
  'Deactivated',
] as const;

export const ITEM_STATUS_REASON_SUGGESTIONS: Record<
  Exclude<ItemStatus, 'Active'>,
  readonly string[]
> = {
  'Booking on Hold': [
    'Yarn shortage / awaiting raw material',
    'Loom maintenance in progress',
    'High pending backlog — temporary pause',
    'Rate revision under review',
  ],
  Deactivated: [
    'Quality discontinued permanently',
    'Replaced by updated quality',
    'Seasonal line closed',
    'Duplicate catalog entry retired',
  ],
};

export function normalizeItemStatus(raw?: unknown): ItemStatus {
  const cleaned = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (
    cleaned === 'booking on hold' ||
    cleaned === 'booking_hold' ||
    cleaned === 'on hold' ||
    cleaned === 'hold'
  ) {
    return 'Booking on Hold';
  }
  if (
    cleaned === 'deactivated' ||
    cleaned === 'inactive' ||
    cleaned === 'disabled' ||
    cleaned === 'discontinued'
  ) {
    return 'Deactivated';
  }
  return 'Active';
}

export function isItemDeactivated(
  item?: Pick<CatalogItem, 'itemStatus' | 'catalogVisible'> | null
): boolean {
  if (!item) return false;
  if (item.itemStatus) {
    return normalizeItemStatus(item.itemStatus) === 'Deactivated';
  }
  return item.catalogVisible === false;
}

export function isItemBookingOnHold(
  item?: Pick<CatalogItem, 'itemStatus'> | null
): boolean {
  if (!item) return false;
  return normalizeItemStatus(item.itemStatus) === 'Booking on Hold';
}

export function getItemStatusTextClass(status?: string | null): string {
  switch (normalizeItemStatus(status)) {
    case 'Booking on Hold':
      return 'text-amber-700';
    case 'Deactivated':
      return 'text-rose-700';
    default:
      return 'text-emerald-700';
  }
}

export const ITEM_BADGE_PRESETS = [
  {
    label: 'Hottest Selling',
    description: 'Peak demand quality with rapid repeat bookings',
    tone: 'crimson',
  },
  {
    label: 'In Momentum',
    description: 'Rising order velocity and strong buyer traction',
    tone: 'emerald',
  },
  {
    label: 'Turtle Movement',
    description: 'Slow-moving quality with low order turnover',
    tone: 'amber',
  },
  {
    label: 'Fast Moving',
    description: 'Steady high-turnover core catalog staple',
    tone: 'navy',
  },
  {
    label: 'New Arrival',
    description: 'Freshly introduced quality in the range',
    tone: 'blue',
  },
  {
    label: 'Limited Stock',
    description: 'Constrained run or limited weaving availability',
    tone: 'orange',
  },
] as const;

export type ItemBadgeTone = (typeof ITEM_BADGE_PRESETS)[number]['tone'] | 'neutral';

export function normalizeItemBadge(raw?: unknown): string {
  const cleaned = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 48) : '';
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  const preset = ITEM_BADGE_PRESETS.find((p) => p.label.toLowerCase() === lower);
  return preset ? preset.label : cleaned;
}

export function getItemBadgeTone(badge?: string | null): ItemBadgeTone {
  const normalized = normalizeItemBadge(badge);
  if (!normalized) return 'neutral';
  const preset = ITEM_BADGE_PRESETS.find(
    (p) => p.label.toLowerCase() === normalized.toLowerCase()
  );
  return preset ? preset.tone : 'neutral';
}

export function parseSubQualities(raw?: string | string[] | null): string[] {
  const parts: string[] = Array.isArray(raw)
    ? raw.map((v) => String(v ?? ''))
    : typeof raw === 'string'
      ? raw.split(/[,;\n|]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = part.trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 30) break;
  }
  return out;
}

export function serializeSubQualities(raw?: string | string[] | null): string {
  return parseSubQualities(raw).join(', ').slice(0, 480);
}

export function getItemSubQualities(
  item?: Pick<CatalogItem, 'subQualities' | 'subGroup'> | null
): string[] {
  if (!item) return [];
  if (Array.isArray(item.subQualities) && item.subQualities.length > 0) {
    return parseSubQualities(item.subQualities);
  }
  return parseSubQualities(item.subGroup);
}

export const DEFAULT_SUB_QUALITY = 'Standard';

export function getSubQualityOptions(
  suggestions?: string[] | null
): string[] {
  const cleaned = parseSubQualities(suggestions);
  const withoutStandard = cleaned.filter(
    (s) => s.toLowerCase() !== DEFAULT_SUB_QUALITY.toLowerCase()
  );
  return [DEFAULT_SUB_QUALITY, ...withoutStandard];
}

export function formatQualityWithSub(
  qualityName: string,
  subQuality?: string | null
): string {
  const base = (qualityName || '').trim();
  const sub = (subQuality || '').trim();
  if (!sub) return base;
  return base ? `${base} · ${sub}` : sub;
}

export interface ContiguousItemGroupInfo {
  groupKey: string;
  startIndex: number;
  endIndex: number;
  count: number;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  positionInGroup: number; // 1-based
}

/**
 * Computes contiguous item-group metadata for an ordered array of line items.
 * Consecutive rows sharing the same non-empty normalized key (e.g. itemId or quality name)
 * are grouped so UI tables and print vouchers can display linked sub-categories
 * and an automatic item subtotal (e.g. Standard 60 + Design 40 + Design2 30 = Total 130).
 */
export function computeContiguousItemGroups<T>(
  rows: T[],
  getGroupKey: (row: T) => string
): ContiguousItemGroupInfo[] {
  const keys = rows.map((r) => (getGroupKey(r) || '').trim().toLowerCase());
  const result: ContiguousItemGroupInfo[] = new Array(rows.length);
  let i = 0;
  while (i < rows.length) {
    const key = keys[i];
    if (!key) {
      result[i] = {
        groupKey: '',
        startIndex: i,
        endIndex: i,
        count: 1,
        isFirstInGroup: true,
        isLastInGroup: true,
        positionInGroup: 1,
      };
      i += 1;
      continue;
    }
    let j = i;
    while (j + 1 < rows.length && keys[j + 1] === key) {
      j += 1;
    }
    const count = j - i + 1;
    for (let k = i; k <= j; k += 1) {
      result[k] = {
        groupKey: key,
        startIndex: i,
        endIndex: j,
        count,
        isFirstInGroup: k === i,
        isLastInGroup: k === j,
        positionInGroup: k - i + 1,
      };
    }
    i = j + 1;
  }
  return result;
}

export interface CatalogItem {
  id: string;
  sku: string;
  itemCode?: string;
  name: string;
  displayName?: string;
  itemBadge?: string;
  category: string;
  group?: string;
  subGroup?: string;
  subQualities?: string[];
  fabrics?: string;
  gsm: string;
  unit: string;
  defaultRate: number;
  baleSizeSmall?: number;
  baleSizeMedium?: number;
  baleSizeLarge?: number;
  catalogVisible: boolean;
  itemStatus?: ItemStatus;
  statusReason?: string;
  statusUpdatedAt?: string;
  statusUpdatedBy?: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CatalogItemInput {
  itemCode?: string;
  sku?: string;
  name: string;
  displayName?: string;
  itemBadge?: string;
  unit: string;
  group: string;
  subGroup?: string;
  subQualities?: string[];
  fabrics?: string;
  gsm?: string;
  defaultRate?: number;
  baleSizeSmall?: number;
  baleSizeMedium?: number;
  baleSizeLarge?: number;
  itemStatus?: ItemStatus;
  statusReason?: string;
}

export type DispatchReferenceType = 'bale' | 'packing_slip' | 'custom';

export interface OrderLineDispatchEntry {
  id: string;
  date: string;
  timestamp: string;
  qtyDelta: number;
  totalDispatchedAfter: number;
  baleOrChalan?: string;
  refType?: DispatchReferenceType;
  refId?: string;
  actorName?: string;
  source?: 'waiting_list' | 'order_drawer' | 'packing_slip';
}

export interface DispatchReferenceInput {
  value: string;
  refType?: DispatchReferenceType;
  refId?: string;
}

export const SCRAP_REASON_PRESETS = [
  'Buyer Cancelled',
  'Quality / Shade Unavailable',
  'Rate / Terms Dispute',
  'Short-Close Remaining Balance',
  'Delivery Delay / Missed Deadline',
  'Duplicate / Entry Error',
  'Credit Hold / Payment Issue',
] as const;

export type ScrapEventKind = 'full_cancel' | 'partial_scrap' | 'restore';

export interface OrderScrapLineDelta {
  lineIndex: number;
  itemName: string;
  subQuality?: string;
  unit: string;
  qtyDelta: number;
  scrappedAfter: number;
}

export interface OrderScrapEvent {
  id: string;
  kind: ScrapEventKind;
  reason: string;
  totalQtyDelta: number;
  totalValueDelta: number;
  lineDeltas: OrderScrapLineDelta[];
  actorName: string;
  actorEmail: string;
  actorRole: UserRole;
  timestampIso: string;
  timestampLabel: string;
}

export interface ScrapOrderLineInput {
  lineIndex: number;
  scrapQtyDelta: number;
}

export interface ScrapOrderPayload {
  mode: 'full' | 'partial';
  lineScraps: ScrapOrderLineInput[];
  reason: string;
}

export interface RestoreOrderPayload {
  mode: 'full' | 'partial';
  lineRestores: Array<{ lineIndex: number; restoreQtyDelta: number }>;
  reason: string;
}

export interface OrderLineItem {
  itemId: string;
  sku: string;
  itemName: string;
  subQuality?: string;
  shade: string;
  unit: string;
  orderedQty: number;
  dispatchedQty: number;
  scrappedQty?: number;
  scrapReason?: string;
  scrappedAt?: string;
  toleranceSettled?: boolean;
  toleranceReopened?: boolean;
  settlementNote?: string;
  altQty?: number;
  altUnit?: string;
  baleSize?: number;
  lineDeadline?: string;
  rate: number;
  amount: number;
  dispatchEntries?: OrderLineDispatchEntry[];
}

export interface OrderDeadlineRevision {
  id: string;
  scope: 'order' | 'line';
  lineIndex?: number;
  itemName?: string;
  previousDate: string;
  newDate: string;
  reason: string;
  changedByName: string;
  changedByEmail: string;
  changedByRole: UserRole;
  changedAtIso: string;
  timestampLabel: string;
}

export interface UpdateOrderDeadlineInput {
  dueDate: string;
  lineDeadlines?: Array<{ lineIndex: number; lineDeadline: string }>;
  reason: string;
}

export type DeadlineUrgency =
  | 'overdue'
  | 'due_today'
  | 'due_soon'
  | 'on_track'
  | 'completed'
  | 'none';

export interface LineDeadlineStatus {
  lineIndex: number;
  effectiveDate: string;
  isOverride: boolean;
  isLineComplete: boolean;
  urgency: DeadlineUrgency;
  daysDiff: number | null;
  label: string;
}

export interface OrderDeadlineSummary {
  urgency: DeadlineUrgency;
  isOverdue: boolean;
  isDueSoon: boolean;
  daysOverdue: number;
  daysRemaining: number | null;
  orderDeadlineDate: string;
  effectiveDeadlineDate: string;
  label: string;
  lineOverrideCount: number;
  overdueLineCount: number;
  lineStatuses: LineDeadlineStatus[];
}

export function buildLineDispatchEntry(params: {
  prevDispatchedQty: number;
  nextDispatchedQty: number;
  baleOrChalan?: string;
  refType?: DispatchReferenceType;
  refId?: string;
  actorName?: string;
  source?: 'waiting_list' | 'order_drawer' | 'packing_slip';
}): OrderLineDispatchEntry {
  const now = new Date();
  const qtyDelta =
    Math.round((params.nextDispatchedQty - params.prevDispatchedQty) * 100) / 100;
  const totalDispatchedAfter = Math.round(params.nextDispatchedQty * 100) / 100;
  const cleanRef = (params.baleOrChalan || '').trim().slice(0, 64);
  const entry: OrderLineDispatchEntry = {
    id: `disp-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    date: now.toISOString().slice(0, 10),
    timestamp: now.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
    qtyDelta,
    totalDispatchedAfter,
    actorName: (params.actorName || '').trim().slice(0, 80) || undefined,
    source: params.source,
  };
  if (cleanRef) {
    entry.baleOrChalan = cleanRef;
    entry.refType = params.refType || 'custom';
    if (params.refId) {
      entry.refId = params.refId.trim().slice(0, 80);
    }
  }
  return entry;
}

export function formatDispatchTimelineNote(params: {
  itemName: string;
  unit: string;
  prevQty: number;
  nextQty: number;
  orderedQty: number;
  baleOrChalan?: string;
}): string {
  const delta = Math.round((params.nextQty - params.prevQty) * 100) / 100;
  const ref = (params.baleOrChalan || '').trim();
  const refPart = ref ? ` · Bale/Chalan: ${ref}` : '';
  if (delta > 0) {
    return `Dispatched +${delta} ${params.unit} of ${params.itemName} (${params.nextQty}/${params.orderedQty} ${params.unit})${refPart}`;
  }
  return `Updated ${params.itemName} dispatch: ${params.nextQty}/${params.orderedQty} ${params.unit}${refPart}`;
}

export function formatAltQty(
  line: Pick<OrderLineItem, 'altQty' | 'altUnit'>
): string {
  const qty = Number(line.altQty || 0);
  const unit = (line.altUnit || '').trim();
  if (!Number.isFinite(qty) || qty <= 0 || !unit) return '';
  return `${qty.toLocaleString('en-IN')} ${unit}`;
}

export function formatAltQtySummary(lineItems: OrderLineItem[]): string {
  const totalsByUnit = new Map<string, number>();
  lineItems.forEach((line) => {
    const qty = Number(line.altQty || 0);
    const unit = (line.altUnit || '').trim();
    if (Number.isFinite(qty) && qty > 0 && unit) {
      totalsByUnit.set(
        unit,
        Math.round(((totalsByUnit.get(unit) || 0) + qty) * 100) / 100
      );
    }
  });
  return Array.from(totalsByUnit.entries())
    .map(([u, q]) => `${q.toLocaleString('en-IN')} ${u}`)
    .join(' + ');
}

export interface OrderTimelineStep {
  label: string;
  timestamp: string;
  actor: string;
}

export interface OrderMessage {
  sender: string;
  senderUsername?: string;
  role: UserRole;
  text: string;
  mentions?: string[];
  time: string;
  sentAtIso?: string;
}

export type OrderDiscountType = 'percent' | 'flat';

export interface SalesOrder {
  id: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  agentOrderNumber?: string;
  partyId: string;
  partyName: string;
  partyCode: string;
  partyPortalGmail: string;
  portalEnabled: boolean;
  agentId?: string;
  agentName?: string;
  agentPortalGmail?: string;
  agentPortalEnabled?: boolean;
  submittedByAgentId?: string;
  submittedByAgentName?: string;
  poRef: string;
  orderDate: string;
  dueDate: string;
  priority: OrderPriority;
  status: OrderStatus;
  productionStage: string;
  transport: string;
  transportMode?: TransportMode | '';
  bookingStation?: string;
  lrNumber: string;
  invoiceNumber: string;
  baleCount: number;
  dispatchedBales?: number;
  toleranceClosed: boolean;
  paymentTerms: string;
  notes: string;
  placedByRole: UserRole;
  placedByName: string;
  lineItems: OrderLineItem[];
  totalOrderedQty: number;
  totalDispatchedQty: number;
  totalScrappedQty?: number;
  scrapReason?: string;
  scrappedAtIso?: string;
  scrappedByName?: string;
  scrappedByEmail?: string;
  previousStatusBeforeCancel?: OrderStatus;
  scrapHistory?: OrderScrapEvent[];
  subtotal: number;
  discountType?: OrderDiscountType;
  discountValue?: number;
  discountAmount?: number;
  gstAmount: number;
  transportCharges?: number;
  roundOff?: number;
  totalAmount: number;
  timeline: OrderTimelineStep[];
  messages: OrderMessage[];
  deadlineHistory?: OrderDeadlineRevision[];
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SuperAdminOrderEditPayload {
  orderDate: string;
  dueDate: string;
  poRef: string;
  priority: OrderPriority;
  paymentTerms: string;
  transport: string;
  transportMode?: TransportMode | '';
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
}

export interface TicketAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: 'photo' | 'pdf';
  size: number;
  url: string;
  uploadedBy: string;
  uploadedByRole: UserRole;
  uploadedAt: string;
}

export interface TicketReply {
  sender: string;
  senderUsername?: string;
  role: UserRole;
  text: string;
  mentions?: string[];
  time: string;
  sentAtIso?: string;
  attachments?: TicketAttachment[];
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  partyId: string;
  partyName: string;
  partyCode?: string;
  partyPortalGmail: string;
  portalEnabled: boolean;
  agentId?: string;
  agentName?: string;
  agentPortalGmail?: string;
  agentPortalEnabled?: boolean;
  orderRef: string;
  category: string;
  department?: string;
  priority?: TicketPriority;
  contactPhone?: string;
  subject: string;
  description: string;
  resolutionSummary?: string;
  status: TicketStatus;
  raisedByRole: UserRole;
  raisedByName: string;
  attachments?: TicketAttachment[];
  replies: TicketReply[];
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateTicketInput {
  party: Party;
  orderRef: string;
  category: string;
  department: string;
  priority: TicketPriority;
  contactPhone: string;
  subject: string;
  description: string;
  attachments?: TicketAttachment[];
}

export const PACKING_SLIP_STAKEHOLDERS = [
  'Party',
  'Supervisor',
  'Manager',
] as const;

export type PackingSlipStakeholder =
  (typeof PACKING_SLIP_STAKEHOLDERS)[number];

export interface PackingSlipStakeholderMeta {
  label: string;
  shortLabel: string;
  responsibility: string;
  accentBarClass: string;
  textClass: string;
  dotClass: string;
  activeBtnClass: string;
}

export const PACKING_SLIP_STAKEHOLDER_META: Record<
  PackingSlipStakeholder,
  PackingSlipStakeholderMeta
> = {
  Party: {
    label: 'Party (Client)',
    shortLabel: 'Party',
    responsibility: 'Client to whom the order belongs',
    accentBarClass: 'bg-[#1D4ED8]',
    textClass: 'text-[#1D4ED8]',
    dotClass: 'bg-[#1D4ED8]',
    activeBtnClass: 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E3A8A]',
  },
  Supervisor: {
    label: 'Supervisor',
    shortLabel: 'Supervisor',
    responsibility: 'Supervises bale packing & handover',
    accentBarClass: 'bg-[#C8102E]',
    textClass: 'text-[#C8102E]',
    dotClass: 'bg-[#C8102E]',
    activeBtnClass: 'border-[#C8102E] bg-[#FDF2F4] text-[#A51931]',
  },
  Manager: {
    label: 'Manager',
    shortLabel: 'Manager',
    responsibility: 'Handles backend GST billing & invoicing',
    accentBarClass: 'bg-[#6f9954]',
    textClass: 'text-[#047857]',
    dotClass: 'bg-[#6f9954]',
    activeBtnClass: 'border-[#6f9954] bg-[#ECFDF5] text-[#065F46]',
  },
};

export interface PackingSlipMessage {
  id: string;
  sender: string;
  senderUsername?: string;
  senderRole: UserRole;
  text: string;
  mentions?: string[];
  taggedStakeholders: PackingSlipStakeholder[];
  time: string;
  sentAtIso?: string;
}

export interface PackingSlipLineItem {
  sr: number;
  qualityName: string;
  itemDescription: string;
  quantity: number;
  unit: string;
  rate: number;
  total: number;
}

export interface PackingSlip {
  id: string;
  serialNumber: string;
  partySerialNumber?: string;
  date: string;
  partyId: string;
  partyName: string;
  partyCode: string;
  partyPortalGmail: string;
  portalEnabled: boolean;
  agentId?: string;
  agentName?: string;
  agentPortalGmail?: string;
  agentPortalEnabled?: boolean;
  orderId: string;
  orderNumber: string;
  transport: string;
  bookingStation: string;
  baleCount: number;
  lrNumber: string;
  remarks: string;
  items: PackingSlipLineItem[];
  totalQuantity: number;
  unallocatedQty?: number;
  grandTotal: number;
  packingSupervisor?: string;
  billingManager?: string;
  taggedStakeholders?: PackingSlipStakeholder[];
  stakeholderMessages?: PackingSlipMessage[];
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AutoAllocationStrategy =
  | 'auto_fifo'
  | 'auto_edd'
  | 'auto_priority'
  | 'auto_highest_rate';

export type PackingAllocationInputMode = AutoAllocationStrategy | 'manual';

export type AllocationMode = AutoAllocationStrategy | 'manual' | 'excess';

export interface DispatchStrategyMeta {
  value: AutoAllocationStrategy;
  label: string;
  shortLabel: string;
  autoLabel: string;
  queueBadge: string;
  description: string;
}

export const DISPATCH_STRATEGIES: readonly DispatchStrategyMeta[] = [
  {
    value: 'auto_fifo',
    label: 'FIFO (Oldest First)',
    shortLabel: 'FIFO',
    autoLabel: 'Auto-FIFO',
    queueBadge: 'FIFO',
    description:
      'Oldest open Sales Orders settle first by order date · ±5% variance auto-settles · excess carries to next order',
  },
  {
    value: 'auto_edd',
    label: 'Earliest Due Date (EDD)',
    shortLabel: 'EDD',
    autoLabel: 'Auto-EDD',
    queueBadge: 'EDD',
    description:
      'Soonest delivery due dates settle first (FIFO tie-break) · ±5% variance auto-settles · excess carries to next order',
  },
  {
    value: 'auto_priority',
    label: 'Priority First (VIP / Urgent)',
    shortLabel: 'Priority',
    autoLabel: 'Auto-Priority',
    queueBadge: 'Priority',
    description:
      'VIP Dispatch and Urgent orders settle ahead of Normal (FIFO tie-break) · ±5% variance auto-settles',
  },
  {
    value: 'auto_highest_rate',
    label: 'Highest Rate First',
    shortLabel: 'Highest Rate',
    autoLabel: 'Auto-Highest Rate',
    queueBadge: 'Rate',
    description:
      'Highest booked unit rate per matching quality settles first (FIFO tie-break) · ±5% variance auto-settles',
  },
] as const;

export function normalizeAutoAllocationStrategy(
  raw?: unknown
): AutoAllocationStrategy {
  if (
    raw === 'auto_edd' ||
    raw === 'auto_priority' ||
    raw === 'auto_highest_rate' ||
    raw === 'auto_fifo'
  ) {
    return raw;
  }
  return 'auto_fifo';
}

export function normalizePackingAllocationMode(
  raw?: unknown
): PackingAllocationInputMode {
  if (raw === 'manual') return 'manual';
  return normalizeAutoAllocationStrategy(raw);
}

export function getDispatchStrategyMeta(
  strategy?: string | null
): DispatchStrategyMeta {
  const normalized = normalizeAutoAllocationStrategy(strategy);
  return (
    DISPATCH_STRATEGIES.find((s) => s.value === normalized) ||
    DISPATCH_STRATEGIES[0]
  );
}

export function formatAllocationModeLabel(mode?: string | null): string {
  switch (mode) {
    case 'manual':
      return 'Manual';
    case 'excess':
      return 'Excess';
    case 'auto_edd':
      return 'Auto-EDD';
    case 'auto_priority':
      return 'Auto-Priority';
    case 'auto_highest_rate':
      return 'Auto-Highest Rate';
    default:
      return 'Auto-FIFO';
  }
}

export function getOrderPriorityRank(priority?: OrderPriority | string): number {
  if (priority === 'VIP Dispatch') return 0;
  if (priority === 'Urgent') return 1;
  return 2;
}

export type SettlementEffect =
  | 'partial'
  | 'settled'
  | 'tolerance_settled'
  | 'unallocated_excess';

export interface PackingAllocation {
  id: string;
  packingSlipId: string;
  packingSlipNumber: string;
  packingSlipDate: string;
  packingItemIndex: number;
  partyId: string;
  orderId: string;
  orderNumber: string;
  orderLineIndex: number;
  qualityName: string;
  unit: string;
  allocatedQty: number;
  allocatedBales: number;
  allocationMode: AllocationMode;
  settlementEffect: SettlementEffect;
  ownerUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ManualPackingAllocationInput {
  packingItemIndex: number;
  orderId: string;
  orderLineIndex: number;
  allocatedQty: number;
}

export interface AllocationPreviewRow {
  packingItemIndex: number;
  qualityName: string;
  unit: string;
  orderId: string;
  orderNumber: string;
  partyOrderNumber: string;
  orderDate: string;
  orderDueDate?: string;
  orderPriority?: OrderPriority;
  orderLineIndex: number;
  orderLineName: string;
  orderLineShade: string;
  orderLineRate?: number;
  orderedQty: number;
  dispatchedBefore: number;
  pendingBefore: number;
  allocatedQty: number;
  allocatedBales: number;
  dispatchedAfter: number;
  pendingAfter: number;
  allocationMode: AllocationMode;
  settlementEffect: SettlementEffect;
  carriedExcess?: boolean;
}

export interface PackingSettlementSummary {
  settledOrders: string[];
  toleranceSettledOrders: string[];
  partiallyUpdatedOrders: string[];
  totalAllocatedQty: number;
  unallocatedQty: number;
  message: string;
}

export interface CreatePackingSlipInput {
  date: string;
  serialNumber?: string;
  partySerialNumber?: string;
  party: Party;
  orderId: string;
  orderNumber: string;
  transport: string;
  bookingStation: string;
  baleCount: number;
  lrNumber: string;
  remarks: string;
  items: PackingSlipLineItem[];
  packingSupervisor?: string;
  billingManager?: string;
  taggedStakeholders?: PackingSlipStakeholder[];
  allocationMode?: PackingAllocationInputMode;
  manualAllocations?: ManualPackingAllocationInput[];
}

export type BaleMovementStatus =
  | 'In Godown'
  | 'To Transport'
  | 'LR Received';

export const BALE_MOVEMENT_STATUSES: readonly BaleMovementStatus[] = [
  'In Godown',
  'To Transport',
  'LR Received',
] as const;

export const BALE_GODOWN_PRESETS = ['G1', 'G2'] as const;

export function normalizeBaleMovementStatus(
  raw?: string | null
): BaleMovementStatus {
  const val = (raw || '').trim();
  if (val === 'LR Received' || val === 'Delivered') return 'LR Received';
  if (
    val === 'To Transport' ||
    val === 'Dispatched' ||
    val === 'Loaded in Carrier'
  ) {
    return 'To Transport';
  }
  return 'In Godown';
}

export function getBaleMovementStageIndex(raw?: string | null): number {
  const norm = normalizeBaleMovementStatus(raw);
  if (norm === 'LR Received') return 2;
  if (norm === 'To Transport') return 1;
  return 0;
}

export interface BaleMovement {
  id: string;
  baleNumber: string;
  movementDate: string;
  movementTime: string;
  quality: string;
  godown?: string;
  transport: string;
  lrNumber?: string;
  lrDate?: string;
  carrier: string;
  supervisor: string;
  invoiceNumber: string;
  packingSlipId: string;
  packingSlipNumber: string;
  orderId: string;
  orderNumber: string;
  partyId: string;
  partyName: string;
  partyPortalGmail: string;
  portalEnabled: boolean;
  agentId?: string;
  agentName?: string;
  agentPortalGmail?: string;
  agentPortalEnabled?: boolean;
  status: BaleMovementStatus;
  remarks: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateBaleMovementInput {
  baleNumber: string;
  movementDate: string;
  movementTime: string;
  quality: string;
  godown?: string;
  transport: string;
  lrNumber?: string;
  lrDate?: string;
  carrier: string;
  supervisor: string;
  invoiceNumber: string;
  packingSlipId: string;
  packingSlipNumber: string;
  orderId: string;
  orderNumber: string;
  party?: Party | null;
  partyName?: string;
  status: BaleMovementStatus;
  remarks: string;
}

export function getBaleMovementStatusTextClass(status: string): string {
  switch (normalizeBaleMovementStatus(status)) {
    case 'LR Received':
      return 'text-emerald-700';
    case 'To Transport':
      return 'text-[#C8102E]';
    default:
      return 'text-slate-600';
  }
}

export function getBaleMovementStatusDotClass(status: string): string {
  switch (normalizeBaleMovementStatus(status)) {
    case 'LR Received':
      return 'bg-emerald-500';
    case 'To Transport':
      return 'bg-[#C8102E]';
    default:
      return 'bg-slate-400';
  }
}

export interface OrderDeliverySyncSummary {
  orderId: string;
  globalOrderNumber: string;
  previousStatus: OrderStatus;
  nextStatus: OrderStatus;
  totalOrderedQty: number;
  totalDispatchedQty: number;
  balanceDueQty: number;
  deliveredSlipCount: number;
  deliveredBaleCount: number;
  changed: boolean;
}

export interface PackingSlipDeliveryInfo {
  linkedBales: BaleMovement[];
  deliveredBales: BaleMovement[];
  isDelivered: boolean;
  isPartiallyDelivered: boolean;
  label: string;
  textClass: string;
}

export function getPackingSlipDeliveryInfo(
  slip: PackingSlip,
  baleMovements: BaleMovement[]
): PackingSlipDeliveryInfo {
  const slipSerialLower = (slip.serialNumber || '').trim().toLowerCase();
  const partySerialLower = (slip.partySerialNumber || '').trim().toLowerCase();

  const linkedBales = baleMovements.filter((bm) => {
    if (bm.packingSlipId && bm.packingSlipId === slip.id) return true;
    const bmSlipNum = (bm.packingSlipNumber || '').trim().toLowerCase();
    if (!bmSlipNum) return false;
    return (
      (slipSerialLower && bmSlipNum === slipSerialLower) ||
      (partySerialLower && bmSlipNum === partySerialLower)
    );
  });

  const deliveredBales = linkedBales.filter(
    (bm) => normalizeBaleMovementStatus(bm.status) === 'LR Received'
  );

  if (linkedBales.length === 0) {
    return {
      linkedBales,
      deliveredBales,
      isDelivered: false,
      isPartiallyDelivered: false,
      label: 'Awaiting Bale Dispatch',
      textClass: 'text-slate-400',
    };
  }

  if (deliveredBales.length === linkedBales.length) {
    const latestLr = deliveredBales.find((bm) => bm.lrNumber?.trim())?.lrNumber?.trim();
    return {
      linkedBales,
      deliveredBales,
      isDelivered: true,
      isPartiallyDelivered: false,
      label: latestLr
        ? `LR Received (${latestLr})`
        : slip.orderId
          ? 'LR Received · SO Synced'
          : 'LR Received',
      textClass: 'text-emerald-700',
    };
  }

  if (deliveredBales.length > 0) {
    return {
      linkedBales,
      deliveredBales,
      isDelivered: false,
      isPartiallyDelivered: true,
      label: `${deliveredBales.length}/${linkedBales.length} Bales LR Received`,
      textClass: 'text-blue-700',
    };
  }

  const toTransportBale = linkedBales.find(
    (bm) => normalizeBaleMovementStatus(bm.status) === 'To Transport'
  );
  if (toTransportBale) {
    return {
      linkedBales,
      deliveredBales,
      isDelivered: false,
      isPartiallyDelivered: false,
      label: toTransportBale.transport?.trim()
        ? `To Transport · ${toTransportBale.transport.trim()}`
        : 'To Transport',
      textClass: 'text-[#C8102E]',
    };
  }

  return {
    linkedBales,
    deliveredBales,
    isDelivered: false,
    isPartiallyDelivered: false,
    label: 'In Godown',
    textClass: 'text-slate-600',
  };
}

function normalizeMatchText(text?: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function baleCoversQuality(baleQuality: string, qualityName: string): boolean {
  const bNorm = normalizeMatchText(baleQuality);
  const qNorm = normalizeMatchText(qualityName);
  if (!bNorm || !qNorm) return false;
  if (bNorm === qNorm) return true;
  const parts = bNorm.split(/[,;/|+]+/).map((p) => p.trim()).filter(Boolean);
  return parts.some((p) => p === qNorm || p.includes(qNorm) || qNorm.includes(p));
}

function matchPackingItemToOrderLineIndex(
  psItem: PackingSlipLineItem,
  orderLines: OrderLineItem[]
): number {
  const psQ = normalizeMatchText(psItem.qualityName);
  const psDesc = normalizeMatchText(psItem.itemDescription);

  if (!psQ && !psDesc) {
    return orderLines.length === 1 ? 0 : -1;
  }

  // 1. Exact Quality Name match
  const exactIdx = orderLines.findIndex(
    (line) => normalizeMatchText(line.itemName) === psQ
  );
  if (exactIdx !== -1) return exactIdx;

  // 2. SKU / Unique ID token match in description or quality name
  const skuIdx = orderLines.findIndex((line) => {
    const sku = normalizeMatchText(line.sku);
    return (
      sku.length >= 2 &&
      (psDesc.includes(sku) || psQ.includes(sku))
    );
  });
  if (skuIdx !== -1) return skuIdx;

  // 3. Substring inclusion match
  const partialIdx = orderLines.findIndex((line) => {
    const lineName = normalizeMatchText(line.itemName);
    return (
      lineName.length >= 3 &&
      psQ.length >= 3 &&
      (lineName.includes(psQ) || psQ.includes(lineName))
    );
  });
  if (partialIdx !== -1) return partialIdx;

  // 4. Single-item order fallback
  return orderLines.length === 1 ? 0 : -1;
}

export function computeDeliveredOrderQuantities(
  order: SalesOrder,
  orderSlips: PackingSlip[],
  relatedMovements: BaleMovement[]
): {
  updatedLineItems: OrderLineItem[];
  deliveredSlips: PackingSlip[];
  deliveredBales: BaleMovement[];
  syncedLR: string;
  syncedTransport: string;
  syncedInvoice: string;
  syncedBaleCount: number;
} {
  const deliveredByLineIdx = new Array<number>(order.lineItems.length).fill(0);
  const deliveredSlips: PackingSlip[] = [];
  const deliveredBaleMap = new Map<string, BaleMovement>();

  for (const slip of orderSlips) {
    const deliveryInfo = getPackingSlipDeliveryInfo(slip, relatedMovements);
    if (deliveryInfo.deliveredBales.length === 0) {
      continue;
    }

    deliveredSlips.push(slip);
    for (const bm of deliveryInfo.deliveredBales) {
      deliveredBaleMap.set(bm.id, bm);
    }

    const totalLinkedBales = deliveryInfo.linkedBales.length;
    const deliveredCount = deliveryInfo.deliveredBales.length;
    const allSlipBalesDelivered =
      totalLinkedBales > 0 && deliveredCount === totalLinkedBales;

    for (const psItem of slip.items) {
      const lineIdx = matchPackingItemToOrderLineIndex(psItem, order.lineItems);
      if (lineIdx === -1) continue;

      const baseQty = Math.max(0, Number(psItem.quantity) || 0);
      if (baseQty <= 0) continue;

      let creditedQty = baseQty;
      if (!allSlipBalesDelivered && totalLinkedBales > 0) {
        const matchingAll = deliveryInfo.linkedBales.filter((bm) =>
          baleCoversQuality(bm.quality, psItem.qualityName)
        );
        if (matchingAll.length > 0) {
          const matchingDelivered = matchingAll.filter(
            (bm) => normalizeBaleMovementStatus(bm.status) === 'LR Received'
          ).length;
          creditedQty = baseQty * (matchingDelivered / matchingAll.length);
        } else {
          creditedQty = baseQty * (deliveredCount / totalLinkedBales);
        }
      }

      deliveredByLineIdx[lineIdx] += creditedQty;
    }
  }

  const updatedLineItems: OrderLineItem[] = order.lineItems.map((line, idx) => {
    const rawDelivered = Math.round(deliveredByLineIdx[idx] * 100) / 100;
    const clampedDispatched = Math.min(
      line.orderedQty,
      Math.max(0, rawDelivered)
    );
    return {
      ...line,
      dispatchedQty: clampedDispatched,
    };
  });

  const deliveredBales = Array.from(deliveredBaleMap.values());

  const syncedLR =
    order.lrNumber.trim() ||
    deliveredBales.find((b) => b.lrNumber?.trim())?.lrNumber?.trim() ||
    deliveredSlips.find((s) => s.lrNumber?.trim())?.lrNumber.trim() ||
    '';
  const syncedTransport =
    order.transport.trim() ||
    deliveredBales.find((b) => b.transport?.trim())?.transport.trim() ||
    deliveredSlips.find((s) => s.transport?.trim())?.transport.trim() ||
    '';
  const syncedInvoice =
    order.invoiceNumber.trim() ||
    deliveredBales.find((b) => b.invoiceNumber?.trim())?.invoiceNumber.trim() ||
    '';

  const slipBaleSum = deliveredSlips.reduce(
    (acc, s) => acc + Math.max(0, Math.round(Number(s.baleCount) || 0)),
    0
  );
  const syncedBaleCount = Math.max(
    order.baleCount || 0,
    deliveredBales.length,
    slipBaleSum
  );

  return {
    updatedLineItems,
    deliveredSlips,
    deliveredBales,
    syncedLR,
    syncedTransport,
    syncedInvoice,
    syncedBaleCount,
  };
}

export function formatPartyPackingSlipNumber(
  partyCode: string,
  seq: number
): string {
  const cleanCode = (partyCode || 'PTY')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 12);
  return `${cleanCode}-PS-${String(Math.max(1, seq)).padStart(2, '0')}`;
}

export type PackingSlipCopyMode = 'both' | 'bale' | 'billing';

export function buildPackingSlipQrPayload(
  slip: PackingSlip,
  mode: 'details' | 'link',
  currency: CurrencyCode,
  companyTitle: string,
  hidePricing = false
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '';
  const deepLink = origin
    ? `${origin}/?ps=${encodeURIComponent(slip.serialNumber)}`
    : `PS:${slip.serialNumber}`;

  if (mode === 'link') {
    return deepLink;
  }

  const lines = [
    `${companyTitle} - ${hidePricing ? 'BALE PACKING SLIP (BALE COPY)' : 'BALE PACKING SLIP (OFFICE BILLING)'}`,
    `Serial: ${slip.serialNumber}${slip.partySerialNumber ? ` | Party Seq: ${slip.partySerialNumber}` : ''}`,
    `Date: ${slip.date}`,
    `Party: ${slip.partyName}${slip.partyCode ? ` (${slip.partyCode})` : ''}`,
    `Order: ${slip.orderNumber || '-'}`,
    `Transport: ${slip.transport || '-'} | Station: ${slip.bookingStation || '-'}`,
  ];
  if (slip.lrNumber || slip.baleCount > 0) {
    lines.push(
      `LR: ${slip.lrNumber || '-'} | Bales: ${slip.baleCount || 0}`
    );
  }
  lines.push(
    hidePricing
      ? `Items: ${slip.items.length} | Total Qty: ${slip.totalQuantity}`
      : `Items: ${slip.items.length} | Qty: ${slip.totalQuantity} | Total: ${formatMoney(slip.grandTotal, currency)}`
  );
  return lines.join('\n');
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface WaitingQueueEntry {
  orderId: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  partyId: string;
  partyName: string;
  partyCode: string;
  orderDate: string;
  dueDate: string;
  priority: OrderPriority;
  lineIndex: number;
  shade: string;
  orderedQty: number;
  dispatchedQty: number;
  pendingQty: number;
  pendingBales?: number;
  unit: string;
  rate: number;
}

export interface WaitingItemGroup {
  key: string;
  itemId: string;
  sku: string;
  itemName: string;
  category?: string;
  unit: string;
  totalOrderedQty: number;
  totalDispatchedQty: number;
  totalPendingQty: number;
  totalPendingBales?: number;
  completionPct: number;
  partyCount: number;
  entries: WaitingQueueEntry[];
}

export interface QuickParseOrderDraftLine {
  itemId?: string;
  sku?: string;
  itemName: string;
  shade?: string;
  unit?: string;
  orderedQty: number;
  rate: number;
}

export interface QuickParseOrderDraft {
  partyId?: string;
  partyName?: string;
  partyCode?: string;
  poRef?: string;
  dueDate?: string;
  priority?: OrderPriority;
  transport?: string;
  notes?: string;
  lineItems?: QuickParseOrderDraftLine[];
}

export interface QuickParseSearchQuery {
  textQuery?: string;
  orderNumber?: string;
  partyId?: string;
  partyName?: string;
  itemName?: string;
  transport?: string;
  status?: string;
  targetView?: 'orders' | 'waiting';
  onlyPendingWaiting?: boolean;
}

export interface QuickParseResponse {
  intent: 'create_order' | 'search';
  completedSentence?: string;
  summary: string;
  warnings?: string[];
  orderDraft?: QuickParseOrderDraft;
  searchQuery?: QuickParseSearchQuery;
}

export interface OrderFilterState {
  search: string;
  status: 'ALL' | 'ACTIVE' | 'OVERDUE' | OrderStatus;
  partyId: 'ALL' | string;
  dueSoonOnly?: boolean;
  cityKey?: string;
  cityLabel?: string;
}

export function isValidGmailAddress(email: string): boolean {
  return /^[^@\s]+@gmail\.com$/i.test(email.trim());
}

export function normalizeGmail(email: string): string {
  return email.trim().toLowerCase();
}

export function formatMoney(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number(amount) || 0;
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(safe);
  }
  return '₹' + Math.round(safe).toLocaleString('en-IN');
}

export const IST_TIME_ZONE = 'Asia/Kolkata';

const LEGACY_DMY_TIME_RE =
  /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),\s*(\d{1,2}):(\d{2})(?:\s*(AM|PM))?(?:\s+(IST|UTC|GMT))?$/i;

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Parses ISO timestamps, Date instances, epoch ms, Firestore-like {seconds} objects,
 * and legacy server strings ("16 Dec 2026, 06:55 AM" -> UTC or "… IST" -> +05:30).
 */
export function parseAnyTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return 0;

    const legacyMatch = trimmed.match(LEGACY_DMY_TIME_RE);
    if (legacyMatch) {
      const day = Number(legacyMatch[1]);
      const month = MONTH_INDEX[legacyMatch[2].toLowerCase()];
      const year = Number(legacyMatch[3]);
      let hour = Number(legacyMatch[4]);
      const minute = Number(legacyMatch[5]);
      const meridiem = (legacyMatch[6] || '').toUpperCase();
      const tz = (legacyMatch[7] || '').toUpperCase();
      if (month !== undefined) {
        if (meridiem === 'PM' && hour < 12) hour += 12;
        if (meridiem === 'AM' && hour === 12) hour = 0;
        const utcMs = Date.UTC(year, month, day, hour, minute, 0, 0);
        // Legacy timestamps without a timezone suffix were generated on a UTC server.
        // Timestamps explicitly tagged IST are offset by +05:30 from UTC.
        return tz === 'IST' ? utcMs - 330 * 60 * 1000 : utcMs;
      }
    }

    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof val === 'object' && val !== null) {
    const rec = val as {
      seconds?: number;
      _seconds?: number;
      toMillis?: () => number;
    };
    if (typeof rec.toMillis === 'function') {
      try {
        const ms = rec.toMillis();
        return Number.isFinite(ms) ? ms : 0;
      } catch {
        return 0;
      }
    }
    const sec = rec.seconds ?? rec._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) return sec * 1000;
  }
  return 0;
}

/**
 * Formats a timestamp in Indian Standard Time (Asia/Kolkata):
 * e.g. "16 Dec 2026, 12:25 PM IST"
 */
export function formatTimestampLabel(input?: Date | string | number): string {
  const ms = input === undefined ? Date.now() : parseAnyTimestampMs(input);
  const date = ms > 0 ? new Date(ms) : new Date();
  const datePart = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: IST_TIME_ZONE,
  });
  const timePart = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIME_ZONE,
  });
  return `${datePart}, ${timePart} IST`;
}

/**
 * Converts any stored message timestamp (sentAtIso, Date, legacy UTC string, or IST string)
 * into a consistent IST display label ("16 Dec 2026, 12:25 PM IST").
 */
export function formatIstTimestamp(val: unknown, fallback = ''): string {
  if (typeof val === 'string' && /\bIST$/i.test(val.trim())) {
    return val.trim();
  }
  const ms = parseAnyTimestampMs(val);
  if (ms > 0) {
    return formatTimestampLabel(ms);
  }
  if (typeof val === 'string' && val.trim()) {
    return val.trim();
  }
  return fallback;
}

/**
 * Compact IST timestamp for thread lists:
 * - Same calendar day in IST: "12:25 PM IST"
 * - Earlier days: "15 Dec, 06:10 PM IST"
 */
export function formatIstCompactTime(val: unknown, fallback = ''): string {
  const ms = parseAnyTimestampMs(val);
  if (ms <= 0) {
    if (typeof val === 'string' && val.trim()) return val.trim();
    return fallback;
  }
  const date = new Date(ms);
  const now = new Date();
  const dayKey = (d: Date) =>
    d.toLocaleDateString('en-CA', { timeZone: IST_TIME_ZONE });
  const timePart = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIME_ZONE,
  });
  if (dayKey(date) === dayKey(now)) {
    return `${timePart} IST`;
  }
  const datePart = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: IST_TIME_ZONE,
  });
  return `${datePart}, ${timePart} IST`;
}

export function getLineScrappedQty(line: Pick<OrderLineItem, 'orderedQty' | 'dispatchedQty' | 'scrappedQty'>): number {
  const ordered = Math.max(0, Number(line.orderedQty) || 0);
  const dispatched = Math.max(0, Math.min(ordered, Number(line.dispatchedQty) || 0));
  const raw = Math.max(0, Number(line.scrappedQty) || 0);
  return Math.round(Math.min(Math.max(0, ordered - dispatched), raw) * 100) / 100;
}

export function getLineNetOrderedQty(line: Pick<OrderLineItem, 'orderedQty' | 'dispatchedQty' | 'scrappedQty'>): number {
  const ordered = Math.max(0, Number(line.orderedQty) || 0);
  const scrapped = getLineScrappedQty(line);
  return Math.max(0, Math.round((ordered - scrapped) * 100) / 100);
}

export function getLinePendingQty(
  line: Pick<OrderLineItem, 'orderedQty' | 'dispatchedQty' | 'scrappedQty' | 'toleranceSettled'>,
  orderToleranceClosed = false
): number {
  if (orderToleranceClosed || line.toleranceSettled) return 0;
  const netOrdered = getLineNetOrderedQty(line);
  const dispatched = Math.max(0, Number(line.dispatchedQty) || 0);
  return Math.max(0, Math.round((netOrdered - dispatched) * 100) / 100);
}

export function getOrderScrappedMetrics(order: Pick<SalesOrder, 'status' | 'lineItems' | 'totalScrappedQty'>) {
  let totalScrappedQty = 0;
  let totalScrappedAmount = 0;
  let scrappedLineCount = 0;
  let fullyScrappedLineCount = 0;

  for (const line of order.lineItems || []) {
    const sQty = getLineScrappedQty(line);
    if (sQty > 0) {
      totalScrappedQty += sQty;
      totalScrappedAmount += Math.round(sQty * (Number(line.rate) || 0));
      scrappedLineCount += 1;
      if (sQty >= Math.max(0, Number(line.orderedQty) || 0) && (Number(line.dispatchedQty) || 0) <= 0) {
        fullyScrappedLineCount += 1;
      }
    }
  }

  const roundedQty = Math.round(totalScrappedQty * 100) / 100;
  const isFullCancelled = order.status === 'Cancelled';
  const isPartiallyScrapped = !isFullCancelled && roundedQty > 0;
  return {
    totalScrappedQty: roundedQty,
    totalScrappedAmount: Math.round(totalScrappedAmount),
    scrappedLineCount,
    fullyScrappedLineCount,
    isFullCancelled,
    isPartiallyScrapped,
    hasAnyScrap: isFullCancelled || roundedQty > 0,
  };
}

export function computeOrderMetrics(
  lineItems: OrderLineItem[],
  toleranceClosed = false,
  discount?: { type?: OrderDiscountType | string; value?: number },
  charges?: { transportCharges?: number; roundOff?: number }
) {
  let totalOrderedQty = 0;
  let totalDispatchedQty = 0;
  let totalScrappedQty = 0;
  let totalScrappedAmount = 0;
  let effectivePendingQty = 0;
  let subtotal = 0;

  const normalizedLines = lineItems.map((line) => {
    const orderedQty = Math.max(0, Number(line.orderedQty) || 0);
    const dispatchedQty = Math.max(
      0,
      Math.min(orderedQty, Number(line.dispatchedQty) || 0)
    );
    const maxScrappable = Math.max(0, orderedQty - dispatchedQty);
    const scrappedQty = Math.max(
      0,
      Math.min(
        maxScrappable,
        Math.round((Number(line.scrappedQty) || 0) * 100) / 100
      )
    );
    const effectiveOrderedQty = Math.max(
      0,
      Math.round((orderedQty - scrappedQty) * 100) / 100
    );
    const rate = Math.max(0, Number(line.rate) || 0);
    const amount = Math.round(effectiveOrderedQty * rate);
    const lineScrappedAmount = Math.round(scrappedQty * rate);
    const rawAltQty = Number(line.altQty || 0);
    const safeAltQty =
      Number.isFinite(rawAltQty) && rawAltQty > 0
        ? Math.round(rawAltQty * 100) / 100
        : 0;
    const safeAltUnit = (line.altUnit || '').trim().slice(0, 20);
    const rawBaleSize = Number(line.baleSize || 0);
    const safeBaleSize =
      Number.isFinite(rawBaleSize) && rawBaleSize > 0
        ? Math.round(rawBaleSize * 100) / 100
        : 0;
    const toleranceSettled =
      Boolean(line.toleranceSettled) && dispatchedQty < effectiveOrderedQty;
    const toleranceReopened = Boolean(line.toleranceReopened);
    const settlementNote = (line.settlementNote || '').trim().slice(0, 140);
    const safeScrapReason = (line.scrapReason || '').trim().slice(0, 240);
    const safeScrappedAt = (line.scrappedAt || '').trim().slice(0, 40);

    totalOrderedQty += orderedQty;
    totalDispatchedQty += dispatchedQty;
    totalScrappedQty += scrappedQty;
    totalScrappedAmount += lineScrappedAmount;
    if (!toleranceClosed && !toleranceSettled) {
      effectivePendingQty += Math.max(0, effectiveOrderedQty - dispatchedQty);
    }
    subtotal += amount;

    const safeSubQuality = (line.subQuality || '').trim().slice(0, 80);

    const baseLine: OrderLineItem = {
      itemId: line.itemId,
      sku: line.sku,
      itemName: line.itemName,
      shade: line.shade,
      unit: line.unit,
      orderedQty,
      dispatchedQty,
      rate,
      amount,
    };
    if (safeSubQuality) {
      baseLine.subQuality = safeSubQuality;
    }
    if (scrappedQty > 0) {
      baseLine.scrappedQty = scrappedQty;
      if (safeScrapReason) baseLine.scrapReason = safeScrapReason;
      if (safeScrappedAt) baseLine.scrappedAt = safeScrappedAt;
    }
    if (toleranceSettled) {
      baseLine.toleranceSettled = true;
    }
    if (toleranceReopened) {
      baseLine.toleranceReopened = true;
    }
    if (settlementNote) {
      baseLine.settlementNote = settlementNote;
    }
    if (safeAltQty > 0 && safeAltUnit) {
      baseLine.altQty = safeAltQty;
      baseLine.altUnit = safeAltUnit;
    }
    if (safeBaleSize > 0) {
      baseLine.baleSize = safeBaleSize;
    }
    const safeLineDeadline = normalizeIsoDateOnly(line.lineDeadline);
    if (safeLineDeadline) {
      baseLine.lineDeadline = safeLineDeadline;
    }
    if (Array.isArray(line.dispatchEntries) && line.dispatchEntries.length > 0) {
      const sanitizedEntries: OrderLineDispatchEntry[] = [];
      for (const raw of line.dispatchEntries.slice(-100)) {
        if (!raw || typeof raw !== 'object') continue;
        const qtyDelta = Number(raw.qtyDelta);
        const totalDispatchedAfter = Number(raw.totalDispatchedAfter);
        if (!Number.isFinite(qtyDelta) || !Number.isFinite(totalDispatchedAfter)) {
          continue;
        }
        const safeRef = (raw.baleOrChalan || '').trim().slice(0, 64);
        const safeRefType: DispatchReferenceType | undefined =
          raw.refType === 'bale' ||
          raw.refType === 'packing_slip' ||
          raw.refType === 'custom'
            ? raw.refType
            : safeRef
              ? 'custom'
              : undefined;
        const safeSource =
          raw.source === 'waiting_list' ||
          raw.source === 'order_drawer' ||
          raw.source === 'packing_slip'
            ? raw.source
            : undefined;
        const cleanEntry: OrderLineDispatchEntry = {
          id:
            String(raw.id || '').trim().slice(0, 64) ||
            `disp-${sanitizedEntries.length + 1}`,
          date: String(raw.date || '').trim().slice(0, 20),
          timestamp: String(raw.timestamp || '').trim().slice(0, 40),
          qtyDelta: Math.round(qtyDelta * 100) / 100,
          totalDispatchedAfter: Math.max(
            0,
            Math.round(totalDispatchedAfter * 100) / 100
          ),
        };
        if (safeRef) {
          cleanEntry.baleOrChalan = safeRef;
          if (safeRefType) cleanEntry.refType = safeRefType;
          const safeRefId = String(raw.refId || '').trim().slice(0, 80);
          if (safeRefId) cleanEntry.refId = safeRefId;
        }
        const safeActor = String(raw.actorName || '').trim().slice(0, 80);
        if (safeActor) cleanEntry.actorName = safeActor;
        if (safeSource) cleanEntry.source = safeSource;
        sanitizedEntries.push(cleanEntry);
      }
      if (sanitizedEntries.length > 0) {
        baseLine.dispatchEntries = sanitizedEntries;
      }
    }
    return baseLine;
  });

  const discountType: OrderDiscountType =
    discount?.type === 'flat' ? 'flat' : 'percent';
  const rawDiscountVal = Math.max(0, Number(discount?.value) || 0);
  const discountValue =
    discountType === 'percent'
      ? Math.min(100, Math.round(rawDiscountVal * 100) / 100)
      : Math.min(subtotal, Math.round(rawDiscountVal * 100) / 100);
  const discountAmount =
    discountType === 'percent'
      ? Math.round(subtotal * (discountValue / 100))
      : Math.round(discountValue);
  const taxableSubtotal = Math.max(0, subtotal - discountAmount);
  const gstAmount = Math.round(taxableSubtotal * 0.05);
  const rawTransport = Number(charges?.transportCharges);
  const transportCharges =
    Number.isFinite(rawTransport) && rawTransport > 0
      ? Math.round(rawTransport * 100) / 100
      : 0;
  const rawRoundOff = Number(charges?.roundOff);
  const roundOff = Number.isFinite(rawRoundOff)
    ? Math.max(-100000, Math.min(100000, Math.round(rawRoundOff * 100) / 100))
    : 0;
  const preRoundTotal =
    Math.round((taxableSubtotal + gstAmount + transportCharges) * 100) / 100;
  const totalAmount = Math.max(
    0,
    Math.round((preRoundTotal + roundOff) * 100) / 100
  );
  const netOrderedQty = Math.max(
    0,
    Math.round((totalOrderedQty - totalScrappedQty) * 100) / 100
  );
  const rawPct =
    netOrderedQty > 0
      ? Math.round((totalDispatchedQty / netOrderedQty) * 100)
      : 0;
  const allLinesSettled =
    netOrderedQty > 0 &&
    normalizedLines.length > 0 &&
    normalizedLines.every((line) => {
      const effOrdered = getLineNetOrderedQty(line);
      return (
        effOrdered <= 0 ||
        line.dispatchedQty >= effOrdered ||
        Boolean(line.toleranceSettled)
      );
    });
  const pct = toleranceClosed || allLinesSettled ? 100 : Math.min(100, rawPct);

  return {
    lineItems: normalizedLines,
    totalOrderedQty: Math.round(totalOrderedQty * 100) / 100,
    totalDispatchedQty: Math.round(totalDispatchedQty * 100) / 100,
    totalScrappedQty: Math.round(totalScrappedQty * 100) / 100,
    totalScrappedAmount: Math.round(totalScrappedAmount),
    netOrderedQty,
    pendingQty: Math.round(Math.max(0, effectivePendingQty) * 100) / 100,
    subtotal,
    discountType,
    discountValue,
    discountAmount,
    taxableSubtotal,
    gstAmount,
    transportCharges,
    roundOff,
    preRoundTotal,
    totalAmount,
    rawPct,
    pct,
    allLinesSettled,
  };
}

export function recomputeOrderStatus(
  currentStatus: OrderStatus,
  totalOrderedQty: number,
  totalDispatchedQty: number,
  invoiceNumber: string,
  lrNumber: string,
  toleranceClosed: boolean,
  lineItems?: OrderLineItem[]
): OrderStatus {
  if (currentStatus === 'Draft' || currentStatus === 'Cancelled' || currentStatus === 'Closed') {
    return currentStatus;
  }
  const hasInvoice = Boolean(invoiceNumber.trim());
  const hasLR = Boolean(lrNumber.trim());
  const totalScrappedQty = Array.isArray(lineItems)
    ? lineItems.reduce((sum, l) => sum + getLineScrappedQty(l), 0)
    : 0;
  const netOrderedQty = Math.max(0, totalOrderedQty - totalScrappedQty);
  if (netOrderedQty <= 0 && totalDispatchedQty <= 0 && totalScrappedQty > 0) {
    return 'Cancelled';
  }
  const rawPct =
    netOrderedQty > 0
      ? Math.round((totalDispatchedQty / netOrderedQty) * 100)
      : 0;
  const allLinesSettled =
    netOrderedQty > 0 &&
    Array.isArray(lineItems) &&
    lineItems.length > 0 &&
    lineItems.every((line) => {
      const effOrdered = getLineNetOrderedQty(line);
      return (
        effOrdered <= 0 ||
        line.dispatchedQty >= effOrdered ||
        Boolean(line.toleranceSettled)
      );
    });
  const isFulfilled = toleranceClosed || (netOrderedQty > 0 && rawPct >= 100) || allLinesSettled;

  if (hasInvoice && hasLR) {
    return 'Closed';
  }
  if (isFulfilled) {
    return 'Ready to Close';
  }
  if (totalDispatchedQty > 0) {
    return 'Partially Shipped';
  }
  return 'Open';
}

export function formatGlobalOrderNumber(seq: number, prefix = 'SO'): string {
  return `${prefix}-${seq}`;
}

export function formatPartyOrderNumber(partyCode: string, seq: number): string {
  return `${partyCode.toUpperCase()}-${String(seq).padStart(2, '0')}`;
}

export function formatAgentOrderNumber(agentCode: string, seq: number): string {
  const cleanCode =
    (agentCode || 'AGT')
      .trim()
      .replace(/[^A-Za-z0-9-]/g, '')
      .toUpperCase()
      .slice(0, 24) || 'AGT';
  const safeSeq = Number.isFinite(seq) && seq >= 1 ? Math.floor(seq) : 1;
  return `${cleanCode}-${String(safeSeq).padStart(2, '0')}`;
}

export function getStatusTextClass(status: OrderStatus): string {
  switch (status) {
    case 'Closed':
      return 'text-[#4f7339]';
    case 'Ready to Close':
      return 'text-[#6f547d]';
    case 'Partially Shipped':
      return 'text-[#506c80]';
    case 'Open':
      return 'text-[#506c80]';
    case 'Draft':
      return 'text-[#A51931]';
    case 'Cancelled':
      return 'text-rose-700';
    default:
      return 'text-[#506c80]';
  }
}

export function buildWaitingItemGroups(
  orders: SalesOrder[],
  catalogItems?: CatalogItem[]
): WaitingItemGroup[] {
  const map = new Map<string, WaitingItemGroup>();

  // Build fast catalog lookup maps to resolve each item's Category / Group and Bale Sizes
  const catById = new Map<string, string>();
  const catBySku = new Map<string, string>();
  const catByName = new Map<string, string>();
  const itemById = new Map<string, CatalogItem>();
  const itemBySku = new Map<string, CatalogItem>();
  const itemByName = new Map<string, CatalogItem>();
  if (catalogItems && catalogItems.length > 0) {
    for (const it of catalogItems) {
      if (it.id) itemById.set(it.id, it);
      if (it.itemCode) itemBySku.set(it.itemCode.trim().toLowerCase(), it);
      if (it.sku) itemBySku.set(it.sku.trim().toLowerCase(), it);
      if (it.name) itemByName.set(it.name.trim().toLowerCase(), it);
      if (it.displayName) itemByName.set(it.displayName.trim().toLowerCase(), it);

      const resolvedCat = (it.group || it.category || '').trim();
      if (!resolvedCat) continue;
      if (it.id) catById.set(it.id, resolvedCat);
      if (it.itemCode) catBySku.set(it.itemCode.trim().toLowerCase(), resolvedCat);
      if (it.sku) catBySku.set(it.sku.trim().toLowerCase(), resolvedCat);
      if (it.name) catByName.set(it.name.trim().toLowerCase(), resolvedCat);
      if (it.displayName) catByName.set(it.displayName.trim().toLowerCase(), resolvedCat);
    }
  }

  const resolveCatalogItem = (line: OrderLineItem): CatalogItem | undefined => {
    if (line.itemId && itemById.has(line.itemId)) return itemById.get(line.itemId);
    const skuKey = (line.sku || '').trim().toLowerCase();
    if (skuKey && itemBySku.has(skuKey)) return itemBySku.get(skuKey);
    const nameKey = (line.itemName || '').trim().toLowerCase();
    if (nameKey && itemByName.has(nameKey)) return itemByName.get(nameKey);
    return undefined;
  };

  const resolveLineCategory = (line: OrderLineItem): string => {
    if (line.itemId && catById.has(line.itemId)) return catById.get(line.itemId)!;
    const skuKey = (line.sku || '').trim().toLowerCase();
    if (skuKey && catBySku.has(skuKey)) return catBySku.get(skuKey)!;
    const nameKey = (line.itemName || '').trim().toLowerCase();
    if (nameKey && catByName.has(nameKey)) return catByName.get(nameKey)!;
    return '';
  };

  const activeOrders = [...orders]
    .filter((o) => o.status !== 'Draft' && o.status !== 'Closed' && o.status !== 'Cancelled')
    .sort((a, b) => a.orderDate.localeCompare(b.orderDate));

  for (const order of activeOrders) {
    if (order.toleranceClosed) continue;
    order.lineItems.forEach((line, lineIndex) => {
      if (line.toleranceSettled) return;
      const pendingQty = getLinePendingQty(line, order.toleranceClosed);
      if (pendingQty <= 0) return;

      const matchedCatalog = resolveCatalogItem(line);
      const unitLower = (line.unit || '').trim().toLowerCase();
      const isAltBales =
        (line.altUnit || '').trim().toLowerCase().startsWith('bale') &&
        Number(line.altQty || 0) > 0;
      const modeBaleSize =
        Number(line.baleSize || 0) > 0
          ? Number(line.baleSize)
          : getItemBaleSizeForMode(matchedCatalog, order.transportMode);

      let pendingBales = 0;
      if (unitLower.startsWith('bale')) {
        pendingBales = pendingQty;
      } else if (isAltBales && line.orderedQty > 0) {
        pendingBales = (Number(line.altQty) * pendingQty) / line.orderedQty;
      } else if (modeBaleSize > 0) {
        pendingBales = pendingQty / modeBaleSize;
      } else if (matchedCatalog) {
        const fallbackSize =
          Number(matchedCatalog.baleSizeMedium || 0) ||
          Number(matchedCatalog.baleSizeLarge || 0) ||
          Number(matchedCatalog.baleSizeSmall || 0);
        if (fallbackSize > 0) {
          pendingBales = pendingQty / fallbackSize;
        }
      }
      pendingBales = Math.round(pendingBales * 100) / 100;

      const catalogCode = (matchedCatalog?.itemCode || matchedCatalog?.sku || '').trim();
      const rawSku = (catalogCode || line.sku || '').trim();
      const isGenericSku =
        !rawSku ||
        rawSku.toUpperCase() === 'ITM' ||
        rawSku.toUpperCase() === 'ITEM' ||
        rawSku.toUpperCase() === 'SKU';
      const key = matchedCatalog?.id
        ? `item:${matchedCatalog.id}`
        : !isGenericSku
        ? rawSku.toUpperCase()
        : (line.itemId && line.itemId.trim()) || line.itemName.trim().toLowerCase();
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          itemId: matchedCatalog?.id || line.itemId,
          sku: !isGenericSku ? rawSku : '',
          itemName: matchedCatalog?.displayName || matchedCatalog?.name || line.itemName,
          category: resolveLineCategory(line),
          unit: line.unit || matchedCatalog?.unit || 'Mtr',
          totalOrderedQty: 0,
          totalDispatchedQty: 0,
          totalPendingQty: 0,
          totalPendingBales: 0,
          completionPct: 0,
          partyCount: 0,
          entries: [],
        };
        map.set(key, group);
      } else if (!group.category) {
        const foundCat = resolveLineCategory(line);
        if (foundCat) group.category = foundCat;
      }

      group.totalOrderedQty += line.orderedQty;
      group.totalDispatchedQty += line.dispatchedQty;
      group.totalPendingQty += pendingQty;
      group.totalPendingBales =
        Math.round(((group.totalPendingBales || 0) + pendingBales) * 100) / 100;
      group.entries.push({
        orderId: order.id,
        globalOrderNumber: order.globalOrderNumber,
        partyOrderNumber: order.partyOrderNumber,
        partyId: order.partyId,
        partyName: order.partyName,
        partyCode: order.partyCode,
        orderDate: order.orderDate,
        dueDate: order.dueDate,
        priority: order.priority,
        lineIndex,
        shade: line.shade || 'Standard',
        orderedQty: line.orderedQty,
        dispatchedQty: line.dispatchedQty,
        pendingQty,
        pendingBales,
        unit: line.unit || 'Mtr',
        rate: Math.max(0, Number(line.rate) || 0),
      });
    });
  }

  return Array.from(map.values())
    .map((group) => {
      const uniqueParties = new Set(group.entries.map((e) => e.partyId));
      const completionPct =
        group.totalOrderedQty > 0
          ? Math.round((group.totalDispatchedQty / group.totalOrderedQty) * 100)
          : 0;
      return {
        ...group,
        partyCount: uniqueParties.size,
        completionPct,
      };
    })
    .sort((a, b) => b.totalPendingQty - a.totalPendingQty);
}

export function sortWaitingQueueEntries(
  entries: WaitingQueueEntry[],
  strategy: AutoAllocationStrategy = 'auto_fifo'
): WaitingQueueEntry[] {
  const fifoCompare = (a: WaitingQueueEntry, b: WaitingQueueEntry): number => {
    const dateCmp = (a.orderDate || '').localeCompare(b.orderDate || '');
    if (dateCmp !== 0) return dateCmp;
    const numCmp = (a.globalOrderNumber || a.orderId).localeCompare(
      b.globalOrderNumber || b.orderId
    );
    if (numCmp !== 0) return numCmp;
    return a.lineIndex - b.lineIndex;
  };

  return [...entries].sort((a, b) => {
    if (strategy === 'auto_edd') {
      const aDue = (a.dueDate || '').trim() || '9999-99-99';
      const bDue = (b.dueDate || '').trim() || '9999-99-99';
      const dueCmp = aDue.localeCompare(bDue);
      if (dueCmp !== 0) return dueCmp;
      return fifoCompare(a, b);
    }
    if (strategy === 'auto_priority') {
      const prioCmp =
        getOrderPriorityRank(a.priority) - getOrderPriorityRank(b.priority);
      if (prioCmp !== 0) return prioCmp;
      return fifoCompare(a, b);
    }
    if (strategy === 'auto_highest_rate') {
      const rateDiff = (Number(b.rate) || 0) - (Number(a.rate) || 0);
      if (Math.abs(rateDiff) > 0.0001) return rateDiff;
      return fifoCompare(a, b);
    }
    return fifoCompare(a, b);
  });
}

// =========================================================================
// Unified Masters Directory Types & Helpers
// =========================================================================
export const MASTER_CATEGORIES = [
  'Client',
  'Manager',
  'Supervisor',
  'Employee',
  'Staff',
  'Transport',
  'Warper',
  'Loom Operator',
  'Carrier',
  'Other',
] as const;

export type MasterCategory = (typeof MASTER_CATEGORIES)[number];

export const MASTER_RECORD_STATUSES = ['Active', 'Inactive', 'On Hold'] as const;
export type MasterRecordStatus = (typeof MASTER_RECORD_STATUSES)[number];

export interface MasterRecord {
  id: string;
  category: MasterCategory;
  code: string;
  name: string;
  username?: string;
  contactPerson: string;
  phone: string;
  email: string;
  department: string;
  designation: string;
  shiftOrRoute: string;
  city: string;
  gstOrIdNumber: string;
  status: MasterRecordStatus;
  notes: string;
  portalEnabled?: boolean;
  portalEmail?: string;
  portalRole?: UserRole;
  linkedPartyId?: string;
  attendancePinSet?: boolean;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateMasterRecordInput {
  category: MasterCategory;
  code: string;
  name: string;
  username?: string;
  contactPerson: string;
  phone: string;
  email: string;
  department: string;
  designation: string;
  shiftOrRoute: string;
  city: string;
  gstOrIdNumber: string;
  status: MasterRecordStatus;
  notes: string;
  portalEnabled?: boolean;
  portalEmail?: string;
  portalRole?: UserRole;
  linkedPartyId?: string;
  attendancePin?: string;
  clearAttendancePin?: boolean;
}

export const MASTER_CATEGORY_PREFIX: Record<MasterCategory, string> = {
  Client: 'CLI',
  Manager: 'MGR',
  Supervisor: 'SUP',
  Employee: 'EMP',
  Staff: 'STF',
  Transport: 'TRN',
  Warper: 'WRP',
  'Loom Operator': 'LOM',
  Carrier: 'CAR',
  Other: 'OTH',
};

export interface MasterCategoryFieldMeta {
  singular: string;
  plural: string;
  description: string;
  nameLabel: string;
  namePlaceholder: string;
  contactLabel: string;
  contactPlaceholder: string;
  departmentLabel: string;
  departmentPlaceholder: string;
  designationLabel: string;
  designationPlaceholder: string;
  shiftOrRouteLabel: string;
  shiftOrRoutePlaceholder: string;
  idLabel: string;
  idPlaceholder: string;
}

export const MASTER_CATEGORY_META: Record<MasterCategory, MasterCategoryFieldMeta> = {
  Client: {
    singular: 'Client Contact',
    plural: 'Clients',
    description: 'Client contacts, buying agents, merchandisers, and trade brokers linked to buyer firms with optional Gmail Client Portal access.',
    nameLabel: 'Client / Agent Name',
    namePlaceholder: 'e.g. Vikram Mehta',
    contactLabel: 'Linked Party / Firm',
    contactPlaceholder: 'e.g. Raymond Lifestyle Ltd',
    departmentLabel: 'Division / Category',
    departmentPlaceholder: 'e.g. Buying Agent / Wholesale',
    designationLabel: 'Role / Title',
    designationPlaceholder: 'e.g. Senior Buyer',
    shiftOrRouteLabel: 'Region / Territory',
    shiftOrRoutePlaceholder: 'e.g. Mumbai / West Zone',
    idLabel: 'GSTIN / Trade ID',
    idPlaceholder: 'e.g. 27AAACR5055K1Z2',
  },
  Manager: {
    singular: 'Manager',
    plural: 'Managers',
    description: 'Production, dispatch, sales, and mill unit managers with Admin or Operations Portal access.',
    nameLabel: 'Manager Full Name',
    namePlaceholder: 'e.g. Vikram Singh Thakur',
    contactLabel: 'Reporting To / Alt Contact',
    contactPlaceholder: 'e.g. Managing Director',
    departmentLabel: 'Unit / Department',
    departmentPlaceholder: 'e.g. Mill Operations / Sales & Dispatch',
    designationLabel: 'Designation / Authority',
    designationPlaceholder: 'e.g. General Manager / Plant Manager',
    shiftOrRouteLabel: 'Branch / Shift',
    shiftOrRoutePlaceholder: 'e.g. Main Mill · General Shift',
    idLabel: 'Employee / PAN ID',
    idPlaceholder: 'e.g. MGR-01',
  },
  Supervisor: {
    singular: 'Supervisor',
    plural: 'Supervisors',
    description: 'Mill floor, weaving shed, packing, and godown dispatch supervisors (auto-suggested in Bale Movement).',
    nameLabel: 'Supervisor Full Name',
    namePlaceholder: 'e.g. Mahesh Thakur',
    contactLabel: 'Reporting Manager / Alt Contact',
    contactPlaceholder: 'e.g. Mill In-charge',
    departmentLabel: 'Floor / Department',
    departmentPlaceholder: 'e.g. Dispatch & Godown / Weaving Shed A',
    designationLabel: 'Responsibility',
    designationPlaceholder: 'e.g. Senior Godown Supervisor',
    shiftOrRouteLabel: 'Shift Timing',
    shiftOrRoutePlaceholder: 'e.g. Day Shift (8 AM – 8 PM)',
    idLabel: 'Employee / Aadhaar ID',
    idPlaceholder: 'e.g. EMP-SUP-04',
  },
  Employee: {
    singular: 'Employee',
    plural: 'Employees',
    description: 'General mill workers, helpers, folders, checkers, and permanent workforce register.',
    nameLabel: 'Employee Full Name',
    namePlaceholder: 'e.g. Santosh Yadav',
    contactLabel: 'Emergency / Guardian Contact',
    contactPlaceholder: 'e.g. Father / Family contact',
    departmentLabel: 'Department / Section',
    departmentPlaceholder: 'e.g. Folding & Checking / Yarn Store',
    designationLabel: 'Designation',
    designationPlaceholder: 'e.g. Quality Checker / Helper',
    shiftOrRouteLabel: 'Shift',
    shiftOrRoutePlaceholder: 'e.g. General Shift',
    idLabel: 'Aadhaar / PF / ID No.',
    idPlaceholder: 'e.g. ID-4421',
  },
  Staff: {
    singular: 'Staff Member',
    plural: 'Staff',
    description: 'Office, accounts, billing, order desk, and logistics coordination staff directory.',
    nameLabel: 'Staff Full Name',
    namePlaceholder: 'e.g. Priya Deshmukh',
    contactLabel: 'Reporting To',
    contactPlaceholder: 'e.g. Accounts Head',
    departmentLabel: 'Department',
    departmentPlaceholder: 'e.g. Accounts & GST Billing',
    designationLabel: 'Designation',
    designationPlaceholder: 'e.g. Billing Executive',
    shiftOrRouteLabel: 'Office Location / Shift',
    shiftOrRoutePlaceholder: 'e.g. Main Office · 10 AM – 7 PM',
    idLabel: 'Staff ID / PAN',
    idPlaceholder: 'e.g. STF-102',
  },
  Transport: {
    singular: 'Transport',
    plural: 'Transports',
    description: 'Freight & parcel transport companies (automatically populates Transport dropdowns in Orders, Packing Slips & Bale Movement).',
    nameLabel: 'Transport Company Name',
    namePlaceholder: 'e.g. VRL Logistics Ltd',
    contactLabel: 'Booking Clerk / Contact Person',
    contactPlaceholder: 'e.g. Anil Sharma (Booking Desk)',
    departmentLabel: 'Booking Hub / Godown',
    departmentPlaceholder: 'e.g. Bhiwandi Hub / Ring Road',
    designationLabel: 'Service Type',
    designationPlaceholder: 'e.g. Part Load / Full Truck / Parcel',
    shiftOrRouteLabel: 'Major Routes / Destinations',
    shiftOrRoutePlaceholder: 'e.g. Mumbai, Surat, Ahmedabad, Delhi',
    idLabel: 'Transport GSTIN',
    idPlaceholder: 'e.g. 29AABCV1234F1Z5',
  },
  Warper: {
    singular: 'Warper',
    plural: 'Warpers',
    description: 'Sectional and beam warping operators managing yarn beam preparation before weaving.',
    nameLabel: 'Warper Full Name',
    namePlaceholder: 'e.g. Dinesh Patel',
    contactLabel: 'Contractor / Group Lead',
    contactPlaceholder: 'e.g. Direct Mill Payroll',
    departmentLabel: 'Warping Section / Shed',
    departmentPlaceholder: 'e.g. Warping Unit 1',
    designationLabel: 'Machine / Beam Assignment',
    designationPlaceholder: 'e.g. Sectional Warper #2',
    shiftOrRouteLabel: 'Shift / Wage Basis',
    shiftOrRoutePlaceholder: 'e.g. Day Shift · Per Beam',
    idLabel: 'Worker ID / Aadhaar',
    idPlaceholder: 'e.g. WRP-08',
  },
  'Loom Operator': {
    singular: 'Loom Operator',
    plural: 'Loom Operators',
    description: 'Handloom, powerloom, and jacquard weavers with assigned loom numbers and shed shifts.',
    nameLabel: 'Loom Operator / Weaver Name',
    namePlaceholder: 'e.g. Rameshwar Verma',
    contactLabel: 'Master / Shed Supervisor',
    contactPlaceholder: 'e.g. Shed A Master',
    departmentLabel: 'Weaving Shed / Unit',
    departmentPlaceholder: 'e.g. Shed B · Rapier / Handloom',
    designationLabel: 'Assigned Loom No(s).',
    designationPlaceholder: 'e.g. Loom #11, #12',
    shiftOrRouteLabel: 'Shift / Specialization',
    shiftOrRoutePlaceholder: 'e.g. Day Shift · Cambric / Jacquard',
    idLabel: 'Weaver ID / Aadhaar',
    idPlaceholder: 'e.g. LOM-21',
  },
  Carrier: {
    singular: 'Carrier',
    plural: 'Carriers',
    description: 'Local tempo, auto, and hand-cart carriers moving packed bales to transport godowns (auto-suggested in Bale Movement).',
    nameLabel: 'Carrier / Tempo / Driver Name',
    namePlaceholder: 'e.g. MH-04-DK-4821 (Ramesh Tempo)',
    contactLabel: 'Driver / Owner Name',
    contactPlaceholder: 'e.g. Ramesh Kumar',
    departmentLabel: 'Vehicle Type',
    departmentPlaceholder: 'e.g. Tata Ace / 3-Wheeler / Hand-Cart',
    designationLabel: 'Vehicle Reg. No.',
    designationPlaceholder: 'e.g. MH-04-DK-4821',
    shiftOrRouteLabel: 'Service Route / Area',
    shiftOrRoutePlaceholder: 'e.g. Mill to Bhiwandi Transport Nagar',
    idLabel: 'License / RC No.',
    idPlaceholder: 'e.g. DL-04-2021-8891',
  },
  Other: {
    singular: 'Master Entry',
    plural: 'Other Masters',
    description: 'Yarn suppliers, folding/packing contractors, loom mechanics, brokers, and other mill partners.',
    nameLabel: 'Entity / Person Name',
    namePlaceholder: 'e.g. Shree Balaji Yarn Traders',
    contactLabel: 'Contact Person',
    contactPlaceholder: 'e.g. Suresh Agarwal',
    departmentLabel: 'Custom Master Type',
    departmentPlaceholder: 'e.g. Yarn Supplier / Broker / Mechanic',
    designationLabel: 'Specialty / Role',
    designationPlaceholder: 'e.g. 60s Combed Cotton Yarn',
    shiftOrRouteLabel: 'Terms / Schedule',
    shiftOrRoutePlaceholder: 'e.g. Weekly Supply / Net 15 Days',
    idLabel: 'GSTIN / ID No.',
    idPlaceholder: 'e.g. 27AABCS1429B1Z1',
  },
};

export function getDefaultPortalRoleForMasterCategory(
  category: MasterCategory,
  canAssignAdmin: boolean
): UserRole {
  if (category === 'Client') return 'client';
  if (category === 'Manager') return canAssignAdmin ? 'admin' : 'data_operator';
  return 'data_operator';
}

export function generateNextMasterCode(
  category: MasterCategory,
  existingRecords: MasterRecord[]
): string {
  const prefix = MASTER_CATEGORY_PREFIX[category];
  let maxNum = 0;
  const rx = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  for (const rec of existingRecords) {
    if (rec.category !== category) continue;
    const m = (rec.code || '').trim().match(rx);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(2, '0')}`;
}

export function getMasterStatusDotClass(status: MasterRecordStatus): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-500';
    case 'On Hold':
      return 'bg-amber-500';
    case 'Inactive':
      return 'bg-slate-400';
    default:
      return 'bg-emerald-500';
  }
}

export function getMasterStatusTextClass(status: MasterRecordStatus): string {
  switch (status) {
    case 'Active':
      return 'text-emerald-700';
    case 'On Hold':
      return 'text-amber-700';
    case 'Inactive':
      return 'text-slate-500';
    default:
      return 'text-emerald-700';
  }
}

// =========================================================================
// Vendors & Finished Goods Purchase (Godowns G1 & G2)
// =========================================================================

export const GODOWNS = ['G1', 'G2'] as const;
export type GodownCode = (typeof GODOWNS)[number];

export const GODOWN_LABELS: Record<GodownCode, string> = {
  G1: 'Godown G1',
  G2: 'Godown G2',
};

export type PurchaseStatus = 'Draft' | 'Finalised';

export interface Vendor {
  id: string;
  code: string;
  name: string;
  username?: string;
  marketOrCity: string;
  gstin: string;
  contactName: string;
  phone: string;
  portalGmail: string;
  portalEnabled: boolean;
  status: MasterRecordStatus;
  notes: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateVendorInput {
  code: string;
  name: string;
  username?: string;
  marketOrCity: string;
  gstin: string;
  contactName: string;
  phone: string;
  portalGmail: string;
  portalEnabled: boolean;
  status: MasterRecordStatus;
  notes: string;
}

export interface PurchaseLineItem {
  sr: number;
  quality: string;
  subQuality?: string;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
}

export interface PurchaseEntry {
  id: string;
  entryNumber: string;
  purchaseDate: string;
  godown: GodownCode;
  vendorId: string;
  vendorName: string;
  vendorCode: string;
  vendorPortalGmail: string;
  portalEnabled: boolean;
  chalanNumber: string;
  invoiceNumber: string;
  items: PurchaseLineItem[];
  totalQuantity: number;
  totalAmount: number;
  status: PurchaseStatus;
  goodsReceivedBy: string;
  finalisedAt: string;
  finalisedBy: string;
  remarks: string;
  attachments: TicketAttachment[];
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreatePurchaseEntryInput {
  purchaseDate: string;
  godown: GodownCode;
  vendor: Vendor;
  chalanNumber: string;
  invoiceNumber: string;
  items: PurchaseLineItem[];
  status: PurchaseStatus;
  goodsReceivedBy: string;
  remarks: string;
  attachments: TicketAttachment[];
  purchaseOrderId?: string;
  purchaseOrderNumber?: string;
}

export const PURCHASE_ORDER_STATUSES = [
  'Draft',
  'Issued',
  'Partially Received',
  'Completed',
  'Cancelled',
] as const;

export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  poDate: string;
  expectedDeliveryDate: string;
  godown: GodownCode;
  vendorId: string;
  vendorName: string;
  vendorCode: string;
  vendorPortalGmail: string;
  portalEnabled: boolean;
  salesOrderId: string;
  salesOrderNumber: string;
  salesOrderPartyName: string;
  items: PurchaseLineItem[];
  totalQuantity: number;
  subtotal?: number;
  transportCharges?: number;
  roundOff?: number;
  totalAmount: number;
  status: PurchaseOrderStatus;
  paymentTerms: string;
  remarks: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreatePurchaseOrderInput {
  poDate: string;
  expectedDeliveryDate: string;
  godown: GodownCode;
  vendor: Vendor;
  salesOrder?: SalesOrder | null;
  items: PurchaseLineItem[];
  transportCharges?: number;
  roundOff?: number;
  status: PurchaseOrderStatus;
  paymentTerms: string;
  remarks: string;
}

export function generateNextVendorCode(existingVendors: Vendor[]): string {
  let maxNum = 0;
  const rx = /^VND-(\d+)$/i;
  for (const v of existingVendors) {
    const m = (v.code || '').trim().match(rx);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `VND-${String(maxNum + 1).padStart(2, '0')}`;
}

export function formatPurchaseEntryNumber(seq: number, prefix = 'PUR'): string {
  const cleanPrefix = (prefix || 'PUR').trim().toUpperCase().slice(0, 8) || 'PUR';
  return `${cleanPrefix}-${Math.max(1001, seq)}`;
}

export function formatPurchaseOrderNumber(seq: number, prefix = 'PO'): string {
  const cleanPrefix = (prefix || 'PO').trim().toUpperCase().slice(0, 8) || 'PO';
  return `${cleanPrefix}-${Math.max(1001, seq)}`;
}

export function computePurchaseMetrics(
  items: PurchaseLineItem[],
  charges?: { transportCharges?: number; roundOff?: number }
): {
  items: PurchaseLineItem[];
  totalQuantity: number;
  subtotal: number;
  transportCharges: number;
  roundOff: number;
  preRoundTotal: number;
  totalAmount: number;
} {
  let totalQuantity = 0;
  let subtotalRaw = 0;
  const normalized: PurchaseLineItem[] = items.map((row, idx) => {
    const quantity = Math.max(0, Number(row.quantity) || 0);
    const rate = Math.max(0, Number(row.rate) || 0);
    const amount = Math.round(quantity * rate * 100) / 100;
    const safeSubQuality = (row.subQuality || '').trim().slice(0, 80);
    totalQuantity += quantity;
    subtotalRaw += amount;
    const line: PurchaseLineItem = {
      sr: idx + 1,
      quality: (row.quality || '').trim().slice(0, 120),
      description: (row.description || '').trim().slice(0, 200),
      quantity,
      unit: (row.unit || 'Mtr').trim().slice(0, 20) || 'Mtr',
      rate,
      amount,
    };
    if (safeSubQuality) {
      line.subQuality = safeSubQuality;
    }
    return line;
  });

  const subtotal = Math.round(subtotalRaw * 100) / 100;
  const rawTransport = Number(charges?.transportCharges);
  const transportCharges =
    Number.isFinite(rawTransport) && rawTransport > 0
      ? Math.round(rawTransport * 100) / 100
      : 0;
  const rawRoundOff = Number(charges?.roundOff);
  const roundOff = Number.isFinite(rawRoundOff)
    ? Math.max(-100000, Math.min(100000, Math.round(rawRoundOff * 100) / 100))
    : 0;
  const preRoundTotal = Math.round((subtotal + transportCharges) * 100) / 100;
  const totalAmount = Math.max(
    0,
    Math.round((preRoundTotal + roundOff) * 100) / 100
  );

  return {
    items: normalized,
    totalQuantity: Math.round(totalQuantity * 100) / 100,
    subtotal,
    transportCharges,
    roundOff,
    preRoundTotal,
    totalAmount,
  };
}

export function getPurchaseStatusTextClass(status: PurchaseStatus): string {
  return status === 'Finalised' ? 'text-emerald-700' : 'text-amber-700';
}

export function getPurchaseStatusDotClass(status: PurchaseStatus): string {
  return status === 'Finalised' ? 'bg-emerald-500' : 'bg-amber-500';
}

export function getPurchaseOrderStatusTextClass(status: PurchaseOrderStatus): string {
  switch (status) {
    case 'Issued':
      return 'text-[#C8102E]';
    case 'Partially Received':
      return 'text-amber-700';
    case 'Completed':
      return 'text-emerald-700';
    case 'Cancelled':
      return 'text-rose-700';
    case 'Draft':
    default:
      return 'text-[#44537A]';
  }
}

export function getPurchaseOrderStatusDotClass(status: PurchaseOrderStatus): string {
  switch (status) {
    case 'Issued':
      return 'bg-[#C8102E]';
    case 'Partially Received':
      return 'bg-amber-500';
    case 'Completed':
      return 'bg-emerald-500';
    case 'Cancelled':
      return 'bg-rose-500';
    case 'Draft':
    default:
      return 'bg-slate-400';
  }
}

export function getPurchaseLineReceiptKey(
  quality: string,
  subQuality?: string | null
): string {
  const q = (quality || '').trim().toLowerCase();
  const sub = (subQuality || '').trim().toLowerCase();
  return sub ? `${q}::${sub}` : q;
}

export interface PurchaseOrderReceiptSummary {
  linkedPurchases: PurchaseEntry[];
  receivedQty: number;
  remainingQty: number;
  receivedPercent: number;
  receivedByQuality: Record<string, number>;
  receivedByQualitySub: Record<string, number>;
}

export function computePurchaseOrderReceiptSummary(
  po: PurchaseOrder,
  purchases: PurchaseEntry[]
): PurchaseOrderReceiptSummary {
  const linkedPurchases = purchases.filter((p) => p.purchaseOrderId === po.id);
  let receivedQty = 0;
  const receivedByQuality: Record<string, number> = {};
  const receivedByQualitySub: Record<string, number> = {};

  for (const p of linkedPurchases) {
    receivedQty += Number(p.totalQuantity) || 0;
    for (const item of p.items || []) {
      const key = (item.quality || '').trim().toLowerCase();
      if (!key) continue;
      const qty = Number(item.quantity) || 0;
      receivedByQuality[key] = (receivedByQuality[key] || 0) + qty;
      const subKey = getPurchaseLineReceiptKey(item.quality, item.subQuality);
      receivedByQualitySub[subKey] = (receivedByQualitySub[subKey] || 0) + qty;
    }
  }

  const orderedQty = Number(po.totalQuantity) || 0;
  const remainingQty = Math.max(0, Math.round((orderedQty - receivedQty) * 100) / 100);
  const receivedPercent =
    orderedQty > 0 ? Math.min(100, Math.round((receivedQty / orderedQty) * 100)) : 0;

  return {
    linkedPurchases,
    receivedQty: Math.round(receivedQty * 100) / 100,
    remainingQty,
    receivedPercent,
    receivedByQuality,
    receivedByQualitySub,
  };
}

// =========================================================================
// Loom Management Module (7 Customizable Manufacturing Units) Types & Helpers
// =========================================================================

export const MANUFACTURING_UNITS = [
  'Unit 1',
  'Unit 2',
  'Unit 3',
  'Unit 4',
  'Unit 5',
  'Unit 6',
  'Unit 7',
] as const;

export type ManufacturingUnit = (typeof MANUFACTURING_UNITS)[number];

export const MANUFACTURING_UNIT_SLOT_IDS = [
  'unit_1',
  'unit_2',
  'unit_3',
  'unit_4',
  'unit_5',
  'unit_6',
  'unit_7',
] as const;

export type ManufacturingUnitSlotId = (typeof MANUFACTURING_UNIT_SLOT_IDS)[number];

export interface ManufacturingUnitConfig {
  id: ManufacturingUnitSlotId;
  unitKey: ManufacturingUnit;
  unitCode: string;
  plantName: string;
  isActive?: boolean;
  supervisorName: string;
  location: string;
  notes: string;
  updatedByUid?: string;
  updatedAt?: unknown;
}

export interface UpsertManufacturingUnitInput {
  id: ManufacturingUnitSlotId;
  unitKey: ManufacturingUnit;
  unitCode: string;
  plantName: string;
  isActive: boolean;
  supervisorName: string;
  location: string;
  notes: string;
}

export function isManufacturingUnitActive(unit?: ManufacturingUnitConfig | null): boolean {
  if (!unit) return true;
  return unit.isActive !== false;
}

export function unitKeyToSlotId(unitKey: ManufacturingUnit): ManufacturingUnitSlotId {
  const idx = MANUFACTURING_UNITS.indexOf(unitKey);
  return MANUFACTURING_UNIT_SLOT_IDS[idx >= 0 ? idx : 0];
}

export const DEFAULT_MANUFACTURING_UNITS: readonly ManufacturingUnitConfig[] =
  MANUFACTURING_UNITS.map((unitKey, index) => ({
    id: MANUFACTURING_UNIT_SLOT_IDS[index],
    unitKey,
    unitCode: `U${index + 1}`,
    plantName: unitKey,
    isActive: true,
    supervisorName: '',
    location: '',
    notes: '',
  }));

export function mergeManufacturingUnitConfigs(
  stored: ManufacturingUnitConfig[]
): ManufacturingUnitConfig[] {
  const byKey = new Map<ManufacturingUnit, ManufacturingUnitConfig>();
  for (const cfg of stored) {
    byKey.set(cfg.unitKey, cfg);
  }
  return DEFAULT_MANUFACTURING_UNITS.map((def) => {
    const custom = byKey.get(def.unitKey);
    if (!custom) return def;
    return {
      ...def,
      ...custom,
      isActive: custom.isActive !== false,
      unitCode: custom.unitCode?.trim() || def.unitCode,
      plantName: custom.plantName?.trim() || def.plantName,
    };
  });
}

export const LOOM_STATUSES = [
  'Running',
  'Beam Change',
  'Maintenance',
  'Idle',
] as const;

export type LoomStatus = (typeof LOOM_STATUSES)[number];

export const PRODUCTION_SHIFTS = ['Day Shift', 'Night Shift'] as const;
export type ProductionShift = (typeof PRODUCTION_SHIFTS)[number];

export const PRODUCTION_OUTPUT_UNITS = ['Mtr', 'Pcs', 'Thaan', 'Kg'] as const;
export type ProductionOutputUnit = (typeof PRODUCTION_OUTPUT_UNITS)[number];

export const CORE_LOOM_TYPES = ['Gamcha', 'Plain Tikken', 'Rapier'] as const;
export type CoreLoomType = (typeof CORE_LOOM_TYPES)[number];

export const LOOM_TYPE_SUGGESTIONS = [
  'Gamcha',
  'Plain Tikken',
  'Rapier',
] as const;

export const LOOM_ADDON_MACHINERY_PRESETS = [
  'Dobby',
  'Jacquard',
  'Drop Box',
  'Tappet',
  'Electronic Let-Off',
  'Beam Stand',
  'Weft Feeder',
  'Tuck-In Selvedge',
  'Auto Stop Motion',
  'Border Attachment',
] as const;

export const LOOM_WIDTH_INCHES_PRESETS = [
  '44"',
  '48"',
  '52"',
  '56"',
  '60"',
  '64"',
  '72"',
  '84"',
  '90"',
  '110"',
  '120"',
] as const;

export const LOOM_SIZE_SUGGESTIONS = [
  '44"',
  '48"',
  '52"',
  '56"',
  '60"',
  '64"',
  '72"',
  '84"',
  '90"',
  '110"',
  '120"',
  '150 cm',
  '190 cm',
  '220 cm',
  '280 cm',
  '340 cm',
] as const;

export const LOOM_SHIFT_SUGGESTIONS = [
  'Day & Night Shift',
  'Day Shift',
  'Night Shift',
  'Shift A (Morning)',
  'Shift B (Evening)',
  'Shift C (Night)',
] as const;

export const LOOM_SHIFT_TIMING_BY_NAME: Record<string, string> = {
  'Day & Night Shift': '08:00 AM – 08:00 PM / 08:00 PM – 08:00 AM',
  'Day Shift': '08:00 AM – 08:00 PM',
  'Night Shift': '08:00 PM – 08:00 AM',
  'Shift A (Morning)': '06:00 AM – 02:00 PM',
  'Shift B (Evening)': '02:00 PM – 10:00 PM',
  'Shift C (Night)': '10:00 PM – 06:00 AM',
};

export interface LoomBundle {
  id: string;
  unit: ManufacturingUnit;
  bundleName: string;
  dayShiftOperator: string;
  dayShiftTiming: string;
  nightShiftOperator: string;
  nightShiftTiming: string;
  supervisorName: string;
  notes: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateLoomBundleInput {
  unit: ManufacturingUnit;
  bundleName: string;
  loomIds: string[];
  dayShiftOperator: string;
  dayShiftTiming: string;
  nightShiftOperator: string;
  nightShiftTiming: string;
  supervisorName: string;
  notes: string;
  syncOperatorsToLooms?: boolean;
}

export interface LoomQualityHistoryEntry {
  quality: string;
  shade: string;
  beamNumber?: string;
  warpWeftSpec?: string;
  startedAt: string;
  endedAt: string;
  shiftName: string;
  operatorName: string;
  dayShiftOperator?: string;
  nightShiftOperator?: string;
  remarks: string;
}

export interface LoomRecord {
  id: string;
  unit: ManufacturingUnit;
  loomNumber: string;
  loomType: string;
  loomSize: string;
  loomWidthInches?: string;
  reedSpace?: string;
  addonMachinery?: string[];
  machineSerialNo?: string;
  addonMachineryNotes?: string;
  bundleId?: string;
  bundleName?: string;
  runningQuality: string;
  runningQualityShade: string;
  beamNumber: string;
  warpWeftSpec: string;
  runningSince: string;
  shiftName: string;
  shiftTiming: string;
  operatorName: string;
  dayShiftOperator: string;
  dayShiftTiming: string;
  nightShiftOperator: string;
  nightShiftTiming: string;
  supervisorName: string;
  status: LoomStatus;
  qualityHistory: LoomQualityHistoryEntry[];
  remarks: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateLoomInput {
  unit: ManufacturingUnit;
  loomNumber: string;
  loomType: string;
  loomSize: string;
  loomWidthInches?: string;
  reedSpace?: string;
  addonMachinery?: string[];
  machineSerialNo?: string;
  addonMachineryNotes?: string;
  bundleId?: string;
  bundleName?: string;
  runningQuality: string;
  runningQualityShade: string;
  beamNumber: string;
  warpWeftSpec: string;
  runningSince: string;
  dayShiftOperator: string;
  dayShiftTiming: string;
  nightShiftOperator: string;
  nightShiftTiming: string;
  supervisorName: string;
  status: LoomStatus;
  qualityHistory: LoomQualityHistoryEntry[];
  remarks: string;
}

export interface ChangeLoomQualityInput {
  newQuality: string;
  newShade: string;
  newBeamNumber: string;
  newWarpWeftSpec: string;
  changeDate: string;
  dayShiftOperator: string;
  dayShiftTiming: string;
  nightShiftOperator: string;
  nightShiftTiming: string;
  supervisorName?: string;
  outgoingRemarks: string;
  nextStatus?: LoomStatus;
}

export interface LoomProductionLog {
  id: string;
  logDate: string;
  shift: ProductionShift;
  unit: ManufacturingUnit;
  loomId: string;
  loomNumber: string;
  bundleId?: string;
  bundleName?: string;
  runningQuality: string;
  beamNumber: string;
  operatorName: string;
  supervisorName: string;
  producedQty: number;
  outputUnit: ProductionOutputUnit;
  efficiencyNote: string;
  downtimeRemarks: string;
  recordedByName: string;
  recordedByEmail: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateLoomProductionLogInput {
  logDate: string;
  shift: ProductionShift;
  loom: LoomRecord;
  runningQuality: string;
  beamNumber: string;
  operatorName: string;
  supervisorName: string;
  producedQty: number;
  outputUnit: ProductionOutputUnit;
  efficiencyNote: string;
  downtimeRemarks: string;
}

export interface BulkLoomProductionEntryInput {
  loomId: string;
  loomNumber: string;
  unit: ManufacturingUnit;
  runningQuality: string;
  beamNumber: string;
  producedQty: number;
  outputUnit: ProductionOutputUnit;
  efficiencyNote: string;
  downtimeRemarks: string;
}

export interface BulkLoomProductionLogInput {
  logDate: string;
  shift: ProductionShift;
  unit: ManufacturingUnit;
  bundleId: string;
  bundleName: string;
  operatorName: string;
  supervisorName: string;
  entries: BulkLoomProductionEntryInput[];
}

export interface ManufacturingUnitColorTheme {
  accentHex: string;
  barBgClass: string;
  softBgClass: string;
  borderClass: string;
  textClass: string;
  dotClass: string;
  label: string;
}

export const MANUFACTURING_UNIT_COLORS: Record<
  ManufacturingUnit,
  ManufacturingUnitColorTheme
> = {
  'Unit 1': {
    accentHex: '#2563EB',
    barBgClass: 'bg-blue-600',
    softBgClass: 'bg-blue-50/75',
    borderClass: 'border-blue-200',
    textClass: 'text-blue-700',
    dotClass: 'bg-blue-600',
    label: 'Cobalt',
  },
  'Unit 2': {
    accentHex: '#C8102E',
    barBgClass: 'bg-amber-600',
    softBgClass: 'bg-amber-50/75',
    borderClass: 'border-amber-200',
    textClass: 'text-amber-700',
    dotClass: 'bg-amber-600',
    label: 'Amber',
  },
  'Unit 3': {
    accentHex: '#0D9488',
    barBgClass: 'bg-teal-600',
    softBgClass: 'bg-teal-50/75',
    borderClass: 'border-teal-200',
    textClass: 'text-teal-700',
    dotClass: 'bg-teal-600',
    label: 'Teal',
  },
  'Unit 4': {
    accentHex: '#7C3AED',
    barBgClass: 'bg-violet-600',
    softBgClass: 'bg-violet-50/75',
    borderClass: 'border-violet-200',
    textClass: 'text-violet-700',
    dotClass: 'bg-violet-600',
    label: 'Violet',
  },
  'Unit 5': {
    accentHex: '#EA580C',
    barBgClass: 'bg-orange-600',
    softBgClass: 'bg-orange-50/75',
    borderClass: 'border-orange-200',
    textClass: 'text-orange-700',
    dotClass: 'bg-orange-600',
    label: 'Terracotta',
  },
  'Unit 6': {
    accentHex: '#0284C7',
    barBgClass: 'bg-sky-600',
    softBgClass: 'bg-sky-50/75',
    borderClass: 'border-sky-200',
    textClass: 'text-sky-700',
    dotClass: 'bg-sky-600',
    label: 'Sky',
  },
  'Unit 7': {
    accentHex: '#BE185D',
    barBgClass: 'bg-pink-700',
    softBgClass: 'bg-pink-50/75',
    borderClass: 'border-pink-200',
    textClass: 'text-pink-700',
    dotClass: 'bg-pink-700',
    label: 'Berry',
  },
};

export function isLoomRunning(status: LoomStatus): boolean {
  return status === 'Running';
}

export function getLoomStatusTextClass(status: LoomStatus): string {
  return status === 'Running' ? 'text-emerald-700' : 'text-red-700';
}

export function getLoomStatusDotClass(status: LoomStatus): string {
  return status === 'Running' ? 'bg-emerald-600' : 'bg-red-600';
}

// =========================================================================
// Warp & Beam Management Types & Helpers
// =========================================================================

export const WARP_BEAM_STATUSES = [
  'In Stock',
  'Loaded on Powerloom',
  'Completed',
] as const;

export type WarpBeamStatus = (typeof WARP_BEAM_STATUSES)[number];

export const WARP_LENGTH_UNITS = ['Mtr', 'Yds'] as const;
export type WarpLengthUnit = (typeof WARP_LENGTH_UNITS)[number];

export const REED_SPACE_SUGGESTIONS = [
  '48"',
  '52"',
  '56"',
  '60"',
  '64"',
  '68"',
  '72"',
  '84"',
  '190 cm',
  '220 cm',
] as const;

export const YARN_COUNT_SUGGESTIONS = [
  '20s Cotton',
  '30s Cotton',
  '40s Combed Cotton',
  '60s Combed Cotton',
  '2/60s Cotton',
  '2/80s Cotton',
  '80s Mulmul Cotton',
  '60 Lea Pure Linen',
  '150D Polyester',
  '30s Viscose',
] as const;

export interface WarpBeam {
  id: string;
  beamNumber: string;
  warpNumber: string;
  quality: string;
  beamDate: string;
  millUnit: ManufacturingUnit;
  status: WarpBeamStatus;
  quantityPairs: number;
  length: number;
  lengthUnit: WarpLengthUnit;
  grossWeight: number;
  beamPipeWeight: number;
  netWeight: number;
  reedSpace: string;
  noOfThreads: number;
  yarnCount: string;
  warperName: string;
  loomId: string;
  loomNumber: string;
  runningQuality: string;
  issuedToLoomDate: string;
  remarks: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateWarpBeamInput {
  warpNumber: string;
  quality: string;
  beamDate: string;
  millUnit: ManufacturingUnit;
  status: WarpBeamStatus;
  quantityPairs: number;
  length: number;
  lengthUnit: WarpLengthUnit;
  grossWeight: number;
  beamPipeWeight: number;
  netWeight: number;
  reedSpace: string;
  noOfThreads: number;
  yarnCount: string;
  warperName: string;
  loomId?: string;
  loomNumber?: string;
  runningQuality?: string;
  issuedToLoomDate?: string;
  syncToLoom?: boolean;
  remarks: string;
}

export interface IssueWarpBeamToLoomInput {
  millUnit: ManufacturingUnit;
  loomId: string;
  loomNumber: string;
  runningQuality: string;
  issuedToLoomDate: string;
  syncToLoom: boolean;
  remarks?: string;
}

export function formatWarpBeamNumber(seq: number, prefix = 'BM'): string {
  const cleanPrefix = (prefix || 'BM').trim().toUpperCase().slice(0, 8) || 'BM';
  return `${cleanPrefix}-${Math.max(1001, seq)}`;
}

export function getWarpBeamStatusTextClass(status: WarpBeamStatus): string {
  switch (status) {
    case 'In Stock':
      return 'text-[#C8102E]';
    case 'Loaded on Powerloom':
      return 'text-emerald-700';
    case 'Completed':
    default:
      return 'text-slate-500';
  }
}

export function getWarpBeamStatusDotClass(status: WarpBeamStatus): string {
  switch (status) {
    case 'In Stock':
      return 'bg-[#C8102E]';
    case 'Loaded on Powerloom':
      return 'bg-emerald-500';
    case 'Completed':
    default:
      return 'bg-slate-400';
  }
}

// =========================================================================
// Pricelist & Party Rate Card Types & Helpers
// =========================================================================

export const PRICELIST_STATUSES = ['Active', 'Draft', 'Inactive'] as const;
export type PricelistStatus = (typeof PRICELIST_STATUSES)[number];

export type PricelistEffectiveStatus =
  | 'Active'
  | 'Expiring Soon'
  | 'Expired'
  | 'Draft'
  | 'Inactive';

export interface PricelistItem {
  sr: number;
  itemId: string;
  quality: string;
  rate: number;
  unit: string;
  remarks: string;
}

export interface Pricelist {
  id: string;
  pricelistNumber: string;
  name: string;
  createdDate: string;
  validUntil: string;
  paymentTerms: string;
  status: PricelistStatus;
  partyIds: string[];
  partyNames: string[];
  partyPortalGmails: string[];
  items: PricelistItem[];
  remarks: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreatePricelistInput {
  name: string;
  createdDate: string;
  validUntil: string;
  paymentTerms: string;
  status: PricelistStatus;
  partyIds: string[];
  items: PricelistItem[];
  remarks: string;
}

export function formatPricelistNumber(seq: number, prefix = 'PL'): string {
  const cleanPrefix = (prefix || 'PL').trim().toUpperCase().slice(0, 8) || 'PL';
  return `${cleanPrefix}-${Math.max(1001, seq)}`;
}

export function getPricelistDaysRemaining(
  validUntil: string,
  referenceDate = new Date().toISOString().slice(0, 10)
): number | null {
  if (!validUntil || validUntil.length < 8) return null;
  const endMs = Date.parse(`${validUntil}T00:00:00Z`);
  const refMs = Date.parse(`${referenceDate}T00:00:00Z`);
  if (Number.isNaN(endMs) || Number.isNaN(refMs)) return null;
  return Math.round((endMs - refMs) / 86400000);
}

export function getPricelistEffectiveStatus(
  pricelist: Pick<Pricelist, 'status' | 'validUntil'>,
  today = new Date().toISOString().slice(0, 10)
): PricelistEffectiveStatus {
  if (pricelist.status === 'Draft') return 'Draft';
  if (pricelist.status === 'Inactive') return 'Inactive';
  const days = getPricelistDaysRemaining(pricelist.validUntil, today);
  if (days !== null && days < 0) return 'Expired';
  if (days !== null && days <= 7) return 'Expiring Soon';
  return 'Active';
}

export function getPricelistStatusTextClass(
  status: PricelistEffectiveStatus
): string {
  switch (status) {
    case 'Active':
      return 'text-emerald-700';
    case 'Expiring Soon':
      return 'text-[#C8102E]';
    case 'Expired':
      return 'text-rose-700';
    case 'Draft':
      return 'text-stone-600';
    case 'Inactive':
    default:
      return 'text-slate-500';
  }
}

export function getPricelistStatusDotClass(
  status: PricelistEffectiveStatus
): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-500';
    case 'Expiring Soon':
      return 'bg-[#C8102E]';
    case 'Expired':
      return 'bg-rose-500';
    case 'Draft':
      return 'bg-stone-400';
    case 'Inactive':
    default:
      return 'bg-slate-400';
  }
}

export function isPricelistCurrentlyActiveValid(
  pricelist: Pick<Pricelist, 'status' | 'validUntil'>,
  today = new Date().toISOString().slice(0, 10)
): boolean {
  if (pricelist.status !== 'Active') return false;
  const days = getPricelistDaysRemaining(pricelist.validUntil, today);
  return days === null || days >= 0;
}

export function getActivePricelistsForParty(
  pricelists: Pricelist[],
  partyId: string,
  defaultPricelistId?: string,
  today = new Date().toISOString().slice(0, 10)
): Pricelist[] {
  if (!partyId) return [];
  const active = pricelists.filter(
    (pl) =>
      pl.partyIds.includes(partyId) && isPricelistCurrentlyActiveValid(pl, today)
  );
  if (!defaultPricelistId) return active;
  return [...active].sort((a, b) => {
    const aPrimary = a.id === defaultPricelistId ? 0 : 1;
    const bPrimary = b.id === defaultPricelistId ? 0 : 1;
    return aPrimary - bPrimary;
  });
}

// =========================================================================
// Duty Assignment & Personnel Role Tagging Types & Helpers
// =========================================================================

export const DUTY_ROLE_TAGS = [
  'Supervisor',
  'Admin',
  'Employee',
  'Transporter',
] as const;

export type DutyRoleTag = (typeof DUTY_ROLE_TAGS)[number];

export interface DutyRoleTagTheme {
  accentHex: string;
  barBgClass: string;
  softBgClass: string;
  borderClass: string;
  textClass: string;
  dotClass: string;
  shortCode: string;
  description: string;
}

export const DUTY_ROLE_TAG_META: Record<DutyRoleTag, DutyRoleTagTheme> = {
  Supervisor: {
    accentHex: '#2563EB',
    barBgClass: 'bg-blue-600',
    softBgClass: 'bg-blue-50/75',
    borderClass: 'border-blue-200',
    textClass: 'text-blue-700',
    dotClass: 'bg-blue-600',
    shortCode: 'SUP',
    description: 'Shift oversight, loom floor checks, bale & dispatch sign-off',
  },
  Admin: {
    accentHex: '#C8102E',
    barBgClass: 'bg-[#C8102E]',
    softBgClass: 'bg-amber-50/80',
    borderClass: 'border-amber-200',
    textClass: 'text-[#C8102E]',
    dotClass: 'bg-[#C8102E]',
    shortCode: 'ADM',
    description: 'Approvals, GST invoicing, pricing, vendor & party coordination',
  },
  Employee: {
    accentHex: '#0D9488',
    barBgClass: 'bg-teal-600',
    softBgClass: 'bg-teal-50/75',
    borderClass: 'border-teal-200',
    textClass: 'text-teal-700',
    dotClass: 'bg-teal-600',
    shortCode: 'EMP',
    description: 'Loom operation, warping, folding, packing & godown floor tasks',
  },
  Transporter: {
    accentHex: '#7C3AED',
    barBgClass: 'bg-violet-600',
    softBgClass: 'bg-violet-50/75',
    borderClass: 'border-violet-200',
    textClass: 'text-violet-700',
    dotClass: 'bg-violet-600',
    shortCode: 'TRP',
    description: 'Bale loading, carrier pickup, LR/bilty booking & party delivery',
  },
};

export const DUTY_CATEGORIES = [
  'Sales & Dispatch',
  'Production & Looms',
  'Warp & Beam',
  'Transport & Loading',
  'Godown & Purchase',
  'Quality & Inspection',
  'Admin & Accounts',
  'General Mill Duty',
] as const;

export type DutyCategory = (typeof DUTY_CATEGORIES)[number];

export const DUTY_SHIFTS = [
  'Day Shift',
  'Night Shift',
  'General / Full Day',
] as const;

export type DutyShift = (typeof DUTY_SHIFTS)[number];

export const DUTY_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'] as const;
export type DutyPriority = (typeof DUTY_PRIORITIES)[number];

export const DUTY_STATUSES = [
  'Assigned',
  'In Progress',
  'Completed',
  'On Hold',
  'Cancelled',
] as const;

export type DutyStatus = (typeof DUTY_STATUSES)[number];

export const DUTY_LINKED_MODULES = [
  'None',
  'Sales Order',
  'Packing Slip',
  'Bale Movement',
  'Loom',
  'Warp Beam',
  'Purchase',
] as const;

export type DutyLinkedModule = (typeof DUTY_LINKED_MODULES)[number];

export interface DutyTaggedAssignee {
  id: string;
  name: string;
  roleTag: DutyRoleTag;
  sourceType: 'master' | 'staff' | 'manual';
  sourceId?: string;
  email?: string;
  phone?: string;
  note?: string;
}

export interface DutyAssignment {
  id: string;
  dutyNumber: string;
  title: string;
  dutyCategory: DutyCategory;
  dutyDate: string;
  dueDate: string;
  shift: DutyShift;
  priority: DutyPriority;
  status: DutyStatus;
  locationOrUnit: string;
  linkedModule: DutyLinkedModule;
  linkedRefId: string;
  linkedRefNumber: string;
  taggedAssignees: DutyTaggedAssignee[];
  taggedRoleTags: DutyRoleTag[];
  taggedEmails: string[];
  instructions: string;
  completionNotes: string;
  assignedByName: string;
  assignedByEmail: string;
  assignedByRole: UserRole;
  completedAt: string;
  completedBy: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateDutyAssignmentInput {
  title: string;
  dutyCategory: DutyCategory;
  dutyDate: string;
  dueDate: string;
  shift: DutyShift;
  priority: DutyPriority;
  status: DutyStatus;
  locationOrUnit: string;
  linkedModule: DutyLinkedModule;
  linkedRefId: string;
  linkedRefNumber: string;
  taggedAssignees: DutyTaggedAssignee[];
  instructions: string;
  completionNotes?: string;
}

export interface DutyPrefillContext {
  title?: string;
  dutyCategory?: DutyCategory;
  priority?: DutyPriority;
  locationOrUnit?: string;
  linkedModule?: DutyLinkedModule;
  linkedRefId?: string;
  linkedRefNumber?: string;
  instructions?: string;
  suggestedTransporterName?: string;
}

export function formatDutyNumber(seq: number, prefix = 'DTY'): string {
  const cleanPrefix = (prefix || 'DTY').trim().toUpperCase().slice(0, 8) || 'DTY';
  return `${cleanPrefix}-${Math.max(1001, seq)}`;
}

export function getDutyStatusTextClass(status: DutyStatus): string {
  switch (status) {
    case 'Completed':
      return 'text-emerald-700';
    case 'In Progress':
      return 'text-[#C8102E]';
    case 'On Hold':
      return 'text-red-700';
    case 'Cancelled':
      return 'text-stone-400';
    case 'Assigned':
    default:
      return 'text-blue-700';
  }
}

export function getDutyStatusDotClass(status: DutyStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-600';
    case 'In Progress':
      return 'bg-[#C8102E]';
    case 'On Hold':
      return 'bg-red-600';
    case 'Cancelled':
      return 'bg-stone-400';
    case 'Assigned':
    default:
      return 'bg-blue-600';
  }
}

export function getDutyPriorityTextClass(priority: DutyPriority): string {
  switch (priority) {
    case 'Urgent':
      return 'text-red-700';
    case 'High':
      return 'text-[#C8102E]';
    case 'Low':
      return 'text-stone-500';
    case 'Normal':
    default:
      return 'text-[#44537A]';
  }
}

// =========================================================================
// Immutable Audit Trails & Compliance Types
// =========================================================================

export const AUDIT_MODULES = [
  'Auth & 2FA',
  'Sales Orders',
  'Pricelists',
  'Packing Slips',
  'Bale Movements',
  'Purchases & Vendors',
  'Looms & Production',
  'Warp & Beams',
  'Duty Assignments',
  'Attendance & Workforce',
  'Agents & Portal',
  'Parties & Portal',
  'Items Catalog',
  'Masters Hub',
  'Access Rights',
  'CRM & Tickets',
  'Audit & Compliance',
] as const;

export type AuditModule = (typeof AUDIT_MODULES)[number];

export const AUDIT_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'STATUS_CHANGE',
  'AUTH_LOGIN',
  'TOTP_VERIFY',
  'TOTP_ENROLL',
  'TOTP_RESET',
  'ROLE_CHANGE',
  'EXPORT',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditFieldChange {
  field: string;
  before: string;
  after: string;
}

export interface AuditLogEntry {
  id: string;
  auditNumber: string;
  seqNumber: number;
  module: AuditModule;
  action: AuditAction;
  severity: AuditSeverity;
  entityType: string;
  entityId: string;
  entityRef: string;
  summary: string;
  reason: string;
  changes: AuditFieldChange[];
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: UserRole;
  prevHash: string;
  entryHash: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface RecordAuditInput {
  module: AuditModule;
  action: AuditAction;
  severity?: AuditSeverity;
  entityType: string;
  entityId?: string;
  entityRef?: string;
  summary: string;
  reason?: string;
  changes?: AuditFieldChange[];
}

export interface AuditIntegrityIssue {
  auditNumber: string;
  seqNumber: number;
  message: string;
}

export interface AuditChainIntegrityReport {
  status: 'verified' | 'tampered' | 'empty';
  verifiedCount: number;
  totalCount: number;
  firstAuditNumber: string;
  lastAuditNumber: string;
  checkedAtIso: string;
  issues: AuditIntegrityIssue[];
}

export interface AuditPackPrintPayload {
  entries: AuditLogEntry[];
  generatedAtIso: string;
  generatedByName: string;
  generatedByEmail: string;
  scopeSummary: string;
  integrityReport: AuditChainIntegrityReport | null;
}

export function formatAuditNumber(seq: number): string {
  return `AUD-${String(Math.max(1, seq)).padStart(4, '0')}`;
}

export function getRoleLabel(role: UserRole): string {
  return ROLE_LABELS[role] || role;
}

export function getAuditActionLabel(action: AuditAction): string {
  switch (action) {
    case 'CREATE':
      return 'Created';
    case 'UPDATE':
      return 'Edited';
    case 'DELETE':
      return 'Deleted';
    case 'STATUS_CHANGE':
      return 'Status Change';
    case 'AUTH_LOGIN':
      return 'Sign In';
    case 'TOTP_VERIFY':
      return '2FA Verified';
    case 'TOTP_ENROLL':
      return '2FA Linked';
    case 'TOTP_RESET':
      return '2FA Reset';
    case 'ROLE_CHANGE':
      return 'Role / Access';
    case 'EXPORT':
      return 'Audit Export';
    default:
      return action;
  }
}

// =========================================================================
// My Day Planner & Smart Task Lists (Any.do-Inspired Module)
// =========================================================================

export type TaskListScope = 'personal' | 'shared';
export type TaskListColor = 'amber' | 'slate' | 'emerald' | 'indigo' | 'rose';
export type TaskStatus = 'open' | 'completed';
export type TaskPriority = 'normal' | 'high' | 'urgent';
export type TaskBucket = 'today' | 'tomorrow' | 'upcoming' | 'someday';
export type TaskSmartBucket = 'overdue' | 'today' | 'tomorrow' | 'upcoming' | 'someday';
export type TaskRecurrence = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';
export type TaskLinkedEntityType =
  | ''
  | 'party'
  | 'order'
  | 'packing_slip'
  | 'purchase_order'
  | 'purchase'
  | 'pricelist';

export const TASK_LIST_COLORS: readonly TaskListColor[] = [
  'amber',
  'slate',
  'emerald',
  'indigo',
  'rose',
] as const;

export const TASK_PRIORITIES: readonly TaskPriority[] = [
  'normal',
  'high',
  'urgent',
] as const;

export const TASK_RECURRENCES: readonly TaskRecurrence[] = [
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
] as const;

export const TASK_RECURRENCE_LABELS: Record<TaskRecurrence, string> = {
  none: 'No repeat',
  daily: 'Daily',
  weekdays: 'Weekdays (Mon–Fri)',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskList {
  id: string;
  name: string;
  scope: TaskListScope;
  color: TaskListColor;
  sortOrder: number;
  isDefault: boolean;
  ownerUid: string;
  ownerEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskItem {
  id: string;
  listId: string;
  scope: TaskListScope;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  dueTime: string;
  bucket: TaskBucket;
  recurrence: TaskRecurrence;
  subtasks: TaskSubtask[];
  assigneeUid: string;
  assigneeName: string;
  assigneeEmail: string;
  linkedEntityType: TaskLinkedEntityType;
  linkedEntityId: string;
  linkedEntityLabel: string;
  ownerUid: string;
  ownerEmail: string;
  completedAt?: string | Date | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreateTaskListInput {
  name: string;
  scope: TaskListScope;
  color: TaskListColor;
}

export interface UpdateTaskListInput {
  name?: string;
  color?: TaskListColor;
  sortOrder?: number;
}

export interface CreateTaskInput {
  listId: string;
  title: string;
  notes?: string;
  priority?: TaskPriority;
  dueDate?: string;
  dueTime?: string;
  bucket?: TaskBucket;
  recurrence?: TaskRecurrence;
  subtasks?: TaskSubtask[];
  assigneeUid?: string;
  assigneeName?: string;
  assigneeEmail?: string;
  linkedEntityType?: TaskLinkedEntityType;
  linkedEntityId?: string;
  linkedEntityLabel?: string;
}

export interface MyDayReminderDraft {
  title: string;
  notes?: string;
  dueDate?: string;
  dueTime?: string;
  priority?: TaskPriority;
  linkedEntityType?: TaskLinkedEntityType;
  linkedEntityId?: string;
  linkedEntityLabel?: string;
  sourceLabel?: string;
}

export interface UpdateTaskInput {
  listId?: string;
  title?: string;
  notes?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string;
  dueTime?: string;
  bucket?: TaskBucket;
  recurrence?: TaskRecurrence;
  subtasks?: TaskSubtask[];
  assigneeUid?: string;
  assigneeName?: string;
  assigneeEmail?: string;
  linkedEntityType?: TaskLinkedEntityType;
  linkedEntityId?: string;
  linkedEntityLabel?: string;
}

export type TaskTriageAction = 'today' | 'tomorrow' | 'next_week' | 'someday' | 'done';

export interface ToggleTaskCompletionResponse {
  task: TaskItem;
  nextRecurringTask?: TaskItem | null;
}

export function getLocalIsoDate(baseDate: Date = new Date()): string {
  const year = baseDate.getFullYear();
  const month = String(baseDate.getMonth() + 1).padStart(2, '0');
  const day = String(baseDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const clean = (isoDate || '').trim();
  const base = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? new Date(`${clean}T12:00:00`)
    : new Date();
  if (Number.isNaN(base.getTime())) return getLocalIsoDate();
  base.setDate(base.getDate() + days);
  return getLocalIsoDate(base);
}

export function computeNextRecurringDate(
  currentDueDate: string,
  recurrence: TaskRecurrence,
  todayIso: string = getLocalIsoDate()
): string {
  const anchorIso =
    /^\d{4}-\d{2}-\d{2}$/.test((currentDueDate || '').trim()) && currentDueDate >= todayIso
      ? currentDueDate.trim()
      : todayIso;

  const base = new Date(`${anchorIso}T12:00:00`);
  if (Number.isNaN(base.getTime())) return addDaysIso(todayIso, 1);

  switch (recurrence) {
    case 'daily':
      base.setDate(base.getDate() + 1);
      return getLocalIsoDate(base);
    case 'weekdays': {
      base.setDate(base.getDate() + 1);
      const dayOfWeek = base.getDay();
      if (dayOfWeek === 6) base.setDate(base.getDate() + 2);
      else if (dayOfWeek === 0) base.setDate(base.getDate() + 1);
      return getLocalIsoDate(base);
    }
    case 'weekly':
      base.setDate(base.getDate() + 7);
      return getLocalIsoDate(base);
    case 'monthly': {
      const targetDay = base.getDate();
      base.setDate(1);
      base.setMonth(base.getMonth() + 1);
      const daysInNextMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      base.setDate(Math.min(targetDay, daysInNextMonth));
      return getLocalIsoDate(base);
    }
    default:
      return anchorIso;
  }
}

export function resolveTaskSmartBucket(
  task: Pick<TaskItem, 'dueDate' | 'bucket'>,
  todayIso: string = getLocalIsoDate()
): TaskSmartBucket {
  const due = (task.dueDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    const tomorrowIso = addDaysIso(todayIso, 1);
    if (due < todayIso) return 'overdue';
    if (due === todayIso) return 'today';
    if (due === tomorrowIso) return 'tomorrow';
    return 'upcoming';
  }
  if (task.bucket === 'today') return 'today';
  if (task.bucket === 'tomorrow') return 'tomorrow';
  if (task.bucket === 'upcoming') return 'upcoming';
  return 'someday';
}

export function formatShortTaskDate(
  isoDate: string,
  todayIso: string = getLocalIsoDate()
): string {
  const due = (isoDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return '';
  if (due === todayIso) return 'Today';
  if (due === addDaysIso(todayIso, 1)) return 'Tomorrow';
  if (due === addDaysIso(todayIso, -1)) return 'Yesterday';
  const parsed = new Date(`${due}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return due;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

// =========================================================================
// Staff & Workforce Attendance + Performance Scorecard Types & Helpers
// =========================================================================

export const WORKFORCE_MASTER_CATEGORIES: readonly MasterCategory[] = [
  'Manager',
  'Supervisor',
  'Employee',
  'Staff',
  'Warper',
  'Loom Operator',
  'Transport',
  'Carrier',
  'Other',
] as const;

export function isWorkforceMasterCategory(category: string): boolean {
  return category !== 'Client';
}

export const ATTENDANCE_SHIFTS = ['Day Shift', 'Night Shift', 'General'] as const;
export type AttendanceShift = (typeof ATTENDANCE_SHIFTS)[number];

export const ATTENDANCE_STATUSES = ['Present', 'Half Day', 'Leave', 'Absent'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_PUNCTUALITY = ['On Time', 'Late'] as const;
export type AttendancePunctuality = (typeof ATTENDANCE_PUNCTUALITY)[number];

export const ATTENDANCE_LEAVE_TYPES = ['None', 'Casual', 'Sick', 'Paid', 'Unpaid'] as const;
export type AttendanceLeaveType = (typeof ATTENDANCE_LEAVE_TYPES)[number];

export const ATTENDANCE_PUNCH_SOURCES = ['Manual', 'Biometric Excel'] as const;
export type AttendancePunchSource = (typeof ATTENDANCE_PUNCH_SOURCES)[number];

export interface AttendanceRecord {
  id: string;
  workerId: string;
  workerCode: string;
  workerName: string;
  workerCategory: string;
  department: string;
  designation: string;
  attendanceDate: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  shift: AttendanceShift;
  status: AttendanceStatus;
  punctuality: AttendancePunctuality;
  lateMinutes: number;
  overtimeHours: number;
  inTime: string;
  outTime: string;
  workHours: number;
  punchSource: AttendancePunchSource;
  leaveType: AttendanceLeaveType;
  remarks: string;
  markedByUid: string;
  markedByName: string;
  markedByEmail: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceUpsertItem {
  workerId: string;
  attendanceDate: string;
  shift: AttendanceShift;
  status: AttendanceStatus;
  punctuality?: AttendancePunctuality;
  lateMinutes?: number;
  overtimeHours?: number;
  inTime?: string;
  outTime?: string;
  workHours?: number;
  punchSource?: AttendancePunchSource;
  leaveType?: AttendanceLeaveType;
  remarks?: string;
}

export interface BulkAttendanceUpsertResponse {
  saved: AttendanceRecord[];
  createdCount: number;
  updatedCount: number;
}

export interface WorkforceProfileSummary {
  id: string;
  code: string;
  name: string;
  category: string;
  department: string;
  designation: string;
  shiftOrRoute: string;
  status: string;
  portalEmail?: string;
  attendancePinSet?: boolean;
}

export interface WorkforceMonthlySummary {
  monthKey: string;
  markedDays: number;
  presentDays: number;
  halfDays: number;
  leaveDays: number;
  absentDays: number;
  payableDays: number;
  attendanceRatePct: number;
  onTimeDays: number;
  lateDays: number;
  totalLateMinutes: number;
  punctualityRatePct: number;
  totalOvertimeHours: number;
  totalWorkHours: number;
  dayShiftCount: number;
  nightShiftCount: number;
  generalShiftCount: number;
  biometricImportCount: number;
}

export interface WorkforceLoomShiftLogItem {
  id: string;
  logDate: string;
  shift: string;
  unit: string;
  loomNumber: string;
  runningQuality: string;
  producedQty: number;
  outputUnit: string;
  matchedRole: 'Operator' | 'Supervisor';
  efficiencyNote: string;
}

export interface WorkforceLoomOutputSummary {
  totalShiftsLogged: number;
  uniqueLoomsCount: number;
  loomsList: string[];
  totalsByUnit: Array<{ unit: string; totalQty: number; avgPerShift: number; shiftCount: number }>;
  logs: WorkforceLoomShiftLogItem[];
}

export interface WorkforcePortalScorecardPayload {
  worker: WorkforceProfileSummary;
  monthKey: string;
  availableMonths: string[];
  summary: WorkforceMonthlySummary;
  records: AttendanceRecord[];
  loomOutput: WorkforceLoomOutputSummary;
  accessMode: 'gmail_portal' | 'staff_code_lookup' | 'staff_erp';
}

export function getMonthKeyFromDate(isoDate: string = getLocalIsoDate()): string {
  const clean = (isoDate || '').trim();
  if (/^\d{4}-\d{2}/.test(clean)) return clean.slice(0, 7);
  return getLocalIsoDate().slice(0, 7);
}

export function getDaysInMonthKey(monthKey: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!match) return 30;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!year || month < 1 || month > 12) return 30;
  return new Date(year, month, 0).getDate();
}

export function formatMonthKeyLabel(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!match) return monthKey;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  if (Number.isNaN(parsed.getTime())) return monthKey;
  return parsed.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!match) return getMonthKeyFromDate();
  const d = new Date(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function inferDefaultAttendanceShift(shiftOrRoute?: string): AttendanceShift {
  const raw = (shiftOrRoute || '').toLowerCase();
  if (raw.includes('night') || raw.includes('20:00') || raw.includes('8 pm')) {
    return 'Night Shift';
  }
  if (raw.includes('general') || raw.includes('full')) {
    return 'General';
  }
  return 'Day Shift';
}

export function computeAttendanceMonthSummary(
  records: AttendanceRecord[],
  monthKey: string
): WorkforceMonthlySummary {
  const monthRecords = records.filter((r) => r.monthKey === monthKey);
  let presentDays = 0;
  let halfDays = 0;
  let leaveDays = 0;
  let absentDays = 0;
  let onTimeDays = 0;
  let lateDays = 0;
  let totalLateMinutes = 0;
  let totalOvertimeHours = 0;
  let totalWorkHours = 0;
  let dayShiftCount = 0;
  let nightShiftCount = 0;
  let generalShiftCount = 0;
  let biometricImportCount = 0;

  for (const r of monthRecords) {
    if (r.status === 'Present') {
      presentDays += 1;
      if (r.punctuality === 'Late') {
        lateDays += 1;
        totalLateMinutes += Math.max(0, Number(r.lateMinutes) || 0);
      } else {
        onTimeDays += 1;
      }
    } else if (r.status === 'Half Day') {
      halfDays += 1;
      if (r.punctuality === 'Late') {
        lateDays += 1;
        totalLateMinutes += Math.max(0, Number(r.lateMinutes) || 0);
      } else {
        onTimeDays += 1;
      }
    } else if (r.status === 'Leave') {
      leaveDays += 1;
    } else {
      absentDays += 1;
    }

    totalOvertimeHours += Math.max(0, Number(r.overtimeHours) || 0);
    totalWorkHours += Math.max(0, Number(r.workHours) || 0);

    if (r.status === 'Present' || r.status === 'Half Day') {
      if (r.shift === 'Night Shift') nightShiftCount += 1;
      else if (r.shift === 'General') generalShiftCount += 1;
      else dayShiftCount += 1;
    }

    if (r.punchSource === 'Biometric Excel') {
      biometricImportCount += 1;
    }
  }

  const markedDays = monthRecords.length;
  const paidLeaveDays = monthRecords.filter(
    (r) => r.status === 'Leave' && r.leaveType === 'Paid'
  ).length;
  const payableDays = Math.round((presentDays + halfDays * 0.5 + paidLeaveDays) * 100) / 100;
  const attendanceEquivalent = presentDays + halfDays * 0.5;
  const attendanceRatePct =
    markedDays > 0 ? Math.round((attendanceEquivalent / markedDays) * 1000) / 10 : 0;
  const attendedDays = presentDays + halfDays;
  const punctualityRatePct =
    attendedDays > 0 ? Math.round((onTimeDays / attendedDays) * 1000) / 10 : 0;

  return {
    monthKey,
    markedDays,
    presentDays,
    halfDays,
    leaveDays,
    absentDays,
    payableDays,
    attendanceRatePct,
    onTimeDays,
    lateDays,
    totalLateMinutes,
    punctualityRatePct,
    totalOvertimeHours: Math.round(totalOvertimeHours * 100) / 100,
    totalWorkHours: Math.round(totalWorkHours * 100) / 100,
    dayShiftCount,
    nightShiftCount,
    generalShiftCount,
    biometricImportCount,
  };
}

export function computeWorkerLoomOutput(
  workerName: string,
  monthKey: string,
  allLogs: Array<{
    id: string;
    logDate: string;
    shift: string;
    unit: string;
    loomNumber: string;
    runningQuality: string;
    operatorName: string;
    supervisorName: string;
    producedQty: number;
    outputUnit: string;
    efficiencyNote: string;
  }>
): WorkforceLoomOutputSummary {
  const target = (workerName || '').trim().toLowerCase();
  if (!target) {
    return {
      totalShiftsLogged: 0,
      uniqueLoomsCount: 0,
      loomsList: [],
      totalsByUnit: [],
      logs: [],
    };
  }

  const matchedLogs: WorkforceLoomShiftLogItem[] = [];
  const loomSet = new Set<string>();
  const unitMap = new Map<string, { totalQty: number; shiftCount: number }>();

  for (const log of allLogs) {
    if (!log.logDate || !log.logDate.startsWith(monthKey)) continue;
    const op = (log.operatorName || '').trim().toLowerCase();
    const sup = (log.supervisorName || '').trim().toLowerCase();
    const isOperatorMatch = op === target;
    const isSupervisorMatch = !isOperatorMatch && sup === target;
    if (!isOperatorMatch && !isSupervisorMatch) continue;

    const qty = Math.max(0, Number(log.producedQty) || 0);
    const unit = (log.outputUnit || 'Mtr').trim() || 'Mtr';
    if (log.loomNumber) loomSet.add(log.loomNumber);

    const agg = unitMap.get(unit) || { totalQty: 0, shiftCount: 0 };
    agg.totalQty += qty;
    agg.shiftCount += 1;
    unitMap.set(unit, agg);

    matchedLogs.push({
      id: log.id,
      logDate: log.logDate,
      shift: log.shift,
      unit: log.unit,
      loomNumber: log.loomNumber,
      runningQuality: log.runningQuality,
      producedQty: qty,
      outputUnit: unit,
      matchedRole: isOperatorMatch ? 'Operator' : 'Supervisor',
      efficiencyNote: log.efficiencyNote || '',
    });
  }

  matchedLogs.sort((a, b) => b.logDate.localeCompare(a.logDate));

  const totalsByUnit = Array.from(unitMap.entries())
    .map(([unit, stats]) => ({
      unit,
      totalQty: Math.round(stats.totalQty * 100) / 100,
      shiftCount: stats.shiftCount,
      avgPerShift:
        stats.shiftCount > 0
          ? Math.round((stats.totalQty / stats.shiftCount) * 100) / 100
          : 0,
    }))
    .sort((a, b) => b.totalQty - a.totalQty);

  return {
    totalShiftsLogged: matchedLogs.length,
    uniqueLoomsCount: loomSet.size,
    loomsList: Array.from(loomSet).sort(),
    totalsByUnit,
    logs: matchedLogs,
  };
}

// =========================================================================
// Internal Operation Chat (Users <-> Employees in Unified Inbox Hub)
// =========================================================================

export type OperationChatType = 'direct' | 'group';
export type OperationChatStatus = 'Active' | 'Resolved';

export const OPERATION_CHAT_DEPARTMENTS = [
  'Head Office',
  'General Operations',
  'Accounts & Office',
  'Packing & Dispatch',
  'Weaving Floor',
  'Godown & Stock',
  'Warping & Beam',
  'Quality & Finishing',
  'Inter-Organization',
] as const;

export type OperationChatParticipantSource =
  | 'office'
  | 'employee'
  | 'user'
  | 'party'
  | 'vendor'
  | 'agent';

export type ChatOrganizationScope = 'inter_office' | 'inter_org';

export interface OperationChatMessage {
  id: string;
  sender: string;
  senderUid?: string;
  senderEmail?: string;
  senderUsername?: string;
  role: UserRole;
  text: string;
  mentions?: string[];
  time: string;
  sentAtIso?: string;
}

export interface OperationChatParticipant {
  id: string;
  name: string;
  email: string;
  username: string;
  category: string; // e.g., 'Office / Dept' | 'Employee' | 'Admin' | 'Party / Client' | 'Vendor' | 'Sales Agent'
  department: string;
  phone: string;
  portalEnabled: boolean;
  source: OperationChatParticipantSource;
  scope?: ChatOrganizationScope;
  organizationName?: string;
  masterId?: string;
}

export interface OperationChatThread {
  id: string;
  chatNumber: string; // OPS-1001
  chatType: OperationChatType;
  subject: string;
  department: string;
  status: OperationChatStatus;
  targetMasterId: string;
  targetName: string;
  targetEmail: string;
  targetRoleOrCategory: string;
  participantEmails: string[];
  participantNames: string[];
  createdByUid: string;
  createdByName: string;
  createdByEmail: string;
  messages: OperationChatMessage[];
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CreateOperationChatInput {
  chatType: OperationChatType;
  subject: string;
  department: string;
  targetMasterId?: string;
  targetName?: string;
  targetEmail?: string;
  targetRoleOrCategory?: string;
  participantEmails?: string[];
  participantNames?: string[];
  initialMessage?: string;
}

/**
 * Determines whether an operation chat thread is Inter-Organization (involves an external
 * Buyer Party, Vendor, or Sales Agent) vs. strictly internal Inter-Office.
 */
export function isInterOrgOperationChat(
  thread: Pick<OperationChatThread, 'department' | 'targetRoleOrCategory'>
): boolean {
  const dept = (thread.department || '').trim().toLowerCase();
  const roleCat = (thread.targetRoleOrCategory || '').trim().toLowerCase();
  if (dept === 'inter-organization' || dept.includes('inter-org')) return true;
  if (
    roleCat.includes('party') ||
    roleCat.includes('client') ||
    roleCat.includes('vendor') ||
    roleCat.includes('agent') ||
    roleCat.includes('inter-org')
  ) {
    return true;
  }
  return false;
}

// =========================================================================
// Real-Time Inbox Presence, Typing, Read Receipts & Delta Sync Types
// =========================================================================

export type InboxLiveChannel = 'operation' | 'order' | 'ticket' | 'packing';

export interface InboxReadReceipt {
  id: string;
  threadKey: string; // e.g., "operation:ops-123" | "order:ord-123"
  channel: InboxLiveChannel;
  entityId: string;
  readerUid: string;
  readerName: string;
  readerEmail: string;
  readerRole: UserRole;
  lastReadAt: string; // ISO-8601 timestamp
  updatedAt?: string | null;
}

export interface OnlinePresenceUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isStaff: boolean;
  connectedAtMs: number;
}

export interface InboxTypingSignal {
  threadKey: string;
  channel: InboxLiveChannel;
  entityId: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isTyping: boolean;
  ts: number;
}

export interface InboxDeltaMessagePayload {
  id?: string;
  sender: string;
  senderUid?: string;
  senderEmail?: string;
  senderUsername?: string;
  role: UserRole;
  text: string;
  mentions?: string[];
  taggedStakeholders?: PackingSlipStakeholder[];
  time: string;
  sentAtIso: string;
}

export interface InboxMessageDeltaEvent {
  eventId: string;
  channel: InboxLiveChannel;
  entityId: string;
  threadKey: string;
  refNumber: string;
  partyName: string;
  senderUid: string;
  senderName: string;
  senderUsername?: string;
  senderRole: UserRole;
  message: InboxDeltaMessagePayload;
  updatedAtIso: string;
  status?: string;
  ts: number;
}

// =========================================================================
// Sidebar Reports & Conditional Analytics Types
// =========================================================================

export type ReportDomainId =
  | 'sales'
  | 'dispatch'
  | 'production'
  | 'procurement'
  | 'workforce';

export type ReportId =
  | 'sales_orders'
  | 'pending_queue'
  | 'party_agent_ledger'
  | 'packing_slips'
  | 'bale_movements'
  | 'loom_efficiency'
  | 'warp_beams'
  | 'vendor_purchases'
  | 'purchase_orders'
  | 'attendance_summary'
  | 'duty_tracker'
  | 'crm_tickets';

export type ReportDatePreset =
  | 'all'
  | 'today'
  | 'last_7d'
  | 'last_30d'
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_fy'
  | 'custom';

export type ReportFilterMode = 'include' | 'exclude';

export interface ReportClauseState {
  mode: ReportFilterMode;
  values: string[];
}

export interface ReportNumericRange {
  min?: string;
  max?: string;
}

export interface ReportFilterState {
  datePreset: ReportDatePreset;
  dateFrom: string;
  dateTo: string;
  searchText: string;
  excludeText: string;
  clauses: Record<string, ReportClauseState>;
  switches: Record<string, boolean>;
  ranges: Record<string, ReportNumericRange>;
  groupBy: string;
  sortKey: string;
  sortDir: 'asc' | 'desc';
  chartMetricKey: string;
  hidePricesInExports?: boolean;
}

export interface ReportPresetRecord {
  id: string;
  name: string;
  reportId: ReportId;
  filterConfig: Partial<ReportFilterState>;
  isShared: boolean;
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SaveReportPresetInput {
  name: string;
  reportId: ReportId;
  filterConfig: ReportFilterState;
  isShared: boolean;
}

export type UserNoteColor = 'silk' | 'amber' | 'crimson' | 'navy' | 'moss';

export const USER_NOTE_COLORS: readonly UserNoteColor[] = [
  'silk',
  'amber',
  'crimson',
  'navy',
  'moss',
] as const;

export type UserNoteVisibility = 'personal' | 'team';

export interface UserNote {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  ownerRole: UserRole;
  authorName?: string;
  visibility?: UserNoteVisibility;
  mentions?: string[];
  title: string;
  content: string;
  color: UserNoteColor;
  pinned: boolean;
  createdAt?: string | unknown;
  updatedAt?: string | unknown;
}

export interface CreateUserNoteInput {
  title?: string;
  content: string;
  color?: UserNoteColor;
  pinned?: boolean;
  visibility?: UserNoteVisibility;
}

export interface UpdateUserNoteInput {
  title?: string;
  content?: string;
  color?: UserNoteColor;
  pinned?: boolean;
  visibility?: UserNoteVisibility;
}

export type NotificationKind = 'mention' | 'reply' | 'assignment';

export type NotificationPriority = 'high' | 'normal';

export type NotificationSourceType =
  | 'order_chat'
  | 'order_remark'
  | 'ticket'
  | 'packing_slip'
  | 'direct_chat'
  | 'team_note'
  | 'task'
  | 'duty_assignment';

export interface UserNotification {
  id: string;
  recipientUid: string;
  recipientEmail: string;
  kind: NotificationKind;
  priority: NotificationPriority;
  sourceType: NotificationSourceType;
  sourceId: string;
  sourceRef: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  title: string;
  excerpt: string;
  mentionedHandle: string;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

export type NotificationDndMode = 'off' | 'until' | 'always';

export interface UserNotificationPreferences {
  id: string;
  userUid: string;
  userEmail: string;
  muted: boolean;
  mentionsOnly: boolean;
  dndMode: NotificationDndMode;
  dndUntil: string | null;
  updatedAt?: string;
}

export interface UpdateNotificationPreferencesInput {
  muted?: boolean;
  mentionsOnly?: boolean;
  dndMode?: NotificationDndMode;
  dndUntil?: string | null;
}

export function isDndCurrentlyActive(
  prefs?: Pick<UserNotificationPreferences, 'dndMode' | 'dndUntil'> | null,
  nowMs: number = Date.now()
): boolean {
  if (!prefs) return false;
  if (prefs.dndMode === 'always') return true;
  if (prefs.dndMode === 'until' && prefs.dndUntil) {
    const untilMs = new Date(prefs.dndUntil).getTime();
    return Number.isFinite(untilMs) && untilMs > nowMs;
  }
  return false;
}

export type OrderShareLinkStatus = 'Active' | 'Expired' | 'Revoked';

export interface OrderShareLinkRecord {
  id: string;
  token: string;
  partyId: string;
  partyName: string;
  partyCode: string;
  partyCity: string;
  noteForParty: string;
  hideRates: boolean;
  expiresAt: string;
  revoked: boolean;
  revokedAt?: string | null;
  revokedByName?: string;
  revokedByEmail?: string;
  submissionCount: number;
  lastSubmittedAt?: string | null;
  lastOrderNumber?: string;
  createdByUid?: string;
  createdByName?: string;
  createdByEmail?: string;
  createdAt: string;
  updatedAt: string;
  status: OrderShareLinkStatus;
}

export interface CreateOrderShareLinkInput {
  partyId: string;
  expiresInDays?: number;
  expiresAtIso?: string;
  noteForParty?: string;
}

export interface PublicOrderLinkCatalogItem {
  id: string;
  sku: string;
  itemCode: string;
  name: string;
  displayName: string;
  itemBadge: string;
  category: string;
  group: string;
  subGroup: string;
  subQualities: string[];
  fabrics: string;
  gsm: string;
  unit: string;
  baleSizeSmall: number;
  baleSizeMedium: number;
  baleSizeLarge: number;
}

export interface PublicOrderLinkContext {
  valid: true;
  linkId: string;
  expiresAt: string;
  noteForParty: string;
  hideRates: true;
  party: {
    id: string;
    name: string;
    displayName: string;
    code: string;
    city: string;
    contactName: string;
    preferredTransport: string;
    bookingStation: string;
  };
  catalogItems: PublicOrderLinkCatalogItem[];
  transports: string[];
}

export interface PublicOrderRequirementLineInput {
  kind: 'catalog' | 'custom';
  itemId?: string;
  itemName: string;
  subQuality?: string;
  shade?: string;
  unit: string;
  orderedQty: number;
  bales?: number;
  remarks?: string;
}

export interface PublicOrderSubmissionInput {
  contactName?: string;
  contactPhone?: string;
  poRef?: string;
  dueDate?: string;
  priority?: 'Normal' | 'Urgent';
  transport?: string;
  transportMode?: TransportMode | '';
  bookingStation?: string;
  notes?: string;
  lineItems: PublicOrderRequirementLineInput[];
}

export interface PublicOrderSubmissionResponse {
  submitted: true;
  orderId: string;
  globalOrderNumber: string;
  partyOrderNumber: string;
  partyName: string;
  orderDate: string;
  dueDate: string;
  totalLines: number;
  totalOrderedQty: number;
  status: 'Draft';
  lineSummary: Array<{
    itemName: string;
    subQuality?: string;
    shade: string;
    unit: string;
    orderedQty: number;
    bales?: number;
    isCustom: boolean;
    remarks?: string;
  }>;
}

// =========================================================================
// Visual Item Design Catalogue (Photos, Captions & Public Share Links)
// =========================================================================

export interface ItemCataloguePhoto {
  id: string;
  itemId: string;
  caption: string;
  sortOrder: number;
  isCover: boolean;
  mimeType: string;
  fileName: string;
  byteSize: number;
  imageUrl: string;
  uploadedByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CatalogueShareLinkRecord {
  id: string;
  token: string;
  label: string;
  noteForVisitors: string;
  expiresAt: string | null;
  revoked: boolean;
  revokedAt?: string | null;
  revokedByName?: string;
  viewCount: number;
  lastViewedAt?: string | null;
  createdByName: string;
  createdByEmail: string;
  createdAt: string;
}

export interface PublicCatalogueItem {
  id: string;
  sku: string;
  itemCode: string;
  name: string;
  displayName: string;
  itemBadge: string;
  category: string;
  group: string;
  subGroup: string;
  subQualities: string[];
  fabrics: string;
  gsm: string;
  unit: string;
  baleSizeSmall: number;
  baleSizeMedium: number;
  baleSizeLarge: number;
  itemStatus: string;
  photos: ItemCataloguePhoto[];
}

export interface PublicCatalogueContext {
  valid: true;
  linkId: string;
  label: string;
  noteForVisitors: string;
  expiresAt: string | null;
  items: PublicCatalogueItem[];
}

// =========================================================================
// Sales Order Deadline Helpers (Order-Level + Optional Line Overrides)
// =========================================================================

const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeIsoDateOnly(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!ISO_DATE_ONLY_RE.test(s)) return '';
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return '';
  }
  return s;
}

export function diffCalendarDaysIso(targetIso: string, baseIso: string): number | null {
  const t = normalizeIsoDateOnly(targetIso);
  const b = normalizeIsoDateOnly(baseIso);
  if (!t || !b) return null;
  const [ty, tm, td] = t.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const tUtc = Date.UTC(ty, tm - 1, td);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((tUtc - bUtc) / 86400000);
}

export function evaluateSingleDeadline(
  deadlineIso: string,
  isComplete: boolean,
  todayIso?: string
): { urgency: DeadlineUrgency; daysDiff: number | null; label: string } {
  const cleanDate = normalizeIsoDateOnly(deadlineIso);
  if (isComplete) {
    return {
      urgency: 'completed',
      daysDiff: null,
      label: cleanDate ? `Due ${cleanDate}` : 'Completed',
    };
  }
  if (!cleanDate) {
    return { urgency: 'none', daysDiff: null, label: 'No deadline' };
  }
  const refToday = normalizeIsoDateOnly(todayIso) || getLocalIsoDate();
  const diff = diffCalendarDaysIso(cleanDate, refToday);
  if (diff === null) {
    return { urgency: 'none', daysDiff: null, label: 'No deadline' };
  }
  if (diff < 0) {
    const late = Math.abs(diff);
    return { urgency: 'overdue', daysDiff: diff, label: `Overdue ${late}d` };
  }
  if (diff === 0) {
    return { urgency: 'due_today', daysDiff: 0, label: 'Due Today' };
  }
  if (diff <= 3) {
    return { urgency: 'due_soon', daysDiff: diff, label: `Due in ${diff}d` };
  }
  return { urgency: 'on_track', daysDiff: diff, label: `${diff}d left` };
}

export function computeOrderDeadlineSummary(
  order: Pick<SalesOrder, 'dueDate' | 'status' | 'toleranceClosed' | 'lineItems'>,
  todayIso?: string
): OrderDeadlineSummary {
  const refToday = normalizeIsoDateOnly(todayIso) || getLocalIsoDate();
  const orderDeadlineDate = normalizeIsoDateOnly(order.dueDate);
  const orderComplete =
    order.status === 'Closed' || order.status === 'Cancelled';

  let lineOverrideCount = 0;
  let overdueLineCount = 0;

  const lineStatuses: LineDeadlineStatus[] = (order.lineItems || []).map(
    (line, lineIndex) => {
      const overrideDate = normalizeIsoDateOnly(line.lineDeadline);
      const isOverride = Boolean(overrideDate);
      if (isOverride) lineOverrideCount += 1;

      const effectiveDate = overrideDate || orderDeadlineDate;
      const orderedQty = Math.max(0, Number(line.orderedQty) || 0);
      const dispatchedQty = Math.max(0, Number(line.dispatchedQty) || 0);
      const isLineComplete =
        orderComplete ||
        Boolean(order.toleranceClosed) ||
        Boolean(line.toleranceSettled) ||
        (orderedQty > 0 && dispatchedQty >= orderedQty);

      const ev = evaluateSingleDeadline(effectiveDate, isLineComplete, refToday);
      if (!isLineComplete && ev.urgency === 'overdue') {
        overdueLineCount += 1;
      }
      return {
        lineIndex,
        effectiveDate,
        isOverride,
        isLineComplete,
        urgency: ev.urgency,
        daysDiff: ev.daysDiff,
        label: ev.label,
      };
    }
  );

  if (orderComplete) {
    return {
      urgency: 'completed',
      isOverdue: false,
      isDueSoon: false,
      daysOverdue: 0,
      daysRemaining: null,
      orderDeadlineDate,
      effectiveDeadlineDate: orderDeadlineDate,
      label: orderDeadlineDate ? `Due ${orderDeadlineDate}` : 'Completed',
      lineOverrideCount,
      overdueLineCount: 0,
      lineStatuses,
    };
  }

  // Pick the most urgent pending deadline across active lines + order-level deadline
  let minDiff: number | null = null;
  let mostUrgentDate = orderDeadlineDate;

  const orderDiff = orderDeadlineDate
    ? diffCalendarDaysIso(orderDeadlineDate, refToday)
    : null;
  if (orderDiff !== null) {
    minDiff = orderDiff;
    mostUrgentDate = orderDeadlineDate;
  }

  for (const ls of lineStatuses) {
    if (ls.isLineComplete || ls.daysDiff === null) continue;
    if (minDiff === null || ls.daysDiff < minDiff) {
      minDiff = ls.daysDiff;
      mostUrgentDate = ls.effectiveDate;
    }
  }

  if (minDiff === null) {
    return {
      urgency: 'none',
      isOverdue: false,
      isDueSoon: false,
      daysOverdue: 0,
      daysRemaining: null,
      orderDeadlineDate,
      effectiveDeadlineDate: '',
      label: 'No deadline',
      lineOverrideCount,
      overdueLineCount,
      lineStatuses,
    };
  }

  const evaluated = evaluateSingleDeadline(mostUrgentDate, false, refToday);
  const isOverdue = evaluated.urgency === 'overdue';
  const isDueSoon =
    evaluated.urgency === 'due_today' || evaluated.urgency === 'due_soon';

  return {
    urgency: evaluated.urgency,
    isOverdue,
    isDueSoon,
    daysOverdue: isOverdue ? Math.abs(minDiff) : 0,
    daysRemaining: minDiff >= 0 ? minDiff : 0,
    orderDeadlineDate,
    effectiveDeadlineDate: mostUrgentDate,
    label: evaluated.label,
    lineOverrideCount,
    overdueLineCount,
    lineStatuses,
  };
}

// =========================================================================
// Tawk.to Live Support Integration (Client Portals & Public Order Form)
// =========================================================================

export interface TawkIntegrationSettings {
  id: string;
  enabled: boolean;
  propertyId: string;
  widgetId: string;
  enableClientPortals: boolean;
  enablePublicOrderForm: boolean;
  autoIdentify: boolean;
  defaultTags: string[];
  updatedByName?: string;
  updatedByEmail?: string;
  updatedAt?: string;
}

export interface PublicTawkIntegrationSettings {
  enabled: boolean;
  propertyId: string;
  widgetId: string;
  enableClientPortals: boolean;
  enablePublicOrderForm: boolean;
  autoIdentify: boolean;
  defaultTags: string[];
}

export interface UpdateTawkIntegrationInput {
  enabled: boolean;
  propertyId: string;
  widgetId: string;
  enableClientPortals: boolean;
  enablePublicOrderForm: boolean;
  autoIdentify: boolean;
  defaultTags: string[];
}

export const DEFAULT_TAWK_INTEGRATION_SETTINGS: TawkIntegrationSettings = {
  id: 'default',
  enabled: false,
  propertyId: '',
  widgetId: '',
  enableClientPortals: true,
  enablePublicOrderForm: true,
  autoIdentify: true,
  defaultTags: [],
};

// Tawk.to Property IDs are 24-char Mongo ObjectId hex strings; Widget IDs are 4-40 char alphanumeric tokens (or 'default').
export const TAWK_PROPERTY_ID_REGEX = /^[a-fA-F0-9]{24}$/;
export const TAWK_WIDGET_ID_REGEX = /^[a-zA-Z0-9_-]{4,40}$/;

export function isValidTawkPropertyId(raw?: string | null): boolean {
  return TAWK_PROPERTY_ID_REGEX.test(String(raw || '').trim());
}

export function isValidTawkWidgetId(raw?: string | null): boolean {
  return TAWK_WIDGET_ID_REGEX.test(String(raw || '').trim());
}

export function isTawkIntegrationConfigured(
  config?: Pick<TawkIntegrationSettings, 'enabled' | 'propertyId' | 'widgetId'> | null
): boolean {
  return Boolean(
    config &&
      config.enabled &&
      isValidTawkPropertyId(config.propertyId) &&
      isValidTawkWidgetId(config.widgetId)
  );
}

/**
 * Extracts validated Property ID and Widget ID from either:
 *  - Direct Chat URL: https://tawk.to/chat/<propertyId>/<widgetId>
 *  - Embed URL:       https://embed.tawk.to/<propertyId>/<widgetId>
 *  - Full <script> embed snippet pasted straight from Tawk.to Administration
 *  - Bare "<propertyId>/<widgetId>" pair
 */
export function parseTawkSnippetOrUrl(
  rawInput: string
): { propertyId: string; widgetId: string } | null {
  const input = String(rawInput || '').trim();
  if (!input) return null;

  const urlMatch = input.match(
    /(?:embed\.tawk\.to|tawk\.to\/chat)\/([a-fA-F0-9]{24})\/([a-zA-Z0-9_-]{4,40})/i
  );
  if (urlMatch) {
    return { propertyId: urlMatch[1], widgetId: urlMatch[2] };
  }

  const pairMatch = input.match(
    /^([a-fA-F0-9]{24})[\s/,|]+([a-zA-Z0-9_-]{4,40})$/
  );
  if (pairMatch) {
    return { propertyId: pairMatch[1], widgetId: pairMatch[2] };
  }

  return null;
}

export function sanitizeTawkTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    const clean = String(entry || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-\s]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 32);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 12) break;
    }
  }
  return out;
}
