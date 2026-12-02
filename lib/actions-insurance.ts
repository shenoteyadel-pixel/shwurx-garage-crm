"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import {
  ctxCan,
  logAction,
  requireAnyPermission,
  requirePermission,
  type SessionContext,
} from "@/lib/rbac/context"
import {
  APPROVED_ESTIMATE,
  CLAIM_STATUS_LABEL,
  CONTACT_ROLES,
  ESTIMATE_CATEGORIES,
  LABOUR_CATEGORIES,
  OPEN_ESTIMATE,
  PART_TYPES,
  flowIndex,
  forwardStatuses,
  isException,
  isTerminal,
  needsApproval,
  type ClaimStatus,
} from "@/lib/insurance/constants"

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string }

type DB = Awaited<ReturnType<typeof createClient>>

async function run(fn: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const id = await fn()
    return { ok: true, id: id ?? undefined }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" }
  }
}

function text(fd: FormData, key: string): string | null {
  const v = fd.get(key)
  const s = typeof v === "string" ? v.trim() : ""
  return s || null
}

function amount(fd: FormData, key: string, label: string, fallback = 0): number {
  const s = text(fd, key)
  if (s == null) return fallback
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0) throw new Error(`${label} must be zero or a positive number`)
  return round(n)
}

const round = (n: number) => Math.round(n * 100) / 100

function required(v: string | null, label: string): string {
  if (!v) throw new Error(`${label} is required`)
  return v
}

function check(error: { message: string; code?: string } | null, duplicateMessage?: string) {
  if (!error) return
  if (duplicateMessage && error.code === "23505") throw new Error(duplicateMessage)
  throw new Error(error.message)
}

async function addEvent(
  sb: DB,
  ctx: SessionContext,
  claimId: string,
  event: string,
  extra: { from?: string | null; to?: string | null; note?: string | null } = {},
) {
  const { error } = await sb.from("insurance_claim_events").insert({
    claim_id: claimId,
    event,
    from_status: extra.from ?? null,
    to_status: extra.to ?? null,
    note: extra.note ?? null,
    actor_id: ctx.userId,
    actor_name: ctx.name,
  })
  check(error)
}

async function moveClaim(sb: DB, ctx: SessionContext, claimId: string, from: string, to: ClaimStatus, note?: string | null) {
  const { error } = await sb
    .from("insurance_claims")
    .update({ status: to, status_changed_at: new Date().toISOString(), status_reason: note ?? null, updated_at: new Date().toISOString() })
    .eq("id", claimId)
  check(error)
  await addEvent(sb, ctx, claimId, "status_change", { from, to, note })
}

function refreshClaim(claimId: string) {
  revalidatePath(`/insurance/claims/${claimId}`)
  revalidatePath("/insurance/claims")
  revalidatePath("/insurance/approvals")
  revalidatePath("/insurance")
}

// ---------------- Companies ----------------

function companyFields(fd: FormData) {
  const status = text(fd, "status") ?? "active"
  if (!["active", "inactive", "prospect"].includes(status)) throw new Error("Invalid status")
  const docs = (text(fd, "required_documents") ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean)
  return {
    legal_name: required(text(fd, "legal_name"), "Legal name"),
    short_name: text(fd, "short_name"),
    trn: text(fd, "trn"),
    address: text(fd, "address"),
    phone: text(fd, "phone"),
    email: text(fd, "email"),
    website: text(fd, "website"),
    payment_terms_days: Math.round(amount(fd, "payment_terms_days", "Payment terms", 60)),
    status,
    required_documents: docs,
    notes: text(fd, "notes"),
  }
}

export async function createInsuranceCompany(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const { data, error } = await sb
      .from("insurance_companies")
      .insert({ ...companyFields(fd), created_by: ctx.userId })
      .select("id")
      .single()
    check(error)
    await logAction(ctx, "insurance.company_create", "insurance_company", data!.id)
    revalidatePath("/insurance/companies")
    return data!.id as string
  })
}

export async function updateInsuranceCompany(companyId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const { error } = await sb
      .from("insurance_companies")
      .update({ ...companyFields(fd), updated_at: new Date().toISOString() })
      .eq("id", companyId)
    check(error)
    await logAction(ctx, "insurance.company_update", "insurance_company", companyId)
    revalidatePath(`/insurance/companies/${companyId}`)
    revalidatePath("/insurance/companies")
  })
}

export async function addInsuranceContact(companyId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const role = text(fd, "contact_role") ?? "other"
    if (!(CONTACT_ROLES as readonly string[]).includes(role)) throw new Error("Invalid contact role")
    const sb = await createClient()
    const { error } = await sb.from("insurance_contacts").insert({
      company_id: companyId,
      full_name: required(text(fd, "full_name"), "Name"),
      contact_role: role,
      phone: text(fd, "phone"),
      email: text(fd, "email"),
    })
    check(error)
    await logAction(ctx, "insurance.contact_add", "insurance_company", companyId, { role })
    revalidatePath(`/insurance/companies/${companyId}`)
  })
}

export async function setInsuranceContactActive(contactId: string, companyId: string, active: boolean): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const { error } = await sb.from("insurance_contacts").update({ is_active: active }).eq("id", contactId)
    check(error)
    await logAction(ctx, active ? "insurance.contact_activate" : "insurance.contact_deactivate", "insurance_contact", contactId)
    revalidatePath(`/insurance/companies/${companyId}`)
  })
}

export async function addInsuranceContract(companyId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const from = required(text(fd, "effective_from"), "Effective from")
    const to = text(fd, "effective_to")
    if (to && to < from) throw new Error("Effective to must be on or after effective from")
    const terms = text(fd, "payment_terms_days")
    const sb = await createClient()
    const { error } = await sb.from("insurance_contracts").insert({
      company_id: companyId,
      version_label: required(text(fd, "version_label"), "Version name"),
      effective_from: from,
      effective_to: to,
      labour_rate: amount(fd, "labour_rate", "Labour rate"),
      paint_rate: amount(fd, "paint_rate", "Paint rate"),
      parts_markup_pct: amount(fd, "parts_markup_pct", "Parts markup"),
      discount_pct: amount(fd, "discount_pct", "Discount"),
      payment_terms_days: terms ? Math.round(amount(fd, "payment_terms_days", "Payment terms")) : null,
      notes: text(fd, "notes"),
      created_by: ctx.userId,
    })
    check(error)
    await logAction(ctx, "insurance.contract_add", "insurance_company", companyId, { from, to })
    revalidatePath(`/insurance/companies/${companyId}`)
  })
}

// ---------------- Claims ----------------

export async function createInsuranceClaim(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const companyId = required(text(fd, "company_id"), "Insurance company")
    const jobId = required(text(fd, "job_id"), "Job card")
    const claimType = text(fd, "claim_type") ?? "comprehensive"
    if (!["comprehensive", "third_party"].includes(claimType)) throw new Error("Invalid claim type")

    const { data: job } = await sb.from("jobs").select("id, customer_id, vehicle_id, deleted_at").eq("id", jobId).maybeSingle()
    if (!job || job.deleted_at) throw new Error("Job card not found")

    const { data: open } = await sb
      .from("insurance_claims")
      .select("claim_ref")
      .eq("job_id", jobId)
      .not("status", "in", "(closed,cancelled,rejected,total_loss)")
      .limit(1)
    if (open && open.length) throw new Error(`This job card already has an open claim (${open[0].claim_ref})`)

    const accident = text(fd, "accident_date")
    const day = accident ?? new Date().toISOString().slice(0, 10)
    const { data: contract } = await sb
      .from("insurance_contracts")
      .select("id")
      .eq("company_id", companyId)
      .lte("effective_from", day)
      .or(`effective_to.is.null,effective_to.gte.${day}`)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle()

    const { data, error } = await sb
      .from("insurance_claims")
      .insert({
        company_id: companyId,
        contract_id: contract?.id ?? null,
        job_id: jobId,
        customer_id: job.customer_id,
        vehicle_id: job.vehicle_id,
        claim_type: claimType,
        claim_number: text(fd, "claim_number"),
        policy_number: text(fd, "policy_number"),
        police_report_number: text(fd, "police_report_number"),
        accident_date: accident,
        customer_excess: amount(fd, "customer_excess", "Customer excess"),
        betterment: amount(fd, "betterment", "Betterment"),
        coverage_notes: text(fd, "coverage_notes"),
        towing: fd.get("towing") === "on",
        coordinator_id: ctx.userId,
        created_by: ctx.userId,
      })
      .select("id, claim_ref")
      .single()
    check(error, "This claim number is already used for this insurance company")

    await addEvent(sb, ctx, data!.id, "created", {
      to: "vehicle_received",
      note: contract ? null : "No active contract found for this date; pricing must be entered manually.",
    })
    await logAction(ctx, "insurance.claim_create", "insurance_claim", data!.id, { ref: data!.claim_ref, jobId })
    refreshClaim(data!.id)
    return data!.id as string
  })
}

export async function updateInsuranceClaim(claimId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const { error } = await sb
      .from("insurance_claims")
      .update({
        claim_number: text(fd, "claim_number"),
        policy_number: text(fd, "policy_number"),
        police_report_number: text(fd, "police_report_number"),
        accident_date: text(fd, "accident_date"),
        surveyor_contact_id: text(fd, "surveyor_contact_id"),
        customer_excess: amount(fd, "customer_excess", "Customer excess"),
        betterment: amount(fd, "betterment", "Betterment"),
        coverage_notes: text(fd, "coverage_notes"),
        approval_reference: text(fd, "approval_reference"),
        towing: fd.get("towing") === "on",
        updated_at: new Date().toISOString(),
      })
      .eq("id", claimId)
    check(error, "This claim number is already used for this insurance company")
    await addEvent(sb, ctx, claimId, "details_updated")
    await logAction(ctx, "insurance.claim_update", "insurance_claim", claimId)
    refreshClaim(claimId)
  })
}

export async function changeClaimStatus(claimId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireAnyPermission(["insurance.manage", "insurance.approve"])
    const sb = await createClient()
    const to = required(text(fd, "to"), "New status") as ClaimStatus
    const reason = text(fd, "reason")
    if (!(to in CLAIM_STATUS_LABEL)) throw new Error("Unknown status")

    const { data: claim } = await sb.from("insurance_claims").select("status").eq("id", claimId).maybeSingle()
    if (!claim) throw new Error("Claim not found")
    const from = claim.status as ClaimStatus

    if (isException(to)) {
      if (!ctxCan(ctx, "insurance.approve")) {
        throw new Error("Only staff with insurance approval rights can reject, cancel or mark a claim as total loss")
      }
      if (isTerminal(from)) throw new Error("This claim is already closed")
      if (!reason) throw new Error("Give a reason")
    } else {
      if (!ctxCan(ctx, "insurance.manage")) throw new Error("You can't move claims through the repair workflow")
      if (!forwardStatuses(from).includes(to as never)) {
        throw new Error(`A claim can't move from "${CLAIM_STATUS_LABEL[from]}" to "${CLAIM_STATUS_LABEL[to]}"`)
      }
      if (needsApproval(to)) {
        const { count } = await sb
          .from("insurance_estimates")
          .select("id", { count: "exact", head: true })
          .eq("claim_id", claimId)
          .in("status", APPROVED_ESTIMATE)
        if (!count) {
          throw new Error("No insurer approval is recorded yet. Record the approval on the estimate before ordering parts or starting repairs.")
        }
      }
      if (from === "repair_in_progress" && to === "quality_control") {
        const { count } = await sb
          .from("insurance_estimates")
          .select("id", { count: "exact", head: true })
          .eq("claim_id", claimId)
          .eq("kind", "supplementary")
          .in("status", OPEN_ESTIMATE)
        if (count) throw new Error("A supplementary estimate is still open. Get it decided before quality control.")
      }
    }

    await moveClaim(sb, ctx, claimId, from, to, reason)
    await logAction(ctx, "insurance.claim_status", "insurance_claim", claimId, { from, to })
    refreshClaim(claimId)
  })
}

// ---------------- Estimates ----------------

export async function createInsuranceEstimate(claimId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const kind = text(fd, "kind") === "supplementary" ? "supplementary" : "original"

    const { data: claim } = await sb.from("insurance_claims").select("status").eq("id", claimId).maybeSingle()
    if (!claim) throw new Error("Claim not found")
    if (isTerminal(claim.status)) throw new Error("This claim is closed")

    const { data: list } = await sb
      .from("insurance_estimates")
      .select("id, version, kind, status")
      .eq("claim_id", claimId)
      .order("version", { ascending: true })
    const estimates = list ?? []

    if (estimates.some((e) => OPEN_ESTIMATE.includes(e.status))) {
      throw new Error("Finish the open estimate first (submit it or get it decided)")
    }
    const approvedOriginal = estimates.find((e) => e.kind === "original" && APPROVED_ESTIMATE.includes(e.status))
    if (kind === "original" && approvedOriginal) {
      throw new Error("The original estimate is already approved. Add a supplementary estimate for extra damage.")
    }
    if (kind === "supplementary" && !approvedOriginal) {
      throw new Error("A supplementary estimate can only be added after the original estimate is approved")
    }

    const version = (estimates.at(-1)?.version ?? 0) + 1
    const parent = [...estimates].reverse().find((e) => (kind === "original" ? e.kind === "original" : true))
    const { data, error } = await sb
      .from("insurance_estimates")
      .insert({
        claim_id: claimId,
        version,
        kind,
        parent_id: parent?.id ?? null,
        notes: text(fd, "notes"),
        created_by: ctx.userId,
      })
      .select("id")
      .single()
    check(error)
    await addEvent(sb, ctx, claimId, "estimate_created", { note: `Version ${version} (${kind})` })
    await logAction(ctx, "insurance.estimate_create", "insurance_claim", claimId, { version, kind })
    refreshClaim(claimId)
    return data!.id as string
  })
}

export async function addEstimateItem(estimateId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const { data: est } = await sb
      .from("insurance_estimates")
      .select("id, status, claim_id, claim:insurance_claims(contract_id)")
      .eq("id", estimateId)
      .maybeSingle()
    if (!est) throw new Error("Estimate not found")
    if (est.status !== "draft") throw new Error("Only draft estimates can be changed. Create a supplementary estimate instead.")

    const category = required(text(fd, "category"), "Category")
    if (!(ESTIMATE_CATEGORIES as readonly string[]).includes(category)) throw new Error("Invalid category")
    const description = required(text(fd, "description"), "Description")
    const partType = text(fd, "part_type")
    if (partType && !(PART_TYPES as readonly string[]).includes(partType)) throw new Error("Invalid part type")

    const quantity = amount(fd, "quantity", "Quantity", 1)
    if (quantity <= 0) throw new Error("Quantity must be more than zero")
    const hours = amount(fd, "labour_hours", "Labour hours")
    const enteredPrice = amount(fd, "unit_price", "Unit price")

    const claimRel = est.claim as unknown as { contract_id: string | null } | null
    let contract: { labour_rate: number; paint_rate: number; parts_markup_pct: number; discount_pct: number } | null = null
    if (claimRel?.contract_id) {
      const { data } = await sb
        .from("insurance_contracts")
        .select("labour_rate, paint_rate, parts_markup_pct, discount_pct")
        .eq("id", claimRel.contract_id)
        .maybeSingle()
      contract = data
    }

    let unitPrice: number
    let gross: number
    if (LABOUR_CATEGORIES.has(category) && hours > 0) {
      const contractRate = Number(category === "painting" ? contract?.paint_rate : contract?.labour_rate) || 0
      unitPrice = enteredPrice > 0 ? enteredPrice : contractRate
      if (!unitPrice) throw new Error("Enter a rate per hour (no contract rate is set for this insurer)")
      gross = round(hours * unitPrice * quantity)
    } else {
      if (!enteredPrice) throw new Error(LABOUR_CATEGORIES.has(category) ? "Enter labour hours or a fixed price" : "Enter a unit price")
      const markup = category === "parts" ? Number(contract?.parts_markup_pct) || 0 : 0
      unitPrice = round(enteredPrice * (1 + markup / 100))
      gross = round(unitPrice * quantity)
    }

    const discount =
      text(fd, "discount") == null
        ? round((gross * (Number(contract?.discount_pct) || 0)) / 100)
        : amount(fd, "discount", "Discount")
    if (discount > gross) throw new Error("Discount can't be more than the line total")

    const { count } = await sb
      .from("insurance_estimate_items")
      .select("id", { count: "exact", head: true })
      .eq("estimate_id", estimateId)

    const { error } = await sb.from("insurance_estimate_items").insert({
      estimate_id: estimateId,
      category,
      description,
      part_type: category === "parts" ? partType : null,
      quantity,
      labour_hours: hours,
      unit_price: unitPrice,
      discount,
      requested_amount: round(gross - discount),
      sort_order: count ?? 0,
    })
    check(error)
    await logAction(ctx, "insurance.estimate_item_add", "insurance_estimate", estimateId, { category })
    refreshClaim(est.claim_id)
  })
}

export async function removeEstimateItem(itemId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const { data: item } = await sb
      .from("insurance_estimate_items")
      .select("id, estimate:insurance_estimates(claim_id, status)")
      .eq("id", itemId)
      .maybeSingle()
    if (!item) throw new Error("Line not found")
    const est = item.estimate as unknown as { claim_id: string; status: string }
    if (est.status !== "draft") throw new Error("Only draft estimates can be changed")
    const { error } = await sb.from("insurance_estimate_items").delete().eq("id", itemId)
    check(error)
    await logAction(ctx, "insurance.estimate_item_remove", "insurance_estimate_item", itemId)
    refreshClaim(est.claim_id)
  })
}

export async function submitInsuranceEstimate(estimateId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.manage")
    const sb = await createClient()
    const { data: est } = await sb
      .from("insurance_estimates")
      .select("id, status, kind, version, claim_id, claim:insurance_claims(status)")
      .eq("id", estimateId)
      .maybeSingle()
    if (!est) throw new Error("Estimate not found")
    if (est.status !== "draft") throw new Error("This estimate has already been submitted")
    const { count } = await sb
      .from("insurance_estimate_items")
      .select("id", { count: "exact", head: true })
      .eq("estimate_id", estimateId)
    if (!count) throw new Error("Add at least one line before submitting")

    const { error } = await sb
      .from("insurance_estimates")
      .update({ status: "submitted", submitted_at: new Date().toISOString() })
      .eq("id", estimateId)
    check(error)
    await addEvent(sb, ctx, est.claim_id, "estimate_submitted", { note: `Version ${est.version} (${est.kind})` })

    const claimStatus = (est.claim as unknown as { status: string }).status
    if (est.kind === "original" && flowIndex(claimStatus) >= 0 && flowIndex(claimStatus) < flowIndex("awaiting_approval")) {
      await moveClaim(sb, ctx, est.claim_id, claimStatus, "awaiting_approval", "Estimate submitted")
    } else if (est.kind === "supplementary" && claimStatus === "repair_in_progress") {
      await moveClaim(sb, ctx, est.claim_id, claimStatus, "supplementary_approval", "Supplementary estimate submitted")
    }
    await logAction(ctx, "insurance.estimate_submit", "insurance_estimate", estimateId)
    refreshClaim(est.claim_id)
  })
}

type ItemRow = { id: string; requested_amount: number; decision: string; estimate_id: string }

async function applyDecision(
  sb: DB,
  ctx: SessionContext,
  item: ItemRow,
  decision: string,
  partialAmount: number | null,
  note: string | null,
  reference: string | null,
  surveyorId: string | null,
) {
  const requested = Number(item.requested_amount)
  let approved = 0
  if (decision === "approved") approved = requested
  if (decision === "partial") {
    if (partialAmount == null || partialAmount <= 0 || partialAmount >= requested) {
      throw new Error("For a partial approval, enter an approved amount above zero and below the requested amount")
    }
    approved = partialAmount
  }
  const rejected = decision === "changes_requested" ? 0 : round(requested - approved)

  const { error: logErr } = await sb.from("insurance_approvals").insert({
    estimate_id: item.estimate_id,
    item_id: item.id,
    decision,
    requested_amount: requested,
    approved_amount: approved,
    note,
    approval_reference: reference,
    surveyor_contact_id: surveyorId,
    recorded_by: ctx.userId,
    recorded_name: ctx.name,
  })
  check(logErr)

  const { error } = await sb
    .from("insurance_estimate_items")
    .update({ decision, approved_amount: approved, rejected_amount: rejected, decision_note: note })
    .eq("id", item.id)
  check(error)
}

async function finalizeEstimate(sb: DB, ctx: SessionContext, estimateId: string, reference: string | null) {
  const { data: est } = await sb
    .from("insurance_estimates")
    .select("id, kind, version, claim_id, claim:insurance_claims(status)")
    .eq("id", estimateId)
    .single()
  const { data: items } = await sb.from("insurance_estimate_items").select("decision").eq("estimate_id", estimateId)
  const decisions = (items ?? []).map((i) => i.decision as string)
  if (!est || decisions.length === 0 || decisions.includes("pending")) return

  let status: string
  if (decisions.includes("changes_requested")) status = "changes_requested"
  else if (decisions.every((d) => d === "approved")) status = "approved"
  else if (decisions.every((d) => d === "rejected")) status = "rejected"
  else status = "partially_approved"

  const { error } = await sb
    .from("insurance_estimates")
    .update({ status, decided_at: new Date().toISOString() })
    .eq("id", estimateId)
  check(error)
  await addEvent(sb, ctx, est.claim_id, "estimate_decided", { note: `Version ${est.version}: ${status.replace(/_/g, " ")}` })

  const claimStatus = (est.claim as unknown as { status: string }).status
  if (APPROVED_ESTIMATE.includes(status)) {
    if (est.kind === "original" && flowIndex(claimStatus) >= 0 && flowIndex(claimStatus) < flowIndex("approved")) {
      if (reference) {
        await sb.from("insurance_claims").update({ approval_reference: reference }).eq("id", est.claim_id)
      }
      await moveClaim(sb, ctx, est.claim_id, claimStatus, "approved", reference ? `Approval ref ${reference}` : "Insurer approved estimate")
    } else if (est.kind === "supplementary" && claimStatus === "supplementary_approval") {
      await moveClaim(sb, ctx, est.claim_id, claimStatus, "repair_in_progress", "Supplementary approved")
    }
  } else if (est.kind === "supplementary" && claimStatus === "supplementary_approval") {
    await moveClaim(sb, ctx, est.claim_id, claimStatus, "repair_in_progress", `Supplementary ${status.replace(/_/g, " ")}; extra work not authorised`)
  }
}

const DECISIONS = ["approved", "partial", "rejected", "changes_requested"]

export async function recordItemDecision(itemId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.approve")
    const sb = await createClient()
    const decision = required(text(fd, "decision"), "Decision")
    if (!DECISIONS.includes(decision)) throw new Error("Invalid decision")

    const { data: item } = await sb
      .from("insurance_estimate_items")
      .select("id, requested_amount, decision, estimate_id, estimate:insurance_estimates(status, claim_id)")
      .eq("id", itemId)
      .maybeSingle()
    if (!item) throw new Error("Line not found")
    const est = item.estimate as unknown as { status: string; claim_id: string }
    if (est.status !== "submitted") throw new Error("Decisions can only be recorded on an estimate that is with the insurer")

    const partial = text(fd, "approved_amount") == null ? null : amount(fd, "approved_amount", "Approved amount")
    const reference = text(fd, "approval_reference")
    await applyDecision(sb, ctx, item as ItemRow, decision, partial, text(fd, "note"), reference, text(fd, "surveyor_contact_id"))
    await finalizeEstimate(sb, ctx, item.estimate_id, reference)
    await logAction(ctx, "insurance.item_decision", "insurance_estimate_item", itemId, { decision })
    refreshClaim(est.claim_id)
  })
}

export async function approveRemainingItems(estimateId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("insurance.approve")
    const sb = await createClient()
    const { data: est } = await sb.from("insurance_estimates").select("status, claim_id").eq("id", estimateId).maybeSingle()
    if (!est) throw new Error("Estimate not found")
    if (est.status !== "submitted") throw new Error("This estimate is not with the insurer")

    const { data: items } = await sb
      .from("insurance_estimate_items")
      .select("id, requested_amount, decision, estimate_id")
      .eq("estimate_id", estimateId)
      .eq("decision", "pending")
    if (!items?.length) throw new Error("No pending lines left")

    const reference = text(fd, "approval_reference")
    const surveyor = text(fd, "surveyor_contact_id")
    for (const item of items) {
      await applyDecision(sb, ctx, item as ItemRow, "approved", null, "Approved with remaining lines", reference, surveyor)
    }
    await finalizeEstimate(sb, ctx, estimateId, reference)
    await logAction(ctx, "insurance.items_approve_all", "insurance_estimate", estimateId, { count: items.length })
    refreshClaim(est.claim_id)
  })
}
