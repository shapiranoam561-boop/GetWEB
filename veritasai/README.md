# VeritasAI — synthetic-media forensics

Dark, bilingual (EN / עברית, RTL-aware) React + TypeScript + Tailwind app that inspects **images, videos and audio** for
AI-generation / deepfake indicators **entirely in the browser**, and optionally fuses the result with an external detector.

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # tsc --noEmit && vite build
npm run preview    # serve dist on :4173
npm run proxy      # optional detection proxy on :8787 (server/proxy.mjs)
```

## What is measured (all real signal processing, no random numbers)
| Pillar | Signals |
|---|---|
| Generator signatures | up-sampling **latent-grid lattice** in the noise-residual spectrum (peaks at ½ · ¼ · ⅛ of the frame, after Durall 2020 / Corvi 2023) · FFHQ-style **GAN portrait alignment** · **hands** (MediaPipe Hand Landmarker: finger-length ratios, folded joints) · **garbled text** (full-frame OCR + English bigram plausibility) |
| Visual / image | EXIF · XMP · PNG text · C2PA/JUMBF · generator strings · 2-D FFT periodic peaks (latent grid / checkerboard) · radial roll-off · sensor-noise σ (MAD) · noise consistency · flat-with-crisp-edges · ELA outliers |
| Face (MediaPipe Face Landmarker, bundled, on-device) | skin micro-texture · face-vs-scene noise · iris catch-light & iris geometry · lighting direction · face/neck chroma+texture · blink rate/symmetry · lip-sync (jaw ↔ audio envelope cross-correlation) |
| Video temporal | luminance flicker · motion-compensated detail persistence (block matching) · motion-field coherence · motion-blur↔sharpness · identity drift (3-D landmark ratios) · landmark micro-jitter |
| Audio | spectral cliff (vocoder band-limit) · pitch dynamics + cycle jitter (autocorrelation) · pauses: digital silence / room tone · envelope dynamics · spectrogram |

Signals are fused by damped log-odds pooling (`src/lib/fuse.ts`). % AI + % Not AI always sum to 100.
Verdict: ≥58 % AI → **AI**, ≤42 % → **לא AI / Not AI**, otherwise *Inconclusive* (strict: 55 / 45); heuristic mode caps
confidence at 90 % and never claims certainty unless provenance metadata explicitly declares AI generation. The verdict panel
lists the specific **AI signs found** and the checks that came back clean, each with its category and raw measurement.

### Workflow
Drop / browse / pick a sample → the media is *staged* in the inspector (nothing runs yet) → the bottom action bar's primary
trigger **Run Forensic Scan / בדיקה מעמיקה** (shows sensitivity + media kind; `Enter` also runs) → scan beam, reticle and a
live stage list → verdict. *Clear* resets; switching sensitivity re-fuses the current result without re-scanning.

## Plugging in a real detector (production accuracy)
1. **Proxy (recommended)** – secrets stay server-side:
   ```bash
   cp .env.example .env             # VITE_VERITAS_PROXY_URL=http://localhost:8787
   # .env.server:  SIGHTENGINE_USER / SIGHTENGINE_SECRET, HIVE_API_KEY, CUSTOM_UPSTREAM_URL[/KEY]
   npm run proxy && npm run build
   ```
2. **Custom endpoint** – `VITE_VERITAS_CUSTOM_URL` (+ `_KEY`): multipart `file`, `kind` → JSON `{"ai_probability": 0..1}`.
3. **Direct vendor** (dev only; secrets reach the browser): `VITE_SIGHTENGINE_USER/SECRET`, `VITE_HIVE_API_KEY`.
Providers live in `src/lib/providers/index.ts` (add a class implementing `DetectionProvider`). The UI badge switches from
**Heuristic mode** to **Live API + on-device**; API failures degrade gracefully with a note. Hybrid = 0.75·API + 0.25·local.
Reality Defender and other async APIs: implement the polling flow inside your custom endpoint / proxy provider.

## Higgsfield Lab (optional)
The **Higgsfield Lab** drawer (header) generates stress-test media from presets (photoreal portrait, hands, signage text,
eye reflections, glass/metal, talking-head video) and drops the result straight into the inspector; it also hosts the
reference library of genuine generator outputs. Code: `src/lib/higgsfield.ts` (client + presets) and
`server/higgsfield.mjs` (routes on the proxy: `/higgsfield/status`, `POST /higgsfield/generate`, `/higgsfield/jobs/:id`,
`/higgsfield/asset`). Keys never reach the browser.
```bash
# .env.server
HIGGSFIELD_API_KEY=...  HIGGSFIELD_API_SECRET=...
# optional overrides: HIGGSFIELD_BASE_URL, HIGGSFIELD_MODEL, HIGGSFIELD_SUBMIT_PATH, HIGGSFIELD_STATUS_PATH,
#                     HIGGSFIELD_AUTH_HEADER, HIGGSFIELD_AUTH_FORMAT;  HIGGSFIELD_MOCK=1 for an offline demo
```
The upstream request/response shape could not be verified from the build environment; parsing is tolerant and every path
is configurable. Without a proxy the Lab shows *not configured* and only the library is active.

## Avoiding false positives on real photos

Provenance is weighed before pixels, and pixel statistics need *independent* agreement before they can call a photo AI:

1. **Metadata** (JPEG APP1/EXIF/XMP, PNG text chunks, WEBP RIFF, MP4 atoms, C2PA/JUMBF). Rich camera EXIF (Apple/Samsung/Canon/Sony/Nikon make+model, lens, f-number, ISO, exposure, GPS, MakerNote) is strong proof of a real capture; generator parameters / `trainedAlgorithmicMedia` / Midjourney, DALL·E, SD, ComfyUI, Firefly, Flux, Imagen, Sora, Runway, Kling tags are definitive AI.
2. **Margin OCR** (tesseract.js, English + Hebrew) reads corner/edge strips: "Shot on iPhone", date stamps → authentic; "Made with AI", "הוכן באמצעות AI", Midjourney/DALL·E/Gemini/Runway/Sora labels → AI.
3. **Burden of proof.** Signals are grouped into independent families (periodic up-sampling, smoothness, consistency, face geometry, temporal, audio). With no provenance: zero strong families → score ×0.4, one family → capped, two or more → full pooling. Smoothing / compression / HDR alone therefore never reaches "AI". JPEG quality is estimated from the quantisation table so social-media re-encodes do not read as "missing sensor noise".
4. **Sensitivity** — *Balanced · social-media tolerant* (default) or *Strict forensic* (header toggle; re-fuses instantly without re-scanning).

## Samples & verification
`public/samples` holds untouched real media (NASA portrait, scikit-learn photos, imageio cockatoo clip, recorded speech,
smartphone captures), **genuine generator outputs** (Stable Diffusion v1 from the CompVis repo, StyleGAN2/3 faces) and
procedural fixtures. `tools/eval/corpus` is a 100-file labelled benchmark (42 genuine AI images from SD 1/2, SDXL, DALL·E,
StyleGAN, ProGAN … and 58 real photos, sources and licences in `tools/eval/SOURCES.md`).

| Script | What it checks |
|---|---|
| `tools/eval.cjs [base] [filter] [--strict]` | engine accuracy on the corpus |
| `tools/verify.cjs [base]` | engine on the app samples |
| `tools/ui-test.cjs <out> [base]` | staged flow, action bar, scan animation, verdict / % / signs, RTL, mobile |
| `tools/higgsfield-test.cjs [base] [out]` | Lab unconfigured state + mock generate → stage → scan |
| `tools/proxy-test.cjs [base]` | hybrid API layer with a mock detector |

Corpus results (heuristic mode, no API): balanced — real 50/58 correct, 8 inconclusive, **0 flagged AI**; AI 5/42 caught,
26 inconclusive, 11 missed. Strict — real 45/58, 13 inconclusive, 0 flagged; AI 5/42, 9 inconclusive, 28 missed.
On-device heuristics are deliberately conservative; plug in a trained detector (above) for production recall.

## Limits
Heuristics are statistical indicators, not proof; heavy re-compression, resizing or screenshots erase most pixel evidence.
Face-temporal cues were validated only on fixtures and one real photo-pan clip (no real talking-head footage was available).
