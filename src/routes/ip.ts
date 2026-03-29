import { Hono } from "hono";
import { ok } from "../utils/response";

const ip = new Hono();

/**
 * Uses Cloudflare's built-in request headers for geolocation.
 * Zero external API calls, zero latency, free.
 */
ip.get("/lookup", (c) => {
  const cf = (c.req.raw as unknown as { cf?: IncomingRequestCfProperties }).cf;

  const clientIp =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";

  return ok(c, {
    ip: clientIp,
    country: cf?.country || null,
    countryName: cf?.country || null,
    region: cf?.region || null,
    regionCode: cf?.regionCode || null,
    city: cf?.city || null,
    postalCode: cf?.postalCode || null,
    latitude: cf?.latitude || null,
    longitude: cf?.longitude || null,
    timezone: cf?.timezone || null,
    continent: cf?.continent || null,
    asn: cf?.asn || null,
    asOrganization: cf?.asOrganization || null,
    isEU: cf?.isEUCountry === "1",
    httpProtocol: cf?.httpProtocol || null,
    tlsVersion: cf?.tlsVersion || null,
  });
});

ip.get("/", (c) =>
  ok(c, {
    description: "IP Geolocation (powered by Cloudflare)",
    endpoints: ["GET /ip/lookup"],
    note: "Returns geolocation data for the requesting IP. No API key needed.",
  }),
);

export default ip;
