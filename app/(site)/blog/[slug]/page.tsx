import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock, UserRound } from "lucide-react";

import { CONTAINER } from "@/components/marketing/brand";
import { CtaSection } from "@/components/marketing/cta-section";
import { MarketingMotion, step } from "@/components/marketing/motion";

import { PostCard } from "../_components/blog-index";
import { formatPostDate, getPost, listPosts } from "../_lib/posts";
import { sanitizeHtml } from "../_lib/sanitize";

export const revalidate = 60;

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: "Article not found — controlp.io" };
  const title = post.metaTitle || post.title;
  const description = post.metaDescription || post.excerpt || undefined;
  return {
    title: `${title} — controlp.io`,
    description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title,
      description,
      url: `/blog/${post.slug}`,
      publishedTime: post.publishedAt,
      authors: post.author ? [post.author] : undefined,
      tags: post.tags.length ? post.tags : undefined,
      images: post.featuredImage ? [{ url: post.featuredImage }] : undefined,
    },
    twitter: {
      card: post.featuredImage ? "summary_large_image" : "summary",
      title,
      description,
      images: post.featuredImage ? [post.featuredImage] : undefined,
    },
  };
}

// Typography for the sanitized post body (no typography plugin is installed).
// Inline styles from the admin's Simple Builder still win where they're set.
const BODY_CSS = `
.blog-body{color:#3f3f46;font-size:18px;line-height:1.75;overflow-wrap:anywhere}
.dark .blog-body{color:#d4d4d8}
.blog-body>*:first-child{margin-top:0}
.blog-body p{margin:0 0 1.25em}
.blog-body h2,.blog-body h3,.blog-body h4,.blog-body h5,.blog-body h6{color:#18181b;font-weight:700;letter-spacing:-.02em;line-height:1.2;margin:2em 0 .6em}
.dark .blog-body :is(h2,h3,h4,h5,h6){color:#fafafa}
.blog-body h2{font-size:1.65em}
.blog-body h3{font-size:1.35em}
.blog-body h4{font-size:1.15em}
.blog-body a{color:#18181b;font-weight:600;text-decoration:underline;text-decoration-color:#aeff00;text-decoration-thickness:3px;text-underline-offset:3px}
.blog-body a:hover{background:rgba(174,255,0,.35)}
.dark .blog-body a{color:#fafafa}
.dark .blog-body a:hover{background:rgba(174,255,0,.18)}
.blog-body strong,.blog-body b{color:#18181b;font-weight:650}
.dark .blog-body :is(strong,b){color:#fafafa}
.blog-body ul,.blog-body ol{margin:0 0 1.25em;padding-left:1.4em}
.blog-body ul{list-style:disc}
.blog-body ol{list-style:decimal}
.blog-body li{margin:.35em 0}
.blog-body li::marker{color:#71717a}
.blog-body blockquote{margin:1.75em 0;padding:.25em 0 .25em 1.25em;border-left:4px solid #aeff00;color:#27272a;font-style:italic}
.dark .blog-body blockquote{color:#e4e4e7}
.blog-body img{max-width:100%;height:auto;border-radius:14px}
.blog-body figure{margin:2em 0}
.blog-body figcaption{margin-top:.6em;font-size:.8em;color:#71717a;text-align:center}
.blog-body hr{border:0;border-top:1px solid #e4e4e7;margin:2.5em 0}
.dark .blog-body hr{border-top-color:#3f3f46}
.blog-body code{font-size:.88em;background:#f4f4f5;border-radius:6px;padding:.15em .4em}
.dark .blog-body code{background:#27272a}
.blog-body pre{margin:1.75em 0;padding:1.25em;border-radius:14px;background:#18181b;color:#e4e4e7;overflow-x:auto;font-size:.85em;line-height:1.6}
.blog-body pre code{background:none;padding:0;color:inherit}
.blog-body table{width:100%;border-collapse:collapse;margin:1.75em 0;font-size:.9em}
.blog-body th,.blog-body td{border:1px solid #e4e4e7;padding:.6em .8em;text-align:left}
.dark .blog-body :is(th,td){border-color:#3f3f46}
.blog-body th{background:#fafafa;font-weight:600}
.dark .blog-body th{background:#18181b}
.blog-body iframe{max-width:100%;border:0;border-radius:14px}
@media (max-width:640px){
  .blog-body{font-size:17px}
  .blog-body [style*="grid-template-columns"]{grid-template-columns:1fr!important}
}
`;

export default async function BlogPostPage({ params }: Params) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  const html = sanitizeHtml(post.content);
  const date = formatPostDate(post.publishedAt);
  const category = post.categories[0] ?? null;

  // Related: same category first, then the newest others.
  const others = (await listPosts()).filter((p) => p.slug !== post.slug);
  const related = [
    ...others.filter((p) => category && p.categories.includes(category)),
    ...others.filter((p) => !(category && p.categories.includes(category))),
  ].slice(0, 3);

  return (
    <article className="min-h-screen bg-white dark:bg-zinc-950">
      <MarketingMotion />
      <style href="ctrlp-blog-body" precedence="default">
        {BODY_CSS}
      </style>

      {/* Hero */}
      <header className="relative isolate overflow-hidden border-b border-zinc-200 bg-[#fafaf9] dark:border-zinc-800 dark:bg-zinc-950">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="mk-grid absolute inset-0 [mask-image:radial-gradient(ellipse_75%_80%_at_70%_20%,#000_25%,transparent_75%)]" />
          <div className="mk-glow absolute -right-[10%] -top-[30%] h-[520px] w-[620px] rounded-full bg-[radial-gradient(closest-side,rgba(174,255,0,0.28),rgba(174,255,0,0)_70%)] blur-2xl dark:bg-[radial-gradient(closest-side,rgba(174,255,0,0.12),rgba(174,255,0,0)_70%)]" />
        </div>
        <div className={`${CONTAINER} pb-12 pt-10 lg:pb-16 lg:pt-14`}>
          <Link
            href="/blog"
            className="mk-rise inline-flex items-center gap-1.5 text-[14px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            style={step(0)}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> All articles
          </Link>
          <div className="mt-8 max-w-[880px]">
            {category && (
              <p className="mk-rise" style={step(1)}>
                <span className="inline-flex rounded-full border border-zinc-900 bg-[#aeff00] px-3 py-1 text-[12px] font-semibold text-zinc-900 dark:border-transparent">
                  {category}
                </span>
              </p>
            )}
            <h1
              className="mk-rise mt-5 text-[36px] font-bold leading-[1.06] tracking-[-0.03em] text-zinc-900 [text-wrap:balance] dark:text-zinc-50 sm:text-[48px] lg:text-[56px]"
              style={step(2)}
            >
              {post.title}
            </h1>
            {post.excerpt && (
              <p className="mk-rise mt-5 max-w-[62ch] text-[18px] leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-[20px]" style={step(3)}>
                {post.excerpt}
              </p>
            )}
            <div className="mk-rise mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px] text-zinc-500 dark:text-zinc-400" style={step(4)}>
              {post.author && (
                <span className="inline-flex items-center gap-2">
                  <UserRound className="h-4 w-4" aria-hidden />
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">{post.author}</span>
                </span>
              )}
              {date && (
                <span className="inline-flex items-center gap-2">
                  <CalendarDays className="h-4 w-4" aria-hidden />
                  <time dateTime={post.publishedAt}>{date}</time>
                </span>
              )}
              <span className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4" aria-hidden />
                {post.readMinutes} min read
              </span>
            </div>
          </div>
        </div>
      </header>

      {post.featuredImage && (
        <div className={`${CONTAINER} -mb-2 pt-10 lg:pt-14`}>
          <div className="mk-rise overflow-hidden rounded-3xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" style={step(5)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- featured images can live on any host */}
            <img src={post.featuredImage} alt="" className="max-h-[560px] w-full object-cover" />
          </div>
        </div>
      )}

      <div className={`${CONTAINER} py-12 lg:py-16`}>
        <div className="blog-body mx-auto max-w-[720px]" dangerouslySetInnerHTML={{ __html: html }} />

        {post.tags.length > 0 && (
          <div className="mx-auto mt-12 flex max-w-[720px] flex-wrap gap-2 border-t border-zinc-200 pt-6 dark:border-zinc-800">
            {post.tags.map((t) => (
              <span key={t} className="rounded-full border border-zinc-200 px-3 py-1 text-[13px] text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
                #{t}
              </span>
            ))}
          </div>
        )}
      </div>

      {related.length > 0 && (
        <section className="border-t border-zinc-200 bg-[#fafaf9] py-16 dark:border-zinc-800 dark:bg-zinc-900/40 lg:py-20">
          <div className={CONTAINER}>
            <div className="mb-8 flex items-end justify-between gap-4">
              <h2 className="text-[28px] font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Keep reading</h2>
              <Link href="/blog" className="text-[14px] font-semibold text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100">
                All articles
              </Link>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((p) => (
                <PostCard
                  key={p.slug}
                  post={{
                    slug: p.slug,
                    title: p.title,
                    excerpt: p.excerpt,
                    featuredImage: p.featuredImage,
                    category: p.categories[0] ?? null,
                    date: formatPostDate(p.publishedAt),
                    readMinutes: p.readMinutes,
                    author: p.author,
                  }}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      <CtaSection
        eyebrow="Ready when you are"
        title="Put it into print."
        accent="We'll make it right."
        description="Design it yourself with live pricing, or send us your files and a person will check every one before it prints."
        actions={[
          { label: "Start my order", href: "/shop", variant: "lime" },
          { label: "Talk to us", href: "/contact", variant: "outline" },
        ]}
      />
    </article>
  );
}
