import { Hono } from "hono";
import { ok, fail } from "../utils/response";
import { requireString } from "../utils/validation";

const color = new Hono();

color.post("/convert", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.color, "color", 50);
  const parsed = parseAnyColor(input);

  if (!parsed) {
    return fail(
      c,
      "INVALID_COLOR",
      "Could not parse color. Accepted formats: #hex, rgb(r,g,b), hsl(h,s%,l%)",
      422,
    );
  }

  const { r, g, b } = parsed;
  const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
  const hsl = rgbToHsl(r, g, b);
  const cmyk = rgbToCmyk(r, g, b);

  return ok(c, {
    input,
    hex,
    rgb: { r, g, b },
    hsl: { h: hsl.h, s: hsl.s, l: hsl.l },
    cmyk,
    css: {
      hex,
      rgb: `rgb(${r}, ${g}, ${b})`,
      hsl: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
    },
    luminance: relativeLuminance(r, g, b),
  });
});

color.post("/contrast", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const fg = parseAnyColor(requireString(body.foreground, "foreground", 50));
  const bg = parseAnyColor(requireString(body.background, "background", 50));

  if (!fg || !bg) {
    return fail(c, "INVALID_COLOR", "Both foreground and background must be valid colors", 422);
  }

  const l1 = relativeLuminance(fg.r, fg.g, fg.b);
  const l2 = relativeLuminance(bg.r, bg.g, bg.b);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  const rounded = Math.round(ratio * 100) / 100;

  return ok(c, {
    ratio: rounded,
    ratioString: `${rounded}:1`,
    wcag: {
      aa: { normal: ratio >= 4.5, large: ratio >= 3 },
      aaa: { normal: ratio >= 7, large: ratio >= 4.5 },
    },
  });
});

color.get("/", (c) =>
  ok(c, {
    description: "Color Converter & Contrast Checker",
    endpoints: [
      "POST /color/convert - Convert between HEX, RGB, HSL, CMYK",
      "POST /color/contrast - Check WCAG contrast ratio",
    ],
  }),
);

interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseAnyColor(s: string): RGB | null {
  const trimmed = s.trim().toLowerCase();

  // #hex
  const hexMatch = trimmed.match(
    /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/,
  );
  if (hexMatch) {
    return {
      r: parseInt(hexMatch[1]!, 16),
      g: parseInt(hexMatch[2]!, 16),
      b: parseInt(hexMatch[3]!, 16),
    };
  }

  // #short hex
  const shortHex = trimmed.match(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (shortHex) {
    return {
      r: parseInt(shortHex[1]! + shortHex[1]!, 16),
      g: parseInt(shortHex[2]! + shortHex[2]!, 16),
      b: parseInt(shortHex[3]! + shortHex[3]!, 16),
    };
  }

  // rgb(r, g, b)
  const rgbMatch = trimmed.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (rgbMatch) {
    return {
      r: clamp(parseInt(rgbMatch[1]!), 0, 255),
      g: clamp(parseInt(rgbMatch[2]!), 0, 255),
      b: clamp(parseInt(rgbMatch[3]!), 0, 255),
    };
  }

  // hsl(h, s%, l%)
  const hslMatch = trimmed.match(
    /^hsl\(\s*(\d+)\s*,\s*(\d+)%?\s*,\s*(\d+)%?\s*\)$/,
  );
  if (hslMatch) {
    return hslToRgb(
      parseInt(hslMatch[1]!) % 360,
      clamp(parseInt(hslMatch[2]!), 0, 100),
      clamp(parseInt(hslMatch[3]!), 0, 100),
    );
  }

  return null;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const sn = s / 100, ln = l / 100;
  if (sn === 0) { const v = Math.round(ln * 255); return { r: v, g: v, b: v }; }
  const hue2rgb = (p: number, q: number, t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const hn = h / 360;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

function rgbToCmyk(r: number, g: number, b: number): { c: number; m: number; y: number; k: number } {
  if (r === 0 && g === 0 && b === 0) return { c: 0, m: 0, y: 0, k: 100 };
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  const c = (1 - rn - k) / (1 - k);
  const m = (1 - gn - k) / (1 - k);
  const y = (1 - bn - k) / (1 - k);
  return {
    c: Math.round(c * 100),
    m: Math.round(m * 100),
    y: Math.round(y * 100),
    k: Math.round(k * 100),
  };
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return Math.round((0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)) * 10000) / 10000;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export default color;
