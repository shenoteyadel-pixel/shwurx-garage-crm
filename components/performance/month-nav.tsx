import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"

function shift(month: string, by: number) {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return d.toISOString().slice(0, 7)
}

export function MonthNav({ month, basePath }: { month: string; basePath: string }) {
  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })
  const isCurrent = month >= new Date().toISOString().slice(0, 7)
  const linkCls = "flex size-8 items-center justify-center rounded-md border hover:bg-muted"
  return (
    <nav className="flex items-center gap-2" aria-label="Choose month">
      <Link href={`${basePath}?month=${shift(month, -1)}`} className={linkCls} aria-label="Previous month">
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Link>
      <span className="min-w-32 text-center text-sm font-medium">{label}</span>
      {isCurrent ? (
        <span className={`${linkCls} pointer-events-none opacity-40`} aria-hidden="true">
          <ChevronRight className="size-4" />
        </span>
      ) : (
        <Link href={`${basePath}?month=${shift(month, 1)}`} className={linkCls} aria-label="Next month">
          <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      )}
    </nav>
  )
}
