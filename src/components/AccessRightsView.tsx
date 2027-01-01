import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Lock,
  Mail,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  ACCESS_PERMISSION_MATRIX,
  ALL_USER_ROLES,
  BOOTSTRAPPED_ADMIN_EMAIL,
  getRolePermissions,
  getRoleTextClass,
  isValidEmailAddress,
  Party,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  STAFF_ROLES,
  StaffRole,
  StaffRoleAssignment,
  UpsertStaffRoleInput,
  UserProfile,
  UserRole,
} from '../types';
import { UsernameInput } from './MentionComposer';

interface AccessRightsViewProps {
  currentUserRole: UserRole;
  currentUserEmail: string;
  staffRoles: StaffRoleAssignment[];
  workspaceUsers: UserProfile[];
  parties: Party[];
  onUpsertStaffRole: (input: UpsertStaffRoleInput) => Promise<void>;
  onToggleStaffActive: (
    assignment: StaffRoleAssignment,
    active: boolean
  ) => Promise<void>;
  onDeleteStaffRole: (assignment: StaffRoleAssignment) => Promise<void>;
  onSendStaffInvite?: (assignment: StaffRoleAssignment) => void;
  onNavigateToParties: () => void;
}

type AccessTab = 'directory' | 'matrix' | 'users';

const DEPARTMENT_SUGGESTIONS = [
  'Executive & Ownership',
  'Sales & Order Desk',
  'Dispatch & Godown',
  'Accounts & GST Billing',
  'Production & Loom Floor',
  'CRM & Party Support',
];

export const AccessRightsView: React.FC<AccessRightsViewProps> = ({
  currentUserRole,
  currentUserEmail,
  staffRoles,
  workspaceUsers,
  parties,
  onUpsertStaffRole,
  onToggleStaffActive,
  onDeleteStaffRole,
  onSendStaffInvite,
  onNavigateToParties,
}) => {
  const perms = getRolePermissions(currentUserRole);

  const [activeTab, setActiveTab] = useState<AccessTab>('directory');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | StaffRole>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<StaffRoleAssignment | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<StaffRoleAssignment | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const assignableRoles: StaffRole[] = perms.isSuperAdmin
    ? ['super_admin', 'admin', 'data_operator']
    : ['data_operator'];

  const [form, setForm] = useState<UpsertStaffRoleInput>({
    email: '',
    displayName: '',
    username: '',
    role: perms.isSuperAdmin ? 'admin' : 'data_operator',
    active: true,
    department: 'Sales & Order Desk',
    notes: '',
  });

  const stats = useMemo(() => {
    const superAdmins = staffRoles.filter(
      (s) => s.role === 'super_admin' && s.active
    ).length;
    const admins = staffRoles.filter(
      (s) => s.role === 'admin' && s.active
    ).length;
    const operators = staffRoles.filter(
      (s) => s.role === 'data_operator' && s.active
    ).length;
    const portalClients = parties.filter(
      (p) => p.portalEnabled && Boolean(p.portalGmail)
    ).length;

    return {
      superAdmins: Math.max(superAdmins, 1),
      admins,
      operators,
      portalClients,
      suspended: staffRoles.filter((s) => !s.active).length,
    };
  }, [staffRoles, parties]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffRoles.filter((entry) => {
      if (roleFilter !== 'ALL' && entry.role !== roleFilter) return false;
      if (!q) return true;
      return (
        entry.email.toLowerCase().includes(q) ||
        entry.displayName.toLowerCase().includes(q) ||
        (entry.username || '').toLowerCase().includes(q) ||
        (entry.department || '').toLowerCase().includes(q) ||
        ROLE_LABELS[entry.role].toLowerCase().includes(q)
      );
    });
  }, [staffRoles, search, roleFilter]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspaceUsers.filter((u) => {
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        ROLE_LABELS[u.role].toLowerCase().includes(q)
      );
    });
  }, [workspaceUsers, search]);

  const staffByEmail = useMemo(() => {
    const map = new Map<string, StaffRoleAssignment>();
    staffRoles.forEach((s) => map.set(s.email.toLowerCase(), s));
    return map;
  }, [staffRoles]);

  function canModifyTarget(target: StaffRoleAssignment): boolean {
    if (target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) return false;
    if (perms.isSuperAdmin) return true;
    return perms.isAdminOrAbove && target.role === 'data_operator';
  }

  function openAddModal(prefill?: { email?: string; displayName?: string; username?: string }) {
    setEditingEntry(null);
    setFormError(null);
    setForm({
      email: prefill?.email || '',
      displayName: prefill?.displayName || '',
      username: prefill?.username || '',
      role: perms.isSuperAdmin ? 'admin' : 'data_operator',
      active: true,
      department: perms.isSuperAdmin ? 'Sales & Order Desk' : 'Dispatch & Godown',
      notes: '',
    });
    setModalOpen(true);
  }

  function openEditModal(entry: StaffRoleAssignment) {
    if (!canModifyTarget(entry)) return;
    setEditingEntry(entry);
    setFormError(null);
    setForm({
      email: entry.email,
      displayName: entry.displayName,
      username: entry.username || '',
      role: entry.role,
      active: entry.active,
      department: entry.department || '',
      notes: entry.notes || '',
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleanEmail = form.email.trim().toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      setFormError('Enter a valid Google / Gmail email address.');
      return;
    }
    if (!form.displayName.trim()) {
      setFormError('Enter the staff member full name.');
      return;
    }
    if (cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL && form.role !== 'super_admin') {
      setFormError('The primary root Super Admin account cannot be demoted.');
      return;
    }
    if (!assignableRoles.includes(form.role)) {
      setFormError(
        'Your current role only permits provisioning Data Operator accounts.'
      );
      return;
    }

    setSaving(true);
    try {
      await onUpsertStaffRole({
        ...form,
        email: cleanEmail,
        displayName: form.displayName.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save staff access rights.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(entry: StaffRoleAssignment) {
    if (!canModifyTarget(entry)) return;
    setBusyId(entry.id);
    try {
      await onToggleStaffActive(entry, !entry.active);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await onDeleteStaffRole(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* 4-Tier Role Hierarchy Overview Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="arcline-surface p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Tier 1 · Super Admin
            </span>
            <ShieldCheck className="w-4 h-4 text-[#C8102E]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-[#14204A] tabular-nums">
              {stats.superAdmins}
            </span>
            <span className="text-[11px] text-[#C8102E] font-medium">
              Full Root Control
            </span>
          </div>
        </div>

        <div className="arcline-surface p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Tier 2 · Admin
            </span>
            <Shield className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-[#14204A] tabular-nums">
              {stats.admins}
            </span>
            <span className="text-[11px] text-emerald-700 font-medium">
              Ops &amp; Operators
            </span>
          </div>
        </div>

        <div className="arcline-surface p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Tier 3 · Data Operator
            </span>
            <UserCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-[#14204A] tabular-nums">
              {stats.operators}
            </span>
            <span className="text-[11px] text-amber-700 font-medium">
              Floor &amp; Data Entry
            </span>
          </div>
        </div>

        <div className="arcline-surface p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
              Tier 4 · Client Portal
            </span>
            <Users className="w-4 h-4 text-[#5C6B8A]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-[#14204A] tabular-nums">
              {stats.portalClients}
            </span>
            <button
              type="button"
              onClick={onNavigateToParties}
              className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
            >
              Manage Parties →
            </button>
          </div>
        </div>
      </div>

      {/* Main Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="arcline-segmented self-start">
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={activeTab === 'directory' ? 'arcline-tab-active' : 'arcline-tab'}
          >
            Staff Access Registry ({staffRoles.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('matrix')}
            className={activeTab === 'matrix' ? 'arcline-tab-active' : 'arcline-tab'}
          >
            Role Hierarchy Matrix
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={activeTab === 'users' ? 'arcline-tab-active' : 'arcline-tab'}
          >
            Signed-In Accounts ({workspaceUsers.length})
          </button>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {activeTab !== 'matrix' && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8792A4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, role..."
                className="arcline-input pl-8 pr-3 py-1.5 text-xs w-56"
              />
            </div>
          )}

          {activeTab === 'directory' && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | StaffRole)}
              className="arcline-input px-3 py-1.5 text-xs"
            >
              <option value="ALL">All Staff Roles</option>
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => openAddModal()}
            className="btn-primary px-3.5 py-1.5 text-xs shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {perms.isSuperAdmin ? 'Assign Staff Role' : 'Add Data Operator'}
            </span>
          </button>
        </div>
      </div>

      {/* Role Authority Scope Notice for Admin */}
      {!perms.isSuperAdmin && (
        <div className="arcline-surface px-4 py-3 flex items-start gap-3 text-xs text-[#44537A]">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            Signed in as <strong className="text-[#14204A]">Admin</strong>. You can
            onboard, suspend, and remove <strong className="text-[#14204A]">Data Operator</strong>{' '}
            accounts and manage <strong className="text-[#14204A]">Client Portal</strong>{' '}
            Gmail links under Parties. Managing Admin or Super Admin roles requires{' '}
            <strong className="text-[#14204A]">Super Admin</strong> authority.
          </div>
        </div>
      )}

      {/* TAB 1: Staff Role Directory */}
      {activeTab === 'directory' && (
        <div className="arcline-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D8E0EE] bg-[#FAFBFD] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">Google Email</th>
                  <th className="py-3 px-4">Assigned Tier</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Access Status</th>
                  <th className="py-3 px-4">Assigned By</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E0EE] text-xs">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 px-4 text-center text-[#5C6B8A]"
                    >
                      No staff access assignments match your filter. Click{' '}
                      <strong className="text-[#14204A]">
                        {perms.isSuperAdmin ? 'Assign Staff Role' : 'Add Data Operator'}
                      </strong>{' '}
                      to grant workspace access by Google email.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((entry) => {
                    const isRoot =
                      entry.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                    const isSelf =
                      entry.email.toLowerCase() === currentUserEmail.toLowerCase();
                    const editable = canModifyTarget(entry);
                    const isBusy = busyId === entry.id;

                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-[#FAFBFD] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#14204A] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{entry.displayName}</span>
                            {entry.username && (
                              <span className="font-mono text-[11px] font-medium text-[#A51931]">
                                @{entry.username}
                              </span>
                            )}
                            {isSelf && (
                              <span className="text-[10px] font-mono text-[#5C6B8A]">
                                (You)
                              </span>
                            )}
                          </div>
                          {entry.notes && (
                            <div className="text-[11px] text-[#5C6B8A] truncate max-w-[240px]">
                              {entry.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#2D3B63]">
                          {entry.email}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${getRoleTextClass(entry.role)}`}
                          >
                            {ROLE_LABELS[entry.role]}
                          </span>
                          {isRoot && (
                            <div className="text-[10px] text-[#5C6B8A] flex items-center gap-1 mt-0.5">
                              <Lock className="w-2.5 h-2.5" />
                              Protected Root
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[#44537A]">
                          {entry.department || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={
                              entry.active
                                ? 'text-emerald-700 font-medium'
                                : 'text-rose-700 font-medium'
                            }
                          >
                            {entry.active ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#5C6B8A]">
                          {entry.assignedByEmail || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {editable ? (
                              <>
                                {onSendStaffInvite &&
                                  isValidEmailAddress(entry.email) && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => onSendStaffInvite(entry)}
                                      className="btn-secondary px-2.5 py-1 text-[11px] text-[#1B2A5E]"
                                      title={`Send Gmail portal invitation to ${entry.email}`}
                                    >
                                      <Mail className="w-3 h-3" />
                                      Invite
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openEditModal(entry)}
                                  className="btn-secondary px-2.5 py-1 text-[11px]"
                                  title="Edit role & details"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleToggleActive(entry)}
                                  className="btn-secondary px-2.5 py-1 text-[11px]"
                                  title={
                                    entry.active
                                      ? 'Suspend staff access'
                                      : 'Reactivate staff access'
                                  }
                                >
                                  {entry.active ? (
                                    <>
                                      <UserMinus className="w-3 h-3 text-amber-600" />
                                      Suspend
                                    </>
                                  ) : (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600" />
                                      Activate
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDelete(entry)}
                                  className="btn-danger px-2 py-1 text-[11px]"
                                  title="Revoke and remove staff record"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-[#8792A4] inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" />
                                {isRoot ? 'Root Locked' : 'Super Admin Only'}
                              </span>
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

      {/* TAB 2: 4-Tier Permission Matrix */}
      {activeTab === 'matrix' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {ALL_USER_ROLES.map((r, idx) => (
              <div key={r} className="arcline-surface p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold ${getRoleTextClass(r)}`}>
                    {ROLE_LABELS[r]}
                  </span>
                  <span className="text-[11px] font-mono text-[#5C6B8A]">
                    Level {4 - idx}
                  </span>
                </div>
                <p className="text-xs text-[#44537A] leading-relaxed">
                  {ROLE_DESCRIPTIONS[r]}
                </p>
              </div>
            ))}
          </div>

          <div className="arcline-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-[#D8E0EE] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#14204A]">
                  Server-Enforced Capability Matrix
                </h2>
                <p className="text-xs text-[#5C6B8A]">
                  Every permission below is enforced both in Firestore Security Rules and in the workspace UI.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#D8E0EE] bg-[#FAFBFD] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4">Capability</th>
                    <th className="py-3 px-4">Super Admin</th>
                    <th className="py-3 px-4">Admin</th>
                    <th className="py-3 px-4">Data Operator</th>
                    <th className="py-3 px-4">Client</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E0EE] text-xs">
                  {ACCESS_PERMISSION_MATRIX.map((row) => (
                    <tr key={`${row.module}-${row.capability}`} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4 font-medium text-[#2D3B63] whitespace-nowrap">
                        {row.module}
                      </td>
                      <td className="py-3 px-4 text-[#14204A]">{row.capability}</td>
                      <td className="py-3 px-4 font-medium text-[#C8102E] whitespace-nowrap">
                        {row.super_admin}
                      </td>
                      <td
                        className={`py-3 px-4 font-medium whitespace-nowrap ${
                          row.admin === 'No' ? 'text-[#8A96B3]' : 'text-emerald-700'
                        }`}
                      >
                        {row.admin}
                      </td>
                      <td
                        className={`py-3 px-4 font-medium whitespace-nowrap ${
                          row.data_operator === 'No'
                            ? 'text-[#8A96B3]'
                            : row.data_operator === 'Read Only'
                            ? 'text-[#44537A]'
                            : 'text-amber-700'
                        }`}
                      >
                        {row.data_operator}
                      </td>
                      <td
                        className={`py-3 px-4 whitespace-nowrap ${
                          row.client === 'No' ? 'text-[#8A96B3]' : 'text-[#44537A]'
                        }`}
                      >
                        {row.client}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Signed-In Accounts Directory */}
      {activeTab === 'users' && (
        <div className="arcline-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D8E0EE] bg-[#FAFBFD] text-[11px] font-medium uppercase tracking-wider text-[#5C6B8A]">
                  <th className="py-3 px-4">Display Name</th>
                  <th className="py-3 px-4">Account Email</th>
                  <th className="py-3 px-4">Last Session Role</th>
                  <th className="py-3 px-4">Staff Registry Match</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E0EE] text-xs">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 px-4 text-center text-[#5C6B8A]"
                    >
                      No signed-in user profiles found.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const staffRecord = staffByEmail.get(u.email.toLowerCase());
                    const isRoot =
                      u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                    return (
                      <tr key={u.uid} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4 font-medium text-[#14204A]">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span>{u.displayName}</span>
                            {u.username && (
                              <span className="font-mono text-[11px] font-medium text-[#A51931]">
                                @{u.username}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#2D3B63]">
                          {u.email}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`font-semibold ${getRoleTextClass(u.role)}`}>
                            {ROLE_LABELS[u.role]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#44537A]">
                          {isRoot ? (
                            <span className="text-[#C8102E] font-medium">
                              Root Super Admin
                            </span>
                          ) : staffRecord ? (
                            <span>
                              {ROLE_LABELS[staffRecord.role]} ·{' '}
                              {staffRecord.active ? 'Active' : 'Suspended'}
                            </span>
                          ) : (
                            <span className="text-[#8A96B3]">
                              Not in Staff Registry (Client)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isRoot ? (
                              <span className="text-[11px] text-[#8792A4]">
                                Protected
                              </span>
                            ) : staffRecord ? (
                              canModifyTarget(staffRecord) ? (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(staffRecord)}
                                  className="btn-secondary px-2.5 py-1 text-[11px]"
                                >
                                  Manage Role
                                </button>
                              ) : (
                                <span className="text-[11px] text-[#8792A4]">
                                  Super Admin Only
                                </span>
                              )
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  openAddModal({
                                    email: u.email,
                                    displayName: u.displayName,
                                    username: u.username,
                                  })
                                }
                                className="btn-secondary px-2.5 py-1 text-[11px]"
                              >
                                Grant Staff Role
                              </button>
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

      {/* Add / Edit Staff Role Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="arcline-surface w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#14204A]">
                  {editingEntry ? 'Edit Staff Access Rights' : 'Assign Staff Access Rights'}
                </h3>
                <p className="text-xs text-[#5C6B8A] mt-0.5">
                  Staff members receive this role automatically when signing in with Google.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Google Email Address *
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingEntry)}
                  value={form.email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="operator.name@gmail.com"
                  className="arcline-input w-full px-3 py-2 text-xs font-mono disabled:bg-[#EDF1F8] disabled:text-[#5C6B8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.displayName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, displayName: e.target.value }))
                  }
                  placeholder="e.g., Rajesh Sharma"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
              </div>

              <UsernameInput
                value={form.username || ''}
                onChange={(val) => setForm((prev) => ({ ...prev, username: val }))}
                sourceName={form.displayName}
                label="Username (@mention)"
                placeholder="e.g. rajesh.sharma"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Access Role Tier *
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        role: e.target.value as StaffRole,
                      }))
                    }
                    className="arcline-input w-full px-3 py-2 text-xs"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Department
                  </label>
                  <input
                    type="text"
                    list="staff-departments-list"
                    value={form.department}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, department: e.target.value }))
                    }
                    placeholder="Dispatch & Godown"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                  <datalist id="staff-departments-list">
                    {DEPARTMENT_SUGGESTIONS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#F4F6FA] border border-[#D8E0EE] text-[11px] text-[#44537A] leading-relaxed">
                <strong className={getRoleTextClass(form.role)}>
                  {ROLE_LABELS[form.role]}:
                </strong>{' '}
                {ROLE_DESCRIPTIONS[form.role]}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Internal Notes (optional)
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Shift, branch, or access remarks"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#2D3B63] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, active: e.target.checked }))
                  }
                  className="rounded border-[#C6D2E6] text-[#C8102E] focus:ring-[#C8102E]"
                />
                <span>Active workspace access enabled immediately</span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#D8E0EE]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary px-3.5 py-2 text-xs"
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
                    : editingEntry
                    ? 'Save Changes'
                    : 'Grant Access'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="arcline-surface w-full max-w-sm p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#14204A]">
                Revoke Staff Access?
              </h3>
              <p className="text-xs text-[#44537A] leading-relaxed">
                Removing{' '}
                <strong className="text-[#14204A]">
                  {confirmDelete.displayName}
                </strong>{' '}
                (<span className="font-mono">{confirmDelete.email}</span>) immediately
                revokes their{' '}
                <strong>{ROLE_LABELS[confirmDelete.role]}</strong> permissions in
                Firestore.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={handleConfirmDelete}
                className="btn-danger px-3.5 py-1.5 text-xs"
              >
                {busyId === confirmDelete.id ? 'Revoking...' : 'Revoke Access'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
