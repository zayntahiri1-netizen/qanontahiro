-- =========================================================================
-- قانون تاهيرو v8.31.1 — حزم إضافية في المكتبة الخاصة لـ TAHIRO AI (private/doctrine-add/<الحزمة>/ على جهاز المؤلف)
--
-- لماذا: المكتبة الخاصة تُرفع كلها بنسخة واحدة (stamp)، وqt_doc_prune يحذف بعد الرفع كل ما ليس من تلك النسخة. فمرجع جديد
--   (الدليل العملي لقانون المسطرة المدنية الجديد 58.25 في أجزائه الثلاثة) لا يُضاف إلا بإعادة بناء المكتبة كلها على جهاز فيه
--   ملفاتها كلها، وإلا حذف الرفعُ ما عداه.
-- الحزمة الإضافية: مقاطعها ومراجعها بنسخة «add:<الحزمة>:<البصمة>»:
--   • تحميل المكتبة الأصلية (qt_doc_prune) لا يحذفها، وqt_doc_stamp لا تحسبها (فلا يُعاد تحميل الأصلية لوجودها)؛
--   • وتُستبدل الحزمة وحدها إن تغيرت (qt_doc_pack_prune)، ولا تمس الأصلية ولا حزمة أخرى؛
--   • وتواتر الجذور (qt_doc_df) يُحسب على المكتبة كلها بعد كل تحميل، وأجوبة الدردشة المحفوظة تُبطَل (تُبنى بالمعارف الجديدة).
-- كل شيء هنا للخادم وحده (service_role). قابلة لإعادة التشغيل، وتُطبَّق بعد 20261228000001_qanoun_tahiro_v831_syn.sql
-- =========================================================================

-- نسخة المكتبة الأصلية (دون الحزم الإضافية): أداة النشر لا تعيد تحميلها إن لم يتغير شيء
create or replace function public.qt_doc_stamp() returns text
language sql stable security definer set search_path = public as $$
  select min(stamp) from qt_doc where coalesce(stamp, '') not like 'add:%' having count(*) > 0 and count(distinct stamp) = 1;
$$;

-- بعد تحميل المكتبة الأصلية: حذف ما لم يعد فيها (والحزم الإضافية باقية)، وتحديث تواتر الجذور، وإبطال أجوبة الدردشة المحفوظة
create or replace function public.qt_doc_prune(p_stamp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  delete from qt_doc where stamp is distinct from p_stamp and coalesce(stamp, '') not like 'add:%';
  get diagnostics d = row_count;
  delete from qt_doc_src where stamp is distinct from p_stamp and coalesce(stamp, '') not like 'add:%';
  delete from qt_doc_df;
  insert into qt_doc_df (word, ndoc) select word, ndoc from ts_stat('select tsv from public.qt_doc');
  delete from qt_ai_cache where kind = 'chat';
  return jsonb_build_object('removed', d, 'chunks', (select count(*) from qt_doc), 'docs', (select count(distinct doc) from qt_doc));
end $$;

-- نسخة حزمة إضافية على الخادم (واحدة لكل مقاطعها، أو لا شيء)
create or replace function public.qt_doc_pack_stamp(p_pack text) returns text
language sql stable security definer set search_path = public as $$
  select min(stamp) from qt_doc
   where coalesce(p_pack, '') ~ '^[a-z0-9-]{1,24}$' and stamp like 'add:' || p_pack || ':%'
  having count(*) > 0 and count(distinct stamp) = 1;
$$;

-- بعد تحميل حزمة إضافية: حذف ما كان منها بنسخة أخرى (لا يمس المكتبة الأصلية ولا حزمة أخرى)، ثم التواتر والذاكرة كما في qt_doc_prune
create or replace function public.qt_doc_pack_prune(p_pack text, p_stamp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  if coalesce(p_pack, '') !~ '^[a-z0-9-]{1,24}$' or coalesce(p_stamp, '') not like 'add:' || p_pack || ':%' then
    return jsonb_build_object('ok', false, 'why', 'input');
  end if;
  delete from qt_doc where stamp like 'add:' || p_pack || ':%' and stamp <> p_stamp;
  get diagnostics d = row_count;
  delete from qt_doc_src where stamp like 'add:' || p_pack || ':%' and stamp <> p_stamp;
  delete from qt_doc_df;
  insert into qt_doc_df (word, ndoc) select word, ndoc from ts_stat('select tsv from public.qt_doc');
  delete from qt_ai_cache where kind = 'chat';
  return jsonb_build_object('ok', true, 'removed', d,
                            'chunks', (select count(*) from qt_doc where stamp = p_stamp),
                            'docs', (select count(distinct doc) from qt_doc where stamp = p_stamp),
                            'total', (select count(*) from qt_doc));
end $$;

revoke execute on function public.qt_doc_pack_stamp(text), public.qt_doc_pack_prune(text,text) from public, anon, authenticated;
grant execute on function public.qt_doc_pack_stamp(text), public.qt_doc_pack_prune(text,text) to service_role;
