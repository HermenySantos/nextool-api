import type { Context, Next } from "hono";
import { fail } from "../utils/response";

/**
 * Lightweight in-memory rate limiter per Worker isolate.
 * On RapidAPI, rate limiting is handled by their proxy layer,
 * so this is a safety net for direct access.
 */
const hits = new Map<string, { count: number; resetAt: number }>();

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 120;

export async function rateLimitMiddleware(c: Context, next: Next): Promise<Response | void> {
  const key =
    c.req.header("x-rapidapi-user") ||
    c.req.header("cf-connecting-ip") ||
    "unknown";

  const now = Date.now();
  let entry = hits.get(key);

  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    hits.set(key, entry);
  }

  entry.count++;

  if (entry.count > MAX_PER_WINDOW) {
    return fail(c, "RATE_LIMIT", "Too many requests. Please wait a moment.", 429);
  }

  await next();
}
