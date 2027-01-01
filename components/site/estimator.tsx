"use client"

import Link from "next/link"
import { useId, useMemo, useState } from "react"
import { ArrowRight, Calculator, FileQuestion } from "lucide-react"
import { EnquiryForm, type EnquiryFormProps } from "@/components/site/enquiry-form"
import { formatRange, pricedEngines, resolvePrice } from "@/lib/website/pricing"
import type { PriceRule, PriceTargetKind } from "@/lib/website/types"

export type EstimatorTarget = { key: string; kind: PriceTargetKind; slug: string; name: string }
type Rule = Omit<PriceRule, "note">
type BrandOpt = { slug: string; name: string; models: string[]; serviceSlugs: string[] }

const MIN_YEAR = 2016

const T = {
  en: {
    target: "Service or package",
    brand: "Make",
    model: "Model",
    year: "Year",
    engine: "Engine",
    choose: "Choose…",
    notSure: "Not sure",
    fill: "Choose the service, make, model and year to see a price.",
    estimate: "Estimated price",
    book: "Book this service",
    noPrice: "Inspection or quote required",
    noPriceBody: "We don't have an approved price for this exact car yet. Send the details and our team will reply with a written quote.",
  },
  ar: {
    target: "الخدمة أو الباقة",
    brand: "الماركة",
    model: "الموديل",
    year: "السنة",
    engine: "المحرك",
    choose: "اختر…",
    notSure: "غير متأكد",
    fill: "اختر الخدمة والماركة والموديل والسنة لعرض السعر.",
    estimate: "السعر التقديري",
    book: "احجز هذه الخدمة",
    noPrice: "يلزم فحص أو عرض سعر",
    noPriceBody: "لا يوجد لدينا سعر معتمد لهذه السيارة بالتحديد بعد. أرسل التفاصيل وسيرد فريقنا بعرض سعر مكتوب.",
  },
}

export function Estimator(p: {
  lang: "en" | "ar"
  preview: boolean
  targets: EstimatorTarget[]
  rules: Rule[]
  brands: BrandOpt[]
  initialTarget: string
  disclaimer: string
  bookHref: string
  form: Omit<EnquiryFormProps, "formId"> | null
}) {
  const t = T[p.lang]
  const uid = useId()
  const [targetKey, setTargetKey] = useState(p.initialTarget)
  const [brand, setBrand] = useState("")
  const [model, setModel] = useState("")
  const [year, setYear] = useState("")
  const [engine, setEngine] = useState("")

  const target = p.targets.find((x) => x.key === targetKey)
  const brandOpt = p.brands.find((b) => b.slug === brand)
  const years = useMemo(() => {
    const now = new Date().getFullYear() + 1
    return Array.from({ length: now - MIN_YEAR + 1 }, (_, i) => String(now - i))
  }, [])
  const rules = p.rules as PriceRule[]
  const engines = brand && model ? pricedEngines(rules, brand, model) : []
  const ready = Boolean(target && brand && model && year)
  const price =
    ready && target
      ? resolvePrice(rules, { targetKind: target.kind, targetSlug: target.slug, brandSlug: brand, model, year: Number(year), engine })
      : null

  const select = "h-12 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  const label = "text-sm font-medium"
  const id = (f: string) => `${uid}-${f}`

  const serviceForForm = target?.kind === "service" && (!brandOpt || brandOpt.serviceSlugs.includes(target.slug)) ? target.slug : null
  const details = [target && `${target.name}`, engine && `Engine: ${engine}`].filter(Boolean).join(" · ")

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby={id("h")} className="rounded-2xl border border-border bg-card p-5 md:p-6">
        <h2 id={id("h")} className="sr-only">
          {t.estimate}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor={id("target")} className={label}>{t.target}</label>
            <select id={id("target")} className={select} value={targetKey} onChange={(e) => setTargetKey(e.target.value)}>
              <option value="">{t.choose}</option>
              {p.targets.map((x) => (
                <option key={x.key} value={x.key}>{x.name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id("brand")} className={label}>{t.brand}</label>
            <select
              id={id("brand")}
              className={select}
              value={brand}
              onChange={(e) => {
                setBrand(e.target.value)
                setModel("")
                setEngine("")
              }}
            >
              <option value="">{t.choose}</option>
              {p.brands.map((b) => (
                <option key={b.slug} value={b.slug}>{b.name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id("model")} className={label}>{t.model}</label>
            <select
              id={id("model")}
              className={select}
              value={model}
              disabled={!brandOpt}
              onChange={(e) => {
                setModel(e.target.value)
                setEngine("")
              }}
            >
              <option value="">{t.choose}</option>
              {(brandOpt?.models ?? []).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id("year")} className={label}>{t.year}</label>
            <select id={id("year")} className={select} value={year} onChange={(e) => setYear(e.target.value)} dir="ltr">
              <option value="">{t.choose}</option>
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
          {engines.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={id("engine")} className={label}>{t.engine}</label>
              <select id={id("engine")} className={select} value={engine} onChange={(e) => setEngine(e.target.value)} dir="ltr">
                <option value="">{t.notSure}</option>
                {engines.map((en) => (
                  <option key={en} value={en}>{en}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      <div aria-live="polite">
        {!ready ? (
          <p className="flex items-center gap-3 rounded-2xl border border-dashed border-border p-5 text-sm leading-relaxed text-muted-foreground">
            <Calculator className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            {t.fill}
          </p>
        ) : price ? (
          <div className="flex flex-col gap-4 rounded-2xl border border-primary/40 bg-primary/5 p-5 md:p-6">
            <div>
              <p className="text-sm font-medium text-muted-foreground">{t.estimate}</p>
              <p className="mt-1 text-3xl font-bold text-primary md:text-4xl">{formatRange(price, p.lang)}</p>
            </div>
            {p.disclaimer && <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{p.disclaimer}</p>}
            <Link
              href={`${p.bookHref}?${target!.kind}=${encodeURIComponent(target!.slug)}`}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:opacity-90 sm:self-start"
            >
              {t.book} <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 md:p-6">
            <div className="flex gap-3">
              <FileQuestion className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
              <div>
                <p className="font-semibold">{t.noPrice}</p>
                <p className="mt-1 text-pretty text-sm leading-relaxed text-muted-foreground">{t.noPriceBody}</p>
              </div>
            </div>
            {p.form && (
              <EnquiryForm
                key={`${targetKey}|${brand}|${model}|${year}|${engine}`}
                {...p.form}
                formId={serviceForForm ? `service-${serviceForForm}` : "enquiry"}
                defaultBrand={brand}
                defaultService={serviceForForm}
                defaultModel={model}
                defaultYear={year}
                defaultDetails={details}
                preview={p.preview}
                trackingContext="estimate"
              />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
