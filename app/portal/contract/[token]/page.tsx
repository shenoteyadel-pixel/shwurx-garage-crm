import { createClient } from "@/lib/supabase/server"
import { getSettings } from "@/lib/settings"
import { PrintButton } from "@/components/print-button"
import { ContractDocument, type ContractDoc } from "@/components/contracts/contract-document"
import { SignPad } from "@/components/contracts/sign-pad"

export const metadata = { title: "Your contract · SHWURX Auto Service Center", robots: { index: false, follow: false } }

export default async function PublicContractPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const valid = /^[0-9a-f-]{36}$/i.test(token)
  const sb = await createClient()
  const [{ data }, settings] = await Promise.all([
    valid ? sb.rpc("get_contract_for_signing", { p_token: token }) : Promise.resolve({ data: null }),
    getSettings(),
  ])
  const c = data as ContractDoc | null

  if (!c) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-100 p-6">
        <div className="flex max-w-sm flex-col gap-2 rounded-xl border border-neutral-200 bg-white p-6 text-center text-neutral-900">
          <h1 className="text-lg font-semibold">Link not available</h1>
          <p className="text-sm leading-relaxed text-neutral-600">
            This contract link is not valid or has been cancelled. Please contact {settings.company_name} for a new link.
          </p>
        </div>
      </main>
    )
  }

  const signed = c.status === "active"

  return (
    <main className="min-h-screen bg-neutral-100 py-6 print:bg-white print:py-0">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 print:max-w-none print:px-0">
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 print:hidden ${
            signed ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          <p className="text-sm leading-relaxed">
            {signed
              ? "Thank you. This contract is signed and active. You can download a copy for your records."
              : "Please read your contract below, then sign at the bottom."}
          </p>
          <PrintButton />
        </div>
        <div className="shadow-sm print:shadow-none">
          <ContractDocument c={c} settings={settings} />
        </div>
        {!signed && (
          <div className="print:hidden">
            <SignPad token={token} defaultName={c.customer_name} />
          </div>
        )}
      </div>
    </main>
  )
}
