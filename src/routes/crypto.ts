import { Hono } from "hono";
import { ok, fail } from "../utils/response";
import { requireString } from "../utils/validation";

const cryptoRouter = new Hono();

cryptoRouter.post("/hash", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.text, "text");
  const algorithm = (body.algorithm as string)?.toUpperCase() || "SHA-256";

  const supported = ["MD5", "SHA-1", "SHA-256", "SHA-512"] as const;
  type SupportedAlgo = (typeof supported)[number];

  if (!supported.includes(algorithm as SupportedAlgo)) {
    return fail(c, "INVALID_ALGO", `Supported algorithms: ${supported.join(", ")}`, 422);
  }

  const encoder = new TextEncoder();
  const data = encoder.encode(input);

  if (algorithm === "MD5") {
    const hash = md5(data);
    return ok(c, { algorithm: "MD5", hash, input_length: input.length });
  }

  const hashBuffer = await crypto.subtle.digest(algorithm, data);
  const hash = bufToHex(hashBuffer);
  return ok(c, { algorithm, hash, input_length: input.length });
});

cryptoRouter.post("/encode", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const input = requireString(body.text, "text");
  const method = (body.method as string)?.toLowerCase() || "base64";

  switch (method) {
    case "base64": {
      const encoded = btoa(
        String.fromCharCode(...new TextEncoder().encode(input)),
      );
      return ok(c, { method: "base64", encoded });
    }
    case "base64_decode": {
      try {
        const decoded = new TextDecoder().decode(
          Uint8Array.from(atob(input), (ch) => ch.charCodeAt(0)),
        );
        return ok(c, { method: "base64_decode", decoded });
      } catch {
        return fail(c, "DECODE_ERROR", "Invalid Base64 string", 422);
      }
    }
    case "url": {
      return ok(c, { method: "url_encode", encoded: encodeURIComponent(input) });
    }
    case "url_decode": {
      try {
        return ok(c, { method: "url_decode", decoded: decodeURIComponent(input) });
      } catch {
        return fail(c, "DECODE_ERROR", "Invalid URL-encoded string", 422);
      }
    }
    default:
      return fail(
        c,
        "INVALID_METHOD",
        "Supported methods: base64, base64_decode, url, url_decode",
        422,
      );
  }
});

cryptoRouter.post("/jwt-decode", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const token = requireString(body.token, "token", 10000);

  const parts = token.split(".");
  if (parts.length !== 3) {
    return fail(c, "INVALID_JWT", "JWT must have 3 parts separated by dots", 422);
  }

  try {
    const header = JSON.parse(b64UrlDecode(parts[0]!));
    const payload = JSON.parse(b64UrlDecode(parts[1]!));

    const result: Record<string, unknown> = { header, payload };

    if (typeof payload.exp === "number") {
      result.expired = payload.exp * 1000 < Date.now();
      result.expiresAt = new Date(payload.exp * 1000).toISOString();
    }
    if (typeof payload.iat === "number") {
      result.issuedAt = new Date(payload.iat * 1000).toISOString();
    }

    return ok(c, result);
  } catch {
    return fail(c, "DECODE_ERROR", "Failed to decode JWT parts", 422);
  }
});

cryptoRouter.get("/", (c) =>
  ok(c, {
    description: "Hash & Encode utilities",
    endpoints: [
      "POST /crypto/hash - Generate hash (MD5, SHA-1, SHA-256, SHA-512)",
      "POST /crypto/encode - Base64/URL encode/decode",
      "POST /crypto/jwt-decode - Decode JWT token (no verification)",
    ],
  }),
);

function bufToHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function b64UrlDecode(s: string): string {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4;
  const full = pad ? padded + "=".repeat(4 - pad) : padded;
  return new TextDecoder().decode(
    Uint8Array.from(atob(full), (ch) => ch.charCodeAt(0)),
  );
}

/* Compact MD5 implementation */
function md5(input: Uint8Array): string {
  const msgLen = input.length;
  const bitLen = msgLen * 8;

  const paddedLen = ((msgLen + 8) >>> 6) * 64 + 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(input);
  padded[msgLen] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLen & 0xffffffff, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const S: number[][] = [
    [7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21],
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(2 ** 32 * Math.abs(Math.sin(i + 1)));
  }

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0, B = b0, C = c0, D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }

      F = (F + A + K[i]! + M[g]!) | 0;
      A = D;
      D = C;
      C = B;
      const s = S[Math.floor(i / 16)]![i % 4]!;
      B = (B + ((F << s) | (F >>> (32 - s)))) | 0;
    }

    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }

  const result = new Uint8Array(16);
  const rv = new DataView(result.buffer);
  rv.setUint32(0, a0, true);
  rv.setUint32(4, b0, true);
  rv.setUint32(8, c0, true);
  rv.setUint32(12, d0, true);

  return [...result].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default cryptoRouter;
