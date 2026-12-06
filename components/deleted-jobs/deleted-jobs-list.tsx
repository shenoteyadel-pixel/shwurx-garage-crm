"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Loader2, RotateCcw, Eye } from "lucide-react"
import { Button, Input, Label } from "@/components/ui"
import { Modal } from "@/components/modal"
import { RestoreJobButton } from "@/components/restore-job-button"
import { restoreJobCards } from "@/lib/actions-job-recovery"
import type { DeletedJobRow } from "@/lib/job-recovery"

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

export function DeletedJobsList({ rows, isOwner }: { rows: DeletedJobRow[]; isOwner: boolean }) {
  const router = useRouter()
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [confirmOpen, setConfirmOpen] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [pending, startTransition] = React.useTransition()
  const [message, setMessage] = React.useState<{ kind: "ok" | "error"; text: string } | null>(null)

  const visibleIds = rows.map((r) => r.id)
  const selectedVisible = visibleIds.filter((id) => selected.has(id))
  const allSelected = rows.length > 0 && selectedVisible.length === rows.length

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(visibleIds))
  }

  function bulkRestore() {
    setMessage(null)
    startTransition(async () => {
      const res = await restoreJobCards(selectedVisible, note)
      if (!res.ok) {
        setMessage({ kind: "error", text: res.error })
        return
      }
      setConfirmOpen(false)
      setNote("")
      setSelected(new Set())
      setMessage({
        kind: "ok",
        text: `Restored ${res.restored} job card${res.restored === 1 ? "" : "s"}.${res.skipped ? ` ${res.skipped} were already restored.` : ""}`,
      })
      router.refresh()
    })
  }

  if (!rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-border p-12 text-center">
        <p className="text-sm text-muted-foreground">No deleted job cards match these filters.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {message && (
        <p
          role="status"
          className={
            message.kind === "ok"
              ? "rounded-lg border border-border bg-card px-4 py-3 text-sm"
              : "rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          }
        >
          {message.text}
        </p>
      )}

      {isOwner && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/95 px-4 py-2.5 backdrop-blur">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="h-4 w-4 accent-primary"
            />
            Select all ({rows.length})
          </label>
          <Button
            type="button"
            size="sm"
            disabled={selectedVisible.length === 0 || pending}
            onClick={() => setConfirmOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restore selected ({selectedVisible.length})
          </Button>
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {rows.map((j) => (
          <li key={j.id} className="flex flex-wrap items-start gap-3 rounded-lg border border-border bg-card p-4">
            {isOwner && (
              <input
                type="checkbox"
                aria-label={`Select ${j.jobNumber}`}
                checked={selected.has(j.id)}
                onChange={() => toggle(j.id)}
                className="mt-1 h-4 w-4 accent-primary"
              />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="font-medium">
                <span className="font-mono">{j.jobNumber}</span> · {j.vehicle}
                {j.plate ? ` · ${j.plate}` : ""}
              </div>
              <div className="text-xs text-muted-foreground">
                {j.customerName}
                {j.vin ? ` · VIN ${j.vin}` : ""}
              </div>
              <div className="text-xs text-muted-foreground">
                Deleted {when(j.deletedAt)} by {j.deletedByName}
              </div>
              <div className="text-xs">
                <span className="text-muted-foreground">Reason: </span>
                {j.reasonLabel}
                {j.note ? <span className="text-muted-foreground">{` — ${j.note}`}</span> : null}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/jobs/deleted/${j.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary"
              >
                <Eye className="h-3.5 w-3.5" /> Preview
              </Link>
              {isOwner && <RestoreJobButton id={j.id} />}
            </div>
          </li>
        ))}
      </ul>

      <Modal open={confirmOpen} onClose={() => !pending && setConfirmOpen(false)} title="Restore job cards">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {`This brings back ${selectedVisible.length} job card${selectedVisible.length === 1 ? "" : "s"} with their quotations, parts, photos and invoices. No new invoices, stock moves or customer messages are created.`}
          </p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="restore-note">Note (optional)</Label>
            <Input
              id="restore-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="e.g. Deleted by mistake"
              autoComplete="off"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" disabled={pending} onClick={bulkRestore}>
              {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
              Restore {selectedVisible.length}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
