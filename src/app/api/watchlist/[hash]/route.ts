import { NextResponse, type NextRequest } from "next/server";
import { getWatchlist } from "@/lib/server/watchlistStore";

/** GET /api/watchlist/<sha256> → the stored coin list (clients re-verify the hash). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const entry = await getWatchlist(hash.toLowerCase());
  if (!entry) return NextResponse.json({ error: "Not found" }, { status: 404, headers: { "cache-control": "no-store" } });
  // Content-addressed: the same hash always maps to the same coin list.
  return NextResponse.json(entry, { headers: { "cache-control": "public, max-age=300" } });
}
