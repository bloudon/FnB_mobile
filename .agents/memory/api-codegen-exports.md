---
name: Codegen export collision
description: Rules for lib/api-zod & lib/api-client-react after orval codegen
---

After editing `lib/api-spec/openapi.yaml`, run `pnpm --filter @workspace/api-spec run codegen` (orval → api-client-react + api-zod).

Rules learned:
- `lib/api-zod/src/index.ts` must re-export only `./generated/api`. Re-exporting `./generated/types` too causes duplicate-name collisions.
- Spec fields of `format: binary` generate `Blob`/`File` types, so `lib/api-zod/tsconfig.json` needs `"lib": ["dom", "es2022"]`.

**Why:** both were discovered as build breakage after adding a multipart (file upload) endpoint to the spec.
