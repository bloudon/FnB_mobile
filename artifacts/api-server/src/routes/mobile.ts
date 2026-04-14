import { Router, type IRouter } from "express";
import jwt from "jsonwebtoken";
import multer from "multer";
import OpenAI from "openai";
import { db } from "@workspace/db";
import {
  sessions,
  sessionCountLines,
  inventoryItems,
  categories,
  locations,
  companies,
  users,
} from "@workspace/db/schema";
import { eq, and, sql, isNull, desc, asc } from "drizzle-orm";
import { requireAuth } from "../middlewares/requireAuth";
import { z } from "zod";

const upload = multer({ storage: multer.memoryStorage(), limits: { files: 5, fileSize: 20 * 1024 * 1024 } });

function buildOpenAIClient(): OpenAI {
  const baseURL = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? "placeholder";
  return new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
}

const JWT_SECRET = process.env.JWT_SECRET ?? "dev-secret-change-in-prod";

const router: IRouter = Router();

router.get("/auth/web-token", requireAuth, (req, res) => {
  const { userId, companyId, email } = req.user!;
  const webToken = jwt.sign(
    { userId, companyId, email, type: "web-session" },
    JWT_SECRET,
    { expiresIn: 300 }
  );
  res.json({ webToken, expiresIn: 300 });
});

router.get("/dashboard", requireAuth, async (req, res) => {
  const { userId, companyId } = req.user!;
  const locationId = typeof req.query.locationId === "string" ? req.query.locationId : null;

  const [company] = await db
    .select({ name: companies.name })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);

  const [userRow] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  let locationName: string | null = null;
  if (locationId) {
    const [loc] = await db
      .select({ name: locations.name })
      .from(locations)
      .where(and(eq(locations.id, locationId), eq(locations.companyId, companyId)))
      .limit(1);
    locationName = loc?.name ?? null;
  }

  res.json({
    businessName: company?.name ?? null,
    locationName,
    userName: userRow?.name ?? null,
    recentScans: [],
  });
});

const CreateSessionSchema = z.object({
  name: z.string().min(1, "name is required"),
  locationId: z.string().uuid().optional(),
});

const UpdateCountSchema = z.object({
  count: z.number(),
});

router.get("/sessions/active", requireAuth, async (req, res) => {
  const companyId = req.user!.companyId;
  const { locationId } = req.query;

  const whereClause =
    locationId && typeof locationId === "string"
      ? and(
          eq(sessions.companyId, companyId),
          isNull(sessions.completedAt),
          eq(sessions.locationId, locationId)
        )
      : and(eq(sessions.companyId, companyId), isNull(sessions.completedAt));

  const activeSessions = await db
    .select({
      id: sessions.id,
      name: sessions.name,
      startedAt: sessions.startedAt,
      locationId: sessions.locationId,
    })
    .from(sessions)
    .where(whereClause)
    .orderBy(desc(sessions.startedAt));

  res.json(
    activeSessions.map((s) => ({
      id: s.id,
      name: s.name,
      startedAt: s.startedAt.toISOString(),
      locationId: s.locationId ?? null,
      scanCount: 0,
    }))
  );
});

router.get("/locations", requireAuth, async (req, res) => {
  const companyId = req.user!.companyId;

  const locs = await db
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(eq(locations.companyId, companyId))
    .orderBy(asc(locations.name));

  res.json(locs);
});

router.get("/sessions/:sessionId", requireAuth, async (req, res) => {
  const { sessionId } = req.params;
  const companyId = req.user!.companyId;

  const session = await db.query.sessions.findFirst({
    where: and(eq(sessions.id, sessionId), eq(sessions.companyId, companyId)),
  });

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  const items = await db
    .select({
      id: inventoryItems.id,
      categoryId: inventoryItems.categoryId,
      categoryName: categories.name,
      locationId: inventoryItems.locationId,
      locationName: locations.name,
      currentCount: sql<string>`COALESCE(${sessionCountLines.currentCount}, '0')`,
    })
    .from(inventoryItems)
    .leftJoin(categories, eq(inventoryItems.categoryId, categories.id))
    .leftJoin(locations, eq(inventoryItems.locationId, locations.id))
    .leftJoin(
      sessionCountLines,
      and(
        eq(sessionCountLines.inventoryItemId, inventoryItems.id),
        eq(sessionCountLines.sessionId, sessionId)
      )
    )
    .where(eq(inventoryItems.companyId, companyId));

  const categoryMap = new Map<
    string,
    { id: string; name: string; itemCount: number; countedItems: number }
  >();
  const locationMap = new Map<
    string,
    { id: string; name: string; itemCount: number; countedItems: number }
  >();

  let totalItems = 0;
  let countedItems = 0;

  for (const item of items) {
    totalItems++;
    const isCounted = parseFloat(item.currentCount) > 0;
    if (isCounted) countedItems++;

    if (item.categoryId) {
      if (!categoryMap.has(item.categoryId)) {
        categoryMap.set(item.categoryId, {
          id: item.categoryId,
          name: item.categoryName ?? "",
          itemCount: 0,
          countedItems: 0,
        });
      }
      const cat = categoryMap.get(item.categoryId)!;
      cat.itemCount++;
      if (isCounted) cat.countedItems++;
    }

    if (item.locationId) {
      if (!locationMap.has(item.locationId)) {
        locationMap.set(item.locationId, {
          id: item.locationId,
          name: item.locationName ?? "",
          itemCount: 0,
          countedItems: 0,
        });
      }
      const loc = locationMap.get(item.locationId)!;
      loc.itemCount++;
      if (isCounted) loc.countedItems++;
    }
  }

  const sortByName = <T extends { name: string }>(arr: T[]) =>
    arr.sort((a, b) => a.name.localeCompare(b.name));

  res.json({
    id: session.id,
    name: session.name,
    startedAt: session.startedAt.toISOString(),
    totalItems,
    countedItems,
    totalValue: 0,
    categories: sortByName([...categoryMap.values()]).map((c) => ({
      ...c,
      value: 0,
    })),
    locations: sortByName([...locationMap.values()]).map((l) => ({
      ...l,
      value: 0,
    })),
  });
});

router.get(
  "/sessions/:sessionId/inventory",
  requireAuth,
  async (req, res) => {
    const { sessionId } = req.params;
    const companyId = req.user!.companyId;
    const { categoryId: filterCategoryId, locationId: filterLocationId } = req.query;

    const session = await db.query.sessions.findFirst({
      where: and(eq(sessions.id, sessionId), eq(sessions.companyId, companyId)),
    });

    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    let itemWhere = eq(inventoryItems.companyId, companyId);
    if (filterCategoryId && typeof filterCategoryId === "string") {
      itemWhere = and(itemWhere, eq(inventoryItems.categoryId, filterCategoryId))!;
    }
    if (filterLocationId && typeof filterLocationId === "string") {
      itemWhere = and(itemWhere, eq(inventoryItems.locationId, filterLocationId))!;
    }

    const items = await db
      .select({
        id: inventoryItems.id,
        name: inventoryItems.name,
        unit: inventoryItems.unit,
        categoryId: inventoryItems.categoryId,
        categoryName: categories.name,
        isCatchWeightCategory: categories.isCatchWeightCategory,
        locationId: inventoryItems.locationId,
        locationName: locations.name,
        currentCount: sql<number>`COALESCE(${sessionCountLines.currentCount}, 0)`,
        expectedCount: inventoryItems.expectedCount,
      })
      .from(inventoryItems)
      .leftJoin(categories, eq(inventoryItems.categoryId, categories.id))
      .leftJoin(locations, eq(inventoryItems.locationId, locations.id))
      .leftJoin(
        sessionCountLines,
        and(
          eq(sessionCountLines.inventoryItemId, inventoryItems.id),
          eq(sessionCountLines.sessionId, sessionId)
        )
      )
      .where(itemWhere);

    res.json(
      items.map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit ?? null,
        categoryId: item.categoryId ?? "",
        categoryName: item.categoryName ?? "",
        isCatchWeightCategory: item.isCatchWeightCategory ?? false,
        locationId: item.locationId ?? null,
        locationName: item.locationName ?? null,
        currentCount: Number(item.currentCount),
        expectedCount:
          item.expectedCount != null ? Number(item.expectedCount) : null,
      }))
    );
  }
);

router.get(
  "/sessions/:sessionId/items",
  requireAuth,
  async (req, res) => {
    const { sessionId } = req.params;
    const companyId = req.user!.companyId;
    const { categoryId: filterCategoryId, locationId: filterLocationId } = req.query;

    const session = await db.query.sessions.findFirst({
      where: and(eq(sessions.id, sessionId), eq(sessions.companyId, companyId)),
    });

    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    let itemWhere = eq(inventoryItems.companyId, companyId);
    if (filterCategoryId && typeof filterCategoryId === "string") {
      itemWhere = and(itemWhere, eq(inventoryItems.categoryId, filterCategoryId))!;
    }
    if (filterLocationId && typeof filterLocationId === "string") {
      itemWhere = and(itemWhere, eq(inventoryItems.locationId, filterLocationId))!;
    }

    const items = await db
      .select({
        id: inventoryItems.id,
        name: inventoryItems.name,
        unit: inventoryItems.unit,
        categoryId: inventoryItems.categoryId,
        categoryName: categories.name,
        isCatchWeightCategory: categories.isCatchWeightCategory,
        locationId: inventoryItems.locationId,
        locationName: locations.name,
        currentCount: sql<number>`COALESCE(${sessionCountLines.currentCount}, 0)`,
        expectedCount: inventoryItems.expectedCount,
      })
      .from(inventoryItems)
      .leftJoin(categories, eq(inventoryItems.categoryId, categories.id))
      .leftJoin(locations, eq(inventoryItems.locationId, locations.id))
      .leftJoin(
        sessionCountLines,
        and(
          eq(sessionCountLines.inventoryItemId, inventoryItems.id),
          eq(sessionCountLines.sessionId, sessionId)
        )
      )
      .where(itemWhere)
      .orderBy(asc(inventoryItems.name));

    res.json(
      items.map((item) => ({
        id: item.id,
        name: item.name,
        unit: item.unit ?? null,
        categoryId: item.categoryId ?? "",
        categoryName: item.categoryName ?? "",
        isCatchWeightCategory: item.isCatchWeightCategory ?? false,
        locationId: item.locationId ?? null,
        locationName: item.locationName ?? null,
        currentCount: Number(item.currentCount),
        quantity: Number(item.currentCount),
        count: Number(item.currentCount),
        value: 0,
        expectedCount:
          item.expectedCount != null ? Number(item.expectedCount) : null,
      }))
    );
  }
);

router.patch(
  "/sessions/:sessionId/inventory/:itemId",
  requireAuth,
  async (req, res) => {
    const { sessionId, itemId } = req.params;
    const companyId = req.user!.companyId;

    const parsed = UpdateCountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "count must be a number" });
      return;
    }
    const { count } = parsed.data;

    const session = await db.query.sessions.findFirst({
      where: and(eq(sessions.id, sessionId), eq(sessions.companyId, companyId)),
    });

    if (!session) {
      res.status(404).json({ error: "Session not found" });
      return;
    }

    const item = await db.query.inventoryItems.findFirst({
      where: and(
        eq(inventoryItems.id, itemId),
        eq(inventoryItems.companyId, companyId)
      ),
    });

    if (!item) {
      res.status(404).json({ error: "Inventory item not found" });
      return;
    }

    const [line] = await db
      .insert(sessionCountLines)
      .values({
        sessionId,
        inventoryItemId: itemId,
        currentCount: String(count),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [sessionCountLines.sessionId, sessionCountLines.inventoryItemId],
        set: {
          currentCount: String(count),
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({
      sessionId,
      itemId,
      currentCount: Number(line.currentCount),
    });
  }
);

router.post("/sessions", requireAuth, async (req, res) => {
  const companyId = req.user!.companyId;

  const parsed = CreateSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({ error: parsed.error.issues[0]?.message ?? "Invalid request" });
    return;
  }
  const { name, locationId } = parsed.data;

  const [session] = await db
    .insert(sessions)
    .values({
      companyId,
      name,
      locationId: locationId ?? null,
      startedAt: new Date(),
    })
    .returning();

  res.status(201).json(session);
});

router.post("/sessions/:sessionId/complete", requireAuth, async (req, res) => {
  const { sessionId } = req.params;
  const companyId = req.user!.companyId;

  const session = await db.query.sessions.findFirst({
    where: eq(sessions.id, sessionId),
  });

  if (!session) {
    res.status(404).json({ error: "Session not found" });
    return;
  }

  if (session.companyId !== companyId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  if (session.completedAt) {
    res.status(409).json({ error: "Session is already completed" });
    return;
  }

  const [updated] = await db
    .update(sessions)
    .set({ completedAt: new Date() })
    .where(eq(sessions.id, sessionId))
    .returning();

  res.json(updated);
});

const GENERAL_SWEEP_SYSTEM_PROMPT = `You are an expert inventory counter for a restaurant or food-service operation.
You will receive one or more photos of a shelf, walk-in cooler, or storage area.
Identify every distinct product visible. For each product, estimate the total quantity across all images.
Respond ONLY with valid JSON in this exact shape — no markdown, no explanation:
{
  "items": [
    { "name": "<product name>", "qty": <number>, "unit": "<cases|bottles|bags|cans|lbs|each|etc>", "confidence": "<high|medium|low>" }
  ],
  "frameCount": <number of images analysed>,
  "notes": ["<any important observation>"]
}
Rules:
- Merge the same product across multiple frames; do not double-count.
- Use the most specific product name visible on the label (e.g. "Sysco Canola Oil 1gal" not just "Oil").
- For confidence: high = label clearly visible, medium = partially obscured, low = estimated from shape/colour.
- If a product appears in multiple frames at different levels, average or sum as appropriate.
- Respond only with the JSON object — no markdown fences.`;

const CATCH_WEIGHT_SYSTEM_PROMPT = `You are a precision label-reading assistant for a restaurant inventory system.
You will receive one or more photos of thermal weight labels on protein (meat, seafood, poultry) packages.
Your ONLY job is to extract the NET weight of the package from the label.

Priority order for reading weight:
1. GS1-128 barcode: if a barcode is visible, look for digits following the Application Identifier (AI) prefix 310x (e.g. 3102, 3103, 3105). The digits after the prefix encode the weight — e.g. "3102 001250" means 12.50 lb (the last N digits are decimal). Use this as the most reliable source.
2. Printed text: look for fields labelled "Net Wt", "Net Weight", "Lbs", "Total Weight", "NW", or similar. Extract the numeric value.
3. Do NOT use gross weight, tare weight, or shipping weight.

Respond ONLY with valid JSON in this exact shape — no markdown, no explanation:
{
  "netWeight": <number or null>,
  "unit": "lb",
  "confidence": "<high|low|none>"
}

Confidence levels:
- "high": you read the value clearly from barcode AI 310x or a clearly printed label field.
- "low": value was partially obscured, inferred, or you are not fully certain.
- "none": you cannot determine a net weight — set netWeight to null.

If multiple images show the same label, use the clearest reading.
Respond only with the JSON object — no markdown fences.`;

router.post(
  "/sweep-scan",
  requireAuth,
  upload.array("image", 5),
  async (req, res) => {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      res.status(400).json({ error: "At least one image is required." });
      return;
    }

    const mode: string = typeof req.body?.mode === "string" ? req.body.mode : "sweep";
    const isCatchWeight = mode === "catchWeight";

    const imageMessages: OpenAI.Chat.ChatCompletionContentPart[] = files.map((file) => ({
      type: "image_url" as const,
      image_url: {
        url: `data:${file.mimetype};base64,${file.buffer.toString("base64")}`,
        detail: "high" as const,
      },
    }));

    const systemPrompt = isCatchWeight ? CATCH_WEIGHT_SYSTEM_PROMPT : GENERAL_SWEEP_SYSTEM_PROMPT;
    const userText = isCatchWeight
      ? `Please read the net weight from ${files.length === 1 ? "this label" : "these labels"}.`
      : `Please identify and count all inventory items visible across these ${files.length} image(s).`;

    const openai = buildOpenAIClient();

    let rawContent: string;
    try {
      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        max_tokens: 2048,
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              ...imageMessages,
            ],
          },
        ],
      });
      rawContent = completion.choices[0]?.message?.content ?? "";
    } catch (err) {
      const message = err instanceof Error ? err.message : "GPT-4o request failed";
      res.status(502).json({ error: message });
      return;
    }

    const jsonStr = rawContent.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      res.status(200).json({ raw: rawContent, parseError: "Could not parse GPT response as JSON" });
      return;
    }

    if (isCatchWeight) {
      const obj = parsed as Record<string, unknown>;
      const rawWeight = obj["netWeight"];
      const netWeight: number | null =
        typeof rawWeight === "number" && isFinite(rawWeight) && rawWeight > 0
          ? rawWeight
          : null;
      const rawConf = obj["confidence"];
      const confidence: "high" | "low" | "none" =
        rawConf === "high" || rawConf === "low" ? rawConf : "none";
      res.json({
        mode: "catchWeight",
        netWeight,
        unit: "lb",
        confidence,
      });
    } else {
      const obj = parsed as Record<string, unknown>;
      const items = Array.isArray(obj["items"]) ? obj["items"] : [];
      const notes = Array.isArray(obj["notes"])
        ? (obj["notes"] as unknown[]).filter((n): n is string => typeof n === "string")
        : [];
      res.json({
        mode: "sweep",
        items,
        frameCount: files.length,
        notes,
      });
    }
  }
);

export default router;
