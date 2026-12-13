# Security policy

## Reporting a vulnerability
Please **do not open a public issue** for security problems. Report them privately through GitHub: go to the repository's **Security** tab and choose **Report a vulnerability**.

Include what you found, how to reproduce it, and the impact you expect. You should get a first reply within a week. Please give us a reasonable time to fix the issue before you disclose it.

## In scope
- Bypassing the bearer check on `/api/refresh`, or triggering refreshes without the secret.
- Server-side request forgery through the article fetcher (`lib/article/extract.ts`), for example reaching private or internal addresses.
- Cross-site scripting through comment HTML or digest text.
- Prompt injection that makes a digest show attacker-chosen content, cite comments that do not exist, or break the page.
- Leaks of secrets or environment variables through responses, logs or the build.

## Out of scope
- Exhausting the Gemini free quota on your own self-hosted copy.
- Denial of service through request volume against the public pages.
- Findings that need a compromised Vercel, Neon, Google or GitHub account.

## Supported versions
Only the latest `main` (what runs on the live site) gets fixes.
