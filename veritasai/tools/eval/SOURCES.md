# Evaluation corpus sources

Used only for calibration/regression (`node tools/eval.cjs`). Not shipped in the app bundle except the AI crops listed in `src/lib/samples.ts`.

| Files | Source | Kind |
|---|---|---|
| `ai-sd1-*` | CompVis/stable-diffusion `assets/stable-samples/txt2img/merged-000{5,6,7}.png` (MIT/CreativeML) — Stable Diffusion v1 outputs, single 512² tiles | AI (diffusion) |
| `ai-stylegan1-*` | NVlabs/stylegan `stylegan-teaser.png` (CC BY-NC 4.0) — generated faces | AI (GAN) |
| `ai-stylegan2-*` | NVlabs/stylegan2 `docs/stylegan2-teaser-1024x256.png` (Nvidia Source Code License-NC) | AI (GAN) |
| `ai-stylegan3-*` | NVlabs/stylegan3 `docs/stylegan3-teaser-1920x1006.png` | AI (GAN) |
| `ai-progan-0` | peterwang512/CNNDetection `examples/fake.png` | AI (GAN) |
| `real-ffhq-*` | NVlabs/ffhq-dataset `ffhq-teaser.png` (CC BY-NC-SA 4.0; underlying Flickr photos under their own licenses) | Real photos of people |
| `real-lsun-0` | peterwang512/CNNDetection `examples/real.png` | Real photo |
| `real-sk-*` | scikit-image `data` (public domain / CC0 per skimage README) | Real photos |

`*-social.jpg` = the same image re-encoded as JPEG (q72–80, real ones also downscaled 0.85×), simulating social-media sharing with metadata stripped.
| `real-mp-*` | MediaPipe test assets (`storage.googleapis.com/mediapipe-assets/*.jpg`, Apache-2.0): hand gestures, portrait (official White House portrait, public domain), cats/dogs, burger | Real photos |
| `real-cv-*` | OpenCV `samples/data` (BSD/Apache-2.0): messi5, fruits, building, home, aloeL, orange, graf1, imageTextR (legible text page), text_motion | Real photos / real text |
