import {
  Agent,
  MasterRecord,
  Party,
  StaffRoleAssignment,
  UserProfile,
  Vendor,
} from '../types';

export type MentionCategory =
  | 'Office / Dept'
  | 'Admin'
  | 'Workforce'
  | 'Party / Client'
  | 'Agent'
  | 'Vendor';

export interface MentionParticipant {
  id: string;
  username: string;
  displayName: string;
  category: MentionCategory;
  roleLabel: string;
  subtitle?: string;
  email?: string;
  department?: string;
  masterId?: string;
  scope?: 'inter_office' | 'inter_org';
}

export interface OfficeMentionChannel {
  id: string;
  username: string;
  displayName: string;
  department: string;
  subtitle: string;
  externalAllowed?: boolean;
}

export const OFFICE_MENTION_CHANNELS: OfficeMentionChannel[] = [
  {
    id: 'office-head',
    username: 'office',
    displayName: 'Head Office',
    department: 'Head Office',
    subtitle: 'Management & central coordination desk',
    externalAllowed: true,
  },
  {
    id: 'office-accounts',
    username: 'accounts',
    displayName: 'Accounts & Office',
    department: 'Accounts & Office',
    subtitle: 'Billing, GST invoices & payment reconciliation',
    externalAllowed: true,
  },
  {
    id: 'office-dispatch',
    username: 'dispatch',
    displayName: 'Packing & Dispatch',
    department: 'Packing & Dispatch',
    subtitle: 'Packing slips, bales, transport & LR booking',
    externalAllowed: true,
  },
  {
    id: 'office-weaving',
    username: 'weaving',
    displayName: 'Weaving Floor',
    department: 'Weaving Floor',
    subtitle: 'Looms, running qualities & floor supervisors',
  },
  {
    id: 'office-godown',
    username: 'godown',
    displayName: 'Godown & Stock',
    department: 'Godown & Stock',
    subtitle: 'Finished goods stock & bale godown movement',
  },
  {
    id: 'office-warping',
    username: 'warping',
    displayName: 'Warping & Beam',
    department: 'Warping & Beam',
    subtitle: 'Warp beams, sizing & loom allocation',
  },
  {
    id: 'office-quality',
    username: 'quality',
    displayName: 'Quality & Finishing',
    department: 'Quality & Finishing',
    subtitle: 'Sub-quality grading, shades & inspection',
    externalAllowed: true,
  },
  {
    id: 'office-operations',
    username: 'operations',
    displayName: 'General Operations',
    department: 'General Operations',
    subtitle: 'Cross-department office & mill broadcast',
    externalAllowed: true,
  },
];

/**
 * Normalizes a raw username input into a clean lowercase @mention handle.
 * Allowed characters: lowercase a-z, 0-9, '.', '_', '-'. Max length 32.
 */
export function normalizeUsername(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/[._-]{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32);
}

/**
 * Generates a clean suggested username from a person/company display name,
 * falling back to email prefix or record code if needed.
 */
export function suggestUsername(
  name?: string | null,
  fallback?: string | null
): string {
  const fromName = normalizeUsername(name);
  if (fromName.length >= 2) return fromName;
  const fromFallback = normalizeUsername(
    fallback ? String(fallback).split('@')[0] : ''
  );
  return fromFallback;
}

export function formatMentionHandle(username?: string | null): string {
  const clean = normalizeUsername(username);
  return clean ? `@${clean}` : '';
}

/**
 * Extracts unique normalized @username handles mentioned in a text message.
 */
export function extractMentions(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/(?:^|[\s([{"'])@([a-zA-Z0-9][a-zA-Z0-9._-]{0,31})/g);
  if (!matches) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const m of matches) {
    const idx = m.lastIndexOf('@');
    const handle = normalizeUsername(m.slice(idx + 1));
    if (handle && !seen.has(handle)) {
      seen.add(handle);
      result.push(handle);
    }
  }
  return result;
}

export interface MentionDirectorySources {
  profile?: UserProfile | null;
  staffRoles?: StaffRoleAssignment[];
  masters?: MasterRecord[];
  parties?: Party[];
  agents?: Agent[];
  vendors?: Vendor[];
  includeOfficeChannels?: boolean;
}

/**
 * Builds a unified, deduplicated directory of every mentionable office channel
 * and stakeholder across Inter-Office (Offices/Depts, Admin/Staff, Workforce)
 * and Inter-Organization (Parties/Clients, Sales Agents, Vendors).
 */
export function buildMentionDirectory(
  sources: MentionDirectorySources
): MentionParticipant[] {
  const list: MentionParticipant[] = [];
  const usedUsernames = new Set<string>();

  const pushUnique = (
    entry: Omit<MentionParticipant, 'username'> & {
      rawUsername?: string;
      fallback?: string;
    }
  ) => {
    let base = normalizeUsername(entry.rawUsername);
    if (!base) {
      base = suggestUsername(entry.displayName, entry.fallback);
    }
    if (!base) return;

    let candidate = base;
    let suffix = 2;
    while (usedUsernames.has(candidate)) {
      candidate = `${base.slice(0, 28)}${suffix}`;
      suffix += 1;
    }
    usedUsernames.add(candidate);
    list.push({
      id: entry.id,
      username: candidate,
      displayName: entry.displayName,
      category: entry.category,
      roleLabel: entry.roleLabel,
      subtitle: entry.subtitle,
      email: entry.email,
      department: entry.department,
      masterId: entry.masterId,
      scope: entry.scope,
    });
  };

  const isCallerStaff =
    !sources.profile ||
    sources.profile.role === 'super_admin' ||
    sources.profile.role === 'admin' ||
    sources.profile.role === 'data_operator';

  // 0. Inter-Office Department / Desk @Channels
  if (sources.includeOfficeChannels !== false) {
    OFFICE_MENTION_CHANNELS.forEach((ch) => {
      if (!isCallerStaff && !ch.externalAllowed) return;
      pushUnique({
        id: ch.id,
        rawUsername: ch.username,
        displayName: ch.displayName,
        category: 'Office / Dept',
        roleLabel: isCallerStaff ? 'Inter-Office Desk' : 'Office Desk',
        subtitle: ch.subtitle,
        department: ch.department,
        scope: isCallerStaff ? 'inter_office' : 'inter_org',
      });
    });
  }

  // 1. Current Signed-In User (Super Admin / Admin / Staff / Client)
  if (sources.profile) {
    const p = sources.profile;
    const roleLabel =
      p.role === 'super_admin'
        ? 'Super Admin'
        : p.role === 'admin'
        ? 'Admin'
        : p.role === 'data_operator'
        ? 'Data Operator'
        : 'Client Portal';
    pushUnique({
      id: `user-${p.uid}`,
      rawUsername: p.username,
      fallback: p.email,
      displayName: p.displayName || p.email.split('@')[0] || 'Admin',
      category: p.role === 'client' ? 'Party / Client' : 'Admin',
      roleLabel,
      subtitle: p.companyName || p.email,
      email: p.email,
      department: p.role === 'client' ? 'Inter-Organization' : 'Head Office',
      scope: p.role === 'client' ? 'inter_org' : 'inter_office',
    });
  }

  // 2. Staff & Admin Role Assignments
  (sources.staffRoles || []).forEach((s) => {
    if (!s.active) return;
    const roleLabel =
      s.role === 'super_admin'
        ? 'Super Admin'
        : s.role === 'admin'
        ? 'Admin'
        : 'Data Operator';
    pushUnique({
      id: `staff-${s.id}`,
      rawUsername: s.username,
      fallback: s.email,
      displayName: s.displayName || s.email.split('@')[0] || 'Staff',
      category: 'Admin',
      roleLabel,
      subtitle: s.department || s.email,
      email: s.email,
      department: s.department || 'Head Office',
      scope: isCallerStaff ? 'inter_office' : 'inter_org',
    });
  });

  // 3. Workforce & Masters (Managers, Supervisors, Employees, Staff, Loom Operators, Warpers, Carriers, Client Contacts)
  (sources.masters || []).forEach((m) => {
    if (m.status === 'Inactive') return;
    const isClientMaster = m.category === 'Client';
    pushUnique({
      id: `master-${m.id}`,
      rawUsername: m.username,
      fallback: m.code || m.email,
      displayName: m.name,
      category: isClientMaster ? 'Party / Client' : 'Workforce',
      roleLabel: m.designation || m.category,
      subtitle: [m.department, m.code].filter(Boolean).join(' · '),
      email: m.portalEmail || m.email,
      department: m.department || 'General Operations',
      masterId: m.id,
      scope: isClientMaster ? 'inter_org' : 'inter_office',
    });
  });

  // 4. Parties / Buyer Clients (Inter-Organization)
  (sources.parties || []).forEach((party) => {
    if (party.accountStatus === 'Inactive' || party.accountStatus === 'Suspended') {
      return;
    }
    pushUnique({
      id: `party-${party.id}`,
      rawUsername: party.username,
      fallback: party.code || party.portalGmail,
      displayName: party.name,
      category: 'Party / Client',
      roleLabel: party.contactName ? `Party · ${party.contactName}` : 'Party / Client',
      subtitle: [party.code, party.city].filter(Boolean).join(' · '),
      email: party.portalGmail,
      department: 'Inter-Organization',
      scope: 'inter_org',
    });
  });

  // 5. Sales Agents (Inter-Organization)
  (sources.agents || []).forEach((agent) => {
    if (agent.approvalStatus === 'Suspended') return;
    pushUnique({
      id: `agent-${agent.id}`,
      rawUsername: agent.username,
      fallback: agent.code || agent.portalGmail,
      displayName: agent.name,
      category: 'Agent',
      roleLabel: 'Sales Agent',
      subtitle: [agent.code, agent.territory || agent.city].filter(Boolean).join(' · '),
      email: agent.portalGmail,
      department: 'Inter-Organization',
      scope: 'inter_org',
    });
  });

  // 6. Vendors / Mills (Inter-Organization)
  (sources.vendors || []).forEach((vendor) => {
    if (vendor.status === 'Inactive') return;
    pushUnique({
      id: `vendor-${vendor.id}`,
      rawUsername: vendor.username,
      fallback: vendor.code || vendor.portalGmail,
      displayName: vendor.name,
      category: 'Vendor',
      roleLabel: 'Vendor',
      subtitle: [vendor.code, vendor.marketOrCity].filter(Boolean).join(' · '),
      email: vendor.portalGmail,
      department: 'Inter-Organization',
      scope: 'inter_org',
    });
  });

  return list;
}
