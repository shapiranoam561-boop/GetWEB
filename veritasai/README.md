# VeritasAI — synthetic-media forensics

Bilingual (EN / עברית, RTL-aware) React + TypeScript + Tailwind app that inspects **images, videos and audio** for
AI-generation / deepfake indicators **entirely in the browser**, and optionally fuses the result with an external detector.

> **Detection is probabilistic and can be wrong in both directions. A verdict is an indicator, not proof.**
> When the evidence is weak the app says *Inconclusive / cannot determine* instead of guessing.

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

Signals are fused by damped log-odds pooling (`src/lib/fuse.ts`) into a heuristic **AI-likelihood score** (shown as
AI / Not AI, summing to 100). It is *not* a calibrated probability, and the UI says so.

### Verdicts — exactly three, never forced
| Verdict | When |
|---|---|
| **Likely AI-generated** | score ≥ 58 % (strict 55 %) *and* enough independent evidence (confidence ≥ 30, coverage ≥ 20 %), or explicit AI-generation provenance |
| **Likely real (not AI-generated)** | score ≤ 42 % (strict 45 %) *and* enough evidence — typically intact camera metadata plus clean pixel checks |
| **Inconclusive / cannot determine** | anything in between, weak/thin evidence, or a quality gate below |

**Quality gates → always Inconclusive, with the reason shown:** file could not be decoded (unsupported codec such as
HEVC in Chromium, damaged/truncated file) · video shorter than 1.5 s or fewer than 6 readable frames · shortest side under
200 px · audio shorter than 2 s · many repeated/frozen frames (partial decode) · metadata reports AI *editing*
(generative fill, composite with AI) — an edited real photo is not "AI-generated", and cannot be cleared as real either.
The only exception: explicit AI-generation provenance (C2PA `trainedAlgorithmicMedia`, generator parameters) still yields
*Likely AI-generated*, because the claim does not depend on pixel quality.

**Confidence** (Low < 45 ≤ Moderate < 70 ≤ High) measures how strongly the evidence supports the verdict, not the chance
that it is right. On-device heuristics alone are capped at 85; camera metadata alone at 80; metadata that reports editing at
69; any Inconclusive result at 44.

**Three separate evidence states** (`src/lib/signs.ts`), kept apart in code and UI:
*AI signals detected* (measured, pointing to AI) · *No AI signals found* (measured, consistent with a real capture — which
is not proof of authenticity) · *Unable to verify* (not measured, ambiguous, no face/audio/metadata, API failed). The
evidence breakdown marks a group *Not applicable* when it cannot apply to the media type (e.g. voice for a still image).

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
3. **Direct vendor** (`npm run dev` only): `VITE_SIGHTENGINE_USER/SECRET`, `VITE_HIVE_API_KEY`. Anything in a `VITE_`
   variable is compiled into the public JavaScript bundle, so **production builds ignore these keys**; use the proxy.
Providers live in `src/lib/providers/index.ts` (add a class implementing `DetectionProvider`). The UI badge switches from
**Heuristic mode** to **Live API + on-device**. Every request has a 60 s timeout; failures are reported in plain language
(rate limit, rejected key, file too large, service error, timeout, unreachable, unexpected response) and the result falls
back to on-device evidence with an *Unable to verify* entry. Hybrid = 0.75·API + 0.25·local.

The proxy validates input before calling any vendor: `kind` must be image/video/audio, the file's type must match it,
empty files are rejected, and the body is capped at `MAX_MB` while streaming (so chunked uploads cannot bypass it). It
returns 429 when every upstream is rate-limited and 504 when every upstream times out (`UPSTREAM_TIMEOUT_S`, default 50).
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

1. **Metadata** (JPEG APP1/EXIF/XMP, PNG text chunks, WEBP RIFF, MP4 atoms, C2PA/JUMBF). Rich camera EXIF (Apple/Samsung/Canon/Sony/Nikon make+model, lens, f-number, ISO, exposure, GPS, MakerNote) is strong *evidence* of a real capture (metadata can be copied, so it never overrides independent AI signs); generator parameters / `trainedAlgorithmicMedia` / Midjourney, DALL·E, SD, ComfyUI, Flux, Imagen, Sora, Runway, Kling tags are treated as AI-generation provenance. `compositeWithTrainedAlgorithmicMedia`, generative fill and ambiguous vendor names (Firefly, Gemini, OpenAI, SynthID — used by editing tools too) count as **AI editing**, which makes the result Inconclusive rather than "AI-generated".
2. **Margin OCR** (tesseract.js, English + Hebrew) reads corner/edge strips: "Shot on iPhone", date stamps → authentic; "Made with AI", "הוכן באמצעות AI", Midjourney/DALL·E/Gemini/Runway/Sora labels → AI.
3. **Burden of proof.** Signals are grouped into independent families (periodic up-sampling, smoothness, consistency, face geometry, temporal, audio). With no provenance: zero strong families → score capped at 50 % (absence of AI artefacts is *not* evidence of a real capture, so it no longer pushes the score towards "real"), one family → capped at 55 %, two or more → full pooling. Smoothing / compression / HDR alone therefore never reaches "AI". JPEG quality is estimated from the quantisation table so social-media re-encodes do not read as "missing sensor noise".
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

Corpus results (heuristic mode, no API):

| | Real photos (58) | AI images (42) |
|---|---|---|
| Balanced | 24 Likely real · 34 Inconclusive · **0 called AI** | 5 Likely AI · 36 Inconclusive · 1 called real |
| Strict | 24 Likely real · 34 Inconclusive · **0 called AI** | 5 Likely AI · 35 Inconclusive · 2 called real |

Before the honesty pass the same corpus gave 50/58 "real" and **11 AI images wrongly called real** (balanced): most of those
"real" verdicts came from the absence of AI artefacts, which is not evidence of a real capture. The on-device heuristics
cannot separate most modern AI images (or AI video such as AnimateDiff clips) from real media, and the app now says so
with *Inconclusive*. Plug in a trained detector (above) for useful recall.

## Limits
Heuristics are statistical indicators, not proof; heavy re-compression, resizing or screenshots erase most pixel evidence.
The AI-likelihood score is not calibrated. Without an external detector most real videos and most AI videos come out
*Inconclusive* — that is the honest result for these signals, not a bug.
Face-temporal cues were validated only on fixtures and one real photo-pan clip (no real talking-head footage was available).
