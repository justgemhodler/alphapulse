import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { BASE58_RE, canonicalWatchlistPayload, HASH_RE, type StoredCoin, type StoredWatchlist } from "@/lib/watchlistCanonical";

/**
 * Minimal content-addressed watchlist store (JSON file).
 * Key = SHA-256 of the canonical mint list, so entries are self-verifying: the server
 * recomputes the hash and rejects mismatches. Set WATCHLIST_DATA_DIR to a persistent volume in production.
 */
const DATA_DIR = process.env.WATCHLIST_DATA_DIR || path.join(process.cwd(), ".data");
const FILE = path.join(DATA_DIR, "watchlists.json");
const MAX_ENTRIES = 20_000;
const MAX_COINS = 100;

type DB = Record<string, StoredWatchlist>;
let cache: DB | null = null;
let writing: Promise<void> = Promise.resolve();

async function readDb(): Promise<DB> {
  if (cache) return cache;
  try {
    cache = JSON.parse(await readFile(FILE, "utf8")) as DB;
  } catch {
    cache = {};
  }
  return cache;
}

async function persist(db: DB) {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(db));
  await rename(tmp, FILE);
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "");

export function hashMints(mints: string[]): string {
  return createHash("sha256").update(canonicalWatchlistPayload(mints)).digest("hex");
}

export function sanitizeCoins(input: unknown): StoredCoin[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_COINS) return null;
  const coins: StoredCoin[] = [];
  for (const c of input) {
    if (!c || typeof c !== "object") return null;
    const o = c as Record<string, unknown>;
    const mint = text(o.mint, 64);
    if (!mint) return null;
    const image = text(o.imageUrl, 400);
    coins.push({ mint, symbol: text(o.symbol, 16) || mint.slice(0, 4), label: text(o.label, 64), imageUrl: /^https:\/\//.test(image) ? image : null });
  }
  return coins;
}

export async function saveWatchlist(hash: string, walletRaw: unknown, coinsRaw: unknown): Promise<StoredWatchlist> {
  if (!HASH_RE.test(hash)) throw new Error("Invalid hash");
  const coins = sanitizeCoins(coinsRaw);
  if (!coins) throw new Error(`Provide 1–${MAX_COINS} coins with a mint each`);
  if (hashMints(coins.map((c) => c.mint)) !== hash) throw new Error("Hash does not match the coin list");
  const wallet = typeof walletRaw === "string" && BASE58_RE.test(walletRaw) ? walletRaw : null;

  const entry: StoredWatchlist = { hash, wallet, coins, createdAt: Date.now() };
  writing = writing.then(async () => {
    const db = await readDb();
    db[hash] = { ...entry, createdAt: db[hash]?.createdAt ?? entry.createdAt };
    const keys = Object.keys(db);
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => db[a].createdAt - db[b].createdAt).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete db[k]);
    }
    await persist(db);
  });
  await writing;
  return entry;
}

export async function getWatchlist(hash: string): Promise<StoredWatchlist | null> {
  if (!HASH_RE.test(hash)) return null;
  return (await readDb())[hash] ?? null;
}
