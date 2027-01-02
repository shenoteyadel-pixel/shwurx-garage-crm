import { redirect } from "next/navigation"
import { getShellUser } from "@/lib/shell-user"
import { getSessionContext } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { GuideReviewList, type GuideRow } from "@/components/guides/guide-review-list"
import { canApproveGuides, guideCatalog, isReviewed } from "@/lib/website/guides"
import { loadGuideApprovals } from "@/lib/website/guides/approvals"

export const metadata = {
  title: "Guide approvals · SHWURX Auto Service Center",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function GuideReviewsPage() {
  const ctx = await getSessionContext()
  if (!ctx) redirect("/login")
  if (!canApproveGuides(ctx.role, ctx.isActive)) redirect("/denied?from=Guide%20approvals")
  const user = await getShellUser()

  const { available, records } = await loadGuideApprovals()
  const byKey = new Map(records.map((r) => [r.key, r]))
  const rows: GuideRow[] = guideCatalog().map((g) => {
    const stored = byKey.get(g.key)
    const review = g.codeReview ?? stored?.review ?? null
    return {
      key: g.key,
      kind: g.kind,
      path: g.path,
      title: g.titleEn,
      brandSlug: g.brandSlug,
      source: g.codeReview ? "content" : stored ? "approval" : null,
      reviewer: review?.by ?? null,
      date: review?.date ?? null,
      live: isReviewed(review),
    }
  })

  return (
    <AppShell user={user}>
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <header className="flex flex-col gap-2">
          <h1 className="text-balance text-2xl font-semibold tracking-tight">Guide approvals</h1>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
            Model and fault guides stay hidden from Google until a technician has checked them. Record who reviewed each guide and when. Only the Owner and General Manager can approve or withdraw.
          </p>
        </header>
        {!available && (
          <p role="status" className="rounded-lg border border-border bg-muted p-4 text-sm leading-relaxed">
            Approvals are not switched on yet: the <code className="font-mono">guide_reviews</code> table is missing. Every guide stays a draft until it is added.
          </p>
        )}
        <GuideReviewList rows={rows} canWrite={available} />
      </div>
    </AppShell>
  )
}
