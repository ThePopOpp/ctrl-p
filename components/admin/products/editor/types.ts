import type { ProductForm } from "./model";

export const EDITOR_TABS = [
  { value: "overview", label: "Overview" },
  { value: "media", label: "Media" },
  { value: "pricing", label: "Pricing" },
  { value: "options", label: "Options" },
  { value: "content", label: "Content" },
  { value: "designer", label: "Designer" },
  { value: "seo", label: "SEO & Shipping" },
  { value: "placements", label: "Placements" },
  { value: "advanced", label: "Advanced" },
] as const;

export type EditorTab = (typeof EDITOR_TABS)[number]["value"];

export type SetField = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => void;

export type TabProps = {
  form: ProductForm;
  set: SetField;
  update: (fn: (form: ProductForm) => ProductForm) => void;
  openTab: (tab: EditorTab) => void;
};
