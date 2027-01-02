import type { Faq, L10n, SeoFields, TextItem } from "../types"
import type { ModelGuide } from "./types"

const t = (en: string, ar: string): L10n => ({ en, ar })
const sys = (id: string, enT: string, arT: string, enB: string, arB: string): TextItem => ({ id, title: t(enT, arT), body: t(enB, arB) })
const faq = (id: string, qEn: string, qAr: string, aEn: string, aAr: string): Faq => ({ id, q: t(qEn, qAr), a: t(aEn, aAr) })
const seo = (nameEn: string, nameAr: string, focusEn: string, focusAr: string): SeoFields => ({
  title: t(`${nameEn} Service & Repair in Dubai`, `صيانة وإصلاح ${nameAr} في دبي`),
  description: t(
    `Independent ${nameEn} diagnostics, servicing and repair at SHWURX, Al Quoz. ${focusEn}`,
    `تشخيص وصيانة وإصلاح ${nameAr} لدى شوركس في القوز. ${focusAr}`,
  ),
  ogImageId: null,
  noindex: false,
})

/**
 * Technical notes are limited to well-documented facts about each model's
 * layout and the checks SHWURX performs. No prices and no failure-rate claims.
 */
export const MODELS: ModelGuide[] = [
  {
    brandSlug: "porsche",
    slug: "cayenne",
    name: t("Porsche Cayenne", "بورش كايين"),
    years: "2016+",
    summary: t(
      "The Cayenne covers the later second generation (958) and the third generation (9YA/9YB, from 2018), including E-Hybrid versions. It uses an 8-speed Tiptronic S automatic, not PDK, and many cars have air suspension and electronic anti-roll control.",
      "يشمل كايين الجيل الثاني المتأخر (958) والجيل الثالث (9YA/9YB من 2018) بما فيه نسخ E-Hybrid. يستخدم علبة تروس أوتوماتيكية Tiptronic S بثماني سرعات وليس PDK، وكثير من السيارات مزودة بتعليق هوائي ونظام إلكتروني لمنع الميلان.",
    ),
    systems: [
      sys("s1", "Cooling on V8 models", "التبريد في محركات V8", "On earlier V8 cars, coolant pipes in the engine valley are a known leak point. We pressure-test the system when coolant drops without a visible leak.", "في سيارات V8 الأقدم، أنابيب التبريد بين ضفتي المحرك نقطة تسرب معروفة. نختبر ضغط النظام عند انخفاض السائل دون تسرب ظاهر."),
      sys("s2", "Air suspension (PASM)", "التعليق الهوائي (PASM)", "Air springs and the compressor work hard in Dubai heat. We check each corner's height and leak-test before replacing parts.", "النوابض الهوائية والضاغط يعملان بجهد في حرارة دبي. نفحص ارتفاع كل زاوية ونختبر التسرب قبل استبدال القطع."),
      sys("s3", "E-Hybrid high-voltage system", "نظام الجهد العالي في E-Hybrid", "High-voltage work needs isolation procedures and trained technicians. We read hybrid system data before any repair.", "العمل على الجهد العالي يتطلب إجراءات عزل وفنيين مدربين. نقرأ بيانات النظام الهجين قبل أي إصلاح."),
    ],
    checks: [
      t("Full scan of all control units with brand-level software", "فحص شامل لكل وحدات التحكم ببرامج خاصة بالعلامة"),
      t("Cooling system pressure test", "اختبار ضغط نظام التبريد"),
      t("Air suspension height and leak check", "فحص ارتفاع التعليق الهوائي والتسرب"),
      t("Brake wear, including sensors and discs", "فحص تآكل الفرامل بما فيها الحساسات والأقراص"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["air-suspension-fault", "overheating-coolant-loss", "engine-warning-light"],
    faqs: [
      faq("f1", "Does the Cayenne have a PDK gearbox?", "هل كايين مزود بعلبة PDK؟", "No. The Cayenne uses an 8-speed Tiptronic S torque-converter automatic. PDK is used in the 911, 718, Macan and Panamera.", "لا. يستخدم كايين علبة أوتوماتيكية Tiptronic S بثماني سرعات. علبة PDK موجودة في 911 و718 وماكان وباناميرا."),
    ],
    seo: seo("Porsche Cayenne", "بورش كايين", "Cooling, air suspension and E-Hybrid checks.", "فحوصات التبريد والتعليق الهوائي ونظام E-Hybrid."),
    review: null,
  },
  {
    brandSlug: "range-rover",
    slug: "range-rover-sport",
    name: t("Range Rover Sport", "رينج روفر سبورت"),
    years: "2016+",
    summary: t(
      "The Range Rover Sport covers the second generation (L494, to 2022) and the third generation (L461, from 2022). Both use air suspension as standard on most versions and an 8-speed automatic, with petrol, diesel and plug-in hybrid engines.",
      "يشمل رينج روفر سبورت الجيل الثاني (L494 حتى 2022) والجيل الثالث (L461 من 2022). كلاهما مزود بتعليق هوائي قياسي في معظم النسخ وعلبة أوتوماتيكية بثماني سرعات، مع محركات بنزين وديزل وهجينة قابلة للشحن.",
    ),
    systems: [
      sys("s1", "Air suspension", "التعليق الهوائي", "Ride height, terrain modes and access height all rely on the air system. Slow leaks often show as one corner low in the morning.", "ارتفاع السيارة وأوضاع التضاريس وارتفاع الدخول تعتمد كلها على النظام الهوائي. التسرب البطيء يظهر غالباً بانخفاض زاوية في الصباح."),
      sys("s2", "Electrical and software", "الكهرباء والبرمجة", "Many warnings are solved by software updates and correct battery health. We check software levels before replacing modules.", "كثير من التحذيرات تُحل بتحديثات البرمجة وسلامة البطارية. نفحص إصدارات البرمجة قبل استبدال الوحدات."),
      sys("s3", "Cooling", "التبريد", "Coolant pipes and joints are checked for seepage, especially on cars used heavily in summer traffic.", "نفحص أنابيب ووصلات التبريد بحثاً عن الرشح، خاصة في السيارات المستخدمة كثيراً في زحام الصيف."),
    ],
    checks: [
      t("Air suspension leak test and height calibration", "اختبار تسرب التعليق الهوائي ومعايرة الارتفاع"),
      t("Software level check against current releases", "مقارنة إصدارات البرمجة بالإصدارات الحالية"),
      t("Battery and charging test with registration", "اختبار البطارية والشحن مع التسجيل"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["air-suspension-fault", "battery-drain", "overheating-coolant-loss"],
    faqs: [
      faq("f1", "Why does my Range Rover Sport sit low in the morning?", "لماذا تنخفض رينج روفر سبورت في الصباح؟", "Usually a slow air leak from a spring, pipe or valve block. We leak-test to find it rather than replacing the compressor first.", "عادة بسبب تسرب هواء بطيء من نابض أو أنبوب أو كتلة صمامات. نختبر التسرب لإيجاده بدل استبدال الضاغط أولاً."),
    ],
    seo: seo("Range Rover Sport", "رينج روفر سبورت", "Air suspension, software and electrical diagnosis.", "تشخيص التعليق الهوائي والبرمجة والكهرباء."),
    review: null,
  },
  {
    brandSlug: "mercedes-benz",
    slug: "g-class",
    name: t("Mercedes-Benz G-Class", "مرسيدس-بنز G-Class"),
    years: "2018+",
    summary: t(
      "The current G-Class (W463A, from 2018) includes the G 500 and the AMG G 63 with a 4.0-litre twin-turbo V8 and 9G-TRONIC automatic. It keeps three locking differentials and a low-range transfer case, so off-road systems need checking as well as the engine.",
      "يشمل الجيل الحالي من G-Class (W463A من 2018) نسخة G 500 وAMG G 63 بمحرك V8 سعة 4.0 لتر مزدوج التوربو وعلبة 9G-TRONIC الأوتوماتيكية. ويحتفظ بثلاثة أقفال تفاضلية وعلبة نقل بسرعات منخفضة، لذا تحتاج أنظمة الطرق الوعرة للفحص إلى جانب المحرك.",
    ),
    systems: [
      sys("s1", "Differential locks and transfer case", "أقفال التفاضل وعلبة النقل", "We check that each lock engages and releases, and inspect fluids after sand driving.", "نتأكد من تعشيق كل قفل وتحريره، ونفحص الزيوت بعد القيادة في الرمال."),
      sys("s2", "Brakes and tyres", "الفرامل والإطارات", "The G-Class is heavy, so brake and tyre wear is checked at every visit.", "G-Class ثقيلة الوزن، لذا نفحص تآكل الفرامل والإطارات في كل زيارة."),
      sys("s3", "AMG V8 cooling", "تبريد محرك AMG V8", "Intercoolers and radiators are checked for sand blockage and leaks.", "نفحص المبردات البينية والمشعات بحثاً عن انسداد بالرمل أو تسرب."),
    ],
    checks: [
      t("Differential lock function test", "اختبار عمل أقفال التفاضل"),
      t("Cooling pack inspection and cleaning advice", "فحص حزمة التبريد ونصائح التنظيف"),
      t("Brake and tyre wear measurement", "قياس تآكل الفرامل والإطارات"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "bodywork"],
    faultSlugs: ["overheating-coolant-loss", "brake-warning", "engine-warning-light"],
    faqs: [
      faq("f1", "Should I service my G-Class more often if I drive in the desert?", "هل أحتاج صيانة أكثر إذا قدت G-Class في الصحراء؟", "Sand and heat count as severe use. We check filters, fluids and cooling more often for cars used off-road.", "الرمل والحرارة يعدّان استخداماً شاقاً. نفحص الفلاتر والزيوت والتبريد بشكل أكثر تكراراً للسيارات المستخدمة خارج الطرق."),
    ],
    seo: seo("Mercedes-Benz G-Class", "مرسيدس-بنز G-Class", "Off-road systems, AMG V8 cooling and brakes.", "أنظمة الطرق الوعرة وتبريد AMG V8 والفرامل."),
    review: null,
  },
  {
    brandSlug: "bentley",
    slug: "continental-gt",
    name: t("Bentley Continental GT", "بنتلي كونتيننتال GT"),
    years: "2018+",
    summary: t(
      "The third-generation Continental GT (from 2018) uses an 8-speed dual-clutch gearbox, three-chamber air springs and, on many cars, 48-volt active anti-roll control. Engines are the 6.0-litre W12 and the 4.0-litre twin-turbo V8.",
      "يستخدم الجيل الثالث من كونتيننتال GT (من 2018) علبة تروس ثنائية القابض بثماني سرعات ونوابض هوائية بثلاث حجرات، ونظاماً نشطاً لمنع الميلان بجهد 48 فولت في كثير من السيارات. المحركات هي W12 سعة 6.0 لتر وV8 سعة 4.0 لتر مزدوج التوربو.",
    ),
    systems: [
      sys("s1", "Dual-clutch gearbox", "علبة ثنائية القابض", "Harsh low-speed shifts are often adaptation-related. We read clutch values before recommending any repair.", "التبديل القاسي على السرعات المنخفضة يرتبط غالباً بقيم التكيّف. نقرأ قيم القابض قبل التوصية بأي إصلاح."),
      sys("s2", "48V anti-roll system", "نظام منع الميلان 48 فولت", "The active anti-roll system depends on a healthy 48V battery and network. Warnings are diagnosed with brand-level software.", "يعتمد النظام النشط لمنع الميلان على بطارية وشبكة 48 فولت سليمة. نشخّص التحذيرات ببرامج خاصة بالعلامة."),
      sys("s3", "Air springs", "النوابض الهوائية", "Each spring is checked for leaks and height accuracy.", "نفحص كل نابض بحثاً عن التسرب ودقة الارتفاع."),
    ],
    checks: [
      t("Gearbox adaptation and fluid check", "فحص قيم تكيّف العلبة والزيت"),
      t("12V and 48V battery health test", "اختبار سلامة بطاريتي 12 و48 فولت"),
      t("Air suspension and anti-roll fault scan", "فحص أعطال التعليق الهوائي ونظام منع الميلان"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["gearbox-harsh-shifting", "air-suspension-fault", "battery-drain"],
    faqs: [
      faq("f1", "Does the Continental GT use a normal automatic?", "هل تستخدم كونتيننتال GT علبة أوتوماتيكية عادية؟", "The third generation uses an 8-speed dual-clutch gearbox. The earlier generations used a ZF torque-converter automatic.", "الجيل الثالث يستخدم علبة ثنائية القابض بثماني سرعات. الأجيال السابقة استخدمت علبة أوتوماتيكية من ZF بمحوّل عزم."),
    ],
    seo: seo("Bentley Continental GT", "بنتلي كونتيننتال GT", "Dual-clutch gearbox, 48V systems and air suspension.", "العلبة ثنائية القابض وأنظمة 48 فولت والتعليق الهوائي."),
    review: null,
  },
  {
    brandSlug: "lamborghini",
    slug: "urus",
    name: t("Lamborghini Urus", "لامبورغيني أوروس"),
    years: "2018+",
    summary: t(
      "The Urus uses a 4.0-litre twin-turbo V8 with an 8-speed automatic, adaptive air suspension, rear-wheel steering and 48-volt active anti-roll control. Carbon-ceramic brakes are standard.",
      "تستخدم أوروس محرك V8 سعة 4.0 لتر مزدوج التوربو مع علبة أوتوماتيكية بثماني سرعات وتعليق هوائي متكيف وتوجيه للعجلات الخلفية ونظام نشط لمنع الميلان بجهد 48 فولت. فرامل الكربون سيراميك قياسية.",
    ),
    systems: [
      sys("s1", "Carbon-ceramic brakes", "فرامل الكربون سيراميك", "Discs are inspected to the maker's wear limits, and pads and sensors are checked together.", "نفحص الأقراص حسب حدود التآكل التي تحددها الشركة، ونفحص الفحمات والحساسات معاً."),
      sys("s2", "Chassis systems", "أنظمة الهيكل", "Air suspension, rear steering and anti-roll share data, so we scan them as one system.", "التعليق الهوائي والتوجيه الخلفي ومنع الميلان تتشارك البيانات، لذا نفحصها كنظام واحد."),
      sys("s3", "Turbo V8 cooling", "تبريد محرك V8 التوربيني", "Radiators and intercoolers are checked for sand and debris after summer use.", "نفحص المشعات والمبردات البينية من الرمل والأوساخ بعد استخدام الصيف."),
    ],
    checks: [
      t("Chassis system fault scan and calibration check", "فحص أعطال أنظمة الهيكل والتأكد من المعايرة"),
      t("Carbon-ceramic brake inspection", "فحص فرامل الكربون سيراميك"),
      t("Cooling pack inspection", "فحص حزمة التبريد"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair"],
    faultSlugs: ["brake-warning", "air-suspension-fault", "overheating-coolant-loss"],
    faqs: [
      faq("f1", "Can carbon-ceramic discs be resurfaced?", "هل يمكن خراطة أقراص الكربون سيراميك؟", "No. They are not machined like steel discs. They are inspected and replaced when they reach the maker's limits.", "لا. لا تُخرط مثل الأقراص الحديدية، بل تُفحص وتُستبدل عند وصولها إلى حدود الشركة المصنعة."),
    ],
    seo: seo("Lamborghini Urus", "لامبورغيني أوروس", "Chassis systems, carbon-ceramic brakes and cooling.", "أنظمة الهيكل وفرامل الكربون سيراميك والتبريد."),
    review: null,
  },
  {
    brandSlug: "rolls-royce",
    slug: "cullinan",
    name: t("Rolls-Royce Cullinan", "رولز رويس كولينان"),
    years: "2018+",
    summary: t(
      "The Cullinan uses a 6.75-litre twin-turbo V12, an 8-speed automatic, all-wheel drive, all-wheel steering and self-levelling air suspension. Ride comfort depends on the air suspension being correctly calibrated.",
      "تستخدم كولينان محرك V12 سعة 6.75 لتر مزدوج التوربو وعلبة أوتوماتيكية بثماني سرعات ودفعاً رباعياً وتوجيهاً لجميع العجلات وتعليقاً هوائياً ذاتي التسوية. راحة القيادة تعتمد على معايرة التعليق الهوائي بشكل صحيح.",
    ),
    systems: [
      sys("s1", "Air suspension", "التعليق الهوائي", "We check every corner for leaks and confirm the ride height against the car's calibrated values.", "نفحص كل زاوية بحثاً عن التسرب ونتأكد من ارتفاع السيارة مقارنة بقيم المعايرة."),
      sys("s2", "Electrical systems", "الأنظمة الكهربائية", "Comfort features rely on many modules. Battery health is tested first when several warnings appear together.", "تعتمد ميزات الراحة على وحدات كثيرة. نختبر البطارية أولاً عند ظهور عدة تحذيرات معاً."),
    ],
    checks: [
      t("Air suspension leak test and calibration", "اختبار تسرب التعليق الهوائي والمعايرة"),
      t("Battery and charging health test", "اختبار سلامة البطارية والشحن"),
      t("Full control unit scan", "فحص شامل لكل وحدات التحكم"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "painting"],
    faultSlugs: ["air-suspension-fault", "battery-drain"],
    faqs: [
      faq("f1", "Can you work on the Cullinan's bodywork and paint?", "هل تعملون على هيكل وطلاء كولينان؟", "Yes. Colour is matched to the paint code and checked in daylight before handover.", "نعم. نطابق اللون حسب رمز الطلاء ونتأكد منه في ضوء النهار قبل التسليم."),
    ],
    seo: seo("Rolls-Royce Cullinan", "رولز رويس كولينان", "Air suspension, electrical diagnosis and paint.", "التعليق الهوائي وتشخيص الكهرباء والطلاء."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "x5",
    name: t("BMW X5", "بي إم دبليو X5"),
    years: "2019+",
    summary: t(
      "This page covers the fourth-generation X5 (G05, from 2019), including plug-in hybrid versions. It uses an 8-speed Steptronic automatic with xDrive all-wheel drive, and some cars have two-axle air suspension.",
      "تغطي هذه الصفحة الجيل الرابع من X5 (G05 من 2019) بما فيه النسخ الهجينة القابلة للشحن. يستخدم ناقل Steptronic أوتوماتيكياً بثماني سرعات مع دفع رباعي xDrive، وبعض السيارات مزودة بتعليق هوائي على المحورين.",
    ),
    systems: [
      sys("s1", "Battery and energy management", "البطارية وإدارة الطاقة", "The X5 tracks battery health closely. We test the battery and charging, and register a new battery after replacement.", "يتابع X5 حالة البطارية عن قرب. نختبر البطارية والشحن ونسجّل البطارية الجديدة بعد الاستبدال."),
      sys("s2", "Cooling in Dubai heat", "التبريد في حرارة دبي", "Coolant loss or high temperatures are checked with a pressure test before any parts are replaced.", "نفحص فقدان سائل التبريد أو ارتفاع الحرارة باختبار الضغط قبل استبدال أي قطعة."),
      sys("s3", "Air suspension (where fitted)", "التعليق الهوائي (إن وجد)", "On cars with air suspension we check each corner's height and leak-test the system before replacing springs or the compressor.", "في السيارات المزودة بتعليق هوائي نفحص ارتفاع كل زاوية ونختبر التسرب قبل استبدال النوابض أو الضاغط."),
    ],
    checks: [
      t("Full scan of all control units", "فحص شامل لكل وحدات التحكم"),
      t("Battery and charging system test", "اختبار البطارية ونظام الشحن"),
      t("Cooling system pressure test", "اختبار ضغط نظام التبريد"),
      t("Brake wear, including sensors and discs", "فحص تآكل الفرامل بما فيها الحساسات والأقراص"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["battery-drain", "overheating-coolant-loss", "engine-warning-light"],
    faqs: [
      faq("f1", "Does a new battery need registering on the X5?", "هل تحتاج البطارية الجديدة إلى تسجيل في X5؟", "Yes. The new battery is registered to the energy management system so it charges correctly. We do this when we replace it.", "نعم. تُسجّل البطارية الجديدة في نظام إدارة الطاقة لتُشحن بشكل صحيح. نقوم بذلك عند الاستبدال."),
      faq("f2", "Do you service plug-in hybrid X5 models?", "هل تخدمون نسخ X5 الهجينة القابلة للشحن؟", "Yes, subject to inspection. High-voltage work needs isolation steps and trained technicians, and we read the hybrid system data first.", "نعم، بحسب الفحص. العمل على الجهد العالي يتطلب إجراءات عزل وفنيين مدربين، ونقرأ بيانات النظام الهجين أولاً."),
    ],
    seo: seo("BMW X5", "بي إم دبليو X5", "Battery, cooling and air suspension checks.", "فحوصات البطارية والتبريد والتعليق الهوائي."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "5-series",
    name: t("BMW 5 Series", "بي إم دبليو الفئة الخامسة"),
    years: "2017+",
    summary: t(
      "This page covers the seventh-generation 5 Series (G30, 2017 to 2023) and the current generation, including plug-in hybrid versions. Most cars use an 8-speed Steptronic automatic, with rear-wheel drive or xDrive.",
      "تغطي هذه الصفحة الجيل السابع من الفئة الخامسة (G30 من 2017 إلى 2023) والجيل الحالي بما فيه النسخ الهجينة القابلة للشحن. تستخدم معظم السيارات ناقل Steptronic أوتوماتيكياً بثماني سرعات مع دفع خلفي أو xDrive.",
    ),
    systems: [
      sys("s1", "Oil leaks and gaskets", "تسرب الزيت والحشوات", "Heat ages gaskets and seals. We clean and trace a leak to its source before quoting a repair.", "الحرارة تُضعف الحشوات والموانع. ننظف ونتتبع التسرب إلى مصدره قبل تقديم عرض الإصلاح."),
      sys("s2", "Gearbox behaviour", "سلوك ناقل الحركة", "Harsh or delayed shifts are checked with live data and fluid condition before any gearbox work.", "نفحص التعشيق القاسي أو المتأخر بالبيانات الحية وحالة الزيت قبل أي عمل على ناقل الحركة."),
      sys("s3", "Coding after repairs", "الترميز بعد الإصلاح", "Some replaced modules, lights or sensors need coding. We confirm what your car needs during assessment.", "بعض الوحدات أو الأضواء أو الحساسات المستبدلة تحتاج إلى ترميز. نؤكد ما تحتاجه سيارتك أثناء التقييم."),
    ],
    checks: [
      t("Full scan of all control units", "فحص شامل لكل وحدات التحكم"),
      t("Oil leak inspection", "فحص تسرب الزيت"),
      t("Gearbox live-data check", "فحص ناقل الحركة بالبيانات الحية"),
      t("Battery and charging system test", "اختبار البطارية ونظام الشحن"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["engine-warning-light", "gearbox-harsh-shifting", "battery-drain"],
    faqs: [
      faq("f1", "Can you code new parts on my 5 Series?", "هل يمكنكم ترميز القطع الجديدة في الفئة الخامسة؟", "In many cases, yes. It depends on the part and the model year, which we confirm during assessment.", "في حالات كثيرة نعم. يعتمد ذلك على القطعة وسنة الصنع، ونؤكده أثناء التقييم."),
      faq("f2", "Is SHWURX a BMW dealer?", "هل شوركس وكيل بي إم دبليو؟", "No. SHWURX is an independent service center. We explain what we find and quote before any work.", "لا. شوركس مركز خدمة مستقل. نشرح ما نجده ونقدّم عرض السعر قبل أي عمل."),
    ],
    seo: seo("BMW 5 Series", "بي إم دبليو الفئة الخامسة", "Oil leak, gearbox and coding checks.", "فحوصات تسرب الزيت وناقل الحركة والترميز."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "3-series",
    name: t("BMW 3 Series", "بي إم دبليو الفئة الثالثة"),
    years: "2019+",
    summary: t(
      "This page covers the seventh-generation 3 Series (G20/G21, from 2019), including the 330e plug-in hybrid. Most cars use an 8-speed Steptronic automatic, with rear-wheel drive or xDrive.",
      "تغطي هذه الصفحة الجيل السابع من الفئة الثالثة (G20/G21 من 2019) بما فيه النسخة الهجينة القابلة للشحن 330e. تستخدم معظم السيارات ناقل Steptronic أوتوماتيكياً بثماني سرعات مع دفع خلفي أو xDrive.",
    ),
    systems: [
      sys("s1", "Warning lights and fault codes", "أضواء التحذير وأكواد الأعطال", "We scan every control unit and check live data before replacing parts, so the repair matches the real cause.", "نفحص كل وحدات التحكم والبيانات الحية قبل استبدال القطع ليتطابق الإصلاح مع السبب الحقيقي."),
      sys("s2", "Cooling in Dubai heat", "التبريد في حرارة دبي", "Coolant loss or high temperatures are checked with a pressure test before any parts are replaced.", "نفحص فقدان سائل التبريد أو ارتفاع الحرارة باختبار الضغط قبل استبدال أي قطعة."),
      sys("s3", "Battery registration", "تسجيل البطارية", "A replacement battery is registered to the energy management system so it charges correctly.", "تُسجّل البطارية البديلة في نظام إدارة الطاقة لتُشحن بشكل صحيح."),
    ],
    checks: [
      t("Full scan of all control units", "فحص شامل لكل وحدات التحكم"),
      t("Cooling system pressure test", "اختبار ضغط نظام التبريد"),
      t("Battery and charging system test", "اختبار البطارية ونظام الشحن"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["engine-warning-light", "overheating-coolant-loss", "battery-drain"],
    faqs: [
      faq("f1", "Do you service the 330e plug-in hybrid?", "هل تخدمون 330e الهجينة القابلة للشحن؟", "Yes, subject to inspection. High-voltage work needs isolation steps and trained technicians.", "نعم، بحسب الفحص. العمل على الجهد العالي يتطلب إجراءات عزل وفنيين مدربين."),
    ],
    seo: seo("BMW 3 Series", "بي إم دبليو الفئة الثالثة", "Diagnostics, cooling and battery checks.", "فحوصات التشخيص والتبريد والبطارية."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "7-series",
    name: t("BMW 7 Series", "بي إم دبليو الفئة السابعة"),
    years: "2016+",
    summary: t(
      "This page covers the sixth-generation 7 Series (G11/G12, 2015 to 2022) and the current generation (G70, from 2022), including plug-in hybrid versions. Both use air suspension and an 8-speed Steptronic automatic on combustion and hybrid models.",
      "تغطي هذه الصفحة الجيل السادس من الفئة السابعة (G11/G12 من 2015 إلى 2022) والجيل الحالي (G70 من 2022) بما فيه النسخ الهجينة القابلة للشحن. يستخدم الجيلان تعليقاً هوائياً وناقل Steptronic أوتوماتيكياً بثماني سرعات في نسخ الوقود والهجينة.",
    ),
    systems: [
      sys("s1", "Air suspension", "التعليق الهوائي", "We check each corner's height and leak-test the system before replacing springs or the compressor.", "نفحص ارتفاع كل زاوية ونختبر تسرب النظام قبل استبدال النوابض أو الضاغط."),
      sys("s2", "Electrical and comfort systems", "الأنظمة الكهربائية وأنظمة الراحة", "Many features depend on networked modules. We scan the whole car and check for battery drain before replacing a module.", "تعتمد ميزات كثيرة على وحدات متصلة. نفحص السيارة كاملة ونتحقق من استنزاف البطارية قبل استبدال أي وحدة."),
      sys("s3", "Coding after repairs", "الترميز بعد الإصلاح", "Some replaced modules or sensors need coding. We confirm what your car needs during assessment.", "بعض الوحدات أو الحساسات المستبدلة تحتاج إلى ترميز. نؤكد ما تحتاجه سيارتك أثناء التقييم."),
    ],
    checks: [
      t("Air suspension leak test and calibration", "اختبار تسرب التعليق الهوائي والمعايرة"),
      t("Full scan of all control units", "فحص شامل لكل وحدات التحكم"),
      t("Battery and charging system test", "اختبار البطارية ونظام الشحن"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["air-suspension-fault", "battery-drain", "engine-warning-light"],
    faqs: [
      faq("f1", "Is SHWURX a BMW dealer?", "هل شوركس وكيل بي إم دبليو؟", "No. SHWURX is an independent service center. We explain what we find and quote before any work.", "لا. شوركس مركز خدمة مستقل. نشرح ما نجده ونقدّم عرض السعر قبل أي عمل."),
    ],
    seo: seo("BMW 7 Series", "بي إم دبليو الفئة السابعة", "Air suspension, electrical and coding checks.", "فحوصات التعليق الهوائي والكهرباء والترميز."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "x3",
    name: t("BMW X3", "بي إم دبليو X3"),
    years: "2018+",
    summary: t(
      "This page covers the third-generation X3 (G01, 2018 to 2024) and the current generation (G45, from 2024), including plug-in hybrid versions. Most cars use an 8-speed Steptronic automatic with xDrive all-wheel drive.",
      "تغطي هذه الصفحة الجيل الثالث من X3 (G01 من 2018 إلى 2024) والجيل الحالي (G45 من 2024) بما فيه النسخ الهجينة القابلة للشحن. تستخدم معظم السيارات ناقل Steptronic أوتوماتيكياً بثماني سرعات مع دفع رباعي xDrive.",
    ),
    systems: [
      sys("s1", "Cooling in Dubai heat", "التبريد في حرارة دبي", "Coolant loss or high temperatures are checked with a pressure test before any parts are replaced.", "نفحص فقدان سائل التبريد أو ارتفاع الحرارة باختبار الضغط قبل استبدال أي قطعة."),
      sys("s2", "xDrive and gearbox", "نظام xDrive وناقل الحركة", "Vibration, noise or harsh shifts are checked with a road test and live data before any drivetrain work.", "نفحص الاهتزاز أو الضجيج أو التعشيق القاسي باختبار قيادة وبيانات حية قبل أي عمل على نظام الدفع."),
      sys("s3", "Battery registration", "تسجيل البطارية", "A replacement battery is registered to the energy management system so it charges correctly.", "تُسجّل البطارية البديلة في نظام إدارة الطاقة لتُشحن بشكل صحيح."),
    ],
    checks: [
      t("Full scan of all control units", "فحص شامل لكل وحدات التحكم"),
      t("Cooling system pressure test", "اختبار ضغط نظام التبريد"),
      t("Road test with live gearbox data", "اختبار قيادة مع بيانات ناقل الحركة الحية"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["overheating-coolant-loss", "gearbox-harsh-shifting", "battery-drain"],
    faqs: [
      faq("f1", "Can you register a new battery on my X3?", "هل يمكنكم تسجيل بطارية جديدة في X3؟", "Yes. We register it to the energy management system when we replace it.", "نعم. نسجّلها في نظام إدارة الطاقة عند الاستبدال."),
    ],
    seo: seo("BMW X3", "بي إم دبليو X3", "Cooling, xDrive and battery checks.", "فحوصات التبريد ونظام xDrive والبطارية."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "x6",
    name: t("BMW X6", "بي إم دبليو X6"),
    years: "2020+",
    summary: t(
      "This page covers the third-generation X6 (G06, from 2020). It shares its platform with the X5, uses an 8-speed Steptronic automatic with xDrive, and some cars have air suspension.",
      "تغطي هذه الصفحة الجيل الثالث من X6 (G06 من 2020). يشترك في منصته مع X5، ويستخدم ناقل Steptronic أوتوماتيكياً بثماني سرعات مع xDrive، وبعض السيارات مزودة بتعليق هوائي.",
    ),
    systems: [
      sys("s1", "Air suspension (where fitted)", "التعليق الهوائي (إن وجد)", "We check each corner's height and leak-test the system before replacing springs or the compressor.", "نفحص ارتفاع كل زاوية ونختبر تسرب النظام قبل استبدال النوابض أو الضاغط."),
      sys("s2", "Cooling in Dubai heat", "التبريد في حرارة دبي", "Coolant loss or high temperatures are checked with a pressure test before any parts are replaced.", "نفحص فقدان سائل التبريد أو ارتفاع الحرارة باختبار الضغط قبل استبدال أي قطعة."),
      sys("s3", "Battery and energy management", "البطارية وإدارة الطاقة", "We test the battery and charging, and register a new battery after replacement.", "نختبر البطارية والشحن ونسجّل البطارية الجديدة بعد الاستبدال."),
    ],
    checks: [
      t("Full scan of all control units", "فحص شامل لكل وحدات التحكم"),
      t("Air suspension leak test (where fitted)", "اختبار تسرب التعليق الهوائي (إن وجد)"),
      t("Cooling system pressure test", "اختبار ضغط نظام التبريد"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["air-suspension-fault", "overheating-coolant-loss", "battery-drain"],
    faqs: [
      faq("f1", "Is the X6 serviced like the X5?", "هل تُصان X6 مثل X5؟", "Much of the mechanical layout is shared, so many checks are the same. We confirm the exact parts for your car by VIN.", "كثير من التصميم الميكانيكي مشترك، لذا تتشابه فحوصات كثيرة. نؤكد القطع المناسبة لسيارتك برقم الشاصي."),
    ],
    seo: seo("BMW X6", "بي إم دبليو X6", "Air suspension, cooling and battery checks.", "فحوصات التعليق الهوائي والتبريد والبطارية."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "x7",
    name: t("BMW X7", "بي إم دبليو X7"),
    years: "2019+",
    summary: t(
      "This page covers the X7 (G07, from 2019), BMW's three-row SUV. It uses two-axle air suspension, an 8-speed Steptronic automatic and xDrive all-wheel drive.",
      "تغطي هذه الصفحة X7 (G07 من 2019)، سيارة بي إم دبليو الرياضية متعددة الاستخدامات بثلاثة صفوف. تستخدم تعليقاً هوائياً على المحورين وناقل Steptronic أوتوماتيكياً بثماني سرعات ودفعاً رباعياً xDrive.",
    ),
    systems: [
      sys("s1", "Air suspension", "التعليق الهوائي", "We check each corner's height and leak-test the system before replacing springs or the compressor.", "نفحص ارتفاع كل زاوية ونختبر تسرب النظام قبل استبدال النوابض أو الضاغط."),
      sys("s2", "Cooling in Dubai heat", "التبريد في حرارة دبي", "Coolant loss or high temperatures are checked with a pressure test before any parts are replaced.", "نفحص فقدان سائل التبريد أو ارتفاع الحرارة باختبار الضغط قبل استبدال أي قطعة."),
      sys("s3", "Electrical systems", "الأنظمة الكهربائية", "We scan the whole car and check for battery drain before replacing a module.", "نفحص السيارة كاملة ونتحقق من استنزاف البطارية قبل استبدال أي وحدة."),
    ],
    checks: [
      t("Air suspension leak test and calibration", "اختبار تسرب التعليق الهوائي والمعايرة"),
      t("Full scan of all control units", "فحص شامل لكل وحدات التحكم"),
      t("Cooling system pressure test", "اختبار ضغط نظام التبريد"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    faultSlugs: ["air-suspension-fault", "overheating-coolant-loss", "battery-drain"],
    faqs: [
      faq("f1", "Can you repair X7 air suspension?", "هل يمكنكم إصلاح التعليق الهوائي في X7؟", "Yes. We find the leak or faulty part first, then quote before replacing anything.", "نعم. نحدد التسرب أو القطعة المعطلة أولاً، ثم نقدّم عرض السعر قبل استبدال أي شيء."),
    ],
    seo: seo("BMW X7", "بي إم دبليو X7", "Air suspension, cooling and electrical checks.", "فحوصات التعليق الهوائي والتبريد والكهرباء."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "m-models",
    name: t("BMW M Models", "بي إم دبليو طرازات M"),
    years: "2020+",
    summary: t(
      "This page covers current BMW M cars such as the M3, M4, M5, X5 M and X6 M. Current M3, M4 and M5 models use an 8-speed M Steptronic automatic, and many are available with M xDrive.",
      "تغطي هذه الصفحة سيارات بي إم دبليو M الحالية مثل M3 وM4 وM5 وX5 M وX6 M. تستخدم طرازات M3 وM4 وM5 الحالية ناقل M Steptronic أوتوماتيكياً بثماني سرعات، ويتوفر كثير منها بنظام M xDrive.",
    ),
    systems: [
      sys("s1", "Brakes and tyres", "الفرامل والإطارات", "High-performance brakes and tyres wear faster. We measure discs, pads and tyres against the specification for your car.", "تتآكل الفرامل والإطارات عالية الأداء أسرع. نقيس الأقراص والتيل والإطارات وفق مواصفات سيارتك."),
      sys("s2", "Cooling under load", "التبريد تحت الحمل", "Track use and Dubai heat load the cooling system. We pressure-test it and check fan operation.", "الاستخدام على الحلبة وحرارة دبي يحمّلان نظام التبريد. نختبر ضغطه ونتحقق من عمل المراوح."),
      sys("s3", "Drivetrain checks", "فحوصات نظام الدفع", "Harsh shifts, noise or vibration are checked with a road test and live data before any drivetrain work.", "نفحص التعشيق القاسي أو الضجيج أو الاهتزاز باختبار قيادة وبيانات حية قبل أي عمل على نظام الدفع."),
    ],
    checks: [
      t("Brake and tyre measurement", "قياس الفرامل والإطارات"),
      t("Cooling system pressure test", "اختبار ضغط نظام التبريد"),
      t("Road test with live data", "اختبار قيادة مع بيانات حية"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair"],
    faultSlugs: ["overheating-coolant-loss", "gearbox-harsh-shifting", "engine-warning-light"],
    faqs: [
      faq("f1", "Do you use the correct parts for M cars?", "هل تستخدمون القطع الصحيحة لسيارات M؟", "We match parts to your car by VIN, since many M parts differ from the standard models.", "نطابق القطع مع سيارتك برقم الشاصي، لأن كثيراً من قطع M تختلف عن الطرازات العادية."),
    ],
    seo: seo("BMW M Models", "بي إم دبليو طرازات M", "Brakes, cooling and drivetrain checks.", "فحوصات الفرامل والتبريد ونظام الدفع."),
    review: null,
  },
  {
    brandSlug: "bmw",
    slug: "i-models",
    name: t("BMW i Electric Models", "بي إم دبليو طرازات i الكهربائية"),
    years: "2021+",
    summary: t(
      "This page covers BMW's fully electric cars such as the iX, i4, i5 and i7. They use a high-voltage battery and electric drive, and still have a 12-volt battery for the car's electronics.",
      "تغطي هذه الصفحة سيارات بي إم دبليو الكهربائية بالكامل مثل iX وi4 وi5 وi7. تستخدم بطارية جهد عالٍ ودفعاً كهربائياً، وتحتوي أيضاً على بطارية 12 فولت لإلكترونيات السيارة.",
    ),
    systems: [
      sys("s1", "High-voltage safety", "السلامة مع الجهد العالي", "High-voltage work needs isolation steps and trained technicians. We read the battery and drive system data first.", "العمل على الجهد العالي يتطلب إجراءات عزل وفنيين مدربين. نقرأ بيانات البطارية ونظام الدفع أولاً."),
      sys("s2", "12-volt battery", "بطارية 12 فولت", "A weak 12-volt battery can stop an electric car from starting. We test it and the charging system.", "قد تمنع بطارية 12 فولت الضعيفة السيارة الكهربائية من التشغيل. نختبرها ونختبر نظام الشحن."),
      sys("s3", "Brakes and tyres", "الفرامل والإطارات", "Electric cars are heavy and brake partly by regeneration. We check tyre wear and brake condition.", "السيارات الكهربائية ثقيلة وتفرمل جزئياً بالاسترجاع. نفحص تآكل الإطارات وحالة الفرامل."),
    ],
    checks: [
      t("High-voltage system data read", "قراءة بيانات نظام الجهد العالي"),
      t("12-volt battery and charging test", "اختبار بطارية 12 فولت ونظام الشحن"),
      t("Tyre and brake inspection", "فحص الإطارات والفرامل"),
    ],
    serviceSlugs: ["diagnostics", "mechanical-repair"],
    faultSlugs: ["battery-drain", "engine-warning-light"],
    faqs: [
      faq("f1", "Do you work on BMW electric cars?", "هل تعملون على سيارات بي إم دبليو الكهربائية؟", "Yes, subject to inspection. We confirm what work we can do on the high-voltage system during assessment.", "نعم، بحسب الفحص. نؤكد الأعمال الممكنة على نظام الجهد العالي أثناء التقييم."),
    ],
    seo: seo("BMW i Electric Models", "بي إم دبليو طرازات i الكهربائية", "High-voltage, 12-volt battery and brake checks.", "فحوصات الجهد العالي وبطارية 12 فولت والفرامل."),
    review: null,
  },
]
