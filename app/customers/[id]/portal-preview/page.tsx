import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Eye } from "lucide-react"
import { requirePageAccess } from "@/lib/rbac/context"
import { createServiceClient } from "@/lib/supabase/server"
import { loadPortalDataByCustomer } from "@/lib/portal-data"
import { PortalView } from "@/components/portal-view"

export const metadata = {
  title: "Customer portal preview · SHWURX Auto Service Center",
  robots: { index: false, follow: false },
}

export default async function CustomerPortalPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageAccess(["customers.view"], "Customers")
  const { id } = await params

  const svc = createServiceClient()
  const [data, { data: settings }, { count: portalUsers }] = await Promise.all([
    loadPortalDataByCustomer(id),
    svc.from("settings").select("company_name, legal_name, trn, address").eq("id", 1).maybeSingle(),
    svc
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", id)
      .eq("role", "customer"),
  ])
  if (!data) notFound()

  const company = {
    name: (settings?.legal_name as string) || (settings?.company_name as string) || "SHWURX Auto Service Center",
    trn: (settings?.trn as string | null) ?? null,
    address: (settings?.address as string | null) ?? null,
  }

  const banner = (
    <div
      role="note"
      className="mb-4 flex flex-col gap-1 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-200"
    >
      <p className="flex items-center gap-2 font-semibold">
        <Eye className="h-4 w-4" aria-hidden="true" /> Staff preview, read only
      </p>
      <p className="leading-relaxed text-sky-200/80">
        This is what the customer sees in their portal. Payment and PO buttons are hidden here.
        {portalUsers ? ` They have ${portalUsers} portal login${portalUsers === 1 ? "" : "s"}.` : " They have not signed in to the portal yet."}
      </p>
    </div>
  )

  return (
    <PortalView
      data={data}
      company={company}
      banner={banner}
      payPanel={null}
      headerRight={
        <Link
          href={`/customers/${id}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to customer
        </Link>
      }
    />
  )
}
