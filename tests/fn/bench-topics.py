# v8.31 — قياس بحث المكتبة بأسئلة الطلبة كما يكتبونها (tests/fn/bench-topics.json): دون رقم مادة ولا اسم قانون غالباً، بالفصحى
# والدارجة والفرنسية. المعيار أن تأتي إحدى مواد gold في العشر الأولى (وفي الثلاث الأولى). يُقاس البحث القديم (qt_law_find) والجديد
# (qt_law_hunt: الكلمات ومرادفاتها من معجم qt_syn، وأسئلة البنك القريبة جسراً إلى موادها، مدموجة بالرتب) دون النموذج: أي ما يجده
# TAHIRO AI ولو تعذّر تحضير البحث بالنموذج. بعد tests/fn/load-kb.py وtests/fn/load-corpus.py.
import json, os, subprocess, sys, time
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PSQL = ['psql', '-h', os.environ.get('QT_PG_HOST', '/var/lib/postgresql'), '-p', os.environ.get('QT_PG_PORT', '5439'), '-U', 'postgres', '-d', 'qt',
        '-At', '-v', 'ON_ERROR_STOP=1', '-q']
data = json.load(open(os.path.join(root, 'tests', 'fn', 'bench-topics.json'), encoding='utf-8'))['items']


def run(fn):
    """سؤال سؤال في جلسة واحدة (كما تستدعيها الدالة qt-ai)، بزمن كل استدعاء."""
    sql = 'set role service_role;\n\\timing on\n' + ''.join(
        f"select jsonb_build_object('i', {i}, 'r', (select coalesce(jsonb_agg(f.slug || ':' || f.n), '[]') from {fn}($ev${d['q']}$ev$, 10) f))::text;\n"
        for i, d in enumerate(data))
    r = subprocess.run(PSQL, input=sql, capture_output=True, text=True)
    if r.returncode:
        return None, r.stderr[:300]
    res, ms = {}, []
    for line in r.stdout.strip().split('\n'):
        if line.startswith('{'):
            j = json.loads(line); res[j['i']] = j['r']
        elif line.startswith('Time:'):
            ms.append(float(line.split()[1]))
    hit, miss = {3: 0, 10: 0}, []
    for i, d in enumerate(data):
        got = res.get(i, [])
        for k in hit:
            if set(d['gold']) & set(got[:k]):
                hit[k] += 1
        if not set(d['gold']) & set(got[:10]):
            miss.append((d['lang'], d['q'][:50], got[:3]))
    ms = sorted(ms)
    held = [i for i, d in enumerate(data) if d.get('held') == 2]
    h10 = sum(1 for i in held if set(data[i]['gold']) & set(res.get(i, [])[:10])) / max(len(held), 1)
    return {k: hit[k] / len(data) for k in hit} | {'ms': sum(ms) / max(len(ms), 1), 'p90': ms[int(0.9 * (len(ms) - 1))] if ms else 0,
                                                   'held': h10, 'nheld': len(held)}, miss


def langs(fn_res_miss):
    return fn_res_miss


old, om = run('qt_law_find')
new, nm = run('qt_law_hunt')
print(f"{len(data)} سؤالاً — البحث القديم: العشر الأولى {old[10]:.0%}، والثلاث الأولى {old[3]:.0%}")
if new is None:
    print('✗ qt_law_hunt: ' + nm)
    sys.exit(1)
print(f"البحث الجديد: العشر الأولى {new[10]:.0%}، والثلاث الأولى {new[3]:.0%}، {new['ms']:.0f} م.ث للسؤال (90٪ دون {new['p90']:.0f})؛ "
      f"وفي {new['nheld']} سؤالاً أضيفت بعد ضبط المعجم: العشر الأولى {new['held']:.0%} (القديم {old['held']:.0%})")
if '-v' in sys.argv:
    for m in nm:
        print('   لم يجد:', m)
LIM = {'10': 0.80, '3': 0.60, 'ms': 600}
bad = [x for x in (f"العشر الأولى {new[10]:.0%} < {LIM['10']:.0%}" if new[10] < LIM['10'] else '',
                   f"الثلاث الأولى {new[3]:.0%} < {LIM['3']:.0%}" if new[3] < LIM['3'] else '',
                   f"بطيء {new['ms']:.0f} م.ث" if new['ms'] > LIM['ms'] else '',
                   # الأسئلة التي لم يُضبط عليها المعجم: لا يقل البحث الجديد فيها عن القديم
                   f"الأسئلة الجديدة {new['held']:.0%} < القديم {old['held']:.0%}" if new['held'] < old['held'] else '') if x]
if bad:
    print('✗ بحث أسئلة الطلبة دون حدوده: ' + '؛ '.join(bad))
    sys.exit(1)
print('✓ بحث أسئلة الطلبة (v8.31)')
