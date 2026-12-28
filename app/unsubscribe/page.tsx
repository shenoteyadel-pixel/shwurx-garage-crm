import type { Metadata } from "next"
import Link from "next/link"
import { confirmUnsubscribe } from "@/lib/actions-unsubscribe"
import { readUnsubscribeToken, type UnsubPref } from "@/lib/trade/unsubscribe"

export const metadata: Metadata = {
  title: "Email alerts | SWURX Trade",
  robots: { index: false, follow: false },
}

const LABELS: Record<UnsubPref, string> = {
  new_requests: "new matching request",
  quotes: "new quote",
  orders: "order update",
  reminders: "quote reminder",
}

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ t?: string; done?: string }> }) {
  const { t, done } = await searchParams
  const parsed = readUnsubscribeToken(t)

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <section className="flex w-full max-w-md flex-col gap-5 rounded-xl border border-border bg-card p-6 text-card-foreground">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">SWURX Trade</p>
        {!parsed ? (
          <Message title="This link doesn't work">
            The link may be incomplete. You can change your alerts any time from Settings, Email alerts, after signing in.
          </Message>
        ) : done === "error" ? (
          <Message title="Something went wrong">Your choice wasn&apos;t saved. Please try the link again in a moment.</Message>
        ) : done ? (
          <Message title="You're unsubscribed">
            {done === "all"
              ? "You won't get any more SWURX Trade alert emails."
              : `You won't get any more ${LABELS[parsed.pref]} emails. Other alerts stay on.`}
          </Message>
        ) : (
          <>
            <Message title={`Stop ${LABELS[parsed.pref]} emails?`}>
              You&apos;ll still see everything inside SWURX Trade. You can turn alerts back on from Settings at any time.
            </Message>
            <form action={confirmUnsubscribe} className="flex flex-col gap-2">
              <input type="hidden" name="t" value={t} />
              <button
                type="submit"
                name="scope"
                value="one"
                className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Unsubscribe from {LABELS[parsed.pref]} emails
              </button>
              <button
                type="submit"
                name="scope"
                value="all"
                className="rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Unsubscribe from all alert emails
              </button>
            </form>
          </>
        )}
        <Link href="/trade/settings/alerts" className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Manage all email alerts
        </Link>
      </section>
    </main>
  )
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-balance text-xl font-semibold">{title}</h1>
      <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{children}</p>
    </div>
  )
}
