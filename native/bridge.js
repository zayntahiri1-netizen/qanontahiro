/* =========================================================================
 * قانون تاهيرو — جسر Capacitor لتطبيقي أندرويد وiPhone.
 * يُحمَّل بعد capacitor.js (الحزمة الجاهزة من @capacitor/core) وقبل شيفرة التطبيق،
 * وتضعهما tools/cap-web.mjs في www/ عند بناء تطبيق الهاتف فقط؛ الويب والملف المستقل لا يريانه.
 *
 * يكشف للتطبيق window.QT_CAP:
 *   App        ← عودة الدخول بـ Google عبر الرابط com.qanontahiro.app://auth-callback (appUrlOpen / getLaunchUrl)
 *                وروابط «تحدَّ صديقاً» (v8.15): com.qanontahiro.app://duel/<الرمز> و‎https://<الموقع>/c/<الرمز> تفتح التحدي نفسه
 *   Browser    ← فتح صفحة Google في متصفح النظام (Custom Tabs في أندرويد، وSafari في iPhone)؛ Google يمنع الدخول داخل WebView
 *   Share      ← ورقة المشاركة في النظام (v8.21، @capacitor/share): التحدي والدعوة ومنشورات «مجتمع القانونيين»؛ وإن غابت فالنسخ
 *   FirebaseAnalytics ← الإحصاءات الأصلية في أندرويد (ملف google-services.json)، ولا تعمل إلا بعد موافقة المستخدم
 *   SystemBars ← لون أيقونات شريط الحالة يتبع سمة التطبيق (ليل/نهار)
 *   AdMob      ← الإعلانات في نسخة Google Play (@capacitor-community/admob): الموافقة (UMP)، والشريط، والبينية، والمكافأة،
 *                وشاشة الفتح؛ ومعها Unity Ads وPangle مزايدَين داخل وساطة AdMob (v8.7) دون أي شيفرة هنا
 *   UnityAds   ← الإعلانات في نسخة AppGallery (هواوي) وحدها (v8.7): Unity Ads مباشرة بالواجهة نفسها (native/unity-ads.js)
 *   store      ← النكهة: 'gms' (Google Play) أو 'huawei' (AppGallery) من QT_STORE في tools/cap-web.mjs، و'appstore' في iPhone
 *   adsMode    ← 'test' (إعلانات تجريبية) أو 'live'؛ تضعه tools/cap-web.mjs من QT_ADS، والافتراضي تجريبي دائماً
 *
 * في iPhone لا تُضمَّن إضافتا AdMob وFirebaseAnalytics أصلاً (ios.includePlugins في capacitor.config.json):
 * فلا إعلانات ولا إحصاءات ولا تتبع في نسخة iPhone، ويكون AdMob وFirebaseAnalytics هنا null.
 * وفي نسخة AppGallery لا تُضمَّنان كذلك (android.includePlugins في بناء هواوي): لا AdMob ولا Firebase ولا خدمات Google،
 * وإعلاناتها من Unity Ads وحده عبر UnityAds.
 * الإضافات تُسجَّل بأسمائها الأصلية دون حزمها في الويب: لا حاجة إلى مجمّع (bundler)، ولا تُسحب حزمة Firebase للويب.
 * التخزين يبقى في ذاكرة WebView الدائمة (localStorage) كما في الإصدارات السابقة، فلا ينتقل تقدم أحد ولا يضيع.
 * ========================================================================= */
(function () {
  'use strict';
  var X = window.capacitorExports, C = window.Capacitor;
  if (!X || !C || typeof X.registerPlugin !== 'function') return;
  if (!(C.isNativePlatform && C.isNativePlatform())) return;
  var reg = X.registerPlugin;
  var platform = C.getPlatform ? C.getPlatform() : 'android';
  // في iPhone: الإضافة غير المضمَّنة لا تُسجَّل (null)، فلا يحاول التطبيق استعمالها؛ وفي أندرويد كل الإضافات مضمَّنة كما كانت
  var avail = function (name) {
    try { return C.isPluginAvailable && C.isPluginAvailable(name) ? reg(name) : null; } catch (e) { return null; }
  };
  var opt = function (name) { return platform !== 'ios' ? reg(name) : avail(name); };
  // النكهة: gms لـ Google Play (AdMob ووساطته) أو huawei لـ AppGallery (Unity Ads مباشرة، دون أي إضافة من Google)
  var store = window.QT_STORE === 'huawei' ? 'huawei' : platform === 'ios' ? 'appstore' : 'gms';
  var google = store !== 'huawei';
  var unity = function () {
    if (google || typeof window.QT_UNITY !== 'function') return null;
    var p = avail('UnityAds');
    return p ? window.QT_UNITY(p) : null;
  };
  window.QT_CAP = Object.freeze({
    platform: platform,
    store: store,
    App: reg('App'),
    Browser: reg('Browser'),
    Share: avail('Share'),
    FirebaseAnalytics: google ? opt('FirebaseAnalytics') : null,
    SystemBars: X.SystemBars || reg('SystemBars'),
    AdMob: google ? opt('AdMob') : null,
    UnityAds: unity(),
    adsMode: window.QT_ADS_MODE === 'live' ? 'live' : 'test'
  });
})();
