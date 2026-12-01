"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Activity, Landmark, ScanSearch } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";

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

        <ConnectButton />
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
