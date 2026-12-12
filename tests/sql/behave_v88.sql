\set ON_ERROR_STOP 1
-- v8.8: محفظة التوكن — هدية الترحيب مرة واحدة ومضاعفتها مرة واحدة، ومسار اليوم بالترتيب وبفاصل الإعلان، والتحقق الموقَّع،
-- والحجز والتسوية من الخادم، والتنظيف، وأرقام المؤلف، والحذف، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx;
insert into auth.users(id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000088a1', true), ('00000000-0000-0000-0000-0000000088a2', false), ('00000000-0000-0000-0000-0000000088a3', true);

-- هدية الترحيب: تُفتح المحفظة بـ 1000 مرة واحدة، والإشعار يظهر حتى يُرى
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_me()->>'bal')::int = 1000, 'gift: 1000 on first open');
select t_ok((qt_tok_me()->>'gift')::boolean and (qt_tok_me()->>'dbl')::boolean, 'gift: popup pending and doubling available');
select t_ok((qt_tok_me()->>'bal')::int = 1000, 'gift: not granted twice');
select t_ok((qt_tok_me()->'path'->>'n')::int = 0 and (qt_tok_me()->'path'->>'next')::int = 1
        and qt_tok_me()->'path'->'rewards' = '[100, 250, 450, 700, 1000]'::jsonb, 'path: five stations, the first is next');
select t_ok((qt_tok_me()->'path'->>'reset')::int between 1 and 90000, 'path: seconds until the daily reset');
select qt_tok_seen();
select t_ok(not (qt_tok_me()->>'gift')::boolean, 'gift: popup seen on any device');
select t_ok(jsonb_array_length(qt_tok_me()->'hist') = 1 and qt_tok_me()->'hist'->0->>'why' = 'gift', 'history: the gift is listed');
reset role;
select t_ok((select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-0000000088a1') = 1, 'gift: one ledger row');

-- مضاعفة الهدية: ليس فور الهدية (مدة الإعلان)، ثم مرة واحدة
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok(qt_tok_claim('double', null, 'd1')->>'why' = 'soon', 'double: not right after the gift');
reset role;
update qt_tok_wallet set gift_at = now() - interval '1 minute' where uid = '00000000-0000-0000-0000-0000000088a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_claim('double', null, 'd2')->>'got')::int = 1000, 'double: +1000');
select t_ok((qt_tok_me()->>'bal')::int = 2000 and not (qt_tok_me()->>'dbl')::boolean, 'double: balance 2000, no second doubling');
select t_ok((qt_tok_claim('double', null, 'd3')->>'dup')::boolean and (qt_tok_me()->>'bal')::int = 2000, 'double: once only');

-- المسار: بالترتيب، وبفاصل 20 ثانية، وكل محطة مرة
select t_ok(qt_tok_claim('path', 2, 'p0')->>'why' = 'order', 'path: no skipping to station 2');
select t_ok((qt_tok_claim('path', 1, 'p1')->>'got')::int = 100, 'path: station 1 = 100');
select t_ok((qt_tok_claim('path', 1, 'p1')->>'dup')::boolean, 'path: same claim id is a duplicate');
select t_ok((qt_tok_claim('path', 1, 'p1b')->>'dup')::boolean and (qt_tok_me()->>'bal')::int = 2100, 'path: station 1 only once');
select t_ok(qt_tok_claim('path', 2, 'p2')->>'why' = 'soon', 'path: station 2 needs an ad first (20 s)');
select t_ok((qt_tok_me()->'path'->>'wait')::int between 1 and 20, 'path: the wait is reported');
reset role;
update qt_tok_path set last_at = now() - interval '21 seconds' where uid = '00000000-0000-0000-0000-0000000088a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_claim('path', 2, 'p2')->>'got')::int = 250, 'path: station 2 = 250');
reset role;
update qt_tok_path set last_at = now() - interval '21 seconds' where uid = '00000000-0000-0000-0000-0000000088a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_claim('path', 3, 'p3')->>'got')::int = 450, 'path: station 3 = 450');
reset role;
update qt_tok_path set last_at = now() - interval '21 seconds' where uid = '00000000-0000-0000-0000-0000000088a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_claim('path', 4, 'p4')->>'got')::int = 700, 'path: station 4 = 700');
reset role;
update qt_tok_path set last_at = now() - interval '21 seconds' where uid = '00000000-0000-0000-0000-0000000088a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_claim('path', 5, 'p5')->>'got')::int = 1000, 'path: station 5 = 1000');
select t_ok((qt_tok_me()->>'bal')::int = 4500 and qt_tok_me()->'path'->>'next' is null and (qt_tok_me()->'path'->>'n')::int = 5,
            'path: 2500 a day at most, then nothing next');
select t_ok(qt_tok_claim('path', 6, 'p6')->>'why' = 'bad' and qt_tok_claim('magic', 1, 'x')->>'why' = 'bad', 'path: bad input');
select t_ok(jsonb_array_length(qt_tok_me()->'hist') = 7, 'history: gift, double and five stations');
reset role;

-- مسار اليوم التالي يبدأ من جديد
update qt_tok_path set day = day - 1 where uid = '00000000-0000-0000-0000-0000000088a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_me()->'path'->>'n')::int = 0 and (qt_tok_claim('path', 1, 'q1')->>'got')::int = 100, 'path: renews every day');
reset role;

-- التحقق الموقَّع (AdMob): يمنح دون فاصل المطالبة، ومرة لكل معاملة، ولا يُمنح ما مُنح من التطبيق
set role service_role;
select t_ok((qt_tok_ssv('00000000-0000-0000-0000-0000000088a2', 'path', 1, null, 'tx-1')->>'got')::int = 100, 'ssv: station 1');
select t_ok((qt_tok_ssv('00000000-0000-0000-0000-0000000088a2', 'path', 2, null, 'tx-2')->>'got')::int = 250, 'ssv: no client gap for signed rewards');
select t_ok((qt_tok_ssv('00000000-0000-0000-0000-0000000088a2', 'path', 2, null, 'tx-2')->>'dup')::boolean, 'ssv: same transaction once');
select t_ok((qt_tok_ssv('00000000-0000-0000-0000-0000000088a2', 'path', 3, qt_tok_day() - 5, 'tx-3')->>'why') = 'old', 'ssv: old day refused');
select t_ok((qt_tok_ssv('00000000-0000-0000-0000-0000000088a2', 'double', null, null, 'tx-4')->>'got')::int = 1000, 'ssv: doubling');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a2');
select t_ok((qt_tok_claim('path', 2, 'late')->>'dup')::boolean and (qt_tok_me()->>'bal')::int = 2350, 'ssv then client: no double grant (1000+100+250+1000)');
reset role;

-- الحجز والتسوية: لا حجز فوق الرصيد، والكلفة الفعلية تُخصم والباقي يُردّ، ولا يُخصم أكثر مما في المحفظة
set role service_role;
select t_ok((qt_tok_hold('00000000-0000-0000-0000-0000000088a3', 30)->>'bal')::int = 970, 'hold: opens the wallet with the gift, then holds');
select t_ok((qt_tok_settle('00000000-0000-0000-0000-0000000088a3', 30, 12, 'chat')->>'bal')::int = 988, 'settle: refunds the rest of the hold');
select t_ok((qt_tok_settle('00000000-0000-0000-0000-0000000088a3', 0, 0, 'why')->>'bal')::int = 988, 'settle: free answers cost nothing');
select t_ok((qt_tok_hold('00000000-0000-0000-0000-0000000088a3', 5000)->>'why') = 'tokens'
        and (qt_tok_hold('00000000-0000-0000-0000-0000000088a3', 5000)->>'bal')::int = 988, 'hold: refused above the balance, balance untouched');
select t_ok((qt_tok_hold('00000000-0000-0000-0000-0000000088a3', 980)->>'bal')::int = 8, 'hold: almost everything');
select t_ok((qt_tok_settle('00000000-0000-0000-0000-0000000088a3', 980, 2000, 'gen')->>'cost')::int = 988, 'settle: charges at most the wallet');
select t_ok((select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-0000000088a3') = 0, 'settle: never below zero');
select t_ok((qt_tok_hold('00000000-0000-0000-0000-0000000088a3', 1)->>'ok')::boolean = false, 'hold: empty wallet');
select t_ok((qt_tok_hold(null, 1)->>'why') = 'bad' and (qt_tok_hold('00000000-0000-0000-0000-0000000088a3', -5)->>'why') = 'bad', 'hold: bad input');
select t_ok((select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-0000000088a3' and why like 'ai:%') = 2, 'ledger: one row per charged answer');
select t_ok((qt_tok_give('00000000-0000-0000-0000-0000000088a3', 500, 'gift')->>'bal')::int = 500, 'give: author top-up');
reset role;

-- أرقام المؤلف
select t_ok((qt_ai_stats(current_date)->'tok'->>'gifts')::int = 3 and (qt_ai_stats(current_date)->'tok'->>'doubles')::int = 2, 'stats: gifts and doubles');
select t_ok((qt_ai_stats(current_date)->'tok'->>'ads')::int = 8 and (qt_ai_stats(current_date)->'tok'->>'ssv')::int = 3, 'stats: stations and signed rewards');
select t_ok((qt_ai_stats(current_date)->'tok'->>'spent')::int = 1000 and (qt_ai_stats(current_date)->'tok'->>'charges')::int = 2, 'stats: spent tokens');
select t_ok((qt_ai_stats(current_date)->'tok'->>'wallets')::int = 3, 'stats: wallets');

-- التنظيف
insert into qt_tok_ledger(uid, at, delta, bal, why) values ('00000000-0000-0000-0000-0000000088a3', now() - interval '200 days', 1, 1, 'old');
insert into qt_tok_path(uid, day, n) values ('00000000-0000-0000-0000-0000000088a3', current_date - 30, 2);
insert into qt_tok_tx(tx, uid, at) values ('old-tx', '00000000-0000-0000-0000-0000000088a3', now() - interval '90 days');
insert into qt_ai_cache(key, kind, payload, created_at) values ('chat:old', 'chat', '{}', now() - interval '8 days'), ('chat:new', 'chat', '{}', now());
set role service_role;
select qt_ai_gc();
reset role;
select t_ok(not exists (select 1 from qt_tok_ledger where why = 'old') and not exists (select 1 from qt_tok_path where day = current_date - 30)
        and not exists (select 1 from qt_tok_tx where tx = 'old-tx'), 'gc: old ledger, paths and claim ids removed');
select t_ok(not exists (select 1 from qt_ai_cache where key = 'chat:old') and exists (select 1 from qt_ai_cache where key = 'chat:new'), 'gc: chat answers kept a week');

-- الحذف: السجل والمسارات تُحذف؛ المحفظة تبقى للحساب المجهول (فلا تُعاد الهدية)، وتُحذف مع حساب Google المحذوف
insert into qt_profiles(alias, owner, secret_hash) values ('طالب_م', '00000000-0000-0000-0000-0000000088a1', 'x'), ('طالب_ج', '00000000-0000-0000-0000-0000000088a2', 'x');
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_forget('طالب_م')->>'status') = 'ok', 'forget: anonymous ok');
reset role;
select t_ok(not exists (select 1 from qt_tok_ledger where uid = '00000000-0000-0000-0000-0000000088a1')
        and not exists (select 1 from qt_tok_path where uid = '00000000-0000-0000-0000-0000000088a1')
        and exists (select 1 from qt_tok_wallet where uid = '00000000-0000-0000-0000-0000000088a1'), 'forget: history removed, anonymous wallet kept');
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
select t_ok((qt_tok_me()->>'bal')::int = 4600 and not (qt_tok_me()->>'gift')::boolean, 'forget: no second welcome gift');
select t_as('00000000-0000-0000-0000-0000000088a2');
select t_ok((qt_forget('طالب_ج')->>'account') = 'deleted', 'forget: Google account deleted');
reset role;
select t_ok(not exists (select 1 from qt_tok_wallet where uid = '00000000-0000-0000-0000-0000000088a2'), 'forget: wallet removed with the account');

-- الاسترداد بالرمز السري على جهاز جديد: المحفظة تتبع الاسم المستعار بسجلها ومسار يومها، وتُجمع مع محفظة الجهاز الجديد،
-- ولا تُمنح للجلسة القديمة هدية ثانية؛ وجلسة ما زالت تملك اسماً آخر تحتفظ بمحفظتها
insert into auth.users(id, is_anonymous) values ('00000000-0000-0000-0000-0000000088b1', true), ('00000000-0000-0000-0000-0000000088b2', true),
  ('00000000-0000-0000-0000-0000000088b3', true), ('00000000-0000-0000-0000-0000000088b4', true);
create temp table k88(alias text, code text);
grant all on k88 to authenticated;
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088b1');
insert into k88 select 'منتقل88', qt_claim('منتقل88', 7)->>'code';
select t_ok((qt_tok_me()->>'bal')::int = 1000, 'move: old device wallet');
reset role;
update qt_tok_wallet set bal = 1350, earned = 1100, spent = 750, dbl_at = now() where uid = '00000000-0000-0000-0000-0000000088b1';
update qt_tok_wallet set gift_at = now() - interval '1 minute' where uid = '00000000-0000-0000-0000-0000000088b1';
insert into qt_tok_path(uid, day, n, last_at) values ('00000000-0000-0000-0000-0000000088b1', qt_tok_day(), 3, now() - interval '1 minute');
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088b2');
select t_ok(qt_adopt('منتقل88', (select code from k88 where alias = 'منتقل88'))->>'status' = 'ok', 'move: alias adopted on the new device');
select t_ok((qt_tok_me()->>'bal')::int = 1350 and not (qt_tok_me()->>'gift')::boolean and not (qt_tok_me()->>'dbl')::boolean,
            'move: the balance follows, no second gift and no second doubling');
select t_ok((qt_tok_me()->'path'->>'n')::int = 3 and jsonb_array_length(qt_tok_me()->'hist') >= 1, 'move: today''s path and the history follow');
select t_as('00000000-0000-0000-0000-0000000088b1');
select t_ok((qt_tok_me()->>'bal')::int = 0 and not (qt_tok_me()->>'gift')::boolean and not (qt_tok_me()->>'dbl')::boolean,
            'move: the old session keeps an empty wallet without a new gift');
-- جهاز جديد فتح محفظته قبل الاسترداد: تُجمع المحفظتان
select t_as('00000000-0000-0000-0000-0000000088b3');
select t_ok((qt_tok_me()->>'bal')::int = 1000, 'merge: the new device opened its own wallet first');
select t_ok(qt_adopt('منتقل88', (select code from k88 where alias = 'منتقل88'))->>'status' = 'ok', 'merge: adopted again elsewhere');
select t_ok((qt_tok_me()->>'bal')::int = 2350 and not (qt_tok_me()->>'dbl')::boolean, 'merge: balances added, doubling already used');
-- جلسة ما زالت تملك اسماً آخر: محفظتها لا تنتقل
select t_as('00000000-0000-0000-0000-0000000088b4');
insert into k88 select 'أول88', qt_claim('أول88', 1)->>'code';
insert into k88 select 'ثان88', qt_claim('ثان88', 2)->>'code';
select t_ok((qt_tok_me()->>'bal')::int = 1000, 'shared: a session with two aliases');
select t_as('00000000-0000-0000-0000-0000000088b2');
select t_ok(qt_adopt('ثان88', (select code from k88 where alias = 'ثان88'))->>'status' = 'ok', 'shared: one alias adopted');
select t_ok((qt_tok_me()->>'bal')::int = 0, 'shared: the wallet stays with the session that keeps the other alias');
select t_as('00000000-0000-0000-0000-0000000088b4');
select t_ok((qt_tok_me()->>'bal')::int = 1000, 'shared: untouched');
do $$ begin perform qt_tok_move('00000000-0000-0000-0000-0000000088b4', '00000000-0000-0000-0000-0000000088b2'); raise exception 'FAIL: client moves a wallet';
  exception when insufficient_privilege then null; end $$;
reset role;
delete from qt_profiles where alias in ('منتقل88', 'أول88', 'ثان88');

-- الصلاحيات: التطبيق يقرأ محفظته ويطالب بمكافآته، ولا يمنح نفسه رصيداً ولا يخصم ولا يقرأ الجداول
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000088a1');
do $$ begin perform qt_tok_hold('00000000-0000-0000-0000-0000000088a1', 1); raise exception 'FAIL: client holds'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_tok_settle('00000000-0000-0000-0000-0000000088a1', 0, 0, 'x'); raise exception 'FAIL: client settles'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_tok_give('00000000-0000-0000-0000-0000000088a1', 99999, 'x'); raise exception 'FAIL: client gives'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_tok_ssv('00000000-0000-0000-0000-0000000088a1', 'path', 2, null, 'fake'); raise exception 'FAIL: client fakes ssv'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_tok_award('00000000-0000-0000-0000-0000000088a1', 'path', 2, 'x', 'ssv', null); raise exception 'FAIL: client awards'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from qt_tok_wallet; raise exception 'FAIL: client reads wallets'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from qt_tok_ledger; raise exception 'FAIL: client reads the ledger'; exception when insufficient_privilege then null; end $$;
do $$ begin update qt_tok_wallet set bal = 999999; raise exception 'FAIL: client writes a balance'; exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
do $$ begin perform qt_tok_me(); raise exception 'FAIL: anon opens a wallet'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_tok_claim('path', 1, 'x'); raise exception 'FAIL: anon claims'; exception when insufficient_privilege then null; end $$;
reset role;
delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx; delete from qt_ai_cache;
delete from qt_profiles where alias in ('طالب_م', 'طالب_ج');
delete from auth.users where id in ('00000000-0000-0000-0000-0000000088a1', '00000000-0000-0000-0000-0000000088a2', '00000000-0000-0000-0000-0000000088a3',
  '00000000-0000-0000-0000-0000000088b1', '00000000-0000-0000-0000-0000000088b2', '00000000-0000-0000-0000-0000000088b3', '00000000-0000-0000-0000-0000000088b4');
select 'ALL V8.8 CHECKS PASSED' as result;
