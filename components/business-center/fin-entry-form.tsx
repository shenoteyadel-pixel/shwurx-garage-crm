"use client"

import { useRef, useState, useTransition } from "react"
import { Trash2 } from "lucide-react"
import { Input, Label, Select, Textarea, Button } from "@/components/ui"
import { deleteFinRow } from "@/lib/actions-fin-setup"
import type { FieldSpec, FinTable } from "@/lib/business-center/fin-setup"
import { cn } from "@/lib/utils"

type Result = { ok: true } | { ok: false; error: string }

export function FinEntryForm({
  id,
  fields,
  action,
  submitLabel,
  successText,
  resetOnSuccess = true,
}: {
  id: string
  fields: FieldSpec[]
  action: (fd: FormData) => Promise<Result>
  submitLabel: string
  successText: string
  resetOnSuccess?: boolean
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  return (
    <form
      ref={formRef}
      action={(fd) => {
        setMessage(null)
        startTransition(async () => {
          const res = await action(fd)
          if (res.ok) {
            if (resetOnSuccess) formRef.current?.reset()
            setMessage({ ok: true, text: successText })
          } else {
            setMessage({ ok: false, text: res.error })
          }
        })
      }}
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
    >
      {fields.map((f) => {
        const fid = `${id}-${f.name}`
        if (f.type === "checkbox") {
          return (
            <label key={f.name} htmlFor={fid} className="flex items-start gap-2 text-sm text-foreground sm:col-span-2">
              <input
                id={fid}
                name={f.name}
                type="checkbox"
                defaultChecked={f.defaultChecked}
                className="mt-0.5 size-4 accent-primary"
              />
              <span className="leading-relaxed">{f.label}</span>
            </label>
          )
        }
        return (
          <div key={f.name} className={cn("flex flex-col gap-1.5", (f.full || f.type === "textarea") && "sm:col-span-2")}>
            <Label htmlFor={fid}>
              {f.label}
              {!f.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
            </Label>
            {f.type === "select" ? (
              <Select id={fid} name={f.name} required={f.required} defaultValue={f.defaultValue ?? f.options?.[0]?.value}>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            ) : f.type === "textarea" ? (
              <Textarea id={fid} name={f.name} rows={2} placeholder={f.placeholder} defaultValue={f.defaultValue} />
            ) : (
              <Input
                id={fid}
                name={f.name}
                type={f.type}
                inputMode={f.type === "number" ? "decimal" : undefined}
                step={f.step ?? (f.type === "number" ? "0.01" : undefined)}
                min={f.min}
                required={f.required}
                placeholder={f.placeholder}
                defaultValue={f.defaultValue}
                aria-describedby={f.hint ? `${fid}-hint` : undefined}
              />
            )}
            {f.hint && (
              <p id={`${fid}-hint`} className="text-xs leading-relaxed text-muted-foreground">
                {f.hint}
              </p>
            )}
          </div>
        )
      })}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : submitLabel}
        </Button>
        {message && (
          <p role="status" className={message.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  )
}

export function DeleteFinRowButton({ table, id, label }: { table: FinTable; id: string; label: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm(`Delete "${label}"?`)) return
        startTransition(async () => {
          const res = await deleteFinRow(table, id)
          if (!res.ok) alert(res.error)
        })
      }}
      className="rounded p-1.5 text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
      aria-label={`Delete ${label}`}
    >
      <Trash2 className="size-4" aria-hidden="true" />
    </button>
  )
}
