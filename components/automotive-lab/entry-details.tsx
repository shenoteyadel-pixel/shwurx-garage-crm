import type { EduEntry, LabLang } from "@/lib/automotive-lab/types"
import type { LabStrings } from "@/lib/automotive-lab/ui-strings"

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="flex list-disc flex-col gap-1 ps-5 text-sm leading-relaxed text-muted-foreground">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  )
}

export function EntryDetails({ entry, lang, t, tone }: { entry: EduEntry; lang: LabLang; t: LabStrings; tone: "component" | "fault" }) {
  return (
    <article className={"flex flex-col gap-4 rounded-2xl border bg-card p-5 " + (tone === "fault" ? "border-destructive/50" : "border-border")}>
      <h3 className="text-xl font-semibold text-balance">{entry.name[lang]}</h3>
      <div className="flex flex-col gap-1.5">
        <h4 className="text-sm font-semibold">{t.function}</h4>
        <p className="text-sm leading-relaxed text-muted-foreground">{entry.function[lang]}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <h4 className="text-sm font-semibold">{t.principle}</h4>
        <p className="text-sm leading-relaxed text-muted-foreground">{entry.principle[lang]}</p>
      </div>
      <List title={t.symptoms} items={entry.symptoms[lang]} />
      <List title={t.causes} items={entry.causes[lang]} />
      <List title={t.checks} items={entry.checks[lang]} />
      <List title={t.services} items={entry.services[lang]} />
    </article>
  )
}
