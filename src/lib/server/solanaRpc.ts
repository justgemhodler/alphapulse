/**
 * Server-only Solana mainnet JSON-RPC helper. Reads the configured Alchemy URL so the key
 * never reaches the browser.
 */

export const PUBLIC_MAINNET_RPC_URL = "https://api.mainnet-beta.solana.com";

/** The configured (keyed) mainnet RPC URL, or null when none is set. */
export function mainnetRpcUpstream(): string | null {
  if (process.env.SOLANA_MAINNET_RPC_URL) return process.env.SOLANA_MAINNET_RPC_URL;
  if (process.env.ALCHEMY_API_KEY) return `https://solana-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`;
  return null;
}

export class RpcError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

/** Single JSON-RPC call against mainnet (configured RPC, falling back to the public endpoint). */
export async function mainnetRpc<T>(method: string, params: unknown[], timeoutMs = 15_000): Promise<T> {
  const url = mainnetRpcUpstream() ?? PUBLIC_MAINNET_RPC_URL;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new RpcError(`RPC ${method} failed (${res.status})`, res.status === 429 ? 429 : 502);
  const body = (await res.json()) as { result?: T; error?: { message?: string } };
  if (body.error) throw new RpcError(body.error.message ?? `RPC ${method} error`);
  return body.result as T;
}
