"use client"

import { useState, useTransition } from "react"
import { inputCls } from "@/components/parts-network/market-forms"
import { COUNTRIES, CURRENCIES, LANGUAGES, type CurrencyCode, type LanguageCode } from "@/lib/regions/catalog"
import { MARKET_SERVICES, type CountrySettings, type CountryStatus, type RegionConfig } from "@/lib/regions/config"

type Save = (raw: unknown) => Promise<{ ok: boolean; message?: string; error?: string }>

const STATUS_LABEL: Record<CountryStatus, string> = {
  off: "Off",
  enquiry: "Enquiries only",
  operational: "Operational",
}

const SERVICE_LABEL = { parts: "Parts", service: "Service", warranty: "Warranty" } as const

export function RegionConfigForm({ config, version, disabled = false, save }: { config: RegionConfig; version: number; disabled?: boolean; save: Save }) {
  const [countries, setCountries] = useState(config.countries)
  const [currencies, setCurrencies] = useState<CurrencyCode[]>(config.currencies)
  const [languages, setLanguages] = useState<LanguageCode[]>(config.languages)
  const [fx, setFx] = useState<Record<string, string>>(
    Object.fromEntries(CURRENCIES.map((c) => [c.code, config.fxRates[c.code]?.toString() ?? ""])),
  )
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  const setCountry = (code: string, patch: Partial<CountrySettings>) =>
    setCountries((prev) => ({ ...prev, [code]: { ...prev[code], ...patch } }))
  const toggle = <T,>(list: T[], value: T, on: boolean) => (on ? Array.from(new Set([...list, value])) : list.filter((v) => v !== value))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setMsg(null)
    const fxRates = Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, v.trim() ? Number(v) : null]))
    start(async () => {
      const r = await save({ countries, currencies, languages, fxRates, version })
      setMsg(r.ok ? { ok: true, text: r.message ?? "Saved." } : { ok: false, text: r.error ?? "Could not save." })
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Countries</h2>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          Only mark a country <strong>Operational</strong> when SWURX can actually deliver or service there. <strong>Enquiries only</strong> lets visitors ask, with no delivery promise.
        </p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Country</th>
                <th className="p-2 font-medium">Status</th>
                <th className="p-2 font-medium">Shows prices in</th>
                <th className="p-2 font-medium">Services</th>
                <th className="p-2 font-medium">Delivery days</th>
                <th className="p-2 font-medium">Delivery fee (AED)</th>
                <th className="p-2 font-medium">Std. VAT (ref.)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {COUNTRIES.map((info) => {
                const c = countries[info.code]
                const off = c.status === "off"
                return (
                  <tr key={info.code}>
                    <td className="p-2">
                      <div className="font-medium">{info.name.en}</div>
                      <div className="text-xs text-muted-foreground">{info.vehicleSpec} spec · {info.driveSide === "right" ? "right-hand drive" : "left-hand drive"}</div>
                    </td>
                    <td className="p-2">
                      <select aria-label={`${info.name.en} status`} value={c.status} onChange={(e) => setCountry(info.code, { status: e.target.value as CountryStatus })} className={inputCls}>
                        {(Object.keys(STATUS_LABEL) as CountryStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                      </select>
                    </td>
                    <td className="p-2">
                      <select aria-label={`${info.name.en} currency`} value={c.currency} disabled={off} onChange={(e) => setCountry(info.code, { currency: e.target.value as CurrencyCode })} className={inputCls}>
                        {CURRENCIES.map((cur) => <option key={cur.code} value={cur.code}>{cur.code}</option>)}
                      </select>
                    </td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-2">
                        {MARKET_SERVICES.map((s) => (
                          <label key={s} className="flex items-center gap-1 text-xs">
                            <input type="checkbox" disabled={off} checked={c.services[s]} onChange={(e) => setCountry(info.code, { services: { ...c.services, [s]: e.target.checked } })} />
                            {SERVICE_LABEL[s]}
                          </label>
                        ))}
                      </div>
                    </td>
                    <td className="p-2">
                      <input aria-label={`${info.name.en} delivery days`} type="number" min={0} max={90} disabled={off} value={c.deliveryDays ?? ""} placeholder="Not set" onChange={(e) => setCountry(info.code, { deliveryDays: e.target.value ? Number(e.target.value) : null })} className={inputCls} />
                    </td>
                    <td className="p-2">
                      <input aria-label={`${info.name.en} delivery fee`} type="number" min={0} disabled={off} value={c.deliveryFeeAed ?? ""} placeholder="Quoted" onChange={(e) => setCountry(info.code, { deliveryFeeAed: e.target.value ? Number(e.target.value) : null })} className={inputCls} />
                    </td>
                    <td className="p-2 text-muted-foreground">{info.standardVatPct == null ? "Varies by state" : `${info.standardVatPct}%`}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">VAT figures are published standard rates for reference only. They are not applied to invoices. Confirm with a tax adviser before opening a country.</p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Currencies and exchange rates</h2>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          All prices are stored in AED. Other currencies are shown as approximate conversions using the rate you enter here. No live rate feed is connected.
        </p>
        <div className="grid gap-2 md:grid-cols-3">
          {CURRENCIES.map((cur) => {
            const base = cur.code === "AED"
            return (
              <div key={cur.code} className="flex items-center gap-2 rounded-md border border-border p-2 text-sm">
                <label className="flex min-w-24 items-center gap-2">
                  <input type="checkbox" disabled={base} checked={base || currencies.includes(cur.code)} onChange={(e) => setCurrencies((l) => toggle(l, cur.code, e.target.checked))} />
                  {cur.code}
                </label>
                {base ? (
                  <span className="text-xs text-muted-foreground">Base currency</span>
                ) : (
                  <input aria-label={`AED per 1 ${cur.code}`} type="number" step="0.0001" min={0} value={fx[cur.code]} placeholder="AED per 1" onChange={(e) => setFx((f) => ({ ...f, [cur.code]: e.target.value }))} className={inputCls} />
                )}
              </div>
            )
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Website languages</h2>
        <div className="flex flex-wrap gap-3">
          {LANGUAGES.map((l) => (
            <label key={l.code} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
              <input type="checkbox" disabled={!l.translated} checked={languages.includes(l.code)} onChange={(e) => setLanguages((list) => toggle(list, l.code, e.target.checked))} />
              {l.name}
              {!l.translated && <span className="text-xs text-muted-foreground">Translation needed</span>}
            </label>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || disabled} className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {pending ? "Saving…" : "Save countries"}
        </button>
        {msg && <p role="status" className={msg.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>{msg.text}</p>}
      </div>
    </form>
  )
}
