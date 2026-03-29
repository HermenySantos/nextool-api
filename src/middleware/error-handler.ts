import type { Context } from "hono";
import { ValidationError } from "../utils/validation";
import { fail } from "../utils/response";

export async function errorHandler(err: Error, c: Context): Promise<Response> {
  if (err instanceof ValidationError) {
    return fail(c, "VALIDATION_ERROR", err.message, 422);
  }

  console.error("Unhandled error:", err.message, err.stack);
  return fail(c, "INTERNAL_ERROR", "An unexpected error occurred", 500);
}
