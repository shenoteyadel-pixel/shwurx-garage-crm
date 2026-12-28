import type { MarketplaceTransaction, Quotation, Supplier, WarrantyClaim } from "./types"

export type AlertSeverity = "high" | "medium" | "low"

export interface RiskAlert {
  id: string
  kind: "suspicious_price" | "repeated_incorrect_parts" | "unusual_quotation_activity" | "duplicate_invoice" | "warranty_rejection_pattern"
  severity: AlertSeverity
  subject: string
  detail: string
  /** Alerts are signals for human review, never automatic verdicts. */
  requiresHumanReview: true
}

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Robust outlier test (median absolute deviation). Quotes far below market are
 * a counterfeit/bait signal; far above is an overcharge signal. Needs >= 4
 * comparable quotes for the same part and quality grade.
 */
export function detectSuspiciousPrices(quotes: Quotation[], threshold = 3.5): RiskAlert[] {
  const groups = new Map<string, Quotation[]>()
  for (const q of quotes) {
    const key = `${q.partNumber}|${q.quality}`
    groups.set(key, [...(groups.get(key) ?? []), q])
  }
  const alerts: RiskAlert[] = []
  for (const [key, list] of groups) {
    if (list.length < 4) continue
    const prices = list.map((q) => q.price)
    const med = median(prices)
    const mad = median(prices.map((p) => Math.abs(p - med))) || med * 0.05
    for (const q of list) {
      const z = (0.6745 * (q.price - med)) / mad
      if (Math.abs(z) < threshold) continue
      const low = z < 0
      alerts.push({
        id: `price-${q.id}`,
        kind: "suspicious_price",
        severity: low && q.quality === "genuine" ? "high" : "medium",
        subject: `${key.split("|")[0]} (${q.quality})`,
        detail: `Quote ${q.id} at AED ${q.price.toFixed(2)} is ${low ? "far below" : "far above"} the market median of AED ${med.toFixed(2)}.${low && q.quality === "genuine" ? " Unusually cheap genuine parts warrant an authenticity check." : ""}`,
        requiresHumanReview: true,
      })
    }
  }
  return alerts
}

export function detectRepeatedIncorrectParts(txns: MarketplaceTransaction[], suppliers: Supplier[], minCount = 3, minRate = 0.08): RiskAlert[] {
  const name = new Map(suppliers.map((s) => [s.id, s.name]))
  const per = new Map<string, { total: number; wrong: number }>()
  for (const t of txns) {
    if (t.delivered === "pending") continue
    const a = per.get(t.supplierId) ?? { total: 0, wrong: 0 }
    a.total++
    if (t.delivered === "incorrect") a.wrong++
    per.set(t.supplierId, a)
  }
  const out: RiskAlert[] = []
  for (const [sid, a] of per) {
    const rate = a.wrong / a.total
    if (a.wrong >= minCount && rate >= minRate) {
      out.push({
        id: `incorrect-${sid}`,
        kind: "repeated_incorrect_parts",
        severity: rate >= 0.15 ? "high" : "medium",
        subject: name.get(sid) ?? sid,
        detail: `${a.wrong} of ${a.total} deliveries were incorrect parts (${Math.round(rate * 100)}%).`,
        requiresHumanReview: true,
      })
    }
  }
  return out
}

/** A supplier submitting many quotes in a short window (bid flooding / scraping). */
export function detectUnusualQuotationActivity(quotes: Quotation[], suppliers: Supplier[], windowMinutes = 10, maxInWindow = 8): RiskAlert[] {
  const name = new Map(suppliers.map((s) => [s.id, s.name]))
  const per = new Map<string, number[]>()
  for (const q of quotes) per.set(q.supplierId, [...(per.get(q.supplierId) ?? []), Date.parse(q.createdAt)])
  const out: RiskAlert[] = []
  for (const [sid, times] of per) {
    times.sort((a, b) => a - b)
    let peak = 0
    for (let i = 0, j = 0; j < times.length; j++) {
      while (times[j] - times[i] > windowMinutes * 60_000) i++
      peak = Math.max(peak, j - i + 1)
    }
    if (peak > maxInWindow) {
      out.push({
        id: `burst-${sid}`,
        kind: "unusual_quotation_activity",
        severity: "medium",
        subject: name.get(sid) ?? sid,
        detail: `${peak} quotations within ${windowMinutes} minutes (limit ${maxInWindow}).`,
        requiresHumanReview: true,
      })
    }
  }
  return out
}

/** Normalised invoice fingerprint: supplier + invoice number (alnum only) + amount. */
export function invoiceFingerprint(supplierId: string, invoiceNumber: string, amount: number): string {
  return `${supplierId}:${invoiceNumber.replace(/[^a-z0-9]/gi, "").toUpperCase()}:${amount.toFixed(2)}`
}

export function detectDuplicateInvoices(txns: MarketplaceTransaction[]): RiskAlert[] {
  const seen = new Map<string, MarketplaceTransaction[]>()
  for (const t of txns) {
    const fp = invoiceFingerprint(t.supplierId, t.invoiceNumber, t.cost)
    seen.set(fp, [...(seen.get(fp) ?? []), t])
    if (t.invoiceHash) {
      const hk = `hash:${t.invoiceHash}`
      seen.set(hk, [...(seen.get(hk) ?? []), t])
    }
  }
  const out: RiskAlert[] = []
  const reported = new Set<string>()
  for (const [fp, list] of seen) {
    const ids = [...new Set(list.map((t) => t.id))]
    if (ids.length < 2) continue
    const key = ids.sort().join(",")
    if (reported.has(key)) continue
    reported.add(key)
    out.push({
      id: `dup-${key}`,
      kind: "duplicate_invoice",
      severity: "high",
      subject: `Invoice ${list[0].invoiceNumber}`,
      detail: `${ids.length} transactions share the same ${fp.startsWith("hash:") ? "document file" : "supplier, invoice number and amount"}: ${ids.join(", ")}.`,
      requiresHumanReview: true,
    })
  }
  return out
}

/** Suppliers rejecting a much higher share of warranty claims than the network. */
export function detectWarrantyRejectionPatterns(claims: WarrantyClaim[], passportSupplier: Map<string, string>, suppliers: Supplier[]): RiskAlert[] {
  const name = new Map(suppliers.map((s) => [s.id, s.name]))
  const per = new Map<string, { decided: number; rejected: number }>()
  let decided = 0
  let rejected = 0
  for (const c of claims) {
    const wasRejected = c.events.some((e) => e.toStage === "rejected")
    const wasDecided = wasRejected || c.events.some((e) => e.toStage === "approved")
    if (!wasDecided) continue
    const sid = passportSupplier.get(c.passportId)
    if (!sid) continue
    const a = per.get(sid) ?? { decided: 0, rejected: 0 }
    a.decided++
    decided++
    if (wasRejected) {
      a.rejected++
      rejected++
    }
    per.set(sid, a)
  }
  const networkRate = decided ? rejected / decided : 0
  const out: RiskAlert[] = []
  for (const [sid, a] of per) {
    if (a.decided < 3) continue
    const rate = a.rejected / a.decided
    if (rate >= 0.5 && rate >= networkRate * 1.8) {
      out.push({
        id: `wr-${sid}`,
        kind: "warranty_rejection_pattern",
        severity: "medium",
        subject: name.get(sid) ?? sid,
        detail: `Rejected ${a.rejected} of ${a.decided} warranty claims (${Math.round(rate * 100)}%) vs network ${Math.round(networkRate * 100)}%.`,
        requiresHumanReview: true,
      })
    }
  }
  return out
}
