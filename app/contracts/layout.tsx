import { requirePageAccess } from "@/lib/rbac/context"

export default async function ContractsLayout({ children }: { children: React.ReactNode }) {
  await requirePageAccess(["contracts.view"], "Warranty & Service Contracts")
  return <>{children}</>
}
