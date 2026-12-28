"use client"

import { useState } from "react"
import { UNITS, convert, type Quantity } from "@/lib/tools/units"

const Q: Record<Quantity, { en: string; ar: string }> = {
  torque: { en: "Torque", ar: "العزم" },
  pressure: { en: "Pressure (tyres, boost)", ar: "الضغط (الإطارات، التيربو)" },
  power: { en: "Power", ar: "القدرة" },
  volume: { en: "Volume (oil, fuel)", ar: "الحجم (الزيت، الوقود)" },
  temperature: { en: "Temperature", ar: "الحرارة" },
  speed: { en: "Speed", ar: "السرعة" },
  economy: { en: "Fuel economy", ar: "استهلاك الوقود" },
}

const T = {
  en: { quantity: "What to convert", value: "Value", from: "From", to: "To", result: "Result", invalid: "Enter a valid number." },
  ar: { quantity: "ما الذي تريد تحويله", value: "القيمة", from: "من", to: "إلى", result: "النتيجة", invalid: "أدخل رقماً صحيحاً." },
} as const

const field = "h-11 rounded-lg border border-input bg-background px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"

export function UnitConverter({ lang }: { lang: "en" | "ar" }) {
  const t = T[lang]
  const [q, setQ] = useState<Quantity>("torque")
  const [value, setValue] = useState("100")
  const [from, setFrom] = useState(UNITS.torque[0].id)
  const [to, setTo] = useState(UNITS.torque[1].id)

  function pickQuantity(next: Quantity) {
    setQ(next)
    setFrom(UNITS[next][0].id)
    setTo(UNITS[next][1].id)
  }

  const n = value.trim() === "" ? Number.NaN : Number(value.replace(",", "."))
  const out = convert(q, n, from, to)
  const toLabel = UNITS[q].find((u) => u.id === to)?.label ?? ""
  const formatted = out == null ? null : new Intl.NumberFormat(lang === "ar" ? "ar-AE" : "en-AE", { maximumFractionDigits: 3 }).format(out)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="uq" className="text-sm font-medium">{t.quantity}</label>
        <select id="uq" value={q} onChange={(e) => pickQuantity(e.target.value as Quantity)} className={field}>
          {(Object.keys(Q) as Quantity[]).map((k) => <option key={k} value={k}>{Q[k][lang]}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <label htmlFor="uv" className="text-sm font-medium">{t.value}</label>
          <input id="uv" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className={field} />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="uf" className="text-sm font-medium">{t.from}</label>
          <select id="uf" value={from} onChange={(e) => setFrom(e.target.value)} className={field}>
            {UNITS[q].map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="ut" className="text-sm font-medium">{t.to}</label>
          <select id="ut" value={to} onChange={(e) => setTo(e.target.value)} className={field}>
            {UNITS[q].map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
          </select>
        </div>
      </div>
      <output aria-live="polite" className="flex flex-col gap-1 rounded-xl border border-border p-4">
        <span className="text-sm text-muted-foreground">{t.result}</span>
        <span className="text-2xl font-semibold tabular-nums">{formatted == null ? t.invalid : `${formatted} ${toLabel}`}</span>
      </output>
    </div>
  )
}
