from PIL import Image, ImageDraw
import os

os.makedirs("icons", exist_ok=True)


def make(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = max(2, size // 5)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=r, fill=(124, 58, 237, 255))
    pad = max(2, size // 5)
    d.line((pad, size - pad, size - pad, pad), fill=(255, 255, 255, 255), width=max(1, size // 10))
    d.ellipse((size // 2, size // 2 - size // 10, size // 2 + size // 10, size // 2 + size // 10),
              fill=(255, 255, 255, 255))
    img.save(f"icons/icon{size}.png")


for s in (128, 48, 16):
    make(s)
