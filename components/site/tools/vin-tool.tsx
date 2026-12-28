"use client"

import { useState } from "react"
import Link from "next/link"
import { decodeVinOffline, normalizeVin } from "@/lib/vin-wmi"

const T = {
  en: {
    label: "VIN (17 characters)",
    placeholder: "e.g. WBA8E9C50JA123456",
    decode: "Decode",
    make: "Maker",
    year: "Model year",
    unknown: "Not identified",
    bad: "A standard VIN has 17 letters and numbers (no I, O or Q). Check the number and try again.",
    note: "Read from the VIN itself. Model, engine, trim and part fitment are not guessed. Our team confirms them when you send a request.",
    parts: "Request parts for this car",
    book: "Book a service",
  },
  ar: {
    label: "رقم الشاصي (17 خانة)",
    placeholder: "مثال: WBA8E9C50JA123456",
    decode: "فك الرقم",
    make: "الشركة المصنعة",
    year: "سنة الموديل",
    unknown: "غير محدد",
    bad: "رقم الشاصي القياسي 17 حرفاً ورقماً (بدون I أو O أو Q). تحقق من الرقم وحاول مرة أخرى.",
    note: "مقروء من رقم الشاصي فقط. لا نخمّن الموديل أو المحرك أو الفئة أو توافق القطع، بل يؤكدها فريقنا عند إرسال طلبك.",
    parts: "اطلب قطع غيار لهذه السيارة",
    book: "احجز موعد صيانة",
  },
} as const

export function VinTool({ lang, partsHref, bookHref }: { lang: "en" | "ar"; partsHref: string; bookHref: string }) {
  const t = T[lang]
  const [value, setValue] = useState("")
  const [result, setResult] = useState<{ vin: string; make: string | null; year: number | null } | null>(null)
  const [error, setError] = useState(false)

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const vin = normalizeVin(value)
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
      setResult(null)
      setError(true)
      return
    }
    setError(false)
    setResult({ vin, ...decodeVinOffline(vin) })
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        <label htmlFor="vin" className="text-sm font-medium">{t.label}</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="vin"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t.placeholder}
            maxLength={24}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error}
            aria-describedby={error ? "vin-error" : undefined}
            className="h-11 flex-1 rounded-lg border border-input bg-background px-3 font-mono uppercase tracking-wider outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button type="submit" className="h-11 rounded-lg bg-primary px-5 font-medium text-primary-foreground hover:opacity-90">{t.decode}</button>
        </div>
        {error && <p id="vin-error" role="alert" className="text-sm text-destructive">{t.bad}</p>}
      </form>

      {result && (
        <section aria-live="polite" className="flex flex-col gap-4 rounded-xl border border-border p-4">
          <p className="font-mono text-sm text-muted-foreground">{result.vin}</p>
          <dl className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">{t.make}</dt>
              <dd className="font-medium">{result.make ?? t.unknown}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">{t.year}</dt>
              <dd className="font-medium">{result.year ?? t.unknown}</dd>
            </div>
          </dl>
          <p className="text-sm leading-relaxed text-muted-foreground">{t.note}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href={partsHref} className="rounded-lg bg-primary px-4 py-2 text-center text-sm font-medium text-primary-foreground hover:opacity-90">{t.parts}</Link>
            <Link href={bookHref} className="rounded-lg border border-border px-4 py-2 text-center text-sm font-medium hover:bg-muted">{t.book}</Link>
          </div>
        </section>
      )}
    </div>
  )
}
