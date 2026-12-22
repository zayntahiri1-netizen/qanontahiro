\set ON_ERROR_STOP 1
-- v8.9 (كما صار في v8.15): مضاعفة كل هدية دخول مرة واحدة، وموعد الهدية التالية، والحجز دون هدية، والجمع عند استرداد
-- الاسم المستعار، والصلاحيات؛
-- وتحميل نسخة جديدة من مكتبة القوانين يُبطل أجوبة الدردشة المحفوظة والخرائط الذهنية
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx;
insert into auth.users(id, is_anonymous) values
  ('00000000-0000-0000-0000-0000000089a1', true), ('00000000-0000-0000-0000-0000000089a2', true),
  ('00000000-0000-0000-0000-0000000089b1', true), ('00000000-0000-0000-0000-0000000089b2', true);

-- (v8.15) هدية الدخول نفسها — مرة في اليوم بتوقيت المغرب، عند تسجيل الدخول وحده — في behave_v815.sql؛ وهنا ما بقي من v8.9:
-- مضاعفة كل هدية مرة واحدة، والمضاعفة المتأخرة بالتحقق الموقَّع، والحجز ورفضه، والجمع عند الاسترداد
-- الهدية الأولى: ترحيب، وموعد التالية بعد منتصف الليل
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000089a1');
select t_ok((qt_tok_login()->>'bal')::int = 1000 and (qt_tok_me()->>'first')::boolean, 'first: the welcome gift');
select t_ok((qt_tok_me()->>'next_gift')::int between 1 and 90000 and not (qt_tok_me()->>'login_gift')::boolean, 'first: the next gift after midnight');
select qt_tok_seen();
reset role;
-- دخول في يوم جديد: هدية جديدة بإشعار، ومضاعفتها متاحة من جديد
update qt_tok_wallet set gift_at = (qt_tok_day()::timestamp at time zone 'Africa/Casablanca') - interval '1 minute',
                         dbl_at = (qt_tok_day()::timestamp at time zone 'Africa/Casablanca') - interval '1 minute'
 where uid = '00000000-0000-0000-0000-0000000089a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000089a1');
select t_ok((qt_tok_login()->>'bal')::int = 2000, 'daily: +1000 at the login of a new day');
select t_ok((qt_tok_me()->>'gift')::boolean and (qt_tok_me()->>'dbl')::boolean and not (qt_tok_me()->>'first')::boolean,
            'daily: popup again, doubling open again, not the welcome gift');
select t_ok((qt_tok_me()->>'bal')::int = 2000, 'daily: granted once only');
select t_ok(qt_tok_claim('double', null, 'g1')->>'why' = 'soon', 'daily double: not right after the gift');
reset role;
update qt_tok_wallet set gift_at = now() - interval '1 minute' where uid = '00000000-0000-0000-0000-0000000089a1';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000089a1');
select t_ok((qt_tok_claim('double', null, 'g2')->>'got')::int = 1000 and (qt_tok_me()->>'bal')::int = 3000, 'daily double: +1000');
select t_ok((qt_tok_claim('double', null, 'g3')->>'dup')::boolean and (qt_tok_me()->>'bal')::int = 3000, 'daily double: once per gift');
reset role;
select t_ok((select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-0000000089a1' and why = 'gift') = 2
        and (select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-0000000089a1' and why = 'gift2') = 1,
        'daily: two gifts and one doubling in the history');
-- مضاعفة متأخرة بالتحقق الموقَّع: تُضاعَف الهدية الأخيرة، ولا هدية دخول معها (المكافأة ليست دخولاً، v8.15)
update qt_tok_wallet set gift_at = now() - interval '25 hours', dbl_at = null where uid = '00000000-0000-0000-0000-0000000089a1';
select t_ok((qt_tok_ssv('00000000-0000-0000-0000-0000000089a1', 'double', null, null, 'late-d')->>'got')::int = 1000, 'late ssv double: granted');
select t_ok((select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-0000000089a1') = 4000
        and (select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-0000000089a1' and why = 'gift') = 2,
        'late ssv double: +1000 for the last gift, and no login gift with it');

-- الحجز لا يمنح هدية الدخول (الطلب ليس دخولاً، v8.15)، ورفضه يقول إنها تنتظر تسجيل الدخول
select qt_tok_open('00000000-0000-0000-0000-0000000089a2');
update qt_tok_wallet set bal = 10, gift_at = now() - interval '30 hours', dbl_at = now() - interval '30 hours', seen = true
 where uid = '00000000-0000-0000-0000-0000000089a2';
select t_ok((qt_tok_hold('00000000-0000-0000-0000-0000000089a2', 40)->>'why') = 'tokens'
        and (qt_tok_hold('00000000-0000-0000-0000-0000000089a2', 40)->>'bal')::int = 10
        and (qt_tok_hold('00000000-0000-0000-0000-0000000089a2', 40)->>'login_gift')::boolean
        and (qt_tok_hold('00000000-0000-0000-0000-0000000089a2', 40)->>'next_gift')::int = 0,
        'hold: no login gift before the hold; the rejection says it awaits a login');
select t_ok((qt_tok_hold('00000000-0000-0000-0000-0000000089a2', 4)->>'bal')::int = 6, 'hold: deducts without a gift');

-- الجمع عند الاسترداد: موعد الهدية التالية من أحدث الهديتين، ولا مضاعفة إن ضوعفت إحداهما
select qt_tok_open('00000000-0000-0000-0000-0000000089b1');
select qt_tok_open('00000000-0000-0000-0000-0000000089b2');
update qt_tok_wallet set gift_at = now() - interval '20 hours', dbl_at = now() - interval '20 hours' where uid = '00000000-0000-0000-0000-0000000089b1';
update qt_tok_wallet set gift_at = now() - interval '2 hours', dbl_at = null where uid = '00000000-0000-0000-0000-0000000089b2';
select qt_tok_move('00000000-0000-0000-0000-0000000089b1', '00000000-0000-0000-0000-0000000089b2');
select t_ok((select bal = 2000 and gift_at > now() - interval '3 hours' and dbl_at is not null from qt_tok_wallet
              where uid = '00000000-0000-0000-0000-0000000089b2'), 'merge: next gift from the latest one, no extra doubling');
select t_ok((qt_tok_view('00000000-0000-0000-0000-0000000089b2')->>'next_gift')::int = qt_tok_next_gift(now() - interval '2 hours'),
            'merge: the next gift follows the day of the latest gift');

-- الصلاحيات: الهدية الدورية للخادم وحده
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000089a1');
do $$ begin perform qt_tok_daily('00000000-0000-0000-0000-0000000089a1'); raise exception 'FAIL: client grants itself a gift'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_tok_view('00000000-0000-0000-0000-0000000089b2'); raise exception 'FAIL: client reads another wallet'; exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
do $$ begin perform qt_tok_daily('00000000-0000-0000-0000-0000000089a1'); raise exception 'FAIL: anon grants a gift'; exception when insufficient_privilege then null; end $$;
reset role;
-- مكتبة القوانين: تحميل نسخة جديدة يُبطل أجوبة الدردشة المحفوظة والخرائط الذهنية مع الشروح، وتبقى الخطط والنوازل التدريبية
delete from qt_ai_cache where key like 't89:%';
insert into qt_ai_cache (key, kind, payload) values
  ('t89:chat', 'chat', '{}'), ('t89:map', 'map', '{}'), ('t89:ask', 'ask', '{}'), ('t89:plan', 'plan', '{}'), ('t89:drill', 'drill', '{}');
select qt_law_prune(coalesce(qt_law_stamp(), 'none'));
select t_ok((select count(*) from qt_ai_cache where key in ('t89:chat', 't89:map', 't89:ask')) = 0, 'prune: chat, map and ask caches dropped');
select t_ok((select count(*) from qt_ai_cache where key in ('t89:plan', 't89:drill')) = 2, 'prune: plans and drills kept');
delete from qt_ai_cache where key like 't89:%';
set role authenticated;
select t_as('00000000-0000-0000-0000-0000000089a1');
do $$ begin perform qt_law_prune('x'); raise exception 'FAIL: client prunes the library'; exception when insufficient_privilege then null; end $$;
reset role;
delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx;
delete from auth.users where id in ('00000000-0000-0000-0000-0000000089a1', '00000000-0000-0000-0000-0000000089a2',
  '00000000-0000-0000-0000-0000000089b1', '00000000-0000-0000-0000-0000000089b2');
select 'ALL V8.9 CHECKS PASSED' as result;
