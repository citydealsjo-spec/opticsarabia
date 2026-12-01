import { NextRequest, NextResponse } from "next/server"
import { GoogleGenAI, Modality } from "@google/genai"
import { RateLimiter } from "@/lib/checkout-schema"
import {
  FIND_PRODUCTS_DECLARATION,
  VOICE_MODEL,
  VOICE_NAME,
  buildSystemInstruction,
  type VoiceLang,
} from "@/lib/voice/config"

export const runtime = "nodejs"

// NOTE: in-memory limiter is per serverless instance on Vercel, so it only
// slows casual abuse. For a real cap use Vercel Firewall rate limiting or
// Upstash/Vercel KV, and/or require a signed-in user.
const limiter = new RateLimiter(5, 10 * 60 * 1000)

const SESSION_MINUTES = 10

function clientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown"
}

/** POST /api/voice/token  { lang: "ar" | "en" }  ->  { token, model } */
export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: "Voice assistant is not configured." }, { status: 503 })
  }

  if (!limiter.allow(clientKey(req), Date.now())) {
    return NextResponse.json({ error: "Too many voice sessions. Try again later." }, { status: 429 })
  }

  let lang: VoiceLang = "ar"
  try {
    const body = (await req.json()) as { lang?: string }
    if (body.lang === "en") lang = "en"
  } catch {
    /* default to ar */
  }

  try {
    const ai = new GoogleGenAI({ apiKey })
    const now = Date.now()

    // The token is locked to this model + config, so the system instruction
    // and tools stay on the server and can't be changed by the browser.
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + SESSION_MINUTES * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
        liveConnectConstraints: {
          model: VOICE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction: buildSystemInstruction(lang),
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_NAME } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: [FIND_PRODUCTS_DECLARATION] }],
          },
        },
      },
    })

    return NextResponse.json(
      { token: token.name, model: VOICE_MODEL, maxSeconds: SESSION_MINUTES * 60 },
      { headers: { "cache-control": "no-store" } },
    )
  } catch (error) {
    console.error("[voice:token] failed:", error)
    return NextResponse.json({ error: "Could not start a voice session." }, { status: 502 })
  }
}
