import { requirePageAccess } from "@/lib/rbac/context"

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  await requirePageAccess(["parts.view"], "Store Requests")
  return <>{children}</>
}
