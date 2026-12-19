-- =========================================================================
-- قانون تاهيرو v8.12 — المكتبة الخاصة لـ TAHIRO AI: مقاطع من مراجع فقهية (كتب وأطروحات ومقالات ودروس ونماذج أسئلة)
-- يقرؤها الخادم وحده ليفهم TAHIRO AI ويشرح، ولا تُعرض: لا في التطبيق ولا في الموقع ولا في المستودع العام.
-- المقاطع من private/doctrine/ على جهاز المؤلف (تحمّلها أداة النشر، الخطوة 5د)؛ والجواب لا ينقل منها حرفياً ولا يسمّي مصادرها.
-- كل شيء هنا للخادم وحده (service_role): لا يقرأ العميل الجداول ولا يستدعي الدوال.
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261219000000_qanoun_tahiro_v811.sql
-- =========================================================================

create table if not exists public.qt_doc (
  id     text primary key,                         -- «d07-00123»: المرجع ثم رقم المقطع
  doc    text not null,                            -- «d07»
  page   int,                                      -- صفحة بداية المقطع في المرجع (للمؤلف وحده)
  lang   text not null default 'ar',               -- ar | fr
  body   text not null,                            -- نص المقطع (نحو 1200 حرف)
  stamp  text,
  tsv    tsvector generated always as (to_tsvector('arabic', public.qt_norm(body))) stored
);
create index if not exists qt_doc_tsv on public.qt_doc using gin (tsv);
create index if not exists qt_doc_doc on public.qt_doc (doc);
-- المراجع نفسها (العنوان والنوع للمؤلف وحده: لا يصلان إلى النموذج ولا إلى العميل)
create table if not exists public.qt_doc_src (
  doc    text primary key,
  title  text,
  kind   text,                                     -- book | thesis | article | guide | qcm | official | pages
  lang   text,
  pages  int,
  stamp  text
);
-- تواتر كل جذر في المقاطع: الجذر النادر أثقل في الترتيب (كما في مكتبة القرارات)
create table if not exists public.qt_doc_df (word text primary key, ndoc int not null);
alter table public.qt_doc     enable row level security;
alter table public.qt_doc_src enable row level security;
alter table public.qt_doc_df  enable row level security;
revoke all on public.qt_doc, public.qt_doc_src, public.qt_doc_df from anon, authenticated;

-- تحميل دفعة مقاطع (أداة النشر): يُكتب كل مقطع فوق ما كان بالمعرّف نفسه
create or replace function public.qt_doc_load(p_rows jsonb, p_stamp text) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  insert into qt_doc (id, doc, page, lang, body, stamp)
  select r->>'id', r->>'doc', case when coalesce(r->>'page', '') ~ '^\d{1,5}$' then (r->>'page')::int end,
         case when r->>'lang' = 'fr' then 'fr' else 'ar' end, left(r->>'text', 4000), p_stamp
    from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) r
   where coalesce(r->>'id', '') ~ '^[a-z0-9]{1,12}-[0-9]{1,6}$' and coalesce(r->>'doc', '') ~ '^[a-z0-9]{1,12}$'
     and length(coalesce(r->>'text', '')) >= 40
  on conflict (id) do update set doc = excluded.doc, page = excluded.page, lang = excluded.lang, body = excluded.body, stamp = excluded.stamp;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.qt_doc_src_load(p_docs jsonb, p_stamp text) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  insert into qt_doc_src (doc, title, kind, lang, pages, stamp)
  select r->>'doc', left(r->>'title', 300), left(r->>'kind', 20), left(r->>'lang', 4),
         case when coalesce(r->>'pages', '') ~ '^\d{1,6}$' then (r->>'pages')::int end, p_stamp
    from jsonb_array_elements(case when jsonb_typeof(p_docs) = 'array' then p_docs else '[]'::jsonb end) r
   where coalesce(r->>'doc', '') ~ '^[a-z0-9]{1,12}$'
  on conflict (doc) do update set title = excluded.title, kind = excluded.kind, lang = excluded.lang, pages = excluded.pages, stamp = excluded.stamp;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- نسخة المكتبة على الخادم (واحدة لكل المقاطع، أو لا شيء): أداة النشر لا تعيد التحميل إن لم يتغير شيء
create or replace function public.qt_doc_stamp() returns text
language sql stable security definer set search_path = public as $$
  select min(stamp) from qt_doc having count(*) > 0 and count(distinct stamp) = 1;
$$;

-- بعد تحميل كل المقاطع: حذف ما لم يعد في المكتبة، وتحديث تواتر الجذور، وإبطال أجوبة الدردشة المحفوظة (تُبنى بالمعارف الجديدة)
create or replace function public.qt_doc_prune(p_stamp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  delete from qt_doc where stamp is distinct from p_stamp;
  get diagnostics d = row_count;
  delete from qt_doc_src where stamp is distinct from p_stamp;
  delete from qt_doc_df;
  insert into qt_doc_df (word, ndoc) select word, ndoc from ts_stat('select tsv from public.qt_doc');
  delete from qt_ai_cache where kind = 'chat';
  return jsonb_build_object('removed', d, 'chunks', (select count(*) from qt_doc), 'docs', (select count(distinct doc) from qt_doc));
end $$;

-- البحث: جذور السؤال (وعبارات البحث القانونية) على نص مُطبَّع، وترتيب بوزن ندرة كل جذر (IDF). لا يُقبل مقطع إلا إن طابق
-- ثلث وزن السؤال على الأقل وثلاثة جذور منه (أو كلها إن كانت أقل)؛ ومقطعان على الأكثر من المرجع الواحد.
create or replace function public.qt_doc_search(p_q text, p_limit int default 3)
returns table(id text, doc text, body text, score real)
language sql stable security definer set search_path = public as $$
  with q as (
    select lx, case when cardinality(lx) > 0
                    then to_tsquery('arabic', (select string_agg(quote_literal(l), ' | ') from unnest(lx) l)) end as tq
      from (select tsvector_to_array(to_tsvector('arabic', qt_norm(left(coalesce(p_q, ''), 4000)))) as lx) t
  ), w as (
    select l, ln(1 + ((select count(*) from qt_doc) - coalesce(d.ndoc, 0) + 0.5) / (coalesce(d.ndoc, 0) + 0.5)) as idf
      from q, unnest(q.lx) l left join qt_doc_df d on d.word = l
  ), c0 as (
    select x.id, x.doc, x.body, x.tsv
      from qt_doc x, q
     where q.tq is not null and x.tsv @@ q.tq
     order by ts_rank_cd(x.tsv, q.tq, 1) desc
     limit 300
  ), c as (
    select c0.id, c0.doc, c0.body,
           (select coalesce(sum(w.idf), 0) from w where c0.tsv @@ to_tsquery('arabic', quote_literal(w.l))) as sc,
           (select count(*) from w where c0.tsv @@ to_tsquery('arabic', quote_literal(w.l)))::int as hits,
           (select coalesce(sum(w.idf), 0) from w) as tot,
           (select count(*) from w)::int as nw
      from c0
  ), r as (
    select c.*, row_number() over (partition by c.doc order by c.sc desc) as k
      from c
     where c.sc >= 0.34 * c.tot and c.hits >= least(3, c.nw)
  )
  select r.id, r.doc, r.body, (r.sc / greatest(r.tot, 0.001))::real as score
    from r
   where r.k <= 2
   order by score desc, r.id
   limit least(greatest(coalesce(p_limit, 3), 1), 6);
$$;

revoke execute on function public.qt_doc_load(jsonb,text), public.qt_doc_src_load(jsonb,text), public.qt_doc_stamp(),
  public.qt_doc_prune(text), public.qt_doc_search(text,int) from public, anon, authenticated;
grant select, insert, update, delete on public.qt_doc, public.qt_doc_src, public.qt_doc_df to service_role;
grant execute on function public.qt_doc_load(jsonb,text), public.qt_doc_src_load(jsonb,text), public.qt_doc_stamp(),
  public.qt_doc_prune(text), public.qt_doc_search(text,int) to service_role;
