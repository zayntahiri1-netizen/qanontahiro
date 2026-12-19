#!/usr/bin/env bash
# =========================================================================
# قانون تاهيرو — دفع المشروع إلى GitHub؛ وكل دفع إلى main يبني فيه Actions تطبيقي أندرويد وiPhone ويشغّل الاختبارات.
#
#   GH_USER=zayntahiri1-netizen GH_REPO=qanontahiro GH_TOKEN=ghp_… ./scripts/push-to-github.sh ["رسالة الالتزام"]
#
# • الرمز يلزمه صلاحيتا repo وworkflow (الثانية لأن الحزمة فيها ملفات .github/workflows).
# • الرمز لا يُحفظ في أي ملف: يُمرَّر لـ git في الأمر نفسه فقط.
# • إن كان في المستودع البعيد تاريخ سابق يُبنى الالتزام الجديد فوقه، فلا يُرفض الدفع ولا يُمحى شيء من التاريخ،
#   ولو فُكّت الحزمة في مجلد جديد بلا ‎.git.
# • يرفض الدفع إن وجد بين الملفات سراً (مفتاح خادم، رمز إدارة، ملف توقيع…)، أو ملفاً من المكتبة الخاصة (private/).
# =========================================================================
set -euo pipefail
cd "$(dirname "$0")/.."
GH_USER=${GH_USER:-zayntahiri1-netizen}
GH_REPO=${GH_REPO:-qanontahiro}
BRANCH=${GH_BRANCH:-main}
URL=${GH_URL:-https://github.com/$GH_USER/$GH_REPO.git}
MSG=${1:-"قانون تاهيرو v8.12.2: أربعة كتب أخرى في القانون الإداري والجبائي في المكتبة الخاصة لـ TAHIRO AI (لا تُعرض ولا تُنشر) — v8.12.1: المكتبة الخاصة لـ TAHIRO AI أوسع — نماذج أسئلة وأجوبة ومواضيع امتحانات وتصحيحاتها وصور صفحات (لا تُعرض ولا تُنشر)، وصور الهاتف تُقرأ أحسن، وما لا يُقرأ لا يدخل — v8.12: المكتبة الخاصة لـ TAHIRO AI — مراجع فقهية يقرؤها الخادم وحده (لا تُعرض ولا تُنشر)، ولا نقل حرفي منها — v8.11: مكتبة قرارات محكمة النقض (والمجلس الأعلى قبلها) — 1592 قراراً بالغرف والمواضيع في التطبيق دون اتصال، يستشهد بها TAHIRO AI برقمها وتاريخها ولا قرار من الخيال، وأسماء الأشخاص محجوبة — v8.10.1: إصلاح فحص TAHIRO AI في أداة النشر (كان يطبع «✗ TAHIRO AI» بعد جواب سليم)، وآخر سطر في النشر يقول أين توقف إن توقف — v8.10: TAHIRO AI كما يُشرح للطالب (يفهم الدارجة والاختصار، ويشرح خطوة خطوة بمثال، ويختم بسؤال يتحقق به من الفهم، دون أن يصف نفسه بأستاذ)، وترتيب مصادره: نصوص التطبيق ومكتبته أولاً، ثم معرفته، ثم المصادر الرسمية خارج التطبيق (قسم مستقل بشارة «رسمي»)، ثم الإنترنت آخراً؛ ولا رقم من الخيال (كل رقم مادة أو قانون يُتحقق منه في المكتبة، وإلا أعيد الجواب مرة دونه ثم عُلِّم) — v8.9: المكافأة بالإعلان وحده (لا معلومة قانونية مكانه) وفي أندرويد وحده، وهدية 1000 توكن كل 24 ساعة تُضاعَف كل واحدة بإعلان، وموعد الهدية التالية في المحفظة ونافذة نفاد الرصيد، والقراءة بالصوت بالتوليفة نفسها (Groq ثم Mistral ثم Cloudflare، وGemini أخيراً)، والفروع كتباً بأسمائها، وأيقونات المؤلف المرسومة في الردهة ولوح TAHIRO AI، والدردشة تعرض نص المادة التي يذكرها الجواب، وإصلاح بناء gms (مستودع Pangle مقصور على حزمه، وإعادة البناء دونه تلقائياً إن سقط) وبث Ably (عميل معرَّف)، وشرح أخطاء Mistral 402 وAbly في أداة النشر، والقانون 041.25 بنص ج.ر 7526 في المكتبة (المحرر الرسمي وحده: المادة 4 من 39.08 من صيغتها المحينة في 16 يوليو 2026، والمادة 12 من 18.00، والفصل 618-3 ونسخ 618-17 من ق.ل.ع، والمادة 4 من 51.00؛ 11402 مادة) — v8.8: TAHIRO AI بتوليفة مزوّدين مجانية (Groq ثم Mistral ثم OpenRouter ثم Cloudflare Workers AI، وGemini أخيراً؛ والقراءة بأصوات Gemini التسعة ثم Groq)، واقتصاد في الرموز (نماذج خفيفة للبسيط وقوية للمعقد والمفصّل، ولا تشكيل إلا بطلب، وتعليمات موجزة، ووضعان موجز ومفصّل، وحدّ صريح لطول النص، وآخر أربع رسائل من الدردشة، وطلب واحد في كل مرة، وذاكرة للمكرر)، ومحفظة توكن لكل مستخدم (هدية ترحيب 1000 تُضاعف مرة بإعلان، و«عروض التوكن»: خمس محطات يومية 100 ثم 250 ثم 450 ثم 700 ثم 1000 بالتحقق الموقَّع من AdMob، ومعلومة قانونية مكان الإعلان حيث لا إعلان، ونافذة «نفد رصيدك»)، و«أضف إلى ملاحظاتي» تحت كل جواب مع شاشة «ملاحظاتي»، والبنود والخصوصية وحذف البيانات بأربع لغات (نسخة 12 دجنبر 2026) — v8.7: الإعلانات — وساطة AdMob بالمزايدة مع Unity Ads وPangle في نكهة gms (Google Play)، ونكهة huawei مستقلة لـ AppGallery بـ Unity Ads مباشرة دون مكتبات Google، وبناء النكهتين في GitHub Actions بفحص آلي وملفات مستقلة (AAB لـ Google Play وAPK للاختبار وAPK لـ AppGallery)، وapp-ads.txt كامل (166 سجلاً) — v8.6: عشرة نصوص جديدة فصارت المكتبة 60 قانوناً و11398 مادة (المحاماة 66.23 الناسخ لـ28.08، والتوثيق 32.09، والملكية الصناعية 17.97 بتعديلي 31.05 و23.13، والتدبير المفوض 54.05، والإيجار المفضي إلى تملك العقار 51.00، وتعليل القرارات الإدارية 03.01، وكفالة الأطفال المهملين 15.01، وحوادث الشغل 18.12، وتبسيط المساطر 55.19، والمرسوم 2.19.973 للجماعات السلالية)، ومسار كل مادة فرعها الصحيح — v8.5: تسعة نصوص جديدة فصارت المكتبة 50 قانوناً و10452 مادة (مدونة التأمينات بتعديل 43.24، والعمالات والأقاليم 112.14، والجماعات 113.14، وميثاق اللاتمركز الإداري 2.17.618، وميثاق المرافق العمومية 54.19، والخبراء القضائيون 01.24، والدفع بعدم الدستورية 35.24 ونفاذه في يوليوز 2028، ومحاربة العنف ضد النساء 103.13، والوكالات الجهوية للتعمير والإسكان 64.23)، و44 مادة من القانون 87.21 في مؤسسات الائتمان، وتصحيح نص العدول 051.26 — v8.4: أحد عشر نصاً جديداً (41 قانوناً و9258 مادة) — v8.3: TAHIRO AI يبحث في الإنترنت في المجاني أيضاً (Tavily أو بحث Google المجاني)، وخط عربي مضمَّن، وأيقونة جديدة لكل المنصات، وكل المقاسات من 280 نقطة إلى الحاسوب، وخمسة نصوص عقارية في المكتبة، وخروج ما تجاوزته تعديلات 2026 منها (041.25 و87.21 و58.25…) فصارت 30 قانوناً، وإصلاح أسئلة المحرر الرسمي — v8.2.2: صمود TAHIRO AI أمام ضغط Google في المجاني (أربعة نماذج، وانتقال فوري عند الضغط أو المهلة، ومهلة للطلب كله) — v8.2.1: TAHIRO AI يعمل بمفتاح Google المجاني (سلاسل نماذج حسب الحصص، ودون بحث في المجاني، وصوت الجهاز احتياطاً، وحذف المعرّفات الشخصية) — v8.2: TAHIRO AI في فقاعة عائمة (المكتبة أولاً ثم البحث في آخر المستجدات، والسؤال بالصوت، والقراءة بتسعة أصوات) دون رصيد يومي، وسبع أدوات جديدة: رادار المستجدات، واستمع، والخريطة الذهنية، ودفتر الأخطاء الذكي، وتحدي الدقيقة، وموعد امتحاني، وملاحظاتي"}

command -v git >/dev/null || { echo "✗ يلزم git:  pkg install git"; exit 1; }
if [ -z "${GH_TOKEN:-}" ] && [[ "$URL" == https://* ]]; then
  read -rsp "رمز GitHub (صلاحيتا repo وworkflow): " GH_TOKEN < /dev/tty; echo
fi
AUTH=()
if [ -n "${GH_TOKEN:-}" ]; then
  B64=$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\n')
  AUTH=(-c "http.https://github.com/.extraheader=AUTHORIZATION: basic $B64")
fi
g(){ if [ ${#AUTH[@]} -gt 0 ]; then git "${AUTH[@]}" "$@"; else git "$@"; fi; }

if [ ! -d .git ]; then git init -q; git symbolic-ref HEAD "refs/heads/$BRANCH"; fi
git config user.name  >/dev/null 2>&1 || git config user.name  "$GH_USER"
git config user.email >/dev/null 2>&1 || git config user.email "$GH_USER@users.noreply.github.com"
git config core.quotepath false
if git remote get-url origin >/dev/null 2>&1; then git remote set-url origin "$URL"; else git remote add origin "$URL"; fi

echo "== الوصول إلى $GH_USER/$GH_REPO =="
if ! REMOTE=$(g ls-remote --heads origin 2>&1); then
  echo "$REMOTE" | sed 's/basic [A-Za-z0-9+/=]*/basic ***/g' | tail -3
  echo "✗ تعذّر الوصول إلى المستودع: تحقّق من الرمز (صلاحية repo) ومن اسمي المستخدم والمستودع."; exit 1
fi
if echo "$REMOTE" | grep -q "refs/heads/$BRANCH\$"; then
  g fetch -q origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH"
  if ! git rev-parse -q --verify HEAD >/dev/null || ! git merge-base --is-ancestor "origin/$BRANCH" HEAD; then
    git reset -q --soft "origin/$BRANCH"        # تبقى الملفات كما هي؛ والالتزام القادم يحمل الفرق عن آخر نسخة على GitHub
    echo "· الالتزام يُبنى فوق آخر نسخة على GitHub ($(git rev-parse --short "origin/$BRANCH"))"
  fi
else
  echo "· المستودع فارغ: أول التزام"
fi

git add -A
# المكتبة الخاصة لـ TAHIRO AI (private/) لا تُنشر أبداً: إن وُضعت في المستودع خطأً (أو حُذف سطرها من ‎.gitignore) يتوقف الدفع
PRIV=$(git diff --cached --name-only | grep -E '^private/' || true)
if [ -n "$PRIV" ]; then
  echo "✗ أوقفتُ الدفع: ملفات المكتبة الخاصة (private/) لا تُنشر في المستودع العام:"; echo "$PRIV" | head -5
  git reset -q; exit 1
fi
# حارس أخير: لا سر في ما سيُدفع (المفاتيح العامة للعميل مسموحة؛ هذه أنماط أسرار الخادم وملفات التوقيع)
BAD=$(git diff --cached --name-only --diff-filter=AM | grep -E '\.(jks|keystore|p12|pem|p8|cer|mobileprovision|certSigningRequest)$|(^|/)\.env' || true)
LEAK=$(git grep --cached -l -E 'sb_secret_[A-Za-z0-9]|sbp_[0-9a-f]{20,}|bjCE2A\.7YUitA:|-----BEGIN [A-Z ]*PRIVATE KEY|"type" *: *"service_account"|sk-ant-(api|admin)[0-9]{2}-[A-Za-z0-9_-]{20,}|AQ\.[A-Za-z0-9_-]{30,}|tvly-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|sk-or-v1-[0-9a-f]{20,}' -- . ':!scripts/push-to-github.sh' ':!build.py' ':!tools/cap-web.mjs' ':!scripts/ios-signing.sh' || true)
if [ -n "$BAD$LEAK" ]; then
  echo "✗ أوقفتُ الدفع: ملفات تبدو أسراراً:"; echo "$BAD"; echo "$LEAK"; git reset -q; exit 1
fi

if git diff --cached --quiet; then
  echo "· لا تغييرات جديدة للالتزام"
else
  git commit -q -m "$MSG"
  echo "✓ التُزم: $(git log -1 --format='%h  %s')"
fi

echo "== الدفع =="
if ! OUT=$(g push origin "HEAD:refs/heads/$BRANCH" 2>&1); then
  echo "$OUT" | sed 's/basic [A-Za-z0-9+/=]*/basic ***/g' | tail -6
  if echo "$OUT" | grep -qi "workflow"; then
    echo "✗ الرمز بلا صلاحية workflow: أنشئ رمزاً كلاسيكياً بصلاحيتي repo وworkflow من github.com/settings/tokens ثم أعد الأمر."
  else
    echo "✗ فشل الدفع."
  fi
  exit 1
fi
echo "$OUT" | sed 's/basic [A-Za-z0-9+/=]*/basic ***/g' | grep -E '\->|Everything' || true
git update-ref "refs/remotes/origin/$BRANCH" HEAD
echo "✓ دُفع إلى https://github.com/$GH_USER/$GH_REPO — البناء: https://github.com/$GH_USER/$GH_REPO/actions"
