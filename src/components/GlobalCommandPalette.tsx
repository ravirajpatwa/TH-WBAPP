import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Building2,
  ClipboardList,
  CornerDownLeft,
  FileSpreadsheet,
  FileText,
  Package,
  Plus,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  BaleMovement,
  CatalogItem,
  CurrencyCode,
  formatMoney,
  getBaleMovementStatusTextClass,
  getItemStatusTextClass,
  getPartyStatusTextClass,
  getStatusTextClass,
  isItemDeactivated,
  isStaffRole,
  normalizeItemBadge,
  normalizeItemStatus,
  PackingSlip,
  Party,
  SalesOrder,
  UserRole,
} from '../types';

export type CommandResultItem =
  | {
      key: string;
      group: 'Sales Orders';
      title: string;
      subtitle: string;
      meta: string;
      metaClass?: string;
      kind: 'order';
      orderId: string;
    }
  | {
      key: string;
      group: 'Packing Slips';
      title: string;
      subtitle: string;
      meta: string;
      metaClass?: string;
      kind: 'slip';
      slipId: string;
    }
  | {
      key: string;
      group: 'Bale Movements';
      title: string;
      subtitle: string;
      meta: string;
      metaClass?: string;
      kind: 'bale';
      baleNumber: string;
    }
  | {
      key: string;
      group: 'Parties';
      title: string;
      subtitle: string;
      meta: string;
      metaClass?: string;
      kind: 'party';
      partyId: string;
    }
  | {
      key: string;
      group: 'Items & Qualities';
      title: string;
      subtitle: string;
      meta: string;
      metaClass?: string;
      kind: 'item';
      itemName: string;
    }
  | {
      key: string;
      group: 'Quick Actions';
      title: string;
      subtitle: string;
      meta: string;
      metaClass?: string;
      kind: 'action';
      actionId: 'balance-report' | 'new-order';
    };

interface GlobalCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  role: UserRole;
  currency: CurrencyCode;
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  parties: Party[];
  items: CatalogItem[];
  onSelectResult: (item: CommandResultItem) => void;
}

export const GlobalCommandPalette: React.FC<GlobalCommandPaletteProps> = ({
  open,
  onClose,
  role,
  currency,
  orders,
  packingSlips,
  baleMovements,
  parties,
  items,
  onSelectResult,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const isStaff = isStaffRole(role);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const results = useMemo<CommandResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const out: CommandResultItem[] = [];

    // 1. Quick Actions
    const quickActions: CommandResultItem[] = [
      {
        key: 'action-balance-report',
        group: 'Quick Actions',
        title: 'Partywise Balance Due Statement',
        subtitle: 'Open partywise pending order quantities and export report',
        meta: 'Report',
        metaClass: 'text-[#596273]',
        kind: 'action',
        actionId: 'balance-report',
      },
    ];
    if (isStaff) {
      quickActions.push({
        key: 'action-new-order',
        group: 'Quick Actions',
        title: 'Create New Sales Order',
        subtitle: 'Open new sales order entry drawer',
        meta: 'Action',
        metaClass: 'text-[#B81D38]',
        kind: 'action',
        actionId: 'new-order',
      });
    }

    if (!q) {
      out.push(...quickActions);
    } else {
      for (const act of quickActions) {
        if (
          act.title.toLowerCase().includes(q) ||
          act.subtitle.toLowerCase().includes(q)
        ) {
          out.push(act);
        }
      }
    }

    // 2. Sales Orders
    const matchedOrders = (q
      ? orders.filter((o) => {
          const hay = [
            o.globalOrderNumber,
            o.partyOrderNumber,
            o.partyName,
            o.partyCode,
            o.status,
            o.agentName,
            o.poRef,
            o.orderDate,
            o.lrNumber,
            o.invoiceNumber,
            ...(o.lineItems || []).map((li) => `${li.itemName} ${li.shade || ''} ${li.sku || ''}`),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : orders
    ).slice(0, q ? 8 : 5);

    for (const order of matchedOrders) {
      const orderRef = order.globalOrderNumber || order.partyOrderNumber || order.id;
      const lineCount = order.lineItems?.length || 0;
      const totalVal =
        Number(order.totalAmount) ||
        (order.lineItems || []).reduce(
          (sum, li) => sum + (Number(li.orderedQty) || 0) * (Number(li.rate) || 0),
          0
        );
      out.push({
        key: `order-${order.id}`,
        group: 'Sales Orders',
        title: `${orderRef} — ${order.partyName}`,
        subtitle: `${order.orderDate || 'No date'} · ${lineCount} line${
          lineCount === 1 ? '' : 's'
        }${totalVal > 0 ? ` · ${formatMoney(totalVal, currency)}` : ''}`,
        meta: order.status,
        metaClass: getStatusTextClass(order.status),
        kind: 'order',
        orderId: order.id,
      });
    }

    // 3. Packing Slips
    const matchedSlips = (q
      ? packingSlips.filter((s) => {
          const hay = [
            s.serialNumber,
            s.partySerialNumber,
            s.orderNumber,
            s.partyName,
            s.transport,
            s.bookingStation,
            s.lrNumber,
            s.date,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : packingSlips
    ).slice(0, q ? 6 : 3);

    for (const slip of matchedSlips) {
      out.push({
        key: `slip-${slip.id}`,
        group: 'Packing Slips',
        title: `${slip.serialNumber} — ${slip.partyName}`,
        subtitle: `${slip.date || ''} · Order ${slip.orderNumber || '—'}${
          slip.lrNumber ? ` · LR ${slip.lrNumber}` : ''
        }`,
        meta: `${slip.baleCount || 0} bale${slip.baleCount === 1 ? '' : 's'}`,
        metaClass: 'text-[#596273]',
        kind: 'slip',
        slipId: slip.id,
      });
    }

    // 4. Bale Movements
    const matchedBales = (q
      ? baleMovements.filter((b) => {
          const hay = [
            b.baleNumber,
            b.partyName,
            b.orderNumber,
            b.packingSlipNumber,
            b.transport,
            b.lrNumber,
            b.invoiceNumber,
            b.status,
            b.quality,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : baleMovements
    ).slice(0, q ? 6 : 3);

    for (const bale of matchedBales) {
      out.push({
        key: `bale-${bale.id}`,
        group: 'Bale Movements',
        title: `${bale.baleNumber} — ${bale.partyName}`,
        subtitle: `${bale.movementDate || ''} · ${bale.transport || 'Transport'}${
          bale.lrNumber ? ` · LR ${bale.lrNumber}` : ''
        }`,
        meta: bale.status,
        metaClass: getBaleMovementStatusTextClass(bale.status),
        kind: 'bale',
        baleNumber: bale.baleNumber,
      });
    }

    // 5. Parties
    if (isStaff || parties.length > 0) {
      const matchedParties = (q
        ? parties.filter((p) => {
            const hay = [
              p.name,
              p.code,
              p.city,
              p.gstin,
              p.contactName,
              p.phone,
              p.portalGmail,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return hay.includes(q);
          })
        : parties
      ).slice(0, q ? 6 : 3);

      for (const party of matchedParties) {
        const accountStatus = party.accountStatus || 'Active';
        out.push({
          key: `party-${party.id}`,
          group: 'Parties',
          title: party.name,
          subtitle:
            [party.code, party.city, party.gstin].filter(Boolean).join(' · ') ||
            'Party Master',
          meta: accountStatus,
          metaClass: getPartyStatusTextClass(accountStatus),
          kind: 'party',
          partyId: party.id,
        });
      }
    }

    // 6. Items & Qualities
    const searchableItems = isStaff
      ? items
      : items.filter((it) => !isItemDeactivated(it));
    const matchedItems = (q
      ? searchableItems.filter((it) => {
          const st = normalizeItemStatus(
            it.itemStatus ?? (it.catalogVisible === false ? 'Deactivated' : 'Active')
          );
          const hay = [
            it.name,
            it.displayName,
            normalizeItemBadge(it.itemBadge),
            it.itemCode,
            it.sku,
            it.category,
            it.group,
            it.fabrics,
            it.unit,
            st,
            it.statusReason || '',
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : searchableItems
    ).slice(0, q ? 6 : 3);

    for (const item of matchedItems) {
      const itemStatus = normalizeItemStatus(
        item.itemStatus ?? (item.catalogVisible === false ? 'Deactivated' : 'Active')
      );
      const badgeLabel = normalizeItemBadge(item.itemBadge);
      out.push({
        key: `item-${item.id}`,
        group: 'Items & Qualities',
        title: item.displayName || item.name,
        subtitle:
          [
            badgeLabel ? `[${badgeLabel}]` : '',
            item.itemCode ? `Code ${item.itemCode}` : '',
            item.group || item.category,
            item.fabrics,
            itemStatus !== 'Active' && item.statusReason ? item.statusReason : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'Catalog Quality',
        meta:
          itemStatus !== 'Active'
            ? itemStatus
            : typeof item.defaultRate === 'number' && item.defaultRate > 0
            ? `${formatMoney(item.defaultRate, currency)}/${item.unit || 'Mtr'}`
            : item.unit || 'Mtr',
        metaClass:
          itemStatus !== 'Active'
            ? getItemStatusTextClass(itemStatus)
            : 'text-[#596273]',
        kind: 'item',
        itemName: item.name,
      });
    }

    return out;
  }, [query, orders, packingSlips, baleMovements, parties, items, currency, isStaff]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          results.length > 0 ? (prev - 1 + results.length) % results.length : 0
        );
        return;
      }
      if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        const chosen = results[activeIndex];
        onClose();
        onSelectResult(chosen);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, results, activeIndex, onClose, onSelectResult]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-cmd-index="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const grouped = useMemo(() => {
    const groups: { name: CommandResultItem['group']; items: { item: CommandResultItem; flatIndex: number }[] }[] =
      [];
    const map = new Map<
      CommandResultItem['group'],
      { item: CommandResultItem; flatIndex: number }[]
    >();
    results.forEach((item, flatIndex) => {
      let bucket = map.get(item.group);
      if (!bucket) {
        bucket = [];
        map.set(item.group, bucket);
        groups.push({ name: item.group, items: bucket });
      }
      bucket.push({ item, flatIndex });
    });
    return groups;
  }, [results]);

  function renderIcon(item: CommandResultItem, isActive: boolean) {
    const baseClass = isActive
      ? 'w-4 h-4 text-[#141923] shrink-0 transition-colors duration-150'
      : 'w-4 h-4 text-[#596273] shrink-0 transition-colors duration-150';
    switch (item.kind) {
      case 'order':
        return <ClipboardList className={baseClass} />;
      case 'slip':
        return <FileText className={baseClass} />;
      case 'bale':
        return <Truck className={baseClass} />;
      case 'party':
        return <Building2 className={baseClass} />;
      case 'item':
        return <Package className={baseClass} />;
      case 'action':
        return item.actionId === 'new-order' ? (
          <Plus className="w-4 h-4 text-[#B81D38] shrink-0" />
        ) : (
          <FileSpreadsheet className={baseClass} />
        );
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Search"
        >
          <motion.div
            data-motion-managed="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            onClick={onClose}
            className="fixed inset-0 bg-[#141923]/38 backdrop-blur-[6px]"
          />

          <motion.div
            data-motion-managed="true"
            initial={{ opacity: 0, y: -8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-2xl bg-white border border-[#141923]/12 rounded-[10px] shadow-[var(--shadow-sheet)] overflow-hidden flex flex-col max-h-[76vh]"
          >
            {/* Spotlight Search Input Header */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#141923]/10 bg-[#F7F8FA]/80">
              <Search className="w-4 h-4 text-[#596273] shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search orders, packing slips, bales, parties, or qualities…"
                className="flex-1 bg-transparent text-[14px] text-[#141923] placeholder:text-[#596273]/70 focus:outline-none"
                aria-label="Quick search input"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  className="text-[12px] font-medium text-[#596273] hover:text-[#141923] px-2 py-1 rounded-[4px] hover:bg-[#141923]/[0.06] transition-colors cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick search"
                className="h-8 w-8 inline-flex items-center justify-center text-[#596273] hover:text-[#141923] hover:bg-[#141923]/[0.06] rounded-[6px] transition-colors cursor-pointer active:scale-[0.96]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Results List */}
            <div ref={listRef} className="overflow-y-auto divide-y divide-[#141923]/[0.07]">
              {grouped.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-1.5">
                  <Search className="w-6 h-6 text-[#596273]/40 mx-auto mb-2" aria-hidden="true" />
                  <p className="text-[14px] font-semibold text-[#141923]">
                    No matches for &ldquo;{query.trim()}&rdquo;
                  </p>
                  <p className="text-[12px] text-[#596273] max-w-sm mx-auto">
                    Try an order number, party name, LR number, bale number, or fabric quality.
                  </p>
                </div>
              ) : (
                grouped.map((group) => (
                  <div key={group.name} className="py-2">
                    <div className="px-4 pb-1.5 text-[12px] font-medium text-[#596273]">
                      {group.name}
                    </div>
                    <div className="px-2 space-y-0.5">
                      {group.items.map(({ item, flatIndex }) => {
                        const isActive = flatIndex === activeIndex;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            data-cmd-index={flatIndex}
                            onMouseEnter={() => setActiveIndex(flatIndex)}
                            onClick={() => {
                              onClose();
                              onSelectResult(item);
                            }}
                            className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[6px] text-left transition-colors duration-150 cursor-pointer active:scale-[0.995] ${
                              isActive
                                ? 'bg-[#F7F8FA] text-[#141923]'
                                : 'text-[#141923] hover:bg-[#F7F8FA]/70'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {renderIcon(item, isActive)}
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-medium text-[#141923] truncate">
                                  {item.title}
                                </div>
                                <div className="text-[12px] text-[#596273] tabular-nums truncate">
                                  {item.subtitle}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`text-[12px] font-medium font-mono tabular-nums ${
                                  item.metaClass || 'text-[#596273]'
                                }`}
                              >
                                {item.meta}
                              </span>
                              {isActive && (
                                <CornerDownLeft
                                  className="w-3.5 h-3.5 text-[#B81D38]"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Hints */}
            <div className="px-4 py-2.5 border-t border-[#141923]/10 bg-[#F7F8FA]/80 flex items-center justify-between text-[11px] text-[#596273]">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="kbd-key">↑↓</kbd>
                  <span>Navigate</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="kbd-key">Enter</kbd>
                  <span>Open</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <kbd className="kbd-key">Esc</kbd>
                  <span>Close</span>
                </span>
              </div>
              <span className="hidden sm:inline font-mono tabular-nums">
                {results.length} result{results.length === 1 ? '' : 's'}
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
