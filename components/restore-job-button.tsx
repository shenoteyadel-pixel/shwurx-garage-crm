"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { RotateCcw, Loader2 } from "lucide-react"
import { restoreJobCards } from "@/lib/actions-job-recovery"
import { Button } from "@/components/ui"

export function RestoreJobButton({ id, redirectTo }: { id: string; redirectTo?: string }) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  const [error, setError] = React.useState<string | null>(null)
  return (
    <div className="flex items-center gap-2">
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const res = await restoreJobCards([id])
            if (!res.ok) return setError(res.error)
            if (res.restored === 0) return setError("Already restored.")
            if (redirectTo) router.push(redirectTo)
            else router.refresh()
          })
        }
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
        Restore
      </Button>
    </div>
  )
}
