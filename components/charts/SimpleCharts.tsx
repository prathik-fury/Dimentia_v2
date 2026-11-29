'use client';

import { useState } from 'react';

export interface StackedSeries {
  key: string;
  label: string;
  color: string;
}

export interface StackedBucket {
  label: string;
  values: Record<string, number>;
}

export function StackedBarChart({
  data,
  series,
  height = 190,
  emptyMessage = 'No records in selected window.',
}: {
  data: StackedBucket[];
  series: StackedSeries[];
  height?: number;
  emptyMessage?: string;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const totals = data.map((bucket) =>
    series.reduce((sum, s) => sum + (bucket.values[s.key] ?? 0), 0)
  );
  const maxTotal = Math.max(1, ...totals);
  const hasAny = totals.some((t) => t > 0);

  if (!hasAny) {
    return (
      <div className="flex h-44 items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50/60 text-xs text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: s.color }} />
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      <div className="relative" style={{ height }}>
        <div className="flex h-full items-end gap-2 border-b border-slate-200 pb-6 pt-4">
          {data.map((bucket, idx) => {
            const total = totals[idx];
            const barHeightPct = total > 0 ? Math.max(6, (total / maxTotal) * 100) : 0;

            return (
              <div
                key={bucket.label + idx}
                className="group relative flex h-full flex-1 flex-col items-center justify-end"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                {hoveredIndex === idx && (
                  <div className="pointer-events-none absolute -top-2 z-20 -translate-y-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 shadow-sm whitespace-nowrap">
                    <div className="font-medium text-slate-900">{bucket.label}</div>
                    <div className="mt-1 space-y-0.5 tabular-nums">
                      {series.map((s) => (
                        <div key={s.key} className="flex items-center justify-between gap-3">
                          <span className="text-slate-500">{s.label}</span>
                          <span className="font-mono font-medium">{bucket.values[s.key] ?? 0}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  className="flex w-full max-w-[34px] flex-col-reverse overflow-hidden rounded-t transition-opacity group-hover:opacity-85"
                  style={{ height: `${barHeightPct}%` }}
                >
                  {series.map((s) => {
                    const count = bucket.values[s.key] ?? 0;
                    if (count === 0 || total === 0) return null;
                    const segPct = (count / total) * 100;
                    return (
                      <div
                        key={s.key}
                        style={{ height: `${segPct}%`, backgroundColor: s.color }}
                        title={`${s.label}: ${count}`}
                      />
                    );
                  })}
                </div>

                <span className="absolute -bottom-5 max-w-full truncate text-[11px] text-slate-500 tabular-nums">
                  {bucket.label.split(',')[0]}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export interface TrendPoint {
  label: string;
  value: number;
  meta?: string;
}

export function TrendLineChart({
  points,
  color = '#0f766e',
  unit = '',
  invertBetter = false,
  emptyMessage = 'Not enough sessions yet to plot a trend.',
}: {
  points: TrendPoint[];
  color?: string;
  unit?: string;
  invertBetter?: boolean;
  emptyMessage?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50/60 text-xs text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  const width = 520;
  const height = 160;
  const padX = 28;
  const padY = 20;

  const values = points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * (width - padX * 2);
    const normalized = (p.value - minVal) / span;
    const y = height - padY - normalized * (height - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full overflow-visible"
        role="img"
        aria-label="Trend line visualization"
      >
        <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="#e2e8f0" strokeDasharray="3 3" />
        <line x1={padX} y1={height / 2} x2={width - padX} y2={height / 2} stroke="#f1f5f9" />
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#e2e8f0" />

        <text x={4} y={padY + 4} className="fill-slate-400 font-mono text-[10px]">
          {maxVal}
          {unit}
        </text>
        <text x={4} y={height - padY + 4} className="fill-slate-400 font-mono text-[10px]">
          {minVal}
          {unit}
        </text>

        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {coords.map((c, idx) => (
          <g
            key={c.label + idx}
            onMouseEnter={() => setHovered(idx)}
            onMouseLeave={() => setHovered(null)}
            className="cursor-pointer"
          >
            <circle cx={c.x} cy={c.y} r={10} fill="transparent" />
            <circle
              cx={c.x}
              cy={c.y}
              r={hovered === idx ? 5 : 3.5}
              fill="#ffffff"
              stroke={color}
              strokeWidth="2"
            />
            <text
              x={c.x}
              y={height - 4}
              textAnchor="middle"
              className="fill-slate-500 text-[10px]"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>

      {hovered !== null && coords[hovered] && (
        <div className="mt-1 flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
          <span>
            <span className="font-medium text-slate-900">{coords[hovered].label}</span>
            {coords[hovered].meta ? ` · ${coords[hovered].meta}` : ''}
          </span>
          <span className="font-mono font-medium tabular-nums text-slate-900">
            {coords[hovered].value}
            {unit} {invertBetter ? '(lower moves = fewer retries)' : ''}
          </span>
        </div>
      )}
    </div>
  );
}

export function HorizontalDistribution({
  items,
}: {
  items: { label: string; count: number; color: string }[];
}) {
  const total = items.reduce((s, item) => s + item.count, 0);

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-700">{item.label}</span>
              <span className="font-mono text-slate-600 tabular-nums">
                {item.count} <span className="text-slate-400">({pct}%)</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-xs bg-slate-100">
              <div
                className="h-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: item.color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
