import { CustomerOrderDetail } from "@/components/dashboard/customer-order-detail";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerOrderDetail orderId={id} />;
}
