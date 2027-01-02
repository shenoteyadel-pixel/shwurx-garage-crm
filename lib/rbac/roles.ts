// Central RBAC role + permission catalog.
// This mirrors the DB tables (role_permissions / permission_overrides) and the
// SQL helper functions. The DB is the source of truth for enforcement; these
// constants drive UI, labels, and the editable admin matrix.

export type Role =
  | "owner"
  | "general_manager"
  | "workshop_manager"
  | "workshop_supervisor"
  | "workshop_engineer"
  | "master_technician"
  | "ep_manager"
  | "service_advisor"
  | "reception"
  | "technician"
  | "qc"
  | "parts_manager"
  | "parts"
  | "parts_staff"
  | "parts_sales"
  | "finance"
  | "washing"
  | "marketing"
  | "security"
  | "viewer"
  | "customer"

export type RoleTeam = "management" | "front_office" | "workshop" | "parts" | "finance" | "support"

export const ROLE_TEAMS: { value: RoleTeam; label: string; description: string }[] = [
  { value: "management", label: "Management", description: "Owners and managers with full operational control." },
  { value: "front_office", label: "Front Office", description: "Customer intake, job cards, quotations and invoicing." },
  { value: "workshop", label: "Workshop Floor", description: "Technicians, supervisors, QC and detailing." },
  { value: "parts", label: "Parts & Store", description: "Inventory, parts requests and purchasing." },
  { value: "finance", label: "Finance", description: "Invoices, payments and financial reports." },
  { value: "support", label: "Support & Read-only", description: "Marketing agencies and read-only viewers." },
]

export interface RoleMeta {
  value: Role
  label: string
  description: string
  /** department the role belongs to; drives grouping on Users & Roles */
  team: RoleTeam
  /** default landing route after login */
  home: string
  /** staff roles appear in the staff user picker; customer is portal-only */
  staff: boolean
}

export const ROLE_LIST: RoleMeta[] = [
  { value: "owner", team: "management", label: "Owner / Super Admin", description: "Full access to everything, including users, permissions and settings.", home: "/", staff: true },
  { value: "general_manager", team: "management", label: "General Manager", description: "Full operational access; cannot edit the permission matrix.", home: "/", staff: true },
  { value: "workshop_manager", team: "workshop", label: "Workshop Manager", description: "Runs the workshop: creates and assigns job cards, manages technicians and job flow.", home: "/flow", staff: true },
  { value: "workshop_supervisor", team: "workshop", label: "Workshop Supervisor", description: "Assigns and manages workshop jobs and technicians.", home: "/flow", staff: true },
  { value: "workshop_engineer", team: "workshop", label: "Workshop Engineer", description: "Senior technical authority: does everything a Master Technician and a Technician can do on any job card, assigns and reassigns masters and tasks, and makes the final technical decision and QC. No prices or invoices.", home: "/master", staff: true },
  { value: "master_technician", team: "workshop", label: "Master Technician", description: "Leads assigned job cards: splits work into technician tasks, tracks progress and performs technical QC. No prices or invoices.", home: "/master", staff: true },
  { value: "ep_manager", team: "workshop", label: "Electrical & Programming Manager", description: "Runs the electrical and programming section: leads those job cards, assigns electricians, arranges the work and sees their own section target and programming commission. No prices or invoices.", home: "/master", staff: true },
  { value: "service_advisor", team: "front_office", label: "Service Advisor", description: "Job card control only: customers, vehicles, job cards and their quotations/invoices at selling price. No reports, garage finances, purchase costs or profit.", home: "/jobs", staff: true },
  { value: "reception", team: "front_office", label: "Reception", description: "Front desk intake: registers customers, vehicles and opens job cards.", home: "/", staff: true },
  { value: "technician", team: "workshop", label: "Technician", description: "Workshop technicians (mechanic, denter, painter, electrician, detailer — set by job title). Works on assigned jobs: sees the customer request, records inspection, diagnosis and photos, and requests parts. No prices or invoices.", home: "/jobs", staff: true },
  { value: "qc", team: "workshop", label: "Quality Control (QC)", description: "Inspects completed work and updates job status. No prices.", home: "/flow", staff: true },
  { value: "parts_manager", team: "parts", label: "Parts Manager", description: "Purchaser: own check-in, parts & inventory, purchasing (quotes, invoices, general expenses). Job cards view-only.", home: "/parts", staff: true },
  { value: "parts", team: "parts", label: "Parts / Store", description: "Purchaser: own check-in, parts & inventory, purchasing (quotes, invoices, general expenses). Job cards view-only.", home: "/parts", staff: true },
  { value: "parts_staff", team: "parts", label: "Parts Staff", description: "Handles parts and inventory. No purchasing or reports.", home: "/parts", staff: true },
  { value: "parts_sales", team: "parts", label: "Spare Parts Sales", description: "Sells parts over the counter: sales orders, customer invoices, payments and returns. Parts leave only through the store.", home: "/parts-sales", staff: true },
  { value: "finance", team: "finance", label: "Finance / Accounts", description: "Invoices, payments and financial reports. No workshop edits.", home: "/invoices", staff: true },
  { value: "washing", team: "workshop", label: "Washing / Detailing", description: "Works on assigned wash jobs and updates their status.", home: "/", staff: true },
  { value: "marketing", team: "support", label: "Marketing / Agency", description: "Manages website tracking codes and integrations (GA4, Tag Manager, Meta Pixel) and views leads. No workshop or financial access.", home: "/marketing", staff: true },
  { value: "security", team: "support", label: "Security / Gate", description: "Takes staff attendance and releases car keys at the gate against a paid customer's gate pass. No payroll, salaries, workshop or financial access.", home: "/attendance", staff: true },
  { value: "viewer", team: "support", label: "Viewer (Read-only)", description: "Read-only visibility across the CRM.", home: "/", staff: true },
  { value: "customer", team: "support", label: "Customer", description: "Portal access to own vehicles, jobs and invoices only.", home: "/portal", staff: false },
]

export const ROLE_MAP: Record<string, RoleMeta> = Object.fromEntries(
  ROLE_LIST.map((r) => [r.value, r]),
)

export function roleLabel(role: string | null | undefined): string {
  if (!role) return "Unknown"
  return ROLE_MAP[role]?.label ?? role
}

export function roleHome(role: string | null | undefined): string {
  if (!role) return "/"
  return ROLE_MAP[role]?.home ?? "/"
}

// ---------------- Permissions ----------------

export type Permission =
  | "customers.view" | "customers.create" | "customers.edit" | "customers.delete"
  | "vehicles.view" | "vehicles.create" | "vehicles.edit" | "vehicles.transfer" | "vehicles.delete"
  | "jobs.view_all" | "jobs.view_assigned" | "jobs.create" | "jobs.edit" | "jobs.update_status" | "jobs.assign" | "jobs.delete" | "jobs.qc_approve"
  | "jobs.assign_master" | "jobs.override_master" | "tasks.assign" | "flow.view" | "labour.advise"
  | "inspection.manage" | "diagnostics.manage" | "parts.request"
  | "quotations.view" | "quotations.create" | "quotations.edit" | "quotations.approve"
  | "invoices.view" | "invoices.create" | "invoices.edit"
  | "payments.view" | "payments.record"
  | "prices.view"
  | "costs.view" | "suppliers.view" | "profit.view"
  | "parts.view" | "parts.manage" | "purchase_orders.manage"
  | "parts_sales.view" | "parts_sales.manage"
  | "reports.view" | "reports.financial"
  | "expenses.manage" | "payroll.manage"
  | "appointments.view" | "appointments.manage"
  | "leads.view" | "leads.manage"
  | "marketing.view" | "marketing.manage"
  | "website.manage"
  | "attendance.view_all" | "attendance.record" | "attendance.manage"
  | "gate_pass.release"
  | "subscriptions.manage" | "subscriptions.approve" | "subscriptions.view_assigned" | "continuity.view"
  | "insurance.view" | "insurance.manage" | "insurance.approve"
  | "contracts.view" | "contracts.manage"
  | "marketplace.view" | "marketplace.manage" | "marketplace.finance" | "marketplace.settings"
  | "users.manage" | "permissions.manage" | "settings.manage" | "audit.view"

export interface PermGroup {
  group: string
  perms: { key: Permission; label: string }[]
}

// Drives the admin permission-matrix UI. Order = display order.
export const PERMISSION_CATALOG: PermGroup[] = [
  {
    group: "Customers",
    perms: [
      { key: "customers.view", label: "View customers" },
      { key: "customers.create", label: "Create customers" },
      { key: "customers.edit", label: "Edit customers" },
      { key: "customers.delete", label: "Delete customers" },
    ],
  },
  {
    group: "Vehicles",
    perms: [
      { key: "vehicles.view", label: "View vehicles" },
      { key: "vehicles.create", label: "Add vehicles" },
      { key: "vehicles.edit", label: "Edit vehicles" },
      { key: "vehicles.transfer", label: "Transfer ownership" },
      { key: "vehicles.delete", label: "Delete vehicles" },
    ],
  },
  {
    group: "Job Cards",
    perms: [
      { key: "jobs.view_all", label: "View all jobs" },
      { key: "jobs.view_assigned", label: "View assigned jobs only" },
      { key: "jobs.create", label: "Create job cards" },
      { key: "jobs.edit", label: "Edit job cards" },
      { key: "jobs.update_status", label: "Update job status" },
      { key: "jobs.assign", label: "Assign technicians" },
      { key: "jobs.qc_approve", label: "Approve or reject technician work (QC)" },
      { key: "jobs.assign_master", label: "Assign the Master Technician to a job card" },
      { key: "jobs.override_master", label: "Override another person's Master Technician assignment" },
      { key: "tasks.assign", label: "Split job cards into technician tasks" },
      { key: "flow.view", label: "See the Car Flow board (opens assigned job cards only)" },
      { key: "labour.advise", label: "Adjust labour hours on programming & electrical lines" },
      { key: "jobs.delete", label: "Delete job cards" },
    ],
  },
  {
    group: "Workshop Floor",
    perms: [
      { key: "inspection.manage", label: "Record vehicle inspection (assigned jobs)" },
      { key: "diagnostics.manage", label: "Diagnose & run AI diagnostics (assigned jobs)" },
      { key: "parts.request", label: "Request parts for a job" },
    ],
  },
  {
    group: "Quotations",
    perms: [
      { key: "quotations.view", label: "View quotations" },
      { key: "quotations.create", label: "Create quotations" },
      { key: "quotations.edit", label: "Edit quotations" },
      { key: "quotations.approve", label: "Approve quotations" },
    ],
  },
  {
    group: "Invoices & Payments",
    perms: [
      { key: "invoices.view", label: "View invoices" },
      { key: "invoices.create", label: "Create invoices" },
      { key: "invoices.edit", label: "Edit invoices" },
      { key: "payments.view", label: "View payments" },
      { key: "payments.record", label: "Record payments" },
    ],
  },
  {
    group: "Financial Visibility",
    perms: [
      { key: "prices.view", label: "See selling prices & totals" },
      { key: "costs.view", label: "See purchase / supplier cost" },
      { key: "suppliers.view", label: "See supplier identity" },
      { key: "profit.view", label: "See profit & margin" },
    ],
  },
  {
    group: "Parts & Inventory",
    perms: [
      { key: "parts.view", label: "View parts & inventory" },
      { key: "parts.manage", label: "Manage inventory" },
      { key: "purchase_orders.manage", label: "Manage purchase orders" },
    ],
  },
  {
    group: "Spare Parts Sales",
    perms: [
      { key: "parts_sales.view", label: "View spare parts sales orders" },
      { key: "parts_sales.manage", label: "Create sales orders, invoices, payments and returns" },
    ],
  },
  {
    group: "Reports",
    perms: [
      { key: "reports.view", label: "View reports" },
      { key: "reports.financial", label: "View financial reports" },
    ],
  },
  {
    group: "Expenses & Payroll",
    perms: [
      { key: "expenses.manage", label: "Record company expenses & upload bills" },
      { key: "payroll.manage", label: "Record salary payments" },
    ],
  },
  {
    group: "Website & Leads",
    perms: [
      { key: "appointments.view", label: "View appointments" },
      { key: "appointments.manage", label: "Manage appointments" },
      { key: "leads.view", label: "View leads" },
      { key: "leads.manage", label: "Manage leads" },
      { key: "marketing.view", label: "View website analytics" },
      { key: "marketing.manage", label: "Manage website tracking & integrations" },
      { key: "website.manage", label: "Edit website content, images & blog" },
    ],
  },
  {
    group: "Attendance",
    perms: [
      { key: "attendance.view_all", label: "View all staff attendance & reports" },
      { key: "attendance.record", label: "Log staff check-in / check-out (no payroll or deletes)" },
      { key: "attendance.manage", label: "Edit attendance records & shift settings" },
    ],
  },
  {
    group: "Gate & Keys",
    perms: [{ key: "gate_pass.release", label: "See gate passes & release keys to paid customers" }],
  },
  {
    group: "Subscriptions & Continuity",
    perms: [
      { key: "subscriptions.manage", label: "Manage subscriptions & record renewal payments" },
      { key: "subscriptions.approve", label: "Confirm renewal payments & verify billing portals" },
      { key: "subscriptions.view_assigned", label: "View subscriptions assigned to me only" },
      { key: "continuity.view", label: "View critical services monitoring" },
    ],
  },
  {
    group: "Insurance",
    perms: [
      { key: "insurance.view", label: "View insurance companies, claims and estimates" },
      { key: "insurance.manage", label: "Create claims, estimates and manage insurers" },
      { key: "insurance.approve", label: "Record insurer approvals; reject, cancel or total-loss claims" },
    ],
  },
  {
    group: "Warranty & Service Contracts",
    perms: [
      { key: "contracts.view", label: "View warranty and service contracts and their claims" },
      { key: "contracts.manage", label: "Create plans and contracts, send for signing, cancel" },
    ],
  },
  {
    group: "Parts Marketplace",
    perms: [
      { key: "marketplace.view", label: "View the Parts Marketplace control centre (suppliers, requests, orders, claims, reports)" },
      { key: "marketplace.manage", label: "Approve businesses, verify brands, handle orders, claims and disputes" },
      { key: "marketplace.finance", label: "See marketplace payments, issue refunds, view commissions and profitability" },
      { key: "marketplace.settings", label: "Change commissions, memberships and marketplace settings" },
    ],
  },
  {
    group: "Administration",
    perms: [
      { key: "users.manage", label: "Manage users" },
      { key: "permissions.manage", label: "Edit permissions matrix" },
      { key: "settings.manage", label: "Manage settings" },
      { key: "audit.view", label: "View audit log" },
    ],
  },
]

export const ALL_PERMISSIONS: Permission[] = PERMISSION_CATALOG.flatMap((g) => g.perms.map((p) => p.key))

// ---------------- Invite lifecycle ----------------

export type InviteStatus = "not_sent" | "invited" | "email_failed" | "accepted" | "active"

export interface InviteStatusMeta {
  label: string
  /** Tailwind tone key used by the badge in the UI */
  tone: "muted" | "amber" | "destructive" | "sky" | "emerald"
  description: string
}

export const INVITE_STATUS_META: Record<InviteStatus, InviteStatusMeta> = {
  not_sent: { label: "Not sent", tone: "muted", description: "Account created but no invite sent yet." },
  invited: { label: "Invited", tone: "amber", description: "Invite link generated; awaiting password setup." },
  email_failed: { label: "Email failed", tone: "destructive", description: "Automatic email failed — share the link manually." },
  accepted: { label: "Password set", tone: "sky", description: "User set their password but hasn't signed in yet." },
  active: { label: "Active", tone: "emerald", description: "User has signed in and is active." },
}

export function inviteStatusMeta(status: string | null | undefined): InviteStatusMeta {
  return INVITE_STATUS_META[(status ?? "not_sent") as InviteStatus] ?? INVITE_STATUS_META.not_sent
}
