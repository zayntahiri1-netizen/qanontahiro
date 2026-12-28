"""v8.31 — مدرّب الآجال: يستخرج من نصوص المكتبة الجمل التي فيها أجل (عدد ووحدة زمن) في سياق أجل أو مدة أو تقادم، حرفياً.
يُستورد في build.py (dl_payload)، ويُختبر وحده: python3 tools/deadlines.py [slug…]"""
import json
import pathlib
import re

AR = "\u0621-\u064A"
UNIT_H = {"ساعة": 1, "ساعات": 1, "يوم": 24, "يوما": 24, "يوماً": 24, "يومًا": 24, "أيام": 24, "اسبوع": 168, "أسبوع": 168,
          "أسبوعا": 168, "أسبوعاً": 168, "أسابيع": 168, "شهر": 720, "شهرا": 720, "شهراً": 720, "أشهر": 720, "شهور": 720,
          "سنة": 8760, "سنوات": 8760, "سنين": 8760, "عام": 8760, "عاما": 8760, "عاماً": 8760, "أعوام": 8760}
# صنف الوحدة: h ساعة، d يوم، w أسبوع، m شهر، y سنة
UCLS = {1: "h", 24: "d", 168: "w", 720: "m", 8760: "y"}
# المثنى دون «عامين» («الوكلاء العامين» صفة لا مدة)، ودون أداة التعريف
DUAL_H = {"ساعتين": 2, "ساعتان": 2, "يومين": 48, "يومان": 48, "أسبوعين": 336, "أسبوعان": 336, "شهرين": 1440, "شهران": 1440,
          "سنتين": 17520, "سنتان": 17520}
ONES = {1: ["واحد", "واحدة"], 2: ["اثنين", "اثنتين", "اثنان", "اثنتان"], 3: ["ثلاث", "ثلاثة"], 4: ["أربع", "أربعة"], 5: ["خمس", "خمسة"],
        6: ["ست", "ستة"], 7: ["سبع", "سبعة"], 8: ["ثمان", "ثماني", "ثمانية"], 9: ["تسع", "تسعة"], 10: ["عشر", "عشرة"]}
TENS = {20: ["عشرين", "عشرون"], 30: ["ثلاثين", "ثلاثون"], 40: ["أربعين", "أربعون"], 50: ["خمسين", "خمسون"], 60: ["ستين", "ستون"],
        70: ["سبعين", "سبعون"], 80: ["ثمانين", "ثمانون"], 90: ["تسعين", "تسعون"], 100: ["مائة", "مئة"], 200: ["مائتي", "مائتين", "مئتي"]}


def _words():
    w = {}
    for v, fs in ONES.items():
        for f in fs:
            w[f] = v
    for f in ["أحد عشر", "إحدى عشرة", "احدى عشرة"]:
        w[f] = 11
    for f in ["اثني عشر", "اثنا عشر", "اثنتي عشرة", "اثنتا عشرة", "إثني عشر", "إثنا عشر"]:
        w[f] = 12
    for v in range(3, 10):
        for f in ONES[v]:
            w[f + " عشر"] = 10 + v
            w[f + " عشرة"] = 10 + v
    for v, fs in TENS.items():
        for f in fs:
            w[f] = v
            if v < 100:
                for o in range(1, 10):
                    for g in ONES[o]:
                        w[g + " و" + f] = v + o
                        w[g + " وال" + f] = v + o     # «الأربع والعشرين ساعة»
    return w


WORDS = _words()
_alts = sorted(WORDS, key=len, reverse=True)
NUM = "(?:ال)?(?:" + "|".join(re.escape(x) for x in _alts) + ")"
UNIT = "(?:" + "|".join(re.escape(x) for x in sorted(UNIT_H, key=len, reverse=True)) + ")"
DUAL = "(?:" + "|".join(sorted(DUAL_H, key=len, reverse=True)) + ")"
SING = "(?:سنة|شهر|يوم|أسبوع|ساعة)"
# الأجل: عدد بالأرقام أو بالحروف (وقد تسبقه «ب/ل/و/ف/ك» أو «ال»، ويليه رقمه بين قوسين كما في المسطرة المدنية 58.25:
# «ثمانية (8) أيام») ووحدة زمن، أو مثنى، أو مفرد بعد «أجل/مدة/ظرف» نكرةً
# («الأجل يوم عطلة» ليس مدة). والجزء المخفي في السؤال من أول العدد إلى آخر الوحدة (group "x")
DUR = re.compile(
    rf"(?<![{AR}0-9])(?:[بلوفك])?(?P<x>(?P<d>\d{{1,3}})\s*(?P<du>{UNIT})|(?P<w>{NUM})(?:\s*\(\d{{1,3}}\))?\s+(?P<wu>{UNIT})|(?P<dual>{DUAL}))(?![{AR}0-9])"
    rf"|(?<![{AR}0-9])(?:أجل|مدة|ظرف) (?P<x2>(?P<s>{SING})(?: واحدة?)?)(?![{AR}0-9])")
CTX = re.compile(r"أجل|آجال|الأجل|خلال|داخل|في ظرف|مدة|بمرور|بعد مرور|تتقادم|يتقادم|التقادم|ابتداء|من تاريخ|انصرام|انقضاء")
PEN = re.compile(r"يعاقب|بالحبس|بالسجن|بغرامة|السجن المؤبد|الإعدام|عقوبة")
SPLIT = re.compile(r"(?<=[.؛])\s+|\n+")
# قوانين لم يُتحقق من أن نصها في المكتبة آخر صيغة (كما في تأليف الأسئلة): لا تدخل المدرّب
SKIP = {"insurance", "road_code", "industrial_property", "financial_courts", "family", "sa", "credit", "debt_recovery", "communes"}
# ومواد موقوفة النفاذ أو تحيل إلى نصوص نُسخت أو تتداخل مع المسطرة المدنية الجديدة (كما تتجنبها الأسئلة)
AVOID = {"lawyers": {"12", "39", "121"}, "prisons": {"177"}, "notaries": {"84"},
         "consumer": {"95", "111", "130", "149", "158", "162", "163", "202"},
         "work_accidents": {str(n) for n in range(132, 180)}}
NORM = str.maketrans("أإآٱىة", "اااايه")


def amount(m):
    """(العدد، صنف الوحدة) للأجل، أو (0، "") إن تعذّر."""
    if m.group("d"):
        return int(m.group("d")), UCLS[UNIT_H[m.group("du")]]
    if m.group("w"):
        w = re.sub(r"^ال", "", m.group("w")).replace(" وال", " و")
        n = WORDS.get(w) or WORDS.get(re.sub(r"^ا", "إ", w)) or WORDS.get(re.sub(r"^إ", "ا", w)) or 0
        return n, UCLS[UNIT_H[m.group("wu")]]
    if m.group("dual"):
        h = DUAL_H[m.group("dual")]
        return 2, UCLS[h // 2]
    return 1, UCLS[UNIT_H[m.group("s")]]


def hours(m):
    n, u = amount(m)
    return n * {"h": 1, "d": 24, "w": 168, "m": 720, "y": 8760}.get(u, 0)


def span(m):
    """ما يُخفى: من أول العدد إلى آخر الوحدة؛ وأداة التعريف قبل العدد تبقى ظاهرة («الخمسة عشر يوما» ← «ال……»)."""
    if m.group("x"):
        a, b = m.span("x")
        if m.group("w") and m.group("w").startswith("ال"):
            a += 2
        return a, b
    return m.span("x2")


def items(text, stale=False):
    """[(الجملة، بداية الأجل، نهايته، العدد، صنف الوحدة)] من نص مادة."""
    out = []
    if stale:
        return out
    for sent in SPLIT.split(text or ""):
        s = sent.strip()
        if not (40 <= len(s) <= 420) or PEN.search(s) or not CTX.search(s):
            continue
        # «ثلاثمائة وخمسة وستين يوما»: جزء من عدد أكبر، فلا يُخفى وحده
        ds = [m for m in DUR.finditer(s) if hours(m) > 0 and not re.search(r"(?:مائة|مئة|ألف|ألفا)\s*و?\s*$", s[max(0, span(m)[0] - 12):span(m)[0]])]
        if not ds or len(ds) > 2:
            continue
        m = ds[0]
        a, b = span(m)
        n, u = amount(m)
        out.append((s, a, b, n, u))
    return out


def payload(corpus):
    """{"v": 1, "laws": {slug: [[رقم المادة، الجملة، البداية، النهاية، العدد، الوحدة]…]}} للقوانين التي فيها ستة آجال فأكثر
    بقيمتين مختلفتين على الأقل (فيجد المدرّب بدائل من القانون نفسه)."""
    ix = json.loads((corpus / "index.json").read_text(encoding="utf-8"))
    laws = {}
    for L in ix["laws"]:
        if L["slug"] in SKIP:
            continue
        stale = {str(x) for x in (L.get("stale") or [])} | AVOID.get(L["slug"], set())
        d = json.loads((corpus / f"{L['slug']}.json").read_text(encoding="utf-8"))
        rows = []
        for it in d["items"]:
            for s, a, b, n, u in items(it.get("text") or "", str(it["n"]) in stale):
                rows.append([str(it["n"]), s, a, b, n, u])
        if len(rows) >= 6 and len({(r[4], r[5]) for r in rows}) >= 2:
            laws[L["slug"]] = rows
    return {"v": 1, "laws": laws}


if __name__ == "__main__":
    import sys
    import random
    root = pathlib.Path(__file__).resolve().parent.parent
    p = payload(root / "data" / "corpus")
    n = sum(len(v) for v in p["laws"].values())
    print(n, "أجلاً في", len(p["laws"]), "قانوناً؛", len(json.dumps(p, ensure_ascii=False, separators=(",", ":")).encode()) // 1024, "ك.ب")
    for slug in sys.argv[1:] or random.sample(sorted(p["laws"]), 4):
        for r in p["laws"].get(slug, [])[:12]:
            print(slug, r[0], "«" + r[1][r[2]:r[3]] + "»", r[4], r[5], "|", r[1][max(0, r[2] - 60):r[3] + 40])
