"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Ban, Check, Copy, Download, Loader2, MessageCircle, Send } from "lucide-react"
import { Button, Input } from "@/components/ui"
import { cancelContract, sendForSignature } from "@/lib/actions-contracts"

export function ContractActions({
  id,
  status,
  existingLink,
  mobile,
  number,
  canManage,
}: {
  id: string
  status: string
  existingLink: string | null
  mobile: string | null
  number: string
  canManage: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [link, setLink] = useState(existingLink)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState("")

  function send() {
    setError(null)
    start(async () => {
      const res = await sendForSignature(id)
      if (!res.ok) return setError(res.error)
      setLink(res.link ?? null)
      router.refresh()
    })
  }

  async function copy() {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  function doCancel() {
    setError(null)
    start(async () => {
      const res = await cancelContract(id, reason)
      if (!res.ok) return setError(res.error)
      setCancelling(false)
      router.refresh()
    })
  }

  const waNumber = (mobile ?? "").replace(/\D/g, "").replace(/^0/, "971")
  const waText = link ? encodeURIComponent(`Hello, please review and sign your contract ${number}: ${link}`) : ""

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <a
          href={`/contracts/${id}/print`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-accent"
        >
          <Download className="h-4 w-4" aria-hidden /> Download / print
        </a>
        {canManage && (status === "draft" || status === "awaiting_signature") && (
          <Button size="sm" onClick={send} disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
            {status === "draft" ? "Send for signing" : "Get signing link"}
          </Button>
        )}
        {canManage && status !== "cancelled" && !cancelling && (
          <Button size="sm" variant="outline" onClick={() => setCancelling(true)}>
            <Ban className="h-4 w-4" aria-hidden /> Cancel contract
          </Button>
        )}
      </div>

      {link && status !== "active" && status !== "cancelled" && (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <span className="text-sm font-medium">Customer signing link</span>
          <div className="flex gap-2">
            <Input readOnly value={link} aria-label="Signing link" className="h-9 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button size="sm" variant="outline" onClick={copy}>
              {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          {waNumber && (
            <a
              href={`https://wa.me/${waNumber}?text=${waText}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 self-start rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" aria-hidden /> Send on WhatsApp
            </a>
          )}
        </div>
      )}

      {cancelling && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
          <label htmlFor="cancel-reason" className="text-sm font-medium">
            Why are you cancelling?
          </label>
          <Input id="cancel-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" variant="danger" onClick={doCancel} disabled={pending}>
              Confirm cancel
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCancelling(false)}>
              Keep contract
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
