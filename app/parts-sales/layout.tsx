import { requirePageAccess } from "@/lib/rbac/context"

export default async function PartsSalesLayout({ children }: { children: React.ReactNode }) {
  await requirePageAccess(["parts_sales.view"], "Spare Parts Sales")
  return <>{children}</>
}
