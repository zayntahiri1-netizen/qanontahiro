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
MSG=${1:-"قانون تاهيرو v8.31: TAHIRO AI يجد الموضوع دون رقم المادة (معجم مرادفات للدارجة والفرنسية، والبحث بالمعنى، وجسر البنك، والسؤال بعبارة قانونية، ولا وقوف عند «لم أجد»: من 37% إلى 87% في قياس 86 سؤالاً)، والبحث بالمعنى في «النصوص القانونية» دون اتصال، واختيار القانون في الفرع، و«مادة اليوم» و«مدرّب الآجال» (2589 أجلاً من 88 قانوناً) و«المصطلحات القانونية» (338 مصطلحاً بالعربية والفرنسية)، والأكثر وروداً في المكتبة، وموضع الجواب الصحيح موزَّع في البنك كله (7736 بنداً، والنسخ القديمة تُترجم أجوبتها)، والفصل 505 من ق.ل.ع «للبائع»، و14 بنداً جديداً (10023) — v8.30: 699 بنداً جديداً (10009 بنود) في 18 دفعة: المسطرة الجنائية بصيغة 03.23، والقضاء العسكري 108.13، والمؤسسات السجنية 10.23، والمحاماة 66.23 والمفوضون القضائيون 46.21 والعدول 051.26 والتوثيق 32.09، وق.ل.ع (الإثبات والبيع والكراء)، وحوادث الشغل 18.12، والماء 36.15، وحماية المستهلك 31.08؛ وحوافز النشر في «مجتمع القانونيين»: زر «المجتمع» في صفحة السؤال، واقتراح المشاركة بعد الجواب أحياناً لا في كل سؤال، والمشاركة دون كتابة تُنشر فوراً، ومنشور «فريق قانون تاهيرو» كل يوم بالخمسة الأوائل في الترتيب وأوائل الأسبوع؛ وتصحيح نصوص في المسطرة الجنائية والمفوضين القضائيين وق.ل.ع (106-10 إلى 106-14) — v8.29: 63 بنداً جديداً (9310 بنداً) من قانون نزع الملكية 7.81 بعد مقابلته بصيغته المحينة في 23 فبراير 2026 (64 فصلاً من 70 في البنك بعد 16)، وتصحيح كلمات فصلها الاستخراج فيه وفي ستة نصوص أخرى (الجهات والعمالات والأقاليم والجماعات والمجلس الأعلى للسلطة القضائية والصفقات العمومية والحقوق العينية)، وموضع الجواب الصحيح موزع على أ ب ج د في الدفعات الجديدة — v8.28: 218 بنداً جديداً (9247 بنداً) في ثماني دفعات: الوديعة والحراسة والعارية والقرض والوكالة في ق.ل.ع، وحماية المستهلك 31.08، والمجلس الأعلى للسلطة القضائية 100.13، والمحكمة الدستورية 066.13، والنظام الأساسي العام للوظيفة العمومية، والجهات 111.14 — v8.27: 564 بنداً جديداً بتحقق حرفي مشدد (9029 بنداً) في 22 دفعة من 23 نصاً، أكثرها لم يغطه البنك من قبل (المجموعات ذات النفع الاقتصادي 13.97، والمفوضون القضائيون 46.21، والملكية المشتركة 18.00، والتحكيم والوساطة 95.17، وحماية المعطيات 09.08، والمنافسة 104.12، واتفاقيتا لاهاي 1980 و1996، والمهن القانونية، والمالية العامة)، ومراجعة بشرية بالأمر author.py --review، وقراءة مراجع «مكرر أربع مرات» — v8.26: 1057 بنداً جديداً من نصوص المكتبة (8465 بنداً)، وستة فروع جديدة (القانون الدولي الخاص، والمهن القانونية والقضائية، والمالية العامة، والتأمين، والملكية الفكرية، والتعمير) بأغلفتها، و«لغز» نوعاً رابعاً بتلميحه وفي الإحصاءات ومصفاة الامتحان المخصص، وأداة تأليف تتحقق من كل اقتباس حرفياً، وكشف تكرار لمئة ألف بند — v8.25.2: «سؤال اليوم» و«موعد امتحاني» قرصان أول أدوات الردهة (نقطة حتى يُجاب، والأيام الباقية في القرص وحوله هدف اليوم)، و«مجتمع القانونيين» بالأزرق مكان قوس قزح (أزرار زرقاء، وأيقونته وأيقونات المجموعات زرقاء فاتحة جداً، واسمه أزرق فاتح) — v8.25.1: أدوات الردهة أقراص دائرية تحت كل منها اسمها، كلها ظاهرة دون تمرير في صفوف متوازنة (5 و5 في الهاتف حيث تتسع الأسماء، وإلا 4 و3 و3) — v8.25: نصف علوي جديد للردهة بتصميم واحد للتطبيق (حلقة التمكّن والبلاطات الأربع وشريط المستوى وسؤال اليوم)؛ ولا ختم في صور الحسابات: أيقونة مختارة أو تلقائية، أو صورة شخصية لحساب Google تُفحص آلياً قبل ظهورها (من الجهاز أو من حساب Google)؛ ودخول Google الأول باختيار الاسم الظاهر (طالب ####، أو اسمه في Google، أو اسم بريده، أو غيره) والأيقونة أو الصورة؛ ونوع المنشور «عادي» مع المقال والنقاش وسؤال QCM والمستجد؛ والحساب الرسمي «فريق قانون تاهيرو» بست مجموعات واثني عشر منشوراً من مكتبة التطبيق"}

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
