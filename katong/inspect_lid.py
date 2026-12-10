import sys
print(sys.version)
from PIL import Image

src = r"c:\Users\hg\.trae-cn\attachments\c4fb45b9-8a05-4911-8494-51cc2c1f4fde_d23accc3-b254-4cba-96c6-09560bd862f6_frame_05_typing_1.jpg"
img = Image.open(src).convert("RGB")

boxes = [(600,1240,1280,1560),(600,1320,1280,1620)]
for i, box in enumerate(boxes):
    crop = img.crop(box)
    out = r"C:\Users\hg\Documents\Trae-CN\temp_20261203_02\lid_crop{}.png".format(i+3)
    crop.save(out)
    print("saved", i+3, box, crop.size)
