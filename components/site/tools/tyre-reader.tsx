"use client"

import { useState } from "react"
import Link from "next/link"
import { readTyreSize } from "@/lib/tools/tyre"

const T = {
  en: {
    label: "Tyre size from the sidewall",
    bad: "We couldn't read that. Use the format on the tyre, for example 225/45 R17 94W.",
    width: "Width", aspect: "Sidewall height", rim: "Wheel size", diameter: "Overall diameter (approx.)",
    load: "Load index", speed: "Speed rating", type: "Construction",
    radial: "Radial", diagonal: "Diagonal (bias-ply)",
    loadUnknown: "not in our table", none: "not shown",
    xl: "Reinforced (XL): higher load at higher pressure.",
    rf: "Run-flat marking found. Replace only with run-flat tyres unless the car is approved otherwise.",
    over240: "Over 240 km/h",
    note: "Read from the standard tyre code. Always check the size and pressures on your car's door sticker or manual.",
    book: "Ask us about tyres for your car",
  },
  ar: {
    label: "مقاس الإطار من جانبه",
    bad: "لم نتمكن من قراءة الرمز. استخدم الصيغة المكتوبة على الإطار، مثل 225/45 R17 94W.",
    width: "العرض", aspect: "ارتفاع الجانب", rim: "مقاس الجنط", diameter: "القطر الكلي (تقريبي)",
    load: "مؤشر الحمولة", speed: "تصنيف السرعة", type: "نوع البناء",
    radial: "شعاعي (راديال)", diagonal: "قطري",
    loadUnknown: "غير موجود في جدولنا", none: "غير مذكور",
    xl: "معزز (XL): يتحمل حمولة أعلى عند ضغط أعلى.",
    rf: "يوجد رمز إطار مقاوم للثقب. استبدله بإطار مماثل فقط ما لم تكن السيارة معتمدة لغير ذلك.",
    over240: "أكثر من 240 كم/س",
    note: "مقروء من رمز الإطار القياسي. تحقق دائماً من المقاس والضغط على ملصق باب السيارة أو الدليل.",
    book: "اسألنا عن الإطارات المناسبة لسيارتك",
  },
} as const

export function TyreReader({ lang, contactHref }: { lang: "en" | "ar"; contactHref: string }) {
  const t = T[lang]
  const [value, setValue] = useState("225/45 R17 94W")
  const r = value.trim() ? readTyreSize(value) : null

  const rows: [string, string][] = r
    ? [
        [t.width, `${r.widthMm} mm`],
        [t.aspect, `${r.aspectPct}% · ${r.sidewallMm} mm`],
        [t.type, r.construction === "radial" ? t.radial : t.diagonal],
        [t.rim, `${r.rimIn}″`],
        [t.diameter, `${r.diameterMm} mm`],
        [t.load, r.loadIndex == null ? t.none : r.loadKg == null ? `${r.loadIndex} (${t.loadUnknown})` : `${r.loadIndex} · ${r.loadKg} kg`],
        [t.speed, r.speedSymbol == null ? t.none : r.speedOver240 ? `${r.speedSymbol} · ${t.over240}` : `${r.speedSymbol} · ${r.speedKmh} km/h`],
      ]
    : []

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="tyre" className="text-sm font-medium">{t.label}</label>
        <input
          id="tyre"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={Boolean(value.trim()) && !r}
          aria-describedby="tyre-out"
          className="h-11 rounded-lg border border-input bg-background px-3 font-mono uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <section id="tyre-out" aria-live="polite" className="flex flex-col gap-4 rounded-xl border border-border p-4">
        {!r ? (
          <p className="text-sm text-muted-foreground">{t.bad}</p>
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k} className="flex flex-col gap-1">
                  <dt className="text-sm text-muted-foreground">{k}</dt>
                  <dd className="font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {r.reinforced && <p className="text-sm">{t.xl}</p>}
            {r.runFlat && <p className="text-sm">{t.rf}</p>}
          </>
        )}
        <p className="text-sm leading-relaxed text-muted-foreground">{t.note}</p>
        <Link href={contactHref} className="self-start rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted">{t.book}</Link>
      </section>
    </div>
  )
}
