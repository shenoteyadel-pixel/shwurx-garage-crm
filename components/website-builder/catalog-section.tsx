"use client"

import { Label, Select } from "@/components/ui"
import type { ModulePage, PriceRule, ProjectEntry, ServicePackage, WebsiteDocument } from "@/lib/website/types"
import { L10nField, ListEditor, MediaMultiPicker, MediaPicker, SeoEditor, TextField, TextItemsEditor, Toggle, emptyL10n, uid } from "./fields"

type Props = { doc: WebsiteDocument; mutate: (fn: (d: WebsiteDocument) => void) => void }
type PageKey = "estimatorPage" | "packagesPage" | "projectsPage" | "partsPage"

const PAGES: { key: PageKey; label: string; path: string }[] = [
  { key: "estimatorPage", label: "Repair Cost Estimator", path: "/estimate" },
  { key: "packagesPage", label: "Service Packages", path: "/packages" },
  { key: "projectsPage", label: "Our Projects", path: "/projects" },
  { key: "partsPage", label: "Spare Parts Request", path: "/spare-parts" },
]

const toInt = (v: string) => {
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}
const toPrice = (v: string) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}

function Heading({ title, intro }: { title: string; intro?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-lg font-semibold">{title}</h3>
      {intro && <p className="text-sm leading-relaxed text-muted-foreground">{intro}</p>}
    </div>
  )
}

function Box({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-lg border border-border p-4">{children}</div>
}

export function CatalogSection({ doc, mutate }: Props) {
  const c = doc.catalog
  const setPage = (key: PageKey, fn: (p: ModulePage) => void) => mutate((d) => fn(d.catalog[key]))

  return (
    <>
      <Heading
        title="New pages"
        intro="Each page stays hidden (404, not in the menu or sitemap) until you switch it on and publish."
      />
      {PAGES.map(({ key, label, path }) => {
        const p = c[key]
        return (
          <Box key={key}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">
                {label} <span className="font-mono text-xs font-normal text-muted-foreground">{path}</span>
              </p>
              <Toggle label="Show on website" checked={p.visible} onChange={(v) => setPage(key, (x) => void (x.visible = v))} />
            </div>
            <L10nField label="Title" value={p.title} onChange={(v) => setPage(key, (x) => void (x.title = v))} />
            <L10nField label="Intro" value={p.intro} onChange={(v) => setPage(key, (x) => void (x.intro = v))} multiline />
            {key === "estimatorPage" && (
              <L10nField
                label="Price disclaimer"
                value={c.estimatorPage.disclaimer}
                onChange={(v) => mutate((d) => void (d.catalog.estimatorPage.disclaimer = v))}
                multiline
              />
            )}
            {key === "partsPage" && (
              <L10nField
                label="Privacy note"
                value={c.partsPage.privacyNote}
                onChange={(v) => mutate((d) => void (d.catalog.partsPage.privacyNote = v))}
                multiline
              />
            )}
            <SeoEditor value={p.seo} media={doc.media} onChange={(v) => setPage(key, (x) => void (x.seo = v))} />
          </Box>
        )
      })}

      <Heading title="Service packages" intro="A package only shows when it is switched on. Prices come from the price list below." />
      <ListEditor<ServicePackage>
        title="Packages"
        items={c.packages}
        onChange={(v) => mutate((d) => void (d.catalog.packages = v))}
        addLabel="Add package"
        create={() => ({
          id: uid("package"),
          slug: "",
          name: emptyL10n(),
          summary: emptyL10n(),
          includes: [],
          duration: emptyL10n(),
          imageId: null,
          visible: false,
        })}
        render={(p, update) => (
          <div className="flex flex-col gap-3">
            <Toggle label="Show this package" checked={p.visible} onChange={(v) => update({ ...p, visible: v })} />
            <TextField label="Slug" value={p.slug} onChange={(v) => update({ ...p, slug: v })} hint="Lowercase, e.g. major-service" />
            <L10nField label="Name" value={p.name} onChange={(v) => update({ ...p, name: v })} />
            <L10nField label="Summary" value={p.summary} onChange={(v) => update({ ...p, summary: v })} multiline />
            <L10nField label="Duration" value={p.duration} onChange={(v) => update({ ...p, duration: v })} />
            <TextItemsEditor title="What is included" items={p.includes} onChange={(v) => update({ ...p, includes: v })} />
            <MediaPicker label="Image" media={doc.media} value={p.imageId} onChange={(v) => update({ ...p, imageId: v })} />
          </div>
        )}
      />

      <Heading
        title="Price list"
        intro="Only approved prices are shown to customers. If no approved price matches their car, they are asked to request a quotation. Leave vehicle fields empty to match any car."
      />
      <ListEditor<PriceRule>
        title="Prices (AED, VAT included)"
        items={c.priceRules}
        onChange={(v) => mutate((d) => void (d.catalog.priceRules = v))}
        addLabel="Add price"
        create={() => ({
          id: uid("price"),
          targetKind: "package",
          targetSlug: c.packages[0]?.slug ?? "",
          brandSlug: null,
          model: "",
          yearMin: 0,
          yearMax: 0,
          engine: "",
          priceMin: 0,
          priceMax: 0,
          approved: false,
          note: emptyL10n(),
        })}
        render={(r, update) => {
          const targets = r.targetKind === "package" ? c.packages : doc.services
          return (
            <div className="flex flex-col gap-3">
              <Toggle label="Approved (show to customers)" checked={r.approved} onChange={(v) => update({ ...r, approved: v })} />
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>For</Label>
                  <Select
                    value={r.targetKind}
                    onChange={(e) => {
                      const kind = e.target.value === "service" ? "service" : "package"
                      const first = kind === "package" ? c.packages[0]?.slug : doc.services[0]?.slug
                      update({ ...r, targetKind: kind, targetSlug: first ?? "" })
                    }}
                  >
                    <option value="package">Package</option>
                    <option value="service">Service</option>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{r.targetKind === "package" ? "Package" : "Service"}</Label>
                  <Select value={r.targetSlug} onChange={(e) => update({ ...r, targetSlug: e.target.value })}>
                    {targets.map((t) => (
                      <option key={t.id} value={t.slug}>
                        {t.name.en || t.slug}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Make</Label>
                  <Select value={r.brandSlug ?? ""} onChange={(e) => update({ ...r, brandSlug: e.target.value || null })}>
                    <option value="">Any make</option>
                    {doc.brands.map((b) => (
                      <option key={b.id} value={b.slug}>
                        {b.name.en || b.slug}
                      </option>
                    ))}
                  </Select>
                </div>
                <TextField label="Model" value={r.model} onChange={(v) => update({ ...r, model: v })} placeholder="Any model" />
                <TextField label="Year from" type="number" value={r.yearMin ? String(r.yearMin) : ""} onChange={(v) => update({ ...r, yearMin: toInt(v) })} placeholder="Any" />
                <TextField label="Year to" type="number" value={r.yearMax ? String(r.yearMax) : ""} onChange={(v) => update({ ...r, yearMax: toInt(v) })} placeholder="Any" />
                <TextField label="Engine" value={r.engine} onChange={(v) => update({ ...r, engine: v })} placeholder="Any engine, e.g. 4.4L V8" />
                <div />
                <TextField label="Price (AED)" type="number" value={r.priceMin ? String(r.priceMin) : ""} onChange={(v) => update({ ...r, priceMin: toPrice(v) })} />
                <TextField
                  label="Up to (AED)"
                  type="number"
                  value={r.priceMax ? String(r.priceMax) : ""}
                  onChange={(v) => update({ ...r, priceMax: toPrice(v) })}
                  hint="Leave empty for a fixed price."
                />
              </div>
              <L10nField label="Note for the customer" value={r.note} onChange={(v) => update({ ...r, note: v })} />
            </div>
          )
        }}
      />

      <Heading
        title="Projects"
        intro="A project shows only when it is documented, switched on, and its photos are approved in Media."
      />
      <ListEditor<ProjectEntry>
        title="Projects"
        items={c.projects}
        onChange={(v) => mutate((d) => void (d.catalog.projects = v))}
        addLabel="Add project"
        create={() => ({
          id: uid("project"),
          slug: "",
          title: emptyL10n(),
          summary: emptyL10n(),
          story: emptyL10n(),
          brandSlug: null,
          model: "",
          year: 0,
          serviceSlug: null,
          beforeId: null,
          afterId: null,
          mediaIds: [],
          videoUrl: "",
          completedOn: "",
          documented: false,
          visible: false,
        })}
        render={(p, update) => (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-4">
              <Toggle label="Real, documented job" checked={p.documented} onChange={(v) => update({ ...p, documented: v })} />
              <Toggle label="Show this project" checked={p.visible} onChange={(v) => update({ ...p, visible: v })} />
            </div>
            <TextField label="Slug" value={p.slug} onChange={(v) => update({ ...p, slug: v })} hint="Lowercase, e.g. g63-engine-rebuild" />
            <L10nField label="Title" value={p.title} onChange={(v) => update({ ...p, title: v })} />
            <L10nField label="Summary" value={p.summary} onChange={(v) => update({ ...p, summary: v })} multiline />
            <L10nField label="What we did" value={p.story} onChange={(v) => update({ ...p, story: v })} multiline />
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label>Make</Label>
                <Select value={p.brandSlug ?? ""} onChange={(e) => update({ ...p, brandSlug: e.target.value || null })}>
                  <option value="">Not stated</option>
                  {doc.brands.map((b) => (
                    <option key={b.id} value={b.slug}>
                      {b.name.en || b.slug}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Service</Label>
                <Select value={p.serviceSlug ?? ""} onChange={(e) => update({ ...p, serviceSlug: e.target.value || null })}>
                  <option value="">Not stated</option>
                  {doc.services.map((s) => (
                    <option key={s.id} value={s.slug}>
                      {s.name.en || s.slug}
                    </option>
                  ))}
                </Select>
              </div>
              <TextField label="Model" value={p.model} onChange={(v) => update({ ...p, model: v })} />
              <TextField label="Year" type="number" value={p.year ? String(p.year) : ""} onChange={(v) => update({ ...p, year: toInt(v) })} />
              <TextField label="Completed on" type="date" value={p.completedOn} onChange={(v) => update({ ...p, completedOn: v })} />
              <TextField
                label="Video link"
                value={p.videoUrl}
                onChange={(v) => update({ ...p, videoUrl: v.trim() })}
                hint="https YouTube or Vimeo link, or an .mp4 / .webm file."
              />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <MediaPicker label="Before photo" media={doc.media} value={p.beforeId} onChange={(v) => update({ ...p, beforeId: v })} />
              <MediaPicker label="After photo" media={doc.media} value={p.afterId} onChange={(v) => update({ ...p, afterId: v })} />
            </div>
            <MediaMultiPicker label="More photos" media={doc.media} value={p.mediaIds} onChange={(v) => update({ ...p, mediaIds: v })} />
          </div>
        )}
      />
    </>
  )
}
