# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont, ImageFilter

src = r"c:\Users\hg\.trae-cn\attachments\c4fb45b9-8a05-4911-8494-51cc2c1f4fde_d23accc3-b254-4cba-96c6-09560bd862f6_frame_05_typing_1.jpg"
out = r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\frame_05_typing_wordpal_edited.jpg"

img = Image.open(src).convert("RGB")
px = img.load()

def avg(box):
    x0, y0, x1, y1 = box
    rs = gs = bs = n = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b = px[x, y]
            rs += r; gs += g; bs += b; n += 1
    return (rs // n, gs // n, bs // n)

top_strip = (880, 1320, 1110, 1342)
bot_strip = (880, 1494, 1110, 1516)
top_c = avg(top_strip)
bot_c = avg(bot_strip)
print("top avg:", top_c, "bot avg:", bot_c)

# cover box around original word, right edge kept clear of green check (>=1143)
x0, y0, x1, y1 = 850, 1344, 1130, 1490
cw, ch = x1 - x0, y1 - y0
fill = Image.new("RGB", (cw, ch))
fpx = fill.load()
for j in range(ch):
    v = j / (ch - 1.0)
    r = int(top_c[0] * (1 - v) + bot_c[0] * v)
    g = int(top_c[1] * (1 - v) + bot_c[1] * v)
    b = int(top_c[2] * (1 - v) + bot_c[2] * v)
    for i in range(cw):
        fpx[i, j] = (r, g, b)

mask = Image.new("L", (cw, ch), 0)
ImageDraw.Draw(mask).rectangle((0, 0, cw, ch), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(10))
img.paste(fill, (x0, y0), mask)

# ---- draw "wordpal" ----
font_paths = [r"C:\Windows\Fonts\ARLRDBD.TTF", r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf"]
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
sh = Image.new("RGBA", canvas, (0, 0, 0, 0))
ImageDraw.Draw(sh).text((5, 6), "wordpal", font=f_hi, fill=(50, 50, 50, 195))
sh = sh.filter(ImageFilter.GaussianBlur(3))
layer = Image.alpha_composite(layer, sh)
ImageDraw.Draw(layer).text((0, 0), "wordpal", font=f_hi, fill=(255, 255, 255, 255))
bbox = layer.getbbox()
layer = layer.crop(bbox)
layer = layer.resize((264, 110), Image.LANCZOS)
img.paste(layer, (860, 1362), layer)

img.save(out, quality=95)
print("saved:", out)
img.crop((520, 1310, 1300, 1560)).save(r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\edit_preview3.png")
print("saved preview")
