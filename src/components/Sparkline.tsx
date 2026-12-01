/** Tiny 7-day trend line for table rows. Paired with a % label so color is never the only cue. */
export function Sparkline({ prices, change, width = 104, height = 30 }: { prices: number[]; change?: number | null; width?: number; height?: number }) {
  if (prices.length < 2) return <span className="text-zinc-600">—</span>;
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  const span = hi - lo || Math.abs(hi) * 0.001 || 1;
  const pad = 3;
  const step = (width - pad * 2) / (prices.length - 1);
  const d = prices
    .map((p, i) => `${i === 0 ? "M" : "L"}${(pad + i * step).toFixed(1)},${(pad + (1 - (p - lo) / span) * (height - pad * 2)).toFixed(1)}`)
    .join("");
  const trend = change ?? prices[prices.length - 1] - prices[0];
  const stroke = trend > 0 ? "#10B981" : trend < 0 ? "#EF4444" : "#A1A1AA";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="inline-block align-middle" aria-hidden>
      <path d={d} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
