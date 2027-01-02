"use client"

import Link from "next/link"
import { useEffect, useId, useRef, useState } from "react"
import { Camera, CheckCircle2, Loader2, Plus, Trash2, X } from "lucide-react"
import { emitConversion, getAttribution, track } from "@/lib/site-track"
import { TURNSTILE_SITE_KEY, TurnstileWidget, type TurnstileHandle } from "@/components/site/turnstile-widget"
import { cleanYearInput, validatePhone, validateVehicleYear } from "@/lib/website/intake-validate"

const MAX_PHOTOS = 5
const MAX_BYTES = 5 * 1024 * 1024
const MAX_EDGE = 2000
const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif"
const MAX_ITEMS = 10
const QUALITIES = ["any", "genuine", "oe", "aftermarket", "used"] as const

export interface PartsRequestFormProps {
  lang: "en" | "ar"
  brands: { slug: string; name: string; models: string[] }[]
  privacyNote: string
  privacyHref: string
  statusHref: string
  preview?: boolean
}

const MSG = {
  en: {
    heading: "Request a part",
    intro: "Send your VIN, part number or photos of the part. We reply with real availability and price.",
    name: "Full name",
    phone: "Mobile number",
    email: "Email",
    emailHint: "We send status updates here.",
    brand: "Car brand",
    model: "Model",
    year: "Year",
    vin: "VIN / chassis number",
    vinHint: "Found on the registration card (Mulkiya) or the windscreen.",
    partNumber: "Part number",
    quality: "Quality wanted",
    parts: "Parts needed",
    partsHint: "Add each part on its own line, up to 10 parts.",
    part: "Part",
    partDesc: "Part name or description",
    partDescPh: "e.g. Front brake pads",
    qty: "Quantity",
    addPart: "Add another part",
    removePart: "Remove part",
    details: "Notes for our team",
    photos: "Photos of the part",
    photosHint: "Up to 5 photos, JPG, PNG or WebP.",
    addPhotos: "Add photos",
    remove: "Remove photo",
    submit: "Send request",
    sending: "Sending…",
    optional: "optional",
    other: "Other / not sure",
    q: { any: "No preference", genuine: "Genuine", oe: "OE / OES", aftermarket: "Aftermarket", used: "Used" },
    e: {
      required: "Please fill in this field.",
      phone: "Enter a phone number with at least 7 digits.",
      email: "Enter a valid email address.",
      year: "Enter a model year from 2016 onwards.",
      vin: "Use 6 to 20 letters and numbers. A 17-character VIN never has I, O or Q.",
      partNumber: "Use letters, numbers, dots, dashes or slashes only.",
      details: "Add at least one part, a short note, or a photo.",
      qty: "Use a whole number from 1 to 99.",
      items: "Please check the parts list.",
      tooMany: "You can add up to 5 photos.",
      tooLarge: "Each photo must be under 5 MB.",
      badType: "Only JPG, PNG or WebP photos are accepted.",
      summary: "Please correct the highlighted fields.",
      generic: "We could not send your request. Please try again, or call or WhatsApp us.",
      tooFast: "Please take a moment to check your details, then send again.",
      rate: "We already received several requests from this number. We will contact you shortly.",
      captcha: "Please complete the security check above, then send again.",
      captchaDown: "The security check could not load. Please refresh the page, or call or WhatsApp us.",
      captchaOff: "Online part requests are paused while we finish a security update. Please call or WhatsApp us.",
      preview: "Preview mode — requests are not sent.",
      dryRun: "Test only: the details and photos passed validation but nothing was sent, uploaded or saved.",
    },
    doneTitle: "Request received",
    doneBody: "Our parts team will check availability and reply on your mobile.",
    code: "Your tracking code",
    codeHint: "Keep this code. You need it with your mobile number to check the status.",
    track: "Check status",
  },
  ar: {
    heading: "اطلب قطعة غيار",
    intro: "أرسل رقم الشاصي أو رقم القطعة أو صور القطعة، وسنرد بالتوفر والسعر الفعلي.",
    name: "الاسم الكامل",
    phone: "رقم الجوال",
    email: "البريد الإلكتروني",
    emailHint: "نرسل تحديثات حالة الطلب إلى هذا البريد.",
    brand: "ماركة السيارة",
    model: "الموديل",
    year: "السنة",
    vin: "رقم الشاصي (VIN)",
    vinHint: "تجده في الملكية أو على الزجاج الأمامي.",
    partNumber: "رقم القطعة",
    quality: "الجودة المطلوبة",
    parts: "القطع المطلوبة",
    partsHint: "أضف كل قطعة في سطر مستقل، حتى 10 قطع.",
    part: "القطعة",
    partDesc: "اسم القطعة أو وصفها",
    partDescPh: "مثال: فحمات الفرامل الأمامية",
    qty: "الكمية",
    addPart: "أضف قطعة أخرى",
    removePart: "إزالة القطعة",
    details: "ملاحظات لفريقنا",
    photos: "صور القطعة",
    photosHint: "حتى 5 صور بصيغة JPG أو PNG أو WebP.",
    addPhotos: "أضف صوراً",
    remove: "إزالة الصورة",
    submit: "أرسل الطلب",
    sending: "جارٍ الإرسال…",
    optional: "اختياري",
    other: "أخرى / غير متأكد",
    q: { any: "بدون تفضيل", genuine: "أصلي", oe: "OE / OES", aftermarket: "بديل", used: "مستعمل" },
    e: {
      required: "يرجى تعبئة هذا الحقل.",
      phone: "أدخل رقم هاتف لا يقل عن 7 أرقام.",
      email: "أدخل بريداً إلكترونياً صحيحاً.",
      year: "أدخل سنة الطراز من 2016 فما بعد.",
      vin: "استخدم من 6 إلى 20 حرفاً ورقماً. رقم الشاصي المكون من 17 خانة لا يحتوي على I أو O أو Q.",
      partNumber: "استخدم الحروف والأرقام والنقاط والشرطات فقط.",
      details: "أضف قطعة واحدة على الأقل أو ملاحظة قصيرة أو صورة.",
      qty: "استخدم رقماً صحيحاً من 1 إلى 99.",
      items: "يرجى مراجعة قائمة القطع.",
      tooMany: "يمكنك إضافة 5 صور كحد أقصى.",
      tooLarge: "يجب أن يكون حجم كل صورة أقل من 5 ميغابايت.",
      badType: "نقبل الصور بصيغة JPG أو PNG أو WebP فقط.",
      summary: "يرجى تصحيح الحقول المحددة.",
      generic: "تعذّر إرسال طلبك. يرجى المحاولة مرة أخرى أو الاتصال بنا أو مراسلتنا عبر واتساب.",
      tooFast: "يرجى مراجعة بياناتك ثم الإرسال مرة أخرى.",
      rate: "استلمنا عدة طلبات من هذا الرقم، وسنتواصل معك قريباً.",
      captcha: "يرجى إكمال التحقق الأمني أعلاه ثم الإرسال مرة أخرى.",
      captchaDown: "تعذّر تحميل التحقق الأمني. يرجى تحديث الصفحة أو الاتصال بنا أو مراسلتنا عبر واتساب.",
      captchaOff: "طلبات القطع عبر الإنترنت متوقفة مؤقتاً لإكمال تحديث أمني. يرجى الاتصال بنا أو مراسلتنا عبر واتساب.",
      preview: "وضع المعاينة — لا يتم إرسال الطلبات.",
      dryRun: "اختبار فقط: اجتازت البيانات والصور التحقق لكن لم يُرسل أو يُرفع أو يُحفظ شيء.",
    },
    doneTitle: "تم استلام طلبك",
    doneBody: "سيتحقق فريق قطع الغيار من التوفر ويرد عليك على جوالك.",
    code: "رقم المتابعة",
    codeHint: "احتفظ بهذا الرقم، فستحتاجه مع رقم جوالك لمعرفة حالة الطلب.",
    track: "تحقق من الحالة",
  },
} as const

type Field = "name" | "phone" | "email" | "year" | "vin" | "partNumber" | "details" | "photos" | "items"
type Photo = { file: File; url: string }
type Quality = (typeof QUALITIES)[number]
type Item = { key: number; description: string; partNumber: string; quantity: string; quality: Quality }
type ItemError = { partNumber?: string; quantity?: string }

const blankItem = (key: number): Item => ({ key, description: "", partNumber: "", quantity: "1", quality: "any" })

function newSubmissionId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16))
}

/**
 * Re-encodes a photo as JPEG with its longest edge capped, which also turns
 * iPhone HEIC into a format the server accepts and strips EXIF location data.
 */
async function preparePhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85))
    if (!blob) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" })
  } catch {
    return file
  }
}

const VIN_RE = /^[A-Z0-9]{6,20}$/
const PN_RE = /^[A-Z0-9][A-Z0-9 ./-]{1,39}$/

/** The page on this site that led here (e.g. a fault or model guide), path only. */
function sameOriginReferrerPath(): string {
  try {
    const r = new URL(document.referrer)
    return r.origin === window.location.origin ? r.pathname : ""
  } catch {
    return ""
  }
}

export function PartsRequestForm(p: PartsRequestFormProps) {
  const m = MSG[p.lang]
  const uid = useId()
  const id = (f: string) => `${uid}-${f}`
  const startedAt = useRef(Date.now())
  const submissionId = useRef(newSubmissionId())
  const started = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const [brand, setBrand] = useState("")
  const [photos, setPhotos] = useState<Photo[]>([])
  const [items, setItems] = useState<Item[]>(() => [blankItem(1)])
  const nextItemKey = useRef(2)
  const [itemErrors, setItemErrors] = useState<Record<number, ItemError>>({})

  function updateItem(key: number, patch: Partial<Item>) {
    setItems((cur) => cur.map((it) => (it.key === key ? { ...it, ...patch } : it)))
  }
  function addItem() {
    if (items.length >= MAX_ITEMS) return
    const key = nextItemKey.current++
    setItems((cur) => (cur.length >= MAX_ITEMS ? cur : [...cur, blankItem(key)]))
  }
  function removeItem(key: number) {
    setItems((cur) => (cur.length <= 1 ? cur : cur.filter((it) => it.key !== key)))
  }
  const [processing, setProcessing] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle")
  const [trackingCode, setTrackingCode] = useState<string | null>(null)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const turnstile = useRef<TurnstileHandle>(null)

  const photosRef = useRef(photos)
  photosRef.current = photos
  useEffect(() => () => photosRef.current.forEach((x) => URL.revokeObjectURL(x.url)), [])

  const models = p.brands.find((b) => b.slug === brand)?.models ?? []

  function onFirstInput() {
    if (started.current) return
    started.current = true
    track("form_start", { form: "parts", brand: brand || null, service: null })
  }

  async function onPickPhotos(list: FileList | null) {
    if (!list?.length) return
    const room = MAX_PHOTOS - photos.length
    const picked = Array.from(list)
    setErrors((e) => ({ ...e, photos: picked.length > room ? m.e.tooMany : undefined }))
    setProcessing(true)
    const next: Photo[] = []
    for (const f of picked.slice(0, Math.max(0, room))) {
      if (!f.type.startsWith("image/")) {
        setErrors((e) => ({ ...e, photos: m.e.badType }))
        continue
      }
      const prepared = await preparePhoto(f)
      if (prepared.size > MAX_BYTES) {
        setErrors((e) => ({ ...e, photos: m.e.tooLarge }))
        continue
      }
      next.push({ file: prepared, url: URL.createObjectURL(prepared) })
    }
    setPhotos((cur) => [...cur, ...next].slice(0, MAX_PHOTOS))
    setProcessing(false)
    if (fileInput.current) fileInput.current.value = ""
  }

  function removePhoto(i: number) {
    setPhotos((cur) => {
      URL.revokeObjectURL(cur[i].url)
      return cur.filter((_, j) => j !== i)
    })
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (status === "sending" || processing) return
    const fd = new FormData(e.currentTarget)
    const v = (k: string) => String(fd.get(k) ?? "").trim()
    const vin = v("vin").toUpperCase().replace(/[\s-]/g, "")
    const email = v("email")

    const rowErrors: Record<number, ItemError> = {}
    const cleanItems = items
      .map((it) => ({
        key: it.key,
        description: it.description.trim(),
        partNumber: it.partNumber.trim().toUpperCase().replace(/\s+/g, " "),
        quantity: Number(it.quantity),
        quality: it.quality,
      }))
      .filter((it) => it.description || it.partNumber)
    for (const it of cleanItems) {
      const re: ItemError = {}
      if (it.partNumber && !PN_RE.test(it.partNumber)) re.partNumber = m.e.partNumber
      if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > 99) re.quantity = m.e.qty
      if (re.partNumber || re.quantity) rowErrors[it.key] = re
    }
    const pn = cleanItems.find((it) => it.partNumber)?.partNumber ?? ""

    const next: Partial<Record<Field, string>> = {}
    if (v("name").length < 2) next.name = m.e.required
    if (!validatePhone(v("phone"), { required: true }).ok) next.phone = m.e.phone
    if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(email)) next.email = m.e.email
    if (!validateVehicleYear(v("year")).ok) next.year = m.e.year
    if (vin && (!VIN_RE.test(vin) || (vin.length === 17 && /[IOQ]/.test(vin)))) next.vin = m.e.vin
    if (Object.keys(rowErrors).length) next.items = m.e.items
    if (cleanItems.length === 0 && v("details").length < 3 && photos.length === 0) next.details = m.e.details
    setErrors(next)
    setItemErrors(rowErrors)
    setFormError(null)
    setNotice(null)
    if (Object.keys(next).length) {
      setFormError(m.e.summary)
      const firstRow = Object.keys(rowErrors)[0]
      const target = next.items && firstRow ? id(`item-${firstRow}-${rowErrors[Number(firstRow)].partNumber ? "pn" : "qty"}`) : id(Object.keys(next)[0])
      document.getElementById(target)?.focus()
      return
    }
    if (p.preview) {
      setNotice(m.e.preview)
      return
    }

    const body = new FormData()
    body.set("submissionId", submissionId.current)
    body.set("startedAt", String(startedAt.current))
    body.set("website", v("website"))
    body.set("locale", p.lang)
    body.set("name", v("name"))
    body.set("phone", v("phone"))
    body.set("email", email)
    body.set("brand", brand)
    body.set("model", v("model"))
    body.set("year", cleanYearInput(v("year")))
    body.set("vin", vin)
    body.set("partNumber", pn)
    body.set("quality", cleanItems[0]?.quality ?? "any")
    body.set("items", JSON.stringify(cleanItems.map(({ key: _key, ...rest }) => rest)))
    body.set("details", v("details"))
    body.set("submitPath", window.location.pathname)
    body.set("fromPath", sameOriginReferrerPath())
    body.set("attribution", JSON.stringify(getAttribution()))
    if (captchaToken) body.set("cf-turnstile-response", captchaToken)
    photos.forEach((x) => body.append("photos", x.file, x.file.name))

    setStatus("sending")
    try {
      const res = await fetch("/api/public/parts-request", { method: "POST", body })
      const json = (await res.json().catch(() => ({}))) as {
        outcome?: string
        id?: string | null
        trackingCode?: string | null
        fields?: Record<string, string>
      }
      if (json.outcome === "dry_run") {
        setStatus("idle")
        setNotice(m.e.dryRun)
        return
      }
      if ((json.outcome === "received" || json.outcome === "duplicate") && json.id) {
        setTrackingCode(json.trackingCode ?? null)
        setStatus("done")
        emitConversion(json.id, { form: "parts", formContext: "parts", brand: brand || null, service: null, token: null, outcome: "lead" })
        return
      }
      setStatus("idle")
      // Tokens are single-use: every failed attempt needs a fresh check.
      turnstile.current?.reset()
      if (json.fields?.form === "captcha") return setFormError(m.e.captcha)
      if (json.fields?.form === "captcha_unreachable") return setFormError(m.e.captchaDown)
      if (json.fields?.form === "captcha_unconfigured") return setFormError(m.e.captchaOff)
      if (res.status === 413) {
        setErrors({ photos: m.e.tooLarge })
        setFormError(m.e.summary)
      } else if (json.outcome === "invalid" && json.fields) {
        if (json.fields.form === "too_fast") return setFormError(m.e.tooFast)
        const f: Partial<Record<Field, string>> = {}
        if (json.fields.name) f.name = m.e.required
        if (json.fields.phone) f.phone = m.e.phone
        if (json.fields.email) f.email = m.e.email
        if (json.fields.year) f.year = m.e.year
        if (json.fields.vin) f.vin = m.e.vin
        if (json.fields.partNumber || json.fields.items) f.items = m.e.items
        if (json.fields.details || json.fields.brand) f.details = m.e.details
        if (json.fields.photos) f.photos = json.fields.photos === "too_many" ? m.e.tooMany : json.fields.photos === "bad_type" ? m.e.badType : m.e.tooLarge
        setErrors(f)
        setFormError(m.e.summary)
      } else if (json.outcome === "rate_limited") setFormError(m.e.rate)
      else setFormError(m.e.generic)
    } catch {
      setStatus("idle")
      setFormError(m.e.generic)
    }
  }

  if (status === "done") {
    return (
      <div role="status" className="rounded-2xl border border-border bg-card p-6 md:p-8">
        <CheckCircle2 className="h-8 w-8 text-primary" aria-hidden="true" />
        <h2 className="mt-4 text-xl font-semibold">{m.doneTitle}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{m.doneBody}</p>
        {trackingCode && (
          <div className="mt-6 flex flex-col gap-2 rounded-xl border border-border bg-background p-4">
            <p className="text-sm text-muted-foreground">{m.code}</p>
            <p dir="ltr" className="text-start font-mono text-2xl font-bold tracking-wider">
              {trackingCode}
            </p>
            <p className="text-sm leading-relaxed text-muted-foreground">{m.codeHint}</p>
            <Link
              href={`${p.statusHref}?code=${encodeURIComponent(trackingCode)}`}
              className="mt-2 inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              {m.track}
            </Link>
          </div>
        )}
      </div>
    )
  }

  const input =
    "h-12 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive"
  const label = "text-sm font-medium"
  const opt = <span className="font-normal text-muted-foreground">({m.optional})</span>
  const err = (f: Field) =>
    errors[f] ? (
      <p id={id(`${f}-err`)} className="text-sm text-destructive">
        {errors[f]}
      </p>
    ) : null
  const aria = (f: Field, hint?: boolean) => ({
    "aria-invalid": errors[f] ? true : undefined,
    "aria-describedby": [errors[f] && id(`${f}-err`), hint && id(`${f}-hint`)].filter(Boolean).join(" ") || undefined,
  })

  return (
    <form onSubmit={onSubmit} onInput={onFirstInput} noValidate className="rounded-2xl border border-border bg-card p-5 md:p-8" aria-labelledby={id("h")}>
      <h2 id={id("h")} className="text-xl font-semibold md:text-2xl">
        {m.heading}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{m.intro}</p>

      {formError && (
        <p role="alert" className="mt-4 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">
          {notice}
        </p>
      )}

      <div aria-hidden="true" className="absolute -start-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id("name")} className={label}>{m.name}</label>
          <input id={id("name")} name="name" autoComplete="name" maxLength={80} className={input} {...aria("name")} />
          {err("name")}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id("phone")} className={label}>{m.phone}</label>
          <input id={id("phone")} name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="+971 5X XXX XXXX" className={`${input} text-start`} {...aria("phone")} />
          {err("phone")}
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor={id("email")} className={label}>{m.email} {opt}</label>
          <input id={id("email")} name="email" type="email" inputMode="email" autoComplete="email" dir="ltr" maxLength={160} className={`${input} text-start`} {...aria("email", true)} />
          <p id={id("email-hint")} className="text-sm text-muted-foreground">{m.emailHint}</p>
          {err("email")}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={id("brand")} className={label}>{m.brand}</label>
          <select id={id("brand")} value={brand} onChange={(e) => setBrand(e.target.value)} className={input}>
            <option value="">{m.other}</option>
            {p.brands.map((b) => (
              <option key={b.slug} value={b.slug}>{b.name}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id("model")} className={label}>{m.model} {opt}</label>
          <input id={id("model")} name="model" list={id("models")} maxLength={60} dir="auto" className={input} />
          <datalist id={id("models")}>
            {models.map((x) => <option key={x} value={x} />)}
          </datalist>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id("year")} className={label}>{m.year} {opt}</label>
          <input id={id("year")} name="year" inputMode="numeric" maxLength={4} dir="ltr" placeholder="2019" className={`${input} text-start`} {...aria("year")} />
          {err("year")}
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor={id("vin")} className={label}>{m.vin} {opt}</label>
          <input id={id("vin")} name="vin" maxLength={24} dir="ltr" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="WDD2050461A123456" className={`${input} text-start font-mono uppercase`} {...aria("vin", true)} />
          <p id={id("vin-hint")} className="text-sm text-muted-foreground">{m.vinHint}</p>
          {err("vin")}
        </div>
        <fieldset className="flex flex-col gap-3 sm:col-span-2" aria-describedby={[id("items-hint"), errors.items && id("items-err")].filter(Boolean).join(" ")}>
          <legend className={label}>{m.parts}</legend>
          <p id={id("items-hint")} className="text-sm text-muted-foreground">{m.partsHint}</p>
          <ol className="flex flex-col gap-3">
            {items.map((it, index) => {
              const re = itemErrors[it.key] ?? {}
              const base = `item-${it.key}`
              return (
                <li key={it.key} className="flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      {m.part} {index + 1}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItem(it.key)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        <span>
                          {m.removePart}
                          <span className="sr-only"> {index + 1}</span>
                        </span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={id(`${base}-desc`)} className={label}>{m.partDesc}</label>
                    <input id={id(`${base}-desc`)} value={it.description} onChange={(e) => updateItem(it.key, { description: e.target.value })} maxLength={200} dir="auto" placeholder={m.partDescPh} className={input} />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={id(`${base}-pn`)} className={label}>{m.partNumber} {opt}</label>
                      <input
                        id={id(`${base}-pn`)}
                        value={it.partNumber}
                        onChange={(e) => updateItem(it.key, { partNumber: e.target.value })}
                        maxLength={40}
                        dir="ltr"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck={false}
                        className={`${input} text-start font-mono uppercase`}
                        aria-invalid={re.partNumber ? true : undefined}
                        aria-describedby={re.partNumber ? id(`${base}-pn-err`) : undefined}
                      />
                      {re.partNumber && <p id={id(`${base}-pn-err`)} className="text-sm text-destructive">{re.partNumber}</p>}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={id(`${base}-qty`)} className={label}>{m.qty}</label>
                      <input
                        id={id(`${base}-qty`)}
                        value={it.quantity}
                        onChange={(e) => updateItem(it.key, { quantity: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                        inputMode="numeric"
                        dir="ltr"
                        className={`${input} text-start`}
                        aria-invalid={re.quantity ? true : undefined}
                        aria-describedby={re.quantity ? id(`${base}-qty-err`) : undefined}
                      />
                      {re.quantity && <p id={id(`${base}-qty-err`)} className="text-sm text-destructive">{re.quantity}</p>}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={id(`${base}-q`)} className={label}>{m.quality}</label>
                      <select id={id(`${base}-q`)} value={it.quality} onChange={(e) => updateItem(it.key, { quality: e.target.value as Quality })} className={input}>
                        {QUALITIES.map((q) => (
                          <option key={q} value={q}>{m.q[q]}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
          {items.length < MAX_ITEMS && (
            <button
              type="button"
              onClick={addItem}
              className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-lg border border-border px-4 text-sm font-medium hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" aria-hidden="true" />
              {m.addPart}
            </button>
          )}
          {err("items")}
        </fieldset>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor={id("details")} className={label}>{m.details} {opt}</label>
          <textarea id={id("details")} name="details" rows={3} maxLength={1000} dir="auto" className={`${input} h-auto py-2`} {...aria("details")} />
          {err("details")}
        </div>

        <fieldset className="flex flex-col gap-2 sm:col-span-2" aria-describedby={[id("photos-hint"), errors.photos && id("photos-err")].filter(Boolean).join(" ")}>
          <legend className={label}>
            {m.photos} {opt}
          </legend>
          <p id={id("photos-hint")} className="text-sm text-muted-foreground">{m.photosHint}</p>
          {photos.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {photos.map((x, i) => (
                <li key={x.url} className="relative aspect-square overflow-hidden rounded-lg border border-border bg-background">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local object URL preview */}
                  <img src={x.url} alt={`${m.photos} ${i + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label={`${m.remove} ${i + 1}`}
                    className="absolute end-1 top-1 inline-flex h-8 w-8 items-center justify-center rounded-full bg-background/90 text-foreground"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {photos.length < MAX_PHOTOS && (
            <label
              htmlFor={id("photos")}
              className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-input px-4 py-3 text-sm font-medium focus-within:ring-2 focus-within:ring-ring hover:bg-secondary"
            >
              {processing ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Camera className="h-5 w-5" aria-hidden="true" />}
              {m.addPhotos} ({photos.length}/{MAX_PHOTOS})
              <input
                ref={fileInput}
                id={id("photos")}
                type="file"
                accept={ACCEPT}
                multiple
                className="sr-only"
                onChange={(e) => onPickPhotos(e.target.files)}
              />
            </label>
          )}
          {err("photos")}
        </fieldset>
      </div>

      <TurnstileWidget
        ref={turnstile}
        action="parts_request"
        lang={p.lang}
        onToken={setCaptchaToken}
        onError={() => setFormError(m.e.captchaDown)}
      />

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        {p.privacyNote}{" "}
        <Link href={p.privacyHref} className="underline underline-offset-4 hover:text-foreground">
          {p.lang === "ar" ? "سياسة الخصوصية" : "Privacy policy"}
        </Link>
      </p>

      <button
        type="submit"
        disabled={status === "sending" || processing || (!!TURNSTILE_SITE_KEY && !captchaToken && !p.preview)}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60 sm:w-auto"
      >
        {status === "sending" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {status === "sending" ? m.sending : m.submit}
      </button>
    </form>
  )
}
