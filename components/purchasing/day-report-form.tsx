"use client"

import { useActionState, useEffect, useRef } from "react"
import { Button, Textarea } from "@/components/ui"
import { submitDayReport, type DayReportState } from "@/lib/actions-day-report"
import { Sparkles } from "lucide-react"

const initial: DayReportState = { ok: false }

export function DayReportForm() {
  const [state, action, pending] = useActionState(submitDayReport, initial)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (state.ok) formRef.current?.reset()
  }, [state])

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-3">
      <label htmlFor="day-report-body" className="text-sm font-medium">
        Your conclusion for today
      </label>
      <Textarea
        id="day-report-body"
        name="body"
        rows={6}
        required
        minLength={5}
        maxLength={5000}
        placeholder="Example: Ordered brake pads for J-1043 from Al Futtaim, 220 AED, arriving tomorrow. Oil filter for plate 45821 received. Headlamp for J-1051 out of stock, 5 days."
        className="leading-relaxed"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          role="status"
          className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {state.error ?? state.message ?? "Write job numbers or plates so the CRM can match each part."}
        </p>
        <Button type="submit" disabled={pending} className="inline-flex items-center gap-2">
          <Sparkles className="h-4 w-4" aria-hidden />
          {pending ? "Reading your note..." : "Submit and analyse"}
        </Button>
      </div>
    </form>
  )
}
