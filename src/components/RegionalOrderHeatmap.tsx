import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronRight,
  Crosshair,
  GitCompareArrows,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Route,
  Search,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  formatMoney,
  ManufacturingUnitConfig,
  OrderStatus,
  Party,
  SalesOrder,
} from '../types';
import {
  BELT_STATE_FEATURES,
  BeltCityPoint,
  BeltRegionGroup,
  buildDispatchFlowArcPath,
  clampCameraBox,
  DEFAULT_MAP_CAMERA,
  DISPATCH_ORIGIN_HUB_KEYS,
  getBeltCityByKey,
  getCityCameraBox,
  getHeatColor,
  getRegionCameraBox,
  getStateCameraBox,
  isActiveInProgressOrder,
  MAP_ASPECT_RATIO,
  MAP_VIEWBOX,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  polygonToSvgPath,
  projectLatLon,
  REGION_GROUP_TABS,
  resolveDefaultOriginHubKey,
  resolveOrderCityInfo,
  SvgCameraBox,
} from '../utils/eastIndiaGeo';
import { getPartyDisplayName } from '../utils/partyDisplay';
import {
  AggregatedCityBucket,
  AggregatedStateBucket,
  CityOrderFilterSelection,
  CityPartyBreakdown,
  formatCompactCurrency,
  formatMetricFull,
  formatMetricShort,
  getMetricLabel,
  MapDateRangeKey,
  MapMetricKey,
  MapStatusFilter,
  RegionalMapInspector,
} from './RegionalMapInspector';

export type { CityOrderFilterSelection };

interface RegionalOrderHeatmapProps {
  orders: SalesOrder[];
  parties: Party[];
  currency: CurrencyCode;
  manufacturingUnits?: ManufacturingUnitConfig[];
  onFilterCityOrders: (selection: CityOrderFilterSelection) => void;
  onOpenOrder?: (orderId: string) => void;
  onOpenPartyProfile?: (ref: { partyId?: string; partyName?: string }) => void;
  onOpenNewOrder?: () => void;
}

const METRIC_OPTIONS: ReadonlyArray<{ id: MapMetricKey; label: string }> = [
  { id: 'orders', label: 'Orders' },
  { id: 'value', label: 'Order Value' },
  { id: 'pending', label: 'Pending Qty' },
];

const STATUS_FILTER_OPTIONS: ReadonlyArray<{ id: MapStatusFilter; label: string }> = [
  { id: 'ACTIVE', label: 'Active Pipeline' },
  { id: 'ALL', label: 'All Statuses' },
  { id: 'Draft', label: 'Draft Only' },
  { id: 'Open', label: 'Open Only' },
  { id: 'Partially Shipped', label: 'Partially Shipped' },
  { id: 'Ready to Close', label: 'Ready to Close' },
  { id: 'Closed', label: 'Closed Only' },
];

const DATE_RANGE_OPTIONS: ReadonlyArray<{ id: MapDateRangeKey; label: string }> = [
  { id: 'ALL', label: 'All Time' },
  { id: '7D', label: 'Last 7 Days' },
  { id: '30D', label: 'Last 30 Days' },
  { id: '90D', label: 'Last 90 Days' },
  { id: 'FY', label: 'This FY' },
];

function createEmptyStatusCounts(): Record<OrderStatus, number> {
  return {
    Draft: 0,
    Open: 0,
    'Partially Shipped': 0,
    'Ready to Close': 0,
    Closed: 0,
    Cancelled: 0,
  };
}

function parseOrderTimestamp(orderDate?: string): number | null {
  if (!orderDate) return null;
  const parsed = Date.parse(orderDate);
  if (Number.isFinite(parsed)) return parsed;
  const m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(orderDate.trim());
  if (m) {
    const dt = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return Number.isFinite(dt.getTime()) ? dt.getTime() : null;
  }
  return null;
}

function matchesDateRange(orderDate: string | undefined, range: MapDateRangeKey): boolean {
  if (range === 'ALL') return true;
  const ts = parseOrderTimestamp(orderDate);
  if (ts === null) return false;

  const now = new Date();
  if (range === 'FY') {
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const fyStart = new Date(fyStartYear, 3, 1).getTime();
    return ts >= fyStart;
  }

  const days = range === '7D' ? 7 : range === '30D' ? 30 : 90;
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  return ts >= cutoff;
}

export const RegionalOrderHeatmap: React.FC<RegionalOrderHeatmapProps> = ({
  orders,
  parties,
  currency,
  manufacturingUnits,
  onFilterCityOrders,
  onOpenOrder,
  onOpenPartyProfile,
  onOpenNewOrder,
}) => {
  // Analytical & filter controls
  const [regionFilter, setRegionFilter] = useState<BeltRegionGroup>('ALL');
  const [metric, setMetric] = useState<MapMetricKey>('orders');
  const [statusFilter, setStatusFilter] = useState<MapStatusFilter>('ACTIVE');
  const [dateRange, setDateRange] = useState<MapDateRangeKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  // Dispatch flow arcs & origin hub
  const [showFlowArcs, setShowFlowArcs] = useState(true);
  const [originHubKey, setOriginHubKey] = useState<string>(() =>
    resolveDefaultOriginHubKey(manufacturingUnits)
  );

  // Drill-down selection & hover
  const [selectedCityKey, setSelectedCityKey] = useState<string | null>(null);
  const [selectedStateId, setSelectedStateId] = useState<string | null>(null);
  const [hoveredCityKey, setHoveredCityKey] = useState<string | null>(null);
  const [hoveredStateId, setHoveredStateId] = useState<string | null>(null);

  // Compare & Fullscreen modes
  const [compareMode, setCompareMode] = useState(false);
  const [compareCityKeyA, setCompareCityKeyA] = useState<string | null>(null);
  const [compareCityKeyB, setCompareCityKeyB] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Camera state (SVG viewBox pan/zoom + smooth rAF animation)
  const [camera, setCamera] = useState<SvgCameraBox>(DEFAULT_MAP_CAMERA);
  const cameraRef = useRef<SvgCameraBox>(DEFAULT_MAP_CAMERA);
  const animFrameRef = useRef<number | null>(null);
  const mapStageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  // Drag-to-pan tracking
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startCamera: SvgCameraBox;
    didMove: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const zoomLevel = MAP_VIEWBOX.width / camera.width;
  const invScale = 1 / Math.pow(Math.max(1, zoomLevel), 0.72);

  // Keep cameraRef synced
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  // Cancel any running animation on unmount
  useEffect(() => {
    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, []);

  // Lock body scroll when fullscreen is open
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  // Close search dropdown on outside click
  useEffect(() => {
    if (!searchOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [searchOpen]);

  const cancelCameraAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  const animateCameraTo = useCallback(
    (rawTarget: SvgCameraBox, durationMs = 340) => {
      const target = clampCameraBox(rawTarget);
      cancelCameraAnimation();

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReduced || durationMs <= 0) {
        cameraRef.current = target;
        setCamera(target);
        return;
      }

      const start = { ...cameraRef.current };
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        // Smooth cubic ease-out
        const eased = 1 - Math.pow(1 - progress, 3);

        const next: SvgCameraBox = {
          x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased,
          width: start.width + (target.width - start.width) * eased,
          height: start.height + (target.height - start.height) * eased,
        };
        cameraRef.current = next;
        setCamera(next);

        if (progress < 1) {
          animFrameRef.current = requestAnimationFrame(tick);
        } else {
          animFrameRef.current = null;
        }
      };

      animFrameRef.current = requestAnimationFrame(tick);
    },
    [cancelCameraAnimation]
  );

  const zoomByFactor = useCallback(
    (factor: number, anchorSvg?: { x: number; y: number }, animate = true) => {
      const cur = cameraRef.current;
      const nextWidth = Math.max(
        MAP_VIEWBOX.width / MAX_MAP_ZOOM,
        Math.min(MAP_VIEWBOX.width / MIN_MAP_ZOOM, cur.width / factor)
      );
      const nextHeight = nextWidth / MAP_ASPECT_RATIO;

      const ax = anchorSvg ? anchorSvg.x : cur.x + cur.width / 2;
      const ay = anchorSvg ? anchorSvg.y : cur.y + cur.height / 2;
      const ratioX = (ax - cur.x) / cur.width;
      const ratioY = (ay - cur.y) / cur.height;

      const nextBox = clampCameraBox({
        x: ax - ratioX * nextWidth,
        y: ay - ratioY * nextHeight,
        width: nextWidth,
        height: nextHeight,
      });

      if (animate) {
        animateCameraTo(nextBox, 220);
      } else {
        cancelCameraAnimation();
        cameraRef.current = nextBox;
        setCamera(nextBox);
      }
    },
    [animateCameraTo, cancelCameraAnimation]
  );

  // Convert client screen coordinates to current SVG viewBox coordinates
  const clientToSvgPoint = useCallback((clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const cur = cameraRef.current;
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    return {
      x: cur.x + relX * cur.width,
      y: cur.y + relY * cur.height,
    };
  }, []);

  // Non-passive mouse wheel zoom over map stage
  useEffect(() => {
    const stageEl = mapStageRef.current;
    if (!stageEl) return;

    const handleWheel = (e: WheelEvent) => {
      const curZoom = MAP_VIEWBOX.width / cameraRef.current.width;
      const zoomingOut = e.deltaY > 0;
      // Allow natural vertical page scroll when already zoomed all the way out and scrolling down
      if (!isFullscreen && zoomingOut && curZoom <= 1.02) {
        return;
      }
      e.preventDefault();
      const anchor = clientToSvgPoint(e.clientX, e.clientY) || undefined;
      const factor = zoomingOut ? 0.86 : 1.16;
      zoomByFactor(factor, anchor, false);
    };

    stageEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', handleWheel);
  }, [clientToSvgPoint, isFullscreen, zoomByFactor]);

  // Escape & zoom keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (isFullscreen) {
          setIsFullscreen(false);
          return;
        }
        if (compareMode) {
          setCompareMode(false);
          return;
        }
        if (selectedCityKey) {
          setSelectedCityKey(null);
          if (selectedStateId) {
            animateCameraTo(getStateCameraBox(selectedStateId));
          } else {
            animateCameraTo(getRegionCameraBox(regionFilter));
          }
          return;
        }
        if (selectedStateId) {
          setSelectedStateId(null);
          animateCameraTo(getRegionCameraBox(regionFilter));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    animateCameraTo,
    compareMode,
    isFullscreen,
    regionFilter,
    searchOpen,
    selectedCityKey,
    selectedStateId,
  ]);

  // Pre-project all 12 state polygons & labels once
  const projectedStates = useMemo(
    () =>
      BELT_STATE_FEATURES.map((st) => ({
        ...st,
        path: polygonToSvgPath(st.coordinates),
        labelPos: projectLatLon(st.labelCoord[0], st.labelCoord[1]),
      })),
    []
  );

  // Origin hub point & selector options
  const originHubOptions = useMemo(() => {
    return DISPATCH_ORIGIN_HUB_KEYS.map((key) => getBeltCityByKey(key)).filter(
      (c): c is BeltCityPoint => Boolean(c)
    );
  }, []);

  const originHub = useMemo(() => {
    return getBeltCityByKey(originHubKey) || getBeltCityByKey('gaya')!;
  }, [originHubKey]);

  const originHubPos = useMemo(
    () => projectLatLon(originHub.lon, originHub.lat),
    [originHub]
  );

  // Filter & aggregate orders by city and state according to active filters and metric
  const {
    beltCitiesActive,
    outsideBeltCities,
    stateBucketsById,
    maxBeltMetric,
    minBeltMetric,
    maxStateMetric,
    totalFilteredOrders,
    totalFilteredBeltOrders,
    totalFilteredPendingUnits,
    totalFilteredValue,
    totalFilteredMetric,
  } = useMemo(() => {
    const partyById = new Map<string, Party>();
    for (const p of parties) {
      partyById.set(p.id, p);
    }

    const normalizedSearch = searchQuery.trim().toLowerCase();

    const filteredOrders = orders.filter((order) => {
      if (order.status === 'Cancelled') return false;
      if (statusFilter === 'ACTIVE') {
        if (!isActiveInProgressOrder(order)) return false;
      } else if (statusFilter !== 'ALL') {
        if (order.status !== statusFilter) return false;
      }
      if (!matchesDateRange(order.orderDate, dateRange)) return false;
      return true;
    });

    interface RawCityBucket {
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
      statusCounts: Record<OrderStatus, number>;
      orders: SalesOrder[];
      partyMap: Map<string, CityPartyBreakdown>;
    }

    const beltRaw = new Map<string, RawCityBucket>();
    const outsideRaw = new Map<string, RawCityBucket>();

    for (const order of filteredOrders) {
      const party = order.partyId ? partyById.get(order.partyId) : undefined;
      const cityInfo = resolveOrderCityInfo(order, partyById);
      const beltCity: BeltCityPoint | null = cityInfo.beltCity;

      // Apply live search filter across city name, city code, state name, and party name
      if (normalizedSearch) {
        const partyDisplay = party ? getPartyDisplayName(party) : order.partyName || '';
        const haystack = [
          cityInfo.cityLabel,
          cityInfo.cityCode,
          beltCity?.stateName || '',
          beltCity?.stateId || '',
          partyDisplay,
          order.partyName || '',
          order.globalOrderNumber || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) continue;
      }

      const orderedQty = Math.max(0, Number(order.totalOrderedQty) || 0);
      const dispatchedQty = Math.max(0, Number(order.totalDispatchedQty) || 0);
      const pendingQty = Math.max(0, orderedQty - dispatchedQty);
      const orderAmount = Number(order.totalAmount) || 0;

      const targetMap = beltCity ? beltRaw : outsideRaw;
      let bucket = targetMap.get(cityInfo.cityKey);
      if (!bucket) {
        const projected = beltCity ? projectLatLon(beltCity.lon, beltCity.lat) : null;
        bucket = {
          cityKey: cityInfo.cityKey,
          cityName: cityInfo.cityLabel,
          cityCode: cityInfo.cityCode,
          stateId: beltCity ? beltCity.stateId : 'OUTSIDE',
          stateName: beltCity ? beltCity.stateName : 'Outside East & NE Belt',
          regionGroup: beltCity ? beltCity.regionGroup : 'OUTSIDE',
          isInBelt: Boolean(beltCity),
          svgX: projected ? projected.x : null,
          svgY: projected ? projected.y : null,
          orderCount: 0,
          totalValue: 0,
          totalPendingQty: 0,
          totalOrderedQty: 0,
          totalDispatchedQty: 0,
          statusCounts: createEmptyStatusCounts(),
          orders: [],
          partyMap: new Map(),
        };
        targetMap.set(cityInfo.cityKey, bucket);
      }

      bucket.orderCount += 1;
      bucket.totalValue += orderAmount;
      bucket.totalPendingQty += pendingQty;
      bucket.totalOrderedQty += orderedQty;
      bucket.totalDispatchedQty += dispatchedQty;
      bucket.statusCounts[order.status] = (bucket.statusCounts[order.status] || 0) + 1;
      bucket.orders.push(order);

      const partyKey = party?.id || order.partyId || order.partyName || 'unknown';
      const partyDisplayName = party
        ? getPartyDisplayName(party)
        : order.partyName || 'Unknown Party';
      const existingParty = bucket.partyMap.get(partyKey);
      if (existingParty) {
        existingParty.orderCount += 1;
        existingParty.activeValue += orderAmount;
        existingParty.pendingQty += pendingQty;
      } else {
        bucket.partyMap.set(partyKey, {
          partyId: party?.id || order.partyId || '',
          partyDisplayName,
          orderCount: 1,
          activeValue: orderAmount,
          pendingQty,
        });
      }
    }

    const extractMetricValue = (b: {
      orderCount: number;
      totalValue: number;
      totalPendingQty: number;
    }): number => {
      if (metric === 'value') return b.totalValue;
      if (metric === 'pending') return b.totalPendingQty;
      return b.orderCount;
    };

    let maxMetric = 0;
    let minMetric = Infinity;
    for (const b of beltRaw.values()) {
      const mVal = extractMetricValue(b);
      if (mVal > maxMetric) maxMetric = mVal;
      if (mVal < minMetric) minMetric = mVal;
    }
    if (!Number.isFinite(minMetric)) minMetric = 0;

    const finalizeCities = (rawMap: Map<string, RawCityBucket>): AggregatedCityBucket[] =>
      Array.from(rawMap.values())
        .map((b) => {
          const mVal = extractMetricValue(b);
          const ratio =
            maxMetric <= 0
              ? 0
              : maxMetric === minMetric
              ? mVal > 0
                ? 0.65
                : 0
              : (mVal - minMetric) / (maxMetric - minMetric);

          const partiesSorted = Array.from(b.partyMap.values()).sort(
            (x, y) => y.activeValue - x.activeValue || y.orderCount - x.orderCount
          );

          const ordersSorted = [...b.orders].sort((a, bOrd) => {
            const ta = parseOrderTimestamp(a.orderDate) ?? 0;
            const tb = parseOrderTimestamp(bOrd.orderDate) ?? 0;
            return tb - ta || (bOrd.totalAmount || 0) - (a.totalAmount || 0);
          });

          const fulfillmentPct =
            b.totalOrderedQty > 0
              ? Math.min(100, Math.round((b.totalDispatchedQty / b.totalOrderedQty) * 100))
              : 0;

          return {
            cityKey: b.cityKey,
            cityName: b.cityName,
            cityCode: b.cityCode,
            stateId: b.stateId,
            stateName: b.stateName,
            regionGroup: b.regionGroup,
            isInBelt: b.isInBelt,
            svgX: b.svgX,
            svgY: b.svgY,
            orderCount: b.orderCount,
            totalValue: b.totalValue,
            totalPendingQty: b.totalPendingQty,
            totalOrderedQty: b.totalOrderedQty,
            totalDispatchedQty: b.totalDispatchedQty,
            fulfillmentPct,
            statusCounts: b.statusCounts,
            orders: ordersSorted,
            parties: partiesSorted,
            metricValue: mVal,
            heatRatio: ratio,
          };
        })
        .sort(
          (a, b) =>
            b.metricValue - a.metricValue ||
            b.orderCount - a.orderCount ||
            b.totalValue - a.totalValue
        );

    const beltFinal = finalizeCities(beltRaw);
    const outsideFinal = finalizeCities(outsideRaw);

    // Aggregate State Buckets across all 12 belt states
    const stateMap = new Map<string, AggregatedStateBucket>();
    for (const st of BELT_STATE_FEATURES) {
      const citiesInState = beltFinal.filter((c) => c.stateId === st.id);
      const statusCounts = createEmptyStatusCounts();
      let orderCount = 0;
      let totalValue = 0;
      let totalPendingQty = 0;
      let totalOrderedQty = 0;
      let totalDispatchedQty = 0;
      const stateOrders: SalesOrder[] = [];
      const partyIds = new Set<string>();

      for (const c of citiesInState) {
        orderCount += c.orderCount;
        totalValue += c.totalValue;
        totalPendingQty += c.totalPendingQty;
        totalOrderedQty += c.totalOrderedQty;
        totalDispatchedQty += c.totalDispatchedQty;
        stateOrders.push(...c.orders);
        for (const p of c.parties) {
          partyIds.add(p.partyId || p.partyDisplayName);
        }
        for (const k of Object.keys(c.statusCounts) as OrderStatus[]) {
          statusCounts[k] = (statusCounts[k] || 0) + (c.statusCounts[k] || 0);
        }
      }

      stateOrders.sort((a, bOrd) => {
        const ta = parseOrderTimestamp(a.orderDate) ?? 0;
        const tb = parseOrderTimestamp(bOrd.orderDate) ?? 0;
        return tb - ta || (bOrd.totalAmount || 0) - (a.totalAmount || 0);
      });

      const mVal = extractMetricValue({ orderCount, totalValue, totalPendingQty });
      const fulfillmentPct =
        totalOrderedQty > 0
          ? Math.min(100, Math.round((totalDispatchedQty / totalOrderedQty) * 100))
          : 0;

      stateMap.set(st.id, {
        stateId: st.id,
        stateName: st.name,
        regionGroup: st.regionGroup,
        orderCount,
        totalValue,
        totalPendingQty,
        totalOrderedQty,
        totalDispatchedQty,
        fulfillmentPct,
        statusCounts,
        cities: citiesInState,
        orders: stateOrders,
        partiesCount: partyIds.size,
        metricValue: mVal,
        heatRatio: 0,
      });
    }

    let maxStMetric = 0;
    stateMap.forEach((sb) => {
      if (sb.metricValue > maxStMetric) maxStMetric = sb.metricValue;
    });
    stateMap.forEach((sb) => {
      sb.heatRatio = maxStMetric > 0 ? sb.metricValue / maxStMetric : 0;
    });

    const allCitiesCombined = [...beltFinal, ...outsideFinal];
    const totalOrd = allCitiesCombined.reduce((s, c) => s + c.orderCount, 0);
    const totalVal = allCitiesCombined.reduce((s, c) => s + c.totalValue, 0);
    const totalPend = allCitiesCombined.reduce((s, c) => s + c.totalPendingQty, 0);
    const totalMet = allCitiesCombined.reduce((s, c) => s + c.metricValue, 0);

    return {
      beltCitiesActive: beltFinal,
      outsideBeltCities: outsideFinal,
      stateBucketsById: stateMap,
      maxBeltMetric: maxMetric,
      minBeltMetric: minMetric,
      maxStateMetric: maxStMetric,
      totalFilteredOrders: totalOrd,
      totalFilteredBeltOrders: beltFinal.reduce((s, c) => s + c.orderCount, 0),
      totalFilteredPendingUnits: totalPend,
      totalFilteredValue: totalVal,
      totalFilteredMetric: totalMet,
    };
  }, [orders, parties, statusFilter, dateRange, searchQuery, metric]);

  const visibleBeltCities = useMemo(() => {
    if (regionFilter === 'ALL') return beltCitiesActive;
    return beltCitiesActive.filter((c) => c.regionGroup === regionFilter);
  }, [beltCitiesActive, regionFilter]);

  const hotspotsAscending = useMemo(
    () => [...visibleBeltCities].reverse(),
    [visibleBeltCities]
  );

  // Show crisp labels for top 6 cities at 1x zoom, expanding cleanly as user zooms in
  const labeledCityKeys = useMemo(() => {
    const labelCap = zoomLevel >= 2.3 ? 32 : zoomLevel >= 1.55 ? 16 : 6;
    return new Set(visibleBeltCities.slice(0, labelCap).map((c) => c.cityKey));
  }, [visibleBeltCities, zoomLevel]);

  const allCitiesList = useMemo(
    () => [...beltCitiesActive, ...outsideBeltCities],
    [beltCitiesActive, outsideBeltCities]
  );

  const allBucketsByKey = useMemo(() => {
    const map = new Map<string, AggregatedCityBucket>();
    for (const c of allCitiesList) map.set(c.cityKey, c);
    return map;
  }, [allCitiesList]);

  const selectedCity = selectedCityKey
    ? allBucketsByKey.get(selectedCityKey) || null
    : null;
  const selectedState = selectedStateId
    ? stateBucketsById.get(selectedStateId) || null
    : null;
  const hoveredCity = hoveredCityKey
    ? allBucketsByKey.get(hoveredCityKey) || null
    : null;
  const hoveredState =
    !hoveredCity && hoveredStateId
      ? stateBucketsById.get(hoveredStateId) || null
      : null;

  const compareCityA = compareCityKeyA
    ? allBucketsByKey.get(compareCityKeyA) || null
    : null;
  const compareCityB = compareCityKeyB
    ? allBucketsByKey.get(compareCityKeyB) || null
    : null;

  // Dispatch flow arcs computed from origin hub to visible buyer hubs
  const dispatchArcs = useMemo(() => {
    if (!showFlowArcs) return [];
    const maxArcMetric = Math.max(1, maxBeltMetric);
    return visibleBeltCities
      .filter(
        (c) =>
          c.svgX !== null &&
          c.svgY !== null &&
          c.cityKey !== originHub.key
      )
      .slice(0, 28)
      .map((city) => {
        const arc = buildDispatchFlowArcPath(originHubPos, {
          x: city.svgX!,
          y: city.svgY!,
        });
        const intensity = Math.max(0.18, city.metricValue / maxArcMetric);
        return {
          city,
          path: arc.path,
          intensity,
        };
      });
  }, [showFlowArcs, visibleBeltCities, maxBeltMetric, originHub.key, originHubPos]);

  // Instant search autocomplete suggestions (top 6 matching cities)
  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return visibleBeltCities.slice(0, 6);
    return allCitiesList.slice(0, 8);
  }, [searchQuery, visibleBeltCities, allCitiesList]);

  const hasActiveFilters =
    statusFilter !== 'ACTIVE' ||
    dateRange !== 'ALL' ||
    searchQuery.trim().length > 0 ||
    regionFilter !== 'ALL';

  // ---------------------------------------------------------------------------
  // Interactive Selection & Camera Handlers
  // ---------------------------------------------------------------------------
  const handleSelectCity = useCallback(
    (cityKey: string) => {
      const bucket = allBucketsByKey.get(cityKey);
      if (!bucket) return;

      // In compare mode, clicking a city assigns it to City A or B seamlessly
      if (compareMode) {
        if (compareCityKeyA === cityKey) {
          setCompareCityKeyA(null);
        } else if (compareCityKeyB === cityKey) {
          setCompareCityKeyB(null);
        } else if (!compareCityKeyA) {
          setCompareCityKeyA(cityKey);
        } else {
          setCompareCityKeyB(cityKey);
        }
        return;
      }

      if (selectedCityKey === cityKey) {
        setSelectedCityKey(null);
        if (selectedStateId) {
          animateCameraTo(getStateCameraBox(selectedStateId));
        } else {
          animateCameraTo(getRegionCameraBox(regionFilter));
        }
        return;
      }

      setSelectedCityKey(cityKey);
      if (bucket.isInBelt) {
        setSelectedStateId(bucket.stateId);
      }
      if (bucket.svgX !== null && bucket.svgY !== null) {
        animateCameraTo(getCityCameraBox(bucket.svgX, bucket.svgY, 2.75));
      }
    },
    [
      allBucketsByKey,
      animateCameraTo,
      compareCityKeyA,
      compareCityKeyB,
      compareMode,
      regionFilter,
      selectedCityKey,
      selectedStateId,
    ]
  );

  const handleSelectState = useCallback(
    (stateId: string) => {
      if (compareMode) return;
      setSelectedCityKey(null);
      if (selectedStateId === stateId) {
        setSelectedStateId(null);
        animateCameraTo(getRegionCameraBox(regionFilter));
        return;
      }
      setSelectedStateId(stateId);
      animateCameraTo(getStateCameraBox(stateId));
    },
    [animateCameraTo, compareMode, regionFilter, selectedStateId]
  );

  const handleRegionChange = useCallback(
    (tabId: BeltRegionGroup) => {
      setRegionFilter(tabId);
      setSelectedCityKey(null);
      setSelectedStateId(null);
      animateCameraTo(getRegionCameraBox(tabId));
    },
    [animateCameraTo]
  );

  const handleClearSelection = useCallback(() => {
    setSelectedCityKey(null);
    setSelectedStateId(null);
    animateCameraTo(getRegionCameraBox(regionFilter));
  }, [animateCameraTo, regionFilter]);

  const handleResetView = useCallback(() => {
    setSelectedCityKey(null);
    setSelectedStateId(null);
    setRegionFilter('ALL');
    animateCameraTo(DEFAULT_MAP_CAMERA);
  }, [animateCameraTo]);

  const handleFitActiveRegion = useCallback(() => {
    if (selectedCity && selectedCity.svgX !== null && selectedCity.svgY !== null) {
      animateCameraTo(getCityCameraBox(selectedCity.svgX, selectedCity.svgY, 2.75));
    } else if (selectedStateId) {
      animateCameraTo(getStateCameraBox(selectedStateId));
    } else {
      animateCameraTo(getRegionCameraBox(regionFilter));
    }
  }, [animateCameraTo, regionFilter, selectedCity, selectedStateId]);

  const handleClearAllFilters = useCallback(() => {
    setStatusFilter('ACTIVE');
    setDateRange('ALL');
    setSearchQuery('');
    setRegionFilter('ALL');
    setSelectedCityKey(null);
    setSelectedStateId(null);
    animateCameraTo(DEFAULT_MAP_CAMERA);
  }, [animateCameraTo]);

  const handleStartCompareWithCity = useCallback(
    (cityKey: string) => {
      setCompareMode(true);
      setCompareCityKeyA(cityKey);
      const fallbackSecond =
        allCitiesList.find((c) => c.cityKey !== cityKey)?.cityKey || null;
      setCompareCityKeyB((prev) =>
        prev && prev !== cityKey ? prev : fallbackSecond
      );
      setSelectedCityKey(null);
      setSelectedStateId(null);
      animateCameraTo(getRegionCameraBox(regionFilter));
    },
    [allCitiesList, animateCameraTo, regionFilter]
  );

  const handleToggleCompareToolbar = useCallback(() => {
    setCompareMode((prev) => {
      const next = !prev;
      if (next) {
        if (!compareCityKeyA && allCitiesList.length > 0) {
          setCompareCityKeyA(selectedCityKey || allCitiesList[0].cityKey);
        }
        if (!compareCityKeyB && allCitiesList.length > 1) {
          const firstKey = compareCityKeyA || selectedCityKey || allCitiesList[0].cityKey;
          const second = allCitiesList.find((c) => c.cityKey !== firstKey);
          if (second) setCompareCityKeyB(second.cityKey);
        }
        setSelectedCityKey(null);
        setSelectedStateId(null);
        animateCameraTo(getRegionCameraBox(regionFilter));
      }
      return next;
    });
  }, [
    allCitiesList,
    animateCameraTo,
    compareCityKeyA,
    compareCityKeyB,
    regionFilter,
    selectedCityKey,
  ]);

  // ---------------------------------------------------------------------------
  // Pointer Drag-to-Pan Handlers
  // ---------------------------------------------------------------------------
  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    cancelCameraAnimation();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCamera: { ...cameraRef.current },
      didMove: false,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dxScreen = e.clientX - drag.startClientX;
    const dyScreen = e.clientY - drag.startClientY;

    if (!drag.didMove && Math.hypot(dxScreen, dyScreen) < 5) {
      return;
    }

    if (!drag.didMove) {
      drag.didMove = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture failures
      }
    }

    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const svgDx = (dxScreen / rect.width) * drag.startCamera.width;
    const svgDy = (dyScreen / rect.height) * drag.startCamera.height;

    const nextCam = clampCameraBox({
      x: drag.startCamera.x - svgDx,
      y: drag.startCamera.y - svgDy,
      width: drag.startCamera.width,
      height: drag.startCamera.height,
    });
    cameraRef.current = nextCam;
    setCamera(nextCam);
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    if (drag.didMove) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 40);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    dragStateRef.current = null;
    setIsDragging(false);
  };

  const handleSvgDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;
    zoomByFactor(1.55, pt, true);
  };

  // Compute screen-percentage coordinates for floating tooltips relative to current camera viewBox
  const getTooltipPositionPct = (svgX: number, svgY: number) => {
    const xPct = ((svgX - camera.x) / camera.width) * 100;
    const yPct = ((svgY - camera.y) / camera.height) * 100;
    return {
      left: `${Math.min(82, Math.max(18, xPct))}%`,
      top: `${Math.min(88, Math.max(14, yPct - 3))}%`,
    };
  };

  // Active arc highlight predicate
  const hasFocusTarget = Boolean(
    hoveredCityKey ||
      selectedCityKey ||
      hoveredStateId ||
      selectedStateId ||
      (compareMode && (compareCityKeyA || compareCityKeyB))
  );

  const isArcHighlighted = (city: AggregatedCityBucket) => {
    if (!hasFocusTarget) return true;
    if (compareMode) {
      return city.cityKey === compareCityKeyA || city.cityKey === compareCityKeyB;
    }
    if (hoveredCityKey) return city.cityKey === hoveredCityKey;
    if (selectedCityKey) return city.cityKey === selectedCityKey;
    if (hoveredStateId) return city.stateId === hoveredStateId;
    if (selectedStateId) return city.stateId === selectedStateId;
    return false;
  };

  // ---------------------------------------------------------------------------
  // Render Core Map Section (shared between inline card and fullscreen portal)
  // ---------------------------------------------------------------------------
  const mapWorkspace = (
    <section
      aria-label="Interactive East and Northeast India Regional Sales Order Map"
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-white flex flex-col overflow-hidden'
          : 'arcline-surface overflow-hidden'
      }
    >
      {/* Row 1: Title, Breadcrumb Trail, Region Belt Tabs & Fullscreen Button */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-[#D8E0EE] flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white">
        <div className="min-w-0 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[15px] font-semibold text-[#14204A] tracking-[-0.015em]">
                East &amp; Northeast India Order Map
              </h2>
              {(selectedState || selectedCity) && (
                <nav
                  aria-label="Active map location"
                  className="flex items-center gap-1 text-xs text-[#5C6B8A]"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                  {selectedState && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCityKey(null);
                        animateCameraTo(getStateCameraBox(selectedState.stateId));
                      }}
                      className="font-medium hover:text-[#14204A] cursor-pointer"
                    >
                      {selectedState.stateName}
                    </button>
                  )}
                  {selectedCity && (
                    <>
                      {selectedState && (
                        <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                      )}
                      <span className="font-semibold text-[#C8102E]">
                        {selectedCity.cityName}
                      </span>
                    </>
                  )}
                </nav>
              )}
            </div>
            <p className="text-xs text-[#5C6B8A] mt-0.5 truncate">
              Scroll to zoom · Drag to pan · Click any state or city to drill down &amp; inspect orders
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            title={isFullscreen ? 'Exit fullscreen map (Esc)' : 'Expand map to fullscreen'}
            className="xl:hidden btn-secondary px-2.5 py-1.5 text-xs shrink-0"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto max-w-full">
          <div
            role="tablist"
            aria-label="Filter regional belt"
            className="arcline-segmented overflow-x-auto max-w-full"
          >
            {REGION_GROUP_TABS.map((tab) => {
              const active = regionFilter === tab.id;
              const tabCount =
                tab.id === 'ALL'
                  ? totalFilteredBeltOrders
                  : beltCitiesActive
                      .filter((c) => c.regionGroup === tab.id)
                      .reduce((s, c) => s + c.orderCount, 0);
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleRegionChange(tab.id)}
                  className={`arcline-tab ${active ? 'arcline-tab-active' : ''}`}
                >
                  {tab.label}
                  {tabCount > 0 && (
                    <span className="ml-1 font-mono tabular-nums text-[11px] opacity-65">
                      {tabCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            title={isFullscreen ? 'Exit fullscreen map (Esc)' : 'Expand map to fullscreen'}
            className="hidden xl:inline-flex btn-secondary px-3 py-2 text-xs shrink-0"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                Exit Fullscreen
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                Fullscreen
              </>
            )}
          </button>
        </div>
      </div>

      {/* Row 2: Interactive Controls Toolbar (Metric Switcher, Search, Status, Date, Flow Arcs, Compare) */}
      <div className="px-4 sm:px-6 py-2.5 border-b border-[#D8E0EE] bg-[#F8FAFD] flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Metric Switcher + Live Search */}
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div
            role="group"
            aria-label="Heatmap metric"
            className="arcline-segmented shrink-0"
          >
            {METRIC_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                className={`arcline-tab text-xs py-1 px-2.5 ${
                  metric === opt.id ? 'arcline-tab-active' : ''
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Live Search Box with Instant Jump Suggestions */}
          <div ref={searchBoxRef} className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#5C6B8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchSuggestions.length > 0) {
                  e.preventDefault();
                  const first = searchSuggestions[0];
                  handleSelectCity(first.cityKey);
                  setSearchOpen(false);
                }
              }}
              placeholder="Search city, state or party..."
              aria-label="Search map by city, state, or party"
              className="arcline-input w-full pl-8 pr-7 py-1.5 text-xs bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Clear map search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5C6B8A] hover:text-[#14204A] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-[#D8E0EE] rounded-xl shadow-lg overflow-hidden">
                {searchSuggestions.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-[#5C6B8A]">
                    No cities or parties matched "{searchQuery}"
                  </div>
                ) : (
                  <div className="divide-y divide-[#F1F4F9] max-h-56 overflow-y-auto">
                    {searchSuggestions.map((city) => (
                      <button
                        key={city.cityKey}
                        type="button"
                        onClick={() => {
                          handleSelectCity(city.cityKey);
                          setSearchOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-[#F4F7FC] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#14204A] truncate">
                            {city.cityName}
                            {city.cityCode ? ` (${city.cityCode})` : ''}
                          </div>
                          <div className="text-[11px] text-[#5C6B8A] truncate">
                            {city.stateName} · {city.parties.length}{' '}
                            {city.parties.length === 1 ? 'party' : 'parties'}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] font-semibold text-[#14204A] shrink-0">
                          {formatMetricShort(metric, city.metricValue, currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Status Filter, Date Filter, Flow Arcs Toggle, Origin Hub & Compare */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as MapStatusFilter)}
            aria-label="Filter map by order status"
            className="arcline-input px-2.5 py-1.5 text-xs font-medium bg-white cursor-pointer"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as MapDateRangeKey)}
            aria-label="Filter map by date range"
            className="arcline-input px-2.5 py-1.5 text-xs font-medium bg-white cursor-pointer"
          >
            {DATE_RANGE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowFlowArcs((prev) => !prev)}
            aria-pressed={showFlowArcs}
            title="Toggle animated dispatch flow arcs from mill hub to buyer hubs"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              showFlowArcs
                ? 'bg-[#14204A] text-white border-[#14204A]'
                : 'bg-white text-[#14204A] border-[#D5DDEC] hover:bg-[#F2F5FB]'
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            Flow Arcs
          </button>

          {showFlowArcs && (
            <select
              value={originHub.key}
              onChange={(e) => setOriginHubKey(e.target.value)}
              aria-label="Select mill dispatch origin hub"
              title="Mill dispatch origin hub for flow arcs"
              className="arcline-input px-2 py-1.5 text-xs font-mono bg-white cursor-pointer"
            >
              {originHubOptions.map((hub) => (
                <option key={hub.key} value={hub.key}>
                  From: {hub.name}, {hub.stateName}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleToggleCompareToolbar}
            aria-pressed={compareMode}
            title="Compare two cities side by side"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              compareMode
                ? 'bg-[#C8102E] text-white border-[#C8102E]'
                : 'bg-white text-[#14204A] border-[#D5DDEC] hover:bg-[#F2F5FB]'
            }`}
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            Compare
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="text-xs font-medium text-[#C8102E] hover:underline whitespace-nowrap cursor-pointer px-1"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Column Split: Interactive SVG Map Canvas (Left) + Contextual Inspector (Right) */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E0EE] ${
          isFullscreen ? 'flex-1 min-h-0' : ''
        }`}
      >
        {/* Left 7/8 Columns: Interactive Pan & Zoom East & Northeast India SVG Map */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col justify-between bg-[#F8F9FB] min-h-0">
          <div
            ref={mapStageRef}
            className={`relative p-2 sm:p-4 flex-1 flex items-center justify-center overflow-hidden ${
              isFullscreen ? 'min-h-[380px]' : 'min-h-[360px] sm:min-h-[450px]'
            }`}
          >
            <svg
              ref={svgRef}
              viewBox={`${camera.x} ${camera.y} ${camera.width} ${camera.height}`}
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              onDoubleClick={handleSvgDoubleClick}
              className={`w-full h-full select-none touch-none ${
                isFullscreen ? 'max-h-[calc(100vh-200px)]' : 'max-h-[490px]'
              } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
              role="img"
              aria-label="Interactive regional sales order map of East and Northeast India"
            >
              <defs>
                {/* Radial thermal heat gradients for each visible active city */}
                {hotspotsAscending.map((city) => {
                  const color = getHeatColor(city.heatRatio);
                  return (
                    <radialGradient
                      key={`heat-grad-${city.cityKey}`}
                      id={`heat-grad-${city.cityKey}`}
                      cx="50%"
                      cy="50%"
                      r="50%"
                    >
                      <stop offset="0%" stopColor={color.fill} stopOpacity="0.58" />
                      <stop offset="48%" stopColor={color.fill} stopOpacity="0.22" />
                      <stop offset="100%" stopColor={color.fill} stopOpacity="0" />
                    </radialGradient>
                  );
                })}
              </defs>

              {/* Subtle Cartographic Graticule Reference Lines */}
              <g
                stroke="#E5E7EB"
                strokeWidth={0.75 * invScale}
                strokeDasharray={`${3 * invScale} ${4 * invScale}`}
                opacity="0.7"
                pointerEvents="none"
              >
                {[20, 22, 24, 26, 28].map((lat) => {
                  const left = projectLatLon(MAP_VIEWBOX.minLon, lat);
                  const right = projectLatLon(MAP_VIEWBOX.maxLon, lat);
                  return (
                    <line
                      key={`lat-${lat}`}
                      x1={left.x}
                      y1={left.y}
                      x2={right.x}
                      y2={right.y}
                    />
                  );
                })}
                {[84, 88, 92, 96].map((lon) => {
                  const top = projectLatLon(lon, MAP_VIEWBOX.maxLat);
                  const bottom = projectLatLon(lon, MAP_VIEWBOX.minLat);
                  return (
                    <line
                      key={`lon-${lon}`}
                      x1={top.x}
                      y1={top.y}
                      x2={bottom.x}
                      y2={bottom.y}
                    />
                  );
                })}
              </g>

              {/* Clickable 12 State Polygons */}
              <g>
                {projectedStates.map((st) => {
                  const stateBucket = stateBucketsById.get(st.id);
                  const stateVal = stateBucket?.metricValue || 0;
                  const stateRatio = maxStateMetric > 0 ? stateVal / maxStateMetric : 0;
                  const dimmed =
                    regionFilter !== 'ALL' && st.regionGroup !== regionFilter;
                  const isStateSelected = selectedStateId === st.id;
                  const isStateHovered = hoveredStateId === st.id;

                  let fill = '#FFFFFF';
                  if (dimmed) {
                    fill = '#F3F4F6';
                  } else if (isStateSelected) {
                    fill = stateVal > 0 ? '#FEE2E2' : '#EEF2F8';
                  } else if (isStateHovered) {
                    fill = stateVal > 0 ? '#FFEDD5' : '#F1F5FB';
                  } else if (stateVal > 0) {
                    if (stateRatio >= 0.7) {
                      fill = '#FEF2F2';
                    } else if (stateRatio >= 0.35) {
                      fill = '#FFF7ED';
                    } else {
                      fill = '#FEFCE8';
                    }
                  }

                  const strokeColor = isStateSelected
                    ? '#14204A'
                    : isStateHovered
                    ? '#243673'
                    : dimmed
                    ? '#E2E5EC'
                    : '#CBD2DC';

                  return (
                    <path
                      key={st.id}
                      d={st.path}
                      fill={fill}
                      stroke={strokeColor}
                      strokeWidth={
                        (isStateSelected ? 2.1 : isStateHovered ? 1.6 : dimmed ? 0.9 : 1.2) *
                        invScale
                      }
                      strokeLinejoin="round"
                      opacity={dimmed ? 0.45 : 1}
                      role="button"
                      tabIndex={dimmed ? -1 : 0}
                      aria-label={`${st.name}: ${stateBucket?.orderCount || 0} orders. Click to zoom and inspect state.`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (suppressNextClickRef.current || dimmed) return;
                        handleSelectState(st.id);
                      }}
                      onMouseEnter={() => {
                        if (!dimmed) setHoveredStateId(st.id);
                      }}
                      onMouseLeave={() => {
                        setHoveredStateId((prev) => (prev === st.id ? null : prev));
                      }}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !dimmed) {
                          e.preventDefault();
                          handleSelectState(st.id);
                        }
                      }}
                      className={`transition-colors duration-150 focus:outline-none ${
                        dimmed ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    />
                  );
                })}
              </g>

              {/* State Name Labels */}
              <g pointerEvents="none">
                {projectedStates.map((st) => {
                  const dimmed =
                    regionFilter !== 'ALL' && st.regionGroup !== regionFilter;
                  const isStateSelected = selectedStateId === st.id;
                  const useFullName =
                    zoomLevel >= 1.7 ||
                    st.id === 'BR' ||
                    st.id === 'JH' ||
                    st.id === 'OD' ||
                    st.id === 'WB' ||
                    st.id === 'AS' ||
                    st.id === 'AR';
                  const displayLabel =
                    st.id === 'AR'
                      ? 'ARUNACHAL'
                      : useFullName
                      ? st.name.toUpperCase()
                      : st.shortCode;
                  return (
                    <text
                      key={`lbl-${st.id}`}
                      x={st.labelPos.x}
                      y={st.labelPos.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="font-mono font-medium select-none"
                      fontSize={(useFullName ? 9.5 : 8.5) * invScale}
                      letterSpacing="0.08em"
                      fill={
                        isStateSelected
                          ? '#14204A'
                          : dimmed
                          ? '#C4C9D4'
                          : '#94A3B8'
                      }
                      opacity={dimmed ? 0.55 : isStateSelected ? 0.95 : 0.85}
                    >
                      {displayLabel}
                    </text>
                  );
                })}
              </g>

              {/* Animated Dispatch Flow Arcs from Mill Origin Hub to Active Buyer Hubs */}
              {showFlowArcs && dispatchArcs.length > 0 && (
                <g pointerEvents="none">
                  {dispatchArcs.map(({ city, path, intensity }) => {
                    const highlighted = isArcHighlighted(city);
                    const isCompareA = compareMode && compareCityKeyA === city.cityKey;
                    const isCompareB = compareMode && compareCityKeyB === city.cityKey;
                    const baseWidth = (1.05 + intensity * 1.9) * invScale;
                    const activeColor = isCompareA
                      ? '#14204A'
                      : isCompareB
                      ? '#C8102E'
                      : hasFocusTarget && highlighted
                      ? '#C8102E'
                      : '#1B2A5E';

                    return (
                      <g
                        key={`arc-${city.cityKey}`}
                        opacity={highlighted ? (hasFocusTarget ? 0.95 : 0.65) : 0.12}
                        className="transition-opacity duration-200"
                      >
                        <path
                          d={path}
                          fill="none"
                          stroke={activeColor}
                          strokeOpacity={0.22}
                          strokeWidth={baseWidth}
                          strokeLinecap="round"
                        />
                        <path
                          d={path}
                          fill="none"
                          stroke={activeColor}
                          strokeOpacity={0.85}
                          strokeWidth={Math.max(1.0 * invScale, baseWidth * 0.72)}
                          strokeLinecap="round"
                          className="map-dispatch-arc-animated"
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Soft Thermal Glow Halos Beneath Active City Markers */}
              <g pointerEvents="none">
                {hotspotsAscending.map((city) => {
                  if (city.svgX === null || city.svgY === null) return null;
                  const haloRadius = (22 + city.heatRatio * 30) * invScale;
                  return (
                    <circle
                      key={`halo-${city.cityKey}`}
                      cx={city.svgX}
                      cy={city.svgY}
                      r={haloRadius}
                      fill={`url(#heat-grad-${city.cityKey})`}
                    />
                  );
                })}
              </g>

              {/* Mill Origin Hub Marker (when Flow Arcs active) */}
              {showFlowArcs && (
                <g
                  transform={`translate(${originHubPos.x}, ${originHubPos.y})`}
                  pointerEvents="none"
                >
                  <circle
                    r={13 * invScale}
                    fill="none"
                    stroke="#14204A"
                    strokeWidth={1.3 * invScale}
                    strokeDasharray={`${3 * invScale} ${2.5 * invScale}`}
                    opacity={0.7}
                  />
                  <rect
                    x={-4.5 * invScale}
                    y={-4.5 * invScale}
                    width={9 * invScale}
                    height={9 * invScale}
                    transform="rotate(45)"
                    fill="#14204A"
                    stroke="#FFFFFF"
                    strokeWidth={1.6 * invScale}
                  />
                  <text
                    y={-15 * invScale}
                    textAnchor="middle"
                    fontSize={8.5 * invScale}
                    fontWeight={700}
                    fill="#14204A"
                    stroke="#F8F9FB"
                    strokeWidth={2.8 * invScale}
                    paintOrder="stroke"
                    className="font-mono uppercase"
                  >
                    HUB · {originHub.name.toUpperCase()}
                  </text>
                </g>
              )}

              {/* Interactive Yellow-to-Red City Hotspots */}
              <g>
                {hotspotsAscending.map((city) => {
                  if (city.svgX === null || city.svgY === null) return null;
                  const color = getHeatColor(city.heatRatio);
                  const isSelected = selectedCityKey === city.cityKey;
                  const isHovered = hoveredCityKey === city.cityKey;
                  const isCompareA = compareMode && compareCityKeyA === city.cityKey;
                  const isCompareB = compareMode && compareCityKeyB === city.cityKey;
                  const baseRadius = (8.5 + city.heatRatio * 6.5) * invScale;
                  const markerRadius =
                    isHovered || isSelected || isCompareA || isCompareB
                      ? baseRadius + 1.4 * invScale
                      : baseRadius;
                  const showLabel =
                    isSelected ||
                    isHovered ||
                    isCompareA ||
                    isCompareB ||
                    labeledCityKeys.has(city.cityKey);
                  const badgeText = formatMetricShort(metric, city.metricValue, currency);

                  return (
                    <g
                      key={`city-${city.cityKey}`}
                      transform={`translate(${city.svgX}, ${city.svgY})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${city.cityName} (${city.cityCode}), ${city.stateName}: ${formatMetricFull(
                        metric,
                        city.metricValue,
                        currency
                      )}`}
                      aria-pressed={isSelected || isCompareA || isCompareB}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (suppressNextClickRef.current) return;
                        handleSelectCity(city.cityKey);
                      }}
                      onMouseEnter={() => setHoveredCityKey(city.cityKey)}
                      onMouseLeave={() =>
                        setHoveredCityKey((prev) =>
                          prev === city.cityKey ? null : prev
                        )
                      }
                      onFocus={() => setHoveredCityKey(city.cityKey)}
                      onBlur={() =>
                        setHoveredCityKey((prev) =>
                          prev === city.cityKey ? null : prev
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectCity(city.cityKey);
                        }
                      }}
                      className="cursor-pointer focus:outline-none"
                    >
                      {/* Outer Selection / Hover / Compare Ring */}
                      {(isSelected || isHovered || isCompareA || isCompareB) && (
                        <circle
                          r={markerRadius + 4.8 * invScale}
                          fill="none"
                          stroke={
                            isCompareB
                              ? '#C8102E'
                              : isSelected || isCompareA
                              ? '#14204A'
                              : color.stroke
                          }
                          strokeWidth={(isSelected || isCompareA || isCompareB ? 2.2 : 1.5) * invScale}
                          strokeDasharray={
                            isSelected || isCompareA || isCompareB
                              ? undefined
                              : `${3 * invScale} ${2 * invScale}`
                          }
                          opacity={0.95}
                        />
                      )}

                      {/* Main Heat Marker Circle */}
                      <circle
                        r={markerRadius}
                        fill={color.fill}
                        stroke="#FFFFFF"
                        strokeWidth={1.9 * invScale}
                        className="transition-all duration-150"
                      />

                      {/* Metric Value Inside Marker */}
                      <text
                        y={0.4 * invScale}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={color.textOnFill}
                        fontSize={
                          (badgeText.length >= 5
                            ? 6.6
                            : badgeText.length >= 4
                            ? 7.5
                            : 9.2) * invScale
                        }
                        fontWeight={700}
                        className="font-mono tabular-nums pointer-events-none"
                      >
                        {badgeText}
                      </text>

                      {/* A / B Tag Badge when pinned in Compare Mode */}
                      {(isCompareA || isCompareB) && (
                        <g
                          transform={`translate(${markerRadius * 0.78}, ${-markerRadius * 0.78})`}
                          pointerEvents="none"
                        >
                          <circle
                            r={5.8 * invScale}
                            fill={isCompareA ? '#14204A' : '#C8102E'}
                            stroke="#FFFFFF"
                            strokeWidth={1.2 * invScale}
                          />
                          <text
                            y={0.4 * invScale}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill="#FFFFFF"
                            fontSize={6.8 * invScale}
                            fontWeight={700}
                            className="font-mono"
                          >
                            {isCompareA ? 'A' : 'B'}
                          </text>
                        </g>
                      )}

                      {/* Crisp City Micro-Label */}
                      {showLabel && (
                        <text
                          y={markerRadius + 11 * invScale}
                          textAnchor="middle"
                          fontSize={9.8 * invScale}
                          fontWeight={isSelected || isHovered || isCompareA || isCompareB ? 700 : 600}
                          fill={
                            isCompareB
                              ? '#C8102E'
                              : isSelected || isCompareA
                              ? '#14204A'
                              : '#243673'
                          }
                          stroke="#F8F9FB"
                          strokeWidth={2.8 * invScale}
                          paintOrder="stroke"
                          className="font-sans pointer-events-none"
                        >
                          {city.cityName}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Floating Camera Zoom / Pan Control Rail (Bottom-Left) */}
            <div
              aria-label="Map zoom controls"
              className="absolute bottom-3 left-3 z-20 flex items-center gap-1 bg-white/95 backdrop-blur-xs border border-[#D8E0EE] rounded-xl p-1 shadow-sm"
            >
              <button
                type="button"
                onClick={() => zoomByFactor(1.4, undefined, true)}
                disabled={zoomLevel >= MAX_MAP_ZOOM - 0.05}
                title="Zoom in"
                aria-label="Zoom in"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#14204A] hover:bg-[#EDF1F8] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => zoomByFactor(1 / 1.4, undefined, true)}
                disabled={zoomLevel <= MIN_MAP_ZOOM + 0.02}
                title="Zoom out"
                aria-label="Zoom out"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#14204A] hover:bg-[#EDF1F8] disabled:opacity-35 cursor-pointer transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <div className="w-px h-4 bg-[#D8E0EE] mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={handleFitActiveRegion}
                title="Fit active region or selection"
                aria-label="Fit active region"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#14204A] hover:bg-[#EDF1F8] cursor-pointer transition-colors"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                title="Reset full belt view"
                aria-label="Reset map view"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#14204A] hover:bg-[#EDF1F8] cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 font-mono tabular-nums text-[11px] font-medium text-[#5C6B8A] select-none">
                {zoomLevel.toFixed(1)}x
              </span>
            </div>

            {/* Floating City Hover Tooltip */}
            {hoveredCity &&
              hoveredCity.svgX !== null &&
              hoveredCity.svgY !== null && (
                <div
                  style={getTooltipPositionPct(hoveredCity.svgX, hoveredCity.svgY)}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-full z-20 w-60 bg-[#14204A] text-white rounded-xl px-3.5 py-2.5 shadow-xl border border-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {hoveredCity.cityName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-300 shrink-0">
                      {hoveredCity.cityCode} · {hoveredCity.stateId}
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums border-t border-white/10 pt-1.5">
                    <div>
                      <div className="text-[10px] text-slate-400 font-sans">Orders</div>
                      <div className="font-semibold text-white">
                        {hoveredCity.orderCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 font-sans">Pending</div>
                      <div className="font-semibold text-white">
                        {hoveredCity.totalPendingQty.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400 font-sans">Value</div>
                      <div className="font-semibold text-white">
                        {formatCompactCurrency(hoveredCity.totalValue, currency)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 text-[10px] text-slate-300 flex items-center justify-between">
                    <span>Fulfillment: {hoveredCity.fulfillmentPct}%</span>
                    <span>
                      {compareMode ? 'Click to pin A/B' : 'Click to zoom & inspect'}
                    </span>
                  </div>
                </div>
              )}

            {/* Floating State Hover Tooltip (when hovering a state polygon directly) */}
            {hoveredState && !hoveredCity && !isDragging && (() => {
              const stFeat = projectedStates.find((s) => s.id === hoveredState.stateId);
              if (!stFeat) return null;
              return (
                <div
                  style={getTooltipPositionPct(stFeat.labelPos.x, stFeat.labelPos.y)}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-full z-20 w-52 bg-[#14204A]/95 text-white rounded-xl px-3 py-2 shadow-lg border border-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">
                      {hoveredState.stateName}
                    </span>
                    <span className="font-mono text-[10px] text-slate-300">
                      {hoveredState.stateId}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-200">
                    {hoveredState.orderCount} orders ·{' '}
                    {formatCompactCurrency(hoveredState.totalValue, currency)}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    {hoveredState.cities.length} active{' '}
                    {hoveredState.cities.length === 1 ? 'city' : 'cities'} · Click to drill down
                  </div>
                </div>
              );
            })()}

            {/* Empty Belt Overlay */}
            {visibleBeltCities.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
                <div className="pointer-events-auto bg-white/95 backdrop-blur-xs border border-[#D8E0EE] rounded-2xl px-6 py-5 text-center max-w-xs shadow-sm space-y-2">
                  <MapPin className="w-5 h-5 text-[#5C6B8A] mx-auto" />
                  <div className="text-sm font-semibold text-[#14204A]">
                    No matching belt orders
                  </div>
                  <p className="text-xs text-[#5C6B8A] leading-relaxed">
                    {hasActiveFilters
                      ? 'Try broadening your status, date range, or search filter to view regional hotspots.'
                      : outsideBeltCities.length > 0
                      ? `${outsideBeltCities.reduce((s, c) => s + c.orderCount, 0)} order(s) belong to cities outside East & Northeast India.`
                      : 'Sales orders across Bihar, Jharkhand, West Bengal, Odisha, and Northeast India will appear here.'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={handleClearAllFilters}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Reset Filters
                      </button>
                    )}
                    {onOpenNewOrder && totalFilteredOrders === 0 && !hasActiveFilters && (
                      <button
                        type="button"
                        onClick={onOpenNewOrder}
                        className="btn-primary px-3.5 py-2 text-[11px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        New Sales Order
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Dynamic Metric Heat Legend & Filtered Belt Totals Strip */}
          <div className="px-4 sm:px-6 py-3 bg-white border-t border-[#D8E0EE] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-medium text-[#5C6B8A] whitespace-nowrap">
                {getMetricLabel(metric)}:
              </span>
              <span className="text-[11px] font-mono tabular-nums font-medium text-[#2D3B63] whitespace-nowrap">
                {beltCitiesActive.length > 0
                  ? formatMetricShort(metric, minBeltMetric, currency)
                  : '0'}
              </span>
              <div
                aria-label={`Heat intensity scale for ${getMetricLabel(metric)}`}
                className="w-24 sm:w-36 h-2.5 rounded-full border border-black/10"
                style={{
                  background:
                    'linear-gradient(90deg, #FACC15 0%, #F59E0B 30%, #F97316 58%, #EF4444 82%, #B91C1C 100%)',
                }}
              />
              <span className="text-[11px] font-mono tabular-nums font-medium text-[#2D3B63] whitespace-nowrap">
                {formatMetricShort(metric, maxBeltMetric, currency)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C6B8A] font-mono tabular-nums">
              <span>
                <strong className="text-[#14204A] font-semibold">
                  {totalFilteredBeltOrders}
                </strong>{' '}
                belt {totalFilteredBeltOrders === 1 ? 'order' : 'orders'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-[#14204A] font-semibold">
                  {beltCitiesActive.length}
                </strong>{' '}
                {beltCitiesActive.length === 1 ? 'city' : 'cities'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-[#14204A] font-semibold">
                  {formatMoney(totalFilteredValue, currency)}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Right 4/5 Columns: Contextual Interactive Inspector (Hotspots / State / City / Compare) */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white flex flex-col min-h-[360px]">
          <RegionalMapInspector
            metric={metric}
            currency={currency}
            isFullscreen={isFullscreen}
            regionFilter={regionFilter}
            totalFilteredOrders={totalFilteredOrders}
            totalFilteredMetric={totalFilteredMetric}
            totalFilteredPendingUnits={totalFilteredPendingUnits}
            maxBeltMetric={maxBeltMetric}
            visibleBeltCities={visibleBeltCities}
            outsideBeltCities={outsideBeltCities}
            allCitiesList={allCitiesList}
            selectedCity={selectedCity}
            selectedState={selectedState}
            hoveredCityKey={hoveredCityKey}
            compareMode={compareMode}
            compareCityA={compareCityA}
            compareCityB={compareCityB}
            onSelectCity={handleSelectCity}
            onSelectState={handleSelectState}
            onClearSelection={handleClearSelection}
            onHoverCity={setHoveredCityKey}
            onFilterCityOrders={(sel) => {
              if (isFullscreen) setIsFullscreen(false);
              onFilterCityOrders(sel);
            }}
            onOpenOrder={
              onOpenOrder
                ? (orderId) => {
                    if (isFullscreen) setIsFullscreen(false);
                    onOpenOrder(orderId);
                  }
                : undefined
            }
            onOpenPartyProfile={
              onOpenPartyProfile
                ? (ref) => {
                    if (isFullscreen) setIsFullscreen(false);
                    onOpenPartyProfile(ref);
                  }
                : undefined
            }
            onOpenNewOrder={
              onOpenNewOrder
                ? () => {
                    if (isFullscreen) setIsFullscreen(false);
                    onOpenNewOrder();
                  }
                : undefined
            }
            onStartCompareWithCity={handleStartCompareWithCity}
            onSetCompareSlot={(slot, key) => {
              if (slot === 'A') setCompareCityKeyA(key);
              else setCompareCityKeyB(key);
            }}
            onSwapCompare={() => {
              setCompareCityKeyA(compareCityKeyB);
              setCompareCityKeyB(compareCityKeyA);
            }}
            onCloseCompare={() => setCompareMode(false)}
          />
        </div>
      </div>
    </section>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(mapWorkspace, document.body);
  }

  return mapWorkspace;
};
