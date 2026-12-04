import { NextResponse, type NextRequest } from "next/server";
import { parseExtensions, type MintSafety } from "@/lib/mintSafety";
import { mainnetRpc, RpcError } from "@/lib/server/solanaRpc";
import { BASE58_RE } from "@/lib/watchlistCanonical";

/**
 * GET /api/solana/mint/<mint> → mint & freeze authority, supply and Token-2022 extensions,
 * read straight from the mint account on Solana mainnet (jsonParsed getAccountInfo).
 * Cached in memory for 5 minutes per mint.
 */

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_LIMIT = 1_000;

const cache = new Map<string, { value: MintSafety; expires: number }>();

interface AccountInfoResult {
  value: {
    owner: string;
    data: { parsed?: { type?: string; info?: Record<string, unknown> } } | [string, string];
  } | null;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_RE.test(mint)) return NextResponse.json({ error: "Invalid mint address" }, { status: 400 });

  const hit = cache.get(mint);
  if (hit && hit.expires > Date.now()) return NextResponse.json(hit.value, { headers: { "x-cache": "HIT" } });

  try {
    const result = await mainnetRpc<AccountInfoResult>("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
    const account = result?.value;
    if (!account) return NextResponse.json({ error: "Mint account not found" }, { status: 404 });
    if (account.owner !== TOKEN_PROGRAM && account.owner !== TOKEN_2022_PROGRAM) {
      return NextResponse.json({ error: "Not an SPL token mint" }, { status: 422 });
    }
    const parsed = Array.isArray(account.data) ? null : account.data.parsed;
    if (!parsed || parsed.type !== "mint" || !parsed.info) {
      return NextResponse.json({ error: "Not an SPL token mint" }, { status: 422 });
    }
    const info = parsed.info;
    const is2022 = account.owner === TOKEN_2022_PROGRAM;
    const value: MintSafety = {
      mint,
      program: is2022 ? "token-2022" : "spl-token",
      mintAuthority: typeof info.mintAuthority === "string" ? info.mintAuthority : null,
      freezeAuthority: typeof info.freezeAuthority === "string" ? info.freezeAuthority : null,
      supply: typeof info.supply === "string" ? info.supply : "0",
      decimals: typeof info.decimals === "number" ? info.decimals : 0,
      extensions: is2022 ? parseExtensions(info.extensions) : null,
      checkedAt: Date.now(),
    };
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
    cache.set(mint, { value, expires: Date.now() + CACHE_TTL_MS });
    return NextResponse.json(value, { headers: { "x-cache": "MISS" } });
  } catch (err) {
    const status = err instanceof RpcError ? err.status : 502;
    return NextResponse.json({ error: err instanceof Error ? err.message : "RPC request failed" }, { status });
  }
}
