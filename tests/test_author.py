#!/usr/bin/env python3
"""v8.26 (وv8.27 وv8.28 وv8.29 وv8.30 وv8.31) — اختبار دائم لبنود أداة التأليف (tools/author.py) وللفروع الجديدة وللألغاز.

يُشغَّل بعد python3 build.py:  python3 tests/test_author.py
  • كل دفعة كتبتها الأداة (فيها حقل «tag») تجتاز قواعد الأداة نفسها: اقتباس حرفي من المادة المذكورة،
    والحروف الأربعة في التعليل، و«فالصحيح (…)» يطابق الخيارات الصحيحة، واسم قانون لا يلتبس، ولا نص فاته تعديل.
  • الألغاز نوع رابع حاضر في البنك المبني، والتطبيق يعرضه في الشارة والإحصاءات ومصفاة الامتحان المخصص.
  • لكل فرع جديد اسم بثلاث لغات ولون وغلاف كتاب، ورمز معرّف لا يشاركه فيه فرع آخر.
  • «ترشيح البادئة» في كشف التكرار يعطي نتيجة المقارنة الكاملة نفسها (دقيق لا تقريبي).
  • رمز «تحدَّ صديقاً» يتسع لكل الفروع، و«دستور» لا يلتقط «المحكمة الدستورية».
"""
import importlib.util
import json
import pathlib
import random
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
fails = []


def ok(cond, msg):
    if not cond:
        fails.append(msg)


def _mod(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    argv, sys.argv = sys.argv, [str(path)]
    try:
        spec.loader.exec_module(m)
    finally:
        sys.argv = argv
    return m


A = _mod("qt_author", ROOT / "tools" / "author.py")
B = A.B
C = A.Corpus()

# ── 1. دفعات الأداة تجتاز قواعدها ─────────────────────────────────────────────
tagged = []
for f in sorted((ROOT / "data").glob("batch-*.json")):
    b = json.loads(f.read_text(encoding="utf-8"))
    if b.get("tag"):
        tagged.append(f)
ok(len(tagged) >= 40, f"دفعات الأداة {len(tagged)} — يُنتظر أربعون على الأقل منذ v8.26")
n, errs = A.audit([str(f) for f in tagged], C)
ok(n >= 1000, f"بنود الأداة {n} — يُنتظر ألف على الأقل")
for e in errs[:20]:
    ok(False, "تدقيق الأداة: " + e)
if len(errs) > 20:
    ok(False, f"… و{len(errs) - 20} خطأً آخر في تدقيق الأداة")

# أداة التأليف ترفض ما تنبّه عليه قاعدة البناء SPLIT (جواب واحد مقسوم على خيارين صحيحين)
probe = {"id": "TST-001", "branch": "commercial", "difficulty": 3, "type": "knowledge", "conf": "v", "src": "text",
         "stem": "سؤال تجريبي", "options": ["خيار أول كامل", "التي تكمل الخيار الأول", "خيار ثالث", "خيار رابع"],
         "correct": [0, 1], "source": {"law": "مدونة التجارة", "ref": "المادة 245"},
         "explain": "**قاعدة**: تنص المادة 245 على أنه «يعتبر اشتراط الفائدة في الشيك كأن لم يكن»، فالصحيح (أ وب). ويكون (ج خطأ) و(د خطأ) "
                    "لأنهما لا يطابقان النص، وهذا تعليل تجريبي طويل بما يكفي لتجاوز حد الطول الأدنى في الأداة."}
ok(any("كتتمة" in e for e in A.check_item(probe, C)), "الأداة لا ترفض خياراً صحيحاً يبدأ كتتمة لسابقه")

# ── 2. البنك المبني: الألغاز والفروع ────────────────────────────────────────────
bank = json.loads((ROOT / "dist" / "app" / "questions.json").read_text(encoding="utf-8"))
qs = bank["questions"]
types = {q.get("type", "knowledge") for q in qs}
ok(types <= set(B.TYPES), f"أنواع خارج المخطط: {sorted(types - set(B.TYPES))}")
riddles = [q for q in qs if q.get("type") == "riddle"]
ok(len(riddles) >= 50, f"الألغاز {len(riddles)} — يُنتظر خمسون على الأقل")
ok(sum(1 for q in qs if q.get("hint")) >= 20, "التلميحات أقل من عشرين")
NEW = ("private_intl", "professions", "public_finance", "insurance", "intellectual_property", "urbanism")
br = {b["id"]: b for b in bank["branches"]}
for k in NEW:
    b = br.get(k)
    ok(b is not None, f"الفرع {k} مفقود من البنك")
    if not b:
        continue
    ok(all(b.get(x) for x in ("ar", "fr", "en")) and isinstance(b.get("hue"), int), f"{k}: اسم بثلاث لغات ولون")
    ok((ROOT / "resources" / "books" / f"{k}.webp").exists(), f"{k}: بلا غلاف كتاب")
    cnt = sum(1 for q in qs if q["branch"] == k)
    ok(cnt >= 60, f"{k}: {cnt} بنداً فقط")
codes = {}
for q in qs:
    codes.setdefault(q["id"].split("-")[0], set()).add(q["branch"])
ok(all(len(v) == 1 for v in codes.values()), f"رمز معرّف لأكثر من فرع: { {c: sorted(v) for c, v in codes.items() if len(v) > 1} }")
ok(len(bank["branches"]) <= 33, "رمز التحدي لا يتسع لأكثر من 33 فرعاً")

# ── 3. التطبيق: شارة اللغز والإحصاءات والمصفاة ورمز التحدي ─────────────────────
app = (ROOT / "src" / "app.html").read_text(encoding="utf-8")
ok("riddle:'trd'" in app.replace(" ", ""), "شارة «لغز» مفقودة من ورقة السؤال")
ok("['riddle','trd']" in app and "TYPE_KEYS.map(([k,l])=>bar(" in app, "الإحصاءات لا تعدّ الألغاز")
ok("c.ty.has(q.type||'knowledge')" in app and 'data-ty="${k}"' in app, "الامتحان المخصص بلا مصفاة أنواع")
ok("[0-9A-CX]" not in app and "[0-9A-CX]" not in (ROOT / "src" / "challenge.html").read_text(encoding="utf-8"),
   "رمز التحدي ما زال محصوراً في ثلاثة عشر فرعاً")
ok(app.count("trd:'") >= 3, "اسم «لغز» ناقص في إحدى اللغات")

# ── 4. ترشيح البادئة = المقارنة الكاملة ─────────────────────────────────────────
rnd = random.Random(826)
groups = {}
for q in qs:
    groups.setdefault(q["branch"], []).append((q["id"], A.tok(q)))
sample = {k: (v if len(v) <= 450 else rnd.sample(v, 450)) for k, v in list(groups.items())[:5]}
fast = B.similar_pairs(sample, 0.3)                  # عتبة منخفضة لتكثر الأزواج فيظهر أي فرق
brute = []
for lst in sample.values():
    for i in range(len(lst)):
        for j in range(i):
            a, b2 = lst[j][1], lst[i][1]
            if a and b2:
                jac = len(a & b2) / len(a | b2)
                if jac > 0.3:
                    brute.append((lst[j][0], lst[i][0]))
ok(sorted((a, b2) for a, b2, _ in fast) == sorted(brute), f"ترشيح البادئة {len(fast)} زوجاً والمقارنة الكاملة {len(brute)}")

# ── 5. «دستور» لا يلتقط «الدستورية» ────────────────────────────────────────────
ix = {L["slug"]: L for L in json.loads((ROOT / "data" / "corpus" / "index.json").read_text(encoding="utf-8"))["laws"]}
rx = re.compile(ix["constitution"]["bank"])
ok(rx.search("دستور 2011") and not rx.search("القانون التنظيمي 066.13 المتعلق بالمحكمة الدستورية"),
   "نمط الدستور يلتقط «المحكمة الدستورية»")
ok(C.resolve("القانون التنظيمي 066.13 المتعلق بالمحكمة الدستورية") == "constitutional_court", "066.13 لا يفتح نص المحكمة الدستورية")

# ── 6. v8.27: مراجع «مكرر أربع مرات»، والمراجعة البشرية، ودفعات الإصدار، وفروع السجل ─────────
ok(A.arts_of("المادة 16 مكرر أربع مرات") == ["16 مكرر أربع مرات"], "المرجع «16 مكرر أربع مرات» لا يُقرأ كاملاً")
ok(C.article("copropriety", "16 مكرر أربع مرات") is not None, "المادة 16 مكرر أربع مرات من 18.00 غير موجودة")
ok(A.arts_of("المادتان 27 مكرر و21") == ["27 مكرر", "21"], "المرجع «المادتان 27 مكرر و21» لا يُقرأ")
v827 = [f for f in tagged if int(f.stem.split("-")[1]) >= 1327]
n827 = sum(len(json.loads(f.read_text(encoding="utf-8"))["questions"]) for f in v827)
ok(len(v827) >= 22 and n827 >= 560, f"دفعات v8.27 {len(v827)} وبنودها {n827} — يُنتظر 22 دفعة و560 بنداً على الأقل")
ok(C.resolve("القانون 13.97") == "gie", "«القانون 13.97» لا يفتح نص المجموعات ذات النفع الاقتصادي")
gie = [q for f in v827 for q in json.loads(f.read_text(encoding="utf-8"))["questions"]
       if C.resolve(q["source"]["law"]) == "gie"]
ok(len(gie) >= 40, f"بنود المجموعات ذات النفع الاقتصادي {len(gie)} — يُنتظر أربعون على الأقل")
flag = A.review([str(f) for f in v827], C)
ok(all(len(r) == 5 for r in flag), "شكل نتيجة --review تغيّر")
ok(len(flag) <= len(v827), f"--review نبّه على {len(flag)} بنداً في دفعات v8.27 — راجعها")
app = (ROOT / "src" / "app.html").read_text(encoding="utf-8")
ok(app.count("(?:مرتين|(?:ثلاث|أربع|خمس|ست) مرات)") >= 2, "التطبيق (artsOf وisArtNo) لا يقرأ «مكرر أربع مرات»")
reg = json.loads((ROOT / "data" / "laws.json").read_text(encoding="utf-8"))["laws"]
for key, br in (("القانون 01.24", "professions"), ("القانون 52.23", "professions"),
                ("القانون 46.21", "professions"), ("اتفاقية لاهاي 1996", "private_intl"),
                ("الاتفاقية المغربية الإسبانية 1997", "private_intl")):
    ok(br in reg.get(key, {}).get("branches", []), f"السجل: «{key}» بلا فرع {br}")

# ── 7. v8.28: ثماني دفعات جديدة بملاحظة الإصدار، ولا بند «لا خيار صحيح» بصيغة عامة مكررة ─────────
v828 = [f for f in tagged if int(f.stem.split("-")[1]) >= 1349]
b828 = [json.loads(f.read_text(encoding="utf-8")) for f in v828]
n828 = sum(len(b["questions"]) for b in b828)
ok(len(v828) >= 8 and n828 >= 218, f"دفعات v8.28 {len(v828)} وبنودها {n828} — يُنتظر 8 دفعات و218 بنداً على الأقل")
ok(all(re.match(r"v8\.\d", b["note"]) for b in b828), "ملاحظة دفعة من دفعات v8.28 بلا رقم إصدار")
stems = [q["stem"] for b in b828 for q in b["questions"] if not q["correct"]]
ok(len(set(stems)) == len(stems), "بندان «لا خيار صحيح» بالصيغة نفسها في دفعات v8.28")

# ── 8. v8.29: موضع الصحيح موزَّع في الدفعات الجديدة، ونزع الملكية 7.81 بصيغته المحينة ─────────
mp = {"أ": "ج", "ب": "أ", "ج": "د", "د": "ب"}
t = ("**ق**: ينص الفصل 1 على أنه «يعتبر (أ) كذا»، فالصحيح (أ وب). ويكون (ج خطأ) لأن 1.000.000 درهم كذا. "
     "ويكون (د خطأ) لأنه كذا.")
ok(A.relabel(t, mp) == ("**ق**: ينص الفصل 1 على أنه «يعتبر (أ) كذا»، فالصحيح (أ وج). ويكون (ب خطأ) لأنه كذا. "
                        "ويكون (د خطأ) لأن 1.000.000 درهم كذا."), "relabel: حروف التعليل لا تتبع خياراتها")
ok(A.relabel("«x»، فلا خيار صحيح. ويكون (أ خطأ) و(ب خطأ) و(ج خطأ) و(د خطأ) لأنها تخالف النص.", mp)
   == "«x»، فلا خيار صحيح. ويكون (أ خطأ) و(ب خطأ) و(ج خطأ) و(د خطأ) لأنها تخالف النص.", "relabel: سلسلة «(… خطأ)» لا تُرتَّب")
v829 = [f for f in tagged if int(f.stem.split("-")[1]) >= 1357]
b829 = [json.loads(f.read_text(encoding="utf-8")) for f in v829]
one = [q for b in b829 for q in b["questions"] if len(q["correct"]) == 1]
ok(len(v829) >= 1 and len(one) >= 40, f"دفعات v8.29 {len(v829)} وبنودها ذات الجواب الواحد {len(one)}")
for L in A.LETTERS:
    k = sum(1 for q in one if A.LETTERS[q["correct"][0]] == L)
    ok(0.15 <= k / max(1, len(one)) <= 0.35, f"موضع الصحيح «{L}» في {k} من {len(one)} بنداً في دفعات v8.29 — التوزيع مختل")
exp = [q for b in b829 for q in b["questions"] if C.resolve(q["source"]["law"]) == "expropriation"]
ok(len(exp) >= 60, f"بنود نزع الملكية 7.81 في v8.29 {len(exp)} — يُنتظر ستون على الأقل")
cx = json.loads((ROOT / "data" / "corpus" / "expropriation.json").read_text(encoding="utf-8"))
ok(cx.get("consolidated") == "2026-02-23", f"7.81: تاريخ التحيين {cx.get('consolidated')} لا 2026-02-23")
txt = json.dumps(cx, ensure_ascii=False)
ok(not any(w in txt for w in ("المذكور ان", "المطال بين", "الم تغي بين")), "7.81: كلمات فصلها الاستخراج ما زالت في النص")
split = [f.stem for f in sorted((ROOT / "data" / "corpus").glob("*.json"))
         if any(w in f.read_text(encoding="utf-8") for w in ("المذكور ان", "المطال بين", "الم تغي بين"))]
ok(not split, f"الكلمات المفصولة نفسها ما زالت في نصوص المكتبة: {split}")
ok(json.loads((ROOT / "data" / "laws.json").read_text(encoding="utf-8"))["laws"]["القانون 7.81"]["held"]["consolidated"]
   == "2026-02-23", "السجل: 7.81 بلا تاريخ الصيغة المحينة 2026-02-23")

# ── 9. v8.30: عشرة آلاف بند، وموضع الصحيح في الدفعات الجديدة، والأرقام ذات الرقمين الفرعيين، وتصحيحات النصوص ──
v830 = [f for f in tagged if 1358 <= int(f.stem.split("-")[1]) <= 1375]   # v8.31 من 1376 (القسم 10)
b830 = [json.loads(f.read_text(encoding="utf-8")) for f in v830]
n830 = sum(len(b["questions"]) for b in b830)
ok(len(v830) >= 18 and n830 >= 699, f"دفعات v8.30 {len(v830)} وبنودها {n830} — يُنتظر 18 دفعة و699 بنداً على الأقل")
ok(all(b["note"].startswith("v8.3") for b in b830), "ملاحظة دفعة من دفعات v8.30 بلا رقم إصدار")
for b in b830:
    one = [q for q in b["questions"] if len(q["correct"]) == 1]
    for L in A.LETTERS:
        k = sum(1 for q in one if A.LETTERS[q["correct"][0]] == L)
        ok(len(one) < 12 or 0.12 <= k / len(one) <= 0.40,
           f"الدفعة {b['batch']}: موضع الصحيح «{L}» في {k} من {len(one)} — التوزيع مختل")
ok(len(qs) >= 10000, f"البنك المبني {len(qs)} بنداً — يُنتظر عشرة آلاف على الأقل")
ok(A.arts_of("المادة 82-3-1") == ["82-3-1"] and A.arts_of("المادتان 647-12 و647-13") == ["647-12", "647-13"]
   and A.arts_of("الفصل 106-4") == ["106-4"], "arts_of: الأرقام ذات الرقمين الفرعيين لا تُقرأ كاملة")
app = (ROOT / "src" / "app.html").read_text(encoding="utf-8")
ok("\\d+(?:-\\d+){0,2}" in app and "(?:-(\\d+))?(?:-(\\d+))?" in app, "التطبيق: artsOf وartKey لا يقرآن الرقمين الفرعيين")
# المواد التي ينبه السجل إلى تجنبها، والفصل 505 من ق.ل.ع («للمشتري» في نصه العربي والمقصود البائع)
AVOID = {"lawyers": {"12", "39"}, "prisons": {"177"}, "military_justice": {"11"}, "notaries": {"84"}, "doc": {"505"},
         "consumer": {"95", "111", "130", "149", "158", "162", "163"}}
for b in b830:
    for q in b["questions"]:
        sl = C.resolve(q["source"]["law"])
        bad = set(A.arts_of(q["source"]["ref"])) & AVOID.get(sl, set())
        ok(not bad, f"{q['id']}: مادة يُتجنَّب السؤال عنها ({sl} {sorted(bad)})")
ok({C.resolve(q["source"]["law"]) for b in b830 for q in b["questions"]} >= {"lawyers", "prisons", "notaries", "doc", "consumer"},
   "دفعات v8.30: أسماء القوانين لا تحيل على نصوصها")
cp = json.loads((ROOT / "data" / "corpus" / "criminal_proc.json").read_text(encoding="utf-8"))
txt = json.dumps(cp, ensure_ascii=False)
ok(not any(re.search(r"(?<![\u0621-\u064A])" + w + r"(?![\u0621-\u064A])", txt)
           for w in ("الاستئناف ات", "التصالح ية", "المعتقل ون", "طرأ ت", "النفس ان ية")),
   "المسطرة الجنائية: كلمات فصلها الاستخراج ما زالت في النص")
a5954 = next((a for a in cp["items"] if a["n"] == "595-4"), None)
ok(a5954 is not None and "في المادة 595-1 أعلاه" in a5954["text"], "المسطرة الجنائية 595-4: الإحالة على المادة 595-1 معطوبة")
bl = {a["n"]: a for a in json.loads((ROOT / "data" / "corpus" / "bailiffs.json").read_text(encoding="utf-8"))["items"]}
ok(len(bl["175"]["text"]) < 400 and "ظهير" not in bl["175"]["text"], "46.21: نص ظهير زائد في آخر المادة 175")
ok(not any("الجريدة " in bl[k]["text"] for k in ("21", "171")) and "وعضوين يعينهما" in bl["77"]["text"],
   "46.21: رأس صفحة في المادتين 21 و171 أو كلمة المادة 77")
dc = json.loads((ROOT / "data" / "corpus" / "doc.json").read_text(encoding="utf-8"))
dn = {a["n"]: a for a in dc["items"]}
ok(all(f"106-{k}" in dn and dn[f"106-{k}"]["label"] == f"الفصل 106-{k}" for k in range(9, 15)), "ق.ل.ع: الفصول 106-9 … 106-14 غير مستقلة")
ok("10-106" not in dn["106-9"]["text"], "ق.ل.ع 106-9: ما زال يحمل الفصول التي بعده")
ok(all("المسؤولية المدنية الناجمة عن المنتوجات المعيبة" in dn[str(k)]["path"] for k in range(107, 127))
   and not any("الباب، إذا أثبت" in a["path"] for a in dc["items"]), "ق.ل.ع 107–126: مسار الباب الرابع معطوب")
ix = {l["slug"]: l for l in json.loads((ROOT / "data" / "corpus" / "index.json").read_text(encoding="utf-8"))["laws"]}
ok(ix["doc"]["articles"] == dc["articles"] == len(dc["items"]), f"ق.ل.ع: عدد الفصول في الفهرس {ix['doc']['articles']} وفي النص {len(dc['items'])}")

# ── 10. v8.31: الفصل 505 مصحَّحاً وأسئلته، والمواد التي تحقق من نفاذها، وموضع الصحيح في الدفعات القديمة ──────────
v831 = [f for f in tagged if int(f.stem.split("-")[1]) >= 1376]
b831 = [json.loads(f.read_text(encoding="utf-8")) for f in v831]
q831 = [q for b in b831 for q in b["questions"]]
ok(len(v831) >= 1 and len(q831) >= 14, f"دفعات v8.31 {len(v831)} وبنودها {len(q831)} — يُنتظر دفعة و14 بنداً على الأقل")
ok(all(b["note"].startswith("v8.3") for b in b831), "ملاحظة دفعة من دفعات v8.31 بلا رقم إصدار")
ok("كان للبائع أن يحبسها" in dn["505"]["text"] and "للمشتري أن يحبسها" not in dn["505"]["text"],
   "ق.ل.ع 505: حق الحبس للبائع (النص العربي المنشور يقول «للمشتري» خطأً)")
ok("كان للبائع أن يحبسها" in (ROOT / "tools" / "build_corpus.py").read_text(encoding="utf-8"), "build_corpus.py: تصحيح الفصل 505 غائب")
refs = {(C.resolve(q["source"]["law"]), a) for q in q831 for a in A.arts_of(q["source"]["ref"])}
ok({("doc", "505"), ("military_justice", "11"), ("notaries", "84")} <= refs, f"دفعة v8.31: المواد التي تحقق من نفاذها غائبة {sorted(refs)[:8]}")
# موقوفة النفاذ أو تحيل إلى نص منسوخ: 66.23 (12 و39)، و10.23 (177)، و31.08 (المواد المسطرية)؛ و32.09-84 بجملتها الأولى وحدها
AV831 = {"lawyers": {"12", "39"}, "prisons": {"177"}, "consumer": {"95", "111", "130", "149", "158", "162", "163"},
         "work_accidents": {str(k) for k in range(132, 180)}}
for q in q831:
    sl = C.resolve(q["source"]["law"])
    bad = set(A.arts_of(q["source"]["ref"])) & AV831.get(sl, set())
    ok(not bad, f"{q['id']}: مادة يُتجنَّب السؤال عنها ({sl} {sorted(bad)})")
    if sl == "notaries" and "84" in A.arts_of(q["source"]["ref"]):
        body = q["stem"] + " ".join(q["options"]) + q["explain"]
        ok("41.90" not in body and "إيقاف تنفيذها" not in body, f"{q['id']}: الجملة الثانية من المادة 84 (تحيل إلى القانون 41.90)")
# إعادة توزيع موضع الصحيح في الدفعات القديمة (tools/rebalance.py): o تبديلٌ لا هوية، و«فالصحيح» يطابق الخيارات الصحيحة
R = _mod("qt_rebalance", ROOT / "tools" / "rebalance.py")
moved = 0
for f in sorted((ROOT / "data").glob("batch-*.json")) + [ROOT / "data" / "questions.json"]:
    for q in json.loads(f.read_text(encoding="utf-8"))["questions"]:
        if "o" not in q:
            continue
        moved += 1
        ok(sorted(q["o"]) == [0, 1, 2, 3] and q["o"] != [0, 1, 2, 3], f"{q['id']}: o ليس تبديلاً للخيارات الأربعة")
        ok(R.consistent(q), f"{q['id']}: «فالصحيح» لا يطابق الخيارات الصحيحة بعد إعادة التوزيع")
ok(moved >= 7000, f"البنود التي أعيد توزيع خياراتها {moved} — يُنتظر 7000 على الأقل")

if fails:
    print(f"✗ {len(fails)} فشلاً:")
    for m in fails:
        print("  -", m)
    sys.exit(1)
print(f"✓ أداة التأليف: {n} بنداً في {len(tagged)} دفعة تجتاز قواعدها؛ {len(riddles)} لغزاً؛ "
      f"{len(NEW)} فروع جديدة بأغلفتها؛ ترشيح البادئة يطابق المقارنة الكاملة ({len(fast)} زوجاً)؛ رمز التحدي لـ{len(bank['branches'])} فرعاً.")
