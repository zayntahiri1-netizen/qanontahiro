#!/usr/bin/env python3
"""المكتبة الخاصة لـ TAHIRO AI (v8.12؛ وv8.12.1: صور الهاتف وكلمات المعجم): مراجع فقهية (كتب وأطروحات ومقالات ودروس ونماذج أسئلة وصور صفحات) يرفعها المؤلف،
تُقرأ وتُقطَّع مقاطع يبحث فيها الخادم ليفهم TAHIRO AI ويشرح — ولا تُعرض: لا في التطبيق ولا في الموقع ولا في المستودع العام.

الاستعمال:
    python3 tools/build_doctrine.py --src <مجلد الملفات> [--src …] [--work <مجلد العمل>] [--jobs 2] [--stage plan|text|ocr|chunk|all]
المخرجات (خارج المستودع العام: المجلد private/ في ‎.gitignore، ويرفض scripts/push-to-github.sh دفع أي ملف منه):
    private/doctrine/index.json   المراجع (المعرّف والعنوان والنوع واللغة والصفحات وعدد المقاطع) — للمؤلف وحده
    private/doctrine/cNN.json     المقاطع: [{id, doc, page, lang, text}] (نحو 1200 حرف لكل مقطع)
وتحمّلها أداة النشر (الخطوة 5د) إلى qt_doc على الخادم.

المراحل (تُستأنف: ما كُتب في مجلد العمل لا يُعاد):
  plan   كل PDF وصورة في --src (ولو بلا امتداد: بأول بايتات الملف)، دون المكرر (بالبصمة)، ودون ما في مكتبتي القرارات والنصوص من قبل (SKIP)
  text   الطبقة النصية صفحةً صفحة (pdfium حرفاً حرفاً كما في tools/build_juris.py)
  ocr    tesseract (ara، ثم fra إن كانت الصفحة لاتينية): الملفات الممسوحة، والصور (بعد تدويرها حسب EXIF وتكبير الصغيرة
         وتسوية إضاءتها)، وصفحات الطبقة النصية المقلوبة أو المشوهة الترميز
  chunk  تنظيف (رؤوس الصفحات وتذييلاتها المكررة، وأرقام الصفحات، وأسطر الضجيج)، ثم مقاطع بحدود الجمل، ثم حذف الضعيف والمكرر:
         والمقطع العربي يُقبل إن كانت أغلب كلماته في معجم النصوص النظيفة (KNOWN_MIN) — فالخط اليدوي يخرجه OCR ركاماً لا يُقبل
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


MAGIC = ((b"%PDF", ".pdf"), (b"\xff\xd8\xff", ".jpg"), (b"\x89PNG", ".png"))
GENERIC_DIR = re.compile(r"^(drive-download-|new[ _]folder)", re.I)       # مجلدات التنزيل والحزم: لا معنى لها في العنوان


def file_kind(p):
    """امتداد الملف، أو نوعه من أول بايتاته إن لم يكن له امتداد معروف («المصطلحات 2 - … . ف1 ص2» صورة JPEG)"""
    ext = p.suffix.lower()
    if ext in (".pdf", ".jpg", ".jpeg", ".png"): return ext
    try: head = p.open("rb").read(8)
    except OSError: return None
    return next((e for m, e in MAGIC if head.startswith(m)), None)


# ---------------------------------------------------------------- plan
def plan(srcs, work):
    import pypdfium2 as pdfium
    docs, seen = [], set()
    files = sorted({p for s in srcs for p in pathlib.Path(s).rglob("*") if p.is_file()})
    roots = {pathlib.Path(s).resolve() for s in srcs}
    for p in files:
        ext = file_kind(p)
        if not ext: continue
        h = sha12(p)
        if h in seen or h in SKIP: continue
        seen.add(h)
        if ext == ".pdf":
            try: n = len(pdfium.PdfDocument(str(p)))
            except Exception: continue
            docs.append(dict(sha=h, doc="d" + h[:7], path=str(p), name=p.name, pages=n, img=False))
        else:
            # عنوان الصورة (للمؤلف وحده) بمجلديها الأقربين إن كان لهما معنى («أسئلة و أجوبة قانون التأمين — 3 — 2.jpg»)
            root = next((r for r in roots if r in p.resolve().parents), p.resolve().parent)
            parts = [x for x in p.resolve().relative_to(root).parts[:-1] if not GENERIC_DIR.match(x)]
            name = " — ".join(parts[-2:] + [p.name])
            docs.append(dict(sha=h, doc="m" + h[:7], path=str(p), name=name, pages=1, img=True))
    (work / "plan.json").write_text(json.dumps(docs, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"plan: {sum(not d['img'] for d in docs)} PDF و{sum(d['img'] for d in docs)} صورة")
    return docs


# ---------------------------------------------------------------- text
# حروف فارسية وأردية في ملفات Word المحولة («تحلیل»، «ھذا»): تُعاد عربية؛ وعلامات الاتجاه تُحذف
FA = str.maketrans({"ی": "ي", "ې": "ي", "ے": "ي", "ک": "ك", "ھ": "ه", "ە": "ه", "ۀ": "ه", "ۃ": "ة", "ٱ": "ا", "\ufffe": "", "\u200b": "",
                    "\u200c": "", "\u200d": "", "\u200e": "", "\u200f": "", "\u202a": "", "\u202b": "", "\u202c": "", "\u202d": "",
                    "\u202e": "", "\u2066": "", "\u2067": "", "\u2068": "", "\u2069": "", "\ufeff": ""})
ART = re.compile(r"اال|األ|اإل|اآل")     # «الا/الأ/الإ» بربطة لام-ألف مقلوبة («باالحتفاظ»، «األطراف»)


# v8.31.1: «القا�ضي»، «التقا�ضي»: خط InDesign يكتب ربطة «ضي» بحرف بلا مقابل قبلها (الدليل العملي للمسطرة المدنية 58.25)؛
# بين حرفين عربيين يُحذف فتعود الكلمة («القاضي»). وفي غير ذلك يبقى، فتعرف به page_bad الخط الذي لم يُفك ترميزه
FFFD_AR = re.compile("(?<=[\u0621-\u064A])\ufffd(?=[\u0621-\u064A])")


def fixtext(t): return BJ.norm(FFFD_AR.sub("", BJ.pres(t).translate(FA)))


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
            or (len(re.sub(r"\s", "", t)) >= 80 and ar + la < 0.3 * len(re.sub(r"[\s\d\W_]", "", t)))   # v8.18: خط بترميز خاص («ȓʆȮȆɐɦ…»)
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
def text_broken(t):
    """طبقة نصية بخط معطوب يمر من page_bad («ابؼبادئ»، «الذذنقس»، «لكككا»): أغلب كلماتها ليست في المعجم — فالـ OCR أصح منها"""
    return bool(VOCAB) and len([w for w in vtoks(t) if len(w) >= 3]) >= 60 and known_rate(t) < TEXT_MIN


def ocr_jobs(docs, work):
    jobs = []
    for d in docs:
        if d["img"]: jobs.append((d["sha"], d["path"], 0, True)); continue
        tdir = work / "text" / d["sha"]
        for i in range(d["pages"]):
            f = tdir / f"{i:05d}.txt"
            if not f.exists(): jobs.append((d["sha"], d["path"], i, False)); continue
            t = f.read_text(encoding="utf-8")
            if page_bad(t) or text_broken(t): jobs.append((d["sha"], d["path"], i, False))
    return [j for j in jobs if not (work / "ocr" / (("img-" if j[3] else "") + j[0]) / f"{j[2]:05d}.txt").exists()]


def page_png(im, upscale=False):
    """صفحة جاهزة لـ tesseract (صورة رمادية من PIL): تكبير الصغيرة إن طُلب (صور واتساب ~1280 بكسل: الحرف أصغر مما يقرؤه
    جيداً)، وتسوية الإضاءة (ظل الهاتف، والورق المائل، والمسح الرمادي الباهت): كل بكسل على خلفيته المحلية. قيست على عينة صور:
    كلمات مقروءة أكثر بنحو 15٪؛ وصفحات ممسوحة رمادية كان tesseract لا يخرج منها حرفاً صارت تُقرأ"""
    try:
        import cv2, numpy as np
    except ImportError:
        b = io.BytesIO(); im.save(b, "PNG"); return b.getvalue()
    a = np.asarray(im)
    if upscale and max(a.shape) < 1600:
        f = min(2.0, 2200 / max(a.shape)); a = cv2.resize(a, None, fx=f, fy=f, interpolation=cv2.INTER_CUBIC)
    k = max(31, (min(a.shape) // 20) | 1)
    bg = cv2.morphologyEx(a, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (k, k)))
    return cv2.imencode(".png", cv2.divide(a, bg, scale=255))[1].tobytes()


def img_png(path):
    from PIL import Image, ImageOps
    im = Image.open(path)
    try: im = ImageOps.exif_transpose(im)               # صور الهاتف: الاتجاه في EXIF
    except Exception: pass
    return page_png(im.convert("L"), upscale=True)


_PDF = {}
def _ocr_one(job_work):
    (sha, path, page, img), work = job_work
    out = pathlib.Path(work) / "ocr" / (("img-" if img else "") + sha) / f"{page:05d}.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        if img:
            png = img_png(path)
        else:
            import pypdfium2 as pdfium
            if path not in _PDF: _PDF.clear(); _PDF[path] = pdfium.PdfDocument(path)
            png = page_png(_PDF[path][page].render(scale=2.5).to_pil().convert("L"))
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
    VOCAB.clear(); VOCAB.update(build_vocab(work))
    jobs = ocr_jobs(docs, work)
    print(f"ocr: {len(jobs)} صفحة", flush=True)
    with ProcessPoolExecutor(max_workers=n) as ex:
        for k, _ in enumerate(ex.map(_ocr_one, [(j, str(work)) for j in jobs], chunksize=4), 1):
            if k % 200 == 0: print(f"  … {k}/{len(jobs)}", flush=True)


# ---------------------------------------------------------------- chunk
BIDI = dict.fromkeys(map(ord, "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff"), None)


# v8.31.1: كلمة آخرها تنوين فتح وألف («حقًا»، «واجبًا»، «أولًا») يخرجها pdfium في خط InDesign مقلوبة والتنوين بعدها منفصلاً
# («اقح ً»، «ابجاو ً»، «الوأ ً»): تُعاد إن لم تكن الكلمة كما خرجت في المعجم («المسطري ً» كلمة صحيحة تلتها تنوينة شاردة)؛
# والتنوينة الشاردة وحدها تُحذف
TAN_REV = re.compile(r"(?<![\u0621-\u064A])ا([\u0621-\u064A]{1,14}) ?\u064B(?![\u0621-\u064A])")
LONE_TAN = re.compile(r"(?<![\u0621-\u064A])\u064B")


def tan_fix(l):
    if VOCAB:
        l = TAN_REV.sub(lambda m: m.group(0) if ("ا" + m.group(1)).translate(NT) in VOCAB else m.group(1)[::-1] + "\u064Bا", l)
    return re.sub(r"[ \t]{2,}", " ", LONE_TAN.sub("", l))


def clean_line(l):
    l = unicodedata.normalize("NFKC", l).translate(BIDI).translate(FA)
    l = BJ.norm(l).strip()
    if "»" in l and "«" not in l: l = l.replace("»", "،")          # الفاصلة العربية يقرؤها OCR «»»
    return tan_fix(l).strip()


def noisy(l):
    s = re.sub(r"\s", "", l)
    if not s: return True
    letters = sum(map(len, AR_W.findall(l))) + sum(map(len, LA_W.findall(l)))
    if letters < 3: return True
    if letters / len(s) < 0.6: return True
    toks = l.split()
    if len(toks) >= 4 and sum(len(t) == 1 for t in toks) / len(toks) > 0.5: return True
    if VOCAB:                                            # سطر ركام (خط يدوي، ختم، جدول): أغلب كلماته ليست في المعجم
        ws = [w for w in vtoks(l) if len(w) >= 3]
        if len(ws) >= 4 and sum(w in VOCAB for w in ws) / len(ws) < LINE_MIN: return True
    return False


def kind_of(name, pages, img=False):
    n = name.lower()
    if img: return "pages"
    if re.search(r"أطروحة|اطروحة|these|thèse|رسالة|memoire|mémoire", n): return "thesis"
    if re.search(r"^bo_|الجريدة|note-|نظام-رواتب|loi-|^تقرير|التقرير السنوي|النشرة الإحصائية|^دوريات|مدونة الأخلاقيات", n): return "official"
    if re.search(r"نماذج|مباريات|qcm", n): return "qcm"
    if re.search(r"دليل|الدليل|guide", n): return "guide"
    return "book" if pages > 150 else "article"


# اسم ملف بلا معنى (v8.18: معرّف UUID، أو doc_12، أو أرقام): العنوان من أول صفحات المرجع نفسه
OPAQUE = re.compile(r"^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|doc[_ -]?\d+|\d+)(?:\s*\(\d+\))?\.(?:pdf|jpe?g|png)$", re.I)
HEAD_SKIP = re.compile(r"^(?:دراسات|رأي قانوني|اجتهاد حديث|المملكة المغربية|بسم الله|مقال منشور|منشور بموقع|حرر بتاريخ|تاريخ الإنجاز|"
                       r"(?:مجلة|نشرة|قضاء)\b.{0,40}عدد|العدد|من إعداد|من إنجاز|إعداد|بقلم|ذة?\s*\.|دة?\s*\.|الدكتور|الأستاذ|طالب|باحث|قاض|القاضي|رئيس|"
                       r"مستشار|نائب|وكيل|عضو|خريج|جامعة|كلية|وزارة|محكمة الاستئناف|المحكمة|رئاسة النيابة|النيابة العامة|الموضوع|موضوع|تقديم|مقدمة|"
                       r"ملخص|إهداء|شكر|فهرس|royaume|universit|facult|minist|cour d|tribunal|r[ée]alis[ée]|pr[ée]sent[ée]|magistrat|docteur)", re.I)


# رؤوس الصفحات الرسمية وإن أفسد OCR حروفها («السلكةالمغزية»، «المكيرية العامة»)، وسطر الناشر في أي موضع منه
HEAD_ANY = re.compile(r"(?:مملكة|سملكة|سلكة|مسلكة)\s?ال?مغ[رز]?[بي]?ية|ال?م[كد]يرية العامة|منشور بموقع|ملحق رئيس|cspj\.ma|www\.", re.I)


def title_from_pages(pages):
    """أول سطر أو سطرين ذوي معنى في الصفحات الثلاث الأولى، دون رؤوس المجلات والمؤسسات وأسماء المؤلفين وصفاتهم"""
    got = []
    for p in pages[:3]:
        for raw in p.split("\n"):
            l = re.sub(r"[\s\u200e\u200f]+", " ", clean_line(raw)).strip(" -–—:.،؛*\"'«»()")
            l = re.sub(r"^[\d\W_]+(?=\w)", "", l)
            if len(l) < 10 or len(l) > 160 or HEAD_SKIP.match(l) or HEAD_ANY.search(l) or noisy(l): continue
            if sum(c.isdigit() for c in l) > len(l) * 0.3 or re.search(r"\.{4,}|…{2,}", l): continue
            got.append(l)
            if len(got) == 2 or len(" ".join(got)) >= 45: return " ".join(got)[:150]
        if got: return " ".join(got)[:150]
    return ""


def title_of(name):
    t = re.sub(r"\.(pdf|jpe?g|png)$", "", name, flags=re.I)
    t = re.sub(r"Noor-Book\.com|_?\d{4,}_Foulabook\.com_?|ilovepdf_merged|-?lex(-\d)?(-final|-stamped)?$|\(\d\)", " ", t)
    return re.sub(r"[\s_-]+", " ", t).strip()[:200]


# v8.31.1: tesseract يقرأ الفاصلة العربية بعد الكلمة همزةً ملتصقة بها («البيعء»، «المقدمء»): تُعاد فاصلة إن كانت الكلمة دون الهمزة
# في المعجم وهي بها ليست فيه («جزء» و«عبء» و«القضاء» تبقى)
OCR_COMMA = re.compile(r"([\u0621-\u064A]{2,})ء(?=[\s.؛:،]|$)")


def ocr_fix(t):
    if not VOCAB: return t
    return OCR_COMMA.sub(lambda m: m.group(1) + "،" if m.group(1).translate(NT) in VOCAB and (m.group(1) + "ء").translate(NT) not in VOCAB
                         else m.group(0), t)


def doc_pages(d, work):
    """نص كل صفحة: الـ OCR إن وُجد (الممسوح، والصور، والصفحات المشوهة)، وإلا الطبقة النصية — إلا أن تكون الطبقة النصية
    أصح منه بالمعجم بوضوح (صفحة عربية نظيفة أعيد OCR لها لعلة في صفحة أخرى من الملف)"""
    out = []
    for i in range(d["pages"]):
        o = work / "ocr" / (("img-" if d["img"] else "") + d["sha"]) / f"{i:05d}.txt"
        t = work / "text" / d["sha"] / f"{i:05d}.txt"
        so = o.read_text(encoding="utf-8") if o.exists() else None
        st = t.read_text(encoding="utf-8") if t.exists() else None
        if so is not None and st is not None and VOCAB and len([w for w in vtoks(st) if len(w) >= 3]) >= 30 \
                and known_rate(st) > known_rate(so) + 0.05:
            so = None
        out.append(ocr_fix(so) if so is not None else (st or ""))
    return out


# v8.31.1: رؤوس الصفحات وتذييلاتها التي شوّه الـ OCR حروفها فلا تتطابق حرفاً حرفاً («العجلس الأعلى»، «القجلنس الأعلئ»، «المفهد العالي
# للقضاء»)، وعنوان القسم المتكرر أعلى صفحاته: تُجمع الأسطر الطرفية المتكررة بالتشابه، فما بلغ مجموعه ربع الصفحات، أو تكرر في صفحات
# متقاربة (عنوان القسم أو الفصل في أعلى صفحاته، أو في صفحة دون صفحة)، حُذف هو وأشباهه من أطراف الصفحات. ولا يُحذف عنوان مادة أو فصل ولو تكرر
KEEP_HEAD = re.compile(r"^(?:[•\-–]\s*)?(?:المادة|الفصل|المواد|الفصول|المادتان|الفصلان|art(?:icle)?s?)\b", re.I)
SKEL = re.compile(r"[^\u0621-\u064Aa-zA-Z]+")


def fuzzy_heads(lines):
    import difflib
    n = len(lines)
    occ = collections.defaultdict(set)                   # الهيكل (الحروف وحدها) ← الصفحات التي جاء في طرفها
    for pi, ls in enumerate(lines):
        for l in set(ls[:3] + ls[-3:]):
            k = SKEL.sub("", l)
            if 8 <= len(k) <= 100 and not KEEP_HEAD.match(l): occ[k].add(pi)
    freq = sorted((k for k, v in occ.items() if len(v) >= 3), key=lambda k: -len(occ[k]))[:60]
    par = {k: k for k in freq}
    def find(k):
        while par[k] != k: par[k] = par[par[k]]; k = par[k]
        return k
    sim = lambda a, b: abs(len(a) - len(b)) <= max(6, len(b) // 3) and difflib.SequenceMatcher(None, a, b).ratio() >= 0.75
    for i, a in enumerate(freq):
        for b in freq[:i]:
            if find(a) != find(b) and sim(a, b): par[find(a)] = find(b)
    groups = collections.defaultdict(list)
    for k in freq: groups[find(k)].append(k)
    heads = []
    for ks in groups.values():
        pg = set().union(*(occ[k] for k in ks))
        # في الكتب يتناوب الرأسان: عنوان القسم في صفحة وعنوان الكتاب في التي تليها، فالمتتالي هنا صفحة أو صفحتان
        adj = sum(any(p + k in pg for k in (-2, -1, 1, 2)) for p in pg) / len(pg)
        if len(pg) >= max(4, 0.25 * n) or (len(pg) >= max(6, 0.02 * n) and adj >= 0.8): heads += ks
    if not heads: return lambda l: False
    return lambda l: not KEEP_HEAD.match(l) and 8 <= len(SKEL.sub("", l)) <= 100 and any(sim(SKEL.sub("", l), h) for h in heads)


def chunk_doc(pages, size=1200):
    # رؤوس الصفحات وتذييلاتها المكررة (عنوان الأطروحة في أعلى كل صفحة…)
    edge = collections.Counter()
    lines = [[clean_line(l) for l in p.split("\n")] for p in pages]
    lines = [[l for l in ls if l] for ls in lines]
    for ls in lines:
        for l in set(ls[:2] + ls[-2:]): edge[re.sub(r"\d+", "#", l)] += 1
    rep = {k for k, c in edge.items() if len(pages) >= 8 and c >= max(4, 0.25 * len(pages))}
    head = fuzzy_heads(lines) if len(pages) >= 8 else (lambda l: False)
    paras = []                                           # (الصفحة، الفقرة)
    for pi, ls in enumerate(lines):
        buf = []
        for j, l in enumerate(ls):
            if (re.sub(r"\d+", "#", l) in rep and not KEEP_HEAD.match(l)) or re.fullmatch(r"[\W\d_]*", l) or noisy(l): continue
            if (j < 3 or j >= len(ls) - 3) and head(l): continue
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


# معجم الكلمات: صيغ الكلمات في النصوص النظيفة — القوانين والقرارات (data/corpus وdata/juris) والطبقات النصية السليمة للمراجع —
# ما تكرر ثلاث مرات فأكثر. المقطع العربي يُقبل إن كانت نسبة كلماته (ثلاثة أحرف فأكثر) التي في المعجم KNOWN_MIN فأكثر:
# النص المطبوع المقروء جيداً فوق 0,8، وما يخرجه OCR من الخط اليدوي أو الصور الرديئة ركام دون النصف
TASH = re.compile(r"[\u064B-\u0652\u0670\u0640]")
NT = str.maketrans("أإآٱىة", "اااايه")
KNOWN_MIN, LINE_MIN, TEXT_MIN = 0.65, 0.45, 0.75
VOCAB = set()


def vtoks(s): return [w.translate(NT) for w in AR_W.findall(TASH.sub("", s))]


def _strings(o):
    if isinstance(o, str): yield o
    elif isinstance(o, dict):
        for v in o.values(): yield from _strings(v)
    elif isinstance(o, list):
        for v in o: yield from _strings(v)


def build_vocab(work):
    """صيغ النصوص الرسمية (مرتين فأكثر)، وصيغ الطبقات النصية للمراجع التي تتكرر في ثلاثة مراجع مختلفة فأكثر: فالخط المعطوب في ملف
    واحد («لكككا»، «الذذنقس»، «ابؼبادئ») لا يدخل المعجم ولو تكرر فيه آلاف المرات"""
    c = collections.Counter()
    for f in sorted((ROOT / "data" / "corpus").glob("*.json")) + sorted((ROOT / "data" / "juris").rglob("*.json")):
        for x in _strings(json.loads(f.read_text(encoding="utf-8"))): c.update(vtoks(x))
    v = {w for w, k in c.items() if k >= 2 and len(w) >= 2}
    df = collections.Counter()
    for d in sorted((work / "text").iterdir()) if (work / "text").exists() else []:
        forms = set()
        for f in d.glob("*.txt"):
            t = f.read_text(encoding="utf-8")
            if not page_bad(t): forms.update(vtoks(t))
        df.update(forms)
    return v | {w for w, k in df.items() if k >= 3 and len(w) >= 2}


def known_rate(t):
    ws = [w for w in vtoks(t) if len(w) >= 3]
    return sum(w in VOCAB for w in ws) / len(ws) if ws else 0.0


def chunk_ok(t):
    ws = AR_W.findall(t); ar = sum(map(len, ws)); lw = LA_W.findall(t); la = sum(map(len, lw))
    if ar + la < 150: return None
    if ar >= la:
        g = sum(w in GOOD for w in ws)
        fwd = sum((a, b) in BIGR for a, b in zip(ws, ws[1:])); rv = sum((b, a) in BIGR for a, b in zip(ws, ws[1:]))
        return "ar" if g * 1000 / ar >= 10 and sum(w in BAD for w in ws) <= g and not (rv >= 2 and rv > fwd) \
            and (not VOCAB or known_rate(t) >= KNOWN_MIN) else None
    fr = sum(w.lower() in FR for w in lw)
    return "fr" if fr * 1000 / la >= 15 else None


def chunk_stage(docs, work, out):
    VOCAB.clear(); VOCAB.update(build_vocab(work))
    print(f"معجم: {len(VOCAB)} صيغة", flush=True)
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("c*.json"): f.unlink()
    seen, meta, rows = set(), [], []
    for d in docs:
        pages = doc_pages(d, work)
        cs = chunk_doc(pages)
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
            title = (OPAQUE.match(d["name"]) and title_from_pages(pages)) or title_of(d["name"])
            meta.append(dict(doc=d["doc"], title=title, kind=kind_of(title if OPAQUE.match(d["name"]) else d["name"], d["pages"], d["img"]),
                             lang=langs.most_common(1)[0][0], pages=d["pages"], chunks=n, sha=d["sha"]))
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
