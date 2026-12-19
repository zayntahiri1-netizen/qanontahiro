#!/usr/bin/env python3
"""يحرس مكتبة قرارات محكمة النقض (data/juris/) التي يقرؤها الطالب في التطبيق ويستشهد بها TAHIRO AI (v8.11).

يُشغَّل بعد python3 tools/build_juris.py (المكتبة ملتزمة في المستودع، فيكفي تشغيله وحده):
  • الفهرس يطابق الملفات: العدد الكلي، وعدد كل مصدر، والغرف والمواضيع؛ ولكل مصدر عنوانه ومُعدّه وبصمته.
  • كل قرار: معرّف فريد من تاريخه ورقمه، وتاريخ صحيح، والمحكمة بحسب التاريخ (المجلس الأعلى قبل 26 أكتوبر 2011)،
    وغرفة معروفة، وعنوان وقاعدة ونص لا تقل عن 80 حرفاً؛ وقرار النقض وحده: لا تعليق فقيه بعده، ولا قرارات ألحقها
    الجامع به، ولا حكم محكمة موضوع، ولا فصل من كتاب.
  • لا حرف بلا مقابل (�)، ولا أشكال العرض العربية، ولا علامات الاتجاه، ولا كلمتان ملتصقتان من الحجب («رئيسالغرفة»).
  • الأسماء محجوبة: لا اسم بعد «السيد» و«الأستاذ» و«الهالك»...، ولا «فلان بن فلان» ولا اسم طرف بعد صفته؛ والحجب ثابت
    (إعادته لا تغيّر شيئاً)؛ ولا بريد إلكتروني ولا رقم هاتف.
  • عينات معروفة كما هي، والنسخة المبنية للتطبيق (dist/app/juris) تطابق المكتبة إن وُجدت.
"""
import json, re, sys, pathlib, collections, datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_juris as BJ  # noqa: E402

JURIS = ROOT / "data" / "juris"
fails = []


def ok(cond, msg):
    if not cond:
        fails.append(msg)
        print("✗", msg)


ix = json.loads((JURIS / "index.json").read_text(encoding="utf-8"))
items, per = [], {}
for s in ix["sources"]:
    ok(s.get("title") and s.get("by") and re.fullmatch(r"[0-9a-f]{16}", s.get("sha", "")), f"{s['key']}: مصدر بلا عنوان أو مُعدّ أو بصمة")
    f = JURIS / f"{s['key']}.json"
    ok(f.exists(), f"{s['key']}: ملف المصدر غير موجود")
    if not f.exists(): continue
    d = json.loads(f.read_text(encoding="utf-8"))
    per[s["key"]] = d["items"]
    ok(len(d["items"]) == s["n"], f"{s['key']}: {len(d['items'])} قراراً والفهرس يقول {s['n']}")
    items += d["items"]
ok(len(items) == ix["total"] and ix["total"] >= 1500, f"المكتبة: {len(items)} قراراً والفهرس يقول {ix['total']}")
ok(set(per) == {s["key"] for s in BJ.SOURCES}, "مصادر الفهرس غير مصادر أداة البناء")

CH = {"civil", "family", "commercial", "admin", "social", "criminal", ""}
chs = collections.Counter(x["ch"] for x in items)
ok({c["key"]: c["n"] for c in ix["chambers"]} == {k: n for k, n in chs.items() if n}, "عدد قرارات الغرف في الفهرس لا يطابق")
tops = collections.Counter(t for x in items for t in x["topics"])
ok({t["name"]: t["n"] for t in ix["topics"]} == dict(tops), "مواضيع الفهرس لا تطابق")

PRES = re.compile(r"[ﭐ-﷿ﹰ-﻿]")
BIDI = re.compile(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufffd\x00]")
GLUE = re.compile(r"(?:رئيس|المحامي|بهيئة|قبول|المستشار)ال[\u0621-\u064A]{2,}")
NAMES = "|".join(sorted(BJ.STRONG, key=len, reverse=True))
TITLED = re.compile(r"(?<![\u0621-\u064A])(?:[وفب]?(?:السيد|السيدة|الأستاذ|الأستاذة|الهالك|الهالكة|المرحوم|المرحومة|المدعو|المسمى)|ذ\.)\s*(?:" + NAMES + r")(?![\u0621-\u064A])")
NASAB = re.compile(r"(?<![\u0621-\u064A])(?:" + NAMES + r")\s+(?:بن|بنت)\s+(?:" + NAMES + r")(?![\u0621-\u064A])")
CONTACT = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?<!\d)0[5-7](?:[ .-]?\d{2}){4}(?!\d)")
ids, keys = collections.Counter(), collections.Counter()
bad_masks = []
for x in items:
    rid = x["id"]
    ids[rid] += 1; keys[(x["num"], x["date"])] += 1
    try:
        dt = datetime.date.fromisoformat(x["date"])
    except ValueError:
        ok(False, f"{rid}: تاريخ غير صالح {x['date']}"); continue
    ok(1957 <= dt.year <= datetime.date.today().year, f"{rid}: سنة خارج المدى {dt.year}")
    ok(re.fullmatch(r"\d{8}-\d{1,6}(?:-\d{1,6}){0,3}", rid) and rid.startswith(x["date"].replace("-", "")), f"{rid}: معرّف لا يطابق التاريخ")
    ok(re.fullmatch(r"\d{1,6}(?:/\d{1,6})?", x["num"]), f"{rid}: رقم قرار غير صالح «{x['num']}»")
    ok(x["court"] == BJ.court_of(x["date"]), f"{rid}: المحكمة {x['court']} لا توافق تاريخ {x['date']}")
    ok(x["ch"] in CH, f"{rid}: غرفة غير معروفة {x['ch']}")
    ok(len(x["title"]) + len(x["principle"]) + len(x["text"]) >= 80, f"{rid}: قرار بلا عنوان ولا قاعدة ولا نص كافية")
    ok(x["src"] in per and all(a in per and a != x["src"] for a in x["also"]), f"{rid}: مصدر غير معروف")
    # قرار النقض وحده: لا تعليق فقيه بعده (له مؤلفه)، ولا قرارات ألحقها الجامع، ولا حكم محكمة موضوع، ولا فصل من كتاب
    ok(not BJ.COMMENT.search(x["text"]) and not BJ.RELATED.search(x["text"]), f"{rid}: تعليق أو قرار آخر ملحق بالنص")
    ok(not BJ.LOWER.search(x["text"]) and len(x["text"]) <= 40000, f"{rid}: حكم محكمة موضوع أو نص فقهي")
    for f in ("title", "principle", "text"):
        t = x[f]
        ok(not PRES.search(t) and not BIDI.search(t), f"{rid}.{f}: أشكال عرض أو علامات اتجاه أو حرف بلا مقابل")
        ok(not GLUE.search(t), f"{rid}.{f}: كلمتان ملتصقتان «{(GLUE.search(t) or [''])[0]}»")
        m = TITLED.search(t) or NASAB.search(t)
        ok(not m, f"{rid}.{f}: اسم غير محجوب «{m.group(0) if m else ''}»")
        ok(not CONTACT.search(t), f"{rid}.{f}: بريد أو هاتف")
        if BJ.mask_parties(BJ.mask_names(t)) != t: bad_masks.append(f"{rid}.{f}")
ok(not [k for k, n in ids.items() if n > 1], "معرّفات مكررة")
ok(not [k for k, n in keys.items() if n > 1], "قرار مكرر (الرقم والتاريخ نفسهما)")
ok(not bad_masks, f"الحجب غير ثابت في {len(bad_masks)} حقلاً (أعد python3 tools/build_juris.py): {bad_masks[:5]}")
ok(sum(x["court"] == "محكمة النقض" for x in items) >= 300 and sum(x["court"] == "المجلس الأعلى" for x in items) >= 1000, "توزيع المحكمتين غير منتظر")

# عينات معروفة
by = {(x["num"], x["date"]): x for x in items}
s925 = by.get(("925", "1982-11-29"))
ok(s925 and s925["court"] == "المجلس الأعلى" and s925["ch"] == "social" and "لا تتقادم بسنة واحدة دعاوى العمال" in s925["principle"],
   "القرار 925 (1982): المجلس الأعلى، الغرفة الاجتماعية، وقاعدة التقادم")
s821 = by.get(("821/1", "2021-05-12"))
ok(s821 and s821["court"] == "محكمة النقض" and s821["id"] == "20210512-821-1", "القرار 821/1 (2021): محكمة النقض ومعرّفه")

# النسخة المبنية للتطبيق
app = ROOT / "dist" / "app" / "juris" / "index.json"
if app.exists():
    a = json.loads(app.read_text(encoding="utf-8"))
    ok(sorted(r[0] for r in a["rows"]) == sorted(x["id"] for x in items), "dist/app/juris لا يطابق المكتبة (أعد python3 build.py)")

if fails:
    print(f"\n✗ {len(fails)} فحصاً فشل في مكتبة القرارات")
    sys.exit(1)
print(f"✓ مكتبة قرارات محكمة النقض: {len(items)} قراراً من {len(per)} مصادر، رؤوسها ونصوصها وحجب أسمائها سليمة")
