"use client"

import * as React from "react"
import { ArrowRightLeft, Loader2 } from "lucide-react"
import { Button, Card } from "@/components/ui"
import { transferRecommendedParts } from "@/lib/actions-job-transfer"

type Part = { id: string; name: string; status: string }

export function TransferRecommendedParts({ jobId, parts }: { jobId: string; parts: Part[] }) {
  const [open, setOpen] = React.useState(false)
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set(parts.map((p) => p.id)))
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  if (!parts.length) return null

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function submit() {
    setError(null)
    startTransition(async () => {
      try {
        await transferRecommendedParts(jobId, [...selected])
      } catch (e) {
        // redirect() throws a control-flow error that must propagate.
        if (e && typeof e === "object" && "digest" in e && String((e as any).digest).startsWith("NEXT_REDIRECT")) throw e
        setError(e instanceof Error ? e.message : "Could not move the parts")
      }
    })
  }

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <ArrowRightLeft className="h-4 w-4" aria-hidden />
        Move recommended parts ({parts.length})
      </Button>
    )
  }

  return (
    <Card className="mb-6 w-full p-4">
      <div className="flex flex-col gap-3">
        <p className="font-semibold text-foreground">Customer wants the recommended repair?</p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          These parts were not approved on this quotation, so this job is invoiced only for what was approved (for
          example the inspection). Move them to a new job card for the same car and customer.
        </p>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Parts to move</legend>
          {parts.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={selected.has(p.id)}
                onChange={() => toggle(p.id)}
              />
              <span className="text-foreground">{p.name}</span>
              <span className="text-xs text-muted-foreground">({p.status})</span>
            </label>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button size="sm" onClick={submit} disabled={pending || !selected.size}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Open new job card with {selected.size} part(s)
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
        </div>
      </div>
    </Card>
  )
}
