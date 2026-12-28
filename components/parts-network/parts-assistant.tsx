"use client"

import { useRef, useState } from "react"
import { cn } from "@/lib/utils"

type Msg = { role: "user" | "assistant"; content: string }

const EXAMPLES = [
  "Decode VIN JTMHV05J804012345 and check if 04465-60320 fits",
  "Is A2742000800 superseded? Show alternatives and a target price",
  "ما هي القطع المتوقعة لهذا الرقم JN1TANZ62U0123456؟",
]

export function PartsAssistant() {
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState("")
  const [image, setImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  async function send(text: string) {
    if (!text.trim() || busy) return
    setError(null)
    const next: Msg[] = [...messages, { role: "user", content: image ? `${text}\n[photo attached]` : text }]
    setMessages([...next, { role: "assistant", content: "" }])
    setInput("")
    setBusy(true)
    try {
      const res = await fetch("/api/parts-network/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, image: image ?? undefined }),
      })
      setImage(null)
      if (!res.ok || !res.body) throw new Error(await res.text())
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let acc = ""
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        acc += dec.decode(value, { stream: true })
        setMessages([...next, { role: "assistant", content: acc }])
      }
    } catch (e) {
      setError((e as Error).message || "The assistant is unavailable.")
      setMessages(next)
    } finally {
      setBusy(false)
    }
  }

  function onFile(f: File | undefined) {
    if (!f) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return setError("Use a JPEG, PNG or WebP photo.")
    if (f.size > 5 * 1024 * 1024) return setError("Photo must be under 5 MB.")
    const r = new FileReader()
    r.onload = () => setImage(String(r.result))
    r.readAsDataURL(f)
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex min-h-64 flex-col gap-3" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">Try an example:</p>
            {EXAMPLES.map((e) => (
              <button key={e} type="button" onClick={() => send(e)} className="rounded-lg border border-border px-3 py-2 text-left text-sm hover:bg-accent" dir="auto">
                {e}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} dir="auto" className={cn("max-w-prose whitespace-pre-wrap rounded-xl px-3 py-2 text-sm leading-relaxed", m.role === "user" ? "self-end bg-primary text-primary-foreground" : "self-start bg-muted")}>
            {m.content || (busy ? "Checking sources…" : "")}
          </div>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {image && (
        <div className="flex items-center gap-2 text-xs">
          <img src={image} alt="Attached part photo" className="size-12 rounded-md object-cover" />
          <span>Photo attached — numbers read from it are unverified until you confirm them.</span>
          <button type="button" className="underline" onClick={() => setImage(null)}>Remove</button>
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
      >
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="pn-photo" onChange={(e) => onFile(e.target.files?.[0])} />
        <label htmlFor="pn-photo" className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-border px-3 text-sm hover:bg-accent">
          Photo
        </label>
        <label htmlFor="pn-input" className="sr-only">Ask about a part</label>
        <input
          id="pn-input"
          dir="auto"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="VIN, OEM number or question (English / عربي)"
          className="h-10 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
        />
        <button type="submit" disabled={busy || !input.trim()} className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
          Ask
        </button>
      </form>
    </div>
  )
}
