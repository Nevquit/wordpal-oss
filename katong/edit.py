# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont, ImageFilter

src = r"c:\Users\hg\.trae-cn\attachments\c4fb45b9-8a05-4911-8494-51cc2c1f4fde_d23accc3-b254-4cba-96c6-09560bd862f6_frame_05_typing_1.jpg"
out = r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\frame_05_typing_wordpal_edited.jpg"

img = Image.open(src).convert("RGB")
W, H = img.size

# ---- 1. Cover the original "without" word by cloning clean lid from below ----
# word box (with margin): x 838..1142, y 1343..1492
cx0, cy0, cx1, cy1 = 838, 1343, 1142, 1492
cw, ch = cx1 - cx0, cy1 - cy0
# source patch: same x, shifted down on clean lid
sx0, sy0, sx1, sy1 = cx0, 1496, cx1, 1496 + ch
src_patch = img.crop((sx0, sy0, sx1, sy1))

# feathered mask so the patch blends into surrounding lid
mask = Image.new("L", (cw, ch), 0)
md = ImageDraw.Draw(mask)
md.rectangle((0, 0, cw, ch), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(14))
img.paste(src_patch, (cx0, cy0), mask)

# ---- 2. Draw "wordpal" white text with soft shadow ----
# target: fit roughly x 860..1128 (width ~268), vertical 1361..1475
target_w = 268
target_top = 1361
target_left = 862

font_candidates = [
    r"C:\Windows\Fonts\ARLRDBD.TTF",   # Arial Rounded MT Bold
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\trebucbd.ttf",
]
font = None
for fp in font_candidates:
    try:
        font = ImageFont.truetype(fp, 200)
        print("using font:", fp)
        break
    except Exception as e:
        print("skip", fp, e)

# find font size so text width ~ target_w
lo, hi = 60, 320
best = None
for _ in range(40):
    mid = (lo + hi) // 2
    f = ImageFont.truetype(font.path if hasattr(font, "path") else font_candidates[0], mid) if False else None
# simpler: re-load each candidate path with sizes
def load(size):
    for fp in font_candidates:
        try:
            return ImageFont.truetype(fp, size)
        except Exception:
            pass
    return ImageFont.load_default()

for _ in range(40):
    mid = (lo + hi) // 2
    f = load(mid)
    tmp = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    w, h = tmp.textsize("wordpal", font=f)
    if w < target_w:
        lo = mid
    else:
        hi = mid
    if hi - lo <= 1:
        break
chosen_size = lo
f = load(chosen_size)
w, h = f.getsize("wordpal")
print("chosen font size:", chosen_size, "text w,h:", w, h)

# draw on a transparent layer
layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
# shadow
sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
sd = ImageDraw.Draw(sh)
sd.text((target_left + 2, target_top + 3), "wordpal", font=f, fill=(60, 60, 60, 190))
sh = sh.filter(ImageFilter.GaussianBlur(2))
layer = Image.alpha_composite(layer, sh)
# white text
d = ImageDraw.Draw(layer)
d.text((target_left, target_top), "wordpal", font=f, fill=(255, 255, 255, 255))

img = Image.alpha_composite(img.convert("RGBA"), layer).convert("RGB")
img.save(out, quality=95)
print("saved:", out)

# preview crop
img.crop((540, 1320, 1290, 1560)).save(r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\edit_preview.png")
print("saved preview")
