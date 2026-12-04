import type { TokenExtensionFlags } from "@/lib/riskEngine";

/** On-chain facts about an SPL / Token-2022 mint, read from its mint account on mainnet. */
export interface MintSafety {
  mint: string;
  program: "spl-token" | "token-2022";
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** Raw supply in base units (string to keep full precision). */
  supply: string;
  decimals: number;
  /** Token-2022 extension flags; null for classic SPL tokens. */
  extensions: TokenExtensionFlags | null;
  /** Unix ms when the account was read. */
  checkedAt: number;
}

export async function getMintSafety(mint: string, signal?: AbortSignal): Promise<MintSafety> {
  const res = await fetch(`/api/solana/mint/${encodeURIComponent(mint)}`, { signal });
  const body = (await res.json()) as MintSafety & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? `Mint lookup failed (${res.status})`);
  return body;
}

interface ParsedExtension {
  extension?: string;
  state?: Record<string, unknown> | null;
}

function feeBps(fee: unknown): number {
  const bps = (fee as { transferFeeBasisPoints?: unknown } | null)?.transferFeeBasisPoints;
  return typeof bps === "number" ? bps : 0;
}

/** Turns the jsonParsed Token-2022 `extensions` array into risk flags. */
export function parseExtensions(list: unknown): TokenExtensionFlags {
  const flags: TokenExtensionFlags = { permanentDelegate: false, transferHook: false, transferFeeBps: null, nonTransferable: false, defaultFrozen: false };
  if (!Array.isArray(list)) return flags;
  for (const ext of list as ParsedExtension[]) {
    const state = ext.state ?? {};
    switch (ext.extension) {
      case "permanentDelegate":
        flags.permanentDelegate = typeof state.delegate === "string" && state.delegate.length > 0;
        break;
      case "transferHook":
        flags.transferHook = typeof state.programId === "string" && state.programId.length > 0;
        break;
      case "transferFeeConfig": {
        const bps = Math.max(feeBps(state.olderTransferFee), feeBps(state.newerTransferFee));
        flags.transferFeeBps = bps > 0 ? bps : null;
        break;
      }
      case "nonTransferable":
        flags.nonTransferable = true;
        break;
      case "defaultAccountState":
        flags.defaultFrozen = state.accountState === "frozen";
        break;
    }
  }
  return flags;
}
