import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowLeft, Users } from "lucide-react"
import { createServiceClient } from "@/lib/supabase/server"
import { getPortalCustomerId } from "@/lib/portal-payments"
import { PortalTeamManager, type TeamBranch, type TeamMember } from "@/components/portal-team-manager"

export const metadata = { title: "Team & branches · SHWURX Customer Portal" }

export default async function PortalTeamPage() {
  const who = await getPortalCustomerId()
  if (!who) redirect("/portal/login")

  const svc = createServiceClient()
  const [{ data: customer }, { data: members }, { data: branches }] = await Promise.all([
    svc.from("customers").select("full_name, company_name").eq("id", who.customerId).maybeSingle(),
    svc
      .from("profiles")
      .select("id, full_name, email, portal_role, is_active, invited_at")
      .eq("customer_id", who.customerId)
      .eq("role", "customer")
      .order("invited_at", { ascending: true, nullsFirst: true }),
    svc
      .from("customer_branches")
      .select("id, name, address, contact_name, contact_phone")
      .eq("customer_id", who.customerId)
      .order("name"),
  ])

  const team: TeamMember[] = (members ?? []).map((m) => ({
    id: m.id as string,
    name: (m.full_name as string) || (m.email as string) || "Unnamed",
    email: (m.email as string) ?? null,
    role: (["owner", "finance", "viewer"].includes(m.portal_role) ? m.portal_role : "owner") as TeamMember["role"],
    active: m.is_active !== false,
  }))

  return (
    <main className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <Users className="h-5 w-5 text-primary" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight tracking-tight">Team &amp; branches</h1>
            <p className="truncate text-xs text-muted-foreground">
              {(customer?.company_name as string) || (customer?.full_name as string) || "Your account"}
            </p>
          </div>
          <Link
            href="/portal"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-6">
        <PortalTeamManager
          isOwner={who.role === "owner"}
          currentUserId={who.userId}
          members={team}
          branches={(branches ?? []) as TeamBranch[]}
        />
      </div>
    </main>
  )
}
