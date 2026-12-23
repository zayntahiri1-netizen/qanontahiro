-- =========================================================================
-- قانون تاهيرو v8.21 — «مجتمع القانونيين»: شبكة قانونية مصغّرة داخل التطبيق والموقع (للنقاش الأكاديمي والتدريب على QCM)
--
-- الهوية والصلاحيات
--   • الهوية حساب Supabase نفسه (auth.uid): حساب Google (is_anonymous = false) يؤثر — ينشر ويعلّق ويتفاعل ويهدي ويتابع ويصادق
--     ويبلغ ويحظر ويحذف حسابه؛ والاسم المستعار (جلسة مجهولة) يقرأ وحده. كل الحظر والإنذارات والعلاقات بالمعرّف الداخلي، لا بالاسم.
--   • qt_cm_users: ملف المجتمع لكل حساب Google: اسم ظاهر فريد لا ينتحل صفة جهة رسمية أو نقابة أو هيئة أو التطبيق، و«صفة» اختيارية
--     من قائمة ثابتة (تصريح شخصي لا توثيق)، وموافقة قواعد المجتمع (EULA) قبل أول نشر أو تعليق، والمخالفات والإيقاف، والعدادات.
-- المحتوى والإشراف (طبقتان مجانيتان)
--   • المنشورات (أصلية واقتباسات) والتعليقات والمجموعات: حالتها checking (ينتظر فحص الذكاء الاصطناعي، لا يراه غير صاحبه) ثم
--     published / pending_review / hidden / deleted.
--   • الطبقة 1 (qt_cm_l1، في القاعدة، فورية): الروابط والروابط المختصرة ومعاملات الإحالة وعناوين البريد وأرقام الهواتف ← رفض فوري
--     لا يُحفظ معه شيء؛ والألفاظ المحظورة (السب والمحتوى الجنسي والكراهية، وعبارات الإعلان والاستشارة والإحالة، بالفصحى والدارجة
--     والحروف اللاتينية والفرنسية والإنجليزية، في qt_cm_words) والتكرار المزعج ← pending_review دون مخالفة. ومصطلحات القانون
--     الجنائي (القتل والاغتصاب والنصب والاحتيال والسرقة والرشوة والمخدرات…) ليست فيها أبداً.
--   • الطبقة 2: دالة qt-ai ← {kind:"cm_check"} تأخذ العنصر بـ qt_cm_mod_next وتحكم عليه ثم تطبّق الحكم بـ qt_cm_mod_apply (دور الخادم
--     وحده): SAFE ← نشر؛ UNSAFE ← pending_review ومخالفة، والثالثة توقف الحساب في المجتمع؛ وتعذّر الفحص ثلاث مرات ← pending_review.
--     وما تأخر فحصه (عميل تعطّل) يفحصه أي طلب تالٍ، فلا يبقى عنصر بلا فحص ولا يُنشر ما لم يُفحص.
--   • البلاغات: ما يبلغ عنه ثلاثة مستخدمين مختلفين يُخفى تلقائياً حتى يراجعه المؤلف من لوحته (qt_cm_admin_queue / qt_cm_admin_act).
-- التفاعل والعلاقات (ولا رسائل خاصة إطلاقاً: لا جدول ولا دالة ولا إشعار لها)
--   • أعجبني / لم يعجبني بتبديل آمن، وإهداء 1 توكن TAHIRO AI لصاحب المنشور (مرة لكل منشور، وحدّ يومي، ولا لنفسه، ولا بين محظورَين)
--     بنقل ذري بين محفظتين (qt_tok_wallet بقفلها نفسه وسجلها)، والحفظ والمشاركة والاقتباس، والمتابعة، والأصدقاء بطلباتهم،
--     والحظر المتبادل (يخفي محتوى كلٍّ منهما عن الآخر ويقطع علاقاتهما)، والمجموعات العامة والخاصة بطلبات انضمامها،
--     وتحدي QCM بين صديقين بأسئلة من البنك نفسه (qt_kb) تُصحَّح في الخادم فلا يمس أحدهما نتيجة الآخر.
-- العدادات بمشغّلات في المعاملة نفسها (لا يكتبها العميل)، والجداول مغلقة أمام العميل: كل قراءة وكتابة عبر دوال SECURITY DEFINER.
-- الحذف: qt_cm_forget يمحو بيانات المجتمع كلها لصاحبها (وحذف الحساب كله بـ qt_forget يمحوها بمفاتيح auth.users)؛
-- ومن أُوقف حسابه في المجتمع يبقى إيقافه وحده مرتبطاً بمعرّفه.
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261222230000_qanoun_tahiro_v819.sql
-- =========================================================================

-- ---------- الثوابت ----------
create or replace function public.qt_cm_eula_v() returns text language sql immutable as $$ select '2026-12-23'::text $$;
create or replace function public.qt_cm_lim(p text) returns int language sql immutable as $$
  select case p when 'posts_day' then 15 when 'comments_day' then 60 when 'gifts_day' then 20 when 'friend_req_day' then 30
                when 'reports_day' then 30 when 'react_hour' then 300 when 'follow_hour' then 120 when 'groups_owned' then 3
                when 'groups_day' then 2 when 'groups_joined' then 30 when 'ch_day' then 10 when 'ch_open_pair' then 3
                when 'friends_max' then 500 when 'strikes_ban' then 3 when 'reports_hide' then 3 when 'save_hour' then 200
                else 0 end
$$;

-- ---------- التطبيع والتقطيع ----------
-- النص المُطبَّع للبحث والمطابقة: بلا تشكيل ولا تطويل ولا محارف خفية، وصور الألف والياء والتاء المربوطة موحَّدة (qt_norm)،
-- والأرقام لاتينية، والحروف صغيرة، والمكرر ثلاث مرات فأكثر حرف واحد (حماااار ← حمار، fuuuck ← fuck)
create or replace function public.qt_cm_norm(p text) returns text
language sql immutable parallel safe set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(
           translate(lower(qt_norm(regexp_replace(coalesce(p, ''), '[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad]', '', 'g'))),
                     '٠١٢٣٤٥٦٧٨٩', '0123456789'),
           '(.)\1{2,}', '\1', 'g'), '\s+', ' ', 'g'))
$$;
create or replace function public.qt_cm_toks(p text) returns text[]
language sql immutable parallel safe set search_path = public as $$
  select coalesce(array_agg(t), '{}'::text[])
    from regexp_split_to_table(qt_cm_norm(p), '[^a-z0-9\u0621-\u063a\u0641-\u064a\u0671-\u06d3\u00e0-\u00ff\u0153]+') t
   where t <> ''
$$;
-- صور الكلمة بلا سوابقها (و/ف، ثم ب/ك/ل، ثم ال/لل، و«يا» الملتصقة): «والقحبة» ← «قحبه»
create or replace function public.qt_cm_vars(p text[]) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(distinct v), '{}'::text[])
    from unnest(coalesce(p, '{}'::text[])) t,
         lateral (values (t), (regexp_replace(t, '^[وف]', '')), (regexp_replace(t, '^[وف]?[بكل]?(ال|لل)', '')), (regexp_replace(t, '^يا', ''))) x(v)
   where char_length(v) >= 2
$$;

-- الصيغة التي تُخزَّن بها الألفاظ المحظورة وتُطابَق: كلمات النص المُطبَّعة مفصولة بمسافة واحدة
create or replace function public.qt_cm_wnorm(p text) returns text
language sql immutable parallel safe set search_path = public as $$
  select array_to_string(qt_cm_toks(p), ' ')
$$;

-- ---------- الجداول ----------
create table if not exists public.qt_cm_users (
  uid             uuid primary key references auth.users(id) on delete cascade,
  name            text not null,
  name_norm       text not null unique,
  name_at         timestamptz not null default now(),
  title           text not null default '' check (title in ('', 'student', 'candidate', 'researcher', 'interested', 'lawyer')),
  seed            bigint not null default 0,
  eula_v          text,
  eula_at         timestamptz,
  strikes_count   int not null default 0 check (strikes_count >= 0),
  is_banned       boolean not null default false,
  ban_why         text,
  ban_by          text,
  banned_at       timestamptz,
  posts_count     int not null default 0,
  followers_count int not null default 0,
  following_count int not null default 0,
  friends_count   int not null default 0,
  created_at      timestamptz not null default now()
);
create table if not exists public.qt_cm_groups (
  id            bigint generated always as identity primary key,
  owner_id      uuid references auth.users(id) on delete set null,
  name          text not null check (char_length(name) between 3 and 60),
  name_norm     text not null,
  description   text not null default '' check (char_length(description) <= 400),
  visibility    text not null default 'public' check (visibility in ('public', 'private')),
  status        text not null default 'checking' check (status in ('checking', 'active', 'pending_review', 'hidden', 'deleted')),
  mod_reason    text, mod_note text, mod_by text, mod_at timestamptz, mod_try timestamptz, mod_tries int not null default 0,
  members_count int not null default 0,
  posts_count   int not null default 0,
  reports_count int not null default 0,
  created_at    timestamptz not null default now()
);
create unique index if not exists qt_cm_groups_name on public.qt_cm_groups (name_norm) where status <> 'deleted';
create index if not exists qt_cm_groups_owner on public.qt_cm_groups (owner_id);
-- مطابقة الأسماء المستعارة بصيغتها المُطبَّعة (للاسم الظاهر في المجتمع)
create index if not exists qt_profiles_cm_norm on public.qt_profiles (qt_cm_norm(alias));
create table if not exists public.qt_cm_group_members (
  group_id  bigint not null references public.qt_cm_groups(id) on delete cascade,
  uid       uuid not null references auth.users(id) on delete cascade,
  role      text not null default 'member' check (role in ('owner', 'mod', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, uid)
);
create index if not exists qt_cm_gm_uid on public.qt_cm_group_members (uid);
create table if not exists public.qt_cm_group_join_requests (
  group_id   bigint not null references public.qt_cm_groups(id) on delete cascade,
  uid        uuid not null references auth.users(id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (group_id, uid)
);
create table if not exists public.qt_cm_posts (
  id                 bigint generated always as identity primary key,
  uid                uuid not null references auth.users(id) on delete cascade,
  group_id           bigint references public.qt_cm_groups(id) on delete cascade,
  post_type          text not null default 'original' check (post_type in ('original', 'quote')),
  category           text not null check (category in ('article', 'discussion', 'qcm', 'update', 'quote')),
  title              text not null default '' check (char_length(title) <= 120),
  body               text not null check (char_length(body) <= 6000),
  qid                text,                                   -- سؤال من بنك التطبيق مرفق بمنشور «سؤال QCM» (اختياري)
  quoted_post_id     bigint references public.qt_cm_posts(id) on delete set null,
  quote_snapshot     jsonb,                                  -- {author_id, author_name, category, title, excerpt} عند الاقتباس
  status             text not null default 'checking' check (status in ('checking', 'published', 'pending_review', 'hidden', 'deleted')),
  mod_reason         text, mod_note text, mod_by text, mod_at timestamptz, mod_try timestamptz, mod_tries int not null default 0,
  likes_count        int not null default 0,
  dislikes_count     int not null default 0,
  comments_count     int not null default 0,
  ai_tokens_received int not null default 0,
  quotes_count       int not null default 0,
  shares_count       int not null default 0,
  saves_count        int not null default 0,
  reports_count      int not null default 0,
  norm               text not null default '',
  created_at         timestamptz not null default now(),
  published_at       timestamptz
);
create index if not exists qt_cm_posts_feed on public.qt_cm_posts (status, group_id, published_at desc);
create index if not exists qt_cm_posts_uid on public.qt_cm_posts (uid, created_at desc);
create index if not exists qt_cm_posts_quoted on public.qt_cm_posts (quoted_post_id) where quoted_post_id is not null;
create index if not exists qt_cm_posts_checking on public.qt_cm_posts (created_at) where status = 'checking';
create table if not exists public.qt_cm_comments (
  id            bigint generated always as identity primary key,
  post_id       bigint not null references public.qt_cm_posts(id) on delete cascade,
  uid           uuid not null references auth.users(id) on delete cascade,
  body          text not null check (char_length(body) between 1 and 1500),
  status        text not null default 'checking' check (status in ('checking', 'published', 'pending_review', 'hidden', 'deleted')),
  mod_reason    text, mod_note text, mod_by text, mod_at timestamptz, mod_try timestamptz, mod_tries int not null default 0,
  reports_count int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists qt_cm_comments_post on public.qt_cm_comments (post_id, id);
create index if not exists qt_cm_comments_uid on public.qt_cm_comments (uid);
create index if not exists qt_cm_comments_checking on public.qt_cm_comments (created_at) where status = 'checking';
create table if not exists public.qt_cm_reactions (
  post_id bigint not null references public.qt_cm_posts(id) on delete cascade,
  uid     uuid not null references auth.users(id) on delete cascade,
  kind    text not null check (kind in ('like', 'dislike')),
  at      timestamptz not null default now(),
  primary key (post_id, uid)
);
create index if not exists qt_cm_reactions_uid on public.qt_cm_reactions (uid);
-- إهداء توكن: المرسِل يُمحى من السجل إن حذف حسابه (يبقى العدّاد صحيحاً دون اسمه)
create table if not exists public.qt_cm_token_gifts (
  id        bigint generated always as identity primary key,
  post_id   bigint not null references public.qt_cm_posts(id) on delete cascade,
  sender    uuid references auth.users(id) on delete set null,
  recipient uuid not null references auth.users(id) on delete cascade,
  amount    int not null default 1 check (amount = 1),
  at        timestamptz not null default now(),
  unique (post_id, sender)
);
create index if not exists qt_cm_gifts_sender on public.qt_cm_token_gifts (sender, at);
create table if not exists public.qt_cm_saves (
  uid     uuid not null references auth.users(id) on delete cascade,
  post_id bigint not null references public.qt_cm_posts(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (uid, post_id)
);
create table if not exists public.qt_cm_shares (
  uid     uuid not null references auth.users(id) on delete cascade,
  post_id bigint not null references public.qt_cm_posts(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (uid, post_id)
);
create table if not exists public.qt_cm_follows (
  follower uuid not null references auth.users(id) on delete cascade,
  followee uuid not null references auth.users(id) on delete cascade,
  at       timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists qt_cm_follows_followee on public.qt_cm_follows (followee);
create table if not exists public.qt_cm_friend_requests (
  id         bigint generated always as identity primary key,
  from_uid   uuid not null references auth.users(id) on delete cascade,
  to_uid     uuid not null references auth.users(id) on delete cascade,
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (from_uid <> to_uid)
);
create unique index if not exists qt_cm_fr_pending on public.qt_cm_friend_requests (least(from_uid, to_uid), greatest(from_uid, to_uid)) where status = 'pending';
create index if not exists qt_cm_fr_to on public.qt_cm_friend_requests (to_uid, status);
create table if not exists public.qt_cm_friends (
  a  uuid not null references auth.users(id) on delete cascade,
  b  uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
create index if not exists qt_cm_friends_b on public.qt_cm_friends (b);
create table if not exists public.qt_cm_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists qt_cm_blocks_blocked on public.qt_cm_blocks (blocked);
create table if not exists public.qt_cm_reports (
  id          bigint generated always as identity primary key,
  reporter    uuid references auth.users(id) on delete set null,
  target_kind text not null check (target_kind in ('post', 'comment', 'user', 'group')),
  target_id   bigint,
  target_uid  uuid references auth.users(id) on delete cascade,
  reason      text not null check (reason in ('insult', 'threat', 'defamation', 'impersonation', 'sexual', 'hate', 'user_ad',
                                              'consultation', 'referral', 'spam', 'other')),
  note        text check (char_length(note) <= 300),
  status      text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create unique index if not exists qt_cm_reports_item on public.qt_cm_reports (reporter, target_kind, target_id) where target_id is not null and reporter is not null;
create unique index if not exists qt_cm_reports_user on public.qt_cm_reports (reporter, target_uid) where target_kind = 'user' and reporter is not null;
create index if not exists qt_cm_reports_target on public.qt_cm_reports (target_kind, target_id, status);
create table if not exists public.qt_cm_moderation_logs (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       text not null,                                -- system | ai | reports | admin | user
  action      text not null,
  target_kind text,
  target_id   bigint,
  target_uid  uuid references auth.users(id) on delete set null,
  reason      text,
  detail      jsonb
);
create index if not exists qt_cm_modlog_at on public.qt_cm_moderation_logs (at desc);
create table if not exists public.qt_cm_words (
  word text primary key,                                    -- بصيغة qt_cm_wnorm: كلمات مُطبَّعة مفصولة بمسافة واحدة
  cls  text not null check (cls in ('insult', 'sexual', 'hate', 'ad', 'consult', 'referral', 'spam')),
  at   timestamptz not null default now()
);
create table if not exists public.qt_cm_rate (
  uid uuid not null references auth.users(id) on delete cascade,
  act text not null,
  win text not null,
  n   int not null default 0,
  primary key (uid, act)
);
-- بصمة غير قابلة للعكس (md5) لمعرّف مزوّد الدخول لمن أُوقف في المجتمع، لا المعرّف نفسه ولا البريد: تبقى ما دام موقوفاً،
-- وسنة بعد حذف حسابه، فيعود موقوفاً إن أنشأ ملفاً بحساب Google نفسه؛ ورفع الإيقاف يمحوها
create table if not exists public.qt_cm_ban_keys (
  k     text primary key,
  uid   uuid references auth.users(id) on delete set null,
  at    timestamptz not null default now(),
  until timestamptz not null default 'infinity'
);
create table if not exists public.qt_cm_qcm_challenges (
  id               bigint generated always as identity primary key,
  challenger_id    uuid not null references auth.users(id) on delete cascade,
  opponent_id      uuid not null references auth.users(id) on delete cascade,
  category         text not null,                           -- فرع البنك أو mixed
  n                int not null check (n in (5, 10)),
  question_ids     text[] not null,
  status           text not null default 'pending' check (status in ('pending', 'accepted', 'completed', 'declined', 'cancelled')),
  challenger_score int, opponent_score int,
  challenger_ans   jsonb, opponent_ans jsonb,
  challenger_secs  int, opponent_secs int,
  challenger_at    timestamptz, opponent_at timestamptz,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '7 days',
  check (challenger_id <> opponent_id)
);
create index if not exists qt_cm_ch_challenger on public.qt_cm_qcm_challenges (challenger_id, created_at desc);
create index if not exists qt_cm_ch_opponent on public.qt_cm_qcm_challenges (opponent_id, created_at desc);

alter table public.qt_cm_users enable row level security;
alter table public.qt_cm_groups enable row level security;
alter table public.qt_cm_group_members enable row level security;
alter table public.qt_cm_group_join_requests enable row level security;
alter table public.qt_cm_posts enable row level security;
alter table public.qt_cm_comments enable row level security;
alter table public.qt_cm_reactions enable row level security;
alter table public.qt_cm_token_gifts enable row level security;
alter table public.qt_cm_saves enable row level security;
alter table public.qt_cm_shares enable row level security;
alter table public.qt_cm_follows enable row level security;
alter table public.qt_cm_friend_requests enable row level security;
alter table public.qt_cm_friends enable row level security;
alter table public.qt_cm_blocks enable row level security;
alter table public.qt_cm_reports enable row level security;
alter table public.qt_cm_moderation_logs enable row level security;
alter table public.qt_cm_words enable row level security;
alter table public.qt_cm_rate enable row level security;
alter table public.qt_cm_qcm_challenges enable row level security;
alter table public.qt_cm_ban_keys enable row level security;
-- لا سياسات: لا يقرأ عميل ولا يكتب في الجداول مباشرة (ولا الأعمدة الحساسة: الرصيد والعدادات والمخالفات والإيقاف)
revoke all on public.qt_cm_users, public.qt_cm_groups, public.qt_cm_group_members, public.qt_cm_group_join_requests, public.qt_cm_posts,
  public.qt_cm_comments, public.qt_cm_reactions, public.qt_cm_token_gifts, public.qt_cm_saves, public.qt_cm_shares, public.qt_cm_follows,
  public.qt_cm_friend_requests, public.qt_cm_friends, public.qt_cm_blocks, public.qt_cm_reports, public.qt_cm_moderation_logs,
  public.qt_cm_words, public.qt_cm_rate, public.qt_cm_qcm_challenges, public.qt_cm_ban_keys from anon, authenticated;
grant select, insert, update, delete on public.qt_cm_users, public.qt_cm_groups, public.qt_cm_group_members, public.qt_cm_group_join_requests,
  public.qt_cm_posts, public.qt_cm_comments, public.qt_cm_reactions, public.qt_cm_token_gifts, public.qt_cm_saves, public.qt_cm_shares,
  public.qt_cm_follows, public.qt_cm_friend_requests, public.qt_cm_friends, public.qt_cm_blocks, public.qt_cm_reports,
  public.qt_cm_moderation_logs, public.qt_cm_words, public.qt_cm_rate, public.qt_cm_qcm_challenges, public.qt_cm_ban_keys to service_role;

-- ---------- الطبقة 1: الألفاظ المحظورة (أولية؛ ويضيف المؤلف ويحذف من لوحته) ----------
-- لا مصطلح قانونياً فيها: أسماء الجرائم والعقوبات (القتل والاغتصاب والنصب والاحتيال والسرقة والرشوة والمخدرات والدعارة
-- واللواط والزنا…) يفحصها الذكاء الاصطناعي في سياقها، فهي أكاديمية في الغالب. وما هنا يحوّل النص إلى المراجعة، لا يرفضه.
insert into public.qt_cm_words (word, cls)
select qt_cm_wnorm(w), c from (values
  -- السب والإهانة بالفصحى والدارجة (عبارات النداء والسب، لا الصفات التي قد تصف جريمة في سياق دراسي)
  ('يا حقير','insult'),('يا حقيرة','insult'),('يا سافل','insult'),('يا سافلة','insult'),('يا غبي','insult'),('يا غبية','insult'),
  ('يا حمار','insult'),('يا كلب','insult'),('يا كلبة','insult'),('يا حيوان','insult'),('يا خنزير','insult'),('ابن الكلب','insult'),
  ('ولد الكلب','insult'),('ابن الحرام','insult'),('ولد الحرام','insult'),('بنت الحرام','insult'),('يلعن ابوك','insult'),
  ('يلعن دينك','insult'),('يلعن والديك','insult'),('ينعل','insult'),('الله ينعل','insult'),('ينعل بوك','insult'),('ينعل دين','insult'),
  ('نعل بوك','insult'),('مسخوط','insult'),('مسخوطة','insult'),('تفو','insult'),('تفو عليك','insult'),('بوزبال','insult'),
  ('شمكار','insult'),('يا لوطي','insult'),('يا مخنث','insult'),('زامل','insult'),('زوامل','insult'),('دين مك','insult'),
  ('دين امك','insult'),('دين يماك','insult'),('ولد القحبة','insult'),('بنت القحبة','insult'),('سير تقود','insult'),
  ('سير تخرا','insult'),('انت حمار','insult'),
  -- الدارجة بالحروف اللاتينية، والفرنسية والإنجليزية
  ('zamel','insult'),('zaml','insult'),('zwamel','insult'),('9a7ba','insult'),('qahba','insult'),('kahba','insult'),('9ahba','insult'),
  ('t9awed','insult'),('tqawed','insult'),('mskhot','insult'),('msekhot','insult'),('n3el','insult'),('dinmok','insult'),
  ('din mok','insult'),('wld l9a7ba','insult'),('wld 9a7ba','insult'),('connard','insult'),('connasse','insult'),('salaud','insult'),
  ('enculé','insult'),('encule','insult'),('fils de pute','insult'),('fdp','insult'),('ntm','insult'),('nique ta mere','insult'),
  ('nique ta mère','insult'),('ta gueule','insult'),('merde','insult'),('asshole','insult'),('motherfucker','insult'),('fuck','insult'),
  ('fucking','insult'),('shit','insult'),('bitch','insult'),('dumbass','insult'),('stfu','insult'),
  -- ألفاظ جنسية صريحة (لا أسماء الجرائم: الاغتصاب وهتك العرض والبغاء والدعارة والزنا مصطلحات قانونية)
  ('قحبة','sexual'),('قحاب','sexual'),('شرموطة','sexual'),('شرموط','sexual'),('منيوك','sexual'),('منيوكة','sexual'),('نيك','sexual'),
  ('ينيك','sexual'),('نيكك','sexual'),('زب','sexual'),('زبي','sexual'),('زبك','sexual'),('طيز','sexual'),('كس','sexual'),
  ('كسمك','sexual'),('كس امك','sexual'),('طبون','sexual'),('طبونك','sexual'),('تقحاب','sexual'),('zebi','sexual'),('zbi','sexual'),
  ('zeb','sexual'),('nik','sexual'),('nikmok','sexual'),('tbon','sexual'),('tbonmok','sexual'),('pute','sexual'),('putain','sexual'),
  ('salope','sexual'),('nique','sexual'),('pussy','sexual'),('dick','sexual'),('cunt','sexual'),('whore','sexual'),('slut','sexual'),
  ('porn','sexual'),('porno','sexual'),
  -- كراهية
  ('faggot','hate'),('tapette','hate'),('nigger','hate'),('kahlouch','hate'),('يا عزي','hate'),('يا كحلوش','hate'),
  -- إعلان وترويج وتواصل خارج التطبيق (أسماء المنصات وحدها ليست هنا: «حجية رسائل الواتساب في الإثبات» موضوع قانوني)
  ('تواصل معي','ad'),('تواصلوا معي','ad'),('تواصلو معي','ad'),('راسلني','ad'),('راسلوني','ad'),('اتصل بي','ad'),('اتصلوا بي','ad'),
  ('للتواصل','ad'),('عرض حصري','ad'),('بأثمنة مناسبة','ad'),('بأثمنة رخيصة','ad'),('أتعابي','ad'),('اشترك في قناتي','ad'),
  ('اشتركوا في قناتي','ad'),('تابعوني على','ad'),('تابعني على','ad'),('رابط في البايو','ad'),('الرابط في البايو','ad'),
  ('دورة مدفوعة','ad'),('dm me','ad'),('contact me','ad'),('inbox me','ad'),('contactez moi','ad'),('écrivez moi','ad'),('ecrivez moi','ad'),
  -- عبارات ترويج صريحة وحدها؛ والمطابقة هنا تحجز للمراجعة البشرية مباشرة، فلا يدخلها ما قد يرد في نقاش أكاديمي:
  -- لا «أتعاب رمزية/مناسبة» (المساعدة القضائية) ولا «الخصم» (طرف الدعوى، خصم الأجر) ولا «رقم الواتساب» (حجية الرسائل والتبليغ)
  ('أتعاب مغرية','ad'),('استفد من خصم','ad'),('استفيدوا من خصم','ad'),('خصم حصري','ad'),('كود خصم','referral'),
  ('راسلني على الواتساب','ad'),('راسلوني على الواتساب','ad'),('تواصل على الواتساب','ad'),('تواصلوا على الواتساب','ad'),
  ('رقمي واتساب','ad'),('واتساب ديالي','ad'),('الواتساب ديالي','ad'),('whatsapp me','ad'),
  -- طلب استشارة في قضية شخصية، أو البحث عن محامٍ أو موكل
  ('استشارة خاصة','consult'),('استشارة مجانية','consult'),('أحتاج استشارة','consult'),('محتاج استشارة','consult'),
  ('بغيت استشارة','consult'),('بغيت نستشير','consult'),('أبحث عن محام','consult'),('ابحث عن محامي','consult'),('نبحث عن محام','consult'),
  ('نبحث عن محامي','consult'),('بغيت محامي','consult'),('شي محامي','consult'),('محامي مزيان','consult'),('من يعرف محامي','consult'),
  ('أريد محاميا','consult'),('أريد محامي','consult'),('عندي قضية','consult'),('عندي مشكل مع','consult'),('عندي مشكلة مع','consult'),
  ('قضيتي','consult'),('أبحث عن موكل','consult'),('ابحث عن موكلين','consult'),('أترافع عنك','consult'),('مكتبي للمحاماة','consult'),
  ('مكتبنا للمحاماة','consult'),
  -- الإحالة والعمولة (ورمز «ادعُ صديقاً» في التطبيق نفسه)
  ('كود الإحالة','referral'),('رمز الإحالة','referral'),('كود الخصم','referral'),('كود الدعوة','referral'),('رمز دعوتي','referral'),
  ('كود دعوتي','referral'),('رابط الإحالة','referral'),('رابط دعوتي','referral'),('promo code','referral'),('code promo','referral'),
  ('invite code','referral'),('ref code','referral'),('referral code','referral'),('referral link','referral'),
  ('lien de parrainage','referral'),('code de parrainage','referral'),
  -- إغراق
  ('اضغط هنا','spam'),('click here','spam'),('اربح المال','spam'),('make money','spam'),('اربح من الانترنت','spam')
) x(w, c)
where qt_cm_wnorm(w) <> ''
on conflict (word) do nothing;

-- ---------- المساعدات ----------
create or replace function public.qt_cm_google(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p is not null and exists (select 1 from auth.users u where u.id = p and not coalesce(u.is_anonymous, true));
$$;
-- ما يمنع الكتابة: null إن جاز (p_eula: النشر والتعليق والمجموعات تحتاج موافقة قواعد المجتمع)
create or replace function public.qt_cm_can(p_eula boolean) returns text
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null then 'auth'
              when not qt_cm_google(auth.uid()) then 'google'
              when u.uid is null then 'profile'
              when u.is_banned then 'banned'
              when p_eula and coalesce(u.eula_v, '') <> qt_cm_eula_v() then 'eula'
         end
    from (select 1) x left join qt_cm_users u on u.uid = auth.uid();
$$;
-- حدود الإغراق: نافذة اليوم (بتوقيت المغرب) أو الساعة، صف واحد لكل فعل
create or replace function public.qt_cm_hit(p_act text, p_max int, p_hour boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_win text := case when p_hour then to_char(now() at time zone 'Africa/Casablanca', 'YYYYMMDDHH24') else to_char(qt_tok_day(), 'YYYYMMDD') end;
  v_n int;
begin
  insert into qt_cm_rate as r (uid, act, win, n) values (auth.uid(), p_act, v_win, 1)
  on conflict (uid, act) do update set n = case when r.win = excluded.win then r.n + 1 else 1 end, win = excluded.win
  returning n into v_n;
  return v_n <= p_max;
end $$;
create or replace function public.qt_cm_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select a is not null and b is not null and a <> b
     and exists (select 1 from qt_cm_blocks k where (k.blocker = a and k.blocked = b) or (k.blocker = b and k.blocked = a));
$$;
create or replace function public.qt_cm_gvis(p_gid bigint, me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from qt_cm_groups g where g.id = p_gid and g.status = 'active'
                   and (g.visibility = 'public' or exists (select 1 from qt_cm_group_members m where m.group_id = g.id and m.uid = me)));
$$;
-- منشور يراه هذا المستخدم: منشور، وصاحبه غير موقوف، ولا حظر بينهما، ومجموعته (إن كانت) نشطة وعامة أو هو عضو فيها
create or replace function public.qt_cm_pvis(p public.qt_cm_posts, me uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p.status = 'published'
     and not coalesce((select u.is_banned from qt_cm_users u where u.uid = p.uid), true)
     and not qt_cm_blocked(me, p.uid)
     and (p.group_id is null or qt_cm_gvis(p.group_id, me));
$$;

-- الطبقة 1: {act: ok | reject | review, why}
create or replace function public.qt_cm_l1(p_text text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_raw text := coalesce(p_text, ''); v_low text; v_toks text[]; v_vars text[]; v_join text; v_hit text;
begin
  v_low := lower(translate(regexp_replace(v_raw, '[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u00ad]', '', 'g'),
                           '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'));
  -- البريد، ومعرّفات الحسابات (@…)، ومعاملات الإحالة، والروابط والروابط المختصرة والنطاقات ← رفض لا يُحفظ معه شيء
  if v_low ~ '[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}' then return jsonb_build_object('act', 'reject', 'why', 'email'); end if;
  if v_low ~ '(^|[^a-z0-9._%+-])@[a-z0-9_.]{3,30}' then return jsonb_build_object('act', 'reject', 'why', 'handle'); end if;
  if v_low ~ '(^|[?&[:space:]/#])(ref|aff|affiliate|utm_[a-z]+|invite|partner|referral|tag|coupon|promo)=' then
    return jsonb_build_object('act', 'reject', 'why', 'referral');
  end if;
  if v_low ~ '(https?:|www\.|wa\.me|t\.me/|linktr\.ee)'
     or v_low ~ '\m(bit\.ly|t\.co|goo\.gl|ow\.ly|is\.gd|v\.gd|s\.id|rb\.gy|cutt\.ly|t\.ly|tinyurl|shorturl|tiny\.cc|buff\.ly|lnkd\.in|shorte\.st|adf\.ly)\M'
     or v_low ~ '\m[a-z0-9][a-z0-9-]{1,62}\.(com|net|org|ma|fr|io|ly|co|info|biz|xyz|online|site|app|link|gl|gd|tk|ru|uk|tv|cc|ws|top|store|shop|blog|live|page|club|pro|dz|tn|eg|sa|ae|ee|vip|icu|cn|ml|ga|cf|gq|news|tech|space|website|fun|click)\M' then
    return jsonb_build_object('act', 'reject', 'why', 'link');
  end if;
  -- الهواتف: المغربية (05/06/07 بعشرة أرقام، أو 212) والدولية (+ وثمانية أرقام فأكثر)؛ لا أرقام القوانين ولا التواريخ ولا المبالغ
  if v_low ~ '(\+|00)[[:space:]]*212' or v_low ~ '(^|[^0-9])0[5-7]([ .-]?[0-9]{2}){4}([^0-9]|$)' or v_low ~ '\+[0-9][0-9 -]{7,14}[0-9]' then
    return jsonb_build_object('act', 'reject', 'why', 'phone');
  end if;
  -- الألفاظ المحظورة ← مراجعة المؤلف دون مخالفة (والكلمة تُطابَق بصورها بلا سوابقها، والعبارة بكلماتها متتالية)
  v_toks := qt_cm_toks(v_raw);
  v_vars := qt_cm_vars(v_toks);
  v_join := ' ' || array_to_string(v_toks, ' ') || ' ';
  select w.cls into v_hit from qt_cm_words w
   where (position(' ' in w.word) = 0 and w.word = any (v_vars))
      or (position(' ' in w.word) > 0 and position(' ' || w.word || ' ' in v_join) > 0)
   order by case w.cls when 'sexual' then 1 when 'insult' then 2 when 'hate' then 3 when 'consult' then 4 when 'ad' then 5
                       when 'referral' then 6 else 7 end
   limit 1;
  if v_hit is not null then return jsonb_build_object('act', 'review', 'why', v_hit); end if;
  if v_raw ~ '([[:alpha:]])\1{29,}' then return jsonb_build_object('act', 'review', 'why', 'spam'); end if;
  return jsonb_build_object('act', 'ok');
end $$;

-- الاسم الظاهر في المجتمع: null إن صلح، وإلا سبب الرفض (len | chars | official | bad | taken)
create or replace function public.qt_cm_name_err(p_name text, p_uid uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); v_norm text; v_toks text[]; v_vars text[]; v_join text;
  v_bad text[] := array['محكمة','المحكمة','وزارة','وزير','نقيب','نقابة','شرطة','شرطي','أمن','درك','إدارة','مشرف','مشرفة','مراقب','قاضي',
                        'قاضية','قاض','نيابة','النيابة العامة','وكيل الملك','الوكيل العام','رئيس','مدير','رسمي','رسمية','حكومة','ديوان',
                        'مندوب','والي','باشا','قائد','مستشار','تاهيرو','قانون تاهيرو','الدعم','الدعم الفني','فريق التطبيق','قاضي رسمي',
                        'هيئة','مجلس','محامي','محام','محامية','نقيب المحامين','عدل','موثق','مفوض قضائي','خبير قضائي','avocat','lawyer',
                        'attorney','notaire','huissier','magistrat','barreau',
                        'admin','administrator','moderator','mod','official','police','court','ministry','minister','judge','gov',
                        'government','staff','support','tahiro','qanoun','system','root','tribunal','ministere','juge','procureur',
                        'officiel','gendarmerie','administrateur','moderateur'];
begin
  if char_length(v) < 2 or char_length(v) > 30 then return 'len'; end if;
  if v !~ '^[a-zA-Z0-9\u0621-\u0652\u0660-\u0669\u0671-\u06d3\u00c0-\u00ff _.\-]+$' then return 'chars'; end if;
  v_norm := qt_cm_norm(v); v_toks := qt_cm_toks(v); v_vars := qt_cm_vars(v_toks);
  v_join := ' ' || array_to_string(v_toks, ' ') || ' ';
  if exists (select 1 from unnest(v_bad) b
              where (position(' ' in b) = 0 and qt_cm_norm(b) = any (v_vars))
                 or (position(' ' in b) > 0 and position(' ' || qt_cm_norm(b) || ' ' in v_join) > 0)) then
    return 'official';
  end if;
  if qt_cm_l1(v)->>'act' <> 'ok' then return 'bad'; end if;
  if exists (select 1 from qt_cm_users u where u.name_norm = v_norm and u.uid is distinct from p_uid) then return 'taken'; end if;
  if exists (select 1 from qt_profiles pr where qt_cm_norm(pr.alias) = v_norm and pr.owner is distinct from p_uid)
     and not exists (select 1 from qt_profiles pr where qt_cm_norm(pr.alias) = v_norm and pr.owner = p_uid) then
    return 'taken';
  end if;
  return null;
end $$;

-- علاقة المستخدم بآخر: نفسه، ويتابعه، والصداقة (none | friends | out: طلبي ينتظر | in: طلبه ينتظرني)
create or replace function public.qt_cm_rel(me uuid, other uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when me is null or other is null then jsonb_build_object('self', false, 'follow', false, 'friend', 'none')
              when me = other then jsonb_build_object('self', true, 'follow', false, 'friend', 'none')
              else jsonb_build_object('self', false,
                'follow', exists (select 1 from qt_cm_follows f where f.follower = me and f.followee = other),
                'friend', case when exists (select 1 from qt_cm_friends x where x.a = least(me, other) and x.b = greatest(me, other)) then 'friends'
                               when exists (select 1 from qt_cm_friend_requests r where r.from_uid = me and r.to_uid = other and r.status = 'pending') then 'out'
                               when exists (select 1 from qt_cm_friend_requests r where r.from_uid = other and r.to_uid = me and r.status = 'pending') then 'in'
                               else 'none' end)
         end;
$$;
create or replace function public.qt_cm_profj(u public.qt_cm_users, own boolean) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('uid', u.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'since', u.created_at, 'banned', u.is_banned,
           'n', jsonb_build_object('posts', u.posts_count, 'followers', u.followers_count, 'following', u.following_count, 'friends', u.friends_count))
      || case when own then jsonb_build_object('eula', coalesce(u.eula_v, '') = qt_cm_eula_v(), 'strikes', u.strikes_count,
                                               'ban_why', u.ban_why, 'name_at', u.name_at) else '{}'::jsonb end;
$$;
-- بطاقة المنشور: الكاتب وصفته، والتصنيف، والنص (مقطوعاً في التغذية)، والسؤال المرفق، والاقتباس (أو «لم يعد متاحاً»)،
-- والعدادات، وتفاعلي أنا، وعلاقتي بالكاتب؛ ولصاحبه حالته وسبب الإشراف
create or replace function public.qt_cm_pj(p public.qt_cm_posts, me uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'uid', p.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed,
    'at', coalesce(p.published_at, p.created_at), 'cat', p.category, 'title', p.title,
    'body', case when p_full or char_length(p.body) <= 700 then p.body else left(p.body, 600) end,
    'long', not p_full and char_length(p.body) > 700,
    'qid', p.qid, 'gid', p.group_id, 'gname', g.name, 'type', p.post_type,
    'quote', case when p.post_type <> 'quote' then null
                  when o.id is not null and qt_cm_pvis(o, me)
                       and (o.group_id is null or (select gg.visibility from qt_cm_groups gg where gg.id = o.group_id) = 'public')
                    then jsonb_build_object('ok', true, 'id', o.id, 'uid', o.uid, 'name', ou.name, 'ttl', ou.title, 'seed', ou.seed,
                           'cat', p.quote_snapshot->>'category', 'title', coalesce(p.quote_snapshot->>'title', ''),
                           'excerpt', p.quote_snapshot->>'excerpt', 'at', o.published_at)
                  else jsonb_build_object('ok', false) end,
    'n', jsonb_build_object('like', p.likes_count, 'dislike', p.dislikes_count, 'comment', p.comments_count, 'gift', p.ai_tokens_received,
                            'quote', p.quotes_count, 'share', p.shares_count),
    'my', case when me is null then null else jsonb_build_object(
            'react', (select r.kind from qt_cm_reactions r where r.post_id = p.id and r.uid = me),
            'gift', exists (select 1 from qt_cm_token_gifts x where x.post_id = p.id and x.sender = me),
            'ogift', case when o.id is not null then exists (select 1 from qt_cm_token_gifts x where x.post_id = o.id and x.sender = me) else false end,
            'saved', exists (select 1 from qt_cm_saves s where s.post_id = p.id and s.uid = me)) end,
    'rel', qt_cm_rel(me, p.uid),
    'own', case when p.uid = me then jsonb_build_object('status', p.status, 'reason', p.mod_reason, 'note', p.mod_note) else null end)
  from qt_cm_users u
  left join qt_cm_groups g on g.id = p.group_id
  left join qt_cm_posts o on o.id = p.quoted_post_id
  left join qt_cm_users ou on ou.uid = o.uid
  where u.uid = p.uid;
$$;

-- ---------- العدادات: مشغّلات في المعاملة نفسها ----------
create or replace function public.qt_cm_t_post_b() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title or new.body is distinct from old.body then
    new.norm := qt_cm_norm(new.title || ' ' || new.body);
  end if;
  -- حُذف المنشور الأصلي: لا يبقى في الاقتباس شيء من نصه ولا اسم كاتبه
  if tg_op = 'UPDATE' and new.post_type = 'quote' and new.quoted_post_id is null and old.quoted_post_id is not null then
    new.quote_snapshot := null;
  end if;
  return new;
end $$;
drop trigger if exists qt_cm_post_b on public.qt_cm_posts;
create trigger qt_cm_post_b before insert or update on public.qt_cm_posts for each row execute function public.qt_cm_t_post_b();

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
  elsif n and not o then
    update qt_cm_users set posts_count = posts_count + 1 where uid = new.uid;
    if new.group_id is not null then update qt_cm_groups set posts_count = posts_count + 1 where id = new.group_id; end if;
    if new.post_type = 'quote' and new.quoted_post_id is not null then
      update qt_cm_posts set quotes_count = quotes_count + 1 where id = new.quoted_post_id;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists qt_cm_post_a on public.qt_cm_posts;
create trigger qt_cm_post_a after insert or update of status or delete on public.qt_cm_posts for each row execute function public.qt_cm_t_post();

create or replace function public.qt_cm_t_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare o boolean := false; n boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') then o := old.status = 'published'; end if;
  if tg_op in ('INSERT', 'UPDATE') then n := new.status = 'published'; end if;
  if o and not n then update qt_cm_posts set comments_count = greatest(0, comments_count - 1) where id = old.post_id;
  elsif n and not o then update qt_cm_posts set comments_count = comments_count + 1 where id = new.post_id; end if;
  return null;
end $$;
drop trigger if exists qt_cm_comment_a on public.qt_cm_comments;
create trigger qt_cm_comment_a after insert or update of status or delete on public.qt_cm_comments for each row execute function public.qt_cm_t_comment();

create or replace function public.qt_cm_t_react() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update qt_cm_posts set likes_count = greatest(0, likes_count - (old.kind = 'like')::int),
                           dislikes_count = greatest(0, dislikes_count - (old.kind = 'dislike')::int) where id = old.post_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update qt_cm_posts set likes_count = likes_count + (new.kind = 'like')::int,
                           dislikes_count = dislikes_count + (new.kind = 'dislike')::int where id = new.post_id;
  end if;
  return null;
end $$;
drop trigger if exists qt_cm_react_a on public.qt_cm_reactions;
create trigger qt_cm_react_a after insert or update or delete on public.qt_cm_reactions for each row execute function public.qt_cm_t_react();

create or replace function public.qt_cm_t_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare d int := case when tg_op = 'INSERT' then 1 else -1 end; r record;
begin
  if tg_op = 'INSERT' then r := new; else r := old; end if;
  if tg_table_name = 'qt_cm_token_gifts' then update qt_cm_posts set ai_tokens_received = greatest(0, ai_tokens_received + d) where id = r.post_id;
  elsif tg_table_name = 'qt_cm_saves' then update qt_cm_posts set saves_count = greatest(0, saves_count + d) where id = r.post_id;
  elsif tg_table_name = 'qt_cm_shares' then update qt_cm_posts set shares_count = greatest(0, shares_count + d) where id = r.post_id;
  end if;
  return null;
end $$;
drop trigger if exists qt_cm_gift_a on public.qt_cm_token_gifts;
create trigger qt_cm_gift_a after insert or delete on public.qt_cm_token_gifts for each row execute function public.qt_cm_t_count();
drop trigger if exists qt_cm_save_a on public.qt_cm_saves;
create trigger qt_cm_save_a after insert or delete on public.qt_cm_saves for each row execute function public.qt_cm_t_count();
drop trigger if exists qt_cm_share_a on public.qt_cm_shares;
create trigger qt_cm_share_a after insert or delete on public.qt_cm_shares for each row execute function public.qt_cm_t_count();

create or replace function public.qt_cm_t_follow() returns trigger
language plpgsql security definer set search_path = public as $$
declare d int := case when tg_op = 'INSERT' then 1 else -1 end; v_er uuid; v_ee uuid;
begin
  if tg_op = 'INSERT' then v_er := new.follower; v_ee := new.followee; else v_er := old.follower; v_ee := old.followee; end if;
  update qt_cm_users set following_count = greatest(0, following_count + d) where uid = v_er;
  update qt_cm_users set followers_count = greatest(0, followers_count + d) where uid = v_ee;
  return null;
end $$;
drop trigger if exists qt_cm_follow_a on public.qt_cm_follows;
create trigger qt_cm_follow_a after insert or delete on public.qt_cm_follows for each row execute function public.qt_cm_t_follow();

create or replace function public.qt_cm_t_friend() returns trigger
language plpgsql security definer set search_path = public as $$
declare d int := case when tg_op = 'INSERT' then 1 else -1 end; v_a uuid; v_b uuid;
begin
  if tg_op = 'INSERT' then v_a := new.a; v_b := new.b; else v_a := old.a; v_b := old.b; end if;
  update qt_cm_users set friends_count = greatest(0, friends_count + d) where uid in (v_a, v_b);
  return null;
end $$;
drop trigger if exists qt_cm_friend_a on public.qt_cm_friends;
create trigger qt_cm_friend_a after insert or delete on public.qt_cm_friends for each row execute function public.qt_cm_t_friend();

-- أعضاء المجموعة: العدد، وخروج المالك (حذف حسابه أو بياناته) ينقل الملكية إلى أقدم مشرف ثم أقدم عضو، وإلا تُحذف المجموعة
create or replace function public.qt_cm_t_member() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if tg_op = 'INSERT' then
    update qt_cm_groups set members_count = members_count + 1 where id = new.group_id;
    return null;
  end if;
  update qt_cm_groups set members_count = greatest(0, members_count - 1) where id = old.group_id;
  if old.role = 'owner' and exists (select 1 from qt_cm_groups where id = old.group_id) then
    select m.uid into v from qt_cm_group_members m where m.group_id = old.group_id
     order by case m.role when 'mod' then 1 else 2 end, m.joined_at limit 1;
    if v is null then delete from qt_cm_groups where id = old.group_id;
    else
      update qt_cm_group_members set role = 'owner' where group_id = old.group_id and uid = v;
      update qt_cm_groups set owner_id = v where id = old.group_id;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists qt_cm_member_a on public.qt_cm_group_members;
create trigger qt_cm_member_a after insert or delete on public.qt_cm_group_members for each row execute function public.qt_cm_t_member();

-- بصمات هوية الدخول (Google) لحساب
create or replace function public.qt_cm_idkeys(p uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare v text[];
begin
  if p is null or to_regclass('auth.identities') is null then return '{}'::text[]; end if;
  execute 'select coalesce(array_agg(md5(''qt_cm:'' || i.provider || '':'' || i.provider_id)), ''{}''::text[]) from auth.identities i
            where i.user_id = $1 and i.provider is distinct from ''anonymous'' and i.provider_id is not null'
     into v using p;
  return coalesce(v, '{}'::text[]);
end $$;
create or replace function public.qt_cm_t_user_b() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not new.is_banned and exists (select 1 from qt_cm_ban_keys b where b.k = any (qt_cm_idkeys(new.uid)) and b.until > now()) then
    new.is_banned := true; new.ban_by := 'auto'; new.ban_why := 'evasion'; new.banned_at := now();
  end if;
  return new;
end $$;
drop trigger if exists qt_cm_user_b on public.qt_cm_users;
create trigger qt_cm_user_b before insert on public.qt_cm_users for each row execute function public.qt_cm_t_user_b();
create or replace function public.qt_cm_t_user_a() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_banned and (tg_op = 'INSERT' or not old.is_banned) then
    insert into qt_cm_ban_keys (k, uid, at, until) select k, new.uid, now(), 'infinity' from unnest(qt_cm_idkeys(new.uid)) k
    on conflict (k) do update set uid = excluded.uid, until = 'infinity';
  elsif tg_op = 'UPDATE' and old.is_banned and not new.is_banned then
    delete from qt_cm_ban_keys where uid = new.uid;
  end if;
  return null;
end $$;
drop trigger if exists qt_cm_user_a on public.qt_cm_users;
create trigger qt_cm_user_a after insert or update of is_banned on public.qt_cm_users for each row execute function public.qt_cm_t_user_a();
-- حُذف حساب الموقوف: تبقى بصمته سنة من يوم الحذف
create or replace function public.qt_cm_t_bankey() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.uid is null and old.uid is not null then new.until := least(new.until, now() + interval '365 days'); end if;
  return new;
end $$;
drop trigger if exists qt_cm_bankey_b on public.qt_cm_ban_keys;
create trigger qt_cm_bankey_b before update on public.qt_cm_ban_keys for each row execute function public.qt_cm_t_bankey();

-- ---------- الملف والموافقة ----------
-- حالة المستخدم في المجتمع: نوع حسابه، وملفه (يُنشأ أول مرة لحساب Google باسمه المستعار إن صلح)، وما ينتظره، ورصيده
create or replace function public.qt_cm_me(p_alias text default null, p_seed bigint default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g boolean; u qt_cm_users; v_err text; v_seed bigint; v_bal int; v_found boolean;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  g := qt_cm_google(me);
  select * into u from qt_cm_users where uid = me;
  v_found := found;
  if g and not v_found and p_alias is not null and qt_owns(p_alias) then
    v_err := qt_cm_name_err(p_alias, me);
    if v_err is null then
      select coalesce(nullif(p_seed, 0), pr.seed, 0) into v_seed from qt_profiles pr where pr.alias = p_alias;
      begin
        insert into qt_cm_users (uid, name, name_norm, seed) values (me, btrim(p_alias), qt_cm_norm(p_alias), coalesce(v_seed, 0))
        returning * into u;
        v_found := true;
      exception when unique_violation then v_err := 'taken';
      end;
    end if;
  end if;
  select w.bal into v_bal from qt_tok_wallet w where w.uid = me;
  return jsonb_build_object('ok', true, 'auth', case when g then 'google' else 'pseudonym' end, 'eula_v', qt_cm_eula_v(),
    'profile', case when v_found then qt_cm_profj(u, true) else null end,
    'need', case when g and not v_found then coalesce(v_err, 'name') else null end,
    'badge', case when not v_found then null else jsonb_build_object(
        'req', (select count(*) from qt_cm_friend_requests r where r.to_uid = me and r.status = 'pending'),
        'ch', (select count(*) from qt_cm_qcm_challenges c where c.expires_at > now()
                 and ((c.opponent_id = me and c.status = 'pending') or (c.opponent_id = me and c.status = 'accepted' and c.opponent_score is null)
                      or (c.challenger_id = me and c.status in ('pending', 'accepted') and c.challenger_score is null))),
        'grp', (select count(*) from qt_cm_group_join_requests q
                  join qt_cm_group_members m on m.group_id = q.group_id and m.uid = me and m.role in ('owner', 'mod')
                 where q.status = 'pending')) end,
    'bal', v_bal);
end $$;

-- الاسم الظاهر والصفة (ويُنشأ الملف بهما إن لم يكن)؛ وتغيير الاسم مرة في اليوم
create or replace function public.qt_cm_profile_set(p_name text, p_title text default '', p_seed bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); u qt_cm_users; v_err text; v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_t text := coalesce(p_title, '');
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if not qt_cm_google(me) then return jsonb_build_object('ok', false, 'why', 'google'); end if;
  if v_t not in ('', 'student', 'candidate', 'researcher', 'interested', 'lawyer') then return jsonb_build_object('ok', false, 'why', 'title'); end if;
  v_err := qt_cm_name_err(v_name, me);
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into u from qt_cm_users where uid = me;
  begin
    if not found then
      insert into qt_cm_users (uid, name, name_norm, title, seed) values (me, v_name, qt_cm_norm(v_name), v_t, coalesce(p_seed, 0)) returning * into u;
    else
      if u.is_banned then return jsonb_build_object('ok', false, 'why', 'banned'); end if;
      if qt_cm_norm(v_name) <> u.name_norm and u.name_at > u.created_at and u.name_at > now() - interval '1 day' then
        return jsonb_build_object('ok', false, 'why', 'name_wait');
      end if;
      update qt_cm_users set name = v_name, name_norm = qt_cm_norm(v_name), title = v_t, seed = coalesce(p_seed, seed),
             name_at = case when qt_cm_norm(v_name) <> name_norm then now() else name_at end
       where uid = me returning * into u;
    end if;
  exception when unique_violation then return jsonb_build_object('ok', false, 'why', 'taken');
  end;
  return jsonb_build_object('ok', true, 'profile', qt_cm_profj(u, true));
end $$;

create or replace function public.qt_cm_eula(p_v text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if not qt_cm_google(me) then return jsonb_build_object('ok', false, 'why', 'google'); end if;
  if coalesce(p_v, '') <> qt_cm_eula_v() then return jsonb_build_object('ok', false, 'why', 'version'); end if;
  update qt_cm_users set eula_v = p_v, eula_at = now() where uid = me;
  if not found then return jsonb_build_object('ok', false, 'why', 'profile'); end if;
  return jsonb_build_object('ok', true, 'eula_v', p_v);
end $$;

-- ---------- القراءة (للاسم المستعار وGoogle معاً) ----------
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
            from qt_cm_posts p join qt_cm_users u on u.uid = p.uid
           where p.status = 'published' and not u.is_banned and not qt_cm_blocked(me, p.uid)
             and case coalesce(p_scope, 'all')
                   when 'group' then p.group_id = p_gid
                   when 'user' then p.uid = p_uid and p.group_id is null
                   when 'following' then p.group_id is null and exists (select 1 from qt_cm_follows f where f.follower = me and f.followee = p.uid)
                   when 'saved' then exists (select 1 from qt_cm_saves s where s.uid = me and s.post_id = p.id)
                                     and (p.group_id is null or qt_cm_gvis(p.group_id, me))
                   else p.group_id is null end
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

-- منشور واحد بنصه كاملاً وتعليقاته (المنشورة، وتعليقات القارئ نفسه بحالتها)
create or replace function public.qt_cm_post(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); p qt_cm_posts;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select * into p from qt_cm_posts where id = p_id;
  if not found or not (qt_cm_pvis(p, me) or (p.uid = me and p.status <> 'deleted')) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  return jsonb_build_object('ok', true, 'post', qt_cm_pj(p, me, true), 'comments', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'uid', c.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'at', c.created_at,
                                        'body', c.body, 'self', c.uid = me, 'del', c.uid = me or p.uid = me,
                                        'own', case when c.uid = me then jsonb_build_object('status', c.status, 'reason', c.mod_reason) end)
                     order by c.id)
      from (select * from qt_cm_comments c0 where c0.post_id = p.id order by c0.id desc limit 300) c join qt_cm_users u on u.uid = c.uid
     where (c.status = 'published' and not u.is_banned and not qt_cm_blocked(me, c.uid)) or (c.uid = me and c.status <> 'deleted')), '[]'::jsonb));
end $$;

-- ملف مستخدم: بياناته وعداداته وعلاقتي به وأصدقاؤه؛ ومن حظرني لا يظهر لي، ومن حظرته أراه لأرفع الحظر
create or replace function public.qt_cm_user(p_uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); u qt_cm_users;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select * into u from qt_cm_users where uid = p_uid;
  if not found or exists (select 1 from qt_cm_blocks k where k.blocker = p_uid and k.blocked = me) then
    return jsonb_build_object('ok', false, 'why', 'gone');
  end if;
  if exists (select 1 from qt_cm_blocks k where k.blocker = me and k.blocked = p_uid) then
    return jsonb_build_object('ok', true, 'blocked', true, 'user', jsonb_build_object('uid', u.uid, 'name', u.name, 'seed', u.seed));
  end if;
  return jsonb_build_object('ok', true, 'blocked', false, 'user', qt_cm_profj(u, me = p_uid), 'rel', qt_cm_rel(me, p_uid),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('uid', f.uid, 'name', f.name, 'ttl', f.title, 'seed', f.seed) order by f.name)
                           from (select v.* from qt_cm_friends x join qt_cm_users v on v.uid = case when x.a = p_uid then x.b else x.a end
                                  where (x.a = p_uid or x.b = p_uid) and not v.is_banned and not qt_cm_blocked(me, v.uid) limit 200) f), '[]'::jsonb));
end $$;

-- منشوراتي بحالاتها: published | review (قيد الفحص أو المراجعة) | hidden
create or replace function public.qt_cm_mine(p_tab text default 'published', p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); v_rows jsonb; v_n int; v_off int := least(greatest(coalesce(p_offset, 0), 0), 3000);
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select coalesce(jsonb_agg(qt_cm_pj(x.p0, me, false) order by (x.p0).created_at desc, (x.p0).id desc), '[]'::jsonb), count(*) into v_rows, v_n
    from (select p0 from qt_cm_posts p0 where p0.uid = me
             and case coalesce(p_tab, 'published') when 'review' then p0.status in ('checking', 'pending_review')
                                                   when 'hidden' then p0.status = 'hidden' else p0.status = 'published' end
           order by p0.created_at desc, p0.id desc offset v_off limit 21) x;
  if v_n > 20 then v_rows := v_rows - 20; end if;
  return jsonb_build_object('ok', true, 'items', v_rows, 'more', v_n > 20);
end $$;

-- ---------- النشر والتعليق (بالطبقة 1 هنا، والطبقة 2 في qt-ai) ----------
create or replace function public.qt_cm_post_create(p_cat text, p_title text, p_body text, p_gid bigint default null,
  p_qid text default null, p_quote bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(true); v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, '')); v_cat text := coalesce(p_cat, ''); o qt_cm_posts; ou qt_cm_users; l jsonb;
  v_status text; v_reason text; v_id bigint; v_snap jsonb;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_quote is not null then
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
    if char_length(v_body) < 10 or char_length(v_body) > 6000 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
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
  insert into qt_cm_posts (uid, group_id, post_type, category, title, body, qid, quoted_post_id, quote_snapshot, status, mod_reason, mod_by, mod_at)
  values (me, p_gid, case when p_quote is null then 'original' else 'quote' end, v_cat, v_title, v_body, p_qid, p_quote, v_snap, v_status,
          v_reason, case when v_reason is not null then 'l1' end, case when v_reason is not null then now() end)
  returning id into v_id;
  if v_reason is not null then
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason) values ('system', 'l1_review', 'post', v_id, me, l->>'why');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status, 'why', l->>'why');
end $$;

-- حذف منشوري نهائياً (بتعليقاته وتفاعلاته وهداياه وحفظه)، ويصير كل اقتباس له «لم يعد متاحاً» دون نصه
create or replace function public.qt_cm_post_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if not exists (select 1 from qt_cm_posts where id = p_id and uid = me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  delete from qt_cm_reports where target_kind = 'comment' and target_id in (select id from qt_cm_comments where post_id = p_id);
  delete from qt_cm_reports where target_kind = 'post' and target_id = p_id;
  delete from qt_cm_posts where id = p_id and uid = me;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qt_cm_comment_create(p_post bigint, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(true); p qt_cm_posts; v_body text := btrim(coalesce(p_body, '')); l jsonb;
  v_status text; v_reason text; v_id bigint;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if qt_cm_blocked(me, p.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  if not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if char_length(v_body) < 1 or char_length(v_body) > 1500 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  l := qt_cm_l1(v_body);
  if l->>'act' = 'reject' then return jsonb_build_object('ok', false, 'why', l->>'why'); end if;
  if not qt_cm_hit('comment', qt_cm_lim('comments_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  if l->>'act' = 'review' then v_status := 'pending_review'; v_reason := 'L1:' || (l->>'why'); else v_status := 'checking'; end if;
  insert into qt_cm_comments (post_id, uid, body, status, mod_reason, mod_by, mod_at)
  values (p_post, me, v_body, v_status, v_reason, case when v_reason is not null then 'l1' end, case when v_reason is not null then now() end)
  returning id into v_id;
  if v_reason is not null then
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason) values ('system', 'l1_review', 'comment', v_id, me, l->>'why');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status, 'why', l->>'why');
end $$;

-- حذف تعليق: صاحبه، أو صاحب المنشور على منشوره
create or replace function public.qt_cm_comment_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if not exists (select 1 from qt_cm_comments c join qt_cm_posts p on p.id = c.post_id where c.id = p_id and (c.uid = me or p.uid = me)) then
    return jsonb_build_object('ok', false, 'why', 'gone');
  end if;
  delete from qt_cm_reports where target_kind = 'comment' and target_id = p_id;
  delete from qt_cm_comments where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- التفاعل ----------
-- أعجبني / لم يعجبني: تبديل آمن (أحدهما أو لا شيء)، والعدادات بمشغّل في المعاملة نفسها
create or replace function public.qt_cm_react(p_post bigint, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts; v_old text; v_new text;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_kind not in ('like', 'dislike') then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found or not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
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

-- إهداء 1 توكن TAHIRO AI لصاحب المنشور (أو لكاتب المنشور الأصلي في الاقتباس: p_to = 'original'): مرة لكل منشور، وحدّ يومي،
-- ولا لنفسه، ولا بين محظورَين؛ ونقل ذري بين المحفظتين بقفل المحفظة نفسه (qt_tok:<المعرّف>، الأصغر أولاً) وسجلّهما
create or replace function public.qt_cm_gift(p_post bigint, p_to text default 'author') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts; v_sb int; v_rb int; v_day timestamptz;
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
  if exists (select 1 from qt_cm_token_gifts g where g.post_id = p.id and g.sender = me) then return jsonb_build_object('ok', false, 'why', 'already'); end if;
  v_day := (qt_tok_day())::timestamp at time zone 'Africa/Casablanca';
  if (select count(*) from qt_cm_token_gifts g where g.sender = me and g.at >= v_day) >= qt_cm_lim('gifts_day') then
    return jsonb_build_object('ok', false, 'why', 'limit');
  end if;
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

create or replace function public.qt_cm_save(p_post bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts; v_on boolean;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found or not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if not qt_cm_hit('save', qt_cm_lim('save_hour'), true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  delete from qt_cm_saves where uid = me and post_id = p_post;
  if found then v_on := false; else insert into qt_cm_saves (uid, post_id) values (me, p_post); v_on := true; end if;
  return jsonb_build_object('ok', true, 'saved', v_on);
end $$;

-- مشاركة خارجية: تُعدّ مرة لكل حساب Google (والاسم المستعار يشارك الرابط ولا يُكتب عنه شيء)
create or replace function public.qt_cm_share(p_post bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); p qt_cm_posts;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into p from qt_cm_posts where id = p_post;
  if not found or not qt_cm_pvis(p, me) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  insert into qt_cm_shares (uid, post_id) values (me, p_post) on conflict do nothing;
  return jsonb_build_object('ok', true, 'n', (select x.shares_count from qt_cm_posts x where x.id = p_post));
end $$;

-- ---------- العلاقات ----------
create or replace function public.qt_cm_follow(p_uid uuid, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text;
begin
  if coalesce(p_on, true) then
    v_err := qt_cm_can(false);
    if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
    if p_uid = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
    if not exists (select 1 from qt_cm_users u where u.uid = p_uid and not u.is_banned) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
    if qt_cm_blocked(me, p_uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
    if not qt_cm_hit('follow', qt_cm_lim('follow_hour'), true) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
    insert into qt_cm_follows (follower, followee) values (me, p_uid) on conflict do nothing;
  else
    if me is null or not qt_cm_google(me) then return jsonb_build_object('ok', false, 'why', 'google'); end if;
    delete from qt_cm_follows where follower = me and followee = p_uid;
  end if;
  return jsonb_build_object('ok', true, 'follow', coalesce(p_on, true),
                            'followers', coalesce((select u.followers_count from qt_cm_users u where u.uid = p_uid), 0));
end $$;

-- الأصدقاء: request | cancel | accept | reject | remove ← {state: none | out | in | friends}
create or replace function public.qt_cm_friend(p_uid uuid, p_act text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text; r qt_cm_friend_requests;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if not qt_cm_google(me) then return jsonb_build_object('ok', false, 'why', 'google'); end if;
  if p_uid = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if not exists (select 1 from qt_cm_users u where u.uid = p_uid) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if p_act in ('request', 'accept') then
    v_err := qt_cm_can(false);
    if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
    if qt_cm_blocked(me, p_uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
    if exists (select 1 from qt_cm_users u where u.uid = p_uid and u.is_banned) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  end if;
  if p_act = 'request' then
    if exists (select 1 from qt_cm_friends x where x.a = least(me, p_uid) and x.b = greatest(me, p_uid)) then
      return jsonb_build_object('ok', true, 'state', 'friends');
    end if;
    if exists (select 1 from qt_cm_friend_requests q where q.from_uid = me and q.to_uid = p_uid and q.status = 'pending') then
      return jsonb_build_object('ok', true, 'state', 'out');
    end if;
    if exists (select 1 from qt_cm_friend_requests q where q.from_uid = p_uid and q.to_uid = me and q.status = 'pending') then
      p_act := 'accept';                                    -- طلبه ينتظرني: طلبي قبول له
    else
      if exists (select 1 from qt_cm_friend_requests q where q.from_uid = me and q.to_uid = p_uid and q.status = 'rejected'
                  and q.decided_at > now() - interval '7 days') then
        return jsonb_build_object('ok', false, 'why', 'cooldown');
      end if;
      if (select u.friends_count from qt_cm_users u where u.uid = me) >= qt_cm_lim('friends_max')
         or (select u.friends_count from qt_cm_users u where u.uid = p_uid) >= qt_cm_lim('friends_max') then
        return jsonb_build_object('ok', false, 'why', 'full');
      end if;
      if not qt_cm_hit('friend', qt_cm_lim('friend_req_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
      begin
        insert into qt_cm_friend_requests (from_uid, to_uid) values (me, p_uid);
      exception when unique_violation then null;
      end;
      return jsonb_build_object('ok', true, 'state', 'out');
    end if;
  end if;
  if p_act = 'accept' then
    update qt_cm_friend_requests set status = 'accepted', decided_at = now()
     where from_uid = p_uid and to_uid = me and status = 'pending' returning * into r;
    if r.id is null then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
    insert into qt_cm_friends (a, b) values (least(me, p_uid), greatest(me, p_uid)) on conflict do nothing;
    return jsonb_build_object('ok', true, 'state', 'friends');
  elsif p_act = 'cancel' then
    update qt_cm_friend_requests set status = 'cancelled', decided_at = now() where from_uid = me and to_uid = p_uid and status = 'pending';
    return jsonb_build_object('ok', true, 'state', 'none');
  elsif p_act = 'reject' then
    update qt_cm_friend_requests set status = 'rejected', decided_at = now() where from_uid = p_uid and to_uid = me and status = 'pending';
    return jsonb_build_object('ok', true, 'state', 'none');
  elsif p_act = 'remove' then
    delete from qt_cm_friends where a = least(me, p_uid) and b = greatest(me, p_uid);
    return jsonb_build_object('ok', true, 'state', 'none');
  end if;
  return jsonb_build_object('ok', false, 'why', 'bad');
end $$;

create or replace function public.qt_cm_requests() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', auth.uid() is not null,
    'in', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'uid', u.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'at', r.created_at) order by r.id desc)
                      from qt_cm_friend_requests r join qt_cm_users u on u.uid = r.from_uid
                     where r.to_uid = auth.uid() and r.status = 'pending' and not u.is_banned and not qt_cm_blocked(auth.uid(), u.uid)), '[]'::jsonb),
    'out', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'uid', u.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'at', r.created_at) order by r.id desc)
                       from qt_cm_friend_requests r join qt_cm_users u on u.uid = r.to_uid
                      where r.from_uid = auth.uid() and r.status = 'pending'), '[]'::jsonb));
$$;

create or replace function public.qt_cm_follow_list(p_dir text default 'following') returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', auth.uid() is not null, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('uid', u.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'at', f.at,
                                        'rel', qt_cm_rel(auth.uid(), u.uid)) order by f.at desc)
      from (select * from qt_cm_follows f0
             where case when p_dir = 'followers' then f0.followee = auth.uid() else f0.follower = auth.uid() end
             order by f0.at desc limit 300) f
      join qt_cm_users u on u.uid = case when p_dir = 'followers' then f.follower else f.followee end
     where not u.is_banned and not qt_cm_blocked(auth.uid(), u.uid)), '[]'::jsonb));
$$;

-- الحظر: يخفي منشورات كلٍّ منهما وتعليقاته عن الآخر فوراً، ويقطع المتابعة والصداقة وطلباتها والتحديات المفتوحة بينهما،
-- ويمنع بعدها طلب الصداقة والهدية والاقتباس والتعليق بينهما؛ ويحظر القارئ بالاسم المستعار أيضاً (ليخفي ما لا يريد رؤيته)
create or replace function public.qt_cm_block(p_uid uuid, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if p_uid is null or p_uid = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if not exists (select 1 from qt_cm_users u where u.uid = p_uid) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if coalesce(p_on, true) then
    insert into qt_cm_blocks (blocker, blocked) values (me, p_uid) on conflict do nothing;
    delete from qt_cm_follows where (follower = me and followee = p_uid) or (follower = p_uid and followee = me);
    delete from qt_cm_friends where a = least(me, p_uid) and b = greatest(me, p_uid);
    update qt_cm_friend_requests set status = 'cancelled', decided_at = now()
     where status = 'pending' and ((from_uid = me and to_uid = p_uid) or (from_uid = p_uid and to_uid = me));
    update qt_cm_qcm_challenges set status = 'cancelled'
     where status in ('pending', 'accepted') and ((challenger_id = me and opponent_id = p_uid) or (challenger_id = p_uid and opponent_id = me));
  else
    delete from qt_cm_blocks where blocker = me and blocked = p_uid;
  end if;
  return jsonb_build_object('ok', true, 'blocked', coalesce(p_on, true));
end $$;

create or replace function public.qt_cm_blocks() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', auth.uid() is not null, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('uid', u.uid, 'name', u.name, 'seed', u.seed, 'at', k.at) order by k.at desc)
      from qt_cm_blocks k join qt_cm_users u on u.uid = k.blocked where k.blocker = auth.uid()), '[]'::jsonb));
$$;

-- البلاغ: منشور أو تعليق أو مستخدم أو مجموعة، مرة لكل مبلِّغ، ولكل قارئ (والاسم المستعار منهم)؛ وثلاثة مبلِّغين مختلفين
-- بحسابات Google يخفون المنشور أو التعليق أو المجموعة تلقائياً حتى يراجعه المؤلف
create or replace function public.qt_cm_report(p_kind text, p_id bigint, p_uid uuid, p_reason text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_owner uuid; v_n int; v_hidden boolean := false; v_note text := left(btrim(coalesce(p_note, '')), 300);
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if p_reason not in ('insult', 'threat', 'defamation', 'impersonation', 'sexual', 'hate', 'user_ad', 'consultation', 'referral', 'spam', 'other') then
    return jsonb_build_object('ok', false, 'why', 'reason');
  end if;
  if p_kind = 'post' then select uid into v_owner from qt_cm_posts where id = p_id and status <> 'deleted';
  elsif p_kind = 'comment' then select uid into v_owner from qt_cm_comments where id = p_id and status <> 'deleted';
  elsif p_kind = 'group' then select owner_id into v_owner from qt_cm_groups where id = p_id and status <> 'deleted';
  elsif p_kind = 'user' then select uid into v_owner from qt_cm_users where uid = p_uid; p_id := null;
  else return jsonb_build_object('ok', false, 'why', 'bad');
  end if;
  if v_owner is null and p_kind <> 'group' then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if v_owner = me then return jsonb_build_object('ok', false, 'why', 'own'); end if;
  if not qt_cm_hit('report', qt_cm_lim('reports_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  begin
    insert into qt_cm_reports (reporter, target_kind, target_id, target_uid, reason, note)
    values (me, p_kind, p_id, v_owner, p_reason, nullif(v_note, ''));
  exception when unique_violation then return jsonb_build_object('ok', true, 'dup', true);
  end;
  if p_kind <> 'user' then
    -- الحسابات المجهولة سهلة الإنشاء: بلاغها يصل إلى المؤلف ولا يُخفي وحده شيئاً
    select count(distinct r.reporter) into v_n from qt_cm_reports r
     where r.target_kind = p_kind and r.target_id = p_id and r.status = 'open' and qt_cm_google(r.reporter);
    if p_kind = 'post' then
      update qt_cm_posts set reports_count = v_n where id = p_id;
      if v_n >= qt_cm_lim('reports_hide') then
        update qt_cm_posts set status = 'hidden', mod_reason = 'reports', mod_by = 'reports', mod_at = now() where id = p_id and status = 'published';
        v_hidden := found;
      end if;
    elsif p_kind = 'comment' then
      update qt_cm_comments set reports_count = v_n where id = p_id;
      if v_n >= qt_cm_lim('reports_hide') then
        update qt_cm_comments set status = 'hidden', mod_reason = 'reports', mod_by = 'reports', mod_at = now() where id = p_id and status = 'published';
        v_hidden := found;
      end if;
    else
      update qt_cm_groups set reports_count = v_n where id = p_id;
      if v_n >= qt_cm_lim('reports_hide') then
        update qt_cm_groups set status = 'hidden', mod_reason = 'reports', mod_by = 'reports', mod_at = now() where id = p_id and status = 'active';
        v_hidden := found;
      end if;
    end if;
    if v_hidden then
      insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason, detail)
      values ('reports', 'report_hide', p_kind, p_id, v_owner, p_reason, jsonb_build_object('reporters', v_n));
    end if;
  end if;
  return jsonb_build_object('ok', true, 'hidden', v_hidden);
end $$;

-- ---------- المجموعات ----------
create or replace function public.qt_cm_group_create(p_name text, p_about text default '', p_vis text default 'public') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(true); v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_about text := btrim(coalesce(p_about, '')); l jsonb; v_status text; v_reason text; v_id bigint;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if coalesce(p_vis, '') not in ('public', 'private') then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if char_length(v_name) < 3 or char_length(v_name) > 60 or char_length(v_about) > 400 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  if (select count(*) from qt_cm_groups g where g.owner_id = me and g.status <> 'deleted') >= qt_cm_lim('groups_owned') then
    return jsonb_build_object('ok', false, 'why', 'owned');
  end if;
  if exists (select 1 from qt_cm_groups g where g.name_norm = qt_cm_norm(v_name) and g.status <> 'deleted') then
    return jsonb_build_object('ok', false, 'why', 'taken');
  end if;
  l := qt_cm_l1(v_name || E'\n' || v_about);
  if l->>'act' = 'reject' then return jsonb_build_object('ok', false, 'why', l->>'why'); end if;
  if not qt_cm_hit('group', qt_cm_lim('groups_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  if l->>'act' = 'review' then v_status := 'pending_review'; v_reason := 'L1:' || (l->>'why'); else v_status := 'checking'; end if;
  begin
    insert into qt_cm_groups (owner_id, name, name_norm, description, visibility, status, mod_reason, mod_by, mod_at)
    values (me, v_name, qt_cm_norm(v_name), v_about, p_vis, v_status, v_reason, case when v_reason is not null then 'l1' end,
            case when v_reason is not null then now() end)
    returning id into v_id;
  exception when unique_violation then return jsonb_build_object('ok', false, 'why', 'taken');
  end;
  insert into qt_cm_group_members (group_id, uid, role) values (v_id, me, 'owner');
  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status, 'why', l->>'why');
end $$;

create or replace function public.qt_cm_gj(g public.qt_cm_groups, me uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', g.id, 'name', g.name, 'about', g.description, 'vis', g.visibility, 'members', g.members_count,
           'posts', g.posts_count, 'at', g.created_at, 'owner', g.owner_id,
           'role', (select m.role from qt_cm_group_members m where m.group_id = g.id and m.uid = me),
           'req', (select q.status from qt_cm_group_join_requests q where q.group_id = g.id and q.uid = me),
           'own', case when g.owner_id = me then jsonb_build_object('status', g.status, 'reason', g.mod_reason) end);
$$;

-- دليل المجموعات (all: النشطة العامة والخاصة بأسمائها، ومحتوى الخاصة لأعضائها وحدهم) ومجموعاتي (mine)
create or replace function public.qt_cm_groups(p_scope text default 'all', p_q text default '', p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); v_toks text[]; v_rows jsonb; v_n int; v_off int := least(greatest(coalesce(p_offset, 0), 0), 3000);
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select coalesce(array_agg(t), '{}'::text[]) into v_toks from (select t from unnest(qt_cm_toks(p_q)) t where char_length(t) >= 2 limit 5) x;
  select coalesce(jsonb_agg(qt_cm_gj(x.g0, me) order by (x.g0).members_count desc, (x.g0).id desc), '[]'::jsonb), count(*) into v_rows, v_n
    from (select g0 from qt_cm_groups g0
           where case when p_scope = 'mine'
                      then g0.status <> 'deleted' and exists (select 1 from qt_cm_group_members m where m.group_id = g0.id and m.uid = me)
                           and (g0.status in ('active') or g0.owner_id = me)
                      else g0.status = 'active' end
             and not exists (select 1 from unnest(v_toks) t where position(t in qt_cm_norm(g0.name || ' ' || g0.description)) = 0)
             and not qt_cm_blocked(me, g0.owner_id)
           order by g0.members_count desc, g0.id desc offset v_off limit 31) x;
  if v_n > 30 then v_rows := v_rows - 30; end if;
  return jsonb_build_object('ok', true, 'items', v_rows, 'more', v_n > 30);
end $$;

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
    'members', case when g.visibility = 'public' or v_role is not null then coalesce((
        select jsonb_agg(jsonb_build_object('uid', u.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'role', m.role)
                         order by case m.role when 'owner' then 1 when 'mod' then 2 else 3 end, m.joined_at)
          from (select * from qt_cm_group_members m0 where m0.group_id = p_id order by case m0.role when 'owner' then 1 when 'mod' then 2 else 3 end, m0.joined_at limit 60) m
          join qt_cm_users u on u.uid = m.uid where not qt_cm_blocked(me, u.uid)), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- الانضمام: العامة فوراً، والخاصة بطلب يقبله المالك أو المشرف
create or replace function public.qt_cm_group_join(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); g qt_cm_groups; q qt_cm_group_join_requests;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into g from qt_cm_groups where id = p_id and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if exists (select 1 from qt_cm_group_members m where m.group_id = p_id and m.uid = me) then return jsonb_build_object('ok', true, 'state', 'member'); end if;
  if qt_cm_blocked(me, g.owner_id) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  if (select count(*) from qt_cm_group_members m where m.uid = me) >= qt_cm_lim('groups_joined') then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  if g.visibility = 'public' then
    insert into qt_cm_group_members (group_id, uid) values (p_id, me) on conflict do nothing;
    return jsonb_build_object('ok', true, 'state', 'member');
  end if;
  select * into q from qt_cm_group_join_requests where group_id = p_id and uid = me;
  if found and q.status = 'pending' then return jsonb_build_object('ok', true, 'state', 'pending'); end if;
  if found and q.status = 'rejected' and q.decided_at > now() - interval '7 days' then return jsonb_build_object('ok', false, 'why', 'cooldown'); end if;
  insert into qt_cm_group_join_requests (group_id, uid, status, created_at, decided_at) values (p_id, me, 'pending', now(), null)
  on conflict (group_id, uid) do update set status = 'pending', created_at = now(), decided_at = null;
  return jsonb_build_object('ok', true, 'state', 'pending');
end $$;

create or replace function public.qt_cm_group_leave(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_role text;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select m.role into v_role from qt_cm_group_members m where m.group_id = p_id and m.uid = me;
  if v_role is null then
    delete from qt_cm_group_join_requests where group_id = p_id and uid = me and status = 'pending';
    return jsonb_build_object('ok', true, 'state', 'none');
  end if;
  if v_role = 'owner' then return jsonb_build_object('ok', false, 'why', 'owner'); end if;
  delete from qt_cm_group_members where group_id = p_id and uid = me;
  return jsonb_build_object('ok', true, 'state', 'none');
end $$;

create or replace function public.qt_cm_group_reqs(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from qt_cm_group_members m where m.group_id = p_id and m.uid = me and m.role in ('owner', 'mod')) then
    return jsonb_build_object('ok', false, 'why', 'role');
  end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('uid', u.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed, 'at', q.created_at) order by q.created_at)
      from qt_cm_group_join_requests q join qt_cm_users u on u.uid = q.uid
     where q.group_id = p_id and q.status = 'pending' and not u.is_banned and not qt_cm_blocked(me, u.uid)), '[]'::jsonb));
end $$;

create or replace function public.qt_cm_group_decide(p_id bigint, p_uid uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from qt_cm_group_members m join qt_cm_groups g on g.id = m.group_id
                                where m.group_id = p_id and m.uid = me and m.role in ('owner', 'mod') and g.status = 'active') then
    return jsonb_build_object('ok', false, 'why', 'role');
  end if;
  update qt_cm_group_join_requests set status = case when p_accept then 'accepted' else 'rejected' end, decided_at = now()
   where group_id = p_id and uid = p_uid and status = 'pending';
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if p_accept then insert into qt_cm_group_members (group_id, uid) values (p_id, p_uid) on conflict do nothing; end if;
  return jsonb_build_object('ok', true);
end $$;

-- إدارة الأعضاء: المالك يرقّي إلى مشرف أو يعيده عضواً أو ينقل الملكية؛ والمالك والمشرف يُخرجان العضو (والمشرف لا يُخرج مشرفاً)
create or replace function public.qt_cm_group_member(p_id bigint, p_uid uuid, p_act text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_me text; v_him text;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select m.role into v_me from qt_cm_group_members m where m.group_id = p_id and m.uid = me;
  select m.role into v_him from qt_cm_group_members m where m.group_id = p_id and m.uid = p_uid;
  if v_me is null or v_me = 'member' then return jsonb_build_object('ok', false, 'why', 'role'); end if;
  if v_him is null or p_uid = me then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if p_act = 'remove' then
    if v_him = 'owner' or (v_me = 'mod' and v_him = 'mod') then return jsonb_build_object('ok', false, 'why', 'role'); end if;
    delete from qt_cm_group_members where group_id = p_id and uid = p_uid;
  elsif p_act in ('mod', 'member') then
    if v_me <> 'owner' then return jsonb_build_object('ok', false, 'why', 'role'); end if;
    update qt_cm_group_members set role = p_act where group_id = p_id and uid = p_uid;
  elsif p_act = 'owner' then
    if v_me <> 'owner' then return jsonb_build_object('ok', false, 'why', 'role'); end if;
    update qt_cm_group_members set role = 'mod' where group_id = p_id and uid = me;
    update qt_cm_group_members set role = 'owner' where group_id = p_id and uid = p_uid;
    update qt_cm_groups set owner_id = p_uid where id = p_id;
  else return jsonb_build_object('ok', false, 'why', 'bad');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qt_cm_group_delete(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from qt_cm_groups g where g.id = p_id and g.owner_id = me) then return jsonb_build_object('ok', false, 'why', 'role'); end if;
  delete from qt_cm_reports where target_kind = 'group' and target_id = p_id;
  delete from qt_cm_reports where target_kind = 'post' and target_id in (select id from qt_cm_posts where group_id = p_id);
  delete from qt_cm_groups where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- تحدي QCM مع صديق ----------
create or replace function public.qt_cm_ch_create(p_uid uuid, p_cat text, p_n int, p_pool text[] default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); v_ids text[]; v_id bigint;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_uid is null or p_uid = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if not exists (select 1 from qt_cm_friends x where x.a = least(me, p_uid) and x.b = greatest(me, p_uid)) then
    return jsonb_build_object('ok', false, 'why', 'friends');
  end if;
  if qt_cm_blocked(me, p_uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
  if exists (select 1 from qt_cm_users u where u.uid = p_uid and u.is_banned) then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if coalesce(p_n, 0) not in (5, 10) then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if coalesce(p_cat, '') <> 'mixed' and not exists (select 1 from qt_kb k where k.branch = p_cat) then return jsonb_build_object('ok', false, 'why', 'cat'); end if;
  if (select count(*) from qt_cm_qcm_challenges c where c.status in ('pending', 'accepted') and c.expires_at > now()
        and ((c.challenger_id = me and c.opponent_id = p_uid) or (c.challenger_id = p_uid and c.opponent_id = me))) >= qt_cm_lim('ch_open_pair') then
    return jsonb_build_object('ok', false, 'why', 'open');
  end if;
  if not qt_cm_hit('challenge', qt_cm_lim('ch_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  select array_agg(id) into v_ids from (select k.id from qt_kb k where (p_cat = 'mixed' or k.branch = p_cat) and k.conf is distinct from 'r'
                                          and (p_pool is null or cardinality(p_pool) = 0 or k.id = any (p_pool[1:3000]))
                                        order by random() limit p_n) x;
  if coalesce(cardinality(v_ids), 0) < p_n then return jsonb_build_object('ok', false, 'why', 'bank'); end if;
  insert into qt_cm_qcm_challenges (challenger_id, opponent_id, category, n, question_ids) values (me, p_uid, p_cat, p_n, v_ids) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- بطاقة التحدي لطرفيه: نتيجتي متى أجبت، ونتيجة صديقي متى أجاب كلانا (فلا يرى أحدهما نتيجة الآخر قبل أن يجيب)
create or replace function public.qt_cm_chj(c public.qt_cm_qcm_challenges, me uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'cat', c.category, 'n', c.n, 'at', c.created_at, 'until', c.expires_at,
           'status', case when c.status in ('pending', 'accepted') and c.expires_at <= now() then 'expired' else c.status end,
           'me', case when c.challenger_id = me then 'challenger' else 'opponent' end,
           'friend', jsonb_build_object('uid', f.uid, 'name', f.name, 'seed', f.seed),
           'mine', case when c.challenger_id = me then c.challenger_score else c.opponent_score end,
           'theirs', case when c.status = 'completed' then case when c.challenger_id = me then c.opponent_score else c.challenger_score end end,
           'they_done', case when c.challenger_id = me then c.opponent_score is not null else c.challenger_score is not null end,
           'my_secs', case when c.challenger_id = me then c.challenger_secs else c.opponent_secs end,
           'their_secs', case when c.status = 'completed' then case when c.challenger_id = me then c.opponent_secs else c.challenger_secs end end)
    from qt_cm_users f where f.uid = case when c.challenger_id = me then c.opponent_id else c.challenger_id end;
$$;

create or replace function public.qt_cm_ch_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', auth.uid() is not null, 'items', coalesce((
    select jsonb_agg(qt_cm_chj(x.c0, auth.uid()) order by (x.c0).id desc)
      from (select c0 from qt_cm_qcm_challenges c0 where (c0.challenger_id = auth.uid() or c0.opponent_id = auth.uid())
               and (c0.created_at > now() - interval '30 days') order by c0.id desc limit 40) x), '[]'::jsonb));
$$;

create or replace function public.qt_cm_ch_respond(p_id bigint, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false);
begin
  if v_err is not null and not (v_err = 'banned' and not p_accept) then return jsonb_build_object('ok', false, 'why', v_err); end if;
  update qt_cm_qcm_challenges set status = case when p_accept then 'accepted' else 'declined' end
   where id = p_id and opponent_id = me and status = 'pending' and expires_at > now();
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  return jsonb_build_object('ok', true, 'status', case when p_accept then 'accepted' else 'declined' end);
end $$;

create or replace function public.qt_cm_ch_get(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); c qt_cm_qcm_challenges;
begin
  select * into c from qt_cm_qcm_challenges where id = p_id and (challenger_id = me or opponent_id = me);
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  return jsonb_build_object('ok', true, 'ch', qt_cm_chj(c, me), 'ids', to_jsonb(c.question_ids));
end $$;

-- الأجوبة تُصحَّح هنا من البنك نفسه (qt_kb.correct): الجواب الصحيح ما طابق الخيارات الصحيحة كلها دون زيادة؛ وكل طرف يكتب
-- نتيجته وحده مرة واحدة، فلا يمس أحدهما نتيجة الآخر
create or replace function public.qt_cm_ch_submit(p_id bigint, p_ans jsonb, p_secs int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); c qt_cm_qcm_challenges; v_score int; v_side text;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into c from qt_cm_qcm_challenges where id = p_id and (challenger_id = me or opponent_id = me) for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if c.status not in ('pending', 'accepted') or c.expires_at <= now() then return jsonb_build_object('ok', false, 'why', 'state'); end if;
  v_side := case when c.challenger_id = me then 'challenger' else 'opponent' end;
  if (v_side = 'challenger' and c.challenger_score is not null) or (v_side = 'opponent' and c.opponent_score is not null) then
    return jsonb_build_object('ok', false, 'why', 'done');
  end if;
  if jsonb_typeof(coalesce(p_ans, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_ans) > 50 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  with a as (
    select distinct on (x->>'id') x->>'id' as id,
           (select coalesce(array_agg(distinct v::int order by v::int), '{}'::int[]) from jsonb_array_elements_text(case when jsonb_typeof(x->'sel') = 'array' then x->'sel' else '[]'::jsonb end) v
             where v ~ '^[0-9]$') as sel
      from jsonb_array_elements(p_ans) with ordinality y(x, i) where jsonb_typeof(x) = 'object' and jsonb_typeof(x->'id') = 'string'
     order by x->>'id', i)
  select count(*) into v_score
    from unnest(c.question_ids) q(id) join qt_kb k on k.id = q.id join a on a.id = q.id
   where a.sel = (select coalesce(array_agg(distinct v::int order by v::int), '{}'::int[]) from jsonb_array_elements_text(k.correct) v);
  if v_side = 'challenger' then
    update qt_cm_qcm_challenges set challenger_score = v_score, challenger_ans = p_ans, challenger_secs = least(greatest(coalesce(p_secs, 0), 0), 36000),
           challenger_at = now() where id = p_id returning * into c;
  else
    update qt_cm_qcm_challenges set opponent_score = v_score, opponent_ans = p_ans, opponent_secs = least(greatest(coalesce(p_secs, 0), 0), 36000),
           opponent_at = now(), status = case when status = 'pending' then 'accepted' else status end where id = p_id returning * into c;
  end if;
  if c.challenger_score is not null and c.opponent_score is not null then
    update qt_cm_qcm_challenges set status = 'completed' where id = p_id returning * into c;
  end if;
  return jsonb_build_object('ok', true, 'score', v_score, 'n', c.n, 'ch', qt_cm_chj(c, me));
end $$;

-- ---------- حذف بيانات المجتمع (من الملف نفسه، بتأكيد مزدوج في التطبيق؛ أو مع حذف الحساب كله) ----------
-- يمحو الملف والمنشورات والتعليقات والتفاعلات والحفظ والمشاركات والمتابعات وطلبات الصداقة والأصدقاء والحظر الذي وضعه
-- والتحديات وعضوية المجموعات (وما يملكه منها ينتقل إلى أقدم مشرف ثم أقدم عضو، وإلا يُحذف)؛ والهدايا التي أرسلها تبقى في
-- عدّاد المنشور دون اسمه، وبلاغاته تبقى دون اسمه. ومن أُوقف حسابه في المجتمع يبقى إيقافه وحده مرتبطاً بمعرّفه.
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
  delete from qt_cm_posts where uid = me;
  delete from qt_cm_comments where uid = me;
  delete from qt_cm_reactions where uid = me;
  update qt_cm_token_gifts set sender = null where sender = me;
  delete from qt_cm_saves where uid = me;
  delete from qt_cm_shares where uid = me;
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
create or replace function public.qt_cm_forget() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  return jsonb_build_object('ok', true, 'kept_ban', qt_cm_wipe(me, true));
end $$;

-- حذف الحساب كله (آخر اسم مستعار) يمحو بيانات المجتمع أيضاً؛ وما عدا ذلك كما في v8.16
create or replace function public.qt_forget(p_alias text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); perm boolean;
begin
  if not qt_owns(p_alias) then return jsonb_build_object('status','denied'); end if;
  delete from qt_profiles where alias = p_alias;
  if exists (select 1 from qt_profiles where owner = me) then
    return jsonb_build_object('status','ok', 'account','kept');
  end if;
  perform qt_cm_wipe(me, false);
  delete from qt_ai_log where uid = me;
  delete from qt_ai_rate where uid = me;
  delete from qt_ai_cache where kind = 'plan' and key like 'plan:%:' || me::text || ':%';
  delete from qt_ai_cache where kind in ('drill', 'weak') and payload->>'uid' = me::text;
  delete from qt_tok_ledger where uid = me;
  delete from qt_tok_path where uid = me;
  delete from qt_tok_tx where uid = me;
  delete from qt_ref_code where uid = me;
  delete from qt_ref_try where uid = me;
  update qt_ref set inviter = null, seen = true where inviter = me;
  update qt_ref set inviter = null where referee = me;
  select not coalesce(u.is_anonymous, true) into perm from auth.users u where u.id = me;
  if coalesce(perm, false) then
    delete from qt_ai_usage where uid = me;
    delete from qt_ad_rewards where uid = me;
    delete from qt_tok_wallet where uid = me;
    delete from qt_ref where referee = me;
    delete from auth.users where id = me;
    return jsonb_build_object('status','ok', 'account','deleted');
  end if;
  return jsonb_build_object('status','ok');
end $$;

-- ---------- الإشراف: الطبقة 2 (دور الخادم وحده: دالة qt-ai) ----------
-- العنصر الذي ينتظر فحصه لصاحبه، وما تأخر فحصه (عميل تعطّل) من غيره: يُعلَّم وقت أخذه فلا يفحصه عاملان معاً
create or replace function public.qt_cm_mod_next(p_uid uuid, p_kind text, p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_mine jsonb; v_more jsonb; v_st text;
begin
  if p_kind = 'post' then
    update qt_cm_posts set mod_try = now() where id = p_id and uid = p_uid and status = 'checking' and (mod_try is null or mod_try < now() - interval '20 seconds')
    returning jsonb_build_object('k', 'post', 'id', id, 'text', title || E'\n' || body) into v_mine;
    select status into v_st from qt_cm_posts where id = p_id and uid = p_uid;
  elsif p_kind = 'comment' then
    update qt_cm_comments set mod_try = now() where id = p_id and uid = p_uid and status = 'checking' and (mod_try is null or mod_try < now() - interval '20 seconds')
    returning jsonb_build_object('k', 'comment', 'id', id, 'text', body) into v_mine;
    select status into v_st from qt_cm_comments where id = p_id and uid = p_uid;
  elsif p_kind = 'group' then
    update qt_cm_groups set mod_try = now() where id = p_id and owner_id = p_uid and status = 'checking' and (mod_try is null or mod_try < now() - interval '20 seconds')
    returning jsonb_build_object('k', 'group', 'id', id, 'text', name || E'\n' || description) into v_mine;
    select status into v_st from qt_cm_groups where id = p_id and owner_id = p_uid;
  end if;
  with xp as (select id from qt_cm_posts where status = 'checking' and created_at < now() - interval '90 seconds'
                and (mod_try is null or mod_try < now() - interval '90 seconds') and id is distinct from case when p_kind = 'post' then p_id end
              order by id limit 1 for update skip locked),
       up as (update qt_cm_posts p set mod_try = now() from xp where p.id = xp.id
              returning jsonb_build_object('k', 'post', 'id', p.id, 'text', p.title || E'\n' || p.body) as j),
       xc as (select id from qt_cm_comments where status = 'checking' and created_at < now() - interval '90 seconds'
                and (mod_try is null or mod_try < now() - interval '90 seconds') and id is distinct from case when p_kind = 'comment' then p_id end
              order by id limit 1 for update skip locked),
       uc as (update qt_cm_comments c set mod_try = now() from xc where c.id = xc.id
              returning jsonb_build_object('k', 'comment', 'id', c.id, 'text', c.body) as j),
       xg as (select id from qt_cm_groups where status = 'checking' and created_at < now() - interval '90 seconds'
                and (mod_try is null or mod_try < now() - interval '90 seconds') and id is distinct from case when p_kind = 'group' then p_id end
              order by id limit 1 for update skip locked),
       ug as (update qt_cm_groups g set mod_try = now() from xg where g.id = xg.id
              returning jsonb_build_object('k', 'group', 'id', g.id, 'text', g.name || E'\n' || g.description) as j)
  select coalesce(jsonb_agg(j), '[]'::jsonb) into v_more from (select j from up union all select j from uc union all select j from ug) z;
  return jsonb_build_object('mine', v_mine, 'status', v_st, 'more', v_more);
end $$;

-- تطبيق الحكم: SAFE ← نشر؛ UNSAFE ← مراجعة ومخالفة (والثالثة إيقاف تلقائي)؛ ERROR ← محاولة أخرى، وبعد ثلاث ← مراجعة دون مخالفة
create or replace function public.qt_cm_mod_apply(p_kind text, p_id bigint, p_verdict text, p_reason text default null, p_note text default null,
  p_model text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_tries int; v_strikes int; v_banned boolean; v_st text; v_reason text := coalesce(nullif(p_reason, ''), 'OTHER');
  v_note text := left(coalesce(p_note, ''), 200);
begin
  if p_kind not in ('post', 'comment', 'group') or p_verdict not in ('SAFE', 'UNSAFE', 'ERROR') then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if p_verdict = 'SAFE' then
    if p_kind = 'post' then
      update qt_cm_posts set status = 'published', published_at = now(), mod_by = 'ai', mod_reason = null, mod_note = null, mod_at = now()
       where id = p_id and status = 'checking' returning uid into v_uid;
    elsif p_kind = 'comment' then
      update qt_cm_comments set status = 'published', mod_by = 'ai', mod_reason = null, mod_note = null, mod_at = now()
       where id = p_id and status = 'checking' returning uid into v_uid;
    else
      update qt_cm_groups set status = 'active', mod_by = 'ai', mod_reason = null, mod_note = null, mod_at = now()
       where id = p_id and status = 'checking' returning owner_id into v_uid;
    end if;
  elsif p_verdict = 'UNSAFE' then
    if p_kind = 'post' then
      update qt_cm_posts set status = 'pending_review', mod_by = 'ai', mod_reason = 'AI:' || v_reason, mod_note = v_note, mod_at = now()
       where id = p_id and status = 'checking' returning uid into v_uid;
    elsif p_kind = 'comment' then
      update qt_cm_comments set status = 'pending_review', mod_by = 'ai', mod_reason = 'AI:' || v_reason, mod_note = v_note, mod_at = now()
       where id = p_id and status = 'checking' returning uid into v_uid;
    else
      update qt_cm_groups set status = 'pending_review', mod_by = 'ai', mod_reason = 'AI:' || v_reason, mod_note = v_note, mod_at = now()
       where id = p_id and status = 'checking' returning owner_id into v_uid;
    end if;
    if v_uid is not null then
      update qt_cm_users set strikes_count = strikes_count + 1 where uid = v_uid returning strikes_count, is_banned into v_strikes, v_banned;
      insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason, detail)
      values ('ai', 'ai_flag', p_kind, p_id, v_uid, v_reason, jsonb_build_object('note', v_note, 'model', p_model, 'strikes', v_strikes));
      if v_strikes >= qt_cm_lim('strikes_ban') and not v_banned then
        update qt_cm_users set is_banned = true, ban_by = 'auto', ban_why = 'strikes', banned_at = now() where uid = v_uid;
        insert into qt_cm_moderation_logs (actor, action, target_uid, reason, detail)
        values ('system', 'auto_ban', v_uid, 'strikes', jsonb_build_object('strikes', v_strikes));
      end if;
    end if;
  else
    if p_kind = 'post' then update qt_cm_posts set mod_tries = mod_tries + 1 where id = p_id and status = 'checking' returning mod_tries, uid into v_tries, v_uid;
    elsif p_kind = 'comment' then update qt_cm_comments set mod_tries = mod_tries + 1 where id = p_id and status = 'checking' returning mod_tries, uid into v_tries, v_uid;
    else update qt_cm_groups set mod_tries = mod_tries + 1 where id = p_id and status = 'checking' returning mod_tries, owner_id into v_tries, v_uid;
    end if;
    if v_tries >= 3 then
      if p_kind = 'post' then update qt_cm_posts set status = 'pending_review', mod_by = 'ai', mod_reason = 'AI_UNAVAILABLE', mod_at = now() where id = p_id;
      elsif p_kind = 'comment' then update qt_cm_comments set status = 'pending_review', mod_by = 'ai', mod_reason = 'AI_UNAVAILABLE', mod_at = now() where id = p_id;
      else update qt_cm_groups set status = 'pending_review', mod_by = 'ai', mod_reason = 'AI_UNAVAILABLE', mod_at = now() where id = p_id;
      end if;
    end if;
  end if;
  if p_kind = 'post' then select status, mod_reason, uid into v_st, v_reason, v_uid from qt_cm_posts where id = p_id;
  elsif p_kind = 'comment' then select status, mod_reason, uid into v_st, v_reason, v_uid from qt_cm_comments where id = p_id;
  else select status, mod_reason, owner_id into v_st, v_reason, v_uid from qt_cm_groups where id = p_id;
  end if;
  select u.strikes_count, u.is_banned into v_strikes, v_banned from qt_cm_users u where u.uid = v_uid;
  return jsonb_build_object('ok', true, 'status', v_st, 'reason', v_reason, 'strikes', coalesce(v_strikes, 0), 'banned', coalesce(v_banned, false));
end $$;

-- ---------- لوحة المؤلف (دور الخادم وحده: دالة qt-pulse بسر المؤلف) ----------
create or replace function public.qt_cm_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'users', (select count(*) from qt_cm_users), 'banned', (select count(*) from qt_cm_users where is_banned),
    'posts', (select count(*) from qt_cm_posts where status = 'published'),
    'pending', (select count(*) from qt_cm_posts where status in ('checking', 'pending_review')) + (select count(*) from qt_cm_comments where status in ('checking', 'pending_review')),
    'hidden', (select count(*) from qt_cm_posts where status = 'hidden') + (select count(*) from qt_cm_comments where status = 'hidden'),
    'comments', (select count(*) from qt_cm_comments where status = 'published'),
    'groups', (select count(*) from qt_cm_groups where status = 'active'),
    'reports', (select count(*) from qt_cm_reports where status = 'open'),
    'gifts_today', (select count(*) from qt_cm_token_gifts where at >= (qt_tok_day())::timestamp at time zone 'Africa/Casablanca'),
    'posts_today', (select count(*) from qt_cm_posts where created_at >= (qt_tok_day())::timestamp at time zone 'Africa/Casablanca'),
    'words', (select count(*) from qt_cm_words));
$$;

create or replace function public.qt_cm_admin_queue() returns jsonb
language sql stable security definer set search_path = public as $$
  with items as (
    select 'post'::text as k, p.id, p.uid, p.status, p.mod_reason, p.mod_note, p.created_at as at,
           case when p.post_type = 'quote' then '❝ ' else '' end || coalesce(nullif(p.title, '') || E'\n', '') || p.body as text, null::bigint as post_id,
           p.category as cat, p.group_id as gid
      from qt_cm_posts p where p.status in ('pending_review', 'hidden') or (p.status = 'checking' and p.created_at < now() - interval '10 minutes')
    union all
    select 'comment', c.id, c.uid, c.status, c.mod_reason, c.mod_note, c.created_at, c.body, c.post_id, null, null
      from qt_cm_comments c where c.status in ('pending_review', 'hidden') or (c.status = 'checking' and c.created_at < now() - interval '10 minutes')
    union all
    select 'group', g.id, g.owner_id, g.status, g.mod_reason, g.mod_note, g.created_at, g.name || E'\n' || g.description, null, g.visibility, null
      from qt_cm_groups g where g.status in ('pending_review', 'hidden') or (g.status = 'checking' and g.created_at < now() - interval '10 minutes'))
  select jsonb_build_object('ok', true,
    'items', coalesce((select jsonb_agg(jsonb_build_object('k', i.k, 'id', i.id, 'uid', i.uid, 'name', u.name, 'strikes', u.strikes_count,
               'banned', u.is_banned, 'status', i.status, 'reason', i.mod_reason, 'note', i.mod_note, 'at', i.at, 'text', left(i.text, 2500),
               'post_id', i.post_id, 'cat', i.cat, 'gid', i.gid,
               'reports', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'note', r.note, 'at', r.created_at) order by r.id)
                                      from qt_cm_reports r where r.target_kind = i.k and r.target_id = i.id and r.status = 'open'), '[]'::jsonb))
               order by i.at desc)
        from (select * from items order by at desc limit 300) i left join qt_cm_users u on u.uid = i.uid), '[]'::jsonb),
    'reported', coalesce((select jsonb_agg(jsonb_build_object('k', x.target_kind, 'id', x.target_id, 'uid', x.target_uid, 'name', u.name, 'n', x.n,
               'reasons', x.reasons, 'notes', x.notes) order by x.n desc)
        from (select r.target_kind, r.target_id, r.target_uid, count(*) as n, jsonb_agg(distinct r.reason) as reasons,
                     coalesce(jsonb_agg(r.note) filter (where r.note is not null), '[]'::jsonb) as notes
                from qt_cm_reports r where r.status = 'open'
                 and not (r.target_kind in ('post', 'comment', 'group') and exists (select 1 from items i where i.k = r.target_kind and i.id = r.target_id))
               group by r.target_kind, r.target_id, r.target_uid limit 200) x left join qt_cm_users u on u.uid = x.target_uid), '[]'::jsonb),
    'banned', coalesce((select jsonb_agg(jsonb_build_object('uid', u.uid, 'name', u.name, 'strikes', u.strikes_count, 'why', u.ban_why, 'by', u.ban_by,
               'at', u.banned_at) order by u.banned_at desc nulls last) from qt_cm_users u where u.is_banned), '[]'::jsonb),
    'stats', qt_cm_stats());
$$;


-- أفعال المؤلف: approve (اعتماد ونشر، ويُردّ إنذار الذكاء الاصطناعي إن كان هو السبب) | delete (حذف نهائي) | ban | unban |
-- dismiss (تجاهل البلاغ: ويعود ما أخفته البلاغات) | word_add | word_del
create or replace function public.qt_cm_admin_act(p_act text, p_kind text default null, p_id bigint default null, p_uid uuid default null,
  p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_reason text; v_st text; v_w text;
begin
  if p_act in ('approve', 'delete', 'dismiss') and p_kind in ('post', 'comment', 'group') then
    if p_kind = 'post' then select uid, mod_reason, status into v_uid, v_reason, v_st from qt_cm_posts where id = p_id;
    elsif p_kind = 'comment' then select uid, mod_reason, status into v_uid, v_reason, v_st from qt_cm_comments where id = p_id;
    else select owner_id, mod_reason, status into v_uid, v_reason, v_st from qt_cm_groups where id = p_id;
    end if;
    if v_st is null then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  end if;
  if p_act = 'approve' then
    if p_kind = 'post' then update qt_cm_posts set status = 'published', published_at = coalesce(published_at, now()), mod_by = 'admin', mod_at = now() where id = p_id;
    elsif p_kind = 'comment' then update qt_cm_comments set status = 'published', mod_by = 'admin', mod_at = now() where id = p_id;
    elsif p_kind = 'group' then update qt_cm_groups set status = 'active', mod_by = 'admin', mod_at = now() where id = p_id;
    else return jsonb_build_object('ok', false, 'why', 'bad');
    end if;
    update qt_cm_reports set status = 'dismissed', decided_at = now() where target_kind = p_kind and target_id = p_id and status = 'open';
    -- إنذار أخطأ فيه الذكاء الاصطناعي يُردّ، والإيقاف التلقائي الذي سببه يُرفع (لا الإيقاف الذي قرره المؤلف)
    if v_reason like 'AI:%' and v_uid is not null then
      update qt_cm_users set strikes_count = greatest(0, strikes_count - 1) where uid = v_uid;
      update qt_cm_users set is_banned = false, ban_by = null, ban_why = null, banned_at = null
       where uid = v_uid and is_banned and ban_by = 'auto' and strikes_count < qt_cm_lim('strikes_ban');
    end if;
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason) values ('admin', 'approve', p_kind, p_id, v_uid, v_reason);
  elsif p_act = 'delete' then
    if p_kind = 'post' then
      delete from qt_cm_reports where target_kind = 'comment' and target_id in (select id from qt_cm_comments where post_id = p_id);
      delete from qt_cm_posts where id = p_id;
    elsif p_kind = 'comment' then delete from qt_cm_comments where id = p_id;
    elsif p_kind = 'group' then
      delete from qt_cm_reports where target_kind = 'post' and target_id in (select id from qt_cm_posts where group_id = p_id);
      delete from qt_cm_groups where id = p_id;
    else return jsonb_build_object('ok', false, 'why', 'bad');
    end if;
    update qt_cm_reports set status = 'actioned', decided_at = now() where target_kind = p_kind and target_id = p_id and status = 'open';
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason, detail)
    values ('admin', 'delete', p_kind, p_id, v_uid, v_reason, jsonb_build_object('note', left(coalesce(p_note, ''), 200)));
  elsif p_act = 'dismiss' then
    if p_kind = 'user' then
      update qt_cm_reports set status = 'dismissed', decided_at = now() where target_kind = 'user' and target_uid = p_uid and status = 'open';
    else
      update qt_cm_reports set status = 'dismissed', decided_at = now() where target_kind = p_kind and target_id = p_id and status = 'open';
      if v_reason = 'reports' and v_st = 'hidden' then
        if p_kind = 'post' then update qt_cm_posts set status = 'published', reports_count = 0, mod_by = 'admin', mod_reason = null, mod_at = now() where id = p_id;
        elsif p_kind = 'comment' then update qt_cm_comments set status = 'published', reports_count = 0, mod_by = 'admin', mod_reason = null, mod_at = now() where id = p_id;
        else update qt_cm_groups set status = 'active', reports_count = 0, mod_by = 'admin', mod_reason = null, mod_at = now() where id = p_id;
        end if;
      end if;
    end if;
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid) values ('admin', 'dismiss', p_kind, p_id, coalesce(v_uid, p_uid));
  elsif p_act = 'ban' then
    update qt_cm_users set is_banned = true, ban_by = 'admin', ban_why = left(coalesce(nullif(p_note, ''), 'admin'), 200), banned_at = now() where uid = p_uid;
    if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
    update qt_cm_reports set status = 'actioned', decided_at = now() where target_uid = p_uid and status = 'open';
    insert into qt_cm_moderation_logs (actor, action, target_uid, reason) values ('admin', 'ban', p_uid, left(coalesce(p_note, ''), 200));
  elsif p_act = 'unban' then
    update qt_cm_users set is_banned = false, strikes_count = 0, ban_by = null, ban_why = null, banned_at = null where uid = p_uid;
    if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
    insert into qt_cm_moderation_logs (actor, action, target_uid) values ('admin', 'unban', p_uid);
  elsif p_act = 'word_add' then
    v_w := qt_cm_wnorm(p_note);
    if char_length(v_w) < 2 or coalesce(p_kind, '') not in ('insult', 'sexual', 'hate', 'ad', 'consult', 'referral', 'spam') then
      return jsonb_build_object('ok', false, 'why', 'bad');
    end if;
    insert into qt_cm_words (word, cls) values (v_w, p_kind) on conflict (word) do update set cls = excluded.cls;
    return jsonb_build_object('ok', true, 'word', v_w);
  elsif p_act = 'word_del' then
    delete from qt_cm_words where word = qt_cm_wnorm(p_note);
    return jsonb_build_object('ok', true, 'deleted', found);
  else
    return jsonb_build_object('ok', false, 'why', 'bad');
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.qt_cm_admin_words() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', true, 'items', coalesce((select jsonb_agg(jsonb_build_object('word', w.word, 'cls', w.cls) order by w.cls, w.word) from qt_cm_words w), '[]'::jsonb));
$$;

-- سجل الإشراف وبيانات المعدِّل تُحذف بعد سنة (ويستدعيها التطبيق ضمناً حين يفتح المؤلف لوحته)
create or replace function public.qt_cm_gc() returns jsonb
language sql security definer set search_path = public as $$
  delete from qt_cm_moderation_logs where at < now() - interval '365 days';
  delete from qt_cm_reports where status <> 'open' and decided_at < now() - interval '365 days';
  delete from qt_cm_friend_requests where status <> 'pending' and decided_at < now() - interval '90 days';
  delete from qt_cm_qcm_challenges where created_at < now() - interval '120 days';
  delete from qt_cm_ban_keys where until < now();
  delete from qt_cm_rate where win < to_char((now() at time zone 'Africa/Casablanca') - interval '2 days', 'YYYYMMDD');
  select jsonb_build_object('ok', true);
$$;

-- ---------- الصلاحيات ----------
revoke execute on function public.qt_cm_eula_v(), public.qt_cm_lim(text), public.qt_cm_norm(text), public.qt_cm_toks(text), public.qt_cm_vars(text[]),
  public.qt_cm_google(uuid), public.qt_cm_can(boolean), public.qt_cm_hit(text,int,boolean), public.qt_cm_blocked(uuid,uuid),
  public.qt_cm_gvis(bigint,uuid), public.qt_cm_pvis(public.qt_cm_posts,uuid), public.qt_cm_l1(text), public.qt_cm_name_err(text,uuid),
  public.qt_cm_rel(uuid,uuid), public.qt_cm_profj(public.qt_cm_users,boolean), public.qt_cm_pj(public.qt_cm_posts,uuid,boolean),
  public.qt_cm_gj(public.qt_cm_groups,uuid), public.qt_cm_chj(public.qt_cm_qcm_challenges,uuid),
  public.qt_cm_t_post_b(), public.qt_cm_t_post(), public.qt_cm_t_comment(), public.qt_cm_t_react(), public.qt_cm_t_count(),
  public.qt_cm_t_follow(), public.qt_cm_t_friend(), public.qt_cm_t_member(),
  public.qt_cm_me(text,bigint), public.qt_cm_profile_set(text,text,bigint), public.qt_cm_eula(text),
  public.qt_cm_feed(text,text,text,text,bigint,uuid,int,int), public.qt_cm_post(bigint), public.qt_cm_user(uuid), public.qt_cm_mine(text,int),
  public.qt_cm_post_create(text,text,text,bigint,text,bigint), public.qt_cm_post_delete(bigint),
  public.qt_cm_comment_create(bigint,text), public.qt_cm_comment_delete(bigint), public.qt_cm_react(bigint,text), public.qt_cm_gift(bigint,text),
  public.qt_cm_save(bigint), public.qt_cm_share(bigint), public.qt_cm_follow(uuid,boolean), public.qt_cm_friend(uuid,text),
  public.qt_cm_requests(), public.qt_cm_block(uuid,boolean), public.qt_cm_blocks(), public.qt_cm_report(text,bigint,uuid,text,text),
  public.qt_cm_group_create(text,text,text), public.qt_cm_groups(text,text,int), public.qt_cm_group(bigint), public.qt_cm_group_join(bigint),
  public.qt_cm_group_leave(bigint), public.qt_cm_group_reqs(bigint), public.qt_cm_group_decide(bigint,uuid,boolean),
  public.qt_cm_group_member(bigint,uuid,text), public.qt_cm_group_delete(bigint),
  public.qt_cm_ch_create(uuid,text,int,text[]), public.qt_cm_ch_list(), public.qt_cm_ch_respond(bigint,boolean), public.qt_cm_ch_get(bigint),
  public.qt_cm_ch_submit(bigint,jsonb,int), public.qt_cm_forget(), public.qt_cm_wipe(uuid,boolean), public.qt_cm_follow_list(text),
  public.qt_cm_wnorm(text), public.qt_cm_idkeys(uuid), public.qt_cm_t_user_b(), public.qt_cm_t_user_a(), public.qt_cm_t_bankey(),
  public.qt_cm_mod_next(uuid,text,bigint), public.qt_cm_mod_apply(text,bigint,text,text,text,text),
  public.qt_cm_admin_queue(), public.qt_cm_stats(), public.qt_cm_admin_act(text,text,bigint,uuid,text), public.qt_cm_admin_words(), public.qt_cm_gc()
  from public, anon, authenticated;
-- التطبيق: القراءة للاسم المستعار وGoogle معاً (جلسة مسجّلة)، والكتابة تتحقق داخلها من Google والإيقاف والموافقة
grant execute on function public.qt_cm_me(text,bigint), public.qt_cm_profile_set(text,text,bigint), public.qt_cm_eula(text),
  public.qt_cm_feed(text,text,text,text,bigint,uuid,int,int), public.qt_cm_post(bigint), public.qt_cm_user(uuid), public.qt_cm_mine(text,int),
  public.qt_cm_post_create(text,text,text,bigint,text,bigint), public.qt_cm_post_delete(bigint),
  public.qt_cm_comment_create(bigint,text), public.qt_cm_comment_delete(bigint), public.qt_cm_react(bigint,text), public.qt_cm_gift(bigint,text),
  public.qt_cm_save(bigint), public.qt_cm_share(bigint), public.qt_cm_follow(uuid,boolean), public.qt_cm_friend(uuid,text),
  public.qt_cm_requests(), public.qt_cm_block(uuid,boolean), public.qt_cm_blocks(), public.qt_cm_report(text,bigint,uuid,text,text),
  public.qt_cm_group_create(text,text,text), public.qt_cm_groups(text,text,int), public.qt_cm_group(bigint), public.qt_cm_group_join(bigint),
  public.qt_cm_group_leave(bigint), public.qt_cm_group_reqs(bigint), public.qt_cm_group_decide(bigint,uuid,boolean),
  public.qt_cm_group_member(bigint,uuid,text), public.qt_cm_group_delete(bigint),
  public.qt_cm_ch_create(uuid,text,int,text[]), public.qt_cm_ch_list(), public.qt_cm_ch_respond(bigint,boolean), public.qt_cm_ch_get(bigint),
  public.qt_cm_ch_submit(bigint,jsonb,int), public.qt_cm_forget(), public.qt_cm_follow_list(text) to authenticated;
-- الخادم: الإشراف ولوحة المؤلف (ومعها كل ما سبق)
grant execute on function public.qt_cm_eula_v(), public.qt_cm_lim(text), public.qt_cm_norm(text), public.qt_cm_toks(text), public.qt_cm_vars(text[]),
  public.qt_cm_wnorm(text), public.qt_cm_google(uuid), public.qt_cm_l1(text), public.qt_cm_name_err(text,uuid), public.qt_cm_mod_next(uuid,text,bigint),
  public.qt_cm_mod_apply(text,bigint,text,text,text,text), public.qt_cm_admin_queue(), public.qt_cm_stats(),
  public.qt_cm_admin_act(text,text,bigint,uuid,text), public.qt_cm_admin_words(), public.qt_cm_gc() to service_role;
revoke execute on function public.qt_forget(text) from public, anon;
grant execute on function public.qt_forget(text) to authenticated;
