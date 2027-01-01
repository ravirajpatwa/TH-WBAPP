import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  LogIn,
  LogOut,
  Menu,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import {
  MasterRecord,
  ROLE_LABELS,
  UserProfile,
  WorkspaceView,
} from '../types';
import { normalizeUsername, suggestUsername } from '../utils/mentions';

export interface TopNavItem {
  id: WorkspaceView;
  label: string;
  icon: React.FC<{ className?: string }>;
  count?: number;
  countTone?: 'neutral' | 'attention';
  tooltip?: string;
  keywords?: string[];
  shortcutKey?: string;
}

export interface TopNavSection {
  id: string;
  label?: string;
  icon?: React.FC<{ className?: string }>;
  collapsible?: boolean;
  defaultOpen?: boolean;
  shortcutKey?: string;
  items: TopNavItem[];
}

interface TopMenuBarProps {
  brandTitle: string;
  brandSubtitle: string;
  sections: TopNavSection[];
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  profile: UserProfile;
  roleBadgeLabel?: string;
  currentMasterProfile: MasterRecord | null;
  mobileNavOpen: boolean;
  onOpenMobileNav: () => void;
  onCloseMobileNav: () => void;
  onOpenQuickSearch?: () => void;
  onUpdateUsername?: (nextUsername: string) => Promise<void>;
  onPreviewAuthGate?: () => void;
  onSignOut: () => void;
  showChristmas?: boolean;
  christmasGreeting?: React.ReactNode;
  christmasLights?: React.ReactNode;
  utilitySlot?: React.ReactNode;
}

function getInitials(label: string): string {
  const words = label
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'TH';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function getRoleTextClass(role: UserProfile['role']): string {
  return role === 'super_admin' ? 'text-[#B81D38]' : 'text-[#596273]';
}

function getSectionTitle(section: TopNavSection): string {
  if (section.label && section.label.trim()) return section.label;
  if (section.items.length === 1) return section.items[0].label;
  return 'Overview';
}

function assignUniqueMnemonics<T extends { id: string; shortcutKey?: string }>(
  entries: T[],
  getLabel: (entry: T) => string
): Map<string, string> {
  const used = new Set<string>();
  const map = new Map<string, string>();

  // Pass 1: honor explicit shortcutKey overrides first
  for (const entry of entries) {
    const explicit = entry.shortcutKey?.trim().toUpperCase();
    if (explicit && /^[A-Z]$/.test(explicit) && !used.has(explicit)) {
      used.add(explicit);
      map.set(entry.id, explicit);
    }
  }

  // Pass 2: assign word-initial A-Z letters first, then any remaining A-Z letter
  for (const entry of entries) {
    if (map.has(entry.id)) continue;
    const label = getLabel(entry);
    const words = label.split(/\s+/).filter(Boolean);
    let chosen: string | null = null;

    for (const word of words) {
      const m = word.match(/[A-Za-z]/);
      if (m) {
        const letter = m[0].toUpperCase();
        if (!used.has(letter)) {
          chosen = letter;
          break;
        }
      }
    }

    if (!chosen) {
      for (const ch of label) {
        if (/[A-Za-z]/.test(ch)) {
          const letter = ch.toUpperCase();
          if (!used.has(letter)) {
            chosen = letter;
            break;
          }
        }
      }
    }

    if (chosen) {
      used.add(chosen);
      map.set(entry.id, chosen);
    }
  }

  return map;
}

function renderMnemonicLabel(label: string, shortcutKey?: string): React.ReactNode {
  if (!shortcutKey) return label;
  const target = shortcutKey.toUpperCase();
  const upper = label.toUpperCase();

  // Prefer underlining a word-initial match when available
  let matchIdx = -1;
  for (let i = 0; i < upper.length; i++) {
    if (upper[i] === target && (i === 0 || label[i - 1] === ' ')) {
      matchIdx = i;
      break;
    }
  }
  if (matchIdx === -1) {
    matchIdx = upper.indexOf(target);
  }
  if (matchIdx === -1) return label;

  return (
    <>
      {label.slice(0, matchIdx)}
      <span className="underline decoration-[#B81D38]/75 decoration-[1.5px] underline-offset-[3px]">
        {label[matchIdx]}
      </span>
      {label.slice(matchIdx + 1)}
    </>
  );
}

interface FlattenedNavItem extends TopNavItem {
  sectionLabel: string;
}

export const TopMenuBar: React.FC<TopMenuBarProps> = ({
  brandTitle,
  brandSubtitle,
  sections,
  activeView,
  onSelectView,
  profile,
  roleBadgeLabel,
  currentMasterProfile,
  mobileNavOpen,
  onOpenMobileNav,
  onCloseMobileNav,
  onOpenQuickSearch,
  onUpdateUsername,
  onPreviewAuthGate,
  onSignOut,
  showChristmas = false,
  christmasGreeting,
  christmasLights,
  utilitySlot,
}) => {
  // Desktop dropdown, account popover, and scroll-elevation state
  const [openSectionId, setOpenSectionId] = useState<string | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 4;
      setIsScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Mobile drawer search & accordion state
  const [navSearchQuery, setNavSearchQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [mobileOpenSections, setMobileOpenSections] = useState<Record<string, boolean>>({});

  // Inline @username editor state (inside Account dropdown & mobile drawer)
  const [editingSelfUsername, setEditingSelfUsername] = useState(false);
  const [selfUsernameDraft, setSelfUsernameDraft] = useState('');
  const [savingSelfUsername, setSavingSelfUsername] = useState(false);

  const headerRef = useRef<HTMLElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hoverCloseTimerRef = useRef<number | null>(null);

  const clearHoverCloseTimer = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const scheduleHoverClose = () => {
    clearHoverCloseTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setOpenSectionId(null);
    }, 140);
  };

  const effectiveSelfUsername = normalizeUsername(
    profile.username ||
      currentMasterProfile?.username ||
      suggestUsername(profile.displayName || profile.email)
  );

  const startEditSelfUsername = () => {
    setSelfUsernameDraft(effectiveSelfUsername);
    setEditingSelfUsername(true);
  };

  const handleSaveSelfUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateUsername) return;
    const cleaned = normalizeUsername(selfUsernameDraft);
    if (!cleaned) return;
    setSavingSelfUsername(true);
    try {
      await onUpdateUsername(cleaned);
      setEditingSelfUsername(false);
    } finally {
      setSavingSelfUsername(false);
    }
  };

  const allItems = useMemo<FlattenedNavItem[]>(() => {
    const list: FlattenedNavItem[] = [];
    for (const sec of sections) {
      const secLabel = getSectionTitle(sec);
      for (const item of sec.items) {
        list.push({ ...item, sectionLabel: secLabel });
      }
    }
    return list;
  }, [sections]);

  const filteredItems = useMemo<FlattenedNavItem[]>(() => {
    const q = navSearchQuery.trim().toLowerCase();
    if (!q) return allItems;
    const tokens = q.split(/\s+/).filter(Boolean);
    return allItems.filter((item) => {
      const haystack = [
        item.label,
        item.sectionLabel,
        item.tooltip || '',
        ...(item.keywords || []),
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    });
  }, [allItems, navSearchQuery]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [navSearchQuery]);

  useEffect(() => {
    if (!mobileNavOpen) {
      setNavSearchQuery('');
    }
  }, [mobileNavOpen]);

  // Unique capital-letter mnemonics for top sections and sub-items inside each dropdown
  const sectionShortcuts = useMemo(
    () => assignUniqueMnemonics(sections, getSectionTitle),
    [sections]
  );

  const itemShortcutsBySection = useMemo(() => {
    const out = new Map<string, Map<string, string>>();
    for (const sec of sections) {
      out.set(sec.id, assignUniqueMnemonics(sec.items, (item) => item.label));
    }
    return out;
  }, [sections]);

  const openSectionAndFocusFirst = (sectionId: string) => {
    clearHoverCloseTimer();
    setAccountMenuOpen(false);
    setOpenSectionId(sectionId);
    window.setTimeout(() => {
      const panel = document.getElementById(`top-nav-menu-${sectionId}`);
      const firstItem = panel?.querySelector<HTMLButtonElement>('[role="menuitem"]');
      firstItem?.focus();
    }, 24);
  };

  // Close menus on Escape, outside click, route "/" to Quick Search,
  // and support Capital-letter menu bar shortcuts (e.g. Shift+S / Caps S -> Sales, D -> Dispatch)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (openSectionId) {
          const trigger = triggerRefs.current[openSectionId];
          setOpenSectionId(null);
          trigger?.focus();
          return;
        }
        if (accountMenuOpen) {
          setAccountMenuOpen(false);
          setEditingSelfUsername(false);
          return;
        }
        if (mobileNavOpen) {
          setNavSearchQuery('');
          onCloseMobileNav();
          return;
        }
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        setOpenSectionId(null);
        setAccountMenuOpen(false);
        if (mobileNavOpen) {
          mobileSearchInputRef.current?.focus();
        } else if (onOpenQuickSearch) {
          onOpenQuickSearch();
        }
        return;
      }

      // Skip global menu shortcuts if a modal dialog or mobile drawer is open
      if (mobileNavOpen || document.querySelector('[aria-modal="true"]')) {
        return;
      }

      // 1) When a dropdown menu is already open:
      //    - Pressing a letter without Shift selects the matching sub-item inside that dropdown.
      //    - Pressing Shift + Capital letter switches straight to another top menu section.
      if (openSectionId && /^[A-Za-z]$/.test(e.key)) {
        if (!e.shiftKey) {
          const openSection = sections.find((s) => s.id === openSectionId);
          const itemMap = itemShortcutsBySection.get(openSectionId);
          if (openSection && itemMap) {
            const pressedUpper = e.key.toUpperCase();
            const matchedItem = openSection.items.find(
              (item) => itemMap.get(item.id) === pressedUpper
            );
            if (matchedItem) {
              e.preventDefault();
              handleSelect(matchedItem.id);
              return;
            }
          }
        }
      }

      // 2) Capital letter (A-Z via Shift+Letter or CapsLock+Letter) jumps to that top menu group
      if (/^[A-Z]$/.test(e.key)) {
        const matchedSection = sections.find(
          (sec) => sectionShortcuts.get(sec.id) === e.key
        );
        if (matchedSection) {
          e.preventDefault();
          if (matchedSection.items.length === 1) {
            handleSelect(matchedSection.items[0].id);
          } else {
            openSectionAndFocusFirst(matchedSection.id);
          }
        }
      }
    }

    function handlePointerDown(e: MouseEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (headerRef.current && !headerRef.current.contains(target)) {
        setOpenSectionId(null);
        setAccountMenuOpen(false);
        setEditingSelfUsername(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      clearHoverCloseTimer();
    };
  }, [
    openSectionId,
    accountMenuOpen,
    mobileNavOpen,
    sections,
    sectionShortcuts,
    itemShortcutsBySection,
    onCloseMobileNav,
    onOpenQuickSearch,
  ]);

  const handleSelect = (view: WorkspaceView) => {
    clearHoverCloseTimer();
    onSelectView(view);
    setOpenSectionId(null);
    setAccountMenuOpen(false);
    setEditingSelfUsername(false);
    setNavSearchQuery('');
    onCloseMobileNav();
  };

  const handleTopTriggerKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    sectionIndex: number,
    section: TopNavSection,
    isSingle: boolean
  ) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = sections[(sectionIndex + 1) % sections.length];
      if (next) {
        setOpenSectionId(null);
        triggerRefs.current[next.id]?.focus();
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = sections[(sectionIndex - 1 + sections.length) % sections.length];
      if (prev) {
        setOpenSectionId(null);
        triggerRefs.current[prev.id]?.focus();
      }
    } else if (e.key === 'ArrowDown' && !isSingle) {
      e.preventDefault();
      openSectionAndFocusFirst(section.id);
    }
  };

  const handleMenuItemKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    sectionId: string,
    sectionIndex: number,
    itemIndex: number,
    itemCount: number
  ) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const panel = document.getElementById(`top-nav-menu-${sectionId}`);
      const items = panel?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
      if (!items || items.length === 0) return;
      const nextIdx =
        e.key === 'ArrowDown'
          ? (itemIndex + 1) % itemCount
          : (itemIndex - 1 + itemCount) % itemCount;
      items[nextIdx]?.focus();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextSec =
        sections[(sectionIndex + delta + sections.length) % sections.length];
      if (!nextSec) return;
      if (nextSec.items.length === 1) {
        setOpenSectionId(null);
        triggerRefs.current[nextSec.id]?.focus();
      } else {
        openSectionAndFocusFirst(nextSec.id);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpenSectionId(null);
      triggerRefs.current[sectionId]?.focus();
    }
  };

  const handleMobileSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % filteredItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredItems[highlightedIdx] || filteredItems[0];
      if (target) handleSelect(target.id);
    }
  };

  const isMobileSectionOpen = (section: TopNavSection): boolean => {
    const saved = mobileOpenSections[section.id];
    if (saved !== undefined) return saved;
    return section.items.some((i) => i.id === activeView) || (section.defaultOpen ?? true);
  };

  const userInitials = getInitials(profile.displayName || profile.email);
  const primaryHomeView: WorkspaceView = sections[0]?.items[0]?.id || 'dashboard';
  const trimmedQuery = navSearchQuery.trim();

  return (
    <>
      {/* ================================================================= */}
      {/* STICKY LIGHT-NEUTRAL TOP MENU BAR (Single Compact Row)            */}
      {/* ================================================================= */}
      <header
        ref={headerRef}
        data-scrolled={isScrolled ? 'true' : 'false'}
        className={`sticky top-0 z-30 border-b shrink-0 transition-[background-color,box-shadow,border-color] duration-150 ${
          isScrolled
            ? 'hig-frosted-bar border-[#141923]/12 shadow-[var(--shadow-sticky)]'
            : 'bg-[#F7F8FA] border-[#141923]/10 shadow-none'
        }`}
      >
        {/* 2px Madder Crimson Crown Hairline */}
        <div
          className={`h-[2px] w-full ${
            showChristmas ? 'christmas-crown-bar' : 'bg-[#B81D38]'
          }`}
          aria-hidden="true"
        />

        <div className="max-w-[1480px] mx-auto h-14 px-4 lg:px-8 flex items-center justify-between gap-2 lg:gap-4">
          {/* ZONE 1: Mobile Menu Trigger + Optional Seasonal Greeting */}
          <div className={`flex items-center gap-2 shrink-0 min-w-0 ${showChristmas ? '' : 'md:hidden'}`}>
            <button
              type="button"
              onClick={onOpenMobileNav}
              aria-label="Open navigation menu"
              className="md:hidden min-w-[44px] min-h-[44px] -ml-1.5 inline-flex items-center justify-center text-[#141923] hover:bg-[#141923]/[0.06] rounded-[6px] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            {showChristmas && christmasGreeting}
          </div>

          {/* ZONE 2: Horizontal Single-Row Module Menu with Hover & Click Dropdowns */}
          <nav
            aria-label="Workspace modules"
            className="hidden md:flex items-center gap-0.5 lg:gap-1 min-w-0 flex-nowrap"
          >
            {sections.map((section, sectionIndex) => {
              const title = getSectionTitle(section);
              const shortcutKey = sectionShortcuts.get(section.id);
              const itemShortcuts = itemShortcutsBySection.get(section.id);
              const isSingle = section.items.length === 1;
              const firstItem = section.items[0];
              const hasActive = section.items.some((item) => item.id === activeView);
              const isOpen = openSectionId === section.id;
              const attentionCount = section.items.reduce(
                (sum, item) =>
                  item.countTone === 'attention' && item.count ? sum + item.count : sum,
                0
              );
              const alignRight =
                sections.length >= 4 && sectionIndex >= sections.length - 2;

              if (isSingle && firstItem) {
                return (
                  <button
                    key={section.id}
                    ref={(el) => {
                      triggerRefs.current[section.id] = el;
                    }}
                    type="button"
                    title={
                      shortcutKey
                        ? `${title} (Shortcut: Shift+${shortcutKey} or Caps ${shortcutKey})`
                        : title
                    }
                    onClick={() => handleSelect(firstItem.id)}
                    onKeyDown={(e) =>
                      handleTopTriggerKeyDown(e, sectionIndex, section, true)
                    }
                    aria-current={hasActive ? 'page' : undefined}
                    className={`relative h-14 px-2 lg:px-3 inline-flex items-center gap-1 lg:gap-1.5 text-[12.5px] lg:text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.985] ${
                      hasActive
                        ? 'font-semibold text-[#141923]'
                        : 'font-medium text-[#596273] hover:text-[#141923]'
                    }`}
                  >
                    <span>{renderMnemonicLabel(title, shortcutKey)}</span>
                    {attentionCount > 0 && (
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-[#B81D38]">
                        {attentionCount}
                      </span>
                    )}
                    {hasActive && (
                      <motion.span
                        layoutId="top-nav-active-indicator"
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        aria-hidden="true"
                        className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                      />
                    )}
                  </button>
                );
              }

              return (
                <div
                  key={section.id}
                  className="relative shrink-0"
                  onMouseEnter={() => {
                    clearHoverCloseTimer();
                    setAccountMenuOpen(false);
                    setOpenSectionId(section.id);
                  }}
                  onMouseLeave={scheduleHoverClose}
                >
                  <button
                    ref={(el) => {
                      triggerRefs.current[section.id] = el;
                    }}
                    type="button"
                    title={
                      shortcutKey
                        ? `${title} (Shortcut: Shift+${shortcutKey} or Caps ${shortcutKey})`
                        : title
                    }
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    aria-controls={`top-nav-menu-${section.id}`}
                    onClick={() => {
                      clearHoverCloseTimer();
                      setAccountMenuOpen(false);
                      setOpenSectionId((prev) =>
                        prev === section.id ? null : section.id
                      );
                    }}
                    onKeyDown={(e) =>
                      handleTopTriggerKeyDown(e, sectionIndex, section, false)
                    }
                    className={`relative h-14 px-2 lg:px-3 inline-flex items-center gap-1 text-[12.5px] lg:text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 active:scale-[0.985] ${
                      hasActive || isOpen
                        ? 'font-semibold text-[#141923]'
                        : 'font-medium text-[#596273] hover:text-[#141923]'
                    }`}
                  >
                    <span>{renderMnemonicLabel(title, shortcutKey)}</span>
                    {attentionCount > 0 && (
                      <span
                        aria-label={`${attentionCount} items need attention`}
                        className="font-mono tabular-nums text-[11px] font-semibold text-[#B81D38]"
                      >
                        {attentionCount}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[#596273] transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isOpen ? 'rotate-180 text-[#141923]' : ''
                      }`}
                      aria-hidden="true"
                    />
                    {hasActive && (
                      <motion.span
                        layoutId="top-nav-active-indicator"
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                        aria-hidden="true"
                        className="absolute bottom-0 inset-x-2 h-[2px] bg-[#B81D38]"
                      />
                    )}
                  </button>

                  {/* Hover + Click Dropdown Panel */}
                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        id={`top-nav-menu-${section.id}`}
                        role="menu"
                        aria-label={title}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                        onMouseEnter={clearHoverCloseTimer}
                        onMouseLeave={scheduleHoverClose}
                        className={`absolute top-[calc(100%-2px)] ${
                          alignRight ? 'right-0' : 'left-0'
                        } z-50 min-w-[244px] arcline-elevated py-1.5`}
                      >
                        {section.items.map((item, itemIdx) => {
                          const Icon = item.icon;
                          const active = activeView === item.id;
                          const isAttention =
                            item.countTone === 'attention' && (item.count ?? 0) > 0;
                          const itemKey = itemShortcuts?.get(item.id);

                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="menuitem"
                              title={
                                itemKey
                                  ? `${item.tooltip || item.label} (Press ${itemKey} while menu is open)`
                                  : item.tooltip || item.label
                              }
                              aria-current={active ? 'page' : undefined}
                              onClick={() => handleSelect(item.id)}
                              onKeyDown={(e) =>
                                handleMenuItemKeyDown(
                                  e,
                                  section.id,
                                  sectionIndex,
                                  itemIdx,
                                  section.items.length
                                )
                              }
                              className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-[13px] whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'bg-[#F7F8FA] text-[#141923] font-semibold'
                                  : 'text-[#141923] font-medium hover:bg-[#F7F8FA]'
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <Icon
                                  className={`w-4 h-4 shrink-0 ${
                                    active || isAttention
                                      ? 'text-[#B81D38]'
                                      : 'text-[#596273]'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {renderMnemonicLabel(item.label, itemKey)}
                                </span>
                              </span>

                              <span className="flex items-center gap-2 shrink-0">
                                {item.count !== undefined && (
                                  <span
                                    className={`font-mono tabular-nums text-[12px] ${
                                      isAttention || active
                                        ? 'text-[#B81D38] font-semibold'
                                        : 'text-[#596273]'
                                    }`}
                                  >
                                    {item.count}
                                  </span>
                                )}
                                {itemKey && (
                                  <kbd
                                    aria-hidden="true"
                                    className="kbd-key"
                                  >
                                    {itemKey}
                                  </kbd>
                                )}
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
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </nav>

          {/* ZONE 3: Aesthetically Grouped Utilities + Primary CTA + Account Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <span
              aria-hidden="true"
              className="hidden md:block h-[18px] w-px bg-[#141923]/12 mr-0.5 shrink-0"
            />

            {utilitySlot}

            <span
              aria-hidden="true"
              className="h-[18px] w-px bg-[#141923]/12 shrink-0"
            />

            {/* Account Profile Dropdown */}
            <div className="relative flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  clearHoverCloseTimer();
                  setOpenSectionId(null);
                  setAccountMenuOpen((prev) => !prev);
                }}
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-label={`Account menu for ${profile.displayName}`}
                title={`${profile.displayName} (${roleBadgeLabel || ROLE_LABELS[profile.role]})`}
                className={`h-9 px-1.5 flex items-center justify-center gap-1 leading-none rounded-[6px] text-[12px] font-semibold cursor-pointer transition-colors duration-150 active:scale-[0.985] ${
                  accountMenuOpen
                    ? 'bg-[#141923]/[0.08] text-[#141923]'
                    : 'text-[#141923] hover:bg-[#141923]/[0.06]'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-[6px] font-display text-[11px] font-semibold inline-flex items-center justify-center shrink-0 select-none transition-colors duration-150 ${
                    accountMenuOpen
                      ? 'bg-[#B81D38] text-white'
                      : 'bg-[#141923] text-white'
                  }`}
                >
                  {userInitials}
                </span>
                <ChevronDown
                  className={`hidden sm:inline w-3.5 h-3.5 transition-transform duration-150 ${
                    accountMenuOpen ? 'rotate-180 text-[#141923]' : 'text-[#596273]'
                  }`}
                  aria-hidden="true"
                />
              </button>

              <AnimatePresence>
                {accountMenuOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Account profile and actions"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute right-0 top-[calc(100%+6px)] z-50 w-[284px] max-w-[calc(100vw-1.5rem)] arcline-elevated text-[#141923] overflow-hidden"
                  >
                    <div className="p-4 space-y-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-[6px] bg-[#141923] text-white font-display text-[13px] font-semibold flex items-center justify-center shrink-0 select-none">
                          {userInitials}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[14px] font-semibold text-[#141923] truncate">
                            {profile.displayName}
                          </div>
                          <div
                            className={`text-[12px] font-semibold ${getRoleTextClass(
                              profile.role
                            )}`}
                          >
                            {roleBadgeLabel || ROLE_LABELS[profile.role]}
                          </div>
                          {currentMasterProfile && (
                            <div className="text-[12px] text-[#596273] truncate">
                              {currentMasterProfile.category}
                              {currentMasterProfile.code
                                ? ` · ${currentMasterProfile.code}`
                                : ''}
                              {currentMasterProfile.department
                                ? ` · ${currentMasterProfile.department}`
                                : ''}
                            </div>
                          )}
                          <div className="text-[12px] text-[#596273] font-mono truncate">
                            {profile.email}
                          </div>
                        </div>
                      </div>

                      {/* Inline @username Editor */}
                      <div className="pt-2 border-t border-[#141923]/10">
                        {editingSelfUsername ? (
                          <form
                            onSubmit={handleSaveSelfUsername}
                            className="flex items-center gap-1.5"
                          >
                            <div className="relative flex-1 min-w-0">
                              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[12px] font-mono font-semibold text-[#B81D38]">
                                @
                              </span>
                              <input
                                type="text"
                                value={selfUsernameDraft}
                                onChange={(e) =>
                                  setSelfUsernameDraft(
                                    e.target.value
                                      .replace(/^@+/, '')
                                      .toLowerCase()
                                      .replace(/\s+/g, '.')
                                      .replace(/[^a-z0-9._-]/g, '')
                                      .slice(0, 32)
                                  )
                                }
                                autoFocus
                                maxLength={32}
                                aria-label="Edit your @username"
                                className="arcline-input w-full pl-5 pr-2 py-1 text-[12px] font-mono"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={
                                savingSelfUsername ||
                                !normalizeUsername(selfUsernameDraft)
                              }
                              title="Save @username"
                              className="p-1.5 rounded-[6px] bg-[#B81D38] text-white hover:bg-[#96152C] disabled:opacity-40 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSelfUsername(false)}
                              title="Cancel"
                              className="p-1.5 rounded-[6px] text-[#596273] hover:text-[#141923] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-mono font-semibold text-[#B81D38] truncate">
                              @{effectiveSelfUsername}
                            </span>
                            {onUpdateUsername && (
                              <button
                                type="button"
                                onClick={startEditSelfUsername}
                                className="inline-flex items-center gap-1 text-[#596273] hover:text-[#141923] cursor-pointer shrink-0"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Edit handle</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-[#141923]/10 bg-[#F7F8FA] p-2 space-y-1">
                      {onPreviewAuthGate && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            onPreviewAuthGate();
                          }}
                          className="w-full px-3 py-2 rounded-[6px] hover:bg-white text-[13px] font-medium text-[#141923] flex items-center gap-2.5 cursor-pointer"
                        >
                          <LogIn className="w-4 h-4 text-[#596273] shrink-0" />
                          <span>Login / Sign-Up Page</span>
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onSignOut();
                        }}
                        className="w-full px-3 py-2 rounded-[6px] hover:bg-white text-[13px] font-medium text-[#B81D38] flex items-center gap-2.5 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {showChristmas && christmasLights}
      </header>

      {/* ================================================================= */}
      {/* MOBILE / TABLET SEARCHABLE SLIDE-OVER DRAWER (< lg Only)          */}
      {/* ================================================================= */}
      <AnimatePresence>
        {mobileNavOpen && (
          <>
            <motion.div
              data-motion-managed="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-0 z-40 bg-[#141923]/38 backdrop-blur-[4px] md:hidden"
              onClick={onCloseMobileNav}
            />

            <motion.aside
              data-motion-managed="true"
              aria-label="Mobile workspace navigation"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="fixed top-0 left-0 bottom-0 z-50 w-[300px] max-w-[86vw] bg-[#F7F8FA] text-[#141923] border-r border-[#141923]/12 flex flex-col md:hidden"
            >
              <div className="h-[2px] w-full bg-[#B81D38] shrink-0" aria-hidden="true" />

              {/* Drawer Header */}
              <div className="h-14 px-4 border-b border-[#141923]/10 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelect(primaryHomeView)}
                  className="font-display text-[17px] font-semibold text-[#141923] truncate cursor-pointer"
                >
                  {brandTitle}
                </button>
                <button
                  type="button"
                  onClick={onCloseMobileNav}
                  aria-label="Close navigation menu"
                  className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-[6px] text-[#596273] hover:text-[#141923] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Screen Search */}
              <div className="p-3 border-b border-[#141923]/10 shrink-0">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#596273] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={mobileSearchInputRef}
                    type="text"
                    value={navSearchQuery}
                    onChange={(e) => setNavSearchQuery(e.target.value)}
                    onKeyDown={handleMobileSearchKeyDown}
                    placeholder="Jump to screen..."
                    aria-label="Filter navigation screens"
                    className="arcline-input w-full min-h-[40px] pl-9 pr-8 py-2 text-[13px]"
                  />
                  {navSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setNavSearchQuery('')}
                      aria-label="Clear screen search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#596273] hover:text-[#141923] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Drawer Navigation List */}
              <nav
                aria-label="Full mobile workspace menu"
                className="flex-1 overflow-y-auto py-3 px-3"
              >
                {trimmedQuery ? (
                  filteredItems.length === 0 ? (
                    <div className="px-3 py-8 text-center space-y-1">
                      <div className="text-[13px] font-semibold text-[#141923]">
                        No matching screens
                      </div>
                      <div className="text-[12px] text-[#596273]">
                        Try &ldquo;orders&rdquo;, &ldquo;loom&rdquo;, or &ldquo;bale&rdquo;
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {filteredItems.map((item, idx) => {
                        const Icon = item.icon;
                        const active = activeView === item.id;
                        const highlighted = idx === highlightedIdx;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelect(item.id)}
                            className={`w-full min-h-[44px] px-3 py-2 rounded-[6px] flex items-center justify-between gap-2 text-left cursor-pointer ${
                              active || highlighted
                                ? 'bg-white text-[#141923] font-semibold border border-[#141923]/10'
                                : 'text-[#141923] hover:bg-white/70'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-[#B81D38]' : 'text-[#596273]'
                                }`}
                              />
                              <span className="min-w-0">
                                <span className="block text-[13px] truncate">
                                  {item.label}
                                </span>
                                <span className="block text-[11px] text-[#596273] truncate">
                                  {item.sectionLabel}
                                </span>
                              </span>
                            </span>
                            {item.count !== undefined && (
                              <span className="font-mono tabular-nums text-[12px] text-[#596273] shrink-0">
                                {item.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <div className="space-y-4">
                    {sections.map((section, idx) => {
                      const title = getSectionTitle(section);
                      const open = isMobileSectionOpen(section);
                      return (
                        <div
                          key={section.id}
                          className={idx > 0 ? 'pt-3 border-t border-[#141923]/10' : ''}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setMobileOpenSections((prev) => ({
                                ...prev,
                                [section.id]: !open,
                              }))
                            }
                            aria-expanded={open}
                            className="w-full px-2 py-1.5 flex items-center justify-between gap-2 text-[12px] font-semibold text-[#596273] hover:text-[#141923] cursor-pointer"
                          >
                            <span>{title}</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                open ? 'rotate-0' : '-rotate-90'
                              }`}
                            />
                          </button>

                          {open && (
                            <div className="mt-1 space-y-0.5">
                              {section.items.map((item) => {
                                const Icon = item.icon;
                                const active = activeView === item.id;
                                const isAttention =
                                  item.countTone === 'attention' && (item.count ?? 0) > 0;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleSelect(item.id)}
                                    aria-current={active ? 'page' : undefined}
                                    className={`w-full min-h-[44px] px-3 py-2 rounded-[6px] flex items-center justify-between gap-2 text-left text-[13px] cursor-pointer ${
                                      active
                                        ? 'bg-white text-[#141923] font-semibold border border-[#141923]/12'
                                        : 'text-[#141923] font-medium hover:bg-white/70'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2.5 min-w-0">
                                      <Icon
                                        className={`w-4 h-4 shrink-0 ${
                                          active || isAttention
                                            ? 'text-[#B81D38]'
                                            : 'text-[#596273]'
                                        }`}
                                      />
                                      <span className="truncate">{item.label}</span>
                                    </span>
                                    {item.count !== undefined && (
                                      <span
                                        className={`font-mono tabular-nums text-[12px] shrink-0 ${
                                          active || isAttention
                                            ? 'text-[#B81D38] font-semibold'
                                            : 'text-[#596273]'
                                        }`}
                                      >
                                        {item.count}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </nav>

              {/* Drawer Footer Account & Sign Out */}
              <div className="border-t border-[#141923]/10 p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-2.5 shrink-0 bg-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-[6px] bg-[#141923] text-white font-display text-[12px] font-semibold flex items-center justify-center shrink-0">
                    {userInitials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-semibold text-[#141923] truncate">
                      {profile.displayName}
                    </div>
                    <div className="text-[11px] font-mono text-[#596273] truncate">
                      {profile.email}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {onPreviewAuthGate && (
                    <button
                      type="button"
                      onClick={() => {
                        onCloseMobileNav();
                        onPreviewAuthGate();
                      }}
                      className="btn-secondary flex-1 min-h-[40px] px-3 py-1.5 text-[12px]"
                    >
                      <LogIn className="w-3.5 h-3.5 shrink-0" />
                      <span>Login Page</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="btn-secondary flex-1 min-h-[40px] px-3 py-1.5 text-[12px] text-[#B81D38]"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
};
