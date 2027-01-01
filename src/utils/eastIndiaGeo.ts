import { OrderStatus, Party, SalesOrder } from '../types';
import { normalizeCityCode, suggestCityCode } from './partyDisplay';

export type BeltRegionGroup = 'ALL' | 'WB' | 'BR' | 'JH' | 'OD' | 'NE';

export interface BeltStateFeature {
  id: string;
  name: string;
  shortCode: string;
  regionGroup: Exclude<BeltRegionGroup, 'ALL'>;
  /** Real [lon, lat] polygon vertices */
  coordinates: ReadonlyArray<readonly [number, number]>;
  /** Real [lon, lat] label anchor */
  labelCoord: readonly [number, number];
}

export interface BeltCityPoint {
  key: string;
  name: string;
  code: string;
  stateId: string;
  stateName: string;
  regionGroup: Exclude<BeltRegionGroup, 'ALL'>;
  lat: number;
  lon: number;
  aliases?: string[];
}

export const MAP_VIEWBOX = {
  width: 760,
  height: 580,
  minLon: 81.0,
  maxLon: 97.6,
  minLat: 17.5,
  maxLat: 29.65,
  padX: 28,
  padY: 22,
} as const;

const COS_REF_LAT = Math.cos((23.6 * Math.PI) / 180);

/**
 * Projects real geographic [lon, lat] onto the East & Northeast India SVG canvas.
 */
export function projectLatLon(lon: number, lat: number): { x: number; y: number } {
  const usableW = MAP_VIEWBOX.width - MAP_VIEWBOX.padX * 2;
  const usableH = MAP_VIEWBOX.height - MAP_VIEWBOX.padY * 2;

  const lonSpan = (MAP_VIEWBOX.maxLon - MAP_VIEWBOX.minLon) * COS_REF_LAT;
  const latSpan = MAP_VIEWBOX.maxLat - MAP_VIEWBOX.minLat;

  const scale = Math.min(usableW / lonSpan, usableH / latSpan);
  const renderedW = lonSpan * scale;
  const renderedH = latSpan * scale;

  const offsetX = MAP_VIEWBOX.padX + (usableW - renderedW) / 2;
  const offsetY = MAP_VIEWBOX.padY + (usableH - renderedH) / 2;

  const x = offsetX + (lon - MAP_VIEWBOX.minLon) * COS_REF_LAT * scale;
  const y = offsetY + (MAP_VIEWBOX.maxLat - lat) * scale;

  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

export function polygonToSvgPath(
  coords: ReadonlyArray<readonly [number, number]>
): string {
  if (coords.length === 0) return '';
  return (
    coords
      .map(([lon, lat], idx) => {
        const { x, y } = projectLatLon(lon, lat);
        return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
      })
      .join(' ') + ' Z'
  );
}

export interface SvgCameraBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MAP_ASPECT_RATIO = MAP_VIEWBOX.width / MAP_VIEWBOX.height;
export const MIN_MAP_ZOOM = 1;
export const MAX_MAP_ZOOM = 4.6;

export const DEFAULT_MAP_CAMERA: SvgCameraBox = {
  x: 0,
  y: 0,
  width: MAP_VIEWBOX.width,
  height: MAP_VIEWBOX.height,
};

/**
 * Clamps a camera viewBox to valid zoom bounds and keeps the map framed inside the viewport.
 */
export function clampCameraBox(box: SvgCameraBox): SvgCameraBox {
  const minW = MAP_VIEWBOX.width / MAX_MAP_ZOOM;
  const maxW = MAP_VIEWBOX.width / MIN_MAP_ZOOM;
  const width = Math.max(minW, Math.min(maxW, box.width));
  const height = width / MAP_ASPECT_RATIO;

  // Allow a slight 12% overscroll margin when zoomed in so edge cities can be centered
  const marginX = (MAP_VIEWBOX.width - width) * 0.12;
  const marginY = (MAP_VIEWBOX.height - height) * 0.12;
  const minX = -marginX;
  const maxX = MAP_VIEWBOX.width - width + marginX;
  const minY = -marginY;
  const maxY = MAP_VIEWBOX.height - height + marginY;

  const x =
    width >= MAP_VIEWBOX.width - 0.5
      ? 0
      : Math.max(minX, Math.min(maxX, box.x));
  const y =
    height >= MAP_VIEWBOX.height - 0.5
      ? 0
      : Math.max(minY, Math.min(maxY, box.y));

  return { x, y, width, height };
}

/**
 * Computes an aspect-locked SVG camera box framing a set of [lon, lat] polygons with padding.
 */
export function buildCameraBoxForPolygons(
  polygonList: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
  paddingRatio = 0.22,
  minZoom = 1.15
): SvgCameraBox {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const poly of polygonList) {
    for (const [lon, lat] of poly) {
      const pt = projectLatLon(lon, lat);
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return DEFAULT_MAP_CAMERA;
  }

  const rawW = Math.max(40, maxX - minX);
  const rawH = Math.max(40, maxY - minY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const paddedW = rawW * (1 + paddingRatio * 2);
  const paddedH = rawH * (1 + paddingRatio * 2);

  let width = paddedW;
  let height = paddedH;
  if (width / height > MAP_ASPECT_RATIO) {
    height = width / MAP_ASPECT_RATIO;
  } else {
    width = height * MAP_ASPECT_RATIO;
  }

  const maxAllowedW = MAP_VIEWBOX.width / minZoom;
  if (width > maxAllowedW) {
    width = maxAllowedW;
    height = width / MAP_ASPECT_RATIO;
  }

  return clampCameraBox({
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
  });
}

export function getStateCameraBox(stateId: string): SvgCameraBox {
  const feat = BELT_STATE_FEATURES.find((s) => s.id === stateId);
  if (!feat) return DEFAULT_MAP_CAMERA;
  return buildCameraBoxForPolygons([feat.coordinates], 0.24, 1.45);
}

export function getRegionCameraBox(regionGroup: BeltRegionGroup): SvgCameraBox {
  if (regionGroup === 'ALL') return DEFAULT_MAP_CAMERA;
  const states = BELT_STATE_FEATURES.filter((s) => s.regionGroup === regionGroup);
  if (states.length === 0) return DEFAULT_MAP_CAMERA;
  return buildCameraBoxForPolygons(
    states.map((s) => s.coordinates),
    0.18,
    1.25
  );
}

export function getCityCameraBox(
  svgX: number,
  svgY: number,
  zoom = 2.6
): SvgCameraBox {
  const safeZoom = Math.max(1.2, Math.min(MAX_MAP_ZOOM, zoom));
  const width = MAP_VIEWBOX.width / safeZoom;
  const height = width / MAP_ASPECT_RATIO;
  return clampCameraBox({
    x: svgX - width / 2,
    y: svgY - height / 2,
    width,
    height,
  });
}

/**
 * Generates an arched quadratic Bezier SVG path between a dispatch origin hub and a buyer hub.
 */
export function buildDispatchFlowArcPath(
  from: { x: number; y: number },
  to: { x: number; y: number }
): { path: string; midX: number; midY: number; distance: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 2) {
    return {
      path: `M ${from.x} ${from.y} L ${to.x} ${to.y}`,
      midX: from.x,
      midY: from.y,
      distance: 0,
    };
  }

  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;

  // Arch gently upward/perpendicular so routes stay visually legible
  const nx = -dy / distance;
  const ny = dx / distance;
  const archSign = ny <= 0 ? 1 : -1;
  const archOffset = Math.min(68, Math.max(16, distance * 0.22)) * archSign;

  const cx = Math.round((mx + nx * archOffset) * 10) / 10;
  const cy = Math.round((my + ny * archOffset) * 10) / 10;

  // Point on quadratic Bezier at t = 0.5
  const midX = 0.25 * from.x + 0.5 * cx + 0.25 * to.x;
  const midY = 0.25 * from.y + 0.5 * cy + 0.25 * to.y;

  return {
    path: `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`,
    midX,
    midY,
    distance,
  };
}

export const DISPATCH_ORIGIN_HUB_KEYS: ReadonlyArray<string> = [
  'gaya',
  'patna',
  'bhagalpur',
  'kolkata',
  'howrah',
  'siliguri',
  'ranchi',
  'bhubaneswar',
  'guwahati',
];

export function resolveDefaultOriginHubKey(
  _manufacturingUnits?: ReadonlyArray<{ name?: string; location?: string; city?: string }>
): string {
  return 'gaya';
}

export const REGION_GROUP_TABS: ReadonlyArray<{
  id: BeltRegionGroup;
  label: string;
}> = [
  { id: 'ALL', label: 'All Belt' },
  { id: 'WB', label: 'West Bengal' },
  { id: 'BR', label: 'Bihar' },
  { id: 'JH', label: 'Jharkhand' },
  { id: 'OD', label: 'Odisha' },
  { id: 'NE', label: 'Northeast' },
];

/**
 * Geographically interlocking state boundaries for Bihar, Jharkhand, West Bengal,
 * Odisha, and the 8 Northeast Indian states (Sikkim + Seven Sisters).
 */
export const BELT_STATE_FEATURES: ReadonlyArray<BeltStateFeature> = [
  {
    id: 'BR',
    name: 'Bihar',
    shortCode: 'BR',
    regionGroup: 'BR',
    labelCoord: [85.72, 25.78],
    coordinates: [
      [83.85, 27.46],
      [84.90, 26.96],
      [85.90, 26.68],
      [87.00, 26.54],
      [88.15, 26.44],
      [88.24, 26.04],
      [87.85, 25.54],
      [87.74, 25.20],
      [87.30, 24.90],
      [86.65, 24.65],
      [86.00, 24.54],
      [85.30, 24.42],
      [84.50, 24.45],
      [83.80, 24.52],
      [83.35, 24.95],
      [83.55, 25.45],
      [83.95, 25.78],
      [83.84, 26.35],
      [83.95, 26.85],
    ],
  },
  {
    id: 'JH',
    name: 'Jharkhand',
    shortCode: 'JH',
    regionGroup: 'JH',
    labelCoord: [85.35, 23.62],
    coordinates: [
      [83.35, 24.95],
      [83.80, 24.52],
      [84.50, 24.45],
      [85.30, 24.42],
      [86.00, 24.54],
      [86.65, 24.65],
      [87.30, 24.90],
      [87.74, 25.20],
      [87.88, 24.85],
      [87.60, 24.25],
      [86.95, 23.85],
      [86.50, 23.60],
      [86.10, 23.15],
      [86.60, 22.75],
      [86.75, 22.25],
      [86.30, 22.10],
      [85.70, 22.00],
      [85.10, 22.25],
      [84.40, 22.35],
      [84.10, 22.90],
      [83.60, 23.55],
      [83.35, 24.25],
    ],
  },
  {
    id: 'OD',
    name: 'Odisha',
    shortCode: 'OD',
    regionGroup: 'OD',
    labelCoord: [84.55, 20.38],
    coordinates: [
      [84.40, 22.35],
      [85.10, 22.25],
      [85.70, 22.00],
      [86.30, 22.10],
      [86.75, 22.25],
      [87.25, 21.75],
      [87.48, 21.55],
      [87.05, 21.35],
      [86.95, 20.85],
      [86.70, 20.30],
      [86.15, 19.90],
      [85.65, 19.72],
      [85.10, 19.35],
      [84.72, 19.05],
      [84.10, 18.85],
      [83.40, 18.70],
      [82.75, 18.30],
      [82.25, 18.00],
      [81.85, 17.80],
      [81.45, 18.25],
      [81.80, 18.95],
      [82.10, 19.55],
      [82.55, 20.15],
      [82.65, 20.80],
      [83.15, 21.35],
      [83.60, 21.85],
      [84.10, 22.15],
    ],
  },
  {
    id: 'WB',
    name: 'West Bengal',
    shortCode: 'WB',
    regionGroup: 'WB',
    labelCoord: [87.78, 23.22],
    coordinates: [
      [87.98, 27.15],
      [88.35, 27.12],
      [88.85, 27.08],
      [89.45, 26.82],
      [89.85, 26.68],
      [89.82, 26.25],
      [89.45, 26.05],
      [88.95, 26.22],
      [88.65, 26.00],
      [88.90, 25.60],
      [88.95, 25.22],
      [88.45, 25.05],
      [88.15, 24.75],
      [88.55, 24.30],
      [88.80, 23.85],
      [88.95, 23.30],
      [88.95, 22.80],
      [89.10, 22.25],
      [89.05, 21.65],
      [88.45, 21.60],
      [87.95, 21.65],
      [87.48, 21.55],
      [87.25, 21.75],
      [86.75, 22.25],
      [86.60, 22.75],
      [86.10, 23.15],
      [86.50, 23.60],
      [86.95, 23.85],
      [87.60, 24.25],
      [87.88, 24.85],
      [87.74, 25.20],
      [87.85, 25.54],
      [88.24, 26.04],
      [88.15, 26.44],
      [88.05, 26.75],
    ],
  },
  {
    id: 'SK',
    name: 'Sikkim',
    shortCode: 'SK',
    regionGroup: 'NE',
    labelCoord: [88.48, 27.58],
    coordinates: [
      [88.02, 27.15],
      [88.10, 27.75],
      [88.48, 28.10],
      [88.88, 27.95],
      [88.90, 27.38],
      [88.85, 27.08],
      [88.35, 27.12],
    ],
  },
  {
    id: 'AS',
    name: 'Assam',
    shortCode: 'AS',
    regionGroup: 'NE',
    labelCoord: [92.90, 26.48],
    coordinates: [
      [89.82, 26.25],
      [89.85, 26.68],
      [90.80, 26.82],
      [91.95, 26.88],
      [92.95, 26.92],
      [93.85, 27.05],
      [94.65, 27.48],
      [95.45, 27.82],
      [96.00, 27.78],
      [95.65, 27.25],
      [94.95, 26.82],
      [94.25, 26.55],
      [93.65, 26.15],
      [93.45, 25.60],
      [93.25, 25.10],
      [93.15, 24.65],
      [92.80, 24.22],
      [92.35, 24.25],
      [92.25, 24.85],
      [92.55, 25.25],
      [92.55, 25.70],
      [92.10, 25.95],
      [91.35, 26.02],
      [90.45, 25.95],
      [89.90, 25.90],
    ],
  },
  {
    id: 'ML',
    name: 'Meghalaya',
    shortCode: 'ML',
    regionGroup: 'NE',
    labelCoord: [91.22, 25.52],
    coordinates: [
      [89.90, 25.90],
      [90.45, 25.95],
      [91.35, 26.02],
      [92.10, 25.95],
      [92.55, 25.70],
      [92.55, 25.25],
      [92.25, 25.05],
      [91.50, 25.15],
      [90.65, 25.18],
      [89.95, 25.45],
    ],
  },
  {
    id: 'TR',
    name: 'Tripura',
    shortCode: 'TR',
    regionGroup: 'NE',
    labelCoord: [91.74, 23.72],
    coordinates: [
      [91.20, 23.85],
      [91.55, 24.10],
      [92.25, 24.48],
      [92.35, 24.25],
      [92.22, 23.65],
      [91.95, 23.20],
      [91.55, 22.98],
      [91.22, 23.35],
    ],
  },
  {
    id: 'MZ',
    name: 'Mizoram',
    shortCode: 'MZ',
    regionGroup: 'NE',
    labelCoord: [92.82, 23.22],
    coordinates: [
      [92.35, 24.25],
      [92.80, 24.22],
      [93.15, 24.42],
      [93.35, 23.75],
      [93.30, 23.00],
      [93.00, 22.25],
      [92.65, 21.98],
      [92.42, 22.55],
      [92.28, 23.20],
      [92.22, 23.65],
    ],
  },
  {
    id: 'MN',
    name: 'Manipur',
    shortCode: 'MN',
    regionGroup: 'NE',
    labelCoord: [93.96, 24.72],
    coordinates: [
      [93.15, 24.65],
      [93.25, 25.10],
      [93.45, 25.60],
      [94.10, 25.65],
      [94.68, 25.45],
      [94.60, 24.65],
      [94.25, 23.95],
      [93.55, 23.85],
      [93.15, 24.22],
    ],
  },
  {
    id: 'NL',
    name: 'Nagaland',
    shortCode: 'NL',
    regionGroup: 'NE',
    labelCoord: [94.45, 26.15],
    coordinates: [
      [93.45, 25.60],
      [93.65, 26.15],
      [94.25, 26.55],
      [94.95, 26.82],
      [95.22, 26.95],
      [95.15, 26.20],
      [94.85, 25.60],
      [94.68, 25.45],
      [94.10, 25.65],
    ],
  },
  {
    id: 'AR',
    name: 'Arunachal Pradesh',
    shortCode: 'AR',
    regionGroup: 'NE',
    labelCoord: [94.70, 28.22],
    coordinates: [
      [91.60, 27.65],
      [92.25, 27.85],
      [93.10, 28.25],
      [94.10, 28.95],
      [95.10, 29.25],
      [96.05, 29.35],
      [97.00, 28.55],
      [97.35, 27.95],
      [96.85, 27.20],
      [96.15, 26.95],
      [95.22, 26.95],
      [94.95, 26.82],
      [95.65, 27.25],
      [96.00, 27.78],
      [95.45, 27.82],
      [94.65, 27.48],
      [93.85, 27.05],
      [92.95, 26.92],
      [91.95, 26.88],
    ],
  },
];

/**
 * 75+ textile & commercial trading cities across Bihar, Jharkhand, West Bengal,
 * Odisha, and Northeast India with real geographic coordinates.
 */
export const BELT_CITIES: ReadonlyArray<BeltCityPoint> = [
  // West Bengal
  { key: 'kolkata', name: 'Kolkata', code: 'KOL', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 22.57, lon: 88.36, aliases: ['calcutta', 'burrabazar', 'barabazar', 'kolkatta'] },
  { key: 'howrah', name: 'Howrah', code: 'HOW', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 22.59, lon: 88.22, aliases: ['haora'] },
  { key: 'siliguri', name: 'Siliguri', code: 'SIL', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 26.73, lon: 88.40, aliases: ['shiliguri'] },
  { key: 'asansol', name: 'Asansol', code: 'ASN', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.69, lon: 86.95 },
  { key: 'durgapur', name: 'Durgapur', code: 'DGP', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.52, lon: 87.31 },
  { key: 'malda', name: 'Malda', code: 'MLD', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 25.01, lon: 88.14, aliases: ['english bazar'] },
  { key: 'bardhaman', name: 'Bardhaman', code: 'BWN', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.23, lon: 87.86, aliases: ['burdwan'] },
  { key: 'kharagpur', name: 'Kharagpur', code: 'KGP', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 22.34, lon: 87.32 },
  { key: 'medinipur', name: 'Medinipur', code: 'MDN', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 22.43, lon: 87.32, aliases: ['midnapore'] },
  { key: 'haldia', name: 'Haldia', code: 'HLD', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 22.06, lon: 88.06 },
  { key: 'baharampur', name: 'Baharampur', code: 'BHP', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 24.10, lon: 88.25, aliases: ['berhampore', 'murshidabad'] },
  { key: 'raiganj', name: 'Raiganj', code: 'RGJ', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 25.61, lon: 88.12 },
  { key: 'cooch-behar', name: 'Cooch Behar', code: 'COB', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 26.32, lon: 89.45, aliases: ['koch bihar'] },
  { key: 'jalpaiguri', name: 'Jalpaiguri', code: 'JPG', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 26.52, lon: 88.72 },
  { key: 'alipurduar', name: 'Alipurduar', code: 'APD', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 26.49, lon: 89.53 },
  { key: 'darjeeling', name: 'Darjeeling', code: 'DJL', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 27.04, lon: 88.26 },
  { key: 'bankura', name: 'Bankura', code: 'BNK', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.23, lon: 87.07 },
  { key: 'purulia', name: 'Purulia', code: 'PRL', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.33, lon: 86.36 },
  { key: 'krishnanagar', name: 'Krishnanagar', code: 'KNJ', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.40, lon: 88.50, aliases: ['nadia'] },
  { key: 'shantipur', name: 'Shantipur', code: 'STP', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.25, lon: 88.43, aliases: ['santipur', 'phulia', 'fulia'] },
  { key: 'ranaghat', name: 'Ranaghat', code: 'RGH', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 23.18, lon: 88.56 },
  { key: 'balurghat', name: 'Balurghat', code: 'BLG', stateId: 'WB', stateName: 'West Bengal', regionGroup: 'WB', lat: 25.22, lon: 88.77 },

  // Bihar
  { key: 'patna', name: 'Patna', code: 'PAT', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.59, lon: 85.14 },
  { key: 'bhagalpur', name: 'Bhagalpur', code: 'BGP', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.24, lon: 86.98 },
  { key: 'muzaffarpur', name: 'Muzaffarpur', code: 'MFP', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 26.12, lon: 85.39 },
  { key: 'gaya', name: 'Gayaji', code: 'GAY', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 24.80, lon: 85.00, aliases: ['gaya', 'bodh gaya', 'bodhgaya'] },
  { key: 'darbhanga', name: 'Darbhanga', code: 'DBG', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 26.15, lon: 85.89 },
  { key: 'purnia', name: 'Purnia', code: 'PRN', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.78, lon: 87.47, aliases: ['purnea'] },
  { key: 'katihar', name: 'Katihar', code: 'KIR', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.54, lon: 87.57 },
  { key: 'begusarai', name: 'Begusarai', code: 'BGS', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.42, lon: 86.13 },
  { key: 'kishanganj', name: 'Kishanganj', code: 'KNE', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 26.10, lon: 87.94 },
  { key: 'samastipur', name: 'Samastipur', code: 'SPJ', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.86, lon: 85.78 },
  { key: 'saharsa', name: 'Saharsa', code: 'SHC', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.88, lon: 86.59 },
  { key: 'munger', name: 'Munger', code: 'MGR', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.37, lon: 86.47, aliases: ['monghyr'] },
  { key: 'chapra', name: 'Chapra', code: 'CPR', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.78, lon: 84.73, aliases: ['chhapra', 'saran'] },
  { key: 'siwan', name: 'Siwan', code: 'SWN', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 26.22, lon: 84.36 },
  { key: 'motihari', name: 'Motihari', code: 'MTR', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 26.65, lon: 84.91 },
  { key: 'bettiah', name: 'Bettiah', code: 'BTH', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 26.80, lon: 84.50 },
  { key: 'ara', name: 'Ara', code: 'ARA', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.56, lon: 84.66, aliases: ['arrah'] },
  { key: 'bihar-sharif', name: 'Bihar Sharif', code: 'BSF', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 25.20, lon: 85.52, aliases: ['nalanda'] },
  { key: 'sasaram', name: 'Sasaram', code: 'SSM', stateId: 'BR', stateName: 'Bihar', regionGroup: 'BR', lat: 24.95, lon: 84.03 },

  // Jharkhand
  { key: 'ranchi', name: 'Ranchi', code: 'RAN', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 23.34, lon: 85.31 },
  { key: 'jamshedpur', name: 'Jamshedpur', code: 'JSR', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 22.80, lon: 86.20, aliases: ['tatanagar'] },
  { key: 'dhanbad', name: 'Dhanbad', code: 'DHN', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 23.80, lon: 86.43 },
  { key: 'bokaro', name: 'Bokaro', code: 'BKR', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 23.67, lon: 86.15, aliases: ['bokaro steel city'] },
  { key: 'hazaribagh', name: 'Hazaribagh', code: 'HZB', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 23.99, lon: 85.36, aliases: ['hazaribag'] },
  { key: 'deoghar', name: 'Deoghar', code: 'DGH', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 24.48, lon: 86.70 },
  { key: 'giridih', name: 'Giridih', code: 'GRD', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 24.19, lon: 86.30 },
  { key: 'dumka', name: 'Dumka', code: 'DMK', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 24.27, lon: 87.25 },
  { key: 'daltonganj', name: 'Daltonganj', code: 'DLT', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 24.04, lon: 84.07, aliases: ['medininagar', 'palamu'] },
  { key: 'chaibasa', name: 'Chaibasa', code: 'CHB', stateId: 'JH', stateName: 'Jharkhand', regionGroup: 'JH', lat: 22.55, lon: 85.81 },

  // Odisha
  { key: 'bhubaneswar', name: 'Bhubaneswar', code: 'BBS', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 20.30, lon: 85.82, aliases: ['bhubaneshwar'] },
  { key: 'cuttack', name: 'Cuttack', code: 'CUT', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 20.46, lon: 85.88 },
  { key: 'rourkela', name: 'Rourkela', code: 'RKL', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 22.26, lon: 84.85 },
  { key: 'sambalpur', name: 'Sambalpur', code: 'SBP', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 21.47, lon: 83.98 },
  { key: 'berhampur', name: 'Berhampur', code: 'BAM', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 19.31, lon: 84.79, aliases: ['brahmapur', 'ganjam'] },
  { key: 'balasore', name: 'Balasore', code: 'BLS', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 21.49, lon: 86.93, aliases: ['baleshwar'] },
  { key: 'puri', name: 'Puri', code: 'PUR', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 19.81, lon: 85.83 },
  { key: 'bargarh', name: 'Bargarh', code: 'BGH', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 21.33, lon: 83.62 },
  { key: 'baripada', name: 'Baripada', code: 'BPD', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 21.93, lon: 86.72 },
  { key: 'bhadrak', name: 'Bhadrak', code: 'BHK', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 21.05, lon: 86.50 },
  { key: 'jharsuguda', name: 'Jharsuguda', code: 'JSG', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 21.86, lon: 84.01 },
  { key: 'angul', name: 'Angul', code: 'ANG', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 20.84, lon: 85.10 },
  { key: 'jeypore', name: 'Jeypore', code: 'JYP', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 18.86, lon: 82.57, aliases: ['koraput'] },
  { key: 'bolangir', name: 'Balangir', code: 'BLG', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 20.71, lon: 83.48, aliases: ['bolangir'] },
  { key: 'rayagada', name: 'Rayagada', code: 'RGD', stateId: 'OD', stateName: 'Odisha', regionGroup: 'OD', lat: 19.17, lon: 83.41 },

  // Northeast India — Assam
  { key: 'guwahati', name: 'Guwahati', code: 'GUW', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.14, lon: 91.74, aliases: ['gauhati', 'dispur', 'fancy bazar'] },
  { key: 'dhubri', name: 'Dhubri', code: 'DHU', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.02, lon: 89.99 },
  { key: 'silchar', name: 'Silchar', code: 'SLC', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 24.83, lon: 92.78, aliases: ['cachar'] },
  { key: 'dibrugarh', name: 'Dibrugarh', code: 'DIB', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 27.47, lon: 94.91 },
  { key: 'jorhat', name: 'Jorhat', code: 'JRH', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.76, lon: 94.21 },
  { key: 'tezpur', name: 'Tezpur', code: 'TEZ', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.65, lon: 92.79 },
  { key: 'nagaon', name: 'Nagaon', code: 'NGN', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.35, lon: 92.68, aliases: ['nowgong'] },
  { key: 'tinsukia', name: 'Tinsukia', code: 'TSK', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 27.49, lon: 95.36 },
  { key: 'bongaigaon', name: 'Bongaigaon', code: 'BGN', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.48, lon: 90.56 },
  { key: 'barpeta', name: 'Barpeta', code: 'BRP', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.32, lon: 91.01, aliases: ['barpeta road'] },
  { key: 'karimganj', name: 'Karimganj', code: 'KMG', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 24.87, lon: 92.36 },
  { key: 'sivasagar', name: 'Sivasagar', code: 'SVS', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.98, lon: 94.64, aliases: ['sibsagar'] },
  { key: 'lakhimpur', name: 'Lakhimpur', code: 'LKP', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 27.23, lon: 94.10, aliases: ['north lakhimpur'] },
  { key: 'goalpara', name: 'Goalpara', code: 'GLP', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.17, lon: 90.62 },
  { key: 'kokrajhar', name: 'Kokrajhar', code: 'KKJ', stateId: 'AS', stateName: 'Assam', regionGroup: 'NE', lat: 26.40, lon: 90.27 },

  // Northeast India — Tripura, Meghalaya, Manipur, Nagaland, Mizoram, Arunachal, Sikkim
  { key: 'agartala', name: 'Agartala', code: 'AGT', stateId: 'TR', stateName: 'Tripura', regionGroup: 'NE', lat: 23.83, lon: 91.29 },
  { key: 'dharmanagar', name: 'Dharmanagar', code: 'DMN', stateId: 'TR', stateName: 'Tripura', regionGroup: 'NE', lat: 24.37, lon: 92.17 },
  { key: 'shillong', name: 'Shillong', code: 'SHL', stateId: 'ML', stateName: 'Meghalaya', regionGroup: 'NE', lat: 25.58, lon: 91.89 },
  { key: 'tura', name: 'Tura', code: 'TUR', stateId: 'ML', stateName: 'Meghalaya', regionGroup: 'NE', lat: 25.51, lon: 90.22 },
  { key: 'imphal', name: 'Imphal', code: 'IMP', stateId: 'MN', stateName: 'Manipur', regionGroup: 'NE', lat: 24.82, lon: 93.94 },
  { key: 'dimapur', name: 'Dimapur', code: 'DMP', stateId: 'NL', stateName: 'Nagaland', regionGroup: 'NE', lat: 25.91, lon: 93.73 },
  { key: 'kohima', name: 'Kohima', code: 'KHM', stateId: 'NL', stateName: 'Nagaland', regionGroup: 'NE', lat: 25.67, lon: 94.11 },
  { key: 'aizawl', name: 'Aizawl', code: 'AZL', stateId: 'MZ', stateName: 'Mizoram', regionGroup: 'NE', lat: 23.73, lon: 92.72 },
  { key: 'itanagar', name: 'Itanagar', code: 'ITN', stateId: 'AR', stateName: 'Arunachal Pradesh', regionGroup: 'NE', lat: 27.08, lon: 93.61, aliases: ['naharlagun'] },
  { key: 'pasighat', name: 'Pasighat', code: 'PSG', stateId: 'AR', stateName: 'Arunachal Pradesh', regionGroup: 'NE', lat: 28.07, lon: 95.33 },
  { key: 'gangtok', name: 'Gangtok', code: 'GTK', stateId: 'SK', stateName: 'Sikkim', regionGroup: 'NE', lat: 27.34, lon: 88.61 },
];

// Fast lookup maps built once
const CITY_BY_KEY = new Map<string, BeltCityPoint>();
const CITY_BY_TOKEN = new Map<string, BeltCityPoint>();
const CITY_BY_CODE = new Map<string, BeltCityPoint>();

for (const city of BELT_CITIES) {
  CITY_BY_KEY.set(city.key, city);
  CITY_BY_TOKEN.set(city.name.toLowerCase(), city);
  if (!CITY_BY_CODE.has(city.code.toUpperCase())) {
    CITY_BY_CODE.set(city.code.toUpperCase(), city);
  }
  if (city.aliases) {
    for (const alias of city.aliases) {
      CITY_BY_TOKEN.set(alias.toLowerCase(), city);
    }
  }
}

export const ACTIVE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Draft',
  'Open',
  'Partially Shipped',
  'Ready to Close',
]);

export function isActiveInProgressOrder(order: Pick<SalesOrder, 'status'>): boolean {
  return ACTIVE_ORDER_STATUSES.has(order.status);
}

/**
 * Extracts a trailing `_XXX` 3-letter city code from a formatted party display name if present.
 */
function extractTrailingCityCode(partyName?: string | null): string {
  const clean = String(partyName ?? '').trim();
  const m = /_([A-Za-z0-9]{3})$/.exec(clean);
  return m ? m[1].toUpperCase() : '';
}

/**
 * Resolves a BeltCityPoint for a party city string and/or 3-letter city code.
 */
export function matchBeltCity(
  cityName?: string | null,
  cityCode?: string | null
): BeltCityPoint | null {
  const cleanCity = String(cityName ?? '').trim().toLowerCase();
  if (cleanCity) {
    const direct = CITY_BY_TOKEN.get(cleanCity);
    if (direct) return direct;

    // Handle formats like "Kolkata, West Bengal" or "Dhubri - Assam"
    const primary = cleanCity.split(/[,(\-/]/)[0]?.trim() || '';
    if (primary) {
      const fromPrimary = CITY_BY_TOKEN.get(primary);
      if (fromPrimary) return fromPrimary;
    }

    // Substring match for longer address-style city strings (e.g. "Burrabazar Kolkata")
    for (const [token, point] of CITY_BY_TOKEN.entries()) {
      if (token.length >= 4 && cleanCity.includes(token)) {
        return point;
      }
    }
  }

  const normalizedCode = normalizeCityCode(cityCode);
  if (normalizedCode) {
    const byCode = CITY_BY_CODE.get(normalizedCode);
    if (byCode) return byCode;
  }

  return null;
}

/**
 * Resolves the canonical city key for a SalesOrder using the live Party directory
 * (matching both Belt cities and outside-belt cities consistently for OrdersView filtering).
 */
export function resolveOrderCityInfo(
  order: Pick<SalesOrder, 'partyId' | 'partyName'>,
  partyById: ReadonlyMap<string, Party>
): {
  beltCity: BeltCityPoint | null;
  cityKey: string;
  cityLabel: string;
  cityCode: string;
} {
  const party = order.partyId ? partyById.get(order.partyId) : undefined;
  const rawCity = (party?.city || '').trim();
  const rawCode =
    normalizeCityCode(party?.cityCode) ||
    extractTrailingCityCode(order.partyName) ||
    suggestCityCode(rawCity);

  const beltCity = matchBeltCity(rawCity, rawCode);
  if (beltCity) {
    return {
      beltCity,
      cityKey: beltCity.key,
      cityLabel: beltCity.name,
      cityCode: rawCode || beltCity.code,
    };
  }

  if (rawCity) {
    const fallbackKey = rawCity.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return {
      beltCity: null,
      cityKey: fallbackKey,
      cityLabel: rawCity,
      cityCode: rawCode || suggestCityCode(rawCity),
    };
  }

  if (rawCode) {
    return {
      beltCity: null,
      cityKey: `code-${rawCode.toLowerCase()}`,
      cityLabel: rawCode,
      cityCode: rawCode,
    };
  }

  return {
    beltCity: null,
    cityKey: 'unassigned',
    cityLabel: 'City Not Set',
    cityCode: '',
  };
}

export function getBeltCityByKey(key?: string | null): BeltCityPoint | null {
  if (!key) return null;
  return CITY_BY_KEY.get(key) || null;
}

/**
 * Interpolates a continuous Yellow → Amber → Orange → Signal Red → Deep Crimson
 * heat scale from ratio in [0, 1]. Fewer orders = Yellow, more orders = Red.
 */
export function getHeatColor(ratio: number): {
  fill: string;
  halo: string;
  stroke: string;
  textOnFill: string;
  tierLabel: 'Low' | 'Moderate' | 'High' | 'Peak';
} {
  const t = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));

  // 5-stop perceptual Yellow -> Red ramp
  const stops: Array<{ t: number; r: number; g: number; b: number }> = [
    { t: 0.0, r: 250, g: 204, b: 21 },  // #FACC15 Warm Yellow (low)
    { t: 0.30, r: 245, g: 158, b: 11 }, // #F59E0B Amber
    { t: 0.58, r: 249, g: 115, b: 22 }, // #F97316 Vivid Orange
    { t: 0.82, r: 239, g: 68, b: 68 },  // #EF4444 Signal Red
    { t: 1.0, r: 185, g: 28, b: 28 },   // #B91C1C Deep Crimson (peak)
  ];

  let lower = stops[0];
  let upper = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i].t && t <= stops[i + 1].t) {
      lower = stops[i];
      upper = stops[i + 1];
      break;
    }
  }

  const localT = upper.t > lower.t ? (t - lower.t) / (upper.t - lower.t) : 0;
  const r = Math.round(lower.r + (upper.r - lower.r) * localT);
  const g = Math.round(lower.g + (upper.g - lower.g) * localT);
  const b = Math.round(lower.b + (upper.b - lower.b) * localT);

  const fill = `rgb(${r}, ${g}, ${b})`;
  const halo = `rgba(${r}, ${g}, ${b}, 0.42)`;
  const stroke = t >= 0.65 ? '#7F1D1D' : t >= 0.35 ? '#9A3412' : '#A16207';
  const textOnFill = t >= 0.52 ? '#FFFFFF' : '#1B2A5E';
  const tierLabel =
    t >= 0.8 ? 'Peak' : t >= 0.5 ? 'High' : t >= 0.25 ? 'Moderate' : 'Low';

  return { fill, halo, stroke, textOnFill, tierLabel };
}
