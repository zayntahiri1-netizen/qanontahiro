// =========================================================================
// قانون تاهيرو — خطاف capacitor:copy:after (يُشغّله Capacitor بعد كل cap add / copy / sync لأندرويد).
// مجلد android/ لا يُلتزم في المستودع: يولّده GitHub Actions من قالب Capacitor في كل بناء،
// وهذا الخطاف يعيد عليه كل ما يخص التطبيق، فيبقى البناء قابلاً للتكرار. كل خطوة لا تتكرر إن سبق تطبيقها،
// وكتل Gradle المعلَّمة (BEGIN/END) تُستبدل كاملة في كل تشغيل، فيصحّ التبديل بين النسختين في المجلد نفسه.
//
// نكهتان من المصدر نفسه (v8.7)، يحددهما QT_STORE ويطابقهما www/native.js (tools/cap-web.mjs):
//   gms    (الافتراضية) ← Google Play: Firebase بموافقة، وAdMob + الموافقة UMP، ووساطة AdMob بالمزايدة
//                        (Unity Ads وPangle) — كتلة QT-MEDIATION، وتُطفأ طارئاً بـ QT_MEDIATION=off،
//                        ويُطفأ Pangle وحده بـ QT_PANGLE=off (v8.9: تبقى وساطة Unity Ads)
//   huawei               ← AppGallery: لا google-services.json ولا Firebase ولا AdMob ولا إذن AD_ID من التطبيق؛
//                        Unity Ads مباشرة — كتلة QT-UNITY-DIRECT، ونسخ native/android/UnityAdsPlugin.java
//                        وتسجيله في MainActivity. (إقصاء إضافتي AdMob وFirebase نفسيهما يتم قبل cap add:
//                        android.includePlugins في capacitor.config.json، كما يفعل android.yml.)
//
//   1) google-services.json ← android/app (إحصاءات Firebase الأصلية؛ نسخة Google Play وحدها)
//   2) الأيقونات وشاشة البدء والألوان ← android/app/src/main/res (من resources/android/res)
//   3) AndroidManifest.xml:
//        • رابط العودة من Google: com.qanontahiro.app://auth-callback (VIEW/BROWSABLE على MainActivity)
//        • رابط «تحدَّ صديقاً» (v8.15): com.qanontahiro.app://duel/<الرمز>، و‎https://<الموقع>/c/<الرمز> (App Links بـ autoVerify)
//        • رابط «ادعُ صديقاً» (v8.16): com.qanontahiro.app://ref/<الرمز>، و‎https://<الموقع>/r/<الرمز> (في المرشحين أنفسهم)
//        • Google Play: الإحصاءات موقوفة افتراضياً حتى موافقة المستخدم، ولا تجمع Firebase Analytics معرّف الإعلانات؛
//          ومعرّف تطبيق AdMob (APPLICATION_ID) من config/cloud.json، وإذن AD_ID الذي تحتاجه الإعلانات
//        • الميكروفون (RECORD_AUDIO وMODIFY_AUDIO_SETTINGS) للجواب الشفوي بالصوت (v8) والسؤال بالصوت لـ TAHIRO AI (v8.2): يُطلب الإذن حين يضغط المستخدم الميكروفون فقط
//          ولا يُعلَن إذن الكاميرا: «التقط صورة» تفتح تطبيق الكاميرا في النظام، فلا يحتاج التطبيق إذناً بها
//   4) styles.xml: خلفية النافذة وشاشة البدء (أندرويد 12+) بلون التطبيق بدل الأبيض
//   5) app/build.gradle: رقم الإصدار والتوقيع من متغيرات البيئة (QT_VERSION_CODE…، QT_KEYSTORE…)،
//      ثم كتلة الإعلانات بحسب النسخة (QT-MEDIATION أو QT-UNITY-DIRECT)
//   6) نسخة AppGallery: UnityAdsPlugin.java بجانب MainActivity، وregisterPlugin قبل super.onCreate
// أي خطوة إلزامية لا تنطبق على القالب تُوقف البناء برسالة صريحة، بدل تطبيق يُنشر ودخول Google فيه معطوب.
// =========================================================================
'use strict';
const fs = require('fs');
const path = require('path');

if ((process.env.CAPACITOR_PLATFORM_NAME || 'android') !== 'android') process.exit(0);

const ROOT = process.env.CAPACITOR_ROOT_DIR || process.cwd();
const APP = path.join(ROOT, 'android', 'app');
const MAIN = path.join(APP, 'src', 'main');
const SCHEME = 'com.qanontahiro.app', HOST = 'auth-callback', DUEL = 'duel', REF = 'ref';
const CLOUD = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const ADMOB_APP = ((CLOUD.admob || {}).app || '').trim();
const say = m => console.log('[qt-android-hook] ' + m);
const die = m => { console.error('[qt-android-hook] ✗ ' + m); process.exit(1); };

// إصدارات الإعلانات (v8.7) — مأخوذة كما هي من صفحتي وساطة Google لـ Unity Ads وPangle (Google Mobile Ads الكلاسيكي)،
// ومتوافقة فيما بينها: محوّل Unity 4.22.0.0 مبني ومختبر على GMA 25.5.0 وUnity Ads 4.22.0، ومحوّل Pangle 8.4.0.5.0 على GMA 25.5.0.
// تُرفع معاً لا فرادى (محوّل لا يطابق حزمة شبكته يكسر البناء أو يُسقط الإعلانات بصمت).
const ADS_DEPS = {
  gma: 'com.google.android.gms:play-services-ads:25.5.0',
  unity: 'com.unity3d.ads:unity-ads:4.22.0',
  unityAdapter: 'com.google.ads.mediation:unity:4.22.0.0',
  pangleAdapter: 'com.google.ads.mediation:pangle:8.4.0.5.0',
};
const PANGLE_REPO = 'https://artifact.bytedance.com/repository/pangle/';
// مستودع Pangle لا يُسأل إلا عن حزم Pangle نفسها (v8.9). المحوّلات ومكتبات Google تطلب حزم شبكاتها بنطاق نسخة واحدة
// مثل [4.22.0]، فيسرد Gradle نسخ الحزمة (maven-metadata.xml) في كل مستودع معلَن؛ ومستودع Pangle يردّ على ما ليس فيه
// بخطأ لا بـ «غير موجود»، فيسقط البناء كله (كما في بناء gms لـ v8.8). التصفية تمنع ذلك، والتثبيت أدناه يغني عن السرد.
const PANGLE_GROUPS = 'com[.](pangle|bytedance)([.].*)?';

if (!fs.existsSync(MAIN)) { say('لا مشروع أندرويد بعد (android/app/src/main) — لا شيء يُعدَّل'); process.exit(0); }

// 0) النكهة: من البيئة (QT_STORE)، ويجب أن تطابق native.js الذي سيُشحن فعلاً (tools/cap-web.mjs)
const STORE = (() => {
  const env = (process.env.QT_STORE || '').trim().toLowerCase();
  if (env && !['gms', 'huawei'].includes(env)) die(`QT_STORE غير معروف: ${env} (gms أو huawei)`);
  let web = '';
  for (const f of [path.join(MAIN, 'assets', 'public', 'native.js'), path.join(ROOT, 'www', 'native.js')]) {
    if (!fs.existsSync(f)) continue;
    const m = /window\.QT_STORE="(\w+)"/.exec(fs.readFileSync(f, 'utf8'));
    web = m ? m[1] : 'gms';
    break;
  }
  if (env && web && env !== web)
    die(`QT_STORE=${env} لكن native.js مبني لنكهة ${web}: أعد QT_STORE=${env} node tools/cap-web.mjs ثم cap sync`);
  return env || web || 'gms';
})();
const HUAWEI = STORE === 'huawei';
const OFF = v => /^(off|false|0|no)$/i.test((v || '').trim());
const MEDIATION = !HUAWEI && !OFF(process.env.QT_MEDIATION);
const PANGLE = MEDIATION && !OFF(process.env.QT_PANGLE);
// نكهة huawei: إضافتا AdMob وFirebase يجب أن تُقصيا قبل توليد المشروع (android.includePlugins)؛
// فإضافة AdMob دون معرّف التطبيق في البيان — وهو ما لا يُكتب في هذه النكهة — تُسقط التطبيق عند الإقلاع
// ونكهة gms عكسها: إن قُيّدت الإضافات فيجب أن تبقى AdMob بينها، وإلا خرجت نسخة Google Play بلا إعلانات دون خطأ
{
  const cfgPath = path.join(ROOT, 'capacitor.config.json');
  const inc = fs.existsSync(cfgPath) ? ((JSON.parse(fs.readFileSync(cfgPath, 'utf8')).android || {}).includePlugins || null) : null;
  if (HUAWEI && (!Array.isArray(inc) || inc.some(p => /admob|firebase/i.test(p))))
    die('نكهة huawei تتطلب android.includePlugins في capacitor.config.json دون AdMob وFirebase (كما تكتبه android.yml قبل cap add)');
  if (!HUAWEI && Array.isArray(inc) && !inc.some(p => /admob/i.test(p)))
    die('نكهة gms: android.includePlugins في capacitor.config.json يُقصي إضافة AdMob (لعله بقية بناء huawei): أعده كما في المستودع');
}
say(HUAWEI ? 'النكهة huawei: AppGallery — Unity Ads مباشرة، دون AdMob ولا Firebase ولا خدمات Google'
           : `النكهة gms: Google Play — AdMob${!MEDIATION ? ' وحده (QT_MEDIATION=off)' : PANGLE ? ' مع وساطة Unity Ads وPangle' : ' مع وساطة Unity Ads وحدها (QT_PANGLE=off)'}`);

// 1) google-services.json
const gsj = path.join(ROOT, 'google-services.json'), gsjApp = path.join(APP, 'google-services.json');
if (HUAWEI) {
  // دون الملف لا يُطبَّق ملحق google-services في قالب Capacitor أصلاً
  if (fs.existsSync(gsjApp)) fs.rmSync(gsjApp);
  say('· AppGallery: لا google-services.json (لا Firebase)');
} else if (fs.existsSync(gsj)) {
  const pkg = JSON.parse(fs.readFileSync(gsj, 'utf8')).client.map(c => c.client_info.android_client_info.package_name);
  if (!pkg.includes(SCHEME)) die(`google-services.json لا يحوي الحزمة ${SCHEME} (فيه: ${pkg.join(', ')})`);
  fs.copyFileSync(gsj, gsjApp);
  say('✓ google-services.json');
} else say('⚠ google-services.json غير موجود في جذر المشروع: لا إحصاءات Firebase في هذا البناء');

// 2) الموارد
const RES = path.join(ROOT, 'resources', 'android', 'res');
if (fs.existsSync(RES)) {
  let n = 0;
  const walk = (src, dst) => {
    fs.mkdirSync(dst, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, e.name), d = path.join(dst, e.name);
      if (e.isDirectory()) walk(s, d); else { fs.copyFileSync(s, d); n++; }
    }
  };
  walk(RES, path.join(MAIN, 'res'));
  say(`✓ الأيقونات وشاشة البدء (${n} ملفاً)`);
}

// 3) AndroidManifest.xml
const manPath = path.join(MAIN, 'AndroidManifest.xml');
let man = fs.readFileSync(manPath, 'utf8');
const man0 = man;
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
if (!/xmlns:tools=/.test(man)) {
  man = man.replace(/<manifest\b/, '<manifest xmlns:tools="http://schemas.android.com/tools"');
  if (!/xmlns:tools=/.test(man)) die('تعذّر إضافة xmlns:tools إلى <manifest>');
}
const META = [['firebase_analytics_collection_enabled', 'false'], ['google_analytics_adid_collection_enabled', 'false'],
              ['com.google.android.gms.ads.APPLICATION_ID', ADMOB_APP]];
const AD_ID = '<uses-permission android:name="com.google.android.gms.permission.AD_ID" />';
if (HUAWEI) {
  // لا شيء من Google في بيان نسخة AppGallery (ويُزال ما تركه بناء Google Play سابق في المجلد نفسه)
  for (const [k] of META) man = man.replace(new RegExp(`\\s*<meta-data android:name="${reEsc(k)}" android:value="[^"]*" />`), '');
  man = man.replace(new RegExp(`\\s*${reEsc(AD_ID)}`), '');
} else {
  // تطبيق إضافة AdMob دون معرّف التطبيق ينهار عند الإقلاع: نوقف البناء بدل ذلك
  if (!/^ca-app-pub-\d{16}~\d{10}$/.test(ADMOB_APP)) die('معرّف تطبيق AdMob مفقود أو غير صالح في config/cloud.json (admob.app = ca-app-pub-…~…)');
  for (const [k, v] of META) {
    if (man.includes(`android:name="${k}"`)) {
      man = man.replace(new RegExp(`(android:name="${reEsc(k)}"\\s+android:value=")[^"]*(")`), `$1${v}$2`);
      continue;
    }
    const before = man;
    man = man.replace(/<application\b[^>]*>/, m => `${m}\n        <meta-data android:name="${k}" android:value="${v}" />`);
    if (man === before) die('لم أجد <application> في AndroidManifest.xml');
  }
  // إذن معرّف الإعلانات تحتاجه AdMob (أندرويد 13+)؛ ويُزال أي سطر حذفٍ قديم له من إصدار سابق للخطاف
  man = man.replace(/\s*<uses-permission android:name="com\.google\.android\.gms\.permission\.AD_ID" tools:node="remove" \/>/, '');
  if (!man.includes('com.google.android.gms.permission.AD_ID')) {
    const before = man;
    man = man.replace(/<\/manifest>\s*$/, `    ${AD_ID}\n</manifest>\n`);
    if (man === before) die('لم أجد </manifest> في AndroidManifest.xml');
  }
}
// الميكروفون للشفوي بالصوت: Capacitor يطلب الإذن عند أول getUserMedia إن كان معلَناً هنا
for (const perm of ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS']) {
  if (man.includes(`android:name="${perm}"`)) continue;
  const before = man;
  man = man.replace(/<\/manifest>\s*$/, `    <uses-permission android:name="${perm}" />\n</manifest>\n`);
  if (man === before) die('لم أجد </manifest> في AndroidManifest.xml');
}
if (!man.includes(`android:host="${HOST}"`)) {
  const re = /(<activity\b[^>]*android:name="\.MainActivity"[^>]*>)([\s\S]*?)(\n\s*<\/activity>)/;
  if (!re.test(man)) die('لم أجد نشاط MainActivity في AndroidManifest.xml: رابط العودة من Google لن يعمل');
  man = man.replace(re, (all, open, body, close) => open + body +
    '\n\n            <!-- قانون تاهيرو: العودة من الدخول بـ Google (Supabase PKCE) -->' +
    '\n            <intent-filter>' +
    '\n                <action android:name="android.intent.action.VIEW" />' +
    '\n                <category android:name="android.intent.category.DEFAULT" />' +
    '\n                <category android:name="android.intent.category.BROWSABLE" />' +
    `\n                <data android:scheme="${SCHEME}" android:host="${HOST}" />` +
    '\n            </intent-filter>' + close);
}
// رابط «تحدَّ صديقاً» (v8.15) يفتح التطبيق لا الموقع: com.qanontahiro.app://duel/<الرمز> (تفتحه صفحة /c/ في الموقع)،
// و‎https://<الموقع>/c/<الرمز> نفسه (App Links: يفتح التطبيق مباشرة متى وثّق assetlinks.json النطاق، وإلا مرّ بتلك الصفحة)؛
// ورابط «ادعُ صديقاً» (v8.16) مثله: com.qanontahiro.app://ref/<الرمز> و‎https://<الموقع>/r/<الرمز>
const SITE_HOST = (() => { try { return new URL(CLOUD.site || '').host; } catch (e) { return ''; } })();
if (!man.includes(`android:host="${DUEL}"`)) {
  const re = /(<activity\b[^>]*android:name="\.MainActivity"[^>]*>)([\s\S]*?)(\n\s*<\/activity>)/;
  if (!re.test(man)) die('لم أجد نشاط MainActivity في AndroidManifest.xml: رابط التحدي لن يفتح التطبيق');
  man = man.replace(re, (all, open, body, close) => open + body +
    '\n\n            <!-- قانون تاهيرو: رابطا «تحدَّ صديقاً» و«ادعُ صديقاً» يفتحان التطبيق -->' +
    '\n            <intent-filter>' +
    '\n                <action android:name="android.intent.action.VIEW" />' +
    '\n                <category android:name="android.intent.category.DEFAULT" />' +
    '\n                <category android:name="android.intent.category.BROWSABLE" />' +
    `\n                <data android:scheme="${SCHEME}" android:host="${DUEL}" />` +
    `\n                <data android:scheme="${SCHEME}" android:host="${REF}" />` +
    '\n            </intent-filter>' +
    (SITE_HOST ? '\n            <intent-filter android:autoVerify="true">' +
      '\n                <action android:name="android.intent.action.VIEW" />' +
      '\n                <category android:name="android.intent.category.DEFAULT" />' +
      '\n                <category android:name="android.intent.category.BROWSABLE" />' +
      `\n                <data android:scheme="https" android:host="${SITE_HOST}" android:pathPrefix="/c/" />` +
      `\n                <data android:scheme="https" android:host="${SITE_HOST}" android:pathPrefix="/r/" />` +
      '\n            </intent-filter>' : '') + close);
}
// أذونات لا يحتاجها التطبيق ولا تذكرها سياسة الخصوصية (v8.7): إن أعلنتها مكتبة إعلانات (Unity Ads أو Pangle أو غيرهما)
// تُحذف من البيان المدموج، فلا يطلب التطبيق موقعاً ولا حالة الهاتف ولا الحسابات، ولا يقع في أذونات Google Play المقيّدة
// (قائمة التطبيقات وتثبيت الحزم). والكاميرا منها: «التقط صورة» تفتح تطبيق الكاميرا في النظام، وإعلان الإذن يُلزم بطلبه.
// (أذونات التخزين لا تُمسّ: قد يعلنها Capacitor نفسه لتنزيل الملفات في أندرويد القديم، كتصدير التقدم.)
const NEVER = ['READ_PHONE_STATE', 'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION',
  'QUERY_ALL_PACKAGES', 'REQUEST_INSTALL_PACKAGES', 'GET_ACCOUNTS', 'CAMERA'].map(p => 'android.permission.' + p);
for (const perm of NEVER) {
  const rm = `<uses-permission android:name="${perm}" tools:node="remove" />`;
  if (man.includes(rm)) continue;
  if (man.includes(`android:name="${perm}"`)) die(`AndroidManifest.xml يعلن ${perm}، والتطبيق لا يحتاجه`);
  const before = man;
  man = man.replace(/<\/manifest>\s*$/, `    ${rm}\n</manifest>\n`);
  if (man === before) die('لم أجد </manifest> في AndroidManifest.xml');
}
// فحص نهائي: كل ما سبق موجود، والملف ما زال XML متوازن الوسوم الأساسية
const MUST = [`android:host="${HOST}"`, `android:scheme="${SCHEME}"`, `android:host="${DUEL}"`, `android:host="${REF}"`, '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  ...NEVER.map(p => `<uses-permission android:name="${p}" tools:node="remove" />`)];
if (!HUAWEI) MUST.push('firebase_analytics_collection_enabled', 'google_analytics_adid_collection_enabled', `android:value="${ADMOB_APP}"`, AD_ID);
for (const must of MUST) if (!man.includes(must)) die('فحص AndroidManifest.xml فشل: ' + must);
if (HUAWEI) for (const never of ['com.google.android.gms.ads.APPLICATION_ID', 'firebase_analytics_collection_enabled', AD_ID])
  if (man.includes(never)) die('AndroidManifest.xml لنسخة AppGallery ما زال يحوي: ' + never);
if ((man.match(/<activity\b/g) || []).length !== (man.match(/<\/activity>/g) || []).length) die('AndroidManifest.xml: وسوم activity غير متوازنة');
if (/permission\.AD_ID" tools:node="remove"/.test(man)) die('AndroidManifest.xml ما زال يحذف إذن AD_ID');
if (man !== man0) {
  fs.writeFileSync(manPath, man);
  say(HUAWEI ? '✓ AndroidManifest.xml: رابط Google والميكروفون، ولا AdMob ولا Firebase ولا AD_ID، ولا أذونات حساسة من المكتبات'
             : '✓ AndroidManifest.xml: رابط Google، الإحصاءات بموافقة، معرّف AdMob وإذن AD_ID، والميكروفون للشفوي، ولا أذونات حساسة من المكتبات');
} else say('· AndroidManifest.xml مُعدّ سابقاً');

// 4) styles.xml
const stPath = path.join(MAIN, 'res', 'values', 'styles.xml');
if (fs.existsSync(stPath)) {
  let st = fs.readFileSync(stPath, 'utf8');
  const st0 = st;
  const addItem = (styleName, item, value) => {
    const re = new RegExp(`(<style\\s+name="${styleName.replace(/\./g, '\\.')}"[^>]*>)([\\s\\S]*?)(</style>)`);
    const m = st.match(re);
    if (!m) { say(`⚠ لا نمط ${styleName} في styles.xml`); return; }
    if (m[2].includes(`name="${item}"`)) return;
    st = st.replace(re, (all, open, body, close) => `${open}${body.replace(/\s*$/, '')}\n        <item name="${item}">${value}</item>\n    ${close}`);
  };
  addItem('AppTheme.NoActionBar', 'android:windowBackground', '@color/qt_ink');
  addItem('AppTheme.NoActionBarLaunch', 'windowSplashScreenBackground', '@color/qt_ink');
  if (st !== st0) { fs.writeFileSync(stPath, st); say('✓ styles.xml: خلفية النافذة وشاشة البدء بلون التطبيق'); }
}

// 5) app/build.gradle
const gPath = path.join(APP, 'build.gradle');
if (fs.existsSync(gPath)) {
  let g = fs.readFileSync(gPath, 'utf8');
  const g0 = g;
  if (!g.includes('// QT-ANDROID-HOOK')) {
    g = g.replace(/\s*$/, '\n') + `
// QT-ANDROID-HOOK — قانون تاهيرو (scripts/qt-android-hook.cjs)
// رقم الإصدار والتوقيع من متغيرات البيئة في GitHub Actions؛ وفي غيابها يبقى البناء كما في القالب.
def qtEnv = { String k -> def v = System.getenv(k); (v != null && !v.trim().isEmpty()) ? v.trim() : null }
if (qtEnv('QT_VERSION_CODE')) { android.defaultConfig.versionCode = qtEnv('QT_VERSION_CODE').toInteger() }
if (qtEnv('QT_VERSION_NAME')) { android.defaultConfig.versionName = qtEnv('QT_VERSION_NAME') }
if (qtEnv('QT_KEYSTORE') && file(qtEnv('QT_KEYSTORE')).exists()) {
    android.signingConfigs.create('qtRelease') {
        storeFile file(qtEnv('QT_KEYSTORE'))
        storePassword qtEnv('QT_KEYSTORE_PASSWORD')
        keyAlias qtEnv('QT_KEY_ALIAS')
        keyPassword(qtEnv('QT_KEY_PASSWORD') ?: qtEnv('QT_KEYSTORE_PASSWORD'))
    }
    android.buildTypes.getByName('release').signingConfig = android.signingConfigs.getByName('qtRelease')
}
`;
  }
  // كتل الإعلانات: تُزال كلتاهما ثم تُكتب كتلة النسخة الحالية وحدها (فلا تجتمع الوساطة وUnity المباشر أبداً)
  for (const name of ['QT-MEDIATION', 'QT-UNITY-DIRECT'])
    g = g.replace(new RegExp(`\\n*// ${name}:BEGIN[\\s\\S]*?// ${name}:END\\n?`, 'g'), '\n');
  if (MEDIATION) {
    // حارس: الوساطة هنا للإصدار الكلاسيكي من Google Mobile Ads (play-services-ads)، وهو ما تبنيه إضافة AdMob 8.x.
    // لو انتقلت الإضافة المثبتة إلى Next-Gen (ads-mobile-sdk)، فإن استبعاده أدناه يُسقطها من التطبيق دون خطأ بناء: نوقف هنا.
    const agPath = path.join(ROOT, 'node_modules', '@capacitor-community', 'admob', 'android', 'build.gradle');
    if (!fs.existsSync(agPath)) die('إضافة AdMob غير مثبتة (npm install): لا وساطة بلا AdMob — أو اضبط QT_MEDIATION=off');
    const ag = fs.readFileSync(agPath, 'utf8');
    if (/implementation\s*\(?\s*["']com\.google\.android\.libraries\.ads\.mobile\.sdk:ads-mobile-sdk/.test(ag)
        || !/implementation\s*\(?\s*["']com\.google\.android\.gms:play-services-ads[:"'$]/.test(ag))
      die('إضافة AdMob المثبتة لا تبني على play-services-ads الكلاسيكي (لعلها انتقلت إلى Next-Gen): '
        + 'ثبّتها على 8.x في package.json، أو أطفئ الوساطة مؤقتاً بـ QT_MEDIATION=off');
    g = g.replace(/\s*$/, '\n') + `
// QT-MEDIATION:BEGIN — قانون تاهيرو (scripts/qt-android-hook.cjs، v8.7–v8.9): وساطة AdMob بالمزايدة (In-App Bidding)
// ${PANGLE ? 'Unity Ads وPangle يزايدان' : 'Unity Ads يزايد'} داخل مزاد AdMob نفسه على وحدات التطبيق (الشريط والبيني والمكافأة${PANGLE ? '؛ وPangle وحده لشاشة الفتح' : ''}).
// لا تهيئة في الشيفرة: MobileAds.initialize (أي AdMob.initialize في التطبيق) يهيّئ المحوّلات، والربط بمعرّفاتها
// (Game ID وPlacement ID لـ Unity، وApp ID وPlacement ID لـ Pangle) في لوحة AdMob ← Mediation، لا هنا.
// الموافقة: نموذج UMP نفسه، والمحوّلات تمرّر إشارته — بشرط إضافة الشبكات إلى قائمتي شركاء الإعلان في AdMob.
// إطفاء طارئ دون تعديل الشيفرة: متغير المستودع QT_MEDIATION = off (يبقى AdMob وحده)، أو QT_PANGLE = off (تبقى Unity Ads).
${PANGLE ? `repositories {
    // حزمة Pangle ليست في Google Maven ولا Maven Central؛ ومستودعها لا يُسأل إلا عن حزم Pangle نفسها
    maven {
        url = '${PANGLE_REPO}'
        content { includeGroupByRegex '${PANGLE_GROUPS}' }
    }
}
` : `// Pangle مطفأ (QT_PANGLE=off): لا مستودعه ولا محوّله في هذا البناء
`}dependencies {
    implementation '${ADS_DEPS.gma}'
    implementation '${ADS_DEPS.unity}'
    implementation '${ADS_DEPS.unityAdapter}'
${PANGLE ? `    implementation '${ADS_DEPS.pangleAdapter}'
` : ''}}
// المحوّلات تدعم Google Mobile Ads الكلاسيكي وNext-Gen معاً، والتطبيق على الكلاسيكي: تُستبعد حزمة Next-Gen (كما في وثائق Google).
// والمحوّل يطلب حزمة شبكته بنطاق نسخة واحدة ([x]): تُطلب النسخة x نفسها، فلا يسرد Gradle نسخها في المستودعات (أقل طلبات وأثبت).
configurations.configureEach {
    exclude group: 'com.google.android.libraries.ads.mobile.sdk', module: 'ads-mobile-sdk'
    resolutionStrategy.eachDependency { d ->
        def v = d.requested.version
        if (v != null && d.requested.group in ['com.unity3d.ads', 'com.pangle.global'] && v.startsWith('[') && v.endsWith(']') && !v.contains(',')) {
            d.useVersion(v.substring(1, v.length() - 1).trim())
            d.because('qanoun-tahiro: single-version range from the mediation adapter')
        }
    }
}
// QT-MEDIATION:END
`;
  } else if (HUAWEI) {
    g = g.replace(/\s*$/, '\n') + `
// QT-UNITY-DIRECT:BEGIN — قانون تاهيرو (scripts/qt-android-hook.cjs، v8.7): نسخة AppGallery (هواوي)
// Unity Ads مباشرة دون AdMob ولا خدمات Google Play: الإضافة الأصلية UnityAdsPlugin.java (من native/android)
// مسجَّلة في MainActivity، ومعرّف اللعبة والمواضع من config/cloud.json ← unity (يقرؤها التطبيق).
dependencies {
    implementation '${ADS_DEPS.unity}'
}
// QT-UNITY-DIRECT:END
`;
  }
  if (g !== g0) {
    fs.writeFileSync(gPath, g);
    say('✓ app/build.gradle: الإصدار والتوقيع من البيئة'
      + (MEDIATION ? `، ووساطة AdMob (${ADS_DEPS.unityAdapter.split(':').pop()} لـ Unity${PANGLE ? `، و${ADS_DEPS.pangleAdapter.split(':').pop()} لـ Pangle` : '، دون Pangle'})`
         : HUAWEI ? `، وUnity Ads ${ADS_DEPS.unity.split(':').pop()} مباشرة` : ''));
  }
}

// 6) الإضافة الأصلية لـ Unity Ads في نسخة AppGallery (وتُزال من نسخة Google Play إن بقيت من بناء سابق)
const findFile = (dir, name) => {
  if (!fs.existsSync(dir)) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findFile(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
};
const REG = 'registerPlugin(UnityAdsPlugin.class);';
const REG_NOTE = '// قانون تاهيرو (AppGallery): Unity Ads مباشرة — يُسجَّل قبل super.onCreate كما تشترط Capacitor';
const mainAct = findFile(path.join(MAIN, 'java'), 'MainActivity.java');
if (HUAWEI) {
  if (!mainAct) die('لم أجد MainActivity.java في android/app/src/main/java: لا مكان لتسجيل UnityAdsPlugin');
  let ma = fs.readFileSync(mainAct, 'utf8');
  const ma0 = ma;
  const pkg = (/^\s*package\s+([\w.]+)\s*;/m.exec(ma) || [])[1];
  if (!pkg) die('MainActivity.java بلا سطر package');
  const src = fs.readFileSync(path.join(ROOT, 'native', 'android', 'UnityAdsPlugin.java'), 'utf8');
  if (!/^package [\w.]+;/m.test(src)) die('native/android/UnityAdsPlugin.java بلا سطر package');
  fs.writeFileSync(path.join(path.dirname(mainAct), 'UnityAdsPlugin.java'), src.replace(/^package [\w.]+;/m, `package ${pkg};`));
  if (!ma.includes(REG)) {
    const sup = /^([ \t]*)super\.onCreate\(\s*savedInstanceState\s*\)\s*;/m;
    const empty = /class\s+MainActivity\s+extends\s+BridgeActivity\s*\{\s*\}/;
    if (sup.test(ma)) {
      ma = ma.replace(sup, (all, ind) => `${ind}${REG_NOTE}\n${ind}${REG}\n${all}`);
    } else if (empty.test(ma)) {
      ma = ma.replace(empty, 'class MainActivity extends BridgeActivity {\n    @Override\n    protected void onCreate(Bundle savedInstanceState) {\n'
        + `        ${REG_NOTE}\n        ${REG}\n        super.onCreate(savedInstanceState);\n    }\n}`);
      if (!/^import\s+android\.os\.Bundle\s*;/m.test(ma)) ma = ma.replace(/^(package [\w.]+;[ \t]*\n)/m, '$1\nimport android.os.Bundle;\n');
    } else die('MainActivity.java بشكل غير متوقع: لا super.onCreate(savedInstanceState) ولا صنف فارغ يُسجَّل فيه UnityAdsPlugin');
  }
  const at = ma.indexOf(REG), sc = ma.indexOf('super.onCreate(');
  if (at < 0 || sc < 0 || at > sc || ma.split(REG).length !== 2) die('MainActivity.java: تسجيل UnityAdsPlugin ليس مرة واحدة قبل super.onCreate');
  if (ma !== ma0) fs.writeFileSync(mainAct, ma);
  say(`✓ UnityAdsPlugin.java (${pkg}) ومسجَّل في MainActivity قبل super.onCreate`);
} else if (mainAct) {
  const stale = path.join(path.dirname(mainAct), 'UnityAdsPlugin.java');
  const ma0 = fs.readFileSync(mainAct, 'utf8');
  const ma = ma0.split('\n').filter(l => l.trim() !== REG && l.trim() !== REG_NOTE).join('\n');
  const had = ma !== ma0 || fs.existsSync(stale);
  if (ma !== ma0) fs.writeFileSync(mainAct, ma);
  if (fs.existsSync(stale)) fs.rmSync(stale);
  if (ma.includes('UnityAdsPlugin')) die('MainActivity.java في نسخة Google Play ما زال يشير إلى UnityAdsPlugin');
  if (had) say('· أُزيل Unity المباشر (بقية بناء AppGallery سابق في المجلد نفسه)');
}
say('انتهى');
