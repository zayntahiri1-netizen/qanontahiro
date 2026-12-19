#!/usr/bin/env python3
"""مكتبة قرارات محكمة النقض (المجلس الأعلى سابقاً) — v8.11: من مجموعات الاجتهاد التي رفعها المؤلف إلى قرارات منظمة.

الاستعمال:  python3 tools/build_juris.py [--src مجلد ...] [--report]
المصادر:    ملفات PDF تُعرف ببصمتها (sha1) لا باسمها؛ تُبحث في المجلدات المعطاة، وفي أرشيفات zip المرفوعة
            (/mnt/user-data/uploads)، فلا يهم اسم الملف ولا مكانه.
المخرجات:   data/juris/<مصدر>.json  (قرارات المصدر: الرقم والتاريخ والملف والغرفة والموضوع والقاعدة والنص)
            data/juris/index.json   (المصادر والمواضيع والغرف والإحصاءات)

ما يدخل المكتبة: قرارات محكمة النقض والمجلس الأعلى وحدها (نصوص قضائية رسمية لا حق مؤلف عليها)، بأرقامها وتواريخها
كما نشرتها مصادرها، مع نسبة كل قرار إلى المجموعة التي نُقل منها. ولا يدخلها: تعليق جامع المجموعة ولا حواشيه
(نصوص المواد التي يلحقها في الهامش)، ولا تعليقات الفقهاء الملحقة ببعض القرارات («تعليق… ذ. فلان»: COMMENT)، ولا القرارات
الأخرى التي يلحقها الجامع بالقرار («اجتهاد في… ملف… قرار…»: RELATED)، ولا أحكام محاكم الموضوع (LOWER)، ولا الفصل الفقهي
الذي التقط رأسه قراراً مستشهداً به (أطول من 40000 حرف)، ولا أسماء هيئة الحكم في آخر القرار، ولا أسماء المحامين.
وأسماء الأشخاص تُحجب «(…)»: بعد الألقاب (mask_names) وأسماء الأطراف دون لقب («فلان بن فلان»، «الطاعن محمد…»: mask_parties)،
بقوائم أسماء لا تلتبس بكلمات القانون. والكتب والأطروحات والمقالات التي رفعها المؤلف معها لا تدخل (حق مؤلف لأصحابها).

لماذا pdfium حرفاً حرفاً؟ في ملفات Word المحولة إلى PDF يُكتب حرفا الربطة (لا، لم، لمج، الله…) بالصندوق نفسه، ويقلبهما
pdftotext وpdfium معاً («الاستئناف» ← «االستئناف»)؛ فنعكس كل حروف متتالية لها الصندوق نفسه. والنص المسوّى بلا حرف
مسافة تُعاد مسافاته من الفراغ بين صناديق الحروف. والحواشي بخط أصغر من المتن فتُحذف بحجم الخط.
"""
import json, re, sys, pathlib, unicodedata, hashlib, zipfile, tempfile, subprocess, collections, argparse

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "juris"
UP = pathlib.Path("/mnt/user-data/uploads")

# ---------------------------------------------------------------- المصادر
TADWIN_SERIES = [  # (صفحة البداية في الملف، رقم السلسلة، موضوعها) — من صفحات العناوين
    (8, 1, "المصادرة القضائية"), (91, 2, "الإثبات — معرفة وجه الحكم القضائي"), (347, 3, "الاعتراف"), (400, 4, "الإقرار"),
    (471, 5, "إثبات النسب"), (537, 6, "التضامن"), (566, 7, "الكفالة"), (587, 8, "التقادم"),
    (662, 9, "الحقوق العينية والشخصية"), (779, 10, "المادة البنكية"), (805, 11, "صعوبات المقاولة"),
    (870, 12, "القانون الدولي الخاص"), (942, 13, "التأمينات"), (1017, 14, "المواريث"),
    (1073, 15, "الملكية الفكرية والصناعية"), (1116, 16, "العقود الخاصة"), (1342, 17, "الهوية"), (1388, 18, "المسؤولية"),
    (1691, 19, "المسطرة المدنية"), (1971, 20, "المسطرة الجنائية"), (2092, 21, "الدعوى"), (2405, 22, "الحجة الكتابية"),
    (2583, 23, "الحجة بشهادة الشهود"), (2736, 24, "الحجة بالخبرة والمعاينة"), (2945, 25, "الحجة بالقرائن"),
    (3024, 26, "الحجة باليمين"), (3094, 27, "القانون الجنائي"), (3426, 28, "الحجز في المنظومة القضائية"),
]
SOURCES = [
    dict(key="majalla74", sha="f0e9625c56a42574", mode="journal",
         title="مجلة قضاء محكمة النقض — العدد 74 (الإصدار الرقمي 2012)", by="مركز النشر والتوثيق القضائي بمحكمة النقض"),
    dict(key="hasima", sha="f1b5df1559836d52", mode="allaoui", minsize=14, topics="titles",
         title="اجتهادات حاسمة صادرة عن محكمة النقض المغربية — المجموعات 1 إلى 24", by="مصطفى علاوي، المستشار بمحكمة الاستئناف بفاس"),
    dict(key="hasima10", sha="f8decc7165fe998d", mode="allaoui", minsize=14, topics="titles",
         title="اجتهادات حاسمة صادرة عن محكمة النقض المغربية — المجموعات 1 إلى 10", by="مصطفى علاوي، المستشار بمحكمة الاستئناف بفاس"),
    dict(key="hasima12", sha="e3840bfc482ff91b", mode="allaoui", minsize=14, topics="titles",
         title="اجتهادات حاسمة صادرة عن محكمة النقض — المجموعة 12: المادة الإدارية", by="مصطفى علاوي، المستشار بمحكمة الاستئناف بفاس"),
    dict(key="hasima19", sha="8690c40a5696d99e", mode="allaoui", minsize=14, topics="titles",
         title="اجتهادات حاسمة صادرة عن محكمة النقض المغربية — المجموعة 19: العقار المحفظ", by="مصطفى علاوي، المستشار بمحكمة الاستئناف بفاس"),
    dict(key="tadwin", sha="e93ea7819baf7677", mode="allaoui", minsize=14, topics="series",
         title="سلسلة تدوين الاجتهادات القضائية المغربية — السلاسل 1 إلى 28", by="مصطفى علاوي، المستشار بمحكمة الاستئناف بفاس"),
    dict(key="tadwin34", sha="3d8557ad77e3945d", mode="allaoui", minsize=14, topics="fixed", topic="اجتهادات متفرقة (المجلد 34، الجزء الثاني)",
         title="سلسلة تدوين الاجتهادات القضائية — المجلد 34، الجزء الثاني", by="مصطفى علاوي، المستشار بمحكمة الاستئناف بفاس"),
    dict(key="wathiqa", sha="7b73a856ba2f68af", mode="allaoui", minsize=14, topics="fixed", topic="الوثيقة والإثبات بالكتابة",
         title="الاجتهاد القضائي المغربي في الوثيقة", by="مصطفى علاوي بن خليفة، المستشار بمحكمة الاستئناف بفاس"),
    dict(key="cc7382", sha="f2cae615323f5e08", mode="single", gap=0.12, topic="الإحالة من أجل التشكك المشروع",
         title="قرار محكمة النقض عدد 21/1 بتاريخ 16 يناير 2024 (نسخة منشورة)", by="محكمة النقض"),
]

# ---------------------------------------------------------------- إيجاد الملفات
def sha1(b): return hashlib.sha1(b).hexdigest()


def locate(dirs):
    """{بصمة: مسار} لكل PDF في المجلدات وفي أرشيفات zip المرفوعة (تُفك ملفاتها المطلوبة إلى مجلد مؤقت)."""
    want = {s["sha"] for s in SOURCES}; found = {}
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="juris-"))
    for d in dirs:
        for p in pathlib.Path(d).rglob("*.pdf"):
            h = sha1(p.read_bytes())[:16]
            if h in want and h not in found: found[h] = p
    if len(found) < len(want) and UP.exists():
        for z in sorted(UP.glob("*.zip")):
            try:
                with zipfile.ZipFile(z) as zf:
                    for i in zf.infolist():
                        if i.is_dir() or not i.filename.lower().endswith(".pdf"): continue
                        b = zf.read(i); h = sha1(b)[:16]
                        if h in want and h not in found:
                            p = tmp / (h + ".pdf"); p.write_bytes(b); found[h] = p
            except zipfile.BadZipFile:
                continue
    return found


# ---------------------------------------------------------------- الاستخراج
BIDI = dict.fromkeys(map(ord, "\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff\u00ad"), None)
NL, WS = set("\r\n"), set(" \t\u00a0\r\n")
DIGP = set("0123456789٠١٢٣٤٥٦٧٨٩/.,:-")   # لا تُقسم الأرقام بمسافة الفراغ (خط عريض الأرقام)


def pres(s):
    return "".join(unicodedata.normalize("NFKC", c) if ("\ufb50" <= c <= "\ufdff" or "\ufe70" <= c <= "\ufefe") else c for c in s)


def pdfium_pages(path, minsize=0.0, gapr=0.22):
    import pypdfium2 as pdfium, pypdfium2.raw as raw
    pdf = pdfium.PdfDocument(str(path)); pages = []
    same = lambda b1, b2: all(abs(x - y) < 0.05 for x, y in zip(b1, b2))
    for pi in range(len(pdf)):
        page = pdf[pi]; tp = page.get_textpage(); n = tp.count_chars()
        t = tp.get_text_range(0, n) if n else ""
        if len(t) != n:
            pages.append(pres(t).translate(BIDI).replace("\r\n", "\n")); tp.close(); page.close(); continue
        ch = list(t)
        bx = [tp.get_charbox(i) if ch[i] not in NL else None for i in range(n)]
        sz = [raw.FPDFText_GetFontSize(tp, i) if ch[i] not in NL else 0 for i in range(n)]
        i = 0
        while i < n - 1:   # الربطات المقلوبة
            if ch[i] not in WS and ch[i + 1] not in WS and bx[i] and bx[i + 1] and same(bx[i], bx[i + 1]):
                j = i + 1
                while j < n and ch[j] not in WS and bx[j] and same(bx[i], bx[j]): j += 1
                if any("\u0600" <= c <= "\u06ff" for c in ch[i:j]): ch[i:j] = ch[i:j][::-1]
                i = j; continue
            i += 1
        out, prev = [], None
        for i in range(n):
            c = ch[i]
            if c in NL:
                if c == "\n" or (c == "\r" and (i + 1 >= n or ch[i + 1] != "\n")): out.append("\n")
                prev = None; continue
            if minsize and sz[i] and sz[i] < minsize: continue
            if c in WS:
                if out and out[-1] not in " \n": out.append(" ")
                prev = None; continue
            if prev is not None and bx[prev] and bx[i] and not (ch[prev] in DIGP and c in DIGP):
                l1, _, r1, _ = bx[prev]; l2, _, r2, _ = bx[i]
                if max(l1 - r2, l2 - r1) > gapr * max(sz[prev], sz[i], 6.0) and out and out[-1] != " ": out.append(" ")
            out.append(c); prev = i
        pages.append(pres("".join(out)).translate(BIDI)); tp.close(); page.close()
    return pages


def pdftotext_pages(path):
    t = subprocess.run(["pdftotext", "-enc", "UTF-8", str(path), "-"], capture_output=True, text=True, check=True).stdout
    return [pres(p).translate(BIDI) for p in t.split("\f")]


# ---------------------------------------------------------------- التطبيع
DIG = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
LIG = [("اجمللس", "المجلس"), ("لاله ", "لله "), ("الاله", "الله"), ("اهلل", "الله"), ("هلل", "لله")]


def norm(s):
    s = s.translate(DIG).replace("ـ", "").replace("\u00a0", " ").replace("‐", "-").replace("–", "-").replace("—", "-")
    for a, b in LIG: s = s.replace(a, b)
    s = re.sub(r"(?<=\d)(?=[\u0621-\u064A])|(?<=[\u0621-\u064A])(?=\d)", " ", s)
    s = re.sub(r"[ \t]+", " ", s)
    return s


LAWNO = None


def known_lawnos():
    global LAWNO
    if LAWNO is None:
        LAWNO = set()
        try:
            for l in json.loads((ROOT / "data" / "corpus" / "index.json").read_text(encoding="utf-8"))["laws"]:
                LAWNO.update(re.findall(r"\b\d{1,3}\.\d{2}\b", l["title"] + " " + l.get("key", "")))
        except Exception:
            pass
        LAWNO.update({"65.99", "70.03", "39.08", "15.95", "22.01", "17.95", "53.95", "31.08", "58.11", "41.90", "80.03", "25.90", "12.90", "18.00", "5.96"})
    return LAWNO


def fix_numbers(s):
    """ظهير/مرسوم مقلوب «11.08.2» ← «2.08.11»، ورقم قانون معروف مقلوب «99.65» ← «65.99»."""
    s = re.sub(r"(?<![\d.])(\d{1,4})\.(\d{2})\.([12])(?![\d.])", lambda m: f"{m.group(3)}.{m.group(2)}.{m.group(1)}", s)
    K = known_lawnos()
    def rev(m):
        a, b = m.group(1), m.group(2); r = f"{b}.{a}"
        return r if (m.group(0) not in K and r in K) else m.group(0)
    return re.sub(r"(?<![\d.])(\d{1,3})\.(\d{2,3})(?![\d.])", rev, s)


def fix_parens(p):
    """الأقواس المعكوسة (اتجاه الكتابة): ‹)غ(› ← ‹(غ)›، فقرةً فقرة، إن كان العكس هو ما يوازنها."""
    if "(" not in p and ")" not in p: return p
    def ok(s):
        d = 0
        for c in s:
            if c == "(": d += 1
            elif c == ")":
                d -= 1
                if d < 0: return False
        return d == 0
    if ok(p): return p
    sw = p.translate({40: 41, 41: 40})
    return sw if ok(sw) else p


NOISE = [
    re.compile(r"^\s*(?:مجلة قضاء|نشرة قرارات).{0,80}(?:الإصدار|محفوظة|العدد).*$"),
    re.compile(r"^\s*ص\s*$"), re.compile(r"^\s*-?\s*\d{1,4}\s*-?\s*$"), re.compile(r"^\s*\.{6,}\s*$"),
    re.compile(r"^\s*اجتهادات محكمة النقض\s*$"), re.compile(r"^.{0,40}التوثيق القضائي\s*ص\s*\d+\s*$"), re.compile(r"^\s*ص\s*\d+\s*$"), re.compile(r"^\s*(?:ال)?رقم الترتيبي\s*\d*\s*$"), re.compile(r"^\s*\d{3,5}\s*$"),
]
STARTERS = re.compile(r"^(?:حيث|وحيث|لكن|ولكن|في شأن|وفي شأن|فيما|وفيما|بناء|وبناء|قضت|لهذه الأسباب|لهذه الاسباب|باسم جلالة|إن محكمة|إن المجلس|"
                      r"وبعد المداولة|وبه صدر|القرار|قرار|الوسيلة|في الشكل|في الموضوع|[-•·*]\s|\d+\s*[-)]\s|أولا|ثانيا|ثالثا|رابعا)")


def paras(lines):
    """ضم أسطر الفقرة الواحدة (الملف يقطعها بطول السطر) مع حفظ بداية الفقرات."""
    out = []
    for l in lines:
        l = l.strip()
        if not l: 
            if out and out[-1] != "": out.append("")
            continue
        if any(rx.match(l) for rx in NOISE): continue
        if out and out[-1] and not re.search(r"[.:؛!؟]\s*$", out[-1]) and not STARTERS.match(l):
            out[-1] = out[-1] + " " + l
        else:
            out.append(l)
    txt = "\n".join(fix_numbers(fix_parens(p)) for p in out if p is not None)
    return re.sub(r"\n{2,}", "\n", txt).strip()


PANEL = re.compile(r"\n(?:و\s*)?(?:به|بهذا|بذلك)\s+صدر\s+(?:القرار|الحكم)[^\n]*(?:\n[^\n]*){0,14}$")
PANEL2 = re.compile(r"\n(?:و\s*)?كانت\s+الهيئة\s+الحاكمة[^\n]*(?:\n[^\n]*){0,14}$")
LAWYER = re.compile(r"((?:بإمضاء|بواسطة|ينوب عنه|نائبه|نائبها|دفاعه|المحامي|المحامية)\s+(?:من طرف\s+)?(?:الأستاذ|الاستاذ|الأستاذة|ذ\.)\s+)"
                    r"([\u0621-\u064A]+(?:\s+(?!المحامي|المحامية|والمقبول|المقبول|بهيئة|عن|من|و)[\u0621-\u064A]+){0,3})")


# الأطراف بأسمائهم الكاملة دون لقب قبلها («محمد بن علي»، «ورثة عمر بلك»، «زوجها امحمد الودغيري»): يُحجب الاسم ونسبه ولقبه.
# أسماء شائعة لا تلتبس بكلمات القانون (لا «حسن» ولا «وفاء» ولا «المختار» ولا «الصغير»...)، وثلاثة سياقات فقط:
# (أ) الاسم ثم «بن/بنت» (وما قبله إن كان اسماً)، (ب) بعد صفة طرف («الطاعن»، «ورثة»، «زوجها»...)، (ج) اسم لا يلتبس متبوعاً بلقب معرَّف
GIVEN = set("""محمد امحمد أمحمد احمد أحمد محمود مصطفى المصطفى الحسن الحسين لحسن حسين علي عمر عثمان إبراهيم ابراهيم يوسف إدريس ادريس المهدي
العربي الميلودي المعطي بوشعيب مولاي الطاهر الهاشمي رشيد العياشي الجيلالي قاسم القاسم إسماعيل اسماعيل يحيى موسى عيسى داود سليمان خالد
حميد البشير بشير حمو حمادي المكي التهامي العباس هشام ياسين أيوب ايوب زكرياء زكريا نبيل نجيب فؤاد توفيق بناصر بوجمعة عبو علال بلعيد امبارك
مبارك المحجوب الطيبي الحاج سي سيدي ميلود الحبيب لحبيب بوشتى بوزيان بوعزة ابريك بريك محمادي عسو موحى موحا حماد احماد حمادة حدو خليل حجاج
ميمون أنس حمزة أسامة اسامة طارق عماد إلياس فاطمة فاطنة خديجة عائشة الزهرة زهرة مليكة حليمة نعيمة رقية يامنة اليامنة رحمة السعدية الضاوية
الباتول البتول غنو التومية كلثوم زينب مريم نادية سعاد لطيفة يطو إيطو ايطو منانة السالمية ربيعة سميرة سناء هند""".split())
STRONG = set("""محمد امحمد أمحمد احمد أحمد محمود مصطفى الحسين لحسن إبراهيم ابراهيم يوسف إدريس ادريس الميلودي المعطي بوشعيب الجيلالي العياشي
التهامي الهاشمي هشام ياسين أيوب ايوب فاطمة فاطنة خديجة عائشة مليكة نعيمة حليمة زينب مريم""".split())
NOT_SUR = set("""المذكور المذكورة المذكورين المذكورتين الذي التي الذين المدعو المدعى المطلوب المطلوبة الطاعن الطاعنة الهالك الهالكة الخامس السادس
الأول الثاني الثالث الرابع المدني المدنية المتهم المتهمة الضحية المشتكي المحكوم المحكمة المؤمن المكتري المكري البائع المشتري المذكوران
المستمع المتوفى المتوفاة المزداد الساكن القاطن الحامل المولود الملقب المعروف المتابع المصرح المدعوة الموما المشار السالف الآنف
المسطرة المادة الفصل القانون المدونة الدعوى الحكم القرار العقد الملف الطلب المقال الجنائية الجنحية الإدارية التجارية العقارية الشرعية
المبلغ الأجل الأجر المحل العقار الرسم الحق الدين الضرر التعويض النقض الطعن الوكالة الشركة السيارة المنزل الأرض""".split())
NOPREV = set("""الشهيد زنقة زنقه شارع درب حي دوار قبيلة أولاد اولاد مسجد ثانوية مدرسة جامعة مستشفى ساحة مؤسسة الفقيه أبو ابو أبي ابي الإمام الشيخ
العلامة قال يقول ذكر انظر أنظر راجع الدكتور الدكتورة السلطان الملك جلالة سيدنا الأمير الرسول النبي نقله قاله أورده ذكره حسب
الدكاترة الخبير الخبيرة الخبراء المستشار المستشارة المستشارين والمستشارين الطبيب الموثق المحامي المفوض القضائي للأستاذ""".split())
ROLE = re.compile(r"(?:ورثة|زوجها|زوجته|زوجتيه|ابنه|ابنها|ابنته|ابنتها|أخوه|اخوه|أخته|اخته|أخيه|أخوها|أخوهما|أبيهما|أبوه|أمه|والده|والدته|"
                  r"المدعي|المدعية|عليه|عليها|المتهم|المتهمة|الظنين|الظنينة|الطاعن|الطاعنة|المطلوب|المطلوبة|المشتكي|المشتكية|الضحية|المكتري|المكري|"
                  r"البائع|البائعة|المشتري|المشترية|الأجير|الأجيرة|الواهب|الموصي|الكفيل|موروثهم|موروثها|موروثه|موروث|لجده|الشاهد|الشاهدة|التحفيظ|له|"
                  r"البائعات|ربيبها|ربيبه|أنفسهم|بالحق المدني)$")
AR_W = re.compile(r"[^\u0621-\u064A]")


def is_given(w): return w in GIVEN or (w.startswith("عبد") and len(w) > 4 and w != "عبدة")


def mask_parties(t):
    if not t: return t
    toks = [w for w in re.split(r"(\s+|[،,؛;:.!?»«”“\"()\[\]])", t) if w]
    pos = [k for k, w in enumerate(toks) if w and not w.isspace()]
    raw = [toks[k] for k in pos]
    ws = [AR_W.sub("", w) for w in raw]
    clean = [raw[i] == ws[i] for i in range(len(ws))]       # كلمة عربية خالصة، لا رقم ولا ترقيم ملتصق
    drop, pre = set(), {}
    given = lambda i: 0 <= i < len(ws) and clean[i] and (is_given(ws[i]) or (ws[i].startswith("و") and is_given(ws[i][1:])))
    def name_len(i):
        j = i + 1
        if ws[i] in ("عبد", "مولاي", "سيدي", "الحاج", "سي") and j < len(ws) and clean[j]: j += 1
        n = 0
        while j + 1 < len(ws) and ws[j] in ("بن", "بنت", "ابن") and clean[j] and clean[j + 1] and n < 4:
            j += 2; n += 1
            if ws[j - 1] in ("عبد", "مولاي", "سيدي", "الحاج") and j < len(ws) and clean[j]: j += 1
        return j - i, n
    sur = lambda j: j < len(ws) and clean[j] and ws[j].startswith("ال") and len(ws[j]) > 3 and ws[j] not in NOT_SUR and not is_given(ws[j])
    i = 0
    while i < len(ws):
        if not clean[i] or any(w in NOPREV for w in ws[max(0, i - 3):i]): i += 1; continue
        # «حجاج بن محمد»: كلمة قبل «بن/بنت» واسم معروف بعدها
        unknown = (not given(i) and i + 2 < len(ws) and ws[i + 1] in ("بن", "بنت") and clean[i + 1] and given(i + 2)
                   and ws[i] not in NOT_SUR and len(ws[i]) > 2 and ws[i] not in ("قد", "تكون", "يكون", "وقد", "فقد", "التي", "الذي"))
        if not (given(i) or unknown): i += 1; continue
        if ws[i].startswith("و") and not is_given(ws[i]) and not unknown: pre[i] = "و"
        L, n = name_len(i)
        ctx = " ".join(ws[max(0, i - 3):i])
        role = bool(ROLE.search(ctx)) if ctx else False
        w0 = ws[i][1:] if pre.get(i) else ws[i]
        if n >= 1:
            L += 1 if sur(i + L) else 0
        elif role:
            L += 1 if sur(i + L) else 0
        elif w0 in STRONG and sur(i + L):
            L += 1
        else:
            i += 1; continue
        drop.update(range(i, i + L)); i += L
    if not drop: return t
    at = {k: idx for idx, k in enumerate(pos)}
    res = []
    for k, w in enumerate(toks):
        idx = at.get(k)
        if idx in drop:
            if idx - 1 in drop:                                    # الاسم المحجوب قطعة واحدة: تُحذف بقيته والمسافة قبلها
                while res and res[-1].isspace(): res.pop()
                continue
            w = pre.get(idx, "") + "(…)"
        res.append(w)
    return "".join(res)


GIVEN_ALT = "(?:" + "|".join(sorted(GIVEN, key=len, reverse=True)) + ")"


# كلمات ليست أسماء بعد اللقب (صفات ووظائف وأطراف وأدوات)
STOPW = set("""الرئيس الأول المستشار المستشارة المستشارين المستشارون المقرر المقررة المحامي المحامية المحامين المحامون المحاميان العام العامة الوكيل
الوكيلة وكيل رئيس رئيسة المحافظ المحافظة القاضي قاضي القضاة النائب نائب نائبة الأستاذ الأستاذة الاستاذ الاستاذة السيد السيدة السادة الكاتب
المطلوب المطلوبة المطلوبين المذكور المذكورة المذكورين المذكوران الذي التي الذين اللذين اللتين في من على عن إلى الى مع بين أن إن أنه انه
لما وأن بأن كما ثم قد لم لا ما هو هي هم هما هذا هذه ذلك تلك كل بعض غير أي أو حيث حين عند عندما بعد قبل منذ خلال لدى أمام طرف بصفته بصفتها
بصفتهم أصالة نيابة عنه عنها عنهم له لها لهم به بها بهم إليه إليها فيه فيها منه منها الطاعن الطاعنة الطاعنين الطالب الطالبة المتهم المتهمة
الظنين الظنينة الضحية المشتكي المشتكية الشاهد الشهود المطالب المطالبة المدني المدنية المدعي المدعية المدعى عليه عليها المستأنف المستأنفة
المستأنف عليه النقض الاستئناف المحكمة بالمحكمة بواسطة نائبه نائبها نائبهما دفاعه دفاعها بإمضاء ضد وزير الوزير العدل المالية الداخلية
المندوب المدير مدير الجماعة الدولة الخزينة كاتب الضبط المفوض القضائي الخبير الخبيرة العون عون صاحب مالك المالك المكتري المكري البائع
المشتري المشغل الأجير الشركة شركة المؤسسة المقاولة البنك الصندوق إدارة الإدارة السلطة النيابة الحكومة الوالي العامل القائد الباشا
الهالك الهالكة المرحوم المرحومة المتوفى المتوفاة المدعو المدعوة المسمى المسماة الورثة ورثة الزوج الزوجة الأب الأم الابن البنت""".split())


# ألقاب يليها اسم: يُحجب الاسم (حتى ثلاث كلمات) ويبقى اللقب. «السيد» و«الأستاذ» و«المدعو»...: ما لم تكن الكلمة صفة أو وظيفة (STOPW).
# و«الهالك» و«المرحوم» أدق: الكلمة الأولى اسم معروف (GIVEN) وإلا فلا حجب («للهالك خلال فترة مرضه» تبقى كما هي).
# وبسوابقها («والسيد»، «للسيد»، «للمسمى»)، وملتصقة باسم معروف («السيدمحمد» من الاستخراج)؛ ولا يُبتلع ما بعد الاسم ولا المسافة بعده.
CUE_L = ("السيد", "السيدة", "الأستاذ", "الاستاذ", "الأستاذة", "الاستاذة", "المدعو", "المدعوة", "المسمى", "المسماة")
CUE_S = ("الهالك", "الهالكة", "المرحوم", "المرحومة")
_cues = sorted({p + c for c in CUE_L + CUE_S for p in ("", "و", "ف", "ب")}
               | {"لل" + c[2:] for c in ("السيد", "السيدة", "المدعو", "المدعوة", "المسمى", "المسماة") + CUE_S}, key=len, reverse=True)
CUE = r"(?:" + "|".join(_cues) + r"|ذ\.)"


def mask_names(t):
    def sub(m):
        cue, gap, words = m.group(1), m.group(2), m.group(3).split()
        base = re.sub(r"^(?:[وفب]|لل)", lambda x: "ال" if x.group(0) == "لل" else "", cue)
        strict = base in CUE_S
        k = 0
        while k < len(words) and k < 3:
            w = words[k]
            if w in STOPW or w.startswith(("وال", "بال", "لل")) or w in NOT_SUR: break
            if strict and (k == 0 and not is_given(w) or k > 0 and w.startswith(("و", "ب", "ل", "ف", "ك")) and not is_given(w)): break
            # لقب معرَّف واحد بعد الاسم ثم يتوقف («حمزة الحركاتي السيارة»)، إلا في الأسماء المركبة («عبد المنعم الفتاحي»)
            if k >= 2 and words[k - 1].startswith("ال") and words[k - 2] not in ("عبد", "مولاي", "سيدي", "الحاج", "سي", "أبو", "ابو"): break
            k += 1
        if k == 0: return m.group(0)
        return cue + (gap or " ") + "(…)" + ((" " + " ".join(words[k:])) if words[k:] else "")
    rx = r"(?<![\u0621-\u064A])(" + CUE + r")(\s+|(?=" + GIVEN_ALT + r"))((?:[\u0621-\u064A]{2,})(?:[ \t]+[\u0621-\u064A]{2,}){0,3})"
    for _ in range(4):                       # نوافذ متداخلة («السيد (…) السيد عبابو»): حتى الثبات
        t2 = re.sub(rx, sub, t)
        if t2 == t: break
        t = t2
    return t


PANEL3 = re.compile(r"[^.\n]*(?:رئيسا|رئيسة)\s*[،,]?\s*(?:و\s*)?(?:السادة\s+)?(?:المستشارون|المستشارين|مستشارا|مستشارين)[^\n]*")


def tidy_text(t):
    t = PANEL.sub("", "\n" + t).strip(); t = PANEL2.sub("", "\n" + t).strip()
    t = PANEL3.sub("", t).strip()
    t = LAWYER.sub(lambda m: m.group(1) + "(…)", t)
    return mask_names(t)


# ---------------------------------------------------------------- رأس القرار
MONTHS = {"يناير": 1, "فبراير": 2, "فبرابر": 2, "يبراير": 2, "مارس": 3, "أبريل": 4, "ابريل": 4, "إبريل": 4, "ماي": 5, "مايو": 5,
          "يونيو": 6, "يونيه": 6, "يوليوز": 7, "يوليو": 7, "غشت": 8, "أغسطس": 8, "اغسطس": 8, "شتنبر": 9, "سبتمبر": 9,
          "أكتوبر": 10, "اكتوبر": 10, "نونبر": 11, "نوفمبر": 11, "دجنبر": 12, "ديسمبر": 12}
MON_RE = "|".join(sorted(map(re.escape, MONTHS), key=len, reverse=True))
DATE_RE = re.compile(r"(?<!\d)(?:(\d{1,4})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{1,4})|(\d{1,2})\s*(?:من\s+)?(" + MON_RE + r")\s*،?\s*(\d{4})"
                     r"|-\s*(\d{1,2})\s*-\s*(\d{1,2})\s+(\d{4}))(?!\d)")
HEAD_RE = re.compile(
    r"(?m)^[\s()·•*-]{0,4}(?:(?:الغرفة|غرفة)\s+[\u0621-\u064A]+(?:\s+[\u0621-\u064A]+)?\s+)?(?:صدر\s+)?(?:القرار|قرار)"
    r"(?P<who>(?:\s*\(?\s*(?:الصادر\s+عن\s+)?(?:محكمة\s+النقض|المجلس\s+الأعلى)\s*\)?)*)"
    r"(?:\s*(?:عدد|رقم)\s*[:.]?)?\s*(?P<num>\d{1,6}(?:\s*[:/]\s*\d{1,6})?\s*/?)(?![\d])")
FILE_RE = re.compile(r"(?:ملف|الملف)\s+(?P<kind>(?!عدد|رقم)[\u0621-\u064A]+(?:\s+(?!عدد|رقم)[\u0621-\u064A]+)?)?\s*(?:عدد|رقم)?\s*[:.]?\s*"
                     r"[()\s]*(?P<file>\d[\d/ -]{1,24}\d)")
KIND_CH = [("عقاري", "civil"), ("مدني", "civil"), ("تجاري", "commercial"), ("اجتماعي", "social"), ("شرعي", "family"),
           ("أسري", "family"), ("أحوال", "family"), ("جنائي", "criminal"), ("جنحي", "criminal"), ("جنحة", "criminal"),
           ("جنايات", "criminal"), ("إداري", "admin"), ("اداري", "admin")]
CH_WORDS = [("مدنية", "civil"), ("عقارية", "civil"), ("تجارية", "commercial"), ("اجتماعية", "social"), ("شرعية", "family"),
            ("جنائية", "criminal"), ("إدارية", "admin"), ("ادارية", "admin"), ("المدنية", "civil"), ("العقارية", "civil"), ("التجارية", "commercial"), ("الاجتماعية", "social"), ("الأحوال الشخصية", "family"),
            ("الشرعية", "family"), ("الجنائية", "criminal"), ("الإدارية", "admin"), ("الادارية", "admin")]
FILE_CH = {"1": "civil", "2": "family", "3": "commercial", "4": "admin", "5": "social", "6": "criminal"}
CHAMBERS = {"civil": "الغرفة المدنية", "family": "غرفة الأحوال الشخصية والميراث", "commercial": "الغرفة التجارية",
            "admin": "الغرفة الإدارية", "social": "الغرفة الاجتماعية", "criminal": "الغرفة الجنائية", "": "غرفة غير مذكورة"}


def parse_date(s):
    for m in DATE_RE.finditer(s):
        if m.group(7):     # «-11-23 1999» = 1999-11-23 (قلبه اتجاه الكتابة)
            y, mo, d = int(m.group(9)), int(m.group(7)), int(m.group(8))
        elif m.group(1):
            a, b, c = int(m.group(1)), int(m.group(2)), int(m.group(3))
            if a > 31: y, mo, d = a, b, c
            elif c > 31: y, mo, d = c, b, a
            else: y, mo, d = a, b, c
            if y < 100: y += 1900 if y > 40 else 2000
        else:
            d, mo, y = int(m.group(4)), MONTHS[m.group(5)], int(m.group(6))
        if not (1 <= mo <= 12) and 1 <= d <= 12: mo, d = d, mo
        if 1 <= mo <= 12 and 1 <= d <= 31 and 1957 <= y <= 2026:
            return f"{y:04d}-{mo:02d}-{d:02d}", m
    return None, None


def canon_num(s):
    parts = [int(x) for x in re.findall(r"\d+", s)]
    if len(parts) == 2:
        a, b = parts
        if a <= 12 < b: a, b = b, a           # «1/821» ← «821/1»: الرقم ثم القسم
        return f"{a}/{b}"
    return str(parts[0]) if parts else ""


def chamber_of(kind, fileno, near):
    for k, c in KIND_CH:
        if k in (kind or ""): return c
    m = re.match(r"\s*\d{2,4}\s*/\s*\d\s*/\s*(\d)\s*/\s*\d+", fileno or "")
    if m and m.group(1) in FILE_CH: return FILE_CH[m.group(1)]
    ms = list(re.finditer(r"(?:الغرفة|غرفة|قرارات|القرارات)\s+(" + "|".join(w for w, _ in CH_WORDS) + "|مدنية|تجارية|اجتماعية|جنائية|إدارية|شرعية)", near or ""))
    m = ms[-1] if ms else None
    if m:
        for w, c in CH_WORDS:
            if w in m.group(1): return c
    return ""


def header(block, m):
    """حقول الرأس من مطابقة HEAD_RE: التاريخ في 220 حرفاً بعد الرقم، والملف في 400."""
    # النافذة: 160 حرفاً بعد الرقم، لا تتعدى رأس القرار الموالي
    lim = m.end("num") + 160
    nx = re.search(r"(?:القرار|قرار)\s+(?:عدد|رقم)", block[m.end("num"):lim])
    if nx: lim = m.end("num") + nx.start()
    date, dm = parse_date(block[m.end("num"):lim])
    if not date: return None
    fm = FILE_RE.search(block[m.start():lim + 120])
    if fm and nx and m.start() + fm.start() > lim: fm = None
    kind = (fm.group("kind") or "").strip() if fm else ""
    fileno = re.sub(r"\s+", "", fm.group("file")) if fm else ""
    head_end = max(m.end("num") + dm.end(), (m.start() + fm.end()) if fm else 0)
    return dict(num=canon_num(m.group("num")), date=date, kind=kind, file=fix_file(fileno), head_end=head_end)


APPEAL = re.compile(r"محكمة\s+الاستئناف|غرفة\s+الجنايات|الاستئنافية|المحكمة\s+الابتدائية|المحكمة\s+الإدارية|الحكم\s+الابتدائي")


def is_cassation(block, m):
    """رأس قرار نقض: لا يسمّي الرأسُ نفسه (من «القرار» إلى التاريخ) محكمةَ موضوع مصدرةً له؛ فقرار الاستئناف المطعون فيه
    يرفقه الجامع أحياناً. ولا يُنظر في الكلمات المفتاحية بعد التاريخ (قد تذكر الاستئناف موضوعاً)."""
    h = block[m.start():m.end("num") + 80]
    dm = DATE_RE.search(block, m.end("num"), m.end("num") + 160)
    if dm: h = block[m.start():dm.start()]
    if re.search(r"محكمة\s+النقض|المجلس\s+الأعلى", h): return True
    return not APPEAL.search(h)


# ---------------------------------------------------------------- التجزئة
SEP = re.compile(r"(?:\n[ \t]*\.{8,}[ \t]*)+\n")
SERIAL = re.compile(r"الرقم الترتيبي\s*(\d{2,6})")


def topic_for(src, page, title_topic):
    if src["topics"] == "series":
        cur = None
        for p0, n, name in TADWIN_SERIES:
            if page >= p0: cur = f"السلسلة {n}: {name}"
        return cur or ""
    if src["topics"] == "fixed": return src.get("topic", "")
    return title_topic


def split_allaoui(src, pages):
    """كتلة بين سطري نقاط = قرار؛ وتُقسم الكتلة عند كل «اجتهادات محكمة النقض» (مداخل قاعدة المحكمة القصيرة)."""
    full = norm("\f".join(pages))              # \f بين الصفحات، وnorm لا يمسّه
    starts = [0] + [i for i, c in enumerate(full) if c == "\f"]
    def pg(i):
        lo, hi = 0, len(starts) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if starts[mid] <= i: lo = mid
            else: hi = mid - 1
        return lo + 1
    text = full.replace("\f", "\n")           # الطول نفسه، فالمواضع صالحة لـ pg
    pieces, last = [], 0
    for sm in SEP.finditer(text):
        pieces.append((last, text[last:sm.start()])); last = sm.end()
    pieces.append((last, text[last:]))
    items = []
    for off, b in pieces:
        o2 = off
        for sub in re.split(r"(?m)^(?=[ \t]*اجتهادات محكمة النقض[ \t]*$)", b):
            items.append((o2, sub)); o2 += len(sub)
    out, title_topic = [], ""
    for off, bs in items:
        if not bs.strip(): continue
        if re.search(r"[اأإ]عداد\s+مصطفى\s+علاوي", bs) and len(bs) < 700:
            lines = [l.strip() for l in bs.split("\n") if l.strip()]
            keep = [l for l in lines if not re.search(r"اجتهادات|محكمة النقض|المغربية|علاوي|المستشار|الاستئناف|^خاص$|^صادرة|^عن$|^بمحكمة|^سلسلة\s*[-–]?\s*-?\d", l)]
            if keep: title_topic = re.sub(r"\s+", " ", " — ".join(keep)).strip(" —")[:120]
            continue
        for e in entries(bs):
            page = pg(off + e["at"])
            near = bs[:e["at"] + 420] if e.get("digest") else bs[max(0, e["at"] - 160):e["at"] + 420]
            out.append(dict(src=src["key"], page=page, topic=topic_for(src, page, title_topic), num=e["num"], date=e["date"],
                            file=e["file"], kind=e["kind"], ch=chamber_of(e["kind"], e["file"], near), title=e.get("title", ""),
                            principle=e["principle"], text=e["text"], serial=e.get("serial", "")))
    return out


PAREN_HEAD = re.compile(r"[()]\s*$")


def is_paren(bs, m):
    """رأس بين قوسين بعد القاعدة (صيغة التقارير السنوية): «… (القرار عدد 1853 الصادر بتاريخ … في الملف المدني عدد …)»"""
    ls = bs.rfind("\n", 0, m.start()) + 1
    return bool(re.match(r"\s*[()]", bs[ls:m.start() + 3]))


def para_start(bs, m):
    """رأس في أول فقرة، لا إحالة على قرار آخر وسط التعليل: ما قبله فارغ أو منتهٍ بعلامة وقف أو سطر قصير."""
    ls = bs.rfind("\n", 0, m.start())
    if ls < 0: return True
    prev = bs[:ls].rstrip(" \t").split("\n")[-1].strip()
    return (not prev) or bool(re.search(r"[.:؛)»\"”(]$", prev)) or len(prev) < 45


def fix_file(f):
    """رقم ملف مقلوب بالاتجاه: «4836/1/1/2009» ← «2009/1/1/4836»، و«5090/3/1/98» ← «98/1/3/5090»."""
    ps = f.split("/")
    if len(ps) < 3: return f
    y4 = lambda x: len(x) == 4 and 1957 <= int(x) <= 2026
    if y4(ps[-1]) and not y4(ps[0]): return "/".join(reversed(ps))
    if len(ps[-1]) == 2 and len(ps[0]) >= 3 and not y4(ps[0]): return "/".join(reversed(ps))
    return f


def entries(bs):
    hs = []
    for m in HEAD_RE.finditer(bs):
        if not is_cassation(bs, m): continue
        h = header(bs, m)
        if not h: continue
        h["file"] = fix_file(h["file"])
        hs.append((m, h, is_paren(bs, m)))
    if not hs: return []
    out = []
    if any(p for _, _, p in hs):
        # صيغة الملخصات: كل مدخل = (رقمه وكلماته المفتاحية، والقاعدة) ثم الرأس بين قوسين
        prev_end = 0
        for m, h, p in hs:
            if not p: continue
            chunk = bs[prev_end:m.start()]
            # نهاية الرأس: بعد رقم الملف وقوسه (قد يكون في السطر الموالي)
            tail = re.match(r"[^\n]*(?:\n\s*[()]?\s*[\d/\s]{3,20}[()]?\s*(?=\n))?", bs[m.start():])
            prev_end = m.start() + (tail.end() if tail else 0)
            lines = [l for l in chunk.split("\n") if l.strip()]
            # بقية رأس سابق في أول المقطع (رقم ملف أو قوس) تُترك
            while lines and re.fullmatch(r"\s*[()]?\s*[\d/ -]{3,24}\s*[()]?\s*[.]?\s*", lines[0]): lines.pop(0)
            NUMD = r"\s*(?:[.]?\d{1,3}\s*[.-]\s*(?=\S)|\(\s*\d{1,3}\s*\)\s*)"
            marks = [i for i, l in enumerate(lines) if re.match(NUMD, l) and not re.match(r"\s*\d{1,3}\s*-\s*\d", l)]
            # مدخل واحد مرقّم بالضبط، وإلا فالتقابل بين القاعدة والرأس غير مأمون فيُترك
            if len(marks) != 1: continue
            lines = lines[marks[0]:]
            if not lines: continue
            lines[0] = re.sub(NUMD, "", lines[0], count=1)
            title = lines[0].strip()
            body = paras(lines[1:])
            # العنوان قد يمتد سطرين: ما لم ينته بنقطة فالسطر الأول من الجسم تكملته القصيرة
            out.append(dict(at=m.start(), num=h["num"], date=h["date"], file=h["file"], kind=h["kind"],
                            title=fix_parens(title)[:300], principle=body, text="", digest=True))
        return out
    # صيغة الرأس أولاً: رأس ثم نص القرار؛ ويقسم الكتلة كل رأس في أول فقرة أو في أول بند (· • *)
    cuts = [hs[0]] + [x for x in hs[1:] if para_start(bs, x[0]) or is_bullet(bs, x[0])]
    for i, (m, h, _) in enumerate(cuts):
        end = cuts[i + 1][0].start() if i + 1 < len(cuts) else len(bs)
        pre = bs[:m.start()] if i == 0 else ""
        serial = SERIAL.search(pre)
        principle = paras(pre.split("\n"))
        principle = re.sub(r"^(?:الاجتهاد الحاسم في ميدان[^\n:]*:?\s*)", "", principle).strip()
        principle = re.sub(r"^(?:الغرفة\s+)?(?:المدنية|التجارية|الاجتماعية|الجنائية|الإدارية|الادارية|الشرعية|العقارية)\s*(?:\n|$)", "", principle).strip()
        if len(principle) > 1400: principle = ""   # تعليق الجامع، لا قاعدة
        body = paras(bs[h["head_end"]:end].split("\n"))
        body = re.sub(r"^[\s:.،,)(·•*-]+", "", body)
        # بقية الرأس: «الملف الاجتماعي عدد ( ..... )» في أوله، و«1998- 1281» (التاريخ والرقم) في آخره
        body = re.sub(r"^(?:(?:ال)?صادر\s+)?(?:في\s+|ب)?(?:ال)?ملف\s+(?:[\u0621-\u064A]+\s+)?(?:عدد|رقم)?\s*[:.]?\s*\(?[\s.…]*\)?\s*", "", body)
        body = re.sub(r"^(?:الصادر\s+عن\s+)?(?:محكمة\s+النقض|المجلس\s+الأعلى)\s*[:.،-]?\s*", "", body)
        body = re.sub(r"\n?\s*\d{2,4}\s*-\s*\d{1,6}\s*$", "", body).strip()
        title, principle, body = split_lead(principle, body)
        out.append(dict(at=m.start(), num=h["num"], date=h["date"], file=h["file"], kind=h["kind"], title=title, principle=principle,
                        text=tidy_text(body), serial=serial.group(1) if serial else ""))
    return out


def is_bullet(bs, m):
    ls = bs.rfind("\n", 0, m.start()) + 1
    return bool(re.match(r"\s*[·•*]", bs[ls:m.start() + 2]))


KW = re.compile(r"^(?!حيث|وحيث|لكن|إن |ان |بناء|باسم)[^\n.]{3,220}?\s[-–]\s[^\n]{2,}$")


def split_lead(principle, body):
    """أول النص: «القاعدة: …» قاعدةٌ، وسطر الكلمات المفتاحية («إفراغ - جدية السبب») عنوانٌ."""
    title = ""
    paras_ = body.split("\n")
    if paras_ and KW.match(paras_[0].strip()) and len(paras_[0]) <= 240:
        title = paras_.pop(0).strip(" .")
    if paras_ and re.match(r"^\s*القاعدة\s*:?", paras_[0]):
        first = re.sub(r"^\s*القاعدة\s*:?\s*", "", paras_.pop(0)).strip()
        if not first and paras_: first = paras_.pop(0).strip()
        if not principle: principle = first
        else: principle = principle + "\n" + first
    if not title and principle:
        pl = principle.split("\n")
        if len(pl) > 1 and KW.match(pl[0].strip()) and len(pl[0]) <= 240: title = pl.pop(0).strip(" ."); principle = "\n".join(pl)
    return title, principle.strip(), "\n".join(paras_).strip()


JHEAD = re.compile(r"(?m)^القرار\s+عدد\s*(?P<num>\d{1,6}(?:\s*/\s*\d{1,6})?)\s*\n\s*(?:ال)?صادر\s+(?:ب|في\s+)?تاريخ")
JSECT = re.compile(r"(?m)^قرارات\s+(?P<w>(?:بجميع الغرف|ال?غرفة?[^\n]{3,40}|[^\n]{3,40}))$")


def split_journal(src, pages):
    """المجلة: رأس «القرار عدد N / الصادر بتاريخ … / في الملف … عدد …» ثم القاعدة ثم «باسم جلالة الملك» ثم النص."""
    text = norm("\n".join(pages).replace("\f", "\n"))
    sects = [(m.start(), m.group("w")) for m in JSECT.finditer(text)]
    heads = list(JHEAD.finditer(text))
    out = []
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        sec = ""
        for p, w in sects:
            if p < m.start(): sec = w
        date, dm = parse_date(text[m.end("num"):m.end("num") + 120])
        if not date: continue
        fm = FILE_RE.search(text[m.start():m.start() + 300])
        kind = (fm.group("kind") or "").strip() if fm else ""
        fileno = fix_file(re.sub(r"\s+", "", fm.group("file"))) if fm else ""
        he = m.start() + (fm.end() if fm else m.end() - m.start())
        nl = text.find("\n", he); he = nl if nl > 0 else he
        body = text[he:end]
        k = re.search(r"\n\s*باسم جلالة الملك", body)
        principle = paras(body[:k.start()].split("\n")) if k else ""
        rest = body[k.end():] if k else body
        allb = "جميع الغرف" in sec
        ch = ""
        for w, c in CH_WORDS:
            if w in sec: ch = c; break
        ch = ch or chamber_of(kind, fileno, "")
        out.append(dict(src=src["key"], page=0, topic=("قرارات بجميع الغرف" if allb else ""), num=canon_num(m.group("num")), date=date,
                        file=fileno, kind=kind, ch=ch, principle=principle, text=tidy_text(paras(rest.split("\n"))), serial="",
                        bench=("all" if allb else "")))
    return out


def split_single(src, pages):
    text = norm("\n".join(pages).replace("\f", "\n"))
    m = next((x for x in HEAD_RE.finditer(text)), None)
    if not m: return []
    h = header(text, m)
    if not h: return []
    body = text[h["head_end"]:]
    k = re.search(r"\n\s*باسم\s*جلالة\s*الملك", body)
    principle = paras(body[:k.start()].split("\n")) if k else ""
    rest = body[k.end():] if k else body
    return [dict(src=src["key"], page=1, topic=src.get("topic", ""), num=h["num"], date=h["date"], file=h["file"], kind=h["kind"],
                 ch=chamber_of(h["kind"], h["file"], text[:600]), principle=principle, text=tidy_text(paras(rest.split("\n"))), serial="")]


# ---------------------------------------------------------------- الجمع والتصفية
PUB = re.compile(r"\s*\(?(?:منشور|نشر|منشورة)\s+(?:ب|في\s+)(?:مجلة|نشرة|مجموعة)\s+[^\n]{3,80}?(?:عدد|العدد)\s*-?\s*(\d{1,3})(?:\s*-?\s*ص\s*\.?\s*(\d{1,4}))?[^\n]{0,12}?\)?\s*\.?\s*$")


def pub_of(t):
    """«منشور بمجلة قضاء محكمة النقض عدد 47 ص 35» في آخر النص: مرجعٌ يُحفظ، لا نص."""
    m = PUB.search(t or "")
    if not m: return "", t
    src = re.sub(r"\s+", " ", m.group(0)).strip(" ().")
    src = re.sub(r"^(?:منشور|نشر|منشورة)\s+(?:ب|في\s+)", "", src)
    return src, t[:m.start()].rstrip()


def clean_topic(t):
    """موضوع قصير نظيف: «السلسلة 19: المسطرة المدنية» ← «المسطرة المدنية»، و«المجموعة 21 — العقار المحفظ سلسلة 4» ← «العقار المحفظ»."""
    t = re.sub(r"^السلسلة\s+\d+\s*:\s*", "", t or "")
    t = re.sub(r"^(?:النقض\s*—\s*)?المجموعة[^—]*—\s*", "", t)
    t = re.sub(r"[()]\s*\d+\s*[()]|سلسلة\s*-?\s*\d+|^تابع\s+|\s*—\s*-\s*$", "", t)
    t = re.sub(r"الاداري", "الإداري", t); t = re.sub(r"\s+و\s+", " و", t)
    t = re.sub(r"\s+", " ", t).strip(" —-:")
    t = re.sub(r"\s+—\s+(?=و)", " ", t)
    if t == "المالية ونطاقها": t = "مفهوم الكفالة المالية ونطاقها"
    if not t or t.startswith("المجموعة") or "متفرقة" in t or "الحاسم الصادر" in t or len(t) > 70: return ""
    return t


def fix_fffd(s):
    """حرف بلا مقابل (�) من أربطة لم تُفك في الاستخراج: «ته» بين حرفين («مراعا�ا» = مراعاتها، «ا�امه» = اتهامه)، و«المجني»، وإلا يُحذف"""
    if "\ufffd" not in s and "\u0308" not in s: return s
    s = s.replace("\u0308", "").replace("ا\ufffdني عليه", "المجني عليه")
    s = re.sub(r"(?<=[\u0621-\u064A])\ufffd(?=[\u0621-\u064A])", "ته", s)
    return s.replace("\ufffd", "")


def drop_ref_line(txt, num, date):
    """السطر المرجعي في آخر النص («2001/760» أو «760/2001»): رقم القرار وسنته كما في رأسه، فلا يُكرَّر"""
    m = re.search(r"(?:\n|^)[\s.\-]*(?:(\d{1,5})\s*/\s*((?:19|20)\d{2})|((?:19|20)\d{2})\s*[/-]\s*(\d{1,5}))[\s.]*$", txt)
    if not m: return txt
    n, y = (m.group(1), m.group(2)) if m.group(1) else (m.group(4), m.group(3))
    return txt[:m.start()].rstrip() if y == date[:4] and n == num.split("/")[0] else txt


def court_of(date): return "المجلس الأعلى" if date < "2011-10-26" else "محكمة النقض"


def file_year(f):
    ys = [int(x) for x in re.findall(r"(?<!\d)(19[5-9]\d|20[0-2]\d)(?!\d)", f or "")]
    return ys[0] if ys else None


# ما ليس من القرار نفسه ولا يُنقل: تعليق فقيه بعده (له مؤلفه وحقوقه)، وقرارات أخرى يلحقها الجامع به «اجتهاد في… ملف… قرار…»
COMMENT = re.compile(r"(?:^|\n|(?<=[.\s]))تعليق(?:[ \t]*\n|\s+على\s+(?:القرار|قرار|القرارين)(?![\u0621-\u064A])|\s+(?:الأستاذ|الاستاذ|ذ\s*\.|ذة\s*\.)"
                     r"|[ \t]+[^\n]{3,120}\n[^\n]{0,80}?(?:ذ\s*\.|ذة\s*\.|\(…\)|الأستاذ|الدكتور|دكتور|أستاذ|باحث|رئيس\s+غرفة|محام))")
RELATED = re.compile(r"\n\s*\*?\s*(?:اجتهاد(?:ات)?\s+في\s+[^\n]{0,40}?\s+|من\s+مجلة[^\n]{0,60}?|من\s+مجموعة[^\n]{0,80}?|عن\s+مجموعة[^\n]{0,80}?)ملف\s*(?:عدد\s*)?\d")
# حكم محكمة موضوع ألحقه الجامع («إن محكمة الاستئناف التجارية… وهي مؤلفة من»، «صادر عن محكمة الاستئناف»): ليس قرار نقض
LOWER_OPEN = re.compile(r"(?:^|\n)\s*(?:إن|ان)\s+(?:ال)?محكمة\s+(?:الاستئناف|الإستئناف|الابتدائية|الإبتدائية|الإدارية|التجارية)[^\n]{0,70}\.?\s*"
                        r"(?:\n\s*)?وهي\s+(?:مؤلفة|متركبة|تبت|تقضي)")
LOWER = re.compile(LOWER_OPEN.pattern + r"|^\s*صادر\s+عن\s+(?:ال)?محكمة\s+(?:الاستئناف|الإستئناف|الابتدائية|الإبتدائية)"
                   r"|(?:لهذه\s+الأسباب|لهذه\s+الاسباب)\s*[،,]?\s*(?:فإن|فان|إن|ان)\s+(?:ال)?محكمة\s+(?:الاستئناف|الإستئناف|الابتدائية|الإبتدائية)")


def trim_extra(t):
    m = COMMENT.search(t)
    if m: t = t[:m.start()].rstrip()
    m = RELATED.search(t)
    if m: t = t[:m.start()].rstrip()
    m = LOWER_OPEN.search(t)                 # حكم محكمة الموضوع ملحقاً بعد قرار النقض
    if m and m.start() > 300 and re.search(r"المجلس\s+الأعلى|محكمة\s+النقض", t[:m.start()]): t = t[:m.start()].rstrip()
    return t


def good(r):
    fy = file_year(r["file"])
    if fy and fy > int(r["date"][:4]): return "سنة الملف بعد سنة القرار"
    # عنوان (كلمات مفتاحية) بلا قاعدة ولا نص لا يكفي: قرار لا يُعرف مضمونه لا يُستشهد به
    if len(r["text"]) + len(r["principle"]) < 80: return "قصير"
    if not r["num"] or not r["date"]: return "بلا رقم أو تاريخ"
    lm = LOWER.search(r["text"])
    if lm and not re.search(r"المجلس\s+الأعلى|محكمة\s+النقض", r["text"][:lm.start()]): return "حكم محكمة موضوع"
    # فصل من كتاب التقط رأسه قراراً مستشهداً به (عشرات الآلاف من الحروف، بأبواب ومطالب)
    if len(r["text"]) > 40000: return "نص فقهي طويل"
    return ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", action="append", default=[])
    ap.add_argument("--report", action="store_true")
    a = ap.parse_args()
    found = locate(a.src)
    miss = [s["key"] for s in SOURCES if s["sha"] not in found]
    if miss: sys.exit("✗ مصادر غير موجودة: " + "، ".join(miss) + " (ارفعها أو مرّر --src)")
    OUT.mkdir(parents=True, exist_ok=True)
    allr, seen, stats = [], {}, collections.OrderedDict()
    for s in SOURCES:
        p = found[s["sha"]]
        if s["mode"] == "journal": recs = split_journal(s, pdftotext_pages(p))
        elif s["mode"] == "single": recs = split_single(s, pdfium_pages(p, 0, s.get("gap", 0.22)))
        else: recs = split_allaoui(s, pdfium_pages(p, s.get("minsize", 0)))
        kept = dup = bad = 0
        for r in recs:
            why = good(r)
            if why: bad += 1; continue
            key = (r["num"], r["date"])
            if key in seen:
                o = seen[key]; dup += 1
                # النسخة الأطول نصاً تبقى، والمصادر تُجمع
                if len(r["text"]) > len(o["text"]) * 1.2:
                    for f in ("text", "file", "kind", "ch"):
                        if r[f]: o[f] = r[f]
                if not o["principle"] and r["principle"]: o["principle"] = r["principle"]
                if r["src"] != o["src"] and r["src"] not in o["also"]: o["also"].append(r["src"])
                if r["topic"] and r["topic"] not in o["topics"]: o["topics"].append(r["topic"])
                continue
            r["also"] = []; r["topics"] = [r["topic"]] if r["topic"] else []
            seen[key] = r; allr.append(r); kept += 1
        stats[s["key"]] = dict(found=len(recs), kept=kept, dup=dup, short=bad)
        print(f"  {s['key']:<10} {len(recs):5} قراراً · جديد {kept} · مكرر {dup} · مستبعد {bad}")
    # المعرّفات والحقول النهائية
    ids = collections.Counter()
    final = collections.defaultdict(list)
    for r in sorted(allr, key=lambda r: (r["date"], r["num"])):
        base = r["date"].replace("-", "") + "-" + r["num"].replace("/", "-")
        ids[base] += 1
        rid = base if ids[base] == 1 else f"{base}-{ids[base]}"
        r["principle"] = mask_names(r["principle"]); r["title"] = mask_names(r.get("title", ""))
        pub, txt = pub_of(r["text"])
        cut = trim_extra(txt)
        if cut != txt: txt = tidy_text(cut)        # بعد حذف التعليق صار سطر الهيئة الحاكمة آخر النص، فيُحذف كذلك
        txt = drop_ref_line(txt, r["num"], r["date"])
        # النص لا يكرر العنوان في أوله
        if r.get("title"):
            first, _, rest = txt.partition("\n")
            if re.sub(r"\W+", "", first) == re.sub(r"\W+", "", r["title"]): txt = rest.strip()
        m0 = re.match(r"\s*(مجلة\s+قضاء\s+(?:المجلس\s+الأعلى|محكمة\s+النقض)[^\n]{0,40}?عدد\s*\d{1,3})\s*\n", txt)
        if m0 and not pub: pub, txt = m0.group(1), txt[m0.end():]
        pr = (r["principle"] or "").strip()
        JUNK = (r"(?:[إا]جتهادات\s+محكمة\s+النقض)?\s*/?\s*(?:(?:ال)?رقم\s+الترتيبي\s*\.?\s*/?\s*)?(?:\d+\s+)?"
                r"(?:(?:ال)?(?:مدنية|مدني|جنحية|جنائية|إدارية|إداري|اجتماعية|اجتماعي|تجارية|تجاري|عقارية|شرعية)|الأحوال الشخصية|جميع الغرف)?\s*\.?")
        m_ch = re.fullmatch(JUNK, pr)
        if m_ch or re.match(r"^(?:ملف\b|محكمة\s+الاستئناف)", pr):
            if not r["ch"]:
                for w, c in CH_WORDS:
                    if w in pr: r["ch"] = c; break
            pr = ""
        elif len(pr) < 70 and "\n" not in pr and not re.search(r"[.]\s*$", pr) and not r.get("title"):
            r["title"], pr = pr.strip(" :-"), ""       # عنوان قصير، لا قاعدة
        r["principle"] = pr
        tops = []
        for t in r["topics"]:
            c = clean_topic(t)
            if c and c not in tops: tops.append(c)
        d = dict(id=rid, court=court_of(r["date"]), num=r["num"], date=r["date"], file=r["file"], ch=r["ch"] if r["ch"] != "all" else "",
                 kind=r["kind"], topics=tops, title=fix_fffd(mask_parties(r.get("title", ""))), principle=fix_fffd(mask_parties(r["principle"])),
                 text=fix_fffd(mask_parties(txt)),
                 src=r["src"], also=r["also"])
        if len(d["title"]) + len(d["principle"]) + len(d["text"]) < 80:
            stats[r["src"]]["kept"] -= 1; stats[r["src"]]["short"] += 1; continue
        if pub: d["pub"] = pub
        if r.get("serial"): d["serial"] = r["serial"]
        if r.get("bench"): d["bench"] = r["bench"]
        final[r["src"]].append(d)
    total = sum(len(v) for v in final.values())
    for s in SOURCES:
        recs = final.get(s["key"], [])
        (OUT / f"{s['key']}.json").write_text(json.dumps(dict(source=s["key"], items=recs), ensure_ascii=False, indent=0), encoding="utf-8")
    chs = collections.Counter(d["ch"] for v in final.values() for d in v)
    courts = collections.Counter(d["court"] for v in final.values() for d in v)
    topics = collections.Counter(t for v in final.values() for d in v for t in d["topics"])
    idx = dict(version=1, total=total,
               sources=[dict(key=s["key"], title=s["title"], by=s["by"], n=len(final.get(s["key"], [])), sha=s["sha"]) for s in SOURCES],
               chambers=[dict(key=k, name=CHAMBERS[k], n=chs.get(k, 0)) for k in CHAMBERS if chs.get(k, 0)],
               courts=dict(courts), topics=[dict(name=t, n=n) for t, n in topics.most_common()], stats=stats)
    (OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"✓ {total} قراراً في data/juris ({', '.join(f'{CHAMBERS[k]}: {n}' for k, n in chs.most_common())})")


if __name__ == "__main__":
    main()
