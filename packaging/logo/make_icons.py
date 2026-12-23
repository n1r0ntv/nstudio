# Makes the round NStudio icons from the square logo dist\nstudio-profile.png:
#   dist\nstudio-icon.png         round logo with a clear background
#   dist\nstudio-icon-small.png   the same for the small spots in the app (top bar, messages)
#   packaging\logo\icon-<n>.png   one picture per Windows icon size (exe, taskbar, Start menu, search)
# Every size is the full logo. Small sizes are cropped closer and sharpened so it stays readable.
#   python packaging\logo\make_icons.py
import os
from PIL import Image, ImageDraw, ImageFilter
here = os.path.dirname(os.path.abspath(__file__)); dist = os.path.join(here, '..', '..', 'dist')
src = Image.open(os.path.join(dist, 'nstudio-profile.png')).convert('RGB'); W = src.width
S = 2048; CYAN = (40, 190, 255, 255)

def logo(n, r, ring, sharp=0):
    box = tuple(int(v * W) for v in (.5 - r, .495 - r, .5 + r, .495 + r))
    im = src.crop(box).resize((n, n), 1)
    if sharp: im = im.filter(ImageFilter.UnsharpMask(.7, sharp, 0))
    big = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(big)
    d.ellipse((4, 4, S - 4, S - 4), outline=CYAN, width=int(S * ring))
    m = Image.new('L', (S, S), 0); ImageDraw.Draw(m).ellipse((4, 4, S - 4, S - 4), fill=255)
    im = im.convert('RGBA'); im.alpha_composite(big.resize((n, n), 1)); im.putalpha(m.resize((n, n), 1))
    return im

logo(512, .465, .018).save(os.path.join(dist, 'nstudio-icon.png'), optimize=True)
logo(96, .43, .02, 60).save(os.path.join(dist, 'nstudio-icon-small.png'), optimize=True)
for n in (16, 20, 24, 30, 32, 36, 40, 48, 64, 128, 256):
    small = n <= 64
    logo(n, .42 if small else .465, .03 if small else .018, 90 if small else 0).save(os.path.join(here, 'icon-%d.png' % n), optimize=True)