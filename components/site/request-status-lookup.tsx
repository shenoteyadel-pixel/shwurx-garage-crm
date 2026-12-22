"use client"

import Link from "next/link"
import { useId, useState } from "react"
import { Check, Loader2 } from "lucide-react"

type Stage = "received" | "in_review" | "quoted" | "completed" | "closed"
type Found = { code: string; kind: string; stage: Stage; createdAt: string; updatedAt: string; photoCount: number }

const STEPS: Stage[] = ["received", "in_review", "quoted", "completed"]

const T = {
  en: {
    code: "Tracking code",
    phone: "Mobile number",
    check: "Check status",
    checking: "Checking…",
    invalid: "Enter a code like SW-ABCD2345 and your mobile number.",
    notFound: "We could not find a request with this code and mobile number.",
    rate: "Too many attempts. Please wait a few minutes and try again.",
    dryRun: "Status lookup is off in this preview. It works on the live website.",
    error: "Something went wrong. Please try again, or call or WhatsApp us.",
    kind: { parts_request: "Spare parts request", website_enquiry: "Quotation request" } as Record<string, string>,
    submitted: "Submitted",
    updated: "Last update",
    photos: "Photos sent",
    stages: { received: "Received", in_review: "In review", quoted: "Quotation ready", completed: "Completed", closed: "Closed" },
    body: {
      received: "We have your request. Our team will review it shortly.",
      in_review: "Our team is checking availability and price.",
      quoted: "Your quotation is ready. We will contact you with the details.",
      completed: "This request is complete. Thank you for choosing us.",
      closed: "This request is closed. Contact us if you still need help.",
    },
    newRequest: "Request another part",
  },
  ar: {
    code: "رقم المتابعة",
    phone: "رقم الجوال",
    check: "تحقق من الحالة",
    checking: "جارٍ التحقق…",
    invalid: "أدخل رقماً مثل SW-ABCD2345 ورقم جوالك.",
    notFound: "لم نجد طلباً بهذا الرقم ورقم الجوال.",
    rate: "محاولات كثيرة. يرجى الانتظار بضع دقائق ثم المحاولة مرة أخرى.",
    dryRun: "التحقق من الحالة غير مفعّل في هذه المعاينة، ويعمل على الموقع المباشر.",
    error: "حدث خطأ. يرجى المحاولة مرة أخرى أو الاتصال بنا أو مراسلتنا عبر واتساب.",
    kind: { parts_request: "طلب قطعة غيار", website_enquiry: "طلب عرض سعر" } as Record<string, string>,
    submitted: "تاريخ الإرسال",
    updated: "آخر تحديث",
    photos: "الصور المرسلة",
    stages: { received: "تم الاستلام", in_review: "قيد المراجعة", quoted: "عرض السعر جاهز", completed: "مكتمل", closed: "مغلق" },
    body: {
      received: "استلمنا طلبك وسيراجعه فريقنا قريباً.",
      in_review: "يتحقق فريقنا من التوفر والسعر.",
      quoted: "عرض السعر جاهز وسنتواصل معك بالتفاصيل.",
      completed: "اكتمل هذا الطلب. شكراً لاختيارك لنا.",
      closed: "تم إغلاق هذا الطلب. تواصل معنا إذا كنت لا تزال بحاجة للمساعدة.",
    },
    newRequest: "اطلب قطعة أخرى",
  },
} as const

export function RequestStatusLookup({ lang, defaultCode, partsHref }: { lang: "en" | "ar"; defaultCode: string; partsHref: string }) {
  const t = T[lang]
  const uid = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<Found | null>(null)

  const fmt = (iso: string) =>
    new Intl.DateTimeFormat(lang === "ar" ? "ar-AE" : "en-AE", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" }).format(new Date(iso))

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const fd = new FormData(e.currentTarget)
    const code = String(fd.get("code") ?? "").trim()
    const phone = String(fd.get("phone") ?? "").trim()
    if (!/^SW-?[A-Z0-9]{8}$/i.test(code.replace(/\s/g, "")) || phone.replace(/\D/g, "").length < 9) {
      setFound(null)
      return setError(t.invalid)
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch("/api/public/request-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, phone }),
      })
      const json = (await res.json().catch(() => ({}))) as { outcome?: string; request?: Found }
      if (json.outcome === "found" && json.request) {
        setFound(json.request)
        return
      }
      setFound(null)
      setError(
        json.outcome === "not_found"
          ? t.notFound
          : json.outcome === "invalid"
            ? t.invalid
            : json.outcome === "rate_limited"
              ? t.rate
              : json.outcome === "dry_run"
                ? t.dryRun
                : t.error,
      )
    } catch {
      setFound(null)
      setError(t.error)
    } finally {
      setBusy(false)
    }
  }

  const input =
    "h-12 w-full rounded-lg border border-input bg-background px-3 text-start text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  const current = found ? STEPS.indexOf(found.stage) : -1

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 md:p-6">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-code`} className="text-sm font-medium">{t.code}</label>
          <input id={`${uid}-code`} name="code" defaultValue={defaultCode} dir="ltr" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={14} placeholder="SW-ABCD2345" className={`${input} font-mono uppercase`} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-phone`} className="text-sm font-medium">{t.phone}</label>
          <input id={`${uid}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="+971 5X XXX XXXX" className={input} />
        </div>
        {error && (
          <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {busy ? t.checking : t.check}
        </button>
      </form>

      {found && (
        <section aria-live="polite" className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <p className="text-sm text-muted-foreground">{t.kind[found.kind] ?? t.kind.website_enquiry}</p>
            <p dir="ltr" className="text-start font-mono text-xl font-bold tracking-wider">{found.code}</p>
          </div>

          {found.stage === "closed" ? (
            <p className="rounded-lg bg-secondary px-4 py-3 text-sm font-medium text-secondary-foreground">{t.stages.closed}</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {STEPS.map((s, i) => {
                const done = i < current
                const active = i === current
                return (
                  <li key={s} className="flex items-center gap-3" aria-current={active ? "step" : undefined}>
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${
                        done || active ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"
                      }`}
                    >
                      {done ? <Check className="h-4 w-4" aria-hidden="true" /> : i + 1}
                    </span>
                    <span className={active ? "font-semibold" : done ? "" : "text-muted-foreground"}>{t.stages[s]}</span>
                  </li>
                )
              })}
            </ol>
          )}

          <p className="text-sm leading-relaxed">{t.body[found.stage]}</p>

          <dl className="grid grid-cols-1 gap-3 border-t border-border pt-4 text-sm sm:grid-cols-3">
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">{t.submitted}</dt>
              <dd>{fmt(found.createdAt)}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">{t.updated}</dt>
              <dd>{fmt(found.updatedAt)}</dd>
            </div>
            {found.kind === "parts_request" && (
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{t.photos}</dt>
                <dd>{found.photoCount}</dd>
              </div>
            )}
          </dl>

          <Link href={partsHref} className="inline-flex h-11 items-center justify-center rounded-lg border border-border px-5 text-sm font-medium hover:bg-secondary">
            {t.newRequest}
          </Link>
        </section>
      )}
    </div>
  )
}
