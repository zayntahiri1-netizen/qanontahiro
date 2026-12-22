\set ON_ERROR_STOP 1
-- v8.16: «ادعُ صديقاً» — رمز دعوة لكل حساب، و500 توكن للصديق الجديد و500 للداعي:
-- الرمز وصيغته وثباته، والاستعمال ومكافأتاه وسجلّهما، ومرة واحدة لكل حساب، ولا رمزه هو، ولا تبادل، وللحسابات الجديدة وحدها
-- (المحفظة والاسم المستعار الأقدم)، وله اسم مستعار، والمحاولات الخاطئة، وحد الداعي في ثلاثين يوماً، وإشعار الداعي،
-- والنقل مع المحفظة، والحذف، وأرقام المؤلف، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
delete from qt_ref; delete from qt_ref_code; delete from qt_ref_try;
delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx;
-- A الداعي، وB صديقه الجديد، وC قديم بمحفظته، وD قديم باسمه، وE بلا اسم مستعار، وF وG للنقل، وH وK للحد، وI حساب Google، وJ للمحاولات
insert into auth.users(id, is_anonymous) values
  ('00000000-0000-0000-0000-000000816a01', true), ('00000000-0000-0000-0000-000000816a02', true),
  ('00000000-0000-0000-0000-000000816a03', true), ('00000000-0000-0000-0000-000000816a04', true),
  ('00000000-0000-0000-0000-000000816a05', true), ('00000000-0000-0000-0000-000000816a06', true),
  ('00000000-0000-0000-0000-000000816a07', true), ('00000000-0000-0000-0000-000000816a08', true),
  ('00000000-0000-0000-0000-000000816a09', false), ('00000000-0000-0000-0000-000000816a0a', true),
  ('00000000-0000-0000-0000-000000816a0b', true)
on conflict (id) do nothing;
delete from qt_profiles where alias like 'r816%';
insert into qt_profiles(alias, owner, seed, secret_hash) values
  ('r816a', '00000000-0000-0000-0000-000000816a01', 1, 'x'), ('r816b', '00000000-0000-0000-0000-000000816a02', 2, 'x'),
  ('r816c', '00000000-0000-0000-0000-000000816a03', 3, 'x'), ('r816d', '00000000-0000-0000-0000-000000816a04', 4, 'x'),
  ('r816f', '00000000-0000-0000-0000-000000816a06', 6, 'x'), ('r816h', '00000000-0000-0000-0000-000000816a08', 8, 'x'),
  ('r816i', '00000000-0000-0000-0000-000000816a09', 9, 'x'), ('r816j', '00000000-0000-0000-0000-000000816a0a', 10, 'x'),
  ('r816k', '00000000-0000-0000-0000-000000816a0b', 11, 'x');

-- 1) الرمز: ستة محارف من 32 لا لبس فيها، ثابت للحساب، ومختلف بين حسابين؛ والكتابة الملصوقة تُطبَّع
select t_ok((select bool_and(qt_ref_rand() ~ '^[2-9A-HJ-NP-Z]{6}$') from generate_series(1, 2000)), 'random codes: six of the 32 unambiguous characters');
select t_ok((select count(distinct qt_ref_rand()) from generate_series(1, 2000)) >= 1995, 'random codes: no repeats to speak of');
select t_ok(qt_ref_norm(' k7m-q3p ') = 'K7MQ3P' and qt_ref_norm('') is null, 'typed or pasted codes are normalised');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a01');
select t_ok((qt_ref_me()->>'code') ~ '^[2-9A-HJ-NP-Z]{6}$' and qt_ref_me()->>'code' = qt_ref_me()->>'code'
            and (qt_ref_me()->>'n')::int = 0 and (qt_ref_me()->>'gift')::int = 500 and (qt_ref_me()->>'cap')::int = 20,
            'my invite code: valid, the same every time, nobody joined yet; gift 500, cap 20');
select t_ok((qt_tok_login()->>'bal')::int = 1000, 'A signs in: the welcome gift');
select set_config('qt.a_code', qt_ref_me()->>'code', false);
select t_as('00000000-0000-0000-0000-000000816a02');
select t_ok(qt_ref_me()->>'code' <> current_setting('qt.a_code') and (qt_ref_me()->>'can')::boolean and not (qt_ref_me()->>'used')::boolean,
            'B: another code, and B (a new account) can use a friend''s code');
select t_ok((qt_tok_login()->>'bal')::int = 1000, 'B signs in: the welcome gift');

-- 2) B يستعمل رمز A: 500 لكلٍّ منهما، وسجلّا الحركتين، وصلة الدعوة، ومرة واحدة
select t_ok((qt_ref_redeem(lower(current_setting('qt.a_code')))->>'ok')::boolean, 'B uses A''s code (in lower case): accepted');
reset role;
select t_ok((select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000816a02') = 1500
            and (select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000816a01') = 1500, '500 tokens each');
select t_ok((select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-000000816a02' and why = 'ref_join' and delta = 500) = 1
            and (select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-000000816a01' and why = 'ref_inv' and delta = 500) = 1,
            'the ledger: ref_join for the friend, ref_inv for the inviter');
select t_ok((select paid and not seen and inviter = '00000000-0000-0000-0000-000000816a01' from qt_ref where referee = '00000000-0000-0000-0000-000000816a02'),
            'the invite is recorded, the inviter paid, the notice not yet seen');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a02');
select t_ok(qt_ref_redeem(current_setting('qt.a_code'))->>'why' = 'used', 'B again: one invite code per account');
select t_ok(not (qt_ref_me()->>'can')::boolean and (qt_ref_me()->>'used')::boolean, 'B can no longer use a code');
select t_ok((qt_tok_me()->>'ref_new')::int = 0, 'B invited nobody: no notice');

-- 3) A: إشعار من انضم بدعوته، ثم رآه؛ وأرقامه؛ ولا يستعمل رمزه هو؛ ولا تبادل للدعوة
select t_as('00000000-0000-0000-0000-000000816a01');
select t_ok((qt_tok_me()->>'ref_new')::int = 1, 'A: one friend joined, the notice is due');
select qt_ref_seen();
select t_ok((qt_tok_me()->>'ref_new')::int = 0, 'A saw it: no notice any more (on any device)');
select t_ok((qt_ref_me()->>'n')::int = 1 and (qt_ref_me()->>'paid')::int = 1 and (qt_ref_me()->>'earned')::int = 500 and (qt_ref_me()->>'month')::int = 1,
            'A''s numbers: 1 friend, 500 earned');
select t_ok(qt_ref_redeem(current_setting('qt.a_code'))->>'why' = 'self', 'A cannot use A''s own code');
reset role;
select set_config('qt.b_code', (select code from qt_ref_code where uid = '00000000-0000-0000-0000-000000816a02'), false);
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a01');
select t_ok(qt_ref_redeem(current_setting('qt.b_code'))->>'why' = 'mutual', 'A cannot use B''s code: no mutual invites');

-- 4) للحسابات الجديدة وحدها: محفظة قديمة، أو اسم مستعار قديم، يمنعان
reset role;
insert into qt_tok_wallet (uid, bal, gift_at, earned, created_at) values ('00000000-0000-0000-0000-000000816a03', 0, now(), 0, now() - interval '8 days');
insert into qt_tok_wallet (uid, bal, gift_at, earned, created_at) values ('00000000-0000-0000-0000-000000816a04', 0, now(), 0, now());
update qt_profiles set created_at = now() - interval '30 days' where alias = 'r816d';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a03');
select t_ok(qt_ref_redeem(current_setting('qt.a_code'))->>'why' = 'old' and not (qt_ref_me()->>'can')::boolean, 'a wallet older than a week: not a new account');
select t_as('00000000-0000-0000-0000-000000816a04');
select t_ok(qt_ref_redeem(current_setting('qt.a_code'))->>'why' = 'old', 'an alias older than a week (new wallet, as after a reinstall): not new');
-- 5) لا اسم مستعار: لا دعوة بعد؛ ورمز غير موجود أو غير صالح؛ وعشر محاولات خاطئة في الساعة
select t_as('00000000-0000-0000-0000-000000816a05');
select t_ok(qt_ref_redeem(current_setting('qt.a_code'))->>'why' = 'alias', 'no alias yet: sign in first');
select t_as('00000000-0000-0000-0000-000000816a0a');
select t_ok(qt_ref_redeem('ZZZZZZ')->>'why' = 'unknown', 'a code nobody has: unknown');
select t_ok(qt_ref_redeem('AB-1')->>'why' = 'bad' and qt_ref_redeem('OOOOOO')->>'why' = 'bad', 'a malformed code: bad (O and 1 are not in the alphabet)');
select qt_ref_redeem('YYYYY' || n) from generate_series(2, 8) n;
select t_ok(qt_ref_redeem(current_setting('qt.a_code'))->>'why' = 'limit', 'ten wrong attempts in the hour: even a good code waits');
reset role;
update qt_ref_try set start = now() - interval '61 minutes' where uid = '00000000-0000-0000-0000-000000816a0a';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a0a');
select t_ok((qt_ref_redeem(current_setting('qt.a_code'))->>'ok')::boolean, 'an hour later: the good code works');
reset role;
select t_ok((select count(*) from qt_ref_try where uid = '00000000-0000-0000-0000-000000816a0a') = 0, 'and the wrong attempts are cleared');

-- 6) حد الداعي: عشرون صديقاً في ثلاثين يوماً، ثم ينال الصديق هديته وحده (ولا إشعار للداعي)
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a08');
select set_config('qt.h_code', qt_ref_me()->>'code', false);
select qt_tok_login();
reset role;
insert into qt_ref (referee, inviter, code, paid, seen)
  select gen_random_uuid(), '00000000-0000-0000-0000-000000816a08', current_setting('qt.h_code'), true, true from generate_series(1, 20);
insert into qt_ref (referee, inviter, code, paid, seen, at)
  select gen_random_uuid(), '00000000-0000-0000-0000-000000816a08', current_setting('qt.h_code'), true, true, now() - interval '31 days' from generate_series(1, 3);
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a0b');
select qt_tok_login();
select t_ok((qt_ref_redeem(current_setting('qt.h_code'))->>'friend')::boolean is false, 'the 21st friend in 30 days: accepted, the inviter not paid');
reset role;
select t_ok((select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000816a0b') = 1500
            and (select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000816a08') = 1000,
            'the friend gets 500, the inviter nothing more');
select t_ok((select not paid and seen from qt_ref where referee = '00000000-0000-0000-0000-000000816a0b'), 'unpaid, so no notice for the inviter');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a08');
select t_ok((qt_ref_me()->>'month')::int = 20 and (qt_ref_me()->>'paid')::int = 23 and (qt_ref_me()->>'n')::int = 24, 'H''s numbers: 20 paid this month, 24 joined in all');
reset role;

-- 7) نقل المحفظة مع الاسم (qt_tok_move): رموز الدعوة وصلاتها مع صاحبها، وتاريخ المحفظة الأقدم
insert into qt_ref_code (code, uid) values ('F6F6F6', '00000000-0000-0000-0000-000000816a06') on conflict do nothing;
insert into qt_tok_wallet (uid, bal, gift_at, earned, created_at) values ('00000000-0000-0000-0000-000000816a06', 10, now(), 10, now() - interval '40 days');
insert into qt_tok_wallet (uid, bal, gift_at, earned, created_at) values ('00000000-0000-0000-0000-000000816a07', 20, now(), 20, now());
insert into qt_ref (referee, inviter, code, paid) values ('00000000-0000-0000-0000-000000816a06', '00000000-0000-0000-0000-000000816a01', current_setting('qt.a_code'), true);
insert into qt_ref (referee, inviter, code, paid) values ('00000000-0000-0000-0000-0000008160ff', '00000000-0000-0000-0000-000000816a06', 'F6F6F6', true);
select qt_tok_move('00000000-0000-0000-0000-000000816a06', '00000000-0000-0000-0000-000000816a07');
select t_ok((select uid from qt_ref_code where code = 'F6F6F6') = '00000000-0000-0000-0000-000000816a07', 'move: the invite code follows its owner');
select t_ok(exists (select 1 from qt_ref where referee = '00000000-0000-0000-0000-000000816a07')
            and not exists (select 1 from qt_ref where referee = '00000000-0000-0000-0000-000000816a06')
            and (select inviter from qt_ref where referee = '00000000-0000-0000-0000-0000008160ff') = '00000000-0000-0000-0000-000000816a07',
            'move: "used a code" and "invited a friend" follow too');
select t_ok((select created_at from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000816a07') < now() - interval '39 days'
            and not qt_ref_fresh('00000000-0000-0000-0000-000000816a07'), 'move: the merged wallet keeps the older date, so not new');

-- 8) حذف البيانات: يُحذف رمز الدعوة وتُمحى صلة الدعوة، ويبقى أن الحساب استعمل رمزاً؛ وحساب Google يُحذف كله
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a09');
select qt_tok_login();
select t_ok((qt_ref_redeem(current_setting('qt.a_code'))->>'ok')::boolean, 'I (a Google account) joins with A''s code');
select t_as('00000000-0000-0000-0000-000000816a02');
select t_ok(qt_forget('r816b')->>'status' = 'ok', 'B deletes its data');
reset role;
select t_ok(not exists (select 1 from qt_ref_code where uid = '00000000-0000-0000-0000-000000816a02')
            and (select inviter is null from qt_ref where referee = '00000000-0000-0000-0000-000000816a02'),
            'B: invite code gone, the link to A erased, "used a code" kept');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a01');
select t_ok((qt_ref_me()->>'n')::int = 3, 'A''s count: J, I and G (F moved to G); B''s link erased');
select t_as('00000000-0000-0000-0000-000000816a09');
select t_ok(qt_forget('r816i')->>'account' = 'deleted', 'I (Google) deletes its data: the account is deleted');
reset role;
select t_ok(not exists (select 1 from qt_ref where referee = '00000000-0000-0000-0000-000000816a09'), 'and its invite record with it');
select t_ok(((qt_ai_stats(current_date)->'tok'->>'refs')::int) >= 3, 'the author''s numbers count today''s invites');

-- 9) الصلاحيات: التطبيق يقرأ رمزه ويستعمل رمز صديق بحسابه وحده، والبقية للخادم
set role anon;
select set_config('request.jwt.claims', '', false);
do $$ begin perform qt_ref_me(); raise exception 'FAIL: anon reads a code'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_ref_redeem('ABCDEF'); raise exception 'FAIL: anon redeems'; exception when insufficient_privilege then null; end $$;
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000816a05');
do $$ begin perform qt_ref_code_of('00000000-0000-0000-0000-000000816a01'); raise exception 'FAIL: client reads another code'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_ref_move('00000000-0000-0000-0000-000000816a01', '00000000-0000-0000-0000-000000816a05'); raise exception 'FAIL: client moves invites'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_ref_fresh('00000000-0000-0000-0000-000000816a01'); raise exception 'FAIL: client calls a server helper'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_ref_miss('00000000-0000-0000-0000-000000816a01', 'x'); raise exception 'FAIL: client writes attempts'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from qt_ref limit 1; raise exception 'FAIL: client reads the invites table'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from qt_ref_code limit 1; raise exception 'FAIL: client reads the codes table'; exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claims', '{"role":"authenticated"}', false);
select t_ok(qt_ref_me()->>'why' = 'auth' and qt_ref_redeem('ABCDEF')->>'why' = 'auth', 'no user in the session: nothing');
reset role;

delete from qt_ref; delete from qt_ref_code; delete from qt_ref_try;
delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx;
delete from qt_profiles where alias like 'r816%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000816a%';
select 'ALL V8.16 CHECKS PASSED' as result;
