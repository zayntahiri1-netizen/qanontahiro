#!/usr/bin/env bash
# =========================================================================
# قانون تاهيرو — أسطر الخطأ من سجل خطوة فاشلة في GitHub Actions تُكتب «ملاحظاتٍ» (annotations) (v8.31.2):
#   bash scripts/ci-errors.sh "<اسم الخطوة>" <ملف السجل>
# تظهر في صفحة التشغيل تحت «Annotations»، ويقرؤها tools/verify-deploy.mjs من واجهة GitHub العامة فيطبعها في Termux،
# فيُعرف سبب فشل بناء iPhone (أو غيره) دون فتح السجل الطويل. يكتب ثمانية أسطر على الأكثر، ثم آخر السجل.
# =========================================================================
title=${1:-step}; log=${2:-}
title=${title//[,:]/ }
if [ ! -s "$log" ]; then echo "::error title=$title::(no log)"; exit 0; fi
esc(){ local s=$1; s=${s//'%'/'%25'}; s=${s//$'\r'/}; s=${s//$'\n'/'%0A'}; printf '%s' "$s"; }
# أسطر الخطأ: error/fatal/failed (xcodebuild وaltool وnpm وgit)، و✗ (أدوات المشروع)؛ دون التكرار ودون أسطر التحذير
grep -E -i '(^|[^a-z])(error|fatal|failed|failure)([^a-z]|$)|✗' "$log" \
  | grep -v -E -i '^[[:space:]]*$|warning:|error-?prone|errors? *= *0([^0-9]|$)|(^|[^0-9])0 errors?([^a-z]|$)|with-error|-Werror' \
  | sed -E 's/^[[:space:]]+//; s#/Users/runner/work/[^ ]*/(ios|node_modules)/#\1/#g' \
  | awk '!seen[$0]++' | head -8 \
  | while IFS= read -r line; do echo "::error title=$title::$(esc "${line:0:400}")"; done
echo "----- آخر السجل ($title) -----"
tail -n 60 "$log"
