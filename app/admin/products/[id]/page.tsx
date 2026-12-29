"use client";

import { use, useState } from "react";

import { PipelineShell } from "@/components/admin/pipeline/pipeline-shell";
import { ProductEditor } from "@/components/admin/products/editor/product-editor";

// /admin/products/:id — the full-page product editor. `id` is a uuid or "new".
export default function ProductEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [name, setName] = useState(id === "new" ? "New product" : "");

  return (
    <PipelineShell crumb={["Products", name || "Product"]} crumbHref="/admin/products">
      {() => <ProductEditor key={id} id={id} onName={setName} />}
    </PipelineShell>
  );
}
