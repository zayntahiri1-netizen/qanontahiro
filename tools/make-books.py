#!/usr/bin/env python3
# =========================================================================
# قانون تاهيرو — أغلفة الفروع (v8.9): كتاب لكل فرع من الصورة التي أرسلها المؤلف (عشرة كتب مفرَّغة الخلفية، صفّان في خمسة)،
# يُقصّ كل كتاب بإطار واحد ثابت، وتُشتق أربعة ألوان إضافية بتدوير لون الجلد وحده (الزخارف الذهبية لا تُمسّ)، فيصير لكل فرع
# من الفروع الثلاثة عشر كتابه بلون قريب من لونه في التطبيق. والمخرجات WebP صغيرة تُلتزم في المستودع (resources/books)،
# والكتابة على الغلاف (اسم الفرع بلغة الواجهة) نصٌّ في التطبيق نفسه فوق الميزان، لا في الصورة.
#
# التشغيل (مرة واحدة، أو حين تتغير الصورة):  python3 tools/make-books.py <صورة الكتب.png> [مجلد المخرجات]
# يحتاج Pillow وnumpy.
# =========================================================================
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "resources" / "books"
W, H = 190, 318                     # إطار القصّ الواحد لكل كتاب (مع شريط العلامة في أسفله)
# أعلى يسار كل كتاب في الصورة (1152×864): الصف الأول ثم الثاني
TOPS = {"red": (53, 89), "green": (267, 88), "blue": (481, 88), "navy": (696, 89), "burgundy": (911, 89),
        "green2": (53, 472), "purple": (267, 472), "orange": (481, 472), "teal": (696, 472), "brown": (910, 472)}
# الفرع ← (الكتاب المصدر، تدوير لون الجلد بالدرجات، معامل التشبع، معامل الإضاءة)
BOOKS = {
    "constitutional": ("red", 0, 1, 1),        # 350
    "criminal":       ("burgundy", 0, 1, 1),   # 8
    "criminal_proc":  ("purple", 0, 1, 1),     # 320
    "administrative": ("navy", 0, 1, 1),       # 225
    "companies":      ("blue", 0, 1, 1),       # 210
    "obligations":    ("teal", 0, 1, 1),       # 197
    "local_gov":      ("green", 0, 1, 1),      # 145
    "labour":         ("orange", 0, 1, 1),     # 28
    "commercial":     ("brown", 0, 1, 1),      # 43
    "judicial_org":   ("purple", -50, 1.08, 1.05),   # 262: بنفسجي
    "family":         ("red", -22, 0.82, 1.10),      # 330: وردي داكن
    "civil_proc":     ("green2", 44, 1.18, 1.30),    # 172: يشمي فاتح (يتميز عن أخضر الجماعات الترابية)
    "real_estate":    ("green", -70, 0.78, 0.92),    # 90: زيتوني
}


def rgb2hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rm, gm = m & (mx == r), m & (mx == g) & (mx != r)
    bm = m & ~rm & ~gm
    h[rm] = ((g - b)[rm] / d[rm]) % 6
    h[gm] = (b - r)[gm] / d[gm] + 2
    h[bm] = (r - g)[bm] / d[bm] + 4
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h * 60, s, mx


def hsv2rgb(h, s, v):
    h = (h % 360) / 60
    i = np.floor(h).astype(int) % 6
    f = h - np.floor(h)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    out = np.zeros(h.shape + (3,))
    for k, (x, y, z) in enumerate([(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)]):
        sel = i == k
        out[sel, 0], out[sel, 1], out[sel, 2] = x[sel], y[sel], z[sel]
    return out


def leather_hue(px):
    reg = px[100:145, 75:150, :3].reshape(-1, 3)
    h, s, v = rgb2hsv(reg)
    return float(np.degrees(np.angle(np.mean(np.exp(1j * np.radians(h))))) % 360)


def recolor(px, shift, ks, kv):
    if not shift and ks == 1 and kv == 1:
        return px
    rgb, al = px[..., :3], px[..., 3:]
    h, s, v = rgb2hsv(rgb)
    h0 = leather_hue(px)
    dh = (h - h0 + 180) % 360 - 180
    # وزن الجلد: قريب من لونه (±40°) ومشبَّع قليلاً؛ والذهب (45° تقريباً) وورق الصفحات (غير مشبَّع) يبقيان كما هما
    w = np.clip(1 - (np.abs(dh) / 40) ** 2, 0, 1) * np.clip((s - 0.10) / 0.15, 0, 1)
    h2 = h + shift * w
    s2 = np.clip(s * (1 + (ks - 1) * w), 0, 1)
    v2 = np.clip(v * (1 + (kv - 1) * w), 0, 1)
    return np.concatenate([hsv2rgb(h2, s2, v2), al], -1)


def main():
    if len(sys.argv) < 2:
        sys.exit("الاستعمال: python3 tools/make-books.py <صورة الكتب.png> [مجلد المخرجات]")
    src = Image.open(sys.argv[1]).convert("RGBA")
    if src.size != (1152, 864):
        sys.exit(f"✗ يُنتظر مقاس 1152×864 (الصورة كما أُرسلت)، والموجود {src.size}")
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for branch, (book, shift, ks, kv) in BOOKS.items():
        x, y = TOPS[book]
        px = np.asarray(src.crop((x, y, x + W, y + H))).astype(float) / 255
        if px[..., 3].mean() < 0.3:
            sys.exit(f"✗ {branch}: الإطار لا يحيط بكتاب (الشفافية {px[..., 3].mean():.2f})")
        out = recolor(px, shift, ks, kv)
        im = Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
        f = OUT / f"{branch}.webp"
        im.save(f, "WEBP", quality=86, method=6, alpha_quality=90)
        total += f.stat().st_size
        print(f"  ✓ {f.name}: {book}{f' ({shift:+d}°)' if shift else ''} · {f.stat().st_size // 1024} ك.ب")
    print(f"✓ {len(BOOKS)} غلافاً في {OUT} ({total // 1024} ك.ب)")


if __name__ == "__main__":
    main()
