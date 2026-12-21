#!/usr/bin/env python3
"""يجمع خريطة الأشكال (عائلة الخط، رقم الشكل في الخط الأصلي) ← النص من ملفات PDF سليمة النص، لتُصلح بها ملفات شقيقة
من الناشر نفسه خرائطُ ToUnicode فيها غائبة أو فاسدة (الوضع «harvest» في tools/fix_tounicode.py، v8.14).

ملفات «قطب الدراسات والشؤون القانونية» بالمجلس الأعلى للسلطة القضائية (Word) تضمّن خطوطاً مقتطعة تحفظ أرقام أشكالها الأصلية
(Identity أو جدول CIDToGIDMap): الشكل 2219 في Sakkal Majalla هو المسافة في كل ملف. فما عُرف حرفه في ملف سليم عُرف في غيره.
ورأينا ملفين بلا خريطة أصلاً (ظهير حوادث السير 1.84.177 بصيغة 70.24) وثلاثة بخرائط Times New Roman مبدلة.

يُعتمد للشكل الحرفُ الغالب في الملفات (حصته ≥ 75%)، فلا تقلب ملفٌّ فاسدُ الخريطة الحكمَ.

الاستعمال:  python3 tools/harvest_glyphs.py out.json a.pdf b.pdf …
"""
import collections
import json
import pathlib
import sys

import pikepdf

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from fix_tounicode import parse_tu  # noqa: E402

ALIAS = {"SakkalMajallaBold": "SakkalMajalla-Bold"}     # الاسم الذي يكتبه Adobe لخط Word نفسه


def fam_of(f):
    fam = str(f.get("/BaseFont", "")).lstrip("/").split("+")[-1]
    return ALIAS.get(fam, fam)


def type0_fonts(pdf):
    seen = set()
    for page in pdf.pages:
        res = page.get("/Resources")
        if res is None or "/Font" not in res:
            continue
        for _, f in res.Font.items():
            if f.objgen in seen or f.get("/Subtype") != "/Type0":
                continue
            seen.add(f.objgen)
            yield f


def cid_to_gid(d):
    c2g = d.get("/CIDToGIDMap")
    if isinstance(c2g, pikepdf.Stream):
        raw = c2g.read_bytes()
        return lambda cid: int.from_bytes(raw[2 * cid:2 * cid + 2], "big") if 2 * cid + 2 <= len(raw) else None
    return lambda cid: cid


def harvest(paths):
    votes = collections.defaultdict(collections.Counter)
    for p in paths:
        pdf = pikepdf.open(p)
        seen = {}
        for f in type0_fonts(pdf):
            if "/ToUnicode" not in f:
                continue
            fam, c2g = fam_of(f), cid_to_gid(f.DescendantFonts[0])
            for cid, u in parse_tu(f.ToUnicode.read_bytes().decode("latin1")).items():
                g = c2g(cid)
                if g is not None:
                    seen[(fam, g)] = u                  # صوت واحد لكل ملف
        for k, u in seen.items():
            votes[k][u] += 1
    out, doubt = {}, {}
    for (fam, g), c in sorted(votes.items()):
        c = collections.Counter({u: n for u, n in c.items() if u != "\ufffd"})   # ملف لا يعرف الشكل (�) لا يُحسب صوته
        if not c:
            continue
        if set(c) == {"ل", "لا"}:                    # علة «لا» المفردة (خريطتها «ل» وحدها) في بعض الملفات: الربط هو الصحيح
            out[f"{fam}|{g}"] = "لا"
            continue
        u, n = c.most_common(1)[0]
        # القوسان: في النص العربي يرسم Word القوس المعكوس، فتختلف الخريطة بين الملفات؛ تكفي الأغلبية
        if n >= (0.6 if set(c) <= {"(", ")"} else 0.75) * sum(c.values()):
            out[f"{fam}|{g}"] = u
        else:
            doubt[f"{fam}|{g}"] = dict(c)
    return out, doubt


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    m, doubt = harvest(sys.argv[2:])
    json.dump({"note": "خريطة أشكال مجموعة من ملفات سليمة (tools/harvest_glyphs.py)؛ المفتاح «العائلة|رقم الشكل».",
               "files": len(sys.argv) - 2, "map": m}, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True)
    print(f"{len(m)} شكلاً من {len(sys.argv) - 2} ملفاً؛ {len(doubt)} مشكوك فيها تُركت: {doubt}")
