import { User } from 'firebase/auth';
import {
  BaleMovement,
  CurrencyCode,
  getPackingSlipDeliveryInfo,
  getPricelistEffectiveStatus,
  PackingSlip,
  Party,
  Pricelist,
  PurchaseEntry,
  PurchaseOrder,
  SalesOrder,
  SupportTicket,
  Vendor,
  WaitingItemGroup,
} from '../types';

export type ClientChatRole = 'user' | 'model';
export type ClientChatMode = 'balanced' | 'fast';

export interface ClientChatMessage {
  id: string;
  role: ClientChatRole;
  text: string;
  timestamp: string;
  model?: string;
}

export interface ClientPortalChatContext {
  companyTitle: string;
  portalType: 'buyer' | 'vendor' | 'buyer_and_vendor';
  currency: CurrencyCode;
  todayIso: string;
  parties: Array<{
    name: string;
    code: string;
    city: string;
    gstin: string;
    accountStatus: string;
  }>;
  vendors: Array<{
    name: string;
    code: string;
    marketOrCity: string;
    status: string;
  }>;
  summary: {
    totalOrders: number;
    openOrders: number;
    draftOrders: number;
    totalOrderedQty: number;
    totalDispatchedQty: number;
    totalPendingQty: number;
    totalOrderValue: number;
    waitingItemCount: number;
    activePricelistCount: number;
    packingSlipCount: number;
    baleCount: number;
    openTicketCount: number;
    purchaseChallanCount: number;
    purchaseOrderCount: number;
  };
  salesOrders: Array<{
    globalOrderNumber: string;
    partyOrderNumber: string;
    partyName: string;
    orderDate: string;
    dueDate: string;
    status: string;
    priority: string;
    poRef: string;
    transport: string;
    lrNumber: string;
    invoiceNumber: string;
    baleCount: number;
    totalOrderedQty: number;
    totalDispatchedQty: number;
    pendingQty: number;
    totalAmount: number;
    lineItems: Array<{
      itemName: string;
      shade: string;
      orderedQty: number;
      dispatchedQty: number;
      unit: string;
      rate: number;
    }>;
  }>;
  waitingList: Array<{
    itemName: string;
    sku: string;
    unit: string;
    totalOrderedQty: number;
    totalDispatchedQty: number;
    totalPendingQty: number;
    completionPct: number;
    orders: string[];
  }>;
  pricelists: Array<{
    pricelistNumber: string;
    name: string;
    effectiveStatus: string;
    validUntil: string;
    paymentTerms: string;
    items: Array<{
      quality: string;
      rate: number;
      unit: string;
      remarks: string;
    }>;
  }>;
  packingSlips: Array<{
    serialNumber: string;
    partySerialNumber: string;
    date: string;
    orderNumber: string;
    transport: string;
    bookingStation: string;
    lrNumber: string;
    baleCount: number;
    totalQuantity: number;
    grandTotal: number;
    deliveryStatus: string;
  }>;
  baleMovements: Array<{
    baleNumber: string;
    movementDate: string;
    quality: string;
    status: string;
    transport: string;
    carrier: string;
    packingSlipNumber: string;
    orderNumber: string;
    invoiceNumber: string;
  }>;
  tickets: Array<{
    ticketNumber: string;
    category: string;
    department: string;
    priority: string;
    status: string;
    orderRef: string;
    subject: string;
    replyCount: number;
    resolutionSummary: string;
  }>;
  vendorPurchases?: Array<{
    entryNumber: string;
    purchaseDate: string;
    godown: string;
    chalanNumber: string;
    invoiceNumber: string;
    status: string;
    totalQuantity: number;
    totalAmount: number;
  }>;
  vendorPurchaseOrders?: Array<{
    poNumber: string;
    poDate: string;
    expectedDeliveryDate: string;
    godown: string;
    status: string;
    totalQuantity: number;
    totalAmount: number;
  }>;
}

export interface BuildClientChatContextParams {
  companyTitle: string;
  currency: CurrencyCode;
  isVendorOnlyPortal: boolean;
  parties: Party[];
  vendors: Vendor[];
  orders: SalesOrder[];
  waitingGroups: WaitingItemGroup[];
  pricelists: Pricelist[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  tickets: SupportTicket[];
  purchases: PurchaseEntry[];
  purchaseOrders: PurchaseOrder[];
}

export function buildClientPortalChatContext(
  params: BuildClientChatContextParams
): ClientPortalChatContext {
  const {
    companyTitle,
    currency,
    isVendorOnlyPortal,
    parties,
    vendors,
    orders,
    waitingGroups,
    pricelists,
    packingSlips,
    baleMovements,
    tickets,
    purchases,
    purchaseOrders,
  } = params;

  const todayIso = new Date().toISOString().slice(0, 10);
  const portalType = isVendorOnlyPortal
    ? 'vendor'
    : vendors.length > 0
    ? 'buyer_and_vendor'
    : 'buyer';

  const openOrders = orders.filter(
    (o) => o.status !== 'Closed' && o.status !== 'Cancelled' && o.status !== 'Draft'
  );
  const draftOrders = orders.filter((o) => o.status === 'Draft');
  const activeOrdersForMetrics = orders.filter((o) => o.status !== 'Cancelled');

  const totalOrderedQty = activeOrdersForMetrics.reduce(
    (acc, o) => acc + (Number(o.totalOrderedQty) || 0),
    0
  );
  const totalDispatchedQty = activeOrdersForMetrics.reduce(
    (acc, o) => acc + (Number(o.totalDispatchedQty) || 0),
    0
  );
  const totalPendingQty = Math.max(0, totalOrderedQty - totalDispatchedQty);
  const totalOrderValue = activeOrdersForMetrics.reduce(
    (acc, o) => acc + (Number(o.totalAmount) || 0),
    0
  );

  // Prioritize active/draft orders first, then most recent orders (up to 25)
  const prioritizedOrders = [...orders]
    .sort((a, b) => {
      const aActive = a.status !== 'Closed' && a.status !== 'Cancelled' ? 0 : 1;
      const bActive = b.status !== 'Closed' && b.status !== 'Cancelled' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return (b.orderDate || '').localeCompare(a.orderDate || '');
    })
    .slice(0, 25);

  const pricelistSnapshots = [...pricelists]
    .sort((a, b) => (b.validUntil || '').localeCompare(a.validUntil || ''))
    .slice(0, 8)
    .map((pl) => ({
      pricelistNumber: pl.pricelistNumber,
      name: pl.name,
      effectiveStatus: getPricelistEffectiveStatus(pl, todayIso),
      validUntil: pl.validUntil,
      paymentTerms: pl.paymentTerms,
      items: (pl.items || []).slice(0, 25).map((item) => ({
        quality: item.quality,
        rate: item.rate,
        unit: item.unit,
        remarks: item.remarks || '',
      })),
    }));

  const activePricelistCount = pricelistSnapshots.filter(
    (pl) => pl.effectiveStatus === 'Active' || pl.effectiveStatus === 'Expiring Soon'
  ).length;

  const context: ClientPortalChatContext = {
    companyTitle,
    portalType,
    currency,
    todayIso,
    parties: parties.slice(0, 5).map((p) => ({
      name: p.name,
      code: p.code,
      city: p.city || '',
      gstin: p.gstin || '',
      accountStatus: p.accountStatus || 'Active',
    })),
    vendors: vendors.slice(0, 5).map((v) => ({
      name: v.name,
      code: v.code,
      marketOrCity: v.marketOrCity || '',
      status: v.status || 'Active',
    })),
    summary: {
      totalOrders: orders.length,
      openOrders: openOrders.length,
      draftOrders: draftOrders.length,
      totalOrderedQty,
      totalDispatchedQty,
      totalPendingQty,
      totalOrderValue,
      waitingItemCount: waitingGroups.length,
      activePricelistCount,
      packingSlipCount: packingSlips.length,
      baleCount: baleMovements.length,
      openTicketCount: tickets.filter((t) => t.status !== 'Resolved').length,
      purchaseChallanCount: purchases.length,
      purchaseOrderCount: purchaseOrders.length,
    },
    salesOrders: prioritizedOrders.map((o) => ({
      globalOrderNumber: o.globalOrderNumber,
      partyOrderNumber: o.partyOrderNumber,
      partyName: o.partyName,
      orderDate: o.orderDate,
      dueDate: o.dueDate,
      status: o.status,
      priority: o.priority,
      poRef: o.poRef || '',
      transport: o.transport || '',
      lrNumber: o.lrNumber || '',
      invoiceNumber: o.invoiceNumber || '',
      baleCount: o.baleCount || 0,
      totalOrderedQty: o.totalOrderedQty || 0,
      totalDispatchedQty: o.totalDispatchedQty || 0,
      pendingQty: Math.max(0, (o.totalOrderedQty || 0) - (o.totalDispatchedQty || 0)),
      totalAmount: o.totalAmount || 0,
      lineItems: (o.lineItems || []).slice(0, 10).map((li) => ({
        itemName: li.itemName,
        shade: li.shade || '',
        orderedQty: li.orderedQty,
        dispatchedQty: li.dispatchedQty,
        unit: li.unit,
        rate: li.rate,
      })),
    })),
    waitingList: waitingGroups.slice(0, 20).map((wg) => ({
      itemName: wg.itemName,
      sku: wg.sku,
      unit: wg.unit,
      totalOrderedQty: wg.totalOrderedQty,
      totalDispatchedQty: wg.totalDispatchedQty,
      totalPendingQty: wg.totalPendingQty,
      completionPct: wg.completionPct,
      orders: Array.from(new Set(wg.entries.map((e) => e.globalOrderNumber))).slice(0, 6),
    })),
    pricelists: pricelistSnapshots,
    packingSlips: [...packingSlips]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .slice(0, 15)
      .map((slip) => ({
        serialNumber: slip.serialNumber,
        partySerialNumber: slip.partySerialNumber || '',
        date: slip.date,
        orderNumber: slip.orderNumber || '',
        transport: slip.transport || '',
        bookingStation: slip.bookingStation || '',
        lrNumber: slip.lrNumber || '',
        baleCount: slip.baleCount || 0,
        totalQuantity: slip.totalQuantity || 0,
        grandTotal: slip.grandTotal || 0,
        deliveryStatus: getPackingSlipDeliveryInfo(slip, baleMovements).label,
      })),
    baleMovements: [...baleMovements]
      .sort((a, b) => (b.movementDate || '').localeCompare(a.movementDate || ''))
      .slice(0, 20)
      .map((bm) => ({
        baleNumber: bm.baleNumber,
        movementDate: bm.movementDate,
        quality: bm.quality || '',
        status: bm.status,
        transport: bm.transport || '',
        carrier: bm.carrier || '',
        packingSlipNumber: bm.packingSlipNumber || '',
        orderNumber: bm.orderNumber || '',
        invoiceNumber: bm.invoiceNumber || '',
      })),
    tickets: [...tickets]
      .slice(0, 12)
      .map((t) => ({
        ticketNumber: t.ticketNumber,
        category: t.category,
        department: t.department || '',
        priority: t.priority || 'Normal',
        status: t.status,
        orderRef: t.orderRef || '',
        subject: t.subject,
        replyCount: (t.replies || []).length,
        resolutionSummary: t.resolutionSummary || '',
      })),
  };

  if (vendors.length > 0) {
    context.vendorPurchases = [...purchases]
      .sort((a, b) => (b.purchaseDate || '').localeCompare(a.purchaseDate || ''))
      .slice(0, 15)
      .map((p) => ({
        entryNumber: p.entryNumber,
        purchaseDate: p.purchaseDate,
        godown: p.godown,
        chalanNumber: p.chalanNumber || '',
        invoiceNumber: p.invoiceNumber || '',
        status: p.status,
        totalQuantity: p.totalQuantity || 0,
        totalAmount: p.totalAmount || 0,
      }));
    context.vendorPurchaseOrders = [...purchaseOrders]
      .sort((a, b) => (b.poDate || '').localeCompare(a.poDate || ''))
      .slice(0, 15)
      .map((po) => ({
        poNumber: po.poNumber,
        poDate: po.poDate,
        expectedDeliveryDate: po.expectedDeliveryDate || '',
        godown: po.godown,
        status: po.status,
        totalQuantity: po.totalQuantity || 0,
        totalAmount: po.totalAmount || 0,
      }));
  }

  return context;
}

export async function sendClientPortalChatMessage(params: {
  firebaseUser: User;
  messages: Array<{ role: ClientChatRole; text: string }>;
  portalContext: ClientPortalChatContext;
  mode: ClientChatMode;
  signal?: AbortSignal;
}): Promise<{ reply: string; model: string }> {
  const { firebaseUser, messages, portalContext, mode, signal } = params;
  const idToken = await firebaseUser.getIdToken();

  const response = await fetch('/api/gemini/client-chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      messages,
      mode,
      portalContext,
    }),
    signal,
  });

  const data = (await response.json().catch(() => null)) as
    | { reply?: string; model?: string; error?: string }
    | null;

  if (!response.ok) {
    throw new Error(
      data?.error || `Assistant request failed (${response.status}). Please try again.`
    );
  }

  const reply = (data?.reply || '').trim();
  if (!reply) {
    throw new Error('Assistant returned an empty response. Please try again.');
  }

  return {
    reply,
    model: data?.model || (mode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen'),
  };
}
