"use client";

import { use } from "react";
import { AssetDetailView } from "@/components/detail/AssetDetailView";
import { DetailError } from "@/components/detail/parts";

const COIN_ID = /^[a-z0-9][a-z0-9-_.]{0,99}$/;

export function AssetDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = use(params);
  const id = decodeURIComponent(raw).toLowerCase();
  if (!COIN_ID.test(id)) {
    return <DetailError title="Invalid asset" message="That doesn't look like a CoinGecko asset ID." backHref="/rwa" backLabel="Back to RWA Monitor" />;
  }
  return <AssetDetailView key={id} id={id} />;
}
