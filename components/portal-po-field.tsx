"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { setInvoicePoNumber } from "@/lib/actions-portal-account"

export function PortalPoField({
  invoiceId,
  value,
  editable,
  required,
}: {
  invoiceId: string
  value: string | null
  editable: boolean
  required: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [po, setPo] = useState(value ?? "")
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  if (!editable || !editing) {
    if (!value && !editable) return null
    return (
      <p className="flex flex-wrap items-center gap-2 text-xs">
        {value ? (
          <span className="text-muted-foreground">PO {value}</span>
        ) : (
          <span className={required ? "text-amber-400" : "text-muted-foreground"}>
            {required ? "PO number needed before paying" : "No PO number"}
          </span>
        )}
        {editable && (
          <button type="button" onClick={() => setEditing(true)} className="font-medium text-primary hover:underline">
            {value ? "Change" : "Add PO"}
          </button>
        )}
      </p>
    )
  }

  function save(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    start(async () => {
      const res = await setInvoicePoNumber(invoiceId, po)
      if (!res.ok) return setError(res.error)
      setEditing(false)
      router.refresh()
    })
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={`po-${invoiceId}`} className="sr-only">
          PO number
        </label>
        <input
          id={`po-${invoiceId}`}
          value={po}
          onChange={(e) => setPo(e.target.value)}
          maxLength={60}
          autoFocus
          placeholder="PO number"
          className="h-8 w-40 rounded-lg border border-border bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <button
          type="submit"
          disabled={pending || !po.trim()}
          className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="text-xs text-muted-foreground hover:text-foreground">
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      )}
    </form>
  )
}
