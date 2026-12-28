import { streamText, tool, stepCountIs, type ModelMessage } from "ai"
import { z } from "zod"
import { getSessionContext } from "@/lib/rbac/context"
import { decodeVin, lookupPart, checkCompatibility, findAlternatives, priceHistory, predictParts } from "@/lib/parts-network/catalog"
import { RateLimiter } from "@/lib/parts-network/security"

export const maxDuration = 30

const MODEL = "openai/gpt-4.1-mini"
const limiter = new RateLimiter(20, 60_000)
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).min(1).max(30),
  image: z.string().max(8_000_000).optional(),
})

const SYSTEM = `You are the SWURX Parts Intelligence assistant for a UAE automotive workshop.
Reply in the language the user writes in (English or Arabic).

Hard rules:
- Use ONLY the tools for VIN, catalog, fitment, supersession, alternatives, prices and predictions. Never invent OEM numbers, prices or fitment.
- If a tool returns not found / unknown, say so and recommend checking an authorized catalog.
- Never guarantee fitment. Catalog compatibility is a listing, not proof; a technician must confirm.
- For photos: you may read visible numbers (OCR) and describe the part, but label them "AI reading — unverified" and ask the user to confirm against the label before any lookup is trusted.
- End every answer with two lines exactly:
  Confidence: high | medium | low | none
  Source: <tool source labels used, or "AI reading — unverified">
- The data is a demonstration dataset; mention that once when relevant.`

export async function POST(req: Request) {
  const ctx = await getSessionContext()
  if (!ctx || !ctx.isActive || !ctx.permissions.has("parts.view")) return new Response("Forbidden", { status: 403 })
  const rl = limiter.check(ctx.userId)
  if (!rl.allowed) return new Response("Too many requests", { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } })

  let parsed
  try {
    parsed = bodySchema.safeParse(await req.json())
  } catch {
    return new Response("Bad request", { status: 400 })
  }
  if (!parsed.success) return new Response("Bad request", { status: 400 })
  const { messages, image } = parsed.data

  const modelMessages: ModelMessage[] = messages.map((m) => ({ role: m.role, content: m.content }))
  if (image) {
    const match = IMAGE_RE.exec(image)
    if (!match) return new Response("Only JPEG, PNG or WebP images are accepted", { status: 400 })
    const bytes = Buffer.from(match[2], "base64")
    if (bytes.length > MAX_IMAGE_BYTES) return new Response("Image too large (max 5 MB)", { status: 413 })
    const last = modelMessages[modelMessages.length - 1]
    if (last.role === "user") {
      modelMessages[modelMessages.length - 1] = { role: "user", content: [{ type: "text", text: String(last.content) }, { type: "image", image: bytes, mediaType: match[1] }] }
    }
  }

  const result = streamText({
    model: MODEL,
    system: SYSTEM,
    messages: modelMessages,
    stopWhen: stepCountIs(6),
    tools: {
      decode_vin: tool({ description: "Decode a 17-character VIN to make, model, year and engine code.", inputSchema: z.object({ vin: z.string() }), execute: async ({ vin }) => decodeVin(vin) }),
      lookup_part: tool({ description: "Look up an OEM part number in the catalog, including supersession chain.", inputSchema: z.object({ oem: z.string() }), execute: async ({ oem }) => lookupPart(oem) }),
      check_compatibility: tool({ description: "Check catalog compatibility of an OEM part with a VIN (model, engine code, year).", inputSchema: z.object({ oem: z.string(), vin: z.string() }), execute: async ({ oem, vin }) => checkCompatibility(oem, vin) }),
      find_alternatives: tool({ description: "Find genuine, OEM-supplier and aftermarket alternatives for an OEM number.", inputSchema: z.object({ oem: z.string() }), execute: async ({ oem }) => findAlternatives(oem) }),
      price_history: tool({ description: "Historical purchase and quote prices for a part, with a suggested competitive target offer.", inputSchema: z.object({ partNumber: z.string() }), execute: async ({ partNumber }) => priceHistory(partNumber) }),
      predict_parts: tool({ description: "Predict frequently required parts for a vehicle from service history.", inputSchema: z.object({ vin: z.string() }), execute: async ({ vin }) => predictParts(vin) }),
    },
  })

  return result.toTextStreamResponse()
}
