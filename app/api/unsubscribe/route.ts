import { NextResponse } from "next/server"
import { applyUnsubscribe, readUnsubscribeToken } from "@/lib/trade/unsubscribe"

// RFC 8058 one-click unsubscribe: mail clients POST here from the List-Unsubscribe header.
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("t")
  const parsed = readUnsubscribeToken(token)
  if (!parsed) return NextResponse.json({ error: "invalid_link" }, { status: 400 })
  const ok = await applyUnsubscribe(parsed.userId, parsed.pref)
  return ok ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: "failed" }, { status: 500 })
}
