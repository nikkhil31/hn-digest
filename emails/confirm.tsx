import { Heading, Section } from "react-email";
import { Action, Layout, Para } from "./layout";
import { light } from "./tokens";

export type ConfirmEmailProps = { subject: string; lead: string; action: string; note: string; url: string; site: string };

export function ConfirmEmail({ subject, lead, action, note, url, site }: ConfirmEmailProps) {
  return (
    <Layout title={subject} preview={lead} site={site} footer={<Para muted small>{note}</Para>}>
      <Section className="pad line" style={{ padding: "24px 24px 28px", borderBottom: `1px solid ${light.line}` }}>
        <Heading as="h1" className="ink" style={{ margin: "0 0 10px", fontSize: 24, color: light.ink }}>Please confirm</Heading>
        <Para>{lead}</Para>
        <Action href={url}>{action}</Action>
      </Section>
    </Layout>
  );
}
