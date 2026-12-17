"use client"

import Link from "next/link"
import { useEffect, useId, useRef, useState } from "react"
import { CheckCircle2, Loader2, X } from "lucide-react"
import { emitConversion, getAttribution, track } from "@/lib/site-track"
import { validatePhone } from "@/lib/website/intake-validate"
import { LAB_LEAD_SOURCE, LAB_PARTS_SOURCE, VIN_PATTERN } from "@/lib/automotive-lab/registry"
import type { LabLang, LabLeadContext } from "@/lib/automotive-lab/types"
import { labStrings } from "@/lib/automotive-lab/ui-strings"

const FIELD_TEXT = {
  en: {
    vehicle: "Your vehicle",
    make: "Brand",
    model: "Model",
    year: "Year",
    vin: "VIN",
    vinHint: "17 characters, from your registration card",
    errVin: "Enter a valid 17-character VIN, or leave it empty.",
    errYear: "Enter a 4-digit year.",
    partsTitle: "Ask about spare parts",
    partRequest: "Which part do you need?",
    errPart: "Tell us which part you need.",
    reference: "Your reference",
    consent: "We only use these details to answer this request.",
  },
  ar: {
    vehicle: "سيارتك",
    make: "الماركة",
    model: "الموديل",
    year: "السنة",
    vin: "رقم الشاسيه (VIN)",
    vinHint: "17 خانة، من بطاقة الملكية",
    errVin: "أدخل رقم شاسيه صحيح من 17 خانة، أو اتركه فارغاً.",
    errYear: "أدخل سنة من 4 أرقام.",
    partsTitle: "استفسار عن قطع الغيار",
    partRequest: "ما القطعة التي تحتاجها؟",
    errPart: "أخبرنا بالقطعة التي تحتاجها.",
    reference: "رقمك المرجعي",
    consent: "نستخدم هذه البيانات فقط للرد على طلبك.",
  },
} as const

function newSubmissionId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16),
      )
}

export function LabLeadDialog({
  open,
  onClose,
  lang,
  context,
  contextLines,
  bookingHref,
}: {
  open: boolean
  onClose: () => void
  lang: LabLang
  context: LabLeadContext
  /** Human readable summary of `context`, shown to the customer before sending. */
  contextLines: { label: string; value: string }[]
  bookingHref: string
}) {
  const t = labStrings(lang)
  const ref = useRef<HTMLDialogElement>(null)
  const uid = useId()
  const submissionId = useRef(newSubmissionId())
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle")
  const f = FIELD_TEXT[lang]
  const isParts = context.intent === "parts"
  const [errors, setErrors] = useState<{ name?: string; phone?: string; year?: string; vin?: string; part?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reference, setReference] = useState<string | null>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      track("form_start", { form: "automotive-lab", module: context.module, intent: context.intent })
    }
    if (!open && d.open) d.close()
  }, [open, context.module, context.intent])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === "sending") return
    const fd = new FormData(e.currentTarget)
    const v = (k: string) => String(fd.get(k) ?? "").trim()
    const next: typeof errors = {}
    if (v("name").length < 2) next.name = t.errRequired
    if (!validatePhone(v("phone"), { required: true }).ok) next.phone = t.errPhone
    if (v("year") && !/^(19[5-9]\d|20\d\d)$/.test(v("year"))) next.year = f.errYear
    const vin = v("vin").replace(/\s+/g, "").toUpperCase()
    if (vin && !VIN_PATTERN.test(vin)) next.vin = f.errVin
    if (isParts && v("part").length < 2) next.part = f.errPart
    setErrors(next)
    setFormError(null)
    if (Object.keys(next).length) {
      document.getElementById(`${uid}-${Object.keys(next)[0]}`)?.focus()
      return
    }
    setStatus("sending")
    const symptoms = v("message")
    const summary = contextLines.map((l) => `${l.label}: ${l.value}`).join("\n")
    try {
      const res = await fetch("/api/public/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId: submissionId.current,
          name: v("name"),
          phone: v("phone"),
          email: v("email"),
          message: [summary, isParts ? `${f.partRequest} ${v("part")}` : "", symptoms].filter(Boolean).join("\n\n"),
          serviceInterest: isParts ? "Spare parts enquiry (Automotive Lab)" : context.intent === "diagnostic" ? "Diagnostic (Automotive Lab)" : "Expert question (Automotive Lab)",
          source: isParts ? LAB_PARTS_SOURCE : LAB_LEAD_SOURCE,
          lab: {
            ...context,
            symptoms,
            vehicleMake: v("make"),
            vehicleModel: v("model"),
            vehicleYear: v("year"),
            vin,
            partRequest: isParts ? v("part") : "",
          },
          lang,
          submitPath: window.location.pathname,
          attribution: getAttribution(),
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { outcome?: string; id?: string | null; reference?: string | null; conversionToken?: unknown; fields?: Record<string, string> }
      if (json.outcome === "dry_run") {
        setStatus("idle")
        setNotice(t.dryRun)
        return
      }
      if ((json.outcome === "received" || json.outcome === "duplicate") && json.id) {
        setReference(typeof json.reference === "string" ? json.reference : null)
        setStatus("done")
        emitConversion(json.id, {
          form: "contact",
          formContext: `automotive-lab:${context.module}`,
          brand: null,
          service: null,
          token: typeof json.conversionToken === "string" ? json.conversionToken : null,
          outcome: "lead",
        })
        return
      }
      setStatus("idle")
      if (json.fields?.phone) setErrors({ phone: t.errPhone })
      else setFormError(t.errGeneric)
    } catch {
      setStatus("idle")
      setFormError(t.errGeneric)
    }
  }

  const input =
    "h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive"
  const title = isParts ? f.partsTitle : context.intent === "diagnostic" ? t.formTitleBook : t.formTitleAsk

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      aria-labelledby={`${uid}-title`}
      dir={lang === "ar" ? "rtl" : "ltr"}
      className="m-auto w-[min(100%-2rem,32rem)] rounded-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-background/70 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[85svh] flex-col gap-4 overflow-y-auto p-5 md:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id={`${uid}-title`} className="text-xl font-semibold text-balance">
            {status === "done" ? t.done : title}
          </h2>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground">
            <X className="h-5 w-5" aria-hidden="true" />
            <span className="sr-only">{t.close}</span>
          </button>
        </div>

        {status === "done" ? (
          <div role="status" className="flex flex-col gap-3">
            <CheckCircle2 className="h-8 w-8 text-primary" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-muted-foreground">{t.doneBody}</p>
            {reference && (
              <p className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
                <span className="text-muted-foreground">{f.reference}</span>
                <span className="font-mono font-semibold" dir="ltr">{reference}</span>
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
            <p className="text-sm leading-relaxed text-muted-foreground">{t.formIntro}</p>
            <dl className="flex flex-col gap-1 rounded-lg border border-border bg-background/60 p-3 text-sm">
              <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{t.context}</dt>
              {contextLines.map((l) => (
                <dd key={l.label} className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{l.label}</span>
                  <span className="text-end font-medium">{l.value}</span>
                </dd>
              ))}
            </dl>
            {formError && (
              <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}
            {notice && <p className="rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">{notice}</p>}
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-name`} className="text-sm font-medium">{t.name}</label>
              <input id={`${uid}-name`} name="name" autoComplete="name" maxLength={80} className={input} aria-invalid={!!errors.name || undefined} aria-describedby={errors.name ? `${uid}-name-err` : undefined} />
              {errors.name && <p id={`${uid}-name-err`} className="text-sm text-destructive">{errors.name}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-phone`} className="text-sm font-medium">{t.phone}</label>
              <input id={`${uid}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="+971 5X XXX XXXX" className={`${input} text-start`} aria-invalid={!!errors.phone || undefined} aria-describedby={errors.phone ? `${uid}-phone-err` : undefined} />
              {errors.phone && <p id={`${uid}-phone-err`} className="text-sm text-destructive">{errors.phone}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-email`} className="text-sm font-medium">
                {t.email} <span className="font-normal text-muted-foreground">({t.optional})</span>
              </label>
              <input id={`${uid}-email`} name="email" type="email" autoComplete="email" dir="ltr" maxLength={120} className={`${input} text-start`} />
            </div>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1.5 text-sm font-medium">
                {f.vehicle} <span className="font-normal text-muted-foreground">({t.optional})</span>
              </legend>
              <div className="flex gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <label htmlFor={`${uid}-make`} className="text-xs text-muted-foreground">{f.make}</label>
                  <input id={`${uid}-make`} name="make" maxLength={40} className={input} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <label htmlFor={`${uid}-model`} className="text-xs text-muted-foreground">{f.model}</label>
                  <input id={`${uid}-model`} name="model" maxLength={40} className={input} />
                </div>
                <div className="flex w-20 flex-col gap-1">
                  <label htmlFor={`${uid}-year`} className="text-xs text-muted-foreground">{f.year}</label>
                  <input id={`${uid}-year`} name="year" inputMode="numeric" maxLength={4} dir="ltr" className={input} aria-invalid={!!errors.year || undefined} aria-describedby={errors.year ? `${uid}-year-err` : undefined} />
                </div>
              </div>
              {errors.year && <p id={`${uid}-year-err`} className="text-sm text-destructive">{errors.year}</p>}
              <div className="flex flex-col gap-1">
                <label htmlFor={`${uid}-vin`} className="text-xs text-muted-foreground">{f.vin}</label>
                <input id={`${uid}-vin`} name="vin" maxLength={20} dir="ltr" autoCapitalize="characters" spellCheck={false} placeholder={f.vinHint} className={`${input} font-mono text-start uppercase placeholder:normal-case placeholder:font-sans`} aria-invalid={!!errors.vin || undefined} aria-describedby={errors.vin ? `${uid}-vin-err` : undefined} />
                {errors.vin && <p id={`${uid}-vin-err`} className="text-sm text-destructive">{errors.vin}</p>}
              </div>
            </fieldset>
            {isParts && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-part`} className="text-sm font-medium">{f.partRequest}</label>
                <input id={`${uid}-part`} name="part" maxLength={300} dir="auto" className={input} aria-invalid={!!errors.part || undefined} aria-describedby={errors.part ? `${uid}-part-err` : undefined} />
                {errors.part && <p id={`${uid}-part-err`} className="text-sm text-destructive">{errors.part}</p>}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-message`} className="text-sm font-medium">
                {t.message} <span className="font-normal text-muted-foreground">({t.optional})</span>
              </label>
              <textarea id={`${uid}-message`} name="message" rows={3} maxLength={600} dir="auto" className={`${input} h-auto py-2`} />
            </div>
            <button type="submit" disabled={status === "sending"} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-6 font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60">
              {status === "sending" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {status === "sending" ? t.sending : t.submit}
            </button>
            <p className="text-center text-xs text-muted-foreground">{f.consent}</p>
            {context.intent === "diagnostic" && (
              <Link href={bookingHref} className="text-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
                {t.fullBooking}
              </Link>
            )}
          </form>
        )}
      </div>
    </dialog>
  )
}
