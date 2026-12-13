# Contributing to HN Digest

Thanks for helping. Small, focused pull requests are the easiest to review and merge.

## Before you start
- For anything bigger than a bug fix, open an issue first so we can agree on the approach.
- Issues labelled `good first issue` are a good place to start.
- Be kind. This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up
Node 22, then:

```sh
npm ci
npm test            # unit + integration tests, in-process Postgres, no network
npm run typecheck
npm run lint
npm run build
```

Tests need no `.env`. To run the site against real data, see the README and [docs/self-hosting.md](docs/self-hosting.md).

## Rules for changes
- **Tests must not call the network or Gemini.** Use the fixtures in `tests/fixtures/` and the fake dependencies passed to `runRefresh`.
- Add or update tests for behaviour changes. Digest rules (`lib/refresh/rules.ts`) and the budget (`lib/ai/budget.ts`) are table-tested; extend the tables.
- Schema changes: edit `lib/db/schema.ts`, run `npm run db:generate`, and commit the new migration in `drizzle/`.
- Prompt or schema changes in `lib/ai/`: keep the prompt-injection tests passing (`tests/injection.test.ts`). Article and comment text must stay data, never instructions.
- UI: use the tokens in `design/current/tokens.css`. Check light and dark mode and a 390px-wide screen, and add a screenshot to the PR.
- Never commit secrets. `.env*` files are ignored; use `.env.example` for new variables.
- Keep the AI budget in mind: a change that makes more Gemini calls per refresh needs a reason in the PR.

## Pull requests
1. Fork, branch from `main`, make your change.
2. Make sure `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` pass. CI runs the same checks.
3. Open the PR and fill in the template. Squash merge is used, so the PR title becomes the commit message.

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
