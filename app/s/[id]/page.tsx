import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { storyPage, storyLinks, shapeOf } from "@/lib/db/queries";
import { Header } from "@/components/Header";
import { CitedComments } from "@/components/CitedComments";
import { Thread } from "@/components/Thread";
import { ThreadShape } from "@/components/ThreadShape";
import { Provenance } from "@/components/Provenance";
import { KeyPoints } from "@/components/KeyPoints";
import { SubscribeForm } from "@/components/SubscribeForm";
import { MoreStories } from "@/components/MoreStories";
import { ShareButton } from "@/components/ShareButton";
import { httpUrl, jsonLd, siteUrl, storyPath, storyTitle, SITE_NAME, FEED_TYPES } from "@/lib/site";
import { CAMP_CLASS, CAMP_LETTERS, age } from "@/lib/format";
import { campDisplay } from "@/lib/camps";
import { campMap, campQuote } from "@/lib/comments";

// New digests are revalidated by /api/refresh; the timer only covers points, counts and ages (issue #42).
export const revalidate = 21600;
export const dynamicParams = true;

export async function generateStaticParams() { return []; }

async function load(raw: string) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return null;
  // A database error must surface as a 5xx, not a cacheable 404 that deindexes the story.
  return storyPage(id);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await load((await params).id);
  if (!d) return { title: "Story not found", robots: { index: false, follow: false } };
  const desc = d.digest?.oneLiner ?? undefined;
  const path = storyPath(d.story.hnId);
  return {
    // absolute: the suffix already says what the page is, and the site-name template would push it past TITLE_MAX
    title: { absolute: storyTitle(d.story.title) },
    description: desc,
    alternates: { canonical: path, types: FEED_TYPES },
    // A story with no digest is only a title and a comment tree: keep it out of the index.
    robots: desc ? undefined : { index: false, follow: true },
    openGraph: {
      type: "article", url: path, title: d.story.title, description: desc, siteName: SITE_NAME, locale: "en_US",
      publishedTime: d.story.createdAt.toISOString(),
      modifiedTime: desc ? d.digest?.createdAt.toISOString() : undefined,
    },
    twitter: { card: "summary_large_image", title: d.story.title, description: desc },
  };
}

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const d = await load((await params).id);
  if (!d) notFound();
  const { story, digest, comments, cited, citedComments } = d;
  // links to other stories are extra: a failure here must not take the story page down
  const links = await storyLinks(story).catch(() => null);
  const campOf = campMap(cited);
  const citedById = new Map(citedComments.map((c) => [c.hnId, c]));
  const camps = digest?.camps ?? [];
  const split = campDisplay(camps, digest?.commentsRead);
  const keyPoints = digest?.keyPoints ?? [];
  const disagreements = digest?.disagreements ?? [];
  const hnUrl = `https://news.ycombinator.com/item?id=${story.hnId}`;
  const maxDepth = comments.reduce((m, c) => Math.max(m, c.depth + 1), 0);
  const hasDigest = !!digest?.oneLiner;
  const shape = shapeOf(comments.map((c) => ({ t: c.createdAt.getTime(), d: c.depth })));
  const ld = hasDigest ? {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: story.title.slice(0, 110),
    description: digest!.oneLiner,
    url: `${siteUrl()}${storyPath(story.hnId)}`,
    mainEntityOfPage: `${siteUrl()}${storyPath(story.hnId)}`,
    image: `${siteUrl()}${storyPath(story.hnId)}/opengraph-image`,
    datePublished: story.createdAt.toISOString(),
    dateModified: digest!.createdAt.toISOString(),
    inLanguage: "en",
    author: { "@type": "Organization", name: SITE_NAME, url: siteUrl() },
    publisher: { "@type": "Organization", name: SITE_NAME, url: siteUrl() },
    // Be explicit that the text is machine-written and based on someone else's work.
    creditText: "AI-generated digest of a Hacker News story and its discussion. Verify against the source.",
    isBasedOn: httpUrl(story.url) ?? hnUrl,
    citation: hnUrl,
  } : null;
  return (
    <>
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />}
      {/* no "Updated N min ago" here: this page is cached for hours, so the line would be wrong */}
      <Header />
      <main id="main" className="wrap" style={{ paddingTop: 32, paddingBottom: 48 }}>
        <p className="back"><Link href="/">← Top stories</Link></p>
        <h1 className="disp" style={{ margin: 0, fontSize: 30, lineHeight: 1.2, letterSpacing: "-.02em" }}>{story.title}</h1>
        <p className="stats mono" style={{ margin: "10px 0 0" }}>
          <span>{story.points} points</span><span>{story.commentCount} comments</span>
          {maxDepth > 0 && <span>depth {maxDepth}</span>}
          {story.domain && <span>{story.domain}</span>}
          <span>{age(story.createdAt)} ago</span>
          <a className="u" href={hnUrl} rel="noopener noreferrer">Discuss on HN ↗</a>
          {httpUrl(story.url) && <a className="u" href={httpUrl(story.url)} rel="noopener noreferrer nofollow">Read article ↗</a>}
        </p>

        {hasDigest && (
          <div style={{ marginTop: 12 }}>
            <ShareButton url={`${siteUrl()}${storyPath(story.hnId)}`} title={story.title} text={digest!.oneLiner} />
          </div>
        )}

        {!hasDigest && (
          <p className="panel muted" style={{ marginTop: 24 }} role="status">
            {digest?.status === "failed" ? "Digest unavailable. It will be retried on the next refresh."
              : story.commentCount === 0 ? "No comments yet."
              : "Digest queued. Check back after the next refresh."}
          </p>
        )}

        <div className="story-grid" style={{ marginTop: 24 }}>
          <div className="sg-main">
            {hasDigest && (
              <section className="ai-panel" aria-label="AI digest">
                <p className="ai-kicker">AI digest{digest!.status === "article_unreadable" ? " · discussion only" : " · article + discussion"}</p>
                <h2 id="tldr" className="ai-lead" style={{ margin: "6px 0 0" }}>{digest!.oneLiner}</h2>
                {digest!.status === "article_unreadable" ? (
                  <p className="muted" style={{ margin: "12px 0 0" }}>The article could not be read, so this digest covers the discussion only.</p>
                ) : keyPoints.length > 0 ? (
                  <>
                    <h3 className="ai-sub">Key points</h3>
                    <KeyPoints points={keyPoints} />
                    {digest!.articleTldr && (
                      <>
                        <h3 className="ai-sub">More detail</h3>
                        <p className="ai-text" style={{ margin: 0, maxWidth: "68ch" }}>{digest!.articleTldr}</p>
                      </>
                    )}
                  </>
                ) : digest!.articleTldr ? (
                  // no bullets to scan: the summary is the only article text, so keep it open
                  <p className="ai-text" style={{ margin: "14px 0 0" }}>{digest!.articleTldr}</p>
                ) : null}
                <Provenance model={digest!.model} read={digest!.commentsRead} at={digest!.createdAt} />
              </section>
            )}
          </div>

          {disagreements.length > 0 && (
            <section className="ai-panel sg-split" aria-labelledby="split-h">
              <h2 id="split-h" className="ai-kicker">AI digest · where they disagree</h2>
              {disagreements.map((x, i) => (
                <div key={i} className="ai-dis">
                  <h3 className="ai-dis-topic">{x.topic}</h3>
                  <p className="ai-text"><span className="mono muted">A</span> {x.a}</p>
                  <p className="ai-text"><span className="mono muted">B</span> {x.b}</p>
                </div>
              ))}
            </section>
          )}

          <div className="sg-after">
            {hasDigest && (
              <section className="panel" aria-label="Email newsletter" style={{ marginTop: 24 }}>
                <p style={{ margin: "0 0 10px", fontWeight: 600 }}>Get stories like this by email</p>
                <SubscribeForm source={`story-${story.hnId}`} compact />
              </section>
            )}
            {links && <MoreStories prev={links.prev} next={links.next} sameDay={links.sameDay} day={links.day} />}
          </div>

          <aside className="sg-side" aria-label="Where the thread splits">
            {shape && comments.length > 1 && (
              <section className="panel shape-panel" style={{ marginBottom: 16 }}>
                <ThreadShape activity={shape} postedAt={story.createdAt} tag={digest?.shapeTag ?? null} full />
              </section>
            )}
            {camps.length > 0 && (
              <section className="ai-panel">
                <h2 className="ai-kicker" style={{ marginBottom: 12 }}>Camps · {camps.length}{split.mode === "percent" ? ` · ${split.label}` : ""}</h2>
                {split.mode === "percent" ? (
                  <div aria-hidden="true" style={{ display: "flex", gap: 2, height: 8, marginBottom: 16 }}>
                    {camps.map((c, i) => <span key={i} className={CAMP_CLASS[i]} style={{ width: `${c.share}%`, borderRadius: 2 }} />)}
                  </div>
                ) : (
                  <p className="muted" style={{ margin: "0 0 16px", fontSize: 13 }}>
                    {split.mode === "counts" && split.reason === "few-placed"
                      ? `Only ${split.placed} of ${split.read} comments were placed in camps, too few to size them.`
                      : "Too few comments to split into shares."}
                  </p>
                )}
                {split.mode === "percent" && split.basis !== null && split.basis < split.read && (
                  <p className="muted" style={{ margin: "-8px 0 16px", fontSize: 13 }}>Shares of the {split.basis} comments that took a side ({split.read} read).</p>
                )}
                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 20 }}>
                  {camps.map((c, i) => {
                    const quote = campQuote(c.citedCommentIds, citedById);
                    return (
                    <li key={i}>
                      <p style={{ margin: 0, fontWeight: 600, display: "flex", gap: 8, alignItems: "center" }}>
                        <span className={`chip ${CAMP_CLASS[i]}`}>{CAMP_LETTERS[i]}</span>{c.title}{split.mode === "percent" ? <span className="mono muted" style={{ marginLeft: "auto", fontWeight: 400 }}>{c.share}%</span>
                          : split.mode === "counts" && <span className="mono muted" style={{ marginLeft: "auto", fontWeight: 400 }}>{c.count} of {split.read} comments</span>}
                      </p>
                      <p className="ai-text" style={{ margin: "4px 0", fontSize: 16 }}>{c.summary}</p>
                      {quote && (
                        <figure className="camp-quote">
                          <blockquote>{quote.text}</blockquote>
                          <figcaption className="mono muted">{quote.author ?? "[unknown]"} on HN</figcaption>
                        </figure>
                      )}
                      <p style={{ margin: 0, fontSize: 13 }}>
                        {c.citedCommentIds.map((id, j) => <a key={id} className="u jump" href={`#c${id}`}>Jump to comment {j + 1}</a>)}
                      </p>
                    </li>
                    );
                  })}
                </ol>
                <Provenance model={digest!.model} read={digest!.commentsRead} at={digest!.createdAt} />
              </section>
            )}
          </aside>

          <div className="sg-comments">
            {comments.length === 0 ? (
              <section aria-labelledby="comments-h">
                <h2 id="comments-h" className="disp thread-h">Comments</h2>
                <p className="muted">{story.commentCount === 0 ? "No comments yet." : "Comments have not been fetched yet."}</p>
              </section>
            ) : (
              <Thread storyId={story.hnId} total={comments.length} hnUrl={hnUrl}>
                {citedComments.length > 0 && <CitedComments comments={citedComments} campOf={campOf} />}
              </Thread>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
