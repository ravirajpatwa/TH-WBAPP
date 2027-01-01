import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  Mail,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  Agent,
  AGENT_APPROVAL_STATUSES,
  AgentApprovalStatus,
  AgentFormPayload,
  BaleMovement,
  CurrencyCode,
  formatAgentOrderNumber,
  formatContactPhoneForRole,
  formatMoney,
  getAgentStatusTextClass,
  getRolePermissions,
  isValidGmailAddress,
  Party,
  SalesOrder,
  UserRole,
} from '../types';
import { UsernameInput } from './MentionComposer';

interface AgentsViewProps {
  role: UserRole;
  currency: CurrencyCode;
  agents: Agent[];
  parties: Party[];
  orders: SalesOrder[];
  baleMovements: BaleMovement[];
  onCreateAgent: (payload: AgentFormPayload) => Promise<void>;
  onUpdateAgent: (agent: Agent, payload: AgentFormPayload) => Promise<void>;
  onApproveAgent: (agent: Agent) => Promise<void>;
  onSuspendAgent: (agent: Agent) => Promise<void>;
  onAssignPartyToAgent: (party: Party, agent: Agent | null) => Promise<void>;
  onDeleteAgent?: (agent: Agent) => Promise<void>;
  onSendInvite?: (agent: Agent) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onFilterOrdersByParty?: (partyId: string) => void;
}

export const AgentsView: React.FC<AgentsViewProps> = ({
  role,
  currency,
  agents,
  parties,
  orders,
  baleMovements,
  onCreateAgent,
  onUpdateAgent,
  onApproveAgent,
  onSuspendAgent,
  onAssignPartyToAgent,
  onDeleteAgent,
  onSendInvite,
  onOpenPartyProfile,
  onFilterOrdersByParty,
}) => {
  const perms = getRolePermissions(role);
  const canManage = perms.canManageParties;
  const canDelete = perms.canDeleteParties && Boolean(onDeleteAgent);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AgentApprovalStatus>('ALL');
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [assignPartyPickerId, setAssignPartyPickerId] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [confirmDeleteAgent, setConfirmDeleteAgent] = useState<Agent | null>(null);

  // Add / Edit Agent Slide-Over Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [portalGmail, setPortalGmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [territory, setTerritory] = useState('');
  const [commissionPct, setCommissionPct] = useState('0');
  const [approvalStatus, setApprovalStatus] = useState<AgentApprovalStatus>('Active');
  const [portalEnabled, setPortalEnabled] = useState(true);
  const [notes, setNotes] = useState('');
  const [selectedPartyIds, setSelectedPartyIds] = useState<string[]>([]);
  const [partySearch, setPartySearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const pendingAgents = useMemo(
    () => agents.filter((a) => a.approvalStatus === 'Pending'),
    [agents]
  );

  const partiesByAgentId = useMemo(() => {
    const map = new Map<string, Party[]>();
    for (const party of parties) {
      if (!party.agentId) continue;
      const list = map.get(party.agentId) || [];
      list.push(party);
      map.set(party.agentId, list);
    }
    return map;
  }, [parties]);

  const metricsByAgentId = useMemo(() => {
    const map = new Map<
      string,
      {
        partyCount: number;
        orderCount: number;
        draftIndentCount: number;
        totalValue: number;
        baleCount: number;
      }
    >();

    for (const agent of agents) {
      const assigned = partiesByAgentId.get(agent.id) || [];
      const assignedIds = new Set(assigned.map((p) => p.id));
      const agentOrders = orders.filter(
        (o) =>
          o.agentId === agent.id ||
          o.submittedByAgentId === agent.id ||
          assignedIds.has(o.partyId)
      );
      const agentBales = baleMovements.filter(
        (b) => b.agentId === agent.id || (b.partyId ? assignedIds.has(b.partyId) : false)
      );
      map.set(agent.id, {
        partyCount: assigned.length,
        orderCount: agentOrders.length,
        draftIndentCount: agentOrders.filter((o) => o.status === 'Draft').length,
        totalValue: agentOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0),
        baleCount: agentBales.length,
      });
    }
    return map;
  }, [agents, partiesByAgentId, orders, baleMovements]);

  const filteredAgents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return agents.filter((a) => {
      if (statusFilter !== 'ALL' && a.approvalStatus !== statusFilter) return false;
      if (!q) return true;
      const assignedNames = (partiesByAgentId.get(a.id) || [])
        .map((p) => p.name)
        .join(' ');
      return `${a.name} ${a.username || ''} ${a.code} ${a.portalGmail} ${a.city} ${a.territory} ${assignedNames}`
        .toLowerCase()
        .includes(q);
    });
  }, [agents, searchQuery, statusFilter, partiesByAgentId]);

  useEffect(() => {
    if (filteredAgents.length === 0) {
      setSelectedAgentId('');
      return;
    }
    if (!filteredAgents.some((a) => a.id === selectedAgentId)) {
      setSelectedAgentId(filteredAgents[0].id);
    }
  }, [filteredAgents, selectedAgentId]);

  const selectedAgent = useMemo(
    () => filteredAgents.find((a) => a.id === selectedAgentId) || null,
    [filteredAgents, selectedAgentId]
  );

  const selectedAgentParties = useMemo(
    () => (selectedAgent ? partiesByAgentId.get(selectedAgent.id) || [] : []),
    [selectedAgent, partiesByAgentId]
  );

  const assignablePartiesForSelected = useMemo(() => {
    if (!selectedAgent) return [];
    const list = parties.filter((p) => p.agentId !== selectedAgent.id);
    return list.sort((a, b) => {
      const aUnassigned = a.agentId ? 1 : 0;
      const bUnassigned = b.agentId ? 1 : 0;
      if (aUnassigned !== bUnassigned) return aUnassigned - bUnassigned;
      return a.name.localeCompare(b.name);
    });
  }, [parties, selectedAgent]);

  useEffect(() => {
    setAssignError(null);
    if (
      assignPartyPickerId &&
      !assignablePartiesForSelected.some((p) => p.id === assignPartyPickerId)
    ) {
      setAssignPartyPickerId('');
    }
  }, [selectedAgent?.id, assignablePartiesForSelected, assignPartyPickerId]);

  const kpis = useMemo(() => {
    const activeCount = agents.filter(
      (a) => a.approvalStatus === 'Active' && a.portalEnabled
    ).length;
    const mappedParties = parties.filter((p) => Boolean(p.agentId)).length;
    return {
      totalAgents: agents.length,
      activeAgents: activeCount,
      pendingCount: pendingAgents.length,
      mappedParties,
      totalParties: parties.length,
    };
  }, [agents, pendingAgents.length, parties]);

  const filteredDrawerParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return parties;
    return parties.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q)
    );
  }, [parties, partySearch]);

  function openCreateDrawer() {
    setEditingAgent(null);
    setName('');
    setUsername('');
    setCode('');
    setPortalGmail('');
    setPhone('');
    setCity('');
    setTerritory('');
    setCommissionPct('0');
    setApprovalStatus('Active');
    setPortalEnabled(true);
    setNotes('');
    setSelectedPartyIds([]);
    setPartySearch('');
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(agent: Agent) {
    setEditingAgent(agent);
    setName(agent.name);
    setUsername(agent.username || '');
    setCode(agent.code);
    setPortalGmail(agent.portalGmail);
    setPhone(
      perms.canViewFullContactPhones
        ? agent.phone || ''
        : formatContactPhoneForRole(agent.phone, role)
    );
    setCity(agent.city || '');
    setTerritory(agent.territory || '');
    setCommissionPct(String(agent.commissionPct ?? 0));
    setApprovalStatus(agent.approvalStatus);
    setPortalEnabled(agent.portalEnabled);
    setNotes(agent.notes || '');
    setSelectedPartyIds((partiesByAgentId.get(agent.id) || []).map((p) => p.id));
    setPartySearch('');
    setFormError(null);
    setDrawerOpen(true);
  }

  async function handleSaveDrawer(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const cleanName = name.trim();
    const cleanCode = code.replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
    const cleanGmail = portalGmail.trim().toLowerCase();

    if (!cleanName || cleanCode.length < 2) {
      setFormError('Agent name and a 2–12 character unique code are required.');
      return;
    }
    if (!isValidGmailAddress(cleanGmail)) {
      setFormError('Agent Portal requires a valid @gmail.com email address.');
      return;
    }

    const dupCode = agents.find(
      (a) => a.code.toUpperCase() === cleanCode && a.id !== editingAgent?.id
    );
    if (dupCode) {
      setFormError(`Agent code "${cleanCode}" is already used by ${dupCode.name}.`);
      return;
    }

    const dupGmail = agents.find(
      (a) => a.portalGmail.toLowerCase() === cleanGmail && a.id !== editingAgent?.id
    );
    if (dupGmail) {
      setFormError(`Gmail "${cleanGmail}" is already linked to agent ${dupGmail.name}.`);
      return;
    }

    const parsedCommission = Math.max(0, Math.min(50, Number(commissionPct) || 0));

    setSaving(true);
    try {
      const payload: AgentFormPayload = {
        name: cleanName,
        username: username.trim(),
        code: cleanCode,
        portalGmail: cleanGmail,
        portalEnabled: approvalStatus === 'Active' ? portalEnabled : false,
        approvalStatus,
        phone:
          editingAgent && !perms.canViewFullContactPhones
            ? editingAgent.phone || ''
            : phone.trim(),
        city: city.trim(),
        territory: territory.trim(),
        commissionPct: parsedCommission,
        notes: notes.trim(),
        assignedPartyIds: selectedPartyIds,
      };
      if (editingAgent) {
        await onUpdateAgent(editingAgent, payload);
      } else {
        await onCreateAgent(payload);
      }
      setDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save agent.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAssignParty(partyIdOverride?: string) {
    const targetId = partyIdOverride ?? assignPartyPickerId;
    if (!selectedAgent || !targetId) return;
    const targetParty = parties.find((p) => p.id === targetId);
    if (!targetParty) return;
    setAssignError(null);
    setBusyActionId(`assign:${targetParty.id}`);
    try {
      await onAssignPartyToAgent(targetParty, selectedAgent);
      setAssignPartyPickerId('');
    } catch (err) {
      setAssignError(
        err instanceof Error
          ? err.message
          : 'Unable to assign party to this agent. Please retry.'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleQuickUnassignParty(party: Party) {
    setAssignError(null);
    setBusyActionId(`unassign:${party.id}`);
    try {
      await onAssignPartyToAgent(party, null);
    } catch (err) {
      setAssignError(
        err instanceof Error
          ? err.message
          : 'Unable to unassign party from this agent. Please retry.'
      );
    } finally {
      setBusyActionId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold text-[#14204A] tracking-tight">
            Sales Agents &amp; Agent → Party Hierarchy
          </h2>
          <p className="text-xs text-[#5C6B8A] mt-0.5 max-w-2xl">
            Approve agent self-signups, map Buyer Parties under each Agent, and keep every
            agent&apos;s order indents, packing slips, and bale movements strictly scoped to their portfolio.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateDrawer}
            className="btn-primary px-3.5 py-2 text-xs shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Agent
          </button>
        )}
      </div>

      {/* Pending Self-Signups Queue Banner */}
      {canManage && pendingAgents.length > 0 && (
        <div className="arcline-surface border-amber-300/80 bg-[#FFFBF2] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A51931]">
              <ShieldCheck className="w-4 h-4 text-[#C8102E]" />
              <span>
                Pending Agent Signup Requests ({pendingAgents.length})
              </span>
            </div>
            <span className="text-[11px] text-[#5C6B8A]">
              Approve to unlock Agent Portal login, then map Buyer Parties below.
            </span>
          </div>

          <div className="divide-y divide-amber-200/70 border border-amber-200/80 rounded-[4px] bg-white">
            {pendingAgents.map((agent) => {
              const isBusy = busyActionId === `agent:${agent.id}`;
              return (
                <div
                  key={agent.id}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#14204A] flex flex-wrap items-center gap-x-2">
                      <span>{agent.name}</span>
                      <span className="font-mono text-[11px] text-[#C8102E]">
                        {agent.code}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#5C6B8A] font-mono mt-0.5">
                      {agent.portalGmail}
                      {agent.city ? ` · ${agent.city}` : ''}
                      {agent.territory ? ` · ${agent.territory}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyActionId(`agent:${agent.id}`);
                        try {
                          await onApproveAgent(agent);
                          setSelectedAgentId(agent.id);
                        } finally {
                          setBusyActionId(null);
                        }
                      }}
                      className="btn-primary px-3 py-1 text-[11px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve &amp; Enable
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditDrawer(agent)}
                      className="btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      Edit &amp; Map Parties
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyActionId(`agent:${agent.id}`);
                        try {
                          await onSuspendAgent(agent);
                        } finally {
                          setBusyActionId(null);
                        }
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-[4px] cursor-pointer"
                    >
                      Suspend
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4-Metric KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">Total Agents</div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {kpis.totalAgents}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Registered sales &amp; indent agents
          </div>
        </div>
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Active Portal Agents
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-emerald-700 mt-1">
            {kpis.activeAgents}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Approved @gmail.com portal access
          </div>
        </div>
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Pending Signups
          </div>
          <div
            className={`text-2xl font-mono tabular-nums font-semibold mt-1 ${
              kpis.pendingCount > 0 ? 'text-[#C8102E]' : 'text-[#14204A]'
            }`}
          >
            {kpis.pendingCount}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Awaiting admin review
          </div>
        </div>
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Assigned Buyer Parties
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {kpis.mappedParties}{' '}
            <span className="text-sm font-normal text-[#5C6B8A]">
              / {kpis.totalParties}
            </span>
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            {Math.max(0, kpis.totalParties - kpis.mappedParties)} unassigned direct parties
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="arcline-segmented">
          {(['ALL', ...AGENT_APPROVAL_STATUSES] as Array<'ALL' | AgentApprovalStatus>).map(
            (st) => {
              const count =
                st === 'ALL'
                  ? agents.length
                  : agents.filter((a) => a.approvalStatus === st).length;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={
                    statusFilter === st ? 'arcline-tab arcline-tab-active' : 'arcline-tab'
                  }
                >
                  {st === 'ALL' ? 'All Agents' : st}{' '}
                  <span className="font-mono text-[11px] opacity-65">{count}</span>
                </button>
              );
            }
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search agent, code, gmail, party..."
            className="arcline-input w-full pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Split Agent -> Party Hierarchy Workspace */}
      {agents.length === 0 ? (
        <div className="arcline-surface py-14 px-6 text-center space-y-2.5">
          <Briefcase className="w-7 h-7 text-[#8A96B3] mx-auto" />
          <p className="text-sm font-medium text-[#14204A]">
            No sales agents registered yet
          </p>
          <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
            Add your 5 agents here or ask them to sign up via the Agent Portal using their
            @gmail.com account, then assign their Buyer Parties underneath each agent.
          </p>
          {canManage && (
            <div className="pt-2">
              <button
                type="button"
                onClick={openCreateDrawer}
                className="btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Agent
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left 5 cols: Agents List */}
          <div className="lg:col-span-5 arcline-surface overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8FAFD] border-b border-[#D8E0EE] flex items-center justify-between text-[11px] font-medium text-[#5C6B8A]">
              <span>Agents ({filteredAgents.length})</span>
              <span>Parties · Orders</span>
            </div>
            {filteredAgents.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[#5C6B8A]">
                No agents match the active filter.
              </div>
            ) : (
              <div className="divide-y divide-[#E8EEF7]">
                {filteredAgents.map((agent) => {
                  const stats = metricsByAgentId.get(agent.id) || {
                    partyCount: 0,
                    orderCount: 0,
                    draftIndentCount: 0,
                    totalValue: 0,
                    baleCount: 0,
                  };
                  const active = selectedAgent?.id === agent.id;
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => {
                        setSelectedAgentId(agent.id);
                        setAssignPartyPickerId('');
                      }}
                      className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FDF2F4]/40 border-l-2 border-l-[#C8102E]'
                          : 'hover:bg-[#F8FAFD] border-l-2 border-l-transparent'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#14204A] flex items-baseline gap-1.5 min-w-0">
                            <span className="truncate">{agent.name}</span>
                            {agent.username && (
                              <span className="font-mono text-[11px] font-medium text-[#A51931] shrink-0">
                                @{agent.username}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                            <span className="font-mono text-[#C8102E] font-medium">
                              {agent.code}
                            </span>
                            <span>·</span>
                            <span className={getAgentStatusTextClass(agent.approvalStatus)}>
                              {agent.approvalStatus}
                            </span>
                            {agent.territory && (
                              <>
                                <span>·</span>
                                <span className="truncate">{agent.territory}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums text-[11px]">
                          <div className="font-semibold text-[#14204A]">
                            {stats.partyCount}{' '}
                            {stats.partyCount === 1 ? 'Party' : 'Parties'}
                          </div>
                          <div className="text-[#5C6B8A]">
                            {stats.orderCount} SO
                            {stats.draftIndentCount > 0 && (
                              <span className="text-[#C8102E] ml-1">
                                ({stats.draftIndentCount} draft)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#5C6B8A]">
                        <span className="font-mono truncate">{agent.portalGmail}</span>
                        <span className="font-mono tabular-nums text-[#2D3B63] shrink-0">
                          {formatMoney(stats.totalValue, currency)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right 7 cols: Selected Agent Detail + Assigned Buyer Parties Hierarchy */}
          <div className="lg:col-span-7 space-y-4">
            {selectedAgent ? (
              <>
                {/* Agent Profile Card */}
                <div className="arcline-surface p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#14204A]">
                          {selectedAgent.name}
                        </h3>
                        <span className="font-mono text-xs font-semibold text-[#C8102E]">
                          {selectedAgent.code}
                        </span>
                        {selectedAgent.username && (
                          <span className="font-mono text-xs font-medium text-[#A51931]">
                            @{selectedAgent.username}
                          </span>
                        )}
                        <span className="text-[#C6D2E6]">·</span>
                        <span className="text-xs text-[#5C6B8A]">
                          Next Serial:{' '}
                          <span className="font-mono font-semibold text-indigo-700">
                            {formatAgentOrderNumber(
                              selectedAgent.code,
                              selectedAgent.nextOrderSeq || 1
                            )}
                          </span>
                        </span>
                        <span className="text-[#C6D2E6]">·</span>
                        <span
                          className={`text-xs font-semibold ${getAgentStatusTextClass(
                            selectedAgent.approvalStatus
                          )}`}
                        >
                          {selectedAgent.approvalStatus}
                          {selectedAgent.approvalStatus === 'Active' &&
                            !selectedAgent.portalEnabled &&
                            ' (Portal Off)'}
                        </span>
                      </div>
                      <div className="text-xs text-[#5C6B8A] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-[#2D3B63]">
                          {selectedAgent.portalGmail}
                        </span>
                        {selectedAgent.phone && (
                          <>
                            <span>·</span>
                            <span className="font-mono">
                              {formatContactPhoneForRole(selectedAgent.phone, role)}
                            </span>
                          </>
                        )}
                        {selectedAgent.city && (
                          <>
                            <span>·</span>
                            <span>{selectedAgent.city}</span>
                          </>
                        )}
                        {selectedAgent.territory && (
                          <>
                            <span>·</span>
                            <span>{selectedAgent.territory}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {canManage && selectedAgent.approvalStatus !== 'Active' && (
                        <button
                          type="button"
                          disabled={busyActionId === `agent:${selectedAgent.id}`}
                          onClick={async () => {
                            setBusyActionId(`agent:${selectedAgent.id}`);
                            try {
                              await onApproveAgent(selectedAgent);
                            } finally {
                              setBusyActionId(null);
                            }
                          }}
                          className="btn-primary px-2.5 py-1.5 text-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                      )}
                      {canManage && selectedAgent.approvalStatus === 'Active' && (
                        <button
                          type="button"
                          disabled={busyActionId === `agent:${selectedAgent.id}`}
                          onClick={async () => {
                            setBusyActionId(`agent:${selectedAgent.id}`);
                            try {
                              await onSuspendAgent(selectedAgent);
                            } finally {
                              setBusyActionId(null);
                            }
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-[4px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Suspend
                        </button>
                      )}
                      {canManage && onSendInvite && selectedAgent.portalGmail && (
                        <button
                          type="button"
                          onClick={() => onSendInvite(selectedAgent)}
                          title={`Send invitation email to ${selectedAgent.portalGmail}`}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          <Mail className="w-3.5 h-3.5 text-[#C8102E]" />
                          Invite
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => openEditDrawer(selectedAgent)}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAgent(selectedAgent)}
                          title="Delete agent (Super Admin)"
                          aria-label={`Delete ${selectedAgent.name}`}
                          className="btn-danger p-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Mini Agent Stats Row */}
                  {(() => {
                    const st = metricsByAgentId.get(selectedAgent.id) || {
                      partyCount: 0,
                      orderCount: 0,
                      draftIndentCount: 0,
                      totalValue: 0,
                      baleCount: 0,
                    };
                    return (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E8EEF7] text-xs">
                        <div>
                          <div className="text-[11px] text-[#5C6B8A]">Mapped Parties</div>
                          <div className="font-mono tabular-nums font-semibold text-[#14204A] mt-0.5">
                            {st.partyCount}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#5C6B8A]">
                            Orders / Drafts
                          </div>
                          <div className="font-mono tabular-nums font-semibold text-[#14204A] mt-0.5">
                            {st.orderCount}{' '}
                            {st.draftIndentCount > 0 && (
                              <span className="text-[#C8102E] font-normal">
                                ({st.draftIndentCount} draft)
                              </span>
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#5C6B8A]">Bales Tracked</div>
                          <div className="font-mono tabular-nums font-semibold text-[#14204A] mt-0.5">
                            {st.baleCount}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#5C6B8A]">
                            Commission / Volume
                          </div>
                          <div className="font-mono tabular-nums font-semibold text-[#14204A] mt-0.5">
                            {selectedAgent.commissionPct > 0
                              ? `${selectedAgent.commissionPct}% · `
                              : ''}
                            {formatMoney(st.totalValue, currency)}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {selectedAgent.notes && (
                    <div className="text-xs text-[#44537A] bg-[#F4F6FA] border border-[#D8E0EE] rounded-[4px] px-3 py-2">
                      Note: {selectedAgent.notes}
                    </div>
                  )}
                </div>

                {/* Assigned Buyer Parties (Agent -> Party Hierarchy) */}
                <div className="arcline-surface overflow-hidden">
                  <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
                      <Users className="w-3.5 h-3.5 text-[#C8102E]" />
                      <span>
                        Assigned Buyer Parties under {selectedAgent.name} (
                        {selectedAgentParties.length})
                      </span>
                    </div>
                    {canManage && assignablePartiesForSelected.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          value={assignPartyPickerId}
                          disabled={Boolean(busyActionId)}
                          onChange={(e) => {
                            setAssignError(null);
                            setAssignPartyPickerId(e.target.value);
                          }}
                          aria-label="Select Buyer Party to assign to this agent"
                          className="arcline-input px-2.5 py-1 text-xs bg-white text-[#14204A] min-w-[190px] max-w-[260px] cursor-pointer"
                        >
                          <option value="">Select Buyer Party to assign...</option>
                          {assignablePartiesForSelected.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.code})
                              {p.agentName ? ` · Currently: ${p.agentName}` : ' · Unassigned'}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!assignPartyPickerId || Boolean(busyActionId)}
                          onClick={() => handleQuickAssignParty()}
                          className={`px-2.5 py-1 text-xs shrink-0 inline-flex items-center justify-center gap-1.5 font-display font-medium rounded-[2px] border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            assignPartyPickerId && !busyActionId
                              ? 'bg-[#C8102E] hover:bg-[#C8102E] border-[#C8102E] text-white'
                              : 'btn-primary'
                          }`}
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {busyActionId?.startsWith('assign:')
                            ? 'Assigning...'
                            : 'Assign'}
                        </button>
                      </div>
                    )}
                  </div>

                  {assignError && (
                    <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
                      <span>{assignError}</span>
                      <button
                        type="button"
                        onClick={() => setAssignError(null)}
                        className="text-rose-500 hover:text-rose-800 cursor-pointer"
                        aria-label="Dismiss error"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {selectedAgentParties.length === 0 ? (
                    <div className="py-10 px-6 text-center space-y-1.5">
                      <p className="text-xs font-medium text-[#14204A]">
                        No Buyer Parties mapped to {selectedAgent.name} yet
                      </p>
                      <p className="text-[11px] text-[#5C6B8A]">
                        Use the &ldquo;+ Assign Buyer Party&rdquo; picker above or Edit Agent to
                        map buyer parties. Assigned parties and their orders sync to this
                        agent&apos;s portal instantly.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                            <th className="py-2.5 px-4">Party</th>
                            <th className="py-2.5 px-3">Orders</th>
                            <th className="py-2.5 px-3 text-right">Pending Bal</th>
                            <th className="py-2.5 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E8EEF7]">
                          {selectedAgentParties.map((party) => {
                            const pOrders = orders.filter((o) => o.partyId === party.id);
                            const pendingQty = pOrders
                              .filter(
                                (o) =>
                                  o.status !== 'Closed' &&
                                  o.status !== 'Cancelled' &&
                                  o.status !== 'Draft'
                              )
                              .reduce(
                                (sum, o) =>
                                  sum + Math.max(0, o.totalOrderedQty - o.totalDispatchedQty),
                                0
                              );
                            const isUnassigning = busyActionId === `unassign:${party.id}`;
                            return (
                              <tr key={party.id} className="hover:bg-[#F8FAFD]">
                                <td className="py-2.5 px-4">
                                  {onOpenPartyProfile ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenPartyProfile({
                                          partyId: party.id,
                                          partyName: party.name,
                                        })
                                      }
                                      className="block font-bold font-sans text-[#14204A] hover:text-[#C8102E] hover:underline text-left cursor-pointer"
                                    >
                                      {party.name}
                                    </button>
                                  ) : (
                                    <div className="font-bold font-sans text-[#14204A]">
                                      {party.name}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-[#5C6B8A]">
                                    <span className="font-mono">{party.code}</span>
                                    {party.city ? ` · ${party.city}` : ''}
                                    {party.accountStatus && party.accountStatus !== 'Active'
                                      ? ` · ${party.accountStatus}`
                                      : ''}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-[#2D3B63]">
                                  {onFilterOrdersByParty ? (
                                    <button
                                      type="button"
                                      onClick={() => onFilterOrdersByParty(party.id)}
                                      className="text-blue-600 hover:underline cursor-pointer"
                                    >
                                      {pOrders.length} orders
                                    </button>
                                  ) : (
                                    `${pOrders.length} orders`
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  <span
                                    className={
                                      pendingQty > 0
                                        ? 'font-medium text-amber-700'
                                        : 'text-emerald-700'
                                    }
                                  >
                                    {pendingQty > 0
                                      ? pendingQty.toLocaleString('en-IN')
                                      : '0'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  {canManage && (
                                    <button
                                      type="button"
                                      disabled={isUnassigning}
                                      onClick={() => handleQuickUnassignParty(party)}
                                      title="Remove party from this agent"
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#5C6B8A] hover:text-rose-700 hover:bg-rose-50 border border-[#D8E0EE] rounded-[4px] cursor-pointer"
                                    >
                                      <UserMinus className="w-3 h-3" />
                                      Unassign
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="arcline-surface py-12 px-6 text-center text-xs text-[#5C6B8A]">
                Select an agent on the left to inspect and map Buyer Parties.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Agent Slide-Over Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/30 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-full max-w-lg bg-white h-full border-l border-[#D8E0EE] flex flex-col">
            <div className="px-6 py-4 border-b border-[#D8E0EE] flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#14204A]">
                {editingAgent ? 'Edit Agent & Assigned Parties' : 'Add Sales Agent'}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveDrawer}
              className="flex-1 overflow-y-auto p-6 space-y-4 text-xs"
            >
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-[4px] text-rose-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Agent Name / Agency *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!editingAgent && !code) {
                      const clean = e.target.value
                        .replace(/[^A-Za-z]/g, '')
                        .toUpperCase()
                        .slice(0, 4);
                      if (clean) setCode(`AG-${clean}`);
                    }
                  }}
                  placeholder="e.g. Rajesh Textiles Agency"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <UsernameInput
                value={username}
                onChange={setUsername}
                sourceName={name}
                label="Agent Username (@mention)"
                placeholder="e.g. rajesh.agency"
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Agent Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={12}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="AG-01"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Commission (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.25}
                    value={commissionPct}
                    onChange={(e) => setCommissionPct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    City / Market
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Surat"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Territory / Region
                  </label>
                  <input
                    type="text"
                    value={territory}
                    onChange={(e) => setTerritory(e.target.value)}
                    placeholder="Maharashtra & Gujarat"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Mobile / Phone
                  {editingAgent && !perms.canViewFullContactPhones && (
                    <span className="ml-1.5 text-[10px] font-normal text-[#5C6B8A]">
                      (Super Admin only)
                    </span>
                  )}
                </label>
                {editingAgent && !perms.canViewFullContactPhones ? (
                  <div className="w-full px-3 py-2 border border-slate-200 bg-slate-50 rounded-md font-mono text-slate-600 select-none">
                    {formatContactPhoneForRole(editingAgent.phone, role) || '—'}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                )}
              </div>

              {/* Agent Portal Gmail & Approval */}
              <div className="pt-4 border-t border-[#D8E0EE] space-y-3">
                <div className="flex items-center gap-1.5 font-medium text-[#14204A]">
                  <ShieldCheck className="w-4 h-4 text-[#C8102E]" />
                  <span>Agent Portal Access (@gmail.com)</span>
                </div>
                <div>
                  <label className="block text-[#44537A] mb-1">
                    Authorized Agent @gmail.com *
                  </label>
                  <input
                    type="email"
                    required
                    value={portalGmail}
                    onChange={(e) => setPortalGmail(e.target.value)}
                    placeholder="agent.name@gmail.com"
                    className="w-full px-3 py-2 bg-white border border-[#C6D2E6] rounded-[4px] font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-[#44537A] mb-1">
                      Approval Status
                    </label>
                    <select
                      value={approvalStatus}
                      onChange={(e) => {
                        const next = e.target.value as AgentApprovalStatus;
                        setApprovalStatus(next);
                        setPortalEnabled(next === 'Active');
                      }}
                      className="w-full px-3 py-2 bg-white border border-[#C6D2E6] rounded-[4px] text-[#14204A]"
                    >
                      {AGENT_APPROVAL_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-[#2D3B63] cursor-pointer pt-5">
                    <input
                      type="checkbox"
                      checked={approvalStatus === 'Active' && portalEnabled}
                      disabled={approvalStatus !== 'Active'}
                      onChange={(e) => setPortalEnabled(e.target.checked)}
                      className="rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E]"
                    />
                    <span>Portal login active</span>
                  </label>
                </div>
              </div>

              {/* Assign Buyer Parties Hierarchy Checklist */}
              <div className="pt-4 border-t border-[#D8E0EE] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-medium text-[#14204A]">
                    <Users className="w-4 h-4 text-[#C8102E]" />
                    <span>Assigned Buyer Parties</span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                    {selectedPartyIds.length} selected
                  </span>
                </div>
                {parties.length > 5 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={partySearch}
                      onChange={(e) => setPartySearch(e.target.value)}
                      placeholder="Filter parties by name, code, or city..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C6D2E6] rounded-[4px]"
                    />
                  </div>
                )}
                <div className="max-h-52 overflow-y-auto divide-y divide-[#F1F3F7] border border-[#D8E0EE] rounded-[4px] bg-white">
                  {filteredDrawerParties.length === 0 ? (
                    <div className="p-4 text-center text-[11px] text-[#5C6B8A]">
                      No matching Buyer Parties found.
                    </div>
                  ) : (
                    filteredDrawerParties.map((party) => {
                      const checked = selectedPartyIds.includes(party.id);
                      const otherAgentName =
                        party.agentId && party.agentId !== editingAgent?.id
                          ? party.agentName || 'Another Agent'
                          : '';
                      return (
                        <label
                          key={party.id}
                          className={`px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer ${
                            checked ? 'bg-[#FDF2F4]/35' : 'hover:bg-[#F4F6FA]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedPartyIds((prev) =>
                                  prev.includes(party.id)
                                    ? prev.filter((id) => id !== party.id)
                                    : [...prev, party.id]
                                )
                              }
                              className="rounded border-[#C6D2E6] text-[#C8102E] focus:ring-[#C8102E]"
                            />
                            <div className="min-w-0">
                              <div className="font-bold font-sans text-[#14204A] truncate">
                                {party.name}
                              </div>
                              <div className="text-[11px] text-[#5C6B8A]">
                                <span className="font-mono">{party.code}</span>
                                {party.city ? ` · ${party.city}` : ''}
                                {otherAgentName && (
                                  <span className="text-[#C8102E] ml-1">
                                    · Reassign from {otherAgentName}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          {checked && (
                            <Check className="w-3.5 h-3.5 text-[#C8102E] shrink-0" />
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Internal Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Commission terms, market coverage, or indent instructions..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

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
                    ? 'Saving & Syncing...'
                    : editingAgent
                    ? 'Save Agent & Sync'
                    : 'Create Agent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Super Admin Only) */}
      {confirmDeleteAgent && onDeleteAgent && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDeleteAgent(null);
          }}
        >
          <div className="w-full max-w-md bg-white border border-[#D8E0EE] rounded-lg p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#14204A]">
                Delete Sales Agent {confirmDeleteAgent.name}?
              </h3>
              <p className="text-xs text-[#5C6B8A] leading-relaxed">
                This revokes portal access for{' '}
                <span className="font-mono text-[#14204A]">
                  {confirmDeleteAgent.portalGmail}
                </span>{' '}
                and unassigns all mapped Buyer Parties. Existing orders, packing slips,
                and bale records remain untouched.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAgent(null)}
                className="btn-secondary px-3.5 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteAgent;
                  setConfirmDeleteAgent(null);
                  await onDeleteAgent(target);
                }}
                className="px-3.5 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white rounded-[4px] cursor-pointer"
              >
                Delete Agent
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
