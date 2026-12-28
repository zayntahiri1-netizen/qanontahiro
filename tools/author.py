#!/usr/bin/env python3
"""
قانون تاهيرو — أداة تأليف البنود المؤسسة على النص (v8.26)

كل بند (سؤال، مسألة، نازلة، لغز) يُكتب في ملف مصدر نصي مختصر، والأداة تُخرجه دفعةً في data/
بعد أن تتحقق من أن تعليله مبني على المادة التي يحيل عليها حرفياً:

    python3 tools/author.py SRC.txt [SRC2.txt …]          تدقيق فقط (لا يُكتب شيء)
    python3 tools/author.py SRC.txt … --write              تدقيق ثم كتابة الدفعات
    python3 tools/author.py --audit data/batch-1286.json …  تدقيق دفعات قائمة بالقواعد نفسها

صيغة الملف المصدر (UTF-8):

    == <الفرع> | <القانون كما يظهر في المصدر> | <معرّف النص في المكتبة data/corpus>
    @<الصعوبة 1-5> <k|c|p|r> <المرجع، مثل: المادة 12 أو المادتان 3 و4>
    ? نص السؤال (ويمتد على الأسطر التالية حتى أول خيار)
    - خيار خاطئ
    + خيار صحيح
    - …                      (أربعة خيارات بالضبط؛ ولا «+» أصلاً حين تكون كلها خاطئة)
    ~ تلميح (اختياري، يظهر بزر «تلميح» — للألغاز خاصة)
    ! القاعدة: عنوان التعليل بخط عريض
    = جسم التعليل (ويمتد على الأسطر التالية)

    k سؤال معرفة · c نازلة · p مسألة · r لغز.

قواعد التدقيق (كلها أخطاء تمنع الكتابة):
  • النص المذكور في رأس القسم هو الذي يطابقه مصدر البند في المكتبة (بالقاعدة نفسها التي يفتح بها التطبيق «نص المادة»)،
    وليس نصاً فاته تعديل مسجَّل في data/laws.json؛
  • كل مادة في المرجع موجودة في ذلك النص؛
  • كل ما بين «» في التعليل مقتبس حرفياً (بعد تسوية الهمزات والحركات وعلامات الترقيم) من المواد المحال عليها،
    وفي البند اقتباس واحد على الأقل؛ والاقتباس الذي فيه «…» يُطابَق جزءاً جزءاً بالترتيب؛
  • التعليل يذكر الخيارات الأربعة بحروفها (أ ب ج د)، وعبارة «فالصحيح (…)» فيه تطابق الخيارات المعلَّمة «+»،
    و«فلا خيار صحيح» حين لا يصح شيء؛
  • أربعة خيارات متمايزة، وخيار خاطئ واحد على الأقل؛
  • لا بند يشبه بنداً آخر في فرعه فوق عتبة البناء (build.py) — ولا بين البنود الجديدة نفسها.

إعادة تشغيل الملف المصدر نفسه تكتب فوق دفعته وتحفظ معرّفاتها (الوسم في حقل «tag» من الدفعة).

موضع الجواب (v8.29): يكتب المؤلف الخيار الصحيح حيث شاء، والأداة توزّع موضع الصحيح في الدفعة على أ ب ج د
توزيعاً متقارباً وحتمياً، وتنقل حروف التعليل («فالصحيح (…)»، «(ب خطأ)» …) مع خياراتها، ثم تدقق البند بعد الترتيب
بالقواعد نفسها. والبند الذي يحيل أحد خياراته أو سؤاله على مواضع الخيارات («ما سبق»، «كلاهما»، «(ب)») يبقى كما كُتب.
"""
import collections
import datetime
import importlib.util
import json
import pathlib
import re
import sys
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CORPUS = DATA / "corpus"
LETTERS = "أبجد"
TYPES = {"k": "knowledge", "c": "case", "p": "problem", "r": "riddle"}
# رمز المعرّف لكل فرع: الفروع القائمة بما في البنك، والجديدة (v8.26) هنا
CODES = {"private_intl": "DIP", "professions": "PRF", "public_finance": "FIN",
         "insurance": "ASR", "intellectual_property": "IPR", "urbanism": "URB"}


def _build():
    spec = importlib.util.spec_from_file_location("qt_build", ROOT / "build.py")
    mod = importlib.util.module_from_spec(spec)
    argv, sys.argv = sys.argv, ["build.py"]
    try:
        spec.loader.exec_module(mod)
    finally:
        sys.argv = argv
    return mod


B = _build()
# إصدار التطبيق (major.minor) في ملاحظة الدفعة التي تكتبها الأداة
VER = ".".join(json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"].split(".")[:2])

_dia = re.compile(r"[\u064B-\u0652\u0670\u0640]")
_digits = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def nrm(s):
    """تسوية للمطابقة الحرفية: الهمزات والحركات والتاء المربوطة والألف المقصورة وعلامات الترقيم."""
    s = unicodedata.normalize("NFKC", s or "").translate(_digits)
    s = _dia.sub("", s)
    s = re.sub("[إأآٱ]", "ا", s).replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")
    s = re.sub(r"[^\w\s]", " ", s)
    return " " + re.sub(r"\s+", " ", s).strip() + " "


def arts_of(ref):
    """نسخة من artsOf في التطبيق: أرقام المواد في المرجع (أربعة على الأكثر)."""
    r = str(ref or "").replace("املادة", "المادة")
    m = re.search(r"(?:المادت|المادة|المواد|الفصل|الفصول)", r)
    if not m:
        return []
    r = re.sub(r"\d+\.\d+", " ", r[m.start():])
    r = r.replace("الأولى", "1").replace("الاولى", "1")
    cut = re.search(r"\s(?:بتاريخ|عدد|ظهير)\s|[—(«]", r)
    if cut and cut.start() > 0:
        r = r[:cut.start()]
    # v8.30: والمواد ذات الرقمين الفرعيين (82-3-1، 647-12 …) كما في قانون المسطرة الجنائية بعد 03.23
    nums = re.findall(r"\d+(?:-\d+){0,2}(?:\s*مكرر(?:\s*(?:مرتين|(?:ثلاث|أربع|خمس|ست) مرات))?)?", r)
    out = []
    for x in nums:
        x = re.sub(r"\s+", " ", x).strip()
        if int(re.match(r"\d+", x).group(0)) < 1500 and x not in out:
            out.append(x)
    return out[:4]


class Corpus:
    def __init__(self):
        self.ix = json.loads((CORPUS / "index.json").read_text(encoding="utf-8"))["laws"]
        self._laws = {}
        reg = json.loads((DATA / "laws.json").read_text(encoding="utf-8"))["laws"]
        # النصوص التي فاتها تعديل (المعيار نفسه في build.py: تعديل أحدث من نسختي ولم يُدمج)
        self.stale = {}
        for name, L in reg.items():
            held = L.get("held") or {}
            cons = held.get("consolidated")
            later = [a for a in L.get("amendments", []) if cons and a["date"] > cons and not a.get("merged")]
            if later:
                self.stale[name] = later

    def matches(self, law):
        """كل نصوص المكتبة التي يطابق نمطُها («bank») اسمَ القانون في المصدر، بترتيب الفهرس."""
        out = []
        for L in self.ix:
            try:
                if L.get("bank") and re.search(L["bank"], law or ""):
                    out.append(L["slug"])
            except re.error:
                continue
        return out

    def resolve(self, law):
        """أول نص يطابق — وهو الذي يفتحه التطبيق في «نص المادة» (txFor) والخادم في itemArts."""
        m = self.matches(law)
        return m[0] if m else None

    def law(self, slug):
        if slug not in self._laws:
            d = json.loads((CORPUS / f"{slug}.json").read_text(encoding="utf-8"))
            self._laws[slug] = {"meta": d, "items": {it["n"]: it for it in d["items"]}}
        return self._laws[slug]

    def article(self, slug, n):
        items = self.law(slug)["items"]
        if n in items:
            return items[n]
        m = re.fullmatch(r"(\d+)-(\d+)", n)
        if m and f"{m.group(2)}-{m.group(1)}" in items:       # «1-448» كما يُكتب في المصدر ⇐ «448-1» في المكتبة
            return items[f"{m.group(2)}-{m.group(1)}"]
        return None


def quotes(text):
    return re.findall(r"«([^«»]+)»", text or "")


def find_quote(q, hay):
    """الاقتباس (وأجزاؤه إن قُطع بـ«…») موجود بالترتيب في النص المسوّى، على حدود الكلمات."""
    parts = [p for p in re.split(r"…|\.\.\.", q) if nrm(p).strip()]
    if not parts:
        return False
    pos = 0
    for i, p in enumerate(parts):
        q = nrm(p)
        # يجوز أن يُسقط المقتبِس حرف العطف أو الجر الملتصق بأول كلمة («ويرصد» ← «يرصد»)
        cands = [q] + ([" " + c + q[1:] for c in "وفبل"] if i == 0 else [])
        ks = [k for k in (hay.find(c, pos) for c in cands) if k >= 0]
        if not ks:
            return False
        pos = min(ks) + 1
    return True


def letters_in(text):
    """الحروف أ ب ج د المذكورة داخل أقواس التعليل: (ج) (د خطأ) (أ ود)."""
    got = set()
    for grp in re.findall(r"\(([^()]{1,60})\)", text or ""):
        for tok in re.split(r"[\s،,]+", grp):
            tok = tok.strip()
            if tok.startswith("و") and len(tok) == 2:
                tok = tok[1:]
            if tok in LETTERS:
                got.add(tok)
    return got


def claimed(text):
    """الحروف التي تذكرها عبارة «فالصحيح (…)» — أو None إن لم ترد."""
    m = re.findall(r"فالصحيح(?:\s+كذلك)?\s*\(([^()]{1,40})\)", text or "")
    if not m:
        return None
    got = set()
    for grp in m:
        for tok in re.split(r"[\s،,]+", grp):
            tok = tok.strip()
            if tok.startswith("و") and len(tok) == 2:
                tok = tok[1:]
            if tok in LETTERS:
                got.add(tok)
    return got


def check_item(q, C, expect_slug=None):
    """أخطاء البند الواحد (قائمة فارغة = سليم)."""
    errs = []
    qid = q.get("id", "?")
    opts = q.get("options") or []
    cor = q.get("correct") or []
    if len(opts) != 4:
        errs.append(f"{qid}: {len(opts)} خيارات بدل أربعة")
    if len({nrm(o) for o in opts}) != len(opts):
        errs.append(f"{qid}: خياران متطابقان")
    if len(cor) >= len(opts):
        errs.append(f"{qid}: لا خيار خاطئ — كل الخيارات صحيحة")
    if any("جميع الأجوبة خاطئة" in o for o in opts):
        errs.append(f"{qid}: خيار «جميع الأجوبة خاطئة» — مسار «لا شيء صحيح» يُكتب بلا «+» لا بخيار")
    # قاعدة البناء نفسها (build.py: SPLIT): خياران صحيحان متتاليان والثاني يبدأ كتتمة للأول
    # = جواب واحد مُقسَّم على خيارين؛ البناء ينبّه، والأداة ترفض كي لا يدخل البنك بند جديد بهذا العيب
    for i in cor:
        if 0 < i < len(opts) and (i - 1) in cor and B.SPLIT.match(opts[i].strip()):
            errs.append(f"{qid}: الخيار {LETTERS[i]} يبدأ كتتمة لسابقه — صُغه جواباً مستقلاً")
            break
    if q.get("type") not in TYPES.values():
        errs.append(f"{qid}: نوع غير معروف «{q.get('type')}»")
    if not 1 <= int(q.get("difficulty") or 0) <= 5:
        errs.append(f"{qid}: صعوبة خارج 1-5")
    law = (q.get("source") or {}).get("law", "")
    ref = (q.get("source") or {}).get("ref", "")
    slug = C.resolve(law)
    if not slug:
        errs.append(f"{qid}: «{law}» لا يقابله نص في المكتبة")
        return errs
    if expect_slug and slug != expect_slug:
        errs.append(f"{qid}: «{law}» يفتح في التطبيق «{slug}» لا «{expect_slug}» — غيّر اسم القانون في رأس القسم")
        return errs
    many = C.matches(law)
    if len(many) > 1:
        # اختبار تغطية المراجع (tests/test_corpus.py) يحسب البند لكل نص يطابقه: اسمٌ ملتبس يُفسد الحساب
        errs.append(f"{qid}: «{law}» يطابق أكثر من نص في المكتبة ({', '.join(many)}) — اختر اسماً لا يلتبس")
    for name, later in C.stale.items():
        key = re.search(r"\d+(?:\.\d+)+", name)
        if (key and re.search(r"(?<![\d.])" + re.escape(key.group(0)) + r"(?![\d.])", law)) or (not key and name in law):
            scopes = "؛ ".join(f"{a['law']}: {a['scope']}" for a in later)
            errs.append(f"{qid}: «{law}» نصٌّ فاته تعديل ({scopes}) — لا يُبنى عليه بند جديد")
    nums = arts_of(ref)
    if not nums:
        errs.append(f"{qid}: لا رقم مادة في المرجع «{ref}»")
        return errs
    arts = []
    for n in nums:
        a = C.article(slug, n)
        if not a:
            errs.append(f"{qid}: «{ref}» — المادة {n} غير موجودة في {slug}")
        elif not (a.get("text") or "").strip():
            errs.append(f"{qid}: المادة {n} من {slug} منسوخة (بلا نص)")
        else:
            arts.append(a)
    if not arts:
        return errs
    hay = nrm(" ".join(a["text"] for a in arts))
    ex = q.get("explain") or ""
    qs_ = quotes(ex)
    if not qs_:
        errs.append(f"{qid}: التعليل بلا اقتباس «…» من المادة")
    whole = None
    for s in qs_:
        if not find_quote(s, hay):
            if whole is None:
                whole = {n: nrm(it.get("text") or "") for n, it in C.law(slug)["items"].items()}
            where = [n for n, h in whole.items() if find_quote(s, h)]
            hint = f" — موجود في المادة {', '.join(where[:3])}" if where else " — غير موجود في النص كله"
            errs.append(f"{qid}: اقتباس ليس في {ref}: «{s[:70]}»{hint}")
    got = letters_in(ex)
    miss = [L for L in LETTERS if L not in got]
    if miss:
        errs.append(f"{qid}: التعليل لا يذكر الخيار(ات) {' '.join(miss)}")
    want = {LETTERS[i] for i in cor}
    cl = claimed(ex)
    if cor:
        if cl is None:
            errs.append(f"{qid}: التعليل بلا «فالصحيح (…)»")
        elif cl != want:
            errs.append(f"{qid}: «فالصحيح ({' و'.join(sorted(cl))})» يخالف الخيارات المعلَّمة ({' و'.join(sorted(want))})")
    else:
        if "فلا خيار صحيح" not in ex:
            errs.append(f"{qid}: لا خيار صحيح، والتعليل لا يقول «فلا خيار صحيح»")
        if cl:
            errs.append(f"{qid}: لا خيار صحيح، والتعليل يقول «فالصحيح (…)»")
    if len(ex) < 160:
        errs.append(f"{qid}: تعليل قصير ({len(ex)} حرفاً)")
    return errs


def parse(path):
    """الملف المصدر ← قائمة بنود (بلا معرّفات) مع رقم سطر كل بند."""
    items, cur, head, field = [], None, None, None
    lines = pathlib.Path(path).read_text(encoding="utf-8").splitlines()

    def close():
        nonlocal cur
        if cur:
            items.append(cur)
        cur = None

    for ln, raw in enumerate(lines, 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        tag, rest = line[:1], line[1:].strip()
        if line.startswith("=="):
            close()
            parts = [p.strip() for p in line[2:].split("|")]
            if len(parts) != 3:
                sys.exit(f"✗ {path}:{ln}: رأس القسم «== الفرع | القانون | معرّف النص»")
            head = {"branch": parts[0], "law": parts[1], "slug": parts[2]}
            continue
        if tag == "@":
            close()
            if not head:
                sys.exit(f"✗ {path}:{ln}: بند قبل رأس القسم")
            m = re.match(r"([1-5])\s+([kcpr])\s+(.+)$", rest)
            if not m:
                sys.exit(f"✗ {path}:{ln}: «@الصعوبة النوع المرجع»")
            cur = {"line": ln, "head": head, "difficulty": int(m.group(1)), "type": TYPES[m.group(2)],
                   "ref": m.group(3).strip(), "stem": "", "options": [], "correct": [], "rule": "", "body": "", "hint": ""}
            field = None
            continue
        if cur is None:
            sys.exit(f"✗ {path}:{ln}: سطر خارج أي بند: {line[:40]}")
        if tag == "?":
            cur["stem"], field = rest, "stem"
        elif tag in "+-" and (field in ("stem", "opt") or not cur["options"]):
            if tag == "+":
                cur["correct"].append(len(cur["options"]))
            cur["options"].append(rest)
            field = "opt"
        elif tag == "~":
            cur["hint"], field = rest, "hint"
        elif tag == "!":
            cur["rule"], field = rest, "rule"
        elif tag == "=":
            cur["body"], field = rest, "body"
        elif field in ("stem", "body", "hint", "rule"):
            cur[field] += " " + line
        elif field == "opt":
            cur["options"][-1] += " " + line
        else:
            sys.exit(f"✗ {path}:{ln}: لا أعرف موضع هذا السطر: {line[:40]}")
    close()
    return items


def tok(q):
    t = B.norm(q.get("stem", ""))
    if len(t) < 8:
        t += [w for o in q.get("options", []) for w in B.norm(o)]
    return set(t)


def load_bank():
    bank, _ = B.load()
    return bank


def next_ids(bank):
    mx = collections.defaultdict(int)
    for q in bank["questions"]:
        m = re.match(r"([A-Z]+)-(\d+)$", q["id"])
        if m:
            mx[m.group(1)] = max(mx[m.group(1)], int(m.group(2)))
    return mx


def code_of(branch, bank):
    if branch in CODES:
        return CODES[branch]
    for q in bank["questions"]:
        if q["branch"] == branch:
            return q["id"].split("-")[0]
    sys.exit(f"✗ فرع بلا رمز معرّف: {branch}")


# ── v8.29: موضع الجواب الصحيح ───────────────────────────────────────────────────
# المؤلف يكتب الخيار الصحيح حيث شاء (وأكثر ما يكتبه أولاً)، والتطبيق يعرض الخيارات بترتيبها المحفوظ وحروفها؛
# فإن بقي الصحيح «أ» في أغلب البنود صار الموضع نفسه دليلاً على الجواب. الأداة توزّع الموضع في كل دفعة توزيعاً
# متقارباً على أ ب ج د، حتمياً (البذرة من وسم الدفعة ومعرّف البند: إعادة الكتابة تعطي الترتيب نفسه)، وتبدّل حروف
# التعليل تبعاً له خارج الاقتباسات «…»، وترتّب جمل «ويكون (…)» بحروفها. ويبقى كما كُتب كلُّ بند يحيل سؤاله أو
# تلميحه أو أحد خياراته على مواضع الخيارات («ما سبق»، «كلاهما»، «(ب)» …).
import hashlib
import random

_LGRP = re.compile(r"\(([^()]{1,60})\)")
_LETS = re.compile(r"و?[أبجد](?:\s+و?[أبجد])*(?:\s+خطأ)?")
_LREF = (r"\(\s*و?[أبجد](?:\s+و?[أبجد])*(?:\s+خطأ)?\s*\)|(?<!\S)[أبجد]\s+و\s*[أبجد](?!\S)"
         r"|الخيارات|الأجوبة|الإجابات|الخياران|الخيارين|الجوابان|الجوابين|الخيار (?:الأول|الثاني|الثالث|الرابع|الأخير|السابق)")
_POSDEP = re.compile(r"ما سبق|ما تقدم|ما ذكر|كلاهما|كلتاهما|أعلاه|أدناه|" + _LREF)   # في الخيارات
_STEMREF = re.compile(_LREF)                                                               # في السؤال والتلميح


def _seed(s):
    return int(hashlib.sha256(s.encode("utf-8")).hexdigest()[:12], 16)


def _regroup(grp, mp):
    """«ب وج خطأ» مع mp ← حروف الموضع الجديد مرتبة: «أ ود خطأ»."""
    toks = grp.split()
    wrong = toks[-1] == "خطأ"
    lets = sorted({mp[t[-1]] for t in (toks[:-1] if wrong else toks)}, key=LETTERS.index)
    return lets[0] + "".join(" و" + x for x in lets[1:]) + (" خطأ" if wrong else "")


def relabel(text, mp):
    """حروف الخيارات في أقواس التعليل خارج «…» تتبع الخيارات إلى مواضعها الجديدة (mp: الحرف القديم ← الجديد)،
    وتُرتَّب السلاسل «(ب خطأ) و(ج خطأ)» وجمل «ويكون (…)» التالية لـ«فالصحيح (…)» أو «فلا خيار صحيح» بحروفها."""
    parts = re.split(r"(«[^«»]*»)", text)
    for i in range(0, len(parts), 2):
        seg = _LGRP.sub(lambda m: "(" + _regroup(m.group(1).strip(), mp) + ")"
                        if _LETS.fullmatch(m.group(1).strip()) else m.group(0), parts[i])
        parts[i] = re.sub(r"\(([أبجد]) خطأ\)((?:\s*و\([أبجد] خطأ\))+)",
                          lambda m: " و".join(f"({x} خطأ)" for x in sorted(re.findall(r"([أبجد]) خطأ", m.group(0)),
                                                                             key=LETTERS.index)), seg)
    t = "".join(parts)
    spans = [m.span() for m in re.finditer(r"«[^«»]*»", t)]
    inq = lambda k: any(a <= k < b for a, b in spans)
    marks = [m.end() for m in re.finditer(r"فالصحيح(?:\s+كذلك)?\s*\([^()]{1,40}\)|فلا خيار صحيح", t) if not inq(m.start())]
    starts = [m.start() for m in re.finditer(r"ويكون \(", t) if not inq(m.start())]
    if not marks or not starts or starts[0] < marks[-1]:
        return t
    head, tail = t[:starts[0]], t[starts[0]:]
    cuts = [k - starts[0] for k in starts]
    segs = [tail[a:b].strip() for a, b in zip(cuts, cuts[1:] + [len(tail)])]
    key = lambda s: LETTERS.index(re.match(r"ويكون \(([أبجد])", s).group(1))
    return head + " ".join(sorted(segs, key=key))


def place(items, tag):
    """يرتّب خيارات بنود الدفعة (في مكانها) فيتوزع موضع الصحيح على أ ب ج د؛ ويعيد عدد البنود التي بقيت كما كُتبت."""
    bag, rng, kept = [], random.Random(_seed("pos:" + tag)), 0
    for q in items:
        opts, cor = q["options"], q["correct"]
        if (len(opts) != 4 or any(_POSDEP.search(o) for o in opts)
                or _STEMREF.search(q["stem"]) or _STEMREF.search(q.get("hint", ""))):
            kept += 1
            continue
        r = random.Random(_seed("opt:" + q["id"]))
        if len(cor) == 1:
            if not bag:
                bag = [0, 1, 2, 3]
                rng.shuffle(bag)
            rest = [i for i in range(4) if i != cor[0]]
            r.shuffle(rest)
            order = rest[:]
            order.insert(bag.pop(), cor[0])
        else:
            for _ in range(60):
                order = r.sample(range(4), 4)
                new = sorted(order.index(i) for i in cor)
                if not any(0 < j and (j - 1) in new and B.SPLIT.match(opts[order[j]].strip()) for j in new):
                    break
        inv = {old: new for new, old in enumerate(order)}
        q["options"] = [opts[i] for i in order]
        q["correct"] = sorted(inv[i] for i in cor)
        q["explain"] = relabel(q["explain"], {LETTERS[i]: LETTERS[inv[i]] for i in range(4)})
    return kept


def build_items(src, bank, C, reuse, mx):
    raw = parse(src)
    ids = list(reuse)
    out, errs = [], []
    known = {b["id"] for b in bank["branches"]}
    for k, it in enumerate(raw):
        br = it["head"]["branch"]
        if br not in known:
            errs.append(f"{src}:{it['line']}: فرع غير معروف «{br}» (أضفه إلى data/questions.json)")
            continue
        code = code_of(br, bank)
        if k < len(ids) and ids[k].startswith(code + "-"):
            qid = ids[k]
        else:
            mx[code] += 1
            qid = f"{code}-{mx[code]:03d}"
        rule = it["rule"].strip().rstrip(":：").strip()
        body = it["body"].strip()
        q = {"id": qid, "branch": br, "difficulty": it["difficulty"], "type": it["type"], "conf": "v", "src": "text",
             "stem": re.sub(r"\s+", " ", it["stem"]).strip(), "options": [re.sub(r"\s+", " ", o).strip() for o in it["options"]],
             "correct": it["correct"], "source": {"law": it["head"]["law"], "ref": it["ref"]},
             "explain": (f"**{rule}**: " if rule else "") + body}
        if it["hint"].strip():
            q["hint"] = it["hint"].strip()
        bad = check_item(q, C, it["head"]["slug"])            # بحروف الملف المصدر كما كتبها المؤلف
        for e in bad:
            errs.append(f"{src}:{it['line']}: {e}")
        if not rule:
            errs.append(f"{src}:{it['line']}: {qid}: بلا قاعدة «!»")
        out.append(q)
        q["_line"], q["_ok"] = it["line"], not bad
    place(out, pathlib.Path(src).stem)
    for q in out:                                              # والبند بعد توزيع المواضع يجتاز القواعد نفسها
        line, good = q.pop("_line"), q.pop("_ok")
        if good:
            for e in check_item(q, C, None):
                errs.append(f"{src}:{line}: بعد ترتيب الخيارات: {e}")
    return out, errs


def dup_check(new, bank, tagset, C=None):
    """تشابه البنود الجديدة بما في البنك (بلا دفعاتها السابقة) وببعضها، بعتبة البناء نفسها:
    داخل الفرع (كما في build.py)، وعبر الفروع لبنود النص الواحد — فالفرع الجديد يأخذ من نص سبقت فيه أسئلة في فرع آخر."""
    newids = {q["id"] for q in new}
    groups = collections.defaultdict(list)
    old = [q for q in bank["questions"] if q.get("_tag") not in tagset and q["id"] not in newids]
    for q in old:
        groups[q["branch"]].append((q["id"], tok(q)))
    for q in new:
        groups[q["branch"]].append((q["id"], tok(q)))
    out = {(a, b): j for a, b, j in B.similar_pairs(groups, B.SIM) if a in newids or b in newids}
    if C is not None:
        slugs = {C.resolve(q["source"]["law"]) for q in new}
        by_law = collections.defaultdict(list)
        for q in old:
            s = C.resolve((q.get("source") or {}).get("law", ""))
            if s in slugs:
                by_law[s].append((q["id"], tok(q)))
        for q in new:
            by_law[C.resolve(q["source"]["law"])].append((q["id"], tok(q)))
        for a, b, j in B.similar_pairs(by_law, B.SIM):
            if (a in newids or b in newids) and (a, b) not in out:
                out[(a, b)] = j
    return [f"{a} ≈ {b}: تشابه {j:.0%}" for (a, b), j in out.items()]


def existing_batches():
    """الوسم ← (رقم الدفعة، معرّفات بنودها بالترتيب)."""
    out = {}
    for f in DATA.glob("batch-*.json"):
        b = json.loads(f.read_text(encoding="utf-8"))
        if b.get("tag"):
            out[b["tag"]] = (b["batch"], [q["id"] for q in b["questions"]], f)
    return out


def stats(items):
    n = len(items) or 1
    ty = collections.Counter(q["type"] for q in items)
    d = collections.Counter("سهل" if q["difficulty"] <= 2 else ("متوسط" if q["difficulty"] == 3 else "صعب") for q in items)
    one = sum(1 for q in items if len(q["correct"]) == 1)
    none_ = sum(1 for q in items if not q["correct"])
    pos = collections.Counter(LETTERS[q["correct"][0]] for q in items if len(q["correct"]) == 1)
    return (f"{len(items)} بنداً — سؤال {ty['knowledge']} · مسألة {ty['problem']} · نازلة {ty['case']} · لغز {ty['riddle']}"
            f" | سهل {d['سهل']/n:.0%} · متوسط {d['متوسط']/n:.0%} · صعب {d['صعب']/n:.0%}"
            f" | واحد {one/n:.0%} · متعدد {(len(items)-one-none_)/n:.0%} · لا شيء {none_/n:.0%}"
            f" | موضع الصحيح: " + " · ".join(f"{L} {pos[L]}" for L in LETTERS))


def audit(files, C):
    errs, n = [], 0
    for f in files:
        b = json.loads(pathlib.Path(f).read_text(encoding="utf-8"))
        for q in b["questions"]:
            n += 1
            errs += [f"{pathlib.Path(f).name}: {e}" for e in check_item(q, C)]
    return n, errs


# كلمات لا تدل على مضمون الخيار (تُستبعد من قياس سند الخيار في نص المادة)
_STOP = set("""في من على إلى عن مع أو أم ثم أن إن لا لم لن ما هو هي هم كل بعد قبل عند حتى إلا غير دون بين التي الذي الذين اللتان
وفي ومن وعلى وإلى أي كان كانت يكون تكون له لها لهم به بها فيه فيها منه منها عليه عليها ذلك تلك هذا هذه فقط وحده وحدها كلها كله""".split())


def _words(s):
    return [w for w in nrm(s).split() if len(w) > 2 and w not in _STOP]


def support(opt, hay_words):
    """نسبة كلمات الخيار ذات المعنى الموجودة في نص المادة (مع إسقاط «و» و«ال» الملتصقتين)."""
    ws = _words(opt)
    if not ws:
        return 0.0
    def has(w):
        if w in hay_words:
            return True
        for pre in ("و", "ف", "ب", "ل", "ال", "وال", "بال", "لل", "فال"):
            if w.startswith(pre) and len(w) - len(pre) > 2 and w[len(pre):] in hay_words:
                return True
        return ("ال" + w) in hay_words or ("و" + w) in hay_words
    return sum(1 for w in ws if has(w)) / len(ws)


def review(files, C):
    """مراجعة بشرية موجّهة (v8.27): لا تمنع الكتابة، بل تدل على البنود التي يحسن أن تُقرأ مرة ثانية:
    خيار خاطئ أقرب إلى لفظ المادة من الخيار الصحيح، أو بند «لا خيار صحيح» فيه خيار منقول من المادة تقريباً بلفظه."""
    out = []
    for f in files:
        b = json.loads(pathlib.Path(f).read_text(encoding="utf-8"))
        for q in b["questions"]:
            slug = C.resolve(q["source"]["law"])
            arts = [C.article(slug, n) for n in arts_of(q["source"]["ref"])] if slug else []
            hw = set(nrm(" ".join((a or {}).get("text") or "" for a in arts)).split())
            if not hw:
                continue
            sc = [support(o, hw) for o in q["options"]]
            cor = set(q["correct"])
            wrong = [sc[i] for i in range(4) if i not in cor]
            why = None
            if cor and q.get("type") == "knowledge":
                lo = min(sc[i] for i in cor)
                if max(wrong) >= 0.85 and max(wrong) >= lo + 0.15:
                    why = "خيار خاطئ أقرب إلى لفظ المادة من الصحيح"
            elif not cor and max(sc) >= 0.9:
                why = "«لا خيار صحيح» وفيه خيار منقول من المادة تقريباً بلفظه"
            if why:
                out.append((pathlib.Path(f).name, q["id"], why, [round(x, 2) for x in sc], q))
    return out


def main(argv):
    C = Corpus()
    if "--review" in argv:
        files = [a for a in argv if not a.startswith("--")]
        rows = review(files, C)
        for f, qid, why, sc, q in rows:
            print(f"  ? {f}: {qid}: {why} {sc} (الصحيح {[LETTERS[i] for i in q['correct']] or '—'})")
        print(f"{len(rows)} بنداً للمراجعة البشرية من {len(files)} دفعة")
        return 0
    if "--audit" in argv:
        files = [a for a in argv if not a.startswith("--")]
        n, errs = audit(files, C)
        for e in errs:
            print("  ✗", e)
        print(("✗" if errs else "✓") + f" تدقيق {n} بنداً في {len(files)} دفعة: {len(errs)} خطأ")
        return 1 if errs else 0
    write = "--write" in argv
    srcs = [a for a in argv if not a.startswith("--")]
    if not srcs:
        print(__doc__)
        return 2
    bank = load_bank()
    prev = existing_batches()
    # بنود الدفعات التي سيُكتب فوقها لا تُحسب في البنك (ولا في التشابه)
    by_file = {}
    for f in DATA.glob("batch-*.json"):
        b = json.loads(f.read_text(encoding="utf-8"))
        if b.get("tag"):
            for q in b["questions"]:
                by_file[q["id"]] = b["tag"]
    for q in bank["questions"]:
        q["_tag"] = by_file.get(q["id"])
    tags = {pathlib.Path(s).stem for s in srcs}
    keep = [q for q in bank["questions"] if q.get("_tag") not in tags]
    work = dict(bank, questions=keep)
    all_new, all_err, plan = [], [], []
    mx = next_ids(bank)          # من البنك كله (ومنه الدفعات التي يُكتب فوقها): المعرّف الجديد لا يصادم معرّفاً محفوظاً
    for s in srcs:
        tag = pathlib.Path(s).stem
        reuse = prev.get(tag, (None, [], None))[1]
        items, errs = build_items(s, work, C, reuse, mx)
        work["questions"] = work["questions"] + items        # المعرّفات التالية تبدأ بعد هذه
        all_new += items
        all_err += errs
        plan.append((tag, s, items))
    all_err += dup_check(all_new, dict(bank, questions=keep), tags, C)
    print(stats(all_new))
    if all_err:
        for e in all_err:
            print("  ✗", e)
        print(f"✗ {len(all_err)} خطأ — لم يُكتب شيء")
        return 1
    if not write:
        print("✓ سليم (تدقيق فقط؛ أضف --write للكتابة)")
        return 0
    nums = [int(re.sub(r"\D", "", f.name)) for f in DATA.glob("batch-*.json")]
    nxt = max(nums) + 1
    today = datetime.date.today().isoformat()
    for tag, s, items in plan:
        old = prev.get(tag)
        if old:
            num, f = old[0], old[2]
        else:
            num, nxt = nxt, nxt + 1
            f = DATA / f"batch-{num}.json"
        laws = list(dict.fromkeys(q["source"]["law"] for q in items))
        body = {"batch": num, "date": today, "tag": tag,
                "note": f"v{VER} — {len(items)} بنداً من نصوص سارية، كل اقتباس فيها مطابق لمادته: " + "، ".join(laws),
                "questions": items}
        f.write_text(json.dumps(body, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"→ {f.relative_to(ROOT)}  ({tag}: {len(items)} بنداً، {items[0]['id']} … {items[-1]['id']})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
