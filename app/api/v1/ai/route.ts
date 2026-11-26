import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireAuth } from "@/lib/server/auth";

const DEFAULT_MODEL = "gemini-2.5-flash";
const MAX_PROMPT_CHARS = 8_000;
const MAX_SYSTEM_CHARS = 2_000;

// Reuse one client across requests instead of rebuilding it per call, but key
// the cache on the secret so a changed key is always picked up.
let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

function getClient(apiKey: string): GoogleGenAI {
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ("error" in auth) return auth.error;

  // Validate the request shape before checking provider configuration, so a
  // malformed call reports 400 rather than masking the error behind a 503.
  let body: { prompt?: string; system?: string };
  try {
    body = (await req.json()) as { prompt?: string; system?: string };
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }

  const prompt = (body.prompt || "").trim();
  if (!prompt) {
    return NextResponse.json(
      { error: "prompt is required", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    return NextResponse.json(
      {
        error: `prompt must be ${MAX_PROMPT_CHARS} characters or fewer`,
        code: "BAD_REQUEST",
      },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "AI is not configured: set GEMINI_API_KEY to enable this endpoint",
        code: "AI_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  const system = (body.system || "").trim().slice(0, MAX_SYSTEM_CHARS);
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

  try {
    const response = await getClient(apiKey).models.generateContent({
      model,
      contents: prompt,
      config: system ? { systemInstruction: system } : undefined,
    });

    const text = response.text?.trim();
    if (!text) {
      return NextResponse.json(
        { error: "The model returned an empty response", code: "AI_EMPTY_RESPONSE" },
        { status: 502 }
      );
    }

    return NextResponse.json({ text, model });
  } catch (err) {
    console.error("[ai] generateContent failed:", err);
    return NextResponse.json(
      { error: "AI provider request failed", code: "AI_UPSTREAM_ERROR" },
      { status: 502 }
    );
  }
}
