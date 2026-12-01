"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";

export interface WatchlistItem {
  mint: string;
  symbol: string;
  name: string;
  imageUrl?: string | null;
  addedAt: number;
}

export interface ProofRecord {
  signature: string;
  hash: string;
  mintCount: number;
  wallet: string;
  createdAt: number;
}

interface WatchlistState {
  items: WatchlistItem[];
  proofs: ProofRecord[];
}

const STORAGE_KEY = "alphapulse:watchlist:v1";
const EMPTY: WatchlistState = { items: [], proofs: [] };

/* A tiny localStorage-backed external store (safe in private mode / SSR). */
let state: WatchlistState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load(): WatchlistState {
  if (loaded) return state;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WatchlistState>;
      state = {
        items: Array.isArray(parsed.items) ? parsed.items : [],
        proofs: Array.isArray(parsed.proofs) ? parsed.proofs : [],
      };
    }
  } catch {
    state = EMPTY;
  }
  return state;
}

function write(next: WatchlistState) {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — keep in memory */
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      loaded = false;
      load();
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

interface WatchlistContextValue extends WatchlistState {
  has: (mint: string) => boolean;
  toggle: (item: Omit<WatchlistItem, "addedAt">) => void;
  remove: (mint: string) => void;
  clear: () => void;
  addProof: (proof: ProofRecord) => void;
}

const WatchlistContext = createContext<WatchlistContextValue | null>(null);

export function WatchlistProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(subscribe, load, () => EMPTY);

  const has = useCallback((mint: string) => snapshot.items.some((i) => i.mint === mint), [snapshot.items]);

  const toggle = useCallback((item: Omit<WatchlistItem, "addedAt">) => {
    const current = load();
    const exists = current.items.some((i) => i.mint === item.mint);
    write({
      ...current,
      items: exists ? current.items.filter((i) => i.mint !== item.mint) : [...current.items, { ...item, addedAt: Date.now() }],
    });
  }, []);

  const remove = useCallback((mint: string) => {
    const current = load();
    write({ ...current, items: current.items.filter((i) => i.mint !== mint) });
  }, []);

  const clear = useCallback(() => {
    const current = load();
    write({ ...current, items: [] });
  }, []);

  const addProof = useCallback((proof: ProofRecord) => {
    const current = load();
    write({ ...current, proofs: [proof, ...current.proofs].slice(0, 10) });
  }, []);

  const value = useMemo<WatchlistContextValue>(
    () => ({ ...snapshot, has, toggle, remove, clear, addProof }),
    [snapshot, has, toggle, remove, clear, addProof],
  );

  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) throw new Error("useWatchlist must be used inside <WatchlistProvider>");
  return ctx;
}
