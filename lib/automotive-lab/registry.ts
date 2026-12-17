import type { L, LabCategoryId, LabDifficulty, LabModule, LabModuleId } from "./types"
import { ENGINE_COMPONENTS, ENGINE_FAULTS } from "./content/engine"
import { TURBO_COMPONENTS, TURBO_FAULTS } from "./content/turbo"
import { COOLING_COMPONENTS, COOLING_FAULTS } from "./content/cooling"

export const LAB_BASE_PATH = "/automotive-lab"
export const LAB_LEAD_SOURCE = "SWURX Automotive Lab"
export const LAB_PARTS_SOURCE = "SWURX Automotive Lab Parts"
/** Bump when module, component or fault IDs/content change, so CRM links can tell which content they reference. */
export const LAB_CONTENT_VERSION = 1

export function isLabSource(source: unknown): boolean {
  return source === LAB_LEAD_SOURCE || source === LAB_PARTS_SOURCE
}

/** Deterministic per submission, so a retried request gets the same reference. */
export function labLeadRef(seed: string): string {
  return "LAB-" + seed.replace(/[^a-fA-F0-9]/g, "").slice(0, 8).toUpperCase()
}

export const LAB_CATEGORIES: { id: LabCategoryId; label: L }[] = [
  { id: "engine", label: { en: "Engine Systems", ar: "أنظمة المحرك" } },
  { id: "forced-induction", label: { en: "Turbocharger & Supercharger", ar: "التيربو والسوبرتشارجر" } },
  { id: "cooling-lubrication", label: { en: "Cooling & Lubrication", ar: "التبريد والتزييت" } },
  { id: "fuel-ignition", label: { en: "Fuel & Ignition", ar: "الوقود والإشعال" } },
  { id: "transmission", label: { en: "Transmission Systems", ar: "أنظمة ناقل الحركة" } },
  { id: "driveline", label: { en: "Differential & AWD", ar: "الدفرنس والدفع الرباعي" } },
  { id: "brakes", label: { en: "Brakes & ABS", ar: "الفرامل ونظام ABS" } },
  { id: "chassis", label: { en: "Suspension & Steering", ar: "التعليق والتوجيه" } },
  { id: "electrified", label: { en: "Hybrid & Electric Vehicles", ar: "السيارات الهجينة والكهربائية" } },
]

export const DIFFICULTY_LABEL: Record<LabDifficulty, L> = {
  beginner: { en: "Beginner", ar: "مبتدئ" },
  intermediate: { en: "Intermediate", ar: "متوسط" },
  advanced: { en: "Advanced", ar: "متقدم" },
}

const soon = (
  id: LabModuleId,
  category: LabCategoryId,
  difficulty: LabDifficulty,
  title: L,
  summary: L,
): LabModule => ({ id, category, difficulty, status: "soon", title, summary, seo: { title, description: summary } })

export const LAB_MODULES: LabModule[] = [
  {
    id: "four-stroke-engine",
    category: "engine",
    difficulty: "beginner",
    status: "live",
    title: { en: "Four-Stroke Inline-4 Engine", ar: "محرك رباعي الأشواط بأربع أسطوانات" },
    summary: {
      en: "Watch pistons, crankshaft, camshafts and valves move through the full 720° intake, compression, power and exhaust cycle.",
      ar: "شاهد المكابس وعمود المرفق والكامات والصمامات خلال دورة كاملة 720 درجة: السحب والضغط والقدرة والعادم.",
    },
    seo: {
      title: { en: "How a Four-Stroke Engine Works | Interactive 3D", ar: "كيف يعمل المحرك رباعي الأشواط | تفاعلي ثلاثي الأبعاد" },
      description: {
        en: "Explore an interactive 3D inline-four engine. Adjust RPM, see valve timing and ignition, and learn the symptoms of misfires and compression loss.",
        ar: "استكشف محركاً رباعي الأسطوانات تفاعلياً ثلاثي الأبعاد. اضبط الدورات وشاهد توقيت الصمامات والإشعال وتعرّف على أعراض التقطيع وفقدان الضغط.",
      },
    },
    sim: {
      rpm: { min: 800, max: 7000, default: 900 },
      speed: { default: 0.12 },
    },
    components: ENGINE_COMPONENTS,
    faults: ENGINE_FAULTS,
  },
  {
    id: "turbocharger",
    category: "forced-induction",
    difficulty: "intermediate",
    status: "live",
    title: { en: "Turbocharger", ar: "الشاحن التوربيني (التيربو)" },
    summary: {
      en: "See exhaust gas spin the turbine, the compressor build boost, and the wastegate hold it in check.",
      ar: "شاهد غازات العادم تدير التوربين، والضاغط يبني الضغط، وصمام التصريف يتحكم فيه.",
    },
    seo: {
      title: { en: "How a Turbocharger Works | Interactive 3D", ar: "كيف يعمل التيربو | تفاعلي ثلاثي الأبعاد" },
      description: {
        en: "Interactive 3D turbocharger with exhaust and intake airflow, illustrative boost, turbo lag, boost leak, wastegate and bearing fault simulations.",
        ar: "تيربو تفاعلي ثلاثي الأبعاد مع تدفق العادم والسحب وضغط توضيحي ومحاكاة تأخر الاستجابة وتسرب الضغط وأعطال صمام التصريف والمحامل.",
      },
    },
    sim: {
      rpm: { min: 1000, max: 7000, default: 3000 },
      speed: { default: 0.5 },
    },
    components: TURBO_COMPONENTS,
    faults: TURBO_FAULTS,
  },
  {
    id: "cooling-system",
    category: "cooling-lubrication",
    difficulty: "beginner",
    status: "live",
    title: { en: "Engine Cooling System", ar: "نظام تبريد المحرك" },
    summary: {
      en: "Follow coolant from the water pump through the engine, thermostat and radiator, colour-coded by temperature.",
      ar: "تتبّع سائل التبريد من الطرمبة عبر المحرك والثرموستات والرديتر، ملوناً حسب درجة الحرارة.",
    },
    seo: {
      title: { en: "How an Engine Cooling System Works | Interactive 3D", ar: "كيف يعمل نظام تبريد المحرك | تفاعلي ثلاثي الأبعاد" },
      description: {
        en: "Interactive 3D cooling system: thermostat, water pump, radiator and fans. Simulate cold start, overheating, stuck thermostat and coolant leaks.",
        ar: "نظام تبريد تفاعلي ثلاثي الأبعاد: الثرموستات والطرمبة والرديتر والمراوح. حاكِ التشغيل البارد وارتفاع الحرارة وتعطل الثرموستات وتسرب السائل.",
      },
    },
    sim: {
      rpm: { min: 800, max: 6000, default: 1500 },
      speed: { default: 1 },
      scenarios: [
        { id: "cold", label: { en: "Cold start", ar: "تشغيل بارد" } },
        { id: "normal", label: { en: "Normal temperature", ar: "حرارة التشغيل الطبيعية" } },
        { id: "hot", label: { en: "Hot day in traffic", ar: "يوم حار في الزحام" } },
      ],
    },
    components: COOLING_COMPONENTS,
    faults: COOLING_FAULTS,
  },
  soon("supercharger", "forced-induction", "intermediate", { en: "Supercharger", ar: "السوبرتشارجر" }, { en: "Belt-driven boost: roots, twin-screw and centrifugal designs compared.", ar: "ضغط مدار بالسير: مقارنة بين تصاميم روتس والبرغي المزدوج والطرد المركزي." }),
  soon("lubrication", "cooling-lubrication", "beginner", { en: "Lubrication System", ar: "نظام التزييت" }, { en: "Oil pump, filter and galleries keeping every bearing alive.", ar: "طرمبة الزيت والفلتر والممرات التي تحمي كل محمل." }),
  soon("fuel-ignition", "fuel-ignition", "intermediate", { en: "Fuel & Ignition", ar: "الوقود والإشعال" }, { en: "From fuel pump to spark: direct injection, coils and timing advance.", ar: "من طرمبة الوقود إلى الشرارة: الحقن المباشر والكويلات وتقديم التوقيت." }),
  soon("transmission", "transmission", "advanced", { en: "Automatic & DCT Transmissions", ar: "ناقل الحركة الأوتوماتيكي ومزدوج القابض" }, { en: "Planetary gearsets, clutches and torque converters in motion.", ar: "التروس الكوكبية والقوابض ومحول العزم أثناء الحركة." }),
  soon("differential-awd", "driveline", "advanced", { en: "Differential & AWD", ar: "الدفرنس والدفع الرباعي" }, { en: "How wheels turn at different speeds and torque is shared.", ar: "كيف تدور العجلات بسرعات مختلفة ويُوزّع العزم." }),
  soon("brakes-abs", "brakes", "beginner", { en: "Brakes & ABS", ar: "الفرامل ونظام ABS" }, { en: "Hydraulics, calipers and the ABS modulator preventing lock-up.", ar: "الهيدروليك والكاليبرات ووحدة ABS التي تمنع انغلاق العجلات." }),
  soon("suspension-steering", "chassis", "intermediate", { en: "Suspension & Steering", ar: "التعليق والتوجيه" }, { en: "Springs, dampers, geometry and electric power steering.", ar: "النوابض والمساعدات والزوايا والتوجيه الكهربائي." }),
  soon("hybrid-ev", "electrified", "advanced", { en: "Hybrid & Electric Drive", ar: "الدفع الهجين والكهربائي" }, { en: "Battery, inverter and motor power flow, with regenerative braking.", ar: "تدفق الطاقة بين البطارية والعاكس والمحرك مع الكبح المتجدد." }),
]

export function getLabModule(id: string): LabModule | undefined {
  return LAB_MODULES.find((m) => m.id === id)
}

export function liveModules(): LabModule[] {
  return LAB_MODULES.filter((m) => m.status === "live")
}

export function labModulePath(id: LabModuleId): string {
  return `${LAB_BASE_PATH}/${id}`
}

const MODULE_IDS = new Set<string>(LAB_MODULES.map((m) => m.id))
const ENTRY_ID = /^[a-z0-9-]{1,48}$/

/** Server-side guard for lead metadata: only known modules and well-formed ids pass. */
export function sanitizeLabContext(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const mod = typeof r.module === "string" && MODULE_IDS.has(r.module) ? getLabModule(r.module) : undefined
  if (!mod || mod.status !== "live") return null
  const known = (list: { id: string }[] | undefined, v: unknown) =>
    typeof v === "string" && ENTRY_ID.test(v) && list?.some((e) => e.id === v) ? v : null
  return {
    lab_module: mod.id,
    lab_component: known(mod.components, r.component),
    lab_fault: known(mod.faults, r.fault),
    lab_intent: r.intent === "diagnostic" || r.intent === "parts" ? r.intent : "expert",
    lab_symptoms: labText(r.symptoms, 600) ?? "",
    lab_content_version: LAB_CONTENT_VERSION,
    lab_vehicle_make: labText(r.vehicleMake, 40),
    lab_vehicle_model: labText(r.vehicleModel, 40),
    lab_vehicle_year: labYear(r.vehicleYear),
    lab_vin: labVin(r.vin),
    lab_requested_service: labText(r.requestedService, 80),
    lab_part_request: labText(r.partRequest, 300),
  }
}

function labText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
  return s || null
}

function labYear(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{4}$/.test(v.trim()) ? Number(v) : NaN
  return Number.isInteger(n) && n >= 1950 && n <= new Date().getFullYear() + 1 ? n : null
}

export const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/

function labVin(v: unknown): string | null {
  if (typeof v !== "string") return null
  const s = v.replace(/\s+/g, "").toUpperCase()
  return VIN_PATTERN.test(s) ? s : null
}
