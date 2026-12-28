#!/usr/bin/env node
// =========================================================================
// قانون تاهيرو — نشر الخادم السحابي من الهاتف (Termux) أو أي حاسوب، بلا Supabase CLI.
// يعمل بـ Node 18+ وحده عبر واجهة Supabase الإدارية:
//   1) القاعدة: الهجرات بالترتيب، ولا يُعاد تطبيق ما سُجّل منها (supabase_migrations.schema_migrations، كما يفعل Supabase CLI)
//   2) المصادقة: الدخول المجهول، والربط اليدوي للهويات، ومزوّد Google، وعناوين العودة للويب ولتطبيق أندرويد
//   3) أسرار الخادم: ABLY_ROOT_KEY و QT_ADMIN_SECRET و GEMINI_API_KEY وصمامات TAHIRO AI اليومية (لا تُكتب في أي ملف يصل إلى العميل)
//      ويُفحص مفتاح Gemini قبل حفظه بطلب صغير جداً: مفتاح مرفوض يوقف النشر، ورصيد مدفوع فارغ يُنبَّه إليه
//   4) الدوال: qt-pulse (النبض) و qt-ai (TAHIRO AI) و qt-ads (التحقق من مكافآت AdMob من جهة الخادم)
//   5) قاعدة معرفة TAHIRO AI: بنك الأسئلة المبني (dist/app/questions.json) يُحمَّل إلى qt_kb
//   5ب) مكتبة القوانين: نصوص المواد (data/corpus/) تُحمَّل إلى qt_laws وqt_law_articles، ولا يُعاد التحميل إن لم تتغير
//   5ج) مكتبة قرارات محكمة النقض (v8.11): data/juris/ تُحمَّل إلى qt_juris، ولا يُعاد التحميل إن لم تتغير
//   5د) المكتبة الخاصة لـ TAHIRO AI (v8.12): private/doctrine/ على هذا الجهاز وحده (لا في المستودع ولا في التطبيق) تُحمَّل إلى qt_doc؛
//       وإن لم تكن على الجهاز بقيت على الخادم كما هي
//   5هـ) البحث الجديد (v8.23): كلمات كل مصدر (القوانين، والبنك، والقرارات، ومنشورات المجتمع) تُقطَّع على الخادم على دفعات
//       (qt_tok_fill) حتى لا يبقى شيء. مرة واحدة: بعدها يقطّع كل تحميل ما يحمّله وحده (والمكتبة الخاصة على فهرسها القديم)
//   6) فحوص حية: اللوحة، والدوال، وAbly، وحضور PubNub، وجلسة مجهولة تحاور TAHIRO AI سؤالاً من المكتبة وتسمع جملة بالصوت
//      (والفحص الشامل لكل الوظائف بعد النشر: node tools/ai-selftest.mjs)
//
//   node tools/deploy-cloud.mjs
// المتغيرات (اختيارية، وإلا سُئلت عنها بإدخال مخفي؛ و«Enter» فارغاً يُبقي القيمة المحفوظة على الخادم):
//   SUPABASE_ACCESS_TOKEN  ABLY_ROOT_KEY  GEMINI_API_KEY  GOOGLE_CLIENT_ID  GOOGLE_CLIENT_SECRET  QT_ADMIN_SECRET
//   TAVILY_API_KEY (اختياري، v8.3: البحث في الإنترنت في الخدمة المجانية؛ مفتاح مجاني من app.tavily.com يبدأ بـ tvly-)
//   صمامات TAHIRO AI اليومية لكل التطبيق (لا رصيد للمستخدم منذ v8.2؛ 0 = دون سقف). تُضبط أول مرة بقيمها الافتراضية،
//   ثم تبقى كما هي على الخادم (أو كما عدّلتها في اللوحة) إلا إن مرّرتها هنا:
//     QT_AI_DAILY_BUDGET (600 جواب في اليوم)  QT_AI_WEB_DAILY (150 بحثاً في الإنترنت)  QT_AI_TTS_DAILY (1500 مقطع صوتي)
//   نافذتا الإغراق لكل مستخدم (اختيارية): QT_AI_PER_MIN (6) QT_AI_PER_HOUR (90) QT_AI_TTS_PER_MIN (40) QT_AI_TTS_PER_HOUR (600)
//   النماذج (اختيارية، لتغييرها دون تعديل الشيفرة): QT_AI_FAST (gemini-3.5-flash-lite) QT_AI_SMART (gemini-3.8-flash)
//     QT_AI_TTS (gemini-3.8-flash-lite-tts) QT_AI_TTS_FMT (mp3 أو wav) QT_AI_IX_REV (2026-05-20)
//     واحتياط السلاسل: QT_AI_SMART2 (gemini-3.6-flash) QT_AI_LITE2 (gemini-3.1-flash-lite) QT_AI_TTS2 (gemini-3.8-flash-tts)
//   مستوى خدمة Google: ai.tier في config/cloud.json (free أو paid)، أو المتغير QT_AI_TIER — يُضبط في كل نشر
// v8.8 — توليفة المزوّدين ومحفظة التوكن:
//   مفاتيح GROQ_API_KEY وMISTRAL_API_KEY وOPENROUTER_API_KEY وCLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_AI_TOKEN تُضبط في أسرار Supabase
//   من لوحتها (Edge Functions ← Secrets): هذه الأداة لا تطلبها ولا تقرأ قيمها ولا تطبعها، بل تعرض أيها موجود بالاسم، ثم تفحص
//   كل مزوّد حياً بطلب قصير بعد النشر. والسلسلة: Groq ثم Mistral ثم OpenRouter ثم Cloudflare، وGemini أخيراً دائماً.
//   اختيارية تُمرَّر هنا إن شئت: QT_AI_ORDER (ترتيب الأربعة الأولى، مثل mistral,groq,cloudflare,openrouter) وQT_AI_TTS_ORDER
//   (ترتيب الصوت، مثل mistral,groq,cloudflare؛ وGemini أخيراً دائماً) وQT_TOK (off يوقف المحفظة، on يعيدها) ونماذج المسارات
//   QT_AI_<مزوّد>_<LIGHT|STRONG|VISION|STT>، ونموذجا الصوت QT_AI_MISTRAL_TTS وQT_AI_CF_TTS
// v8.9 — القراءة بالصوت بالتوليفة نفسها (Groq ثم Mistral ثم Cloudflare ثم Gemini)، وشرح عملي لأخطاء Ably (40161) وMistral (402)،
//   وفحص مفتاح Ably العام بصلاحياته الفعلية (استماع لا نشر)، وفحص الدردشة بجواب جديد لا من الذاكرة
// =========================================================================
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const TIER0 = String(process.env.QT_AI_TIER || (CFG.ai && CFG.ai.tier) || 'free').trim().toLowerCase();   // لنصوص الإرشاد قبل التحقق أسفله
const REF = (CFG.supabase.url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/) || [])[1];
// QT_API و QT_SUPABASE_URL للاختبار المحلي فقط؛ القيم الافتراضية هي خوادم Supabase الحقيقية
const URL0 = (process.env.QT_SUPABASE_URL || CFG.supabase.url).replace(/\/+$/, '');
const API = (process.env.QT_API || 'https://api.supabase.com') + '/v1/projects/' + REF;
const SECRET_FILE = path.join(os.homedir(), '.qanoun-tahiro-admin');
const LEAKED_ROOT = 'bjCE2A.7YUitA';          // اسم المفتاح الذي أُرسل نصاً في المحادثة (الاسم وحده، لا السر)
const GEMINI_API = (process.env.QT_GEMINI_BASE || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
const AI_FAST = process.env.QT_AI_FAST || 'gemini-3.5-flash-lite', AI_SMART = process.env.QT_AI_SMART || 'gemini-3.8-flash';
const WEB_FREE = String(process.env.QT_AI_WEB_MODEL || 'gemini-2.5-flash-lite').trim();   // باحث الخدمة المجانية (v8.3)

const say = (...a) => console.log(...a);
const step = (n, t) => say(`\n[${n}] ${t}`);
const fail = m => { console.error('\n✗ ' + m); if (RL) RL.close(); process.exit(1); };
if (!REF) fail('تعذّر استخراج معرّف مشروع Supabase من config/cloud.json');
if (typeof fetch !== 'function' || typeof FormData !== 'function') fail('يلزم Node 18 أو أحدث (pkg install nodejs)');

// واجهة قراءة واحدة طوال التشغيل: الإدخال المخفي في الطرفية، ونهاية الإدخال تُعاد نصاً فارغاً فتظهر رسالة واضحة لا خروج صامت
let RL = null;
function ask(q, hidden = false) {
  return new Promise(res => {
    if (!RL) {
      RL = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
      RL.on('close', () => { RL.closed = true; });
    }
    if (RL.closed) return res('');
    const tty = !!process.stdin.isTTY;
    RL._writeToOutput = hidden && tty ? s => { RL.output.write(s.includes(q) ? q : s.replace(/[^\r\n]/g, '•')); } : s => RL.output.write(s);
    const onClose = () => res('');
    RL.once('close', onClose);
    RL.question(q, a => { RL.removeListener('close', onClose); if (hidden && tty) process.stdout.write('\n'); res(a.trim()); });
  });
}
async function call(method, url, { token, json, form, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  let body;
  if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  const r = await fetch(url, { method, headers: h, body });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: r.ok, status: r.status, data, text };
}
const wait = ms => new Promise(r => setTimeout(r, ms));
// الفحوص الحية لا تُسقط النشر إن انقطعت الشبكة: تُبلغ فقط
const probe = (...a) => call(...a).catch(e => ({ ok: false, status: 0, data: (e && e.cause && e.cause.code) || (e && e.message) || 'network' }));
const short = v => (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 300);
// رموز أخطاء Ably الشائعة بشرح عملي (v8.9)
const ablyHint = s => /40161/.test(s) ? 'القناة تشترط «عميلاً معرَّفاً» (قاعدة Identified في Ably). دالة النبض من v8.9 ترسل معرّفاً، فإن بقي الخطأ فالدالة القديمة ما زالت منشورة: أعد النشر.'
    + ' أو أطفئ القاعدة: لوحة Ably ← تطبيقك ← Settings ← Rules ← القاعدة qt ← Edit ← ألغِ Identified ← Save'
  : /40160|40300/.test(s) ? 'المفتاح لا يملك صلاحية هذه العملية على qt:pulse (لوحة Ably ← API Keys ← صلاحيات المفتاح)'
  : /4010[0-9]|4014[0-9]/.test(s) ? 'المفتاح مرفوض أو مُلغى: انسخ المفتاح الحالي من لوحة Ably ← تطبيقك ← API Keys'
  : /42910|42922/.test(s) ? 'تجاوز حدّ الطلبات في Ably لحظتها (عابر)' : '';
// تفسير فشل مزوّد في الفحص الحي، بخطوة عملية (v8.9: تفعيل خطة Mistral المجانية)
const provHint = (p, why) => {
  const w = String(why || '');
  if (p === 'mistral' && /\b402\b|subscription/i.test(w))
    return 'Mistral يطلب تفعيل الخطة المجانية «Experiment» مرة واحدة: console.mistral.ai ← Admin Console ← Subscription ← تبويب Mistral AI Studio'
      + ' ← Compare plans ← «Experiment for free» ← وافق على الشروط ← Subscribe (يلزمه رقم هاتف مؤكَّد، ولا بطاقة). ثم أعد النشر أو الفحص';
  if (/^credits:|\b402\b/i.test(w)) return 'رصيد أو اشتراك مطلوب لدى هذا المزوّد: والسلسلة تتخطاه إلى التالي حتى يُفعَّل';
  if (/^key:|\b40[13]\b|unauthori[sz]ed|invalid api/i.test(w)) return 'المفتاح مرفوض: أنشئ مفتاحاً جديداً من لوحة المزوّد وضعه في أسرار Supabase بالاسم نفسه';
  if (/\b429\b|^busy:|quota|rate/i.test(w)) return 'حصة مجانية مستنفدة أو ضغط عابر: تتجدد وحدها، والسلسلة تنتقل إلى التالي';
  if (/\b404\b|^model:/i.test(w)) return `نموذج غير متاح لهذا المفتاح: عيّن ${p === 'gemini' ? 'QT_AI_FAST' : 'QT_AI_' + String(p).toUpperCase() + '_LIGHT'} بنموذج متاح`;
  return '';
};

const sqlq = (token, query) => call('POST', API + '/database/query', { token, json: { query } });
const NATIVE_CB = 'com.qanontahiro.app://auth-callback';

(async () => {
  say('قانون تاهيرو — نشر الخادم السحابي');
  say('المشروع: ' + REF);

  // ---------- المفاتيح ----------
  let token = process.env.SUPABASE_ACCESS_TOKEN || '';
  if (!token) {
    say('\nرمز الوصول الشخصي لـ Supabase: أنشئه من https://supabase.com/dashboard/account/tokens (يبدأ بـ sbp_)');
    token = await ask('SUPABASE_ACCESS_TOKEN: ', true);
  }
  if (!/^sbp_[A-Za-z0-9_]+$/.test(token)) fail('رمز الوصول يجب أن يبدأ بـ sbp_');

  step(0, 'التحقق من الوصول إلى المشروع');
  const pj = await call('GET', API, { token });
  if (!pj.ok) fail(`تعذّر الوصول إلى المشروع (${pj.status}): ${short(pj.data)}`);
  say(`  ✓ ${pj.data.name || REF} · ${pj.data.region || ''} · ${pj.data.status || ''}`);
  const sl = await call('GET', API + '/secrets', { token });
  const have = new Set(sl.ok && Array.isArray(sl.data) ? sl.data.map(x => x.name) : []);

  let ably = process.env.ABLY_ROOT_KEY || '';
  if (!ably) {
    say('\nمفتاح Ably الجذر (Root) بعد تدويره: لوحة Ably ← التطبيق ← API Keys ← Root ← Revoke، ثم انسخ المفتاح الجديد.'
      + (have.has('ABLY_ROOT_KEY') ? '\n(اضغط Enter وحده لإبقاء المفتاح المحفوظ على الخادم)' : ''));
    ably = await ask('ABLY_ROOT_KEY: ', true);
  }
  if (ably) {
    if (!/^[\w-]+\.[\w-]+:[\w+/=-]+$/.test(ably)) fail('صيغة مفتاح Ably غير صحيحة (appId.keyId:secret)');
    if (ably === CFG.ably.key) fail('هذا مفتاح الاستماع العام؛ المطلوب هنا مفتاح Root السري.');
    if (ably.startsWith(LEAKED_ROOT + ':')) {
      say('\n⚠ هذا هو المفتاح الجذر نفسه الذي أُرسل نصاً في المحادثة. الأسلم تدويره أولاً من لوحة Ably.');
      const go = await ask('المتابعة به رغم ذلك؟ اكتب نعم للمتابعة: ');
      if (!/^(نعم|y|yes)$/i.test(go)) fail('أُوقف النشر. دوّر المفتاح ثم أعد تشغيل الأمر.');
    }
  } else if (!have.has('ABLY_ROOT_KEY')) fail('مفتاح Ably الجذر مطلوب في النشر الأول.');

  let gem = process.env.GEMINI_API_KEY || '';
  if (!gem) {
    say('\nمفتاح Gemini لـ TAHIRO AI: أنشئه من https://aistudio.google.com/apikey (يبدأ بـ AQ. أو AIza)،'
      + (TIER0 === 'paid' ? '\nوفعّل الفوترة المدفوعة (Prepay) للمشروع نفسه في AI Studio (المستوى المضبوط: مدفوع).'
                          : '\n(المستوى المضبوط في config/cloud.json: مجاني — يكفي المفتاح دون فوترة؛ والفرق في docs/v8-guide.md القسم 1)')
      + (have.has('GEMINI_API_KEY') ? '\n(Enter وحده يُبقي المفتاح المحفوظ)'
        : '\n(Enter وحده: يعمل TAHIRO AI بالمزوّدين الآخرين إن كانت مفاتيحهم في أسرار Supabase، دون Gemini احتياطاً أخيراً ولا أصواته التسعة)'));
    gem = await ask('GEMINI_API_KEY: ', true);
  }
  if (gem && !/^(AQ\.|AIza)[\w.-]{20,}$/.test(gem)) fail('مفتاح Gemini يبدأ بـ AQ. أو AIza (انسخه كاملاً من AI Studio ← API keys)');
  if (gem) {
    // طلب صغير جداً (رموز معدودة) بالنموذج السريع: يكشف المفتاح المرفوض والرصيد الفارغ والنموذج غير المتاح قبل الحفظ
    const gc = await probe('POST', `${GEMINI_API}/models/${encodeURIComponent(AI_FAST)}:generateContent`,
      { json: { contents: [{ role: 'user', parts: [{ text: 'اكتب: نعم' }] }], generationConfig: { maxOutputTokens: 16 }, store: false }, headers: { 'x-goog-api-key': gem } });
    const gm = String((gc.data && gc.data.error && gc.data.error.message) || (typeof gc.data === 'string' ? gc.data : '')).slice(0, 200);
    if (gc.ok) say('  ✓ مفتاح Gemini يعمل (' + AI_FAST + ')');
    else if (gc.status === 400 && /api key|API_KEY/i.test(gm) || gc.status === 401 || gc.status === 403)
      fail(`مفتاح Gemini مرفوض (${gc.status}): ${gm}\n  تحقق: أنشئ المفتاح من AI Studio ← API keys، وانسخه كاملاً، واتركه «مقيداً بـ Gemini API» (المفاتيح غير المقيدة تُرفض).`);
    else if (gc.status === 402) say('  ⚠ مفتاح Gemini صحيح لكن رصيد الدفع المسبق فارغ (402): AI Studio ← Billing ← Buy credits (5$ على الأقل). سيُحفظ المفتاح ويعمل TAHIRO AI حين يُشحن الرصيد.');
    else if (gc.status === 404) fail(`النموذج ${AI_FAST} غير متاح لهذا المفتاح (404): ${gm}\n  عيّن نموذجاً متاحاً بالمتغير QT_AI_FAST ثم أعد الأمر.`);
    else if (gc.status === 429) say(TIER0 === 'paid' ? '  ⚠ مفتاح Gemini صحيح لكن الحصة مستنفدة الآن (429): تأكد أن الفوترة المدفوعة مفعّلة للمشروع في AI Studio.'
      : '  ⚠ مفتاح Gemini صحيح، وحصة المستوى المجاني لهذا النموذج مستنفدة الآن (429): تتجدد وحدها، والخادم ينتقل إلى نماذج أخرى؛ لا خلل في الإعداد.');
    else say(`  ⚠ تعذّر فحص مفتاح Gemini الآن (${gc.status || 'الشبكة'}: ${gm || short(gc.data)}) — سيُحفظ ويُفحص TAHIRO AI في آخر النشر.`);
  }

  // البحث في الإنترنت في الخدمة المجانية (v8.3): Google لا يتيح أداة البحث مجاناً لنماذج Gemini الحديثة، ويتيحها لنموذج 2.5 الخفيف
  // للمشاريع التي استعملته من قبل وحدها؛ والطريق المضمون مفتاح Tavily المجاني (اختياري، يُخفى عند الكتابة ولا يُحفظ إلا في أسرار Supabase)
  if (TIER0 === 'free' && gem) {
    const gw = await probe('POST', `${GEMINI_API}/models/${encodeURIComponent(WEB_FREE)}:generateContent`,
      { json: { contents: [{ role: 'user', parts: [{ text: 'اكتب: نعم' }] }], generationConfig: { maxOutputTokens: 8 }, store: false }, headers: { 'x-goog-api-key': gem } });
    say(gw.ok || gw.status === 429 ? `  ✓ بحث Google المجاني متاح لمشروعك (${WEB_FREE})`
      : gw.status === 404 || gw.status === 403 || gw.status === 400 ? `  · بحث Google المجاني غير متاح لمشروعك (${WEB_FREE}: ${gw.status}) — Google قصرته على من استعمله من قبل؛ مفتاح Tavily أدناه يكفي`
      : `  · تعذّر فحص بحث Google المجاني الآن (${gw.status || 'الشبكة'})`);
  }
  let tav = String(process.env.TAVILY_API_KEY || '').trim();
  if (!tav && TIER0 === 'free' && !have.has('TAVILY_API_KEY')) {
    say('\nالبحث في الإنترنت لـ TAHIRO AI (اختياري ومجاني): مفتاح Tavily.'
      + '\n  1) افتح https://app.tavily.com وأنشئ حساباً ببريدك (لا بطاقة بنكية).'
      + '\n  2) انسخ المفتاح الظاهر في الصفحة الأولى (يبدأ بـ tvly-) والصقه هنا؛ لن يظهر وأنت تلصقه.'
      + '\n  1000 بحث مجاني في الشهر، والخادم لا يتجاوز 30 في اليوم. Enter وحده يتخطى هذه الخطوة.');
    tav = await ask('TAVILY_API_KEY: ', true);
  }
  if (tav && !/^tvly-[\w-]{16,}$/.test(tav)) fail('مفتاح Tavily يبدأ بـ tvly- (انسخه كاملاً من app.tavily.com)');
  if (tav) {
    const tu = await probe('GET', 'https://api.tavily.com/usage', { headers: { authorization: 'Bearer ' + tav } });
    const k = (tu.data && tu.data.key) || {}, ac = (tu.data && tu.data.account) || {};
    if (tu.ok) say(`  ✓ مفتاح Tavily يعمل${ac.current_plan ? ` (${ac.current_plan})` : ''}${k.usage != null ? ` — استُعمل منه ${k.usage}${ac.plan_limit ? ` من ${ac.plan_limit}` : ''} في هذه الدورة` : ''}`);
    else if (tu.status === 401 || tu.status === 403) fail(`مفتاح Tavily مرفوض (${tu.status}): انسخه من جديد من app.tavily.com ثم أعد الأمر.`);
    else say(`  ⚠ تعذّر فحص مفتاح Tavily الآن (${tu.status || 'الشبكة'}) — سيُحفظ، وإن رُفض عاد الخادم إلى بحث Google المجاني.`);
  }

  let gid = process.env.GOOGLE_CLIENT_ID || '', gsec = process.env.GOOGLE_CLIENT_SECRET || '';
  if (!gid) {
    say('\nالدخول بـ Google: معرّف عميل OAuth من نوع «Web application» من Google Cloud (انظر الخطوات في README).'
      + '\n(Enter وحده يُبقي إعداد Google الحالي كما هو)');
    gid = await ask('GOOGLE_CLIENT_ID: ');
    if (gid && !gsec) gsec = await ask('GOOGLE_CLIENT_SECRET: ', true);
  }
  if (gid && !/\.apps\.googleusercontent\.com$/.test(gid)) fail('معرّف عميل Google ينتهي بـ .apps.googleusercontent.com');
  if (gid && !gsec) fail('سر عميل Google مطلوب مع معرّفه.');

  let admin = process.env.QT_ADMIN_SECRET || '';
  if (!admin && fs.existsSync(SECRET_FILE)) admin = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  if (!admin) {
    admin = crypto.randomBytes(24).toString('hex');
    fs.writeFileSync(SECRET_FILE, admin + '\n', { mode: 0o600 });
    say(`\nأُنشئ سر المؤلف وحُفظ في ${SECRET_FILE} (للوحة المؤلف على الموقع).`);
  }

  // ---------- 1) القاعدة ----------
  step(1, 'القاعدة: الهجرات بالترتيب');
  const mt = await sqlq(token, `create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);
    select version from supabase_migrations.schema_migrations;`);
  if (!mt.ok) fail(`تعذّر قراءة سجل الهجرات (${mt.status}): ${short(mt.data)}`);
  const applied = new Set((Array.isArray(mt.data) ? mt.data : []).map(r => String(r.version)));
  const migDir = path.join(ROOT, 'supabase', 'migrations');
  for (const f of fs.readdirSync(migDir).filter(f => /^\d+_.+\.sql$/.test(f)).sort()) {
    const [, version, name] = f.match(/^(\d+)_(.+)\.sql$/);
    if (applied.has(version)) { say('  · ' + f + ' (مطبقة من قبل)'); continue; }
    // الهجرة كلها في معاملة واحدة: إن فشل سطر لم يبق منها أثر جزئي
    const q = await sqlq(token, 'begin;\n' + fs.readFileSync(path.join(migDir, f), 'utf8') + '\ncommit;');
    if (!q.ok) fail(`فشل تطبيق ${f} (${q.status}): ${short(q.data)}`);
    const rec = await sqlq(token, `insert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${name.replace(/'/g, "''")}') on conflict do nothing;`);
    if (!rec.ok) fail(`طُبقت ${f} وتعذّر تسجيلها: ${short(rec.data)}`);
    say('  ✓ ' + f);
  }
  const chk = await sqlq(token, "select count(*)::int as n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname like 'qt\\_%'");
  say(`  ✓ ${chk.ok && Array.isArray(chk.data) ? chk.data[0].n : '?'} دالة qt_* في المخطط العام`);
  // حذف حساب Google من داخل التطبيق (qt_forget) يحتاج أن يملك صاحب الدالة حق الحذف من auth.users
  const del = await sqlq(token, "select has_table_privilege(p.proowner, 'auth.users'::regclass, 'DELETE') as ok from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='qt_forget' limit 1");
  const delOk = del.ok && Array.isArray(del.data) && del.data[0] && (del.data[0].ok === true || del.data[0].ok === 't');
  say(delOk ? '  ✓ حذف الحساب من التطبيق يشمل حساب Google (حق الحذف من auth.users قائم)'
            : '  ⚠ تعذّر التحقق من حق الحذف من auth.users: جرّب «حذف بياناتي من السحابة» بحساب Google تجريبي بعد النشر');

  // ---------- 2) المصادقة ----------
  step(2, 'المصادقة: الاسم المستعار وGoogle وعناوين العودة');
  const cur = await call('GET', API + '/config/auth', { token });
  const allow = new Set(String((cur.ok && cur.data && cur.data.uri_allow_list) || '').split(',').map(x => x.trim()).filter(Boolean));
  const site = String(CFG.site || '').replace(/\/+$/, '');
  for (const u of [site + '/**', NATIVE_CB]) if (u && u !== '/**') allow.add(u);
  // v8.21.2: البريد والهاتف مقفلان صراحة (Supabase يفتح البريد افتراضياً). التطبيق لا يستعملهما، و«مجتمع القانونيين» يعدّ كل حساب غير مجهول
  // حساب Google؛ فحساب بالبريد يُنشأ من الواجهة البرمجية كان سيكتب فيه دون Google. والدخول المجهول وGoogle لا يتأثران (مساران مستقلان في Supabase Auth)
  const authCfg = { external_anonymous_users_enabled: true, security_manual_linking_enabled: true, uri_allow_list: [...allow].join(','),
                    external_email_enabled: false, external_phone_enabled: false,
                    rate_limit_anonymous_users: Number(process.env.QT_ANON_PER_HOUR || 120) };
  // عنوان الموقع لدى Supabase: جذره، حيث التطبيق منذ v8.17 (ويُصحَّح إن بقي ‎/app/ القديم أو فارغاً أو محلياً)
  const curSite = String((cur.ok && cur.data && cur.data.site_url) || '').replace(/\/+$/, '');
  if (site && (!curSite || /localhost|127\.0\.0\.1/.test(curSite) || curSite === site + '/app')) authCfg.site_url = site + '/';
  if (gid) Object.assign(authCfg, { external_google_enabled: true, external_google_client_id: gid, external_google_secret: gsec });
  const au = await call('PATCH', API + '/config/auth', { token, json: authCfg });
  if (!au.ok) fail(`تعذّر ضبط المصادقة (${au.status}): ${short(au.data)}`);
  say('  ✓ الدخول المجهول، وربط الهويات، وعناوين العودة: ' + [...allow].join('  '));
  say('  ✓ التسجيل بالبريد وبالهاتف مقفل: الكتابة في «مجتمع القانونيين» بحساب Google وحده');
  say(gid ? '  ✓ مزوّد Google مفعّل' : (cur.ok && cur.data && cur.data.external_google_enabled ? '  · مزوّد Google باقٍ كما هو (مفعّل)' : '  ⚠ مزوّد Google غير مفعّل بعد: أعد الأمر مع GOOGLE_CLIENT_ID'));

  // ---------- 3) الأسرار ----------
  step(3, 'أسرار الخادم');
  const secrets = [{ name: 'QT_ADMIN_SECRET', value: admin }];
  // صمامات اليوم لكل التطبيق: القيمة الممرَّرة هنا، وإلا القيمة الافتراضية أول مرة فقط (فلا يُمحى ما عدّلته في اللوحة)
  const VALVES = { QT_AI_DAILY_BUDGET: 600, QT_AI_WEB_DAILY: 150, QT_AI_TTS_DAILY: 1500 }, valves = [];
  for (const [n, d] of Object.entries(VALVES)) {
    const v = String(process.env[n] ?? '').trim();
    if (v && !/^\d{1,7}$/.test(v)) fail(`${n} عدد صحيح (0 = دون سقف)، لا «${v}»`);
    if (v || !have.has(n)) { secrets.push({ name: n, value: v || String(d) }); valves.push(`${n}=${v || d}`); }
  }
  for (const n of ['QT_AI_PER_MIN', 'QT_AI_PER_HOUR', 'QT_AI_TTS_PER_MIN', 'QT_AI_TTS_PER_HOUR']) {
    const v = String(process.env[n] ?? '').trim();
    if (!v) continue;
    if (!/^\d{1,6}$/.test(v)) fail(`${n} عدد صحيح (0 = دون حد)، لا «${v}»`);
    secrets.push({ name: n, value: v }); valves.push(`${n}=${v}`);
  }
  if (process.env.QT_AI_TTS_FMT && !/^(mp3|wav)$/.test(process.env.QT_AI_TTS_FMT)) fail('QT_AI_TTS_FMT إما mp3 أو wav');
  // مستوى خدمة Google (v8.2.1): من config/cloud.json ← ai.tier (أو المتغير QT_AI_TIER)؛ ويُضبط في كل نشر ليطابق صفحة الخصوصية المبنية
  const tier = String(process.env.QT_AI_TIER || (CFG.ai && CFG.ai.tier) || 'free').trim().toLowerCase();
  if (!/^(free|paid)$/.test(tier)) fail('ai.tier في config/cloud.json (أو QT_AI_TIER) إما free أو paid');
  secrets.push({ name: 'QT_AI_TIER', value: tier });
  if (ably) secrets.push({ name: 'ABLY_ROOT_KEY', value: ably });
  if (gem) secrets.push({ name: 'GEMINI_API_KEY', value: gem });
  if (tav) secrets.push({ name: 'TAVILY_API_KEY', value: tav });
  if (process.env.QT_AI_FAST) secrets.push({ name: 'QT_AI_FAST', value: AI_FAST });
  if (process.env.QT_AI_SMART) secrets.push({ name: 'QT_AI_SMART', value: AI_SMART });
  for (const n of ['QT_AI_TTS', 'QT_AI_TTS_FMT', 'QT_AI_IX_REV', 'QT_AI_SMART2', 'QT_AI_LITE2', 'QT_AI_TTS2', 'QT_AI_WEB_MODEL', 'QT_AI_WEB_FREE', 'QT_AI_TAVILY_DAILY'])
    if (process.env[n]) secrets.push({ name: n, value: String(process.env[n]).trim() });
  // v8.8: ترتيب المزوّدين والقراءة بالصوت والمحفظة ونماذج المسارات (أسماء وقيم عامة، لا مفاتيح)
  const ord = String(process.env.QT_AI_ORDER ?? '').trim().toLowerCase();
  if (ord) {
    if (!ord.split(',').every(p => ['groq', 'mistral', 'openrouter', 'cloudflare'].includes(p.trim()))) fail('QT_AI_ORDER من groq وmistral وopenrouter وcloudflare مفصولة بفواصل (وGemini أخيراً دائماً)');
    secrets.push({ name: 'QT_AI_ORDER', value: ord.replace(/\s+/g, '') });
  }
  const tord = String(process.env.QT_AI_TTS_ORDER ?? '').trim().toLowerCase();
  if (tord) {
    if (!tord.split(',').every(p => ['groq', 'mistral', 'cloudflare', 'gemini'].includes(p.trim()))) fail('QT_AI_TTS_ORDER من groq وmistral وcloudflare مفصولة بفواصل (وGemini أخيراً دائماً)');
    secrets.push({ name: 'QT_AI_TTS_ORDER', value: tord.replace(/\s+/g, '') });
  }
  const tk = String(process.env.QT_TOK ?? '').trim().toLowerCase();
  if (tk) { if (!/^(on|off)$/.test(tk)) fail('QT_TOK إما on أو off'); secrets.push({ name: 'QT_TOK', value: tk }); }
  for (const [n, v] of Object.entries(process.env))
    if ((/^QT_AI_(GROQ|MISTRAL|OPENROUTER|CLOUDFLARE)_(LIGHT|STRONG|VISION|STT|TTS_AR|TTS_EN)$/.test(n) || /^QT_AI_(MISTRAL_TTS|CF_TTS)$/.test(n)) && String(v).trim()) secrets.push({ name: n, value: String(v).trim() });
  if (CFG.admob && CFG.admob.rewarded) secrets.push({ name: 'QT_ADS_REWARDED_UNITS', value: CFG.admob.rewarded });
  const se = await call('POST', API + '/secrets', { token, json: secrets });
  if (!se.ok) fail(`تعذّر ضبط الأسرار (${se.status}): ${short(se.data)}`);
  say('  ✓ ' + secrets.map(x => x.name).join('، ') + ' — على الخادم وحده');
  if (valves.length) say('  · صمامات TAHIRO AI: ' + valves.join('، '));
  // v8.8: مفاتيح المزوّدين بالاسم وحده (قيمها لا تُقرأ ولا تُطبع)؛ ومن لا مفتاح له يُتخطّى في السلسلة
  const PROVS = [['Groq', ['GROQ_API_KEY']], ['Mistral', ['MISTRAL_API_KEY']], ['OpenRouter', ['OPENROUTER_API_KEY']],
                 ['Cloudflare', ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN']], ['Gemini', ['GEMINI_API_KEY']]];
  const hasKey = k => have.has(k) || (k === 'GEMINI_API_KEY' && !!gem);
  say('  · مزوّدو TAHIRO AI بالترتيب (مفاتيحهم في أسرار Supabase): ' + PROVS.map(([n, ks]) => `${n} ${ks.every(hasKey) ? '✓' : '✗'}`).join(' ← '));
  if (!PROVS.some(([, ks]) => ks.every(hasKey)))
    say('  ⚠ لا مفتاح لأي مزوّد بعد: أضف GROQ_API_KEY أو MISTRAL_API_KEY أو غيرهما في لوحة Supabase ← Edge Functions ← Secrets (docs/v8-guide.md القسم 13)');
  say(tier === 'free'
    ? '  · Gemini (آخر السلسلة، وأول القراءة بالصوت) بخدمته المجانية،'
      + ` والبحث في الإنترنت ${tav || have.has('TAVILY_API_KEY') ? 'بمفتاح Tavily (30 بحثاً في اليوم)، ثم بحث Google المجاني إن تعذّر' : 'ببحث Google المجاني إن كان متاحاً لمشروعك (وإلا أضف مفتاح Tavily: أعد الأمر)'}؛\n`
      + '    وبعض الخدمات المجانية قد تستعمل ما يُرسل لتحسين منتجاتها (الخصوصية تقول ذلك؛ وإعدادات الخصوصية لدى المزوّدين في docs/v8-guide.md القسم 13)'
    : '  · Gemini (آخر السلسلة، وأول القراءة بالصوت) بالمستوى المدفوع: البحث في الإنترنت مفعّل، ولا تستعمل Google ما يُرسل لتحسين منتجاتها');
  // ما لم يعد مستعملاً: مفتاح Claude ونماذجه (قبل v8)، وحصتا المستخدم اليوميتان (قبل v8.2: لا رصيد للمستخدم الآن)
  const old = ['ANTHROPIC_API_KEY', 'QT_AI_MODEL_FAST', 'QT_AI_MODEL_SMART', 'QT_AI_CAP_ANON', 'QT_AI_CAP_GOOGLE'].filter(n => have.has(n));
  if (old.length) {
    const rm = await call('DELETE', API + '/secrets', { token, json: old });
    say(rm.ok ? '  ✓ حُذفت الأسرار القديمة: ' + old.join('، ') : `  ⚠ تعذّر حذف الأسرار القديمة (${rm.status}): احذفها من لوحة Supabase ← Edge Functions ← Secrets: ${old.join('، ')}`);
  }

  // ---------- 4) الدالتان ----------
  step(4, 'نشر الدوال');
  for (const slug of ['qt-pulse', 'qt-ai', 'qt-ads']) {
    const src = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', slug, 'index.ts'), 'utf8');
    const fd = new FormData();
    fd.append('metadata', new Blob([JSON.stringify({ entrypoint_path: 'index.ts', name: slug, verify_jwt: false })], { type: 'application/json' }));
    fd.append('file', new Blob([src], { type: 'application/typescript' }), 'index.ts');
    const dp = await call('POST', API + '/functions/deploy?slug=' + slug, { token, form: fd });
    if (!dp.ok) fail(`فشل نشر ${slug} (${dp.status}): ${short(dp.data)}`);
    say(`  ✓ ${slug} ${dp.data && dp.data.version ? 'الإصدار ' + dp.data.version : 'منشورة'}`);
  }

  // ---------- 5) قاعدة معرفة TAHIRO AI ----------
  step(5, 'قاعدة معرفة TAHIRO AI: بنك الأسئلة');
  const bankPath = path.join(ROOT, 'dist', 'app', 'questions.json');
  if (!fs.existsSync(bankPath)) fail('لا يوجد dist/app/questions.json: شغّل python3 build.py أولاً');
  const raw = fs.readFileSync(bankPath, 'utf8');
  const stamp = crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12);
  // v8.31: ls (نص المكتبة الذي يستند إليه السؤال: جسر qt_law_hunt إلى مواده) وo (ترتيب الخيارات القديم: qt_cm_ch_submit)
  const qs = JSON.parse(raw).questions.map(q => ({ id: q.id, branch: q.branch, difficulty: q.difficulty, type: q.type, conf: q.conf,
    stem: q.stem, options: q.options, correct: q.correct, explain: q.explain, source: q.source, ls: q.ls ?? null, o: q.o ?? null }));
  const have2 = await sqlq(token, `select count(*)::int as n from public.qt_kb where stamp = '${stamp}'`);
  if (have2.ok && Array.isArray(have2.data) && have2.data[0].n === qs.length) say(`  · ${qs.length} سؤالاً محمّلة من قبل (النسخة ${stamp})`);
  else {
    let n = 0;
    for (let i = 0; i < qs.length; i += 400) {
      const body = JSON.stringify(qs.slice(i, i + 400));
      if (body.includes('$qtkb$')) fail('نص في البنك يحمل الفاصل $qtkb$');
      const r = await sqlq(token, `select public.qt_kb_load($qtkb$${body}$qtkb$::jsonb, '${stamp}') as n;`);
      if (!r.ok) fail(`فشل تحميل قاعدة المعرفة (${r.status}): ${short(r.data)}`);
      n += Array.isArray(r.data) ? Number(r.data[0].n) : 0;
      process.stdout.write(`\r  … ${Math.min(i + 400, qs.length)}/${qs.length}`);
    }
    const pr = await sqlq(token, `select public.qt_kb_prune('${stamp}') as n;`);
    say(`\r  ✓ ${n} سؤالاً في قاعدة المعرفة (النسخة ${stamp})، وحُذف ${pr.ok && Array.isArray(pr.data) ? pr.data[0].n : 0} لم يعد في البنك`);
  }

  // ---------- 5ب) مكتبة القوانين ----------
  step('5ب', 'مكتبة القوانين: نصوص المواد التي يجيب منها TAHIRO AI أولاً');
  const cdir = path.join(ROOT, 'data', 'corpus');
  if (!fs.existsSync(path.join(cdir, 'index.json'))) fail('لا يوجد data/corpus/index.json: شغّل python3 tools/build_corpus.py --write');
  const idxRaw = fs.readFileSync(path.join(cdir, 'index.json'), 'utf8');
  const idx = JSON.parse(idxRaw);
  const ch = crypto.createHash('sha1').update(idxRaw);
  const libs = idx.laws.map(l => {
    const rawL = fs.readFileSync(path.join(cdir, l.slug + '.json'), 'utf8');
    ch.update(rawL);
    return { meta: l, items: JSON.parse(rawL).items };
  });
  const cstamp = ch.digest('hex').slice(0, 12);
  const cs = await sqlq(token, 'select public.qt_law_stamp() as s');
  if (cs.ok && Array.isArray(cs.data) && cs.data[0] && cs.data[0].s === cstamp) say(`  · ${libs.length} قانوناً محمّلة من قبل (النسخة ${cstamp})`);
  else {
    const total = libs.reduce((a, l) => a + l.items.length, 0);
    let n = 0;
    for (const { meta, items } of libs) {
      items.forEach((it, i) => { it.ord = i; });
      const m = JSON.stringify(meta);
      for (let i = 0; i < items.length; i += 200) {
        const body = JSON.stringify(items.slice(i, i + 200));
        if (body.includes('$qtc$') || m.includes('$qtc$')) fail('نص في المكتبة يحمل الفاصل $qtc$');
        const r = await sqlq(token, `select public.qt_law_load($qtc$${m}$qtc$::jsonb, $qtc$${body}$qtc$::jsonb, '${cstamp}') as n;`);
        if (!r.ok) fail(`فشل تحميل ${meta.slug} (${r.status}): ${short(r.data)}`);
        n += Array.isArray(r.data) ? Number(r.data[0].n) : 0;
        process.stdout.write(`\r  … ${n}/${total}`);
      }
    }
    const pr = await sqlq(token, `select public.qt_law_prune('${cstamp}') as r;`);
    const pv = (pr.ok && Array.isArray(pr.data) && pr.data[0] && pr.data[0].r) || {};
    say(`\r  ✓ ${pv.laws ?? libs.length} قانوناً و${pv.articles ?? n} مادة في المكتبة (النسخة ${cstamp})`);
  }
  if (idx.excluded && idx.excluded.length) say(`  · لم تدخل المكتبة (النص المتاح غير صالح للاستشهاد): ${idx.excluded.map(e => e.title).join('، ')}`);

  // ---------- 5ج) مكتبة قرارات محكمة النقض (v8.11) ----------
  step('5ج', 'مكتبة قرارات محكمة النقض: القرارات التي يستشهد بها TAHIRO AI');
  const jdir = path.join(ROOT, 'data', 'juris');
  if (!fs.existsSync(path.join(jdir, 'index.json'))) say('  ⚠ لا يوجد data/juris/index.json: مكتبة القرارات لا تُحمَّل (TAHIRO AI يعمل دونها)');
  else {
    const jraw = fs.readFileSync(path.join(jdir, 'index.json'), 'utf8'), jix = JSON.parse(jraw);
    const jh = crypto.createHash('sha1').update(jraw), jrows = [];
    for (const src of jix.sources) {
      const f = path.join(jdir, src.key + '.json');
      if (!fs.existsSync(f)) continue;
      const raw = fs.readFileSync(f, 'utf8'); jh.update(raw);
      for (const r of JSON.parse(raw).items) jrows.push({ ...r, srct: src.title });
    }
    const jstamp = jh.digest('hex').slice(0, 12);
    const js0 = await sqlq(token, 'select public.qt_juris_stamp() as s');
    if (js0.ok && Array.isArray(js0.data) && js0.data[0] && js0.data[0].s === jstamp) say(`  · ${jrows.length} قراراً محمّلة من قبل (النسخة ${jstamp})`);
    else {
      // دفعات حتى 150 قراراً أو نحو 450 ك.ب (القرارات أطول من المواد: لا تتجاوز دفعةٌ ما جُرّب في رفع المكتبة)
      let n = 0, i = 0;
      while (i < jrows.length) {
        const part = []; let bytes = 2;
        while (i < jrows.length && part.length < 150) {
          const b = Buffer.byteLength(JSON.stringify(jrows[i])) + 1;
          if (part.length && bytes + b > 450000) break;
          part.push(jrows[i++]); bytes += b;
        }
        const body = JSON.stringify(part);
        if (body.includes('$qtj$')) fail('نص في مكتبة القرارات يحمل الفاصل $qtj$');
        const r = await sqlq(token, `select public.qt_juris_load($qtj$${body}$qtj$::jsonb, '${jstamp}') as n;`);
        if (!r.ok) fail(`فشل تحميل مكتبة القرارات (${r.status}): ${short(r.data)}`);
        n += Array.isArray(r.data) ? Number(r.data[0].n) : 0;
        process.stdout.write(`\r  … ${n}/${jrows.length}`);
      }
      const pr = await sqlq(token, `select public.qt_juris_prune('${jstamp}') as r;`);
      const pv = (pr.ok && Array.isArray(pr.data) && pr.data[0] && pr.data[0].r) || {};
      say(`\r  ✓ ${pv.juris ?? n} قراراً في مكتبة القرارات (النسخة ${jstamp})`);
    }
  }

  // ---------- 5د) المكتبة الخاصة لـ TAHIRO AI (v8.12) ----------
  // مراجع فقهية يقرؤها الخادم وحده (لا تُعرض ولا تُنشر): private/doctrine على هذا الجهاز، وليست في المستودع العام (‎.gitignore)
  step('5د', 'المكتبة الخاصة لـ TAHIRO AI: مراجع يقرؤها الخادم ولا تُعرض');
  const ddir = path.join(ROOT, 'private', 'doctrine');
  if (!fs.existsSync(path.join(ddir, 'index.json'))) say('  · لا مكتبة خاصة على هذا الجهاز (private/doctrine): تبقى على الخادم كما هي، وTAHIRO AI يعمل بها أو دونها');
  else {
    const draw = fs.readFileSync(path.join(ddir, 'index.json'), 'utf8'), dix = JSON.parse(draw);
    const dh = crypto.createHash('sha1').update(draw), drows = [];
    for (const f of fs.readdirSync(ddir).filter(f => /^c\d+\.json$/.test(f)).sort()) {
      const raw = fs.readFileSync(path.join(ddir, f), 'utf8'); dh.update(raw);
      for (const r of JSON.parse(raw)) drows.push(r);
    }
    const dstamp = dh.digest('hex').slice(0, 12);
    const ds0 = await sqlq(token, 'select public.qt_doc_stamp() as s');
    if (ds0.ok && Array.isArray(ds0.data) && ds0.data[0] && ds0.data[0].s === dstamp) say(`  · ${drows.length} مقطعاً محمّلة من قبل (النسخة ${dstamp})`);
    else {
      // نحو مئة طلب: إن ضاق الخادم بها (429) أو تعثر (5xx) يُعاد الطلب بعد مهلة متزايدة، حتى خمس مرات
      // (وانقطاع الشبكة كذلك: لا يُسقط النشر من أول تعثر)
      const tryq = q => sqlq(token, q).catch(e => ({ ok: false, status: 0, data: (e && e.cause && e.cause.code) || (e && e.message) || 'network' }));
      const loadq = async q => {
        let r = await tryq(q);
        for (let k = 1; !r.ok && (r.status === 429 || r.status >= 500 || !r.status) && k <= 5; k++) { await wait(4000 * k); r = await tryq(q); }
        return r;
      };
      // دفعات حتى 300 صف أو نحو 450 ك.ب (مثل القرارات): المقاطع، والعناوين كذلك (v8.12.1: آلاف صور الصفحات، فلا تكفيها دفعة واحدة)
      const batches = (rows, max) => {
        const out = []; let i = 0;
        while (i < rows.length) {
          const part = []; let bytes = 2;
          while (i < rows.length && part.length < max) {
            const b = Buffer.byteLength(JSON.stringify(rows[i])) + 1;
            if (part.length && bytes + b > 450000) break;
            part.push(rows[i++]); bytes += b;
          }
          out.push(JSON.stringify(part));
        }
        return out;
      };
      const metaRows = (dix.docs || []).map(({ doc, title, kind, lang, pages }) => ({ doc, title, kind, lang, pages }));
      for (const meta of batches(metaRows, 5000)) {
        if (meta.includes('$qtd$')) fail('عنوان في المكتبة الخاصة يحمل الفاصل $qtd$');
        const mr = await loadq(`select public.qt_doc_src_load($qtd$${meta}$qtd$::jsonb, '${dstamp}') as n;`);
        if (!mr.ok) fail(`فشل تحميل مراجع المكتبة الخاصة (${mr.status}): ${short(mr.data)}`);
      }
      let n = 0;
      for (const body of batches(drows, 300)) {
        if (body.includes('$qtd$')) fail('مقطع في المكتبة الخاصة يحمل الفاصل $qtd$');
        const r = await loadq(`select public.qt_doc_load($qtd$${body}$qtd$::jsonb, '${dstamp}') as n;`);
        if (!r.ok) fail(`فشل تحميل المكتبة الخاصة (${r.status}): ${short(r.data)} — أعد أمر الرفع، فيكمل من جديد`);
        n += Array.isArray(r.data) ? Number(r.data[0].n) : 0;
        process.stdout.write(`\r  … ${n}/${drows.length}`);
      }
      const pr = await sqlq(token, `select public.qt_doc_prune('${dstamp}') as r;`);
      const pv = (pr.ok && Array.isArray(pr.data) && pr.data[0] && pr.data[0].r) || {};
      say(`\r  ✓ ${pv.chunks ?? n} مقطعاً من ${pv.docs ?? (dix.docs || []).length} مرجعاً في المكتبة الخاصة (النسخة ${dstamp})`);
    }
  }

  // ---------- 5هـ) البحث الجديد في مصادر TAHIRO AI (v8.23) ----------
  // كلمات كل نص مجذَّعة وأزواجها: يجد البحث بها المادة الصحيحة لـ 83٪ من أسئلة البنك في العشر الأولى (كان 9٪). يُقطَّع ما لم
  // يُقطَّع بعد على دفعات صغيرة (كل طلب ثوانٍ معدودة)، ويُعاد الطلب المتعثر بمهلة متزايدة؛ وإعادة الأمر تكمل من حيث توقف.
  // وحتى يكتمل مصدرٌ يبقى TAHIRO AI على بحثه القديم فيه، فلا ينقطع شيء. وبعد كل بضع دفعات VACUUM للجدول (تُستعمل المساحة التي
  // تركتها الدفعات السابقة بدل أن يكبر الملف)، والخادم يرفض الملء إن بلغت القاعدة 460 م.ب، فلا تقترب من حد الخطة المجانية (500).
  step('5هـ', 'البحث الجديد في مصادر TAHIRO AI: تقطيع النصوص');
  {
    const tryq = q => sqlq(token, q).catch(e => ({ ok: false, status: 0, data: (e && e.cause && e.cause.code) || (e && e.message) || 'network' }));
    const fillq = async q => {
      let r = await tryq(q);
      for (let k = 1; !r.ok && (r.status === 429 || r.status >= 500 || !r.status) && k <= 5; k++) { await wait(4000 * k); r = await tryq(q); }
      return r;
    };
    const st0 = await fillq("select public.qt_tok_fill('status', 0) as r;");
    if (!st0.ok) say(`  ⚠ تعذّر قراءة حالة البحث الجديد (${st0.status}): ${short(st0.data)} — يبقى البحث القديم، وأعد الأمر لاحقاً`);
    else {
      const left0 = (Array.isArray(st0.data) && st0.data[0] && st0.data[0].r) || {};
      const names = { law: 'مواد القوانين', kb: 'أسئلة البنك', juris: 'قرارات محكمة النقض', cm: 'منشورات المجتمع' };
      const per = { law: 600, kb: 800, juris: 150, cm: 2000 };
      const tbl = { law: 'qt_law_articles', kb: 'qt_kb', juris: 'qt_juris', cm: 'qt_cm_posts' };
      const vac = w => tryq(`vacuum public.${tbl[w]};`);          // أفضل جهد: إن رُفض فالتنظيف التلقائي يفعله بعد قليل
      let full = null, mb = Number(left0.mb || 0);
      for (const w of ['law', 'kb', 'juris', 'cm']) {
        const total = Number(left0[w] || 0);
        if (!total && (w === 'cm' || (left0.ready && left0.ready[w]))) { say(`  · ${names[w]}: مقطّعة من قبل`); continue; }
        if (full) { say(`  · ${names[w]}: لم تُقطَّع (القاعدة ${full} م.ب): يبقى البحث القديم فيها`); continue; }
        let done = 0, last = null, t0 = Date.now();
        for (let k = 0; k < 2000; k++) {
          const r = await fillq(`select public.qt_tok_fill('${w}', ${per[w]}) as r;`);
          if (!r.ok) fail(`تعذّر تقطيع ${names[w]} (${r.status}): ${short(r.data)} — أعد أمر النشر، فيكمل من حيث توقف`);
          last = (Array.isArray(r.data) && r.data[0] && r.data[0].r) || {};
          done += Number(last.done || 0);
          if (last.mb) mb = Number(last.mb);
          if (last.full) { full = mb; break; }
          if (total) process.stdout.write(`\r  … ${names[w]}: ${done}/${total}`);
          if (!Number(last.left)) break;
          if (k % 4 === 3) await vac(w);
        }
        if (done) await vac(w);
        if (full) say(`\r  ⚠ ${names[w]}: توقف التقطيع لأن قاعدة البيانات بلغت ${full} م.ب (حد الخطة المجانية 500): يبقى البحث القديم فيها — انظر «حجم قاعدة البيانات» في docs/v8-guide.md`);
        else say(`\r  ✓ ${names[w]}: ${done ? done + ' قُطّعت' : 'لا جديد'}${w !== 'cm' ? (last && last.ready ? '، والبحث الجديد مفعّل' : '، والمصدر فارغ: يبقى البحث القديم') : ''} (${Math.round((Date.now() - t0) / 1000)} ث)`);
      }
      const st1 = await fillq("select public.qt_tok_fill('status', 0) as r;");
      const mb1 = st1.ok && Array.isArray(st1.data) && st1.data[0] && st1.data[0].r ? Number(st1.data[0].r.mb || 0) : mb;
      if (mb1) say(`  ${mb1 >= 450 ? '⚠' : '·'} حجم قاعدة البيانات الآن ${mb1} م.ب (حد الخطة المجانية في Supabase 500 م.ب)`);
    }
  }

  // ---------- 6) فحوص حية ----------
  step(6, 'فحوص حية');
  const pub = { apikey: CFG.supabase.key, Authorization: 'Bearer ' + CFG.supabase.key };
  const bd = await probe('POST', URL0 + '/rest/v1/rpc/qt_board', { json: { p_kind: 'all', p_week: '', p_limit: 5 }, headers: pub });
  say(bd.ok && Array.isArray(bd.data) ? `  ✓ اللوحة العالمية تُقرأ بالمفتاح المنشور (${bd.data.length} صفاً)` : `  ✗ اللوحة: ${bd.status} ${short(bd.data)}`);

  let st = null;
  for (let i = 0; i < 6; i++) {
    st = await probe('POST', URL0 + '/functions/v1/qt-pulse', { json: { type: 'stats' }, headers: { ...pub, 'x-qt-admin': admin } });
    if (st.ok) break;
    await wait(4000);
  }
  say(st && st.ok ? `  ✓ دالة النبض: ${st.data.profiles} اسماً مستعاراً، ${st.data.reports} بلاغاً، مفتاح Ably ${st.data.ably ? 'مضبوط' : 'غير مضبوط'}`
                  : `  ✗ دالة النبض: ${st && st.status} ${short(st && st.data)}`);
  const today = new Date().toISOString().slice(0, 10);
  const dl = await probe('POST', URL0 + '/functions/v1/qt-pulse', { json: { type: 'daily', day: today }, headers: pub });
  if (dl.ok) say('  ✓ البث عبر Ably بمفتاح الجذر من الخادم يعمل');
  else { const h = ablyHint(short(dl.data)); say(`  ✗ البث عبر Ably: ${dl.status} ${short(dl.data)}${h ? '\n    ← ' + h : ' — تحقق من ABLY_ROOT_KEY'}`); }

  // جلسة مجهولة حقيقية تحاور TAHIRO AI سؤالاً من المكتبة (دون بحث في الإنترنت) وتسمع جملة بالصوت، ثم تُحذف.
  // ترويسة سر المؤلف تُظهر سبب أي خطأ ومسار الطلب (لا يراها إلا من يملك السر)
  const su = await probe('POST', URL0 + '/auth/v1/signup', { json: { data: {} }, headers: { apikey: CFG.supabase.key } });
  const tok = su.ok && su.data && su.data.access_token, uid = tok && su.data.user && su.data.user.id;
  if (!tok) say(`  ✗ الدخول المجهول: ${su.status} ${short(su.data)}`);
  else {
    say('  ✓ الدخول المجهول يعمل');
    const ai = { apikey: CFG.supabase.key, Authorization: 'Bearer ' + tok, 'x-qt-admin': admin };
    let qa = null;
    for (let i = 0; i < 6; i++) { qa = await probe('POST', URL0 + '/functions/v1/qt-ai', { json: { kind: 'quota' }, headers: ai }); if (qa.ok) break; await wait(4000); }
    if (!(qa && qa.ok && qa.data && qa.data.ok)) say(`  ✗ دالة TAHIRO AI: ${qa && qa.status} ${short(qa && qa.data)}`);
    else if (!qa.data.ready) say('  · دالة TAHIRO AI تعمل، وتنتظر مفتاح مزوّد واحد على الأقل في أسرار Supabase (GROQ_API_KEY أو MISTRAL_API_KEY أو OPENROUTER_API_KEY أو CLOUDFLARE_* أو GEMINI_API_KEY)');
    else {
      const cf = qa.data.cfg;
      if (cf) say(`  · السلسلة: ${(cf.order || []).join(' ← ') || 'gemini'} (ومن لا مفتاح له يُتخطّى) — القراءة بالصوت: ${(cf.ttsOrder || []).join(' ← ') || 'gemini'} ثم صوت الجهاز`
        + ` — Gemini ${cf.tier === 'paid' ? 'مدفوع' : 'مجاني'} — محفظة التوكن: ${qa.data.tokens ? 'مفعّلة' : 'موقوفة (QT_TOK=off)'}`
        + `\n  · صمامات اليوم: ${cf.budget || '∞'} جواباً، ${cf.web || '∞'} بحثاً، ${cf.ttsDaily || '∞'} مقطعاً صوتياً`);
      // فحص حي لكل مزوّد بنموذجه الخفيف الأول (كلمة واحدة)، بسر المؤلف
      const pr = await probe('POST', URL0 + '/functions/v1/qt-ai', { json: { kind: 'quota', probe: true }, headers: ai });
      const NAMES = { groq: 'Groq', mistral: 'Mistral', openrouter: 'OpenRouter', cloudflare: 'Cloudflare', gemini: 'Gemini' };
      if (pr.ok && pr.data && Array.isArray(pr.data.probe)) for (const x of pr.data.probe) {
        const h = x.on && !x.ok ? provHint(x.p, x.why) : '';
        say(!x.on ? `  · ${NAMES[x.p] || x.p}: لا مفتاح في الأسرار (يُتخطّى)`
          : x.ok ? `  ✓ ${NAMES[x.p] || x.p} يجيب (${x.model}، ${x.ms} م.ث)${x.after && x.after.length ? ` — بعد تعذّر ${x.after.map(a => String(a).split(':')[0]).join(' و')} لحظتها (ضغط عابر غالباً)` : ''}`
          : `  ✗ ${NAMES[x.p] || x.p} (${x.model || '-'}): ${String(x.why || '').slice(0, 160)}${h ? '\n    ← ' + h : ''}`);
      }
      else say(`  ⚠ تعذّر الفحص الحي للمزوّدين الآن (${pr.status || 'الشبكة'})`);
      // fresh: جواب جديد لا من ذاكرة الأسبوع (للمؤلف وحده)، فيُفحص الخادم كما هو الآن
      const wy = await probe('POST', URL0 + '/functions/v1/qt-ai', { json: { kind: 'chat', q: 'ما هي فترة الاختبار بالنسبة للأطر في مدونة الشغل؟', web: false, fresh: true }, headers: ai });
      const d = wy.ok && wy.data && wy.data.ok && wy.data.data, arts = (d && d.articles) || [];
      const nm = arts.map(a => a.label + ' من ' + a.title).slice(0, 2).join(' و');
      if (d) {
        say(arts.length && !arts.every(a => a.related) ? `  ✓ TAHIRO AI أجاب من المكتبة، ومعه نص ${nm}`
          : arts.length ? `  ✓ TAHIRO AI أجاب، ومعه أقرب النصوص من المكتبة (${nm}) دون استشهاد صريح برقم مادة`
          : '  ⚠ TAHIRO AI أجاب دون نص من المكتبة: تحقق من تحميل المكتبة (الخطوة 5ب)');
        // v8.10: لا رقم من الخيال — جواب فيه رقم مادة لم يُتحقق منه بعد الإعادة يُعلَّم، فيُذكر هنا للمؤلف
        // (v8.10.1: داخل شرط الجواب نفسه؛ في v8.10 فصل هذا السطر «else» عن شرطه فطُبع «✗ TAHIRO AI» بعد جواب سليم)
        if (wy.data.dbg && wy.data.dbg.docs !== undefined) say(`  · المكتبة الخاصة: ${wy.data.dbg.docs ? `أُرفق بالسؤال ${wy.data.dbg.docs} من مقاطعها (معارف داخلية لا تُعرض)` : 'لم يُرفق بهذا السؤال شيء منها'}`);
        if (d.guard === false || d.aiGuard === false) say('  ⚠ في جواب الفحص رقم مادة لم يُتحقق منه في المكتبة بعد إعادته (عابر غالباً؛ يُعلَّم للطالب ولا يُحفظ)');
      } else {
        let err = String((wy.data && wy.data.why) || '');
        if (!err) { const lg = await sqlq(token, "select err from public.qt_ai_log order by id desc limit 1"); err = String((lg.ok && Array.isArray(lg.data) && lg.data[0] && lg.data[0].err) || ''); }
        const hint = /^credits:/.test(err) ? 'رصيد مدفوع فارغ لدى أحد المزوّدين: انظر الفحص الحي للمزوّدين أعلاه'
          : /^key:/.test(err) ? 'مفتاح أحد المزوّدين مرفوض: انظر الفحص الحي للمزوّدين أعلاه، وجدّد المفتاح المرفوض في أسرار Supabase'
          : /^model:/.test(err) ? 'نموذج غير متاح: عيّن QT_AI_<مزوّد>_<مسار> (أو QT_AI_SMART / QT_AI_FAST لـ Gemini) بنموذج متاح'
          : /^busy:/.test(err) ? 'ضغط مؤقت أو حصص مجانية مستنفدة لدى المزوّدين كلهم لحظتها: لا خلل في الإعداد، أعد الفحص بعد دقائق'
          : /^net:/.test(err) ? 'انقطع اتصال خادم Supabase بالمزوّدين لحظتها (عابر): أعد الفحص بعد دقيقة' : '';
        say(`  ✗ TAHIRO AI: ${short(wy.data)} ${err ? '— ' + err : ''}${hint ? '\n    ← ' + hint : ''}`);
      }
      // القراءة بالصوت (ثنائية: application/octet-stream ونوع الصوت في الترويسة X-QT-Audio)
      try {
        const tr = await fetch(URL0 + '/functions/v1/qt-ai', { method: 'POST', headers: { ...ai, 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'tts', text: 'مرحباً بك في قانون تاهيرو.', voice: 'Charon' }) });
        if ((tr.headers.get('content-type') || '').includes('octet-stream')) {
          const n = (await tr.arrayBuffer()).byteLength, dg = (() => { try { return JSON.parse(tr.headers.get('x-qt-debug') || '{}'); } catch { return {}; } })();
          say(`  ✓ القراءة بالصوت تعمل (${tr.headers.get('x-qt-audio') || '?'}، ${Math.round(n / 1024)} ك.ب${dg.via ? '، ' + dg.via : ''})`);
        } else {
          const j = await tr.json().catch(() => ({}));
          say(`  ✗ القراءة بالصوت: ${j.error || tr.status}${j.why ? ' — ' + String(j.why).slice(0, 220) : ''}`);
        }
      } catch (e) { say(`  ⚠ تعذّر فحص القراءة بالصوت الآن: ${(e && e.message) || e}`); }
      say('  · الفحص الشامل لكل وظائف TAHIRO AI (ومعه عينات الأصوات التسعة): node tools/ai-selftest.mjs --voices');
    }
    if (uid && /^[0-9a-f-]{36}$/.test(uid)) await sqlq(token, `delete from public.qt_ai_usage where uid = '${uid}'; delete from public.qt_ai_rate where uid = '${uid}';`
      + ` delete from public.qt_ai_log where uid = '${uid}'; delete from public.qt_tok_ledger where uid = '${uid}'; delete from public.qt_tok_path where uid = '${uid}';`
      + ` delete from public.qt_tok_tx where uid = '${uid}'; delete from public.qt_tok_wallet where uid = '${uid}'; delete from auth.users where id = '${uid}';`);
  }

  // دالة التحقق من مكافآت AdMob: تُستدعى بلا مفتاح (verify_jwt=false)، وترفض التوقيع الباطل
  const ssvUrl = URL0 + '/functions/v1/qt-ads';
  const ad0 = await probe('GET', ssvUrl);
  const ad1 = await probe('GET', ssvUrl + '?ad_network=1&ad_unit=8197582346&transaction_id=probe&user_id=x&signature=AAAA&key_id=1');
  say(ad0.ok && ad0.data && ad0.data.service === 'qt-ads' && (ad1.status === 403 || ad1.status === 503)
    ? '  ✓ دالة مكافآت الإعلانات تعمل وترفض التوقيع الباطل'
    : `  ✗ دالة مكافآت الإعلانات: ${ad0.status} ${short(ad0.data)} / ${ad1.status} ${short(ad1.data)}`);

  // مفتاح الاستماع العام (v8.9): طلب رمز (Token) به يكشف صلاحياته الفعلية دون نشر شيء ولا قراءة القناة.
  // المطلوب: الاستماع (subscribe) على qt:pulse، ولا نشر (publish): وإلا استطاع أي أحد بث إعلان مزيّف في التطبيق.
  {
    const chName = CFG.ably.channel || 'qt:pulse', kName = String(CFG.ably.key).split(':')[0];
    const tk = await probe('POST', `https://rest.ably.io/keys/${encodeURIComponent(kName)}/requestToken`, {
      json: { keyName: kName, timestamp: Date.now(), clientId: 'qt-deploy-check' },
      headers: { Authorization: 'Basic ' + Buffer.from(CFG.ably.key).toString('base64') } });
    let cap = null;
    try { cap = tk.ok && tk.data && JSON.parse(tk.data.capability || 'null'); } catch { cap = null; }
    const ns = chName.includes(':') ? chName.split(':')[0] + ':*' : null;
    const ops = cap ? [...new Set([chName, ns, '*'].filter(k => k && Array.isArray(cap[k])).flatMap(k => cap[k]))] : [];
    if (!tk.status) say(`  ⚠ تعذّر الوصول إلى Ably للفحص (${tk.data})`);
    else if (!tk.ok) { const h = ablyHint(short(tk.data)); say(`  ✗ مفتاح Ably العام مرفوض (${tk.status}): راجع config/cloud.json${h ? '\n    ← ' + h : ''}`); }
    else if (!cap) say('  ⚠ مفتاح Ably العام مقبول، وتعذّر قراءة صلاحياته');
    else if (ops.includes('*') || ops.includes('publish'))
      say(`  ⚠ مفتاح Ably العام يملك النشر على ${chName}: أي أحد يستطيع بث إعلان مزيّف. قيّده: لوحة Ably ← API Keys ← المفتاح العام ← Settings ← subscribe وحدها`);
    else if (!ops.includes('subscribe')) say(`  ✗ مفتاح Ably العام لا يملك الاستماع (subscribe) على ${chName}: فعّلها له في لوحة Ably ← API Keys`);
    else say(`  ✓ مفتاح Ably العام صحيح: استماع فقط على ${chName}`);
  }
  const pn = await probe('GET', `https://ps.pndsn.com/v2/presence/sub-key/${CFG.pubnub.sub}/channel/qt-lobby?disable_uuids=1&uuid=qt-deploy`);
  if (pn.ok && pn.data && typeof pn.data.occupancy === 'number') say(`  ✓ حضور PubNub مفعّل (${pn.data.occupancy} الآن)`);
  else if (!pn.status) say(`  ⚠ تعذّر الوصول إلى PubNub للفحص (${pn.data})`);
  else say('  ⚠ حضور PubNub غير مفعّل: لوحة PubNub ← Keysets ← Presence ← فعّله. (عدّاد «يتدربون الآن» وحده يتأثر)');

  say(`\n✓ اكتمل نشر الخادم.\n  لوحة المؤلف: ${site}/admin  — سر المؤلف في ${SECRET_FILE}`
    + `\n  عنوان العودة الذي يُضاف في Google Cloud (Authorized redirect URI): ${URL0}/auth/v1/callback`
    + `\n  عنوان التحقق من المكافآت في AdMob (وحدة «بمكافأة» ← الإعدادات المتقدمة ← التحقق من جهة الخادم): ${URL0}/functions/v1/qt-ads`);
  if (RL) RL.close();
})().catch(e => fail(e && e.message || String(e)));
