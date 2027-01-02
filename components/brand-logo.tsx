import { cn } from "@/lib/utils"

export const LOGO_DARK = "/brand/shwurx-logo.png"
export const LOGO_INK = "/brand/shwurx-logo-ink.png"

export const MARK_DARK = "/brand/shwurx-mark.png"
export const MARK_INK = "/brand/shwurx-mark-ink.png"

/**
 * SHWURX logo: chrome lettering on dark UI, ink lettering on light UI and paper.
 * `mark` is the wordmark alone, without the small taglines that blur at header size.
 */
export function BrandLogo({ className, variant = "full" }: { className?: string; variant?: "full" | "mark" }) {
  const mark = variant === "mark"
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mark ? MARK_DARK : LOGO_DARK}
        alt="SHWURX Auto Service Center"
        className={cn("hidden w-auto object-contain dark:block", className ?? "h-10")}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mark ? MARK_INK : LOGO_INK}
        alt="SHWURX Auto Service Center"
        className={cn("block w-auto object-contain dark:hidden", className ?? "h-10")}
      />
    </>
  )
}
