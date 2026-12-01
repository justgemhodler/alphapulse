"use client";

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import type { PricePoint } from "@/lib/coingecko";
import { formatPrice } from "@/lib/utils";

const DEFAULT_HEIGHT = 190;
const PAD = { top: 12, right: 12, bottom: 24, left: 64 };
const LINE = "#A78BFA";

/** Three evenly spaced, rounded y-ticks across the domain. */
function yTicks(min: number, max: number): number[] {
  const step = (max - min) / 2;
  return [min, min + step, max];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Pick a tick interval so labels never crowd: hours → days → weeks → months. */
function timeTicks(t0: number, t1: number, innerW: number): { ticks: number[]; format: (t: number) => string } {
  const span = t1 - t0;
  const maxTicks = Math.max(2, Math.floor(innerW / 72));
  const ticks: number[] = [];

  if (span <= 2 * DAY) {
    const steps = [1, 2, 3, 4, 6, 12].map((h) => h * HOUR);
    const step = steps.find((s) => span / s <= maxTicks) ?? 12 * HOUR;
    const start = Math.ceil(t0 / step) * step;
    for (let t = start; t < t1; t += step) ticks.push(t);
    return { ticks, format: (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: span <= 6 * HOUR ? "2-digit" : undefined }) };
  }

  if (span <= 120 * DAY) {
    const steps = [1, 2, 3, 7, 14, 30].map((d) => d * DAY);
    const step = steps.find((s) => span / s <= maxTicks) ?? 30 * DAY;
    const d = new Date(t0);
    d.setHours(24, 0, 0, 0);
    for (let t = d.getTime(); t < t1; t += step) ticks.push(t);
    return { ticks, format: (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }) };
  }

  const monthStep = Math.max(1, Math.ceil(span / (30 * DAY) / maxTicks));
  const d = new Date(t0);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() + 1);
  for (; d.getTime() < t1; d.setMonth(d.getMonth() + monthStep)) ticks.push(d.getTime());
  return { ticks, format: (t) => new Date(t).toLocaleDateString("en-US", { month: "short", year: "2-digit" }) };
}

/**
 * Single-series price line for any period. Single series → no legend (the card title names it).
 * 2px line, recessive grid, crosshair + tooltip on hover.
 */
export function PriceChart({
  points,
  label = "Price (USD)",
  periodLabel = "7 days",
  height: HEIGHT = DEFAULT_HEIGHT,
}: {
  points: PricePoint[];
  label?: string;
  periodLabel?: string;
  height?: number;
}) {
  const gradientId = `price-area-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    if (points.length < 2 || width === 0) return null;
    const prices = points.map((p) => p.price);
    const t0 = points[0].t;
    const t1 = points[points.length - 1].t;
    let lo = Math.min(...prices);
    let hi = Math.max(...prices);
    // Enforce a minimum visible span (0.5% of price) so stable-value assets don't look jagged.
    const mid = (lo + hi) / 2;
    const minSpan = Math.abs(mid) * 0.005 || 1e-9;
    if (hi - lo < minSpan) {
      lo = mid - minSpan / 2;
      hi = mid + minSpan / 2;
    }
    const padY = (hi - lo) * 0.08;
    lo -= padY;
    hi += padY;

    const innerW = width - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0 || 1)) * innerW;
    const y = (p: number) => PAD.top + (1 - (p - lo) / (hi - lo)) * innerH;

    const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t).toFixed(1)},${y(p.price).toFixed(1)}`).join("");
    const area = `${line}L${x(t1).toFixed(1)},${PAD.top + innerH}L${x(t0).toFixed(1)},${PAD.top + innerH}Z`;

    return { x, y, line, area, lo, hi, innerH, timeTicks: timeTicks(t0, t1, innerW), ticks: yTicks(lo + padY, hi - padY) };
  }, [points, width, HEIGHT]);

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    if (!geo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left + PAD.left;
    let best = 0;
    let bestDist = Infinity;
    points.forEach((p, i) => {
      const dist = Math.abs(geo.x(p.t) - px);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setHover(best);
  };

  const first = points[0]?.price;
  const last = points[points.length - 1]?.price;
  const hp = hover !== null ? points[hover] : null;

  return (
    <div ref={wrapRef} className="relative w-full" style={{ height: HEIGHT }}>
      {points.length >= 2 && (
        <p className="sr-only">
          {label} over {periodLabel}: from {formatPrice(first)} to {formatPrice(last)}, low {formatPrice(Math.min(...points.map((p) => p.price)))}, high{" "}
          {formatPrice(Math.max(...points.map((p) => p.price)))}.
        </p>
      )}
      {geo && (
        <svg width={width} height={HEIGHT} role="img" aria-label={`${label}, last ${periodLabel}`} className="block overflow-visible">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={LINE} stopOpacity="0.22" />
              <stop offset="1" stopColor={LINE} stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Recessive grid + y labels */}
          {geo.ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={geo.y(v)} y2={geo.y(v)} stroke="rgba(255,255,255,0.06)" strokeDasharray="2 4" />
              <text x={PAD.left - 8} y={geo.y(v)} dy="0.32em" textAnchor="end" className="fill-zinc-500 font-mono text-[10px]">
                {formatPrice(v)}
              </text>
            </g>
          ))}

          {/* Time ticks (interval adapts to the span) */}
          {geo.timeTicks.ticks.map((t) => (
            <text key={t} x={geo.x(t)} y={HEIGHT - 6} textAnchor="middle" className="fill-zinc-500 font-mono text-[10px]">
              {geo.timeTicks.format(t)}
            </text>
          ))}

          <path d={geo.area} fill={`url(#${gradientId})`} />
          <path d={geo.line} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {/* Last-value marker */}
          <circle cx={geo.x(points[points.length - 1].t)} cy={geo.y(last)} r={4} fill={LINE} stroke="#111114" strokeWidth={2} />

          {/* Crosshair */}
          {hp && (
            <g pointerEvents="none">
              <line x1={geo.x(hp.t)} x2={geo.x(hp.t)} y1={PAD.top} y2={PAD.top + geo.innerH} stroke="rgba(255,255,255,0.25)" strokeWidth={1} />
              <circle cx={geo.x(hp.t)} cy={geo.y(hp.price)} r={5} fill={LINE} stroke="#111114" strokeWidth={2} />
            </g>
          )}

          {/* Hit area larger than the line */}
          <rect
            x={PAD.left}
            y={0}
            width={Math.max(0, width - PAD.left - PAD.right)}
            height={HEIGHT}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}

      {geo && hp && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-lg border border-white/10 bg-[#16161a]/95 px-2.5 py-1.5 text-xs shadow-xl backdrop-blur"
          style={{
            left: Math.min(Math.max(geo.x(hp.t) - 70, 0), Math.max(0, width - 140)),
            width: 140,
          }}
        >
          <div className="text-zinc-500">
            {points[points.length - 1].t - points[0].t > 120 * DAY
              ? new Date(hp.t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
              : new Date(hp.t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
          </div>
          <div className="font-mono font-semibold text-white">{formatPrice(hp.price)}</div>
        </div>
      )}
    </div>
  );
}
