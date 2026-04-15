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

**Mobile API routes** (`src/routes/mobile.ts`):
- `POST /api/mobile/login` — JWT auth
- `GET /api/mobile/sessions/active` — list active sessions (optional `?locationId=`)
- `GET /api/mobile/sessions/:sessionId` — session detail with categories and locations breakdown
- `GET /api/mobile/sessions/:sessionId/inventory` — all inventory items with counts; supports `?categoryId=` / `?locationId=` filter
- `GET /api/mobile/sessions/:sessionId/items` — same data as inventory but ordered by name; supports `?categoryId=` / `?locationId=` filter
- `PATCH /api/mobile/sessions/:sessionId/inventory/:itemId` — save count for a single item
- `POST /api/mobile/sweep-scan` — GPT-4o multi-frame image scan

### FNB Cost Pro Mobile (`artifacts/fnb-cost-pro-mobile`)
Expo React Native mobile companion app for the FNB Cost Pro restaurant platform.

**Purpose:** Progressive disclosure inventory counting flow — pick a session → pick a segment (category or location) → count item by item. AI camera scan available at both segment and item level as a shortcut.

**Screens:**
- **Home** (`app/(tabs)/index.tsx`) — greeting with business/location subtitle, "Start New Inventory" (→ `/new-count?embedded=true`), "Active Sessions" paging card showing date, ★ Power badge, location breakdown rows (name / items / $value), Resume button (→ `/count/{id}?embedded=true`), dot + arrow pager for multiple sessions; empty state when none active
- **Camera** (`app/camera.tsx`) — live camera capture, uploads to `/api/mobile/sweep-scan`
- **Results** (`app/results.tsx`) — scan results; if `selectedItemId` is set in context, shows "Apply count" card to apply AI-recognized count directly to the item via PATCH
- **Settings** (`app/settings.tsx`) — backend URL override, logout
- **Count Screen** (`app/session/count/[id].tsx`) — filtered inventory list; shows segment detail card (progress + Scan Segment button) when `groupName` param is set; each item row taps to navigate to item detail
- **Item Detail** (`app/session/item.tsx`) — large count +/- and tap-to-type input for a single item; camera icon in header triggers item-level scan (sets `selectedItemId` in context)
- **Session Detail** (`app/session/[id].tsx`) — read-only overview with category/location breakdown
- **Items Read-only** (`app/session/items.tsx`) — read-only item list (navigated from session detail)

**Key context/hooks:**
- `context/ScanContext.tsx` — shared state: `backendUrl`, `lastResult`, `selectedSessionId`, `selectedLocationId`, `selectedItemId`, `selectedItemName`
- `hooks/useDashboard.ts` — calls `/api/mobile/dashboard` (name/store) + `/api/mobile/sessions/active` (rich session data: `locations[]`, `totalItems`, `totalValue`, `isPowerSession`, `scanCount`) in parallel; `RecentSession` shape includes all production fields
- `hooks/useSessionInventory.ts` — fetches inventory with optional `filter?: {categoryId?, locationId?}` param
- `hooks/useSessionDetail.ts` — fetches session detail with categories and locations
- `hooks/useSessionItems.ts` — fetches items list with filter support
- `hooks/useUpdateItemCount.ts` — debounced PATCH for saving counts with flush-on-background
- `constants/colors.ts` — FNB Cost Pro brand tokens (forest green `#1B4332` primary, amber `#D97706` accent)

**Backend integration:**
- Default URL: `https://app.fnbcostpro.com`
- SecureStore/AsyncStorage keys: `fnb_auth_token`, `fnb_auth_user`, `fnb_backend_url`, `fnb_selected_location_id`

**Dependencies:**
- `expo-camera` — live camera preview and capture
- `expo-file-system` — File class for multipart upload
- `expo-image-picker` — gallery/library access
- `@react-native-async-storage/async-storage` — settings persistence
