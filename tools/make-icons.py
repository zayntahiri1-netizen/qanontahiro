#!/usr/bin/env python3
# =========================================================================
# قانون تاهيرو — أيقونات الواجهة الصغيرة (v8.9) من لوحات الأيقونات التي أرسلها المؤلف (رسوم على خلفية سوداء).
# تُقصّ كل أيقونة بمكوّنها المتصل (لا بمستطيل، فلا يدخل شيء من جارتها)، وتُزال الخلفية السوداء بحافة ناعمة
# (تُستردّ ألوان الحافة من مزجها بالأسود، فلا هالة داكنة)، ثم تُوضع في مربع 96×96 شفاف وتُحفظ WebP صغيرة في
# resources/icons. تُستعمل في: أدوات الردهة، وبطاقات الامتحان والمراجعة والمختلط في شريط الفروع، ولوح أدوات TAHIRO AI.
#
# لا تُستعمل اللوحة التي فيها شعار المملكة والعلم وعبارة «المملكة المغربية» وبناية محكمة النقض: سياسة Google Play
# تمنع ما يوحي بصلة رسمية بجهة حكومية في تطبيق غير حكومي. وما مسحه المؤلف بالأبيض في اللوحات يُتخطّى.
#
# التشغيل:  python3 tools/make-icons.py <مجلد اللوحات> [مجلد المخرجات]
# اللوحات بأسمائها كما أُرسلت (1024×1024): انظر SHEETS. يحتاج Pillow وnumpy وscipy.
# =========================================================================
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SHEETS = {"s1": "1e254b77-image.jpg", "s2": "895ba791-image.jpg", "s3": "f9b019e8-image.jpg"}
SIZE = 96
# الاسم ← (اللوحة، نقطة داخل الأيقونة بإحداثيات اللوحة)، ومكانه في التطبيق
ICONS = {
    # أدوات الردهة
    "papers":      ("s3", (369, 819)),   # امتحان مخصص
    "torch":       ("s3", (650, 929)),   # تحدي الدقيقة
    "books":       ("s3", (348, 283)),   # المكتبة
    "lawbook":     ("s2", (291, 445)),   # النصوص القانونية
    "shield":      ("s3", (231, 578)),   # التحدي (المبارزة)
    "ribbonbook":  ("s3", (231, 819)),   # المحفوظة
    "quill":       ("s2", (435, 443)),   # ملاحظاتي
    # بطاقات شريط الفروع
    "gavel":       ("s3", (503, 828)),   # وضع الامتحان
    "justicebook": ("s2", (582, 274)),   # مراجعة الأخطاء
    "scales":      ("s3", (347, 120)),   # أسئلة من كل الفروع
    # لوح أدوات TAHIRO AI
    "docs":        ("s3", (511, 435)),   # اطلب تمارين
    "paragraph":   ("s3", (653, 577)),   # اسأل
    "decree":      ("s2", (750, 279)),   # رادار المستجدات
    "scroll":      ("s3", (931, 289)),   # خريطة ذهنية
    "notebook":    ("s1", (732, 185)),   # دفتر أخطائي
    "stampdoc":    ("s1", (400, 844)),   # صوّر سؤالاً
    "briefcase":   ("s3", (90, 819)),    # نازلة
    "reading":     ("s1", (179, 295)),   # اشرح مادة
    "balance":     ("s3", (511, 123)),   # قارن
    "quillscroll": ("s3", (340, 433)),   # موضوع
    "gavel2":      ("s3", (666, 135)),   # نازلة تدريبية
    "bundle":      ("s2", (924, 776)),   # بطاقات
    "lectern":     ("s3", (370, 703)),   # الشفوي
    "certificate": ("s1", (732, 731)),   # خطتي
}


def extract(a, pt):
    """الأيقونة التي تحوي النقطة: قناعها، ثم شفافية بحافة ناعمة وألوان حافة مستردّة، مقصوصةً على حدودها."""
    v = a.max(-1)
    fg = v > 26
    lab, _ = ndimage.label(ndimage.binary_dilation(fg, iterations=4))
    x, y = pt
    k = lab[y, x]
    if not k:                                     # النقطة في فجوة: أقرب مكوّن في 40 بكسلاً
        ys, xs = np.nonzero(lab[max(0, y - 40):y + 40, max(0, x - 40):x + 40])
        if not len(ys):
            raise SystemExit(f"✗ لا أيقونة قرب {pt}")
        i = np.argmin((ys - min(40, y)) ** 2 + (xs - min(40, x)) ** 2)
        k = lab[max(0, y - 40) + ys[i], max(0, x - 40) + xs[i]]
    comp = lab == k
    white = (a.min(-1) > 246) & comp
    if white.sum() > 0.08 * comp.sum():
        raise SystemExit(f"✗ الأيقونة عند {pt} تغطيها بقعة بيضاء (ممسوحة)")
    # تُملأ الثقوب الداخلية (تفاصيل داكنة في الرسم) إلا الفجوات السوداء الكبيرة (بين سلاسل الميزان وكفتيه مثلاً): تبقى شفافة
    body = fg & comp
    holes, nh = ndimage.label(ndimage.binary_fill_holes(body) & ~body)
    solid = body.copy()
    for i, sl in enumerate(ndimage.find_objects(holes), 1):
        if sl is None:
            continue
        h = holes[sl] == i
        if h.sum() < 60 or v[sl][h].mean() > 24:
            solid[sl] |= h
    solid = ndimage.binary_opening(solid, iterations=1) | (solid & (v > 60))
    inner = ndimage.binary_erosion(solid, iterations=2)
    band = ndimage.binary_dilation(solid, iterations=2) & ~inner
    rgb = a.astype(float) / 255
    alpha = np.zeros(v.shape)
    alpha[inner] = 1
    # الحافة: الشفافية من شدة الضوء (اللون مزيج بالأسود)، ثم يُستردّ اللون بقسمته عليها
    ab = np.clip((v.astype(float) - 14) / 70, 0, 1)
    alpha[band] = ab[band]
    alpha = np.maximum(alpha, ndimage.gaussian_filter(alpha, 0.6) * (alpha > 0))
    col = rgb.copy()
    nz = band & (alpha > 0.02)
    col[nz] = np.clip(rgb[nz] / alpha[nz, None], 0, 1)
    ys, xs = np.nonzero(alpha > 0.02)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    out = np.dstack([col, alpha])[y0:y1, x0:x1]
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8), "RGBA")


def fit(im):
    s = (SIZE - 4) / max(im.size)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    c = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    c.alpha_composite(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    return c


def main():
    if len(sys.argv) < 2:
        sys.exit("الاستعمال: python3 tools/make-icons.py <مجلد اللوحات> [مجلد المخرجات]")
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "resources" / "icons"
    out.mkdir(parents=True, exist_ok=True)
    sheets = {}
    for tag, name in SHEETS.items():
        f = src / name
        if not f.exists():
            sys.exit(f"✗ اللوحة غير موجودة: {f}")
        im = Image.open(f).convert("RGB")
        if im.size != (1024, 1024):
            sys.exit(f"✗ {name}: يُنتظر 1024×1024")
        sheets[tag] = np.asarray(im)
    total = 0
    for name, (tag, pt) in ICONS.items():
        im = fit(extract(sheets[tag], pt))
        f = out / f"{name}.webp"
        im.save(f, "WEBP", quality=88, method=6, alpha_quality=92)
        total += f.stat().st_size
    print(f"✓ {len(ICONS)} أيقونة في {out} ({total // 1024} ك.ب)")


if __name__ == "__main__":
    main()
