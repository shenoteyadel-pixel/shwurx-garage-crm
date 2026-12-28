import Link from "next/link"
import { redirect } from "next/navigation"
import { getTradeActor } from "@/lib/trade/live"

export const dynamic = "force-dynamic"
export const metadata = { title: "SWURX Trade", robots: { index: false, follow: false } }

export default async function TradeWelcome() {
  if (await getTradeActor()) redirect("/trade")
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-6 text-foreground">
      <div className="flex max-w-sm flex-col gap-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-balance text-lg font-semibold">This account isn&apos;t on SWURX Trade yet</h1>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          You&apos;re signed in, but your account isn&apos;t linked to a workshop, supplier or customer on the marketplace. Apply to join, or sign in with a different account.
        </p>
        <div className="flex flex-col gap-2">
          <Link href="/parts-network/join" className="rounded-lg bg-primary px-3 py-2 text-center text-sm font-medium text-primary-foreground hover:opacity-90">
            Apply to join
          </Link>
          <Link href="/auth/login?next=/trade" className="rounded-lg border border-border px-3 py-2 text-center text-sm hover:bg-accent">
            Use another account
          </Link>
        </div>
      </div>
    </main>
  )
}
