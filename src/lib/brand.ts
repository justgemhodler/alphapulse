/** Logos for coins/DEXes shown as identifiers (CoinGecko-hosted images). */

export const COIN_LOGOS = {
  bitcoin: "https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png?1696501400",
  solana: "https://coin-images.coingecko.com/coins/images/4128/large/solana.png?1718769756",
} as const;

export interface DexMeta {
  /** Display name, e.g. "Raydium CLMM". */
  name: string;
  /** Compact name for dense rows, e.g. "Raydium". */
  short: string;
  logo: string | null;
  /** Accent used for the badge ring. */
  color: string;
}

const LOGO = {
  pump: "https://coin-images.coingecko.com/coins/images/67164/large/pump.jpg?1751949376",
  raydium: "https://coin-images.coingecko.com/coins/images/13928/large/PSigc4ie_400x400.jpg?1696513668",
  meteora: "https://coin-images.coingecko.com/coins/images/69110/large/meteora.png?1757517561",
  orca: "https://coin-images.coingecko.com/coins/images/17547/large/Orca_Logo.png?1696517083",
  bonk: "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587",
  jupiter: "https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489",
  phoenix: "https://coin-images.coingecko.com/coins/images/52760/large/PNGlogo200x200.png?1734247590",
  lifinity: "https://coin-images.coingecko.com/coins/images/25406/large/LFNTY_s.png?1696524537",
};

const EXACT: Record<string, DexMeta> = {
  "pump-fun": { name: "Pump.fun", short: "Pump.fun", logo: LOGO.pump, color: "#54d38b" },
  pumpswap: { name: "PumpSwap", short: "PumpSwap", logo: LOGO.pump, color: "#54d38b" },
  raydium: { name: "Raydium", short: "Raydium", logo: LOGO.raydium, color: "#7b61ff" },
  "raydium-clmm": { name: "Raydium CLMM", short: "Raydium", logo: LOGO.raydium, color: "#7b61ff" },
  "raydium-cp": { name: "Raydium CPMM", short: "Raydium", logo: LOGO.raydium, color: "#7b61ff" },
  "raydium-launchlab": { name: "LaunchLab", short: "LaunchLab", logo: LOGO.raydium, color: "#7b61ff" },
  meteora: { name: "Meteora DLMM", short: "Meteora", logo: LOGO.meteora, color: "#f97316" },
  "meteora-dbc": { name: "Meteora DBC", short: "Meteora", logo: LOGO.meteora, color: "#f97316" },
  "meteora-damm-v2": { name: "Meteora DAMM", short: "Meteora", logo: LOGO.meteora, color: "#f97316" },
  orca: { name: "Orca", short: "Orca", logo: LOGO.orca, color: "#facc15" },
  "letsbonk-fun": { name: "LetsBonk", short: "LetsBonk", logo: LOGO.bonk, color: "#f59e0b" },
  phoenix: { name: "Phoenix", short: "Phoenix", logo: LOGO.phoenix, color: "#fb7185" },
  lifinity: { name: "Lifinity", short: "Lifinity", logo: LOGO.lifinity, color: "#a78bfa" },
};

const titleCase = (id: string) => id.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function dexMeta(dexId: string): DexMeta {
  if (EXACT[dexId]) return EXACT[dexId];
  const prefix = Object.keys(EXACT).find((k) => dexId.startsWith(`${k}-`) || dexId.startsWith(k.split("-")[0]));
  if (prefix) return { ...EXACT[prefix], name: titleCase(dexId) };
  if (dexId.includes("jup")) return { name: titleCase(dexId), short: "Jupiter", logo: LOGO.jupiter, color: "#22d3ee" };
  return { name: titleCase(dexId), short: titleCase(dexId), logo: null, color: "#8b5cf6" };
}

/** Compact age like gmgn/axiom: 42s, 7m, 3h, 12d, 4mo, 2y. */
export function compactAge(createdAt: string | null, now: number): string | null {
  if (!createdAt || !now) return null;
  const s = Math.max(0, (now - Date.parse(createdAt)) / 1000);
  if (!Number.isFinite(s)) return null;
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 86_400 * 60) return `${Math.floor(s / 86_400)}d`;
  if (s < 86_400 * 365) return `${Math.floor(s / (86_400 * 30))}mo`;
  return `${Math.floor(s / (86_400 * 365))}y`;
}
