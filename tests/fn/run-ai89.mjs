// v8.9 — «TAHIRO AI»، بشيفرة الدالة نفسها في Node وبدلاء المزوّدين كما في run-ai88.mjs:
//   • القراءة بالصوت بالتوليفة وGemini آخرها: Groq (Orpheus) ثم Mistral (Voxtral) ثم Cloudflare (Aura، إنجليزي) ثم Gemini،
//     ولغة النص تختار المزوّد والصوت، وإخفاق الصوت لا يعطّل المزوّد في الدردشة (إلا المفتاح المرفوض)
//   • الدردشة: «المادة 14» دون مفتاحها تُربط بالمادة المجلوبة، وإلا «أقرب النصوص»؛ ولا ذاكرة لجواب أعرض عن المكتبة؛ وfresh للمؤلف
//   • فحص المؤلف للمزوّدين يجرّب النموذج الخفيف التالي إن كان الأول مشغولاً، ويقف عند طلب الاشتراك
//   • المحفظة (كما صارت في v8.15): الطلب لا يمنح هدية الدخول، ورفض «tokens» يحمل موعد الهدية التالية (next_gift)
//     وهل تنتظر هدية اليوم تسجيل الدخول (login_gift)؛ وبعد الدخول (qt_tok_login) يُخصم الطلب منها
import { sql, sqlRaw, USERS } from './mock-sb-ai.mjs';
const fails = []; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails.push(m); };
// مفاتيح تجريبية قصيرة لا تطابق علامات الأسرار في أدوات البناء
const KEYS = { GROQ_API_KEY: 'gsk_test_groq', MISTRAL_API_KEY: 'mistral-test-key', OPENROUTER_API_KEY: 'sk-or-v1-test', CLOUDFLARE_AI_TOKEN: 'cf-test-token',
               CLOUDFLARE_ACCOUNT_ID: 'acct123', GEMINI_API_KEY: 'AQ.test-key-0123456789abcdef' };
const ENV = { ...KEYS, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', QT_AI_PER_MIN: '1000', QT_AI_PER_HOUR: '5000',
              QT_AI_TTS_PER_MIN: '1000', QT_ADMIN_SECRET: 'adm-test-secret-0123456789abcd', QT_AI_TIER: 'free', QT_AI_WEB_FREE: 'off', QT_TOK: 'off' };
let handler; globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };

// ---------- بدلاء المزوّدين ----------
const CALLS = [];
const Q = { groq: [], mistral: [], openrouter: [], cloudflare: [], gemini: [] };    // ردود مبرمجة (تُستهلك بالترتيب)، وإلا ردّ سليم
const provOf = url => /api\.groq\.com/.test(url) ? 'groq' : /api\.mistral\.ai/.test(url) ? 'mistral' : /openrouter\.ai/.test(url) ? 'openrouter'
  : /api\.cloudflare\.com/.test(url) ? 'cloudflare' : /generativelanguage\.googleapis\.com/.test(url) ? 'gemini' : '';
function gen(sc, path = '') {
  if (!sc || typeof sc !== 'object') return 'نص';
  if (Array.isArray(sc.enum)) return sc.enum[0];
  if (sc.type === 'object') return Object.fromEntries(Object.entries(sc.properties || {}).map(([k, v]) => [k, gen(v, k)]));
  if (sc.type === 'array') return Array.from({ length: sc.minItems ?? 4 }, (_, i) => gen(sc.items, path + (i + 1)));   // مخطط OpenAI دون minItems: أربعة
  if (sc.type === 'integer' || sc.type === 'number') return 1;
  if (sc.type === 'boolean') return true;
  return `نص ${path}`;
}
const SECTIONS = '[[LIB]]\nفَتْرَةُ الِاخْتِبَارِ مُحَدَّدَةٌ فِي النَّصِّ.\n[[AI]]\nشرح موجز.\n[[NEXT]]\nما أجل الإخطار؟\nمتى ينتهي الاختبار؟';
const WAVB = (() => { const n = 3200, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n / 2; i++) b.writeInt16LE(i % 200, 44 + i * 2); return b; })();
const MP3B = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(600, 9)]);
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });
const oaiErrBody = (p, msg, code) => p === 'cloudflare' ? { success: false, errors: [{ code: code || 4000, message: msg }] } : p === 'mistral' ? { message: msg, type: 'invalid_request_error' }
  : { error: { message: msg, type: 'invalid_request_error', code: code || null } };
globalThis.fetch = async (url0, o = {}) => {
  const url = String(url0), p = provOf(url);
  const isForm = typeof FormData !== 'undefined' && o.body instanceof FormData;
  const body = isForm ? Object.fromEntries([...o.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { blob: true, type: v.type, size: v.size, name: v.name }]))
    : o.body ? JSON.parse(o.body) : {};
  const c = { p, url, body, headers: o.headers || {} }; CALLS.push(c);
  if (!p) return new Response('not found', { status: 404 });
  const x = Q[p].length ? Q[p].shift() : null;
  if (x && x.$status) return json(oaiErrBody(p, x.$msg || 'err', x.$code), x.$status, x.$headers || {});
  if (p === 'gemini') {
    if (url.endsWith('/interactions')) {
      if (body.response_format && body.response_format.type === 'audio') return json({ id: 'ix', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/wav', data: WAVB.toString('base64') }] }], usage: { total_input_tokens: 20, total_output_tokens: 400 } });
      return json({ id: 'ix', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: x && x.$text ? x.$text : SECTIONS }] }], usage: { total_input_tokens: 2000, total_output_tokens: 300 } });
    }
    const sc = body.generationConfig?.responseFormat?.text?.schema ?? body.generationConfig?.responseJsonSchema;
    const text = x && x.$text ? x.$text : sc ? JSON.stringify(x && x.$obj ? x.$obj : gen(sc)) : SECTIONS;
    return json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 300 } });
  }
  if (/\/audio\/transcriptions$/.test(url)) return json({ text: x && x.$text !== undefined ? x.$text : 'ما مدة فترة الاختبار؟', language: 'arabic', duration: 3.2 });
  if (/\/audio\/speech$/.test(url) && p === 'mistral') return json({ audio_data: MP3B.toString('base64') });
  if (/\/audio\/speech$/.test(url)) return new Response(WAVB, { status: 200, headers: { 'content-type': 'audio/wav' } });
  if (/\/ai\/run\/@cf\/deepgram\/aura/.test(url)) return new Response(MP3B, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
  if (/\/ai\/run\/@cf\/openai\/whisper/.test(url)) return json({ success: true, result: { text: x && x.$text !== undefined ? x.$text : 'نص من Cloudflare', transcription_info: { language: 'ar', duration: 2 } } });
  if (/\/ocr$/.test(url)) return json({ pages: [{ index: 0, markdown: x && x.$text ? x.$text : '# سؤال\nما مدة فترة الاختبار للأطر؟\n- أ) ثلاثة أشهر\n- ب) سنة' }], model: body.model });
  // المحادثات بصيغة OpenAI
  const sc = body.response_format?.json_schema?.schema;
  const content = x && x.$text !== undefined ? x.$text : sc ? JSON.stringify(x && x.$obj ? x.$obj : gen(sc)) : x && x.$obj ? JSON.stringify(x.$obj) : SECTIONS;
  return json({ id: 'chatcmpl-1', object: 'chat.completion', model: body.model, choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: x && x.$finish ? x.$finish : 'stop' }],
                usage: { prompt_tokens: 1200, completion_tokens: 200, total_tokens: 1400 } });
};
await import('./fn-ai.mts');

// ---------- الجلسات ----------
const newUser = () => sqlRaw(`insert into auth.users(id) values (gen_random_uuid()) returning id`).split('\n').pop();
const A = 't-a89', B = 't-b89', C = 't-c89';
const ida = newUser(), idb = newUser(), idc = newUser();
USERS.set(A, { id: ida, is_anonymous: true }); USERS.set(B, { id: idb, is_anonymous: false }); USERS.set(C, { id: idc, is_anonymous: true });
const ADM = ENV.QT_ADMIN_SECRET;
const raw = (tok, body, adm) => handler(new Request('https://x/functions/v1/qt-ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, ...(adm ? { 'x-qt-admin': adm } : {}) }, body: JSON.stringify(body) }));
const call = async (tok, body, adm) => { const r = await raw(tok, body, adm); return { s: r.status, b: await r.json() }; };
const reset = () => raw(B, { kind: 'quota', reset: true }, ADM);
const since = n => CALLS.slice(n).filter(c => c.p);
const lab = JSON.parse(sql(`select to_jsonb(k) from qt_kb k where id like 'LAB-%' and conf is distinct from 'r' order by id limit 1`).split('\n').pop());
const labs = JSON.parse(sql(`select coalesce(jsonb_agg(id), '[]') from (select id from qt_kb where id like 'LAB-%' and conf is distinct from 'r' order by id limit 40 offset 1) x`).split('\n').pop());
const logModel = () => sql(`select coalesce(model, '') from qt_ai_log order by id desc limit 1`).split('\n').pop();
const cfg = async () => (await call(B, { kind: 'quota' }, ADM)).b.cfg;
let n0, r, tr, q = 0;
const nextLab = () => labs[q++ % labs.length];
const dbgOf = t => JSON.parse(t.headers.get('x-qt-debug') || '{}');

// ---------- 1) القراءة بالصوت: التوليفة وGemini آخرها ----------
let cf = await cfg();
ok(cf.ttsOrder.join() === 'groq,mistral,cloudflare,gemini', 'ترتيب الصوت الافتراضي: Groq ثم Mistral ثم Cloudflare، وGemini أخيراً');
const FR = "L'article 14 fixe la période d'essai à trois mois pour les cadres et assimilés.";
n0 = CALLS.length; tr = await raw(A, { kind: 'tts', text: FR, voice: 'Kore' }, ADM);
let cs = since(n0), ab = Buffer.from(await tr.arrayBuffer());
ok(tr.status === 200 && tr.headers.get('x-qt-audio') === 'audio/mpeg' && ab.slice(0, 3).toString() === 'ID3' && cs.length === 1 && cs[0].p === 'mistral'
   && cs[0].url === 'https://api.mistral.ai/v1/audio/speech' && cs[0].body.model === 'voxtral-mini-tts-latest' && cs[0].body.voice_id === 'voice_592'
   && cs[0].body.response_format === 'mp3' && cs[0].body.input === FR && dbgOf(tr).via === 'voxtral',
   'نص فرنسي: لا صوت فرنسياً عند Groq فلا يُطلب، وMistral (Voxtral) يقرؤه بصوت «Marie» ملفَّ MP3');
n0 = CALLS.length; tr = await raw(A, { kind: 'tts', text: 'Le contrat de travail est conclu pour une duree indeterminee selon la loi.', voice: 'Charon' }, ADM);
cs = since(n0);
ok(tr.status === 200 && cs.length === 1 && cs[0].p === 'mistral' && cs[0].body.voice_id === 'voice_592', 'فرنسية بلا حروف منبورة تُعرف بكلماتها، فتذهب إلى Mistral كذلك');
const EN = 'The employment contract may be terminated during the trial period without notice.';
Q.groq.push({ $status: 402, $msg: 'The model `canopylabs/orpheus-v1-english` requires terms acceptance or a paid plan.' });
n0 = CALLS.length; tr = await raw(A, { kind: 'tts', text: EN, voice: 'Puck' }, ADM);
cs = since(n0);
ok(tr.status === 200 && cs.map(c => c.p).join() === 'groq,mistral' && cs[0].url === 'https://api.groq.com/openai/v1/audio/speech'
   && cs[0].body.model === 'canopylabs/orpheus-v1-english' && cs[0].body.voice === 'troy' && cs[1].body.voice_id === 'voice_485' && dbgOf(tr).via === 'voxtral',
   'نص إنجليزي وGroq يطلب قبول شروط Orpheus أو رصيداً (402): Mistral يقرأ بصوت ذكر «Rob»');
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0)[0].p === 'groq', 'وإخفاق الصوت عند Groq لا يعطّل Groq في الدردشة والأدوات');
Q.mistral.push({ $status: 429, $msg: 'Requests rate limit exceeded' });
n0 = CALLS.length; tr = await raw(A, { kind: 'tts', text: EN, voice: 'Kore' }, ADM);
cs = since(n0); ab = Buffer.from(await tr.arrayBuffer());
ok(tr.status === 200 && cs.map(c => c.p).join() === 'mistral,cloudflare' && cs[1].url === 'https://api.cloudflare.com/client/v4/accounts/acct123/ai/run/@cf/deepgram/aura-1'
   && cs[1].body.text === EN && cs[1].body.speaker === 'asteria' && cs[1].body.encoding === 'mp3' && tr.headers.get('x-qt-audio') === 'audio/mpeg'
   && ab.slice(0, 3).toString() === 'ID3' && dbgOf(tr).via === 'aura',
   'Orpheus الإنجليزي موقوف ساعة، وMistral مشغول (429): Cloudflare (Aura) يقرأ الإنجليزية بصوت نسائي «asteria»');
await reset();
const AR = 'تحدد فترة الاختبار بالنسبة للعقود غير المحددة المدة في ثلاثة أشهر بالنسبة للأطر وأشباههم.';
Q.groq.push({ $status: 500, $msg: 'internal' }); Q.mistral.push({ $status: 503, $msg: 'unavailable' });
n0 = CALLS.length; tr = await raw(A, { kind: 'tts', text: AR, voice: 'Charon' }, ADM);
cs = since(n0);
const gv = cs.find(c => c.p === 'gemini');
ok(tr.status === 200 && cs.map(c => c.p).join() === 'groq,mistral,gemini' && gv && JSON.stringify(gv.body).includes('"Charon"') && /^ix|^gc/.test(dbgOf(tr).via || ''),
   'نص عربي وتعذّر Groq وMistral: Cloudflare لا يقرأ العربية فلا يُطلب، وGemini آخرها بالصوت المختار نفسه «Charon»');
await reset();
Q.groq.push({ $status: 401, $msg: 'Invalid API Key' });
n0 = CALLS.length; tr = await raw(A, { kind: 'tts', text: AR, voice: 'Kore' }, ADM);
cs = since(n0);
ok(tr.status === 200 && cs.map(c => c.p).join() === 'groq,mistral' && cs[1].body.voice_id === 'voice_479', 'مفتاح Groq مرفوض (401): Mistral يقرأ العربية بصوت «Maryam»');
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0)[0].p === 'mistral', 'والمفتاح المرفوض وحده يعطّل Groq في كل الخدمات (كما في الدردشة)');
await reset();
ENV.QT_AI_TTS_ORDER = 'gemini,mistral';
cf = await cfg();
ok(cf.ttsOrder.join() === 'mistral,gemini', 'QT_AI_TTS_ORDER يرتّب غير Gemini، وGemini أخيراً دائماً');
delete ENV.QT_AI_TTS_ORDER;

// ---------- 2) الدردشة: «المادة 14» دون مفتاحها، وأقرب النصوص، والذاكرة، وfresh ----------
await reset();
const Q1 = 'ما هي فترة الاختبار بالنسبة للأطر في مدونة الشغل؟';
Q.groq.push({ $obj: { laws: ['labour'], terms: ['فترة الاختبار', 'الأطر وأشباههم'], refs: [{ slug: 'labour', n: '14' }] } },
            { $text: '[[LIB]]\nتحدد المادة 14 من مدونة الشغل فترة الاختبار في ثلاثة أشهر بالنسبة للأطر وأشباههم.\n[[AI]]\nشرح موجز.\n[[NEXT]]\nهل تجدد فترة الاختبار؟\nما أثر إنهائها؟' });
r = await call(A, { kind: 'chat', q: Q1, web: false });
ok(r.b.ok && r.b.data.articles.length >= 1 && r.b.data.articles[0].key === 'labour:14' && !r.b.data.articles[0].related && r.b.data.articles[0].text.includes('ثلاثة أشهر')
   && r.b.data.guard === true, 'جواب ذكر «المادة 14» دون مفتاحها: تُربط بالمادة المجلوبة نفسها، ونصها تحت الجواب');
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: Q1, web: false });
ok(r.b.ok && r.b.cached === true && since(n0).length === 0 && r.b.data.articles[0].key === 'labour:14', 'والجواب السليم يُحفظ أسبوعاً ويعاد مجاناً');
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: Q1, web: false, fresh: true }, ADM);
ok(r.b.ok && !r.b.cached && since(n0).length > 0, 'fresh مع سر المؤلف: جواب جديد لا من الذاكرة (فحص النشر)');
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: Q1, web: false, fresh: true });
ok(r.b.ok && r.b.cached === true && since(n0).length === 0, 'وfresh دون سر المؤلف لا أثر له');
const Q2 = 'ما هو التعويض المستحق عن الفصل التعسفي في مدونة الشغل؟';
Q.groq.push({ $obj: { laws: ['labour'], terms: ['الفصل التعسفي', 'التعويض عن الضرر'], refs: [] } },
            { $text: '[[LIB]]\nيستحق الأجير تعويضاً عن الضرر إذا ثبت أن فصله كان تعسفياً.\n[[AI]]\nشرح.\n[[NEXT]]\nكيف يحسب التعويض؟\nما أجل رفع الدعوى؟' });
r = await call(A, { kind: 'chat', q: Q2, web: false });
const ra = r.b.data && r.b.data.articles || [];
ok(r.b.ok && ra.length >= 1 && ra.length <= 2 && ra.every(a => a.related === true && a.slug === 'labour'), 'جواب بلا رقم مادة: أقرب نصين من المكتبة، معلَّمين «أقرب النصوص» لا «ما استند إليه»');
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: Q2, web: false });
ok(r.b.ok && !r.b.cached && since(n0).length > 0, 'وجواب أعرض عن نصوص المكتبة لا يُحفظ في الذاكرة (يُعاد توليده)');

// ---------- 3) فحص المؤلف للمزوّدين ----------
await reset();
Q.groq.push({ $status: 429, $msg: 'Rate limit reached for model `openai/gpt-oss-20b`. Please try again in 20s.' });
Q.mistral.push({ $status: 402, $msg: 'You need a subscription to access this API.' });
Q.openrouter.push({ $status: 429, $msg: 'Provider returned error' });
r = await call(B, { kind: 'quota', probe: true }, ADM);
const P = Object.fromEntries((r.b.probe || []).map(x => [x.p, x]));
ok(P.groq && P.groq.ok && P.groq.model === 'qwen/qwen3.8-27b' && P.groq.after.length === 1 && /openai\/gpt-oss-20b/.test(P.groq.after[0]),
   'Groq: النموذج الخفيف الأول مشغول، والتالي يجيب (ويُذكر ما تعذّر)');
ok(P.mistral && !P.mistral.ok && /402/.test(P.mistral.why) && /subscription/.test(P.mistral.why), 'Mistral يطلب الاشتراك (402): يُبلَّغ كما هو، وهو ما يشرحه أمر النشر');
ok(P.openrouter && P.openrouter.ok && P.openrouter.model === 'openrouter/free', 'OpenRouter: النموذج المجاني المسمّى مشغول (429)، وموجّه النماذج المجانية يجيب');
ok(P.cloudflare && P.cloudflare.ok && P.gemini && P.gemini.ok && !P.cloudflare.after, 'Cloudflare وGemini يجيبان من أول نموذج');
await reset();

// ---------- 4) المحفظة (v8.15): الطلب لا يمنح هدية الدخول، ورفض «tokens» يقول متى تأتي وهل تنتظر الدخول ----------
ENV.QT_TOK = 'on';
const bal = id => +sql(`select coalesce((select bal from qt_tok_wallet where uid = '${id}'), -1)`).split('\n').pop();
const login = id => sqlRaw(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${id}","role":"authenticated"}', false); select qt_tok_login()->>'login';`).split('\n').pop();
r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && r.b.tok && bal(idc) === 1000 - r.b.tok.cost, 'أول طلب: هدية الترحيب 1000 ثم الخصم');
sql(`update qt_tok_wallet set bal = 5 where uid = '${idc}'`);
r = await call(C, { kind: 'chat', q: 'ما شروط صحة عقد الشغل محدد المدة؟', web: false });
ok(r.b.ok === false && r.b.error === 'tokens' && r.b.tok.bal === 5 && r.b.tok.next_gift > 0 && r.b.tok.next_gift <= 90000 && r.b.tok.login_gift === false,
   'رصيد لا يكفي وهدية اليوم مأخوذة: «tokens» ومعه الثواني حتى منتصف الليل بتوقيت المغرب (next_gift)');
sql(`update qt_tok_wallet set gift_at = now() - interval '30 hours' where uid = '${idc}'`);
n0 = CALLS.length; r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok === false && r.b.error === 'tokens' && r.b.tok.bal === 5 && r.b.tok.next_gift === 0 && r.b.tok.login_gift === true && since(n0).length === 0,
   'يوم جديد دون تسجيل دخول: الطلب لا يمنح الهدية ولا يُرسل، والرفض يقول إنها تنتظر الدخول (login_gift)');
ok(login(idc) === 'true', 'تسجيل الدخول (qt_tok_login) يمنح هدية اليوم');
n0 = CALLS.length; r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && r.b.tok && r.b.tok.bal === 5 + 1000 - r.b.tok.cost && since(n0).length > 0, 'بعد الدخول: الطلب يُخصم من هدية اليوم (1000)');
ok(login(idc) === 'false', 'ودخول ثانٍ في اليوم نفسه لا يمنح شيئاً');
ok(sql(`select string_agg(why, ',' order by id) from qt_tok_ledger where uid = '${idc}' and why = 'gift'`).split('\n').pop() === 'gift,gift', 'السجل: هديتان (الترحيب ودخول اليوم التالي)');
ENV.QT_TOK = 'off';

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.9 (الصوت والدردشة والفحص والهدية): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
