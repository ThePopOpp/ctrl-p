import { redirect } from "next/navigation";

// Product Cards are folded into the one Products catalog. Captures, markup
// presets (pricing tiers), placements and cost age all live there now.
export default function ProductCardsPage(): never {
  redirect("/admin/products");
}
