"use client";

import { PipelineShell } from "@/components/admin/pipeline/pipeline-shell";
import { ProductsWorkspace } from "@/components/admin/products/products-workspace";

export default function ProductsPage() {
  return <PipelineShell crumb={["Products"]}>{() => <ProductsWorkspace />}</PipelineShell>;
}
