import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { sessionCountLines, sessions } from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { z } from "zod";
import healthRouter from "./health";
import mobileRouter from "./mobile";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/mobile", mobileRouter);

// PATCH /api/inventory-count-lines/:lineId
// Production-compatible endpoint for manually confirming a catch-weight value.
// body: { addQty: number, accumulate: true }
// Response: { qty: number, lineId: string }
const PatchCountLineSchema = z.object({
  addQty: z.number().positive("addQty must be a positive number"),
  accumulate: z.literal(true),
});

router.patch(
  "/inventory-count-lines/:lineId",
  requireAuth,
  async (req, res) => {
    const { lineId } = req.params;
    const parsed = PatchCountLineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid request" });
      return;
    }
    const { addQty } = parsed.data;
    const companyId = req.user!.companyId;

    // Verify the line exists and belongs to a session for this company
    const [existing] = await db
      .select({ inventoryItemId: sessionCountLines.inventoryItemId })
      .from(sessionCountLines)
      .innerJoin(sessions, eq(sessions.id, sessionCountLines.sessionId))
      .where(
        and(
          eq(sessionCountLines.inventoryItemId, lineId),
          eq(sessions.companyId, companyId)
        )
      )
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "Count line not found" });
      return;
    }

    const [updated] = await db
      .update(sessionCountLines)
      .set({
        currentCount: sql`${sessionCountLines.currentCount}::numeric + ${addQty}`,
        updatedAt: new Date(),
      })
      .where(eq(sessionCountLines.inventoryItemId, lineId))
      .returning();

    res.json({
      qty: Number(updated.currentCount),
      lineId,
    });
  }
);

export default router;
