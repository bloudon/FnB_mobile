import { Router, type IRouter } from "express";
import jwt from "jsonwebtoken";
import { db } from "@workspace/db";
import {
  sessions,
  sessionCountLines,
  inventoryItems,
  categories,
  locations,
} from "@workspace/db/schema";
import { eq, and, sql, isNull, desc, asc } from "drizzle-orm";
import { requireAuth } from "../middlewares/requireAuth";
import { z } from "zod";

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
        isTareWeightCategory: categories.isTareWeightCategory,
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
        isTareWeightCategory: item.isTareWeightCategory ?? false,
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
        isTareWeightCategory: categories.isTareWeightCategory,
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
        isTareWeightCategory: item.isTareWeightCategory ?? false,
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

export default router;
