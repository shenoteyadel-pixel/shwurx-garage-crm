"use client"

import { useState, useTransition } from "react"
import { CheckCircle2, Loader2 } from "lucide-react"
import { registerBusinessPublic } from "@/lib/actions-market"
import { cn } from "@/lib/utils"

const T = {
  en: {
    type: "Business type",
    kinds: [
      ["garage", "Garage", "Workshop buying parts"],
      ["supplier", "Supplier", "Parts shop or dealer"],
      ["distributor", "Distributor", "Wholesaler or importer"],
    ],
    businessName: "Business name",
    contactName: "Contact person",
    email: "Email",
    phone: "Mobile / WhatsApp",
    city: "City",
    licence: "Trade licence number",
    expiry: "Licence expiry",
    doc: "Trade licence copy (PDF, JPG or PNG, max 5 MB)",
    optional: "optional",
    brands: "Brands you are authorised for (comma separated)",
    brandsHint: "Shown as claimed until we check your authorisation letter.",
    submit: "Submit for approval",
    sending: "Submitting…",
    doneTitle: "Registration received",
    doneBody: "A SWURX administrator will check your trade licence and contact you. Your account is activated only after approval.",
    ref: "Reference",
    another: "Register another business",
    failed: "We could not submit your registration. Please try again.",
  },
  ar: {
    type: "نوع النشاط",
    kinds: [
      ["garage", "كراج", "ورشة تشتري قطع الغيار"],
      ["supplier", "مورد", "محل أو وكيل قطع غيار"],
      ["distributor", "موزع", "تاجر جملة أو مستورد"],
    ],
    businessName: "اسم المنشأة",
    contactName: "الشخص المسؤول",
    email: "البريد الإلكتروني",
    phone: "الجوال / واتساب",
    city: "المدينة",
    licence: "رقم الرخصة التجارية",
    expiry: "تاريخ انتهاء الرخصة",
    doc: "نسخة من الرخصة التجارية (PDF أو JPG أو PNG، بحد أقصى 5 ميغابايت)",
    optional: "اختياري",
    brands: "العلامات التجارية المعتمد لها (افصل بينها بفاصلة)",
    brandsHint: "تظهر كـ«مُدّعاة» حتى نتحقق من خطاب الاعتماد.",
    submit: "إرسال للموافقة",
    sending: "جارٍ الإرسال…",
    doneTitle: "تم استلام التسجيل",
    doneBody: "سيتحقق أحد مسؤولي SWURX من رخصتك التجارية ويتواصل معك. لا يتم تفعيل الحساب إلا بعد الموافقة.",
    ref: "رقم المرجع",
    another: "تسجيل منشأة أخرى",
    failed: "تعذر إرسال التسجيل. يرجى المحاولة مرة أخرى.",
  },
} as const

const inputCls = "h-11 w-full rounded-md border border-border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-sm", className)}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  )
}

export function PartnerJoinForm({
  lang,
  initialKind,
}: {
  lang: "en" | "ar"
  initialKind?: "garage" | "supplier" | "distributor"
}) {
  const t = T[lang]
  const [kind, setKind] = useState<string>(initialKind ?? "")
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [pending, start] = useTransition()

  if (done) {
    return (
      <div role="status" className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-6">
        <CheckCircle2 className="size-8 text-primary" aria-hidden="true" />
        <h2 className="text-xl font-semibold">{t.doneTitle}</h2>
        <p className="leading-relaxed text-muted-foreground">{t.doneBody}</p>
        {done !== "-" && (
          <p className="text-sm">
            {t.ref}: <span className="font-mono font-semibold">{done}</span>
          </p>
        )}
        <button type="button" onClick={() => setDone(null)} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
          {t.another}
        </button>
      </div>
    )
  }

  return (
    <form
      className="grid gap-4 rounded-xl border border-border bg-card p-5 md:grid-cols-2 md:p-6"
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        const fd = new FormData(form)
        setError(null)
        start(async () => {
          const r = await registerBusinessPublic(fd).catch(() => null)
          if (r?.ok) {
            form.reset()
            setDone(r.data?.id ?? "-")
          } else setError(r && !r.ok ? r.error : t.failed)
        })
      }}
    >
      <fieldset className="flex flex-col gap-2 md:col-span-2">
        <legend className="mb-1 text-sm font-medium">{t.type}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {t.kinds.map(([v, l, d]) => (
            <label
              key={v}
              className={cn(
                "flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                kind === v ? "border-primary bg-primary/10" : "border-border",
              )}
            >
              <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} required className="sr-only" />
              <span className="font-medium">{l}</span>
              <span className="text-xs text-muted-foreground">{d}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field label={t.businessName}><input name="businessName" required minLength={2} maxLength={120} autoComplete="organization" className={inputCls} /></Field>
      <Field label={t.contactName}><input name="contactName" required minLength={2} maxLength={80} autoComplete="name" className={inputCls} /></Field>
      <Field label={t.email}><input name="email" type="email" required maxLength={160} autoComplete="email" dir="ltr" className={inputCls} /></Field>
      <Field label={t.phone}><input name="phone" type="tel" required placeholder="+971 50 123 4567" autoComplete="tel" dir="ltr" className={inputCls} /></Field>
      <Field label={t.city}><input name="city" required minLength={2} maxLength={60} className={inputCls} /></Field>
      <Field label={t.licence}><input name="tradeLicence" required maxLength={40} dir="ltr" className={inputCls} /></Field>
      <Field label={t.expiry}><input name="licenceExpiry" type="date" required className={inputCls} /></Field>
      <Field label={`${t.doc} (${t.optional})`}>
        <input name="licenceDocument" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="text-sm file:me-3 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-sm" />
      </Field>
      {(kind === "supplier" || kind === "distributor") && (
        <Field label={`${t.brands} (${t.optional})`} className="md:col-span-2">
          <input name="brands" maxLength={300} placeholder="Toyota, Denso, Aisin" className={inputCls} />
          <span className="text-xs text-muted-foreground">{t.brandsHint}</span>
        </Field>
      )}

      <div aria-hidden="true" className="hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="flex flex-col gap-3 md:col-span-2 sm:flex-row sm:items-center">
        <button
          disabled={pending}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-6 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {pending ? t.sending : t.submit}
        </button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </form>
  )
}
