"use client"

import { useState, useTransition } from "react"
import { Card, Input, Label, Select, Button } from "@/components/ui"
import { saveCorporateProfile } from "@/lib/actions-business-center"
import {
  MONTHS,
  PROFILE_FIELDS,
  PROFILE_GROUPS,
  type CorporateProfile,
  type ProfileField,
} from "@/lib/business-center/profile"

const aed = new Intl.NumberFormat("en-AE", { style: "currency", currency: "AED", maximumFractionDigits: 2 })

function FieldInput({ field, value }: { field: ProfileField; value: string | number | null }) {
  const common = { id: field.key, name: field.key, defaultValue: value ?? "" }
  if (field.type === "month") {
    return (
      <Select {...common}>
        <option value="">Not set</option>
        {MONTHS.map((m, i) => (
          <option key={m} value={i + 1}>
            {m}
          </option>
        ))}
      </Select>
    )
  }
  if (field.type === "date") return <Input type="date" {...common} />
  if (field.type === "text") return <Input type="text" placeholder="Not set" {...common} />
  return (
    <Input
      type="number"
      inputMode="decimal"
      min={0}
      step={field.type === "money" ? "0.01" : "1"}
      placeholder="Not set"
      {...common}
    />
  )
}

export function CorporateProfileForm({ profile }: { profile: CorporateProfile }) {
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const verified = new Set(profile.verified_fields)
  const annualRent = typeof profile.annual_rent === "number" ? profile.annual_rent : Number(profile.annual_rent ?? NaN)
  const missing = PROFILE_FIELDS.filter((f) => profile[f.key] === null || profile[f.key] === undefined).length

  return (
    <form
      action={(fd) => {
        setMessage(null)
        startTransition(async () => {
          const res = await saveCorporateProfile(fd)
          setMessage(res.ok ? { ok: true, text: "Profile saved." } : { ok: false, text: res.error })
        })
      }}
      className="flex flex-col gap-5"
    >
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">
            {PROFILE_FIELDS.length - missing} of {PROFILE_FIELDS.length} fields filled · {verified.size} verified
          </p>
          <p className="text-pretty text-xs leading-relaxed text-muted-foreground">
            Leave unknown values empty. Tick &quot;Verified&quot; only when the value is confirmed from an official document.
          </p>
        </div>
        {Number.isFinite(annualRent) && (
          <div className="flex flex-col sm:items-end">
            <span className="text-xs text-muted-foreground">Monthly rent accrual</span>
            <span className="font-mono text-base font-semibold">{aed.format(annualRent / 12)}</span>
          </div>
        )}
      </Card>

      {PROFILE_GROUPS.map((group) => (
        <Card key={group} className="p-4">
          <h2 className="mb-4 text-sm font-semibold">{group}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {PROFILE_FIELDS.filter((f) => f.group === group).map((f) => (
              <div key={f.key} className="flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={f.key}>{f.label}</Label>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      name="verified"
                      value={f.key}
                      defaultChecked={verified.has(f.key)}
                      className="size-3.5 accent-primary"
                    />
                    Verified
                  </label>
                </div>
                <FieldInput field={f} value={profile[f.key] ?? null} />
                {f.hint && <p className="mt-1 text-xs text-muted-foreground">{f.hint}</p>}
              </div>
            ))}
          </div>
        </Card>
      ))}

      <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-border bg-background py-3">
        {message && (
          <p role="status" className={message.ok ? "text-sm text-primary" : "text-sm text-destructive"}>
            {message.text}
          </p>
        )}
        {profile.updated_at && !message && (
          <p className="text-xs text-muted-foreground">
            Last updated {new Date(profile.updated_at).toLocaleString("en-GB")}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save profile"}
        </Button>
      </div>
    </form>
  )
}
