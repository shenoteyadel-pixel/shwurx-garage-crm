"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button, Card, Input, Textarea } from "@/components/ui"
import { issueStoreLine, rejectStoreRequest, startPreparing } from "@/lib/actions-store"
import { cn } from "@/lib/utils"
import { Camera, CameraOff, Check, ScanLine, X, PackageCheck } from "lucide-react"

export type IssueLine = {
  id: string
  name: string
  primaryCode: string | null
  codes: string[]
  quantity: number
  issued: number
  onHand: number
}

type Message = { tone: "ok" | "error"; text: string } | null

type BarcodeDetectorLike = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> }

export function StoreIssuePanel({
  requestId,
  status,
  lines: initial,
  canManage,
}: {
  requestId: string
  status: string
  lines: IssueLine[]
  canManage: boolean
}) {
  const router = useRouter()
  const [lines, setLines] = useState(initial)
  const [code, setCode] = useState("")
  const [msg, setMsg] = useState<Message>(null)
  const [pending, startTransition] = useTransition()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState("")
  const [camOn, setCamOn] = useState(false)
  const [camError, setCamError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const busy = useRef(false)
  const lastScan = useRef<{ code: string; at: number }>({ code: "", at: 0 })

  useEffect(() => setLines(initial), [initial])

  const open = status === "pending" || status === "preparing"
  const editable = open && canManage
  const remaining = lines.reduce((a, l) => a + Math.max(l.quantity - l.issued, 0), 0)

  async function issue(line: IssueLine, qty: number, scanned: string | null) {
    busy.current = true
    const res = await issueStoreLine({ requestItemId: line.id, qty, code: scanned, key: crypto.randomUUID() })
    busy.current = false
    if (!res.ok) {
      setMsg({ tone: "error", text: res.error })
      return
    }
    setLines((ls) => ls.map((l) => (l.id === line.id ? { ...l, issued: l.issued + qty, onHand: l.onHand - qty } : l)))
    setMsg({
      tone: "ok",
      text: res.status === "issued" ? "All parts issued. Request complete." : `Issued ${qty} × ${line.name}.`,
    })
    startTransition(() => router.refresh())
  }

  function handleCode(raw: string) {
    const value = raw.trim().toUpperCase()
    if (!value || busy.current || !editable) return
    const matches = lines.filter((l) => l.codes.includes(value))
    if (matches.length === 0) {
      setMsg({ tone: "error", text: `Wrong part — ${raw.trim()} is not on this request.` })
      return
    }
    const line = matches.find((l) => l.issued < l.quantity)
    if (!line) {
      setMsg({ tone: "error", text: `Too many units — ${matches[0].name} is already fully issued.` })
      return
    }
    void issue(line, 1, value)
  }
  const handleCodeRef = useRef(handleCode)
  handleCodeRef.current = handleCode

  useEffect(() => {
    if (!camOn) return
    const Detector = (window as unknown as { BarcodeDetector?: new () => BarcodeDetectorLike }).BarcodeDetector
    if (!Detector) {
      setCamError("This browser can't read barcodes with the camera. Use a USB scanner or type the code.")
      setCamOn(false)
      return
    }
    let stream: MediaStream | null = null
    let stop = false
    const detector = new Detector()
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
        if (!videoRef.current) return
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        const loop = async () => {
          if (stop || !videoRef.current) return
          try {
            const found = await detector.detect(videoRef.current)
            const value = found[0]?.rawValue
            const now = Date.now()
            if (value && !(value === lastScan.current.code && now - lastScan.current.at < 1500)) {
              lastScan.current = { code: value, at: now }
              handleCodeRef.current(value)
            }
          } catch {}
          setTimeout(loop, 250)
        }
        loop()
      } catch {
        setCamError("Camera permission was denied or no camera was found.")
        setCamOn(false)
      }
    })()
    return () => {
      stop = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [camOn])

  return (
    <div className="flex flex-col gap-6">
      {editable && (
        <Card className="flex flex-col gap-4 p-4 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-base font-semibold">Scan to issue</h2>
              <p className="text-sm text-muted-foreground">
                Scan the barcode on each part. One scan issues one unit. Wrong parts are blocked.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {status === "pending" && (
                <Button
                  variant="secondary"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const r = await startPreparing(requestId)
                      if (!r.ok) setMsg({ tone: "error", text: r.error })
                      router.refresh()
                    })
                  }
                >
                  <PackageCheck className="h-4 w-4" aria-hidden /> Start preparing
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => {
                  setCamError(null)
                  setCamOn((v) => !v)
                }}
              >
                {camOn ? <CameraOff className="h-4 w-4" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}
                {camOn ? "Stop camera" : "Use camera"}
              </Button>
            </div>
          </div>

          {camOn && (
            <video
              ref={videoRef}
              className="aspect-video w-full max-w-md rounded-lg border border-border bg-muted object-cover"
              muted
              playsInline
              aria-label="Camera preview for barcode scanning"
            />
          )}
          {camError && <p className="text-sm text-yellow-300">{camError}</p>}

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              handleCode(code)
              setCode("")
              inputRef.current?.focus()
            }}
          >
            <label htmlFor="scan-code" className="sr-only">
              Part barcode or number
            </label>
            <div className="relative flex-1">
              <ScanLine className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                id="scan-code"
                ref={inputRef}
                autoFocus
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault()
                }}
                placeholder="Scan or type part number, then Enter"
                className="pl-9 font-mono"
              />
            </div>
            <Button type="submit" disabled={!code.trim()}>
              Issue
            </Button>
          </form>

          <div aria-live="polite" className="min-h-5">
            {msg && (
              <p className={cn("flex items-center gap-2 text-sm", msg.tone === "ok" ? "text-emerald-300" : "text-red-300")}>
                {msg.tone === "ok" ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
                {msg.text}
              </p>
            )}
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Parts</h2>
          <span className="text-xs tabular-nums text-muted-foreground">{remaining} unit{remaining === 1 ? "" : "s"} left to issue</span>
        </div>
        <ul className="divide-y divide-border">
          {lines.map((l) => {
            const left = Math.max(l.quantity - l.issued, 0)
            const done = left === 0
            const short = !done && l.onHand < left
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-4 p-4">
                <div
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border",
                    done ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-border text-muted-foreground",
                  )}
                  aria-hidden
                >
                  {done ? <Check className="h-4 w-4" /> : <ScanLine className="h-4 w-4" />}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">{l.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{l.primaryCode ?? "No part number"}</span>
                </div>
                <div className="flex flex-col items-end gap-0.5 text-sm">
                  <span className="tabular-nums">
                    {l.issued} / {l.quantity} issued
                  </span>
                  <span className={cn("text-xs tabular-nums", short ? "text-red-300" : "text-muted-foreground")}>
                    {l.onHand} on shelf{short ? " — not enough" : ""}
                  </span>
                </div>
                {editable && !done && l.codes.length === 0 && (
                  <Button variant="secondary" size="sm" disabled={busy.current} onClick={() => void issue(l, left, null)}>
                    Issue {left} (no barcode)
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      {editable && !lines.some((l) => l.issued > 0) && (
        <Card className="flex flex-col gap-3 p-4">
          {rejecting ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                startTransition(async () => {
                  const r = await rejectStoreRequest(requestId, reason)
                  if (!r.ok) setMsg({ tone: "error", text: r.error })
                  else setRejecting(false)
                  router.refresh()
                })
              }}
            >
              <label htmlFor="reject-reason" className="text-sm font-medium">
                Why can&apos;t the store issue this?
              </label>
              <Textarea
                id="reject-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={300}
                rows={2}
                placeholder="e.g. Part damaged on shelf, count is wrong"
              />
              <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={pending || reason.trim().length < 3}>
                  Reject and release stock
                </Button>
                <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">Can&apos;t supply these parts? Reject the request and the reserved stock is freed.</p>
              <Button variant="ghost" onClick={() => setRejecting(true)}>
                Reject request
              </Button>
            </div>
          )}
        </Card>
      )}

      {!canManage && open && (
        <p className="text-sm text-muted-foreground">You can view this request. Only store staff with inventory permission can issue parts.</p>
      )}
    </div>
  )
}
