import { NextResponse, type NextRequest } from "next/server";

/**
 * Server-side Solana mainnet JSON-RPC proxy (Alchemy).
 *
 * The browser's web3.js Connection points at /api/solana/rpc, so the Alchemy key in
 * SOLANA_MAINNET_RPC_URL never ships to the client. Only read-only methods the wallet
 * scanner needs are forwarded — no transaction submission, no heavy scans.
 */

const ALLOWED_METHODS = new Set([
  "getBalance",
  "getTokenAccountsByOwner",
  "getAccountInfo",
  "getMultipleAccounts",
  "getTokenAccountBalance",
  "getTokenSupply",
  "getSlot",
  "getHealth",
  "getVersion",
  "getGenesisHash",
  "getAssetsByOwner",
]);
const MAX_BODY_BYTES = 16_384;
const MAX_BATCH = 10;

interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: unknown;
}

function upstreamUrl(): string | null {
  if (process.env.SOLANA_MAINNET_RPC_URL) return process.env.SOLANA_MAINNET_RPC_URL;
  if (process.env.ALCHEMY_API_KEY) return `https://solana-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`;
  return null;
}

function rpcError(id: RpcRequest["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json(rpcError(null, -32600, "Request too large"), { status: 413 });
  }

  let body: RpcRequest | RpcRequest[];
  try {
    body = JSON.parse(raw) as RpcRequest | RpcRequest[];
  } catch {
    return NextResponse.json(rpcError(null, -32700, "Parse error"), { status: 400 });
  }

  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > MAX_BATCH) {
    return NextResponse.json(rpcError(null, -32600, "Invalid batch size"), { status: 400 });
  }
  const blocked = calls.find((c) => !c.method || !ALLOWED_METHODS.has(c.method));
  if (blocked) {
    return NextResponse.json(rpcError(blocked.id, -32601, `Method not allowed: ${blocked.method ?? "unknown"}`), { status: 403 });
  }

  const url = upstreamUrl();
  if (!url) {
    return NextResponse.json(rpcError(calls[0].id, -32000, "Mainnet RPC not configured (set SOLANA_MAINNET_RPC_URL)"), { status: 503 });
  }

  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upstream RPC error";
    return NextResponse.json(rpcError(calls[0].id, -32000, message), { status: 502 });
  }
}
