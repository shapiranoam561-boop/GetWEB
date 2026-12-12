/** Container / provenance inspection: EXIF, XMP, PNG text chunks, C2PA/JUMBF markers, generator strings. */

export interface MetaFinding {
  exif: Record<string, string>;
  hasExif: boolean;
  cameraMake?: string;
  cameraModel?: string;
  software?: string;
  hasCameraFields: boolean;
  c2pa: boolean;
  /** true only when an IPTC/C2PA digital-source-type says the media was algorithmically generated */
  c2paAiAssertion: boolean;
  generatorTags: string[];
  /** IPTC "compositeWithTrainedAlgorithmicMedia" or an AI-editing tool name: parts of a (possibly real) capture were AI-edited */
  aiEdited: boolean;
  aiEditTags: string[];
  /** PNG 'parameters' / ComfyUI 'prompt' style generation metadata */
  generationParams: boolean;
  editedBy: string[];
  format: string;
  notes: string[];
  /** 0..1 — how much independent camera-hardware evidence the headers carry */
  /** estimated JPEG quality (0-100) from the luminance quantisation table */
  jpegQuality?: number;
  cameraProof: number;
  cameraSummary: string;
  /** EXIF fields that contradict each other (e.g. Make=Apple with a Samsung model) */
  exifInconsistent: boolean;
  /** MP4/MOV camera tags such as com.apple.quicktime.model */
  videoCameraTag?: string;
}

const GEN_RE = /\b(midjourney|dall[\s·\-_.]?e(?:[\s-]?[23])?|openai|adobe firefly|firefly|stable[\s_-]?diffusion|sdxl|comfyui|automatic1111|invokeai|novelai|leonardo\.ai|ideogram|google imagen|imagen[\s-]?\d|gemini|flux\.1|black forest labs|runwayml?|sora|pika labs|kling|luma dream machine|synthid|bing image creator|craiyon|nightcafe|dreamstudio|playground ?ai|civitai|hailuo|veo ?[23])\b/i;
/** fully generated: IPTC digital-source-type "trainedAlgorithmicMedia" / "algorithmicMedia" (not the "composite…" variant), C2PA ai_generated */
const AI_SRC_RE = /((?<!compositeWith)trainedAlgorithmicMedia|(?<![a-z])algorithmicMedia|c2pa\.ai_generated|ai[_-]?generated)/i;
/** AI-assisted edit of a capture (Photoshop generative fill, phone "magic eraser"-style tools): not evidence that the whole file is generated */
const AI_EDIT_RE = /(compositeWithTrainedAlgorithmicMedia|compositeSynthetic|generative fill|magic editor|magic eraser|edited with (?:google )?ai)/i;
/** tool names that appear in both generated files and AI-assisted edits of real photos */
const AMBIGUOUS_GEN = /^(adobe firefly|firefly|gemini|openai|synthid)$/i;
const EDITOR_RE = /(photoshop|lightroom|gimp|affinity|canva|snapseed|facetune|picsart|capture one|paint\.net)/i;

const latin1 = (b: Uint8Array, s = 0, e = b.length) => {
  let out = '';
  for (let i = s; i < e; i += 8192) out += String.fromCharCode.apply(null, Array.from(b.subarray(i, Math.min(e, i + 8192))));
  return out;
};

const STD_LUM_AVG = [16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99].reduce((a, b) => a + b, 0) / 64;

const TAGS: Record<number, string> = {
  0x010f: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0x0132: 'DateTime', 0x013b: 'Artist',
  0x8298: 'Copyright', 0x829a: 'ExposureTime', 0x829d: 'FNumber', 0x8827: 'ISO', 0x9003: 'DateTimeOriginal',
  0x920a: 'FocalLength', 0xa434: 'LensModel', 0xa431: 'BodySerialNumber', 0x010e: 'ImageDescription', 0x0112: 'Orientation', 0xa433: 'LensMake', 0xa432: 'LensSpecification', 0xa405: 'FocalLengthIn35mm', 0x9209: 'Flash', 0x9207: 'MeteringMode', 0x9204: 'ExposureBias', 0x9201: 'ShutterSpeedValue', 0x9202: 'ApertureValue', 0xa402: 'ExposureMode', 0x9286: 'UserComment',
};

function parseTiff(b: Uint8Array, base: number, out: Record<string, string>) {
  const le = b[base] === 0x49;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o: number) => dv.getUint16(o, le);
  const u32 = (o: number) => dv.getUint32(o, le);
  const visit = (ifd: number, depth: number) => {
    if (depth > 3 || base + ifd + 2 > b.length) return;
    const n = u16(base + ifd);
    for (let i = 0; i < n && i < 200; i++) {
      const e = base + ifd + 2 + i * 12;
      if (e + 12 > b.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      if (tag === 0x8769 || tag === 0x8825) { visit(u32(e + 8), depth + 1); if (tag === 0x8825) out.GPS = 'present'; continue; }
      if (tag === 0x927c) { // MakerNote: keep only a fingerprint of its header (Apple / Samsung / Google / Canon ...)
        const o = count > 4 ? base + u32(e + 8) : e + 8;
        out.MakerNote = latin1(b, o, Math.min(b.length, o + 12)).replace(/[^\x20-\x7e]/g, '').slice(0, 10) || `${count} bytes`;
        continue;
      }
      const name = TAGS[tag];
      if (!name) continue;
      const size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as Record<number, number>)[type] ?? 1;
      const bytes = size * count;
      const off = bytes > 4 ? base + u32(e + 8) : e + 8;
      if (off + bytes > b.length) continue;
      if (type === 2) out[name] = latin1(b, off, off + Math.max(0, count - 1)).replace(/\0.*/, '').trim();
      else if (type === 3) out[name] = String(u16(off));
      else if (type === 4) out[name] = String(u32(off));
      else if (type === 5) { const d = u32(off + 4); out[name] = d ? String(+(u32(off) / d).toFixed(4)) : '0'; }
    }
  };
  visit(u32(base + 4), 0);
}

export function inspectMetadata(buf: ArrayBuffer, mime: string, name: string): MetaFinding {
  const b = new Uint8Array(buf);
  const f: MetaFinding = { exif: {}, hasExif: false, hasCameraFields: false, c2pa: false, c2paAiAssertion: false, generatorTags: [], aiEdited: false, aiEditTags: [], generationParams: false, editedBy: [], format: 'unknown', notes: [], cameraProof: 0, cameraSummary: '', exifInconsistent: false };
  const textBlobs: string[] = [];

  if (b[0] === 0xff && b[1] === 0xd8) {
    f.format = 'JPEG';
    let p = 2;
    while (p + 4 < b.length && b[p] === 0xff) {
      const m = b[p + 1];
      if (m === 0xda || m === 0xd9) break;
      const len = (b[p + 2] << 8) | b[p + 3];
      const seg = p + 4;
      if (m === 0xdb && f.jpegQuality === undefined && b[seg] >> 4 === 0) {
        let sum = 0; for (let i = 0; i < 64; i++) sum += b[seg + 1 + i];
        const scale = (100 * (sum / 64)) / STD_LUM_AVG;
        f.jpegQuality = Math.max(1, Math.min(100, Math.round(scale > 100 ? 5000 / scale : (200 - scale) / 2)));
      }
      if (m === 0xe1) {
        if (latin1(b, seg, seg + 6) === 'Exif\0\0') { f.hasExif = true; try { parseTiff(b, seg + 6, f.exif); } catch { /* corrupt EXIF */ } }
        else textBlobs.push(latin1(b, seg, Math.min(p + 2 + len, seg + 65536)));
      } else if (m === 0xeb) {
        const s = latin1(b, seg, Math.min(p + 2 + len, seg + 4096));
        if (/jumb|c2pa|JUMBF/i.test(s)) f.c2pa = true;
        textBlobs.push(s);
      } else if (m === 0xfe || m === 0xed || m === 0xe0 || m === 0xec) textBlobs.push(latin1(b, seg, Math.min(p + 2 + len, seg + 2048)));
      p += 2 + len;
    }
  } else if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    f.format = 'PNG';
    let p = 8;
    const dv = new DataView(buf);
    while (p + 12 <= b.length) {
      const len = dv.getUint32(p), type = latin1(b, p + 4, p + 8);
      const d = p + 8;
      if (type === 'tEXt' || type === 'iTXt') {
        const s = latin1(b, d, Math.min(d + len, d + 65536));
        textBlobs.push(s);
        const key = s.split('\0')[0];
        if (/^(parameters|prompt|workflow|Dream|sd-metadata|invokeai|Comment|Description|Software)$/i.test(key) && key !== 'Software') {
          if (/steps:|sampler|cfg scale|"class_type"|seed|negative prompt/i.test(s)) f.generationParams = true;
        }
        if (key === 'Software') f.exif.Software = s.split('\0').slice(1).join(' ').trim();
      } else if (type === 'eXIf') { f.hasExif = true; try { parseTiff(b, d, f.exif); } catch { /* ignore */ } }
      else if (type === 'caBX') f.c2pa = true;
      else if (type === 'zTXt') textBlobs.push(latin1(b, d, Math.min(d + 80, d + len)));
      if (type === 'IDAT' && len > 0 && p > 200000) break;
      if (type === 'IEND') break;
      p += 12 + len;
    }
  } else if (latin1(b, 0, 4) === 'RIFF' && latin1(b, 8, 12) === 'WEBP') {
    f.format = 'WEBP';
    let p = 12;
    const dv = new DataView(buf);
    while (p + 8 <= b.length) {
      const type = latin1(b, p, p + 4), len = dv.getUint32(p + 4, true);
      if (type === 'EXIF') { f.hasExif = true; try { parseTiff(b, p + 8 + (latin1(b, p + 8, p + 14) === 'Exif\0\0' ? 6 : 0), f.exif); } catch { /* ignore */ } }
      else if (type === 'XMP ') textBlobs.push(latin1(b, p + 8, Math.min(p + 8 + len, p + 8 + 65536)));
      p += 8 + len + (len & 1);
    }
  } else if (/video|audio/.test(mime) || /\.(mp4|mov|webm|m4v|mkv|wav|mp3|ogg|m4a)$/i.test(name)) {
    f.format = /webm|mkv/i.test(mime + name) ? 'Matroska/WebM' : /wav/i.test(mime + name) ? 'WAV' : /mp4|mov|m4v|m4a/i.test(mime + name) ? 'ISO-BMFF' : 'container';
    const head = latin1(b, 0, Math.min(b.length, 1 << 20));
    const tail = b.length > 3 << 20 ? latin1(b, b.length - (1 << 20), b.length) : '';
    textBlobs.push(head, tail);
    if (/c2pa|jumb/i.test(head + tail)) f.c2pa = true;
  }

  // Only printable runs (>= 8 chars) are searched: raw binary must never match a generator name by accident.
  const runsOf = (t: string) => (t.match(/[\x20-\x7e]{8,}/g) ?? []).join('\n');
  const all = runsOf(textBlobs.join('\n'));
  if (/c2pa|jumbf/i.test(all)) f.c2pa = true;
  if (f.c2pa && AI_SRC_RE.test(all)) f.c2paAiAssertion = true;
  if (AI_SRC_RE.test(all)) f.c2paAiAssertion = true;
  const gm = new Set<string>();
  const hay = all + '\n' + Object.values(f.exif).join('\n');
  for (const m of hay.matchAll(new RegExp(GEN_RE.source, 'gi'))) gm.add(m[1].toLowerCase());
  // "Lavf"/"libvpx" etc. are ordinary encoders, not generators
  f.generatorTags = [...gm].filter((g) => !AMBIGUOUS_GEN.test(g));
  const editTags = new Set<string>([...gm].filter((g) => AMBIGUOUS_GEN.test(g)));
  for (const m of all.matchAll(new RegExp(AI_EDIT_RE.source, 'gi'))) editTags.add(m[1]);
  f.aiEditTags = [...editTags];
  f.aiEdited = f.aiEditTags.length > 0 && !f.c2paAiAssertion && !f.generationParams && !f.generatorTags.length;
  const ed = new Set<string>();
  for (const m of hay.matchAll(new RegExp(EDITOR_RE.source, 'gi'))) ed.add(m[1].toLowerCase());
  f.editedBy = [...ed];
  f.cameraMake = f.exif.Make; f.cameraModel = f.exif.Model; f.software = f.exif.Software;
  const vt = hay.match(/com\.apple\.quicktime\.(?:make|model)|\biPhone ?[0-9]{1,2}[\w ]{0,12}|\bSM-[A-Z][0-9]{3}[A-Z0-9]?\b|\bPixel [0-9]{1,2}[\w ]{0,6}|\bGalaxy S[0-9]{1,2}[\w ]{0,6}/);
  if (vt && f.format !== 'JPEG' && f.format !== 'PNG' && f.format !== 'WEBP') f.videoCameraTag = vt[0].trim();
  f.hasCameraFields = !!(f.exif.Make && f.exif.Model && (f.exif.ExposureTime || f.exif.FNumber || f.exif.ISO || f.exif.DateTimeOriginal));
  // ---- camera-proof scoring: independent hardware evidence, never a single tag
  const x = f.exif;
  const make = (x.Make ?? '').toLowerCase(), model = (x.Model ?? '').toLowerCase();
  const knownMake = /(apple|samsung|google|canon|nikon|sony|fujifilm|panasonic|olympus|om digital|leica|xiaomi|huawei|oppo|vivo|oneplus|motorola|lg|nokia|honor|realme|ricoh|pentax|gopro|dji|hasselblad|sigma)/.test(make);
  const exposureFields = ['ExposureTime', 'FNumber', 'ISO', 'FocalLength'].filter((k) => x[k]).length;
  let proof = 0;
  if (make && model) proof += knownMake ? 0.3 : 0.15;
  proof += Math.min(0.3, exposureFields * 0.1);
  if (x.LensModel || x.LensSpecification || x.FocalLengthIn35mm) proof += 0.1;
  if (x.DateTimeOriginal) proof += 0.08;
  if (x.GPS) proof += 0.07;
  if (x.MakerNote) proof += /apple ios/i.test(x.MakerNote) ? 0.15 : 0.1;
  if (x.Orientation) proof += 0.03;
  f.exifInconsistent = !!((/apple/.test(make) && model && !/(iphone|ipad|ipod|apple)/.test(model)) || (/samsung/.test(make) && model && !/(sm-|galaxy|samsung|gt-)/.test(model)) || (/google/.test(make) && model && !/(pixel|google|nexus)/.test(model)));
  if (f.exifInconsistent) proof *= 0.3;
  if (f.videoCameraTag) proof = Math.max(proof, 0.45);
  f.cameraProof = Math.min(1, proof);
  const fmtExp = (v?: string) => { const n = v ? parseFloat(v) : NaN; return n > 0 && n < 1 ? `1/${Math.round(1 / n)}s` : v ? `${v}s` : ''; };
  f.cameraSummary = [x.Make && x.Model ? (x.Model.toLowerCase().startsWith(x.Make.toLowerCase()) ? x.Model : `${x.Make} ${x.Model}`) : f.videoCameraTag ?? '', x.LensModel, x.FNumber && `f/${x.FNumber}`, fmtExp(x.ExposureTime), x.ISO && `ISO ${x.ISO}`, x.FocalLength && `${x.FocalLength}mm`, x.GPS && 'GPS', x.MakerNote && 'MakerNote'].filter(Boolean).join(' · ');
  return f;
}
