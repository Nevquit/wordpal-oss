# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont, ImageFilter

src = r"c:\Users\hg\.trae-cn\attachments\c4fb45b9-8a05-4911-8494-51cc2c1f4fde_d23accc3-b254-4cba-96c6-09560bd862f6_frame_05_typing_1.jpg"
out = r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\frame_05_typing_wordpal_edited.jpg"

img = Image.open(src).convert("RGB")
W, H = img.size
px = img.load()

# ---- 1. Cover original "without" with a lid-gradient fill ----
# word box (margin around detected word 856..1128 / 1361..1475), keep right edge away from check (x>=1143)
x0, y0, x1, y1 = 840, 1346, 1132, 1490
cw, ch = x1 - x0, y1 - y0

# sample clean-lid colors just outside the four corners
TL = px[808, 1326]
TR = px[1152, 1318]   # above the green check
BL = px[808, 1504]
BR = px[1200, 1522]   # below the green check
print("corner colors TL TR BL BR:", TL, TR, BL, BR)

fill = Image.new("RGB", (cw, ch))
fpx = fill.load()
for j in range(ch):
    v = j / (ch - 1.0)
    for i in range(cw):
        u = i / (cw - 1.0)
        tr = TL[0] * (1 - u) + TR[0] * u
        tg = TL[1] * (1 - u) + TR[1] * u
        tb = TL[2] * (1 - u) + TR[2] * u
        br = BL[0] * (1 - u) + BR[0] * u
        bg = BL[1] * (1 - u) + BR[1] * u
        bb = BL[2] * (1 - u) + BR[2] * u
        fpx[i, j] = (int(tr * (1 - v) + br * v),
                     int(tg * (1 - v) + bg * v),
                     int(tb * (1 - v) + bb * v))

# feathered mask; keep right side from bleeding into the check
mask = Image.new("L", (cw, ch), 0)
ImageDraw.Draw(mask).rectangle((0, 0, cw, ch), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(9))
img.paste(fill, (x0, y0), mask)

# ---- 2. Draw "wordpal" tall to match original proportions ----
font_paths = [
    r"C:\Windows\Fonts\ARLRDBD.TTF",
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
]
def load(size):
    for fp in font_paths:
        try:
            return ImageFont.truetype(fp, size)
        except Exception:
            pass
    return ImageFont.load_default()

f_hi = load(170)
canvas = (1000, 420)
layer = Image.new("RGBA", canvas, (0, 0, 0, 0))
# soft shadow
sh = Image.new("RGBA", canvas, (0, 0, 0, 0))
ImageDraw.Draw(sh).text((5, 6), "wordpal", font=f_hi, fill=(50, 50, 50, 195))
sh = sh.filter(ImageFilter.GaussianBlur(3))
layer = Image.alpha_composite(layer, sh)
ImageDraw.Draw(layer).text((0, 0), "wordpal", font=f_hi, fill=(255, 255, 255, 255))

bbox = layer.getbbox()
layer = layer.crop(bbox)
print("rendered bbox:", bbox, "size:", layer.size)

# resize to target box: width 264, height 110 (match original 272x114 aspect)
tw, th = 264, 110
layer = layer.resize((tw, th), Image.LANCZOS)

# paste onto image at target position
left, top = 860, 1362
img.paste(layer, (left, top), layer)

img.save(out, quality=95)
print("saved:", out)
img.crop((520, 1310, 1300, 1560)).save(r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\edit_preview2.png")
print("saved preview")
