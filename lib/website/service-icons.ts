import {
  ArrowDownUp, Car, CarFront, ClipboardCheck, Cog, Cpu, Gauge, Gem, HardDrive, PaintBucket, Ruler,
  ScanSearch, Settings2, Snowflake, Wrench, Zap, type LucideIcon,
} from "lucide-react"
import type { ServiceKind } from "./types"

export const SERVICE_ICONS: Record<ServiceKind, LucideIcon> = {
  mechanical: Wrench,
  diagnostics: ScanSearch,
  bodywork: Car,
  painting: PaintBucket,
  programming_online: Cpu,
  programming_offline: HardDrive,
  engine: Cog,
  transmission: Settings2,
  electrical: Zap,
  chassis: Ruler,
  collision: CarFront,
  performance: Gauge,
  suspension: ArrowDownUp,
  aircon: Snowflake,
  inspection: ClipboardCheck,
  luxury: Gem,
}
