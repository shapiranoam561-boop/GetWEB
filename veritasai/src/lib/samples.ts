import type { MediaKind } from './types';

export interface Sample {
  id: string;
  file: string;
  kind: MediaKind;
  expected: 'ai' | 'authentic';
  /** procedural fixture (true) vs. untouched real capture (false) */
  fixture: boolean;
  /** genuine output of a named generator (reference library), as opposed to a hand-built fixture */
  generator?: string;
  title: { en: string; he: string };
  desc: { en: string; he: string };
}

export const SAMPLES: Sample[] = [
  { id: 'ai-sd1-diffusion', file: 'ai-sd1-diffusion.png', kind: 'image', expected: 'ai', fixture: false, generator: 'Stable Diffusion v1',
    title: { en: 'Stable Diffusion · astronaut bear', he: 'Stable Diffusion · דוב אסטרונאוט' },
    desc: { en: 'Genuine SD-v1 txt2img output (CompVis sample). Carries the VAE lattice fingerprint.', he: 'פלט אמיתי של SD-v1 (דוגמת CompVis). נושא את טביעת הסריג של ה-VAE.' } },
  { id: 'ai-sd1-coffee', file: 'ai-sd1-coffee.png', kind: 'image', expected: 'ai', fixture: false, generator: 'Stable Diffusion v1',
    title: { en: 'Stable Diffusion · coffee glass', he: 'Stable Diffusion · כוס קפה' },
    desc: { en: 'Genuine SD-v1 output with glass reflections and bubbles.', he: 'פלט אמיתי של SD-v1 עם השתקפויות זכוכית ובועות.' } },
  { id: 'ai-sd1-robot', file: 'ai-sd1-robot.png', kind: 'image', expected: 'ai', fixture: false, generator: 'Stable Diffusion v1',
    title: { en: 'Stable Diffusion · robot bartender', he: 'Stable Diffusion · רובוט ברמן' },
    desc: { en: 'Genuine SD-v1 output whose lattice is weak — a known miss for on-device checks.', he: 'פלט אמיתי של SD-v1 שהסריג שלו חלש — החמצה ידועה של הבדיקות המקומיות.' } },
  { id: 'ai-stylegan2-face', file: 'ai-stylegan2-face.png', kind: 'image', expected: 'ai', fixture: false, generator: 'StyleGAN2',
    title: { en: 'StyleGAN2 · generated face', he: 'StyleGAN2 · פנים מג׳ונרטות' },
    desc: { en: 'Face of a person who does not exist (NVIDIA StyleGAN2 teaser).', he: 'פנים של אדם שאינו קיים (StyleGAN2 של NVIDIA).' } },
  { id: 'ai-stylegan3-face', file: 'ai-stylegan3-face.png', kind: 'image', expected: 'ai', fixture: false, generator: 'StyleGAN3',
    title: { en: 'StyleGAN3 · generated face', he: 'StyleGAN3 · פנים מג׳ונרטות' },
    desc: { en: 'Alias-free StyleGAN3 portrait (NVIDIA teaser).', he: 'דיוקן StyleGAN3 (NVIDIA).' } },
  { id: 'ai-portrait-sdmeta', file: 'ai-portrait-sdmeta.png', kind: 'image', expected: 'ai', fixture: true,
    title: { en: 'Diffusion portrait · prompt metadata', he: 'דיוקן דיפוזיה · מטא־דאטה של פרומפט' },
    desc: { en: 'Plastic skin, no sensor noise, latent-grid + checkerboard spectrum, PNG "parameters" chunk.', he: 'עור פלסטי, ללא רעש חיישן, ספקטרום רשת לטנטית ושחמט, מקטע "parameters" ב-PNG.' } },
  { id: 'ai-portrait-stripped', file: 'ai-portrait-stripped.png', kind: 'image', expected: 'ai', fixture: true,
    title: { en: 'Diffusion portrait · metadata stripped', he: 'דיוקן דיפוזיה · ללא מטא־דאטה' },
    desc: { en: 'Same pixels, metadata removed — must be caught by pixel forensics alone.', he: 'אותם פיקסלים בלי מטא־דאטה — חייב להיתפס על ידי פורנזיקת פיקסלים בלבד.' } },
  { id: 'ai-landscape', file: 'ai-landscape.png', kind: 'image', expected: 'ai', fixture: true,
    title: { en: 'Synthetic landscape', he: 'נוף סינתטי' },
    desc: { en: 'Procedural scene with up-sampling periodicity and zero grain.', he: 'סצנה פרוצדורלית עם מחזוריות דגימת־על וללא גרעיניות.' } },
  { id: 'deepfake-composite', file: 'deepfake-composite.jpg', kind: 'image', expected: 'ai', fixture: true,
    title: { en: 'Face-swap composite', he: 'קומפוזיט החלפת פנים' },
    desc: { en: 'Real photo with an over-smoothed, re-lit face pasted in; double-JPEG. A hard case.', he: 'תמונה אמיתית עם פנים מוחלקות ומוארות מחדש שהודבקו; JPEG כפול. מקרה קשה.' } },
  { id: 'ai-video-fixture', file: 'ai-video-fixture.webm', kind: 'video', expected: 'ai', fixture: true,
    title: { en: 'Synthetic talking-head video', he: 'סרטון דמות מדברת סינתטי' },
    desc: { en: 'Per-frame flicker, warping background, landmark jitter + a monotone vocoder voice.', he: 'הבהוב פריים־פריים, רקע מתעוות, רעד נקודות ציון וקול vocoder מונוטוני.' } },
  { id: 'ai-voice', file: 'ai-voice.wav', kind: 'audio', expected: 'ai', fixture: true,
    title: { en: 'Synthetic voice (vocoder)', he: 'קול סינתטי (vocoder)' },
    desc: { en: 'Fixed-pitch formant voice, 7.8 kHz brick-wall, digital-silence pauses.', he: 'קול פורמנטים בגובה קבוע, חיתוך חד ב-7.8 קה"ץ, הפסקות של שקט דיגיטלי.' } },

  { id: 'real-iphone-portrait', file: 'real-iphone-portrait.jpg', kind: 'image', expected: 'authentic', fixture: true,
    title: { en: 'iPhone portrait · full EXIF', he: 'דיוקן אייפון · EXIF מלא' },
    desc: { en: 'Real portrait carrying Apple make/model, lens, f-number, ISO and GPS tags.', he: 'דיוקן אמיתי עם תגיות Apple: יצרן, דגם, עדשה, צמצם, ISO ו-GPS.' } },
  { id: 'real-iphone-hdr-smoothed', file: 'real-iphone-hdr-smoothed.jpg', kind: 'image', expected: 'authentic', fixture: true,
    title: { en: 'iPhone HDR · skin-smoothed', he: 'אייפון HDR · עור מוחלק' },
    desc: { en: 'Computational-photography look (HDR, beauty smoothing) with camera EXIF.', he: 'מראה צילום חישובי (HDR, החלקת עור) עם EXIF של מצלמה.' } },
  { id: 'real-social-stripped', file: 'real-social-stripped.jpg', kind: 'image', expected: 'authentic', fixture: true,
    title: { en: 'Social-media re-encode · no metadata', he: 'קידוד מחדש מרשת חברתית · ללא מטא־דאטה' },
    desc: { en: 'Downscaled, heavily compressed, EXIF stripped — must not be called AI.', he: 'הוקטן, נדחס חזק, EXIF הוסר — אסור לסמן כ-AI.' } },
  { id: 'real-lowlight-samsung', file: 'real-lowlight-samsung.jpg', kind: 'image', expected: 'authentic', fixture: true,
    title: { en: 'Samsung low-light · night mode', he: 'סמסונג בתאורה חלשה · מצב לילה' },
    desc: { en: 'Noise-reduced night shot with Samsung EXIF.', he: 'צילום לילה עם הפחתת רעש ו-EXIF של סמסונג.' } },
  { id: 'real-shot-on-iphone', file: 'real-shot-on-iphone.jpg', kind: 'image', expected: 'authentic', fixture: true,
    title: { en: '"Shot on iPhone" corner stamp', he: 'חותמת "Shot on iPhone" בפינה' },
    desc: { en: 'No EXIF, but a camera watermark in the corner (read via OCR).', he: 'ללא EXIF, אך עם סימן מים של מצלמה בפינה (נקרא ב-OCR).' } },
  { id: 'ai-portrait-badge', file: 'ai-portrait-badge.png', kind: 'image', expected: 'ai', fixture: true,
    title: { en: 'AI portrait · "AI Generated" badge', he: 'דיוקן AI · תג "AI Generated"' },
    desc: { en: 'Metadata stripped, visible AI label in the corner (OCR).', he: 'מטא־דאטה הוסרה, תווית AI גלויה בפינה (OCR).' } },
  { id: 'ai-portrait-badge-he', file: 'ai-portrait-badge-he.png', kind: 'image', expected: 'ai', fixture: true,
    title: { en: 'AI portrait · Hebrew AI label', he: 'דיוקן AI · תווית AI בעברית' },
    desc: { en: 'Corner label "הוכן באמצעות AI" detected by Hebrew OCR.', he: 'תווית "הוכן באמצעות AI" בפינה, זוהתה ב-OCR עברי.' } },

  { id: 'real-portrait', file: 'real-portrait.jpg', kind: 'image', expected: 'authentic', fixture: false,
    title: { en: 'Real portrait photograph', he: 'צילום דיוקן אמיתי' },
    desc: { en: 'NASA public-domain photograph of a real person (JPEG q92).', he: 'צילום נחלת הכלל של נאס"א של אדם אמיתי (JPEG q92).' } },
  { id: 'real-temple', file: 'real-temple.jpg', kind: 'image', expected: 'authentic', fixture: false,
    title: { en: 'Real landscape photo', he: 'צילום נוף אמיתי' },
    desc: { en: 'Untouched camera JPEG of a temple (scikit-learn sample).', he: 'JPEG ממצלמה ללא שינוי של מקדש (דוגמה של scikit-learn).' } },
  { id: 'real-flower', file: 'real-flower.jpg', kind: 'image', expected: 'authentic', fixture: false,
    title: { en: 'Real macro photo', he: 'צילום מאקרו אמיתי' },
    desc: { en: 'Untouched camera JPEG of a flower.', he: 'JPEG ממצלמה ללא שינוי של פרח.' } },
  { id: 'real-cockatoo', file: 'real-cockatoo.webm', kind: 'video', expected: 'authentic', fixture: false,
    title: { en: 'Real footage with sound', he: 'צילום וידאו אמיתי עם קול' },
    desc: { en: 'Genuine camera footage (cockatoo) with its original audio track — no face in frame.', he: 'צילום מצלמה אמיתי (קקדו) עם רצועת האודיו המקורית — ללא פנים בפריים.' } },
  { id: 'real-portrait-pan', file: 'real-portrait-pan.webm', kind: 'video', expected: 'authentic', fixture: false,
    title: { en: 'Real photo · camera move · real speech', he: 'צילום אמיתי · תנועת מצלמה · דיבור אמיתי' },
    desc: { en: 'Real portrait with a rigid pan/zoom and a recorded human voice. Tests false positives.', he: 'דיוקן אמיתי עם פאן/זום קשיח וקול אנושי מוקלט. בודק התראות שווא.' } },
  { id: 'real-speech', file: 'real-speech.wav', kind: 'audio', expected: 'authentic', fixture: false,
    title: { en: 'Real recorded speech', he: 'דיבור אנושי מוקלט' },
    desc: { en: 'Human voice recording (8 kHz narrow-band).', he: 'הקלטת קול אנושי (צר־סרט 8 קה"ץ).' } },
];

export const mimeOf = (file: string) =>
  /\.png$/.test(file) ? 'image/png' : /\.jpe?g$/.test(file) ? 'image/jpeg' : /\.webp$/.test(file) ? 'image/webp'
  : /\.webm$/.test(file) ? 'video/webm' : /\.mp4$/.test(file) ? 'video/mp4' : /\.wav$/.test(file) ? 'audio/wav' : 'application/octet-stream';
