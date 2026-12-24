-- =========================================================================
-- قانون تاهيرو v8.24 — الصورة الشخصية، والتعليق بميزات المنشور وبالردود، ومنشورات المجموعات في الصفحة العامة
--
-- الصورة الشخصية: خمس صور يختار منها المستخدم عند التسجيل، ومتى شاء بعده. «البذرة» (seed) التي كانت ترسم الختم في اللوحة العالمية
--   والغرف و«مجتمع القانونيين» صار رقمها من 1 إلى 5 يعني إحدى الصور؛ فـ qt_avatar_set يكتبه لاسمه المستعار (qt_profiles) ولملفه في
--   المجتمع (qt_cm_users) معاً، وترسم له النسخ القديمة من التطبيق ختماً كما كانت. ولا رفع لصور شخصية إطلاقاً.
-- التعليق كالمنشور: أعجبني ولم يعجبني، وإهداء توكن لصاحبه، واقتباسه في منشور، ومشاركته، وحفظه، والإبلاغ والحظر والحذف، وإرفاق
--   سؤال من البنك أو مادة من النصوص القانونية أو قرار لمحكمة النقض؛ والرد على التعليق (الردود تحت التعليق، والرد على رد يُذكر فيه
--   صاحبه). ويمر بطبقتي الإشراف كما كان، وحدّه 3000 حرف. والهدايا اليومية حدّ واحد للمنشورات والتعليقات معاً.
-- المجموعات في الصفحة العامة: منشورات المجموعات النشطة، العامة والخاصة، تظهر في الصفحة العامة وفي ملفات أصحابها ولمن يتابعهم.
--   ومنشور المجموعة الخاصة يقرؤه كل أحد، والتفاعل معه (التعليق وقراءة تعليقاته، والإعجاب، والإهداء، والحفظ، والمشاركة) لأعضائها
--   وحدهم («locked» لغيرهم)، ولا يُقتبس خارجها كما كان. وقائمة أعضاء المجموعة الخاصة لأعضائها كما كانت. ومصدر TAHIRO AI من المجتمع
--   منشورات خارج المجموعات كما في v8.23.
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261224000000_qanoun_tahiro_v823.sql
-- =========================================================================

-- ---------- 1) الصورة الشخصية ----------
-- p_seed: رقم الصورة (1 إلى 5)، أو بذرة الختم المرسوم إن عاد إليه (عدد غير سالب في 32 بتاً)؛ لاسمه المستعار وحده، ثم لملفه في المجتمع
create or replace function public.qt_avatar_set(p_alias text, p_seed bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_p int := 0; v_c int := 0;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if p_seed is null or p_seed < 0 or p_seed > 4294967295 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if not qt_cm_hit('avatar', 30, true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  update qt_profiles set seed = p_seed where alias = btrim(coalesce(p_alias, '')) and owner = me;
  get diagnostics v_p = row_count;
  if v_p = 0 then return jsonb_build_object('ok', false, 'why', 'alias'); end if;      -- اسم ليس لهذا الحساب
  update qt_cm_users set seed = p_seed where uid = me and name_norm not like 'deleted:%';
  get diagnostics v_c = row_count;
  return jsonb_build_object('ok', true, 'alias', v_p > 0, 'cm', v_c > 0, 'seed', p_seed);
end $$;

-- ---------- 2) الظهور والتفاعل ----------
create or replace function public.qt_cm_gmem(p_gid bigint, me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select me is not null and p_gid is not null and exists (select 1 from qt_cm_group_members m where m.group_id = p_gid and m.uid = me);
$$;
-- محتوى المجموعة يُقرأ: نشطة، عامة كانت أو خاصة (v8.24؛ وكانت الخاصة لأعضائها)
create or replace function public.qt_cm_gvis(p_gid bigint, me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from qt_cm_groups g where g.id = p_gid and g.status = 'active');
$$;
-- منشور يُقرأ: منشور، وصاحبه غير موقوف، ولا حظر بينهما، ومجموعته (إن كانت) نشطة
create or replace function public.qt_cm_pvis(p public.qt_cm_posts, me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p.status = 'published'
     and not coalesce((select u.is_banned from qt_cm_users u where u.uid = p.uid), true)
     and not qt_cm_blocked(me, p.uid)
     and (p.group_id is null or qt_cm_gvis(p.group_id, me));
$$;
-- التفاعل مع منشور يُقرأ: خارج المجموعات، أو في مجموعة عامة، أو عضواً في المجموعة الخاصة
create or replace function public.qt_cm_pint(p public.qt_cm_posts, me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select qt_cm_pvis(p, me)
     and (p.group_id is null or exists (select 1 from qt_cm_groups g where g.id = p.group_id and g.visibility = 'public') or qt_cm_gmem(p.group_id, me));
$$;

-- ---------- 3) التعليق: الأعمدة والجداول والعدادات ----------
alter table public.qt_cm_comments add column if not exists parent_id bigint references public.qt_cm_comments(id) on delete cascade;
alter table public.qt_cm_comments add column if not exists reply_uid uuid references auth.users(id) on delete set null;
alter table public.qt_cm_comments add column if not exists qid text;
alter table public.qt_cm_comments add column if not exists ref_kind text;
alter table public.qt_cm_comments add column if not exists ref_id text;
alter table public.qt_cm_comments add column if not exists likes_count int not null default 0;
alter table public.qt_cm_comments add column if not exists dislikes_count int not null default 0;
alter table public.qt_cm_comments add column if not exists replies_count int not null default 0;
alter table public.qt_cm_comments add column if not exists ai_tokens_received int not null default 0;
alter table public.qt_cm_comments add column if not exists quotes_count int not null default 0;
alter table public.qt_cm_comments add column if not exists shares_count int not null default 0;
alter table public.qt_cm_comments add column if not exists saves_count int not null default 0;
alter table public.qt_cm_comments drop constraint if exists qt_cm_comments_body_check,
  add constraint qt_cm_comments_body_check check (char_length(body) between 1 and 3000);
do $$ begin
  alter table public.qt_cm_comments add constraint qt_cm_comments_ref check (
    (ref_kind is null and ref_id is null) or (ref_kind in ('law', 'ju') and char_length(ref_id) between 3 and 80));
exception when duplicate_object then null; end $$;
create index if not exists qt_cm_comments_parent on public.qt_cm_comments (parent_id) where parent_id is not null;
-- منشور يقتبس تعليقاً (v8.24): يُمحى نص الاقتباس إن حُذف التعليق، كما في اقتباس المنشور
alter table public.qt_cm_posts add column if not exists quoted_comment_id bigint references public.qt_cm_comments(id) on delete set null;
create index if not exists qt_cm_posts_qcomment on public.qt_cm_posts (quoted_comment_id) where quoted_comment_id is not null;

create table if not exists public.qt_cm_creactions (
  comment_id bigint not null references public.qt_cm_comments(id) on delete cascade,
  uid        uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('like', 'dislike')),
  at         timestamptz not null default now(),
  primary key (comment_id, uid)
);
create index if not exists qt_cm_creactions_uid on public.qt_cm_creactions (uid);
create table if not exists public.qt_cm_cgifts (
  id         bigint generated always as identity primary key,
  comment_id bigint not null references public.qt_cm_comments(id) on delete cascade,
  sender     uuid references auth.users(id) on delete set null,
  recipient  uuid not null references auth.users(id) on delete cascade,
  amount     int not null default 1 check (amount = 1),
  at         timestamptz not null default now(),
  unique (comment_id, sender)
);
create index if not exists qt_cm_cgifts_sender on public.qt_cm_cgifts (sender, at);
create table if not exists public.qt_cm_csaves (
  uid        uuid not null references auth.users(id) on delete cascade,
  comment_id bigint not null references public.qt_cm_comments(id) on delete cascade,
  at         timestamptz not null default now(),
  primary key (uid, comment_id)
);
create table if not exists public.qt_cm_cshares (
  uid        uuid not null references auth.users(id) on delete cascade,
  comment_id bigint not null references public.qt_cm_comments(id) on delete cascade,
  at         timestamptz not null default now(),
  primary key (uid, comment_id)
);
alter table public.qt_cm_creactions enable row level security;
alter table public.qt_cm_cgifts enable row level security;
alter table public.qt_cm_csaves enable row level security;
alter table public.qt_cm_cshares enable row level security;
revoke all on public.qt_cm_creactions, public.qt_cm_cgifts, public.qt_cm_csaves, public.qt_cm_cshares from anon, authenticated;
grant select, insert, update, delete on public.qt_cm_creactions, public.qt_cm_cgifts, public.qt_cm_csaves, public.qt_cm_cshares to service_role;

-- عدد تعليقات المنشور، وعدد ردود التعليق (المنشور منها وحده)
create or replace function public.qt_cm_t_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare o boolean := false; n boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') then o := old.status = 'published'; end if;
  if tg_op in ('INSERT', 'UPDATE') then n := new.status = 'published'; end if;
  if o and not n then
    update qt_cm_posts set comments_count = greatest(0, comments_count - 1) where id = old.post_id;
    if old.parent_id is not null then update qt_cm_comments set replies_count = greatest(0, replies_count - 1) where id = old.parent_id; end if;
  elsif n and not o then
    update qt_cm_posts set comments_count = comments_count + 1 where id = new.post_id;
    if new.parent_id is not null then update qt_cm_comments set replies_count = replies_count + 1 where id = new.parent_id; end if;
  end if;
  return null;
end $$;

create or replace function public.qt_cm_t_creact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update qt_cm_comments set likes_count = greatest(0, likes_count - (old.kind = 'like')::int),
                              dislikes_count = greatest(0, dislikes_count - (old.kind = 'dislike')::int) where id = old.comment_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update qt_cm_comments set likes_count = likes_count + (new.kind = 'like')::int,
                              dislikes_count = dislikes_count + (new.kind = 'dislike')::int where id = new.comment_id;
  end if;
  return null;
end $$;
drop trigger if exists qt_cm_creact_a on public.qt_cm_creactions;
create trigger qt_cm_creact_a after insert or update or delete on public.qt_cm_creactions for each row execute function public.qt_cm_t_creact();

create or replace function public.qt_cm_t_ccount() returns trigger
language plpgsql security definer set search_path = public as $$
declare d int := case when tg_op = 'INSERT' then 1 else -1 end; r record;
begin
  if tg_op = 'INSERT' then r := new; else r := old; end if;
  if tg_table_name = 'qt_cm_cgifts' then update qt_cm_comments set ai_tokens_received = greatest(0, ai_tokens_received + d) where id = r.comment_id;
  elsif tg_table_name = 'qt_cm_csaves' then update qt_cm_comments set saves_count = greatest(0, saves_count + d) where id = r.comment_id;
  elsif tg_table_name = 'qt_cm_cshares' then update qt_cm_comments set shares_count = greatest(0, shares_count + d) where id = r.comment_id;
  end if;
  return null;
end $$;
drop trigger if exists qt_cm_cgift_a on public.qt_cm_cgifts;
create trigger qt_cm_cgift_a after insert or delete on public.qt_cm_cgifts for each row execute function public.qt_cm_t_ccount();
drop trigger if exists qt_cm_csave_a on public.qt_cm_csaves;
create trigger qt_cm_csave_a after insert or delete on public.qt_cm_csaves for each row execute function public.qt_cm_t_ccount();
drop trigger if exists qt_cm_cshare_a on public.qt_cm_cshares;
create trigger qt_cm_cshare_a after insert or delete on public.qt_cm_cshares for each row execute function public.qt_cm_t_ccount();
-- التعليق المحذوف (ومعه ردوده إذا حذفه المؤلف أو حُذف منشوره): بلاغاته المفتوحة تُغلق، فلا تبقى معلّقة في لوحة الإشراف دون هدف
create or replace function public.qt_cm_t_cgone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update qt_cm_reports set status = 'actioned', decided_at = now() where target_kind = 'comment' and target_id = old.id and status = 'open';
  return null;
end $$;
drop trigger if exists qt_cm_cgone_a on public.qt_cm_comments;
create trigger qt_cm_cgone_a after delete on public.qt_cm_comments for each row execute function public.qt_cm_t_cgone();

-- اقتباس التعليق في عدّاد التعليق (والمنشور كما كان)
create or replace function public.qt_cm_t_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare o boolean := false; n boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') then o := old.status = 'published'; end if;
  if tg_op in ('INSERT', 'UPDATE') then n := new.status = 'published'; end if;
  if o and not n then
    update qt_cm_users set posts_count = greatest(0, posts_count - 1) where uid = old.uid;
    if old.group_id is not null then update qt_cm_groups set posts_count = greatest(0, posts_count - 1) where id = old.group_id; end if;
    if old.post_type = 'quote' and old.quoted_post_id is not null then
      update qt_cm_posts set quotes_count = greatest(0, quotes_count - 1) where id = old.quoted_post_id;
    end if;
    if old.post_type = 'quote' and old.quoted_comment_id is not null then
      update qt_cm_comments set quotes_count = greatest(0, quotes_count - 1) where id = old.quoted_comment_id;
    end if;
  elsif n and not o then
    update qt_cm_users set posts_count = posts_count + 1 where uid = new.uid;
    if new.group_id is not null then update qt_cm_groups set posts_count = posts_count + 1 where id = new.group_id; end if;
    if new.post_type = 'quote' and new.quoted_post_id is not null then
      update qt_cm_posts set quotes_count = quotes_count + 1 where id = new.quoted_post_id;
    end if;
    if new.post_type = 'quote' and new.quoted_comment_id is not null then
      update qt_cm_comments set quotes_count = quotes_count + 1 where id = new.quoted_comment_id;
    end if;
  end if;
  return null;
end $$;

-- النص المُطبَّع وكلمات البحث (v8.23)، ونص الاقتباس يُمحى إن حُذف المنشور أو التعليق المقتبَس
create or replace function public.qt_cm_t_post_b() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title or new.body is distinct from old.body then
    new.norm := qt_cm_norm(new.title || ' ' || new.body);
    new.tk := qt_toks(new.title || ' ' || new.body);
  elsif new.tk is null then
    new.tk := qt_toks(new.title || ' ' || new.body);
  end if;
  if tg_op = 'UPDATE' and new.post_type = 'quote' and ((new.quoted_post_id is null and old.quoted_post_id is not null)
                                                       or (new.quoted_comment_id is null and old.quoted_comment_id is not null)) then
    new.quote_snapshot := null;
  end if;
  return new;
end $$;

-- ---------- 4) البطاقات ----------
-- مرفق (مادة أو قرار) من صيغته: {kind, id}، أو {} إن لم يصح، أو null إن لم يكن
create or replace function public.qt_cm_refparse(p_ref text) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if p_ref is null then return null; end if;
  if p_ref ~ '^law:[a-z_]{2,40}:[^:]{1,30}$' then
    v := substr(p_ref, 5);
    if exists (select 1 from qt_law_articles a where a.slug = split_part(v, ':', 1) and a.n = substr(v, strpos(v, ':') + 1) and a.body <> '') then
      return array['law', v];
    end if;
  elsif p_ref ~ '^ju:[0-9]{8}-[0-9-]{1,24}$' then
    v := substr(p_ref, 4);
    if exists (select 1 from qt_juris j where j.id = v) then return array['ju', v]; end if;
  end if;
  return '{}'::text[];
end $$;

-- بطاقة المنشور: كما في v8.23، ومعها ظهور المجموعة (gvis) وقفلها لغير أعضائها (lock)، واقتباس التعليق
create or replace function public.qt_cm_pj(p public.qt_cm_posts, me uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'uid', p.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed,
    'at', coalesce(p.published_at, p.created_at), 'cat', p.category, 'title', p.title,
    'body', case when p_full or char_length(p.body) <= 700 then p.body else left(p.body, 600) end,
    'long', not p_full and char_length(p.body) > 700,
    'qid', p.qid, 'ref', qt_cm_refj(p.ref_kind, p.ref_id), 'gid', p.group_id, 'gname', g.name, 'gvis', g.visibility,
    'lock', p.group_id is not null and g.visibility = 'private' and not qt_cm_gmem(p.group_id, me),
    'type', p.post_type,
    'quote', case when p.post_type <> 'quote' then null
                  when p.quoted_comment_id is not null then
                    case when oc.id is not null and oc.status = 'published' and not coalesce(ocu.is_banned, true) and not qt_cm_blocked(me, oc.uid)
                              and ocp.id is not null and qt_cm_pvis(ocp, me) and (ocp.group_id is null or ocg.visibility = 'public')
                      then jsonb_build_object('ok', true, 'kind', 'comment', 'cid', oc.id, 'id', oc.post_id, 'uid', oc.uid, 'name', ocu.name,
                             'ttl', ocu.title, 'seed', ocu.seed, 'cat', 'comment', 'title', coalesce(p.quote_snapshot->>'post_title', ''),
                             'excerpt', p.quote_snapshot->>'excerpt', 'at', oc.created_at)
                      else jsonb_build_object('ok', false) end
                  when o.id is not null and qt_cm_pvis(o, me)
                       and (o.group_id is null or (select gg.visibility from qt_cm_groups gg where gg.id = o.group_id) = 'public')
                    then jsonb_build_object('ok', true, 'kind', 'post', 'id', o.id, 'uid', o.uid, 'name', ou.name, 'ttl', ou.title, 'seed', ou.seed,
                           'cat', p.quote_snapshot->>'category', 'title', coalesce(p.quote_snapshot->>'title', ''),
                           'excerpt', p.quote_snapshot->>'excerpt', 'at', o.published_at)
                  else jsonb_build_object('ok', false) end,
    'n', jsonb_build_object('like', p.likes_count, 'dislike', p.dislikes_count, 'comment', p.comments_count, 'gift', p.ai_tokens_received,
                            'quote', p.quotes_count, 'share', p.shares_count),
    'my', case when me is null then null else jsonb_build_object(
            'react', (select r.kind from qt_cm_reactions r where r.post_id = p.id and r.uid = me),
            'gift', exists (select 1 from qt_cm_token_gifts x where x.post_id = p.id and x.sender = me),
            'ogift', case when o.id is not null then exists (select 1 from qt_cm_token_gifts x where x.post_id = o.id and x.sender = me)
                          when oc.id is not null then exists (select 1 from qt_cm_cgifts x where x.comment_id = oc.id and x.sender = me)
                          else false end,
            'saved', exists (select 1 from qt_cm_saves s where s.post_id = p.id and s.uid = me)) end,
    'rel', qt_cm_rel(me, p.uid),
    'own', case when p.uid = me then jsonb_build_object('status', p.status, 'reason', p.mod_reason, 'note', p.mod_note) else null end)
  from qt_cm_users u
  left join qt_cm_groups g on g.id = p.group_id
  left join qt_cm_posts o on o.id = p.quoted_post_id
  left join qt_cm_users ou on ou.uid = o.uid
  left join qt_cm_comments oc on oc.id = p.quoted_comment_id
  left join qt_cm_users ocu on ocu.uid = oc.uid
  left join qt_cm_posts ocp on ocp.id = oc.post_id
  left join qt_cm_groups ocg on ocg.id = ocp.group_id
  where u.uid = p.uid;
$$;

-- بطاقة التعليق: الكاتب، والرد على من، والمرفق، والعدادات، وتفاعلي أنا، وعلاقتي بالكاتب، ولصاحبه حالته
create or replace function public.qt_cm_cj(c public.qt_cm_comments, me uuid, p_post_uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'pid', c.post_id, 'parent', c.parent_id, 'uid', c.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed,
    'at', c.created_at, 'body', c.body, 'self', c.uid = me, 'del', c.uid = me or p_post_uid = me,
    'to', case when c.reply_uid is not null and c.reply_uid <> c.uid then
            (select jsonb_build_object('uid', ru.uid, 'name', ru.name) from qt_cm_users ru where ru.uid = c.reply_uid) end,
    'qid', c.qid, 'ref', qt_cm_refj(c.ref_kind, c.ref_id),
    'n', jsonb_build_object('like', c.likes_count, 'dislike', c.dislikes_count, 'reply', c.replies_count, 'gift', c.ai_tokens_received,
                            'quote', c.quotes_count, 'share', c.shares_count),
    'my', case when me is null then null else jsonb_build_object(
            'react', (select r.kind from qt_cm_creactions r where r.comment_id = c.id and r.uid = me),
            'gift', exists (select 1 from qt_cm_cgifts x where x.comment_id = c.id and x.sender = me),
            'saved', exists (select 1 from qt_cm_csaves s where s.comment_id = c.id and s.uid = me)) end,
    'rel', qt_cm_rel(me, c.uid),
    'own', case when c.uid = me then jsonb_build_object('status', c.status, 'reason', c.mod_reason) end)
  from qt_cm_users u where u.uid = c.uid;
$$;

-- تعليق يُرى: منشور، وصاحبه غير موقوف، ولا حظر؛ أو تعليقي أنا بحالته
create or replace function public.qt_cm_cvis(c public.qt_cm_comments, me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (c.status = 'published' and not coalesce((select u.is_banned from qt_cm_users u where u.uid = c.uid), true) and not qt_cm_blocked(me, c.uid))
      or (c.uid = me and c.status <> 'deleted');
$$;

-- ---------- 5) القراءة ----------
-- الصفحة العامة ومن أتابعهم وملف المستخدم: منشوراته خارج المجموعات وفي المجموعات النشطة (العامة والخاصة)
create or replace function public.qt_cm_feed(p_scope text default 'all', p_cat text default '', p_q text default '', p_sort text default 'new',
  p_gid bigint default null, p_uid uuid default null, p_offset int default 0, p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); v_lim int := least(greatest(coalesce(p_limit, 20), 1), 30); v_off int := least(greatest(coalesce(p_offset, 0), 0), 3000);
  v_top boolean := coalesce(p_sort, 'new') = 'top'; v_toks text[]; v_rows jsonb; v_n int;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if p_scope = 'group' and (p_gid is null or not qt_cm_gvis(p_gid, me)) then return jsonb_build_object('ok', false, 'why', 'group'); end if;
  select coalesce(array_agg(t), '{}'::text[]) into v_toks from (select t from unnest(qt_cm_toks(p_q)) t where char_length(t) >= 2 limit 5) x;
  select coalesce(jsonb_agg(qt_cm_pj(c.p, me, false) order by c.k desc nulls last, c.pa desc, c.pid desc), '[]'::jsonb), count(*)
    into v_rows, v_n
    from (select p, case when v_top then p.likes_count * 2 + p.comments_count * 3 + p.ai_tokens_received * 4 + p.quotes_count * 3
                                          + p.shares_count + p.saves_count - p.dislikes_count end as k,
                 p.published_at as pa, p.id as pid
            from qt_cm_posts p join qt_cm_users u on u.uid = p.uid left join qt_cm_groups g on g.id = p.group_id
           where p.status = 'published' and not u.is_banned and not qt_cm_blocked(me, p.uid)
             and (p.group_id is null or g.status = 'active')
             and case coalesce(p_scope, 'all')
                   when 'group' then p.group_id = p_gid
                   when 'user' then p.uid = p_uid
                   when 'following' then exists (select 1 from qt_cm_follows f where f.follower = me and f.followee = p.uid)
                   when 'saved' then exists (select 1 from qt_cm_saves s where s.uid = me and s.post_id = p.id)
                   else true end
             and (coalesce(p_cat, '') = '' or p.category = p_cat)
             and (not v_top or p.published_at > now() - interval '30 days')
             and not exists (select 1 from unnest(v_toks) t where position(t in p.norm) = 0 and position(t in qt_cm_norm(u.name)) = 0)
           order by k desc nulls last, p.published_at desc, p.id desc
           offset v_off limit v_lim + 1) c;
  if v_n > v_lim then
    select coalesce(jsonb_agg(e order by i), '[]'::jsonb) into v_rows from jsonb_array_elements(v_rows) with ordinality x(e, i) where i <= v_lim;
  end if;
  return jsonb_build_object('ok', true, 'items', v_rows, 'more', v_n > v_lim);
end $$;

-- منشور واحد بنصه كاملاً، وتعليقاته وردودها (التعليق ثم ردوده)؛ ومنشور المجموعة الخاصة لغير أعضائها دون تعليقاته (locked)
create or replace function public.qt_cm_post(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); p qt_cm_posts; v_in boolean;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select * into p from qt_cm_posts where id = p_id;
  if not found or not (qt_cm_pvis(p, me) or (p.uid = me and p.status <> 'deleted')) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  v_in := p.uid = me or qt_cm_pint(p, me);
  return jsonb_build_object('ok', true, 'post', qt_cm_pj(p, me, true), 'locked', not v_in,
    'comments', case when not v_in then '[]'::jsonb else coalesce((
      select jsonb_agg(qt_cm_cj(c, me, p.uid) order by coalesce(c.parent_id, c.id), c.id)
        from qt_cm_comments c
       where c.id in (select c0.id from qt_cm_comments c0 where c0.post_id = p.id order by c0.id desc limit 400)
         and qt_cm_cvis(c, me)
         and (c.parent_id is null or exists (select 1 from qt_cm_comments pc where pc.id = c.parent_id and qt_cm_cvis(pc, me)))), '[]'::jsonb) end);
end $$;

-- المجموعة: كما كانت، ومعها read (منشوراتها تُقرأ للجميع في v8.24)؛ وقائمة أعضاء الخاصة لأعضائها
create or replace function public.qt_cm_group(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); g qt_cm_groups; v_role text;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select * into g from qt_cm_groups where id = p_id;
  if not found or g.status = 'deleted' or (g.status <> 'active' and g.owner_id is distinct from me) or qt_cm_blocked(me, g.owner_id) then
    return jsonb_build_object('ok', false, 'why', 'gone');
  end if;
  select m.role into v_role from qt_cm_group_members m where m.group_id = p_id and m.uid = me;
  return jsonb_build_object('ok', true, 'group', qt_cm_gj(g, me), 'see', g.visibility = 'public' or v_role is not null,
    'read', g.status = 'active', 'act', g.visibility = 'public' or v_role is not null,
    'members', case when g.visibility = 'public' or v_role is not null then coalesce((
        select jsonb_agg(jsonb_build_object('uid', u.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'role', m.role)
                         order by case m.role when 'owner' then 1 when 'mod' then 2 else 3 end, m.joined_at)
          from (select * from qt_cm_group_members m0 where m0.group_id = p_id order by case m0.role when 'owner' then 1 when 'mod' then 2 else 3 end, m0.joined_at limit 60) m
          join qt_cm_users u on u.uid = m.uid where not qt_cm_blocked(me, u.uid)), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- تعليقاتي المحفوظة: التعليق، وعنوان منشوره
create or replace function public.qt_cm_csaved(p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); v_rows jsonb; v_n int; v_off int := least(greatest(coalesce(p_offset, 0), 0), 3000);
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb), count(*) into v_rows, v_n
    from (select qt_cm_cj(c, me, p.uid) || jsonb_build_object('ptitle', coalesce(nullif(p.title, ''), left(regexp_replace(p.body, '\s+', ' ', 'g'), 90))) as j,
                 s.at
            from qt_cm_csaves s join qt_cm_comments c on c.id = s.comment_id join qt_cm_posts p on p.id = c.post_id
           where s.uid = me and c.status = 'published' and qt_cm_cvis(c, me) and qt_cm_pint(p, me)
           order by s.at desc offset v_off limit 21) x;
  if v_n > 20 then v_rows := v_rows - 20; end if;
  return jsonb_build_object('ok', true, 'items', v_rows, 'more', v_n > 20);
end $$;

-- ---------- 6) الكتابة ----------
-- النشر: كما في v8.23، ومعه اقتباس تعليق (p_qcomment)؛ وتعليق المجموعة الخاصة لا يُقتبس خارجها كمنشورها
drop function if exists public.qt_cm_post_create(text, text, text, bigint, text, bigint, text);
create or replace function public.qt_cm_post_create(p_cat text, p_title text, p_body text, p_gid bigint default null,
  p_qid text default null, p_quote bigint default null, p_ref text default null, p_qcomment bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(true); v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, '')); v_cat text := coalesce(p_cat, ''); o qt_cm_posts; ou qt_cm_users; oc qt_cm_comments; l jsonb;
  v_status text; v_reason text; v_id bigint; v_snap jsonb; v_rk text; v_ri text; v_r text[];
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_qcomment is not null and (p_quote is not null or p_qid is not null or p_ref is not null) then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if p_ref is not null then
    if p_quote is not null or p_qid is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    v_r := qt_cm_refparse(p_ref);
    if cardinality(v_r) <> 2 then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
    v_rk := v_r[1]; v_ri := v_r[2];
  end if;
  if p_qcomment is not null then
    v_cat := 'quote';
    select * into oc from qt_cm_comments where id = p_qcomment;
    if not found or oc.status <> 'published' then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if qt_cm_blocked(me, oc.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
    if exists (select 1 from qt_cm_users u where u.uid = oc.uid and u.is_banned) then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    select * into o from qt_cm_posts where id = oc.post_id;
    if not found or not qt_cm_pint(o, me) then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if o.group_id is not null and (select g.visibility from qt_cm_groups g where g.id = o.group_id) = 'private' then
      return jsonb_build_object('ok', false, 'why', 'private');
    end if;
    if p_gid is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    select * into ou from qt_cm_users where uid = oc.uid;
    v_snap := jsonb_build_object('kind', 'comment', 'comment_id', oc.id, 'author_id', oc.uid, 'author_name', ou.name, 'category', 'comment',
                                 'excerpt', left(oc.body, 280), 'post_id', o.id,
                                 'post_title', coalesce(nullif(o.title, ''), left(regexp_replace(o.body, '\s+', ' ', 'g'), 90)));
    if char_length(v_body) < 2 or char_length(v_body) > 2000 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  elsif p_quote is not null then
    v_cat := 'quote';
    select * into o from qt_cm_posts where id = p_quote;
    if not found then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if qt_cm_blocked(me, o.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
    if not qt_cm_pvis(o, me) then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if o.group_id is not null and (select g.visibility from qt_cm_groups g where g.id = o.group_id) = 'private' then
      return jsonb_build_object('ok', false, 'why', 'private');
    end if;
    if p_gid is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    select * into ou from qt_cm_users where uid = o.uid;
    v_snap := jsonb_build_object('author_id', o.uid, 'author_name', ou.name, 'category', o.category, 'title', o.title, 'excerpt', left(o.body, 280));
    if char_length(v_body) < 2 or char_length(v_body) > 2000 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  else
    if v_cat not in ('article', 'discussion', 'qcm', 'update') then return jsonb_build_object('ok', false, 'why', 'cat'); end if;
    -- منشور يشارك مادة أو قراراً يكفيه تعليق قصير (المرفق هو المحتوى)
    if char_length(v_body) < (2 + 8 * (v_rk is null)::int) or char_length(v_body) > 6000 then
      return jsonb_build_object('ok', false, 'why', 'len');
    end if;
  end if;
  if char_length(v_title) > 120 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  if p_qid is not null and (v_cat <> 'qcm' or not exists (select 1 from qt_kb k where k.id = p_qid)) then
    return jsonb_build_object('ok', false, 'why', 'qid');
  end if;
  if p_gid is not null and not exists (select 1 from qt_cm_group_members m join qt_cm_groups g on g.id = m.group_id
                                        where m.group_id = p_gid and m.uid = me and g.status = 'active') then
    return jsonb_build_object('ok', false, 'why', 'group');
  end if;
  l := qt_cm_l1(v_title || E'\n' || v_body);
  if l->>'act' = 'reject' then return jsonb_build_object('ok', false, 'why', l->>'why'); end if;
  if not qt_cm_hit('post', qt_cm_lim('posts_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  if l->>'act' = 'review' then v_status := 'pending_review'; v_reason := 'L1:' || (l->>'why'); else v_status := 'checking'; end if;
  insert into qt_cm_posts (uid, group_id, post_type, category, title, body, qid, quoted_post_id, quoted_comment_id, quote_snapshot, ref_kind, ref_id,
                           status, mod_reason, mod_by, mod_at)
  values (me, p_gid, case when p_quote is null and p_qcomment is null then 'original' else 'quote' end, v_cat, v_title, v_body, p_qid,
          p_quote, p_qcomment, v_snap, v_rk, v_ri,
          v_status, v_reason, case when v_reason is not null then 'l1' end, case when v_reason is not null then now() end)
  returning id into v_id;
  if v_reason is not null then
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason) values ('system', 'l1_review', 'post', v_id, me, l->>'why');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status, 'why', l->>'why');
end $$;

-- التعليق: على المنشور (p_parent null) أو رداً على تعليق (والرد على رد يُعلَّق تحت التعليق نفسه ويُذكر صاحب الرد)، ومرفق واحد
-- اختياري: سؤال من البنك (p_qid) أو مادة أو قرار (p_ref)؛ وفي المجموعة الخاصة لأعضائها وحدهم
drop function if exists public.qt_cm_comment_create(bigint, text);
create or replace function public.qt_cm_comment_create(p_post bigint, p_body text, p_parent bigint default null, p_qid text default null,
  p_ref text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(true); p qt_cm_posts; pc qt_cm_comments; v_body text := btrim(coalesce(p_body, '')); l jsonb;
  v_status text; v_reason text; v_id bigint; v_parent bigint; v_to uuid; v_r text[];
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if qt_cm_blocked(me, p.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  if not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if not qt_cm_pint(p, me) then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  if p_parent is not null then
    select * into pc from qt_cm_comments where id = p_parent and post_id = p_post;
    if not found or pc.status <> 'published' or exists (select 1 from qt_cm_users u where u.uid = pc.uid and u.is_banned) then
      return jsonb_build_object('ok', false, 'why', 'gone');
    end if;
    if qt_cm_blocked(me, pc.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
    v_parent := coalesce(pc.parent_id, pc.id); v_to := pc.uid;
  end if;
  if p_qid is not null and p_ref is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if p_qid is not null and not exists (select 1 from qt_kb k where k.id = p_qid) then return jsonb_build_object('ok', false, 'why', 'qid'); end if;
  v_r := qt_cm_refparse(p_ref);
  if v_r is not null and cardinality(v_r) <> 2 then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
  if char_length(v_body) < 1 or char_length(v_body) > 3000 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  l := qt_cm_l1(v_body);
  if l->>'act' = 'reject' then return jsonb_build_object('ok', false, 'why', l->>'why'); end if;
  if not qt_cm_hit('comment', qt_cm_lim('comments_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  if l->>'act' = 'review' then v_status := 'pending_review'; v_reason := 'L1:' || (l->>'why'); else v_status := 'checking'; end if;
  insert into qt_cm_comments (post_id, uid, body, parent_id, reply_uid, qid, ref_kind, ref_id, status, mod_reason, mod_by, mod_at)
  values (p_post, me, v_body, v_parent, v_to, p_qid, v_r[1], v_r[2], v_status, v_reason,
          case when v_reason is not null then 'l1' end, case when v_reason is not null then now() end)
  returning id into v_id;
  if v_reason is not null then
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason) values ('system', 'l1_review', 'comment', v_id, me, l->>'why');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status, 'why', l->>'why', 'parent', v_parent);
end $$;

-- حذف تعليق (صاحبه، أو صاحب المنشور): يُحذف بردوده وبلاغاتها
create or replace function public.qt_cm_comment_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if not exists (select 1 from qt_cm_comments c join qt_cm_posts p on p.id = c.post_id where c.id = p_id and (c.uid = me or p.uid = me)) then
    return jsonb_build_object('ok', false, 'why', 'gone');
  end if;
  delete from qt_cm_reports where target_kind = 'comment' and target_id in (select id from qt_cm_comments where id = p_id or parent_id = p_id);
  delete from qt_cm_comments where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- التعليق الذي يتفاعل معه هذا المستخدم: منشور يُرى، ومنشوره يُتفاعل معه (أو why)
create or replace function public.qt_cm_cact(p_id bigint, me uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare c qt_cm_comments; p qt_cm_posts;
begin
  select * into c from qt_cm_comments where id = p_id;
  if not found or c.status <> 'published' or exists (select 1 from qt_cm_users u where u.uid = c.uid and u.is_banned) then return 'gone'; end if;
  if qt_cm_blocked(me, c.uid) then return 'blocked'; end if;
  select * into p from qt_cm_posts where id = c.post_id;
  if not found or not qt_cm_pvis(p, me) then return 'gone'; end if;
  if not qt_cm_pint(p, me) then return 'locked'; end if;
  return null;
end $$;

create or replace function public.qt_cm_comment_react(p_id bigint, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); v_old text; v_new text; c qt_cm_comments;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_kind not in ('like', 'dislike') then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  v_err := qt_cm_cact(p_id, me);
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if (select x.uid from qt_cm_comments x where x.id = p_id) = me then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  perform pg_advisory_xact_lock(hashtext('qt_cm_cr:' || p_id::text || ':' || me::text));
  if not qt_cm_hit('react', qt_cm_lim('react_hour'), true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  select r.kind into v_old from qt_cm_creactions r where r.comment_id = p_id and r.uid = me;
  if v_old = p_kind then delete from qt_cm_creactions where comment_id = p_id and uid = me; v_new := null;
  elsif v_old is null then insert into qt_cm_creactions (comment_id, uid, kind) values (p_id, me, p_kind); v_new := p_kind;
  else update qt_cm_creactions set kind = p_kind, at = now() where comment_id = p_id and uid = me; v_new := p_kind;
  end if;
  select * into c from qt_cm_comments where id = p_id;
  return jsonb_build_object('ok', true, 'my', v_new, 'like', c.likes_count, 'dislike', c.dislikes_count);
end $$;

-- عدد الهدايا التي أرسلها المستخدم اليوم (بتوقيت المغرب): في المنشورات والتعليقات معاً
create or replace function public.qt_cm_gifts_today(me uuid) returns int
language sql stable security definer set search_path = public as $$
  select ((select count(*) from qt_cm_token_gifts g where g.sender = me and g.at >= (qt_tok_day())::timestamp at time zone 'Africa/Casablanca')
        + (select count(*) from qt_cm_cgifts g where g.sender = me and g.at >= (qt_tok_day())::timestamp at time zone 'Africa/Casablanca'))::int;
$$;

-- إهداء 1 توكن لصاحب التعليق: كالمنشور (مرة لكل تعليق، ولا لنفسه، ولا بين محظورَين، والحد اليومي واحد)، بنقل ذري بين المحفظتين
create or replace function public.qt_cm_comment_gift(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); c qt_cm_comments; v_sb int; v_rb int;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  v_err := qt_cm_cact(p_id, me);
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into c from qt_cm_comments where id = p_id;
  if c.uid = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if exists (select 1 from qt_cm_cgifts g where g.comment_id = c.id and g.sender = me) then return jsonb_build_object('ok', false, 'why', 'already'); end if;
  if qt_cm_gifts_today(me) >= qt_cm_lim('gifts_day') then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || least(me::text, c.uid::text)));
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || greatest(me::text, c.uid::text)));
  begin
    update qt_tok_wallet set bal = bal - 1, spent = spent + 1, updated_at = now() where uid = me and bal >= 1 returning bal into v_sb;
    if v_sb is null then
      return jsonb_build_object('ok', false, 'why', 'tokens', 'bal', coalesce((select w.bal from qt_tok_wallet w where w.uid = me), 0));
    end if;
    perform qt_tok_open(c.uid);
    update qt_tok_wallet set bal = bal + 1, earned = earned + 1, updated_at = now() where uid = c.uid returning bal into v_rb;
    insert into qt_tok_ledger (uid, delta, bal, why, via, ref) values (me, -1, v_sb, 'cm_gift_out', 'server', 'cmc:' || c.id),
                                                                     (c.uid, 1, v_rb, 'cm_gift_in', 'server', 'cmc:' || c.id);
    insert into qt_cm_cgifts (comment_id, sender, recipient) values (c.id, me, c.uid);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'why', 'already');
  end;
  return jsonb_build_object('ok', true, 'comment', c.id, 'bal', v_sb, 'n', (select x.ai_tokens_received from qt_cm_comments x where x.id = c.id));
end $$;

-- إهداء المنشور: كما في v8.21، والحد اليومي مشترك مع هدايا التعليقات؛ ولا إهداء لمنشور في مجموعة خاصة لغير أعضائها
create or replace function public.qt_cm_gift(p_post bigint, p_to text default 'author') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts; v_sb int; v_rb int;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if coalesce(p_to, 'author') = 'original' then
    if p.post_type <> 'quote' or p.quoted_post_id is null or not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
    select * into p from qt_cm_posts where id = p.quoted_post_id;
    if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  end if;
  if p.uid = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if qt_cm_blocked(me, p.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  if not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if not qt_cm_pint(p, me) then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  if exists (select 1 from qt_cm_token_gifts g where g.post_id = p.id and g.sender = me) then return jsonb_build_object('ok', false, 'why', 'already'); end if;
  if qt_cm_gifts_today(me) >= qt_cm_lim('gifts_day') then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || least(me::text, p.uid::text)));
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || greatest(me::text, p.uid::text)));
  begin
    update qt_tok_wallet set bal = bal - 1, spent = spent + 1, updated_at = now() where uid = me and bal >= 1 returning bal into v_sb;
    if v_sb is null then
      return jsonb_build_object('ok', false, 'why', 'tokens', 'bal', coalesce((select w.bal from qt_tok_wallet w where w.uid = me), 0));
    end if;
    perform qt_tok_open(p.uid);
    update qt_tok_wallet set bal = bal + 1, earned = earned + 1, updated_at = now() where uid = p.uid returning bal into v_rb;
    insert into qt_tok_ledger (uid, delta, bal, why, via, ref) values (me, -1, v_sb, 'cm_gift_out', 'server', 'cm:' || p.id),
                                                                     (p.uid, 1, v_rb, 'cm_gift_in', 'server', 'cm:' || p.id);
    insert into qt_cm_token_gifts (post_id, sender, recipient) values (p.id, me, p.uid);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'why', 'already');
  end;
  return jsonb_build_object('ok', true, 'post', p.id, 'bal', v_sb, 'n', (select x.ai_tokens_received from qt_cm_posts x where x.id = p.id));
end $$;

-- الإعجاب بالمنشور: كما في v8.21، ولا تفاعل مع منشور في مجموعة خاصة لغير أعضائها
create or replace function public.qt_cm_react(p_post bigint, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts; v_old text; v_new text;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_kind not in ('like', 'dislike') then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found or not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if not qt_cm_pint(p, me) then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  if p.uid = me then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  perform pg_advisory_xact_lock(hashtext('qt_cm_r:' || p_post::text || ':' || me::text));
  if not qt_cm_hit('react', qt_cm_lim('react_hour'), true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  select r.kind into v_old from qt_cm_reactions r where r.post_id = p_post and r.uid = me;
  if v_old = p_kind then delete from qt_cm_reactions where post_id = p_post and uid = me; v_new := null;
  elsif v_old is null then insert into qt_cm_reactions (post_id, uid, kind) values (p_post, me, p_kind); v_new := p_kind;
  else update qt_cm_reactions set kind = p_kind, at = now() where post_id = p_post and uid = me; v_new := p_kind;
  end if;
  select * into p from qt_cm_posts where id = p_post;
  return jsonb_build_object('ok', true, 'my', v_new, 'like', p.likes_count, 'dislike', p.dislikes_count);
end $$;

-- حفظ المنشور ومشاركته: كما كانا، ولمن يتفاعل معه (التفاعل في المجموعة الخاصة لأعضائها)
create or replace function public.qt_cm_save(p_post bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts; v_on boolean;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found or not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if not qt_cm_pint(p, me) then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  if not qt_cm_hit('save', qt_cm_lim('save_hour'), true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  delete from qt_cm_saves where uid = me and post_id = p_post;
  if found then v_on := false; else insert into qt_cm_saves (uid, post_id) values (me, p_post); v_on := true; end if;
  return jsonb_build_object('ok', true, 'saved', v_on);
end $$;
create or replace function public.qt_cm_share(p_post bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found or not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if not qt_cm_pint(p, me) then return jsonb_build_object('ok', false, 'why', 'locked'); end if;
  insert into qt_cm_shares (uid, post_id) values (me, p_post) on conflict do nothing;
  return jsonb_build_object('ok', true, 'n', (select x.shares_count from qt_cm_posts x where x.id = p_post));
end $$;

create or replace function public.qt_cm_comment_save(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); v_on boolean;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  v_err := qt_cm_cact(p_id, me);
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if not qt_cm_hit('save', qt_cm_lim('save_hour'), true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  delete from qt_cm_csaves where uid = me and comment_id = p_id;
  if found then v_on := false; else insert into qt_cm_csaves (uid, comment_id) values (me, p_id); v_on := true; end if;
  return jsonb_build_object('ok', true, 'saved', v_on);
end $$;
create or replace function public.qt_cm_comment_share(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false);
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  v_err := qt_cm_cact(p_id, me);
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  insert into qt_cm_cshares (uid, comment_id) values (me, p_id) on conflict do nothing;
  return jsonb_build_object('ok', true, 'n', (select x.shares_count from qt_cm_comments x where x.id = p_id));
end $$;

-- ---------- 7) حذف بيانات المجتمع: ومعها تفاعلات التعليقات وحفظها ومشاركاتها (والهدايا تبقى في العدّاد دون اسم مرسلها) ----------
create or replace function public.qt_cm_wipe(me uuid, p_keep_ban boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_banned boolean;
begin
  if me is null then return false; end if;
  select u.is_banned into v_banned from qt_cm_users u where u.uid = me;
  delete from qt_cm_group_join_requests where uid = me;
  delete from qt_cm_group_members where uid = me;
  delete from qt_cm_reports where target_uid = me;
  update qt_cm_reports set reporter = null where reporter = me;
  delete from qt_cm_reports where target_kind = 'comment' and target_id in (select c.id from qt_cm_comments c join qt_cm_posts p on p.id = c.post_id where p.uid = me);
  delete from qt_cm_reports where target_kind = 'comment' and target_id in (select c.id from qt_cm_comments c
                                                                             where c.parent_id in (select x.id from qt_cm_comments x where x.uid = me));
  delete from qt_cm_posts where uid = me;
  delete from qt_cm_comments where uid = me;
  delete from qt_cm_reactions where uid = me;
  delete from qt_cm_creactions where uid = me;
  update qt_cm_token_gifts set sender = null where sender = me;
  update qt_cm_cgifts set sender = null where sender = me;
  delete from qt_cm_saves where uid = me;
  delete from qt_cm_shares where uid = me;
  delete from qt_cm_csaves where uid = me;
  delete from qt_cm_cshares where uid = me;
  update qt_cm_comments set reply_uid = null where reply_uid = me;
  delete from qt_cm_follows where follower = me or followee = me;
  delete from qt_cm_friend_requests where from_uid = me or to_uid = me;
  delete from qt_cm_friends where a = me or b = me;
  delete from qt_cm_blocks where blocker = me;
  delete from qt_cm_qcm_challenges where challenger_id = me or opponent_id = me;
  delete from qt_cm_rate where uid = me;
  update qt_cm_moderation_logs set target_uid = null where target_uid = me;
  if coalesce(v_banned, false) and p_keep_ban then
    update qt_cm_users set name = 'deleted ' || substr(md5(me::text), 1, 8), name_norm = 'deleted:' || me::text, title = '', seed = 0,
           eula_v = null, eula_at = null, posts_count = 0, followers_count = 0, following_count = 0, friends_count = 0 where uid = me;
    return true;
  end if;
  delete from qt_cm_users where uid = me;
  return false;
end $$;

-- ---------- 8) الصلاحيات ----------
revoke all on public.qt_cm_creactions, public.qt_cm_cgifts, public.qt_cm_csaves, public.qt_cm_cshares from anon, authenticated;
revoke execute on function public.qt_avatar_set(text,bigint), public.qt_cm_gmem(bigint,uuid), public.qt_cm_gvis(bigint,uuid),
  public.qt_cm_pvis(public.qt_cm_posts,uuid), public.qt_cm_pint(public.qt_cm_posts,uuid), public.qt_cm_t_comment(), public.qt_cm_t_creact(),
  public.qt_cm_t_ccount(), public.qt_cm_t_cgone(), public.qt_cm_t_post(), public.qt_cm_t_post_b(), public.qt_cm_refparse(text), public.qt_cm_pj(public.qt_cm_posts,uuid,boolean),
  public.qt_cm_cj(public.qt_cm_comments,uuid,uuid), public.qt_cm_cvis(public.qt_cm_comments,uuid), public.qt_cm_feed(text,text,text,text,bigint,uuid,int,int),
  public.qt_cm_post(bigint), public.qt_cm_group(bigint), public.qt_cm_csaved(int),
  public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint), public.qt_cm_comment_create(bigint,text,bigint,text,text),
  public.qt_cm_comment_delete(bigint), public.qt_cm_cact(bigint,uuid), public.qt_cm_comment_react(bigint,text), public.qt_cm_gifts_today(uuid),
  public.qt_cm_comment_gift(bigint), public.qt_cm_gift(bigint,text), public.qt_cm_react(bigint,text), public.qt_cm_save(bigint), public.qt_cm_share(bigint),
  public.qt_cm_comment_save(bigint), public.qt_cm_comment_share(bigint), public.qt_cm_wipe(uuid,boolean)
  from public, anon, authenticated;
-- التطبيق (جلسة مسجّلة: الاسم المستعار وGoogle معاً؛ والكتابة تتحقق داخلها من Google والإيقاف والموافقة)
grant execute on function public.qt_avatar_set(text,bigint), public.qt_cm_feed(text,text,text,text,bigint,uuid,int,int), public.qt_cm_post(bigint),
  public.qt_cm_group(bigint), public.qt_cm_csaved(int), public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint),
  public.qt_cm_comment_create(bigint,text,bigint,text,text), public.qt_cm_comment_delete(bigint), public.qt_cm_comment_react(bigint,text),
  public.qt_cm_comment_gift(bigint), public.qt_cm_gift(bigint,text), public.qt_cm_react(bigint,text), public.qt_cm_save(bigint),
  public.qt_cm_share(bigint), public.qt_cm_comment_save(bigint), public.qt_cm_comment_share(bigint) to authenticated;
