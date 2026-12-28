import Link from "next/link"
import { ctxCan, requirePageAccess } from "@/lib/rbac/context"
import { declineTestInvitationAction } from "@/lib/actions-pn-test"
import { DeclineRequestButton } from "@/components/parts-network/decline-request-button"
import { listTestSuppliers, supplierIdSchema, testSupplierInbox, type TestInboxItem } from "@/lib/parts-network/test-db"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { Empty } from "@/components/parts-network/market-bits"
import { cn } from "@/lib/utils"

export const metadata = { title: "Inbox preview (test database) · Parts Network · SWURX" }
export const dynamic = "force-dynamic"

export default async function TestInboxPage({ searchParams }: { searchParams: Promise<{ supplier?: string }> }) {
  const ctx = await requirePageAccess(["parts.view"], "Parts Network")
  const canDecline = ctxCan(ctx, "parts.manage")
  const { supplier } = await searchParams

  let error: string | null = null
  let suppliers: Awaited<ReturnType<typeof listTestSuppliers>> = []
  try {
    suppliers = await listTestSuppliers()
  } catch (e) {
    error = e instanceof Error ? e.message : "Could not reach the test database"
  }

  const parsed = supplierIdSchema.safeParse(supplier)
  const selected = parsed.success ? suppliers.find((s) => s.id === parsed.data) : undefined
  let items: TestInboxItem[] = []
  if (selected && !error) {
    try {
      items = await testSupplierInbox(selected.id)
    } catch (e) {
      error = e instanceof Error ? e.message : "Could not load the inbox"
    }
  }
  const waiting = items.filter((i) => i.status === "sent")
  const quoted = items.filter((i) => i.status === "quoted")

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle
        title="Inbox preview"
        sub={`Staff only. Shows real rows from the TEST database as the chosen supplier would see them. ${canDecline ? "You can decline open invitations here" : "Read-only for your role"}; live data is never touched.`}
      />

      <form method="get" className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <span className="text-muted-foreground">View as supplier</span>
          <select
            name="supplier"
            defaultValue={selected?.id ?? ""}
            className="h-10 rounded-md border border-input bg-background px-2 text-foreground"
          >
            <option value="" disabled>
              {suppliers.length ? "Choose a test supplier" : "No suppliers in test database"}
            </option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.licenceStatus})
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
          Show inbox
        </button>
      </form>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive bg-card p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {selected && !error && (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Waiting" value={waiting.length} highlight={waiting.length > 0} />
            <Stat label="Quoted" value={quoted.length} />
            <Stat label="Licence" value={selected.licenceStatus === "verified" ? "Verified" : "Not verified"} />
          </dl>
          <List
            title="Waiting for a quote"
            items={waiting}
            empty="No open invitations for this supplier."
            declineFor={canDecline ? selected.id : undefined}
          />
          {quoted.length > 0 && <List title="Already quoted" items={quoted} empty="" />}
        </>
      )}

      <Link href="/parts-network/inbox" className="text-sm text-muted-foreground underline underline-offset-4">
        Back to demo inbox
      </Link>
    </div>
  )
}

function Stat({ label, value, highlight }: { label: string; value: number | string; highlight?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-0.5 rounded-xl border bg-card p-3", highlight ? "border-primary" : "border-border")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function List({
  title,
  items,
  empty,
  declineFor,
}: {
  title: string
  items: TestInboxItem[]
  empty: string
  declineFor?: string
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-muted-foreground">
        {title} <span className="tabular-nums">({items.length})</span>
      </h2>
      {items.length === 0 ? <Empty>{empty}</Empty> : (
        <ul className="flex flex-col gap-2">
          {items.map((i) => (
            <li key={i.requestId} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
              <span className="text-pretty font-semibold">{i.description}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                {i.oemNumber ? `OEM ${i.oemNumber} · ` : ""}
                {i.vin ? `VIN ${i.vin} · ` : ""}
                received {fmtDate(i.invitedAt)} · expires {fmtDate(i.expiresAt)}
              </span>
              {declineFor && (
                <div className="flex pt-1">
                  <DeclineRequestButton
                    requestId={i.requestId}
                    action={declineTestInvitationAction.bind(null, i.requestId, declineFor)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
