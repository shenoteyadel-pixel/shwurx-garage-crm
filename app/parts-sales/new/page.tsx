import Link from "next/link"
import { getShellUser } from "@/lib/shell-user"
import { requirePageAccess } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { NewSaleForm } from "@/components/parts-sales/new-sale-form"
import { ArrowLeft } from "lucide-react"

export default async function NewSalePage() {
  await requirePageAccess(["parts_sales.manage"], "New sale")
  const user = await getShellUser()
  return (
    <AppShell user={user}>
      <Link href="/parts-sales" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Spare Parts Sales
      </Link>
      <h1 className="mb-6 text-balance text-2xl font-bold tracking-tight">New sale</h1>
      <NewSaleForm />
    </AppShell>
  )
}
