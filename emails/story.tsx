import { Heading, Link, Section, Text } from "react-email";
import { leadText } from "@/lib/keypoints";
import type { IssueStory } from "@/lib/newsletter/stories";
import { Action, linkStyle } from "./layout";
import { light, serif } from "./tokens";

type Props = { story: IssueStory; rank: number; site: string };

const urls = ({ story, site }: Props) => ({ page: `${site}/s/${story.id}`, hn: `https://news.ycombinator.com/item?id=${story.id}` });
const facts = (s: IssueStory) => `${s.points} points · ${s.commentCount} comments${s.domain ? ` · ${s.domain}` : ""}`;
const meta = { margin: 0, fontSize: 13, lineHeight: 1.5, color: light.muted } as const;
const title = { margin: "4px 0 10px", lineHeight: 1.35, letterSpacing: "-0.01em" } as const;

/** The top stories, in full: title, AI card with key points, the biggest camp and one clear action. */
export function LeadStory(props: Props) {
  const { story: s, rank } = props, { page, hn } = urls(props);
  return (
    <Section className="pad line" style={{ padding: "22px 24px", borderBottom: `1px solid ${light.line}` }}>
      <Text className="muted" style={meta}>{`${rank} · ${facts(s)}`}</Text>
      <Heading as="h2" style={{ ...title, fontSize: 20 }}><Link href={page} className="ink" style={{ color: light.ink, textDecoration: "none" }}>{s.title}</Link></Heading>
      <Section className="soft bar" style={{ backgroundColor: light.soft, borderLeft: `3px solid ${light.bar}`, padding: "12px 16px" }}>
        <Text className="ai" style={{ margin: "0 0 4px", fontSize: 12, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: light.ai }}>AI digest</Text>
        <Text className="ink" style={{ margin: 0, fontFamily: serif, fontSize: 17, lineHeight: 1.55, color: light.ink }}>{s.oneLiner}</Text>
        {s.keyPoints.length > 0 && (
          <ul className="ink" style={{ margin: "10px 0 0", paddingLeft: 20, color: light.ink, fontSize: 15, lineHeight: 1.55 }}>
            {s.keyPoints.map((k, i) => (
              <li key={i} style={{ marginTop: 6 }}>{typeof k === "string" ? k : <><strong>{leadText(k.lead)}</strong>{` ${k.text}`}</>}</li>
            ))}
          </ul>
        )}
      </Section>
      {s.split && (
        <Text className="muted" style={{ margin: "12px 0 0", fontSize: 14, lineHeight: 1.55, color: light.muted }}>
          <strong className="ink" style={{ color: light.ink }}>{`Biggest camp in the comments (${Math.round(s.split.share)}%): `}</strong>{`${s.split.title}. ${s.split.summary}`}
        </Text>
      )}
      <Section style={{ marginTop: 14 }}>
        <Action href={page}>Read the digest</Action>
        <Link href={hn} className="ink" style={{ ...linkStyle, display: "inline-block", marginLeft: 16, fontSize: 14, lineHeight: "44px" }}>Discuss on HN</Link>
      </Section>
    </Section>
  );
}

/** The rest, short enough to skim. */
export function BriefStory(props: Props) {
  const { story: s, rank } = props, { page, hn } = urls(props);
  return (
    <Section className="pad line" style={{ padding: "16px 24px", borderBottom: `1px solid ${light.line}` }}>
      <Heading as="h3" style={{ ...title, margin: "0 0 4px", fontSize: 17 }}><Link href={page} className="ink" style={{ color: light.ink, textDecoration: "none" }}>{`${rank}. ${s.title}`}</Link></Heading>
      <Text className="ink" style={{ margin: "0 0 6px", fontFamily: serif, fontSize: 16, lineHeight: 1.55, color: light.ink }}>{s.oneLiner}</Text>
      <Text className="muted" style={meta}>
        {`${facts(s)} · `}<Link href={page} className="ink" style={linkStyle}>Read the digest</Link>{" · "}<Link href={hn} className="ink" style={linkStyle}>HN</Link>
      </Text>
    </Section>
  );
}
