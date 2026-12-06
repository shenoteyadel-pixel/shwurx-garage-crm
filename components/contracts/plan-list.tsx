"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react"
import { Button, Card } from "@/components/ui"
import { setPlanStatus } from "@/lib/actions-contracts"
import { PlanForm, type PlanValues } from "@/components/contracts/plan-form"
import { formatCurrency } from "@/lib/utils"

type Plan = PlanValues & { id: string; status: string; used: number }

export function PlanList({ plans, canManage }: { plans: Plan[]; canManage: boolean }) {
  const router = useRouter()
  const [editing, setEditing] = useState<string | "new" | null>(null)
  const [pending, start] = useTransition()

  function toggle(p: Plan) {
    start(async () => {
      await setPlanStatus(p.id, p.status === "active" ? "archived" : "active")
      router.refresh()
    })
  }

  const groups = [
    { kind: "warranty", title: "Warranty plans" },
    { kind: "service", title: "Service plans" },
  ]

  return (
    <div className="flex flex-col gap-6">
      {canManage &&
        (editing === "new" ? (
          <Card className="p-5">
            <h2 className="mb-4 text-base font-semibold">New plan</h2>
            <PlanForm onDone={() => setEditing(null)} />
          </Card>
        ) : (
          <Button className="self-start" onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" aria-hidden /> New plan
          </Button>
        ))}

      {groups.map((g) => {
        const list = plans.filter((p) => p.kind === g.kind)
        return (
          <section key={g.kind} className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</h2>
            {list.length === 0 && <p className="text-sm text-muted-foreground">No {g.kind} plans yet.</p>}
            <div className="grid gap-3 md:grid-cols-2">
              {list.map((p) =>
                editing === p.id ? (
                  <Card key={p.id} className="p-5 md:col-span-2">
                    <PlanForm plan={p} onDone={() => setEditing(null)} />
                  </Card>
                ) : (
                  <Card key={p.id} className={`flex flex-col gap-3 p-5 ${p.status === "archived" ? "opacity-60" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-col gap-1">
                        <h3 className="font-semibold">{p.name}</h3>
                        {p.description && <p className="text-sm leading-relaxed text-muted-foreground">{p.description}</p>}
                      </div>
                      <span className="whitespace-nowrap text-lg font-semibold tabular-nums">{formatCurrency(Number(p.price))}</span>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                      <dt className="text-muted-foreground">Duration</dt>
                      <dd>{p.duration_months} months</dd>
                      <dt className="text-muted-foreground">Mileage limit</dt>
                      <dd>{p.mileage_limit_km ? `${p.mileage_limit_km.toLocaleString()} km` : "No limit"}</dd>
                      <dt className="text-muted-foreground">Max per claim</dt>
                      <dd>{p.max_per_claim != null ? formatCurrency(Number(p.max_per_claim)) : "No limit"}</dd>
                      <dt className="text-muted-foreground">Max total</dt>
                      <dd>{p.max_total != null ? formatCurrency(Number(p.max_total)) : "No limit"}</dd>
                      <dt className="text-muted-foreground">Excess / claim</dt>
                      <dd>{formatCurrency(Number(p.excess_amount))}</dd>
                      {p.kind === "service" && (
                        <>
                          <dt className="text-muted-foreground">Visits</dt>
                          <dd>{p.service_visits ?? "Unlimited"}</dd>
                        </>
                      )}
                    </dl>
                    {p.covered_items.length > 0 && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {p.covered_items.slice(0, 6).join(" · ")}
                        {p.covered_items.length > 6 && ` · +${p.covered_items.length - 6} more`}
                      </p>
                    )}
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                      <span>
                        {p.used} contract{p.used === 1 ? "" : "s"}
                        {p.status === "archived" && " · Archived"}
                      </span>
                      {canManage && (
                        <span className="flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setEditing(p.id)}>
                            <Pencil className="h-4 w-4" aria-hidden /> Edit
                          </Button>
                          <Button size="sm" variant="ghost" disabled={pending} onClick={() => toggle(p)}>
                            {p.status === "active" ? <Archive className="h-4 w-4" aria-hidden /> : <ArchiveRestore className="h-4 w-4" aria-hidden />}
                            {p.status === "active" ? "Archive" : "Restore"}
                          </Button>
                        </span>
                      )}
                    </div>
                  </Card>
                ),
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
