"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { ArrowUpRight, Search } from "lucide-react"
import type { LabCategoryId, LabDifficulty, LabLang } from "@/lib/automotive-lab/types"
import { DIFFICULTY_LABEL, LAB_CATEGORIES, LAB_MODULES, labModulePath } from "@/lib/automotive-lab/registry"
import { labStrings } from "@/lib/automotive-lab/ui-strings"

export function LabHome({ lang, prefix }: { lang: LabLang; prefix: string }) {
  const t = labStrings(lang)
  const [q, setQ] = useState("")
  const [cat, setCat] = useState<LabCategoryId | "">("")
  const [lvl, setLvl] = useState<LabDifficulty | "">("")

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return LAB_MODULES.filter((m) => {
      if (cat && m.category !== cat) return false
      if (lvl && m.difficulty !== lvl) return false
      if (!needle) return true
      const hay = [m.title.en, m.title.ar, m.summary.en, m.summary.ar, ...(m.components ?? []).flatMap((c) => [c.name.en, c.name.ar])].join(" ").toLowerCase()
      return hay.includes(needle)
    }).sort((a, b) => (a.status === b.status ? 0 : a.status === "live" ? -1 : 1))
  }, [q, cat, lvl])

  const field = "h-11 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-10 md:px-6 md:py-16">
      <header className="flex max-w-3xl flex-col gap-4">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">{t.kicker}</p>
        <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">{t.homeTitle}</h1>
        <p className="text-lg leading-relaxed text-muted-foreground text-pretty">{t.homeIntro}</p>
      </header>

      <div className="flex flex-col gap-3 md:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">{t.search}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPlaceholder} className={`${field} w-full ps-9`} />
        </label>
        <select aria-label={t.allCategories} value={cat} onChange={(e) => setCat(e.target.value as LabCategoryId | "")} className={field}>
          <option value="">{t.allCategories}</option>
          {LAB_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{c.label[lang]}</option>
          ))}
        </select>
        <select aria-label={t.level} value={lvl} onChange={(e) => setLvl(e.target.value as LabDifficulty | "")} className={field}>
          <option value="">{t.allLevels}</option>
          {(Object.keys(DIFFICULTY_LABEL) as LabDifficulty[]).map((d) => (
            <option key={d} value={d}>{DIFFICULTY_LABEL[d][lang]}</option>
          ))}
        </select>
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {list.length} {t.modules}
      </p>

      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">{t.noResults}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((m) => {
            const live = m.status === "live"
            const catLabel = LAB_CATEGORIES.find((c) => c.id === m.category)?.label[lang]
            const body = (
              <>
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider">
                  <span className="text-muted-foreground">{catLabel}</span>
                  <span className={live ? "rounded bg-primary/15 px-1.5 py-0.5 text-primary" : "rounded bg-secondary px-1.5 py-0.5 text-muted-foreground"}>
                    {live ? t.live : t.soon}
                  </span>
                </div>
                <h2 className="text-xl font-semibold text-balance">{m.title[lang]}</h2>
                <p className="flex-1 text-sm leading-relaxed text-muted-foreground">{m.summary[lang]}</p>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{DIFFICULTY_LABEL[m.difficulty][lang]}</span>
                  {live && (
                    <span className="inline-flex items-center gap-1 font-medium text-primary">
                      {t.open}
                      <ArrowUpRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </>
            )
            return (
              <li key={m.id} className="flex">
                {live ? (
                  <Link href={`${prefix}${labModulePath(m.id)}`} className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-5 transition hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {body}
                  </Link>
                ) : (
                  <div className="flex w-full flex-col gap-3 rounded-2xl border border-dashed border-border bg-card/50 p-5 opacity-80">{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <p className="text-sm leading-relaxed text-muted-foreground">{t.disclaimer}</p>
    </div>
  )
}
