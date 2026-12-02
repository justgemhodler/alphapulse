"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Activity, Bookmark, Landmark, ScanSearch } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";
import { useWatchlist } from "./WatchlistProvider";
import { useHydrated } from "@/hooks/useHydrated";

// The wallet button reads browser-only wallet state; render it client-side only to avoid hydration mismatches.
const WalletMultiButton = dynamic(
  async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  { ssr: false, loading: () => <div className="h-9 w-[150px] rounded-lg bg-white/90" aria-hidden /> },
);

const NAV_LINKS = [
  { href: "/", label: "Screener", icon: Activity },
  { href: "/rwa", label: "RWA & Stocks", icon: Landmark },
  { href: "/scanner", label: "Wallet Scanner", icon: ScanSearch },
] as const;

/** Header watchlist entry: icon + name + live count, highlighted on /watchlist. */
function WatchlistLink({ pathname }: { pathname: string | null }) {
  const watchlist = useWatchlist();
  const hydrated = useHydrated();
  const items = hydrated ? watchlist.items : [];
  const isRestored = hydrated && watchlist.isRestored;
  const active = !!pathname?.startsWith("/watchlist");
  return (
    <Link
      href="/watchlist"
      className={cn(
        "relative inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors",
        active ? "border-violet-500/40 bg-violet-500/10 text-white" : "border-white/[0.08] bg-white/[0.02] text-zinc-300 hover:border-white/15 hover:text-white",
      )}
      aria-label={`Watchlist, ${items.length} tokens`}
      title={isRestored ? "Watchlist (synced with Solana Devnet)" : "Watchlist"}
    >
      <Bookmark className={cn("size-4", items.length > 0 ? "fill-violet-400/80 text-violet-300" : "")} />
      <span className="hidden sm:inline">Watchlist</span>
      <span className="rounded-full bg-white/10 px-1.5 py-px font-mono text-[11px] text-zinc-200">{items.length}</span>
      {isRestored && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-emerald-400 ring-2 ring-[#09090b]" aria-hidden />}
    </Link>
  );
}
function ActiveWatchlistLink() {
  return <WatchlistLink pathname={usePathname()} />;
}

function ConnectButton() {
  const { publicKey, connecting } = useWallet();
  return <WalletMultiButton>{!publicKey && !connecting ? "Connect Wallet ⚡" : undefined}</WalletMultiButton>;
}

/** Detail pages highlight their parent section. */
function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === "/") return pathname === "/" || pathname.startsWith("/token");
  if (href === "/rwa") return pathname.startsWith("/rwa") || pathname.startsWith("/asset");
  return pathname.startsWith(href);
}

function DesktopLinks({ pathname }: { pathname: string | null }) {
  return (
    <>
      {NAV_LINKS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            isActive(pathname, href) ? "text-white bg-white/[0.06]" : "text-zinc-400 hover:text-white",
          )}
        >
          {label}
        </Link>
      ))}
    </>
  );
}

function MobileLinks({ pathname }: { pathname: string | null }) {
  return (
    <>
      {NAV_LINKS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className={cn("flex flex-col items-center gap-1 py-2 text-[11px] font-medium", isActive(pathname, href) ? "text-white" : "text-zinc-500")}
        >
          <Icon className="size-4" />
          {label}
        </Link>
      ))}
    </>
  );
}

// usePathname() is request data: keep it inside a Suspense boundary (Cache Components).
function ActiveDesktopLinks() {
  return <DesktopLinks pathname={usePathname()} />;
}
function ActiveMobileLinks() {
  return <MobileLinks pathname={usePathname()} />;
}

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full border-b transition-colors duration-200",
        scrolled ? "border-white/[0.06] bg-[#09090b]/70 backdrop-blur-md" : "border-transparent",
      )}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0" aria-label="AlphaPulse home">
          <Logo size={30} />
        </Link>

        <nav className="hidden md:flex items-center gap-1" aria-label="Primary">
          <Suspense fallback={<DesktopLinks pathname={null} />}>
            <ActiveDesktopLinks />
          </Suspense>
        </nav>

        <div className="flex items-center gap-2">
          <Suspense fallback={<WatchlistLink pathname={null} />}>
            <ActiveWatchlistLink />
          </Suspense>
          <ConnectButton />
        </div>
      </div>

      {/* Mobile navigation */}
      <nav className="md:hidden border-t border-white/[0.06] bg-[#09090b]/80 backdrop-blur-md" aria-label="Primary mobile">
        <div className="mx-auto grid max-w-7xl grid-cols-3 px-2">
          <Suspense fallback={<MobileLinks pathname={null} />}>
            <ActiveMobileLinks />
          </Suspense>
        </div>
      </nav>
    </header>
  );
}
