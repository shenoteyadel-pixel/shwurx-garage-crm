"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Eraser, Loader2 } from "lucide-react"
import { signContractPublic } from "@/lib/actions-contracts"

export function SignPad({ token, defaultName }: { token: string; defaultName: string }) {
  const router = useRouter()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const [hasInk, setHasInk] = useState(false)
  const [name, setName] = useState(defaultName)
  const [agree, setAgree] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!
    const r = c.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = canvasRef.current?.getContext("2d")
    if (!ctx) return
    canvasRef.current!.setPointerCapture(e.pointerId)
    drawing.current = true
    const p = point(e)
    ctx.lineWidth = 3
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.strokeStyle = "#111827"
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return
    const ctx = canvasRef.current?.getContext("2d")
    if (!ctx) return
    const p = point(e)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    setHasInk(true)
  }

  function clear() {
    const c = canvasRef.current
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height)
    setHasInk(false)
  }

  function submit() {
    setError(null)
    if (!name.trim()) return setError("Please type your full name.")
    if (!hasInk) return setError("Please draw your signature in the box.")
    if (!agree) return setError("Please tick the box to confirm you agree.")
    const data = canvasRef.current!.toDataURL("image/png")
    start(async () => {
      const res = await signContractPublic(token, name, data)
      if (!res.ok) setError(res.error)
      else router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-5 text-neutral-900">
      <h2 className="text-base font-semibold">Sign this contract</h2>
      <label className="flex flex-col gap-1 text-sm">
        Your full name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          autoComplete="name"
          className="h-11 rounded-md border border-neutral-300 px-3 text-base outline-none focus:border-neutral-900"
        />
      </label>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-sm">
          <span id="sig-label">Draw your signature</span>
          <button type="button" onClick={clear} className="flex items-center gap-1 text-neutral-500 hover:text-neutral-900">
            <Eraser className="h-4 w-4" aria-hidden /> Clear
          </button>
        </div>
        <canvas
          ref={canvasRef}
          width={800}
          height={260}
          role="img"
          aria-labelledby="sig-label"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => (drawing.current = false)}
          onPointerLeave={() => (drawing.current = false)}
          className="h-40 w-full touch-none rounded-md border-2 border-dashed border-neutral-300 bg-neutral-50"
        />
      </div>
      <label className="flex items-start gap-2 text-sm leading-relaxed">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4" />
        I have read the contract above and agree to its cover, limits and terms.
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={submit}
        disabled={pending}
        className="flex h-12 items-center justify-center gap-2 rounded-md bg-[#3f8f12] text-base font-semibold text-white hover:bg-[#357a0f] disabled:opacity-60"
      >
        {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        Sign contract
      </button>
    </div>
  )
}
