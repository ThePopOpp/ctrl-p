"use client";

import Link from "next/link";
import { ArrowUpRight, FileText } from "lucide-react";

import { AnimatedList, Marquee, type AnimatedListItem } from "@/components/marketing/animated";
import { HeroPanel, HeroPill } from "@/components/marketing/heroes/hero-panel";

export type FeedPost = {
  slug: string;
  title: string;
  category: string | null;
  date: string;
  readMinutes: number;
  featuredImage: string | null;
};

const TOPICS = ["File prep", "Design tips", "Signs & banners", "Wall Studio", "Apparel", "Small business", "Materials", "Color"];

function PostRow({ post }: { post: FeedPost }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-2.5 pr-3.5 shadow-[0_10px_24px_-20px_rgba(24,24,27,0.5)] transition-colors hover:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-500"
    >
      <span className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-[#aeff00]">
        {post.featuredImage ? (
          // eslint-disable-next-line @next/next/no-img-element -- post images come from the CMS (any host), shown at 56px
          <img src={post.featuredImage} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500 dark:text-zinc-400">
          {post.category && <span className="truncate">{post.category}</span>}
          {post.category && <span aria-hidden>·</span>}
          <span className="shrink-0 normal-case tracking-normal">{post.readMinutes} min read</span>
        </span>
        <span className="mt-0.5 line-clamp-2 block text-[14.5px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
          {post.title}
        </span>
        {post.date && <span className="mt-0.5 block text-[12px] text-zinc-500 dark:text-zinc-400">{post.date}</span>}
      </span>
      <ArrowUpRight
        className="h-4 w-4 shrink-0 text-zinc-400 transition-[transform,color] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-zinc-900 dark:group-hover:text-zinc-100"
        aria-hidden
      />
    </Link>
  );
}

function TopicRow({ topic, i }: { topic: string; i: number }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#aeff00] text-[13px] font-bold text-zinc-900">
        {String(i + 1).padStart(2, "0")}
      </span>
      <span className="text-[14.5px] font-semibold text-zinc-900 dark:text-zinc-50">{topic}</span>
      <span className="ml-auto text-[12px] text-zinc-500 dark:text-zinc-400">Coming soon</span>
    </div>
  );
}

/**
 * /blog hero: the latest posts drop into a live feed one by one (looping),
 * with a ticker of topics underneath. Each post links to the article; the
 * feed pauses while the pointer or focus is on it. Without posts it shows the
 * topics we write about.
 */
export function PostFeedHero({ posts, total = posts.length }: { posts: FeedPost[]; /** All published posts (the feed shows up to six). */ total?: number }) {
  const items: AnimatedListItem[] =
    posts.length > 0
      ? posts.slice(0, 6).map((p) => ({ id: p.slug, content: <PostRow post={p} /> }))
      : TOPICS.slice(0, 5).map((t, i) => ({ id: t, content: <TopicRow topic={t} i={i} /> }));

  return (
    <HeroPanel
      title="Fresh from the shop floor"
      status={total > 0 ? <HeroPill>{total} {total === 1 ? "article" : "articles"}</HeroPill> : undefined}
      footer={
        <Marquee duration={28} gap={8}>
          {TOPICS.map((t) => (
            <HeroPill key={t} className="font-medium">
              {t}
            </HeroPill>
          ))}
        </Marquee>
      }
    >
      <div className="px-4 pt-4 sm:px-5">
        <AnimatedList items={items} visible={3} interval={2800} className="h-[300px]" aria-label="Latest articles" />
      </div>
    </HeroPanel>
  );
}
