"use client"

import { useRef, useState, useTransition } from "react"
import { Card, Input, Label, Select, Textarea, Button } from "@/components/ui"
import { addTransfer } from "@/lib/actions-transfers"
import { RECIPIENT_TYPES, TRANSFER_PURPOSES, type Option, type RecipientType } from "@/lib/business-center/transfers"

export function TransferForm({ staff, suppliers, today }: { staff: Option[]; suppliers: Option[]; today: string }) {
  const formRef = useRef<HTMLFormElement>(null)
  const [recipient, setRecipient] = useState<RecipientType>("staff")
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  return (
    <Card className="p-5">
      <h2 className="text-base font-semibold text-foreground">Record a transfer</h2>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        Log every amount sent from the bank account so the CRM has a full record.
      </p>
      <form
        ref={formRef}
        action={(fd) => {
          setMessage(null)
          startTransition(async () => {
            const res = await addTransfer(fd)
            if (res.ok) {
              formRef.current?.reset()
              setRecipient("staff")
              setMessage({ ok: true, text: "Transfer saved." })
            } else {
              setMessage({ ok: false, text: res.error })
            }
          })
        }}
        className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="transfer_date">Date</Label>
          <Input id="transfer_date" name="transfer_date" type="date" defaultValue={today} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="amount">Amount (AED)</Label>
          <Input id="amount" name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recipient_type">Sent to</Label>
          <Select
            id="recipient_type"
            name="recipient_type"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value as RecipientType)}
          >
            {RECIPIENT_TYPES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          {recipient === "staff" && (
            <>
              <Label htmlFor="staff_id">Staff member</Label>
              <Select id="staff_id" name="staff_id" required defaultValue="">
                <option value="" disabled>
                  Choose staff
                </option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </>
          )}
          {recipient === "supplier" && (
            <>
              <Label htmlFor="supplier_id">Supplier</Label>
              <Select id="supplier_id" name="supplier_id" required defaultValue="">
                <option value="" disabled>
                  Choose supplier
                </option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </>
          )}
          {recipient === "other" && (
            <>
              <Label htmlFor="payee_name">Payee name</Label>
              <Input id="payee_name" name="payee_name" maxLength={200} required />
            </>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purpose">Purpose</Label>
          <Select id="purpose" name="purpose" defaultValue="parts_purchase">
            {TRANSFER_PURPOSES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="from_account">From account</Label>
          <Input id="from_account" name="from_account" maxLength={120} placeholder="e.g. ENBD current" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="reference">Bank reference</Label>
          <Input id="reference" name="reference" maxLength={120} placeholder="Transfer / TT number" />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="notes">Notes</Label>
          <Textarea id="notes" name="notes" maxLength={1000} rows={2} placeholder="What was it for?" />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Save transfer"}
          </Button>
          {message && (
            <p role="status" className={message.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
              {message.text}
            </p>
          )}
        </div>
      </form>
    </Card>
  )
}
