"""
Menggabungkan 4 gambar preview Fase 1 menjadi 1 Contact Sheet 2x2 berlabel rapi:
previews/contact_sheet_fase1.png
"""
import os
from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
PREVIEWS_DIR = os.path.join(PROJECT_ROOT, "previews")

PANELS = [
    ("preview_isometric_on.png", "1. ISOMETRIK PENUH (BAKED ON - 18 ALAT & 3 AC)"),
    ("preview_dapur_kulkas.png", "2. CLOSE-UP DAPUR & KULKAS 2 PINTU"),
    ("preview_meteran_mcb.png", "3. CLOSE-UP METERAN TOKEN PLN, KEYPAD & MCB"),
    ("preview_isometric_blackout.png", "4. ISOMETRIK BLACKOUT (BAKED OFF - MATI LAMPU)"),
]

def load_font(size=28):
    for path in [
        "C:/Windows/Fonts/segoeuib.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/calibrib.ttf",
    ]:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()

def main():
    imgs = []
    for fname, label in PANELS:
        p = os.path.join(PREVIEWS_DIR, fname)
        im = Image.open(p).convert("RGB")
        imgs.append((im, label))

    w, h = imgs[0][0].size
    pad = 16
    sheet = Image.new("RGB", (w * 2 + pad * 3, h * 2 + pad * 3), (18, 20, 26))
    draw = ImageDraw.Draw(sheet)
    font = load_font(26)

    positions = [
        (pad, pad),
        (w + pad * 2, pad),
        (pad, h + pad * 2),
        (w + pad * 2, h + pad * 2),
    ]

    for (im, label), (x, y) in zip(imgs, positions):
        sheet.paste(im, (x, y))
        # Pill label kontras tinggi di kiri atas tiap panel
        bbox = draw.textbbox((0, 0), label, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        draw.rounded_rectangle(
            [x + 14, y + 14, x + 14 + tw + 28, y + 14 + th + 18],
            radius=10,
            fill=(15, 18, 26),
            outline=(235, 195, 75),
            width=2,
        )
        draw.text((x + 28, y + 21), label, fill=(248, 250, 252), font=font)

    out_path = os.path.join(PREVIEWS_DIR, "contact_sheet_fase1.png")
    sheet.save(out_path, "PNG", optimize=True)
    print(f"[ContactSheet] Saved -> {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")

if __name__ == "__main__":
    main()
