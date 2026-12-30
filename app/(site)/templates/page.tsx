import { TemplatesGalleryView } from "@/components/templates/templates-gallery";
import { loadTemplatesGallery } from "@/lib/design/templates-gallery";

export const metadata = {
  title: "Design Styles & Templates — ControlP.io",
  description: "Pick a design style, add your business details, and design your sign, banner, card or shirt in the browser with AI.",
};

// Styles and showcase photos come from the database (admin: Design Styles, Brand Kits).
export const revalidate = 300;

export default async function TemplatesPage() {
  const gallery = await loadTemplatesGallery();
  return <TemplatesGalleryView styles={gallery.styles} showcase={gallery.showcase} />;
}
