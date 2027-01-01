import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ShareLookButton } from "@/components/wall-studio/ShareLookButton";
import { formatFeet } from "@/lib/wall-studio/calibration";
import { loadVisualization } from "@/lib/wall-studio/server";
import { WS_CATEGORY_LABEL } from "@/lib/wall-studio/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const look = await loadVisualization(id);
  if (!look) return { title: "Look not found — Ctrl+P Wall Studio" };
  const title = `${look.product?.name ?? "A wall look"} — Ctrl+P Wall Studio`;
  return {
    title,
    description: "A wall wrap / wallpaper preview created in Ctrl+P Wall Studio.",
    openGraph: { title, images: look.snapshot_url ? [look.snapshot_url] : undefined },
    twitter: { card: "summary_large_image", title, images: look.snapshot_url ? [look.snapshot_url] : undefined },
  };
}

export default async function LookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const look = await loadVisualization(id);
  if (!look) notFound();

  return (
    <main className="mx-auto max-w-[900px] px-6 py-12 lg:py-16">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-zinc-400">Wall Studio · Saved look</p>
      <h1 className="text-[30px] font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
        {look.product?.name ?? "Your wall look"}
      </h1>
      <p className="mt-1 text-sm text-zinc-500">
        {look.product ? `${WS_CATEGORY_LABEL[look.product.category]} · ` : ""}
        {look.wallCount > 1
          ? `${look.wallCount} walls`
          : look.wall_w_ft && look.wall_h_ft
            ? `${look.wall_w_ft}′ × ${look.wall_h_ft}′`
            : "Preview"}
      </p>

      <div className="mt-6 overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900">
        {look.snapshot_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={look.snapshot_url} alt={look.product?.name ?? "Saved wall look"} className="h-auto w-full" />
        ) : (
          <div className="grid h-64 place-items-center text-sm text-zinc-500">Preview unavailable.</div>
        )}
      </div>

      {look.walls.length > 0 && (
        <div className="mt-5 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
          <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Measurements</h2>
          <ul className="grid gap-1.5 text-[14px] text-zinc-700 dark:text-zinc-300 sm:grid-cols-2">
            {look.walls.map((w, i) => (
              <li key={i} className="flex justify-between gap-3 rounded-md bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                <span className="font-medium">{w.name}</span>
                <span className="tabular-nums text-zinc-500">
                  {formatFeet(w.w)} × {formatFeet(w.h)} · {w.sqft} sq ft
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href={`/studio?look=${look.id}`}
          className="inline-flex items-center rounded-md bg-zinc-900 px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
        >
          Open in Wall Studio
        </Link>
        <ShareLookButton title={`${look.product?.name ?? "A wall look"} — Ctrl+P Wall Studio`} />
        <Link
          href="/studio"
          className="inline-flex items-center rounded-md border border-zinc-300 px-5 py-2.5 text-[15px] font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
        >
          Try it on your wall
        </Link>
        {look.product && (
          <Link
            href="/studio#ws-designs"
            className="inline-flex items-center rounded-md border border-zinc-300 px-5 py-2.5 text-[15px] font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            Browse designs
          </Link>
        )}
      </div>
    </main>
  );
}
