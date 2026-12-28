#!/usr/bin/env python3
"""يحرس المكتبة الخاصة لـ TAHIRO AI (v8.12، والحزم الإضافية في v8.31.1): مراجع يقرؤها الخادم وحده، فلا تصل إلى المستودع العام ولا إلى التطبيق ولا إلى الموقع.
  • private/ في ‎.gitignore (وgit يتجاهله فعلاً)، وscripts/push-to-github.sh يرفض دفع أي ملف منه.
  • البناء (build.py) وتطبيق الهاتف (tools/cap-web.mjs) والاستضافة (firebase.json) لا تقرأ private/، والعميل لا يستدعي دوال qt_doc.
  • أداة النشر ترفعها بالخطوة 5د إلى qt_doc، والدالة لا تعيد منها شيئاً إلى العميل (لا عنوان ولا نص ولا عدد إلا لسرّ المؤلف).
  • إن كانت المكتبة على هذا الجهاز: لا مقطع منها في أي ملف من ملفات المستودع العام ولا في dist/.
"""
import json, re, subprocess, sys, pathlib, random

ROOT = pathlib.Path(__file__).resolve().parent.parent
fails = []


def ok(cond, msg):
    if not cond:
        fails.append(msg)
        print("✗", msg)


gi = (ROOT / ".gitignore").read_text(encoding="utf-8")
ok(re.search(r"^/private/\s*$", gi, re.M), ".gitignore: السطر /private/ غير موجود")
try:
    r = subprocess.run(["git", "check-ignore", "-q", "private/doctrine/c00.json"], cwd=ROOT)
    ok(r.returncode == 0, "git لا يتجاهل private/doctrine")
    r = subprocess.run(["git", "check-ignore", "-q", "private/doctrine-add/cpc5825/c00.json"], cwd=ROOT)
    ok(r.returncode == 0, "git لا يتجاهل private/doctrine-add (الحزم الإضافية، v8.31.1)")
    tracked = subprocess.run(["git", "ls-files", "private"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    ok(not tracked, f"ملفات من private/ في المستودع: {tracked[:200]}")
except FileNotFoundError:
    pass
push = (ROOT / "scripts" / "push-to-github.sh").read_text(encoding="utf-8")
ok("grep -E '^private/'" in push and "المكتبة الخاصة" in push, "push-to-github.sh: لا حارس لملفات private/")
for f in ("build.py", "tools/cap-web.mjs", "firebase.json", "src/app.html", "src/site.html"):
    p = ROOT / f
    if p.exists():
        t = p.read_text(encoding="utf-8")
        ok("private/" not in t and "qt_doc" not in t, f"{f}: يذكر private/ أو qt_doc")
dc = (ROOT / "tools" / "deploy-cloud.mjs").read_text(encoding="utf-8")
du = (ROOT / "tools" / "doctrine-upload.mjs").read_text(encoding="utf-8")
ok("step('5د'" in dc and "uploadDoctrine(" in dc and "'private', 'doctrine'" in du and "qt_doc_load" in du and "qt_doc_prune" in du,
   "deploy-cloud.mjs: لا خطوة 5د لرفع المكتبة الخاصة")
ok("'private', 'doctrine-add'" in du and "qt_doc_pack_stamp" in du and "qt_doc_pack_prune" in du,
   "doctrine-upload.mjs: لا رفع للحزم الإضافية (v8.31.1)")
m8311 = (ROOT / "supabase" / "migrations" / "20261228100000_qanoun_tahiro_v8311.sql").read_text(encoding="utf-8")
ok("revoke execute on function public.qt_doc_pack_stamp(text), public.qt_doc_pack_prune(text,text) from public, anon, authenticated" in m8311,
   "هجرة v8.31.1: دالتا الحزم مفتوحتان للعميل")
m8312 = (ROOT / "supabase" / "migrations" / "20261228200000_qanoun_tahiro_v8312.sql").read_text(encoding="utf-8")
ok("revoke execute on function public.qt_doc_pack_claim(text, text[]) from public, anon, authenticated" in m8312
   and "grant execute on function public.qt_doc_pack_claim(text, text[]) to service_role" in m8312,
   "هجرة v8.31.2: دالة إحلال الحزمة محل النسخة القديمة مفتوحة للعميل")
ok("qt_doc_pack_claim" in du and "!packDocs.has(r.doc)" in du and "!packDocs.has(d.doc)" in du,
   "doctrine-upload.mjs: مراجع الحزم تُرفع مع المكتبة الأصلية، أو لا تُحذف نسختها القديمة (v8.31.2)")
ok("libProblem(lib)" in du and "res.main = 'skipped'" in du and "res.packs[pack] = 'skipped'" in du,
   "doctrine-upload.mjs: مكتبة ناقصة على الجهاز تُرفع فيحذف qt_doc_prune من الخادم ما ليس فيها (v8.31.2)")
vd = (ROOT / "tools" / "verify-deploy.mjs").read_text(encoding="utf-8")
ok("rm -f private" not in vd, "verify-deploy.mjs: ينصح بحذف ملفات المكتبة الخاصة")
fn = (ROOT / "supabase" / "functions" / "qt-ai" / "index.ts").read_text(encoding="utf-8")
data = fn[fn.index("  const guard = !chk.lib.length, aiGuard = !chk.ai.length;"):fn.index("// سؤال بالصوت")]
ok("docs" not in data.split("const data = {")[1].split("};")[0], "qt-ai: المكتبة الخاصة في جواب العميل")
ok("title" not in fn[fn.index("function docBlock"):fn.index("// لا نقل حرفي")], "qt-ai: عنوان المرجع يصل إلى النموذج")
mig = (ROOT / "supabase" / "migrations" / "20261220000000_qanoun_tahiro_v812.sql").read_text(encoding="utf-8")
ok("revoke all on public.qt_doc, public.qt_doc_src, public.qt_doc_df from anon, authenticated" in mig, "الهجرة: الجداول مفتوحة للعميل")

# لا مقطع من المكتبة الخاصة في ملفات المستودع العام (إن كانت المكتبة على هذا الجهاز)
pd = ROOT / "private" / "doctrine"
n = 0
# المكتبة الأصلية والحزم الإضافية (v8.31.1)، ما كان منها على هذا الجهاز
packs = [pd] + sorted((ROOT / "private" / "doctrine-add").glob("*/")) if (ROOT / "private" / "doctrine-add").exists() else [pd]
if any((p / "index.json").exists() for p in packs):
    rows = [r for p in packs if (p / "index.json").exists() for f in sorted(p.glob("c*.json")) for r in json.loads(f.read_text(encoding="utf-8"))]
    random.seed(7)
    probes = []
    for r in random.sample(rows, min(300, len(rows))):
        w = r["text"].split()
        if len(w) >= 24: probes.append(" ".join(w[8:20]))
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout.split()
    files += [str(p.relative_to(ROOT)) for p in (ROOT / "dist").rglob("*") if p.is_file() and p.suffix in (".html", ".json", ".js", ".txt", ".md")] \
        if (ROOT / "dist").exists() else []
    big = ""
    for f in files:
        p = ROOT / f
        if p.suffix.lower() in (".png", ".jpg", ".webp", ".ttf", ".woff2", ".jks", ".zip", ".pdf") or not p.is_file(): continue
        try: big += p.read_text(encoding="utf-8") + "\n"
        except Exception: pass
    # ما يقتبسه المرجع من نص قانون أو قرار أو سؤال في البنك (نصوص رسمية منشورة في المكتبة) ليس من تعبير المرجع: لا يُعد تسرباً
    def strings(v):
        if isinstance(v, str): yield v
        elif isinstance(v, dict): yield from (y for x in v.values() for y in strings(x))
        elif isinstance(v, list): yield from (y for x in v for y in strings(x))
    flat = lambda t: re.sub(r"\s+", " ", t)
    official = flat(" ".join(x for g in ("data/corpus/*.json", "data/juris/*.json", "data/batch-*.json") for p in ROOT.glob(g)
                             for x in strings(json.loads(p.read_text(encoding="utf-8")))))
    probes = [x for x in probes if x not in official]
    big = flat(big)
    hits = [x for x in probes if x in big]
    n = len(probes)
    ok(not hits, f"{len(hits)} مقطعاً من المكتبة الخاصة في ملفات المستودع العام أو dist/: «{hits[0][:60] if hits else ''}»")

# v8.31.1: أداة المكتبة الخاصة — حرف بلا مقابل داخل الكلمة، وفاصلة يقرؤها الـ OCR همزة، ورؤوس الصفحات التي شوّه الـ OCR حروفها
sys.path.insert(0, str(ROOT / "tools"))
import build_doctrine as BD  # noqa: E402
ok(BD.fixtext("على عاتق القا\ufffdضي وحق التقا\ufffdضي") == "على عاتق القاضي وحق التقاضي" and "\ufffd" in BD.fixtext("\ufffd\ufffd abc"),
   "build_doctrine: الحرف بلا مقابل داخل الكلمة العربية لا يُحذف أو يُحذف خارجها")
BD.VOCAB.clear(); BD.VOCAB.update({"البيع", "المقدم", "جزء", "عبء", "القضاء"})
ok(BD.ocr_fix("قبل البيعء بالثمن أو المقدمء القاضي. جزء من عبء الإثبات على القضاء.") ==
   "قبل البيع، بالثمن أو المقدم، القاضي. جزء من عبء الإثبات على القضاء.", "build_doctrine: الفاصلة التي قرأها الـ OCR همزة")
BD.VOCAB.update({"المسطري"})
ok([BD.clean_line(x) for x in ("يرتب اقح ً لهؤلاء", "يحدد الوأ ً المختص", "الإجراء المسطري ً الجديد", "ً على عاتق القاضي")] ==
   ["يرتب حقًا لهؤلاء", "يحدد أولًا المختص", "الإجراء المسطري الجديد", "على عاتق القاضي"], "build_doctrine: الكلمة ذات التنوين المقلوبة («اقح ً»)")
BD.VOCAB.clear()
body = "يقدم طلب إعادة النظر داخل الأجل القانوني من تاريخ تبليغ الحكم ويبين الطالب السبب الذي يستند إليه من الأسباب المحددة قانونا. "
SENT = ["تبت المحكمة في الطلب بعد استدعاء الأطراف وتبليغهم بالمذكرات.", "لا يوقف الطلب تنفيذ الحكم ما لم تأمر المحكمة بإيقافه.",
        "يرفق الطلب بنسخة من الحكم المطعون فيه وبما يثبت أداء الرسوم.", "يجوز للمحكمة أن تأمر بإجراء بحث أو خبرة قبل البت في الموضوع.",
        "يعد الحكم الصادر في الطلب قابلا للطعن وفق القواعد العامة.", "تراعى في حساب الأجل أيام العطل الرسمية وفق القانون.",
        "يقدم الطلب أمام المحكمة التي أصدرت الحكم المطعون فيه.", "يتعين على الطالب بيان السبب بوضوح ودقة في مقاله."]
heads = ["المجلس الأعلى للسلطة القضائية", "العجلس الأعلى للسلطة القضائية", "القجلنس الأعلئ للسلطة القضائية"]
pages = []
for i in range(40):
    top = ["القسم الثامن: إعادة النظر" if i % 4 else "القسم الثامن: إعادة النظم", f"المادة {400 + i}"] if i % 2 == 0 else [f"المادة {400 + i}"]
    mid = [SENT[(i + k) % len(SENT)] for k in range(6)] + [body + f"فقرة {i}."]
    pages.append("\n".join(top + mid + [f"{i} {heads[i % 3]}", "المعهد العالي للقضاء" if i % 3 else "المفهد العالي للقضاء"]))
lines = [[l for l in (BD.clean_line(x) for x in p.split("\n")) if l] for p in pages]
hd = BD.fuzzy_heads(lines)
ok(all(hd(h) for h in heads + ["المعهد العالي للقضاء", "المفهد العالي للقضاء", "القسم الثامن: إعادة النظر"]) and not hd("المادة 412")
   and not hd(body), "build_doctrine: رؤوس الصفحات المشوّهة وعنوان القسم المتناوب لا تُعرف، أو يُحذف معها عنوان المادة أو المتن")
txt = " ".join(t for _, t in BD.chunk_doc(pages))
ok("للسلطة" not in txt and "للقضاء" not in txt and "القسم الثامن" not in txt and "المادة 412" in txt and txt.count("فقرة") == 40,
   "build_doctrine: المقاطع بلا رؤوس الصفحات، وبعناوين المواد ومتنها كاملاً")

if fails:
    print(f"\n✗ {len(fails)} فحصاً فشل في حراسة المكتبة الخاصة")
    sys.exit(1)
print("✓ المكتبة الخاصة لـ TAHIRO AI خارج المستودع العام والتطبيق والموقع" + (f" ({n} عينة من مقاطعها لم تُوجد في أي ملف عام)" if n else ""))
