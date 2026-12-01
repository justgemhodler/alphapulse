import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * AlphaPulse brand mark: a pulse line ending in a live signal dot, on the
 * violet gradient tile (#2F1791 → #6E49FF). Mirrors /public/logo.svg.
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const bg = `ap-bg-${uid}`;
  const sheen = `ap-sheen-${uid}`;
  const fg = `ap-fg-${uid}`;
  const glow = `ap-glow-${uid}`;

  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg" className={cn("shrink-0", className)} aria-hidden>
      <rect width="512" height="512" rx="112" fill={`url(#${bg})`} />
      <rect width="512" height="512" rx="112" fill={`url(#${sheen})`} />
      <rect x="2" y="2" width="508" height="508" rx="110" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="4" />
      <g transform="translate(13 -4)">
        <circle cx="392" cy="300" r="62" fill="#C4B5FD" fillOpacity="0.16" />
        <path
          d="M80 300H156L186 344L240 136L294 384L326 300H340"
          stroke={`url(#${fg})`}
          strokeWidth="42"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter={`url(#${glow})`}
        />
        <circle cx="392" cy="300" r="34" fill="#FFFFFF" filter={`url(#${glow})`} />
      </g>
      <defs>
        <linearGradient id={bg} x1="306" y1="540" x2="414" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2F1791" />
          <stop offset="1" stopColor="#6E49FF" />
        </linearGradient>
        <radialGradient id={sheen} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(150 70) rotate(52) scale(420 320)">
          <stop stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={fg} x1="80" y1="300" x2="360" y2="300" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="0.55" stopColor="#E9E3FF" />
          <stop offset="1" stopColor="#A897F7" />
        </linearGradient>
        <filter id={glow} x="0" y="0" width="512" height="512" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceAlpha" stdDeviation="9" result="blur" />
          <feOffset in="blur" dx="-3" dy="8" result="offset" />
          <feFlood floodColor="#0D0431" floodOpacity="0.5" />
          <feComposite in2="offset" operator="in" result="shadow" />
          <feGaussianBlur in="SourceAlpha" stdDeviation="14" result="glowBlur" />
          <feFlood floodColor="#C4B5FD" floodOpacity="0.35" />
          <feComposite in2="glowBlur" operator="in" result="glowFill" />
          <feMerge>
            <feMergeNode in="glowFill" />
            <feMergeNode in="shadow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
    </svg>
  );
}

/** Mark + "AlphaPulse" wordmark in Aeonik. */
export function Logo({ size = 28, className, textClassName }: { size?: number; className?: string; textClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      <span className={cn("font-heading text-lg font-bold leading-none tracking-tight text-white", textClassName)}>AlphaPulse</span>
    </span>
  );
}
