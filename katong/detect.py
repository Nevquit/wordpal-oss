# -*- coding: utf-8 -*-
from PIL import Image

src = r"c:\Users\hg\.trae-cn\attachments\c4fb45b9-8a05-4911-8494-51cc2c1f4fde_d23accc3-b254-4cba-96c6-09560bd862f6_frame_05_typing_1.jpg"
img = Image.open(src).convert("RGB")
# show region: word area + below it, to confirm clean lid source
crop = img.crop((540, 1330, 1160, 1650))
crop.save(r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\lid_word_below.png")
print("saved", crop.size)
