export type Pillar = 'face' | 'audio' | 'visual' | 'temporal';
export type Severity = 'info' | 'low' | 'medium' | 'high';
export type MediaKind = 'image' | 'video' | 'audio';
export type Verdict = 'ai' | 'authentic' | 'inconclusive';
export type Sensitivity = 'balanced' | 'strict';

/** One measured forensic signal. `aiScore` is 0..1 where 0.5 is neutral. */
export interface Signal {
  id: string;
  pillar: Pillar;
  /** i18n key for the title */
  titleKey: string;
  aiScore: number;
  /** relative evidential weight 0..1 (how much this signal can move the verdict) */
  weight: number;
  severity: Severity;
  /** human readable measurement e.g. "σ = 0.41" */
  measurement: string;
  /** i18n key for explanation + params */
  explainKey: string;
  /** region of interest in normalised [0..1] image coordinates */
  region?: { x: number; y: number; w: number; h: number; label?: string };
  frameIndex?: number;
  /** hard provenance evidence that overrides statistical pooling */
  definitive?: 'ai' | 'real';
  /** false when the signal could not be assessed */
  assessed: boolean;
}

export interface PillarResult {
  pillar: Pillar;
  applicable: boolean;
  /** % AI 0..100 (integer) */
  aiPercent: number;
  /** evidence mass used (0..1), drives confidence */
  evidence: number;
  signals: string[];
}

export interface ProviderOutcome {
  providerId: string;
  providerName: string;
  ok: boolean;
  error?: string;
  /** 0..1 */
  aiProbability?: number;
  raw?: unknown;
  latencyMs?: number;
}

export interface MediaInfo {
  name: string;
  size: number;
  mime: string;
  kind: MediaKind;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  hasAudio?: boolean;
  sampleRate?: number;
  channels?: number;
  frameCount?: number;
}

export interface FrameSample {
  index: number;
  time: number;
  /** data URL thumbnail */
  url: string;
  /** face oval polygon in normalised coordinates (when a face was found) */
  oval?: [number, number][];
}

export interface AnalysisResult {
  id: string;
  createdAt: number;
  info: MediaInfo;
  verdict: Verdict;
  /** percentages with one decimal that sum to exactly 100.0 */
  aiPercent: number;
  realPercent: number;
  /** 0..100 confidence in the verdict */
  confidence: number;
  mode: 'heuristic' | 'hybrid' | 'api';
  pillars: Record<Pillar, PillarResult>;
  signals: Signal[];
  providers: ProviderOutcome[];
  frames: FrameSample[];
  /** per-frame analysis series for charts */
  series?: { label: string; values: number[] }[];
  /** audio spectrogram snapshot data URL */
  spectrogram?: string;
  /** noise-residual visualisation data URL (still image or key frame) */
  residualUrl?: string;
  /** error-level-analysis map data URL */
  elaUrl?: string;
  previewUrl: string;
  sampleOf?: { label: string; expected: 'ai' | 'authentic' };
  notes: string[];
  sensitivity: Sensitivity;
  /** which decision rule produced the final probability */
  rule: 'definitive-ai' | 'definitive-real' | 'fingerprint' | 'burden-clean' | 'burden-single' | 'multi-family' | 'strict';
  strongFamilies: string[];
  /** OCR text found in the frame margins (if OCR ran) */
  ocrText?: string;
  durationMs: number;
}

export type ProgressFn = (stage: string, pct: number) => void;
