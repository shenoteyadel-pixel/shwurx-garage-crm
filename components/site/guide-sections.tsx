import Link from "next/link"
import { ArrowRight, TriangleAlert } from "lucide-react"

export function DraftNotice({ ar }: { ar: boolean }) {
  return (
    <p role="note" className="rounded-lg border border-border bg-muted px-4 py-3 text-sm leading-relaxed text-muted-foreground">
      {ar
        ? "مسودة بانتظار مراجعة فنية. هذه الصفحة غير مفهرسة في محركات البحث حتى يعتمدها فني."
        : "Draft awaiting technician review. This page is hidden from search engines until a technician approves it."}
    </p>
  )
}

export function BulletSection({ id, title, items }: { id: string; title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">{title}</h2>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item} className="flex gap-3 text-base leading-relaxed">
            <span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function CardSection({ id, title, items }: { id: string; title: string; items: { id: string; title: string; body: string }[] }) {
  if (!items.length) return null
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">{title}</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((c) => (
          <div key={c.id} className="rounded-xl border border-border bg-card p-4">
            <h3 className="font-medium">{c.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{c.body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export function SafetyNote({ title, body }: { title: string; body: string }) {
  return (
    <aside className="flex gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
      <TriangleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-1 text-sm leading-relaxed">{body}</p>
      </div>
    </aside>
  )
}

export function LinkList({ id, title, links }: { id: string; title: string; links: { href: string; label: string }[] }) {
  if (!links.length) return null
  return (
    <nav aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-xl font-semibold">{title}</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-base font-medium hover:border-primary"
            >
              {l.label}
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function GuideActions({ ar, appointmentHref, partsHref }: { ar: boolean; appointmentHref: string; partsHref: string | null }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link
        href={appointmentHref}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground hover:opacity-90"
      >
        {ar ? "احجز فحصاً" : "Book a diagnosis"} <ArrowRight aria-hidden className="h-5 w-5 rtl:rotate-180" />
      </Link>
      {partsHref && (
        <Link
          href={partsHref}
          className="inline-flex h-12 items-center justify-center rounded-lg border border-border px-6 text-base font-semibold hover:border-primary"
        >
          {ar ? "اطلب قطعة غيار" : "Request a spare part"}
        </Link>
      )}
    </div>
  )
}
