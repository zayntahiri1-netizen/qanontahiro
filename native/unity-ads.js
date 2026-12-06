/* =========================================================================
 * قانون تاهيرو — محرّك الإعلانات في نسخة AppGallery (هواوي): Unity Ads مباشرة، دون AdMob ولا خدمات Google.
 * تُلحقه tools/cap-web.mjs بـ native.js في نسخة AppGallery وحدها (QT_STORE=huawei)، قبل native/bridge.js؛
 * ونسخة Google Play لا تحمله أصلاً: فيها يزايد Unity Ads داخل وساطة AdMob، ويهيّئه AdMob وحده.
 *
 * يعرّف window.QT_UNITY(plugin): يلفّ الإضافة الأصلية UnityAds (native/android/UnityAdsPlugin.java) في الواجهة نفسها
 * التي تستعملها وحدة الإعلانات في التطبيق مع AdMob — الدوال والأحداث بأسمائها — فتبقى سياسة العرض واحدة
 * (متى يظهر الإعلان ومتى لا يظهر)، ويختلف المحرّك وحده (كيف يُهيَّأ ويُحمَّل ويُعرض):
 *   الموافقة    ← لا UMP في هذا المسار: Unity Ads يعرض موافقته المدمجة حيث يلزمه القانون، فطلب الإعلانات مسموح هنا
 *   initialize  ← UnityAds.initialize({gameId, testMode}) — وضع الاختبار علمٌ عند التهيئة (لا وحدات تجريبية في Unity)
 *   الشريط      ← showBanner / hideBanner / resumeBanner / removeBanner؛ وbannerAdSizeChanged بعد تحميل فعلي فقط،
 *                 فلا يُحجز مكان لشريط لم يصل
 *   البيني      ← prepareInterstitial / showInterstitial وأحداث interstitialAd*
 *   المكافأة    ← prepareRewardVideoAd / showRewardVideoAd؛ والمكافأة (onRewardedVideoAdReward) عند COMPLETED وحدها
 *   شاشة الفتح  ← لا يقدّمها Unity Ads: تُرفض، ولا يطلبها التطبيق أصلاً (لا وحدة appOpen في هذه النسخة)
 * ========================================================================= */
(function () {
  'use strict';
  window.QT_UNITY = function (U) {
    if (!U) return null;
    var L = {};                                         // المستمعون بأسماء أحداث AdMob
    var cur = { inter: '', reward: '' }, ready = { inter: false, reward: false }, full = '';
    var banner = { on: false, loaded: false, w: 0, h: 0 };
    var emit = function (ev, data) {
      (L[ev] || []).slice().forEach(function (fn) { try { fn(data || {}); } catch (e) {} });
    };
    var size = function () {
      emit('bannerAdSizeChanged', banner.on && banner.loaded ? { width: banner.w, height: banner.h } : { width: 0, height: 0 });
    };
    var err = function (e) { return { code: (e && e.code) || 'ERROR', message: (e && e.message) || String(e || '') }; };
    var listen = function (ev, fn) {
      try { var p = U.addListener(ev, fn); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    };
    listen('showStart', function () {
      if (full === 'inter') emit('interstitialAdShowed', {});
      else if (full === 'reward') emit('onRewardedVideoAdShowed', {});
    });
    listen('bannerLoaded', function (i) {
      banner.loaded = true; banner.w = (i && i.width) || 320; banner.h = (i && i.height) || 50;
      if (banner.on) size();
    });
    listen('bannerFailed', function (i) {
      banner.loaded = false;
      if (banner.on) emit('bannerAdFailedToLoad', { code: 'NO_FILL', message: (i && i.message) || '' });
    });
    var consent = function () {
      return Promise.resolve({ status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true,
                               privacyOptionsRequirementStatus: 'NOT_REQUIRED' });
    };
    var load = function (kind, adId, okEv, failEv) {
      cur[kind] = adId; ready[kind] = false;
      return U.loadAd({ placementId: adId }).then(function () {
        ready[kind] = true; emit(okEv, { adUnitId: adId }); return { adUnitId: adId };
      }, function (e) { emit(failEv, err(e)); throw e; });
    };
    // العرض كما في إضافة AdMob: يُحَلّ الوعد فور بدء العرض، والنهاية (أو تعذّر العرض) تصل أحداثاً
    var show = function (kind, done, failEv) {
      if (!ready[kind] || !cur[kind]) return Promise.reject(new Error('Unity Ads: no loaded ad'));
      ready[kind] = false; full = kind;
      U.showAd({ placementId: cur[kind] }).then(function (r) { full = ''; done(r || {}); },
                                                 function (e) { full = ''; emit(failEv, err(e)); });
      return Promise.resolve({});
    };
    var none = function () { return Promise.reject(new Error('Unity Ads: no app open format')); };
    return Object.freeze({
      network: 'unity',
      addListener: function (ev, fn) {
        (L[ev] = L[ev] || []).push(fn);
        return Promise.resolve({ remove: function () {
          L[ev] = (L[ev] || []).filter(function (f) { return f !== fn; }); return Promise.resolve();
        } });
      },
      requestConsentInfo: consent,
      showConsentForm: consent,
      showPrivacyOptionsForm: function () { return Promise.resolve({}); },
      initialize: function (o) {
        o = o || {};
        return U.initialize({ gameId: String(o.gameId || ''), testMode: o.testMode !== false });
      },
      showBanner: function (o) {
        banner.on = true; banner.loaded = false;
        return U.showBanner({ placementId: (o && o.adId) || '' });
      },
      hideBanner: function () { banner.on = false; return U.hideBanner().then(function (r) { size(); return r; }); },
      resumeBanner: function () { banner.on = true; return U.resumeBanner().then(function (r) { if (banner.loaded) size(); return r; }); },
      removeBanner: function () { banner.on = false; banner.loaded = false; return U.removeBanner().then(function (r) { size(); return r; }); },
      prepareInterstitial: function (o) { return load('inter', (o && o.adId) || '', 'interstitialAdLoaded', 'interstitialAdFailedToLoad'); },
      showInterstitial: function () {
        return show('inter', function () { emit('interstitialAdDismissed', {}); }, 'interstitialAdFailedToShow');
      },
      prepareRewardVideoAd: function (o) { return load('reward', (o && o.adId) || '', 'onRewardedVideoAdLoaded', 'onRewardedVideoAdFailedToLoad'); },
      showRewardVideoAd: function () {
        return show('reward', function (r) {
          if (r.state === 'COMPLETED') emit('onRewardedVideoAdReward', { type: 'reward', amount: 1 });
          emit('onRewardedVideoAdDismissed', {});
        }, 'onRewardedVideoAdFailedToShow');
      },
      loadAppOpen: none,
      isAppOpenLoaded: function () { return Promise.resolve({ value: false }); },
      showAppOpen: none
    });
  };
})();
