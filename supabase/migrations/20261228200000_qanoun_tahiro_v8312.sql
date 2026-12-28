-- =========================================================================
-- قانون تاهيرو v8.31.2 — الحزمة الإضافية تحلّ محل النسخة القديمة من مراجعها نفسها في المكتبة الأصلية
--
-- لماذا: أجزاء «الدليل العملي لقانون المسطرة المدنية الجديد 58.25» الثلاثة كانت في المكتبة الأصلية منذ v8.13 بنص أقدم
--   (الجزء الثاني بخط لا يُقرأ). حزمة v8.31.1 (cpc5825) حمّلت مقاطعها الجديدة بالمعرّفات نفسها فحلّت محل أكثرها، فلم يزد العدد،
--   وبقيت من النص القديم مقاطع في آخر الأجزاء حيث كان أطول (نحو خمسين في نسخة v8.13)، يجدها البحث فتزاحم النص الجديد.
-- qt_doc_pack_claim: يحذف من المكتبة الأصلية كل مقطع لمرجع تحمله الحزمة، فيبقى للمرجع نص الحزمة وحده. لا يحذف شيئاً من مرجع
--   ليس له في الحزمة مقطع على الخادم (فلا يضيع مرجع لم تُحمَّل حزمته)، ولا يمس حزمة أخرى. وأداة النشر (tools/doctrine-upload.mjs)
--   تترك هذه المراجع من المكتبة الأصلية حين تعيد رفعها، فلا تعود نسختها القديمة.
-- للخادم وحده (service_role). قابلة لإعادة التشغيل، وتُطبَّق بعد 20261228100000_qanoun_tahiro_v8311.sql
-- =========================================================================

create or replace function public.qt_doc_pack_claim(p_pack text, p_docs text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  if coalesce(p_pack, '') !~ '^[a-z0-9-]{1,24}$' or p_docs is null then
    return jsonb_build_object('ok', false, 'why', 'input');
  end if;
  delete from qt_doc q
   where q.doc = any(p_docs) and coalesce(q.stamp, '') not like 'add:%'
     and exists (select 1 from qt_doc a where a.doc = q.doc and a.stamp like 'add:' || p_pack || ':%');
  get diagnostics d = row_count;
  if d > 0 then
    -- كما بعد كل تحميل (qt_doc_prune): تواتر الجذور على المكتبة كلها، وإبطال أجوبة الدردشة المحفوظة
    delete from qt_doc_df;
    insert into qt_doc_df (word, ndoc) select word, ndoc from ts_stat('select tsv from public.qt_doc');
    delete from qt_ai_cache where kind = 'chat';
  end if;
  return jsonb_build_object('ok', true, 'removed', d,
                            'chunks', (select count(*) from qt_doc where stamp like 'add:' || p_pack || ':%'),
                            'total', (select count(*) from qt_doc));
end $$;

revoke execute on function public.qt_doc_pack_claim(text, text[]) from public, anon, authenticated;
grant execute on function public.qt_doc_pack_claim(text, text[]) to service_role;
