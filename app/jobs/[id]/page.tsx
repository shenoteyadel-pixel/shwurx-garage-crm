import { notFound } from "next/navigation"
import { QcMark } from "@/components/qc-mark"
import Link from "next/link"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { reconcileJobParts } from "@/lib/job-parts-reconcile"
import { bucketParts, classifyPartRows, reconcilePartsRequests } from "@/lib/parts-requests-reconcile"
import { AppShell } from "@/components/app-shell"
import { Badge, Card, UAEPlate } from "@/components/ui"
import { StageStepper } from "@/components/stage-stepper"
import { JobStagePanel } from "@/components/job-stage-panel"
import { QuotationBuilder, type CatalogPart } from "@/components/quotation-builder"
import { SmartMergeParts } from "@/components/smart-merge-parts"
import { PartsManager } from "@/components/parts-manager"
import { ManualPurchasePart } from "@/components/manual-purchase-part"
import { SendPartsToPurchaser } from "@/components/send-parts-to-purchaser"
import { getSettings } from "@/lib/settings"
import { getActiveLabourTypes } from "@/lib/labour-types"
import { AddonServices } from "@/components/addon-services"
import { getJobAddons } from "@/lib/actions-addons"
import { ApprovalsPanel } from "@/components/approvals-panel"
import { getJobApprovals } from "@/lib/actions-approvals"
import { JobPhotos } from "@/components/job-photos"
import { StaffAssign, type JobTech } from "@/components/staff-assign"
import { photoKindsForTrade, tradeFromTitle, tradeUsesDiagnosis, type Trade } from "@/lib/trades"
import { CarExpensesManager, type CarExpense } from "@/components/car-expenses-manager"
import { EditJobVehicle } from "@/components/edit-job-vehicle"
import { ctxCanAny, getSessionContext } from "@/lib/rbac/context"
import { getAssignableStaff } from "@/lib/staff-directory"
import { JobCustomerAccess } from "@/components/job-customer-access"
import { RepairDetails } from "@/components/repair-details"
import { DiagnosticsPanel, type DiagnosticTest } from "@/components/diagnostics-panel"
import { WorkOverridePanel, type OverrideView } from "@/components/work-override-panel"
import { InspectionPanel } from "@/components/inspection/inspection-panel"
import { FullInspectionPanel, type FullInspectionData } from "@/components/inspection/full-inspection-panel"
import { JobTypeSwitch } from "@/components/job-type-switch"
import { ComebackBanner, CreateComebackButton, type ComebackInfo } from "@/components/comeback-panel"
import { TransferRecommendedParts } from "@/components/transfer-recommended-parts"
import { JobReviewBox, type JobReview } from "@/components/job-review-box"
import { getRecommendedParts } from "@/lib/invoice-readiness"
import { loadActiveContracts } from "@/lib/contract-claims"
import { ShieldCheck as ContractIcon } from "lucide-react"
import { normalizeChecklist, type JobType } from "@/lib/full-inspection-config"
import { TechnicianJobCard } from "@/components/technician-job-card"
import { TechPartsRequest } from "@/components/tech-parts-request"
import { classifyLabour } from "@/lib/labour-report"
import { AssignTaskPanel, type JobTask } from "@/components/technician/assign-task-panel"
import { MasterTechCard } from "@/components/technician/master-tech-card"
import { MASTER_ELIGIBLE_ROLES, MASTER_TASK_TRADES, isMasterTeamMember } from "@/lib/master-tech"
import { BrandLogo, VehicleVisual } from "@/components/vehicle-visual"
import { RefreshVehicleImageButton } from "@/components/refresh-vehicle-image"
import { STAGE_MAP, QC_STATUSES, canViewPrices, type Stage } from "@/lib/constants"
import { canViewCustomerContact } from "@/lib/rbac/visibility"
import { formatDate } from "@/lib/utils"
import { findJobDuplicateParts } from "@/lib/part-costs"
import { DuplicatePartsDialog } from "@/components/duplicate-parts-dialog"
import { JobSectionTabs } from "@/components/job-section-tabs"
import { AddonSalesPanel } from "@/components/addon-sales-panel"
import { loadJobAddonPanel } from "@/lib/addon-sales-data"
import { JobBillingPanel, type JobInvoice, type JobPayment } from "@/components/job-billing-panel"
import { JobDepositPanel, type JobDeposit } from "@/components/job-deposit-panel"
import {
  ArrowLeft,
  Phone,
  Gauge,
  Hash,
  Fingerprint,
  Palette,
  Car,
  CalendarClock,
  FileText,
  ShoppingCart,
  FolderOpen,
  MessageSquareWarning,
} from "lucide-react"

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user!.id)
    .maybeSingle()

  const { data: job } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle()
  if (!job || job.deleted_at) notFound()

  // Jobs whose bills landed before auto-merge existed (or via an older path) still carry the
  // quoted line next to the bought one. Fold them together before reading the card.
  try {
    await reconcileJobParts(createServiceClient(), id)
    await reconcilePartsRequests(createServiceClient(), id)
  } catch (e) {
    console.error("[job page] parts reconcile failed", id, e)
  }

  const { data: photos } = await supabase
    .from("vehicle_photos")
    .select("id, url, kind, caption, uploaded_by")
    .eq("job_id", id)
    .is("deleted_at", null)
    .order("created_at")

  const { data: pricedQuotation } = await supabase
    .from("quotations")
    .select(
      "id, vat_rate, vat_inclusive, description, internal_notes, quotation_items(id, kind, name, part_number, detail, description, quantity, unit_price, labour_hours, labour_rate, labor, discount, category, recommendation, lead_time_days, sort_order, addon_type, catalog_id, catalog_revision_id, part_condition, warranty_days)",
    )
    .eq("job_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  // Workshop roles can't read quotations under RLS because they carry prices, but
  // they still need the job's labour and parts lines. Job access was already
  // enforced by the RLS read of `jobs` above, so load a prices-free copy here.
  const quotation =
    pricedQuotation ??
    ((
      await createServiceClient()
        .from("quotations")
        .select(
          "id, description, quotation_items(id, kind, name, part_number, detail, description, quantity, labour_hours, category, recommendation, lead_time_days, sort_order, addon_type, part_condition, warranty_days)",
        )
        .eq("job_id", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    ).data as typeof pricedQuotation)

  const addons = await getJobAddons(id)

  // Advisors can't read inventory under RLS (no parts.view), but they still take
  // consumables (sprays, Wurth liquids) from stock for the car. takePartFromStock
  // authorises the movement per job, so list stock with the service client and
  // only the customer sale price (never cost), for staff who can work on this job.
  const canTakeStock = ctxCanAny(await getSessionContext(), ["jobs.update_status", "parts.request"])
  const stockDb = createServiceClient()

  const [{ data: inventoryParts }, { data: pastQuoteParts }, labourTypes, { data: inStockRows }] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("name, sku, oem_part_number, sale_price, category, brand")
      .is("deleted_at", null)
      .order("name")
      .limit(1000),
    supabase
      .from("quotation_items")
      .select("name, part_number, unit_price, detail, category")
      .eq("kind", "part")
      .not("name", "is", null)
      .limit(2000),
    getActiveLabourTypes(),
    canTakeStock
      ? stockDb
          .from("inventory_items")
          .select("id, name, sku, oem_part_number, supplier_part_number, supplier_id, quantity, unit, sale_price")
          .is("deleted_at", null)
          .gt("quantity", 0)
          .order("name")
          .limit(2000)
      : Promise.resolve({ data: [] as { id: string; name: string | null; sku: string | null; oem_part_number: string | null; supplier_part_number: string | null; supplier_id: string | null; quantity: number | null; unit: string | null; sale_price: number | null }[] }),
  ])
  const stockSupplierIds = [...new Set((inStockRows ?? []).map((r) => r.supplier_id).filter(Boolean))] as string[]
  const { data: stockSuppliers } = stockSupplierIds.length
    ? await stockDb.from("suppliers").select("id, name").in("id", stockSupplierIds)
    : { data: [] as { id: string; name: string | null }[] }
  const stockSupplierName = new Map((stockSuppliers ?? []).map((s) => [s.id as string, String(s.name ?? "")]))
  const stockOptions = (inStockRows ?? [])
    .map((r) => ({
      id: r.id as string,
      name: String(r.name ?? "Part"),
      partNo: String(r.oem_part_number || r.sku || ""),
      supplierPartNo: String(r.supplier_part_number || ""),
      supplier: r.supplier_id ? stockSupplierName.get(r.supplier_id as string) ?? "" : "",
      quantity: Number(r.quantity) || 0,
      unit: String(r.unit || "pcs"),
      salePrice: Number(r.sale_price) || 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.supplier.localeCompare(b.supplier))
  const catalogMap = new Map<string, CatalogPart>()
  for (const r of pastQuoteParts ?? []) {
    const name = String(r.name ?? "").trim()
    if (!name) continue
    const part_number = String(r.part_number ?? "").trim()
    catalogMap.set(`${name.toLowerCase()}|${part_number.toLowerCase()}`, {
      name,
      part_number,
      unit_price: Number(r.unit_price) || 0,
      detail: String(r.detail ?? ""),
      category: String(r.category ?? ""),
      source: "quote",
    })
  }
  // Inventory wins over past quotes: it carries the current sale price.
  for (const r of inventoryParts ?? []) {
    const name = String(r.name ?? "").trim()
    if (!name) continue
    const part_number = String(r.oem_part_number || r.sku || "").trim()
    catalogMap.set(`${name.toLowerCase()}|${part_number.toLowerCase()}`, {
      name,
      part_number,
      unit_price: Number(r.sale_price) || 0,
      detail: r.brand ? String(r.brand) : "",
      category: String(r.category ?? ""),
      source: "stock",
    })
  }
  const partCatalog = [...catalogMap.values()]

  const approvals = await getJobApprovals(id)

  // Flag when the current quotation no longer matches the latest version the
  // customer was sent, so staff are prompted to send a fresh approval version.
  const latestQuoteApproval = approvals.find((a) => a.kind === "quotation")
  let quoteChangedSinceSent = false
  let quoteTotal = 0
  if (quotation) {
    const rawItems = ((quotation.quotation_items as any[]) ?? [])
    const vr = Number(quotation.vat_rate ?? 5)
    const inc = Boolean(quotation.vat_inclusive)
    const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
    let subtotal = 0
    let vatAmount = 0
    for (const i of rawItems) {
      const kind = i.kind === "labor" || i.kind === "service" ? "labor" : "part"
      const qty = Number(i.quantity) || 0
      const unit = Number(i.unit_price) || 0
      const hours = Number(i.labour_hours) || 0
      const rate = Number(i.labour_rate) || 0
      const discount = Number(i.discount) || 0
      const grossBase = kind === "labor" ? (hours > 0 ? hours * rate : rate) : qty * unit
      const base = Math.max(0, grossBase - discount)
      if (inc) {
        const net = base / (1 + vr / 100)
        subtotal += round2(net)
        vatAmount += round2(base - net)
      } else {
        subtotal += round2(base)
        vatAmount += round2((base * vr) / 100)
      }
    }
    const currentTotal = round2(subtotal + vatAmount)
    quoteTotal = currentTotal
    quoteChangedSinceSent =
      !!latestQuoteApproval &&
      (rawItems.length !== latestQuoteApproval.itemCount ||
        Math.abs(currentTotal - latestQuoteApproval.total) > 0.01)
  }

  const { data: parts } = await supabase
    .from("parts_requests")
    .select("id, part_name, quantity, status, supplier, cost, notes, lead_time_days, released_at, returned_at, return_to, return_reason, return_quantity, part_condition, warranty_days")
    .eq("job_id", id)
    .is("deleted_at", null)
    .order("created_at")

  const partSources = await classifyPartRows(createServiceClient(), parts ?? [])
  const quotedPartNames = ((quotation?.quotation_items as any[]) ?? [])
    .filter((q) => q.kind === "part" && !/supplier invoice|\bbill\b|manual purchase/i.test(String(q.detail ?? "")))
    .map((q) => String(q.name ?? ""))
  const partBuckets = bucketParts(parts ?? [], partSources, quotedPartNames)
  const groupedParts = (parts ?? []).map((p) => ({
    ...p,
    bucket: partBuckets.get(p.id) ?? "waiting",
    source: partSources.get(p.id) ?? "request",
  }))

  // Per-car expenses (incl. no-invoice cash costs). RLS returns rows only to
  // viewers with costs.view / purchase_orders.manage, so a null result for
  // other roles simply hides the panel.
  const { data: carExpenses } = await supabase
    .from("car_expenses")
    .select("id, category, description, amount, vendor, has_invoice, reference, receipt_url, expense_date")
    .eq("job_id", id)
    .order("expense_date", { ascending: false })
  const { data: jobInvoices } = await supabase
    .from("invoices")
    .select("id, invoice_number, status, issue_date, total, amount_paid, created_by, created_at")
    .eq("job_id", id)
    .order("issue_date", { ascending: false })
  const invoiceIds = (jobInvoices ?? []).map((i) => i.id)
  const invoiceCreatorIds = [...new Set((jobInvoices ?? []).map((i) => i.created_by).filter(Boolean))] as string[]
  const { data: invoiceCreators } = invoiceCreatorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", invoiceCreatorIds)
    : { data: [] as { id: string; full_name: string | null }[] }
  const creatorName = new Map((invoiceCreators ?? []).map((p) => [p.id, p.full_name]))
  const jobInvoiceRows: JobInvoice[] = (jobInvoices ?? []).map((i) => ({
    ...i,
    created_by_name: i.created_by ? creatorName.get(i.created_by) || "Unknown user" : null,
  }))
  const { data: jobPayments } = invoiceIds.length
    ? await supabase
        .from("payments")
        .select("id, invoice_id, amount, method, reference, paid_at, created_at")
        .eq("direction", "in")
        .in("invoice_id", invoiceIds)
        .order("created_at", { ascending: false })
    : { data: [] as JobPayment[] }
  const { data: jobDeposits } = await supabase
    .from("payments")
    .select("id, invoice_id, amount, method, reference, paid_at, created_at")
    .eq("job_id", id)
    .eq("is_deposit", true)
    .order("created_at", { ascending: false })
  const sessionCtx = await getSessionContext()
  const { data: reviewRow } = await createServiceClient()
    .from("review_requests")
    .select("advisor_id, rating, screenshot_path, verified_at, mentions_advisor, status")
    .eq("job_id", id)
    .maybeSingle()
  const jobReview: JobReview = reviewRow
    ? {
        rating: reviewRow.rating,
        hasScreenshot: Boolean(reviewRow.screenshot_path),
        verifiedAt: reviewRow.verified_at,
        mentionsAdvisor: reviewRow.mentions_advisor,
        status: reviewRow.status,
      }
    : null
  const jobIsPaid = (jobInvoices ?? []).some((i) => i.status === "paid")
  const canUploadReview =
    (sessionCtx?.permissions.has("payroll.manage") ?? false) ||
    ((sessionCtx?.permissions.has("quotations.edit") ?? false) &&
      (reviewRow?.advisor_id ?? job.advisor_id) === sessionCtx?.userId)
  const canTakeDeposit =
    (sessionCtx?.permissions.has("payments.record") || sessionCtx?.permissions.has("quotations.edit")) ?? false
  const hasActiveInvoice = (jobInvoices ?? []).some((i) => i.status !== "cancelled")
  const depositPanel = (
    <JobDepositPanel
      jobId={id}
      deposits={(jobDeposits ?? []) as JobDeposit[]}
      quoteTotal={quoteTotal}
      canTake={canTakeDeposit}
      hasInvoice={hasActiveInvoice}
    />
  )
  const duplicateGroups = sessionCtx?.permissions.has("quotations.edit")
    ? await findJobDuplicateParts(supabase, id, quotation?.quotation_items as any[])
    : []
  const canAuthorizeOverride = sessionCtx?.permissions.has("jobs.assign") ?? false
  const { data: workOverrides } = await supabase
    .from("work_authorization_overrides")
    .select("id, scope, reason, authorized_by_name, created_at, expires_at, revoked_at")
    .eq("job_id", id)
    .order("created_at", { ascending: false })
    .limit(20)
  const canManageExpenses = sessionCtx?.permissions.has("purchase_orders.manage") ?? false
  const canEditVehicle = sessionCtx?.permissions.has("jobs.update_status") ?? false
  const isOwner = sessionCtx?.role === "owner"
  // Purchasers see the job card but never the customer quotation.
  const canSeeQuotation =
    isOwner ||
    (sessionCtx?.permissions.has("quotations.view") ?? false) ||
    (sessionCtx?.permissions.has("quotations.edit") ?? false)
  const canCreateComeback = sessionCtx?.permissions.has("jobs.create") ?? false
  const recommendedParts = canCreateComeback ? await getRecommendedParts(job.id) : []
  const canSeeAddonCost = (sessionCtx?.permissions.has("reports.financial") || sessionCtx?.permissions.has("settings.manage")) ?? false
  const rawAddonPanel = canSeeQuotation
    ? await loadJobAddonPanel({
        id: job.id,
        mileage: job.mileage ?? null,
        vehicle_make: job.vehicle_make ?? null,
        vehicle_id: job.vehicle_id ?? null,
        complaint: (job as { complaint?: string | null }).complaint ?? null,
      })
    : null
  // Advisors must not receive product purchase cost in the page payload.
  const addonPanel =
    rawAddonPanel && !canSeeAddonCost
      ? { ...rawAddonPanel, catalog: rawAddonPanel.catalog.map((c) => ({ ...c, unit_cost: 0 })) }
      : rawAddonPanel
  const financialSettings = await getSettings()

  let comebackInfo: ComebackInfo | null = null
  if (job.comeback_of) {
    const staffIds = [job.comeback_advisor_id, job.comeback_technician_id].filter(Boolean) as string[]
    const [{ data: originalJob }, { data: comebackStaff }] = await Promise.all([
      supabase.from("jobs").select("id, job_number").eq("id", job.comeback_of).maybeSingle(),
      staffIds.length
        ? supabase.from("profiles").select("id, full_name").in("id", staffIds)
        : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    ])
    const nameOf = (uid: string | null) => (comebackStaff ?? []).find((p) => p.id === uid)?.full_name ?? null
    comebackInfo = {
      originalId: job.comeback_of,
      originalNumber: originalJob?.job_number ?? null,
      reason: job.comeback_reason,
      responsibility: job.comeback_responsibility,
      note: job.comeback_note,
      advisorName: nameOf(job.comeback_advisor_id),
      technicianName: nameOf(job.comeback_technician_id),
    }
  }
  const { data: laterComebacks } = await supabase
    .from("jobs")
    .select("id, job_number, created_at")
    .eq("comeback_of", id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
  const carContracts = job.vehicle_id
    ? ((await loadActiveContracts(supabase)) as Array<{
        id: string
        contract_number: string
        plan_name: string
        kind: string
        vehicle_id: string | null
        end_date: string
      }>).filter((c) => c.vehicle_id === job.vehicle_id)
    : []

  // AI Diagnostic Assistant: session + technician-verified test workflow.
  const { data: diagnosticSession } = await supabase
    .from("diagnostic_sessions")
    .select(
      "id, symptoms, observations, error_codes, ai_output, ai_model, ai_generated_at, confirmed_diagnosis, confirmed_at",
    )
    .eq("job_id", id)
    .maybeSingle()
  let diagnosticTests: DiagnosticTest[] = []
  if (diagnosticSession) {
    const { data: dTests } = await supabase
      .from("diagnostic_tests")
      .select("id, description, source, status, result_note, performed_at")
      .eq("session_id", diagnosticSession.id)
      .is("deleted_at", null)
      .order("position", { ascending: true })
    diagnosticTests = (dTests ?? []) as DiagnosticTest[]
  }
  const diagnosticVehicleSummary =
    [job.vehicle_year, job.vehicle_make, job.vehicle_model, job.variant].filter(Boolean).join(" ") +
    (job.mileage ? ` · ${Number(job.mileage).toLocaleString()} km` : "")

  // Vehicle inspection (check-in): header + damage markers + per-marker photos.
  const { data: inspectionRow } = await supabase
    .from("vehicle_inspections")
    .select("id, status, odometer, fuel_level, general_notes, signature_data_url, signed_by_name")
    .eq("job_id", id)
    .eq("inspection_type", "check_in")
    .maybeSingle()
  let inspectionMarkers: any[] = []
  if (inspectionRow) {
    const { data: mk } = await supabase
      .from("inspection_markers")
      .select(
        "id, view, x_pct, y_pct, damage_type, severity, location_label, note, position, inspection_marker_photos(id, url)",
      )
      .eq("inspection_id", inspectionRow.id)
      .is("deleted_at", null)
      .order("position", { ascending: true })
    inspectionMarkers = mk ?? []
  }
  const inspectionData = {
    id: inspectionRow?.id ?? null,
    status: (inspectionRow?.status ?? "in_progress") as "in_progress" | "completed",
    odometer: inspectionRow?.odometer ?? null,
    fuel_level: inspectionRow?.fuel_level ?? null,
    general_notes: inspectionRow?.general_notes ?? null,
    signature_data_url: inspectionRow?.signature_data_url ?? null,
    signed_by_name: inspectionRow?.signed_by_name ?? null,
    markers: inspectionMarkers.map((m) => ({
      id: m.id,
      view: m.view,
      x_pct: Number(m.x_pct),
      y_pct: Number(m.y_pct),
      damage_type: m.damage_type,
      severity: m.severity,
      location_label: m.location_label,
      note: m.note,
      photos: (m.inspection_marker_photos ?? []).map((p: any) => ({ id: p.id, url: p.url })),
    })),
  }

  const isInspectionOnly = job.job_type === "inspection_only"
  const { data: fullInspectionRow } = await supabase
    .from("vehicle_inspections")
    .select("status, checklist, summary, recommendations, odometer, completed_at")
    .eq("job_id", id)
    .eq("inspection_type", "full")
    .maybeSingle()
  const fullInspection: FullInspectionData | null = fullInspectionRow
    ? {
        status: fullInspectionRow.status === "completed" ? "completed" : "in_progress",
        checklist: normalizeChecklist(fullInspectionRow.checklist),
        summary: fullInspectionRow.summary,
        recommendations: fullInspectionRow.recommendations,
        odometer: fullInspectionRow.odometer,
        completed_at: fullInspectionRow.completed_at,
      }
    : null
  const fullInspectionPanel = (
    <FullInspectionPanel
      jobId={job.id}
      inspection={fullInspection}
      defaultOdometer={job.mileage ?? null}
      printHref={`/jobs/${job.id}/full-inspection/print`}
    />
  )
  const canSetJobType =
    (sessionCtx?.permissions.has("jobs.edit") || sessionCtx?.permissions.has("jobs.update_status")) ?? false

  const staffRows = await getAssignableStaff()

  // Active workload per staff member (any job not yet delivered) so the
  // assignment dropdowns can show who is busy.
  const { data: activeJobs } = await supabase
    .from("jobs")
    .select("technician_id, advisor_id")
    .neq("stage", "delivered")
  const activeCount = new Map<string, number>()
  for (const j of activeJobs ?? []) {
    if (j.technician_id) activeCount.set(j.technician_id, (activeCount.get(j.technician_id) ?? 0) + 1)
  }
  const staff = (staffRows ?? []).map((s) => ({
    id: s.id,
    full_name: s.full_name,
    role: s.role,
    job_title: s.job_title ?? null,
    skills: (s.skills ?? []) as string[],
    active_jobs: activeCount.get(s.id) ?? 0,
  }))

  const { data: techRows } = await supabase
    .from("job_technicians")
    .select("user_id, trade")
    .eq("job_id", id)
    .order("created_at")
  const jobTechs = (techRows ?? []) as JobTech[]
  const uploaderNames: Record<string, string> = {}
  const uploaderRoles: Record<string, string> = {}
  for (const s of staffRows ?? []) {
    if (s.full_name) uploaderNames[s.id] = s.full_name
    if (s.role) uploaderRoles[s.id] = s.role
  }
  const viewerId = sessionCtx?.userId ?? null
  const viewerProfile = (staffRows ?? []).find((s) => s.id === viewerId)
  const viewerTrade: Trade =
    jobTechs.find((t) => t.user_id === viewerId)?.trade ?? tradeFromTitle(viewerProfile?.job_title)
  const canAssign = sessionCtx?.permissions.has("jobs.assign") ?? false
  const isJobMaster = Boolean(viewerId && job.master_technician_id === viewerId)
  const canAssignTasks = canAssign || (isJobMaster && (sessionCtx?.permissions.has("tasks.assign") ?? false))
  const masterScoped = !canAssign && isJobMaster
  const canOverrideMaster = sessionCtx?.permissions.has("jobs.override_master") ?? false
  const canPickMaster =
    job.stage !== "delivered" &&
    (canOverrideMaster ||
      ((sessionCtx?.permissions.has("jobs.assign_master") ?? false) && (canAssign || job.advisor_id === viewerId)))
  // A Master Technician sees every task on the job card they lead, which RLS would otherwise hide.
  const taskClient = isJobMaster ? createServiceClient() : supabase
  const { data: taskRows } = await taskClient
    .from("technician_tasks")
    .select("id, title, status, priority, deadline, worked_seconds, timer_started_at, technician_id, estimated_hours, chargeable")
    .eq("job_id", id)
    .order("created_at")
  const jobTasks: JobTask[] = (taskRows ?? []).map((t) => ({
    ...t,
    technician_name: uploaderNames[t.technician_id] ?? "Technician",
  }))
  const { data: masterHistory } = await createServiceClient()
    .from("job_master_assignments")
    .select("id, from_technician_id, to_technician_id, reason, is_override, actor_id, created_at")
    .eq("job_id", id)
    .order("created_at", { ascending: false })
    .limit(10)

  const stageMeta = STAGE_MAP[job.stage as Stage]
  const vehicle =
    [job.vehicle_year, job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ") || "Vehicle"

  // Add-on service lines (wash / pickup / delivery) are managed in their own
  // card and materialised separately — keep them out of the editable builder so
  // a builder save can never duplicate or strip them.
  const rawItems = [...(quotation?.quotation_items ?? [])]
    .filter((i: any) => !i.addon_type)
    .sort((a: any, b: any) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
  const quoteItems =
    rawItems.map((i: any) => ({
      kind: (i.kind === "labor" || i.kind === "service" ? "labor" : "part") as "part" | "labor",
      name: i.name || i.description || "",
      part_number: i.part_number || "",
      detail: i.detail || "",
      quantity: Number(i.quantity ?? 0),
      unit_price: Number(i.unit_price ?? 0),
      labour_hours: Number(i.labour_hours ?? 0),
      labour_rate: Number(i.labour_rate ?? 0),
      discount: Number(i.discount ?? 0),
      category: i.category || "",
      recommendation: (i.recommendation || "required") as "required" | "recommended" | "optional",
      lead_time_days: Number(i.lead_time_days ?? 0),
      catalog_id: i.catalog_id ?? null,
      catalog_revision_id: i.catalog_revision_id ?? null,
      part_condition: i.part_condition === "new" || i.part_condition === "used" ? i.part_condition : null,
      warranty_days: i.warranty_days == null ? null : Number(i.warranty_days),
      catalog_price:
        i.catalog_revision_id != null
          ? Math.round(
              (quotation?.vat_inclusive
                ? Number(i.unit_price ?? 0) / (1 + Number(quotation?.vat_rate ?? 5) / 100)
                : Number(i.unit_price ?? 0)) * 100,
            ) / 100
          : null,
    })) ?? []

  const role = profile?.role || "advisor"
  const isPurchaserRole = ["parts", "parts_manager", "parts_staff"].includes(role)
  const showPrices =
    (sessionCtx?.permissions.has("prices.view") ?? false) || (canViewPrices(role) && !isPurchaserRole)
  const canSeeCustomer = sessionCtx?.permissions.has("customers.view") ?? false

  // Cover photo = the explicitly chosen cover only. Never auto-derived from
  // uploaded photos, so a parts/document shot can never become the vehicle image.
  const coverPhoto = job.cover_photo_url ?? null

  // Prices-free lists for the technician job card. The Electrical & Programming
  // Manager only sees lines belonging to his two departments.
  const isEpManager = role === "ep_manager"
  const canAdviseHours = sessionCtx?.permissions.has("labour.advise") ?? false
  const inEpDepartments = (i: any) => {
    const dept = classifyLabour(i.category, i.name || i.description, i.detail, i.addon_type)
    return dept === "programming" || dept === "electrical"
  }
  const techSource = isEpManager ? rawItems.filter(inEpDepartments) : rawItems
  const techLabour = techSource
    .filter((i: any) => i.kind === "labor" || i.kind === "service")
    .map((i: any) => ({
      id: i.id as string,
      name: i.name || i.description || "",
      detail: i.detail || "",
      hours: Number(i.labour_hours ?? 0),
    }))
  const techParts = [
    ...techSource
      .filter((i: any) => i.kind !== "labor" && i.kind !== "service")
      .map((i: any) => ({ name: i.name || i.description || "", part_number: i.part_number || "", quantity: Number(i.quantity ?? 0) })),
    ...(isEpManager ? [] : (parts ?? []).map((p: any) => ({ name: p.part_name, part_number: null, quantity: p.quantity }))),
  ]
  const canRequestParts = sessionCtx?.permissions.has("parts.request") ?? false

  const qcMeta = QC_STATUSES.find((q) => q.value === (job.qc_status || "pending"))

  const locked = job.approval_status === "approved"

  return (
    <AppShell user={{ name: profile?.full_name || user!.email || "Staff", role: profile?.role || "advisor" }}>
      <Link
        href="/jobs"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All job cards
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="hidden shrink-0 flex-col items-center gap-1 sm:flex">
            <VehicleVisual
              coverPhoto={coverPhoto}
              referenceImage={job.vehicle_reference_image_url}
              referenceImageSource={job.vehicle_image_source}
              make={job.vehicle_make}
              model={job.vehicle_model}
              bodyType={job.body_type}
              color={job.color}
              className="h-20 w-32 rounded-lg border border-border"
            />
            {!coverPhoto && <RefreshVehicleImageButton jobId={job.id} source={job.vehicle_image_source} />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <BrandLogo make={job.vehicle_make} size={36} />
              {job.vehicle_id ? (
                <Link href={`/vehicles/${job.vehicle_id}`}>
                  <h1 className="text-2xl font-bold tracking-tight hover:underline">{vehicle}<QcMark passed={job.qc_status === "passed"} /></h1>
                </Link>
              ) : (
                <h1 className="text-2xl font-bold tracking-tight">{vehicle}<QcMark passed={job.qc_status === "passed"} /></h1>
              )}
              <Badge className={stageMeta.chip}>
                <span className={`h-1.5 w-1.5 rounded-full ${stageMeta.dot}`} />
                {stageMeta.label}
              </Badge>
            </div>
            <p className="mt-1 font-mono text-sm text-muted-foreground">
              {job.job_number} · opened {formatDate(job.created_at)}
            </p>
            {(job.variant || job.color) && (
              <p className="mt-1 text-sm text-muted-foreground">
                {[job.variant, job.color].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {(job.plate_emirate || job.plate_code || job.plate_number) &&
            (job.plate_emirate || job.plate_code ? (
              <UAEPlate
                emirate={job.plate_emirate}
                code={job.plate_code}
                number={job.plate_number}
                className="h-11 text-base"
              />
            ) : (
              <span className="rounded-lg border border-border bg-card px-3 py-2 font-mono text-sm">
                {job.plate_number}
              </span>
            ))}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Job type</span>
        <JobTypeSwitch
          jobId={job.id}
          value={(isInspectionOnly ? "inspection_only" : "repair") as JobType}
          canEdit={canSetJobType}
        />
        {canCreateComeback && (recommendedParts.length > 0 || !comebackInfo) && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <TransferRecommendedParts jobId={job.id} parts={recommendedParts} />
            {!comebackInfo && <CreateComebackButton jobId={job.id} isOwner={isOwner} />}
          </div>
        )}
      </div>

      <JobReviewBox jobId={job.id} review={jobReview} isPaid={jobIsPaid} canUpload={canUploadReview} />

      {carContracts.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
          <ContractIcon className="size-5 text-primary" aria-hidden="true" />
          <span className="font-medium">This car is covered:</span>
          {carContracts.map((c) => (
            <Link
              key={c.id}
              href={`/contracts/${c.id}`}
              className="rounded-md border border-border bg-background px-2 py-1 hover:border-primary"
            >
              {c.contract_number} · {c.plan_name} ({c.kind === "warranty" ? "Warranty" : "Service"}, to {c.end_date})
            </Link>
          ))}
          <span className="text-muted-foreground">
            {'On the invoice, set covered lines to "Covered by contract".'}
          </span>
        </div>
      )}

      {comebackInfo && (
        <ComebackBanner
          jobId={job.id}
          info={comebackInfo}
          isOwner={isOwner}
          canClosePayment={sessionCtx?.permissions.has("jobs.update_status") ?? false}
          paidAt={job.paid_at ?? null}
          paymentMethod={job.payment_method ?? null}
          paidAmount={job.paid_amount != null ? Number(job.paid_amount) : null}
        />
      )}
      {(laterComebacks?.length ?? 0) > 0 && (
        <p className="mb-4 text-sm text-amber-500">
          This car came back after this job:{" "}
          {laterComebacks!.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ", "}
              <Link href={`/jobs/${c.id}`} className="font-mono underline-offset-2 hover:underline">
                {c.job_number}
              </Link>
            </span>
          ))}
        </p>
      )}

      <Card className="mb-6 p-4">
        <StageStepper jobId={job.id} stage={job.stage as Stage} />
        <div className="mt-4 border-t border-border pt-4">
          <JobStagePanel job={job} />
        </div>
      </Card>

      <section
        aria-labelledby="customer-complaint-heading"
        className="mb-6 rounded-xl border border-primary/40 bg-primary/5 p-4 sm:p-5"
      >
        <h2
          id="customer-complaint-heading"
          className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"
        >
          <MessageSquareWarning className="h-4 w-4" /> Customer complaint
        </h2>
        {job.complaint ? (
          <p className="whitespace-pre-wrap text-pretty text-base leading-relaxed text-foreground">{job.complaint}</p>
        ) : (
          <p className="text-sm text-muted-foreground">No complaint recorded for this job.</p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {showPrices ? (
            <>
              {isInspectionOnly && fullInspectionPanel}
              <JobPhotos
                jobId={job.id}
                photos={(photos ?? []) as any}
                coverUrl={coverPhoto}
                uploaderNames={uploaderNames}
                uploaderRoles={uploaderRoles}
                currentUserId={viewerId}
              />
              {!isInspectionOnly && <RepairDetails job={job as any} />}
              {!isInspectionOnly && (
                <WorkOverridePanel
                  jobId={job.id}
                  approved={job.approval_status === "approved"}
                  overrides={(workOverrides ?? []) as OverrideView[]}
                  canAuthorize={canAuthorizeOverride}
                />
              )}
              <InspectionPanel
                jobId={job.id}
                inspection={inspectionData}
                printHref={`/jobs/${job.id}/inspection/print`}
                bodyType={job.body_type}
                make={job.vehicle_make}
                model={job.vehicle_model}
              />
              {!isInspectionOnly && (
                <DiagnosticsPanel
                  jobId={job.id}
                  session={(diagnosticSession as any) ?? null}
                  tests={diagnosticTests}
                  vehicleSummary={diagnosticVehicleSummary}
                  complaint={job.complaint}
                />
              )}
              <JobSectionTabs
                sections={[
                  ...(canSeeQuotation ? [{
                    id: "quotation",
                    label: "Quotation",
                    hint: "What the customer is quoted and approves, plus any deposit taken up front.",
                    content: (
                      <>
                        <QuotationBuilder
                          jobId={job.id}
                          initialItems={quoteItems}
                          initialVat={Number(quotation?.vat_rate ?? 5)}
                          initialVatInclusive={Boolean(quotation?.vat_inclusive)}
                          initialDescription={quotation?.description ?? ""}
                          initialInternalNotes={quotation?.internal_notes ?? ""}
                          hasQuotation={!!quotation}
                          printHref={`/jobs/${job.id}/quotation/print`}
                          locked={locked}
                          canEditLocked={isOwner || sessionCtx?.role === "service_advisor"}
                          notifiesOwnerOnEdit={!isOwner}
                          partCatalog={partCatalog}
                          labourTypes={labourTypes.map((l) => ({
                            name: l.name,
                            rate: l.rate,
                            category: l.category ?? "",
                            rate_type: l.rate_type,
                            default_hours: l.default_hours,
                          }))}
                        />
                        {(sessionCtx?.permissions.has("quotations.edit") ?? false) && <SmartMergeParts jobId={job.id} />}
                        {duplicateGroups.length > 0 && (
                          <DuplicatePartsDialog
                            key={duplicateGroups.map((g) => g.key).join(",")}
                            jobId={job.id}
                            groups={duplicateGroups}
                            showCosts={sessionCtx?.permissions.has("costs.view") ?? false}
                          />
                        )}
                        <AddonServices jobId={job.id} addons={addons} locked={locked} />
                        {depositPanel}
                      </>
                    ),
                  }] : []),
                  ...(!isInspectionOnly
                    ? [
                        {
                          id: "purchasing",
                          label: "Purchasing",
                          badge: (parts ?? []).filter((p: any) => !p.released_at && p.status === "required").length,
                          hint: "Parts sent to the purchaser, ordered, received and car costs.",
                          content: (
                            <>
                              {locked && (
                                <SendPartsToPurchaser
                                  jobId={job.id}
                                  pendingCount={(parts ?? []).filter((p: any) => !p.released_at && p.status === "required").length}
                                  releasedCount={(parts ?? []).filter((p: any) => p.released_at).length}
                                  canSend={sessionCtx?.permissions.has("quotations.edit") ?? false}
                                />
                              )}
                              <PartsManager
                                jobId={job.id}
                                parts={
                                  (sessionCtx?.permissions.has("costs.view")
                                    ? groupedParts
                                    : groupedParts.map((p) => ({ ...p, cost: null }))) as any
                                }
                                locked={locked}
                                stockItems={stockOptions}
                              />
                              {(canManageExpenses || isOwner) && (
                                <ManualPurchasePart
                                  jobId={job.id}
                                  defaultMarkup={Number(financialSettings.default_markup_pct ?? 0)}
                                  usedMarkup={Number(financialSettings.used_parts_markup_pct ?? 20)}
                                />
                              )}
                              <CarExpensesManager
                                jobId={job.id}
                                expenses={(carExpenses ?? []) as CarExpense[]}
                                canManage={canManageExpenses}
                              />
                              <Link
                                href={`/purchasing/new?job=${job.id}`}
                                className="inline-flex items-center gap-2 self-start rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent"
                              >
                                <ShoppingCart className="h-4 w-4 text-muted-foreground" /> Raise Purchase Order
                              </Link>
                            </>
                          ),
                        },
                      ]
                    : []),
                  ...(addonPanel
                    ? [
                        {
                          id: "addons",
                          label: "Additional Sales",
                          badge: addonPanel.lines.filter((l) => !["rejected", "cancelled"].includes(l.status)).length,
                          hint: "Recommend admin-priced add-ons, send them for customer approval and track advisor commission.",
                          content: (
                            <AddonSalesPanel
                              jobId={job.id}
                              catalog={addonPanel.catalog}
                              lines={addonPanel.lines}
                              canEdit={(sessionCtx?.permissions.has("quotations.edit") ?? false) && job.stage !== "delivered"}
                              canSeeCost={canSeeAddonCost}
                              canComplete={sessionCtx?.permissions.has("jobs.assign") ?? false}
                              isAdmin={sessionCtx?.permissions.has("settings.manage") ?? false}
                            />
                          ),
                        },
                      ]
                    : []),
                  {
                    id: "billing",
                    label: "Invoice & Payments",
                    badge: (jobInvoices ?? []).length,
                    hint: "Customer invoices for this job and the money received against them.",
                    content: (
                      <>
                        {depositPanel}
                        <JobBillingPanel
                          jobId={job.id}
                          invoices={jobInvoiceRows}
                          payments={(jobPayments ?? []) as JobPayment[]}
                        />
                      </>
                    ),
                  },
                ]}
              />
            </>
          ) : (
            <>
              {isInspectionOnly && fullInspectionPanel}
              <TechnicianJobCard
                approved={locked}
                labour={techLabour}
                parts={techParts}
                trade={viewerTrade}
                viewLabel={isEpManager ? "Electrical & Programming" : undefined}
                canAdviseHours={canAdviseHours}
              />
              <JobPhotos
                jobId={job.id}
                photos={(photos ?? []) as any}
                coverUrl={coverPhoto}
                allowedKinds={photoKindsForTrade(viewerTrade)}
                uploaderNames={uploaderNames}
                uploaderRoles={uploaderRoles}
                canManageCover={false}
                currentUserId={viewerId}
              />
              {tradeUsesDiagnosis(viewerTrade) && (
                <>
                  <DiagnosticsPanel
                    jobId={job.id}
                    session={(diagnosticSession as any) ?? null}
                    tests={diagnosticTests}
                    vehicleSummary={diagnosticVehicleSummary}
                    complaint={job.complaint}
                  />
                  <RepairDetails job={job as any} />
                  <InspectionPanel
                    jobId={job.id}
                    inspection={inspectionData}
                    printHref={`/jobs/${job.id}/inspection/print`}
                    bodyType={job.body_type}
                    make={job.vehicle_make}
                    model={job.vehicle_model}
                  />
                </>
              )}
              {!isInspectionOnly && canRequestParts && (
                <TechPartsRequest
                  jobId={job.id}
                  parts={(parts ?? []) as any}
                  catalog={partCatalog.map(({ name, part_number, source }) => ({ name, part_number, source }))}
                />
              )}
            </>
          )}
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {canViewCustomerContact(role) ? "Customer" : "Vehicle"}
            </h2>
            <div className="space-y-3 text-sm">
              {canViewCustomerContact(role) && (
                <>
                  {job.customer_id ? (
                    <Link href={`/customers/${job.customer_id}`} className="font-medium hover:underline">
                      {job.customer_name}
                    </Link>
                  ) : (
                    <div className="font-medium">{job.customer_name}</div>
                  )}
                  <a
                    href={`tel:${job.customer_mobile}`}
                    className="flex items-center gap-2 text-muted-foreground hover:text-foreground"
                  >
                    <Phone className="h-4 w-4" /> {job.customer_mobile}
                  </a>
                </>
              )}
              {job.vehicle_id ? (
                <Link
                  href={`/vehicles/${job.vehicle_id}`}
                  className="flex items-center gap-2 text-primary hover:underline"
                >
                  <Car className="h-4 w-4" /> Vehicle service history
                </Link>
              ) : null}
            </div>
            <div className="mt-4 border-t border-border pt-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Vehicle details
                </span>
                {canEditVehicle && (
                  <EditJobVehicle job={job as any} canDelete={isOwner} jobNumber={job.job_number} />
                )}
              </div>
              <div className="space-y-2 text-sm">
                <Detail icon={Car} label="Make / Model" value={[job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ") || "—"} />
                <Detail icon={Car} label="Variant" value={job.variant || "—"} />
                <Detail icon={Palette} label="Color" value={job.color || "—"} />
                <Detail icon={Gauge} label="Year" value={job.vehicle_year ? String(job.vehicle_year) : "—"} />
                <Detail icon={Hash} label="Mileage" value={job.mileage ? `${job.mileage.toLocaleString()} km` : "—"} />
                <Detail icon={Fingerprint} label="VIN" value={job.vin || "—"} mono />
              </div>

            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-sm">
              <span className="text-muted-foreground">QC</span>
              <Badge className={qcMeta?.chip}>{qcMeta?.label}</Badge>
              {job.estimated_completion && (
                <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarClock className="h-3.5 w-3.5" /> ETA {formatDate(job.estimated_completion)}
                </span>
              )}
            </div>
            {job.notes && (
              <div className="mt-4 border-t border-border pt-4">
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</div>
                <p className="text-sm text-muted-foreground">{job.notes}</p>
              </div>
            )}
          </Card>

          <StaffAssign
            jobId={job.id}
  staff={
  (masterScoped
  ? (staff ?? []).filter(
  (s) => isMasterTeamMember(s) || s.id === job.advisor_id || jobTechs.some((t) => t.user_id === s.id),
  )
  : staff ?? []) as any
  }
  advisorId={job.advisor_id}
            technicianId={job.technician_id}
                  technicians={jobTechs}
                  canAssign={canAssignTasks && job.stage !== "delivered"}
            canChangeAdvisor={isOwner}
          />

          <MasterTechCard
            jobId={job.id}
            masterId={job.master_technician_id ?? null}
            masterAssignedAt={job.master_assigned_at ?? null}
            technicians={(staff ?? []).filter((s) => MASTER_ELIGIBLE_ROLES.includes(s.role))}
            names={uploaderNames}
            history={masterHistory ?? []}
            canPick={canPickMaster}
          />

          <AssignTaskPanel
            jobId={job.id}
  tasks={jobTasks}
  technicians={(staff ?? []).filter((s) =>
  masterScoped ? isMasterTeamMember(s) : MASTER_ELIGIBLE_ROLES.includes(s.role),
  )}
  trades={masterScoped ? MASTER_TASK_TRADES : undefined}
  canAssign={canAssignTasks}
            approved={job.approval_status === "approved"}
          />

          {!showPrices && (canManageExpenses || isOwner) && (
            <ManualPurchasePart
              jobId={job.id}
              defaultMarkup={Number(financialSettings.default_markup_pct ?? 0)}
              usedMarkup={Number(financialSettings.used_parts_markup_pct ?? 20)}
            />
          )}

          {job.customer_id && canSeeCustomer && (
            <JobCustomerAccess jobId={job.id} canEdit={sessionCtx?.permissions.has("customers.edit") ?? false} />
          )}

          {showPrices && (
            <ApprovalsPanel
              jobId={job.id}
              approvals={approvals}
              hasQuotation={!!quotation}
              vatRate={Number(quotation?.vat_rate ?? 5)}
              vatInclusive={Boolean(quotation?.vat_inclusive)}
              quoteChanged={quoteChangedSinceSent}
            />
          )}

          {showPrices && (
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Documents
              </h2>
              <div className="flex flex-col gap-2">
                <Link
                  href={`/jobs/${job.id}/documents`}
                  className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent"
                >
                  <FolderOpen className="h-4 w-4 text-muted-foreground" /> Document Center
                </Link>
                {canSeeQuotation && quotation && (
                  <Link
                    href={`/jobs/${job.id}/quotation/print`}
                    className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent"
                  >
                    <FileText className="h-4 w-4 text-muted-foreground" /> Quotation PDF
                  </Link>
                )}
              </div>
            </Card>
          )}

          {job.approval_comment && (
            <Card className="p-5">
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Customer response
              </h2>
              <p className="text-sm text-muted-foreground">{job.approval_comment}</p>
              {job.approval_signature && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={job.approval_signature || "/placeholder.svg"}
                  alt="Customer signature"
                  className="mt-3 h-20 rounded-lg border border-border bg-white"
                />
              )}
            </Card>
          )}
        </div>
      </div>
    </AppShell>
  )
}

function Detail({
  icon: Icon,
  label,
  value,
  mono,
}: {
  icon: any
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </span>
      <span className={mono ? "font-mono text-xs" : ""}>{value}</span>
    </div>
  )
}
