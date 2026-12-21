#!/usr/bin/env python3
"""يصلح طبقة النص في ملفات PDF التي تفسد فيها خرائط ToUnicode، فيخرج النص منها حروفاً مُبدلة أو ناقصة.

ثلاث علل رأيناها في ملفات القوانين المرفوعة:
  • «font»: علة Word 2010 مع خط Times New Roman: الخريطة مدى متزايد على أشكال الحرف الواحد (أول الكلمة ووسطها وآخرها)،
    فتصير «إحداث الوكالة الوطنية» «إحذاث الىكالة الىطنٍة»، وتصير الأرقام 58.00 «36.55». العلاج من الخط المضمَّن نفسه:
    جدول cmap فيه يربط كل شكل بحرفه الصحيح (FExx)، فنعيد بناء الخريطة منه ثم نرد الأشكال إلى حروفها (NFKC).
  • «map»: خطوط Sakkal Majalla مقتطعة بلا جدول cmap، وخريطتها تغفل الأشكال البديلة (تر، لخ، في، ني…)، فتسقط حروف من الكلمات.
    العلاج خريطة صريحة لتلك الأشكال (رقم الشكل ← حروفه) تُستخرج مرة واحدة بمحاذاة طبقة النص مع التعرف الضوئي للصفحات
    ثم تُراجع بالعين على صور الأشكال نفسها، وتُحفظ مع مصدرها في tools/build_corpus.py.
  • «lamalef»: علة Word مع خط Microsoft Uighur (نشرات رئاسة النيابة العامة): شكل «لا» المفرد (FEFB) خريطته «ل» وحدها،
    وعلامتا المد والهمزة فوق الألف (0653، 0654) خريطتهما «آ» أو «أ» أو مسافة؛ فتصير «الأعمال» «العمال» و«لأي» «لي»
    و«لا سيما» «ل سيما» و«أحد» «ا حد»، وتظهر «آ» شاردة. العلاج من جدول cmap في الخط المضمَّن كما في «font»، لكن لهذه
    الأشكال وحدها، فتبقى خريطة الأقواس (المعكوسة عمداً في النص العربي) وسائر الحروف كما هي. والعلامتان تُحذفان مع التشكيل
    عند الاستخراج، ثم يرد الإصلاح المعجمي (quirk «hamza») الهمزة إلى ألفها: «الاعمال» ← «الأعمال».

  • «agl»: خط بلا خريطة أصلاً وأسماء أشكاله على قائمة Adobe (Nadeem في ج.ر 2006): تُبنى الخريطة من أسماء الأشكال.
  • «harvest» (v8.14): ملفات ناشر واحد (نشرات المجلس الأعلى للسلطة القضائية، Word) تحفظ خطوطها أرقام أشكالها الأصلية، فحرف الشكل
    الذي عُرف في ملف سليم يصح في غيره: الخريطة من tools/glyphs_cspj.json (يجمعها tools/harvest_glyphs.py)، تُكتب فوق الخريطة الفاسدة
    أو الغائبة (ظهير حوادث السير بصيغة 70.24 بلا ToUnicode أصلاً)، إلا الأقواس فخريطة الملف أعلم بها؛ وتُصلح أرقام الخطوط البسيطة
    (TrueType بترميز WinAnsi) التي فسدت خريطتها («المادة (» = «المادة 2» في صيغة الأمانة العامة للقانون التنظيمي 44.14).

الاستعمال:  python3 tools/fix_tounicode.py in.pdf out.pdf [font|lamalef|agl|harvest]      (الوضع الافتراضي font)
"""
import collections
import io
import re
import sys
import unicodedata


def parse_tu(tu):
    """خريطة ToUnicode ← {رقم الشكل: النص}."""
    m = {}

    def hx(s):
        return bytes.fromhex(s).decode("utf-16-be", errors="replace")

    for blk in re.findall(r"beginbfchar(.*?)endbfchar", tu, re.S):
        for a, b in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", blk):
            m[int(a, 16)] = hx(b)
    for blk in re.findall(r"beginbfrange(.*?)endbfrange", tu, re.S):
        for a, b, arr, c in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:\[([^\]]*)\]|<([0-9A-Fa-f]+)>)", blk):
            lo, hi = int(a, 16), int(b, 16)
            if arr:
                for k, d in zip(range(lo, hi + 1), re.findall(r"<([0-9A-Fa-f]+)>", arr)):
                    m[k] = hx(d)
            else:
                s = hx(c)
                for k in range(lo, hi + 1):
                    last = ord(s[-1]) + k - lo
                    if last < 0x110000:
                        m[k] = s[:-1] + chr(last)
    return m


# أشكال «lamalef»: لام ألف بأنواعها، وعلامات المد والهمزة فوق الألف وتحتها
LAMALEF = {"لا", "لأ", "لإ", "لآ", "\u0653", "\u0654", "\u0655"}
BRACKETS = set("()[]{}«»<>")


# أشكال خاصة بخط Nadeem ليست في قائمة Adobe: خانات «…hack» فيه أربطة حرفين لا أرقام، عُرفت من سياقها في ج.ر 5404 (القانون 54.05):
# «ا□ادة» المادة، «□كن» يمكن، «□وجب» بموجب، «ب□» بين، «تقد□» تقديم، «□وذجية» نموذجية، «إذا □ الإذن» إذا تم، «الممولة»؛ والياء المهموزة
AGL_EXTRA = {"multiplyhack": "لم", "onehack": "يم", "zerohack": "بم", "fivehack": "ين", "periodhack": "يم", "slashhack": "نم",
             "minushack": "تم", "twohack": "مم", "yahamzaabovearabic": "ئ"}


def build_tu(m):
    items = sorted(m.items())
    out = ["/CIDInit /ProcSet findresource begin", "12 dict begin", "begincmap",
           "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
           "/CMapName /Adobe-Identity-UCS def", "/CMapType 2 def",
           "1 begincodespacerange", "<0000> <FFFF>", "endcodespacerange"]
    for i in range(0, len(items), 100):
        ch = items[i:i + 100]
        out.append(f"{len(ch)} beginbfchar")
        out += [f"<{k:04X}> <{v.encode('utf-16-be').hex().upper()}>" for k, v in ch]
        out.append("endbfchar")
    out += ["endcmap", "CMapName currentdict /CMap defineresource pop", "end", "end"]
    return "\n".join(out).encode("latin1")


def _type0_fonts(pdf):
    done = set()
    for page in pdf.pages:
        res = page.get("/Resources")
        if res is None or "/Font" not in res:
            continue
        for _, f in res.Font.items():
            if f.get("/Subtype") != "/Type0" or f.objgen in done:
                continue
            done.add(f.objgen)
            yield f


def family(f):
    """اسم عائلة الخط بلا بادئة الاقتطاع ولا الوزن: «EPCEML+SakkalMajalla,Bold» ← «SakkalMajalla»."""
    return str(f.get("/BaseFont", "")).lstrip("/").split("+")[-1].split(",")[0].split("-")[0]


def fix_pdf(src, dst, mode="font", cidmap=None, families=None):
    """ينسخ src إلى dst بخرائط ToUnicode مصححة، ويعيد إحصاء ما صُحح."""
    import pikepdf
    from fontTools.ttLib import TTFont
    pdf = pikepdf.open(str(src))
    stats = collections.Counter()
    fonts = list(_type0_fonts(pdf))
    if mode == "agl":
        # خط عربي قديم (Nadeem في ملفات Nitro، ج.ر 2006) بلا خريطة ToUnicode، وأسماء أشكاله وصفية على قائمة Adobe
        # («behinitialarabic»، «lamalefisolatedarabic»): CID = رقم الشكل (Identity-H) ← اسمه ← حرفه (agl) ← صورته الأساسية (NFKC)
        from fontTools import agl
        for f in fonts:
            d = f.DescendantFonts[0]
            fd = d.get("/FontDescriptor")
            if fd is None or "/FontFile2" not in fd:
                continue
            tt = TTFont(io.BytesIO(fd.FontFile2.read_bytes()))
            order = tt.getGlyphOrder()
            c2g = d.get("/CIDToGIDMap")
            raw = c2g.read_bytes() if isinstance(c2g, pikepdf.Stream) else None
            g2c = {}
            if raw:
                for cid in range(len(raw) // 2):
                    g2c.setdefault(int.from_bytes(raw[2 * cid:2 * cid + 2], "big"), cid)
            new = {}
            for gid, name in enumerate(order):
                base = re.sub(r"(?:\.[A-Za-z0-9_]+|\d+)$", "", name)
                u = agl.toUnicode(name) or agl.toUnicode(base) or AGL_EXTRA.get(name)
                m = re.fullmatch(r"unicode([0-9a-fA-F]{4,5})", name)
                if m:
                    u = chr(int(m.group(1), 16))
                if not u or name in (".notdef", ".null", "nonmarkingreturn"):
                    continue
                new[g2c.get(gid, gid) if raw else gid] = unicodedata.normalize("NFKC", u)
            for cid, txt in (cidmap or {}).items():
                new[int(cid)] = txt
                stats["mapped"] += 1
            stats["agl"] += len(new)
            f.ToUnicode = pdf.make_stream(build_tu(new))
    elif mode == "harvest":
        # v8.14: خطوط ملفات «قطب الدراسات والشؤون القانونية» (Word) تحفظ أرقام أشكالها الأصلية، فخريطة شكلٍ عُرفت في ملف سليم
        # من الناشر نفسه تصلح لغيره (tools/glyphs_cspj.json، يبنيها tools/harvest_glyphs.py). تُكتب فوق خريطة الملف إن وُجدت
        # (فاسدة في ثلاثة ملفات Times New Roman)، وتُكملها cidmap («العائلة|رقم الشكل» ← النص) لأشكال لم ترد في الملفات السليمة.
        import json
        import pathlib
        hv = json.loads((pathlib.Path(__file__).resolve().parent / "glyphs_cspj.json").read_text(encoding="utf-8"))["map"]
        hv.update(cidmap or {})
        alias = {"SakkalMajallaBold": "SakkalMajalla-Bold"}
        for f in fonts:
            fam = str(f.get("/BaseFont", "")).lstrip("/").split("+")[-1]
            fam = alias.get(fam, fam)
            d = f.DescendantFonts[0]
            c2g = d.get("/CIDToGIDMap")
            raw = c2g.read_bytes() if isinstance(c2g, pikepdf.Stream) else None
            new = parse_tu(f.ToUnicode.read_bytes().decode("latin1")) if "/ToUnicode" in f else {}
            gids = {int(k.split("|")[1]): v for k, v in hv.items() if k.split("|")[0] == fam}
            if raw:
                pairs = ((cid, int.from_bytes(raw[2 * cid:2 * cid + 2], "big")) for cid in range(len(raw) // 2))
            else:
                pairs = ((g, g) for g in gids)
            for cid, g in pairs:
                if g in gids:
                    if new.get(cid) in BRACKETS and gids[g] in BRACKETS:
                        continue                # القوس المعكوس في النص العربي: خريطة الملف نفسه أعلم باستعماله فيه
                    stats["fixed" if cid in new and new[cid] != gids[g] else "mapped"] += 1
                    new[cid] = gids[g]
            if new:
                f.ToUnicode = pdf.make_stream(build_tu(new))
        # وفي الخطوط البسيطة (TrueType بترميز WinAnsi) التي تحمل الأرقام: خريطة بعض الأرقام فاسدة («1» أو «2» ← «(»)
        # في صيغة الأمانة العامة للحكومة للقانون التنظيمي 44.14، والترميز نفسه يعطيها: الرمز 48-57 هو الرقم 0-9
        done = set()
        for page in pdf.pages:
            res = page.get("/Resources")
            if res is None or "/Font" not in res:
                continue
            for _, f in res.Font.items():
                if f.objgen in done or f.get("/Subtype") != "/TrueType" or str(f.get("/Encoding")) != "/WinAnsiEncoding" \
                        or "/ToUnicode" not in f:
                    continue
                done.add(f.objgen)
                m = parse_tu(f.ToUnicode.read_bytes().decode("latin1"))
                bad = {c for c in range(48, 58) if c in m and m[c] != chr(c)}
                if bad:
                    m.update({c: chr(c) for c in bad})
                    stats["digits"] += len(bad)
                    f.ToUnicode = pdf.make_stream(build_tu(m))
    elif mode == "map":
        union = collections.defaultdict(dict)
        for f in fonts:
            if "/ToUnicode" in f:
                union[family(f)].update(parse_tu(f.ToUnicode.read_bytes().decode("latin1")))
        for f in fonts:
            fam = family(f)
            if families and fam not in families:
                continue
            new = dict(union[fam])
            for cid, txt in (cidmap or {}).items():
                if int(cid) not in new:
                    new[int(cid)] = txt
                    stats["mapped"] += 1
            f.ToUnicode = pdf.make_stream(build_tu(new))
    else:
        for f in fonts:
            if "/ToUnicode" not in f:
                continue
            d = f.DescendantFonts[0]
            fd = d.get("/FontDescriptor")
            if fd is None or "/FontFile2" not in fd:
                continue
            tt = TTFont(io.BytesIO(fd.FontFile2.read_bytes()))
            if "cmap" not in tt:
                continue
            g2u = collections.defaultdict(set)
            for t in tt["cmap"].tables:
                if t.isUnicode():
                    for u, g in t.cmap.items():
                        g2u[tt.getGlyphID(g)].add(u)
            c2g = d.get("/CIDToGIDMap")
            raw = c2g.read_bytes() if isinstance(c2g, pikepdf.Stream) else None
            m = parse_tu(f.ToUnicode.read_bytes().decode("latin1"))
            new = {}
            for cid, u in m.items():
                g = int.from_bytes(raw[2 * cid:2 * cid + 2], "big") if raw else cid
                us = g2u.get(g)
                nu = unicodedata.normalize("NFKC", u)
                if not us:
                    new[cid] = u
                    stats["kept"] += 1
                    continue
                forms = {unicodedata.normalize("NFKC", chr(x)) for x in us}
                if mode == "lamalef":
                    hit = forms & LAMALEF
                    if hit and u not in hit:
                        new[cid] = sorted(hit, key=len)[-1]
                        stats["fixed"] += 1
                    else:
                        new[cid] = u
                        stats["kept"] += 1
                    continue
                if nu in forms:
                    new[cid] = nu
                    stats["ok"] += 1
                else:
                    new[cid] = sorted(forms, key=lambda s: (len(s) != len(nu), s))[0]
                    stats["fixed"] += 1
            # أشكال لا مدخل لها في جدول cmap وخريطتها خاطئة، تُسمّى صراحة: شكل المدّ الذي يرسمه Word لتسوية السطر
            # (glyph01127 في Arabic Transparent، خريطته «ا» فتصير «يكون» «يكاون») يُرد إلى وصلة صفرية العرض (200D):
            # تبقى حرفاً عند تجميع السطر فلا يُفتح مكانها فراغ وسط الكلمة («تطب يق»)، ثم يحذفها تطبيع السطر (BIDI)
            for cid, txt in (cidmap or {}).items():
                if int(cid) in new and new[int(cid)] != txt:
                    new[int(cid)] = txt
                    stats["mapped"] += 1
            f.ToUnicode = pdf.make_stream(build_tu(new))
    pdf.save(str(dst), deterministic_id=True)
    return dict(stats)


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    print(fix_pdf(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) == 4 else "font"))
