"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Select } from "@/components/ui"
import { createClient } from "@/lib/supabase/client"
import { switchTradeOrg } from "@/lib/actions-trade"

export function OrgSwitcher({ current, options, email }: { current: string; options: { id: string; label: string }[]; email: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()

  async function signOut() {
    await createClient().auth.signOut()
    router.push("/auth/login?next=/trade")
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {options.length > 1 ? (
        <>
          <label htmlFor="trade-org" className="sr-only">
            Acting as
          </label>
          <Select
            id="trade-org"
            value={current}
            disabled={pending}
            onChange={(e) => start(async () => { await switchTradeOrg(e.target.value); router.refresh() })}
            className="max-w-64"
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        </>
      ) : (
        <span className="text-muted-foreground">{options[0]?.label}</span>
      )}
      <span className="hidden text-muted-foreground md:inline">{email}</span>
      <button type="button" onClick={signOut} className="rounded-md px-2 py-1 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
        Sign out
      </button>
    </div>
  )
}
