import Link from "next/link"
import { TAG_FIELDS, TAG_LABEL, TAG_PARAM, hasTags, knowledgeHref, videoEmbedUrl, type ArticleKnowledge } from "@/lib/knowledge"

const UI = {
  en: {
    heading: "Technical details",
    caseStudy: "Workshop case study",
    caseLead: "A real job from the SWURX workshop. Customer details are left out.",
    ai: "Drafted with AI help and checked by a SWURX technician before publishing.",
    video: "Workshop video",
  },
  ar: {
    heading: "التفاصيل الفنية",
    caseStudy: "دراسة حالة من الورشة",
    caseLead: "عمل حقيقي من ورشة SWURX. حُذفت بيانات العميل.",
    ai: "صيغت بمساعدة الذكاء الاصطناعي وراجعها فني من SWURX قبل النشر.",
    video: "فيديو من الورشة",
  },
}

export function CaseStudyBadge({ lang }: { lang: "en" | "ar" }) {
  const u = UI[lang]
  return (
    <div className="mt-4 flex flex-col gap-1 rounded-xl border border-primary/40 bg-primary/5 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-primary">{u.caseStudy}</p>
      <p className="text-sm leading-relaxed text-muted-foreground">{u.caseLead}</p>
    </div>
  )
}

export function ArticleKnowledge({ knowledge: k, lang, title }: { knowledge: ArticleKnowledge; lang: "en" | "ar"; title: string }) {
  const u = UI[lang]
  const embed = k.videoUrl ? videoEmbedUrl(k.videoUrl) : null
  if (!hasTags(k) && !embed && !k.aiAssisted) return null

  return (
    <>
      {embed && (
        <section className="mt-12" aria-labelledby="article-video">
          <h2 id="article-video" className="text-lg font-semibold">{u.video}</h2>
          <div className="relative mt-3 aspect-video w-full overflow-hidden rounded-xl bg-muted">
            <iframe
              src={embed}
              title={`${u.video}: ${title}`}
              loading="lazy"
              allow="encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 h-full w-full"
            />
          </div>
        </section>
      )}

      {hasTags(k) && (
        <section className="mt-12" aria-labelledby="article-knowledge">
          <h2 id="article-knowledge" className="text-lg font-semibold">{u.heading}</h2>
          <dl className="mt-3 flex flex-col gap-4">
            {TAG_FIELDS.filter((f) => k[f].length > 0).map((f) => (
              <div key={f} className="flex flex-col gap-2">
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{TAG_LABEL[lang][f]}</dt>
                <dd className="flex flex-wrap gap-2">
                  {k[f].map((t) => (
                    <Link
                      key={t}
                      href={knowledgeHref(lang, { [TAG_PARAM[f]]: t })}
                      className="inline-flex min-h-9 items-center rounded-full border border-border px-3.5 text-sm hover:border-primary/60"
                    >
                      <span dir={f === "faultCodes" || f === "engines" ? "ltr" : undefined}>{t}</span>
                    </Link>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {k.aiAssisted && <p className="mt-8 text-sm leading-relaxed text-muted-foreground">{u.ai}</p>}
    </>
  )
}
