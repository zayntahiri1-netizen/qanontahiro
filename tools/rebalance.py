#!/usr/bin/env python3
"""v8.31 — توزيع موضع الجواب الصحيح في البنك القديم على أ ب ج د.

التطبيق يعرض الخيارات بترتيبها المحفوظ وحروفها، والمؤلفون كتبوا الصحيح أولاً في أغلب البنود: كان الصحيح «أ» في 67% من
البنود ذات الجواب الواحد (87% في دفعات v8.26–v8.29)، فصار الموضع دليلاً على الجواب. تعيد هذه الأداة ترتيب الخيارات في
الملفات نفسها، بالطريقة التي تكتب بها tools/author.py الدفعات منذ v8.29 (place وrelabel)، مع احتياطات البنك القديم:

  • لا يُمسّ بند يحيل سؤاله أو تلميحه أو أحد خياراته على مواضع الخيارات بحروفها («(ب)»، «أ و ب»، «الخيار الأول»، «كلاهما»)،
    ولا بند يبدأ أحد خياراته بما يصله بالخيار الذي قبله («وألا …»، «أو …»، «إلا …»)،
    ولا بند يذكر شرحه حرفاً خارج الأقواس التي تعرفها relabel («الخيار أ»، «أ:» …): هذه تبقى كما كُتبت.
  • خيار «جميع الأجوبة خاطئة» أو «كل ما سبق / لا شيء مما سبق / جميع ما ذكر …» يبقى في مكانه إن كان في آخر الخيارات،
    وتتبدل مواضع ما فوقه وحده؛
    وإن كان الصحيح هو هذا الخيار الثابت، أو لم يكن في البند خيار صحيح، بقي البند كما هو.
  • حروف الشرح تتبع الخيارات خارج الاقتباسات «…» (relabel)، ثم يُتحقق أن «فالصحيح (…)» يطابق الجواب الجديد وأن حروف
    «(… خطأ)» كلها خاطئة فعلاً؛ وكل بند لا يجتاز ذلك يعود إلى أصله.
  • الترتيب حتمي (البذرة من اسم الملف ومعرّف البند)، والتوزيع متوازن داخل كل ملف (كيس المواضع كما في place).
  • يُكتب في كل بند تغيّر ترتيبه الحقل "o": o[الموضع الجديد] = الموضع القديم، فتطابق الدالة qt_cm_ch_submit أجوبة النسخ
    القديمة من التطبيق (التي ترسل المواضع القديمة) بالمواضع الجديدة في qt_kb. والبند الذي فيه "o" لا يُعاد ترتيبه.

الاستعمال:  python3 tools/rebalance.py [--write] [الملفات…]   (دون ملفات: data/questions.json وكل data/batch-*.json)
"""
import importlib.util
import json
import pathlib
import random
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
_spec = importlib.util.spec_from_file_location("qt_author", ROOT / "tools" / "author.py")
A = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(A)
L = A.LETTERS

AR = r"\u0621-\u064A\u064B-\u0652\u0670"                       # الحروف العربية وحركاتها
STAND = re.compile(rf"(?<![{AR}.])و?[أبجد](?:ـ|(?![{AR}.]))")   # حرف منفرد أو «جـ» («ج.ر» و«ق.م.ج» ليست حروفاً)
TAILREF = re.compile(r"ما سبق|ما تقدم|ما ذكر|أعلاه")            # خيار يحيل على ما فوقه: يبقى في آخر الخيارات
BOTH = re.compile(r"كلاهما|كلتاهما|أدناه")
CONT = re.compile(r"^(?:و(?:ألا|لا|أن|إذا|إن|في|لو|ذلك|مع|يجوز|يجب|كذا|أما|عليه|له|لها|هو|هي|يمكن|يكون|تكون|يتعين|يحق|يسوغ|ليس|لم|لن|قد|"
                  r"كل|بعد|قبل|عند|حتى|إلى|على|من|ما|التي|الذي)|أو|إلا|ثم|بل|لكن|غير أن)(?:\s|$)")   # خيار يكمل ما قبله
ALLX = re.compile(r"^(?:جميع|كل) (?:الأجوبة|الإجابات|الخيارات)(?: السابقة)? (?:خاطئة|صحيحة)$")   # «جميع الأجوبة خاطئة» (2139 بنداً)


def odd_refs(text):
    """حروف خيارات خارج الاقتباسات وخارج الأقواس التي تعرفها relabel."""
    out = []
    parts = re.split(r"(«[^«»]*»)", text or "")
    for i in range(0, len(parts), 2):
        seg = A._LGRP.sub(lambda m: " " if A._LETS.fullmatch(m.group(1).strip()) else m.group(0), parts[i])
        out += [m.group(0) for m in STAND.finditer(seg)]
    return out


def letters_outside(text, pat):
    t = text or ""
    spans = [m.span() for m in re.finditer(r"«[^«»]*»", t)]
    return [m for m in re.finditer(pat, t) if not any(a <= m.start() < b for a, b in spans)]


def consistent(q):
    """حروف «فالصحيح (…)» كلها صحيحة ومجموعها هو الجواب (قد يذكر الشرح كل صحيح في جملة)، وكل حرف في «(… خطأ)» خاطئ."""
    good, seen = {L[i] for i in q["correct"]}, set()
    for m in letters_outside(q["explain"], r"فالصحيح(?:\s+كذلك)?\s*\(([^()]{1,40})\)((?:\s*و\s*\([أبجد]\))*)"):
        g = m.group(1).strip()
        if A._LETS.fullmatch(g):
            lets = {t[-1] for t in g.split() if t != "خطأ"} | set(re.findall(r"\(([أبجد])\)", m.group(2)))
            if not lets <= good:
                return False
            seen |= lets
    if seen and seen != good:
        return False
    for m in letters_outside(q["explain"], r"\(([أبجد](?:\s+و[أبجد])*) خطأ\)"):
        if {t[-1] for t in m.group(1).split()} & good:
            return False
    return True


def sort_pairs(text):
    """«(د) و(أ)» ← «(أ) و(د)» خارج الاقتباسات (الشرح القديم يكتب الصحيحين في قوسين منفصلين)."""
    parts = re.split(r"(«[^«»]*»)", text)
    for i in range(0, len(parts), 2):
        parts[i] = re.sub(r"\(([أبجد])\)((?:\s*و\s*\([أبجد]\))+)",
                          lambda m: " و".join(f"({x})" for x in sorted(re.findall(r"\(([أبجد])\)", m.group(0)), key=L.index)),
                          parts[i])
    return "".join(parts)


def plan(q):
    """الحالة: (مواضع حرة، مواضع ثابتة) أو سبب الإبقاء."""
    opts, cor = q["options"], sorted(q["correct"])
    if "o" in q:
        return "done"
    if len(opts) != 4:
        return "not4"
    if not cor:
        return "none"
    for f in ("stem", "hint"):
        if A._STEMREF.search(q.get(f) or "") or odd_refs(q.get(f) or ""):
            return "stemref"
    if odd_refs(q.get("explain")):
        return "oddref"
    if any(CONT.match(o.strip()) for o in opts):
        return "cont"
    fixed = []
    for i, o in enumerate(opts):
        if ALLX.match(o.strip()):
            fixed.append(i)
            continue
        if A._LREF and re.search(A._LREF, o):
            return "optref"
        if BOTH.search(o):
            return "both"
        if A._POSDEP.search(o):
            if not TAILREF.search(o):
                return "posdep"
            fixed.append(i)
    if fixed and fixed != list(range(4 - len(fixed), 4)):
        return "posdep-mid"
    free = [i for i in range(4) if i not in fixed]
    if len(free) < 2 or any(c in fixed for c in cor):
        return "fixed-correct"
    return free, fixed


def rebalance(items, name):
    stats, bags = {}, {}
    rng = random.Random(A._seed("rebal:" + name))
    for q in items:
        p = plan(q)
        if isinstance(p, str):
            stats[p] = stats.get(p, 0) + 1
            continue
        free, fixed = p
        opts, cor = q["options"], sorted(q["correct"])
        r = random.Random(A._seed("rebal-opt:" + q["id"]))
        if len(cor) == 1:
            k = len(free)
            if not bags.get(k):
                bags[k] = list(range(k))
                rng.shuffle(bags[k])
            target = free[bags[k].pop()]
            rest = [i for i in free if i != cor[0]]
            r.shuffle(rest)
            slots = [i for i in free if i != target]
            order = list(range(4))
            order[target] = cor[0]
            for s, o in zip(slots, rest):
                order[s] = o
        else:
            for _ in range(60):
                perm = r.sample(free, len(free))
                order = list(range(4))
                for s, o in zip(free, perm):
                    order[s] = o
                new = sorted(order.index(i) for i in cor)
                if not any(0 < j and (j - 1) in new and A.B.SPLIT.match(opts[order[j]].strip()) for j in new):
                    break
        if order == list(range(4)):
            stats["same"] = stats.get("same", 0) + 1
            continue
        if not consistent(q):
            stats["inconsistent"] = stats.get("inconsistent", 0) + 1
            continue
        inv = {old: new for new, old in enumerate(order)}
        before = {k: q[k] for k in ("options", "correct", "explain")}
        q["options"] = [opts[i] for i in order]
        q["correct"] = sorted(inv[i] for i in cor)
        q["explain"] = sort_pairs(A.relabel(q["explain"], {L[i]: L[inv[i]] for i in range(4)}))
        if not consistent(q):
            q.update(before)
            stats["reverted"] = stats.get("reverted", 0) + 1
            continue
        q["o"] = order
        stats["moved"] = stats.get("moved", 0) + 1
    return stats


def dump(d, raw):
    nl = "\n" if raw.endswith("\n") else ""
    return json.dumps(d, ensure_ascii=False, indent=1) + nl


def main(argv):
    write = "--write" in argv
    # الدفعات 1357 فما بعدها كتبتها author.py بمواضع موزعة (place منذ v8.29): لا تُمسّ
    files = [pathlib.Path(a) for a in argv if not a.startswith("--")] or \
        [ROOT / "data" / "questions.json"] + sorted(f for f in (ROOT / "data").glob("batch-*.json")
                                                   if int(re.sub(r"\D", "", f.name)) <= 1356)
    total, pos = {}, {"before": [0] * 4, "after": [0] * 4}
    for f in files:
        raw = f.read_text(encoding="utf-8")
        d = json.loads(raw)
        if dump(json.loads(raw), raw) != raw:
            sys.exit(f"✗ {f.name}: صيغة الملف غير المعتادة (indent=1) — لم يُكتب شيء")
        for q in d["questions"]:
            if len(q["correct"]) == 1:
                pos["before"][q["correct"][0]] += 1
        st = rebalance(d["questions"], f.name)
        for k, v in st.items():
            total[k] = total.get(k, 0) + v
        for q in d["questions"]:
            if len(q["correct"]) == 1:
                pos["after"][q["correct"][0]] += 1
        if write and st.get("moved"):
            f.write_text(dump(d, raw), encoding="utf-8")
    for k in ("before", "after"):
        n = sum(pos[k]) or 1
        print(f"  {'قبل' if k == 'before' else 'بعد'}: " + " · ".join(f"{L[i]} {100 * pos[k][i] / n:.0f}%" for i in range(4))
              + f"  ({n} بنداً بجواب واحد)")
    print("  " + "، ".join(f"{k} {v}" for k, v in sorted(total.items(), key=lambda kv: -kv[1])))
    print("✓ كُتب" if write else "✓ تدقيق فقط (أضف --write)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
