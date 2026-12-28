// بديل supabase-js لدالة «المساعد»: الجلسات من جدول auth.users، والجداول والدوال على Postgres المحلي بدور service_role
import { execFileSync } from 'node:child_process';
const PSQL = ['-h', process.env.QT_PG_HOST || '/var/lib/postgresql', '-p', process.env.QT_PG_PORT || '5439', '-U', 'postgres', '-d', 'qt', '-At', '-v', 'ON_ERROR_STOP=1', '-q'];
export const sql = q => execFileSync('psql', PSQL, { input: 'set role service_role;\n' + q, encoding: 'utf8' }).trim();
export const sqlRaw = q => execFileSync('psql', PSQL, { input: q, encoding: 'utf8' }).trim();
const lit = v => v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v)
  : Array.isArray(v) && v.every(x => typeof x === 'string') && v.length ? `array[${v.map(x => `$q$${x}$q$`).join(',')}]::text[]`
  : Array.isArray(v) && v.length && v.every(x => Number.isSafeInteger(x)) ? `array[${v.join(',')}]::bigint[]`       // v8.25: أرقام الصور
  : typeof v === 'object' ? `$j$${JSON.stringify(v)}$j$::jsonb` : `$q$${String(v)}$q$`;
const TABLE_FNS = new Set(['qt_kb_search', 'qt_law_search', 'qt_law_get', 'qt_law_near', 'qt_law_pick', 'qt_law_sample',
  'qt_juris_search', 'qt_juris_get', 'qt_juris_num', 'qt_doc_search',
  'qt_law_find', 'qt_kb_find', 'qt_juris_find', 'qt_doc_find', 'qt_cm_find',             // v8.23: البحث الجديد
  'qt_law_hunt', 'qt_kb_hunt']);                                                          // v8.31: البحث بالمعنى
export const USERS = new Map();      // رمز الجلسة ← { id, is_anonymous }
export const RPC = [];               // v8.24: أسماء الدوال التي استدعتها الدالة بالترتيب (للفحص: لا بحث جديد في الطلب على ما سبق)
// v8.25: حاوية Supabase Storage: الملفات (الحاوية/المسار ← محتواها ونوعها)، والحاويات الموجودة، وما أُنشئ منها، وأعطال مبرمجة
export const STORE = new Map(), BUCKETS = new Set(), STORAGE = { fail: '', made: [], removed: [] };
function builder(table) {
  const st = { op: 'select', cols: '*', where: [], one: false, row: null };
  const run = async () => {
    const w = st.where.length ? ' where ' + st.where.map(([c, v, op]) => op === 'in' ? `${c} in (${(v.length ? v : [null]).map(x => lit(x)).join(', ')})` : `${c} = ${lit(v)}`).join(' and ') : '';
    if (st.op === 'select') {
      // v8.31: خطأ القاعدة (عمود غائب مثلاً) يعود في error كما في supabase-js، لا استثناءً
      let out; try { out = sql(`select coalesce(jsonb_agg(x), '[]') from (select ${st.cols} from public.${table}${w}) x`); }
      catch (e) { return { data: null, error: { message: String(e?.stderr || e?.message || e).slice(0, 200) } }; }
      const rows = JSON.parse(out.split('\n').pop());
      return { data: st.one ? (rows[0] ?? null) : rows, error: null };
    }
    if (st.op === 'update') { sql(`update public.${table} set ${Object.entries(st.row).map(([k, v]) => `${k} = ${lit(v)}`).join(', ')}${w}`); return { data: null, error: null }; }
    const cols = Object.keys(st.row);
    const conflict = st.op === 'upsert' ? ` on conflict (key) do update set ${cols.map(c => `${c} = excluded.${c}`).join(', ')}` : '';
    sql(`insert into public.${table} (${cols}) values (${cols.map(c => lit(st.row[c]))})${conflict}`);
    return { data: null, error: null };
  };
  const b = {
    select(c) { st.cols = c || '*'; return b; }, eq(c, v) { st.where.push([c, v]); return b; }, in(c, v) { st.where.push([c, v, 'in']); return b; },
    maybeSingle() { st.one = true; return run(); }, update(r) { st.op = 'update'; st.row = r; return b; },
    upsert(r) { st.op = 'upsert'; st.row = r; return run(); }, insert(r) { st.op = 'insert'; st.row = r; return run(); },
    then(res, rej) { return run().then(res, rej); },
  };
  return b;
}
export function createClient() {
  return {
    auth: { getUser: async jwt => ({ data: { user: USERS.get(jwt) ?? null }, error: null }) },
    from: builder,
    storage: {
      from: bucket => ({
        upload: async (path, bytes, o = {}) => {
          if (STORAGE.fail === 'upload') return { data: null, error: { message: 'Internal Server Error', statusCode: '500' } };
          if (!BUCKETS.has(bucket)) return { data: null, error: { message: 'Bucket not found', statusCode: '404' } };
          STORE.set(bucket + '/' + path, { bytes: Buffer.from(bytes), type: o.contentType, cache: o.cacheControl, upsert: o.upsert === true });
          return { data: { path }, error: null };
        },
        remove: async paths => {
          if (STORAGE.fail === 'remove') return { data: null, error: { message: 'Internal Server Error', statusCode: '500' } };
          STORAGE.removed.push(...paths.map(x => bucket + '/' + x));
          return { data: paths.filter(x => STORE.delete(bucket + '/' + x)).map(name => ({ name })), error: null };
        },
      }),
      createBucket: async (name, o = {}) => { BUCKETS.add(name); STORAGE.made.push({ name, ...o }); return { data: { name }, error: null }; },
    },
    rpc: async (fn, args) => {
      RPC.push(fn);
      const named = Object.entries(args || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
      const tbl = TABLE_FNS.has(fn);
      const out = sql(tbl ? `select coalesce(jsonb_agg(t), '[]') from public.${fn}(${named}) t` : fn === 'qt_ai_refund' || fn === 'qt_ai_ungate' || fn === 'qt_photo_fail' ? `select public.${fn}(${named}); select 'null'` : `select to_jsonb(public.${fn}(${named}))`);
      return { data: JSON.parse(out.split('\n').pop()), error: null };
    },
  };
}
