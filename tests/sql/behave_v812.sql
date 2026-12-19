\set ON_ERROR_STOP 1
-- v8.12: المكتبة الخاصة لـ TAHIRO AI — مقاطع يقرؤها الخادم وحده: التحميل والتحديث والحذف، والبحث بوزن ندرة الجذور، ومقطعان على
-- الأكثر من المرجع الواحد، وإبطال أجوبة الدردشة المحفوظة، والصلاحيات (لا يقرؤها العميل ولا يبحث فيها)
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;

-- التحميل: خمسة مقاطع صالحة، وثلاثة مرفوضة (معرّف غير صالح، ومرجع غير صالح، ونص قصير)
select t_ok(qt_doc_src_load('[{"doc":"da1","title":"مرجع أ","kind":"book","lang":"ar","pages":100},{"doc":"BAD!","title":"x"}]'::jsonb, 's1') = 1, 'src: valid reference only');
select t_ok(qt_doc_load('[
  {"id":"da1-00001","doc":"da1","page":3,"lang":"ar","text":"تقوم فترة الاختبار على التجربة المتبادلة بين المشغل والأجير، فيتحقق المشغل من كفاءة الأجير ويتعرف الأجير على ظروف العمل قبل استقرار العقد."},
  {"id":"da1-00002","doc":"da1","page":4,"lang":"ar","text":"ويجوز إنهاء العقد خلال فترة الاختبار دون إخطار ولا تعويض، ما لم يتعسف المشغل في إنهاء الاختبار لسبب لا صلة له بكفاءة الأجير في منصب الشغل."},
  {"id":"da1-00003","doc":"da1","page":5,"lang":"ar","text":"ولا تجدد فترة الاختبار إلا مرة واحدة عند أغلب الفقه، لأن تكرار التجربة يفرغها من غايتها ويؤجل استقرار علاقة الشغل بين الأجير والمشغل."},
  {"id":"db2-00001","doc":"db2","page":9,"lang":"ar","text":"التقادم المسقط وسيلة لانقضاء الدعوى بمرور الزمن، وينقطع بالمطالبة القضائية وبإقرار المدين بحق الدائن، فيبدأ تقادم جديد من تاريخ زوال سبب الانقطاع."},
  {"id":"dc3-00001","doc":"dc3","page":1,"lang":"fr","text":"Le recours pour excès de pouvoir permet de contester devant le juge administratif une décision entachée d''incompétence ou de détournement de pouvoir."},
  {"id":"bad id","doc":"da1","text":"نص طويل بما يكفي ليُقبل لولا أن المعرّف غير صالح في هذا الصف من صفوف الاختبار."},
  {"id":"dd4-00001","doc":"DD4","text":"نص طويل بما يكفي ليُقبل لولا أن المرجع غير صالح في هذا الصف من صفوف الاختبار."},
  {"id":"dd4-00002","doc":"dd4","text":"قصير"}]'::jsonb, 's1') = 5, 'load: five valid chunks, three rejected');
select t_ok(qt_doc_stamp() = 's1', 'stamp: one version for the whole library');
select t_ok((qt_doc_prune('s1')->>'chunks')::int = 5, 'prune: nothing removed');
select t_ok((select count(*) from qt_doc_df) > 20, 'prune: rarity table refreshed');

-- البحث: المقطع الذي يخص السؤال، ومقطعان على الأكثر من المرجع الواحد، ولا شيء لسؤال خارج القانون أو فارغ
select t_ok((select id from qt_doc_search('هل يجوز إنهاء العقد خلال فترة الاختبار دون إخطار ولا تعويض؟', 3) limit 1) = 'da1-00002', 'search: the matching chunk first');
select t_ok((select count(*) from qt_doc_search('فترة الاختبار الأجير المشغل العقد كفاءة', 6) where doc = 'da1') <= 2, 'search: at most two chunks per reference');
select t_ok((select id from qt_doc_search('متى ينقطع التقادم بإقرار المدين؟', 3) limit 1) = 'db2-00001', 'search: limitation');
select t_ok((select id from qt_doc_search('recours pour excès de pouvoir juge administratif', 3) limit 1) = 'dc3-00001', 'search: French chunk');
select t_ok((select count(*) from qt_doc_search('وصفة حلوى الشباكية بالعسل', 3)) = 0, 'search: nothing for an off-topic question');
select t_ok((select count(*) from qt_doc_search('', 3)) = 0, 'search: empty query');
select t_ok(not exists (select 1 from information_schema.columns where table_name = 'qt_doc' and column_name in ('title', 'author')), 'chunks carry no title');

-- نسخة ثانية: حذف ما لم يعد في المكتبة (ومراجعه)، وإبطال أجوبة الدردشة المحفوظة وحدها
insert into qt_ai_cache(key, kind, payload) values ('chat:c12:ar:c:x', 'chat', '{}'), ('plan:v2:ar:y', 'plan', '{}') on conflict do nothing;
select t_ok(qt_doc_src_load('[{"doc":"da1","title":"مرجع أ","kind":"book"}]'::jsonb, 's2') = 1, 'src reload');
select t_ok(qt_doc_load('[{"id":"da1-00001","doc":"da1","page":3,"text":"نص محدّث لمقطع فترة الاختبار بعد إعادة بناء المكتبة الخاصة من جديد."}]'::jsonb, 's2') = 1, 'reload with a new version');
select t_ok(qt_doc_stamp() is null, 'stamp: mixed versions during an upload');
select t_ok((qt_doc_prune('s2')->>'removed')::int = 4, 'prune: old chunks removed');
select t_ok(qt_doc_stamp() = 's2' and (select count(*) from qt_doc_src) = 1, 'stamp: the new version, and old references removed');
select t_ok(not exists (select 1 from qt_ai_cache where kind = 'chat') and exists (select 1 from qt_ai_cache where kind = 'plan'), 'prune: chat answers invalidated, others kept');

-- الصلاحيات: لا يقرأ العميل المقاطع ولا المراجع ولا يبحث فيها؛ الخادم وحده
set role authenticated;
do $$ begin perform * from qt_doc; raise exception 'FAIL: client reads chunks'; exception when insufficient_privilege then null; end $$;
do $$ begin perform * from qt_doc_src; raise exception 'FAIL: client reads references'; exception when insufficient_privilege then null; end $$;
do $$ begin perform * from qt_doc_df; raise exception 'FAIL: client reads rarity'; exception when insufficient_privilege then null; end $$;
do $$ begin perform * from qt_doc_search('فترة الاختبار', 3); raise exception 'FAIL: client searches'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_doc_load('[]'::jsonb, 's9'); raise exception 'FAIL: client loads'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_doc_prune('s9'); raise exception 'FAIL: client prunes'; exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin perform * from qt_doc_search('فترة الاختبار', 3); raise exception 'FAIL: anon searches'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_doc_stamp(); raise exception 'FAIL: anon stamp'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_doc_src_load('[]'::jsonb, 's9'); raise exception 'FAIL: anon loads references'; exception when insufficient_privilege then null; end $$;
reset role;
set role service_role;
select t_ok((select count(*) from qt_doc_search('مقطع فترة الاختبار المكتبة الخاصة', 3)) >= 0, 'service role searches');
reset role;
delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;
select 'ALL V8.12 CHECKS PASSED' as result;
