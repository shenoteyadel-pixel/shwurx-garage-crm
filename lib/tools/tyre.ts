/** ETRTO/ISO load index → max load per tyre in kg. Only the common passenger range is listed. */
const LOAD_KG: Record<number, number> = {
  70: 335, 71: 345, 72: 355, 73: 365, 74: 375, 75: 387, 76: 400, 77: 412, 78: 425, 79: 437,
  80: 450, 81: 462, 82: 475, 83: 487, 84: 500, 85: 515, 86: 530, 87: 545, 88: 560, 89: 580,
  90: 600, 91: 615, 92: 630, 93: 650, 94: 670, 95: 690, 96: 710, 97: 730, 98: 750, 99: 775,
  100: 800, 101: 825, 102: 850, 103: 875, 104: 900, 105: 925, 106: 950, 107: 975, 108: 1000, 109: 1030,
  110: 1060, 111: 1090, 112: 1120, 113: 1150, 114: 1180, 115: 1215, 116: 1250, 117: 1285, 118: 1320, 119: 1360, 120: 1400,
}

/** ISO speed symbols → max speed in km/h. Z means "over 240" and is not a fixed number. */
const SPEED_KMH: Record<string, number | null> = {
  L: 120, M: 130, N: 140, P: 150, Q: 160, R: 170, S: 180, T: 190, U: 200, H: 210, V: 240, W: 270, Y: 300, Z: null,
}

export type TyreReading = {
  widthMm: number
  aspectPct: number
  construction: "radial" | "diagonal"
  rimIn: number
  sidewallMm: number
  diameterMm: number
  loadIndex: number | null
  loadKg: number | null
  speedSymbol: string | null
  speedKmh: number | null
  speedOver240: boolean
  reinforced: boolean
  runFlat: boolean
}

const RE = /^(\d{3})\s*\/\s*(\d{2})\s*(Z?R|D|B|-)\s*F?\s*(\d{2}(?:\.\d)?)(?:\s*(\d{2,3})\s*\(?([A-Z])\)?)?\s*(XL|RF|EXTRA\s*LOAD)?\s*(RFT|ROF|SSR|ZP|RUN\s*FLAT)?$/

/** Parses metric passenger sizes like "225/45 R17 94W" or "255/35ZR19 96Y XL". Null when not that format. */
export function readTyreSize(input: string): TyreReading | null {
  const s = input.trim().toUpperCase().replace(/\s+/g, " ")
  const m = RE.exec(s)
  if (!m) return null
  const widthMm = Number(m[1])
  const aspectPct = Number(m[2])
  const rimIn = Number(m[4])
  if (widthMm < 115 || widthMm > 395 || aspectPct < 20 || aspectPct > 95 || rimIn < 10 || rimIn > 26) return null

  const sidewallMm = (widthMm * aspectPct) / 100
  const loadIndex = m[5] ? Number(m[5]) : null
  const speedSymbol = m[6] ?? (m[3] === "ZR" ? "Z" : null)
  const speedKnown = speedSymbol != null && speedSymbol in SPEED_KMH

  return {
    widthMm,
    aspectPct,
    construction: m[3] === "D" || m[3] === "B" || m[3] === "-" ? "diagonal" : "radial",
    rimIn,
    sidewallMm: Math.round(sidewallMm * 10) / 10,
    diameterMm: Math.round(rimIn * 25.4 + 2 * sidewallMm),
    loadIndex,
    loadKg: loadIndex != null ? (LOAD_KG[loadIndex] ?? null) : null,
    speedSymbol: speedKnown ? speedSymbol : null,
    speedKmh: speedKnown ? SPEED_KMH[speedSymbol!] : null,
    speedOver240: speedSymbol === "Z",
    reinforced: Boolean(m[7]),
    runFlat: Boolean(m[8]),
  }
}
