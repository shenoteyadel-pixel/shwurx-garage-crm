"use client"

import { Card, Input, Label, Textarea } from "@/components/ui"
import {
  TAG_FIELDS,
  TAG_LABEL,
  parseTagInput,
  videoEmbedUrl,
  type ArticleKnowledge,
  type TagField,
} from "@/lib/knowledge"

const PLACEHOLDER: Record<TagField, string> = {
  models: "G05 X5, 992 911, W223 S-Class",
  engines: "B58, N63, M177",
  transmissions: "ZF 8HP, PDK, 9G-Tronic",
  symptoms: "Rough idle, coolant loss",
  faultCodes: "P0300, P0171",
  repairs: "Water pump replacement",
  maintenance: "Gearbox oil service",
  systems: "Cooling system, ignition coils",
}

type Props = { knowledge: ArticleKnowledge; ro: boolean; onChange: (k: ArticleKnowledge) => void }

export function KnowledgeField({ knowledge: k, ro, onChange }: Props) {
  const set = (p: Partial<ArticleKnowledge>) => onChange({ ...k, ...p })
  const videoBad = !!k.videoUrl && !videoEmbedUrl(k.videoUrl)

  return (
    <Card className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">Knowledge centre</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Tags let readers find this article by model, engine, symptom or fault code. Separate values with commas.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Type</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            {(
              [
                ["guide", "Guide"],
                ["case_study", "Workshop case study"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="k-kind" checked={k.kind === value} disabled={ro} onChange={() => set({ kind: value })} />
                {label}
              </label>
            ))}
          </div>
          {k.kind === "case_study" && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Only for a real job done in the workshop. Needs a real workshop photo as the cover and at least one symptom, fault
              code or repair. Leave out customer names and plate numbers.
            </p>
          )}
        </fieldset>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={k.aiAssisted} disabled={ro} onChange={(e) => set({ aiAssisted: e.target.checked })} />
          <span className="flex flex-col gap-0.5">
            <span>Drafted with AI help</span>
            <span className="text-xs text-muted-foreground">
              Readers see that a SWURX technician checked it. It still needs a named review before publishing.
            </span>
          </span>
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {TAG_FIELDS.map((f) => (
          <div key={f} className="flex flex-col gap-1.5">
            <Label htmlFor={`k-${f}`}>{TAG_LABEL.en[f]}</Label>
            <Textarea
              id={`k-${f}`}
              key={`${f}:${k[f].join("|")}`}
              rows={2}
              disabled={ro}
              defaultValue={k[f].join(", ")}
              placeholder={PLACEHOLDER[f]}
              onBlur={(e) => {
                const next = parseTagInput(e.target.value, f)
                if (next.join("|") !== k[f].join("|")) set({ [f]: next })
              }}
            />
            {f === "faultCodes" && <span className="text-xs text-muted-foreground">OBD-II format only, e.g. P0300. Others are dropped.</span>}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="k-video">Workshop video (optional)</Label>
        <Input
          id="k-video"
          value={k.videoUrl}
          disabled={ro}
          onChange={(e) => set({ videoUrl: e.target.value })}
          placeholder="https://www.youtube.com/watch?v=..."
          aria-invalid={videoBad}
        />
        <span className={videoBad ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {videoBad ? "Use an https YouTube or Vimeo link." : "YouTube or Vimeo only. Shown below the article."}
        </span>
      </div>
    </Card>
  )
}
