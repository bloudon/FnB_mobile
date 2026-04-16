/**
 * Automated tests for /catch-weight-scan and /sessions/:id/apply-scan.
 * OpenAI is mocked — these tests provide deterministic regression coverage.
 *
 * Manual QA walkthrough (run against a live backend with a real OpenAI key):
 *
 * 1. Obtain a JWT for a test user:
 *    POST /api/mobile/auth/login  →  { token }
 *
 * 2. Photograph a thermal weight label (e.g. a vacuum-sealed protein package).
 *    Confirm the label shows a "Net Wt" or GS1-128 barcode (AI prefix 310x).
 *
 * 3. Upload the image and check parsing:
 *    curl -X POST https://<host>/api/mobile/catch-weight-scan \
 *      -H "Authorization: Bearer <token>" \
 *      -F "image=@label.jpg"
 *    Expected response shape: { netWeight: <number>, weightUnit: "lb", confidence: "high"|"low"|"none", packageCount: 1 }
 *    Verify netWeight matches the printed label value.
 *
 * 4. Create or identify an active session and a catch-weight inventory item, then apply the scan:
 *    curl -X POST https://<host>/api/mobile/sessions/<sessionId>/apply-scan \
 *      -H "Authorization: Bearer <token>" \
 *      -H "Content-Type: application/json" \
 *      -d '{ "lineId": "<inventoryItemId>", "weight": <netWeight from step 3> }'
 *    Expected response: { updated: true, lines: [{ lineId: "...", newQty: <weight> }] }
 *
 * 5. Verify the DB row:
 *    SELECT current_count FROM session_count_lines
 *    WHERE session_id = '<sessionId>' AND inventory_item_id = '<inventoryItemId>';
 *    Confirm current_count equals the weight applied in step 4.
 *
 * Edge cases to test manually:
 *    - Blurry / unreadable label → confidence should be "none", netWeight null
 *    - Label photo with no net weight field → same result
 *    - apply-scan with an itemId from a different company → 404
 */

import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { db } from "@workspace/db";
import {
  companies,
  users,
  sessions,
  inventoryItems,
  sessionCountLines,
  categories,
} from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";

const JWT_SECRET = "dev-secret-change-in-prod";

const mockCreate = vi.hoisted(() => vi.fn());

vi.mock("openai", () => {
  class MockOpenAI {
    chat = { completions: { create: mockCreate } };
    constructor(_opts?: unknown) {}
  }
  return { default: MockOpenAI };
});

async function importApp() {
  const mod = await import("../app.js");
  return mod.default;
}

function makeToken(userId: string, companyId: string, email: string): string {
  return jwt.sign({ userId, companyId, email }, JWT_SECRET, { expiresIn: 300 });
}

function makeGptResponse(payload: object): { choices: { message: { content: string } }[] } {
  return { choices: [{ message: { content: JSON.stringify(payload) } }] };
}

let testCompanyId: string;
let testUserId: string;
let testSessionId: string;
let testItemId: string;
let testCategoryId: string;
let authToken: string;

let otherCompanyId: string;
let otherItemId: string;

beforeAll(async () => {
  const ts = Date.now();

  const [company] = await db
    .insert(companies)
    .values({ name: `Test Co CW ${ts}` })
    .returning();
  testCompanyId = company.id;

  const [otherCompany] = await db
    .insert(companies)
    .values({ name: `Other Co catch-weight ${ts}` })
    .returning();
  otherCompanyId = otherCompany.id;

  const [otherItem] = await db
    .insert(inventoryItems)
    .values({ companyId: otherCompanyId, name: "Other Co Salmon", unit: "lb" })
    .returning();
  otherItemId = otherItem.id;

  const [user] = await db
    .insert(users)
    .values({
      companyId: testCompanyId,
      email: `cw-test-${Date.now()}@example.com`,
      passwordHash: "not-used",
      name: "Test User",
    })
    .returning();
  testUserId = user.id;
  authToken = makeToken(testUserId, testCompanyId, user.email);

  const [category] = await db
    .insert(categories)
    .values({
      companyId: testCompanyId,
      name: "Proteins",
      isCatchWeightCategory: true,
    })
    .returning();
  testCategoryId = category.id;

  const [item] = await db
    .insert(inventoryItems)
    .values({
      companyId: testCompanyId,
      name: "Ribeye",
      unit: "lb",
      categoryId: testCategoryId,
    })
    .returning();
  testItemId = item.id;

  const [session] = await db
    .insert(sessions)
    .values({ companyId: testCompanyId, name: "Weekly Count", startedAt: new Date() })
    .returning();
  testSessionId = session.id;
});

afterAll(async () => {
  await db.delete(sessionCountLines).where(eq(sessionCountLines.sessionId, testSessionId));
  await db.delete(sessions).where(eq(sessions.id, testSessionId));
  await db.delete(inventoryItems).where(eq(inventoryItems.id, testItemId));
  await db.delete(inventoryItems).where(eq(inventoryItems.id, otherItemId));
  await db.delete(categories).where(eq(categories.id, testCategoryId));
  await db.delete(users).where(eq(users.id, testUserId));
  await db.delete(companies).where(eq(companies.id, testCompanyId));
  await db.delete(companies).where(eq(companies.id, otherCompanyId));
});

beforeEach(() => {
  mockCreate.mockReset();
});

describe("POST /api/mobile/catch-weight-scan", () => {
  it("returns 401 when no auth token is provided", async () => {
    const app = await importApp();
    const res = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .attach("image", Buffer.from("fake"), { filename: "label.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(401);
  });

  it("returns 400 when no image is provided", async () => {
    const app = await importApp();
    const res = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .set("Authorization", `Bearer ${authToken}`);

    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
  });

  it("returns 400 with image-required message when multipart form has no image field", async () => {
    const app = await importApp();
    const res = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .set("Authorization", `Bearer ${authToken}`)
      .set("Content-Type", "multipart/form-data; boundary=----TestBoundary")
      .send("------TestBoundary--");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/image/i);
  });

  it("returns parsed netWeight with high confidence for a clear label", async () => {
    mockCreate.mockResolvedValue(makeGptResponse({ netWeight: 4.57, unit: "lb", confidence: "high" }));

    const app = await importApp();
    const res = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .set("Authorization", `Bearer ${authToken}`)
      .attach("image", Buffer.from("fake-jpeg-bytes"), { filename: "label.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(200);
    expect(res.body.netWeight).toBeCloseTo(4.57, 2);
    expect(res.body.weightUnit).toBe("lb");
    expect(res.body.confidence).toBe("high");
    expect(res.body.packageCount).toBe(1);
  });

  it("returns netWeight null and confidence none when label is unparseable (confidence: none)", async () => {
    mockCreate.mockResolvedValue(makeGptResponse({ netWeight: null, unit: "lb", confidence: "none" }));

    const app = await importApp();
    const res = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .set("Authorization", `Bearer ${authToken}`)
      .attach("image", Buffer.from("blurry-image-data"), { filename: "blurry.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(200);
    expect(res.body.netWeight).toBeNull();
    expect(res.body.confidence).toBe("none");
  });

  it("returns netWeight null and confidence none when AI returns non-JSON text", async () => {
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: "I cannot read that label, sorry." } }],
    });

    const app = await importApp();
    const res = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .set("Authorization", `Bearer ${authToken}`)
      .attach("image", Buffer.from("bad-image"), { filename: "bad.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(200);
    expect(res.body.netWeight).toBeNull();
    expect(res.body.confidence).toBe("none");
  });

  it("accepts multiple images and reports the correct packageCount", async () => {
    mockCreate.mockResolvedValue(makeGptResponse({ netWeight: 3.2, unit: "lb", confidence: "low" }));

    const app = await importApp();
    const res = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .set("Authorization", `Bearer ${authToken}`)
      .attach("image", Buffer.from("img1"), { filename: "a.jpg", contentType: "image/jpeg" })
      .attach("image", Buffer.from("img2"), { filename: "b.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(200);
    expect(res.body.packageCount).toBe(2);
    expect(res.body.confidence).toBe("low");
  });
});

describe("POST /api/mobile/sessions/:sessionId/apply-scan", () => {
  it("returns 401 when no auth token is provided", async () => {
    const app = await importApp();
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .send({ lineId: testItemId, weight: 4.57 });

    expect(res.status).toBe(401);
  });

  it("returns 400 when lineId is missing", async () => {
    const app = await importApp();
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ weight: 4.57 });

    expect(res.status).toBe(400);
  });

  it("returns 400 when weight is missing", async () => {
    const app = await importApp();
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: testItemId });

    expect(res.status).toBe(400);
  });

  it("returns 400 when weight is negative", async () => {
    const app = await importApp();
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: testItemId, weight: -1 });

    expect(res.status).toBe(400);
  });

  it("returns 400 when lineId is not a valid UUID", async () => {
    const app = await importApp();
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: "not-a-uuid", weight: 4.57 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/uuid/i);
  });

  it("returns 404 when session does not exist", async () => {
    const app = await importApp();
    const fakeSessionId = "00000000-0000-0000-0000-000000000000";
    const res = await request(app)
      .post(`/api/mobile/sessions/${fakeSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: testItemId, weight: 4.57 });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/session/i);
  });

  it("returns 404 when inventory item (lineId) does not exist", async () => {
    const app = await importApp();
    const fakeItemId = "00000000-0000-0000-0000-000000000001";
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: fakeItemId, weight: 4.57 });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/inventory item/i);
  });

  it("returns 404 when lineId belongs to a different company (cross-company IDOR protection)", async () => {
    const app = await importApp();
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: otherItemId, weight: 4.57 });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/inventory item/i);
  });

  it("happy path: creates a session count line and returns the applied weight", async () => {
    const app = await importApp();
    const weight = 4.57;
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: testItemId, weight });

    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(true);
    expect(res.body.lines).toHaveLength(1);
    expect(res.body.lines[0].lineId).toBe(testItemId);
    expect(res.body.lines[0].newQty).toBeCloseTo(weight, 2);

    const [dbLine] = await db
      .select()
      .from(sessionCountLines)
      .where(
        and(
          eq(sessionCountLines.sessionId, testSessionId),
          eq(sessionCountLines.inventoryItemId, testItemId)
        )
      );
    expect(dbLine).toBeDefined();
    expect(parseFloat(dbLine.currentCount)).toBeCloseTo(weight, 2);
  });

  it("upserts: calling apply-scan again with a new weight replaces the old value", async () => {
    const app = await importApp();
    const secondWeight = 6.12;
    const res = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: testItemId, weight: secondWeight });

    expect(res.status).toBe(200);
    expect(res.body.lines[0].newQty).toBeCloseTo(secondWeight, 2);

    const rows = await db
      .select()
      .from(sessionCountLines)
      .where(
        and(
          eq(sessionCountLines.sessionId, testSessionId),
          eq(sessionCountLines.inventoryItemId, testItemId)
        )
      );
    expect(rows).toHaveLength(1);
    expect(parseFloat(rows[0].currentCount)).toBeCloseTo(secondWeight, 2);
  });

  it("end-to-end flow: weight from catch-weight-scan is correctly applied via apply-scan", async () => {
    mockCreate.mockResolvedValue(makeGptResponse({ netWeight: 5.83, unit: "lb", confidence: "high" }));

    const app = await importApp();

    const scanRes = await request(app)
      .post("/api/mobile/catch-weight-scan")
      .set("Authorization", `Bearer ${authToken}`)
      .attach("image", Buffer.from("label-data"), { filename: "label.jpg", contentType: "image/jpeg" });

    expect(scanRes.status).toBe(200);
    const { netWeight } = scanRes.body;
    expect(netWeight).toBeCloseTo(5.83, 2);

    const applyRes = await request(app)
      .post(`/api/mobile/sessions/${testSessionId}/apply-scan`)
      .set("Authorization", `Bearer ${authToken}`)
      .send({ lineId: testItemId, weight: netWeight });

    expect(applyRes.status).toBe(200);
    expect(applyRes.body.updated).toBe(true);
    expect(applyRes.body.lines[0].newQty).toBeCloseTo(5.83, 2);

    const [dbLine] = await db
      .select()
      .from(sessionCountLines)
      .where(
        and(
          eq(sessionCountLines.sessionId, testSessionId),
          eq(sessionCountLines.inventoryItemId, testItemId)
        )
      );
    expect(parseFloat(dbLine.currentCount)).toBeCloseTo(5.83, 2);
  });
});
