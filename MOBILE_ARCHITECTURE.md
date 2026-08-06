# FnB Cost Pro Existing Mobile Architecture

Reviewed: 2026-08-06 · Git commit: `c90f29cd99ae06ac3a3c004ca7724e9cdfb31b50`
Scope: `artifacts/fnb-cost-pro-mobile` (Expo app) and `artifacts/api-server` (mobile API) in this monorepo. The main FnB Cost Pro web app (`app.fnbcostpro.com`) is a **separate codebase on a separate VPS** and is only described here through its observable integration points.

Status vocabulary used throughout: **Implemented**, **Partially implemented**, **Planned/contract-only**, **Not found**.

---

## 1. Executive Summary

- **What it is:** A companion mobile app for the FnB Cost Pro restaurant inventory/cost platform. It is a **hybrid**: a native Expo (React Native) shell with native flows for AI camera scanning, catch-weight scanning, and voice waste capture, wrapped around embedded WebViews of the production web app for most day-to-day pages (dashboard, counts, recipes, reports, waste, items, stores).
- **Designed for:** On-the-floor restaurant staff doing inventory counts, receiving/weighing, and waste logging; managers reviewing dashboards (see §3).
- **Maturity:** Working development build used on real phones via Expo Go. Core scan and voice flows are implemented and smoke-tested; the web-side half of the voice-waste handoff is still pending on the web team (contract-only). No automated UI tests; one unit-test file exists (voice normalization). Auth in this workspace is a **dev-only login**; the production login endpoint lives in the main app.
- **Architecture pattern:** "Native chrome + native capture flows, web content pages." Authentication into web pages is via a `mobileToken` JWT passed in the URL and injected into page requests as a Bearer header.

## 2. Repository and Build Information

| Item | Value | Evidence |
|---|---|---|
| Framework | Expo SDK ~54.0.27, React Native 0.81.5, Expo Router ~6.0.17 | `artifacts/fnb-cost-pro-mobile/package.json` |
| Language | TypeScript ~5.9.2 | `package.json` |
| Package manager | pnpm (monorepo workspace `@workspace/fnb-cost-pro-mobile`) | root `pnpm-workspace.yaml` |
| Entry point | `expo-router/entry`; root layout `app/_layout.tsx` | `package.json:5` |
| Navigation | Expo Router: root Stack + bottom `Tabs` in `app/(tabs)/_layout.tsx` | `app/_layout.tsx` |
| Key libs | expo-camera, expo-image-picker, expo-audio, expo-secure-store, react-native-webview, AsyncStorage, React Query, Reanimated, i18next, zod | `package.json` |
| Expo config | `app.json` (mic permission strings + `expo-audio` plugin present) | `app.json` |
| Build profiles | **Not found** — no `eas.json`; app runs via Expo Go against workspace Metro | — |
| Bundle IDs / store config | Development-stage defaults in `app.json`; no store deployment config found | `app.json` |
| Environment | `EXPO_PUBLIC_DOMAIN`, `EXPO_PUBLIC_REPL_ID` injected by the dev workflow; backend URL user-configurable in Settings (default `https://app.fnbcostpro.com`) | workflow config; `context/ScanContext.tsx` |
| API server | `artifacts/api-server` Express + Drizzle, port from `PORT` (8080 dev), JWT auth | `artifacts/api-server/src/` |

No secrets or credential values are included in this document.

## 3. Current User Personas

Based on navigation and flows (uncertain items marked):

- **Inventory counter / floor staff** — count sessions, sweep scans, catch-weight scans, shelf pages. (Strongly supported: `app/session/*`, `app/camera.tsx`.)
- **Kitchen staff / chef** — voice waste logging, recipes tab. (Supported: `app/voice-waste.tsx`, `app/(tabs)/recipes.tsx`.)
- **Manager / F&B leader** — dashboard, reports (variance), stores. (Supported via embedded pages; *uncertain* whether managers are a primary audience or convenience.)
- **Global admin** — the web app shows a "Global Admin" context in embedded pages; the mobile app itself has no admin-specific UI. (*Uncertain / not a mobile persona.*)

## 4. Screen and Workflow Inventory

| Area | Screen or route | Native / Embedded | Current status | Primary files |
|---|---|---|---|---|
| Auth | `/login` | Native | Implemented (dev-login only in this workspace; see §6) | `app/login.tsx`, `context/AuthContext.tsx` |
| Home | `(tabs)/index` | Embedded (`/dashboard/mobile`) | Implemented | `app/(tabs)/index.tsx`, `components/WebSection.tsx` |
| Counts | `(tabs)/counts` | Embedded (`/inventory-sessions`) | Implemented | `app/(tabs)/counts.tsx` |
| Recipes | `(tabs)/recipes` | Embedded (`/recipes`) | Implemented | `app/(tabs)/recipes.tsx` |
| Reports | `(tabs)/reports` | Embedded (`/tfc/variance`) | Implemented | `app/(tabs)/reports.tsx` |
| Waste | `(tabs)/waste` | Embedded (`/waste`) + native voice FAB | Implemented (web draft-acceptance pending, §10) | `app/(tabs)/waste.tsx` |
| More | `(tabs)/more` | Native menu | Implemented | `app/(tabs)/more.tsx` |
| Generic web page | `/web-section` (params: path, title) | Embedded | Implemented (used by More: Inventory Items, Shelf Scans, Stores) | `app/web-section.tsx` |
| Settings | `/settings` | Native | Implemented (language, backend URL, account, Sign Out) | `app/settings.tsx` |
| AI sweep scan | `/camera` → `/results` | Native | Implemented | `app/camera.tsx`, `app/results.tsx` |
| Catch weight | modal in scan flows | Native | Implemented | `components/CatchWeightScanModal.tsx` |
| Session detail | `/session/[id]`, `/session/items`, `/session/item` | Native | Implemented (native session browsing) | `app/session/*` |
| Count entry (web) | `/session/count-web` | Embedded | Implemented — the active count path | `app/session/count-web.tsx` |
| Count entry (native) | `/session/count/[id]` | Native | **Legacy/unused** (removal tracked as a project task) | `app/session/count/[id].tsx` |
| Inventory (legacy wrapper) | `/inventory-web` | Embedded | Implemented; overlaps with Counts tab (legacy entry) | `app/inventory-web.tsx` |
| Voice waste | `/voice-waste` → `/waste-web` | Native → Embedded | Implemented on native/API side; web handoff contract-only | `app/voice-waste.tsx`, `app/waste-web.tsx`, `lib/wasteBridge.ts` |
| Not found | `/+not-found` | Native | Implemented | `app/+not-found.tsx` |

## 5. Native vs. Embedded Architecture

- **Native workflows:** login, settings, AI camera sweep scan + results/apply, catch-weight scan, native session browsing (`session/[id]`, `items`, `item`), voice waste recording, the More menu, and all navigation chrome (footer tabs, headers).
- **Embedded workflows:** dashboard, inventory sessions/counts, recipes, variance reports, waste page, inventory items, shelf scans, stores — all pages of the production web app loaded with `?embedded=true`.
- **WebView navigation:** each embedded screen is a `react-native-webview` instance managed by the shared `components/WebSection.tsx` (token load on focus, loading/error/auth-redirect overlays, Android hardware-back steps back through web history before popping). The web app must whitelist each route for embedded/mobile-token mode — see `docs/embedded-route-whitelist.md`; non-whitelisted routes render the web app's NotFound.
- **Auth into embedded pages:** `mobileToken` JWT appended to the URL on first load; an injected pre-content script persists it to `sessionStorage` (`fnbMobileToken`) and patches `fetch`/XHR to attach `Authorization: Bearer`. Two generations exist (see §12): `WebSection.tsx`/`inventory-web.tsx` attach the header to **all** requests; `waste-web.tsx` attaches it to **same-origin requests only** (the safer, newer pattern).
- **Duplicated native/web implementations:** count entry exists both natively (`session/count/[id]`, unused) and embedded (`session/count-web`, active). Inventory sessions are reachable via both the Counts tab and the older `inventory-web` wrapper.

## 6. Authentication and Session Flow

1. **Login request** — `AuthContext.login()` POSTs to `https://app.fnbcostpro.com/api/mobile/login` in production, or (only when `__DEV__` on native with `EXPO_PUBLIC_DOMAIN` set) to this workspace's `/api/mobile/dev-login`. The production endpoint is **not in this repo**; `dev-login` (dev-only, `NODE_ENV=development` gated) accepts any password, seeds/uses the first company+location, and signs a JWT with a **30-day** expiry (`artifacts/api-server/src/routes/mobile.ts`).
2. **Token returned** — `token` or `access_token` accepted.
3. **Storage** — `expo-secure-store` on native, `localStorage` on web; keys `fnb_auth_token`, `fnb_auth_user` (`context/AuthContext.tsx`).
4. **API requests** — Bearer header via the workspace API client's token getter; scan uploads set the header on XHR directly and log out on 401 (`app/camera.tsx`).
5. **Embedded pages** — the stored login JWT itself is passed as `mobileToken` in the page URL (§5). Note: the API exposes `GET /api/mobile/auth/web-token` minting a separate short-lived (300 s) `web-session` JWT, but **the mobile app does not use it** — a known mismatch worth resolving.
6. **Expiry/refresh** — no refresh-token flow. `WebSection` re-fetches the token when a tab regains focus after >5 minutes. JWT middleware verifies signature/expiry only.
7. **Logout** — Settings → Sign Out clears token+user; AuthGate (`app/_layout.tsx`) redirects to `/login`.
8. **Company/store context** — JWT carries `userId`/`companyId`; all API queries scope by `companyId`. Store/location selection happens per-flow (e.g. voice waste picks a location; scans use the active session's location).
9. **Revocation** — **Not found**: no server-side user-active/revocation check; a revoked user's JWT stays valid until expiry. Client clears local auth on 401 via the unauthorized handler.

## 7. Backend API Surface

All functional routes require Bearer JWT (`requireAuth`). Mounted under `/api/mobile` (`artifacts/api-server/src/routes/index.ts`).

| Endpoint | Method | Purpose | Used by file/screen | Notes |
|---|---|---|---|---|
| `/api/mobile/dev-login` | POST | Dev-only seeded login, 30d JWT | `context/AuthContext.tsx` (dev native only) | Must never ship to prod (tracked task) |
| `/api/mobile/auth/web-token` | GET | 300 s `web-session` JWT | **Unused by mobile** | Intended short-lived embed token |
| `/api/mobile/dashboard` | GET | Dashboard counts/recent sessions | Not called by native code | The embedded dashboard page calls it from within the WebView |
| `/api/mobile/sessions/active` | GET | Active sessions (optional location filter) | `hooks/useActiveSessions.ts`, `app/camera.tsx`, `app/inventory-web.tsx` | |
| `/api/mobile/locations` | GET | Company locations | `hooks/useLocations.ts`, `app/voice-waste.tsx` | |
| `/api/mobile/sessions/:id` | GET | Session detail + totals | `hooks/useSessionDetail.ts` | |
| `/api/mobile/sessions/:id/inventory` | GET | Inventory rows (filters) | `hooks/useSessionInventory.ts`, `app/results.tsx`, `hooks/useUpdateItemCount.ts` | |
| `/api/mobile/sessions/:id/items` | GET | Rows, compatibility shape | `hooks/useSessionItems.ts` | |
| `/api/mobile/sessions/:id/inventory` | DELETE | Reset filtered counts | No mobile caller found | |
| `/api/mobile/sessions/:id/inventory/:itemId` | PATCH | Replace count | No mobile caller found | |
| `/api/mobile/sessions` | POST | Create session | No mobile caller found | No company-ownership check on `locationId` (gap, §12) |
| `/api/mobile/sessions/:id/complete` | POST | Complete session | No mobile caller found | 403 cross-company |
| `/api/mobile/sweep-scan` | POST | Multi-image vision inventory scan | `app/camera.tsx` | gpt-4o |
| `/api/mobile/catch-weight-scan` | POST | Label/weight vision scan | `components/CatchWeightScanModal.tsx`, `app/camera.tsx` | gpt-4o-mini → gpt-4o fallback |
| `/api/mobile/sessions/:id/apply-scan` | POST | Apply scanned weight to a count line | `app/results.tsx` | |
| `/api/mobile/sessions/:id/lines/:lineId` | PATCH | Atomic `addQty` catch-weight accumulation | `CatchWeightScanModal.tsx`, `app/results.tsx` | |
| `/api/mobile/voice/waste/interpret` | POST | Audio (≤10 MB/60 s) or transcript → structured waste intents | `app/voice-waste.tsx` | whisper-1 + gpt-4o; untrusted-output normalization + tests |

Endpoints that exist but appear unused by the app: `auth/web-token`, session create/complete, inventory reset, per-item PATCH (these back web or future flows).

## 8. Inventory and Count Workflows

- **Store selection:** implicit — sessions carry a `locationId`; the scan flow uses the active session's location; voice waste asks the user to pick from `/api/mobile/locations`.
- **Session listing:** Counts tab (embedded `/inventory-sessions`) is the primary path; the native list (`hooks/useActiveSessions.ts`) backs the scan flow's session picker.
- **Create/resume:** creation happens in the web pages (native POST `/sessions` exists but is uncalled). Resuming = opening a session from the embedded list or native session detail.
- **Item loading:** native session screens page through `sessions/:id/inventory` / `/items`; `session/items.tsx` refetches every 5 s when grouped.
- **Saving quantities:** the active count-entry path is the **embedded** `count-web` page (web app saves). Scan-driven updates go through `apply-scan` (replace/add) and the atomic `lines/:lineId` `addQty` PATCH for catch-weight accumulation.
- **Catch weight:** implemented natively — scan label → parse weight → accumulate onto the count line; double-scan race hardening and running totals are open project tasks.
- **Completion/apply permissions:** `sessions/:id/complete` enforces company match (403); no role checks anywhere (§12).
- **Drafts/retry:** scan uploads surface errors with manual retry; no offline queue (§13).
- **Known concerns:** 5 s polling on grouped items (battery task open); counted totals resetting on incomplete API data is an open task.

## 9. Camera, Scan, and AI Workflows

Proven flows only:

| Scan type | Entry | Upload | Model | Results / errors |
|---|---|---|---|---|
| Inventory sweep | `app/camera.tsx` (expo-camera, multi-frame, photo library) | multipart POST `/api/mobile/sweep-scan` with session/category/location metadata | gpt-4o (`mobile.ts`) | Stored in `ScanContext`, routed to `app/results.tsx` for review/apply; upload errors surfaced, 401 → logout |
| Catch weight | `components/CatchWeightScanModal.tsx` (also from camera) | POST `/api/mobile/catch-weight-scan` | gpt-4o-mini (detail auto) with gpt-4o (detail high) fallback on malformed JSON/low confidence | Weight applied via atomic `addQty` PATCH; error shown, retry manual (auto-retry is an open task) |
| Voice waste | `app/voice-waste.tsx` (expo-audio) | POST `/api/mobile/voice/waste/interpret` (audio ≤10 MB/60 s or transcript + storeId) | whisper-1 transcription + gpt-4o interpretation (`voice-waste.ts`) | Normalized intents stored as an in-memory draft; handed to the web Waste page (§10) |

Label, invoice/receipt, recipe, and menu scanning: **Not found** in the mobile app (the web app has menu-scan pages, out of scope here).

## 10. Waste and Voice Functionality

- **Waste entry page:** embedded `/waste` (whitelisted for mobile-token mode as of Aug 2026) on the Waste tab, plus a native "Voice" FAB.
- **Voice capture:** implemented — record (≤60 s), interpret via `/api/mobile/voice/waste/interpret`, produce structured entries (`normalizeEntries()` treats model output as untrusted; 8 unit tests in `voice-waste.normalize.test.ts`).
- **Handoff bridge:** `lib/wasteBridge.ts` + `app/waste-web.tsx` implement a **versioned (v1) WebView bridge**: mandatory `FNB_WASTE_BRIDGE_READY` handshake (15 s timeout), draft delivery with 10 s ack timeout, requestId idempotency, session-scoped resend after page reloads, draft retained until `CREATED`/explicit discard. Full contract: `docs/waste-voice-bridge.md`.
- **Item/unit resolution:** deliberately **web-side** — the API only transcribes/extracts intent; the web app resolves catalog items, units, costing, and submits.
- **Status:** native + API sides implemented and phone-tested; **the web page's acceptance of the draft is contract-only** (pending web-team task). Until then users see a "page did not confirm" recoverable error with the draft kept safe. iOS handshake verification is an open task (Android tested).

## 11. Domain Context Handling

- **Company:** JWT `companyId`; all API scoping keys off it. DB table `companies`.
- **Store/property:** DB/API canonical term is **`locations`** (`locations` table). Dev seed names it "Test Store"; dashboard returns `locationName`.
- **Outlet / operating unit:** **Not found** as a distinct entity in the mobile API.
- **Inventory storage location:** **Not found** as a distinct entity; "location" doubles as both the business site and the inventory grouping/filter in session routes.
- **Ambiguity to fix in any new artifact:** the voice API calls the same `locations` row `storeId` (`voice-waste.ts`, `wasteBridge.ts` `WasteDraft.storeId`), while session routes call it `locationId`. "Location" is used ambiguously for site vs. item placement.

## 12. Permissions and Security

- **Scoping:** JWT signature/expiry verified (`requireAuth`); company isolation enforced on nearly all data routes (403/404 on cross-company).
- **Gaps found:** no role/permission model; no revocation check (30-day dev JWT stays valid); `POST /sessions` doesn't verify `locationId` belongs to the caller's company; `PATCH lines/:lineId` verifies session company but not the item's company independently.
- **Client gates:** AuthGate redirect to `/login`; WebSection detects in-page redirects to the web login and shows an auth error.
- **Secure storage:** expo-secure-store (native) / localStorage (web) for the auth token.
- **WebView security:** token travels in the page URL (visible in logs/history — the web team's checklist includes stripping it from logs); `waste-web.tsx` scopes the injected Authorization header to same-origin requests, but **`WebSection.tsx` and `inventory-web.tsx` inject it into all requests** — a token-leak risk if an embedded page ever calls third-party hosts. Aligning the older wrappers to the same-origin pattern is known debt.
- **Dev-login:** environment-gated but present in the codebase; keeping it out of production builds is an open project task.

## 13. Offline, Reliability, and Device Behavior

- **Offline support / retry queues / background uploads / push notifications / deep links / analytics / crash reporting:** **Not found.** The app assumes connectivity; failures surface as error cards with manual Retry.
- **Local drafts:** voice waste draft is **in-memory only** (deliberate; lost on app kill, retained across page reloads and bridge errors).
- **Permissions:** camera via expo-camera/image-picker; microphone via expo-audio with `app.json` permission strings; permission-denied paths route users to device settings.
- **App resume:** tabs keep their WebViews mounted; a tab refocused after >5 min reloads with a fresh token (`components/WebSection.tsx`). ErrorBoundary wraps the app.

## 14. Brand and Design System

- **Logo/assets:** `artifacts/fnb-cost-pro-mobile/assets/` (FnB Cost Pro logo used on login); login backgrounds fetched via `hooks/useBackgroundImages.ts`.
- **Colors:** centralized in `constants/colors.ts` via `hooks/useColors.ts` — primary green `#1B4332`, background `#F9FAFB`, foreground `#111827`, accent `#D97706`, destructive `#DC2626`, success `#059669`, border `#E5E7EB`, radius 12.
- **Typography:** Inter (400/500/600/700) via `@expo-google-fonts/inter`, loaded in `app/_layout.tsx`.
- **Navigation styling:** dark footer bar `#161616` (border `#262626`, active white, inactive `#8A8F98`) matching the web sidebar's dark theme; stack headers green `#1B4332`.
- **Reusable components:** `components/WebSection.tsx`, `CatchWeightScanModal.tsx`, `ErrorBoundary.tsx`, `ErrorFallback.tsx`, `KeyboardAwareScrollViewCompat.tsx`.
- **Brand mismatch:** native chrome uses the green/Inter identity while the current web app (see screenshots) trends dark-charcoal with orange CTAs; the footer bar matches the web sidebar, but native cards/headers are light-themed. No shared token file between web and mobile.

## 15. Floor Mode Relationship

**No references to "Floor Mode" were found anywhere in this repository** (code, docs, or configs). The repository provides no evidence of shared code, overlapping workflows, or deployment relationships with a Floor Mode app. Whether this app should replace, complement, or remain separate from any Floor Mode product **cannot be determined from this repo** — a human decision/input is required.

## 16. Known Legacy Code and Technical Debt

- Native count screen `app/session/count/[id].tsx` is unused but still registered (removal is an open project task).
- `app/inventory-web.tsx` overlaps with the Counts tab (older wrapper with its own header/home button).
- Broad (non-same-origin) Authorization injection in `components/WebSection.tsx` and `app/inventory-web.tsx` (vs. the safer `waste-web.tsx` pattern).
- Hard-coded `https://app.fnbcostpro.com` in `context/ScanContext.tsx`, `context/AuthContext.tsx`, `components/WebSection.tsx`, `hooks/useBackgroundImages.ts` (Settings can override the scan backend URL only).
- Dev-login endpoint in the API and env-gated dev login in AuthContext (open task to keep out of production).
- 18 pre-existing TypeScript errors in `artifacts/api-server/src/routes/mobile.ts` (drizzle `eq()` typing) — baseline, tracked as a task; mobile package typechecks clean.
- 5 s polling in `app/session/items.tsx` (battery task open).
- `mobileToken` passed in URLs (log/history exposure; web team asked to strip from logs).
- Tests: only `voice-waste.normalize.test.ts` (API, vitest). **No mobile UI/flow tests.**
- The unused `auth/web-token` short-lived token endpoint vs. the 30-day login JWT being reused as `mobileToken`.

## 17. What the New Mobile Artifact Should Reuse

| Existing capability | Reuse recommendation | Reason | Key files/endpoints |
|---|---|---|---|
| Auth storage + AuthGate pattern | Reuse directly | Proven SecureStore/JWT flow wired to the API client | `context/AuthContext.tsx`, `app/_layout.tsx` |
| `WebSection` embedded-page wrapper | Merge carefully | Solid loading/error/token pattern, but fix same-origin header scoping first | `components/WebSection.tsx` |
| Waste voice bridge protocol | Reuse directly | Versioned, idempotent, documented contract the web team is building against | `lib/wasteBridge.ts`, `docs/waste-voice-bridge.md` |
| Voice interpret endpoint | Reuse directly | Tested, normalized, model-agnostic response | `/api/mobile/voice/waste/interpret` |
| Sweep/catch-weight scan endpoints | Reuse directly | Working vision pipeline incl. atomic accumulation | `/api/mobile/sweep-scan`, `/catch-weight-scan`, `lines/:lineId` |
| Session read endpoints + hooks | Reuse directly | Stable read surface | `hooks/useSession*.ts` |
| Embedded route whitelist knowledge | Reuse directly | Hard-won constraint of the web app | `docs/embedded-route-whitelist.md` |
| Native count screen | Replace (delete) | Superseded by count-web | `app/session/count/[id].tsx` |
| `inventory-web` wrapper | Replace | Superseded by Counts tab | `app/inventory-web.tsx` |
| `auth/web-token` short-lived token | Investigate further | Exists but unused; adopting it would shrink the URL-token exposure window | `mobile.ts` |
| Design tokens (colors/fonts) | Merge carefully | Reuse palette, but reconcile with current web brand first | `constants/colors.ts` |

## 18. What Must Not Be Duplicated

A new artifact must **not** independently recreate:

- The login/token flow and storage keys (`fnb_auth_token`) — one auth source (`context/AuthContext.tsx`).
- The `mobileToken` WebView auth mechanism and its sessionStorage key (`fnbMobileToken`) — the web app's embedded mode depends on these exact conventions.
- The waste bridge message contract (`FNB_WASTE_*`, version 1) — the web team is implementing against `docs/waste-voice-bridge.md`; a second dialect would break both.
- The scan/AI endpoints and the atomic `addQty` accumulation contract — duplicating count-mutation logic risks double counting.
- The embedded route whitelist coordination — additions must go through the web team, not be worked around.
- Company-scoping conventions in the API (`companyId` from JWT).
- Brand assets and the color/typography tokens.

## 19. Open Questions

1. **Floor Mode:** no evidence in this repo (§15). Is the new artifact meant to replace it, absorb it, or coexist? Determines scope boundaries.
2. **Production login contract:** `POST /api/mobile/login` lives in the main app's codebase; its exact response shape/claims (vs. dev-login's) can't be verified here. Matters for any auth change.
3. **Token strategy:** should embedded pages move to the short-lived `auth/web-token` (300 s) instead of the long-lived login JWT in URLs? Security vs. UX tradeoff requiring a joint decision with the web team.
4. **Outlet/storage-location model:** the platform vocabulary (company → store → outlet → storage location) is richer than the single `locations` table visible here. Does the main app have entities the mobile API should adopt?
5. **Distribution plan:** no EAS/store configuration exists. Target stores, bundle IDs, and release channels are undecided.

## 20. Handoff Summary for the New Project

| Area | Existing implementation | Recommended future owner |
|---|---|---|
| Authentication | Native (SecureStore JWT; dev-login here, prod login in main app) | Native |
| Mobile home | Embedded `/dashboard/mobile` via WebSection | Embedded (web) |
| Inventory sessions | Embedded `/inventory-sessions` (Counts tab); native read hooks for scan flows | Embedded, native hooks retained |
| Count entry | Embedded `count-web` (native count screen is dead code) | Embedded (web) |
| Camera/AI scans | Native end-to-end (sweep, catch weight) against this API | Native |
| Voice waste | Native capture + API interpret; web accepts draft (pending) | Native capture, web resolution |
| Reporting | Embedded `/tfc/variance` | Embedded (web) |
| Floor Mode | No evidence in this repo | **Decision required** |
