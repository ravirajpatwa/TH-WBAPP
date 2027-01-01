import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BaleMovement,
  CreateDutyAssignmentInput,
  DUTY_CATEGORIES,
  DUTY_LINKED_MODULES,
  DUTY_PRIORITIES,
  DUTY_ROLE_TAG_META,
  DUTY_ROLE_TAGS,
  DUTY_SHIFTS,
  DUTY_STATUSES,
  DutyAssignment,
  DutyCategory,
  DutyLinkedModule,
  DutyPrefillContext,
  DutyPriority,
  DutyRoleTag,
  DutyShift,
  DutyStatus,
  DutyTaggedAssignee,
  formatDutyNumber,
  getDutyPriorityTextClass,
  getDutyStatusTextClass,
  getRolePermissions,
  GlobalCounter,
  LoomRecord,
  ManufacturingUnitConfig,
  MasterRecord,
  PackingSlip,
  PurchaseEntry,
  SalesOrder,
  StaffRoleAssignment,
  TRANSPORTERS,
  UserProfile,
  UserRole,
  WarpBeam,
} from '../types';
import { MentionInput } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';

interface DirectoryCandidate {
  id: string;
  name: string;
  roleTag: DutyRoleTag;
  sourceType: 'master' | 'staff' | 'manual';
  sourceId?: string;
  email?: string;
  phone?: string;
  metaLabel?: string;
}

interface DutyAssignmentViewProps {
  role: UserRole;
  currentUserName: string;
  currentUserEmail: string;
  companyTitle: string;
  counter: GlobalCounter;
  duties: DutyAssignment[];
  masterRecords: MasterRecord[];
  staffRoles: StaffRoleAssignment[];
  workspaceUsers: UserProfile[];
  manufacturingUnits: ManufacturingUnitConfig[];
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  looms: LoomRecord[];
  warpBeams: WarpBeam[];
  purchases: PurchaseEntry[];
  prefillContext?: DutyPrefillContext | null;
  onClearPrefillContext?: () => void;
  onCreateDuty: (input: CreateDutyAssignmentInput) => Promise<DutyAssignment>;
  onUpdateDuty: (
    existing: DutyAssignment,
    input: CreateDutyAssignmentInput
  ) => Promise<void>;
  onUpdateDutyStatus: (
    existing: DutyAssignment,
    nextStatus: DutyStatus,
    completionNotes?: string
  ) => Promise<void>;
  onDeleteDuty: (duty: DutyAssignment) => Promise<void>;
  onOpenLinkedRecord?: (
    module: DutyLinkedModule,
    refId: string,
    refNumber: string
  ) => void;
  onNotify?: (message: string, tone?: 'info' | 'error') => void;
  openNewSignal?: number;
  onClearOpenNewSignal?: () => void;
  focusDutyId?: string | null;
  onClearFocusDuty?: () => void;
  mentionParticipants?: MentionParticipant[];
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function makeCandidateKey(roleTag: DutyRoleTag, name: string): string {
  return `${roleTag}::${name.trim().toLowerCase()}`;
}

export const DutyAssignmentView: React.FC<DutyAssignmentViewProps> = ({
  role,
  currentUserName,
  currentUserEmail,
  companyTitle,
  counter,
  duties,
  masterRecords,
  staffRoles,
  workspaceUsers,
  manufacturingUnits,
  orders,
  packingSlips,
  baleMovements,
  looms,
  warpBeams,
  purchases,
  prefillContext,
  onClearPrefillContext,
  onCreateDuty,
  onUpdateDuty,
  onUpdateDutyStatus,
  onDeleteDuty,
  onOpenLinkedRecord,
  onNotify,
  openNewSignal,
  onClearOpenNewSignal,
  focusDutyId,
  onClearFocusDuty,
  mentionParticipants = [],
}) => {
  const perms = getRolePermissions(role);
  const todayIso = getTodayIso();
  const cleanUserEmail = (currentUserEmail || '').trim().toLowerCase();
  const cleanUserName = (currentUserName || '').trim().toLowerCase();

  // Simplified Filter & View state
  const [viewMode, setViewMode] = useState<'list' | 'by-role'>('list');
  const [roleFilter, setRoleFilter] = useState<'ALL' | DutyRoleTag>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | DutyStatus>('OPEN');
  const [shiftFilter, setShiftFilter] = useState<'ALL' | DutyShift>('ALL');
  const [myDutiesOnly, setMyDutiesOnly] = useState(false);
  const [search, setSearch] = useState('');

  // Inspect Slide-Over state
  const [selectedDutyId, setSelectedDutyId] = useState<string | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [completionNoteDraft, setCompletionNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Deep-link jump from BlackBerry Red Asterisk notification straight to a Duty
  useEffect(() => {
    if (!focusDutyId) return;
    const hit = duties.find((d) => d.id === focusDutyId);
    if (hit) {
      setStatusFilter('ALL');
      setSearch('');
      setSelectedDutyId(hit.id);
      onClearFocusDuty?.();
    }
  }, [focusDutyId, duties, onClearFocusDuty]);

  // Assign / Edit Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingDuty, setEditingDuty] = useState<DutyAssignment | null>(null);
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [title, setTitle] = useState('');
  const [dutyCategory, setDutyCategory] = useState<DutyCategory>('Sales & Dispatch');
  const [dutyDate, setDutyDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState(todayIso);
  const [shift, setShift] = useState<DutyShift>('Day Shift');
  const [priority, setPriority] = useState<DutyPriority>('Normal');
  const [status, setStatus] = useState<DutyStatus>('Assigned');
  const [locationOrUnit, setLocationOrUnit] = useState('');
  const [linkedModule, setLinkedModule] = useState<DutyLinkedModule>('None');
  const [linkedRefId, setLinkedRefId] = useState('');
  const [linkedRefNumber, setLinkedRefNumber] = useState('');
  const [taggedAssignees, setTaggedAssignees] = useState<DutyTaggedAssignee[]>([]);
  const [instructions, setInstructions] = useState('');
  const [completionNotes, setCompletionNotes] = useState('');

  // Picker state inside drawer
  const [activeTagRole, setActiveTagRole] = useState<DutyRoleTag>('Supervisor');
  const [candidateSearch, setCandidateSearch] = useState('');
  const [manualName, setManualName] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Build unified directory candidates grouped by the 4 role tags
  const candidatesByRole = useMemo(() => {
    const grouped: Record<DutyRoleTag, DirectoryCandidate[]> = {
      Supervisor: [],
      Admin: [],
      Employee: [],
      Transporter: [],
    };
    const seen = new Set<string>();

    const pushCandidate = (c: DirectoryCandidate) => {
      const cleanName = c.name.trim();
      if (!cleanName) return;
      const key = makeCandidateKey(c.roleTag, cleanName);
      if (seen.has(key)) return;
      seen.add(key);
      grouped[c.roleTag].push({ ...c, name: cleanName });
    };

    for (const sr of staffRoles) {
      if (!sr.active) continue;
      if (sr.role === 'super_admin' || sr.role === 'admin') {
        pushCandidate({
          id: `staff_${sr.id}`,
          name: sr.displayName || sr.email,
          roleTag: 'Admin',
          sourceType: 'staff',
          sourceId: sr.id,
          email: sr.email,
          metaLabel: sr.department || (sr.role === 'super_admin' ? 'Super Admin' : 'Admin'),
        });
      } else if (sr.role === 'data_operator') {
        pushCandidate({
          id: `staff_${sr.id}`,
          name: sr.displayName || sr.email,
          roleTag: 'Employee',
          sourceType: 'staff',
          sourceId: sr.id,
          email: sr.email,
          metaLabel: sr.department || 'Staff',
        });
      }
    }

    for (const u of workspaceUsers) {
      if (u.role === 'super_admin' || u.role === 'admin') {
        pushCandidate({
          id: `usr_${u.uid}`,
          name: u.displayName || u.email,
          roleTag: 'Admin',
          sourceType: 'staff',
          sourceId: u.uid,
          email: u.email,
          metaLabel: u.role === 'super_admin' ? 'Super Admin' : 'Admin',
        });
      } else if (u.role === 'data_operator') {
        pushCandidate({
          id: `usr_${u.uid}`,
          name: u.displayName || u.email,
          roleTag: 'Employee',
          sourceType: 'staff',
          sourceId: u.uid,
          email: u.email,
          metaLabel: 'Staff',
        });
      }
    }

    if (perms.isAdminOrAbove && currentUserName.trim()) {
      pushCandidate({
        id: `self_${cleanUserEmail || 'admin'}`,
        name: currentUserName,
        roleTag: 'Admin',
        sourceType: 'staff',
        email: cleanUserEmail,
        metaLabel: role === 'super_admin' ? 'Super Admin' : 'Admin',
      });
    }

    for (const m of masterRecords) {
      if (m.status !== 'Active') continue;
      const email = (m.portalEmail || m.email || '').trim().toLowerCase();
      const metaLabel = [m.code, m.designation || m.department || m.category]
        .filter(Boolean)
        .slice(0, 2)
        .join(' · ');

      if (m.category === 'Supervisor' || m.category === 'Manager') {
        pushCandidate({
          id: `mst_sup_${m.id}`,
          name: m.name,
          roleTag: 'Supervisor',
          sourceType: 'master',
          sourceId: m.id,
          email,
          phone: m.phone,
          metaLabel: metaLabel || m.category,
        });
        if (
          m.portalRole === 'admin' ||
          m.portalRole === 'super_admin' ||
          m.category === 'Manager'
        ) {
          pushCandidate({
            id: `mst_adm_${m.id}`,
            name: m.name,
            roleTag: 'Admin',
            sourceType: 'master',
            sourceId: m.id,
            email,
            phone: m.phone,
            metaLabel: metaLabel || 'Manager',
          });
        }
      } else if (
        m.category === 'Employee' ||
        m.category === 'Staff' ||
        m.category === 'Loom Operator' ||
        m.category === 'Warper'
      ) {
        pushCandidate({
          id: `mst_emp_${m.id}`,
          name: m.name,
          roleTag: 'Employee',
          sourceType: 'master',
          sourceId: m.id,
          email,
          phone: m.phone,
          metaLabel: metaLabel || m.category,
        });
      } else if (m.category === 'Transport' || m.category === 'Carrier') {
        pushCandidate({
          id: `mst_trp_${m.id}`,
          name: m.name,
          roleTag: 'Transporter',
          sourceType: 'master',
          sourceId: m.id,
          email,
          phone: m.phone,
          metaLabel: metaLabel || m.category,
        });
      }
    }

    for (const unit of manufacturingUnits) {
      if (unit.supervisorName?.trim()) {
        pushCandidate({
          id: `unit_sup_${unit.id}`,
          name: unit.supervisorName.trim(),
          roleTag: 'Supervisor',
          sourceType: 'manual',
          metaLabel: `${unit.unitCode} · ${unit.plantName}`,
        });
      }
    }

    for (const tName of TRANSPORTERS) {
      pushCandidate({
        id: `trp_std_${tName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        name: tName,
        roleTag: 'Transporter',
        sourceType: 'manual',
        metaLabel: 'Carrier',
      });
    }

    for (const tag of DUTY_ROLE_TAGS) {
      grouped[tag].sort((a, b) => a.name.localeCompare(b.name));
    }

    return grouped;
  }, [
    staffRoles,
    workspaceUsers,
    masterRecords,
    manufacturingUnits,
    perms.isAdminOrAbove,
    currentUserName,
    cleanUserEmail,
    role,
  ]);

  const locationSuggestions = useMemo(() => {
    const list: string[] = [
      'Dispatch Bay',
      'Godown G1',
      'Godown G2',
      'Warping Shed',
      'Admin Office',
    ];
    for (const u of manufacturingUnits) {
      list.push(`${u.unitKey} — ${u.plantName}`);
    }
    return list;
  }, [manufacturingUnits]);

  const isDutyMine = (duty: DutyAssignment): boolean => {
    if (
      cleanUserEmail &&
      duty.taggedEmails.some((e) => e.toLowerCase() === cleanUserEmail)
    ) {
      return true;
    }
    if (
      cleanUserName &&
      duty.taggedAssignees.some(
        (a) => a.name.trim().toLowerCase() === cleanUserName
      )
    ) {
      return true;
    }
    return false;
  };

  // Prefill support (e.g., from Sales Order Drawer -> "Assign Duty")
  useEffect(() => {
    if (!prefillContext) return;
    setEditingDuty(null);
    setTitle(prefillContext.title || '');
    setDutyCategory(prefillContext.dutyCategory || 'Sales & Dispatch');
    setDutyDate(todayIso);
    setDueDate(todayIso);
    setShift('Day Shift');
    setPriority(prefillContext.priority || 'Normal');
    setStatus('Assigned');
    setLocationOrUnit(prefillContext.locationOrUnit || '');
    setLinkedModule(prefillContext.linkedModule || 'None');
    setLinkedRefId(prefillContext.linkedRefId || '');
    setLinkedRefNumber(prefillContext.linkedRefNumber || '');
    setInstructions(prefillContext.instructions || '');
    setCompletionNotes('');
    setFormError(null);
    setCandidateSearch('');
    setManualName('');
    setShowAdvancedFields(
      Boolean(
        (prefillContext.linkedModule && prefillContext.linkedModule !== 'None') ||
          prefillContext.locationOrUnit
      )
    );

    const initialTags: DutyTaggedAssignee[] = [];
    if (prefillContext.suggestedTransporterName?.trim()) {
      const matched = candidatesByRole.Transporter.find(
        (c) =>
          c.name.toLowerCase() ===
          prefillContext.suggestedTransporterName!.trim().toLowerCase()
      );
      initialTags.push({
        id: matched?.id || `trp_prefill_${Date.now()}`,
        name: matched?.name || prefillContext.suggestedTransporterName.trim(),
        roleTag: 'Transporter',
        sourceType: matched?.sourceType || 'manual',
        sourceId: matched?.sourceId || '',
        email: matched?.email || '',
        phone: matched?.phone || '',
        note: '',
      });
    }
    setTaggedAssignees(initialTags);
    setActiveTagRole('Supervisor');
    setDrawerOpen(true);
    onClearPrefillContext?.();
  }, [prefillContext, candidatesByRole.Transporter, onClearPrefillContext, todayIso]);

  const selectedDuty = useMemo(
    () => duties.find((d) => d.id === selectedDutyId) || null,
    [duties, selectedDutyId]
  );

  useEffect(() => {
    if (selectedDuty) {
      setCompletionNoteDraft(selectedDuty.completionNotes || '');
      setConfirmDeleteId(null);
    }
  }, [selectedDuty?.id]);

  // Lightweight inline summary counts
  const summary = useMemo(() => {
    const activeOpen = duties.filter(
      (d) => d.status === 'Assigned' || d.status === 'In Progress' || d.status === 'On Hold'
    );
    const completed = duties.filter((d) => d.status === 'Completed').length;
    const urgentOrOverdue = activeOpen.filter(
      (d) => d.priority === 'Urgent' || (d.dueDate && d.dueDate < todayIso)
    ).length;
    const myOpen = activeOpen.filter(isDutyMine).length;
    return {
      total: duties.length,
      open: activeOpen.length,
      urgentOrOverdue,
      completed,
      myOpen,
    };
  }, [duties, todayIso, cleanUserEmail, cleanUserName]);

  const hasActiveFilter =
    roleFilter !== 'ALL' ||
    statusFilter !== 'OPEN' ||
    shiftFilter !== 'ALL' ||
    myDutiesOnly ||
    search.trim().length > 0;

  // Filtered list
  const filteredDuties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return duties.filter((d) => {
      if (myDutiesOnly && !isDutyMine(d)) return false;
      if (roleFilter !== 'ALL' && !d.taggedRoleTags.includes(roleFilter)) return false;
      if (statusFilter === 'OPEN') {
        if (d.status === 'Completed' || d.status === 'Cancelled') return false;
      } else if (statusFilter !== 'ALL' && d.status !== statusFilter) {
        return false;
      }
      if (shiftFilter !== 'ALL' && d.shift !== shiftFilter) return false;
      if (!q) return true;
      return (
        d.dutyNumber.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.dutyCategory.toLowerCase().includes(q) ||
        d.locationOrUnit.toLowerCase().includes(q) ||
        d.linkedRefNumber.toLowerCase().includes(q) ||
        d.instructions.toLowerCase().includes(q) ||
        d.taggedAssignees.some(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            a.roleTag.toLowerCase().includes(q)
        )
      );
    });
  }, [duties, myDutiesOnly, roleFilter, statusFilter, shiftFilter, search, cleanUserEmail, cleanUserName]);

  // By-Role grouping
  const rosterByRole = useMemo(() => {
    const map: Record<
      DutyRoleTag,
      Array<{
        name: string;
        duties: DutyAssignment[];
      }>
    > = {
      Supervisor: [],
      Admin: [],
      Employee: [],
      Transporter: [],
    };

    const lookup = new Map<string, { name: string; duties: DutyAssignment[] }>();
    for (const duty of filteredDuties) {
      for (const a of duty.taggedAssignees) {
        const key = `${a.roleTag}::${a.name.trim().toLowerCase()}`;
        let entry = lookup.get(key);
        if (!entry) {
          entry = { name: a.name, duties: [] };
          lookup.set(key, entry);
          map[a.roleTag].push(entry);
        }
        entry.duties.push(duty);
      }
    }

    for (const rt of DUTY_ROLE_TAGS) {
      map[rt].sort((a, b) => b.duties.length - a.duties.length || a.name.localeCompare(b.name));
    }
    return map;
  }, [filteredDuties]);

  // Linked ERP reference options
  const linkedRefOptions = useMemo(() => {
    switch (linkedModule) {
      case 'Sales Order':
        return orders.slice(0, 80).map((o) => ({
          id: o.id,
          ref: o.globalOrderNumber,
          label: `${o.globalOrderNumber} — ${o.partyName}`,
        }));
      case 'Packing Slip':
        return packingSlips.slice(0, 80).map((ps) => ({
          id: ps.id,
          ref: ps.serialNumber,
          label: `${ps.serialNumber} — ${ps.partyName}`,
        }));
      case 'Bale Movement':
        return baleMovements.slice(0, 80).map((bm) => ({
          id: bm.id,
          ref: bm.baleNumber,
          label: `Bale ${bm.baleNumber} — ${bm.partyName || bm.quality}`,
        }));
      case 'Loom':
        return looms.slice(0, 120).map((l) => ({
          id: l.id,
          ref: l.loomNumber,
          label: `${l.unit} · Loom ${l.loomNumber}`,
        }));
      case 'Warp Beam':
        return warpBeams.slice(0, 80).map((b) => ({
          id: b.id,
          ref: b.beamNumber,
          label: `${b.beamNumber} (${b.millUnit})`,
        }));
      case 'Purchase':
        return purchases.slice(0, 80).map((p) => ({
          id: p.id,
          ref: p.entryNumber,
          label: `${p.entryNumber} — ${p.vendorName}`,
        }));
      default:
        return [];
    }
  }, [linkedModule, orders, packingSlips, baleMovements, looms, warpBeams, purchases]);

  function openNewDrawer(defaultRoleTab: DutyRoleTag = 'Supervisor') {
    setEditingDuty(null);
    setTitle('');
    setDutyCategory('Sales & Dispatch');
    setDutyDate(todayIso);
    setDueDate(todayIso);
    setShift('Day Shift');
    setPriority('Normal');
    setStatus('Assigned');
    setLocationOrUnit('');
    setLinkedModule('None');
    setLinkedRefId('');
    setLinkedRefNumber('');
    setTaggedAssignees([]);
    setInstructions('');
    setCompletionNotes('');
    setActiveTagRole(defaultRoleTab);
    setCandidateSearch('');
    setManualName('');
    setShowAdvancedFields(false);
    setFormError(null);
    setDrawerOpen(true);
  }

  useEffect(() => {
    if (openNewSignal && openNewSignal > 0 && perms.isStaff) {
      openNewDrawer('Supervisor');
      onClearOpenNewSignal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewSignal, perms.isStaff]);

  function openEditDrawer(duty: DutyAssignment) {
    setEditingDuty(duty);
    setTitle(duty.title);
    setDutyCategory(duty.dutyCategory);
    setDutyDate(duty.dutyDate || todayIso);
    setDueDate(duty.dueDate || '');
    setShift(duty.shift);
    setPriority(duty.priority);
    setStatus(duty.status);
    setLocationOrUnit(duty.locationOrUnit || '');
    setLinkedModule(duty.linkedModule || 'None');
    setLinkedRefId(duty.linkedRefId || '');
    setLinkedRefNumber(duty.linkedRefNumber || '');
    setTaggedAssignees(duty.taggedAssignees.map((a) => ({ ...a })));
    setInstructions(duty.instructions || '');
    setCompletionNotes(duty.completionNotes || '');
    setActiveTagRole(duty.taggedRoleTags[0] || 'Supervisor');
    setCandidateSearch('');
    setManualName('');
    setShowAdvancedFields(
      Boolean(
        duty.locationOrUnit ||
          (duty.linkedModule && duty.linkedModule !== 'None') ||
          duty.completionNotes
      )
    );
    setFormError(null);
    setDrawerOpen(true);
  }

  function toggleTagCandidate(candidate: DirectoryCandidate) {
    const key = makeCandidateKey(candidate.roleTag, candidate.name);
    setTaggedAssignees((prev) => {
      const exists = prev.some(
        (item) => makeCandidateKey(item.roleTag, item.name) === key
      );
      if (exists) {
        return prev.filter(
          (item) => makeCandidateKey(item.roleTag, item.name) !== key
        );
      }
      if (prev.length >= 25) {
        setFormError('Maximum 25 people allowed per duty.');
        return prev;
      }
      return [
        ...prev,
        {
          id: candidate.id,
          name: candidate.name,
          roleTag: candidate.roleTag,
          sourceType: candidate.sourceType,
          sourceId: candidate.sourceId || '',
          email: candidate.email || '',
          phone: candidate.phone || '',
          note: '',
        },
      ];
    });
  }

  function handleAddManualTag() {
    const clean = manualName.trim();
    if (!clean) return;
    const key = makeCandidateKey(activeTagRole, clean);
    if (
      taggedAssignees.some(
        (item) => makeCandidateKey(item.roleTag, item.name) === key
      )
    ) {
      setManualName('');
      return;
    }
    if (taggedAssignees.length >= 25) {
      setFormError('Maximum 25 people allowed per duty.');
      return;
    }
    setTaggedAssignees((prev) => [
      ...prev,
      {
        id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        roleTag: activeTagRole,
        sourceType: 'manual',
        sourceId: '',
        email: '',
        phone: '',
        note: '',
      },
    ]);
    setManualName('');
    setFormError(null);
  }

  function removeTaggedAssignee(idx: number) {
    setTaggedAssignees((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Enter what needs to be done.');
      return;
    }
    if (taggedAssignees.length === 0) {
      setFormError('Tag at least one person.');
      return;
    }

    const payload: CreateDutyAssignmentInput = {
      title: title.trim(),
      dutyCategory,
      dutyDate: dutyDate || todayIso,
      dueDate: dueDate || '',
      shift,
      priority,
      status,
      locationOrUnit: locationOrUnit.trim(),
      linkedModule,
      linkedRefId: linkedModule === 'None' ? '' : linkedRefId.trim(),
      linkedRefNumber: linkedModule === 'None' ? '' : linkedRefNumber.trim(),
      taggedAssignees,
      instructions: instructions.trim(),
      completionNotes: completionNotes.trim(),
    };

    setSaving(true);
    try {
      if (editingDuty) {
        await onUpdateDuty(editingDuty, payload);
      } else {
        await onCreateDuty(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save duty.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickStatus(
    duty: DutyAssignment,
    nextStatus: DutyStatus,
    notesOverride?: string
  ) {
    setStatusBusyId(duty.id);
    try {
      await onUpdateDutyStatus(duty, nextStatus, notesOverride);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Failed to update status.',
        'error'
      );
    } finally {
      setStatusBusyId(null);
    }
  }

  async function handleDelete(duty: DutyAssignment) {
    setStatusBusyId(duty.id);
    try {
      await onDeleteDuty(duty);
      if (selectedDutyId === duty.id) setSelectedDutyId(null);
      setConfirmDeleteId(null);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Failed to delete duty.',
        'error'
      );
    } finally {
      setStatusBusyId(null);
    }
  }

  function handleCopyWhatsAppDuty(duty: DutyAssignment) {
    const taggedLines = DUTY_ROLE_TAGS.map((rt) => {
      const members = duty.taggedAssignees.filter((a) => a.roleTag === rt);
      if (members.length === 0) return null;
      return `• *${rt}*: ${members.map((m) => m.name).join(', ')}`;
    })
      .filter(Boolean)
      .join('\n');

    const refLine =
      duty.linkedModule !== 'None' && duty.linkedRefNumber
        ? `\nRef: ${duty.linkedModule} *${duty.linkedRefNumber}*`
        : '';
    const locLine = duty.locationOrUnit ? `\nLocation: ${duty.locationOrUnit}` : '';
    const text = `*${companyTitle} — Duty (${duty.dutyNumber})*\n*${duty.title}*\nShift: ${duty.shift} | Due: ${
      duty.dueDate || duty.dutyDate
    } | Status: *${duty.status}*${locLine}${refLine}\n\n*Assigned To:*\n${taggedLines}${
      duty.instructions ? `\n\nNotes:\n${duty.instructions}` : ''
    }`;
    navigator.clipboard?.writeText(text);
    onNotify?.(`Copied ${duty.dutyNumber} for WhatsApp.`);
  }

  const nextPreviewNumber = formatDutyNumber(counter.nextGlobalSeq, counter.prefix);

  const visibleCandidates = useMemo(() => {
    const list = candidatesByRole[activeTagRole] || [];
    const q = candidateSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.metaLabel || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
    );
  }, [candidatesByRole, activeTagRole, candidateSearch]);

  const taggedKeySet = useMemo(
    () =>
      new Set(
        taggedAssignees.map((a) => makeCandidateKey(a.roleTag, a.name))
      ),
    [taggedAssignees]
  );

  const canModifySelectedDuty =
    selectedDuty &&
    (perms.isAdminOrAbove ||
      (selectedDuty.status !== 'Completed' && selectedDuty.status !== 'Cancelled'));

  return (
    <div className="space-y-4">
      {/* Compact Header Strip: Quick Counts + View Toggle + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('OPEN');
              setMyDutiesOnly(false);
            }}
            className={`inline-flex items-baseline gap-1.5 cursor-pointer transition-colors ${
              statusFilter === 'OPEN' && !myDutiesOnly
                ? 'text-[#14204A] font-semibold'
                : 'text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            <span className="font-mono tabular-nums text-base font-bold text-[#14204A]">
              {summary.open}
            </span>
            <span>Open</span>
          </button>

          <span className="text-[#C6D2E6]" aria-hidden="true">
            ·
          </span>

          <button
            type="button"
            onClick={() => {
              setMyDutiesOnly((prev) => !prev);
              setStatusFilter('OPEN');
            }}
            className={`inline-flex items-baseline gap-1.5 cursor-pointer transition-colors ${
              myDutiesOnly
                ? 'text-[#C8102E] font-semibold'
                : 'text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            <span className="font-mono tabular-nums text-base font-bold">
              {summary.myOpen}
            </span>
            <span>Mine</span>
          </button>

          {summary.urgentOrOverdue > 0 && (
            <>
              <span className="text-[#C6D2E6]" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-baseline gap-1.5 text-rose-700">
                <span className="font-mono tabular-nums text-base font-bold">
                  {summary.urgentOrOverdue}
                </span>
                <span>Urgent / Overdue</span>
              </span>
            </>
          )}

          <span className="text-[#C6D2E6]" aria-hidden="true">
            ·
          </span>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('Completed');
              setMyDutiesOnly(false);
            }}
            className={`inline-flex items-baseline gap-1.5 cursor-pointer transition-colors ${
              statusFilter === 'Completed'
                ? 'text-[#6f9954] font-semibold'
                : 'text-[#5C6B8A] hover:text-[#14204A]'
            }`}
          >
            <span className="font-mono tabular-nums text-base font-bold text-[#6f9954]">
              {summary.completed}
            </span>
            <span>Done</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-0.5 bg-[#EDF1F8] p-0.5 rounded-[4px] border border-[#D8E0EE]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 text-xs font-display font-medium rounded-[3px] whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === 'list'
                  ? 'bg-white text-[#14204A]'
                  : 'text-[#44537A] hover:text-[#14204A]'
              }`}
            >
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-role')}
              className={`px-3 py-1.5 text-xs font-display font-medium rounded-[3px] whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === 'by-role'
                  ? 'bg-white text-[#14204A]'
                  : 'text-[#44537A] hover:text-[#14204A]'
              }`}
            >
              By Role
            </button>
          </div>

          <button
            type="button"
            onClick={() => openNewDrawer('Supervisor')}
            className="btn-primary px-4 py-2 text-xs whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Assign Duty</span>
          </button>
        </div>
      </div>

      {/* Single-Row Filter Bar */}
      <div className="arcline-surface p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search duty, person, or ref..."
            className="arcline-input w-full pl-9 pr-8 py-1.5 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A96B3] hover:text-[#14204A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | DutyRoleTag)}
            className="arcline-input px-2.5 py-1.5 text-xs"
          >
            <option value="ALL">All Roles</option>
            {DUTY_ROLE_TAGS.map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'ALL' | 'OPEN' | DutyStatus)
            }
            className="arcline-input px-2.5 py-1.5 text-xs"
          >
            <option value="OPEN">Open Only</option>
            <option value="ALL">All Statuses</option>
            {DUTY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by shift"
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value as 'ALL' | DutyShift)}
            className="arcline-input px-2.5 py-1.5 text-xs"
          >
            <option value="ALL">All Shifts</option>
            {DUTY_SHIFTS.map((sh) => (
              <option key={sh} value={sh}>
                {sh}
              </option>
            ))}
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setRoleFilter('ALL');
                setStatusFilter('OPEN');
                setShiftFilter('ALL');
                setMyDutiesOnly(false);
                setSearch('');
              }}
              className="text-xs text-[#5C6B8A] hover:text-[#14204A] px-2 py-1 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      {filteredDuties.length === 0 ? (
        <div className="arcline-surface p-10 text-center space-y-2.5">
          <div className="font-display text-base font-semibold text-[#14204A]">
            {duties.length === 0 ? 'No duties yet' : 'No matching duties'}
          </div>
          <p className="text-xs text-[#5C6B8A] max-w-sm mx-auto">
            {duties.length === 0
              ? 'Assign a duty and tag a Supervisor, Admin, Employee, or Transporter.'
              : 'Try changing the status, role, or search filter.'}
          </p>
          <div className="pt-2 flex items-center justify-center gap-2">
            {duties.length > 0 && statusFilter === 'OPEN' && (
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className="btn-secondary px-3.5 py-2 text-xs"
              >
                Show All ({duties.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => openNewDrawer('Supervisor')}
              className="btn-primary px-4 py-2 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Assign Duty</span>
            </button>
          </div>
        </div>
      ) : viewMode === 'list' ? (
        <div className="arcline-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D8E0EE] bg-[#F8FAFD] text-[11px] font-display font-semibold text-[#5C6B8A]">
                  <th className="py-2.5 px-4">Duty</th>
                  <th className="py-2.5 px-4">Task</th>
                  <th className="py-2.5 px-4">Assigned To</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF7] text-xs">
                {filteredDuties.map((duty) => {
                  const isOverdue =
                    duty.status !== 'Completed' &&
                    duty.status !== 'Cancelled' &&
                    Boolean(duty.dueDate) &&
                    duty.dueDate < todayIso;
                  const canEditRow =
                    perms.isAdminOrAbove ||
                    (duty.status !== 'Completed' && duty.status !== 'Cancelled');

                  return (
                    <tr
                      key={duty.id}
                      onClick={() => setSelectedDutyId(duty.id)}
                      className="hover:bg-[#F8FAFD] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#14204A] tabular-nums">
                          {duty.dutyNumber}
                        </div>
                        <div
                          className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                            isOverdue ? 'text-rose-700 font-semibold' : 'text-[#5C6B8A]'
                          }`}
                        >
                          {duty.dueDate || duty.dutyDate}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top max-w-md">
                        <div className="font-medium text-[#14204A] leading-snug">
                          {duty.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#5C6B8A] flex flex-wrap items-center gap-x-1.5">
                          <span>{duty.shift}</span>
                          {duty.locationOrUnit && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{duty.locationOrUnit}</span>
                            </>
                          )}
                          {duty.linkedModule !== 'None' && duty.linkedRefNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[#C8102E]">
                                {duty.linkedRefNumber}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top max-w-sm">
                        <div className="space-y-0.5">
                          {DUTY_ROLE_TAGS.map((rt) => {
                            const members = duty.taggedAssignees.filter(
                              (a) => a.roleTag === rt
                            );
                            if (members.length === 0) return null;
                            return (
                              <div key={rt} className="text-[11px] leading-snug">
                                <span
                                  className={`font-semibold ${DUTY_ROLE_TAG_META[rt].textClass}`}
                                >
                                  {rt}:{' '}
                                </span>
                                <span className="text-[#14204A]">
                                  {members.map((m) => m.name).join(', ')}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div
                          className={`font-medium ${getDutyStatusTextClass(
                            duty.status
                          )}`}
                        >
                          {duty.status}
                        </div>
                        {(duty.priority === 'Urgent' || duty.priority === 'High') && (
                          <div
                            className={`mt-0.5 text-[11px] ${getDutyPriorityTextClass(
                              duty.priority
                            )}`}
                          >
                            {duty.priority}
                          </div>
                        )}
                      </td>

                      <td
                        className="py-3 px-4 align-top text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {duty.status === 'Assigned' && (
                            <button
                              type="button"
                              disabled={statusBusyId === duty.id}
                              onClick={() => handleQuickStatus(duty, 'In Progress')}
                              className="px-2.5 py-1 text-[11px] font-medium border border-[#D8E0EE] bg-white text-[#C8102E] hover:border-[#C8102E] rounded-[3px] transition-colors cursor-pointer"
                            >
                              Start
                            </button>
                          )}
                          {(duty.status === 'Assigned' ||
                            duty.status === 'In Progress' ||
                            duty.status === 'On Hold') && (
                            <button
                              type="button"
                              disabled={statusBusyId === duty.id}
                              onClick={() => handleQuickStatus(duty, 'Completed')}
                              className="px-2.5 py-1 text-[11px] font-medium border border-[#6f9954]/40 bg-[#6f9954]/10 text-[#4B7034] hover:border-[#6f9954] rounded-[3px] transition-colors cursor-pointer"
                            >
                              Done
                            </button>
                          )}
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => openEditDrawer(duty)}
                              title="Edit duty"
                              aria-label="Edit duty"
                              className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-[3px] hover:bg-[#E8EEF7] transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyWhatsAppDuty(duty)}
                            title="Copy for WhatsApp"
                            aria-label="Copy for WhatsApp"
                            className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-[3px] hover:bg-[#E8EEF7] transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Simplified By-Role Columns */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {DUTY_ROLE_TAGS.map((rt) => {
            const rosterPeople = rosterByRole[rt];
            return (
              <div key={rt} className="arcline-surface flex flex-col overflow-hidden">
                <div className="px-4 py-3 border-b border-[#D8E0EE] flex items-center justify-between gap-2 bg-[#F8FAFD]">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-sm font-semibold text-[#14204A]">
                      {rt}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                      {rosterPeople.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewDrawer(rt)}
                    className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
                  >
                    + Assign
                  </button>
                </div>

                <div className="divide-y divide-[#E8EEF7] flex-1">
                  {rosterPeople.length === 0 ? (
                    <div className="p-6 text-xs text-[#8A96B3] text-center">
                      No {rt.toLowerCase()} duties
                    </div>
                  ) : (
                    rosterPeople.map((person) => (
                      <div key={person.name} className="p-3.5 space-y-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium text-xs text-[#14204A] truncate">
                            {person.name}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A] shrink-0">
                            {person.duties.length}
                          </span>
                        </div>
                        <div className="divide-y divide-[#E8EEF7] border-t border-[#E8EEF7]">
                          {person.duties.map((duty) => (
                            <button
                              key={`${person.name}_${duty.id}`}
                              type="button"
                              onClick={() => setSelectedDutyId(duty.id)}
                              className="w-full py-2 text-left hover:bg-[#F8FAFD] transition-colors cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-mono text-[#5C6B8A]">
                                  {duty.dutyNumber}
                                </span>
                                <span
                                  className={`font-medium ${getDutyStatusTextClass(
                                    duty.status
                                  )}`}
                                >
                                  {duty.status}
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs text-[#14204A] line-clamp-2">
                                {duty.title}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Simplified Duty Detail Slide-Over */}
      {selectedDuty && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1B2A5E]/35">
          <div className="flex-1" onClick={() => setSelectedDutyId(null)} />
          <div className="w-full max-w-lg bg-white h-full border-l border-[#D8E0EE] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-start justify-between gap-4 bg-[#F8FAFD]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-mono text-[#5C6B8A]">
                  <span className="font-semibold text-[#14204A]">
                    {selectedDuty.dutyNumber}
                  </span>
                  <span>·</span>
                  <span className={getDutyStatusTextClass(selectedDuty.status)}>
                    {selectedDuty.status}
                  </span>
                  <span>·</span>
                  <span className={getDutyPriorityTextClass(selectedDuty.priority)}>
                    {selectedDuty.priority}
                  </span>
                </div>
                <h2 className="mt-1 font-display text-lg font-bold text-[#14204A] leading-snug">
                  {selectedDuty.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDutyId(null)}
                aria-label="Close details"
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-[4px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Compact Metadata Summary */}
              <div className="grid grid-cols-2 gap-3 pb-4 border-b border-[#E8EEF7]">
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Shift & Date</div>
                  <div className="mt-0.5 font-medium text-[#14204A]">
                    {selectedDuty.shift} · {selectedDuty.dueDate || selectedDuty.dutyDate}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C6B8A]">Category / Unit</div>
                  <div className="mt-0.5 font-medium text-[#14204A]">
                    {selectedDuty.locationOrUnit || selectedDuty.dutyCategory}
                  </div>
                </div>
              </div>

              {/* Linked Record (only if present) */}
              {selectedDuty.linkedModule !== 'None' && selectedDuty.linkedRefNumber && (
                <div className="p-3 bg-[#F8FAFD] border border-[#D8E0EE] rounded-[4px] flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-[#5C6B8A]">
                      Linked {selectedDuty.linkedModule}
                    </div>
                    <div className="font-mono font-semibold text-[#14204A]">
                      {selectedDuty.linkedRefNumber}
                    </div>
                  </div>
                  {onOpenLinkedRecord && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenLinkedRecord(
                          selectedDuty.linkedModule,
                          selectedDuty.linkedRefId,
                          selectedDuty.linkedRefNumber
                        );
                        setSelectedDutyId(null);
                      }}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open</span>
                    </button>
                  )}
                </div>
              )}

              {/* Assigned Team */}
              <div className="space-y-2">
                <div className="text-[11px] font-medium text-[#5C6B8A]">
                  Assigned Team ({selectedDuty.taggedAssignees.length})
                </div>
                <div className="divide-y divide-[#E8EEF7] border-y border-[#E8EEF7]">
                  {selectedDuty.taggedAssignees.map((m) => (
                    <div
                      key={m.id}
                      className="py-2 flex items-baseline justify-between gap-2"
                    >
                      <div>
                        <span className="font-medium text-[#14204A]">{m.name}</span>
                        {m.note && (
                          <span className="ml-2 text-[11px] text-[#5C6B8A]">
                            — {m.note}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-medium shrink-0 ${
                          DUTY_ROLE_TAG_META[m.roleTag].textClass
                        }`}
                      >
                        {m.roleTag}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Instructions */}
              {selectedDuty.instructions && (
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-[#5C6B8A]">Notes</div>
                  <div className="p-3 bg-[#F8FAFD] border border-[#D8E0EE] rounded-[4px] text-[#14204A] whitespace-pre-wrap leading-relaxed">
                    {selectedDuty.instructions}
                  </div>
                </div>
              )}

              {/* Quick Status Update */}
              <div className="space-y-2.5 pt-4 border-t border-[#E8EEF7]">
                <div className="text-[11px] font-medium text-[#5C6B8A]">
                  Update Status
                </div>
                {canModifySelectedDuty ? (
                  <>
                    <input
                      type="text"
                      value={completionNoteDraft}
                      onChange={(e) => setCompletionNoteDraft(e.target.value)}
                      placeholder="Optional handover or completion note..."
                      className="arcline-input w-full px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedDuty.status !== 'In Progress' && (
                        <button
                          type="button"
                          disabled={statusBusyId === selectedDuty.id}
                          onClick={() =>
                            handleQuickStatus(
                              selectedDuty,
                              'In Progress',
                              completionNoteDraft
                            )
                          }
                          className="btn-secondary px-3 py-1.5 text-xs"
                        >
                          In Progress
                        </button>
                      )}
                      {selectedDuty.status !== 'Completed' && (
                        <button
                          type="button"
                          disabled={statusBusyId === selectedDuty.id}
                          onClick={() =>
                            handleQuickStatus(
                              selectedDuty,
                              'Completed',
                              completionNoteDraft
                            )
                          }
                          className="px-3.5 py-1.5 text-xs font-display font-medium bg-[#6f9954] text-white hover:bg-[#5c8243] rounded-[3px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark Done</span>
                        </button>
                      )}
                      {selectedDuty.status !== 'On Hold' && (
                        <button
                          type="button"
                          disabled={statusBusyId === selectedDuty.id}
                          onClick={() =>
                            handleQuickStatus(
                              selectedDuty,
                              'On Hold',
                              completionNoteDraft
                            )
                          }
                          className="btn-secondary px-3 py-1.5 text-xs text-rose-700"
                        >
                          On Hold
                        </button>
                      )}
                      {perms.isAdminOrAbove &&
                        selectedDuty.status !== 'Assigned' && (
                          <button
                            type="button"
                            disabled={statusBusyId === selectedDuty.id}
                            onClick={() =>
                              handleQuickStatus(
                                selectedDuty,
                                'Assigned',
                                completionNoteDraft
                              )
                            }
                            className="btn-secondary px-3 py-1.5 text-xs"
                          >
                            Reopen
                          </button>
                        )}
                    </div>
                  </>
                ) : (
                  <div className="text-[#44537A]">
                    Finalized ({selectedDuty.status})
                    {selectedDuty.completedBy ? ` by ${selectedDuty.completedBy}` : ''}.
                    {selectedDuty.completionNotes && (
                      <div className="mt-1 text-[#14204A]">
                        Note: {selectedDuty.completionNotes}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyWhatsAppDuty(selectedDuty)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
                {canModifySelectedDuty && (
                  <button
                    type="button"
                    onClick={() => openEditDrawer(selectedDuty)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>

              {perms.isAdminOrAbove &&
                (confirmDeleteId === selectedDuty.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={statusBusyId === selectedDuty.id}
                      onClick={() => handleDelete(selectedDuty)}
                      className="px-3 py-1.5 text-xs font-medium bg-rose-700 text-white rounded-[3px] hover:bg-rose-800 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedDuty.id)}
                    className="p-2 text-[#5C6B8A] hover:text-rose-700 rounded-[4px] hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Delete duty"
                    aria-label="Delete duty"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Streamlined Assign / Edit Duty Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1B2A5E]/40">
          <div className="flex-1" onClick={() => !saving && setDrawerOpen(false)} />
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl bg-white h-full border-l border-[#D8E0EE] flex flex-col shadow-xl"
          >
            <div className="px-6 py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-4">
              <div>
                <div className="font-mono text-[11px] text-[#5C6B8A]">
                  {editingDuty ? editingDuty.dutyNumber : nextPreviewNumber}
                </div>
                <h2 className="font-display text-lg font-bold text-[#14204A]">
                  {editingDuty ? 'Edit Duty' : 'Assign Duty'}
                </h2>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setDrawerOpen(false)}
                aria-label="Close drawer"
                className="p-1.5 text-[#5C6B8A] hover:text-[#14204A] rounded-[4px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-[4px]">
                  {formError}
                </div>
              )}

              {/* 1. Duty Title */}
              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Duty Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Load 12 bales for SO-1003 & collect LR copy"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
              </div>

              {/* 2. Quick Schedule Row: Due Date + Shift + Priority */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="arcline-input w-full px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Shift
                  </label>
                  <select
                    value={shift}
                    onChange={(e) => setShift(e.target.value as DutyShift)}
                    className="arcline-input w-full px-2.5 py-2 text-xs"
                  >
                    {DUTY_SHIFTS.map((sh) => (
                      <option key={sh} value={sh}>
                        {sh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as DutyPriority)}
                    className="arcline-input w-full px-2.5 py-2 text-xs"
                  >
                    {DUTY_PRIORITIES.map((pr) => (
                      <option key={pr} value={pr}>
                        {pr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Simple Role & People Tagger */}
              <div className="border border-[#D8E0EE] rounded-[4px] overflow-hidden">
                <div className="grid grid-cols-4 border-b border-[#D8E0EE] bg-[#F8FAFD]">
                  {DUTY_ROLE_TAGS.map((rt) => {
                    const active = activeTagRole === rt;
                    const count = taggedAssignees.filter(
                      (a) => a.roleTag === rt
                    ).length;
                    return (
                      <button
                        key={rt}
                        type="button"
                        onClick={() => {
                          setActiveTagRole(rt);
                          setCandidateSearch('');
                        }}
                        className={`py-2 px-2 text-xs font-display border-b-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-[#14204A] font-semibold border-[#C8102E]'
                            : 'border-transparent text-[#44537A] hover:text-[#14204A]'
                        }`}
                      >
                        <span>{rt}</span>
                        {count > 0 && (
                          <span className="ml-1 font-mono text-[10px] text-[#C8102E]">
                            ({count})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="p-3 space-y-2.5 bg-white">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#8A96B3] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={candidateSearch}
                      onChange={(e) => setCandidateSearch(e.target.value)}
                      placeholder={`Search ${activeTagRole.toLowerCase()}...`}
                      className="arcline-input w-full pl-9 pr-3 py-1.5 text-xs"
                    />
                  </div>

                  <div className="max-h-36 overflow-y-auto border border-[#E8EEF7] rounded-[3px] divide-y divide-[#E8EEF7]">
                    {visibleCandidates.length === 0 ? (
                      <div className="p-3 text-center text-[11px] text-[#8A96B3]">
                        No matching {activeTagRole.toLowerCase()} found.
                      </div>
                    ) : (
                      visibleCandidates.map((cand) => {
                        const isSelected = taggedKeySet.has(
                          makeCandidateKey(cand.roleTag, cand.name)
                        );
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => toggleTagCandidate(cand)}
                            className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected ? 'bg-[#F8FAFD]' : 'hover:bg-[#F8FAFD]'
                            }`}
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span
                                className={`w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'bg-[#C8102E] border-[#C8102E] text-white'
                                    : 'border-[#C6D2E6] bg-white'
                                }`}
                              >
                                {isSelected && <Check className="w-3 h-3" />}
                              </span>
                              <span className="font-medium text-[#14204A] truncate">
                                {cand.name}
                              </span>
                            </div>
                            {cand.metaLabel && (
                              <span className="text-[11px] text-[#5C6B8A] truncate max-w-[140px]">
                                {cand.metaLabel}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Quick custom name add */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={120}
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddManualTag();
                        }
                      }}
                      placeholder={`Add custom ${activeTagRole.toLowerCase()} name...`}
                      className="arcline-input flex-1 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualTag}
                      disabled={!manualName.trim()}
                      className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                {/* Selected people compact list */}
                {taggedAssignees.length > 0 && (
                  <div className="border-t border-[#D8E0EE] bg-[#F8FAFD] px-3 py-2.5 flex flex-wrap gap-1.5">
                    {taggedAssignees.map((assignee, idx) => (
                      <span
                        key={`${assignee.roleTag}_${assignee.name}_${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#D8E0EE] rounded-[3px] text-[11px]"
                      >
                        <span className="font-medium text-[#14204A]">
                          {assignee.name}
                        </span>
                        <span
                          className={`text-[10px] ${
                            DUTY_ROLE_TAG_META[assignee.roleTag].textClass
                          }`}
                        >
                          {assignee.roleTag}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeTaggedAssignee(idx)}
                          aria-label={`Remove ${assignee.name}`}
                          className="text-[#5C6B8A] hover:text-rose-700 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Notes */}
              <div>
                <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                  Instructions / Notes (Optional · type @ to alert staff)
                </label>
                {mentionParticipants.length > 0 ? (
                  <MentionInput
                    value={instructions}
                    onChange={setInstructions}
                    participants={mentionParticipants}
                    multiline
                    rows={2}
                    maxLength={1200}
                    popupPlacement="top"
                    placeholder="Any key details, bale count, or instructions… type @ to tag colleagues"
                    ariaLabel="Duty instructions with @mentions"
                    className="arcline-input w-full px-3 py-2 pr-8 text-xs"
                  />
                ) : (
                  <textarea
                    rows={2}
                    maxLength={1200}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Any key details, bale count, or instructions..."
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                )}
              </div>

              {/* Collapsible Optional Fields */}
              <div className="border-t border-[#E8EEF7] pt-3">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFields((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#44537A] hover:text-[#14204A] cursor-pointer"
                >
                  {showAdvancedFields ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>More options (Category, Location, Linked Record)</span>
                </button>

                {showAdvancedFields && (
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                          Category
                        </label>
                        <select
                          value={dutyCategory}
                          onChange={(e) =>
                            setDutyCategory(e.target.value as DutyCategory)
                          }
                          className="arcline-input w-full px-2.5 py-2 text-xs"
                        >
                          {DUTY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                          Location / Unit
                        </label>
                        <input
                          type="text"
                          list="duty-location-suggestions"
                          maxLength={100}
                          value={locationOrUnit}
                          onChange={(e) => setLocationOrUnit(e.target.value)}
                          placeholder="e.g. Unit 1, Godown G1"
                          className="arcline-input w-full px-2.5 py-2 text-xs"
                        />
                        <datalist id="duty-location-suggestions">
                          {locationSuggestions.map((loc) => (
                            <option key={loc} value={loc} />
                          ))}
                        </datalist>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                          Link to Module
                        </label>
                        <select
                          value={linkedModule}
                          onChange={(e) => {
                            setLinkedModule(e.target.value as DutyLinkedModule);
                            setLinkedRefId('');
                            setLinkedRefNumber('');
                          }}
                          className="arcline-input w-full px-2.5 py-2 text-xs"
                        >
                          {DUTY_LINKED_MODULES.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      {linkedModule !== 'None' ? (
                        <div>
                          <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                            Select {linkedModule}
                          </label>
                          <select
                            value={linkedRefId}
                            onChange={(e) => {
                              const chosen = linkedRefOptions.find(
                                (o) => o.id === e.target.value
                              );
                              setLinkedRefId(e.target.value);
                              setLinkedRefNumber(chosen?.ref || '');
                            }}
                            className="arcline-input w-full px-2.5 py-2 text-xs"
                          >
                            <option value="">-- Select --</option>
                            {linkedRefOptions.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                            Status
                          </label>
                          <select
                            value={status}
                            onChange={(e) =>
                              setStatus(e.target.value as DutyStatus)
                            }
                            className="arcline-input w-full px-2.5 py-2 text-xs"
                          >
                            {DUTY_STATUSES.filter(
                              (st) => perms.isAdminOrAbove || st !== 'Cancelled'
                            ).map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {editingDuty && (
                      <div>
                        <label className="block text-xs font-medium text-[#2D3B63] mb-1">
                          Handover / Completion Note
                        </label>
                        <input
                          type="text"
                          maxLength={600}
                          value={completionNotes}
                          onChange={(e) => setCompletionNotes(e.target.value)}
                          placeholder="Optional completion note..."
                          className="arcline-input w-full px-3 py-2 text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDrawerOpen(false)}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary px-5 py-2 text-xs"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>
                  {saving
                    ? 'Saving...'
                    : editingDuty
                    ? 'Save Changes'
                    : 'Assign Duty'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
