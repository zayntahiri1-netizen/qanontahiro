#!/usr/bin/env bash
# =========================================================================
# قانون تاهيرو — اختبارات التوليفة السحابية (اختيارية، تحتاج Postgres 16 و Playwright):
#   1) tests/sql/behave.sql   : 46 فحصاً لدوال Supabase وصلاحياتها على Postgres حقيقي بمحاكاة بيئة Supabase
#   2) tests/browser/e2e_cloud.js : ثلاثة أجهزة، الهوية والنقل والحذف والمزامنة واللوحة والنبض والتحدي والإعلان والإحصاءات
#   3) tests/browser/e2e_site.js  : الموقع متصلاً ودون اتصال، هاتفاً وسطح مكتب
#   3ب) tests/browser/e2e_challenge.js: صفحة رابط «تحدَّ صديقاً» (‎/c/<الرمز>) تفتح التحدي في التطبيق لا في الموقع (v8.15)،
#       وصفحة رابط «ادعُ صديقاً» (‎/r/<الرمز>) مثلها (v8.16)
#   3ب2) tests/browser/e2e_v817.js: التطبيق في جذر الموقع (v8.17)، وصفحة التعريف في ‎/about، والعنوان القديم ‎/app/ ينقل إليه، ومن فتحه
#       منه قبلُ يصل إليه ببياناته (عامل الخدمة القديم يُخلي مكانه)، وعامل الجذر لا يخزّن غير ملفات التطبيق (منفذه 8767)
#   3ب3) tests/browser/e2e_v818.js: إعلانات Google AdSense في الموقع ونسخة الويب (ads.txt، والمواضع، ووضع الاختبار، والمكافأة في الويب)،
#       ورابط Google Play، ولا AdSense في تطبيق الهاتف (منفذه 8768، وAdSense بديل)؛ ورمز AdSense عند فتح الصفحة (v8.19)؛ وعلامات
#       «الاستجابة لحظر الإعلانات» وشريط Google السفلي مع مانع يحجبها، ومكانه محجوز فلا يغطي التطبيق (v8.20)
#   3ب4) tests/browser/e2e_v819.js: «من نحن» و«اتصل بنا» بأربع لغات، ونموذج المراسلة إلى Postgres حقيقي (التحقق والفخ والحدود)،
#       والروابط في الموقع والتطبيق، ولوحة المؤلف (منفذه 8769)
#   3ب5) tests/browser/e2e_v821.js: «مجتمع القانونيين» — البطاقة تحت الفروع، والاسم المستعار يقرأ ونافذة Google، والنشر بالطبقتين، والتفاعل
#        والإهداء والمتابعة والصداقة والاقتباس والمشاركة والحظر والمجموعات الخاصة وتحدي QCM، ورابط #post=، والحذف بتأكيدين، ولوحة المؤلف
#   3ب6) tests/browser/e2e_v822.js: إعلان المكافأة من Google Ad Manager في الويب (GPT الرسمية عند الطلب، والمحطات والمضاعفة وساعة دون إعلانات،
#        والمنح والإغلاق ولا إعلان والصفحة التي لا تدعمه، ومانع يحجب gpt.js، ولا GPT في تطبيق الهاتف)
#   3ب7) tests/browser/e2e_v823.js: المشاركة في «مجتمع القانونيين» بمادة أو قرار مرفق، وقسم المجتمع في جواب TAHIRO AI، والفرنسية و320px
#   3ب8) tests/browser/e2e_v824.js: شارة التطبيق في الدخول، والصورة الشخصية عند الدخول ومن الملف، وزرّا المجتمع فوق المنشورات، والتعليق
#        بالرد والإعجاب والإهداء والحفظ والمشاركة والاقتباس والإرفاق، ومنشور المجموعة الخاصة يُقرأ ويُقفل تفاعله، والمحادثة كاملة بمصادرها و320px
#   3ب9) tests/browser/e2e_v825.js: لا ختم في صور الحسابات (خمس أيقونات والتلقائية معلَّمة)، والاسم التلقائي في الدخول، ودخول Google الأول
#        باختيار الاسم الظاهر والأيقونة أو صورة الحساب، ورفع صورة من الجهاز (المعاينة والفحص والرفض والبديل)، والحساب الرسمي ومحتواه،
#        ونوع المنشور «عادي» دون عنوان، والنصف العلوي الجديد للردهة (والوضع الفاتح و320px)
#   3ب10) tests/browser/e2e_v830.js: زر «المجتمع» في صفحة السؤال، والاقتراح بعد الجواب (أحياناً، وبحدّه، و«لا تقترح مجدداً»)، والمشاركة
#        دون تعليق (تُنشر مباشرة)، ومنشور متصدري الترتيب اليومي لوحةً في الصفحة العامة وفي بطاقة الردهة، و320px
#   3ب11) tests/browser/e2e_v831.js: دون اتصال: اختيار القانون في الفرع، والبحث بالمعنى في النصوص، و«مادة اليوم»، و«مدرّب الآجال»،
#        و«المصطلحات القانونية»، والأكثر وروداً في المكتبة، وأجوبة التحدي بالترتيب الجديد (v:2)، وبثلاث لغات و320px
#   3ج) tests/browser/e2e_v816.js : غرفة التحدي (ينتقل من فيها إلى الأسئلة معاً بعدٍّ تنازلي واحد، ثلاثة وأكثر، ومن يلحق بعد البدء)،
#       و«ادعُ صديقاً» (الرمز ورابطه، و500 للصديق و500 للداعي، ونافذتاهما، وشاشة الدخول، والرفض للحساب القديم)
#   4) tests/fn/run.mjs           : دالة النبض بشيفرتها نفسها
#   5) tests/fn/run-ai.mjs        : «TAHIRO AI» بشيفرته نفسها، ونموذج بديل، والبنك كاملاً في قاعدة المعرفة ومكتبة القوانين كاملة،
#                                   ثم أداة الفحص الذاتي tools/ai-selftest.mjs على خادم محلي يلف الدالة نفسها
#   5أ) tests/fn/run-ai88.mjs     : v8.8 — توليفة المزوّدين (Groq ثم Mistral ثم OpenRouter ثم Cloudflare، وGemini أخيراً) ومحفظة التوكن
#   5ب) tests/fn/run-ai89.mjs و run-ai810.mjs: v8.9 — الصوت بالتوليفة واستشهاد الدردشة؛ وv8.10 — ترتيب المصادر (نصوص التطبيق، فمعرفة TAHIRO AI،
#       فالمصادر الرسمية خارج التطبيق، فالإنترنت)، والأسلوب التعليمي دون «أستاذ»، ولا رقم مادة من الخيال
#   5ب2) tests/fn/run-ai811.mjs  : v8.11 — قرارات محكمة النقض (المجلس الأعلى سابقاً) في سياق الجواب وتحته، ولا رقم قرار من الخيال
#   5ب3) tests/fn/run-ai812.mjs  : v8.12 — المكتبة الخاصة: معارف فقهية داخلية دون عنوان ولا مؤلف، لا يصل منها شيء إلى التطبيق، ولا نقل حرفي
#   5ب4) tests/fn/run-ai821.mjs  : v8.21 — فحص «مجتمع القانونيين»: النص من القاعدة، والحكم وتطبيقه، والإعادة ثم المراجعة، وما تأخر من غيره، بلا محفظة
#   5ب5) tests/fn/bench-search.py: v8.23 — قياس دائم لبحث مكتبة القوانين بأسئلة البنك (المادة الصحيحة في العشر الأولى والأولى، وزمن البحث)
#   5ب6) tests/fn/bench-topics.py: v8.31 — أسئلة طلبة دون رقم مادة بالفصحى والدارجة والفرنسية: البحث بالمعنى (qt_law_hunt) فوق حدوده
#   5ب6) tests/fn/run-ai823.mjs  : v8.23 — المصادر السبعة بترتيب المؤلف، و«مجتمع القانونيين» مصدراً، والبحث الجديد، والتحية والسؤال القصير
#   5ب7) tests/fn/run-ai824.mjs  : v8.24 — المحادثة المتصلة: «اعطني الخلاصة» على ما سبق ومصادره دون بحث جديد، والمتابعة بالسؤال السابق،
#                                   والسؤال المستقل بلا سياق، والشكر و«نعم»، والتطبيق القديم، والمجتمع للتطبيق الذي يعرضه (cv)، وحدود السياق
#   5ب8) tests/fn/run-ai825.mjs  : v8.25 — الصورة الشخصية: لحساب Google وحده، والمدخل صورة حقيقية، والفحص الآلي (Cloudflare ثم Google، لا
#                                   OpenRouter ولا OCR)، والحفظ في حاوية Storage العامة وحذف السابقة، وصورة حساب Google، والحدود، و«sweep»
#   5ب) tests/fn/run-ads.mjs      : التحقق من مكافآت AdMob بتوقيعات ECDSA حقيقية (qt-ads)، ومكافآت المحفظة
#   6) tests/browser/e2e_v5.js    : الدخول بـ Google، والترتيب العالمي، وأدوات TAHIRO AI في متصفح حقيقي
#   6ب) tests/browser/e2e_v82.js  : فقاعة TAHIRO AI والدردشة والأصوات التسعة والأدوات السبع الجديدة بثلاث لغات
#   6ب2) tests/browser/e2e_v88.js : محفظة التوكن بدالة qt-ai نفسها: الهدية ومضاعفتها، والشارة، ومسار المحطات الخمس، والخصم، ونفاد الرصيد،
#                                   والإعلان بالتحقق الموقَّع أو المعلومة القانونية مكانه، والموجز والمفصّل، و«أضف إلى ملاحظاتي»
#   6ب3) tests/browser/e2e_v811.js: مكتبة قرارات محكمة النقض: الغرف والمواضيع والبحث (الرؤوس ثم النصوص الكاملة، وبالرقم)، والقرار بقاعدته ونصه
#                                   ومصدره، والحفظ، و«اسأل TAHIRO AI» وبطاقة القرارات تحت الجواب، واللغات الثلاث، و280px، ودون اتصال
#   6ج) tests/browser/e2e_layout.js: كل المقاسات (280px إلى الحاسوب، أفقياً، وبخط النظام المكبَّر)، والخطان المضمَّنان والأيقونات
#   7) tests/browser/e2e_native.js: نسخة أندرويد (www/) بـ capacitor.js الحقيقي وبيئة أصلية محاكاة
#   8) tests/browser/e2e_ads.js   : الإعلانات في نسخة أندرويد بمحاكٍ لـ AdMob: الموافقة، والشريط، والبيني، وساعة دون إعلانات، وشاشة الفتح، والفقاعة فوق الشريط
#   8ب) tests/browser/e2e_huawei.js: نسخة AppGallery (v8.7): Unity Ads مباشرة بمحاكٍ لإضافته الأصلية، والسياسة نفسها، ولا AdMob ولا Firebase
#   (ومعها tests/sql/behave_v5.sql: الترتيب العالمي وأسماء Google وحصص المساعد، وbehave_v6.sql: مكافآت الإعلانات،
#    وbehave_v7.sql: مكتبة القوانين — التحميل والبحث بالجذور والمطابقة الدقيقة والصلاحيات،
#    وbehave_v8.sql: أدوات المساعد الجديدة — المواد المجاورة، والنازلة التدريبية، وإبطال الذاكرة، والحذف،
#    وbehave_v81.sql: مولّد التمارين — عينة المواد العشوائية ومواد الآجال والمقادير والصلاحيات،
#    وbehave_v82.sql: TAHIRO AI دون رصيد يومي — نافذتا الدقيقة والساعة، والصمامات اليومية، والردّ، والحذف، والصلاحيات،
#    وbehave_v88.sql: محفظة التوكن — هدية الترحيب ومضاعفتها، ومسار المحطات الخمس، والتحقق الموقَّع، والحجز والتسوية، والصلاحيات،
#    وbehave_v89.sql: مضاعفة كل هدية دخول، وموعد التالية، والحجز دون هدية، والجمع، والصلاحيات،
#    وإبطال أجوبة الدردشة المحفوظة والخرائط الذهنية عند تحميل نسخة جديدة من مكتبة القوانين،
#    وbehave_v811.sql: مكتبة قرارات محكمة النقض — التحميل والتحديث والحذف، والبحث بوزن ندرة الجذور، والأرقام مع السنة، والصلاحيات،
#    وbehave_v812.sql: المكتبة الخاصة — التحميل والحذف، والبحث ومقطعان على الأكثر من المرجع الواحد، وإبطال الذاكرة، ولا يقرؤها العميل،
#    وbehave_v815.sql: هدية الدخول اليومية — عند تسجيل الدخول وحده، مرة في اليوم بتوقيت المغرب، ولا تعويض عن يوم بلا دخول، والصلاحيات،
#    وbehave_v816.sql: «ادعُ صديقاً» — الرمز، و500 لكلٍّ منهما، ومرة لكل حساب، ولا رمزه هو، ولا تبادل، وللحسابات الجديدة، والحد، والنقل والحذف،
#    وbehave_v819.sql: نموذج «اتصل بنا» — التحقق، وفخ الروبوتات، وحدود الإغراق، وبصمة العنوان دون العنوان، والحفظ سنة، والجدول مغلق,
#    وbehave_v821.sql: «مجتمع القانونيين» — الطبقة الأولى للإشراف، والأسماء، والاسم المستعار للقراءة، والقواعد، والفحص والمخالفات
#    والإيقاف، والتفاعل والهدايا والمتابعة والأصدقاء والحظر والبلاغات والاقتباس والمجموعات وتحدي QCM، ولوحة المؤلف، والحذف، والصلاحيات،
#    وbehave_v823.sql: البحث الجديد — المقطِّع والمشغّلات والملء والتواتر والرجوع إلى القديم، والبحث في المصادر الخمسة، والمجتمع مصدراً
#    (الصفحة العامة وحدها)، والمشاركة بمادة أو قرار مرفق والتحقق منه، والصلاحيات،
#    وbehave_v824.sql: الصور الشخصية، والتعليق بالرد والتفاعل والإهداء والحفظ والمشاركة والإرفاق والاقتباس، ومنشورات المجموعات في الصفحة العامة
#    (الخاصة تُقرأ ويُقفل تفاعلها لغير أعضائها)، والحذف بالردود، والمحو، والصلاحيات،
#    وbehave_v825.sql: الصورة المرفوعة (الحجز والتفعيل والإزالة والحذف، وحارس البذرة لصاحبها وحده، والحد اليومي، ولحساب Google)،
#    ونوع المنشور «عادي»، والحساب الرسمي ومحتواه الأول ولا إهداء إليه، والصلاحيات،
#    وbehave_v8311.sql: حزم المكتبة الخاصة الإضافية (لا تحذفها المكتبة الأصلية ولا تُحسب في نسختها، وتُستبدل وحدها، والصلاحيات)؛
#    وbehave_v8312.sql: الحزمة تحلّ محل النسخة القديمة من مراجعها نفسها في المكتبة الأصلية (ولا تحذف مرجعاً ليس لها، والصلاحيات)؛
#    وbehave_v831.sql: المعجم ومرادفاته، والبحث بالمعنى وجسر البنك، وعمودا البنك ls وo، وأجوبة التحدي بمواضعها القديمة، وخطط الاستعلام؛
#    وbehave_v830.sql: المشاركة دون كتابة (السؤال والمادة والاقتباس، والمشاركة بلا كلمة تُنشر مباشرة، وما فيه نص يُفحص)، ومتصدرو الترتيب
#    كل يوم (منشور واحد للحساب الرسمي في اليوم من اللوحة نفسها، وأوائل الأسبوع، والمقارنة بالسابق، والمخفيون، واللوحة الفارغة)، والصلاحيات)
# يُشغَّل بعد python3 build.py. المنافذ: Postgres 5439، التطبيق 8765، الموقع 8766.
# في GitHub Actions (bank.yml): Postgres خدمةً على localhost:5432 بـ PGPASSWORD، وQT_SKIP_BROWSER=1 يترك فحوص المتصفح.
# =========================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
PG=${QT_PG_BIN:-/usr/lib/postgresql/16/bin}; PGD=${QT_PGDATA:-/var/lib/postgresql/qtpg}; H=${QT_PG_HOST:-/var/lib/postgresql}
P="psql -h $H -p ${QT_PG_PORT:-5439} -U postgres -q -v ON_ERROR_STOP=1"
if ! $P -c 'select 1' >/dev/null 2>&1; then
  [ -d "$PGD" ] || su postgres -c "$PG/initdb -D $PGD -A trust -U postgres >/dev/null"
  su postgres -c "$PG/pg_ctl -D $PGD -o '-p ${QT_PG_PORT:-5439} -k $H' -l $PGD/log -w start" >/dev/null
fi
# قاعدة نظيفة بكل الهجرات بالترتيب، كما تطبقها أداة النشر
fresh(){ $P -f tests/sql/shim.sql >/dev/null 2>&1; for f in supabase/migrations/*.sql; do $P -d qt -f "$f" >/dev/null 2>&1 || { echo "✗ فشلت الهجرة $f"; exit 1; }; done; }
echo "== SQL =="
fresh
$P -d qt -t -f tests/sql/behave.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL"; exit 1; }
$P -d qt -t -f tests/sql/behave_v5.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v5"; exit 1; }
$P -d qt -t -f tests/sql/behave_v6.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v6"; exit 1; }
$P -d qt -t -f tests/sql/behave_v7.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v7"; exit 1; }
$P -d qt -t -f tests/sql/behave_v8.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8"; exit 1; }
$P -d qt -t -f tests/sql/behave_v81.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.1"; exit 1; }
$P -d qt -t -f tests/sql/behave_v82.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.2"; exit 1; }
$P -d qt -t -f tests/sql/behave_v88.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.8"; exit 1; }
$P -d qt -t -f tests/sql/behave_v89.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.9"; exit 1; }
$P -d qt -t -f tests/sql/behave_v811.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.11"; exit 1; }
$P -d qt -t -f tests/sql/behave_v812.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.12"; exit 1; }
$P -d qt -t -f tests/sql/behave_v815.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.15"; exit 1; }
$P -d qt -t -f tests/sql/behave_v816.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.16"; exit 1; }
$P -d qt -t -f tests/sql/behave_v819.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.19"; exit 1; }
$P -d qt -t -f tests/sql/behave_v821.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.21"; exit 1; }
$P -d qt -t -f tests/sql/behave_v823.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.23"; exit 1; }
$P -d qt -t -f tests/sql/behave_v824.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.24"; exit 1; }
$P -d qt -t -f tests/sql/behave_v825.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.25"; exit 1; }
$P -d qt -t -f tests/sql/behave_v830.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.30"; exit 1; }
$P -d qt -t -f tests/sql/behave_v831.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.31"; exit 1; }
$P -d qt -t -f tests/sql/behave_v8311.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.31.1"; exit 1; }
$P -d qt -t -f tests/sql/behave_v8312.sql 2>&1 | grep -E "PASSED|FAIL|ERROR" || { echo "✗ فشل اختبار SQL v8.31.2"; exit 1; }
echo "== المكتبة الخاصة: رفع الحزم الإضافية (tools/doctrine-upload.mjs، v8.31.1 وv8.31.2) =="
fresh
node tests/fn/run-doctrine.mjs 2>&1 | grep -E "^(✗|✓ المكتبة الخاصة)"
echo "== دالة النبض =="
PWD_ROOT=$(pwd)
T=$(mktemp -d); cp tests/fn/*.mjs "$T"/
sed 's#import { createClient } from "npm:@supabase/supabase-js@2";#import { createClient } from "./mock-sb.mjs";#' supabase/functions/qt-pulse/index.ts > "$T/fn.mts"
sed 's#import { createClient } from "npm:@supabase/supabase-js@2";#import { createClient } from "./mock-sb-ai.mjs";#' supabase/functions/qt-ai/index.ts > "$T/fn-ai.mts"
sed 's#import { createClient } from "npm:@supabase/supabase-js@2";#import { createClient } from "./mock-sb-ai.mjs";#' supabase/functions/qt-ads/index.ts > "$T/fn-ads.mts"
fresh
( cd "$T" && node run.mjs 2>&1 | grep -E "^(✗|✓ دالة)" )
echo "== TAHIRO AI =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py
python3 tests/fn/bench-search.py || exit 1
python3 tests/fn/bench-topics.py || exit 1
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.8: توليفة المزوّدين ومحفظة التوكن =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py
( cd "$T" && node run-ai88.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.9: الصوت بالتوليفة، واستشهاد الدردشة، وفحص المزوّدين، والهدية اليومية =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py
( cd "$T" && node run-ai89.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.10: ترتيب المصادر، والأسلوب التعليمي دون «أستاذ»، ولا رقم من الخيال =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai810.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.11: قرارات محكمة النقض (المجلس الأعلى سابقاً)، ولا قرار من الخيال =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py; python3 tests/fn/load-juris.py
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai811.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.12: المكتبة الخاصة (مراجع يقرؤها الخادم ولا تُعرض)، ولا نقل حرفي =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py; python3 tests/fn/load-juris.py; python3 tests/fn/load-doctrine.py
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai812.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.21: فحص «مجتمع القانونيين» (الطبقة الثانية للإشراف) =="
fresh
( cd "$T" && node run-ai821.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.23: المصادر السبعة بالترتيب، و«مجتمع القانونيين» مصدراً، والبحث الجديد =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py; python3 tests/fn/load-juris.py; python3 tests/fn/load-doctrine.py
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai823.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.31: الموضوع دون رقم المادة (المرادفات، والبحث بالمعنى، وجسر البنك، والتحضير بالعبارة القانونية) =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai831.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.24: المحادثة المتصلة (الخلاصة والمتابعة ومصادر الجواب السابق)، والمجتمع للتطبيق الذي يعرضه =="
fresh; python3 tests/fn/load-kb.py; python3 tests/fn/load-corpus.py; python3 tests/fn/load-juris.py; python3 tests/fn/load-doctrine.py
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai824.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== TAHIRO AI v8.25: الصورة الشخصية (الفحص الآلي والحفظ والحذف والحدود) =="
fresh
( cd "$T" && QT_REPO="$PWD_ROOT" node run-ai825.mjs 2>&1 | grep -E "^(✗|✓ TAHIRO AI)" )
echo "== مكافآت الإعلانات (qt-ads) =="
fresh
( cd "$T" && node run-ads.mjs 2>&1 | grep -E "^(✗|✓ مكافآت)" )
if [ "${QT_SKIP_BROWSER:-0}" = "1" ]; then echo "== المتصفح: متروك (QT_SKIP_BROWSER=1) =="; exit 0; fi
echo "== المتصفح =="
( cd dist/app && exec python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1 ) & A=$!
( cd dist/site && exec python3 -m http.server 8766 --bind 127.0.0.1 >/dev/null 2>&1 ) & B=$!
trap 'kill $A $B 2>/dev/null' EXIT
until curl -s -o /dev/null http://127.0.0.1:8765/ && curl -s -o /dev/null http://127.0.0.1:8766/; do :; done
node tests/browser/e2e_cloud.js | grep -E "^(✓|✗)|لا أخطاء|FAIL"
node tests/browser/e2e_site.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_challenge.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v817.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v818.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v819.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v821.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v822.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v823.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v824.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v825.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v830.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v831.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v816.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v5.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v82.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v88.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_v811.js | grep -E "^(✗)|لا أخطاء|FAIL"
node tests/browser/e2e_layout.js | grep -E "^(✗)|لا أخطاء|FAIL"
# نسخة أندرويد: تحتاج www/ من node tools/cap-web.mjs (بعد npm install)، وإلا تُترك
if [ -f www/native.js ]; then
  ( cd www && exec python3 -m http.server 8771 --bind 127.0.0.1 >/dev/null 2>&1 ) & N=$!
  trap 'kill $A $B $N 2>/dev/null' EXIT
  until curl -s -o /dev/null http://127.0.0.1:8771/; do :; done
  node tests/browser/e2e_native.js | grep -E "^(✗)|لا أخطاء|FAIL"
  node tests/browser/e2e_ads.js | grep -E "^(✗)|لا أخطاء|FAIL"
  # نسخة AppGallery من البناء نفسه، في مجلد مؤقت (Capacitor يقرأ www/ وحده، فلا تمسّه)
  WH=$(mktemp -d); QT_STORE=huawei QT_WWW="$WH/www" node tools/cap-web.mjs >/dev/null
  ( cd "$WH/www" && exec python3 -m http.server 8772 --bind 127.0.0.1 >/dev/null 2>&1 ) & M=$!
  trap 'kill $A $B $N $M 2>/dev/null; rm -rf "$WH"' EXIT
  until curl -s -o /dev/null http://127.0.0.1:8772/; do :; done
  node tests/browser/e2e_huawei.js | grep -E "^(✗)|لا أخطاء|FAIL"
else echo "· e2e_native وe2e_ads وe2e_huawei متروكة: شغّل npm install && node tools/cap-web.mjs أولاً"; fi
