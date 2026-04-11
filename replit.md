# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

## Artifacts

### API Server (`artifacts/api-server`)
Express 5 API server. Serves at `/api`. Uses Drizzle ORM + PostgreSQL.

### FNB Cost Pro Mobile (`artifacts/fnb-cost-pro-mobile`)
Expo React Native mobile companion app for the FNB Cost Pro restaurant platform.

**Purpose:** Extends FNB Cost Pro with mobile inventory scanning. Staff point their camera at shelves/invoices and the image is sent to the VPS for GPT-4o processing.

**Screens:**
- **Home** (`app/(tabs)/index.tsx`) — branded landing with "Scan Inventory" CTA and settings nav
- **Camera** (`app/camera.tsx`) — live camera with capture + gallery picker, uploads to `/verify-inventory`
- **Results** (`app/results.tsx`) — displays parsed inventory response (items list + raw JSON)
- **Settings** (`app/settings.tsx`) — backend URL override with AsyncStorage persistence

**Key files:**
- `context/ScanContext.tsx` — shared state: backendUrl (persisted) + lastResult
- `constants/colors.ts` — FNB Cost Pro brand tokens (forest green primary, amber accent)
- `app/_layout.tsx` — root Stack layout with ScanProvider

**Backend integration:**
- Default URL: `https://app.fnbcostpro.com`
- Upload endpoint: `POST /verify-inventory` (multipart/form-data, field: `image`)
- Response is displayed on the Results screen
- URL can be overridden in Settings (saved to AsyncStorage)

**Dependencies:**
- `expo-camera` — live camera preview and capture
- `expo-file-system` — File class for multipart upload
- `expo-image-picker` — gallery/library access
- `@react-native-async-storage/async-storage` — settings persistence
