// v8.31 — TAHIRO AI يجد الموضوع دون رقم المادة: بشيفرة الدالة نفسها في Node وبدلاء المزوّدين كما في run-ai823.mjs
//   • سؤال بالدارجة دون رقم ولا اسم قانون: مرادفاته (qt_expand) والبحث بالمعنى (qt_law_hunt) وأسئلة البنك به (qt_kb_hunt)، والمادة مرفقة
//   • التحضير يطلب السؤال بعبارة قانونية (ask) ويترجم الدارجة والفرنسية إلى مصطلح النصوص، ويُبحث بعباراته كلٌّ وحدها
//   • سؤال بالفرنسية: المادة العربية مرفقة؛ وتحضير لا يفيد شيئاً (عبارات فارغة المعنى): المادة مرفقة من المرادفات وحدها
//   • لا مادة: تعليمات لا تقف عند «لم أجد» (من البنك والقرارات ثم من المعرفة مع اسم القانون، وعبارتا بحث للطالب)
//   • الدالة الجديدة غائبة (هجرة v8.31 لم تُطبَّق): البحث السابق مكانها، لا عطل
//   • «لماذا أخطأت؟» من تطبيق أقدم من 8.31: اختياره بالترتيب القديم يُترجم إلى الترتيب الجديد (عمود o)
import { sql, sqlRaw, USERS, RPC } from './mock-sb-ai.mjs';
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
await import('./fn-ai.mts');
const newUser = () => sqlRaw(`insert into auth.users(id) values (gen_random_uuid()) returning id`).split('\n').pop();
const A = 't-a831', B = 't-b831';
const ida = newUser(), idb = newUser();
USERS.set(A, { id: ida, is_anonymous: true }); USERS.set(B, { id: idb, is_anonymous: false });
const ADM = ENV.QT_ADMIN_SECRET;
const raw = (tok, body, adm) => handler(new Request('https://x/functions/v1/qt-ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, ...(adm ? { 'x-qt-admin': adm } : {}) }, body: JSON.stringify(body) }));
const call = async (tok, body, adm) => { const r = await raw(tok, body, adm); return { s: r.status, b: await r.json() }; };
const reset = () => raw(B, { kind: 'quota', reset: true }, ADM);
const since = n => CALLS.slice(n).filter(c => c.p);
const userOf = c => (c.body.messages || []).filter(m => m.role === 'user').map(m => m.content).join('\n');
const chats = n => since(n).filter(c => c.p !== 'tavily' && /\[\[LIB\]\]/.test(userOf(c)));
const preps = n => since(n).filter(c => /laws: معرّفات القوانين/.test(userOf(c)));
const ANS = t => ({ $text: t });
const BASE = '[[LIB]]\nالفصل دون مبرر مقبول يخول التعويض [labour:41].\n[[AI]]\nشرح موجز.\n[[NEXT]]\nما أجل الإخطار؟\nمتى يكون الفصل تعسفياً؟';
const attachedKeys = u => [...u.matchAll(/^\[([a-z_]+:[^\]\s]+)\]/gm)].map(m => m[1]);
let n0, rp, r;

// 1) الدارجة دون رقم ولا اسم قانون
await reset();
Q.groq.push({ $obj: { laws: ['labour'], terms: ['الفصل التعسفي', 'التعويض عن الفصل', 'فصل الأجير دون مبرر مقبول'], refs: [], ask: 'ما حقوق الأجير المفصول دون مبرر مقبول؟' } }, ANS(BASE));
n0 = CALLS.length; rp = RPC.length;
r = await call(A, { kind: 'chat', q: 'طردني الباطرون بلا سبب، شنو حقي فالتعويض؟', web: false, cv: 831 });
let U = userOf(chats(n0)[0] || { body: {} }), P = userOf(preps(n0)[0] || { body: {} }), K = attachedKeys(U), F = RPC.slice(rp);
ok(r.b.ok && ['qt_expand', 'qt_law_hunt', 'qt_kb_hunt'].every(f => F.includes(f)) && !F.includes('qt_law_find'),
   `الدارجة: مرادفاتها والبحث بالمعنى وأسئلة البنك بها (${[...new Set(F)].join(',')})`);
ok(K.some(k => /^labour:(35|39|40|41|43)$/.test(k)), `ومادة الفصل من مدونة الشغل مرفقة (${K.slice(0, 6).join(' ')})`);
ok(/ask: السؤال نفسه بعبارة قانونية عربية فصيحة/.test(P) && /licenciement ← الفصل/.test(P) && /الباطرون ← المشغل/.test(P),
   'التحضير يطلب السؤال بعبارة قانونية ويترجم الدارجة والفرنسية إلى مصطلح النصوص');
ok(F.filter(f => f === 'qt_law_hunt').length >= 2, 'والبحث مرتان: بكلام الطالب، ثم بعبارة التحضير وعباراته');

// 2) الفرنسية، وتحضير لا يفيد
await reset();
Q.groq.push({ $obj: { laws: [], terms: ['نص 1', 'نص 2'], refs: [], ask: 'نص' } }, ANS(BASE));
n0 = CALLS.length; rp = RPC.length;
r = await call(A, { kind: 'chat', q: 'licenciement abusif : quelle indemnité pour le salarié ?', web: false, cv: 831 });
U = userOf(chats(n0)[0] || { body: {} }); K = attachedKeys(U);
ok(r.b.ok && K.some(k => /^labour:/.test(k)), `الفرنسية وتحضير بلا فائدة: مادة من مدونة الشغل مرفقة من المرادفات (${K.slice(0, 6).join(' ')})`);

// 3) لا مادة: لا وقوف عند «لم أجد»
await reset();
Q.groq.push({ $obj: { laws: [], terms: ['قزطبر نحثل'], refs: [], ask: 'قزطبر نحثل ضغفث' } }, ANS('[[LIB]]\n-\n[[AI]]\nشرح.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟'));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'قزطبر نحثل ضغفث ثقصفل خطلبز؟', web: false, cv: 831 });
U = userOf(chats(n0)[0] || { body: {} });
if (!/فلا تقف عند/.test(U)) console.log('DBG', attachedKeys(U).slice(0, 5), U.slice(0, 300));
ok(r.b.ok && /فلا تقف عند «لم أجد»/.test(U) && /اسم القانون الذي يرجح أنه يحكم المسألة/.test(U) && /عبارتين يبحث بهما في مكتبة النصوص/.test(U),
   'لا مادة: التعليمات لا تقف عند «لم أجد» (البنك والقرارات، ثم المعرفة مع اسم القانون، وعبارتا بحث)');

// 3ب) ليس سؤالاً قانونياً: القوائم فارغة ولو أعاد النموذج صوغ الكلام في ask: لا مرفقات، والجملة القديمة لا تعليمات «لم أجد»
await reset();
Q.groq.push({ $obj: { laws: [], terms: [], refs: [], ask: 'ما وصفة الكسكس المغربي؟' } }, ANS('[[AI]]\nهذا خارج القانون.'));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'ما هي وصفة الكسكس المغربي بالخضر؟', web: false, cv: 831 });
const m5 = since(n0).filter(c => !/laws: معرّفات القوانين/.test(userOf(c)));
U = userOf(m5[0] || { body: {} });
ok(r.b.ok && m5.length === 1 && /لم يُعثر في مكتبة التطبيق على مواد/.test(U) && !/فلا تقف عند/.test(U) && !/^\[[a-z_]+:[^\]]+\] /m.test(U),
   'ليس سؤالاً قانونياً (ولو صاغه النموذج في ask): لا مرفقات، ولا تعليمات «لا تقف عند لم أجد»');
ok(/وask فارغاً/.test(userOf(preps(n0)[0] || { body: {} })), 'والتحضير يُطلب منه ask فارغاً لما ليس سؤالاً قانونياً');

// 4) الدالة الجديدة غائبة: البحث السابق
sqlRaw(`alter function public.qt_law_hunt(text,int,text[],text[],text[]) rename to qt_law_hunt_off`);
sqlRaw(`alter function public.qt_kb_hunt(text,int,text) rename to qt_kb_hunt_off`);
await reset();
Q.groq.push({ $obj: { laws: ['labour'], terms: ['فترة الاختبار'], refs: [], ask: 'ما مدة فترة الاختبار؟' } }, ANS(BASE));
rp = RPC.length;
r = await call(A, { kind: 'chat', q: 'شحال مدة فترة الاختبار للأطر؟', web: false, cv: 831 });
F = RPC.slice(rp);
ok(r.b.ok && F.includes('qt_law_find') && F.includes('qt_kb_find'), `هجرة v8.31 غائبة: البحث السابق مكانها، دون عطل (${[...new Set(F)].join(',')})`);
sqlRaw(`alter function public.qt_law_hunt_off(text,int,text[],text[],text[]) rename to qt_law_hunt`);
sqlRaw(`alter function public.qt_kb_hunt_off(text,int,text) rename to qt_kb_hunt`);

// 5) «لماذا أخطأت؟» من تطبيق لم يُحدَّث: اختياره بالترتيب القديم يُترجم إلى الترتيب الجديد (OBL-003: o = [1,2,0,3]، والصحيح ج)
const WHY = { title: 'ت', trap: 'ف', options: [0, 1, 2, 3].map(i => ({ letter: 'أبجد'[i], ok: i === 2, why: 'س' })), rule: 'ق', hook: 'ح', check: { q: 'س؟', a: 'ج' } };
const picked = n => (userOf(since(n).filter(c => /اختار الطالب:/.test(userOf(c)))[0] || { body: {} }).match(/اختار الطالب: ([^.\n]+)/) || [])[1];
const o3 = sql(`select o::text from qt_kb where id = 'OBL-003'`);
await reset(); Q.groq.push({ $obj: WHY }); n0 = CALLS.length;
r = await call(A, { kind: 'why', id: 'OBL-003', sel: [0], cv: 824 });
ok(o3 === '[1, 2, 0, 3]' && r.b.ok && picked(n0) === 'ج', `تطبيق قديم اختار (أ) بترتيبه القديم: يُشرح له اختياره (ج) في الترتيب الجديد (${picked(n0)})`);
await reset(); Q.groq.push({ $obj: WHY }); n0 = CALLS.length;
r = await call(A, { kind: 'why', id: 'OBL-003', sel: [0], cv: 831 });
ok(r.b.ok && picked(n0) === 'أ', `وتطبيق v8.31 يُشرح له ما اختار كما هو (${picked(n0)})`);
sqlRaw(`alter table public.qt_kb rename column o to o_off`);
await reset(); Q.groq.push({ $obj: WHY }); n0 = CALLS.length;
r = await call(A, { kind: 'why', id: 'OBL-003', sel: [1], cv: 824 });
sqlRaw(`alter table public.qt_kb rename column o_off to o`);
ok(r.b.ok && picked(n0) === 'ب', `وإن غاب عمود الترتيب القديم (هجرة v8.31 لم تُطبَّق): السؤال يُوجد ويُشرح الاختيار كما وصل (${picked(n0)})`);

if (fails.length) { console.log(`✗ ${fails.length} فشلاً`); process.exit(1); }
console.log('✓ TAHIRO AI v8.31: الموضوع دون رقم المادة (المرادفات، والبحث بالمعنى، وجسر البنك، والتحضير بالعبارة القانونية)');
