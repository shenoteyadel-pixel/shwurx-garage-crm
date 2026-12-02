import { requirePageAccess } from "@/lib/rbac/context"

export default async function InsuranceLayout({ children }: { children: React.ReactNode }) {
  await requirePageAccess(["insurance.view"], "Insurance")
  return <>{children}</>
}
