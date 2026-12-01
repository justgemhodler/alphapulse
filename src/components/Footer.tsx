import { Logo } from "./Logo";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2">
          <Logo size={22} textClassName="text-sm text-zinc-300" />
          <span>· Long Tail: A Solana Hackathon</span>
        </div>
        <p>
          Market data by{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="text-zinc-300 hover:text-white">
            CoinGecko API
          </a>{" "}
          · Not financial advice.
        </p>
      </div>
    </footer>
  );
}
