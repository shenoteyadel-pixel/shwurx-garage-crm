"use client"

import { useState } from "react"
import { Card } from "@/components/ui"

const HEADINGS = new Set(["Summary", "What's working", "Concerns", "Top 3 actions"])

export function AiExplain({ year, month }: { year: number; month: number | null }) {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function run() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/api/business-center/analysis/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: String(year), month: month ? String(month) : "all" }),
      })
      if (!res.ok) throw new Error((await res.text()) || "Request failed")
      const data = (await res.json()) as { text: string }
      setText(data.text)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold">AI CFO explanation</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            The AI only reads the numbers on this page. It explains them and suggests actions; it never changes them.
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={loading}
          className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {loading ? "Analysing…" : text ? "Explain again" : "Explain this period"}
        </button>
      </div>
      <div aria-live="polite">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {text && (
          <div className="flex flex-col gap-1 text-sm leading-relaxed">
            {text.split("\n").map((line, i) => {
              const t = line.trim()
              if (!t) return null
              if (HEADINGS.has(t.replace(/[:#*]/g, "").trim()))
                return (
                  <h3 key={i} className="mt-2 text-xs font-semibold uppercase tracking-wider text-primary first:mt-0">
                    {t.replace(/[:#*]/g, "").trim()}
                  </h3>
                )
              return (
                <p key={i} className="text-pretty">
                  {t.startsWith("- ") ? `• ${t.slice(2)}` : t}
                </p>
              )
            })}
          </div>
        )}
      </div>
    </Card>
  )
}
