#!/usr/bin/env python3
"""يحرس المكتبة الخاصة لـ TAHIRO AI (v8.12): مراجع يقرؤها الخادم وحده، فلا تصل إلى المستودع العام ولا إلى التطبيق ولا إلى الموقع.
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
ok("step('5د'" in dc and "'private', 'doctrine'" in dc and "qt_doc_load" in dc and "qt_doc_prune" in dc, "deploy-cloud.mjs: لا خطوة 5د لرفع المكتبة الخاصة")
fn = (ROOT / "supabase" / "functions" / "qt-ai" / "index.ts").read_text(encoding="utf-8")
data = fn[fn.index("  const guard = !chk.lib.length, aiGuard = !chk.ai.length;"):fn.index("// سؤال بالصوت")]
ok("docs" not in data.split("const data = {")[1].split("};")[0], "qt-ai: المكتبة الخاصة في جواب العميل")
ok("title" not in fn[fn.index("function docBlock"):fn.index("// لا نقل حرفي")], "qt-ai: عنوان المرجع يصل إلى النموذج")
mig = (ROOT / "supabase" / "migrations" / "20261220000000_qanoun_tahiro_v812.sql").read_text(encoding="utf-8")
ok("revoke all on public.qt_doc, public.qt_doc_src, public.qt_doc_df from anon, authenticated" in mig, "الهجرة: الجداول مفتوحة للعميل")

# لا مقطع من المكتبة الخاصة في ملفات المستودع العام (إن كانت المكتبة على هذا الجهاز)
pd = ROOT / "private" / "doctrine"
n = 0
if (pd / "index.json").exists():
    rows = [r for f in sorted(pd.glob("c*.json")) for r in json.loads(f.read_text(encoding="utf-8"))]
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

if fails:
    print(f"\n✗ {len(fails)} فحصاً فشل في حراسة المكتبة الخاصة")
    sys.exit(1)
print("✓ المكتبة الخاصة لـ TAHIRO AI خارج المستودع العام والتطبيق والموقع" + (f" ({n} عينة من مقاطعها لم تُوجد في أي ملف عام)" if n else ""))
