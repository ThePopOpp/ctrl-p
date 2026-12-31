import { LibraryFilters } from "@/components/templates/library-filters";
import { LibraryGalleryView } from "@/components/templates/library-gallery";
import { loadLibraryGallery } from "@/lib/design/library-gallery";

export const metadata = {
  title: "Design Templates & Styles — ControlP.io",
  description: "Start from a ready-made template for your business or a design style (vintage, western, minimal, varsity and more), then make it yours in the designer or with AI.",
};

// Designs come from the designer's library files; products and showcase photos from the database.
export const revalidate = 300;

export default async function TemplatesPage() {
  const gallery = await loadLibraryGallery();
  const filterCards = gallery.cards.map((c) => ({ kind: c.kind, category: c.category, search: c.search }));
  return <LibraryGalleryView gallery={gallery} filters={<LibraryFilters categories={gallery.categories} cards={filterCards} />} />;
}
