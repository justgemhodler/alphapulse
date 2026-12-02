import { NextResponse, type NextRequest } from "next/server";
import { saveWatchlist } from "@/lib/server/watchlistStore";

/** POST { hash, wallet, coins[] } → stores the watchlist behind its (verified) SHA-256. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (raw.length > 32_000) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  try {
    const body = JSON.parse(raw) as { hash?: unknown; wallet?: unknown; coins?: unknown };
    const entry = await saveWatchlist(String(body.hash ?? ""), body.wallet, body.coins);
    return NextResponse.json({ ok: true, hash: entry.hash, coins: entry.coins.length });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Invalid request" }, { status: 400 });
  }
}
