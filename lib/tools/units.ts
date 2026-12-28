export type Quantity = "torque" | "pressure" | "power" | "volume" | "temperature" | "speed" | "economy"

type Unit = { id: string; label: string; toBase: (v: number) => number; fromBase: (v: number) => number }

const linear = (id: string, label: string, factor: number): Unit => ({
  id,
  label,
  toBase: (v) => v * factor,
  fromBase: (v) => v / factor,
})

/** Base units: N·m, kPa, kW, litre, °C, km/h, L/100km. Factors are exact or SI-defined. */
export const UNITS: Record<Quantity, Unit[]> = {
  torque: [linear("nm", "N·m", 1), linear("lbft", "lb·ft", 1.3558179483314004), linear("kgm", "kgf·m", 9.80665)],
  pressure: [linear("kpa", "kPa", 1), linear("bar", "bar", 100), linear("psi", "psi", 6.894757293168361)],
  power: [linear("kw", "kW", 1), linear("hp", "hp (mechanical)", 0.7456998715822702), linear("ps", "PS (metric)", 0.73549875)],
  volume: [linear("l", "litre", 1), linear("usgal", "US gallon", 3.785411784), linear("ukgal", "UK gallon", 4.54609), linear("cc", "cc", 0.001)],
  temperature: [
    { id: "c", label: "°C", toBase: (v) => v, fromBase: (v) => v },
    { id: "f", label: "°F", toBase: (v) => ((v - 32) * 5) / 9, fromBase: (v) => (v * 9) / 5 + 32 },
  ],
  speed: [linear("kmh", "km/h", 1), linear("mph", "mph", 1.609344)],
  economy: [
    { id: "l100", label: "L/100 km", toBase: (v) => v, fromBase: (v) => v },
    { id: "kml", label: "km/L", toBase: (v) => 100 / v, fromBase: (v) => 100 / v },
    { id: "mpgus", label: "mpg (US)", toBase: (v) => 235.2145833 / v, fromBase: (v) => 235.2145833 / v },
    { id: "mpguk", label: "mpg (UK)", toBase: (v) => 282.4809363 / v, fromBase: (v) => 282.4809363 / v },
  ],
}

/** Returns null for non-numbers, and for zero or negatives where they make no sense (economy). */
export function convert(q: Quantity, value: number, from: string, to: string): number | null {
  if (!Number.isFinite(value)) return null
  if (q === "economy" && value <= 0) return null
  const a = UNITS[q].find((u) => u.id === from)
  const b = UNITS[q].find((u) => u.id === to)
  if (!a || !b) return null
  const out = b.fromBase(a.toBase(value))
  return Number.isFinite(out) ? out : null
}
