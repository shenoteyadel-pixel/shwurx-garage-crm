"use client"

import { useRef, useState, useTransition } from "react"
import { useFormStatus } from "react-dom"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui"
import { cn } from "@/lib/utils"
import type { ActionResult } from "@/lib/actions-insurance"

export function ActionForm({
  action,
  children,
  className,
  reset = true,
  redirectBase,
  confirmText,
}: {
  action: (fd: FormData) => Promise<ActionResult>
  children: React.ReactNode
  className?: string
  reset?: boolean
  redirectBase?: string
  confirmText?: string
}) {
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLFormElement>(null)
  const router = useRouter()

  return (
    <form
      ref={ref}
      className={cn("flex flex-col gap-3", className)}
      action={async (fd) => {
        if (confirmText && !window.confirm(confirmText)) return
        setError(null)
        const result = await action(fd)
        if (!result.ok) {
          setError(result.error)
          return
        }
        if (redirectBase && result.id) {
          router.push(`${redirectBase}/${result.id}`)
          return
        }
        if (reset) ref.current?.reset()
        router.refresh()
      }}
    >
      {children}
      {error && (
        <p role="alert" className="text-pretty text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "sm",
  className,
}: {
  children: React.ReactNode
  variant?: "primary" | "secondary" | "ghost" | "outline" | "danger" | "success"
  size?: "sm" | "md"
  className?: string
}) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant={variant} size={size} disabled={pending} className={className}>
      {pending ? "Saving..." : children}
    </Button>
  )
}

/** A button that runs one bound action with no form fields. */
export function ActionButton({
  action,
  children,
  variant = "outline",
  confirmText,
}: {
  action: () => Promise<ActionResult>
  children: React.ReactNode
  variant?: "primary" | "secondary" | "ghost" | "outline" | "danger" | "success"
  confirmText?: string
}) {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        type="button"
        size="sm"
        variant={variant}
        disabled={pending}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return
          setError(null)
          start(async () => {
            const r = await action()
            if (!r.ok) setError(r.error)
            else router.refresh()
          })
        }}
      >
        {pending ? "Working..." : children}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  )
}

export function FormField({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground", className)}>
      {label}
      {children}
    </label>
  )
}
