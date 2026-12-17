export type LabLang = "en" | "ar"
export type L = { en: string; ar: string }
export type LList = { en: string[]; ar: string[] }

export type LabCategoryId =
  | "engine"
  | "forced-induction"
  | "cooling-lubrication"
  | "fuel-ignition"
  | "transmission"
  | "driveline"
  | "brakes"
  | "chassis"
  | "electrified"

export type LabDifficulty = "beginner" | "intermediate" | "advanced"

/** Stable identifiers: these are written into CRM lead metadata. Never rename. */
export type LabModuleId =
  | "four-stroke-engine"
  | "turbocharger"
  | "cooling-system"
  | "supercharger"
  | "lubrication"
  | "fuel-ignition"
  | "transmission"
  | "differential-awd"
  | "brakes-abs"
  | "suspension-steering"
  | "hybrid-ev"

export interface EduEntry {
  id: string
  name: L
  function: L
  principle: L
  symptoms: LList
  causes: LList
  checks: LList
  services: LList
}

export interface FaultEntry extends EduEntry {
  /** Component ids the fault visibly affects in the scene. */
  affects: string[]
}

export interface ScenarioOption {
  id: string
  label: L
}

/** One row in the viewer's readout panel, read from the scene's telemetry by key. */
export interface ReadoutDef {
  key: string
  label: L
  kind?: "num" | "bool" | "text"
  unit?: string
  digits?: number
  prefix?: string
  /** Telemetry key holding a boolean that turns the row red. */
  warn?: string
  /** Text for boolean rows; defaults to On / Off. */
  on?: L
  off?: L
}

export interface LabModule {
  id: LabModuleId
  category: LabCategoryId
  difficulty: LabDifficulty
  status: "live" | "soon"
  title: L
  summary: L
  seo: { title: L; description: L }
  /** Simulation tuning for the shared control panel. */
  sim?: {
    rpm: { min: number; max: number; default: number; step?: number }
    /** Relabels the main slider for systems that are not driven by engine speed. */
    drive?: { label: L; unit: string }
    speed: { default: number }
    scenarios?: ScenarioOption[]
  }
  readouts?: ReadoutDef[]
  components?: EduEntry[]
  faults?: FaultEntry[]
}

export interface SimState {
  playing: boolean
  rpm: number
  speed: number
  exploded: boolean
  transparent: boolean
  cutaway: boolean
  labels: boolean
  flow: boolean
  fault: string | null
  scenario: string | null
  selected: string | null
}

/** Illustrative readouts emitted by each scene. Never live vehicle data. */
export type Telemetry = Record<string, string | number | boolean | null>

/** Payload shape the lab sends with a CRM lead; mirrored by the server sanitizer. */
export interface LabLeadContext {
  module: LabModuleId
  component: string | null
  fault: string | null
  intent: LabLeadIntent
  symptoms: string
}

export type LabLeadIntent = "diagnostic" | "expert" | "parts"
