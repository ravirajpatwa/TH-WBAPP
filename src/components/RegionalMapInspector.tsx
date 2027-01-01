import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Flame,
  GitCompareArrows,
  Layers,
  Plus,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  formatMoney,
  getStatusTextClass,
  OrderStatus,
  SalesOrder,
} from '../types';
import { BeltRegionGroup, getHeatColor } from '../utils/eastIndiaGeo';

export type MapMetricKey = 'orders' | 'value' | 'pending';
export type MapStatusFilter = 'ACTIVE' | 'ALL' | OrderStatus;
export type MapDateRangeKey = 'ALL' | '7D' | '30D' | '90D' | 'FY';

export interface CityOrderFilterSelection {
  cityKey: string;
  cityLabel: string;
}

export interface CityPartyBreakdown {
  partyId: string;
  partyDisplayName: string;
  orderCount: number;
  activeValue: number;
  pendingQty: number;
}

export interface AggregatedCityBucket {
  cityKey: string;
  cityName: string;
  cityCode: string;
  stateId: string;
  stateName: string;
  regionGroup: Exclude<BeltRegionGroup, 'ALL'> | 'OUTSIDE';
  isInBelt: boolean;
  svgX: number | null;
  svgY: number | null;
  orderCount: number;
  totalValue: number;
  totalPendingQty: number;
  totalOrderedQty: number;
  totalDispatchedQty: number;
  fulfillmentPct: number;
  statusCounts: Record<OrderStatus, number>;
  orders: SalesOrder[];
  parties: CityPartyBreakdown[];
  metricValue: number;
  heatRatio: number;
}

export interface AggregatedStateBucket {
  stateId: string;
  stateName: string;
  regionGroup: Exclude<BeltRegionGroup, 'ALL'>;
  orderCount: number;
  totalValue: number;
  totalPendingQty: number;
  totalOrderedQty: number;
  totalDispatchedQty: number;
  fulfillmentPct: number;
  statusCounts: Record<OrderStatus, number>;
  cities: AggregatedCityBucket[];
  orders: SalesOrder[];
  partiesCount: number;
  metricValue: number;
  heatRatio: number;
}

export function getMetricLabel(metric: MapMetricKey): string {
  if (metric === 'value') return 'Order Value';
  if (metric === 'pending') return 'Pending Qty';
  return 'Orders';
}

export function formatCompactNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 10000000) return `${(value / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${(value / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${(value / 1000).toFixed(abs >= 10000 ? 0 : 1)}K`;
  return Math.round(value).toLocaleString('en-IN');
}

export function formatCompactCurrency(
  amount: number,
  currency: CurrencyCode
): string {
  const symbol = currency === 'USD' ? '$' : '₹';
  const abs = Math.abs(amount);
  if (currency === 'INR') {
    if (abs >= 10000000) return `${symbol}${(amount / 10000000).toFixed(1)}Cr`;
    if (abs >= 100000) return `${symbol}${(amount / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `${symbol}${(amount / 1000).toFixed(abs >= 10000 ? 0 : 1)}K`;
    return `${symbol}${Math.round(amount)}`;
  }
  if (abs >= 1000000) return `${symbol}${(amount / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${symbol}${(amount / 1000).toFixed(abs >= 10000 ? 0 : 1)}K`;
  return `${symbol}${Math.round(amount)}`;
}

export function formatMetricShort(
  metric: MapMetricKey,
  value: number,
  currency: CurrencyCode
): string {
  if (metric === 'value') return formatCompactCurrency(value, currency);
  if (metric === 'pending') return formatCompactNumber(value);
  return String(Math.round(value));
}

export function formatMetricFull(
  metric: MapMetricKey,
  value: number,
  currency: CurrencyCode
): string {
  if (metric === 'value') return formatMoney(value, currency);
  if (metric === 'pending') return `${Math.round(value).toLocaleString('en-IN')} units`;
  const rounded = Math.round(value);
  return `${rounded} ${rounded === 1 ? 'order' : 'orders'}`;
}

const STAGE_ROWS: ReadonlyArray<{ status: OrderStatus; shortLabel: string }> = [
  { status: 'Draft', shortLabel: 'Draft' },
  { status: 'Open', shortLabel: 'Open' },
  { status: 'Partially Shipped', shortLabel: 'Partial' },
  { status: 'Ready to Close', shortLabel: 'Ready' },
  { status: 'Closed', shortLabel: 'Closed' },
];

interface RegionalMapInspectorProps {
  metric: MapMetricKey;
  currency: CurrencyCode;
  isFullscreen: boolean;
  regionFilter: BeltRegionGroup;
  totalFilteredOrders: number;
  totalFilteredMetric: number;
  totalFilteredPendingUnits: number;
  maxBeltMetric: number;
  visibleBeltCities: AggregatedCityBucket[];
  outsideBeltCities: AggregatedCityBucket[];
  allCitiesList: AggregatedCityBucket[];
  selectedCity: AggregatedCityBucket | null;
  selectedState: AggregatedStateBucket | null;
  hoveredCityKey: string | null;
  compareMode: boolean;
  compareCityA: AggregatedCityBucket | null;
  compareCityB: AggregatedCityBucket | null;
  onSelectCity: (cityKey: string) => void;
  onSelectState: (stateId: string) => void;
  onClearSelection: () => void;
  onHoverCity: (cityKey: string | null) => void;
  onFilterCityOrders: (selection: CityOrderFilterSelection) => void;
  onOpenOrder?: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenNewOrder?: () => void;
  onStartCompareWithCity: (cityKey: string) => void;
  onSetCompareSlot: (slot: 'A' | 'B', cityKey: string | null) => void;
  onSwapCompare: () => void;
  onCloseCompare: () => void;
}

export const RegionalMapInspector: React.FC<RegionalMapInspectorProps> = ({
  metric,
  currency,
  isFullscreen,
  regionFilter,
  totalFilteredOrders,
  totalFilteredMetric,
  totalFilteredPendingUnits,
  maxBeltMetric,
  visibleBeltCities,
  outsideBeltCities,
  allCitiesList,
  selectedCity,
  selectedState,
  hoveredCityKey,
  compareMode,
  compareCityA,
  compareCityB,
  onSelectCity,
  onSelectState,
  onClearSelection,
  onHoverCity,
  onFilterCityOrders,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenNewOrder,
  onStartCompareWithCity,
  onSetCompareSlot,
  onSwapCompare,
  onCloseCompare,
}) => {
  const [cityTab, setCityTab] = useState<'orders' | 'parties' | 'stages'>('orders');
  const [stateTab, setStateTab] = useState<'cities' | 'orders'>('cities');

  useEffect(() => {
    setCityTab('orders');
  }, [selectedCity?.cityKey]);

  useEffect(() => {
    setStateTab('cities');
  }, [selectedState?.stateId]);

  const listMaxHeight = isFullscreen ? 'max-h-[calc(100vh-300px)]' : 'max-h-[372px]';
  const subListMaxHeight = isFullscreen ? 'max-h-[calc(100vh-440px)]' : 'max-h-[210px]';

  // ---------------------------------------------------------------------------
  // MODE D: Side-by-Side City Comparison
  // ---------------------------------------------------------------------------
  if (compareMode) {
    const compareRows: Array<{
      label: string;
      valA: number;
      valB: number;
      fmt: (v: number) => string;
    }> = [
      {
        label: 'Orders',
        valA: compareCityA?.orderCount ?? 0,
        valB: compareCityB?.orderCount ?? 0,
        fmt: (v) => v.toLocaleString('en-IN'),
      },
      {
        label: 'Order Value',
        valA: compareCityA?.totalValue ?? 0,
        valB: compareCityB?.totalValue ?? 0,
        fmt: (v) => formatCompactCurrency(v, currency),
      },
      {
        label: 'Pending Qty',
        valA: compareCityA?.totalPendingQty ?? 0,
        valB: compareCityB?.totalPendingQty ?? 0,
        fmt: (v) => v.toLocaleString('en-IN'),
      },
      {
        label: 'Fulfillment',
        valA: compareCityA?.fulfillmentPct ?? 0,
        valB: compareCityB?.fulfillmentPct ?? 0,
        fmt: (v) => `${v}%`,
      },
      {
        label: 'Active Parties',
        valA: compareCityA?.parties.length ?? 0,
        valB: compareCityB?.parties.length ?? 0,
        fmt: (v) => String(v),
      },
    ];

    return (
      <div className="flex-1 flex flex-col justify-between bg-white">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GitCompareArrows className="w-4 h-4 text-[#14204A] shrink-0" />
            <h3 className="text-xs font-semibold text-[#14204A] truncate">
              Side-by-Side City Comparison
            </h3>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onSwapCompare}
              disabled={!compareCityA && !compareCityB}
              title="Swap City A and City B"
              className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-white border border-transparent hover:border-[#D8E0EE] disabled:opacity-40 cursor-pointer transition-colors"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onCloseCompare}
              title="Exit comparison"
              className="p-1.5 rounded-lg text-[#5C6B8A] hover:text-[#14204A] hover:bg-white border border-transparent hover:border-[#D8E0EE] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className={`flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 ${isFullscreen ? 'max-h-[calc(100vh-210px)]' : 'max-h-[460px]'}`}>
          {/* Dual City Pickers */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#14204A]">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-[#14204A] text-white font-mono text-[10px]">
                  A
                </span>
                City A
              </span>
              <select
                value={compareCityA?.cityKey || ''}
                onChange={(e) => onSetCompareSlot('A', e.target.value || null)}
                className="arcline-input w-full px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="">Select city...</option>
                {allCitiesList.map((c) => (
                  <option
                    key={c.cityKey}
                    value={c.cityKey}
                    disabled={c.cityKey === compareCityB?.cityKey}
                  >
                    {c.cityName} ({c.orderCount})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#C8102E]">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-[#C8102E] text-white font-mono text-[10px]">
                  B
                </span>
                City B
              </span>
              <select
                value={compareCityB?.cityKey || ''}
                onChange={(e) => onSetCompareSlot('B', e.target.value || null)}
                className="arcline-input w-full px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="">Select city...</option>
                {allCitiesList.map((c) => (
                  <option
                    key={c.cityKey}
                    value={c.cityKey}
                    disabled={c.cityKey === compareCityA?.cityKey}
                  >
                    {c.cityName} ({c.orderCount})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!compareCityA || !compareCityB ? (
            <div className="py-8 px-4 text-center border border-dashed border-[#D8E0EE] rounded-xl space-y-1.5">
              <div className="text-xs font-semibold text-[#14204A]">
                Pick two cities to compare side by side
              </div>
              <p className="text-[11px] text-[#5C6B8A] leading-relaxed">
                Click any two city pins on the map or choose from the dropdowns above to compare orders, value, backlog, and fulfillment speed.
              </p>
            </div>
          ) : (
            <>
              {/* Comparative Metrics Matrix */}
              <div className="divide-y divide-[#ECEEF2] border-y border-[#ECEEF2]">
                {compareRows.map((row) => {
                  const total = row.valA + row.valB;
                  const pctA = total > 0 ? Math.round((row.valA / total) * 100) : 50;
                  const diff = row.valA - row.valB;
                  const leader = diff === 0 ? 'Tie' : diff > 0 ? 'A' : 'B';

                  return (
                    <div key={row.label} className="py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                          {row.fmt(row.valA)}
                        </span>
                        <span className="text-[#5C6B8A] font-medium">
                          {row.label}
                          {leader !== 'Tie' && (
                            <span
                              className={`ml-1.5 font-mono text-[10px] ${
                                leader === 'A' ? 'text-[#14204A]' : 'text-[#C8102E]'
                              }`}
                            >
                              · {leader} leads
                            </span>
                          )}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[#C8102E]">
                          {row.fmt(row.valB)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full overflow-hidden bg-[#F1F3F5] flex">
                        <div
                          className="h-full bg-[#14204A] transition-all duration-200"
                          style={{ width: `${pctA}%` }}
                        />
                        <div
                          className="h-full bg-[#C8102E] transition-all duration-200"
                          style={{ width: `${100 - pctA}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Stage Split Side-by-Side */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.06em] text-[#5C6B8A]">
                  <span>{compareCityA.cityCode || 'A'}</span>
                  <span>Stage Split</span>
                  <span>{compareCityB.cityCode || 'B'}</span>
                </div>
                <div className="divide-y divide-[#F3F4F6] text-xs">
                  {STAGE_ROWS.map((row) => {
                    const cntA = compareCityA.statusCounts[row.status] || 0;
                    const cntB = compareCityB.statusCounts[row.status] || 0;
                    if (cntA === 0 && cntB === 0 && row.status === 'Closed') return null;
                    return (
                      <div
                        key={row.status}
                        className="py-1.5 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono tabular-nums font-semibold text-[#14204A] w-10">
                          {cntA}
                        </span>
                        <span className={`text-[11px] font-medium ${getStatusTextClass(row.status)}`}>
                          {row.shortLabel}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[#C8102E] w-10 text-right">
                          {cntB}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quick Filter Actions for Both Cities */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onFilterCityOrders({
                      cityKey: compareCityA.cityKey,
                      cityLabel: compareCityA.cityCode
                        ? `${compareCityA.cityName} (${compareCityA.cityCode})`
                        : compareCityA.cityName,
                    })
                  }
                  className="btn-secondary py-2 px-2.5 text-[11px] truncate"
                >
                  <span className="truncate">{compareCityA.cityName} Orders</span>
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onFilterCityOrders({
                      cityKey: compareCityB.cityKey,
                      cityLabel: compareCityB.cityCode
                        ? `${compareCityB.cityName} (${compareCityB.cityCode})`
                        : compareCityB.cityName,
                    })
                  }
                  className="btn-secondary py-2 px-2.5 text-[11px] truncate"
                >
                  <span className="truncate">{compareCityB.cityName} Orders</span>
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                </button>
              </div>
            </>
          )}
        </div>

        <div className="px-4 sm:px-5 py-2.5 border-t border-[#ECEEF2] bg-[#F8FAFD] text-[11px] text-[#5C6B8A] flex items-center justify-between">
          <span>Tip: Click pins on map to assign City A / B</span>
          <button
            type="button"
            onClick={onCloseCompare}
            className="text-xs font-medium text-[#14204A] hover:underline cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // MODE C: City Inspector
  // ---------------------------------------------------------------------------
  if (selectedCity) {
    const sharePct =
      totalFilteredMetric > 0
        ? Math.round((selectedCity.metricValue / totalFilteredMetric) * 100)
        : 0;

    return (
      <div className="flex-1 flex flex-col justify-between bg-white">
        <div className="p-4 sm:p-5 space-y-4">
          {/* Breadcrumb & Quick Compare */}
          <div className="flex items-center justify-between gap-2">
            <nav aria-label="Map drill-down trail" className="flex items-center gap-1 text-xs min-w-0">
              <button
                type="button"
                onClick={onClearSelection}
                className="inline-flex items-center gap-1 font-medium text-[#5C6B8A] hover:text-[#14204A] transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All
              </button>
              {selectedCity.isInBelt && (
                <>
                  <ChevronRight className="w-3 h-3 text-[#94A3B8] shrink-0" />
                  <button
                    type="button"
                    onClick={() => onSelectState(selectedCity.stateId)}
                    className="font-medium text-[#5C6B8A] hover:text-[#14204A] transition-colors truncate cursor-pointer"
                  >
                    {selectedCity.stateName}
                  </button>
                </>
              )}
            </nav>

            <button
              type="button"
              onClick={() => onStartCompareWithCity(selectedCity.cityKey)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14204A] hover:text-[#C8102E] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title={`Compare ${selectedCity.cityName} with another city`}
            >
              <GitCompareArrows className="w-3.5 h-3.5" />
              Compare
            </button>
          </div>

          {/* City Heading */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                  style={{
                    backgroundColor: getHeatColor(selectedCity.heatRatio).fill,
                  }}
                />
                <h3 className="text-base font-semibold text-[#14204A] truncate">
                  {selectedCity.cityName}
                </h3>
              </div>
              <div className="mt-0.5 text-xs text-[#5C6B8A] font-mono">
                {selectedCity.cityCode ? `${selectedCity.cityCode} · ` : ''}
                {selectedCity.stateName}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#14204A]">
                {getHeatColor(selectedCity.heatRatio).tierLabel} Heat
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#5C6B8A]">
                {sharePct}% of {getMetricLabel(metric).toLowerCase()}
              </div>
            </div>
          </div>

          {/* 3 Key Tabular Metrics */}
          <div className="grid grid-cols-3 divide-x divide-[#ECEEF2] border-y border-[#ECEEF2] py-3">
            <div className="pr-2">
              <div className="text-[11px] text-[#5C6B8A]">Orders</div>
              <div className="text-base font-semibold font-mono tabular-nums text-[#14204A] mt-0.5">
                {selectedCity.orderCount}
              </div>
            </div>
            <div className="px-2.5">
              <div className="text-[11px] text-[#5C6B8A]">Pending Qty</div>
              <div className="text-base font-semibold font-mono tabular-nums text-[#14204A] mt-0.5 truncate">
                {selectedCity.totalPendingQty.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="pl-2.5">
              <div className="text-[11px] text-[#5C6B8A]">Order Value</div>
              <div className="text-sm sm:text-base font-semibold font-mono tabular-nums text-[#14204A] mt-0.5 truncate">
                {formatCompactCurrency(selectedCity.totalValue, currency)}
              </div>
            </div>
          </div>

          {/* Fulfillment Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#5C6B8A]">Dispatch Fulfillment</span>
              <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                {selectedCity.fulfillmentPct}% ·{' '}
                {selectedCity.totalDispatchedQty.toLocaleString('en-IN')} /{' '}
                {selectedCity.totalOrderedQty.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#EEF2F8] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#14204A] transition-all duration-200"
                style={{ width: `${selectedCity.fulfillmentPct}%` }}
              />
            </div>
          </div>

          {/* Inspector Sub-Tabs: Orders | Parties | Stages */}
          <div className="arcline-segmented w-full grid grid-cols-3">
            <button
              type="button"
              onClick={() => setCityTab('orders')}
              className={`arcline-tab text-xs py-1 text-center ${
                cityTab === 'orders' ? 'arcline-tab-active' : ''
              }`}
            >
              Orders ({selectedCity.orders.length})
            </button>
            <button
              type="button"
              onClick={() => setCityTab('parties')}
              className={`arcline-tab text-xs py-1 text-center ${
                cityTab === 'parties' ? 'arcline-tab-active' : ''
              }`}
            >
              Parties ({selectedCity.parties.length})
            </button>
            <button
              type="button"
              onClick={() => setCityTab('stages')}
              className={`arcline-tab text-xs py-1 text-center ${
                cityTab === 'stages' ? 'arcline-tab-active' : ''
              }`}
            >
              Stages
            </button>
          </div>

          {/* Sub-Tab Content */}
          {cityTab === 'orders' && (
            <div className={`divide-y divide-[#F3F4F6] overflow-y-auto pr-1 ${subListMaxHeight}`}>
              {selectedCity.orders.map((order) => {
                const pending = Math.max(
                  0,
                  (Number(order.totalOrderedQty) || 0) -
                    (Number(order.totalDispatchedQty) || 0)
                );
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => onOpenOrder?.(order.id)}
                    disabled={!onOpenOrder}
                    className="w-full py-2 text-left hover:bg-[#F8FAFD] transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                        <span className="font-semibold text-[#14204A] group-hover:text-[#C8102E] transition-colors">
                          {order.globalOrderNumber}
                        </span>
                        <span className="text-[#94A3B8]">·</span>
                        <span className={`font-sans font-medium ${getStatusTextClass(order.status)}`}>
                          {order.status}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-[#2D3B63] truncate mt-0.5">
                        {order.partyName}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-xs font-semibold text-[#14204A]">
                        {formatMoney(order.totalAmount, currency)}
                      </div>
                      <div className="text-[10px] text-[#5C6B8A]">
                        {pending > 0 ? `${pending.toLocaleString('en-IN')} pend` : order.orderDate}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {cityTab === 'parties' && (
            <div className={`divide-y divide-[#F3F4F6] overflow-y-auto pr-1 ${subListMaxHeight}`}>
              {selectedCity.parties.map((party) => (
                <div
                  key={party.partyId || party.partyDisplayName}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  {onOpenPartyProfile && party.partyId ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPartyProfile({
                          partyId: party.partyId,
                          partyName: party.partyDisplayName,
                        })
                      }
                      className="text-xs font-semibold text-[#14204A] hover:text-[#C8102E] hover:underline underline-offset-2 truncate text-left cursor-pointer"
                      title={`Open ${party.partyDisplayName} profile`}
                    >
                      {party.partyDisplayName}
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-[#14204A] truncate">
                      {party.partyDisplayName}
                    </span>
                  )}
                  <span className="text-[11px] font-mono tabular-nums text-[#2D3B63] shrink-0">
                    {party.orderCount} · {formatCompactCurrency(party.activeValue, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {cityTab === 'stages' && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {STAGE_ROWS.map((row) => {
                const cnt = selectedCity.statusCounts[row.status] || 0;
                return (
                  <div
                    key={row.status}
                    className="flex items-center justify-between gap-2 py-1.5 border-b border-[#F3F4F6]"
                  >
                    <span className={`truncate font-medium ${getStatusTextClass(row.status)}`}>
                      {row.shortLabel}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                      {cnt}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Quick Action Bar */}
        <div className="p-4 sm:p-5 border-t border-[#D8E0EE] bg-[#F8FAFD] flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onFilterCityOrders({
                cityKey: selectedCity.cityKey,
                cityLabel: selectedCity.cityCode
                  ? `${selectedCity.cityName} (${selectedCity.cityCode})`
                  : selectedCity.cityName,
              })
            }
            className="btn-primary flex-1 py-2.5 px-3 text-xs"
          >
            <span className="truncate">
              Filter {selectedCity.orderCount}{' '}
              {selectedCity.orderCount === 1 ? 'Order' : 'Orders'}
            </span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
          {onOpenNewOrder && (
            <button
              type="button"
              onClick={onOpenNewOrder}
              title="Create new sales order"
              className="btn-secondary py-2.5 px-3 text-xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#C8102E]" />
              New
            </button>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // MODE B: State Inspector (State Drill-Down)
  // ---------------------------------------------------------------------------
  if (selectedState) {
    const sharePct =
      totalFilteredMetric > 0
        ? Math.round((selectedState.metricValue / totalFilteredMetric) * 100)
        : 0;

    return (
      <div className="flex-1 flex flex-col justify-between bg-white">
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onClearSelection}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6B8A] hover:text-[#14204A] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All active regions
            </button>
            <span className="font-mono text-[11px] text-[#5C6B8A]">
              State · {selectedState.stateId}
            </span>
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#14204A] truncate">
                {selectedState.stateName}
              </h3>
              <div className="mt-0.5 text-xs text-[#5C6B8A]">
                {selectedState.cities.length}{' '}
                {selectedState.cities.length === 1 ? 'active city' : 'active cities'} ·{' '}
                {selectedState.partiesCount}{' '}
                {selectedState.partiesCount === 1 ? 'party' : 'parties'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono text-xs font-semibold tabular-nums text-[#14204A]">
                {sharePct}%
              </div>
              <div className="text-[11px] text-[#5C6B8A]">of belt</div>
            </div>
          </div>

          {/* State 3-Column Metrics */}
          <div className="grid grid-cols-3 divide-x divide-[#ECEEF2] border-y border-[#ECEEF2] py-3">
            <div className="pr-2">
              <div className="text-[11px] text-[#5C6B8A]">Orders</div>
              <div className="text-base font-semibold font-mono tabular-nums text-[#14204A] mt-0.5">
                {selectedState.orderCount}
              </div>
            </div>
            <div className="px-2.5">
              <div className="text-[11px] text-[#5C6B8A]">Pending Qty</div>
              <div className="text-base font-semibold font-mono tabular-nums text-[#14204A] mt-0.5 truncate">
                {selectedState.totalPendingQty.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="pl-2.5">
              <div className="text-[11px] text-[#5C6B8A]">Order Value</div>
              <div className="text-sm sm:text-base font-semibold font-mono tabular-nums text-[#14204A] mt-0.5 truncate">
                {formatCompactCurrency(selectedState.totalValue, currency)}
              </div>
            </div>
          </div>

          {/* State Fulfillment Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#5C6B8A]">State Dispatch Fulfillment</span>
              <span className="font-mono tabular-nums font-semibold text-[#14204A]">
                {selectedState.fulfillmentPct}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#EEF2F8] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#14204A] transition-all duration-200"
                style={{ width: `${selectedState.fulfillmentPct}%` }}
              />
            </div>
          </div>

          {/* Sub-Tabs: Cities in State | Top Orders */}
          <div className="arcline-segmented w-full grid grid-cols-2">
            <button
              type="button"
              onClick={() => setStateTab('cities')}
              className={`arcline-tab text-xs py-1 text-center ${
                stateTab === 'cities' ? 'arcline-tab-active' : ''
              }`}
            >
              Cities ({selectedState.cities.length})
            </button>
            <button
              type="button"
              onClick={() => setStateTab('orders')}
              className={`arcline-tab text-xs py-1 text-center ${
                stateTab === 'orders' ? 'arcline-tab-active' : ''
              }`}
            >
              Orders ({selectedState.orders.length})
            </button>
          </div>

          {stateTab === 'cities' ? (
            <div className={`divide-y divide-[#F3F4F6] overflow-y-auto pr-1 ${subListMaxHeight}`}>
              {selectedState.cities.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#5C6B8A]">
                  No orders matched in {selectedState.stateName} for the active filters.
                </div>
              ) : (
                selectedState.cities.map((city) => {
                  const color = getHeatColor(city.heatRatio);
                  return (
                    <div
                      key={city.cityKey}
                      className="py-2.5 flex items-center justify-between gap-2 group"
                      onMouseEnter={() => onHoverCity(city.cityKey)}
                      onMouseLeave={() => onHoverCity(null)}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectCity(city.cityKey)}
                        className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                            style={{ backgroundColor: color.fill }}
                          />
                          <span className="text-xs font-semibold text-[#14204A] group-hover:text-[#C8102E] truncate">
                            {city.cityName}
                          </span>
                          <span className="font-mono text-[10px] text-[#5C6B8A] shrink-0">
                            {city.cityCode}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#14204A] shrink-0">
                          {formatMetricShort(metric, city.metricValue, currency)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCompareWithCity(city.cityKey)}
                        title={`Compare ${city.cityName}`}
                        className="p-1 text-[#8A96B3] hover:text-[#14204A] cursor-pointer shrink-0"
                      >
                        <GitCompareArrows className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className={`divide-y divide-[#F3F4F6] overflow-y-auto pr-1 ${subListMaxHeight}`}>
              {selectedState.orders.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#5C6B8A]">
                  No orders in {selectedState.stateName} match the active filters.
                </div>
              ) : (
                selectedState.orders.map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => onOpenOrder?.(order.id)}
                    disabled={!onOpenOrder}
                    className="w-full py-2 text-left hover:bg-[#F8FAFD] transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                        <span className="font-semibold text-[#14204A] group-hover:text-[#C8102E]">
                          {order.globalOrderNumber}
                        </span>
                        <span className="text-[#94A3B8]">·</span>
                        <span className={`font-sans font-medium ${getStatusTextClass(order.status)}`}>
                          {order.status}
                        </span>
                      </div>
                      <div className="text-xs text-[#2D3B63] truncate mt-0.5">
                        {order.partyName}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#14204A] shrink-0">
                      {formatMoney(order.totalAmount, currency)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-[#D8E0EE] bg-[#F8FAFD] flex items-center justify-between gap-2 text-[11px] text-[#5C6B8A]">
          <span>Click any city to zoom deeper</span>
          {onOpenNewOrder && (
            <button
              type="button"
              onClick={onOpenNewOrder}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#C8102E] hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Order
            </button>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // MODE A: Default Ranked Active City Hotspots
  // ---------------------------------------------------------------------------
  return (
    <div className="flex-1 flex flex-col justify-between bg-white">
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#ECEEF2] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {metric === 'orders' ? (
            <Flame className="w-4 h-4 text-[#EF4444] shrink-0" />
          ) : (
            <Layers className="w-4 h-4 text-[#14204A] shrink-0" />
          )}
          <h3 className="text-xs font-semibold text-[#14204A] truncate">
            Top Cities · {getMetricLabel(metric)}
          </h3>
        </div>
        <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A] shrink-0">
          {metric === 'pending'
            ? `${totalFilteredPendingUnits.toLocaleString('en-IN')} pend`
            : `${totalFilteredOrders} matched`}
        </span>
      </div>

      <div className={`flex-1 overflow-y-auto divide-y divide-[#F3F4F6] ${listMaxHeight}`}>
        {visibleBeltCities.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5C6B8A]">
            No cities matched the active filters.
          </div>
        ) : (
          visibleBeltCities.map((city, idx) => {
            const color = getHeatColor(city.heatRatio);
            const widthPct =
              maxBeltMetric > 0
                ? Math.max(10, Math.round((city.metricValue / maxBeltMetric) * 100))
                : 0;
            const isHovered = hoveredCityKey === city.cityKey;

            const secondaryLabel =
              metric === 'value'
                ? `${city.orderCount} ${city.orderCount === 1 ? 'ord' : 'ords'} · ${city.totalPendingQty.toLocaleString('en-IN')} pend`
                : metric === 'pending'
                ? `${city.orderCount} ${city.orderCount === 1 ? 'ord' : 'ords'} · ${formatCompactCurrency(city.totalValue, currency)}`
                : formatCompactCurrency(city.totalValue, currency);

            return (
              <div
                key={city.cityKey}
                className={`group flex items-stretch transition-colors ${
                  isHovered ? 'bg-[#F4F7FC]' : 'hover:bg-[#F8FAFD]'
                }`}
                onMouseEnter={() => onHoverCity(city.cityKey)}
                onMouseLeave={() => onHoverCity(null)}
              >
                <button
                  type="button"
                  onClick={() => onSelectCity(city.cityKey)}
                  className="flex-1 min-w-0 px-4 sm:pl-5 sm:pr-2 py-3 text-left cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono tabular-nums text-[11px] text-[#8A96B3] w-4 shrink-0">
                        {idx + 1}.
                      </span>
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: color.fill }}
                      />
                      <span className="text-xs font-semibold text-[#14204A] truncate">
                        {city.cityName}
                      </span>
                      <span className="font-mono text-[10px] text-[#5C6B8A] shrink-0">
                        {city.cityCode} · {city.stateId}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#14204A] shrink-0">
                      {formatMetricFull(metric, city.metricValue, currency)}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 pl-6">
                    <div className="flex-1 h-1.5 bg-[#F1F3F5] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: color.fill,
                        }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-[#5C6B8A] shrink-0">
                      {secondaryLabel}
                    </span>
                  </div>
                </button>

                {/* Subtle inline Compare Pin button */}
                <button
                  type="button"
                  onClick={() => onStartCompareWithCity(city.cityKey)}
                  title={`Compare ${city.cityName} side by side`}
                  aria-label={`Compare ${city.cityName}`}
                  className="px-2.5 flex items-center justify-center text-[#94A3B8] hover:text-[#14204A] hover:bg-[#EDF1F8] transition-colors cursor-pointer shrink-0"
                >
                  <GitCompareArrows className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}

        {/* Quiet Outside-Belt / Unmapped Cities Section */}
        {outsideBeltCities.length > 0 && regionFilter === 'ALL' && (
          <div className="px-4 sm:px-5 py-3 bg-[#F8FAFD] space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#5C6B8A]">
              Outside East / NE Belt (
              {outsideBeltCities.reduce((s, c) => s + c.orderCount, 0)})
            </div>
            <div className="space-y-1">
              {outsideBeltCities.map((city) => (
                <button
                  key={city.cityKey}
                  type="button"
                  onClick={() => onSelectCity(city.cityKey)}
                  className="w-full py-1 flex items-center justify-between gap-2 text-xs text-[#2D3B63] hover:text-[#14204A] transition-colors cursor-pointer"
                >
                  <span className="truncate">
                    {city.cityName}
                    {city.cityCode ? ` (${city.cityCode})` : ''}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] font-medium shrink-0">
                    {formatMetricShort(metric, city.metricValue, currency)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="px-4 sm:px-5 py-2.5 border-t border-[#ECEEF2] bg-[#F8FAFD] text-[11px] text-[#5C6B8A] flex items-center justify-between gap-2">
        <span className="truncate">
          Click any state or city pin to zoom &amp; inspect
        </span>
        {allCitiesList.length >= 2 && (
          <button
            type="button"
            onClick={() => onStartCompareWithCity(allCitiesList[0].cityKey)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14204A] hover:text-[#C8102E] whitespace-nowrap cursor-pointer shrink-0"
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            Compare
          </button>
        )}
      </div>
    </div>
  );
};
