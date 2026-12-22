#!/usr/bin/env python3
"""Vẽ icon StudyApp theo concept sổ tay kỹ sư: giấy kẻ ô, mực đen, điểm đỏ.
Chạy: python3 make-icon.py  -> assets/icon.png (512) + assets/icon.ico (đa cỡ)
Không dùng asset có bản quyền nào; hình vẽ hoàn toàn bằng code."""
from PIL import Image, ImageDraw
import os

S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# Tờ giấy bo góc, nền trắng ngà, viền mực đen
d.rounded_rectangle([28, 28, S - 28, S - 28], radius=64,
                    fill=(247, 245, 239, 255), outline=(20, 20, 20, 255), width=14)
# Lưới ô mờ
grid = (205, 202, 192, 255)
for x in range(92, S - 40, 56):
    d.line([(x, 44), (x, S - 44)], fill=grid, width=3)
for y in range(92, S - 40, 56):
    d.line([(44, y), (S - 44, y)], fill=grid, width=3)
# Lề đỏ dọc kiểu sổ tay
d.line([(128, 44), (128, S - 44)], fill=(200, 40, 40, 255), width=8)
# Lỗ xoắn sổ bên trái
for y in (120, 212, 304, 396):
    d.ellipse([58, y - 17, 92, y + 17], fill=(247, 245, 239, 255),
              outline=(20, 20, 20, 255), width=9)
# Dòng chữ mực đen (gạch tay)
ink = (20, 20, 20, 255)
for y, x2 in ((150, 400), (222, 440), (294, 352)):
    d.line([(168, y), (x2, y)], fill=ink, width=26)
# Dấu tick đỏ bút sửa bài
d.line([(176, 392), (248, 452)], fill=(200, 40, 40, 255), width=34)
d.line([(248, 452), (420, 330)], fill=(200, 40, 40, 255), width=34)

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
os.makedirs(out, exist_ok=True)
img.save(os.path.join(out, "icon.png"))
img.save(os.path.join(out, "icon.ico"),
         sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("icon.png + icon.ico ->", out)
