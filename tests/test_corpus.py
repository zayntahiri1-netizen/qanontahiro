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
ok(len(laws) >= 230, f"المكتبة تضم {len(laws)} قانوناً فقط")   # 60 في v8.6، و85 في v8.13، و171 في v8.14، و230 في دفعته الثانية
# v8.14: اسم القانون حروف لاتينية صغيرة وشرطة سفلية فقط: الخادم يرفض غيره (qt_law_load: ^[a-z_]{2,40}$) فيتوقف النشر عند «5ب»
for slug in laws:
    ok(re.fullmatch(r"[a-z_]{2,40}", slug), f"{slug}: اسم لا يقبله الخادم (qt_law_load يقبل [a-z_] فقط، بين 2 و40 حرفاً)")
for e in idx["excluded"]:
    ok(e.get("why"), f"{e['slug']}: استُبعد دون سبب")
    ok(not (CORPUS / f"{e['slug']}.json").exists(), f"{e['slug']}: مستبعد وملفه موجود")

PRES = re.compile(r"[ﭐ-﷿ﹰ-﻿]")
SWAP = re.compile(r"(?<![؀-ۿ])ا[محجخ]ل[؀-ۿ]{2,}|اإل|(?<![؀-ۿ])إصالح")
data = {}
total = 0
MIN = {s[1]: s[6].get("min_articles", 5) for s in BC.SOURCES}     # v8.14: مراسيم قصيرة (الحد الأدنى للأجر: 4 مواد) عددها صريح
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
    ok(len(items) >= MIN.get(slug, 5), f"{slug}: أقل من {MIN.get(slug, 5)} مواد")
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

ok(total >= 19199, f"مجموع المواد {total} فقط")  # 10452 في v8.5، و11398 في v8.6، و11402 في v8.9 (القانون 041.25)، و14096 في v8.13، و16852 في v8.14، و19199 في دفعته الثانية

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
# (v8.13: عادت labour 193 وcommerce 240 و316 و325 وawqaf 13 و27 و64 و143 وcivil_status 35 وkafala 19 بنصوصها النافذة — تُفحص أدناه)
# (v8.14، الدفعة الثانية: عادت urbanism 40 و41 و55 والباب الرابع بنص 66.12، وregistry_proc 12 و26 بنص 2.21.605 — تُفحص في كتلتها)
for slug, gone in (("registry_digital", ["16"]),
                   ("credit", ["52", "79", "89", "121", "125", "127", "130", "132", "145"]),
                   ("companies_other", ["1", "2"]),
                   ("sa", ["12", "39", "130", "245", "300", "301", "302", "425", "440"]), ("procurement", ["23"]),
                   ("proximity_courts", ["4", "5", "7", "13"])):
    # (v8.14: عادت مواد 27.11 و29.11 التي حذفها v8.13 بصيغتها بعد 53.25 و54.25 — تُفحص في كتلة v8.14)
    have = {x["n"] for x in data.get(slug, {}).get("items", [])}
    ok(have and not (set(gone) & have), f"{slug}: مواد متجاوزة في المكتبة {sorted(set(gone) & have)}")
# والقانون الذي صدر تعديله بعد تاريخ صيغته يحمل التنبيه (يظهر مع كل جواب من مواده)
for slug, by in (("credit", "87.21"), ("sa", "19.20"), ("sa", "96.21"), ("companies_other", "19.20"), ("procurement", "القرار 441.26")):
    ok(any(x.get("law") == by for x in laws.get(slug, {}).get("stale") or []), f"{slug}: لا تنبيه بالقانون {by}")
# والتعديل الذي دُمج نصه في المكتبة («merged» في data/laws.json) لا ينبّه
for slug, by in (("companies_other", "44.24"), ("companies_other", "45.24"), ("regions", "القانون التنظيمي 031.26"),
                 ("expropriation", "58.25"), ("istirjaa", "62.19"), ("insurance", "43.24"),
                 ("real_rights", "041.25"), ("copropriety", "041.25"), ("doc", "041.25"), ("rent_to_own", "041.25"),
                 ("commerce", "71.24"), ("commerce", "69.21"), ("labour", "032.26"), ("kafala", "050.26"), ("civil_status", "16.25"),
                 ("collective_lands", "2.25.540"), ("money_laundering", "12.18"),
                 ("house_reps", "53.25"), ("parties", "54.25"), ("road_victims", "70.24"), ("constitutional_court", "36.24")):
    ok(slug in laws and not any(x.get("law") == by for x in laws[slug].get("stale") or []), f"{slug}: تنبيه بالقانون {by} وقد دُمج نصه")
# v8.9 — القانون 041.25 (ج.ر 7526، 16 يوليو 2026) بنص الجريدة: المحرر الرسمي وحده، ولا أثر للمحرر الثابت التاريخ في المواد التي غيّرها
ART = {slug: {a["n"]: a for a in data.get(slug, {}).get("items", [])} for slug in ("real_rights", "copropriety", "doc", "rent_to_own")}
for slug, n, want in (
        ("real_rights", "4", "يجب أن تحرر - تحت طائلة البطلان - جميع التصرفات المتعلقة بنقل ملكية العقار أو بإنشاء الحقوق العينية الأخرى، "
                             "أو نقلها أو تعديلها أو إسقاطها والوعد بالبيع العقاري، وكذا الوكالات الخاصة بها بموجب محرر رسمي، "
                             "ما لم ينص مقتضى خاص على خلاف ذلك."),
        ("copropriety", "12", "يجب أن تحرر جميع التصرفات المتعلقة بنقل الملكية المشتركة أو إنشاء حقوق عينية عليها أو نقلها أو تعديلها "
                              "أو إسقاطها بموجب محرر رسمي وذلك تحت طائلة البطلان.\nتستثنى من أحكام هذه المادة العقارات التابعة للملك الخاص للدولة."),
        ("doc", "618-3", "يجب أن يرد عقد البيع الابتدائي للعقار في طور الإنجاز في محرر رسمي وذلك تحت طائلة البطلان."),
        ("rent_to_own", "4", "يجب أن يحرر عقد الإيجار المفضي إلى تملك العقار بموجب محرر رسمي وذلك تحت طائلة البطلان.\n"
                             "يحق للمكتري المتملك الانتفاع من العقار بمجرد إبرام هذا العقد.")):
    a = ART[slug].get(n)
    ok(a is not None and a["text"] == want, f"{slug} {n}: ليس نص القانون 041.25 — «{(a or {}).get('text', '')[:120]}»")
    ok(a is not None and "041.25" in " ".join(a.get("notes") or []), f"{slug} {n}: لا حاشية تذكر القانون 041.25")
d17 = ART["doc"].get("618-17")
ok(d17 is not None and not d17["text"] and any("نُسخ" in x and "041.25" in x and "إلى حين تعويضه" in x for x in d17.get("notes") or []),
   "doc 618-17: الفصل المنسوخ بالقانون 041.25 بلا حاشية النسخ وبقاء نصه التنظيمي")
r317 = (ART["real_rights"].get("317") or {}).get("text", "")
ok("خبير في المسح الطبوغرافي يعين موقع وحدود ومساحة كل نصيب مفرز" in r317
   and "يتعين على الخبير في المسح الطبوغرافي الذي يخلص إلى قابلية العقار المشاع للقسمة العينية" in r317 and "الطوبوغرافي" not in r317,
   f"real_rights 317: ليست بصيغة القانون 041.25 — «{r317[-200:]}»")
# الصيغة المحينة لـ39.08 (16 يوليو 2026): مسار كل مادة فرع شجرتها، وأسطر «جزء…» من النص لا عناوين، وحروف سليمة
for n, end in (("166", "على كل واحد وكل جزء منها."), ("238", "في مقابل تعويض مناسب."), ("323", "الجزء المفرز الذي آل إلى هذا الشريك.")):
    t = (ART["real_rights"].get(n) or {}).get("text", "")
    ok(t.endswith(end), f"real_rights {n}: سقط آخرها «{end}» — «{t[-80:]}»")
for n, part in (("1", "فصل تمهيدي: أحكام عامة"), ("14", "الفصل الأول: نطاق حق الملكية وحمايته"), ("24", "الفرع الأول: الشياع"),
                ("214", "القسم الثالث: في الحجز والبيع الجبري للعقارات"), ("317", "القسم الثاني: القسمة")):
    p = (ART["real_rights"].get(n) or {}).get("path", "")
    ok(part in p, f"real_rights {n}: مسارها «{p}» لا يتضمن «{part}»")
rr = ART["real_rights"].values()
ok(not any("جزء منها" in a["path"] or "الجزء " in a["path"] for a in rr), "real_rights: سطر من نص مادة صار عنوان قسم")
ok(not any("الأراشي" in a["text"] for a in rr), "real_rights: «الأراشي» (ض←ش) في النص")
for slug, n in (("real_rights", "4"), ("copropriety", "12"), ("doc", "618-3"), ("rent_to_own", "4")):
    ok("ثابت التاريخ" not in (ART[slug].get(n) or {}).get("text", "x ثابت التاريخ"), f"{slug} {n}: المحرر الثابت التاريخ ما زال في النص")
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

# ---------------------------------------------------------------- v8.13
# خمسة وعشرون نصاً جديداً، وصيغ محينة لمدونة التجارة (71.24) ومدونة الشغل (2021) ومدونة الأوقاف (2020)، وأربعة نصوص من الجريدة
NEW813 = ["competition", "ppp", "local_tax", "senior_posts", "parties", "house_reps", "local_elections", "house_councillors", "gie",
          "cooperatives", "press", "financial_courts", "social_security", "arbitration", "associations", "accountability", "trust_services",
          "nationality", "military_justice", "road_code", "money_laundering", "motions", "elections_code", "bailiffs"]
# (القانون 50.00 «translators» منسوخ بالقانون 52.23 منذ v8.14، الدفعة الثانية — يُفحص هناك)
# تاريخ الصيغة يُحمَّل إلى عمود date في qt_laws على الخادم: سنة وشهر ويوم دائماً («2026-09» يُسقط تحميل المكتبة كلها)
for slug, meta in laws.items():
    c = meta.get("consolidated")
    ok(c is None or re.fullmatch(r"\d{4}-\d{2}-\d{2}", c), f"{slug}: تاريخ الصيغة «{c}» ليس YYYY-MM-DD")
for slug in NEW813:
    ok(slug in laws, f"{slug}: ليس في المكتبة (v8.13)")
    ok(laws.get(slug, {}).get("consolidated"), f"{slug}: بلا تاريخ الصيغة في data/laws.json")
A = {slug: {a["n"]: a for a in data.get(slug, {}).get("items", [])} for slug in NEW813 + ["commerce", "labour", "awqaf", "kafala", "civil_status", "collective_lands"]}
for slug, n, snippet in (
        ("competition", "1", "يطبق هذا القانون على"), ("ppp", "28-1", ""), ("local_tax", "1", ""), ("senior_posts", "1", ""),
        ("local_elections", "125", "من الجزء الرابع من القسم الأول من هذا القانون التنظيمي."),
        ("house_councillors", "1", "مجلس المستشارين"), ("gie", "1", ""), ("cooperatives", "1", ""), ("press", "1", ""),
        ("financial_courts", "1", ""), ("social_security", "1", ""), ("arbitration", "1", ""), ("associations", "1", "الجمعية"),
        ("accountability", "1", ""), ("trust_services", "1", ""), ("nationality", "1", ""), ("military_justice", "1", ""),
        ("road_code", "1", ""), ("money_laundering", "1", ""), ("motions", "1", ""),
        ("elections_code", "38", "تسري أحكام هذا القسم على تنظيم الاستفتاءات"), ("elections_code", "218", ""), ("bailiffs", "1", ""),
        ("house_reps", "51 مكرر", "أدوات الذكاء الاصطناعي"), ("parties", "63", "المحكمة الابتدائية الإدارية بالرباط"),
        ("commerce", "231-1", "يتعين تحريرها وفق الشكل المحدد بمنشور يصدره والي بنك المغرب"),
        ("commerce", "316", "وبغرامة تتراوح بين 5.000 و20.000 درهم:"), ("commerce", "316", "يترتب عن ذلك عدم تحريك الدعوى العمومية"),
        ("commerce", "325", "لا يحكم بالعقوبات البديلة في الجنح المنصوص عليها في المادة 316 أعلاه."),
        ("commerce", "78-2", "مائة وعشرين (120) يوما"), ("commerce", "392-12", "رهن حساب السندات"),
        ("commerce", "31", "يمسك السجل التجاري المركزي المكتب المغربي للملكية الصناعية والتجارية."),
        ("commerce", "313", "عدة شيكات للوفاء"), ("commerce", "14", "الكتاب الخامس من هذا القانون."),
        ("labour", "193", "وكذا الحراس غير أولئك الذين تربطهم عقود شغل بالمقاولات التي تمارس أعمال الحراسة"),
        ("labour", "277", "الكتاب الثاني من هذا القانون."), ("labour", "386", "الجزء الذي تجوز فيه الحوالة"),
        ("kafala", "19", "يمكن عند الضرورة إصدار الأمر بإلغاء الكفالة دون الاستماع للكافل."),
        ("civil_status", "35", "وقاض يعين من قبل المجلس الأعلى للسلطة القضائية"),
        ("awqaf", "2 مكرر", "تسهر إدارة الأوقاف"), ("awqaf", "159", "اثني عشر عضوا"),
        ("collective_lands", "24", "تتولى سلطة الوصاية إبرام عقود التمليك مع المستفيدين.")):
    a = A.get(slug, {}).get(n)
    ok(a is not None and a["text"] and snippet in a["text"], f"{slug} {n}: لا يتضمن «{snippet}» — «{(a or {}).get('text', '')[:100]}»")
ok("يتحمل المستفيدون من التمليك" not in (A["collective_lands"].get("24") or {}).get("text", "x يتحمل المستفيدون من التمليك"),
   "collective_lands 24: الفقرة التي حذفها المرسوم 2.25.540 ما زالت في النص")
c316 = (A["commerce"].get("316") or {}).get("text", "")
ok("قبول شيك على سبيل الضمان" in c316 and "71.24" in " ".join((A["commerce"].get("316") or {}).get("notes") or []), "commerce 316: ليست بنص الجريدة 7478")
for n in ("132", "358", "437", "328"):
    a = A["commerce"].get(n)
    ok(a is not None and not a["text"] and any("نسخ" in x for x in a.get("notes") or []), f"commerce {n}: المادة المنسوخة بلا حاشية النسخ")
# الأسطر التي تبدأ بلفظ قسم من متن المادة ليست عناوين: لا تسقط من النص ولا تصير مساراً
for slug in ("labour", "local_elections", "associations", "commerce", "elections_code"):
    bad = [a["n"] for a in data.get(slug, {}).get("items", []) if re.search(r"(?:^|← )(?:ال)?(?:كتاب|قسم|باب|فرع|جزء)\b[^←]*(?:من هذا|مراعيا|أعلاه)", a["path"])]
    ok(not bad, f"{slug}: سطر من نص مادة صار عنوان قسم {bad[:5]}")
# (حوادث السير: كان محجوباً في v8.13 إلى أن يُدمج القانون 70.24؛ عاد في v8.14 بصيغته المحينة — يُفحص أدناه)
ok(not any(a["n"] in ("143", "144", "145", "146", "147", "148", "149") for a in data.get("local_elections", {}).get("items", [])),
   "local_elections: مواد منسوخة (143-149) في المكتبة")

# ---------------------------------------------------------------- v8.14
# خمسة وثمانون نصاً جديداً (أغلبها نشرات المجلس الأعلى للسلطة القضائية)، وصيغ محينة لـ27.11 و29.11 (53.25 و54.25) ولظهير حوادث السير (70.24)
NEW814 = [s[1] for s in BC.V814]
ok(len(NEW814) == 85, f"v8.14: {len(NEW814)} مدخلاً جديداً (المنتظر 85)")
for slug in NEW814 + ["road_victims"]:
    ok(slug in laws, f"{slug}: ليس في المكتبة (v8.14)")
    ok(laws.get(slug, {}).get("consolidated"), f"{slug}: بلا تاريخ الصيغة في data/laws.json")
B = {slug: {a["n"]: a for a in data.get(slug, {}).get("items", [])} for slug in NEW814 + ["road_victims", "house_reps", "parties"]}
for slug, n, snippet in (
        ("constitutional_court", "1", "تتألف المحكمة الدستورية، طبقا لأحكام الفصل 130 من الدستور، من اثني عشر (12) عضوا"),
        ("water", "1", "يحدد هذا القانون قواعد التدبير المندمج واللامركزي والتشاركي للموارد المائية"),
        ("water", "145", "كل من عمد إلى جلب مياه قنوات"), ("debt_recovery", "1", "يقصد بالتحصيل مجموع العمليات والإجراءات"),
        ("debt_recovery", "159", "تنسخ أحكام الفصول 260 و268 و271"), ("minimum_wage", "1", "(17,92 درهما)"),
        ("road_victims", "20 مكرر", "لا يحول الصلح أو المقرر القضائي النهائي"), ("road_victims", "4 مكرر", "يحرر الطبيب المعالج الشواهد الطبية التالية"),
        ("house_reps", "23", "تودع التصريحات بالترشيح عبر منصة إلكترونية"), ("petitions", "2", "العريضة: كل طلب مكتوب"),
        ("doping", "11", "يجوز منح تراخيص لاستعمال العقاقير والوسائل المحظورة لأغراض علاجية"), ("sports", "1", "يراد في مدلول هذا القانون بما يلي"),
        ("military_pensions", "32", "إذا تسبب في العاهة أو الوفاة شخص آخر"), ("rail", "13", "يمكن أن ينص ترخيص استغلال النقل السككي"),
        ("car_rental", "1", "تقوم ولو بصفة عرضية بكراء سيارات خاصة بدون سائق"),
        ("press_council", "97", "ينسخ القانون رقم 90.13 القاضي بإحداث المجلس الوطني للصحافة"),
        ("journalists", "30", "ينسخ هذا القانون أحكام القانون رقم 21.94"),
        ("collective_lands_law", "1", "يهدف هذا القانون إلى تحديد قواعد تنظيم الجماعات السلالية"),
        ("finance_law", "1", "يحدد قانون المالية، بالنسبة لكل سنة مالية"), ("water_domain", "11", "تتوقف عمليات كحت أو تعميق"),
        ("private_transport", "1", "تخضع لأحكام هذا المرسوم العربات ذات المحرك"), ("basin_agencies", "1", "تتكون مناطق نفوذ وكالات الأحواض المائية"),
        ("water_plans", "1", "يوضع المخطط الوطني للماء من طرف السلطة الحكومية"), ("water_domain_exit", "1", "تخرج من حيز الملك العمومي المائي"),
        ("doping_decree", "9", "يودع طلب الترخيص لاستعمال عقار أو وسيلة محظورة"),
        ("collective_irrigation", "4", "يجب أن يبلغ نائب أو نواب الجماعة السلالية المعنية"),
        ("driving_instruction", "4", "رخصة فتح واستغلال مؤسسة تعليم السياقة"), ("highways", "13 مكرر", "يمنع في الطرق السيارة وفي المسالك الموصلة إليها"),
        ("parties", "32", "تمنح الدولة للأحزاب السياسية التي غطت على الأقل ثلث عدد الدوائر الانتخابية المحلية")):
    a = B.get(slug, {}).get(n)
    ok(a is not None and snippet in a["text"], f"{slug} {n}: لا يتضمن «{snippet}» — «{(a or {}).get('text', '')[:100]}»")
# مواد 27.11 و29.11 التي حُذفت في v8.13 عادت بصيغتها بعد 53.25 و54.25
hr, pa = B["house_reps"], B["parties"]
ok(all(n in hr for n in ("3", "6", "23", "24", "28", "37", "59", "96", "12 مكرر", "51 مكرر")) and (hr.get("26") or {}).get("text") == "نسخت.",
   "house_reps: مواد 53.25 غائبة أو المادة 26 المنسوخة بنص")
ok(all(str(i) in pa for i in range(1, 73)) and "32 مكرر" in pa and not any("المحكمة الإدارية بالرباط" in a["text"] for a in pa.values()),
   "parties: مواد 54.25 غائبة أو اسم المحكمة القديم باقٍ")
# ظهير حوادث السير بعد 70.24: مواده الثلاث والثلاثون، ولا حاشية ولا جدول في المتن
rv = B["road_victims"]
ok(set(rv) == {str(i) for i in range(1, 29)} | {"1 مكرر", "1 مكرر مرتين", "4 مكرر", "20 مكرر", "27 مكرر"}, f"road_victims: المواد {sorted(rv)}")
ok(not any(re.search(r"^\s*(?:\d{1,2}\s*[-–]?\s*)?تم (?:تغيير|تتميم|نسخ)|^\s*الجريدة الرسمية عدد", a["text"], re.M) for a in rv.values()),
   "road_victims: حاشية في متن مادة")
# أرقام منسوخة في الصيغة المحينة: لا مواد لها؛ وعناوين لم يستخرجها الاستخراج الأول (خط أصغر، رقم حاشية ملتصق، نقطة قبل العنوان) حاضرة
for slug, gone in (("doping", [str(i) for i in range(44, 51)]), ("debt_recovery", [str(i) for i in range(146, 159)]),
                   ("water_domain", [str(i) for i in range(1, 11)])):
    ok(B.get(slug) and not (set(gone) & set(B[slug])), f"{slug}: مواد منسوخة في المكتبة {sorted(set(gone) & set(B.get(slug, {})))}")
for slug, ns in (("doping", ["11"]), ("sports", ["1"]), ("doping_decree", ["9", "23", "42-1", "42-2", "42-3", "53", "54", "62-1"]),
                 ("military_pensions", ["2", "32", "35", "38", "58"]), ("rail", ["13"]), ("petitions", ["2", "12"]),
                 ("amo_self_employed", ["19", "20"]), ("water", ["145", "156"])):
    ok(all(n in B.get(slug, {}) for n in ns), f"{slug}: مواد غائبة {[n for n in ns if n not in B.get(slug, {})]}")
for slug, n in (("minimum_wage", 4), ("road_code_art_five", 2), ("water_declaration_delay", 2)):
    ok(len(B.get(slug, {})) == n, f"{slug}: {len(B.get(slug, {}))} مادة (المنتظر {n})")
# لا حاشية ولا رأس صفحة في متن مواد الدفعة، ولا مسافة زائدة قبل الصاد في الملفات المصلحة خرائطها (harvest)
for slug in NEW814:
    t = "\n".join(a["text"] for a in B.get(slug, {}).values())
    bad = re.findall(r"تم تغيري|ى ى|بمقتض(?!ى)\s|قطب الدراسات والشؤون القانونية|للسلطة القضائية$|صيغتها القديمة", t, re.M)
    ok(not bad, f"{slug}: بقايا حواشي أو رأس صفحة في المتن {bad[:3]}")
for slug in ("car_rental", "water_plans", "water_domain_exit", "basin_agencies", "road_victims"):
    t = "\n".join(a["text"] for a in B.get(slug, {}).values())
    ok(t and not re.search(r"(?<![\u0621-\u064A])(?:ال|ب|ت|لل) (?:صادر|صفة|شريف|سيارات|صريح)", t), f"{slug}: كلمة مشطورة قبل الصاد أو السين")
# «07.03» رقم قانونين (هذا وقانون المس بنظم المعالجة الآلية للمعطيات): لا يطابَق مرسوم مراجعة الكراء بالرقم وحده
m = laws.get("rent_revision", {}).get("match", "")
ok(m and not re.search(m, "القانون 07.03") and re.search(m, "مراجعة اثمان الكراء"), "rent_revision: صيغة التعرف تطابق الرقم 07.03 وحده")
# نشرتا المجلس لـ17.95 و5.96 (2025) غير محينتين بـ19.20 و96.21 في نص المواد: تبقى صيغتا المكتبة وتنبيهاتهما
ok(laws.get("sa", {}).get("source", "").startswith("93c2d487") and laws.get("companies_other", {}).get("source", "").startswith("39843aa9"),
   "sa/companies_other: حلت محلهما نشرة غير محينة")
# ملف بالاسم نفسه في دفعتين: مدونة السير من حزمة v8.13 (بصمتها)، لا نشرة 2025
ok(laws.get("road_code", {}).get("sha") == "078cda64a8453cba", "road_code: بُني من ملف غير ملف v8.13")

# ---------------------------------------------------------------- v8.14 (الدفعة الثانية)
# ستون نصاً جديداً (قوانين ومراسيم واتفاقيات من نشرات المجلس)، وصيغ أكمل لسبعة قوانين، والقانون 50.00 منسوخ بالقانون 52.23،
# وفصول ق.ل.ع التي غيرها 43.20 و40.24 و21.18، ونشرات بلا تصحيح معجمي (nofix) تصلح عيوب رسمها بقواعد مسماة
NEW814B = [s[1] for s in BC.V814B]
ok(len(NEW814B) == 60, f"v8.14 (2): {len(NEW814B)} مدخلاً جديداً (المنتظر 60)")
for slug in NEW814B:
    ok(slug in laws, f"{slug}: ليس في المكتبة (v8.14، الدفعة الثانية)")
    ok(laws.get(slug, {}).get("consolidated"), f"{slug}: بلا تاريخ الصيغة في data/laws.json")
ok("translators" not in laws and "sworn_translators" in laws, "القانون 50.00 منسوخ بالقانون 52.23: ما زال في المكتبة أو غاب 52.23")
for slug in ("cassation_court", "terrorism", "judges_grades", "judges_allowances"):
    ok(slug not in laws, f"{slug}: نص مستبعد دخل المكتبة")
C = {slug: {a["n"]: a for a in data.get(slug, {}).get("items", [])}
     for slug in NEW814B + NEW814 + ["doc", "urbanism", "simplification", "registry_proc", "strike", "civil_status", "kafala", "copropriety",
                                     "judicial_org", "house_reps", "parties", "road_victims"]}
for slug, n, snippet in (
        # كلمات صحيحة كان التصحيح المعجمي يبدلها
        ("nuclear_liability", "1", "الاستخدامات السلمية للطاقة النووية"), ("civil_costs", "1", "تستوفى لفائدة الخزينة"),
        ("copyright", "7", "تحمى"), ("criminal_costs", "9", "سلمتهم السلطة طالبة النقل"), ("election_observation", "17", "الشارة"),
        ("physicians_order", "26", "الجمعيات العالمة"), ("sports", "1", "الرياضي"), ("water", "88", "بالنسبة للثلث"),
        # نصوص وفصول
        ("sworn_translators", "151", "تنسخ، ابتداء من تاريخ دخول هذا القانون حيز التنفيذ، مقتضيات القانون رقم 50.00"),
        ("strike", "29", "لا يطبق الإكراه البدني"), ("strike", "30", "الشيء المقضي به"),
        ("doc", "573", "بمضي سنتين من تاريخ التسليم، وفي جميع الحالات بمضي خمس (5) سنوات من تاريخ البيع"),
        ("doc", "417-3", "توقيع إلكتروني مؤهل"), ("doc", "440", "النسخ المأخوذة عن أصول الوثائق الرسمية"),
        ("doc", "1220", "متى تبين له عدم جدية التعرض"), ("doc", "618-1", "يحتفظ البائع بحقوقه وصلاحياته"),
        ("doc", "1115", "حسني النية"), ("judicial_org", "79", "تختص محكمة الاستئناف التجارية بالنظر في استئناف الأحكام"),
        ("urbanism", "64", ""), ("urbanism", "80-1", ""), ("urbanism", "54-1", ""), ("registry_proc", "12", ""), ("registry_proc", "26", ""),
        ("registry_proc", "16", "إدماج عدة عقارات متجاورة"), ("simplification", "33", "يدخل هذا القانون حيز التنفيذ"),
        ("civil_status", "35", ""), ("kafala", "19", ""), ("copropriety", "12", ""),
        ("hague_child_protection", "1", "تحديد الدولة التي تكون سلطاتها مختصة"), ("midwifery", "1", ""),
        ("human_trafficking", "7", "تناط باللجنة الاختصاصات التالية"), ("legal_aid", "1", "يمكن منح المساعدة القضائية"),
        ("dentists_order", "58", ""), ("egypt_family_convention", "21", ""), ("france_family_convention", "21", "")):
    a = C.get(slug, {}).get(n)
    ok(a is not None and snippet in a["text"], f"{slug} {n}: لا يتضمن «{snippet}» — «{(a or {}).get('text', '')[:100]}»")
ok(not set(C.get("human_trafficking", {})) & {"1", "2", "3"}, "human_trafficking: مواد التغيير (1-3) في المكتبة")
ok("الادة" not in (C.get("judicial_org", {}).get("78") or {}).get("text", "x"), "judicial_org 78: المادة 79 ملتحقة بها")
ok("تقبل للإثبات نسخ" not in (C.get("doc", {}).get("439") or {}).get("text", "x"), "doc 439: الفقرة الثانية من 440 ملتحقة به")
# لا «تصحيح» معجمي خاطئ ولا ياء مفصولة ولا فعل بحروف متباعدة في نشرات الدفعتين وفي الصيغ البديلة
for slug in NEW814B + NEW814 + ["urbanism", "simplification", "registry_proc", "strike", "civil_status", "kafala", "copropriety"]:
    t = "\n".join(a["text"] for a in C.get(slug, {}).values())
    bad = re.findall(r"[صضسش] [يى](?![\u0621-\u064A])|(?<![\u0621-\u064A])[يت](?: [\u0621-\u064A]){2,}(?![\u0621-\u064A])|الإسلامية للطاقة|"
                     r"الأضواء الخلافية|الجهة الخلافية|الواجهة الخلافية|للثلاث من|الهواء الطلاق|أعاله|ك5ف5ات", t)
    ok(not bad, f"{slug}: بقايا رسم مكسور أو تصحيح خاطئ {bad[:3]}")
    bad = re.findall(r"قطب الدراسات والشؤون القانونية|للسلطة القضائية$", t, re.M)
    ok(not bad, f"{slug}: رأس صفحة في المتن")
# المراجعة الأخيرة (فحوص الكلمة المنقسمة والحرف الشارد والسنة الممتنعة): ما صُحح يبقى مصححاً
C2 = {slug: {a["n"]: a["text"] for a in data.get(slug, {}).get("items", [])}
      for slug in ("collective_irrigation", "strike", "road_victims", "rail", "copropriety", "road_code", "prisons", "doc", "road_rules",
                   "uae_judicial_convention", "sports_decree", "drug_addiction")}
for slug, n, snippet in (
        ("collective_irrigation", "20", "3- عمليات نقل الارث المتعلقة بالحصص المشاعة في عقار غير مجزا."),
        ("collective_irrigation", "3", "لائحة ذوي الحقوق بمجرد نشر"), ("collective_irrigation", "18", "ربيع الأول 1416"),
        ("road_victims", "5", "من رأس المال المعتمد، أقل من خمس (1/5) مبلغ الأجر"), ("road_victims", "5", "× (رأس المال2"),
        ("rail", "11", "رقم 1.99.296 بتاريخ فاتح رمضان 1420"), ("rail", "26", "(25 يوليو 1970)"),
        ("copropriety", "46", "تسري أحكام هذا القانون على التعاونيات"), ("prisons", "130", "في الهواء الطلق"),
        ("doc", "585", "أو بيع الثنيا، هو الذي"), ("doc", "56", "الغبن يخول الإبطال"), ("road_rules", "52", "المشار إليها في أ و ب أعلاه"),
        ("uae_judicial_convention", "45", "للفقرتين أ و ب"), ("sports_decree", "30", "كل رياضي حقق"), ("drug_addiction", "14", "20 شعبان 1373")):
    ok(snippet in C2.get(slug, {}).get(n, ""), f"{slug} {n}: لا يتضمن «{snippet}» — «{C2.get(slug, {}).get(n, '')[:100]}»")
ok(not re.search(r"قاسي|تقسي", "\n".join(C2.get("strike", {}).values())), "strike: «قاسي المستعجلات» أو «تقسي» باقية")
ok("الخلافية" not in "\n".join(C2.get("road_code", {}).values()), "road_code: «الخلافية» مكان «الخلفية» باقية")
ok("تمت أضافته" not in C2.get("road_victims", {}).get("5", "x"), "road_victims 5: الحاشية في المتن")

if fails:
    print(f"\n✗ {len(fails)} فحصاً فشل في مكتبة النصوص")
    sys.exit(1)
print(f"✓ مكتبة النصوص: {len(data)} قانوناً، {total} مادة، تغطية البنك وعينات النص سليمة")

