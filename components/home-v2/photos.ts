// Which photo each homepage slot uses. A product has one main photo in the
// catalog, but the page shows a different angle in each section so it doesn't
// repeat itself. A slug that isn't listed here falls back to the product's own
// photo (set in the admin). Remove a line to go back to the admin photo.
//
// Local files in /home-v2 are made from the product photos below: the banners
// padded so the whole banner shows in a 4:3 / 10:9 frame, and the Lanterns
// signs cut out for the AI section.

const SHOP = "https://kwyzxqlbwraiqftfjgjj.supabase.co/storage/v1/object/public/artwork/products";
const LOCAL = "/home-v2";

export type PhotoMap = Record<string, string | undefined>;

export const HERO_PHOTOS: PhotoMap = {
  "yard-signs": `${SHOP}/yard-signs/yard-sign-02.jpg`,
  "vinyl-banners": `${LOCAL}/banner-straight-4x3.jpg`,
  "custom-t-shirts": `${SHOP}/apparel/photos/tee-smardiy-black-2.jpg`,
};

/** By category tile key. */
export const TILE_PHOTOS: PhotoMap = {
  signs: `${SHOP}/yard-signs/yard-sign-01.jpg`,
  banners: `${SHOP}/banners/banner-grommet-closeup.jpg`,
  displays: `${SHOP}/tent/ai-1798591855228.jpg`,
  apparel: `${SHOP}/apparel/photos/tee-smardiy-black-3.jpg`,
};

export const BEST_SELLER_PHOTOS: PhotoMap = {
  "yard-signs": `${SHOP}/yard-signs/yard-sign-04.jpg`,
  "vinyl-banners": `${LOCAL}/banner-angled-10x9.jpg`,
  "custom-hats": `${SHOP}/apparel/photos/hat-flat-bill-black-mjg.jpg`,
  "custom-t-shirts": `${SHOP}/apparel/photos/tee-smardiy-white-1.jpg`,
};

export const OCCASION_PHOTOS: PhotoMap = {
  "yard-signs": `${SHOP}/yard-signs/yard-sign-09.jpg`,
  "vinyl-banners": `${SHOP}/banners/banner-on-building.jpg`,
  "custom-t-shirts": `${SHOP}/apparel/photos/tee-smardiy-black-1.jpg`,
  "custom-hats": `${SHOP}/apparel/photos/hat-flat-bill-white-mjg.jpg`,
};

export const PROOF_PHOTO = `${SHOP}/yard-signs/yard-sign-05.jpg`;
