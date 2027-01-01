import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  ALT_UNITS,
  calcQtyFromBales,
  calcWholeBalesFromQty,
  CatalogItem,
  computeContiguousItemGroups,
  computeOrderMetrics,
  CurrencyCode,
  DEFAULT_SUB_QUALITY,
  formatMoney,
  getItemBaleSizeForMode,
  getItemSubQualities,
  getSubQualityOptions,
  getTransportModeMeta,
  isItemBookingOnHold,
  isItemDeactivated,
  normalizeTransportMode,
  OrderLineItem,
  OrderPriority,
  OrderStatus,
  PAYMENT_TERMS,
  SalesOrder,
  SuperAdminOrderEditPayload,
  TRANSPORT_MODES,
  TRANSPORTERS,
  TransportMode,
  UNITS,
  UserRole,
} from '../types';
import { SubQualityCombobox } from './SubQualityCombobox';
import { MentionInput } from './MentionComposer';
import { MentionParticipant } from '../utils/mentions';

interface EditSalesOrderModalProps {
  order: SalesOrder | null;
  role: UserRole;
  currency: CurrencyCode;
  items: CatalogItem[];
  masterTransports?: string[];
  mentionParticipants?: MentionParticipant[];
  onClose: () => void;
  onSave: (order: SalesOrder, payload: SuperAdminOrderEditPayload) => Promise<void>;
}

const ORDER_STATUS_OPTIONS: readonly OrderStatus[] = [
  'Draft',
  'Open',
  'Partially Shipped',
  'Ready to Close',
  'Closed',
  'Cancelled',
];

type EditableLineItem = OrderLineItem & {
  _baleOverridden?: boolean;
  _qtyDriver?: 'bales' | 'qty';
};

export const EditSalesOrderModal: React.FC<EditSalesOrderModalProps> = ({
  order,
  role,
  currency,
  items,
  masterTransports,
  mentionParticipants = [],
  onClose,
  onSave,
}) => {
  const [orderDate, setOrderDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [poRef, setPoRef] = useState('');
  const [priority, setPriority] = useState<OrderPriority>('Normal');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [transport, setTransport] = useState('');
  const [transportMode, setTransportMode] = useState<TransportMode | ''>('');
  const [bookingStation, setBookingStation] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [lrNumber, setLrNumber] = useState('');
  const [baleCount, setBaleCount] = useState(0);
  const [toleranceClosed, setToleranceClosed] = useState(false);
  const [notes, setNotes] = useState('');
  const [subQualityAutoOpen, setSubQualityAutoOpen] = useState<{
    rowIdx: number;
    nonce: number;
  }>({ rowIdx: -1, nonce: 0 });
  const [statusMode, setStatusMode] = useState<'auto' | OrderStatus>('auto');
  const [transportChargesInput, setTransportChargesInput] = useState('');
  const [roundOffInput, setRoundOffInput] = useState('');
  const [lineItems, setLineItems] = useState<EditableLineItem[]>([]);
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    const initMode = normalizeTransportMode(order.transportMode);
    setOrderDate(order.orderDate || new Date().toISOString().slice(0, 10));
    setDueDate(order.dueDate || '');
    setPoRef(order.poRef || '');
    setPriority(order.priority || 'Normal');
    setPaymentTerms(order.paymentTerms || PAYMENT_TERMS[0]);
    setTransport(order.transport || TRANSPORTERS[0]);
    setTransportMode(initMode);
    setBookingStation(order.bookingStation || '');
    setInvoiceNumber(order.invoiceNumber || '');
    setLrNumber(order.lrNumber || '');
    setBaleCount(order.baleCount || 0);
    setToleranceClosed(Boolean(order.toleranceClosed));
    setNotes(order.notes || '');
    setStatusMode('auto');
    setTransportChargesInput(
      order.transportCharges ? String(order.transportCharges) : ''
    );
    setRoundOffInput(order.roundOff ? String(order.roundOff) : '');

    const matchCatalog = (l: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName'>) => {
      if (l.itemId) {
        const byId = items.find((it) => it.id === l.itemId);
        if (byId) return byId;
      }
      const cleanSku = (l.sku || '').trim().toUpperCase();
      if (cleanSku) {
        const bySku = items.find(
          (it) =>
            (it.itemCode || '').toUpperCase() === cleanSku ||
            (it.sku || '').toUpperCase() === cleanSku
        );
        if (bySku) return bySku;
      }
      const cleanName = (l.itemName || '').trim().toLowerCase();
      if (cleanName) {
        return items.find(
          (it) =>
            (it.displayName || '').trim().toLowerCase() === cleanName ||
            it.name.trim().toLowerCase() === cleanName
        );
      }
      return undefined;
    };

    setLineItems(
      order.lineItems.length > 0
        ? order.lineItems.map((l): EditableLineItem => {
            const cat = matchCatalog(l);
            const catalogSize = getItemBaleSizeForMode(cat, initMode);
            const savedSize =
              typeof l.baleSize === 'number' && l.baleSize > 0 ? l.baleSize : 0;
            const effectiveSize = savedSize > 0 ? savedSize : catalogSize;
            const isOverridden =
              savedSize > 0 && catalogSize > 0 ? savedSize !== catalogSize : false;
            const isBaleAlt =
              !l.altUnit || l.altUnit.toLowerCase().startsWith('bale');
            const matchesExactBales =
              isBaleAlt &&
              effectiveSize > 0 &&
              Number(l.altQty || 0) > 0 &&
              Math.abs(
                (Number(l.orderedQty) || 0) -
                  calcQtyFromBales(Number(l.altQty), effectiveSize)
              ) < 0.01;
            return {
              ...l,
              baleSize: effectiveSize > 0 ? effectiveSize : undefined,
              _baleOverridden: isOverridden,
              _qtyDriver: matchesExactBales ? 'bales' : 'qty',
            };
          })
        : [
            {
              itemId: items[0]?.id || 'custom-item',
              sku: items[0]?.itemCode || items[0]?.sku || 'ITEM',
              itemName: items[0]?.displayName || items[0]?.name || 'Handloom Quality',
              shade: 'Standard',
              unit: items[0]?.unit || 'PAIRS',
              orderedQty: 100,
              dispatchedQty: 0,
              baleSize: getItemBaleSizeForMode(items[0], initMode) || undefined,
              rate: items[0]?.defaultRate || 0,
              amount: 0,
              _baleOverridden: false,
              _qtyDriver: 'qty',
            },
          ]
    );
    setEditReason('');
    setError(null);
  }, [order, items]);

  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, saving, onClose]);

  const parsedTransportCharges = useMemo(() => {
    const n = Number(transportChargesInput);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }, [transportChargesInput]);

  const parsedRoundOff = useMemo(() => {
    const n = Number(roundOffInput);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }, [roundOffInput]);

  const metrics = useMemo(
    () =>
      computeOrderMetrics(
        lineItems,
        toleranceClosed,
        {
          type: order?.discountType,
          value: order?.discountValue,
        },
        {
          transportCharges: parsedTransportCharges,
          roundOff: parsedRoundOff,
        }
      ),
    [
      lineItems,
      toleranceClosed,
      order?.discountType,
      order?.discountValue,
      parsedTransportCharges,
      parsedRoundOff,
    ]
  );

  const transportOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...(transport ? [transport] : []),
          ...(masterTransports || []),
          ...TRANSPORTERS,
        ])
      ),
    [transport, masterTransports]
  );

  const paymentTermsOptions = useMemo(
    () =>
      Array.from(
        new Set([...(paymentTerms ? [paymentTerms] : []), ...PAYMENT_TERMS])
      ),
    [paymentTerms]
  );

  const activeModeMeta = useMemo(
    () => getTransportModeMeta(transportMode),
    [transportMode]
  );

  const derivedLineBales = useMemo(() => {
    const sum = lineItems.reduce((acc, line) => {
      if ((line.altUnit || '').toLowerCase().startsWith('bale') && Number(line.altQty || 0) > 0) {
        return acc + Number(line.altQty || 0);
      }
      if ((line.unit || '').toLowerCase().startsWith('bale') && Number(line.orderedQty || 0) > 0) {
        return acc + Number(line.orderedQty || 0);
      }
      return acc;
    }, 0);
    return Math.round(sum * 100) / 100;
  }, [lineItems]);

  const selectableItems = useMemo(
    () => items.filter((it) => !isItemDeactivated(it)),
    [items]
  );

  const lineItemGroups = useMemo(
    () =>
      computeContiguousItemGroups(
        lineItems,
        (l) => l.itemId || l.itemName.trim()
      ),
    [lineItems]
  );

  // Strictly Super Admin only
  if (!order || role !== 'super_admin') return null;

  const amountDelta = metrics.totalAmount - (order.totalAmount || 0);

  function findCatalogItemForLine(line: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName'>): CatalogItem | undefined {
    if (line.itemId) {
      const byId = items.find((it) => it.id === line.itemId);
      if (byId) return byId;
    }
    const cleanSku = (line.sku || '').trim().toUpperCase();
    if (cleanSku) {
      const bySku = items.find(
        (it) =>
          (it.itemCode || '').toUpperCase() === cleanSku ||
          (it.sku || '').toUpperCase() === cleanSku
      );
      if (bySku) return bySku;
    }
    const cleanName = (line.itemName || '').trim().toLowerCase();
    if (cleanName) {
      return items.find(
        (it) =>
          (it.displayName || '').trim().toLowerCase() === cleanName ||
          it.name.trim().toLowerCase() === cleanName
      );
    }
    return undefined;
  }

  function getCatalogBaleSize(
    line: Pick<OrderLineItem, 'itemId' | 'sku' | 'itemName'>,
    mode: TransportMode | '' = transportMode
  ): number {
    return getItemBaleSizeForMode(findCatalogItemForLine(line), mode);
  }

  function getLineBaleSize(
    line: Pick<EditableLineItem, 'itemId' | 'sku' | 'itemName' | 'baleSize' | '_baleOverridden'>,
    mode: TransportMode | '' = transportMode
  ): number {
    if (line._baleOverridden) {
      return Math.max(0, Number(line.baleSize) || 0);
    }
    const catalogSize = getCatalogBaleSize(line, mode);
    if (catalogSize > 0) return catalogSize;
    return Math.max(0, Number(line.baleSize) || 0);
  }

  function sumBalesForLines(rows: EditableLineItem[]): number {
    const sum = rows.reduce((acc, line) => {
      if ((line.altUnit || '').toLowerCase().startsWith('bale') && Number(line.altQty || 0) > 0) {
        return acc + Number(line.altQty || 0);
      }
      if ((line.unit || '').toLowerCase().startsWith('bale') && Number(line.orderedQty || 0) > 0) {
        return acc + Number(line.orderedQty || 0);
      }
      return acc;
    }, 0);
    return Math.round(sum * 100) / 100;
  }

  function handleTransportModeChange(nextMode: TransportMode | '') {
    setTransportMode(nextMode);
    setLineItems((prev) => {
      const updated = prev.map((line) => {
        const isBaleAlt = !line.altUnit || line.altUnit.toLowerCase().startsWith('bale');
        const nextCatalogSize = getCatalogBaleSize(line, nextMode);
        const effectiveSize = line._baleOverridden
          ? Math.max(0, Number(line.baleSize) || 0)
          : nextCatalogSize;
        const nextLine: EditableLineItem = {
          ...line,
          baleSize: line._baleOverridden
            ? line.baleSize
            : nextCatalogSize > 0
            ? nextCatalogSize
            : undefined,
        };
        if (!nextMode || !isBaleAlt || effectiveSize <= 0) return nextLine;

        if (line._qtyDriver === 'bales' && Number(line.altQty || 0) > 0) {
          const orderedQty = calcQtyFromBales(Number(line.altQty), effectiveSize);
          const dispatchedQty = Math.max(
            0,
            Math.min(orderedQty, Number(line.dispatchedQty) || 0)
          );
          return {
            ...nextLine,
            orderedQty,
            dispatchedQty,
            amount: Math.round(orderedQty * line.rate),
          };
        }
        if (line.orderedQty > 0) {
          return {
            ...nextLine,
            altUnit: 'Bales',
            altQty: calcWholeBalesFromQty(line.orderedQty, effectiveSize),
          };
        }
        return nextLine;
      });
      if (nextMode) {
        const nextSum = sumBalesForLines(updated);
        if (nextSum > 0) setBaleCount(nextSum);
      }
      return updated;
    });
  }

  function updateLine(idx: number, patch: Partial<EditableLineItem>) {
    setLineItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const merged = { ...row, ...patch };
        const orderedQty = Math.max(0, Number(merged.orderedQty) || 0);
        const dispatchedQty = Math.max(
          0,
          Math.min(orderedQty, Number(merged.dispatchedQty) || 0)
        );
        const rate = Math.max(0, Number(merged.rate) || 0);
        return {
          ...merged,
          orderedQty,
          dispatchedQty,
          rate,
          amount: Math.round(orderedQty * rate),
        };
      })
    );
  }

  function handleLineBaleSizeChange(idx: number, rawValue: string) {
    const trimmed = rawValue.trim();
    const parsed = trimmed === '' ? 0 : Math.max(0, Number(trimmed) || 0);
    setLineItems((prev) => {
      const updated = prev.map((row, i) => {
        if (i !== idx) return row;
        const isBaleAlt = !row.altUnit || row.altUnit.toLowerCase().startsWith('bale');
        let orderedQty = row.orderedQty;
        let dispatchedQty = row.dispatchedQty;
        let altQty = row.altQty;
        let altUnit = row.altUnit;

        if (parsed > 0 && isBaleAlt) {
          if (row._qtyDriver === 'bales' && Number(row.altQty || 0) > 0) {
            orderedQty = calcQtyFromBales(Number(row.altQty), parsed);
            dispatchedQty = Math.max(0, Math.min(orderedQty, Number(row.dispatchedQty) || 0));
          } else if (row.orderedQty > 0) {
            altQty = calcWholeBalesFromQty(row.orderedQty, parsed);
            altUnit = 'Bales';
          }
        }
        return {
          ...row,
          baleSize: parsed > 0 ? parsed : undefined,
          _baleOverridden: true,
          orderedQty,
          dispatchedQty,
          amount: Math.round(orderedQty * row.rate),
          altQty,
          altUnit,
        };
      });
      const nextSum = sumBalesForLines(updated);
      if (nextSum > 0) setBaleCount(nextSum);
      return updated;
    });
  }

  function handleResetLineBaleSize(idx: number) {
    setLineItems((prev) => {
      const updated = prev.map((row, i) => {
        if (i !== idx) return row;
        const catalogSize = getCatalogBaleSize(row, transportMode);
        const isBaleAlt = !row.altUnit || row.altUnit.toLowerCase().startsWith('bale');
        let orderedQty = row.orderedQty;
        let dispatchedQty = row.dispatchedQty;
        let altQty = row.altQty;
        let altUnit = row.altUnit;

        if (catalogSize > 0 && isBaleAlt) {
          if (row._qtyDriver === 'bales' && Number(row.altQty || 0) > 0) {
            orderedQty = calcQtyFromBales(Number(row.altQty), catalogSize);
            dispatchedQty = Math.max(0, Math.min(orderedQty, Number(row.dispatchedQty) || 0));
          } else if (row.orderedQty > 0) {
            altQty = calcWholeBalesFromQty(row.orderedQty, catalogSize);
            altUnit = 'Bales';
          }
        }
        return {
          ...row,
          baleSize: catalogSize > 0 ? catalogSize : undefined,
          _baleOverridden: false,
          orderedQty,
          dispatchedQty,
          amount: Math.round(orderedQty * row.rate),
          altQty,
          altUnit,
        };
      });
      const nextSum = sumBalesForLines(updated);
      if (nextSum > 0) setBaleCount(nextSum);
      return updated;
    });
  }

  function handleOrderedQtyEdit(idx: number, rawValue: string) {
    const qty = Math.max(0, Number(rawValue) || 0);
    setLineItems((prev) => {
      const updated = prev.map((row, i) => {
        if (i !== idx) return row;
        const baleSize = getLineBaleSize(row, transportMode);
        const isBaleAlt = !row.altUnit || row.altUnit.toLowerCase().startsWith('bale');
        const shouldSync = baleSize > 0 && isBaleAlt;
        const dispatchedQty = Math.max(0, Math.min(qty, Number(row.dispatchedQty) || 0));
        return {
          ...row,
          orderedQty: qty,
          dispatchedQty,
          amount: Math.round(qty * row.rate),
          altQty: shouldSync ? calcWholeBalesFromQty(qty, baleSize) : row.altQty,
          altUnit: shouldSync && qty > 0 ? 'Bales' : row.altUnit,
          _qtyDriver: 'qty' as const,
        };
      });
      const nextSum = sumBalesForLines(updated);
      if (nextSum > 0) setBaleCount(nextSum);
      return updated;
    });
  }

  function handleAltQtyEdit(idx: number, rawValue: string) {
    const trimmed = rawValue.trim();
    const parsed = trimmed === '' ? undefined : Math.max(0, Number(trimmed) || 0);
    setLineItems((prev) => {
      const updated = prev.map((row, i) => {
        if (i !== idx) return row;
        const effectiveAltUnit = row.altUnit || 'Bales';
        const baleSize = getLineBaleSize(row, transportMode);
        const isBaleAlt = effectiveAltUnit.toLowerCase().startsWith('bale');
        let orderedQty = row.orderedQty;
        if (baleSize > 0 && isBaleAlt && parsed && parsed > 0) {
          orderedQty = calcQtyFromBales(parsed, baleSize);
        }
        const dispatchedQty = Math.max(0, Math.min(orderedQty, Number(row.dispatchedQty) || 0));
        return {
          ...row,
          orderedQty,
          dispatchedQty,
          amount: Math.round(orderedQty * row.rate),
          altQty: parsed && parsed > 0 ? parsed : undefined,
          altUnit: parsed && parsed > 0 ? effectiveAltUnit : row.altUnit,
          _qtyDriver: 'bales' as const,
        };
      });
      const nextSum = sumBalesForLines(updated);
      if (nextSum > 0) setBaleCount(nextSum);
      return updated;
    });
  }

  function handleAltUnitEdit(idx: number, nextAltUnit: string) {
    setLineItems((prev) => {
      const updated = prev.map((row, i) => {
        if (i !== idx) return row;
        const baleSize = getLineBaleSize(row, transportMode);
        const isBaleAlt = nextAltUnit.toLowerCase().startsWith('bale');
        let altQty = row.altQty;
        if (isBaleAlt && baleSize > 0 && row.orderedQty > 0) {
          altQty = calcWholeBalesFromQty(row.orderedQty, baleSize);
        }
        return {
          ...row,
          altUnit: nextAltUnit,
          altQty,
        };
      });
      const nextSum = sumBalesForLines(updated);
      if (nextSum > 0) setBaleCount(nextSum);
      return updated;
    });
  }

  function handleCatalogSelect(idx: number, selectedId: string) {
    const found = items.find((it) => it.id === selectedId);
    if (!found || isItemDeactivated(found)) return;
    const baleSize = getItemBaleSizeForMode(found, transportMode);
    setLineItems((prev) => {
      const updated = prev.map((cur, i) => {
        if (i !== idx) return cur;
        const isBaleAlt = !cur.altUnit || cur.altUnit.toLowerCase().startsWith('bale');
        let orderedQty = cur.orderedQty;
        let altQty = cur.altQty;
        let altUnit = cur.altUnit;
        if (baleSize > 0 && isBaleAlt) {
          if (cur._qtyDriver === 'bales' && Number(cur.altQty || 0) > 0) {
            orderedQty = calcQtyFromBales(Number(cur.altQty), baleSize);
            altUnit = 'Bales';
          } else if (cur.orderedQty > 0) {
            altQty = calcWholeBalesFromQty(cur.orderedQty, baleSize);
            altUnit = 'Bales';
          }
        }
        const rate = found.defaultRate > 0 ? found.defaultRate : cur.rate || 0;
        const dispatchedQty = Math.max(0, Math.min(orderedQty, Number(cur.dispatchedQty) || 0));
        const nextSubs = getItemSubQualities(found);
        const keepSub =
          cur.subQuality &&
          nextSubs.some((s) => s.toLowerCase() === cur.subQuality!.trim().toLowerCase())
            ? cur.subQuality
            : DEFAULT_SUB_QUALITY;
        return {
          ...cur,
          itemId: found.id,
          sku: found.itemCode || found.sku || 'ITEM',
          itemName: found.displayName || found.name,
          subQuality: keepSub,
          unit: found.unit || 'PAIRS',
          baleSize: baleSize > 0 ? baleSize : undefined,
          _baleOverridden: false,
          orderedQty,
          dispatchedQty,
          rate,
          amount: Math.round(orderedQty * rate),
          altQty,
          altUnit,
        };
      });
      const nextSum = sumBalesForLines(updated);
      if (nextSum > 0) setBaleCount(nextSum);
      return updated;
    });
    setSubQualityAutoOpen({ rowIdx: idx, nonce: Date.now() });
  }

  function handleAddLine() {
    setLineItems((prev) => [
      ...prev,
      {
        itemId: '',
        sku: '',
        itemName: '',
        subQuality: DEFAULT_SUB_QUALITY,
        shade: '',
        unit: 'PAIRS',
        orderedQty: 0,
        dispatchedQty: 0,
        baleSize: undefined,
        altUnit: 'Bales',
        rate: 0,
        amount: 0,
        _baleOverridden: false,
        _qtyDriver: 'qty',
      },
    ]);
  }

  function handleAddSubCategoryRow(idx: number) {
    const src = lineItems[idx];
    if (!src || (!src.itemId && !src.itemName.trim())) return;
    const grp = lineItemGroups[idx];
    const insertAt = grp ? grp.endIndex + 1 : idx + 1;
    const groupSlice = grp
      ? lineItems.slice(grp.startIndex, grp.endIndex + 1)
      : [src];
    const usedSubs = new Set(
      groupSlice
        .map((r) => (r.subQuality || DEFAULT_SUB_QUALITY).trim().toLowerCase())
        .filter(Boolean)
    );
    const matchedCat = findCatalogItemForLine(src);
    const candidateSubs = getSubQualityOptions(getItemSubQualities(matchedCat));
    const nextUnusedSub =
      candidateSubs.find((s) => !usedSubs.has(s.toLowerCase())) || '';

    const newRow: EditableLineItem = {
      itemId: src.itemId,
      sku: src.sku,
      itemName: src.itemName,
      subQuality: nextUnusedSub,
      shade: src.shade,
      unit: src.unit,
      orderedQty: 0,
      dispatchedQty: 0,
      baleSize: src.baleSize,
      altQty: undefined,
      altUnit: src.altUnit || 'Bales',
      rate: src.rate,
      amount: 0,
      _baleOverridden: src._baleOverridden,
      _qtyDriver: 'qty',
    };

    setLineItems((prev) => [
      ...prev.slice(0, insertAt),
      newRow,
      ...prev.slice(insertAt),
    ]);
    setSubQualityAutoOpen({ rowIdx: insertAt, nonce: Date.now() });
  }

  function handleRemoveLine(idx: number) {
    setLineItems((prev) =>
      prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    setError(null);

    if (!orderDate || orderDate.trim().length < 8) {
      setError('Order Date is required.');
      return;
    }
    if (lineItems.length === 0) {
      setError('At least one line item is required.');
      return;
    }
    if (lineItems.some((l) => !l.itemName.trim() || Number(l.orderedQty) <= 0)) {
      setError('Every line item requires an item name and a positive ordered quantity.');
      return;
    }

    const sanitizedLines: OrderLineItem[] = metrics.lineItems.map((line, idx) => {
      const src = lineItems[idx];
      const effectiveBaleSize = src ? getLineBaleSize(src, transportMode) : 0;
      const clean: OrderLineItem = {
        itemId: line.itemId,
        sku: line.sku,
        itemName: line.itemName,
        shade: line.shade,
        unit: line.unit,
        orderedQty: line.orderedQty,
        dispatchedQty: line.dispatchedQty,
        rate: line.rate,
        amount: line.amount,
      };
      clean.subQuality =
        line.subQuality && line.subQuality.trim()
          ? line.subQuality.trim().slice(0, 80)
          : DEFAULT_SUB_QUALITY;
      if (line.altQty && line.altQty > 0) {
        clean.altQty = line.altQty;
        clean.altUnit = line.altUnit || 'Bales';
      }
      if (effectiveBaleSize > 0) {
        clean.baleSize = effectiveBaleSize;
      }
      return clean;
    });

    setSaving(true);
    try {
      await onSave(order, {
        orderDate,
        dueDate,
        poRef,
        priority,
        paymentTerms,
        transport,
        transportMode,
        bookingStation: bookingStation.trim(),
        lrNumber,
        invoiceNumber,
        baleCount: Math.max(0, Math.round((Number(baleCount) || 0) * 100) / 100),
        toleranceClosed,
        notes,
        statusMode,
        transportCharges: metrics.transportCharges,
        roundOff: metrics.roundOff,
        lineItems: sanitizedLines,
        editReason,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save Sales Order changes.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#1B2A5E]/45 backdrop-blur-[1px] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit Sales Order ${order.globalOrderNumber}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-5xl bg-white h-full border-l border-[#D8E0EE] flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-display font-semibold uppercase tracking-[0.1em] text-[10px] text-[#C8102E]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Super Admin Edit Mode
              </span>
              <span className="text-[#C6D2E6]">·</span>
              <span className="font-mono font-semibold text-[#14204A] tabular-nums">
                {order.globalOrderNumber}
              </span>
              <span className="text-[#C6D2E6]">/</span>
              <span className="font-mono font-medium text-[#C8102E] tabular-nums">
                {order.partyOrderNumber}
              </span>
            </div>
            <h2 className="mt-1 font-display text-base sm:text-lg font-bold text-[#14204A] truncate">
              Edit Sales Order — {order.partyName}
            </h2>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close edit sales order"
            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] inline-flex items-center justify-center text-[#5C6B8A] hover:text-[#14204A] hover:bg-[#E8EEF7] rounded-md transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-6 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-[4px] text-rose-700">
              {error}
            </div>
          )}

          {/* Commercial Terms & Dates */}
          <section className="space-y-3">
            <div className="editorial-label">Commercial Details &amp; Schedule</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Order Date <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Buyer PO / Ref #
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={poRef}
                  onChange={(e) => setPoRef(e.target.value)}
                  placeholder="Optional PO number"
                  className="arcline-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as OrderPriority)}
                  className="arcline-input w-full px-3 py-2 text-xs bg-white"
                >
                  <option value="Normal">Normal</option>
                  <option value="Urgent">Urgent</option>
                  <option value="VIP Dispatch">VIP Dispatch</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Mode of Transport (Bale Size)
                </label>
                <select
                  value={transportMode}
                  onChange={(e) =>
                    handleTransportModeChange(e.target.value as TransportMode | '')
                  }
                  className="arcline-input w-full px-3 py-2 text-xs bg-white"
                >
                  <option value="">Not specified</option>
                  {TRANSPORT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Transporter
                </label>
                <select
                  value={transport}
                  onChange={(e) => setTransport(e.target.value)}
                  className="arcline-input w-full px-3 py-2 text-xs bg-white"
                >
                  {transportOptions.map((tr) => (
                    <option key={tr} value={tr}>
                      {tr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Booking Station
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={bookingStation}
                  onChange={(e) => setBookingStation(e.target.value)}
                  placeholder="e.g. Mumbai Bhiwandi Hub"
                  className="arcline-input w-full px-3 py-2 text-xs bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Payment Terms
                </label>
                <select
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className="arcline-input w-full px-3 py-2 text-xs bg-white"
                >
                  {paymentTermsOptions.map((term) => (
                    <option key={term} value={term}>
                      {term}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Order Status
                </label>
                <select
                  value={statusMode}
                  onChange={(e) =>
                    setStatusMode(e.target.value as 'auto' | OrderStatus)
                  }
                  className="arcline-input w-full px-3 py-2 text-xs bg-white"
                >
                  <option value="auto">
                    Auto-Compute (Currently: {order.status})
                  </option>
                  {ORDER_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      Set Status: {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Editable Line Items */}
          <section className="space-y-3 pt-4 border-t border-[#E8EEF7]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="editorial-label">
                  Line Items ({lineItems.length})
                </div>
                <p className="text-[11px] text-[#5C6B8A] mt-0.5">
                  Modify qualities, shades, ordered/dispatched quantities, units, or commercial rates.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddLine}
                className="btn-secondary px-3 py-2 sm:py-1.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5 text-[#C8102E]" />
                Add Line Item
              </button>
            </div>

            {/* Desktop Table (Side-by-Side: Bale Size | Bales | Total Qty) */}
            <div className="hidden md:block border border-[#D8E0EE] rounded-[4px] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFD] border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                    <th className="py-2.5 px-2.5 min-w-[175px]">Item / Quality</th>
                    <th className="py-2.5 px-2 min-w-[110px]">Sub-Quality</th>
                    <th className="py-2.5 px-2 min-w-[85px]">Shade</th>
                    <th className="py-2.5 px-2 w-[88px] text-right whitespace-nowrap">
                      Bale Size
                    </th>
                    <th className="py-2.5 px-2 w-[74px] text-right whitespace-nowrap">
                      Bales
                    </th>
                    <th className="py-2.5 px-2 w-[88px] text-right whitespace-nowrap">
                      Total Qty
                    </th>
                    <th className="py-2.5 px-2 w-[82px] text-right whitespace-nowrap">
                      Dispatched
                    </th>
                    <th className="py-2.5 px-2 w-[82px]">Unit</th>
                    <th className="py-2.5 px-2 w-[82px] text-right">Rate</th>
                    <th className="py-2.5 px-2.5 w-[96px] text-right">Amount</th>
                    <th className="py-2.5 px-1.5 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEF7]">
                  {lineItems.map((line, idx) => {
                    const catalogBaleSize = getCatalogBaleSize(line, transportMode);
                    const rowBaleSize = getLineBaleSize(line, transportMode);
                    const matchedCatalog = findCatalogItemForLine(line);
                    const rowSubQualities = getItemSubQualities(matchedCatalog);
                    const isRowDeactivated = matchedCatalog
                      ? isItemDeactivated(matchedCatalog)
                      : false;
                    const isRowOnHold = matchedCatalog
                      ? isItemBookingOnHold(matchedCatalog)
                      : false;
                    const grp = lineItemGroups[idx];
                    const isSubRow = Boolean(grp && !grp.isFirstInGroup);
                    const showGroupTotal = Boolean(
                      grp && grp.count > 1 && grp.isLastInGroup
                    );
                    const groupSlice =
                      showGroupTotal && grp
                        ? lineItems.slice(grp.startIndex, grp.endIndex + 1)
                        : [];
                    const groupTotalQty = groupSlice.reduce(
                      (sum, r) => sum + (Number(r.orderedQty) || 0),
                      0
                    );
                    const groupTotalDispatched = groupSlice.reduce(
                      (sum, r) => sum + (Number(r.dispatchedQty) || 0),
                      0
                    );
                    const groupTotalBales = groupSlice.reduce(
                      (sum, r) => sum + (Number(r.altQty) || 0),
                      0
                    );
                    const groupTotalAmt = groupSlice.reduce(
                      (sum, r) =>
                        sum + Math.round((Number(r.orderedQty) || 0) * (Number(r.rate) || 0)),
                      0
                    );

                    return (
                      <React.Fragment key={idx}>
                      <tr className={`align-top ${isSubRow ? 'bg-[#FAFBFD]' : ''}`}>
                        <td className="p-2 space-y-1">
                          {isSubRow ? (
                            <div className="pl-2.5 border-l-2 border-[#C8102E]/40 py-0.5">
                              <div className="text-[11px] font-medium text-[#44537A] truncate">
                                {line.itemName}
                              </div>
                              <div className="text-[10px] font-mono text-[#8A96B3]">
                                Sub-category #{grp.positionInGroup}
                              </div>
                            </div>
                          ) : (
                            <>
                              {selectableItems.length > 0 && (
                                <select
                                  value={
                                    selectableItems.some((it) => it.id === line.itemId)
                                      ? line.itemId
                                      : ''
                                  }
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      handleCatalogSelect(idx, e.target.value);
                                    }
                                  }}
                                  aria-label={`Select catalog item for row ${idx + 1}`}
                                  className="w-full px-2 py-1 border border-[#C6D2E6] rounded-[3px] bg-white text-[11px] text-[#44537A]"
                                >
                                  <option value="">Switch from Catalog…</option>
                                  {selectableItems.map((it) => (
                                    <option key={it.id} value={it.id}>
                                      {it.displayName || it.name} ({it.itemCode || it.sku})
                                      {isItemBookingOnHold(it) ? ' — Booking on Hold' : ''}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <input
                                type="text"
                                value={line.itemName}
                                maxLength={140}
                                onChange={(e) =>
                                  updateLine(idx, { itemName: e.target.value })
                                }
                                placeholder="Quality / Item Name *"
                                className="arcline-input w-full px-2 py-1.5 text-xs font-medium"
                              />
                              {isRowOnHold && (
                                <div className="text-[10px] text-amber-800 inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>
                                    Booking on Hold
                                    {matchedCatalog?.statusReason
                                      ? ` · ${matchedCatalog.statusReason}`
                                      : ''}
                                  </span>
                                </div>
                              )}
                              {isRowDeactivated && (
                                <div className="text-[10px] text-rose-700 inline-flex items-center gap-1">
                                  <Ban className="w-3 h-3 shrink-0" />
                                  <span>Deactivated item (historical line preserved)</span>
                                </div>
                              )}
                            </>
                          )}
                          {rowBaleSize > 0 && Number(line.altQty || 0) > 0 && (
                            <div className="text-[10px] font-mono tabular-nums text-[#5C6B8A]">
                              {Number(line.altQty).toLocaleString('en-IN')}{' '}
                              {line.altUnit || 'Bales'} ×{' '}
                              {rowBaleSize.toLocaleString('en-IN')} {line.unit}/bale
                              {activeModeMeta ? ` · ${activeModeMeta.shortLabel}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="p-2">
                          <SubQualityCombobox
                            value={line.subQuality || DEFAULT_SUB_QUALITY}
                            options={rowSubQualities}
                            autoOpenNonce={
                              subQualityAutoOpen.rowIdx === idx
                                ? subQualityAutoOpen.nonce
                                : 0
                            }
                            ariaLabel={`Sub-quality for row ${idx + 1}`}
                            onChange={(nextVal) =>
                              updateLine(idx, { subQuality: nextVal })
                            }
                          />
                          {(line.itemId || line.itemName.trim()) && grp?.isLastInGroup && (
                            <button
                              type="button"
                              onClick={() => handleAddSubCategoryRow(idx)}
                              className="mt-1.5 inline-flex items-center gap-0.5 text-[10px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                              title={`Add another sub-category under ${line.itemName}`}
                            >
                              <Plus className="w-3 h-3" />
                              Sub-Category
                            </button>
                          )}
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={line.shade}
                            maxLength={80}
                            onChange={(e) =>
                              updateLine(idx, { shade: e.target.value })
                            }
                            placeholder="Shade"
                            className="arcline-input w-full px-2 py-1.5 text-xs"
                          />
                        </td>
                        {/* Bale Size (Editable Override) */}
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={rowBaleSize > 0 ? rowBaleSize : ''}
                            placeholder={`${line.unit}/bale`}
                            aria-label={`Bale packing size for row ${idx + 1}`}
                            onChange={(e) =>
                              handleLineBaleSizeChange(idx, e.target.value)
                            }
                            className={`arcline-input w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right ${
                              line._baleOverridden
                                ? 'border-[#C8102E] bg-[#FDF9F3] text-[#A51931] font-semibold'
                                : 'bg-[#F8FAFD] text-[#2D3B63]'
                            }`}
                          />
                          {line._baleOverridden && catalogBaleSize > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleResetLineBaleSize(idx)}
                              className="mt-1 block w-full text-right text-[10px] text-[#C8102E] hover:underline cursor-pointer"
                            >
                              Reset ({catalogBaleSize})
                            </button>
                          ) : (
                            <div className="mt-1 text-right text-[10px] text-[#8A96B3] truncate">
                              {line.unit}/bale
                            </div>
                          )}
                        </td>
                        {/* Bales */}
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={line.altQty ?? ''}
                            placeholder="0"
                            aria-label={`Bales for row ${idx + 1}`}
                            onChange={(e) => handleAltQtyEdit(idx, e.target.value)}
                            className="arcline-input w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right"
                          />
                          <div className="mt-1 text-right text-[10px] text-[#8A96B3] truncate">
                            {line.altUnit || 'Bales'}
                          </div>
                        </td>
                        {/* Total Qty */}
                        <td className="p-2">
                          <input
                            type="number"
                            min={1}
                            step="any"
                            value={line.orderedQty > 0 ? line.orderedQty : ''}
                            placeholder="Qty"
                            aria-label={`Total quantity for row ${idx + 1}`}
                            onChange={(e) => handleOrderedQtyEdit(idx, e.target.value)}
                            className="arcline-input w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right font-semibold"
                          />
                          <div className="mt-1 text-right text-[10px] text-[#8A96B3] truncate">
                            {line.unit}
                          </div>
                        </td>
                        {/* Dispatched */}
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            max={line.orderedQty}
                            step="any"
                            value={line.dispatchedQty}
                            onChange={(e) =>
                              updateLine(idx, {
                                dispatchedQty: Math.max(
                                  0,
                                  Math.min(line.orderedQty, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="arcline-input w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right"
                          />
                        </td>
                        {/* Unit & Alt Unit */}
                        <td className="p-2">
                          <select
                            value={line.unit}
                            onChange={(e) =>
                              updateLine(idx, { unit: e.target.value })
                            }
                            className="arcline-input w-full px-1.5 py-1.5 text-xs bg-white"
                          >
                            {!UNITS.includes(line.unit as (typeof UNITS)[number]) && (
                              <option value={line.unit}>{line.unit}</option>
                            )}
                            {UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                          <select
                            value={line.altUnit || 'Bales'}
                            aria-label={`Alternate unit for row ${idx + 1}`}
                            onChange={(e) => handleAltUnitEdit(idx, e.target.value)}
                            className="arcline-input mt-1 w-full px-1.5 py-0.5 text-[10px] bg-[#F8FAFD] text-[#44537A]"
                          >
                            {line.altUnit &&
                              !ALT_UNITS.includes(
                                line.altUnit as (typeof ALT_UNITS)[number]
                              ) && <option value={line.altUnit}>{line.altUnit}</option>}
                            {ALT_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={line.rate > 0 ? line.rate : ''}
                            placeholder="Rate"
                            onChange={(e) =>
                              updateLine(idx, {
                                rate: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="arcline-input w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right"
                          />
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-semibold text-[#14204A] whitespace-nowrap">
                          {formatMoney(
                            Math.round(line.orderedQty * line.rate),
                            currency
                          )}
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            disabled={lineItems.length <= 1}
                            onClick={() => handleRemoveLine(idx)}
                            aria-label={`Remove line ${idx + 1}`}
                            className="p-1.5 text-[#8A96B3] hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                      {showGroupTotal && (
                        <tr className="bg-[#EEF2FA]/75 border-t border-[#D8E0EE]">
                          <td colSpan={4} className="py-1.5 px-2.5 text-[11px] text-[#14204A]">
                            <span className="font-semibold">{line.itemName}</span>
                            <span className="text-[#5C6B8A]">
                              {' '}
                              · {grp.count} sub-categories (
                              {groupSlice
                                .map(
                                  (r) =>
                                    `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${
                                      Number(r.orderedQty) || 0
                                    }`
                                )
                                .join(' + ')}
                              )
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[11px] text-[#44537A]">
                            {groupTotalBales > 0
                              ? `${groupTotalBales.toLocaleString('en-IN')}`
                              : '—'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums text-xs font-bold text-[#14204A]">
                            {groupTotalQty.toLocaleString('en-IN')}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[11px] text-[#5C6B8A]">
                            {groupTotalDispatched.toLocaleString('en-IN')}
                          </td>
                          <td className="py-1.5 px-2 text-[11px] text-[#5C6B8A]">
                            {line.unit}
                          </td>
                          <td />
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-[11px] font-semibold text-[#14204A]">
                            {formatMoney(groupTotalAmt, currency)}
                          </td>
                          <td />
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Line Item Cards */}
            <div className="md:hidden space-y-3">
              {lineItems.map((line, idx) => {
                const catalogBaleSize = getCatalogBaleSize(line, transportMode);
                const rowBaleSize = getLineBaleSize(line, transportMode);
                const grp = lineItemGroups[idx];
                const isContinuation = Boolean(
                  grp && grp.count > 1 && !grp.isFirstInGroup
                );
                const showGroupSubtotal = Boolean(
                  grp && grp.count > 1 && grp.isLastInGroup
                );
                const groupSlice = showGroupSubtotal
                  ? lineItems.slice(grp.startIndex, grp.endIndex + 1)
                  : [];
                const groupOrdered = groupSlice.reduce(
                  (s, r) => s + (Number(r.orderedQty) || 0),
                  0
                );
                const groupDispatched = groupSlice.reduce(
                  (s, r) => s + (Number(r.dispatchedQty) || 0),
                  0
                );
                const groupAmount = groupSlice.reduce(
                  (s, r) => s + Math.round((Number(r.orderedQty) || 0) * (Number(r.rate) || 0)),
                  0
                );
                const groupBreakdown = groupSlice
                  .map(
                    (r) =>
                      `${(r.subQuality || DEFAULT_SUB_QUALITY).trim()} ${
                        Number(r.orderedQty) || 0
                      }`
                  )
                  .join(' + ');

                return (
                  <React.Fragment key={idx}>
                  <div
                    className={`p-3.5 border rounded-[4px] space-y-3 ${
                      isContinuation
                        ? 'border-[#C5D2E8] border-l-2 border-l-[#1B2A5E] bg-[#F4F7FC] ml-3'
                        : 'border-[#D8E0EE] bg-[#F8FAFD]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#5C6B8A]">
                        {isContinuation
                          ? `↳ SUB-CATEGORY #${grp.positionInGroup + 1} · ${line.itemName || line.sku}`
                          : `LINE #${idx + 1} · ${line.sku}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#14204A]">
                          {formatMoney(
                            Math.round(line.orderedQty * line.rate),
                            currency
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={lineItems.length <= 1}
                          onClick={() => handleRemoveLine(idx)}
                          aria-label={`Remove line ${idx + 1}`}
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-rose-600 disabled:opacity-30 rounded border border-rose-200 bg-white"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {selectableItems.length > 0 && (
                      <select
                        value={
                          selectableItems.some((it) => it.id === line.itemId) ? line.itemId : ''
                        }
                        onChange={(e) => {
                          if (e.target.value) handleCatalogSelect(idx, e.target.value);
                        }}
                        className="arcline-input w-full px-3 py-2 text-xs bg-white"
                      >
                        <option value="">Switch from Catalog…</option>
                        {selectableItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.displayName || it.name} ({it.itemCode || it.sku})
                            {isItemBookingOnHold(it) ? ' — Booking on Hold' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                    {(() => {
                      const matchedCatalog = findCatalogItemForLine(line);
                      if (matchedCatalog && isItemBookingOnHold(matchedCatalog)) {
                        return (
                          <div className="text-[11px] text-amber-800 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Booking on Hold
                              {matchedCatalog.statusReason
                                ? ` · ${matchedCatalog.statusReason}`
                                : ''}
                            </span>
                          </div>
                        );
                      }
                      if (matchedCatalog && isItemDeactivated(matchedCatalog)) {
                        return (
                          <div className="text-[11px] text-rose-700 inline-flex items-center gap-1">
                            <Ban className="w-3.5 h-3.5 shrink-0" />
                            <span>Deactivated item (historical line preserved)</span>
                          </div>
                        );
                      }
                      return null;
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1">
                          Quality Name
                        </label>
                        <input
                          type="text"
                          value={line.itemName}
                          onChange={(e) =>
                            updateLine(idx, { itemName: e.target.value })
                          }
                          className="arcline-input w-full px-3 py-2 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-[#5C6B8A]">
                            Sub-Quality
                          </label>
                          {line.itemName.trim() && (
                            <button
                              type="button"
                              onClick={() => handleAddSubCategoryRow(idx)}
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1B2A5E] hover:text-[#C8102E] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              Sub-Cat
                            </button>
                          )}
                        </div>
                        <SubQualityCombobox
                          value={line.subQuality || DEFAULT_SUB_QUALITY}
                          options={getItemSubQualities(findCatalogItemForLine(line))}
                          autoOpenNonce={
                            subQualityAutoOpen.rowIdx === idx
                              ? subQualityAutoOpen.nonce
                              : 0
                          }
                          ariaLabel={`Sub-quality for row ${idx + 1}`}
                          onChange={(nextVal) =>
                            updateLine(idx, { subQuality: nextVal })
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1">
                          Shade
                        </label>
                        <input
                          type="text"
                          value={line.shade}
                          onChange={(e) =>
                            updateLine(idx, { shade: e.target.value })
                          }
                          className="arcline-input w-full px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    {line._baleOverridden && catalogBaleSize > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-[#C8102E]">
                        <span>
                          Custom bale size ({rowBaleSize || 0} {line.unit}/bale)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleResetLineBaleSize(idx)}
                          className="underline cursor-pointer"
                        >
                          Reset to {catalogBaleSize}
                        </button>
                      </div>
                    )}

                    {/* Side-by-Side: Bale Size | Bales | Total Qty (Mobile) */}
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1 truncate">
                          Bale Size
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={rowBaleSize > 0 ? rowBaleSize : ''}
                          placeholder={`${line.unit}/bale`}
                          onChange={(e) =>
                            handleLineBaleSizeChange(idx, e.target.value)
                          }
                          className={`arcline-input w-full px-2.5 py-2 text-xs font-mono tabular-nums text-right ${
                            line._baleOverridden
                              ? 'border-[#C8102E] bg-[#FDF9F3] text-[#A51931] font-semibold'
                              : 'bg-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1 truncate">
                          Bales
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={line.altQty ?? ''}
                          placeholder="0"
                          onChange={(e) => handleAltQtyEdit(idx, e.target.value)}
                          className="arcline-input w-full px-2.5 py-2 text-xs font-mono tabular-nums text-right bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1 truncate">
                          Total Qty
                        </label>
                        <input
                          type="number"
                          min={1}
                          step="any"
                          value={line.orderedQty > 0 ? line.orderedQty : ''}
                          placeholder="Qty"
                          onChange={(e) => handleOrderedQtyEdit(idx, e.target.value)}
                          className="arcline-input w-full px-2.5 py-2 text-xs font-mono tabular-nums text-right font-semibold bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1">
                          Dispatched Qty
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={line.orderedQty}
                          step="any"
                          value={line.dispatchedQty}
                          onChange={(e) =>
                            updateLine(idx, {
                              dispatchedQty: Math.max(
                                0,
                                Math.min(line.orderedQty, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1">
                          Rate ({currency})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={line.rate}
                          onChange={(e) =>
                            updateLine(idx, {
                              rate: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1">
                          Unit
                        </label>
                        <select
                          value={line.unit}
                          onChange={(e) =>
                            updateLine(idx, { unit: e.target.value })
                          }
                          className="arcline-input w-full px-3 py-2 text-xs bg-white"
                        >
                          {!UNITS.includes(line.unit as (typeof UNITS)[number]) && (
                            <option value={line.unit}>{line.unit}</option>
                          )}
                          {UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5C6B8A] mb-1">
                          Alt. Unit
                        </label>
                        <select
                          value={line.altUnit || 'Bales'}
                          onChange={(e) => handleAltUnitEdit(idx, e.target.value)}
                          className="arcline-input w-full px-3 py-2 text-xs bg-white"
                        >
                          {line.altUnit &&
                            !ALT_UNITS.includes(
                              line.altUnit as (typeof ALT_UNITS)[number]
                            ) && <option value={line.altUnit}>{line.altUnit}</option>}
                          {ALT_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                  {showGroupSubtotal && (
                    <div className="ml-3 px-3 py-2 rounded-[4px] border border-[#C5D2E8] bg-[#EEF2FA] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#14204A] truncate">
                          {line.itemName} · {grp.count} sub-categories
                        </div>
                        <div className="font-mono text-[10px] text-[#5C6B8A] truncate">
                          {groupBreakdown}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="font-bold text-[#14204A]">
                          Total {groupOrdered.toLocaleString('en-IN')} {line.unit}
                        </div>
                        <div className="text-[10px] text-[#5C6B8A]">
                          Disp {groupDispatched.toLocaleString('en-IN')} · {formatMoney(groupAmount, currency)}
                        </div>
                      </div>
                    </div>
                  )}
                  </React.Fragment>
                );
              })}
            </div>
          </section>

          {/* Logistics, Notes & Audit Reason */}
          <section className="space-y-3 pt-4 border-t border-[#E8EEF7]">
            <div className="editorial-label">Dispatch, Billing &amp; Governance</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  GST Invoice #
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="Optional invoice no."
                  className="arcline-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  LR / Bilty #
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={lrNumber}
                  onChange={(e) => setLrNumber(e.target.value)}
                  placeholder="Optional LR no."
                  className="arcline-input w-full px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[11px] font-medium text-[#44537A]">
                    Total Number of Bale
                  </label>
                  {derivedLineBales > 0 && baleCount !== derivedLineBales && (
                    <button
                      type="button"
                      onClick={() => setBaleCount(derivedLineBales)}
                      className="text-[11px] font-medium text-[#C8102E] hover:underline"
                    >
                      Use {derivedLineBales}
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={baleCount}
                  onChange={(e) =>
                    setBaleCount(Math.max(0, Number(e.target.value) || 0))
                  }
                  placeholder="e.g. 5 Bales"
                  className="arcline-input w-full px-3 py-2 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Weaving / Packing Instructions {mentionParticipants.length > 0 ? '(type @ to tag)' : ''}
                </label>
                {mentionParticipants.length > 0 ? (
                  <MentionInput
                    value={notes}
                    onChange={setNotes}
                    participants={mentionParticipants}
                    maxLength={600}
                    popupPlacement="top"
                    placeholder="Special order notes or instructions… type @ to notify"
                    ariaLabel="Order remarks with @mentions"
                    className="arcline-input w-full px-3 py-2 pr-8 text-xs"
                  />
                ) : (
                  <input
                    type="text"
                    maxLength={600}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Special order notes or instructions"
                    className="arcline-input w-full px-3 py-2 text-xs"
                  />
                )}
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#44537A] mb-1">
                  Edit Reason (Logged to Audit Trail)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g. Revised buyer rate / quantity per call"
                  className="arcline-input w-full px-3 py-2 text-xs"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#2D3B63] cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={toleranceClosed}
                onChange={(e) => setToleranceClosed(e.target.checked)}
                className="rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E]"
              />
              <span>Mark fulfilled under textile ±5% cutting tolerance</span>
            </label>
          </section>

          {/* Live Totals Comparison */}
          <div className="pt-4 border-t border-[#D8E0EE] flex justify-end">
            <div className="w-full sm:max-w-xs space-y-1.5 text-xs">
              <div className="flex justify-between text-[#44537A]">
                <span>Total Ordered / Dispatched</span>
                <span className="font-mono tabular-nums">
                  {metrics.totalOrderedQty.toLocaleString()} /{' '}
                  {metrics.totalDispatchedQty.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between text-[#44537A]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(metrics.subtotal, currency)}
                </span>
              </div>
              {metrics.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">
                    −{formatMoney(metrics.discountAmount, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#44537A]">
                <span>GST (5%)</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(metrics.gstAmount, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#44537A] py-0.5">
                <label
                  htmlFor="edit-order-transport-charges"
                  className="whitespace-nowrap"
                >
                  Transport Charges ({currency === 'USD' ? '$' : '₹'})
                </label>
                <input
                  id="edit-order-transport-charges"
                  type="number"
                  min={0}
                  step="any"
                  value={transportChargesInput}
                  onChange={(e) => setTransportChargesInput(e.target.value)}
                  placeholder="0"
                  className="w-24 h-6 px-1.5 py-0 text-right text-[11px] font-mono tabular-nums border border-[#C6D2E6] rounded bg-white text-[#14204A]"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[#44537A] py-0.5">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="edit-order-round-off"
                    className="whitespace-nowrap"
                  >
                    Round Off ({currency === 'USD' ? '$' : '₹'})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const base = metrics.preRoundTotal;
                      const diff =
                        Math.abs(base - Math.round(base)) > 0.001
                          ? Math.round((Math.round(base) - base) * 100) / 100
                          : Math.round((Math.round(base / 10) * 10 - base) * 100) / 100;
                      setRoundOffInput(diff === 0 ? '0' : String(diff));
                    }}
                    title="Auto-calculate round off"
                    className="px-1.5 py-0.5 text-[10px] font-medium bg-[#EDF1F8] hover:bg-[#DCE4F2] text-[#14204A] border border-[#C6D2E6] rounded transition-colors cursor-pointer"
                  >
                    Auto
                  </button>
                </div>
                <input
                  id="edit-order-round-off"
                  type="number"
                  step="0.01"
                  value={roundOffInput}
                  onChange={(e) => setRoundOffInput(e.target.value)}
                  placeholder="0.00"
                  className="w-24 h-6 px-1.5 py-0 text-right text-[11px] font-mono tabular-nums border border-[#C6D2E6] rounded bg-white text-[#14204A]"
                />
              </div>
              <div className="flex justify-between pt-2 border-t border-[#D8E0EE] text-sm font-semibold text-[#14204A]">
                <span>Revised Grand Total</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(metrics.totalAmount, currency)}
                </span>
              </div>
              {amountDelta !== 0 && (
                <div className="flex justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-[#5C6B8A]">Change vs previous</span>
                  <span
                    className={
                      amountDelta > 0
                        ? 'text-emerald-700 font-medium'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    {amountDelta > 0 ? '+' : '-'}
                    {formatMoney(Math.abs(amountDelta), currency)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#F8FAFD] border-t border-[#D8E0EE] flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="btn-secondary px-4 py-2.5 sm:py-2 text-xs w-full sm:w-auto justify-center"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary px-5 py-2.5 sm:py-2 text-xs w-full sm:w-auto justify-center"
          >
            {saving ? 'Saving Sales Order…' : 'Save Sales Order Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
