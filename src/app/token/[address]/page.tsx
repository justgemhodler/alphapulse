import { Suspense } from "react";
import { PageContainer } from "@/components/ui";
import { DetailSkeleton } from "@/components/detail/parts";
import { PoolDetailRoute } from "./PoolDetailRoute";

/** Full Solana pool / token detail page: /token/<poolAddress> */
export default function TokenDetailPage({ params }: PageProps<"/token/[address]">) {
  return (
    <PageContainer className="max-w-[1520px] pt-6 sm:pt-8">
      <Suspense fallback={<DetailSkeleton />}>
        <PoolDetailRoute params={params} />
      </Suspense>
    </PageContainer>
  );
}
