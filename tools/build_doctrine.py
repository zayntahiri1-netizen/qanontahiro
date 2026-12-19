#!/usr/bin/env python3
"""المكتبة الخاصة لـ TAHIRO AI (v8.12): مراجع فقهية (كتب وأطروحات ومقالات ودروس ونماذج أسئلة وصور صفحات) يرفعها المؤلف،
تُقرأ وتُقطَّع مقاطع يبحث فيها الخادم ليفهم TAHIRO AI ويشرح — ولا تُعرض: لا في التطبيق ولا في الموقع ولا في المستودع العام.

الاستعمال:
    python3 tools/build_doctrine.py --src <مجلد الملفات> [--src …] [--work <مجلد العمل>] [--jobs 2] [--stage plan|text|ocr|chunk|all]
المخرجات (خارج المستودع العام: المجلد private/ في ‎.gitignore، ويرفض scripts/push-to-github.sh دفع أي ملف منه):
    private/doctrine/index.json   المراجع (المعرّف والعنوان والنوع واللغة والصفحات وعدد المقاطع) — للمؤلف وحده
    private/doctrine/cNN.json     المقاطع: [{id, doc, page, lang, text}] (نحو 1200 حرف لكل مقطع)
وتحمّلها أداة النشر (الخطوة 5د) إلى qt_doc على الخادم.

المراحل (تُستأنف: ما كُتب في مجلد العمل لا يُعاد):
  plan   كل PDF وصورة في --src، دون المكرر (بالبصمة)، ودون ما في مكتبتي القرارات والنصوص من قبل (SKIP)
  text   الطبقة النصية صفحةً صفحة (pdfium حرفاً حرفاً كما في tools/build_juris.py)
  ocr    tesseract (ara، ثم fra إن كانت الصفحة لاتينية): الملفات الممسوحة، والصور، وصفحات الطبقة النصية المقلوبة أو المشوهة الترميز
  chunk  تنظيف (رؤوس الصفحات وتذييلاتها المكررة، وأرقام الصفحات، وأسطر الضجيج)، ثم مقاطع بحدود الجمل، ثم حذف الضعيف والمكرر
"""
import argparse, collections, hashlib, io, json, os, pathlib, re, subprocess, sys, unicodedata
from concurrent.futures import ProcessPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_juris as BJ  # noqa: E402  (pdfium_pages وnorm)

OUT = ROOT / "private" / "doctrine"
# في مكتبة القرارات من قبل (مجموعات الاجتهاد)، أو في مكتبة النصوص من قبل (قوانين)، أو لا علاقة له بالقانون — بأول 12 حرفاً من sha1
SKIP = {"f1b5df155983", "f8decc7165fe", "e3840bfc482f", "8690c40a5696", "e93ea7819baf", "3d8557ad77e3", "7b73a856ba2f", "f2cae615323f",
        "5691e60a82c5", "2c8de79519f6", "77b921a5402d", "6b13ef4d5da0", "4495ddf78b08", "c277275c36d1", "4266127a9727"}
GOOD = {"في", "من", "على", "أن", "التي", "الذي", "إلى", "عن", "هذا", "هذه", "كما", "لا", "ما", "مع", "بين", "كان", "وفي", "أو"}
BAD = {w[::-1] for w in GOOD if len(w) > 1}
FR = {"le", "la", "les", "de", "des", "et", "du", "en", "un", "une", "est", "pour", "dans", "que", "qui", "par", "sur", "au", "aux", "à",
      "the", "of", "and"}
AR_W = re.compile(r"[\u0621-\u064A]+")
LA_W = re.compile(r"[A-Za-zÀ-ÿ]+")


def sha12(p): return hashlib.sha1(pathlib.Path(p).read_bytes()).hexdigest()[:12]


# ---------------------------------------------------------------- plan
def plan(srcs, work):
    import pypdfium2 as pdfium
    docs, seen = [], set()
    files = sorted({p for s in srcs for p in pathlib.Path(s).rglob("*") if p.is_file()})
    for p in files:
        ext = p.suffix.lower()
        if ext not in (".pdf", ".jpg", ".jpeg", ".png"): continue
        h = sha12(p)
        if h in seen or h in SKIP: continue
        seen.add(h)
        if ext == ".pdf":
            try: n = len(pdfium.PdfDocument(str(p)))
            except Exception: continue
            docs.append(dict(sha=h, doc="d" + h[:7], path=str(p), name=p.name, pages=n, img=False))
        else:
            docs.append(dict(sha=h, doc="m" + h[:7], path=str(p), name=p.name, pages=1, img=True))
    (work / "plan.json").write_text(json.dumps(docs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"plan: {sum(not d['img'] for d in docs)} PDF و{sum(d['img'] for d in docs)} صورة")
    return docs


# ---------------------------------------------------------------- text
# حروف فارسية وأردية في ملفات Word المحولة («تحلیل»، «ھذا»): تُعاد عربية؛ وعلامات الاتجاه تُحذف
FA = str.maketrans({"ی": "ي", "ې": "ي", "ے": "ي", "ک": "ك", "ھ": "ه", "ە": "ه", "ۀ": "ه", "ۃ": "ة", "ٱ": "ا", "\ufffe": "", "\u200b": "",
                    "\u200c": "", "\u200d": "", "\u200e": "", "\u200f": "", "\u202a": "", "\u202b": "", "\u202c": "", "\u202d": "",
                    "\u202e": "", "\u2066": "", "\u2067": "", "\u2068": "", "\u2069": "", "\ufeff": ""})
ART = re.compile(r"اال|األ|اإل|اآل")     # «الا/الأ/الإ» بربطة لام-ألف مقلوبة («باالحتفاظ»، «األطراف»)


def fixtext(t): return BJ.norm(BJ.pres(t).translate(FA))


def quality(t):
    """جودة نص الصفحة: كلمات الربط الشائعة، ناقص الحروف المفردة («ا لما د ة»)، والربطات المقلوبة، والحروف بلا مقابل"""
    ws = AR_W.findall(t)
    if len(ws) < 40: return None
    n = len(ws)
    good = sum(w in GOOD for w in ws) * 1000 / n
    single = sum(w in ("ا", "د", "ذ", "ر", "ز", "ة", "ى") for w in ws) * 1000 / n
    art = sum(bool(ART.search(w)) for w in ws) * 1000 / n
    bad = t.count("\ufffd") * 1000 / max(1, len(t))
    return good - 0.5 * single - 3 * art - 20 * bad


def page_bad(t):
    ws = AR_W.findall(t); ar = sum(map(len, ws)); lw = LA_W.findall(t); la = sum(map(len, lw))
    g = sum(w in GOOD for w in ws); b = sum(w in BAD for w in ws); fr = sum(w.lower() in FR for w in lw)
    return (len(re.sub(r"\s", "", t)) < 80 or (ar >= 300 and (g * 1000 / ar < 8 or (b > g and b >= 3)))
            or (la >= 300 and ar < la and fr * 1000 / la < 12)
            or t.count("\ufffd") > max(3, len(t) // 400)                      # حروف بلا مقابل (خط لم يُفك ترميزه)
            or (len(ws) >= 60 and sum(bool(ART.search(w)) for w in ws) * 1000 / len(ws) > 25))


def pdftotext_pages(path):
    t = subprocess.run(["pdftotext", "-enc", "UTF-8", str(path), "-"], capture_output=True, text=True).stdout
    return t.split("\f")


def best_method(path, n):
    """أحسن طريقة استخراج للملف على صفحات عينة: pdfium بعتبتي مسافة، أو pdftotext"""
    import pypdfium2 as pdfium
    sample = sorted({n // 4, n // 2, (3 * n) // 4} & set(range(n)))
    if not sample: return "pdfium"
    src = pdfium.PdfDocument(str(path)); one = pdfium.PdfDocument.new(); one.import_pages(src, sample)
    tmp = pathlib.Path(os.environ.get("TMPDIR", "/tmp")) / f"qt-doctrine-{os.getpid()}.pdf"; one.save(str(tmp))
    try:
        cand = {"pdfium": BJ.pdfium_pages(tmp, 0, 0.22), "pdfium45": BJ.pdfium_pages(tmp, 0, 0.45), "pdftotext": pdftotext_pages(tmp)}
    finally:
        tmp.unlink(missing_ok=True)
    score = {}
    for m, pages in cand.items():
        qs = [q for q in (quality(fixtext(p)) for p in pages) if q is not None]
        score[m] = sum(qs) / len(qs) if qs else -1e9
    return max(score, key=score.get)


def text_stage(docs, work, redo=False):
    for d in docs:
        if d["img"]: continue
        out = work / "text" / d["sha"]
        if (out / "done").exists() and not redo: continue
        out.mkdir(parents=True, exist_ok=True)
        try:
            m = best_method(d["path"], d["pages"])
            pages = pdftotext_pages(d["path"]) if m == "pdftotext" else BJ.pdfium_pages(d["path"], 0, 0.45 if m == "pdfium45" else 0.22)
        except Exception as e: print("✗", d["name"], e); continue
        for f in out.glob("*.txt"): f.unlink()
        for i, p in enumerate(pages[:d["pages"]]): (out / f"{i:05d}.txt").write_text(fixtext(p), encoding="utf-8")
        (out / "done").write_text(m)
        print(f"text: {m:9} {d['name'][:70]} ({len(pages)} ص)", flush=True)


# ---------------------------------------------------------------- ocr
def ocr_jobs(docs, work):
    jobs = []
    for d in docs:
        if d["img"]: jobs.append((d["sha"], d["path"], 0, True)); continue
        tdir = work / "text" / d["sha"]
        for i in range(d["pages"]):
            f = tdir / f"{i:05d}.txt"
            if not f.exists() or page_bad(f.read_text(encoding="utf-8")): jobs.append((d["sha"], d["path"], i, False))
    return [j for j in jobs if not (work / "ocr" / (("img-" if j[3] else "") + j[0]) / f"{j[2]:05d}.txt").exists()]


_PDF = {}
def _ocr_one(job_work):
    (sha, path, page, img), work = job_work
    out = pathlib.Path(work) / "ocr" / (("img-" if img else "") + sha) / f"{page:05d}.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        if img:
            from PIL import Image
            im = Image.open(path).convert("L")
        else:
            import pypdfium2 as pdfium
            if path not in _PDF: _PDF.clear(); _PDF[path] = pdfium.PdfDocument(path)
            im = _PDF[path][page].render(scale=2.5).to_pil().convert("L")
        b = io.BytesIO(); im.save(b, "PNG"); png = b.getvalue()
        run = lambda lang: subprocess.run(["tesseract", "stdin", "stdout", "-l", lang, "--psm", "3"], input=png,
                                          capture_output=True, timeout=300).stdout.decode("utf-8", "replace")
        t = run("ara")
        ar = sum("\u0600" <= c <= "\u06ff" for c in t); la = sum(c.isascii() and c.isalpha() for c in t)
        if la > 200 and ar < la * 0.4:
            t2 = run("fra")
            if sum(c.isascii() and c.isalpha() for c in t2) > ar: t = t2
    except Exception as e:
        print("✗ ocr", path, page, e, file=sys.stderr); t = ""
    tmp = out.with_suffix(".tmp"); tmp.write_text(t, encoding="utf-8"); tmp.rename(out)
    return 1


def ocr_stage(docs, work, n):
    jobs = ocr_jobs(docs, work)
    print(f"ocr: {len(jobs)} صفحة", flush=True)
    with ProcessPoolExecutor(max_workers=n) as ex:
        for k, _ in enumerate(ex.map(_ocr_one, [(j, str(work)) for j in jobs], chunksize=4), 1):
            if k % 200 == 0: print(f"  … {k}/{len(jobs)}", flush=True)


# ---------------------------------------------------------------- chunk
BIDI = dict.fromkeys(map(ord, "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff"), None)


def clean_line(l):
    l = unicodedata.normalize("NFKC", l).translate(BIDI).translate(FA)
    l = BJ.norm(l).strip()
    if "»" in l and "«" not in l: l = l.replace("»", "،")          # الفاصلة العربية يقرؤها OCR «»»
    return l


def noisy(l):
    s = re.sub(r"\s", "", l)
    if not s: return True
    letters = sum(map(len, AR_W.findall(l))) + sum(map(len, LA_W.findall(l)))
    if letters < 3: return True
    if letters / len(s) < 0.6: return True
    toks = l.split()
    return len(toks) >= 4 and sum(len(t) == 1 for t in toks) / len(toks) > 0.5


def kind_of(name, pages):
    n = name.lower()
    if re.search(r"أطروحة|اطروحة|these|thèse|رسالة|memoire|mémoire", n): return "thesis"
    if re.search(r"^bo_|الجريدة|note-|نظام-رواتب|loi-", n): return "official"
    if re.search(r"نماذج|مباريات|qcm", n): return "qcm"
    if re.search(r"دليل|الدليل|guide", n): return "guide"
    if n.endswith((".jpg", ".jpeg", ".png")): return "pages"
    return "book" if pages > 150 else "article"


def title_of(name):
    t = re.sub(r"\.(pdf|jpe?g|png)$", "", name, flags=re.I)
    t = re.sub(r"Noor-Book\.com|_?\d{4,}_Foulabook\.com_?|ilovepdf_merged|-?lex(-\d)?(-final|-stamped)?$|\(\d\)", " ", t)
    return re.sub(r"[\s_-]+", " ", t).strip()[:200]


def doc_pages(d, work):
    """نص كل صفحة: الـ OCR إن وُجد (الممسوح، والصور، والصفحات المشوهة)، وإلا الطبقة النصية"""
    out = []
    for i in range(d["pages"]):
        o = work / "ocr" / (("img-" if d["img"] else "") + d["sha"]) / f"{i:05d}.txt"
        t = work / "text" / d["sha"] / f"{i:05d}.txt"
        s = o.read_text(encoding="utf-8") if o.exists() else (t.read_text(encoding="utf-8") if t.exists() else "")
        out.append(s)
    return out


def chunk_doc(pages, size=1200):
    # رؤوس الصفحات وتذييلاتها المكررة (عنوان الأطروحة في أعلى كل صفحة…)
    edge = collections.Counter()
    lines = [[clean_line(l) for l in p.split("\n")] for p in pages]
    lines = [[l for l in ls if l] for ls in lines]
    for ls in lines:
        for l in set(ls[:2] + ls[-2:]): edge[re.sub(r"\d+", "#", l)] += 1
    rep = {k for k, c in edge.items() if len(pages) >= 8 and c >= max(4, 0.25 * len(pages))}
    paras = []                                           # (الصفحة، الفقرة)
    for pi, ls in enumerate(lines):
        buf = []
        for l in ls:
            if re.sub(r"\d+", "#", l) in rep or re.fullmatch(r"[\W\d_]*", l) or noisy(l): continue
            buf.append(l)
            if re.search(r"[.:؟?!؛]\s*$", l) or len(l) < 40:
                paras.append((pi, " ".join(buf))); buf = []
        if buf: paras.append((pi, " ".join(buf)))
    chunks, cur, cp = [], "", None
    for pi, p in paras:
        for s in re.split(r"(?<=[.؟?!؛])\s+", p):
            if cur and len(cur) + len(s) + 1 > size:
                chunks.append((cp, cur.strip())); cur, cp = "", None
            if cp is None: cp = pi
            cur += (" " if cur else "") + s
            while len(cur) > size * 1.6:                 # جملة طويلة جداً (OCR بلا ترقيم): تُقطع عند مسافة
                k = cur.rfind(" ", 0, size)
                chunks.append((cp, cur[:k].strip())); cur = cur[k:].strip()
    if cur.strip(): chunks.append((cp, cur.strip()))
    return chunks


# أزواج كلمات شائعة: إن غلب مقلوبها («خلال من») فترتيب الكلمات في السطر معكوس (نص بصري)، فلا يُقبل المقطع
BIGR = {("من", "خلال"), ("على", "أن"), ("إلى", "أن"), ("في", "هذا"), ("في", "حين"), ("عن", "طريق"), ("من", "أجل"), ("أن", "يكون"), ("لا", "يمكن"),
        ("يمكن", "أن"), ("كما", "أن"), ("حيث", "أن"), ("حيث", "إن"), ("في", "إطار"), ("فيما", "يخص"), ("بناء", "على"), ("بالإضافة", "إلى"),
        ("في", "حالة"), ("من", "طرف"), ("على", "مستوى")}


def chunk_ok(t):
    ws = AR_W.findall(t); ar = sum(map(len, ws)); lw = LA_W.findall(t); la = sum(map(len, lw))
    if ar + la < 150: return None
    if ar >= la:
        g = sum(w in GOOD for w in ws)
        fwd = sum((a, b) in BIGR for a, b in zip(ws, ws[1:])); rv = sum((b, a) in BIGR for a, b in zip(ws, ws[1:]))
        return "ar" if g * 1000 / ar >= 10 and sum(w in BAD for w in ws) <= g and not (rv >= 2 and rv > fwd) else None
    fr = sum(w.lower() in FR for w in lw)
    return "fr" if fr * 1000 / la >= 15 else None


def chunk_stage(docs, work, out):
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("c*.json"): f.unlink()
    seen, meta, rows = set(), [], []
    for d in docs:
        cs = chunk_doc(doc_pages(d, work))
        n = 0
        for page, t in cs:
            lang = chunk_ok(t)
            if not lang: continue
            h = hashlib.sha1(re.sub(r"[\W\d_]+", "", t).encode()).hexdigest()
            if h in seen: continue
            seen.add(h); n += 1
            rows.append(dict(id=f"{d['doc']}-{n:05d}", doc=d["doc"], page=(page or 0) + 1, lang=lang, text=t))
        if n:
            langs = collections.Counter(r["lang"] for r in rows[-n:])
            meta.append(dict(doc=d["doc"], title=title_of(d["name"]), kind=kind_of(d["name"], d["pages"]), lang=langs.most_common(1)[0][0],
                             pages=d["pages"], chunks=n, sha=d["sha"]))
    part, size, k = [], 0, 0
    for r in rows:
        part.append(r); size += len(r["text"].encode())
        if size > 2_000_000:
            (out / f"c{k:02d}.json").write_text(json.dumps(part, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"); part, size, k = [], 0, k + 1
    if part: (out / f"c{k:02d}.json").write_text(json.dumps(part, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"); k += 1
    idx = dict(version=1, total=len(rows), files=k, docs=meta,
               kinds=dict(collections.Counter(m["kind"] for m in meta)), chars=sum(len(r["text"]) for r in rows))
    (out / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "README.txt").write_text("المكتبة الخاصة لـ TAHIRO AI: يقرؤها الخادم وحده (qt_doc)، ولا تُنشر في المستودع العام ولا في التطبيق.\n"
                                    "تُرفع بالخطوة 5د من tools/deploy-cloud.mjs. لا تدفع هذا المجلد إلى GitHub.\n", encoding="utf-8")
    print(f"✓ {len(rows)} مقطعاً من {len(meta)} مرجعاً ({idx['chars'] // 1000} ألف حرف) في {out}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", action="append", default=[])
    ap.add_argument("--work", default=str(ROOT / "private" / "work"))
    ap.add_argument("--out", default=str(OUT))
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 2)))
    ap.add_argument("--stage", default="all", choices=["plan", "text", "ocr", "chunk", "all"])
    ap.add_argument("--redo", action="store_true", help="أعد استخراج الطبقة النصية ولو استُخرجت من قبل")
    a = ap.parse_args()
    work = pathlib.Path(a.work); work.mkdir(parents=True, exist_ok=True)
    docs = plan(a.src, work) if a.stage in ("plan", "all") or not (work / "plan.json").exists() \
        else json.loads((work / "plan.json").read_text(encoding="utf-8"))
    if a.stage in ("text", "all"): text_stage(docs, work, a.redo)
    if a.stage in ("ocr", "all"): ocr_stage(docs, work, a.jobs)
    if a.stage in ("chunk", "all"): chunk_stage(docs, work, pathlib.Path(a.out))


if __name__ == "__main__":
    main()
