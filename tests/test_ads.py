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

# ---------- v8.18: Google AdSense في الموقع ونسخة الويب ----------
A = cloud.get("adsense") or {}
ok(A.get("client") == "ca-pub-1725525147318224" and A.get("adsTxt") == "google.com, pub-1725525147318224, DIRECT, f08c47fec0942fa0",
   "cloud.json ← adsense: الحساب وسطر ads.txt ليسا كما أعطاهما AdSense")
ok((A.get("display"), A.get("infeed"), A.get("infeedKey"), A.get("inarticle"), A.get("multiplex")) ==
   ("4955723750", "5829821724", "-fb+5w+4e-db+86", "7385098474", "5968909176"), "cloud.json ← adsense: أرقام الوحدات الأربع ليست كما أعطاها AdSense")
ok(A.get("rewarded", None) == "" or (A.get("rewarded") or "").isdigit(), "cloud.json ← adsense.rewarded فارغ أو رقم وحدة")
ok(B.adsense_cfg(cloud)["client"] == A["client"], "مدقق AdSense في build.py يرفض الإعداد الحالي")
def ad_rejects(patch):
    c = json.loads(json.dumps(cloud)); c["adsense"].update(patch)
    try: B.adsense_cfg(c)
    except SystemExit: return True
    return False
for name, patch in (("حساب بلا ca-pub", {"client": "pub-1725525147318224"}), ("حساب ناقص رقماً", {"client": "ca-pub-172552514731822"}),
                    ("سطر ads.txt لحساب آخر", {"adsTxt": "google.com, pub-1111111111111111, DIRECT, f08c47fec0942fa0"}),
                    ("سطر ads.txt RESELLER", {"adsTxt": "google.com, pub-1725525147318224, RESELLER, f08c47fec0942fa0"}),
                    ("وحدة بحروف", {"display": "49557x3750"}), ("وحدة المكافأة بحروف", {"rewarded": "abc"}),
                    ("مفتاح تخطيط فارغ", {"infeedKey": ""})):
    ok(ad_rejects(patch), "مدقق AdSense لم يرفض: " + name)
# ---------- v8.22: Google Ad Manager — إعلان المكافأة في نسخة الويب ----------
G = cloud.get("admanager") or {}
ok(G.get("rewarded") == "/23415056599/qanon_web_rewarded" and G.get("adsTxt") == [], "cloud.json ← admanager: وحدة المكافأة كما أنشأها المؤلف، ولا أسطر ads.txt إضافية")
ok(B.admanager_cfg(cloud) == {"rewarded": "/23415056599/qanon_web_rewarded", "adsTxt": []}, "مدقق Ad Manager في build.py يرفض الإعداد الحالي")
def gam_rejects(patch, drop=None):
    c = json.loads(json.dumps(cloud)); c["admanager"].update(patch)
    if drop: c.pop(drop)
    try: B.admanager_cfg(c)
    except SystemExit: return True
    return False
for name, patch in (("مسار بلا شرطة أولى", {"rewarded": "23415056599/qanon_web_rewarded"}), ("رمز شبكة بحروف", {"rewarded": "/2341505659x/qanon_web_rewarded"}),
                    ("وحدة بمسافة", {"rewarded": "/23415056599/qanon web"}), ("وحدة برابط", {"rewarded": "https://evil.example/gpt.js"}),
                    ("سطر ads.txt مشوّه", {"adsTxt": ["google.com, pub-123, DIRECT, f08c47fec0942fa0"]}),
                    ("سطر ads.txt يكرر AdSense", {"adsTxt": [A["adsTxt"]]}),
                    ("adsTxt نص لا قائمة", {"adsTxt": "google.com, pub-1111111111111111, DIRECT, f08c47fec0942fa0"}),
                    ("سطر ads.txt مكرر", {"adsTxt": ["google.com, pub-1111111111111111, DIRECT, f08c47fec0942fa0"] * 2})):
    ok(gam_rejects(patch), "مدقق Ad Manager لم يرفض: " + name)
ok(gam_rejects({}, drop="adsense"), "مدقق Ad Manager قبل وحدة مكافأة دون إعداد AdSense (نسخة الويب)")
_c = json.loads(json.dumps(cloud)); _c["admanager"]["adsTxt"] = ["google.com, pub-1111111111111111, DIRECT, f08c47fec0942fa0"]
ok(B.admanager_cfg(_c)["adsTxt"] == ["google.com, pub-1111111111111111, DIRECT, f08c47fec0942fa0"], "مدقق Ad Manager يرفض سطر ads.txt صحيحاً لحساب مرتبط")
for page, n in (("privacy", 20), ("terms", 8)):
    s = (ROOT / "src" / f"{page}.html").read_text(encoding="utf-8")
    ok(s.count("Ad Manager") >= n, f"{page}.html لا يذكر Google Ad Manager في مواضعه بلغاته الأربع")
app_src = (ROOT / "src" / "app.html").read_text(encoding="utf-8")
ok("const GAM_LIB = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';" in app_src and app_src.count("gpt.js") == 1 and "gpubfiles" not in app_src
   and "makeRewardedVisible()" in app_src and "makeReady" not in app_src, "GPT من العنوان الرسمي وحده، وعرض الإعلان بـ makeRewardedVisible")
# v8.20: «الاستجابة لحظر الإعلانات» — العلامتان كما أعطاهما AdSense، ومدققهما يرفض المنسوخ ناقصاً أو لحساب آخر أو بروابط خارج Google
import base64, tempfile
abr_tag = B.ABR_FILE.read_text(encoding="utf-8")
abr_pro = B.ABR_PROTECT_FILE.read_text(encoding="utf-8")
head = B.adsense_abr(cloud, cloud["site"])
ok("https://fundingchoicesmessages.google.com/i/pub-1725525147318224?ers=1" in head and "googlefcPresent" in head and "window.__h82AlnkH6D91__(" in head
   and head.count("if(window.__qtAbr)") == 3 and 'location.hostname==="qanon-47831.web.app"' in head and "isNativePlatform()" in head,
   "علامات الاستجابة لحظر الإعلانات: العلامة وإشارتها ورسالة الحماية، كلها داخل شرط الموقع المعتمد ووضع الاختبار ولا تطبيق الهاتف")
ok("var s=" not in head.replace("(function(){var s=", ""), "علامة الاستجابة تُنشئ متغيراً عاماً في الصفحة (قد يصطدم بالتطبيق)")
def abr_rejects(tag=None, pro=None):
    d = pathlib.Path(tempfile.mkdtemp()); old = (B.ABR_FILE, B.ABR_PROTECT_FILE)
    (d / "a.html").write_text(abr_tag if tag is None else tag, encoding="utf-8"); (d / "p.html").write_text(abr_pro if pro is None else pro, encoding="utf-8")
    B.ABR_FILE, B.ABR_PROTECT_FILE = d / "a.html", d / "p.html"
    try: B.adsense_abr(cloud, cloud["site"])
    except SystemExit: return True
    finally: B.ABR_FILE, B.ABR_PROTECT_FILE = old
    return False
_b64 = re.search(r'window\.__\w+__\("([A-Za-z0-9+/=]+)"\)', abr_pro).group(1)
_cfg = json.loads(base64.b64decode(_b64)); _cfg[1][3] = "https://evil.example/b.js"
for name, kw in (("علامة لحساب آخر", {"tag": abr_tag.replace("pub-1725525147318224", "pub-1111111111111111")}),
                 ("علامة بلا إشارة googlefcPresent", {"tag": abr_tag.replace("googlefcPresent", "x")}),
                 ("علامة على نطاق آخر", {"tag": abr_tag.replace("fundingchoicesmessages.google.com", "fundingchoices.example.com")}),
                 ("رسالة حماية منسوخة ناقصة", {"pro": abr_pro[:-200] + "</script>"}),
                 ("رسالة حماية بوسمين", {"pro": abr_pro.replace("</script>", "</script><script>alert(1)</script>")}),
                 ("رسالة حماية لحساب آخر", {"pro": abr_pro.replace(_b64, base64.b64encode(json.dumps(["pub-1111111111111111"] + json.loads(base64.b64decode(_b64))[1:]).encode()).decode())}),
                 ("رسالة حماية برابط خارج Google", {"pro": abr_pro.replace(_b64, base64.b64encode(json.dumps(_cfg).encode()).decode())})):
    ok(abr_rejects(**kw), "مدقق الاستجابة لحظر الإعلانات لم يرفض: " + name)
ok(not abr_rejects(), "مدقق الاستجابة لحظر الإعلانات يرفض العلامتين كما أعطاهما AdSense")
site = ROOT / "dist" / "site"
if (site / "ads.txt").exists():
    ok((site / "ads.txt").read_text(encoding="utf-8") == A["adsTxt"] + "\n", "dist/site/ads.txt ليس سطر AdSense وحده")
    about = (site / "about.html").read_text(encoding="utf-8")
    for k in ("display", "inarticle", "infeed", "multiplex"):
        ok(about.count(f'data-ad="{k}"') == 1, f"صفحة التعريف: موضع {k} ليس واحداً")
    ok('"adsense":{"client":"ca-pub-1725525147318224"' in about and '"adsTxt"' not in about, "صفحة التعريف: إعداد AdSense لا يصل إليها (أو يصلها سطر ads.txt)")
    ok("location.hostname===new URL(C.site).hostname" in about and "pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" in about,
       "صفحة التعريف: الإعلانات لا تُحصر في الموقع المعتمد، أو رمز AdSense غائب")
    ok(about.index('data-ad="display"') > about.index('id="dq"') and about.index('data-ad="multiplex"') > about.index('id="get"'),
       "صفحة التعريف: الإعلان الصوري ليس بعد سؤال اليوم، أو المتعدد ليس آخر الصفحة")
    for f in ("privacy.html", "terms.html", "delete-data.html", "about-us.html", "contact.html", "404.html", "admin.html", "c/index.html", "r/index.html", "app/index.html"):
        t = (site / f).read_text(encoding="utf-8")
        ok("adsbygoogle" not in t and "data-ad-slot" not in t and "fundingchoicesmessages" not in t and "__qtAbr=" not in t,
           f"{f}: لا إعلانات ولا علامات الاستجابة لحظر الإعلانات في الصفحات القانونية وصفحات الروابط والخطأ ولوحة المؤلف")
    for f in ("index.html", "about.html"):
        t = (site / f).read_text(encoding="utf-8")
        ok(t.index(head) < t.index("</head>") and t.count(head) == 1, f"{f}: علامات الاستجابة لحظر الإعلانات ليست في <head> مرة واحدة")
    for f in (ROOT / "dist" / "app" / "index.html", ROOT / "www" / "index.html"):
        if f.exists():
            ok("fundingchoicesmessages" not in f.read_text(encoding="utf-8"), f"{f.relative_to(ROOT)}: علامات الاستجابة لحظر الإعلانات في أصل تطبيق الهاتف")
    root = (site / "index.html").read_text(encoding="utf-8")
    ok('id="adwLobby"' in root and "const adwWeb = () => !isNative()" in root and "adwHostOk()" in root, "نسخة الويب: وحدة AdSense لا تُحصر في الويب والموقع المعتمد")
    ok('"adsense":{"client":"ca-pub-1725525147318224"' in root, "نسخة الويب: إعداد AdSense لا يصل إلى التطبيق")
app = (ROOT / "src" / "app.html").read_text(encoding="utf-8")
ok("const tokAds = () => !!adsP() || adwRewardOk();" in app and "if(!A) return adwRewardOk() ? adwReward() : null;" in app,
   "إعلان المكافأة في الويب لا يمر بمسار التوكن نفسه")
ok("r.status==='viewed' ? true" in app and "google_ad_format:'rewarded'" in app, "مكافأة الويب لا تُمنح إلا لإعلان شوهد إلى آخره (status = viewed)")
# v8.19: رمز AdSense عند فتح الصفحة (رسائل الموافقة)، في الويب وحده، وقبل أي وحدة
boot = app[app.index("async function adwBoot(){"):app.index("function adwRewardLoad(")]
ok(boot.index("if(!adwWeb()) return;") < boot.index("adwScript();"), "نسخة الويب: رمز AdSense لا يُحمَّل عند الفتح، أو يُحمَّل خارج الويب والموقع المعتمد")
sh = (ROOT / "src" / "site.html").read_text(encoding="utf-8")
fa = sh[sh.index("function ads(){"):sh.index("const fill=el=>")]
ok("if(!host && !test) return;" in fa and fa.index("if(!host && !test) return;") < fa.index("document.head.appendChild(s);"),
   "صفحة التعريف: رمز AdSense لا يُحمَّل عند الفتح، أو يُحمَّل خارج الموقع المعتمد")
quiz = app[app.index("function openQuiz("):app.index("function showResults(")]
ok("adwSlot(" not in quiz and "adwSlot(" not in app[app.index("async function openTahiro("):app.index("async function openMap(")],
   "لا إعلان ويب في الأسئلة ولا في دردشة TAHIRO AI")
for page in ("privacy", "terms"):
    t = (ROOT / "src" / f"{page}.html").read_text(encoding="utf-8")
    ok(t.count("AdSense") >= 4, f"{page}.html لا يذكر Google AdSense بلغاته الأربع")
pv = (ROOT / "src" / "privacy.html").read_text(encoding="utf-8")
ok(pv.count("https://adssettings.google.com") == 4 and pv.count("https://www.aboutads.info/choices") == 4,
   "privacy.html: طريقة إيقاف الإعلانات المخصصة (إعدادات Google وaboutads.info) لا تظهر بلغاته الأربع")
ok("ولا إعلانات في نسخة iPhone ولا على الموقع ولا في نسخة الويب" not in pv and "There are no ads in the iPhone version or the web version" not in
   (ROOT / "src" / "terms.html").read_text(encoding="utf-8"), "الصفحات القانونية ما زالت تقول إن الموقع والويب بلا إعلانات")

print("\n".join("✗ " + f for f in fails) if fails else f"✓ الإعلانات: {n} فحصاً — app-ads.txt (166 سجلاً) ووساطة AdMob ومسار AppGallery، وAdSense وads.txt في الموقع ونسخة الويب")
sys.exit(1 if fails else 0)
