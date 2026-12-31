import Link from "next/link";

import { ReviewCard, StarRow, reviewCountText } from "@/components/reviews/review-list";
import { cx, h2, sectionY, wrap } from "@/components/home-v2/ui";
import type { GalleryShowcase } from "@/lib/design/templates-gallery";
import { summarizeRatings, type PublicReview } from "@/lib/reviews/review-input";

/**
 * Work for local brands (the /templates showcase: products designed for real
 * client brands), then the shop's published reviews. Each part hides when it
 * has nothing to show; photos and reviews are never paired with each other.
 */
export function BrandsAndReviews({ showcase, reviews }: { showcase: GalleryShowcase[]; reviews: PublicReview[] }) {
  const rating = summarizeRatings(reviews.map((r) => r.rating));
  if (!showcase.length && !rating) return null;

  return (
    <section className={cx(wrap, sectionY)}>
      {showcase.length > 0 && (
        <>
          <div className="mb-[30px] flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h2 className={h2}>Made for local brands</h2>
              <p className="mb-0 mt-3 text-lg text-zinc-600 dark:text-zinc-400">Products we&apos;ve designed for local brands we work with.</p>
            </div>
            <Link href="/templates" className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4">See templates &amp; styles</Link>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {showcase.map((s) => (
              <Link key={s.image_url} href={`/shop/${s.product_slug}`} className="group block">
                <span className="block overflow-hidden rounded-[14px] bg-[#e7eadf] dark:bg-zinc-800">
                  {/* eslint-disable-next-line @next/next/no-img-element -- remote showcase photos */}
                  <img
                    src={s.image_url}
                    alt={`${s.product_name}${s.brand_name ? ` for ${s.brand_name}` : ""}`}
                    loading="lazy"
                    className="block aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </span>
                <span className="mb-1 mt-4 block text-lg font-semibold">{s.product_name}</span>
                <span className="block text-zinc-600 dark:text-zinc-400">{s.brand_name ? `For ${s.brand_name}` : "Gallery print"}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {rating && (
        <div id="reviews" className={cx("scroll-mt-20", showcase.length > 0 && "mt-16")}>
          <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="m-0 text-2xl font-extrabold tracking-[-0.02em]">What customers say</h3>
            <StarRow rating={rating.average} size="md" />
            <span className="text-sm font-semibold">{rating.average.toFixed(1)}</span>
            <span className="text-sm text-zinc-500">from {reviewCountText(reviews)}</span>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {reviews.slice(0, 3).map((review) => (
              <ReviewCard key={review.id} review={review} className="rounded-[14px] border-2 border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900" />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
