import { Suspense } from "react";
import { PageContainer } from "@/components/ui";
import { DetailSkeleton } from "@/components/detail/parts";
import { AssetDetailRoute } from "./AssetDetailRoute";

/** Full RWA / market asset detail page: /asset/<coingeckoId> */
export default function AssetDetailPage({ params }: PageProps<"/asset/[id]">) {
  return (
    <PageContainer className="max-w-[1520px] pt-6 sm:pt-8">
      <Suspense fallback={<DetailSkeleton />}>
        <AssetDetailRoute params={params} />
      </Suspense>
    </PageContainer>
  );
}
