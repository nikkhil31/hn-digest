import { digestedStories } from "@/lib/db/queries";
import { SITE_DESCRIPTION, SITE_NAME, siteUrl, storyPath, xml } from "@/lib/site";

export const revalidate = 1800;

export async function GET() {
  const base = siteUrl();
  let rows: Awaited<ReturnType<typeof digestedStories>> = [];
  try { rows = await digestedStories(50); } catch { /* serve an empty feed */ }
  const updated = (rows[0]?.digestAt ?? new Date()).toISOString();
  const entries = rows.map((r) => `  <entry>
    <id>${xml(`${base}${storyPath(r.id)}`)}</id>
    <title>${xml(r.title)}</title>
    <link href="${xml(`${base}${storyPath(r.id)}`)}"/>
    <link rel="related" href="${xml(`https://news.ycombinator.com/item?id=${r.id}`)}"/>
    <updated>${r.digestAt.toISOString()}</updated>
    <summary>${xml(`AI-generated digest: ${r.oneLiner}`)}</summary>
  </entry>`).join("\n");
  const body = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${xml(base + "/")}</id>
  <title>${SITE_NAME}</title>
  <subtitle>${xml(SITE_DESCRIPTION)}</subtitle>
  <link href="${xml(base + "/")}"/>
  <link rel="self" href="${xml(base + "/feed.xml")}"/>
  <updated>${updated}</updated>
  <author><name>${SITE_NAME}</name></author>
${entries}
</feed>
`;
  return new Response(body, { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } });
}
