#!/usr/bin/env bash
# =========================================================================
# قانون تاهيرو — نشر الإصدار كاملاً بأمر واحد (Termux أو أي طرفية فيها Node 18+ وgit):
#   1) الخادم: Supabase — الهجرات، الدخول المجهول وGoogle، الأسرار، الدوال الثلاث (النبض وTAHIRO AI والتحقق من مكافآت AdMob)،
#      قاعدة المعرفة، ومكتبة القوانين (نصوص المواد التي يجيب منها TAHIRO AI أولاً)، وفحوص حية
#   2) الموقع ونسخة الويب من التطبيق: Firebase Hosting ← https://qanon-47831.web.app (ومعه app-ads.txt لـ AdMob)
#   3) المستودع: GitHub ← يبني Actions تطبيقي أندرويد (APK/AAB) وiPhone (TestFlight متى وُجدت أسراره) ويشغّل الاختبارات
# كل خطوة تتوقف عند أول خطأ وتقول سببه. ولتخطي خطوة: QT_SKIP=cloud أو hosting أو github (أو أكثر، بفواصل).
# v8.31.2: قبل كل ذلك حارس الإصدار (tools/version-guard.mjs): إن كانت الحزمة المفكوكة هنا أقدم من آخر ما نُشر على GitHub
# (كأن يُعاد أمر حزمة قديمة بعد أحدث) يتوقف قبل أن يُرفع أي شيء، ويكتب أمر آخر حزمة. ولنشر إصدار أقدم عمداً: QT_SKIP=guard
# =========================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
SKIP=",${QT_SKIP:-},"
# v8.10.1: إن توقف النشر قيل في آخر سطر عند أي خطوة توقف، فلا يُظن أنه تمّ (السبب في الأسطر التي فوقه، في السطر الذي يبدأ بـ ✗)
STEP="التحضير"
trap 'c=$?; if [ "$c" -ne 0 ]; then printf "\n✗ توقف النشر عند: %s (الرمز %s). السبب في الأسطر التي فوق هذا السطر، في السطر الذي يبدأ بـ ✗.\n" "$STEP" "$c"; fi' EXIT
command -v node >/dev/null || { echo "✗ يلزم Node.js:  pkg install nodejs"; exit 1; }
if [[ "$SKIP" != *",guard,"* ]]; then
  STEP="حارس الإصدار (لا تُنشر حزمة أقدم فوق أحدث)"
  node tools/version-guard.mjs
fi
STEP="التحضير"
[ -f dist/site/index.html ] && [ -f dist/app/index.html ] || {
  command -v python3 >/dev/null && python3 build.py || { echo "✗ dist/ غير موجود: شغّل python3 build.py (pkg install python)"; exit 1; }; }

if [[ "$SKIP" != *",cloud,"* ]]; then
  echo "== 1/3 الخادم: Supabase =="
  STEP="1/3 الخادم (Supabase)"
  node tools/deploy-cloud.mjs
fi

if [[ "$SKIP" != *",hosting,"* ]]; then
  echo
  echo "== 2/3 الموقع والتطبيق على الويب: Firebase Hosting =="
  STEP="2/3 الموقع (Firebase Hosting)"
  FB="npx -y firebase-tools@latest"
  $FB login --no-localhost
  $FB deploy --only hosting --project qanon-47831 --non-interactive
fi

if [[ "$SKIP" != *",github,"* ]]; then
  echo
  echo "== 3/3 المستودع: GitHub (يبني تطبيق أندرويد) =="
  STEP="3/3 GitHub"
  bash scripts/push-to-github.sh
fi

echo
echo "✓ انتهى. التطبيق على الويب: https://qanon-47831.web.app  ·  صفحة التعريف: https://qanon-47831.web.app/about"
echo "  تطبيق أندرويد: https://github.com/${GH_USER:-zayntahiri1-netizen}/${GH_REPO:-qanontahiro}/actions ← آخر تشغيل ← Artifacts"
echo "    gms-google-play-aab ← Google Play · gms-test-apk ← اختبار · huawei-appgallery-apk ← AppGallery"
echo "    أو بعد انتهاء البناء: bash tools/fetch-builds.sh (ينزّلها إلى Download/qanoun-tahiro-builds)"
echo "  حالة البناء وأسباب فشله إن فشل (أندرويد وiPhone والاختبارات): node tools/verify-deploy.mjs --wait"
echo "  v8.8 (مرة واحدة): عنوان التحقق من المكافآت في وحدة AdMob «بمكافأة» (طُبع في خطوة الخادم أعلاه)،"
echo "    وإعدادات الخصوصية لدى Mistral وOpenRouter وGroq — الخطوات في docs/v8-guide.md القسم 13"
echo "  v8.9 (مرة واحدة إن ظهر في الفحوص): Mistral 402 ← فعّل خطة «Experiment» المجانية، وAbly 40161 ← انشر ثم أعد الفحص —"
echo "    الخطوات شاشةً شاشة في docs/v8-guide.md القسم 14"
