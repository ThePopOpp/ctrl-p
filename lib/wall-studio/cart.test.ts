import { describe, expect, it } from "vitest";

import { wallCartLine } from "@/lib/wall-studio/cart";
import { billedSqft, DEFAULT_PRICING_RULES } from "@/lib/wall-studio/pricing";
import type { WsProduct } from "@/lib/wall-studio/types";

const product: WsProduct = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "palm-verde",
  name: "Palm Verde",
  category: "wallpaper",
  price_per_sqft: 6.5,
  install_rate_per_sqft: 3.25,
  accent_hex: "#2f6b4f",
  blend_mode: "multiply",
  repeat_pattern: true,
  tile_url: null,
  tile_svg: "<svg xmlns='http://www.w3.org/2000/svg'/>",
  active: true,
};

describe("wallCartLine", () => {
  it("prices a wall the way checkout re-prices it", () => {
    const line = wallCartLine(product, 12.3, 8.9, DEFAULT_PRICING_RULES);
    expect(line.unit_price).toBe(Number((billedSqft(12.3, 8.9, DEFAULT_PRICING_RULES) * 6.5).toFixed(2)));
    expect(line.quantity).toBe(1);
    expect(line.lock_quantity).toBe(true);
    expect(line.wallStudio).toEqual({ kind: "wall_design", wsProductId: product.id, category: "wallpaper", w: 12.3, h: 8.9, sqft: billedSqft(12.3, 8.9, DEFAULT_PRICING_RULES) });
  });

  it("bills the per-panel minimum for a small wall", () => {
    const line = wallCartLine(product, 3, 3, DEFAULT_PRICING_RULES);
    expect(line.unit_price).toBe(25 * 6.5);
  });

  it("gives each size its own line", () => {
    const a = wallCartLine(product, 10, 8, DEFAULT_PRICING_RULES);
    const b = wallCartLine(product, 12, 8, DEFAULT_PRICING_RULES);
    expect(a.line_id).not.toBe(b.line_id);
    expect(wallCartLine(product, 10.04, 8, DEFAULT_PRICING_RULES).line_id).toBe(a.line_id);
  });

  it("rounds odd sizes to a tenth of a foot", () => {
    const line = wallCartLine(product, 10.456, -3, DEFAULT_PRICING_RULES);
    expect(line.wallStudio).toMatchObject({ w: 10.5, h: 1 });
  });
});
