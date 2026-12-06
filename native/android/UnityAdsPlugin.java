package com.qanontahiro.app;

import android.app.Activity;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.widget.FrameLayout;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.unity3d.ads.IUnityAdsInitializationListener;
import com.unity3d.ads.IUnityAdsLoadListener;
import com.unity3d.ads.IUnityAdsShowListener;
import com.unity3d.ads.UnityAds;
import com.unity3d.ads.UnityAdsLoadOptions;
import com.unity3d.ads.UnityAdsShowOptions;
import com.unity3d.services.banners.BannerErrorInfo;
import com.unity3d.services.banners.BannerView;
import com.unity3d.services.banners.UnityBannerSize;

import java.util.ArrayList;
import java.util.List;

/**
 * قانون تاهيرو — نسخة AppGallery (هواوي): Unity Ads مباشرة، دون AdMob ولا خدمات Google Play.
 *
 * لا يدخل هذا الملف إلا نسخة AppGallery: ينسخه scripts/qt-android-hook.cjs إلى android/app حين يكون QT_STORE=huawei،
 * ويسجّله في MainActivity (registerPlugin قبل super.onCreate). أما نسخة Google Play فلا تعرفه أصلاً: فيها يزايد Unity Ads
 * داخل وساطة AdMob عبر محوّل Google، ويهيّئه MobileAds.initialize وحده (تهيئته من هنا هناك تُكرّرها وتفسدها).
 *
 * الواجهة (يغلّفها native/unity-ads.js في واجهة وحدة الإعلانات نفسها التي يستعملها AdMob):
 *   initialize({gameId, testMode})   ← UnityAds.initialize مرة واحدة (والطلبات المتزامنة تنتظر النتيجة نفسها)
 *   loadAd({placementId})            ← UnityAds.load: يُحَلّ عند التحميل، ويُرفض عند الفشل (NO_FILL…)
 *   showAd({placementId})            ← UnityAds.show: يُحَلّ عند نهاية الإعلان بـ {state: COMPLETED|SKIPPED}، ويُرفض إن تعذّر العرض
 *                                      والحدثان showStart وshowClick أثناءه
 *   showBanner({placementId})        ← شريط 320×50 أسفل الشاشة فوق شريط التنقل؛ الحدثان bannerLoaded {width,height} وbannerFailed
 *   hideBanner / resumeBanner / removeBanner
 * واجهة Unity المستعملة هي واجهة 4.x الموثّقة (UnityAds.load/show وBannerView)، وهي نفسها التي يستعملها محوّل Google 4.22.0.0؛
 * أعلنها Unity متقادمة منذ 4.19 ولا تُزال قبل 5.0، والإصدار مثبّت (4.22.0) في الخطاف.
 * كل نداءات Unity على الخيط الرئيسي.
 */
@SuppressWarnings("deprecation") // الواجهة 4.x متقادمة عمداً (انظر أعلاه)، فلا تملأ سجل البناء بتحذيراتها
@CapacitorPlugin(name = "UnityAds")
public class UnityAdsPlugin extends Plugin {

    private static final int BANNER_W = 320, BANNER_H = 50; // dp

    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<PluginCall> initCalls = new ArrayList<>();
    private boolean initializing = false;
    private FrameLayout bannerBox;
    private BannerView banner;

    // ---------------------------------------------------------------- التهيئة

    @PluginMethod
    public void initialize(final PluginCall call) {
        final String gameId = call.getString("gameId", "");
        final boolean testMode = !Boolean.FALSE.equals(call.getBoolean("testMode", true)); // الافتراضي: وضع الاختبار
        if (gameId == null || !gameId.matches("\\d{5,12}")) {
            call.reject("Unity Ads: gameId غير صالح", "INVALID_ARGUMENT");
            return;
        }
        ui(() -> {
            if (UnityAds.isInitialized()) {
                call.resolve();
                return;
            }
            initCalls.add(call);
            if (initializing) return;
            initializing = true;
            UnityAds.initialize(getContext().getApplicationContext(), gameId, testMode, new IUnityAdsInitializationListener() {
                public void onInitializationComplete() {
                    ui(() -> {
                        initializing = false;
                        for (PluginCall c : drainInit()) c.resolve();
                    });
                }

                public void onInitializationFailed(UnityAds.UnityAdsInitializationError error, String message) {
                    ui(() -> {
                        initializing = false;
                        for (PluginCall c : drainInit()) c.reject(text(message, error), String.valueOf(error));
                    });
                }
            });
        });
    }

    // ---------------------------------------------------------------- البيني والمكافأة

    @PluginMethod
    public void loadAd(final PluginCall call) {
        final String placementId = call.getString("placementId", "");
        if (isEmpty(placementId)) {
            call.reject("Unity Ads: placementId مطلوب", "INVALID_ARGUMENT");
            return;
        }
        ui(() -> UnityAds.load(placementId, new UnityAdsLoadOptions(), new IUnityAdsLoadListener() {
            public void onUnityAdsAdLoaded(String id) {
                call.resolve(withPlacement(id));
            }

            public void onUnityAdsFailedToLoad(String id, UnityAds.UnityAdsLoadError error, String message) {
                call.reject(text(message, error), String.valueOf(error));
            }
        }));
    }

    @PluginMethod
    public void showAd(final PluginCall call) {
        final String placementId = call.getString("placementId", "");
        if (isEmpty(placementId)) {
            call.reject("Unity Ads: placementId مطلوب", "INVALID_ARGUMENT");
            return;
        }
        ui(() -> {
            Activity activity = getActivity();
            if (activity == null || activity.isFinishing()) {
                call.reject("Unity Ads: لا نشاط ظاهر للعرض", "NOT_READY");
                return;
            }
            UnityAds.show(activity, placementId, new UnityAdsShowOptions(), new IUnityAdsShowListener() {
                public void onUnityAdsShowFailure(String id, UnityAds.UnityAdsShowError error, String message) {
                    call.reject(text(message, error), String.valueOf(error));
                }

                public void onUnityAdsShowStart(String id) {
                    notifyListeners("showStart", withPlacement(id));
                }

                public void onUnityAdsShowClick(String id) {
                    notifyListeners("showClick", withPlacement(id));
                }

                public void onUnityAdsShowComplete(String id, UnityAds.UnityAdsShowCompletionState state) {
                    JSObject r = withPlacement(id);
                    r.put("state", String.valueOf(state)); // COMPLETED: شوهد حتى آخره (المكافأة)، SKIPPED: تُخطّي
                    call.resolve(r);
                }
            });
        });
    }

    // ---------------------------------------------------------------- الشريط

    @PluginMethod
    public void showBanner(final PluginCall call) {
        final String placementId = call.getString("placementId", "");
        if (isEmpty(placementId)) {
            call.reject("Unity Ads: placementId مطلوب", "INVALID_ARGUMENT");
            return;
        }
        ui(() -> {
            Activity activity = getActivity();
            ViewGroup content = activity == null ? null : (ViewGroup) activity.findViewById(android.R.id.content);
            if (content == null) {
                call.reject("Unity Ads: لا واجهة لعرض الشريط", "NOT_READY");
                return;
            }
            destroyBanner();
            // حاوية فوق WebView أسفل الشاشة، فوق شريط التنقل (التطبيق يرسم تحت أشرطة النظام منذ Capacitor 8)
            bannerBox = new FrameLayout(activity);
            content.addView(bannerBox, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL));
            bannerBox.setOnApplyWindowInsetsListener((v, insets) -> {
                placeAboveNavBar(bottomInset(insets));
                return insets;
            });
            placeAboveNavBar(bottomInset(content.getRootWindowInsets()));
            final BannerView view = new BannerView(activity, placementId, new UnityBannerSize(BANNER_W, BANNER_H));
            view.setListener(new BannerView.IListener() {
                public void onBannerLoaded(BannerView v) {
                    if (v != banner) return;
                    JSObject r = withPlacement(placementId);
                    r.put("width", BANNER_W);
                    r.put("height", BANNER_H);
                    notifyListeners("bannerLoaded", r);
                }

                public void onBannerShown(BannerView v) {}

                public void onBannerClick(BannerView v) {}

                public void onBannerFailedToLoad(BannerView v, BannerErrorInfo info) {
                    if (v != banner) return;
                    JSObject r = withPlacement(placementId);
                    r.put("message", info == null || info.errorMessage == null ? "no fill" : info.errorMessage);
                    notifyListeners("bannerFailed", r);
                }

                public void onBannerLeftApplication(BannerView v) {}
            });
            banner = view;
            bannerBox.addView(view, new FrameLayout.LayoutParams(dp(BANNER_W), dp(BANNER_H)));
            view.load();
            call.resolve();
        });
    }

    @PluginMethod
    public void hideBanner(final PluginCall call) {
        ui(() -> {
            if (bannerBox != null) bannerBox.setVisibility(View.GONE);
            call.resolve();
        });
    }

    @PluginMethod
    public void resumeBanner(final PluginCall call) {
        ui(() -> {
            if (bannerBox != null) {
                bannerBox.setVisibility(View.VISIBLE);
                placeAboveNavBar(bottomInset(bannerBox.getRootWindowInsets()));
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void removeBanner(final PluginCall call) {
        ui(() -> {
            destroyBanner();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        main.post(this::destroyBanner);
        super.handleOnDestroy();
    }

    // ---------------------------------------------------------------- أدوات

    private void destroyBanner() {
        BannerView old = banner;
        banner = null;
        if (bannerBox != null) {
            bannerBox.removeAllViews();
            ViewGroup parent = (ViewGroup) bannerBox.getParent();
            if (parent != null) parent.removeView(bannerBox);
            bannerBox = null;
        }
        if (old != null) {
            try {
                old.destroy();
            } catch (Exception ignored) {
                // الشريط أُزيل من الواجهة على كل حال
            }
        }
    }

    private void placeAboveNavBar(int bottom) {
        if (bannerBox == null) return;
        ViewGroup.LayoutParams lp = bannerBox.getLayoutParams();
        if (lp instanceof FrameLayout.LayoutParams && ((FrameLayout.LayoutParams) lp).bottomMargin != bottom) {
            ((FrameLayout.LayoutParams) lp).bottomMargin = bottom;
            bannerBox.setLayoutParams(lp);
        }
    }

    @SuppressWarnings("deprecation")
    private static int bottomInset(WindowInsets insets) {
        if (insets == null) return 0;
        if (Build.VERSION.SDK_INT >= 30) {
            return insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()).bottom;
        }
        return insets.getSystemWindowInsetBottom();
    }

    private int dp(int v) {
        return Math.round(v * getContext().getResources().getDisplayMetrics().density);
    }

    private List<PluginCall> drainInit() {
        List<PluginCall> out = new ArrayList<>(initCalls);
        initCalls.clear();
        return out;
    }

    private void ui(Runnable r) {
        if (Looper.myLooper() == Looper.getMainLooper()) r.run();
        else main.post(r);
    }

    private static JSObject withPlacement(String id) {
        JSObject r = new JSObject();
        r.put("placementId", id);
        return r;
    }

    private static String text(String message, Object error) {
        return "Unity Ads: " + (isEmpty(message) ? String.valueOf(error) : message);
    }

    private static boolean isEmpty(String s) {
        return s == null || s.trim().isEmpty();
    }
}
