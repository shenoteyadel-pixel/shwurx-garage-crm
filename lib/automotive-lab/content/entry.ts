import type { EduEntry, FaultEntry, L, LList } from "../types"

type Pair = [en: string, ar: string]
type ListPair = [en: string[], ar: string[]]

interface EntryInput {
  id: string
  name: Pair
  fn: Pair
  principle: Pair
  symptoms: ListPair
  causes: ListPair
  checks: ListPair
  services: ListPair
}

const l = ([en, ar]: Pair): L => ({ en, ar })
const ll = ([en, ar]: ListPair): LList => ({ en, ar })

export function entry(i: EntryInput): EduEntry {
  return {
    id: i.id,
    name: l(i.name),
    function: l(i.fn),
    principle: l(i.principle),
    symptoms: ll(i.symptoms),
    causes: ll(i.causes),
    checks: ll(i.checks),
    services: ll(i.services),
  }
}

export function fault(i: EntryInput & { affects: string[] }): FaultEntry {
  return { ...entry(i), affects: i.affects }
}
