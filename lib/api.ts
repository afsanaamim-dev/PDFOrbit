import { NextResponse } from "next/server";
import type { ZodError } from "zod";

export const MAX_REQUEST_BODY_BYTES = 64 * 1024;

export async function readJsonBody(request: Request, maxBytes = MAX_REQUEST_BODY_BYTES) {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const declaredLength = Number(contentLength);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { response: apiError("Request body is too large", 413) as NextResponse };
    }
  }

  const text = await request.text();
  const byteLength = new TextEncoder().encode(text).byteLength;
  if (byteLength > maxBytes) {
    return { response: apiError("Request body is too large", 413) as NextResponse };
  }

  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return { response: apiError("Malformed JSON body", 400) as NextResponse };
  }
}

export function apiRateLimit(retryAfter: number) {
  return NextResponse.json(
    { success: false, error: { message: "Too many requests" } },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

export function apiError(message: string, status = 400, details?: unknown) {
  return NextResponse.json(
    { success: false, error: { message, ...(details ? { details } : {}) } },
    { status },
  );
}

export function zodError(error: ZodError) {
  return apiError("Validation failed", 422, error.flatten());
}
