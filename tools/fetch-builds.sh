#!/usr/bin/env bash
# =========================================================================
# قانون تاهيرو — تنزيل ملفات تطبيق أندرويد من GitHub Actions إلى الهاتف (Termux)، كلٌّ في مجلد باسم وجهته (v8.7):
#
#   bash tools/fetch-builds.sh                 ← ملفات آخر تشغيل مكتمل لـ Android
#   bash tools/fetch-builds.sh --build         ← يشغّل بناءً جديداً للنكهتين، وينتظره، ثم ينزّل ملفاته
#   bash tools/fetch-builds.sh --build huawei  ← (أو gms) نكهة واحدة
#
# المجلد: /sdcard/Download/qanoun-tahiro-builds/<الإصدار>/ ، وفيه:
#   gms-google-play-aab-…/   ← ملف ‎.aab يُرفع إلى Google Play Console
#   gms-test-apk-…/          ← ملف ‎.apk للتثبيت المباشر والاختبار (لا يُرفع إلى أي متجر)
#   huawei-appgallery-apk-…/ ← ملف ‎.apk يُرفع إلى AppGallery Connect
#   (ودون أسرار التوقيع: gms-debug-apk-… وhuawei-debug-apk-… للاختبار وحده)
# ومع كل ملف SHA256SUMS.txt، ويتحقق السكربت منه بعد التنزيل.
#
# الرمز: GH_TOKEN في البيئة، أو يُطلب مخفياً (صلاحية repo؛ وworkflow أيضاً مع --build). لا يُحفظ في أي ملف.
# يلزم: curl وunzip وpython3 (pkg install -y curl unzip python).
# =========================================================================
set -euo pipefail
GH_USER=${GH_USER:-zayntahiri1-netizen}
GH_REPO=${GH_REPO:-qanontahiro}
OUT=${QT_BUILDS_DIR:-/sdcard/Download/qanoun-tahiro-builds}
API=https://api.github.com/repos/$GH_USER/$GH_REPO
BUILD=""; FLAVOR=both
if [ "${1:-}" = "--build" ]; then BUILD=1; FLAVOR=${2:-both}; fi
case "$FLAVOR" in both|gms|huawei) ;; *) echo "✗ النكهة: both أو gms أو huawei"; exit 1 ;; esac
for c in curl unzip python3; do command -v "$c" >/dev/null || { echo "✗ يلزم $c: pkg install -y curl unzip python"; exit 1; }; done
[ -n "${GH_TOKEN:-}" ] || { read -rsp "رمز GitHub (صلاحية repo${BUILD:+ وworkflow}): " GH_TOKEN < /dev/tty; echo; }
H=(-H "Authorization: Bearer $GH_TOKEN" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28")
get(){ curl -fsSL "${H[@]}" "$1"; }
py(){ python3 -c "$1"; }

if [ -n "$BUILD" ]; then
  T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  curl -fsSL -X POST "${H[@]}" "$API/actions/workflows/android.yml/dispatches" \
    -d "{\"ref\":\"main\",\"inputs\":{\"flavor\":\"$FLAVOR\"}}" >/dev/null \
    || { echo "✗ تعذّر تشغيل البناء (الرمز يلزمه صلاحية workflow)"; exit 1; }
  echo "… بدأ بناء جديد ($FLAVOR)؛ ينتهي عادة في 10-20 دقيقة"
  RUN=""
  for _ in $(seq 1 120); do
    sleep 30
    J=$(get "$API/actions/workflows/android.yml/runs?branch=main&event=workflow_dispatch&per_page=5")
    RUN=$(printf '%s' "$J" | py "import json,sys; r=[x for x in json.load(sys.stdin)['workflow_runs'] if x['created_at']>='$T0']; print(r[-1]['id'] if r else '')")
    [ -n "$RUN" ] || continue
    ST=$(get "$API/actions/runs/$RUN" | py "import json,sys; d=json.load(sys.stdin); print(d['status'], d['conclusion'] or '')")
    echo "  التشغيل $RUN: $ST"
    case "$ST" in completed*) break ;; esac
  done
  [ -n "$RUN" ] || { echo "✗ لم يظهر التشغيل الجديد"; exit 1; }
else
  RUN=$(get "$API/actions/workflows/android.yml/runs?branch=main&status=completed&per_page=1" \
        | py "import json,sys; r=json.load(sys.stdin)['workflow_runs']; print(r[0]['id'] if r else '')")
  [ -n "$RUN" ] || { echo "✗ لا تشغيل مكتمل لـ Android بعد"; exit 1; }
fi

INFO=$(get "$API/actions/runs/$RUN" | py "import json,sys; d=json.load(sys.stdin); print(d['conclusion'] or '-', d['html_url'])")
echo "التشغيل $RUN: $INFO"
LIST=$(get "$API/actions/runs/$RUN/artifacts?per_page=100" | py "
import json,sys
for a in json.load(sys.stdin)['artifacts']:
    if not a['expired']: print(a['name'], a['archive_download_url'])")
[ -n "$LIST" ] || { echo "✗ لا ملفات في هذا التشغيل (فشل البناء أو انتهت مدة حفظها: 30 يوماً)"; exit 1; }
n=0
while read -r NAME URL; do
  V=${NAME##*-}; D="$OUT/$V/$NAME"
  rm -rf "$D"; mkdir -p "$D"
  curl -fsSL "${H[@]}" -o "$D/artifact.zip" "$URL"
  unzip -oq "$D/artifact.zip" -d "$D" && rm -f "$D/artifact.zip"
  if [ -f "$D/SHA256SUMS.txt" ]; then (cd "$D" && sha256sum -c --quiet SHA256SUMS.txt) || { echo "✗ $NAME: البصمة لا تطابق"; exit 1; }; fi
  for f in "$D"/*.aab "$D"/*.apk; do [ -f "$f" ] && echo "✓ $f ($(du -h "$f" | cut -f1))"; done
  n=$((n + 1))
done <<< "$LIST"
echo "✓ $n ملفات في $OUT — ‎.aab إلى Google Play Console، وhuawei-appgallery إلى AppGallery Connect، وtest/debug للتثبيت المباشر فقط"
