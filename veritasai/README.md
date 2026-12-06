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
| Visual / image | EXIF · XMP · PNG text · C2PA/JUMBF · generator strings · 2-D FFT periodic peaks (latent grid / checkerboard) · radial roll-off · sensor-noise σ (MAD) · noise consistency · flat-with-crisp-edges · ELA outliers |
| Face (MediaPipe Face Landmarker, bundled, on-device) | skin micro-texture · face-vs-scene noise · iris catch-light & iris geometry · lighting direction · face/neck chroma+texture · blink rate/symmetry · lip-sync (jaw ↔ audio envelope cross-correlation) |
| Video temporal | luminance flicker · motion-compensated detail persistence (block matching) · motion-field coherence · motion-blur↔sharpness · identity drift (3-D landmark ratios) · landmark micro-jitter |
| Audio | spectral cliff (vocoder band-limit) · pitch dynamics + cycle jitter (autocorrelation) · pauses: digital silence / room tone · envelope dynamics · spectrogram |

Signals are fused by damped log-odds pooling (`src/lib/fuse.ts`). % AI + % Not AI always sum to 100.
Verdict: ≥58 % AI → *AI / Synthetic*, ≤42 % → *Authentic*, otherwise *Inconclusive*; heuristic mode caps confidence at 88 %
and never claims certainty unless provenance metadata explicitly declares AI generation.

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

## Avoiding false positives on real photos

Provenance is weighed before pixels, and pixel statistics need *independent* agreement before they can call a photo AI:

1. **Metadata** (JPEG APP1/EXIF/XMP, PNG text chunks, WEBP RIFF, MP4 atoms, C2PA/JUMBF). Rich camera EXIF (Apple/Samsung/Canon/Sony/Nikon make+model, lens, f-number, ISO, exposure, GPS, MakerNote) is strong proof of a real capture; generator parameters / `trainedAlgorithmicMedia` / Midjourney, DALL·E, SD, ComfyUI, Firefly, Flux, Imagen, Sora, Runway, Kling tags are definitive AI.
2. **Margin OCR** (tesseract.js, English + Hebrew) reads corner/edge strips: "Shot on iPhone", date stamps → authentic; "Made with AI", "הוכן באמצעות AI", Midjourney/DALL·E/Gemini/Runway/Sora labels → AI.
3. **Burden of proof.** Signals are grouped into independent families (periodic up-sampling, smoothness, consistency, face geometry, temporal, audio). With no provenance: zero strong families → score ×0.4, one family → capped, two or more → full pooling. Smoothing / compression / HDR alone therefore never reaches "AI". JPEG quality is estimated from the quantisation table so social-media re-encodes do not read as "missing sensor noise".
4. **Sensitivity** — *Balanced · social-media tolerant* (default) or *Strict forensic* (header toggle; re-fuses instantly without re-scanning).

## Samples & verification
`tools/make_samples.py` builds `public/samples`. *Authentic* items are untouched real media (NASA portrait, scikit-learn
photos, imageio cockatoo clip, recorded speech). *AI* items are **procedural fixtures** carrying known generator artefacts —
they are not outputs of Midjourney/SD/Sora. Scripts: `tools/verify.cjs` (engine on all samples), `tools/ui-test.cjs`
(UI flows), `tools/proxy-test.cjs` (API layer with a mock detector).

## Limits
Heuristics are statistical indicators, not proof; heavy re-compression, resizing or screenshots erase most pixel evidence.
Face-temporal cues were validated only on fixtures and one real photo-pan clip (no real talking-head footage was available).
