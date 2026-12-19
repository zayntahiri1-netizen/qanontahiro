// v8.11 — قرارات محكمة النقض (المجلس الأعلى سابقاً) في TAHIRO AI، بشيفرة الدالة نفسها في Node وبدلاء المزوّدين كما في run-ai810.mjs:
//   • القرار الذي يخص السؤال (أو سمّاه المستخدم برقمه، بالعربية أو الفرنسية أو الإنجليزية) يُرفق بالطلب من مكتبة القرارات، ويظهر تحت الجواب بمعرّفه في التطبيق
//   • لا قرار من الخيال: كل رقم قرار أو مفتاح [ju:…] في قسمي المكتبة والشرح يُتحقق منه، وإلا أعيد الجواب مرة دونه ثم عُلِّم
//   • مكتبة القرارات غائبة على الخادم: يُجاب دونها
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
const A = 't-a811', B = 't-b811', C = 't-c811';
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


// ---------- 1) قرارات محكمة النقض في سياق الجواب، والتعليمات ----------
await reset();
const QJ = 'ما أجل تقادم دعوى التعويض عن الطرد التعسفي في الشغل؟';
const J925 = sql(`select id from qt_juris where num = '925' and date = '1982-11-29'`).split('\n').pop();
const PREPJ = { $obj: { laws: ['labour'], terms: ['التقادم', 'الطرد التعسفي'], refs: [] } };
Q.groq.push(PREPJ, { $text: `[[LIB]]\nقرر المجلس الأعلى في القرار عدد 925 بتاريخ 29 نونبر 1982 أن دعاوى العمال للتعويض عن الطرد لا تتقادم بسنة واحدة [ju:${J925}].\n[[AI]]\nببساطة: الأجل القصير لا يسري على هذه الدعوى.\nسؤال: ما الدعوى التي لا تتقادم بسنة؟\n[[NEXT]]\nما أجل التقادم إذن؟\nمتى يبدأ؟` });
let n0j = CALLS.length; r = await call(A, { kind: 'chat', q: QJ, web: false });
let cj = chats(n0j);
const SJ = sysOf(cj[0] || { body: {} }), UJ = userOf(cj[0] || { body: {} });
ok(!!J925 && r.b.ok && cj.length === 1 && /قرارات محكمة النقض من مكتبة التطبيق/.test(UJ) && UJ.includes(`[ju:${J925}]`) && /المجلس الأعلى — القرار عدد 925 بتاريخ 1982-11-29/.test(UJ)
   && /القاعدة: /.test(UJ), 'القرار الذي يخص السؤال يُرفق بالطلب من مكتبة القرارات: بمفتاحه ومحكمته ورقمه وتاريخه وقاعدته');
ok(/نصوص القوانين وقرارات محكمة النقض وأسئلة البنك المرفقة هي الأصل/.test(SJ) && /ولا تذكر قراراً لمحكمة النقض أو للمجلس الأعلى برقمه أو تاريخه إلا إن كان من القرارات المرفقة أو ذكره المستخدم/.test(SJ)
   && /اتجاهاً قضائياً عاماً دون رقم ولا تاريخ/.test(SJ) && /\[ju:20210512-821-1\]/.test(UJ), 'التعليمات: القرارات من الطبقة الأولى، ولا رقم قرار إلا من المرفق أو كلام المستخدم، وصيغة الاستشهاد بالمفتاح');
const R0 = (r.b.data.rulings || [])[0] || {};
ok(r.b.data.guard === true && r.b.data.aiGuard === true && R0.id === J925 && R0.court === 0 && R0.num === '925' && R0.date === '1982-11-29' && /تتقادم/.test(R0.principle),
   'القرار المستشهد به يظهر تحت الجواب (المعرّف نفسه في مكتبة التطبيق)، ولا تنبيه');

// ---------- 2) لا قرار من الخيال ----------
const BADJ = { $text: '[[LIB]]\nلا مادة صريحة في المرفق.\n[[AI]]\nوقد قضت محكمة النقض في القرار عدد 99999 الصادر سنة 2020 بأن الأجل سنتان.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' };
Q.groq.push(PREPJ, BADJ);
n0j = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل تتقادم دعوى الأجير المطرود تعسفيا بسنة؟', web: false });
cj = chats(n0j);
ok(r.b.ok && cj.length === 2 && /«القرار عدد 99999 \(2020\)»/.test(userOf(cj[1])) && /أعد الجواب كاملاً دونه/.test(userOf(cj[1])) && r.b.data.aiGuard === true
   && !/99999/.test(JSON.stringify(r.b.data.blocks)), 'رقم قرار مخترع (99999): يُعاد الجواب مرة بتنبيه يسمّيه، والإعادة السليمة هي الجواب');
Q.groq.push(PREPJ, BADJ, BADJ);
n0j = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما أجل تقادم دعوى الأجير المطرود تعسفيا؟', web: false });
ok(r.b.ok && chats(n0j).length === 2 && r.b.data.aiGuard === false && !(r.b.data.rulings || []).length, 'وإن تكرر: يُعلَّم قسم الشرح (aiGuard=false) ولا يُعرض قرار');
n0j = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما أجل تقادم دعوى الأجير المطرود تعسفيا؟', web: false });
ok(r.b.ok && !r.b.cached && since(n0j).length > 0, 'والجواب المعلَّم لا يُحفظ في الذاكرة');
Q.groq.push(PREPJ, { $text: '[[LIB]]\nالمرفق لا يجيب.\n[[AI]]\nانظر [ju:20200101-77777] في الموضوع.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' },
            { $text: '[[LIB]]\nالمرفق لا يجيب.\n[[AI]]\nلا أعرف هذا يقيناً.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0j = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل من اجتهاد في تقادم دعوى الطرد؟', web: false });
cj = chats(n0j);
ok(r.b.ok && cj.length === 2 && /«\[ju:20200101-77777\]»/.test(userOf(cj[1])) && r.b.data.aiGuard === true, 'مفتاح قرار مخترع [ju:…] يُعامل مثل الرقم المخترع: إعادة بتنبيه يسمّيه');

// ---------- 3) قرار حقيقي في المكتبة لم يُرفق، وقرار سمّاه المستخدم ----------
const J433 = sql(`select id from qt_juris where num = '433' and date = '2010-09-21'`).split('\n').pop();
Q.groq.push(PREPJ, { $text: '[[LIB]]\nالمرفق لا يخص المتعة.\n[[AI]]\nوفي القرار عدد 433 الصادر سنة 2010 أن المطلقة للشقاق لا تستحق المتعة.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0j = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل تأخذ المطلقة المتعة في الطرد التعسفي؟', web: false });
ok(!!J433 && r.b.ok && chats(n0j).length === 1 && r.b.data.aiGuard === true && (r.b.data.rulings || []).some(x => x.id === J433 && /المتعة/.test(x.title + x.principle)),
   'رقم قرار حقيقي لم يُرفق (433 سنة 2010) يُتحقق منه في مكتبة القرارات دون إعادة، ويظهر تحت الجواب');
const J821 = sql(`select id from qt_juris where num = '821/1' and date = '2021-05-12'`).split('\n').pop();
Q.groq.push({ $obj: { laws: ['penal_proc'], terms: ['إدماج العقوبات'], refs: [] } }, { $text: '[[LIB]]\nيتعلق القرار بإدماج العقوبات.\n[[AI]]\nشرح.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0j = CALLS.length; r = await call(A, { kind: 'chat', q: 'اشرح لي قرار محكمة النقض عدد 821/1 الصادر بتاريخ 12 ماي 2021: ما القاعدة التي قررها؟', web: false });
cj = chats(n0j);
const UJ2 = userOf(cj[0] || { body: {} });
ok(!!J821 && r.b.ok && UJ2.indexOf('[ju:') === UJ2.indexOf(`[ju:${J821}]`) && UJ2.includes(`[ju:${J821}]`) && (r.b.data.rulings || [])[0]?.id === J821,
   'القرار الذي سمّاه المستخدم برقمه وتاريخه يُجلب أولاً ويُرفق، ويظهر تحت الجواب ولو لم يذكره الجواب برقمه');
// «1/821» كما يكتبه بعض الطلبة = «821/1»
Q.groq.push({ $obj: { laws: [], terms: ['إدماج العقوبات'], refs: [] } }, { $text: '[[LIB]]\nالقرار في المرفق.\n[[AI]]\nشرح.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
r = await call(A, { kind: 'chat', q: 'ما الذي قرره القرار عدد 1/821 سنة 2021؟', web: false });
ok(r.b.ok && (r.b.data.rulings || [])[0]?.id === J821, '«1/821» و«821/1» سواء (الرقم ثم القسم)');

// وبلغة التطبيق: زر «اسأل TAHIRO AI عن هذا القرار» بالفرنسية والإنجليزية
Q.groq.push({ $obj: { laws: [], terms: ['cumul des peines'], refs: [] } }, { $text: '[[LIB]]\nL’arrêt est joint.\n[[AI]]\nExplication.\n[[NEXT]]\nQuestion ?\nAutre question ?' });
r = await call(A, { kind: 'chat', q: 'Explique-moi l’arrêt de la Cour de cassation n° 821/1 du 12 mai 2021 : quel principe pose-t-il ?', web: false, lang: 'fr' });
ok(r.b.ok && (r.b.data.rulings || [])[0]?.id === J821, 'بالفرنسية: «l’arrêt … n° 821/1 du 12 mai 2021» يجلب القرار نفسه');
Q.groq.push({ $obj: { laws: [], terms: ['merger of sentences'], refs: [] } }, { $text: '[[LIB]]\nThe ruling is attached.\n[[AI]]\nExplanation.\n[[NEXT]]\nQuestion?\nAnother?' });
r = await call(A, { kind: 'chat', q: 'Explain ruling no. 821/1 of the Court of Cassation dated 12 May 2021: what holding did it set?', web: false, lang: 'en' });
ok(r.b.ok && (r.b.data.rulings || [])[0]?.id === J821, 'وبالإنجليزية: «ruling no. 821/1 … 2021»');
Q.groq.push({ $obj: { laws: [], terms: ['prescription'], refs: [] } }, { $text: '[[LIB]]\nRien de précis.\n[[AI]]\nSelon l’arrêt n° 88888 de 2015, le délai est de deux ans.\n[[NEXT]]\nQuestion ?\nAutre ?' },
            { $text: '[[LIB]]\nRien de précis.\n[[AI]]\nJe ne le sais pas avec certitude.\n[[NEXT]]\nQuestion ?\nAutre ?' });
n0j = CALLS.length; r = await call(A, { kind: 'chat', q: 'Quel est le délai de prescription de l’action du salarié licencié ?', web: false, lang: 'fr' });
ok(r.b.ok && chats(n0j).length === 2 && /«القرار عدد 88888 \(2015\)»/.test(userOf(chats(n0j)[1])) && r.b.data.aiGuard === true, 'ورقم قرار مخترع في جواب بالفرنسية يُكشف كذلك');

// ---------- 4) مكتبة القرارات غائبة: لا قرار ولا عطل ----------
sqlRaw(`alter table public.qt_juris rename to qt_juris_off`);
Q.groq.push(PREPJ, { $text: '[[LIB]]\nجواب.\n[[AI]]\nشرح.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
r = await call(A, { kind: 'chat', q: 'ما أجل تقادم دعوى الطرد التعسفي للأجير؟', web: false }).catch(e => ({ b: { ok: false, e: String(e) } }));
sqlRaw(`alter table public.qt_juris_off rename to qt_juris`);
ok(r.b.ok && !(r.b.data.rulings || []).length, 'مكتبة القرارات غائبة على الخادم (هجرة لم تُطبَّق): يُجاب دونها، لا عطل');

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.11 (قرارات محكمة النقض): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
