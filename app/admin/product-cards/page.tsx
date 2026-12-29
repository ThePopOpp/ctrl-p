"use client";

import { AdminProductCards } from "@/components/admin/admin-product-cards";
import { PipelineShell } from "@/components/admin/pipeline/pipeline-shell";

export default function ProductCardsPage() {
  return <PipelineShell crumb={["Products", "Product Cards"]} crumbHref="/admin/products">{() => <AdminProductCards />}</PipelineShell>;
}
