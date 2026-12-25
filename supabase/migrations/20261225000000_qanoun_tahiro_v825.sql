-- =========================================================================
-- قانون تاهيرو v8.25 — الصورة الشخصية المرفوعة، ونوع المنشور «عادي»، والحساب الرسمي ومحتواه الأول في «مجتمع القانونيين»
--
-- الصورة الشخصية: لمن دخل بحساب Google أن يرفع صورته (من جهازه أو صورة حسابه في Google)، بعد فحصها آلياً في الدالة qt-ai. تُحفظ
--   في حاوية qt-avatars العامة (Supabase Storage) باسم عشوائي p/<pid بأساس 36>، ورقمها في «البذرة» نفسها: 2^40 + pid، فتمر في اللوحات
--   والغرف والمجتمع دون تغيير في جداولها، وترسم لها النسخ القديمة أيقونة. وقاعدة واحدة تحرس كل كتابة للبذرة (qt_profiles وqt_cm_users):
--   بذرة صورة لا تقبل إلا لصاحبها وصورته الحالية، والبذرة 9 (شارة التطبيق) للحساب الرسمي وحده. والصورة القديمة تُعلَّم للحذف حين
--   تُستبدل أو يختار صاحبها أيقونة أو يحذف حسابه، وتحذفها الدالتان من الحاوية.
-- نوع المنشور «عادي» (general): مع المقال والنقاش وسؤال QCM والمستجد. ويُرسل إلى النسخ القديمة نقاشاً، ومعه gen للنسخ الجديدة.
-- الحساب الرسمي «فريق قانون تاهيرو»: حساب بلا بريد ولا كلمة مرور ولا هوية دخول (لا يدخل به أحد)، ينشر محتوى أول من مكتبة التطبيق
--   نفسها: ست مجموعات عامة واثنا عشر منشوراً وتعليقات منه بتلميحات ومراجع. ولا تفاعلات مصطنعة ولا حسابات طلبة وهمية. ولا يُهدى إليه توكن.
--   ومنشوراته لا تُعرض مصدراً من المجتمع تحت جواب TAHIRO AI (مصدرها المكتبة نفسها، وTAHIRO AI يبحث فيها مباشرة).
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261224200000_qanoun_tahiro_v824.sql
-- =========================================================================

-- ---------- 0) الحساب الرسمي ----------
create or replace function public.qt_official() returns uuid
language sql immutable as $$ select 'a0000000-0000-4000-8000-000000000001'::uuid $$;

-- ---------- 1) الصور الشخصية ----------
create table if not exists public.qt_photos (
  pid        bigint primary key check (pid between 1 and 4294967295),
  uid        uuid references auth.users(id) on delete set null,
  status     text not null default 'pending' check (status in ('pending', 'live', 'gone')),
  src        text not null default 'upload' check (src in ('upload', 'google')),
  mime       text not null default 'image/webp' check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  bytes      int not null default 0 check (bytes between 0 and 262144),
  model      text,
  created_at timestamptz not null default now(),
  live_at    timestamptz,
  gone_at    timestamptz,
  swept_at   timestamptz                    -- حُذف ملفها من الحاوية؛ يبقى الصف يومين ليُحسب في حد اليوم
);
alter table public.qt_photos add column if not exists swept_at timestamptz;
create index if not exists qt_photos_uid on public.qt_photos (uid, status);
drop index if exists public.qt_photos_due;
create index if not exists qt_photos_due2 on public.qt_photos (created_at) where status <> 'live' and swept_at is null;
alter table public.qt_photos enable row level security;
revoke all on public.qt_photos from anon, authenticated;
grant all on public.qt_photos to service_role;

-- رقم الصورة من البذرة: البذرة 2^40 + pid
create or replace function public.qt_photo_pid(p_seed bigint) returns bigint
language sql immutable as $$
  select case when p_seed > 1099511627776 and p_seed < 1099511627776 + 4294967296 then p_seed - 1099511627776 end $$;

-- حارس البذرة: صورة لغير صاحبها أو صورة لم تعد صورته، أو شارة الحساب الرسمي لغيره، لا تُكتب؛ وتبقى البذرة السابقة (أو 0 لصف جديد)
create or replace function public.qt_t_seed_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_pid bigint := qt_photo_pid(new.seed);
begin
  if tg_op = 'UPDATE' and new.seed is not distinct from old.seed then return new; end if;
  v_owner := case when tg_table_name = 'qt_profiles' then (to_jsonb(new)->>'owner')::uuid else (to_jsonb(new)->>'uid')::uuid end;
  if (new.seed = 9 and v_owner is distinct from qt_official())
     or (v_pid is not null and not exists (select 1 from qt_photos f where f.pid = v_pid and f.uid = v_owner and f.status = 'live')) then
    new.seed := case when tg_op = 'UPDATE' then old.seed else 0 end;
  end if;
  return new;
end $$;
drop trigger if exists qt_seed_guard_b on public.qt_profiles;
create trigger qt_seed_guard_b before insert or update of seed on public.qt_profiles for each row execute function public.qt_t_seed_guard();
drop trigger if exists qt_seed_guard_b on public.qt_cm_users;
create trigger qt_seed_guard_b before insert or update of seed on public.qt_cm_users for each row execute function public.qt_t_seed_guard();

-- صور اليوم لصاحبها (يُفحص قبل الفحص الآلي): ست في اليوم، ولحساب Google وحده
create or replace function public.qt_photo_quota(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare n int;
begin
  if p_uid is null or not qt_cm_google(p_uid) then return jsonb_build_object('ok', false, 'why', 'google'); end if;
  select count(*) into n from qt_photos where uid = p_uid and created_at > now() - interval '1 day';
  if n >= 6 then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  return jsonb_build_object('ok', true, 'left', 6 - n);
end $$;

-- حجز رقم لصورة فُحصت: يُحفظ قبل رفعها، فلا يبقى في الحاوية ملف لا يعرفه الجدول
create or replace function public.qt_photo_new(p_uid uuid, p_src text, p_mime text, p_bytes int, p_model text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_pid bigint; v_q jsonb := qt_photo_quota(p_uid); i int := 0;
begin
  if not (v_q->>'ok')::boolean then return v_q; end if;
  loop
    v_pid := 1 + floor(random() * 4294967294)::bigint;
    begin
      insert into qt_photos (pid, uid, status, src, mime, bytes, model)
      values (v_pid, p_uid, 'pending', case when p_src = 'google' then 'google' else 'upload' end, p_mime, coalesce(p_bytes, 0), left(p_model, 80));
      exit;
    exception when unique_violation then
      i := i + 1;
      if i > 6 then return jsonb_build_object('ok', false, 'why', 'busy'); end if;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'pid', v_pid);
end $$;

-- الصورة رُفعت: صارت صورة صاحبها في اسمه المستعار وفي ملفه في المجتمع، وصورته السابقة تُعلَّم للحذف
create or replace function public.qt_photo_set(p_uid uuid, p_pid bigint, p_alias text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_seed bigint := 1099511627776 + p_pid; v_old bigint[]; n_pr int := 0; n_cm int := 0;
begin
  update qt_photos set status = 'live', live_at = now() where pid = p_pid and uid = p_uid and status = 'pending';
  if not found then return jsonb_build_object('ok', false, 'why', 'state'); end if;
  select coalesce(array_agg(f.pid), '{}'::bigint[]) into v_old from qt_photos f where f.uid = p_uid and f.status = 'live' and f.pid <> p_pid;
  update qt_photos set status = 'gone', gone_at = now() where pid = any (v_old);
  update qt_profiles set seed = v_seed
   where owner = p_uid and (alias = btrim(coalesce(p_alias, '')) or qt_photo_pid(seed) = any (v_old));
  get diagnostics n_pr = row_count;
  update qt_cm_users set seed = v_seed where uid = p_uid and name_norm not like 'deleted:%';
  get diagnostics n_cm = row_count;
  return jsonb_build_object('ok', true, 'seed', v_seed, 'alias', n_pr > 0, 'cm', n_cm > 0, 'old', to_jsonb(v_old));
end $$;

-- تعذّر الرفع بعد الحجز: يُعلَّم الرقم للحذف
create or replace function public.qt_photo_fail(p_pid bigint) returns void
language sql security definer set search_path = public as $$
  update qt_photos set status = 'gone', gone_at = now() where pid = p_pid and status = 'pending' $$;

-- إزالة الصورة (اختار صاحبها أيقونة، أو قرر المؤلف): تُعلَّم للحذف، وكل ما يدل عليها يأخذ الأيقونة p_seed، وإلا الأيقونة نفسها
-- التي يرسمها التطبيق مكان صورة تعذّر تحميلها (1 + رقمها mod 5)، فيرى صاحبها وغيره الأيقونة نفسها
create or replace function public.qt_photo_drop(p_uid uuid, p_seed bigint default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_old bigint[];
begin
  select coalesce(array_agg(f.pid), '{}'::bigint[]) into v_old from qt_photos f where f.uid = p_uid and f.status in ('live', 'pending');
  if cardinality(v_old) = 0 then return 0; end if;
  update qt_photos set status = 'gone', gone_at = now() where pid = any (v_old);
  update qt_profiles set seed = coalesce(p_seed, 1 + qt_photo_pid(seed) % 5) where owner = p_uid and qt_photo_pid(seed) = any (v_old);
  update qt_cm_users set seed = coalesce(p_seed, 1 + qt_photo_pid(seed) % 5) where uid = p_uid and qt_photo_pid(seed) = any (v_old);
  return cardinality(v_old);
end $$;

-- ما يُحذف من الحاوية: المستبدلة والمزالة، وصور الحسابات المحذوفة، والحجز الذي لم يكتمل منذ ساعة
create or replace function public.qt_photo_due(p_lim int default 20) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.pid order by x.k), '[]'::jsonb) from (
    select f.pid, coalesce(f.gone_at, f.created_at) as k from qt_photos f
     where f.swept_at is null
       and (f.status = 'gone' or f.uid is null or (f.status = 'pending' and f.created_at < now() - interval '1 hour'))
     order by coalesce(f.gone_at, f.created_at)
     limit least(greatest(coalesce(p_lim, 20), 1), 100)) x $$;
-- حُذفت ملفاتها من الحاوية: تُعلَّم، ويبقى الصف يومين ليُحسب في حد اليوم (فلا يصير الاستبدال باباً لرفع بلا حد)، ثم يُحذف
create or replace function public.qt_photo_purge(p_pids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update qt_photos set swept_at = now(), status = 'gone', gone_at = coalesce(gone_at, now())
   where pid = any (coalesce(p_pids, '{}'::bigint[])) and swept_at is null
     and (status = 'gone' or uid is null or (status = 'pending' and created_at < now() - interval '1 hour'));
  get diagnostics n = row_count;
  delete from qt_photos where swept_at < now() - interval '2 days';
  return n;
end $$;

-- الأيقونة (v8.25): رقمها من 1 إلى 5، أو بذرة من 32 بتاً ترسم لها النسخ الجديدة أيقونة تلقائية؛ واختيارها يُزيل الصورة المرفوعة
create or replace function public.qt_avatar_set(p_alias text, p_seed bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_p int := 0; v_c int := 0;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if p_seed is null or p_seed < 0 or p_seed > 4294967295 or p_seed = 9 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if not exists (select 1 from qt_profiles where alias = btrim(coalesce(p_alias, '')) and owner = me) then
    return jsonb_build_object('ok', false, 'why', 'alias');                         -- اسم ليس لهذا الحساب
  end if;
  if not qt_cm_hit('avatar', 30, true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  perform qt_photo_drop(me, p_seed);
  update qt_profiles set seed = p_seed where alias = btrim(coalesce(p_alias, '')) and owner = me;
  get diagnostics v_p = row_count;
  update qt_cm_users set seed = p_seed where uid = me and name_norm not like 'deleted:%';
  get diagnostics v_c = row_count;
  return jsonb_build_object('ok', true, 'alias', v_p > 0, 'cm', v_c > 0, 'seed', p_seed);
end $$;

-- حاوية الصور العامة (وإن تعذّر إنشاؤها هنا أنشأتها الدالة qt-ai عند أول صورة)
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('qt-avatars', 'qt-avatars', true, 262144, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
exception when others then raise notice 'qt-avatars: %', sqlerrm;
end $$;

-- ---------- 2) نوع المنشور «عادي» ----------
alter table public.qt_cm_posts drop constraint if exists qt_cm_posts_category_check;
alter table public.qt_cm_posts add constraint qt_cm_posts_category_check
  check (category in ('general', 'article', 'discussion', 'qcm', 'update', 'quote'));

-- بطاقة المنشور: «عادي» يصل النسخ القديمة نقاشاً (لا تعرف اسمه)، ومعه gen للنسخ الجديدة
create or replace function public.qt_cm_pj(p public.qt_cm_posts, me uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'uid', p.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed,
    'at', coalesce(p.published_at, p.created_at), 'cat', case when p.category = 'general' then 'discussion' else p.category end,
    'gen', p.category = 'general', 'title', p.title,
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
                           'cat', case when p.quote_snapshot->>'category' = 'general' then 'discussion' else p.quote_snapshot->>'category' end,
                           'gen', coalesce(p.quote_snapshot->>'category' = 'general', false), 'title', coalesce(p.quote_snapshot->>'title', ''),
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

-- النشر: «عادي» نوعاً خامساً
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
    if v_cat not in ('general', 'article', 'discussion', 'qcm', 'update') then return jsonb_build_object('ok', false, 'why', 'cat'); end if;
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

-- لا يُهدى توكن إلى الحساب الرسمي (لا يستعمله أحد)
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
  if p.uid = qt_official() then return jsonb_build_object('ok', false, 'why', 'official'); end if;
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

create or replace function public.qt_cm_comment_gift(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); c qt_cm_comments; v_sb int; v_rb int;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  v_err := qt_cm_cact(p_id, me);
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into c from qt_cm_comments where id = p_id;
  if c.uid = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if c.uid = qt_official() then return jsonb_build_object('ok', false, 'why', 'official'); end if;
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


-- ---------- 2ب) مصدر TAHIRO AI: منشورات الأعضاء وحدها ----------
-- منشورات الحساب الرسمي من مكتبة التطبيق نفسها، وTAHIRO AI يبحث في المكتبة مباشرة: فلا تُعرض تحت جوابه «من مجتمع القانونيين»
create or replace function public.qt_cm_find(p_q text, p_uid uuid default null, p_limit int default 3)
returns table(id bigint, title text, body text, cat text, name text, at timestamptz, ref_kind text, ref_id text, qid text, score real)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_n real; v_av real;
begin
  select count(*), coalesce(avg(cardinality(p.tk)), 50) into v_n, v_av from qt_cm_posts p
   where p.status = 'published' and p.group_id is null and p.uid <> qt_official() and p.tk is not null;
  if coalesce(v_n, 0) = 0 then return; end if;
  return query
  with q0 as (select distinct x.t from unnest(qt_toks(left(coalesce(p_q, ''), 2000))) x(t)),
  w0 as (select q0.t, strpos(q0.t, '_') > 0 as bi,
                (select count(*) from qt_cm_posts p where p.status = 'published' and p.group_id is null and p.uid <> qt_official() and p.tk @> array[q0.t]) as df
           from q0),
  w as (select w0.t, w0.bi, w0.df, ln(1 + (v_n - w0.df + 0.5) / (w0.df + 0.5)) * case when w0.bi then 0.6 else 1.0 end as idf
          from w0 where w0.df > 0),
  tot as (select coalesce(sum(w.idf) filter (where not w.bi), 0) as s, count(*) filter (where not w.bi) as nu from w),
  h as (
    select p.id as i0, sum(w.idf) as sc, count(*) filter (where not w.bi) as hu
      from w, qt_cm_posts p
     where p.status = 'published' and p.group_id is null and p.uid <> qt_official() and p.tk @> array[w.t] and (w.df <= 0.2 * v_n or v_n < 20)
     group by p.id
  )
  select p.id, p.title, left(p.body, 1500), p.category, u.name, p.published_at, p.ref_kind, p.ref_id, p.qid,
         (h.sc / greatest(tot.s, 0.001) / (1 + 0.3 * ln(1 + cardinality(p.tk) / greatest(v_av, 1))))::real
    from h join qt_cm_posts p on p.id = h.i0 join qt_cm_users u on u.uid = p.uid, tot
   where h.sc >= 0.5 * tot.s and h.hu >= least(2, tot.nu) and not u.is_banned
     and (p_uid is null or not qt_cm_blocked(p_uid, p.uid))
   order by 10 desc, p.published_at desc
   limit least(greatest(coalesce(p_limit, 3), 1), 6);
end $$;

-- ---------- 3) الحساب الرسمي «فريق قانون تاهيرو» ومحتواه الأول ----------
-- منشور أو تعليق من الحساب الرسمي، منشوراً مباشرة (كتبه فريق التطبيق من مكتبته)
-- المرجع بصيغته (law:<قانون>:<مادة> أو ju:<قرار>)، والسؤال برقمه في بنك التطبيق؛ والتطبيق يعرضهما من مكتبته ومكتبة الخادم
create or replace function pg_temp.qt_seed_ref(p_ref text) returns text[] language sql immutable as $$
  select case when p_ref ~ '^law:[a-z_]{2,40}:[^:]{1,30}$' then array['law', substr(p_ref, 5)]
              when p_ref ~ '^ju:[0-9]{8}-[0-9-]{1,24}$' then array['ju', substr(p_ref, 4)] end $$;
create or replace function pg_temp.qt_seed_post(p_gid bigint, p_cat text, p_title text, p_body text, p_qid text, p_ref text, p_min int)
returns bigint language plpgsql as $$
declare v_r text[] := pg_temp.qt_seed_ref(p_ref); v_id bigint; v_at timestamptz := now() - make_interval(mins => p_min);
begin
  insert into qt_cm_posts (uid, group_id, post_type, category, title, body, qid, ref_kind, ref_id, status, mod_by, mod_at, created_at, published_at)
  values (qt_official(), p_gid, 'original', p_cat, p_title, p_body, p_qid, v_r[1], v_r[2], 'published', 'seed', v_at, v_at, v_at)
  returning id into v_id;
  return v_id;
end $$;
create or replace function pg_temp.qt_seed_cmt(p_post bigint, p_body text, p_ref text, p_min int)
returns bigint language plpgsql as $$
declare v_r text[] := pg_temp.qt_seed_ref(p_ref); v_id bigint; v_at timestamptz := now() - make_interval(mins => p_min);
begin
  if p_post is null then return null; end if;
  insert into qt_cm_comments (post_id, uid, body, status, ref_kind, ref_id, mod_by, mod_at, created_at)
  values (p_post, qt_official(), p_body, 'published', v_r[1], v_r[2], 'seed', v_at, v_at)
  returning id into v_id;
  return v_id;
end $$;

do $$
declare
  v_uid uuid := qt_official(); v_cols text[]; c text; v_names text[]; v_vals text[]; r record; v_gid bigint; g jsonb := '{}'::jsonb;
  p2 bigint; p3 bigint; p5 bigint; p6 bigint; p8 bigint; p10 bigint;
  v_kv jsonb := jsonb_build_object(
    'instance_id', '00000000-0000-0000-0000-000000000000', 'aud', 'authenticated', 'role', 'authenticated',
    'raw_app_meta_data', '{"provider":"system","providers":[]}', 'raw_user_meta_data', '{"name":"فريق قانون تاهيرو","official":true}',
    'is_anonymous', 'false', 'is_sso_user', 'false', 'is_super_admin', 'false',
    'confirmation_token', '', 'recovery_token', '', 'email_change_token_new', '', 'email_change', '',
    'email_change_token_current', '', 'phone_change', '', 'phone_change_token', '', 'reauthentication_token', '');
begin
  -- 3أ) الحساب: صف في auth.users بالأعمدة الموجودة وحدها، بلا بريد ولا هاتف ولا كلمة مرور ولا هوية دخول
  if not exists (select 1 from auth.users where id = v_uid) then
    begin
      select coalesce(array_agg(column_name::text), '{}'::text[]) into v_cols from information_schema.columns
       where table_schema = 'auth' and table_name = 'users';
      v_names := array['id']; v_vals := array[quote_literal(v_uid::text)];
      for c in select jsonb_object_keys(v_kv) loop
        if c = any (v_cols) then v_names := v_names || quote_ident(c); v_vals := v_vals || quote_literal(v_kv->>c); end if;
      end loop;
      if 'created_at' = any (v_cols) then v_names := v_names || 'created_at'::text; v_vals := v_vals || 'now()'::text; end if;
      if 'updated_at' = any (v_cols) then v_names := v_names || 'updated_at'::text; v_vals := v_vals || 'now()'::text; end if;
      execute format('insert into auth.users (%s) values (%s)', array_to_string(v_names, ', '), array_to_string(v_vals, ', '));
    exception when others then
      raise notice 'qt official account: % (%)', sqlerrm, sqlstate;
      return;
    end;
  end if;
  -- 3ب) ملفه في المجتمع: الاسم محجوز للتطبيق (لا يقبله qt_cm_name_err لأحد)، وصورته شارة التطبيق (البذرة 9)
  begin
    insert into qt_cm_users (uid, name, name_norm, seed, eula_v, eula_at)
    values (v_uid, 'فريق قانون تاهيرو', qt_cm_norm('فريق قانون تاهيرو'), 9, qt_cm_eula_v(), now())
    on conflict (uid) do nothing;
  exception when others then
    raise notice 'qt official profile: % (%)', sqlerrm, sqlstate;
    return;
  end;
  if exists (select 1 from qt_cm_posts where uid = v_uid) or exists (select 1 from qt_cm_groups where owner_id = v_uid) then return; end if;

  -- 3ج) ست مجموعات عامة (ما سبق إليه مستخدم باسمه يُترك له)
  for r in select * from (values
      ('civil', 'القانون المدني والالتزامات', 'قانون الالتزامات والعقود: تكوين العقد وآثاره، والبطلان والإبطال، والمسؤولية المدنية، والتقادم، وضمان العيوب. نقاش أكاديمي وأسئلة QCM من بنك التطبيق.'),
      ('criminal', 'القانون الجنائي والمسطرة الجنائية', 'مجموعة القانون الجنائي وقانون المسطرة الجنائية: أركان الجريمة، والمحاولة والمساهمة والمشاركة، والعقوبات، ومراحل الدعوى العمومية.'),
      ('family', 'مدونة الأسرة', 'الزواج والطلاق والتطليق، والنسب والحضانة والنفقة، والميراث في مدونة الأسرة، بالنص والاجتهاد.'),
      ('labour', 'قانون الشغل', 'مدونة الشغل: عقد الشغل وفترة الاختبار، والفصل والتعويض، والأجر وساعات العمل، ونزاعات الشغل.'),
      ('public', 'القانون الدستوري والإداري', 'دستور 2011 والمؤسسات الدستورية، والقرارات الإدارية والطعن فيها، والجماعات الترابية.'),
      ('exams', 'التحضير للمباريات والامتحانات', 'مباريات الملحقين القضائيين والمحاماة والعدول والمفوضين القضائيين وامتحانات كليات الحقوق: تنظيم المراجعة وأسئلة QCM ونصائح عملية.')
    ) as v(k, name, descr)
  loop
    if not exists (select 1 from qt_cm_groups x where x.name_norm = qt_cm_norm(r.name) and x.status <> 'deleted') then
      insert into qt_cm_groups (owner_id, name, name_norm, description, visibility, status, mod_by, mod_at, created_at)
      values (v_uid, r.name, qt_cm_norm(r.name), r.descr, 'public', 'active', 'seed', now(), now() - interval '2 hours')
      returning id into v_gid;
      insert into qt_cm_group_members (group_id, uid, role, joined_at) values (v_gid, v_uid, 'owner', now() - interval '2 hours');
      g := g || jsonb_build_object(r.k, v_gid);
    end if;
  end loop;

  -- 3د) اثنا عشر منشوراً من نصوص المكتبة (الأحدث أولاً في الصفحة العامة)
  perform pg_temp.qt_seed_post(null, 'general', 'مرحباً بكم في «مجتمع القانونيين»',
'هذا فضاء للطلبة والباحثين والمهتمين بالقانون المغربي: نتناقش في النصوص والاجتهاد، ونتدرّب معاً على أسئلة QCM، ونتبادل المقالات والمستجدات التشريعية.

قبل أن تكتب:
• اختر نوع منشورك: منشور عادي، أو مقال قانوني، أو نقاش فقهي وتشريعي، أو سؤال QCM من بنك التطبيق، أو مستجد تشريعي.
• أرفق المادة أو القرار الذي تستند إليه، فيرجع إليه القارئ بضغطة.
• علّق على المنشورات، ورد على التعليقات، واقتبسها واحفظها وشاركها.
• منشورات المجموعات العامة والخاصة تظهر هنا أيضاً؛ ومنشور المجموعة الخاصة يقرؤه الجميع، والتعليق عليه والتفاعل معه لأعضائها.

ولا مكان هنا للإعلانات، ولا لطلب استشارة في قضية شخصية، ولا لما يسيء إلى أحد. وهذا الحساب، «فريق قانون تاهيرو»، هو الحساب الرسمي للتطبيق.

ابدأ بالانضمام إلى مجموعة تخصّك، أو أجب عن أحد أسئلة QCM في التعليقات.', null, null, 0);

  p2 := pg_temp.qt_seed_post(null, 'article', 'أجل دعوى ضمان العيوب في الحيوانات: ثلاثون يوماً من التسليم',
'اشترى شخص خروفاً فنفق في الليلة نفسها بسبب مرض، فرفع دعوى استرداد الثمن بعد أكثر من شهر ونصف من التسليم. الجواب في الفصل 573 من قانون الالتزامات والعقود (المرفق):

1. الدعوى الناشئة عن العيوب الموجبة للضمان، أو عن خلو المبيع من الصفات الموعود بها، ترفع في الأشياء المنقولة والحيوانات خلال 30 يوماً بعد التسليم، وإلا سقطت.
2. ويشترط الفصل أن يكون المشتري قد أرسل إلى البائع الإخطار المشار إليه في الفصل 553.
3. وفي العقارات صار الأجل، بعد تعديل 2024، سنتين من تاريخ التسليم، ولا يتجاوز في جميع الحالات خمس سنوات من تاريخ البيع.
4. ويسوغ للمتعاقدين تمديد هذه الآجال أو تقصيرها باتفاقهما.
5. ولا يحق للبائع سيئ النية أن يتمسك بدفوع التقادم المقررة في الفصل 573 (الفصل 574).

فالدعوى التي ترفع بعد أجل الثلاثين يوماً تسقط ولو ثبت العيب.

للنقاش: هل يبدأ الأجل من التسليم ولو لم يظهر العيب إلا بعده؟', null, 'law:doc:573', 7);

  p3 := pg_temp.qt_seed_post((g->>'labour')::bigint, 'qcm', 'سؤال QCM: فترة الاختبار',
'أجيبوا في التعليقات قبل فتح الحل: ما الذي يميّز فترة الاختبار في عقد الشغل؟ وهل يبقى إنهاؤها حراً دون قيد إذا قضى الأجير أسبوعاً في الشغل؟', 'LAB-240', null, 14);

  perform pg_temp.qt_seed_post(null, 'article', 'مدد فترة الاختبار في مدونة الشغل',
'تحدد المادة 14 من مدونة الشغل (المرفقة) مدد فترة الاختبار.

في العقود غير المحددة المدة:
• ثلاثة أشهر للأطر وأشباههم؛
• شهر ونصف للمستخدمين؛
• خمسة عشر يوماً للعمال.
ويمكن تجديد فترة الاختبار مرة واحدة.

وفي العقود المحددة المدة لا تتجاوز:
• يوماً واحداً عن كل أسبوع شغل، على ألا تتعدى أسبوعين، في العقود المبرمة لمدة تقل عن ستة أشهر؛
• شهراً واحداً في العقود المبرمة لمدة تفوق ستة أشهر.

ويمكن أن ينص عقد الشغل أو اتفاقية الشغل الجماعية أو النظام الداخلي على مدد أقل من هذه المدد.', null, 'law:labour:14', 21);

  p5 := pg_temp.qt_seed_post((g->>'family')::bigint, 'qcm', 'سؤال QCM: أهلية الزواج',
'متى تكتمل أهلية الزواج في مدونة الأسرة؟ أجيبوا في التعليقات، ثم ناقشوا: متى يجوز لقاضي الأسرة أن يأذن بالزواج دون هذا السن، وبأي شروط؟', 'FAM-481', null, 28);

  p6 := pg_temp.qt_seed_post((g->>'criminal')::bigint, 'qcm', 'سؤال QCM: العدول الاختياري عن الجريمة',
'متى يمنع العدول عن الجريمة العقاب على محاولتها؟ وما الفرق بين التوقف بإرادة الفاعل والتوقف لظروف خارجة عن إرادته؟ شاركونا جوابكم وتعليله.', 'PEN-054', null, 35);

  perform pg_temp.qt_seed_post(null, 'discussion', 'البطلان والإبطال في قانون الالتزامات والعقود: ما الفرق؟',
'سؤال يتكرر في الامتحانات: ما الفرق بين الالتزام الباطل بقوة القانون والالتزام القابل للإبطال؟

من النصوص:
• الفصل 306 (المرفق): الالتزام الباطل بقوة القانون لا ينتج أي أثر إلا استرداد ما دفع بغير حق تنفيذاً له، ويكون كذلك إذا نقصه أحد الأركان اللازمة لقيامه، أو إذا قرر القانون بطلانه في حالة خاصة.
• الفصل 310: إجازة الالتزام الباطل بقوة القانون أو التصديق عليه لا يكون لهما أدنى أثر.
• الفصل 311: لدعوى الإبطال محل في الحالات التي يحددها القانون، ومنها نقص الأهلية وعيوب الرضى، وتتقادم بسنة ما لم يحدد القانون أجلاً مخالفاً، ولا يكون لهذا التقادم محل إلا بين من كانوا أطرافاً في العقد.

للنقاش: لماذا تصح إجازة العقد القابل للإبطال ولا تصح إجازة العقد الباطل؟ وما الذي يشترطه الفصل 317 في الإجازة؟', null, 'law:doc:306', 42);

  p8 := pg_temp.qt_seed_post((g->>'public')::bigint, 'qcm', 'سؤال QCM: الطعن في القرارات الإدارية',
'أصدر رئيس جماعة قراراً تنظيمياً أضرّ بمصالح مواطنة. هل يقبل الطعن فيه، أم يقتصر الطعن على القرارات الفردية؟ أجيبوا من الدستور.', 'CON-220', null, 49);

  perform pg_temp.qt_seed_post((g->>'civil')::bigint, 'qcm', 'سؤال QCM: التقادم العام في الالتزامات',
'ما المدة العامة لتقادم الدعاوى الناشئة عن الالتزام في قانون الالتزامات والعقود؟ واذكروا في التعليقات استثناءً تعرفونه مع رقم فصله.', 'OBL-623', null, 56);

  p10 := pg_temp.qt_seed_post((g->>'exams')::bigint, 'discussion', 'كيف تنظّم مراجعتك لمباراة أو امتحان بأسئلة QCM؟',
'خطة عملية بأدوات التطبيق نفسه:
1. حدّد موعد امتحانك أو مباراتك من الشاشة الرئيسية، فيعدّ التطبيق الأيام الباقية ويقترح هدفاً يومياً من الأسئلة.
2. ابدأ كل يوم بـ«مراجعة اليوم»: أسئلة تعود إليك في موعد مراجعتها حتى تثبت.
3. خصّص لكل فرع أياماً، ثم اختبر نفسك في «وضع الامتحان» بأسئلة من الفروع كلها.
4. اقرأ المادة التي يستند إليها كل سؤال في «النصوص القانونية»، ولا تكتف بالجواب.
5. وما لم تفهمه اسأل عنه TAHIRO AI أو اطرحه هنا للنقاش.

شاركونا في التعليقات: أي مباراة أو امتحان تحضّرون؟ وأي فرع أصعب عليكم؟', null, null, 63);

  perform pg_temp.qt_seed_post(null, 'update', 'مستجدات: قانونا المسطرة المدنية والجنائية الجديدان',
'نصّان إجرائيان تغيّرا، ونصّاهما المحيّنان في «النصوص القانونية» داخل التطبيق:

• قانون المسطرة المدنية رقم 58.25، المنشور في الجريدة الرسمية عدد 7485 بتاريخ 23 فبراير 2026، نافذ منذ 24 غشت 2026، ونسخ قانون المسطرة المدنية لسنة 1974.
• قانون المسطرة الجنائية 22.01 كما غيّره القانون 03.23، المنشور في الجريدة الرسمية عدد 7437 بتاريخ 8 شتنبر 2025، نافذ منذ 8 دجنبر 2025.

فراجعوا الآجال والمساطر على النصين المحيّنين لا على المراجع القديمة، وما لاحظتموه من تغيير مهم شاركوه هنا مع رقم المادة.', null, null, 70);

  perform pg_temp.qt_seed_post(null, 'article', 'متى يعاقب على المحاولة في القانون الجنائي المغربي؟',
'تختلف أحكام المحاولة باختلاف نوع الجريمة في مجموعة القانون الجنائي:

• في الجنايات (الفصل 114، المرفق): كل محاولة بدت بالشروع في التنفيذ أو بأعمال لا لبس فيها تهدف مباشرة إلى ارتكاب الجناية، إذا لم يوقف تنفيذها أو لم يحصل الأثر المتوخى منها إلا لظروف خارجة عن إرادة مرتكبها، تعتبر كالجناية التامة ويعاقب عليها بهذه الصفة.
• في الجنح (الفصل 115): لا يعاقب على المحاولة إلا بمقتضى نص خاص في القانون.
• في المخالفات (الفصل 116): لا يعاقب على المحاولة مطلقاً.
• الجريمة المستحيلة (الفصل 117): يعاقب على المحاولة حتى في الأحوال التي يكون الغرض فيها من الجريمة غير ممكن بسبب ظروف واقعية يجهلها الفاعل.

للنقاش: أين ينتهي العمل التحضيري ويبدأ الشروع في التنفيذ؟', null, 'law:criminal:114', 77);

  -- 3هـ) تعليقات من الحساب الرسمي نفسه: تلميحات ومراجع مرفقة
  perform pg_temp.qt_seed_cmt(p2, 'ومن اجتهاد المجلس الأعلى (محكمة النقض حالياً) في القرار المرفق: تفاوض المتعاقدين على إصلاح المبيع أو استبداله يمنع التمسك بسقوط دعوى الضمان، لأن آجال ضمان عيوب المبيع يسوغ تمديدها أو تقصيرها باتفاقهما.', 'ju:20110609-818', 5);
  perform pg_temp.qt_seed_cmt(p3, 'تلميح: المادة 13 من مدونة الشغل (المرفقة) تعرّف فترة الاختبار، ثم تقيّد إنهاءها إذا قضى الأجير أسبوعاً في الشغل على الأقل: لا تنهى إلا بعد منحه أجل إخطار، يومين أو ثمانية أيام بحسب طريقة أداء أجره، ما لم يرتكب خطأ جسيماً.', 'law:labour:13', 12);
  perform pg_temp.qt_seed_cmt(p5, 'للنقاش: المادة 20 (المرفقة) تجيز لقاضي الأسرة المكلف بالزواج أن يأذن بزواج الفتى والفتاة دون سن الأهلية، بمقرر معلل يبين المصلحة والأسباب المبررة، بعد الاستماع لأبوي القاصر أو نائبه الشرعي والاستعانة بخبرة طبية أو إجراء بحث اجتماعي. ومقرر الاستجابة غير قابل لأي طعن.', 'law:family:20', 26);
  perform pg_temp.qt_seed_cmt(p6, 'المرجع: الفصل 114 من مجموعة القانون الجنائي (المرفق). المحاولة تعتبر كالجناية التامة إذا لم يوقف تنفيذها أو لم يحصل أثرها إلا لظروف خارجة عن إرادة مرتكبها؛ فمعيار التمييز هو سبب التوقف.', 'law:criminal:114', 33);
  perform pg_temp.qt_seed_cmt(p8, 'تلميح: الجواب في الفقرة الثانية من الفصل 118 من الدستور (المرفق).', 'law:constitution:118', 47);
  perform pg_temp.qt_seed_cmt(p10, 'ولمن يحضّر مباراة الملحقين القضائيين: أسئلة بنك التطبيق موزعة على ثلاثة عشر فرعاً؛ فابدأ بالالتزامات والعقود والقانون الجنائي والمسطرتين المدنية والجنائية، ثم أكمل بالبقية.', null, 61);
end $$;

-- ---------- 4) الصلاحيات ----------
revoke all on function public.qt_official(), public.qt_photo_pid(bigint), public.qt_t_seed_guard(), public.qt_photo_quota(uuid),
  public.qt_photo_new(uuid, text, text, int, text), public.qt_photo_set(uuid, bigint, text), public.qt_photo_fail(bigint),
  public.qt_photo_drop(uuid, bigint), public.qt_photo_due(int), public.qt_photo_purge(bigint[]) from public, anon, authenticated;
grant execute on function public.qt_photo_quota(uuid), public.qt_photo_new(uuid, text, text, int, text), public.qt_photo_set(uuid, bigint, text),
  public.qt_photo_fail(bigint), public.qt_photo_drop(uuid, bigint), public.qt_photo_due(int), public.qt_photo_purge(bigint[]) to service_role;
grant execute on function public.qt_official(), public.qt_photo_pid(bigint) to service_role;
grant execute on function public.qt_avatar_set(text, bigint), public.qt_cm_gift(bigint, text), public.qt_cm_comment_gift(bigint),
  public.qt_cm_post_create(text, text, text, bigint, text, bigint, text, bigint) to authenticated;
