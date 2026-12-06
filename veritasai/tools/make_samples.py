"""Builds the VeritasAI sample suite (public/samples).

AUTHENTIC samples are unmodified real captures (public-domain / permissively
licensed test media shipped with scikit-image, scikit-learn, imageio and
python_speech_features).
SYNTHETIC samples are *fixtures*: they are produced procedurally here and carry
the artefact families that generators are known to leave (VAE latent-grid
periodicity, transposed-convolution checkerboards, missing sensor noise,
plastic skin, temporal flicker, vocoder band-limiting...). They are NOT outputs
of Midjourney/SD/Sora etc. and the UI labels them as fixtures.
Usage: python tools/make_samples.py <dl_dir>   (dl_dir holds cockatoo.mp4, ex.wav)
"""
import sys, os, shutil, subprocess, wave
import numpy as np
from PIL import Image, PngImagePlugin
from scipy import ndimage as ndi, signal
import skimage, sklearn.datasets

dl = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'samples')
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)
sk = os.path.join(os.path.dirname(skimage.__file__), 'data')
skl = os.path.join(os.path.dirname(sklearn.datasets.__file__), 'images')

# ---------------- authentic ----------------
astro = Image.open(os.path.join(sk, 'astronaut.png')).convert('RGB')
astro.save(f'{out}/real-portrait.jpg', quality=92)
shutil.copy(f'{skl}/china.jpg', f'{out}/real-temple.jpg')
shutil.copy(f'{skl}/flower.jpg', f'{out}/real-flower.jpg')
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', '2', '-t', '6', '-i', f'{dl}/cockatoo.mp4',
                '-vf', 'scale=640:360', '-c:v', 'libvpx-vp9', '-b:v', '900k', '-deadline', 'good', '-cpu-used', '4',
                '-c:a', 'libopus', '-b:a', '64k', f'{out}/real-cockatoo.webm'], check=True)
shutil.copy(f'{dl}/ex.wav', f'{out}/real-speech.wav')

# ---------------- synthetic fixtures ----------------
def f32(img): return np.asarray(img, dtype=np.float32)

def plastic(a, sigma=1.6, edge=45.0):
    blur = np.stack([ndi.gaussian_filter(a[..., c], sigma) for c in range(3)], -1)
    g = ndi.gaussian_filter(a.mean(-1), 1.0)
    mag = np.hypot(ndi.sobel(g, 0), ndi.sobel(g, 1)) / 8
    m = np.clip(mag / edge, 0, 1)[..., None]
    return blur + m * (a - blur)

def upsample_checker(a, amp=0.45):
    """2x bicubic up-sampling followed by the period-2 'checkerboard' that transposed convolutions leave behind."""
    h, w, _ = a.shape
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((w * 2, h * 2), Image.BICUBIC)
    up = np.asarray(im, np.float32)
    g = ndi.gaussian_filter(up.mean(-1), 1.5)
    tex = np.clip(np.hypot(ndi.sobel(g, 0), ndi.sobel(g, 1)) / 40, 0, 1)
    yy, xx = np.mgrid[0:h * 2, 0:w * 2]
    chk = ((-1.0) ** (xx + yy)) * amp * (0.35 + tex)
    return up + chk[..., None]

def latent_grid(a, amp=0.6):
    h, w, _ = a.shape
    y, x = np.mgrid[0:h, 0:w]
    g = amp * (np.sin(2 * np.pi * x / 8.0) + np.sin(2 * np.pi * y / 8.0)) + 0.6 * amp * np.sin(2 * np.pi * (x + y) / 16.0)
    return a + g[..., None]

def to_img(a): return Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8))

def ai_portrait():
    a = f32(astro)
    a = plastic(a)
    a = upsample_checker(a)
    a = latent_grid(a)
    return a

meta = PngImagePlugin.PngInfo()
meta.add_text('parameters', 'portrait of an astronaut, studio light, 8k, masterpiece\nNegative prompt: blurry, lowres\nSteps: 30, Sampler: DPM++ 2M Karras, CFG scale: 7, Seed: 1829304411, Size: 1024x1024, Model: sdxl_base_1.0')
to_img(ai_portrait()).save(f'{out}/ai-portrait-sdmeta.png', pax=None, pnginfo=meta)
to_img(ai_portrait()).save(f'{out}/ai-portrait-stripped.png')

def fractal(h, w, octs=7):
    acc = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(octs):
        n = 2 ** (o + 2)
        g = rng.standard_normal((n, int(n * w / h) + 1)).astype(np.float32)
        acc += amp * ndi.zoom(g, (h / g.shape[0], w / g.shape[1]), order=3)[:h, :w]
        tot += amp; amp *= 0.5
    return acc / tot

def ai_landscape():
    h, w = 512, 512
    t = fractal(h, w); t = (t - t.min()) / (t.max() - t.min())
    yy = np.linspace(0, 1, h)[:, None]
    sky = np.stack([40 + 190 * yy, 70 + 120 * yy, 140 + 60 * yy], -1) * np.ones((1, w, 1))
    ridge = 0.45 + 0.35 * ndi.gaussian_filter(t, 3)
    mask = (yy > ridge)[..., None]
    land = np.stack([60 + 90 * t, 90 + 100 * t, 50 + 40 * t], -1)
    a = np.where(mask, land, sky).astype(np.float32)
    a = ndi.gaussian_filter(a, (1.2, 1.2, 0))
    return latent_grid(upsample_checker(a), 0.7)
to_img(ai_landscape()).save(f'{out}/ai-landscape.png')

# face-swap style composite (face region re-lit + re-smoothed + pasted), double-JPEG
a = f32(astro)
cy, cx, ry, rx = 125, 225, 60, 49
yy, xx = np.mgrid[0:512, 0:512]
d = ((yy - cy) / ry) ** 2 + ((xx - cx) / rx) ** 2
m = np.clip((1.15 - d) / 0.12, 0, 1)[..., None]
patch = plastic(a, 4.0, 80)
ramp = (0.62 + 0.75 * (xx - (cx - rx)) / (2 * rx))[..., None]  # lit from the right, scene is lit from the left
patch = np.clip(patch * ramp, 0, 255)
comp = a * (1 - m) + patch * m
to_img(comp).save(f'{out}/_tmp.jpg', quality=85)
t = Image.open(f'{out}/_tmp.jpg').crop((3, 3, 509, 509)).resize((512, 512), Image.BICUBIC)
t.save(f'{out}/deepfake-composite.jpg', quality=90)
os.remove(f'{out}/_tmp.jpg')

# ---------- synthetic voice (formant vocoder fixture) ----------
def voice(path, fs=44100, secs=7.0):
    n = int(fs * secs); t = np.arange(n) / fs
    f0 = 118.0 * (1 + 0.002 * np.sin(2 * np.pi * 0.7 * t))
    ph = np.cumsum(2 * np.pi * f0 / fs); src = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.33 * np.sin(3 * ph)
        + 0.25 * np.sin(4 * ph) + 0.2 * np.sin(5 * ph) + 0.15 * np.sin(8 * ph) + 0.1 * np.sin(14 * ph) + 0.06 * np.sin(24 * ph))
    vow = [(730, 1090), (270, 2290), (570, 840), (300, 870), (530, 1840)]
    y = np.zeros(n)
    seg = n // 12
    for i in range(12):
        if i % 4 == 3: continue                # digital-silence gap
        f1, f2 = vow[i % 5]
        s = src[i * seg:(i + 1) * seg]
        for f, bw, g in ((f1, 90, 1.0), (f2, 110, 0.7), (2900, 150, 0.35)):
            b, a_ = signal.iirpeak(f / (fs / 2), f / bw)
            s = signal.lfilter(b, a_, s) * g + s * 0.15
        env = np.hanning(len(s)) ** 0.5
        y[i * seg:(i + 1) * seg] = s * env
    sos = signal.butter(10, 7800 / (fs / 2), output='sos'); y = signal.sosfilt(sos, y)
    y = y / np.abs(y).max() * 0.6
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(fs)
        w.writeframes((y * 32767).astype('<i2').tobytes())
voice(f'{out}/ai-voice.wav')

# ---------- synthetic video (drifting identity, flicker, warping, clean noise) ----------
frames = os.path.join(dl, 'frames'); shutil.rmtree(frames, ignore_errors=True); os.makedirs(frames)
base = plastic(f32(astro), 1.4)
H = W = 512; fps = 24; N = 96
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
for i in range(N):
    r = np.random.default_rng(100 + i)
    dx = ndi.gaussian_filter(r.standard_normal((H, W)).astype(np.float32), 30) * 450
    dy = ndi.gaussian_filter(r.standard_normal((H, W)).astype(np.float32), 30) * 450
    face = np.exp(-(((yy - 125) / 70) ** 2 + ((xx - 225) / 60) ** 2))  # face warps less than the background
    wgt = (1 - 0.65 * face)
    fr = np.stack([ndi.map_coordinates(base[..., c], [yy + dy * wgt * 1.0, xx + dx * wgt * 1.0], order=1, mode='reflect') for c in range(3)], -1)
    fr = fr + ndi.gaussian_filter(r.standard_normal((H, W, 3)).astype(np.float32), (0.9, 0.9, 0)) * 7.0  # per-frame hallucinated micro-texture (texture crawl)
    fr = fr * (1 + 0.045 * (r.random() - 0.5) * 2)                       # luminance flicker
    fr = fr + (r.random(3) - 0.5) * 7.0                                     # colour/identity drift
    fr = latent_grid(fr, 0.5)
    to_img(fr).save(f'{frames}/f{i:04d}.png')
voice(f'{dl}/ai-voice-v.wav', secs=N / fps)
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(fps), '-i', f'{frames}/f%04d.png', '-i', f'{dl}/ai-voice-v.wav',
                '-c:v', 'libvpx-vp9', '-b:v', '1200k', '-deadline', 'good', '-cpu-used', '4', '-c:a', 'libopus', '-b:a', '64k',
                '-shortest', f'{out}/ai-video-fixture.webm'], check=True)
print(sorted(os.listdir(out)))

# ---------- authentic photo + rigid camera move + real speech (tests rigid-motion false positives) ----------
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-loop', '1', '-i', f'{out}/real-portrait.jpg', '-i', f'{dl}/ex.wav', '-t', '8',
                '-vf', "scale=1536:1536,zoompan=z='1.0+0.0009*on':x='iw/2-(iw/zoom/2)+20*sin(on/40)':y='ih/2-(ih/zoom/2)':d=1:s=512x512:fps=24",
                '-c:v', 'libvpx-vp9', '-b:v', '1000k', '-deadline', 'good', '-cpu-used', '4', '-c:a', 'libopus', '-b:a', '48k', '-shortest',
                f'{out}/real-portrait-pan.webm'], check=True)

# =====================================================================================
# Smartphone / social-media test set (derived from the REAL portrait + REAL temple photo)
# =====================================================================================
from PIL import ImageDraw, ImageFont, ImageFilter
import io

FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

def camera_exif(make, model, lens, fnum, exp, iso, focal, maker_note, gps=True, dark=False):
    ex = Image.Exif()
    ex[0x010F] = make; ex[0x0110] = model; ex[0x0112] = 1; ex[0x0131] = '17.1.2' if make == 'Apple' else 'S918BXXU3'
    ex[0x0132] = '2026:11:02 18:41:07'
    sub = ex.get_ifd(0x8769)
    sub[0x829A] = exp; sub[0x829D] = fnum; sub[0x8827] = iso; sub[0x9003] = '2026:11:02 18:41:07'
    sub[0x920A] = focal; sub[0xA434] = lens; sub[0xA405] = 24
    sub[0x927C] = maker_note
    if gps:
        g = ex.get_ifd(0x8825)
        g[1] = 'N'; g[2] = (32.0, 4.0, 30.0); g[3] = 'E'; g[4] = (34.0, 46.0, 50.0)
    return ex

def smartphone_process(img):
    """Smart-HDR / portrait-smoothing look: edge-preserving skin smoothing + local-contrast + sharpening."""
    a = f32(img)
    a = plastic(a, 1.3, 28.0)
    out = to_img(a).filter(ImageFilter.UnsharpMask(radius=1.6, percent=70, threshold=2))
    return out

real = Image.open(f'{out}/real-portrait.jpg').convert('RGB')
iphone_ex = camera_exif('Apple', 'iPhone 15 Pro', 'iPhone 15 Pro back triple camera 6.765mm f/1.78', 1.78, 1/120, 80, 6.765, b'Apple iOS\x00\x00\x01MM\x00\x01' + bytes(120))
real.save(f'{out}/real-iphone-portrait.jpg', quality=93, exif=iphone_ex)
smartphone_process(real).save(f'{out}/real-iphone-hdr-smoothed.jpg', quality=84, exif=iphone_ex)

# WhatsApp / Instagram style: smoothed, downscaled, heavy JPEG, ALL metadata stripped
w = smartphone_process(real).resize((400, 400), Image.LANCZOS)
w.save(f'{out}/real-social-stripped.jpg', quality=62, optimize=True)

# low-light Samsung shot: dark + strong luminance/chroma noise
a = f32(real) * 0.38
a = a + rng.standard_normal(a.shape).astype(np.float32) * 7.5 + ndi.gaussian_filter(rng.standard_normal(a.shape).astype(np.float32), (1.2, 1.2, 0)) * 4
samsung_ex = camera_exif('samsung', 'SM-S918B', 'Samsung Galaxy S23 Ultra back camera 6.3mm f/1.7', 1.7, 1/14, 800, 6.3, b'SAMSUNG\x00' + bytes(80))
to_img(a).save(f'{out}/real-lowlight-samsung.jpg', quality=88, exif=samsung_ex)

# visible badges
def badge(img, text, corner='br', size=0.045, fill=(255, 255, 255), font=FONT):
    im = img.copy(); d = ImageDraw.Draw(im, 'RGBA')
    f = ImageFont.truetype(font, max(14, int(im.width * size)))
    tw = d.textlength(text, font=f); th = f.size
    x = im.width - tw - 14 if corner[1] == 'r' else 14
    y = im.height - th - 18 if corner[0] == 'b' else 10
    d.rectangle([x - 8, y - 4, x + tw + 8, y + th + 8], fill=(0, 0, 0, 120))
    d.text((x, y), text, fill=fill, font=f)
    return im

temple = Image.open(f'{out}/real-temple.jpg').convert('RGB')
badge(temple, 'Shot on iPhone 15 Pro', 'bl').save(f'{out}/real-shot-on-iphone.jpg', quality=90)
ai_img = Image.open(f'{out}/ai-portrait-stripped.png').convert('RGB')
badge(ai_img, 'Made with AI', 'br', 0.04).save(f'{out}/ai-portrait-badge.png')
badge(ai_img, 'נוצר באמצעות בינה מלאכותית', 'br', 0.04, font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf').save(f'{out}/ai-portrait-badge-he.png')
