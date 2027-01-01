import React, { useMemo } from 'react';
import {
  ArrowRight,
  ClipboardList,
  MessageSquarePlus,
  Package,
  Plus,
  Truck,
  Users,
} from 'lucide-react';
import {
  Agent,
  BaleMovement,
  CurrencyCode,
  formatAgentOrderNumber,
  formatMoney,
  getStatusTextClass,
  PackingSlip,
  Party,
  SalesOrder,
  SupportTicket,
  WorkspaceView,
} from '../types';
import { CircleProgress } from './CircleProgress';
import { PartyStoriesStrip } from './PartyStoriesStrip';

interface AgentDashboardViewProps {
  agent: Agent;
  currency: CurrencyCode;
  parties: Party[];
  orders: SalesOrder[];
  packingSlips: PackingSlip[];
  baleMovements: BaleMovement[];
  tickets: SupportTicket[];
  onPlaceOrderForParty: (partyId?: string) => void;
  onOpenOrder: (orderId: string) => void;
  onNavigate: (view: WorkspaceView) => void;
  onFilterOrdersByParty: (partyId: string) => void;
  onRaiseTicketForParty: (partyId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenItemProfile?: (ref: { itemId?: string; itemName?: string; sku?: string }) => void;
}

export const AgentDashboardView: React.FC<AgentDashboardViewProps> = ({
  agent,
  currency,
  parties,
  orders,
  packingSlips,
  baleMovements,
  tickets,
  onPlaceOrderForParty,
  onOpenOrder,
  onNavigate,
  onFilterOrdersByParty,
  onRaiseTicketForParty,
  onOpenPartyProfile,
  onOpenItemProfile,
}) => {
  const kpis = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => o.status !== 'Closed' && o.status !== 'Cancelled'
    );
    const draftIndents = orders.filter((o) => o.status === 'Draft');
    const pendingBalanceQty = activeOrders
      .filter((o) => o.status !== 'Draft')
      .reduce(
        (sum, o) => sum + Math.max(0, o.totalOrderedQty - o.totalDispatchedQty),
        0
      );
    const totalBales = baleMovements.length;
    const openTickets = tickets.filter((t) => t.status !== 'Resolved').length;

    return {
      assignedParties: parties.length,
      activeOrderCount: activeOrders.length,
      draftIndentCount: draftIndents.length,
      pendingBalanceQty,
      totalBales,
      packingSlipCount: packingSlips.length,
      openTickets,
    };
  }, [parties.length, orders, baleMovements, packingSlips.length, tickets]);

  const partyRows = useMemo(() => {
    return parties.map((party) => {
      const pOrders = orders.filter((o) => o.partyId === party.id);
      const activeCount = pOrders.filter(
        (o) => o.status !== 'Closed' && o.status !== 'Cancelled'
      ).length;
      const draftCount = pOrders.filter((o) => o.status === 'Draft').length;
      const pendingQty = pOrders
        .filter(
          (o) =>
            o.status !== 'Closed' &&
            o.status !== 'Cancelled' &&
            o.status !== 'Draft'
        )
        .reduce(
          (sum, o) => sum + Math.max(0, o.totalOrderedQty - o.totalDispatchedQty),
          0
        );
      const dispatchedBales = baleMovements.filter(
        (b) => b.partyId === party.id
      ).length;
      const totalValue = pOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      return {
        party,
        orderCount: pOrders.length,
        activeCount,
        draftCount,
        pendingQty,
        dispatchedBales,
        totalValue,
      };
    });
  }, [parties, orders, baleMovements]);

  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);
  const recentBales = useMemo(() => baleMovements.slice(0, 6), [baleMovements]);

  return (
    <div className="space-y-6">
      {/* Portfolio Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C6B8A]">
            <span className="font-mono font-semibold text-[#C8102E]">
              {agent.code}
            </span>
            <span>·</span>
            <span>
              Next Serial:{' '}
              <span className="font-mono font-semibold text-indigo-700">
                {formatAgentOrderNumber(agent.code, agent.nextOrderSeq || 1)}
              </span>
            </span>
            <span>·</span>
            <span>Agent → Party Portfolio</span>
            {agent.territory && (
              <>
                <span>·</span>
                <span>{agent.territory}</span>
              </>
            )}
            {agent.city && (
              <>
                <span>·</span>
                <span>{agent.city}</span>
              </>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold text-[#14204A] tracking-tight mt-0.5">
            {agent.name}
          </h2>
          <p className="text-xs text-[#5C6B8A] mt-0.5">
            Place draft sales orders / indents on behalf of your assigned Buyer Parties and
            track live packing slips and bale dispatches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('bale-movement')}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <Truck className="w-3.5 h-3.5 text-[#C8102E]" />
            Bale Movement
          </button>
          <button
            type="button"
            disabled={parties.length === 0}
            onClick={() => onPlaceOrderForParty(parties[0]?.id)}
            className="btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Place Order / Indent
          </button>
        </div>
      </div>

      {/* Assigned Pending Party Stories Strip */}
      <PartyStoriesStrip
        orders={orders}
        parties={parties}
        currency={currency}
        title="Your Pending Party Stories"
        onOpenOrder={onOpenOrder}
        onOpenPartyProfile={onOpenPartyProfile}
        onOpenItemProfile={onOpenItemProfile}
        onFilterOrdersByParty={onFilterOrdersByParty}
      />

      {/* 4-Metric KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Assigned Buyer Parties
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {kpis.assignedParties}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Active in your Agent → Party tree
          </div>
        </div>

        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Active Orders &amp; Indents
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-[#14204A] mt-1">
            {kpis.activeOrderCount}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            {kpis.draftIndentCount > 0 ? (
              <span className="text-[#C8102E] font-medium">
                {kpis.draftIndentCount} draft indent
                {kpis.draftIndentCount === 1 ? '' : 's'} awaiting approval
              </span>
            ) : (
              'All submitted indents confirmed'
            )}
          </div>
        </div>

        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Pending Balance Qty
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-amber-700 mt-1">
            {kpis.pendingBalanceQty.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            Units pending dispatch across parties
          </div>
        </div>

        <div className="arcline-surface p-4">
          <div className="text-[11px] font-medium text-[#5C6B8A]">
            Bales Tracked
          </div>
          <div className="text-2xl font-mono tabular-nums font-semibold text-emerald-700 mt-1">
            {kpis.totalBales}
          </div>
          <div className="text-[11px] text-[#5C6B8A] mt-0.5">
            {kpis.packingSlipCount} packing slip
            {kpis.packingSlipCount === 1 ? '' : 's'} · {kpis.openTickets} open CRM
          </div>
        </div>
      </div>

      {/* My Assigned Parties (Agent -> Party Portfolio Table) */}
      <div className="arcline-surface overflow-hidden">
        <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E0EE] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
            <Users className="w-3.5 h-3.5 text-[#C8102E]" />
            <span>My Assigned Buyer Parties ({parties.length})</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('parties')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
          >
            View Party Directory
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {partyRows.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#14204A]">
              No Buyer Parties assigned to your Agent account yet
            </p>
            <p className="text-xs text-[#5C6B8A] max-w-md mx-auto">
              Your Agent account is active. Ask the Thakur Handloom Admin to map your
              Buyer Parties under <span className="font-mono text-[#14204A]">{agent.code}</span>{' '}
              in the Agents hub—their orders, pricelists, and bale movements will appear
              here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D8E0EE] text-[11px] text-[#5C6B8A] font-medium">
                  <th className="py-2.5 px-4">Party</th>
                  <th className="py-2.5 px-3">Active Orders</th>
                  <th className="py-2.5 px-3 text-right">Pending Qty</th>
                  <th className="py-2.5 px-3 text-right">Bales</th>
                  <th className="py-2.5 px-3 text-right">Order Volume</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEF7]">
                {partyRows.map(
                  ({
                    party,
                    orderCount,
                    activeCount,
                    draftCount,
                    pendingQty,
                    dispatchedBales,
                    totalValue,
                  }) => (
                    <tr key={party.id} className="hover:bg-[#F8FAFD]">
                      <td className="py-3 px-4">
                        <div className="font-bold font-sans text-[#14204A]">
                          {party.name}
                        </div>
                        <div className="text-[11px] text-[#5C6B8A]">
                          <span className="font-mono">{party.code}</span>
                          {party.city ? ` · ${party.city}` : ''}
                          {party.accountStatus && party.accountStatus !== 'Active'
                            ? ` · ${party.accountStatus}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums">
                        <span className="text-[#14204A] font-medium">
                          {activeCount} active
                        </span>
                        <span className="text-[#5C6B8A]"> / {orderCount} total</span>
                        {draftCount > 0 && (
                          <div className="text-[11px] text-[#C8102E]">
                            {draftCount} draft indent{draftCount === 1 ? '' : 's'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            pendingQty > 0
                              ? 'font-semibold text-amber-700'
                              : 'text-emerald-700'
                          }
                        >
                          {pendingQty.toLocaleString('en-IN')}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#2D3B63]">
                        {dispatchedBales}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#14204A]">
                        {formatMoney(totalValue, currency)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPlaceOrderForParty(party.id)}
                            className="btn-primary px-2.5 py-1 text-[11px]"
                          >
                            <Plus className="w-3 h-3" />
                            Indent
                          </button>
                          <button
                            type="button"
                            onClick={() => onFilterOrdersByParty(party.id)}
                            className="btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            Orders
                          </button>
                          <button
                            type="button"
                            onClick={() => onRaiseTicketForParty(party.id)}
                            title={`Raise CRM ticket for ${party.name}`}
                            className="btn-secondary p-1.5 text-[11px]"
                          >
                            <MessageSquarePlus className="w-3 h-3 text-blue-600" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom Split: Recent Orders & Recent Bale Movements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Sales Orders / Indents */}
        <div className="arcline-surface overflow-hidden">
          <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E0EE] flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
              <ClipboardList className="w-3.5 h-3.5 text-[#C8102E]" />
              <span>Recent Sales Orders &amp; Indents</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {recentOrders.length === 0 ? (
            <div className="py-10 px-5 text-center text-xs text-[#5C6B8A]">
              No sales orders or indents placed yet for your assigned parties.
            </div>
          ) : (
            <div className="divide-y divide-[#E8EEF7]">
              {recentOrders.map((order) => {
                const pct = order.toleranceClosed
                  ? 100
                  : order.totalOrderedQty > 0
                  ? Math.round(
                      (order.totalDispatchedQty / order.totalOrderedQty) * 100
                    )
                  : 0;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => onOpenOrder(order.id)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFD] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs">
                        {order.agentOrderNumber && (
                          <span className="font-mono font-semibold text-indigo-700">
                            {order.agentOrderNumber}
                          </span>
                        )}
                        <span className="font-mono font-semibold text-[#14204A]">
                          {order.globalOrderNumber}
                        </span>
                        <span className="font-mono text-[11px] text-[#C8102E]">
                          {order.partyOrderNumber}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${getStatusTextClass(
                            order.status
                          )}`}
                        >
                          · {order.status}
                        </span>
                      </div>
                      <div className="font-bold font-sans text-xs text-[#14204A] mt-0.5 truncate">
                        {order.partyName}
                      </div>
                      <div className="text-[11px] text-[#5C6B8A] font-mono tabular-nums">
                        {order.orderDate} · {order.totalDispatchedQty}/
                        {order.totalOrderedQty} ·{' '}
                        {formatMoney(order.totalAmount, currency)}
                      </div>
                    </div>
                    <CircleProgress percentage={pct} size={36} strokeWidth={3} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Bale Movements */}
        <div className="arcline-surface overflow-hidden">
          <div className="px-4 py-3 bg-[#F8FAFD] border-b border-[#D8E0EE] flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#14204A]">
              <Package className="w-3.5 h-3.5 text-[#C8102E]" />
              <span>Recent Bale Movements</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('bale-movement')}
              className="text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
            >
              Open Daybook
            </button>
          </div>
          {recentBales.length === 0 ? (
            <div className="py-10 px-5 text-center text-xs text-[#5C6B8A]">
              No bale movement entries recorded yet for your assigned parties.
            </div>
          ) : (
            <div className="divide-y divide-[#E8EEF7]">
              {recentBales.map((bale) => (
                <div
                  key={bale.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate('bale-movement')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onNavigate('bale-movement');
                    }
                  }}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFD] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-mono font-semibold text-[#14204A]">
                        Bale {bale.baleNumber}
                      </span>
                      <span className="text-[#5C6B8A] text-[11px]">
                        · {bale.movementDate}
                      </span>
                    </div>
                    <div className="font-bold font-sans text-xs text-[#14204A] mt-0.5 truncate">
                      {bale.partyName || 'Unassigned Party'}
                    </div>
                    <div className="text-[11px] text-[#5C6B8A] truncate">
                      {bale.transport || 'Transport TBD'}
                      {bale.carrier ? ` · ${bale.carrier}` : ''}
                      {bale.orderNumber ? ` · ${bale.orderNumber}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {onOpenItemProfile && bale.quality ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenItemProfile({ itemName: bale.quality });
                        }}
                        title={`Open ${bale.quality} item profile`}
                        className="block text-xs font-medium text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 max-w-[130px] truncate ml-auto cursor-pointer"
                      >
                        {bale.quality}
                      </button>
                    ) : (
                      <div className="text-xs font-medium text-[#14204A] max-w-[130px] truncate">
                        {bale.quality}
                      </div>
                    )}
                    <div className="text-[11px] font-medium text-emerald-700">
                      {bale.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
