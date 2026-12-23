# Makes the round NStudio icons from the square logo dist\nstudio-profile.png:
#   dist\nstudio-icon.png         round logo with a clear background (inside the app)
#   dist\nstudio-icon-small.png   round camera for the small spots in the app (top bar, messages)
#   packaging\logo\icon-<n>.png   one picture per Windows icon size (exe, taskbar, Start menu, search)
# At 36 px and smaller the name can't be read, so those sizes show only the camera.
#   python packaging\logo\make_icons.py
import os
from PIL import Image, ImageDraw, ImageFilter
here = os.path.dirname(os.path.abspath(__file__)); dist = os.path.join(here, '..', '..', 'dist')
src = Image.open(os.path.join(dist, 'nstudio-profile.png')).convert('RGB'); W = src.width
S = 2048; CYAN = (40, 190, 255, 255)

def cut(im, ring):
    d = ImageDraw.Draw(im); d.ellipse((4, 4, S - 4, S - 4), outline=CYAN, width=int(S * ring))
    m = Image.new('L', (S, S), 0); ImageDraw.Draw(m).ellipse((4, 4, S - 4, S - 4), fill=255); im.putalpha(m)
    return im

def full(r=.465, ring=.018):
    c = (.5, .495); return cut(src.crop(tuple(int(v * W) for v in (c[0] - r, c[1] - r, c[0] + r, c[1] + r))).resize((S, S), 3).convert('RGBA'), ring)

def camera(ring):
    im = Image.new('RGBA', (S, S), (3, 14, 40, 255))
    g = Image.new('RGBA', (S, S), (0, 0, 0, 0)); ImageDraw.Draw(g).ellipse((350, 350, 1700, 1700), fill=(0, 110, 255, 210))
    im.alpha_composite(g.filter(ImageFilter.GaussianBlur(260)))
    d = ImageDraw.Draw(im); white = (240, 250, 255, 255); dark = (4, 18, 48, 255)
    d.rounded_rectangle((390, 610, 1290, 1440), 170, fill=white)
    d.polygon([(1370, 940), (1690, 700), (1690, 1350), (1370, 1110)], fill=white)
    d.polygon([(690, 800), (690, 1250), (1070, 1025)], fill=(0, 140, 255, 255))
    return cut(im, ring)

full().resize((512, 512), 1).save(os.path.join(dist, 'nstudio-icon.png'), optimize=True)
camera(.05).resize((128, 128), 1).save(os.path.join(dist, 'nstudio-icon-small.png'), optimize=True)
for n in (16, 20, 24, 30, 32, 36, 40, 48, 64, 128, 256):
    im = camera(.06) if n <= 36 else full(ring=.03 if n < 100 else .018)
    im.resize((n, n), 1).save(os.path.join(here, 'icon-%d.png' % n), optimize=True)
