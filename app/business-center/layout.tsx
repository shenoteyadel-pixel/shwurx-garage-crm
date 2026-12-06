import { requireOwner } from "@/lib/rbac/context"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { BusinessCenterNav } from "@/components/business-center/nav"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Business & Investment Center · SHWURX",
  description: "Confidential owner-only corporate profile and data sources.",
}

export default async function BusinessCenterLayout({ children }: { children: React.ReactNode }) {
  await requireOwner()
  const shellUser = await getShellUser()

  return (
    <AppShell user={shellUser}>
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <header className="flex flex-col gap-1">
          <p className="text-xs font-medium uppercase tracking-wider text-primary">Confidential · Owner only</p>
          <h1 className="text-balance text-2xl font-semibold">Business &amp; Investment Center</h1>
        </header>
        <BusinessCenterNav />
        {children}
      </div>
    </AppShell>
  )
}
