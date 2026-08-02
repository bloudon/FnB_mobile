---
name: Waste voice bridge contract
description: Native↔web handoff protocol for voice waste drafts; where the contract lives
---

The mobile app hands voice waste drafts to the main web app (app.fnbcostpro.com — separate codebase, not in this workspace) via a versioned WebView bridge (v1). Full contract with JSON examples: `docs/waste-voice-bridge.md`; native implementation: `artifacts/fnb-cost-pro-mobile/lib/wasteBridge.ts`.

Key invariants (do not weaken):
- Mandatory `FNB_WASTE_BRIDGE_READY` handshake before draft send; timeouts on both ready (15s) and ack (10s).
- Draft lives only in native memory; never in query strings. Cleared only on `FNB_WASTE_CREATED` or explicit cancel.
- `requestId` is the idempotency key on both sides.
- All incoming bridge messages are strictly shape-validated (`parseWebMessage`) — malformed messages are ignored, never crash.
- Injected Authorization header in waste-web is scoped to same-origin requests only (older wrapped screens inject unscoped — known debt).

**Why:** protocol changes must stay in lockstep with the external web team; breaking any invariant silently breaks the handoff on real devices.
