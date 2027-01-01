import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileText,
  Layers,
  Link2,
  MessageSquarePlus,
  Package,
  PackagePlus,
  ShoppingBag,
  Tag,
  Truck,
  Warehouse,
} from 'lucide-react';
import { QuickCreateMasterKind } from './QuickCreateMasterModal';

export type QuickCreateVoucherKind =
  | 'purchase_order'
  | 'purchase_entry'
  | 'pricelist'
  | 'packing_slip'
  | 'bale_movement'
  | 'warp_beam'
  | 'duty_assignment';

interface NewActionMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  isStaff: boolean;
  isAgentPortal: boolean;
  hasParties: boolean;
  canCreateOrders: boolean;
  canManagePurchases: boolean;
  canManagePricelists: boolean;
  canManagePackingSlips: boolean;
  canManageBaleMovements: boolean;
  canManageWarp: boolean;
  canManageDuties: boolean;
  canCreateItem: boolean;
  canCreateParty: boolean;
  canCreateTransport: boolean;
  canReplyTickets: boolean;
  onNewSalesOrder: () => void;
  onShareOrderLink?: () => void;
  onQuickCreateVoucher: (kind: QuickCreateVoucherKind) => void;
  onQuickCreateMaster: (kind: QuickCreateMasterKind) => void;
  onNewTicket: () => void;
}

interface SubMenuAction {
  id: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: boolean;
  shortcut?: string;
  disabled?: boolean;
  onSelect: () => void;
}

interface MenuCategory {
  id: 'commercial' | 'dispatch' | 'masters';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: SubMenuAction[];
}

/**
 * Compact header "New +" launcher with a left-extending side flyout submenu on desktop
 * (prevents right-edge viewport clipping) and inline expandable groups on narrow screens.
 */
export const NewActionMenu: React.FC<NewActionMenuProps> = ({
  open,
  onToggle,
  onClose,
  isStaff,
  isAgentPortal,
  hasParties,
  canCreateOrders,
  canManagePurchases,
  canManagePricelists,
  canManagePackingSlips,
  canManageBaleMovements,
  canManageWarp,
  canManageDuties,
  canCreateItem,
  canCreateParty,
  canCreateTransport,
  canReplyTickets,
  onNewSalesOrder,
  onShareOrderLink,
  onQuickCreateVoucher,
  onQuickCreateMaster,
  onNewTicket,
}) => {
  const [activeCategoryId, setActiveCategoryId] = useState<MenuCategory['id'] | null>(null);
  const [mobileExpandedId, setMobileExpandedId] = useState<MenuCategory['id'] | null>(null);
  const closeHoverTimerRef = useRef<number | null>(null);

  const categories = useMemo<MenuCategory[]>(() => {
    if (!isStaff) return [];
    const list: MenuCategory[] = [];

    const commercialItems: SubMenuAction[] = [];
    if (canCreateOrders) {
      commercialItems.push({
        id: 'sales_order',
        label: 'New Sales Order',
        description: 'Global & partywise sales voucher',
        icon: FileText,
        accent: true,
        shortcut: 'N',
        onSelect: () => {
          onClose();
          onNewSalesOrder();
        },
      });
    }
    if (onShareOrderLink) {
      commercialItems.push({
        id: 'share_order_link',
        label: 'Share Party Order Link',
        description: 'Direct no-login requirement link for any party',
        icon: Link2,
        accent: true,
        disabled: !hasParties,
        onSelect: () => {
          onClose();
          onShareOrderLink();
        },
      });
    }
    if (canManagePurchases) {
      commercialItems.push(
        {
          id: 'purchase_order',
          label: 'New Purchase Order',
          description: 'Supplier PO for Godown G1 / G2',
          icon: Warehouse,
          accent: true,
          onSelect: () => {
            onClose();
            onQuickCreateVoucher('purchase_order');
          },
        },
        {
          id: 'purchase_entry',
          label: 'New Purchase Entry',
          description: 'Godown inward challan & vendor bill',
          icon: Package,
          onSelect: () => {
            onClose();
            onQuickCreateVoucher('purchase_entry');
          },
        }
      );
    }
    if (canManagePricelists) {
      commercialItems.push({
        id: 'pricelist',
        label: 'New Pricelist',
        description: 'Party rate card & validity sheet',
        icon: Tag,
        onSelect: () => {
          onClose();
          onQuickCreateVoucher('pricelist');
        },
      });
    }
    if (commercialItems.length > 0) {
      list.push({
        id: 'commercial',
        label: 'Commercial & Orders',
        icon: ShoppingBag,
        items: commercialItems,
      });
    }

    const dispatchItems: SubMenuAction[] = [];
    if (canManagePackingSlips) {
      dispatchItems.push({
        id: 'packing_slip',
        label: 'New Packing Slip',
        description: '2-copy QR bale packing voucher',
        icon: ClipboardList,
        onSelect: () => {
          onClose();
          onQuickCreateVoucher('packing_slip');
        },
      });
    }
    if (canManageBaleMovements) {
      dispatchItems.push({
        id: 'bale_movement',
        label: 'New Bale Movement',
        description: 'Daybook dispatch & transport voucher',
        icon: Truck,
        onSelect: () => {
          onClose();
          onQuickCreateVoucher('bale_movement');
        },
      });
    }
    if (canManageWarp) {
      dispatchItems.push({
        id: 'warp_beam',
        label: 'New Warp Beam',
        description: 'Beam stock, quality & loom issue',
        icon: Layers,
        onSelect: () => {
          onClose();
          onQuickCreateVoucher('warp_beam');
        },
      });
    }
    if (canManageDuties) {
      dispatchItems.push({
        id: 'duty_assignment',
        label: 'New Duty Assignment',
        description: 'Assign floor task to supervisor or staff',
        icon: ClipboardCheck,
        onSelect: () => {
          onClose();
          onQuickCreateVoucher('duty_assignment');
        },
      });
    }
    if (dispatchItems.length > 0) {
      list.push({
        id: 'dispatch',
        label: 'Dispatch & Mill',
        icon: Truck,
        items: dispatchItems,
      });
    }

    const masterItems: SubMenuAction[] = [];
    if (canCreateItem) {
      masterItems.push({
        id: 'master_item',
        label: 'New Item',
        description: 'Fabric quality, SKU, unit & rate',
        icon: PackagePlus,
        accent: true,
        onSelect: () => {
          onClose();
          onQuickCreateMaster('item');
        },
      });
    }
    if (canCreateParty) {
      masterItems.push({
        id: 'master_party',
        label: 'New Party',
        description: 'Buyer party, city, GSTIN & transport',
        icon: Building2,
        accent: true,
        onSelect: () => {
          onClose();
          onQuickCreateMaster('party');
        },
      });
    }
    if (canCreateTransport) {
      masterItems.push({
        id: 'master_transport',
        label: 'New Transport',
        description: 'Transport carrier, hub city & contact',
        icon: Truck,
        onSelect: () => {
          onClose();
          onQuickCreateMaster('transport');
        },
      });
    }
    if (masterItems.length > 0) {
      list.push({
        id: 'masters',
        label: 'Masters & Directory',
        icon: Database,
        items: masterItems,
      });
    }

    return list;
  }, [
    isStaff,
    canCreateOrders,
    canManagePurchases,
    canManagePricelists,
    canManagePackingSlips,
    canManageBaleMovements,
    canManageWarp,
    canManageDuties,
    canCreateItem,
    canCreateParty,
    canCreateTransport,
    onClose,
    onNewSalesOrder,
    onShareOrderLink,
    hasParties,
    onQuickCreateVoucher,
    onQuickCreateMaster,
  ]);

  // Reset active side-panel when menu opens/closes
  useEffect(() => {
    if (!open) {
      setActiveCategoryId(null);
      setMobileExpandedId(null);
      return;
    }
    if (categories.length > 0) {
      setActiveCategoryId(categories[0].id);
      setMobileExpandedId(categories[0].id);
    }
  }, [open, categories]);

  useEffect(() => {
    return () => {
      if (closeHoverTimerRef.current) {
        window.clearTimeout(closeHoverTimerRef.current);
      }
    };
  }, []);

  const activeCategory =
    categories.find((c) => c.id === activeCategoryId) || null;

  function scheduleCloseSidePanel() {
    if (closeHoverTimerRef.current) {
      window.clearTimeout(closeHoverTimerRef.current);
    }
    closeHoverTimerRef.current = window.setTimeout(() => {
      setActiveCategoryId(null);
    }, 220);
  }

  function cancelCloseSidePanel() {
    if (closeHoverTimerRef.current) {
      window.clearTimeout(closeHoverTimerRef.current);
      closeHoverTimerRef.current = null;
    }
  }

  return (
    <div className="relative flex items-center shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
        className="h-9 px-3.5 flex items-center justify-center gap-1.5 leading-none rounded-[6px] bg-[#B81D38] hover:bg-[#96152C] text-white text-[12.5px] font-semibold tracking-[-0.01em] shrink-0 whitespace-nowrap cursor-pointer transition-colors duration-150"
      >
        <span>New +</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-85 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Create new voucher or master record"
          onMouseEnter={cancelCloseSidePanel}
          onMouseLeave={scheduleCloseSidePanel}
          className="absolute right-0 top-full mt-2 z-50"
        >
          {isStaff ? (
            <div className="relative">
              {/* Compact Primary Dropdown Column */}
              <div className="w-[calc(100vw-1.5rem)] max-w-[276px] md:w-[236px] bg-white border border-[#D8E0EE] rounded-xl shadow-[0_20px_48px_-14px_rgba(20,32,74,0.22)] py-1.5">
                {/* Pinned Quick Action: Sales Order */}
                {canCreateOrders && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onMouseEnter={() => {
                        cancelCloseSidePanel();
                        setActiveCategoryId('commercial');
                      }}
                      onClick={() => {
                        onClose();
                        onNewSalesOrder();
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F4F6FA] flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#C8102E] shrink-0" />
                        <span className="text-xs font-semibold text-[#14204A] truncate">
                          New Sales Order
                        </span>
                      </span>
                      <kbd className="font-mono text-[10px] px-1.5 py-0.5 bg-[#EDF1F8] border border-[#D8E0EE] rounded text-[#5C6B8A] shrink-0">
                        N
                      </kbd>
                    </button>
                    <div className="my-1 border-t border-[#E8EEF7]" />
                  </>
                )}

                {/* Compact Category Trigger Rows */}
                <div className="px-3 pt-1 pb-1 text-[11px] font-medium text-[#5C6B8A]">
                  Browse by Group
                </div>
                <div className="space-y-0.5">
                  {categories.map((cat) => {
                    const Icon = cat.icon;
                    const isDesktopActive = activeCategoryId === cat.id;
                    const isMobileExpanded = mobileExpandedId === cat.id;

                    return (
                      <div key={cat.id}>
                        <button
                          type="button"
                          role="menuitem"
                          aria-haspopup="menu"
                          aria-expanded={isDesktopActive || isMobileExpanded}
                          onMouseEnter={() => {
                            cancelCloseSidePanel();
                            setActiveCategoryId(cat.id);
                          }}
                          onFocus={() => {
                            cancelCloseSidePanel();
                            setActiveCategoryId(cat.id);
                          }}
                          onClick={() => {
                            cancelCloseSidePanel();
                            setActiveCategoryId(cat.id);
                            setMobileExpandedId((prev) =>
                              prev === cat.id ? null : cat.id
                            );
                          }}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isDesktopActive
                              ? 'md:bg-[#EDF1F8] md:text-[#14204A]'
                              : 'hover:bg-[#F4F6FA]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <ChevronLeft
                              className={`hidden md:block w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                                isDesktopActive
                                  ? 'text-[#C8102E] -translate-x-0.5'
                                  : 'text-[#8A96B3]'
                              }`}
                            />
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isDesktopActive
                                  ? 'text-[#C8102E]'
                                  : 'text-[#44537A]'
                              }`}
                            />
                            <span className="text-xs font-medium text-[#14204A] truncate">
                              {cat.label}
                            </span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-[11px] tabular-nums text-[#8A96B3]">
                              {cat.items.length}
                            </span>
                            <ChevronRight
                              className={`md:hidden w-3.5 h-3.5 text-[#8A96B3] transition-transform duration-150 ${
                                isMobileExpanded ? 'rotate-90 text-[#C8102E]' : ''
                              }`}
                            />
                          </span>
                        </button>

                        {/* Mobile / Narrow Viewport Inline Accordion Submenu */}
                        {isMobileExpanded && (
                          <div className="md:hidden bg-[#F8FAFD] border-y border-[#E8EEF7] py-1">
                            {cat.items.map((item) => {
                              const ItemIcon = item.icon;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  role="menuitem"
                                  disabled={item.disabled}
                                  onClick={item.onSelect}
                                  className="w-full pl-8 pr-3 py-2 text-left hover:bg-[#EDF1F8] disabled:opacity-45 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <ItemIcon
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        item.accent
                                          ? 'text-[#C8102E]'
                                          : 'text-[#44537A]'
                                      }`}
                                    />
                                    <span className="min-w-0">
                                      <span className="block text-xs font-medium text-[#14204A] truncate">
                                        {item.label}
                                      </span>
                                      <span className="block text-[11px] text-[#5C6B8A] truncate">
                                        {item.description}
                                      </span>
                                    </span>
                                  </span>
                                  {item.shortcut && (
                                    <kbd className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-[#D8E0EE] rounded text-[#5C6B8A] shrink-0">
                                      {item.shortcut}
                                    </kbd>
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

                {/* Direct Action: CRM Ticket */}
                {canReplyTickets && (
                  <>
                    <div className="my-1 border-t border-[#E8EEF7]" />
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!hasParties}
                      onMouseEnter={() => {
                        cancelCloseSidePanel();
                        setActiveCategoryId(null);
                      }}
                      onClick={() => {
                        onClose();
                        onNewTicket();
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F4F6FA] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <MessageSquarePlus className="w-4 h-4 text-[#44537A] shrink-0" />
                      <span className="text-xs font-medium text-[#14204A] truncate">
                        New CRM Ticket
                      </span>
                    </button>
                  </>
                )}
              </div>

              {/* Desktop Side-Extended Flyout Panel (extends cleanly to the left of primary dropdown) */}
              {activeCategory && (
                <div
                  role="menu"
                  aria-label={activeCategory.label}
                  onMouseEnter={cancelCloseSidePanel}
                  className="hidden md:block absolute right-full top-0 pr-2 z-50"
                >
                  <div className="w-[272px] bg-white border border-[#D8E0EE] rounded-xl shadow-[0_20px_48px_-14px_rgba(20,32,74,0.22)] py-1.5">
                    <div className="px-3 pt-1 pb-1.5 border-b border-[#E8EEF7] flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#14204A]">
                        {activeCategory.label}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-[#8A96B3]">
                        {activeCategory.items.length}{' '}
                        {activeCategory.items.length === 1 ? 'option' : 'options'}
                      </span>
                    </div>
                    <div className="py-1">
                      {activeCategory.items.map((item) => {
                        const ItemIcon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            disabled={item.disabled}
                            onClick={item.onSelect}
                            className="w-full px-3 py-2 text-left hover:bg-[#F4F6FA] disabled:opacity-45 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <ItemIcon
                                className={`w-4 h-4 shrink-0 ${
                                  item.accent ? 'text-[#C8102E]' : 'text-[#44537A]'
                                }`}
                              />
                              <span className="min-w-0">
                                <span className="block text-xs font-medium text-[#14204A] truncate">
                                  {item.label}
                                </span>
                                <span className="block text-[11px] text-[#5C6B8A] truncate">
                                  {item.description}
                                </span>
                              </span>
                            </span>
                            {item.shortcut && (
                              <kbd className="font-mono text-[10px] px-1.5 py-0.5 bg-[#EDF1F8] border border-[#D8E0EE] rounded text-[#5C6B8A] shrink-0">
                                {item.shortcut}
                              </kbd>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Compact Portal Menu (Client / Agent) */
            <div className="w-[calc(100vw-1.5rem)] max-w-[288px] bg-white border border-[#D8E0EE] rounded-xl shadow-[0_20px_48px_-14px_rgba(20,32,74,0.22)] py-1.5">
              <div className="px-3 pt-1.5 pb-1 text-[11px] font-medium text-[#5C6B8A]">
                {isAgentPortal
                  ? 'Agent Portal Requests'
                  : 'Client Portal Requests'}
              </div>
              {canCreateOrders && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClose();
                    onNewSalesOrder();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#F4F6FA] flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#C8102E] shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-[#14204A] truncate">
                      {isAgentPortal
                        ? 'New Agent Indent / Order'
                        : 'New Sales Order Request'}
                    </span>
                    <span className="block text-[11px] text-[#5C6B8A] truncate">
                      {isAgentPortal
                        ? 'Place order for an assigned party with Agent Serial#'
                        : 'Submit draft order for mill approval'}
                    </span>
                  </span>
                </button>
              )}
              {canReplyTickets && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!hasParties}
                  onClick={() => {
                    onClose();
                    onNewTicket();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#F4F6FA] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <MessageSquarePlus className="w-4 h-4 text-[#44537A] shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-[#14204A] truncate">
                      New CRM Support Ticket
                    </span>
                    <span className="block text-[11px] text-[#5C6B8A] truncate">
                      Request LR copy, invoice, or dispatch update
                    </span>
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
