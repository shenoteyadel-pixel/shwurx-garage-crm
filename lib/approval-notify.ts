import { createServiceClient } from "@/lib/supabase/server"
import { notifyByPermission } from "@/lib/actions-notifications"
import { getJobApprovals as loadSignedApprovals } from "@/lib/quote-invoice"
import { loadApprovedToOrder } from "@/lib/approved-to-order"
import { notifyUsers } from "@/lib/attendance-notify"
import { revalidatePath } from "next/cache"

/**
 * Staff-side notification that a customer has responded. Called from the public
 * submit route after the RPC records the signed decision.
 */
/**
 * Every line on a signed request carries a decision (approved or declined), so a
 * signed submission means all lines are decided. Management gets one summary.
 */
export async function notifyManagementAllLinesDecided(
  jobId: string,
  status: string,
  approvedTotal: number,
  totalConfirmed: boolean,
) {
  const svc = createServiceClient()
  const { data: job } = await svc.from("jobs").select("job_number").eq("id", jobId).maybeSingle()
  const outcome = status === "rejected" ? "declined all lines" : status === "partial" ? "approved some lines" : "approved all lines"
  await notifyByPermission("settings.manage", {
    title: "All quotation lines decided",
    body: `Job ${job?.job_number ?? ""}: customer ${outcome}. Approved total ${approvedTotal.toFixed(2)} AED${
      status === "rejected" ? "" : totalConfirmed ? ", final total confirmed by customer." : ", final total NOT confirmed. Check before starting."
    }`,
    type: "approval",
    link: `/jobs/${jobId}`,
  })
}

export async function notifyApprovalDecision(jobId: string, status: string) {
  const svc = createServiceClient()
  const { data: job } = await svc.from("jobs").select("job_number").eq("id", jobId).maybeSingle()
  const jobNo = job?.job_number ?? "a job"

  // Reflect the outcome on the legacy job flags (approved/partial => approved gate).
  const approvalStatus = status === "rejected" ? "rejected" : "approved"
  await svc
    .from("jobs")
    .update({ approval_status: approvalStatus, updated_at: new Date().toISOString() })
    .eq("id", jobId)

  const label =
    status === "approved"
      ? "approved the quotation"
      : status === "partial"
        ? "approved part of the quotation"
        : status === "rejected"
          ? "declined the quotation"
          : "responded to the quotation"

  await notifyByPermission("quotations.view", {
    title: `Customer ${label}`,
    body: `Job ${jobNo}: the customer has signed and submitted their decision.`,
    type: "approval",
    link: `/jobs/${jobId}`,
  })

  if (approvalStatus === "approved") {
    const { data: settings } = await svc.from("settings").select("parts_release_mode").eq("id", 1).maybeSingle()
    const mode = settings?.parts_release_mode === "advisor" ? "advisor" : "auto"
    if (mode === "auto") {
      const released = await releaseJobParts(jobId, jobNo, null, false)
      await notifyPurchasersOfApproval(jobId, jobNo, status, released)
    } else {
      await notifyByPermission("quotations.edit", {
        title: "Parts ready to send to purchaser",
        body: `Job ${jobNo}: the customer approved. Review the parts and send them to purchasing.`,
        type: "approval",
        link: `/jobs/${jobId}`,
      })
    }
  }
  revalidatePath(`/jobs/${jobId}`)
  revalidatePath("/parts")
}

/**
 * Alerts purchasing with exactly the parts the customer approved in the signed
 * quotation (declined lines excluded), linking straight to Approved to Order.
 */
async function notifyPurchasersOfApproval(jobId: string, jobNo: string, status: string, releasedCount: number) {
  const svc = createServiceClient()
  const approval = (await loadSignedApprovals(svc, [jobId])).get(jobId)
  const approved = approval?.approved ?? []
  const declined = approval?.declined.length ?? 0
  const count = Math.max(approved.length, releasedCount)
  if (count === 0) return

  const preview = approved
    .slice(0, 3)
    .map((p) => (p.quantity > 1 ? `${p.name} x${p.quantity}` : p.name))
    .join(", ")
  const more = approved.length > 3 ? ` +${approved.length - 3} more` : ""
  const partialNote = status === "partial" && declined > 0 ? ` (${declined} declined, not to order)` : ""

  const orderNote = await notifyOrderAssignment(jobId, jobNo)
  await notifyByPermission("purchase_orders.manage", {
    title: "Customer approved parts - ready to order",
    body: `Job ${jobNo}: ${count} approved part${count === 1 ? "" : "s"} to order${partialNote}.${preview ? ` ${preview}${more}` : ""}${orderNote}`,
    type: "parts",
    link: "/purchasing/approved",
  })
  revalidatePath("/purchasing/approved")
}

/**
 * Tells the purchaser whose quote won that they place the order, and any other
 * purchaser who quoted the same car not to. Returns a short line naming who orders
 * for the team-wide notification.
 */
async function notifyOrderAssignment(jobId: string, jobNo: string): Promise<string> {
  const [job] = await loadApprovedToOrder([jobId])
  const orderer = job?.orderer
  if (!orderer) return " No supplier quote yet. Whoever quotes first should order."

  const supplier = orderer.supplier ? ` from ${orderer.supplier}` : ""
  await notifyUsers([orderer.userId], {
    title: "You order these parts",
    body: `Job ${jobNo}: the customer approved. Order the parts${supplier} using your quote ${orderer.quoteLabel}.`,
    type: "parts",
    link: "/purchasing/approved",
  })

  const others = [
    ...new Set(job.quotes.map((q) => q.quotedById).filter((id): id is string => Boolean(id) && id !== orderer.userId)),
  ]
  if (others.length) {
    await notifyUsers(others, {
      title: "Do not order - another purchaser is ordering",
      body: `Job ${jobNo}: ${orderer.name} will order the approved parts (quote ${orderer.quoteLabel}). Do not order from your quote.`,
      type: "parts",
      link: "/purchasing/approved",
    })
  }
  return ` ${orderer.name} will order.`
}

/** Marks every not-yet-released part on the job as released and optionally alerts purchasing. */
export async function releaseJobParts(jobId: string, jobNo: string, userId: string | null, notify = true): Promise<number> {
  const svc = createServiceClient()
  const { data } = await svc
    .from("parts_requests")
    .update({ released_at: new Date().toISOString(), released_by: userId })
    .eq("job_id", jobId)
    .is("released_at", null)
    .is("deleted_at", null)
    .eq("status", "required")
    .select("id")
  const count = data?.length ?? 0
  if (notify && count > 0) {
    const orderNote = await notifyOrderAssignment(jobId, jobNo)
    await notifyByPermission("purchase_orders.manage", {
      title: "Approved parts to order",
      body: `Job ${jobNo}: ${count} approved part${count === 1 ? "" : "s"} ready to purchase.${orderNote}`,
      type: "parts",
      link: "/purchasing/approved",
    })
  }
  return count
}
