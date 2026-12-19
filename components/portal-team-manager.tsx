"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { MapPin, Trash2, UserPlus, Users } from "lucide-react"
import { Button, Input, Label, Select } from "@/components/ui"
import {
  addCustomerBranch,
  invitePortalTeamMember,
  removeCustomerBranch,
  updatePortalMember,
} from "@/lib/actions-portal-account"

export type TeamMember = { id: string; name: string; email: string | null; role: "owner" | "finance" | "viewer"; active: boolean }
export type TeamBranch = { id: string; name: string; address: string | null; contact_name: string | null; contact_phone: string | null }

const ROLE_HELP: Record<TeamMember["role"], string> = {
  owner: "Owner — everything, plus manage team and branches",
  finance: "Finance — view, pay invoices and add PO numbers",
  viewer: "Viewer — view only, can't pay",
}
const ROLE_LABEL: Record<TeamMember["role"], string> = { owner: "Owner", finance: "Finance", viewer: "Viewer" }

function Message({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null
  return (
    <p
      role={msg.ok ? "status" : "alert"}
      className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-red-500/10 text-red-400"}`}
    >
      {msg.text}
    </p>
  )
}

export function PortalTeamManager({
  isOwner,
  currentUserId,
  members,
  branches,
}: {
  isOwner: boolean
  currentUserId: string
  members: TeamMember[]
  branches: TeamBranch[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [teamMsg, setTeamMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [branchMsg, setBranchMsg] = useState<{ ok: boolean; text: string } | null>(null)

  function invite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    setTeamMsg(null)
    start(async () => {
      const res = await invitePortalTeamMember({ fullName: fd.get("fullName"), email: fd.get("email"), role: fd.get("role") })
      if (!res.ok) return setTeamMsg({ ok: false, text: res.error })
      form.reset()
      setTeamMsg({
        ok: true,
        text: res.emailSent ? "Added. We emailed them a link to open the portal." : "Added, but the email didn't send. They can sign in with an email code.",
      })
      router.refresh()
    })
  }

  function update(id: string, patch: { role?: TeamMember["role"]; active?: boolean }) {
    setTeamMsg(null)
    start(async () => {
      const res = await updatePortalMember(id, patch)
      if (!res.ok) return setTeamMsg({ ok: false, text: res.error })
      router.refresh()
    })
  }

  function addBranch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    setBranchMsg(null)
    start(async () => {
      const res = await addCustomerBranch({
        name: fd.get("name"),
        address: fd.get("address"),
        contactName: fd.get("contactName"),
        contactPhone: fd.get("contactPhone"),
      })
      if (!res.ok) return setBranchMsg({ ok: false, text: res.error })
      form.reset()
      router.refresh()
    })
  }

  function removeBranch(id: string, name: string) {
    if (!window.confirm(`Remove the branch "${name}"?`)) return
    setBranchMsg(null)
    start(async () => {
      const res = await removeCustomerBranch(id)
      if (!res.ok) return setBranchMsg({ ok: false, text: res.error })
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="team-heading" className="flex flex-col gap-3">
        <h2 id="team-heading" className="flex items-center gap-2 text-sm font-semibold">
          <Users className="h-4 w-4 text-primary" aria-hidden /> People with access ({members.length})
        </h2>
        {!isOwner && (
          <p className="text-xs text-muted-foreground">Only an owner can add people or change their access.</p>
        )}
        <ul className="flex flex-col gap-2">
          {members.map((m) => {
            const self = m.id === currentUserId
            return (
              <li
                key={m.id}
                className={`flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center ${m.active ? "" : "opacity-60"}`}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="font-medium">
                    {m.name} {self && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                  </p>
                  {m.email && <p className="truncate text-xs text-muted-foreground">{m.email}</p>}
                  {!m.active && <p className="text-xs text-red-400">Switched off — can&apos;t sign in to the portal</p>}
                </div>
                {isOwner && !self ? (
                  <div className="flex items-center gap-2">
                    <label htmlFor={`role-${m.id}`} className="sr-only">
                      Role for {m.name}
                    </label>
                    <Select
                      id={`role-${m.id}`}
                      value={m.role}
                      disabled={pending}
                      onChange={(e) => update(m.id, { role: e.target.value as TeamMember["role"] })}
                      className="h-9 w-32"
                    >
                      <option value="owner">Owner</option>
                      <option value="finance">Finance</option>
                      <option value="viewer">Viewer</option>
                    </Select>
                    <Button variant="outline" size="sm" disabled={pending} onClick={() => update(m.id, { active: !m.active })}>
                      {m.active ? "Switch off" : "Switch on"}
                    </Button>
                  </div>
                ) : (
                  <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{ROLE_LABEL[m.role]}</span>
                )}
              </li>
            )
          })}
        </ul>
        <Message msg={teamMsg} />

        {isOwner && (
          <form onSubmit={invite} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <UserPlus className="h-4 w-4 text-primary" aria-hidden /> Add a person
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="inv-name">Name</Label>
                <Input id="inv-name" name="fullName" required maxLength={120} autoComplete="off" />
              </div>
              <div>
                <Label htmlFor="inv-email">Email</Label>
                <Input id="inv-email" name="email" type="email" required maxLength={254} autoComplete="off" />
              </div>
            </div>
            <div>
              <Label htmlFor="inv-role">Access</Label>
              <Select id="inv-role" name="role" defaultValue="finance">
                {(Object.keys(ROLE_HELP) as TeamMember["role"][]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_HELP[r]}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" disabled={pending} className="self-start">
              {pending ? "Adding…" : "Add and send invite"}
            </Button>
          </form>
        )}
      </section>

      <section aria-labelledby="branch-heading" className="flex flex-col gap-3">
        <h2 id="branch-heading" className="flex items-center gap-2 text-sm font-semibold">
          <MapPin className="h-4 w-4 text-primary" aria-hidden /> Branches ({branches.length})
        </h2>
        {branches.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">No branches added yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {branches.map((b) => (
              <li key={b.id} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="font-medium">{b.name}</p>
                  {b.address && <p className="text-xs text-muted-foreground">{b.address}</p>}
                  {(b.contact_name || b.contact_phone) && (
                    <p className="text-xs text-muted-foreground">{[b.contact_name, b.contact_phone].filter(Boolean).join(" · ")}</p>
                  )}
                </div>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => removeBranch(b.id, b.name)}
                    disabled={pending}
                    aria-label={`Remove ${b.name}`}
                    className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <Message msg={branchMsg} />

        {isOwner && (
          <form onSubmit={addBranch} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold">Add a branch</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="br-name">Branch name</Label>
                <Input id="br-name" name="name" required maxLength={120} />
              </div>
              <div>
                <Label htmlFor="br-address">Address</Label>
                <Input id="br-address" name="address" maxLength={300} />
              </div>
              <div>
                <Label htmlFor="br-contact">Contact person</Label>
                <Input id="br-contact" name="contactName" maxLength={120} />
              </div>
              <div>
                <Label htmlFor="br-phone">Contact phone</Label>
                <Input id="br-phone" name="contactPhone" type="tel" maxLength={40} />
              </div>
            </div>
            <Button type="submit" disabled={pending} className="self-start">
              {pending ? "Saving…" : "Add branch"}
            </Button>
          </form>
        )}
      </section>
    </div>
  )
}
