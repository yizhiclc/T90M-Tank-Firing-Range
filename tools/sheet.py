"""Contact sheet: tile several images (reference photos and renders) into ONE image so they can be compared in a single `Read`.
usage (run with  python -I):
  python -I tools/sheet.py out.jpg [--cols 2] [--cell 800x500] [--fit contain|cover] img1[::label] img2[::label] ...
Each cell keeps the picture's aspect ratio (letter-boxed in dark grey for 'contain', cropped for 'cover') and gets a small label strip on top.
The label separator is a DOUBLE colon (single colons occur in Windows paths).  Typical use: a reference photo next to your render of the same angle:
  python -I tools/sheet.py team/hull/shots/cmp_front.jpg --cols 2 reference/hull/img/front_01.jpg::photo team/hull/shots/std_fl.png::model
"""
import sys
from PIL import Image, ImageDraw

args = sys.argv[1:]
if not args: sys.exit(__doc__)
out = args.pop(0); cols = 2; cw, ch = 800, 500; fit = 'contain'; items = []
while args:
    a = args.pop(0)
    if a == '--cols': cols = int(args.pop(0))
    elif a == '--cell': cw, ch = [int(v) for v in args.pop(0).lower().split('x')]
    elif a == '--fit': fit = args.pop(0)
    else: items.append(a)
rows = (len(items) + cols - 1) // cols; strip = 22
sheet = Image.new('RGB', (cols * cw, rows * (ch + strip)), (38, 40, 44)); d = ImageDraw.Draw(sheet)
for i, it in enumerate(items):
    path, _, label = it.partition('::')
    try: im = Image.open(path).convert('RGB')
    except Exception as e: print('cannot open', path, e); continue
    r, c = divmod(i, cols); x0, y0 = c * cw, r * (ch + strip)
    s = min(cw / im.width, ch / im.height) if fit == 'contain' else max(cw / im.width, ch / im.height)
    im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    if fit == 'cover': im = im.crop(((im.width - cw) // 2, (im.height - ch) // 2, (im.width - cw) // 2 + cw, (im.height - ch) // 2 + ch))
    sheet.paste(im, (x0 + (cw - im.width) // 2, y0 + strip + (ch - im.height) // 2))
    d.text((x0 + 6, y0 + 5), (label or path.replace('\\', '/').split('/')[-1])[:90], fill=(255, 210, 120))
sheet.save(out, quality=90); print('wrote', out, sheet.size)
