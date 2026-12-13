#!/usr/bin/env python3
"""الإعلانات (v8.7): app-ads.txt وخريطة مصادر الإعلان ومسار AppGallery — دون شبكة ولا Gradle.

  • config/app-ads.txt: صيغة IAB لكل سجل، ولا تكرار، والحسابات المباشرة الثلاثة (AdMob وUnity Ads وPangle)،
    وقسم الموزعين مرتب بالنطاق — ومدقق build.py يرفض كل طفرة: سجل مكرر، أو مسافة زائدة، أو نوع بحروف صغيرة،
    أو حساب مباشر وموزّع معاً، أو غياب سطر مباشر، أو محارف غير لاتينية، أو سطر Unity/Pangle معطوب في ad-sources.json
  • الموقع ينشر الملف نفسه حرفاً بحرف (dist/site/app-ads.txt)
  • config/cloud.json ← unity (نسخة AppGallery) يطابق config/ad-sources.json، وخريطة الوساطة تشير إلى وحدات AdMob موجودة
  • مسار AppGallery: الإضافة الأصلية والمحرّك والجسر في أماكنها، ونسخة Google Play لا تحمل المحرّك
  • الصفحات القانونية الثلاث تذكر Unity Ads وPangle بلغاتها الأربع، ونسخة AppGallery
التشغيل: python3 tests/test_ads.py (بعد python3 build.py لفحص نسخة الموقع)
"""
import importlib.util, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).parent.parent
spec = importlib.util.spec_from_file_location("qt_build", ROOT / "build.py")
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

fails, n = [], 0
def ok(c, m):
    global n
    n += 1
    if not c:
        fails.append(m)

cloud = json.loads((ROOT / "config" / "cloud.json").read_text(encoding="utf-8"))
src = json.loads((ROOT / "config" / "ad-sources.json").read_text(encoding="utf-8"))
txt = (ROOT / "config" / "app-ads.txt").read_text(encoding="utf-8")

# ---------- app-ads.txt كما هو ----------
ok(B.app_ads_txt(cloud) == txt, "مدقق build.py يرفض config/app-ads.txt الحالي أو يغيّره")
recs = [l for l in txt.split("\n") if l and not l.startswith("#")]
direct = [l for l in recs if ", DIRECT" in l]
resell = [l for l in recs if ", RESELLER" in l]
ADMOB, UNITY, PANGLE = cloud["admob"]["appAdsTxt"], src["unity"]["appAdsTxt"], src["pangle"]["appAdsTxt"]
ok(direct == [ADMOB, UNITY, PANGLE], f"الحسابات المباشرة ليست AdMob ثم Unity ثم Pangle: {direct}")
ok(UNITY == "unity.com, 23777771, DIRECT, 96cabb5fbdde37a7" and PANGLE == "pangleglobal.com, 5047808, DIRECT",
   "سطرا Unity وPangle المباشران ليسا كما أعطتهما الشبكتان")
ok(len(recs) == len(set(recs)) == 166 and len(resell) == 163, f"عدد السجلات {len(recs)} (المنتظر 166: 3 مباشرة و163 موزعاً)")
doms = [l.split(",")[0] for l in resell]
ok(doms == sorted(doms), "قسم الموزعين غير مرتب بالنطاق")
ok(txt.index(PANGLE) < txt.index(resell[0]), "الحسابات المباشرة ليست في أول الملف")

# ---------- طفرات يجب أن يرفضها المدقق ----------
def rejects(text, sources=None):
    try:
        B.app_ads_txt(cloud, text=text, sources=src if sources is None else sources)
    except SystemExit:
        return True
    return False
r0 = resell[0]
MUT = {
    "سجل مكرر": txt + r0 + "\n",
    "مسافة مزدوجة": txt.replace(r0, r0.replace(", ", ",  ", 1)),
    "مسافة في آخر السطر": txt.replace(r0, r0 + " "),
    "نوع بحروف صغيرة": txt.replace(r0, r0.replace("RESELLER", "reseller")),
    "حساب مباشر وموزّع معاً": txt + "unity.com, 23777771, RESELLER\n",
    "سطر Pangle المباشر مفقود": txt.replace(PANGLE + "\n", ""),
    "سطر AdMob المباشر مفقود": txt.replace(ADMOB + "\n", ""),
    "سطر Unity المباشر مفقود": txt.replace(UNITY + "\n", ""),
    "تعليق عربي": txt + "# موزعون\n",
    "دون سطر جديد في آخره": txt.rstrip("\n"),
    "حقل ناقص": txt + "example.com, RESELLER\n",
}
for name, text in MUT.items():
    ok(rejects(text), "المدقق لم يرفض: " + name)
bad = json.loads(json.dumps(src)); bad["pangle"]["appAdsTxt"] = "pangleglobal.com, 5047808, RESELLER"
ok(rejects(txt, bad), "المدقق لم يرفض سطر Pangle معطوباً في ad-sources.json")
ok(not rejects(txt + "\n# trailing comment\n"), "المدقق يرفض تعليقاً إنجليزياً وسطراً فارغاً")

# ---------- الموقع ----------
site = ROOT / "dist" / "site" / "app-ads.txt"
if site.exists():
    ok(site.read_text(encoding="utf-8") == txt, "dist/site/app-ads.txt لا يطابق config/app-ads.txt حرفاً بحرف")

# ---------- الإعداد: نسخة AppGallery وخريطة الوساطة ----------
u = cloud.get("unity") or {}
h = u.get("huawei") or {}
ok(re.fullmatch(r"\d{5,12}", str(h.get("game") or u.get("game") or "")) is not None, "cloud.json ← unity.game ليس معرّف لعبة رقمياً")
ok(str(u.get("game")) == src["unity"]["gameId"], "معرّف لعبة Unity مختلف بين cloud.json وad-sources.json")
ok(all(isinstance(h.get(k), str) and h[k].strip() for k in ("banner", "interstitial", "rewarded")),
   "cloud.json ← unity.huawei ينقصه موضع الشريط أو البيني أو المكافأة")
ok(all(re.fullmatch(r"\d{6,12}", v) for v in src["pangle"]["placements"].values()), "معرّف موضع Pangle غير رقمي")
ok(src["pangle"].get("appId") == "8951252" and src["pangle"].get("accountId") == "5047808", "معرّف تطبيق Pangle (8951252) أو حسابه (5047808) ليس كما أعطته لوحة Pangle")
for row in src["mediation"]:
    ok(row["admob"] in cloud["admob"] and cloud["admob"][row["admob"]].startswith("ca-app-pub-"), f"وحدة AdMob «{row['admob']}» غير موجودة في cloud.json")
    ok(row["pangle"] == src["pangle"]["placements"].get(row["format"]), f"موضع Pangle لـ {row['format']} يخالف قائمة المواضع")
    if row["unity"]:
        ok(row["unity"] == src["unity"]["placements"].get(row["format"]), f"موضع Unity لـ {row['format']} يخالف قائمة المواضع")
ok({r["format"] for r in src["mediation"] if r["unity"]} == {"banner", "interstitial", "rewarded"},
   "Unity Ads في الوساطة لغير الشريط والبيني والمكافأة")

# ---------- مسار AppGallery في الشيفرة ----------
java = (ROOT / "native" / "android" / "UnityAdsPlugin.java").read_text(encoding="utf-8")
drv = (ROOT / "native" / "unity-ads.js").read_text(encoding="utf-8")
bridge = (ROOT / "native" / "bridge.js").read_text(encoding="utf-8")
capweb = (ROOT / "tools" / "cap-web.mjs").read_text(encoding="utf-8")
hook = (ROOT / "scripts" / "qt-android-hook.cjs").read_text(encoding="utf-8")
ok('@CapacitorPlugin(name = "UnityAds")' in java and "com.google" not in java, "UnityAdsPlugin.java: اسم الإضافة، ولا شيء من Google")
for m in ("initialize", "loadAd", "showAd", "showBanner", "hideBanner", "resumeBanner", "removeBanner"):
    ok(re.search(rf"@PluginMethod\s+public void {m}\(final PluginCall call\)", java) and f"U.{m}(" in drv,
       f"الدالة {m}: غير معلنة في الإضافة الأصلية أو غير مستعملة في المحرّك")
ok("window.QT_UNITY = function" in drv and "window.QT_UNITY = function" not in bridge, "المحرّك خارج native/unity-ads.js")
ok(re.search(r"STORE === 'huawei' \? fs\.readFileSync\(UNITY", capweb) is not None, "cap-web لا يُلحق المحرّك بنسخة AppGallery وحدها")
for v in ("play-services-ads:25.5.0", "unity-ads:4.22.0", "mediation:unity:4.22.0.0", "mediation:pangle:8.4.0.5.0"):
    ok(v in hook, "إصدار الوساطة في الخطاف: " + v)
app = (ROOT / "src" / "app.html").read_text(encoding="utf-8")
ok("QT_CAP.store==='huawei'" in app and "adTestU:" in app and "!ADS.units.appOpen" in app,
   "التطبيق: لا إحصاءات في AppGallery، ووسم Unity التجريبي، ولا شاشة فتح دون وحدتها")

# ---------- البناء في GitHub Actions: نكهتان وملفات مستقلة ----------
wf = (ROOT / ".github" / "workflows" / "android.yml").read_text(encoding="utf-8")
ok("flavor: ${{ fromJSON(" in wf and '\'["gms","huawei"]\'' in wf and "QT_STORE: ${{ matrix.flavor }}" in wf,
   "android.yml: النكهتان gms (الافتراضية) وhuawei في مهمتين متوازيتين")
gradle = wf.split("- name: Gradle", 1)[1].split("- name:", 1)[0]
# v8.9: المهام في متغير TASKS يبنيه build() بمحاولات الشبكة الأصبر (وإعادة gms دون Pangle إن سقط)
ok(re.search(r'QT_STORE" = "huawei" \]; then TASKS="assembleRelease"\s+#', gradle) is not None
   and re.search(r'else TASKS="assembleRelease bundleRelease"; fi', gradle) is not None
   and re.search(r'build\(\)\{ \./gradlew --no-daemon --stacktrace \$NET \$TASKS ', gradle) is not None,
   "android.yml: huawei ← APK وحده، وgms ← AAB ومعه APK")
ok('QT_PANGLE=off node scripts/qt-android-hook.cjs' in gradle and 'QT_PANGLE_FALLBACK=1' in gradle and 'build 2' in gradle,
   "android.yml: gms الساقط مع Pangle يُعاد مرة واحدة دونه")
for art in ("gms-google-play-aab-", "gms-test-apk-", "huawei-appgallery-apk-", "-debug-apk-"):
    ok(art in wf, "android.yml: Artifact مستقل " + art)
ok(wf.count("uses: actions/upload-artifact@") == 2 and "env.ART_AAB != ''" in wf, "android.yml: رفع AAB وAPK كلٌّ في Artifact وحده")
ok("sensitive permission $p in the $QT_STORE APK" in wf and "QUERY_ALL_PACKAGES" in wf, "android.yml: فحص الأذونات الحساسة في الحزمة")
for needle in ("play-services-ads(-lite|-base|-api)?:", "com\\.google\\.android\\.ump", "com\\.google\\.ads\\.mediation",
               "'Lcom/google/android/gms/ads/MobileAds;'", "'Lcom/google/android/ump/'", "Lcom/unity3d/ads/UnityAds;"):
    ok(needle in wf, "android.yml: فحص نكهة huawei الآلي ينقصه " + needle)

# ---------- الصفحات القانونية ----------
for page in ("privacy", "terms", "delete-data"):
    s = (ROOT / "src" / f"{page}.html").read_text(encoding="utf-8")
    ok(s.count("Unity Ads") >= 4 and s.count("Pangle") >= 4 and s.count("AppGallery") >= 4,
       f"{page}.html لا يذكر Unity Ads وPangle وAppGallery بلغاته الأربع")

print("\n".join("✗ " + f for f in fails) if fails else f"✓ الإعلانات: {n} فحصاً — app-ads.txt (166 سجلاً) ووساطة AdMob ومسار AppGallery")
sys.exit(1 if fails else 0)
