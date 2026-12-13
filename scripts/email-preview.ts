/** Writes every email with sample data to a folder: npm run email:preview [folder]. Sends nothing. */
import { mkdirSync, writeFileSync } from "node:fs";
import { sampleStories } from "../emails/fixtures";
import { renderConfirm, renderIssue, renderWelcome } from "../lib/newsletter/render";

async function main() {
  const out = process.argv[2] ?? "email-preview";
  const site = "https://hndigest.app", links = { site, switchUrl: `${site}/subscribe?switch=weekly`, unsubUrl: `${site}/unsubscribe` };
  const mails = {
    daily: await renderIssue("daily", "2026-12-14", sampleStories, links),
    weekly: await renderIssue("weekly", "2026-12-20", sampleStories, links),
    welcome: await renderWelcome("daily", "tomorrow at around 12:00 PM UTC", links, sampleStories.slice(0, 3)),
    confirm: await renderConfirm("resub", "weekly", `${site}/subscribe/confirm`),
  };
  mkdirSync(out, { recursive: true });
  for (const [name, m] of Object.entries(mails)) {
    writeFileSync(`${out}/${name}.html`, m.html);
    writeFileSync(`${out}/${name}.txt`, m.text);
    console.log(`${name}: ${(Buffer.byteLength(m.html) / 1024).toFixed(1)} KB`);
  }
}
main();
