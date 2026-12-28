import Link from "next/link"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { myNotifications } from "@/lib/parts-network/market/views"
import { SectionTitle } from "@/components/parts-network/bits"
import { MarkReadButton } from "@/components/parts-network/market-forms"
import { Empty } from "@/components/parts-network/market-bits"
import { cn } from "@/lib/utils"

const CHANNEL = { in_app: "In-app", email: "Email", whatsapp: "WhatsApp" } as const

export default async function NotificationsPage() {
  const { actor } = await requireNetworkActor()
  const all = [...myNotifications(actor)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const inApp = all.filter((n) => n.channel === "in_app")
  const outbound = all.filter((n) => n.channel !== "in_app")
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <SectionTitle title="Notifications" sub="In-app alerts for your organisation, plus a log of email and WhatsApp messages. In preview, email and WhatsApp are recorded but not sent." />
        {inApp.some((n) => !n.readAt) && <MarkReadButton />}
      </div>
      {inApp.length === 0 ? <Empty>Nothing yet.</Empty> : (
        <ul className="flex flex-col gap-2">
          {inApp.map((n) => (
            <li key={n.id} className={cn("flex flex-col gap-1 rounded-xl border bg-card p-3 text-sm", n.readAt ? "border-border" : "border-primary")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{!n.readAt && <span className="sr-only">Unread: </span>}{n.subject}</span>
                <span className="text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleString("en-GB")}</span>
              </div>
              <p className="leading-relaxed text-muted-foreground">{n.body}</p>
              {n.link && <Link href={n.link} className="self-start text-xs text-primary underline-offset-2 hover:underline">Open</Link>}
            </li>
          ))}
        </ul>
      )}
      {outbound.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Email & WhatsApp log</h2>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-xs text-muted-foreground"><tr className="border-b border-border"><th className="p-2 text-start">Channel</th><th className="p-2 text-start">Subject</th><th className="p-2 text-start">Delivery</th><th className="p-2 text-start">Time</th></tr></thead>
              <tbody>
                {outbound.slice(0, 60).map((n) => (
                  <tr key={n.id} className="border-b border-border last:border-0">
                    <td className="p-2">{CHANNEL[n.channel]}</td><td className="p-2">{n.subject}</td>
                    <td className="p-2">{n.delivery === "simulated" ? "Simulated (preview)" : n.delivery}</td>
                    <td className="p-2 text-xs">{new Date(n.createdAt).toLocaleString("en-GB")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
