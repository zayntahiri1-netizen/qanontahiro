// v8.8 — «TAHIRO AI» بتوليفة المزوّدين ومحفظة التوكن، بشيفرة الدالة نفسها في Node:
// Groq ثم Mistral ثم OpenRouter ثم Cloudflare Workers AI، وGemini آخرها؛ كل مزوّد بديل يردّ كما يردّ الحقيقي (صيغة OpenAI)،
// ورسائل مبرمجة لكل مزوّد (حصة، مفتاح مرفوض، صيغة مرفوضة، جواب تالف…). والقاعدة Postgres حقيقي فيه البنك ومكتبة القوانين.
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
  if (/\/audio\/speech$/.test(url)) return new Response(WAVB, { status: 200, headers: { 'content-type': 'audio/wav' } });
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
const A = 't-a88', B = 't-b88', C = 't-c88';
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
let n0, r, q = 0;
const nextLab = () => labs[q++ % labs.length];

// ---------- 1) الإعداد ----------
r = await call(A, { kind: 'quota' });
ok(r.b.ok && r.b.ready && !('cfg' in r.b) && !/groq|mistral|openrouter|cloudflare|gemini/i.test(JSON.stringify(r.b)), 'حالة الخدمة للمستخدم: لا أسماء مزوّدين ولا نماذج');
let cf = await cfg();
ok(cf.order.join() === 'groq,mistral,openrouter,cloudflare,gemini' && cf.providers.every(x => x.on), 'الترتيب الافتراضي: Groq ثم Mistral ثم OpenRouter ثم Cloudflare، وGemini أخيراً؛ والمفاتيح الخمسة مضبوطة');
ok(!Object.values(KEYS).some(k => JSON.stringify(cf).includes(k)), 'إعداد المؤلف لا يحمل أي مفتاح (نعم/لا فقط)');
ok(cf.providers.find(x => x.p === 'groq').strong[0] === 'openai/gpt-oss-120b' && cf.providers.find(x => x.p === 'mistral').vision[0] === 'mistral-ocr-latest'
   && cf.providers.find(x => x.p === 'openrouter').stt.length === 0, 'نماذج كل مسار لكل مزوّد');
n0 = CALLS.length; r = await call(B, { kind: 'quota', probe: true }, ADM);
ok(r.b.probe.length === 5 && r.b.probe.every(x => x.ok && x.on) && r.b.probe.map(x => x.p).join() === 'groq,mistral,openrouter,cloudflare,gemini' && since(n0).length === 5,
   'فحص المؤلف: طلب قصير لكل مزوّد، وكلها تجيب');
ok((await call(A, { kind: 'quota', probe: true })).b.probe === undefined, 'والفحص للمؤلف وحده');

// ---------- 2) المسار الخفيف: Groq أولاً بصيغة OpenAI ----------
n0 = CALLS.length; r = await call(A, { kind: 'why', id: lab.id, sel: [1] });
const g1 = since(n0)[0];
ok(r.b.ok && since(n0).length === 1 && g1.p === 'groq' && g1.url === 'https://api.groq.com/openai/v1/chat/completions' && g1.body.model === 'openai/gpt-oss-20b',
   'شرح الخطأ (مهمة خفيفة): Groq بنموذجه الخفيف gpt-oss-20b وحده');
ok(g1.headers.authorization === 'Bearer ' + KEYS.GROQ_API_KEY && !JSON.stringify(g1.body).includes(KEYS.GROQ_API_KEY), 'المفتاح في ترويسة Authorization وحدها');
ok(g1.body.response_format.type === 'json_schema' && g1.body.response_format.json_schema.strict === true && !JSON.stringify(g1.body.response_format).includes('minItems')
   && g1.body.reasoning_effort === 'low' && g1.body.include_reasoning === false && g1.body.max_completion_tokens > 800 && !('max_tokens' in g1.body),
   'مخطط JSON صارم (دون minItems)، وتفكير منخفض مخفي، وسقف الخرج max_completion_tokens');
ok(/«TAHIRO AI»/.test(g1.body.messages[0].content) && /أخرج كائن JSON واحداً صالحاً فقط/.test(g1.body.messages[0].content) && /لا تشكيل/.test(g1.body.messages[0].content)
   && g1.body.messages[1].role === 'user', 'التعليمات الموجزة وبنية JSON في رسالة النظام، والمادة المرجعية في رسالة المستخدم');
ok(logModel() === 'groq:openai/gpt-oss-20b' && r.b.data.options.length === 4 && !JSON.stringify(r.b).includes('groq'), 'السجل يذكر المزوّد والنموذج، والجواب لا يذكرهما');
// جواب بتشكيل: يُنزع
Q.groq.push({ $obj: { title: 'فَخُّ الْأَجَلِ', trap: 'خَلَطْتَ.', options: [1, 2, 3, 4].map(i => ({ letter: 'أ', ok: i === 1, why: 'لِأَنَّ النَّصَّ وَاضِحٌ.' })), rule: 'الْقَاعِدَةُ.', hook: 'تَذَكَّرْ.', check: { q: 'سُؤَالٌ؟', a: 'جَوَابٌ.' } } });
r = await call(A, { kind: 'why', id: nextLab(), sel: [2] });
ok(r.b.ok && r.b.data.title === 'فخ الأجل' && r.b.data.options[0].why === 'لأن النص واضح.' && r.b.data.check.q === 'سؤال؟', 'التشكيل يُنزع من الجواب (لم يطلبه المستخدم)');

// ---------- 3) الانتقال إلى التالي ----------
await reset();
Q.groq.push({ $status: 429, $msg: 'Rate limit reached for model `openai/gpt-oss-20b` in organization `org_x` on tokens per minute (TPM): Limit 8000, Used 7000, Requested 1900. Please try again in 6.5s.' });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0).map(c => c.p + ':' + c.body.model).join() === 'groq:openai/gpt-oss-20b,groq:qwen/qwen3.8-27b', 'حصة الدقيقة عند Groq (429): النموذج الخفيف الثاني عنده فوراً');
cf = await cfg();
const sp1 = cf.spent.find(x => x.m === 'groq:openai/gpt-oss-20b');
ok(sp1 && sp1.min === 1, 'والأول يعود بعد المهلة التي ذكرها (ثوانٍ لا ساعات)');
await reset();
Q.groq.push({ $status: 429, $msg: 'Rate limit reached for model `openai/gpt-oss-20b` on tokens per day (TPD): Limit 200000, Used 199500, Requested 1900. Please try again in 1h2m3.5s.' });
await call(A, { kind: 'why', id: nextLab(), sel: [0] });
cf = await cfg();
const sp2 = cf.spent.find(x => x.m === 'groq:openai/gpt-oss-20b');
ok(sp2 && sp2.min >= 62 && sp2.min <= 64, `الحصة اليومية (TPD): يُترك النموذج حتى تتجدد كما ذكر (${sp2 && sp2.min} دقيقة)`);
await reset();
Q.groq.push({ $status: 401, $msg: 'Invalid API Key', $code: 'invalid_api_key' });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0).map(c => c.p).join() === 'groq,mistral' && since(n0)[1].body.model === 'mistral-small-latest' && since(n0)[1].url === 'https://api.mistral.ai/v1/chat/completions'
   && since(n0)[1].body.max_tokens > 0 && !('max_completion_tokens' in since(n0)[1].body) && logModel() === 'mistral:mistral-small-latest', 'مفتاح Groq مرفوض (401): Mistral يجيب في الطلب نفسه');
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0)[0].p === 'mistral', 'ولا يُطلب Groq بعدها (معطَّل ساعات)');
cf = await cfg();
ok(cf.providers.find(x => x.p === 'groq').off && /401/.test(cf.providers.find(x => x.p === 'groq').off.why), 'ووضع المؤلف يرى سبب تعطيله');
await reset();
// صيغة مرفوضة عند Mistral: json_schema ← json_object، وتُتذكَّر
Q.groq.push({ $status: 503, $msg: 'Service Unavailable' }, { $status: 503, $msg: 'Service Unavailable' });
Q.mistral.push({ $status: 422, $msg: 'response_format json_schema is not supported for this model' },
               { $obj: { title: 't', trap: 'x', options: [1, 2, 3, 4].map(i => ({ letter: 'أ', ok: i === 1, why: 'سبب' })), rule: 'r', hook: 'h', check: { q: 'q', a: 'a' } } });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
const ms = since(n0).filter(c => c.p === 'mistral');
ok(r.b.ok && ms.length === 2 && ms[0].body.response_format.type === 'json_schema' && ms[1].body.response_format.type === 'json_object', 'Mistral يرفض المخطط: يُعاد بـ json_object فوراً');
Q.mistral.push({ $obj: { title: 't', trap: 'x', options: [1, 2, 3, 4].map(i => ({ letter: 'أ', ok: i === 1, why: 'سبب' })), rule: 'r', hook: 'h', check: { q: 'q', a: 'a' } } });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });   // Groq المزدحم (503) مؤخَّر، فيبدأ بـ Mistral
ok(r.b.ok && since(n0).filter(c => c.p === 'mistral').length === 1 && since(n0).find(c => c.p === 'mistral').body.response_format.type === 'json_object', 'ويُتذكَّر ذلك فلا يتكرر الرفض');
await reset();
// الحصة اليومية لحساب OpenRouter كله، ونيورونات Cloudflare: يُعطَّل المزوّد كله حتى منتصف الليل (UTC)
ENV.QT_AI_ORDER = 'openrouter,cloudflare';
Q.openrouter.push({ $status: 429, $msg: 'Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day', $headers: { 'x-ratelimit-reset': String(Date.UTC(2099, 0, 1)) } });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
const orc = since(n0)[0];
ok(r.b.ok && orc.p === 'openrouter' && orc.url === 'https://openrouter.ai/api/v1/chat/completions' && orc.body.model === 'google/gemma-4-26b-a4b-it:free' && orc.headers['HTTP-Referer']
   && orc.headers['X-Title'] && since(n0)[1].p === 'cloudflare' && since(n0)[1].url === 'https://api.cloudflare.com/client/v4/accounts/acct123/ai/v1/chat/completions'
   && since(n0)[1].body.model === '@cf/openai/gpt-oss-20b', 'QT_AI_ORDER: OpenRouter ثم Cloudflare، والحصة اليومية لـ OpenRouter تنقل الطلب إلى Cloudflare');
cf = await cfg();
const orOff = cf.providers.find(x => x.p === 'openrouter').off;
ok(cf.order.join() === 'openrouter,cloudflare,gemini' && orOff && orOff.min > 60, 'Gemini آخر الترتيب دائماً، وOpenRouter معطَّل حتى يتجدد يومه');
Q.cloudflare.push({ $status: 429, $code: 4006, $msg: 'you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare\'s Workers Paid plan' });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0).map(c => c.p).join() === 'cloudflare,gemini' && /^gemini-/.test(logModel()), 'نيورونات Cloudflare نفدت: Gemini (آخر السلسلة) يجيب');
n0 = CALLS.length; await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(since(n0).map(c => c.p).join() === 'gemini', 'ولا يُطلب المزوّدان المعطَّلان بعدها');
ENV.QT_AI_ORDER = 'gemini,groq'; await reset();
cf = await cfg();
ok(cf.order.join() === 'groq,gemini', 'Gemini يبقى آخراً ولو كُتب أولاً في QT_AI_ORDER');
delete ENV.QT_AI_ORDER; await reset();
// الأربعة كلها تتعذر: Gemini آخرها يجيب
for (const p of ['groq', 'mistral', 'openrouter', 'cloudflare']) Q[p].push({ $status: 401, $msg: 'Unauthorized' });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0).map(c => c.p).join() === 'groq,mistral,openrouter,cloudflare,gemini' && /^gemini-/.test(logModel()), 'الأربعة مرفوضة: Gemini يجيب أخيراً، بالترتيب المطلوب');
await reset();

// ---------- 4) الجواب التالف، والوضع المفصّل، والمسار الأقوى ----------
Q.groq.push({ $text: 'هذا ليس JSON بل كلام عادي' });
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && since(n0).length === 2 && since(n0)[0].body.model === 'openai/gpt-oss-20b' && since(n0)[1].body.model === 'qwen/qwen3.8-27b' && since(n0)[1].body.reasoning_effort === 'none',
   'جواب لا يُقرأ JSON: يُتخطّى نموذجه إلى التالي في الطلب نفسه (وQwen دون تفكير)');
Q.groq.push({ $text: '```json\n{"title":"عنوان","trap":"فخ","options":[{"letter":"أ","ok":true,"why":"س"},{"letter":"ب","ok":false,"why":"س"},{"letter":"ج","ok":false,"why":"س"},{"letter":"د","ok":false,"why":"س"}],"rule":"ق","hook":"ح","check":{"q":"؟","a":"."},"zzz":1}\n```' });
r = await call(A, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && r.b.data.title === 'عنوان' && !('zzz' in r.b.data), 'JSON داخل علامات Markdown يُقرأ، والحقل المجهول يُحذف');
n0 = CALLS.length; r = await call(A, { kind: 'why', id: nextLab(), sel: [0], detail: true });
const gd = since(n0)[0];
ok(r.b.ok && gd.body.model === 'openai/gpt-oss-120b' && gd.body.max_completion_tokens > g1.body.max_completion_tokens && /الوضع المفصّل/.test(gd.body.messages[1].content),
   'الوضع المفصّل: المهمة الخفيفة بالنموذج الأقوى وسقف أعلى وتعليمات التفصيل');
n0 = CALLS.length; r = await call(A, { kind: 'case', q: 'أعمل منذ سنوات في شركة بعقد غير محدد المدة، وطردني المشغل فجأة دون سبب ودون إخطار. ما حقوقي القانونية؟' });
const cases = since(n0);
ok(r.b.ok && cases[0].body.model === 'openai/gpt-oss-20b' && /محرك تحضير بحث/.test(cases[0].body.messages[0].content) && cases.at(-1).body.model === 'openai/gpt-oss-120b'
   && cases.at(-1).body.reasoning_effort === 'medium', 'النازلة: تحضير البحث بالخفيف، والتحليل بالأقوى بتفكير متوسط');

// ---------- 5) الدردشة ----------
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'وهل يجوز تجديد فترة الاختبار؟', web: false, hist: [{ r: 'u', t: 'ما مدة فترة الاختبار للأطر؟' }, { r: 'a', t: 'ثلاثة أشهر.' }] });
const ch = since(n0).find(c => c.body.messages && /\[\[LIB\]\]/.test(JSON.stringify(c.body.messages)));
ok(r.b.ok && ch && ch.p === 'groq' && ch.body.model === 'openai/gpt-oss-120b' && !ch.body.response_format && ch.body.messages.map(m => m.role).join() === 'system,user,assistant,user'
   && ch.body.messages[1].content === 'ما مدة فترة الاختبار للأطر؟', 'الدردشة على Groq بالنموذج الأقوى: النظام، ثم السياق أدواراً، ثم السؤال');
ok(r.b.data.blocks.map(b => b.k).join() === 'lib,ai' && r.b.data.blocks[0].t === 'فترة الاختبار محددة في النص.' && r.b.data.next.length === 2
   && !/groq|gpt-oss|mistral/i.test(JSON.stringify(r.b)), 'الأقسام دون تشكيل، ولا اسم مزوّد ولا نموذج في الجواب');
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'اتصل بي على 0612345678 أو ahmed@mail.ma: ما هي شروط صحة عقد الشغل في مدونة الشغل المغربية بالتفصيل؟', web: false });
ok(r.b.ok && !since(n0).some(c => /0612345678|ahmed@mail\.ma/.test(JSON.stringify(c.body))) && since(n0).some(c => /\[هاتف محذوف\]/.test(JSON.stringify(c.body))),
   'المعرّفات الشخصية تُحذف قبل الإرسال إلى أي مزوّد');

// ---------- 6) الصوت المنسوخ والصورة ----------
const AUD = 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwH' + 'B'.repeat(4000);
n0 = CALLS.length; r = await call(A, { kind: 'stt', audio: AUD, mime: 'audio/webm;codecs=opus' });
const st1 = since(n0)[0];
ok(r.b.ok && r.b.data.text === 'ما مدة فترة الاختبار؟' && r.b.data.lang === 'ar' && st1.url === 'https://api.groq.com/openai/v1/audio/transcriptions' && st1.body.model === 'whisper-large-v3-turbo'
   && st1.body.file.blob && st1.body.file.type === 'audio/webm' && st1.body.response_format === 'verbose_json' && /القانون المغربي/.test(st1.body.prompt), 'السؤال بالصوت: Groq (Whisper) بملف صوتي وتلميح المصطلحات القانونية');
Q.groq.push({ $status: 429, $msg: 'Rate limit reached for model `whisper-large-v3-turbo` on audio seconds per hour (ASH). Please try again in 30s.' }, { $status: 429, $msg: 'Rate limit reached. Please try again in 30s.' });
n0 = CALLS.length; r = await call(A, { kind: 'stt', audio: AUD, mime: 'audio/mp4' });
const st2 = since(n0);
ok(r.b.ok && st2.map(c => c.p).join() === 'groq,groq,mistral' && st2[2].url === 'https://api.mistral.ai/v1/audio/transcriptions' && st2[2].body.model === 'voxtral-mini-transcribe-3-0'
   && st2[2].body.file.type === 'audio/mp4', 'حصة Whisper عند Groq: Mistral (Voxtral) ينسخ، وتسجيل iPhone بنوعه القياسي');
await reset();
Q.groq.push({ $text: 'شكراً للمشاهدة' });
r = await call(A, { kind: 'stt', audio: AUD, mime: 'audio/webm' });
ok(r.b.ok && r.b.data.text === '', 'عبارة يكتبها Whisper لتسجيل صامت («شكراً للمشاهدة») لا تُعدّ كلاماً');
await reset();
const IMG = Buffer.alloc(3000, 7).toString('base64');
n0 = CALLS.length; r = await call(A, { kind: 'scan', img: IMG, mime: 'image/png' });
const sc = since(n0);
ok(r.b.ok && sc[0].p === 'mistral' && sc[0].url === 'https://api.mistral.ai/v1/ocr' && sc[0].body.model === 'mistral-ocr-latest' && sc[0].body.document.type === 'image_url'
   && sc[0].body.document.image_url === 'data:image/png;base64,' + IMG && sc[1].p === 'groq' && /ما مدة فترة الاختبار للأطر/.test(JSON.stringify(sc[1].body.messages)),
   'صوّر سؤالاً: Mistral يقرأ الصورة (OCR)، ثم يصوغ المسار الخفيف السؤال وخياراته');

// ---------- 7) القراءة بالصوت: أصوات التطبيق أولاً، ثم Groq (Orpheus) ----------
Q.gemini.push({ $status: 429, $msg: 'quota exceeded', $code: 429 }, { $status: 429, $msg: 'quota exceeded', $code: 429 });   // نموذجا الصوت
const LONG = 'الفصل 230: الالتزامات التعاقدية المنشأة على وجه صحيح تقوم مقام القانون بالنسبة إلى منشئيها، ولا يجوز إلغاؤها إلا برضاهما معاً أو في الحالات المنصوص عليها في القانون. ' +
  'وهذه جملة ثانية تكمل النص وتشرح أثر العقد بين طرفيه. وجملة ثالثة قصيرة.';
n0 = CALLS.length; let tr = await raw(A, { kind: 'tts', text: LONG, voice: 'Kore' }, ADM);
let ab = Buffer.from(await tr.arrayBuffer());
const orc2 = since(n0).filter(c => c.p === 'groq');
const tdbg = JSON.parse(tr.headers.get('x-qt-debug') || '{}');
ok(LONG.length > 200 && tr.status === 200 && tr.headers.get('x-qt-audio') === 'audio/wav' && ab.slice(0, 4).toString() === 'RIFF' && orc2.length >= 2 && orc2.every(c => c.url === 'https://api.groq.com/openai/v1/audio/speech'
   && c.body.model === 'canopylabs/orpheus-arabic-saudi' && c.body.voice === 'noura' && c.body.input.length <= 200) && orc2.map(c => c.body.input).join(' ') === LONG
   && ab.length === 44 + orc2.length * 3200 && tdbg.via === 'orpheus' && Q.gemini.length === 0,
   'نفدت أصوات التطبيق: Groq (Orpheus العربي) بصوت نسائي مقابل، والنص مقسّم ≤ 200 حرف، والصوت ملف WAV واحد');
await reset();

// ---------- 8) محفظة التوكن ----------
ENV.QT_TOK = 'on';
const bal = id => +sql(`select coalesce((select bal from qt_tok_wallet where uid = '${id}'), -1)`).split('\n').pop();
ok(bal(idc) === -1, 'مستخدم جديد: لا محفظة بعد');
n0 = CALLS.length; r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && r.b.tok && r.b.tok.cost === Math.ceil((1200 + 3 * 200) / 200) && r.b.tok.bal === 1000 - r.b.tok.cost && bal(idc) === r.b.tok.bal,
   `أول طلب يفتح المحفظة بهدية الترحيب، ويُخصم بكلفته الفعلية (${r.b.tok && r.b.tok.cost} = (1200 + 3×200) ÷ 200)`);
ok(sql(`select why || ':' || delta from qt_tok_ledger where uid = '${idc}' order by id`).split('\n').join() === `gift:1000,ai:why:-${r.b.tok.cost}`, 'السجل: الهدية ثم الطلب');
const why0 = r.b.data.title; n0 = CALLS.length;
const qid = labs[(q - 1) % labs.length];
r = await call(C, { kind: 'why', id: qid, sel: [0] });
ok(r.b.ok && r.b.cached && r.b.tok.cost === 0 && since(n0).length === 0 && r.b.data.title === why0, 'الجواب من الذاكرة مجاني');
Q.groq.push({ $status: 401, $msg: 'x' }); for (const p of ['mistral', 'openrouter', 'cloudflare']) Q[p].push({ $status: 401, $msg: 'x' });
Q.gemini.push({ $status: 400, $msg: 'Bad request' });
const b0 = bal(idc);
r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok === false && r.b.tok && r.b.tok.cost === 0 && r.b.tok.bal === b0 && bal(idc) === b0, 'الطلب الفاشل لا يكلّف شيئاً (يُردّ المحجوز)');
await reset();
sql(`update qt_tok_wallet set bal = 10 where uid = '${idc}'`);
n0 = CALLS.length; r = await call(C, { kind: 'chat', q: 'ما هي آثار الفصل التعسفي في مدونة الشغل؟', web: false });
ok(r.b.ok === false && r.b.error === 'tokens' && r.b.tok.bal === 10 && r.b.tok.need === 30 && since(n0).length === 0 && bal(idc) === 10,
   'رصيد لا يكفي: «tokens» مع الرصيد والمطلوب، ودون أي طلب إلى مزوّد');
r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok === false && r.b.error === 'tokens' && r.b.tok.need === 15, 'والمهمة الخفيفة تحتاج أقل (15)');
sql(`update qt_tok_wallet set bal = 15 where uid = '${idc}'`);
r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && r.b.tok.bal === 15 - Math.min(15, r.b.tok.cost) && bal(idc) >= 0, 'رصيد يكفي الحجز: يُخصم الفعلي ولا ينزل تحت الصفر');
sql(`update qt_tok_wallet set bal = 100 where uid = '${idc}'`);
tr = await raw(C, { kind: 'tts', text: 'جملة قصيرة للقراءة بالصوت.', voice: 'Charon' });
const xt = JSON.parse(tr.headers.get('x-qt-tok') || '{}');
ok(tr.status === 200 && xt.cost === 1 && xt.bal === 99 && /X-QT-Tok/.test(tr.headers.get('access-control-expose-headers')), 'القراءة بالصوت: توكن واحد لكل 250 حرفاً، والكلفة والرصيد في ترويسة مكشوفة');
n0 = CALLS.length; r = await call(C, { kind: 'why', id: nextLab(), sel: [0] }, ADM);
ok(r.b.ok && !r.b.tok && bal(idc) === 99, 'سر المؤلف (الفحص الذاتي) لا يُخصم منه');
r = await call(C, { kind: 'chat', q: 'س'.repeat(1600) });
ok(r.b.error === 'long' && r.b.max === 1500 && bal(idc) === 99, 'نص أطول من الحد: رفض صريح قبل أي حجز');
ENV.QT_TOK = 'off';
r = await call(C, { kind: 'why', id: nextLab(), sel: [0] });
ok(r.b.ok && !r.b.tok && bal(idc) === 99, 'QT_TOK=off يطفئ المحفظة (للطوارئ)');

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.8 (التوليفة والمحفظة): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
