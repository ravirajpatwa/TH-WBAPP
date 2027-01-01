import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  KeyRound,
  Mail,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  CatalogItem,
  CatalogItemInput,
  CreateMasterRecordInput,
  CurrencyCode,
  formatContactPhoneForRole,
  generateNextMasterCode,
  getDefaultPortalRoleForMasterCategory,
  getMasterStatusDotClass,
  getMasterStatusTextClass,
  getRolePermissions,
  getRoleTextClass,
  isValidEmailAddress,
  isValidGmailAddress,
  MASTER_CATEGORIES,
  MASTER_CATEGORY_META,
  MASTER_RECORD_STATUSES,
  MasterCategory,
  MasterRecord,
  MasterRecordStatus,
  Party,
  PartyAccountStatus,
  PartyFormPayload,
  Pricelist,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  SalesOrder,
  StaffRoleAssignment,
  UpsertStaffRoleInput,
  UserProfile,
  UserRole,
  WaitingItemGroup,
} from '../types';
import {
  BulkCatalogItemInput,
  BulkPartyInput,
} from '../services/firestoreService';
import { PartiesView } from './PartiesView';
import { ItemsView } from './ItemsView';
import { AccessRightsView } from './AccessRightsView';
import { UsernameInput } from './MentionComposer';

export type MasterSectionId =
  | 'ALL_DIRECTORY'
  | 'PARTIES'
  | 'ITEMS'
  | 'ACCESS_RIGHTS'
  | MasterCategory;

interface MastersViewProps {
  role: UserRole;
  currentUserEmail: string;
  currency: CurrencyCode;
  masterRecords: MasterRecord[];
  parties: Party[];
  items: CatalogItem[];
  orders: SalesOrder[];
  pricelists?: Pricelist[];
  waitingGroups: WaitingItemGroup[];
  staffRoles: StaffRoleAssignment[];
  workspaceUsers: UserProfile[];
  initialSection?: MasterSectionId;
  // Operational Master CRUD + Portal Provisioning
  onCreateMaster: (input: CreateMasterRecordInput) => Promise<void>;
  onUpdateMaster: (
    record: MasterRecord,
    input: CreateMasterRecordInput
  ) => Promise<void>;
  onChangeMasterStatus: (
    record: MasterRecord,
    status: MasterRecordStatus
  ) => Promise<void>;
  onToggleMasterPortal: (
    record: MasterRecord,
    enabled: boolean
  ) => Promise<void>;
  onDeleteMaster: (record: MasterRecord) => Promise<void>;
  onSendInvite?: (record: MasterRecord) => void;
  // Embedded PartiesView props
  masterTransports?: string[];
  onCreateParty: (input: PartyFormPayload) => Promise<void>;
  onUpdateParty: (party: Party, updates: PartyFormPayload) => Promise<void>;
  onCreateTransportInline?: (input: {
    name: string;
    city: string;
    phone: string;
  }) => Promise<string>;
  onChangePartyStatus: (
    party: Party,
    status: PartyAccountStatus
  ) => Promise<void>;
  onDeleteParty?: (party: Party) => Promise<void>;
  onBulkImportParties: (
    records: BulkPartyInput[]
  ) => Promise<{ created: number; updated: number }>;
  onFilterByParty: (partyId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenBalanceReport: (partyId?: string) => void;
  onOpenPricelists?: () => void;
  // Embedded ItemsView props
  onCreateItem: (input: CatalogItemInput) => Promise<void>;
  onUpdateItem: (itemId: string, input: CatalogItemInput) => Promise<void>;
  onUpdateItemStatus?: (
    item: CatalogItem,
    nextStatus: 'Active' | 'Booking on Hold' | 'Deactivated',
    reason: string
  ) => Promise<void>;
  onUpdateItemBadge?: (item: CatalogItem, nextBadge: string) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onBulkImportItems: (
    records: BulkCatalogItemInput[]
  ) => Promise<{ created: number; updated: number }>;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
  // Embedded AccessRightsView props
  onUpsertStaffRole: (input: UpsertStaffRoleInput) => Promise<void>;
  onToggleStaffActive: (
    assignment: StaffRoleAssignment,
    active: boolean
  ) => Promise<void>;
  onDeleteStaffRole: (assignment: StaffRoleAssignment) => Promise<void>;
  onSendStaffInvite?: (assignment: StaffRoleAssignment) => void;
  onNavigateToParties?: () => void;
}

export const MastersView: React.FC<MastersViewProps> = ({
  role,
  currentUserEmail,
  currency,
  masterRecords,
  parties,
  items,
  orders,
  pricelists = [],
  waitingGroups,
  staffRoles,
  workspaceUsers,
  initialSection,
  onCreateMaster,
  onUpdateMaster,
  onChangeMasterStatus,
  onToggleMasterPortal,
  onDeleteMaster,
  onSendInvite,
  masterTransports,
  onCreateParty,
  onUpdateParty,
  onCreateTransportInline,
  onChangePartyStatus,
  onDeleteParty,
  onBulkImportParties,
  onFilterByParty,
  onOpenPartyProfile,
  onOpenBalanceReport,
  onOpenPricelists,
  onCreateItem,
  onUpdateItem,
  onUpdateItemStatus,
  onUpdateItemBadge,
  onDeleteItem,
  onBulkImportItems,
  onOpenItemProfile,
  onUpsertStaffRole,
  onToggleStaffActive,
  onDeleteStaffRole,
  onSendStaffInvite,
  onNavigateToParties,
}) => {
  const perms = getRolePermissions(role);
  const [activeSection, setActiveSection] = useState<MasterSectionId>(
    initialSection || 'ALL_DIRECTORY'
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MasterRecordStatus>('ALL');
  const [portalFilter, setPortalFilter] = useState<'ALL' | 'ENABLED' | 'DISABLED'>('ALL');

  // Inline status dropdown & portal toggle busy state
  const [openStatusId, setOpenStatusId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [togglingPortalId, setTogglingPortalId] = useState<string | null>(null);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);

  // Single-row top directory menu dropdown state
  const [openDirGroup, setOpenDirGroup] = useState<
    'commercial' | 'workforce' | 'logistics' | null
  >(null);
  const dirNavRef = useRef<HTMLDivElement | null>(null);
  const dirCloseTimerRef = useRef<number | null>(null);

  const clearDirCloseTimer = () => {
    if (dirCloseTimerRef.current !== null) {
      window.clearTimeout(dirCloseTimerRef.current);
      dirCloseTimerRef.current = null;
    }
  };

  const scheduleDirClose = () => {
    clearDirCloseTimer();
    dirCloseTimerRef.current = window.setTimeout(() => {
      setOpenDirGroup(null);
    }, 140);
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dirNavRef.current && !dirNavRef.current.contains(e.target as Node)) {
        setOpenDirGroup(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenDirGroup(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      clearDirCloseTimer();
    };
  }, []);

  // Confirm delete state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MasterRecord | null>(null);
  const [category, setCategory] = useState<MasterCategory>('Supervisor');
  const [code, setCode] = useState('');
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');
  const [shiftOrRoute, setShiftOrRoute] = useState('');
  const [city, setCity] = useState('');
  const [gstOrIdNumber, setGstOrIdNumber] = useState('');
  const [status, setStatus] = useState<MasterRecordStatus>('Active');
  const [notes, setNotes] = useState('');
  // Portal Access fields inside Drawer
  const [portalEnabled, setPortalEnabled] = useState(false);
  const [portalEmail, setPortalEmail] = useState('');
  const [portalEmailTouched, setPortalEmailTouched] = useState(false);
  const [portalRole, setPortalRole] = useState<UserRole>('data_operator');
  const [linkedPartyId, setLinkedPartyId] = useState('');
  const [attendancePin, setAttendancePin] = useState('');
  const [clearAttendancePin, setClearAttendancePin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const portalSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    if (!openStatusId) return;
    function onOutside(e: MouseEvent) {
      if (
        statusMenuRef.current &&
        !statusMenuRef.current.contains(e.target as Node)
      ) {
        setOpenStatusId(null);
      }
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [openStatusId]);

  const categoryCounts = useMemo(() => {
    const map: Record<MasterCategory, number> = {
      Client: 0,
      Manager: 0,
      Supervisor: 0,
      Employee: 0,
      Staff: 0,
      Transport: 0,
      Warper: 0,
      'Loom Operator': 0,
      Carrier: 0,
      Other: 0,
    };
    for (const r of masterRecords) {
      map[r.category] = (map[r.category] || 0) + 1;
    }
    return map;
  }, [masterRecords]);

  const partyById = useMemo(() => {
    const map = new Map<string, Party>();
    parties.forEach((p) => map.set(p.id, p));
    return map;
  }, [parties]);

  const summary = useMemo(() => {
    const activeSystemStaff = staffRoles.filter((s) => s.active).length;
    const portalMastersCount = masterRecords.filter(
      (m) => m.portalEnabled && Boolean(m.portalEmail)
    ).length;
    const portalPartiesCount = parties.filter(
      (p) => p.portalEnabled && Boolean(p.portalGmail)
    ).length;
    const workforceTotal =
      categoryCounts.Manager +
      categoryCounts.Supervisor +
      categoryCounts.Warper +
      categoryCounts['Loom Operator'] +
      categoryCounts.Employee +
      categoryCounts.Staff;
    const logisticsTotal =
      categoryCounts.Transport + categoryCounts.Carrier + categoryCounts.Other;
    const totalAll =
      parties.length + items.length + activeSystemStaff + masterRecords.length;
    return {
      totalAll,
      workforceTotal,
      logisticsTotal,
      activeSystemStaff,
      portalMastersCount,
      portalPartiesCount,
    };
  }, [parties, items.length, staffRoles, masterRecords, categoryCounts]);

  const isDirectoryView =
    activeSection !== 'PARTIES' &&
    activeSection !== 'ITEMS' &&
    activeSection !== 'ACCESS_RIGHTS';

  const activeCategory: MasterCategory | null =
    isDirectoryView && activeSection !== 'ALL_DIRECTORY'
      ? (activeSection as MasterCategory)
      : null;

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return masterRecords.filter((rec) => {
      if (activeCategory && rec.category !== activeCategory) return false;
      if (statusFilter !== 'ALL' && rec.status !== statusFilter) return false;
      const hasPortal = Boolean(rec.portalEnabled && rec.portalEmail);
      if (portalFilter === 'ENABLED' && !hasPortal) return false;
      if (portalFilter === 'DISABLED' && hasPortal) return false;
      if (!q) return true;
      const hay = [
        rec.code,
        rec.category,
        rec.name,
        rec.username || '',
        rec.contactPerson,
        rec.category === 'Client'
          ? formatContactPhoneForRole(rec.phone, role)
          : rec.phone,
        rec.email,
        rec.portalEmail || '',
        rec.portalRole ? ROLE_LABELS[rec.portalRole] : '',
        rec.department,
        rec.designation,
        rec.shiftOrRoute,
        rec.city,
        rec.gstOrIdNumber,
        rec.notes,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [masterRecords, activeCategory, statusFilter, portalFilter, search, role]);

  function openNewDrawer(defaultCat?: MasterCategory) {
    const chosenCat = defaultCat || activeCategory || 'Supervisor';
    setEditingRecord(null);
    setCategory(chosenCat);
    setCode(generateNextMasterCode(chosenCat, masterRecords));
    setCodeManuallyEdited(false);
    setName('');
    setUsername('');
    setContactPerson('');
    setPhone('');
    setEmail('');
    setDepartment('');
    setDesignation('');
    setShiftOrRoute('');
    setCity('');
    setGstOrIdNumber('');
    setStatus('Active');
    setNotes('');
    setPortalEnabled(false);
    setPortalEmail('');
    setPortalEmailTouched(false);
    setPortalRole(
      getDefaultPortalRoleForMasterCategory(chosenCat, perms.isSuperAdmin)
    );
    setLinkedPartyId('');
    setAttendancePin('');
    setClearAttendancePin(false);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(rec: MasterRecord, focusPortal = false) {
    setEditingRecord(rec);
    setCategory(rec.category);
    setCode(rec.code || '');
    setCodeManuallyEdited(true);
    setName(rec.name);
    setUsername(rec.username || '');
    setContactPerson(rec.contactPerson || '');
    setPhone(
      rec.category === 'Client' && !perms.canViewFullContactPhones
        ? formatContactPhoneForRole(rec.phone, role)
        : rec.phone || ''
    );
    setEmail(rec.email || '');
    setDepartment(rec.department || '');
    setDesignation(rec.designation || '');
    setShiftOrRoute(rec.shiftOrRoute || '');
    setCity(rec.city || '');
    setGstOrIdNumber(rec.gstOrIdNumber || '');
    setStatus(rec.status || 'Active');
    setNotes(rec.notes || '');
    setPortalEnabled(focusPortal ? true : Boolean(rec.portalEnabled));
    setPortalEmail(rec.portalEmail || rec.email || '');
    setPortalEmailTouched(Boolean(rec.portalEmail));
    const resolvedRole =
      rec.portalRole ||
      getDefaultPortalRoleForMasterCategory(rec.category, perms.isSuperAdmin);
    setPortalRole(
      !perms.isSuperAdmin &&
        (resolvedRole === 'admin' || resolvedRole === 'super_admin')
        ? 'data_operator'
        : resolvedRole
    );
    setLinkedPartyId(rec.linkedPartyId || '');
    setAttendancePin('');
    setClearAttendancePin(false);
    setFormError(null);
    setDrawerOpen(true);

    if (focusPortal) {
      setTimeout(() => {
        portalSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 60);
    }
  }

  function handleCategoryChangeInDrawer(nextCat: MasterCategory) {
    setCategory(nextCat);
    if (!editingRecord) {
      if (!codeManuallyEdited) {
        setCode(generateNextMasterCode(nextCat, masterRecords));
      }
      setPortalRole(
        getDefaultPortalRoleForMasterCategory(nextCat, perms.isSuperAdmin)
      );
    }
  }

  async function handleSaveMaster(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Please enter a name.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail && !isValidEmailAddress(cleanEmail)) {
      setFormError('Please enter a valid email address or leave email blank.');
      return;
    }

    const cleanPortalEmail = (portalEmail.trim() || cleanEmail).toLowerCase();
    if (portalEnabled) {
      if (!cleanPortalEmail || !isValidEmailAddress(cleanPortalEmail)) {
        setFormError(
          'Enter a valid Google / Gmail email address to enable Portal Access.'
        );
        return;
      }
      if (portalRole === 'client' && !isValidGmailAddress(cleanPortalEmail)) {
        setFormError(
          'Client Portal access requires a valid @gmail.com email address.'
        );
        return;
      }
      if (
        !perms.isSuperAdmin &&
        (portalRole === 'admin' || portalRole === 'super_admin')
      ) {
        setFormError(
          'Only a Super Admin can grant Admin or Super Admin portal access.'
        );
        return;
      }
    }

    setSaving(true);
    setFormError(null);
    const payload: CreateMasterRecordInput = {
      category,
      code:
        code.trim().toUpperCase() ||
        generateNextMasterCode(category, masterRecords),
      name: name.trim(),
      username: username.trim(),
      contactPerson: contactPerson.trim(),
      phone:
        editingRecord &&
        editingRecord.category === 'Client' &&
        !perms.canViewFullContactPhones
          ? editingRecord.phone || ''
          : phone.trim(),
      email: cleanEmail || cleanPortalEmail,
      department: department.trim(),
      designation: designation.trim(),
      shiftOrRoute: shiftOrRoute.trim(),
      city: city.trim(),
      gstOrIdNumber: gstOrIdNumber.trim().toUpperCase(),
      status,
      notes: notes.trim(),
      portalEnabled,
      portalEmail: cleanPortalEmail,
      portalRole,
      linkedPartyId: portalRole === 'client' ? linkedPartyId : '',
      ...(attendancePin.trim() ? { attendancePin: attendancePin.trim() } : {}),
      ...(clearAttendancePin ? { clearAttendancePin: true } : {}),
    };

    try {
      if (editingRecord) {
        await onUpdateMaster(editingRecord, payload);
      } else {
        await onCreateMaster(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save master entry.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickStatusSelect(
    rec: MasterRecord,
    nextStatus: MasterRecordStatus
  ) {
    setOpenStatusId(null);
    if (rec.status === nextStatus) return;
    setUpdatingStatusId(rec.id);
    try {
      await onChangeMasterStatus(rec, nextStatus);
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleQuickPortalToggle(rec: MasterRecord) {
    const candidateEmail = (rec.portalEmail || rec.email || '').trim().toLowerCase();
    // If enabling without an email or needing client party selection, open drawer to Portal section
    if (!rec.portalEnabled && !isValidEmailAddress(candidateEmail)) {
      openEditDrawer(rec, true);
      return;
    }
    const targetRole =
      rec.portalRole ||
      getDefaultPortalRoleForMasterCategory(rec.category, perms.isSuperAdmin);
    if (
      !rec.portalEnabled &&
      targetRole === 'client' &&
      !isValidGmailAddress(candidateEmail)
    ) {
      openEditDrawer(rec, true);
      return;
    }
    if (
      !perms.isSuperAdmin &&
      (targetRole === 'admin' || targetRole === 'super_admin')
    ) {
      openEditDrawer(rec, true);
      return;
    }

    setTogglingPortalId(rec.id);
    try {
      await onToggleMasterPortal(rec, !rec.portalEnabled);
    } finally {
      setTogglingPortalId(null);
    }
  }

  function handleExportDirectoryCsv() {
    const headers = [
      'Code',
      'Category',
      'Name',
      'Contact / Firm',
      'Phone',
      'Email',
      'Department / Shed / Hub',
      'Designation / Loom / Vehicle',
      'Shift / Route',
      'City',
      'GSTIN / ID No.',
      'Portal Enabled',
      'Portal Role',
      'Portal Login Email',
      'Status',
      'Notes',
    ];
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const rows = filteredRecords.map((r) =>
      [
        esc(r.code),
        esc(r.category),
        esc(r.name),
        esc(r.contactPerson),
        esc(
          r.category === 'Client'
            ? formatContactPhoneForRole(r.phone, role)
            : r.phone
        ),
        esc(r.email),
        esc(r.department),
        esc(r.designation),
        esc(r.shiftOrRoute),
        esc(r.city),
        esc(r.gstOrIdNumber),
        esc(r.portalEnabled ? 'Enabled' : 'Disabled'),
        esc(r.portalRole ? ROLE_LABELS[r.portalRole] : ''),
        esc(r.portalEmail || ''),
        esc(r.status),
        esc(r.notes),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const label = activeCategory
      ? activeCategory.replace(/[^a-z0-9]+/gi, '_')
      : 'All_Masters';
    a.download = `Masters_${label}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const formMeta = MASTER_CATEGORY_META[category];
  const activeMeta = activeCategory ? MASTER_CATEGORY_META[activeCategory] : null;

  const coreSections: Array<{
    id: MasterSectionId;
    label: string;
    count: number;
  }> = [
    { id: 'PARTIES', label: 'Parties & Client Portal', count: parties.length },
    { id: 'ITEMS', label: 'Items Catalog', count: items.length },
    ...(perms.canViewAccessRights
      ? [
          {
            id: 'ACCESS_RIGHTS' as MasterSectionId,
            label: 'Access Rights',
            count: summary.activeSystemStaff,
          },
        ]
      : []),
  ];

  const workforceCategories: MasterCategory[] = [
    'Manager',
    'Supervisor',
    'Staff',
    'Employee',
    'Warper',
    'Loom Operator',
  ];

  const logisticsCategories: MasterCategory[] = [
    'Client',
    'Transport',
    'Carrier',
    'Other',
  ];

  return (
    <div className="space-y-5">
      {/* Unified Single-Elevation 4-Column Masters Overview Strip */}
      <div className="arcline-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E0EE]">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#5C6B8A]">
            Total Master Records
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#14204A] font-mono tabular-nums tracking-tight">
            {summary.totalAll}
          </div>
          <div className="mt-0.5 text-xs text-[#5C6B8A]">
            Centralized mill &amp; trade data
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#5C6B8A]">
            Commercial Masters
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#C8102E] font-mono tabular-nums tracking-tight">
            {parties.length + items.length + categoryCounts.Client}
          </div>
          <div className="mt-0.5 text-xs text-[#5C6B8A]">
            {parties.length} Parties · {items.length} Items · {categoryCounts.Client} Clients
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#5C6B8A]">
            Mill &amp; Office Workforce
          </div>
          <div className="mt-1 text-2xl font-semibold text-[#14204A] font-mono tabular-nums tracking-tight">
            {summary.workforceTotal}
          </div>
          <div className="mt-0.5 text-xs text-[#5C6B8A]">
            {categoryCounts.Manager} Mgr · {categoryCounts.Supervisor} Sup ·{' '}
            {categoryCounts.Staff + categoryCounts.Employee} Staff/Emp ·{' '}
            {categoryCounts.Warper + categoryCounts['Loom Operator']} Loom/Wrp
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs font-medium text-[#5C6B8A]">
            Portal Logins Provisioned
          </div>
          <div className="mt-1 text-2xl font-semibold text-emerald-700 font-mono tabular-nums tracking-tight">
            {summary.portalMastersCount +
              summary.portalPartiesCount +
              summary.activeSystemStaff}
          </div>
          <div className="mt-0.5 text-xs text-[#5C6B8A]">
            {summary.portalMastersCount} Masters · {summary.activeSystemStaff} Staff Roles ·{' '}
            {summary.portalPartiesCount} Parties
          </div>
        </div>
      </div>

      {/* Single-Row Light Neutral Top Directory Menu Bar with Dropdowns */}
      {(() => {
        const activeCore = coreSections.find((s) => s.id === activeSection);
        const activeWorkforce = workforceCategories.find((c) => c === activeSection);
        const activeLogistics = logisticsCategories.find((c) => c === activeSection);
        const workforceTotal = workforceCategories.reduce(
          (sum, c) => sum + (categoryCounts[c] || 0),
          0
        );
        const logisticsTotal = logisticsCategories.reduce(
          (sum, c) => sum + (categoryCounts[c] || 0),
          0
        );
        const activeLabel =
          activeSection === 'ALL_DIRECTORY'
            ? 'All Floor & Logistics'
            : activeCore
            ? activeCore.label
            : MASTER_CATEGORY_META[activeSection as MasterCategory]?.plural ||
              String(activeSection);

        return (
          <div
            ref={dirNavRef}
            className="bg-[#F7F8FA] border-y border-[#141923]/10 flex flex-wrap items-center justify-between gap-2 px-1"
          >
            <nav
              aria-label="Master directories"
              className="flex flex-wrap items-center gap-1"
            >
              {/* Direct All Floor & Logistics tab */}
              <button
                type="button"
                onClick={() => {
                  setActiveSection('ALL_DIRECTORY');
                  setSearch('');
                  setOpenDirGroup(null);
                }}
                aria-current={activeSection === 'ALL_DIRECTORY' ? 'page' : undefined}
                className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
                  activeSection === 'ALL_DIRECTORY'
                    ? 'font-semibold text-[#141923]'
                    : 'font-medium text-[#596273] hover:text-[#141923]'
                }`}
              >
                <span>All Directory</span>
                <span className="font-mono tabular-nums text-[11px] text-[#596273]">
                  {masterRecords.length}
                </span>
                {activeSection === 'ALL_DIRECTORY' && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                  />
                )}
              </button>

              {/* Dropdown 1: Commercial & Access */}
              <div
                className="relative shrink-0"
                onMouseEnter={() => {
                  clearDirCloseTimer();
                  setOpenDirGroup('commercial');
                }}
                onMouseLeave={scheduleDirClose}
              >
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openDirGroup === 'commercial'}
                  onClick={() => {
                    clearDirCloseTimer();
                    setOpenDirGroup((prev) =>
                      prev === 'commercial' ? null : 'commercial'
                    );
                  }}
                  className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
                    activeCore || openDirGroup === 'commercial'
                      ? 'font-semibold text-[#141923]'
                      : 'font-medium text-[#596273] hover:text-[#141923]'
                  }`}
                >
                  <span>
                    {activeCore ? activeCore.label : 'Commercial & Access'}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#596273] transition-transform duration-150 ${
                      openDirGroup === 'commercial' ? 'rotate-180 text-[#141923]' : ''
                    }`}
                    aria-hidden="true"
                  />
                  {activeCore && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                    />
                  )}
                </button>

                {openDirGroup === 'commercial' && (
                  <div
                    role="menu"
                    onMouseEnter={clearDirCloseTimer}
                    onMouseLeave={scheduleDirClose}
                    className="absolute left-0 top-[calc(100%-2px)] z-40 min-w-[230px] bg-white border border-[#141923]/12 rounded-[8px] shadow-[0_14px_34px_-12px_rgba(20,25,35,0.16)] py-1.5"
                  >
                    {coreSections.map((sec) => {
                      const active = activeSection === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActiveSection(sec.id);
                            setOpenDirGroup(null);
                          }}
                          className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-[13px] whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-[#F7F8FA] text-[#141923] font-semibold'
                              : 'text-[#141923] font-medium hover:bg-[#F7F8FA]'
                          }`}
                        >
                          <span className="truncate">{sec.label}</span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-[12px] ${
                                active
                                  ? 'text-[#B81D38] font-semibold'
                                  : 'text-[#596273]'
                              }`}
                            >
                              {sec.count}
                            </span>
                            {active && (
                              <Check
                                className="w-3.5 h-3.5 text-[#B81D38]"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Dropdown 2: Workforce & Mill Floor */}
              <div
                className="relative shrink-0"
                onMouseEnter={() => {
                  clearDirCloseTimer();
                  setOpenDirGroup('workforce');
                }}
                onMouseLeave={scheduleDirClose}
              >
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openDirGroup === 'workforce'}
                  onClick={() => {
                    clearDirCloseTimer();
                    setOpenDirGroup((prev) =>
                      prev === 'workforce' ? null : 'workforce'
                    );
                  }}
                  className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
                    activeWorkforce || openDirGroup === 'workforce'
                      ? 'font-semibold text-[#141923]'
                      : 'font-medium text-[#596273] hover:text-[#141923]'
                  }`}
                >
                  <span>
                    {activeWorkforce
                      ? MASTER_CATEGORY_META[activeWorkforce].plural
                      : 'Workforce & Mill Floor'}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-[#596273]">
                    {workforceTotal}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#596273] transition-transform duration-150 ${
                      openDirGroup === 'workforce' ? 'rotate-180 text-[#141923]' : ''
                    }`}
                    aria-hidden="true"
                  />
                  {activeWorkforce && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                    />
                  )}
                </button>

                {openDirGroup === 'workforce' && (
                  <div
                    role="menu"
                    onMouseEnter={clearDirCloseTimer}
                    onMouseLeave={scheduleDirClose}
                    className="absolute left-0 top-[calc(100%-2px)] z-40 min-w-[230px] bg-white border border-[#141923]/12 rounded-[8px] shadow-[0_14px_34px_-12px_rgba(20,25,35,0.16)] py-1.5"
                  >
                    {workforceCategories.map((cat) => {
                      const active = activeSection === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActiveSection(cat);
                            setSearch('');
                            setOpenDirGroup(null);
                          }}
                          className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-[13px] whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-[#F7F8FA] text-[#141923] font-semibold'
                              : 'text-[#141923] font-medium hover:bg-[#F7F8FA]'
                          }`}
                        >
                          <span className="truncate">
                            {MASTER_CATEGORY_META[cat].plural}
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-[12px] ${
                                active
                                  ? 'text-[#B81D38] font-semibold'
                                  : 'text-[#596273]'
                              }`}
                            >
                              {categoryCounts[cat]}
                            </span>
                            {active && (
                              <Check
                                className="w-3.5 h-3.5 text-[#B81D38]"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Dropdown 3: Logistics & Contacts */}
              <div
                className="relative shrink-0"
                onMouseEnter={() => {
                  clearDirCloseTimer();
                  setOpenDirGroup('logistics');
                }}
                onMouseLeave={scheduleDirClose}
              >
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openDirGroup === 'logistics'}
                  onClick={() => {
                    clearDirCloseTimer();
                    setOpenDirGroup((prev) =>
                      prev === 'logistics' ? null : 'logistics'
                    );
                  }}
                  className={`relative h-11 px-3 inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-opacity duration-150 ${
                    activeLogistics || openDirGroup === 'logistics'
                      ? 'font-semibold text-[#141923]'
                      : 'font-medium text-[#596273] hover:text-[#141923]'
                  }`}
                >
                  <span>
                    {activeLogistics
                      ? MASTER_CATEGORY_META[activeLogistics].plural
                      : 'Logistics & Contacts'}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-[#596273]">
                    {logisticsTotal}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#596273] transition-transform duration-150 ${
                      openDirGroup === 'logistics' ? 'rotate-180 text-[#141923]' : ''
                    }`}
                    aria-hidden="true"
                  />
                  {activeLogistics && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                    />
                  )}
                </button>

                {openDirGroup === 'logistics' && (
                  <div
                    role="menu"
                    onMouseEnter={clearDirCloseTimer}
                    onMouseLeave={scheduleDirClose}
                    className="absolute right-0 sm:left-0 top-[calc(100%-2px)] z-40 min-w-[230px] bg-white border border-[#141923]/12 rounded-[8px] shadow-[0_14px_34px_-12px_rgba(20,25,35,0.16)] py-1.5"
                  >
                    {logisticsCategories.map((cat) => {
                      const active = activeSection === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActiveSection(cat);
                            setSearch('');
                            setOpenDirGroup(null);
                          }}
                          className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-[13px] whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-[#F7F8FA] text-[#141923] font-semibold'
                              : 'text-[#141923] font-medium hover:bg-[#F7F8FA]'
                          }`}
                        >
                          <span className="truncate">
                            {MASTER_CATEGORY_META[cat].plural}
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-[12px] ${
                                active
                                  ? 'text-[#B81D38] font-semibold'
                                  : 'text-[#596273]'
                              }`}
                            >
                              {categoryCounts[cat]}
                            </span>
                            {active && (
                              <Check
                                className="w-3.5 h-3.5 text-[#B81D38]"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </nav>

            <span className="hidden md:inline text-[12px] text-[#596273] pr-2 whitespace-nowrap">
              Viewing <strong className="font-semibold text-[#141923]">{activeLabel}</strong>
            </span>
          </div>
        );
      })()}

      {/* Full-Width Active Master Workspace */}
      <div className="w-full">
        <div className="flex-1 min-w-0 w-full space-y-4">
          {activeSection === 'PARTIES' && (
            <PartiesView
              role={role}
              currency={currency}
              parties={parties}
              orders={orders}
              pricelists={pricelists}
              masterTransports={
                masterTransports ||
                masterRecords
                  .filter((r) => r.category === 'Transport' && r.status === 'Active')
                  .map((r) => r.name)
              }
              onCreateParty={onCreateParty}
              onUpdateParty={onUpdateParty}
              onCreateTransportInline={onCreateTransportInline}
              onChangePartyStatus={onChangePartyStatus}
              onDeleteParty={onDeleteParty}
              onBulkImportParties={onBulkImportParties}
              onFilterByParty={onFilterByParty}
              onOpenPartyProfile={onOpenPartyProfile}
              onOpenBalanceReport={onOpenBalanceReport}
              onOpenPricelists={onOpenPricelists}
            />
          )}

          {activeSection === 'ITEMS' && (
            <ItemsView
              role={role}
              currency={currency}
              items={items}
              waitingGroups={waitingGroups}
              onCreateItem={onCreateItem}
              onUpdateItem={onUpdateItem}
              onUpdateItemStatus={onUpdateItemStatus}
              onUpdateItemBadge={onUpdateItemBadge}
              onDeleteItem={onDeleteItem}
              onBulkImportItems={onBulkImportItems}
              onOpenItemProfile={onOpenItemProfile}
            />
          )}

          {activeSection === 'ACCESS_RIGHTS' && perms.canViewAccessRights && (
            <AccessRightsView
              currentUserRole={role}
              currentUserEmail={currentUserEmail}
              staffRoles={staffRoles}
              workspaceUsers={workspaceUsers}
              parties={parties}
              onUpsertStaffRole={onUpsertStaffRole}
              onToggleStaffActive={onToggleStaffActive}
              onDeleteStaffRole={onDeleteStaffRole}
              onSendStaffInvite={onSendStaffInvite}
              onNavigateToParties={() => {
                setActiveSection('PARTIES');
                onNavigateToParties?.();
              }}
            />
          )}

          {isDirectoryView && (
            <>
              {/* Directory Header & Toolbar */}
              <div className="flex flex-col gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#14204A]">
                    {activeMeta
                      ? `${activeMeta.plural} Master`
                      : 'All Operational & Personnel Masters'}
                  </h2>
                  <p className="text-xs text-[#5C6B8A] mt-0.5">
                    {activeMeta
                      ? activeMeta.description
                      : 'Manage Managers, Supervisors, Staff, Employees, Warpers, Loom Operators, Clients, Transports, and Carriers in one register — with integrated Google Portal Access for every Master category.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                    <div className="relative flex-1 min-w-[200px] max-w-sm">
                      <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={`Search ${
                          activeMeta ? activeMeta.plural.toLowerCase() : 'all masters'
                        } by code, name, phone, portal email...`}
                        className="arcline-input w-full pl-8 pr-3 py-1.5 text-xs"
                      />
                    </div>

                    <select
                      value={statusFilter}
                      onChange={(e) =>
                        setStatusFilter(
                          e.target.value as 'ALL' | MasterRecordStatus
                        )
                      }
                      aria-label="Filter masters by status"
                      className="arcline-input px-2.5 py-1.5 text-xs bg-white text-[#2D3B63]"
                    >
                      <option value="ALL">All Statuses</option>
                      {MASTER_RECORD_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <select
                      value={portalFilter}
                      onChange={(e) =>
                        setPortalFilter(
                          e.target.value as 'ALL' | 'ENABLED' | 'DISABLED'
                        )
                      }
                      aria-label="Filter masters by portal access"
                      className="arcline-input px-2.5 py-1.5 text-xs bg-white text-[#2D3B63]"
                    >
                      <option value="ALL">All Portal States</option>
                      <option value="ENABLED">Portal Enabled</option>
                      <option value="DISABLED">No Portal</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {filteredRecords.length > 0 && (
                      <button
                        type="button"
                        onClick={handleExportDirectoryCsv}
                        className="btn-secondary px-3 py-1.5 text-xs shrink-0"
                      >
                        <Download className="w-3.5 h-3.5 text-[#5C6B8A]" />
                        Export CSV
                      </button>
                    )}

                    {perms.canManageMasters ? (
                      <button
                        type="button"
                        onClick={() => openNewDrawer(activeCategory || undefined)}
                        className="btn-primary px-3.5 py-1.5 text-xs shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add {activeMeta ? activeMeta.singular : 'Master Entry'}
                      </button>
                    ) : (
                      <span className="text-xs text-[#5C6B8A]">
                        Read-only directory
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Operational Master Records Table */}
              <div className="arcline-surface overflow-visible">
                {filteredRecords.length === 0 ? (
                  <div className="py-14 px-6 text-center space-y-2.5">
                    <div className="text-sm font-semibold text-[#14204A]">
                      {masterRecords.length === 0 ||
                      (activeCategory && categoryCounts[activeCategory] === 0)
                        ? `No ${
                            activeMeta
                              ? activeMeta.plural.toLowerCase()
                              : 'master records'
                          } added yet`
                        : 'No matching master entries found'}
                    </div>
                    <p className="text-xs text-[#5C6B8A] max-w-md mx-auto leading-relaxed">
                      {activeMeta
                        ? activeMeta.description
                        : 'Add Supervisors, Warpers, Loom Operators, Employees, Staff, Transports, Carriers, or Client contacts to keep all master data organized.'}
                    </p>
                    {perms.canManageMasters && (
                      <button
                        type="button"
                        onClick={() => openNewDrawer(activeCategory || undefined)}
                        className="btn-primary px-4 py-2 text-xs mt-2"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add First {activeMeta ? activeMeta.singular : 'Master Entry'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto overflow-y-visible">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] font-medium text-[#5C6B8A]">
                          <th className="py-3 px-4 whitespace-nowrap">Code</th>
                          {!activeCategory && (
                            <th className="py-3 px-3 whitespace-nowrap">
                              Category
                            </th>
                          )}
                          <th className="py-3 px-3">
                            {activeMeta ? activeMeta.nameLabel : 'Name & Contact'}
                          </th>
                          <th className="py-3 px-3">
                            {activeMeta
                              ? `${activeMeta.departmentLabel} / ${activeMeta.designationLabel}`
                              : 'Dept / Assignment'}
                          </th>
                          <th className="py-3 px-3">
                            {activeMeta
                              ? `${activeMeta.shiftOrRouteLabel} & City`
                              : 'Shift / Route & City'}
                          </th>
                          <th className="py-3 px-3 whitespace-nowrap">
                            Phone &amp; ID
                          </th>
                          <th className="py-3 px-3 whitespace-nowrap">
                            Portal Access
                          </th>
                          <th className="py-3 px-3 whitespace-nowrap">Status</th>
                          {perms.canManageMasters && (
                            <th className="py-3 px-4 text-right whitespace-nowrap">
                              Actions
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F3F7]">
                        {filteredRecords.map((rec) => {
                          const isMenuOpen = openStatusId === rec.id;
                          const isUpdating = updatingStatusId === rec.id;
                          const isPortalBusy = togglingPortalId === rec.id;
                          const hasPortalLive = Boolean(
                            rec.portalEnabled && rec.portalEmail
                          );
                          const portalPausedByStatus =
                            hasPortalLive && rec.status !== 'Active';
                          const effectivePortalRole: UserRole =
                            rec.portalRole ||
                            getDefaultPortalRoleForMasterCategory(
                              rec.category,
                              perms.isSuperAdmin
                            );
                          const linkedParty = rec.linkedPartyId
                            ? partyById.get(rec.linkedPartyId)
                            : undefined;
                          return (
                            <tr
                              key={rec.id}
                              className="hover:bg-[#F6F9FE] transition-colors align-top"
                            >
                              <td className="py-3 px-4 font-mono font-semibold text-[#C8102E] whitespace-nowrap">
                                {rec.code || '—'}
                              </td>
                              {!activeCategory && (
                                <td className="py-3 px-3 font-medium text-[#2D3B63] whitespace-nowrap">
                                  {rec.category}
                                </td>
                              )}
                              <td className="py-3 px-3">
                                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                  <span className="font-medium text-[#14204A]">
                                    {rec.name}
                                  </span>
                                  {rec.username && (
                                    <span className="font-mono text-[11px] font-medium text-[#A51931]">
                                      @{rec.username}
                                    </span>
                                  )}
                                </div>
                                {(rec.contactPerson || rec.email) && (
                                  <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                    {[rec.contactPerson, rec.email]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                <div className="text-[#14204A]">
                                  {rec.department || '—'}
                                </div>
                                {rec.designation && (
                                  <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                    {rec.designation}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                <div className="text-[#2D3B63]">
                                  {rec.shiftOrRoute || '—'}
                                </div>
                                {rec.city && (
                                  <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                    {rec.city}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums">
                                <div className="text-[#14204A]">
                                  {(rec.category === 'Client'
                                    ? formatContactPhoneForRole(rec.phone, role)
                                    : rec.phone) || '—'}
                                </div>
                                {rec.gstOrIdNumber && (
                                  <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                                    {rec.gstOrIdNumber}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                {hasPortalLive ? (
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <ShieldCheck
                                        className={`w-3.5 h-3.5 shrink-0 ${
                                          portalPausedByStatus
                                            ? 'text-amber-600'
                                            : 'text-emerald-600'
                                        }`}
                                      />
                                      <span
                                        className={`font-medium ${
                                          portalPausedByStatus
                                            ? 'text-amber-700'
                                            : getRoleTextClass(effectivePortalRole)
                                        }`}
                                      >
                                        {portalPausedByStatus
                                          ? `Paused (${rec.status})`
                                          : ROLE_LABELS[effectivePortalRole]}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono text-[#44537A] truncate max-w-[190px]">
                                      {rec.portalEmail}
                                    </div>
                                    {linkedParty && (
                                      <div className="text-[11px] text-[#5C6B8A] truncate max-w-[190px]">
                                        Party: {linkedParty.name}
                                      </div>
                                    )}
                                    {perms.canManageMasters && (
                                      <div className="flex items-center gap-2 pt-0.5 text-[11px]">
                                        <button
                                          type="button"
                                          disabled={isPortalBusy}
                                          onClick={() => openEditDrawer(rec, true)}
                                          className="text-[#C8102E] hover:underline font-medium cursor-pointer"
                                        >
                                          Configure
                                        </button>
                                        <span aria-hidden="true" className="text-[#C6D2E6]">
                                          ·
                                        </span>
                                        <button
                                          type="button"
                                          disabled={isPortalBusy}
                                          onClick={() => handleQuickPortalToggle(rec)}
                                          className="text-[#5C6B8A] hover:text-rose-700 hover:underline cursor-pointer"
                                        >
                                          {isPortalBusy ? 'Saving...' : 'Disable'}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="text-[#8792A4]">Not enabled</div>
                                    {perms.canManageMasters && (
                                      <button
                                        type="button"
                                        disabled={isPortalBusy}
                                        onClick={() => handleQuickPortalToggle(rec)}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C8102E] hover:text-[#174FB3] hover:underline cursor-pointer"
                                      >
                                        <KeyRound className="w-3 h-3" />
                                        {isPortalBusy ? 'Enabling...' : 'Enable Portal'}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                {perms.canManageMasters ? (
                                  <div
                                    className="relative inline-block"
                                    ref={isMenuOpen ? statusMenuRef : undefined}
                                  >
                                    <button
                                      type="button"
                                      disabled={isUpdating}
                                      onClick={() =>
                                        setOpenStatusId(
                                          isMenuOpen ? null : rec.id
                                        )
                                      }
                                      aria-haspopup="menu"
                                      aria-expanded={isMenuOpen}
                                      className="btn-secondary px-2.5 py-1 text-xs min-w-[104px] justify-between"
                                    >
                                      <span className="inline-flex items-center gap-1.5">
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${getMasterStatusDotClass(
                                            rec.status
                                          )}`}
                                        />
                                        <span
                                          className={`font-medium ${getMasterStatusTextClass(
                                            rec.status
                                          )}`}
                                        >
                                          {isUpdating ? 'Saving...' : rec.status}
                                        </span>
                                      </span>
                                      <ChevronDown className="w-3.5 h-3.5 text-[#5C6B8A]" />
                                    </button>
                                    {isMenuOpen && (
                                      <div
                                        role="menu"
                                        className="absolute right-0 sm:left-0 mt-1.5 w-36 bg-white border border-[#D8E0EE] rounded-lg shadow-lg py-1 z-30"
                                      >
                                        {MASTER_RECORD_STATUSES.map((opt) => {
                                          const selected = opt === rec.status;
                                          return (
                                            <button
                                              key={opt}
                                              type="button"
                                              role="menuitem"
                                              onClick={() =>
                                                handleQuickStatusSelect(rec, opt)
                                              }
                                              className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-[#F6F9FE] transition-colors ${
                                                selected
                                                  ? 'bg-[#F7F9FC] font-medium'
                                                  : ''
                                              }`}
                                            >
                                              <span className="inline-flex items-center gap-2">
                                                <span
                                                  className={`w-1.5 h-1.5 rounded-full ${getMasterStatusDotClass(
                                                    opt
                                                  )}`}
                                                />
                                                <span
                                                  className={getMasterStatusTextClass(
                                                    opt
                                                  )}
                                                >
                                                  {opt}
                                                </span>
                                              </span>
                                              {selected && (
                                                <Check className="w-3.5 h-3.5 text-[#C8102E]" />
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span
                                    className={`font-medium ${getMasterStatusTextClass(
                                      rec.status
                                    )}`}
                                  >
                                    {rec.status}
                                  </span>
                                )}
                              </td>
                              {perms.canManageMasters && (
                                <td className="py-3 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    {onSendInvite &&
                                      rec.category !== 'Client' &&
                                      isValidEmailAddress(rec.portalEmail || rec.email || '') && (
                                        <button
                                          type="button"
                                          onClick={() => onSendInvite(rec)}
                                          title={`Send invitation email to ${rec.portalEmail || rec.email}`}
                                          className="btn-secondary px-2.5 py-1 text-xs"
                                        >
                                          <Mail className="w-3 h-3 text-[#C8102E]" />
                                          Invite
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      onClick={() => openEditDrawer(rec)}
                                      className="btn-secondary px-2.5 py-1 text-xs"
                                    >
                                      <Pencil className="w-3 h-3 text-[#5C6B8A]" />
                                      Edit
                                    </button>
                                    {confirmDeleteId === rec.id ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await onDeleteMaster(rec);
                                            setConfirmDeleteId(null);
                                          }}
                                          className="px-2 py-1 text-[11px] font-medium bg-rose-600 hover:bg-rose-700 text-white rounded"
                                        >
                                          Delete
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteId(null)}
                                          className="px-1.5 py-1 text-[11px] text-slate-600 border border-slate-300 rounded"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(rec.id)}
                                        aria-label={`Delete ${rec.name}`}
                                        className="btn-danger p-1.5"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add / Edit Master Record Slide-Over Drawer */}
      {drawerOpen && perms.canManageMasters && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px] flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full max-w-lg bg-white h-full border-l border-[#D8E0EE] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-semibold text-[#14204A] tracking-tight">
                  {editingRecord
                    ? `Edit ${formMeta.singular} — ${editingRecord.name}`
                    : `Add ${formMeta.singular}`}
                </h3>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  {formMeta.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close master form"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#EAECF0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveMaster}
              className="flex-1 overflow-y-auto p-6 space-y-4 text-xs"
            >
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700">
                  {formError}
                </div>
              )}

              {/* Category & Master Code */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    Master Category <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={category}
                    onChange={(e) =>
                      handleCategoryChangeInDrawer(
                        e.target.value as MasterCategory
                      )
                    }
                    className="arcline-input w-full px-3 py-2 text-xs bg-white text-[#14204A]"
                  >
                    {MASTER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    Master Code
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      setCodeManuallyEdited(true);
                    }}
                    placeholder="e.g. SUP-01"
                    className="arcline-input w-full px-3 py-2 text-xs font-mono uppercase"
                  />
                </div>
              </div>

              {/* Primary Name & @Username */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    {formMeta.nameLabel} <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={formMeta.namePlaceholder}
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <UsernameInput
                  value={username}
                  onChange={setUsername}
                  sourceName={name}
                  label="Username (@mention)"
                />
              </div>

              {/* Contact / Linked Firm & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    {formMeta.contactLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder={formMeta.contactPlaceholder}
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    Mobile / Phone
                    {editingRecord &&
                      editingRecord.category === 'Client' &&
                      !perms.canViewFullContactPhones && (
                        <span className="ml-1.5 text-[10px] font-normal text-[#5C6B8A]">
                          (Super Admin only)
                        </span>
                      )}
                  </label>
                  {editingRecord &&
                  editingRecord.category === 'Client' &&
                  !perms.canViewFullContactPhones ? (
                    <div className="w-full px-3 py-2 text-xs font-mono border border-[#D8E0EE] bg-[#F4F6FA] text-[#44537A] rounded-[4px] select-none">
                      {formatContactPhoneForRole(editingRecord.phone, role) || '—'}
                    </div>
                  ) : (
                    <input
                      type="text"
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98..."
                      className="arcline-input w-full px-3 py-2 text-xs font-mono"
                    />
                  )}
                </div>
              </div>

              {/* Department / Shed / Hub & Designation / Loom / Vehicle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    {formMeta.departmentLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder={formMeta.departmentPlaceholder}
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    {formMeta.designationLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder={formMeta.designationPlaceholder}
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Shift / Route & City */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    {formMeta.shiftOrRouteLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={shiftOrRoute}
                    onChange={(e) => setShiftOrRoute(e.target.value)}
                    placeholder={formMeta.shiftOrRoutePlaceholder}
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    City / Location
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Bhiwandi / Surat / Mumbai"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Email & ID / GSTIN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    {formMeta.idLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={gstOrIdNumber}
                    onChange={(e) =>
                      setGstOrIdNumber(e.target.value.toUpperCase())
                    }
                    placeholder={formMeta.idPlaceholder}
                    className="arcline-input w-full px-3 py-2 text-xs font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#2D3B63] mb-1">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    maxLength={200}
                    value={email}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEmail(val);
                      if (!portalEmailTouched) {
                        setPortalEmail(val);
                      }
                    }}
                    placeholder="name@gmail.com"
                    className="arcline-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Portal Access Provisioning Section */}
              <div
                ref={portalSectionRef}
                className="pt-4 mt-2 border-t border-[#D8E0EE] space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14204A]">
                      <KeyRound className="w-3.5 h-3.5 text-[#C8102E]" />
                      <span>Portal Access &amp; Google Login</span>
                    </div>
                    <p className="text-[11px] text-[#5C6B8A] mt-0.5 leading-relaxed">
                      Allow this {formMeta.singular.toLowerCase()} to sign in directly to OrderBook with their Google / Gmail account.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 pt-0.5">
                    <input
                      type="checkbox"
                      checked={portalEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPortalEnabled(checked);
                        if (checked && !portalEmail && email) {
                          setPortalEmail(email);
                        }
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E]"
                    />
                    <span className="text-xs font-medium text-[#14204A]">
                      {portalEnabled ? 'Enabled' : 'Enable'}
                    </span>
                  </label>
                </div>

                {category !== 'Client' && (
                  <div className="bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[#14204A]">
                        Workforce Attendance Portal PIN (Optional)
                      </label>
                      {editingRecord?.attendancePinSet && !clearAttendancePin && (
                        <button
                          type="button"
                          onClick={() => {
                            setClearAttendancePin(true);
                            setAttendancePin('');
                          }}
                          className="text-[11px] font-medium text-rose-700 hover:underline cursor-pointer"
                        >
                          Clear Custom PIN
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={attendancePin}
                      onChange={(e) => {
                        setAttendancePin(e.target.value.replace(/\D/g, '').slice(0, 6));
                        setClearAttendancePin(false);
                      }}
                      placeholder={
                        editingRecord?.attendancePinSet && !clearAttendancePin
                          ? 'Custom PIN set (enter new 4–6 digits to change)'
                          : '4–6 digits (optional — defaults to Mobile last 4 digits)'
                      }
                      className="arcline-input w-full px-3 py-2 text-xs font-mono bg-white"
                    />
                    <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
                      Used with Staff Code (<span className="font-mono">{code || 'auto'}</span>) on the Workforce Attendance Portal. If left blank, the worker can verify using the last 4 digits of their Mobile number.
                    </p>
                  </div>
                )}

                {portalEnabled && (
                  <div className="space-y-3.5 bg-[#F4F6FA] border border-[#D8E0EE] rounded-lg p-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium text-[#2D3B63] mb-1">
                          Portal Login Email{' '}
                          <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="email"
                          required={portalEnabled}
                          maxLength={200}
                          value={portalEmail}
                          onChange={(e) => {
                            setPortalEmail(e.target.value);
                            setPortalEmailTouched(true);
                          }}
                          placeholder={
                            portalRole === 'client'
                              ? 'client@gmail.com'
                              : 'staff@gmail.com'
                          }
                          className="arcline-input w-full px-3 py-2 text-xs font-mono bg-white"
                        />
                        {portalRole === 'client' && (
                          <div className="text-[11px] text-[#5C6B8A] mt-1">
                            Must be a verified <span className="font-mono">@gmail.com</span> address.
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block font-medium text-[#2D3B63] mb-1">
                          Portal Role / Access Tier{' '}
                          <span className="text-rose-600">*</span>
                        </label>
                        <select
                          value={portalRole}
                          onChange={(e) =>
                            setPortalRole(e.target.value as UserRole)
                          }
                          className="arcline-input w-full px-3 py-2 text-xs bg-white text-[#14204A]"
                        >
                          <option value="data_operator">
                            Data Operator (Floor &amp; Operations Portal)
                          </option>
                          <option
                            value="admin"
                            disabled={!perms.isSuperAdmin}
                          >
                            Admin (Manager &amp; Approvals Portal)
                            {!perms.isSuperAdmin ? ' — Super Admin only' : ''}
                          </option>
                          {perms.isSuperAdmin && (
                            <option value="super_admin">
                              Super Admin (Full Root Authority)
                            </option>
                          )}
                          <option value="client">
                            Client Portal (Buyer / Party Gmail)
                          </option>
                        </select>
                      </div>
                    </div>

                    {portalRole === 'client' && (
                      <div>
                        <label className="block font-medium text-[#2D3B63] mb-1">
                          Link to Buyer Party (Syncs Orders, Slips &amp; Bales)
                        </label>
                        <select
                          value={linkedPartyId}
                          onChange={(e) => setLinkedPartyId(e.target.value)}
                          className="arcline-input w-full px-3 py-2 text-xs bg-white text-[#14204A]"
                        >
                          <option value="">
                            — Select Buyer Party (Optional) —
                          </option>
                          {parties.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.code})
                              {p.portalGmail ? ` · Current: ${p.portalGmail}` : ''}
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] text-[#5C6B8A] mt-1">
                          Linking a Buyer Party automatically sets this Gmail as the active Client Portal email for that Party&apos;s orders, packing slips, bale movements, and tickets.
                        </div>
                      </div>
                    )}

                    <div className="text-[11px] text-[#44537A] leading-relaxed border-t border-[#D8E0EE] pt-2.5">
                      <span className="font-semibold text-[#14204A]">
                        {ROLE_LABELS[portalRole]} access:{' '}
                      </span>
                      {ROLE_DESCRIPTIONS[portalRole]}
                    </div>

                    {status !== 'Active' && (
                      <div className="text-[11px] text-amber-700">
                        Note: This record is currently set to <span className="font-semibold">{status}</span>. Portal login will activate automatically once status is changed to Active.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Status */}
              <div>
                <label className="block font-medium text-[#2D3B63] mb-1">
                  Status
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {MASTER_RECORD_STATUSES.map((st) => {
                    const active = status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatus(st)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FDF2F4] border-[#C8102E] text-[#14204A]'
                            : 'bg-white border-[#C6D2E6] text-[#44537A] hover:bg-[#F4F6FA]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${getMasterStatusDotClass(
                            st
                          )}`}
                        />
                        <span>{st}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-medium text-[#2D3B63] mb-1">
                  Remarks / Wage / Terms (Optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Additional details, wage terms, shift preferences, or dispatch instructions..."
                  className="arcline-input w-full px-3 py-2 text-xs resize-none"
                />
              </div>

              {/* Drawer Footer Actions */}
              <div className="pt-3 border-t border-[#D8E0EE] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  {saving
                    ? 'Saving...'
                    : editingRecord
                    ? 'Save Changes'
                    : `Save ${formMeta.singular}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
