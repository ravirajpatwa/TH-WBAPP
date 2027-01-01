import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  UserCheck,
  UserCog,
  UserX,
  X,
} from 'lucide-react';
import {
  AccessPolicyLimitations,
  AccessPolicyPowers,
  AccessPolicyRecord,
  Agent,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CurrencyCode,
  formatMoney,
  getDefaultAccessPolicy,
  getRolePolicyDocId,
  getUserPolicyDocId,
  GOVERNABLE_MODULES,
  GOVERNED_USER_TYPE_META,
  GOVERNED_USER_TYPES,
  GovernedUserType,
  isValidEmailAddress,
  Party,
  POWER_FIELD_DEFINITIONS,
  SaveAccessPolicyInput,
  DEFAULT_TAWK_INTEGRATION_SETTINGS,
  StaffRole,
  StaffRoleAssignment,
  TawkIntegrationSettings,
  UpdateTawkIntegrationInput,
  UpsertStaffRoleInput,
  Vendor,
  WorkspaceView,
} from '../types';
import { UsernameInput } from './MentionComposer';
import { TawkIntegrationSettingsPanel } from './TawkIntegrationSettingsPanel';
import { SecurityStatusPanel } from './SecurityStatusPanel';

type AccessControlTab = 'roles' | 'users' | 'matrix' | 'tawk' | 'security';
type UserDirectoryFilter = 'ALL' | 'super_admin' | GovernedUserType;

interface UnifiedDirectoryUser {
  key: string;
  email: string;
  displayName: string;
  username?: string;
  subtitle: string;
  category: 'super_admin' | GovernedUserType;
  portalActive: boolean;
  isRootSuperAdmin: boolean;
  staffAssignment?: StaffRoleAssignment;
  agentRecord?: Agent;
  partyRecord?: Party;
  vendorRecord?: Vendor;
  userOverride?: AccessPolicyRecord;
}

interface PolicyDraftState {
  enabled: boolean;
  allowedModules: WorkspaceView[];
  powers: AccessPolicyPowers;
  limitations: AccessPolicyLimitations;
  notes: string;
}

export interface AccessControlViewProps {
  currency: CurrencyCode;
  accessPolicies: AccessPolicyRecord[];
  staffRoles: StaffRoleAssignment[];
  agents?: Agent[];
  parties: Party[];
  vendors: Vendor[];
  onSavePolicy: (input: SaveAccessPolicyInput) => Promise<void>;
  onResetPolicy: (policy: AccessPolicyRecord) => Promise<void>;
  onUpsertStaffRole: (input: UpsertStaffRoleInput) => Promise<void>;
  onToggleStaffActive: (assignment: StaffRoleAssignment, active: boolean) => Promise<void>;
  onDeleteStaffRole: (assignment: StaffRoleAssignment) => Promise<void>;
  onSendStaffInvite?: (assignment: StaffRoleAssignment) => void;
  onImportLegacyData?: () => Promise<void>;
  importingLegacyData?: boolean;
  tawkSettings?: TawkIntegrationSettings;
  onSaveTawkSettings?: (input: UpdateTawkIntegrationInput) => Promise<void>;
}

function buildDraftFromPolicy(
  userType: GovernedUserType,
  policy?: AccessPolicyRecord | null,
  fallbackRolePolicy?: AccessPolicyRecord | null
): PolicyDraftState {
  const defaults = getDefaultAccessPolicy(userType);
  const base = policy || fallbackRolePolicy;
  return {
    enabled: base ? base.enabled !== false : defaults.enabled,
    allowedModules: base
      ? [...base.allowedModules]
      : [...defaults.allowedModules],
    powers: {
      ...defaults.powers,
      ...(fallbackRolePolicy?.powers || {}),
      ...(policy?.powers || {}),
    },
    limitations: {
      ...defaults.limitations,
      ...(fallbackRolePolicy?.limitations || {}),
      ...(policy?.limitations || {}),
    },
    notes: policy?.notes ?? fallbackRolePolicy?.notes ?? defaults.notes,
  };
}

function countEnabledPowers(
  powers: AccessPolicyPowers,
  userType: GovernedUserType
): { enabled: number; total: number } {
  const applicable = POWER_FIELD_DEFINITIONS.filter((p) =>
    p.applicableTo.includes(userType)
  );
  const enabled = applicable.filter((p) => powers[p.key]).length;
  return { enabled, total: applicable.length };
}

export const AccessControlView: React.FC<AccessControlViewProps> = ({
  currency,
  accessPolicies,
  staffRoles,
  agents = [],
  parties,
  vendors,
  onSavePolicy,
  onResetPolicy,
  onUpsertStaffRole,
  onToggleStaffActive,
  onDeleteStaffRole,
  onSendStaffInvite,
  onImportLegacyData,
  importingLegacyData = false,
  tawkSettings = DEFAULT_TAWK_INTEGRATION_SETTINGS,
  onSaveTawkSettings,
}) => {
  const [activeTab, setActiveTab] = useState<AccessControlTab>('roles');
  const [selectedRoleType, setSelectedRoleType] =
    useState<GovernedUserType>('manager');
  const [roleDraft, setRoleDraft] = useState<PolicyDraftState>(() =>
    buildDraftFromPolicy('manager')
  );
  const [roleDirty, setRoleDirty] = useState(false);
  const [savingRole, setSavingRole] = useState(false);

  // All Users Directory state
  const [userSearch, setUserSearch] = useState('');
  const [userCategoryFilter, setUserCategoryFilter] =
    useState<UserDirectoryFilter>('ALL');

  // Per-User Custom Override Drawer state
  const [editingUser, setEditingUser] = useState<UnifiedDirectoryUser | null>(null);
  const [userDraft, setUserDraft] = useState<PolicyDraftState | null>(null);
  const [savingUserOverride, setSavingUserOverride] = useState(false);

  // Add / Edit Staff or Manager Modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffRoleValue, setStaffRoleValue] = useState<StaffRole>('admin');
  const [staffDept, setStaffDept] = useState('Operations');
  const [staffNotes, setStaffNotes] = useState('');
  const [staffActive, setStaffActive] = useState(true);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffModalError, setStaffModalError] = useState<string | null>(null);
  const [editingExistingStaffEmail, setEditingExistingStaffEmail] = useState<
    string | null
  >(null);

  const rolePoliciesByType = useMemo(() => {
    const map: Partial<Record<GovernedUserType, AccessPolicyRecord>> = {};
    accessPolicies
      .filter((p) => p.scope === 'role')
      .forEach((p) => {
        map[p.userType] = p;
      });
    return map;
  }, [accessPolicies]);

  const userOverridesByEmail = useMemo(() => {
    const map = new Map<string, AccessPolicyRecord>();
    accessPolicies
      .filter((p) => p.scope === 'user')
      .forEach((p) => {
        map.set(p.targetKey.trim().toLowerCase(), p);
      });
    return map;
  }, [accessPolicies]);

  // Hydrate Role Editor draft whenever selectedRoleType or saved policies change (unless user has unsaved edits)
  useEffect(() => {
    setRoleDraft(
      buildDraftFromPolicy(
        selectedRoleType,
        rolePoliciesByType[selectedRoleType] || null
      )
    );
    setRoleDirty(false);
  }, [selectedRoleType, rolePoliciesByType]);

  // Build Unified All-Users Directory (Super Admins, Managers, Staff, Clients, Vendors)
  const unifiedUsers = useMemo<UnifiedDirectoryUser[]>(() => {
    const rows: UnifiedDirectoryUser[] = [];
    const seenStaffEmails = new Set<string>();

    // 1. Root Super Admin (always listed first)
    const rootStaff = staffRoles.find(
      (s) => s.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
    );
    seenStaffEmails.add(BOOTSTRAPPED_ADMIN_EMAIL);
    rows.push({
      key: `root:${BOOTSTRAPPED_ADMIN_EMAIL}`,
      email: BOOTSTRAPPED_ADMIN_EMAIL,
      displayName: rootStaff?.displayName || 'Root Super Admin',
      username: rootStaff?.username || '',
      subtitle: rootStaff?.department || 'Workspace Owner',
      category: 'super_admin',
      portalActive: true,
      isRootSuperAdmin: true,
      staffAssignment: rootStaff,
    });

    // 2. All provisioned Staff & Managers from /staffRoles
    staffRoles.forEach((sr) => {
      const email = sr.email.trim().toLowerCase();
      if (seenStaffEmails.has(email)) return;
      seenStaffEmails.add(email);
      const category: UnifiedDirectoryUser['category'] =
        sr.role === 'super_admin'
          ? 'super_admin'
          : sr.role === 'admin'
          ? 'manager'
          : 'staff';
      rows.push({
        key: `staff:${email}`,
        email,
        displayName: sr.displayName || email,
        username: sr.username || '',
        subtitle: sr.department || (category === 'manager' ? 'Manager' : 'Staff'),
        category,
        portalActive: sr.active,
        isRootSuperAdmin: false,
        staffAssignment: sr,
        userOverride: userOverridesByEmail.get(email),
      });
    });

    // 3. Sales Agents with Gmail configured
    agents.forEach((agent) => {
      const email = (agent.portalGmail || '').trim().toLowerCase();
      if (!email) return;
      rows.push({
        key: `agent:${agent.id}:${email}`,
        email,
        displayName: agent.name,
        username: agent.username || '',
        subtitle: [agent.code, agent.territory || agent.city]
          .filter(Boolean)
          .join(' · '),
        category: 'agent',
        portalActive:
          agent.portalEnabled && agent.approvalStatus === 'Active',
        isRootSuperAdmin: false,
        agentRecord: agent,
        userOverride: userOverridesByEmail.get(email),
      });
    });

    // 4. Buyer Parties (Clients) with Gmail configured
    parties.forEach((party) => {
      const email = (party.portalGmail || '').trim().toLowerCase();
      if (!email) return;
      rows.push({
        key: `client:${party.id}:${email}`,
        email,
        displayName: party.name,
        username: party.username || '',
        subtitle: [party.code, party.city].filter(Boolean).join(' · '),
        category: 'client',
        portalActive:
          party.portalEnabled && party.accountStatus !== 'Suspended',
        isRootSuperAdmin: false,
        partyRecord: party,
        userOverride: userOverridesByEmail.get(email),
      });
    });

    // 5. Vendors with Gmail configured
    vendors.forEach((vendor) => {
      const email = (vendor.portalGmail || '').trim().toLowerCase();
      if (!email) return;
      rows.push({
        key: `vendor:${vendor.id}:${email}`,
        email,
        displayName: vendor.name,
        username: vendor.username || '',
        subtitle: [vendor.code, vendor.marketOrCity].filter(Boolean).join(' · '),
        category: 'vendor',
        portalActive:
          Boolean(vendor.portalEnabled) && vendor.status !== 'Inactive',
        isRootSuperAdmin: false,
        vendorRecord: vendor,
        userOverride: userOverridesByEmail.get(email),
      });
    });

    // 6. Any orphaned custom user overrides whose email isn't in the above lists yet
    const knownEmails = new Set(rows.map((r) => r.email));
    userOverridesByEmail.forEach((override, email) => {
      if (knownEmails.has(email)) return;
      rows.push({
        key: `override:${email}`,
        email,
        displayName: override.targetLabel || email,
        subtitle: 'Custom Policy Assignment',
        category: override.userType,
        portalActive: override.enabled,
        isRootSuperAdmin: false,
        userOverride: override,
      });
    });

    return rows;
  }, [staffRoles, agents, parties, vendors, userOverridesByEmail]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return unifiedUsers.filter((u) => {
      if (userCategoryFilter !== 'ALL' && u.category !== userCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.subtitle.toLowerCase().includes(q)
      );
    });
  }, [unifiedUsers, userCategoryFilter, userSearch]);

  const kpis = useMemo(() => {
    const totalAccounts = unifiedUsers.length;
    const customOverrides = accessPolicies.filter((p) => p.scope === 'user').length;
    const configuredRolePolicies = accessPolicies.filter(
      (p) => p.scope === 'role'
    ).length;
    const pausedOrRestricted =
      accessPolicies.filter((p) => !p.enabled || p.limitations.readOnlyMode).length +
      staffRoles.filter((s) => !s.active).length;

    return {
      totalAccounts,
      customOverrides,
      configuredRolePolicies,
      pausedOrRestricted,
    };
  }, [unifiedUsers.length, accessPolicies, staffRoles]);

  const applicableModulesForSelectedRole = useMemo(
    () =>
      GOVERNABLE_MODULES.filter((m) =>
        m.applicableTo.includes(selectedRoleType)
      ),
    [selectedRoleType]
  );

  const applicablePowersForSelectedRole = useMemo(
    () =>
      POWER_FIELD_DEFINITIONS.filter((p) =>
        p.applicableTo.includes(selectedRoleType)
      ),
    [selectedRoleType]
  );

  const toggleModuleInDraft = (
    setter: React.Dispatch<React.SetStateAction<PolicyDraftState>>,
    moduleId: WorkspaceView,
    markDirty?: () => void
  ) => {
    setter((prev) => {
      const exists = prev.allowedModules.includes(moduleId);
      const next = exists
        ? prev.allowedModules.filter((m) => m !== moduleId)
        : [...prev.allowedModules, moduleId];
      return { ...prev, allowedModules: next };
    });
    markDirty?.();
  };

  const handleSaveRolePolicy = async () => {
    setSavingRole(true);
    try {
      await onSavePolicy({
        scope: 'role',
        targetKey: selectedRoleType,
        targetLabel: GOVERNED_USER_TYPE_META[selectedRoleType].label,
        userType: selectedRoleType,
        enabled: roleDraft.enabled,
        allowedModules: roleDraft.allowedModules,
        powers: roleDraft.powers,
        limitations: roleDraft.limitations,
        notes: roleDraft.notes,
      });
      setRoleDirty(false);
    } finally {
      setSavingRole(false);
    }
  };

  const handleResetRolePolicy = async () => {
    const saved = rolePoliciesByType[selectedRoleType];
    if (saved) {
      setSavingRole(true);
      try {
        await onResetPolicy(saved);
      } finally {
        setSavingRole(false);
      }
    }
    setRoleDraft(buildDraftFromPolicy(selectedRoleType));
    setRoleDirty(false);
  };

  const openUserOverrideDrawer = (user: UnifiedDirectoryUser) => {
    if (user.category === 'super_admin') return;
    const rolePolicy = rolePoliciesByType[user.category] || null;
    setEditingUser(user);
    setUserDraft(
      buildDraftFromPolicy(user.category, user.userOverride || null, rolePolicy)
    );
  };

  const handleSaveUserOverride = async () => {
    if (!editingUser || !userDraft || editingUser.category === 'super_admin') {
      return;
    }
    setSavingUserOverride(true);
    try {
      await onSavePolicy({
        scope: 'user',
        targetKey: editingUser.email,
        targetLabel: editingUser.displayName,
        userType: editingUser.category,
        enabled: userDraft.enabled,
        allowedModules: userDraft.allowedModules,
        powers: userDraft.powers,
        limitations: userDraft.limitations,
        notes: userDraft.notes,
      });
      setEditingUser(null);
      setUserDraft(null);
    } finally {
      setSavingUserOverride(false);
    }
  };

  const openAddStaffModal = (existing?: StaffRoleAssignment) => {
    setStaffModalError(null);
    if (existing) {
      setEditingExistingStaffEmail(existing.email);
      setStaffEmail(existing.email);
      setStaffName(existing.displayName);
      setStaffUsername(existing.username || '');
      setStaffRoleValue(existing.role);
      setStaffDept(existing.department || 'Operations');
      setStaffNotes(existing.notes || '');
      setStaffActive(existing.active);
    } else {
      setEditingExistingStaffEmail(null);
      setStaffEmail('');
      setStaffName('');
      setStaffUsername('');
      setStaffRoleValue('admin');
      setStaffDept('Operations');
      setStaffNotes('');
      setStaffActive(true);
    }
    setStaffModalOpen(true);
  };

  const handleSubmitStaffModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffModalError(null);
    const cleanedEmail = staffEmail.trim().toLowerCase();
    if (!isValidEmailAddress(cleanedEmail)) {
      setStaffModalError('Please enter a valid email address.');
      return;
    }
    if (!staffName.trim()) {
      setStaffModalError('Please enter the user display name.');
      return;
    }
    setSavingStaff(true);
    try {
      await onUpsertStaffRole({
        email: cleanedEmail,
        displayName: staffName.trim(),
        username: staffUsername.trim(),
        role: staffRoleValue,
        active: staffActive,
        department: staffDept.trim() || 'Operations',
        notes: staffNotes.trim(),
      });
      setStaffModalOpen(false);
    } catch (err) {
      setStaffModalError(
        err instanceof Error ? err.message : 'Unable to save staff account.'
      );
    } finally {
      setSavingStaff(false);
    }
  };

  const categoryLabel = (cat: UnifiedDirectoryUser['category']) => {
    switch (cat) {
      case 'super_admin':
        return 'Super Admin';
      case 'manager':
        return 'Manager';
      case 'staff':
        return 'Staff';
      case 'agent':
        return 'Agent';
      case 'client':
        return 'Client';
      case 'vendor':
        return 'Vendor';
    }
  };

  const categoryColorClass = (cat: UnifiedDirectoryUser['category']) => {
    switch (cat) {
      case 'super_admin':
        return 'text-[#C8102E]';
      case 'manager':
        return 'text-emerald-700';
      case 'staff':
        return 'text-amber-700';
      case 'agent':
        return 'text-indigo-700';
      case 'client':
        return 'text-blue-700';
      case 'vendor':
        return 'text-stone-700';
    }
  };

  const powerGroups: Array<
    'Orders & Commercial' | 'Dispatch & Floor' | 'Directory & CRM' | 'Sensitive Controls'
  > = [
    'Orders & Commercial',
    'Dispatch & Floor',
    'Directory & CRM',
    'Sensitive Controls',
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold text-[#14204A] tracking-tight">
            Access, Powers &amp; Limitations
          </h2>
          <p className="text-xs sm:text-sm text-[#5C6B8A] mt-1 max-w-2xl">
            Super Admin governance hub to grant or restrict module access, operational powers,
            and spending or export limitations across Managers, Staff, Clients, Vendors, and individual accounts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onImportLegacyData && (
            <button
              type="button"
              disabled={importingLegacyData}
              onClick={() => void onImportLegacyData()}
              className="btn-secondary px-3.5 py-2 text-xs disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {importingLegacyData ? 'Importing Records...' : 'Import Previous Records'}
            </button>
          )}
          <button
            type="button"
            onClick={() => openAddStaffModal()}
            className="btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Manager / Staff
          </button>
        </div>
      </div>

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            All Managed Accounts
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {kpis.totalAccounts}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Managers, Staff, Agents, Clients &amp; Vendors
          </div>
        </div>
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Saved Role Policies
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {kpis.configuredRolePolicies} / {GOVERNED_USER_TYPES.length}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Live real-time rule enforcement
          </div>
        </div>
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Individual User Overrides
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#C8102E] mt-1">
            {kpis.customOverrides}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Per-person custom power or limit
          </div>
        </div>
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Paused / Read-Only Gates
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {kpis.pausedOrRestricted}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Active restrictions across workspace
          </div>
        </div>
      </div>

      {/* Primary Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2A5E]/12 pb-3">
        <div className="arcline-segmented">
          {(
            [
              { id: 'roles', label: 'Role Powers & Limits' },
              {
                id: 'users',
                label: `All Users (${unifiedUsers.length})`,
              },
              { id: 'matrix', label: 'Comparison Matrix' },
              {
                id: 'tawk',
                label: tawkSettings.enabled
                  ? 'Live Chat (Tawk.to · Live)'
                  : 'Live Chat (Tawk.to)',
              },
              { id: 'security', label: 'Security & Protection' },
            ] as Array<{ id: AccessControlTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={
                activeTab === tab.id ? 'arcline-tab arcline-tab-active' : 'arcline-tab'
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-[#5C6B8A] flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#C8102E]" />
          <span>Super Admin always retains unrestricted root authority</span>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: ROLE POWERS & LIMITATIONS EDITOR                           */}
      {/* ================================================================= */}
      {activeTab === 'roles' && (
        <div className="space-y-5">
          {/* Role Group Selector Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {GOVERNED_USER_TYPES.map((type) => {
              const meta = GOVERNED_USER_TYPE_META[type];
              const saved = rolePoliciesByType[type];
              const effective = buildDraftFromPolicy(type, saved || null);
              const powerCount = countEnabledPowers(effective.powers, type);
              const isSelected = selectedRoleType === type;
              const memberCount = unifiedUsers.filter(
                (u) => u.category === type
              ).length;

              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setSelectedRoleType(type)}
                  className={`text-left p-4 rounded-[4px] border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-white border-[#1B2A5E] shadow-[0_2px_8px_rgba(20,32,74,0.08)]'
                      : 'bg-white border-[#1B2A5E]/12 hover:border-[#1B2A5E]/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#14204A]">
                      {meta.shortLabel}
                    </span>
                    <span className="font-mono text-[11px] text-[#5C6B8A] tabular-nums">
                      {memberCount} {memberCount === 1 ? 'account' : 'accounts'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] mt-1">
                    {!effective.enabled
                      ? 'Access Paused'
                      : effective.limitations.readOnlyMode
                      ? 'Read-Only Mode'
                      : `${powerCount.enabled}/${powerCount.total} powers · ${effective.allowedModules.length} modules`}
                  </div>
                  <div className="text-[11px] mt-2 font-medium text-[#C8102E]">
                    {saved ? 'Custom policy active' : 'Using default policy'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Role Editor Panel */}
          <div className="arcline-surface overflow-hidden">
            <div className="px-4 sm:px-6 py-4 bg-[#F4F6FA] border-b border-[#1B2A5E]/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-[#14204A]">
                    {GOVERNED_USER_TYPE_META[selectedRoleType].label}
                  </h3>
                  <span className="text-xs text-[#5C6B8A]">·</span>
                  <span className="text-xs font-mono text-[#5C6B8A]">
                    {getRolePolicyDocId(selectedRoleType)}
                  </span>
                </div>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  {GOVERNED_USER_TYPE_META[selectedRoleType].description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingRole}
                  onClick={handleResetRolePolicy}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
                <button
                  type="button"
                  disabled={savingRole || (!roleDirty && Boolean(rolePoliciesByType[selectedRoleType]))}
                  onClick={handleSaveRolePolicy}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  {savingRole ? 'Saving…' : 'Save Role Policy'}
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 space-y-6">
              {/* Section A: Access Gate & Read-Only Master Switches */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-5 border-b border-[#1B2A5E]/10">
                <label className="flex items-start justify-between gap-4 p-3.5 rounded-[4px] border border-[#1B2A5E]/12 bg-[#F8FAFD] cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      Workspace / Portal Access Enabled
                    </div>
                    <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                      Turn off to immediately pause sign-in workspace access for all{' '}
                      {GOVERNED_USER_TYPE_META[selectedRoleType].shortLabel} accounts.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={roleDraft.enabled}
                    onChange={(e) => {
                      setRoleDraft((prev) => ({ ...prev, enabled: e.target.checked }));
                      setRoleDirty(true);
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#1B2A5E] cursor-pointer shrink-0"
                  />
                </label>

                <label className="flex items-start justify-between gap-4 p-3.5 rounded-[4px] border border-[#1B2A5E]/12 bg-[#F8FAFD] cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      Strict Read-Only Mode
                    </div>
                    <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                      Blocks all order creation, dispatches, edits, and deletions regardless of individual toggles below.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={roleDraft.limitations.readOnlyMode}
                    onChange={(e) => {
                      setRoleDraft((prev) => ({
                        ...prev,
                        limitations: {
                          ...prev.limitations,
                          readOnlyMode: e.target.checked,
                        },
                      }));
                      setRoleDirty(true);
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#C8102E] cursor-pointer shrink-0"
                  />
                </label>
              </div>

              {/* Section B: Module Visibility Access */}
              <div className="space-y-3 pb-5 border-b border-[#1B2A5E]/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-[#14204A]">
                      Module Access ({roleDraft.allowedModules.length} of{' '}
                      {applicableModulesForSelectedRole.length} enabled)
                    </h4>
                    <p className="text-xs text-[#5C6B8A]">
                      Controls which top menu modules and workspace views are visible and reachable.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          allowedModules: applicableModulesForSelectedRole.map((m) => m.id),
                        }));
                        setRoleDirty(true);
                      }}
                      className="text-xs font-medium text-[#14204A] hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-[#14204A]/25">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          allowedModules: [applicableModulesForSelectedRole[0]?.id || 'dashboard'],
                        }));
                        setRoleDirty(true);
                      }}
                      className="text-xs font-medium text-[#5C6B8A] hover:text-[#14204A] hover:underline cursor-pointer"
                    >
                      Minimal
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {applicableModulesForSelectedRole.map((mod) => {
                    const checked = roleDraft.allowedModules.includes(mod.id);
                    return (
                      <label
                        key={mod.id}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[4px] border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-white border-[#1B2A5E]/30 text-[#14204A]'
                            : 'bg-[#F8FAFD] border-[#1B2A5E]/10 text-[#5C6B8A]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{mod.label}</div>
                          <div className="text-[11px] text-[#5C6B8A]">{mod.group}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            toggleModuleInDraft(setRoleDraft, mod.id, () =>
                              setRoleDirty(true)
                            )
                          }
                          className="w-4 h-4 accent-[#1B2A5E] shrink-0 cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Section C: Granular Operational Powers */}
              <div className="space-y-4 pb-5 border-b border-[#1B2A5E]/10">
                <div>
                  <h4 className="text-sm font-semibold text-[#14204A]">
                    Operational Powers
                  </h4>
                  <p className="text-xs text-[#5C6B8A]">
                    Grant or revoke specific actions across orders, dispatch, directories, and sensitive contact visibility.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {powerGroups.map((groupName) => {
                    const groupItems = applicablePowersForSelectedRole.filter(
                      (p) => p.group === groupName
                    );
                    if (groupItems.length === 0) return null;

                    return (
                      <div
                        key={groupName}
                        className="border border-[#1B2A5E]/12 rounded-[4px] divide-y divide-[#1B2A5E]/10 bg-white"
                      >
                        <div className="px-3.5 py-2 bg-[#F4F6FA] text-xs font-semibold text-[#14204A]">
                          {groupName}
                        </div>
                        {groupItems.map((power) => {
                          const enabled = roleDraft.powers[power.key];
                          return (
                            <label
                              key={power.key}
                              className="px-3.5 py-2.5 flex items-start justify-between gap-3 cursor-pointer hover:bg-[#F8FAFD]"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-[#14204A]">
                                  {power.label}
                                </div>
                                <div className="text-[11px] text-[#5C6B8A] mt-0.5 leading-snug">
                                  {power.description}
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={enabled}
                                disabled={
                                  roleDraft.limitations.readOnlyMode &&
                                  power.key !== 'canViewFullContactPhones' &&
                                  power.key !== 'canExportAndPrint'
                                }
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setRoleDraft((prev) => ({
                                    ...prev,
                                    powers: {
                                      ...prev.powers,
                                      [power.key]: checked,
                                    },
                                  }));
                                  setRoleDirty(true);
                                }}
                                className="mt-0.5 w-4 h-4 accent-[#1B2A5E] shrink-0 cursor-pointer"
                              />
                            </label>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Section D: Quantitative & Operational Limitations */}
              <div className="space-y-4">
                <div>
                  <h4 className="text-sm font-semibold text-[#14204A]">
                    Limitations &amp; Guardrails
                  </h4>
                  <p className="text-xs text-[#5C6B8A]">
                    Set hard order ceilings, line-item caps, and export/print restrictions enforced live in the workspace.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#14204A] mb-1">
                      Max Order Value Cap ({currency === 'INR' ? '₹' : '$'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={roleDraft.limitations.maxOrderValue}
                      onChange={(e) => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          limitations: {
                            ...prev.limitations,
                            maxOrderValue: Math.max(0, Number(e.target.value) || 0),
                          },
                        }));
                        setRoleDirty(true);
                      }}
                      className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                    />
                    <span className="block text-[11px] text-[#5C6B8A] mt-1">
                      {roleDraft.limitations.maxOrderValue > 0
                        ? `Orders above ${formatMoney(
                            roleDraft.limitations.maxOrderValue,
                            currency
                          )} are blocked`
                        : '0 = Unlimited order value'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#14204A] mb-1">
                      Max Line Items Per Order
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={roleDraft.limitations.maxLineItemsPerOrder}
                      onChange={(e) => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          limitations: {
                            ...prev.limitations,
                            maxLineItemsPerOrder: Math.max(
                              0,
                              Math.min(500, Math.round(Number(e.target.value) || 0))
                            ),
                          },
                        }));
                        setRoleDirty(true);
                      }}
                      className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                    />
                    <span className="block text-[11px] text-[#5C6B8A] mt-1">
                      {roleDraft.limitations.maxLineItemsPerOrder > 0
                        ? `Capped at ${roleDraft.limitations.maxLineItemsPerOrder} items per order`
                        : '0 = Unlimited line items'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#14204A] mb-1">
                      Max Rate Discount Allowance (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={roleDraft.limitations.maxDiscountPct}
                      onChange={(e) => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          limitations: {
                            ...prev.limitations,
                            maxDiscountPct: Math.max(
                              0,
                              Math.min(100, Number(e.target.value) || 0)
                            ),
                          },
                        }));
                        setRoleDirty(true);
                      }}
                      className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                    />
                    <span className="block text-[11px] text-[#5C6B8A] mt-1">
                      Policy benchmark for pricing governance
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex items-center justify-between gap-2 px-3 py-2.5 border border-[#1B2A5E]/12 rounded-[4px] text-xs cursor-pointer">
                    <span className="font-medium text-[#14204A]">
                      Allow Bulk CSV / Excel Exports
                    </span>
                    <input
                      type="checkbox"
                      checked={roleDraft.limitations.allowBulkExports}
                      onChange={(e) => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          limitations: {
                            ...prev.limitations,
                            allowBulkExports: e.target.checked,
                          },
                        }));
                        setRoleDirty(true);
                      }}
                      className="w-4 h-4 accent-[#1B2A5E] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 px-3 py-2.5 border border-[#1B2A5E]/12 rounded-[4px] text-xs cursor-pointer">
                    <span className="font-medium text-[#14204A]">
                      Allow Voucher Print &amp; Share
                    </span>
                    <input
                      type="checkbox"
                      checked={roleDraft.limitations.allowVoucherPrintShare}
                      onChange={(e) => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          limitations: {
                            ...prev.limitations,
                            allowVoucherPrintShare: e.target.checked,
                          },
                        }));
                        setRoleDirty(true);
                      }}
                      className="w-4 h-4 accent-[#1B2A5E] cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 px-3 py-2.5 border border-[#1B2A5E]/12 rounded-[4px] text-xs cursor-pointer">
                    <span className="font-medium text-[#14204A]">
                      Scoped to Assigned / Own Records
                    </span>
                    <input
                      type="checkbox"
                      checked={roleDraft.limitations.restrictToAssignedOnly}
                      onChange={(e) => {
                        setRoleDraft((prev) => ({
                          ...prev,
                          limitations: {
                            ...prev.limitations,
                            restrictToAssignedOnly: e.target.checked,
                          },
                        }));
                        setRoleDirty(true);
                      }}
                      className="w-4 h-4 accent-[#1B2A5E] cursor-pointer"
                    />
                  </label>
                </div>

                <label className="flex items-start justify-between gap-4 p-3 rounded-[4px] border border-[#1B2A5E]/15 bg-[#F8FAFD] cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      Hide Prices, Rates &amp; Values in Printed &amp; Exported Reports
                    </div>
                    <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                      Locks all PDF, Excel, CSV, balance statements, and printed vouchers to quantity-only mode so this role cannot reveal rates or monetary totals in exports.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(roleDraft.limitations.hideRatesAndValuesInReports)}
                    onChange={(e) => {
                      setRoleDraft((prev) => ({
                        ...prev,
                        limitations: {
                          ...prev.limitations,
                          hideRatesAndValuesInReports: e.target.checked,
                        },
                      }));
                      setRoleDirty(true);
                    }}
                    className="mt-0.5 w-4 h-4 accent-[#C8102E] cursor-pointer shrink-0"
                  />
                </label>

                <div>
                  <label className="block text-xs font-medium text-[#14204A] mb-1">
                    Super Admin Policy &amp; Limitation Notes
                  </label>
                  <input
                    type="text"
                    value={roleDraft.notes}
                    maxLength={300}
                    onChange={(e) => {
                      setRoleDraft((prev) => ({ ...prev, notes: e.target.value }));
                      setRoleDirty(true);
                    }}
                    placeholder="Document why these powers or caps are configured for this role…"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: ALL USERS DIRECTORY & INDIVIDUAL OVERRIDES                 */}
      {/* ================================================================= */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Search & Category Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'super_admin', label: 'Super Admin' },
                  { id: 'manager', label: 'Managers' },
                  { id: 'staff', label: 'Staff' },
                  { id: 'agent', label: 'Agents' },
                  { id: 'client', label: 'Clients' },
                  { id: 'vendor', label: 'Vendors' },
                ] as Array<{ id: UserDirectoryFilter; label: string }>
              ).map((f) => {
                const count =
                  f.id === 'ALL'
                    ? unifiedUsers.length
                    : unifiedUsers.filter((u) => u.category === f.id).length;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserCategoryFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-[3px] border transition-colors whitespace-nowrap cursor-pointer ${
                      userCategoryFilter === f.id
                        ? 'bg-[#1B2A5E] text-white border-[#1B2A5E]'
                        : 'bg-white text-[#44537A] border-[#1B2A5E]/15 hover:border-[#1B2A5E]/35'
                    }`}
                  >
                    {f.label}{' '}
                    <span className="font-mono text-[11px] opacity-75">
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, or code…"
                className="arcline-input w-full pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* Unified All-Users Table */}
          <div className="arcline-surface overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[#1B2A5E]/12 bg-[#F4F6FA] text-[11px] font-semibold text-[#44537A]">
                  <th className="py-2.5 px-4">User / Account</th>
                  <th className="py-2.5 px-3">Role Group</th>
                  <th className="py-2.5 px-3">Account Access</th>
                  <th className="py-2.5 px-3">Policy &amp; Limits</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1B2A5E]/10 text-xs">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-xs text-[#5C6B8A]"
                    >
                      No matching users found for the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => {
                    const effectivePolicy =
                      user.category === 'super_admin'
                        ? null
                        : buildDraftFromPolicy(
                            user.category,
                            user.userOverride || null,
                            rolePoliciesByType[user.category] || null
                          );
                    const isPausedByPolicy =
                      effectivePolicy !== null && !effectivePolicy.enabled;
                    const limitSummaryParts: string[] = [];
                    if (effectivePolicy) {
                      limitSummaryParts.push(
                        `${effectivePolicy.allowedModules.length} modules`
                      );
                      if (effectivePolicy.limitations.readOnlyMode) {
                        limitSummaryParts.push('Read-Only');
                      }
                      if (effectivePolicy.limitations.maxOrderValue > 0) {
                        limitSummaryParts.push(
                          `Max ${formatMoney(
                            effectivePolicy.limitations.maxOrderValue,
                            currency
                          )}`
                        );
                      }
                      if (effectivePolicy.limitations.maxLineItemsPerOrder > 0) {
                        limitSummaryParts.push(
                          `≤${effectivePolicy.limitations.maxLineItemsPerOrder} lines`
                        );
                      }
                      if (effectivePolicy.limitations.hideRatesAndValuesInReports) {
                        limitSummaryParts.push('No Prices in Exports');
                      }
                    }

                    return (
                      <tr key={user.key} className="hover:bg-[#F8FAFD]">
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span
                              className={`text-[#14204A] ${
                                user.category === 'client' || user.category === 'vendor'
                                  ? 'font-bold font-sans'
                                  : 'font-medium'
                              }`}
                            >
                              {user.displayName}
                            </span>
                            {user.username && (
                              <span className="font-mono text-[11px] font-medium text-[#A51931]">
                                @{user.username}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] font-mono mt-0.5">
                            {user.email}
                            {user.subtitle && (
                              <span className="font-sans"> · {user.subtitle}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`font-medium ${categoryColorClass(
                              user.category
                            )}`}
                          >
                            {categoryLabel(user.category)}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {user.isRootSuperAdmin ? (
                            <span className="text-[#C8102E] font-medium">
                              Root Protected
                            </span>
                          ) : !user.portalActive || isPausedByPolicy ? (
                            <span className="text-rose-700 font-medium">
                              {isPausedByPolicy ? 'Paused by Policy' : 'Inactive / Suspended'}
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-medium">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {user.category === 'super_admin' ? (
                            <span className="text-[#5C6B8A]">
                              Unrestricted full power
                            </span>
                          ) : (
                            <div>
                              <div
                                className={
                                  user.userOverride
                                    ? 'font-medium text-[#C8102E]'
                                    : 'text-[#44537A]'
                                }
                              >
                                {user.userOverride
                                  ? 'Custom User Override'
                                  : 'Role Default Policy'}
                              </div>
                              <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums mt-0.5">
                                {limitSummaryParts.join(' · ')}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {user.category !== 'super_admin' && (
                              <button
                                type="button"
                                onClick={() => openUserOverrideDrawer(user)}
                                className="btn-secondary px-2.5 py-1 text-[11px]"
                              >
                                <Sliders className="w-3 h-3" />
                                Powers &amp; Limits
                              </button>
                            )}
                            {user.userOverride && (
                              <button
                                type="button"
                                onClick={() => onResetPolicy(user.userOverride!)}
                                className="px-2 py-1 text-[11px] font-medium text-[#5C6B8A] hover:text-[#14204A] border border-[#1B2A5E]/15 rounded-[2px] cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                            {user.staffAssignment && !user.isRootSuperAdmin && (
                              <>
                                {onSendStaffInvite &&
                                  isValidEmailAddress(user.staffAssignment.email) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSendStaffInvite(user.staffAssignment!)
                                      }
                                      title={`Send invitation email to ${user.staffAssignment.email}`}
                                      className="px-2 py-1 text-[11px] font-medium text-[#A51931] hover:bg-[#FDF2F4] border border-[#F5C2CB] rounded-[2px] cursor-pointer whitespace-nowrap"
                                    >
                                      <Mail className="w-3 h-3 inline mr-1" />
                                      Invite
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    openAddStaffModal(user.staffAssignment)
                                  }
                                  className="px-2 py-1 text-[11px] font-medium text-[#14204A] hover:bg-[#EDF1F8] border border-[#1B2A5E]/15 rounded-[2px] cursor-pointer"
                                >
                                  <UserCog className="w-3 h-3 inline mr-1" />
                                  Role
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onToggleStaffActive(
                                      user.staffAssignment!,
                                      !user.staffAssignment!.active
                                    )
                                  }
                                  title={
                                    user.staffAssignment.active
                                      ? 'Suspend staff access'
                                      : 'Reactivate staff access'
                                  }
                                  className={`px-2 py-1 text-[11px] font-medium border rounded-[2px] cursor-pointer ${
                                    user.staffAssignment.active
                                      ? 'text-rose-700 border-rose-200 hover:bg-rose-50'
                                      : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                                  }`}
                                >
                                  {user.staffAssignment.active ? (
                                    <UserX className="w-3 h-3 inline" />
                                  ) : (
                                    <UserCheck className="w-3 h-3 inline" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: ROLE COMPARISON MATRIX                                     */}
      {/* ================================================================= */}
      {activeTab === 'matrix' && (
        <div className="arcline-surface overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px] text-xs">
            <thead>
              <tr className="border-b border-[#1B2A5E]/12 bg-[#F4F6FA]">
                <th className="py-3 px-4 font-semibold text-[#14204A]">
                  Power / Limitation
                </th>
                <th className="py-3 px-3 font-semibold text-[#C8102E]">
                  Super Admin
                </th>
                {GOVERNED_USER_TYPES.map((t) => (
                  <th key={t} className="py-3 px-3 font-semibold text-[#14204A]">
                    <div className="flex items-center justify-between gap-2">
                      <span>{GOVERNED_USER_TYPE_META[t].shortLabel}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRoleType(t);
                          setActiveTab('roles');
                        }}
                        className="text-[11px] font-normal text-[#C8102E] hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1B2A5E]/10">
              {/* Policy Status Row */}
              <tr className="bg-[#F8FAFD]">
                <td className="py-2.5 px-4 font-medium text-[#14204A]">
                  Access Status
                </td>
                <td className="py-2.5 px-3 text-emerald-700 font-medium">
                  Root Always On
                </td>
                {GOVERNED_USER_TYPES.map((t) => {
                  const eff = buildDraftFromPolicy(t, rolePoliciesByType[t] || null);
                  return (
                    <td key={t} className="py-2.5 px-3 font-medium">
                      {!eff.enabled ? (
                        <span className="text-rose-700">Paused</span>
                      ) : eff.limitations.readOnlyMode ? (
                        <span className="text-amber-700">Read-Only</span>
                      ) : (
                        <span className="text-emerald-700">Active</span>
                      )}
                    </td>
                  );
                })}
              </tr>

              {/* Order Value Cap Row */}
              <tr>
                <td className="py-2.5 px-4 font-medium text-[#14204A]">
                  Max Order Value Cap
                </td>
                <td className="py-2.5 px-3 font-mono text-[#44537A]">Unlimited</td>
                {GOVERNED_USER_TYPES.map((t) => {
                  const eff = buildDraftFromPolicy(t, rolePoliciesByType[t] || null);
                  return (
                    <td key={t} className="py-2.5 px-3 font-mono tabular-nums text-[#44537A]">
                      {eff.limitations.maxOrderValue > 0
                        ? formatMoney(eff.limitations.maxOrderValue, currency)
                        : 'Unlimited'}
                    </td>
                  );
                })}
              </tr>

              {/* Modules Count Row */}
              <tr>
                <td className="py-2.5 px-4 font-medium text-[#14204A]">
                  Visible Modules
                </td>
                <td className="py-2.5 px-3 font-mono text-[#44537A]">All (16)</td>
                {GOVERNED_USER_TYPES.map((t) => {
                  const eff = buildDraftFromPolicy(t, rolePoliciesByType[t] || null);
                  const maxForRole = GOVERNABLE_MODULES.filter((m) =>
                    m.applicableTo.includes(t)
                  ).length;
                  return (
                    <td key={t} className="py-2.5 px-3 font-mono tabular-nums text-[#44537A]">
                      {eff.allowedModules.length} / {maxForRole}
                    </td>
                  );
                })}
              </tr>

              {/* Granular Powers Rows */}
              {POWER_FIELD_DEFINITIONS.map((power) => (
                <tr key={power.key} className="hover:bg-[#F8FAFD]">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-[#14204A]">{power.label}</div>
                    <div className="text-[11px] text-[#5C6B8A]">{power.group}</div>
                  </td>
                  <td className="py-2.5 px-3 text-emerald-700 font-medium">Allowed</td>
                  {GOVERNED_USER_TYPES.map((t) => {
                    const applicable = power.applicableTo.includes(t);
                    if (!applicable) {
                      return (
                        <td key={t} className="py-2.5 px-3 text-[#8A96B3]">
                          —
                        </td>
                      );
                    }
                    const eff = buildDraftFromPolicy(t, rolePoliciesByType[t] || null);
                    const allowed =
                      eff.enabled &&
                      eff.powers[power.key] &&
                      (!eff.limitations.readOnlyMode ||
                        power.key === 'canViewFullContactPhones' ||
                        power.key === 'canExportAndPrint');
                    return (
                      <td key={t} className="py-2.5 px-3">
                        <span
                          className={
                            allowed
                              ? 'text-emerald-700 font-medium'
                              : 'text-[#5C6B8A]'
                          }
                        >
                          {allowed ? 'Allowed' : 'Restricted'}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: TAWK.TO LIVE SUPPORT CONFIGURATION                         */}
      {/* ================================================================= */}
      {activeTab === 'tawk' && onSaveTawkSettings && (
        <TawkIntegrationSettingsPanel
          settings={tawkSettings}
          onSave={onSaveTawkSettings}
        />
      )}

      {/* ================================================================= */}
      {/* TAB 5: SECURITY & PROTECTION STATUS + ENCRYPTED SECRET VAULT      */}
      {/* ================================================================= */}
      {activeTab === 'security' && <SecurityStatusPanel />}

      {/* ================================================================= */}
      {/* SLIDE-OVER DRAWER: PER-USER POWERS & LIMITATIONS OVERRIDE         */}
      {/* ================================================================= */}
      {editingUser && userDraft && editingUser.category !== 'super_admin' && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/35 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEditingUser(null);
              setUserDraft(null);
            }
          }}
        >
          <div className="w-full max-w-xl bg-white h-full border-l border-[#1B2A5E]/15 flex flex-col">
            <div className="px-5 py-4 border-b border-[#1B2A5E]/12 bg-[#F4F6FA] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-[#C8102E] font-medium">
                  Individual Access &amp; Power Override ·{' '}
                  {categoryLabel(editingUser.category)}
                </div>
                <h3 className="text-base font-semibold text-[#14204A] truncate mt-0.5">
                  {editingUser.displayName}
                </h3>
                <div className="text-xs font-mono text-[#5C6B8A] truncate">
                  {editingUser.email} · {getUserPolicyDocId(editingUser.email)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingUser(null);
                  setUserDraft(null);
                }}
                aria-label="Close user policy drawer"
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Access + Read-Only Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-start justify-between gap-3 p-3 border border-[#1B2A5E]/15 rounded-[4px] bg-[#F8FAFD] cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      Account Access Enabled
                    </div>
                    <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                      Uncheck to immediately pause this user’s workspace access.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={userDraft.enabled}
                    onChange={(e) =>
                      setUserDraft((prev) =>
                        prev ? { ...prev, enabled: e.target.checked } : prev
                      )
                    }
                    className="w-4 h-4 accent-[#1B2A5E] mt-0.5 cursor-pointer"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 p-3 border border-[#1B2A5E]/15 rounded-[4px] bg-[#F8FAFD] cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-[#14204A]">
                      Strict Read-Only Mode
                    </div>
                    <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                      Allow viewing only; disable all writes and submissions.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={userDraft.limitations.readOnlyMode}
                    onChange={(e) =>
                      setUserDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              limitations: {
                                ...prev.limitations,
                                readOnlyMode: e.target.checked,
                              },
                            }
                          : prev
                      )
                    }
                    className="w-4 h-4 accent-[#C8102E] mt-0.5 cursor-pointer"
                  />
                </label>
              </div>

              {/* Modules */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#14204A]">
                  Allowed Modules
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {GOVERNABLE_MODULES.filter((m) =>
                    m.applicableTo.includes(
                      editingUser.category as GovernedUserType
                    )
                  ).map((mod) => {
                    const checked = userDraft.allowedModules.includes(mod.id);
                    return (
                      <label
                        key={mod.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 border rounded-[4px] text-xs cursor-pointer ${
                          checked
                            ? 'bg-white border-[#1B2A5E]/30 text-[#14204A]'
                            : 'bg-[#F8FAFD] border-[#1B2A5E]/10 text-[#5C6B8A]'
                        }`}
                      >
                        <span className="truncate">{mod.label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setUserDraft((prev) => {
                              if (!prev) return prev;
                              const exists = prev.allowedModules.includes(mod.id);
                              return {
                                ...prev,
                                allowedModules: exists
                                  ? prev.allowedModules.filter((id) => id !== mod.id)
                                  : [...prev.allowedModules, mod.id],
                              };
                            })
                          }
                          className="w-4 h-4 accent-[#1B2A5E] shrink-0 cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Powers */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#14204A]">
                  Individual Powers
                </div>
                <div className="border border-[#1B2A5E]/12 rounded-[4px] divide-y divide-[#1B2A5E]/10">
                  {POWER_FIELD_DEFINITIONS.filter((p) =>
                    p.applicableTo.includes(
                      editingUser.category as GovernedUserType
                    )
                  ).map((power) => (
                    <label
                      key={power.key}
                      className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-[#F8FAFD] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#14204A]">
                          {power.label}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A] truncate">
                          {power.description}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={userDraft.powers[power.key]}
                        onChange={(e) =>
                          setUserDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  powers: {
                                    ...prev.powers,
                                    [power.key]: e.target.checked,
                                  },
                                }
                              : prev
                          )
                        }
                        className="w-4 h-4 accent-[#1B2A5E] shrink-0 cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Numeric Limits */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Max Order Value ({currency === 'INR' ? '₹' : '$'})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={userDraft.limitations.maxOrderValue}
                    onChange={(e) =>
                      setUserDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              limitations: {
                                ...prev.limitations,
                                maxOrderValue: Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                ),
                              },
                            }
                          : prev
                      )
                    }
                    className="arcline-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Max Line Items
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={userDraft.limitations.maxLineItemsPerOrder}
                    onChange={(e) =>
                      setUserDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              limitations: {
                                ...prev.limitations,
                                maxLineItemsPerOrder: Math.max(
                                  0,
                                  Math.min(500, Math.round(Number(e.target.value) || 0))
                                ),
                              },
                            }
                          : prev
                      )
                    }
                    className="arcline-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                    Max Discount (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={userDraft.limitations.maxDiscountPct}
                    onChange={(e) =>
                      setUserDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              limitations: {
                                ...prev.limitations,
                                maxDiscountPct: Math.max(
                                  0,
                                  Math.min(100, Number(e.target.value) || 0)
                                ),
                              },
                            }
                          : prev
                      )
                    }
                    className="arcline-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center justify-between gap-2 px-3 py-2 border border-[#1B2A5E]/12 rounded-[4px] text-xs cursor-pointer">
                  <span>Allow Bulk Exports</span>
                  <input
                    type="checkbox"
                    checked={userDraft.limitations.allowBulkExports}
                    onChange={(e) =>
                      setUserDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              limitations: {
                                ...prev.limitations,
                                allowBulkExports: e.target.checked,
                              },
                            }
                          : prev
                      )
                    }
                    className="w-4 h-4 accent-[#1B2A5E] cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 px-3 py-2 border border-[#1B2A5E]/12 rounded-[4px] text-xs cursor-pointer">
                  <span>Allow Voucher Print / Share</span>
                  <input
                    type="checkbox"
                    checked={userDraft.limitations.allowVoucherPrintShare}
                    onChange={(e) =>
                      setUserDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              limitations: {
                                ...prev.limitations,
                                allowVoucherPrintShare: e.target.checked,
                              },
                            }
                          : prev
                      )
                    }
                    className="w-4 h-4 accent-[#1B2A5E] cursor-pointer"
                  />
                </label>
              </div>

              <label className="flex items-start justify-between gap-3 p-3 border border-[#1B2A5E]/15 rounded-[4px] bg-[#F8FAFD] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#14204A]">
                    Hide Prices, Rates &amp; Values in Printed &amp; Exported Reports
                  </div>
                  <div className="text-[11px] text-[#5C6B8A] mt-0.5">
                    Force quantity-only PDF, Excel, CSV, statements, and printed vouchers for this user.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(userDraft.limitations.hideRatesAndValuesInReports)}
                  onChange={(e) =>
                    setUserDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            limitations: {
                              ...prev.limitations,
                              hideRatesAndValuesInReports: e.target.checked,
                            },
                          }
                        : prev
                    )
                  }
                  className="w-4 h-4 accent-[#C8102E] mt-0.5 cursor-pointer shrink-0"
                />
              </label>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Override Notes
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={userDraft.notes}
                  onChange={(e) =>
                    setUserDraft((prev) =>
                      prev ? { ...prev, notes: e.target.value } : prev
                    )
                  }
                  placeholder="Reason for custom power or limitation…"
                  className="arcline-input w-full px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#1B2A5E]/12 bg-[#F4F6FA] flex items-center justify-between gap-3">
              {editingUser.userOverride ? (
                <button
                  type="button"
                  disabled={savingUserOverride}
                  onClick={async () => {
                    await onResetPolicy(editingUser.userOverride!);
                    setEditingUser(null);
                    setUserDraft(null);
                  }}
                  className="text-xs font-medium text-rose-700 hover:underline cursor-pointer"
                >
                  Remove Custom Override
                </button>
              ) : (
                <span className="text-[11px] text-[#5C6B8A]">
                  Saves as personal override for {editingUser.email}
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(null);
                    setUserDraft(null);
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingUserOverride}
                  onClick={handleSaveUserOverride}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  {savingUserOverride ? 'Saving…' : 'Save User Policy'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: ADD / EDIT MANAGER OR STAFF ROLE ASSIGNMENT                */}
      {/* ================================================================= */}
      {staffModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/40 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setStaffModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitStaffModal}
            className="w-full max-w-md bg-white border border-[#1B2A5E]/18 rounded-[6px] shadow-[0_16px_40px_rgba(20,32,74,0.16)] overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#F4F6FA] border-b border-[#1B2A5E]/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#C8102E]" />
                <h3 className="text-sm font-semibold text-[#14204A]">
                  {editingExistingStaffEmail
                    ? 'Edit Staff / Manager Role'
                    : 'Provision Manager or Staff Account'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {staffModalError && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 rounded text-rose-800">
                  {staffModalError}
                </div>
              )}

              <div>
                <label className="block font-medium text-[#14204A] mb-1">
                  Google Sign-In Email
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingExistingStaffEmail)}
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="arcline-input w-full px-3 py-2 font-mono disabled:bg-[#EDF1F8]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#14204A] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="e.g. Rajesh Verma"
                  className="arcline-input w-full px-3 py-2"
                />
              </div>

              <UsernameInput
                value={staffUsername}
                onChange={setStaffUsername}
                sourceName={staffName}
                label="Username (@mention)"
                placeholder="e.g. rajesh.verma"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#14204A] mb-1">
                    Assigned Role
                  </label>
                  <select
                    value={staffRoleValue}
                    onChange={(e) => setStaffRoleValue(e.target.value as StaffRole)}
                    className="arcline-input w-full px-2.5 py-2"
                  >
                    <option value="admin">Manager (Admin)</option>
                    <option value="data_operator">Staff (Data Operator)</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#14204A] mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    value={staffDept}
                    onChange={(e) => setStaffDept(e.target.value)}
                    placeholder="Sales / Dispatch / Looms"
                    className="arcline-input w-full px-2.5 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#14204A] mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={staffNotes}
                  onChange={(e) => setStaffNotes(e.target.value)}
                  placeholder="Optional scope notes"
                  className="arcline-input w-full px-3 py-2"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={staffActive}
                  onChange={(e) => setStaffActive(e.target.checked)}
                  className="w-4 h-4 accent-[#1B2A5E]"
                />
                <span className="font-medium text-[#14204A]">
                  Active account (allow immediate sign-in)
                </span>
              </label>

              {editingExistingStaffEmail &&
                editingExistingStaffEmail.toLowerCase() !==
                  BOOTSTRAPPED_ADMIN_EMAIL && (
                  <div className="pt-2 border-t border-[#1B2A5E]/10">
                    <button
                      type="button"
                      onClick={async () => {
                        const existing = staffRoles.find(
                          (s) =>
                            s.email.toLowerCase() ===
                            editingExistingStaffEmail.toLowerCase()
                        );
                        if (existing) {
                          await onDeleteStaffRole(existing);
                          setStaffModalOpen(false);
                        }
                      }}
                      className="text-rose-700 hover:underline font-medium cursor-pointer"
                    >
                      Revoke &amp; delete this staff assignment
                    </button>
                  </div>
                )}
            </div>

            <div className="px-5 py-3 bg-[#F4F6FA] border-t border-[#1B2A5E]/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setStaffModalOpen(false)}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStaff}
                className="btn-primary px-4 py-1.5 text-xs"
              >
                <Lock className="w-3.5 h-3.5" />
                {savingStaff ? 'Saving…' : 'Save Role Assignment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
