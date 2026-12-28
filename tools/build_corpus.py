#!/usr/bin/env python3
"""مكتبة النصوص القانونية لـ«المساعد»: من ملفات القوانين التي رفعها المؤلف إلى مواد مرقّمة نظيفة.

الاستعمال:  python3 tools/build_corpus.py [--only slug,...] [--report]
المخرجات:   data/corpus/<slug>.json  (قانون واحد في كل ملف: بياناته ومواده)
            data/corpus/index.json   (فهرس القوانين وإحصاءاتها وسبب استبعاد ما استُبعد)

لماذا حرفاً حرفاً (pdfminer) مع ترتيب يدوي؟
  • pdftotext يقلب ترتيب حروف الأربطة العربية (لم ← مل، لح ← حل…) فيكتب «املحكمة» بدل «المحكمة».
  • pypdf يقرأ الحروف صحيحة، لكنه قد يُلحق مقطعاً بموضع مقطع آخر فيضطرب ترتيب السطر.
  فنأخذ كل حرف بموضعه، ونجمع الأسطر بخط القاعدة، ونرتب السطر من اليمين إلى اليسار، والأرقام واللاتينية من اليسار إلى اليمين
  (وعموداً بعد عمود في الجريدة الرسمية).
لا يدخل المكتبة نص لم يجتز الفحوص: نسبة الكلمات السليمة، وتسلسل الأرقام، وتغطية المواد التي يستشهد بها بنك الأسئلة.
"""
import json, re, sys, pathlib, unicodedata, collections, subprocess, hashlib, argparse, statistics

ROOT = pathlib.Path(__file__).resolve().parent.parent
UP = pathlib.Path("/mnt/user-data/uploads")
AT = next(iter(sorted(pathlib.Path("/mnt/user-data/attachments").glob("*/"))), pathlib.Path("/nonexistent"))
TXT = ROOT / "txt"
OUT = ROOT / "data" / "corpus"
# v8.4 — نصوص رسمية مدققة يدوياً (data/texts/): قانون نُقل من صور الجريدة الرسمية وقوبل بها كلمة كلمة («json»)،
# أو مواد غيّرها قانون لاحق نصه بين أيدينا، تُدمج في القانون بعد استخراجه («patch»). تُلتزم في المستودع لأنها مصدر لا مخرَج.
TEXTS = ROOT / "data" / "texts"

BIDI = dict.fromkeys(map(ord, "​‌‍‎‏‪‫‬‭‮"
                              "⁦⁧⁨⁩﻿­ـ"))
AR = re.compile(r"[؀-ۿ]")
DIG = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
TASHKEEL = re.compile(r"[ً-ْٰ]")


# v8.13 — ملفات داخل حزمة مرفوعة («New_folder__5_.zip»): تُفك في مجلد، ويُذكر في QT_CORPUS_SRC (مجلدات بينها «:»)، ويُبحث فيه بالاسم
SRC_DIRS = [pathlib.Path(x) for x in __import__("os").environ.get("QT_CORPUS_SRC", "").split(":") if x]


def find(name, sha=None):
    """ملف مرفوع بالاسم (المرفقات تبدأ ببادئة عشوائية)، أو في مجلد حزمة مفكوكة (QT_CORPUS_SRC).
    sha (v8.14): بادئة بصمة sha256 للملف المقصود، حين يحمل ملفان مختلفان الاسم نفسه في دفعتين
    («مدونة السير على الطرق.pdf» في حزمة v8.13 ونشرة المجلس الأعلى للسلطة القضائية في حزمة v8.14)."""
    if sha:
        hits = [UP / name, *(sorted(AT.glob("*" + name)) if AT.exists() else []),
                *(q for d in SRC_DIRS for q in sorted(d.rglob("*")) if q.name == name)]
        return next((q for q in hits if q.is_file() and hashlib.sha256(q.read_bytes()).hexdigest().startswith(sha)), None)
    for base in (UP, AT):
        p = base / name
        if p.exists():
            return p
    hits = sorted(AT.glob("*" + name)) if AT.exists() else []
    if hits:
        return hits[0]
    for d in SRC_DIRS:
        hits = sorted(q for q in d.rglob("*") if q.name == name)
        if hits:
            return hits[0]
    return None


# ---------------------------------------------------------------- الاستخراج
TASHKEEL_CH = set(chr(c) for c in range(0x064B, 0x0660)) | {"\u0670"}


def pdf_glyphs(path, first=0, last=None):
    """حروف كل صفحة واحداً واحداً بموضعه كما يرسمه الملف (pdfminer): (خط القاعدة، يسار، يمين، الحجم، النص، عريض؟).
    الحرف المركّب (لام ألف، لام ميم…) يبقى نصه كما في خريطة الخط، فلا تنقلب حروفه كما في pdftotext."""
    from pdfminer.high_level import extract_pages
    from pdfminer.layout import LTChar
    import pypdf
    total = len(pypdf.PdfReader(str(path)).pages)
    nums = list(range(first, min(total, last) if last else total))
    pages = []
    for page in extract_pages(str(path), page_numbers=nums, laparams=None):
        gl, stack = [], [page]
        while stack:
            o = stack.pop()
            if isinstance(o, LTChar):
                t = o.get_text()
                if t.startswith("(cid:"):
                    t = "\ufffd"
                t = "".join(ch for ch in t if ch not in TASHKEEL_CH and ch != "\u0640")
                if t:
                    fn = o.fontname or ""
                    if isinstance(fn, bytes):                     # اسم خط بلا ترميز في بعض الملفات (v8.13)
                        fn = fn.decode("latin-1", "replace")
                    bold = bool(re.search(r"bold|black|heavy|demi", fn, re.I))
                    gl.append((o.matrix[5], o.x0, o.x1, o.size or 10, t, bold, fn))
            elif hasattr(o, "__iter__"):
                stack.extend(o)
        pages.append((float(page.width), gl))
    return pages


def _kind(t):
    if re.fullmatch(r"[A-Za-z]+", t):
        return "L"
    if re.fullmatch(r"[0-9]+", t):
        return "D"
    if t in ("-", "–", ".", "/", ",", ":", "+", "٫"):     # «1٫5» (الفاصلة العشرية العربية) عدد واحد يُقرأ من اليسار
        return "S"
    if t in ("%", "°", "٪"):
        return "E"
    if not t.strip():
        return "W"
    return "R" if AR.search(t) else "N"


def fix_ltr(items):
    """الحروف مرتبة من اليمين إلى اليسار؛ الأرقام والعبارات اللاتينية تُقرأ من اليسار إلى اليمين (خوارزمية الاتجاه في يونيكود):
    «383-8» رقم واحد، و«106 - 2» رقمان بينهما فاصل يتبع اتجاه السطر، و«Code de commerce» عبارة واحدة."""
    ks = [_kind(t) for t in items]
    out, i, n = [], 0, len(items)
    while i < n:
        if ks[i] in "LD" or (ks[i] == "E" and i + 1 < n and ks[i + 1] == "D"):
            j, latin = i, ks[i] == "L"
            while j + 1 < n:
                nk = ks[j + 1]
                if nk in "LD":
                    latin |= nk == "L"
                    j += 1
                elif nk in "SE" and j + 2 < n and ks[j + 2] in "LD":
                    j += 2
                    latin |= ks[j] == "L"
                elif nk == "E":
                    j += 1
                elif latin and nk in "WNS":
                    m = j + 1
                    while m < n and ks[m] in "WNS":
                        m += 1
                    if m < n and ks[m] == "L":
                        j = m
                    else:
                        break
                else:
                    break
            out.extend(reversed(items[i:j + 1]))
            i = j + 1
        else:
            out.append(items[i])
            i += 1
    return out


def glyph_line(gs, gap=0.15, olap=False):
    """سطر واحد: الحروف من اليمين إلى اليسار بمراكزها، ومسافة حيث يتسع الفراغ بين حرفين.
    gap: الفراغ (نسبةً إلى حجم الخط) الذي يُعد مسافة؛ يُرفع لملف يرسم المسافات حروفاً ويباعد بين حروف الكلمة للتسوية (ج.ر. 5404).
    olap: حرف المسافة المرسوم فوق حرف من الكلمة (نشرات Word لبوابة عدالة: «لد نهم» والمسافة فوق النون) ليس مسافة."""
    gs = sorted(gs, key=lambda g: -(g[1] + g[2]) / 2)
    if olap:                                    # بين حرفين عربيين ويغطيه أحدهما: داخل الكلمة
        ar = lambda g: "\u0621" <= g[4][:1] <= "\u064a"
        cover = lambda g, h: min(g[2], h[2]) - max(g[1], h[1]) > 0.5 * max(g[2] - g[1], 0.01)
        gs = [g for k, g in enumerate(gs) if not (g[4] == " " and 0 < k < len(gs) - 1 and ar(gs[k - 1]) and ar(gs[k + 1])
                                                    and (cover(g, gs[k - 1]) or cover(g, gs[k + 1])))]
    items, prev = [], None
    for y, x0, x1, size, t, *_ in gs:
        if prev is not None and prev[1] - x1 > gap * size and items and items[-1] != " " and t != " ":
            items.append(" ")
        items.append(t)
        prev = (y, x0, x1, size, t)
    return "".join(fix_ltr(items))


def dedupe(gl):
    """الخط العريض المصطنع: الحرف نفسه مرسوم مرات بإزاحة صغيرة («ااااللللممممحححح…»)؛ نُبقي نسخة واحدة."""
    seen, out = {}, []
    for r in sorted(gl, key=lambda r: (r[0], r[1])):
        y, x0, x1, size, t = r[:5]
        tol = max(0.6, 0.12 * size)
        dup = False
        for ky in (int(y) - 1, int(y), int(y) + 1):
            for px in seen.get((t, ky), ()):
                if abs(px - x0) < tol:
                    dup = True
                    break
            if dup:
                break
        if not dup:
            seen.setdefault((t, int(y)), []).append(x0)
            out.append(r)
    return out


BOLD = "\u0001"          # بادئة السطر العريض (عناوين)؛ تُنزع قبل كتابة النص
NOTE = re.compile(r"⟦(\d+):(\d+)⟧")   # موضع رقم حاشية في السطر: ⟦الصفحة:الرقم⟧


def assemble(pages, cols=False, arcol=False, small=None, gap=0.15, olap=False, small_heads=False):
    """الأسطر بخط القاعدة (فالحرف النازل كالراء لا يشذ عن سطره).
    ما صغر خطه عن المتن بوضوح حواشٍ: الرقم المرفوع يصير علامة ⟦ص:ر⟧ في السطر الذي يليه، ونص الحاشية يُحفظ في notes
    (فيعرف «المساعد» أن المادة نُسخت أو غُيّرت ولا يختلط ذلك بنص القانون)."""
    out = []
    for W, gl in pages:
        groups = [gl]
        if cols and gl:
            mid = W / 2
            right = [g for g in gl if (g[1] + g[2]) / 2 >= mid]
            left = [g for g in gl if (g[1] + g[2]) / 2 < mid]
            if len(right) > 40 and len(left) > 40:
                groups = [right, left]          # الجريدة الرسمية: العمود الأيمن أولاً ثم الأيسر
                if arcol:                       # نشرة بلغتين متقابلتين: نأخذ العمود العربي وحده (يتبدل موضعه من صفحة إلى أخرى)
                    share = lambda gg: sum(1 for x in gg if AR.search(x[4])) / max(1, len(gg))
                    groups = [max(groups, key=share)]
        lines = []
        for g in groups:
            g = dedupe(g)
            g = sorted(g, key=lambda r: -r[0])
            cur, base = [], None
            rows = []
            for r in g:
                if cur and abs(r[0] - base) > max(1.2, 0.25 * r[3]):
                    rows.append(cur)
                    cur = []
                if not cur:
                    base = r[0]
                cur.append(r)
            if cur:
                rows.append(cur)
            for row in rows:
                sz = statistics.median(r[3] for r in row)
                bold = sum(1 for r in row if len(r) > 5 and r[5]) > 0.6 * len(row)
                lines.append((glyph_line(row, gap, olap), sz, bold))
        out.append(lines)
    # حجم خط المتن: الأكثر حروفاً في الملف كله؛ وما صغر عنه بوضوح حواشي الناشر وتعاليقه (لا من نص القانون)
    sizes = collections.Counter()
    for p in out:
        for t, sz, _ in p:
            sizes[round(sz * 2) / 2] += len(t.strip())
    body = sizes.most_common(1)[0][0] if sizes else 0
    small_opt, small = small, sum(len(t.strip()) for p in out for t, sz, _ in p if sz < body * 0.88)
    # small=False: لا حواشي بالخط الصغير في هذا الملف (مدونة التأمينات: الملاحظة المائلة «(غيرت…)» تلي عنوان المادة في سطره،
    # فلو عُدّ السطر حاشية لضاع العنوان معها)
    # small=True: حواشٍ كثيرة تتجاوز الثلث (17.97 المحين: تحت كل مادة تقريباً نص مادة المرسوم التطبيقي بالخط الصغير)
    use_small = bool(body) and small_opt is not False and (small_opt is True or small < 0.3 * sum(sizes.values()))
    bold_share = sum(len(t) for p in out for t, _, b in p if b) / max(1, sum(len(t) for p in out for t, _, _ in p))
    notes, res = {}, []
    for pi, p in enumerate(out):
        kept, marks, cur = [], [], None
        for t, sz, b in p:
            # small_heads (v8.14): عنوان مادة وحده بخط أصغر من المتن (عناوين مواد عدّلها المحين في نشرات المجلس الأعلى للسلطة القضائية)
            # عنوانٌ لا حاشية
            if use_small and sz < body * 0.88 and small_heads and len(t.strip()) < 30 \
                    and re.fullmatch(r"(?:ال)?(?:مادة|فصل)\s+\d{1,3}(?:\s*[-.]\s*\d{1,2})?(?:\s+مكرر(?:ة)?)?", fix_heading_word(norm_line(t))):
                kept.append((BOLD if b and bold_share < 0.5 else "") + t)
                continue
            if use_small and sz < body * 0.88:
                m = re.fullmatch(r"\s*\(?(\d{1,4})\)?\s*", t)
                if m:                                              # رقم حاشية مرفوع: علامة في السطر التالي
                    marks.append(int(m.group(1)))
                    continue
                m = re.match(r"^\s*\(?(\d{1,4})\)?\s*[-–.]\s*(.+)$", t)
                if m:
                    cur = (pi, int(m.group(1)))
                    notes[cur] = m.group(2).strip()
                elif cur and t.strip():
                    notes[cur] += " " + t.strip()
                continue
            if marks and t.strip():
                t = t.rstrip() + " " + " ".join(f"⟦{pi}:{n}⟧" for n in marks)
                marks = []
            kept.append((BOLD if b and bold_share < 0.5 else "") + t)
        if marks and kept:
            kept[-1] = kept[-1].rstrip() + " " + " ".join(f"⟦{pi}:{n}⟧" for n in marks)
        res.append(kept)
    out = res
    # الأقواس: بعض الملفات تسمّي الحرف المعكوس باسم شكله، فيأتي «)نص(»؛ نقلبها إن غلب ذلك على الملف
    flat = [l for p in out for l in p]
    rev = sum(1 for l in flat if re.search(r"^[^()]*\)[^()]*\([^()]*$", l))
    ok = sum(1 for l in flat if re.search(r"^[^()]*\([^()]*\)[^()]*$", l))
    if rev > ok:
        tr = str.maketrans("()[]{}«»", ")(][}{»«")
        out = [[l.translate(tr) for l in p] for p in out]
        notes = {k: v.translate(tr) for k, v in notes.items()}
    notes = {k: norm_line(v) for k, v in notes.items()}
    return out, notes


def pdftotext_pages(path):
    raw = subprocess.run(["pdftotext", str(path), "-"], capture_output=True, text=True).stdout
    return [p.split("\n") for p in raw.split("\f")]


def txt_pages(path):
    t = path.read_text(encoding="utf-8", errors="replace")
    return [p.split("\n") for p in t.split("\f")]


FARSI = str.maketrans({"ھ": "ه", "ہ": "ه", "ی": "ي", "ې": "ي", "ک": "ك", "ٱ": "ا", "ۀ": "ة"})


SYMFONT = re.compile(r"[\u00C0-\u00FF\u0152-\u0178\u0192\u02C6-\u02DC\u2020-\u2030\u2039\u203A\u0080-\u009F]")


def norm_line(s):
    s = unicodedata.normalize("NFKC", s).translate(BIDI).translate(DIG).translate(FARSI)
    s = s.replace("\u2212", "-")
    s = re.sub(r"^[\s\uf000-\uf0ff]*[\uf000-\uf0ff]\s*", "- ", s)          # نقطة تعداد بخط رمزي
    s = re.sub(r"[\uf000-\uf0ff]", "", s)
    s = re.sub(r"(?<=[\u0600-\u06FF])[{}]+|[{}]+(?=[\u0600-\u06FF])", "", s)   # «يتع{{{ين» ← «يتعين»
    if "(" in s and ")" not in s and len(re.findall(r"(?<=[\u0600-\u06FF])\((?=[\u0600-\u06FF])", s)) >= 2:
        s = re.sub(r"(?<=[\u0600-\u06FF])\((?=[\u0600-\u06FF])", " ", s)
    letters = len(re.findall(r"[^\W\d_]", s))
    if len(SYMFONT.findall(s)) >= 3 and len(AR.findall(s)) < 0.5 * max(1, letters):
        return ""                                                          # سطر بخط رمزي لا مقابل عربياً لحروفه
    s = re.sub(r"[ \t ]+", " ", s).strip()
    s = re.sub(r"^([.:،؛,])\s+(.+)$", r"\2\1", s)           # علامة الوقف التي انتقلت إلى أول السطر
    s = re.sub(r"\s+([.:،؛,!؟)])", r"\1", s)
    s = re.sub(r"([(])\s+", r"\1", s)
    return s


FOOT = re.compile(r"^\(?\d{1,3}\)?\s*[-–]\s*(?:تم|تمت|انظر|أنظر|قارن|غير|غيرت|تغيير|نسخ|نسخت|أضيف|أضيفت|اضيف|ألغي|ألغيت|حذف|وردت|ورد|يراجع|راجع|"
                  r"راجعوا|صدر|الصيغة|النص|في النص|هكذا|كذا|المقصود|يقصد|أصبح|أصبحت|تمم|تممت|عدل|عدلت|عوض|عوضت)\b")
TOC = re.compile(r"\.{6,}|…{3,}|(?:\. ){5,}")


def fix_heading_word(l):
    l = re.sub(r"^ا\s?ل\s?م\s?ا\s?د\s?ة(?=\s|$)", "المادة", l)
    l = re.sub(r"^امل\s?ادة(?=\s|$)", "المادة", l)
    l = re.sub(r"^ا\s?ل\s?ف\s?ص\s?ل(?=\s|$)", "الفصل", l)
    l = re.sub(r"^(المادة|الفصل)\s+ال\s?(?:ا|أ)?\s?ول(ى)?(?=\s|$|[:.])", lambda m: m.group(1) + (" الأولى" if m.group(2) else " الأول"), l)
    return l


def clean_pages(pages, drop=(), foot=None, keep=None):
    """يحذف أرقام الصفحات والرؤوس والتذييلات المتكررة، وحواشي الناشر (تم تغيير…/انظر…) في ذيل الصفحة، والفهارس.
    foot: صيغة إضافية لأول سطر في حواشي ناشر بعينه («9 - حلت عبارة…»، «10 - ظهير شريف…» في نشرة وزارة العدل).
    keep: سطر من أرقام وأقواس وحدها ليس رقم صفحة في هذا الملف (سنة ملاحظة التعديل «2016)» انكسر إليها السطر)."""
    FT = re.compile(FOOT.pattern + (f"|{foot}" if foot else ""))
    def prep(l):
        b = l.startswith(BOLD)
        l = fix_heading_word(norm_line(l.lstrip(BOLD)))
        return (BOLD + l) if (b and l) else l
    pages = [[prep(l) for l in p] for p in pages]
    core = lambda l: l.lstrip(BOLD)
    cut = []
    for p in pages:
        # حاشية الناشر: من أول سطر «رقم - تم تغيير/انظر/…» إلى آخر الصفحة
        k = next((i for i, l in enumerate(p) if FT.match(core(l))), None)
        cut.append(p[:k] if k is not None and k >= len(p) * 0.4 else [l for l in p if not FT.match(core(l))])
    pages = cut
    shape = lambda l: re.sub(r"\d+", "#", NOTE.sub("", core(l))).strip()
    edge = lambda p: [l for l in p[:3] + p[-3:] if core(l).strip()]      # الرأس والتذييل في طرفي الصفحة وحدهما
    freq = collections.Counter()
    for p in pages:
        for l in {shape(l) for l in edge(p)}:
            if 0 < len(l) < 90:
                freq[l] += 1
    rep = {l for l, c in freq.items() if c >= max(4, len(pages) * 0.25) and not HEAD.match(l.replace("#", "1"))}
    out = []
    for p in pages:
        ends = set(map(id, edge(p)))
        for l in p:
            c = core(l)
            if not c or (id(l) in ends and shape(l) in rep) or TOC.search(c) \
                    or (re.fullmatch(r"[-–—\s\d/()]+", c) and not (keep and re.fullmatch(keep, c))):
                continue
            if any(re.search(d, c) for d in drop):
                continue
            out.append(l)
    return out


# ---------------------------------------------------------------- التقسيم إلى مواد
ORD = {"الأولى": 1, "الاولى": 1, "الأول": 1, "الاول": 1, "الثانية": 2, "الثاني": 2, "الثالثة": 3, "الثالث": 3}
NUM = r"(?P<num>\d{1,4}(?:\s*[-–]\s*\d{1,3}){0,2}|الأولى|الاولى|الأول|الاول|الثانية|الثاني|الثالثة|الثالث)"
SUF = r"(?P<suf>(?:\s*(?:مكرر(?:ة)?|المكرر(?:ة)?)(?:\s*(?:مرتين|ثلاث\s*مرات|أربع\s*مرات|ثانية|ثالثة|\d))?)?)"
HEAD = re.compile(r"^\s*(?:\d{1,3}\s+(?=ال))?(?P<w>(?:ا\s?ل\s?)?(?:مادة|فصل))\s*[:.\-–]?\s*" + NUM + SUF + r"(?![\d.])\s*(?P<after>[:.\-–]?\s*.*)$")
SECTION = re.compile(r"^(?:ال)?(?:كتاب|قسم|باب|فرع|جزء|فصل\s+(?:تمهيدي|الأول|الثاني|الثالث|الرابع|الخامس))(?:\s|$)|^(?:الكتاب|القسم|الباب|الفرع|الجزء)\b"
                     r"|^(?:ا\s?ل\s?)?(?:ك\s?ت\s?ا\s?ب|ق\s?س\s?م|ب\s?ا\s?ب|ف\s?ر\s?ع|ج\s?ز\s?ء)\s(?:ال)?\s?(?:أ\s?و\s?ل|ث\s?ا\s?ن|ث\s?ا\s?ل\s?ث|ر\s?ا\s?ب\s?ع|خ\s?ا\s?م\s?س|س\s?ا\s?د\s?س|س\s?ا\s?ب\s?ع|ث\s?ا\s?م\s?ن|ت\s?ا\s?س\s?ع|ع\s?ا\s?ش\s?ر|ت\s?م\s?ه\s?ي\s?د)")
BIS = {"": 0, "مكرر": 1, "مكررة": 1, "المكرر": 1, "المكررة": 1}


def parse_num(num, suf):
    num = re.sub(r"\s+", "", num.translate(DIG)).replace("–", "-")
    sub2 = 0
    if num in ORD:
        base, sub = ORD[num], 0
    else:
        parts = [int(x) for x in num.split("-")]
        base, sub = parts[0], parts[1] if len(parts) > 1 else 0
        sub2 = parts[2] if len(parts) > 2 else 0
        if len(parts) == 2 and parts[1] > parts[0] and parts[0] < 10:   # «1-618» مقلوبة في الاستخراج
            base, sub = parts[1], parts[0]
    suf = re.sub(r"\s+", " ", suf.strip())
    bis = 0
    if suf:
        bis = 1
        if re.search(r"مرتين|ثانية|2", suf):
            bis = 2
        elif re.search(r"ثلاث|ثالثة|3", suf):
            bis = 3
        elif re.search(r"أربع|4", suf):
            bis = 4
    return base, sub, sub2, bis


def label_of(word, base, sub, sub2, bis):
    n = f"{base}" + (f"-{sub}" if sub else "") + (f"-{sub2}" if sub2 else "")
    tail = {0: "", 1: " مكرر", 2: " مكرر مرتين", 3: " مكرر ثلاث مرات", 4: " مكرر أربع مرات"}[bis]
    return n + tail, f"{word} {n}{tail}"


def key_of(n):
    """«62» و«618-3» و«90 مكرر» و«الأولى» ← مفتاح الترتيب نفسه الذي يعطيه تقسيم النص."""
    m = re.fullmatch(r"\s*" + NUM + SUF + r"\s*", str(n))
    if not m:
        raise ValueError(f"رقم مادة غير مفهوم: {n!r}")
    return parse_num(m.group("num"), m.group("suf") or "")


def json_articles(path, word):
    """قانون نُقل يدوياً من صور الجريدة الرسمية وقوبل بها (data/texts/<slug>.json): {"articles": [{"n", "text", "path"?, "notes"?}]}."""
    d = json.loads(path.read_text(encoding="utf-8"))
    arts = []
    for a in d["articles"]:
        key = key_of(a["n"])
        n, label = label_of(word, *key)
        art = {"n": n, "label": label, "path": a.get("path", ""), "text": a["text"].strip(), "_key": key}
        if a.get("notes"):
            art["notes"] = list(a["notes"])
        arts.append(art)
    return arts


def apply_patch(law, spec):
    """مواد غيّرها أو عوّضها أو أضافها قانون لاحق نصه الرسمي بين أيدينا (data/texts/patch-*.json):
    تحل المادة الجديدة محل القديمة (أو تُضاف في موضعها)، ومعها حاشية تذكر القانون المغيِّر وجريدته.
    {"path_sub": [[قديم، جديد]…]، "articles": [{"n", "text", "note", "path"?}]}؛ والمادة المنسوخة بلا تعويض نصها فارغ.
    path_sub: عناوين أقسام غيّرها القانون نفسه، فتُبدل في مسار كل مواد القانون لا في المواد المعوَّضة وحدها."""
    d = json.loads((ROOT / spec).read_text(encoding="utf-8"))
    by_n = {a["n"]: a for a in law["articles"]}
    order = sorted(law["articles"], key=lambda a: a["_key"])
    for p in d["articles"]:
        key = key_of(p["n"])
        n, label = label_of(law["word"], *key)
        art = by_n.get(n)
        if art is None:                       # مادة أضيفت، أو حُذفت من المكتبة قبلُ لأن نصها القديم متجاوز
            prev = [a for a in order if a["_key"] < key]
            art = {"n": n, "label": label, "path": prev[-1]["path"] if prev else "", "text": "", "_key": key}
            law["articles"].append(art)
            by_n[n] = art
        art["text"] = p.get("text", "").strip()
        if "path" in p:
            art["path"] = p["path"]
        art.pop("notes", None)
        if p.get("note"):
            art["notes"] = [p["note"]]
    for art in law["articles"]:
        for old, new in d.get("path_sub", ()):
            art["path"] = art["path"].replace(old, new)
    law["articles"].sort(key=lambda a: a["_key"])
    return len(d["articles"])


TAIL = r"^(?:الفهرس|فهرس|الملاحق|ملحق|الملحق|نماذج|النماذج|جدول المحتويات|المحتويات)(?:\s|$|:)"


def split_articles(lines, word, tail=None, notes=None, colon=False, titles=False, keep=(), extra=None, tree=None, sec_bold=False,
                   jumps=()):
    """يختار سلسلة العناوين الأطول تسلسلاً (فتسقط الإحالات وفهارس المحتوى)، ثم يقطع النص عندها.
    keep: أسطر من نص المواد تبدأ بلفظ عنوان («الفرع الأول من الباب الرابع من هذا المرسوم، على أن…») فلا تُعد عنواناً.
    extra: عناوين أقسام لا يعرفها SECTION في هذا الملف وحده («الفصل السادس: نشر العلامات» حيث الفصل قسم لا مادة).
    tree: مراتب العناوين من الأعلى («^الباب»، «^الفصل»، …): المسار فرع الشجرة (آخر ثلاث مراتب) لا آخر ثلاثة عناوين مرت.
    jumps (v8.13): قفزات مقبولة في الترقيم أكبر من 12 لأن ما بينها منسوخ في الملف نفسه ((108، 218) في مدونة الانتخابات).
    sec_bold (v8.13): عناوين الأقسام عريضة في هذا الملف، فسطر من المتن يبدأ بـ«الكتاب الخامس من هذا القانون» أو «الباب هي المحكمة…»
    ليس عنواناً (لا يقطع المسار ولا يُحذف من آخر المادة)."""
    notes = notes or {}

    def sec(l):
        return (SECTION.match(l) or (extra and re.match(extra, l))) and not any(re.search(k, l) for k in keep)
    bold = [l.startswith(BOLD) for l in lines]
    lines = [l.lstrip(BOLD) for l in lines]
    cands = []
    for i, l in enumerate(lines):
        m = HEAD.match(NOTE.sub("", l).rstrip())
        if not m:
            continue
        w = m.group("w").replace(" ", "")
        if ("مادة" in w) != (word == "المادة"):
            continue
        marks = " ".join(f"⟦{p}:{n}⟧" for p, n in NOTE.findall(l))       # حاشية على سطر العنوان تبقى للمادة
        after = (m.group("after").strip(" :.-–") + " " + marks).strip()
        # عنوان المادة سطر وحده، أو يتبعه نص قصير يبدأ الجملة (لا «من هذا القانون»: تلك إحالة)
        # إلا في نص يكتب العنوان ونص المادة في سطر واحد بعد نقطتين («المادة 48: في حالة سكوت…»): النقطتان علامة العنوان
        if after and re.match(r"^(?:من|أعلاه|أدناه|و|إلى|او|أو|في|بعده|قبله|الى|على)\b", after) \
                and not (colon and m.group("after").lstrip().startswith(":")):
            continue
        key = parse_num(m.group("num"), m.group("suf") or "")
        sp = re.match(r"^(\d{1,3})\s+(\d{1,3})(?=\s|$)", after)
        if sp and m.group("num").isdigit() and not m.group("suf"):
            x, y = m.group("num"), sp.group(1)
            rest = after[sp.end():].strip(" :.-–")
            for joined in (y + x, x + y):
                cands.append((i, (int(joined), 0, 0, 0), rest))
            continue
        cands.append((i, key, after))
    if not cands:
        return []
    # أطول سلسلة متزايدة بفجوة معقولة (برمجة ديناميكية)
    n = len(cands)
    best = [1] * n
    prev = [-1] * n
    for j in range(n):
        kj = cands[j][1]
        for i in range(max(0, j - 400), j):
            ki = cands[i][1]
            # عند التساوي نأخذ الأقرب (الأحدث موضعاً): فصول ظهير الإصدار وفهرس المحتوى تسبق النص، ونصّ القانون بعدها
            if cands[i][0] < cands[j][0] and kj > ki and (kj[0] - ki[0] <= 12 or (ki[0], kj[0]) in jumps) and best[i] + 1 >= best[j]:
                best[j], prev[j] = best[i] + 1, i
    j = max(range(n), key=lambda k: (best[k], k))
    chain = []
    while j >= 0:
        chain.append(cands[j])
        j = prev[j]
    chain.reverse()
    arts = []
    path = []
    sec_by_line = {}
    cur, stack = [], {}
    for i, l in enumerate(lines):
        if sec(l) and len(l) < 120 and (not sec_bold or bold[i]):
            h = NOTE.sub("", l).strip()
            lv = next((k for k, rx in enumerate(tree) if re.match(rx, h)), None) if tree else None
            if lv is not None:
                stack = {k: v for k, v in stack.items() if k < lv}
                stack[lv] = h
                cur = [stack[k] for k in sorted(stack)][-3:]
            elif not tree:
                cur = (cur + [h])[-3:]
        sec_by_line[i] = " ← ".join(cur)
    tail_end = len(lines)
    if chain:
        for t in range(chain[-1][0] + 1, len(lines)):
            if re.match(TAIL, lines[t]) or (tail and re.search(tail, lines[t])):
                tail_end = t
                break
    for k, (i, key, after) in enumerate(chain):
        end = chain[k + 1][0] if k + 1 < len(chain) else tail_end
        body = ([after] if after else []) + lines[i + 1:end]
        bb = ([False] if after else []) + bold[i + 1:end]
        # عناوين الأقسام التي تسبق المادة التالية ليست من نصها (وقد تمتد العريضة منها على سطرين،
        # أو يتلو العنوانَ سطرٌ قصير مثل «(الفصول 13 - 109)»)
        while body:
            last = NOTE.sub("", body[-1]).strip()
            # sec_bold: متن المواد المضافة قد يكون عريضاً كله (231-1 إلى 231-4 من القانون 71.24)، فلا يُحذف سطر عريض لأنه عريض فقط
            if len(last) < 160 and ((sec(last) and (not sec_bold or bb[-1])) or (not sec_bold and bb[-1] and not all(bb))):
                body.pop()
                bb.pop()
            elif len(body) >= 2 and len(last) < 80 and len(body[-2]) < 160 and sec(NOTE.sub("", body[-2]).strip()) \
                    and (not sec_bold or bb[-2]):
                body.pop()
                bb.pop()
            else:
                break
        # مرسوم يعنون كل مادة بسطر عريض («تعاريف»، «مبادئ عامة»): العنوان سطر وحده، لا أول الجملة
        # علامة حاشية وحدها على سطر «المادة N» (رقم صفحة الجريدة المرفوع): تلحق بأول السطر التالي، فيبقى العنوان أول النص
        if titles and len(body) > 1 and not NOTE.sub("", body[0]).strip():
            body = [body[1].rstrip() + " " + body[0].strip()] + body[2:]
            bb = bb[1:]
        # titles="plain": العنوان بخط المتن نفسه (ج.ر. 5404 بخط «Nadeem» وحده)، فلا يُشترط أن يكون عريضاً
        if titles and len(body) > 1 and bb and (bb[0] or titles == "plain") and len(body[0]) < 120 \
                and not re.search(r"[.:؛،]$", body[0].strip()):
            text = body[0].strip() + "\n" + join_lines(body[1:])
        else:
            text = join_lines(body)
        refs = [(int(p), int(n)) for p, n in NOTE.findall(text)]
        text = re.sub(r"[ ]{2,}", " ", NOTE.sub("", text)).replace(" \n", "\n").strip()
        lead, text = lead_note(text)
        n, label = label_of(word, *key)
        art = {"n": n, "label": label, "path": sec_by_line.get(i, ""), "text": text, "_key": key}
        got = ([lead] if lead else []) + [notes[r] for r in refs if notes.get(r, "").strip()]
        if got:
            art["notes"] = got
        arts.append(art)
    return arts


LEAD = re.compile(r"^\((?:معدل|معدلة|غير|غيرت|عدل|عدلت|أضيف|أضيفت|اضيف|اضيفت|نسخ|نسخت|تمم|تممت|عوض|عوضت|ألغي|ألغيت|"
                  r"ظهير|الظهير|القانون رقم|بمقتضى|كما غير|كما وقع)")


def lead_note(text):
    """«(غيرت بموجب المادة الأولى من القانون رقم 106.12 …) تسري أحكام…» ← حاشية + نص المادة."""
    if not LEAD.match(text):
        return "", text
    depth = 0
    for k, ch in enumerate(text[:900]):
        depth += (ch == "(") - (ch == ")")
        if depth == 0:
            return text[1:k].strip(), text[k + 1:].lstrip(" .:،\n")
    return "", text


def join_lines(body):
    out = ""
    for l in body:
        if not out:
            out = l
        elif re.search(r"[.:؛!؟]$", out) or re.match(r"^(?:[-–•*]|\d+\s*[-–.)]|[أ-ي]\s*[-–)])\s", l):
            out += "\n" + l
        else:
            out += " " + l
    return re.sub(r"[ ]{2,}", " ", out).strip()


# ---------------------------------------------------------------- الدستور (أرقام فصوله بخط زخرفي)
def dustour_articles(path):
    t = unicodedata.normalize("NFKC", subprocess.run(["pdftotext", str(path), "-"], capture_output=True, text=True).stdout).translate(BIDI)
    marks = [(int(m.group(1)), m.start(), m.end()) for m in re.finditer(r"<\s*(\d{1,3})\s*<", t)]
    # الفصول من 1 إلى 180 بالترتيب: نأخذ أطول سلسلة متتابعة
    chain, expect = [], 1
    for n, s, e in marks:
        if expect <= n <= expect + 2 and n <= 180:      # يتسامح مع علامة رقم سقطت من الاستخراج
            chain.append((n, s, e))
            expect = n + 1
    arts = []
    for k, (n, s, e) in enumerate(chain):
        end = chain[k + 1][1] if k + 1 < len(chain) else e + 4000
        seg = t[e:end]
        seg = seg.split("\n", 1)[1] if "\n" in seg else seg   # بقية سطر العنوان المزخرف
        lines = [norm_line(l) for l in seg.split("\n")]
        lines = [l for l in lines if l and not re.search(r"[^؀-ۿ0-9\s،.:؛()\-\"«»/%]", l)
                 and not re.fullmatch(r"[\d\s]+", l) and "مركز الدراسات" not in l]
        while lines and SECTION.match(lines[-1]):
            lines.pop()
        if n == 180:
            stop = next((i for i, l in enumerate(lines) if "قرار" in l and "المجلس الدستوري" in l), None)
            lines = lines[:stop] if stop else lines[:6]
        arts.append({"n": str(n), "label": f"الفصل {n}", "path": "", "text": join_lines(lines), "_key": (n, 0, 0, 0)})
    return arts


# ---------------------------------------------------------------- الإصلاح المعجمي
# المعجم من النصوص النظيفة نفسها (المستخرجة بحروف صحيحة)، فيُصلَح به ما فسد في غيرها:
#   • قلب حروف الأربطة في pdftotext: «املحكمة» ← «المحكمة»، «احلبس» ← «الحبس»
#   • قلب لام ألف أو سقوط ألفها: «إصالح» ← «إصلاح»، «اإلدارة» ← «الإدارة»، «التفاق» ← «الاتفاق»
#   • كلمة انشطرت بمسافة: «الماد ة» ← «المادة»، «ت حتوي» ← «تحتوي»
#   • كلمات التصقت: «التعويضالرامية» ← «التعويض الرامية»
TOK = re.compile(r"[\u0621-\u064A]+")
# نصوص مستخرجة بحروف صحيحة وهمزات سليمة: منها وحدها يُبنى المعجم
LEX_SOURCES = {"doc", "commerce", "family", "civil_proc", "labour", "criminal", "judicial_org", "civil_service", "copropriety",
               "commercial_lease", "residential_lease", "land_registry", "admin_courts", "admin_appeal"}
LEX = collections.Counter()
VOCAB = collections.Counter()       # في كم قانوناً ترد الكلمة (لقياس «المجهول» دون معاقبة مفردات قانون خاص)
RAW = {}                            # كلمات كل قانون قبل الإصلاح
CUR = collections.Counter()         # كلمات القانون الجاري إصلاحه (الكلمة غير المشطورة في موضع آخر منه دليل على صحة الدمج)


def bank_texts():
    import glob
    files = [ROOT / "data" / "questions.json"] + sorted(pathlib.Path(p) for p in glob.glob(str(ROOT / "data" / "batch-*.json")))
    for f in files:
        for q in json.loads(f.read_text(encoding="utf-8"))["questions"]:
            yield q.get("stem", "")
            yield q.get("explain", "")
            for o in q.get("options", []):
                yield o


def lexicon_from(laws):
    LEX.clear()
    for law in laws:
        for a in law["articles"]:
            LEX.update(TOK.findall(a["text"]))
    for t in bank_texts():
        LEX.update(TOK.findall(unicodedata.normalize("NFKC", t).translate(BIDI)))
    return LEX


def candidates(w):
    out = set()
    for pat, rep in (("مل", "لم"), ("حل", "لح"), ("جل", "لج"), ("خل", "لخ")):
        idx = [m.start() for m in re.finditer(pat, w)]
        for mask in range(1, 1 << min(len(idx), 3)):
            c = list(w)
            for b, i in enumerate(idx[:3]):
                if mask >> b & 1:
                    c[i], c[i + 1] = c[i + 1], c[i]
            out.add("".join(c))
    for pat, rep in (("ال", "لا"), ("إل", "لإ"), ("أل", "لأ"), ("آل", "لآ")):
        for m in re.finditer(pat, w):
            if m.start() == 0 and pat == "ال":
                continue                      # أداة التعريف في أول الكلمة صحيحة
            out.add(w[:m.start()] + rep + w[m.end():])
    for m in re.finditer("ل(?=[^اأإآ])", w):
        for ins in ("ا", "أ", "إ"):
            out.add(w[:m.end()] + ins + w[m.end():])
    if w.startswith("ال") and len(w) > 3:
        for ins in ("أ", "إ", "ا"):
            out.add("ال" + ins + w[2:])
    for i, ch in enumerate(w):
        if ch == "ا" and "hamza" in QUIRKS:          # خط يرسم الهمزة حرفاً بلا مقابل: «الاجر» ← «الأجر»
            out.update(w[:i] + h + w[i + 1:] for h in "أإآ")
        # خطوط الأمانة العامة للحكومة والجريدة الرسمية (2024-2026): ربط «سي/شي/صي/ضي» بخريطة مبدلة بين الأربعة
        # («اقتشى» ← «اقتضى»، «الأساشي» ← «الأساسي»، «الشخضي» ← «الشخصي»، «مهندضي» ← «مهندسي»)
        if ch in "سشصض" and "siin" in QUIRKS and i + 1 < len(w) and w[i + 1] in "يى":
            out.update(w[:i] + h + w[i + 1:] for h in "سشصض" if h != ch)
        if ch == "س" and "sad" in QUIRKS:            # خط يُسقط نقط الصاد والضاد والشين: «قاسي» ← «قاضي»، «السيء المقضي» ← «الشيء»
            out.update(w[:i] + h + w[i + 1:] for h in "صضش")
        if ch == "س" and "alef_sin" in QUIRKS:       # خط الجريدة الرسمية: الألف المهموزة سين، والسين الأخيرة ساقطة
            out.add(w[:i] + "أ" + w[i + 1:])
        if ch in "يى" and i == len(w) - 1:
            out.add(w[:i] + ("ى" if ch == "ي" else "ي"))
    if "alef_sin" in QUIRKS:
        out.add(w + "س")
    if "hamza" in QUIRKS and w.endswith("ي"):
        out.add(w[:-1] + "ئ")
    out.discard(w)
    return out



# خط الجريدة الرسمية 2026 (ج.ر 7523 و7533): pdfminer يقرأ الألف المهموزة سيناً («سن سقوم» = «أن أقوم»، «وسعضائها»)، ويبدل
# ربط «صي/ضي/سي/شي» («الشخضي»، «الضيء»)، ويكتب الياء الأخيرة ألفاً مقصورة («أبدى»)؛ ويقرأ pdftotext هذه الحروف صحيحة لكنه يقلب
# بعض الأربطة. فبعد الإصلاح المعجمي تُحاذى كلمات المواد بكلمات pdftotext لصفحات الملف نفسها بالترتيب (كما في sad_align)،
# ومفتاح المحاذاة حروف الكلمة مرتبة والأحرف الملتبسة حرف واحد؛ ثم تأخذ الكلمة من نظيرتها هوية تلك الأحرف وحدها. («pop_align»)
CONF = str.maketrans("أشصضى", "سسسسي")


def conf_key(w):
    return "".join(sorted(w.translate(CONF)))


def pop_align(law, path, first=0, last=None):
    import difflib
    cmd = ["pdftotext", "-f", str(first + 1)] + (["-l", str(last)] if last else []) + [str(path), "-"]
    raw = subprocess.run(cmd, capture_output=True, text=True).stdout
    # الحرف بلا خريطة في pdftotext يسبق ربط «صي/سي/ضي» («الشخ�صي»، «الأسا�سي»): يُحذف فتلتئم الكلمة
    ptoks = [t.replace("\ufffd", "") for t in re.findall(r"[\u0621-\u064A\ufffd]+", unicodedata.normalize("NFKC", raw).translate(BIDI))]
    spans = [(ai, m.start(), m.end(), m.group(0)) for ai, art in enumerate(law["articles"]) for m in TOK.finditer(art["text"])]
    ka, kp = [conf_key(x[3]) for x in spans], [conf_key(t) for t in ptoks]
    fix = {}
    for blk in difflib.SequenceMatcher(None, ka, kp, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            ai, b, e, w = spans[blk.a + k]
            pw = ptoks[blk.b + k]
            pos = [i for i, ch in enumerate(w) if ch in "سأشصضىي"]
            seq = [ch for ch in pw if ch in "سأشصضىي"]
            if pw == w or len(pos) != len(seq):
                continue
            out = list(w)
            for i, ch in zip(pos, seq):
                out[i] = ch
            fix[(ai, b, e)] = "".join(out)
    n = 0
    for ai, art in enumerate(law["articles"]):
        txt = art["text"]
        for (a, b, e), t in sorted(fix.items(), key=lambda x: -x[0][1]):
            if a == ai and txt[b:e] != t:
                txt = txt[:b] + t + txt[e:]
                n += 1
        art["text"] = txt
    return n

QUIRKS = set()
NOGLUE = [False]   # قانون نصه سليم (نشرات Word): لا تُفكك كلماته الطويلة غير المعروفة (split_glued يقطع «يرتكبونها» ← «يرتكب ونها»)
# v8.14 (الدفعة الثانية): قانون نصه سليم (طبقة نص نشرات Word بخرائط صحيحة): لا «تصحيح» معجمياً لكلمة نادرة بكلمة شائعة قريبة منها
# (fix_token جعل «الاستخدامات السلمية للطاقة النووية» «الإسلامية»، لأن «السلمية» نادرة في المكتبة و«الإسلامية» كثيرة)
NOFIX = [False]

# خط «مجموعة النصوص القانونية المتعلقة بنظام التحفيظ العقاري» (الوكالة الوطنية للمحافظة العقارية): يرسم pdfminer الصاد والضاد والشين
# سيناً بلا نقط، ويقرؤها pdftotext صحيحة لكنه يقلب بعض الأربطة. فنأخذ ترتيب الحروف من الأول وهوية حروف السين من الثاني، بمحاذاة
# الكلمات بالترتيب (كلمتان بالحروف نفسها، والسين والصاد والضاد والشين حرف واحد، هما الكلمة نفسها في الموضع نفسه)؛ فلا تلتبس
# «الشياع» بـ«الضياع» لأن كل كلمة تأخذ نظيرتها في موضعها لا أكثر الكلمات تكراراً.
def pop_key(w):
    w = re.sub("[صضش]", "س", w).translate(str.maketrans("أإآؤئى", "اااويي"))    # والهمزات تُصلح بعد المحاذاة
    return "".join(sorted(w))


def pop_tokens(path):
    raw = subprocess.run(["pdftotext", str(path), "-"], capture_output=True, text=True).stdout.replace("\ufffd", "")
    return TOK.findall(unicodedata.normalize("NFKC", raw).translate(BIDI))


def sad_align(law, ptoks):
    """يصحح حروف السين في مواد القانون بنظائرها في نص pdftotext للملف نفسه."""
    import difflib
    for art in law["articles"]:                   # الحرف الزائد بلا خريطة قبل السين ونظائرها (يرسم أسنانها) لا معنى له
        # وفي هذا الخط تُرسم الألف المهموزة ألفاً ثم «أ»، والمدة ألفاً ثم «آ»، والهمزة على الواو واواً ثم «ؤ»
        art["text"] = re.sub("ا([أإآ])", r"\1", re.sub("وؤ", "ؤ", art["text"].replace("\ufffd", "")))
    spans = []                                   # (رقم المادة، بداية الكلمة، نهايتها، الكلمة)
    for ai, art in enumerate(law["articles"]):
        for m in TOK.finditer(art["text"]):
            spans.append((ai, m.start(), m.end(), m.group(0)))
    ka, kp = [pop_key(x[3]) for x in spans], [pop_key(t) for t in ptoks]
    fix = {}

    def put(j, pw):
        ai, b, e, w = spans[j]
        pos, seq = [i for i, ch in enumerate(w) if ch == "س"], re.sub("[^صضشس]", "", pw)
        if len(pos) != len(seq):
            return
        out = list(w)
        for i, ch in zip(pos, seq):
            out[i] = ch
        fix[(ai, b, e)] = "".join(out)
    done = set()
    for blk in difflib.SequenceMatcher(None, ka, kp, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            done.add(blk.a + k)
            if "س" in spans[blk.a + k][3]:
                put(blk.a + k, ptoks[blk.b + k])
    # ما لم يُحاذَ: نظيره الوحيد في الملف كله (إن كان لحروفه نطق واحد للسين في كل مواضعه)
    seqs = collections.defaultdict(set)
    for t in ptoks:
        seqs[pop_key(t)].add(re.sub("[^صضشس]", "", t))
    for j, (ai, b, e, w) in enumerate(spans):
        if j not in done and "س" in w and len(seqs.get(ka[j], ())) == 1:
            put(j, next(iter(seqs[ka[j]])))
    n = 0
    for ai, art in enumerate(law["articles"]):
        ed = sorted(((b, e, t) for (a, b, e), t in fix.items() if a == ai), reverse=True)
        txt = art["text"]
        for b, e, t in ed:
            if txt[b:e] != t:
                txt = txt[:b] + t + txt[e:]
                n += 1
        art["text"] = txt
    return n


def fix_token(w):
    if NOFIX[0] or len(w) < 2 or (len(w) == 2 and not QUIRKS & {"hamza", "alef_sin"}):
        return w
    if LEX[w] >= (60 if QUIRKS & {"hamza", "alef_sin", "sad"} else 3):
        return w
    c1 = candidates(w)
    if w[0] == "ا" and len(w) > 2:
        c1 |= {h + w[1:] for h in "أإآ"}
    best = max(c1, key=lambda c: LEX[c], default=w)
    if LEX[best] < 5 and len(w) <= 14:            # تعديلان: «اإلسالمي» ← «الإسلامي»
        c2 = set()
        for c in list(c1)[:60]:
            c2 |= candidates(c)
        b2 = max(c2, key=lambda c: LEX[c], default=w)
        if LEX[b2] > LEX[best]:
            best = b2
    return best if LEX[best] >= (3 if QUIRKS else 5) and LEX[best] > 20 * LEX[w] else w


def split_glued(w):
    if len(w) < 9 or LEX[w] >= 2 or NOGLUE[0]:
        return w
    n = len(w)
    best = [None] * (n + 1)
    best[0] = (0, [])
    for i in range(1, n + 1):
        for j in range(max(0, i - 16), i):
            if best[j] is None:
                continue
            piece = w[j:i]
            if len(piece) >= 2 and LEX[piece] >= 8:
                cand = (best[j][0] + 1, best[j][1] + [piece])
                if best[i] is None or cand[0] < best[i][0]:
                    best[i] = cand
    return " ".join(best[n][1]) if best[n] and best[n][0] <= 3 else w


FRAG = re.compile(r"^[سشض][يىئ]$")


def fix_unmapped(text):
    """بعض خطوط الناشرين ترسم «ض» أو الهمزة بحرف لا مقابل له (�)، وتضع بقية الكلمة (سي/شي/شى) في طرف السطر.
    نركّب الكلمة من جديد بالمعجم: «الأرا � … شي» ← «الأراضي»، «كل � … شي» ← «كل شيء»."""
    if "\ufffd" not in text:
        return text
    toks = text.split(" ")
    used = set()
    for r, t in enumerate(toks):
        if "\ufffd" not in t:
            continue
        core = t.replace("\ufffd", "")
        frags = sorted((f for f in range(max(0, r - 25), min(len(toks), r + 3)) if f not in used and f != r and FRAG.match(toks[f])),
                       key=lambda f: (abs(f - r) > 1, abs(f - r)))
        prev = toks[r - 1] if r > 0 else ""
        best = None
        for f in frags[:3] + [None]:
            fr = toks[f] if f is not None else ""
            for Y in {fr, "ض" + fr[1:], fr + "ء", "ض" + fr[1:] + "ء", "ض", "ء", "ضي", "ضى"} - {""}:
                for how, word in (("join", prev + core + Y), ("alone", core + Y)):
                    if how == "join" and (not prev or not re.match(r"^[\u0621-\u064A]+$", prev)):
                        continue
                    c = LEX[word]
                    if c >= 3 and (best is None or c > best[0]):
                        best = (c, how, word, f)
        if best:
            c, how, word, f = best
            if how == "join":
                toks[r - 1], toks[r] = word, ""
            else:
                toks[r] = word
            if f is not None:
                toks[f] = ""
                used.add(f)
        else:
            toks[r] = core
    return re.sub(r" {2,}", " ", " ".join(t for t in toks if t != "")).strip()


def attach_frags(text):
    """قطع «سي/شي/ضي…» الشاردة في أول السطر بقيةُ كلمة ناقصة بعدها (قا … ← قاضي، بمقت … ← بمقتضى)."""
    toks = text.split(" ")
    for f, t in enumerate(toks):
        if not FRAG.match(t):
            continue
        best = None
        for r in range(f + 1, min(len(toks), f + 30)):
            w = toks[r]
            if not re.fullmatch(r"[\u0621-\u064A]+", w or "") or LEX[w] >= 50:
                continue
            for Y in (t, "ض" + t[1:]):
                c = LEX[w + Y]
                if c >= 3 and c > LEX[w] and (best is None or c > best[0]):
                    best = (c, r, w + Y)
        if best:
            toks[best[1]], toks[f] = best[2], ""
    return " ".join(x for x in toks if x != "")


SIIN_JOIN = re.compile(r"(?<![\u0621-\u064A])([\u0621-\u064A]{1,4}) ([سشصض][\u0621-\u064A]+)")


def join_siin(text):
    """v8.14: ملفات Word خريطتها مبنية من الخطوط الشقيقة (tufix «harvest») تفتح مسافة قبل السين والشين والصاد والضاد
    («ال صادر»، «ب صفة»، «حو ضين»): يُلحم الجزآن قبل الإصلاح المعجمي إذا كانت الكلمة الملتحمة معروفة (في المعجم أو في نص قانون آخر)
    ولم يكن الجزء الأول كلمة قائمة بذاتها («من سنة»، «كل شخص» تبقيان)."""
    def one(m):
        a, b = m.group(1), m.group(2)
        w = a + b
        if (LEX[w] >= 1 or VOCAB[w] >= 2) and not (len(a) >= 2 and LEX[a] >= 3 and LEX[b] >= 3):   # «ب»، «ت»: سابقة لا كلمة
            return w
        return m.group(0)
    return SIIN_JOIN.sub(one, text)


def merge_pieces(text):
    """كلمة انشطرت قطعاً («الث اني»، «م ق اب ل»، «وظ يف ة»): تُدمج القطع المتتالية إن كان المدمج معروفاً
    (في المعجم، أو غير مشطور في القانون نفسه) وفيها قطعة غير معروفة."""
    pieces = re.split(r"([\u0621-\u064A]+)", text)
    freq = lambda x: max(LEX[x], 3 * CUR[x])
    i = 1
    while i < len(pieces):
        merged = False
        for k in (5, 4, 3, 2):
            j = i + 2 * (k - 1)
            if j >= len(pieces) or any(pieces[m] != " " for m in range(i + 1, j, 2)):
                continue
            parts = pieces[i:j + 1:2]
            if k > 2 and max(len(x) for x in parts) > 5:
                continue
            ab = "".join(parts)
            if freq(ab) < 5:
                ab = fix_token(ab)          # «اك ثر» ← «أكثر»
            # المدمج معروف، وأكثر وروداً بوضوح من أندر قطعه (فلا تُدمج كلمتان صحيحتان كـ«كل ما»)
            if freq(ab) >= 5 and freq(ab) >= 3 * min(LEX[x] for x in parts):
                pieces[i:j + 1] = [ab]
                merged = True
                break
        if not merged:
            i += 2
    return "".join(pieces)


def merge_lamalef(text):
    """خط Microsoft Uighur بعد إصلاح خريطته: فراغ يفصل «لا» المركبة أو الألف عن بقية كلمتها («الا ساسي»، «ا حد»).
    يُدمجان قبل إصلاح كل كلمة وحدها (وإلا صارت «الا» «إلا» فـ«إلا ساسي»)، بشرطين: أن تكون القطعة الأولى ألفاً وحدها أو آخرها
    «لا»، وأن يكون المدمج بعد الإصلاح كلمة معروفة أكثر وروداً بوضوح من القطعة الثانية وحدها («الأغيار» لا «غيار»).
    فلا تُمس «او من» ولا «على الا يتجاوز» ولا «إلا بعد»."""
    pieces = re.split(r"([\u0621-\u064A]+)", text)          # كلمة، فاصل، كلمة… (الفردي كلمات)
    i = 1
    while i + 2 < len(pieces):
        a, b = pieces[i], pieces[i + 2]
        if pieces[i + 1] == " " and (a == "ا" or (len(a) >= 3 and a.endswith("لا"))):
            ab = fix_token(a + b)
            if LEX[ab] >= 5 and LEX[ab] >= 3 * LEX[fix_token(b)]:
                pieces[i:i + 3] = [ab]
                continue
        i += 2
    return "".join(pieces)


def repair(text):
    def word(m):
        return split_glued(fix_token(m.group(0)))

    if "hamza" in QUIRKS:
        text = re.sub(r"(?<![\u0600-\u06FF(])[أآ] (?=[\u0621-\u064A])", "", text)     # همزات شاردة: «أ أ أ إذا» ← «إذا»
    if "alef_sin" in QUIRKS:
        text = re.sub(r"(?<=[\u0621-\u064A])0(?![0-9])", "س", text)               # «المجل0» ← «المجلس»
        text = re.sub(r"(?<![\u0600-\u06FF])سو(?![\u0600-\u06FF])", "أو", text)
        text = re.sub(r"(?<![\u0600-\u06FF])سن(?= (?:[يت][\u0621-\u064A]|لا ))", "أن", text)   # «سن يكون» ← «أن يكون»
    text = re.sub(r"ا([أإ])", r"\1", text)
    text = fix_unmapped(text)
    text = attach_frags(text)
    if "lamalef" in QUIRKS:
        text = merge_lamalef(text)
    text = TOK.sub(word, text)
    text = merge_pieces(text)
    text = re.sub(r"(?<![\u0600-\u06FF])ل(?= [يتن][\u0621-\u064A])", "لا", text)       # «ل يمكن» ← «لا يمكن»
    text = re.sub(r"(?<![\u0600-\u06FF])ول(?= [يتن][\u0621-\u064A])", "ولا", text)     # «ول يعتد» ← «ولا يعتد» (ألف لام ألف ساقطة)
    text = re.sub(r"(?<![\u0600-\u06FF])إل(?= [\u0621-\u064A])", "إلا", text)
    return re.sub(r" {2,}", " ", text)


def quality(law):
    """نسبة الكلمات غير المعروفة (لا في المعجم ولا في نص قانون آخر)، وعلامات الفساد الصريحة."""
    toks = [t for a in law["articles"] for t in TOK.findall(a["text"]) if len(t) >= 3]
    mine = RAW.get(law["slug"], set())
    unk = sum(1 for t in toks if LEX[t] < 2 and VOCAB[t] - (t in mine) < 1)
    bad = sum(1 for a in law["articles"] for _ in re.finditer(r"(?<![\u0600-\u06FF])ا[محجخ]ل[\u0600-\u06FF]{2,}|اإل|\ufffd", a["text"]))
    return {"tokens": len(toks), "unknown": round(unk / max(1, len(toks)), 4), "garbled": bad}


# ---------------------------------------------------------------- المصادر
# (المفتاح في سجل القوانين، الاسم المختصر، العنوان، الفرع، كلمة المادة، المصادر المرشحة [(الطريقة، الملف، خيارات)]، خيارات القانون)
# إن تعددت المصادر بُني القانون من كل واحد واختير أسلمها بالقياس (التغطية، والحروف المشوهة، والكلمات المجهولة، والثغرات).

# أشكال خط Sakkal Majalla التي أغفلتها خريطة ToUnicode في ملف المرسوم 2.18.181 (رقم الشكل ← حروفه).
# استُخرجت بمحاذاة طبقة النص مع التعرف الضوئي للصفحات (855 كلمة متطابقة)، ثم رُوجعت بالعين على صور الأشكال نفسها.
# 2219 مسافة، و1756 وصلة بين الضاد/الصاد والياء الأخيرة لا حرف لها، و1782 ربط «هن» («مهني»).
SAKKAL_181 = {
    513: "ئ", 517: "ا", 519: "ا", 522: "ب", 523: "ب", 524: "ب", 526: "ب", 534: "ت", 536: "ت", 550: "ح",
    585: "ط", 608: "ك", 610: "ك", 626: "ن", 628: "ن", 632: "ه", 634: "ه", 638: "ى", 643: "ى", 644: "ى",
    647: "ي", 648: "ي", 649: "ي", 651: "ي", 655: "ي", 854: "ف", 884: "ق", 887: "ق", 1136: "ه", 1464: "لا",
    1467: "لا", 1540: "ب", 1541: "ت", 1544: "ي", 1591: "ص", 1592: "ص", 1593: "ض", 1594: "ض", 1601: "ر", 1602: "ز",
    1617: "ب", 1618: "ت", 1620: "ن", 1621: "ي", 1645: "ب", 1646: "ت", 1672: "ه", 1714: "ل", 1716: "ل", 1751: "ب",
    1752: "ت", 1754: "ن", 1756: "\u200b", 1782: "هن", 1787: "ه", 1826: "ى", 1827: "ي", 1829: "س", 1830: "س", 1831: "ش",
    1832: "ش", 1845: "ص", 1869: "ل", 1871: "ل", 1896: "ج", 1904: "ح", 1907: "ح", 1909: "خ", 1912: "خ", 2153: "ف",
    2219: " ", 2221: "ف", 2222: "ق",
}

R, T, D, J = "rtl", "txt", "dustour", "json"
# رأس صفحة الجريدة الرسمية بأرقام خطها المكسور («ص535 الجريدة»، «الرسمية 9 53»، «4(64 الجريدة») وعنوان القسم المقطوع بين العمودين
BO_HEAD = (r"^[\dص()\s]{1,8}\s*الجريدة$", r"^الرسمية\s*[\dص()\s]{1,8}$", r"^\(?(?:نصوص|عامة|نصوص عامة)\)?$")
# ظهير التنفيذ الذي يلي القانون في العدد نفسه (عنوانه بخط مكسور: «ظهير ش7يف»، «ظهير ش يف»)، وقد يلتصق به رأس الصفحة («الرسمية (519»)
BO_TAIL = r"^(?:الرسمية\s*[\dص()\s]{1,8}\s*)?ظهير ش\S*\s?يف رقم"
# ما بقي بعد المحاذاة بـpdftotext (pop_align) في ج.ر 7533، وقوبل بنصها: الكلمة كلها، لا جزؤها
BO26_FIXES = [(r"(?<![\u0621-\u064A])" + a + r"(?![\u0621-\u064A])", b) for a, b in (
    ("الضيء", "الشيء"), ("الشخضي", "الشخصي"), ("شخضي", "شخصي"), ("سولئك", "أولئك"), ("سمناء", "أمناء"), ("قرسها", "قرأها"),
    ("باستقلال ها", "باستقلالها"), ("أسلاك في ذلك كله مسلك العدل الملخص", "أسلك في ذلك كله مسلك العدل المخلص"),
    ("يعتبر فيها سن الأتعاب", "يعتبر فيها أن الأتعاب"),
    # «أجل» التي قرأها الخط «سجل» ولم تحاذها pdftotext (والسياق يميزها: «داخل أجل»، «من أجل جناية»)
    ("داخل سجل", "داخل أجل"), ("من سجل جناية", "من أجل جناية"), ("من سجل جريمة", "من أجل جريمة"), ("من سجل معاينة", "من أجل معاينة"),
    ("من سجل اتخاذ", "من أجل اتخاذ"), ("يحدد سجل إيداع", "يحدد أجل إيداع"), ("أوبين", "أو بين"), ("الأساضي", "الأساسي"),
    ("إذا ثبت سن التوقيع", "إذا ثبت أن التوقيع"))] + [(r"،(?=[\u0621-\u064A])", "، ")]
# v8.3 — ج.ر 7526 (16 يوليوز 2026): القانون 041.25 جعل المحرر الرسمي وحده شكل التصرفات العقارية (المادة 4 من 39.08،
# والمادة 12 من 18.00، والفصل 618-3 من ق.ل.ع، والمادة 4 من 51.00، ونسخ الفصل 618-17)، والقانون 032.26 غيّر المادة 193 من مدونة الشغل.
# نصوص المواد الجديدة لم تكن بين أيدينا: حُذفت المواد المتجاوزة إلى أن يُرفع نص الجريدة (التفصيل في data/laws.json).
# v8.9 — رفع المؤلف صفحتي القانون 041.25 من ج.ر 7526 (4425-4426) والصيغة المحينة لـ39.08 بتاريخ 16 يوليو 2026: دخلت المواد بنصها
# النافذ (data/texts/patch-*.json لـ18.00 وق.ل.ع و51.00، والصيغة المحينة لـ39.08)، وبقيت المادة 193 من مدونة الشغل خارج المكتبة.
# والقاعدة نفسها لكل تعديل مسجل بعد تاريخ صيغة النص (71.24 و44.24 و45.24 و58.25 وظهيرا 2019 و16.25 و87.21):
# المادة التي مسّها التعديل لا تبقى في المكتبة بصيغتها القديمة، والقانون المنسوخ كله لا يدخلها («repealed»).
# نشرات رئاسة النيابة العامة بخط Microsoft Uighur (17.95 و5.96) بعد إصلاح خريطة «لا» (tools/fix_tounicode.py، الوضع lamalef):
# «آ» شاردة (علامة المد خريطتها «آ» في بعض الصفحات)، و«او/ان» بلا همزة (لا تُكتب «إن» بهذا الخط إلا بهمزتها، فـ«ان» = «أن»)،
# وكلمات نادرة لا يعرفها المعجم بعد «لا» المركبة («لاقل» ← «لأقل»). قوبلت بصور الصفحات.
UIGHUR_FIXES = [(r"(?<![\u0621-\u064A])آ(?![\u0621-\u064A])\s*\n?", ""),
                (r"(?<![\u0621-\u064A])او(?![\u0621-\u064A])", "أو"), (r"(?<![\u0621-\u064A])ان(?![\u0621-\u064A])", "أن")] + [
    (r"(?<![\u0621-\u064A])" + a + r"(?![\u0621-\u064A])", b) for a, b in (
        ("لاقل", "لأقل"), ("لارباح", "لأرباح"), ("لانصبة", "لأنصبة"), ("لانصبته", "لأنصبته"), ("لاقساط", "لأقساط"),
        ("وبالاخص", "وبالأخص"), ("إطلاعهم", "اطلاعهم"), ("ا ولم", "أو لم"), ("القرا رأت", "القرارات"),
        ("مسير ي", "مسيري"), ("لا ي شريك", "لأي شريك"),
        # همزات لم يردها المعجم لندرة الكلمة («راس المال»، «تراسها»، «الماذونين»)
        ("راس", "رأس"), ("الارباح", "الأرباح"), ("للارباح", "للأرباح"), ("اوراق", "أوراق"), ("لاصحاب", "لأصحاب"), ("اصدروا", "أصدروا"),
        ("لاحدهم", "لأحدهم"), ("كاعضاء", "كأعضاء"), ("للاجور", "للأجور"), ("والمكافات", "والمكافآت"), ("الاوضاع", "الأوضاع"),
        ("والاعضاء", "والأعضاء"), ("لاجهزة", "لأجهزة"), ("ولاعضاء", "ولأعضاء"), ("بالاغيار", "بالأغيار"), ("لاعضائه", "لأعضائه"),
        ("تامينات", "تأمينات"), ("باخرين", "بآخرين"), ("باخر", "بآخر"), ("والاصوات", "والأصوات"), ("تراسها", "ترأسها"),
        ("اعدته", "أعدته"), ("واشرت", "وأشرت"), ("واهدافه", "وأهدافه"), ("رايهم", "رأيهم"), ("اسهمهم", "أسهمهم"), ("اسهما", "أسهما"),
        ("بالافضلية", "بالأفضلية"), ("اشرف", "أشرف"), ("باحرفها", "بأحرفها"), ("ولابنائهم", "ولأبنائهم"), ("الماذونين", "المأذونين"),
        ("واهمية", "وأهمية"), ("انجزوه", "أنجزوه"), ("وباغلبية", "وبأغلبية"), ("ويسالون", "ويسألون"),
        ("ابدوا", "أبدوا"), ("اسهمه", "أسهمه"), ("اعادت", "أعادت"), ("اعباؤهم", "أعباؤهم"), ("افرزتها", "أفرزتها"), ("انجزتها", "أنجزتها"),
        ("انجزوا", "أنجزوا"), ("اوكلتها", "أوكلتها"), ("باسهم", "بأسهم"), ("باسهمها", "بأسهمها"), ("بالاداءات", "بالأداءات"),
        ("كانها", "كأنها"), ("لارقام", "لأرقام"), ("لازواجهم", "لأزواجهم"), ("لاسهمها", "لأسهمها"), ("لاسهمهم", "لأسهمهم"),
        ("لاصهارهم", "لأصهارهم"), ("لاقربائهم", "لأقربائهم"), ("واثارها", "وآثارها"), ("واعدت", "وأعدت"), ("وافاقها", "وآفاقها"),
        ("واكثر", "وأكثر"), ("احرفها", "أحرفها"), ("اظهرت", "أظهرت"), ("اعبائه", "أعبائه"), ("التاسيسي", "التأسيسي"),
        ("انصبتها", "أنصبتها"), ("باهليته", "بأهليته"), ("للانصبة", "للأنصبة"), ("التك تم", "التكتم"),
        # كلمات فصل الخط بين قطعها
        ("ولا زواج هم", "ولأزواجهم"), ("الت إليها", "آلت إليها"), ("بمقر ها", "بمقرها"), ("مستخرج ات ها", "مستخرجاتها"),
        ("مستخرج ات", "مستخرجات"), ("التحويل ات", "التحويلات"), ("المغير ة", "المغيرة"), ("يرتكب ون ها", "يرتكبونها"),
        ("اعتماد ات", "اعتمادات"), ("الاكتتاب ات", "الاكتتابات"), ("اقتر اع", "اقتراع"), ("ت رجع", "ترجع"), ("مداولات ها", "مداولاتها"),
        ("الم تغي بين", "المتغيبين"), ("العم لي ات", "العمليات"), ("مراقب ات", "مراقبات"), ("يك تتب", "يكتتب"), ("اك تتاب", "اكتتاب"),
        ("مك تسبة", "مكتسبة"), ("والأجر د", "والجرد"))] + [
    (r"(?<![\u0621-\u064A])و (?=[\u0621-\u064A])", "و"),          # الواو العاطفة لا تنفصل عما بعدها («و كذلك»)
    (r"(?<![\u0621-\u064A])(على|يجب|شريطة|بشرط) إلا (?=[يت])", r"\1 ألا ")]   # «على الا يقل» = ألا، لا «إلا»

# كلمات فصلها الاستخراج عن لواحقها أو عن «ال» («الاكتتاب ات»، «مداولات ها»، «ال مراجع ات»، «المعتقل ات»): لا تكون «ات» ولا «ية»
# ولا «ون» ولا «ين» ولا «ة» ولا «ال» كلمة وحدها، و«ها/هم» بعد «ات» ضمير متصل بها. يُطبق على قوانين v8.4 («splits»)؛
# والقطع الثلاث فأكثر بأسمائها قبل القاعدة العامة.
SPLIT_FIXES = [(r"(?<![\u0621-\u064A])" + a + r"(?![\u0621-\u064A])", b) for a, b in (
    ("الم ناقص ات", "المناقصات"), ("الم سابق ات", "المسابقات"), ("المطل وبت ين", "المطلوبتين"), ("العم لي ات", "العمليات"))] + [
    (r"(?<![\u0621-\u064A])ال (?=[\u0621-\u064A])", "ال"),
    (r"(?<=[\u0621-\u064A]) (ات|ية|يات|ة|ون|ين)(?![\u0621-\u064A])", r"\1"),
    (r"(?<=ات) (ها|هم|هن)(?![\u0621-\u064A])", r"\1")]


# «مجموعة القانون الإداري المغربي» (تجميعة بطبقة نص سليمة): نصوص 2015 للقوانين التنظيمية الترابية، والميثاق الوطني للاتمركز الإداري.
# تكتب أرقام القوانين بشرطة (29-11 ← 29.11)، وتلصق رقم البند أو الشرطة بأول الكلمة («-1الجهة» ← «1 - الجهة»)
COMP_AD = "كتاب_مجموعة_القانون_الاداري_المغربي_تجميعة_لاهم_القوانين_ذات_الصلة_بالمادة_الادارية_صفحة_قانون_المنازعات.pdf"
# وعلامة الناشر المائية («(جميع حقوق النشر محفوظة - أرتميس)») تتخلل المواد، وقد ينفصل قوسها الأخير عنها («من )يخلفه»)
COMP_FIXES = [(r"\s*\(?\s*جميع حقوق النشر محف\(?وظة\s*[-–]\s*أرتميس\s*\)?\s*", "\n"), (r"\n{2,}", "\n"), (r"\s+$", ""),
              (r"(?<![\w)])\)(?=[\u0621-\u064A])", ""),
              (r"(?<=رقم )\d{1,3}(?:-\d{2,3}){1,2}(?![\d-])", lambda m: m.group(0).replace("-", ".")),
              (r"(?m)^-(\d{1,2})(?=[\u0621-\u064A])", r"\1 - "), (r"(?m)^-(?=[\u0621-\u064A])", "- "),
              # v8.29: كلمة فصلها الاستخراج («الأعضاء الم تغي بين») في المادة 70 من 111.14 و68 من 112.14 و67 من 113.14، كما في 7.81
              (r"الم تغي بين", "المتغيبين")]

# حواشي نشرات بوابة عدالة (Word): رقم الصفحة آخر الحاشية («- 5 -»)، ونص المادة المحال عليها من المرسوم أو القرار منقولاً
# بعد الإحالة («أنظر المادة 1 من المرسوم رقم 2.12.725 … ص 3174. المادة 1 يعلن عن…»): تبقى الإحالة ويُقص المنقول (قد يكون غُيّر بعد)
ADALA_NOTES = [(r"(?<=[.؛:،)])\s*(?:المادة|الفصل)\s+(?:\d+(?:[-.]\d+)*|الأولى|الأول|الثانية|الثالثة)(?![\d\u0621-\u064A])[\s\S]*$", ""),
               (r"\s*-\s*\d{1,3}\s*-\s*$", "")]
# سطر انكسر بين الشهر والسنة («(10 سبتمبر\n1993)»): السنة وقوسها من التاريخ لا بند جديد
DATE_JOIN = [(r"((?:يناير|فبراير|مارس|أبريل|ماي|مايو|يونيو|يوليو|يوليوز|أغسطس|غشت|سبتمبر|شتنبر|أكتوبر|نوفمبر|نونبر|ديسمبر|دجنبر))"
               r"\n((?:1[3-9]|20)\d\d\))", r"\1 \2")]

# كلمات قطعتها مسافات في الملف نفسه (مواد الحدود 176-1 وما بعدها في 17.97، وثلاث في 15.01)، قوبلت بنصه في pdftotext؛
# وما كان يقطعه split_glued من كلمات سليمة («يرتكب ونها»، «تعديل ات هما») يمنعه noglue
SPLITS_V86 = {
    "kafala": [("يعتبر مه لما الطفل", "يعتبر مهملا الطفل"), ("الزوج ان المسلمان", "الزوجان المسلمان"), ("كان ا يتوليان", "كانا يتوليان")],
    "industrial_property": [("مشك وك", "مشكوك"), ("توح ي بوجود", "توحي بوجود"), ("ظاهر ب الحقوق", "ظاهر بالحقوق"), ("المشار إلى ه", "المشار إليه"),
                            ("بعده ي رفع", "بعده يرفع"), ("من الأح ولا أن ي رخص ب تصدي ر", "من الأحوال أن يرخص بتصدير"), ("والموج ودة", "والموجودة")],
}
SPLITS_V86 = {k: [(re.escape(a).replace("\\ ", r"\s+"), b) for a, b in v] for k, v in SPLITS_V86.items()}   # قد تكون المسافة مزدوجة قبل التنظيف

# 17.97 المحين (موقع وزارة العدل): المواد المضافة تُكتب في الإحالات بالفرع أولاً، بنقطة أو شرطة («المادة 1.43»، «المادة2-17»)،
# فتُرد إلى ترتيبها (43-1، 17-2) في النص والحواشي، ومعها ما يليها في القائمة («المواد 148-2 إلى 5.148»، «و 3.14»).
# الشرطة لا تُقلب إلا إذا كان الثاني 12 فما فوق: لا فرع في هذا القانون يتجاوز 11 («المادة 4-11» صحيحة كما هي)
_IP_ART = r"((?:ال|لل)(?:مادة|مادتين|مواد)(?: من)?)"
_IP_LIST = r"((?:ال|لل)(?:مادتين|مواد)(?: من)? [\d\-]+(?:(?: ?و ?| ?، ?| إلى | أو )[\d\-]+)*(?: ?و ?| ?، ?| إلى | أو ))"
IP_REFS = ([(_IP_ART + r" ?(\d{1,2})\.(\d{1,3})(?![\d.])", r"\1 \3-\2")]
           + [(_IP_LIST + r"(\d{1,2})\.(\d{1,3})(?![\d.])", r"\1\3-\2")] * 3
           + [(_IP_ART + r" ?(\d)\s*-\s*(1[2-9]|[2-9]\d|\d{3})(?![\d.])", r"\1 \3-\2"),
              (r"(المادة \d{1,3}-\d{1,2})-0(?![\d\-])", r"\1")])      # إحالة في أول السطر حوّلها head كأنها عنوان

SOURCES = [
    # «إمضاء ات هم» في الفصل 987-1 كان يُلحم بالمعجم المأخوذ من نص البنك؛ يثبت هنا كي لا يتبدل بتبدل أسئلة البنك
    # v8.9 — الفصلان 618-3 (نصه الجديد) و618-17 (منسوخ) من ج.ر 7526 نفسها (القانون 041.25، الصفحتان 4425-4426 رفعهما المؤلف)
    ("ق.ل.ع", "doc", "قانون الالتزامات والعقود", "obligations", "الفصل", [(R, "4_ONC_Law_ar-MA.pdf", {})],
     {"drop": ["618-3", "618-17"], "patch": "data/texts/patch-doc.json", "fixes": [(r"إمضاء ات هم", "إمضاءاتهم")] + [
         # v8.14: كلمات منقسمة في مصدر 2020 («بيع الث ن ي ا» في الفصول 585 و599 و600 و877، و«الغ بن» 56، و«بالس لم» 112، و«بمط ل» 580)
         (r"(?<![\u0621-\u064A])" + a + r"(?![\u0621-\u064A])", b) for a, b in (
             ("الث ن ي ا", "الثنيا"), ("الغ بن", "الغبن"), ("بالس لم", "بالسلم"), ("وارث ف تطبق", "وارث فتطبق"), ("بمط ل الدائن", "بمطل الدائن"))]
         # v8.30: عناوين الفصول 106-10 إلى 106-14 معكوسة في المصدر («الفصل 10-106») فدخلت في 106-9: تُقطع، ونصها في patch-doc.json
         + [(r"\n(?:الفصل|المادة) 10-106 [\s\S]*$", "")]
         # v8.31: الفصل 505 في مصدر 2020 يجعل حق الحبس «للمشتري»؛ والنص الفرنسي الموحد (بوابة عدالة) «le vendeur a le droit de
         # retenir la totalité des choses vendues»، والفصل 508 بعده «إذا باشر البائع حق الحبس»: فالصحيح «للبائع» كما أكده المؤلف
         + [(r"إذا بيعت عدة أشياء صفقة واحدة، كان للمشتري أن يحبسها", "إذا بيعت عدة أشياء صفقة واحدة، كان للبائع أن يحبسها")]}),
    # القانون 71.24 (ج.ر 7478، 29 يناير 2026): مقتضيات الشيك؛ والمواد 231-1 إلى 231-4 المضافة ليست في صيغة 2019
    ("مدونة التجارة 15.95", "commerce", "مدونة التجارة (القانون 15.95)", "commercial", "المادة", [(R, "3_TradeRecord_ar-MA.pdf", {})],
     {"drop": ["240", "242", "295", "306", "310", "311", "312", "313", "314", "316", "317", "318", "319", "320", "325", "328"]}),
    # v8.9 — الصيغة المحينة بتاريخ 16 يوليو 2026 (Word، 60 صفحة) تحمل 041.25 و42.24 و41.24 و13.18 و69.16 و22.13: المادة 4 بنص ج.ر 7526
    # حرفياً، وحروفها سليمة («الأراضي» لا «الأراشي» كما في ملف 2025). عناوينها «الكتاب الأول: …» و«الفصل الأول: …» (الفصل هنا قسم لا مادة)،
    # والمسار فرع الشجرة. وأسطر تبدأ بـ«جزء»/«الجزء» من نص المواد («وكل جزء منها.» في 166 و«الجزء المفرز…» في 323) ليست عناوين.
    # والفقرة الأولى من المادة 317 كما كتبها القانون 041.25 في الجريدة: «في المسح الطبوغرافي» (الصيغة المحينة أبقت «الطوبوغرافي»).
    # وهمزات وفواصل سقطت أو زادت في رقن هذه الصيغة وحدها، تُرد إلى قراءة الأمانة العامة للحكومة (ملف 2025): «فان»، «او»، «إذ لم»، «بان»،
    # «أجالا»، «شانه»، «إتباع»، «استنفاذ»، «مسؤولا من»، «حق الهواء، والتعلية»، «الهبة، تمليك»؛ وشرطة البنود (U+2010) شرطة عادية كباقي المكتبة.
    # والمادة 228 تحيل على القانون 10.95 الذي نسخه القانون 36.15 (المادة 163: الإحالة عليه تعوَّض بالإحالة على 36.15): حاشية تبين ذلك.
    ("القانون 39.08", "real_rights", "مدونة الحقوق العينية (القانون 39.08)", "real_estate", "المادة",
     [(R, "0808f03f-______________1.11.178__39.08______________________________-1785250244908.pdf", {
         "tree": [r"^(?:فصل تمهيدي|الكتاب )", r"^القسم ", r"^الباب ", r"^الفصل ", r"^الفرع "],
         "sections": r"^(?:فصل تمهيدي|الفصل (?:الأول|الثاني|الثالث|الرابع|الخامس|السادس))\s*:",
         "not_heads": [r"^(?:ال)?جزء\s"]})],
     {"fixes": [(r"المسح الطوبوغرافي", "المسح الطبوغرافي"), ("\u2010", "-"),
                (r"فلاحية فان الثمار", "فلاحية فإن الثمار"), (r"المنتفع به او اعتداء", "المنتفع به أو اعتداء"),
                (r"إذ لم يقم المنتفع بالاعلام", "إذا لم يقم المنتفع بالإعلام"), (r"المناسب فانه يكون", "المناسب فإنه يكون"),
                (r"بان يقيم فيه بنفسه", "بأن يقيم فيه بنفسه"), (r"تمنح أجالا معتدلة", "تمنح آجالا معتدلة"),
                (r"من شانه أن ينقص", "من شأنه أن ينقص"), (r"ينشأ حق الهواء، والتعلية", "ينشأ حق الهواء والتعلية"),
                (r"إتباع", "اتباع"), (r"الهبة، تمليك عقار", "الهبة تمليك عقار"),
                (r"يكون مسؤولا من هذا الهلاك", "يكون مسؤولا عن هذا الهلاك"), (r"استنفاذ الحكم", "استنفاد الحكم"),
                (r"المطال بين", "المطالبين")],     # v8.29: المادة 207 («للدائنين المطال بين»)، كما في 7.81
      "art_notes": {"228": "نُسخ القانون رقم 10.95 المتعلق بالماء بالمادة 163 من القانون رقم 36.15 المتعلق بالماء (الظهير الشريف رقم 1.16.113 "
                           "بتاريخ 10 أغسطس 2016)، ونصت الفقرة الثانية منها على أن الإحالة على القانون رقم 10.95 في النصوص التشريعية "
                           "والتنظيمية الجاري بها العمل تعوَّض بالإحالة على القانون رقم 36.15؛ والمادتان 6 و7 منه تقابلان المادتين 3 و4 "
                           "المذكورتين (تغيّر مجرى الماء لأسباب طبيعية، والمجرى الجديد)."}}),
    ("مدونة الأسرة 70.03", "family", "مدونة الأسرة (القانون 70.03)", "family", "المادة", [(R, "mudawwana-usra.pdf", {})], {}),
    ("القانون 58.25", "civil_proc", "قانون المسطرة المدنية (القانون 58.25)", "civil_proc", "المادة", [(R, "e488000d-_____________________.pdf", {})], {}),
    ("ق.م.ج", "criminal_proc", "قانون المسطرة الجنائية (القانون 22.01 كما غيّره القانون 03.23)", "criminal_proc", "المادة",
     [(R, "قانون_المسطرة_الجنائية_الجديد_2025__مكتبة_امين_اليعقوبي__.pdf", {})], {"quirks": ["sad"],
      # v8.30: كلمات فصلها الاستخراج (39 موضعاً في 32 مادة: «الاستئناف ات» في 231 و253، و«الغرامة التصالح ية» في 383-1،
      # و«المعتقل ون» في 530 و615، و«طرأ ت» في 566…)؛ على حدود الكلمات فلا تمسّ «طرأ تغيير» ولا «الاستئناف اتخاذه»
      "fixes": [(r"(?<![\u0621-\u064A])" + re.escape(a) + r"(?![\u0621-\u064A])", b) for a, b in [
          ("الاستئناف ات", "الاستئنافات"), ("التصالح ية", "التصالحية"), ("التأهيل ية", "التأهيلية"), ("الاجتماعي ات", "الاجتماعيات"),
          ("اجتماعي ات", "اجتماعيات"), ("المعتقل ون", "المعتقلون"), ("الإداري ون", "الإداريون"), ("والاختصاص ات", "والاختصاصات"),
          ("طرأ ت", "طرأت"), ("الإنسان ية", "الإنسانية"), ("للتغيير ات", "للتغييرات"), ("بارتكاب ها", "بارتكابها"),
          ("واسترداد ها", "واستردادها"), ("استجواب هما", "استجوابهما"), ("التطبيق ات", "التطبيقات"), ("يغادر ون ها", "يغادرونها"),
          ("واستدعاء ات", "واستدعاءات"), ("استئناف هم", "استئنافهم"), ("للمستأنف ين", "للمستأنفين"), ("المستأنف ون", "المستأنفون"),
          ("بالاستدعاء ات", "بالاستدعاءات"), ("النفس ان ية", "النفسانية"), ("استنطاق هم", "استنطاقهم"), ("الوزاري ين", "الوزاريين"),
          ("وأسباب هما", "وأسبابهما")]] + [(r"في المادة\s*1- 595 أعلاه", "في المادة 595-1 أعلاه")]}),     # والمادة 595-4 («المادة\n1- 595»)
    ("مدونة الشغل 65.99", "labour", "مدونة الشغل (القانون 65.99)", "labour", "المادة", [(R, "القانون_رقم_65_99_المتعلق_بمدونة_الشغل__1_.pdf", {})],
     {"drop": ["193"]}),
    ("مجموعة القانون الجنائي", "criminal", "مجموعة القانون الجنائي", "criminal", "الفصل", [(R, "مجموعة-القانون-الجنائي-المعدلة-2025.pdf", {})], {}),
    # عناوين الفصول بخط زخرفي لا مقابل عربياً لحروفه: «[ÖË’Ø<12<» = «الفصل 12»؛ وبعد الفصل 180 قرار المجلس الدستوري
    ("دستور 2011", "constitution", "دستور المملكة المغربية (2011)", "constitutional", "الفصل",
     [(R, "constitution_marocaine_2011-ar__1_.pdf", {"head": (r"^<?\[?ÖË’Ø[<\s]*(\d{1,3})[<\s]*$", r"الفصل \1"),
                                                     "tail": r"^قرار للمجلس الدستوري"}),
      (D, "constitution_marocaine_2011-ar__1_.pdf", {})], {}),
    ("القانون 38.15", "judicial_org", "التنظيم القضائي (القانون 38.15)", "judicial_org", "المادة",
     [(R, "ظهير-شريف-رقم-1_22_38-بتنفيذ-القانون-رقم-38_15-المتعلق-بالتنظيم-القضائي__1_.pdf", {})], {}),
    # v8.4 — صيغة رئاسة النيابة العامة (29 أبريل 2019، كما غيّرها 20.19). بعدها: القسم الأول من القانون 19.20 (ج.ر 7006، 22 يوليوز 2021)
    # غيّر المواد 39 و50 و58 و73 و83 و90 مكرر و110 و111 و131 مكرر و163 و294 و296 و298، ونسخ وعوّض 300 إلى 302 وأضاف 301 مكرر والباب
    # الثاني المكرر (105-1 إلى 105-5)، ونسخ القسم الخامس عشر (شركة المساهمة المبسطة، المواد 425-440)؛ والقانون 96.21 (ج.ر 7173، 27 فبراير 2023)
    # غيّر المواد 12 و130 و245 (الأسهم لحاملها). نصا القانونين ليسا بين أيدينا: تُحذف المواد التي مسّاها (القائمة من الصيغة الموطدة في بوابة عدالة).
    # خط Microsoft Uighur في هذه النشرة: «لا» المفردة خريطتها «ل» وعلامة الهمزة مسافة («العمال» = الأعمال، «ل سيما»، «ا حد»):
    # تُصلح الخريطة (tools/fix_tounicode.py، الوضع lamalef) ثم ترد quirk «hamza» الهمزات
    ("القانون 17.95", "sa", "شركات المساهمة (القانون 17.95)", "companies", "المادة",
     [(R, "93c2d487-2-_____-___-17.95-_______-______-________.pdf", {"tufix": "lamalef"})],
     {"splits": True, "quirks": ["hamza", "lamalef"], "fixes": UIGHUR_FIXES,
      "note_fixes": [(r"\s*وحدة الدراسات والتوثيق\s*", " "), (r"(?<![\u0621-\u064A])آ(?![\u0621-\u064A])\s*", "")],
      "drop": ["12", "39", "50", "58", "73", "83", "90 مكرر", "110", "111", "130", "131 مكرر", "163", "245", "294", "296", "298",
               "300", "301", "302"] + [str(n) for n in range(425, 441)]}),
    # المادتان 71 و85 تمّمهما القانونان 44.24 و45.24 (ج.ر 7328، 22 غشت 2024، العدد الذي رفعه المؤلف): نصهما النافذ في data/texts/.
    # والقسم الثاني من القانون 19.20 (ج.ر 7006، 2021) غيّر المادة 1 والفقرة الأولى من المادة 2 وأضاف الباب الثالث المكرر (شركة الأسهم المبسطة،
    # المواد 43-1 إلى 43-15) ونصه ليس بين أيدينا: تُحذف المادتان 1 و2.
    ("القانون 5.96", "companies_other", "شركة التضامن والتوصية والمسؤولية المحدودة والمحاصة (القانون 5.96)", "companies", "المادة",
     [(R, "39843aa9-3-_______-___-5.96-_______-_____-_______-_____-_______-_______.pdf", {"tufix": "lamalef"}), (T, "sharikat_5_96.txt", {})],
     # الخط نفسه (Microsoft Uighur) وعلته: «الجل» و«القل» و«الحكام» = الأجل والأقل والأحكام (انظر 17.95 أعلاه)
     {"splits": True, "quirks": ["hamza", "lamalef"], "drop": ["1", "2"], "patch": "data/texts/patch-companies_other.json",
      "fixes": UIGHUR_FIXES, "note_fixes": [(r"\s*وحدة الدراسات والتوثيق\s*", " ")]}),
    ("ظهير 24 فبراير 1958", "civil_service", "النظام الأساسي العام للوظيفة العمومية (ظهير 24 فبراير 1958)", "administrative", "الفصل",
     [(R, "SGFP_06092024_Ar.pdf", {})], {}),
    ("القانون 18.00", "copropriety", "نظام الملكية المشتركة للعقارات المبنية (القانون 18.00)", "real_estate", "المادة", [(R, "3647cd9f-18_00.pdf", {})],
     {"drop": ["12"], "patch": "data/texts/patch-copropriety.json"}),
    # فصول كثيرة منسوخة (2 إلى 5 و33… بالقانون 14.07)، فالثغرات هنا نسخ لا عناوين ضائعة
    ("ظهير التحفيظ العقاري", "land_registry", "التحفيظ العقاري (ظهير 12 غشت 1913 كما غُيّر وتُمّم)", "real_estate", "الفصل",
     [(R, "04e0233f-______-_______-________-_______.pdf", {})], {"gaps_ok": True}),
    ("القانون 41.90", "admin_courts", "إحداث المحاكم الإدارية (القانون 41.90)", "administrative", "المادة",
     [(R, "94baead7-____-____-___-1.91.225-______-_______-___-41.90-______-______-_____-______.pdf", {})],
     {"repealed": "منسوخ كله بالمادة 644 من القانون 58.25 ابتداء من 24 غشت 2026، وأحكامه المماثلة في القانون 58.25"}),
    ("القانون 42.10", "proximity_courts", "قضاء القرب (القانون 42.10)", "judicial_org", "المادة",
     [(R, "37c07dce-____-____-___-1.11.151-_____-___-42.10-_____-______-____-_____-______-_________.pdf", {})],
     {"drop": ["4", "5", "7", "8", "9", "10", "11", "12", "13"], "gaps_ok": True}),   # نسختها المادة 644 من 58.25 (24 غشت 2026)
    ("القانون 49.16", "commercial_lease", "كراء العقارات للاستعمال التجاري أو الصناعي أو الحرفي (القانون 49.16)", "commercial", "المادة",
     [(R, "6f2691f3-____-________-________-_______-_________-_______-__-_______-__-______.pdf", {})], {}),
    ("القانون 67.12", "residential_lease", "كراء المحلات المعدة للسكنى أو للاستعمال المهني (القانون 67.12)", "obligations", "المادة",
     [(R, "464a2ae0-_______-______-______-__-_________-______.pdf", {})], {}),
    # v8.6: ملفا بوابة عدالة (Word 2010، خريطة أشكال Times New Roman مبدلة: tufix «font») بدل نصي التعرف الضوئي الغائبين.
    # والمادة 19 من 15.01 غيّرها القانون 50.26 (ج.ر 7526، 16 يوليوز 2026) ونصه ليس بين أيدينا: تُحذف ويبقى التنبيه
    ("القانون 15.01", "kafala", "كفالة الأطفال المهملين (القانون 15.01)", "family", "المادة",
     [(R, "4393706c-______________________.pdf", {"tufix": "font", "tree": [r"^الباب "]})],
     # v8.13: نص المادة 19 النافذ (ج.ر 7526، العدد رفعه المؤلف) في data/texts/patch-kafala.json
     {"splits": True, "patch": "data/texts/patch-kafala.json", "note_fixes": ADALA_NOTES, "fixes": DATE_JOIN + SPLITS_V86["kafala"], "noglue": True}),
    ("القانون 18.12", "work_accidents", "التعويض عن حوادث الشغل (القانون 18.12)", "labour", "المادة",
     [(R, "140a04e5-____________________________.pdf", {"tufix": "font", "tree": [r"^القسم ", r"^الباب ", r"^الفرع "]})],
     {"splits": True, "note_fixes": ADALA_NOTES, "fixes": DATE_JOIN, "noglue": True}),
    ("القانون 19.12", "domestic_work", "شروط الشغل والتشغيل المتعلقة بالعاملات والعمال المنزليين (القانون 19.12)", "labour", "المادة",
     [(R, "f2af9882-_____-___-19.12-______-____-_____-________-________-_________-_______-_________.pdf", {})], {"quirks": ["hamza"]}),
    # v8.4 — الصيغة الموطدة للأمانة العامة للحكومة بتاريخ 22 ماي 2025 (بدل نص التعرف الضوئي)
    ("القانون 31.08", "consumer", "تدابير حماية المستهلك (القانون 31.08)", "commercial", "المادة", [(R, "fe7fb843-31_08.pdf", {})], {"splits": True, "quirks": ["sad_poppler", "siin"],
     "fixes": [(r"هومنصوص", "هو منصوص"), (r"الم حس وبين", "المحسوبين")]}),
    # v8.5 — الصيغة المحينة لبوابة عدالة (Word 2010، آخر تعديل فيها القانون 87.18، ج.ر 6806، 22 أغسطس 2019) بدل نص التعرف الضوئي:
    # خريطة أشكال خط Arabic Transparent مبدلة فتُعاد من الخط المضمَّن (tufix «font»)، وشكل المد الذي يرسمه Word لتسوية السطر
    # (الشكلان 1127 و752، خريطتهما «ا») وصلة صفرية العرض؛ والملاحظة المائلة «(عدلت أو تممت…)» تلي عنوان المادة في سطره، فلا حواشي
    # بالخط الصغير («small»)، وتصير الملاحظة حاشية («lead_notes»). والمادة 64-5 بصيغة القانون 43.24 (ج.ر 7328): data/texts/patch-insurance.json
    ("مدونة التأمينات 17.99", "insurance", "مدونة التأمينات (القانون 17.99)", "commercial", "المادة",
     [(R, "1a662434-lqnwn_rqm_17.99_lmtlq_bmdwn_ltmynt_zhyr_shryf_rqm_1.02.238_sdr_fy_25_mn_rjb_1423_3_ktwbr_2002_km_tm_tgyyrh_wttmymh.pdf",
       {"colon_heads": True, "tufix": "font", "cidmap": {"1127": "\u200d", "752": "\u200d"}, "small": False,
        "not_heads": [r"^جزء القسط المحتفظ به"], "keep_lines": r"(?:19|20)\d{2}\)\s*[.،]?",
        # «المادة 229-1.(أضيفت…)» و«المادة 248-2.:»: النقطة بعد الرقم تخفي العنوان عن التقسيم
        "head": [(r"^(المادة \d+-\d+)\s*\.\s*:?\s*(?=\()", r"\1: ")],
        # بعد المادة 339 (منسوخة) ألحق الناشر أحكاماً انتقالية من القوانين المغيِّرة (39.05 و64.12 و59.13 و110.14): ليست من المدونة
        "tail": r"^المادة الثالثة$"})],
     {"splits": True, "lead_notes": True, "patch": "data/texts/patch-insurance.json"}),
    ("القانون 09.08", "personal_data", "حماية الأشخاص الذاتيين تجاه معالجة المعطيات ذات الطابع الشخصي (القانون 09.08)", "administrative", "المادة",
     [(R, "d456903a-Loi-09-08-Ar.pdf", {}), (R, "d456903a-Loi-09-08-Ar.pdf", {"cols": True}), (T, "maatiyat_09_08.txt", {})], {}),
    ("القانون 31.13", "access_info", "الحق في الحصول على المعلومات (القانون 31.13)", "administrative", "المادة",
     [(R, "9d8c776c-____-__-________.pdf", {}), (T, "31_13_maaloumat.txt", {})], {}),
    # القانون 87.21 (ج.ر 7533، 10 غشت 2026 — العدد الذي رفعه المؤلف): غيّر أو تمّم المواد 52 و68 و79 و86 و87 و89 و108 و109 و112
    # و128 إلى 132 و145، ونسخ وعوّض المواد 113 إلى 118 و136 و139، ونسخ المواد 121 و125 (الفقرة الأخيرة) و126 و127،
    # وأضاف 113-1 إلى 113-4 و114-1 و114-2 و127-1 إلى 127-29 و136-1. نشرة 2020 التي بين أيدينا سابقة له. v8.5: المواد المعوَّضة
    # والمضافة (44 مادة) من طبقة نص العدد نفسه في data/texts/patch-credit.json؛ والمغيَّرة جزئياً (كُتبت بنقط مكان ما لم يتغير)
    # والمنسوخة تبقى محذوفة. وسطر «فرع بالمغرب، وجب…» من نص المادة 39 لا عنوان
    ("القانون 103.12", "credit", "مؤسسات الائتمان والهيئات المعتبرة في حكمها (القانون 103.12)", "commercial", "المادة",
     [(R, "8bc562a3-loi-103-12-credit-ar.pdf", {"not_heads": [r"^فرع بالمغرب، وجب"]})],
     {"quirks": ["hamza"], "gaps_ok": True, "patch": "data/texts/patch-credit.json",
      "drop": ["52", "68", "79", "86", "87", "89", "108", "109", "112",
               "121", "125", "126", "127", "128", "129", "130", "131", "132", "145"]}),
    ("مدونة الأوقاف", "awqaf", "مدونة الأوقاف (ظهير 23 فبراير 2010)", "real_estate", "المادة",
     [(R, "f73ab2af-_____-_______.pdf", {}), (T, "awqaf_2010.txt", {})],
     # غيّرها الظهيران 1.19.46 و1.19.47 (ج.ر 6759، 11 مارس 2019) بعد صيغة 2010
     {"quirks": ["hamza"], "gaps_ok": True,
      "drop": ["13", "27", "31", "54", "57", "58", "59", "60", "64", "72", "73", "98", "113", "134", "138", "143"]}),
    ("القانون 80.03", "admin_appeal", "إحداث محاكم استئناف إدارية (القانون 80.03)", "administrative", "المادة",
     [(R, "الظهير-الشريف-رقم-1_06_07-بتنفيذ-القانون-رقم-80_03-المحدثة-بموجبه-محاكم-استئناف-إدارية.pdf", {"cols": True}),
      (R, "الظهير-الشريف-رقم-1_06_07-بتنفيذ-القانون-رقم-80_03-المحدثة-بموجبه-محاكم-استئناف-إدارية.pdf", {})],
     {"repealed": "منسوخ كله بالمادة 644 من القانون 58.25 ابتداء من 24 غشت 2026، وأحكامه المماثلة في القانون 58.25"}),
    # v8.6: خط ج.ر 6866 يرسم القوس مكان المسافة («المادة(2») فلا تُعرف العناوين (paren_space)، ثم يُرد القوس الأول للأرقام
    # («خمس 5)» ← «خمس (5)»). والملف خمس صفحات من العدد (ص 1626-1630): المواد 1 إلى 25 من 35
    ("القانون 55.19", "simplification", "تبسيط المساطر والإجراءات الإدارية (القانون 55.19)", "local_gov", "المادة",
     [(R, "القانون_رقم_19-55_المتعلق_بتبسيط_المساطر_والإجراءات_الإدارية.pdf", {"cols": True, "paren_space": True, "tree": [r"^الباب "]})],
     {"splits": True, "quirks": ["siin"], "fixes": [(r"(?<=[\u0621-\u064A] )(\d{1,3})\)", r"(\1)")], "noglue": True}),
    ("القانون 36.21", "civil_status", "الحالة المدنية (القانون 36.21)", "family", "المادة",
     [(R, "1eaaa27a-Dahir_n__1.21.81_en_date_du_14_Juillet_2021_en_application_de_la_loi_36.21_relative___l__tat_civil.pdf", {"cols": True})],
     {"quirks": ["sad"], "patch": "data/texts/patch-civil_status.json"}),   # فقرتها الرابعة بنص 16.25 (ج.ر 7478، رفعه المؤلف في v8.13)
    ("القانون 97.15", "strike", "القانون التنظيمي لممارسة حق الإضراب (القانون 97.15)", "labour", "المادة",
     [(R, "80f0c616-97-15-Ar.pdf", {"cols": True}), (R, "80f0c616-97-15-Ar.pdf", {})], {}),
    # v8.5: ظهير القانون 01.24 الذي يليه في الصفحة نفسها كان يلتحق بالمادة 204 (BO_TAIL)، والأحرف الملتبسة تُصحح من pdftotext
    ("القانون 051.26", "adoul", "تنظيم مهنة العدول (القانون 051.26)", "judicial_org", "المادة",
     [(R, "da5b606c-BO_7533_Ar.pdf", {"cols": True, "pages": (37, 67), "tail": BO_TAIL, "drop_lines": BO_HEAD})],
     {"quirks": ["alef_sin"], "pop_align": True, "splits": True,
      "fixes": [(r"(?<![\u0621-\u064A])الم تلقي ين(?![\u0621-\u064A])", "المتلقيين")] + BO26_FIXES}),
    # v8.3 — نصوص العقاري التي رفعها المؤلف (24 نونبر 2026)
    ("القانون 12.90", "urbanism", "التعمير (القانون 12.90)", "real_estate", "المادة",
     [(R, "83ec5396-___________________.pdf", {"colon_heads": True})],
     # النسخة المرفوعة صيغة 1992: غيّر القانون 66.12 (ج.ر. 6501، 19 شتنبر 2016) المواد 40 و41 و55، ونسخ الباب الرابع (64 إلى 80) وعوّضه
     {"drop": ["40", "41", "55"] + [str(n) for n in range(64, 81)], "gaps_ok": True, "nopath": True,
      "fixes": [(r"ال مت طلبات", "المتطلبات"), (r"المهندس ين", "المهندسين"), (r"المعماري ين", "المعماريين"), (r"استخدام ها", "استخدامها")]}),
    ("المرسوم 2.13.18", "registry_proc", "إجراءات التحفيظ العقاري (المرسوم 2.13.18)", "real_estate", "المادة",
     [(R, "d47ea1da-_____-14-______-2014-__-___-_______-_______-_______.pdf", {})],
     {"quirks": ["sad_poppler"], "fixes": [   # الألف الساقطة من «لا» في هذا الخط، وسطر مفكك في المادة 21 (ص 133 من التجميعة)
         (r"التس اميم العقارية لأنه ائية والتعدي لات اللاحقة، عن د القتس اء،", "التصاميم العقارية النهائية والتعديلات اللاحقة، عند الاقتضاء،"),
         (r"\bالقتساء\b", "الاقتضاء"), (r"\bلحتساب\b", "لاحتساب"), (r"في حالت مبررة", "في حالات مبررة"), (r"ك لما", "كلما")],
      # المادتان 12 و26 غيّرهما المرسوم 2.21.605 (30 نوفمبر 2021، النسخ الإلكترونية) ونص هذا الملف سابق له (2017): لا تدخلان المكتبة
      "drop": ["12", "26"], "gaps_ok": True}),
    ("المرسوم 2.18.181", "registry_digital", "التدبير الإلكتروني لعمليات التحفيظ العقاري (المرسوم 2.18.181)", "real_estate", "المادة",
     [(R, "a6c740bb-_______-______-__-10-______-2018-___-___-______-_______.pdf", {"tufix": "map", "cidmap": SAKKAL_181})],
     # طبعة 2022 من الوكالة: النص كما غيّره المرسوم 2.21.604 (30 نوفمبر 2021)؛ المادة 16 نسخت به، وعناوين الأقسام لا يوثق باستخراجها
     {"drop": ["16"], "gaps_ok": True, "nopath": True, "fixes": [
         (r"للوث ائق", "للوثائق"), (r"المودع ة", "المودعة"), (r"المعني ب الأمر", "المعني بالأمر"), (r"المعدة ل ذلك", "المعدة لذلك")]}),
    ("المرسوم 2.16.375", "registry_fees", "تعريفة وجيبات المحافظة العقارية (المرسوم 2.16.375)", "real_estate", "المادة",
     [(R, "420f261a-Tarifs.pdf", {"cols": True, "arcol": True, "leaders": True,
                                  "head": [(r"^(المادة) الرابعة", r"\1 4"), (r"^(المادة) الخامسة", r"\1 5")]})],
     {"nopath": True, "fixes": [(r"الم ست وفاة", "المستوفاة"), (r"%(\d+(?:٫\d+)?)", r"\1 %"), (r"(?m)([؛.])\.+$", r"\1"),
                                (r"(?<=[^\d\s.])\.{2,3}(?=\d)", ": "), (r"(\d)٫(\d)", r"\1,\2")]}),
    ("القانون 58.00", "ancfcc", "الوكالة الوطنية للمحافظة العقارية والمسح العقاري والخرائطية (القانون 58.00)", "real_estate", "المادة",
     [(R, "ae896e3a-2.pdf", {"tufix": "font"})],
     {"fixes": [(r"الوك آلة", "الوكالة"), (r"رج ح", "رجح"), (r"(?s)\s*ظهير شريف رقم 1\.02\.125 صادر في فاتح ربيع الآخر.*$", "")]}),
    # ---- v8.4 — القوانين التي رفعها المؤلف في 5 دجنبر 2026 ----
    # صيغ موطدة للأمانة العامة للحكومة (طبقة نص سليمة)
    ("القانون 25.90", "subdivisions", "التجزئات العقارية والمجموعات السكنية وتقسيم العقارات (القانون 25.90)", "real_estate", "المادة",
     [(R, "cc733164-25_90.pdf", {})], {"splits": True, "quirks": ["sad_poppler", "siin"], "fixes": [(r"مهندضي", "مهندسي")]}),                                 # صيغة شتنبر 2026، فيها تعديل 34.21 (ج.ر 7533)
    ("القانون 100.13", "cspj", "المجلس الأعلى للسلطة القضائية (القانون التنظيمي 100.13)", "judicial_org", "المادة",
     [(R, "bb14e440-100_13.pdf", {})], {"splits": True, "quirks": ["sad_poppler", "siin"],
                                        "fixes": [(r"الم تغي بين", "المتغيبين")]}),     # v8.29: المادة 43 («عدد الم تغي بين»)                                # صيغة 23 ماي 2025، فيها تعديل 13.22
    ("القانون 106.13", "judges", "النظام الأساسي للقضاة (القانون التنظيمي 106.13)", "judicial_org", "المادة",
     [(R, "262c787f-106_13.pdf", {})], {"splits": True, "quirks": ["sad_poppler", "siin"]}),                                # صيغة 23 شتنبر 2025، فيها تعديلا 14.22 و09.25
    # المرسوم كما نُشر (ج.ر 7176، 2023)؛ الملاحق (لوائح الأعمال) غيّرتها قرارات وزارية بعده، فلا تدخل المكتبة (تقطعها «الملحق رقم 1»)؛
    # وجدول مبالغ المادة 23 (الإشهار أربعين يوماً) غيّره القرار 441.26 (ج.ر 7495، 30 مارس 2026) ونصه ليس بين أيدينا: تُحذف المادة 23.
    ("المرسوم 2.22.431", "procurement", "الصفقات العمومية (المرسوم 2.22.431)", "administrative", "المادة",
     [(R, "0110ee35-446daa45-5b17-4a2a-bca4-1f2af9d40833.pdf", {"titles": True})],
     {"splits": True, "drop": ["23"], "fixes": [(r"ت ف ص ي ل فرعي", "تفصيل فرعي"), (r"«ق ر ئ وق بل\s*»", "«قرئ وقبل»"), (r"ن س ب مساحات", "نسب مساحات"),
                                (r"\(éPlan côt\)", "(Plan côté)"), (r"Savoi\s*", "")]   # «Savoi» نص مخفي في الملف، لا في الصفحة
      # كلمات فرّقها الشكل المرسوم عليها («يُعد» ← «ي عد»)، وقوبلت كلها بصور الصفحات
      + [(r"(?<![\u0621-\u064A])" + a, b) for a, b in (
          ("م نتج", "منتج"), ("ي عد", "يعد"), ("ال ح دان", "الحدان"), ("ي بين", "يبين"), ("ي نشر", "ينشر"), ("ي وقع", "يوقع"),
          ("ال مت طلبات", "المتطلبات"), ("ت ستأنف", "تستأنف"), ("ت ضمن", "تضمن"), ("ي حتسب", "يحتسب"), ("ت حتسب", "تحتسب"),
          ("ي ضاف", "يضاف"), ("ي دلون", "يدلون"), ("منص بة", "منصبة"), ("وم ب ر رة", "ومبررة"), ("ر ت بت", "رتبت"),
          ("والعم ود ية", "والعمودية"), ("ي سجل", "يسجل"), ("ولا مسل مي ن", "والمسلمين"), ("ي قدم", "يقدم"),
          ("المشتري ات", "المشتريات"), ("الحيوان ية", "الحيوانية"),
          ("الم تغي بين", "المتغيبين"),     # v8.29: المواد 39 و56 و64 و81 و107 و125 («الأعضاء الم تغي بين»)
          # أخطاء رقن في النشرة نفسها (لا في الاستخراج)
          ("المؤشر ت", "المؤشرات"), ("المشركة", "المشتركة"), ("الدارسات", "الدراسات"), ("عل (?=العمل|القيمة)", "على "), ("الوزرة", "الوزارة"), ("طرت", "طرأت"))]
      # معادلة الثمن المرجعي (المادة 44) كسر مرسوم لا يُستخرج: تُكتب في سطر واحد كما في الصفحة 64-65
      + [(r"مجموع العروض المالية \(\) \+ E عدد العروض المالية =P", "P = [E + (مجموع العروض المالية ÷ عدد العروض المالية)] ÷ 2")]}),
    # نشرة وزارة العدل (Word 2010): أرقام الخط مبدلة في طبقة النص («18.2» = 7.81) فتُعاد خريطته من الخط المضمَّن (tools/fix_tounicode.py)؛
    # والفصل 62 نسخته وعوّضته المادة 642 من القانون 58.25 (ج.ر 7485، العدد الذي رفعه المؤلف): نصه النافذ في data/texts/.
    ("القانون 7.81", "expropriation", "نزع الملكية لأجل المنفعة العامة وبالاحتلال المؤقت (القانون 7.81)", "administrative", "الفصل",
     [(R, "0e93bfc5-38.pdf", {"tufix": "font", "foot": r"^\d{1,3}\s*-\s*(?:حلت|ظهير|قانون|القانون|مرسوم|المرسوم|الظهير|تنص|يراجع)\b"})],
     {"splits": True, "patch": "data/texts/patch-expropriation.json",
      # ذيول حواش منقولة من الصفحة السابقة بلا رقم (الحاشية 7 في الفصل 12، وتعليق الناشر على الفصل 8 من ظهير 1952 في الفصل 24،
      # والحاشية 22 في الفصل 26، و«27 - نفس الملاحظة السابقة» في الفصل 37)، ثم خاتمة ظهير التنفيذ بعد الفصل 70
      "fixes": [(r"\n- رئيس المجلس الجماعي إذا كان القائم بنزع الملكية جماعة حضرية[^\n]*\n- عامل الإقليم أو العمالة إذا كان القائم"
                 r" بنزع الملكية[^\n]*\n- الوزير المعني بالأمر بعد استشارة وزير الداخلية في الحالات غير المشار إليها أعلاه\"\.", ""),
                (r"\nوتجدر الإشارة على أن الفقرة الرابعة من الفصل 8 من ظهير 30 يوليوز 1952(?s:.*)$", ""),
                (r"\nوالمحضر بواسطة عون التنفيذ إلى رئيس المحكمة الابتدائية[^\n]*على نفقة الحاجز\"\.", ""),
                (r"\n27 - نفس الملاحظة السابقة\.\n", " "),
                (r"\nالفصل الثاني - ينشر ظهيرنا الشريف هذا بالجريدة الرسمية\.(?s:.*)$", ""),
                # v8.29: كلمات فصلها الاستخراج، قوبلت بالصيغة المحينة بتاريخ 23 فبراير 2026 (aff2a2b7، بوابة عدالة) التي رفعها المؤلف
                # في 26 دجنبر 2026: طابقتها المكتبة مادة مادة (الفروق رسم همزة «الإدارية» والترقيم وحده)؛ وتبقى نشرة 2011 مصدر الاستخراج
                # لأن همزاتها مرسومة، والفصل 62 بصيغة المادة 642 من 58.25 من الرقع
                (r"المذكور ان\b", "المذكوران"), (r"المطال بين", "المطالبين"), (r"الم تغي بين", "المتغيبين")]}),
    # من أعداد الجريدة الرسمية نفسها: عناوينها بخط عريض مكسور الخريطة («ظهير ش7يف»، «غحكام») فلا مسار، وخط آخر يرسم المسافة «(»
    ("القانون 10.23", "prisons", "تنظيم وتدبير المؤسسات السجنية (القانون 10.23)", "criminal", "المادة",
     [(R, "a4203360-BO_7328_Ar.pdf", {"cols": True, "pages": (9, 36), "paren_space": True, "tail": r"^ظهير ش\S*يف رقم", "drop_lines": BO_HEAD})],
     {"splits": True, "nopath": True, "quirks": ["siin"], "fixes": [(r"(?<=في )الهواء الطلاق(?![\u0621-\u064A])", "الهواء الطلق"),   # v8.14: «الطلق» صحّحها المعجم «الطلاق» (المادة 130)
                                (r"(?m)^-\s*\(?\s*سند\s*\(?\s*الاعتقال\s*\(?\s*:\s*\(?\s*", "- سند الاعتقال: "),
                                (r"(?m)^-\s*\(?\s*المعتقل\s*\(?\s*الأجنبي\s*\(?\s*:\s*", "- المعتقل الأجنبي: "),
                                (r"(?m)^-\s*\(?\s*المعتقل\s*\(?\s*المؤقت\s*\(?\s*:\s*", "- المعتقل المؤقت: "),
                                (r"(?m)^-\s*\(?\s*المعتقل\s*\(?\s*:\s*", "- المعتقل: "),
                                (r"(?m)^-\s*\(?\s*ال ئات في وضعية هشاشة\s*\(?\s*:\s*", "- الفئات في وضعية هشاشة: "),
                                (r"(?m)^-\s*\(?\s*الإدارة المكل ة بالسجون\s*\(?\s*:\s*", "- الإدارة المكلفة بالسجون: "),
                                (r"(?m)^-\s*\(?\s*الموظف\s*\(?\s*:\s*", "- الموظف: "),
                                (r"الأخ2اء من الدرجة (الأولى|الثانية|الثالثة)\s*\(?\s*:", r"الأخطاء من الدرجة \1:"),
                                (r"تدابير من الدرجة (الأولى|الثانية|الثالثة)\s*\(?\s*:", r"تدابير من الدرجة \1:"), (r"بهم0$", "بهم.")]}),
    ("المرسوم 2.25.386", "alt_penalties", "كيفيات تطبيق العقوبات البديلة (المرسوم 2.25.386)", "criminal", "المادة",
     [(R, "324cc1f7-BO_7431_Ar.pdf", {"cols": True, "pages": (4, 15), "paren_space": True, "tail": r"^وحرر بالرباط", "drop_lines": BO_HEAD})],
     {"splits": True, "nopath": True, "quirks": ["siin"]}),
    # نص 2015 من «مجموعة القانون الإداري المغربي» (طبقة نص سليمة، ص 4-46؛ تكتب أرقام القوانين بشرطة: 29-11 ← 29.11)،
    # ومعه ما غيّره أو عوّضه القانون التنظيمي 031.26 (ج.ر 7533، وصور صفحاتها من المؤلف): data/texts/patch-regions.json
    ("القانون التنظيمي 111.14", "regions", "الجهات (القانون التنظيمي 111.14)", "local_gov", "المادة",
     [(R, COMP_AD, {"pages": (3, 46), "head_after": [(r"^المادة 175$", r"^المادة 76$", "المادة 176")]})],
     {"splits": True, "patch": "data/texts/patch-regions.json", "fixes": COMP_FIXES}),
    # منقول يدوياً من صور الجريدة الرسمية (لا طبقة نص) ومقابل بها: data/texts/istirjaa.json
    ("ظهير الاسترجاع (1973)", "istirjaa", "نقل ملكية العقارات الفلاحية المملوكة للأجانب إلى الدولة (ظهير 1.73.213)", "real_estate", "الفصل",
     [(J, "istirjaa.json", {})], {}),
    # ---- v8.5 — الملفات التي رفعها المؤلف في 5 دجنبر 2026 (الدفعة الثانية) ----
    # القانونان التنظيميان للعمالات والأقاليم وللجماعات بنص 2015 من التجميعة نفسها (لم يُغيّرا بعد إلى ج.ر 7533)، والصفحات
    # مقصورة على نسخة واحدة من كل قانون (في الكتاب نسخة ثانية من 112.14 في ص 86-123 تخلط المسارات)
    ("القانون التنظيمي 112.14", "provinces", "العمالات والأقاليم (القانون التنظيمي 112.14)", "local_gov", "المادة",
     [(R, COMP_AD, {"pages": (47, 85)})], {"splits": True, "fixes": COMP_FIXES}),
    # المادة 94 مبتورة آخرها والمادة 95 ساقطة من الكتاب (ص 160): نصهما من ج.ر 6380 (الملف الذي رفعه المؤلف) في data/texts/patch-communes.json
    ("القانون التنظيمي 113.14", "communes", "الجماعات (القانون التنظيمي 113.14)", "local_gov", "المادة",
     [(R, COMP_AD, {"pages": (123, 174), "bidi_ends": True,
                    "not_heads": [r"^كتاب مع إشعار بالتسلم،", r"^الجزء الثاني من الميزانية،"]})],
     {"splits": True, "fixes": COMP_FIXES, "patch": "data/texts/patch-communes.json"}),
    # ملف المؤلف (decret_2.17.618_Ar) صور بلا طبقة نص؛ ونص التجميعة هو المنشور في ج.ر 6738 (27 دجنبر 2018) ولم يُغيَّر
    ("المرسوم 2.17.618", "deconcentration", "الميثاق الوطني للاتمركز الإداري (المرسوم 2.17.618)", "administrative", "المادة",
     [(R, COMP_AD, {"pages": (210, 222), "tail": r"^وحرر بالرباط", "not_heads": [r"^الفرع الأول من الباب الرابع من هذا المرسوم، على أن"]})],
     {"splits": True, "fixes": COMP_FIXES}),
    # ج.ر 7006 (22 يوليوز 2021): الميثاق، ثم ظهير القانون 62.19 الذي يليه في العدد (عنوانه بخط مكسور: يقطعه «ظهير شريف رقم»)
    ("القانون 54.19", "public_services", "ميثاق المرافق العمومية (القانون 54.19)", "administrative", "المادة",
     [(R, "f5b30960-Dahir_n__1.21.58_en_date_du_14_Juillet_2021_en_application_de_la_loi_n__54.19_portant_Charte_des_services_publics.pdf",
       {"cols": True, "tail": BO_TAIL, "drop_lines": BO_HEAD})],
     {"splits": True, "quirks": ["siin"], "pop_align": True,
      # تعاريف المادة 2 بخط عريض مكسور الخريطة («لمرفق(عام(»): تُكتب كما في صورة الصفحة
      "fixes": [(r"(?m)^-\s*[^\n:]*?فق\(عم2م12\(:\s*", "- المرافق العمومية: "), (r"(?m)^-\s*لمرفق\(عام\(:\s*", "- المرفق العام: "),
                (r"(?m)^-\s*لأجهزة\(عم2م12\(:\(?\s*", "- الأجهزة العمومية: "), (r"(?m)^-\s*وخدم1\(عم2م12\(:\(?\s*", "- الخدمة العمومية: "),
                (r"(?m)^-\s*لمرتفق\(:\s*", "- المرتفق: "),
                (r"(?m)^-\s*\(?ه2ئات\(لمكلف1\(بمهام\(لمرفق\(عام\(:\s*", "- الهيئات المكلفة بمهام المرفق العام: "),
                (r"والعم ليات", "والعمليات")]}),
    # ج.ر 7533 (10 غشت 2026): القانون 01.24 المتعلق بالخبراء القضائيين، ينسخ القانون 45.00 ويسري بعد ثلاثة أشهر من نشره
    ("القانون 01.24", "experts", "الخبراء القضائيون (القانون 01.24)", "judicial_org", "المادة",
     [(R, "da5b606c-BO_7533_Ar.pdf", {"cols": True, "pages": (66, 76), "tail": BO_TAIL, "drop_lines": BO_HEAD})],
     {"splits": True, "quirks": ["alef_sin"], "pop_align": True, "fixes": BO26_FIXES}),
    # ج.ر 7523 (6 يوليوز 2026): لا يدخل حيز التنفيذ إلا بعد 24 شهراً من نشره (المادة 31)، فيُذكر ذلك في عنوانه وفي حاشية كل مادة؛
    # والتعاريف في المادة 2 بخط عريض مكسور الخريطة (الراء والواو والميم): تُكتب كما في صورة الصفحة
    ("القانون التنظيمي 35.24", "unconstitutionality", "الدفع بعدم دستورية قانون (القانون التنظيمي 35.24 — يسري ابتداء من يوليوز 2028)",
     "constitutional", "المادة",
     [(R, "3bf8c5b6-LO_35.24_ar.pdf", {"cols": True, "paren_space": True, "tail": BO_TAIL, "drop_lines": BO_HEAD})],
     {"splits": True, "quirks": ["siin"], "pop_align": True, "pending": "لم يدخل هذا القانون التنظيمي حيز التنفيذ بعد: يسري بعد انصرام 24 شهراً من نشره في الجريدة الرسمية "
                                 "عدد 7523 بتاريخ 6 يوليوز 2026 (المادة 31)، أي في يوليوز 2028.",
      "fixes": [(r"[اأ]وقان ن [اأ]وذي يدفع أحد أط اف [اأ]ودع ى بعد0 دست ريته", "القانون الذي يدفع أحد أطراف الدعوى بعدم دستوريته"),
                (r"(?m)^ب\) أط اف [اأ]ودع ى", "ب) أطراف الدعوى"),
                (r"دفع أحد الأط اف بعد0 دست رية قان ن", "دفع أحد الأطراف بعدم دستورية قانون")]}),
    # ج.ر 6655 (12 مارس 2018) صور بلا طبقة نص: المواد 1 و9-18 منقولة يدوياً ومقابلة بالصور (data/texts/violence_women.json)؛
    # والمواد 2-8 غيّرت مجموعة القانون الجنائي وقانون المسطرة الجنائية، ونصها النافذ فيهما
    ("القانون 103.13", "violence_women", "محاربة العنف ضد النساء (القانون 103.13)", "criminal", "المادة",
     [(J, "violence_women.json", {})], {"gaps_ok": True}),
    # ج.ر 7533 (ص 5100-5106): يحدث الوكالات الجهوية للتعمير والإسكان ويسري فور تعيين المدير العام للوكالة وانعقاد مجلسها الإداري،
    # وبه تُنسخ ظهائر الوكالات الحضرية (1.93.51 وغيره)
    ("القانون 64.23", "urban_agencies", "الوكالات الجهوية للتعمير والإسكان (القانون 64.23 — يسري بعد تعيين مديرها العام)", "real_estate", "المادة",
     [(R, "da5b606c-BO_7533_Ar.pdf", {"cols": True, "pages": (75, 81), "tail": BO_TAIL, "drop_lines": BO_HEAD})],
     {"splits": True, "quirks": ["alef_sin"], "pop_align": True, "path_sub": [(r"^الباب السابع ← ", "")],
      # البندان العريضان في المادة 12 بخط يرسم القوس مكان المسافة («ب)(في(باب(لأن قات(:»)، وما بقي بعد المحاذاة
      "fixes": BO26_FIXES + [(r"(?m)^أ\(\)\(في\(باب\(الموارد\(:", "أ) في باب الموارد:"), (r"(?m)^ب\)\(في\(باب\(لأن قات\(:", "ب) في باب النفقات:"),
                             (r"لعمالات وسقاليم", "لعمالات وأقاليم"), (r"من سجل ضمان", "من أجل ضمان")],
      "pending": "دخول هذا القانون حيز التنفيذ معلق: يسري فور تعيين المدير العام للوكالة وانعقاد مجلسها الإداري، وابتداء من التاريخ نفسه "
                 "تُنسخ النصوص المخالفة ولا سيما الظهير 1.93.51 المحدث للوكالات الحضرية (ج.ر 7533 بتاريخ 10 غشت 2026)."}),
    # ---- v8.6 — الدفعة الثالثة (5 دجنبر 2026): ملفات بوابة عدالة بصيغة Word ----
    ("القانون 66.23", "lawyers", "تنظيم مهنة المحاماة (القانون 66.23)", "judicial_org", "المادة",
     # olap_space: مسافات مرسومة فوق حروف الكلمة في نشرة Word («لد نهم»، «م ه ني»): ليست مسافات
     [(R, "28fb32fc-_______________________________66.23.pdf", {"olap_space": True, "tree": [r"^القسم ", r"^الباب ", r"^الفرع "],
                                                              "not_heads": [r"^القسم \S+ من هذا القانون"]})],
     # ج.ر. عدد 7536 (20 أغسطس 2026): نافذ من تاريخ نشره، إلا المادتين 12 و39 والبند 11 من المادة 121 (المادة 146)
     {"splits": True, "path_sub": [(r"(ومهامه|ونقيبه) ا(?= ←|$)", r"\1ا")], "note_fixes": ADALA_NOTES, "fixes": DATE_JOIN, "noglue": True,
      "art_notes": {"12": "لا تدخل مقتضيات هذه المادة حيز التنفيذ إلا بعد نشر النصوص التنظيمية اللازمة لتطبيقها في الجريدة الرسمية (المادة 146)؛ وبقية القانون نافذة منذ نشره في ج.ر. عدد 7536 بتاريخ 20 أغسطس 2026.",
                    "39": "لا تدخل مقتضيات هذه المادة حيز التنفيذ إلا بعد نشر النصوص التنظيمية اللازمة لتطبيقها في الجريدة الرسمية (المادة 146)؛ وبقية القانون نافذة منذ نشره في ج.ر. عدد 7536 بتاريخ 20 أغسطس 2026.",
                    "121": "لا تدخل مقتضيات البند 11 من هذه المادة حيز التنفيذ إلا بعد نشر النصوص التنظيمية اللازمة لتطبيقها في الجريدة الرسمية (المادة 146)؛ وبقية القانون نافذة منذ نشره في ج.ر. عدد 7536 بتاريخ 20 أغسطس 2026."}}),
    ("القانون 32.09", "notaries", "تنظيم مهنة التوثيق (القانون 32.09)", "judicial_org", "المادة",
     [(R, "c6186f44-__________________.pdf", {"tufix": "font", "tail": r"^ظهير شريف رقم", "tree": [r"^القسم ", r"^الباب ", r"^الفرع "]})],
     {"splits": True, "note_fixes": ADALA_NOTES, "fixes": DATE_JOIN, "noglue": True}),
    ("القانون 17.97", "industrial_property", "حماية الملكية الصناعية (القانون 17.97)", "commercial", "المادة",
     # المواد المضافة (31.05 و23.13) مكتوبة بالنقطة والفرع أولاً: «المادة 5.4» هي 4-5، و«المادة 1.14» هي 14-1. يُكتب العنوان «4-5-0»
     # (ثلاثة أجزاء) كي لا يقلبه parse_num («4-5» عنده مقلوبة «5-4»)؛ وتُرد الإحالات في النص إلى ترتيبها («المادة 3-17» ← «17-3»)
     # وتحت كل مادة تقريباً حاشية بالخط الصغير فيها نص مادة المرسوم التطبيقي 2.00.368 بين مزدوجين: small=True يعزلها عن المتن،
     # وتُقص من الحاشية فلا يبقى إلا التعديل («تم تغيير المادة 6 أعلاه بمقتضى القانون رقم 23.13») والإحالة إلى المرسوم
     # عناوين الأبواب صور في الملف (لا نص لها): تُدرج من صور صفحاتها؛ و«الفصل السادس: …» هنا قسم لا مادة
     [(R, "6f754579-______________________.pdf", {"tufix": "font", "small": True, "olap_space": True,
                                                   "head": [(r"^(المادة) (\d{1,2})\.(\d{1,3})(?=\s|$)", r"\1 \3-\2-0")],
                                                   "sections": r"^الفصل (?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن):",
                                                   "tree": [r"^الباب ", r"^الفصل ", r"^القسم (?!الفرعي)", r"^القسم الفرعي"],
                                                   "not_heads": [r"^الباب ونطاقها"],
                                                   "inject": [
          (4, r"^الفصل الأول: نطاق الحماية$", "الباب الأول: نطاق الحماية وشروط مزاولة مهنة مستشار الملكية الصناعية وأحكام عامة"),
          (13, r"^الفصل الأول: نطاق التطبيق$", "الباب الثاني: براءات الاختراع"),
          (47, r"^الفصل الأول: نطاق التطبيق$", "الباب الثالث: تصاميم تشكل (طبوغرافية) الدوائر المندمجة"),
          (50, r"^الفصل الأول: نطاق التطبيق$", "الباب الرابع: الرسوم والنماذج الصناعية"),
          (62, r"^الفصل الأول: نطاق التطبيق$", "الباب الخامس: علامات الصنع أو التجارة أو الخدمة"),
          (81, r"^الفصل الأول: الإسم التجاري$", "الباب السادس: الإسم التجاري والبيانات الجغرافية وتسميات المنشأ والمنافسة غير المشروعة"),
          (85, r"^الفصل الأول: الحماية المؤقتة$", "الباب السابع: الحماية المؤقتة في المعارض والمكافآت الصناعية ونظام التاريخ"),
          (91, r"^الفصل الأول: أحكام عامة$", "الباب الثامن: الدعاوي القضائية"),
          (101, r"^المادة 234$", "الباب التاسع: أحكام انتقالية")]})],
     {"splits": True,
      # المرسوم التطبيقي 2.00.368 (7 يونيو 2004)، وكُتب في حاشية واحدة «2.00.386»؛ وسقطت «المادة» من ثلاث إحالات
      "note_fixes": [(r"\s*(?:المادة\s+[\d.\-]+\s*)?\"[\s\S]*$", ""), (r"2\.00\.386", "2.00.368"),
                     (r"^أنظر (\d+) من المرسوم", r"أنظر المادة \1 من المرسوم")] + ADALA_NOTES + IP_REFS,
      "fixes": IP_REFS + DATE_JOIN + SPLITS_V86["industrial_property"], "noglue": True}),
    ("القانون 51.00", "rent_to_own", "الإيجار المفضي إلى تملك العقار (القانون 51.00)", "obligations", "المادة",
     [(R, "b544cb7f-______________________________.pdf", {"tufix": "font", "tree": [r"^الباب "]})],
     # المادة 4 بنص القانون 041.25 (ج.ر 7526) تحل محل نصها القديم في موضعها (أول الباب الثاني: لا حذف قبلها فيضيع مسارها)
     {"splits": True, "note_fixes": ADALA_NOTES, "fixes": DATE_JOIN, "noglue": True, "patch": "data/texts/patch-rent_to_own.json"}),
    # عناوين المواد بالترتيب لا بالأرقام بعد «الثالثة»
    ("القانون 03.01", "reasoning", "إلزام الإدارات العمومية والجماعات المحلية والمؤسسات العمومية بتعليل قراراتها الإدارية (القانون 03.01)",
     "administrative", "المادة",
     [(R, "8ad39015-_____________________________________________________________________________________.pdf",
       {"tufix": "font", "head": [(r"^\W*(المادة)\s+الرابعة\W*$", r"\1 4"), (r"^\W*(المادة)\s+الخامسة\W*$", r"\1 5"),
                                  (r"^\W*(المادة)\s+السادسة\W*$", r"\1 6"), (r"^\W*(المادة)\s+السابعة\W*$", r"\1 7")]})],
     {"splits": True, "note_fixes": ADALA_NOTES, "noglue": True}),
    # ج.ر. عدد 5404 (16 مارس 2006)، بعمودين، بخط «Nadeem» بلا ToUnicode: الحروف من أسماء الرسوم (tufix agl)؛
    # ولكل مادة عنوان بخط المتن («مجال التطبيق»، «تعريف»…)، وتحت «الباب الأول» عنوانه في سطر وحده
    ("القانون 54.05", "delegated_management", "التدبير المفوض للمرافق العامة (القانون 54.05)", "administrative", "المادة",
     [(R, "61f4f680-______________________________________.pdf",
       {"tufix": "agl", "cols": True, "gap": 0.45, "titles": "plain", "sec_join": True, "tree": [r"^الباب "],
        "drop_lines": [r"^الجريدة$", r"^الرسمية$", r"^عدد 5404 - "]})],
     # الفاصلة المنقوطة العربية اسم رسمها «semicolon»؛ وبنود المادة 30 شرطات سقطت مع رقم الصفحة فالتحمت البنود
     {"splits": True, "noglue": True,
      "fixes": [(r" ?;", "؛"),
                (r"(العناصر التالية:\n)(قانون أساسي)", r"\1- \2"),
                (r"؛ (?=منظام يحدد|دليل يصف|نظام يحدد شروط إبرام)", "؛\n- ")]}),
    # ج.ر. عدد 6849 (20 يناير 2020، ص 321-329) صور مسحوبة ضوئياً: نُقل يدوياً بعد تعرف ضوئي قوبل بالصور سطراً سطراً.
    # القانون 62.17 نفسه خارج المكتبة (المرفوع مشروعه لا نصه المنشور)
    ("المرسوم 2.19.973", "collective_lands", "تطبيق القانون 62.17 بشأن الوصاية الإدارية على الجماعات السلالية (المرسوم 2.19.973)",
     "real_estate", "المادة", [(J, "decree_62_17.json", {})], {"patch": "data/texts/patch-collective_lands.json"}),   # المادة 24 بعد المرسوم 2.25.540 (2026)
]


# عناوين مواد بالأعداد الترتيبية مكتوبة حروفاً («المادة الأولى» … «المادة الحادية والعشرون»، «الفصل الثامن عشر»): تُرد إلى أرقامها
# (head) للمواد بعد الثالثة، فما قبلها يعرفه NUM. المؤنث للمادة، والمذكر للفصل؛ والهمزة قد تسقط في النشرة («الاولى»، «الحادى»)
_ORD_UNITS = {1: ("الأولى|الاولى", "الأول|الاول"), 2: ("الثانية", "الثاني"), 3: ("الثالثة", "الثالث"), 4: ("الرابعة", "الرابع"),
              5: ("الخامسة", "الخامس"), 6: ("السادسة", "السادس"), 7: ("السابعة", "السابع"), 8: ("الثامنة", "الثامن"),
              9: ("التاسعة", "التاسع"), 10: ("العاشرة", "العاشر")}
_ORD_TENS = {20: "العشرون|العشرين", 30: "الثلاثون|الثلاثين", 40: "الأربعون|الاربعون|الأربعين|الاربعين", 50: "الخمسون|الخمسين",
             60: "الستون|الستين", 70: "السبعون|السبعين", 80: "الثمانون|الثمانين", 90: "التسعون|التسعين"}


def ordinal_heads(word, upto=99, bis=False):
    """bis (v8.14): يقبل لاحقة «مكرر/مكررة (مرتين)» بعد الترتيب («المادة العشرون مكررة» في صيغة 70.24 لظهير حوادث السير)."""
    fem = word == "المادة"
    out = []
    for n in range(upto, 3, -1):                      # الأطول أولاً («الحادية عشرة» قبل «الحادية»)
        if n <= 10:
            w = _ORD_UNITS[n][0 if fem else 1]
        elif n < 20:
            u = n - 10
            uw = ("الحادية|الحادي|الحادى" if u == 1 else _ORD_UNITS[u][0 if fem else 1])
            w = f"(?:{uw})\\s+(?:{'عشرة' if fem else 'عشر'})"
        else:
            t, u = n // 10 * 10, n % 10
            if u == 0:
                w = _ORD_TENS[t]
            else:
                uw = ("الحادية|الحادي|الحادى" if u == 1 else _ORD_UNITS[u][0 if fem else 1])
                w = f"(?:{uw})\\s+و\\s*(?:{_ORD_TENS[t]})"
        if bis:
            out.append((rf"^\W*({word})\s+(?:{w})(\s+(?:مكرر|مكررة)(?:\s+(?:مرتين|ثلاث\s+مرات))?)?(?=\W*$|\s*[:.\-–])", rf"\1 {n}\2"))
        else:
            out.append((rf"^\W*({word})\s+(?:{w})(?=\W*$|\s*[:.\-–])", rf"\1 {n}"))
    return out


# ---- v8.13 — القوانين التي رفعها المؤلف في 19 دجنبر 2026 (حزمة «New_folder__5_.zip»، تُفك في مجلد يُذكر في QT_CORPUS_SRC) ----
# صيغ الأمانة العامة للحكومة الموطدة (InDesign، «تم إعداد هذه النسخة من أجل تسهيل مقروئية النص»)، كـ25.90 و100.13
SGG = {"splits": True, "quirks": ["sad_poppler", "siin"]}
# نشرات Word المحينة (بوابة عدالة، ورئاسة النيابة العامة 2021 فما بعدها)
WORD = {"splits": True, "note_fixes": ADALA_NOTES, "fixes": DATE_JOIN, "noglue": True}
# نشرات رئاسة النيابة العامة 2019-2020 (سلسلة نصوص قانونية، وحدة الدراسات والتوثيق): خط Microsoft Uighur كـ17.95 و5.96
PP20 = {"splits": True, "quirks": ["hamza", "lamalef"], "fixes": UIGHUR_FIXES + DATE_JOIN, "note_fixes": [(r"\s*وحدة الدراسات والتوثيق\s*", " ")]}
# سطر من متن المادة يبدأ بلفظ قسم («الفرع.»، «الكتاب الثاني من هذا القانون.»، «الجزء الذي تجوز فيه الحوالة»): ليس عنواناً.
# العنوان الحقيقي لفظ القسم ثم ترتيبه ثم نقطتان («الباب الأول: …»)، فكلمة قبل النقطتين تمنع المطابقة هنا.
NOT_SEC_BODY = (r"^(?:ال)?(?:كتاب|قسم|باب|فرع|جزء)\s*[.،؛]",
                r"^(?:ال)?(?:كتاب|قسم|باب|فرع|جزء)(?:\s+[^\s:]+){0,2}\s+(?:من|في|الذي|التي|مراعيا|أعلاه|أدناه|المشار|المذكور)(?:\s|$)")
T_BOOK = [r"^(?:ال)?كتاب ", r"^(?:ال)?قسم (?!الفرعي)", r"^القسم الفرعي ", r"^(?:ال)?باب ", r"^الفصل ", r"^(?:ال)?فرع ", r"^الجزء الفرعي "]
T_PART = [r"^(?:ال)?قسم (?!الفرعي)", r"^(?:ال)?باب ", r"^الفصل ", r"^(?:ال)?فرع "]
# مادة مضافة بفرعها («المادة 28-1») يكتبها ملف الأمانة العامة للحكومة بلا شرطة وبالفرع أولاً («المادة 1 28»)، في العنوان وفي الإحالات
SGG_SUB = [(r"^(المادة) ([1-9])\s+(\d{1,3})\s*$", r"\1 \3-\2")]          # بينهما علامة جدولة في الملف
SGG_SUB_REFS = [(r"((?:المادة|للمادة|بالمادة) )([1-9])\s+(\d{2,3})(?=[\s.،؛:)]|$)", r"\1\3-\2")]
SGG_SRC = {"sec_join": "multi", "titles": True, "head": SGG_SUB + ordinal_heads("المادة")}
SOURCES += [
    # صيغ الأمانة العامة للحكومة
    ("القانون 104.12", "competition", "حرية الأسعار والمنافسة (القانون 104.12)", "commercial", "المادة",
     [(R, "104_12.pdf", {**SGG_SRC, "tree": T_PART})], dict(SGG)),                                     # صيغة 29 نوفمبر 2023 (فيها 40.21)
    ("القانون 86.12", "ppp", "عقود الشراكة بين القطاعين العام والخاص (القانون 86.12)", "administrative", "المادة",
     [(R, "86_12.pdf", {**SGG_SRC, "tree": T_PART})], {**SGG, "fixes": [(r"پ", "ي")] + SGG_SUB_REFS}),                # صيغة 20 سبتمبر 2023؛ «پسند» = يسند
    ("القانون 47.06", "local_tax", "جبايات الجماعات الترابية (القانون 47.06)", "local_gov", "المادة",
     [(R, "47_06.pdf", {**SGG_SRC, "tree": T_BOOK})], dict(SGG)),                                       # صيغة 28 أغسطس 2025
    ("القانون التنظيمي 02.12", "senior_posts", "التعيين في المناصب العليا (القانون التنظيمي 02.12)", "constitutional", "المادة",
     [(R, "02_12.pdf", {**SGG_SRC})], dict(SGG)),                                                     # صيغة سبتمبر 2026
    ("القانون التنظيمي 29.11", "parties", "الأحزاب السياسية (القانون التنظيمي 29.11)", "constitutional", "المادة",
     [(R, "29_11.pdf", {**SGG_SRC, "tree": T_PART})],                                                  # صيغة 29 نوفمبر 2023
     # القانون التنظيمي 54.25 (ج.ر 7478، 29 يناير 2026) غيّر وتمم هذه المواد بنقط مكان ما لم يتغير: تُحذف إلى أن يُدمج نصه (كمدونة التجارة في v8.3)،
     # وعوضت مادته الثانية عبارة «المحكمة الإدارية بالرباط» بعبارة «المحكمة الابتدائية الإدارية بالرباط» في القانون كله
     {**SGG, "gaps_ok": True, "drop": ['6', '8', '10', '11', '12', '13', '23', '31', '32', '36', '38', '40', '41', '42', '43', '44', '45', '47', '49', '66'],
      "fixes": SGG.get("fixes", []) + [(r"المحكمة الإدارية بالرباط", "المحكمة الابتدائية الإدارية بالرباط")]}),
    ("القانون التنظيمي 27.11", "house_reps", "مجلس النواب (القانون التنظيمي 27.11)", "constitutional", "المادة",
     [(R, "27_11.pdf", {**SGG_SRC, "tree": T_PART})],                                                  # صيغة 29 نوفمبر 2023
     # القانون التنظيمي 53.25 (ج.ر 7478، 29 يناير 2026) غيّر وتمم هذه المواد (أغلبها بنقط مكان ما لم يتغير) ونسخ المادة 26: تُحذف إلى أن يُدمج نصه،
     # والمادة 51 المكررة التي أضافها كاملة في الجريدة (ص 792): data/texts/patch-house_reps.json
     {**SGG, "gaps_ok": True, "drop": ['3', '6', '7', '8', '11', '13', '18', '21', '23', '24', '26', '28', '37', '38', '39', '40', '41', '42', '43', '45', '46', '48', '49', '50', '51', '52', '53', '54', '55', '56', '57', '58', '59', '62', '63', '64', '65', '66', '67', '68', '69', '72', '73', '74', '75', '78', '79', '80', '84', '87', '88', '95', '96'], "patch": "data/texts/patch-house_reps.json"}),
    ("القانون التنظيمي 59.11", "local_elections", "انتخاب أعضاء مجالس الجماعات الترابية (القانون التنظيمي 59.11)", "constitutional", "المادة",
     [(R, "59_11.pdf", {**SGG_SRC, "tree": [r"^القسم ", r"^الجزء ", r"^الباب ", r"^الفرع "], "not_heads": NOT_SEC_BODY})], dict(SGG)),                                       # صيغة 29 نوفمبر 2023
    ("القانون التنظيمي 28.11", "house_councillors", "مجلس المستشارين (القانون التنظيمي 28.11)", "constitutional", "المادة",
     [(R, "القانون التنظيمي لمجلس المستشارين.pdf", {**SGG_SRC, "tree": T_PART})], dict(SGG)),          # نشرة مجلس المستشارين (2021)
    # نشرات رئاسة النيابة العامة 2019-2020
    ("القانون 13.97", "gie", "المجموعات ذات النفع الاقتصادي (القانون 13.97)", "companies", "المادة",
     [(R, "4-القانون-رقم-13.97-المتعلق-بالمجموعات-ذات-النفع-الاقتصادي.pdf",
       {"tufix": "lamalef", "head": ordinal_heads("المادة"), "tree": T_PART})],
     {**PP20, "fixes": PP20["fixes"] + [(r"بأي شكل من الإشكال", "بأي شكل من الأشكال")]}),
    ("القانون 112.12", "cooperatives", "التعاونيات (القانون 112.12)", "companies", "المادة",
     [(R, "التعاونيات.pdf", {"tufix": "lamalef", "head": ordinal_heads("المادة") + [(r"^الفصل 68\s*$", "المادة 68")], "tree": T_PART})],
     dict(PP20)),                                                     # عنوان المادة 68 مطبوع «الفصل 68» في النشرة
    ("القانون 88.13", "press", "الصحافة والنشر (القانون 88.13)", "criminal", "المادة",
     [(R, "الصحافة-والنشر-2016.pdf", {"tufix": "lamalef", "head": ordinal_heads("المادة"), "tail": r"^القانون رقم 90\.13",
                                      "tree": [r"^(?:القسم|باب تمهيدي)", r"^الباب ", r"^الفصل ", r"^الفرع "],
                                      "not_heads": [r"^القسم الثالث، المتعلق"]})], dict(PP20)),
    ("ظهير 2 أكتوبر 1984 (حوادث السير)", "road_victims", "تعويض المصابين في حوادث تسببت فيها عربات برية ذات محرك (ظهير 2 أكتوبر 1984)",
     "obligations", "المادة", [(R, "تعويض-المصابين-في-حوادث-السير.pdf", {"tufix": "lamalef", "head": ordinal_heads("المادة", 40),
                                                                       "tail": r"^جدول ملحق بالظهير", "tree": [r"^الباب ", r"^القسم "]})],
     # نشرة يناير 2020 قبل القانون 70.24 (ظهير 1.26.02 بتاريخ 22 يناير 2026، ج.ر 7478 بتاريخ 29 يناير 2026، ص 843-849) الذي غيّر وتمم المواد 1-11
     # و13-16 و18 و19 و21 و25-27 بنقط مكان ما لم يتغير، ونسخ وعوض 17 و20 و22-24، وأضاف 1 مكررة و1 مكررة مرتين و4 مكررة، وعوض الجدول والعنوان:
     # لا يبقى من النص القديم ما يصح عرضه، فيُحجب إلى أن يُدمج نص التعديل
     {**PP20, "hold": "غيّر القانون 70.24 (الجريدة الرسمية عدد 7478 بتاريخ 29 يناير 2026) أغلب مواد هذا الظهير والجدول الملحق به وعنوانه، "
                      "ولا تتوفر صيغة محينة تدمج تعديلاته؛ والنسخة المتاحة (يناير 2020) سابقة له"}),
    ("القانون 62.99", "financial_courts", "مدونة المحاكم المالية (القانون 62.99)", "administrative", "المادة",
     [(R, "مدونة-المحاكم-المالية.pdf", {"tufix": "lamalef", "tree": T_BOOK, "not_heads": [r"^الكتاب حيز", r"^الكتاب،"]})],
     {**PP20, "fixes": PP20["fixes"] + [(r"الباب الأولى:", "الباب الأول:")]}),       # عناوين الكتب ليست في النشرة
    ("ظهير 27 يوليوز 1972", "social_security", "نظام الضمان الاجتماعي (ظهير 27 يوليوز 1972)", "labour", "الفصل",
     [(R, "نظام-الضمان-الاجتماعي.pdf", {"tufix": "lamalef", "tree": [r"^الجزء", r"^الباب "]})],
     {**PP20, "fixes": PP20["fixes"] + [(r"يجر ي", "يجري"), (r"الجزء- الخامس: التعويضيات", "الجزء الخامس: التعويضات")]}),
    # نشرات Word
    ("القانون 95.17", "arbitration", "التحكيم والوساطة الاتفاقية (القانون 95.17)", "civil_proc", "المادة",
     [(R, "التحكيم-وساطة.pdf", {"head": ordinal_heads("المادة"), "tree": T_PART})],               # نشرة شتنبر 2026
     {**WORD, "fixes": WORD["fixes"] + [(r"»\s*([^«»\n]{1,60}?)\s*«\s*:", r"«\1»:"), (r"القسم الأول: التحكيمي", "القسم الأول: التحكيم")]}),
    ("ظهير 15 نونبر 1958 (الجمعيات)", "associations", "حق تأسيس الجمعيات (ظهير 15 نونبر 1958)", "administrative", "الفصل",
     [(R, "Law_on Association_AR.pdf", {"tree": [r"^الجزء "], "not_heads": NOT_SEC_BODY})], dict(WORD)),               # صيغة 24 أكتوبر 2011
    ("القانون 61.99", "accountability", "مسؤولية الآمرين بالصرف والمراقبين والمحاسبين العموميين (القانون 61.99)", "administrative", "المادة",
     [(R, "loi-61-99-AR.pdf", {"tree": [r"^الفصل "], "sections": r"^الفصل (?:الأول|الثاني|الثالث|الرابع|الخامس)$"})], dict(WORD)),
    ("القانون 43.20", "trust_services", "خدمات الثقة بشأن المعاملات الإلكترونية (القانون 43.20)", "commercial", "المادة",
     [(R, "خدمات الثقة بشأن المعاملات الالكترونية.pdf", {"head": ordinal_heads("المادة"), "tree": [r"^(?:قسم تمهيدي|القسم )", r"^الباب ", r"^الفرع "]})],
     dict(WORD)),
    ("قانون الجنسية المغربية", "nationality", "قانون الجنسية المغربية (ظهير 6 شتنبر 1958)", "family", "الفصل",
     [(R, "قانون الجنسية.pdf", {"tufix": "font", "head": ordinal_heads("الفصل", 60), "colon_heads": True,
                                "tree": [r"^الباب ", r"^القسم "]})], dict(WORD)),          # «الفصل 37: في الدفع…» عنوان لا إحالة
    ("القانون 108.13", "military_justice", "القضاء العسكري (القانون 108.13)", "criminal_proc", "المادة",
     [(R, "قانون_القضاء_العسكري_(المغرب)_رقم_108.13.pdf", {"head": ordinal_heads("المادة"),
                                                            "tree": [r"^(?:كتاب تمهيدي|الكتاب )", r"^القسم ", r"^الباب "]})], dict(WORD)),
    ("القانون 52.05", "road_code", "مدونة السير على الطرق (القانون 52.05)", "criminal", "المادة",
     [(R, "مدونة السير على الطرق.pdf", {"tufix": "font", "tree": T_BOOK, "sha": "078cda64a8453cba"})],   # v8.14: لا نشرة 2025 بالاسم نفسه
     {**WORD, "fixes": WORD["fixes"] + [(r"سنواتوبغرامة", "سنوات وبغرامة"), (r"لمركبةأو", "لمركبة أو"), (r"تسجيلأوسندملكية", "تسجيل أو سند ملكية"),
                                        (r"التسجيلأو", "التسجيل أو"),
                                        # v8.14: الإصلاح المعجمي جعل «الخلفية» (الأضواء وصفيحة التسجيل والمقطورة) «الخلافية» في المواد 47 و64 و185
                                        (r"(?<![\u0621-\u064A])الخلافية(?![\u0621-\u064A])", "الخلفية")]}),
    ("القانون 43.05", "money_laundering", "مكافحة غسل الأموال (القانون 43.05)", "criminal", "المادة",
     [(R, "مكافحة غسل الأموال.pdf", {"head": ordinal_heads("المادة"), "tree": T_BOOK})],
     # المادة الأولى من القانون تمم مجموعة القانون الجنائي بالفصول 574-1 إلى 574-7 (نصها في المكتبة)، والمادة 2 فيها الباب الثاني
     # («الوقاية من غسل الأموال») بمواد مرقمة من جديد (1 إلى 38): هي التي تُعرض، وبها يُستشهد
     {**WORD, "art_notes": {"1": "المادة الأولى من القانون رقم 43.05 تمم مجموعة القانون الجنائي بالفرع السادس مكرر (غسل الأموال، الفصول 574-1 إلى 574-7)، "
                                 "ونصها النافذ في مجموعة القانون الجنائي؛ والمواد المعروضة هنا مواد الباب الثاني («الوقاية من غسل الأموال») بترقيمها في النص المحين."}}),
    ("القانون 50.00", "translators", "التراجمة المقبولون لدى المحاكم (القانون 50.00)", "judicial_org", "المادة",
     [(R, "التراجمة المقبولون لدى المحاكم.pdf", {"tufix": "font", "head": ordinal_heads("المادة"), "tree": T_PART})], dict(WORD)),
    ("القانون التنظيمي 64.14", "motions", "تقديم الملتمسات في مجال التشريع (القانون التنظيمي 64.14)", "constitutional", "المادة",
     [(R, "الإطار-القانوني-للملتمسات-نسخة-محينة.pdf", {"cols": True, "head": ordinal_heads("المادة"), "tree": [r"^الباب "]})],
     {**WORD, "fixes": WORD["fixes"] + [(r"الشخسي", "الشخصي")]}),
    ("القانون 9.97", "elections_code", "مدونة الانتخابات (القانون 9.97)", "constitutional", "المادة",
     # صيغة الأمانة العامة للحكومة المحينة في 5 أبريل 2021 (فيها 10.21 و11.21): القسم الأول (1-37) منسوخ بالقانون 57.11،
     # والمواد 109-217 (المجالس الجهوية والإقليمية والجماعية ومجلس النواب) منسوخة بالقوانين التنظيمية 27.11 و59.11، فالقفزة 108←218 مقبولة
     [(R, "مدونة_الانتخابات_(المغرب)_رقم_9.97.pdf", {"head": ordinal_heads("المادة"), "jumps": [(108, 218)],
                                                     "tree": [r"^القسم ", r"^الجزء ", r"^الباب ", r"^الفرع "], "not_heads": NOT_SEC_BODY})],
     {**WORD, "gaps_ok": True,
      "fixes": WORD["fixes"] + [(r"(?<![\u0621-\u064A])ب (تاريخ الجلسة|تلقي الأوراق)", r"ب\1"), (r"أصبحو ا", "أصبحوا"), (r"يمارسو ا", "يمارسوا"),
                                (r"وتشت يته ا", "وتشتيتها"), (r"يوجد ف إن", "يوجد فإن")],
      "path_sub": [                                            # عناوين ممتدة على أسطر عريضة تالية
         (r"(القسم الثاني: الأحكام المشتركة لتنظيم الإستفتاءات وانتخاب)(?= ← |$)",
          r"\1 المستشارين الجهويين وأعضاء مجالس العمالات والأقاليم وأعضاء مجالس الجماعات الحضرية والقروية ومجالس المقاطعات وأعضاء الغرف المهنية"),
         (r"(القسم الثالث: الأحكام الخاصة بتنظيم الإستفتاءات وانتخاب)(?= ← |$)",
          r"\1 المستشارين الجهويين وأعضاء مجالس العمالات والأقاليم ومجالس الجماعات الحضرية والقروية ومجالس المقاطعات وأعضاء الغرف المهنية"),
         (r"(ببطائق الناخبين والترشيحات ومدة)(?= ← |$)", r"\1 الانتداب"),
         (r"(وآجال العمليات الانتخابية وكيفيات)(?= ← |$)", r"\1 إيداع الترشيحات"), (r"ومقاره ا(?= ← |$)", "ومقارها")]}),
    # ج.ر 7412 (12 يونيو 2025): ينسخ القانون 81.03
    ("القانون 46.21", "bailiffs", "تنظيم مهنة المفوضين القضائيين (القانون 46.21)", "judicial_org", "المادة",
     [(R, "قانون 46.21 بتنظيم مهنة المفوضين القضائيين.pdf", {"cols": True, "tail": BO_TAIL, "drop_lines": BO_HEAD, "sec_join": "multi",
                                                            "tree": [r"^الباب ", r"^الفرع "]})],
     # عناوين الأبواب بخط عريض مكسور الخريطة («مقتض2اتاعام5»): لا مسار خير من مسار خاطئ (كقوانين ج.ر 7533)
     {"splits": True, "quirks": ["siin"], "pop_align": True, "nopath": True,
      # v8.30: بعد المادة 175 في العدد نفسه ظهير القانون 14.25 (جبايات الجماعات الترابية) بعنوان مكسور («ظهيرا شريفا رقم (1. (…»)
      # لا يلتقطه BO_TAIL، فدخل نصه كله في المادة 175؛ ورأسا صفحتين في 21 و171 («ذ(53 الجريدة»، «ذ535 الجريدة»)، وثلاث كلمات في 77 و83 و116
      "fixes": [(r"\nظهيرا شريفا رقم[\s\S]*$", ""), (r"(?m)^ذ\(?\d+ الجريدة ", ""), (r"وعضوينايعينهماا", "وعضوين يعينهما"),
                (r"المتمرن أل حفظ", "المتمرن أو حفظ"), (r"باستقلال ها(?![\u0621-\u064A])", "باستقلالها")]}),
]

# ---- v8.13: صيغ محينة بدل قديمة لثلاثة قوانين في المكتبة (تحل مداخلها محل مداخلها السابقة أعلاه) ----
# مدونة التجارة: نشرة رئاسة النيابة العامة «وفق آخر تعديلات القانون رقم 71.24» (فبراير 2026، Word): فيها 89.17 و21.18 (الضمانات المنقولة)
# و69.21 (آجال الأداء: المواد 78-1 إلى 78-9) و71.24 (الشيك: 231-1 إلى 231-4، و240 وما بعدها). وأخطاء الخط فيها قليلة ومحصورة:
# الياء الأخيرة بعد السين والصاد والضاد تنفصل («الرئيس ي»)، و«الا» تُقرأ «إلا » («إلا متياز»)، ورقم حاشية التصق بكلمة أو أسقط حرفها الأخير
# («الفاتورة34»، «قانو … ن 3 ي»)، ورقما حاشيتين بعد عنواني المادتين 358 و437 («المادة 358 3 7»)
COMMERCE26_FIXES = [(r"(?<=[سصضش]) ([يى])(?=[\s.،؛:]|$)", r"\1"), (r"إلا متياز", "الامتياز"),
                    (r"المنصوص عليهما ن 3 ي في قانو الأحوال الشخصية في السجل التجار\.", "المنصوص عليهما في قانون الأحوال الشخصية في السجل التجاري."),
                    (r"ثمانية عشر سنة 5 ن ن كاملة ولو كان قانو جنسيته", "ثمانية عشر سنة كاملة ولو كان قانون جنسيته"),
                    (r"في القانو المغربي", "في القانون المغربي"), (r"الفاتورة34\.", "الفاتورة."), (r"إلى117", "إلى 117"), (r"بالو دائع", "بالودائع"),
                    # ياء أخيرة سقطت في مواضع قليلة، قوبلت بنص 2019 («السجل التجار المركز»)، وحروف أخيرة أخرى، وعنوان التصق بآخر المادة 333
                    (r"السجل التجار(?=[\s.،؛:]|$)", "السجل التجاري"), (r"التجاري المركز(?=\s)", "التجاري المركزي"),
                    (r"من القانو الجنائي", "من القانون الجنائي"), (r"عناصر الدعو أن", "عناصر الدعوى أن"),
                    (r"شخصا ذاتي أو اعتبار،", "شخصا ذاتي أو اعتباري،"), (r"رقم-1 93-147بتاريخ", "رقم 1.93.147 بتاريخ"),
                    (r"الأصل التجار(?![\u0621-\u064A])", "الأصل التجاري"), (r"الفصل الأو من", "الفصل الأول من"),
                    (r"بال([أا]) فضلية", r"بال\1فضلية"), (r"المفصو لون", "المفصولون"), (r"وبصر ف", "وبصرف"),
                    (r"(أدناه\.)\n6\. (يجب ألا يقل الأجل الفاصل)", r"\1\n\2"),       # ترقيم زائد في المادة 610 (ليس بنداً سادساً)
                    (r"(عشرة \(10\) أيام في باقي الحالات\.)\n7\.$", r"\1"),
                    # فقرات القانون 71.24 (الشيك والكمبيالة) بخط عريض في الملف: حروف انفصلت عن كلماتها، وفقرة جديدة التصقت بما قبلها في 242
                    (r"بمنشو ر", "بمنشور"), (r"توفي ر", "توفير"), (r"(?<![\u0621-\u064A])(م?)زو ر(?![\u0621-\u064A])", r"\1زور"),
                    (r"زينائها", "زبنائها"), (r"\((\d{1,2})(ديسمبر|يناير|فبراير|مارس|أبريل|ماي|يونيو|يوليو|غشت|أغسطس|شتنبر|سبتمبر|أكتوبر|نونبر|نوفمبر)", r"(\1 \2"),
                    (r"(الفقرة الثالثة من المادة 244) (يمكن بطلب من حامل الشيك)", r"\1.\n\2"),
                    # قوبلت بنص القانون 71.24 في الجريدة الرسمية 7478 (ص 839-842): أخطاء نسخ في الصيغة المحينة
                    (r"ابتداء من التاريخ عارض الأداء", "ابتداء من تاريخ عارض الأداء"), (r"عدة شبكات للوفاء", "عدة شيكات للوفاء"),
                    (r"أجل التقديم الوفاء؛", "أجل التقديم للوفاء؛"), (r"مقابل وصل صيغ الشيكات", "مقابل وصل، صيغ الشيكات"),
                    (r"جميع الأثار المترتبة عليه", "جميع الآثار المترتبة عليه"), (r"صيغ شيكات عادية\. يمكن له", "صيغ شيكات عادية، يمكن له"),
                    (r"المادتين 313و317", "المادتين 313 و317"), (r"^(?:نسخت|تنسخ)$", ""),
                    (r"(?<![\u0621-\u064A])و (?=[\u0621-\u064A])", "و"), (r":\)(?=\S)", ":) ")]
# معجم الإصلاح يُبنى من النص الخام لمصادر LEX_SOURCES، ومنها مدونتا التجارة والشغل: صيغتاهما الجديدتان (Word بخطوط مكسورة) فيهما شظايا
# («الا»، «جراءات») تقلب قرارات الإصلاح في قوانين أخرى («الإجراءات» ← «الا جراءات»)، فيبقى المعجم من مصدريهما السابقين (v8.12.2)
LEX_FROZEN = {x[1]: x for x in SOURCES if x[1] in ("commerce", "labour")}
SOURCES = [x for x in SOURCES if x[1] not in ("commerce", "labour", "awqaf")]
SOURCES += [
    ("مدونة التجارة 15.95", "commerce", "مدونة التجارة (القانون 15.95)", "commercial", "المادة",
     [(R, "مدونة-التجارة-نسخة-نهائية-2 (1).pdf", {"tree": T_BOOK, "sec_bold": True,
                                                  # رقم حاشية ملتصق بعنوان المادة («المادة 437 3 10»)، والألف ساقطة من عنوان الكتاب الرابع
                                                  "head": [(r"^\s*(المادة \d{1,4})\s+\d{1,2}\s+\d{1,3}\s*$", r"\1"),
                                                           (r"^\s*لكتاب الرابع: العقود التجارية", "الكتاب الرابع: العقود التجارية"),
                                                           (r"^\s*المادة 12 -392\s*$", "المادة 392-12")],   # رقم مقلوب في الملف
                                                  # «الفصل الرابع: توزيع الثمن» عنوان قسم في هذا النص (المواد بلفظ «المادة»)
                                                  "sections": r"^الفصل\s+(?:تمهيدي|ال[^\s:]+(?:\s+[^\s:]+)?)\s*:|^أحكام ختامية$",
                                                  "tail": r"^\s*ظهير شريف رقم 1\.96\.83"})],         # فهرس المحتوى بعد المادة 798
     {**WORD, "fixes": WORD["fixes"] + COMMERCE26_FIXES, "patch": "data/texts/patch-commerce.json",
      "note_fixes": WORD["note_fixes"] + [(r"(?<![\u0621-\u064A])علاه", "أعلاه"), (r"أحكتم المادة 328أعلاه", "أحكام المادة 328 أعلاه")],
      # المادة المنسوخة نصها فارغ (كما في المكتبة من قبل) وحاشيتها تذكر الناسخ: حواشي أول كل مجموعة ضاعت مع رقمها الملتصق بالعنوان،
      # فتُعاد من نص الحواشي في صيغة 2019 (المواد 132 و358 و374 و437)؛ وما لم يذكر ناسخه تكفيه «منسوخة.»
      "art_notes": {'132': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '133': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '134': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '135': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '138': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '139': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '140': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '141': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '142': 'تم نسخ المواد 132 و133 و134 و135 و138 و139 و140 و141 و142 أعلاه بمقتضى المادة 10 من القانون رقم 21.18 السالف الذكر.', '358': 'تم نسخ المواد 358 و359 و360 أعلاه بمقتضى المادة 3 من القانون رقم 21.18، السالف الذكر.', '359': 'تم نسخ المواد 358 و359 و360 أعلاه بمقتضى المادة 3 من القانون رقم 21.18، السالف الذكر.', '360': 'تم نسخ المواد 358 و359 و360 أعلاه بمقتضى المادة 3 من القانون رقم 21.18، السالف الذكر.', '375': 'تم نسخ المادتين 374 و375 أعلاه، بمقتضى المادة 10 من القانون رقم 21.18، السالف الذكر.', '437': 'تم نسخ المواد 437 و438 و439 أعلاه، بمقتضى المادة 10 من القانون رقم 21.18، السالف الذكر.', '438': 'تم نسخ المواد 437 و438 و439 أعلاه، بمقتضى المادة 10 من القانون رقم 21.18، السالف الذكر.', '439': 'تم نسخ المواد 437 و438 و439 أعلاه، بمقتضى المادة 10 من القانون رقم 21.18، السالف الذكر.', '112': 'منسوخة.', '380': 'منسوخة.', '381': 'منسوخة.', '382': 'منسوخة.', '383': 'منسوخة.', '384': 'منسوخة.'},
      "path_sub": [(r"الفرع الأو:", "الفرع الأول:"), (r"(السجل|الأصل) التجار(?=\s|$)", r"\1 التجاري"),
                   (r"السجل التجاري المركز(?= ← |$)", "السجل التجاري المركزي"), (r"رهن الديو(?= ← |$)", "رهن الديون"),
                   (r"الباب الثالث:آجال الأداء33", "الباب الثالث: آجال الأداء"), (r"(نقل البضائع)99(?= ← |$)", r"\1"),
                   (r"(الباب الرابع عشر) 7 4(?= ← |$)", r"\1: أحكام خاصة بالكمبيالة المسحوبة على مؤسسة بنكية"),
                   (r"(بالأحكام المتعلقة)(?= ← |$)", r"\1 بالتصريح وبأداء الغرامة المالية")]}),
    # مدونة الشغل: صيغة بوابة عدالة المحينة بتاريخ 9 فبراير 2021 (فيها 02.21: المادتان 32 و256)، Word 2010 بخريطة أشكال مبدلة (tufix «font»)؛
    # وعنوان المادة 517 ساقط من الملف (نصها في آخر المادة 516، وحاشيتها قرار نموذج عقد الأجانب): يُدرج قبل سطرها الأول.
    # والمادة 193 بنص القانون 032.26 (ج.ر 7526، العدد رفعه المؤلف): data/texts/patch-labour.json
    ("مدونة الشغل 65.99", "labour", "مدونة الشغل (القانون 65.99)", "labour", "المادة",
     [(R, "مدونة الشغل.pdf", {"tufix": "font", "tree": [r"^الكتاب", r"^القسم ", r"^الباب ", r"^الفرع "],
                             "inject": [(141, r"^يجب أن يكون عقد الشغل الخاص بالأجانب", "المادة 517")],
                             "not_heads": NOT_SEC_BODY})],
     {**WORD, "patch": "data/texts/patch-labour.json",
      "fixes": WORD["fixes"] + [(r"تشغلي(?=ه)", "تشغيل"), (r"(?<![\u0621-\u064A])صاريف", "مصاريف"), (r"للأجرالقيمة", "للأجر القيمة"),
                                (r"النقابية لأجراء", "النقابية للأجراء"), (r"أو إلصاق على نحو", "أو إلصاقه على نحو")]}),
    # مدونة الأوقاف: نشرة Word المحينة (2020) فيها ما غيّره الظهيران 1.19.46 و1.19.47 (ج.ر 6759، 2019) بعد صيغة 2010
    ("مدونة الأوقاف", "awqaf", "مدونة الأوقاف (ظهير 23 فبراير 2010)", "real_estate", "المادة",
     [(R, "Elmoudawana.pdf", {"tree": [r"^(?:باب تمهيدي|الباب )", r"^الفصل ", r"^الفرع ", r"^الجزء الفرعي "]})],
     {**WORD, "fixes": WORD["fixes"] + [                       # حروف أخيرة انفصلت عن كلماتها في نشرة Word، وتاء «المكررة» التي سقطت إلى أول المادة 62 المكررة
         (r"الأراض ي", "الأراضي"), (r"تراض ي", "تراضي"), (r"المنش إ", "المنشأ"), (r"أولا د", "أولاد"), (r"ويشه ر", "ويشهر"),
         (r"التحويلا ت", "التحويلات"), (r"شرع ي", "شرعي"), (r"والردو د", "والردود"), (r"الفاس ي", "الفاسي"),
         (r"^ة (?=علاوة على خضوع الأموال الموقوفة)", "")]}),
]


# v8.13: كلمات انشطرت أو تبدلت حروفها في نصوص الدفعة نفسها، روجعت واحدة واحدة في سياقها (qt-tools/splitcand.py وفحص الحرف المنفرد)
V813_SPLITS = {slug: [(r"(?<![\u0621-\u064A])" + a + r"(?![\u0621-\u064A])", b) for a, b in pairs] for slug, pairs in {
    "accountability": [("هيأ ه من", "هيأة من"), ("بعد ه", "بعده")],
    "arbitration": [("المؤسس ي", "المؤسسي")],
    "associations": [("الملك ي", "الملكي"), ("وفي ح آلة", "وفي حالة"), ("أمواله ا", "أموالها")],
    "awqaf": [("وزير نا", "وزيرنا")],
    "cooperatives": [("في ا حسن", "في أحسن"), ("ما ل رصيد", "مآل رصيد"), ("انعدام ا ي", "انعدام أي"), ("عليها ي أثر", "عليها أي أثر"),
                     ("أو ع ضوان", "أو عضوان"), ("على ا لا يقل", "على ألا يقل"), ("أقر ب", "أقرب"), ("رج ح", "رجح"), ("ويعز ل", "ويعزل"),
                     ("مدى را", "مديرا"), ("ك تمانه", "كتمانه"), ("المك تتبة", "المكتتبة"), ("المك تتب", "المكتتب"), ("الاك تتابات", "الاكتتابات"),
                     ("باك تتاب", "باكتتاب"), ("اك تتب", "اكتتب"), ("يتك فل", "يتكفل"), ("ومك تب", "ومكتب"),
                     ("مشارك ته", "مشاركته"), ("وا ردا", "واردا")],
    "elections_code": [("رق ما", "رقما"), ("وح سب", "وحسب"), ("وت بت", "وتبت"), ("مكتر يا له", "مكتريا له"), ("مك تر يا له", "مكتريا له")],
    "financial_courts": [("التي ا عرب", "التي أعرب"), ("من أجل ا فعلا ارتكبت", "من أجل أفعال ارتكبت"), ("جر دا", "جردا")],
    "gie": [("إذا ك ف عضو", "إذا كف عضو"), ("أقر ب", "أقرب"), ("خطإ ا رتكبوه", "خطإ ارتكبوه"), ("قاعدة ا مرة", "قاعدة آمرة"), ("متصر فو", "متصرفو")],
    "house_councillors": [("البندين أو ب", "البندين أ و ب")],
    "money_laundering": [("خوف ا من", "خوفا من"), ("مقرر ا بتأييد", "مقررا بتأييد"), ("الدول ي في مجال غسل الأم ولا", "الدولي في مجال غسل الأموال"),
                         (r"فيما بعد ب:» اللجنة\.«", "فيما بعد ب«اللجنة».")],
    "press": [("لا ك ثر من", "لأكثر من"), ("أن يكون ا رشدا", "أن يكون راشدا"), ("مهني ي القطاع", "مهنيي القطاع"), ("ووزرا ء", "ووزراء"), ("رج ب", "رجب"),
              ("المك توبات", "المكتوبات"), ("باك تتاب", "باكتتاب"), ("والك تابات", "والكتابات")],
    "road_victims": [("مر دودية", "مردودية")],
    "social_security": [("يبرا ير", "يبراير")],
}.items()}

# ---- v8.14 — القوانين والمراسيم التي رفعها المؤلف في 20 دجنبر 2026 (New_folder__2__6.zip وNew_folder_5.zip، تُفك في مجلدين يُذكران في QT_CORPUS_SRC) ----
# أغلبها نشرات «قطب الدراسات والشؤون القانونية» بالمجلس الأعلى للسلطة القضائية (Word، نص سليم): صيغ محينة بحواشٍ بالخط الصغير تذكر
# الجريدة الرسمية والتعديلات (تبقى حواشي للمواد). أبريل 2025 (New_folder__2__6) ونونبر-دجنبر 2026 (أغلب New_folder_5).
# العائلة: عناوين المواد بالترتيب («المادة الرابعة»، وقد تليها «مكررة»)، وقد يأتي العنوان «الفصل 2.» أو «.المادة 19» أو «145المادة»،
# وبعض العناوين بخط أصغر من المتن (small_heads)؛ وعناوين الأبواب في سطرين («الباب الأول:» ثم عنوانه)؛ وفي آخر المرسوم «وحرر بالرباط…».
CSPJ_TAIL = r"^(?:و\s?)?حرر\s+ب|^(?:الإمضاء|الامضاء)\s*:|^وقعه بالعطف"
CSPJ_SECS = r"^(?:ال)?فصل\s+(?:تمهيدي|ال\S+(?:\s+(?:عشر|مكرر|مكررة))?)\s*(?::|$)"      # «الفصل الأول:» قسمٌ حين تكون المواد «المادة»
CSPJ_DROP = (r"^(?:ال|ا)?مجلس (?:الأعلى|الاعلى) للسلطة القضائية(?:\s*قطب الدراسات والشؤون القانونية)?$",     # رأس الصفحات (يتسرب في الملفات المصلحة خرائطها)
             r"^قطب الدراسات والشؤون القانونية(?:\s*(?:ال)?مجلس (?:الأعلى|الاعلى) للسلطة القضائية)?$", r"^القضائية$")
CSPJ_HEAD = [(r"^\W*((?:المادة|الفصل)\s+\d{1,3}(?:\s+(?:مكرر|مكررة))?)\s*\.\s*$", r"\1"),     # «الفصل 2.»
             (r"^\W*?[.،:؛]\s*((?:المادة|الفصل)\s+\d)", r"\1"),                                    # «.المادة 19»
             (r"^\W*(\d{1,3})\s*(المادة|الفصل)\W*$", r"\2 \1")]                                   # «145المادة»
CSPJ = dict(WORD)


def cspj(word="المادة", cidmap=None, drop_lines=(), head_x=(), **kw):
    """خيارات مصدر نشرة المجلس. cidmap (ولو فارغة): الخرائط المجموعة من الملفات الشقيقة (tufix «harvest»)؛
    drop_lines وhead_x تُضافان إلى ما في العائلة."""
    so = {"head": ordinal_heads(word, bis=True) + CSPJ_HEAD + list(head_x), "tail": CSPJ_TAIL, "tree": T_BOOK, "not_heads": NOT_SEC_BODY,
          "sec_join": "multi", "small_heads": True, "drop_lines": CSPJ_DROP + tuple(drop_lines)}
    if word == "المادة":
        so["sections"] = CSPJ_SECS
    if cidmap is not None:
        so["tufix"], so["cidmap"] = "harvest", cidmap
    so.update(kw)
    return so


# صيغة الأمانة العامة للحكومة (44.14، دجنبر 2025): خريطة رقمين فاسدة في الخطوط البسيطة («المادة (» = «المادة 2»)، وملاحظة التعديل بين قوسين
SGG14 = {**SGG, "lead_notes": True}


def sgg14(**kw):
    return {**SGG_SRC, "tree": T_PART, "tufix": "harvest", "cidmap": {}, **kw}


def word14(word="المادة", **kw):
    return {"head": ordinal_heads(word), "tree": T_BOOK, "not_heads": NOT_SEC_BODY, **kw}


BO14 = {"splits": True, "quirks": ["siin"]}


def bo14(word="المادة", **kw):                       # مرسوم في الجريدة الرسمية بعمودين (2.22.92، ج.ر 7317)
    return {"cols": True, "tail": BO_TAIL + "|" + CSPJ_TAIL, "drop_lines": BO_HEAD, "sec_join": "multi", "head": ordinal_heads(word),
            "tree": T_BOOK, **kw}


V814 = [
    ("القانون التنظيمي 066.13", "constitutional_court", "المحكمة الدستورية (القانون التنظيمي 066.13)", "constitutional", "المادة",
     [(R, "tmp53EE.pdf", cspj())], dict(CSPJ)),
    ("القانون التنظيمي 44.14", "petitions", "تقديم العرائض إلى السلطات العمومية (القانون التنظيمي 44.14)", "constitutional", "المادة",
     [(R, "44_14.pdf", sgg14())], dict(SGG14)),
    ("القانون التنظيمي 130.13", "finance_law", "القانون التنظيمي لقانون المالية (القانون التنظيمي 130.13)", "administrative", "المادة",
     [(R, "القانون_التنظيمي_لقانون_المالية_(المغرب)_رقم_130.13.pdf", word14())], dict(WORD)),
    ("القانون التنظيمي 26.16", "amazigh", "مراحل تفعيل الطابع الرسمي للأمازيغية وكيفيات إدماجها في التعليم والحياة العامة (القانون التنظيمي 26.16)", "constitutional", "المادة",
     [(R, "26.16.pdf", word14(tail=r"[A-Za-z]{3,}|[\u2D30-\u2D7F]", sec_join="multi"))], dict(WORD)),
    ("القانون 09.26", "press_council", "إعادة تنظيم المجلس الوطني للصحافة (القانون 09.26)", "administrative", "المادة",
     [(R, "tmpA7F.pdf", cspj())], dict(CSPJ)),
    ("القانون 89.13", "journalists", "النظام الأساسي للصحافيين المهنيين (القانون 89.13)", "labour", "المادة",
     [(R, "tmp5F47.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.19.121", "press_card", "كيفيات منح بطاقة الصحافة المهنية وتجديدها (المرسوم 2.19.121)", "administrative", "المادة",
     [(R, "tmpC81B.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.23.1041", "press_support", "الدعم العمومي لقطاعات الصحافة والنشر والطباعة والتوزيع (المرسوم 2.23.1041)", "administrative", "المادة",
     [(R, "tmpE746.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.19.896", "press_council_rules", "النظام الداخلي للمجلس الوطني للصحافة (المرسوم 2.19.896)", "administrative", "المادة",
     [(R, "tmp8335.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.95.687", "journalists_decree", "تطبيق القانون المتعلق بالنظام الأساسي للصحافيين المهنيين (المرسوم 2.95.687)", "labour", "المادة",
     [(R, "tmp7444.pdf", cspj())], dict(CSPJ)),
    ("القانون 013.71", "military_pensions", "نظام رواتب التقاعد العسكرية (القانون 013.71)", "labour", "الفصل",
     [(R, "tmp96C5.pdf", cspj(word="الفصل", head_after=[("^الفصل 1$", "^الفصل 22$", "الفصل 2")], head_x=[(r"^\W*(الفصل)\s+2432\W*$", r"\1 32"), (r"^\W*(الفصل)\s+2535\W*$", r"\1 35"), (r"^\W*(الفصل)\s+2638\W*$", r"\1 38"), (r"^\W*(الفصل)\s+3858\W*$", r"\1 58")]))], dict(CSPJ)),
    ("القانون 01.12", "military_guarantees", "الضمانات الأساسية الممنوحة للعسكريين بالقوات المسلحة الملكية (القانون 01.12)", "administrative", "المادة",
     [(R, "tmpCCA0.pdf", cspj())], dict(CSPJ)),
    ("القانون 44.18", "military_service", "الخدمة العسكرية (القانون 44.18)", "administrative", "المادة",
     [(R, "tmpF63E.pdf", cspj())], dict(CSPJ)),
    ("القانون 30.09", "sports", "التربية البدنية والرياضة (القانون 30.09)", "administrative", "المادة",
     [(R, "tmpD74F.pdf", cspj(inject=[(3, "^يراد في مدلول هذا القانون بما يلي", "المادة الأولى")]))], dict(CSPJ)),
    ("المرسوم 2.10.628", "sports_decree", "تطبيق القانون 30.09 المتعلق بالتربية البدنية والرياضة (المرسوم 2.10.628)", "administrative", "المادة",
     [(R, "tmp259D.pdf", cspj())], dict(CSPJ)),
    ("القانون 97.12", "doping", "مكافحة تعاطي المنشطات في مجال الرياضة (القانون 97.12)", "administrative", "المادة",
     [(R, "tmp8028.pdf", cspj(inject=[(5, "^يجوز منح تراخيص لاستعمال العقاقير", "المادة 11")]))], {**CSPJ, "gaps_ok": True}),
    ("المرسوم 2.18.303", "doping_decree", "تطبيق القانون 97.12 المتعلق بمكافحة تعاطي المنشطات في مجال الرياضة (المرسوم 2.18.303)", "administrative", "المادة",
     [(R, "tmp4713.pdf", cspj(head_x=[(r"^\W*(المادة)\s+(\d+)\.(\d)(?![\d.])([^\u0621-\u064A]*)$", r"\1 \2-\3\4"), (r"^\W*(المادة)\s+1-62(?!\d)([^\u0621-\u064A]*)$", r"\1 62-1\2")]))], dict(CSPJ)),
    ("المرسوم 2.23.155", "stadium_violence", "إحداث لجان محلية لمكافحة العنف بالملاعب الرياضية (المرسوم 2.23.155)", "administrative", "المادة",
     [(R, "tmpBA5E.pdf", cspj())], dict(CSPJ)),
    ("القانون 07.03 (مراجعة أثمان الكراء)", "rent_revision", "كيفية مراجعة أثمان كراء المحلات المعدة للسكنى أو الاستعمال المهني أو التجاري أو الصناعي أو الحرفي (القانون 07.03)", "obligations", "المادة",
     [(R, "tmp9708.pdf", cspj())], dict(CSPJ)),
    ("القانون 64.99", "rent_recovery", "استيفاء الوجيبة الكرائية (القانون 64.99)", "obligations", "المادة",
     [(R, "tmpDE.pdf", cspj(foot=r"^\d{1,2}\s*[-–]\s*نصت المادة"))], dict(CSPJ)),
    ("القانون 80.14", "tourism", "المؤسسات السياحية وأشكال الإيواء السياحي الأخرى (القانون 80.14)", "administrative", "المادة",
     [(R, "tmpE2A9.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.23.716", "syndic", "المؤهلات المطلوبة لمزاولة مهام السنديك والأتعاب المستحقة عنها في مساطر صعوبات المقاولة (المرسوم 2.23.716)", "commercial", "المادة",
     [(R, "tmp31C3.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.22.92", "ecompany", "كيفيات وإجراءات إحداث المقاولات بطريقة إلكترونية ومواكبتها (المرسوم 2.22.92)", "commercial", "المادة",
     [(R, "decret2.22.92.pdf", bo14())], dict(BO14)),
    ("المرسوم 2.25.983", "minimum_wage", "مبلغ الحد الأدنى القانوني للأجر في النشاطات الفلاحية وغير الفلاحية (المرسوم 2.25.983)", "labour", "المادة",
     [(R, "tmp33AA.pdf", cspj())], {**CSPJ, "min_articles": 4}),
    ("ظهير 1.93.16", "insertion_training", "تدابير لتشجيع المنشآت التي تقوم بتدريب الحاصلين على بعض الشهادات بقصد التكوين من أجل الإدماج (ظهير 1.93.16)", "labour", "المادة",
     [(R, "القانون المتعلق بتحديد تدابير لتشجيع المنشآت التي تقوم بتدريب الحاصلين على بعض .pdf", cspj())], dict(CSPJ)),
    ("القانون 06.18", "volunteering", "تنظيم العمل التطوعي التعاقدي (القانون 06.18)", "administrative", "المادة",
     [(R, "القانون رقم 06.18 المتعلق بتنظيم العمل التطوعي التعاقدي.pdf", cspj())], dict(CSPJ)),
    ("القانون 45.18", "social_workers", "تنظيم مهنة العاملات والعاملين الاجتماعيين (القانون 45.18)", "labour", "المادة",
     [(R, "مرسوم بتطبيق أحكام القانون رقم 45.18 المتعلق بتنظيم مهنة العاملات والعاملين الاجت.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.22.604", "social_workers_decree", "تطبيق القانون 45.18 المتعلق بتنظيم مهنة العاملات والعاملين الاجتماعيين (المرسوم 2.22.604)", "labour", "المادة",
     [(R, "القانون رقم 45.18 المتعلق بتنظيم مهنة العاملات والعاملين الاجتماعين.pdf", cspj(drop_lines=("^الجريدة الرسمية عدد 7295 بتاريخ 20 شوال 1445",)))], dict(CSPJ)),
    ("القانون 60.17", "continuing_training", "تنظيم التكوين المستمر لفائدة أجراء القطاع الخاص وبعض فئات مستخدمي المؤسسات والمقاولات العمومية وغير الأجراء (القانون 60.17)", "labour", "المادة",
     [(R, "القانون رقم 60.17 يتعلق بتنظيم التكوين المستمر لفائدة أجراء القطاع الخاص وبعض فئا.pdf", cspj())], dict(CSPJ)),
    ("القانون 98.15", "amo_self_employed", "التأمين الإجباري الأساسي عن المرض للمهنيين والعمال المستقلين وغير الأجراء (القانون 98.15)", "labour", "المادة",
     [(R, "القانون رقم 98.15 المتعلق بنظام التأمين الإجباري الأساسي عن المرض ا.pdf", cspj())], dict(CSPJ)),
    ("القانون 99.15", "pensions_self_employed", "نظام المعاشات لفائدة المهنيين والعمال المستقلين وغير الأجراء (القانون 99.15)", "labour", "المادة",
     [(R, "القانون رقم 99.15 المتعلق  بإحداث نظام للمعاشات لفائدة فئات المهنيين والعمال المس.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.17.421", "work_accidents_control", "كيفيات مراقبة تطبيق أحكام القانون 18.12 المتعلق بالتعويض عن حوادث الشغل (المرسوم 2.17.421)", "labour", "المادة",
     [(R, "مرسوم بتحديد كيفيات مرافبة تطبيق أحكام القانون رقم 18.12 المتعلق بالتعويض عن حواد.pdf", cspj())], {**CSPJ, "min_articles": 4}),
    ("المرسوم 2.19.770", "work_accident_pensions", "رفع مبالغ الإيرادات الممنوحة للمصابين بحوادث الشغل والأمراض المهنية أو لذوي حقوقهم (المرسوم 2.19.770)", "labour", "المادة",
     [(R, "مرسوم برفع مبالغ الإيرادات الممنوحة للمصابين بحوادث الشغل والأمراض المهنية أو .pdf", cspj())], {**CSPJ, "min_articles": 4}),
    ("المرسوم 2.10.319", "annuity_tariff", "التعريفة المطبقة على تأسيس الإيرادات الممنوحة تعويضا عن حوادث الشغل والأمراض المهنية أو بمقرر قضائي (المرسوم 2.10.319)", "labour", "المادة",
     [(R, "مرسوم رقم 2.10.319 بشأن التعريفة المطبقة على تأسيس الإيرادات الممنوحة تعويضا عن حوا.pdf", cspj())], {**CSPJ, "min_articles": 4}),
    ("المرسوم 2.22.812", "mvi_foundation_fees", "تعويضات ومصاريف أعضاء اللجنة المديرية لمؤسسة محمد السادس للنهوض بالأعمال الاجتماعية للتربية والتكوين (المرسوم 2.22.812)", "administrative", "المادة",
     [(R, "مـرسـوم بتحديد مبالغ التعويضات والمصاريف المخولة لفائدة أعضاء اللجنة المديرية .pdf", cspj())], {**CSPJ, "min_articles": 4}),
    ("المرسوم 2.84.744", "disability_scale", "جدول تقدير نسب العجز (المرسوم 2.84.744)", "obligations", "المادة",
     [(R, "مرسوم يتعلق بجدول تقدير نسب العجز.pdf", cspj())], {**CSPJ, "min_articles": 5}),
    ("القانون 15.97", "debt_recovery", "مدونة تحصيل الديون العمومية (القانون 15.97)", "administrative", "المادة",
     [(R, "القانون رقم 15.97 بمثابة مدونة تحصيل الديون العمومية.pdf", cspj(jumps=[(145, 159)]))], {**CSPJ, "gaps_ok": True}),
    ("القانون 33.17", "prosecution_transfer", "نقل اختصاصات السلطة الحكومية المكلفة بالعدل إلى الوكيل العام للملك لدى محكمة النقض بصفته رئيسا للنيابة العامة (القانون 33.17)", "judicial_org", "المادة",
     [(R, "القانون رقم 33.17 المتعلق بنقل اختصاصات السلطة الحكومية المكلفة بالعدل.pdf", cspj())], dict(CSPJ)),
    ("القانون 4.89", "highways", "الطرق السيارة (القانون 4.89)", "administrative", "المادة",
     [(R, "القانون رقم 4.89 المتعلق بالطرق السيارة.pdf", cspj(drop_lines=(r"^\d{0,2}\s*تمت? (?:نسخ|تغيير|تتميم|إضافة|تعويض) (?:أحكا ?م|الماد ?ة)", r"^1424 \(11 نوفمبر 2003\)؛ الجريدة الرسمية عدد 5170", r"^1353 \(4 ديسمبر 1934\) بشأن المحافظة", r"^رقم 52\.05 المتعلق بمدونة السير على الطرق، الصادر بتنفيذه", "^الجريدة الرسمية عدد 5824 بتاريخ", "^أنظر نفس الملاحظة")))], {**CSPJ, "fixes": CSPJ["fixes"] + [(r"\n?أنظر نفس الملاحظة الواردة في هامش المادة \d+ أعلاه\.?", "")]}),
    ("المرسوم 2.89.189", "highways_decree", "تطبيق القانون 4.89 المتعلق بالطرق السيارة (المرسوم 2.89.189)", "administrative", "المادة",
     [(R, "مرسوم بتطبيق القانون رقم 4.89 المتعلق بالطرق السيارة.pdf", cspj())], dict(CSPJ)),
    ("القانون 52.03", "rail", "تنظيم الشبكة السككية الوطنية وتدبيرها واستغلالها (القانون 52.03)", "administrative", "المادة",
     [(R, "ظهير شريف رقم 1.04.256 صادر في 25 من ذي 1425 (7 يناير 2005) بتنفيذ القانون رقم 52.03.pdf", cspj(head_after=[("^المادة 12$", "^المادة 3 1$", "المادة 13")]))], dict(CSPJ)),
    ("القانون 30.05", "dangerous_goods", "نقل البضائع الخطرة عبر الطرق (القانون 30.05)", "administrative", "المادة",
     [(R, "قانون 30.05 يتعلق بنقل البضائع الخطرة عبر الطرق.pdf", cspj())], dict(CSPJ)),
    ("القانون 103.14", "road_safety_agency", "إحداث الوكالة الوطنية للسلامة الطرقية (القانون 103.14)", "administrative", "المادة",
     [(R, "قانون رقم 103.14 يتعلق بإحداث الوكالة الوطنية للسلامة الطرقية.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.19.732", "road_safety_agency_decree", "تطبيق القانون 103.14 المتعلق بإحداث الوكالة الوطنية للسلامة الطرقية (المرسوم 2.19.732)", "administrative", "المادة",
     [(R, "مرسوم بتطبيق القانون رقم 103.14 المتعلق بإحداث الوكالة الوطنية للسلامة الطرقية.pdf", cspj())], dict(CSPJ)),
    ("القانون 25.02", "sntl", "إحداث الشركة الوطنية للنقل والوسائل اللوجيستيكية وحل المكتب الوطني للنقل (القانون 25.02)", "administrative", "المادة",
     [(R, "قانون رقم 25.02 المتعلق بإحداث الشركة الوطنية للنقل والوسائل اللوجيستيكية وبحل ال.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.69.351", "car_rental", "شروط استغلال السيارات المكراة بدون سائق (المرسوم 2.69.351)", "administrative", "الفصل",
     [(R, "مرسوم تحدد بموجبه شروط استغلال السيارات المكراة بدون سائق.pdf", cspj(word="الفصل", cidmap={"|64": "‍", "Arial-BoldMT|976": "غ"}))], {**CSPJ, "join_siin": True}),
    ("المرسوم 2.80.122", "private_transport", "النقل الخاص الجماعي للأشخاص (المرسوم 2.80.122)", "administrative", "الفصل",
     [(R, "مرسوم يتعلق بالنقل الخاص الجماعي للأشخاص.pdf", cspj(word="الفصل"))], {**CSPJ, "unknown_max": 0.16}),
    ("المرسوم 2.10.420", "road_rules", "قواعد السير على الطرق (المرسوم 2.10.420)", "criminal", "المادة",
     [(R, "tmp23AE.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.10.314", "professional_driving", "السياقة المهنية (المرسوم 2.10.314)", "criminal", "المادة",
     [(R, "tmp6994.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.10.312", "vehicle_impound", "توقيف المركبات وإيداعها في المحجز (المرسوم 2.10.312)", "criminal", "المادة",
     [(R, "tmp8722.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.10.376", "road_safety_education", "التربية على السلامة الطرقية (المرسوم 2.10.376)", "criminal", "المادة",
     [(R, "مرسوم مدونة السير على الطرق بشأن التربية على السلامة الطرقية.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.10.419", "road_sanctions", "العقوبات والتدابير الإدارية ومعاينة المخالفات في مدونة السير (المرسوم 2.10.419)", "criminal", "المادة",
     [(R, "مرسوم مدونة السير على الطرق بشأن العقوبات والتدابير الإدارية ومعاينة المخالفات.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.10.432", "driving_instruction", "تعليم السياقة (المرسوم 2.10.432)", "criminal", "المادة",
     [(R, "مرسوم مدونة السير على الطرق بشأن تعليم السياقة.pdf", cspj(drop_lines=(r"^\d{0,2}\s*ى\s*ى$", "^ي$", r"بمقتض(?!ى)(?:\s|$)", r"صادر ف (?=\d)", "الجريدة الرسمية عدد ي ", r"^(?:عدد )?\d{4}، ص \d{3,5}\.?$", r"^(?:الجريدة )?الرسمية عدد \d{4}، ص \d{3,5}\.?$")))], dict(CSPJ)),
    ("المرسوم 2.10.311", "driving_licence", "رخصة السياقة (المرسوم 2.10.311)", "criminal", "المادة",
     [(R, "مرسوم مدونة السير على الطرق بشأن رخصة السياقة.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.10.421", "vehicles", "المركبات (المرسوم 2.10.421)", "criminal", "المادة",
     [(R, "مرسوم مدونة السير على الطريق بشأن المركبات.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.10.313", "road_fines", "الغرامات التصالحية والجزافية في مدونة السير (المرسوم 2.10.313)", "criminal", "المادة",
     [(R, "مرسوم يتعلق بتطبيق أحكام القانون 52.05 المتعلق بمدونة السير على الطرق بشأن الغرام.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.20.795", "road_code_art_five", "تطبيق المادة 5 من القانون 116.14 المغير لمدونة السير على الطرق (المرسوم 2.20.795)", "criminal", "المادة",
     [(R, "مرسوم بتطبيق المادة 5 من القانون رقم 116.14 القاضي بتغيير وتتميم القانون رقم 52.05 الم.pdf", cspj())], {**CSPJ, "min_articles": 2}),
    ("القانون 36.15", "water", "الماء (القانون 36.15)", "administrative", "المادة",
     [(R, "tmp392C.pdf", cspj())], dict(CSPJ)),
    ("القانون 30.15", "dam_safety", "سلامة السدود (القانون 30.15)", "administrative", "المادة",
     [(R, "القانون رقم 30.15 المتعلق بسلامة السدود.pdf", cspj())], dict(CSPJ)),
    ("مرسوم المخطط الوطني للماء", "water_plans", "المخطط الوطني للماء والمخطط التوجيهي للتهيئة المندمجة لموارد المياه والمخطط المحلي لتدبير المياه (مرسوم 2018)", "administrative", "المادة",
     [(R, "مرسوم يتعلق بالمخطط الوطني للماء والمخطط التوجيهي للتهيئة المندمجة لموارد المي.pdf", cspj(cidmap={"|64": "‍"}))], {**CSPJ, "join_siin": True}),
    ("مرسوم إخراج قطع أرضية من الملك العمومي المائي", "water_domain_exit", "مسطرة إخراج قطع أرضية من الملك العمومي المائي (مرسوم 2024)", "administrative", "المادة",
     [(R, "مرسوم بتحديد مسطرة إخراج قطع أرضية من الملك العمومي المائي.pdf", cspj(cidmap={"|64": "‍"}))], {**CSPJ, "fixes": CSPJ["fixes"] + [("م ساحاتها", "مساحاتها"), ("الذيين شر", "الذي ينشر")], "join_siin": True}),
    ("المرسوم 2.00.474", "water_rights", "إجراءات الاعتراف بالحقوق المكتسبة على الملك العام المائي (المرسوم 2.00.474)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.00.474 بتحديد إجراءات الاعتراف بالحقوق المكتسبة على الملك العام المائي.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.04.553", "water_discharges", "الصب والسيلان والرمي والإيداع المباشر أو غير المباشر في المياه السطحية أو الجوفية (المرسوم 2.04.553)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.04.553 يتعلق بالصب والسيلان والرمي والإيداع المباشر أو غير المباشر في ا.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.05.1326", "drinking_water", "المياه ذات الاستعمال الغذائي (المرسوم 2.05.1326)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.05.1326 يتعلق بالمياه ذات الاستعمال الغذائي.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.05.1533", "sanitation", "التطهير المستقل (المرسوم 2.05.1533)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.05.1533 يتعلق بالتطهير المستقل.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.07.96", "water_permits", "مسطرة منح التراخيص والامتيازات المتعلقة بالملك العام المائي (المرسوم 2.07.96)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.07.96 بتحديد مسطرة منح التراخيص والامتيازات المتعلقة بالملك العام الما.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.13.665", "water_declaration_delay", "تمديد أجل التصريح بأعمال جلب الماء القائمة (المرسوم 2.13.665)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.13.665 بتمديد أجل التصريح بأعمال جلب الماء القائمة المنصوص عليه في الما.pdf", cspj())], {**CSPJ, "min_articles": 2}),
    ("المرسوم 2.14.500", "water_commission", "إنشاء اللجنة الوزارية للماء (المرسوم 2.14.500)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.14.500 بإنشاء اللجنة الوزارية للماء.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.17.690", "basin_agencies", "وكالات الأحواض المائية (المرسوم 2.17.690)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.17.690 يتعلق بوكالات الأحواض المائية.pdf", cspj(cidmap={"|64": "‍"}))], {**CSPJ, "fixes": CSPJ["fixes"] + [("المانية", "المائية"), ("والاخت ?صا ?صات", "والاختصاصات"), ("سعبان", "شعبان"), ("الذيين شر", "الذي ينشر"), (r"(?<![\w])l7 من", "17 من")], "join_siin": True}),
    ("المرسوم 2.18.233", "water_climate_council", "المجلس الأعلى للماء والمناخ (المرسوم 2.18.233)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.18.233 يتعلق بالمجلس الأعلى للماء والمناخ.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.18.453", "water_police", "شروط وكيفيات تعيين أعوان شرطة المياه ومزاولتهم لمهامهم (المرسوم 2.18.453)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.18.453 بتحديد شروط وكيفيات تعيين أعوان شرطة المياه ومزاولتهم لمهامهم.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.18.768", "basin_council", "مجلس الحوض المائي (المرسوم 2.18.768)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.18.768 يتعلق بمجلس الحوض المائي.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.19.205", "water_committee", "تركيبة لجنة العمالة أو الإقليم للماء وكيفيات اشتغالها (المرسوم 2.19.205)", "administrative", "المادة",
     [(R, "مرسوم رقم 205.19.2 بتحديد تركيبة لجنة العمالة أو الإقليم للماء وكيفيات اشتغالها.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.20.650", "water_banks", "تحديد الضفاف الحرة للملك العمومي المائي (المرسوم 2.20.650)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.20.650 بشأن تحديد الضفاف الحرة للملك العمومي المائي.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.23.80", "floods", "الحماية والوقاية من الفيضانات وتدبير الأخطار المتصلة بها (المرسوم 2.23.80)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.23.80 يتعلق بالحماية والوقاية من الفيضانات وبتدبير الأخطار المتصلة بها.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.97.178", "water_inventory", "إجراءات التصريح من أجل تحسين جرد الموارد المائية (المرسوم 2.97.178)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.97.178 بتحديد إجراءات التصريح من أجل تحسين جرد الموارد المائية.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.97.224", "water_recharge", "شروط تجميع المياه الاصطناعي (المرسوم 2.97.224)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.97.224 بتحديد شروط تجميع المياه الاصطناعي.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.97.414", "water_royalty", "كيفيات تحديد وتحصيل الإتاوة عن استعمال مياه الملك العام المائي (المرسوم 2.97.414)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.97.414 يتعلق بكيفيات تحديد وتحصيل الإتاوة عن استعمال مياه الملك العام ا.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.97.489", "water_domain", "تعيين حدود الملك العام المائي وتقويم مجاري المياه واستخراج مواد البناء (المرسوم 2.97.489)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.97.489 بتعيين حدود الملك العام المائي وتقويم مجاري المياه واستخراج مواد.pdf", cspj())], {**CSPJ, "gaps_ok": True}),
    ("المرسوم 2.97.657", "water_protection_zones", "تحديد مناطق الحماية ومدارات المحافظة والمنع (المرسوم 2.97.657)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.97.657 يتعلق بتحديد مناطق الحماية ومدارات المحافظة والمنع.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.97.787", "water_quality", "معايير جودة المياه وجرد درجات تلوث المياه (المرسوم 2.97.787)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.97.787 يتعلق بمعايير جودة المياه ويجرد درجات تلوث المياه.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.97.875", "wastewater", "استخدام المياه المستعملة (المرسوم 2.97.875)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.97.875 يتعلق باستخدام المياه المستعملة.pdf", cspj())], dict(CSPJ)),
    ("القانون 62.17", "collective_lands_law", "الوصاية الإدارية على الجماعات السلالية وتدبير أملاكها (القانون 62.17)", "real_estate", "المادة",
     [(R, "tmpE79D.pdf", cspj())], dict(CSPJ)),
    ("ظهير 1.69.30", "collective_irrigation", "أراضي الجماعات السلالية الواقعة في دوائر الري (ظهير 1.69.30)", "real_estate", "الفصل",
     [(R, "tmp563C.pdf", cspj(word="الفصل", drop_lines=(r"^(?:ي\s*)+$", r"^\d{0,2}\s*ر$", r"من القانون رقم 64\.17 القاض", r"^1969[()]\s*المتعلق بالأراض", "6807 – 24 ذو الحجة", "الجريدة الرس ?مية عدد 6807", "الظهري الشيف رقم")))], {**CSPJ, "fixes": CSPJ["fixes"] + [(r"\)([^()\n]{1,80})\(", r"(\1)"), ("مقتضبات", "مقتضيات"), (r"(?<![\u0621-\u064A])(ال)?أراض ي", r"\1أراضي")]}),
    ("القانون 63.17", "collective_delimitation", "التحديد الإداري لأراضي الجماعات السلالية (القانون 63.17)", "real_estate", "المادة",
     [(R, "التحديد الإداري لأراضي الجماعات السلالية.pdf", cspj())], dict(CSPJ)),
]
# صيغ أحدث لقوانين في المكتبة تحل محل مصادرها في مواضعها (لا تُنقل في ترتيب المكتبة):
#   house_reps وparties: 27.11 و29.11 كما غيرهما 53.25 و54.25 (نشرة المجلس، مارس 2026): تعود المواد التي حُذفت في v8.13؛
#   road_victims: ظهير 1.84.177 كما غيره 70.24 (فبراير 2026)، ملف بلا خرائط ToUnicode أصلاً (Adobe): الحروف من الخطوط الشقيقة (harvest)،
#   وقوبلت المواد 17 و20 و22-24 بنص القانون 70.24 في ج.ر 7478 كلمة كلمة؛ وحواشيه في متن الصفحات (foot)، والجدول الملحق لا يُنقل.
# أما نشرتا المجلس لـ17.95 و5.96 (ماي 2025) فتذكران 19.20 و96.21 في رأسهما ونص المواد التي مسّاها قديم (المادة 245 ما زالت تجيز
# الأسهم لحاملها، والمادة 1 من 5.96 بلا شركة الأسهم المبسطة): لا تحلان محل صيغتي المكتبة اللتين حُذفت منهما تلك المواد
V814_REPLACE = {
    "house_reps": ("tmp2F3A.pdf", cspj(), dict(CSPJ)),
    "parties": ("tmp6694.pdf", cspj(), dict(CSPJ)),
    "road_victims": ("tmpAFE.pdf", cspj(cidmap={"Calibri-Bold|1081": "%", "Sultan Medium|146": "لى", "Sultan Medium|173": "ف", "|18": "لج", "Arial-BoldMT|29": ":", "Calibri-Bold|895": "("}, foot=r"^(?:الجريدة الرسمية عدد \d+ بتاريخ .*ص\.? ?\d+\.?|تم (?:تغيير|تتميم|نسخ|تعويض|إضافة)\b.*(?:بمقتض|بموجب).*)$"), dict(CSPJ)),
}
SOURCES = [(x[0], x[1], x[2], x[3], x[4], [(R, V814_REPLACE[x[1]][0], V814_REPLACE[x[1]][1])], V814_REPLACE[x[1]][2])
           if x[1] in V814_REPLACE else x for x in SOURCES] + V814


# ---- v8.14 (الدفعة الثانية) — القوانين والمراسيم والاتفاقيات التي رفعها المؤلف في 21 دجنبر 2026 (New_folder_6.zip وNew_folder__2__7.zip) ----
# نشرات «قطب الدراسات والشؤون القانونية» بالمجلس الأعلى للسلطة القضائية (أبريل 2025 إلى دجنبر 2026)، وطبقة نصها سليمة في الغالب.
# التصحيح المعجمي (fix_token) يبدل في هذه النشرات كلمة نادرة صحيحة بكلمة شائعة قريبة منها: «الاستخدامات السلمية» ← «الإسلامية»،
# «الأضواء الخلفية» ← «الخلافية»، «بالنسبة للثلث» ← «للثلاث»، «يستوفى» و«تحمى» (مبنيان للمجهول) ← «يستوفي» و«تحمي»، «في الهواء الطلق» ←
# «الطلاق»، «الجمعيات العالمة» ← «العلامة»، «حمل الشارة» ← «الإشارة»… فيوقف فيها كلها (nofix)، ومنها مداخل الدفعة الأولى من v8.14 عدا
# نص الجريدة الرسمية بعمودين (2.22.92)، وتصلح بدله عيوب رسمها المعروفة: قواعد عامة لا تحتمل غير وجه واحد (LIG14)، وتصحيحات مسماة لكل
# قانون (TXT14) قوبلت بسياقها كلمة كلمة. وفي بعض النشرات خطوط تكسر «لا» («الولدة»، «اللتزام»): تُقرأ حروفها من الخطوط الشقيقة (harvest).
def _join_spaced14(m):
    return m.group(0).replace(" ", "")


LIG14 = [(r"(?<![\u0621-\u064A])" + a + r"(?![\u0621-\u064A])", b) for a, b in (
    ("أعاله", "أعلاه"), ("ألجل", "لأجل"), ("ألحكام", "لأحكام"), ("ألعوان", "لأعوان"), ("لسيما", "لاسيما"), ("ولسيما", "ولاسيما"),
    ("ثالثين", "ثلاثين"))] + [
    (r"(?<![\u0621-\u064A])ثالثة(?= (?:أشهر|أسابيع|أعضاء|أيام|سنوات|\(3\)))", "ثلاثة"),          # «ثالثة أشهر» = ثلاثة («لا» مكسورة)
    (r"(?<![\u0621-\u064A])ثالث(?= (?:سنوات|أشهر|مرات|\(3\)))", "ثلاث"),
    # الياء الأخيرة بعد الصاد والضاد والسين والشين مفصولة («الرياض ي»، «الشخص ي»، «مقتض ى»): لا ترد «ي» ولا «ى» كلمة وحدها
    (r"(?<![\u0621-\u064A])([\u0621-\u064A]*[صضسش]) ([يى])(?![\u0621-\u064A])", r"\1\2"),
    # فعل بحروف متباعدة (عنوان عريض في النشرة: «ي ح د د»، «ت ر ف ع»): ثلاثة أحرف مفردة فأكثر أولها ياء المضارعة أو تاؤها
    (r"(?<![\u0621-\u064A])[يت](?: [\u0621-\u064A]){2,}(?![\u0621-\u064A])", _join_spaced14)]
TXT14 = {
    # الدفعة الأولى (20 دجنبر 2026): كلمات انقسمت أو كُسرت «لا» فيها، وقوبلت بسياقها
    # (التصحيحات قبل ضم «ال» المفصولة، SPLIT_FIXES: فالمسافات داخل الكلمة اختيارية في النمط)
    "amo_self_employed": [(r"وإذا أ\s*س\s*ف\s*ف\s*ر\s*ت[^\n]{0,120}?ح\s*س\s*ف\s*ب(?= المعيارين)",
                           "وإذا أسفرت عملية التصنيف عن قابلية تصنيف الشخص، برسم نفس المهنة أو النشاط، حسب"),
                          ("غرف الفالحة", "غرف الفلاحة"), ("بنفقات العالج", "بنفقات العلاج"), ("الشهر الموال للشهر", "الشهر الموالي للشهر")],
    "collective_irrigation": [(r" 9 10 ي ق(?= يجب)", "")],
    "doping_decree": [("والأولويا ت", "والأولويات")],
    "drinking_water": [(r"(?<![\u0621-\u064A])ف (?=المواد الأولى|صنع البراميل)", "في ")],
    "water_discharges": [("إليها ف المادة", "إليها في المادة")],
    # عناوين الفصول بخط آخر مكسور (أرقام مكان الياء) تسربت إلى آخر المواد 7 و15 و16 و20: تحذف من نص المادة
    "ecompany": [(r"\n?الفصل الثاني: ك5ف5ات[^\n]*$", ""), (r"\n?الفصل الثالث: تسل5م[^\n]*$", ""), (r"\n?الفصل الرابع: ا لجنة[^\n]*$", ""),
                 (r"\n?الفصل الخامس: رقتض5ات[^\n]*$", ""), (r"رقم(?=\d)", "رقم ")],
    "finance_law": [("الصادر ب تنفيذه", "الصادر بتنفيذه"), ("7 ش ع ب ان 1419", "7 شعبان 1419"), ("المتبقى", "المتبقي")],
    "highways": [("المركبة م وقتا", "المركبة مؤقتا")],
    "house_reps": [("تجر د المحكمة", "تجرد المحكمة"), ("للإعذا ر", "للإعذار"), ("بعن ف", "بعنف"), ("بالناخ ب", "بالناخب"), ("والمشا ر", "والمشار"),
                   ("بإعذا ر", "بإعذار"), ("المعنيين بالمر", "المعنيين بالأمر")],
    "insertion_training": [(r" ى ر ى(?= )", ""), ("المتبقى", "المتبقي")],
    "private_transport": [("تستو ج به", "تستوجبه"), ("جوانب العربة ا وحواجزها", "جوانب العربة وحواجزها"), ("عادى", "عادي"), ("جماعى", "جماعي"),
                          ("الوصفى", "الوصفي"), ("مركزى", "مركزي")],
    "rail": [("من ر بيع الأول", "من ربيع الأول"), (r"ربيع ال ?خر(?![\u0621-\u064A])", "ربيع الآخر")],
    "water_royalty": [("للس لطتين", "للسلطتين"), ("والتجهي ز", "والتجهيز"), ("والوزي ر", "والوزير"), ("الصبي ب", "الصبيب"), ("بالخل ل", "بالخلل"),
                      ("وجب ت تصفية", "وجبت تصفية"), ("مأم وري", "مأموري"), ("الصع ب", "الصعب"), ("اكتشافه ذا الخلل", "اكتشاف هذا الخلل"),
                      ("طبق ت", "طبقت"), ("حجم ا يساوي", "حجما يساوي")],
    "floods": [("ملا كانت عليه", "لما كانت عليه")],
    "pensions_self_employed": [("خالفا لأحكام", "خلافا لأحكام")],
    "sports": [("السالمة", "السلامة"), ("صالحية", "صلاحية")],
    "syndic": [(r"الفي \(2000\)", "ألفي (2000)")],
    "wastewater": [("مخطط لدارة", "مخطط لإدارة")],
    "water_rights": [("سجال للملاحظات", "سجلا للملاحظات")],
    "driving_licence": [("للمعنى بالأمر", "للمعني بالأمر")],
    "car_rental": [("ينوى", "ينوي"), ("التخلى", "التخلي")],
    "annuity_tariff": [("جمادي الأولى", "جمادى الأولى")],
    "parties": [("جمادي الأولى", "جمادى الأولى")],
    # الدفعة الثانية (21 دجنبر 2026)
    "judiciary_institute": [("يدب ر", "يدبر")],
    "sworn_translators": [(r"(?<![\u0621-\u064A])بيهم(?![\u0621-\u064A])", "بينهم"), ("مؤقنا", "مؤقتا"), ("ارتكها", "ارتكبها"), ("وجويا", "وجوبا"), ("أساليها", "أساليبها"), (r"(?<![\u0621-\u064A])تحمد مبالغ", "تحدد مبالغ"), ("لتجهير", "لتجهيز"), ("أجهز تها", "أجهزتها"), (r"المشار إلهم", "المشار إليهم"), (r"المخلف(?=ين|$|[^\u0621-\u064A])", "المحلف"), ("ي ؤاز ره", "يؤازره"), ("تخص ص", "تخصص"), ("نائبا ل لأمين", "نائبا لأمين"), ("قبل م تم شهر", "قبل متم شهر"), (r"(?<![\u0621-\u064A])الا يكون", "ألا يكون"), ("ولا يسرى", "ولا يسري")],
    "liaison_judges": [("وت ر ص د", "وترصد")],
    "judges_rating": [("تحتوى على", "تحتوي على")],
    "clerks_statute": [(r"(?<![\u0621-\u064A])وال يمكن", "ولا يمكن")],
    "cspj_staff": [("وأسلك في ي ي ذلك", "وأسلك في ذلك"), ("السر المهن وأسلك", "السر المهني وأسلك")],
    "notaries_decree": [("جميع ا الإجراءات", "جميع الإجراءات"), ("رسم الوالدة", "رسم الولادة")],
    "notary_account": [(r"(?<![\u0621-\u064A])وصال(?= )", "وصلا"), (r"(?<![\u0621-\u064A])فضال عن", "فضلا عن")],
    "civil_costs": [("أو المصفى أو", "أو المصفي أو")],
    "hague_child_protection": [("وص لاحيات", "وصلاحيات"), (r"الانفص\s*ال\s*ال?جسدي", "الانفصال الجسدي"), ("بالس ماح", "بالسماح"), ("بمص طلح", "بمصطلح"), ("بمس ؤوليته", "بمسؤوليته"), ("ومبس طة", "ومبسطة"), ("جنس يتها", "جنسيتها"), ("بالمس ائل", "بالمسائل"), ("مورس ت", "مورست"), (r"(?<![\u0621-\u064A])س مح", "سمح"), (r"(?<![\u0621-\u064A])س بقها", "سبقها"), ("نص ت عليه", "نصت عليه"), ("يعترف ب الإجراءات", "يعترف بالإجراءات"), (r"(?<![\u0621-\u064A])س ينفذ", "سينفذ"), ("أي ش كل", "أي شكل"), ("وخص وص ا", "وخصوصا"), ("في ش أن", "في شأن"), ("معرض ا ", "معرضا "), (r"(?<![\u0621-\u064A])س تبرم", "ستبرم"), (r"(?<![\u0621-\u064A])س تطبق", "ستطبق"), ("وتوض ح", "وتوضح"), ("التي ش ملتها", "التي شملتها"), ("لس لطات", "لسلطات")],
    "france_family_convention": [("بالتع او ن", "بالتعاون"), ("تتعاو ن", "تتعاون")],
    "nuclear_liability": [("و10أعلاه", "و10 أعلاه")],
    "legal_deposit": [("الجار بها العمل المتعلقة بحقو المؤلف والحقو المجاورة", "الجاري بها العمل المتعلقة بحقوق المؤلف والحقوق المجاورة"), (" ?ي ق ق 2(?= )", "")],
    "dentists_order": [("عملا ب الفقرات", "عملا بالفقرات")],
    "midwifery": [("الش ئ المقضي", "الشيء المقضي")],
    "architects": [("كقائ م", "كقائم")],
    "agri_advisors": [("الشركة ت وجد", "الشركة توجد")],
    "accountants_ethics": [(r"(?<![\u0621-\u064A])عالقة(?![\u0621-\u064A])", "علاقة")],
    "accounting_experts_decree": [("المكلف ب المالية", "المكلف بالمالية"), (r"(?<![\u0621-\u064A])عمال (?=ب)", "عملا "), (r"رقم \.15\.89\.", "رقم 15.89."), (r"رقم ،15\.89", "رقم 15.89،")],
    "apostille": [(r"تثبت شك+لية أبوسك+تيل عند مللها بشك+ل صك+حيح، صك+حة التوقيع وصك+فة الموقع", "تثبت شكلية أبوستيل عند ملئها بشكل صحيح، صحة التوقيع وصفة الموقع"), (r"يككعككفككت الككتككوقككيككع، والككخككتككم، والككطككابككع المككوجككود عككلككى شك+ ك+لك+يك+ة أبك+وسك+تك+يك+ل مك+ن أي مصك+ادقك+ة\.", "يعفى التوقيع، والختم، والطابع الموجود على شكلية أبوستيل من أي مصادقة.")],
}


def _sp14(bad):
    """نمط لكلمات كما ظهرت في المكتبة: المسافة بين حرفين اختيارية (التصحيح قبل SPLIT_FIXES)، وحدّا الكلمة محفوظان."""
    out = []
    for i, ch in enumerate(bad):
        if ch == " ":
            out.append(r"\s*")
            continue
        out.append(re.escape(ch))
        if i + 1 < len(bad) and "\u0621" <= ch <= "\u064A" and "\u0621" <= bad[i + 1] <= "\u064A":
            out.append(r"\s?")
    pre = r"(?<![\u0621-\u064A])" if "\u0621" <= bad[0] <= "\u064A" else ""
    post = r"(?![\u0621-\u064A])" if "\u0621" <= bad[-1] <= "\u064A" else ""
    return pre + "".join(out) + post


# v8.14 (الدفعة الثانية، المراجعة الأخيرة): ما بقي بعد التصحيحات السابقة، وجدته فحوص آلية على نصوص v8.14 كلها (كلمة انقسمت بمسافة،
# وحرف شارد أول السطر، وكلمة سقط حرفها الأخير، وحرف مكان آخر «قاسي المستعجلات»، وسنة ممتنعة «9701»)، وقوبلت كل واحدة بنص الملف
# (pdftotext) أو بصورة صفحته. النص الحرفي يُحوَّل بـ_sp14، والأنماط المركبة (re.compile) تبقى كما هي.
TXT14B = {
    "basin_agencies": [("حو ضين", "حوضين")],
    "civil_status_decree": [("يتول ضابط", "يتولى ضابط")],
    "collapsing_buildings": [("التجديد الحضر التي", "التجديد الحضري التي"), ("المكلفو بذلك", "المكلفون بذلك")],
    # الفصل 3: «يجب أن تضع جماعة النواب(9) كل جماعة سلالية(10) معنية بالأمر لائحة ذوي الحقوق»: الحاشيتان وحرفا «ذوي الحقوق» في أول السطر.
    # الفصل 18: «ل» من «الأول» وإحالة الحاشية 19. الفصل 20: سطر «2- نسخت.» أُخذ أولَ حاشية فسقط ما بعده في صفحته (نص الملف)
    "collective_irrigation": [(re.compile(r"(?m)^9 10 ي ق\s+(?=يجب)"), ""), ("لائحة ذو الحقو بمجرد", "لائحة ذوي الحقوق بمجرد"),
                              ("الظهير الشريف ل 19 رقم", "الظهير الشريف رقم"), ("ربيع الأو 1416", "ربيع الأول 1416"),
                              (re.compile(r"(في الفصلين 7 و10؛)$"),
                               "\\1\n2- نسخت.\nويتم بدون صائر تسجيل ما يلي في الدفاتر العقارية:\n1- العمليات المشار اليها أعلاه؛\n"
                               "2- اللائحة المنصوص عليها في الفصل 5؛\n3- عمليات نقل الارث المتعلقة بالحصص المشاعة في عقار غير مجزا.")],
    "copyright": [("تعني التناز للمنتج عن الحقو المادية", "تعني التنازل للمنتج عن الحقوق المادية"), ("5.65 إلي 11.65", "5.65 إلى 11.65")],
    "dangerous_goods": [("بق يادة", "بقيادة")],
    "finance_law": [("لأمور خصوصية الي تبين", "لأمور خصوصية التي تبين")],
    "physicians_order": [("بالقانو رقم 49.03", "بالقانون رقم 49.03")],
    "private_transport": [("إلى الا بواب", "إلى الأبواب")],
    "product_safety": [("والقانو رقم 28.07", "والقانون رقم 28.07")],
    # الظهير 1.99.296 بتاريخ فاتح رمضان 1420 (10 ديسمبر 1999)، و25 يوليو 1970: أرقام انعكس ترتيبها
    "rail": [("من لد نه", "من لدنه"), ("ويستم دوا", "ويستمدوا"), (re.compile(r"(?<![\u0621-\u064A])ر\s?بيع(?=\s+ال)"), "ربيع"),
             (re.compile(r"رقم 99\.296 1 بتاريخ فاتح رمضان 4201"), "رقم 1.99.296 بتاريخ فاتح رمضان 1420"),
             (re.compile(r"\(25 يوليو 9701\)"), "(25 يوليو 1970)")],
    # المادة 52: «المشار إليها في أ و ب أعلاه» (أي البندين أ وب)، لا «أو»
    "road_rules": [("جر يح", "جريح"), ("الر مال", "الرمال"), ("متو اليين", "متواليين"), ("لحو ادث", "لحوادث"),
                   (re.compile(r"(?<=المشار إليها في )أو ب(?= أع)"), "أ و ب")],
    "sports": [("وع لا ماتها", "وعلاماتها"), ("وع لام اتها", "وعلاماتها"), ("بصلا حية", "بصلاحية")],
    "sports_decree": [("كل رياض يحقق", "كل رياضي حقق")],
    "tourism": [("ويسر مفعوله", "ويسري مفعوله"), ("السياحي الأخر من", "السياحي الأخرى من")],
    "water_discharges": [("للوزارة الني ينتمي", "للوزارة التي ينتمي")],
    "clerks_statute": [("5 رج ب 1429", "5 رجب 1429")],
    "france_family_convention": [("التي أ صدرت", "التي أصدرت"), ("الأ حقية", "الأحقية")],
    "highways_decree": [("بإدراجه أ إدراج", "بإدراجه أو إدراج")],
    "house_reps": [("الأنترنيت أ لأنظمة المعلوماتية", "الأنترنيت أو الأنظمة المعلوماتية"), ("مراك ش", "مراكش"), ("الخز نة الجهويون", "الخزنة الجهويون")],
    "insertion_training": [(re.compile(r"(?m)^ى ر ى\s+"), "")],
    "liaison_judges": [("المحكوم علبه م", "المحكوم عليهم"), (re.compile(r"(?m)^ي ساهم"), "يساهم"), ("اقتراح تحي ينها", "اقتراح تحيينها")],
    "sworn_translators": [("و أ لا يتجاوز", "وألا يتجاوز"), (re.compile(r"(?m)^ت حدث لدى"), "تحدث لدى"), (re.compile(r"(?m)^ي عين الترجمان"), "يعين الترجمان"),
                          (re.compile(r"(?m)^ي عفى"), "يعفى"), ("مع عدد هن داخل", "مع عددهن داخل")],
    "uae_judicial_convention": [(re.compile(r"للفقرتين أو ب(?= من)"), "للفقرتين أ و ب")],
    # المادة 5: حاشية «تمت أضافته… بالجريدة الرسمية» في ذيل صفحتها دخلت المتن بين «رأس المال» و«المعتمد»؛ و«ض» مكان «×» في الصيغة
    # الحسابية ومكان «/» في «خمس (1/5)» (صورة الصفحتين 8 و9 من الملف)
    "road_victims": [(re.compile(r"من رأس المال\s*تمت\s*أضافته[^\n]{0,260}?بالجريدة الرسمية\s*(?=المعتمد)"), "من رأس المال "),
                     (re.compile(r"خمس \(5 ض 1\)"), "خمس (1/5)"), (re.compile(r"(?<=\)) ض (?=\(رأس)"), " × ")],
    "water_royalty": [("يع اد تقييم", "يعاد تقييم"), ("بقرار مش رك", "بقرار مشترك"), ("ويس تخدم", "ويستخدم")],
    "water_permits": [(re.compile(r"\(الند5\)"), "(البند 5)"), (re.compile(r"المشار السه(?= أع)"), "المشار إليه")],
    "architects": [("مدة عضو يتهم", "مدة عضويتهم")],
    "civil_costs": [("في مي دان التحفيظ", "في ميدان التحفيظ")],
    "hague_child_protection": [("وس حب التحفظات", "وسحب التحفظات")],
    "highways": [("المصا بة بعطب", "المصابة بعطب"), ("قارع تي الطريق", "قارعتي الطريق")],
    "journalists": [("الفوتوغ رافيين", "الفوتوغرافيين")],
    "journalists_decree": [("وط ابع وتوقيع", "وطابع وتوقيع")],
    "parties": [("تز كية لوائح", "تزكية لوائح")],
    "vehicle_impound": [("إزا حة", "إزاحة"), ("التعر يفات", "التعريفات")],
    # المادة 46: «ي ن 80»: حرفا «تسري» و«القانون» الأخيران ورقم الصفحة في أول السطر
    "copropriety": [("ي ن 80 تسر أحكام هذا القانو على", "تسري أحكام هذا القانون على")],
    # «قاضي المستعجلات» مطبوعة «قاسي» في ست من ثمانٍ في نشرة المجلس نفسها، و«تقضي» و«مضي» كذلك
    "strike": [(re.compile(r"(?<![\u0621-\u064A])(ل?)قاسي(?= المستعجلات)"), r"\1قاضي"), ("التي تقسي بإقرار", "التي تقضي بإقرار"),
               ("قبل مسي أربع", "قبل مضي أربع")],
    "nuclear_liability": [("الجهة ألمستغلة", "الجهة المستغلة")],
    # 20 شعبان 1373 = 24 أبريل 1954 (الظهير المانع لقنب الكيف)
    "drug_addiction": [(re.compile(r"20 شعبان 1973(?= \(24 ابريل 1954\))"), "20 شعبان 1373")],
}
for _k, _v in TXT14B.items():
    TXT14.setdefault(_k, []).extend((a if isinstance(a, re.Pattern) else _sp14(a), b) for a, b in _v)


def clean14(slug, lo):
    """نشرة سليمة الحروف: لا تصحيح معجمي، والتصحيحات المسماة لهذا القانون ثم العامة (LIG14)."""
    if lo.get("quirks"):            # نص الجريدة بعمودين (2.22.92) وصيغة الأمانة العامة (44.14): يبقى لهما التصحيح المعجمي، والياء المفصولة تُضم
        return {**lo, "fixes": list(lo.get("fixes", [])) + TXT14.get(slug, []) + [LIG14[-2]]}
    return {**lo, "nofix": True, "fixes": list(lo.get("fixes", [])) + TXT14.get(slug, []) + LIG14}


V814B = [
    ("القانون التنظيمي 90.15", "regency_council", "مجلس الوصاية (القانون التنظيمي 90.15)", "constitutional", "المادة",
     [(R, "القانون التنظيمي رقم 90.15 المتعلق بمجلس الوصاية.pdf", cspj())], dict(CSPJ)),
    ("القانون التنظيمي 128.12", "esec", "المجلس الاقتصادي والاجتماعي والبيئي (القانون التنظيمي 128.12)", "constitutional", "المادة",
     [(R, "القانون التنظيمي رقم 128.12 المتعلق بالمجلس الاقتصادي والاجتماعي والبيئي.pdf", cspj())], dict(CSPJ)),
    ("القانون 30.11", "election_observation", "شروط وكيفيات الملاحظة المستقلة والمحايدة للانتخابات (القانون 30.11)", "constitutional", "المادة",
     [(R, "tmp8CA3.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.26.311", "young_candidates_support", "صرف الدعم المالي العمومي للوائح الترشيح المقدمة من لدن مترشحات ومترشحين لا تزيد أعمارهم على 35 سنة لانتخاب أعضاء مجلس النواب (المرسوم 2.26.311)", "constitutional", "المادة",
     [(R, "tmp6726.pdf", cspj())], dict(CSPJ)),
    ("القانون 38.21", "judicial_inspection", "المفتشية العامة للشؤون القضائية (القانون 38.21)", "judicial_org", "المادة",
     [(R, "القانون رقم 38.21 المتعلق بالمفتشية العامة للشؤون القضائية.pdf", cspj())], dict(CSPJ)),
    ("القانون 37.22", "judiciary_institute", "المعهد العالي للقضاء (القانون 37.22)", "judicial_org", "المادة",
     [(R, "قانون  المعهد العالي للقضاء.pdf", cspj())], dict(CSPJ)),
    ("القانون 28.25", "judges_social_works", "إحداث وتنظيم مؤسسة محمد السادس للأعمال الاجتماعية للقضاة وموظفي السلطة القضائية (القانون 28.25)", "judicial_org", "المادة",
     [(R, "tmp6CF4.pdf", cspj())], dict(CSPJ)),
    ("القانون 52.23", "sworn_translators", "تنظيم مهنة التراجمة المحلفين (القانون 52.23)", "judicial_org", "المادة",
     [(R, "tmp6C6E.pdf", cspj(cidmap={}))], dict(CSPJ)),
    ("القانون 29.08", "lawyer_companies", "الشركات المدنية المهنية للمحاماة (القانون 29.08)", "judicial_org", "المادة",
     [(R, "ظهير شريف رقم 1.08.102 صادر في 20 من شوال 1429 (20 أكتوبر 2008) بتنفيذ القانون رقم 29.08 المتعل.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.25.970", "liaison_judges", "مهام قضاة الاتصال ومسطرة انتقائهم وتعيينهم (المرسوم 2.25.970)", "judicial_org", "المادة",
     [(R, "tmpEA0B.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.75.883", "judges_rating", "شروط وكيفية تنقيط القضاة وترقيتهم في الدرجة والرتبة (المرسوم 2.75.883)", "judicial_org", "الفصل",
     [(R, "مرسوم رقم 2.75.883 بتاريخ 20 ذي الحجة 1395 (23 دجنبر 1975) يحدد شروط وكيفية تنقيط القضاة وتر.pdf", cspj(word="الفصل"))], dict(CSPJ)),
    ("المرسوم 2.24.865", "judges_leaves", "قائمة الرخص الاستثنائية التي يستفيد منها القضاة وقائمة الأمراض المخولة لرخص المرض المتوسطة والطويلة الأمد (المرسوم 2.24.865)", "judicial_org", "المادة",
     [(R, "مرسوم بتحديد قائمة الرخص الاستثنائية.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.11.473", "clerks_statute", "النظام الأساسي الخاص بهيئة كتابة الضبط (المرسوم 2.11.473)", "judicial_org", "المادة",
     [(R, "مرسوم رقم 2.11.473 صادر في 15 من شوال  1432 (14 سبتمبر 2011) بشأن النظام الأساسي الخاص بهيئة .pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.21.345", "financial_courts_clerks", "هيئة كتابة الضبط بالمحاكم المالية (المرسوم 2.21.345)", "judicial_org", "المادة",
     [(R, "مرسوم رقم 345.21. 2 .صادر في 5 ذي القعدة 1442(16يونيو 2021) بشأن هيئة كتابة الضبط بالمحاكم ا.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.18.71", "cspj_staff", "النظام الأساسي لموظفي المجلس الأعلى للسلطة القضائية (المرسوم 2.18.71)", "judicial_org", "المادة",
     [(R, "مرسوم رقم 71-18-2 صادر في 18 من شوال 1439.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.12.725", "notaries_decree", "تطبيق القانون 32.09 المتعلق بتنظيم مهنة التوثيق (المرسوم 2.12.725)", "judicial_org", "المادة",
     [(R, "مرسوم رقم 2.12.725 صادر في 25 من ربيع الآخر 1434 (8 مارس 2013) بتطبيق القانون رقم 32.09 المتعل.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.14.289", "notary_account", "تنظيم وتسيير الحساب المفتوح باسم الموثق بصندوق الإيداع والتدبير (المرسوم 2.14.289)", "judicial_org", "المادة",
     [(R, "مرسوم رقم 2.14.289 صادر في 14 من رجب 1435 (14 ماي 2014)بتنظيم وتسيير الحساب المفتوح باسم الم.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.16.157", "notaries_fund", "تمثيل الإدارة في مجلس إدارة صندوق ضمان الموثقين وكيفيات تطبيق المادة 94 من القانون 32.09 (المرسوم 2.16.157)", "judicial_org", "المادة",
     [(R, "مرسوم رقم 2.16.157 صادر في 19 من ذي الحجة 1437 (21 سبتمبر 2016).pdf", cspj())], dict(CSPJ)),
    ("المرسوم الملكي 514.65", "legal_aid", "المساعدة القضائية (المرسوم الملكي 514.65 بمثابة قانون)", "civil_proc", "الفصل",
     [(R, "المساعدة القضائية.pdf", cspj(word="الفصل"))], dict(CSPJ)),
    ("قانون المصاريف القضائية (1984)", "civil_costs", "المصاريف القضائية في القضايا المدنية والتجارية والإدارية (الملحق I من قانون المالية لسنة 1984)", "civil_proc", "الفصل",
     [(R, "tmpE3F2.pdf", cspj(word="الفصل"))], dict(CSPJ)),
    ("ظهير 1.60.305 (الإكراه البدني)", "civil_coercion", "استعمال الإكراه البدني في القضايا المدنية (ظهير 1.60.305 كما غيّره القانون 30.06)", "civil_proc", "الفصل",
     [(R, "استعمال الاكراه البدني في القضايا المدنية.pdf", cspj(word="الفصل"))], {**CSPJ, "min_articles": 3}),
    ("القانون 23.86", "criminal_costs", "تنظيم المصاريف القضائية في الميدان الجنائي (القانون 23.86)", "criminal_proc", "المادة",
     [(R, "tmp6554.pdf", cspj())], dict(CSPJ)),
    ("القانون 77.17", "forensic_medicine", "تنظيم ممارسة مهام الطب الشرعي (القانون 77.17)", "criminal_proc", "المادة",
     [(R, "tmp5F1.pdf", cspj())], dict(CSPJ)),
    ("ظهير 1.73.282", "drug_addiction", "زجر الإدمان على المخدرات السامة ووقاية المدمنين على هذه المخدرات (ظهير 1.73.282)", "criminal", "الفصل",
     [(R, "JURITE_Loi-1.73.282.pdf", word14("الفصل"))], dict(WORD)),
    ("القانون 27.14", "human_trafficking", "مكافحة الاتجار بالبشر (القانون 27.14)", "criminal", "المادة",
     [(R, "tmp7450.pdf", cspj())], {**CSPJ, "drop": ["1", "2", "3"], "min_articles": 4, "gaps_ok": True}),
    ("المرسوم 2.04.88", "family_council", "تكوين مجلس العائلة وتحديد مهامه (المرسوم 2.04.88)", "family", "المادة",
     [(R, "مرسوم رقم 2.04.88 صادر في 25 من ربيع الآخر 1425 (14يونيو2004)بشأن تكوين مجلس العائلة وتحدي.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.22.04", "civil_status_decree", "تطبيق القانون 36.21 المتعلق بالحالة المدنية (المرسوم 2.22.04)", "family", "المادة",
     [(R, "مرسوم رقم 2.22.04 صادر في 3 ذي الحجة 1444 (22 يونيو 2023) لتطبيق القانون رقم 36.21 المتعلق بال.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.07.975", "naturalization_committee", "تكوين وكيفية عمل اللجنة المكلفة بالبت في طلبات التجنيس (المرسوم 2.07.975)", "family", "المادة",
     [(R, "مرسوم رقم 2.07.975 صادر في 28 من شوال 1429 (28أكتوبر 2008) بشأن تكوين وكيفية عمل اللجنة المك.pdf", cspj())], {**CSPJ, "min_articles": 3}),
    ("ظهير 12 غشت 1913 (الوضعية المدنية للأجانب)", "foreigners_status", "الوضعية المدنية للفرنسيين والأجانب في المغرب (ظهير 12 غشت 1913)", "family", "الفصل",
     [(R, "tmp3BDA.pdf", cspj(word="الفصل"))], dict(CSPJ)),
    ("اتفاقية لاهاي 1980", "hague_abduction", "اتفاقية لاهاي المتعلقة بالجوانب المدنية للاختطاف الدولي للأطفال (25 أكتوبر 1980)", "family", "المادة",
     [(R, "tmp1B36.pdf", cspj())], dict(CSPJ)),
    ("اتفاقية لاهاي 1996", "hague_child_protection", "اتفاقية لاهاي المتعلقة بالاختصاص والقانون المطبق والاعتراف والتنفيذ والتعاون في مجال المسؤولية الأبوية وإجراءات حماية الأطفال (19 أكتوبر 1996)", "family", "المادة",
     [(R, "tmp4C9F.pdf", cspj(cidmap={}))], dict(CSPJ)),
    ("اتفاقية نيويورك 1956", "maintenance_abroad", "الاتفاقية الدولية المتعلقة باستيفاء واجب النفقة في الخارج (نيويورك، 20 يونيو 1956)", "family", "الفصل",
     [(R, "tmp3AC7.pdf", cspj(word="الفصل", colon_heads=True))], dict(CSPJ)),
    ("الاتفاقية المغربية الفرنسية 1981", "france_family_convention", "الاتفاقية المتعلقة بحالة الأشخاص والأسرة وبالتعاون القضائي بين المملكة المغربية والجمهورية الفرنسية (10 غشت 1981)", "family", "الفصل",
     [(R, "tmp6B84.pdf", cspj(word="الفصل", head_x=[(r"^\W*(الفصل|المادة)\s+ال\s?و\s?ل(?:ى)?\s*$", r"\1 1"), (r"^\W*(الفصل)\s+الواحد\s+والعشرون\s*$", r"\1 21")]))], dict(CSPJ)),
    ("الاتفاقية المغربية الإسبانية 1997", "spain_custody_convention", "اتفاقية التعاون القضائي والاعتراف وتنفيذ المقررات القضائية في مادة الحضانة وحق الزيارة وإرجاع الأطفال بين المغرب وإسبانيا (30 ماي 1997)", "family", "المادة",
     [(R, "tmpB51F.pdf", cspj())], dict(CSPJ)),
    ("الاتفاقية المغربية المصرية 1998", "egypt_family_convention", "اتفاقية التعاون القضائي في مجال الأحوال الشخصية وحالة الأشخاص بين المغرب ومصر (27 ماي 1998)", "family", "المادة",
     [(R, "tmp70C6.pdf", cspj(head_x=[(r"^\W*(المادة)\s+الواحدة\s+والعشرون\s*$", r"\1 21")]))], dict(CSPJ)),
    ("الاتفاقية المغربية التونسية 2001", "tunisia_family_convention", "اتفاقية التعاون القضائي في مجال الأحوال الشخصية وحالة الأشخاص بين المغرب وتونس (5 أكتوبر 2001)", "family", "المادة",
     [(R, "tmp934A.pdf", cspj())], dict(CSPJ)),
    ("الاتفاقية المغربية الإماراتية 2006", "uae_judicial_convention", "اتفاقية التعاون القضائي في المسائل الجنائية وتسليم المجرمين وفي المسائل المدنية والتجارية وقضايا الأسرة بين المغرب والإمارات العربية المتحدة (21 أبريل 2006)", "civil_proc", "المادة",
     [(R, "tmp278D.pdf", cspj(head_x=[(r"^\W*(المادة)\s*\((\d{1,3})\)\s*(?:[-–]\s*)?(.*)$", r"\1 \2 \3")]))], dict(CSPJ)),
    ("اتفاقية لاهاي 1961 (الأبوستيل)", "apostille", "الاتفاقية بشأن إلغاء إلزامية التصديق على العقود العمومية الأجنبية (لاهاي، 5 أكتوبر 1961)", "civil_proc", "المادة",
     [(R, "tmpC4FD.pdf", cspj())], dict(CSPJ)),
    ("القانون 94.12", "collapsing_buildings", "المباني الآيلة للسقوط وتنظيم عمليات التجديد الحضري (القانون 94.12)", "real_estate", "المادة",
     [(R, "tmp960F.pdf", cspj())], dict(CSPJ)),
    ("ظهير 29 دجنبر 1953 (المحافظ العام)", "conservator_general", "مهمة واختصاصات المحافظ العام على الأملاك العقارية (ظهير 29 دجنبر 1953)", "real_estate", "الفصل",
     [(R, "tmp55B6.pdf", cspj(word="الفصل"))], {**CSPJ, "min_articles": 2}),
    ("القانون 70.14", "opci", "هيئات التوظيف الجماعي العقاري (القانون 70.14)", "commercial", "المادة",
     [(R, "القانون المتعلق بهيئات التوظيف الجماعي العقاري.pdf", cspj())], dict(CSPJ)),
    ("القانون 24.09", "product_safety", "سلامة المنتوجات والخدمات (القانون 24.09)", "commercial", "المادة",
     [(R, "tmp1CF1.pdf", cspj())], dict(CSPJ)),
    ("القانون 2.00", "copyright", "حقوق المؤلف والحقوق المجاورة (القانون 2.00)", "commercial", "المادة",
     [(R, "tmp449C.pdf", cspj())], dict(CSPJ)),
    ("القانون 12.02", "nuclear_liability", "المسؤولية المدنية في مجال الأضرار النووية (القانون 12.02)", "obligations", "المادة",
     [(R, "القانون رقم 12.02 المتعلق بالمسؤولية المدنية في مجال الأضرار النووية.pdf", cspj())], dict(CSPJ)),
    ("القانون 68.99", "legal_deposit", "الإيداع القانوني (القانون 68.99)", "administrative", "المادة",
     [(R, "tmpC8C5.pdf", cspj(drop_lines=("^2- القانون رقم 2-00 المتعلق بحقوق المؤلف", r"^\(18 ماي 2000\)، ص 1112")))], dict(CSPJ)),
    ("المرسوم 2.15.426", "finance_laws_decree", "إعداد وتنفيذ قوانين المالية (المرسوم 2.15.426)", "administrative", "المادة",
     [(R, "مرسوم رقم 2.15.426 صادر في 28 من رمضان 1436 (15 يوليو 2015) يتعلق بإعداد وتنفيذ قوانين المال.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.11.112", "ministries_inspection", "المفتشيات العامة للوزارات (المرسوم 2.11.112)", "administrative", "المادة",
     [(R, "مرسوم رقم 112-11-2 صادر في 20 من رجب 1432 (23 يونيو 2011) في شأن المفتشيات العامة للوزارات.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.97.1053", "service_cars", "شروط استعمال السيارات الخاصة لحاجات المصلحة ومبالغ التعويضات الكيلومترية (المرسوم 2.97.1053)", "administrative", "المادة",
     [(R, "tmp7DF7.pdf", cspj(drop_lines=("^الجريدة الرسمية عدد 4558 بتاريخ 7 شوال 1418",)))], {**CSPJ, "min_articles": 4}),
    ("المرسوم 2.04.554", "hajj_committee", "تنظيم اللجنة الملكية للحج (المرسوم 2.04.554)", "administrative", "المادة",
     [(R, "مرسوم في شأن تنظيم اللجنة الملكية للحج.pdf", cspj())], dict(CSPJ)),
    ("القانون 08.12", "physicians_order", "الهيئة الوطنية للطبيبات والأطباء (القانون 08.12)", "labour", "المادة",
     [(R, "tmpB271.pdf", cspj())], dict(CSPJ)),
    ("القانون 07.05", "dentists_order", "هيئة أطباء الأسنان الوطنية (القانون 07.05)", "labour", "المادة",
     [(R, "tmpD8EB.pdf", cspj(head_after=[("قواعد الاختصاص وطرق الطعن", "^المادة 59$", "المادة 58")]))], dict(CSPJ)),
    ("القانون 44.13", "midwifery", "مزاولة مهنة القبالة (القانون 44.13)", "labour", "المادة",
     [(R, "tmp864.pdf", cspj(cidmap={}))], dict(CSPJ)),
    ("القانون 016.89", "architects", "مزاولة مهنة الهندسة المعمارية وإحداث هيئة المهندسين المعماريين الوطنية (القانون 016.89)", "labour", "المادة",
     [(R, "tmpBEAF.pdf", cspj())], dict(CSPJ)),
    ("القانون 62.12", "agri_advisors", "تنظيم مهنة المستشار الفلاحي (القانون 62.12)", "labour", "المادة",
     [(R, "tmp3FDE.pdf", cspj())], dict(CSPJ)),
    ("القانون 05.12", "tourist_guides", "تنظيم مهنة المرشد السياحي (القانون 05.12)", "labour", "المادة",
     [(R, "tmpD1E3.pdf", cspj())], dict(CSPJ)),
    ("القانون 11.16", "travel_agents", "تنظيم مهنة وكيل الأسفار (القانون 11.16)", "labour", "المادة",
     [(R, "tmpF9FF.pdf", cspj())], dict(CSPJ)),
    ("القانون 127.12", "chartered_accountants", "تنظيم مهنة محاسب معتمد وإحداث المنظمة المهنية للمحاسبين المعتمدين (القانون 127.12)", "labour", "المادة",
     [(R, "القانون رقم 127.12 المتعلق بتنظيم مهنة محاسب معتمد وبإحداث المنظمة المهنية للمحاس.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.23.150", "accountants_ethics", "المصادقة على مدونة الواجبات المهنية للمحاسبين المعتمدين (المرسوم 2.23.150)", "labour", "المادة",
     [(R, "مرسوم رقم 2.23.150 صادر في 13 من شوال 1445.pdf", cspj())], dict(CSPJ)),
    ("القانون 15.89", "accounting_experts", "تنظيم مهنة الخبرة المحاسبية وإنشاء هيئة الخبراء المحاسبين (القانون 15.89)", "labour", "المادة",
     [(R, "القانون رقم 15.89 المتعلق بتنظيم مهنة الخبرة المحاسبية وإنشاء هيئة الخبراء المحاس.pdf", cspj())], dict(CSPJ)),
    ("المرسوم 2.93.521", "accounting_experts_decree", "تطبيق القانون 15.89 المتعلق بتنظيم مهنة الخبرة المحاسبية (المرسوم 2.93.521)", "labour", "المادة",
     [(R, "مرسوم لتطبيق القانون رقم 15.89 المتعلق بتنظيم مهنة الخبرة المحاسبية وإنشاء هيئة ا.pdf", cspj())], {**CSPJ, "unknown_max": 0.16}),
]
# صيغ أكمل أو أسلم لقوانين في المكتبة (نشرات المجلس، تحل محل مصادرها في مواضعها):
#   urbanism: 12.90 كما غيره 66.12 (أبريل 2025): تعود المواد 40 و41 و54-1 و54-2 و55 و63-1 والباب الرابع (64-80 و80-1) التي حذفت لأن نصها
#   القديم متجاوز؛ simplification: 55.19 كاملاً (كانت المواد 1-25 وحدها)؛ registry_proc: 2.13.18 بمادتيه 12 و26 بعد المرسوم 2.21.605
#   والمادة 16 منفصلة عن 15؛ civil_status وstrike: نص سليم الحروف بدل نص الجريدة المكسور («وحا 1 لمدن12»، «قاسي»)، والمادة 29 من 97.15
#   مطبوعة «المادة 19» في النشرة؛ kafala وcopropriety: نص بلا حواش متسربة ولا حروف مبدلة، وفيه 050.26 و041.25 (ويبقى ملفا التعديل).
V814B_REPLACE = {
    "urbanism": ("القانون رقم 012.90 المتعلق بالتعمير.pdf", {}, {}),
    "simplification": ("تبسيط المساطر والإجراءات الإدارية.pdf", {}, {}),
    "registry_proc": ("tmpB5E5.pdf", {}, {}),
    "civil_status": ("القانون رقم 36.21 المتعلق بالحالة المدنية.pdf", {}, {"patch": "data/texts/patch-civil_status.json"}),
    "strike": ("القانون التنظيمي رقم 97.15 المتعلق بتحديد شروط وكيفيات ممارسة حق الإضراب.pdf", {"head_after": [("^المادة 28$", "^المادة 19$", "المادة 29")]}, {}),
    "kafala": ("tmpD6C2.pdf", {}, {"patch": "data/texts/patch-kafala.json"}),
    "copropriety": ("tmpCEB6.pdf", {}, {"patch": "data/texts/patch-copropriety.json"}),
}
# معجم الإصلاح من المصدرين السابقين لـ18.00 و38.15 (من LEX_SOURCES)، فلا يتبدل إصلاح القوانين الأخرى بتبدل نصيهما هنا
LEX_FROZEN.update({x[1]: x for x in SOURCES if x[1] in ("copropriety", "judicial_org")})
_V814_CLEAN = {x[1] for x in V814} | set(V814_REPLACE)
SOURCES = [(x[0], x[1], x[2], x[3], x[4], [(R, V814B_REPLACE[x[1]][0], cspj(x[4], **V814B_REPLACE[x[1]][1]))],
            clean14(x[1], {**CSPJ, **V814B_REPLACE[x[1]][2]})) if x[1] in V814B_REPLACE
           else x[:6] + (clean14(x[1], x[6]),) if x[1] in _V814_CLEAN else x for x in SOURCES] + [x[:6] + (clean14(x[1], x[6]),) for x in V814B]
# القانون 50.00 (التراجمة المقبولون لدى المحاكم) نسخه القانون 52.23 (المادة 151) بعد ثلاثة أشهر من نشره في ج.ر 7478 (29 يناير 2026)
SOURCES = [x[:6] + ({**x[6], "repealed": "منسوخ بالمادة 151 من القانون 52.23 المتعلق بتنظيم مهنة التراجمة المحلفين ابتداء من دخوله حيز التنفيذ "
                                       "(بعد ثلاثة أشهر من نشره في ج.ر 7478 بتاريخ 29 يناير 2026)، وأحكامه المماثلة في القانون 52.23"},)
           if x[1] == "translators" else x for x in SOURCES]
# التنظيم القضائي: عنوان المادة 79 مطبوع «الادة 79» في الملف، فالتحقت المادة 79 بالمادة 78
SOURCES = [x[:5] + ([(m, f, {**o, "head": [(r"^\W*ا?الادة\s+(\d{1,3})\s*$", r"المادة \1")]}) for m, f, o in x[5]],) + x[6:]
           if x[1] == "judicial_org" else x for x in SOURCES]


CACHE = pathlib.Path(__import__("os").environ.get("QT_CORPUS_CACHE", "/tmp/qt-corpus-cache"))


def cached_lines(path, how, opt):
    import pickle
    CACHE.mkdir(parents=True, exist_ok=True)
    first, last = opt.get("pages", (0, None))
    f = CACHE / (hashlib.sha256(path.read_bytes()).hexdigest()[:16] + f"-glyphs3-{first}-{last}.pkl")
    if f.exists():
        pages = pickle.loads(f.read_bytes())
    else:
        pages = pdf_glyphs(path, first, last)
        f.write_bytes(pickle.dumps(pages))
    if opt.get("paren_space"):
        pages = paren_space(pages)
    return assemble(pages, cols=opt.get("cols", False), arcol=opt.get("arcol", False), small=opt.get("small"), gap=opt.get("gap", 0.15),
                    olap=opt.get("olap_space", False), small_heads=opt.get("small_heads", False))


def paren_space(pages):
    """بعض خطوط الجريدة الرسمية (2024-2025) ترسم المسافة بشكل «(» («المادة(9(أدناه»، «بالسجون،(ويشار»).
    الخط الذي يرسم «(» ولا يكاد يرسم «)» في الصفحات كلها (782 مقابل 4 في المرسوم 2.25.386) لا قوس فيه: قوسه مسافة.
    والأقواس الحقيقية في خطوط أخرى تبقى أزواجاً."""
    cnt = collections.Counter((g[6], g[4]) for _, gl in pages for g in gl if len(g) > 6 and g[4] in "()")
    fonts = {fn for (fn, ch), c in cnt.items() if ch == "(" and c >= 5 and cnt.get((fn, ")"), 0) <= 0.05 * c}
    return [(W, [g[:4] + (" ",) + g[5:] if len(g) > 6 and g[4] == "(" and g[6] in fonts else g for g in gl]) for W, gl in pages]


def bidi_ends(l):
    """سطر جاء بترتيبه المرئي لا المنطقي (نص 113.14 في «مجموعة القانون الإداري المغربي»): نقطة آخره في أوله
    («.القانون التنظيمي»)، وشرطة البند أو رقمه في آخره («تنظيم إدارة الجماعة؛ -»، «الوفاة؛ - 1»)، ونجمة العنوان الفرعي قبل نقطتيه."""
    b = BOLD if l.startswith(BOLD) else ""
    core = norm_line(l.lstrip(BOLD)).strip()
    m = re.search(r"(?:\s*⟦\d+:\d+⟧)+$", core)            # إحالات الحواشي تبقى آخر السطر
    tail = m.group(0) if m else ""
    core = core[:len(core) - len(tail)].rstrip()
    m = re.match(r"^([.،؛:]+)\s*(?=\S)", core)
    end = ""
    if m:
        core, end = core[m.end():].rstrip(), m.group(1)
    if re.search(r"\s\*\s*:$", core):
        core = "• " + re.sub(r"\s*\*\s*:$", ":", core)
    elif re.search(r"\s-\s*\d{1,2}$", core) and not re.match(r"^\d{1,2}\s*-", core):
        n = re.search(r"(\d{1,2})$", core).group(1)
        core = f"{n} - " + re.sub(r"\s*-\s*\d{1,2}$", "", core)
    elif re.search(r"\s-$", core) and not core.startswith("-"):
        core = "- " + core[:-1].rstrip()
    return b + core + end + tail


def tufixed(path, opt):
    """نسخة من الملف بخرائط ToUnicode مصححة (tools/fix_tounicode.py)، تُحفظ في ذاكرة الاستخراج المؤقتة."""
    sys.path.insert(0, str(ROOT / "tools"))
    from fix_tounicode import fix_pdf
    CACHE.mkdir(parents=True, exist_ok=True)
    # v8.14: خريطة الأشكال المجموعة وشيفرة الإصلاح نفسها جزء من مفتاح الذاكرة (تغيّر أيهما يعيد الإصلاح)
    extra = ((ROOT / "tools" / "glyphs_cspj.json").read_bytes() + (ROOT / "tools" / "fix_tounicode.py").read_bytes()
             if opt["tufix"] == "harvest" else b"")
    tag = hashlib.sha256(path.read_bytes() + json.dumps([opt["tufix"], opt.get("cidmap")], sort_keys=True).encode() + extra).hexdigest()[:16]
    out = CACHE / f"{tag}-tufix.pdf"
    if not out.exists():
        fix_pdf(path, out, opt["tufix"], opt.get("cidmap"))
    return out


def build_one(src, how, fname, opt):
    key, slug, title, branch, word = src[:5]
    ocr = False
    if how == "json":
        path = TEXTS / fname
        if not path.exists():
            return None, f"الملف غير موجود: data/texts/{fname}"
        arts = json_articles(path, word)
    elif how == "txt":
        path = TXT / fname
        if not path.exists():
            return None, f"الملف غير موجود: txt/{fname}"
        raw = path.read_text(encoding="utf-8", errors="replace")
        ocr = bool(re.search(r"^=== p-\d+", raw, re.M))     # نص مستخرج بالتعرف الضوئي على صور الصفحات
        lines = clean_pages(txt_pages(path))
        arts = split_articles(lines, word)
    else:
        path = find(fname, opt.get("sha"))
        if not path:
            return None, f"الملف غير موجود: {fname}"
        if how == "dustour":
            arts = dustour_articles(path)
        else:
            pages, notes = cached_lines(tufixed(path, opt) if opt.get("tufix") else path, how, opt)
            if opt.get("head"):
                for rx, rep in ([opt["head"]] if isinstance(opt["head"][0], str) else opt["head"]):
                    pages = [[(BOLD if l.startswith(BOLD) else "") + re.sub(rx, rep, l.lstrip(BOLD)) for l in p] for p in pages]
            for prev_rx, rx, rep in opt.get("head_after", ()):   # عنوان مطبوع خطأً («المادة 76» بعد 175): يُصحح في موضعه وحده
                seen = False
                for p in pages:
                    for k, l in enumerate(p):
                        core = NOTE.sub("", norm_line(l.lstrip(BOLD))).strip()
                        if re.search(prev_rx, core):
                            seen = True
                        elif seen and re.search(rx, core):
                            p[k] = (BOLD if l.startswith(BOLD) else "") + re.sub(rx, rep, core)
                            seen = None
                            break
                    if seen is None:
                        break
            for pg, before, line in opt.get("inject", ()):  # عنوان مرسوم صورةً في الملف (لا نص له): يُدرج عريضاً قبل السطر الذي يليه في صفحته
                p = pages[pg]
                k = next(k for k, l in enumerate(p) if re.search(before, NOTE.sub("", norm_line(l.lstrip(BOLD))).strip()))
                p.insert(k, BOLD + line)
            if opt.get("leaders"):          # جدول تعريفة: «وجيبة ثابتة ........ 100 درهم» سطر من النص لا فهرس، فنُبقيه بلا نقاط
                pages = [[re.sub(r"([؛.])\.+$", r"\1", re.sub(r"\s*:?\s*(?:\.{4,}|…{2,})[.…\s]*", ": ", l)) for l in p] for p in pages]
            if opt.get("bidi_ends"):
                pages = [[bidi_ends(l) for l in p] for p in pages]
            lines = clean_pages(pages, opt.get("drop_lines", ()), opt.get("foot"), opt.get("keep_lines"))
            if opt.get("sec_join"):         # «الباب الأول» وتحته «أحكام عامة» في سطر وحده: عنوان واحد «الباب الأول: أحكام عامة»
                # «multi» (صيغ الأمانة العامة للحكومة، v8.13): وقد يمتد العنوان العريض سطرين، ويكون الباب «مكرراً» («الباب الثالث مكرر»)
                joined, open_ = [], False
                for l in lines:
                    prev = NOTE.sub("", joined[-1].lstrip(BOLD)).strip() if joined else ""
                    c = NOTE.sub("", l.lstrip(BOLD)).strip()
                    plain = c and len(c) < 80 and not HEAD.match(c) and not SECTION.match(c) and not re.search(r"[.:؛،]$", c)
                    if prev and SECTION.match(prev) and re.fullmatch(r"\S+ \S+(?: مكرر(?:ة)?)?", prev) and plain:
                        # v8.14: «الباب الأول:» ونقطتاه في سطره (نشرات المجلس الأعلى للسلطة القضائية): لا «::»
                        joined[-1] = (BOLD if joined[-1].startswith(BOLD) else "") + prev.rstrip(" :") + ": " + c
                        open_ = opt.get("sec_join") == "multi" and l.startswith(BOLD)
                    elif open_ and l.startswith(BOLD) and plain:
                        joined[-1] = joined[-1].rstrip() + " " + c
                    else:
                        joined.append(l)
                        open_ = False
                lines = joined
            arts = split_articles(lines, word, opt.get("tail"), notes, opt.get("colon_heads", False), opt.get("titles", False),
                                  opt.get("not_heads", ()), opt.get("sections"), opt.get("tree"), opt.get("sec_bold", False),
                                  tuple(tuple(j) for j in opt.get("jumps", ())))
    return {"key": key, "slug": slug, "title": title, "branch": branch, "word": word, "how": how, "opt": opt, "ocr": ocr,
            "source": path.name, "sha": hashlib.sha256(path.read_bytes()).hexdigest()[:16], "articles": arts}, None


def build(src):
    """كل المرشحين لقانون واحد (يُختار أسلمهم بعد بناء المعجم)."""
    outs, errs = [], []
    for how, fname, opt in src[5]:
        law, err = build_one(src, how, fname, opt)
        (errs.append(err) if err else outs.append(law))
    return outs, errs


# حواشي الناشر: نُبقي ما يخبر بنسخ أو تغيير أو إحالة على نص رسمي (يحتاجه «المساعد» ليعرف الصيغة النافذة)،
# ونترك التعاليق والمقارنات والترجمات (رأي المحرر، لا معلومة تشريعية)
# ملاحظة التعديل بين قوسين في الصيغ المحينة («(عدلت أو تممت بمقتضى القانون رقم 59.13 بتاريخ 25 أغسطس 2016)»):
# في أول المادة أو في سطر وحدها، وقد يسبق القوسَ نقطتان من عنوان المادة («المادة 1 ( :عدلت…)»)
# وقد تسبقها الفقرة أو البند («(الفقرتان الأولى والثانية عدلتا…)»)، وقد ينكسر سطرها قبل السنة («25 أغسطس\n2016)»)
LEAD_NOTE = re.compile(r"(?:^|(?<=\n))[ \t]*\(\s*:?\s*((?:(?:ال)?(?:فقرة|فقرتان|فقرتين|فقرات|بند|بندان|بنود)[^()\n]{0,60}?\s)?"
                       r"(?:عدلتا|عدلت|غيرتا|غيرت|تممتا|تممت|أضيفتا|أضيفت|اضيفت|نسختا|نسخت|عوضت|حذفت|ألغيت|غير|تمم|أضيف|نسخ|عدل)"
                       r"[^()]*(?:\([^()]*\)[^()]*)*)\)[ \t]*[:.]?[ \t]*")
NOTE_KEEP = re.compile(r"(?:تم|وقع)\s+(?:نسخ|تغيير|تتميم|تعويض|إضافة|اضافة|حذف|إلغاء|الغاء)|نسخت|نسخ |غيرت|غير وتمم|تممت|عوضت|أضيفت|اضيفت"
                       r"|ألغيت|الغيت|بمقتضى|الجريدة الرسمية|القانون رقم|الظهير الشريف رقم|المرسوم رقم|ج\.\s?ر|معدل|ظهير|ظهائر")


# ---------------------------------------------------------------- التحقق ببنك الأسئلة
BANK_ALIAS = {
    "doc": r"^ق\.ل\.ع|قانون الالتزامات والعقود", "commerce": r"مدونة التجارة", "real_rights": r"39\.08", "family": r"مدونة الأسرة",
    "civil_proc": r"58\.25|المسطرة المدنية", "criminal_proc": r"المسطرة الجنائية|ق\.م\.ج|م\.م\.ج", "labour": r"مدونة الشغل",
    "criminal": r"مجموعة القانون الجنائي|^القانون الجنائي", "constitution": r"دستور(?!ي)", "judicial_org": r"38\.15", "sa": r"17\.95",
    "companies_other": r"5\.96", "civil_service": r"1958|1\.58\.008", "copropriety": r"18\.00", "land_registry": r"التحفيظ العقاري",
    "admin_courts": r"41\.90", "proximity_courts": r"42\.10", "commercial_lease": r"49\.16", "residential_lease": r"67\.12",
    "kafala": r"15\.01", "work_accidents": r"18\.12", "domestic_work": r"19\.12", "consumer": r"31\.08", "insurance": r"17\.99|التأمينات",
    "personal_data": r"09\.08", "access_info": r"31\.13", "adoul_plan": r"16\.03|خطة العدالة", "credit": r"103\.12", "awqaf": r"الأوقاف",
    "deconcentration": r"2\.17\.618|اللاتمركز", "admin_appeal": r"80\.03", "simplification": r"55\.19", "civil_status": r"36\.21",
    "strike": r"97\.15", "adoul": r"051\.26", "urbanism": r"(?<![\d.])12\.90(?![\d.])|قانون التعمير", "registry_proc": r"(?<![\d.])2\.13\.18(?![\d.])",
    "registry_digital": r"(?<![\d.])2\.18\.181(?![\d.])", "registry_fees": r"(?<![\d.])2\.16\.375(?![\d.])",
    "ancfcc": r"(?<![\d.])58\.00(?![\d.])",   # لا «1.58.008» (ظهير الوظيفة العمومية)
    # v8.4
    "subdivisions": r"(?<![\d.])25\.90(?![\d.])", "cspj": r"(?<![\d.])100\.13(?![\d.])", "judges": r"(?<![\d.])106\.13(?![\d.])",
    "procurement": r"(?<![\d.])2\.22\.431(?![\d.])", "expropriation": r"(?<![\d.])7\.81(?![\d.])",
    "prisons": r"(?<![\d.])10\.23(?![\d.])", "alt_penalties": r"(?<![\d.])2\.25\.386(?![\d.])", "regions": r"(?<![\d.])111\.14(?![\d.])",
    "istirjaa": r"(?<![\d.])1\.73\.213(?![\d.])|ظهير الاسترجاع",
    # v8.5
    "provinces": r"(?<![\d.])112\.14(?![\d.])", "communes": r"(?<![\d.])113\.14(?![\d.])",
    "public_services": r"(?<![\d.])54\.19(?![\d.])|ميثاق المرافق العمومية", "experts": r"(?<![\d.])01\.24(?![\d.])",
    "unconstitutionality": r"(?<![\d.])35\.24(?![\d.])", "violence_women": r"(?<![\d.])103\.13(?![\d.])",
    "urban_agencies": r"(?<![\d.])64\.23(?![\d.])",
    # v8.6
    "lawyers": r"(?<![\d.])66\.23(?![\d.])|مهنة المحاماة", "notaries": r"(?<![\d.])32\.09(?![\d.])|مهنة التوثيق",
    "industrial_property": r"(?<![\d.])17\.97(?![\d.])|الملكية الصناعية", "rent_to_own": r"(?<![\d.])51\.00(?![\d.])|الإيجار المفضي",
    "reasoning": r"(?<![\d.])03\.01(?![\d.])|بتعليل قراراتها|تعليل القرارات", "delegated_management": r"(?<![\d.])54\.05(?![\d.])|التدبير المفوض",
    "collective_lands": r"(?<![\d.])2\.19\.973(?![\d.])",
    # v8.13
    "competition": r"(?<![\d.])104\.12(?![\d.])",
    "ppp": r"(?<![\d.])86\.12(?![\d.])",
    "local_tax": r"(?<![\d.])47\.06(?![\d.])",
    "senior_posts": r"(?<![\d.])02\.12(?![\d.])",
    "parties": r"(?<![\d.])29\.11(?![\d.])",
    "house_reps": r"(?<![\d.])27\.11(?![\d.])",
    "local_elections": r"(?<![\d.])59\.11(?![\d.])",
    "house_councillors": r"(?<![\d.])28\.11(?![\d.])",
    "gie": r"(?<![\d.])13\.97(?![\d.])",
    "cooperatives": r"(?<![\d.])112\.12(?![\d.])",
    "press": r"(?<![\d.])88\.13(?![\d.])",
    "financial_courts": r"(?<![\d.])62\.99(?![\d.])",
    "social_security": r"(?<![\d.])1\.72\.184(?![\d.])|الضمان الاجتماعي",
    "arbitration": r"(?<![\d.])95\.17(?![\d.])",
    "associations": r"(?<![\d.])1\.58\.376(?![\d.])|حق تأسيس الجمعيات",
    "accountability": r"(?<![\d.])61\.99(?![\d.])",
    "trust_services": r"(?<![\d.])43\.20(?![\d.])",
    "nationality": r"(?<![\d.])1\.58\.250(?![\d.])|قانون الجنسية",
    "military_justice": r"(?<![\d.])108\.13(?![\d.])",
    "road_code": r"(?<![\d.])52\.05(?![\d.])",
    "money_laundering": r"(?<![\d.])43\.05(?![\d.])",
    "translators": r"(?<![\d.])50\.00(?![\d.])",
    "motions": r"(?<![\d.])64\.14(?![\d.])",
    "elections_code": r"(?<![\d.])9\.97(?![\d.])",
    "bailiffs": r"(?<![\d.])46\.21(?![\d.])",
    # v8.14
    "constitutional_court": r"(?<![\d.])066\.13(?![\d.])",
    "petitions": r"(?<![\d.])44\.14(?![\d.])",
    "finance_law": r"(?<![\d.])130\.13(?![\d.])",
    "amazigh": r"(?<![\d.])26\.16(?![\d.])",
    "press_council": r"(?<![\d.])09\.26(?![\d.])",
    "journalists": r"(?<![\d.])89\.13(?![\d.])",
    "press_card": r"(?<![\d.])2\.19\.121(?![\d.])",
    "press_support": r"(?<![\d.])2\.23\.1041(?![\d.])",
    "press_council_rules": r"(?<![\d.])2\.19\.896(?![\d.])",
    "journalists_decree": r"(?<![\d.])2\.95\.687(?![\d.])",
    "military_pensions": r"(?<![\d.])013\.71(?![\d.])",
    "military_guarantees": r"(?<![\d.])01\.12(?![\d.])",
    "military_service": r"(?<![\d.])44\.18(?![\d.])",
    "sports": r"(?<![\d.])30\.09(?![\d.])",
    "sports_decree": r"(?<![\d.])2\.10\.628(?![\d.])",
    "doping": r"(?<![\d.])97\.12(?![\d.])",
    "doping_decree": r"(?<![\d.])2\.18\.303(?![\d.])",
    "stadium_violence": r"(?<![\d.])2\.23\.155(?![\d.])",
    "rent_revision": r"مراجعة [اأ]ثمان الكراء",
    "rent_recovery": r"(?<![\d.])64\.99(?![\d.])",
    "tourism": r"(?<![\d.])80\.14(?![\d.])",
    "syndic": r"(?<![\d.])2\.23\.716(?![\d.])",
    "ecompany": r"(?<![\d.])2\.22\.92(?![\d.])",
    "minimum_wage": r"(?<![\d.])2\.25\.983(?![\d.])",
    "insertion_training": r"(?<![\d.])1\.93\.16(?![\d.])",
    "volunteering": r"(?<![\d.])06\.18(?![\d.])",
    "social_workers": r"(?<![\d.])45\.18(?![\d.])",
    "social_workers_decree": r"(?<![\d.])2\.22\.604(?![\d.])",
    "continuing_training": r"(?<![\d.])60\.17(?![\d.])",
    "amo_self_employed": r"(?<![\d.])98\.15(?![\d.])",
    "pensions_self_employed": r"(?<![\d.])99\.15(?![\d.])",
    "work_accidents_control": r"(?<![\d.])2\.17\.421(?![\d.])",
    "work_accident_pensions": r"(?<![\d.])2\.19\.770(?![\d.])",
    "annuity_tariff": r"(?<![\d.])2\.10\.319(?![\d.])",
    "mvi_foundation_fees": r"(?<![\d.])2\.22\.812(?![\d.])",
    "disability_scale": r"(?<![\d.])2\.84\.744(?![\d.])",
    "debt_recovery": r"(?<![\d.])15\.97(?![\d.])",
    "prosecution_transfer": r"(?<![\d.])33\.17(?![\d.])",
    "highways": r"(?<![\d.])4\.89(?![\d.])",
    "highways_decree": r"(?<![\d.])2\.89\.189(?![\d.])",
    "rail": r"(?<![\d.])52\.03(?![\d.])",
    "dangerous_goods": r"(?<![\d.])30\.05(?![\d.])",
    "road_safety_agency": r"(?<![\d.])103\.14(?![\d.])",
    "road_safety_agency_decree": r"(?<![\d.])2\.19\.732(?![\d.])",
    "sntl": r"(?<![\d.])25\.02(?![\d.])",
    "car_rental": r"(?<![\d.])2\.69\.351(?![\d.])",
    "private_transport": r"(?<![\d.])2\.80\.122(?![\d.])",
    "road_rules": r"(?<![\d.])2\.10\.420(?![\d.])",
    "professional_driving": r"(?<![\d.])2\.10\.314(?![\d.])",
    "vehicle_impound": r"(?<![\d.])2\.10\.312(?![\d.])",
    "road_safety_education": r"(?<![\d.])2\.10\.376(?![\d.])",
    "road_sanctions": r"(?<![\d.])2\.10\.419(?![\d.])",
    "driving_instruction": r"(?<![\d.])2\.10\.432(?![\d.])",
    "driving_licence": r"(?<![\d.])2\.10\.311(?![\d.])",
    "vehicles": r"(?<![\d.])2\.10\.421(?![\d.])",
    "road_fines": r"(?<![\d.])2\.10\.313(?![\d.])",
    "road_code_art_five": r"(?<![\d.])2\.20\.795(?![\d.])",
    "water": r"(?<![\d.])36\.15(?![\d.])",
    "dam_safety": r"(?<![\d.])30\.15(?![\d.])",
    "water_plans": r"المخطط الوطني للماء",
    "water_domain_exit": r"[اإ]خراج قطع [اأ]رضية من الملك العمومي المائي",
    "water_rights": r"(?<![\d.])2\.00\.474(?![\d.])",
    "water_discharges": r"(?<![\d.])2\.04\.553(?![\d.])",
    "drinking_water": r"(?<![\d.])2\.05\.1326(?![\d.])",
    "sanitation": r"(?<![\d.])2\.05\.1533(?![\d.])",
    "water_permits": r"(?<![\d.])2\.07\.96(?![\d.])",
    "water_declaration_delay": r"(?<![\d.])2\.13\.665(?![\d.])",
    "water_commission": r"(?<![\d.])2\.14\.500(?![\d.])",
    "basin_agencies": r"(?<![\d.])2\.17\.690(?![\d.])",
    "water_climate_council": r"(?<![\d.])2\.18\.233(?![\d.])",
    "water_police": r"(?<![\d.])2\.18\.453(?![\d.])",
    "basin_council": r"(?<![\d.])2\.18\.768(?![\d.])",
    "water_committee": r"(?<![\d.])2\.19\.205(?![\d.])",
    "water_banks": r"(?<![\d.])2\.20\.650(?![\d.])",
    "floods": r"(?<![\d.])2\.23\.80(?![\d.])",
    "water_inventory": r"(?<![\d.])2\.97\.178(?![\d.])",
    "water_recharge": r"(?<![\d.])2\.97\.224(?![\d.])",
    "water_royalty": r"(?<![\d.])2\.97\.414(?![\d.])",
    "water_domain": r"(?<![\d.])2\.97\.489(?![\d.])",
    "water_protection_zones": r"(?<![\d.])2\.97\.657(?![\d.])",
    "water_quality": r"(?<![\d.])2\.97\.787(?![\d.])",
    "wastewater": r"(?<![\d.])2\.97\.875(?![\d.])",
    "collective_lands_law": r"(?<![\d.])62\.17(?![\d.])",
    "collective_irrigation": r"(?<![\d.])1\.69\.30(?![\d.])",
    "collective_delimitation": r"(?<![\d.])63\.17(?![\d.])",
    "road_victims": r"(?<![\d.])1\.84\.177(?![\d.])",
    # v8.14 (الدفعة الثانية)
    "regency_council": r"(?<![\d.])90\.15(?![\d.])",
    "esec": r"(?<![\d.])128\.12(?![\d.])",
    "election_observation": r"(?<![\d.])30\.11(?![\d.])",
    "young_candidates_support": r"(?<![\d.])2\.26\.311(?![\d.])",
    "judicial_inspection": r"(?<![\d.])38\.21(?![\d.])",
    "judiciary_institute": r"(?<![\d.])37\.22(?![\d.])",
    "judges_social_works": r"(?<![\d.])28\.25(?![\d.])",
    "sworn_translators": r"(?<![\d.])52\.23(?![\d.])",
    "lawyer_companies": r"(?<![\d.])29\.08(?![\d.])",
    "liaison_judges": r"(?<![\d.])2\.25\.970(?![\d.])",
    "judges_rating": r"(?<![\d.])2\.75\.883(?![\d.])",
    "judges_leaves": r"(?<![\d.])2\.24\.865(?![\d.])",
    "clerks_statute": r"(?<![\d.])2\.11\.473(?![\d.])",
    "financial_courts_clerks": r"(?<![\d.])2\.21\.345(?![\d.])",
    "cspj_staff": r"(?<![\d.])2\.18\.71(?![\d.])",
    "notaries_decree": r"(?<![\d.])2\.12\.725(?![\d.])",
    "notary_account": r"(?<![\d.])2\.14\.289(?![\d.])",
    "notaries_fund": r"(?<![\d.])2\.16\.157(?![\d.])",
    "legal_aid": r"(?<![\d.])514\.65(?![\d.])",
    "civil_costs": r"المصاريف القضائية في القضايا المدنية",
    "civil_coercion": r"(?<![\d.])1\.60\.305(?![\d.])",
    "criminal_costs": r"(?<![\d.])23\.86(?![\d.])",
    "forensic_medicine": r"(?<![\d.])77\.17(?![\d.])",
    "drug_addiction": r"(?<![\d.])1\.73\.282(?![\d.])",
    "human_trafficking": r"(?<![\d.])27\.14(?![\d.])",
    "family_council": r"(?<![\d.])2\.04\.88(?![\d.])",
    "civil_status_decree": r"(?<![\d.])2\.22\.04(?![\d.])",
    "naturalization_committee": r"(?<![\d.])2\.07\.975(?![\d.])",
    "foreigners_status": r"الوضعية المدنية للفرنسيين وال[اأ]جانب|الوضعية المدنية لل[اأ]جانب",
    "hague_abduction": r"(?:ا|ل)لاختطاف الدولي لل[اأ]طفال",
    "hague_child_protection": r"اتفاقية لاهاي (?:لسنة )?1996",
    "maintenance_abroad": r"استيفاء واجب النفقة في الخارج",
    "france_family_convention": r"الاتفاقية المغربية الفرنسية",
    "spain_custody_convention": r"الاتفاقية المغربية ال[اإ]سبانية",
    "egypt_family_convention": r"الاتفاقية المغربية المصرية",
    "tunisia_family_convention": r"الاتفاقية المغربية التونسية",
    "uae_judicial_convention": r"الاتفاقية المغربية ال[اإ]ماراتية",
    "apostille": r"ال[اأ]بوستيل",
    "collapsing_buildings": r"(?<![\d.])94\.12(?![\d.])",
    "conservator_general": r"المحافظ العام على ال[اأ]ملاك العقارية",
    "opci": r"(?<![\d.])70\.14(?![\d.])",
    "product_safety": r"(?<![\d.])24\.09(?![\d.])",
    "copyright": r"(?:القانون|قانون) (?:رقم )?2[.\-]00(?![\d.])",
    "nuclear_liability": r"(?<![\d.])12\.02(?![\d.])",
    "legal_deposit": r"(?<![\d.])68\.99(?![\d.])",
    "finance_laws_decree": r"(?<![\d.])2\.15\.426(?![\d.])",
    "ministries_inspection": r"(?<![\d.])2\.11\.112(?![\d.])",
    "service_cars": r"(?<![\d.])2\.97\.1053(?![\d.])",
    "hajj_committee": r"(?<![\d.])2\.04\.554(?![\d.])",
    "physicians_order": r"(?<![\d.])08\.12(?![\d.])",
    "dentists_order": r"(?<![\d.])07\.05(?![\d.])",
    "midwifery": r"(?<![\d.])44\.13(?![\d.])",
    "architects": r"(?<![\d.])016\.89(?![\d.])",
    "agri_advisors": r"(?<![\d.])62\.12(?![\d.])",
    "tourist_guides": r"(?<![\d.])05\.12(?![\d.])",
    "travel_agents": r"(?<![\d.])11\.16(?![\d.])",
    "chartered_accountants": r"(?<![\d.])127\.12(?![\d.])",
    "accountants_ethics": r"(?<![\d.])2\.23\.150(?![\d.])",
    "accounting_experts": r"(?<![\d.])15\.89(?![\d.])",
    "accounting_experts_decree": r"(?<![\d.])2\.93\.521(?![\d.])",
}


# كيف يُذكر كل قانون في سؤال المستخدم (يُطابَق على نص مُطبَّع: الهمزات ألفاً، والتشكيل محذوف) — للبحث الدقيق «المادة N من …»
USER_ALIAS = {
    "doc": r"الالتزامات والعقود|ق\.?\s?ل\.?\s?ع|code des obligations|\bdoc\b|44\.00|107\.12|بيع العقار(?:ات)? في طور الانجاز",
    "commerce": r"مدونة التجارة|القانون التجاري|15\.95|code de commerce",
    "real_rights": r"الحقوق العينية|39\.08|droits r[ée]els",
    "family": r"مدونة الاسرة|قانون الاسرة|70\.03|code de la famille|moudawana",
    "civil_proc": r"المسطرة المدنية|ق\.?\s?م\.?\s?م|58\.25|proc[ée]dure civile",
    "criminal_proc": r"المسطرة الجنائية|ق\.?\s?م\.?\s?ج|22\.01|03\.23|proc[ée]dure p[ée]nale",
    "labour": r"مدونة الشغل|قانون الشغل|65\.99|code du travail",
    "criminal": r"القانون الجنائي|ق\.?\s?ج\b|code p[ée]nal",
    "constitution": r"الدستور|دستور|constitution",
    "judicial_org": r"التنظيم القضائي|38\.15|organisation judiciaire",
    "companies_other": r"5\.96|شركة التضامن|شركة التوصية|ذات المسؤولية المحدودة|شركة المحاصة|\bsarl\b",
    "civil_service": r"الوظيفة العمومية|النظام الاساسي العام|fonction publique",
    "copropriety": r"الملكية المشتركة|18\.00|copropri[ée]t[ée]",
    "land_registry": r"التحفيظ العقاري|immatriculation fonci[èe]re",
    "admin_courts": r"المحاكم الادارية|41\.90|tribunaux administratifs",
    "proximity_courts": r"قضاء القرب|42\.10|juridictions de proximit[ée]",
    "commercial_lease": r"الكراء التجاري|49\.16|bail commercial",
    "residential_lease": r"67\.12|المعدة للسكنى|الكراء السكني|bail d.habitation",
    "domestic_work": r"المنزليين|المنزليات|العمل المنزلي|العمال المنزلي|19\.12|travail domestique",
    "personal_data": r"المعطيات ذات الطابع الشخصي|المعطيات الشخصية|09\.08|donn[ée]es personnelles",
    "access_info": r"الحصول على المعلومات|31\.13|acc[èe]s [àa] l.information",
    "credit": r"مؤسسات الائتمان|103\.12|القانون البنكي|[ée]tablissements de cr[ée]dit",
    "awqaf": r"الاوقاف|الوقف|الحبس|الاحباس|habous|waqf",
    "admin_appeal": r"محاكم الاستئناف الادارية|80\.03",
    "civil_status": r"الحالة المدنية|36\.21|[ée]tat civil",
    "strike": r"الاضراب|97\.15|gr[èe]ve",
    "adoul": r"العدول|خطة العدالة|\badoul\b",
    "urbanism": r"التعمير|(?<![\d.])12\.90(?![\d.])|تصميم التهيئة|تصميم التنطيق|رخصة البناء|رخصة السكن|urbanisme",
    "registry_proc": r"(?<![\d.])2\.13\.18(?![\d.])|مرسوم اجراءات التحفيظ|اجراءات التحفيظ العقاري",
    "registry_digital": r"(?<![\d.])2\.18\.181(?![\d.])|التدبير الالكتروني|المنصة الالكترونية للوكالة",
    "registry_fees": r"(?<![\d.])2\.16\.375(?![\d.])|وجيبات المحافظة|تعريفة الوجيبات|تعريفة وجيبات|droits de conservation",
    "ancfcc": r"(?<![\d.])58\.00(?![\d.])|الوكالة الوطنية للمحافظة العقارية|\bancfcc\b",
    # v8.4
    "sa": r"شركات? المساهمة|(?<![\d.])17\.95(?![\d.])|soci[ée]t[ée]s? anonymes?",
    "consumer": r"حماية المستهلك|(?<![\d.])31\.08(?![\d.])|protection du consommateur",
    "subdivisions": r"التجزئات العقارية|التجزئة العقارية|المجموعات السكنية|تقسيم العقارات|(?<![\d.])25\.90(?![\d.])|lotissements?",
    "cspj": r"المجلس الاعلى للسلطة القضائية|(?<![\d.])100\.13(?![\d.])|conseil sup[ée]rieur du pouvoir judiciaire",
    "judges": r"النظام الاساسي للقضاة|(?<![\d.])106\.13(?![\d.])|statut des magistrats",
    "procurement": r"الصفقات العمومية|(?<![\d.])2\.22\.431(?![\d.])|march[ée]s publics",
    "expropriation": r"نزع الملكية|الاحتلال المؤقت|(?<![\d.])7\.81(?![\d.])|expropriation",
    "prisons": r"المؤسسات السجنية|(?<![\d.])10\.23(?![\d.])|[ée]tablissements p[ée]nitentiaires",
    "alt_penalties": r"(?<![\d.])2\.25\.386(?![\d.])|مرسوم العقوبات البديلة|كيفيات تطبيق العقوبات البديلة",
    "regions": r"(?<![\d.])111\.14(?![\d.])|القانون التنظيمي (?:رقم )?للجهات|المتعلق بالجهات|مجلس الجهة",
    "istirjaa": r"(?<![\d.])1\.73\.213(?![\d.])|ظهير (?:2 مارس 1973|الاسترجاع)|استرجاع (?:الاراضي|العقارات)|الاراضي المسترجعة",
    # v8.5
    "insurance": r"مدونة التامينات|(?<![\d.])17\.99(?![\d.])|code des assurances",
    "provinces": r"(?<![\d.])112\.14(?![\d.])|العمالات والاقاليم|مجلس العمالة|مجلس الاقليم|مجالس العمالات",
    "communes": r"(?<![\d.])113\.14(?![\d.])|القانون التنظيمي (?:رقم )?للجماعات|المتعلق بالجماعات(?! الترابية)|مجلس الجماعة|المجلس الجماعي|رئيس الجماعة",
    "deconcentration": r"(?<![\d.])2\.17\.618(?![\d.])|اللاتمركز|d[ée]concentration",
    "public_services": r"(?<![\d.])54\.19(?![\d.])|ميثاق المرافق العمومية|charte des services publics",
    "experts": r"(?<![\d.])01\.24(?![\d.])|الخبراء القضائيين|الخبير القضائي|experts? judiciaires?",
    "unconstitutionality": r"(?<![\d.])35\.24(?![\d.])|الدفع بعدم (?:ال)?دستورية|exception d.inconstitutionnalit[ée]",
    "violence_women": r"(?<![\d.])103\.13(?![\d.])|العنف ضد (?:النساء|المراة)|violences? (?:à l.égard des|contre les) femmes",
    "urban_agencies": r"(?<![\d.])64\.23(?![\d.])|الوكالات? الجهوية للتعمير|الوكالات? الحضرية|agences? r[ée]gionales? d.urbanisme",
    # v8.6
    "kafala": r"(?<![\d.])15\.01(?![\d.])|كفالة الاطفال|الاطفال المهملين|الطفل المهمل|\bkafala\b",
    "work_accidents": r"(?<![\d.])18\.12(?![\d.])|حوادث الشغل|حادثة الشغل|accidents? du travail",
    "simplification": r"(?<![\d.])55\.19(?![\d.])|تبسيط المساطر|simplification des proc[ée]dures",
    "lawyers": r"(?<![\d.])66\.23(?![\d.])|مهنة المحاماة|قانون المحاماة|هيئات? المحامين|profession d.avocat",
    "notaries": r"(?<![\d.])32\.09(?![\d.])|مهنة التوثيق|قانون التوثيق|\bnotariat\b",
    "industrial_property": r"(?<![\d.])17\.97(?![\d.])|الملكية الصناعية|propri[ée]t[ée] industrielle",
    "rent_to_own": r"(?<![\d.])51\.00(?![\d.])|الايجار المفضي|location.accession",
    "reasoning": r"(?<![\d.])03\.01(?![\d.])|تعليل القرارات الادارية|بتعليل قراراتها|motivation des d[ée]cisions",
    "delegated_management": r"(?<![\d.])54\.05(?![\d.])|التدبير المفوض|gestion d[ée]l[ée]gu[ée]e",
    # المرسوم وحده (القانون 62.17 خارج المكتبة): لا يُربط برقم القانون كي لا تُعرض مادة المرسوم جواباً عن مادة القانون
    "collective_lands": r"(?<![\d.])2\.19\.973(?![\d.])|المرسوم التطبيقي (?:لل|ل)قانون (?:رقم )?62\.17|مرسوم الجماعات السلالية",
    # v8.13
    "competition": r"(?<![\d.])104\.12(?![\d.])|حرية الاسعار والمنافسة|قانون المنافسة|مجلس المنافسة|libert[ée] des prix et de la concurrence",
    "ppp": r"(?<![\d.])86\.12(?![\d.])|الشراكة بين القطاعين العام والخاص|عقود الشراكة|partenariat public.priv[ée]",
    "local_tax": r"(?<![\d.])47\.06(?![\d.])|جبايات الجماعات الترابية|الجبايات المحلية|الجبايات الجماعية|fiscalit[ée] des collectivit[ée]s",
    "senior_posts": r"(?<![\d.])02\.12(?![\d.])|التعيين في المناصب العليا|المناصب العليا|nomination aux fonctions sup[ée]rieures",
    "parties": r"(?<![\d.])29\.11(?![\d.])|الاحزاب السياسية|partis politiques",
    "house_reps": r"(?<![\d.])27\.11(?![\d.])|مجلس النواب|chambre des repr[ée]sentants",
    "local_elections": r"(?<![\d.])59\.11(?![\d.])|انتخاب اعضاء مجالس الجماعات الترابية|الانتخابات الجماعية|election des membres des conseils",
    "house_councillors": r"(?<![\d.])28\.11(?![\d.])|مجلس المستشارين|chambre des conseillers",
    "gie": r"(?<![\d.])13\.97(?![\d.])|المجموعات ذات النفع الاقتصادي|groupements? d.int[ée]r[êe]t [ée]conomique",
    "cooperatives": r"(?<![\d.])112\.12(?![\d.])|التعاونيات|التعاونية|coop[ée]ratives?",
    "press": r"(?<![\d.])88\.13(?![\d.])|الصحافة والنشر|قانون الصحافة|presse et (?:de l.)?[ée]dition",
    "financial_courts": r"(?<![\d.])62\.99(?![\d.])|المحاكم المالية|المجلس الاعلى للحسابات|المجالس الجهوية للحسابات|juridictions financi[èe]res",
    "social_security": r"(?<![\d.])1\.72\.184(?![\d.])|الضمان الاجتماعي|s[ée]curit[ée] sociale",
    "arbitration": r"(?<![\d.])95\.17(?![\d.])|التحكيم والوساطة|قانون التحكيم|الوساطة الاتفاقية|arbitrage",
    "associations": r"(?<![\d.])1\.58\.376(?![\d.])|حق تاسيس الجمعيات|قانون الجمعيات|تاسيس الجمعيات|associations?",
    "accountability": r"(?<![\d.])61\.99(?![\d.])|الامرين بالصرف|المحاسبين العموميين|ordonnateurs",
    "trust_services": r"(?<![\d.])43\.20(?![\d.])|خدمات الثقة|المعاملات الالكترونية|services de confiance",
    "nationality": r"(?<![\d.])1\.58\.250(?![\d.])|الجنسية المغربية|قانون الجنسية|nationalit[ée]",
    "military_justice": r"(?<![\d.])108\.13(?![\d.])|القضاء العسكري|المحكمة العسكرية|justice militaire",
    "road_code": r"(?<![\d.])52\.05(?![\d.])|مدونة السير|code de la route",
    "money_laundering": r"(?<![\d.])43\.05(?![\d.])|غسل الاموال|تبييض الاموال|blanchiment",
    "translators": r"(?<![\d.])50\.00(?![\d.])|التراجمة|traducteurs",
    "motions": r"(?<![\d.])64\.14(?![\d.])|الملتمسات في مجال التشريع|تقديم الملتمسات|motions en mati[èe]re l[ée]gislative",
    "elections_code": r"(?<![\d.])9\.97(?![\d.])|مدونة الانتخابات|code [ée]lectoral",
    "bailiffs": r"(?<![\d.])46\.21(?![\d.])|المفوضين القضائيين|المفوض القضائي|commissaires? judiciaires?",
    # v8.14
    "constitutional_court": r"(?<![\d.])066\.13(?![\d.])|المحكمة الدستورية|cour constitutionnelle",
    "petitions": r"(?<![\d.])44\.14(?![\d.])|العرائض|تقديم العرائض|p[ée]titions?",
    "finance_law": r"(?<![\d.])130\.13(?![\d.])|القانون التنظيمي لقانون المالية|القانون التنظيمي للمالية|loi organique relative [àa] la loi de finances",
    "amazigh": r"(?<![\d.])26\.16(?![\d.])|الطابع الرسمي للامازيغية|اللغة الامازيغية|الامازيغية|\bamazighe?\b",
    "press_council": r"(?<![\d.])09\.26(?![\d.])|(?<![\d.])90\.13(?![\d.])|المجلس الوطني للصحافة|conseil national de la presse",
    "journalists": r"(?<![\d.])89\.13(?![\d.])|الصحافيين المهنيين|الصحفيين المهنيين|الصحافي المهني|journalistes? professionnels?",
    "press_card": r"(?<![\d.])2\.19\.121(?![\d.])|بطاقة الصحافة|carte de presse",
    "press_support": r"(?<![\d.])2\.23\.1041(?![\d.])|الدعم العمومي لقطاعات الصحافة|دعم الصحافة",
    "press_council_rules": r"(?<![\d.])2\.19\.896(?![\d.])|النظام الداخلي للمجلس الوطني للصحافة",
    "journalists_decree": r"(?<![\d.])2\.95\.687(?![\d.])|(?<![\d.])21\.94(?![\d.])",
    "military_pensions": r"(?<![\d.])013\.71(?![\d.])|رواتب التقاعد العسكرية|التقاعد العسكري|المعاشات العسكرية",
    "military_guarantees": r"(?<![\d.])01\.12(?![\d.])|الضمانات الاساسية الممنوحة للعسكريين",
    "military_service": r"(?<![\d.])44\.18(?![\d.])|الخدمة العسكرية|التجنيد الاجباري|service militaire",
    "sports": r"(?<![\d.])30\.09(?![\d.])|التربية البدنية والرياضة|الجامعات الرياضية|الجمعيات الرياضية",
    "sports_decree": r"(?<![\d.])2\.10\.628(?![\d.])",
    "doping": r"(?<![\d.])97\.12(?![\d.])|المنشطات|dopage",
    "doping_decree": r"(?<![\d.])2\.18\.303(?![\d.])",
    "stadium_violence": r"(?<![\d.])2\.23\.155(?![\d.])|العنف بالملاعب|شغب الملاعب",
    "rent_revision": r"مراجعة اثمان الكراء|مراجعة اثمان كراء|مراجعة السومة الكرائية|الزيادة في الكراء|07\.03 (?:المتعلق )?بكيفية مراجعة",
    "rent_recovery": r"(?<![\d.])64\.99(?![\d.])|استيفاء الوجيبة الكرائية|الوجيبة الكرائية",
    "tourism": r"(?<![\d.])80\.14(?![\d.])|المؤسسات السياحية|الايواء السياحي|[ée]tablissements touristiques",
    "syndic": r"(?<![\d.])2\.23\.716(?![\d.])|السنديك|اتعاب السنديك|syndic",
    "ecompany": r"(?<![\d.])2\.22\.92(?![\d.])|احداث المقاولات بطريقة الكترونية|المنصة الالكترونية لاحداث المقاولات",
    "minimum_wage": r"(?<![\d.])2\.25\.983(?![\d.])|الحد الادنى للاجر|الحد الادنى القانوني للاجر|\bsmig\b|\bsmag\b",
    "insertion_training": r"(?<![\d.])1\.93\.16(?![\d.])|التكوين من اجل الادماج|عقد التكوين من اجل الادماج",
    "volunteering": r"(?<![\d.])06\.18(?![\d.])|العمل التطوعي|التطوع التعاقدي|volontariat",
    "social_workers": r"(?<![\d.])45\.18(?![\d.])|العاملين الاجتماعيين|العاملات والعاملين الاجتماعيين|travailleurs sociaux",
    "social_workers_decree": r"(?<![\d.])2\.22\.604(?![\d.])",
    "continuing_training": r"(?<![\d.])60\.17(?![\d.])|التكوين المستمر|formation continue",
    "amo_self_employed": r"(?<![\d.])98\.15(?![\d.])|التامين الاجباري الاساسي عن المرض الخاص بفئات المهنيين|تامين المستقلين",
    "pensions_self_employed": r"(?<![\d.])99\.15(?![\d.])|نظام المعاشات لفائدة فئات المهنيين|معاش المستقلين",
    "work_accidents_control": r"(?<![\d.])2\.17\.421(?![\d.])|مراقبة تطبيق احكام القانون رقم 18.12",
    "work_accident_pensions": r"(?<![\d.])2\.19\.770(?![\d.])|رفع مبالغ الايرادات",
    "annuity_tariff": r"(?<![\d.])2\.10\.319(?![\d.])|تاسيس الايرادات",
    "mvi_foundation_fees": r"(?<![\d.])2\.22\.812(?![\d.])|مؤسسة محمد السادس للنهوض بالاعمال الاجتماعية",
    "disability_scale": r"(?<![\d.])2\.84\.744(?![\d.])|جدول تقدير نسب العجز|نسب العجز",
    "debt_recovery": r"(?<![\d.])15\.97(?![\d.])|تحصيل الديون العمومية|مدونة التحصيل|recouvrement des cr[ée]ances publiques",
    "prosecution_transfer": r"(?<![\d.])33\.17(?![\d.])|رئاسة النيابة العامة|رئيس النيابة العامة|نقل اختصاصات السلطة الحكومية المكلفة بالعدل",
    "highways": r"(?<![\d.])4\.89(?![\d.])|الطرق السيارة|autoroutes?",
    "highways_decree": r"(?<![\d.])2\.89\.189(?![\d.])",
    "rail": r"(?<![\d.])52\.03(?![\d.])|الشبكة السككية|السكك الحديدية|ferroviaire",
    "dangerous_goods": r"(?<![\d.])30\.05(?![\d.])|البضائع الخطرة|marchandises dangereuses",
    "road_safety_agency": r"(?<![\d.])103\.14(?![\d.])|الوكالة الوطنية للسلامة الطرقية|\bnarsa\b",
    "road_safety_agency_decree": r"(?<![\d.])2\.19\.732(?![\d.])",
    "sntl": r"(?<![\d.])25\.02(?![\d.])|الشركة الوطنية للنقل والوسائل اللوجيستيكية|\bsntl\b",
    "car_rental": r"(?<![\d.])2\.69\.351(?![\d.])|السيارات المكراة بدون سائق|كراء السيارات",
    "private_transport": r"(?<![\d.])2\.80\.122(?![\d.])|النقل الخاص الجماعي",
    "road_rules": r"(?<![\d.])2\.10\.420(?![\d.])|قواعد السير على الطرق|قواعد السير",
    "professional_driving": r"(?<![\d.])2\.10\.314(?![\d.])|السياقة المهنية|السائق المهني",
    "vehicle_impound": r"(?<![\d.])2\.10\.312(?![\d.])|المحجز|توقيف المركبات|fourri[èe]re",
    "road_safety_education": r"(?<![\d.])2\.10\.376(?![\d.])|التربية على السلامة الطرقية",
    "road_sanctions": r"(?<![\d.])2\.10\.419(?![\d.])|التدابير الادارية ومعاينة المخالفات",
    "driving_instruction": r"(?<![\d.])2\.10\.432(?![\d.])|تعليم السياقة|مؤسسات تعليم السياقة|auto.?[ée]coles?",
    "driving_licence": r"(?<![\d.])2\.10\.311(?![\d.])|رخصة السياقة|permis de conduire",
    "vehicles": r"(?<![\d.])2\.10\.421(?![\d.])|مرسوم المركبات",
    "road_fines": r"(?<![\d.])2\.10\.313(?![\d.])|الغرامات التصالحية والجزافية|الغرامة التصالحية والجزافية",
    "road_code_art_five": r"(?<![\d.])2\.20\.795(?![\d.])|(?<![\d.])116\.14(?![\d.])",
    "water": r"(?<![\d.])36\.15(?![\d.])|قانون الماء|الملك العمومي المائي|loi sur l.eau",
    "dam_safety": r"(?<![\d.])30\.15(?![\d.])|سلامة السدود",
    "water_plans": r"المخطط الوطني للماء|المخطط التوجيهي للتهيئة المندمجة لموارد المياه|المخطط المحلي لتدبير المياه",
    "water_domain_exit": r"اخراج قطع ارضية من الملك العمومي المائي",
    "water_rights": r"(?<![\d.])2\.00\.474(?![\d.])|الحقوق المكتسبة على الملك العام المائي",
    "water_discharges": r"(?<![\d.])2\.04\.553(?![\d.])|الصب والسيلان",
    "drinking_water": r"(?<![\d.])2\.05\.1326(?![\d.])|المياه ذات الاستعمال الغذائي",
    "sanitation": r"(?<![\d.])2\.05\.1533(?![\d.])|التطهير المستقل",
    "water_permits": r"(?<![\d.])2\.07\.96(?![\d.])|التراخيص والامتيازات المتعلقة بالملك العام المائي",
    "water_declaration_delay": r"(?<![\d.])2\.13\.665(?![\d.])|التصريح باعمال جلب الماء",
    "water_commission": r"(?<![\d.])2\.14\.500(?![\d.])|اللجنة الوزارية للماء",
    "basin_agencies": r"(?<![\d.])2\.17\.690(?![\d.])|وكالات الاحواض المائية|وكالة الحوض المائي",
    "water_climate_council": r"(?<![\d.])2\.18\.233(?![\d.])|المجلس الاعلى للماء والمناخ",
    "water_police": r"(?<![\d.])2\.18\.453(?![\d.])|شرطة المياه",
    "basin_council": r"(?<![\d.])2\.18\.768(?![\d.])|مجلس الحوض المائي",
    "water_committee": r"(?<![\d.])2\.19\.205(?![\d.])|لجنة العمالة او الاقليم للماء",
    "water_banks": r"(?<![\d.])2\.20\.650(?![\d.])|الضفاف الحرة",
    "floods": r"(?<![\d.])2\.23\.80(?![\d.])|الفيضانات",
    "water_inventory": r"(?<![\d.])2\.97\.178(?![\d.])|جرد الموارد المائية",
    "water_recharge": r"(?<![\d.])2\.97\.224(?![\d.])|تجميع المياه الاصطناعي",
    "water_royalty": r"(?<![\d.])2\.97\.414(?![\d.])|الاتاوة عن استعمال مياه",
    "water_domain": r"(?<![\d.])2\.97\.489(?![\d.])|حدود الملك العام المائي|تقويم مجاري المياه",
    "water_protection_zones": r"(?<![\d.])2\.97\.657(?![\d.])|مناطق الحماية ومدارات المحافظة",
    "water_quality": r"(?<![\d.])2\.97\.787(?![\d.])|معايير جودة المياه|درجات تلوث المياه",
    "wastewater": r"(?<![\d.])2\.97\.875(?![\d.])|المياه المستعملة",
    "collective_lands_law": r"(?<![\d.])62\.17(?![\d.])|الوصاية الادارية على الجماعات السلالية|اراضي الجموع|terres collectives",
    "collective_irrigation": r"(?<![\d.])1\.69\.30(?![\d.])|دوائر الري",
    "collective_delimitation": r"(?<![\d.])63\.17(?![\d.])|التحديد الاداري لاراضي الجماعات السلالية",
    "road_victims": r"(?<![\d.])1\.84\.177(?![\d.])|(?<![\d.])70\.24(?![\d.])|حوادث السير|تعويض المصابين في حوادث|عربات برية ذات محرك|مركبات برية ذات محرك|accidents? de la (?:circulation|route)",
    # v8.14 (الدفعة الثانية)
    "regency_council": r"(?<![\d.])90\.15(?![\d.])|مجلس الوصاية|conseil de r[ée]gence",
    "esec": r"(?<![\d.])128\.12(?![\d.])|المجلس الاقتصادي والاجتماعي والبيئي|conseil [ée]conomique,? social et environnemental",
    "election_observation": r"(?<![\d.])30\.11(?![\d.])|الملاحظة المستقلة والمحايدة للانتخابات|ملاحظة الانتخابات|observation (?:ind[ée]pendante )?des [ée]lections",
    "young_candidates_support": r"(?<![\d.])2\.26\.311(?![\d.])|دعم لوائح الشباب|المترشحين الشباب",
    "judicial_inspection": r"(?<![\d.])38\.21(?![\d.])|المفتشية العامة للشؤون القضائية|inspection g[ée]n[ée]rale des affaires judiciaires",
    "judiciary_institute": r"(?<![\d.])37\.22(?![\d.])|المعهد العالي للقضاء|institut sup[ée]rieur de la magistrature",
    "judges_social_works": r"(?<![\d.])28\.25(?![\d.])|مؤسسة محمد السادس للاعمال الاجتماعية للقضاة",
    "sworn_translators": r"(?<![\d.])52\.23(?![\d.])|التراجمة المحلفين|الترجمان المحلف|التراجمة|traducteurs?(?: ass?erment[ée]s?)?",
    "lawyer_companies": r"(?<![\d.])29\.08(?![\d.])|الشركات المدنية المهنية للمحاماة|الشركة المدنية المهنية للمحاماة|soci[ée]t[ée]s? civiles? professionnelles? d'avocats",
    "liaison_judges": r"(?<![\d.])2\.25\.970(?![\d.])|قضاة الاتصال|قاضي الاتصال|magistrats? de liaison",
    "judges_rating": r"(?<![\d.])2\.75\.883(?![\d.])|تنقيط القضاة|ترقية القضاة",
    "judges_leaves": r"(?<![\d.])2\.24\.865(?![\d.])|الرخص الاستثنائية التي يستفيد منها القضاة|رخص المرض المتوسطة والطويلة الامد",
    "clerks_statute": r"(?<![\d.])2\.11\.473(?![\d.])|النظام الاساسي الخاص بهيئة كتابة الضبط|هيئة كتابة الضبط|greffiers?",
    "financial_courts_clerks": r"(?<![\d.])2\.21\.345(?![\d.])|كتابة الضبط بالمحاكم المالية",
    "cspj_staff": r"(?<![\d.])2\.18\.71(?![\d.])|موظفي المجلس الاعلى للسلطة القضائية",
    "notaries_decree": r"(?<![\d.])2\.12\.725(?![\d.])|تطبيق القانون 32\.09|مباراة الانخراط في مهنة التوثيق",
    "notary_account": r"(?<![\d.])2\.14\.289(?![\d.])|الحساب المفتوح باسم الموثق|حساب الموثق بصندوق الايداع والتدبير",
    "notaries_fund": r"(?<![\d.])2\.16\.157(?![\d.])|صندوق ضمان الموثقين",
    "legal_aid": r"(?<![\d.])514\.65(?![\d.])|المساعدة القضائية|assistance judiciaire",
    "civil_costs": r"المصاريف القضائية في القضايا المدنية|الرسوم القضائية|الرسم القضائي|frais de justice",
    "civil_coercion": r"(?<![\d.])1\.60\.305(?![\d.])|(?<![\d.])30\.06(?![\d.])|الاكراه البدني في القضايا المدنية|contrainte par corps",
    "criminal_costs": r"(?<![\d.])23\.86(?![\d.])|المصاريف القضائية في الميدان الجنائي|frais de justice criminelle",
    "forensic_medicine": r"(?<![\d.])77\.17(?![\d.])|الطب الشرعي|m[ée]decine l[ée]gale",
    "drug_addiction": r"(?<![\d.])1\.73\.282(?![\d.])|زجر الادمان على المخدرات|الادمان على المخدرات|toxicomanie",
    "human_trafficking": r"(?<![\d.])27\.14(?![\d.])|الاتجار بالبشر|traite des (?:[êe]tres humains|personnes)",
    "family_council": r"(?<![\d.])2\.04\.88(?![\d.])|مجلس العائلة|conseil de famille",
    "civil_status_decree": r"(?<![\d.])2\.22\.04(?![\d.])|تطبيق القانون 36\.21",
    "naturalization_committee": r"(?<![\d.])2\.07\.975(?![\d.])|طلبات التجنيس|لجنة التجنيس|naturalisation",
    "foreigners_status": r"الوضعية المدنية للفرنسيين والاجانب|ظهير الوضعية المدنية للاجانب|condition civile des (?:fran[çc]ais et des )?[ée]trangers",
    "hague_abduction": r"الاختطاف الدولي للاطفال|اتفاقية لاهاي لسنة 1980|enl[èe]vement international d'enfants",
    "hague_child_protection": r"اتفاقية لاهاي لسنة 1996|المسؤولية الابوية|protection des enfants",
    "maintenance_abroad": r"استيفاء واجب النفقة في الخارج|استيفاء النفقة في الخارج|اتفاقية نيويورك|recouvrement des aliments",
    "france_family_convention": r"الاتفاقية المغربية الفرنسية|الاتفاقية المتعلقة بحالة الاشخاص والاسرة|convention franco-marocaine",
    "spain_custody_convention": r"الاتفاقية المغربية الاسبانية|اتفاقية مدريد|حق الزيارة وارجاع الاطفال",
    "egypt_family_convention": r"الاتفاقية المغربية المصرية",
    "tunisia_family_convention": r"الاتفاقية المغربية التونسية",
    "uae_judicial_convention": r"الاتفاقية المغربية الاماراتية|تسليم المجرمين",
    "apostille": r"الابوستيل|الغاء الزامية التصديق|التصديق على العقود العمومية الاجنبية|apostille",
    "collapsing_buildings": r"(?<![\d.])94\.12(?![\d.])|المباني الايلة للسقوط|التجديد الحضري|b[âa]timents menaçant ruine",
    "conservator_general": r"المحافظ العام على الاملاك العقارية|المحافظ العام",
    "opci": r"(?<![\d.])70\.14(?![\d.])|هيئات التوظيف الجماعي العقاري|\bOPCI\b",
    "product_safety": r"(?<![\d.])24\.09(?![\d.])|سلامة المنتوجات والخدمات|s[ée]curit[ée] des produits",
    "copyright": r"(?:القانون|قانون) (?:رقم )?2[.\-]00(?![\d.])|حقوق المؤلف|الحقوق المجاورة|droits? d'auteur",
    "nuclear_liability": r"(?<![\d.])12\.02(?![\d.])|الاضرار النووية|المسؤولية المدنية في مجال الاضرار النووية|dommages nucl[ée]aires",
    "legal_deposit": r"(?<![\d.])68\.99(?![\d.])|الايداع القانوني|d[ée]p[ôo]t l[ée]gal",
    "finance_laws_decree": r"(?<![\d.])2\.15\.426(?![\d.])|اعداد وتنفيذ قوانين المالية",
    "ministries_inspection": r"(?<![\d.])2\.11\.112(?![\d.])|المفتشيات العامة للوزارات",
    "service_cars": r"(?<![\d.])2\.97\.1053(?![\d.])|التعويضات الكيلومترية|السيارات الخاصة لحاجات المصلحة",
    "hajj_committee": r"(?<![\d.])2\.04\.554(?![\d.])|اللجنة الملكية للحج",
    "physicians_order": r"(?<![\d.])08\.12(?![\d.])|الهيئة الوطنية للطبيبات والاطباء|هيئة الاطباء|ordre (?:national )?des m[ée]decins",
    "dentists_order": r"(?<![\d.])07\.05(?![\d.])|هيئة اطباء الاسنان|ordre (?:national )?des m[ée]decins[- ]dentistes",
    "midwifery": r"(?<![\d.])44\.13(?![\d.])|مهنة القبالة|القابلات|sages?-femmes?",
    "architects": r"(?<![\d.])016\.89(?![\d.])|(?<![\d.])16\.89(?![\d.])|الهندسة المعمارية|هيئة المهندسين المعماريين|architectes?",
    "agri_advisors": r"(?<![\d.])62\.12(?![\d.])|المستشار الفلاحي|conseil agricole",
    "tourist_guides": r"(?<![\d.])05\.12(?![\d.])|المرشد السياحي|المرشدين السياحيين|guides? de tourisme",
    "travel_agents": r"(?<![\d.])11\.16(?![\d.])|وكيل الاسفار|وكالات الاسفار|agences? de voyages",
    "chartered_accountants": r"(?<![\d.])127\.12(?![\d.])|المحاسب المعتمد|المحاسبين المعتمدين|comptables? agr[ée][ée]s?",
    "accountants_ethics": r"(?<![\d.])2\.23\.150(?![\d.])|مدونة الواجبات المهنية للمحاسبين المعتمدين",
    "accounting_experts": r"(?<![\d.])15\.89(?![\d.])|الخبرة المحاسبية|الخبراء المحاسبين|experts?[- ]comptables?",
    "accounting_experts_decree": r"(?<![\d.])2\.93\.521(?![\d.])",
}


def bank_refs():
    import glob
    out = collections.defaultdict(collections.Counter)
    files = [ROOT / "data" / "questions.json"] + sorted(pathlib.Path(p) for p in glob.glob(str(ROOT / "data" / "batch-*.json")))
    for f in files:
        for q in json.loads(f.read_text(encoding="utf-8"))["questions"]:
            src = q.get("source") or {}
            if q.get("src") != "text" or "اجتهاد" in src.get("law", ""):
                continue
            ref = src.get("ref", "").translate(DIG)
            if not re.search(r"(المادة|المادتان|المادتين|المواد|الفصل|الفصلان|الفصلين|الفصول)", ref):
                continue
            nums = []
            for m in re.finditer(r"(?<![\d.])(\d{1,4}(?:-\d{1,3})*)(?![\d.])(\s*مكرر(?:ة)?(?:\s*مرتين)?)?", ref):
                tok, parts = m.group(1), m.group(1).split("-")
                if len(parts) == 2 and int(parts[1]) > int(parts[0]):
                    nums += parts
                elif not (len(parts) == 1 and int(parts[0]) > 1300):
                    nums.append(tok + ((" مكرر مرتين" if "مرتين" in m.group(2) else " مكرر") if m.group(2) else ""))
            for slug, rx in BANK_ALIAS.items():
                if re.search(rx, src.get("law", "")):
                    out[slug].update(n.lstrip("0") or "0" for n in nums)
    return out


def check(law, refs):
    have = {a["n"] for a in law["articles"]}
    cited = refs.get(law["slug"], collections.Counter())
    miss = sorted(n for n in cited if n not in have)
    bases = {a["_key"][0] for a in law["articles"]}
    top = max(bases) if bases else 0
    gaps = [b for b in range(1, top + 1) if b not in bases]
    lens = [len(a["text"]) for a in law["articles"]] or [0]
    return {"articles": len(law["articles"]), "cited": len(cited), "missing": miss,
            "coverage": round(1 - len(miss) / len(cited), 4) if cited else None,
            "gaps": gaps, "gap_rate": round(len(gaps) / max(1, top), 4), "longest": max(lens)}


GATES = dict(coverage=0.95, gap_rate=0.10, garbled=0.002, unknown=0.10, longest=12000)


def verdict(chk, q, meta=None, law=None):
    meta = meta or {}
    why = []
    if law and law.get("ocr"):
        why.append("النص المتاح مستخرج بالتعرف الضوئي على صور الصفحات، وفيه أخطاء حرفية لا تصلح للاستشهاد")
    if meta.get("repealed"):                     # قانون نُسخ كله: لا يُعرض نصاً نافذاً مهما سلم استخراجه
        why.append(meta["repealed"])
    if meta.get("hold"):                         # v8.13: تعديل لاحق مسّ أغلب المواد ولم يُدمج بعد: لا يُعرض النص القديم
        why.append(meta["hold"])
    if chk["articles"] < meta.get("min_articles", 5):     # v8.14: مرسوم قصير (الحد الأدنى للأجر: 4 مواد) يُذكر عدد مواده صراحة
        why.append("لم تُستخرج مواده")
    if chk["coverage"] is not None and chk["cited"] >= 10 and chk["coverage"] < GATES["coverage"]:
        why.append(f"تغطية مراجع البنك {chk['coverage']:.0%}")
    if chk["gap_rate"] > GATES["gap_rate"] and not meta.get("gaps_ok"):
        why.append(f"ثغرات في الترقيم {chk['gap_rate']:.0%}")
    if q["garbled"] > GATES["garbled"] * max(1, q["tokens"]):
        why.append(f"حروف مشوهة ({q['garbled']})")
    # unknown_max (v8.14): نص سليم الحروف كثير المفردات التقنية غير الواردة في غيره (مرسوم النقل الخاص الجماعي: «مطفأة»، «حجيرات»، «بمتكآت»)
    if q["unknown"] > meta.get("unknown_max", GATES["unknown"]):
        why.append(f"كلمات غير معروفة {q['unknown']:.0%}")
    if chk["longest"] > GATES["longest"]:
        why.append(f"مادة طولها {chk['longest']} حرفاً (عناوين ضائعة)")
    return why


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--show", default="")
    ap.add_argument("--unk", default="", help="يعرض الكلمات المجهولة في هذه القوانين (للمراجعة)")
    ap.add_argument("--dump", default="", help="يكتب كل قانون مبني في هذا المجلد (للمراجعة، دون المساس بالمكتبة)")
    a = ap.parse_args()
    only = set(filter(None, a.only.split(",")))
    cands, errs = {}, {}
    for s in SOURCES:
        if only and s[1] not in only:
            continue
        outs, e = build(s)
        if outs:
            cands[s[1]] = (s, outs)
        else:
            errs[s[1]] = "؛ ".join(e)
    # المعجم من القوانين المستخرجة بحروف سليمة ومن نص بنك الأسئلة، دون ما فيه حروف بلا خريطة
    built = [l for slug, (_, outs) in cands.items() for l in outs[:1] if slug in LEX_SOURCES and slug not in LEX_FROZEN]
    for slug in sorted(LEX_FROZEN):                 # v8.13: المصدر السابق للمعجم وحده (لا يُعرض)
        fz, _e = build(LEX_FROZEN[slug])
        built += fz[:1]
    if only:                                   # بناء جزئي: نصوص المكتبة الحالية لمصادر المعجم التي لم تُبن (للمراجعة فقط، لا للكتابة)
        for slug in sorted(LEX_SOURCES - set(cands) - set(LEX_FROZEN)):
            f = OUT / f"{slug}.json"
            if f.exists():
                built.append({"articles": [{"text": it.get("text") or ""} for it in json.loads(f.read_text(encoding="utf-8"))["items"]]})
    lexicon_from(built)
    for k in [k for k, c in LEX.items() if "\ufffd" in k]:
        del LEX[k]
    # كم قانوناً ترد فيه الكلمة: مفردة قانون خاص تُعرف إن وردت في قانون آخر، والكلمة المشوهة لا ترد إلا في ملفها
    VOCAB.clear()
    for slug, (_, outs) in cands.items():
        RAW[slug] = {t for l in outs for a in l["articles"] for t in TOK.findall(a["text"])}
        VOCAB.update(RAW[slug])
    if only:
        for f in sorted(OUT.glob("*.json")):
            if f.stem != "index" and f.stem not in cands:
                VOCAB.update({t for it in json.loads(f.read_text(encoding="utf-8"))["items"] for t in TOK.findall(it.get("text") or "")})
    refs = bank_refs()
    laws, before = [], {}
    for slug, (s, outs) in cands.items():
        scored = []
        QUIRKS.clear()
        QUIRKS.update(s[6].get("quirks", ()))
        NOGLUE[0] = bool(s[6].get("noglue"))
        NOFIX[0] = bool(s[6].get("nofix"))
        if "sad_poppler" in QUIRKS:
            for l in outs:
                src_pdf = find(l["source"], l["sha"])
                if src_pdf and l["how"] == R:
                    print(f"   {slug}: حروف السين من pdftotext: {sad_align(l, pop_tokens(src_pdf))} كلمة")
        CUR.clear()
        CUR.update(t for l in outs[:1] for a in l["articles"] for t in TOK.findall(a["text"]))
        for l in outs:
            b = quality(l)
            for art in l["articles"]:
                if l["how"] == J:                       # نص مدقق يدوياً: لا يمسّه الإصلاح المعجمي
                    continue
                if s[6].get("join_siin"):                 # v8.14: مسافة زائدة قبل س/ش/ص/ض (ملفات «harvest»)
                    art["text"] = join_siin(art["text"])
                art["text"] = repair(art["text"])
                art["path"] = repair(art["path"])
                if art.get("notes"):
                    art["notes"] = [x for x in (repair(x).strip() for x in art["notes"]) if x and NOTE_KEEP.search(x)]
                    if not art["notes"]:
                        del art["notes"]
            if s[6].get("pop_align") and l["how"] == R:  # هوية الأحرف الملتبسة من pdftotext للصفحات نفسها
                first, last = l["opt"].get("pages", (0, None))
                print(f"   {slug}: {pop_align(l, find(l['source'], l['sha']), first, last)} كلمة صُححت حروفها الملتبسة من pdftotext")
            for art in l["articles"]:                   # تصحيحات ثابتة لهذا الملف، قوبلت بصور صفحاته
                for pat, rp in list(s[6].get("fixes", ())) + V813_SPLITS.get(slug, []):
                    art["text"] = re.sub(pat, rp, art["text"])
                if s[6].get("lead_notes"):              # «(عدلت أو تممت بمقتضى القانون رقم…)» في النص المحين: حاشية لا نص
                    found = []
                    while True:                         # الملاحظات المتتالية («(عدلت…) (عدلت…) يراد بما يلي»)
                        t2 = LEAD_NOTE.sub(lambda m: found.append(m.group(1)) or "", art["text"])
                        if t2 == art["text"]:
                            break
                        art["text"] = t2
                    if found:
                        art["text"] = re.sub(r"\n{2,}", "\n", art["text"]).strip()
                        art["notes"] = (art.get("notes") or []) + [re.sub(r"\s+", " ", x).strip() for x in found]
                if s[6].get("splits"):                  # لواحق و«ال» فصلها الاستخراج عن كلماتها (SPLIT_FIXES)
                    for pat, rp in SPLIT_FIXES:
                        art["text"] = re.sub(pat, rp, art["text"])
                        art["path"] = re.sub(pat, rp, art["path"])
                for pat, rp in s[6].get("note_fixes", ()):   # تذييل الناشر الذي التصق بحاشية
                    if art.get("notes"):
                        art["notes"] = [re.sub(pat, rp, x).strip() for x in art["notes"]]
                if s[6].get("nopath"):                  # عناوين أقسام لا يُوثق باستخراجها في هذا الملف: لا مسار خير من مسار خاطئ
                    art["path"] = ""
                for old, new in s[6].get("path_sub", ()):  # عنوان من القانون السابق في العدد نفسه دخل مسار المواد الأولى
                    art["path"] = re.sub(old, new, art["path"])
                if s[6].get("pending"):                 # قانون صدر ولم يدخل حيز التنفيذ بعد: تنبيه في أول حواشي كل مادة
                    art["notes"] = [s[6]["pending"]] + [x for x in (art.get("notes") or []) if x != s[6]["pending"]]
                if art["n"] in s[6].get("art_notes", {}):  # مادة بعينها نفاذها معلق على نص تنظيمي: تنبيه في أول حواشيها
                    an = s[6]["art_notes"][art["n"]]
                    art["notes"] = [an] + [x for x in (art.get("notes") or []) if x != an]
            # مواد نصها المتاح قديم (غيّرها أو عوّضها قانون لاحق ليس نصه بين يدينا): لا تدخل المكتبة
            if s[6].get("drop") and not __import__("os").environ.get("QT_CORPUS_NODROP"):   # QT_CORPUS_NODROP: للمراجعة وحدها
                l["articles"] = [x for x in l["articles"] if x["n"] not in set(s[6]["drop"])]
            # ومواد غيّرها قانون لاحق نصه الرسمي بين أيدينا: تحل صيغتها النافذة محل القديمة (بعد الإصلاح، فهي نظيفة)
            if s[6].get("patch"):
                print(f"   {slug}: {apply_patch(l, s[6]['patch'])} مادة بصيغتها النافذة من {s[6]['patch']}")
            q, chk = quality(l), check(l, refs)
            why = verdict(chk, q, s[6], l)
            score = (not why, chk["coverage"] if chk["coverage"] is not None else 1.0, -q["garbled"] / max(1, q["tokens"]),
                     -q["unknown"], -chk["gap_rate"], chk["articles"])
            scored.append((score, l, b))
        scored.sort(key=lambda x: x[0], reverse=True)
        if a.show and slug in a.show.split(","):
            for sc, l, _ in scored:
                print(f"      مرشح {l['how']}:{l['source'][:30]}{' (عمودان)' if l['opt'].get('cols') else ''}: {len(l['articles'])} مادة، "
                      f"سليم={sc[0]} تغطية={sc[1]} مجهول={-sc[3]:.3f} ثغرات={-sc[4]:.3f}")
        best = scored[0]
        laws.append(best[1])
        before[slug] = best[2]
        if len(scored) > 1:
            print(f"   {slug}: اختير {best[1]['how']}:{best[1]['source'][:40]}{' (عمودان)' if best[1]['opt'].get('cols') else ''} من {len(scored)} مرشحين")
    report = []
    for l in laws:
        s = cands[l["slug"]][0]
        q, chk = quality(l), check(l, refs)
        why = verdict(chk, q, s[6], l)
        report.append((l, q, chk, why))
        cov = f"{chk['coverage']:.1%}" if chk["coverage"] is not None else "—"
        print(f"{'✓' if not why else '✗'} {l['slug']:<18} {chk['articles']:>4} مادة · تغطية {cov:>6} ({chk['cited']}) · ثغرات {chk['gap_rate']:.1%} · "
              f"مجهول {before[l['slug']]['unknown']:.1%}→{q['unknown']:.1%} · مشوه {before[l['slug']]['garbled']}→{q['garbled']} · الأطول {chk['longest']}"
              + (f"  ← {'؛ '.join(why)}" if why else ""))
        if a.unk and l["slug"] in a.unk.split(","):
            mine = RAW.get(l["slug"], set())
            unk = collections.Counter(t for x in l["articles"] for t in TOK.findall(x["text"])
                                      if len(t) >= 3 and LEX[t] < 2 and VOCAB[t] - (t in mine) < 1)
            print("      المجهول:", "، ".join(f"{w}×{c}" if c > 1 else w for w, c in unk.most_common(400)))
        if a.show and l["slug"] in a.show.split(","):
            for art in l["articles"][:: max(1, len(l["articles"]) // 4)][:4]:
                print(f"      [{art['label']}] {art['text'][:300]}")
    for k, e in errs.items():
        print(f"✗ {k:<18} {e}")
    if a.dump:
        d = pathlib.Path(a.dump); d.mkdir(parents=True, exist_ok=True)
        for l, q, chk, why in report:
            (d / f"{l['slug']}.json").write_text(json.dumps({"slug": l["slug"], "title": l["title"], "why": why, "gaps": chk["gaps"],
                "items": [{k: x[k] for k in ("n", "label", "path", "text", "notes") if x.get(k)} for x in l["articles"]]},
                ensure_ascii=False, indent=0), encoding="utf-8")
    if a.write:
        write(report, errs, only)


def write(report, errs=None, only=()):
    OUT.mkdir(parents=True, exist_ok=True)
    reg = json.loads((ROOT / "data" / "laws.json").read_text(encoding="utf-8"))["laws"]
    prev = json.loads((OUT / "index.json").read_text(encoding="utf-8")) if (OUT / "index.json").exists() else {"laws": [], "excluded": []}
    # لا يُكتب بناء جزئي فوق المكتبة (الكتابة تمحو ما سبقها)، ولا يسقط منها قانون لأن ملف مصدره غاب عن بيئة البناء
    if only:
        sys.exit("✗ --write يبني المكتبة كاملة: احذف --only")
    lost = sorted(set(errs or {}) & {m["slug"] for m in prev["laws"]})
    if lost:
        sys.exit(f"✗ ملفات مصادر غائبة لقوانين في المكتبة ({'، '.join(lost)}): لم يُكتب شيء")
    index = {"note": "مكتبة النصوص التي يجيب منها «المساعد». يولّدها tools/build_corpus.py من ملفات القوانين التي رفعها المؤلف، "
                     "ولا يدخلها إلا نص اجتاز الفحوص (تغطية مراجع بنك الأسئلة، وتسلسل الأرقام، وسلامة الحروف).",
             "built": __import__("datetime").date.today().isoformat(), "laws": [], "excluded": []}
    # ما استُبعد من قبل وغاب ملف مصدره الآن يبقى في قائمة المستبعد بسببه القديم
    index["excluded"] += [e for e in prev.get("excluded", []) if e["slug"] in (errs or {})]
    for old in OUT.glob("*.json"):
        old.unlink()
    for l, q, chk, why in report:
        r = reg.get(l["key"]) or {}
        held = r.get("held") or {}
        # التعديل اللاحق الذي دُمج نصه في المكتبة («merged») لا ينبّه عليه: المواد التي مسّها بصيغتها النافذة
        stale = [am for am in (r.get("amendments") or [])
                 if held.get("consolidated") and am.get("date") and am["date"] > held["consolidated"] and not am.get("merged")]
        meta = {"slug": l["slug"], "key": l["key"], "title": l["title"], "branch": l["branch"], "word": l["word"],
                "match": USER_ALIAS.get(l["slug"], ""), "bank": BANK_ALIAS.get(l["slug"], ""),
                "source": l["source"], "sha": l["sha"], "consolidated": held.get("consolidated"),
                "stale": [{"law": am.get("law"), "date": am.get("date"), "scope": am.get("scope")} for am in stale],
                "articles": chk["articles"], "coverage": chk["coverage"], "cited": chk["cited"]}
        if why:
            index["excluded"].append({**meta, "why": why})
            continue
        arts = [{"n": x["n"], "label": x["label"], "path": x["path"], "text": x["text"], **({"notes": x["notes"]} if x.get("notes") else {})}
                for x in l["articles"]]
        (OUT / f"{l['slug']}.json").write_text(json.dumps({**meta, "items": arts}, ensure_ascii=False, indent=0), encoding="utf-8")
        index["laws"].append(meta)
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nكُتب {len(index['laws'])} قانوناً في data/corpus/ · استُبعد {len(index['excluded'])}")


if __name__ == "__main__":
    main()
