import type { ReactNode } from "react";
import { Body, Button, Column, Container, Head, Html, Link, Preview, Row, Section, Text } from "react-email";
import { dark, light, sans } from "./tokens";

/** Primary buttons and links are ink: green is kept for what the model wrote (design/current/tokens.css). */
/* Clients that honour prefers-color-scheme (Apple Mail, iOS) get the dark theme; others keep the inline light one. */
const CSS = `:root{color-scheme:light dark;supported-color-schemes:light dark}
a{text-underline-offset:3px}
@media (prefers-color-scheme:dark){
.bg,.bg>table>tbody>tr>td{background-color:${dark.bg}!important}
.surface{background-color:${dark.surface}!important}
.soft{background-color:${dark.soft}!important}
.ink{color:${dark.ink}!important}
.muted{color:${dark.muted}!important}
.ai{color:${dark.ai}!important}
.line{border-color:${dark.line}!important}
.bar{border-left-color:${dark.bar}!important}
.fill{background-color:${dark.fill}!important;color:${dark.onFill}!important}
.btn{background-color:${dark.ink}!important;color:${dark.bg}!important}
}
@media (max-width:480px){.pad>tbody>tr>td{padding-left:16px!important;padding-right:16px!important}}`;

export const linkStyle = { color: light.ink, textDecoration: "underline" } as const;

export function Action({ href, children }: { href: string; children: string }) {
  return (
    <Button href={href} className="btn" style={{ backgroundColor: light.ink, color: light.bg, borderRadius: 8, fontSize: 16, fontWeight: 600, lineHeight: "20px", padding: "12px 18px", textDecoration: "none" }}>
      {children}
    </Button>
  );
}

export function Para({ children, muted, small }: { children: ReactNode; muted?: boolean; small?: boolean }) {
  return <Text className={muted ? "muted" : "ink"} style={{ margin: "0 0 12px", fontSize: small ? 14 : 16, lineHeight: 1.6, color: muted ? light.muted : light.ink }}>{children}</Text>;
}

export function Layout({ title, preview, site, aside, children, footer }: { title: string; preview: string; site: string; aside?: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <title>{title}</title>
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </Head>
      <Body className="bg" style={{ margin: 0, backgroundColor: light.bg, fontFamily: sans, color: light.ink }}>
        <Preview useTitleTag={false}>{preview}</Preview>
        <Container width={600} className="surface" style={{ width: "100%", maxWidth: 600, margin: "0 auto", backgroundColor: light.surface }}>
          <Section className="pad line" style={{ padding: "20px 24px", borderBottom: `1px solid ${light.line}` }}>
            <Row>
              <Column>
                <Link href={site} style={{ textDecoration: "none", display: "inline-block", lineHeight: "44px" }}>
                  <span className="fill" style={{ display: "inline-block", width: 28, lineHeight: "28px", borderRadius: 7, backgroundColor: light.fill, color: light.onFill, fontSize: 13, fontWeight: 700, textAlign: "center", verticalAlign: "middle" }}>HN</span>
                  <span className="ink" style={{ marginLeft: 10, fontSize: 18, fontWeight: 700, color: light.ink, verticalAlign: "middle" }}>HN Digest</span>
                </Link>
              </Column>
              <Column align="right">{aside}</Column>
            </Row>
          </Section>
          {children}
          <Section className="pad" style={{ padding: "20px 24px 28px" }}>{footer}</Section>
        </Container>
      </Body>
    </Html>
  );
}
