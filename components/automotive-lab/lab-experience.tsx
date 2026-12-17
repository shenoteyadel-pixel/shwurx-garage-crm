"use client"

import dynamic from "next/dynamic"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, Maximize2, MessageCircle, Minimize2, Package, Pause, Play, RotateCcw, Stethoscope, TriangleAlert } from "lucide-react"
import type { LabLang, LabLeadContext, LabLeadIntent, LabModule, SimState, Telemetry } from "@/lib/automotive-lab/types"
import { labStrings, type LabStrings } from "@/lib/automotive-lab/ui-strings"
import { DIFFICULTY_LABEL, LAB_CATEGORIES } from "@/lib/automotive-lab/registry"
import { track } from "@/lib/site-track"
import { LabLeadDialog } from "./lab-lead-dialog"
import { EntryDetails } from "./entry-details"

const LabViewer = dynamic(() => import("./lab-viewer"), { ssr: false })

const STROKE_LABEL: Record<string, { en: string; ar: string }> = {
  intake: { en: "Intake", ar: "السحب" },
  compression: { en: "Compression", ar: "الضغط" },
  power: { en: "Power", ar: "القدرة" },
  exhaust: { en: "Exhaust", ar: "العادم" },
}

function waLink(raw: string | null, text: string) {
  if (!raw) return null
  let d = raw.replace(/\D/g, "")
  if (d.startsWith("00")) d = d.slice(2)
  if (d.startsWith("0")) d = `971${d.slice(1)}`
  return d.length >= 8 ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={
        "h-9 rounded-md border px-3 text-sm font-medium transition " +
        (on ? "border-primary bg-primary/15 text-foreground" : "border-border bg-background text-muted-foreground hover:text-foreground")
      }
    >
      {label}
    </button>
  )
}

function Readouts({ module, data, lang, t }: { module: LabModule; data: Telemetry; lang: LabLang; t: LabStrings }) {
  const rows: { k: string; v: string; warn?: boolean }[] = []
  if (module.id === "four-stroke-engine") {
    const s = typeof data.stroke === "string" ? STROKE_LABEL[data.stroke]?.[lang] : "—"
    rows.push({ k: t.cycle, v: `${data.cycle ?? 0}°` }, { k: t.stroke, v: s ?? "—" }, { k: t.firing, v: data.firing ? `#${data.firing}` : "—" })
  } else if (module.id === "turbocharger") {
    rows.push(
      { k: t.boost, v: `${Number(data.boost ?? 0).toFixed(2)} bar`, warn: !!data.overboost },
      { k: t.shaft, v: `~${data.shaftK ?? 0}k rpm` },
      { k: t.wastegate, v: data.wastegate ? t.open_ : t.closed },
    )
  } else if (module.readouts) {
    for (const r of module.readouts) {
      const raw = data[r.key]
      let v = "—"
      if (r.kind === "bool") v = raw ? (r.on?.[lang] ?? t.on) : (r.off?.[lang] ?? t.off)
      else if (r.kind === "text") v = raw === null || raw === undefined || raw === "" ? "—" : `${r.prefix ?? ""}${raw}`
      else if (raw !== null && raw !== undefined) v = `${Number(raw).toFixed(r.digits ?? 0)}${r.unit ? ` ${r.unit}` : ""}`
      rows.push({ k: r.label[lang], v, warn: r.warn ? !!data[r.warn] : false })
    }
  } else if (module.id === "cooling-system") {
    rows.push(
      { k: t.coolantTemp, v: `${data.temp ?? 0} °C`, warn: !!data.overheating },
      { k: t.thermostat, v: `${data.thermostat ?? 0}%` },
      { k: t.pumpFlow, v: `${data.pump ?? 0}%` },
      { k: t.fan, v: data.fan ? t.on : t.off },
      { k: t.coolantLevel, v: `${data.level ?? 100}%`, warn: Number(data.level ?? 100) < 50 },
    )
  }
  return (
    <div className="pointer-events-none absolute start-3 top-3 flex flex-col gap-1 rounded-lg border border-border bg-background/85 p-2.5 font-mono text-xs backdrop-blur" aria-live="off">
      {rows.map((r) => (
        <div key={r.k} className="flex min-w-44 justify-between gap-4">
          <span className="text-muted-foreground">{r.k}</span>
          <span className={r.warn ? "font-semibold text-destructive" : "text-foreground"} dir="ltr">
            {r.v}
          </span>
        </div>
      ))}
      <span className="mt-1 max-w-52 font-sans text-[10px] leading-snug text-muted-foreground">{t.illustrative}</span>
    </div>
  )
}

export function LabExperience({
  module,
  lang,
  homeHref,
  bookingHref,
  whatsapp,
}: {
  module: LabModule
  lang: LabLang
  homeHref: string
  bookingHref: string
  whatsapp: string | null
}) {
  const t = labStrings(lang)
  const cfg = module.sim!
  const components = module.components ?? []
  const faults = module.faults ?? []
  const names = useMemo(() => Object.fromEntries(components.map((c) => [c.id, c.name[lang]])), [components, lang])

  const initial: SimState = {
    playing: true,
    rpm: cfg.rpm.default,
    speed: cfg.speed.default,
    exploded: false,
    transparent: false,
    cutaway: false,
    labels: true,
    flow: true,
    fault: null,
    scenario: cfg.scenarios?.[1]?.id ?? cfg.scenarios?.[0]?.id ?? null,
    selected: null,
  }
  const [sim, setSim] = useState<SimState>(initial)
  const set = (patch: Partial<SimState>) => setSim((s) => ({ ...s, ...patch }))
  const [webgl, setWebgl] = useState<boolean | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [resetSignal, setResetSignal] = useState(0)
  const [lead, setLead] = useState<LabLeadIntent | null>(null)
  const openLead = (intent: LabLeadIntent) => {
    setLead(intent)
    track(intent === "parts" ? "lab_parts_open" : "lab_booking_open", { module: module.id, component: sim.selected ?? undefined, form_context: intent })
  }
  const telemetry = useRef<Telemetry>({})
  const [readout, setReadout] = useState<Telemetry>({})
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    import("./lab-viewer").then((m) => setWebgl(m.hasWebGL()))
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setSim((s) => ({ ...s, speed: Math.min(s.speed, 0.15) }))
    const id = window.setInterval(() => setReadout({ ...telemetry.current }), 200)
    const onFs = () => setFullscreen(document.fullscreenElement === stage.current)
    document.addEventListener("fullscreenchange", onFs)
    track("lab_module_view", { module: module.id })
    return () => {
      window.clearInterval(id)
      document.removeEventListener("fullscreenchange", onFs)
    }
  }, [module.id])

  const fault = faults.find((f) => f.id === sim.fault) ?? null
  const component = components.find((c) => c.id === sim.selected) ?? null
  const category = LAB_CATEGORIES.find((c) => c.id === module.category)

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else stage.current?.requestFullscreen?.().catch(() => {})
  }

  const context: LabLeadContext = {
    module: module.id,
    component: sim.selected,
    fault: sim.fault,
    intent: lead ?? "expert",
    symptoms: "",
  }
  const contextLines = [
    { label: t.module, value: module.title[lang] },
    { label: t.component, value: component?.name[lang] ?? t.none },
    { label: t.fault, value: fault?.name[lang] ?? t.none },
  ]
  const wa = waLink(
    whatsapp,
    lang === "ar"
      ? `مرحباً SWURX، كنت أستكشف "${module.title.ar}" في المختبر${fault ? ` (العطل: ${fault.name.ar})` : ""}. أود الاستفسار.`
      : `Hi SWURX, I was exploring "${module.title.en}" in the Automotive Lab${fault ? ` (fault: ${fault.name.en})` : ""}. I have a question.`,
  )

  const BackIcon = lang === "ar" ? ArrowRight : ArrowLeft

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 md:py-10">
      <div className="flex flex-col gap-3">
        <Link href={homeHref} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <BackIcon className="h-4 w-4" aria-hidden="true" />
          {t.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          <span>{category?.label[lang]}</span>
          <span aria-hidden="true">/</span>
          <span>{DIFFICULTY_LABEL[module.difficulty][lang]}</span>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-balance md:text-4xl">{module.title[lang]}</h1>
        <p className="max-w-3xl leading-relaxed text-muted-foreground text-pretty">{module.summary[lang]}</p>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div
            ref={stage}
            className="relative h-[62svh] min-h-80 overflow-hidden rounded-2xl border border-border bg-card lg:h-[640px]"
            style={{ backgroundImage: "radial-gradient(circle at 1px 1px, color-mix(in oklab, var(--foreground) 9%, transparent) 1px, transparent 0)", backgroundSize: "22px 22px" }}
          >
            {webgl === false ? (
              <div role="status" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <TriangleAlert className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="font-semibold">{t.noWebgl}</p>
                <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{t.noWebglBody}</p>
              </div>
            ) : webgl === null ? (
              <div role="status" className="flex h-full items-center justify-center text-sm text-muted-foreground">{t.loading3d}</div>
            ) : (
              <>
                <LabViewer
                  moduleId={module.id}
                  sim={sim}
                  names={names}
                  faultAffects={fault?.affects ?? []}
                  onSelect={(id) => {
                    set({ selected: id })
                    if (id) track("lab_component_select", { module: module.id, component: id, placement: "viewer" })
                  }}
                  telemetry={telemetry}
                  resetSignal={resetSignal}
                />
                <Readouts module={module} data={readout} lang={lang} t={t} />
                {fault && (
                  <div className="absolute end-3 top-3 flex items-center gap-1.5 rounded-md border border-destructive/60 bg-background/85 px-2.5 py-1 text-xs font-semibold text-destructive backdrop-blur">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    {fault.name[lang]}
                  </div>
                )}
              </>
            )}
            <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => set({ playing: !sim.playing })} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
                {sim.playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                {sim.playing ? t.pause : t.play}
              </button>
              <button type="button" onClick={() => setResetSignal((n) => n + 1)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background/85 px-3 text-sm backdrop-blur hover:bg-secondary">
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{t.reset}</span>
                <span className="sr-only sm:hidden">{t.reset}</span>
              </button>
              <button type="button" onClick={toggleFullscreen} className="ms-auto inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background/85 px-3 text-sm backdrop-blur hover:bg-secondary">
                {fullscreen ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
                <span className="sr-only">{fullscreen ? t.exitFullscreen : t.fullscreen}</span>
              </button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">{t.tapHint}</p>
        </div>

        <aside className="flex w-full flex-col gap-5 lg:w-96" aria-label={t.controls}>
          <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
            <h2 className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{t.controls}</h2>
            <label className="flex flex-col gap-2">
              <span className="flex justify-between text-sm">
                <span>{cfg.drive?.label[lang] ?? t.rpm}</span>
                <span className="font-mono" dir="ltr">{sim.rpm} {cfg.drive?.unit ?? "rpm"}</span>
              </span>
              <input type="range" min={cfg.rpm.min} max={cfg.rpm.max} step={cfg.rpm.step ?? 100} value={sim.rpm} onChange={(e) => set({ rpm: Number(e.target.value) })} className="accent-primary" />
            </label>
            <label className="flex flex-col gap-2">
              <span className="flex justify-between text-sm">
                <span>{t.speed}</span>
                <span className="font-mono" dir="ltr">{sim.speed.toFixed(2)}×</span>
              </span>
              <input type="range" min={0.02} max={1} step={0.01} value={sim.speed} onChange={(e) => set({ speed: Number(e.target.value) })} className="accent-primary" />
              <span className="flex justify-between text-[11px] text-muted-foreground">
                <span>{t.slowMo}</span>
                <span>{t.realtime}</span>
              </span>
            </label>
            {cfg.scenarios && (
              <label className="flex flex-col gap-2 text-sm">
                {t.scenario}
                <select value={sim.scenario ?? ""} onChange={(e) => set({ scenario: e.target.value })} className="h-10 rounded-md border border-input bg-background px-2">
                  {cfg.scenarios.map((s) => (
                    <option key={s.id} value={s.id}>{s.label[lang]}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex flex-col gap-2">
              <span className="text-sm">{t.view}</span>
              <div className="flex flex-wrap gap-2">
                <Toggle label={t.exploded} on={sim.exploded} onChange={(v) => set({ exploded: v })} />
                <Toggle label={t.transparent} on={sim.transparent} onChange={(v) => set({ transparent: v, cutaway: v ? false : sim.cutaway })} />
                <Toggle label={t.cutaway} on={sim.cutaway} onChange={(v) => set({ cutaway: v, transparent: v ? false : sim.transparent })} />
                <Toggle label={t.labels} on={sim.labels} onChange={(v) => set({ labels: v })} />
                <Toggle label={t.flow} on={sim.flow} onChange={(v) => set({ flow: v })} />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm">{t.mode}</span>
              <div className="flex gap-2">
                <Toggle label={t.normal} on={!sim.fault} onChange={() => set({ fault: null })} />
                <Toggle label={t.faulty} on={!!sim.fault} onChange={() => { if (!sim.fault && faults[0]) set({ fault: faults[0].id }) }} />
              </div>
              <select
                aria-label={t.chooseFault}
                value={sim.fault ?? ""}
                onChange={(e) => {
                  const f = e.target.value || null
                  set({ fault: f })
                  if (f) track("lab_fault_select", { module: module.id, fault: f })
                }}
                className="h-10 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">{t.chooseFault}</option>
                {faults.map((f) => (
                  <option key={f.id} value={f.id}>{f.name[lang]}</option>
                ))}
              </select>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <h2 className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{t.components}</h2>
            <ul className="flex flex-wrap gap-1.5">
              {components.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={sim.selected === c.id}
                    onClick={() => {
                      const next = sim.selected === c.id ? null : c.id
                      set({ selected: next })
                      if (next) track("lab_component_select", { module: module.id, component: next, placement: "list" })
                    }}
                    className={
                      "rounded-full border px-2.5 py-1 text-xs transition " +
                      (sim.selected === c.id ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/60")
                    }
                  >
                    {c.name[lang]}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-2 rounded-2xl border border-primary/40 bg-card p-4">
            <button type="button" onClick={() => openLead("diagnostic")} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-primary-foreground hover:opacity-90">
              <Stethoscope className="h-4 w-4" aria-hidden="true" />
              {t.book}
            </button>
            <button type="button" onClick={() => openLead("parts")} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium hover:bg-secondary">
              <Package className="h-4 w-4" aria-hidden="true" />
              {lang === "ar" ? "استفسار عن قطع الغيار" : "Ask about spare parts"}
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => openLead("expert")} className="h-10 flex-1 rounded-lg border border-border text-sm font-medium hover:bg-secondary">
                {t.ask}
              </button>
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" onClick={() => track("lab_whatsapp_click", { module: module.id })} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border text-sm font-medium hover:bg-secondary">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  {t.whatsapp}
                </a>
              )}
            </div>
          </section>
        </aside>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {fault && <EntryDetails entry={fault} lang={lang} t={t} tone="fault" />}
        {component && <EntryDetails entry={component} lang={lang} t={t} tone="component" />}
        {!fault && !component && components[0] && <EntryDetails entry={components[0]} lang={lang} t={t} tone="component" />}
      </div>

      <p className="rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-muted-foreground">{t.disclaimer}</p>

      <LabLeadDialog open={lead !== null} onClose={() => setLead(null)} lang={lang} context={context} contextLines={contextLines} bookingHref={bookingHref} />
    </div>
  )
}
