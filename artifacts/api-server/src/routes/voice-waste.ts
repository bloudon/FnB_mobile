import { randomUUID } from "node:crypto";
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import OpenAI, { toFile } from "openai";
import { db } from "@workspace/db";
import { locations } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { requireAuth } from "../middlewares/requireAuth";

// ---------------------------------------------------------------------------
// POST /api/mobile/voice/waste/interpret
//
// Voice-waste groundwork: transcribe spoken waste reports and extract spoken
// intents ONLY. This endpoint never touches the catalog — item/unit/reason
// resolution, costing, and submission belong to the main application's Waste
// wizard. Raw audio is transient (memory storage, discarded after the request).
// ---------------------------------------------------------------------------

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_AUDIO_SECONDS = 60;
const MAX_TRANSCRIPT_CHARS = 4000;
const MAX_ENTRIES = 10;
const MAX_TEXT_FIELD_CHARS = 300;

const ACCEPTED_AUDIO_MIMETYPES = new Set([
  "audio/m4a",
  "audio/x-m4a",
  "audio/mp4",
  "audio/aac",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/3gpp",
  "audio/ogg",
]);

const REASON_CODES = [
  "SPOILED",
  "DAMAGED",
  "OVERPRODUCTION",
  "DROPPED",
  "CUSTOMER_COMPLAINT",
  "QUALITY",
  "OTHER",
] as const;

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: MAX_AUDIO_BYTES },
  fileFilter: (_req, file, cb) => {
    // Some devices report codec suffixes (e.g. "audio/mp4;codecs=mp4a")
    const base = file.mimetype.split(";")[0].trim().toLowerCase();
    if (ACCEPTED_AUDIO_MIMETYPES.has(base) || base.startsWith("audio/")) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported audio format: ${file.mimetype}`));
    }
  },
});

function buildOpenAIClient(): OpenAI {
  const baseURL = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? "placeholder";
  return new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
}

const BodySchema = z.object({
  storeId: z.string().uuid("storeId must be a valid UUID"),
  transcript: z.string().trim().min(1).max(MAX_TRANSCRIPT_CHARS).optional(),
  durationSeconds: z.coerce.number().positive().optional(),
});

// Spoken-intent schema: spokenItem required non-empty; everything else
// nullable. The API never invents values — the web wizard resolves gaps.
const ModelEntrySchema = z.object({
  spokenItem: z.string(),
  wasteType: z.enum(["inventory", "menu_item"]).nullable().catch(null),
  qty: z.number().nullable().catch(null),
  spokenUnit: z.string().nullable().catch(null),
  reasonCode: z.enum(REASON_CODES).nullable().catch(null),
  notes: z.string().nullable().catch(null),
});

const ModelOutputSchema = z.object({
  entries: z.array(z.unknown()).catch([]),
  warnings: z.array(z.string()).catch([]),
});

export interface VoiceWasteEntry {
  spokenItem: string;
  wasteType: "inventory" | "menu_item" | null;
  qty: number | null;
  spokenUnit: string | null;
  reasonCode: (typeof REASON_CODES)[number] | null;
  notes: string | null;
}

const INTERPRET_SYSTEM_PROMPT = `You are a spoken-intent extractor for a restaurant waste-logging system.
You receive the transcript of an employee speaking about food waste (possibly in a noisy kitchen).
Extract each distinct waste event mentioned. Do NOT resolve items to any catalog — repeat exactly what was spoken.

Respond ONLY with valid JSON in this exact shape — no markdown, no explanation:
{
  "entries": [
    {
      "spokenItem": "<the item exactly as spoken, e.g. 'ribeye steaks'>",
      "wasteType": "inventory" | "menu_item" | null,
      "qty": <number> | null,
      "spokenUnit": "<unit exactly as spoken, e.g. 'pounds', 'portions'>" | null,
      "reasonCode": "SPOILED" | "DAMAGED" | "OVERPRODUCTION" | "DROPPED" | "CUSTOMER_COMPLAINT" | "QUALITY" | "OTHER" | null,
      "notes": "<any extra spoken context>" | null
    }
  ],
  "warnings": ["<ambiguities or parts of the transcript you could not confidently interpret>"]
}

Rules:
- NEVER invent or guess a value. If the speaker did not state a quantity, unit, reason, or type, use null.
- "wasteType": "inventory" when a raw ingredient/product is wasted; "menu_item" when a prepared dish is wasted; null if unclear.
- "reasonCode" must map to a clearly stated reason (e.g. "it went bad" → SPOILED, "dropped it on the floor" → DROPPED, "made too much" → OVERPRODUCTION). If the stated reason fits none of the codes, use OTHER and preserve the spoken reason in notes. If no reason was stated at all, use null.
- Split distinct items into separate entries. Do not merge different items.
- If the transcript contains no waste report at all, return an empty entries array and explain in warnings.
- Respond only with the JSON object — no markdown fences.`;

interface NormalizationResult {
  entries: VoiceWasteEntry[];
  warnings: string[];
}

/**
 * Model output is untrusted. Normalize/reject: empty item names, zero/negative
 * or non-finite quantities, oversized text, duplicate entries, entry overflow.
 * Exported for tests.
 */
export function normalizeEntries(rawEntries: unknown[]): NormalizationResult {
  const warnings: string[] = [];
  const entries: VoiceWasteEntry[] = [];
  const seen = new Set<string>();

  for (const raw of rawEntries) {
    const parsed = ModelEntrySchema.safeParse(raw);
    if (!parsed.success) {
      warnings.push("Dropped an entry the model returned in an invalid shape.");
      continue;
    }
    const e = parsed.data;

    const spokenItem = e.spokenItem.trim().slice(0, MAX_TEXT_FIELD_CHARS);
    if (!spokenItem) {
      warnings.push("Dropped an entry with an empty item name.");
      continue;
    }

    let qty = e.qty;
    if (qty !== null && (!Number.isFinite(qty) || qty <= 0)) {
      warnings.push(`Ignored an invalid quantity for "${spokenItem}".`);
      qty = null;
    }

    const spokenUnit = e.spokenUnit?.trim().slice(0, MAX_TEXT_FIELD_CHARS) || null;
    const notes = e.notes?.trim().slice(0, MAX_TEXT_FIELD_CHARS) || null;

    const dedupeKey = [
      spokenItem.toLowerCase(),
      e.wasteType ?? "",
      qty ?? "",
      spokenUnit?.toLowerCase() ?? "",
      e.reasonCode ?? "",
    ].join("|");
    if (seen.has(dedupeKey)) {
      warnings.push(`Removed a duplicate entry for "${spokenItem}".`);
      continue;
    }
    seen.add(dedupeKey);

    if (entries.length >= MAX_ENTRIES) {
      warnings.push(`Too many entries — only the first ${MAX_ENTRIES} were kept.`);
      break;
    }

    entries.push({
      spokenItem,
      wasteType: e.wasteType,
      qty,
      spokenUnit,
      reasonCode: e.reasonCode,
      notes,
    });
  }

  return { entries, warnings };
}

function stripJsonFences(raw: string): string {
  return raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

const router: IRouter = Router();

// Wrap multer so its errors (file too large, unsupported format) return 400/413
function uploadAudio(req: Request, res: Response, next: NextFunction): void {
  audioUpload.single("audio")(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        res.status(413).json({ error: `Audio upload exceeds the ${MAX_AUDIO_BYTES / (1024 * 1024)} MB limit.` });
        return;
      }
      const message = err instanceof Error ? err.message : "Audio upload failed";
      res.status(400).json({ error: message });
      return;
    }
    next();
  });
}

router.post("/waste/interpret", requireAuth, uploadAudio, async (req, res) => {
  const startedAt = Date.now();
  const requestId = randomUUID();
  const { userId, companyId } = req.user!;

  const bodyParsed = BodySchema.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: bodyParsed.error.issues[0]?.message ?? "Invalid request" });
    return;
  }
  const { storeId, transcript: providedTranscript, durationSeconds } = bodyParsed.data;

  const audioFile = req.file;
  if (!audioFile && !providedTranscript) {
    res.status(400).json({ error: "Provide either an audio file (field \"audio\") or a transcript." });
    return;
  }
  if (durationSeconds !== undefined && durationSeconds > MAX_AUDIO_SECONDS) {
    res.status(400).json({ error: `Audio recordings are limited to ${MAX_AUDIO_SECONDS} seconds.` });
    return;
  }

  // Store-access validation only — no catalog queries.
  const [store] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.id, storeId), eq(locations.companyId, companyId)))
    .limit(1);
  if (!store) {
    res.status(404).json({ error: "Store not found or not accessible." });
    return;
  }

  const openai = buildOpenAIClient();
  const transcriptionWarnings: string[] = [];
  const interpretationWarnings: string[] = [];
  const transcriptionModel = "whisper-1";
  const interpretationModel = "gpt-4o";

  // 1) Transcription (skipped when a transcript was supplied directly).
  let transcript: string;
  if (audioFile) {
    try {
      const ext = (audioFile.originalname.match(/\.\w+$/)?.[0] ?? ".m4a").toLowerCase();
      const result = await openai.audio.transcriptions.create({
        model: transcriptionModel,
        file: await toFile(audioFile.buffer, `voice-waste${ext}`, { type: audioFile.mimetype }),
      });
      transcript = result.text?.trim() ?? "";
    } catch (err) {
      req.log.error({ requestId, err }, "voice-waste transcription failed");
      res.status(502).json({ error: "Transcription failed. Please try recording again.", errorStage: "transcription", requestId });
      return;
    }
    // Raw audio is transient — memory buffer is released with the request.
    if (!transcript) {
      res.status(422).json({ error: "No speech was detected in the recording.", errorStage: "transcription", requestId });
      return;
    }
    if (transcript.length > MAX_TRANSCRIPT_CHARS) {
      transcript = transcript.slice(0, MAX_TRANSCRIPT_CHARS);
      transcriptionWarnings.push(`Transcript was truncated to ${MAX_TRANSCRIPT_CHARS} characters.`);
    }
  } else {
    transcript = providedTranscript!;
  }

  // 2) Spoken-intent extraction.
  let rawContent: string;
  try {
    const completion = await openai.chat.completions.create({
      model: interpretationModel,
      max_tokens: 1024,
      messages: [
        { role: "system", content: INTERPRET_SYSTEM_PROMPT },
        { role: "user", content: transcript },
      ],
    });
    rawContent = completion.choices[0]?.message?.content ?? "";
  } catch (err) {
    req.log.error({ requestId, err }, "voice-waste interpretation failed");
    res.status(502).json({ error: "Could not interpret the recording. Please try again.", errorStage: "interpretation", requestId });
    return;
  }

  let modelJson: unknown;
  try {
    modelJson = JSON.parse(stripJsonFences(rawContent));
  } catch {
    req.log.error({ requestId, rawContent }, "voice-waste model returned unparseable JSON");
    res.status(502).json({ error: "Could not interpret the recording. Please try again.", errorStage: "interpretation", requestId });
    return;
  }

  const modelOutput = ModelOutputSchema.parse(
    typeof modelJson === "object" && modelJson !== null ? modelJson : {}
  );
  interpretationWarnings.push(
    ...modelOutput.warnings
      .filter((w) => typeof w === "string" && w.trim())
      .slice(0, 10)
      .map((w) => w.trim().slice(0, MAX_TEXT_FIELD_CHARS))
  );

  const { entries, warnings: normalizationWarnings } = normalizeEntries(modelOutput.entries);
  interpretationWarnings.push(...normalizationWarnings);

  const durationMs = Date.now() - startedAt;
  // Diagnostics retained (structured logs): transcript, entries, model, duration, warnings, requestId, user/company/store.
  req.log.info(
    {
      requestId,
      userId,
      companyId,
      storeId,
      transcript,
      entries,
      transcriptionModel: audioFile ? transcriptionModel : null,
      interpretationModel,
      transcriptionWarnings,
      interpretationWarnings,
      durationMs,
    },
    "voice-waste interpret completed"
  );

  res.json({
    transcript,
    entries,
    transcriptionWarnings,
    interpretationWarnings,
    model: interpretationModel,
    requestId,
  });
});

export default router;
