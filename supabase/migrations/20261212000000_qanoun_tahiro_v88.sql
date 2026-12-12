-- =========================================================================
-- قانون تاهيرو v8.8 — محفظة «التوكن» لكل مستخدم، ومسار المكافآت بخمس محطات
--   1) qt_tok_wallet: رصيد كل مستخدم (حسابه في Supabase، مجهولاً أو بـ Google). يُفتح أول مرة بهدية ترحيب 1000 توكن،
--      ويضاعفها المستخدم مرة واحدة بإعلان مكافأة (dbl_at).
--   2) qt_tok_path: مسار اليوم (بتوقيت المغرب): خمس محطات بالترتيب 100 ثم 250 ثم 450 ثم 700 ثم 1000 توكن،
--      لا تُفتح محطة قبل التي قبلها، وبين محطتين 20 ثانية على الأقل (مدة إعلان)، فأقصى ما يُكسب في اليوم 2500.
--   3) qt_tok_ledger: سجل الحركات (هدية، إعلان، طلب ذكاء اصطناعي)، يراه المستخدم في محفظته ويُحذف بعد 180 يوماً.
--   4) qt_tok_tx: رقم كل مكافأة (من التطبيق أو من خادم AdMob بالتحقق الموقَّع) فلا تُحتسب مرتين.
--   5) الخصم من جهة الخادم وحده: qt_tok_hold يحجز تقدير الطلب قبل إرساله (فلا يتجاوز الرصيدَ طلبان متزامنان)،
--      وqt_tok_settle يخصم الكلفة الفعلية بعد الجواب ويردّ الباقي (والجواب من الذاكرة أو الفاشل لا يكلّف شيئاً).
-- التطبيق يقرأ محفظته ويطالب بمكافآته بدوال مقيَّدة بحسابه (qt_tok_me وqt_tok_seen وqt_tok_claim)، ولا يكتب رصيداً.
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261124000000_qanoun_tahiro_v82.sql
-- =========================================================================

create table if not exists public.qt_tok_wallet (
  uid        uuid primary key,
  bal        int  not null default 0 check (bal >= 0),
  gift_at    timestamptz,                         -- هدية الترحيب
  dbl_at     timestamptz,                         -- مضاعفتها بإعلان (مرة واحدة)
  seen       boolean not null default false,      -- رأى المستخدم إشعار الهدية (على أي جهاز)
  earned     bigint not null default 0,
  spent      bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.qt_tok_path (
  uid     uuid not null,
  day     date not null,
  n       int  not null default 0 check (n between 0 and 5),
  last_at timestamptz,
  primary key (uid, day)
);
create table if not exists public.qt_tok_ledger (
  id    bigserial primary key,
  uid   uuid not null,
  at    timestamptz not null default now(),
  delta int  not null,
  bal   int  not null,
  why   text not null,                            -- gift | gift2 | ad1..ad5 | ai:<نوع الطلب> | admin
  via   text,                                     -- server | client | ssv | admin
  ref   text
);
create index if not exists qt_tok_ledger_uid_at on public.qt_tok_ledger (uid, at desc);
create index if not exists qt_tok_ledger_at on public.qt_tok_ledger (at);
create table if not exists public.qt_tok_tx (
  tx  text primary key,
  uid uuid not null,
  at  timestamptz not null default now()
);
alter table public.qt_tok_wallet enable row level security;
alter table public.qt_tok_path   enable row level security;
alter table public.qt_tok_ledger enable row level security;
alter table public.qt_tok_tx     enable row level security;
revoke all on public.qt_tok_wallet, public.qt_tok_path, public.qt_tok_ledger, public.qt_tok_tx from anon, authenticated;

-- يوم المسار بتوقيت المغرب (تتجدد المحطات عند منتصف الليل في المغرب)
create or replace function public.qt_tok_day() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'Africa/Casablanca')::date;
$$;
create or replace function public.qt_tok_reward(p_n int) returns int
language sql immutable as $$
  select (array[100, 250, 450, 700, 1000])[p_n];
$$;

-- فتح المحفظة أول مرة بهدية الترحيب (1000 توكن)، أو إعادتها كما هي
create or replace function public.qt_tok_open(p_uid uuid) returns public.qt_tok_wallet
language plpgsql security definer set search_path = public as $$
declare w qt_tok_wallet;
begin
  insert into qt_tok_wallet (uid, bal, gift_at, earned) values (p_uid, 1000, now(), 1000)
  on conflict (uid) do nothing
  returning * into w;
  if found then
    insert into qt_tok_ledger (uid, delta, bal, why, via) values (p_uid, 1000, 1000, 'gift', 'server');
    return w;
  end if;
  select * into w from qt_tok_wallet where uid = p_uid;
  return w;
end $$;

-- حال المحفظة كما يعرضها التطبيق: الرصيد، وإشعار الهدية، والمضاعفة، ومسار اليوم، وآخر الحركات
create or replace function public.qt_tok_view(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w qt_tok_wallet; p qt_tok_path; v_day date := qt_tok_day(); v_wait int := 0; v_hist jsonb;
begin
  select * into w from qt_tok_wallet where uid = p_uid;
  if not found then return jsonb_build_object('ok', false, 'why', 'none'); end if;
  select * into p from qt_tok_path where uid = p_uid and day = v_day;
  if found and p.last_at is not null then
    v_wait := greatest(0, 20 - floor(extract(epoch from (now() - p.last_at)))::int);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'd', l.delta, 'why', l.why) order by l.at desc), '[]'::jsonb) into v_hist
    from (select at, delta, why from qt_tok_ledger where uid = p_uid order by at desc, id desc limit 8) l;
  return jsonb_build_object(
    'ok', true, 'bal', w.bal,
    'gift', w.gift_at is not null and not w.seen,
    'dbl', w.gift_at is not null and w.dbl_at is null,
    'path', jsonb_build_object('day', v_day, 'n', coalesce(p.n, 0), 'rewards', jsonb_build_array(100, 250, 450, 700, 1000),
                               'next', case when coalesce(p.n, 0) < 5 then coalesce(p.n, 0) + 1 end, 'wait', v_wait,
                               'reset', ceil(extract(epoch from ((v_day + 1)::timestamp at time zone 'Africa/Casablanca' - now())))::int),
    'earned', w.earned, 'spent', w.spent, 'hist', v_hist);
end $$;

-- المكافآت (من التطبيق بعد مشاهدة الإعلان، أو من خادم AdMob بالتحقق الموقَّع):
--   path: محطة اليوم n، بالترتيب وحده (n = المنجز + 1)، و20 ثانية على الأقل بعد سابقتها للمطالبة من التطبيق؛
--         وما مُنح قبلُ (من الطريق الآخر) يعود «dup» دون منح ثانٍ
--   double: مضاعفة هدية الترحيب مرة واحدة
-- p_day: يوم المحطة (للتحقق الموقَّع الذي قد يصل بعد منتصف الليل)، اليوم أو أمس وحدهما؛ والافتراضي اليوم
create or replace function public.qt_tok_award(p_uid uuid, p_what text, p_n int, p_tx text, p_via text, p_day date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare w qt_tok_wallet; p qt_tok_path; v_day date := coalesce(p_day, qt_tok_day()); r int := 0; v_bal int;
begin
  if p_uid is null or p_what is null or p_what not in ('path', 'double') or p_via not in ('client', 'ssv')
     or (p_tx is not null and length(p_tx) not between 1 and 200) then
    return jsonb_build_object('ok', false, 'why', 'bad');
  end if;
  if v_day not in (qt_tok_day(), qt_tok_day() - 1) then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || p_uid::text));
  w := qt_tok_open(p_uid);
  if p_tx is not null and exists (select 1 from qt_tok_tx where tx = p_tx) then
    return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'dup', true, 'got', 0);
  end if;
  if p_what = 'double' then
    if w.dbl_at is not null then return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'dup', true, 'got', 0); end if;
    if p_via = 'client' and w.gift_at > now() - interval '8 seconds' then
      return qt_tok_view(p_uid) || jsonb_build_object('ok', false, 'why', 'soon');
    end if;
    r := 1000;
    update qt_tok_wallet set bal = bal + r, dbl_at = now(), earned = earned + r, updated_at = now() where uid = p_uid returning bal into v_bal;
    insert into qt_tok_ledger (uid, delta, bal, why, via, ref) values (p_uid, r, v_bal, 'gift2', p_via, left(p_tx, 120));
  else
    if p_n is null or p_n < 1 or p_n > 5 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    insert into qt_tok_path (uid, day) values (p_uid, v_day) on conflict (uid, day) do nothing;
    select * into p from qt_tok_path where uid = p_uid and day = v_day for update;
    if p_n <= p.n then return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'dup', true, 'got', 0); end if;
    if p_n <> p.n + 1 then return qt_tok_view(p_uid) || jsonb_build_object('ok', false, 'why', 'order'); end if;
    if p_via = 'client' and p.last_at is not null and p.last_at > now() - interval '20 seconds' then
      return qt_tok_view(p_uid) || jsonb_build_object('ok', false, 'why', 'soon');
    end if;
    r := qt_tok_reward(p_n);
    update qt_tok_path set n = p_n, last_at = now() where uid = p_uid and day = v_day;
    update qt_tok_wallet set bal = bal + r, earned = earned + r, updated_at = now() where uid = p_uid returning bal into v_bal;
    insert into qt_tok_ledger (uid, delta, bal, why, via, ref) values (p_uid, r, v_bal, 'ad' || p_n, p_via, left(p_tx, 120));
  end if;
  if p_tx is not null then insert into qt_tok_tx (tx, uid) values (p_tx, p_uid) on conflict (tx) do nothing; end if;
  return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'got', r);
end $$;

-- ---------- ما يستدعيه التطبيق (بحسابه وحده) ----------
create or replace function public.qt_tok_me() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  perform qt_tok_open(me);
  return qt_tok_view(me);
end $$;
create or replace function public.qt_tok_seen() returns void
language sql security definer set search_path = public as $$
  update qt_tok_wallet set seen = true where uid = auth.uid();
$$;
create or replace function public.qt_tok_claim(p_what text, p_n int, p_tx text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  return qt_tok_award(me, p_what, p_n, case when p_tx is null then null else 'c:' || left(p_tx, 100) end, 'client', null);
end $$;

-- ---------- ما يستدعيه الخادم وحده ----------
-- التحقق الموقَّع من AdMob (دالة qt-ads): custom_data = tok:p:<n>:<yyyymmdd> أو tok:d
create or replace function public.qt_tok_ssv(p_uid uuid, p_what text, p_n int, p_day date, p_tx text) returns jsonb
language sql security definer set search_path = public as $$
  select qt_tok_award(p_uid, p_what, p_n, 's:' || p_tx, 'ssv', p_day);
$$;
-- حجز تقدير الطلب قبل إرساله إلى الذكاء الاصطناعي: لا يُحجز إلا إن كفى الرصيد
create or replace function public.qt_tok_hold(p_uid uuid, p_amt int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if p_uid is null or p_amt is null or p_amt < 0 or p_amt > 100000 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  perform qt_tok_open(p_uid);
  update qt_tok_wallet set bal = bal - p_amt, updated_at = now() where uid = p_uid and bal >= p_amt returning bal into v;
  if v is null then
    return jsonb_build_object('ok', false, 'why', 'tokens', 'bal', (select bal from qt_tok_wallet where uid = p_uid), 'need', p_amt);
  end if;
  return jsonb_build_object('ok', true, 'bal', v);
end $$;
-- التسوية بعد الجواب: يُردّ المحجوز وتُخصم الكلفة الفعلية (لا تتجاوز ما في المحفظة)، وتُسجَّل الحركة
create or replace function public.qt_tok_settle(p_uid uuid, p_held int, p_cost int, p_kind text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_bal int; v_cost int; v_held int := greatest(coalesce(p_held, 0), 0);
begin
  select bal into v_bal from qt_tok_wallet where uid = p_uid for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'none'); end if;
  v_cost := least(greatest(coalesce(p_cost, 0), 0), v_bal + v_held);
  update qt_tok_wallet set bal = v_bal + v_held - v_cost, spent = spent + v_cost, updated_at = now()
   where uid = p_uid returning bal into v_bal;
  if v_cost > 0 then
    insert into qt_tok_ledger (uid, delta, bal, why, via) values (p_uid, -v_cost, v_bal, 'ai:' || left(coalesce(p_kind, '?'), 12), 'server');
  end if;
  return jsonb_build_object('ok', true, 'bal', v_bal, 'cost', v_cost);
end $$;
-- للمؤلف (محرر SQL في Supabase): إهداء مستخدم رصيداً أو تصحيحه، مثل: select qt_tok_give('…uuid…', 500, 'تعويض');
-- (يظهر للمستخدم «تسوية»، والسبب يُحفظ في ref للمؤلف وحده)
create or replace function public.qt_tok_give(p_uid uuid, p_delta int, p_why text default 'admin') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_bal int;
begin
  if p_uid is null or p_delta is null or abs(p_delta) > 1000000 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  perform qt_tok_open(p_uid);
  update qt_tok_wallet set bal = greatest(0, bal + p_delta), earned = earned + greatest(p_delta, 0), updated_at = now()
   where uid = p_uid returning bal into v_bal;
  insert into qt_tok_ledger (uid, delta, bal, why, via, ref) values (p_uid, p_delta, v_bal, 'admin', 'admin', left(p_why, 120));
  return jsonb_build_object('ok', true, 'bal', v_bal);
end $$;

-- نقل المحفظة مع الاسم المستعار حين يُستردّ بالرمز السري على جهاز جديد (جلسة مجهولة جديدة): يتبع الرصيدُ صاحبَه
-- بسجله ومسار يومه، وإن كانت للجلسة الجديدة محفظة جُمعتا. وتبقى للجلسة القديمة محفظة فارغة هديتها ممنوحة،
-- فلا تُمنح هدية ثانية بالعودة إليها. (حساب Google لا يحتاج هذا: هويته واحدة على كل جهاز.)
create or replace function public.qt_tok_move(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a qt_tok_wallet; b qt_tok_wallet;
begin
  if p_from is null or p_to is null or p_from = p_to then return; end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || least(p_from::text, p_to::text)));
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || greatest(p_from::text, p_to::text)));
  select * into a from qt_tok_wallet where uid = p_from for update;
  if not found then return; end if;
  select * into b from qt_tok_wallet where uid = p_to for update;
  if not found then
    insert into qt_tok_wallet (uid, bal, gift_at, dbl_at, seen, earned, spent, created_at, updated_at)
    values (p_to, a.bal, a.gift_at, a.dbl_at, true, a.earned, a.spent, a.created_at, now());
  else
    update qt_tok_wallet
       set bal = b.bal + a.bal, gift_at = coalesce(least(a.gift_at, b.gift_at), a.gift_at, b.gift_at),
           dbl_at = coalesce(b.dbl_at, a.dbl_at), seen = true,
           earned = b.earned + a.earned, spent = b.spent + a.spent, updated_at = now()
     where uid = p_to;
  end if;
  update qt_tok_wallet set bal = 0, gift_at = coalesce(gift_at, now()), dbl_at = coalesce(dbl_at, now()), seen = true,
                           earned = 0, spent = 0, updated_at = now()
   where uid = p_from;
  update qt_tok_ledger set uid = p_to where uid = p_from;
  insert into qt_tok_path (uid, day, n, last_at)
    select p_to, day, n, last_at from qt_tok_path where uid = p_from
  on conflict (uid, day) do update set n = greatest(qt_tok_path.n, excluded.n),
                                       last_at = greatest(qt_tok_path.last_at, excluded.last_at);
  delete from qt_tok_path where uid = p_from;
end $$;

-- استرداد الاسم المستعار بالرمز السري (كما في الإصدار الأول) ومعه المحفظة
create or replace function public.qt_adopt(p_alias text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r qt_profiles; v text := upper(replace(replace(btrim(coalesce(p_code,'')), '-', ''), ' ', ''));
begin
  if auth.uid() is null then return jsonb_build_object('status','auth'); end if;
  select * into r from qt_profiles where alias = btrim(p_alias) for update;
  if not found then return jsonb_build_object('status','unknown'); end if;
  if r.fails >= 8 and r.last_fail > now() - interval '1 hour' then return jsonb_build_object('status','locked'); end if;
  if r.secret_hash = crypt(v, r.secret_hash) then
    update qt_profiles set owner = auth.uid(), fails = 0, last_fail = null where alias = r.alias;
    if r.owner is not null and r.owner <> auth.uid()
       and not exists (select 1 from qt_profiles where owner = r.owner) then
      perform qt_tok_move(r.owner, auth.uid());
    end if;
    return jsonb_build_object('status','ok');
  end if;
  update qt_profiles
     set fails = case when last_fail is null or last_fail < now() - interval '1 hour' then 1 else fails + 1 end,
         last_fail = now()
   where alias = r.alias;
  return jsonb_build_object('status','bad');
end $$;

-- أرقام المؤلف: كما في v8.2، ومعها المحافظ (هدايا ومضاعفات ومحطات وإنفاق اليوم)
create or replace function public.qt_ai_stats(p_day date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('calls', count(*) filter (where coalesce(lane, 'ai') = 'ai'),
                            'cached', count(*) filter (where cached), 'failed', count(*) filter (where not ok),
                            'in_tok', coalesce(sum(in_tok) filter (where coalesce(lane, 'ai') = 'ai'), 0),
                            'out_tok', coalesce(sum(out_tok) filter (where coalesce(lane, 'ai') = 'ai'), 0),
                            'tts', count(*) filter (where lane = 'tts' and ok),
                            'tts_out', coalesce(sum(out_tok) filter (where lane = 'tts'), 0),
                            'web', coalesce(sum(web), 0), 'web_calls', count(*) filter (where web > 0),
                            'users', count(distinct uid), 'kb', (select count(*) from qt_kb),
                            'laws', (select count(*) from qt_laws), 'articles', (select count(*) from qt_law_articles),
                            'cases', count(*) filter (where kind = 'case'),
                            'valves', coalesce((select jsonb_object_agg(d.lane, d.n) from qt_ai_day d where d.day = p_day), '{}'::jsonb),
                            'kinds', coalesce((select jsonb_object_agg(k.kind, k.c) from (
                                select coalesce(kind, '?') as kind, count(*) as c from qt_ai_log
                                 where at >= p_day and at < p_day + 1 group by 1) k), '{}'::jsonb),
                            'providers', coalesce((select jsonb_object_agg(v.p, v.c) from (
                                select split_part(coalesce(model, '?'), ':', 1) as p, count(*) as c from qt_ai_log
                                 where at >= p_day and at < p_day + 1 and ok and not cached group by 1) v), '{}'::jsonb),
                            'tok', (select jsonb_build_object(
                                'wallets', (select count(*) from qt_tok_wallet),
                                'gifts', count(*) filter (where l.why = 'gift'), 'doubles', count(*) filter (where l.why = 'gift2'),
                                'ads', count(*) filter (where l.why like 'ad_'), 'ssv', count(*) filter (where l.via = 'ssv'),
                                'earned', coalesce(sum(l.delta) filter (where l.delta > 0 and l.why <> 'admin'), 0),
                                'spent', coalesce(-sum(l.delta) filter (where l.why like 'ai:%'), 0),
                                'charges', count(*) filter (where l.why like 'ai:%'))
                              from qt_tok_ledger l where l.at >= p_day and l.at < p_day + 1))
    from qt_ai_log where at >= p_day and at < p_day + 1;
$$;

-- التنظيف (كما في v8.2) ومعه: أجوبة الدردشة المحفوظة بعد أسبوع، والسجل بعد 180 يوماً، والمسارات بعد أسبوعين، وأرقام المكافآت بعد شهرين
create or replace function public.qt_ai_gc() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from qt_ai_cache where kind = 'drill' and created_at < now() - interval '3 days';
  get diagnostics n = row_count;
  delete from qt_ai_cache where kind = 'chat' and created_at < now() - interval '7 days';
  delete from qt_ai_rate where start < now() - interval '2 hours';
  delete from qt_ai_day where day < current_date - 90;
  delete from qt_tok_ledger where at < now() - interval '180 days';
  delete from qt_tok_path where day < current_date - 14;
  delete from qt_tok_tx where at < now() - interval '60 days';
  return n;
end $$;

-- حذف البيانات (كما في v8.2) ومعه سجل المحفظة ومساراتها؛ والمحفظة نفسها تُحذف مع حساب Google المحذوف،
-- وتبقى للحساب المجهول (رصيد بلا معطيات شخصية) فلا تُعاد هدية الترحيب بحذف البيانات
create or replace function public.qt_forget(p_alias text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); perm boolean;
begin
  if not qt_owns(p_alias) then return jsonb_build_object('status','denied'); end if;
  delete from qt_profiles where alias = p_alias;
  if exists (select 1 from qt_profiles where owner = me) then
    return jsonb_build_object('status','ok', 'account','kept');
  end if;
  delete from qt_ai_log where uid = me;
  delete from qt_ai_rate where uid = me;
  delete from qt_ai_cache where kind = 'plan' and key like 'plan:%:' || me::text || ':%';
  delete from qt_ai_cache where kind in ('drill', 'weak') and payload->>'uid' = me::text;
  delete from qt_tok_ledger where uid = me;
  delete from qt_tok_path where uid = me;
  delete from qt_tok_tx where uid = me;
  select not coalesce(u.is_anonymous, true) into perm from auth.users u where u.id = me;
  if coalesce(perm, false) then
    delete from qt_ai_usage where uid = me;
    delete from qt_ad_rewards where uid = me;
    delete from qt_tok_wallet where uid = me;
    delete from auth.users where id = me;
    return jsonb_build_object('status','ok', 'account','deleted');
  end if;
  return jsonb_build_object('status','ok');
end $$;

-- ---------- الصلاحيات ----------
revoke execute on function public.qt_tok_day(), public.qt_tok_reward(int), public.qt_tok_open(uuid), public.qt_tok_view(uuid),
  public.qt_tok_award(uuid,text,int,text,text,date), public.qt_tok_me(), public.qt_tok_seen(), public.qt_tok_claim(text,int,text),
  public.qt_tok_ssv(uuid,text,int,date,text), public.qt_tok_hold(uuid,int), public.qt_tok_settle(uuid,int,int,text),
  public.qt_tok_give(uuid,int,text), public.qt_tok_move(uuid,uuid), public.qt_ai_stats(date), public.qt_ai_gc() from public, anon, authenticated;
grant execute on function public.qt_tok_me(), public.qt_tok_seen(), public.qt_tok_claim(text,int,text) to authenticated;
grant select, insert, update, delete on public.qt_tok_wallet, public.qt_tok_path, public.qt_tok_ledger, public.qt_tok_tx to service_role;
grant usage, select on sequence public.qt_tok_ledger_id_seq to service_role;
grant execute on function public.qt_tok_day(), public.qt_tok_reward(int), public.qt_tok_open(uuid), public.qt_tok_view(uuid),
  public.qt_tok_award(uuid,text,int,text,text,date), public.qt_tok_ssv(uuid,text,int,date,text), public.qt_tok_hold(uuid,int),
  public.qt_tok_settle(uuid,int,int,text), public.qt_tok_give(uuid,int,text), public.qt_tok_move(uuid,uuid), public.qt_ai_stats(date),
  public.qt_ai_gc() to service_role;
revoke execute on function public.qt_forget(text) from public, anon;
grant execute on function public.qt_forget(text) to authenticated;
