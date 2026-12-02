"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { findLatestWatchlistMemo, resolveDigestFromBackend, type RestoredWatchlist } from "@/lib/solana";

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
  mode?: "full" | "digest";
}

/** Where the current watchlist came from when it was restored from Devnet. */
export interface RestoreMeta {
  signature: string;
  wallet: string;
  blockTime: number | null;
  mints: string[];
}

export type RemoteStatus =
  | { status: "idle" }
  | { status: "loading"; wallet: string }
  | { status: "none"; wallet: string }
  | { status: "error"; wallet: string; message: string }
  | { status: "found"; wallet: string; data: RestoredWatchlist };

interface WatchlistState {
  items: WatchlistItem[];
  proofs: ProofRecord[];
  restored: RestoreMeta | null;
}

const STORAGE_KEY = "alphapulse:watchlist:v1";
const EMPTY: WatchlistState = { items: [], proofs: [], restored: null };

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
        restored: parsed.restored && typeof parsed.restored === "object" ? parsed.restored : null,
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
  /** Latest committed watchlist found on Devnet for the connected wallet. */
  remote: RemoteStatus;
  /** Replace the local watchlist with the Devnet copy. */
  restoreFromDevnet: () => void;
  /** True when the current items exactly match the watchlist restored from Devnet. */
  isRestored: boolean;
  /** Record a fresh commit so the remote state reflects it without re-querying. */
  markCommitted: (data: RestoredWatchlist) => void;
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((m) => b.includes(m));

function applyRestore(data: RestoredWatchlist) {
  const current = load();
  const now = Date.now();
  write({
    ...current,
    items: data.coins.map((c, i) => ({ mint: c.mint, symbol: c.symbol, name: c.label, imageUrl: c.imageUrl ?? null, addedAt: now + i })),
    restored: { signature: data.signature, wallet: data.wallet, blockTime: data.blockTime, mints: data.coins.map((c) => c.mint) },
  });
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

  // ---- Devnet restore: on wallet connect, look up that wallet's latest ALPHAPULSE_WL_V1 memo ----
  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const owner = publicKey?.toBase58() ?? null;
  const [remoteState, setRemoteState] = useState<RemoteStatus>({ status: "idle" });

  useEffect(() => {
    if (!publicKey) return;
    let cancelled = false;
    const wallet = publicKey.toBase58();
    findLatestWatchlistMemo(connection, publicKey, { resolveDigest: resolveDigestFromBackend })
      .then((data) => {
        if (cancelled) return;
        if (!data) return setRemoteState({ status: "none", wallet });
        setRemoteState({ status: "found", wallet, data });
        const current = load();
        const mints = data.coins.map((c) => c.mint);
        // Auto-restore when nothing local would be lost (fresh browser / cleared storage).
        if (current.items.length === 0) applyRestore(data);
        else if (sameSet(current.items.map((i) => i.mint), mints) && current.restored?.signature !== data.signature) {
          write({ ...current, restored: { signature: data.signature, wallet, blockTime: data.blockTime, mints } });
        }
      })
      .catch((err: unknown) => !cancelled && setRemoteState({ status: "error", wallet, message: err instanceof Error ? err.message : "Devnet lookup failed" }));
    return () => {
      cancelled = true;
    };
  }, [publicKey, connection]);

  const remote = useMemo<RemoteStatus>(
    () => (!owner ? { status: "idle" } : remoteState.status !== "idle" && remoteState.wallet === owner ? remoteState : { status: "loading", wallet: owner }),
    [owner, remoteState],
  );

  const restoreFromDevnet = useCallback(() => {
    if (remote.status === "found") applyRestore(remote.data);
  }, [remote]);

  const markCommitted = useCallback((data: RestoredWatchlist) => {
    setRemoteState({ status: "found", wallet: data.wallet, data });
    const current = load();
    write({ ...current, restored: { signature: data.signature, wallet: data.wallet, blockTime: data.blockTime, mints: data.coins.map((c) => c.mint) } });
  }, []);

  const isRestored =
    !!snapshot.restored &&
    (!owner || snapshot.restored.wallet === owner) &&
    snapshot.items.length > 0 &&
    sameSet(snapshot.items.map((i) => i.mint), snapshot.restored.mints);

  const value = useMemo<WatchlistContextValue>(
    () => ({ ...snapshot, has, toggle, remove, clear, addProof, remote, restoreFromDevnet, isRestored, markCommitted }),
    [snapshot, has, toggle, remove, clear, addProof, remote, restoreFromDevnet, isRestored, markCommitted],
  );

  return <WatchlistContext.Provider value={value}>{children}</WatchlistContext.Provider>;
}

export function useWatchlist(): WatchlistContextValue {
  const ctx = useContext(WatchlistContext);
  if (!ctx) throw new Error("useWatchlist must be used inside <WatchlistProvider>");
  return ctx;
}
