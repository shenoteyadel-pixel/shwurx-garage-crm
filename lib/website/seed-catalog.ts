import type { CatalogContent, ModulePage, Service, ServiceKind, ServicePackage, TextItem, WebsiteDocument } from "./types"
import { t } from "./seed-brands"

export const ADVANCED_SERVICES_SEED = "advanced-services-v1"

const inc = (id: string, enT: string, arT: string): TextItem => ({ id, title: t(enT, arT), body: t("", "") })
const noSeo = (title: [string, string], desc: [string, string]) => ({
  title: t(title[0], title[1]),
  description: t(desc[0], desc[1]),
  ogImageId: null,
  noindex: false,
})

function pkg(slug: string, name: [string, string], summary: [string, string], items: [string, string][], duration: [string, string]): ServicePackage {
  return {
    id: `package-${slug}`,
    slug,
    name: t(...name),
    summary: t(...summary),
    includes: items.map((x, i) => inc(`package-${slug}-i${i + 1}`, x[0], x[1])),
    duration: t(...duration),
    imageId: null,
    // Hidden until the owner reviews the contents and enters approved prices.
    visible: false,
  }
}

export function seedPackages(): ServicePackage[] {
  return [
    pkg("basic-service", ["Basic Service", "الصيانة الأساسية"], [
      "Routine oil and filter service with a safety check.",
      "صيانة دورية للزيت والفلتر مع فحص السلامة.",
    ], [
      ["Engine oil and oil filter", "زيت المحرك وفلتر الزيت"],
      ["Fluid level top-up", "تعبئة مستويات السوائل"],
      ["Tyre pressure and visual brake check", "ضغط الإطارات وفحص بصري للمكابح"],
      ["Service indicator reset", "إعادة ضبط مؤشر الصيانة"],
    ], ["Usually same day", "عادة في نفس اليوم"]),
    pkg("major-service", ["Major Service", "الصيانة الشاملة"], [
      "Full scheduled service with filters, fluids and a detailed inspection.",
      "صيانة مجدولة كاملة مع الفلاتر والسوائل وفحص مفصل.",
    ], [
      ["Everything in Basic Service", "كل ما في الصيانة الأساسية"],
      ["Air and cabin filters", "فلتر الهواء وفلتر المقصورة"],
      ["Brake fluid condition check", "فحص حالة زيت المكابح"],
      ["Suspension, steering and underbody inspection", "فحص التعليق والتوجيه وأسفل السيارة"],
      ["Diagnostic scan for stored faults", "فحص تشخيصي للأعطال المخزنة"],
    ], ["Usually same day", "عادة في نفس اليوم"]),
    pkg("premium-service", ["Premium Service", "الصيانة المميزة"], [
      "Our most complete service for premium and luxury vehicles.",
      "أشمل صيانة لدينا للسيارات الفاخرة.",
    ], [
      ["Everything in Major Service", "كل ما في الصيانة الشاملة"],
      ["Spark plugs where due", "شمعات الاحتراق عند استحقاقها"],
      ["AC performance check", "فحص أداء التكييف"],
      ["Battery and charging test", "اختبار البطارية والشحن"],
      ["Written health report with photos", "تقرير مكتوب عن حالة السيارة مع صور"],
    ], ["1–2 working days", "1–2 يوم عمل"]),
    pkg("pre-purchase-inspection", ["Pre-Purchase Inspection", "فحص ما قبل الشراء"], [
      "An independent check before you buy a used car.",
      "فحص مستقل قبل شراء سيارة مستعملة.",
    ], [
      ["Diagnostic scan of all systems", "فحص تشخيصي لكل الأنظمة"],
      ["Body, paint and accident-repair check", "فحص الهيكل والطلاء وآثار الحوادث"],
      ["Engine, gearbox and suspension check", "فحص المحرك وناقل الحركة والتعليق"],
      ["Road test", "تجربة قيادة"],
      ["Written report with photos", "تقرير مكتوب مع صور"],
    ], ["About 2–3 hours", "حوالي 2–3 ساعات"]),
  ]
}

const page = (title: [string, string], intro: [string, string], seoDesc: [string, string]): ModulePage => ({
  visible: false,
  title: t(...title),
  intro: t(...intro),
  seo: noSeo([`${title[0]} | SHWURX Auto, Dubai`, `${title[1]} | شوركس، دبي`], seoDesc),
})

export function seedCatalog(): CatalogContent {
  return {
    packages: seedPackages(),
    priceRules: [],
    projects: [],
    estimatorPage: {
      ...page(["Repair Cost Estimator", "حاسبة تكلفة الإصلاح"], [
        "Choose your car and the service. If we have an approved price for it, you see it straight away. If not, we prepare a quotation for you.",
        "اختر سيارتك والخدمة. إن كان لدينا سعر معتمد لها فستراه فوراً، وإلا نجهّز لك عرض سعر.",
      ], [
        "Get an estimated repair or service price for your car at SHWURX in Al Quoz, Dubai, or request a quotation.",
        "احصل على سعر تقديري لإصلاح أو صيانة سيارتك لدى شوركس في القوز، دبي، أو اطلب عرض سعر.",
      ]),
      disclaimer: t(
        "Prices are estimates in AED including VAT. The final price is confirmed in writing after inspection. Nothing is done without your approval.",
        "الأسعار تقديرية بالدرهم وتشمل ضريبة القيمة المضافة. يتم تأكيد السعر النهائي كتابياً بعد الفحص، ولا يُنفذ أي عمل دون موافقتك.",
      ),
    },
    packagesPage: page(["Service Packages", "باقات الصيانة"], [
      "Clear packages for routine care and pre-purchase checks. Prices depend on your car.",
      "باقات واضحة للصيانة الدورية وفحص ما قبل الشراء. تختلف الأسعار حسب سيارتك.",
    ], [
      "Basic, major and premium service packages and pre-purchase inspections at SHWURX, Al Quoz, Dubai.",
      "باقات الصيانة الأساسية والشاملة والمميزة وفحص ما قبل الشراء لدى شوركس، القوز، دبي.",
    ]),
    projectsPage: page(["Our Projects", "أعمالنا"], [
      "Real repairs from our workshop, with before and after photos.",
      "إصلاحات حقيقية من ورشتنا مع صور قبل وبعد.",
    ], [
      "Before and after photos of real repairs at SHWURX Auto Service Center in Al Quoz, Dubai.",
      "صور قبل وبعد لإصلاحات حقيقية في مركز شوركس لخدمة السيارات بالقوز، دبي.",
    ]),
    partsPage: {
      ...page(["Spare Parts Request", "طلب قطع غيار"], [
        "Tell us the part you need. Our parts team checks availability and sends you a price.",
        "أخبرنا بالقطعة التي تحتاجها، وسيتحقق فريق القطع من توفرها ويرسل لك السعر.",
      ], [
        "Request genuine, OE, aftermarket or used spare parts by VIN or part number from SHWURX in Dubai.",
        "اطلب قطع غيار أصلية أو مطابقة أو تجارية أو مستعملة برقم الشاسيه أو رقم القطعة من شوركس في دبي.",
      ]),
      privacyNote: t(
        "We use your details only to answer this request. Photos are stored privately and seen only by our parts team.",
        "نستخدم بياناتك فقط للرد على هذا الطلب. تُحفظ الصور بشكل خاص ولا يراها إلا فريق القطع.",
      ),
    },
  }
}

type Adv = { slug: string; kind: ServiceKind; name: [string, string]; summary: [string, string]; items: [string, string][] }

const ADVANCED: Adv[] = [
  { slug: "engine-rebuild", kind: "engine", name: ["Engine repair & rebuild", "إصلاح وإعادة بناء المحرك"], summary: ["Diagnosis, overhaul and rebuild of premium engines.", "تشخيص وتجديد وإعادة بناء محركات السيارات الفاخرة."], items: [["Compression and leak-down tests", "اختبارات الضغط والتسريب"], ["Timing chain and gasket work", "سلسلة التوقيت والحشوات"], ["Full engine rebuild", "إعادة بناء كاملة للمحرك"]] },
  { slug: "transmission-repair", kind: "transmission", name: ["Gearbox & transmission repair", "إصلاح ناقل الحركة"], summary: ["Automatic, DCT and manual gearbox repair and servicing.", "إصلاح وصيانة نواقل الحركة الأوتوماتيكية والمزدوجة واليدوية."], items: [["Shift fault diagnosis", "تشخيص أعطال التبديل"], ["Fluid and filter service", "تغيير الزيت والفلتر"], ["Overhaul or replacement", "تجديد أو استبدال"]] },
  { slug: "electrical-repair", kind: "electrical", name: ["Electrical repair", "الإصلاحات الكهربائية"], summary: ["Wiring, charging, lighting and module faults.", "أعطال الأسلاك والشحن والإضاءة والوحدات."], items: [["Wiring fault tracing", "تتبع أعطال الأسلاك"], ["Charging and starting systems", "أنظمة الشحن والتشغيل"], ["Lighting and comfort electrics", "الإضاءة وكهرباء الراحة"]] },
  { slug: "ecu-programming", kind: "programming_online", name: ["ECU programming & coding", "برمجة وترميز وحدات التحكم"], summary: ["Software updates, coding and module setup, subject to vehicle support.", "تحديثات البرمجيات والترميز وإعداد الوحدات بحسب دعم السيارة."], items: [["Software updates", "تحديثات البرمجيات"], ["New module coding", "ترميز الوحدات الجديدة"], ["Adaptations and resets", "التكيّفات وإعادة الضبط"]] },
  { slug: "chassis-repair", kind: "chassis", name: ["Chassis repair", "إصلاح الشاسيه"], summary: ["Measuring and repairing chassis damage.", "قياس وإصلاح أضرار الشاسيه."], items: [["Chassis measurement", "قياس الشاسيه"], ["Straightening", "التقويم"], ["Mounting point repair", "إصلاح نقاط التثبيت"]] },
  { slug: "collision-repair", kind: "collision", name: ["Collision repair", "إصلاح الحوادث"], summary: ["Accident damage repair from assessment to handover.", "إصلاح أضرار الحوادث من التقييم حتى التسليم."], items: [["Damage assessment and quotation", "تقييم الضرر وعرض السعر"], ["Panel repair and replacement", "إصلاح واستبدال الألواح"], ["Safety-system checks after repair", "فحص أنظمة السلامة بعد الإصلاح"]] },
  { slug: "bodywork-and-painting", kind: "painting", name: ["Bodywork & painting", "السمكرة والطلاء"], summary: ["Dent repair, panel work and colour-matched paint.", "إصلاح الصدمات وأعمال الألواح وطلاء بلون مطابق."], items: [["Dent and scratch repair", "إصلاح الصدمات والخدوش"], ["Panel and bumper repair", "إصلاح الألواح والصدامات"], ["Colour-matched painting", "طلاء بلون مطابق"]] },
  { slug: "performance-upgrades", kind: "performance", name: ["Performance upgrades", "تحسينات الأداء"], summary: ["Upgrades that suit your vehicle, done and checked properly.", "تحسينات تناسب سيارتك، تُنفذ وتُفحص بشكل صحيح."], items: [["Exhaust and intake", "العادم والسحب"], ["Brake upgrades", "ترقية المكابح"], ["Software, where supported", "البرمجيات عند الدعم"]] },
  { slug: "suspension-repair", kind: "suspension", name: ["Suspension repair", "إصلاح نظام التعليق"], summary: ["Air and conventional suspension, dampers and alignment.", "التعليق الهوائي والتقليدي والممتصات والضبط."], items: [["Air suspension faults", "أعطال التعليق الهوائي"], ["Dampers, bushes and arms", "الممتصات والجلب والأذرع"], ["Wheel alignment", "ضبط الزوايا"]] },
  { slug: "ac-repair", kind: "aircon", name: ["AC repair", "إصلاح التكييف"], summary: ["AC diagnosis, leak finding and component repair.", "تشخيص التكييف وكشف التسريب وإصلاح المكونات."], items: [["Pressure and leak testing", "اختبار الضغط والتسريب"], ["Compressor and condenser", "الضاغط والمكثف"], ["Gas recharge", "إعادة تعبئة الغاز"]] },
  { slug: "pre-purchase-inspection", kind: "inspection", name: ["Pre-purchase inspection", "فحص ما قبل الشراء"], summary: ["An independent check before you buy a used car.", "فحص مستقل قبل شراء سيارة مستعملة."], items: [["Diagnostic scan", "فحص تشخيصي"], ["Body and paint check", "فحص الهيكل والطلاء"], ["Road test and written report", "تجربة قيادة وتقرير مكتوب"]] },
  { slug: "luxury-car-maintenance", kind: "luxury", name: ["Luxury car maintenance", "صيانة السيارات الفاخرة"], summary: ["Scheduled care for premium and luxury brands.", "صيانة مجدولة للعلامات الفاخرة."], items: [["Manufacturer-schedule servicing", "الصيانة حسب جدول المصنع"], ["Premium fluids and parts options", "خيارات سوائل وقطع مميزة"], ["Digital service record", "سجل صيانة رقمي"]] },
]

export const ADVANCED_SERVICE_SLUGS = new Set(ADVANCED.map((a) => a.slug))

/** Draft pages for owner review. They stay hidden until the owner switches each one on and publishes. */
export function advancedServices(): Service[] {
  return ADVANCED.map((a) => ({
    id: `service-${a.slug}`,
    slug: a.slug,
    kind: a.kind,
    name: t(...a.name),
    summary: t(...a.summary),
    intro: t(
      `${a.summary[0]} We inspect the car first and give you a written quotation before any work starts.`,
      `${a.summary[1]} نفحص السيارة أولاً ونقدم لك عرض سعر مكتوباً قبل بدء أي عمل.`,
    ),
    subservices: a.items.map((x, i) => ({ id: `service-${a.slug}-i${i + 1}`, title: t(x[0], x[1]), body: t("", "") })),
    steps: [
      { id: `service-${a.slug}-s1`, title: t("Inspection", "الفحص"), body: t("We confirm the problem with you and inspect the vehicle.", "نتأكد من المشكلة معك ونفحص السيارة.") },
      { id: `service-${a.slug}-s2`, title: t("Quotation", "عرض السعر"), body: t("You get a written quotation for each item.", "تحصل على عرض سعر مكتوب لكل بند.") },
      { id: `service-${a.slug}-s3`, title: t("Repair and handover", "الإصلاح والتسليم"), body: t("We do only what you approve and explain the work at handover.", "ننفذ فقط ما توافق عليه ونشرح العمل عند التسليم.") },
    ],
    faqs: [],
    preparation: t("Tell us the model, year and what you notice.", "أخبرنا بالموديل والسنة وما تلاحظه."),
    scopeNote: t("Scope and price are confirmed after inspection.", "يتم تأكيد النطاق والسعر بعد الفحص."),
    galleryIds: [],
    seo: noSeo([`${a.name[0]} in Al Quoz, Dubai`, `${a.name[1]} في القوز، دبي`], [`${a.summary[0]} SHWURX Auto Service Center, Al Quoz, Dubai.`, `${a.summary[1]} مركز شوركس لخدمة السيارات، القوز، دبي.`]),
    visible: false,
  }))
}

/** Once-only: adds the hidden advanced-service drafts to stored documents without touching existing pages. */
export function applyAdvancedServicesSeed(doc: WebsiteDocument) {
  if (doc.appliedSeeds.includes(ADVANCED_SERVICES_SEED)) return
  const slugs = new Set(doc.services.map((s) => s.slug))
  for (const s of advancedServices()) if (!slugs.has(s.slug)) doc.services.push(s)
  doc.appliedSeeds.push(ADVANCED_SERVICES_SEED)
}
