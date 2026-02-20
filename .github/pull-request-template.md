## Summary

<!-- Brief description of what this PR does and why -->

## PromptBook Step

<!-- Reference the PromptBook step number, e.g. "Implements PromptBook Step 4A" -->

## Changes

<!-- List the key changes made -->

-

## Type of Change

- [ ] `feat` — New feature
- [ ] `fix` — Bug fix
- [ ] `refactor` — Code refactoring (no behavior change)
- [ ] `test` — Adding or updating tests
- [ ] `docs` — Documentation only
- [ ] `ci` — CI/CD changes
- [ ] `chore` — Maintenance / dependency updates

## Testing

<!-- How was this tested? Include commands run, scenarios covered -->

- [ ] Unit tests pass (`pnpm test:unit`)
- [ ] Integration tests pass (`pnpm test:integration`)
- [ ] Coverage thresholds met (`pnpm test:coverage`)

## Checklist

- [ ] TypeScript strict mode — no `any` types
- [ ] All tests pass (`pnpm test`)
- [ ] Linting passes (`pnpm lint`)
- [ ] Typecheck passes (`pnpm typecheck`)
- [ ] JSDoc on all exported functions
- [ ] No `console.log` — uses Pino logger
- [ ] No secrets in code, logs, or test fixtures
- [ ] Errors use `BastionError` hierarchy
- [ ] Input validated with Zod schemas
- [ ] OpenAPI spec updated (if routes changed)
- [ ] Package README updated (if public API changed)
