"use client";

// Real customer reviews on the public site (pasted from Google in
// /admin/reviews). Everything shown here, including the star average and the
// count, comes from those rows; with no reviews nothing renders at all.

import { useState } from "react";
import { Star } from "lucide-react";

import { summarizeRatings, type PublicReview } from "@/lib/reviews/review-input";
import { cn } from "@/lib/utils";

export function formatReviewDate(day: string | null, approximate = false): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T12:00:00Z`);
  return date.toLocaleDateString("en-US", approximate ? { month: "short", year: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function StarRow({ rating, className, size = "sm" }: { rating: number; className?: string; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "h-5 w-5" : size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";
  return (
    <div className={cn("flex", className)} role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          aria-hidden
          className={cn(box, i <= Math.round(rating) ? "fill-amber-400 text-amber-400" : "fill-zinc-200 text-zinc-200 dark:fill-zinc-700 dark:text-zinc-700")}
        />
      ))}
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function ReviewerAvatar({ review, className }: { review: PublicReview; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (review.reviewerPhotoUrl && !broken) {
    return (
      // Google profile photos need no referrer.
      <img
        src={review.reviewerPhotoUrl}
        alt=""
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setBroken(true)}
        className={cn("h-9 w-9 shrink-0 rounded-full object-cover", className)}
      />
    );
  }
  return (
    <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[13px] font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-100", className)}>
      {initials(review.reviewerName)}
    </div>
  );
}

const sourceName = (source: string) => (source === "google" ? "Google" : source.charAt(0).toUpperCase() + source.slice(1));

export function ReviewCard({ review, className }: { review: PublicReview; className?: string }) {
  const date = formatReviewDate(review.reviewDate, review.reviewDateApproximate);
  const responseDate = formatReviewDate(review.ownerResponseDate);
  const meta = [review.isLocalGuide ? "Local Guide" : null, review.reviewerReviewCount ? `${review.reviewerReviewCount.toLocaleString()} review${review.reviewerReviewCount === 1 ? "" : "s"}` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className={cn("flex flex-col", className)}>
      <div className="flex items-start gap-3">
        <ReviewerAvatar review={review} />
        <div className="min-w-0">
          <div className="text-sm font-semibold leading-tight">
            {review.reviewerUrl ? (
              <a href={review.reviewerUrl} target="_blank" rel="nofollow noopener noreferrer" className="hover:underline">
                {review.reviewerName}
              </a>
            ) : (
              review.reviewerName
            )}
          </div>
          {meta && <div className="text-xs text-muted-foreground">{meta}</div>}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <StarRow rating={review.rating} />
        {date && <span>{date}</span>}
        {review.reviewUrl ? (
          <a href={review.reviewUrl} target="_blank" rel="nofollow noopener noreferrer" className="hover:text-foreground hover:underline">
            on {sourceName(review.source)}
          </a>
        ) : (
          <span>on {sourceName(review.source)}</span>
        )}
      </div>

      {review.text && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{review.text}</p>}

      {review.ownerResponse && (
        <div className="mt-3 border-l-2 border-zinc-200 pl-3 dark:border-zinc-700">
          <div className="text-xs font-semibold">
            Response from the owner{responseDate && <span className="font-normal text-muted-foreground"> · {responseDate}</span>}
          </div>
          <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{review.ownerResponse}</p>
        </div>
      )}
    </article>
  );
}

/** "from 12 Google reviews" when every review is from Google, else "from 12 reviews". */
export function reviewCountText(reviews: PublicReview[]) {
  const n = reviews.length;
  const google = reviews.every((r) => r.source === "google");
  return `${n.toLocaleString()} ${google ? "Google " : ""}review${n === 1 ? "" : "s"}`;
}

function Bar({ stars, count, total }: { stars: number; count: number; total: number }) {
  const pct = total ? (count / total) * 100 : 0;
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-3 text-right">{stars}</span>
      <Star aria-hidden className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" />
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-6 text-right text-muted-foreground">{count}</span>
    </div>
  );
}

/**
 * The reviews block on a product page. `scope` says whose reviews these are:
 * the product's own, or the shop's in general (then the heading says so).
 */
export function ReviewsSection({ reviews, scope, className, pageSize = 6 }: { reviews: PublicReview[]; scope: "product" | "business"; className?: string; pageSize?: number }) {
  const [showAll, setShowAll] = useState(false);
  const summary = summarizeRatings(reviews.map((r) => r.rating));
  if (!reviews.length || !summary) return null;

  const shown = showAll ? reviews : reviews.slice(0, pageSize);
  const dist = [5, 4, 3, 2, 1].map((s) => reviews.filter((r) => r.rating === s).length);

  return (
    <section id="reviews" className={cn("scroll-mt-24", className)} aria-labelledby="reviews-heading">
      <h2 id="reviews-heading" className="text-xl font-bold">
        {scope === "product" ? "Reviews" : "Reviews of our shop"}
      </h2>
      {scope === "business" && <p className="mt-1 text-sm text-muted-foreground">What customers say about us.</p>}
      <div className="mt-6 grid gap-10 lg:grid-cols-[240px_1fr]">
        <div>
          <div className="mb-1 text-5xl font-bold">{summary.average.toFixed(1)}</div>
          <StarRow rating={summary.average} size="lg" />
          <div className="mt-1 text-sm text-muted-foreground">Based on {reviewCountText(reviews)}</div>
          <div className="mt-4 space-y-1.5">
            {dist.map((count, i) => (
              <Bar key={i} stars={5 - i} count={count} total={reviews.length} />
            ))}
          </div>
        </div>
        <div>
          <div className="space-y-6">
            {shown.map((review) => (
              <ReviewCard key={review.id} review={review} className="border-b pb-6 last:border-0" />
            ))}
          </div>
          {reviews.length > pageSize && (
            <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-4 text-sm font-medium underline-offset-2 hover:underline">
              {showAll ? "Show fewer" : `Show all ${reviews.length} reviews`}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
