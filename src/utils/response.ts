import type { Context } from "hono";

interface IApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  timestamp: string;
}

export function ok<T>(c: Context, data: T, status: 200 | 201 = 200): Response {
  const body: IApiResponse<T> = {
    success: true,
    data,
    timestamp: new Date().toISOString(),
  };
  return c.json(body, status);
}

export function fail(
  c: Context,
  code: string,
  message: string,
  status: 400 | 404 | 422 | 429 | 500 = 400,
): Response {
  const body: IApiResponse<never> = {
    success: false,
    error: { code, message },
    timestamp: new Date().toISOString(),
  };
  return c.json(body, status);
}
