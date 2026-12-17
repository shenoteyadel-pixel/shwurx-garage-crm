import type { L, LabCategoryId, LabDifficulty, LabModule, LabModuleId, ReadoutDef } from "./types"
import { ENGINE_COMPONENTS, ENGINE_FAULTS } from "./content/engine"
import { TURBO_COMPONENTS, TURBO_FAULTS } from "./content/turbo"
import { COOLING_COMPONENTS, COOLING_FAULTS } from "./content/cooling"
import { SUPERCHARGER_COMPONENTS, SUPERCHARGER_FAULTS } from "./content/supercharger"
import { LUBRICATION_COMPONENTS, LUBRICATION_FAULTS } from "./content/lubrication"
import { FUEL_COMPONENTS, FUEL_FAULTS } from "./content/fuel-ignition"
import { TRANSMISSION_COMPONENTS, TRANSMISSION_FAULTS } from "./content/transmission"
import { DIFF_COMPONENTS, DIFF_FAULTS } from "./content/differential"
import { BRAKE_COMPONENTS, BRAKE_FAULTS } from "./content/brakes"
import { SUSPENSION_COMPONENTS, SUSPENSION_FAULTS } from "./content/suspension"
import { EV_COMPONENTS, EV_FAULTS } from "./content/hybrid-ev"

export const LAB_BASE_PATH = "/automotive-lab"
export const LAB_LEAD_SOURCE = "SWURX Automotive Lab"
export const LAB_PARTS_SOURCE = "SWURX Automotive Lab Parts"
/** Bump when module, component or fault IDs/content change, so CRM links can tell which content they reference. */
export const LAB_CONTENT_VERSION = 2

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

const t = (en: string, ar: string): L => ({ en, ar })

const live = (
  id: LabModuleId,
  category: LabCategoryId,
  difficulty: LabDifficulty,
  title: L,
  summary: L,
  description: L,
  sim: NonNullable<LabModule["sim"]>,
  readouts: ReadoutDef[],
  components: LabModule["components"],
  faults: LabModule["faults"],
): LabModule => ({
  id,
  category,
  difficulty,
  status: "live",
  title,
  summary,
  seo: {
    title: { en: `How ${title.en} Works | Interactive 3D`, ar: `كيف يعمل ${title.ar} | تفاعلي ثلاثي الأبعاد` },
    description,
  },
  sim,
  readouts,
  components,
  faults,
})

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
  live(
    "supercharger", "forced-induction", "intermediate",
    t("Supercharger", "السوبرتشارجر"),
    t("Belt-driven boost: roots, twin-screw and centrifugal designs compared.", "ضغط مدار بالسير: مقارنة بين تصاميم روتس والبرغي المزدوج والطرد المركزي."),
    t("Compare roots, twin-screw and centrifugal superchargers in 3D. See the belt drive, bypass valve and intercooler, and simulate belt slip and boost loss.", "قارن بين سوبرتشارجر روتس والبرغي المزدوج والطرد المركزي بشكل ثلاثي الأبعاد. شاهد السير وصمام التجاوز والمبرد البيني وحاكِ انزلاق السير وفقدان الضغط."),
    {
      rpm: { min: 800, max: 6500, default: 3000 },
      speed: { default: 0.5 },
      scenarios: [
        { id: "roots", label: t("Roots type", "نوع روتس") },
        { id: "twin-screw", label: t("Twin-screw", "البرغي المزدوج") },
        { id: "centrifugal", label: t("Centrifugal", "الطرد المركزي") },
      ],
    },
    [
      { key: "boost", label: t("Boost (illustrative)", "الضغط (توضيحي)"), unit: "bar", digits: 2, warn: "slipping" },
      { key: "rotorK", label: t("Supercharger speed", "سرعة السوبرتشارجر"), unit: "k rpm", digits: 1 },
      { key: "bypass", label: t("Bypass valve", "صمام التجاوز"), kind: "bool", on: t("Open", "مفتوح"), off: t("Closed", "مغلق") },
    ],
    SUPERCHARGER_COMPONENTS, SUPERCHARGER_FAULTS,
  ),
  live(
    "lubrication", "cooling-lubrication", "beginner",
    t("Lubrication System", "نظام التزييت"),
    t("Oil pump, filter and galleries keeping every bearing alive.", "طرمبة الزيت والفلتر والممرات التي تحمي كل محمل."),
    t("Follow engine oil from the sump through the pump, filter and galleries to the crankshaft bearings. Simulate low oil, a clogged filter and worn bearings.", "تتبّع زيت المحرك من الحوض عبر الطرمبة والفلتر والممرات إلى محامل عمود المرفق. حاكِ نقص الزيت وانسداد الفلتر وتآكل المحامل."),
    {
      rpm: { min: 700, max: 6500, default: 1500 },
      speed: { default: 0.6 },
      scenarios: [
        { id: "cold", label: t("Cold start", "تشغيل بارد") },
        { id: "normal", label: t("Normal temperature", "حرارة التشغيل الطبيعية") },
        { id: "hot", label: t("Hot day, hard driving", "يوم حار وقيادة قوية") },
      ],
    },
    [
      { key: "pressure", label: t("Oil pressure", "ضغط الزيت"), unit: "bar", digits: 1, warn: "lowPressure" },
      { key: "oilTemp", label: t("Oil temperature", "حرارة الزيت"), unit: "°C", warn: "hot" },
      { key: "level", label: t("Oil level", "مستوى الزيت"), unit: "%", warn: "lowLevel" },
      { key: "filterBypass", label: t("Filter bypass", "تجاوز الفلتر"), kind: "bool", warn: "filterBypass", on: t("Open", "مفتوح"), off: t("Closed", "مغلق") },
      { key: "relief", label: t("Relief valve", "صمام تنظيم الضغط"), kind: "bool", on: t("Open", "مفتوح"), off: t("Closed", "مغلق") },
    ],
    LUBRICATION_COMPONENTS, LUBRICATION_FAULTS,
  ),
  live(
    "fuel-ignition", "fuel-ignition", "intermediate",
    t("Fuel & Ignition", "الوقود والإشعال"),
    t("From fuel pump to spark: direct injection, coils and timing advance.", "من طرمبة الوقود إلى الشرارة: الحقن المباشر والكويلات وتقديم التوقيت."),
    t("Interactive 3D direct-injection fuel and ignition system. Watch injectors spray and plugs fire in order 1-3-4-2, and simulate misfires and a weak fuel pump.", "نظام وقود وإشعال بالحقن المباشر تفاعلي ثلاثي الأبعاد. شاهد البخاخات ترش والبواجي تشعل بالترتيب 1-3-4-2 وحاكِ التقطيع وضعف طرمبة البنزين."),
    { rpm: { min: 800, max: 7000, default: 900 }, speed: { default: 0.1 } },
    [
      { key: "rail", label: t("Fuel rail pressure", "ضغط سكة الوقود"), unit: "bar", warn: "lowRail" },
      { key: "advance", label: t("Ignition advance", "تقديم الإشعال"), unit: "°" },
      { key: "misfire", label: t("Misfiring cylinder", "الأسطوانة المتقطعة"), kind: "text", prefix: "#", warn: "misfiring" },
    ],
    FUEL_COMPONENTS, FUEL_FAULTS,
  ),
  live(
    "transmission", "transmission", "advanced",
    t("Automatic Transmission", "ناقل الحركة الأوتوماتيكي"),
    t("Planetary gearsets, clutches and torque converters in motion.", "التروس الكوكبية والقوابض ومحول العزم أثناء الحركة."),
    t("See how an automatic gearbox works in 3D: torque converter, planetary gears, clutch packs and valve body. Change road speed and simulate slipping and shudder.", "شاهد كيف يعمل ناقل الحركة الأوتوماتيكي بشكل ثلاثي الأبعاد: محول العزم والتروس الكوكبية والقوابض وجسم الصمامات. غيّر السرعة وحاكِ الانزلاق والرجفة."),
    {
      rpm: { min: 0, max: 180, default: 40, step: 5 },
      drive: { label: t("Road speed", "سرعة السيارة"), unit: "km/h" },
      speed: { default: 0.5 },
    },
    [
      { key: "gear", label: t("Gear", "السرعة"), kind: "text" },
      { key: "engine", label: t("Engine speed", "سرعة المحرك"), unit: "rpm" },
      { key: "slip", label: t("Slip", "الانزلاق"), unit: "%", warn: "slipping" },
      { key: "temp", label: t("Fluid temperature", "حرارة الزيت"), unit: "°C", warn: "hot" },
    ],
    TRANSMISSION_COMPONENTS, TRANSMISSION_FAULTS,
  ),
  live(
    "differential-awd", "driveline", "advanced",
    t("Differential & AWD", "الدفرنس والدفع الرباعي"),
    t("How wheels turn at different speeds and torque is shared.", "كيف تدور العجلات بسرعات مختلفة ويُوزّع العزم."),
    t("Interactive 3D differential and AWD coupling. Drive straight, corner or lose grip and watch spider gears and torque split react. Simulate diff and coupling faults.", "دفرنس ووصلة دفع رباعي تفاعليان ثلاثيا الأبعاد. قُد بشكل مستقيم أو في منعطف أو مع فقدان التماسك وشاهد التروس وتوزيع العزم. حاكِ أعطال الدفرنس والوصلة."),
    {
      rpm: { min: 0, max: 160, default: 40, step: 5 },
      drive: { label: t("Road speed", "سرعة السيارة"), unit: "km/h" },
      speed: { default: 0.5 },
      scenarios: [
        { id: "straight", label: t("Straight road", "طريق مستقيم") },
        { id: "corner", label: t("Cornering", "منعطف") },
        { id: "slip", label: t("One wheel on sand", "عجلة على الرمل") },
      ],
    },
    [
      { key: "left", label: t("Left wheel", "العجلة اليسرى"), unit: "rpm" },
      { key: "right", label: t("Right wheel", "العجلة اليمنى"), unit: "rpm" },
      { key: "rear", label: t("Torque to rear axle", "العزم للمحور الخلفي"), unit: "%", warn: "noAwd" },
      { key: "temp", label: t("Diff oil temperature", "حرارة زيت الدفرنس"), unit: "°C", warn: "hot" },
    ],
    DIFF_COMPONENTS, DIFF_FAULTS,
  ),
  live(
    "brakes-abs", "brakes", "beginner",
    t("Brakes & ABS", "الفرامل ونظام ABS"),
    t("Hydraulics, calipers and the ABS modulator preventing lock-up.", "الهيدروليك والكاليبرات ووحدة ABS التي تمنع انغلاق العجلات."),
    t("Interactive 3D braking system from pedal to disc. Watch hydraulic pressure, pad clamping and ABS pulsing in an emergency stop, and simulate worn pads and ABS faults.", "نظام فرامل تفاعلي ثلاثي الأبعاد من الدواسة إلى الديسك. شاهد الضغط الهيدروليكي وضغط الفحمات ونبض ABS في التوقف الطارئ وحاكِ تآكل الفحمات وأعطال ABS."),
    {
      rpm: { min: 0, max: 100, default: 50, step: 5 },
      drive: { label: t("Pedal force", "قوة الضغط على الدواسة"), unit: "%" },
      speed: { default: 0.5 },
      scenarios: [
        { id: "dry", label: t("Dry road", "طريق جاف") },
        { id: "wet", label: t("Wet road", "طريق مبلل") },
        { id: "emergency", label: t("Emergency stop", "توقف طارئ") },
      ],
    },
    [
      { key: "speed", label: t("Vehicle speed", "سرعة السيارة"), unit: "km/h" },
      { key: "pressure", label: t("Brake pressure", "ضغط الفرامل"), unit: "bar" },
      { key: "slip", label: t("Wheel slip", "انزلاق العجلة"), unit: "%", warn: "locked" },
      { key: "abs", label: t("ABS", "ABS"), kind: "bool", warn: "absFault", on: t("Active", "يعمل"), off: t("Standby", "استعداد") },
    ],
    BRAKE_COMPONENTS, BRAKE_FAULTS,
  ),
  live(
    "suspension-steering", "chassis", "intermediate",
    t("Suspension & Steering", "التعليق والتوجيه"),
    t("Springs, dampers, geometry and electric power steering.", "النوابض والمساعدات والزوايا والتوجيه الكهربائي."),
    t("Interactive 3D front corner: spring, shock absorber, control arm, steering rack and tie rod. Drive over bumps and simulate a worn shock, broken spring and loose tie rod.", "زاوية أمامية تفاعلية ثلاثية الأبعاد: السوستة والمساعد والمقص والرك وذراع التوجيه. قُد فوق المطبات وحاكِ تآكل المساعد وكسر السوستة وارتخاء ذراع التوجيه."),
    {
      rpm: { min: 10, max: 140, default: 50, step: 5 },
      drive: { label: t("Road speed", "سرعة السيارة"), unit: "km/h" },
      speed: { default: 0.6 },
      scenarios: [
        { id: "bumpy", label: t("Speed bumps", "مطبات") },
        { id: "smooth", label: t("Smooth highway", "طريق سريع ممهد") },
        { id: "corner", label: t("Winding road", "طريق متعرج") },
      ],
    },
    [
      { key: "travel", label: t("Wheel travel", "حركة العجلة"), unit: "mm" },
      { key: "motion", label: t("Body bounce", "ارتداد الجسم"), unit: "mm", warn: "bouncy" },
      { key: "steer", label: t("Steering angle", "زاوية التوجيه"), unit: "°" },
      { key: "height", label: t("Ride height change", "تغير ارتفاع السيارة"), unit: "mm", warn: "low" },
    ],
    SUSPENSION_COMPONENTS, SUSPENSION_FAULTS,
  ),
  live(
    "hybrid-ev", "electrified", "advanced",
    t("Hybrid & Electric Drive", "الدفع الهجين والكهربائي"),
    t("Battery, inverter and motor power flow, with regenerative braking.", "تدفق الطاقة بين البطارية والعاكس والمحرك مع الكبح المتجدد."),
    t("Interactive 3D electric drive unit: high-voltage battery, inverter, motor and reduction gear. See power flow when accelerating, regenerating and charging.", "وحدة دفع كهربائي تفاعلية ثلاثية الأبعاد: بطارية الجهد العالي والعاكس والمحرك وعلبة التخفيض. شاهد تدفق الطاقة عند التسارع والكبح المتجدد والشحن."),
    {
      rpm: { min: 0, max: 100, default: 50, step: 5 },
      drive: { label: t("Pedal input", "ضغط الدواسة"), unit: "%" },
      speed: { default: 0.5 },
      scenarios: [
        { id: "accelerate", label: t("Accelerating", "تسارع") },
        { id: "cruise", label: t("Cruising", "سير ثابت") },
        { id: "regen", label: t("Regenerative braking", "الكبح المتجدد") },
        { id: "charging", label: t("Plugged in, charging", "موصول بالشاحن") },
      ],
    },
    [
      { key: "power", label: t("Battery power", "قدرة البطارية"), unit: "kW", warn: "limited" },
      { key: "soc", label: t("State of charge", "نسبة الشحن"), unit: "%" },
      { key: "temp", label: t("Battery temperature", "حرارة البطارية"), unit: "°C", warn: "hot" },
      { key: "motorK", label: t("Motor speed", "سرعة المحرك"), unit: "k rpm", digits: 1 },
    ],
    EV_COMPONENTS, EV_FAULTS,
  ),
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
