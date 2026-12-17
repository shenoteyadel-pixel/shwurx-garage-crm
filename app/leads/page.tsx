import { createClient } from "@/lib/supabase/server"
import { AddManualLead } from "@/components/manual-lead-form"
import { getShellUser } from "@/lib/shell-user"
import { requirePageAccess } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { Card } from "@/components/ui"
import { Inbox } from "lucide-react"
import { LeadsBoard } from "@/components/leads-board"
import { SOURCE_FILTERS } from "@/lib/lead-source"
import { loadLeadsPageData } from "@/lib/leads-page-data"
import { LeadsLoadError, StaffListUnavailableNotice } from "@/components/leads-load-notice"
import { headers } from "next/headers"
import { after } from "next/server"
import { syncMetaLeads, lastMetaSyncStatus, explainMetaError, isMetaTokenExpired } from "@/lib/meta-leads"
import { metaTokenInfo } from "@/lib/meta-token"

const META_SYNC_WAIT_MS = 4000
import { createServiceClient } from "@/lib/supabase/server"
import { googleWebhookKey, metaConfigured, metaVerifyToken } from "@/lib/ad-leads"
import { AdSourcesCard, type AdSourceStatus } from "@/components/ad-sources-card"

async function siteOrigin(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_SITE_URL
  if (env && /^https?:\/\//.test(env)) return env.replace(/\/+$/, "")
  const h = await headers()
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")
  return `${proto}://${host}`
}

async function loadAdSources(): Promise<AdSourceStatus[]> {
  const svc = createServiceClient()
  const origin = await siteOrigin()
  const stats = async (provider: "meta" | "google") => {
    const [{ count }, { data: last }] = await Promise.all([
      svc.from("ad_webhook_events").select("id", { count: "exact", head: true }).eq("provider", provider),
      svc
        .from("ad_webhook_events")
        .select("received_at, error")
        .eq("provider", provider)
        .order("received_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])
    return { events: count ?? 0, lastAt: (last?.received_at as string) ?? null, lastError: (last?.error as string) ?? null }
  }
  const [rawMetaStats, googleStats] = await Promise.all([stats("meta"), stats("google")])
  const sync = lastMetaSyncStatus()
  const rawError = sync?.error ?? rawMetaStats.lastError
  const metaStats = rawError ? { ...rawMetaStats, lastError: explainMetaError(rawError) } : rawMetaStats
  const meta = metaConfigured()
  const tokenInfo = await metaTokenInfo()
  const syncedOk = sync ? !sync.error : false
  const metaMissing =
    tokenInfo.source === "none" && !meta.pageToken
      ? ["Meta token"]
      : !syncedOk && isMetaTokenExpired(rawError)
        ? ["Meta token (expired)"]
        : []
  return [
    {
      provider: "meta",
      label: "Meta (Facebook & Instagram)",
      url: `${origin}/api/webhooks/meta`,
      secretLabel: "Verify token",
      secret: metaVerifyToken(),
      ready: metaMissing.length === 0,
      missing: metaMissing,
      connectNeeded: metaMissing.length > 0,
      connectedNote:
        tokenInfo.source === "stored"
          ? `Connected to ${tokenInfo.pages.join(", ") || "your Page"}${tokenInfo.expiresAt === 0 ? " · no expiry date when last checked" : ""}. New leads sync automatically.`
          : null,
      ...(metaMissing.length === 0 && syncedOk ? { ...metaStats, lastError: null } : metaStats),
      steps: [
        "In developers.facebook.com open your app, add Webhooks, choose Page, and paste the URL and verify token.",
        "Subscribe to the leadgen field and connect your Facebook Page to the app.",
        "Paste a token once in Reconnect Meta. The CRM turns it into a permanent Page token, so it does not expire.",
      ],
    },
    {
      provider: "google",
      label: "Google Ads lead forms",
      url: `${origin}/api/webhooks/google`,
      secretLabel: "Key",
      secret: googleWebhookKey(),
      ready: Boolean(googleWebhookKey()),
      missing: [],
      ...googleStats,
      steps: [
        "In Google Ads open the lead form asset and expand Lead delivery options.",
        "Paste the webhook URL and key, then click Send test data.",
        "Save the form. Each new submission is pushed to the CRM instantly.",
      ],
    },
  ]
}

export const metadata = { title: "Leads · SHWURX Auto Service Center" }
export const dynamic = "force-dynamic"

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  await requirePageAccess(["leads.view"], "Leads")
  const { source: sourceParam } = await searchParams
  const initialSource = SOURCE_FILTERS.find((s) => s.key === sourceParam)?.key ?? "all"
  const sync = syncMetaLeads()
  after(() => sync)
  await Promise.race([sync, new Promise((resolve) => setTimeout(resolve, META_SYNC_WAIT_MS))])
  const user = await getShellUser()
  const supabase = await createClient()

  const result = await loadLeadsPageData(supabase)
  const canManage = user.permissions.includes("leads.manage")
  const openCount = result.state === "error" ? null : result.leads.filter((l) => l.status !== "converted" && l.status !== "lost").length
  const adSources = canManage ? await loadAdSources() : null

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Leads</h1>
            <p className="text-sm text-muted-foreground">
              {openCount === null ? "Website, ad forms and staff-recorded WhatsApp / phone enquiries" : `${openCount} open lead${openCount === 1 ? "" : "s"} across website, ad forms and staff-recorded contacts`}
            </p>
          </div>
          {canManage && result.state !== "error" ? <AddManualLead /> : null}
        </div>

        {adSources ? <AdSourcesCard sources={adSources} /> : null}

        {result.state !== "error" && result.staffUnavailable && canManage ? <StaffListUnavailableNotice /> : null}
        {result.state === "error" ? (
          <LeadsLoadError />
        ) : result.state === "empty" ? (
          <Card className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <Inbox className="h-10 w-10 text-muted-foreground" />
            <div className="max-w-md space-y-1">
              <p className="text-sm font-medium text-foreground">No leads yet</p>
              <p className="text-sm text-muted-foreground">
                Contact-form and enquiry submissions from the SHWURX website will appear here
                automatically, ready to follow up and convert into customers.
              </p>
            </div>
          </Card>
        ) : (
          <LeadsBoard leads={result.leads} staff={result.staff} canManage={canManage} canDelete={canManage && user.role === "owner"} assignmentUnavailable={result.staffUnavailable} initialSource={initialSource} />
        )}
      </div>
    </AppShell>
  )
}
