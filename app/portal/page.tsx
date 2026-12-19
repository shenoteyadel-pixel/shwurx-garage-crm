import Link from "next/link"
import { Car, LogOut, Users } from "lucide-react"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { loadPortalDataByCustomer } from "@/lib/portal-data"
import { PortalView } from "@/components/portal-view"
import { PortalPayPanel } from "@/components/portal-pay"
import {
  applyPortalCheckoutSession,
  loadPortalPayOptions,
  loadPortalProofs,
  portalCanPay,
  retrieveCheckoutSession,
  type PortalRole,
} from "@/lib/portal-payments"
import { signOut } from "@/lib/actions"

export const metadata = { title: "Customer Portal · SHWURX Auto Service Center" }

function InfoLanding() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10">
          <Car className="h-7 w-7 text-primary" />
        </div>
        <h1 className="text-xl font-bold tracking-tight">SHWURX Auto Service Center Customer Portal</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Track your vehicle&apos;s service progress and invoices using the secure link shared with you by our team.
        </p>
        <a
          href="/portal/login"
          className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Sign in to your account
        </a>
        <p className="mt-4 text-xs text-muted-foreground">
          Don&apos;t have a link yet? Please contact your service advisor and we&apos;ll send you one.
        </p>
      </div>
    </main>
  )
}

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id: sessionId } = await searchParams
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // No session — show the informational landing.
  if (!user) return <InfoLanding />

  // Find the customer this account is linked to.
  const svc = createServiceClient()
  const { data: profile } = await svc
    .from("profiles")
    .select("customer_id, role, portal_role, is_active")
    .eq("id", user.id)
    .maybeSingle()

  if (!profile?.customer_id || profile.is_active === false) return <InfoLanding />
  const portalRole: PortalRole = (["owner", "finance", "viewer"] as const).includes(profile.portal_role)
    ? (profile.portal_role as PortalRole)
    : "owner"

  let payResult: "applied" | "already" | "pending" | "invalid" | null = null
  if (sessionId) {
    const session = await retrieveCheckoutSession(sessionId)
    payResult = session ? await applyPortalCheckoutSession(session, profile.customer_id as string).catch(() => "pending" as const) : "invalid"
  }

  const [data, { data: settings }, payOptions] = await Promise.all([
    loadPortalDataByCustomer(profile.customer_id),
    svc.from("settings").select("company_name, legal_name, trn, address").eq("id", 1).maybeSingle(),
    loadPortalPayOptions(),
  ])
  if (!data) return <InfoLanding />
  const proofs = await loadPortalProofs(
    profile.customer_id as string,
    new Map(data.invoices.map((i) => [i.id, i.invoice_number])),
  )

  const banner =
    payResult === "applied" || payResult === "already" ? (
      <p role="status" className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
        Thank you. Your card payment was received and your invoices are updated.
      </p>
    ) : payResult === "pending" ? (
      <p role="status" className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
        Your payment is still processing. Refresh this page in a minute.
      </p>
    ) : payResult === "invalid" ? (
      <p role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
        We couldn&apos;t confirm that payment. If you were charged, please contact us.
      </p>
    ) : null

  const company = {
    name: (settings?.legal_name as string) || (settings?.company_name as string) || "SHWURX Auto Service Center",
    trn: (settings?.trn as string | null) ?? null,
    address: (settings?.address as string | null) ?? null,
  }

  return (
    <PortalView
      data={data}
      company={company}
      banner={banner}
      role={portalRole}
      payPanel={
        portalCanPay(portalRole) ? (
          <PortalPayPanel invoices={data.invoices} options={payOptions} proofs={proofs} />
        ) : null
      }
      headerRight={
        <div className="flex items-center gap-2">
        <Link
          href="/portal/team"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Users className="h-3.5 w-3.5" /> Team
        </Link>
        <form action={signOut}>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </form>
        </div>
      }
    />
  )
}
