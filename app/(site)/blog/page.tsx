import type { Metadata } from "next";
import { Newspaper } from "lucide-react";

import { RotatingWords } from "@/components/marketing/animated";
import { PostFeedHero } from "@/components/marketing/heroes/post-feed-hero";
import { PageHero } from "@/components/marketing/page-hero";

import { BlogIndex, type PostSummary } from "./_components/blog-index";
import { formatPostDate, listPosts } from "./_lib/posts";

export const metadata: Metadata = {
  title: "Blog — controlp.io",
  description: "Print, design and the business of branding: guides and articles from Ctrl+P in Chandler, Arizona.",
};

// Posts are published from /admin/blog; pick up new and newly due posts within the minute.
export const revalidate = 60;

export default async function BlogPage() {
  const posts = await listPosts();
  const summaries: PostSummary[] = posts.map((p) => ({
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    featuredImage: p.featuredImage,
    category: p.categories[0] ?? null,
    date: formatPostDate(p.publishedAt),
    readMinutes: p.readMinutes,
    author: p.author,
  }));

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <PageHero
        size="compact"
        eyebrow="The Ctrl+P blog"
        eyebrowIcon={Newspaper}
        title="Print, design and the business of"
        accent={<RotatingWords words={["branding.", "signage.", "standing out."]} interval={3000} />}
        description={
          <p>
            Practical guides on file prep, materials and design, plus what we&apos;re learning building tools that let you
            customize anything yourself.
          </p>
        }
        layout="balanced"
        asideOnMobile
        aside={
          <PostFeedHero
            total={summaries.length}
            posts={summaries.slice(0, 6).map(({ slug, title, category, date, readMinutes, featuredImage }) => ({
              slug,
              title,
              category,
              date,
              readMinutes,
              featuredImage,
            }))}
          />
        }
      >
        {summaries.length > 0 && (
          <p className="text-[14px] text-zinc-500 dark:text-zinc-400">
            {summaries.length} {summaries.length === 1 ? "article" : "articles"}
            {summaries[0].date && <> · Latest {summaries[0].date}</>}
          </p>
        )}
      </PageHero>

      <BlogIndex posts={summaries} />
    </div>
  );
}
