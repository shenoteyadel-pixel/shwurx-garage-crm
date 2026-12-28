import { NextResponse, type NextRequest } from "next/server"
import { isCronAuthorized } from "@/lib/cron-auth"
import { sendBuyerQuotesExpiring, sendBuyerQuotesReady, sendQuoteClosingReminders } from "@/lib/trade/notify"

export const dynamic = "force-dynamic"
export const maxDuration = 120

export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    const suppliers = await sendQuoteClosingReminders()
    const buyers = await sendBuyerQuotesReady()
    const expiring = await sendBuyerQuotesExpiring()
    return NextResponse.json({ ok: true, suppliers, buyers, expiring })
  } catch (e) {
    console.log("[v0] quote-reminders cron failed:", (e as Error).message)
    return NextResponse.json({ ok: false, error: "Reminder run failed" }, { status: 500 })
  }
}
