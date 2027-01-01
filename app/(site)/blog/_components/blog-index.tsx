"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, BookOpen, CircleHelp, FileText, Newspaper } from "lucide-react";

import { cn } from "@/lib/utils";

/** What the list needs from a post (no body HTML is sent to the browser). */
export type PostSummary = {
  slug: string;
  title: string;
  excerpt: string;
  featuredImage: string | null;
  category: string | null;
  date: string;
  readMinutes: number;
  author: string | null;
};

const ALL = "All articles";

export function BlogIndex({ posts }: { posts: PostSummary[] }) {
  const [active, setActive] = useState(ALL);

  // Categories come from the posts themselves, most-used first.
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) if (p.category) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    return [ALL, ...[...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c)];
  }, [posts]);

  if (posts.length === 0) return <EmptyState />;

  const filtered = active === ALL ? posts : posts.filter((p) => p.category === active);
  const [featured, ...rest] = filtered;

  return (
    <>
      {categories.length > 2 && (
        <div className="sticky top-16 z-20 border-b border-zinc-200 bg-white/90 py-3 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/90">
          <div className="mx-auto w-full max-w-[1280px] px-6">
            <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Filter by category">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active === cat}
                  onClick={() => setActive(cat)}
                  className={cn(
                    "shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors",
                    active === cat
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "border border-zinc-200 text-zinc-600 hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-400 dark:hover:text-zinc-100",
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto w-full max-w-[1280px] px-6 py-12 lg:py-16">
        {featured && <FeaturedCard post={featured} />}
        {rest.length > 0 && (
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((post) => (
              <PostCard key={post.slug} post={post} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function Meta({ post }: { post: PostSummary }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-zinc-500 dark:text-zinc-400">
      {post.author && (
        <>
          <span className="font-medium text-zinc-700 dark:text-zinc-300">{post.author}</span>
          <span aria-hidden>·</span>
        </>
      )}
      <time>{post.date}</time>
      <span aria-hidden>·</span>
      <span>{post.readMinutes} min read</span>
    </div>
  );
}

function CategoryChip({ category }: { category: string | null }) {
  if (!category) return null;
  return (
    <span className="inline-flex rounded-full border border-zinc-900 bg-[#aeff00] px-2.5 py-0.5 text-[11px] font-semibold text-zinc-900 dark:border-transparent">
      {category}
    </span>
  );
}

function Cover({ post, className }: { post: PostSummary; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden bg-zinc-100 dark:bg-zinc-800", className)}>
      {post.featuredImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- featured images can live on any host
        <img
          src={post.featuredImage}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
        />
      ) : (
        <div
          aria-hidden
          className="absolute inset-0 grid place-items-center [--line:#e4e4e7] dark:[--line:rgba(255,255,255,0.06)]"
          style={{
            backgroundImage: "linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        >
          <FileText className="h-10 w-10 text-zinc-300 dark:text-zinc-600" strokeWidth={1.25} />
        </div>
      )}
    </div>
  );
}

function FeaturedCard({ post }: { post: PostSummary }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group grid overflow-hidden rounded-3xl border border-zinc-200 bg-white transition-[border-color,box-shadow] duration-200 hover:border-zinc-900 hover:shadow-[0_24px_50px_-34px_rgba(24,24,27,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-500 dark:focus-visible:ring-white lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
    >
      <Cover post={post} className="aspect-[16/9] lg:aspect-auto lg:min-h-[340px]" />
      <div className="flex flex-col p-7 lg:p-10">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-zinc-900 px-2.5 py-0.5 text-[11px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">Latest</span>
          <CategoryChip category={post.category} />
        </div>
        <h2 className="mt-5 text-[26px] font-bold leading-[1.15] tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-50 sm:text-[32px]">
          {post.title}
        </h2>
        {post.excerpt && <p className="mt-4 line-clamp-4 text-[16px] leading-relaxed text-zinc-600 dark:text-zinc-400">{post.excerpt}</p>}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-8">
          <Meta post={post} />
          <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
            Read article <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function PostCard({ post }: { post: PostSummary }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-zinc-900 hover:shadow-[0_18px_40px_-28px_rgba(24,24,27,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 motion-reduce:hover:translate-y-0 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-500 dark:focus-visible:ring-white"
    >
      <Cover post={post} className="aspect-[16/10]" />
      <div className="flex flex-1 flex-col p-6">
        <CategoryChip category={post.category} />
        <h3 className={cn("text-[18px] font-semibold leading-snug text-zinc-900 [text-wrap:balance] dark:text-zinc-50", post.category && "mt-3")}>
          {post.title}
        </h3>
        {post.excerpt && <p className="mt-2 line-clamp-3 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{post.excerpt}</p>}
        <div className="mt-auto pt-5">
          <Meta post={post} />
        </div>
      </div>
    </Link>
  );
}

function EmptyState() {
  const links = [
    { href: "/resources", icon: BookOpen, title: "Resources & file prep guides", desc: "Get your artwork print-ready." },
    { href: "/faq", icon: CircleHelp, title: "FAQ", desc: "Turnaround, materials, design tools and more." },
    { href: "/contact", icon: Newspaper, title: "Get notified", desc: "Ask us to let you know when new articles go up." },
  ];
  return (
    <div className="mx-auto w-full max-w-[1280px] px-6 py-16 lg:py-24">
      <div className="mx-auto max-w-[760px] rounded-3xl border border-dashed border-zinc-300 bg-white p-8 text-center dark:border-zinc-700 dark:bg-zinc-900/60 sm:p-12">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border-2 border-zinc-900 bg-[#aeff00] text-zinc-900 shadow-[3px_3px_0_#18181b] dark:border-white dark:shadow-[3px_3px_0_#fff]">
          <FileText className="h-6 w-6" strokeWidth={1.75} aria-hidden />
        </span>
        <h2 className="mt-6 text-[26px] font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Articles are on the way</h2>
        <p className="mx-auto mt-3 max-w-[48ch] text-[16px] leading-relaxed text-zinc-600 dark:text-zinc-400">
          We&apos;re writing up what we know about print, design and the tools we build. In the meantime, these will help.
        </p>
        <ul className="mt-8 grid gap-3 text-left sm:grid-cols-3">
          {links.map((l) => {
            const Icon = l.icon;
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="group flex h-full flex-col rounded-2xl border border-zinc-200 p-5 transition-colors hover:border-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-500"
                >
                  <Icon className="h-5 w-5 text-zinc-900 dark:text-[#aeff00]" strokeWidth={1.75} aria-hidden />
                  <span className="mt-3 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">{l.title}</span>
                  <span className="mt-1 text-[13.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">{l.desc}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
