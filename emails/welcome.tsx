import { Heading, Link, Section, Text } from "react-email";
import type { Frequency } from "@/lib/db/schema";
import type { IssueStory } from "@/lib/newsletter/stories";
import { Action, Layout, linkStyle, Para } from "./layout";
import { light, serif } from "./tokens";

export type WelcomeEmailProps = { freq: Frequency; whenText: string; site: string; switchUrl: string; unsubUrl: string; stories: IssueStory[] };

export function WelcomeEmail({ freq, whenText, site, switchUrl, unsubUrl, stories }: WelcomeEmailProps) {
  const other = freq === "daily" ? "weekly" : "daily";
  const foot = { ...linkStyle, color: light.muted, display: "inline-block", lineHeight: "32px", marginRight: 18 };
  return (
    <Layout
      title="You're subscribed to HN Digest" preview={`Your first issue arrives ${whenText}.`} site={site}
      footer={<>
        <Para muted small>We store only your email, your choice, and when and where you signed up. No tracking pixels.</Para>
        <Text style={{ margin: 0, fontSize: 14 }}>
          <Link href={switchUrl} className="muted" style={foot}>{`Switch to ${other}`}</Link>
          <Link href={unsubUrl} className="muted" style={foot}>Unsubscribe</Link>
          <Link href={`${site}/about#privacy`} className="muted" style={foot}>Privacy</Link>
        </Text>
      </>}
    >
      <Section className="pad line" style={{ padding: "24px 24px 20px", borderBottom: `1px solid ${light.line}` }}>
        <Heading as="h1" className="ink" style={{ margin: "0 0 10px", fontSize: 24, color: light.ink }}>{"You're subscribed"}</Heading>
        <Para>{`You picked the ${freq} digest: the top 10 Hacker News stories, each with an AI summary of the article and where the comments split.`}</Para>
        <Para><strong>{`Your first issue arrives ${whenText}.`}</strong></Para>
        <Action href={site}>{"See today's stories"}</Action>
      </Section>
      {stories.length > 0 && (
        <Section className="pad line" style={{ padding: "20px 24px 8px", borderBottom: `1px solid ${light.line}` }}>
          <Heading as="h2" className="muted" style={{ margin: "0 0 12px", fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase", color: light.muted }}>On the front page now</Heading>
          {stories.map((s) => (
            <Section key={s.id} style={{ marginBottom: 14 }}>
              <Heading as="h3" style={{ margin: "0 0 4px", fontSize: 17, lineHeight: 1.35 }}><Link href={`${site}/s/${s.id}`} className="ink" style={{ color: light.ink, textDecoration: "none" }}>{s.title}</Link></Heading>
              <Text className="ink" style={{ margin: 0, fontFamily: serif, fontSize: 16, lineHeight: 1.55, color: light.ink }}>{s.oneLiner}</Text>
            </Section>
          ))}
        </Section>
      )}
    </Layout>
  );
}
