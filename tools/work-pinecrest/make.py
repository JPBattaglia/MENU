# The Pinecrest Diner menu on a computer and on a phone, for Our Work (assets/work/live/pinecrest-*.webp). The computer
# shows the menu as designed; the phone shows the same artwork's own pieces stacked in one column. Nothing is redrawn.
#   python3 tools/work-pinecrest/make.py      (needs Pillow)
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFilter
ROOT = Path(__file__).resolve().parents[2] / 'assets/work'
art = Image.open(ROOT / 'pinecrest-dinner-menu.webp').convert('RGB')
W, H = art.size
art.resize((1000, round(H * 1000 / W)), Image.LANCZOS).save(ROOT / 'live/pinecrest-desktop.webp', quality=84, method=6)
K = W / 693                      # the boxes below were measured on a 693-wide copy
PW = 780                         # phone picture width
def piece(box, width):
    c = art.crop(tuple(round(v * K) for v in box)); return c.resize((width, round(c.height * width / c.width)), Image.LANCZOS)
COL = PW / 322
parts = [(piece((4, 20, 656, 120), PW), 34), (piece((8, 128, 330, 440), PW), 20), (piece((336, 122, 658, 420), PW), 26),
         (piece((8, 466, 648, 560), PW), 30), (piece((8, 594, 261.5, 1192), round(253.5 * COL)), 24)]
photo = piece((263, 594, 691, 1290), PW)
total = sum(p.height + gap for p, gap in parts) + photo.height + 24
paper = art.crop((round(10 * K), round(1200 * K), round(250 * K), round(1290 * K)))
sheet = Image.new('RGB', (PW, total)); y = 0; row = 0
while y < total:
    x = 0; col = 0
    while x < PW:
        t = paper if col % 2 == 0 else ImageOps.mirror(paper)
        sheet.paste(t if row % 2 == 0 else ImageOps.flip(t), (x, y)); x += paper.width; col += 1
    y += paper.height; row += 1
y = 0
for p, gap in parts:
    y += gap; m = Image.new('L', p.size, 0); ImageDraw.Draw(m).rectangle((0 if p.width == PW else -20, 9, p.width - (0 if p.width == PW else 4), p.height - 9), fill=255)
    sheet.paste(p, (0, y), m.filter(ImageFilter.GaussianBlur(3))); y += p.height
sheet.paste(photo, (0, y + 24))
sheet.resize((390, round(total / 2)), Image.LANCZOS).save(ROOT / 'live/pinecrest-phone.webp', quality=86, method=6)
print(sheet.size)
