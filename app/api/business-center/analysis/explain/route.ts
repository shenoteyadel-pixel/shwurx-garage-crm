import { generateText } from "ai"
import { getSessionContext } from "@/lib/rbac/context"
import { loadBusinessAnalysis } from "@/lib/business-center/analysis"

export const maxDuration = 60

const MODEL = "openai/gpt-5-mini"

export async function POST(req: Request) {
  const ctx = await getSessionContext()
  if (!ctx || ctx.role !== "owner") return new Response("Forbidden", { status: 403 })

  let body: { year?: string; month?: string } = {}
  try {
    body = await req.json()
  } catch {
    return new Response("Bad request", { status: 400 })
  }

  const a = await loadBusinessAnalysis(body.year ? String(body.year) : undefined, body.month ? String(body.month) : undefined)
  if (a.totals.invoices === 0) {
    return Response.json({ text: `No invoices were issued in ${a.period.label}, so there is nothing to analyse yet.` })
  }

  const facts = {
    period: a.period,
    totals: a.totals,
    highlights: a.highlights,
    brands: a.brands.filter((b) => b.revenue > 0 || b.prevRevenue > 0),
    otherMakes: a.otherMakes.slice(0, 8),
    services: a.services,
    jobTypes: a.jobTypes,
    customerTypes: a.customerTypes,
    topCustomers: a.topCustomers.slice(0, 5),
    advisors: a.advisors,
    technicians: a.technicians,
    quotes: a.quotes,
    outstanding: a.outstanding,
    retention: a.retention,
    findings: a.findings.slice(0, 15).map(({ title, detail, severity, amount }) => ({ title, detail, severity, amount })),
    findingCount: a.findings.length,
    notAvailable: a.notAvailable.map((x) => x.label),
  }

  try {
    const { text } = await generateText({
      model: MODEL,
      system: [
        "You are the AI CFO for SHWURX Auto Service Center, a luxury-car workshop in the UAE. Amounts are AED, before VAT.",
        "You are given numbers that were already calculated exactly from the CRM. Never recalculate, change or invent numbers; only quote the ones given.",
        "Gross profit here = revenue minus recorded parts cost (salaries and overheads are not included). Say so if it matters.",
        "If jobs are missing parts cost, warn that profit is overstated for those.",
        "Write in short, plain English for a busy owner. Use exactly these sections with these headings on their own line:",
        "Summary", "What's working", "Concerns", "Top 3 actions",
        "Under each heading use short bullet points starting with '- '. No markdown bold, no tables. Keep the whole answer under 250 words.",
      ].join("\n"),
      prompt: `Explain this period's business performance:\n${JSON.stringify(facts)}`,
    })
    return Response.json({ text })
  } catch (err) {
    console.log("[v0] business analysis AI failed:", (err as Error)?.message)
    return new Response("The AI explanation could not be generated. Please try again.", { status: 502 })
  }
}
