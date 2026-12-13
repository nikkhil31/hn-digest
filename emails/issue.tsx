import { Heading, Link, Section, Text } from "react-email";
import type { Frequency } from "@/lib/db/schema";
import type { IssueStory } from "@/lib/newsletter/stories";
import { Layout, linkStyle, Para } from "./layout";
import { BriefStory, LeadStory } from "./story";
import { light } from "./tokens";

/** Stories shown in full; the others are a title and one line. */
export const LEAD_STORIES = 3;

export type IssueEmailProps = { kind: Frequency; heading: string; preview: string; items: IssueStory[]; site: string; webUrl: string; switchUrl: string };

export function IssueEmail({ kind, heading, preview, items, site, webUrl, switchUrl }: IssueEmailProps) {
  const other = kind === "daily" ? "weekly" : "daily";
  const rest = items.slice(LEAD_STORIES);
  const foot = { ...linkStyle, color: light.muted, display: "inline-block", lineHeight: "32px", marginRight: 18 };
  return (
    <Layout
      title={heading} preview={preview} site={site}
      aside={<Link href={webUrl} className="ink" style={{ ...linkStyle, fontSize: 14, display: "inline-block", lineHeight: "44px" }}>Read on the web</Link>}
      footer={<>
        <Para muted small>{`You get this ${kind} email because you signed up at ${site.replace(/^https?:\/\//, "")}. No tracking pixels, no link tracking.`}</Para>
        <Text style={{ margin: 0, fontSize: 14 }}>
          <Link href={switchUrl} className="muted" style={foot}>{`Switch to ${other}`}</Link>
          <Link href="{{{RESEND_UNSUBSCRIBE_URL}}}" className="muted" style={foot}>Unsubscribe</Link>
          <Link href={`${site}/about#privacy`} className="muted" style={foot}>Privacy</Link>
        </Text>
      </>}
    >
      <Section className="pad line" style={{ padding: "20px 24px 16px", borderBottom: `1px solid ${light.line}` }}>
        <Heading as="h1" className="ink" style={{ margin: "0 0 6px", fontSize: 24, lineHeight: 1.25, color: light.ink }}>{heading}</Heading>
        <Para muted small>Digests are written by AI and can be wrong; check the source.</Para>
      </Section>
      {items.slice(0, LEAD_STORIES).map((s, i) => <LeadStory key={s.id} story={s} rank={i + 1} site={site} />)}
      {rest.length > 0 && (
        <Section className="pad" style={{ padding: "20px 24px 0" }}>
          <Heading as="h2" className="muted" style={{ margin: 0, fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase", color: light.muted }}>{kind === "daily" ? "Also today" : "Also this week"}</Heading>
        </Section>
      )}
      {rest.map((s, i) => <BriefStory key={s.id} story={s} rank={i + LEAD_STORIES + 1} site={site} />)}
    </Layout>
  );
}
