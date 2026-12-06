#!/usr/bin/env python3
"""يحرس مكتبة النصوص التي يجيب منها «المساعد» (data/corpus/): لا يدخلها نص مشوَّه أو ناقص.

يُشغَّل بعد python3 tools/build_corpus.py --write (المكتبة ملتزمة في المستودع، فيكفي تشغيله وحده):
  • كل قانون في الفهرس له ملفه، وعدد مواده كما في الفهرس، ولا تتكرر أرقامه.
  • لا حرف بلا مقابل (�)، ولا أشكال العرض العربية (ﺍﻟﻤﺤﻜﻤﺔ)، ولا بقايا البناء الداخلية (علامات الحواشي والأسطر العريضة).
  • لا قلب لحروف الأربطة الذي يقع فيه pdftotext («املحكمة»، «اإلدارة»).
  • تغطية المواد التي يستشهد بها بنك الأسئلة ≥ 95٪ لكل قانون استُشهد بعشر مواد منه فأكثر.
  • نصوص مواد معروفة كما هي حرفياً (عينات من قوانين مختلفة ومصادر مختلفة).
"""
import json, re, sys, pathlib, collections

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_corpus as BC  # noqa: E402

CORPUS = ROOT / "data" / "corpus"
fails = []


def ok(cond, msg):
    if not cond:
        fails.append(msg)
        print("✗", msg)


idx = json.loads((CORPUS / "index.json").read_text(encoding="utf-8"))
laws = {m["slug"]: m for m in idx["laws"]}
ok(len(laws) >= 60, f"المكتبة تضم {len(laws)} قانوناً فقط")
for e in idx["excluded"]:
    ok(e.get("why"), f"{e['slug']}: استُبعد دون سبب")
    ok(not (CORPUS / f"{e['slug']}.json").exists(), f"{e['slug']}: مستبعد وملفه موجود")

PRES = re.compile(r"[ﭐ-﷿ﹰ-﻿]")
SWAP = re.compile(r"(?<![؀-ۿ])ا[محجخ]ل[؀-ۿ]{2,}|اإل|(?<![؀-ۿ])إصالح")
data = {}
total = 0
for slug, meta in laws.items():
    f = CORPUS / f"{slug}.json"
    ok(f.exists(), f"{slug}: ملف المكتبة غير موجود")
    if not f.exists():
        continue
    d = json.loads(f.read_text(encoding="utf-8"))
    data[slug] = d
    items = d["items"]
    total += len(items)
    ok(len(items) == meta["articles"], f"{slug}: {len(items)} مادة والفهرس يقول {meta['articles']}")
    ok(len(items) >= 5, f"{slug}: أقل من خمس مواد")
    labels = collections.Counter(a["label"] for a in items)
    dup = [l for l, c in labels.items() if c > 1]
    ok(not dup, f"{slug}: أرقام مكررة {dup[:5]}")
    ok(meta.get("title") and meta.get("word") in ("المادة", "الفصل"), f"{slug}: بيانات القانون ناقصة")
    ok(meta.get("match"), f"{slug}: بلا صيغة تعرّف ذكره في سؤال المستخدم")
    try:
        re.compile(meta.get("match") or "x")
    except re.error as e:
        ok(False, f"{slug}: صيغة التعرّف غير صالحة ({e})")
    toks = 0
    swaps = 0
    for a in items:
        t = a["text"]
        toks += len(t.split())
        swaps += len(SWAP.findall(t))
        for bad, why in (("�", "حرف بلا مقابل"), ("\u0001", "بادئة سطر عريض"), ("⟦", "علامة حاشية")):
            ok(bad not in t and bad not in a.get("path", ""), f"{slug} {a['label']}: {why}")
        ok(not PRES.search(t), f"{slug} {a['label']}: أشكال عرض عربية في النص")
        ok(len(t) <= 12000, f"{slug} {a['label']}: نص طوله {len(t)} (عناوين ضائعة؟)")
        for n in a.get("notes", []):
            ok(isinstance(n, str) and n.strip() and "⟦" not in n, f"{slug} {a['label']}: حاشية فارغة أو معطوبة")
    ok(swaps <= max(3, toks // 5000), f"{slug}: {swaps} كلمة بحروف أربطة مقلوبة")

ok(total >= 11350, f"مجموع المواد {total} فقط")  # 10452 في v8.5، و11398 في v8.6

# تغطية مراجع البنك
refs = BC.bank_refs()
for slug, d in data.items():
    cited = refs.get(slug, collections.Counter())
    if len(cited) < 10:
        continue
    have = {a["n"] for a in d["items"]}
    miss = sorted(n for n in cited if n not in have)
    cov = 1 - len(miss) / len(cited)
    ok(cov >= 0.95, f"{slug}: تغطية مراجع البنك {cov:.1%} (ينقص {miss[:8]})")

# عينات حرفية
SPOT = [
    ("constitution", "1", "نظام الحكم بالمغرب نظام ملكية دستورية، ديمقراطية برلمانية واجتماعية."),
    ("constitution", "180", "ينسخ نص الدستور المراجع"),
    ("family", "4", "الزواج ميثاق تراض وترابط شرعي بين رجل وامرأة على وجه الدوام"),
    ("family", "400", "يرجع فيه إلى المذهب المالكي"),
    ("doc", "1", "تنشأ الالتزامات عن الاتفاقات والتصريحات الأخرى المعبرة عن الإرادة"),
    ("doc", "106-2", "منتوج"),
    ("criminal", "1", "يحدد التشريع الجنائي أفعال الإنسان التي يعدها جرائم"),
    ("criminal", "2", "لا يسوغ لأحد أن يعتذر بجهل التشريع الجنائي."),
    ("commerce", "1", "ينظم هذا القانون القواعد المتعلقة بالأعمال التجارية والتجار."),
    ("labour", "1", "تسري أحكام هذا القانون على الأشخاص المرتبطين بعقد شغل"),
    ("criminal_proc", "175", "الاعتقال الاحتياطي تدبير استثنائي"),
    ("criminal_proc", "383-9", "إذا لم يحترم قاضي القرب اختصاصه النوعي أو القيمي"),
    ("civil_proc", "1", "تسهر المحاكم على حسن سير العدالة"),
    ("awqaf", "1", "الوقف هو كل مال حبس أصله بصفة مؤبدة أو مؤقتة"),
    ("adoul", "1", "العدل مساعد للقضاء، يمارس مهنة حرة"),
    ("domestic_work", "7", "يمنع تسخير العاملة أو العامل المنزلي لأداء الشغل قهرا أو جبرا."),
    ("strike", "1", "الإضراب حق يضمنه الدستور"),
    # v8.3: نصوص عقارية مرفوعة؛ اثنان منها أعيد بناء طبقة نصهما (tools/fix_tounicode.py)
    ("ancfcc", "1", 'تحدث تحت اسم "الوكالة الوطنية للمحافظة العقارية والمسح العقاري والخرائطية" مؤسسة عمومية'),
    ("registry_digital", "32", "الالتزام بالاستعمال الشخصي للحساب الخاص بكل مهني"),
    ("registry_proc", "13", "يسلم المحافظ على الأملاك العقارية نظير الرسم العقاري"),
    ("registry_fees", "1", "2 - وجيبة بحسب القيمة: 0,5 %؛"),
    ("registry_fees", "1", "من 250.001 درهم إلى 5.000.000 درهم: 1,5 %؛"),
    ("urbanism", "42", "يجوز فرض الحصول على رخصة البناء خارج الدوائر المنصوص عليها في المادة 40 أعلاه"),
    # ج.ر 7526 (16 يوليوز 2026): تُحذف المواد المتجاوزة وحدها، وتبقى جاراتها
    ("real_rights", "3", "فإنه يعمل بقواعد الترجيح بين الأدلة"),
    ("real_rights", "317", "تحكم المحكمة بقسمة العقار المشاع قسمة عينية كلما كانت هذه القسمة ممكنة"),
    ("doc", "618-3 مكرر", "يجب أن يتضمن عقد البيع الابتدائي على الخصوص البيانات التالية"),
    ("labour", "192", "جاز تمديد مدة الشغل العادية"),
    # v8.4: قوانين رفعها المؤلف في 5 دجنبر 2026، والمواد التي غيّرها نص لاحق بصيغتها النافذة
    ("companies_other", "71", "في حالة شغور منصب المسير لأي سبب كان، الدعوة إلى عقد جمعية عامة للشركة لتعيين مسير لها."),
    ("companies_other", "85", "عند وفاة الشريك الوحيد يمكن لأحد الورثة"),
    ("sa", "1", "شركة المساهمة شركة تجارية بحسب شكلها وكيفما كان غرضها."),
    ("sa", "268", "ولأزواجهم ولأبنائهم القاصرين غير المأذونين"),          # «لا» المركبة وهمزتها بعد إصلاح خريطة الخط
    ("regions", "128", "«الشركة الجهوية لتنفيذ المشاريع»"),
    ("regions", "188", "- 5% من حصيلة الضريبة على الشركات؛"),
    ("expropriation", "62", "تطلب الإدارة المعنية من المحكمة الابتدائية الإدارية"),
    ("istirjaa", "1", "تنقل إلى الدولة ابتداء من تاريخ نشر ظهيرنا الشريف هذا ملكية العقارات الفلاحية"),
    ("procurement", "44", "P = [E + (مجموع العروض المالية ÷ عدد العروض المالية)] ÷ 2"),
    ("prisons", "38", "يفصل المعتقلون الاحتياطيون والمؤقتون عن المدانين."),
    ("alt_penalties", "1", "تتولى الإدارة المكلفة بالسجون تتبع تنفيذ العقوبات البديلة"),
    # v8.5: الدفعة الثانية (5 دجنبر 2026)
    ("insurance", "64-5", "خلال الستين (60) يوما الموالية لحدوثها"),           # القانون 43.24 (ج.ر 7328)
    ("insurance", "1", "يراد بما يلي في مدلول هذا القانون:"),                  # ملاحظة «(عدلت أو تممت…)» صارت حاشية
    ("provinces", "1", "طبقا لأحكام الفصل 146 من الدستور، يحدد هذا القانون التنظيمي"),
    ("communes", "94", "يقوم رئيس مجلس الجماعة بتنفيذ مداولات المجلس ومقرراته"),    # ساقطة من التجميعة، من ج.ر 6380
    ("communes", "95", "يمارس رئيس مجلس الجماعة، بعد مداولات المجلس، السلطة التنظيمية"),
    ("communes", "92", "• المالية والجبايات والأملاك الجماعية:\n- الميزانية؛"),   # سطور بترتيبها المرئي (bidi_ends)
    ("deconcentration", "45", "سنوات يبتدئ من تاريخ دخول هذا المرسوم حيز التنفيذ."),
    ("public_services", "2", "- الهيئات المكلفة بمهام المرفق العام: كل شخص اعتباري"),
    ("experts", "22", "«أقسم بالله العظيم أن أقوم بمهام الخبرة بنزاهة وإخلاص، وأن أنجزها بدقة وأمانة، وأن أبدي رأيي"),
    ("experts", "74", "مقتضيات القانون رقم 45.00 المتعلق بالخبراء القضائيين"),
    ("adoul", "15", "«أقسم بالله العظيم أن أؤدي بكل تجرد وأمانة وإخلاص المهام المنوطة بي، وأن أحافظ على أسرار المهنة وأصون شرفها، وأن أسلك"),
    ("unconstitutionality", "2", "أ) القانون الذي يدفع أحد أطراف الدعوى بعدم دستوريته:"),
    # القانون 87.21 (ج.ر 7533): المواد المعوَّضة والمضافة بنصها الجديد، وأرقام الإحالة بترتيبها (127-5 لا 5-127)
    ("credit", "113", "لا تخضع مؤسسات الائتمان للأحكام الواردة في الأقسام الأول والثاني والثالث والرابع من الكتاب الخامس"),
    ("credit", "113-3", "عندما يتبين لبنك المغرب:"),
    ("credit", "127-2", "تخضع مؤسسة الائتمان لافتحاص من لدن هيئة التسوية المنصوص عليها في المادة 127-5 أدناه"),
    ("credit", "127-6", "يرأس هيئة التسوية والي بنك المغرب أو من يمثله."),
    ("credit", "136-1", "عند استيفاء الشروط المنصوص عليها في المادتين 127-2 و 127-3 أعلاه"),
    # القانون 103.13 منقولاً من صور ج.ر 6655: مواده المستقلة وحدها (2-8 غيّرت القانون الجنائي والمسطرة الجنائية)
    ("violence_women", "1", "العنف ضد المرأة: كل فعل مادي أو معنوي أو امتناع أساسه التمييز بسبب الجنس"),
    ("violence_women", "15", "تحدث لجنة محلية للتكفل بالنساء ضحايا العنف على مستوى الدائرة القضائية لكل محكمة ابتدائية"),
    ("urban_agencies", "12", "أ) في باب الموارد:"),
    ("urban_agencies", "24", "يدخل هذا القانون حيز التنفيذ فور تعيين المدير العام للوكالة وانعقاد مجلسها الإداري."),
    # v8.6: الدفعة الثالثة (5 دجنبر 2026) — نشرات Word لبوابة عدالة، وج.ر 5404 بعمودين، والمرسوم 2.19.973 منقولاً من صور ج.ر 6849
    ("kafala", "1", "يعتبر مهملا الطفل من كلا الجنسين"),
    ("kafala", "30", "التي يرتكبونها في حق الأولاد"),
    ("work_accidents", "3", "تعتبر حادثة شغل كل حادثة، كيفما كان سببها يترتب عنها ضرر"),
    ("work_accidents", "173", "تعديلاتهما"),
    ("simplification", "25", "يجب على الإدارات أن تقوم برقمنة المساطر والإجراءات"),
    ("lawyers", "1", "المحاماة مهنة حرة ومستقلة"),
    ("lawyers", "85", "من لدنهم"),
    ("lawyers", "146", "ينسخ ابتداء من تاريخ دخول هذا القانون حيز التنفيذ القانون رقم 28.08"),
    ("notaries", "1", "التوثيق مهنة حرة تمارس وفق الشروط وحسب الاختصاصات المقررة في هذا القانون"),
    ("notaries", "108", "التي تجرى فيها الانتخابات"),
    ("industrial_property", "4-1", "يمارس مستشار الملكية الصناعية مهنة تقديم خدمات اعتيادية"),
    ("industrial_property", "148-3", "المنصوص عليه في المادة 148-2 أعلاه"),
    ("industrial_property", "176-5", "ولا يمكن بأي حال من الأحوال أن يرخص بتصدير هذه السلع"),
    ("rent_to_own", "2", "يعتبر الإيجار المفضي إلى تملك العقار كل عقد بيع"),
    ("rent_to_own", "20", "المسترجعة"),
    ("reasoning", "1", "بتعليل قراراتها الإدارية الفردية السلبية"),
    ("delegated_management", "2", "يعتبر التدبير المفوض عقدا يفوض بموجبه شخص معنوي خاضع للقانون العام"),
    ("delegated_management", "30", "- منظام يحدد الهياكل التنظيمية للتدبير"),
    ("collective_lands", "6", "يحدد عدد نواب الجماعة السلالية في فرد واحد كحد أدنى وأحد عشر فردا كحد أقصى"),
]
# مواد غيّرها أو نسخها نص لاحق ليس بين أيدينا: لا تدخل المكتبة (لا نص متجاوز)
for slug, gone in (("urbanism", ["40", "41", "55", "64", "80"]), ("registry_proc", ["12", "26"]), ("registry_digital", ["16"]),
                   ("real_rights", ["4"]), ("copropriety", ["12"]), ("doc", ["618-3", "618-17"]), ("labour", ["193"]),
                   ("credit", ["52", "79", "89", "121", "125", "127", "130", "132", "145"]),
                   ("commerce", ["240", "316", "325", "328"]), ("companies_other", ["1", "2"]),
                   ("sa", ["12", "39", "130", "245", "300", "301", "302", "425", "440"]), ("procurement", ["23"]),
                   ("proximity_courts", ["4", "5", "7", "13"]), ("awqaf", ["13", "27", "64", "143"]), ("civil_status", ["35"]),
                   ("kafala", ["19"])):
    have = {x["n"] for x in data.get(slug, {}).get("items", [])}
    ok(have and not (set(gone) & have), f"{slug}: مواد متجاوزة في المكتبة {sorted(set(gone) & have)}")
# والقانون الذي صدر تعديله بعد تاريخ صيغته يحمل التنبيه (يظهر مع كل جواب من مواده)
for slug, by in (("real_rights", "041.25"), ("copropriety", "041.25"), ("doc", "041.25"), ("credit", "87.21"),
                 ("sa", "19.20"), ("sa", "96.21"), ("companies_other", "19.20"), ("procurement", "القرار 441.26")):
    ok(any(x.get("law") == by for x in laws.get(slug, {}).get("stale") or []), f"{slug}: لا تنبيه بالقانون {by}")
# والتعديل الذي دُمج نصه في المكتبة («merged» في data/laws.json) لا ينبّه
for slug, by in (("companies_other", "44.24"), ("companies_other", "45.24"), ("regions", "القانون التنظيمي 031.26"),
                 ("expropriation", "58.25"), ("istirjaa", "62.19"), ("insurance", "43.24")):
    ok(slug in laws and not any(x.get("law") == by for x in laws[slug].get("stale") or []), f"{slug}: تنبيه بالقانون {by} وقد دُمج نصه")
# نشرات Microsoft Uighur (17.95 و5.96): لا تسقط ألف «لا» المركبة ولا تنفصل عن كلمتها
for slug in ("sa", "companies_other"):
    t = "\n".join(a["text"] for a in data.get(slug, {}).get("items", []))
    bad = re.findall(r"(?<![؀-ۿ])(?:ل سيما|إلا (?:ساسي|غيار|حوال|سهم|عمال|رباح))(?![؀-ۿ])", t)
    ok(t and not bad, f"{slug}: «لا» المركبة ساقطة أو منفصلة ({bad[:3]})")
# القانون المنسوخ كله (المادة 644 من 58.25) خارج المكتبة، وسبب استبعاده النسخ
for slug in ("admin_courts", "admin_appeal"):
    e = next((x for x in idx["excluded"] if x["slug"] == slug), None)
    ok(slug not in laws and e and any("58.25" in w for w in e["why"]), f"{slug}: منسوخ بالقانون 58.25 وما زال في المكتبة")
for slug, n, snippet in SPOT:
    d = data.get(slug)
    a = d and next((x for x in d["items"] if x["n"] == n), None)
    ok(a is not None, f"{slug}: المادة {n} غير موجودة")
    if a:
        ok(snippet in a["text"], f"{slug} {a['label']}: لا يتضمن «{snippet}» — بدايته: «{a['text'][:90]}»")

# v8.5: ظهير القانون الذي يلي في العدد نفسه لا يلتحق بآخر مادة (adoul 204 ضمّ القانون 01.24 كله في v8.4)، ولا علامة الناشر المائية
for slug, n, bad in (("adoul", "204", "الخبراء القضائيين"), ("experts", "77", "الوكالات الجهوية"), ("public_services", "38", "62.19"),
                     ("unconstitutionality", "31", "المجلس الوطني للصحافة"), ("deconcentration", "48", "الإمضاء")):
    a = next((x for x in data.get(slug, {}).get("items", []) if x["n"] == n), None)
    ok(a is not None and bad not in a["text"], f"{slug} {n}: التحق بها نص من خارجها («{bad}»)")
for slug in ("regions", "provinces", "communes", "deconcentration"):
    t = "\n".join(a["text"] for a in data.get(slug, {}).get("items", []))
    ok(t and "أرتميس" not in t and "حقوق النشر" not in t, f"{slug}: علامة الناشر المائية في النص")
# حروف خط الجريدة الرسمية 2026 الملتبسة («سن سقوم» = «أن أقوم»، «الشخضي»): تُصحح من pdftotext (pop_align)
for slug in ("adoul", "experts"):
    t = "\n".join(a["text"] for a in data.get(slug, {}).get("items", []))
    bad = re.findall(r"(?<![؀-ۿ])(?:سن(?! (?:الرشد|التمييز))|سقوم|سؤدي|وسمانة|سحافظ|الشخضي|الضيء|وسعضائها|سولئك)(?![؀-ۿ])", t)
    ok(t and not bad, f"{slug}: حروف ملتبسة باقية ({bad[:5]})")
# القانون الذي لم يدخل حيز التنفيذ: عنوانه وحاشية كل مادة تقول ذلك
for slug in ("unconstitutionality", "urban_agencies"):
    ok(all("حيز التنفيذ" in (a.get("notes") or [""])[0] for a in data.get(slug, {}).get("items", [])) and data.get(slug),
       f"{slug}: لا تنبيه في حاشية كل مادة بأن نفاذه مؤجل أو معلق")
u = data.get("unconstitutionality", {})
ok("2028" in laws.get("unconstitutionality", {}).get("title", "") and all("لم يدخل" in (a.get("notes") or [""])[0] for a in u.get("items", [])),
   "unconstitutionality: لا تنبيه بأنه لم يدخل حيز التنفيذ")
# المواد التي أضافها القانون 87.21 كلها في المكتبة بحاشية تذكره، ومسار الباب الثاني باسمه الجديد
cr = {a["n"]: a for a in data.get("credit", {}).get("items", [])}
added = ["113-%d" % i for i in range(1, 5)] + ["114-1", "114-2"] + ["127-%d" % i for i in range(1, 30)] + ["136-1"]
ok(all(n in cr and "87.21" in " ".join(cr[n].get("notes") or []) for n in added + ["113", "118", "136", "139"]),
   "credit: مادة أضافها القانون 87.21 أو عوّضها غائبة أو بلا حاشية")
ok(all("معالجة صعوبات مؤسسات الائتمان" in cr[n]["path"] for n in ("113", "119", "127-1") if n in cr) and
   not any("الحترازية" in a["path"] or re.search(r"(?<![\d-])\d{1,2}-1(?:13|27)(?!\d)", a["text"]) for a in cr.values()),
   "credit: عناوين 87.21 أو أرقام الإحالة المقلوبة")
vw = {a["n"] for a in data.get("violence_women", {}).get("items", [])}
ok(vw == {"1"} | {str(i) for i in range(9, 19)}, f"violence_women: المواد {sorted(vw)} (المنتظر 1 و9-18)")
# القانون 45.00 منسوخ بالقانون 01.24: لا يدخل المكتبة؛ وكذلك 28.08 (المحاماة) بالقانون 66.23
ok(not any("45.00" in m.get("key", "") for m in laws.values()), "القانون 45.00 المنسوخ في المكتبة")
ok(not any("28.08" in m.get("key", "") for m in laws.values()), "القانون 28.08 المنسوخ في المكتبة")

# v8.6: 66.23 نافذ إلا المادتين 12 و39 والبند 11 من المادة 121 (المادة 146): حاشية كل منها تقول ذلك، ولا حاشية كهذه في غيرها
lw = {a["n"]: a for a in data.get("lawyers", {}).get("items", [])}
ok(lw and all("حيز التنفيذ" in (lw[n].get("notes") or [""])[0] for n in ("12", "39", "121"))
   and not any("النصوص التنظيمية اللازمة" in " ".join(a.get("notes") or []) for n, a in lw.items() if n not in ("12", "39", "121")),
   "lawyers: تنبيه النفاذ المعلق في غير موضعه")
# 17.97: المواد المضافة بالأصل ثم الفرع (4-1…4-11، 14-1…14-4، 148-1…148-5، 176-1…176-8)، ولا إحالة بالنقطة، ولا نص مرسوم في المتن أو الحواشي
ip = {a["n"]: a for a in data.get("industrial_property", {}).get("items", [])}
want = [f"4-{i}" for i in range(1, 12)] + [f"14-{i}" for i in range(1, 5)] + [f"148-{i}" for i in range(1, 6)] + [f"176-{i}" for i in range(1, 9)]
ok(ip and all(n in ip for n in want) and all(str(i) in ip for i in range(1, 240)), "industrial_property: مواد ناقصة أو مقلوبة الترقيم")
ip_t = "\n".join(a["text"] + " ".join(a.get("notes") or []) for a in ip.values())
ok(ip and not re.search(r"(?:المادة|المادتين|المواد) \d{1,2}\.\d{1,3}(?![\d.])", ip_t) and "لأجل تطبيق أحكام" not in ip_t,
   "industrial_property: إحالة بالنقطة أو نص المرسوم التطبيقي باقٍ")
ok(ip and "الباب الخامس" in ip.get("148-3", {}).get("path", "") and "الباب الثامن" in ip.get("201", {}).get("path", ""),
   "industrial_property: عناوين الأبواب (صور في الملف) غائبة عن المسار")
# حواشي نشرات بوابة عدالة: إحالة على المرسوم دون نقل نصه، ولا رقم صفحة في آخرها
for slug in ("notaries", "work_accidents", "rent_to_own", "kafala", "lawyers", "reasoning", "industrial_property"):
    ns = [x for a in data.get(slug, {}).get("items", []) for x in a.get("notes") or []]
    ok(not any(re.search(r"[.؛:،)]\s*(?:المادة|الفصل)\s+(?:\d|الأول)", x) or re.search(r"-\s*\d{1,3}\s*-\s*$", x) for x in ns),
       f"{slug}: حاشية فيها نص منقول أو رقم صفحة")
# المرسوم 2.19.973 منقولاً من الصور: المواد 1-53 كاملة
cl = {a["n"] for a in data.get("collective_lands", {}).get("items", [])}
ok(cl == {str(i) for i in range(1, 54)}, f"collective_lands: {len(cl)} مادة (المنتظر 53)")

# مادة منسوخة: نصها فارغ، وحاشيتها تقول إنها نُسخت (فلا يعرضها المساعد نصاً نافذاً)
c132 = next((x for x in data.get("commerce", {}).get("items", []) if x["n"] == "132"), None)
ok(c132 is not None and not c132["text"] and any("نسخ" in n for n in c132.get("notes", [])), "commerce 132: المادة المنسوخة بلا حاشية النسخ")

if fails:
    print(f"\n✗ {len(fails)} فحصاً فشل في مكتبة النصوص")
    sys.exit(1)
print(f"✓ مكتبة النصوص: {len(data)} قانوناً، {total} مادة، تغطية البنك وعينات النص سليمة")
