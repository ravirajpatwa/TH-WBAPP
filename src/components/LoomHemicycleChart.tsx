import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  isLoomRunning,
  LoomRecord,
  ManufacturingUnit,
  ManufacturingUnitConfig,
  WorkspaceView,
} from '../types';

interface LoomHemicycleChartProps {
  looms: LoomRecord[];
  manufacturingUnits: ManufacturingUnitConfig[];
  onNavigate: (view: WorkspaceView) => void;
}

interface HemicycleDot {
  loom: LoomRecord;
  running: boolean;
  x: number;
  y: number;
  r: number;
  angle: number;
  rowIndex: number;
}

const SVG_WIDTH = 560;
const SVG_HEIGHT = 296;
const CX = 280;
const CY = 266;

function compareLoomNaturally(a: LoomRecord, b: LoomRecord): number {
  const unitCmp = a.unit.localeCompare(b.unit, undefined, { numeric: true });
  if (unitCmp !== 0) return unitCmp;
  return a.loomNumber.localeCompare(b.loomNumber, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
 * Distributes `total` items across `radii` proportionally to semicircle arc length (π * r)
 * using the largest-remainder method so every row receives an exact integer count.
 */
function distributeCountsAcrossRadii(total: number, radii: number[]): number[] {
  if (total <= 0 || radii.length === 0) return [];
  if (total <= radii.length) {
    // Place dots on the outermost arcs first for visual balance
    const counts = new Array<number>(radii.length).fill(0);
    for (let i = 0; i < total; i++) {
      counts[radii.length - 1 - i] = 1;
    }
    return counts;
  }

  const totalR = radii.reduce((sum, r) => sum + r, 0);
  const raw = radii.map((r) => (total * r) / totalR);
  const floored = raw.map((v) => Math.max(1, Math.floor(v)));
  let assigned = floored.reduce((sum, v) => sum + v, 0);

  if (assigned < total) {
    const remainders = raw
      .map((v, idx) => ({ idx, rem: v - Math.floor(v) }))
      .sort((a, b) => b.rem - a.rem);
    let cursor = 0;
    while (assigned < total) {
      floored[remainders[cursor % remainders.length].idx] += 1;
      assigned += 1;
      cursor += 1;
    }
  } else if (assigned > total) {
    const remainders = raw
      .map((v, idx) => ({ idx, rem: v - Math.floor(v) }))
      .sort((a, b) => a.rem - b.rem);
    let cursor = 0;
    while (assigned > total && cursor < remainders.length * 4) {
      const idx = remainders[cursor % remainders.length].idx;
      if (floored[idx] > 1) {
        floored[idx] -= 1;
        assigned -= 1;
      }
      cursor += 1;
    }
  }

  return floored;
}

function buildHemicycleDots(
  runningLooms: LoomRecord[],
  idleLooms: LoomRecord[]
): {
  dots: HemicycleDot[];
  innerRadius: number;
  outerRadius: number;
  splitAngle: number | null;
} {
  const ordered = [...runningLooms, ...idleLooms];
  const total = ordered.length;
  if (total === 0) {
    return { dots: [], innerRadius: 122, outerRadius: 232, splitAngle: null };
  }

  let rowCount = 3;
  let innerRadius = 128;
  let outerRadius = 228;
  let preferredRadius = 8.5;

  if (total <= 6) {
    rowCount = 1;
    innerRadius = 186;
    outerRadius = 186;
    preferredRadius = 11.5;
  } else if (total <= 16) {
    rowCount = 2;
    innerRadius = 148;
    outerRadius = 212;
    preferredRadius = 10;
  } else if (total <= 36) {
    rowCount = 3;
    innerRadius = 128;
    outerRadius = 228;
    preferredRadius = 8.5;
  } else if (total <= 72) {
    rowCount = 4;
    innerRadius = 118;
    outerRadius = 234;
    preferredRadius = 7;
  } else if (total <= 125) {
    rowCount = 5;
    innerRadius = 112;
    outerRadius = 238;
    preferredRadius = 5.6;
  } else if (total <= 200) {
    rowCount = 6;
    innerRadius = 106;
    outerRadius = 242;
    preferredRadius = 4.6;
  } else {
    rowCount = 7;
    innerRadius = 102;
    outerRadius = 244;
    preferredRadius = 3.8;
  }

  const radii: number[] = [];
  if (rowCount === 1) {
    radii.push(outerRadius);
  } else {
    const step = (outerRadius - innerRadius) / (rowCount - 1);
    for (let i = 0; i < rowCount; i++) {
      radii.push(innerRadius + i * step);
    }
  }

  const rowCounts = distributeCountsAcrossRadii(total, radii);

  // Compute safe dot radius so no dots ever overlap along any arc or across rows
  let minSpacing = Infinity;
  if (rowCount > 1) {
    minSpacing = Math.min(minSpacing, (outerRadius - innerRadius) / (rowCount - 1));
  }
  rowCounts.forEach((count, rowIdx) => {
    if (count > 1) {
      const arcStep = (Math.PI * radii[rowIdx]) / (count - 1);
      minSpacing = Math.min(minSpacing, arcStep);
    }
  });

  const dotRadius = Math.max(
    2.6,
    Math.min(preferredRadius, Number.isFinite(minSpacing) ? minSpacing * 0.38 : preferredRadius)
  );

  // Generate slot coordinates along each semicircular arc from left (π) to right (0)
  const slots: Array<{ x: number; y: number; angle: number; rowIndex: number }> = [];
  // Small angular inset so outer dots sit cleanly above the baseline
  const edgeInset = total === 1 ? 0 : Math.min(0.055, dotRadius / Math.max(innerRadius, 100));

  rowCounts.forEach((count, rowIndex) => {
    if (count <= 0) return;
    const r = radii[rowIndex];
    for (let j = 0; j < count; j++) {
      const angle =
        count === 1
          ? Math.PI / 2
          : Math.PI - edgeInset - (j / (count - 1)) * (Math.PI - 2 * edgeInset);
      const x = CX + r * Math.cos(angle);
      const y = CY - r * Math.sin(angle);
      slots.push({ x, y, angle, rowIndex });
    }
  });

  // Sort left-to-right by angle (π -> 0) so Green (Running) and Red (Idle) form crisp radial wedges
  slots.sort((a, b) => {
    const angleDiff = b.angle - a.angle;
    if (Math.abs(angleDiff) > 0.0005) return angleDiff;
    return a.rowIndex - b.rowIndex;
  });

  const dots: HemicycleDot[] = ordered.map((loom, idx) => {
    const slot = slots[idx];
    return {
      loom,
      running: isLoomRunning(loom.status),
      x: slot.x,
      y: slot.y,
      r: dotRadius,
      angle: slot.angle,
      rowIndex: slot.rowIndex,
    };
  });

  let splitAngle: number | null = null;
  if (runningLooms.length > 0 && idleLooms.length > 0) {
    const lastRunning = dots[runningLooms.length - 1];
    const firstIdle = dots[runningLooms.length];
    if (lastRunning && firstIdle) {
      splitAngle = (lastRunning.angle + firstIdle.angle) / 2;
    }
  }

  return { dots, innerRadius, outerRadius, splitAngle };
}

export const LoomHemicycleChart: React.FC<LoomHemicycleChartProps> = ({
  looms,
  manufacturingUnits,
  onNavigate,
}) => {
  const [selectedUnit, setSelectedUnit] = useState<'ALL' | ManufacturingUnit>('ALL');
  const [activeLoomId, setActiveLoomId] = useState<string | null>(null);

  const unitConfigByKey = useMemo(() => {
    const map = new Map<ManufacturingUnit, ManufacturingUnitConfig>();
    for (const cfg of manufacturingUnits) {
      map.set(cfg.unitKey, cfg);
    }
    return map;
  }, [manufacturingUnits]);

  const unitSummaries = useMemo(() => {
    return manufacturingUnits
      .map((cfg) => {
        const unitLooms = looms.filter((l) => l.unit === cfg.unitKey);
        const running = unitLooms.filter((l) => isLoomRunning(l.status)).length;
        const idle = unitLooms.length - running;
        return {
          unitKey: cfg.unitKey,
          unitCode: cfg.unitCode,
          plantName: cfg.plantName,
          total: unitLooms.length,
          running,
          idle,
          pct: unitLooms.length > 0 ? Math.round((running / unitLooms.length) * 100) : 0,
        };
      })
      .filter((u) => u.total > 0);
  }, [looms, manufacturingUnits]);

  // Reset unit filter if the currently selected unit has no looms
  const effectiveUnit: 'ALL' | ManufacturingUnit =
    selectedUnit !== 'ALL' && !unitSummaries.some((u) => u.unitKey === selectedUnit)
      ? 'ALL'
      : selectedUnit;

  const scopedLooms = useMemo(() => {
    if (effectiveUnit === 'ALL') return looms;
    return looms.filter((l) => l.unit === effectiveUnit);
  }, [looms, effectiveUnit]);

  const { runningLooms, idleLooms, statusCounts } = useMemo(() => {
    const running: LoomRecord[] = [];
    const idle: LoomRecord[] = [];
    let pureIdle = 0;
    let beamChange = 0;
    let maintenance = 0;

    for (const loom of scopedLooms) {
      if (isLoomRunning(loom.status)) {
        running.push(loom);
      } else {
        idle.push(loom);
        if (loom.status === 'Beam Change') beamChange += 1;
        else if (loom.status === 'Maintenance') maintenance += 1;
        else pureIdle += 1;
      }
    }

    running.sort(compareLoomNaturally);
    idle.sort(compareLoomNaturally);

    return {
      runningLooms: running,
      idleLooms: idle,
      statusCounts: { pureIdle, beamChange, maintenance },
    };
  }, [scopedLooms]);

  const totalCount = scopedLooms.length;
  const runningCount = runningLooms.length;
  const idleCount = idleLooms.length;
  const utilizationPct =
    totalCount > 0 ? Math.round((runningCount / totalCount) * 100) : 0;
  const idlePct = totalCount > 0 ? 100 - utilizationPct : 0;

  const { dots, innerRadius, outerRadius, splitAngle } = useMemo(
    () => buildHemicycleDots(runningLooms, idleLooms),
    [runningLooms, idleLooms]
  );

  const inspectedLoom = useMemo(() => {
    if (!activeLoomId) return null;
    return scopedLooms.find((l) => l.id === activeLoomId) || null;
  }, [activeLoomId, scopedLooms]);

  const idleBreakdownText = useMemo(() => {
    const parts: string[] = [];
    if (statusCounts.pureIdle > 0) parts.push(`${statusCounts.pureIdle} Idle`);
    if (statusCounts.beamChange > 0) parts.push(`${statusCounts.beamChange} Beam Change`);
    if (statusCounts.maintenance > 0) parts.push(`${statusCounts.maintenance} Maintenance`);
    return parts.join(' · ');
  }, [statusCounts]);

  const selectedUnitLabel =
    effectiveUnit === 'ALL'
      ? `All ${unitSummaries.length || 7} Manufacturing Units`
      : unitConfigByKey.get(effectiveUnit)?.plantName || effectiveUnit;

  return (
    <section
      aria-label="Loom Management floor status hemicycle"
      className="arcline-surface overflow-hidden"
    >
      {/* Header Row */}
      <div className="px-6 py-4 border-b border-[#D8E0EE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[#14204A]">
            Loom Floor Live Status
          </h2>
          <p className="text-xs text-[#5C6B8A] mt-0.5">
            Hemicycle dot plot across registered looms · {selectedUnitLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {unitSummaries.length > 1 && (
            <div
              role="tablist"
              aria-label="Filter hemicycle by manufacturing unit"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#F4F2EC] border border-[#D8E0EE]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveUnit === 'ALL'}
                onClick={() => {
                  setSelectedUnit('ALL');
                  setActiveLoomId(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveUnit === 'ALL'
                    ? 'bg-white text-[#14204A] shadow-xs'
                    : 'text-[#5C6B8A] hover:text-[#14204A]'
                }`}
              >
                All ({looms.length})
              </button>
              {unitSummaries.map((u) => (
                <button
                  key={u.unitKey}
                  type="button"
                  role="tab"
                  aria-selected={effectiveUnit === u.unitKey}
                  title={`${u.plantName}: ${u.running} running, ${u.idle} idle`}
                  onClick={() => {
                    setSelectedUnit(u.unitKey);
                    setActiveLoomId(null);
                  }}
                  className={`px-2 py-1 text-[11px] font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveUnit === u.unitKey
                      ? 'bg-white text-[#14204A] shadow-xs'
                      : 'text-[#5C6B8A] hover:text-[#14204A]'
                  }`}
                >
                  {u.unitCode}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate('looms')}
            className="btn-secondary px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
          >
            Open Loom Floor
            <ArrowRight className="w-3.5 h-3.5 text-[#C8102E]" />
          </button>
        </div>
      </div>

      {/* Empty State */}
      {looms.length === 0 ? (
        <div className="p-8 flex flex-col items-center text-center space-y-4">
          <svg
            viewBox={`0 0 ${SVG_WIDTH} 210`}
            className="w-full max-w-[380px] h-auto"
            aria-hidden="true"
          >
            <path
              d="M 88 190 A 192 192 0 0 1 472 190"
              fill="none"
              stroke="#D8E0EE"
              strokeWidth="1.5"
              strokeDasharray="4 6"
            />
            <path
              d="M 134 190 A 146 146 0 0 1 426 190"
              fill="none"
              stroke="#D8E0EE"
              strokeWidth="1.5"
              strokeDasharray="4 6"
            />
            <line x1="72" y1="190" x2="488" y2="190" stroke="#D8E0EE" strokeWidth="1" />
            <text
              x={CX}
              y={166}
              textAnchor="middle"
              className="fill-[#8A96B3] font-mono text-2xl font-semibold"
            >
              0 Looms
            </text>
          </svg>
          <div className="max-w-md space-y-1">
            <div className="text-sm font-medium text-[#14204A]">
              No looms registered yet
            </div>
            <p className="text-xs text-[#5C6B8A] leading-relaxed">
              Add powerlooms in Loom Management to monitor live running (green) and idle (red) capacity across your 7 manufacturing houses.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('looms')}
            className="btn-primary px-4 py-2 text-xs"
          >
            Register First Loom
          </button>
        </div>
      ) : (
        /* Populated 2-Column Split: Hemicycle Visualization + Breakdown Panel */
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#D8E0EE]">
          {/* Left: Hemicycle Semicircular Dot Plot */}
          <div className="lg:col-span-7 p-6 flex flex-col justify-between gap-4">
            <div className="w-full flex items-center justify-center">
              <svg
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                role="img"
                aria-label={`Loom status hemicycle showing ${runningCount} running looms in green and ${idleCount} idle looms in red out of ${totalCount} total looms (${utilizationPct}% utilization).`}
                className="w-full max-w-[540px] h-auto select-none overflow-visible"
              >
                {/* Subtle semicircular structural guides */}
                <path
                  d={`M ${CX - (outerRadius + 14)} ${CY} A ${outerRadius + 14} ${
                    outerRadius + 14
                  } 0 0 1 ${CX + (outerRadius + 14)} ${CY}`}
                  fill="none"
                  stroke="#E8EEF7"
                  strokeWidth="1"
                />
                <path
                  d={`M ${CX - Math.max(76, innerRadius - 18)} ${CY} A ${Math.max(
                    76,
                    innerRadius - 18
                  )} ${Math.max(76, innerRadius - 18)} 0 0 1 ${
                    CX + Math.max(76, innerRadius - 18)
                  } ${CY}`}
                  fill="none"
                  stroke="#E8EEF7"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <line
                  x1={CX - (outerRadius + 20)}
                  y1={CY + 14}
                  x2={CX + (outerRadius + 20)}
                  y2={CY + 14}
                  stroke="#D8E0EE"
                  strokeWidth="1"
                />

                {/* Radial divider between Running (Green) and Idle (Red) wedges */}
                {splitAngle !== null && (
                  <line
                    x1={CX + Math.max(78, innerRadius - 16) * Math.cos(splitAngle)}
                    y1={CY - Math.max(78, innerRadius - 16) * Math.sin(splitAngle)}
                    x2={CX + (outerRadius + 14) * Math.cos(splitAngle)}
                    y2={CY - (outerRadius + 14) * Math.sin(splitAngle)}
                    stroke="#D6D3CB"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                )}

                {/* Individual Loom Dots */}
                {dots.map((dot) => {
                  const isActive = activeLoomId === dot.loom.id;
                  const fillColor = dot.running ? '#6f9954' : '#DC2626';
                  const activeStroke = dot.running ? '#14532D' : '#7F1D1D';
                  const unitLabel =
                    unitConfigByKey.get(dot.loom.unit)?.unitCode || dot.loom.unit;
                  const stateLabel = dot.running
                    ? 'Running'
                    : dot.loom.status || 'Idle';

                  return (
                    <g
                      key={dot.loom.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Loom ${dot.loom.loomNumber} (${unitLabel}) — ${stateLabel}${
                        dot.loom.runningQuality
                          ? `, Quality: ${dot.loom.runningQuality}`
                          : ''
                      }`}
                      onMouseEnter={() => setActiveLoomId(dot.loom.id)}
                      onFocus={() => setActiveLoomId(dot.loom.id)}
                      onMouseLeave={() =>
                        setActiveLoomId((prev) =>
                          prev === dot.loom.id ? null : prev
                        )
                      }
                      onBlur={() =>
                        setActiveLoomId((prev) =>
                          prev === dot.loom.id ? null : prev
                        )
                      }
                      onClick={() => onNavigate('looms')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onNavigate('looms');
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {isActive && (
                        <circle
                          cx={dot.x}
                          cy={dot.y}
                          r={dot.r + 3.5}
                          fill={dot.running ? 'rgba(22, 163, 74, 0.16)' : 'rgba(220, 38, 38, 0.16)'}
                          stroke={activeStroke}
                          strokeWidth="1.25"
                        />
                      )}
                      <circle
                        cx={dot.x}
                        cy={dot.y}
                        r={isActive ? dot.r + 1.2 : dot.r}
                        fill={fillColor}
                        stroke="#FFFFFF"
                        strokeWidth={dot.r >= 6 ? 1.2 : 0.75}
                        style={{
                          transition: 'opacity 150ms cubic-bezier(0.16, 1, 0.3, 1)',
                          opacity: activeLoomId && !isActive ? 0.55 : 1,
                        }}
                      />
                    </g>
                  );
                })}

                {/* Center Focal Readout inside the Semicircular Arch */}
                <text
                  x={CX}
                  y={CY - 44}
                  textAnchor="middle"
                  className="fill-[#1B2A5E] font-mono font-semibold"
                  style={{ fontSize: '34px', fontVariantNumeric: 'tabular-nums' }}
                >
                  {utilizationPct}%
                </text>
                <text
                  x={CX}
                  y={CY - 22}
                  textAnchor="middle"
                  className="fill-[#44537A] font-medium"
                  style={{ fontSize: '12px' }}
                >
                  Running Capacity
                </text>
                <text
                  x={CX}
                  y={CY - 4}
                  textAnchor="middle"
                  className="fill-[#5C6B8A] font-mono"
                  style={{ fontSize: '11px', fontVariantNumeric: 'tabular-nums' }}
                >
                  {runningCount} running · {idleCount} idle of {totalCount}
                </text>

                {/* Left / Right Baseline Anchors */}
                <text
                  x={CX - (outerRadius + 14)}
                  y={CY + 28}
                  textAnchor="start"
                  className="fill-[#6f9954] font-mono font-medium"
                  style={{ fontSize: '11px', fontVariantNumeric: 'tabular-nums' }}
                >
                  Running ({runningCount})
                </text>
                <text
                  x={CX + (outerRadius + 14)}
                  y={CY + 28}
                  textAnchor="end"
                  className="fill-[#B91C1C] font-mono font-medium"
                  style={{ fontSize: '11px', fontVariantNumeric: 'tabular-nums' }}
                >
                  Idle ({idleCount})
                </text>
              </svg>
            </div>

            {/* Live Inspected Loom Bar (Zero Floating Clipping, Accessible Text) */}
            <div className="pt-3 border-t border-[#E8EEF7] min-h-[46px] flex flex-wrap items-center justify-between gap-2 text-xs">
              {inspectedLoom ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                    <span className="font-mono font-semibold text-[#14204A] tabular-nums">
                      Loom {inspectedLoom.loomNumber}
                    </span>
                    <span aria-hidden="true" className="text-[#8A96B3]">
                      ·
                    </span>
                    <span className="text-[#44537A]">
                      {unitConfigByKey.get(inspectedLoom.unit)?.plantName ||
                        inspectedLoom.unit}
                    </span>
                    <span aria-hidden="true" className="text-[#8A96B3]">
                      ·
                    </span>
                    <span
                      className={`font-semibold ${
                        isLoomRunning(inspectedLoom.status)
                          ? 'text-[#6f9954]'
                          : 'text-[#B91C1C]'
                      }`}
                    >
                      {isLoomRunning(inspectedLoom.status)
                        ? 'Running'
                        : inspectedLoom.status || 'Idle'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#5C6B8A]">
                    {inspectedLoom.runningQuality && (
                      <span>
                        Quality:{' '}
                        <span className="text-[#14204A] font-medium">
                          {inspectedLoom.runningQuality}
                        </span>
                        {inspectedLoom.runningQualityShade
                          ? ` (${inspectedLoom.runningQualityShade})`
                          : ''}
                      </span>
                    )}
                    {inspectedLoom.beamNumber && (
                      <>
                        <span aria-hidden="true" className="text-[#8A96B3]">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          Beam {inspectedLoom.beamNumber}
                        </span>
                      </>
                    )}
                    {inspectedLoom.dayShiftOperator && (
                      <>
                        <span aria-hidden="true" className="text-[#8A96B3]">
                          ·
                        </span>
                        <span>Op: {inspectedLoom.dayShiftOperator}</span>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[#5C6B8A]">
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full bg-[#6f9954] inline-block shrink-0"
                      />
                      <span className="text-[#14204A] font-medium">Running</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full bg-[#DC2626] inline-block shrink-0"
                      />
                      <span className="text-[#14204A] font-medium">Idle / Halted</span>
                    </span>
                  </div>
                  <span>Hover or focus any dot to inspect loom details</span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Structured Running vs Idle Summary & Per-Unit Utilization */}
          <div className="lg:col-span-5 divide-y divide-[#D8E0EE] flex flex-col">
            {/* Running vs Idle Numerical Split */}
            <div className="grid grid-cols-2 divide-x divide-[#D8E0EE]">
              <div className="p-5 space-y-1">
                <div className="text-xs font-medium text-[#6f9954]">
                  Running Looms
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-semibold font-mono tabular-nums text-[#14204A]">
                    {runningCount}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#6f9954]">
                    {utilizationPct}%
                  </span>
                </div>
                <div className="text-[11px] text-[#5C6B8A]">
                  Actively weaving on floor
                </div>
              </div>

              <div className="p-5 space-y-1">
                <div className="text-xs font-medium text-[#B91C1C]">
                  Idle / Halted
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-semibold font-mono tabular-nums text-[#14204A]">
                    {idleCount}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#B91C1C]">
                    {idlePct}%
                  </span>
                </div>
                <div className="text-[11px] text-[#5C6B8A] truncate">
                  {idleBreakdownText || 'Zero looms idle'}
                </div>
              </div>
            </div>

            {/* Per-House Breakdown List */}
            <div className="p-5 flex-1 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#14204A]">
                  House Breakdown
                </span>
                <span className="text-[#5C6B8A] font-mono tabular-nums">
                  {unitSummaries.length}{' '}
                  {unitSummaries.length === 1 ? 'unit' : 'units'} active
                </span>
              </div>

              <div className="space-y-2.5">
                {unitSummaries.map((u) => {
                  const isSelected = effectiveUnit === u.unitKey;
                  const runWidthPct =
                    u.total > 0 ? (u.running / u.total) * 100 : 0;
                  return (
                    <button
                      key={u.unitKey}
                      type="button"
                      onClick={() => {
                        setSelectedUnit((prev) =>
                          prev === u.unitKey ? 'ALL' : u.unitKey
                        );
                        setActiveLoomId(null);
                      }}
                      className={`w-full text-left px-2.5 py-2 -mx-2.5 rounded-md transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#F4F2EC]'
                          : 'hover:bg-[#FAFBFD]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] font-semibold text-[#44537A] shrink-0">
                            {u.unitCode}
                          </span>
                          <span className="font-medium text-[#14204A] truncate">
                            {u.plantName}
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-[11px] shrink-0">
                          <span className="text-[#6f9954] font-semibold">
                            {u.running}
                          </span>
                          <span className="text-[#8A96B3] mx-0.5">/</span>
                          <span className="text-[#B91C1C] font-semibold">
                            {u.idle}
                          </span>
                          <span className="text-[#5C6B8A] ml-1.5">
                            ({u.pct}%)
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#DC2626]/20 overflow-hidden flex">
                        <div
                          className="h-full bg-[#6f9954]"
                          style={{ width: `${runWidthPct}%` }}
                        />
                        {u.idle > 0 && (
                          <div
                            className="h-full bg-[#DC2626]"
                            style={{ width: `${100 - runWidthPct}%` }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
