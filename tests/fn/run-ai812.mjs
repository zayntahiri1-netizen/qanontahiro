// v8.12 — المكتبة الخاصة لـ TAHIRO AI (مراجع يقرؤها الخادم ولا تُعرض)، بشيفرة الدالة نفسها في Node وبدلاء المزوّدين كما في run-ai811.mjs:
//   • المقطع الذي يخص السؤال يُرفق بالطلب «معارف فقهية داخلية» دون عنوان ولا مؤلف ولا معرّف، ولا يصل منه شيء إلى التطبيق
//   • لا نقل حرفي: جملة تشترك مع مقطع في ثماني كلمات يُعاد لأجلها الجواب، ثم تُحذف إن بقيت؛ واقتباس نص القانون المرفق جائز
//   • لا معارف للتحية، ولا عطل إن غابت المكتبة الخاصة؛ ومقاطع الاختبار من tests/fn/doctrine-fixture.json (كتبها المطوّر)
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
const Q = { groq: [], mistral: [], openrouter: [], cloudflare: [], gemini: [], tavily: [] };    // ردود مبرمجة (تُستهلك بالترتيب)، وإلا ردّ سليم
const provOf = url => /api\.tavily\.com/.test(url) ? 'tavily' : /api\.groq\.com/.test(url) ? 'groq' : /api\.mistral\.ai/.test(url) ? 'mistral' : /openrouter\.ai/.test(url) ? 'openrouter'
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
const TVR = [{ title: 'الجريدة الرسمية: مرسوم تطبيقي لمدونة الشغل', url: 'https://www.sgg.gov.ma/BO/2026/7480.pdf', content: 'نُشر مرسوم تطبيقي.', published_date: '2026-10-20' },
             { title: 'Code du travail : ce qui change', url: 'https://www.leseco.ma/code-travail', content: 'Les nouveautés.', published_date: '2026-10-22' }];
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
  if (x && x.$status) return json(p === 'tavily' ? { detail: { error: x.$msg || 'err' } } : oaiErrBody(p, x.$msg || 'err', x.$code), x.$status, x.$headers || {});
  if (p === 'tavily') return json({ query: body.query, results: x && x.results ? x.results : TVR, response_time: 0.3 });
  if (p === 'gemini' && (body.tools || []).some(t => t.google_search)) {
    const text = x && x.$text ? x.$text : '- 2026-10-20: مرسوم تطبيقي منشور في الجريدة الرسمية (نافذ) — الأمانة العامة للحكومة.';
    return json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP', groundingMetadata: { webSearchQueries: ['مدونة الشغل المغرب'],
      groundingChunks: [{ web: { uri: 'https://www.hespress.com/droit/123', title: 'hespress.com' } }, { web: { uri: 'https://www.sgg.gov.ma/BO/2026/7480.pdf', title: 'sgg.gov.ma' } }] } }],
      usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 120 } });
  }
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
const A = 't-a812', B = 't-b812', C = 't-c812';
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

const PREP = (refs = [{ slug: 'labour', n: '14' }]) => ({ $obj: { laws: ['labour'], terms: ['فترة الاختبار', 'الأطر وأشباههم'], refs } });
const sysOf = c => (c.body.messages || []).find(m => m.role === 'system')?.content || '';
const userOf = c => (c.body.messages || []).filter(m => m.role === 'user').map(m => m.content).join('\n');
const chats = n => since(n).filter(c => c.p !== 'tavily' && /\[\[LIB\]\]/.test(userOf(c)));
const kinds = d => d.blocks.map(x => x.k + (x.tier ? ':' + x.tier : '')).join();
const fs = await import('node:fs');
const SRC = fs.readFileSync(process.env.QT_REPO + '/supabase/functions/qt-ai/index.ts', 'utf8');


// ---------- 1) المعارف الفقهية الداخلية في الطلب، دون عنوان ولا مؤلف ----------
await reset();
const FX = JSON.parse(fs.readFileSync(process.env.QT_REPO + '/tests/fn/doctrine-fixture.json', 'utf8'));
const TITLES = FX.docs.map(d => d.title), IDS = FX.docs.map(d => d.doc);
const PREPD = { $obj: { laws: ['labour'], terms: ['فترة الاختبار', 'تجديد فترة الاختبار', 'إنهاء عقد الشغل'], refs: [{ slug: 'labour', n: '13' }, { slug: 'labour', n: '14' }] } };
const OKANS = { $text: '[[LIB]]\nيمكن تجديد فترة الاختبار مرة واحدة [labour:14].\n[[AI]]\nببساطة: التجربة لا تُكرر بلا نهاية، وإلا فقدت غايتها وأجّلت استقرار العقد.\nسؤال: كم مرة يجوز التجديد؟\n[[NEXT]]\nما مدة الاختبار للأطر؟\nمتى يلزم الإخطار؟' };
Q.groq.push(PREPD, OKANS);
let n0d = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل يجوز تجديد فترة الاختبار أكثر من مرة؟', web: false });
let cd = chats(n0d);
const SD = sysOf(cd[0] || { body: {} }), UD = userOf(cd[0] || { body: {} });
ok(r.b.ok && cd.length === 1 && /معارف فقهية داخلية/.test(UD) && /تكرار التجربة يفرغها من غايتها/.test(UD),
   'المقطع الذي يخص السؤال يُرفق بالطلب «معارف فقهية داخلية»');
ok(!TITLES.some(t => UD.includes(t)) && !IDS.some(id => UD.includes(id)) && !/أطروحة اختبار|مرجع اختبار/.test(UD),
   'ولا يصل إلى النموذج عنوان المرجع ولا مؤلفه ولا معرّفه');
ok(/لا تنقل منها جملة حرفياً/.test(SD) && /ولا تسمِّ كتاباً ولا مؤلفاً/.test(SD) && /لا تنقل منها جملة حرفياً/.test(UD),
   'التعليمات: يستعين بأفكارها بعباراته، ولا ينقل منها حرفياً ولا يسمّي مصادرها');
const RAW = JSON.stringify(r.b);
ok(!/معارف فقهية|dtest0|مرجع اختبار|أطروحة اختبار|يفرغها من غايتها/.test(RAW) && r.b.dbg === undefined && !('docs' in (r.b.data || {})),
   'ولا يصل إلى التطبيق شيء منها: لا نص ولا عنوان ولا عدد (والجواب كما صاغه النموذج)');
// المؤلف وحده يرى عدد المقاطع المرفقة (فحص النشر)
Q.groq.push(PREPD, OKANS);
r = await call(B, { kind: 'chat', q: 'هل يجوز تجديد فترة الاختبار أكثر من مرة؟', web: false, fresh: true }, ADM);
ok(r.b.ok && r.b.dbg && r.b.dbg.docs >= 1, 'وفحص المؤلف (سرّه) يرى عدد المقاطع المرفقة وحده: ' + (r.b.dbg && r.b.dbg.docs));

// ---------- 2) لا نقل حرفي ----------
const COPY = 'لأن تكرار التجربة يفرغها من غايتها ويحولها إلى وسيلة لتأجيل استقرار العلاقة التعاقدية';
const ECHO = { $text: `[[LIB]]\nيمكن تجديد فترة الاختبار مرة واحدة [labour:14].\n[[AI]]\nلا يجوز التجديد إلا مرة واحدة ${COPY}.\nومثال ذلك أجير جُرّب ثلاثة أشهر ثم جُدّدت تجربته مرة.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟` };
const PARA = { $text: '[[LIB]]\nيمكن تجديد فترة الاختبار مرة واحدة [labour:14].\n[[AI]]\nالتجديد مرة واحدة فقط، فالتجربة إن طالت لم تعد تجربة بل تأخيراً لاستقرار العقد.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' };
Q.groq.push(PREPD, ECHO, PARA);
n0d = CALLS.length; r = await call(A, { kind: 'chat', q: 'لماذا لا تجدد فترة الاختبار إلا مرة واحدة؟', web: false });
cd = chats(n0d);
ok(r.b.ok && cd.length === 2 && /منقولة حرفياً من المعارف الفقهية الداخلية/.test(userOf(cd[1])) && /دون نقل حرفي/.test(userOf(cd[1]))
   && !JSON.stringify(r.b.data.blocks).includes('يفرغها من غايتها') && /لم تعد تجربة/.test(JSON.stringify(r.b.data.blocks)),
   'جملة منقولة حرفياً من مقطع (ثماني كلمات فأكثر): يُعاد الجواب مرة بتنبيه، والإعادة المصوغة بعباراته هي الجواب');
Q.groq.push(PREPD, ECHO, ECHO);
n0d = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما الحكمة من منع تكرار تجديد فترة الاختبار؟', web: false });
const T2 = JSON.stringify(r.b.data.blocks);
ok(r.b.ok && chats(n0d).length === 2 && !T2.includes('يفرغها من غايتها') && /أجير جرب ثلاثة أشهر/.test(T2) && /labour:14/.test(T2),
   'وإن تكرر النقل: تُحذف الجملة المنقولة وحدها ويبقى سائر الجواب');
// ولو كان الجواب كله منقولاً حرفياً مرتين: جملة تطلب إعادة السؤال، ولا يُحفظ
const ALL = { $text: `[[AI]]\n${COPY}.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟` };
Q.groq.push(PREPD, ALL, ALL);
r = await call(A, { kind: 'chat', q: 'لماذا يمنع تكرار تجديد فترة الاختبار للأجير؟', web: false });
const T3 = JSON.stringify(r.b.data.blocks);
n0d = CALLS.length; const r3 = await call(A, { kind: 'chat', q: 'لماذا يمنع تكرار تجديد فترة الاختبار للأجير؟', web: false });
ok(r.b.ok && !T3.includes('يفرغها من غايتها') && /أعد طرح السؤال بصيغة أخرى/.test(T3) && !r3.b.cached,
   'وإن كان الجواب كله منقولاً: جملة تطلب إعادة السؤال بدل الجواب، ولا يُحفظ في الذاكرة');
// اقتباس نص القانون نفسه جائز ولو ورد في مقطع: المادة 13 مرفقة من مكتبة التطبيق
const QUOTE = { $text: '[[LIB]]\nفترة الاختبار، هي الفترة التي يمكن خلالها لأحد الطرفين إنهاء عقد الشغل بإرادته دون أجل إخطار ولا تعويض [labour:13].\n[[AI]]\nأي أن لكل طرف أن يُنهي العقد خلال التجربة.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' };
Q.groq.push(PREPD, QUOTE);
n0d = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما تعريف فترة الاختبار في مدونة الشغل؟', web: false });
ok(r.b.ok && chats(n0d).length === 1 && /يمكن خلالها لأحد الطرفين إنهاء عقد الشغل بإرادته/.test(JSON.stringify(r.b.data.blocks)),
   'اقتباس نص المادة المرفقة من مكتبة التطبيق ليس نقلاً من المعارف الداخلية ولو ورد فيها: لا إعادة ولا حذف');

// ---------- 3) لا معارف لما لا يخصها، ولا عطل إن غابت ----------
// v8.23: التحية وحدها لا تحضير لها ولا بحث في شيء (طلب واحد للجواب)
Q.groq.push({ $text: '[[AI]]\nأهلاً بك.' });
n0d = CALLS.length; r = await call(A, { kind: 'chat', q: 'مرحبا', web: false });
ok(r.b.ok && since(n0d).length === 1 && !/معارف فقهية داخلية/.test(userOf(since(n0d)[0] || { body: {} })), 'تحية: لا معارف داخلية');
Q.groq.push(PREPD, OKANS);
n0d = CALLS.length; r = await call(A, { kind: 'chat', q: 'لم أفهم، وضح أكثر', web: false,
  hist: [{ r: 'u', t: 'هل يجوز تجديد فترة الاختبار؟' }, { r: 'a', t: 'يجوز مرة واحدة.' }] });
ok(r.b.ok && !/معارف فقهية داخلية/.test(userOf(chats(n0d)[0] || { body: {} })), '«لم أفهم، وضح أكثر»: إعادة شرح بلا معارف جديدة');
sqlRaw(`alter table public.qt_doc rename to qt_doc_off`);
Q.groq.push(PREPD, OKANS);
r = await call(A, { kind: 'chat', q: 'هل تجدد فترة الاختبار للعمال أكثر من مرة؟', web: false }).catch(e => ({ b: { ok: false, e: String(e) } }));
sqlRaw(`alter table public.qt_doc_off rename to qt_doc`);
ok(r.b.ok && r.b.data.blocks.length > 0, 'المكتبة الخاصة غائبة على الخادم (لم تُرفع بعد): يُجاب دونها، لا عطل');
ok(/const VC = "c1[2-9]"/.test(SRC), 'أجوبة الدردشة المحفوظة قبل v8.12 لا تُعاد (c12 فما بعدها)');

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.12 (المكتبة الخاصة): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
