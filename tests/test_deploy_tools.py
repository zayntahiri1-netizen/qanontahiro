#!/usr/bin/env python3
"""أدوات النشر (v8.31.2):
  • حارس الإصدار (tools/version-guard.mjs، أول ما يشغّله tools/deploy-all.sh): لا تُنشر حزمة أقدم فوق أحدث، ولو كان آخر دفع
    على GitHub نفسه قديماً وقع خطأً؛ ويكتب أمر آخر حزمة؛ ولا يمنع شيئاً إن تعذّر الوصول إلى GitHub؛ ويُتخطّى عمداً بـ QT_SKIP=guard.
    والحارس في ملفين لا تحملهما حزمتا v8.31 وv8.31.1، فلا يمحوه إعادة فكّ إحداهما.
  • scripts/ci-errors.sh: أسطر الخطأ من سجل خطوة فاشلة تصير ملاحظات (::error) بلا تكرار ولا تحذيرات، وثمانية على الأكثر.
  • .github/qt-errors.json: أسطر ✗ في كل خطوة تصير ملاحظات، ومسجَّل في المسارات الثلاثة؛ وحدّ فحوص السحابة 45 دقيقة.
"""
import json, os, pathlib, re, shutil, subprocess, sys, tempfile, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
fails = []


def ok(cond, msg):
    if not cond:
        fails.append(msg)
        print("✗", msg)


def run(args, cwd, env=None):
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True, env={**os.environ, "GIT_TERMINAL_PROMPT": "0", **(env or {})})


tmp = pathlib.Path(tempfile.mkdtemp(prefix="qt-guard-test-"))
try:
    # مستودع «GitHub» محلي: v8.30 ثم v8.31 ثم v8.31.2 ثم دفع قديم وقع خطأً (v8.31)
    remote, seed = tmp / "remote.git", tmp / "seed"
    run(["git", "init", "-q", "--bare", str(remote)], tmp)
    run(["git", "init", "-q", str(seed)], tmp)
    for i, msg in enumerate(["قانون تاهيرو v8.30: 699 بنداً", "قانون تاهيرو v8.31: البحث بالمعنى", "قانون تاهيرو v8.31.2: إصلاح",
                             "قانون تاهيرو v8.31: البحث بالمعنى"]):
        (seed / "f.txt").write_text(str(i))
        run(["git", "add", "-A"], seed)
        run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", msg], seed)
    r = run(["git", "push", "-q", str(remote), "HEAD:refs/heads/main"], seed)
    ok(r.returncode == 0, f"تعذّر تحضير المستودع المحلي: {r.stderr[:200]}")
    proj = tmp / "proj"
    (proj / "tools").mkdir(parents=True)
    for f in ("version-guard.mjs", "deploy-all.sh"):
        shutil.copy(ROOT / "tools" / f, proj / "tools" / f)
    for d in ("site", "app"):
        (proj / "dist" / d).mkdir(parents=True)
        (proj / "dist" / d / "index.html").write_text("x")
    NO_RAW = {"QT_GUARD_RAW": "http://127.0.0.1:9/package.json"}

    def guard(ver, url=None, cmd=("node", "tools/version-guard.mjs"), extra=None):
        (proj / "package.json").write_text(json.dumps({"version": ver}))
        return run(list(cmd), proj, {"GH_URL": url or str(remote), **NO_RAW, **(extra or {})})

    r = guard("8.31.0")
    ok(r.returncode == 1 and "إصدارها 8.31،" in r.stdout and "آخر حزمة نُشرت 8.31.2" in r.stdout
       and "unzip -o /sdcard/Download/qanoun-tahiro-v8.31.2.zip -d ." in r.stdout and "لم يُرفع شيء" in r.stdout,
       f"الحارس لا يوقف حزمة أقدم (8.31 بعد 8.31.2، والدفع الأخير على GitHub قديم): {r.returncode} {r.stdout[-300:]}")
    r = guard("8.31.1")
    ok(r.returncode == 1 and "إصدارها 8.31.1،" in r.stdout, "الحارس لا يوقف 8.31.1 بعد 8.31.2")
    r = guard("8.31.2")
    ok(r.returncode == 0 and "8.31.2 هو آخر ما نُشر" in r.stdout, f"الحارس يوقف الإصدار نفسه: {r.stdout[-200:]}")
    r = guard("8.32.0")
    ok(r.returncode == 0 and "أحدث من آخر ما نُشر (8.31.2)" in r.stdout, "الحارس يوقف إصداراً أحدث")
    r = guard("8.20.0", url=str(tmp / "missing.git"))
    ok(r.returncode == 0 and "تعذّر الوصول" in r.stdout, "الحارس يمنع النشر حين يتعذر الوصول إلى GitHub")
    # البديل حين لا يتيسر git: package.json على GitHub
    srv = subprocess.Popen([sys.executable, "-I", "-m", "http.server", "8793", "--bind", "127.0.0.1"], cwd=seed,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        (seed / "package.json").write_text(json.dumps({"version": "8.31.2"}))
        import time
        for _ in range(50):
            try:
                import urllib.request
                urllib.request.urlopen("http://127.0.0.1:8793/package.json", timeout=1).read()
                break
            except Exception:
                time.sleep(0.1)
        r = guard("8.31.0", url=str(tmp / "missing.git"), extra={"QT_GUARD_RAW": "http://127.0.0.1:8793/package.json"})
        ok(r.returncode == 1 and "من package.json على GitHub" in r.stdout, f"الحارس لا يقرأ package.json على GitHub بديلاً: {r.stdout[-200:]}")
    finally:
        srv.terminate()
    # deploy-all.sh يشغّل الحارس أولاً، قبل أي خطوة، ويقول عنده توقف؛ وQT_SKIP=guard يتخطاه عمداً
    r = guard("8.31.0", cmd=("bash", "tools/deploy-all.sh"), extra={"QT_SKIP": "cloud,hosting,github"})
    ok(r.returncode != 0 and "✗ توقف النشر عند: حارس الإصدار" in r.stdout and "== 1/3" not in r.stdout,
       f"deploy-all.sh لا يوقف النشر عند حارس الإصدار: {r.stdout[-300:]}")
    r = guard("8.31.0", cmd=("bash", "tools/deploy-all.sh"), extra={"QT_SKIP": "guard,cloud,hosting,github"})
    ok(r.returncode == 0 and "✓ انتهى" in r.stdout, f"QT_SKIP=guard لا يتخطى الحارس: {r.stdout[-300:]}")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

da = (ROOT / "tools" / "deploy-all.sh").read_text(encoding="utf-8")
ok(da.index("node tools/version-guard.mjs") < da.index("node tools/deploy-cloud.mjs") < da.index("firebase-tools") < da.index("push-to-github.sh"),
   "deploy-all.sh: الحارس ليس أول خطوة")
# الحزمتان السابقتان لا تحملان ملفي الحارس، فإعادة فكّ إحداهما لا تمحوه
for z in ("qanoun-tahiro-v8.31.zip", "qanoun-tahiro-v8.31.1.zip"):
    for d in (ROOT.parent, pathlib.Path("/mnt/user-data/outputs")):
        if (d / z).exists():
            names = set(zipfile.ZipFile(d / z).namelist())
            ok("tools/deploy-all.sh" not in names and "tools/version-guard.mjs" not in names, f"{z} يحمل ملف الحارس فيمحوه")
            break

# ci-errors.sh: أسطر الخطأ ملاحظاتٍ
log = tmp.with_suffix(".log")
log.write_text("\n".join([
    "CompileSwift normal arm64 /Users/runner/work/qanontahiro/qanontahiro/ios/App/App/AppDelegate.swift",
    "/Users/runner/work/qanontahiro/qanontahiro/ios/App/App/AppDelegate.swift:12:5: error: cannot find 'Foo' in scope",
    "/Users/runner/work/qanontahiro/qanontahiro/ios/App/App/AppDelegate.swift:12:5: error: cannot find 'Foo' in scope",
    "warning: Run script build phase 'X' will be run during every build",
    "note: 0 errors, 1 warning",
    "error: No profiles for 'com.qanontahiro.app' were found: 100% sure",
    "** ARCHIVE FAILED **",
    "The following build commands failed:",
    "*** Error: Error uploading 'App.ipa'.",
    "ERROR ITMS-90189: Redundant Binary Upload.",
    "  ✗ test failed here",
    "fatal: unable to access",
    "npm error code ERESOLVE",
    "error: one more", "error: and more", "error: too many",
]) + "\n", encoding="utf-8")
r = run(["bash", str(ROOT / "scripts" / "ci-errors.sh"), "Archive (xcodebuild)", str(log)], ROOT)
ann = [l for l in r.stdout.splitlines() if l.startswith("::error")]
ok(len(ann) == 8 and all(l.startswith("::error title=Archive (xcodebuild)::") for l in ann), f"ci-errors.sh: {len(ann)} ملاحظة: {ann[:2]}")
ok(ann and "ios/App/App/AppDelegate.swift:12:5: error: cannot find 'Foo' in scope" in ann[0] and "/Users/runner" not in ann[0],
   "ci-errors.sh: سطر خطأ xcodebuild لا يصير ملاحظة مختصرة المسار")
ok(any("100%25 sure" in l for l in ann) and not any("warning" in l or "0 errors" in l for l in ann), "ci-errors.sh: الترميز أو التحذيرات")
ok(sum("cannot find 'Foo'" in l for l in ann) == 1, "ci-errors.sh: يكرر السطر نفسه")
ok("----- آخر السجل (Archive (xcodebuild)) -----" in r.stdout and r.returncode == 0, "ci-errors.sh: لا يطبع آخر السجل")
r = run(["bash", str(ROOT / "scripts" / "ci-errors.sh"), "x", str(tmp / "none.log")], ROOT)
ok(r.stdout.strip() == "::error title=x::(no log)", "ci-errors.sh: سجل مفقود")
log.unlink()

# الملاحظات من أسطر ✗، ومسجَّلة في المسارات الثلاثة
pm = json.loads((ROOT / ".github" / "qt-errors.json").read_text(encoding="utf-8"))["problemMatcher"][0]
rx = re.compile(pm["pattern"][0]["regexp"])
ok(rx.match("✗ deploy-cloud.mjs: لا خطوة") and rx.match("  ✗ 1 فحصاً فشل") and not rx.match("✓ نجح") and not rx.match("a ✗ b")
   and pm["severity"] == "error", "qt-errors.json: نمط أسطر ✗")
for f in ("bank.yml", "android.yml", "ios.yml"):
    w = (ROOT / ".github" / "workflows" / f).read_text(encoding="utf-8")
    ok(w.count("::add-matcher::.github/qt-errors.json") == w.count("actions/checkout@v7"), f"{f}: الملاحظات من أسطر ✗ غير مسجَّلة بعد كل checkout")
ios = (ROOT / ".github" / "workflows" / "ios.yml").read_text(encoding="utf-8")
for t in ("Archive (xcodebuild)", "Export (xcodebuild)", "Simulator build (xcodebuild)", "Upload to TestFlight (altool)", "npm install", "cap add ios"):
    ok(f'bash scripts/ci-errors.sh "{t}"' in ios, f"ios.yml: خطوة «{t}» لا تكتب أسطر خطئها ملاحظات")
ok("| tail" not in ios, "ios.yml: ما زالت خطوة تمرر xcodebuild إلى tail فيضيع خطؤها")
bank = (ROOT / ".github" / "workflows" / "bank.yml").read_text(encoding="utf-8")
ok(re.search(r"name: Supabase SQL[^\n]*\n\s+runs-on: ubuntu-latest\n(?:\s+#[^\n]*\n)?\s+timeout-minutes: 45\n", bank), "bank.yml: حدّ فحوص السحابة ليس 45 دقيقة")
ok("tests/test_deploy_tools.py" in bank, "bank.yml: لا يشغّل tests/test_deploy_tools.py")

if fails:
    print(f"\n✗ {len(fails)} فحصاً فشل في أدوات النشر")
    sys.exit(1)
print("✓ أدوات النشر: حارس الإصدار (لا حزمة أقدم فوق أحدث)، وأسطر الخطأ ملاحظاتٍ في GitHub Actions، وحدّ الفحوص 45 دقيقة")
