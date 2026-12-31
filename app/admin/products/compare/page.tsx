"use client";

import { PipelineShell } from "@/components/admin/pipeline/pipeline-shell";
import { VendorCompare } from "@/components/admin/products/vendor-compare";

export default function VendorComparePage() {
  return <PipelineShell crumb={["Products", "4over vs B2Sign"]}>{() => <VendorCompare />}</PipelineShell>;
}
