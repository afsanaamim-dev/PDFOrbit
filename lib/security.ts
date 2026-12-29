import "server-only";

import type { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export function getClientIp(request: NextRequest | Request) {
  const trustedProxy =
    request.headers.get("x-vercel-forwarded-for")
    ?? request.headers.get("cf-connecting-ip")
    ?? request.headers.get("x-real-ip");
  if (trustedProxy) {
    const candidate = trustedProxy.split(",")[0]?.trim();
    if (candidate && /^[a-z0-9:.()[\]-]+$/i.test(candidate) && candidate.length <= 100) {
      return candidate;
    }
  }
  return "unknown";
}

export function isAllowedOrigin(request: NextRequest | Request) {
  const method = request.method.toUpperCase();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return true;
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) {
    return !["POST", "PUT", "PATCH", "DELETE"].includes(request.method.toUpperCase());
  }

  let requestOrigin: string;
  try {
    requestOrigin = new URL(origin).origin;
  } catch {
    return false;
  }

  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      if (requestOrigin === new URL(configured).origin) return true;
    } catch {
      return false;
    }
  }

  try {
    const requestUrl = new URL(request.url);
    if (requestOrigin === requestUrl.origin) return true;
  } catch {
    return false;
  }

  if (process.env.NODE_ENV !== "production") {
    if (["http://localhost:3000", "http://127.0.0.1:3000"].includes(requestOrigin)) {
      return true;
    }
  }

  return false;
}

export async function checkRateLimit(
  bucket: string,
  key: string,
  limit: number,
  windowSeconds: number,
) {
  const admin = createSupabaseAdminClient();
  if (!admin) return { allowed: false, retryAfter: 60, unavailable: true };

  const { data, error } = await admin.rpc("check_api_rate_limit", {
    p_bucket: bucket,
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) return { allowed: false, retryAfter: 60, unavailable: true };

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return { allowed: false, retryAfter: 60, unavailable: true };
  }

  const result = data as { allowed?: unknown; retry_after?: unknown };
  if (
    typeof result.allowed !== "boolean"
    || typeof result.retry_after !== "number"
    || !Number.isInteger(result.retry_after)
    || result.retry_after < 1
  ) {
    return { allowed: false, retryAfter: 60, unavailable: true };
  }

  return {
    allowed: result.allowed,
    retryAfter: result.retry_after,
    unavailable: false,
  };
}
