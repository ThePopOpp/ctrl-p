import type { Metadata } from "next";
import { FileCheck2, Lightbulb, Newspaper, PanelsTopLeft, Shirt, SignpostBig, Sparkles, Store } from "lucide-react";

import { HeroChipCloud, PageHero } from "@/components/marketing/page-hero";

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
        accent="branding."
        description={
          <p>
            Practical guides on file prep, materials and design, plus what we&apos;re learning building tools that let you
            customize anything yourself.
          </p>
        }
        aside={
          <HeroChipCloud
            centerIcon={Lightbulb}
            centerLabel="Tips from the shop floor"
            centerCaption="Written by people who print"
            chips={[
              { icon: FileCheck2, label: "File prep" },
              { icon: Sparkles, label: "Design tips" },
              { icon: SignpostBig, label: "Signs & banners" },
              { icon: PanelsTopLeft, label: "Wall Studio" },
              { icon: Shirt, label: "Apparel" },
              { icon: Store, label: "Small business" },
            ]}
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
