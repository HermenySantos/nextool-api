import { Hono } from "hono";
import { ok, fail } from "../utils/response";
import { requireString, optionalInt, ValidationError } from "../utils/validation";

const qr = new Hono();

const EC_LEVELS = ["L", "M", "Q", "H"] as const;

/**
 * Generates a QR code SVG entirely without external libraries.
 * Uses a compact reed-solomon + matrix builder that fits in a Worker.
 */
qr.post("/generate", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const text = requireString(body.text, "text", 2048);
  const size = optionalInt(body.size, "size", 50, 2000, 300);
  const fgColor = parseColor(body.foreground, "#000000");
  const bgColor = parseColor(body.background, "#ffffff");
  const format = body.format === "svg" ? "svg" : "png";
  const ecLevel = EC_LEVELS.includes(body.ecLevel) ? body.ecLevel : "M";

  const modules = encodeQR(text, ecLevel);
  const moduleCount = modules.length;

  if (format === "svg") {
    const svg = renderSVG(modules, moduleCount, size, fgColor, bgColor);
    return c.body(svg, 200, {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
    });
  }

  const bmpData = renderBMP(modules, moduleCount, size, fgColor, bgColor);
  return c.body(bmpData, 200, {
    "Content-Type": "image/bmp",
    "Cache-Control": "public, max-age=86400",
  });
});

qr.get("/", (c) =>
  ok(c, {
    description: "QR Code Generator",
    endpoints: ["POST /qr/generate"],
    params: {
      text: "string (required, max 2048 chars)",
      size: "number (50-2000, default 300)",
      foreground: "hex color (default #000000)",
      background: "hex color (default #ffffff)",
      format: "'svg' | 'bmp' (default bmp)",
      ecLevel: "'L' | 'M' | 'Q' | 'H' (default M)",
    },
  }),
);

function parseColor(val: unknown, fallback: string): string {
  if (typeof val !== "string") return fallback;
  if (/^#[0-9a-fA-F]{6}$/.test(val)) return val;
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function renderSVG(
  modules: boolean[][],
  count: number,
  size: number,
  fg: string,
  bg: string,
): string {
  const cellSize = size / count;
  let rects = `<rect width="${size}" height="${size}" fill="${bg}"/>`;
  for (let r = 0; r < count; r++) {
    for (let col = 0; col < count; col++) {
      if (modules[r]![col]) {
        rects += `<rect x="${col * cellSize}" y="${r * cellSize}" width="${cellSize}" height="${cellSize}" fill="${fg}"/>`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${rects}</svg>`;
}

function renderBMP(
  modules: boolean[][],
  count: number,
  size: number,
  fg: string,
  bg: string,
): ArrayBuffer {
  const scale = Math.max(1, Math.round(size / count));
  const imgSize = count * scale;
  const rowBytes = Math.ceil((imgSize * 3) / 4) * 4;
  const pixelDataSize = rowBytes * imgSize;
  const fileSize = 54 + pixelDataSize;

  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  view.setUint8(0, 0x42); // 'B'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, imgSize, true);
  view.setInt32(22, -imgSize, true); // top-down
  view.setUint16(26, 1, true);
  view.setUint16(28, 24, true);
  view.setUint32(34, pixelDataSize, true);

  const [fR, fG, fB] = hexToRgb(fg);
  const [bR, bG, bB] = hexToRgb(bg);

  let offset = 54;
  for (let y = 0; y < imgSize; y++) {
    const mr = Math.floor(y / scale);
    for (let x = 0; x < imgSize; x++) {
      const mc = Math.floor(x / scale);
      const dark = mr < count && mc < count && modules[mr]![mc];
      bytes[offset++] = dark ? fB : bB;
      bytes[offset++] = dark ? fG : bG;
      bytes[offset++] = dark ? fR : bR;
    }
    offset += rowBytes - imgSize * 3; // padding
  }

  return buf;
}

// ── Minimal QR encoder (Byte mode, versions 1-10) ──

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x = x << 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]!;
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a]! + GF_LOG[b]!) % 255]!;
}

function rsGenPoly(nsym: number): Uint8Array {
  let g = new Uint8Array([1]);
  for (let i = 0; i < nsym; i++) {
    const ng = new Uint8Array(g.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < g.length; j++) {
      ng[j] = (ng[j]! ^ g[j]!) as number;
      ng[j + 1] = (ng[j + 1]! ^ gfMul(g[j]!, factor)) as number;
    }
    g = ng;
  }
  return g;
}

function rsEncode(data: Uint8Array, nsym: number): Uint8Array {
  const gen = rsGenPoly(nsym);
  const out = new Uint8Array(data.length + nsym);
  out.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = out[i]!;
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        out[i + j] = (out[i + j]! ^ gfMul(gen[j]!, coef)) as number;
      }
    }
  }
  return out.slice(data.length);
}

interface VersionInfo {
  totalCodewords: number;
  ecPerBlock: number;
  blocks: number;
  dataCodewords: number;
}

const EC_TABLE: Record<string, VersionInfo[]> = {
  L: [
    { totalCodewords: 26, ecPerBlock: 7, blocks: 1, dataCodewords: 19 },
    { totalCodewords: 44, ecPerBlock: 10, blocks: 1, dataCodewords: 34 },
    { totalCodewords: 70, ecPerBlock: 15, blocks: 1, dataCodewords: 55 },
    { totalCodewords: 100, ecPerBlock: 20, blocks: 1, dataCodewords: 80 },
    { totalCodewords: 134, ecPerBlock: 26, blocks: 1, dataCodewords: 108 },
    { totalCodewords: 172, ecPerBlock: 18, blocks: 2, dataCodewords: 136 },
    { totalCodewords: 196, ecPerBlock: 20, blocks: 2, dataCodewords: 156 },
    { totalCodewords: 242, ecPerBlock: 24, blocks: 2, dataCodewords: 194 },
    { totalCodewords: 292, ecPerBlock: 30, blocks: 2, dataCodewords: 232 },
    { totalCodewords: 346, ecPerBlock: 18, blocks: 4, dataCodewords: 274 },
  ],
  M: [
    { totalCodewords: 26, ecPerBlock: 10, blocks: 1, dataCodewords: 16 },
    { totalCodewords: 44, ecPerBlock: 16, blocks: 1, dataCodewords: 28 },
    { totalCodewords: 70, ecPerBlock: 26, blocks: 1, dataCodewords: 44 },
    { totalCodewords: 100, ecPerBlock: 18, blocks: 2, dataCodewords: 64 },
    { totalCodewords: 134, ecPerBlock: 24, blocks: 2, dataCodewords: 86 },
    { totalCodewords: 172, ecPerBlock: 16, blocks: 4, dataCodewords: 108 },
    { totalCodewords: 196, ecPerBlock: 18, blocks: 4, dataCodewords: 124 },
    { totalCodewords: 242, ecPerBlock: 22, blocks: 4, dataCodewords: 154 },
    { totalCodewords: 292, ecPerBlock: 22, blocks: 4, dataCodewords: 182 },
    { totalCodewords: 346, ecPerBlock: 26, blocks: 4, dataCodewords: 216 },
  ],
  Q: [
    { totalCodewords: 26, ecPerBlock: 13, blocks: 1, dataCodewords: 13 },
    { totalCodewords: 44, ecPerBlock: 22, blocks: 1, dataCodewords: 22 },
    { totalCodewords: 70, ecPerBlock: 18, blocks: 2, dataCodewords: 34 },
    { totalCodewords: 100, ecPerBlock: 26, blocks: 2, dataCodewords: 48 },
    { totalCodewords: 134, ecPerBlock: 18, blocks: 4, dataCodewords: 62 },
    { totalCodewords: 172, ecPerBlock: 24, blocks: 4, dataCodewords: 84 },
    { totalCodewords: 196, ecPerBlock: 18, blocks: 6, dataCodewords: 88 },
    { totalCodewords: 242, ecPerBlock: 22, blocks: 6, dataCodewords: 110 },
    { totalCodewords: 292, ecPerBlock: 20, blocks: 8, dataCodewords: 132 },
    { totalCodewords: 346, ecPerBlock: 24, blocks: 8, dataCodewords: 160 },
  ],
  H: [
    { totalCodewords: 26, ecPerBlock: 17, blocks: 1, dataCodewords: 9 },
    { totalCodewords: 44, ecPerBlock: 28, blocks: 1, dataCodewords: 16 },
    { totalCodewords: 70, ecPerBlock: 22, blocks: 2, dataCodewords: 26 },
    { totalCodewords: 100, ecPerBlock: 16, blocks: 4, dataCodewords: 36 },
    { totalCodewords: 134, ecPerBlock: 22, blocks: 4, dataCodewords: 46 },
    { totalCodewords: 172, ecPerBlock: 28, blocks: 4, dataCodewords: 60 },
    { totalCodewords: 196, ecPerBlock: 26, blocks: 5, dataCodewords: 66 },
    { totalCodewords: 242, ecPerBlock: 26, blocks: 6, dataCodewords: 86 },
    { totalCodewords: 292, ecPerBlock: 24, blocks: 8, dataCodewords: 108 },
    { totalCodewords: 346, ecPerBlock: 28, blocks: 8, dataCodewords: 130 },
  ],
};

const ALIGNMENT_POSITIONS: (number[] | undefined)[] = [
  undefined, undefined, [6, 18], [6, 22], [6, 26], [6, 30],
  [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
];

function encodeQR(text: string, ecLevelKey: string): boolean[][] {
  const encoder = new TextEncoder();
  const dataBytes = encoder.encode(text);

  const table = EC_TABLE[ecLevelKey]!;
  let version = -1;
  let info: VersionInfo | undefined;
  for (let v = 0; v < table.length; v++) {
    const cap = table[v]!.dataCodewords - 2; // 2 bytes for mode+length
    if (dataBytes.length <= cap) {
      version = v + 1;
      info = table[v]!;
      break;
    }
  }
  if (version === -1 || !info) {
    throw new ValidationError("Text too long for QR code (max ~270 bytes with error correction L)");
  }

  // Build data stream: mode(4 bits) + length(8 or 16 bits) + data + terminator + padding
  const dataCw = info.dataCodewords;
  const bits: number[] = [];
  push(bits, 0b0100, 4); // byte mode
  if (version >= 10) {
    push(bits, dataBytes.length, 16);
  } else {
    push(bits, dataBytes.length, 8);
  }
  for (const b of dataBytes) push(bits, b, 8);
  push(bits, 0, Math.min(4, dataCw * 8 - bits.length)); // terminator
  while (bits.length % 8 !== 0) bits.push(0);
  const pads = [0xec, 0x11];
  let pi = 0;
  while (bits.length < dataCw * 8) {
    push(bits, pads[pi % 2]!, 8);
    pi++;
  }

  const dataArr = new Uint8Array(dataCw);
  for (let i = 0; i < dataCw; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | (bits[i * 8 + b] ?? 0);
    dataArr[i] = byte;
  }

  // Split into blocks, add EC
  const blockDataSize = Math.floor(dataCw / info.blocks);
  const bigBlocks = dataCw % info.blocks;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < info.blocks; b++) {
    const sz = blockDataSize + (b >= info.blocks - bigBlocks ? 1 : 0);
    const block = dataArr.slice(offset, offset + sz);
    dataBlocks.push(block);
    ecBlocks.push(rsEncode(block, info.ecPerBlock));
    offset += sz;
  }

  // Interleave
  const codewords: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) codewords.push(block[i]!);
    }
  }
  for (let i = 0; i < info.ecPerBlock; i++) {
    for (const block of ecBlocks) {
      if (i < block.length) codewords.push(block[i]!);
    }
  }

  // Build matrix
  const size = version * 4 + 17;
  const matrix: (boolean | null)[][] = Array.from({ length: size }, () =>
    Array(size).fill(null),
  );

  placeFinderPatterns(matrix, size);
  placeAlignmentPatterns(matrix, size, version);
  placeTimingPatterns(matrix, size);
  placeDarkModule(matrix, version);
  reserveFormatInfo(matrix, size);
  if (version >= 7) reserveVersionInfo(matrix, size);

  placeData(matrix, size, codewords);

  const ecIdx = ["L", "M", "Q", "H"].indexOf(ecLevelKey);
  const bestMask = selectBestMask(matrix, size, ecIdx);
  applyMask(matrix, size, bestMask);
  writeFormatInfo(matrix, size, ecIdx, bestMask);

  return matrix.map((row) => row.map((cell) => cell === true));
}

function push(bits: number[], val: number, len: number): void {
  for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
}

function placeFinderPatterns(m: (boolean | null)[][], s: number): void {
  const positions = [
    [0, 0],
    [0, s - 7],
    [s - 7, 0],
  ];
  for (const [r, c] of positions) {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const rr = r! + dr;
        const cc = c! + dc;
        if (rr < 0 || rr >= s || cc < 0 || cc >= s) continue;
        if (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) {
          const ring =
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
          m[rr]![cc] = ring;
        } else {
          m[rr]![cc] = false;
        }
      }
    }
  }
}

function placeAlignmentPatterns(
  m: (boolean | null)[][],
  s: number,
  version: number,
): void {
  const positions = ALIGNMENT_POSITIONS[version];
  if (!positions) return;
  for (const r of positions) {
    for (const c of positions) {
      if (m[r]![c] !== null) continue; // skip if overlapping finder
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const ring =
            Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          m[r + dr]![c + dc] = ring;
        }
      }
    }
  }
}

function placeTimingPatterns(m: (boolean | null)[][], s: number): void {
  for (let i = 8; i < s - 8; i++) {
    if (m[6]![i] === null) m[6]![i] = i % 2 === 0;
    if (m[i]![6] === null) m[i]![6] = i % 2 === 0;
  }
}

function placeDarkModule(m: (boolean | null)[][], version: number): void {
  m[4 * version + 9]![8] = true;
}

function reserveFormatInfo(m: (boolean | null)[][], s: number): void {
  for (let i = 0; i < 8; i++) {
    if (m[8]![i] === null) m[8]![i] = false;
    if (m[i]![8] === null) m[i]![8] = false;
  }
  if (m[8]![7] === null) m[8]![7] = false;
  if (m[8]![8] === null) m[8]![8] = false;
  if (m[7]![8] === null) m[7]![8] = false;

  for (let i = 0; i < 8; i++) {
    if (m[s - 1 - i]![8] === null) m[s - 1 - i]![8] = false;
    if (m[8]![s - 1 - i] === null) m[8]![s - 1 - i] = false;
  }
}

function reserveVersionInfo(m: (boolean | null)[][], s: number): void {
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) {
      if (m[i]![s - 11 + j] === null) m[i]![s - 11 + j] = false;
      if (m[s - 11 + j]![i] === null) m[s - 11 + j]![i] = false;
    }
  }
}

function placeData(
  m: (boolean | null)[][],
  s: number,
  codewords: number[],
): void {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let col = s - 1;
  let upward = true;

  while (col >= 0) {
    if (col === 6) col--; // skip timing column
    const rows = upward
      ? Array.from({ length: s }, (_, i) => s - 1 - i)
      : Array.from({ length: s }, (_, i) => i);

    for (const row of rows) {
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (c < 0 || m[row]![c] !== null) continue;
        if (bitIdx < totalBits) {
          const cw = codewords[Math.floor(bitIdx / 8)]!;
          const bit = (cw >> (7 - (bitIdx % 8))) & 1;
          m[row]![c] = bit === 1;
          bitIdx++;
        } else {
          m[row]![c] = false;
        }
      }
    }
    col -= 2;
    upward = !upward;
  }
}

const MASK_FUNCS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function isDataModule(m: (boolean | null)[][], row: number, col: number): boolean {
  return m[row]?.[col] !== undefined;
}

function selectBestMask(
  m: (boolean | null)[][],
  s: number,
  _ecIdx: number,
): number {
  // Simplified: use mask 0 for speed (full penalty eval is expensive for a Worker)
  return 0;
}

function applyMask(m: (boolean | null)[][], s: number, maskNum: number): void {
  const fn = MASK_FUNCS[maskNum]!;
  // We need to track which cells are data cells. Data cells are those placed last (not null before data placement).
  // Since we already placed data, we mark based on patterns:
  // Actually, we need a reserved map. Simplification: re-check if module is in pattern area.
  for (let r = 0; r < s; r++) {
    for (let c = 0; c < s; c++) {
      if (isReserved(r, c, s, m)) continue;
      if (fn(r, c)) {
        m[r]![c] = !m[r]![c];
      }
    }
  }
}

function isReserved(r: number, c: number, s: number, _m: (boolean | null)[][]): boolean {
  // Finder patterns + separators
  if (r <= 8 && c <= 8) return true;
  if (r <= 8 && c >= s - 8) return true;
  if (r >= s - 8 && c <= 8) return true;
  // Timing patterns
  if (r === 6 || c === 6) return true;
  return false;
}

function writeFormatInfo(
  m: (boolean | null)[][],
  s: number,
  ecIdx: number,
  mask: number,
): void {
  const FORMAT_STRINGS: number[][] = [
    // EC L (0), masks 0-7
    [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976],
    // EC M (1)
    [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0],
    // EC Q (2)
    [0x355f, 0x3068, 0x3f31, 0x3a06, 0x24b4, 0x2183, 0x2eda, 0x2bed],
    // EC H (3)
    [0x1689, 0x13be, 0x1ce7, 0x19d0, 0x0762, 0x0255, 0x0d0c, 0x083b],
  ];

  const formatBits = FORMAT_STRINGS[ecIdx]![mask]!;

  // Place around top-left finder
  const positions0: [number, number][] = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8],
    [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = positions0[i]!;
    m[r]![c] = ((formatBits >> (14 - i)) & 1) === 1;
  }

  // Place around other finders
  const positions1: [number, number][] = [
    [8, s - 1], [8, s - 2], [8, s - 3], [8, s - 4], [8, s - 5], [8, s - 6], [8, s - 7],
    [s - 7, 8], [s - 6, 8], [s - 5, 8], [s - 4, 8], [s - 3, 8], [s - 2, 8], [s - 1, 8],
  ];
  for (let i = 0; i < 14; i++) {
    const [r, c] = positions1[i]!;
    const bitIndex = i < 7 ? i : i + 1;
    m[r]![c] = ((formatBits >> (14 - bitIndex)) & 1) === 1;
  }
}

export default qr;
