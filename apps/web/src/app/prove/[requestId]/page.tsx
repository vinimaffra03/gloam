import { ProductHolderFlow } from '@/features/product-holder/ProductHolderFlow';

export default async function ProductHolderPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const { requestId } = await params;
  return <ProductHolderFlow requestId={requestId} />;
}
