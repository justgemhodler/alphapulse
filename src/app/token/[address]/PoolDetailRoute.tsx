"use client";

import { use } from "react";
import { PoolDetailView } from "@/components/detail/PoolDetailView";
import { DetailError } from "@/components/detail/parts";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function PoolDetailRoute({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params);
  if (!ADDRESS.test(address)) {
    return <DetailError title="Invalid pool address" message="That doesn't look like a Solana pool address." backHref="/" backLabel="Back to Screener" />;
  }
  return <PoolDetailView key={address} address={address} />;
}
