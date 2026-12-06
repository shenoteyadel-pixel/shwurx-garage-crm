import { notFound } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { getSettings } from "@/lib/settings"
import { PrintButton } from "@/components/print-button"
import { ContractDocument, type ContractDoc } from "@/components/contracts/contract-document"

export const metadata = { title: "Contract PDF · SHWURX Auto Service Center" }

export default async function ContractPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const sb = await createClient()
  const [{ data: c }, settings] = await Promise.all([sb.from("contracts").select("*").eq("id", id).maybeSingle(), getSettings()])
  if (!c) notFound()

  return (
    <main className="min-h-screen bg-neutral-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-3xl justify-end px-4 print:hidden">
        <PrintButton />
      </div>
      <div className="mx-auto max-w-3xl shadow-sm print:max-w-none print:shadow-none">
        <ContractDocument c={c as ContractDoc} settings={settings} />
      </div>
    </main>
  )
}
