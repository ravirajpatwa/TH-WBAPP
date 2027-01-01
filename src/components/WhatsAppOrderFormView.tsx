import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { signInWithPopup, signOut, User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { apiRequest, emitDbChange } from '../services/dbClient';
import {
  calcQtyFromBales,
  calcWholeBalesFromQty,
  CatalogItem,
  computeOrderMetrics,
  CurrencyCode,
  DEFAULT_TRANSPORT_MODE,
  formatMoney,
  getActivePricelistsForParty,
  getItemBaleSizeForMode,
  getPartyDisplayName,
  normalizePartyAccountStatus,
  OrderLineItem,
  OrderPriority,
  Party,
  PAYMENT_TERMS,
  Pricelist,
  SalesOrder,
  TRANSPORT_MODES,
  TRANSPORTERS,
  TransportMode,
  UserRole,
} from '../types';

interface OrderFormContextResponse {
  authorized: boolean;
  actorType: 'staff' | 'agent' | 'client';
  actorRole: UserRole;
  actorName: string;
  email: string;
  canConfirmDirectly: boolean;
  agentContext: {
    agentId: string;
    agentName: string;
    agentCode?: string;
  } | null;
  requestedPartyId: string;
  parties: Party[];
  items: CatalogItem[];
  pricelists: Pricelist[];
  transports: string[];
}

interface DraftRow {
  id: string;
  itemId: string;
  shade: string;
  bales: string;
  orderedQty: string;
  rate: string;
  gstPct: string;
  unit: string;
}

interface WhatsAppOrderFormViewProps {
  firebaseUser: User | null;
  authReady: boolean;
  requestedPartyId?: string;
  currency?: CurrencyCode;
  onExitToWorkspace: () => void;
}

function detectInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /WhatsApp|FBAN|FBAV|Instagram|Line\/|MicroMessenger/i.test(ua);
}

function makeEmptyRow(): DraftRow {
  return {
    id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    itemId: '',
    shade: '',
    bales: '',
    orderedQty: '',
    rate: '',
    gstPct: '5',
    unit: 'PCS',
  };
}

function getFriendlyAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
    return 'Sign-in window was closed before completing. Tap the button below to try again.';
  }
  if (msg.includes('popup-blocked')) {
    return 'Your browser blocked the Google sign-in window. If you opened this inside WhatsApp, tap the top-right menu (⋮) and choose "Open in Chrome" or "Open in Safari".';
  }
  if (msg.includes('network-request-failed')) {
    return 'Network connection interrupted. Please check your internet and try again.';
  }
  return msg || 'Unable to sign in with Google right now. Please try again.';
}

export const WhatsAppOrderFormView: React.FC<WhatsAppOrderFormViewProps> = ({
  firebaseUser,
  authReady,
  requestedPartyId = '',
  currency = 'INR',
  onExitToWorkspace,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [context, setContext] = useState<OrderFormContextResponse | null>(null);
  const [accessDenied, setAccessDenied] = useState<{
    email: string;
    code: string;
    message: string;
  } | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Order form state
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const defaultDue = useMemo(
    () => new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    []
  );

  const [partyId, setPartyId] = useState('');
  const [poRef, setPoRef] = useState('');
  const [dueDate, setDueDate] = useState(defaultDue);
  const [priority, setPriority] = useState<OrderPriority>('Normal');
  const [transportMode, setTransportMode] = useState<TransportMode>(DEFAULT_TRANSPORT_MODE);
  const [transport, setTransport] = useState<string>(TRANSPORTERS[0]);
  const [bookingStation, setBookingStation] = useState<string>('');
  const [paymentTerms, setPaymentTerms] = useState<string>(PAYMENT_TERMS[0]);
  const [notes, setNotes] = useState('');
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  const [rows, setRows] = useState<DraftRow[]>([makeEmptyRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<SalesOrder | null>(null);

  const inAppBrowser = useMemo(() => detectInAppBrowser(), []);

  const loadFormContext = useCallback(async () => {
    if (!firebaseUser) {
      setContext(null);
      setAccessDenied(null);
      return;
    }

    setContextLoading(true);
    setAccessDenied(null);
    setAuthError(null);

    try {
      const qs = requestedPartyId
        ? `?party=${encodeURIComponent(requestedPartyId)}`
        : '';
      const res = await apiRequest<OrderFormContextResponse>(
        `/order-form/context${qs}`
      );
      setContext(res);
      const initialParty =
        res.parties.find((p) => p.id === res.requestedPartyId) ||
        (res.parties.length === 1 ? res.parties[0] : res.parties[0] || null);
      if (initialParty) {
        setPartyId(initialParty.id);
        const preferred = initialParty.preferredTransport?.trim();
        if (preferred) {
          setTransport(preferred);
        } else if (res.transports && res.transports.length > 0) {
          setTransport(res.transports[0]);
        }
        setBookingStation(
          initialParty.bookingStation?.trim() || initialParty.city?.trim() || ''
        );
        const initialPricelists = getActivePricelistsForParty(
          res.pricelists || [],
          initialParty.id,
          initialParty.defaultPricelistId
        );
        if (initialPricelists[0]?.paymentTerms) {
          setPaymentTerms(initialPricelists[0].paymentTerms);
        }
      }
    } catch (err) {
      const e = err as Error & { status?: number; code?: string };
      if (e.status === 403 || e.code === 'NOT_ONBOARDED' || e.code === 'GMAIL_REQUIRED') {
        setContext(null);
        setAccessDenied({
          email: (firebaseUser.email || '').toLowerCase(),
          code: e.code || 'NOT_ONBOARDED',
          message:
            e.message ||
            'This Gmail address is not registered and onboarded for Sales Order access.',
        });
      } else {
        setAuthError(e.message || 'Unable to verify your registered account right now.');
      }
    } finally {
      setContextLoading(false);
    }
  }, [firebaseUser, requestedPartyId]);

  useEffect(() => {
    if (!authReady) return;
    void loadFormContext();
  }, [authReady, loadFormContext]);

  const selectedParty = useMemo(
    () => context?.parties.find((p) => p.id === partyId) || null,
    [context, partyId]
  );

  const isSelectedPartyBlocked = useMemo(() => {
    if (!selectedParty) return false;
    const status = normalizePartyAccountStatus(selectedParty.accountStatus);
    return status === 'Suspended' || status === 'Inactive';
  }, [selectedParty]);

  const activePartyPricelists = useMemo(() => {
    if (!context || !selectedParty) return [];
    return getActivePricelistsForParty(
      context.pricelists,
      selectedParty.id,
      selectedParty.defaultPricelistId
    );
  }, [context, selectedParty]);

  const itemById = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    (context?.items || []).forEach((it) => map.set(it.id, it));
    return map;
  }, [context]);

  const transportOptions = useMemo(() => {
    const set = new Set<string>();
    if (transport.trim()) set.add(transport.trim());
    if (selectedParty?.preferredTransport?.trim()) {
      set.add(selectedParty.preferredTransport.trim());
    }
    (context?.transports || []).forEach((t) => {
      if (t.trim()) set.add(t.trim());
    });
    TRANSPORTERS.forEach((t) => set.add(t));
    return Array.from(set);
  }, [context, transport, selectedParty?.preferredTransport]);

  // Lookup party's tagged active pricelist rate for an item, falling back to item defaultRate
  const resolveItemRate = useCallback(
    (item: CatalogItem): number => {
      for (const pl of activePartyPricelists) {
        const entry = (pl.items || []).find(
          (e) =>
            e.itemId === item.id ||
            (e.quality &&
              item.name &&
              e.quality.trim().toLowerCase() === item.name.trim().toLowerCase())
        );
        if (entry && Number(entry.rate) > 0) {
          return Number(entry.rate);
        }
      }
      return Number(item.defaultRate) || 0;
    },
    [activePartyPricelists]
  );

  // When party changes, sync defaults and re-evaluate pricelist rates on rows
  const handleSelectParty = (nextPartyId: string) => {
    setPartyId(nextPartyId);
    setSubmitError(null);
    const nextParty = context?.parties.find((p) => p.id === nextPartyId);
    if (nextParty) {
      const preferred = nextParty.preferredTransport?.trim();
      if (preferred) {
        setTransport(preferred);
      } else {
        setTransport(context?.transports?.[0] || TRANSPORTERS[0]);
      }
      setBookingStation(
        nextParty.bookingStation?.trim() || nextParty.city?.trim() || ''
      );
      const nextPricelists = getActivePricelistsForParty(
        context?.pricelists || [],
        nextParty.id,
        nextParty.defaultPricelistId
      );
      if (nextPricelists[0]?.paymentTerms) {
        setPaymentTerms(nextPricelists[0].paymentTerms);
      }
      setRows((prev) =>
        prev.map((r) => {
          if (!r.itemId) return r;
          const item = itemById.get(r.itemId);
          if (!item) return r;
          let resolved = Number(item.defaultRate) || 0;
          for (const pl of nextPricelists) {
            const entry = (pl.items || []).find(
              (e) =>
                e.itemId === item.id ||
                (e.quality &&
                  item.name &&
                  e.quality.trim().toLowerCase() === item.name.trim().toLowerCase())
            );
            if (entry && Number(entry.rate) > 0) {
              resolved = Number(entry.rate);
              break;
            }
          }
          return { ...r, rate: resolved > 0 ? String(resolved) : r.rate };
        })
      );
    }
  };

  const handleSelectItem = (rowId: string, nextItemId: string) => {
    const item = itemById.get(nextItemId);
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        if (!item) {
          return { ...r, itemId: '', rate: '', gstPct: '5', unit: 'PCS' };
        }
        const rate = resolveItemRate(item);
        const baleSize = getItemBaleSizeForMode(item, transportMode);
        const balesNum = Number(r.bales) || 0;
        const nextQty =
          balesNum > 0 && baleSize > 0
            ? String(calcQtyFromBales(balesNum, baleSize))
            : r.orderedQty || (baleSize > 0 ? String(baleSize) : '10');
        const nextBales =
          baleSize > 0
            ? String(calcWholeBalesFromQty(Number(nextQty) || 0, baleSize) || '')
            : '';
        return {
          ...r,
          itemId: item.id,
          rate: rate > 0 ? String(rate) : '',
          gstPct: '5',
          unit: item.unit || 'PCS',
          orderedQty: nextQty,
          bales: nextBales,
        };
      })
    );
  };

  const handleBalesChange = (rowId: string, rawVal: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const item = itemById.get(r.itemId);
        const baleSize = item ? getItemBaleSizeForMode(item, transportMode) : 0;
        const balesNum = Number(rawVal);
        if (rawVal.trim() !== '' && Number.isFinite(balesNum) && balesNum >= 0 && baleSize > 0) {
          return {
            ...r,
            bales: rawVal,
            orderedQty: String(calcQtyFromBales(balesNum, baleSize)),
          };
        }
        return { ...r, bales: rawVal };
      })
    );
  };

  const handleQtyChange = (rowId: string, rawVal: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const item = itemById.get(r.itemId);
        const baleSize = item ? getItemBaleSizeForMode(item, transportMode) : 0;
        const qtyNum = Number(rawVal);
        if (rawVal.trim() !== '' && Number.isFinite(qtyNum) && qtyNum >= 0 && baleSize > 0) {
          const calcBales = calcWholeBalesFromQty(qtyNum, baleSize);
          return {
            ...r,
            orderedQty: rawVal,
            bales: calcBales && calcBales > 0 ? String(calcBales) : '',
          };
        }
        return { ...r, orderedQty: rawVal };
      })
    );
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, googleProvider);
      if (!result.user.emailVerified) {
        await signOut(auth);
        setAuthError('Your Google account email must be verified to continue.');
      }
    } catch (err) {
      setAuthError(getFriendlyAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    setAccessDenied(null);
    setContext(null);
    setSubmittedOrder(null);
    await signOut(auth);
    await handleGoogleSignIn();
  };

  const handleSignOutClick = async () => {
    setAccessDenied(null);
    setContext(null);
    setSubmittedOrder(null);
    await signOut(auth);
  };

  // Build validated preview metrics
  const preparedLines = useMemo<OrderLineItem[]>(() => {
    const out: OrderLineItem[] = [];
    for (const r of rows) {
      const item = itemById.get(r.itemId);
      const qty = Math.max(0, Number(r.orderedQty) || 0);
      if (!item || qty <= 0) continue;
      const rate = Math.max(0, Number(r.rate) || 0);
      const bales = Math.max(0, Number(r.bales) || 0);
      const baleSize = getItemBaleSizeForMode(item, transportMode);
      out.push({
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        shade: r.shade.trim(),
        unit: r.unit || item.unit || 'PCS',
        orderedQty: qty,
        dispatchedQty: 0,
        rate,
        amount: Math.round(qty * rate * 100) / 100,
        altQty: bales > 0 ? bales : undefined,
        altUnit: bales > 0 ? 'Bales' : undefined,
        baleSize: baleSize > 0 ? baleSize : undefined,
      });
    }
    return out;
  }, [rows, itemById, transportMode]);

  const orderTotals = useMemo(
    () => computeOrderMetrics(preparedLines, false),
    [preparedLines]
  );

  const totalBales = useMemo(
    () =>
      preparedLines.reduce(
        (sum, l) => sum + (l.altUnit === 'Bales' ? Number(l.altQty) || 0 : 0),
        0
      ),
    [preparedLines]
  );

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!context || !selectedParty) {
      setSubmitError('Please select a registered Buyer Party.');
      return;
    }
    if (isSelectedPartyBlocked && !context.canConfirmDirectly) {
      setSubmitError(
        'This party account is currently Blocked. Please contact the Thakur Handloom office.'
      );
      return;
    }
    if (preparedLines.length === 0) {
      setSubmitError('Add at least one quality/item with a valid quantity greater than 0.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiRequest<SalesOrder>('/orders/atomic', {
        method: 'POST',
        body: {
          partyId: selectedParty.id,
          orderDate: today,
          dueDate,
          poRef: poRef.trim(),
          priority,
          paymentTerms,
          baleCount: totalBales,
          transport,
          transportMode,
          bookingStation: bookingStation.trim(),
          notes: notes.trim(),
          lineItems: preparedLines,
          asDraft: context.canConfirmDirectly ? saveAsDraft : true,
          agentContext: context.agentContext,
        },
      });
      emitDbChange(['orders', 'parties', 'counters', 'agents']);
      setSubmittedOrder(created);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit your Sales Order. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForAnotherOrder = () => {
    setSubmittedOrder(null);
    setPoRef('');
    setNotes('');
    setSubmitError(null);
    setRows([makeEmptyRow()]);
  };

  // Build WhatsApp confirmation receipt link for submitted order
  const whatsappConfirmationHref = useMemo(() => {
    if (!submittedOrder) return '#';
    const itemLines = (submittedOrder.lineItems || [])
      .map(
        (li, idx) =>
          `${idx + 1}. ${li.itemName}${li.shade ? ` (${li.shade})` : ''} — ${li.orderedQty} ${li.unit}${
            li.altQty && li.altUnit ? ` (${li.altQty} ${li.altUnit})` : ''
          } @ ${formatMoney(li.rate, currency)}`
      )
      .join('\n');

    const msg = [
      `*Sales Order Submitted — Thakur Handloom*`,
      `Order Ref: *${submittedOrder.globalOrderNumber}* (${submittedOrder.partyOrderNumber})`,
      submittedOrder.agentOrderNumber
        ? `Agent Ref: ${submittedOrder.agentOrderNumber}`
        : '',
      `Party: *${submittedOrder.partyName}*`,
      submittedOrder.poRef ? `PO Ref: ${submittedOrder.poRef}` : '',
      `Due Date: ${submittedOrder.dueDate || 'As scheduled'}`,
      `Status: ${submittedOrder.status}`,
      '',
      `*Items:*`,
      itemLines,
      '',
      `Total Qty: *${submittedOrder.totalOrderedQty.toLocaleString('en-IN')}*`,
      `Est. Value: *${formatMoney(submittedOrder.totalAmount, currency)}*`,
    ]
      .filter(Boolean)
      .join('\n');

    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [submittedOrder, currency]);

  // 1. Auth Loading State
  if (!authReady || contextLoading) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-4">
        <div className="bg-white border border-[#D8E0EE] rounded-2xl px-8 py-8 text-center max-w-sm w-full shadow-xs space-y-3">
          <div className="w-9 h-9 rounded-xl bg-[#14204A] text-white flex items-center justify-center mx-auto">
            <RefreshCw className="w-4 h-4 animate-spin" />
          </div>
          <div className="text-sm font-semibold text-[#14204A]">
            Verifying registered account...
          </div>
          <p className="text-xs text-[#5C6B8A]">
            Checking your Gmail onboarding status with Thakur Handloom.
          </p>
        </div>
      </div>
    );
  }

  // 2. Clean Sign-In Gate (Registered Gmail Only — Zero Signup Clutter)
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md space-y-4">
          <div className="bg-white border border-[#D8E0EE] rounded-2xl shadow-sm overflow-hidden">
            {/* Compact Studio Header */}
            <div className="bg-[#14204A] text-white px-6 py-6 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8102E] font-semibold">
                  Thakur Handloom · Direct Order Link
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-zinc-400">
                  <Lock className="w-3 h-3 text-[#C8102E]" />
                  Verified Gmail
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-tight">
                Quick Sales Order Form
              </h1>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Place your textile order directly into the Thakur Handloom ledger.
                Access is strictly limited to already onboarded Buyer Parties, Sales
                Agents, and Staff with a registered Gmail address.
              </p>
            </div>

            <div className="p-6 space-y-5">
              {/* WhatsApp In-App Browser Tip */}
              {inAppBrowser && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Opened inside WhatsApp?</div>
                    <p className="mt-0.5 text-amber-800">
                      Google Sign-In works best in your phone&apos;s browser. If the
                      sign-in popup doesn&apos;t open, tap the top-right menu (⋮) and
                      select <strong>Open in Chrome</strong> or <strong>Safari</strong>.
                    </p>
                  </div>
                </div>
              )}

              {/* Registered Access Notice */}
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F4F6FA] border border-[#D8E0EE] text-xs text-[#2D3B63]">
                <ShieldCheck className="w-4 h-4 text-[#14204A] shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <span className="font-semibold text-[#14204A]">
                    Onboarded Accounts Only
                  </span>
                  <p className="mt-0.5">
                    Sign in with the <span className="font-mono text-[#14204A]">@gmail.com</span>{' '}
                    registered on your Party, Agent, or Staff profile. Your party details
                    and rate card will load automatically.
                  </p>
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed"
                >
                  {authError}
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl bg-[#14204A] hover:bg-zinc-800 active:scale-[0.99] disabled:opacity-50 text-white font-semibold text-sm transition-all cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.71 4.34-5.27 4.34-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.16 14.7 3.25 12.17 3.25c-4.98 0-9.02 4.04-9.02 9.3s4.04 9.3 9.02 9.3c5.21 0 8.66-3.66 8.66-8.82 0-.59-.06-1.05-.15-1.93z"
                  />
                </svg>
                <span>
                  {signingIn ? 'Signing in...' : 'Continue with Registered Gmail'}
                </span>
              </button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={onExitToWorkspace}
                  className="text-xs text-[#5C6B8A] hover:text-[#14204A] underline underline-offset-4 cursor-pointer"
                >
                  Go to main Thakur Handloom portal
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Unregistered / Not Onboarded Gmail Gate (Zero Business Data Exposed)
  if (accessDenied || !context) {
    const emailDisplay = accessDenied?.email || (firebaseUser.email || '').toLowerCase();
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#D8E0EE] rounded-2xl shadow-sm overflow-hidden">
          <div className="p-6 sm:p-7 space-y-5 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-[#14204A]">
                Gmail Not Registered
              </h1>
              <p className="text-xs text-[#2D3B63] leading-relaxed">
                {accessDenied?.message ||
                  authError ||
                  'Only already onboarded users with a registered Gmail address can access this Sales Order form.'}
              </p>
            </div>

            {emailDisplay && (
              <div className="bg-[#F4F6FA] border border-[#D8E0EE] rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-left">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#5C6B8A]">
                    Signed in as
                  </div>
                  <div className="text-xs font-mono font-semibold text-[#14204A] truncate">
                    {emailDisplay}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(emailDisplay).catch(() => {});
                    setCopiedEmail(true);
                    window.setTimeout(() => setCopiedEmail(false), 1800);
                  }}
                  className="btn-secondary px-2.5 py-1.5 text-[11px] shrink-0"
                >
                  {copiedEmail ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            )}

            <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
              Have a different Gmail registered with Thakur Handloom? Switch Google
              account below, or send your Gmail address to our office team to enable
              your portal access.
            </p>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleSwitchAccount}
                className="w-full py-3 px-4 rounded-xl bg-[#14204A] hover:bg-zinc-800 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Switch Google Account
              </button>
              <button
                type="button"
                onClick={handleSignOutClick}
                className="btn-secondary w-full py-2.5 text-xs justify-center"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Success Confirmation Screen with Instant WhatsApp Receipt
  if (submittedOrder) {
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg bg-white border border-[#D8E0EE] rounded-2xl shadow-sm overflow-hidden">
          <div className="bg-[#14204A] text-white px-6 py-6 flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-400 font-semibold">
                {submittedOrder.status === 'Draft'
                  ? 'Order Request Logged'
                  : 'Sales Order Confirmed'}
              </div>
              <h1 className="text-lg font-bold tracking-tight truncate">
                {submittedOrder.globalOrderNumber} · {submittedOrder.partyOrderNumber}
              </h1>
              <p className="text-xs text-zinc-400 truncate">
                {submittedOrder.partyName}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-[#F4F6FA] border border-[#D8E0EE]">
                <div className="text-[10px] uppercase font-mono text-[#5C6B8A]">
                  Status
                </div>
                <div className="text-xs font-semibold text-[#14204A] mt-0.5">
                  {submittedOrder.status}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F6FA] border border-[#D8E0EE]">
                <div className="text-[10px] uppercase font-mono text-[#5C6B8A]">
                  Total Qty
                </div>
                <div className="text-xs font-mono font-semibold text-[#14204A] mt-0.5 tabular-nums">
                  {submittedOrder.totalOrderedQty.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F6FA] border border-[#D8E0EE]">
                <div className="text-[10px] uppercase font-mono text-[#5C6B8A]">
                  Est. Value
                </div>
                <div className="text-xs font-mono font-semibold text-[#14204A] mt-0.5 tabular-nums">
                  {formatMoney(submittedOrder.totalAmount, currency)}
                </div>
              </div>
            </div>

            <div className="border border-[#D8E0EE] rounded-xl divide-y divide-[#ECEEF2] overflow-hidden">
              {(submittedOrder.lineItems || []).map((li, idx) => (
                <div
                  key={`${li.itemId || li.sku}-${idx}`}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#14204A] truncate">
                      {li.itemName}
                    </div>
                    <div className="text-[11px] text-[#5C6B8A] font-mono">
                      {li.sku}
                      {li.shade ? ` · Shade: ${li.shade}` : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="font-semibold text-[#14204A]">
                      {li.orderedQty} {li.unit}
                    </div>
                    <div className="text-[11px] text-[#5C6B8A]">
                      @ {formatMoney(li.rate, currency)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <a
                href={whatsappConfirmationHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Share Receipt on WhatsApp
              </a>
              <button
                type="button"
                onClick={resetForAnotherOrder}
                className="btn-secondary flex-1 py-3 text-xs justify-center"
              >
                <Plus className="w-3.5 h-3.5" />
                Place Another Order
              </button>
            </div>

            <div className="pt-1 flex items-center justify-between text-xs border-t border-[#ECEEF2]">
              <button
                type="button"
                onClick={onExitToWorkspace}
                className="text-[#14204A] hover:text-[#C8102E] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                Open Full Order Ledger
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleSignOutClick}
                className="text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 5. Verified Onboarded User — Mobile-First Quick Sales Order Form
  const actorBadgeLabel =
    context.actorType === 'staff'
      ? 'Verified Staff'
      : context.actorType === 'agent'
      ? `Sales Agent · ${context.actorName}`
      : 'Registered Buyer';

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-[#14204A] pb-28">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-[#14204A] text-white border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#C8102E]/20 border border-[#C8102E]/40 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4 text-[#C8102E]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-tight truncate">
                Thakur Handloom · Sales Order Form
              </div>
              <div className="text-[10px] font-mono text-zinc-400 truncate">
                {actorBadgeLabel} · {context.email}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExitToWorkspace}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-white transition-colors cursor-pointer"
            >
              Full App
              <ExternalLink className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleSignOutClick}
              title="Sign out"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-zinc-200 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-5">
        {context.parties.length === 0 ? (
          <div className="bg-white border border-[#D8E0EE] rounded-2xl p-8 text-center space-y-3">
            <Building2 className="w-7 h-7 text-[#5C6B8A] mx-auto" />
            <div className="text-sm font-semibold text-[#14204A]">
              No Buyer Parties Mapped Yet
            </div>
            <p className="text-xs text-[#5C6B8A] max-w-sm mx-auto leading-relaxed">
              Your Gmail ({context.email}) is verified, but no Buyer Party is linked to
              your account yet. Please contact the Thakur Handloom office to map your
              party.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmitOrder} className="space-y-4">
            {/* Verified User Strip */}
            <div className="bg-white border border-[#D8E0EE] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-semibold text-[#14204A]">
                  {context.actorName}
                </span>
                <span className="text-[#5C6B8A] font-mono text-[11px]">
                  ({context.email})
                </span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                {context.canConfirmDirectly ? 'Direct Order Entry' : 'Order Request'}
              </span>
            </div>

            {/* Section 1: Party & Dispatch Details */}
            <section className="bg-white border border-[#D8E0EE] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-mono uppercase tracking-wider text-[#2D3B63] font-semibold">
                  1. Party &amp; Delivery Details
                </h2>
                {activePartyPricelists.length > 0 && (
                  <span className="text-[11px] font-medium text-emerald-700">
                    Rate Card Active ({activePartyPricelists[0].name})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wa-party"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    Buyer Party *
                  </label>
                  <select
                    id="wa-party"
                    required
                    value={partyId}
                    onChange={(e) => handleSelectParty(e.target.value)}
                    disabled={context.parties.length === 1}
                    className="arcline-input w-full px-3 py-2.5 text-sm font-medium disabled:bg-[#F4F6FA]"
                  >
                    <option value="">Select Buyer Party...</option>
                    {context.parties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {getPartyDisplayName(p)} ({p.code})
                        {p.city ? ` — ${p.city}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {isSelectedPartyBlocked && (
                  <div className="sm:col-span-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      This party account is marked <strong>Blocked</strong>. Please
                      contact the office before placing an order.
                    </span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="wa-po"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    PO / Party Ref (Optional)
                  </label>
                  <input
                    id="wa-po"
                    type="text"
                    value={poRef}
                    onChange={(e) => setPoRef(e.target.value)}
                    placeholder="e.g. PO-2026-88"
                    className="arcline-input w-full px-3 py-2.5 text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wa-due"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    Expected Dispatch Date
                  </label>
                  <input
                    id="wa-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="arcline-input w-full px-3 py-2.5 text-xs font-mono"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wa-mode"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    Transport Mode
                  </label>
                  <select
                    id="wa-mode"
                    value={transportMode}
                    onChange={(e) =>
                      setTransportMode(e.target.value as TransportMode)
                    }
                    className="arcline-input w-full px-3 py-2.5 text-xs"
                  >
                    {TRANSPORT_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wa-transporter"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    Preferred Transport
                  </label>
                  <select
                    id="wa-transporter"
                    value={transport}
                    onChange={(e) => setTransport(e.target.value)}
                    className="arcline-input w-full px-3 py-2.5 text-xs"
                  >
                    {transportOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wa-booking-station"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    Booking Station
                  </label>
                  <input
                    id="wa-booking-station"
                    type="text"
                    maxLength={100}
                    value={bookingStation}
                    onChange={(e) => setBookingStation(e.target.value)}
                    placeholder="e.g. Mumbai Bhiwandi Hub"
                    className="arcline-input w-full px-3 py-2.5 text-xs"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wa-priority"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    Priority
                  </label>
                  <select
                    id="wa-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as OrderPriority)}
                    className="arcline-input w-full px-3 py-2.5 text-xs"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wa-terms"
                    className="block text-xs font-medium text-[#243673] mb-1"
                  >
                    Payment Terms
                  </label>
                  <select
                    id="wa-terms"
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    className="arcline-input w-full px-3 py-2.5 text-xs"
                  >
                    {PAYMENT_TERMS.map((pt) => (
                      <option key={pt} value={pt}>
                        {pt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Section 2: Qualities / Line Items */}
            <section className="bg-white border border-[#D8E0EE] rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-mono uppercase tracking-wider text-[#2D3B63] font-semibold">
                  2. Order Qualities &amp; Quantities
                </h2>
                <span className="text-[11px] font-mono text-[#5C6B8A] tabular-nums">
                  {preparedLines.length} item{preparedLines.length === 1 ? '' : 's'} ready
                </span>
              </div>

              <div className="space-y-3">
                {rows.map((row, idx) => {
                  const selectedItem = itemById.get(row.itemId);
                  const baleSize = selectedItem
                    ? getItemBaleSizeForMode(selectedItem, transportMode)
                    : 0;
                  const qtyNum = Number(row.orderedQty) || 0;
                  const rateNum = Number(row.rate) || 0;
                  const lineSub = qtyNum * rateNum;

                  return (
                    <div
                      key={row.id}
                      className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#D8E0EE] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider font-semibold text-[#5C6B8A]">
                          Item #{idx + 1}
                        </span>
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRows((prev) =>
                                prev.filter((item) => item.id !== row.id)
                              )
                            }
                            className="text-[11px] text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-8">
                          <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                            Quality / Item *
                          </label>
                          <select
                            required
                            value={row.itemId}
                            onChange={(e) =>
                              handleSelectItem(row.id, e.target.value)
                            }
                            className="arcline-input w-full px-3 py-2 text-xs font-medium bg-white"
                          >
                            <option value="">Select quality...</option>
                            {context.items.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({it.sku})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                            Shade / Color
                          </label>
                          <input
                            type="text"
                            value={row.shade}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? { ...r, shade: e.target.value }
                                    : r
                                )
                              )
                            }
                            placeholder="e.g. White / Assorted"
                            className="arcline-input w-full px-3 py-2 text-xs bg-white"
                          />
                        </div>

                        <div className="grid grid-cols-3 sm:col-span-12 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                              Bales {baleSize > 0 ? `(${baleSize}/${row.unit})` : ''}
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              value={row.bales}
                              onChange={(e) =>
                                handleBalesChange(row.id, e.target.value)
                              }
                              placeholder="0"
                              className="arcline-input w-full px-2.5 py-2 text-xs font-mono bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                              Qty ({row.unit}) *
                            </label>
                            <input
                              type="number"
                              required
                              min="1"
                              step="any"
                              value={row.orderedQty}
                              onChange={(e) =>
                                handleQtyChange(row.id, e.target.value)
                              }
                              placeholder="0"
                              className="arcline-input w-full px-2.5 py-2 text-xs font-mono bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-[#2D3B63] mb-1">
                              Rate ({currency === 'USD' ? '$' : '₹'})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.rate}
                              readOnly={!context.canConfirmDirectly && context.actorType === 'client' && activePartyPricelists.length > 0}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id
                                      ? { ...r, rate: e.target.value }
                                      : r
                                  )
                                )
                              }
                              placeholder="0"
                              className="arcline-input w-full px-2.5 py-2 text-xs font-mono bg-white read-only:bg-[#F4F4F5]"
                            />
                          </div>
                        </div>
                      </div>

                      {lineSub > 0 && (
                        <div className="flex items-center justify-between text-[11px] font-mono text-[#5C6B8A] pt-1 border-t border-[#ECEEF2]">
                          <span>GST {row.gstPct}%</span>
                          <span className="font-semibold text-[#14204A]">
                            Subtotal: {formatMoney(lineSub, currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, makeEmptyRow()])}
                className="btn-secondary w-full py-2.5 text-xs justify-center border-dashed"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Another Quality / Item
              </button>
            </section>

            {/* Section 3: Packing & Dispatch Notes */}
            <section className="bg-white border border-[#D8E0EE] rounded-2xl p-4 sm:p-5 space-y-3">
              <label
                htmlFor="wa-notes"
                className="block text-xs font-mono uppercase tracking-wider text-[#2D3B63] font-semibold"
              >
                3. Remarks / Packing Instructions
              </label>
              <textarea
                id="wa-notes"
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any special packing mark, transport booking note, or color ratio..."
                className="arcline-input w-full px-3 py-2 text-xs resize-none"
              />

              {context.canConfirmDirectly && (
                <label className="inline-flex items-center gap-2 text-xs text-[#2D3B63] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={saveAsDraft}
                    onChange={(e) => setSaveAsDraft(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  <span>Save as Draft instead of confirming immediately</span>
                </label>
              )}
            </section>

            {submitError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                {submitError}
              </div>
            )}

            {/* Sticky Mobile-Friendly Order Summary & Submit Bar */}
            <div className="fixed inset-x-0 bottom-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#D8E0EE] shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.12)]">
              <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums truncate">
                    {orderTotals.totalOrderedQty.toLocaleString('en-IN')} units
                    {totalBales > 0 ? ` · ${totalBales} bales` : ''}
                  </div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#14204A]">
                    {formatMoney(orderTotals.totalAmount, currency)}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    preparedLines.length === 0 ||
                    !selectedParty ||
                    (isSelectedPartyBlocked && !context.canConfirmDirectly)
                  }
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#14204A] hover:bg-zinc-800 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer shrink-0"
                >
                  {submitting
                    ? 'Submitting...'
                    : context.canConfirmDirectly && !saveAsDraft
                    ? 'Confirm Sales Order'
                    : 'Submit Sales Order'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
};
