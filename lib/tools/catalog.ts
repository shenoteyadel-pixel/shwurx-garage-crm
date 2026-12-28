type L = { en: string; ar: string }

/**
 * live: built and usable on /tools/<slug>.
 * existing: already lives elsewhere on the site; the card links there.
 * planned: needs licensed technical data we don't have yet, so we show it as
 * coming soon instead of inventing specifications.
 */
export type ToolStatus = "live" | "existing" | "planned"

export type ToolEntry = {
  slug: string
  status: ToolStatus
  href?: string
  title: L
  summary: L
}

export const TOOLS: ToolEntry[] = [
  {
    slug: "vin-decoder",
    status: "live",
    title: { en: "VIN decoder", ar: "فك رقم الشاصي (VIN)" },
    summary: { en: "Read the maker and model year encoded in a 17-character VIN.", ar: "اعرف الشركة المصنعة وسنة الموديل من رقم الشاصي المكون من 17 خانة." },
  },
  {
    slug: "unit-converter",
    status: "live",
    title: { en: "Automotive unit converter", ar: "محول الوحدات" },
    summary: { en: "Torque, pressure, power, volume, temperature, speed and fuel economy.", ar: "العزم والضغط والقدرة والحجم والحرارة والسرعة واستهلاك الوقود." },
  },
  {
    slug: "tyre-size",
    status: "live",
    title: { en: "Tyre size reader", ar: "قراءة مقاس الإطار" },
    summary: { en: "Explain the code on your tyre sidewall, such as 225/45 R17 94W.", ar: "شرح الرمز المكتوب على جانب الإطار مثل 225/45 R17 94W." },
  },
  {
    slug: "cost-estimator",
    status: "existing",
    href: "/estimate",
    title: { en: "Service and repair cost estimator", ar: "حاسبة تكلفة الصيانة والإصلاح" },
    summary: { en: "Approved price ranges for our services. Final price is confirmed after inspection.", ar: "نطاقات أسعار معتمدة لخدماتنا. السعر النهائي يُؤكد بعد الفحص." },
  },
  {
    slug: "oem-lookup",
    status: "existing",
    href: "/spare-parts",
    title: { en: "OEM part number lookup", ar: "البحث برقم القطعة الأصلي" },
    summary: { en: "Send a part number or VIN and our team checks fitment for you.", ar: "أرسل رقم القطعة أو رقم الشاصي وسيتحقق فريقنا من التوافق." },
  },
  {
    slug: "ai-advisor",
    status: "existing",
    title: { en: "AI service advisor", ar: "المستشار الذكي" },
    summary: { en: "Ask a question with the AI advisor button on any page. Answers are suggestions, not a diagnosis.", ar: "اسأل عبر زر المستشار الذكي في أي صفحة. الإجابات اقتراحات وليست تشخيصاً." },
  },
  {
    slug: "fault-codes",
    status: "planned",
    title: { en: "OBD-II fault code library", ar: "مكتبة أكواد الأعطال OBD-II" },
    summary: { en: "Coming once we have a licensed code database.", ar: "قريباً بعد توفر قاعدة بيانات مرخصة." },
  },
  {
    slug: "warning-lights",
    status: "planned",
    title: { en: "Dashboard warning lights", ar: "لمبات التحذير في العداد" },
    summary: { en: "Coming once we have reviewed, licensed symbol information.", ar: "قريباً بعد مراجعة معلومات الرموز المرخصة." },
  },
  {
    slug: "maintenance-schedule",
    status: "planned",
    title: { en: "Maintenance schedule", ar: "جدول الصيانة" },
    summary: { en: "Coming once we have manufacturer schedules. Until then, follow your owner's manual.", ar: "قريباً بعد توفر جداول المصنعين. حتى ذلك الحين اتبع دليل المالك." },
  },
  {
    slug: "genuine-vs-aftermarket",
    status: "planned",
    title: { en: "Genuine vs aftermarket parts", ar: "القطع الأصلية مقابل التجارية" },
    summary: { en: "A reviewed guide written by our technicians. Coming soon.", ar: "دليل يراجعه فنيونا. قريباً." },
  },
  {
    slug: "battery-guide",
    status: "planned",
    title: { en: "Battery specification guide", ar: "دليل مواصفات البطارية" },
    summary: { en: "Coming soon. Ask us for the right battery for your car.", ar: "قريباً. اسألنا عن البطارية المناسبة لسيارتك." },
  },
]

export function liveTool(slug: string): ToolEntry | undefined {
  return TOOLS.find((t) => t.slug === slug && t.status === "live")
}
