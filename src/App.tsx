/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Ban,
  BarChart3,
  Bell,
  Bookmark,
  BookOpen,
  Briefcase,
  Building2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Database,
  Factory,
  FileText,
  HardDrive,
  Hourglass,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Package,
  PackageCheck,
  PackagePlus,
  Plus,
  Search,
  ShieldCheck,
  StickyNote,
  Sun,
  Tag,
  Truck,
  UserCheck,
  Users,
  Warehouse,
  WifiOff,
  X,
} from 'lucide-react';
import {
  auth,
  clearGmailAccessToken,
  getGmailAccessToken,
  requestGmailSendAccessToken,
} from './firebase';
import {
  emitDbChange,
  getWhatsAppSessionToken,
  sendTypingIndicator,
  setWhatsAppSessionToken,
  startRealtimeSync,
  subscribeInboxMessageDeltas,
  subscribeInboxReadReceipts,
  subscribeInboxTyping,
  subscribeOnlinePresence,
  subscribeUserNotificationEvents,
} from './services/dbClient';
import { syncActiveStaffRolesToFirestoreOnce } from './services/inboxRealtimeService';
import {
  acceptDraftOrderAtomic,
  appendOperationChatMessageRecord,
  appendOrderMessageRecord,
  appendSupportTicketAttachments,
  appendPackingSlipMessageRecord,
  appendSupportTicketReply,
  assignPartyToAgent,
  bulkImportCatalogItems,
  bulkImportParties,
  changeLoomRunningQuality,
  createAgentRecord,
  createBaleMovementRecord,
  createBookmarkTagRecord,
  createCatalogItemRecord,
  createDutyAssignmentAtomic,
  createLoomBundleRecord,
  createLoomProductionLog,
  createLoomProductionLogsBatch,
  createLoomRecord,
  createMasterRecord,
  createOperationChatRecord,
  createPackingSlipAtomic,
  createPartyRecord,
  createPricelistAtomic,
  createPurchaseEntryAtomic,
  createPurchaseOrderAtomic,
  createSalesOrderAtomic,
  createSupportTicketRecord,
  createTaskListRecord,
  createTaskRecord,
  createUserNoteRecord,
  createVendorRecord,
  createWarpBeamAtomic,
  deleteAccessPolicyRecord,
  deleteAgentRecord,
  deleteBaleMovementRecord,
  deleteBookmarkTagRecord,
  deleteCatalogItemRecord,
  deleteDutyAssignmentRecord,
  deleteLoomBundleRecord,
  deleteLoomProductionLog,
  deleteLoomRecord,
  deleteMasterRecord,
  deleteOrderRecord,
  deletePackingSlipRecord,
  deletePartyRecord,
  deletePricelistRecord,
  deletePurchaseEntryRecord,
  deletePurchaseOrderRecord,
  deleteStaffRoleAssignment,
  deleteSupportTicketRecord,
  deleteTaskListRecord,
  deleteTaskRecord,
  deleteUserNoteRecord,
  deleteVendorRecord,
  deleteWarpBeamRecord,
  editSalesOrderAsSuperAdmin,
  ensureUserProfile,
  fetchInboxReadReceipts,
  fetchMyWorkforceScorecard,
  finalisePurchaseChalan,
  issueWarpBeamToLoom,
  lookupWorkforceByStaffCode,
  markAllNotificationsRead,
  markInboxThreadRead,
  reconcilePartyOrderAllocations,
  registerAgentSelfSignup,
  removeOrderBookmarkRecord,
  resolveSupportTicketByParty,
  resolveUserRole,
  saveAccessPolicyRecord,
  saveAttendanceBatch,
  saveManufacturingUnitsBatch,
  saveOrderBookmarkRecord,
  saveTawkIntegrationSettings,
  setNotificationReadStatus,
  subscribeAgents,
  subscribeAllAccessPolicies,
  subscribeAttendanceRecords,
  subscribeBaleMovements,
  subscribeBookmarkTags,
  subscribeDutyAssignmentCounter,
  subscribeDutyAssignments,
  subscribeGlobalCounter,
  subscribeItems,
  subscribeLoomBundles,
  subscribeLoomProductionLogs,
  subscribeLooms,
  subscribeManufacturingUnits,
  subscribeOperationChats,
  subscribeOrderBookmarks,
  subscribeOrders,
  subscribePackingAllocations,
  restoreScrappedSalesOrder,
  scrapOrCancelSalesOrder,
  subscribePackingSlipCounter,
  subscribePackingSlips,
  subscribeParties,
  subscribePricelistCounter,
  subscribePricelists,
  subscribePurchaseCounter,
  subscribePurchaseOrderCounter,
  subscribePurchaseOrders,
  subscribePurchases,
  subscribeStaffRoles,
  subscribeTaskLists,
  subscribeTasks,
  subscribeTawkIntegrationSettings,
  subscribeTickets,
  subscribeToMasters,
  subscribeUserEffectivePolicies,
  subscribeUserNotes,
  subscribeUserNotificationPreferences,
  subscribeUserNotifications,
  subscribeVendors,
  subscribeWarpBeamCounter,
  subscribeWarpBeams,
  subscribeWorkspaceUsers,
  syncSalesOrderFromDeliveredPackingSlips,
  toggleManufacturingUnitActive,
  toggleMasterPortalAccess,
  toggleStaffRoleActive,
  toggleTaskCompletionRecord,
  triageTaskRecord,
  updateAgentRecord,
  updateBaleMovementRecord,
  updateBaleMovementStatus,
  updateBookmarkTagRecord,
  updateCatalogItemBadgeRecord,
  updateCatalogItemCodeRecord,
  updateCatalogItemRecord,
  updateCatalogItemStatusRecord,
  updateCurrentUserUsername,
  updateDutyAssignmentRecord,
  updateDutyAssignmentStatus,
  updateLoomBundleRecord,
  updateLoomProductionLog,
  updateLoomRecord,
  updateLoomStatus,
  updateMasterRecord,
  updateMasterRecordStatus,
  updateOperationChatStatusRecord,
  updateOrderDeadlineRecord,
  updateOrderFulfillment,
  updatePackingSlipRecord,
  updatePackingSlipStakeholdersRecord,
  updatePartyAccountStatus,
  updatePartyWithPortalSync,
  updatePricelistRecord,
  updatePricelistStatus,
  updatePurchaseAttachmentsAndInvoice,
  updatePurchaseEntryRecord,
  updatePurchaseOrderRecord,
  updatePurchaseOrderStatus,
  updateSupportTicketAdminFields,
  updateSupportTicketStatus,
  updateTaskListRecord,
  updateTaskRecord,
  updateUserNoteRecord,
  updateUserNotificationPreferences,
  updateVendorStatus,
  updateVendorWithPortalSync,
  updateWarpBeamRecord,
  updateWarpBeamStatus,
  upsertStaffRoleAssignment,
} from './services/firestoreService';
import { importLegacyFirestoreData } from './services/firestoreMigrationService';
import {
  AccessPolicyRecord,
  Agent,
  AgentFormPayload,
  AgentSelfSignupPayload,
  AttendanceRecord,
  AttendanceUpsertItem,
  AuditLogEntry,
  AuditPackPrintPayload,
  BaleMovement,
  AutoAllocationStrategy,
  BookmarkColorKey,
  BookmarkTag,
  buildLineDispatchEntry,
  buildWaitingItemGroups,
  CatalogItem,
  computeOrderMetrics,
  CreateTaskInput,
  CreateTaskListInput,
  CreateTicketInput,
  CurrencyCode,
  DEFAULT_MANUFACTURING_UNITS,
  DispatchAlertLogRecord,
  DispatchAlertRules,
  DispatchReferenceInput,
  DutyAssignment,
  DutyPrefillContext,
  formatAltQty,
  formatDispatchTimelineNote,
  formatMoney,
  getLocalIsoDate,
  getOrderScrappedMetrics,
  GlobalCounter,
  GOVERNED_USER_TYPE_META,
  InboxLiveChannel,
  InboxReadReceipt,
  InboxTypingSignal,
  isAdminOrAbove,
  isDndCurrentlyActive,
  isStaffRole,
  isValidEmailAddress,
  isValidGmailAddress,
  ItemStatus,
  LoomBundle,
  LoomProductionLog,
  LoomRecord,
  ManufacturingUnitConfig,
  MasterRecord,
  MyDayReminderDraft,
  normalizeItemBadge,
  normalizeItemStatus,
  OnlinePresenceUser,
  OperationChatParticipant,
  OperationChatStatus,
  OperationChatThread,
  OrderBookmark,
  OrderDeliverySyncSummary,
  OrderFilterState,
  OrderLineItem,
  PackingAllocation,
  PackingSlip,
  PackingSlipCopyMode,
  PackingSlipStakeholder,
  Party,
  PortalSelection,
  Pricelist,
  PurchaseEntry,
  PurchaseOrder,
  RecordAuditInput,
  RestoreOrderPayload,
  resolveEffectiveAccess,
  resolveGovernedUserType,
  resolveTaskSmartBucket,
  ROLE_LABELS,
  SalesOrder,
  ScrapOrderPayload,
  StaffRoleAssignment,
  SuperAdminOrderEditPayload,
  SupportTicket,
  DEFAULT_TAWK_INTEGRATION_SETTINGS,
  isTawkIntegrationConfigured,
  TaskItem,
  TaskLinkedEntityType,
  TaskList,
  TaskTriageAction,
  TawkIntegrationSettings,
  TicketPriority,
  TicketStatus,
  UpdateNotificationPreferencesInput,
  UpdateTaskInput,
  UpdateTaskListInput,
  UpdateTawkIntegrationInput,
  WaitingItemGroup,
  UserNote,
  UserNotification,
  UserNotificationPreferences,
  UserProfile,
  Vendor,
  WarpBeam,
  WORKFORCE_MASTER_CATEGORIES,
  WorkforcePortalScorecardPayload,
  WorkspaceView,
} from './types';
import { AccessControlView } from './components/AccessControlView';
import { AgentDashboardView } from './components/AgentDashboardView';
import { AgentsView } from './components/AgentsView';
import { AttendanceView } from './components/AttendanceView';
import { AuditReasonModal } from './components/AuditReasonModal';
import { AuditTrailsView } from './components/AuditTrailsView';
import { BackupRecoveryView } from './components/BackupRecoveryView';
import { OfflineSnapshotModal } from './components/OfflineSnapshotModal';
import { fetchServerBackupSnapshot } from './services/backupService';
import type { BackupArchive } from './utils/backupSchema';
import {
  clearLocalBackupSnapshot,
  downloadBackupOfflineHtml,
  formatBackupReadableTime,
  loadLocalBackupSnapshot,
  readLocalBackupMeta,
  saveLocalBackupSnapshot,
  type LocalBackupMeta,
} from './utils/backupEngine';
import {
  AgentStatusGate,
  AuthGate,
  PendingClientActivation,
  type WhatsAppAuthResult,
} from './components/AuthGate';
import {
  BalanceDueReportModal,
  BalanceStatementPrintPayload,
} from './components/BalanceDueReportModal';
import { BookmarkOrderModal } from './components/BookmarkOrderModal';
import { BookmarksView } from './components/BookmarksView';
import {
  BaleMovementView,
  DaybookPrintPayload,
} from './components/BaleMovementView';
import { ClientPortalChatbot } from './components/ClientPortalChatbot';
import { DashboardView } from './components/DashboardView';
import { DutyAssignmentView } from './components/DutyAssignmentView';
import { EditSalesOrderModal } from './components/EditSalesOrderModal';
import { EmailInvitationModal } from './components/EmailInvitationModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EmailInvitationDraft } from './services/emailInviteService';
import { FloatingInboxHub } from './components/FloatingInboxHub';
import {
  CommandResultItem,
  GlobalCommandPalette,
} from './components/GlobalCommandPalette';
import {
  ItemProfileDrawer,
  ItemProfileRef,
  ResolvedItemProfile,
} from './components/ItemProfileDrawer';
import { ItemsView } from './components/ItemsView';
import { LoomManagementView } from './components/LoomManagementView';
import { MastersView } from './components/MastersView';
import { MyDayTasksView } from './components/MyDayTasksView';
import { MyNotesDrawer } from './components/MyNotesDrawer';
import { NewActionMenu, QuickCreateVoucherKind } from './components/NewActionMenu';
import { NewOrderDrawer } from './components/NewOrderDrawer';
import { NewTicketModal } from './components/NewTicketModal';
import { NotificationCenterPopover } from './components/NotificationCenterPopover';
import { OrderDetailDrawer } from './components/OrderDetailDrawer';
import { OrdersView } from './components/OrdersView';
import { PackingSlipsView } from './components/PackingSlipsView';
import { PartiesView } from './components/PartiesView';
import { PartyProfileDrawer } from './components/PartyProfileDrawer';
import { PricelistsView } from './components/PricelistsView';
import { ClientItemCatalogueView } from './components/ClientItemCatalogueView';
import { PublicItemCatalogueView } from './components/PublicItemCatalogueView';
import { PublicPartyOrderFormView } from './components/PublicPartyOrderFormView';
import {
  QuickAddTaskModal,
  TaskStaffAssigneeOption,
} from './components/QuickAddTaskModal';
import {
  QuickCreateMasterKind,
  QuickCreateMasterModal,
} from './components/QuickCreateMasterModal';
import { ReportsView } from './components/ReportsView';
import { RestoreScrappedOrderModal } from './components/RestoreScrappedOrderModal';
import { ScrapOrderModal } from './components/ScrapOrderModal';
import { ScrappedOrdersView } from './components/ScrappedOrdersView';
import { ShareOrderFormModal } from './components/ShareOrderFormModal';
import {
  MorningBriefingButton,
  MorningBriefingModal,
} from './components/MorningBriefingModal';
import { TopMenuBar, TopNavSection } from './components/TopMenuBar';
import {
  buildMorningDigestForStaff,
  buildWorkingStaffTargets,
  MorningDigestDataSource,
} from './utils/morningDigest';
import { SupplyView } from './components/SupplyView';
import {
  notifyTawkTicketRaised,
  openTawkSupportWithContext,
  type TawkSupportContext,
  TawkWidgetController,
} from './components/TawkWidgetController';
import { TicketsView } from './components/TicketsView';
import { VendorsPurchasesView } from './components/VendorsPurchasesView';
import { VoucherQuickAction } from './components/VoucherActionButton';
import { VoucherPreviewModal } from './components/VoucherPreviewModal';
import {
  WaitingListExportAction,
  WaitingListView,
} from './components/WaitingListView';
import { WarpManagementView } from './components/WarpManagementView';
import { WhatsAppSendDrawer } from './components/WhatsAppSendDrawer';
import { WorkforceScorecardView } from './components/WorkforceScorecardView';
import { DispatchAlertsView } from './components/DispatchAlertsView';
import {
  computeLiveDispatchAlerts,
  DEFAULT_DISPATCH_ALERT_RULES,
  recordDispatchAlertLog,
  sendDispatchAlertViaGmail,
  subscribeDispatchAlertLogs,
  subscribeDispatchAlertRules,
  triggerAutoAlertIfEnabled,
  type LiveDispatchAlert,
} from './services/dispatchAlertsService';
import { GmailAuthExpiredError } from './services/emailInviteService';
import {
  ActiveVoucherPayload,
  getVoucherMeta,
} from './services/voucherExportService';
import {
  computeFieldChanges,
  recordAuditEvent,
  sanitizeSpreadsheetCell,
  subscribeAuditLogs,
} from './services/auditService';
import {
  exportOrdersExcel,
  exportWaitingListCSV,
  exportWaitingListExcel,
} from './services/reportExportService';
import {
  loadHidePricesPreference,
  resolveEffectiveHidePrices,
} from './utils/reportPriceVisibility';
import {
  buildMentionDirectory,
  normalizeUsername,
  OFFICE_MENTION_CHANNELS,
  suggestUsername,
} from './utils/mentions';
import {
  ChristmasFairyLights,
  ChristmasGreetingCue,
  ChristmasSnowfall,
} from './components/ChristmasEffects';
import { useChristmasSeason } from './utils/christmasSeason';
import {
  playMentionAlertChime,
  playReplyNotificationChime,
  syncBlackberryTabIndicator,
} from './utils/inboxAlerts';

interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

interface PendingAuditPrompt {
  title: string;
  targetSummary: string;
  actionLabel: string;
  tone: 'danger' | 'warning';
  presets?: string[];
  onConfirm: (reason: string) => Promise<void>;
  resolve: () => void;
}

function WorkspaceApp() {
  const isChristmasSeason = useChristmasSeason();
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<WorkspaceView>('dashboard');
  const showDashboardChristmas = isChristmasSeason && activeView === 'dashboard';
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Live Data & Error State
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [agentsLoaded, setAgentsLoaded] = useState(false);
  const [partiesLoaded, setPartiesLoaded] = useState(false);
  const [vendorsLoaded, setVendorsLoaded] = useState(false);
  const [counter, setCounter] = useState<GlobalCounter>({
    nextGlobalSeq: 1001,
    prefix: 'SO',
  });
  const [packingCounter, setPackingCounter] = useState<GlobalCounter>({
    nextGlobalSeq: 1001,
    prefix: 'PS',
  });
  const [purchaseCounter, setPurchaseCounter] = useState<GlobalCounter>({
    nextGlobalSeq: 1001,
    prefix: 'PUR',
  });
  const [purchaseOrderCounter, setPurchaseOrderCounter] = useState<GlobalCounter>({
    nextGlobalSeq: 1001,
    prefix: 'PO',
  });
  const [warpBeamCounter, setWarpBeamCounter] = useState<GlobalCounter>({
    nextGlobalSeq: 1001,
    prefix: 'BM',
  });
  const [pricelistCounter, setPricelistCounter] = useState<GlobalCounter>({
    nextGlobalSeq: 1001,
    prefix: 'PL',
  });
  const [dutyCounter, setDutyCounter] = useState<GlobalCounter>({
    nextGlobalSeq: 1001,
    prefix: 'DTY',
  });
  const [agents, setAgents] = useState<Agent[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [packingSlips, setPackingSlips] = useState<PackingSlip[]>([]);
  const [packingAllocations, setPackingAllocations] = useState<PackingAllocation[]>([]);
  const [baleMovements, setBaleMovements] = useState<BaleMovement[]>([]);
  const [dispatchAlertRules, setDispatchAlertRules] = useState<DispatchAlertRules>(
    DEFAULT_DISPATCH_ALERT_RULES
  );
  const [dispatchAlertLogs, setDispatchAlertLogs] = useState<DispatchAlertLogRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [staffRoles, setStaffRoles] = useState<StaffRoleAssignment[]>([]);
  const [workspaceUsers, setWorkspaceUsers] = useState<UserProfile[]>([]);
  const [masterRecords, setMasterRecords] = useState<MasterRecord[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [purchases, setPurchases] = useState<PurchaseEntry[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [manufacturingUnits, setManufacturingUnits] = useState<
    ManufacturingUnitConfig[]
  >(() => [...DEFAULT_MANUFACTURING_UNITS]);
  const [looms, setLooms] = useState<LoomRecord[]>([]);
  const [loomBundles, setLoomBundles] = useState<LoomBundle[]>([]);
  const [loomProductionLogs, setLoomProductionLogs] = useState<
    LoomProductionLog[]
  >([]);
  const [warpBeams, setWarpBeams] = useState<WarpBeam[]>([]);
  const [pricelists, setPricelists] = useState<Pricelist[]>([]);
  const [dutyAssignments, setDutyAssignments] = useState<DutyAssignment[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [operationChats, setOperationChats] = useState<OperationChatThread[]>([]);
  const [readReceiptsByThread, setReadReceiptsByThread] = useState<
    Record<string, InboxReadReceipt[]>
  >({});
  const [onlineUsers, setOnlineUsers] = useState<OnlinePresenceUser[]>([]);
  const [typingByThread, setTypingByThread] = useState<
    Record<string, InboxTypingSignal[]>
  >({});
  const [publicWorkforceSession, setPublicWorkforceSession] = useState<{
    staffCode: string;
    passcode: string;
    payload: WorkforcePortalScorecardPayload;
  } | null>(null);
  const [publicWorkforceLoading, setPublicWorkforceLoading] = useState(false);
  const [gmailWorkforceScorecard, setGmailWorkforceScorecard] =
    useState<WorkforcePortalScorecardPayload | null>(null);
  const [gmailWorkforceChecked, setGmailWorkforceChecked] = useState(false);
  const [gmailWorkforceLoading, setGmailWorkforceLoading] = useState(false);
  const [previewAuthGate, setPreviewAuthGate] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('preview');
      return mode === 'login' || mode === 'auth' || mode === 'client-login';
    } catch {
      return false;
    }
  });
  const [taskLists, setTaskLists] = useState<TaskList[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [quickAddTaskOpen, setQuickAddTaskOpen] = useState(false);
  const [quickAddTaskDraft, setQuickAddTaskDraft] =
    useState<MyDayReminderDraft | null>(null);
  const [userNotes, setUserNotes] = useState<UserNote[]>([]);
  const [userNotesLoading, setUserNotesLoading] = useState(false);
  const [myNotesOpen, setMyNotesOpen] = useState(false);
  const [morningBriefingOpen, setMorningBriefingOpen] = useState(false);
  const [morningBriefingReviewedNonce, setMorningBriefingReviewedNonce] =
    useState(0);
  const [highlightNoteId, setHighlightNoteId] = useState<string | null>(null);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [focusDutyId, setFocusDutyId] = useState<string | null>(null);
  const [inboxExternalThreadKey, setInboxExternalThreadKey] = useState<string | null>(null);
  const [userNotifications, setUserNotifications] = useState<UserNotification[]>([]);
  const [userNotificationsLoading, setUserNotificationsLoading] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationPrefs, setNotificationPrefs] = useState<UserNotificationPreferences>({
    id: '',
    userUid: '',
    userEmail: '',
    muted: false,
    mentionsOnly: false,
    dndMode: 'off',
    dndUntil: null,
  });
  const notificationPrefsRef = useRef<UserNotificationPreferences>(notificationPrefs);
  useEffect(() => {
    notificationPrefsRef.current = notificationPrefs;
  }, [notificationPrefs]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [accessPolicies, setAccessPolicies] = useState<AccessPolicyRecord[]>([]);
  const [tawkSettings, setTawkSettings] = useState<TawkIntegrationSettings>({
    ...DEFAULT_TAWK_INTEGRATION_SETTINGS,
  });
  const [effectivePolicyDocs, setEffectivePolicyDocs] = useState<{
    rolePolicy: AccessPolicyRecord | null;
    userOverride: AccessPolicyRecord | null;
  }>({ rolePolicy: null, userOverride: null });
  const [dutyPrefillContext, setDutyPrefillContext] =
    useState<DutyPrefillContext | null>(null);
  const [importingLegacyData, setImportingLegacyData] = useState(false);
  const [subscriptionRefreshKey, setSubscriptionRefreshKey] = useState(0);
  const [bookmarkTags, setBookmarkTags] = useState<BookmarkTag[]>([]);
  const [orderBookmarks, setOrderBookmarks] = useState<OrderBookmark[]>([]);
  const [bookmarkModalOrder, setBookmarkModalOrder] = useState<SalesOrder | null>(null);
  const [scrapModalOrder, setScrapModalOrder] = useState<SalesOrder | null>(null);
  const [restoreModalOrder, setRestoreModalOrder] = useState<SalesOrder | null>(null);

  // Modals, Drawers & Filters
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [newOrderInitialPartyId, setNewOrderInitialPartyId] = useState<string | null>(null);
  const [shareOrderLinkModal, setShareOrderLinkModal] = useState<{
    open: boolean;
    partyId?: string;
  }>({ open: false });
  const [clientChatOpen, setClientChatOpen] = useState(false);
  const [inboxHubOpen, setInboxHubOpen] = useState(false);
  const [selectedPartyProfileId, setSelectedPartyProfileId] = useState<string | null>(null);
  const [selectedItemProfileRef, setSelectedItemProfileRef] = useState<ItemProfileRef | null>(null);
  const [quickVoucherMenuOpen, setQuickVoucherMenuOpen] = useState(false);
  const [quickCreateMasterKind, setQuickCreateMasterKind] =
    useState<QuickCreateMasterKind | null>(null);
  const quickVoucherMenuRef = useRef<HTMLDivElement | null>(null);
  const [quickCreateVoucher, setQuickCreateVoucher] = useState<{
    kind:
      | 'purchase_order'
      | 'purchase_entry'
      | 'packing_slip'
      | 'bale_movement'
      | 'pricelist'
      | 'warp_beam'
      | 'duty_assignment';
    nonce: number;
  } | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [packingPrefillOrder, setPackingPrefillOrder] =
    useState<SalesOrder | null>(null);
  const [newTicketModal, setNewTicketModal] = useState<{
    open: boolean;
    partyId?: string;
    orderRef?: string;
  }>({ open: false });
  const [orderFilters, setOrderFilters] = useState<OrderFilterState>({
    search: '',
    status: 'ALL',
    partyId: 'ALL',
  });
  const [waitingSearch, setWaitingSearch] = useState('');
  const [supplySearch, setSupplySearch] = useState('');
  const [activeVoucher, setActiveVoucher] = useState<{
    payload: ActiveVoucherPayload;
    action: VoucherQuickAction;
  } | null>(null);
  const [whatsappVoucher, setWhatsappVoucher] =
    useState<ActiveVoucherPayload | null>(null);
  const [auditPrompt, setAuditPrompt] = useState<PendingAuditPrompt | null>(null);
  const [pendingEmailInvite, setPendingEmailInvite] =
    useState<EmailInvitationDraft | null>(null);
  const [packingQrMode, setPackingQrMode] = useState<'details' | 'link'>(
    'details'
  );
  const [initialSlipIdFromUrl, setInitialSlipIdFromUrl] = useState<
    string | null
  >(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [balanceReportModal, setBalanceReportModal] = useState<{
    open: boolean;
    partyId?: string;
  }>({ open: false });
  const [balePrefillSlip, setBalePrefillSlip] = useState<PackingSlip | null>(
    null
  );
  const [baleInitialSearch, setBaleInitialSearch] = useState<string>('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [localBackupMeta, setLocalBackupMeta] = useState<LocalBackupMeta | null>(() =>
    readLocalBackupMeta()
  );
  const [offlineViewerOpen, setOfflineViewerOpen] = useState(false);
  const [offlineViewerArchive, setOfflineViewerArchive] = useState<BackupArchive | null>(
    null
  );

  const pushToast = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const logAudit = useCallback(
    (input: RecordAuditInput, actorOverride?: UserProfile | null) => {
      const actor = actorOverride ?? profile;
      if (!actor) return;
      void recordAuditEvent(actor, input);
    },
    [profile]
  );

  const requestAuditedAction = useCallback(
    (opts: {
      title: string;
      targetSummary: string;
      actionLabel: string;
      tone?: 'danger' | 'warning';
      presets?: string[];
      run: (reason: string) => Promise<void>;
    }) => {
      return new Promise<void>((resolve) => {
        setAuditPrompt({
          title: opts.title,
          targetSummary: opts.targetSummary,
          actionLabel: opts.actionLabel,
          tone: opts.tone ?? 'danger',
          presets: opts.presets,
          onConfirm: opts.run,
          resolve,
        });
      });
    },
    []
  );

  // Resolve authenticated Firebase user to a UserProfile
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (getWhatsAppSessionToken()) {
          setAuthReady(true);
          return;
        }
        clearGmailAccessToken();
        setPendingEmailInvite(null);
        setFirebaseUser(null);
        setProfile(null);
        setAgents([]);
        setParties([]);
        setItems([]);
        setOrders([]);
        setPackingSlips([]);
        setBaleMovements([]);
        setTickets([]);
        setStaffRoles([]);
        setWorkspaceUsers([]);
        setMasterRecords([]);
        setVendors([]);
        setPurchases([]);
        setPurchaseOrders([]);
        setManufacturingUnits([...DEFAULT_MANUFACTURING_UNITS]);
        setLooms([]);
        setLoomProductionLogs([]);
        setWarpBeams([]);
        setPricelists([]);
        setDutyAssignments([]);
        setAttendanceRecords([]);
        setGmailWorkforceScorecard(null);
        setGmailWorkforceChecked(false);
        setAuditLogs([]);
        setAuditPrompt(null);
        setAgentsLoaded(false);
        setPartiesLoaded(false);
        setVendorsLoaded(false);
        setAuthReady(true);
        return;
      }

      try {
        const verifiedRole = await resolveUserRole(user);
        const savedPrefRaw = sessionStorage.getItem('orderbook_portal_pref');
        const savedPortal: PortalSelection =
          savedPrefRaw === 'vendor'
            ? 'vendor'
            : savedPrefRaw === 'agent'
            ? 'agent'
            : savedPrefRaw === 'client'
            ? 'client'
            : savedPrefRaw === 'workforce'
            ? 'workforce'
            : savedPrefRaw === 'staff' || savedPrefRaw === 'admin'
            ? 'staff'
            : isStaffRole(verifiedRole)
            ? 'staff'
            : 'client';

        const email = (user.email || '').toLowerCase();
        if (
          (savedPortal === 'client' ||
            savedPortal === 'vendor' ||
            savedPortal === 'agent' ||
            (savedPortal === 'workforce' && !isStaffRole(verifiedRole))) &&
          !isValidGmailAddress(email)
        ) {
          await signOut(auth);
          setAuthError(
            `${
              savedPortal === 'vendor'
                ? 'Vendor Portal'
                : savedPortal === 'agent'
                ? 'Agent Portal'
                : savedPortal === 'workforce'
                ? 'Workforce Portal'
                : 'Client Portal'
            } requires a verified @gmail.com Google account.`
          );
          setAuthReady(true);
          return;
        }

        const resolvedProfile = await ensureUserProfile(user, savedPortal);
        setFirebaseUser(user);
        setProfile(resolvedProfile);
        if (savedPortal === 'vendor') {
          setActiveView('purchases');
        } else if (savedPortal === 'workforce' && isStaffRole(verifiedRole)) {
          setActiveView('attendance');
        }
        setAuthError(null);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to load workspace profile.'
        );
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  const handleAuthComplete = useCallback(
    async (
      user: User,
      requestedPortal?: PortalSelection,
      companyName?: string,
      currency?: CurrencyCode,
      agentSignup?: AgentSelfSignupPayload
    ) => {
      const verifiedRole = await resolveUserRole(user);
      const effectivePortal: PortalSelection =
        requestedPortal ?? (isStaffRole(verifiedRole) ? 'staff' : 'client');
      sessionStorage.setItem('orderbook_portal_pref', effectivePortal);

      if (requestedPortal === 'staff' && !isStaffRole(verifiedRole)) {
        await signOut(auth);
        throw new Error(
          `The account ${user.email} does not have active Staff access yet. Ask an Admin to enable access for your Google account.`
        );
      }

      const resolved = await ensureUserProfile(
        user,
        effectivePortal,
        companyName || 'Thakur Handloom',
        currency || 'INR'
      );

      if (effectivePortal === 'agent' && agentSignup) {
        await registerAgentSelfSignup(user, agentSignup);
      }

      setFirebaseUser(user);
      setProfile(resolved);
      setActiveView(
        effectivePortal === 'vendor'
          ? 'purchases'
          : effectivePortal === 'workforce' && isStaffRole(verifiedRole)
          ? 'attendance'
          : 'dashboard'
      );
      void recordAuditEvent(resolved, {
        module: 'Auth & 2FA',
        action: 'AUTH_LOGIN',
        severity: 'info',
        entityType: 'Session',
        entityId: resolved.uid,
        entityRef: resolved.email,
        summary: `Signed in with Google (${ROLE_LABELS[resolved.role]})`,
      });
    },
    []
  );

  const handleWhatsAppAuthComplete = useCallback(
    async (result: WhatsAppAuthResult) => {
      clearGmailAccessToken();
      setWhatsAppSessionToken(result.token);
      sessionStorage.setItem('orderbook_portal_pref', result.portal);

      const sessionUser = {
        uid: result.user.uid,
        email: result.user.email,
        displayName: result.user.displayName,
        emailVerified: true,
        phoneNumber: result.user.phoneNumber || result.phone,
        photoURL: null,
      } as unknown as User;

      setFirebaseUser(sessionUser);
      setProfile(result.profile);
      setAuthError(null);
      setActiveView(
        result.portal === 'vendor'
          ? 'purchases'
          : result.portal === 'workforce' && isStaffRole(result.profile.role)
          ? 'attendance'
          : 'dashboard'
      );
      const isMojoAuthLogin = result.authProvider === 'mojoauth';
      const isClientCodeLogin = !isMojoAuthLogin && Boolean(result.partyCode);
      void recordAuditEvent(result.profile, {
        module: 'Auth & 2FA',
        action: 'AUTH_LOGIN',
        severity: 'info',
        entityType: 'Session',
        entityId: result.profile.uid,
        entityRef: isMojoAuthLogin
          ? result.profile.email || result.phone
          : isClientCodeLogin
          ? result.partyCode || result.profile.email
          : result.phone || result.profile.email,
        summary: isMojoAuthLogin
          ? `Signed in via MojoAuth (${result.profile.email || result.phone}) · ${result.portal.toUpperCase()} portal (${ROLE_LABELS[result.profile.role]})`
          : isClientCodeLogin
          ? `Signed in via Client Code (${result.partyCode}) · CLIENT portal (${ROLE_LABELS[result.profile.role]})`
          : `Signed in via WhatsApp (${result.phone}) · ${result.portal.toUpperCase()} portal (${ROLE_LABELS[result.profile.role]})`,
      });
    },
    []
  );

  // Subscribe to Sales Agents registry first so Agent Portal identity resolves cleanly
  useEffect(() => {
    if (!firebaseUser || !profile) return;
    setAgentsLoaded(false);
    const unsub = subscribeAgents(
      profile.role,
      profile.email,
      (list) => {
        setAgents(list);
        setAgentsLoaded(true);
      },
      (err) => {
        pushToast(err.message, 'error');
        setAgentsLoaded(true);
      }
    );
    return () => unsub();
  }, [firebaseUser, profile, subscriptionRefreshKey, pushToast]);

  const ownAgentRecord = useMemo(() => {
    if (!profile || profile.role !== 'client') return null;
    const cleanEmail = (profile.email || '').trim().toLowerCase();
    return (
      agents.find((a) => a.portalGmail.trim().toLowerCase() === cleanEmail) ||
      null
    );
  }, [profile, agents]);

  const isAgentPortal =
    profile?.role === 'client' &&
    Boolean(
      ownAgentRecord &&
        ownAgentRecord.approvalStatus === 'Active' &&
        ownAgentRecord.portalEnabled
    );

  const isPendingOrSuspendedAgent =
    profile?.role === 'client' && Boolean(ownAgentRecord) && !isAgentPortal;

  // Keep real-time WebSocket / SSE push sync active for the signed-in session
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    return startRealtimeSync();
  }, [firebaseUser?.uid]);

  // Live Inbox delta patching, read receipts, online presence, and typing signals
  useEffect(() => {
    if (!firebaseUser?.uid || !profile) {
      setReadReceiptsByThread({});
      setOnlineUsers([]);
      setTypingByThread({});
      return;
    }

    let cancelled = false;
    const typingExpiryTimers = new Map<string, number>();

    const clearTypingFor = (threadKey: string, uid: string) => {
      const timerKey = `${threadKey}::${uid}`;
      const existing = typingExpiryTimers.get(timerKey);
      if (existing !== undefined) {
        window.clearTimeout(existing);
        typingExpiryTimers.delete(timerKey);
      }
      setTypingByThread((prev) => {
        const list = prev[threadKey];
        if (!list || list.length === 0) return prev;
        const filtered = list.filter((s) => s.uid !== uid);
        if (filtered.length === list.length) return prev;
        const next = { ...prev };
        if (filtered.length > 0) next[threadKey] = filtered;
        else delete next[threadKey];
        return next;
      });
    };

    const upsertReceipt = (receipt: InboxReadReceipt) => {
      setReadReceiptsByThread((prev) => {
        const list = prev[receipt.threadKey] || [];
        const nextList = [
          ...list.filter((r) => r.readerUid !== receipt.readerUid),
          receipt,
        ];
        return { ...prev, [receipt.threadKey]: nextList };
      });
    };

    // Hydrate persisted read receipts once per authenticated session
    void fetchInboxReadReceipts()
      .then((rows) => {
        if (cancelled) return;
        const grouped: Record<string, InboxReadReceipt[]> = {};
        for (const row of rows) {
          const arr = grouped[row.threadKey] || [];
          arr.push(row);
          grouped[row.threadKey] = arr;
        }
        setReadReceiptsByThread(grouped);
      })
      .catch(() => {
        // Non-blocking: live receipts still arrive over WebSocket/SSE
      });

    const unsubReceipts = subscribeInboxReadReceipts(upsertReceipt);
    const unsubPresence = subscribeOnlinePresence((users) => {
      if (!cancelled) setOnlineUsers(users);
    });

    const unsubTyping = subscribeInboxTyping((sig) => {
      if (cancelled || !sig.threadKey || sig.uid === profile.uid) return;
      if (!sig.isTyping) {
        clearTypingFor(sig.threadKey, sig.uid);
        return;
      }
      const timerKey = `${sig.threadKey}::${sig.uid}`;
      const prevTimer = typingExpiryTimers.get(timerKey);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      typingExpiryTimers.set(
        timerKey,
        window.setTimeout(() => {
          clearTypingFor(sig.threadKey, sig.uid);
        }, 4500)
      );
      setTypingByThread((prev) => {
        const list = prev[sig.threadKey] || [];
        const filtered = list.filter((s) => s.uid !== sig.uid);
        return { ...prev, [sig.threadKey]: [...filtered, sig] };
      });
    });

    // In-place idempotent delta patching: appends new messages without reloading full collections
    const unsubDeltas = subscribeInboxMessageDeltas((delta) => {
      if (cancelled) return;

      if (delta.senderUid) {
        clearTypingFor(delta.threadKey, delta.senderUid);
      }

      const m = delta.message;
      const incomingText = (m.text || '').trim();
      const incomingIso = m.sentAtIso || delta.updatedAtIso;

      if (delta.channel === 'order') {
        setOrders((prev) => {
          const idx = prev.findIndex((o) => o.id === delta.entityId);
          if (idx === -1) {
            window.setTimeout(
              () => emitDbChange(['orders'], { fromRemote: true }),
              0
            );
            return prev;
          }
          const target = prev[idx];
          const existing = Array.isArray(target.messages) ? target.messages : [];
          const tail = existing.slice(-8);
          const isDup = tail.some(
            (em) =>
              (em.sentAtIso && incomingIso && em.sentAtIso === incomingIso && (em.text || '').trim() === incomingText) ||
              ((em.text || '').trim() === incomingText &&
                (em.sender || '').trim().toLowerCase() === (m.sender || '').trim().toLowerCase() &&
                em.time === m.time)
          );
          if (isDup) return prev;
          const next = [...prev];
          next[idx] = {
            ...target,
            messages: [
              ...existing,
              {
                sender: m.sender,
                senderUsername: m.senderUsername,
                role: m.role,
                text: m.text,
                mentions: m.mentions,
                time: m.time,
                sentAtIso: incomingIso,
              },
            ],
            updatedAt: delta.updatedAtIso,
          };
          return next;
        });
      } else if (delta.channel === 'ticket') {
        setTickets((prev) => {
          const idx = prev.findIndex((t) => t.id === delta.entityId);
          if (idx === -1) {
            window.setTimeout(
              () => emitDbChange(['tickets'], { fromRemote: true }),
              0
            );
            return prev;
          }
          if (m.id === `ticket:${delta.entityId}:desc`) {
            return prev;
          }
          const target = prev[idx];
          const existing = Array.isArray(target.replies) ? target.replies : [];
          const tail = existing.slice(-8);
          const isDup = tail.some(
            (er) =>
              (er.sentAtIso && incomingIso && er.sentAtIso === incomingIso && (er.text || '').trim() === incomingText) ||
              ((er.text || '').trim() === incomingText &&
                (er.sender || '').trim().toLowerCase() === (m.sender || '').trim().toLowerCase() &&
                er.time === m.time)
          );
          if (isDup) return prev;
          const next = [...prev];
          next[idx] = {
            ...target,
            status: (delta.status as TicketStatus) || target.status,
            replies: [
              ...existing,
              {
                sender: m.sender,
                senderUsername: m.senderUsername,
                role: m.role,
                text: m.text,
                mentions: m.mentions,
                time: m.time,
                sentAtIso: incomingIso,
              },
            ],
            updatedAt: delta.updatedAtIso,
          };
          return next;
        });
      } else if (delta.channel === 'packing') {
        setPackingSlips((prev) => {
          const idx = prev.findIndex((s) => s.id === delta.entityId);
          if (idx === -1) {
            window.setTimeout(
              () => emitDbChange(['packingSlips'], { fromRemote: true }),
              0
            );
            return prev;
          }
          const target = prev[idx];
          const existing = Array.isArray(target.stakeholderMessages)
            ? target.stakeholderMessages
            : [];
          const tail = existing.slice(-8);
          const isDup = tail.some(
            (em) =>
              (m.id && em.id === m.id) ||
              (em.sentAtIso && incomingIso && em.sentAtIso === incomingIso && (em.text || '').trim() === incomingText)
          );
          if (isDup) return prev;
          const next = [...prev];
          next[idx] = {
            ...target,
            stakeholderMessages: [
              ...existing,
              {
                id: m.id || `delta:${delta.eventId}`,
                sender: m.sender,
                senderUsername: m.senderUsername,
                senderRole: m.role,
                text: m.text,
                mentions: m.mentions,
                taggedStakeholders: Array.isArray(m.taggedStakeholders)
                  ? m.taggedStakeholders
                  : [],
                time: m.time,
                sentAtIso: incomingIso,
              },
            ],
            updatedAt: delta.updatedAtIso,
          };
          return next;
        });
      } else if (delta.channel === 'operation') {
        setOperationChats((prev) => {
          const idx = prev.findIndex((op) => op.id === delta.entityId);
          if (idx === -1) {
            window.setTimeout(
              () => emitDbChange(['operationChats'], { fromRemote: true }),
              0
            );
            return prev;
          }
          const target = prev[idx];
          const existing = Array.isArray(target.messages) ? target.messages : [];
          const tail = existing.slice(-8);
          const isDup = tail.some(
            (em) =>
              (m.id && em.id === m.id) ||
              (em.sentAtIso && incomingIso && em.sentAtIso === incomingIso && (em.text || '').trim() === incomingText)
          );
          if (isDup) return prev;
          const next = [...prev];
          next[idx] = {
            ...target,
            status: (delta.status as OperationChatStatus) || target.status,
            messages: [
              ...existing,
              {
                id: m.id || `delta:${delta.eventId}`,
                sender: m.sender,
                senderUid: m.senderUid || delta.senderUid,
                senderEmail: m.senderEmail,
                senderUsername: m.senderUsername,
                role: m.role,
                text: m.text,
                mentions: m.mentions,
                time: m.time,
                sentAtIso: incomingIso,
              },
            ],
            updatedAt: delta.updatedAtIso,
          };
          return next;
        });
      }
    });

    return () => {
      cancelled = true;
      unsubReceipts();
      unsubPresence();
      unsubTyping();
      unsubDeltas();
      typingExpiryTimers.forEach((t) => window.clearTimeout(t));
      typingExpiryTimers.clear();
    };
  }, [firebaseUser?.uid, profile]);

  // Live per-user My Notes subscription (strictly private to signed-in user across all roles)
  useEffect(() => {
    if (!firebaseUser) {
      setUserNotes([]);
      setUserNotesLoading(false);
      setMyNotesOpen(false);
      return;
    }
    setUserNotesLoading(true);
    const unsubNotes = subscribeUserNotes(
      (list) => {
        setUserNotes(list);
        setUserNotesLoading(false);
      },
      () => {
        setUserNotesLoading(false);
      }
    );
    return () => unsubNotes();
  }, [firebaseUser?.uid, subscriptionRefreshKey]);

  // Live per-user BlackBerry Red Asterisk Notifications, Preferences & Real-Time Chime Delivery
  useEffect(() => {
    if (!firebaseUser) {
      setUserNotifications([]);
      setUserNotificationsLoading(false);
      setNotificationsOpen(false);
      setNotificationPrefs({
        id: '',
        userUid: '',
        userEmail: '',
        muted: false,
        mentionsOnly: false,
        dndMode: 'off',
        dndUntil: null,
      });
      syncBlackberryTabIndicator({
        unreadCount: 0,
        hasUnreadMention: false,
        dndActive: false,
      });
      return;
    }

    setUserNotificationsLoading(true);
    const unsubList = subscribeUserNotifications(
      (list) => {
        setUserNotifications(list);
        setUserNotificationsLoading(false);
      },
      () => {
        setUserNotificationsLoading(false);
      }
    );

    const unsubPrefs = subscribeUserNotificationPreferences(
      (prefs) => {
        setNotificationPrefs(prefs);
      },
      () => {
        // Ignore transient preference fetch errors
      }
    );

    const unsubRealtime = subscribeUserNotificationEvents((incoming) => {
      let wasNew = false;
      setUserNotifications((prev) => {
        if (prev.some((item) => item.id === incoming.id)) {
          return prev;
        }
        wasNew = true;
        return [incoming, ...prev].slice(0, 120);
      });

      const prefs = notificationPrefsRef.current;
      const dndActive = isDndCurrentlyActive(prefs);
      const suppressedByMentionsOnly =
        prefs.mentionsOnly && incoming.kind !== 'mention';

      if (wasNew && !dndActive && !prefs.muted && !suppressedByMentionsOnly) {
        if (incoming.kind === 'mention') {
          playMentionAlertChime();
        } else {
          playReplyNotificationChime();
        }
      }
    });

    return () => {
      unsubList();
      unsubPrefs();
      unsubRealtime();
    };
  }, [firebaseUser?.uid, subscriptionRefreshKey]);

  // Keep browser tab title & SVG favicon synced with BlackBerry Red Asterisk unread state
  useEffect(() => {
    if (!firebaseUser) return;
    const dndActive = isDndCurrentlyActive(notificationPrefs);
    const effectiveList = notificationPrefs.mentionsOnly
      ? userNotifications.filter((n) => n.kind === 'mention')
      : userNotifications;
    const unread = effectiveList.filter((n) => !n.isRead);
    const hasUnreadMention = unread.some((n) => n.kind === 'mention');
    syncBlackberryTabIndicator({
      unreadCount: unread.length,
      hasUnreadMention,
      dndActive,
    });
  }, [firebaseUser, userNotifications, notificationPrefs]);

  const handleToggleNotificationRead = useCallback(
    async (notif: UserNotification, nextIsRead: boolean) => {
      setUserNotifications((prev) =>
        prev.map((item) =>
          item.id === notif.id
            ? {
                ...item,
                isRead: nextIsRead,
                readAt: nextIsRead ? new Date().toISOString() : null,
              }
            : item
        )
      );
      try {
        await setNotificationReadStatus(notif.id, nextIsRead);
      } catch (err) {
        // Revert on error
        setUserNotifications((prev) =>
          prev.map((item) => (item.id === notif.id ? notif : item))
        );
        pushToast(
          err instanceof Error ? err.message : 'Failed to update notification.',
          'error'
        );
      }
    },
    [pushToast]
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    setUserNotifications((prev) =>
      prev.map((item) =>
        item.isRead ? item : { ...item, isRead: true, readAt: nowIso }
      )
    );
    try {
      await markAllNotificationsRead();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to mark notifications read.',
        'error'
      );
    }
  }, [pushToast]);

  const handleUpdateNotificationPreferences = useCallback(
    async (patch: UpdateNotificationPreferencesInput) => {
      const previous = notificationPrefsRef.current;
      const optimistic: UserNotificationPreferences = {
        ...previous,
        ...patch,
      };
      setNotificationPrefs(optimistic);
      try {
        const saved = await updateUserNotificationPreferences(patch);
        setNotificationPrefs(saved);
      } catch (err) {
        setNotificationPrefs(previous);
        pushToast(
          err instanceof Error
            ? err.message
            : 'Failed to save notification preferences.',
          'error'
        );
      }
    },
    [pushToast]
  );

  const handleNavigateFromNotification = useCallback(
    (notif: UserNotification) => {
      setNotificationsOpen(false);
      switch (notif.sourceType) {
        case 'order_chat':
        case 'order_remark':
          setActiveView('orders');
          setSelectedOrderId(notif.sourceId);
          break;
        case 'ticket':
          setActiveView('tickets');
          setSelectedTicketId(notif.sourceId);
          break;
        case 'packing_slip':
          setActiveView('packing');
          setInitialSlipIdFromUrl(notif.sourceId);
          setInboxExternalThreadKey(`packing:${notif.sourceId}`);
          setInboxHubOpen(true);
          break;
        case 'direct_chat':
          setInboxExternalThreadKey(`operation:${notif.sourceId}`);
          setInboxHubOpen(true);
          break;
        case 'team_note':
          setHighlightNoteId(notif.sourceId);
          setMyNotesOpen(true);
          break;
        case 'task':
          setActiveView('my-day');
          setFocusTaskId(notif.sourceId);
          break;
        case 'duty_assignment':
          setActiveView('duties');
          setFocusDutyId(notif.sourceId);
          break;
      }
    },
    []
  );

  // Live subscription to Super Admin-configured Tawk.to Live Support settings
  useEffect(() => {
    if (!firebaseUser) {
      setTawkSettings({ ...DEFAULT_TAWK_INTEGRATION_SETTINGS });
      return;
    }
    const unsubTawk = subscribeTawkIntegrationSettings(
      (cfg) => setTawkSettings(cfg),
      () => {
        // Keep current/default settings on transient error
      }
    );
    return () => unsubTawk();
  }, [firebaseUser?.uid, subscriptionRefreshKey]);

  // Keep Firestore /staffRoles mirrored once per Super Admin session so Firestore onSnapshot rules recognize all active staff & portal-enabled workforce employees
  useEffect(() => {
    if (
      !firebaseUser ||
      profile?.role !== 'super_admin' ||
      (staffRoles.length === 0 && masterRecords.length === 0)
    ) {
      return;
    }
    void syncActiveStaffRolesToFirestoreOnce(
      staffRoles,
      firebaseUser,
      masterRecords
    );
  }, [firebaseUser, profile?.role, staffRoles, masterRecords]);

  // Subscribe to role-scoped Firestore collections once authenticated
  useEffect(() => {
    if (!firebaseUser || !profile) return;

    setDataLoading(true);
    setDataError(null);
    setPartiesLoaded(false);
    setVendorsLoaded(false);

    const role = profile.role;
    const email = profile.email;
    const unsubs: Array<() => void> = [];

    const handleSubError = (err: Error) => {
      setDataError(err.message || 'Unable to sync orderbook data.');
      pushToast(err.message, 'error');
      setDataLoading(false);
    };

    if (isStaffRole(role)) {
      unsubs.push(subscribeGlobalCounter(setCounter, handleSubError));
      unsubs.push(subscribePackingSlipCounter(setPackingCounter, handleSubError));
      unsubs.push(subscribePurchaseCounter(setPurchaseCounter, handleSubError));
      unsubs.push(
        subscribePurchaseOrderCounter(setPurchaseOrderCounter, handleSubError)
      );
      unsubs.push(subscribeWarpBeamCounter(setWarpBeamCounter, handleSubError));
      unsubs.push(subscribePricelistCounter(setPricelistCounter, handleSubError));
      unsubs.push(
        subscribeDutyAssignmentCounter(setDutyCounter, handleSubError)
      );
    }

    unsubs.push(
      subscribeToMasters(role, email, setMasterRecords, handleSubError)
    );

    if (isAdminOrAbove(role)) {
      unsubs.push(subscribeStaffRoles(setStaffRoles, handleSubError));
      unsubs.push(subscribeWorkspaceUsers(setWorkspaceUsers, handleSubError));
    } else {
      setStaffRoles([]);
      setWorkspaceUsers([]);
    }

    unsubs.push(
      subscribeParties(
        role,
        email,
        (list) => {
          setParties(list);
          setPartiesLoaded(true);
        },
        handleSubError,
        isAgentPortal
      )
    );

    unsubs.push(
      subscribeVendors(
        role,
        email,
        (list) => {
          setVendors(list);
          setVendorsLoaded(true);
        },
        handleSubError
      )
    );

    unsubs.push(
      subscribePurchases(role, email, setPurchases, handleSubError)
    );

    unsubs.push(
      subscribePurchaseOrders(role, email, setPurchaseOrders, handleSubError)
    );

    unsubs.push(subscribeItems(role, setItems, handleSubError));

    unsubs.push(
      subscribeOrders(
        role,
        email,
        (list) => {
          setOrders(list);
          setDataError(null);
          setDataLoading(false);
        },
        handleSubError,
        isAgentPortal
      )
    );

    unsubs.push(
      subscribePackingSlips(
        role,
        email,
        setPackingSlips,
        handleSubError,
        isAgentPortal
      )
    );

    unsubs.push(
      subscribePackingAllocations(
        role,
        email,
        setPackingAllocations,
        handleSubError,
        isAgentPortal
      )
    );

    unsubs.push(
      subscribeBaleMovements(
        role,
        email,
        setBaleMovements,
        handleSubError,
        isAgentPortal
      )
    );

    if (isStaffRole(role)) {
      unsubs.push(
        subscribeDispatchAlertRules(setDispatchAlertRules, handleSubError)
      );
      unsubs.push(
        subscribeDispatchAlertLogs(setDispatchAlertLogs, handleSubError)
      );
    }

    unsubs.push(
      subscribeTickets(
        role,
        email,
        setTickets,
        handleSubError,
        isAgentPortal
      )
    );

    unsubs.push(
      subscribeManufacturingUnits(role, setManufacturingUnits, handleSubError)
    );
    unsubs.push(subscribeLooms(role, setLooms, handleSubError));
    unsubs.push(subscribeLoomBundles(role, setLoomBundles, handleSubError));
    unsubs.push(
      subscribeLoomProductionLogs(role, setLoomProductionLogs, handleSubError)
    );
    unsubs.push(subscribeWarpBeams(role, setWarpBeams, handleSubError));
    unsubs.push(
      subscribePricelists(
        role,
        email,
        setPricelists,
        handleSubError,
        isAgentPortal
      )
    );
    unsubs.push(
      subscribeDutyAssignments(role, setDutyAssignments, handleSubError)
    );
    unsubs.push(
      subscribeOperationChats(
        (rows) => setOperationChats(Array.isArray(rows) ? rows : []),
        handleSubError
      )
    );
    if (isStaffRole(role)) {
      unsubs.push(
        subscribeAttendanceRecords(
          (rows) => setAttendanceRecords(Array.isArray(rows) ? rows : []),
          handleSubError
        )
      );
    } else {
      setAttendanceRecords([]);
    }
    unsubs.push(subscribeTaskLists(setTaskLists, handleSubError));
    unsubs.push(subscribeTasks(setTasks, handleSubError));
    unsubs.push(subscribeBookmarkTags(setBookmarkTags, handleSubError));
    unsubs.push(subscribeOrderBookmarks(setOrderBookmarks, handleSubError));

    if (role === 'super_admin') {
      unsubs.push(subscribeAuditLogs(role, setAuditLogs, handleSubError, 1000));
      unsubs.push(subscribeAllAccessPolicies(setAccessPolicies, handleSubError));
    } else {
      setAuditLogs([]);
      setAccessPolicies([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, profile, isAgentPortal, subscriptionRefreshKey, pushToast]);

  // Resolve Personal Gmail Workforce Attendance Portal for non-staff Gmail sign-ins
  useEffect(() => {
    if (!firebaseUser || !profile || profile.role !== 'client') {
      setGmailWorkforceScorecard(null);
      setGmailWorkforceChecked(true);
      setGmailWorkforceLoading(false);
      return;
    }

    let cancelled = false;
    setGmailWorkforceChecked(false);
    setGmailWorkforceLoading(true);
    fetchMyWorkforceScorecard()
      .then((payload) => {
        if (!cancelled) {
          setGmailWorkforceScorecard(payload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGmailWorkforceScorecard(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setGmailWorkforceLoading(false);
          setGmailWorkforceChecked(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, profile, subscriptionRefreshKey]);

  // Guard Audit Trails, Access Control & Backup routes strictly to Super Admin
  useEffect(() => {
    if (
      profile &&
      (activeView === 'audit' ||
        activeView === 'access-control' ||
        activeView === 'backup') &&
      profile.role !== 'super_admin'
    ) {
      setActiveView('dashboard');
    }
  }, [profile, activeView]);

  // Track browser network connectivity for Offline Recovery Banner
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Automatic background IndexedDB crash cache mirror for signed-in Super Admin sessions
  useEffect(() => {
    if (!firebaseUser || !profile || profile.role !== 'super_admin') return;
    let cancelled = false;

    const runSilentAutoCache = async () => {
      if (cancelled || !navigator.onLine) return;
      if (document.visibilityState === 'hidden') return;
      try {
        const archive = await fetchServerBackupSnapshot({
          silent: true,
          format: 'json',
        });
        if (cancelled) return;
        const meta = await saveLocalBackupSnapshot(archive);
        if (!cancelled) setLocalBackupMeta(meta);
      } catch {
        // Silent background cache failure should never interrupt workspace
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runSilentAutoCache();
    }, 4500);

    const periodicTimer = window.setInterval(() => {
      void runSilentAutoCache();
    }, 5 * 60 * 1000);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(periodicTimer);
    };
  }, [firebaseUser, profile]);

  // Auto-route pure Vendor Portal users to the Vendors & Purchase screen
  const isVendorOnlyPortal =
    profile?.role === 'client' &&
    !isAgentPortal &&
    !isPendingOrSuspendedAgent &&
    agentsLoaded &&
    partiesLoaded &&
    vendorsLoaded &&
    parties.length === 0 &&
    vendors.length > 0;

  const isTawkClientPortalLive = Boolean(
    profile?.role === 'client' &&
      isTawkIntegrationConfigured(tawkSettings) &&
      tawkSettings.enableClientPortals
  );

  const tawkVisitorIdentity = useMemo(() => {
    if (!firebaseUser || !profile || profile.role !== 'client') return undefined;
    const roleLabel = isAgentPortal
      ? 'Agent'
      : isVendorOnlyPortal
      ? 'Vendor'
      : 'Buyer Party';
    const primaryParty = parties[0];
    const primaryVendor = vendors[0];
    const partyName = isAgentPortal
      ? ownAgentRecord?.name || profile.displayName
      : isVendorOnlyPortal
      ? primaryVendor?.name || profile.displayName
      : primaryParty?.name || profile.displayName;
    const city = isAgentPortal
      ? ownAgentRecord?.city || ''
      : isVendorOnlyPortal
      ? ''
      : primaryParty?.city || '';
    const gstin = isVendorOnlyPortal
      ? primaryVendor?.gstin || ''
      : primaryParty?.gstin || '';
    const portalTag = isAgentPortal
      ? 'agent-portal'
      : isVendorOnlyPortal
      ? 'vendor-portal'
      : 'buyer-portal';

    return {
      name: profile.displayName || firebaseUser.displayName || '',
      email: firebaseUser.email || profile.email || '',
      role: roleLabel,
      partyName,
      city,
      gstin,
      tags: [portalTag],
    };
  }, [
    firebaseUser,
    profile,
    isAgentPortal,
    isVendorOnlyPortal,
    ownAgentRecord?.name,
    ownAgentRecord?.city,
    parties,
    vendors,
  ]);

  const handleOpenLiveSupport = useCallback(
    (ctx: TawkSupportContext) => {
      const opened = openTawkSupportWithContext(ctx);
      if (!opened) {
        pushToast(
          'Live Support is currently offline. Please contact our office directly.',
          'info'
        );
      }
    },
    [pushToast]
  );

  const handleSaveTawkSettings = useCallback(
    async (input: UpdateTawkIntegrationInput) => {
      const previous = tawkSettings;
      const saved = await saveTawkIntegrationSettings(input);
      setTawkSettings(saved);
      logAudit({
        module: 'Access Rights',
        action: 'UPDATE',
        severity: 'info',
        entityType: 'Live Chat Integration',
        entityId: 'default',
        entityRef: 'Tawk.to',
        summary: saved.enabled
          ? `Updated Tawk.to Live Support (${saved.propertyId}/${saved.widgetId})`
          : 'Paused Tawk.to Live Support integration',
        changes: [
          {
            field: 'Status',
            before: previous.enabled ? 'Enabled' : 'Paused',
            after: saved.enabled ? 'Enabled' : 'Paused',
          },
          {
            field: 'Client Portals',
            before: previous.enableClientPortals ? 'On' : 'Off',
            after: saved.enableClientPortals ? 'On' : 'Off',
          },
          {
            field: 'Public Order Form',
            before: previous.enablePublicOrderForm ? 'On' : 'Off',
            after: saved.enablePublicOrderForm ? 'On' : 'Off',
          },
        ],
      });
      pushToast(
        saved.enabled
          ? 'Tawk.to Live Support configuration saved and live.'
          : 'Tawk.to Live Support paused.'
      );
    },
    [tawkSettings, logAudit, pushToast]
  );

  // Subscribe to role policy + individual user override for non-SuperAdmin accounts
  useEffect(() => {
    if (!firebaseUser || !profile || profile.role === 'super_admin') {
      setEffectivePolicyDocs({ rolePolicy: null, userOverride: null });
      return;
    }
    const governedType = resolveGovernedUserType(
      profile.role,
      isVendorOnlyPortal,
      isAgentPortal
    );
    if (governedType === 'super_admin') {
      setEffectivePolicyDocs({ rolePolicy: null, userOverride: null });
      return;
    }
    const normalizedEmail = (firebaseUser.email || profile.email || '')
      .trim()
      .toLowerCase();
    return subscribeUserEffectivePolicies(
      normalizedEmail,
      governedType,
      setEffectivePolicyDocs
    );
  }, [firebaseUser, profile, isVendorOnlyPortal, isAgentPortal]);

  // Resolve effective permissions, modules, powers & limitations in real time
  const effectiveAccess = useMemo(
    () =>
      resolveEffectiveAccess(profile?.role || 'client', {
        isVendorOnlyPortal,
        isAgentPortal,
        rolePolicy: effectivePolicyDocs.rolePolicy,
        userOverride: effectivePolicyDocs.userOverride,
      }),
    [
      profile?.role,
      isVendorOnlyPortal,
      isAgentPortal,
      effectivePolicyDocs.rolePolicy,
      effectivePolicyDocs.userOverride,
    ]
  );

  const hidePricesLocked =
    profile?.role !== 'super_admin' &&
    Boolean(effectiveAccess.limitations.hideRatesAndValuesInReports);

  useEffect(() => {
    if (
      isVendorOnlyPortal &&
      activeView !== 'purchases' &&
      effectiveAccess.allowedModules.includes('purchases')
    ) {
      setActiveView('purchases');
    }
  }, [isVendorOnlyPortal, activeView, effectiveAccess.allowedModules]);

  // Global keyboard shortcuts (Alt+M opens My Notes, Alt+T opens Quick Add Task, N opens New Order)
  useEffect(() => {
    if (!firebaseUser || !profile) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMyNotesOpen((prev) => !prev);
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNotificationsOpen((prev) => !prev);
        return;
      }

      if (isVendorOnlyPortal || !effectiveAccess.accessEnabled) {
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        setQuickAddTaskOpen((prev) => !prev);
        return;
      }

      if (
        effectiveAccess.perms.isStaff &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        e.key.toLowerCase() === 'b'
      ) {
        e.preventDefault();
        setMorningBriefingOpen((prev) => !prev);
        return;
      }

      if (isInput) return;

      if (
        e.key === 'n' &&
        !e.shiftKey &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !document.querySelector('[role="menu"]') &&
        effectiveAccess.perms.canCreateOrders &&
        activeView !== 'purchases' &&
        activeView !== 'my-day' &&
        !selectedOrderId &&
        !newTicketModal.open &&
        !quickAddTaskOpen &&
        !myNotesOpen &&
        !morningBriefingOpen &&
        !notificationsOpen
      ) {
        e.preventDefault();
        setNewOrderOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    firebaseUser,
    profile,
    isVendorOnlyPortal,
    effectiveAccess.accessEnabled,
    effectiveAccess.perms.isStaff,
    effectiveAccess.perms.canCreateOrders,
    activeView,
    selectedOrderId,
    newTicketModal.open,
    quickAddTaskOpen,
    myNotesOpen,
    morningBriefingOpen,
    notificationsOpen,
  ]);

  // Close multipurpose New Voucher menu on outside click or Escape
  useEffect(() => {
    if (!quickVoucherMenuOpen) return;
    const handleOutsideMouseDown = (e: MouseEvent) => {
      if (
        quickVoucherMenuRef.current &&
        !quickVoucherMenuRef.current.contains(e.target as Node)
      ) {
        setQuickVoucherMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickVoucherMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [quickVoucherMenuOpen]);

  // Open packing slip automatically when scanned via QR Portal Link (?ps=PS-1001)
  useEffect(() => {
    if (!firebaseUser || !profile || packingSlips.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const psParam = params.get('ps')?.trim();
    if (!psParam) return;
    const normalized = psParam.toLowerCase();
    const matched = packingSlips.find(
      (s) =>
        s.serialNumber.toLowerCase() === normalized ||
        (s.partySerialNumber || '').toLowerCase() === normalized ||
        s.id.toLowerCase() === normalized
    );
    if (matched) {
      setActiveView('packing');
      setInitialSlipIdFromUrl(matched.id);
      params.delete('ps');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ''
      }${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [firebaseUser, profile, packingSlips]);

  const waitingGroups = useMemo(
    () => buildWaitingItemGroups(orders, items),
    [orders, items]
  );

  const suppliedQualityCount = useMemo(() => {
    const keys = new Set<string>();
    const activeOrders = orders.filter(
      (o) => o.status !== 'Cancelled' && o.status !== 'Draft'
    );
    const activeOrderIds = new Set(activeOrders.map((o) => o.id));
    for (const o of activeOrders) {
      for (const line of o.lineItems || []) {
        if (Number(line.dispatchedQty || 0) <= 0) continue;
        const key = (
          line.itemId ||
          line.sku ||
          line.itemName ||
          ''
        )
          .trim()
          .toLowerCase();
        if (key) keys.add(key);
      }
    }
    for (const slip of packingSlips) {
      if (slip.orderId && activeOrderIds.has(slip.orderId)) continue;
      for (const si of slip.items || []) {
        if (Number(si.quantity || 0) <= 0) continue;
        const key = (si.qualityName || '').trim().toLowerCase();
        if (key) keys.add(key);
      }
    }
    return keys.size;
  }, [orders, packingSlips]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const editingOrder = useMemo(
    () =>
      profile?.role === 'super_admin' && editingOrderId
        ? orders.find((o) => o.id === editingOrderId) || null
        : null,
    [orders, editingOrderId, profile?.role]
  );

  const openTicketCount = useMemo(
    () => tickets.filter((t) => t.status !== 'Resolved').length,
    [tickets]
  );

  const currency: CurrencyCode = profile?.currency || 'INR';
  const companyTitle = profile?.companyName || 'Thakur Handloom';

  const openMasterInvite = useCallback(
    (record: MasterRecord, opts?: { allowSelf?: boolean }) => {
      if (!profile || record.category === 'Client') return;
      const recipientEmail = (record.portalEmail || record.email || '')
        .trim()
        .toLowerCase();
      if (!isValidEmailAddress(recipientEmail)) return;
      if (
        !opts?.allowSelf &&
        recipientEmail === (profile.email || '').trim().toLowerCase()
      ) {
        return;
      }
      const isStaffPortal = Boolean(
        record.portalEnabled && record.portalRole && record.portalRole !== 'client'
      );
      setPendingEmailInvite({
        kind: 'employee',
        recipientName: record.name,
        recipientEmail,
        roleLabel:
          isStaffPortal && record.portalRole
            ? ROLE_LABELS[record.portalRole]
            : record.category,
        portalLabel: isStaffPortal ? 'Staff Portal' : 'Workforce Portal',
        portalDropdownName: isStaffPortal ? 'Staff' : 'Workforce',
        code: record.code,
        department: record.department,
        designation: record.designation,
        companyName: companyTitle,
        invitedByName: profile.displayName || companyTitle,
        invitedByEmail: profile.email,
        appUrl: window.location.origin,
      });
    },
    [profile, companyTitle]
  );

  const openAgentInvite = useCallback(
    (agent: Agent, opts?: { allowSelf?: boolean }) => {
      if (!profile) return;
      const recipientEmail = (agent.portalGmail || '').trim().toLowerCase();
      if (!isValidEmailAddress(recipientEmail)) return;
      if (
        !opts?.allowSelf &&
        recipientEmail === (profile.email || '').trim().toLowerCase()
      ) {
        return;
      }
      setPendingEmailInvite({
        kind: 'agent',
        recipientName: agent.name,
        recipientEmail,
        roleLabel: 'Sales Agent',
        portalLabel: 'Agent Portal',
        portalDropdownName: 'Agent',
        code: agent.code,
        territory: agent.territory || agent.city,
        companyName: companyTitle,
        invitedByName: profile.displayName || companyTitle,
        invitedByEmail: profile.email,
        appUrl: window.location.origin,
      });
    },
    [profile, companyTitle]
  );

  const openStaffInvite = useCallback(
    (assignment: StaffRoleAssignment, opts?: { allowSelf?: boolean }) => {
      if (!profile) return;
      const recipientEmail = (assignment.email || '').trim().toLowerCase();
      if (!isValidEmailAddress(recipientEmail)) return;
      if (
        !opts?.allowSelf &&
        recipientEmail === (profile.email || '').trim().toLowerCase()
      ) {
        return;
      }
      setPendingEmailInvite({
        kind: 'staff',
        recipientName: assignment.displayName || recipientEmail,
        recipientEmail,
        roleLabel: ROLE_LABELS[assignment.role],
        portalLabel: 'Staff Portal',
        portalDropdownName: 'Staff',
        department: assignment.department,
        companyName: companyTitle,
        invitedByName: profile.displayName || companyTitle,
        invitedByEmail: profile.email,
        appUrl: window.location.origin,
      });
    },
    [profile, companyTitle]
  );

  async function handleSignOut() {
    const hadWhatsAppSession = Boolean(getWhatsAppSessionToken());
    setWhatsAppSessionToken(null);
    clearGmailAccessToken();
    setPendingEmailInvite(null);
    setClientChatOpen(false);
    setInboxHubOpen(false);
    setSelectedPartyProfileId(null);
    setPublicWorkforceSession(null);
    setGmailWorkforceScorecard(null);
    if (profile?.uid) {
      sessionStorage.removeItem(`orderbook_client_chat_v1_${profile.uid}`);
    }
    sessionStorage.removeItem('orderbook_portal_pref');
    setLocalBackupMeta(null);
    setOfflineViewerOpen(false);
    setOfflineViewerArchive(null);
    await clearLocalBackupSnapshot();
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {});
    if (hadWhatsAppSession) {
      setFirebaseUser(null);
      setProfile(null);
    }
    await signOut(auth);
  }

  const handleWorkforceCodeLookup = useCallback(
    async (staffCode: string, passcode: string) => {
      const cleanCode = staffCode.trim().toUpperCase();
      const cleanPasscode = passcode.trim();
      setPublicWorkforceLoading(true);
      try {
        const payload = await lookupWorkforceByStaffCode({
          staffCode: cleanCode,
          passcode: cleanPasscode,
        });
        setPublicWorkforceSession({
          staffCode: cleanCode,
          passcode: cleanPasscode,
          payload,
        });
      } finally {
        setPublicWorkforceLoading(false);
      }
    },
    []
  );

  const handleChangePublicWorkforceMonth = useCallback(
    async (nextMonthKey: string) => {
      if (!publicWorkforceSession) return;
      setPublicWorkforceLoading(true);
      try {
        const payload = await lookupWorkforceByStaffCode({
          staffCode: publicWorkforceSession.staffCode,
          passcode: publicWorkforceSession.passcode,
          monthKey: nextMonthKey,
        });
        setPublicWorkforceSession((prev) =>
          prev ? { ...prev, payload } : null
        );
      } catch (err) {
        pushToast(
          err instanceof Error
            ? err.message
            : 'Unable to load attendance for that month.',
          'error'
        );
      } finally {
        setPublicWorkforceLoading(false);
      }
    },
    [publicWorkforceSession, pushToast]
  );

  const handleChangeGmailWorkforceMonth = useCallback(
    async (nextMonthKey: string) => {
      setGmailWorkforceLoading(true);
      try {
        const payload = await fetchMyWorkforceScorecard(nextMonthKey);
        setGmailWorkforceScorecard(payload);
      } catch (err) {
        pushToast(
          err instanceof Error
            ? err.message
            : 'Unable to load attendance for that month.',
          'error'
        );
      } finally {
        setGmailWorkforceLoading(false);
      }
    },
    [pushToast]
  );

  const handleSaveAttendanceBatch = useCallback(
    async (
      entries: AttendanceUpsertItem[],
      meta?: { sourceLabel?: string; fileName?: string }
    ) => {
      if (!firebaseUser || !profile || !isStaffRole(profile.role)) return;
      if (entries.length === 0) return;

      const CHUNK_SIZE = 500;
      let totalCreated = 0;
      let totalUpdated = 0;

      for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
        const chunk = entries.slice(i, i + CHUNK_SIZE);
        const res = await saveAttendanceBatch(chunk);
        totalCreated += res.createdCount;
        totalUpdated += res.updatedCount;
      }

      const uniqueDates = Array.from(new Set(entries.map((e) => e.attendanceDate))).sort();
      const dateSummary =
        uniqueDates.length === 1
          ? uniqueDates[0]
          : `${uniqueDates[0]} to ${uniqueDates[uniqueDates.length - 1]}`;
      const isBiometric = Boolean(meta?.fileName || meta?.sourceLabel?.toLowerCase().includes('biometric'));

      logAudit({
        module: 'Attendance & Workforce',
        action: 'UPDATE',
        entityType: isBiometric ? 'Biometric Attendance Import' : 'Attendance Register',
        entityId: meta?.fileName || uniqueDates[0] || 'attendance-batch',
        entityRef: meta?.fileName || dateSummary,
        summary: isBiometric
          ? `Imported ${entries.length} face scanner punch record(s) from ${meta?.fileName || 'Excel'} (${dateSummary}) — ${totalCreated} created, ${totalUpdated} updated`
          : `Saved daily attendance roll call for ${dateSummary} (${entries.length} worker(s): ${totalCreated} created, ${totalUpdated} updated)`,
      });

      pushToast(
        isBiometric
          ? `Imported biometric punches (${meta?.fileName || dateSummary}): ${totalCreated} created, ${totalUpdated} updated.`
          : `Saved attendance for ${dateSummary}: ${totalCreated} created, ${totalUpdated} updated.`
      );
    },
    [firebaseUser, profile, logAudit, pushToast]
  );

  const selectedPartyProfile = useMemo(
    () =>
      selectedPartyProfileId
        ? parties.find((p) => p.id === selectedPartyProfileId) || null
        : null,
    [parties, selectedPartyProfileId]
  );

  const handleOpenPartyProfile = useCallback(
    (ref: { partyId?: string; partyName?: string }) => {
      let target: Party | undefined;
      if (ref.partyId) {
        target = parties.find((p) => p.id === ref.partyId);
      }
      if (!target && ref.partyName) {
        const lower = ref.partyName.trim().toLowerCase();
        target = parties.find((p) => p.name.trim().toLowerCase() === lower);
      }
      if (!target) {
        pushToast(
          ref.partyName
            ? `Party profile for "${ref.partyName}" is not in the Parties directory.`
            : 'Party profile not found.',
          'error'
        );
        return;
      }
      setSelectedPartyProfileId(target.id);
    },
    [parties, pushToast]
  );

  const resolvedItemProfile = useMemo<ResolvedItemProfile | null>(() => {
    if (!selectedItemProfileRef) return null;
    const rawId = (selectedItemProfileRef.itemId || '').trim();
    const rawName = (selectedItemProfileRef.itemName || '').trim();
    const rawSku = (selectedItemProfileRef.sku || '').trim();
    const normStr = (v?: string) => (v || '').trim().toLowerCase().replace(/\s+/g, ' ');

    let matched: CatalogItem | undefined;
    if (rawId) {
      matched = items.find((it) => it.id === rawId);
    }
    if (!matched && rawSku) {
      const targetSku = normStr(rawSku);
      matched = items.find(
        (it) =>
          normStr(it.sku) === targetSku || normStr(it.itemCode) === targetSku
      );
    }
    if (!matched && rawName) {
      const targetName = normStr(rawName);
      matched = items.find(
        (it) =>
          normStr(it.name) === targetName ||
          normStr(it.displayName) === targetName ||
          normStr(it.sku) === targetName ||
          normStr(it.itemCode) === targetName
      );
    }

    const displayName =
      matched?.displayName?.trim() || matched?.name || rawName || rawSku;
    if (!displayName) return null;

    return {
      item: matched || null,
      displayName,
      canonicalName: matched?.name || rawName || displayName,
      sku: matched?.itemCode || matched?.sku || rawSku || '',
    };
  }, [items, selectedItemProfileRef]);

  const handleOpenItemProfile = useCallback(
    (ref: ItemProfileRef) => {
      if (!ref.itemId && !ref.itemName?.trim() && !ref.sku?.trim()) {
        return;
      }
      setSelectedItemProfileRef({
        itemId: ref.itemId,
        itemName: ref.itemName?.trim(),
        sku: ref.sku?.trim(),
      });
    },
    []
  );

  async function handleImportLegacyData() {
    if (!firebaseUser || profile?.role !== 'super_admin') return;
    setImportingLegacyData(true);
    try {
      const result = await importLegacyFirestoreData();
      if (result.totalImported === 0) {
        pushToast('No legacy records were found to import.');
      } else {
        pushToast(
          `Successfully imported ${result.totalImported} record(s) into the workspace.`
        );
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to import previous records.',
        'error'
      );
    } finally {
      setImportingLegacyData(false);
    }
  }

  async function handleQuickDispatch(
    orderId: string,
    lineIndex: number,
    newDispatchedQty: number,
    baleRef?: DispatchReferenceInput
  ) {
    if (!effectiveAccess.perms.canDispatchWaitingList) {
      pushToast(
        'Dispatch updates are restricted by Super Admin access policy.',
        'error'
      );
      return;
    }
    const order = orders.find((o) => o.id === orderId);
    if (!order || !profile) return;
    const targetLine = order.lineItems[lineIndex];
    if (!targetLine) return;

    const cleanRef = (baleRef?.value || '').trim();
    const historyEntry = buildLineDispatchEntry({
      prevDispatchedQty: targetLine.dispatchedQty,
      nextDispatchedQty: newDispatchedQty,
      baleOrChalan: cleanRef || undefined,
      refType: cleanRef ? baleRef?.refType || 'custom' : undefined,
      refId: cleanRef ? baleRef?.refId : undefined,
      actorName: profile.displayName,
      source: 'waiting_list',
    });

    const updatedLines = order.lineItems.map((line, i) =>
      i === lineIndex
        ? {
            ...line,
            dispatchedQty: newDispatchedQty,
            dispatchEntries: [...(line.dispatchEntries || []), historyEntry],
          }
        : line
    );
    const stepLabel = formatDispatchTimelineNote({
      itemName: targetLine.itemName,
      unit: targetLine.unit,
      prevQty: targetLine.dispatchedQty,
      nextQty: newDispatchedQty,
      orderedQty: targetLine.orderedQty,
      baleOrChalan: cleanRef || undefined,
    });
    await updateOrderFulfillment(
      order,
      { lineItems: updatedLines },
      stepLabel,
      profile.displayName,
      profile.role
    );
    const auditChanges = [
      {
        field: `${targetLine.itemName} (${targetLine.shade}) Dispatched Qty`,
        before: `${targetLine.dispatchedQty} ${targetLine.unit}`,
        after: `${newDispatchedQty} ${targetLine.unit}`,
      },
    ];
    if (cleanRef) {
      auditChanges.push({
        field: 'Bale No. / Chalan No.',
        before: '—',
        after: cleanRef,
      });
    }
    logAudit({
      module: 'Sales Orders',
      action: 'UPDATE',
      entityType: 'Sales Order',
      entityId: order.id,
      entityRef: order.globalOrderNumber,
      summary: cleanRef
        ? `Quick dispatch update on ${order.globalOrderNumber} (${targetLine.itemName} · Bale/Chalan: ${cleanRef})`
        : `Quick dispatch update on ${order.globalOrderNumber} (${targetLine.itemName})`,
      changes: auditChanges,
    });
    pushToast(
      cleanRef
        ? `Updated ${order.globalOrderNumber}: ${targetLine.itemName} (${newDispatchedQty}/${targetLine.orderedQty} ${targetLine.unit} · Ref ${cleanRef})`
        : `Updated ${order.globalOrderNumber}: ${targetLine.itemName} (${newDispatchedQty}/${targetLine.orderedQty} ${targetLine.unit})`
    );
  }

  // Global Ctrl+K / Cmd+K Quick Search Shortcut
  useEffect(() => {
    if (!firebaseUser || !profile) return;
    function onGlobalKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [firebaseUser, profile]);

  function assertVoucherPrintAllowed(): boolean {
    if (
      profile?.role !== 'super_admin' &&
      !effectiveAccess.limitations.allowVoucherPrintShare
    ) {
      pushToast(
        'Voucher printing & sharing is disabled by Super Admin access policy.',
        'error'
      );
      return false;
    }
    return true;
  }

  function handlePrintSlip(
    order: SalesOrder,
    action: VoucherQuickAction = 'preview'
  ) {
    if (!assertVoucherPrintAllowed()) return;
    const payload: ActiveVoucherPayload = {
      kind: 'sales_order',
      order,
      party: parties.find((p) => p.id === order.partyId) || null,
    };
    if (action === 'whatsapp') {
      setWhatsappVoucher(payload);
      return;
    }
    setActiveVoucher({ payload, action });
  }

  function handlePrintPackingSlip(
    slip: PackingSlip,
    copyMode: PackingSlipCopyMode = 'both',
    action: VoucherQuickAction = 'preview'
  ) {
    if (!assertVoucherPrintAllowed()) return;
    const payload: ActiveVoucherPayload = {
      kind: 'packing_slip',
      slip,
      copyMode,
      baleMovements,
    };
    if (action === 'whatsapp') {
      setWhatsappVoucher(payload);
      return;
    }
    setActiveVoucher({ payload, action });
  }

  function handlePrintDaybook(
    payload: DaybookPrintPayload,
    action: VoucherQuickAction = 'preview'
  ) {
    if (!assertVoucherPrintAllowed()) return;
    setActiveVoucher({
      payload: {
        kind: 'daybook',
        payload,
      },
      action,
    });
  }

  function handlePrintBalanceStatement(
    statementPayload: BalanceStatementPrintPayload,
    action: VoucherQuickAction = 'preview'
  ) {
    if (!assertVoucherPrintAllowed()) return;
    const payload: ActiveVoucherPayload = {
      kind: 'balance_statement',
      payload: statementPayload,
    };
    if (action === 'whatsapp') {
      setWhatsappVoucher(payload);
      return;
    }
    setActiveVoucher({ payload, action });
  }

  function handlePrintPurchase(
    entry: PurchaseEntry,
    action: VoucherQuickAction = 'preview'
  ) {
    if (!assertVoucherPrintAllowed()) return;
    setActiveVoucher({
      payload: {
        kind: 'purchase_chalan',
        entry,
        vendor: vendors.find((v) => v.id === entry.vendorId) || null,
      },
      action,
    });
  }

  function handlePrintPurchaseOrder(
    po: PurchaseOrder,
    action: VoucherQuickAction = 'preview'
  ) {
    if (!assertVoucherPrintAllowed()) return;
    const payload: ActiveVoucherPayload = {
      kind: 'purchase_order',
      po,
      vendor: vendors.find((v) => v.id === po.vendorId) || null,
      isVendorPortal: !effectiveAccess.perms.isStaff,
    };
    if (action === 'whatsapp') {
      setWhatsappVoucher(payload);
      return;
    }
    setActiveVoucher({ payload, action });
  }

  function handlePrintPricelist(
    pricelist: Pricelist,
    action: VoucherQuickAction = 'preview'
  ) {
    if (!assertVoucherPrintAllowed()) return;
    const payload: ActiveVoucherPayload = {
      kind: 'pricelist',
      pricelist,
    };
    if (action === 'whatsapp') {
      setWhatsappVoucher(payload);
      return;
    }
    setActiveVoucher({ payload, action });
  }

  function handlePrintAuditPack(
    payload: {
      entries: AuditLogEntry[];
      scopeSummary: string;
      integrityReport: AuditPackPrintPayload['integrityReport'];
    },
    action: VoucherQuickAction = 'preview'
  ) {
    if (!profile || profile.role !== 'super_admin') return;
    setActiveVoucher({
      payload: {
        kind: 'audit_pack',
        payload: {
          entries: payload.entries,
          generatedAtIso: new Date().toISOString(),
          generatedByName: profile.displayName,
          generatedByEmail: profile.email,
          scopeSummary: payload.scopeSummary,
          integrityReport: payload.integrityReport,
        },
      },
      action,
    });
  }

  function handleCopyPricelistWhatsApp(pricelist: Pricelist) {
    const lines = pricelist.items
      .map(
        (row, idx) =>
          `${idx + 1}. ${row.quality} — *${formatMoney(row.rate, currency)}* / ${row.unit}${
            row.remarks ? ` (${row.remarks})` : ''
          }`
      )
      .join('\n');
    const partiesLine =
      pricelist.partyNames.length > 0
        ? `\nParty: ${pricelist.partyNames.join(', ')}`
        : '';
    const summary = `*${companyTitle} — Pricelist (${pricelist.pricelistNumber})*\n*${pricelist.name}*${partiesLine}\nCreated: ${pricelist.createdDate} | Valid Until: *${pricelist.validUntil}*\nPayment Terms: *${pricelist.paymentTerms}*\n\n${lines}${
      pricelist.remarks ? `\n\nTerms: ${pricelist.remarks}` : ''
    }`;
    navigator.clipboard?.writeText(summary);
    pushToast(`Copied Pricelist ${pricelist.pricelistNumber} summary for WhatsApp.`);
  }

  function handleLogBaleForSlip(slip: PackingSlip) {
    setBalePrefillSlip(slip);
    setActiveView('bale-movement');
  }

  async function handleUpdateItemStatus(
    item: CatalogItem,
    nextStatus: ItemStatus,
    reason: string
  ) {
    const prevStatus = normalizeItemStatus(
      item.itemStatus ?? (item.catalogVisible === false ? 'Deactivated' : 'Active')
    );
    const prevReason = item.statusReason || '';
    const cleanReason = nextStatus === 'Active' ? '' : reason.trim().slice(0, 240);
    await updateCatalogItemStatusRecord(item.id, {
      itemStatus: nextStatus,
      statusReason: cleanReason,
    });
    const changes = computeFieldChanges(
      { status: prevStatus, reason: prevReason },
      { status: nextStatus, reason: cleanReason },
      [
        { label: 'Availability Status', get: (r) => r.status },
        { label: 'Status Reason', get: (r) => r.reason },
      ]
    );
    logAudit({
      module: 'Items Catalog',
      action: 'STATUS_CHANGE',
      severity: nextStatus === 'Deactivated' ? 'warning' : 'info',
      entityType: 'Catalog Item',
      entityId: item.id,
      entityRef: item.itemCode || item.sku || item.id,
      summary: `Set ${item.displayName || item.name} status to ${nextStatus}`,
      changes,
      reason: cleanReason || undefined,
    });
    pushToast(
      `${item.displayName || item.name} marked as ${nextStatus}.`
    );
  }

  async function handleUpdateItemBadge(item: CatalogItem, nextBadge: string) {
    const prevBadge = normalizeItemBadge(item.itemBadge);
    const cleanBadge = normalizeItemBadge(nextBadge);
    await updateCatalogItemBadgeRecord(item.id, cleanBadge);
    const changes = computeFieldChanges(
      { badge: prevBadge || 'None' },
      { badge: cleanBadge || 'None' },
      [{ label: 'Item Badge', get: (r) => r.badge }]
    );
    logAudit({
      module: 'Items Catalog',
      action: 'UPDATE',
      entityType: 'Catalog Item',
      entityId: item.id,
      entityRef: item.itemCode || item.sku || item.id,
      summary: cleanBadge
        ? `Set badge "${cleanBadge}" on ${item.displayName || item.name}`
        : `Cleared badge on ${item.displayName || item.name}`,
      changes,
    });
    pushToast(
      cleanBadge
        ? `${item.displayName || item.name} badged as "${cleanBadge}".`
        : `Removed badge from ${item.displayName || item.name}.`
    );
  }

  async function handleUpdateItemCode(item: CatalogItem, nextCode: string) {
    const prevCode = (item.itemCode || item.sku || '').trim().toUpperCase();
    const cleanCode = nextCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    const updated = await updateCatalogItemCodeRecord(item.id, cleanCode);
    const finalCode = (updated.itemCode || updated.sku || cleanCode).toUpperCase();
    setSelectedItemProfileRef((prevRef) => {
      if (!prevRef) return prevRef;
      const refId = (prevRef.itemId || '').trim();
      const refSku = (prevRef.sku || '').trim().toUpperCase();
      const refName = (prevRef.itemName || '').trim().toLowerCase();
      const matchesItem =
        refId === item.id ||
        (Boolean(prevCode) && refSku === prevCode) ||
        (Boolean(refName) &&
          (refName === item.name.trim().toLowerCase() ||
            refName === (item.displayName || '').trim().toLowerCase()));
      if (!matchesItem) return prevRef;
      return {
        itemId: item.id,
        itemName: item.name,
        sku: finalCode,
      };
    });
    const changes = computeFieldChanges(
      { itemCode: prevCode || 'None' },
      { itemCode: finalCode },
      [{ label: 'Item Code', get: (r) => r.itemCode }]
    );
    logAudit({
      module: 'Items Catalog',
      action: 'UPDATE',
      entityType: 'Catalog Item',
      entityId: item.id,
      entityRef: finalCode,
      summary: `Changed item code for ${item.displayName || item.name} from ${prevCode || 'None'} to ${finalCode}`,
      changes,
    });
    pushToast(
      `Updated ${item.displayName || item.name} code to ${finalCode}.`
    );
  }

  function handleSelectCommandResult(item: CommandResultItem) {
    if (item.kind === 'order') {
      setSelectedOrderId(item.orderId);
      return;
    }
    if (item.kind === 'slip') {
      setInitialSlipIdFromUrl(item.slipId);
      setActiveView('packing');
      return;
    }
    if (item.kind === 'bale') {
      setBaleInitialSearch(item.baleNumber);
      setActiveView('bale-movement');
      return;
    }
    if (item.kind === 'party') {
      handleOpenPartyProfile({ partyId: item.partyId });
      return;
    }
    if (item.kind === 'item') {
      handleOpenItemProfile({ itemName: item.itemName });
      return;
    }
    if (item.kind === 'action') {
      if (item.actionId === 'balance-report') {
        setBalanceReportModal({ open: true });
      } else if (item.actionId === 'new-order') {
        setNewOrderOpen(true);
      }
    }
  }

  const taskStaffOptions = useMemo<TaskStaffAssigneeOption[]>(() => {
    const map = new Map<string, TaskStaffAssigneeOption>();
    for (const s of staffRoles) {
      if (!s.active || !s.email) continue;
      const email = s.email.trim().toLowerCase();
      map.set(email, {
        email,
        name: s.displayName || email.split('@')[0],
        roleLabel: ROLE_LABELS[s.role] || s.role,
      });
    }
    for (const u of workspaceUsers) {
      if (!isStaffRole(u.role) || !u.email) continue;
      const email = u.email.trim().toLowerCase();
      if (!map.has(email)) {
        map.set(email, {
          uid: u.uid,
          email,
          name: u.displayName || email.split('@')[0],
          roleLabel: ROLE_LABELS[u.role] || u.role,
        });
      } else {
        const existing = map.get(email)!;
        if (!existing.uid) existing.uid = u.uid;
      }
    }
    if (profile && isStaffRole(profile.role) && profile.email) {
      const email = profile.email.trim().toLowerCase();
      if (!map.has(email)) {
        map.set(email, {
          uid: profile.uid,
          email,
          name: profile.displayName || email.split('@')[0],
          roleLabel: ROLE_LABELS[profile.role] || profile.role,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [staffRoles, workspaceUsers, profile]);

  const myDayBadgeSummary = useMemo(() => {
    const todayIso = getLocalIsoDate();
    let overdue = 0;
    let today = 0;
    for (const t of tasks) {
      if (t.status !== 'open') continue;
      const bkt = resolveTaskSmartBucket(t, todayIso);
      if (bkt === 'overdue') overdue++;
      else if (bkt === 'today') today++;
    }
    return { overdue, today, total: overdue + today };
  }, [tasks]);

  async function handleCreateTaskList(input: CreateTaskListInput): Promise<TaskList> {
    try {
      const created = await createTaskListRecord(input);
      pushToast(`Created ${created.scope === 'shared' ? 'shared team' : 'personal'} list "${created.name}".`);
      return created;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create list.';
      pushToast(msg, 'error');
      throw err;
    }
  }

  async function handleUpdateTaskList(listId: string, input: UpdateTaskListInput): Promise<void> {
    try {
      await updateTaskListRecord(listId, input);
      pushToast('Updated task list.');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update list.', 'error');
    }
  }

  async function handleDeleteTaskList(listId: string): Promise<void> {
    try {
      const res = await deleteTaskListRecord(listId);
      pushToast(
        res.reassignedCount > 0
          ? `Deleted list and moved ${res.reassignedCount} task(s) to default list.`
          : 'Deleted task list.'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete list.', 'error');
    }
  }

  async function handleCreateTask(input: CreateTaskInput): Promise<void> {
    try {
      const created = await createTaskRecord(input);
      pushToast(`Task added: "${created.title}"`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add task.';
      pushToast(msg, 'error');
      throw err;
    }
  }

  async function handleUpdateTask(taskId: string, input: UpdateTaskInput): Promise<void> {
    try {
      await updateTaskRecord(taskId, input);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save task changes.', 'error');
    }
  }

  async function handleToggleTask(task: TaskItem): Promise<void> {
    try {
      const res = await toggleTaskCompletionRecord(task.id);
      if (res.nextRecurringTask) {
        pushToast(
          `Completed "${task.title}" · Next cycle scheduled for ${res.nextRecurringTask.dueDate}.`
        );
      } else if (res.task.status === 'completed') {
        pushToast(`Completed "${task.title}".`);
      } else {
        pushToast(`Reopened "${task.title}".`);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  }

  async function handleTriageTask(task: TaskItem, action: TaskTriageAction): Promise<void> {
    try {
      const res = await triageTaskRecord(task.id, action);
      if (action === 'done' && res.nextRecurringTask) {
        pushToast(`Completed · Next recurring task set for ${res.nextRecurringTask.dueDate}.`);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to reschedule task.', 'error');
      throw err;
    }
  }

  async function handleDeleteTask(task: TaskItem): Promise<void> {
    try {
      await deleteTaskRecord(task.id);
      pushToast(`Deleted task "${task.title}".`);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete task.', 'error');
    }
  }

  const handleRemindInMyDay = useCallback((draft: MyDayReminderDraft) => {
    setQuickAddTaskDraft(draft);
    setQuickAddTaskOpen(true);
  }, []);

  function handleOpenTaskLinkedEntity(type: TaskLinkedEntityType, id: string) {
    if (!type || !id) return;
    if (type === 'order') {
      setSelectedOrderId(id);
      return;
    }
    if (type === 'party') {
      handleOpenPartyProfile({ partyId: id });
      return;
    }
    if (type === 'packing_slip') {
      setInitialSlipIdFromUrl(id);
      setActiveView('packing');
      return;
    }
    if (type === 'purchase_order' || type === 'purchase') {
      setActiveView('purchases');
      return;
    }
    if (type === 'pricelist') {
      setActiveView('pricelists');
    }
  }

  function handleCopyPackingSlip(slip: PackingSlip) {
    const lines = slip.items
      .map(
        (i) =>
          `${i.sr}. ${i.qualityName}${i.itemDescription ? ` (${i.itemDescription})` : ''} — ${i.quantity} ${i.unit} x ${formatMoney(i.rate, currency)} = ${formatMoney(i.total, currency)}`
      )
      .join('\n');
    const partySeqLine = slip.partySerialNumber
      ? ` | Party Seq #: *${slip.partySerialNumber}*`
      : '';
    const stakeholderBits = [
      slip.packingSupervisor ? `Supervisor: ${slip.packingSupervisor}` : '',
      slip.billingManager ? `Billing Mgr: ${slip.billingManager}` : '',
    ].filter(Boolean);
    const stakeholderLine =
      stakeholderBits.length > 0 ? `\n${stakeholderBits.join(' | ')}` : '';
    const summary = `*${companyTitle} — Packing Slip*\nSerial #: *${slip.serialNumber}*${partySeqLine} | Date: ${slip.date}\nParty: *${slip.partyName}*${stakeholderLine}\nOrder #: ${slip.orderNumber || '—'}\nTransport: ${slip.transport || '—'} | Station: ${slip.bookingStation || '—'}\n${lines}\nTotal Qty: ${slip.totalQuantity} | Grand Total: *${formatMoney(slip.grandTotal, currency)}*`;
    navigator.clipboard?.writeText(summary);
    pushToast(
      `Copied Packing Slip ${slip.serialNumber}${
        slip.partySerialNumber ? ` (${slip.partySerialNumber})` : ''
      } summary.`
    );
  }

  function handleCopyPackingSlipStakeholderNotice(
    slip: PackingSlip,
    targetStakeholders: PackingSlipStakeholder[]
  ) {
    const targets: PackingSlipStakeholder[] =
      targetStakeholders.length > 0
        ? targetStakeholders
        : ['Party', 'Supervisor', 'Manager'];
    const attentionLines = targets.map((st) => {
      if (st === 'Party') return `• @Party (Client): ${slip.partyName}`;
      if (st === 'Supervisor') {
        return `• @Supervisor (Bale Packing): ${
          slip.packingSupervisor || 'Unassigned'
        }`;
      }
      return `• @Manager (Backend Billing): ${
        slip.billingManager || 'Unassigned'
      }`;
    });
    const latestMsg =
      slip.stakeholderMessages && slip.stakeholderMessages.length > 0
        ? slip.stakeholderMessages[slip.stakeholderMessages.length - 1]
        : null;
    const noteLine = latestMsg
      ? `\nLatest Note (${latestMsg.sender}): ${latestMsg.text}`
      : '';
    const notice = `*${companyTitle} — Bale Packing Slip Coordination*\nSlip #: *${slip.serialNumber}*${
      slip.partySerialNumber ? ` (${slip.partySerialNumber})` : ''
    } | Date: ${slip.date}\nOrder #: ${slip.orderNumber || '—'} | Qty: ${
      slip.totalQuantity
    }\n*Tagged Stakeholders:*\n${attentionLines.join('\n')}${noteLine}`;
    navigator.clipboard?.writeText(notice);
    pushToast(
      `Copied WhatsApp coordination notice for ${targets
        .map((t) => `@${t}`)
        .join(', ')}.`
    );
  }

  function handleCopyWhatsApp(order: SalesOrder) {
    const pct = order.toleranceClosed
      ? 100
      : order.totalOrderedQty > 0
      ? Math.round((order.totalDispatchedQty / order.totalOrderedQty) * 100)
      : 0;
    const lines = order.lineItems
      .map((l) => {
        const alt = formatAltQty(l);
        return `• ${l.itemName} (${l.shade}): ${l.dispatchedQty}/${l.orderedQty} ${l.unit}${
          alt ? ` (= ${alt})` : ''
        }`;
      })
      .join('\n');
    const summary = `*${companyTitle} — Sales Order Update*\nOrder: *${order.globalOrderNumber}* (${order.partyOrderNumber}${order.agentOrderNumber ? ` · Agent# ${order.agentOrderNumber}` : ''})\nParty: *${order.partyName}*${order.submittedByAgentName || order.agentName ? `\nAgent: ${order.submittedByAgentName || order.agentName}` : ''}\nStatus: *${order.status}* (${pct}%)\n${lines}\nTransport: ${order.transport || '—'}${order.bookingStation ? ` | Station: ${order.bookingStation}` : ''} | LR#: ${order.lrNumber || 'Pending'}\nGST Invoice#: ${order.invoiceNumber || 'Pending'} | Total: *${formatMoney(order.totalAmount, currency)}*`;
    navigator.clipboard?.writeText(summary);
    pushToast('Copied order summary to clipboard.');
  }

  function handleCopyTicketSummary(ticket: SupportTicket) {
    const summary = `*${companyTitle} — CRM Support Ticket*\nTicket#: *${ticket.ticketNumber}*\nParty: ${ticket.partyName}${ticket.partyCode ? ` (${ticket.partyCode})` : ''}\nCategory: ${ticket.category}${ticket.department ? ` · ${ticket.department}` : ''}\nPriority: ${ticket.priority || 'Normal'} | Status: *${ticket.status}*${ticket.orderRef ? `\nLinked Order: ${ticket.orderRef}` : ''}\nSubject: ${ticket.subject}`;
    navigator.clipboard?.writeText(summary);
    pushToast(`Copied CRM ticket ${ticket.ticketNumber} reference.`);
  }

  async function handleCreateTicket(
    input: CreateTicketInput,
    options?: { openTawkLiveChat?: boolean }
  ) {
    if (!firebaseUser || !profile) return;
    if (!effectiveAccess.perms.canReplyTickets) {
      throw new Error(
        'Creating CRM tickets is disabled by Super Admin access policy.'
      );
    }
    const created = await createSupportTicketRecord(
      input,
      firebaseUser,
      profile.role,
      isAgentPortal && ownAgentRecord
        ? `${ownAgentRecord.name} (Agent)`
        : profile.displayName,
      isAgentPortal && ownAgentRecord
        ? {
            agentId: ownAgentRecord.id,
            agentName: ownAgentRecord.name,
            agentPortalGmail: ownAgentRecord.portalGmail,
          }
        : null
    );
    logAudit({
      module: 'CRM & Tickets',
      action: 'CREATE',
      entityType: 'Support Ticket',
      entityId: created.id,
      entityRef: created.ticketNumber,
      summary: `Created CRM ticket ${created.ticketNumber} (${input.category}) for ${input.party.name}`,
    });
    setSelectedTicketId(created.id);
    setActiveView('tickets');

    if (profile.role === 'client' && isTawkClientPortalLive) {
      const autoOpen = options?.openTawkLiveChat !== false;
      const synced = notifyTawkTicketRaised({
        ticketNumber: created.ticketNumber,
        partyName: input.party.name,
        category: input.category,
        department: input.department,
        priority: input.priority,
        subject: input.subject,
        orderRef: input.orderRef,
        contactPhone: input.contactPhone,
        attachmentsCount: input.attachments?.length || 0,
        autoOpenChat: autoOpen,
      });
      if (synced && autoOpen) {
        pushToast(
          `Raised ${created.ticketNumber} and connected to Tawk.to Live Support.`
        );
        return;
      }
    }

    pushToast(`Generated CRM ticket ${created.ticketNumber}.`);
  }

  function assertBulkExportAllowed(): boolean {
    if (
      profile?.role !== 'super_admin' &&
      (!effectiveAccess.limitations.allowBulkExports ||
        !effectiveAccess.powers.canExportAndPrint)
    ) {
      pushToast(
        'Bulk CSV / Excel exports are disabled by Super Admin access policy.',
        'error'
      );
      return false;
    }
    return true;
  }

  function handleExportCSV() {
    if (!assertBulkExportAllowed()) return;
    const hidePrices = resolveEffectiveHidePrices(
      loadHidePricesPreference(),
      hidePricesLocked
    );
    const headers = [
      'GlobalOrderNumber',
      'PartyOrderNumber',
      'AgentOrderNumber',
      'OrderDate',
      'DueDate',
      'PartyName',
      'AgentName',
      'Status',
      'OrderedQty',
      'DispatchedQty',
      'InvoiceNumber',
      'LRNumber',
      ...(!hidePrices ? ['TotalAmount'] : []),
    ];
    const rows = orders.map((o) =>
      [
        sanitizeSpreadsheetCell(o.globalOrderNumber),
        sanitizeSpreadsheetCell(o.partyOrderNumber),
        sanitizeSpreadsheetCell(o.agentOrderNumber || ''),
        sanitizeSpreadsheetCell(o.orderDate),
        sanitizeSpreadsheetCell(o.dueDate || ''),
        `"${sanitizeSpreadsheetCell(o.partyName).replace(/"/g, '""')}"`,
        `"${sanitizeSpreadsheetCell(o.submittedByAgentName || o.agentName || '').replace(/"/g, '""')}"`,
        sanitizeSpreadsheetCell(o.status),
        o.totalOrderedQty,
        o.totalDispatchedQty,
        sanitizeSpreadsheetCell(o.invoiceNumber || ''),
        sanitizeSpreadsheetCell(o.lrNumber || ''),
        ...(!hidePrices ? [o.totalAmount] : []),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OrderBook_SalesOrders_${new Date().toISOString().slice(0, 10)}${
      hidePrices ? '_qty_only' : ''
    }.csv`;
    a.click();
    URL.revokeObjectURL(url);
    logAudit({
      module: 'Sales Orders',
      action: 'EXPORT',
      entityType: 'Sales Orders CSV',
      entityRef: `${orders.length} orders`,
      summary: `Exported ${orders.length} Sales Orders to CSV${
        hidePrices ? ' (prices hidden)' : ''
      }`,
    });
    pushToast(
      hidePrices
        ? 'Exported sales orders CSV (prices hidden).'
        : 'Exported sales orders CSV.'
    );
  }

  function handleExportOrdersExcel() {
    if (!assertBulkExportAllowed()) return;
    const hidePrices = resolveEffectiveHidePrices(
      loadHidePricesPreference(),
      hidePricesLocked
    );
    exportOrdersExcel(orders, currency, companyTitle, { hidePrices });
    logAudit({
      module: 'Sales Orders',
      action: 'EXPORT',
      entityType: 'Sales Orders Excel',
      entityRef: `${orders.length} orders`,
      summary: `Exported ${orders.length} Sales Orders to Excel (.xlsx)${
        hidePrices ? ' (prices hidden)' : ''
      }`,
    });
    pushToast(
      hidePrices
        ? 'Exported sales orders Excel (.xlsx, prices hidden).'
        : 'Exported sales orders Excel (.xlsx).'
    );
  }

  function handleWaitingExportAction(
    action: WaitingListExportAction,
    groupsToExport: WaitingItemGroup[] = waitingGroups,
    categoryLabel = 'All Categories',
    searchText = '',
    strategy: AutoAllocationStrategy = 'auto_fifo'
  ) {
    const hasCategory = Boolean(categoryLabel && categoryLabel !== 'All Categories');
    const suffix = hasCategory ? `${companyTitle} - ${categoryLabel}` : companyTitle;
    const hidePrices = resolveEffectiveHidePrices(
      loadHidePricesPreference(),
      hidePricesLocked
    );

    if (action === 'excel') {
      if (!assertBulkExportAllowed()) return;
      exportWaitingListExcel(groupsToExport, suffix, strategy, { hidePrices });
      logAudit({
        module: 'Sales Orders',
        action: 'EXPORT',
        entityType: 'Waiting List Excel',
        entityRef: `${groupsToExport.length} items${
          hasCategory ? ` (${categoryLabel})` : ''
        }`,
        summary: `Exported Itemwise Waiting List (${groupsToExport.length} items${
          hasCategory ? `, category: ${categoryLabel}` : ''
        }) to Excel (.xlsx)${hidePrices ? ' (prices hidden)' : ''}`,
      });
      pushToast(
        hidePrices
          ? 'Exported waiting list Excel (.xlsx, prices hidden).'
          : 'Exported waiting list Excel (.xlsx).'
      );
      return;
    }

    if (action === 'csv') {
      if (!assertBulkExportAllowed()) return;
      exportWaitingListCSV(groupsToExport, suffix, strategy, { hidePrices });
      logAudit({
        module: 'Sales Orders',
        action: 'EXPORT',
        entityType: 'Waiting List CSV',
        entityRef: `${groupsToExport.length} items${
          hasCategory ? ` (${categoryLabel})` : ''
        }`,
        summary: `Exported Itemwise Waiting List (${groupsToExport.length} items${
          hasCategory ? `, category: ${categoryLabel}` : ''
        }) to CSV (.csv)${hidePrices ? ' (prices hidden)' : ''}`,
      });
      pushToast(
        hidePrices
          ? 'Exported waiting list CSV (.csv, prices hidden).'
          : 'Exported waiting list CSV (.csv).'
      );
      return;
    }

    if (!assertVoucherPrintAllowed()) return;
    setActiveVoucher({
      payload: {
        kind: 'waiting_list',
        waitingGroups: groupsToExport,
        categoryLabel: categoryLabel || 'All Categories',
        searchText,
        strategy,
      },
      action,
    });
  }

  const activeMasterTransports = useMemo(
    () =>
      masterRecords
        .filter((r) => r.category === 'Transport' && r.status === 'Active')
        .map((r) => r.name),
    [masterRecords]
  );

  async function handleCreateTransportInline(input: {
    name: string;
    city: string;
    phone: string;
  }): Promise<string> {
    if (!firebaseUser || !profile) {
      throw new Error('Sign in required to add a Transport master.');
    }
    const cleanName = input.name.trim();
    const codeSlug = cleanName
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6);
    const { record: created } = await createMasterRecord(
      {
        category: 'Transport',
        code: codeSlug ? `TRN-${codeSlug}` : '',
        name: cleanName,
        contactPerson: '',
        phone: input.phone.trim(),
        email: '',
        department: '',
        designation: '',
        shiftOrRoute: '',
        city: input.city.trim(),
        gstOrIdNumber: '',
        status: 'Active',
        notes: '',
        portalEnabled: false,
      },
      firebaseUser,
      profile.role,
      parties
    );
    logAudit({
      module: 'Masters Hub',
      action: 'CREATE',
      entityType: 'Transport',
      entityId: created.id,
      entityRef: created.code || created.name,
      summary: `Added Transport master ${created.name} inline`,
    });
    pushToast(`Added transport ${created.name} to Transport Master.`);
    return created.name;
  }

  const activeMasterCarriers = useMemo(
    () =>
      masterRecords
        .filter((r) => r.category === 'Carrier' && r.status === 'Active')
        .map((r) =>
          r.designation ? `${r.designation} (${r.name})` : r.name
        ),
    [masterRecords]
  );

  const activeMasterSupervisors = useMemo(
    () =>
      masterRecords
        .filter(
          (r) =>
            (r.category === 'Supervisor' || r.category === 'Manager') &&
            r.status === 'Active'
        )
        .map((r) => r.name),
    [masterRecords]
  );

  const activeMasterManagers = useMemo(() => {
    const names = new Set<string>();
    for (const r of masterRecords) {
      if (
        (r.category === 'Manager' || r.category === 'Supervisor') &&
        r.status === 'Active' &&
        r.name.trim()
      ) {
        names.add(r.name.trim());
      }
    }
    for (const s of staffRoles) {
      if (
        s.active &&
        (s.role === 'admin' || s.role === 'super_admin') &&
        s.displayName.trim()
      ) {
        names.add(s.displayName.trim());
      }
    }
    return Array.from(names);
  }, [masterRecords, staffRoles]);

  const activeMasterLoomOperators = useMemo(
    () =>
      masterRecords
        .filter(
          (r) =>
            (r.category === 'Loom Operator' ||
              r.category === 'Warper' ||
              r.category === 'Employee') &&
            r.status === 'Active'
        )
        .map((r) => r.name),
    [masterRecords]
  );

  const activeMasterWarpers = useMemo(
    () =>
      masterRecords
        .filter(
          (r) =>
            (r.category === 'Warper' ||
              r.category === 'Loom Operator' ||
              r.category === 'Employee') &&
            r.status === 'Active'
        )
        .map((r) => r.name),
    [masterRecords]
  );

  const activeMasterReceivers = useMemo(() => {
    const names = new Set<string>();
    for (const r of masterRecords) {
      if (
        r.status === 'Active' &&
        (r.category === 'Supervisor' ||
          r.category === 'Manager' ||
          r.category === 'Staff' ||
          r.category === 'Employee')
      ) {
        if (r.name.trim()) names.add(r.name.trim());
      }
    }
    if (profile?.displayName && isStaffRole(profile.role)) {
      names.add(profile.displayName.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [masterRecords, profile?.displayName, profile?.role]);

  const currentMasterProfile = useMemo(() => {
    const email = (profile?.email || '').trim().toLowerCase();
    if (!email) return null;
    return (
      masterRecords.find(
        (m) =>
          m.portalEnabled &&
          (m.portalEmail || '').trim().toLowerCase() === email
      ) || null
    );
  }, [masterRecords, profile?.email]);

  // Morning Digest Data Source & Module-Access-Filtered Staff Briefing
  const morningDigestData = useMemo<MorningDigestDataSource>(
    () => ({
      orders,
      packingSlips,
      baleMovements,
      looms,
      loomProductionLogs,
      warpBeams,
      dutyAssignments,
      attendanceRecords,
      purchases,
      purchaseOrders,
      pricelists,
      tickets,
      tasks,
      masterRecords,
    }),
    [
      orders,
      packingSlips,
      baleMovements,
      looms,
      loomProductionLogs,
      warpBeams,
      dutyAssignments,
      attendanceRecords,
      purchases,
      purchaseOrders,
      pricelists,
      tickets,
      tasks,
      masterRecords,
    ]
  );

  const workingStaffTargets = useMemo(() => {
    if (!profile || !effectiveAccess.perms.isStaff) return [];
    return buildWorkingStaffTargets({
      currentProfile: profile,
      currentEffectiveAccess: effectiveAccess,
      currentMasterProfile,
      staffRoles,
      workspaceUsers,
      masterRecords,
      accessPolicies,
    });
  }, [
    profile,
    effectiveAccess,
    currentMasterProfile,
    staffRoles,
    workspaceUsers,
    masterRecords,
    accessPolicies,
  ]);

  const currentStaffDigestTarget = useMemo(
    () => workingStaffTargets.find((t) => t.isCurrentUser) || workingStaffTargets[0] || null,
    [workingStaffTargets]
  );

  const currentStaffMorningDigest = useMemo(() => {
    if (!currentStaffDigestTarget) return null;
    return buildMorningDigestForStaff(currentStaffDigestTarget, morningDigestData);
  }, [currentStaffDigestTarget, morningDigestData]);

  const morningBriefingReviewedKey = useMemo(() => {
    const email = (profile?.email || '').trim().toLowerCase();
    const today = currentStaffMorningDigest?.todayIso || getLocalIsoDate();
    return email ? `morning_briefing_reviewed_${email}_${today}` : '';
  }, [profile?.email, currentStaffMorningDigest?.todayIso]);

  const morningBriefingReviewedToday = useMemo(() => {
    void morningBriefingReviewedNonce;
    if (!morningBriefingReviewedKey) return false;
    try {
      return localStorage.getItem(morningBriefingReviewedKey) === '1';
    } catch {
      return false;
    }
  }, [morningBriefingReviewedKey, morningBriefingReviewedNonce]);

  const handleToggleMorningBriefingReviewed = () => {
    if (!morningBriefingReviewedKey) return;
    try {
      if (morningBriefingReviewedToday) {
        localStorage.removeItem(morningBriefingReviewedKey);
      } else {
        localStorage.setItem(morningBriefingReviewedKey, '1');
      }
      setMorningBriefingReviewedNonce((n) => n + 1);
    } catch {
      // ignore storage errors
    }
  };

  const mentionParticipants = useMemo(
    () =>
      buildMentionDirectory({
        profile,
        staffRoles,
        masters: masterRecords,
        parties,
        agents,
        vendors,
      }),
    [profile, staffRoles, masterRecords, parties, agents, vendors]
  );

  // Directory of Inter-Office (Offices/Depts, Workforce, ERP Users) & Inter-Organization (Parties, Vendors, Agents)
  const operationDirectory = useMemo<OperationChatParticipant[]>(() => {
    const workforceCategories = new Set<string>(WORKFORCE_MASTER_CATEGORIES);
    const byEmail = new Map<string, OperationChatParticipant>();
    const byName = new Map<string, OperationChatParticipant>();
    const results: OperationChatParticipant[] = [];
    const currentEmail = (profile?.email || '').trim().toLowerCase();
    const callerIsStaff = profile ? isStaffRole(profile.role) : false;

    // 0. Inter-Office Desks / Department @Channels (@office, @accounts, @dispatch, @weaving, @godown, etc.)
    for (const ch of OFFICE_MENTION_CHANNELS) {
      if (!callerIsStaff && !ch.externalAllowed) continue;
      results.push({
        id: `dept:${ch.username}`,
        name: ch.displayName,
        email: '',
        username: ch.username,
        category: 'Office / Dept',
        department: ch.department,
        phone: '',
        portalEnabled: true,
        source: 'office',
        scope: callerIsStaff ? 'inter_office' : 'inter_org',
        organizationName: profile?.companyName || 'Thakur Handloom',
      });
    }

    // 1. Active Workforce / Employee master records (Inter-Office, staff only)
    if (callerIsStaff) {
      for (const m of masterRecords) {
        if (m.status !== 'Active' || !workforceCategories.has(m.category)) continue;
        const name = (m.name || '').trim();
        if (!name) continue;
        const email = (m.portalEmail || '').trim().toLowerCase();
        if (email && currentEmail && email === currentEmail) continue;
        const entry: OperationChatParticipant = {
          id: `emp:${m.id}`,
          name,
          email,
          username: normalizeUsername(m.username) || suggestUsername(name, email || m.code),
          category: m.category,
          department: (m.department || m.designation || 'General Operations').trim(),
          phone: (m.phone || '').trim(),
          portalEnabled: Boolean(m.portalEnabled && email),
          source: 'employee',
          scope: 'inter_office',
          organizationName: profile?.companyName || 'Thakur Handloom',
          masterId: m.id,
        };
        results.push(entry);
        if (email) byEmail.set(email, entry);
        byName.set(name.toLowerCase(), entry);
      }
    }

    // 2. Active ERP Staff Roles (Super Admin, Admin, Data Operator)
    for (const s of staffRoles) {
      if (!s.active || !s.email) continue;
      const email = s.email.trim().toLowerCase();
      if (currentEmail && email === currentEmail) continue;
      const existing = byEmail.get(email);
      if (existing) {
        existing.portalEnabled = true;
        continue;
      }
      const name = (s.displayName || email.split('@')[0] || 'User').trim();
      const entry: OperationChatParticipant = {
        id: `usr:${email}`,
        name,
        email,
        username: normalizeUsername(s.username) || suggestUsername(name, email),
        category: ROLE_LABELS[s.role] || s.role,
        department: s.department || 'Head Office',
        phone: '',
        portalEnabled: true,
        source: 'user',
        scope: callerIsStaff ? 'inter_office' : 'inter_org',
        organizationName: profile?.companyName || 'Thakur Handloom',
      };
      results.push(entry);
      byEmail.set(email, entry);
      byName.set(name.toLowerCase(), entry);
    }

    // 3. Registered Workspace Staff Users (enrich username or add missing staff accounts)
    if (callerIsStaff) {
      for (const u of workspaceUsers) {
        if (!isStaffRole(u.role) || !u.email) continue;
        const email = u.email.trim().toLowerCase();
        if (currentEmail && email === currentEmail) continue;
        const resolvedUsername =
          normalizeUsername(u.username) || suggestUsername(u.displayName, email);
        const existing = byEmail.get(email);
        if (existing) {
          if (resolvedUsername) existing.username = resolvedUsername;
          existing.portalEnabled = true;
          continue;
        }
        const name = (u.displayName || email.split('@')[0] || 'User').trim();
        const existingByName = byName.get(name.toLowerCase());
        if (existingByName && !existingByName.email) {
          existingByName.email = email;
          existingByName.portalEnabled = true;
          if (resolvedUsername) existingByName.username = resolvedUsername;
          byEmail.set(email, existingByName);
          continue;
        }
        const entry: OperationChatParticipant = {
          id: `usr:${u.uid || email}`,
          name,
          email,
          username: resolvedUsername,
          category: ROLE_LABELS[u.role] || u.role,
          department: 'Head Office',
          phone: '',
          portalEnabled: true,
          source: 'user',
          scope: 'inter_office',
          organizationName: profile?.companyName || 'Thakur Handloom',
        };
        results.push(entry);
        byEmail.set(email, entry);
      }

      // 4. Inter-Organization: Buyer Parties / Clients
      for (const party of parties) {
        if (party.accountStatus === 'Inactive' || party.accountStatus === 'Suspended') {
          continue;
        }
        const name = (party.name || '').trim();
        if (!name) continue;
        const email = (party.portalGmail || '').trim().toLowerCase();
        if (email && currentEmail && email === currentEmail) continue;
        results.push({
          id: `party:${party.id}`,
          name,
          email,
          username:
            normalizeUsername(party.username) ||
            suggestUsername(name, party.code || email),
          category: 'Party / Client',
          department: 'Inter-Organization',
          phone: (party.phone || '').trim(),
          portalEnabled: Boolean(party.portalEnabled && email),
          source: 'party',
          scope: 'inter_org',
          organizationName: [party.city, party.code].filter(Boolean).join(' · ') || 'Buyer Party',
        });
      }

      // 5. Inter-Organization: Vendors / Mills
      for (const vendor of vendors) {
        if (vendor.status === 'Inactive') continue;
        const name = (vendor.name || '').trim();
        if (!name) continue;
        const email = (vendor.portalGmail || '').trim().toLowerCase();
        if (email && currentEmail && email === currentEmail) continue;
        results.push({
          id: `vendor:${vendor.id}`,
          name,
          email,
          username:
            normalizeUsername(vendor.username) ||
            suggestUsername(name, vendor.code || email),
          category: 'Vendor',
          department: 'Inter-Organization',
          phone: (vendor.phone || '').trim(),
          portalEnabled: Boolean(vendor.portalEnabled && email),
          source: 'vendor',
          scope: 'inter_org',
          organizationName: [vendor.marketOrCity, vendor.code].filter(Boolean).join(' · ') || 'Vendor / Mill',
        });
      }

      // 6. Inter-Organization: Sales Agents
      for (const agent of agents) {
        if (agent.approvalStatus === 'Suspended') continue;
        const name = (agent.name || '').trim();
        if (!name) continue;
        const email = (agent.portalGmail || '').trim().toLowerCase();
        if (email && currentEmail && email === currentEmail) continue;
        results.push({
          id: `agent:${agent.id}`,
          name,
          email,
          username:
            normalizeUsername(agent.username) ||
            suggestUsername(name, agent.code || email),
          category: 'Sales Agent',
          department: 'Inter-Organization',
          phone: (agent.phone || '').trim(),
          portalEnabled: Boolean(agent.portalEnabled && email),
          source: 'agent',
          scope: 'inter_org',
          organizationName: [agent.territory || agent.city, agent.code].filter(Boolean).join(' · ') || 'Sales Agent',
        });
      }
    }

    const sourceOrder: Record<OperationChatParticipant['source'], number> = {
      office: 0,
      user: 1,
      employee: 2,
      party: 3,
      vendor: 4,
      agent: 5,
    };

    return results.sort((a, b) => {
      if (sourceOrder[a.source] !== sourceOrder[b.source]) {
        return sourceOrder[a.source] - sourceOrder[b.source];
      }
      if (a.portalEnabled !== b.portalEnabled) return a.portalEnabled ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [
    masterRecords,
    staffRoles,
    workspaceUsers,
    parties,
    vendors,
    agents,
    profile?.email,
    profile?.role,
    profile?.companyName,
  ]);

  async function handleUpdateOwnUsername(nextUsername: string) {
    if (!firebaseUser || !profile) return;
    const saved = await updateCurrentUserUsername(nextUsername);
    const resolvedUsername = saved.username || nextUsername;
    setProfile((prev) =>
      prev ? { ...prev, username: resolvedUsername } : prev
    );
    pushToast(`Your @mention handle is now @${resolvedUsername}.`);
  }

  async function handleRefreshPortalAccess() {
    if (!firebaseUser) {
      setSubscriptionRefreshKey((k) => k + 1);
      return;
    }
    try {
      const verifiedRole = await resolveUserRole(firebaseUser);
      if (isStaffRole(verifiedRole)) {
        sessionStorage.setItem('orderbook_portal_pref', 'staff');
        const nextProfile = await ensureUserProfile(firebaseUser, 'staff');
        setProfile(nextProfile);
        setActiveView('dashboard');
      } else {
        setSubscriptionRefreshKey((k) => k + 1);
      }
    } catch {
      setSubscriptionRefreshKey((k) => k + 1);
    }
  }

  // Loading authentication state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center">
        <div className="text-xs text-slate-500">Loading workspace...</div>
      </div>
    );
  }

  // Unauthenticated Staff Code Lookup Workforce Portal session (kept strictly in memory)
  if (!firebaseUser && publicWorkforceSession) {
    return (
      <WorkforceScorecardView
        payload={publicWorkforceSession.payload}
        loading={publicWorkforceLoading}
        standalonePortal
        onChangeMonth={handleChangePublicWorkforceMonth}
        onSwitchWorker={() => setPublicWorkforceSession(null)}
        onSignOut={() => setPublicWorkforceSession(null)}
      />
    );
  }

  // Mandatory Login & Signup Gate (or explicit Login/Signup Page Preview while signed in)
  if (!firebaseUser || !profile || previewAuthGate) {
    const isSignedInPreview = Boolean(firebaseUser && profile && previewAuthGate);
    return (
      <div className="min-h-screen flex flex-col">
        {isSignedInPreview && (
          <div className="bg-[#14204A] text-white px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-white/15">
            <div className="min-w-0 truncate">
              Viewing Login / Sign-Up page · Signed in as{' '}
              <span className="font-mono">{profile?.email}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPreviewAuthGate(false);
                  try {
                    const url = new URL(window.location.href);
                    if (url.searchParams.has('preview')) {
                      url.searchParams.delete('preview');
                      window.history.replaceState({}, '', url.toString());
                    }
                  } catch {
                    // ignore history error
                  }
                }}
                className="px-3 py-1 rounded-md bg-white text-[#14204A] font-semibold hover:bg-[#EEF2F8] transition-colors whitespace-nowrap cursor-pointer"
              >
                Back to Workspace
              </button>
              <button
                type="button"
                onClick={async () => {
                  setPreviewAuthGate(false);
                  await handleSignOut();
                }}
                className="px-3 py-1 rounded-md bg-white/10 hover:bg-[#C8102E] text-white border border-white/20 font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        )}
        <div className="flex-1">
          <AuthGate
            initialPortal="client"
            onAuthComplete={async (...args) => {
              setPreviewAuthGate(false);
              await handleAuthComplete(...args);
            }}
            onWhatsAppAuthComplete={async (res) => {
              setPreviewAuthGate(false);
              await handleWhatsAppAuthComplete(res);
            }}
            onWorkforceCodeLookup={async (code, pass) => {
              setPreviewAuthGate(false);
              await handleWorkforceCodeLookup(code, pass);
            }}
            externalError={authError}
          />
        </div>
      </div>
    );
  }

  // Pending or suspended self-signed-up Agent Portal Gmail user
  if (
    isPendingOrSuspendedAgent &&
    ownAgentRecord &&
    partiesLoaded &&
    vendorsLoaded &&
    parties.length === 0 &&
    vendors.length === 0
  ) {
    return (
      <AgentStatusGate
        profile={profile}
        agent={ownAgentRecord}
        onRefresh={handleRefreshPortalAccess}
        onSignOut={handleSignOut}
      />
    );
  }

  // Personal Gmail Workforce Attendance & Performance Portal (strictly read-only self-view)
  const wantsWorkforcePortal =
    sessionStorage.getItem('orderbook_portal_pref') === 'workforce';

  if (profile.role === 'client' && wantsWorkforcePortal && !gmailWorkforceChecked) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center">
        <div className="text-xs text-[#5C6B8A]">Loading workforce attendance portal...</div>
      </div>
    );
  }

  if (
    profile.role === 'client' &&
    gmailWorkforceScorecard &&
    (wantsWorkforcePortal ||
      (!isAgentPortal &&
        partiesLoaded &&
        vendorsLoaded &&
        parties.length === 0 &&
        vendors.length === 0))
  ) {
    return (
      <>
        <WorkforceScorecardView
          payload={gmailWorkforceScorecard}
          loading={gmailWorkforceLoading}
          standalonePortal
          onChangeMonth={handleChangeGmailWorkforceMonth}
          onSignOut={handleSignOut}
          onOpenMyNotes={() => setMyNotesOpen(true)}
          notesCount={userNotes.length}
        />
        <MyNotesDrawer
          open={myNotesOpen}
          onClose={() => setMyNotesOpen(false)}
          userEmail={firebaseUser.email || profile.email}
          userDisplayName={profile.displayName}
          notes={userNotes}
          loading={userNotesLoading}
          onCreateNote={createUserNoteRecord}
          onUpdateNote={updateUserNoteRecord}
          onDeleteNote={deleteUserNoteRecord}
        />
      </>
    );
  }

  // Portal Gmail user whose Gmail is not linked to any enabled Agent, Buyer Party, Vendor, OR Workforce Master yet
  if (
    profile.role === 'client' &&
    agentsLoaded &&
    partiesLoaded &&
    vendorsLoaded &&
    gmailWorkforceChecked &&
    !isAgentPortal &&
    !gmailWorkforceScorecard &&
    parties.length === 0 &&
    vendors.length === 0
  ) {
    return (
      <PendingClientActivation
        profile={profile}
        onRefresh={handleRefreshPortalAccess}
        onSignOut={handleSignOut}
      />
    );
  }

  // Super Admin Pause / Suspension Gate (never applies to Super Admin)
  if (profile.role !== 'super_admin' && !effectiveAccess.accessEnabled) {
    const policyNote =
      effectivePolicyDocs.userOverride?.notes ||
      effectivePolicyDocs.rolePolicy?.notes ||
      effectiveAccess.limitations.dailyActionNote ||
      '';
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-4 text-[#14204A]">
        <div className="arcline-surface max-w-md w-full p-7 sm:p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5 text-rose-700" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-rose-700 mb-1">
            Access Paused
          </p>
          <h1 className="font-display text-xl font-bold text-[#14204A] tracking-[-0.02em]">
            Workspace Access Temporarily Restricted
          </h1>
          <p className="mt-2.5 text-xs text-[#44537A] leading-relaxed">
            Your{' '}
            <span className="font-semibold text-[#14204A]">
              {effectiveAccess.userType !== 'super_admin'
                ? GOVERNED_USER_TYPE_META[effectiveAccess.userType].label
                : ROLE_LABELS[profile.role]}
            </span>{' '}
            workspace access ({profile.email}) is currently paused by the Super
            Admin. Contact your administrator to restore permissions.
          </p>
          {policyNote && (
            <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-[#F4F6FA] border border-[#D8E0EE] text-left">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5C6B8A] mb-0.5">
                Administrator Note
              </p>
              <p className="text-xs text-[#2D3B63]">{policyNote}</p>
            </div>
          )}
          <div className="mt-6 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleRefreshPortalAccess}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Recheck Access
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="btn-primary px-4 py-2 text-xs"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const perms = effectiveAccess.perms;

  const openOrderCount = orders.filter(
    (o) => o.status !== 'Closed' && o.status !== 'Cancelled'
  ).length;
  const scrappedOrdersCount = orders.filter(
    (o) => getOrderScrappedMetrics(o).hasAnyScrap
  ).length;
  const runningLoomCount = looms.filter((l) => l.status === 'Running').length;
  const inStockBeamCount = warpBeams.filter((b) => b.status === 'In Stock').length;
  const loadedBeamCount = warpBeams.filter(
    (b) => b.status === 'Loaded on Powerloom'
  ).length;
  const draftPurchaseCount = purchases.filter((p) => p.status === 'Draft').length;
  const openDutyCount = dutyAssignments.filter(
    (d) => d.status === 'Assigned' || d.status === 'In Progress' || d.status === 'On Hold'
  ).length;
  const urgentDutyCount = dutyAssignments.filter(
    (d) =>
      (d.status === 'Assigned' || d.status === 'In Progress' || d.status === 'On Hold') &&
      d.priority === 'Urgent'
  ).length;
  const pendingAgentCount = agents.filter(
    (a) => a.approvalStatus === 'Pending'
  ).length;

  const overdueAlertCount = perms.isStaff
    ? computeLiveDispatchAlerts({
        orders,
        packingSlips,
        baleMovements,
        parties,
        agents,
        rules: dispatchAlertRules,
        logs: dispatchAlertLogs,
        companyName: companyTitle,
      }).filter((a) => a.triggerType === 'delay_overdue').length
    : 0;

  const handleQuickCopyWhatsAppAlert = async (alert: LiveDispatchAlert) => {
    try {
      await navigator.clipboard.writeText(alert.whatsappMessages.party);
      const target = alert.recipients.find((r) => r.type === 'party');
      await recordDispatchAlertLog({
        dedupeKey: alert.dedupeKey,
        triggerType: alert.triggerType,
        channel: 'whatsapp_copy',
        recipientType: 'party',
        recipientName: target?.name || alert.partyName,
        recipientTarget: target?.phone || target?.email || 'party',
        entityType: alert.entityType,
        entityId: alert.entityId,
        entityRef: alert.entityRef,
        partyName: alert.partyName,
        subject: alert.title,
        messagePreview: alert.whatsappMessages.party.slice(0, 400),
        status: 'copied',
        autoTriggered: false,
      });
      pushToast(`Copied WhatsApp message for ${alert.entityRef}.`);
    } catch {
      pushToast('Could not copy WhatsApp message to clipboard.', 'error');
    }
  };

  const handleQuickSendGmailAlert = async (alert: LiveDispatchAlert) => {
    try {
      let token = getGmailAccessToken(profile.email);
      if (!token) {
        const authRes = await requestGmailSendAccessToken(profile.email);
        token = authRes.accessToken;
      }
      const res = await sendDispatchAlertViaGmail({
        alert,
        accessToken: token,
        companyName: companyTitle,
        senderName: profile.displayName,
        senderEmail: profile.email,
        autoTriggered: false,
      });
      if (res.sentCount > 0) {
        pushToast(
          `Sent ${res.sentCount} Gmail alert${res.sentCount === 1 ? '' : 's'} for ${alert.entityRef}.`
        );
      } else {
        pushToast(
          res.errors[0] || 'No valid recipient Gmail addresses configured.',
          'error'
        );
      }
    } catch (err) {
      if (err instanceof GmailAuthExpiredError) {
        pushToast(err.message, 'error');
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to send Gmail alert.';
        if (!msg.toLowerCase().includes('popup-closed')) {
          pushToast(msg, 'error');
        }
      }
    }
  };

  const triggerAutoGmailForSavedPackingSlip = async (slip: PackingSlip) => {
    const computed = computeLiveDispatchAlerts({
      orders,
      packingSlips: [slip],
      baleMovements: [],
      parties,
      agents,
      rules: dispatchAlertRules,
      logs: dispatchAlertLogs,
      companyName: companyTitle,
    }).find((a) => a.entityType === 'packing_slip' && a.entityId === slip.id);
    if (!computed) return;
    const res = await triggerAutoAlertIfEnabled({
      triggerType: 'dispatch_packing',
      rules: dispatchAlertRules,
      senderEmail: profile.email,
      senderName: profile.displayName,
      companyName: companyTitle,
      alert: computed,
      existingLogs: dispatchAlertLogs,
    });
    if (res.sentCount > 0) {
      pushToast(
        `Auto-sent ${res.sentCount} Gmail dispatch alert${res.sentCount === 1 ? '' : 's'} for ${slip.serialNumber}.`
      );
    }
  };

  const triggerAutoGmailForBaleDispatch = async (movement: BaleMovement) => {
    const computed = computeLiveDispatchAlerts({
      orders,
      packingSlips: [],
      baleMovements: [movement],
      parties,
      agents,
      rules: dispatchAlertRules,
      logs: dispatchAlertLogs,
      companyName: companyTitle,
    }).find((a) => a.entityType === 'bale_movement' && a.entityId === movement.id);
    if (!computed) return;
    const res = await triggerAutoAlertIfEnabled({
      triggerType: 'dispatch_packing',
      rules: dispatchAlertRules,
      senderEmail: profile.email,
      senderName: profile.displayName,
      companyName: companyTitle,
      alert: computed,
      existingLogs: dispatchAlertLogs,
    });
    if (res.sentCount > 0) {
      pushToast(
        `Auto-sent ${res.sentCount} Gmail LR/dispatch alert${res.sentCount === 1 ? '' : 's'} for ${movement.baleNumber}.`
      );
    }
  };

  const triggerAutoGmailForOrderMilestone = async (order: SalesOrder) => {
    const computed = computeLiveDispatchAlerts({
      orders: [order],
      packingSlips: [],
      baleMovements: [],
      parties,
      agents,
      rules: dispatchAlertRules,
      logs: dispatchAlertLogs,
      companyName: companyTitle,
    }).find((a) => a.triggerType === 'order_milestone' && a.entityId === order.id);
    if (!computed) return;
    const res = await triggerAutoAlertIfEnabled({
      triggerType: 'order_milestone',
      rules: dispatchAlertRules,
      senderEmail: profile.email,
      senderName: profile.displayName,
      companyName: companyTitle,
      alert: computed,
      existingLogs: dispatchAlertLogs,
    });
    if (res.sentCount > 0) {
      pushToast(
        `Auto-sent ${res.sentCount} Gmail milestone alert${res.sentCount === 1 ? '' : 's'} for ${order.globalOrderNumber}.`
      );
    }
  };

  const navSections: TopNavSection[] = perms.isStaff
    ? [
        {
          id: 'overview',
          icon: LayoutDashboard,
          items: [
            {
              id: 'dashboard',
              label: 'Dashboard',
              icon: LayoutDashboard,
              keywords: ['home', 'overview', 'summary', 'kpi', 'analytics'],
            },
            {
              id: 'my-day',
              label: 'My Day',
              icon: Sun,
              count: myDayBadgeSummary.total || undefined,
              countTone: myDayBadgeSummary.overdue > 0 ? 'attention' : 'neutral',
              tooltip:
                myDayBadgeSummary.total > 0
                  ? `My Day & Tasks (${myDayBadgeSummary.today} today · ${myDayBadgeSummary.overdue} overdue)`
                  : 'My Day Planner & Smart Lists',
              keywords: ['my day', 'tasks', 'todo', 'planner', 'checklist', 'reminder'],
            },
            {
              id: 'reports',
              label: 'Reports',
              icon: BarChart3,
              tooltip:
                'Reports & Conditional Analytics (12 vital reports · IF / BUT NOT filters · Excel, CSV, PDF)',
              keywords: [
                'report',
                'reports',
                'analytics',
                'register',
                'ledger',
                'summary',
                'excel',
                'csv',
                'pdf',
                'export',
                'filter',
                'bales',
                'efficiency',
                'attendance',
              ],
            },
          ],
        },
        {
          id: 'sales',
          label: 'Sales',
          icon: FileText,
          collapsible: true,
          defaultOpen: true,
          items: [
            {
              id: 'orders',
              label: 'Demand',
              icon: FileText,
              count: openOrderCount || orders.length || undefined,
              tooltip:
                orders.length > 0
                  ? `Demand (${openOrderCount} open of ${orders.length} orders)`
                  : 'Demand (Sales Orders)',
              keywords: ['demand', 'so', 'order', 'sales orders', 'sales', 'invoice', 'lr'],
            },
            {
              id: 'bookmarks',
              label: 'Bookmarks',
              icon: Bookmark,
              count: orderBookmarks.length || undefined,
              tooltip:
                orderBookmarks.length > 0
                  ? `Bookmarked Orders (${orderBookmarks.length} tagged)`
                  : 'Bookmarked Orders & Color Tags',
              keywords: ['bookmarks', 'bookmark', 'tags', 'tag', 'starred', 'priority', 'color', 'saved'],
            },
            ...(perms.isAdminOrAbove
              ? [
                  {
                    id: 'scrapped' as WorkspaceView,
                    label: 'Scrapped',
                    icon: Ban,
                    count: scrappedOrdersCount || undefined,
                    countTone: (scrappedOrdersCount > 0 ? 'attention' : 'neutral') as
                      | 'attention'
                      | 'neutral',
                    tooltip:
                      scrappedOrdersCount > 0
                        ? `Scrapped & Cancelled Register (${scrappedOrdersCount} orders)`
                        : 'Scrapped & Cancelled Register',
                    keywords: ['scrap', 'scrapped', 'cancel', 'cancelled', 'short-close', 'restore'],
                  },
                ]
              : []),
            {
              id: 'waiting',
              label: 'Queue',
              icon: Hourglass,
              count: waitingGroups.length || undefined,
              tooltip: `Queue (${waitingGroups.length} pending items)`,
              keywords: ['queue', 'pending', 'balance', 'due', 'backorder', 'waiting list', 'item waiting'],
            },
            {
              id: 'supply',
              label: 'Supply',
              icon: PackageCheck,
              count: suppliedQualityCount || undefined,
              tooltip:
                suppliedQualityCount > 0
                  ? `Supply (${suppliedQualityCount} supplied qualities)`
                  : 'Supply (Quality-Wise Supplied Quantity)',
              keywords: ['supply', 'supplied', 'dispatched', 'delivered', 'quality', 'fulfilled', 'shipped'],
            },
            {
              id: 'pricelists',
              label: 'Pricelists',
              icon: Tag,
              count: pricelists.length || undefined,
              tooltip:
                pricelists.length > 0
                  ? `Pricelists (${pricelists.length} rate cards)`
                  : 'Pricelists & Rate Cards',
              keywords: ['rate', 'rates', 'price', 'rate card', 'payment terms'],
            },
            {
              id: 'tickets',
              label: 'Tickets',
              icon: MessageSquare,
              count: openTicketCount || undefined,
              countTone: openTicketCount > 0 ? 'attention' : 'neutral',
              tooltip:
                openTicketCount > 0
                  ? `CRM Tickets (${openTicketCount} open)`
                  : 'CRM Support Tickets',
              keywords: ['tickets', 'crm tickets', 'support', 'complaint', 'issue', 'crm', 'help'],
            },
          ],
        },
        {
          id: 'dispatch',
          label: 'Dispatch',
          icon: Truck,
          collapsible: true,
          defaultOpen: true,
          items: [
            {
              id: 'packing',
              label: 'Packing Slips',
              icon: ClipboardList,
              count: packingSlips.length || undefined,
              tooltip:
                packingSlips.length > 0
                  ? `Packing Slips (${packingSlips.length} bale chalans)`
                  : 'Packing Slips',
              keywords: ['bale', 'slip', 'ps', 'chalan', 'qr', 'stakeholder', 'supervisor'],
            },
            {
              id: 'bale-movement',
              label: 'Bale Movement',
              icon: Truck,
              count: baleMovements.length || undefined,
              tooltip:
                baleMovements.length > 0
                  ? `Bale Movement (${baleMovements.length} logged)`
                  : 'Bale Movement & Daybook',
              keywords: ['bale', 'daybook', 'transport', 'lr', 'godown', 'delivery', 'dispatch'],
            },
            {
              id: 'dispatch-alerts',
              label: 'Alerts & Delays',
              icon: Bell,
              count: overdueAlertCount || undefined,
              tooltip:
                overdueAlertCount > 0
                  ? `Dispatch & Delay Alerts (${overdueAlertCount} overdue/delayed)`
                  : 'Dispatch & Delay Alerts (Gmail + WhatsApp)',
              keywords: [
                'alerts',
                'delay',
                'overdue',
                'whatsapp',
                'gmail',
                'digest',
                'lr',
                'notification',
              ],
            },
          ],
        },
        {
          id: 'production',
          label: 'Production',
          icon: Factory,
          collapsible: true,
          defaultOpen: true,
          items: [
            {
              id: 'looms',
              label: 'Looms',
              icon: Factory,
              count: looms.length || undefined,
              tooltip:
                looms.length > 0
                  ? `Loom Management (${runningLoomCount} running of ${looms.length})`
                  : 'Loom Management',
              keywords: ['looms', 'loom management', 'machine', 'weaving', 'house', 'unit', 'shift', 'running', 'halt'],
            },
            {
              id: 'warp',
              label: 'Warp & Beams',
              icon: Layers,
              count: warpBeams.length || undefined,
              tooltip:
                warpBeams.length > 0
                  ? `Warp & Beams (${inStockBeamCount} in stock · ${loadedBeamCount} on looms)`
                  : 'Warp & Beams',
              keywords: ['beam', 'warper', 'yarn', 'stock', 'powerloom'],
            },
            {
              id: 'purchases',
              label: 'Procurement',
              icon: Warehouse,
              count: purchases.length || undefined,
              countTone: draftPurchaseCount > 0 ? 'attention' : 'neutral',
              tooltip:
                purchases.length > 0 || purchaseOrders.length > 0
                  ? `Procurement (${purchases.length} challans · ${draftPurchaseCount} draft · ${purchaseOrders.length} POs)`
                  : 'Procurement (Vendors, POs & Godowns G1/G2)',
              keywords: ['procurement', 'vendors', 'purchase', 'godown', 'g1', 'g2', 'chalan', 'challan', 'po', 'gst', 'inward'],
            },
          ],
        },
        {
          id: 'people',
          label: 'People',
          icon: UserCheck,
          collapsible: true,
          defaultOpen: true,
          items: [
            {
              id: 'attendance',
              label: 'Attendance',
              icon: UserCheck,
              count:
                (Array.isArray(attendanceRecords) ? attendanceRecords : []).filter(
                  (r) => r.attendanceDate === getLocalIsoDate()
                ).length || undefined,
              tooltip:
                'Daily Roll Call, Face Scanner Excel Import, Monthly Sheet & Workforce Scorecard',
              keywords: [
                'attendance',
                'roll call',
                'biometric',
                'face scanner',
                'punch',
                'excel',
                'shift',
                'overtime',
                'performance',
                'scorecard',
              ],
            },
            {
              id: 'duties',
              label: 'Duties',
              icon: ClipboardCheck,
              count: openDutyCount || dutyAssignments.length || undefined,
              countTone: urgentDutyCount > 0 ? 'attention' : 'neutral',
              tooltip:
                dutyAssignments.length > 0
                  ? `Duty Assignments (${openDutyCount} open · ${urgentDutyCount} urgent)`
                  : 'Duty Assignments (Supervisor, Admin, Employee, Transporter)',
              keywords: ['duties', 'duty assignments', 'task', 'assign', 'supervisor', 'employee', 'transporter', 'admin'],
            },
            {
              id: 'masters',
              label: 'Workforce',
              icon: Database,
              count: masterRecords.length || undefined,
              tooltip: `Workforce (${masterRecords.length} staff & master records)`,
              keywords: ['workforce', 'masters hub', 'staff', 'access', 'rights', 'roles', 'manager', 'supervisor', 'masters'],
            },
          ],
        },
        {
          id: 'masters-directory',
          label: 'Masters',
          icon: Package,
          collapsible: true,
          defaultOpen: false,
          items: [
            {
              id: 'parties',
              label: 'Parties',
              icon: Users,
              count: parties.length || undefined,
              tooltip: `Parties & Client Portal (${parties.length} buyers)`,
              keywords: ['parties', 'parties & portal', 'client', 'buyer', 'gmail', 'customer', 'portal', 'pricelist'],
            },
            {
              id: 'agents',
              label: 'Agents',
              icon: Briefcase,
              count: pendingAgentCount || agents.length || undefined,
              countTone: pendingAgentCount > 0 ? 'attention' : 'neutral',
              tooltip:
                pendingAgentCount > 0
                  ? `Sales Agents & Hierarchy (${pendingAgentCount} pending approval)`
                  : `Sales Agents & Hierarchy (${agents.length} agents)`,
              keywords: ['agents', 'agents & hierarchy', 'dalal', 'broker', 'indent', 'hierarchy', 'portal'],
            },
            {
              id: 'items',
              label: 'Item',
              icon: Package,
              count: items.length || undefined,
              tooltip: `Items Catalog (${items.length} qualities)`,
              keywords: ['item', 'items catalog', 'quality', 'fabric', 'sku', 'shade', 'product'],
            },
          ],
        },
        ...(profile.role === 'super_admin'
          ? [
              {
                id: 'admin',
                label: 'Admin',
                icon: ShieldCheck,
                collapsible: true,
                defaultOpen: false,
                items: [
                  {
                    id: 'access-control' as WorkspaceView,
                    label: 'Access',
                    icon: KeyRound,
                    count: accessPolicies.length || undefined,
                    tooltip:
                      'Access, Powers & Limitations (Manager, Staff, Client, Vendor & Per-User Overrides)',
                    keywords: [
                      'access',
                      'access & powers',
                      'power',
                      'powers',
                      'limitation',
                      'limitations',
                      'permissions',
                      'roles',
                      'manager',
                      'staff',
                      'client',
                      'vendor',
                      'override',
                      'rights',
                    ],
                  },
                  {
                    id: 'audit' as WorkspaceView,
                    label: 'Audit Trails',
                    icon: ShieldCheck,
                    count: auditLogs.length || undefined,
                    tooltip: `Audit Trails & Compliance (${auditLogs.length} immutable entries)`,
                    keywords: [
                      'audit',
                      'trail',
                      'logs',
                      'compliance',
                      'integrity',
                      'sha256',
                      'statutory',
                      'history',
                      'export',
                    ],
                  },
                  {
                    id: 'backup' as WorkspaceView,
                    label: 'Backup & Recovery',
                    icon: HardDrive,
                    tooltip:
                      'Full Cloud SQL Backup (JSON, Excel, Offline HTML), Auto Crash Cache & Verified Restore',
                    keywords: [
                      'backup',
                      'recovery',
                      'crash',
                      'restore',
                      'offline',
                      'export',
                      'json',
                      'excel',
                      'html',
                      'snapshot',
                      'disaster',
                    ],
                  },
                ],
              },
            ]
          : []),
      ]
    : isVendorOnlyPortal
    ? [
        {
          id: 'vendor-portal',
          label: 'Vendor Portal',
          icon: Warehouse,
          items: [
            {
              id: 'purchases',
              label: 'My Purchases & Challans',
              icon: Warehouse,
              count: purchases.length || undefined,
              keywords: ['godown', 'g1', 'g2', 'po', 'chalan', 'gst', 'invoice'],
            },
          ],
        },
      ]
    : isAgentPortal
    ? [
        {
          id: 'agent-overview',
          icon: LayoutDashboard,
          items: [
            {
              id: 'dashboard',
              label: 'Agent Dashboard',
              icon: LayoutDashboard,
              keywords: ['home', 'dashboard', 'summary', 'agent'],
            },
            {
              id: 'my-day',
              label: 'My Day & Tasks',
              icon: Sun,
              count: myDayBadgeSummary.total || undefined,
              countTone: myDayBadgeSummary.overdue > 0 ? 'attention' : 'neutral',
              keywords: ['my day', 'tasks', 'todo', 'planner', 'reminder'],
            },
          ],
        },
        {
          id: 'agent-portfolio',
          label: 'Agent → Party Desk',
          icon: Briefcase,
          collapsible: true,
          defaultOpen: true,
          items: [
            {
              id: 'parties',
              label: 'My Assigned Parties',
              icon: Users,
              count: parties.length || undefined,
              keywords: ['party', 'buyer', 'client', 'hierarchy'],
            },
            {
              id: 'orders',
              label: 'Sales Orders / Indents',
              icon: FileText,
              count: openOrderCount || orders.length || undefined,
              keywords: ['orders', 'indent', 'so', 'serial', 'dispatch'],
            },
            {
              id: 'bookmarks',
              label: 'Bookmarks',
              icon: Bookmark,
              count: orderBookmarks.length || undefined,
              keywords: ['bookmarks', 'bookmark', 'tags', 'saved', 'priority'],
            },
            {
              id: 'pricelists',
              label: 'Pricelists',
              icon: Tag,
              count: pricelists.length || undefined,
              keywords: ['rates', 'price', 'rate card'],
            },
            {
              id: 'item-catalogue',
              label: 'Item Catalogue',
              icon: BookOpen,
              keywords: ['catalogue', 'catalog', 'designs', 'photos', 'lookbook', 'items'],
            },
            {
              id: 'waiting',
              label: 'Waiting List',
              icon: Hourglass,
              count: waitingGroups.length || undefined,
              keywords: ['pending', 'balance', 'due'],
            },
            {
              id: 'supply',
              label: 'Supply',
              icon: PackageCheck,
              count: suppliedQualityCount || undefined,
              keywords: ['supply', 'supplied', 'dispatched', 'quality'],
            },
            {
              id: 'packing',
              label: 'Packing Slips',
              icon: ClipboardList,
              count: packingSlips.length || undefined,
              keywords: ['bale', 'slip', 'qr'],
            },
            {
              id: 'bale-movement',
              label: 'Bale Movement',
              icon: Truck,
              count: baleMovements.length || undefined,
              keywords: ['delivery', 'transport', 'bales'],
            },
          ],
        },
        {
          id: 'agent-support',
          label: 'Support & Tickets',
          icon: MessageSquare,
          items: [
            {
              id: 'tickets',
              label: 'CRM Tickets',
              icon: MessageSquare,
              count: openTicketCount || undefined,
              countTone: (openTicketCount > 0 ? 'attention' : 'neutral') as
                | 'attention'
                | 'neutral',
              keywords: ['support', 'help', 'issue', 'ticket'],
            },
          ],
        },
      ]
    : [
        {
          id: 'client-overview',
          icon: LayoutDashboard,
          items: [
            {
              id: 'dashboard',
              label: 'My Overview',
              icon: LayoutDashboard,
              keywords: ['home', 'dashboard', 'summary'],
            },
            {
              id: 'my-day',
              label: 'My Day & Tasks',
              icon: Sun,
              count: myDayBadgeSummary.total || undefined,
              countTone: myDayBadgeSummary.overdue > 0 ? 'attention' : 'neutral',
              keywords: ['my day', 'tasks', 'todo', 'planner', 'reminder'],
            },
          ],
        },
        {
          id: 'client-orders',
          label: 'Orders & Dispatch',
          icon: FileText,
          collapsible: true,
          defaultOpen: true,
          items: [
            {
              id: 'orders',
              label: 'My Sales Orders',
              icon: FileText,
              count: openOrderCount || orders.length || undefined,
              keywords: ['orders', 'so', 'dispatch', 'invoice'],
            },
            {
              id: 'bookmarks',
              label: 'Bookmarks',
              icon: Bookmark,
              count: orderBookmarks.length || undefined,
              keywords: ['bookmarks', 'bookmark', 'tags', 'saved', 'priority'],
            },
            {
              id: 'pricelists',
              label: 'My Pricelists',
              icon: Tag,
              count: pricelists.length || undefined,
              keywords: ['rates', 'price', 'rate card'],
            },
            {
              id: 'item-catalogue',
              label: 'Item Catalogue',
              icon: BookOpen,
              keywords: ['catalogue', 'catalog', 'designs', 'photos', 'lookbook', 'items'],
            },
            {
              id: 'waiting',
              label: 'My Waiting List',
              icon: Hourglass,
              count: waitingGroups.length || undefined,
              keywords: ['pending', 'balance', 'due'],
            },
            {
              id: 'supply',
              label: 'My Supply',
              icon: PackageCheck,
              count: suppliedQualityCount || undefined,
              keywords: ['supply', 'supplied', 'dispatched', 'quality'],
            },
            {
              id: 'packing',
              label: 'Packing Slips',
              icon: ClipboardList,
              count: packingSlips.length || undefined,
              keywords: ['bale', 'slip', 'qr'],
            },
            {
              id: 'bale-movement',
              label: 'Bale Movement',
              icon: Truck,
              count: baleMovements.length || undefined,
              keywords: ['delivery', 'transport', 'bales'],
            },
          ],
        },
        {
          id: 'client-account',
          label: 'Account & Support',
          icon: MessageSquare,
          items: [
            ...(vendors.length > 0
              ? [
                  {
                    id: 'purchases' as WorkspaceView,
                    label: 'Vendor Purchases',
                    icon: Warehouse,
                    count: purchases.length || undefined,
                    keywords: ['godown', 'challan', 'po', 'gst'],
                  },
                ]
              : []),
            {
              id: 'tickets',
              label: 'CRM Tickets',
              icon: MessageSquare,
              count: openTicketCount || undefined,
              countTone: (openTicketCount > 0 ? 'attention' : 'neutral') as
                | 'attention'
                | 'neutral',
              keywords: ['support', 'help', 'issue', 'ticket'],
            },
          ],
        },
      ];

  const filteredNavSections: TopNavSection[] =
    profile.role === 'super_admin'
      ? navSections
      : navSections
          .map((section) => ({
            ...section,
            items: section.items.filter(
              (item) =>
                item.id === 'item-catalogue' ||
                effectiveAccess.allowedModules.includes(item.id)
            ),
          }))
          .filter((section) => section.items.length > 0);

  const isCurrentModuleAllowed =
    profile.role === 'super_admin' ||
    activeView === 'item-catalogue' ||
    effectiveAccess.allowedModules.includes(activeView);

  const activeSectionLabel =
    filteredNavSections.find((s) =>
      s.items.some((item) => item.id === activeView)
    )?.label || null;

  const sidebarBrandTitle =
    isAgentPortal && ownAgentRecord
      ? ownAgentRecord.name
      : isVendorOnlyPortal && vendors[0]
      ? vendors[0].name
      : profile.role === 'client' && parties[0]
      ? parties[0].name
      : companyTitle;

  const sidebarBrandSubtitle = perms.isStaff
    ? 'Sales & Purchase Book'
    : isAgentPortal
    ? 'Sales Agent Portal'
    : isVendorOnlyPortal
    ? 'Vendor Portal'
    : vendors.length > 0
    ? 'Client & Vendor Portal'
    : 'Client Portal';

  const viewTitles: Record<WorkspaceView, string> = {
    dashboard: perms.isStaff
      ? 'Dashboard'
      : isAgentPortal
      ? 'Sales Agent Portal'
      : 'Client Portal Overview',
    'my-day': 'My Day',
    reports: 'Reports',
    orders: perms.isStaff
      ? 'Demand'
      : isAgentPortal
      ? 'Agent Sales Orders & Indents'
      : 'My Sales Orders',
    bookmarks: 'Bookmarked Orders',
    scrapped: 'Scrapped & Cancelled Register',
    pricelists: perms.isStaff
      ? 'Pricelists'
      : isAgentPortal
      ? 'Assigned Party Pricelists'
      : 'My Pricelists',
    'item-catalogue': 'Item Design Catalogue',
    waiting: perms.isStaff
      ? 'Queue'
      : isAgentPortal
      ? 'Assigned Party Waiting List'
      : 'My Itemwise Waiting List',
    supply: perms.isStaff
      ? 'Supply'
      : isAgentPortal
      ? 'Assigned Party Supply'
      : 'My Supplied Goods',
    packing: perms.isStaff
      ? 'Packing Slips'
      : isAgentPortal
      ? 'Party Packing Slips'
      : 'My Packing Slips',
    'bale-movement': perms.isStaff
      ? 'Bale Movement'
      : isAgentPortal
      ? 'Party Bale Movements'
      : 'My Bale Movements',
    'dispatch-alerts': 'Dispatch & Delay Alerts',
    purchases: perms.isStaff
      ? 'Procurement'
      : 'My Purchases & Challans',
    looms: 'Looms',
    warp: 'Warp & Beams',
    duties: 'Duties',
    attendance: 'Attendance',
    masters: 'Workforce',
    agents: 'Agents',
    parties: isAgentPortal ? 'My Assigned Parties' : 'Parties',
    items: 'Item',
    tickets: perms.isStaff
      ? 'Tickets'
      : isAgentPortal
      ? 'Agent CRM Tickets'
      : 'My CRM Support Tickets',
    'access-control': 'Access',
    audit: 'Audit Trails',
    backup: 'Backup & Recovery',
  };

  return (
    <>
      {/* Toast Notifications (floats above Voucher Preview Studio too, hidden in print) */}
      <div className="print:hidden fixed top-4 right-4 z-[80] flex flex-col gap-2 pointer-events-none max-w-sm w-full">
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, x: 20, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto relative overflow-hidden px-4 py-3 rounded-[6px] border text-[12.5px] font-medium shadow-[0_10px_28px_-10px_rgba(20,25,35,0.2)] flex items-center justify-between gap-3 ${
                toast.tone === 'error'
                  ? 'bg-[#FBF1F3] border-[#B81D38]/25 text-[#96152C]'
                  : 'bg-white border-[#141923]/14 text-[#141923]'
              }`}
            >
              <span className="leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                className="w-6 h-6 -mr-1 inline-flex items-center justify-center rounded-[4px] text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06] transition-colors active:scale-[0.94] cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                ×
              </button>
              <span
                aria-hidden="true"
                className={`animate-toast-progress absolute bottom-0 left-0 right-0 h-[2px] ${
                  toast.tone === 'error' ? 'bg-[#B81D38]' : 'bg-[#141923]/30'
                }`}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="app-shell-print-hide min-h-screen bg-[#F7F8FA] flex flex-col text-[#141923]">
        {showDashboardChristmas && <ChristmasSnowfall variant="workspace" />}
        {isOffline && profile.role === 'super_admin' && (
          <div className="print:hidden bg-[#141923] text-white px-4 sm:px-8 py-2.5 border-b border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="w-4 h-4 text-[#B81D38] shrink-0" />
              <span className="font-medium truncate">
                Offline mode detected —{' '}
                {localBackupMeta?.cachedAt
                  ? `Local crash cache ready (${formatBackupReadableTime(localBackupMeta.cachedAt)} · ${localBackupMeta.totalRecords.toLocaleString('en-IN')} records)`
                  : 'Read-only recovery available if a local cache was synced.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOfflineViewerArchive(null);
                  setOfflineViewerOpen(true);
                }}
                className="px-3 py-1.5 rounded-[6px] bg-white text-[#141923] font-semibold hover:bg-[#F7F8FA] whitespace-nowrap cursor-pointer"
              >
                Open Local Backup
              </button>
              <button
                type="button"
                onClick={() => {
                  void loadLocalBackupSnapshot().then((snap) => {
                    if (!snap) {
                      pushToast('No local crash cache found on this browser yet.', 'error');
                      return;
                    }
                    const f = downloadBackupOfflineHtml(snap);
                    pushToast(`Downloaded offline viewer: ${f}`);
                  });
                }}
                className="px-3 py-1.5 rounded-[6px] bg-[#B81D38] text-white font-semibold hover:opacity-90 whitespace-nowrap cursor-pointer"
              >
                Download Offline HTML
              </button>
            </div>
          </div>
        )}

        {/* Unified Single-Row Light Neutral Top Menu Bar with Hover & Click Dropdowns */}
        <TopMenuBar
          brandTitle={sidebarBrandTitle}
          brandSubtitle={sidebarBrandSubtitle}
          roleBadgeLabel={isAgentPortal ? 'Sales Agent' : undefined}
          sections={filteredNavSections}
          activeView={activeView}
          onSelectView={setActiveView}
          profile={profile}
          currentMasterProfile={currentMasterProfile}
          mobileNavOpen={mobileNavOpen}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onCloseMobileNav={() => setMobileNavOpen(false)}
          onOpenQuickSearch={
            !isVendorOnlyPortal
              ? () => setCommandPaletteOpen(true)
              : undefined
          }
          onUpdateUsername={handleUpdateOwnUsername}
          onPreviewAuthGate={() => setPreviewAuthGate(true)}
          onSignOut={handleSignOut}
          showChristmas={showDashboardChristmas}
          christmasGreeting={
            showDashboardChristmas ? (
              <ChristmasGreetingCue variant="header" />
            ) : undefined
          }
          christmasLights={
            showDashboardChristmas ? (
              <ChristmasFairyLights placement="header" />
            ) : undefined
          }
          utilitySlot={
            <div
              ref={quickVoucherMenuRef}
              className="relative flex items-center gap-2 shrink-0"
            >
              {/* Unified Ghost Icon Utility Cluster (Uniform h-9 Optical Rhythm) */}
              <div className="flex items-center gap-1 shrink-0">
                {/* Global Quick Search Trigger (Ctrl+K or /) */}
                {!isVendorOnlyPortal && (
                  <button
                    type="button"
                    onClick={() => setCommandPaletteOpen(true)}
                    title="Quick Search Orders, Slips, Bales & Parties (Ctrl+K or /)"
                    aria-label="Quick search"
                    className="h-9 w-9 2xl:w-auto 2xl:px-2 flex items-center justify-center gap-1.5 leading-none rounded-[6px] text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.96]"
                  >
                    <Search className="w-[17px] h-[17px] block shrink-0" aria-hidden="true" />
                    <kbd className="hidden 2xl:inline-flex kbd-key">
                      Ctrl K
                    </kbd>
                  </button>
                )}

                {/* Notification Center (Alt+N) */}
                <NotificationCenterPopover
                  open={notificationsOpen}
                  onOpenChange={setNotificationsOpen}
                  notifications={userNotifications}
                  preferences={notificationPrefs}
                  loading={userNotificationsLoading}
                  onNavigate={handleNavigateFromNotification}
                  onToggleRead={handleToggleNotificationRead}
                  onMarkAllRead={handleMarkAllNotificationsRead}
                  onUpdatePreferences={handleUpdateNotificationPreferences}
                />

                {/* My Notes Trigger (Alt+M) */}
                <button
                  type="button"
                  onClick={() => setMyNotesOpen((prev) => !prev)}
                  aria-expanded={myNotesOpen}
                  title="My Quick Notes (Alt+M)"
                  aria-label="Open My Notes"
                  className={`h-9 ${
                    userNotes.length > 0 ? 'min-w-[36px] px-2 gap-1' : 'w-9'
                  } flex items-center justify-center leading-none rounded-[6px] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.96] ${
                    myNotesOpen
                      ? 'bg-[#141923] text-white'
                      : 'text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06]'
                  }`}
                >
                  <StickyNote className="w-[17px] h-[17px] block shrink-0" aria-hidden="true" />
                  {userNotes.length > 0 && (
                    <span
                      className={`hidden sm:inline font-mono tabular-nums text-[11px] font-semibold leading-none ${
                        myNotesOpen ? 'text-white/85' : 'text-[#596273]'
                      }`}
                    >
                      {userNotes.length}
                    </span>
                  )}
                </button>

                {/* Quick-Add Task Trigger (Alt+T) */}
                {!isVendorOnlyPortal && (
                  <button
                    type="button"
                    onClick={() => setQuickAddTaskOpen(true)}
                    title="Quick Add Task (Alt+T)"
                    aria-label="Quick add task"
                    className="h-9 w-9 flex items-center justify-center leading-none rounded-[6px] text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.96]"
                  >
                    <Sun className="w-[17px] h-[17px] block shrink-0" aria-hidden="true" />
                  </button>
                )}

                {profile.role === 'client' && (
                  <button
                    type="button"
                    onClick={() => setClientChatOpen((prev) => !prev)}
                    aria-expanded={clientChatOpen}
                    title="Order Support Assistant"
                    aria-label="Order Support Assistant"
                    className={`h-9 min-w-[36px] px-2 flex items-center justify-center gap-1.5 leading-none rounded-[6px] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                      clientChatOpen
                        ? 'bg-[#141923] text-white'
                        : 'text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06]'
                    }`}
                  >
                    <MessageSquare className="w-[17px] h-[17px] block shrink-0" aria-hidden="true" />
                    <span className="hidden xl:inline">Assistant</span>
                  </button>
                )}

                {profile.role === 'client' &&
                  !isVendorOnlyPortal &&
                  perms.canReplyTickets &&
                  activeView !== 'tickets' && (
                    <button
                      type="button"
                      onClick={() => setNewTicketModal({ open: true })}
                      title="Raise CRM Ticket"
                      aria-label="Raise CRM Ticket"
                      className="h-9 min-w-[36px] px-2 flex items-center justify-center gap-1.5 leading-none rounded-[6px] text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                    >
                      <MessageSquarePlus className="w-[17px] h-[17px] block shrink-0" aria-hidden="true" />
                      <span className="hidden xl:inline">Ticket</span>
                    </button>
                  )}
              </div>

              {/* Morning Briefing Trigger (Working Staff — Module-Access Digest) */}
              {perms.isStaff && currentStaffMorningDigest && (
                <MorningBriefingButton
                  urgentCount={currentStaffMorningDigest.totals.urgentCount}
                  dueTodayCount={currentStaffMorningDigest.totals.dueTodayCount}
                  reviewedToday={morningBriefingReviewedToday}
                  open={morningBriefingOpen}
                  onClick={() => setMorningBriefingOpen((prev) => !prev)}
                />
              )}

              {/* Multipurpose Primary Action Button (+ New) */}
              {!isVendorOnlyPortal && !effectiveAccess.limitations.readOnlyMode && (
                <NewActionMenu
                  open={quickVoucherMenuOpen}
                  onToggle={() => setQuickVoucherMenuOpen((prev) => !prev)}
                  onClose={() => setQuickVoucherMenuOpen(false)}
                  isStaff={perms.isStaff}
                  isAgentPortal={isAgentPortal}
                  hasParties={parties.length > 0}
                  canCreateOrders={perms.canCreateOrders}
                  canManagePurchases={
                    effectiveAccess.powers.canManageVendorsAndPurchases &&
                    effectiveAccess.allowedModules.includes('purchases')
                  }
                  canManagePricelists={
                    perms.isAdminOrAbove &&
                    effectiveAccess.powers.canManagePricelists &&
                    effectiveAccess.allowedModules.includes('pricelists')
                  }
                  canManagePackingSlips={
                    perms.canManagePackingSlips &&
                    effectiveAccess.allowedModules.includes('packing')
                  }
                  canManageBaleMovements={
                    perms.canManageBaleMovements &&
                    effectiveAccess.allowedModules.includes('bale-movement')
                  }
                  canManageWarp={
                    effectiveAccess.powers.canManageProduction &&
                    effectiveAccess.allowedModules.includes('warp')
                  }
                  canManageDuties={
                    effectiveAccess.powers.canManageDuties &&
                    effectiveAccess.allowedModules.includes('duties')
                  }
                  canCreateItem={
                    perms.canManageItems &&
                    (effectiveAccess.allowedModules.includes('items') ||
                      effectiveAccess.allowedModules.includes('masters'))
                  }
                  canCreateParty={
                    perms.canManageParties &&
                    (effectiveAccess.allowedModules.includes('parties') ||
                      effectiveAccess.allowedModules.includes('masters'))
                  }
                  canCreateTransport={
                    perms.canManageMasters &&
                    effectiveAccess.allowedModules.includes('masters')
                  }
                  canReplyTickets={perms.canReplyTickets}
                  onNewSalesOrder={() => setNewOrderOpen(true)}
                  onShareOrderLink={
                    perms.isStaff
                      ? () => setShareOrderLinkModal({ open: true })
                      : undefined
                  }
                  onQuickCreateVoucher={(kind: QuickCreateVoucherKind) => {
                    setQuickCreateVoucher({ kind, nonce: Date.now() });
                    const viewMap: Record<
                      QuickCreateVoucherKind,
                      | 'purchases'
                      | 'pricelists'
                      | 'packing'
                      | 'bale-movement'
                      | 'warp'
                      | 'duties'
                    > = {
                      purchase_order: 'purchases',
                      purchase_entry: 'purchases',
                      pricelist: 'pricelists',
                      packing_slip: 'packing',
                      bale_movement: 'bale-movement',
                      warp_beam: 'warp',
                      duty_assignment: 'duties',
                    };
                    setActiveView(viewMap[kind]);
                  }}
                  onQuickCreateMaster={(kind) => setQuickCreateMasterKind(kind)}
                  onNewTicket={() => setNewTicketModal({ open: true })}
                />
              )}
            </div>
          }
        />

        {/* Active View Canvas — 8-Point Grid Content Container */}
        <div className="flex-1 min-w-0 flex flex-col">
        <main className="flex-1 px-4 py-4 pb-24 sm:px-6 sm:py-6 md:pb-8 lg:px-8 lg:py-8 lg:pb-12 max-w-[1480px] w-full mx-auto">
          {activeView !== 'dashboard' && (
            <nav
              aria-label="Breadcrumb"
              className="mb-4 sm:mb-6 flex items-baseline gap-2 min-w-0"
            >
              {!isVendorOnlyPortal && (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveView('dashboard')}
                    className="text-[12px] font-medium text-[#596273] hover:text-[#141923] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Overview
                  </button>
                  <span
                    aria-hidden="true"
                    className="text-[#141923]/25 text-[12px] select-none"
                  >
                    /
                  </span>
                </>
              )}
              {activeSectionLabel && activeSectionLabel !== 'Overview' && (
                <>
                  <span className="text-[12px] font-medium text-[#596273] whitespace-nowrap shrink-0">
                    {activeSectionLabel}
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-[#141923]/25 text-[12px] select-none"
                  >
                    /
                  </span>
                </>
              )}
              <h1 className="font-display text-[18px] font-semibold text-[#141923] truncate tracking-[-0.02em]">
                {viewTitles[activeView]}
              </h1>
            </nav>
          )}
          {profile.role !== 'super_admin' &&
            effectiveAccess.limitations.readOnlyMode && (
              <div className="mb-4 px-4 py-2.5 rounded-lg border border-amber-200 bg-amber-50/90 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>
                    Read-only access is enabled by Super Admin. Creating or
                    editing vouchers is restricted.
                  </span>
                </div>
                {effectiveAccess.limitations.dailyActionNote && (
                  <span className="text-[11px] text-amber-800">
                    Note: {effectiveAccess.limitations.dailyActionNote}
                  </span>
                )}
              </div>
            )}

          {!isCurrentModuleAllowed ? (
            <div className="arcline-surface max-w-md mx-auto my-12 p-7 text-center">
              <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto mb-3.5">
                <Lock className="w-5 h-5 text-amber-700" />
              </div>
              <h2 className="font-display text-base font-bold text-[#14204A]">
                Module Restricted by Super Admin
              </h2>
              <p className="mt-1.5 text-xs text-[#44537A] leading-relaxed">
                Your current access policy does not include the{' '}
                <span className="font-semibold text-[#14204A]">
                  {viewTitles[activeView]}
                </span>{' '}
                module.
              </p>
              {effectiveAccess.allowedModules.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveView(effectiveAccess.allowedModules[0])
                  }
                  className="btn-primary mt-5 px-4 py-2 text-xs"
                >
                  Open {viewTitles[effectiveAccess.allowedModules[0]]}
                </button>
              )}
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeView}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              >
          {activeView === 'dashboard' &&
            (isAgentPortal && ownAgentRecord ? (
              <AgentDashboardView
                agent={ownAgentRecord}
                currency={currency}
                parties={parties}
                orders={orders}
                packingSlips={packingSlips}
                baleMovements={baleMovements}
                tickets={tickets}
                onPlaceOrderForParty={(partyId) => {
                  setNewOrderInitialPartyId(partyId || null);
                  setNewOrderOpen(true);
                }}
                onOpenOrder={(id) => setSelectedOrderId(id)}
                onNavigate={(v) => setActiveView(v)}
                onFilterOrdersByParty={(partyId) => {
                  setOrderFilters({ search: '', status: 'ALL', partyId });
                  setActiveView('orders');
                }}
                onRaiseTicketForParty={(partyId) =>
                  setNewTicketModal({ open: true, partyId })
                }
                onOpenPartyProfile={handleOpenPartyProfile}
                onOpenItemProfile={handleOpenItemProfile}
              />
            ) : (
              <DashboardView
                role={profile.role}
                currency={currency}
                orders={orders}
                parties={parties}
                agents={agents}
                packingSlips={packingSlips}
                baleMovements={baleMovements}
                alertRules={dispatchAlertRules}
                alertLogs={dispatchAlertLogs}
                companyName={companyTitle}
                tickets={tickets}
                waitingGroups={waitingGroups}
                looms={looms}
                manufacturingUnits={manufacturingUnits}
                partyCount={parties.length}
                loading={dataLoading}
                error={dataError}
                onRetry={() => {
                  setDataError(null);
                  setSubscriptionRefreshKey((k) => k + 1);
                }}
                onOpenNewOrder={() => setNewOrderOpen(true)}
                onOpenNewTicket={() => setNewTicketModal({ open: true })}
                onOpenOrder={(id) => setSelectedOrderId(id)}
                onOpenTicket={(id) => {
                  setSelectedTicketId(id);
                  setActiveView('tickets');
                }}
                onOpenPartyProfile={handleOpenPartyProfile}
                onOpenItemProfile={handleOpenItemProfile}
                onNavigate={(v) => setActiveView(v)}
                onQuickCopyWhatsAppAlert={handleQuickCopyWhatsAppAlert}
                onQuickSendGmailAlert={handleQuickSendGmailAlert}
                onNavigateFilteredOrders={(status) => {
                  setOrderFilters({
                    search: '',
                    status,
                    partyId: 'ALL',
                    cityKey: undefined,
                    cityLabel: undefined,
                  });
                  setActiveView('orders');
                }}
                onFilterOrdersByParty={(partyId) => {
                  setOrderFilters({
                    search: '',
                    status: 'ALL',
                    partyId,
                    cityKey: undefined,
                    cityLabel: undefined,
                  });
                  setActiveView('orders');
                }}
                onNavigateCityOrders={({ cityKey, cityLabel }) => {
                  setOrderFilters({
                    search: '',
                    status: 'ACTIVE',
                    partyId: 'ALL',
                    cityKey,
                    cityLabel,
                  });
                  setActiveView('orders');
                }}
                onNavigateWaitingSearch={(searchText) => {
                  setWaitingSearch(searchText);
                  setActiveView('waiting');
                }}
              />
            ))}

          {activeView === 'my-day' && (
            <MyDayTasksView
              taskLists={taskLists}
              tasks={tasks}
              currentUserEmail={profile.email}
              currentUserUid={profile.uid}
              isStaff={perms.isStaff}
              staffOptions={taskStaffOptions}
              parties={parties}
              orders={orders}
              packingSlips={packingSlips}
              onCreateTaskList={handleCreateTaskList}
              onUpdateTaskList={handleUpdateTaskList}
              onDeleteTaskList={handleDeleteTaskList}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onToggleTask={handleToggleTask}
              onTriageTask={handleTriageTask}
              onDeleteTask={handleDeleteTask}
              onOpenLinkedEntity={handleOpenTaskLinkedEntity}
              focusTaskId={focusTaskId}
              onClearFocusTask={() => setFocusTaskId(null)}
              mentionParticipants={mentionParticipants}
            />
          )}

          {activeView === 'reports' && perms.isStaff && (
            <ReportsView
              bundle={{
                orders,
                waitingGroups,
                parties,
                agents,
                items,
                packingSlips,
                baleMovements,
                looms,
                loomProductionLogs,
                warpBeams,
                manufacturingUnits,
                vendors,
                purchases,
                purchaseOrders,
                attendanceRecords,
                dutyAssignments,
                tickets,
                masterRecords,
                currency,
                canViewFullContactPhones:
                  profile.role === 'super_admin' ||
                  effectiveAccess.powers.canViewFullContactPhones,
              }}
              profile={profile}
              companyName={companyTitle}
              canExport={
                profile.role === 'super_admin' ||
                (effectiveAccess.powers.canExportAndPrint &&
                  effectiveAccess.limitations.allowBulkExports)
              }
              hidePricesLocked={hidePricesLocked}
              onNotify={(message, tone) =>
                pushToast(message, tone === 'error' ? 'error' : 'info')
              }
              onInspectSalesOrder={(order) => setSelectedOrderId(order.id)}
              onInspectPackingSlip={(slip) =>
                handlePrintPackingSlip(slip, 'both', 'preview')
              }
              onInspectPurchaseOrder={(po) =>
                handlePrintPurchaseOrder(po, 'preview')
              }
              onInspectPurchaseEntry={(entry) =>
                handlePrintPurchase(entry, 'preview')
              }
              onJumpToBaleMovement={(baleNumber) => {
                setBaleInitialSearch(baleNumber);
                setActiveView('bale-movement');
              }}
            />
          )}

          {activeView === 'pricelists' && (
            <PricelistsView
              role={profile.role}
              currency={currency}
              companyTitle={companyTitle}
              counter={pricelistCounter}
              pricelists={pricelists}
              parties={parties}
              items={items}
              openNewSignal={
                quickCreateVoucher?.kind === 'pricelist'
                  ? quickCreateVoucher.nonce
                  : 0
              }
              onClearOpenNewSignal={() => setQuickCreateVoucher(null)}
              onRemindInMyDay={handleRemindInMyDay}
              onCreatePricelist={async (input) => {
                const created = await createPricelistAtomic(
                  input,
                  parties,
                  firebaseUser.uid
                );
                logAudit({
                  module: 'Pricelists',
                  action: 'CREATE',
                  entityType: 'Pricelist',
                  entityId: created.id,
                  entityRef: created.pricelistNumber,
                  summary: `Created Pricelist ${created.pricelistNumber} (${created.name}) with ${created.items.length} rate rows`,
                });
                pushToast(
                  `Created Pricelist ${created.pricelistNumber} (${created.name}).`
                );
                return created;
              }}
              onUpdatePricelist={async (existing, input) => {
                await updatePricelistRecord(existing, input, parties);
                const changes = computeFieldChanges(
                  {
                    name: existing.name,
                    validUntil: existing.validUntil,
                    paymentTerms: existing.paymentTerms,
                    status: existing.status,
                    itemsCount: existing.items.length,
                    partyIds: existing.partyIds.length,
                    remarks: existing.remarks || '',
                  },
                  {
                    name: input.name,
                    validUntil: input.validUntil,
                    paymentTerms: input.paymentTerms,
                    status: input.status,
                    itemsCount: input.items.length,
                    partyIds: input.partyIds.length,
                    remarks: input.remarks || '',
                  },
                  [
                    { label: 'Name', get: (r) => r.name },
                    { label: 'Valid Until', get: (r) => r.validUntil },
                    { label: 'Payment Terms', get: (r) => r.paymentTerms },
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Rate Rows', get: (r) => r.itemsCount },
                    { label: 'Tagged Parties', get: (r) => r.partyIds },
                    { label: 'Remarks', get: (r) => r.remarks },
                  ]
                );
                logAudit({
                  module: 'Pricelists',
                  action: 'UPDATE',
                  entityType: 'Pricelist',
                  entityId: existing.id,
                  entityRef: existing.pricelistNumber,
                  summary: `Updated Pricelist ${existing.pricelistNumber} (${input.name})`,
                  changes,
                });
                pushToast(`Updated Pricelist ${existing.pricelistNumber}.`);
              }}
              onUpdatePricelistStatus={async (pricelistId, nextStatus) => {
                const prevPl = pricelists.find((p) => p.id === pricelistId);
                await updatePricelistStatus(pricelistId, nextStatus);
                logAudit({
                  module: 'Pricelists',
                  action: 'STATUS_CHANGE',
                  entityType: 'Pricelist',
                  entityId: pricelistId,
                  entityRef: prevPl?.pricelistNumber || pricelistId,
                  summary: `Changed Pricelist ${prevPl?.pricelistNumber || pricelistId} status to ${nextStatus}`,
                  changes: [
                    {
                      field: 'Status',
                      before: prevPl?.status || '—',
                      after: nextStatus,
                    },
                  ],
                });
                pushToast(`Updated pricelist status to ${nextStatus}.`);
              }}
              onDeletePricelist={async (pricelistId) => {
                const target = pricelists.find((p) => p.id === pricelistId);
                await requestAuditedAction({
                  title: 'Delete Pricelist',
                  targetSummary: target
                    ? `${target.pricelistNumber} — ${target.name} (${target.items.length} rate rows)`
                    : `Pricelist ID ${pricelistId}`,
                  actionLabel: 'Delete Pricelist',
                  tone: 'danger',
                  run: async (reason) => {
                    await deletePricelistRecord(pricelistId);
                    logAudit({
                      module: 'Pricelists',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Pricelist',
                      entityId: pricelistId,
                      entityRef: target?.pricelistNumber || pricelistId,
                      summary: `Deleted Pricelist ${target?.pricelistNumber || pricelistId}${target ? ` (${target.name})` : ''}`,
                      reason,
                    });
                    pushToast('Deleted pricelist.');
                  },
                });
              }}
              onPrintPricelist={handlePrintPricelist}
              onCopyWhatsApp={handleCopyPricelistWhatsApp}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenItemProfile={handleOpenItemProfile}
            />
          )}

          {activeView === 'orders' && (
            <OrdersView
              role={profile.role}
              currency={currency}
              orders={orders}
              parties={parties}
              agents={agents}
              isAgentPortal={isAgentPortal}
              filters={orderFilters}
              onChangeFilters={setOrderFilters}
              onOpenOrder={(id) => setSelectedOrderId(id)}
              onEditOrder={
                perms.canEditSalesOrders
                  ? (order) => setEditingOrderId(order.id)
                  : undefined
              }
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenItemProfile={handleOpenItemProfile}
              onOpenNewOrder={() => setNewOrderOpen(true)}
              onExportCSV={handleExportCSV}
              onExportExcel={handleExportOrdersExcel}
              onOpenBalanceReport={() => setBalanceReportModal({ open: true })}
              onReconcileAllocations={
                isStaffRole(profile.role)
                  ? async () => {
                      const res = await reconcilePartyOrderAllocations(
                        orderFilters.partyId !== 'ALL'
                          ? orderFilters.partyId
                          : undefined
                      );
                      pushToast(res.message);
                    }
                  : undefined
              }
              onShareOrderLink={
                isStaffRole(profile.role)
                  ? () =>
                      setShareOrderLinkModal({
                        open: true,
                        partyId:
                          orderFilters.partyId !== 'ALL'
                            ? orderFilters.partyId
                            : undefined,
                      })
                  : undefined
              }
              bookmarks={orderBookmarks}
              bookmarkTags={bookmarkTags}
              onOpenBookmarkModal={(order) => setBookmarkModalOrder(order)}
              onOpenScrapOrder={
                perms.isAdminOrAbove ? (order) => setScrapModalOrder(order) : undefined
              }
              onOpenRestoreOrder={
                perms.isAdminOrAbove ? (order) => setRestoreModalOrder(order) : undefined
              }
            />
          )}

          {activeView === 'scrapped' && perms.isAdminOrAbove && (
            <ScrappedOrdersView
              orders={orders}
              parties={parties}
              currency={currency}
              canScrapAndRestore={perms.isAdminOrAbove}
              onOpenOrder={(id) => setSelectedOrderId(id)}
              onOpenRestoreModal={(order) => setRestoreModalOrder(order)}
              onOpenScrapModal={(order) => setScrapModalOrder(order)}
            />
          )}

          {activeView === 'bookmarks' && (
            <BookmarksView
              role={profile.role}
              currentUid={firebaseUser.uid}
              currency={currency}
              orders={orders}
              parties={parties}
              bookmarks={orderBookmarks}
              tags={bookmarkTags}
              onOpenOrder={(id) => setSelectedOrderId(id)}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenBookmarkModal={(order) => setBookmarkModalOrder(order)}
              onQuickChangeTag={async (orderId, bookmark, nextTagId) => {
                await saveOrderBookmarkRecord(orderId, {
                  tagId: nextTagId,
                  note: bookmark.note || '',
                  visibility: bookmark.visibility,
                  bookmarkId: bookmark.id,
                });
                const nextTag = bookmarkTags.find((t) => t.id === nextTagId);
                pushToast(
                  nextTag
                    ? `Moved bookmark to "${nextTag.name}".`
                    : 'Updated bookmark tag.'
                );
              }}
              onRemoveBookmark={async (orderId, bookmarkId) => {
                await removeOrderBookmarkRecord(orderId, bookmarkId);
                pushToast('Order bookmark removed.');
              }}
              onCreateTag={async (input: {
                name: string;
                colorKey: BookmarkColorKey;
                description?: string;
              }) => {
                const created = await createBookmarkTagRecord(input);
                pushToast(`Created tag "${created.name}".`);
                return created;
              }}
              onUpdateTag={async (tagId, input) => {
                const updated = await updateBookmarkTagRecord(tagId, input);
                pushToast(`Updated tag "${updated.name}".`);
                return updated;
              }}
              onDeleteTag={async (tagId, reassignTagId) => {
                await deleteBookmarkTagRecord(tagId, reassignTagId);
                pushToast('Bookmark tag deleted.');
              }}
            />
          )}

          {activeView === 'waiting' && (
            <WaitingListView
              role={profile.role}
              currency={currency}
              waitingGroups={waitingGroups}
              items={items}
              orders={orders}
              baleMovements={baleMovements}
              packingSlips={packingSlips}
              searchText={waitingSearch}
              onSearchChange={setWaitingSearch}
              onQuickDispatch={handleQuickDispatch}
              onOpenOrder={(id) => setSelectedOrderId(id)}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenItemProfile={handleOpenItemProfile}
              onExportAction={handleWaitingExportAction}
            />
          )}

          {activeView === 'supply' && (
            <SupplyView
              role={profile.role}
              currency={currency}
              orders={orders}
              packingSlips={packingSlips}
              items={items}
              searchText={supplySearch}
              onSearchChange={setSupplySearch}
              onOpenOrder={(id) => setSelectedOrderId(id)}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenItemProfile={handleOpenItemProfile}
              onInspectPackingSlip={(slip) =>
                handlePrintPackingSlip(slip, 'both', 'preview')
              }
              onNavigateToQueue={() => setActiveView('waiting')}
            />
          )}

          {activeView === 'packing' && (
            <PackingSlipsView
              role={profile.role}
              currency={currency}
              companyTitle={companyTitle}
              packingSlips={packingSlips}
              packingAllocations={packingAllocations}
              baleMovements={baleMovements}
              packingCounter={packingCounter}
              parties={parties}
              items={items}
              orders={orders}
              mentionParticipants={mentionParticipants}
              tawkLiveSupportEnabled={isTawkClientPortalLive}
              onOpenLiveSupport={handleOpenLiveSupport}
              qrMode={packingQrMode}
              onChangeQrMode={setPackingQrMode}
              prefillOrder={packingPrefillOrder}
              onClearPrefillOrder={() => setPackingPrefillOrder(null)}
              initialSelectedSlipId={initialSlipIdFromUrl}
              onClearInitialSelectedSlipId={() => setInitialSlipIdFromUrl(null)}
              openNewSignal={
                quickCreateVoucher?.kind === 'packing_slip'
                  ? quickCreateVoucher.nonce
                  : 0
              }
              onClearOpenNewSignal={() => setQuickCreateVoucher(null)}
              onRemindInMyDay={handleRemindInMyDay}
              onCreatePackingSlip={async (input) => {
                const created = await createPackingSlipAtomic(
                  input,
                  firebaseUser.uid
                );
                const slipQty = input.items.reduce((s, r) => s + Number(r.quantity || 0), 0);
                const slipTotal = input.items.reduce((s, r) => s + Number(r.total || 0), 0);
                const settleNote = created.settlementSummary?.message
                  ? ` · ${created.settlementSummary.message}`
                  : '';
                logAudit({
                  module: 'Packing Slips',
                  action: 'CREATE',
                  entityType: 'Packing Slip',
                  entityId: created.id,
                  entityRef: created.serialNumber,
                  summary: `Created Packing Slip ${created.serialNumber} for ${input.party.name} (${slipQty} qty, ${formatMoney(slipTotal, currency)})${settleNote}`,
                });
                pushToast(
                  `Created ${created.serialNumber}${
                    created.partySerialNumber
                      ? ` (${created.partySerialNumber})`
                      : ''
                  }${settleNote}.`
                );
                void triggerAutoGmailForSavedPackingSlip({
                  id: created.id,
                  serialNumber: created.serialNumber,
                  partySerialNumber: created.partySerialNumber,
                  date: input.date,
                  partyId: input.party.id,
                  partyName: input.party.name,
                  partyCode: input.party.code,
                  partyPortalGmail: input.party.portalGmail || '',
                  portalEnabled: Boolean(input.party.portalEnabled),
                  agentId: input.party.agentId,
                  agentName: input.party.agentName,
                  agentPortalGmail: input.party.agentPortalGmail,
                  orderId: input.orderId || '',
                  orderNumber: input.orderNumber || '',
                  transport: input.transport || '',
                  bookingStation: input.bookingStation || '',
                  baleCount: input.baleCount || 0,
                  lrNumber: input.lrNumber || '',
                  remarks: input.remarks || '',
                  items: input.items,
                  totalQuantity: slipQty,
                  grandTotal: slipTotal,
                  ownerUid: firebaseUser.uid,
                });
                return created.id;
              }}
              onUpdatePackingSlip={async (slip, input) => {
                const updatedRes = await updatePackingSlipRecord(
                  slip,
                  input,
                  profile.displayName,
                  profile.role
                );
                const nextQty = input.items.reduce((s, r) => s + Number(r.quantity || 0), 0);
                const nextGrand = input.items.reduce((s, r) => s + Number(r.total || 0), 0);
                const changes = computeFieldChanges(
                  {
                    date: slip.date,
                    partyName: slip.partyName,
                    orderNumber: slip.orderNumber || '',
                    transport: slip.transport || '',
                    bookingStation: slip.bookingStation || '',
                    totalQuantity: slip.totalQuantity,
                    grandTotal: slip.grandTotal,
                  },
                  {
                    date: input.date,
                    partyName: input.party.name,
                    orderNumber: input.orderNumber || '',
                    transport: input.transport || '',
                    bookingStation: input.bookingStation || '',
                    totalQuantity: nextQty,
                    grandTotal: nextGrand,
                  },
                  [
                    { label: 'Slip Date', get: (r) => r.date },
                    { label: 'Party', get: (r) => r.partyName },
                    { label: 'Order #', get: (r) => r.orderNumber },
                    { label: 'Transport', get: (r) => r.transport },
                    { label: 'Booking Station', get: (r) => r.bookingStation },
                    { label: 'Total Qty', get: (r) => r.totalQuantity },
                    { label: 'Grand Total', get: (r) => r.grandTotal },
                  ]
                );
                logAudit({
                  module: 'Packing Slips',
                  action: 'UPDATE',
                  entityType: 'Packing Slip',
                  entityId: slip.id,
                  entityRef: input.serialNumber || slip.serialNumber,
                  summary: `Updated Packing Slip ${input.serialNumber || slip.serialNumber} (${input.party.name})`,
                  changes,
                });
                const settleNote = updatedRes.settlementSummary?.message
                  ? ` · ${updatedRes.settlementSummary.message}`
                  : '';
                pushToast(
                  `Updated ${input.serialNumber || slip.serialNumber}${settleNote}.`
                );
              }}
              onDeletePackingSlip={async (slip) => {
                await requestAuditedAction({
                  title: 'Delete Packing Slip',
                  targetSummary: `${slip.serialNumber} — ${slip.partyName} (${slip.totalQuantity} qty · ${formatMoney(slip.grandTotal, currency)})`,
                  actionLabel: 'Delete Packing Slip',
                  tone: 'danger',
                  run: async (reason) => {
                    const delRes = await deletePackingSlipRecord(
                      slip,
                      profile.displayName,
                      profile.role
                    );
                    logAudit({
                      module: 'Packing Slips',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Packing Slip',
                      entityId: slip.id,
                      entityRef: slip.serialNumber,
                      summary: `Deleted Packing Slip ${slip.serialNumber} (${slip.partyName})`,
                      reason,
                    });
                    const revNote =
                      delRes.reversedOrders && delRes.reversedOrders.length > 0
                        ? ` · Reversed allocation on ${delRes.reversedOrders.join(', ')}`
                        : '';
                    pushToast(`Deleted Packing Slip ${slip.serialNumber}${revNote}.`);
                  },
                });
              }}
              onPrintPackingSlip={handlePrintPackingSlip}
              onCopyPackingSlip={handleCopyPackingSlip}
              onOpenOrder={(id) => setSelectedOrderId(id)}
              onLogBaleForSlip={handleLogBaleForSlip}
              masterTransports={activeMasterTransports}
              masterSupervisors={activeMasterSupervisors}
              masterManagers={activeMasterManagers}
              onUpdatePackingSlipStakeholders={async (slip, patch) => {
                await updatePackingSlipStakeholdersRecord(slip, patch);
                const changes = computeFieldChanges(
                  {
                    packingSupervisor: slip.packingSupervisor || '',
                    billingManager: slip.billingManager || '',
                  },
                  {
                    packingSupervisor:
                      patch.packingSupervisor ?? slip.packingSupervisor ?? '',
                    billingManager:
                      patch.billingManager ?? slip.billingManager ?? '',
                  },
                  [
                    { label: 'Packing Supervisor', get: (r) => r.packingSupervisor },
                    { label: 'Billing Manager', get: (r) => r.billingManager },
                  ]
                );
                logAudit({
                  module: 'Packing Slips',
                  action: 'UPDATE',
                  entityType: 'Packing Slip',
                  entityId: slip.id,
                  entityRef: slip.serialNumber,
                  summary: `Updated stakeholders on Packing Slip ${slip.serialNumber}`,
                  changes,
                });
                pushToast(
                  `Updated stakeholders on Packing Slip ${slip.serialNumber}.`
                );
              }}
              onAppendPackingSlipMessage={async (
                slip,
                text,
                taggedStakeholders
              ) => {
                await appendPackingSlipMessageRecord(
                  slip,
                  profile.displayName,
                  profile.role,
                  text,
                  taggedStakeholders
                );
                pushToast(
                  taggedStakeholders.length > 0
                    ? `Tagged ${taggedStakeholders
                        .map((t) => `@${t}`)
                        .join(', ')} on ${slip.serialNumber}.`
                    : `Posted update on ${slip.serialNumber}.`
                );
              }}
              onCopyStakeholderNotice={handleCopyPackingSlipStakeholderNotice}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenItemProfile={handleOpenItemProfile}
            />
          )}

          {activeView === 'dispatch-alerts' && perms.isStaff && (
            <DispatchAlertsView
              orders={orders}
              packingSlips={packingSlips}
              baleMovements={baleMovements}
              parties={parties}
              agents={agents}
              rules={dispatchAlertRules}
              logs={dispatchAlertLogs}
              companyName={companyTitle}
              currentUserName={profile.displayName}
              currentUserEmail={profile.email}
              canManageRules={perms.isAdminOrAbove}
              onSelectOrder={(order) => setSelectedOrderId(order.id)}
              onShowToast={(msg, tone) =>
                pushToast(msg, tone === 'error' ? 'error' : 'info')
              }
            />
          )}

          {activeView === 'bale-movement' && (
            <BaleMovementView
              role={profile.role}
              companyTitle={companyTitle}
              movements={baleMovements}
              packingSlips={packingSlips}
              orders={orders}
              parties={parties}
              items={items}
              openNewSignal={
                quickCreateVoucher?.kind === 'bale_movement'
                  ? quickCreateVoucher.nonce
                  : 0
              }
              onClearOpenNewSignal={() => setQuickCreateVoucher(null)}
              onCreateMovement={async (input) => {
                const { movement, syncSummary } = await createBaleMovementRecord(
                  input,
                  firebaseUser.uid,
                  profile.displayName,
                  profile.role
                );
                logAudit({
                  module: 'Bale Movements',
                  action: 'CREATE',
                  entityType: 'Bale Movement',
                  entityId: movement.id,
                  entityRef: movement.baleNumber,
                  summary: `Logged Bale Movement ${movement.baleNumber} (${movement.partyName} · ${movement.status})`,
                });
                const syncNote =
                  syncSummary && syncSummary.changed
                    ? ` · Synced ${syncSummary.globalOrderNumber} → ${syncSummary.nextStatus} (Bal Due: ${syncSummary.balanceDueQty.toLocaleString('en-IN')})`
                    : '';
                pushToast(`Logged Bale Movement ${movement.baleNumber}${syncNote}.`);
                if (
                  movement.status === 'To Transport' ||
                  movement.status === 'LR Received'
                ) {
                  void triggerAutoGmailForBaleDispatch(movement);
                }
              }}
              onUpdateMovement={async (movement, input) => {
                const syncSummary = await updateBaleMovementRecord(
                  movement,
                  input,
                  profile.displayName,
                  profile.role
                );
                const changes = computeFieldChanges(
                  {
                    baleNumber: movement.baleNumber,
                    status: movement.status,
                    transport: movement.transport || '',
                    lrNumber: movement.lrNumber || '',
                    lrDate: movement.lrDate || '',
                    carrier: movement.carrier || '',
                    supervisor: movement.supervisor || '',
                    invoiceNumber: movement.invoiceNumber || '',
                    quality: movement.quality || '',
                    godown: movement.godown || '',
                  },
                  {
                    baleNumber: input.baleNumber,
                    status: input.status,
                    transport: input.transport || '',
                    lrNumber: input.lrNumber || '',
                    lrDate: input.lrDate || '',
                    carrier: input.carrier || '',
                    supervisor: input.supervisor || '',
                    invoiceNumber: input.invoiceNumber || '',
                    quality: input.quality || '',
                    godown: input.godown || '',
                  },
                  [
                    { label: 'Bale #', get: (r) => r.baleNumber },
                    { label: 'Stage', get: (r) => r.status },
                    { label: 'Godown', get: (r) => r.godown },
                    { label: 'Transport', get: (r) => r.transport },
                    { label: 'LR No.', get: (r) => r.lrNumber },
                    { label: 'LR Date', get: (r) => r.lrDate },
                    { label: 'Carrier', get: (r) => r.carrier },
                    { label: 'Supervisor', get: (r) => r.supervisor },
                    { label: 'Invoice #', get: (r) => r.invoiceNumber },
                    { label: 'Quality', get: (r) => r.quality },
                  ]
                );
                logAudit({
                  module: 'Bale Movements',
                  action: 'UPDATE',
                  entityType: 'Bale Movement',
                  entityId: movement.id,
                  entityRef: input.baleNumber,
                  summary: `Updated Bale Movement ${input.baleNumber} (${movement.partyName})`,
                  changes,
                });
                const syncNote =
                  syncSummary && syncSummary.changed
                    ? ` · Synced ${syncSummary.globalOrderNumber} → ${syncSummary.nextStatus} (Bal Due: ${syncSummary.balanceDueQty.toLocaleString('en-IN')})`
                    : '';
                pushToast(`Updated Bale Movement ${input.baleNumber}${syncNote}.`);
              }}
              onQuickChangeStatus={async (movement, nextStatus, stageDetails) => {
                const syncSummary: OrderDeliverySyncSummary | null =
                  await updateBaleMovementStatus(
                    movement,
                    nextStatus,
                    profile.displayName,
                    profile.role,
                    stageDetails
                  );
                const stageChanges: Array<{
                  field: string;
                  before: string;
                  after: string;
                }> = [
                  {
                    field: 'Stage',
                    before: movement.status,
                    after: nextStatus,
                  },
                ];
                if (
                  stageDetails?.transport !== undefined &&
                  stageDetails.transport !== (movement.transport || '')
                ) {
                  stageChanges.push({
                    field: 'Transport',
                    before: movement.transport || '',
                    after: stageDetails.transport,
                  });
                }
                if (
                  stageDetails?.lrNumber !== undefined &&
                  stageDetails.lrNumber !== (movement.lrNumber || '')
                ) {
                  stageChanges.push({
                    field: 'LR No.',
                    before: movement.lrNumber || '',
                    after: stageDetails.lrNumber,
                  });
                }
                if (
                  stageDetails?.lrDate !== undefined &&
                  stageDetails.lrDate !== (movement.lrDate || '')
                ) {
                  stageChanges.push({
                    field: 'LR Date',
                    before: movement.lrDate || '',
                    after: stageDetails.lrDate,
                  });
                }
                logAudit({
                  module: 'Bale Movements',
                  action: 'STATUS_CHANGE',
                  entityType: 'Bale Movement',
                  entityId: movement.id,
                  entityRef: movement.baleNumber,
                  summary: `Bale ${movement.baleNumber} stage changed to ${nextStatus}`,
                  changes: stageChanges,
                });
                const syncNote =
                  syncSummary && syncSummary.changed
                    ? ` · Synced ${syncSummary.globalOrderNumber} → ${syncSummary.nextStatus} (Bal Due: ${syncSummary.balanceDueQty.toLocaleString('en-IN')})`
                    : '';
                pushToast(
                  `Bale ${movement.baleNumber} marked ${nextStatus}${syncNote}.`
                );
                if (
                  nextStatus === 'To Transport' ||
                  nextStatus === 'LR Received'
                ) {
                  void triggerAutoGmailForBaleDispatch({
                    ...movement,
                    status: nextStatus,
                    transport: stageDetails?.transport ?? movement.transport,
                    lrNumber: stageDetails?.lrNumber ?? movement.lrNumber,
                    lrDate: stageDetails?.lrDate ?? movement.lrDate,
                  });
                }
              }}
              onDeleteMovement={async (movement) => {
                await requestAuditedAction({
                  title: 'Delete Bale Movement',
                  targetSummary: `Bale ${movement.baleNumber} — ${movement.partyName} (${movement.status})`,
                  actionLabel: 'Delete Bale Movement',
                  tone: 'danger',
                  run: async (reason) => {
                    const syncSummary = await deleteBaleMovementRecord(
                      movement,
                      profile.displayName,
                      profile.role
                    );
                    logAudit({
                      module: 'Bale Movements',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Bale Movement',
                      entityId: movement.id,
                      entityRef: movement.baleNumber,
                      summary: `Deleted Bale Movement ${movement.baleNumber} (${movement.partyName})`,
                      reason,
                    });
                    const syncNote =
                      syncSummary && syncSummary.changed
                        ? ` · Adjusted ${syncSummary.globalOrderNumber} Bal Due: ${syncSummary.balanceDueQty.toLocaleString('en-IN')}`
                        : '';
                    pushToast(`Deleted Bale Movement ${movement.baleNumber}${syncNote}.`);
                  },
                });
              }}
              onPrintDaybook={handlePrintDaybook}
              prefillSlip={balePrefillSlip}
              onClearPrefillSlip={() => setBalePrefillSlip(null)}
              initialSearch={baleInitialSearch}
              onClearInitialSearch={() => setBaleInitialSearch('')}
              masterTransports={activeMasterTransports}
              masterCarriers={activeMasterCarriers}
              masterSupervisors={activeMasterSupervisors}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenItemProfile={handleOpenItemProfile}
            />
          )}

          {activeView === 'masters' && perms.isStaff && (
            <MastersView
              role={profile.role}
              currentUserEmail={profile.email}
              currency={currency}
              masterRecords={masterRecords}
              parties={parties}
              items={items}
              orders={orders}
              pricelists={pricelists}
              waitingGroups={waitingGroups}
              staffRoles={staffRoles}
              workspaceUsers={workspaceUsers}
              onCreateMaster={async (input) => {
                const { record: created, syncedTarget } =
                  await createMasterRecord(
                    input,
                    firebaseUser,
                    profile.role,
                    parties
                  );
                logAudit({
                  module: 'Masters Hub',
                  action: 'CREATE',
                  entityType: created.category,
                  entityId: created.id,
                  entityRef: created.code || created.name,
                  summary: `Added ${created.category} master: ${created.name}${created.portalEnabled ? ` (Portal: ${created.portalEmail})` : ''}`,
                });
                const portalNote =
                  syncedTarget === 'staff'
                    ? ` & enabled ${ROLE_LABELS[created.portalRole || 'data_operator']} portal for ${created.portalEmail}`
                    : syncedTarget === 'client_party'
                    ? ` & synced Client Portal Gmail (${created.portalEmail})`
                    : syncedTarget === 'client_only'
                    ? ` & saved Client Portal Gmail (${created.portalEmail})`
                    : '';
                pushToast(
                  `Added ${created.category}: ${created.name}${
                    created.code ? ` (${created.code})` : ''
                  }${portalNote}.`
                );
                openMasterInvite(created);
              }}
              onUpdateMaster={async (record, input) => {
                const { syncedTarget } = await updateMasterRecord(
                  record,
                  input,
                  firebaseUser,
                  profile.role,
                  parties
                );
                const changes = computeFieldChanges(
                  {
                    name: record.name,
                    category: record.category,
                    phone: record.phone || '',
                    email: record.email || '',
                    status: record.status,
                    portalEnabled: Boolean(record.portalEnabled),
                    portalRole: record.portalRole || '',
                  },
                  {
                    name: input.name,
                    category: input.category,
                    phone: input.phone || '',
                    email: input.email || '',
                    status: input.status,
                    portalEnabled: Boolean(input.portalEnabled),
                    portalRole: input.portalRole || '',
                  },
                  [
                    { label: 'Name', get: (r) => r.name },
                    { label: 'Category', get: (r) => r.category },
                    { label: 'Phone', get: (r) => r.phone },
                    { label: 'Email', get: (r) => r.email },
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Portal Enabled', get: (r) => r.portalEnabled },
                    { label: 'Portal Role', get: (r) => r.portalRole },
                  ]
                );
                logAudit({
                  module: 'Masters Hub',
                  action: 'UPDATE',
                  entityType: input.category,
                  entityId: record.id,
                  entityRef: record.code || input.name,
                  summary: `Updated ${input.category} master: ${input.name}`,
                  changes,
                });
                const portalNote =
                  syncedTarget === 'staff'
                    ? ` & synced ${ROLE_LABELS[input.portalRole || 'data_operator']} portal`
                    : syncedTarget === 'client_party'
                    ? ` & synced Buyer Party Client Portal`
                    : '';
                pushToast(`Updated ${input.category}: ${input.name}${portalNote}.`);
                const prevEmail = (record.portalEmail || record.email || '')
                  .trim()
                  .toLowerCase();
                const nextEmail = (input.portalEmail || input.email || '')
                  .trim()
                  .toLowerCase();
                if (nextEmail && nextEmail !== prevEmail) {
                  openMasterInvite({
                    ...record,
                    ...input,
                    email: input.email?.trim() || '',
                    portalEmail: input.portalEmail?.trim() || '',
                  });
                }
              }}
              onChangeMasterStatus={async (record, status) => {
                await updateMasterRecordStatus(
                  record,
                  status,
                  firebaseUser,
                  profile.role,
                  parties
                );
                logAudit({
                  module: 'Masters Hub',
                  action: 'STATUS_CHANGE',
                  entityType: record.category,
                  entityId: record.id,
                  entityRef: record.code || record.name,
                  summary: `Changed ${record.category} ${record.name} status to ${status}`,
                  changes: [
                    { field: 'Status', before: record.status, after: status },
                  ],
                });
                const portalNote = record.portalEnabled
                  ? status === 'Active'
                    ? ' (portal active)'
                    : ' (portal paused)'
                  : '';
                pushToast(
                  `Updated ${record.name} status to ${status}${portalNote}.`
                );
              }}
              onToggleMasterPortal={async (record, enabled) => {
                const { syncedTarget } = await toggleMasterPortalAccess(
                  record,
                  enabled,
                  firebaseUser,
                  profile.role,
                  parties
                );
                logAudit({
                  module: 'Access Rights',
                  action: 'ROLE_CHANGE',
                  severity: 'warning',
                  entityType: 'Master Portal Access',
                  entityId: record.id,
                  entityRef: record.portalEmail || record.name,
                  summary: enabled
                    ? `Enabled portal access for ${record.name} (${record.portalEmail || record.email})`
                    : `Disabled portal access for ${record.name}`,
                  changes: [
                    {
                      field: 'Portal Enabled',
                      before: record.portalEnabled ? 'Enabled' : 'Disabled',
                      after: enabled ? 'Enabled' : 'Disabled',
                    },
                  ],
                });
                if (enabled) {
                  const targetLabel =
                    syncedTarget === 'client_party'
                      ? 'Client Portal (Party synced)'
                      : ROLE_LABELS[record.portalRole || 'data_operator'];
                  pushToast(
                    `Enabled ${targetLabel} access for ${record.name} (${
                      record.portalEmail || record.email
                    }).`
                  );
                } else {
                  pushToast(`Disabled portal access for ${record.name}.`);
                }
              }}
              onDeleteMaster={async (rec) => {
                await requestAuditedAction({
                  title: `Delete ${rec.category} Master`,
                  targetSummary: `${rec.name}${rec.code ? ` (${rec.code})` : ''}${rec.portalEnabled ? ' · Includes active portal access' : ''}`,
                  actionLabel: 'Delete Master Record',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteMasterRecord(rec, firebaseUser, profile.role);
                    logAudit({
                      module: 'Masters Hub',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: rec.category,
                      entityId: rec.id,
                      entityRef: rec.code || rec.name,
                      summary: `Deleted ${rec.category} master: ${rec.name}`,
                      reason,
                    });
                    pushToast(
                      `Removed ${rec.category}: ${rec.name}${
                        rec.portalEnabled ? ' and revoked portal access' : ''
                      }.`
                    );
                  },
                });
              }}
              onSendInvite={(rec) => openMasterInvite(rec, { allowSelf: true })}
              masterTransports={activeMasterTransports}
              onCreateTransportInline={handleCreateTransportInline}
              onCreateParty={async (input) => {
                const created = await createPartyRecord(
                  input,
                  firebaseUser.uid,
                  parties
                );
                logAudit({
                  module: 'Parties & Portal',
                  action: 'CREATE',
                  entityType: 'Buyer Party',
                  entityId: created.id,
                  entityRef: created.code,
                  summary: `Added Buyer Party ${created.name} (${created.code})${created.preferredTransport ? ` · Transport: ${created.preferredTransport}` : ''}${created.portalEnabled ? ` · Portal: ${created.portalGmail}` : ''}`,
                });
                const taggedCount = input.taggedPricelistIds?.length || 0;
                pushToast(
                  `Added party ${created.name} (${created.code})${
                    taggedCount > 0
                      ? ` with ${taggedCount} tagged ${
                          taggedCount === 1 ? 'pricelist' : 'pricelists'
                        }`
                      : ''
                  }.`
                );
              }}
              onUpdateParty={async (party, updates) => {
                await updatePartyWithPortalSync(party, updates, parties);
                const changes = computeFieldChanges(
                  {
                    name: party.name,
                    gstin: party.gstin || '',
                    city: party.city || '',
                    state: party.state || '',
                    partyGroup: party.partyGroup || '',
                    partySubGroup: party.partySubGroup || '',
                    phone: party.phone || '',
                    preferredTransport: party.preferredTransport || '',
                    bookingStation: party.bookingStation || '',
                    portalEnabled: Boolean(party.portalEnabled),
                    portalGmail: party.portalGmail || '',
                    accountStatus: party.accountStatus || 'Active',
                  },
                  {
                    name: updates.name,
                    gstin: updates.gstin || '',
                    city: updates.city || '',
                    state: updates.state || '',
                    partyGroup: updates.partyGroup || '',
                    partySubGroup: updates.partySubGroup || '',
                    phone: updates.phone || '',
                    preferredTransport: updates.preferredTransport || '',
                    bookingStation: updates.bookingStation || '',
                    portalEnabled: Boolean(updates.portalEnabled),
                    portalGmail: updates.portalGmail || '',
                    accountStatus: updates.accountStatus || party.accountStatus || 'Active',
                  },
                  [
                    { label: 'Party Name', get: (r) => r.name },
                    { label: 'GSTIN', get: (r) => r.gstin },
                    { label: 'City', get: (r) => r.city },
                    { label: 'State', get: (r) => r.state },
                    { label: 'Group', get: (r) => r.partyGroup },
                    { label: 'Sub Group', get: (r) => r.partySubGroup },
                    { label: 'Phone', get: (r) => r.phone },
                    { label: 'Preferred Transport', get: (r) => r.preferredTransport },
                    { label: 'Booking Station', get: (r) => r.bookingStation },
                    { label: 'Client Portal', get: (r) => r.portalEnabled },
                    { label: 'Portal Gmail', get: (r) => r.portalGmail },
                    { label: 'Account Status', get: (r) => r.accountStatus },
                  ]
                );
                logAudit({
                  module: 'Parties & Portal',
                  action: 'UPDATE',
                  entityType: 'Buyer Party',
                  entityId: party.id,
                  entityRef: party.code,
                  summary: `Updated Buyer Party ${updates.name} (${party.code})`,
                  changes,
                });
                pushToast(
                  `Updated ${updates.name} and synced Client Portal & pricelist tags.`
                );
              }}
              onChangePartyStatus={async (party, status) => {
                await updatePartyAccountStatus(party.id, status);
                logAudit({
                  module: 'Parties & Portal',
                  action: 'STATUS_CHANGE',
                  entityType: 'Buyer Party',
                  entityId: party.id,
                  entityRef: party.code,
                  summary: `Changed ${party.name} account status to ${status}`,
                  changes: [
                    {
                      field: 'Account Status',
                      before: party.accountStatus || 'Active',
                      after: status,
                    },
                  ],
                });
                pushToast(`Updated ${party.name} account status to ${status}.`);
              }}
              onDeleteParty={async (party) => {
                await requestAuditedAction({
                  title: 'Delete Buyer Party',
                  targetSummary: `${party.name} (${party.code})${party.portalEnabled ? ` · Client Portal: ${party.portalGmail}` : ''}`,
                  actionLabel: 'Delete Party',
                  tone: 'danger',
                  run: async (reason) => {
                    await deletePartyRecord(party.id, parties);
                    logAudit({
                      module: 'Parties & Portal',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Buyer Party',
                      entityId: party.id,
                      entityRef: party.code,
                      summary: `Deleted Buyer Party ${party.name} (${party.code})`,
                      reason,
                    });
                    pushToast(`Removed party ${party.name}.`);
                  },
                });
              }}
              onBulkImportParties={async (records) => {
                const res = await bulkImportParties(
                  records,
                  parties,
                  firebaseUser.uid
                );
                logAudit({
                  module: 'Parties & Portal',
                  action: 'CREATE',
                  entityType: 'Bulk Party Import',
                  entityRef: `${res.created} added / ${res.updated} updated`,
                  summary: `Bulk imported Buyer Parties (${res.created} added, ${res.updated} updated)`,
                });
                pushToast(
                  `Imported parties: ${res.created} added, ${res.updated} updated.`
                );
                return res;
              }}
              onFilterByParty={(partyId) => {
                setOrderFilters({ search: '', status: 'ALL', partyId });
                setActiveView('orders');
              }}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenItemProfile={handleOpenItemProfile}
              onOpenBalanceReport={(partyId) =>
                setBalanceReportModal({ open: true, partyId })
              }
              onOpenPricelists={() => setActiveView('pricelists')}
              onCreateItem={async (input) => {
                const created = await createCatalogItemRecord(
                  input,
                  firebaseUser.uid,
                  items
                );
                logAudit({
                  module: 'Items Catalog',
                  action: 'CREATE',
                  entityType: 'Catalog Item',
                  entityId: created.id,
                  entityRef: created.itemCode || created.sku,
                  summary: `Added Catalog Item ${created.displayName || created.name} (${created.itemCode || created.sku})`,
                });
                pushToast(
                  `Added ${created.displayName || created.name} (ID: ${
                    created.itemCode || created.sku
                  }).`
                );
              }}
              onUpdateItem={async (id, updates) => {
                const prev = items.find((it) => it.id === id);
                await updateCatalogItemRecord(id, updates);
                const changes = prev
                  ? computeFieldChanges(
                      {
                        itemCode: (prev.itemCode || prev.sku || '').trim().toUpperCase(),
                        name: prev.displayName || prev.name,
                        itemBadge: normalizeItemBadge(prev.itemBadge),
                        group: prev.group || '',
                        unit: prev.unit,
                        defaultRate: prev.defaultRate,
                        fabrics: prev.fabrics || '',
                        itemStatus: normalizeItemStatus(
                          prev.itemStatus ??
                            (prev.catalogVisible === false ? 'Deactivated' : 'Active')
                        ),
                        statusReason: prev.statusReason || '',
                      },
                      {
                        itemCode: (updates.itemCode || updates.sku || prev.itemCode || prev.sku || '')
                          .trim()
                          .toUpperCase(),
                        name: updates.displayName || updates.name,
                        itemBadge: normalizeItemBadge(
                          updates.itemBadge !== undefined ? updates.itemBadge : prev.itemBadge
                        ),
                        group: updates.group || '',
                        unit: updates.unit,
                        defaultRate: updates.defaultRate,
                        fabrics: updates.fabrics || '',
                        itemStatus: normalizeItemStatus(
                          updates.itemStatus ??
                            prev.itemStatus ??
                            (prev.catalogVisible === false ? 'Deactivated' : 'Active')
                        ),
                        statusReason:
                          updates.itemStatus === 'Active'
                            ? ''
                            : updates.statusReason ?? prev.statusReason ?? '',
                      },
                      [
                        { label: 'Item Code', get: (r) => r.itemCode },
                        { label: 'Item Name', get: (r) => r.name },
                        { label: 'Item Badge', get: (r) => r.itemBadge || 'None' },
                        { label: 'Group', get: (r) => r.group },
                        { label: 'Unit', get: (r) => r.unit },
                        { label: 'Default Rate', get: (r) => r.defaultRate },
                        { label: 'Fabrics', get: (r) => r.fabrics },
                        { label: 'Availability Status', get: (r) => r.itemStatus },
                        { label: 'Status Reason', get: (r) => r.statusReason },
                      ]
                    )
                  : [];
                logAudit({
                  module: 'Items Catalog',
                  action: 'UPDATE',
                  entityType: 'Catalog Item',
                  entityId: id,
                  entityRef: updates.itemCode || updates.sku || prev?.itemCode || prev?.sku || id,
                  summary: `Updated Catalog Item ${updates.displayName || updates.name}`,
                  changes,
                });
                pushToast(`Updated item ${updates.displayName || updates.name}.`);
              }}
              onUpdateItemStatus={
                perms.isAdminOrAbove ? handleUpdateItemStatus : undefined
              }
              onUpdateItemBadge={
                perms.canManageItems ? handleUpdateItemBadge : undefined
              }
              onDeleteItem={async (id) => {
                const target = items.find((it) => it.id === id);
                await requestAuditedAction({
                  title: 'Delete Catalog Item',
                  targetSummary: target
                    ? `${target.displayName || target.name} (${target.itemCode || target.sku})`
                    : `Catalog Item ${id}`,
                  actionLabel: 'Delete Item',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteCatalogItemRecord(id);
                    logAudit({
                      module: 'Items Catalog',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Catalog Item',
                      entityId: id,
                      entityRef: target?.itemCode || target?.sku || id,
                      summary: `Deleted Catalog Item ${target?.displayName || target?.name || id}`,
                      reason,
                    });
                    pushToast('Removed item from catalog.');
                  },
                });
              }}
              onBulkImportItems={async (records) => {
                const res = await bulkImportCatalogItems(
                  records,
                  items,
                  firebaseUser.uid
                );
                logAudit({
                  module: 'Items Catalog',
                  action: 'CREATE',
                  entityType: 'Bulk Item Import',
                  entityRef: `${res.created} added / ${res.updated} updated`,
                  summary: `Bulk imported Catalog Items (${res.created} added, ${res.updated} updated)`,
                });
                pushToast(
                  `Imported items: ${res.created} added, ${res.updated} updated.`
                );
                return res;
              }}
              onUpsertStaffRole={async (input) => {
                const existingStaff = staffRoles.find(
                  (s) => s.email.toLowerCase() === input.email.trim().toLowerCase()
                );
                const saved = await upsertStaffRoleAssignment(input, firebaseUser);
                logAudit({
                  module: 'Access Rights',
                  action: 'ROLE_CHANGE',
                  severity: 'warning',
                  entityType: 'Staff Role Assignment',
                  entityId: saved.id,
                  entityRef: saved.email,
                  summary: existingStaff
                    ? `Updated staff role for ${saved.email} to ${ROLE_LABELS[saved.role]}`
                    : `Provisioned ${ROLE_LABELS[saved.role]} access for ${saved.email}`,
                  changes: existingStaff
                    ? [
                        {
                          field: 'Role',
                          before: ROLE_LABELS[existingStaff.role],
                          after: ROLE_LABELS[saved.role],
                        },
                      ]
                    : [
                        {
                          field: 'Role',
                          before: 'None',
                          after: ROLE_LABELS[saved.role],
                        },
                      ],
                });
                pushToast(
                  `Saved ${ROLE_LABELS[saved.role]} access for ${saved.email}.`
                );
                if (!existingStaff) {
                  openStaffInvite(saved);
                }
              }}
              onToggleStaffActive={async (assignment, active) => {
                if (!active) {
                  await requestAuditedAction({
                    title: 'Suspend Staff Access',
                    targetSummary: `${assignment.displayName} (${assignment.email}) — ${ROLE_LABELS[assignment.role]}`,
                    actionLabel: 'Suspend Access',
                    tone: 'warning',
                    presets: [
                      'Employee on leave / temporary suspension',
                      'Staff member resigned / offboarded',
                      'Security review / unauthorized activity check',
                    ],
                    run: async (reason) => {
                      await toggleStaffRoleActive(assignment, false, firebaseUser);
                      logAudit({
                        module: 'Access Rights',
                        action: 'ROLE_CHANGE',
                        severity: 'critical',
                        entityType: 'Staff Role Assignment',
                        entityId: assignment.id,
                        entityRef: assignment.email,
                        summary: `Suspended ${ROLE_LABELS[assignment.role]} access for ${assignment.email}`,
                        reason,
                        changes: [
                          { field: 'Access Active', before: 'Active', after: 'Suspended' },
                        ],
                      });
                      pushToast(`Suspended access for ${assignment.displayName}.`);
                    },
                  });
                } else {
                  await toggleStaffRoleActive(assignment, true, firebaseUser);
                  logAudit({
                    module: 'Access Rights',
                    action: 'ROLE_CHANGE',
                    severity: 'warning',
                    entityType: 'Staff Role Assignment',
                    entityId: assignment.id,
                    entityRef: assignment.email,
                    summary: `Reactivated ${ROLE_LABELS[assignment.role]} access for ${assignment.email}`,
                    changes: [
                      { field: 'Access Active', before: 'Suspended', after: 'Active' },
                    ],
                  });
                  pushToast(`Reactivated access for ${assignment.displayName}.`);
                }
              }}
              onDeleteStaffRole={async (assignment) => {
                await requestAuditedAction({
                  title: 'Revoke Staff Role Access',
                  targetSummary: `${assignment.displayName} (${assignment.email}) — ${ROLE_LABELS[assignment.role]}`,
                  actionLabel: 'Revoke Access',
                  tone: 'danger',
                  presets: [
                    'Employee offboarded / exited organization',
                    'Role reassigned under different account',
                    'Security compliance access cleanup',
                  ],
                  run: async (reason) => {
                    await deleteStaffRoleAssignment(assignment.id);
                    logAudit({
                      module: 'Access Rights',
                      action: 'ROLE_CHANGE',
                      severity: 'critical',
                      entityType: 'Staff Role Assignment',
                      entityId: assignment.id,
                      entityRef: assignment.email,
                      summary: `Revoked ${ROLE_LABELS[assignment.role]} access for ${assignment.email}`,
                      reason,
                      changes: [
                        {
                          field: 'Role',
                          before: ROLE_LABELS[assignment.role],
                          after: 'Revoked',
                        },
                      ],
                    });
                    pushToast(
                      `Revoked ${ROLE_LABELS[assignment.role]} access for ${assignment.email}.`
                    );
                  },
                });
              }}
              onSendStaffInvite={(assignment) =>
                openStaffInvite(assignment, { allowSelf: true })
              }
            />
          )}

          {activeView === 'agents' && perms.isStaff && (
            <AgentsView
              role={profile.role}
              currency={currency}
              agents={agents}
              parties={parties}
              orders={orders}
              baleMovements={baleMovements}
              onCreateAgent={async (input) => {
                const created = await createAgentRecord(
                  input,
                  firebaseUser.uid,
                  parties
                );
                logAudit({
                  module: 'Agents & Portal',
                  action: 'CREATE',
                  entityType: 'Sales Agent',
                  entityId: created.id,
                  entityRef: created.code,
                  summary: `Added Sales Agent ${created.name} (${created.code}) · ${created.portalGmail}`,
                });
                pushToast(
                  `Added agent ${created.name} (${created.code})${
                    input.assignedPartyIds && input.assignedPartyIds.length > 0
                      ? ` with ${input.assignedPartyIds.length} mapped ${
                          input.assignedPartyIds.length === 1
                            ? 'party'
                            : 'parties'
                        }`
                      : ''
                  }.`
                );
                openAgentInvite(created);
              }}
              onUpdateAgent={async (agent, input) => {
                const updated = await updateAgentRecord(agent, input, parties);
                const changes = computeFieldChanges(
                  {
                    name: agent.name,
                    code: agent.code,
                    phone: agent.phone || '',
                    city: agent.city || '',
                    territory: agent.territory || '',
                    portalGmail: agent.portalGmail || '',
                    approvalStatus: agent.approvalStatus,
                    portalEnabled: Boolean(agent.portalEnabled),
                    commissionPct: agent.commissionPct ?? 0,
                  },
                  {
                    name: updated.name,
                    code: updated.code,
                    phone: updated.phone || '',
                    city: updated.city || '',
                    territory: updated.territory || '',
                    portalGmail: updated.portalGmail || '',
                    approvalStatus: updated.approvalStatus,
                    portalEnabled: Boolean(updated.portalEnabled),
                    commissionPct: updated.commissionPct ?? 0,
                  },
                  [
                    { label: 'Agent Name', get: (r) => r.name },
                    { label: 'Code', get: (r) => r.code },
                    { label: 'Phone', get: (r) => r.phone },
                    { label: 'City', get: (r) => r.city },
                    { label: 'Territory', get: (r) => r.territory },
                    { label: 'Portal Gmail', get: (r) => r.portalGmail },
                    { label: 'Approval Status', get: (r) => r.approvalStatus },
                    { label: 'Portal Active', get: (r) => r.portalEnabled },
                    { label: 'Commission %', get: (r) => r.commissionPct },
                  ]
                );
                logAudit({
                  module: 'Agents & Portal',
                  action: 'UPDATE',
                  entityType: 'Sales Agent',
                  entityId: agent.id,
                  entityRef: updated.code,
                  summary: `Updated Sales Agent ${updated.name} (${updated.code})`,
                  changes,
                });
                pushToast(
                  `Updated agent ${updated.name} and synced Agent → Party hierarchy.`
                );
                const prevGmail = (agent.portalGmail || '').trim().toLowerCase();
                const nextGmail = (updated.portalGmail || '').trim().toLowerCase();
                if (nextGmail && nextGmail !== prevGmail) {
                  openAgentInvite(updated);
                }
              }}
              onSendInvite={(agent) => openAgentInvite(agent, { allowSelf: true })}
              onApproveAgent={async (agent) => {
                await updateAgentRecord(
                  agent,
                  {
                    name: agent.name,
                    code: agent.code,
                    phone: agent.phone || '',
                    city: agent.city || '',
                    territory: agent.territory || '',
                    portalGmail: agent.portalGmail,
                    portalEnabled: true,
                    approvalStatus: 'Active',
                    commissionPct: agent.commissionPct ?? 0,
                    notes: agent.notes || '',
                  },
                  parties
                );
                logAudit({
                  module: 'Agents & Portal',
                  action: 'STATUS_CHANGE',
                  entityType: 'Sales Agent',
                  entityId: agent.id,
                  entityRef: agent.code,
                  summary: `Approved Sales Agent ${agent.name} (${agent.portalGmail}) for Agent Portal access`,
                  changes: [
                    {
                      field: 'Approval Status',
                      before: agent.approvalStatus,
                      after: 'Active',
                    },
                  ],
                });
                pushToast(`Approved agent ${agent.name} for Agent Portal.`);
              }}
              onSuspendAgent={async (agent) => {
                await requestAuditedAction({
                  title: 'Suspend Sales Agent Portal Access',
                  targetSummary: `${agent.name} (${agent.code}) · ${agent.portalGmail}`,
                  actionLabel: 'Suspend Agent',
                  tone: 'warning',
                  presets: [
                    'Agent inactive / seasonal pause',
                    'Territory reassigned to another agent',
                    'Compliance or reconciliation hold',
                  ],
                  run: async (reason) => {
                    await updateAgentRecord(
                      agent,
                      {
                        name: agent.name,
                        code: agent.code,
                        phone: agent.phone || '',
                        city: agent.city || '',
                        territory: agent.territory || '',
                        portalGmail: agent.portalGmail,
                        portalEnabled: false,
                        approvalStatus: 'Suspended',
                        commissionPct: agent.commissionPct ?? 0,
                        notes: agent.notes || '',
                      },
                      parties
                    );
                    logAudit({
                      module: 'Agents & Portal',
                      action: 'STATUS_CHANGE',
                      severity: 'warning',
                      entityType: 'Sales Agent',
                      entityId: agent.id,
                      entityRef: agent.code,
                      summary: `Suspended Sales Agent ${agent.name} (${agent.portalGmail})`,
                      reason,
                      changes: [
                        {
                          field: 'Approval Status',
                          before: agent.approvalStatus,
                          after: 'Suspended',
                        },
                      ],
                    });
                    pushToast(`Suspended agent ${agent.name}.`);
                  },
                });
              }}
              onAssignPartyToAgent={async (party, agent) => {
                try {
                  await assignPartyToAgent(party, agent, parties);
                } catch (err) {
                  pushToast(
                    err instanceof Error
                      ? `Unable to update agent mapping for ${party.name}.`
                      : `Failed to assign ${party.name}.`,
                    'error'
                  );
                  throw err;
                }
                logAudit({
                  module: 'Agents & Portal',
                  action: 'UPDATE',
                  entityType: 'Agent → Party Hierarchy',
                  entityId: party.id,
                  entityRef: party.code,
                  summary: agent
                    ? `Mapped Buyer Party ${party.name} (${party.code}) under Agent ${agent.name} (${agent.code})`
                    : `Unlinked Buyer Party ${party.name} (${party.code}) from Agent ${party.agentName || 'previous agent'}`,
                  changes: [
                    {
                      field: 'Assigned Agent',
                      before: party.agentName || 'Unassigned',
                      after: agent ? `${agent.name} (${agent.code})` : 'Unassigned',
                    },
                  ],
                });
                pushToast(
                  agent
                    ? `Mapped ${party.name} under ${agent.name} and synced orders/bales.`
                    : `Unlinked ${party.name} from agent.`
                );
              }}
              onDeleteAgent={
                perms.canDeleteParties
                  ? async (agent) => {
                      await requestAuditedAction({
                        title: 'Delete Sales Agent',
                        targetSummary: `${agent.name} (${agent.code}) · ${agent.portalGmail}`,
                        actionLabel: 'Delete Agent',
                        tone: 'danger',
                        run: async (reason) => {
                          await deleteAgentRecord(agent, parties);
                          logAudit({
                            module: 'Agents & Portal',
                            action: 'DELETE',
                            severity: 'critical',
                            entityType: 'Sales Agent',
                            entityId: agent.id,
                            entityRef: agent.code,
                            summary: `Deleted Sales Agent ${agent.name} (${agent.code})`,
                            reason,
                          });
                          pushToast(`Removed agent ${agent.name}.`);
                        },
                      });
                    }
                  : undefined
              }
              onOpenPartyProfile={handleOpenPartyProfile}
              onFilterOrdersByParty={(partyId) => {
                setOrderFilters({ search: '', status: 'ALL', partyId });
                setActiveView('orders');
              }}
            />
          )}

          {activeView === 'parties' && (perms.isStaff || isAgentPortal) && (
            <PartiesView
              role={profile.role}
              currency={currency}
              parties={parties}
              orders={orders}
              pricelists={pricelists}
              agents={agents}
              masterTransports={activeMasterTransports}
              isAgentPortal={isAgentPortal}
              onCreateTransportInline={handleCreateTransportInline}
              onPlaceOrderForParty={(partyId) => {
                setNewOrderInitialPartyId(partyId);
                setNewOrderOpen(true);
              }}
              onShareOrderLink={
                perms.isStaff
                  ? (party) =>
                      setShareOrderLinkModal({ open: true, partyId: party.id })
                  : undefined
              }
              onCreateParty={async (input) => {
                const created = await createPartyRecord(
                  input,
                  firebaseUser.uid,
                  parties,
                  agents
                );
                logAudit({
                  module: 'Parties & Portal',
                  action: 'CREATE',
                  entityType: 'Buyer Party',
                  entityId: created.id,
                  entityRef: created.code,
                  summary: `Added Buyer Party ${created.name} (${created.code})${
                    created.preferredTransport
                      ? ` · Transport: ${created.preferredTransport}`
                      : ''
                  }${
                    created.agentName ? ` · Agent: ${created.agentName}` : ''
                  }`,
                });
                const taggedCount = input.taggedPricelistIds?.length || 0;
                pushToast(
                  `Added party ${created.name} (${created.code})${
                    taggedCount > 0
                      ? ` with ${taggedCount} tagged ${
                          taggedCount === 1 ? 'pricelist' : 'pricelists'
                        }`
                      : ''
                  }.`
                );
              }}
              onUpdateParty={async (party, updates) => {
                await updatePartyWithPortalSync(party, updates, parties, agents);
                const nextAgent = updates.agentId
                  ? agents.find((a) => a.id === updates.agentId)
                  : null;
                const changes = computeFieldChanges(
                  {
                    name: party.name,
                    gstin: party.gstin || '',
                    city: party.city || '',
                    state: party.state || '',
                    partyGroup: party.partyGroup || '',
                    partySubGroup: party.partySubGroup || '',
                    phone: party.phone || '',
                    preferredTransport: party.preferredTransport || '',
                    bookingStation: party.bookingStation || '',
                    portalEnabled: Boolean(party.portalEnabled),
                    portalGmail: party.portalGmail || '',
                    accountStatus: party.accountStatus || 'Active',
                    agentName: party.agentName || 'Direct / Unassigned',
                  },
                  {
                    name: updates.name,
                    gstin: updates.gstin || '',
                    city: updates.city || '',
                    state: updates.state || '',
                    partyGroup: updates.partyGroup || '',
                    partySubGroup: updates.partySubGroup || '',
                    phone: updates.phone || '',
                    preferredTransport: updates.preferredTransport || '',
                    bookingStation: updates.bookingStation || '',
                    portalEnabled: Boolean(updates.portalEnabled),
                    portalGmail: updates.portalGmail || '',
                    accountStatus: updates.accountStatus || party.accountStatus || 'Active',
                    agentName: nextAgent?.name || 'Direct / Unassigned',
                  },
                  [
                    { label: 'Party Name', get: (r) => r.name },
                    { label: 'GSTIN', get: (r) => r.gstin },
                    { label: 'City', get: (r) => r.city },
                    { label: 'State', get: (r) => r.state },
                    { label: 'Group', get: (r) => r.partyGroup },
                    { label: 'Sub Group', get: (r) => r.partySubGroup },
                    { label: 'Phone', get: (r) => r.phone },
                    { label: 'Preferred Transport', get: (r) => r.preferredTransport },
                    { label: 'Booking Station', get: (r) => r.bookingStation },
                    { label: 'Client Portal', get: (r) => r.portalEnabled },
                    { label: 'Portal Gmail', get: (r) => r.portalGmail },
                    { label: 'Account Status', get: (r) => r.accountStatus },
                    { label: 'Sales Agent', get: (r) => r.agentName },
                  ]
                );
                logAudit({
                  module: 'Parties & Portal',
                  action: 'UPDATE',
                  entityType: 'Buyer Party',
                  entityId: party.id,
                  entityRef: party.code,
                  summary: `Updated Buyer Party ${updates.name} (${party.code})`,
                  changes,
                });
                pushToast(
                  `Updated ${updates.name} and synced Client Portal, Agent hierarchy & pricelist tags.`
                );
              }}
              onChangePartyStatus={async (party, status) => {
                await updatePartyAccountStatus(party.id, status);
                logAudit({
                  module: 'Parties & Portal',
                  action: 'STATUS_CHANGE',
                  entityType: 'Buyer Party',
                  entityId: party.id,
                  entityRef: party.code,
                  summary: `Changed ${party.name} account status to ${status}`,
                  changes: [
                    {
                      field: 'Account Status',
                      before: party.accountStatus || 'Active',
                      after: status,
                    },
                  ],
                });
                pushToast(`Updated ${party.name} account status to ${status}.`);
              }}
              onDeleteParty={async (party) => {
                await requestAuditedAction({
                  title: 'Delete Buyer Party',
                  targetSummary: `${party.name} (${party.code})${party.portalEnabled ? ` · Client Portal: ${party.portalGmail}` : ''}`,
                  actionLabel: 'Delete Party',
                  tone: 'danger',
                  run: async (reason) => {
                    await deletePartyRecord(party.id, parties);
                    logAudit({
                      module: 'Parties & Portal',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Buyer Party',
                      entityId: party.id,
                      entityRef: party.code,
                      summary: `Deleted Buyer Party ${party.name} (${party.code})`,
                      reason,
                    });
                    pushToast(`Removed party ${party.name}.`);
                  },
                });
              }}
              onBulkImportParties={async (records) => {
                const res = await bulkImportParties(
                  records,
                  parties,
                  firebaseUser.uid
                );
                logAudit({
                  module: 'Parties & Portal',
                  action: 'CREATE',
                  entityType: 'Bulk Party Import',
                  entityRef: `${res.created} added / ${res.updated} updated`,
                  summary: `Bulk imported Buyer Parties (${res.created} added, ${res.updated} updated)`,
                });
                pushToast(
                  `Imported parties: ${res.created} added, ${res.updated} updated.`
                );
                return res;
              }}
              onFilterByParty={(partyId) => {
                setOrderFilters({ search: '', status: 'ALL', partyId });
                setActiveView('orders');
              }}
              onOpenPartyProfile={handleOpenPartyProfile}
              onOpenBalanceReport={(partyId) =>
                setBalanceReportModal({ open: true, partyId })
              }
              onOpenPricelists={() => setActiveView('pricelists')}
            />
          )}

          {activeView === 'item-catalogue' && <ClientItemCatalogueView />}

          {activeView === 'items' && perms.isStaff && (
            <ItemsView
              role={profile.role}
              currency={currency}
              items={items}
              waitingGroups={waitingGroups}
              onOpenItemProfile={handleOpenItemProfile}
              onCreateItem={async (input) => {
                const created = await createCatalogItemRecord(
                  input,
                  firebaseUser.uid,
                  items
                );
                logAudit({
                  module: 'Items Catalog',
                  action: 'CREATE',
                  entityType: 'Catalog Item',
                  entityId: created.id,
                  entityRef: created.itemCode || created.sku,
                  summary: `Added Catalog Item ${created.displayName || created.name} (${created.itemCode || created.sku})`,
                });
                pushToast(
                  `Added ${created.displayName || created.name} (ID: ${
                    created.itemCode || created.sku
                  }).`
                );
              }}
              onUpdateItem={async (id, updates) => {
                const prev = items.find((it) => it.id === id);
                await updateCatalogItemRecord(id, updates);
                const changes = prev
                  ? computeFieldChanges(
                      {
                        itemCode: (prev.itemCode || prev.sku || '').trim().toUpperCase(),
                        name: prev.displayName || prev.name,
                        itemBadge: normalizeItemBadge(prev.itemBadge),
                        group: prev.group || '',
                        unit: prev.unit,
                        defaultRate: prev.defaultRate,
                        fabrics: prev.fabrics || '',
                        itemStatus: normalizeItemStatus(
                          prev.itemStatus ??
                            (prev.catalogVisible === false ? 'Deactivated' : 'Active')
                        ),
                        statusReason: prev.statusReason || '',
                      },
                      {
                        itemCode: (updates.itemCode || updates.sku || prev.itemCode || prev.sku || '')
                          .trim()
                          .toUpperCase(),
                        name: updates.displayName || updates.name,
                        itemBadge: normalizeItemBadge(
                          updates.itemBadge !== undefined ? updates.itemBadge : prev.itemBadge
                        ),
                        group: updates.group || '',
                        unit: updates.unit,
                        defaultRate: updates.defaultRate,
                        fabrics: updates.fabrics || '',
                        itemStatus: normalizeItemStatus(
                          updates.itemStatus ??
                            prev.itemStatus ??
                            (prev.catalogVisible === false ? 'Deactivated' : 'Active')
                        ),
                        statusReason:
                          updates.itemStatus === 'Active'
                            ? ''
                            : updates.statusReason ?? prev.statusReason ?? '',
                      },
                      [
                        { label: 'Item Code', get: (r) => r.itemCode },
                        { label: 'Item Name', get: (r) => r.name },
                        { label: 'Item Badge', get: (r) => r.itemBadge || 'None' },
                        { label: 'Group', get: (r) => r.group },
                        { label: 'Unit', get: (r) => r.unit },
                        { label: 'Default Rate', get: (r) => r.defaultRate },
                        { label: 'Fabrics', get: (r) => r.fabrics },
                        { label: 'Availability Status', get: (r) => r.itemStatus },
                        { label: 'Status Reason', get: (r) => r.statusReason },
                      ]
                    )
                  : [];
                logAudit({
                  module: 'Items Catalog',
                  action: 'UPDATE',
                  entityType: 'Catalog Item',
                  entityId: id,
                  entityRef: updates.itemCode || updates.sku || prev?.itemCode || prev?.sku || id,
                  summary: `Updated Catalog Item ${updates.displayName || updates.name}`,
                  changes,
                });
                pushToast(`Updated item ${updates.displayName || updates.name}.`);
              }}
              onUpdateItemStatus={
                perms.isAdminOrAbove ? handleUpdateItemStatus : undefined
              }
              onUpdateItemBadge={
                perms.canManageItems ? handleUpdateItemBadge : undefined
              }
              onDeleteItem={async (id) => {
                const target = items.find((it) => it.id === id);
                await requestAuditedAction({
                  title: 'Delete Catalog Item',
                  targetSummary: target
                    ? `${target.displayName || target.name} (${target.itemCode || target.sku})`
                    : `Catalog Item ${id}`,
                  actionLabel: 'Delete Item',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteCatalogItemRecord(id);
                    logAudit({
                      module: 'Items Catalog',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Catalog Item',
                      entityId: id,
                      entityRef: target?.itemCode || target?.sku || id,
                      summary: `Deleted Catalog Item ${target?.displayName || target?.name || id}`,
                      reason,
                    });
                    pushToast('Removed item from catalog.');
                  },
                });
              }}
              onBulkImportItems={async (records) => {
                const res = await bulkImportCatalogItems(
                  records,
                  items,
                  firebaseUser.uid
                );
                logAudit({
                  module: 'Items Catalog',
                  action: 'CREATE',
                  entityType: 'Bulk Item Import',
                  entityRef: `${res.created} added / ${res.updated} updated`,
                  summary: `Bulk imported Catalog Items (${res.created} added, ${res.updated} updated)`,
                });
                pushToast(
                  `Imported items: ${res.created} added, ${res.updated} updated.`
                );
                return res;
              }}
            />
          )}

          {activeView === 'tickets' && (
            <TicketsView
              role={profile.role}
              tickets={tickets}
              parties={parties}
              orders={orders}
              mentionParticipants={mentionParticipants}
              tawkLiveSupportEnabled={isTawkClientPortalLive}
              onOpenLiveSupport={handleOpenLiveSupport}
              selectedTicketId={selectedTicketId}
              onSelectTicket={setSelectedTicketId}
              onOpenNewTicket={(prefill) =>
                setNewTicketModal({
                  open: true,
                  partyId: prefill?.partyId,
                  orderRef: prefill?.orderRef,
                })
              }
              onOpenOrder={(id) => setSelectedOrderId(id)}
              onOpenPartyProfile={handleOpenPartyProfile}
              onUpdateStatus={async (ticket, status: TicketStatus) => {
                await updateSupportTicketStatus(ticket, status);
                logAudit({
                  module: 'CRM & Tickets',
                  action: 'STATUS_CHANGE',
                  entityType: 'Support Ticket',
                  entityId: ticket.id,
                  entityRef: ticket.ticketNumber,
                  summary: `Marked ${ticket.ticketNumber} as ${status}`,
                  changes: [
                    { field: 'Status', before: ticket.status, after: status },
                  ],
                });
                pushToast(`${ticket.ticketNumber} marked as ${status}.`);
              }}
              onUpdateAdminFields={async (
                ticket,
                updates: {
                  status?: TicketStatus;
                  priority?: TicketPriority;
                  department?: string;
                  resolutionSummary?: string;
                }
              ) => {
                await updateSupportTicketAdminFields(ticket, updates);
                const changes = computeFieldChanges(
                  {
                    status: ticket.status,
                    priority: ticket.priority || 'Normal',
                    department: ticket.department || '',
                    resolutionSummary: ticket.resolutionSummary || '',
                  },
                  {
                    status: updates.status ?? ticket.status,
                    priority: updates.priority ?? ticket.priority ?? 'Normal',
                    department: updates.department ?? ticket.department ?? '',
                    resolutionSummary:
                      updates.resolutionSummary ?? ticket.resolutionSummary ?? '',
                  },
                  [
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Priority', get: (r) => r.priority },
                    { label: 'Department', get: (r) => r.department },
                    { label: 'Resolution', get: (r) => r.resolutionSummary },
                  ]
                );
                logAudit({
                  module: 'CRM & Tickets',
                  action: 'UPDATE',
                  entityType: 'Support Ticket',
                  entityId: ticket.id,
                  entityRef: ticket.ticketNumber,
                  summary: `Updated CRM ticket ${ticket.ticketNumber}`,
                  changes,
                });
                pushToast(
                  updates.status === 'Resolved'
                    ? `${ticket.ticketNumber} resolved & saved.`
                    : `Updated ${ticket.ticketNumber}.`
                );
              }}
              onResolveByParty={async (ticket) => {
                await resolveSupportTicketByParty(ticket, profile.displayName);
                logAudit({
                  module: 'CRM & Tickets',
                  action: 'STATUS_CHANGE',
                  entityType: 'Support Ticket',
                  entityId: ticket.id,
                  entityRef: ticket.ticketNumber,
                  summary: `Party confirmed ${ticket.ticketNumber} as Resolved`,
                  changes: [
                    { field: 'Status', before: ticket.status, after: 'Resolved' },
                  ],
                });
                pushToast(`${ticket.ticketNumber} confirmed as Resolved.`);
              }}
              onDeleteTicket={async (ticket) => {
                await requestAuditedAction({
                  title: 'Delete CRM Support Ticket',
                  targetSummary: `${ticket.ticketNumber} — ${ticket.partyName} (${ticket.subject})`,
                  actionLabel: 'Delete Ticket',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteSupportTicketRecord(ticket.id);
                    logAudit({
                      module: 'CRM & Tickets',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Support Ticket',
                      entityId: ticket.id,
                      entityRef: ticket.ticketNumber,
                      summary: `Deleted CRM ticket ${ticket.ticketNumber} (${ticket.partyName})`,
                      reason,
                    });
                    if (selectedTicketId === ticket.id) setSelectedTicketId(null);
                    pushToast(`Deleted ${ticket.ticketNumber}.`);
                  },
                });
              }}
              onUploadAttachments={async (ticket, uploadedAttachments) => {
                await appendSupportTicketAttachments(ticket, uploadedAttachments);
                pushToast(
                  `Uploaded ${uploadedAttachments.length} ${
                    uploadedAttachments.length === 1 ? 'file' : 'files'
                  } to ${ticket.ticketNumber}.`
                );
              }}
              onReply={async (ticket, text, replyAttachments) => {
                await appendSupportTicketReply(
                  ticket,
                  profile.displayName,
                  profile.role,
                  text,
                  replyAttachments
                );
              }}
              onCopyTicketSummary={handleCopyTicketSummary}
            />
          )}

          {activeView === 'purchases' && (
            <VendorsPurchasesView
              role={profile.role}
              currency={currency}
              vendors={vendors}
              purchases={purchases}
              purchaseOrders={purchaseOrders}
              salesOrders={orders}
              purchaseCounter={purchaseCounter}
              poCounter={purchaseOrderCounter}
              catalogItems={items}
              receiverSuggestions={activeMasterReceivers}
              quickCreateVoucher={
                quickCreateVoucher &&
                (quickCreateVoucher.kind === 'purchase_order' ||
                  quickCreateVoucher.kind === 'purchase_entry')
                  ? {
                      kind: quickCreateVoucher.kind,
                      nonce: quickCreateVoucher.nonce,
                    }
                  : null
              }
              onClearQuickCreateVoucher={() => setQuickCreateVoucher(null)}
              onRemindInMyDay={handleRemindInMyDay}
              onCreateVendor={async (input) => {
                const created = await createVendorRecord(
                  input,
                  firebaseUser.uid,
                  profile.role
                );
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'CREATE',
                  entityType: 'Vendor',
                  entityId: created.id,
                  entityRef: created.code,
                  summary: `Registered vendor ${created.name} (${created.code})${created.portalEnabled ? ` · Portal: ${created.portalGmail}` : ''}`,
                });
                pushToast(
                  `Registered vendor ${created.name} (${created.code})${
                    created.portalEnabled ? ' · Vendor Portal enabled' : ''
                  }.`
                );
                return created;
              }}
              onUpdateVendor={async (vendor, updates) => {
                await updateVendorWithPortalSync(vendor, updates);
                const changes = computeFieldChanges(
                  {
                    name: vendor.name,
                    gstin: vendor.gstin || '',
                    marketOrCity: vendor.marketOrCity || '',
                    phone: vendor.phone || '',
                    portalEnabled: Boolean(vendor.portalEnabled),
                    portalGmail: vendor.portalGmail || '',
                    status: vendor.status,
                  },
                  {
                    name: updates.name,
                    gstin: updates.gstin || '',
                    marketOrCity: updates.marketOrCity || '',
                    phone: updates.phone || '',
                    portalEnabled: Boolean(updates.portalEnabled),
                    portalGmail: updates.portalGmail || '',
                    status: updates.status || vendor.status,
                  },
                  [
                    { label: 'Vendor Name', get: (r) => r.name },
                    { label: 'GSTIN', get: (r) => r.gstin },
                    { label: 'Market / City', get: (r) => r.marketOrCity },
                    { label: 'Phone', get: (r) => r.phone },
                    { label: 'Vendor Portal', get: (r) => r.portalEnabled },
                    { label: 'Portal Gmail', get: (r) => r.portalGmail },
                    { label: 'Status', get: (r) => r.status },
                  ]
                );
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'UPDATE',
                  entityType: 'Vendor',
                  entityId: vendor.id,
                  entityRef: vendor.code,
                  summary: `Updated vendor ${updates.name} (${vendor.code})`,
                  changes,
                });
                pushToast(
                  `Updated vendor ${updates.name}${
                    updates.portalEnabled ? ' & synced Vendor Portal challans & POs' : ''
                  }.`
                );
              }}
              onUpdateVendorStatus={async (vendorId, status) => {
                const prev = vendors.find((v) => v.id === vendorId);
                await updateVendorStatus(vendorId, status);
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'STATUS_CHANGE',
                  entityType: 'Vendor',
                  entityId: vendorId,
                  entityRef: prev?.code || vendorId,
                  summary: `Updated vendor ${prev?.name || vendorId} status to ${status}`,
                  changes: [
                    { field: 'Status', before: prev?.status || '—', after: status },
                  ],
                });
                pushToast(`Vendor status updated to ${status}.`);
              }}
              onDeleteVendor={async (vendor) => {
                await requestAuditedAction({
                  title: 'Delete Vendor',
                  targetSummary: `${vendor.name} (${vendor.code})`,
                  actionLabel: 'Delete Vendor',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteVendorRecord(vendor.id);
                    logAudit({
                      module: 'Purchases & Vendors',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Vendor',
                      entityId: vendor.id,
                      entityRef: vendor.code,
                      summary: `Deleted vendor ${vendor.name} (${vendor.code})`,
                      reason,
                    });
                    pushToast(`Deleted vendor ${vendor.name}.`);
                  },
                });
              }}
              onCreatePurchase={async (input) => {
                const created = await createPurchaseEntryAtomic(
                  input,
                  firebaseUser.uid,
                  profile.displayName
                );
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'CREATE',
                  entityType: 'Purchase Chalan',
                  entityId: created.id,
                  entityRef: created.entryNumber,
                  summary: `Logged ${created.entryNumber} (${created.godown} · ${created.vendorName} · CH: ${created.chalanNumber} · ${formatMoney(created.totalAmount, currency)})`,
                });
                pushToast(
                  `Logged ${created.entryNumber} (${created.godown} · CH: ${created.chalanNumber})${
                    created.purchaseOrderNumber
                      ? ` · Against ${created.purchaseOrderNumber}`
                      : ''
                  }${
                    created.status === 'Finalised'
                      ? ` · Finalised (Rcvd by ${created.goodsReceivedBy})`
                      : ' as Draft'
                  }.`
                );
                return created;
              }}
              onUpdatePurchase={async (existing, input) => {
                await updatePurchaseEntryRecord(
                  existing,
                  input,
                  profile.displayName
                );
                const nextQty = input.items.reduce((s, r) => s + Number(r.quantity || 0), 0);
                const nextTotal = input.items.reduce((s, r) => s + Number(r.amount || 0), 0);
                const changes = computeFieldChanges(
                  {
                    godown: existing.godown,
                    chalanNumber: existing.chalanNumber,
                    invoiceNumber: existing.invoiceNumber || '',
                    status: existing.status,
                    goodsReceivedBy: existing.goodsReceivedBy || '',
                    totalQuantity: existing.totalQuantity,
                    totalAmount: existing.totalAmount,
                  },
                  {
                    godown: input.godown,
                    chalanNumber: input.chalanNumber,
                    invoiceNumber: input.invoiceNumber || '',
                    status: input.status,
                    goodsReceivedBy: input.goodsReceivedBy || '',
                    totalQuantity: nextQty,
                    totalAmount: nextTotal,
                  },
                  [
                    { label: 'Godown', get: (r) => r.godown },
                    { label: 'Chalan #', get: (r) => r.chalanNumber },
                    { label: 'Invoice #', get: (r) => r.invoiceNumber },
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Received By', get: (r) => r.goodsReceivedBy },
                    { label: 'Total Qty', get: (r) => r.totalQuantity },
                    { label: 'Total Amount', get: (r) => r.totalAmount },
                  ]
                );
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'UPDATE',
                  entityType: 'Purchase Chalan',
                  entityId: existing.id,
                  entityRef: existing.entryNumber,
                  summary: `Updated purchase entry ${existing.entryNumber} (${existing.vendorName})`,
                  changes,
                });
                pushToast(`Updated purchase entry ${existing.entryNumber}.`);
              }}
              onFinalisePurchase={async (entry, payload) => {
                await finalisePurchaseChalan(entry, payload, profile.displayName);
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'STATUS_CHANGE',
                  entityType: 'Purchase Chalan',
                  entityId: entry.id,
                  entityRef: entry.entryNumber,
                  summary: `Finalised ${entry.entryNumber} — Goods received by ${payload.goodsReceivedBy}`,
                  changes: [
                    { field: 'Status', before: entry.status, after: 'Finalised' },
                    {
                      field: 'Goods Received By',
                      before: entry.goodsReceivedBy || '—',
                      after: payload.goodsReceivedBy,
                    },
                  ],
                });
                pushToast(
                  `Finalised ${entry.entryNumber} · Goods received by ${payload.goodsReceivedBy}.`
                );
              }}
              onUpdatePurchaseAttachments={async (
                entry,
                attachments,
                invoiceNo
              ) => {
                await updatePurchaseAttachmentsAndInvoice(
                  entry,
                  attachments,
                  invoiceNo
                );
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'UPDATE',
                  entityType: 'Purchase Chalan',
                  entityId: entry.id,
                  entityRef: entry.entryNumber,
                  summary: `Updated invoice / PDF attachments on ${entry.entryNumber}`,
                  changes: computeFieldChanges(
                    {
                      invoiceNumber: entry.invoiceNumber || '',
                      attachmentsCount: entry.attachments.length,
                    },
                    {
                      invoiceNumber: invoiceNo ?? entry.invoiceNumber ?? '',
                      attachmentsCount: attachments.length,
                    },
                    [
                      { label: 'Invoice #', get: (r) => r.invoiceNumber },
                      { label: 'Attachments Count', get: (r) => r.attachmentsCount },
                    ]
                  ),
                });
                pushToast(`Saved invoice / PDF updates on ${entry.entryNumber}.`);
              }}
              onDeletePurchase={async (entry) => {
                await requestAuditedAction({
                  title: 'Delete Purchase Entry',
                  targetSummary: `${entry.entryNumber} (${entry.godown}) — ${entry.vendorName} · CH: ${entry.chalanNumber}`,
                  actionLabel: 'Delete Purchase',
                  tone: 'danger',
                  run: async (reason) => {
                    await deletePurchaseEntryRecord(entry.id, entry.purchaseOrderId);
                    logAudit({
                      module: 'Purchases & Vendors',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Purchase Chalan',
                      entityId: entry.id,
                      entityRef: entry.entryNumber,
                      summary: `Deleted purchase entry ${entry.entryNumber} (${entry.vendorName})`,
                      reason,
                    });
                    pushToast(`Deleted purchase entry ${entry.entryNumber}.`);
                  },
                });
              }}
              onPrintPurchase={handlePrintPurchase}
              onCreatePurchaseOrder={async (input) => {
                const created = await createPurchaseOrderAtomic(
                  input,
                  firebaseUser.uid,
                  profile.role
                );
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'CREATE',
                  entityType: 'Purchase Order',
                  entityId: created.id,
                  entityRef: created.poNumber,
                  summary: `Issued ${created.poNumber} for ${created.vendorName} (${created.godown} · ${formatMoney(created.totalAmount, currency)})`,
                });
                pushToast(
                  `Issued ${created.poNumber} for ${created.vendorName} (${created.godown})${
                    created.salesOrderNumber
                      ? ` · Linked to ${created.salesOrderNumber}`
                      : ' · Standalone PO'
                  }.`
                );
                return created;
              }}
              onUpdatePurchaseOrder={async (existing, input) => {
                await updatePurchaseOrderRecord(existing, input, profile.role);
                const nextQty = input.items.reduce((s, r) => s + Number(r.quantity || 0), 0);
                const nextTotal = input.items.reduce((s, r) => s + Number(r.amount || 0), 0);
                const changes = computeFieldChanges(
                  {
                    godown: existing.godown,
                    status: existing.status,
                    expectedDeliveryDate: existing.expectedDeliveryDate || '',
                    totalQuantity: existing.totalQuantity,
                    totalAmount: existing.totalAmount,
                  },
                  {
                    godown: input.godown,
                    status: input.status,
                    expectedDeliveryDate: input.expectedDeliveryDate || '',
                    totalQuantity: nextQty,
                    totalAmount: nextTotal,
                  },
                  [
                    { label: 'Godown', get: (r) => r.godown },
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Expected Delivery', get: (r) => r.expectedDeliveryDate },
                    { label: 'Total Qty', get: (r) => r.totalQuantity },
                    { label: 'Total Amount', get: (r) => r.totalAmount },
                  ]
                );
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'UPDATE',
                  entityType: 'Purchase Order',
                  entityId: existing.id,
                  entityRef: existing.poNumber,
                  summary: `Updated Purchase Order ${existing.poNumber} (${existing.vendorName})`,
                  changes,
                });
                pushToast(`Updated Purchase Order ${existing.poNumber}.`);
              }}
              onUpdatePurchaseOrderStatus={async (po, nextStatus) => {
                await updatePurchaseOrderStatus(po, nextStatus, profile.role);
                logAudit({
                  module: 'Purchases & Vendors',
                  action: 'STATUS_CHANGE',
                  entityType: 'Purchase Order',
                  entityId: po.id,
                  entityRef: po.poNumber,
                  summary: `Marked Purchase Order ${po.poNumber} as ${nextStatus}`,
                  changes: [
                    { field: 'Status', before: po.status, after: nextStatus },
                  ],
                });
                pushToast(`${po.poNumber} marked as ${nextStatus}.`);
              }}
              onDeletePurchaseOrder={async (po) => {
                await requestAuditedAction({
                  title: 'Delete Purchase Order',
                  targetSummary: `${po.poNumber} (${po.godown}) — ${po.vendorName} (${formatMoney(po.totalAmount, currency)})`,
                  actionLabel: 'Delete Purchase Order',
                  tone: 'danger',
                  run: async (reason) => {
                    await deletePurchaseOrderRecord(po.id);
                    logAudit({
                      module: 'Purchases & Vendors',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Purchase Order',
                      entityId: po.id,
                      entityRef: po.poNumber,
                      summary: `Deleted Purchase Order ${po.poNumber} (${po.vendorName})`,
                      reason,
                    });
                    pushToast(`Deleted Purchase Order ${po.poNumber}.`);
                  },
                });
              }}
              onPrintPurchaseOrder={handlePrintPurchaseOrder}
              onOpenSalesOrder={
                perms.isStaff ? (orderId) => setSelectedOrderId(orderId) : undefined
              }
              onNotify={pushToast}
            />
          )}

          {activeView === 'looms' && perms.isStaff && (
            <LoomManagementView
              role={profile.role}
              currentUserName={profile.displayName}
              currentMasterProfile={currentMasterProfile}
              manufacturingUnits={manufacturingUnits}
              looms={looms}
              loomBundles={loomBundles}
              productionLogs={loomProductionLogs}
              catalogItems={items}
              operatorSuggestions={activeMasterLoomOperators}
              supervisorSuggestions={activeMasterSupervisors}
              onSaveManufacturingUnits={async (units) => {
                await saveManufacturingUnitsBatch(units, firebaseUser.uid);
                const activeCnt = units.filter((u) => u.isActive).length;
                logAudit({
                  module: 'Looms & Production',
                  action: 'UPDATE',
                  entityType: 'Manufacturing Units',
                  entityRef: `${activeCnt}/${units.length} Active`,
                  summary: `Updated Mill Units configuration (${activeCnt} active, ${units.length - activeCnt} inactive)`,
                });
                pushToast(
                  `Saved Mill Units (${activeCnt} active, ${units.length - activeCnt} inactive).`
                );
              }}
              onToggleManufacturingUnitActive={async (unit, isActive) => {
                await toggleManufacturingUnitActive(unit, isActive);
                logAudit({
                  module: 'Looms & Production',
                  action: 'STATUS_CHANGE',
                  entityType: 'Manufacturing Unit',
                  entityId: unit.id,
                  entityRef: unit.unitCode,
                  summary: `${isActive ? 'Activated' : 'Deactivated'} Mill Unit ${unit.unitCode} (${unit.plantName})`,
                  changes: [
                    {
                      field: 'Unit Active',
                      before: unit.isActive !== false ? 'Active' : 'Inactive',
                      after: isActive ? 'Active' : 'Inactive',
                    },
                  ],
                });
                pushToast(
                  `${unit.unitCode} (${unit.plantName}) ${isActive ? 'activated' : 'deactivated'}.`
                );
              }}
              onCreateLoomBundle={async (input) => {
                const created = await createLoomBundleRecord(input);
                logAudit({
                  module: 'Looms & Production',
                  action: 'CREATE',
                  entityType: 'Loom Bundle',
                  entityId: created.id,
                  entityRef: created.bundleName,
                  summary: `Created Loom Bundle ${created.bundleName} (${input.loomIds.length} looms) in ${created.unit}`,
                });
                pushToast(
                  `Created bundle "${created.bundleName}" and synced ${input.loomIds.length} loom(s).`
                );
                return created;
              }}
              onUpdateLoomBundle={async (existing, input) => {
                const updated = await updateLoomBundleRecord(existing.id, input);
                logAudit({
                  module: 'Looms & Production',
                  action: 'UPDATE',
                  entityType: 'Loom Bundle',
                  entityId: existing.id,
                  entityRef: updated.bundleName,
                  summary: `Updated Loom Bundle ${updated.bundleName} (${input.loomIds.length} looms, Day: ${updated.dayShiftOperator || '—'}, Night: ${updated.nightShiftOperator || '—'})`,
                });
                pushToast(
                  `Updated bundle "${updated.bundleName}" and synced operators across ${input.loomIds.length} loom(s).`
                );
                return updated;
              }}
              onDeleteLoomBundle={async (bundle) => {
                await requestAuditedAction({
                  title: 'Delete Loom Bundle',
                  targetSummary: `Bundle "${bundle.bundleName}" (${bundle.unit}) — member looms will remain unbundled`,
                  actionLabel: 'Delete Bundle',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteLoomBundleRecord(bundle.id);
                    logAudit({
                      module: 'Looms & Production',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Loom Bundle',
                      entityId: bundle.id,
                      entityRef: bundle.bundleName,
                      summary: `Deleted Loom Bundle ${bundle.bundleName}`,
                      reason,
                    });
                    pushToast(`Deleted bundle "${bundle.bundleName}". Member looms kept intact.`);
                  },
                });
              }}
              onCreateProductionLogsBatch={async (input) => {
                const created = await createLoomProductionLogsBatch(input);
                const totalQty = created.reduce((s, r) => s + Number(r.producedQty || 0), 0);
                logAudit({
                  module: 'Looms & Production',
                  action: 'CREATE',
                  entityType: 'Bundle Production Log',
                  entityRef: `${input.bundleName} (${input.logDate})`,
                  summary: `Bulk-logged ${created.length} loom(s) for bundle ${input.bundleName} (${input.shift}, total ${Math.round(totalQty * 100) / 100})`,
                });
                pushToast(
                  `Bulk-logged ${created.length} loom(s) for "${input.bundleName}" (${input.shift}).`
                );
                return created;
              }}
              onCreateLoom={async (input) => {
                const created = await createLoomRecord(input, firebaseUser.uid);
                logAudit({
                  module: 'Looms & Production',
                  action: 'CREATE',
                  entityType: 'Loom',
                  entityId: created.id,
                  entityRef: created.loomNumber,
                  summary: `Registered Loom ${created.loomNumber} (${created.loomType}, ${created.loomSize})`,
                });
                pushToast(
                  `Registered Loom ${created.loomNumber} (${created.loomType}, ${created.loomSize}).`
                );
                return created;
              }}
              onUpdateLoom={async (existing, input, archivePrev) => {
                await updateLoomRecord(existing, input, archivePrev);
                const changes = computeFieldChanges(
                  {
                    loomNumber: existing.loomNumber,
                    status: existing.status,
                    runningQuality: existing.runningQuality || '',
                    beamNumber: existing.beamNumber || '',
                    dayShiftOperator: existing.dayShiftOperator || '',
                    nightShiftOperator: existing.nightShiftOperator || '',
                  },
                  {
                    loomNumber: input.loomNumber,
                    status: input.status,
                    runningQuality: input.runningQuality || '',
                    beamNumber: input.beamNumber || '',
                    dayShiftOperator: input.dayShiftOperator || '',
                    nightShiftOperator: input.nightShiftOperator || '',
                  },
                  [
                    { label: 'Loom #', get: (r) => r.loomNumber },
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Running Quality', get: (r) => r.runningQuality },
                    { label: 'Beam #', get: (r) => r.beamNumber },
                    { label: 'Day Operator', get: (r) => r.dayShiftOperator },
                    { label: 'Night Operator', get: (r) => r.nightShiftOperator },
                  ]
                );
                logAudit({
                  module: 'Looms & Production',
                  action: 'UPDATE',
                  entityType: 'Loom',
                  entityId: existing.id,
                  entityRef: input.loomNumber,
                  summary: `Updated Loom ${input.loomNumber}`,
                  changes,
                });
                pushToast(`Updated Loom ${input.loomNumber}.`);
              }}
              onChangeLoomQuality={async (existing, input) => {
                await changeLoomRunningQuality(existing, input);
                logAudit({
                  module: 'Looms & Production',
                  action: 'UPDATE',
                  entityType: 'Loom Quality',
                  entityId: existing.id,
                  entityRef: existing.loomNumber,
                  summary: `Switched Loom ${existing.loomNumber} running quality to ${input.newQuality}`,
                  changes: [
                    {
                      field: 'Running Quality',
                      before: existing.runningQuality || '—',
                      after: input.newQuality,
                    },
                  ],
                });
                pushToast(
                  `Loom ${existing.loomNumber} switched to ${input.newQuality}${
                    existing.runningQuality
                      ? ` (${existing.runningQuality} archived to Last 5 history)`
                      : ''
                  }.`
                );
              }}
              onUpdateLoomStatus={async (loomId, status) => {
                const prev = looms.find((l) => l.id === loomId);
                await updateLoomStatus(loomId, status);
                logAudit({
                  module: 'Looms & Production',
                  action: 'STATUS_CHANGE',
                  entityType: 'Loom',
                  entityId: loomId,
                  entityRef: prev?.loomNumber || loomId,
                  summary: `Changed Loom ${prev?.loomNumber || loomId} status to ${status}`,
                  changes: [
                    { field: 'Status', before: prev?.status || '—', after: status },
                  ],
                });
                pushToast(`Loom status updated to ${status}.`);
              }}
              onDeleteLoom={async (loom) => {
                await requestAuditedAction({
                  title: 'Delete Loom Record',
                  targetSummary: `Loom ${loom.loomNumber} (${loom.loomType}, ${loom.loomSize})`,
                  actionLabel: 'Delete Loom',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteLoomRecord(loom.id);
                    logAudit({
                      module: 'Looms & Production',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Loom',
                      entityId: loom.id,
                      entityRef: loom.loomNumber,
                      summary: `Deleted Loom ${loom.loomNumber}`,
                      reason,
                    });
                    pushToast(`Deleted Loom ${loom.loomNumber}.`);
                  },
                });
              }}
              onCreateProductionLog={async (input) => {
                const created = await createLoomProductionLog(
                  input,
                  firebaseUser.uid,
                  profile.displayName,
                  profile.email
                );
                logAudit({
                  module: 'Looms & Production',
                  action: 'CREATE',
                  entityType: 'Production Log',
                  entityId: created.id,
                  entityRef: `${created.loomNumber} (${created.logDate})`,
                  summary: `Logged ${created.producedQty} ${created.outputUnit} for Loom ${created.loomNumber} (${created.shift})`,
                });
                pushToast(
                  `Logged ${created.producedQty} ${created.outputUnit} for Loom ${created.loomNumber} (${created.shift}).`
                );
                return created;
              }}
              onUpdateProductionLog={async (existing, patch) => {
                await updateLoomProductionLog(existing, patch);
                const changes = computeFieldChanges(
                  {
                    producedQty: existing.producedQty,
                    operatorName: existing.operatorName || '',
                    runningQuality: existing.runningQuality || '',
                    downtimeRemarks: existing.downtimeRemarks || '',
                  },
                  {
                    producedQty: patch.producedQty ?? existing.producedQty,
                    operatorName: patch.operatorName ?? existing.operatorName ?? '',
                    runningQuality: patch.runningQuality ?? existing.runningQuality ?? '',
                    downtimeRemarks: patch.downtimeRemarks ?? existing.downtimeRemarks ?? '',
                  },
                  [
                    { label: 'Produced Qty', get: (r) => r.producedQty },
                    { label: 'Operator', get: (r) => r.operatorName },
                    { label: 'Quality', get: (r) => r.runningQuality },
                    { label: 'Downtime Remarks', get: (r) => r.downtimeRemarks },
                  ]
                );
                logAudit({
                  module: 'Looms & Production',
                  action: 'UPDATE',
                  entityType: 'Production Log',
                  entityId: existing.id,
                  entityRef: `${existing.loomNumber} (${existing.logDate})`,
                  summary: `Updated shift production log for Loom ${existing.loomNumber} (${existing.logDate})`,
                  changes,
                });
                pushToast(
                  `Updated shift production log for Loom ${existing.loomNumber}.`
                );
              }}
              onDeleteProductionLog={async (log) => {
                await requestAuditedAction({
                  title: 'Delete Shift Production Log',
                  targetSummary: `Loom ${log.loomNumber} · ${log.logDate} (${log.shift}) — ${log.producedQty} ${log.outputUnit}`,
                  actionLabel: 'Delete Production Log',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteLoomProductionLog(log.id);
                    logAudit({
                      module: 'Looms & Production',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Production Log',
                      entityId: log.id,
                      entityRef: `${log.loomNumber} (${log.logDate})`,
                      summary: `Deleted shift production log for Loom ${log.loomNumber} (${log.logDate})`,
                      reason,
                    });
                    pushToast(
                      `Deleted shift production log (${log.logDate} · ${log.loomNumber}).`
                    );
                  },
                });
              }}
              onNotify={pushToast}
              onOpenItemProfile={handleOpenItemProfile}
            />
          )}

          {activeView === 'warp' && perms.isStaff && (
            <WarpManagementView
              role={profile.role}
              warpCounter={warpBeamCounter}
              beams={warpBeams}
              manufacturingUnits={manufacturingUnits}
              looms={looms}
              catalogItems={items}
              warperSuggestions={activeMasterWarpers}
              openNewSignal={
                quickCreateVoucher?.kind === 'warp_beam'
                  ? quickCreateVoucher.nonce
                  : 0
              }
              onClearOpenNewSignal={() => setQuickCreateVoucher(null)}
              onCreateBeam={async (input) => {
                const created = await createWarpBeamAtomic(input, firebaseUser.uid);
                logAudit({
                  module: 'Warp & Beams',
                  action: 'CREATE',
                  entityType: 'Warp Beam',
                  entityId: created.id,
                  entityRef: created.beamNumber,
                  summary: `Created Warp Beam ${created.beamNumber} (${created.quality} · ${created.warpNumber || created.yarnCount || 'Beam'} · ${created.status})`,
                });
                pushToast(
                  `Created Warp Beam ${created.beamNumber} (${
                    created.status === 'Loaded on Powerloom'
                      ? `Loaded on ${created.loomNumber || 'Powerloom'}`
                      : 'In Beam Stock'
                  }).`
                );
                return created;
              }}
              onUpdateBeam={async (existing, input) => {
                await updateWarpBeamRecord(existing, input);
                const changes = computeFieldChanges(
                  {
                    warpNumber: existing.warpNumber || '',
                    quality: existing.quality || '',
                    status: existing.status,
                    netWeight: existing.netWeight,
                    length: existing.length,
                    warperName: existing.warperName || '',
                    loomNumber: existing.loomNumber || '',
                  },
                  {
                    warpNumber: input.warpNumber || '',
                    quality: input.quality || '',
                    status: input.status,
                    netWeight: input.netWeight,
                    length: input.length,
                    warperName: input.warperName || '',
                    loomNumber: input.loomNumber || '',
                  },
                  [
                    { label: 'Warp #', get: (r) => r.warpNumber },
                    { label: 'Quality', get: (r) => r.quality },
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Net Weight', get: (r) => r.netWeight },
                    { label: 'Length', get: (r) => r.length },
                    { label: 'Warper', get: (r) => r.warperName },
                    { label: 'Loom #', get: (r) => r.loomNumber },
                  ]
                );
                logAudit({
                  module: 'Warp & Beams',
                  action: 'UPDATE',
                  entityType: 'Warp Beam',
                  entityId: existing.id,
                  entityRef: existing.beamNumber,
                  summary: `Updated Warp Beam ${existing.beamNumber}`,
                  changes,
                });
                pushToast(`Updated Warp Beam ${existing.beamNumber}.`);
              }}
              onIssueToLoom={async (beam, input) => {
                await issueWarpBeamToLoom(beam, input);
                logAudit({
                  module: 'Warp & Beams',
                  action: 'STATUS_CHANGE',
                  entityType: 'Warp Beam',
                  entityId: beam.id,
                  entityRef: beam.beamNumber,
                  summary: `Issued Warp Beam ${beam.beamNumber} to Powerloom ${input.loomNumber}`,
                  changes: [
                    { field: 'Status', before: beam.status, after: 'Loaded on Powerloom' },
                    { field: 'Loom #', before: beam.loomNumber || '—', after: input.loomNumber },
                  ],
                });
                pushToast(
                  `Issued ${beam.beamNumber} to Powerloom ${input.loomNumber}${
                    input.syncToLoom && input.loomId ? ' & synced Loom Management' : ''
                  }.`
                );
              }}
              onUpdateStatus={async (beam, nextStatus) => {
                await updateWarpBeamStatus(beam, nextStatus);
                logAudit({
                  module: 'Warp & Beams',
                  action: 'STATUS_CHANGE',
                  entityType: 'Warp Beam',
                  entityId: beam.id,
                  entityRef: beam.beamNumber,
                  summary: `Marked Warp Beam ${beam.beamNumber} as ${nextStatus}`,
                  changes: [
                    { field: 'Status', before: beam.status, after: nextStatus },
                  ],
                });
                pushToast(`${beam.beamNumber} marked as ${nextStatus}.`);
              }}
              onDeleteBeam={async (beam) => {
                await requestAuditedAction({
                  title: 'Delete Warp Beam',
                  targetSummary: `${beam.beamNumber} — ${beam.warpNumber || beam.yarnCount || 'Warp Beam'} (${beam.status})`,
                  actionLabel: 'Delete Beam',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteWarpBeamRecord(beam.id);
                    logAudit({
                      module: 'Warp & Beams',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Warp Beam',
                      entityId: beam.id,
                      entityRef: beam.beamNumber,
                      summary: `Deleted Warp Beam ${beam.beamNumber} (${beam.warpNumber || beam.yarnCount || 'Warp Beam'})`,
                      reason,
                    });
                    pushToast(`Deleted Warp Beam ${beam.beamNumber}.`);
                  },
                });
              }}
              onNotify={pushToast}
              onOpenItemProfile={handleOpenItemProfile}
            />
          )}

          {activeView === 'duties' && perms.isStaff && (
            <DutyAssignmentView
              role={profile.role}
              currentUserName={profile.displayName}
              currentUserEmail={profile.email}
              companyTitle={companyTitle}
              counter={dutyCounter}
              duties={dutyAssignments}
              masterRecords={masterRecords}
              staffRoles={staffRoles}
              workspaceUsers={workspaceUsers}
              manufacturingUnits={manufacturingUnits}
              orders={orders}
              packingSlips={packingSlips}
              baleMovements={baleMovements}
              looms={looms}
              warpBeams={warpBeams}
              purchases={purchases}
              prefillContext={dutyPrefillContext}
              onClearPrefillContext={() => setDutyPrefillContext(null)}
              focusDutyId={focusDutyId}
              onClearFocusDuty={() => setFocusDutyId(null)}
              mentionParticipants={mentionParticipants}
              openNewSignal={
                quickCreateVoucher?.kind === 'duty_assignment'
                  ? quickCreateVoucher.nonce
                  : 0
              }
              onClearOpenNewSignal={() => setQuickCreateVoucher(null)}
              onCreateDuty={async (input) => {
                const created = await createDutyAssignmentAtomic(
                  input,
                  firebaseUser.uid,
                  profile.displayName,
                  profile.email,
                  profile.role
                );
                logAudit({
                  module: 'Duty Assignments',
                  action: 'CREATE',
                  entityType: 'Duty Assignment',
                  entityId: created.id,
                  entityRef: created.dutyNumber,
                  summary: `Assigned ${created.dutyNumber}: ${created.title} (${created.taggedAssignees.length} tagged)`,
                });
                pushToast(
                  `Assigned ${created.dutyNumber} (${created.taggedRoleTags.join(', ')} · ${created.taggedAssignees.length} tagged).`
                );
                return created;
              }}
              onUpdateDuty={async (existing, input) => {
                await updateDutyAssignmentRecord(
                  existing,
                  input,
                  profile.displayName,
                  profile.role
                );
                const changes = computeFieldChanges(
                  {
                    title: existing.title,
                    status: existing.status,
                    priority: existing.priority,
                    shift: existing.shift,
                    dueDate: existing.dueDate || '',
                    assigneesCount: existing.taggedAssignees.length,
                  },
                  {
                    title: input.title,
                    status: input.status,
                    priority: input.priority,
                    shift: input.shift,
                    dueDate: input.dueDate || '',
                    assigneesCount: input.taggedAssignees.length,
                  },
                  [
                    { label: 'Title', get: (r) => r.title },
                    { label: 'Status', get: (r) => r.status },
                    { label: 'Priority', get: (r) => r.priority },
                    { label: 'Shift', get: (r) => r.shift },
                    { label: 'Due Date', get: (r) => r.dueDate },
                    { label: 'Tagged Count', get: (r) => r.assigneesCount },
                  ]
                );
                logAudit({
                  module: 'Duty Assignments',
                  action: 'UPDATE',
                  entityType: 'Duty Assignment',
                  entityId: existing.id,
                  entityRef: existing.dutyNumber,
                  summary: `Updated duty ${existing.dutyNumber}: ${input.title}`,
                  changes,
                });
                pushToast(`Updated duty ${existing.dutyNumber}.`);
              }}
              onUpdateDutyStatus={async (existing, nextStatus, notes) => {
                await updateDutyAssignmentStatus(
                  existing,
                  nextStatus,
                  profile.displayName,
                  profile.role,
                  notes
                );
                logAudit({
                  module: 'Duty Assignments',
                  action: 'STATUS_CHANGE',
                  entityType: 'Duty Assignment',
                  entityId: existing.id,
                  entityRef: existing.dutyNumber,
                  summary: `Marked duty ${existing.dutyNumber} as ${nextStatus}`,
                  changes: [
                    { field: 'Status', before: existing.status, after: nextStatus },
                  ],
                });
                pushToast(`${existing.dutyNumber} marked as ${nextStatus}.`);
              }}
              onDeleteDuty={async (duty) => {
                await requestAuditedAction({
                  title: 'Delete Duty Assignment',
                  targetSummary: `${duty.dutyNumber} — ${duty.title} (${duty.status})`,
                  actionLabel: 'Delete Duty',
                  tone: 'danger',
                  run: async (reason) => {
                    await deleteDutyAssignmentRecord(duty.id);
                    logAudit({
                      module: 'Duty Assignments',
                      action: 'DELETE',
                      severity: 'critical',
                      entityType: 'Duty Assignment',
                      entityId: duty.id,
                      entityRef: duty.dutyNumber,
                      summary: `Deleted duty ${duty.dutyNumber}: ${duty.title}`,
                      reason,
                    });
                    pushToast(`Deleted duty ${duty.dutyNumber}.`);
                  },
                });
              }}
              onOpenLinkedRecord={(module, refId, refNumber) => {
                if (module === 'Sales Order' && refId) {
                  setSelectedOrderId(refId);
                  setActiveView('orders');
                } else if (module === 'Packing Slip') {
                  if (refId) setInitialSlipIdFromUrl(refId);
                  setActiveView('packing');
                } else if (module === 'Bale Movement') {
                  if (refNumber) setBaleInitialSearch(refNumber);
                  setActiveView('bale-movement');
                } else if (module === 'Loom') {
                  setActiveView('looms');
                } else if (module === 'Warp Beam') {
                  setActiveView('warp');
                } else if (module === 'Purchase') {
                  setActiveView('purchases');
                }
              }}
              onNotify={pushToast}
            />
          )}

          {activeView === 'attendance' && perms.isStaff && (
            <AttendanceView
              profile={profile}
              masters={masterRecords}
              attendanceRecords={attendanceRecords}
              loomProductionLogs={loomProductionLogs}
              canMarkAttendance={
                perms.isStaff && !effectiveAccess.limitations.readOnlyMode
              }
              onSaveAttendanceBatch={handleSaveAttendanceBatch}
              onNavigateToMasters={() => setActiveView('masters')}
            />
          )}

          {activeView === 'access-control' && profile.role === 'super_admin' && (
            <AccessControlView
              currency={currency}
              accessPolicies={accessPolicies}
              staffRoles={staffRoles}
              agents={agents}
              parties={parties}
              vendors={vendors}
              onImportLegacyData={handleImportLegacyData}
              importingLegacyData={importingLegacyData}
              tawkSettings={tawkSettings}
              onSaveTawkSettings={handleSaveTawkSettings}
              onSavePolicy={async (input) => {
                const saved = await saveAccessPolicyRecord(input, firebaseUser);
                logAudit({
                  module: 'Access Rights',
                  action: 'ROLE_CHANGE',
                  severity: 'warning',
                  entityType:
                    saved.scope === 'user'
                      ? 'User Access Override'
                      : 'Role Access Policy',
                  entityId: saved.id,
                  entityRef: saved.targetLabel,
                  summary:
                    saved.scope === 'user'
                      ? `Updated individual powers & limits for ${saved.targetLabel} (${saved.targetKey})`
                      : `Updated ${GOVERNED_USER_TYPE_META[saved.userType].label} role powers & limitations`,
                  changes: [
                    {
                      field: 'Workspace Access',
                      before: 'Previous',
                      after: saved.enabled ? 'Active' : 'Paused',
                    },
                    {
                      field: 'Read-Only Mode',
                      before: 'Previous',
                      after: saved.limitations.readOnlyMode ? 'Enabled' : 'Disabled',
                    },
                    {
                      field: 'Modules Allowed',
                      before: 'Previous',
                      after: `${saved.allowedModules.length} module(s)`,
                    },
                  ],
                });
                pushToast(
                  saved.scope === 'user'
                    ? `Saved individual powers & limits for ${saved.targetLabel}.`
                    : `Saved ${GOVERNED_USER_TYPE_META[saved.userType].label} policy.`
                );
              }}
              onResetPolicy={async (policy) => {
                await deleteAccessPolicyRecord(policy.id);
                logAudit({
                  module: 'Access Rights',
                  action: 'ROLE_CHANGE',
                  severity: 'warning',
                  entityType:
                    policy.scope === 'user'
                      ? 'User Access Override'
                      : 'Role Access Policy',
                  entityId: policy.id,
                  entityRef: policy.targetLabel,
                  summary:
                    policy.scope === 'user'
                      ? `Removed individual override for ${policy.targetLabel} (reverted to role defaults)`
                      : `Reset ${GOVERNED_USER_TYPE_META[policy.userType].label} policy to default settings`,
                });
                pushToast(
                  policy.scope === 'user'
                    ? `Removed individual override for ${policy.targetLabel}.`
                    : `Reset ${GOVERNED_USER_TYPE_META[policy.userType].label} policy to defaults.`
                );
              }}
              onUpsertStaffRole={async (input) => {
                const existingStaff = staffRoles.find(
                  (s) =>
                    s.email.toLowerCase() === input.email.trim().toLowerCase()
                );
                const saved = await upsertStaffRoleAssignment(
                  input,
                  firebaseUser
                );
                logAudit({
                  module: 'Access Rights',
                  action: 'ROLE_CHANGE',
                  severity: 'warning',
                  entityType: 'Staff Role Assignment',
                  entityId: saved.id,
                  entityRef: saved.email,
                  summary: existingStaff
                    ? `Updated staff role for ${saved.email} to ${ROLE_LABELS[saved.role]}`
                    : `Provisioned ${ROLE_LABELS[saved.role]} access for ${saved.email}`,
                  changes: [
                    {
                      field: 'Role',
                      before: existingStaff
                        ? ROLE_LABELS[existingStaff.role]
                        : 'None',
                      after: ROLE_LABELS[saved.role],
                    },
                  ],
                });
                pushToast(
                  `Saved ${ROLE_LABELS[saved.role]} access for ${saved.email}.`
                );
                if (!existingStaff) {
                  openStaffInvite(saved);
                }
              }}
              onToggleStaffActive={async (assignment, active) => {
                if (!active) {
                  await requestAuditedAction({
                    title: 'Suspend Staff Access',
                    targetSummary: `${assignment.displayName} (${assignment.email}) — ${ROLE_LABELS[assignment.role]}`,
                    actionLabel: 'Suspend Access',
                    tone: 'warning',
                    presets: [
                      'Employee on leave / temporary suspension',
                      'Staff member resigned / offboarded',
                      'Security review / unauthorized activity check',
                    ],
                    run: async (reason) => {
                      await toggleStaffRoleActive(
                        assignment,
                        false,
                        firebaseUser
                      );
                      logAudit({
                        module: 'Access Rights',
                        action: 'ROLE_CHANGE',
                        severity: 'critical',
                        entityType: 'Staff Role Assignment',
                        entityId: assignment.id,
                        entityRef: assignment.email,
                        summary: `Suspended ${ROLE_LABELS[assignment.role]} access for ${assignment.email}`,
                        reason,
                        changes: [
                          {
                            field: 'Access Active',
                            before: 'Active',
                            after: 'Suspended',
                          },
                        ],
                      });
                      pushToast(
                        `Suspended access for ${assignment.displayName}.`
                      );
                    },
                  });
                } else {
                  await toggleStaffRoleActive(assignment, true, firebaseUser);
                  logAudit({
                    module: 'Access Rights',
                    action: 'ROLE_CHANGE',
                    severity: 'warning',
                    entityType: 'Staff Role Assignment',
                    entityId: assignment.id,
                    entityRef: assignment.email,
                    summary: `Reactivated ${ROLE_LABELS[assignment.role]} access for ${assignment.email}`,
                    changes: [
                      {
                        field: 'Access Active',
                        before: 'Suspended',
                        after: 'Active',
                      },
                    ],
                  });
                  pushToast(
                    `Reactivated access for ${assignment.displayName}.`
                  );
                }
              }}
              onDeleteStaffRole={async (assignment) => {
                await requestAuditedAction({
                  title: 'Revoke Staff Role Access',
                  targetSummary: `${assignment.displayName} (${assignment.email}) — ${ROLE_LABELS[assignment.role]}`,
                  actionLabel: 'Revoke Access',
                  tone: 'danger',
                  presets: [
                    'Employee offboarded / exited organization',
                    'Role reassigned under different account',
                    'Security compliance access cleanup',
                  ],
                  run: async (reason) => {
                    await deleteStaffRoleAssignment(assignment.id);
                    logAudit({
                      module: 'Access Rights',
                      action: 'ROLE_CHANGE',
                      severity: 'critical',
                      entityType: 'Staff Role Assignment',
                      entityId: assignment.id,
                      entityRef: assignment.email,
                      summary: `Revoked ${ROLE_LABELS[assignment.role]} access for ${assignment.email}`,
                      reason,
                      changes: [
                        {
                          field: 'Role',
                          before: ROLE_LABELS[assignment.role],
                          after: 'Revoked',
                        },
                      ],
                    });
                    pushToast(
                      `Revoked ${ROLE_LABELS[assignment.role]} access for ${assignment.email}.`
                    );
                  },
                });
              }}
              onSendStaffInvite={(assignment) =>
                openStaffInvite(assignment, { allowSelf: true })
              }
            />
          )}

          {activeView === 'audit' && profile.role === 'super_admin' && (
            <AuditTrailsView
              entries={auditLogs}
              actorName={profile.displayName}
              actorEmail={profile.email}
              onPrintAuditPack={handlePrintAuditPack}
              onAuditExport={(format, rowCount, scope) => {
                logAudit({
                  module: 'Audit & Compliance',
                  action: 'EXPORT',
                  severity: 'warning',
                  entityType: 'Audit Trail Export',
                  entityRef: `${format} · ${rowCount} rows`,
                  summary: `Exported ${rowCount} audit trail record(s) as ${format}`,
                  reason: scope,
                });
                pushToast(`Generated ${format} (${rowCount} audit records).`);
              }}
            />
          )}

          {activeView === 'backup' && profile.role === 'super_admin' && (
            <BackupRecoveryView
              isSuperAdmin={profile.role === 'super_admin'}
              isOffline={isOffline}
              localMeta={localBackupMeta}
              onLocalMetaChange={setLocalBackupMeta}
              onOpenOfflineViewer={(archive) => {
                setOfflineViewerArchive(archive || null);
                setOfflineViewerOpen(true);
              }}
              onNotify={(msg, tone) =>
                pushToast(msg, tone === 'error' ? 'error' : 'info')
              }
            />
          )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Super Admin Read-Only Offline Backup Viewer Modal */}
      <OfflineSnapshotModal
        open={offlineViewerOpen}
        onClose={() => {
          setOfflineViewerOpen(false);
          setOfflineViewerArchive(null);
        }}
        initialArchive={offlineViewerArchive}
        onNotify={(msg, tone) =>
          pushToast(msg, tone === 'error' ? 'error' : 'info')
        }
      />

      {/* Party 360° Profile Slide-Over Drawer */}
      <PartyProfileDrawer
        party={selectedPartyProfile}
        allParties={parties}
        agents={agents}
        masterTransports={activeMasterTransports}
        role={profile.role}
        currency={currency}
        orders={orders}
        packingSlips={packingSlips}
        baleMovements={baleMovements}
        pricelists={pricelists}
        tickets={tickets}
        onClose={() => setSelectedPartyProfileId(null)}
        onOpenOrder={(orderId) => setSelectedOrderId(orderId)}
        onOpenNewOrderForParty={(partyId) => {
          setNewOrderInitialPartyId(partyId);
          setNewOrderOpen(true);
        }}
        onOpenBalanceReport={(partyId) =>
          setBalanceReportModal({ open: true, partyId })
        }
        onOpenNewTicketForParty={(partyId) =>
          setNewTicketModal({ open: true, partyId })
        }
        onOpenTicket={(ticketId) => {
          setSelectedTicketId(ticketId);
          setActiveView('tickets');
        }}
        onOpenPackingSlip={(slipId) => {
          setInitialSlipIdFromUrl(slipId);
          setActiveView('packing');
        }}
        onOpenBaleMovement={(baleNumber) => {
          setBaleInitialSearch(baleNumber);
          setActiveView('bale-movement');
        }}
        onOpenFilteredOrdersView={(partyId) => {
          setOrderFilters({ search: '', status: 'ALL', partyId });
          setActiveView('orders');
        }}
        onOpenItemProfile={handleOpenItemProfile}
        onRemindInMyDay={handleRemindInMyDay}
        onCreateTransportInline={
          perms.canManageParties ? handleCreateTransportInline : undefined
        }
        onUpdateParty={
          perms.canManageParties
            ? async (party, updates) => {
                await updatePartyWithPortalSync(party, updates, parties, agents);
                const nextAgent = updates.agentId
                  ? agents.find((a) => a.id === updates.agentId)
                  : null;
                const changes = computeFieldChanges(
                  {
                    name: party.name,
                    gstin: party.gstin || '',
                    city: party.city || '',
                    state: party.state || '',
                    partyGroup: party.partyGroup || '',
                    partySubGroup: party.partySubGroup || '',
                    phone: party.phone || '',
                    preferredTransport: party.preferredTransport || '',
                    bookingStation: party.bookingStation || '',
                    portalEnabled: Boolean(party.portalEnabled),
                    portalGmail: party.portalGmail || '',
                    accountStatus: party.accountStatus || 'Active',
                    agentName: party.agentName || 'Direct / Unassigned',
                  },
                  {
                    name: updates.name,
                    gstin: updates.gstin || '',
                    city: updates.city || '',
                    state: updates.state || '',
                    partyGroup: updates.partyGroup || '',
                    partySubGroup: updates.partySubGroup || '',
                    phone: updates.phone || '',
                    preferredTransport: updates.preferredTransport || '',
                    bookingStation: updates.bookingStation || '',
                    portalEnabled: Boolean(updates.portalEnabled),
                    portalGmail: updates.portalGmail || '',
                    accountStatus:
                      updates.accountStatus || party.accountStatus || 'Active',
                    agentName: nextAgent?.name || 'Direct / Unassigned',
                  },
                  [
                    { label: 'Party Name', get: (r) => r.name },
                    { label: 'GSTIN', get: (r) => r.gstin },
                    { label: 'City', get: (r) => r.city },
                    { label: 'State', get: (r) => r.state },
                    { label: 'Group', get: (r) => r.partyGroup },
                    { label: 'Sub Group', get: (r) => r.partySubGroup },
                    { label: 'Phone', get: (r) => r.phone },
                    {
                      label: 'Preferred Transport',
                      get: (r) => r.preferredTransport,
                    },
                    { label: 'Booking Station', get: (r) => r.bookingStation },
                    { label: 'Client Portal', get: (r) => r.portalEnabled },
                    { label: 'Portal Gmail', get: (r) => r.portalGmail },
                    { label: 'Account Status', get: (r) => r.accountStatus },
                    { label: 'Sales Agent', get: (r) => r.agentName },
                  ]
                );
                logAudit({
                  module: 'Parties & Portal',
                  action: 'UPDATE',
                  entityType: 'Buyer Party',
                  entityId: party.id,
                  entityRef: party.code,
                  summary: `Updated Buyer Party ${updates.name} (${party.code})`,
                  changes,
                });
                pushToast(
                  `Updated ${updates.name} and synced Client Portal, Agent hierarchy & pricelist tags.`
                );
              }
            : undefined
        }
      />

      {/* Item 360° Profile Slide-Over Drawer */}
      <ItemProfileDrawer
        resolvedItem={resolvedItemProfile}
        allItems={items}
        role={profile.role}
        currency={currency}
        orders={orders}
        packingSlips={packingSlips}
        baleMovements={baleMovements}
        pricelists={pricelists}
        looms={looms}
        warpBeams={warpBeams}
        onClose={() => setSelectedItemProfileRef(null)}
        onOpenOrder={(orderId) => setSelectedOrderId(orderId)}
        onOpenPartyProfile={handleOpenPartyProfile}
        onOpenPackingSlip={(slipId) => {
          setInitialSlipIdFromUrl(slipId);
          setActiveView('packing');
        }}
        onOpenBaleMovement={(baleNumber) => {
          setBaleInitialSearch(baleNumber);
          setActiveView('bale-movement');
        }}
        onOpenFilteredOrders={(searchText) => {
          setOrderFilters({
            search: searchText,
            status: 'ALL',
            partyId: 'ALL',
            cityKey: undefined,
            cityLabel: undefined,
          });
          setActiveView('orders');
        }}
        onOpenWaitingList={(searchText) => {
          setWaitingSearch(searchText);
          setActiveView('waiting');
        }}
        onOpenItemsCatalog={
          perms.isStaff ? () => setActiveView('items') : undefined
        }
        onUpdateItemStatus={
          perms.isAdminOrAbove ? handleUpdateItemStatus : undefined
        }
        onUpdateItemBadge={
          perms.canManageItems ? handleUpdateItemBadge : undefined
        }
        onUpdateItemCode={
          perms.canManageItems ? handleUpdateItemCode : undefined
        }
        onOpenLooms={perms.isStaff ? () => setActiveView('looms') : undefined}
        onOpenWarp={perms.isStaff ? () => setActiveView('warp') : undefined}
      />

      {/* New Sales Order Slide-Over Drawer */}
      <NewOrderDrawer
        open={newOrderOpen}
        onClose={() => {
          setNewOrderOpen(false);
          setNewOrderInitialPartyId(null);
        }}
        role={profile.role}
        currency={currency}
        counter={counter}
        parties={parties}
        items={items}
        orders={orders}
        pricelists={pricelists}
        masterTransports={activeMasterTransports}
        initialPartyId={newOrderInitialPartyId}
        isAgentPortal={isAgentPortal}
        agentName={ownAgentRecord?.name}
        agentCode={ownAgentRecord?.code}
        agentNextOrderSeq={ownAgentRecord?.nextOrderSeq}
        agents={agents}
        mentionParticipants={mentionParticipants}
        maxDiscountPct={
          profile.role === 'super_admin'
            ? 100
            : effectiveAccess.limitations.maxDiscountPct
        }
        onCreatePartyInline={async (input) => {
          const created = await createPartyRecord(
            input,
            firebaseUser.uid,
            parties,
            agents
          );
          logAudit({
            module: 'Parties & Portal',
            action: 'CREATE',
            entityType: 'Buyer Party',
            entityId: created.id,
            entityRef: created.code,
            summary: `Added Buyer Party ${created.name} (${created.code}) inline during order creation`,
          });
          pushToast(`Added party ${created.name} (${created.code}).`);
          return created;
        }}
        onCreateItemInline={async (input) => {
          const created = await createCatalogItemRecord(
            input,
            firebaseUser.uid,
            items
          );
          logAudit({
            module: 'Items Catalog',
            action: 'CREATE',
            entityType: 'Catalog Item',
            entityId: created.id,
            entityRef: created.itemCode || created.sku,
            summary: `Added Catalog Item ${created.displayName || created.name} inline during order creation`,
          });
          pushToast(
            `Added item ${created.displayName || created.name} (ID: ${
              created.itemCode || created.sku
            }).`
          );
          return created;
        }}
        onCreateTransportInline={handleCreateTransportInline}
        onManagePartyStatus={() => setActiveView('parties')}
        onSubmitOrder={async (payload) => {
          if (!effectiveAccess.perms.canCreateOrders) {
            throw new Error(
              'Order creation is currently disabled by Super Admin access policy.'
            );
          }
          const maxItems = effectiveAccess.limitations.maxLineItemsPerOrder;
          if (
            profile.role !== 'super_admin' &&
            maxItems > 0 &&
            payload.lineItems.length > maxItems
          ) {
            throw new Error(
              `Super Admin policy limits sales orders to a maximum of ${maxItems} line item(s).`
            );
          }
          const previewMetrics = computeOrderMetrics(
            payload.lineItems,
            false,
            {
              type: payload.discountType,
              value: payload.discountValue,
            },
            {
              transportCharges: payload.transportCharges,
              roundOff: payload.roundOff,
            }
          );
          const maxDisc = effectiveAccess.limitations.maxDiscountPct;
          const effDiscPct =
            previewMetrics.subtotal > 0
              ? (previewMetrics.discountAmount / previewMetrics.subtotal) * 100
              : 0;
          if (
            profile.role !== 'super_admin' &&
            previewMetrics.discountAmount > 0 &&
            effDiscPct > maxDisc + 0.01
          ) {
            throw new Error(
              `Order discount (${effDiscPct.toFixed(1)}%) exceeds your Super Admin cap of ${maxDisc}%.`
            );
          }
          const orderEstTotal = previewMetrics.totalAmount;
          const maxVal = effectiveAccess.limitations.maxOrderValue;
          if (
            profile.role !== 'super_admin' &&
            maxVal > 0 &&
            orderEstTotal > maxVal
          ) {
            throw new Error(
              `Order value (${formatMoney(
                orderEstTotal,
                currency
              )}) exceeds your Super Admin cap of ${formatMoney(
                maxVal,
                currency
              )}.`
            );
          }
          const created = await createSalesOrderAtomic(
            {
              ...payload,
              agentContext:
                isAgentPortal && ownAgentRecord
                  ? {
                      agentId: ownAgentRecord.id,
                      agentName: ownAgentRecord.name,
                      agentCode: ownAgentRecord.code,
                      agentPortalGmail: ownAgentRecord.portalGmail,
                    }
                  : null,
            },
            firebaseUser,
            profile.role,
            profile.displayName
          );
          const agentRefPart = created.agentOrderNumber
            ? ` · Agent# ${created.agentOrderNumber}`
            : '';
          const discountPart =
            previewMetrics.discountAmount > 0
              ? ` · Discount ${
                  previewMetrics.discountType === 'percent'
                    ? `${previewMetrics.discountValue}%`
                    : formatMoney(previewMetrics.discountAmount, currency)
                }`
              : '';
          logAudit({
            module: 'Sales Orders',
            action: 'CREATE',
            entityType: 'Sales Order',
            entityId: created.id,
            entityRef: created.agentOrderNumber || created.globalOrderNumber,
            summary: `Created ${
              isAgentPortal
                ? 'Agent Indent'
                : payload.status === 'Draft'
                ? 'Draft Order'
                : 'Sales Order'
            } ${created.globalOrderNumber} (${created.partyOrderNumber})${agentRefPart} for ${payload.party.name}${discountPart} · ${formatMoney(orderEstTotal, currency)}`,
          });
          pushToast(
            isAgentPortal && created.agentOrderNumber
              ? `Agent indent ${created.agentOrderNumber} (${created.globalOrderNumber}) submitted for approval.`
              : payload.status === 'Draft'
              ? `Draft order ${created.globalOrderNumber} (${created.partyOrderNumber})${agentRefPart} saved.`
              : `Created ${created.globalOrderNumber} (${created.partyOrderNumber})${agentRefPart}.`
          );
          if (payload.status !== 'Draft' && perms.isStaff) {
            void triggerAutoGmailForOrderMilestone({
              id: created.id,
              globalOrderNumber: created.globalOrderNumber,
              partyOrderNumber: created.partyOrderNumber,
              partyId: payload.party.id,
              partyName: payload.party.name,
              partyCode: payload.party.code,
              partyPortalGmail: payload.party.portalGmail || '',
              portalEnabled: Boolean(payload.party.portalEnabled),
              agentId: payload.party.agentId,
              agentName: payload.party.agentName,
              agentPortalGmail: payload.party.agentPortalGmail,
              poRef: payload.poRef || '',
              orderDate: payload.orderDate,
              dueDate: payload.dueDate || '',
              priority: payload.priority,
              status: payload.status,
              productionStage: '',
              transport: payload.transport || '',
              bookingStation: payload.bookingStation || '',
              lrNumber: '',
              invoiceNumber: '',
              baleCount: 0,
              toleranceClosed: false,
              paymentTerms: payload.paymentTerms || '',
              notes: payload.notes || '',
              placedByRole: profile.role,
              placedByName: profile.displayName,
              lineItems: payload.lineItems,
              totalOrderedQty: previewMetrics.totalOrderedQty,
              totalDispatchedQty: 0,
              subtotal: previewMetrics.subtotal,
              gstAmount: previewMetrics.gstAmount,
              totalAmount: orderEstTotal,
              timeline: [],
              messages: [],
              ownerUid: firebaseUser.uid,
            });
          }
        }}
      />

      {/* Order Detail Slide-Over Drawer */}
      <OrderDetailDrawer
        order={selectedOrder}
        role={profile.role}
        currency={currency}
        currentUserName={profile.displayName}
        baleMovements={baleMovements}
        packingSlips={packingSlips}
        mentionParticipants={mentionParticipants}
        tawkLiveSupportEnabled={isTawkClientPortalLive}
        onOpenLiveSupport={handleOpenLiveSupport}
        bookmark={
          selectedOrder
            ? orderBookmarks.find((b) => b.orderId === selectedOrder.id) || null
            : null
        }
        bookmarkTag={(() => {
          if (!selectedOrder) return null;
          const bm = orderBookmarks.find((b) => b.orderId === selectedOrder.id);
          return bm ? bookmarkTags.find((t) => t.id === bm.tagId) || null : null;
        })()}
        onOpenBookmarkModal={(order) => setBookmarkModalOrder(order)}
        onOpenScrapOrder={
          perms.isAdminOrAbove ? (order) => setScrapModalOrder(order) : undefined
        }
        onOpenRestoreOrder={
          perms.isAdminOrAbove ? (order) => setRestoreModalOrder(order) : undefined
        }
        onClose={() => setSelectedOrderId(null)}
        onAcceptDraft={async (order) => {
          if (!effectiveAccess.perms.canApproveDrafts) {
            pushToast(
              'Approving draft orders is restricted by Super Admin access policy.',
              'error'
            );
            return;
          }
          const assigned = await acceptDraftOrderAtomic(
            order,
            profile.displayName
          );
          logAudit({
            module: 'Sales Orders',
            action: 'STATUS_CHANGE',
            entityType: 'Sales Order',
            entityId: order.id,
            entityRef: assigned.globalOrderNumber,
            summary: `Approved Draft Order → ${assigned.globalOrderNumber} (${assigned.partyOrderNumber}) for ${order.partyName}`,
            changes: [
              { field: 'Status', before: 'Draft', after: 'Open' },
              {
                field: 'Order #',
                before: order.globalOrderNumber,
                after: assigned.globalOrderNumber,
              },
            ],
          });
          pushToast(
            `Order accepted · ${assigned.globalOrderNumber} (${assigned.partyOrderNumber}).`
          );
          if (perms.isStaff) {
            void triggerAutoGmailForOrderMilestone({
              ...order,
              globalOrderNumber: assigned.globalOrderNumber,
              partyOrderNumber: assigned.partyOrderNumber,
              status: 'Open',
            });
          }
        }}
        onUpdateOrderDeadline={
          perms.isAdminOrAbove
            ? async (order, input) => {
                const updated = await updateOrderDeadlineRecord(order.id, input);
                pushToast(
                  `Updated deadline on ${updated.globalOrderNumber}${
                    updated.dueDate ? ` (Due ${updated.dueDate})` : ''
                  }.`
                );
              }
            : undefined
        }
        onUpdateOrder={async (order, patch, stepLabel) => {
          if (
            profile.role !== 'super_admin' &&
            effectiveAccess.limitations.readOnlyMode
          ) {
            pushToast(
              'Read-only mode is enabled by Super Admin. Order changes are blocked.',
              'error'
            );
            return;
          }
          if (
            profile.role !== 'super_admin' &&
            (patch.statusOverride === 'Closed' ||
              patch.statusOverride === 'Cancelled' ||
              patch.toleranceClosed) &&
            !effectiveAccess.perms.canEditInvoicesAndCloseOrders
          ) {
            pushToast(
              'Closing or cancelling sales orders is restricted by Super Admin access policy.',
              'error'
            );
            return;
          }
          const nextStatus = await updateOrderFulfillment(
            order,
            patch,
            stepLabel,
            profile.displayName,
            profile.role
          );
          const nextDispatched = patch.lineItems
            ? patch.lineItems.reduce((s, l) => s + Number(l.dispatchedQty || 0), 0)
            : order.totalDispatchedQty;
          const changes = computeFieldChanges(
            {
              status: order.status,
              invoiceNumber: order.invoiceNumber || '',
              lrNumber: order.lrNumber || '',
              transport: order.transport || '',
              totalDispatchedQty: order.totalDispatchedQty,
              baleCount: order.baleCount || 0,
            },
            {
              status: nextStatus,
              invoiceNumber: patch.invoiceNumber ?? order.invoiceNumber ?? '',
              lrNumber: patch.lrNumber ?? order.lrNumber ?? '',
              transport: patch.transport ?? order.transport ?? '',
              totalDispatchedQty: nextDispatched,
              baleCount: patch.baleCount ?? order.baleCount ?? 0,
            },
            [
              { label: 'Status', get: (r) => r.status },
              { label: 'GST Invoice #', get: (r) => r.invoiceNumber },
              { label: 'LR #', get: (r) => r.lrNumber },
              { label: 'Transport', get: (r) => r.transport },
              { label: 'Dispatched Qty', get: (r) => r.totalDispatchedQty },
              { label: 'Bale Count', get: (r) => r.baleCount },
            ]
          );
          if (patch.dispatchMeta) {
            const dm = patch.dispatchMeta;
            if (dm.nextQty !== dm.prevQty) {
              changes.push({
                field: `${dm.itemName} (${dm.shade}) Dispatched Qty`,
                before: `${dm.prevQty} ${dm.unit}`,
                after: `${dm.nextQty} ${dm.unit}`,
              });
            }
            if (dm.baleOrChalan) {
              changes.push({
                field: 'Bale No. / Chalan No.',
                before: '—',
                after: dm.baleOrChalan,
              });
            }
          }
          const statusChanged = nextStatus !== order.status;
          logAudit({
            module: 'Sales Orders',
            action: statusChanged ? 'STATUS_CHANGE' : 'UPDATE',
            severity:
              nextStatus === 'Cancelled' || nextStatus === 'Closed'
                ? 'warning'
                : 'info',
            entityType: 'Sales Order',
            entityId: order.id,
            entityRef: order.globalOrderNumber,
            summary: `${order.globalOrderNumber} (${order.partyName}): ${stepLabel}`,
            changes,
          });
          pushToast(
            nextStatus === 'Closed'
              ? `${order.globalOrderNumber} closed.`
              : patch.dispatchMeta?.baleOrChalan
                ? `Updated ${order.globalOrderNumber} (Ref ${patch.dispatchMeta.baleOrChalan}).`
                : `Updated ${order.globalOrderNumber}.`
          );
          if (
            statusChanged &&
            perms.isStaff &&
            nextStatus !== 'Draft' &&
            nextStatus !== 'Cancelled'
          ) {
            void triggerAutoGmailForOrderMilestone({
              ...order,
              status: nextStatus,
              lrNumber: patch.lrNumber ?? order.lrNumber,
              transport: patch.transport ?? order.transport,
            });
          }
        }}
        onSendMessage={async (order, text) => {
          await appendOrderMessageRecord(
            order,
            profile.displayName,
            profile.role,
            text
          );
        }}
        onCloneOrder={async (order) => {
          const party = parties.find((p) => p.id === order.partyId);
          if (!party) return;
          const cloned = await createSalesOrderAtomic(
            {
              party,
              poRef: order.poRef,
              orderDate: new Date().toISOString().slice(0, 10),
              dueDate: new Date(Date.now() + 10 * 86400000)
                .toISOString()
                .slice(0, 10),
              priority: order.priority,
              status: 'Open',
              transport: order.transport,
              transportMode: order.transportMode || '',
              bookingStation: order.bookingStation || '',
              paymentTerms: order.paymentTerms,
              baleCount: order.baleCount || 0,
              discountType: order.discountType || 'percent',
              discountValue: order.discountValue || 0,
              notes: order.notes,
              lineItems: order.lineItems.map((l: OrderLineItem) => ({
                ...l,
                dispatchedQty: 0,
                dispatchEntries: undefined,
              })),
              sourceLabel: `Clone of ${order.globalOrderNumber}`,
            },
            firebaseUser,
            profile.role,
            profile.displayName
          );
          logAudit({
            module: 'Sales Orders',
            action: 'CREATE',
            entityType: 'Sales Order',
            entityId: cloned.id,
            entityRef: cloned.globalOrderNumber,
            summary: `Cloned ${order.globalOrderNumber} as ${cloned.globalOrderNumber} (${party.name})`,
          });
          pushToast(
            `Cloned as ${cloned.globalOrderNumber} (${cloned.partyOrderNumber}).`
          );
          setSelectedOrderId(cloned.id);
        }}
        onDeleteOrder={async (order) => {
          await requestAuditedAction({
            title: 'Permanently Delete Sales Order',
            targetSummary: `${order.globalOrderNumber} (${order.partyOrderNumber}) — ${order.partyName} · ${formatMoney(order.totalAmount, currency)}`,
            actionLabel: 'Delete Sales Order',
            tone: 'danger',
            run: async (reason) => {
              await deleteOrderRecord(order.id);
              logAudit({
                module: 'Sales Orders',
                action: 'DELETE',
                severity: 'critical',
                entityType: 'Sales Order',
                entityId: order.id,
                entityRef: order.globalOrderNumber,
                summary: `Deleted Sales Order ${order.globalOrderNumber} (${order.partyName} · ${formatMoney(order.totalAmount, currency)})`,
                reason,
              });
              setSelectedOrderId(null);
              pushToast(`Deleted ${order.globalOrderNumber}.`);
            },
          });
        }}
        onPrintSlip={handlePrintSlip}
        onCopyWhatsApp={handleCopyWhatsApp}
        onRaiseTicketForOrder={(order) => {
          setSelectedOrderId(null);
          setNewTicketModal({
            open: true,
            partyId: order.partyId,
            orderRef: order.globalOrderNumber,
          });
        }}
        onCreatePackingSlip={(order) => {
          setSelectedOrderId(null);
          setPackingPrefillOrder(order);
          setActiveView('packing');
        }}
        onAssignDuty={(order) => {
          setSelectedOrderId(null);
          setDutyPrefillContext({
            title: `Dispatch & Follow-up for ${order.globalOrderNumber} (${order.partyName})`,
            dutyCategory: 'Sales & Dispatch',
            priority:
              order.priority === 'VIP Dispatch' || order.priority === 'Urgent'
                ? 'Urgent'
                : 'Normal',
            locationOrUnit: 'Dispatch Desk & Loading Bay',
            linkedModule: 'Sales Order',
            linkedRefId: order.id,
            linkedRefNumber: order.globalOrderNumber,
            suggestedTransporterName: order.transport || '',
            instructions: `Order ${order.globalOrderNumber} (${order.partyOrderNumber}) · Party: ${order.partyName} · Status: ${order.status}${
              order.transport ? ` · Transport: ${order.transport}` : ''
            }.`,
          });
          setActiveView('duties');
        }}
        linkedPackingSlipCount={
          selectedOrder
            ? packingSlips.filter((s) => s.orderId === selectedOrder.id).length
            : 0
        }
        packingAllocations={packingAllocations}
        onOpenPackingSlip={(slipId) => {
          setSelectedOrderId(null);
          setInitialSlipIdFromUrl(slipId);
          setActiveView('packing');
        }}
        onSyncFromDeliveredBales={async (order) => {
          const summary = await syncSalesOrderFromDeliveredPackingSlips(
            order.id,
            profile.displayName,
            profile.role,
            { allowZeroDeliveredReset: true }
          );
          if (!summary) {
            pushToast(`No delivered packing slips found for ${order.globalOrderNumber}.`);
          } else if (summary.changed) {
            logAudit({
              module: 'Sales Orders',
              action: 'STATUS_CHANGE',
              entityType: 'Sales Order',
              entityId: order.id,
              entityRef: summary.globalOrderNumber,
              summary: `Synced ${summary.globalOrderNumber} from delivered packing slips → ${summary.nextStatus}`,
              changes: [
                { field: 'Status', before: order.status, after: summary.nextStatus },
                {
                  field: 'Dispatched Qty',
                  before: String(order.totalDispatchedQty),
                  after: String(summary.totalDispatchedQty),
                },
              ],
            });
            pushToast(
              `Synced ${summary.globalOrderNumber} → ${summary.nextStatus} · Dispatched ${summary.totalDispatchedQty}/${summary.totalOrderedQty} · Bal Due: ${summary.balanceDueQty.toLocaleString('en-IN')}.`
            );
          } else {
            pushToast(
              `${summary.globalOrderNumber} is already in sync (Bal Due: ${summary.balanceDueQty.toLocaleString('en-IN')}).`
            );
          }
        }}
        onEditOrder={
          perms.canEditSalesOrders
            ? (order) => setEditingOrderId(order.id)
            : undefined
        }
        onOpenPartyProfile={handleOpenPartyProfile}
        onOpenItemProfile={handleOpenItemProfile}
        onRemindInMyDay={handleRemindInMyDay}
      />

      {/* Super Admin-Only Full Sales Order Editor Drawer */}
      <EditSalesOrderModal
        order={editingOrder}
        role={profile.role}
        currency={currency}
        items={items}
        masterTransports={activeMasterTransports}
        mentionParticipants={mentionParticipants}
        onClose={() => setEditingOrderId(null)}
        onSave={async (order: SalesOrder, payload: SuperAdminOrderEditPayload) => {
          const result = await editSalesOrderAsSuperAdmin(
            order,
            payload,
            profile.displayName,
            profile.role
          );
          const changes = computeFieldChanges(
            {
              orderDate: order.orderDate,
              dueDate: order.dueDate || '',
              poRef: order.poRef || '',
              priority: order.priority,
              status: order.status,
              paymentTerms: order.paymentTerms || '',
              transport: order.transport || '',
              transportMode: order.transportMode || '',
              bookingStation: order.bookingStation || '',
              invoiceNumber: order.invoiceNumber || '',
              lrNumber: order.lrNumber || '',
              totalOrderedQty: order.totalOrderedQty,
              transportCharges: formatMoney(order.transportCharges || 0, currency),
              roundOff: formatMoney(order.roundOff || 0, currency),
              totalAmount: formatMoney(order.totalAmount, currency),
              lineCount: order.lineItems.length,
            },
            {
              orderDate: payload.orderDate,
              dueDate: payload.dueDate || '',
              poRef: payload.poRef || '',
              priority: payload.priority,
              status: result.nextStatus,
              paymentTerms: payload.paymentTerms || '',
              transport: payload.transport || '',
              transportMode: payload.transportMode || '',
              bookingStation: payload.bookingStation || '',
              invoiceNumber: payload.invoiceNumber || '',
              lrNumber: payload.lrNumber || '',
              totalOrderedQty: result.totalOrderedQty,
              transportCharges: formatMoney(payload.transportCharges || 0, currency),
              roundOff: formatMoney(payload.roundOff || 0, currency),
              totalAmount: formatMoney(result.totalAmount, currency),
              lineCount: payload.lineItems.length,
            },
            [
              { label: 'Order Date', get: (r) => r.orderDate },
              { label: 'Due Date', get: (r) => r.dueDate },
              { label: 'PO Ref', get: (r) => r.poRef },
              { label: 'Priority', get: (r) => r.priority },
              { label: 'Status', get: (r) => r.status },
              { label: 'Payment Terms', get: (r) => r.paymentTerms },
              { label: 'Transporter', get: (r) => r.transport },
              { label: 'Transport Mode', get: (r) => r.transportMode },
              { label: 'Booking Station', get: (r) => r.bookingStation },
              { label: 'GST Invoice #', get: (r) => r.invoiceNumber },
              { label: 'LR #', get: (r) => r.lrNumber },
              { label: 'Ordered Qty', get: (r) => r.totalOrderedQty },
              { label: 'Transport Charges', get: (r) => r.transportCharges },
              { label: 'Round Off', get: (r) => r.roundOff },
              { label: 'Grand Total', get: (r) => r.totalAmount },
              { label: 'Line Items', get: (r) => r.lineCount },
            ]
          );
          logAudit({
            module: 'Sales Orders',
            action: 'UPDATE',
            severity: 'warning',
            entityType: 'Sales Order',
            entityId: order.id,
            entityRef: order.globalOrderNumber,
            summary: `Super Admin edited Sales Order ${order.globalOrderNumber} (${order.partyName})`,
            reason: payload.editReason?.trim() || undefined,
            changes,
          });
          pushToast(
            `Updated ${order.globalOrderNumber} as Super Admin (${result.nextStatus}).`
          );
        }}
      />

      {/* Global CRM Ticket Generator Modal */}
      <NewTicketModal
        open={newTicketModal.open}
        onClose={() => setNewTicketModal({ open: false })}
        role={profile.role}
        parties={parties}
        orders={orders}
        initialPartyId={newTicketModal.partyId}
        initialOrderRef={newTicketModal.orderRef}
        isAgentPortal={isAgentPortal}
        tawkLiveSupportEnabled={isTawkClientPortalLive}
        onOpenLiveSupport={handleOpenLiveSupport}
        onCreateTicket={handleCreateTicket}
      />

      {/* Flat Mobile Bottom Navigation (4-Token Palette, No Frosted Glass, <=15% Viewport Height) */}
      {!isVendorOnlyPortal && (
        <nav
          aria-label="Mobile floor quick navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 min-h-[56px] pb-[env(safe-area-inset-bottom)] bg-[#F7F8FA] border-t border-[#141923]/12 grid grid-cols-5 items-center px-1"
        >
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'dashboard'
                ? 'text-[#B81D38] font-semibold'
                : 'text-[#596273] hover:text-[#141923]'
            }`}
          >
            {activeView === 'dashboard' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-3 h-[2px] bg-[#B81D38]"
              />
            )}
            <LayoutDashboard className="w-[18px] h-[18px]" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('orders')}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'orders'
                ? 'text-[#B81D38] font-semibold'
                : 'text-[#596273] hover:text-[#141923]'
            }`}
          >
            {activeView === 'orders' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-3 h-[2px] bg-[#B81D38]"
              />
            )}
            <FileText className="w-[18px] h-[18px]" />
            <span>Demand</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('packing')}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'packing'
                ? 'text-[#B81D38] font-semibold'
                : 'text-[#596273] hover:text-[#141923]'
            }`}
          >
            {activeView === 'packing' && (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-3 h-[2px] bg-[#B81D38]"
              />
            )}
            <ClipboardList className="w-[18px] h-[18px]" />
            <span>Slips</span>
          </button>

          {perms.isStaff ? (
            <button
              type="button"
              onClick={() => setActiveView('bale-movement')}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                activeView === 'bale-movement'
                  ? 'text-[#B81D38] font-semibold'
                  : 'text-[#596273] hover:text-[#141923]'
              }`}
            >
              {activeView === 'bale-movement' && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2px] bg-[#B81D38]"
                />
              )}
              <Truck className="w-[18px] h-[18px]" />
              <span>Bales</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setBalanceReportModal({ open: true })}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#596273] hover:text-[#141923] cursor-pointer"
            >
              <Hourglass className="w-[18px] h-[18px]" />
              <span>Bal Due</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open full searchable menu"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              mobileNavOpen
                ? 'text-[#B81D38] font-semibold'
                : 'text-[#596273] hover:text-[#141923]'
            }`}
          >
            <Menu className="w-[18px] h-[18px]" />
            <span>Menu</span>
          </button>
        </nav>
      )}

      {/* Global Command Palette (Ctrl+K) */}
      <GlobalCommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        role={profile.role}
        currency={currency}
        orders={orders}
        packingSlips={packingSlips}
        baleMovements={baleMovements}
        parties={parties}
        items={items}
        onSelectResult={handleSelectCommandResult}
      />

      {/* Global Quick-Add Task / My Day Reminder Modal (Alt+T) */}
      <QuickAddTaskModal
        isOpen={quickAddTaskOpen}
        onClose={() => {
          setQuickAddTaskOpen(false);
          setQuickAddTaskDraft(null);
        }}
        initialDraft={quickAddTaskDraft}
        taskLists={taskLists}
        isStaff={perms.isStaff}
        staffOptions={taskStaffOptions}
        parties={parties}
        orders={orders}
        packingSlips={packingSlips}
        onCreateTask={handleCreateTask}
      />

      {/* Global In-Place Quick-Create Modal for Item, Party & Transport Masters */}
      <QuickCreateMasterModal
        kind={quickCreateMasterKind}
        onChangeKind={(next) => setQuickCreateMasterKind(next)}
        onClose={() => setQuickCreateMasterKind(null)}
        currency={currency}
        existingItems={items}
        existingParties={parties}
        masterTransports={activeMasterTransports}
        canCreateItem={
          perms.isStaff &&
          !effectiveAccess.limitations.readOnlyMode &&
          perms.canManageItems &&
          (effectiveAccess.allowedModules.includes('items') ||
            effectiveAccess.allowedModules.includes('masters'))
        }
        canCreateParty={
          perms.isStaff &&
          !effectiveAccess.limitations.readOnlyMode &&
          perms.canManageParties &&
          (effectiveAccess.allowedModules.includes('parties') ||
            effectiveAccess.allowedModules.includes('masters'))
        }
        canCreateTransport={
          perms.isStaff &&
          !effectiveAccess.limitations.readOnlyMode &&
          perms.canManageMasters &&
          effectiveAccess.allowedModules.includes('masters')
        }
        onCreateItem={async (input) => {
          if (!firebaseUser) {
            throw new Error('Sign in required to create a catalog item.');
          }
          const created = await createCatalogItemRecord(
            input,
            firebaseUser.uid,
            items
          );
          logAudit({
            module: 'Items Catalog',
            action: 'CREATE',
            entityType: 'Catalog Item',
            entityId: created.id,
            entityRef: created.itemCode || created.sku,
            summary: `Added Catalog Item ${created.displayName || created.name} (${created.itemCode || created.sku}) via New +`,
          });
          pushToast(
            `Added ${created.displayName || created.name} (ID: ${
              created.itemCode || created.sku
            }).`
          );
        }}
        onCreateParty={async (input) => {
          if (!firebaseUser) {
            throw new Error('Sign in required to create a buyer party.');
          }
          const created = await createPartyRecord(
            input,
            firebaseUser.uid,
            parties
          );
          logAudit({
            module: 'Parties & Portal',
            action: 'CREATE',
            entityType: 'Buyer Party',
            entityId: created.id,
            entityRef: created.code,
            summary: `Added Buyer Party ${created.name} (${created.code})${
              created.preferredTransport
                ? ` · Transport: ${created.preferredTransport}`
                : ''
            }${created.portalEnabled ? ` · Portal: ${created.portalGmail}` : ''} via New +`,
          });
          pushToast(`Added party ${created.name} (${created.code}).`);
        }}
        onCreateTransport={async (input) => {
          if (!firebaseUser || !profile) {
            throw new Error('Sign in required to create a transport master.');
          }
          const { record: created } = await createMasterRecord(
            input,
            firebaseUser,
            profile.role,
            parties
          );
          logAudit({
            module: 'Masters Hub',
            action: 'CREATE',
            entityType: 'Transport',
            entityId: created.id,
            entityRef: created.code || created.name,
            summary: `Added Transport master: ${created.name}${
              created.city ? ` (${created.city})` : ''
            } via New +`,
          });
          pushToast(
            `Added transport ${created.name}${
              created.code ? ` (${created.code})` : ''
            }.`
          );
        }}
      />

      {/* Partywise Balance Due Statement & Excel Export Modal */}
      <BalanceDueReportModal
        open={balanceReportModal.open}
        onClose={() => setBalanceReportModal({ open: false })}
        role={profile.role}
        currency={currency}
        companyTitle={companyTitle}
        parties={parties}
        orders={orders}
        initialPartyId={balanceReportModal.partyId}
        onOpenOrder={(orderId) => setSelectedOrderId(orderId)}
        onOpenPartyProfile={handleOpenPartyProfile}
        onOpenItemProfile={handleOpenItemProfile}
        onPrintStatement={handlePrintBalanceStatement}
        hidePricesLocked={hidePricesLocked}
        onNotify={(msg) => pushToast(msg)}
      />

      {/* Gemini Multi-Turn Assistant (Client Portal Only) */}
      {profile.role === 'client' && firebaseUser && (
        <ClientPortalChatbot
          open={clientChatOpen}
          onOpenChange={(nextOpen) => {
            setClientChatOpen(nextOpen);
            if (nextOpen) setInboxHubOpen(false);
          }}
          firebaseUser={firebaseUser}
          profile={profile}
          companyTitle={companyTitle}
          currency={currency}
          isVendorOnlyPortal={isVendorOnlyPortal}
          parties={parties}
          vendors={vendors}
          orders={orders}
          waitingGroups={waitingGroups}
          pricelists={pricelists}
          packingSlips={packingSlips}
          baleMovements={baleMovements}
          tickets={tickets}
          purchases={purchases}
          purchaseOrders={purchaseOrders}
          onOpenNewOrder={() => setNewOrderOpen(true)}
          onOpenNewTicket={() => setNewTicketModal({ open: true })}
          tawkActive={isTawkClientPortalLive}
        />
      )}

      {/* Tawk.to Live Support Controller (Strictly Active on Client Portals Only — Hidden for Staff) */}
      {firebaseUser && (
        <TawkWidgetController
          config={tawkSettings}
          activeSurface={profile.role === 'client' ? 'client_portal' : 'none'}
          visitor={tawkVisitorIdentity}
        />
      )}

      {/* Personal My Notes Slide-Over Drawer (All Users, Admins & Super Admins) */}
      {firebaseUser && (
        <MyNotesDrawer
          open={myNotesOpen}
          onClose={() => setMyNotesOpen(false)}
          userEmail={firebaseUser.email || profile.email}
          userDisplayName={profile.displayName}
          currentUserUid={firebaseUser.uid}
          canShareWithTeam={perms.isStaff}
          isAdminOrAbove={perms.isAdminOrAbove}
          mentionParticipants={mentionParticipants}
          highlightNoteId={highlightNoteId}
          onClearHighlightNote={() => setHighlightNoteId(null)}
          notes={userNotes}
          loading={userNotesLoading}
          onCreateNote={createUserNoteRecord}
          onUpdateNote={updateUserNoteRecord}
          onDeleteNote={deleteUserNoteRecord}
        />
      )}

      {/* Module-Access Morning Briefing Modal (All Working Staff) */}
      {firebaseUser && perms.isStaff && currentStaffDigestTarget && (
        <MorningBriefingModal
          open={morningBriefingOpen}
          onClose={() => setMorningBriefingOpen(false)}
          companyTitle={companyTitle}
          canViewAllStaff={perms.isAdminOrAbove}
          currentTarget={currentStaffDigestTarget}
          allStaffTargets={workingStaffTargets}
          data={morningDigestData}
          reviewedToday={morningBriefingReviewedToday}
          onToggleReviewedToday={handleToggleMorningBriefingReviewed}
          onNavigateToView={(view) => setActiveView(view)}
        />
      )}

      {/* Share Direct Sales Order Link Modal (Staff Only) */}
      {perms.isStaff && (
        <ShareOrderFormModal
          open={shareOrderLinkModal.open}
          onClose={() => setShareOrderLinkModal({ open: false })}
          parties={parties}
          initialPartyId={shareOrderLinkModal.partyId}
        />
      )}

      {/* Floating Bottom-Right Unified Message Hub (Internal Staff Only — External Portals Use Tawk.to) */}
      {firebaseUser && perms.isStaff && (
        <FloatingInboxHub
          open={inboxHubOpen}
          onOpenChange={(nextOpen) => {
            setInboxHubOpen(nextOpen);
            if (nextOpen) setClientChatOpen(false);
          }}
          profile={profile}
          userEmail={firebaseUser.email || profile.email}
          isAgentPortal={isAgentPortal}
          orders={orders}
          tickets={tickets}
          packingSlips={packingSlips}
          operationChats={operationChats}
          operationDirectory={operationDirectory}
          canUseOperationChat={true}
          mentionParticipants={mentionParticipants}
          canReplyOrders={true}
          canReplyTickets={effectiveAccess.perms.canReplyTickets}
          canReplyPackingSlips={true}
          canCreateTicket={
            effectiveAccess.perms.canReplyTickets &&
            !isVendorOnlyPortal &&
            parties.length > 0
          }
          onSendOrderMessage={async (order, text) => {
            await appendOrderMessageRecord(
              order,
              profile.displayName,
              profile.role,
              text
            );
          }}
          onSendTicketReply={async (ticket, text) => {
            await appendSupportTicketReply(
              ticket,
              profile.displayName,
              profile.role,
              text,
              []
            );
          }}
          onSendPackingSlipMessage={async (slip, text, taggedStakeholders) => {
            await appendPackingSlipMessageRecord(
              slip,
              profile.displayName,
              profile.role,
              text,
              taggedStakeholders
            );
          }}
          onCreateOperationChat={async (input) => {
            return createOperationChatRecord(
              input,
              profile.displayName,
              profile.role
            );
          }}
          onSendOperationChatMessage={async (thread, text) => {
            await appendOperationChatMessageRecord(
              thread,
              profile.displayName,
              profile.role,
              text
            );
          }}
          onToggleOperationChatStatus={async (thread, status) => {
            await updateOperationChatStatusRecord(thread.id, status);
          }}
          onOpenOrder={(orderId) => setSelectedOrderId(orderId)}
          onOpenTicket={(ticketId) => {
            setSelectedTicketId(ticketId);
            setActiveView('tickets');
          }}
          onOpenPackingSlip={(slipId) => {
            setInitialSlipIdFromUrl(slipId);
            setActiveView('packing');
          }}
          onOpenNewTicket={() => setNewTicketModal({ open: true })}
          onlineUsers={onlineUsers}
          typingByThread={typingByThread}
          readReceiptsByThread={readReceiptsByThread}
          onSendTyping={(threadKey, isTyping, allowedPortalGmails) =>
            sendTypingIndicator(threadKey, isTyping, allowedPortalGmails)
          }
          onMarkThreadRead={async (channel: InboxLiveChannel, entityId: string) => {
            const saved = await markInboxThreadRead(channel, entityId);
            if (saved) {
              setReadReceiptsByThread((prev) => {
                const list = prev[saved.threadKey] || [];
                const nextList = [
                  ...list.filter((r) => r.readerUid !== saved.readerUid),
                  saved,
                ];
                return { ...prev, [saved.threadKey]: nextList };
              });
            }
          }}
          externalOpenThreadKey={inboxExternalThreadKey}
          onExternalThreadHandled={() => setInboxExternalThreadKey(null)}
        />
      )}

      {/* Mandatory Compliance Reason Modal for High-Impact Actions */}
      <AuditReasonModal
        open={Boolean(auditPrompt)}
        title={auditPrompt?.title || ''}
        targetSummary={auditPrompt?.targetSummary || ''}
        actionLabel={auditPrompt?.actionLabel || 'Confirm'}
        tone={auditPrompt?.tone || 'danger'}
        presets={auditPrompt?.presets}
        onConfirm={async (reason) => {
          if (!auditPrompt) return;
          await auditPrompt.onConfirm(reason);
        }}
        onClose={() => {
          const resolveFn = auditPrompt?.resolve;
          setAuditPrompt(null);
          resolveFn?.();
        }}
      />

      {/* Explicit Confirmation Modal for Gmail Portal Invitations */}
      <EmailInvitationModal
        draft={pendingEmailInvite}
        onClose={() => setPendingEmailInvite(null)}
        onSent={({ draft, subject, messageId }) => {
          logAudit({
            module:
              draft.kind === 'agent'
                ? 'Agents & Portal'
                : draft.kind === 'staff'
                ? 'Access Rights'
                : 'Masters Hub',
            action: 'CREATE',
            entityType: 'Portal Invitation Email',
            entityId: messageId,
            entityRef: draft.recipientEmail,
            summary: `Sent Gmail portal invitation to ${draft.recipientName} (${draft.recipientEmail}) — ${subject}`,
          });
          pushToast(
            `Invitation email sent via Gmail to ${draft.recipientEmail}.`
          );
        }}
      />

      </div>

      {/* Unified Printer-Friendly Voucher Preview Studio & Multipurpose Print/Share/Download Engine */}
      <VoucherPreviewModal
        voucher={activeVoucher?.payload ?? null}
        initialAction={activeVoucher?.action ?? 'preview'}
        companyTitle={companyTitle}
        currency={currency}
        role={profile.role}
        packingQrMode={packingQrMode}
        hidePricesLocked={hidePricesLocked}
        onChangePackingCopyMode={(nextCopyMode) => {
          setActiveVoucher((prev) => {
            if (!prev || prev.payload.kind !== 'packing_slip') return prev;
            return {
              ...prev,
              action: 'preview',
              payload: {
                ...prev.payload,
                copyMode: nextCopyMode,
              },
            };
          });
        }}
        onOpenWhatsApp={(v) => {
          if (!assertVoucherPrintAllowed()) return;
          setWhatsappVoucher(v);
        }}
        onRemindInMyDay={handleRemindInMyDay}
        onNotify={(msg, tone) => pushToast(msg, tone)}
        onClose={() => setActiveVoucher(null)}
      />

      {/* Quick WhatsApp Cloud API Send Slide-Over Drawer (Commercial Vouchers) */}
      <WhatsAppSendDrawer
        voucher={whatsappVoucher}
        companyTitle={companyTitle}
        currency={currency}
        role={profile.role}
        hidePricesLocked={hidePricesLocked}
        parties={parties}
        vendors={vendors}
        onSent={({ voucher: sentVoucher, recipientName, recipientPhone, result }) => {
          const meta = getVoucherMeta(sentVoucher);
          const moduleName =
            sentVoucher.kind === 'packing_slip'
              ? ('Packing Slips' as const)
              : sentVoucher.kind === 'purchase_order'
              ? ('Purchases & Vendors' as const)
              : sentVoucher.kind === 'pricelist'
              ? ('Pricelists' as const)
              : ('Sales Orders' as const);
          const entityId =
            sentVoucher.kind === 'sales_order'
              ? sentVoucher.order.id
              : sentVoucher.kind === 'packing_slip'
              ? sentVoucher.slip.id
              : sentVoucher.kind === 'purchase_order'
              ? sentVoucher.po.id
              : sentVoucher.kind === 'pricelist'
              ? sentVoucher.pricelist.id
              : sentVoucher.kind === 'balance_statement'
              ? sentVoucher.payload.selectedParty?.id || 'consolidated'
              : meta.refNumber;
          logAudit({
            module: moduleName,
            action: 'EXPORT',
            entityType: meta.title,
            entityId,
            entityRef: meta.refNumber,
            summary: `Sent ${meta.title} ${meta.refNumber} via WhatsApp Cloud API to ${recipientName} (+${recipientPhone})${
              result.attachedPdf ? ' with PDF' : ''
            } [wamid: ${result.messageId}]`,
          });
        }}
        onNotify={(msg, tone) => pushToast(msg, tone)}
        onClose={() => setWhatsappVoucher(null)}
      />

      <BookmarkOrderModal
        isOpen={Boolean(bookmarkModalOrder)}
        order={bookmarkModalOrder}
        existingBookmark={
          bookmarkModalOrder
            ? orderBookmarks.find((b) => b.orderId === bookmarkModalOrder.id) ||
              null
            : null
        }
        tags={bookmarkTags}
        isStaff={isStaffRole(profile.role)}
        onClose={() => setBookmarkModalOrder(null)}
        onSave={async (orderId, input) => {
          await saveOrderBookmarkRecord(orderId, input);
          const tag = bookmarkTags.find((t) => t.id === input.tagId);
          pushToast(
            tag
              ? `Order bookmarked under "${tag.name}".`
              : 'Order bookmark saved.'
          );
        }}
        onRemove={async (orderId, bookmarkId) => {
          await removeOrderBookmarkRecord(orderId, bookmarkId);
          pushToast('Order bookmark removed.');
        }}
        onCreateTag={async (input) => {
          const created = await createBookmarkTagRecord(input);
          pushToast(`Created tag "${created.name}".`);
          return created;
        }}
      />

      <ScrapOrderModal
        open={Boolean(scrapModalOrder)}
        order={scrapModalOrder}
        currency={currency}
        onClose={() => setScrapModalOrder(null)}
        onConfirmScrap={async (order: SalesOrder, payload: ScrapOrderPayload) => {
          if (!perms.isAdminOrAbove) {
            throw new Error('Only Super Admin and Admin can scrap or cancel orders.');
          }
          const updated = await scrapOrCancelSalesOrder(order.id, payload);
          const deltaQty = payload.lineScraps.reduce(
            (s, item) => s + (Number(item.scrapQtyDelta) || 0),
            0
          );
          logAudit({
            module: 'Sales Orders',
            action: 'STATUS_CHANGE',
            entityType: 'Sales Order',
            entityId: order.id,
            entityRef: order.globalOrderNumber,
            summary:
              updated.status === 'Cancelled'
                ? `Cancelled Sales Order ${order.globalOrderNumber} (${order.partyName}) — Reason: ${payload.reason}`
                : `Scrapped ${deltaQty.toLocaleString('en-IN')} qty on ${order.globalOrderNumber} (${order.partyName}) — Reason: ${payload.reason}`,
            changes: [
              { field: 'Status', before: order.status, after: updated.status },
              {
                field: 'Total Scrapped Qty',
                before: String(order.totalScrappedQty || 0),
                after: String(updated.totalScrappedQty || 0),
              },
              {
                field: 'Net Order Total',
                before: formatMoney(order.totalAmount, currency),
                after: formatMoney(updated.totalAmount, currency),
              },
            ],
          });
          pushToast(
            updated.status === 'Cancelled'
              ? `Order ${order.globalOrderNumber} cancelled and logged in Scrapped Register.`
              : `Scrapped ${deltaQty.toLocaleString('en-IN')} qty on ${order.globalOrderNumber}.`
          );
        }}
      />

      <RestoreScrappedOrderModal
        open={Boolean(restoreModalOrder)}
        order={restoreModalOrder}
        currency={currency}
        onClose={() => setRestoreModalOrder(null)}
        onConfirmRestore={async (order: SalesOrder, payload: RestoreOrderPayload) => {
          if (!perms.isAdminOrAbove) {
            throw new Error('Only Super Admin and Admin can restore scrapped orders.');
          }
          const updated = await restoreScrappedSalesOrder(order.id, payload);
          const restoredQty = payload.lineRestores.reduce(
            (s, item) => s + (Number(item.restoreQtyDelta) || 0),
            0
          );
          logAudit({
            module: 'Sales Orders',
            action: 'STATUS_CHANGE',
            entityType: 'Sales Order',
            entityId: order.id,
            entityRef: order.globalOrderNumber,
            summary: `Restored ${
              restoredQty > 0 ? `${restoredQty.toLocaleString('en-IN')} qty on ` : ''
            }${order.globalOrderNumber} (${order.partyName}) → ${updated.status} — Reason: ${payload.reason}`,
            changes: [
              { field: 'Status', before: order.status, after: updated.status },
              {
                field: 'Total Scrapped Qty',
                before: String(order.totalScrappedQty || 0),
                after: String(updated.totalScrappedQty || 0),
              },
              {
                field: 'Net Order Total',
                before: formatMoney(order.totalAmount, currency),
                after: formatMoney(updated.totalAmount, currency),
              },
            ],
          });
          pushToast(
            `Restored ${order.globalOrderNumber} (${updated.status}).`
          );
        }}
      />
    </>
  );
}

export default function App() {
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const publicOrderLinkToken = searchParams?.get('order-link')?.trim() || '';
  const publicCatalogueToken = searchParams?.get('catalogue')?.trim() || '';

  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        {publicOrderLinkToken ? (
          <PublicPartyOrderFormView token={publicOrderLinkToken} />
        ) : publicCatalogueToken ? (
          <PublicItemCatalogueView token={publicCatalogueToken} />
        ) : (
          <WorkspaceApp />
        )}
      </ErrorBoundary>
    </MotionConfig>
  );
}
