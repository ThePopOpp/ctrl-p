import { describe, expect, it } from "vitest";

import { isQuoteOnly, quoteRequestMessage } from "./quote-only";

describe("isQuoteOnly", () => {
  it("reads the attributes flag", () => {
    expect(isQuoteOnly({ quote_only: true })).toBe(true);
    expect(isQuoteOnly('{"quote_only":true}')).toBe(true);
    expect(isQuoteOnly({ quote_only: "yes" })).toBe(false);
    expect(isQuoteOnly({})).toBe(false);
    expect(isQuoteOnly(null)).toBe(false);
    expect(isQuoteOnly("not json")).toBe(false);
    expect(isQuoteOnly([{ quote_only: true }])).toBe(false);
  });
});

describe("quoteRequestMessage", () => {
  it("lists only the details given", () => {
    const m = quoteRequestMessage({ product: "Reverse Lit Channel Letters", sku: "b2-reverse-lit", url: "https://controlp.io/shop/x", wording: "OASIS DENTAL", size: "", quantity: "1", notes: "  Brick wall  " });
    expect(m).toBe(
      "Quote request for Reverse Lit Channel Letters (SKU B2-REVERSE-LIT)\nProduct page: https://controlp.io/shop/x\n\nWording / design: OASIS DENTAL\nQuantity: 1\n\nBrick wall",
    );
  });
});
