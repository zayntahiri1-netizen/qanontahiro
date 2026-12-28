// v8.24 — المحادثة المتصلة في TAHIRO AI، بشيفرة الدالة نفسها في Node وبدلاء المزوّدين كما في run-ai823.mjs:
//   • ما شكاه المؤلف: قصة طويلة عن خروف والفصل 573 من ق.ل.ع، ثم «اعطني الخلاصة» فخرج الجواب إلى مواد من المسطرة المدنية. الآن الطلب على ما
//     سبق (تلخيص، خلاصة، تبسيط، مثال، ترجمة، جدول، أسئلة) يُنفَّذ على المحادثة نفسها ومصادر جوابها السابق (مفاتيحها من التطبيق) دون بحث
//     جديد ولا إنترنت ولا مجتمع؛ والقصة تصل كاملة (كانت تُقطع عند 600 حرف فيضيع منها الحكم)
//   • المتابعة («وهل يمكن تجديدها؟») يُبحث لها بالسؤال السابق كاملاً ومعه الجديد، ومصادر الجواب السابق أولاً؛ والسؤال المستقل الطويل
//     بلا سياق كما كان (فيُحفظ جوابه ويُعاد)؛ والشكر في أثناء المحادثة ردّ قصير، و«نعم» متابعة لا تحية
//   • التطبيق القديم الذي لا يرسل مصادره: «لخص» يُبحث له بالسؤال السابق لا بكلمة «لخص»
//   • «مجتمع القانونيين» مصدراً للتطبيق الذي يعرض قسمه وحده (cv ≥ 824)، فلا يرى التطبيق القديم مفتاحاً لا يفهمه
//   • السياق: آخر ثلاث مبادلات، السؤال حتى 1500 حرف والجواب حتى 2000، وفي حدود 7000 حرف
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

// ---------- الجلسات ----------
const newUser = () => sqlRaw(`insert into auth.users(id) values (gen_random_uuid()) returning id`).split('\n').pop();
const A = 't-a824', B = 't-b824', C = 't-c824';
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


const STORY = 'مات الخروف في ليلته وضاع الثمن لأن القانون لا ينتظر المتأخرين. في قصة قانونية طريفة وموجعة جرت أطوارها بالمحكمة الابتدائية بالجديدة، اشترى المواطن خروفا بمبلغ 5900 درهم من البائع، لكن الفرحة لم تكتمل، إذ نفق الخروف في نفس الليلة متأثرا بمرض في المثانة، فطالب المشتري عبر دفاعه باسترجاع الثمن جبرا للضرر. أمام المحكمة برز جهد الدفاع في إثبات الواقعة عبر إشهادات مرفقة، لكن سيف الزمن القانوني كان أسرع وأقسى، إذ تبين من أوراق الملف أن التسليم تم بتاريخ 22 ماي بينما لم ترفع الدعوى إلا يوم 15 يوليوز. وبحسم قضائي طبقا لمقتضيات الفصل 573 من قانون الالتزامات والعقود الذي يسقط حق المشتري في ضمان عيوب الحيوانات إذا لم يرفع دعواه داخل أجل ثلاثين يوما من التسليم، قبلت المحكمة الدعوى شكلا ورفضتها موضوعا مع تحميل رافعها الصائر، في درس بليغ مفاده أن الحق قد يكون واضحا كالشمس لكن التهاون في الآجال قد يدفنه مثلما دفن مع الخروف في ليلته.';
const A573 = '[[LIB]]\nتسقط دعوى ضمان عيوب الحيوانات إن لم ترفع خلال 30 يوما بعد التسليم [doc:573].\n[[AI]]\nببساطة: رفعت الدعوى بعد 54 يوما من التسليم فسقطت.\n[[NEXT]]\nمتى يبدأ الأجل؟\nهل يقطع الإنذار الأجل؟';
const SUM = '[[AI]]\nالخلاصة: أجل دعوى ضمان عيوب الحيوانات ثلاثون يوما من التسليم [doc:573]، فالدعوى المرفوعة بعده تسقط ولو ثبت العيب.\n[[NEXT]]\nمتى يبدأ الأجل؟\nهل يقطع الإنذار الأجل؟';
const plain = d => d.blocks.map(x => x.t).join('\n');
const keysIn = s => [...s.matchAll(/^\[([a-z_]+:[^\]\s]+)\]/gm)].map(m => m[1]);
const msgs = c => c.body.messages || [];
const lastUser = c => { const m = msgs(c).filter(x => x.role === 'user'); return m.length ? m[m.length - 1].content : ''; };
const mt = c => c.body.max_tokens || c.body.max_completion_tokens || 0;
const preps = n => since(n).filter(c => /محرك تحضير بحث/.test(sysOf(c)));
const mains = n => since(n).filter(c => c.p !== 'tavily' && !/محرك تحضير بحث/.test(sysOf(c)));
const SEARCH = ['qt_law_find', 'qt_kb_find', 'qt_juris_find', 'qt_doc_find', 'qt_cm_find', 'qt_law_search', 'qt_kb_search', 'qt_juris_search', 'qt_doc_search',
                'qt_law_hunt', 'qt_kb_hunt', 'qt_expand'];   // v8.31: البحث بالمعنى ومرادفاته
let r0;

// منشور عام في «مجتمع القانونيين» عن تجديد فترة الاختبار
const cmu = newUser();
sqlRaw(`update auth.users set is_anonymous = false where id = '${cmu}'`);
sqlRaw(`insert into qt_cm_users (uid, name, name_norm, eula_v) values ('${cmu}', 'سلمى824', 'سلمي824', qt_cm_eula_v())`);
const P1 = +sqlRaw(`insert into qt_cm_posts (uid, category, title, body, status, published_at) values ('${cmu}', 'discussion', 'فترة الاختبار للأطر في الممارسة',
  'لاحظت في التدريب أن بعض المشغلين يجددون فترة الاختبار للأطر مرتين، وهذا مخالف لأن التجديد مرة واحدة فقط. ما رأيكم في أثر التجديد الثاني على عقد الشغل؟', 'published', now()) returning id`).split('\n').pop();
const CMA = id => ANS(`[[LIB]]\nتحدد فترة الاختبار للأطر بثلاثة أشهر [labour:14].\n[[CM]]\nنبّه أحد الأعضاء إلى أن تجديد الاختبار مرتين مخالف [cm:${id}].\n[[AI]]\nالتجديد مرة واحدة فقط [cm:${id}].\n[[NEXT]]\nهل تجدد؟\nمتى يلزم الإخطار؟`);

// ---------- 1) ما شكاه المؤلف: القصة ثم «اعطني الخلاصة» ----------
await reset();
Q.groq.push(PREPL(['doc'], ['ضمان عيوب الحيوانات', 'أجل دعوى الضمان', 'سقوط دعوى الضمان'], [{ slug: 'doc', n: '573' }]), ANS(A573));
r0 = await call(A, { kind: 'chat', q: STORY, web: false, cv: 824 }, ADM);
ok(r0.b.ok && r0.b.dbg && r0.b.dbg.turn === 'new' && r0.b.data.articles.some(a => a.key === 'doc:573'), 'القصة: سؤال جديد، والفصل 573 تحت الجواب');
const H1 = [{ r: 'u', t: STORY }, { r: 'a', t: plain(r0.b.data) }], CTX1 = { a: r0.b.data.articles.map(a => a.key), j: [] };
Q.groq.push(ANS(SUM));
n0 = CALLS.length; let rp = RPC.length;
r = await call(A, { kind: 'chat', q: 'اعطني الخلاصة', web: false, cv: 824, hist: H1, ctx: CTX1 }, ADM);
let ms = mains(n0), c = ms[0] || { body: {} }, U = lastUser(c);
ok(r.b.ok && r.b.dbg.turn === 'meta', '«اعطني الخلاصة»: طلب على ما سبق (meta)');
ok(!preps(n0).length && ms.length === 1 && !RPC.slice(rp).some(f => SEARCH.includes(f)) && RPC.slice(rp).includes('qt_law_get'),
   'لا تحضير ولا بحث جديد (لا qt_law_find ولا المجتمع ولا المكتبة الخاصة)، بل مصادر الجواب السابق بمفاتيحها (qt_law_get)');
ok(keysIn(U).length === 1 && keysIn(U)[0] === 'doc:573' && /الحيوانات خلال 30 يوما بعد التسليم/.test(U) && !/\[civil_proc:/.test(U),
   'المرفق: الفصل 573 وحده بنصه، لا مواد المسطرة المدنية (' + keysIn(U).join(',') + ')');
const HU = msgs(c).filter(x => x.role === 'user'), HA = msgs(c).filter(x => x.role === 'assistant');
ok(msgs(c).length === 4 && HU.length === 2 && HA.length === 1 && /الفصل 573/.test(HU[0].content) && /التهاون في الآجال قد يدفنه/.test(HU[0].content) && HU[0].content.length > 800,
   `والقصة كاملة في المحادثة (${HU[0] ? HU[0].content.length : 0} حرفاً، وآخرها بعد الحرف 600 الذي كانت تُقطع عنده)، ثم الجواب السابق`);
ok(/طلب المستخدم الآن على ما سبق في هذه المحادثة/.test(U) && /هذا طلب على ما سبق في المحادثة لا سؤال جديد/.test(U) && /لا تكتب قسم \[\[WEB\]\] ولا \[\[OFF\]\] ولا \[\[CM\]\]/.test(U),
   'وصيغة الطلب على ما سبق: على موضوع المحادثة وجوابها السابق وحدهما، دون إنترنت ولا مجتمع');
ok(/المحادثة متصلة/.test(sysOf(c)) && /حاوره نقاشاً حياً لا أجوبة منفصلة/.test(sysOf(c)) && /فطبّق طلبه على موضوع المحادثة وجوابك السابق نفسيهما/.test(sysOf(c)),
   'والتعليمات: المحادثة متصلة، ونقاش حي، والتلخيص على موضوعها لا على غيره');
ok(c.body.model === 'openai/gpt-oss-120b' && mt(c) === 800 + 320 + 400, `النموذج الأقوى، وسقف الطلب على ما سبق 800 رمز ومعها هامش التفكير (${mt(c)})`);
ok(kinds(r.b.data) === 'ai' && r.b.data.aiGuard === true && r.b.data.articles.some(a => a.key === 'doc:573'), 'والجواب: الخلاصة بمفتاح الفصل 573 المتحقق منه، والفصل تحته');

// والإنترنت مفعّل: لا بحث فيه للطلب على ما سبق، ويُبحث للمتابعة
delete ENV.QT_AI_WEB_FREE; ENV.TAVILY_API_KEY = 'tvly-dev-824'; await reset();
Q.groq.push(ANS(SUM));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'لخص لي ما سبق', cv: 824, hist: H1, ctx: CTX1 }, ADM);
ok(r.b.ok && r.b.dbg.turn === 'meta' && !since(n0).some(c => c.p === 'tavily') && r.b.dbg.web === 0, 'والإنترنت مفعّل: «لخص لي ما سبق» دون بحث في الإنترنت');
Q.groq.push(PREPL(['doc'], ['أجل دعوى الضمان', 'الإنذار'], []), ANS(A573));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'وهل يقطع الإنذار هذا الأجل؟', cv: 824, hist: H1, ctx: CTX1 }, ADM);
ok(r.b.ok && r.b.dbg.turn === 'follow' && since(n0).some(c => c.p === 'tavily'), 'ومتابعة في الواقعة نفسها يُبحث لها في الإنترنت كما كان');
const tq = (since(n0).find(c => c.p === 'tavily') || { body: {} }).body.query || '';
ok(tq.length > 0, 'بحث الإنترنت: ' + tq.slice(0, 80));
ENV.QT_AI_WEB_FREE = 'off'; delete ENV.TAVILY_API_KEY; await reset();

// ---------- 2) المتابعة: السؤال السابق ومصادره ----------
const LQ = 'كم مدة فترة الاختبار للأطر وأشباههم في مدونة الشغل؟';
Q.groq.push(PREPL(['labour'], ['فترة الاختبار', 'الأطر وأشباههم'], [{ slug: 'labour', n: '14' }]), ANS(BASE));
r0 = await call(A, { kind: 'chat', q: LQ, web: false }, ADM);
const H2 = [{ r: 'u', t: LQ }, { r: 'a', t: plain(r0.b.data) }], CTX2 = { a: ['labour:14'], j: [] };
Q.groq.push(PREPL(['labour'], ['تجديد فترة الاختبار'], []), ANS('[[LIB]]\nتجدد فترة الاختبار مرة واحدة [labour:14].\n[[AI]]\nمرة واحدة فقط.\n[[NEXT]]\nما أثر التجديد الثاني؟\nمتى يلزم الإخطار؟'));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'وهل يمكن تجديدها؟', web: false, hist: H2, ctx: CTX2 }, ADM);
const PU2 = userOf(preps(n0)[0] || { body: {} }); c = mains(n0)[0] || { body: {} }; U = lastUser(c);
ok(r.b.ok && r.b.dbg.turn === 'follow' && PU2.includes(LQ) && PU2.includes('وهل يمكن تجديدها'), 'متابعة: يُبحث لها بالسؤال السابق كاملاً ومعه الجديد');
ok(keysIn(U)[0] === 'labour:14' && /رسالة المستخدم الجديدة في المحادثة نفسها/.test(U) && msgs(c).filter(x => x.role === 'user')[0].content.includes('فترة الاختبار للأطر'),
   'ومصادر الجواب السابق أولاً في المرفق، والمحادثة قبلها (' + keysIn(U).slice(0, 3).join(',') + ')');

// ---------- 3) سؤال مستقل طويل في أثناء المحادثة: بلا سياق، ويُحفظ جوابه ----------
const NQ = 'أريد أن أعرف بالتفصيل ما هي مدة فترة الاختبار بالنسبة للأطر وأشباههم وللمستخدمين وللعمال في عقد الشغل غير المحدد المدة حسب مدونة الشغل المغربية';
Q.groq.push(PREPL(['labour'], ['فترة الاختبار', 'الأطر وأشباههم'], [{ slug: 'labour', n: '14' }]), ANS(BASE));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: NQ, web: false, hist: H2, ctx: CTX2 }, ADM);
c = mains(n0)[0] || { body: {} };
ok(r.b.ok && r.b.dbg.turn === 'new' && msgs(c).length === 2 && !lastUser(c).includes('رسالة المستخدم الجديدة') && !r.b.cached, 'سؤال مستقل طويل: جديد، بلا سياق المحادثة');
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: NQ, web: false, hist: [{ r: 'u', t: 'سؤال آخر سابق عن الكراء' }, { r: 'a', t: 'جواب عن الكراء.' }] }, ADM);
ok(r.b.ok && r.b.cached === true && !since(n0).length, 'ويُعاد جوابه المحفوظ ولو جاء في محادثة أخرى');

// ---------- 4) الشكر في أثناء المحادثة، و«نعم» ----------
Q.groq.push(ANS('[[AI]]\nالعفو، بالتوفيق.\n[[NEXT]]\nسؤال؟\nآخر؟'));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'شكرا جزيلا', web: false, hist: H2, ctx: CTX2 }, ADM);
ok(r.b.ok && since(n0).length === 1 && since(n0)[0].body.model === 'openai/gpt-oss-20b' && /هذه تحية أو مجاملة/.test(lastUser(since(n0)[0])),
   'الشكر في أثناء المحادثة: ردّ قصير بالمسار الخفيف، دون بحث');
Q.groq.push(PREPL(['labour'], ['تجديد فترة الاختبار'], []), ANS(BASE));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'نعم', web: false, hist: [...H2.slice(0, 1), { r: 'a', t: 'تحدد بثلاثة أشهر. هل تريد أن أشرح لك أثر تجديدها؟' }], ctx: CTX2 }, ADM);
ok(r.b.ok && r.b.dbg.turn === 'follow' && preps(n0).length === 1 && (mains(n0)[0] || { body: {} }).body.model === 'openai/gpt-oss-120b',
   '«نعم» جواباً عن سؤال سبق: متابعة بالمسار الأقوى، لا تحية');

// ---------- 5) تطبيق قديم لا يرسل مصادره ولا نسخته ----------
Q.groq.push(PREPL(['doc'], ['ضمان عيوب الحيوانات', 'أجل دعوى الضمان'], [{ slug: 'doc', n: '573' }]), ANS(SUM));
n0 = CALLS.length; rp = RPC.length;
r = await call(A, { kind: 'chat', q: 'اعطني الخلاصة', web: false, hist: [{ r: 'u', t: STORY.slice(0, 800) }, { r: 'a', t: plain(r0.b.data) }] }, ADM);
const PU5 = userOf(preps(n0)[0] || { body: {} }); U = lastUser(mains(n0)[0] || { body: {} });
ok(r.b.ok && r.b.dbg.turn === 'meta' && PU5.includes('الفصل 573 من قانون الالتزامات والعقود') && !/^اعطني الخلاصة$/m.test(PU5.split('\n').slice(-3).join('\n')),
   'تطبيق قديم دون مصادر: «اعطني الخلاصة» يُبحث لها بالسؤال السابق (القصة) لا بكلمتها');
ok(/هذا طلب على ما سبق في المحادثة لا سؤال جديد/.test(U) && !RPC.slice(rp).includes('qt_cm_find') && !RPC.slice(rp).includes('qt_doc_find') && !/أسئلة من بنك/.test(U),
   'وبصيغة الطلب على ما سبق، دون المجتمع ولا المكتبة الخاصة ولا أسئلة البنك');

// ---------- 6) «مجتمع القانونيين» للتطبيق الذي يعرضه وحده ----------
const CQ = 'هل يجوز تجديد فترة الاختبار للأطر أكثر من مرة؟';
Q.groq.push(PREPL(['labour'], ['فترة الاختبار', 'تجديد فترة الاختبار', 'الأطر وأشباههم']), CMA(P1));
n0 = CALLS.length; rp = RPC.length;
r = await call(A, { kind: 'chat', q: CQ, web: false, cv: 824 }, ADM);
ok(r.b.ok && lastUser(mains(n0)[0] || { body: {} }).includes(`[cm:${P1}]`) && (r.b.data.community || []).length === 1 && RPC.slice(rp).includes('qt_cm_find'),
   'التطبيق 8.24 (cv = 824): منشور المجتمع مرفق، وقسمه في الجواب');
Q.groq.push(PREPL(['labour'], ['فترة الاختبار', 'تجديد فترة الاختبار', 'الأطر وأشباههم']), ANS(BASE));
n0 = CALLS.length; rp = RPC.length;
r = await call(A, { kind: 'chat', q: CQ, web: false }, ADM);
ok(r.b.ok && !/\[cm:\d+\]/.test(lastUser(mains(n0)[0] || { body: {} })) && !(r.b.data.community || []).length && !RPC.slice(rp).includes('qt_cm_find') && r.b.dbg.cm === 0,
   'تطبيق قديم (دون cv): لا يُبحث في المجتمع ولا يُرفق منه شيء، فلا يرى مفتاحاً لا يعرضه');

// ---------- 7) حدود السياق ----------
const fill = (tag, n) => { let s = tag + ' '; while (s.length < n - 12) s += 'نص للتجربة في فترة الاختبار '; return (s + ' نهاية-' + tag).slice(-n); };
Q.groq.push(PREPL(['labour'], ['الأجراء'], []), ANS(BASE));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'وماذا عن الأجراء؟', web: false, hist: [{ r: 'u', t: fill('س1', 1400) }, { r: 'a', t: fill('ج1', 1900) }] }, ADM);
c = mains(n0)[0] || { body: {} };
ok(msgs(c)[1] && msgs(c)[1].content.includes('نهاية-س1') && msgs(c)[2] && msgs(c)[2].content.includes('نهاية-ج1') && msgs(c)[1].content.length >= 1390,
   `سؤال من 1400 حرف وجواب من 1900 يصلان كاملين (${(msgs(c)[1] || {}).content?.length}، ${(msgs(c)[2] || {}).content?.length})`);
Q.groq.push(PREPL(['labour'], ['الأجراء'], []), ANS(BASE));
n0 = CALLS.length;
r = await call(A, { kind: 'chat', q: 'وماذا عن الأجراء؟', web: false, hist: [{ r: 'u', t: fill('س2', 3000) }, { r: 'a', t: fill('ج2', 4000) }] }, ADM);
c = mains(n0)[0] || { body: {} };
ok(msgs(c)[1] && msgs(c)[1].content.length <= 1501 && msgs(c)[2].content.length <= 2001, `وما زاد يُقطع (1500 و2000): ${(msgs(c)[1] || {}).content?.length}، ${(msgs(c)[2] || {}).content?.length}`);
Q.groq.push(PREPL(['labour'], ['الأجراء'], []), ANS(BASE));
n0 = CALLS.length;
const H7 = []; for (let i = 1; i <= 4; i++) H7.push({ r: 'u', t: fill('ق' + i, 1200) }, { r: 'a', t: fill('ر' + i, 1800) });
r = await call(A, { kind: 'chat', q: 'وماذا عن الأجراء؟', web: false, hist: H7 }, ADM);
c = mains(n0)[0] || { body: {} };
const all = msgs(c).map(x => x.content).join('\n');
ok(msgs(c).length === 6 && all.includes('نهاية-ق4') && all.includes('نهاية-ق3') && !all.includes('نهاية-ق2') && !all.includes('نهاية-ق1'),
   `أربع مبادلات طويلة: آخر مبادلتين في حدود 7000 حرف (${msgs(c).length - 2} رسائل)`);

// ---------- 8) أنواع الرسائل (التعبير نفسه من شيفرة الدالة) ----------
const ia = SRC.indexOf('const RE_META = '), ib = SRC.indexOf('"i");', ia) + 5;
const RE_META = eval(SRC.slice(ia + 'const RE_META = '.length, ib - 1));
const META = ['اعطني الخلاصة', 'لخص المحادثة الأولى', 'لخّصها لي', 'بسّط هذا', 'مثال من فضلك', 'اشرحها في نقاط', 'ترجم الجواب بالفرنسية', 'résume la réponse',
  'summarize this', 'اختبرني في هذا', 'صغها بأسلوب أبسط', 'عطيني الخلاصة', 'en bref ?'];
const NOT = ['هل يجوز للقاصر الصغير أن يبيع؟', 'من يحدد جدول أعمال الجمعية العامة؟', 'ما حكم الواضح من النص؟', 'وماذا لو كان البائع يعلم بالعيب؟', 'ما هي شروط صحة العقد؟',
  'ما النقاط التي يثبت بها العيب؟'];
const badM = META.filter(q => !RE_META.test(' ' + q)), badN = NOT.filter(q => RE_META.test(' ' + q));
ok(!badM.length && !badN.length, `الطلب على ما سبق يُعرف بكلماته، ولا يُخلط بسؤال فيه «صغير» أو «جدول أعمال» (${[...badM, ...badN].join(' | ')})`);
ok(/const VC = "c14"/.test(SRC), 'أجوبة الدردشة المحفوظة قبل v8.24 لا تُعاد (c14)');

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.24 (المحادثة المتصلة والخلاصة والمتابعة والمجتمع للتطبيق الجديد): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
