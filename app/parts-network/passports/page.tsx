import Link from "next/link"
import { requireNetworkActor, scopedData } from "@/lib/parts-network/server"
import { maskVin } from "@/lib/parts-network/security"
import { AuthenticityBadge, SectionTitle, fmtDate } from "@/components/parts-network/bits"

export default async function PassportsPage() {
  const { actor } = await requireNetworkActor()
  const data = scopedData(actor)

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle title="Digital Parts Passports" sub={`${data.passports.length} parts visible to ${actor.name}. Each purchased part has a unique SWURX ID, QR code, warranty certificates and a full history.`} />
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">SWURX ID</th>
              <th className="px-3 py-2">Part</th>
              <th className="px-3 py-2">OEM no.</th>
              <th className="px-3 py-2">Vehicle</th>
              <th className="px-3 py-2">Installed</th>
              <th className="px-3 py-2">Authenticity</th>
            </tr>
          </thead>
          <tbody>
            {data.passports.map((p) => (
              <tr key={p.id} className="border-t border-border">
                <td className="px-3 py-2 font-mono">
                  <Link href={`/parts-network/passports/${p.id}`} className="text-primary underline-offset-2 hover:underline">{p.id}</Link>
                </td>
                <td className="px-3 py-2">{p.description}</td>
                <td className="px-3 py-2 font-mono">{p.oemNumber.value}</td>
                <td className="px-3 py-2 font-mono">{data.canSeeVin ? p.vin : maskVin(p.vin)}</td>
                <td className="px-3 py-2">{fmtDate(p.installedAt)}</td>
                <td className="px-3 py-2"><AuthenticityBadge status={p.authenticity} /></td>
              </tr>
            ))}
            {data.passports.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No passports for this organisation.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
