import { Hono } from "hono";
import { corsMiddleware } from "./middleware/cors";
import { rateLimitMiddleware } from "./middleware/rate-limit";
import { errorHandler } from "./middleware/error-handler";
import qr from "./routes/qr";
import meta from "./routes/meta";
import text from "./routes/text";
import cryptoRoutes from "./routes/crypto";
import random from "./routes/random";
import ip from "./routes/ip";
import color from "./routes/color";
import json from "./routes/json";

const app = new Hono();

app.use("*", corsMiddleware);
app.use("*", rateLimitMiddleware);
app.onError(errorHandler);

app.get("/", (c) =>
  c.json({
    name: "NexTool API",
    version: "1.0.0",
    description:
      "Swiss Army Knife API for developers. QR codes, meta scraping, text analysis, hashing, random data, IP geolocation, color conversion, JSON tools.",
    endpoints: {
      "/qr": "QR Code Generator (POST /qr/generate)",
      "/meta": "Website Meta Scraper (GET /meta/extract?url=...)",
      "/text": "Text Analytics (POST /text/analyze, POST /text/slug)",
      "/crypto": "Hash & Encode (POST /crypto/hash, /crypto/encode, /crypto/jwt-decode)",
      "/random": "Random Data (GET /random/uuid, /password, /lorem, /color, /number)",
      "/ip": "IP Geolocation (GET /ip/lookup)",
      "/color": "Color Converter (POST /color/convert, /color/contrast)",
      "/json": "JSON Utilities (POST /json/validate, /format, /diff, /to-csv)",
    },
    documentation: "https://rapidapi.com/nextool/api/nextool",
  }),
);

app.get("/health", (c) => c.json({ status: "ok", timestamp: new Date().toISOString() }));

app.route("/qr", qr);
app.route("/meta", meta);
app.route("/text", text);
app.route("/crypto", cryptoRoutes);
app.route("/random", random);
app.route("/ip", ip);
app.route("/color", color);
app.route("/json", json);

app.notFound((c) =>
  c.json(
    {
      success: false,
      error: { code: "NOT_FOUND", message: "Endpoint not found. Visit / for available endpoints." },
      timestamp: new Date().toISOString(),
    },
    404,
  ),
);

export default app;
