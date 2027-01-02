import type { Faq, L10n, SeoFields, TextItem } from "../types"
import type { FaultGuide } from "./types"

const t = (en: string, ar: string): L10n => ({ en, ar })
const cause = (id: string, enT: string, arT: string, enB: string, arB: string): TextItem => ({ id, title: t(enT, arT), body: t(enB, arB) })
const faq = (id: string, qEn: string, qAr: string, aEn: string, aAr: string): Faq => ({ id, q: t(qEn, qAr), a: t(aEn, aAr) })
const seo = (titleEn: string, titleAr: string, descEn: string, descAr: string): SeoFields => ({
  title: t(titleEn, titleAr),
  description: t(descEn, descAr),
  ogImageId: null,
  noindex: false,
})

const LUXURY = ["porsche", "lamborghini", "bentley", "rolls-royce", "ferrari", "mercedes-benz", "range-rover", "audi", "mclaren", "maserati", "aston-martin", "bmw"]

/**
 * Wording is deliberately cautious: each cause is a possibility a diagnosis
 * confirms or rules out, never a promise. No prices are quoted anywhere.
 */
export const FAULTS: FaultGuide[] = [
  {
    slug: "engine-warning-light",
    title: t("Engine warning light", "ضوء تحذير المحرك"),
    summary: t(
      "An amber engine light means the engine control unit has stored a fault code. It can point to something minor, like a loose fuel cap, or to a misfire that damages the catalytic converters if ignored. The only way to know is to read the stored codes and the live data behind them.",
      "ضوء المحرك البرتقالي يعني أن وحدة التحكم بالمحرك سجّلت رمز عطل. قد يكون السبب بسيطاً مثل غطاء وقود غير محكم، وقد يكون احتراقاً غير منتظم يضر بالمحوّل الحفاز إذا تم تجاهله. الطريقة الوحيدة لمعرفة السبب هي قراءة الرموز المخزنة والبيانات الحية المرتبطة بها.",
    ),
    symptoms: [
      t("Steady amber engine light on the dashboard", "ضوء محرك برتقالي ثابت على لوحة العدادات"),
      t("Flashing engine light, often with shaking at idle", "ضوء محرك وامض، غالباً مع اهتزاز عند التوقف"),
      t("Reduced power or a limp-home mode message", "ضعف في القوة أو رسالة وضع الطوارئ"),
      t("Higher fuel use or a fuel smell", "زيادة في استهلاك الوقود أو رائحة وقود"),
    ],
    causes: [
      cause("c1", "Misfire", "احتراق غير منتظم", "Worn spark plugs, a failing ignition coil or a leaking injector can make one cylinder misfire.", "قد تسبب شمعات الإشعال البالية أو ملف الإشعال التالف أو البخاخ المسرّب احتراقاً غير منتظم في أسطوانة واحدة."),
      cause("c2", "Air or vacuum leak", "تسرب هواء أو فراغ", "Cracked intake hoses or a failing crankcase breather let unmeasured air in and upset the fuel mixture.", "الخراطيم المتشققة في نظام السحب أو صمام تهوية علبة المرافق التالف يسمحان بدخول هواء غير محسوب فيختل خليط الوقود."),
      cause("c3", "Sensor fault", "عطل في حساس", "Oxygen, mass-airflow, camshaft or crankshaft sensors can fail or give readings outside their expected range.", "قد تتعطل حساسات الأكسجين أو تدفق الهواء أو عمود الكامات أو عمود المرافق، أو تعطي قراءات خارج النطاق المتوقع."),
      cause("c4", "Emissions system", "نظام الانبعاثات", "Catalytic converter efficiency, EVAP leaks and secondary air faults all trigger the same light.", "ضعف كفاءة المحوّل الحفاز وتسربات نظام أبخرة الوقود وأعطال نظام الهواء الثانوي كلها تشغّل الضوء نفسه."),
    ],
    process: [
      t("Read every control unit, not only the engine, and save the freeze-frame data", "نقرأ كل وحدات التحكم وليس المحرك فقط، ونحفظ بيانات لحظة تسجيل العطل"),
      t("Check live data and run the manufacturer's test routines where available", "نفحص البيانات الحية ونشغّل اختبارات الشركة المصنعة عند توفرها"),
      t("Confirm the cause with a physical test before replacing any part", "نؤكد السبب بفحص فعلي قبل استبدال أي قطعة"),
      t("Give you a written finding and quotation before work starts", "نقدم لك تقريراً مكتوباً وعرض سعر قبل بدء العمل"),
    ],
    safety: t(
      "A flashing engine light means an active misfire. Reduce speed, avoid hard acceleration and have the car checked as soon as possible.",
      "ضوء المحرك الوامض يعني وجود احتراق غير منتظم الآن. خفف السرعة وتجنب التسارع القوي وافحص السيارة في أقرب وقت.",
    ),
    serviceSlugs: ["diagnostics", "mechanical-repair"],
    brandSlugs: LUXURY,
    faqs: [
      faq("f1", "Can I clear the code myself?", "هل يمكنني مسح رمز العطل بنفسي؟", "You can, but the light will return if the cause is still there, and clearing it deletes the freeze-frame data a technician needs.", "يمكنك ذلك، لكن الضوء سيعود إذا بقي السبب، كما أن المسح يحذف بيانات لحظة العطل التي يحتاجها الفني."),
      faq("f2", "Is a code reader enough?", "هل يكفي جهاز قراءة الرموز؟", "A generic reader shows engine codes only. Luxury cars store related faults in other modules, which need brand-level diagnostic software.", "القارئ العام يعرض رموز المحرك فقط. السيارات الفاخرة تخزن أعطالاً مرتبطة في وحدات أخرى تحتاج برامج تشخيص خاصة بالعلامة."),
    ],
    seo: seo(
      "Engine Warning Light Diagnosis in Dubai",
      "تشخيص ضوء تحذير المحرك في دبي",
      "What a luxury car engine warning light can mean, when it is urgent, and how SHWURX in Al Quoz diagnoses it before quoting any repair.",
      "ماذا يعني ضوء تحذير المحرك في السيارات الفاخرة، ومتى يكون عاجلاً، وكيف تشخّصه شوركس في القوز قبل تقديم أي عرض سعر.",
    ),
    review: null,
  },
  {
    slug: "air-suspension-fault",
    title: t("Air suspension fault", "عطل نظام التعليق الهوائي"),
    summary: t(
      "Air suspension keeps ride height level by pumping air into springs at each corner. When a spring, valve block, pipe or compressor fails, the car may sit low, lean to one side or show a suspension warning. Dubai heat and dust shorten the life of rubber air springs and make compressors work harder.",
      "يحافظ التعليق الهوائي على ارتفاع السيارة بضخ الهواء في نوابض عند كل عجلة. عند تعطل نابض أو كتلة صمامات أو أنبوب أو ضاغط، قد تنخفض السيارة أو تميل إلى جانب أو تظهر رسالة تحذير. حرارة دبي والغبار يقللان عمر النوابض المطاطية ويزيدان عمل الضاغط.",
    ),
    symptoms: [
      t("One corner lower than the others after parking", "انخفاض إحدى زوايا السيارة بعد الوقوف"),
      t("Suspension or ride-height warning on the dashboard", "رسالة تحذير التعليق أو ارتفاع السيارة"),
      t("Compressor running for a long time or very often", "تشغيل الضاغط لفترة طويلة أو بشكل متكرر"),
      t("Harsh or bouncy ride", "قيادة قاسية أو متأرجحة"),
    ],
    causes: [
      cause("c1", "Leaking air spring", "نابض هوائي مسرّب", "The rubber bellows crack with age and heat, so air escapes slowly overnight.", "يتشقق الغلاف المطاطي مع العمر والحرارة فيتسرب الهواء ببطء خلال الليل."),
      cause("c2", "Worn compressor", "ضاغط متآكل", "A compressor that keeps running to cover a leak overheats and wears out. Replacing it without fixing the leak repeats the failure.", "الضاغط الذي يعمل باستمرار لتعويض التسرب يسخن ويتآكل. استبداله دون إصلاح التسرب يعيد المشكلة."),
      cause("c3", "Valve block or pipe leak", "تسرب في كتلة الصمامات أو الأنابيب", "Seals in the valve block and pipe joints can leak and let corners drop.", "قد تتسرب موانع التسرب في كتلة الصمامات ووصلات الأنابيب فتنخفض بعض الزوايا."),
      cause("c4", "Height sensor or software", "حساس الارتفاع أو البرمجة", "A damaged height sensor or a lost calibration makes the system aim for the wrong height.", "حساس ارتفاع تالف أو معايرة مفقودة يجعل النظام يضبط ارتفاعاً خاطئاً."),
    ],
    process: [
      t("Read suspension fault codes and check each corner's height readings", "نقرأ رموز أعطال التعليق ونفحص قراءة الارتفاع لكل زاوية"),
      t("Leak-test springs, pipes and the valve block", "نختبر التسرب في النوابض والأنابيب وكتلة الصمامات"),
      t("Measure compressor output and duty cycle", "نقيس ضغط الضاغط ومدة تشغيله"),
      t("Recalibrate ride height after any repair", "نعيد معايرة ارتفاع السيارة بعد أي إصلاح"),
    ],
    safety: t(
      "If the car is resting on its bump stops or the warning says not to drive, do not drive it. Steering and braking can be affected.",
      "إذا كانت السيارة مستندة على مصدات التعليق أو طلبت الرسالة عدم القيادة، فلا تقدها. قد يتأثر التوجيه والفرملة.",
    ),
    serviceSlugs: ["diagnostics", "mechanical-repair"],
    brandSlugs: ["range-rover", "bentley", "rolls-royce", "mercedes-benz", "porsche", "audi", "lamborghini", "maserati"],
    faqs: [
      faq("f1", "Should I replace air springs in pairs?", "هل يجب استبدال النوابض الهوائية كزوج؟", "Usually on the same axle, because the other spring is the same age. We confirm this after inspecting both.", "عادة على نفس المحور لأن النابض الآخر بنفس العمر. نؤكد ذلك بعد فحص الاثنين."),
      faq("f2", "Can air suspension be converted to coil springs?", "هل يمكن تحويل التعليق الهوائي إلى نوابض عادية؟", "Kits exist, but they change how the car drives and can trigger warnings. We recommend repairing the original system.", "توجد أطقم لذلك، لكنها تغيّر سلوك السيارة وقد تسبب رسائل تحذير. ننصح بإصلاح النظام الأصلي."),
    ],
    seo: seo(
      "Air Suspension Repair for Luxury Cars in Dubai",
      "إصلاح التعليق الهوائي للسيارات الفاخرة في دبي",
      "Why luxury car air suspension drops or shows warnings, what causes it in Dubai's heat, and how SHWURX tests before replacing parts.",
      "لماذا ينخفض التعليق الهوائي في السيارات الفاخرة أو يظهر تحذيراً، وأسبابه في حرارة دبي، وكيف تفحص شوركس قبل استبدال القطع.",
    ),
    review: null,
  },
  {
    slug: "gearbox-harsh-shifting",
    title: t("Harsh or delayed gear changes", "تبديل غيار قاسٍ أو متأخر"),
    summary: t(
      "Modern automatic and dual-clutch gearboxes adapt to how you drive. When fluid ages, a clutch pack wears or the control unit's adaptations drift, shifts can become jerky, slow or noisy. Early diagnosis often means a fluid service or software adaptation instead of a major repair.",
      "تتكيف علب التروس الأوتوماتيكية وثنائية القابض الحديثة مع أسلوب القيادة. عندما يتقادم الزيت أو يتآكل القابض أو تنحرف قيم التكيّف في وحدة التحكم، يصبح التبديل قاسياً أو بطيئاً أو مزعجاً. التشخيص المبكر يعني غالباً تغيير الزيت أو إعادة التكيّف بدل إصلاح كبير.",
    ),
    symptoms: [
      t("Jerk when shifting, especially from 1st to 2nd or when slowing down", "نتعة عند التبديل، خاصة من الأول للثاني أو عند التباطؤ"),
      t("Delay when selecting Drive or Reverse", "تأخر عند اختيار القيادة أو الرجوع"),
      t("Judder when pulling away slowly", "ارتجاف عند الانطلاق ببطء"),
      t("Gearbox warning or limp-home mode", "رسالة تحذير علبة التروس أو وضع الطوارئ"),
    ],
    causes: [
      cause("c1", "Aged fluid", "زيت متقادم", "Heat breaks down transmission fluid, and Dubai traffic keeps gearboxes hot for long periods.", "الحرارة تفكك زيت علبة التروس، وزحام دبي يبقي العلبة ساخنة لفترات طويلة."),
      cause("c2", "Adaptation drift", "انحراف قيم التكيّف", "Control units learn clutch fill pressures over time. Incorrect values cause harsh shifts until reset and relearned.", "تتعلم وحدات التحكم ضغوط القابض مع الوقت. القيم الخاطئة تسبب تبديلاً قاسياً حتى تتم إعادة ضبطها."),
      cause("c3", "Mechatronic or valve body fault", "عطل في وحدة الميكاترونيك أو جسم الصمامات", "Solenoids and pressure sensors inside the gearbox can fail and store specific fault codes.", "قد تتعطل الملفات الكهربائية وحساسات الضغط داخل العلبة وتسجل رموز أعطال محددة."),
      cause("c4", "Engine or mount problem", "مشكلة في المحرك أو القواعد", "Worn engine or gearbox mounts and misfires can feel like a gearbox fault.", "القواعد المتآكلة للمحرك أو العلبة والاحتراق غير المنتظم قد تبدو كأنها عطل في علبة التروس."),
    ],
    process: [
      t("Read gearbox codes, fluid temperature and adaptation values", "نقرأ رموز العلبة وحرارة الزيت وقيم التكيّف"),
      t("Road-test with live data to see exactly which shift is wrong", "نجري تجربة قيادة مع البيانات الحية لتحديد التبديل الخاطئ"),
      t("Check fluid level and condition to the manufacturer's procedure", "نفحص مستوى الزيت وحالته حسب إجراء الشركة المصنعة"),
      t("Recommend the smallest fix the evidence supports", "نوصي بأصغر إصلاح تدعمه النتائج"),
    ],
    safety: t(
      "If the gearbox enters limp-home mode or you smell burning fluid, stop using the car and arrange recovery.",
      "إذا دخلت العلبة وضع الطوارئ أو شممت رائحة زيت محترق، توقف عن استخدام السيارة واطلب سحبها.",
    ),
    serviceSlugs: ["diagnostics", "mechanical-repair", "online-programming"],
    brandSlugs: LUXURY,
    faqs: [
      faq("f1", "Is gearbox fluid really 'lifetime'?", "هل زيت علبة التروس فعلاً مدى الحياة؟", "Many makers now list a change interval for hot climates. We follow the maker's schedule for your exact gearbox.", "كثير من الشركات تحدد الآن موعد تغيير للمناخ الحار. نتبع جدول الشركة المصنعة لعلبة سيارتك تحديداً."),
    ],
    seo: seo(
      "Harsh Gear Shifts: Luxury Gearbox Diagnosis in Dubai",
      "تبديل غيار قاسٍ: تشخيص علب التروس الفاخرة في دبي",
      "Causes of jerky, delayed or noisy gear changes in luxury automatics and dual-clutch gearboxes, and how SHWURX diagnoses them.",
      "أسباب التبديل القاسي أو المتأخر في علب التروس الأوتوماتيكية وثنائية القابض للسيارات الفاخرة، وكيف تشخّصها شوركس.",
    ),
    review: null,
  },
  {
    slug: "overheating-coolant-loss",
    title: t("Overheating and coolant loss", "ارتفاع الحرارة وفقدان سائل التبريد"),
    summary: t(
      "High-performance engines run close to their cooling limits in a Dubai summer. A small coolant leak, a weak pump or a blocked radiator can push temperatures up quickly. Stopping early protects the cylinder head and gaskets from costly damage.",
      "تعمل المحركات عالية الأداء قريباً من حدود التبريد في صيف دبي. تسرب بسيط أو مضخة ضعيفة أو مشع مسدود قد يرفع الحرارة بسرعة. التوقف المبكر يحمي رأس المحرك والحشوات من أضرار مكلفة.",
    ),
    symptoms: [
      t("Temperature gauge above normal or a coolant warning", "مؤشر الحرارة أعلى من الطبيعي أو تحذير سائل التبريد"),
      t("Coolant level dropping between top-ups", "انخفاض مستوى سائل التبريد بين مرات التعبئة"),
      t("Sweet smell or steam from the engine bay", "رائحة حلوة أو بخار من حجرة المحرك"),
      t("Air conditioning blowing warm at idle", "المكيف يخرج هواء دافئاً عند التوقف"),
    ],
    causes: [
      cause("c1", "Hose or pipe leak", "تسرب من خرطوم أو أنبوب", "Plastic pipes and quick-connect joints harden with heat and can crack.", "الأنابيب البلاستيكية والوصلات السريعة تتصلب بالحرارة وقد تتشقق."),
      cause("c2", "Water pump", "مضخة الماء", "Seal leaks or a failing electric pump reduce coolant flow.", "تسرب مانع التسرب أو تعطل المضخة الكهربائية يقلل تدفق سائل التبريد."),
      cause("c3", "Radiator and fans", "المشع والمراوح", "Dust and sand block radiator fins, and a failed fan stops airflow in traffic.", "الغبار والرمل يسدان زعانف المشع، وتعطل المروحة يوقف تدفق الهواء في الزحام."),
      cause("c4", "Thermostat", "منظم الحرارة", "A thermostat stuck closed keeps coolant away from the radiator.", "منظم حرارة عالق في وضع الإغلاق يمنع وصول السائل إلى المشع."),
    ],
    process: [
      t("Pressure-test the cooling system to find external leaks", "نختبر ضغط نظام التبريد لإيجاد التسربات الخارجية"),
      t("Check pump, fan and thermostat operation with live data", "نفحص عمل المضخة والمراوح ومنظم الحرارة بالبيانات الحية"),
      t("Test for combustion gas in the coolant when loss has no visible leak", "نختبر وجود غازات احتراق في السائل عند فقدانه دون تسرب ظاهر"),
      t("Refill and bleed to the maker's procedure with the correct coolant", "نعيد التعبئة وإخراج الهواء حسب إجراء الشركة وبالسائل الصحيح"),
    ],
    safety: t(
      "If the gauge reaches red or a stop warning appears, pull over safely and switch off. Never open a hot coolant cap.",
      "إذا وصل المؤشر إلى الأحمر أو ظهرت رسالة توقف، قف بأمان وأطفئ المحرك. لا تفتح غطاء سائل التبريد وهو ساخن أبداً.",
    ),
    serviceSlugs: ["diagnostics", "mechanical-repair"],
    brandSlugs: LUXURY,
    faqs: [
      faq("f1", "Can I top up with water?", "هل يمكنني التعبئة بالماء؟", "Only in an emergency to reach a workshop. Plain water lowers corrosion protection and the boiling point.", "فقط في حالة طارئة للوصول إلى الورشة. الماء العادي يقلل الحماية من التآكل ويخفض درجة الغليان."),
    ],
    seo: seo(
      "Luxury Car Overheating & Coolant Leaks in Dubai",
      "ارتفاع حرارة السيارات الفاخرة وتسرب سائل التبريد في دبي",
      "Why high-performance engines overheat or lose coolant in Dubai heat, what to do straight away, and how SHWURX finds the leak.",
      "لماذا ترتفع حرارة المحركات عالية الأداء أو تفقد سائل التبريد في حرارة دبي، وماذا تفعل فوراً، وكيف تجد شوركس التسرب.",
    ),
    review: null,
  },
  {
    slug: "battery-drain",
    title: t("Battery drain and electrical warnings", "تفريغ البطارية وتحذيرات الكهرباء"),
    summary: t(
      "Luxury cars run dozens of control units that stay partly awake after you lock them. If one does not go to sleep, or the battery is weak, the car can fail to start and show unrelated warnings. Heat also shortens battery life in the UAE.",
      "تحتوي السيارات الفاخرة على عشرات وحدات التحكم التي يبقى بعضها نشطاً بعد القفل. إذا لم تدخل إحداها وضع السكون أو كانت البطارية ضعيفة، قد لا تعمل السيارة وتظهر تحذيرات غير مرتبطة. كما أن الحرارة تقصّر عمر البطارية في الإمارات.",
    ),
    symptoms: [
      t("Car will not start after standing a day or two", "السيارة لا تعمل بعد الوقوف يوماً أو يومين"),
      t("Several unrelated warnings at once", "عدة تحذيرات غير مرتبطة في وقت واحد"),
      t("Start-stop not working or 'battery low' messages", "نظام التشغيل والإيقاف لا يعمل أو رسائل ضعف البطارية"),
    ],
    causes: [
      cause("c1", "Aged battery", "بطارية قديمة", "Heat speeds up internal wear, so batteries often last less than in cooler climates.", "الحرارة تسرّع التآكل الداخلي، فتدوم البطاريات عادة أقل من المناخات الباردة."),
      cause("c2", "Module not sleeping", "وحدة لا تدخل وضع السكون", "A faulty module or aftermarket accessory keeps the network awake and drains the battery.", "وحدة معطلة أو ملحق غير أصلي يبقي الشبكة نشطة ويفرغ البطارية."),
      cause("c3", "Battery not registered", "البطارية غير مسجلة", "Many luxury cars must be told when a new battery is fitted so charging is adjusted correctly.", "كثير من السيارات الفاخرة تحتاج تسجيل البطارية الجديدة لضبط الشحن بشكل صحيح."),
    ],
    process: [
      t("Test the battery and charging system under load", "نختبر البطارية ونظام الشحن تحت الحمل"),
      t("Measure sleep current and find the circuit that stays awake", "نقيس التيار أثناء السكون ونحدد الدائرة التي تبقى نشطة"),
      t("Register and code a new battery when one is fitted", "نسجل ونبرمج البطارية الجديدة عند تركيبها"),
    ],
    safety: t(
      "Jump-starting a luxury car incorrectly can damage modules. Use the maker's jump points and never connect directly to the battery if it sits under a seat or in the boot with a dedicated terminal.",
      "تشغيل السيارة الفاخرة بالأسلاك بطريقة خاطئة قد يضر بالوحدات. استخدم نقاط التوصيل المحددة من الشركة.",
    ),
    serviceSlugs: ["diagnostics", "online-programming"],
    brandSlugs: LUXURY,
    faqs: [
      faq("f1", "Why does a new battery need coding?", "لماذا تحتاج البطارية الجديدة إلى برمجة؟", "The car adjusts charging to the battery's age and type. Without registration it may overcharge the new battery and shorten its life.", "تضبط السيارة الشحن حسب عمر البطارية ونوعها. بدون التسجيل قد تشحن البطارية الجديدة بشكل زائد فيقصر عمرها."),
    ],
    seo: seo(
      "Luxury Car Battery Drain & Electrical Faults in Dubai",
      "تفريغ بطارية السيارات الفاخرة وأعطال الكهرباء في دبي",
      "Why luxury cars drain their batteries or show many warnings at once, and how SHWURX measures sleep current and codes new batteries.",
      "لماذا تفرغ بطاريات السيارات الفاخرة أو تظهر تحذيرات كثيرة معاً، وكيف تقيس شوركس تيار السكون وتبرمج البطاريات الجديدة.",
    ),
    review: null,
  },
  {
    slug: "brake-warning",
    title: t("Brake warning and brake noise", "تحذير الفرامل وأصوات الفرامل"),
    summary: t(
      "Luxury and performance cars use wear sensors, large multi-piston calipers and sometimes carbon-ceramic discs. A brake warning may mean worn pads, low fluid or a sensor fault. Noise and vibration can point to discs, pads or calipers. Brakes are safety-critical, so we always inspect before advising.",
      "تستخدم السيارات الفاخرة والرياضية حساسات تآكل وكاليبرات كبيرة متعددة المكابس وأحياناً أقراص كربون سيراميك. قد يعني تحذير الفرامل تآكل الفحمات أو انخفاض السائل أو عطل حساس. الأصوات والاهتزاز قد تشير إلى الأقراص أو الفحمات أو الكاليبرات. الفرامل عنصر أمان أساسي، لذا نفحص دائماً قبل تقديم النصيحة.",
    ),
    symptoms: [
      t("Brake pad or brake fluid warning", "تحذير فحمات الفرامل أو سائل الفرامل"),
      t("Squeal, grinding or scraping when braking", "صرير أو طحن أو احتكاك عند الفرملة"),
      t("Steering wheel vibration when slowing from speed", "اهتزاز المقود عند التباطؤ من سرعة عالية"),
      t("Soft or long brake pedal", "دواسة فرامل لينة أو طويلة"),
    ],
    causes: [
      cause("c1", "Worn pads and sensors", "فحمات وحساسات متآكلة", "Wear sensors are designed to trigger before pads are fully worn, and are usually replaced with the pads.", "حساسات التآكل مصممة لتعمل قبل انتهاء الفحمات، وعادة تُستبدل معها."),
      cause("c2", "Disc condition", "حالة الأقراص", "Uneven pad deposits or worn discs cause vibration. Carbon-ceramic discs are checked by weight and visual inspection, not thickness alone.", "ترسبات الفحمات غير المتساوية أو الأقراص المتآكلة تسبب الاهتزاز. أقراص الكربون سيراميك تُفحص بالوزن والفحص البصري وليس بالسماكة فقط."),
      cause("c3", "Fluid", "سائل الفرامل", "Brake fluid absorbs moisture over time, which lowers its boiling point.", "يمتص سائل الفرامل الرطوبة مع الوقت مما يخفض درجة غليانه."),
    ],
    process: [
      t("Measure pads, discs and fluid condition at every wheel", "نقيس الفحمات والأقراص وحالة السائل عند كل عجلة"),
      t("Check calipers for sticking and even wear", "نفحص الكاليبرات للتأكد من عدم الالتصاق ومن التآكل المتساوي"),
      t("Use the diagnostic tool to retract electronic parking brakes safely", "نستخدم جهاز التشخيص لفك فرامل الانتظار الإلكترونية بأمان"),
    ],
    safety: t(
      "A red brake warning, a pedal that sinks or grinding metal noise means the car should not be driven until inspected.",
      "تحذير الفرامل الأحمر أو دواسة تنخفض أو صوت احتكاك معدني يعني عدم قيادة السيارة حتى يتم فحصها.",
    ),
    serviceSlugs: ["mechanical-repair", "diagnostics"],
    brandSlugs: LUXURY,
    faqs: [
      faq("f1", "Do carbon-ceramic brakes need changing often?", "هل تحتاج فرامل الكربون سيراميك لتغيير متكرر؟", "They usually last much longer than steel discs in road use, but they are checked differently. We inspect them to the maker's wear limits.", "عادة تدوم أطول بكثير من الأقراص الحديدية في القيادة العادية، لكن فحصها مختلف. نفحصها حسب حدود التآكل التي تحددها الشركة."),
    ],
    seo: seo(
      "Luxury Car Brake Warning & Brake Noise in Dubai",
      "تحذير وأصوات الفرامل في السيارات الفاخرة في دبي",
      "What brake warnings, squeal and vibration mean on luxury and performance cars, including carbon-ceramic brakes, and how SHWURX inspects them.",
      "ماذا تعني تحذيرات الفرامل والصرير والاهتزاز في السيارات الفاخرة والرياضية بما فيها فرامل الكربون سيراميك، وكيف تفحصها شوركس.",
    ),
    review: null,
  },
]
