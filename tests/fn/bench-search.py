# v8.23 — قياس دائم لجودة البحث في مكتبة القوانين (qt_law_find) وسرعته، بعد tests/fn/load-kb.py وtests/fn/load-corpus.py:
# المعيار أسئلة البنك نفسها: سؤال البنك دون أرقام مواده سؤالاً، والمادة التي يستند إليها (مرجعه) جواباً صحيحاً، على عينة ثابتة من الفروع
# كلها. «دون أرقام»: كما يسأل الطالب عن المسألة لا عن رقم المادة؛ و«مقتضب»: أول عشر كلمات منه دون اسم القانون.
# البحث القديم (qt_law_search) وجد المادة في العشر الأولى لـ 9٪ من هذه الأسئلة وحدها، في ثانية تقريباً للسؤال.
# يفشل الاختبار إن نزل البحث عن حدوده: أي تغيير في المقطِّع أو الترتيب يُقاس هنا قبل أن يصل إلى المستخدمين.
import json, os, re, subprocess, random, collections, sys, time
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PSQL = ['psql', '-h', os.environ.get('QT_PG_HOST', '/var/lib/postgresql'), '-p', os.environ.get('QT_PG_PORT', '5439'), '-U', 'postgres', '-d', 'qt',
        '-At', '-v', 'ON_ERROR_STOP=1', '-q']
laws = json.load(open(os.path.join(root, 'data', 'corpus', 'index.json'), encoding='utf-8'))['laws']
qs = json.load(open(os.path.join(root, 'dist', 'app', 'questions.json'), encoding='utf-8'))['questions']
DIA = re.compile('[\u064B-\u0670\u06DF\u0640]')
def arnorm(s):
    return DIA.sub('', s.translate(str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789'))).replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ٱ', 'ا').replace('ى', 'ي')
def rx(p):
    try: return re.compile(p, re.I) if p else None
    except re.error: return None
BANK = [(l['slug'], rx(l.get('bank'))) for l in laws]
MATCH = [(l['slug'], rx(l.get('match'))) for l in laws]
REFNUM = re.compile(r'(?:المادة|المادتين|المادتان|المواد|الفصل|الفصلين|الفصلان|الفصول|article|articles|art\.)\s*((?:\d+(?:-\d+)*(?:\s*مكرر)?)(?:\s*(?:و|،|,|et|and)\s*\d+(?:-\d+)*(?:\s*مكرر)?)*)', re.I)
def refnums(t):
    out = []
    for m in REFNUM.finditer(arnorm(t).replace('–', '-')):
        for x in re.findall(r'\d+(?:-\d+)*(?:\s*مكرر)?', m.group(1)):
            x = re.sub(r'\s+', ' ', x); p = x.split('-')
            if len(p) == 2 and int(p[0]) < 10 and int(p[1]) > int(p[0]) and 'مكرر' not in x: x = f'{p[1]}-{p[0]}'
            out.append(x)
    return list(dict.fromkeys(out))[:6]
STRIP = re.compile(r'(?:(?:حسب|وفق(?:ا|اً)?|طبق(?:ا|اً)?|بمقتضى|بموجب|استناد(?:ا|اً)\s*(?:إلى|الى)|بحسب|في|ب)\s*)?(?:ال)?(?:مادة|مادتين|مادتان|مواد|فصل|فصلين|فصلان|فصول)\s*\d+(?:[-.]\d+)*(?:\s*مكرر(?:\s*مرتين)?)?(?:\s*(?:و|،|,|إلى|الى)\s*\d+(?:[-.]\d+)*)*(?:\s*من)?', re.I)
def strip_refs(s): return re.sub(r'\s{2,}', ' ', STRIP.sub(' ', arnorm(s))).strip(' ،,:')
def strip_laws(s):
    t = arnorm(s)
    for _, r in MATCH:
        if r: t = r.sub(' ', t)
    return re.sub(r'\s{2,}', ' ', t).strip(' ،,:')
def bank_slug(lawtxt):
    for slug, r in BANK:
        if r and r.search(lawtxt or ''): return slug
    return None
random.seed(7)
by = collections.defaultdict(list)
for q in qs:
    s = bank_slug(q['source'].get('law', '')); nums = refnums(q['source'].get('ref', ''))
    if s and nums and len(q['stem']) > 25: by[q['branch']].append((q, s, nums))
data = []
for b, xs in sorted(by.items()): data += random.sample(xs, min(23, len(xs)))
def run(rows, fn='qt_law_find'):
    body = json.dumps([{'id': q['id'], 'q': t, 'g': s, 'gn': nums} for (q, s, nums), t in rows], ensure_ascii=False)
    sql = f"""create temp table ev as select * from jsonb_to_recordset($ev${body}$ev$::jsonb) as x(id text, q text, g text, gn text[]);
select jsonb_build_object('id', e.id, 'r', (select coalesce(jsonb_agg(f.slug || ':' || f.n), '[]') from {fn}(e.q, 10) f))::text from ev e;"""
    t0 = time.time()
    r = subprocess.run(PSQL, input='set role service_role;\n' + sql, capture_output=True, text=True)
    if r.returncode: sys.exit('✗ البحث: ' + r.stderr[:400])
    res = {j['id']: j['r'] for j in map(json.loads, filter(None, r.stdout.strip().split('\n')))}
    hit = {1: 0, 10: 0}
    for (q, s, nums), _ in rows:
        got = res.get(q['id'], []); gold = {f'{s}:{n}' for n in nums}
        for k in hit:
            if gold & set(got[:k]): hit[k] += 1
    return {k: hit[k] / len(rows) for k in hit}, (time.time() - t0) / len(rows)
ready = subprocess.run(PSQL, input="set role service_role;\nselect coalesce((select n from qt_tok_stat where what = 'law'), 0);", capture_output=True, text=True).stdout.strip()
if not ready or ready == '0': sys.exit('✗ البحث الجديد غير مفعّل (تواتر الكلمات غير محسوب): هل حُمّلت المكتبة بـ load-corpus.py؟')
noref, t1 = run([(d, strip_refs(d[0]['stem'])) for d in data])
short, t2 = run([(d, ' '.join(strip_laws(strip_refs(d[0]['stem'])).split()[:10])) for d in data])
# v8.31: البحث بالمعنى (qt_law_hunt) على العينة نفسها: لا يقل عن البحث بالكلمات فيما يحسنه (أسئلة البنك بلغتها القانونية)
has_hunt = subprocess.run(PSQL, input="select count(*) from pg_proc where proname = 'qt_law_hunt';", capture_output=True, text=True).stdout.strip() not in ('', '0')
hunt = run([(d, strip_refs(d[0]['stem'])) for d in data], 'qt_law_hunt')[0] if has_hunt else None
LIM = {'noref10': 0.78, 'noref1': 0.55, 'short10': 0.58, 'ms': 400}
msg = (f"{len(data)} سؤالاً — دون أرقام: العشر الأولى {noref[10]:.0%}، والأولى {noref[1]:.0%}؛ مقتضباً دون اسم القانون: العشر الأولى {short[10]:.0%}؛ "
       f"{(t1 + t2) / 2 * 1000:.0f} م.ث للبحث")
bad = []
if noref[10] < LIM['noref10']: bad.append(f"العشر الأولى دون أرقام {noref[10]:.0%} < {LIM['noref10']:.0%}")
if noref[1] < LIM['noref1']: bad.append(f"الأولى دون أرقام {noref[1]:.0%} < {LIM['noref1']:.0%}")
if short[10] < LIM['short10']: bad.append(f"العشر الأولى مقتضباً {short[10]:.0%} < {LIM['short10']:.0%}")
if (t1 + t2) / 2 * 1000 > LIM['ms']: bad.append(f"البحث بطيء: {(t1 + t2) / 2 * 1000:.0f} م.ث > {LIM['ms']}")
if hunt:
    # (جسر البنك يجد السؤال نفسه هنا فيرتفع الرقم؛ المقصود ألا يضعف البحث، وقياسه الحق في tests/fn/bench-topics.py)
    msg += f"؛ وبالمعنى (qt_law_hunt، وجسر البنك يجد السؤال نفسه هنا): العشر الأولى {hunt[10]:.0%}، والأولى {hunt[1]:.0%}"
    if hunt[10] < noref[10] - 0.03: bad.append(f"البحث بالمعنى أضعف في أسئلة البنك: {hunt[10]:.0%} < {noref[10]:.0%}")
if bad:
    print('✗ بحث مكتبة القوانين دون حدوده: ' + '؛ '.join(bad) + ' — ' + msg)
    sys.exit(1)
print('✓ بحث مكتبة القوانين (v8.23): ' + msg)
