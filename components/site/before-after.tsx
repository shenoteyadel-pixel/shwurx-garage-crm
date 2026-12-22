"use client"

import Image from "next/image"
import { useId, useState } from "react"

type Img = { url: string; alt: string; x: number; y: number }

export function BeforeAfter({ before, after, labels }: { before: Img; after: Img; labels: { before: string; after: string; slider: string } }) {
  const [pos, setPos] = useState(50)
  const id = useId()
  return (
    <div className="relative aspect-[4/3] w-full touch-pan-y select-none overflow-hidden rounded-xl bg-muted" dir="ltr">
      <Image src={after.url} alt={after.alt} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" style={{ objectPosition: `${after.x}% ${after.y}%` }} />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <Image src={before.url} alt={before.alt} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" style={{ objectPosition: `${before.x}% ${before.y}%` }} />
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary-foreground" style={{ left: `${pos}%` }} aria-hidden>
        <span className="absolute top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-foreground bg-primary shadow-lg" />
      </div>
      <span className="pointer-events-none absolute start-2 top-2 rounded bg-background/80 px-2 py-1 text-xs font-semibold">{labels.before}</span>
      <span className="pointer-events-none absolute end-2 top-2 rounded bg-background/80 px-2 py-1 text-xs font-semibold">{labels.after}</span>
      <label htmlFor={id} className="sr-only">{labels.slider}</label>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  )
}
