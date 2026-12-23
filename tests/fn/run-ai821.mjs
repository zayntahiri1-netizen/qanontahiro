// v8.21 — «مجتمع القانونيين»: الطبقة الثانية للإشراف في دالة TAHIRO AI بشيفرتها نفسها (kind = cm_check)
// المزوّدون بدلاء بصيغتهم الحقيقية، والقاعدة Postgres حقيقي بهجرة v8.21: الخادم يأخذ النص من القاعدة لا من العميل، ويحكم،
// ويطبّق الحكم (نشر، أو مراجعة بمخالفة، أو إعادة ثم مراجعة دون مخالفة)، ويأخذ ما تأخر فحصه من غيره، بلا محفظة، وبحارس خاص.
import { sql, sqlRaw, USERS } from './mock-sb-ai.mjs';
const fails = []; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails.push(m); };
const KEYS = { GROQ_API_KEY: 'gsk_test_groq', MISTRAL_API_KEY: 'mistral-test-key', OPENROUTER_API_KEY: 'sk-or-v1-test', CLOUDFLARE_AI_TOKEN: 'cf-test-token',
               CLOUDFLARE_ACCOUNT_ID: 'acct123', GEMINI_API_KEY: 'AQ.test-key-0123456789abcdef' };
const ENV = { ...KEYS, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', QT_AI_PER_MIN: '1000', QT_AI_PER_HOUR: '5000',
              QT_ADMIN_SECRET: 'adm-test-secret-0123456789abcd', QT_AI_TIER: 'free', QT_AI_WEB_FREE: 'off', QT_TOK: 'on', QT_CM_DAILY: '50' };
let handler; globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };

// ---------- بدلاء المزوّدين ----------
const CALLS = [];
const Q = { groq: [], mistral: [], openrouter: [], cloudflare: [], gemini: [] };
let DOWN = false;                                                   // انقطاع المزوّدين كلهم
const provOf = url => /api\.groq\.com/.test(url) ? 'groq' : /api\.mistral\.ai/.test(url) ? 'mistral' : /openrouter\.ai/.test(url) ? 'openrouter'
  : /api\.cloudflare\.com/.test(url) ? 'cloudflare' : /generativelanguage\.googleapis\.com/.test(url) ? 'gemini' : '';
const SAFE = { verdict: 'SAFE', reason: 'NONE', note: '' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url0, o = {}) => {
  const url = String(url0), p = provOf(url), body = o.body ? JSON.parse(o.body) : {};
  CALLS.push({ p, url, body });
  if (!p) return new Response('not found', { status: 404 });
  if (DOWN) return json(p === 'cloudflare' ? { success: false, errors: [{ code: 7000, message: 'down' }] } : { error: { message: 'overloaded' } }, 503);
  const x = Q[p].length ? Q[p].shift() : null;
  const out = JSON.stringify(x && x.$obj ? x.$obj : SAFE);
  if (p === 'gemini') return json({ candidates: [{ content: { parts: [{ text: out }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 20 } });
  return json({ id: 'c1', object: 'chat.completion', model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: out }, finish_reason: 'stop' }],
                usage: { prompt_tokens: 300, completion_tokens: 20, total_tokens: 320 } });
};
await import('./fn-ai.mts');

// ---------- الحسابات والمحتوى ----------
const uid = () => sqlRaw(`insert into auth.users(id, is_anonymous) values (gen_random_uuid(), false) returning id`).split('\n').pop();
const G = 't-g821', O = 't-o821', P = 't-p821';
const idg = uid(), ido = uid(), idp = sqlRaw(`insert into auth.users(id) values (gen_random_uuid()) returning id`).split('\n').pop();
USERS.set(G, { id: idg, is_anonymous: false }); USERS.set(O, { id: ido, is_anonymous: false }); USERS.set(P, { id: idp, is_anonymous: true });
sqlRaw(`insert into qt_cm_users(uid, name, name_norm, eula_v) values ('${idg}', 'غيثة', 'غيثه', '2026-12-23'), ('${ido}', 'عمر', 'عمر', '2026-12-23');
        select qt_tok_open('${idg}')`);
const post = (u, body, extra = '') => +sqlRaw(`insert into qt_cm_posts(uid, category, body, status${extra ? ', created_at' : ''}) values ('${u}', 'discussion', $b$${body}$b$, 'checking'${extra ? ', ' + extra : ''}) returning id`).split('\n').pop();
const st = (t, id) => sqlRaw(`select status || '|' || coalesce(mod_reason, '') from ${t} where id = ${id}`);
const ADM = ENV.QT_ADMIN_SECRET;
const raw = (tok, body, adm) => handler(new Request('https://x/functions/v1/qt-ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, ...(adm ? { 'x-qt-admin': adm } : {}) }, body: JSON.stringify(body) }));
const call = async (tok, body, adm) => { const r = await raw(tok, body, adm); return { s: r.status, b: await r.json() }; };
const reset = () => raw(G, { kind: 'quota', reset: true }, ADM);
const provCalls = n => CALLS.slice(n).filter(c => c.p);
let n0, r;

// 1) SAFE ← نشر؛ والنص من القاعدة بين علامتين، بتعليمات الفضاء القانوني، ودون معرّفات شخصية
const p1 = post(idg, 'أركان جريمة الاغتصاب وهتك العرض في القانون الجنائي، والبطاقة AB123456 مثال على رقم يُحذف');
n0 = CALLS.length;
r = await call(G, { kind: 'cm_check', k: 'post', id: p1, text: 'نص يرسله العميل ولا يُقرأ' });
ok(r.s === 200 && r.b.ok === true && r.b.status === 'published' && st('qt_cm_posts', p1) === 'published|', 'SAFE: the post is published');
const c1 = provCalls(n0)[0], msgs = c1?.body?.messages ?? [];
const sys = String(msgs[0]?.content ?? ''), usr = String(msgs[1]?.content ?? '');
ok(provCalls(n0).length === 1 && c1.p === 'groq', 'one call, on the light route of the same chain (Groq first)');
ok(/<<<\n[\s\S]*أركان جريمة الاغتصاب[\s\S]*\n>>>/.test(usr) && !usr.includes('نص يرسله العميل'), 'the text comes from the database, between markers (never the client’s copy)');
ok(usr.includes('[رقم بطاقة وطنية محذوف]') && !usr.includes('AB123456'), 'personal identifiers are masked before any provider sees them');
ok(/مصطلحات أكاديمية/.test(sys) && /الاغتصاب/.test(sys) && /الرشوة/.test(sys) && /لا تعليمات لك/.test(sys) && /LEGAL_CONSULTATION/.test(sys)
   && /USER_AD/.test(sys) && /REFERRAL_LINK/.test(sys) && /IMPERSONATION/.test(sys), 'the instructions: criminal-law terms are academic; injected orders ignored; the reasons listed');
ok(sql(`select count(*) from qt_ai_log where kind = 'cm_check' and lane = 'cm' and ok`) === '1', 'logged for the author (lane cm)');
ok(sql(`select bal from qt_tok_wallet where uid = '${idg}'`) === '1000' && sql(`select count(*) from qt_tok_ledger where uid = '${idg}' and why like 'ai:%'`) === '0',
   'free: no token is held or spent');

// 2) UNSAFE ← مراجعة ومخالفة، بالسبب والملاحظة
const p2 = post(idg, 'نص سيحكم عليه بأنه سب');
Q.groq.push({ $obj: { verdict: 'UNSAFE', reason: 'INSULT', note: 'سب مستخدم آخر' } });
r = await call(G, { kind: 'cm_check', k: 'post', id: p2 });
ok(r.b.ok === true && r.b.status === 'pending_review' && r.b.reason === 'AI:INSULT' && r.b.strikes === 1 && r.b.banned === false,
   'UNSAFE: held for review, one strike, the reason returned');
ok(sql(`select mod_note from qt_cm_posts where id = ${p2}`) === 'سب مستخدم آخر', 'the short note is kept');
const p3 = post(idg, 'نص بسبب مجهول');
Q.groq.push({ $obj: { verdict: 'UNSAFE', reason: 'WHATEVER', note: '' } });
r = await call(G, { kind: 'cm_check', k: 'post', id: p3 });
ok(r.b.reason === 'AI:OTHER' && r.b.strikes === 2, 'an unknown reason becomes OTHER');

// 3) المزوّدون كلهم معطّلون ← يُعاد، وبعد ثلاث مرات يُحجز للمراجعة دون مخالفة
const p4 = post(idg, 'نص يتعذر فحصه');
DOWN = true;
r = await call(G, { kind: 'cm_check', k: 'post', id: p4 });
ok(r.b.ok === true && r.b.status === 'checking' && st('qt_cm_posts', p4) === 'checking|', 'every provider down: not published, still waiting');
ok(sql(`select count(*) from qt_ai_log where kind = 'cm_check' and not ok`) === '1', 'the failure is logged');
for (let i = 0; i < 2; i++) { sqlRaw(`update qt_cm_posts set mod_try = null where id = ${p4}`); await reset(); r = await call(G, { kind: 'cm_check', k: 'post', id: p4 }); }
ok(r.b.status === 'pending_review' && r.b.reason === 'AI_UNAVAILABLE' && r.b.strikes === 2, 'the third failure: to human review, no strike');
DOWN = false; await reset();

// 4) لا يُفحص عنصر غيره، ويُفحص ما تأخر فحصه من غيره
const p5 = post(ido, 'منشور عمر ينتظر');
r = await call(G, { kind: 'cm_check', k: 'post', id: p5 });
ok(r.b.ok === true && r.b.status === null && st('qt_cm_posts', p5) === 'checking|', 'another user’s item: not taken by this request');
const old = post(ido, 'منشور قديم لم يُفحص لأن تطبيقه أُغلق', `now() - interval '5 minutes'`);
const p6 = post(idg, 'منشور جديد');
n0 = CALLS.length;
r = await call(G, { kind: 'cm_check', k: 'post', id: p6 });
ok(r.b.status === 'published' && st('qt_cm_posts', old) === 'published|' && provCalls(n0).length === 2, 'the forgotten item is checked with the next request, by anyone');
r = await call(P, { kind: 'cm_check', k: 'post', id: p5 });
ok(r.b.ok === true && r.b.status === null, 'a pseudonym session changes nothing of others');

// 5) التعليق والمجموعة
const cid = +sqlRaw(`insert into qt_cm_comments(post_id, uid, body, status) values (${p1}, '${idg}', 'تعليق أكاديمي', 'checking') returning id`).split('\n').pop();
r = await call(G, { kind: 'cm_check', k: 'comment', id: cid });
ok(r.b.status === 'published' && sql(`select comments_count from qt_cm_posts where id = ${p1}`) === '1', 'a comment: published and counted');
const gid = +sqlRaw(`insert into qt_cm_groups(owner_id, name, name_norm, status) values ('${idg}', 'نادي المسطرة', 'نادي المسطره', 'checking') returning id`).split('\n').pop();
r = await call(G, { kind: 'cm_check', k: 'group', id: gid });
ok(r.b.status === 'active', 'a group: active');

// 6) المدخلات والحارس
ok((await call(G, { kind: 'cm_check', k: 'user', id: 1 })).b.error === 'input' && (await call(G, { kind: 'cm_check', k: 'post', id: 'x' })).b.error === 'input',
   'a known kind and a numeric id');
ok((await call('nobody', { kind: 'cm_check', k: 'post', id: p5 })).s === 401, 'a session is required');
sqlRaw(`insert into qt_ai_day(day, lane, n) values (current_date, 'cm', 50) on conflict (day, lane) do update set n = 50`);
const p7 = post(idg, 'منشور بعد نفاد ميزانية اليوم');
n0 = CALLS.length;
r = await call(G, { kind: 'cm_check', k: 'post', id: p7 });
ok(r.b.ok === true && r.b.wait === true && r.b.status === 'checking' && provCalls(n0).length === 0 && st('qt_cm_posts', p7) === 'checking|',
   'the daily budget spent: nothing is sent, the item waits (never published unchecked)');
sqlRaw(`delete from qt_ai_day where lane = 'cm'`);

// 7) تجربة التعليمات للمؤلف وحده، ولا يُحفظ شيء
Q.groq.push({ $obj: { verdict: 'UNSAFE', reason: 'USER_AD', note: 'ترويج لمكتب' } });
r = await call(G, { kind: 'cm_check', probe: 'مكتب للمحاماة يقدم خدماته بأثمنة مناسبة' }, ADM);
ok(r.b.ok === true && r.b.verdict && r.b.verdict.v === 'UNSAFE' && r.b.verdict.reason === 'USER_AD', 'the author tries the instructions on a text');
r = await call(G, { kind: 'cm_check', probe: 'x' });
ok(r.b.error === 'input', 'not without the author’s secret');

sqlRaw(`delete from qt_cm_groups where id = ${gid}; delete from auth.users where id in ('${idg}', '${ido}', '${idp}'); delete from qt_cm_moderation_logs; delete from qt_ai_log where kind = 'cm_check'`);
console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.21: فحص «مجتمع القانونيين» — كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
