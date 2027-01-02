import Link from "next/link"
import { CheckCircle2, CircleDashed, Clock, AlertCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { GROWTH_PERIODS, type GrowthData, type Integration, type Ranked } from "@/lib/growth/data"

const nf = new Intl.NumberFormat("en-AE")
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : "—")

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-2xl font-bold tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:p-5">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {note && <p className="text-xs leading-relaxed text-muted-foreground">{note}</p>}
      </div>
      {children}
    </section>
  )
}

function RankList({ items, empty }: { items: Ranked[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  const max = items[0].count
  return (
    <ol className="flex flex-col gap-2">
      {items.map((it) => (
        <li key={it.label} className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate" title={it.label}>{it.label}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{nf.format(it.count)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted" aria-hidden>
            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${Math.max(4, (it.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ol>
  )
}

function DailyChart({ daily }: { daily: GrowthData["daily"] }) {
  const max = Math.max(1, ...daily.map((d) => d.views))
  const total = daily.reduce((s, d) => s + d.views, 0)
  if (total === 0) return <p className="text-sm text-muted-foreground">No page views recorded in this period.</p>
  return (
    <figure className="flex flex-col gap-2">
      <div className="flex h-32 items-end gap-px" role="img" aria-label={`Daily page views, peak ${max} in one day`}>
        {daily.map((d) => (
          <div
            key={d.date}
            title={`${d.date}: ${d.views} views, ${d.leads} leads`}
            className={cn("flex-1 rounded-t-sm", d.leads > 0 ? "bg-primary" : "bg-primary/40")}
            style={{ height: `${Math.max(2, (d.views / max) * 100)}%` }}
          />
        ))}
      </div>
      <figcaption className="flex justify-between text-xs text-muted-foreground">
        <span>{daily[0]?.date}</span>
        <span>Brighter bars = days with a lead</span>
        <span>{daily.at(-1)?.date}</span>
      </figcaption>
    </figure>
  )
}

const STATE: Record<Integration["state"], { label: string; icon: typeof CheckCircle2; cls: string }> = {
  connected: { label: "Connected", icon: CheckCircle2, cls: "text-primary" },
  ready: { label: "Ready to authorize", icon: CircleDashed, cls: "text-primary" },
  action: { label: "Action needed", icon: AlertCircle, cls: "text-accent" },
  postponed: { label: "Postponed", icon: Clock, cls: "text-muted-foreground" },
}

function IntegrationCard({ it }: { it: Integration }) {
  const s = STATE[it.state]
  const Icon = s.icon
  return (
    <details className="group rounded-lg border border-border bg-background p-4">
      <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{it.name}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">{it.status}</p>
        </div>
        <span className={cn("flex shrink-0 items-center gap-1 text-xs font-medium", s.cls)}>
          <Icon className="h-4 w-4" aria-hidden />
          {s.label}
        </span>
      </summary>
      <ol className="mt-3 flex list-decimal flex-col gap-1.5 ps-5 text-sm leading-relaxed">
        {it.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </details>
  )
}

export function GrowthDashboard({ data }: { data: GrowthData }) {
  const noData = data.totalEvents === 0
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Growth Intelligence</h1>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
            Real visits and leads from swurxauto.com. Only visitors who accepted analytics cookies are counted.
          </p>
        </div>
        <nav aria-label="Period" className="flex gap-1 rounded-lg border border-border bg-card p-1">
          {GROWTH_PERIODS.map((d) => (
            <Link
              key={d}
              href={`/growth?days=${d}`}
              aria-current={d === data.days ? "page" : undefined}
              className={cn(
                "flex h-11 min-w-16 items-center justify-center whitespace-nowrap rounded-md px-3 text-sm font-medium",
                d === data.days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {d} days
            </Link>
          ))}
        </nav>
      </header>

      {noData && (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm leading-relaxed text-muted-foreground">
          No website events were recorded in the last {data.days} days.
          {data.firstEventAt ? ` Earliest recorded event: ${data.firstEventAt.slice(0, 10)}.` : " Tracking has not recorded any events yet."}
        </p>
      )}
      {data.truncated && (
        <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
          Showing the first 50,000 events of this period. Choose a shorter period for complete numbers.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Visits" value={nf.format(data.sessions)} hint="Unique browser sessions" />
        <Metric label="Page views" value={nf.format(data.pageViews)} />
        <Metric label="CRM enquiries" value={nf.format(data.crmLeads)} hint="All sources, from the CRM" />
        <Metric label="CRM bookings" value={nf.format(data.crmBookings)} hint="Appointment requests" />
        <Metric label="Parts requests" value={nf.format(data.crmParts)} hint="Part of CRM enquiries" />
        <Metric label="Form starts" value={nf.format(data.formStarts)} hint="Tracked visitors" />
        <Metric label="Tracked submits" value={nf.format(data.leads)} hint={data.formStarts >= data.leads ? `${pct(data.leads, data.formStarts)} of form starts` : "Some forms were started before cookie consent"} />
        <Metric label="Phone taps" value={nf.format(data.phoneClicks)} />
        <Metric label="WhatsApp taps" value={nf.format(data.whatsappClicks)} />
        <Metric label="Button clicks" value={nf.format(data.ctaClicks)} hint="Book / quote buttons" />
        <Metric label="Events" value={nf.format(data.totalEvents)} hint={`Since ${data.since.slice(0, 10)}`} />
      </div>

      <Section title="CRM leads by source" note="Every enquiry and booking saved in the CRM in this period, including visitors who declined cookies.">
        <RankList items={data.crmBySource} empty="No enquiries or bookings in this period." />
      </Section>

      <Section title="Daily page views">
        <DailyChart daily={data.daily} />
      </Section>

      <div className="grid gap-5 md:grid-cols-2">
        <Section title="Top pages">
          <RankList items={data.topPages} empty="No page views yet." />
        </Section>
        <Section title="Where visitors come from" note="From campaign tags or the referring site. Direct includes typed URLs and apps that hide the source.">
          <RankList items={data.sources} empty="No visits yet." />
        </Section>
        <Section title="CRM enquiries by campaign" note="First campaign tag (utm_source) the visitor arrived with. Each enquiry counted once.">
          <RankList items={data.crmByCampaign} empty="No enquiries in this period." />
        </Section>
        <Section title="CRM enquiries by entry page" note="The kind of page the visitor first landed on, such as fault or model guides.">
          <RankList items={data.crmByEntryPage} empty="No enquiries in this period." />
        </Section>
        <Section title="Tracked submits by form" note="Consenting visitors only.">
          <RankList items={data.leadsByForm} empty="No tracked submits in this period." />
        </Section>
        <Section title="Devices">
          <RankList items={data.devices} empty="No visits yet." />
        </Section>
      </div>

      <Section
        title="Search & marketing connections"
        note="These are prepared but not authorized. Nothing here is fetched from Google or Bing until the owner grants access."
      >
        <div className="flex flex-col gap-3">
          {data.integrations.map((it) => (
            <IntegrationCard key={it.key} it={it} />
          ))}
        </div>
      </Section>
    </div>
  )
}
