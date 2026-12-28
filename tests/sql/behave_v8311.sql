\set ON_ERROR_STOP 1
-- v8.31.1: حزم إضافية في المكتبة الخاصة — تحميل المكتبة الأصلية لا يحذفها ولا يحسبها في نسختها، والحزمة تُستبدل وحدها،
-- والتواتر والذاكرة بعد كل تحميل، والمدخلات غير الصالحة، والصلاحيات (للخادم وحده)
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;

-- المكتبة الأصلية بنسخة s1: مرجعان
select t_ok(qt_doc_src_load('[{"doc":"da1","title":"مرجع أ","kind":"book"},{"doc":"db2","title":"مرجع ب","kind":"article"}]'::jsonb, 's1') = 2, 'main references');
select t_ok(qt_doc_load('[
  {"id":"da1-00001","doc":"da1","page":3,"text":"تقوم فترة الاختبار على التجربة المتبادلة بين المشغل والأجير، فيتحقق المشغل من كفاءة الأجير قبل استقرار العقد."},
  {"id":"db2-00001","doc":"db2","page":9,"text":"التقادم المسقط وسيلة لانقضاء الدعوى بمرور الزمن، وينقطع بالمطالبة القضائية وبإقرار المدين بحق الدائن."}]'::jsonb, 's1') = 2, 'main chunks');
select t_ok((qt_doc_prune('s1')->>'chunks')::int = 2 and qt_doc_stamp() = 's1', 'main library loaded');

-- حزمة إضافية «cpc5825»: مرجع ومقطعان
select t_ok(qt_doc_pack_stamp('cpc5825') is null, 'no pack yet');
select t_ok(qt_doc_src_load('[{"doc":"dc3","title":"الدليل العملي لقانون المسطرة المدنية الجديد 58.25 - الجزء الأول","kind":"guide"}]'::jsonb, 'add:cpc5825:aaa') = 1, 'pack reference');
select t_ok(qt_doc_load('[
  {"id":"dc3-00001","doc":"dc3","page":120,"text":"يقدم طلب إعادة النظر داخل أجل ثلاثين يوما من تاريخ تبليغ الحكم، ويبين الطالب السبب الذي يستند إليه من الأسباب التي حددها القانون."},
  {"id":"dc3-00002","doc":"dc3","page":121,"text":"لا يوقف طلب إعادة النظر تنفيذ الحكم المطعون فيه، ما لم تأمر المحكمة بإيقافه بناء على طلب مستقل في الحالات التي يحددها القانون."}]'::jsonb, 'add:cpc5825:aaa') = 2, 'pack chunks');
select t_ok(qt_doc_pack_stamp('cpc5825') = 'add:cpc5825:aaa', 'pack stamp');
select t_ok(qt_doc_stamp() = 's1', 'main stamp ignores the pack: no needless reload of the main library');
insert into qt_ai_cache(key, kind, payload) values ('chat:c12:ar:c:p1', 'chat', '{}'), ('plan:v2:ar:p1', 'plan', '{}') on conflict do nothing;
select t_ok((qt_doc_pack_prune('cpc5825', 'add:cpc5825:aaa')->>'chunks')::int = 2, 'pack prune keeps its own version');
select t_ok((select count(*) from qt_doc) = 4 and (select count(*) from qt_doc_src) = 3, 'pack added beside the main library');
select t_ok(not exists (select 1 from qt_ai_cache where kind = 'chat') and exists (select 1 from qt_ai_cache where kind = 'plan'), 'pack load invalidates saved chat answers only');
select t_ok(exists (select 1 from qt_doc_df where word = (select tsvector_to_array(to_tsvector('arabic', qt_norm('النظر'))))[1]), 'rarity table counts the pack');
select t_ok((select id from qt_doc_search('ما أجل تقديم طلب إعادة النظر؟', 3) limit 1) like 'dc3-%', 'TAHIRO AI finds the pack');

-- إعادة تحميل المكتبة الأصلية بنسخة s2 (مرجع واحد): الحزمة باقية
select t_ok(qt_doc_src_load('[{"doc":"da1","title":"مرجع أ","kind":"book"}]'::jsonb, 's2') = 1, 'main reload references');
select t_ok(qt_doc_load('[{"id":"da1-00001","doc":"da1","page":3,"text":"نص محدّث لمقطع فترة الاختبار بعد إعادة بناء المكتبة الخاصة الأصلية من جديد."}]'::jsonb, 's2') = 1, 'main reload chunks');
select t_ok((qt_doc_prune('s2')->>'removed')::int = 1, 'main prune removes only the old main chunk');
select t_ok(qt_doc_stamp() = 's2' and qt_doc_pack_stamp('cpc5825') = 'add:cpc5825:aaa', 'both versions after the main reload');
select t_ok((select count(*) from qt_doc where doc = 'dc3') = 2 and exists (select 1 from qt_doc_src where doc = 'dc3') and not exists (select 1 from qt_doc_src where doc = 'db2'),
            'pack chunks and reference kept; the dropped main reference removed');

-- حزمة ثانية، ثم استبدال الأولى بنسخة جديدة (مقطع واحد): لا تمس الأصلية ولا الحزمة الثانية
select t_ok(qt_doc_load('[{"id":"dd4-00001","doc":"dd4","page":1,"text":"الحجز التحفظي إجراء وقائي يضع مال المدين تحت يد القضاء ضماناً لحق الدائن إلى أن يصدر حكم في الموضوع."}]'::jsonb, 'add:other:bbb') = 1, 'second pack');
select t_ok((qt_doc_pack_prune('other', 'add:other:bbb')->>'ok')::boolean, 'second pack loaded');
select t_ok(qt_doc_load('[{"id":"dc3-00001","doc":"dc3","page":120,"text":"نسخة جديدة من مقطع إعادة النظر: يقدم الطلب داخل الأجل القانوني من تاريخ تبليغ الحكم مع بيان السبب."}]'::jsonb, 'add:cpc5825:ccc') = 1, 'pack new version');
select t_ok(qt_doc_pack_stamp('cpc5825') is null, 'mixed pack versions during an upload');
select t_ok((qt_doc_pack_prune('cpc5825', 'add:cpc5825:ccc')->>'removed')::int = 1, 'old pack chunk removed');
select t_ok(qt_doc_pack_stamp('cpc5825') = 'add:cpc5825:ccc' and qt_doc_pack_stamp('other') = 'add:other:bbb' and qt_doc_stamp() = 's2', 'each version intact');
select t_ok((select count(*) from qt_doc) = 3 and not exists (select 1 from qt_doc_src where doc = 'dc3'), 'pack reference replaced with its version (none sent this time)');

-- مدخلات غير صالحة: لا يُحذف شيء
select t_ok((qt_doc_pack_prune('bad name', 'add:bad name:x')->>'ok')::boolean is false, 'pack name checked');
select t_ok((qt_doc_pack_prune('cpc5825', 's2')->>'ok')::boolean is false, 'a main stamp is not a pack stamp');
select t_ok((qt_doc_pack_prune('cpc', 'add:cpc5825:ccc')->>'ok')::boolean is false, 'stamp of another pack refused');
select t_ok(qt_doc_pack_stamp('c%') is null and qt_doc_pack_stamp(null) is null, 'no wildcard in pack names');
select t_ok((select count(*) from qt_doc) = 3, 'nothing deleted by invalid calls');

-- الصلاحيات: للخادم وحده
set role authenticated;
do $$ begin perform qt_doc_pack_stamp('cpc5825'); raise exception 'FAIL: client reads pack stamp'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_doc_pack_prune('cpc5825', 'add:cpc5825:zzz'); raise exception 'FAIL: client prunes a pack'; exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin perform qt_doc_pack_prune('cpc5825', 'add:cpc5825:zzz'); raise exception 'FAIL: anon prunes a pack'; exception when insufficient_privilege then null; end $$;
reset role;
set role service_role;
select t_ok(qt_doc_pack_stamp('cpc5825') = 'add:cpc5825:ccc', 'service role reads the pack stamp');
reset role;
delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;
select 'ALL V8.31.1 CHECKS PASSED' as result;
