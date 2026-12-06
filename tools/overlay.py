"""Overlay a calibrated reference drawing / near-orthographic photo on an ORTHOGRAPHIC render of the model (made with ARMORLAB.inspect ortho views).
usage (run with  python -I):
  python -I tools/overlay.py --render shots/side.png --bp reference/hull/blueprints/side.png --out shots/side_overlay.png \
      --view left --target 0,1.7,1.2 --orthoH 2.9 --bp-view right --bp-ppm 118.5 --bp-origin 611,420 [--mode edge|blend|sbs] [--bp-alpha 0.5]

--render     PNG made by tools/shot.mjs with ortho:true (the same --view / --target / --orthoH values used in ARMORLAB.inspect)
--view       left|right|front|rear|top      (left = camera on the vehicle's left, nose pointing to the LEFT of the picture; right = nose to the RIGHT;
                                              top = nose UP when az=180 is used, the standard 'top' of tools/views_std.json)
--target     x,y,z  world-space camera target used for the render (note: world y = hull y + 0.12 because the tank stands on the turntable)
--orthoH     orthographic half-height in metres used for the render
--bp         the reference image;  --bp-view  what view it shows (same names as --view);  --bp-ppm  pixels per metre of the reference;
--bp-origin  pixel (x,y) in the reference image that corresponds to the hull-frame origin of that view:
             side views: (z=0 hull mid-length, y=0 ground);  top view: (x=0 centre line, z=0);  front/rear: (x=0 centre line, y=0 ground)
modes: edge  = model in grey, reference edges in red (best for line drawings)
       blend = 50/50 alpha blend      sbs = model | reference side by side after resampling to the same grid
Reference pixels are resampled into the render's pixel grid, so any difference you see is a real dimensional difference
(1 px = 1/ppm_render m, ppm_render = render height / (2*orthoH)).
"""
import argparse, sys
import numpy as np
from PIL import Image, ImageFilter

AX = {  # view -> (horizontal axis idx, sign when moving right on screen, vertical axis idx, sign when moving DOWN on screen)
    'left': (2, -1, 1, -1), 'right': (2, +1, 1, -1), 'front': (0, +1, 1, -1), 'rear': (0, -1, 1, -1), 'top': (0, -1, 2, -1)}

ap = argparse.ArgumentParser()
ap.add_argument('--render', required=True); ap.add_argument('--bp', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--view', required=True); ap.add_argument('--target', required=True); ap.add_argument('--orthoH', type=float, required=True)
ap.add_argument('--bp-view', required=True); ap.add_argument('--bp-ppm', type=float, required=True); ap.add_argument('--bp-origin', required=True)
ap.add_argument('--mode', default='edge'); ap.add_argument('--bp-alpha', type=float, default=0.5)
a = ap.parse_args()

R = Image.open(a.render).convert('RGB'); W, H = R.size
tx, ty, tz = [float(v) for v in a.target.split(',')]; target = np.array([tx, ty - 0.12, tz])      # hull-frame target
ppm_r = H / (2 * a.orthoH)
hr, shr, vr, svr = AX[a.view]; hb, shb, vb, svb = AX[a.bp_view]
if (hr, vr) != (hb, vb):
    sys.exit('render view %s and reference view %s show different world axes - cannot overlay' % (a.view, a.bp_view))
ox, oy = [float(v) for v in a.bp_origin.split(',')]
B = Image.open(a.bp).convert('RGB')
# affine: output pixel (px,py) -> reference pixel
#   hull[h] = target[h] + shr*(px-W/2)/ppm_r ;  hull[v] = target[v] + svr*(py-H/2)/ppm_r        (svr = -1 for 'down' = decreasing y)
#   bp_px = ox + shb*hull[h]*ppm_b ;            bp_py = oy + svb*hull[v]*ppm_b
pb = a.bp_ppm
c0 = ox + shb * (target[hr] - shr * (W / 2) / ppm_r) * pb;  a0 = shb * shr / ppm_r * pb
f0 = oy + svb * (target[vr] - svr * (H / 2) / ppm_r) * pb;  e0 = svb * svr / ppm_r * pb
Bs = B.transform((W, H), Image.AFFINE, (a0, 0, c0, 0, e0, f0), resample=Image.BILINEAR, fillcolor=(255, 0, 255))
if a.mode == 'sbs':
    out = Image.new('RGB', (W * 2, H)); out.paste(R, (0, 0)); out.paste(Bs, (W, 0))
elif a.mode == 'blend':
    out = Image.blend(R, Bs, a.bp_alpha)
else:
    g = np.asarray(Bs.convert('L'), dtype=np.float32)
    gx = np.abs(np.diff(g, axis=1, prepend=g[:, :1])); gy = np.abs(np.diff(g, axis=0, prepend=g[:1, :]))
    mag = gx + gy; edge = mag > max(24.0, np.percentile(mag, 90))
    edge = np.asarray(Image.fromarray((edge * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))) > 0
    base = np.asarray(R.convert('L'), dtype=np.float32)[..., None].repeat(3, 2) * 0.75
    outa = base.copy(); outa[edge] = (255, 40, 40)
    out = Image.fromarray(outa.clip(0, 255).astype(np.uint8))
out.save(a.out); print('wrote', a.out, 'render ppm = %.2f px/m' % ppm_r)
