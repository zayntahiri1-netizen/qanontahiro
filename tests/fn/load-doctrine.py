# يحمّل مقاطع المكتبة الخاصة لـ TAHIRO AI إلى qt_doc على Postgres المحلي كما تفعل أداة النشر (v8.12):
# مقاطع الاختبار (tests/fn/doctrine-fixture.json، كتبها المطوّر) دائماً، فالاختبارات لا تعتمد على المكتبة الخاصة ولا تكشفها
import json, os, subprocess, sys, pathlib, hashlib
root = pathlib.Path(__file__).resolve().parent.parent.parent
fx = root / 'tests' / 'fn' / 'doctrine-fixture.json'
d = json.loads(fx.read_text(encoding='utf-8'))
stamp = hashlib.sha256(fx.read_bytes()).hexdigest()[:12]
cmd = ['psql', '-h', os.environ.get('QT_PG_HOST', '/var/lib/postgresql'), '-p', os.environ.get('QT_PG_PORT', '5439'), '-U', 'postgres',
       '-d', 'qt', '-At', '-v', 'ON_ERROR_STOP=1']


def q(sql):
    r = subprocess.run(cmd, input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr[:400])
    return r.stdout.strip().split('\n')[-1]


meta = json.dumps(d['docs'], ensure_ascii=False); body = json.dumps(d['chunks'], ensure_ascii=False)
assert '$qtd$' not in meta + body
q(f"select public.qt_doc_src_load($qtd${meta}$qtd$::jsonb, '{stamp}');")
n = int(q(f"select public.qt_doc_load($qtd${body}$qtd$::jsonb, '{stamp}');"))
print(f'qt_doc: {n} · prune: {q(f"select public.qt_doc_prune(\'{stamp}\');")}')
