// v8.23 — مصادر TAHIRO AI السبعة بالترتيب الذي طلبه المؤلف، بشيفرة الدالة نفسها في Node وبدلاء المزوّدين كما في run-ai812.mjs:
//   • المرفقات بالترتيب: النصوص القانونية، فأسئلة البنك، فقرارات محكمة النقض، فالمعارف الفقهية الداخلية، فنقاشات «مجتمع القانونيين»؛
//     والتعليمات بالمصادر السبعة (ثم معرفة TAHIRO AI، ثم الإنترنت آخراً)
//   • «مجتمع القانونيين» مصدراً: منشور الصفحة العامة وحده يُرفق بمفتاحه [cm:…]، وقسم [[CM]] بين المكتبة والشرح، والمنشورات تحت الجواب
//     دون معرّف صاحبها؛ ولا قسم للمجتمع دون منشور مرفق، ولا يُحفظ جواب بُني على منشورات
//   • البحث الجديد يجد المادة بكلام الطالب (بالدارجة أيضاً)، والتحضير على قائمة قوانين مختصرة، وترجيح قوانينه لا حصرها
//   • التحية لا يُبحث لها في شيء ولا تحضير، والسؤال القانوني القصير ليس تحية (كان يُجاب بالنموذج الخفيف و350 رمزاً)، وما قال التحضير
//     إنه ليس سؤالاً قانونياً لا يُرفق له ما جاء به البحث بالكلمات وحدها
//   • الدالة الجديدة غائبة على الخادم (هجرة v8.23 لم تُطبَّق): البحث القديم مكانها، لا عطل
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
const A = 't-a823', B = 't-b823', C = 't-c823';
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



const PREPL = (laws = ['labour'], terms = ['فترة الاختبار', 'الأطر وأشباههم'], refs = []) => ({ $obj: { laws, terms, refs } });
const ANS = t => ({ $text: t });
const BASE = '[[LIB]]\nتحدد فترة الاختبار للأطر بثلاثة أشهر [labour:14].\n[[AI]]\nببساطة: ثلاثة أشهر للأطر.\n[[NEXT]]\nهل تجدد؟\nمتى يلزم الإخطار؟';
const pos = (s, re) => { const m = re.exec(s); return m ? m.index : -1; };

// ---------- 0) منشورات المجتمع للاختبار: عامة منشورة، وفي مجموعة خاصة، وقيد المراجعة ----------
const cmu = newUser(), cmu2 = newUser();
sqlRaw(`update auth.users set is_anonymous = false where id in ('${cmu}', '${cmu2}')`);
sqlRaw(`insert into qt_cm_users (uid, name, name_norm, eula_v) values ('${cmu}', 'سلمى823', 'سلمي823', qt_cm_eula_v()), ('${cmu2}', 'يوسف823', 'يوسف823', qt_cm_eula_v())`);
sqlRaw(`insert into qt_cm_groups (owner_id, name, name_norm, visibility, status) values ('${cmu2}', 'مجموعة الاختبار الخاصة', 'مجموعه الاختبار الخاصه', 'private', 'active')`);
const P1 = +sqlRaw(`insert into qt_cm_posts (uid, category, title, body, status, published_at) values ('${cmu}', 'discussion', 'فترة الاختبار للأطر في الممارسة',
  'لاحظت في التدريب أن بعض المشغلين يجددون فترة الاختبار للأطر مرتين، وهذا مخالف لأن التجديد مرة واحدة فقط. ما رأيكم في أثر التجديد الثاني على عقد الشغل؟', 'published', now()) returning id`).split('\n').pop();
const P2 = +sqlRaw(`insert into qt_cm_posts (uid, group_id, category, title, body, status, published_at) values ('${cmu2}', (select id from qt_cm_groups where name = 'مجموعة الاختبار الخاصة'), 'discussion',
  'فترة الاختبار للأطر في مجموعة خاصة', 'نقاش خاص عن تجديد فترة الاختبار للأطر داخل المجموعة الخاصة وحدها.', 'published', now()) returning id`).split('\n').pop();
const P3 = +sqlRaw(`insert into qt_cm_posts (uid, category, title, body, status) values ('${cmu2}', 'discussion', 'فترة الاختبار قيد المراجعة',
  'منشور عن تجديد فترة الاختبار للأطر لم تتم مراجعته بعد.', 'pending_review') returning id`).split('\n').pop();
const CMA = id => ANS(`[[LIB]]\nتحدد فترة الاختبار للأطر بثلاثة أشهر [labour:14].\n[[CM]]\nنبّه أحد الأعضاء إلى أن تجديد الاختبار مرتين مخالف [cm:${id}].\n[[AI]]\nالتجديد مرة واحدة فقط، وما زاد عليها لا يعتد به [cm:${id}].\n[[NEXT]]\nهل تجدد؟\nمتى يلزم الإخطار؟`);

// ---------- 1) المرفقات بالترتيب، والتعليمات بالمصادر السبعة ----------
await reset();
Q.groq.push(PREPL(['labour'], ['فترة الاختبار', 'تجديد فترة الاختبار', 'الأطر وأشباههم']), CMA(P1));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل يجوز تجديد فترة الاختبار للأطر أكثر من مرة؟', web: false, cv: 824 });   // v8.24: المجتمع لتطبيق يعرضه
let cs = chats(n0);
const U1 = userOf(cs[0] || { body: {} }), S1 = sysOf(cs[0] || { body: {} });
const pLaw = pos(U1, /النصوص القانونية \(من مكتبة/), pBank = pos(U1, /أسئلة من بنك/), pJu = pos(U1, /قرارات محكمة النقض من مكتبة التطبيق/),
      pDoc = pos(U1, /معارف فقهية داخلية/), pCm = pos(U1, /نقاشات من «مجتمع القانونيين»/), pUser = pos(U1, /<user>/);
ok(r.b.ok && cs.length === 1 && pLaw >= 0 && pBank > pLaw && pCm > pBank && pUser > pCm && (pJu < 0 || (pJu > pBank && pJu < pCm)) && (pDoc < 0 || (pDoc > pBank && pDoc < pCm)),
   `المرفقات بالترتيب: النصوص القانونية، فالبنك، فالقرارات، فالمعارف الداخلية، فالمجتمع، ثم سؤال المستخدم (${[pLaw, pBank, pJu, pDoc, pCm, pUser].join(',')})`);
ok(/مصادرك سبعة بهذا الترتيب/.test(S1) && /1\) النصوص القانونية في مكتبة التطبيق أولاً/.test(S1) && /2\) ثم أسئلة بنك التطبيق/.test(S1)
   && /3\) ثم قرارات محكمة النقض/.test(S1) && /4\) ثم «معارف فقهية داخلية»/.test(S1) && /5\) ثم نقاشات «مجتمع القانونيين»/.test(S1)
   && /6\) ثم معرفتك أنت/.test(S1) && /7\) ثم الإنترنت آخراً/.test(S1), 'التعليمات: المصادر السبعة بترتيب المؤلف');
ok(U1.includes(`[cm:${P1}]`) && U1.includes('يجددون فترة الاختبار للأطر مرتين') && !U1.includes(`[cm:${P2}]`) && !U1.includes(`[cm:${P3}]`)
   && !U1.includes('المجموعة الخاصة وحدها') && !U1.includes('لم تتم مراجعته'), 'منشور الصفحة العامة وحده يُرفق بمفتاحه (لا المجموعة الخاصة ولا قيد المراجعة)');
ok(!U1.includes('سلمى823') && !U1.includes(cmu) && !S1.includes('سلمى823'), 'ولا يصل إلى مزوّد الذكاء الاصطناعي اسم صاحبه ولا معرّفه');
ok(pos(U1, /^\[\[CM\]\] من «مجتمع القانونيين»/m) > pos(U1, /^\[\[LIB\]\] من مكتبة التطبيق/m) && pos(U1, /^\[\[LIB\]\] من مكتبة التطبيق/m) > 0
   && pos(U1, /^\[\[CM\]\] من «مجتمع القانونيين»/m) < pos(U1, /^\[\[AI\]\] شرح TAHIRO AI/m), 'صيغة الجواب: قسم المجتمع بين المكتبة والشرح');
ok(kinds(r.b.data) === 'lib,cm,ai' && r.b.data.guard === true && r.b.data.aiGuard === true, 'الأقسام بالترتيب (المكتبة، فالمجتمع، فالشرح)، ومفتاح المنشور ليس مادة لم يُتحقق منها: ' + kinds(r.b.data));
const CM1 = (r.b.data.community || [])[0] || {};
ok((r.b.data.community || []).length === 1 && CM1.id === P1 && CM1.name === 'سلمى823' && /فترة الاختبار للأطر/.test(CM1.title) && CM1.excerpt.length > 20
   && !('uid' in CM1) && !JSON.stringify(r.b.data.community).includes(cmu), 'المنشور تحت الجواب بعنوانه واسم صاحبه ومطلعه، دون معرّفه الداخلي');
ok(r.b.data.articles.some(a => a.key === 'labour:14'), 'والمادة تحت الجواب كما كان');
Q.groq.push(PREPL(['labour'], ['فترة الاختبار', 'تجديد فترة الاختبار', 'الأطر وأشباههم']), CMA(P1));
r = await call(A, { kind: 'chat', q: 'هل يجوز تجديد فترة الاختبار للأطر أكثر من مرة؟', web: false, cv: 824 });
ok(r.b.ok && !r.b.cached, 'جواب بُني على منشورات المجتمع لا يُحفظ (قد تُحذف أو تُخفى)');

// ---------- 2) لا قسم للمجتمع دون منشور، ولا منشور لا يخص السؤال ----------
Q.groq.push(PREPL(['family'], ['سقوط الحضانة', 'زواج الحاضنة']), ANS('[[LIB]]\nزواج الحاضنة الأم لا يسقط حضانتها في أحوال [family:175].\n[[CM]]\nقال الأعضاء كلاماً.\n[[AI]]\nشرح.\n[[NEXT]]\nسؤال؟\nآخر؟'));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'متى تسقط حضانة الأم إذا تزوجت؟', web: false, cv: 824 });
cs = chats(n0);
const U2 = userOf(cs[0] || { body: {} });
ok(r.b.ok && !/نقاشات من «مجتمع القانونيين»/.test(U2) && !/^\[cm:\d+\]/m.test(U2) && !/^\[\[CM\]\]/m.test(U2) && !kinds(r.b.data).includes('cm') && !(r.b.data.community || []).length,
   'سؤال لا منشور يخصه: لا مرفق من المجتمع ولا قسم له في الصيغة، والقسم الذي كتبه النموذج دونه يُحذف');

// ---------- 3) البحث الجديد بكلام الطالب، والتحضير على قائمة مختصرة وترجيح لا حصر ----------
Q.groq.push(PREPL(['labour'], ['الفصل التعسفي', 'التعويض عن الفصل']), ANS(BASE));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'واش المشغل يقدر يطرد الأجير بلا سبب ويحرمو من التعويض؟', web: false });
cs = chats(n0);
const prepCall = since(n0).find(c => /محرك تحضير بحث/.test(sysOf(c)));
const PU = userOf(prepCall || { body: {} }), lines = (PU.match(/^[a-z_]{2,40}: /gm) || []).length;
ok(r.b.ok && prepCall && lines >= 10 && lines <= 32 && /^labour: /m.test(PU) && /^doc: /m.test(PU) && /^family: /m.test(PU) && !/^water: /m.test(PU),
   `التحضير على قائمة مختصرة (${lines} قانوناً: قوانين البحث الأول والمدونات الأساسية، لا 230)`);
ok(/وإن لم يكن الكلام سؤالاً قانونياً/.test(PU), 'والتحضير يُسأل: أهو سؤال قانوني؟');
const U3 = userOf(cs[0] || { body: {} });
ok(/\[labour:\d+\]/.test(U3) && /(الفصل التعسفي|تعسفي|فصل)/.test(U3), 'سؤال بالدارجة: مواد مدونة الشغل في المرفق');
// الترجيح لا الحصر: تحضير يقترح قانوناً خاطئاً لا يُفرغ المرفق من المادة الصحيحة
Q.groq.push(PREPL(['water'], ['فترة الاختبار للأطر']), ANS(BASE));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'كم مدة فترة الاختبار للأطر وأشباههم؟', web: false });
ok(r.b.ok && /\[labour:14\]/.test(userOf(chats(n0)[0] || { body: {} })), 'تحضير يقترح قانوناً لا يحكم المسألة: المادة الصحيحة تبقى في المرفق (ترجيح لا حصر)');

// ---------- 4) التحية، والسؤال القصير، وما ليس سؤالاً قانونياً ----------
Q.groq.push(ANS('[[AI]]\nوعليكم السلام، كيف أساعدك؟'));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'السلام عليكم', web: false });
const g1 = since(n0);
ok(r.b.ok && g1.length === 1 && !g1.some(c => /محرك تحضير بحث/.test(sysOf(c))) && !/النصوص القانونية \(من مكتبة|لم يُعثر في مكتبة التطبيق|\[\[LIB\]\]/.test(userOf(g1[0]))
   && /هذه تحية أو مجاملة/.test(userOf(g1[0])) && g1[0].body.model === 'openai/gpt-oss-20b' && kinds(r.b.data) === 'ai', 'تحية: طلب واحد قصير بالمسار الخفيف، لا تحضير ولا بحث ولا مرفقات ولا صيغة الأقسام كلها');
Q.groq.push(ANS('[[AI]]\nالعفو.'));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'شكرا جزيلا 🙏', web: false });
ok(r.b.ok && since(n0).length === 1, 'والشكر كذلك');
Q.groq.push(PREPL(['family'], ['الحضانة', 'سقوط الحضانة']), ANS('[[LIB]]\nالحضانة للأم ثم للأب [family:171].\n[[AI]]\nشرح.\n[[NEXT]]\nسؤال؟\nآخر؟'));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'حضانة الأم؟', web: false });
const m4 = since(n0).filter(c => !/محرك تحضير بحث/.test(sysOf(c)));
ok(r.b.ok && m4.length === 1 && m4[0].body.model === 'openai/gpt-oss-120b' && /\[family:\d+\]/.test(userOf(m4[0])) && (m4[0].body.max_tokens || m4[0].body.max_completion_tokens || 0) > 600,
   'سؤال قانوني قصير (11 حرفاً): المسار الأقوى بنصوص الأسرة، لا مسار التحية الخفيف (كان كذلك حين لم يجد البحث القديم مادة)');
Q.groq.push(PREPL([], [], []), ANS('[[AI]]\nهذا خارج القانون المغربي، اسألني عن القانون.'));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما هي وصفة الكسكس المغربي بالخضر؟', web: false });
const m5 = since(n0).filter(c => !/محرك تحضير بحث/.test(sysOf(c)));
ok(r.b.ok && m5.length === 1 && /لم يُعثر في مكتبة التطبيق على مواد/.test(userOf(m5[0])) && !/^\[[a-z_]+:[^\]]+\] /m.test(userOf(m5[0])) && !/أسئلة من بنك/.test(userOf(m5[0]))
   && m5[0].body.model === 'openai/gpt-oss-20b',
   'ليس سؤالاً قانونياً (بحكم التحضير): لا يُرفق ما جاء به البحث بالكلمات، والمسار الخفيف');

// ---------- 5) الدالة الجديدة غائبة على الخادم: البحث القديم مكانها ----------
sqlRaw(`alter function public.qt_law_find(text,int,text[],text[]) rename to qt_law_find_off; alter function public.qt_kb_find(text,int,text) rename to qt_kb_find_off`);
Q.groq.push(PREPL(['labour'], ['فترة الاختبار', 'الأطر']), ANS(BASE));
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما مدة فترة الاختبار بالنسبة للأطر في مدونة الشغل؟', web: false, fresh: true }).catch(e => ({ b: { ok: false, e: String(e) } }));
sqlRaw(`alter function public.qt_law_find_off(text,int,text[],text[]) rename to qt_law_find; alter function public.qt_kb_find_off(text,int,text) rename to qt_kb_find`);
ok(r.b.ok && /\[labour:\d+\]/.test(userOf(chats(n0)[0] || { body: {} })), 'هجرة v8.23 غائبة: البحث القديم مكان الجديد، والجواب يأتي بمواده');
ok(/const VC = "c1[3-9]"/.test(SRC), 'أجوبة الدردشة المحفوظة قبل v8.23 لا تُعاد (c13 فما بعدها)');

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.23 (المصادر السبعة والمجتمع والبحث الجديد): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
