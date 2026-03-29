import { describe, it, expect, vi } from "vitest";
import app from "../src/index";

const jsonHeaders = { "Content-Type": "application/json" };

function post(path: string, body: Record<string, unknown>): Promise<Response> {
  return app.request(path, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(body),
  });
}

describe("NexTool API", () => {
  describe("root / and /health", () => {
    it("GET / returns API metadata", async () => {
      const res = await app.request("/");
      expect(res.status).toBe(200);
      const json = (await res.json()) as { name: string; version: string; endpoints: Record<string, string> };
      expect(json.name).toBe("NexTool API");
      expect(json.version).toBe("1.0.0");
      expect(json.endpoints).toBeDefined();
    });

    it("GET /health returns ok status", async () => {
      const res = await app.request("/health");
      expect(res.status).toBe(200);
      const json = (await res.json()) as { status: string; timestamp: string };
      expect(json.status).toBe("ok");
      expect(json.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  describe("POST /qr/generate", () => {
    it("returns SVG when format is svg", async () => {
      const res = await post("/qr/generate", { text: "https://nextool.dev", format: "svg", size: 200 });
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toContain("image/svg+xml");
      const text = await res.text();
      expect(text).toContain("<svg");
      expect(text).toContain("xmlns");
    });

    it("returns BMP by default", async () => {
      const res = await post("/qr/generate", { text: "hi" });
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toContain("image/bmp");
      const buf = await res.arrayBuffer();
      expect(buf.byteLength).toBeGreaterThan(100);
    });

    it("returns 422 when text is missing", async () => {
      const res = await post("/qr/generate", {});
      expect(res.status).toBe(422);
      const json = (await res.json()) as { success: boolean; error?: { code: string } };
      expect(json.success).toBe(false);
      expect(json.error?.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("GET /meta/extract", () => {
    it("extracts meta from https://example.com", async () => {
      const html =
        '<!DOCTYPE html><html><head><title>Example Domain</title>' +
        '<meta name="description" content="Illustrative examples">' +
        '<link rel="icon" href="/favicon.ico">' +
        '</head><body></body></html>';
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(html, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );
      try {
        const res = await app.request("/meta/extract?url=https%3A%2F%2Fexample.com");
        expect(res.status).toBe(200);
        const json = (await res.json()) as {
          success: boolean;
          data?: { url: string; title: string | null; favicon: string | null };
        };
        expect(json.success).toBe(true);
        expect(json.data?.url).toBe("https://example.com");
        expect(json.data?.title).toBe("Example Domain");
        expect(json.data?.description).toBe("Illustrative examples");
        expect(json.data?.favicon).toContain("favicon");
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it("returns 422 when url is missing", async () => {
      const res = await app.request("/meta/extract");
      expect(res.status).toBe(422);
      const json = (await res.json()) as { success: boolean };
      expect(json.success).toBe(false);
    });
  });

  describe("POST /text/analyze", () => {
    it("counts words and sentences for sample text", async () => {
      const sample = "one two three four. five six seven eight.\n\nSecond block.";
      const res = await post("/text/analyze", { text: sample });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: {
          words: number;
          sentences: number;
          paragraphs: number;
          characters: number;
          readability: { fleschReadingEase: number };
        };
      };
      expect(json.success).toBe(true);
      expect(json.data?.words).toBe(10);
      expect(json.data?.sentences).toBe(3);
      expect(json.data?.paragraphs).toBe(2);
      expect(json.data?.characters).toBe(sample.length);
      expect(json.data?.readability.fleschReadingEase).toBeDefined();
    });

    it("returns 422 when text is missing", async () => {
      const res = await post("/text/analyze", {});
      expect(res.status).toBe(422);
      const json = (await res.json()) as { success: boolean };
      expect(json.success).toBe(false);
    });
  });

  describe("POST /text/slug", () => {
    it("generates a URL slug", async () => {
      const res = await post("/text/slug", { text: "Hello World — Café" });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { original: string; slug: string };
      };
      expect(json.success).toBe(true);
      expect(json.data?.original).toBe("Hello World — Café");
      expect(json.data?.slug).toMatch(/^[a-z0-9-]+$/);
      expect(json.data?.slug).toContain("hello");
    });
  });

  describe("POST /crypto/hash", () => {
    it("computes SHA-256", async () => {
      const res = await post("/crypto/hash", { text: "test", algorithm: "SHA-256" });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { algorithm: string; hash: string; input_length: number };
      };
      expect(json.success).toBe(true);
      expect(json.data?.algorithm).toBe("SHA-256");
      expect(json.data?.hash).toBe(
        "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      );
      expect(json.data?.input_length).toBe(4);
    });

    it("computes MD5", async () => {
      const res = await post("/crypto/hash", { text: "test", algorithm: "MD5" });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { algorithm: string; hash: string };
      };
      expect(json.success).toBe(true);
      expect(json.data?.algorithm).toBe("MD5");
      expect(json.data?.hash).toBe("098f6bcd4621d373cade4e832627b4f6");
    });
  });

  describe("POST /crypto/encode", () => {
    it("base64 encodes", async () => {
      const res = await post("/crypto/encode", { text: "hello", method: "base64" });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { method: string; encoded: string };
      };
      expect(json.success).toBe(true);
      expect(json.data?.encoded).toBe("aGVsbG8=");
    });

    it("base64 decodes", async () => {
      const res = await post("/crypto/encode", { text: "aGVsbG8=", method: "base64_decode" });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { method: string; decoded: string };
      };
      expect(json.success).toBe(true);
      expect(json.data?.decoded).toBe("hello");
    });
  });

  describe("POST /crypto/jwt-decode", () => {
    const sampleJwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

    it("decodes header and payload", async () => {
      const res = await post("/crypto/jwt-decode", { token: sampleJwt });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { header: { alg: string; typ: string }; payload: { sub: string; name: string } };
      };
      expect(json.success).toBe(true);
      expect(json.data?.header.alg).toBe("HS256");
      expect(json.data?.payload.sub).toBe("1234567890");
      expect(json.data?.payload.name).toBe("John Doe");
    });
  });

  describe("GET /random/*", () => {
    it("/random/uuid returns a UUID", async () => {
      const res = await app.request("/random/uuid");
      expect(res.status).toBe(200);
      const json = (await res.json()) as { success: boolean; data?: { uuid: string } };
      expect(json.success).toBe(true);
      expect(json.data?.uuid).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
    });

    it("/random/password returns a password string", async () => {
      const res = await app.request("/random/password?length=20");
      expect(res.status).toBe(200);
      const json = (await res.json()) as { success: boolean; data?: { password: string } };
      expect(json.success).toBe(true);
      expect(json.data?.password).toHaveLength(20);
    });

    it("/random/lorem returns paragraphs", async () => {
      const res = await app.request("/random/lorem?paragraphs=2");
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { paragraphs: string[]; count: number };
      };
      expect(json.success).toBe(true);
      expect(json.data?.count).toBe(2);
      expect(json.data?.paragraphs).toHaveLength(2);
      expect(json.data?.paragraphs?.every((p) => p.length > 0)).toBe(true);
    });

    it("/random/color returns hex", async () => {
      const res = await app.request("/random/color");
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { hex: string; rgb: { r: number; g: number; b: number } };
      };
      expect(json.success).toBe(true);
      expect(json.data?.hex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(json.data?.rgb.r).toBeGreaterThanOrEqual(0);
      expect(json.data?.rgb.r).toBeLessThanOrEqual(255);
    });

    it("/random/number returns value in range", async () => {
      const res = await app.request("/random/number?min=10&max=20");
      expect(res.status).toBe(200);
      const json = (await res.json()) as { success: boolean; data?: { number: number } };
      expect(json.success).toBe(true);
      expect(json.data?.number).toBeGreaterThanOrEqual(10);
      expect(json.data?.number).toBeLessThanOrEqual(20);
    });
  });

  describe("GET /ip/lookup", () => {
    it("returns IP geolocation structure", async () => {
      const res = await app.request("/ip/lookup");
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: {
          ip: string;
          country: string | null;
          city: string | null;
          latitude: number | null;
        };
      };
      expect(json.success).toBe(true);
      expect(typeof json.data?.ip).toBe("string");
      expect(json.data?.ip.length).toBeGreaterThan(0);
    });
  });

  describe("POST /color/*", () => {
    it("/color/convert normalizes hex", async () => {
      const res = await post("/color/convert", { color: "#ff0000" });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { hex: string; rgb: { r: number; g: number; b: number } };
      };
      expect(json.success).toBe(true);
      expect(json.data?.hex.toLowerCase()).toBe("#ff0000");
      expect(json.data?.rgb).toEqual({ r: 255, g: 0, b: 0 });
    });

    it("/color/contrast returns WCAG ratio", async () => {
      const res = await post("/color/contrast", {
        foreground: "#000000",
        background: "#ffffff",
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { ratio: number; ratioString: string; wcag: { aa: { normal: boolean } } };
      };
      expect(json.success).toBe(true);
      expect(json.data?.ratio).toBeGreaterThanOrEqual(20);
      expect(json.data?.wcag.aa.normal).toBe(true);
      expect(json.data?.ratioString).toMatch(/^\d+\.?\d*:1$/);
    });
  });

  describe("POST /json/*", () => {
    it("/json/validate accepts valid JSON", async () => {
      const res = await post("/json/validate", { json: '{"a":1}' });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { valid: boolean; type: string; keys: number | null };
      };
      expect(json.success).toBe(true);
      expect(json.data?.valid).toBe(true);
      expect(json.data?.type).toBe("object");
      expect(json.data?.keys).toBe(1);
    });

    it("/json/validate reports invalid JSON with success true", async () => {
      const res = await post("/json/validate", { json: "{not json" });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { valid: boolean; error?: string };
      };
      expect(json.success).toBe(true);
      expect(json.data?.valid).toBe(false);
      expect(json.data?.error).toBeTruthy();
    });

    it("/json/format pretty-prints", async () => {
      const res = await post("/json/format", { json: '{"x":1}', indent: 2 });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { formatted: string; minified: string };
      };
      expect(json.success).toBe(true);
      expect(json.data?.formatted).toContain("\n");
      expect(json.data?.minified).toBe('{"x":1}');
    });

    it("/json/format returns 422 for invalid JSON", async () => {
      const res = await post("/json/format", { json: "oops" });
      expect(res.status).toBe(422);
      const body = (await res.json()) as { success: boolean };
      expect(body.success).toBe(false);
    });

    it("/json/diff finds changes", async () => {
      const res = await post("/json/diff", {
        a: '{"k":1}',
        b: '{"k":2}',
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { identical: boolean; differences: number; changes: unknown[] };
      };
      expect(json.success).toBe(true);
      expect(json.data?.identical).toBe(false);
      expect(json.data?.differences).toBeGreaterThan(0);
      expect(Array.isArray(json.data?.changes)).toBe(true);
    });

    it("/json/to-csv converts array of objects", async () => {
      const res = await post("/json/to-csv", {
        json: JSON.stringify([{ a: 1, b: "x" }, { a: 2, b: "y" }]),
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as {
        success: boolean;
        data?: { csv: string; rows: number; columns: string[] };
      };
      expect(json.success).toBe(true);
      expect(json.data?.rows).toBe(2);
      expect(json.data?.columns).toContain("a");
      expect(json.data?.columns).toContain("b");
      expect(json.data?.csv).toContain("a,b");
      expect(json.data?.csv.split("\n")).toHaveLength(3);
    });
  });

  describe("404 handler", () => {
    it("returns structured not found", async () => {
      const res = await app.request("/no/such/route");
      expect(res.status).toBe(404);
      const json = (await res.json()) as {
        success: boolean;
        error?: { code: string; message: string };
      };
      expect(json.success).toBe(false);
      expect(json.error?.code).toBe("NOT_FOUND");
    });
  });
});
