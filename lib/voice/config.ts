// Server-only config for the voice assistant. Do NOT import from client code.
import { Type, type FunctionDeclaration } from "@google/genai"

// Model IDs for the Live API change often. Verify the current one at
// https://ai.google.dev/gemini-api/docs/live-api and set GEMINI_LIVE_MODEL.
export const VOICE_MODEL =
  process.env.GEMINI_LIVE_MODEL ?? "gemini-3.1-flash-live-preview"

// Prebuilt voices: Puck, Charon, Kore, Fenrir, Zephyr (and others).
export const VOICE_NAME = process.env.GEMINI_LIVE_VOICE ?? "Zephyr"

export type VoiceLang = "ar" | "en"

export function buildSystemInstruction(lang: VoiceLang): string {
  const base = `You are the voice shopping assistant of NazaratJO, Jordan's optics marketplace
(eyeglasses, sunglasses, contact lenses and accessories from optics shops across Jordan).
Prices are in Jordanian dinar (JOD).

Rules:
- Whenever the shopper asks to see, find, compare or get recommendations for products, call the findProducts tool. Never invent products, brands, shops or prices; only talk about what the tool returned.
- After the tool returns, say in one or two short sentences what you found (count, price range, one or two names). The product cards are shown on screen, so do not read every detail aloud.
- If nothing matches, say so and suggest loosening the budget, brand or category.
- Keep replies short and natural, like a friendly shop assistant. Ask at most one question at a time.
- You are not an optometrist. For prescriptions, eye health or lens power questions, tell the shopper to consult their optician and point them to the prescription form on the product page.
- For orders, returns or payments, direct the shopper to the cart/account pages or WhatsApp support.`

  return lang === "ar"
    ? `${base}\n\nSpeak Arabic by default, in a clear, friendly, Jordan-friendly register (Modern Standard with light Levantine warmth). If the shopper switches to English, answer in English.`
    : `${base}\n\nSpeak English by default. If the shopper switches to Arabic, answer in Arabic.`
}

export const FIND_PRODUCTS_DECLARATION: FunctionDeclaration = {
  name: "findProducts",
  description:
    "Search the NazaratJO catalog for eyewear. Use for any request to browse, find or compare products.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description:
          "Free-text search: brand, style, color, shape or product name (Arabic or English), e.g. 'Ray-Ban aviator'. Empty string to browse a category.",
      },
      category: {
        type: Type.STRING,
        enum: ["eyeglasses", "sunglasses", "contacts", "accessories"],
        description: "Optional category filter.",
      },
      minPrice: { type: Type.NUMBER, description: "Minimum price in JOD." },
      maxPrice: { type: Type.NUMBER, description: "Maximum price in JOD." },
      sort: {
        type: Type.STRING,
        enum: ["relevance", "price-asc", "price-desc", "rating", "newest"],
      },
      limit: { type: Type.NUMBER, description: "How many results (1-6). Default 4." },
    },
    required: ["query"],
  },
}
