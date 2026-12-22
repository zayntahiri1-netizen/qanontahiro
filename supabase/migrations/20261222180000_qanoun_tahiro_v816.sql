-- =========================================================================
-- قانون تاهيرو v8.16 — «ادعُ صديقاً»: رمز دعوة ورابطه، و500 توكن لكلٍّ من الصديقين
--   1) qt_ref_code: رمز دعوة لكل حساب، ستة محارف من 32 لا لبس فيها (لا 0 ولا O ولا 1 ولا I)، يُنشأ أول مرة يُطلب
--      (qt_ref_me)، ويبقى لصاحبه إن جُمع حسابان (qt_tok_move: رموزهما معاً للحساب الذي انتقل إليه).
--   2) qt_ref: من انضم بدعوة مَن (referee مفتاح: رمز دعوة واحد لكل حساب)، وهل نال الداعي مكافأته (paid)، وهل رأى إشعارها (seen).
--   3) qt_ref_redeem(p_code): الصديق يدخل رمز الدعوة (أو يفتح رابطها) فيُضاف 500 توكن إلى محفظته و500 إلى محفظة الداعي.
--      الشروط: حساب له اسم مستعار، في أسبوعه الأول (محفظته واسمه المستعار الأقدم كلاهما في أيامه السبعة الأولى)، لم يستعمل
--      رمز دعوة قبلُ، والرمز ليس رمزه، ولم يكن هو من دعا صاحبَ الرمز (لا تبادل للدعوة بين حسابين)؛ وعشر محاولات خاطئة
--      في الساعة على الأكثر. ومكافأة الداعي عن عشرين صديقاً على الأكثر في كل ثلاثين يوماً، وبعدها ينال الصديق هديته وحده.
--   4) qt_ref_me(): رمز الدعوة، ومن انضموا به، وما كُسب منهم، وهل يستطيع الحساب أن يستعمل رمز دعوة؛ وqt_ref_seen(): رأى الداعي
--      إشعار من انضموا بدعوته.
--   5) qt_tok_view: ref_new = عدد من انضموا بدعوة المستخدم (ونال مكافأتهم) ولم يرَ إشعارهم بعد، فيعرضه التطبيق ثم qt_ref_seen.
--   6) qt_tok_move وqt_forget وqt_ai_stats كما كانت، ومعها الدعوة: تنتقل مع المحفظة، وتُحذف مع البيانات (ويبقى أن الحساب
--      استعمل رمزاً، دون من دعاه، فلا يستعمل رمزاً آخر)، وعدد الدعوات في أرقام المؤلف.
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261222000000_qanoun_tahiro_v815.sql (وما قبلها مطبَّق في الخادم فلا يُعدَّل)
-- =========================================================================

create table if not exists public.qt_ref_code (
  code text primary key check (code ~ '^[2-9A-HJ-NP-Z]{6}$'),
  uid  uuid not null,
  at   timestamptz not null default now()
);
create index if not exists qt_ref_code_uid on public.qt_ref_code (uid, at);
create table if not exists public.qt_ref (
  referee uuid primary key,                       -- الصديق الذي انضم بالرمز (مرة واحدة لكل حساب)
  inviter uuid,                                   -- صاحب الرمز (يُمحى إن حذف أحدهما بياناته)
  code    text not null,
  at      timestamptz not null default now(),
  paid    boolean not null default false,         -- نال الداعي مكافأته (لا، إن بلغ حده في ثلاثين يوماً)
  seen    boolean not null default false          -- رأى الداعي إشعارها
);
create index if not exists qt_ref_inviter on public.qt_ref (inviter, at desc);
create table if not exists public.qt_ref_try (
  uid   uuid primary key,                         -- المحاولات الخاطئة (رمز غير موجود) في الساعة
  n     int not null default 0,
  start timestamptz not null default now()
);
alter table public.qt_ref_code enable row level security;
alter table public.qt_ref      enable row level security;
alter table public.qt_ref_try  enable row level security;
revoke all on public.qt_ref_code, public.qt_ref, public.qt_ref_try from anon, authenticated;

-- الأرقام في موضع واحد: الهدية لكلٍّ منهما، وحد مكافأة الداعي في ثلاثين يوماً، وأيام «الحساب الجديد»
create or replace function public.qt_ref_gift() returns int language sql immutable as $$ select 500 $$;
create or replace function public.qt_ref_cap()  returns int language sql immutable as $$ select 20 $$;
create or replace function public.qt_ref_days() returns int language sql immutable as $$ select 7 $$;

-- رمز عشوائي (pgcrypto): ستة محارف من 32، فكل بايت يعطي محرفاً بالتساوي
create or replace function public.qt_ref_rand() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare a constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; b bytea := gen_random_bytes(6); s text := '';
begin
  for i in 0..5 loop s := s || substr(a, (get_byte(b, i) % 32) + 1, 1); end loop;
  return s;
end $$;

-- ما يكتبه المستخدم أو يلصقه: أحرف كبيرة دون مسافات ولا شرطات
create or replace function public.qt_ref_norm(p text) returns text
language sql immutable as $$
  select nullif(regexp_replace(upper(coalesce(p, '')), '[^0-9A-Z]', '', 'g'), '');
$$;

-- رمز الحساب (أقدم رموزه إن جُمع حسابان)، ويُنشأ إن لم يكن
create or replace function public.qt_ref_code_of(p_uid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if p_uid is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('qt_ref:' || p_uid::text));
  select code into v from qt_ref_code where uid = p_uid order by at, code limit 1;
  if found then return v; end if;
  for i in 1..20 loop
    v := qt_ref_rand();
    insert into qt_ref_code (code, uid) values (v, p_uid) on conflict (code) do nothing;
    if found then return v; end if;
  end loop;
  raise exception 'qt_ref_code_of: no free code';
end $$;

-- حساب جديد: محفظته واسمه المستعار الأقدم كلاهما في أيامه الأولى. ونقل المحفظة مع الاسم (qt_tok_move) يُبقي تاريخها،
-- واسترداد الاسم يُبقي تاريخه، فلا يصير الحساب القديم جديداً بإعادة تثبيت التطبيق واسترداد اسمه
create or replace function public.qt_ref_fresh(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(least((select w.created_at from qt_tok_wallet w where w.uid = p_uid),
                        (select min(p.created_at) from qt_profiles p where p.owner = p_uid)), now())
         > now() - make_interval(days => qt_ref_days());
$$;
create or replace function public.qt_ref_can(p_uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_uid is not null and not exists (select 1 from qt_ref r where r.referee = p_uid) and qt_ref_fresh(p_uid);
$$;

-- محاولة خاطئة (رمز غير صالح أو غير موجود): عشر في الساعة على الأكثر
create or replace function public.qt_ref_miss(p_uid uuid, p_why text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  insert into qt_ref_try (uid, n, start) values (p_uid, 1, now())
  on conflict (uid) do update
    set n     = case when qt_ref_try.start > now() - interval '1 hour' then qt_ref_try.n + 1 else 1 end,
        start = case when qt_ref_try.start > now() - interval '1 hour' then qt_ref_try.start else now() end;
  return jsonb_build_object('ok', false, 'why', p_why);
end $$;

-- ---------- ما يستدعيه التطبيق (بحسابه وحده) ----------
-- رمز الدعوة وأرقامه
create or replace function public.qt_ref_me() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_code text; v_n int; v_p int; v_m int;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  v_code := qt_ref_code_of(me);
  select count(*), count(*) filter (where paid), count(*) filter (where paid and at > now() - interval '30 days')
    into v_n, v_p, v_m from qt_ref where inviter = me;
  return jsonb_build_object('ok', true, 'code', v_code, 'gift', qt_ref_gift(), 'cap', qt_ref_cap(), 'days', qt_ref_days(),
                            'n', v_n, 'paid', v_p, 'month', v_m, 'earned', v_p * qt_ref_gift(),
                            'can', qt_ref_can(me), 'used', exists (select 1 from qt_ref where referee = me));
end $$;

-- الصديق يدخل رمز الدعوة: 500 توكن له و500 للداعي (ما لم يبلغ حده)، ثم حال محفظته كما يعرضها التطبيق
create or replace function public.qt_ref_redeem(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_code text := qt_ref_norm(p_code); v_inv uuid; v_paid boolean; v_bal int; tr qt_ref_try; g int := qt_ref_gift();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  select * into tr from qt_ref_try where uid = me;
  if found and tr.start > now() - interval '1 hour' and tr.n >= 10 then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  if v_code is null or v_code !~ '^[2-9A-HJ-NP-Z]{6}$' then return qt_ref_miss(me, 'bad'); end if;
  select uid into v_inv from qt_ref_code where code = v_code;
  if not found then return qt_ref_miss(me, 'unknown'); end if;
  if v_inv = me then return jsonb_build_object('ok', false, 'why', 'self'); end if;
  if not exists (select 1 from qt_profiles where owner = me) then return jsonb_build_object('ok', false, 'why', 'alias'); end if;
  -- قفلان بالترتيب نفسه دائماً (كنقل المحفظة): لا يُستعمل رمزان لحساب واحد، ولا تتبادل الدعوةَ طلباتٌ متزامنة،
  -- ولا يتجاوز الداعي حده بأصدقاء يدخلون رمزه في اللحظة نفسها
  perform pg_advisory_xact_lock(hashtext('qt_ref:' || least(me::text, v_inv::text)));
  perform pg_advisory_xact_lock(hashtext('qt_ref:' || greatest(me::text, v_inv::text)));
  if exists (select 1 from qt_ref where referee = me) then return jsonb_build_object('ok', false, 'why', 'used'); end if;
  if not qt_ref_fresh(me) then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  if exists (select 1 from qt_ref where referee = v_inv and inviter = me) then return jsonb_build_object('ok', false, 'why', 'mutual'); end if;
  v_paid := (select count(*) from qt_ref where inviter = v_inv and paid and at > now() - interval '30 days') < qt_ref_cap();
  insert into qt_ref (referee, inviter, code, paid, seen) values (me, v_inv, v_code, v_paid, not v_paid);
  perform qt_tok_open(me);
  update qt_tok_wallet set bal = bal + g, earned = earned + g, updated_at = now() where uid = me returning bal into v_bal;
  insert into qt_tok_ledger (uid, delta, bal, why, via) values (me, g, v_bal, 'ref_join', 'server');
  if v_paid then
    perform qt_tok_open(v_inv);
    update qt_tok_wallet set bal = bal + g, earned = earned + g, updated_at = now() where uid = v_inv returning bal into v_bal;
    insert into qt_tok_ledger (uid, delta, bal, why, via) values (v_inv, g, v_bal, 'ref_inv', 'server');
  end if;
  delete from qt_ref_try where uid = me;
  return qt_tok_view(me) || jsonb_build_object('ok', true, 'got', g, 'friend', v_paid);
end $$;

-- رأى الداعي إشعار من انضموا بدعوته (على كل أجهزته)
create or replace function public.qt_ref_seen() returns void
language sql security definer set search_path = public as $$
  update qt_ref set seen = true where inviter = auth.uid() and not seen;
$$;

-- ---------- المحفظة كما في v8.15، ومعها إشعار الدعوة (ref_new) ----------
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
    'first', w.gift_at is not null and w.earned <= 1000,
    'dbl', w.gift_at is not null and w.dbl_at is null and w.gift_at > now() - interval '24 hours',
    'next_gift', qt_tok_next_gift(w.gift_at),
    'login_gift', w.gift_at is null or (w.gift_at at time zone 'Africa/Casablanca')::date < v_day,
    'ref_new', (select count(*) from qt_ref r where r.inviter = p_uid and r.paid and not r.seen),
    'path', jsonb_build_object('day', v_day, 'n', coalesce(p.n, 0), 'rewards', jsonb_build_array(100, 250, 450, 700, 1000),
                               'next', case when coalesce(p.n, 0) < 5 then coalesce(p.n, 0) + 1 end, 'wait', v_wait,
                               'reset', ceil(extract(epoch from ((v_day + 1)::timestamp at time zone 'Africa/Casablanca' - now())))::int),
    'earned', w.earned, 'spent', w.spent, 'hist', v_hist);
end $$;

-- ---------- نقل المحفظة مع الاسم المستعار (كما في v8.9)، ومعها الدعوة ----------
create or replace function public.qt_ref_move(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_from is null or p_to is null or p_from = p_to then return; end if;
  update qt_ref_code set uid = p_to where uid = p_from;
  update qt_ref set inviter = p_to where inviter = p_from;
  if exists (select 1 from qt_ref where referee = p_from) then
    if exists (select 1 from qt_ref where referee = p_to) then delete from qt_ref where referee = p_from;
    else update qt_ref set referee = p_to where referee = p_from; end if;
  end if;
  delete from qt_ref_try where uid = p_from;
end $$;
create or replace function public.qt_tok_move(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a qt_tok_wallet; b qt_tok_wallet;
begin
  if p_from is null or p_to is null or p_from = p_to then return; end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || least(p_from::text, p_to::text)));
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || greatest(p_from::text, p_to::text)));
  perform qt_ref_move(p_from, p_to);
  select * into a from qt_tok_wallet where uid = p_from for update;
  if not found then return; end if;
  select * into b from qt_tok_wallet where uid = p_to for update;
  if not found then
    insert into qt_tok_wallet (uid, bal, gift_at, dbl_at, seen, earned, spent, created_at, updated_at)
    values (p_to, a.bal, a.gift_at, a.dbl_at, true, a.earned, a.spent, a.created_at, now());
  else
    update qt_tok_wallet
       set bal = b.bal + a.bal, gift_at = greatest(a.gift_at, b.gift_at), dbl_at = greatest(a.dbl_at, b.dbl_at), seen = true,
           earned = b.earned + a.earned, spent = b.spent + a.spent, created_at = least(a.created_at, b.created_at), updated_at = now()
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

-- ---------- حذف البيانات (كما في v8.8)، ومعه الدعوة: رمزها، ومن دعا من (ويبقى أن الحساب استعمل رمزاً) ----------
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

-- ---------- أرقام المؤلف (كما في v8.8)، ومعها دعوات اليوم ----------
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
                                'charges', count(*) filter (where l.why like 'ai:%'),
                                'refs', (select count(*) from qt_ref r where r.at >= p_day and r.at < p_day + 1),
                                'ref_paid', (select count(*) from qt_ref r where r.paid and r.at >= p_day and r.at < p_day + 1))
                              from qt_tok_ledger l where l.at >= p_day and l.at < p_day + 1))
    from qt_ai_log where at >= p_day and at < p_day + 1;
$$;

-- ---------- الصلاحيات: التطبيق يقرأ رمزه ويستعمل رمز صديق بحسابه وحده، والبقية للخادم ----------
revoke execute on function public.qt_ref_gift(), public.qt_ref_cap(), public.qt_ref_days(), public.qt_ref_rand(), public.qt_ref_norm(text),
  public.qt_ref_code_of(uuid), public.qt_ref_fresh(uuid), public.qt_ref_can(uuid), public.qt_ref_miss(uuid,text),
  public.qt_ref_me(), public.qt_ref_redeem(text), public.qt_ref_seen(), public.qt_ref_move(uuid,uuid),
  public.qt_tok_view(uuid), public.qt_tok_move(uuid,uuid), public.qt_ai_stats(date) from public, anon, authenticated;
grant execute on function public.qt_ref_me(), public.qt_ref_redeem(text), public.qt_ref_seen() to authenticated;
grant select, insert, update, delete on public.qt_ref_code, public.qt_ref, public.qt_ref_try to service_role;
grant execute on function public.qt_ref_gift(), public.qt_ref_cap(), public.qt_ref_days(), public.qt_ref_rand(), public.qt_ref_norm(text),
  public.qt_ref_code_of(uuid), public.qt_ref_fresh(uuid), public.qt_ref_can(uuid), public.qt_ref_miss(uuid,text),
  public.qt_ref_me(), public.qt_ref_redeem(text), public.qt_ref_seen(), public.qt_ref_move(uuid,uuid),
  public.qt_tok_view(uuid), public.qt_tok_move(uuid,uuid), public.qt_ai_stats(date) to service_role;
revoke execute on function public.qt_forget(text) from public, anon;
grant execute on function public.qt_forget(text) to authenticated;
