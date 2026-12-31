// Search folding shared by the /templates cards (server) and their filter (client):
// lowercase ASCII words, accents and apostrophes dropped ("Cafés" → "cafes",
// "Mom's" → "moms"). The result is safe inside a CSS attribute selector.

// Combining accents (U+0300 to U+036F), left by NFD normalization.
const ACCENTS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, "g");

export function foldSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(ACCENTS, "")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9& -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
