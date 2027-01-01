import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Sunrise,
  Users,
  X,
} from 'lucide-react';
import { WorkspaceView } from '../types';
import {
  buildMorningDigestForStaff,
  DigestPriorityTone,
  formatMorningDigestAsText,
  MorningDigestDataSource,
  MorningDigestReport,
  StaffMemberDigestTarget,
} from '../utils/morningDigest';

interface MorningBriefingButtonProps {
  urgentCount: number;
  dueTodayCount: number;
  reviewedToday: boolean;
  open: boolean;
  onClick: () => void;
}

export const MorningBriefingButton: React.FC<MorningBriefingButtonProps> = ({
  urgentCount,
  dueTodayCount,
  reviewedToday,
  open,
  onClick,
}) => {
  const badgeCount = urgentCount > 0 ? urgentCount : dueTodayCount;
  const isCritical = urgentCount > 0 && !reviewedToday;

  const tooltipText =
    urgentCount > 0
      ? `Morning Briefing — ${urgentCount} urgent, ${dueTodayCount} scheduled today (Alt+B)`
      : dueTodayCount > 0
      ? `Morning Briefing — ${dueTodayCount} items scheduled today (Alt+B)`
      : 'Morning Briefing — Daily operational digest for your modules (Alt+B)';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-haspopup="dialog"
      title={tooltipText}
      aria-label="Open Morning Briefing"
      className={`group h-9 px-3 inline-flex items-center justify-center gap-1.5 leading-none rounded-[6px] border text-[12px] font-semibold tracking-[-0.005em] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B81D38] focus-visible:ring-offset-1 ${
        open
          ? 'bg-[#141923] text-white border-[#141923]'
          : 'bg-white text-[#141923] border-[#141923]/16 hover:bg-[#141923] hover:text-white hover:border-[#141923]'
      }`}
    >
      <Sunrise
        className={`w-[15px] h-[15px] shrink-0 transition-colors duration-150 ${
          open
            ? 'text-white'
            : 'text-[#B81D38] group-hover:text-white'
        }`}
        aria-hidden="true"
      />
      <span className="hidden lg:inline xl:hidden">Briefing</span>
      <span className="hidden xl:inline">Morning Briefing</span>
      {badgeCount > 0 && (
        <span
          className={`font-mono tabular-nums text-[11px] font-semibold leading-none transition-colors duration-150 ${
            open
              ? 'text-white/85'
              : isCritical
              ? 'text-[#B81D38] group-hover:text-white'
              : 'text-[#596273] group-hover:text-white/85'
          }`}
        >
          {badgeCount}
        </span>
      )}
    </button>
  );
};

interface MorningBriefingModalProps {
  open: boolean;
  onClose: () => void;
  companyTitle: string;
  canViewAllStaff: boolean;
  currentTarget: StaffMemberDigestTarget;
  allStaffTargets: StaffMemberDigestTarget[];
  data: MorningDigestDataSource;
  reviewedToday: boolean;
  onToggleReviewedToday: () => void;
  onNavigateToView: (view: WorkspaceView) => void;
}

function getToneTextClass(tone?: DigestPriorityTone): string {
  if (tone === 'critical') return 'text-[#B81D38]';
  if (tone === 'attention') return 'text-[#9A5B04]';
  return 'text-[#141923]';
}

function getToneLabel(tone: DigestPriorityTone): string {
  if (tone === 'critical') return 'Urgent';
  if (tone === 'attention') return 'Today';
  return 'Ready';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const MorningBriefingModal: React.FC<MorningBriefingModalProps> = ({
  open,
  onClose,
  companyTitle,
  canViewAllStaff,
  currentTarget,
  allStaffTargets,
  data,
  reviewedToday,
  onToggleReviewedToday,
  onNavigateToView,
}) => {
  const [activeTab, setActiveTab] = useState<'my' | 'team'>('my');
  const [selectedStaffKey, setSelectedStaffKey] = useState<string>(
    currentTarget.key
  );
  const [copiedState, setCopiedState] = useState<'idle' | 'single' | 'all'>(
    'idle'
  );
  const [staffSearch, setStaffSearch] = useState('');

  // Reset to current staff member whenever opened
  useEffect(() => {
    if (open) {
      setSelectedStaffKey(currentTarget.key);
      setActiveTab('my');
      setStaffSearch('');
      setCopiedState('idle');
    }
  }, [open, currentTarget.key]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const now = useMemo(() => new Date(), [open]);

  // Precompute digests for all working staff (fast deterministic in-memory compute)
  const staffReports = useMemo(() => {
    const map = new Map<string, MorningDigestReport>();
    for (const staff of allStaffTargets) {
      map.set(staff.key, buildMorningDigestForStaff(staff, data, now));
    }
    if (!map.has(currentTarget.key)) {
      map.set(
        currentTarget.key,
        buildMorningDigestForStaff(currentTarget, data, now)
      );
    }
    return map;
  }, [allStaffTargets, currentTarget, data, now]);

  const activeReport: MorningDigestReport = useMemo(() => {
    if (activeTab === 'my' || !canViewAllStaff) {
      return (
        staffReports.get(currentTarget.key) ||
        buildMorningDigestForStaff(currentTarget, data, now)
      );
    }
    return (
      staffReports.get(selectedStaffKey) ||
      staffReports.get(currentTarget.key) ||
      buildMorningDigestForStaff(currentTarget, data, now)
    );
  }, [
    activeTab,
    canViewAllStaff,
    currentTarget,
    selectedStaffKey,
    staffReports,
    data,
    now,
  ]);

  const filteredStaffTargets = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return allStaffTargets;
    return allStaffTargets.filter((s) =>
      [s.displayName, s.email, s.roleLabel, s.department, s.designation, s.code]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [allStaffTargets, staffSearch]);

  const handleCopyDigest = async (mode: 'single' | 'all') => {
    const text =
      mode === 'single'
        ? formatMorningDigestAsText(activeReport, companyTitle)
        : allStaffTargets
            .map((staff) => {
              const rep = staffReports.get(staff.key);
              return rep ? formatMorningDigestAsText(rep, companyTitle) : '';
            })
            .filter(Boolean)
            .join('\n\n----------------------------------------\n\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedState(mode);
      window.setTimeout(() => setCopiedState('idle'), 2000);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedState(mode);
        window.setTimeout(() => setCopiedState('idle'), 2000);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const handleDownloadText = () => {
    const content = formatMorningDigestAsText(activeReport, companyTitle);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = activeReport.target.displayName
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 32);
    link.href = url;
    link.download = `Morning_Briefing_${safeName}_${activeReport.todayIso}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleJump = (view: WorkspaceView) => {
    onClose();
    onNavigateToView(view);
  };

  const showTeamSwitch = canViewAllStaff && allStaffTargets.length > 1;
  const isViewingSelf = activeReport.target.key === currentTarget.key;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="morning-briefing-title"
        >
          {/* Solid Backdrop Scrim */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#141923]/50"
          />

          {/* Modal Sheet */}
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-[1040px] max-h-[88vh] bg-[#F7F8FA] text-[#141923] border border-[#141923]/14 rounded-[8px] shadow-[0_24px_60px_-18px_rgba(20,25,35,0.28)] flex flex-col overflow-hidden"
          >
            {/* 2px Madder Crimson Crown Hairline */}
            <div className="h-[2px] w-full bg-[#B81D38] shrink-0" aria-hidden="true" />

            {/* Top Header */}
            <div className="px-6 py-4 bg-white border-b border-[#141923]/10 flex flex-wrap items-start justify-between gap-4 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-[12px] text-[#596273]">
                  <Sunrise className="w-3.5 h-3.5 text-[#B81D38] shrink-0" aria-hidden="true" />
                  <span className="font-medium text-[#141923]">Morning Briefing</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeReport.dateDisplay}</span>
                </div>
                <h2
                  id="morning-briefing-title"
                  className="font-display text-[20px] sm:text-[22px] font-semibold tracking-tight text-[#141923] leading-snug"
                >
                  {isViewingSelf
                    ? `${activeReport.greeting}, ${activeReport.target.displayName}`
                    : `${activeReport.target.displayName} — Morning Digest`}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#596273]">
                  <span className="font-medium text-[#141923]">
                    {activeReport.target.roleLabel}
                  </span>
                  {activeReport.target.department && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeReport.target.department}</span>
                    </>
                  )}
                  {activeReport.target.designation && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeReport.target.designation}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11.5px]">
                    {activeReport.target.email}
                  </span>
                </div>
              </div>

              {/* Header Actions */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {showTeamSwitch && (
                  <div
                    className="inline-flex items-center p-1 rounded-[8px] bg-[#F7F8FA] border border-[#141923]/10"
                    role="tablist"
                    aria-label="Briefing scope"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'my'}
                      onClick={() => {
                        setActiveTab('my');
                        setSelectedStaffKey(currentTarget.key);
                      }}
                      className={`h-7 px-3 rounded-[4px] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.985] ${
                        activeTab === 'my'
                          ? 'bg-white text-[#141923] shadow-xs font-semibold'
                          : 'text-[#596273] hover:text-[#141923]'
                      }`}
                    >
                      My Briefing
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'team'}
                      onClick={() => setActiveTab('team')}
                      className={`h-7 px-3 rounded-[4px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.985] ${
                        activeTab === 'team'
                          ? 'bg-white text-[#141923] shadow-xs font-semibold'
                          : 'text-[#596273] hover:text-[#141923]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>All Staff</span>
                      <span className="font-mono tabular-nums text-[11px] text-[#596273]">
                        {allStaffTargets.length}
                      </span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyDigest('single')}
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-[6px] border border-[#141923]/14 bg-white hover:bg-[#F7F8FA] text-[12px] font-medium text-[#141923] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.97]"
                >
                  {copiedState === 'single' ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-emerald-700 animate-check-pop"
                        aria-hidden="true"
                      />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#596273]" aria-hidden="true" />
                      <span>Copy Digest</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadText}
                  title="Download plain-text Morning Briefing"
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-[6px] border border-[#141923]/14 bg-white hover:bg-[#F7F8FA] text-[12px] font-medium text-[#141923] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.97]"
                >
                  <Download className="w-3.5 h-3.5 text-[#596273]" aria-hidden="true" />
                  <span className="hidden sm:inline">Export</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Morning Briefing"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-[6px] text-[#596273] hover:text-[#141923] hover:bg-[#F7F8FA] cursor-pointer transition-colors duration-150 active:scale-[0.94]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Optional Staff Roster Rail (when All Staff tab active) + Main Briefing Feed */}
            <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
              {activeTab === 'team' && showTeamSwitch && (
                <aside
                  aria-label="Working staff directory"
                  className="w-full md:w-[272px] shrink-0 bg-white border-b md:border-b-0 md:border-r border-[#141923]/10 flex flex-col max-h-[210px] md:max-h-none"
                >
                  <div className="p-3 border-b border-[#141923]/10 space-y-2 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#141923]">
                        Working Staff ({allStaffTargets.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyDigest('all')}
                        className="text-[11px] font-medium text-[#B81D38] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        {copiedState === 'all' ? 'All Copied' : 'Copy All'}
                      </button>
                    </div>
                    <input
                      type="text"
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      placeholder="Filter staff by name or dept..."
                      aria-label="Filter working staff"
                      className="arcline-input w-full px-2.5 py-1.5 text-[12px]"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto divide-y divide-[#141923]/[0.07]">
                    {filteredStaffTargets.map((staff) => {
                      const rep = staffReports.get(staff.key);
                      const isSelected = activeReport.target.key === staff.key;
                      const urgent = rep?.totals.urgentCount || 0;
                      const today = rep?.totals.dueTodayCount || 0;
                      const modCount = staff.access.allowedModules.filter(
                        (m) => m !== 'dashboard'
                      ).length;

                      return (
                        <button
                          key={staff.key}
                          type="button"
                          onClick={() => setSelectedStaffKey(staff.key)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#F7F8FA]'
                              : 'bg-white hover:bg-[#F7F8FA]/60'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-[6px] font-display text-[11px] font-semibold inline-flex items-center justify-center shrink-0 mt-0.5 ${
                              isSelected
                                ? 'bg-[#B81D38] text-white'
                                : 'bg-[#141923]/8 text-[#141923]'
                            }`}
                          >
                            {getInitials(staff.displayName)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span
                                className={`text-[12.5px] truncate ${
                                  isSelected
                                    ? 'font-semibold text-[#141923]'
                                    : 'font-medium text-[#141923]'
                                }`}
                              >
                                {staff.displayName}
                                {staff.isCurrentUser ? ' (You)' : ''}
                              </span>
                              {urgent > 0 ? (
                                <span className="font-mono tabular-nums text-[11px] font-semibold text-[#B81D38] shrink-0">
                                  {urgent} urgent
                                </span>
                              ) : today > 0 ? (
                                <span className="font-mono tabular-nums text-[11px] font-medium text-[#596273] shrink-0">
                                  {today} today
                                </span>
                              ) : (
                                <span className="text-[11px] text-emerald-700 shrink-0">
                                  Clear
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#596273] truncate mt-0.5">
                              {staff.roleLabel}
                              {staff.department ? ` · ${staff.department}` : ''}
                              {' · '}
                              <span className="font-mono tabular-nums">
                                {modCount}
                              </span>{' '}
                              modules
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </aside>
              )}

              {/* Scrollable Briefing Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* Daily Directive from Access Rights Policy (if set) */}
                {activeReport.dailyActionNote && (
                  <div className="px-4 py-3 bg-white border border-[#141923]/12 rounded-[6px] flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
                    <span className="text-[12px] font-semibold text-[#B81D38] shrink-0">
                      Daily Directive
                    </span>
                    <p className="text-[13px] text-[#141923] leading-relaxed">
                      {activeReport.dailyActionNote}
                    </p>
                  </div>
                )}

                {/* Unified 4-Column Morning Focus Strip (Single Elevation) */}
                <div className="bg-white border border-[#141923]/12 rounded-[6px] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#141923]/10">
                  <div className="px-4 py-3.5">
                    <div className="text-[12px] text-[#596273]">
                      Urgent &amp; Overdue
                    </div>
                    <div
                      className={`mt-1 text-[22px] font-semibold font-mono tabular-nums tracking-tight ${
                        activeReport.totals.urgentCount > 0
                          ? 'text-[#B81D38]'
                          : 'text-[#141923]'
                      }`}
                    >
                      {activeReport.totals.urgentCount}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#596273]">
                      Needs immediate action
                    </div>
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="text-[12px] text-[#596273]">
                      Scheduled Today
                    </div>
                    <div className="mt-1 text-[22px] font-semibold font-mono tabular-nums tracking-tight text-[#141923]">
                      {activeReport.totals.dueTodayCount}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#596273]">
                      Due on {activeReport.todayIso}
                    </div>
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="text-[12px] text-[#596273]">
                      Priority Queue
                    </div>
                    <div className="mt-1 text-[22px] font-semibold font-mono tabular-nums tracking-tight text-[#141923]">
                      {activeReport.totals.activeWorkCount}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#596273]">
                      Actionable highlights
                    </div>
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="text-[12px] text-[#596273]">
                      Module Scope
                    </div>
                    <div className="mt-1 text-[22px] font-semibold font-mono tabular-nums tracking-tight text-[#141923]">
                      {activeReport.unlockedModuleLabels.length}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-[#596273]">
                      Active modules assigned
                    </div>
                  </div>
                </div>

                {/* Transparent Module Access Scope Line (Zero-Pill Clean Typography) */}
                <div className="text-[12px] text-[#596273] leading-relaxed">
                  <span className="font-semibold text-[#141923]">
                    Digest tailored to module access:{' '}
                  </span>
                  {activeReport.unlockedModuleLabels.length > 0
                    ? activeReport.unlockedModuleLabels.join(' · ')
                    : 'Overview only'}
                </div>

                {/* Immediate Attention Queue */}
                <section aria-label="Immediate attention queue" className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[#141923]">
                      First-Hour Priority Queue
                    </h3>
                    <span className="text-[12px] text-[#596273] font-mono tabular-nums">
                      {activeReport.priorityQueue.length}{' '}
                      {activeReport.priorityQueue.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {activeReport.priorityQueue.length === 0 ? (
                    <div className="bg-white border border-[#141923]/12 rounded-[6px] px-4 py-5 text-[13px] text-[#596273]">
                      All unlocked modules are clear this morning — no overdue orders,
                      pending LRs, stopped looms, or urgent tasks need immediate action.
                    </div>
                  ) : (
                    <div className="bg-white border border-[#141923]/12 rounded-[6px] divide-y divide-[#141923]/[0.08]">
                      {activeReport.priorityQueue.map((item) => (
                        <div
                          key={item.id}
                          className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-[#F7F8FA]/60 transition-colors"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
                              <span
                                className={`font-semibold ${getToneTextClass(
                                  item.tone
                                )}`}
                              >
                                {getToneLabel(item.tone)}
                              </span>
                              <span className="text-[#596273]" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[#596273]">
                                {item.moduleLabel}
                              </span>
                            </div>
                            <div className="text-[13px] font-semibold text-[#141923] truncate">
                              {item.title}
                            </div>
                            <div className="text-[12px] text-[#596273] truncate">
                              {item.meta}
                            </div>
                          </div>

                          {isViewingSelf && (
                            <button
                              type="button"
                              onClick={() => handleJump(item.moduleId)}
                              className="self-start sm:self-center h-8 px-3 inline-flex items-center gap-1.5 rounded-[6px] border border-[#141923]/14 bg-white hover:bg-[#141923] hover:text-white hover:border-[#141923] text-[12px] font-medium text-[#141923] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            >
                              <span>{item.actionLabel}</span>
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Module-by-Module Operational Breakdown */}
                <section aria-label="Module breakdown" className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[#141923]">
                      Module Breakdown
                    </h3>
                    <span className="text-[12px] text-[#596273]">
                      Showing only modules enabled for{' '}
                      {isViewingSelf ? 'your role' : activeReport.target.displayName}
                    </span>
                  </div>

                  {activeReport.sections.length === 0 ? (
                    <div className="bg-white border border-[#141923]/12 rounded-[6px] px-4 py-6 text-[13px] text-[#596273]">
                      No operational modules are currently assigned to this profile.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {activeReport.sections.map((section) => (
                        <div
                          key={section.id}
                          className="bg-white border border-[#141923]/12 rounded-[6px] flex flex-col"
                        >
                          {/* Section Header */}
                          <div className="px-4 py-3 border-b border-[#141923]/10 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="text-[13.5px] font-semibold text-[#141923] truncate">
                                {section.title}
                              </h4>
                              <p className="text-[12px] text-[#596273] truncate mt-0.5">
                                {section.summaryLine}
                              </p>
                            </div>
                            {isViewingSelf && (
                              <button
                                type="button"
                                onClick={() => handleJump(section.primaryView)}
                                className="h-7 px-2.5 inline-flex items-center gap-1 rounded-[5px] text-[12px] font-medium text-[#B81D38] hover:bg-[#B81D38]/[0.07] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                              >
                                <span>Open</span>
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>

                          {/* 4 Compact Tabular Metrics */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-[#141923]/[0.08] border-b border-[#141923]/[0.08] bg-[#F7F8FA]/50">
                            {section.metrics.map((metric) => (
                              <div key={metric.label} className="px-3 py-2.5">
                                <div className="text-[11px] text-[#596273] truncate">
                                  {metric.label}
                                </div>
                                <div
                                  className={`mt-0.5 text-[15px] font-semibold font-mono tabular-nums ${getToneTextClass(
                                    metric.tone
                                  )}`}
                                >
                                  {metric.value}
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Section Highlights */}
                          <div className="px-4 py-3 flex-1">
                            {section.highlights.length === 0 ? (
                              <p className="text-[12px] text-[#596273]">
                                {section.emptyMessage}
                              </p>
                            ) : (
                              <ul className="space-y-2">
                                {section.highlights.map((h) => (
                                  <li
                                    key={h.id}
                                    className="flex items-start justify-between gap-2 text-[12px]"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-medium text-[#141923] truncate">
                                        {h.title}
                                      </div>
                                      <div className="text-[11.5px] text-[#596273] truncate">
                                        {h.meta}
                                      </div>
                                    </div>
                                    <span
                                      className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${getToneTextClass(
                                        h.tone
                                      )}`}
                                    >
                                      {getToneLabel(h.tone)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 bg-white border-t border-[#141923]/10 flex flex-wrap items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                {isViewingSelf ? (
                  <button
                    type="button"
                    onClick={onToggleReviewedToday}
                    className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-[6px] border text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.97] ${
                      reviewedToday
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-white border-[#141923]/14 text-[#141923] hover:bg-[#F7F8FA]'
                    }`}
                  >
                    <Check
                      className={`w-3.5 h-3.5 ${reviewedToday ? 'animate-check-pop' : ''}`}
                      aria-hidden="true"
                    />
                    <span>
                      {reviewedToday
                        ? 'Briefing Reviewed Today'
                        : 'Mark Morning Briefing Reviewed'}
                    </span>
                  </button>
                ) : (
                  <span className="text-[12px] text-[#596273]">
                    Previewing digest as{' '}
                    <strong className="font-semibold text-[#141923]">
                      {activeReport.target.displayName}
                    </strong>{' '}
                    ({activeReport.target.roleLabel})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-[11.5px] text-[#596273] font-mono">
                  Shortcut: Alt+B
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-4 rounded-[6px] bg-[#141923] hover:bg-[#232B3A] text-white text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.97]"
                >
                  Done
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
