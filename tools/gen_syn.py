#!/usr/bin/env python3
"""v8.31 — يولّد هجرة معجم المرادفات (qt_syn) من data/syn.json ومن مقابلات «المصطلحات القانونية» الفرنسية (data/glossary.json).

كل صورة تُطبَّع كما يطبّع qt_n2 في القاعدة (التشكيل والتطويل، وصور الألف والياء والتاء المربوطة والهمزة، والحروف اللاتينية بلا نبر)،
ثم يُبدَّل كل ما ليس حرفاً أو رقماً بمسافة. وللصورة العربية سوابقها: «وال/بال/فال/كال/لل» لما بدأ بأداة التعريف، و«و/ل/ب/ف» لغيره.
الاستعمال: python3 tools/gen_syn.py [--check]   (--check: يفشل إن لم تطابق الهجرةُ المعجمَ)
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "syn.json"
OUT = ROOT / "supabase" / "migrations" / "20261228000001_qanoun_tahiro_v831_syn.sql"

FROM = "أإآٱىةؤئیکۀ٠١٢٣٤٥٦٧٨٩àâäéèêëîïôöùûüç"
TO = "اااايهوييكه0123456789aaaeeeeiioouuuc"
TR = str.maketrans(FROM, TO)
DIA = re.compile("[\u064B-\u0670\u065F\u0640]")


def n2(s):
    """صورة qt_n2 ثم المسافات كما في qt_expand."""
    t = DIA.sub("", s.lower()).translate(TR)
    return re.sub(r"\s+", " ", re.sub(r"[^0-9a-z\u0621-\u064A]+", " ", t)).strip()


def variants(k):
    first, _, rest = k.partition(" ")
    if not re.match(r"[\u0621-\u064A]", first):
        return [k]
    tail = (" " + rest) if rest else ""
    out = [k]
    if first.startswith("ال") and len(first) > 3:
        out += [p + first + tail for p in ("و", "ب", "ف", "ك")] + ["لل" + first[2:] + tail]
    else:
        out += [p + first + tail for p in ("و", "ل", "ب", "ف")]
    return out


GLOSS = ROOT / "data" / "glossary.json"
# مقابلات فرنسية لا تُوسَّع بها الأسئلة لأنها تحتمل معنى عاماً غير المصطلح («action» السهم والدعوى، «faux» خطأ وتزوير، «violence» عنف وإكراه…)
AMBIG = {"action", "objet", "cause", "qualite", "interet", "opposition", "renvoi", "confusion", "compensation", "echange", "transaction",
         "depot", "possession", "partage", "commune", "region", "budget", "credits", "prime", "marque", "statuts", "faux", "violence",
         "qualification", "capacite", "offre", "acceptation", "consentement", "erreur", "crime", "delit", "infraction", "vente", "contrat",
         "obligation", "appel", "plainte", "serment", "aveu", "greffe", "expertise", "commercant", "decret", "constitution", "impot", "etranger",
         "domicile", "succession", "donation", "testament", "privilege", "aval", "endossement", "cheque", "syndic", "notaire", "fonctionnaire",
         "garde", "mandat", "lesion", "resolution", "grace", "assure"}


def groups():
    """مجموعات data/syn.json، ثم مقابلات «المصطلحات القانونية» (data/glossary.json): العبارة الفرنسية ← المصطلح العربي كما في النصوص.
    يدخل من المقابلات ما كان عبارة (كلمتين فأكثر) أو كلمة لا تحتمل غير المصطلح؛ وما بين قوسين في المقابل («dot (sadaq)») صورة ثانية."""
    out = [[list(f), e] for f, e in json.loads(SRC.read_text(encoding="utf-8"))["groups"]]
    if GLOSS.exists():
        for ar, fr, _b in json.loads(GLOSS.read_text(encoding="utf-8"))["terms"]:
            base = re.sub(r"\s*\(([^()]*)\)", "", fr).strip()
            par = [x.strip() for x in re.findall(r"\(([^()]*)\)", fr) if not x.startswith("pl.")]
            forms = [f for f in dict.fromkeys(n2(x) for x in [base] + par) if f and (" " in f or (len(f) >= 4 and f not in AMBIG))]
            if forms:
                out.append([forms, ar])
    return out


def rows():
    acc = {}
    for forms, exp in groups():
        e = exp.strip()
        for f in forms:
            for k in variants(n2(f)):
                if len(k) < 2:
                    continue
                acc.setdefault(k, [])
                if e not in acc[k]:
                    acc[k].append(e)
    return sorted((k, " ".join(v)) for k, v in acc.items())


def sql():
    rs = rows()
    q = lambda s: "'" + s.replace("'", "''") + "'"
    vals = ",\n".join(f"  ({q(k)}, {q(v)})" for k, v in rs)
    return ("-- =========================================================================\n"
            "-- قانون تاهيرو v8.31 — معجم مرادفات بحث TAHIRO AI (يولّده tools/gen_syn.py من data/syn.json؛ لا يُحرَّر باليد)\n"
            f"-- {len(rs)} صورة. قابلة لإعادة التشغيل، وتُطبَّق بعد 20261228000000_qanoun_tahiro_v831.sql\n"
            "-- =========================================================================\n"
            "begin;\n"
            "delete from public.qt_syn;\n"
            f"insert into public.qt_syn (k, v) values\n{vals};\n"
            "commit;\n")


def main(argv):
    s = sql()
    if "--check" in argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != s:
            print(f"✗ {OUT.name} لا يطابق data/syn.json: شغّل python3 tools/gen_syn.py")
            return 1
        print(f"✓ معجم المرادفات: {len(rows())} صورة، والهجرة مطابقة")
        return 0
    OUT.write_text(s, encoding="utf-8")
    print(f"→ {OUT.relative_to(ROOT)}  ({len(rows())} صورة)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
