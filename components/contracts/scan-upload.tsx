"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { upload } from "@vercel/blob/client"
import { CheckCircle2, Loader2, Paperclip } from "lucide-react"
import { attachContractScan } from "@/lib/actions-contracts"

/** Uploads a paper-contract scan. With `contractId` it attaches straight away; otherwise it fills a hidden `scan_pathname` field. */
export function ScanUpload({ contractId, label = "Upload paper contract scan (photo or PDF)" }: { contractId?: string; label?: string }) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [path, setPath] = useState("")
  const [fileName, setFileName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handle(file: File | undefined) {
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin"
      const blob = await upload(`contract-scans/${crypto.randomUUID()}.${ext}`, file, {
        access: "private",
        contentType: file.type || undefined,
        handleUploadUrl: "/api/invoices/blob-upload",
      })
      if (contractId) {
        const res = await attachContractScan(contractId, blob.pathname)
        if (!res.ok) throw new Error(res.error)
        router.refresh()
      }
      setPath(blob.pathname)
      setFileName(file.name)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed")
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {!contractId && <input type="hidden" name="scan_pathname" value={path} />}
      {path ? (
        <p className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-500">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{fileName} uploaded</span>
        </p>
      ) : (
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border px-3 py-3 text-sm text-muted-foreground hover:bg-secondary/60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Paperclip className="h-4 w-4" aria-hidden />}
          {busy ? "Uploading…" : label}
          <input
            ref={inputRef}
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            disabled={busy}
            onChange={(e) => handle(e.target.files?.[0])}
          />
        </label>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
