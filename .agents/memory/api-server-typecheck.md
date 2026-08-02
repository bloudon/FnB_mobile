---
name: API server typecheck baseline
description: Pre-existing type errors in api-server session routes; how to verify new code is clean
---

`pnpm --filter @workspace/api-server run typecheck` fails with 18 errors in `src/routes/mobile.ts` — drizzle-orm `eq()` overload mismatches. Verified pre-existing on a clean tree via `git stash`.

**Why:** esbuild builds without typechecking, so the server runs fine; the errors only surface in typecheck and can mask new errors.

**How to apply:** when adding api-server code, diff typecheck output against this baseline (or typecheck just the new files) instead of assuming a failure means your change broke it. Root `tsc --build` (libs) and mobile-app typecheck should stay at zero errors.
