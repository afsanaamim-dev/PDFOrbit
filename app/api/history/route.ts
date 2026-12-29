import { cookies } from "next/headers";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { historySchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";
import { getTool } from "@/lib/tools";
import { getSmartFeature } from "@/lib/smart-features";

const EXPECTED_STATUS_BY_ACTION = {
  reserve: "pending",
  complete: "completed",
  refund: "failed",
} as const;

const RESERVE_CONFLICT_MESSAGES = [
  "Operation ID is already associated with another tool",
  "Operation ID has already been completed",
  "Refunded operation ID cannot be reused",
  "Operation ID units do not match existing reservation",
  "Operation ID cannot be reused",
] as const;

function resolveRegisteredTool(toolSlug: string) {
  if (toolSlug.startsWith("smart-")) {
    const feature = getSmartFeature(toolSlug.slice("smart-".length));
    return feature ? { slug: toolSlug, name: feature.name } : null;
  }

  const tool = getTool(toolSlug);
  if (!tool || tool.status === "unsupported") return null;
  return { slug: tool.slug, name: tool.name };
}

export async function GET(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("history-read", getClientIp(request), 60, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Database is not configured.", 503);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return apiError("Authentication required", 401);

  const url = new URL(request.url);
  const limitValue = Number(url.searchParams.get("limit") ?? "100");
  const offsetValue = Number(url.searchParams.get("offset") ?? "0");
  if (!Number.isInteger(limitValue) || limitValue < 1 || limitValue > 100) {
    return apiError("Invalid history limit.", 400);
  }
  if (!Number.isInteger(offsetValue) || offsetValue < 0) {
    return apiError("Invalid history offset.", 400);
  }

  const { data, count, error } = await supabase
    .from("processing_history")
    .select("id,tool_slug,tool_name,original_filename,status,processed_at", { count: "exact" })
    .eq("user_id", user.id)
    .order("processed_at", { ascending: false })
    .range(offsetValue, offsetValue + limitValue - 1);
  if (error || !data || count === null) {
    return apiError("Processing history could not be loaded.", 500);
  }
  return apiSuccess({
    history: data,
    total: count ?? 0,
    limit: limitValue,
    offset: offsetValue,
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("history-write", getClientIp(request), 60, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = historySchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const registeredTool = resolveRegisteredTool(parsed.data.toolSlug);
  if (!registeredTool) {
    return apiError("Unknown or unauthorized tool identifier.", 400);
  }
  if (parsed.data.toolName !== registeredTool.name) {
    return apiError("Tool name does not match the registered tool.", 400);
  }
  if (parsed.data.status !== EXPECTED_STATUS_BY_ACTION[parsed.data.action]) {
    return apiError("Invalid action and status combination.", 400);
  }

  const cookieStore = await cookies();
  const hasAuthCookie = cookieStore
    .getAll()
    .some((cookie) => /^sb-.*-auth-token(?:\.\d+)?$/.test(cookie.name));

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Database is not configured.", 503);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    if (hasAuthCookie) {
      return apiError(
        "Your session has expired. Please log in again to continue.",
        401,
        { code: "SESSION_EXPIRED" },
      );
    }
    return apiError("Authentication required", 401, { code: "UNAUTHENTICATED" });
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("account_status")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    return apiError("Account status could not be verified.", 503);
  }
  if (profile.account_status !== "active") {
    return apiError("This account is not active.", 403, { code: "ACCOUNT_INACTIVE" });
  }

  if (parsed.data.action === "reserve") {
    const { data, error } = await supabase.rpc("reserve_usage", {
      p_operation_id: parsed.data.operationId,
      p_tool_slug: registeredTool.slug,
      p_units: 1,
    });
    if (error) {
      const conflictMessage = RESERVE_CONFLICT_MESSAGES.find((message) =>
        error.message.includes(message),
      );
      if (conflictMessage) {
        return apiError(conflictMessage, 409, { code: "OPERATION_CONFLICT" });
      }
      return apiError("Usage could not be reserved.", 500);
    }

    const result =
      typeof data === "object" && data !== null && !Array.isArray(data)
        ? data as {
          allowed?: unknown;
          operation_id?: unknown;
          existing?: unknown;
          status?: unknown;
          reason?: unknown;
          limit?: unknown;
          used?: unknown;
        }
        : null;
    if (
      !result
      || typeof result.allowed !== "boolean"
      || typeof result.operation_id !== "string"
      || result.operation_id.toLowerCase() !== parsed.data.operationId.toLowerCase()
    ) {
      return apiError("Usage reservation could not be verified.", 503);
    }
    if (result.reason === "operation_refunded") {
      return apiError("This operation ID was already refunded and cannot be reused.", 409, {
        code: "OPERATION_REFUNDED",
      });
    }
    if (!result.allowed) {
      if (
        typeof result.limit !== "number"
        || !Number.isInteger(result.limit)
        || result.limit < 0
        || typeof result.used !== "number"
        || !Number.isInteger(result.used)
        || result.used < 0
      ) {
        return apiError("Usage quota could not be verified.", 503);
      }
      return apiError(
        "Monthly usage limit reached.",
        429,
        {
          limit: result.limit,
          used: result.used,
        },
      );
    }

    if (result.status === "completed") {
      return apiError("This operation has already been completed.", 409, {
        code: "OPERATION_COMPLETED",
      });
    }
    if (
      typeof result.existing !== "boolean"
      || (result.existing && result.status !== "pending")
      || (!result.existing && result.status !== undefined)
    ) {
      return apiError("Usage reservation could not be verified.", 503);
    }
    if (result.status !== undefined && result.status !== "pending") {
      return apiError("Usage reservation could not be verified.", 503);
    }

    const hasLimit = Object.prototype.hasOwnProperty.call(result, "limit");
    const hasUsed = Object.prototype.hasOwnProperty.call(result, "used");
    if (
      (hasLimit && result.limit !== null
        && (typeof result.limit !== "number" || !Number.isInteger(result.limit) || result.limit < 0))
      || (hasUsed
        && (typeof result.used !== "number" || !Number.isInteger(result.used) || result.used < 0))
    ) {
      return apiError("Usage reservation could not be verified.", 503);
    }

    return apiSuccess({
      reserved: true,
      operationId: result.operation_id,
      ...(hasLimit ? { limit: result.limit } : {}),
      ...(hasUsed ? { used: result.used } : {}),
      ...(hasLimit ? { unlimited: result.limit === null } : {}),
    });
  }

  if (parsed.data.action === "complete") {
    const { data: completed, error } = await supabase.rpc("complete_usage", {
      p_operation_id: parsed.data.operationId,
      p_tool_slug: registeredTool.slug,
      p_tool_name: registeredTool.name,
      p_file_name: parsed.data.fileName ?? null,
    });
    if (error) {
      if (error.message.includes("does not match")) {
        return apiError("Tool metadata does not match the usage reservation.", 409);
      }
      return apiError("Usage completion could not be recorded.", 500);
    }
    if (completed !== true) {
      return apiError("Usage reservation was not found or is no longer pending.", 409);
    }
    return apiSuccess({ completed: true });
  }

  const { data: refunded, error } = await supabase.rpc("refund_usage", {
    p_operation_id: parsed.data.operationId,
    p_tool_slug: registeredTool.slug,
    p_tool_name: registeredTool.name,
    p_file_name: parsed.data.fileName ?? null,
  });
  if (error) {
    if (error.message.includes("does not match")) {
      return apiError("Tool metadata does not match the usage reservation.", 409);
    }
    return apiError("Failed usage could not be refunded.", 500);
  }
  if (refunded !== true) {
    return apiError("Usage reservation was not found or can no longer be refunded.", 409);
  }
  return apiSuccess({ refunded: true });
}
