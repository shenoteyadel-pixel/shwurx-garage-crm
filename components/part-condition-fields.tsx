"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { conditionLabel } from "@/lib/part-condition"

/**
 * New / Used choice for a part. When Used is picked, asks how many days of
 * warranty the part carries. Posts `part_condition` and `warranty_days`.
 */
export function PartConditionFields({
  required = true,
  defaultCondition = null,
  defaultWarrantyDays = null,
  className,
  onConditionChange,
}: {
  required?: boolean
  defaultCondition?: "new" | "used" | null
  defaultWarrantyDays?: number | null
  className?: string
  onConditionChange?: (condition: "new" | "used") => void
}) {
  const [condition, setCondition] = React.useState<"new" | "used" | null>(defaultCondition)
  const groupName = React.useId()

  return (
    <fieldset className={cn("flex flex-col gap-2", className)}>
      <legend className="mb-1 text-xs text-muted-foreground">
        Part condition{required ? " (required)" : ""}
      </legend>
      <div className="flex flex-wrap items-center gap-2">
        {(["new", "used"] as const).map((value) => (
          <label
            key={value}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors",
              condition === value
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            <input
              type="radio"
              name="part_condition"
              value={value}
              required={required}
              checked={condition === value}
              onChange={() => {
                setCondition(value)
                onConditionChange?.(value)
              }}
              className="accent-primary"
              aria-describedby={value === "used" ? `${groupName}-warranty` : undefined}
            />
            {value === "new" ? "New" : "Used"}
          </label>
        ))}
        {condition === "used" && (
          <label id={`${groupName}-warranty`} className="flex items-center gap-2 text-sm text-muted-foreground">
            Warranty
            <input
              name="warranty_days"
              type="number"
              min={0}
              max={3650}
              step={1}
              required
              defaultValue={defaultWarrantyDays ?? ""}
              placeholder="30"
              className="h-8 w-20 rounded-md border border-border bg-background px-2 text-foreground"
            />
            days
          </label>
        )}
      </div>
    </fieldset>
  )
}

/** Small tag showing "New" or "Used · 30 days warranty". Renders nothing when unknown. */
export function PartConditionTag({
  condition,
  warrantyDays,
  className,
}: {
  condition?: string | null
  warrantyDays?: number | null
  className?: string
}) {
  const label = conditionLabel(condition, warrantyDays)
  if (!label) return null
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium",
        condition === "used" ? "bg-amber-500/15 text-amber-600 dark:text-amber-400" : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
        className,
      )}
    >
      {label}
    </span>
  )
}
