# python3 scripts/icons.py, whenever logo.png changes. needs pillow
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
logo = Image.open(ROOT / "scripts/logo.png").convert("L")
left, top, right, bottom = logo.point(lambda p: 255 if p > 128 else 0).getbbox()


def icon(size, fill):
    # the original has a lot of black around it, which turns into a smudge at 16 px
    side = max(right - left, bottom - top) / fill
    x, y = (left + right - side) / 2, (top + bottom - side) / 2
    big = size * 4 if size < 256 else size
    mark = logo.resize((big, big), Image.LANCZOS, box=(x, y, x + side, y + side))
    tile = Image.merge("RGB", (mark, mark, mark)).convert("RGBA")
    mask = Image.new("L", (big * 2, big * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big * 2 - 1, big * 2 - 1), radius=big * 2 * 0.2, fill=255)
    tile.putalpha(mask.resize((big, big), Image.LANCZOS))
    return tile.resize((size, size), Image.LANCZOS)


sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
images = [icon(s, 0.84 if s <= 48 else 0.74) for s in sizes]
images[-1].save(ROOT / "app/icons/icon.ico", sizes=[(s, s) for s in sizes], append_images=images[:-1])
icon(128, 0.74).save(ROOT / "app/icons/profile.png", optimize=True)
icon(128, 0.84).save(ROOT / "ui/assets/app-icon.png", optimize=True)
