import Link from "next/link"
import { ChevronRight } from "lucide-react"

export interface Crumb {
  label: string
  href?: string
}

export function Breadcrumbs({ items, ar }: { items: Crumb[]; ar: boolean }) {
  return (
    <nav aria-label={ar ? "مسار التنقل" : "Breadcrumb"}>
      <ol className="flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
        {items.map((c, i) => {
          const last = i === items.length - 1
          return (
            <li key={`${i}-${c.label}`} className="flex items-center gap-1">
              {c.href && !last ? (
                <Link href={c.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline">
                  {c.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className="inline-flex min-h-11 items-center font-medium text-foreground">
                  {c.label}
                </span>
              )}
              {!last && <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 rtl:rotate-180" />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
