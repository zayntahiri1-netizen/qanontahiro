\set ON_ERROR_STOP 1
-- v8.11: مكتبة قرارات محكمة النقض التي يستشهد بها TAHIRO AI — التحميل والتحديث والحذف، والبحث بوزن ندرة الجذور،
-- والقرارات بأعيانها وبأرقامها (مع السنة)، وإبطال أجوبة الدردشة المحفوظة، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
delete from qt_juris;

-- التحميل: أربعة قرارات صالحة، وثلاثة مرفوضة (معرّف أو تاريخ أو رقم غير صالح)
select t_ok(qt_juris_load('[
  {"id":"20210512-821-1","court":"محكمة النقض","num":"821/1","date":"2021-05-12","file":"2021/1/6/3796","ch":"criminal","topics":["إدماج العقوبات"],
   "title":"إدماج العقوبات - العقوبة الأشد","principle":"تدمج العقوبات السالبة للحرية في العقوبة الأشد متى توافرت شروط الإدماج.","text":"حيث إن المحكمة لما رفضت طلب إدماج العقوبات …","src":"hasima","srct":"اجتهادات حاسمة"},
  {"id":"19821129-925","court":"المجلس الأعلى","num":"925","date":"1982-11-29","file":"93422","ch":"social","topics":["التقادم"],
   "principle":"لا تتقادم بسنة واحدة دعاوى العمال الرامية إلى المطالبة بالتعويض عن الطرد التعسفي.","text":"لكن، حيث إنه بمقتضى الفصل 723 …","src":"tadwin","srct":"سلسلة تدوين"},
  {"id":"20100921-433","court":"المجلس الأعلى","num":"433","date":"2010-09-21","ch":"family","topics":[],
   "title":"تطليق للشقاق - المتعة","principle":"لا تستحق المطلقة للشقاق المتعة بل التعويض عند ثبوت مسؤولية الزوج عن الفراق.","text":"","src":"tadwin","pub":"مجلة قضاء المجلس الأعلى عدد 72"},
  {"id":"20190129-433","court":"محكمة النقض","num":"433","date":"2019-01-29","ch":"commercial","topics":[],
   "title":"أصل تجاري - تسيير حر","principle":"عقد التسيير الحر للأصل التجاري لا ينقل ملكيته.","text":"حيث …","src":"hasima"},
  {"id":"bad id","num":"1","date":"2020-01-01"},
  {"id":"20200101-2","num":"2","date":"01/01/2020"},
  {"id":"20200101-3","num":"","date":"2020-01-01"}]'::jsonb, 's1') = 4, 'load: four valid decisions, three rejected');
select t_ok(qt_juris_stamp() = 's1', 'stamp: one version for the whole library');
select t_ok((select num0 from qt_juris where id = '20210512-821-1') = '821', 'num0: the number without its section');
select t_ok((select topict from qt_juris where id = '20210512-821-1') = 'إدماج العقوبات', 'topics kept as text for search');
select t_ok((qt_juris_prune('s1')->>'juris')::int = 4, 'prune: nothing removed');
select t_ok((select count(*) from qt_juris_df) > 10, 'prune: rarity table refreshed');

-- البحث: بالقاعدة والعنوان والمواضيع، وبالتطبيع («الشقاق» و«للشقاق»)، والغرفة تحصره، ولا شيء لسؤال خارج القانون
select t_ok((select id from qt_juris_search('ما أجل تقادم دعوى التعويض عن الطرد التعسفي', 3, null) limit 1) = '19821129-925', 'search: labour limitation decision first');
select t_ok((select id from qt_juris_search('هل تستحق المطلقة للشقاق المتعة', 3, null) limit 1) = '20100921-433', 'search: divorce for discord');
select t_ok((select count(*) from qt_juris_search('إدماج العقوبات', 3, 'family')) = 0, 'search: restricted to a chamber');
select t_ok((select count(*) from qt_juris_search('إدماج العقوبات', 3, 'criminal')) = 1, 'search: chamber filter keeps its own');
select t_ok((select count(*) from qt_juris_search('وصفة حلوى الشباكية بالعسل', 3, null)) = 0, 'search: nothing for an off-topic question');
select t_ok((select count(*) from qt_juris_search('', 3, null)) = 0, 'search: empty query');
select t_ok((select length(body) from qt_juris_search('إدماج العقوبات السالبة للحرية', 1, null)) <= 2500, 'search: body excerpt only');

-- بأعيانها وبأرقامها: الترتيب المطلوب، والسنة تميّز قرارين بالرقم نفسه، و«1/821» = «821/1»، ولا شيء لرقم غير موجود
select t_ok((select string_agg(id, ',' order by ord) from (select id, row_number() over () as ord from qt_juris_get(array['20100921-433','20210512-821-1'])) x)
  = '20100921-433,20210512-821-1', 'get: requested order');
select t_ok((select count(*) from qt_juris_num('[{"num":"433","year":""}]'::jsonb)) = 2, 'num: same number, two decisions');
select t_ok((select id from qt_juris_num('[{"num":"433","year":"2019"}]'::jsonb)) = '20190129-433', 'num: the year picks one');
select t_ok((select count(*) from qt_juris_num('[{"num":"821","year":"2021"}]'::jsonb)) = 1, 'num: number without its section');
select t_ok((select count(*) from qt_juris_num('[{"num":"9999","year":""}]'::jsonb)) = 0, 'num: invented number not found');
select t_ok((select count(*) from qt_juris_num('"not an array"'::jsonb)) = 0, 'num: invalid input gives nothing');

-- نسخة ثانية: حذف ما لم يعد في المكتبة، وإبطال أجوبة الدردشة المحفوظة وحدها
insert into qt_ai_cache(key, kind, payload) values ('chat:c11:ar:c:x', 'chat', '{}'), ('plan:v2:ar:y', 'plan', '{}') on conflict do nothing;
select t_ok(qt_juris_load('[{"id":"20210512-821-1","court":"محكمة النقض","num":"821/1","date":"2021-05-12","principle":"قاعدة محدّثة.","text":"نص."}]'::jsonb, 's2') = 1, 'reload with a new version');
select t_ok(qt_juris_stamp() is null, 'stamp: mixed versions during an upload');
select t_ok((qt_juris_prune('s2')->>'removed')::int = 3, 'prune: old decisions removed');
select t_ok(qt_juris_stamp() = 's2', 'stamp: the new version');
select t_ok((select principle from qt_juris where id = '20210512-821-1') = 'قاعدة محدّثة.', 'principle updated');
select t_ok(not exists (select 1 from qt_ai_cache where kind = 'chat') and exists (select 1 from qt_ai_cache where kind = 'plan'), 'prune: chat answers invalidated, others kept');

-- الصلاحيات: لا يقرأ العميل المكتبة ولا يستدعي دوالها؛ الخادم وحده
set role authenticated;
do $$ begin perform * from qt_juris; raise exception 'FAIL: client reads decisions'; exception when insufficient_privilege then null; end $$;
do $$ begin perform * from qt_juris_df; raise exception 'FAIL: client reads rarity'; exception when insufficient_privilege then null; end $$;
do $$ begin perform * from qt_juris_search('الإدماج', 3, null); raise exception 'FAIL: client searches'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_juris_load('[]'::jsonb, 's9'); raise exception 'FAIL: client loads'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_juris_prune('s9'); raise exception 'FAIL: client prunes'; exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin perform * from qt_juris_get(array['x']); raise exception 'FAIL: anon gets'; exception when insufficient_privilege then null; end $$;
do $$ begin perform * from qt_juris_num('[]'::jsonb); raise exception 'FAIL: anon nums'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_juris_stamp(); raise exception 'FAIL: anon stamp'; exception when insufficient_privilege then null; end $$;
reset role;
set role service_role;
select t_ok((select count(*) from qt_juris_get(array['20210512-821-1'])) = 1, 'service role gets');
reset role;
delete from qt_juris; delete from qt_juris_df;
select 'ALL V8.11 CHECKS PASSED' as result;
