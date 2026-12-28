#!/usr/bin/env python3
"""v8.31 — اختبار دائم لما أضافه الإصدار إلى التطبيق المبني والمكتبة (يُشغَّل بعد python3 build.py):

  • «مدرّب الآجال» (tools/deadlines.py → app/lib/dl-<قانون>.json): كل جملة حرفية من نص المادة، والأجل المخفي فيها عددٌ ووحدة زمن
    تطابق ما يقرؤه الاستخراج، ولا قانون مستبعد ولا مادة موقوفة؛ والفهرس يعدّ آجال كل قانون كما في ملفه؛ وحالات صعبة محروسة
    («الأربع والعشرين ساعة» = 24 ساعة، و«بخمس عشرة سنة» = 15 سنة، و«ثمانية (8) أيام»، و«الوكلاء العامين» ليست مدة، و«الأجل يوم عطلة» ليس مدة).
  • «المصطلحات القانونية» (data/glossary.json → app/lib/gloss.json): ثلاثمائة مصطلح فأكثر، بلا تكرار، بفروع البنك.
  • البحث بالمعنى دون اتصال: معجم المرادفات في فهرس المكتبة (syn) يطابق data/syn.json، وصوره مطبّعة كما في الهجرة.
  • البنك المبني: ls (قانون المكتبة) وo (الترتيب القديم للخيارات) حيث يلزم؛ وفي كل فرع متعدد القوانين قانونان فأكثر للاختيار.
  • التطبيق: اختيار القانون في الفرع، والبحث بالمعنى، و«مادة اليوم»، والمدرّب، والمصطلحات، وأجوبة التحدي بالترتيب الجديد (v:2)،
    ونسخة TAHIRO AI 831؛ والخادم: «لماذا أخطأت؟» يترجم اختيار النسخ القديمة.
"""
import importlib.util
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = ROOT / "dist" / "app"
fails = []


def ok(cond, msg):
    if not cond:
        fails.append(msg)


def _mod(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


D = _mod("qt_deadlines", ROOT / "tools" / "deadlines.py")
G = _mod("qt_gen_syn", ROOT / "tools" / "gen_syn.py")
lib = json.loads((APP / "lib" / "index.json").read_text(encoding="utf-8"))
laws = {L["slug"]: L for L in lib["laws"]}

# ── 1. مدرّب الآجال ────────────────────────────────────────────────────────────────────────────
dl_files = sorted((APP / "lib").glob("dl-*.json"))
ok(len(dl_files) >= 60, f"ملفات الآجال {len(dl_files)} — يُنتظر 60 قانوناً على الأقل")
total = 0
for f in dl_files:
    d = json.loads(f.read_text(encoding="utf-8"))
    slug = d["slug"]
    ok(f.name == f"dl-{slug}.json", f"{f.name}: اسم الملف لا يطابق القانون {slug}")
    ok(slug not in D.SKIP, f"{slug}: قانون مستبعد من المدرّب")
    ok(laws.get(slug, {}).get("dl") == len(d["items"]), f"{slug}: الفهرس يعدّ {laws.get(slug, {}).get('dl')} أجلاً والملف {len(d['items'])}")
    corpus = {str(a["n"]): a for a in json.loads((ROOT / "data" / "corpus" / f"{slug}.json").read_text(encoding="utf-8"))["items"]}
    avoid = {str(x) for x in (laws[slug].get("stale") or [])} | D.AVOID.get(slug, set())
    for n, s, a, b, c, u in d["items"]:
        total += 1
        ok(n in corpus and s in (corpus[n].get("text") or ""), f"{slug} {n}: الجملة ليست حرفية من نص المادة")
        ok(n not in avoid, f"{slug} {n}: مادة موقوفة أو مستبعدة في المدرّب")
        ok(0 <= a < b <= len(s) and u in "hdwmy" and isinstance(c, int) and c > 0, f"{slug} {n}: أجل معطوب {a}:{b} {c}{u}")
        ok(not D.PEN.search(s), f"{slug} {n}: جملة عقوبة في المدرّب")
ok(total >= 2000, f"الآجال {total} — يُنتظر 2000 على الأقل")


def first(text):
    it = D.items(text)
    return (it[0][0][it[0][1]:it[0][2]], it[0][3], it[0][4]) if it else None


ok(first("يجب على قاضي التحقيق خلال الأربع والعشرين ساعة من وقت وضع طلب الإفراج المؤقت أن يبت فيه بأمر.") == ("أربع والعشرين ساعة", 24, "h"),
   f"«الأربع والعشرين ساعة»: {first('يجب على قاضي التحقيق خلال الأربع والعشرين ساعة من وقت وضع طلب الإفراج المؤقت أن يبت فيه بأمر.')}")
ok(first("كل الدعاوى الناشئة عن الالتزام تتقادم بخمس عشرة سنة، فيما عدا الاستثناءات الواردة فيما بعد.") == ("خمس عشرة سنة", 15, "y"),
   "«بخمس عشرة سنة»: يُقرأ عشرة فقط")
ok(first("يمكن استئناف الحكم المتعلق بالاختصاص خلال أجل عشرة (10) أيام من تاريخ التبليغ به.") == ("عشرة (10) أيام", 10, "d"),
   "«عشرة (10) أيام» في المسطرة المدنية 58.25")
ok(first("ويمكن لجميع الوكلاء العامين للملك أن يرفعوا إليه ملاحظاتهم داخل أجل معقول من تاريخ الإحالة عليهم.") is None,
   "«الوكلاء العامين» قُرئت مدة سنتين")
ok(first("إذا وافق حلول الأجل يوم عطلة رسمية قام مقامه أول يوم من أيام العمل الموالية له من تاريخ الحلول.") is None,
   "«الأجل يوم عطلة» قُرئ مدة")
ok(first("تتقادم بسنة ذات ثلاثمائة وخمسة وستين يوما دعوى أجراء الخدمة من تاريخ استحقاق أجورهم.") is None
   or first("تتقادم بسنة ذات ثلاثمائة وخمسة وستين يوما دعوى أجراء الخدمة من تاريخ استحقاق أجورهم.")[1] != 65,
   "«ثلاثمائة وخمسة وستين يوما» قُرئ 65 يوماً")
ok(first("داخل الخمسة عشر يوما الموالية لتراجعه يجب أن ترد إلى المستهلك المبالغ.")[0] == "خمسة عشر يوما",
   "«الخمسة عشر يوما»: أداة التعريف تبقى ظاهرة خارج الخيار")

# ── 2. المصطلحات القانونية ─────────────────────────────────────────────────────────────────────
src = json.loads((ROOT / "data" / "glossary.json").read_text(encoding="utf-8"))["terms"]
built = json.loads((APP / "lib" / "gloss.json").read_text(encoding="utf-8"))["terms"]
bank = json.loads((APP / "questions.json").read_text(encoding="utf-8"))
bids = {b["id"] for b in bank["branches"]}
ok(len(src) >= 300 and built == src and lib.get("gloss") == len(src), f"المصطلحات {len(src)} (المبني {len(built)}، الفهرس {lib.get('gloss')})")
ok(len({t[0] for t in src}) == len(src) and len({t[1].lower() for t in src}) == len(src), "مصطلح مكرر بالعربية أو بالفرنسية")
ok(all(len(t) == 3 and t[2] in bids and re.search(r"[\u0621-\u064A]", t[0]) and re.search(r"[a-zéèêàçôûî]", t[1], re.I)
       and not re.search(r"[\u0621-\u064A]", t[1]) for t in src), "مصطلح بلا فرع معروف أو بلا عربية أو بلا فرنسية")
ok(len({t[2] for t in src}) >= 15, "المصطلحات لا تغطي فروع البنك")

# ── 3. البحث بالمعنى دون اتصال: المعجم في فهرس المكتبة ──────────────────────────────────────────
syn = json.loads((ROOT / "data" / "syn.json").read_text(encoding="utf-8"))["groups"]
ok(len(lib.get("syn") or []) == len(G.groups()) >= len(syn) + 200, f"معجم المرادفات في فهرس المكتبة {len(lib.get('syn') or [])} وفي المصدر {len(G.groups())} (منها {len(syn)} من syn.json)")
fr = {f for fs, e in G.groups()[len(syn):] for f in fs}
ok({"garde a vue", "faute grave", "circonstances attenuantes", "polygamie"} <= fr and not fr & G.AMBIG, "مقابلات المصطلحات الفرنسية في المعجم، دون الملتبس منها")
ok(all(all(f == G.n2(f) for f in fs) and e for fs, e in lib.get("syn") or []), "صورة في المعجم غير مطبّعة كما في qt_n2")
ok(G.main(["--check"]) == 0 if hasattr(G, "main") else True, "هجرة المعجم لا تطابق data/syn.json (python3 tools/gen_syn.py)")

# ── 4. البنك المبني: ls وo، وقوانين الفروع ──────────────────────────────────────────────────────
qs = bank["questions"]
ok(sum(1 for q in qs if q.get("ls")) >= 9000, "ls (قانون المكتبة) غائب عن أكثر الأسئلة")
ok(all(q["ls"] in laws for q in qs if q.get("ls")), "ls يحيل إلى قانون ليس في المكتبة")
ok(sum(1 for q in qs if q.get("o")) >= 7000, "o (الترتيب القديم للخيارات) غائب عن البنك المبني")
LO = bank["lawOf"]
per = {}
for q in qs:
    k = LO.get(q["source"].get("law") or "")
    if k is not None:
        per.setdefault(q["branch"], {}).setdefault(k, 0)
        per[q["branch"]][k] += 1
multi = [b for b, c in per.items() if sum(1 for n in c.values() if n >= 8) >= 2]
ok(len(multi) >= 15 and "professions" in multi, f"الفروع المتعددة القوانين {len(multi)}: {sorted(multi)}")

# ── 5. التطبيق والخادم ──────────────────────────────────────────────────────────────────────────
app = (ROOT / "src" / "app.html").read_text(encoding="utf-8")
for needle, what in [("function openBranch(bid)", "اختيار القانون في الفرع"), ("openBranch(c.dataset.b)", "بطاقة الفرع تفتح الاختيار"),
                     ("async function txWithSense(", "البحث بالمعنى في المكتبة"), ("function txExpand(ix, q)", "توسيع السؤال بالمرادفات"),
                     ("async function openAod(", "مادة اليوم"), ("async function openDeadlines(", "مدرّب الآجال"),
                     ("async function openGlossary(", "المصطلحات القانونية"), ("const AI_CV = 831;", "نسخة TAHIRO AI 831"),
                     ("libHot", "المواد الأكثر وروداً")]:
    ok(needle in app, f"التطبيق: {what} غائب")
ok(app.count("sel:Array.isArray(a.sel) ? a.sel : [], v:2 }") == 2, "التطبيق: أجوبة التحدي لا تحمل v:2 (الترتيب الجديد)")
for k in ("pkSub", "pkMix", "txSense", "aodT", "dlT", "dlQ", "glT", "glQuiz", "libHot"):
    ok(len(re.findall(rf"\b{k}:'", app)) == 3, f"التطبيق: النص {k} ليس بثلاث لغات")
fn = (ROOT / "supabase" / "functions" / "qt-ai" / "index.ts").read_text(encoding="utf-8")
ok("const newPos = (q: Item, sel: number[], cv: number)" in fn and "newPos(q, [...new Set(" in fn, "qt-ai: «لماذا أخطأت؟» لا يترجم اختيار النسخ القديمة")
ok("qt_law_hunt" in fn and "qt_kb_hunt" in fn and "qt_expand" in fn and "فلا تقف عند «لم أجد»" in fn, "qt-ai: البحث بالمعنى غائب")
mig = (ROOT / "supabase" / "migrations" / "20261228000000_qanoun_tahiro_v831.sql").read_text(encoding="utf-8")
ok("force_custom_plan" in mig and "create or replace function public.qt_law_hunt" in mig and "array_position" in mig,
   "هجرة v8.31: البحث بالمعنى أو خطط الاستعلام أو ترجمة أجوبة التحدي غائبة")

if fails:
    print(f"✗ {len(fails)} فشلاً:")
    for m in fails[:60]:
        print("  -", m)
    sys.exit(1)
print(f"✓ v8.31: {total} أجلاً في {len(dl_files)} قانوناً؛ {len(src)} مصطلحاً؛ معجم المرادفات ({len(syn)} مجموعة) في فهرس المكتبة؛ "
      f"{len(multi)} فرعاً متعدد القوانين؛ والتطبيق والخادم بما أضافه الإصدار.")
