\set ON_ERROR_STOP 1
-- v8.31.2: الحزمة الإضافية تحلّ محل النسخة القديمة من مراجعها نفسها في المكتبة الأصلية (qt_doc_pack_claim): يُحذف ما بقي منها،
-- ولا يُحذف مرجع ليس له في الحزمة مقطع على الخادم، ولا تُمس حزمة أخرى ولا نسخة المكتبة الأصلية، والتواتر والذاكرة، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;

-- حالة الخادم بعد v8.31.1: الجزء «dc3» كان في المكتبة الأصلية (s1) بأربعة مقاطع، وحمّلت الحزمة ثلاثة بالمعرّفات نفسها،
-- فبقي الرابع قديماً بنسخة الأصلية. ومرجع «dz9» في الأصلية وحدها، و«dy8» في حزمة أخرى
select t_ok(qt_doc_src_load('[{"doc":"da1","title":"مرجع أ","kind":"book"},{"doc":"dz9","title":"مرجع ز","kind":"book"}]'::jsonb, 's1') = 2, 'main references');
select t_ok(qt_doc_load('[
  {"id":"da1-00001","doc":"da1","page":3,"text":"تقوم فترة الاختبار على التجربة المتبادلة بين المشغل والأجير، فيتحقق المشغل من كفاءة الأجير قبل استقرار العقد."},
  {"id":"dz9-00001","doc":"dz9","page":1,"text":"الإنذار العقاري يبلغ إلى المدين وإلى الحائز، ويتضمن الإنذار بالأداء داخل أجل محدد وإلا بيع العقار بالمزاد العلني."},
  {"id":"dc3-00004","doc":"dc3","page":650,"text":"نص قديم مشوّه من آخر الجزء الثالث: قوغعم هلتمس الترشيح ءاسبقيات صولجان المقدسية بلا معنى."}]'::jsonb, 's1') = 3, 'main chunks');
select t_ok((qt_doc_prune('s1')->>'chunks')::int = 3 and qt_doc_stamp() = 's1', 'main library loaded');
select t_ok(qt_doc_src_load('[{"doc":"dc3","title":"الدليل العملي لقانون المسطرة المدنية الجديد 58.25 - الجزء الثالث","kind":"guide"}]'::jsonb, 'add:cpc5825:aaa') = 1, 'pack reference');
select t_ok(qt_doc_load('[
  {"id":"dc3-00001","doc":"dc3","page":120,"text":"يقدم طلب إعادة النظر داخل الأجل القانوني من تاريخ تبليغ الحكم، ويبين الطالب السبب الذي يستند إليه."},
  {"id":"dc3-00002","doc":"dc3","page":121,"text":"لا يوقف طلب إعادة النظر تنفيذ الحكم المطعون فيه ما لم تأمر المحكمة بإيقافه بطلب مستقل."},
  {"id":"dc3-00003","doc":"dc3","page":122,"text":"وتبت المحكمة في طلب إعادة النظر بعد استدعاء الأطراف، ويكون قرارها قابلاً للطعن وفق القواعد العامة."}]'::jsonb, 'add:cpc5825:aaa') = 3, 'pack chunks');
select t_ok((qt_doc_pack_prune('cpc5825', 'add:cpc5825:aaa')->>'chunks')::int = 3, 'pack loaded');
select t_ok(qt_doc_load('[{"id":"dy8-00001","doc":"dy8","page":1,"text":"الحجز التحفظي إجراء وقائي يضع مال المدين تحت يد القضاء ضماناً لحق الدائن."}]'::jsonb, 'add:other:bbb') = 1, 'second pack');
select t_ok((select count(*) from qt_doc where doc = 'dc3' and stamp = 's1') = 1, 'one old main chunk of the pack document left (the v8.31.1 state)');
select t_ok(exists (select 1 from qt_doc_df where word = (select tsvector_to_array(to_tsvector('arabic', qt_norm('صولجان'))))[1]), 'the old chunk counts in rarity');

-- الحزمة تحلّ محل النسخة القديمة: يُحذف المقطع القديم وحده
insert into qt_ai_cache(key, kind, payload) values ('chat:c12:ar:c:p2', 'chat', '{}'), ('plan:v2:ar:p2', 'plan', '{}') on conflict do nothing;
select t_ok((qt_doc_pack_claim('cpc5825', array['dc3', 'dz9', 'da1', 'dy8'])->>'removed')::int = 1, 'claim removes the old main chunk only');
select t_ok((select count(*) from qt_doc where doc = 'dc3') = 3 and not exists (select 1 from qt_doc where doc = 'dc3' and coalesce(stamp, '') not like 'add:%'),
            'the pack document keeps its new text only');
select t_ok(exists (select 1 from qt_doc where doc = 'dz9') and exists (select 1 from qt_doc where doc = 'da1') and exists (select 1 from qt_doc where doc = 'dy8'),
            'documents without chunks in this pack untouched (main ones and the other pack)');
select t_ok(qt_doc_stamp() = 's1' and qt_doc_pack_stamp('cpc5825') = 'add:cpc5825:aaa' and qt_doc_pack_stamp('other') = 'add:other:bbb',
            'every version intact: no needless reload of the main library');
select t_ok(not exists (select 1 from qt_doc_df where word = (select tsvector_to_array(to_tsvector('arabic', qt_norm('صولجان'))))[1]), 'rarity recomputed without the old chunk');
select t_ok(not exists (select 1 from qt_ai_cache where kind = 'chat') and exists (select 1 from qt_ai_cache where kind = 'plan'), 'saved chat answers invalidated');
select t_ok(exists (select 1 from qt_doc_src where doc = 'dc3'), 'the pack reference kept');

-- مرة ثانية: لا شيء، والذاكرة لا تُبطل بلا سبب
insert into qt_ai_cache(key, kind, payload) values ('chat:c12:ar:c:p3', 'chat', '{}') on conflict do nothing;
select t_ok((qt_doc_pack_claim('cpc5825', array['dc3'])->>'removed')::int = 0 and exists (select 1 from qt_ai_cache where kind = 'chat'), 'second claim: nothing removed, nothing invalidated');
select t_ok((qt_doc_pack_claim('cpc5825', array['dc3'])->>'chunks')::int = 3 and (qt_doc_pack_claim('cpc5825', array['dc3'])->>'total')::int = 6, 'claim reports the pack and the library');
-- حزمة ليس لها مقطع على الخادم لا تحذف شيئاً
select t_ok((qt_doc_pack_claim('ghost', array['dz9', 'da1'])->>'removed')::int = 0 and (select count(*) from qt_doc) = 6, 'a pack not on the server deletes nothing');

-- مدخلات غير صالحة
select t_ok((qt_doc_pack_claim('bad name', array['dz9'])->>'ok')::boolean is false, 'pack name checked');
select t_ok((qt_doc_pack_claim('c%', array['dz9'])->>'ok')::boolean is false and (qt_doc_pack_claim(null, array['dz9'])->>'ok')::boolean is false, 'no wildcard or null pack');
select t_ok((qt_doc_pack_claim('cpc5825', null)->>'ok')::boolean is false, 'documents required');
select t_ok((select count(*) from qt_doc) = 6, 'nothing deleted by invalid calls');

-- الصلاحيات: للخادم وحده
set role authenticated;
do $$ begin perform qt_doc_pack_claim('cpc5825', array['dz9']); raise exception 'FAIL: client claims'; exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin perform qt_doc_pack_claim('cpc5825', array['dz9']); raise exception 'FAIL: anon claims'; exception when insufficient_privilege then null; end $$;
reset role;
set role service_role;
select t_ok((qt_doc_pack_claim('cpc5825', array['dc3'])->>'ok')::boolean, 'service role claims');
reset role;
delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;
select 'ALL V8.31.2 CHECKS PASSED' as result;
