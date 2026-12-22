#!/usr/bin/env node
// =========================================================================
// قانون تاهيرو — اختبار خطاف أندرويد (scripts/qt-android-hook.cjs) على هيكل مشروع Capacitor 8 مصغّر، دون Gradle ولا شبكة:
//   • Google Play: AdMob (المعرّف وإذن AD_ID والإحصاءات بموافقة) + كتلة وساطة Unity Ads وPangle بإصداراتها، وحارس Next-Gen،
//     والإطفاء الطارئ QT_MEDIATION=off، وإطفاء Pangle وحده QT_PANGLE=off (v8.9)، ومستودع Pangle مقصور على حزم Pangle
//     وتثبيت نطاقات النسخة الواحدة ([x]) لحزم الشبكات (v8.9: سبب سقوط بناء gms في v8.8)
//   • AppGallery (هواوي): لا google-services ولا AdMob ولا Firebase ولا AD_ID، وUnity Ads مباشرة، وUnityAdsPlugin.java
//     بحزمة MainActivity ومسجَّل قبل super.onCreate (في قالبي MainActivity: بـ onCreate وفارغاً)
//   • رابط «تحدَّ صديقاً» (v8.15): com.qanontahiro.app://duel وApp Links لـ ‎/c/ في النسختين
//   • رابط «ادعُ صديقاً» (v8.16): com.qanontahiro.app://ref وApp Links لـ ‎/r/ في النسختين
//   • التكرار لا يغيّر شيئاً، والتبديل بين النسختين في المجلد نفسه لا يترك أثراً للأخرى، وتعارض المتجر مع native.js يوقف البناء
// التشغيل: node tests/test_android_hook.cjs
// =========================================================================
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.resolve(__dirname, '..');
const HOOK = path.join(REPO, 'scripts', 'qt-android-hook.cjs');
const fails = [];
let n = 0;
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log('✗', m); } };

const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/AppTheme">

        <activity
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density"
            android:name=".MainActivity"
            android:label="@string/title_activity_main"
            android:theme="@style/AppTheme.NoActionBarLaunch"
            android:launchMode="singleTask"
            android:exported="true">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

        </activity>
    </application>

    <!-- Permissions -->

    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
`;
const STYLES = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
    </style>
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
    </style>
</resources>
`;
const GRADLE = `apply plugin: 'com.android.application'

android {
    namespace = "com.qanontahiro.app"
}

repositories {
    flatDir{
        dirs '../capacitor-cordova-android-plugins/src/main/libs', 'libs'
    }
}

dependencies {
    implementation project(':capacitor-android')
}

apply from: 'capacitor.build.gradle'

try {
    def servicesJSON = file('google-services.json')
    if (servicesJSON.text) {
        apply plugin: 'com.google.gms.google-services'
    }
} catch(Exception e) {
    logger.info("google-services.json not found, google-services plugin not applied. Push Notifications won't work")
}
`;
// MainActivity كما في قالب Capacitor 8 (بـ onCreate وEdgeToEdge)، وكما في القوالب الأقدم (صنف فارغ)
const MAIN_ONCREATE = `package com.qanontahiro.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
`;
const MAIN_EMPTY = `package com.qanontahiro.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {}
`;
const ADMOB_LEGACY = `dependencies {
    implementation "com.google.android.gms:play-services-ads:$playServicesAdsVersion"
    implementation "com.google.android.ump:user-messaging-platform:$userMessagingPlatformVersion"
}
`;
const ADMOB_NEXTGEN = `dependencies {
    implementation "com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk:$mobileAdsNextGenVersion"
    implementation "com.google.android.ump:user-messaging-platform:$userMessagingPlatformVersion"
}
`;

const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
function project({ store = 'gms', main = MAIN_ONCREATE, admob = ADMOB_LEGACY, includePlugins } = {}) {
  const R = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-hook-'));
  put(path.join(R, 'config', 'cloud.json'), fs.readFileSync(path.join(REPO, 'config', 'cloud.json'), 'utf8'));
  put(path.join(R, 'google-services.json'), fs.readFileSync(path.join(REPO, 'google-services.json'), 'utf8'));
  put(path.join(R, 'native', 'android', 'UnityAdsPlugin.java'), fs.readFileSync(path.join(REPO, 'native', 'android', 'UnityAdsPlugin.java'), 'utf8'));
  put(path.join(R, 'resources', 'android', 'res', 'values', 'qt_colors.xml'), '<resources><color name="qt_ink">#12181F</color></resources>\n');
  if (admob) put(path.join(R, 'node_modules', '@capacitor-community', 'admob', 'android', 'build.gradle'), admob);
  config(R, store, includePlugins);
  const A = path.join(R, 'android', 'app'), M = path.join(A, 'src', 'main');
  put(path.join(M, 'AndroidManifest.xml'), MANIFEST);
  put(path.join(M, 'res', 'values', 'styles.xml'), STYLES);
  put(path.join(M, 'java', 'com', 'qanontahiro', 'app', 'MainActivity.java'), main);
  put(path.join(A, 'build.gradle'), GRADLE);
  web(R, store);
  return R;
}
// capacitor.config.json كما في المستودع، وفي نكهة huawei كما تكتبه android.yml قبل cap add (undefined: القائمة المعتادة، null: دونها)
function config(R, store, includePlugins) {
  const cfg = JSON.parse(fs.readFileSync(path.join(REPO, 'capacitor.config.json'), 'utf8'));
  if (store === 'huawei' && includePlugins !== null) cfg.android = { ...(cfg.android || {}), includePlugins: includePlugins || ['@capacitor/app', '@capacitor/browser'] };
  put(path.join(R, 'capacitor.config.json'), JSON.stringify(cfg, null, 2));
}
// native.js كما تكتبه tools/cap-web.mjs، في www/ ونسخته في assets/public (ما يُشحن فعلاً)
function web(R, store) {
  const js = `window.QT_ADS_MODE="test";\nwindow.QT_STORE="${store}";\n`;
  put(path.join(R, 'www', 'native.js'), js);
  put(path.join(R, 'android', 'app', 'src', 'main', 'assets', 'public', 'native.js'), js);
}
function hook(R, env = {}) {
  const e = { ...process.env, CAPACITOR_ROOT_DIR: R, CAPACITOR_PLATFORM_NAME: 'android' };
  delete e.QT_STORE; delete e.QT_MEDIATION; delete e.QT_PANGLE;
  const r = spawnSync(process.execPath, [HOOK], { env: { ...e, ...env }, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const read = (R, ...p) => fs.readFileSync(path.join(R, 'android', 'app', ...p), 'utf8');
const exists = (R, ...p) => fs.existsSync(path.join(R, 'android', 'app', ...p));
const JAVA = ['src', 'main', 'java', 'com', 'qanontahiro', 'app'];
const snap = R => ['build.gradle', 'src/main/AndroidManifest.xml', 'src/main/res/values/styles.xml', JAVA.join('/') + '/MainActivity.java']
  .map(f => exists(R, f) ? read(R, f) : '').join('\0') + '\0' + exists(R, ...JAVA, 'UnityAdsPlugin.java');
const CLOUD = JSON.parse(fs.readFileSync(path.join(REPO, 'config', 'cloud.json'), 'utf8'));
const count = (s, x) => s.split(x).length - 1;

// ===== 1) Google Play: AdMob + وساطة Unity Ads وPangle =====
let R = project(), r = hook(R);
ok(r.code === 0, 'Google Play: الخطاف ينجح\n' + r.out);
let man = read(R, 'src', 'main', 'AndroidManifest.xml'), g = read(R, 'build.gradle');
ok(man.includes(`android:value="${CLOUD.admob.app}"`) && man.includes('com.google.android.gms.permission.AD_ID')
   && man.includes('firebase_analytics_collection_enabled') && man.includes('android:host="auth-callback"'),
   'Google Play: معرّف AdMob وإذن AD_ID والإحصاءات بموافقة ورابط Google في البيان');
const duelOk = m => count(m, 'android:host="duel"') === 1 && m.includes('<data android:scheme="com.qanontahiro.app" android:host="duel" />')
  && count(m, '<intent-filter android:autoVerify="true">') === 1
  && m.includes(`<data android:scheme="https" android:host="${new URL(CLOUD.site).host}" android:pathPrefix="/c/" />`);
// v8.16: رابط «ادعُ صديقاً» في المرشحين أنفسهم (المخطط نفسه بالمضيف ref، والمسار ‎/r/ في الموقع)، مرة واحدة
const refOk = m => count(m, 'android:host="ref"') === 1 && m.includes('<data android:scheme="com.qanontahiro.app" android:host="ref" />')
  && count(m, 'android:pathPrefix="/r/"') === 1
  && m.includes(`<data android:scheme="https" android:host="${new URL(CLOUD.site).host}" android:pathPrefix="/r/" />`);
ok(duelOk(man), 'Google Play: رابط «تحدَّ صديقاً» (v8.15) يفتح التطبيق: com.qanontahiro.app://duel، وApp Links لـ ‎/c/ في الموقع');
ok(refOk(man), 'Google Play: رابط «ادعُ صديقاً» (v8.16) يفتح التطبيق: com.qanontahiro.app://ref، وApp Links لـ ‎/r/ في الموقع');
ok(exists(R, 'google-services.json'), 'Google Play: google-services.json في android/app');
const NEVER = ['READ_PHONE_STATE', 'ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'ACCESS_BACKGROUND_LOCATION',
  'QUERY_ALL_PACKAGES', 'REQUEST_INSTALL_PACKAGES', 'GET_ACCOUNTS', 'CAMERA'];
const blocked = m => NEVER.every(p => count(m, `<uses-permission android:name="android.permission.${p}" tools:node="remove" />`) === 1);
ok(blocked(man) && man.includes('xmlns:tools='), 'Google Play: الأذونات الحساسة التي قد تعلنها مكتبات الإعلان محذوفة من البيان المدموج');
ok(!/STORAGE/.test(man), 'Google Play: أذونات التخزين لا تُمسّ (قد يحتاجها Capacitor لتنزيل الملفات في أندرويد القديم)');
for (const dep of ['com.google.android.gms:play-services-ads:25.5.0', 'com.unity3d.ads:unity-ads:4.22.0',
                   'com.google.ads.mediation:unity:4.22.0.0', 'com.google.ads.mediation:pangle:8.4.0.5.0'])
  ok(g.includes(`implementation '${dep}'`), 'Google Play: تبعية الوساطة ' + dep);
// مستودع Pangle مقصور على حزم Pangle: لا يُسأل عن حزم Google ولا Unity (سرد نسخها فيه أسقط بناء v8.8)
const repoM = /maven \{\s*url = 'https:\/\/artifact\.bytedance\.com\/repository\/pangle\/'\s*content \{ includeGroupByRegex '([^']+)' \}\s*\}/.exec(g);
ok(!!repoM, 'Google Play: مستودع Pangle ومعه تصفية المحتوى');
if (repoM) {
  const re = new RegExp('^(?:' + repoM[1] + ')$');   // includeGroupByRegex في Gradle مطابقة كاملة
  ok(['com.pangle.global', 'com.pangle', 'com.bytedance.sdk'].every(x => re.test(x))
     && !['com.google.android.gms', 'com.google.ads.mediation', 'com.unity3d.ads', 'androidx.core', 'com.pangleglobal', 'org.com.pangle']
       .some(x => re.test(x)), 'Google Play: التصفية تقبل حزم Pangle وحدها: ' + repoM[1]);
}
ok(count(g, 'artifact.bytedance.com') === 1, 'Google Play: مستودع Pangle معلَن مرة واحدة');
ok(/configurations\.configureEach \{\s*exclude group: 'com\.google\.android\.libraries\.ads\.mobile\.sdk', module: 'ads-mobile-sdk'/.test(g),
   'Google Play: استبعاد حزمة Next-Gen كما في وثائق Google');
ok(/resolutionStrategy\.eachDependency \{ d ->[\s\S]*?d\.requested\.group in \['com\.unity3d\.ads', 'com\.pangle\.global'\][\s\S]*?v\.startsWith\('\['\) && v\.endsWith\('\]'\) && !v\.contains\(','\)[\s\S]*?d\.useVersion\(v\.substring\(1, v\.length\(\) - 1\)\.trim\(\)\)/.test(g),
   'Google Play: نطاق النسخة الواحدة لحزمتي Unity وPangle يُطلب نسخةً ثابتة (لا سرد للنسخ)');
ok(!/\$\{|undefined/.test(g), 'Google Play: لا قالب JS غير مُستبدل في build.gradle');
ok(count(g, '// QT-MEDIATION:BEGIN') === 1 && count(g, '// QT-MEDIATION:END') === 1 && !g.includes('QT-UNITY-DIRECT'),
   'Google Play: كتلة وساطة واحدة ولا Unity مباشر');
ok(count(g, '// QT-ANDROID-HOOK') === 1 && g.indexOf('// QT-ANDROID-HOOK') < g.indexOf('// QT-MEDIATION:BEGIN')
   && g.indexOf("apply from: 'capacitor.build.gradle'") < g.indexOf('// QT-ANDROID-HOOK'), 'Google Play: الكتل بعد قالب Capacitor وبالترتيب');
ok(!exists(R, ...JAVA, 'UnityAdsPlugin.java') && read(R, ...JAVA, 'MainActivity.java') === MAIN_ONCREATE,
   'Google Play: لا UnityAdsPlugin، وMainActivity كما في القالب');
let before = snap(R); r = hook(R);
ok(r.code === 0 && snap(R) === before, 'Google Play: تشغيل ثانٍ لا يغيّر شيئاً');

// الإطفاء الطارئ: AdMob وحده
R = project(); r = hook(R, { QT_MEDIATION: 'off' }); g = read(R, 'build.gradle');
ok(r.code === 0 && !g.includes('QT-MEDIATION') && !g.includes('unity') && !g.includes('pangle')
   && read(R, 'src', 'main', 'AndroidManifest.xml').includes(CLOUD.admob.app), 'QT_MEDIATION=off: AdMob وحده دون كتلة الوساطة');

// إطفاء Pangle وحده (v8.9): تبقى وساطة Unity Ads، ولا مستودع Pangle ولا محوّله؛ والعودة في المجلد نفسه تعيده كما كان
R = project(); r = hook(R, { QT_PANGLE: 'off' }); g = read(R, 'build.gradle');
const medBlock = (g.split('// QT-MEDIATION:BEGIN')[1] || '').split('// QT-MEDIATION:END')[0];
ok(r.code === 0 && count(g, '// QT-MEDIATION:BEGIN') === 1 && !/\brepositories \{/.test(medBlock) && g.includes("implementation 'com.google.ads.mediation:unity:4.22.0.0'")
   && g.includes("implementation 'com.unity3d.ads:unity-ads:4.22.0'") && g.includes("implementation 'com.google.android.gms:play-services-ads:25.5.0'")
   && !g.includes('com.google.ads.mediation:pangle') && !g.includes('bytedance')
   && /ads-mobile-sdk/.test(g) && /QT_PANGLE=off/.test(r.out), 'QT_PANGLE=off: وساطة Unity Ads وحدها، دون مستودع Pangle ولا محوّله\n' + r.out);
before = snap(R); r = hook(R, { QT_PANGLE: 'off' });
ok(r.code === 0 && snap(R) === before, 'QT_PANGLE=off: تشغيل ثانٍ لا يغيّر شيئاً');
r = hook(R); g = read(R, 'build.gradle');
ok(r.code === 0 && count(g, '// QT-MEDIATION:BEGIN') === 1 && g.includes("implementation 'com.google.ads.mediation:pangle:8.4.0.5.0'")
   && count(g, 'artifact.bytedance.com') === 1, 'إعادة Pangle في المجلد نفسه: كتلة واحدة بمستودعه ومحوّله');
R = project(); r = hook(R, { QT_PANGLE: 'off', QT_MEDIATION: 'off' }); g = read(R, 'build.gradle');
ok(r.code === 0 && !g.includes('QT-MEDIATION') && !g.includes('unity'), 'QT_MEDIATION=off يغلب: AdMob وحده');

// حارس Next-Gen: إضافة AdMob لا تبني على play-services-ads ← يتوقف البناء (ولا يُستبعد ما تحتاجه الإضافة)
R = project({ admob: ADMOB_NEXTGEN }); r = hook(R);
ok(r.code !== 0 && /Next-Gen|play-services-ads/.test(r.out), 'إضافة AdMob على Next-Gen: الوساطة الكلاسيكية تُرفض برسالة صريحة');
ok(hook(R, { QT_MEDIATION: 'off' }).code === 0, '… وتمر مع QT_MEDIATION=off');
R = project({ admob: null }); r = hook(R);
ok(r.code !== 0, 'إضافة AdMob غير مثبتة: لا وساطة');

// ===== 2) AppGallery (هواوي): Unity Ads مباشرة دون أي شيء من Google =====
for (const [label, tpl] of [['قالب onCreate', MAIN_ONCREATE], ['قالب فارغ', MAIN_EMPTY]]) {
  R = project({ store: 'huawei', main: tpl }); r = hook(R, { QT_STORE: 'huawei' });
  ok(r.code === 0, `AppGallery (${label}): الخطاف ينجح\n` + r.out);
  man = read(R, 'src', 'main', 'AndroidManifest.xml'); g = read(R, 'build.gradle');
  ok(!man.includes('APPLICATION_ID') && !man.includes('permission.AD_ID') && !man.includes('firebase_analytics')
     && !man.includes('google_analytics') && man.includes('android:host="auth-callback"') && man.includes('RECORD_AUDIO'),
     `AppGallery (${label}): البيان بلا AdMob ولا AD_ID ولا Firebase، ومعه رابط Google والميكروفون`);
  ok(!exists(R, 'google-services.json'), `AppGallery (${label}): لا google-services.json`);
  ok(duelOk(man), `AppGallery (${label}): رابط «تحدَّ صديقاً» يفتح التطبيق كذلك`);
  ok(refOk(man), `AppGallery (${label}): رابط «ادعُ صديقاً» يفتح التطبيق كذلك`);
  ok(blocked(man), `AppGallery (${label}): الأذونات الحساسة محذوفة كذلك`);
  ok(g.includes("implementation 'com.unity3d.ads:unity-ads:4.22.0'") && count(g, '// QT-UNITY-DIRECT:BEGIN') === 1
     && !g.includes('play-services-ads') && !g.includes('com.google.ads.mediation') && !g.includes('QT-MEDIATION') && !g.includes('bytedance'),
     `AppGallery (${label}): Unity Ads وحده في Gradle، ولا GMA ولا محوّلات ولا Pangle`);
  const plug = exists(R, ...JAVA, 'UnityAdsPlugin.java') ? read(R, ...JAVA, 'UnityAdsPlugin.java') : '';
  ok(/^package com\.qanontahiro\.app;/m.test(plug) && plug.includes('@CapacitorPlugin(name = "UnityAds")'),
     `AppGallery (${label}): UnityAdsPlugin.java بحزمة MainActivity`);
  const ma = read(R, ...JAVA, 'MainActivity.java');
  const reg = ma.indexOf('registerPlugin(UnityAdsPlugin.class);'), sup = ma.indexOf('super.onCreate(savedInstanceState);');
  ok(count(ma, 'registerPlugin(UnityAdsPlugin.class);') === 1 && reg > 0 && sup > reg && /import android\.os\.Bundle;/.test(ma)
     && count(ma, 'super.onCreate(') === 1, `AppGallery (${label}): التسجيل مرة واحدة قبل super.onCreate`);
  if (tpl === MAIN_ONCREATE) ok(ma.includes('EdgeToEdge.enable(this);'), 'AppGallery: بقية onCreate في القالب محفوظة');
  before = snap(R); r = hook(R, { QT_STORE: 'huawei' });
  ok(r.code === 0 && snap(R) === before, `AppGallery (${label}): تشغيل ثانٍ لا يغيّر شيئاً`);
}

// ===== 3) التبديل في المجلد نفسه: لا يبقى أثر للنسخة الأخرى =====
web(R, 'gms'); config(R, 'gms'); r = hook(R);
man = read(R, 'src', 'main', 'AndroidManifest.xml'); g = read(R, 'build.gradle');
let ma = read(R, ...JAVA, 'MainActivity.java');
ok(r.code === 0 && !exists(R, ...JAVA, 'UnityAdsPlugin.java') && !ma.includes('UnityAdsPlugin') && !g.includes('QT-UNITY-DIRECT')
   && count(g, '// QT-MEDIATION:BEGIN') === 1 && man.includes(CLOUD.admob.app) && exists(R, 'google-services.json'),
   'AppGallery ← Google Play: يزول Unity المباشر وتعود AdMob ووساطتها');
web(R, 'huawei'); config(R, 'huawei'); r = hook(R, { QT_STORE: 'huawei' }); g = read(R, 'build.gradle');
man = read(R, 'src', 'main', 'AndroidManifest.xml');
ok(r.code === 0 && !g.includes('QT-MEDIATION') && count(g, '// QT-UNITY-DIRECT:BEGIN') === 1 && !man.includes('APPLICATION_ID')
   && !man.includes('permission.AD_ID') && !exists(R, 'google-services.json'), 'Google Play ← AppGallery: تزول AdMob وما يتبعها');

// ===== 4) أخطاء الإعداد توقف البناء =====
R = project({ store: 'gms' }); r = hook(R, { QT_STORE: 'huawei' });
ok(r.code !== 0 && /native\.js/.test(r.out), 'QT_STORE=huawei مع native.js لنسخة Google Play: يتوقف البناء');
R = project({ store: 'huawei' }); r = hook(R);
ok(r.code === 0 && !read(R, 'src', 'main', 'AndroidManifest.xml').includes('APPLICATION_ID'), 'دون QT_STORE: النسخة من native.js (AppGallery)');
R = project({ store: 'huawei', includePlugins: null }); r = hook(R, { QT_STORE: 'huawei' });
ok(r.code !== 0 && /includePlugins/.test(r.out), 'نكهة huawei دون android.includePlugins: يتوقف البناء (AdMob بلا معرّف تطبيق يُسقط التطبيق)');
R = project({ store: 'huawei', includePlugins: ['@capacitor/app', '@capacitor-community/admob'] }); r = hook(R, { QT_STORE: 'huawei' });
ok(r.code !== 0 && /includePlugins/.test(r.out), 'نكهة huawei وفي includePlugins إضافة AdMob: يتوقف البناء');
R = project(); config(R, 'huawei'); r = hook(R);
ok(r.code !== 0 && /includePlugins/.test(r.out), 'نكهة gms وincludePlugins يُقصي AdMob (بقية بناء huawei): يتوقف البناء');
R = project(); fs.writeFileSync(path.join(R, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
  MANIFEST.replace('<uses-permission android:name="android.permission.INTERNET" />',
                   '<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.READ_PHONE_STATE" />'));
r = hook(R); ok(r.code !== 0 && /READ_PHONE_STATE/.test(r.out), 'بيان يعلن READ_PHONE_STATE صراحةً: يتوقف البناء');
R = project(); r = hook(R, { QT_STORE: 'hauwei' });
ok(r.code !== 0 && /QT_STORE/.test(r.out), 'QT_STORE بخطأ إملائي: يتوقف البناء');

console.log(fails.length ? `\n✗ ${fails.length} من ${n} فحصاً فشل` : `✓ خطاف أندرويد: ${n} فحصاً — Google Play (AdMob + وساطة Unity Ads وPangle) وAppGallery (Unity Ads مباشرة)`);
process.exit(fails.length ? 1 : 0);
