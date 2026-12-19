# يحمّل مكتبة قرارات محكمة النقض (data/juris/) إلى qt_juris على Postgres المحلي، على دفعات، كما تفعل أداة النشر (v8.11)
import json, os, subprocess, sys, pathlib, hashlib
root = pathlib.Path(__file__).resolve().parent.parent.parent
jd = root / 'data' / 'juris'
idx = json.loads((jd / 'index.json').read_text(encoding='utf-8'))
stamp = hashlib.sha256((jd / 'index.json').read_bytes()).hexdigest()[:12]
cmd = ['psql', '-h', os.environ.get('QT_PG_HOST', '/var/lib/postgresql'), '-p', os.environ.get('QT_PG_PORT', '5439'), '-U', 'postgres',
       '-d', 'qt', '-At', '-v', 'ON_ERROR_STOP=1']


def q(sql):
    r = subprocess.run(cmd, input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr[:400])
    return r.stdout.strip().split('\n')[-1]


rows = []
for s in idx['sources']:
    f = jd / f"{s['key']}.json"
    if f.exists():
        rows += [dict(r, srct=s['title']) for r in json.loads(f.read_text(encoding='utf-8'))['items']]
n = 0
for k in range(0, len(rows), 200):
    body = json.dumps(rows[k:k + 200], ensure_ascii=False)
    assert '$qtj$' not in body
    n += int(q(f"select public.qt_juris_load($qtj${body}$qtj$::jsonb, '{stamp}');"))
print(f'qt_juris: {n} · prune: {q(f"select public.qt_juris_prune(\'{stamp}\');")}')
