"use client"

import { useTransition } from "react"
import { Trash2 } from "lucide-react"
import { deleteTransfer } from "@/lib/actions-transfers"

export function DeleteTransferButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm("Delete this transfer?")) return
        startTransition(async () => {
          const res = await deleteTransfer(id)
          if (!res.ok) alert(res.error)
        })
      }}
      className="rounded p-1.5 text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
      aria-label="Delete transfer"
    >
      <Trash2 className="size-4" aria-hidden="true" />
    </button>
  )
}
