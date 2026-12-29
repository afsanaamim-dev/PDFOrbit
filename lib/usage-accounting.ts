"use client";

export type UsageOperationResult = {
  operationId: string;
  reserved: boolean;
  guest: boolean;
};

type ApiErrorBody = {
  success?: unknown;
  error?: {
    message?: string;
    details?: {
      code?: string;
    };
  };
  data?: {
    operationId?: unknown;
    reserved?: unknown;
    completed?: unknown;
    refunded?: unknown;
  };
};

function createOperationId() {
  const cryptoApi = typeof globalThis.crypto !== "undefined" ? globalThis.crypto : null;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  if (cryptoApi) {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }
  const randomHex = (length: number) =>
    Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  const variant = ((Math.floor(Math.random() * 16) & 0x3) | 0x8).toString(16);
  return `${randomHex(8)}-${randomHex(4)}-4${randomHex(3)}-${variant}${randomHex(3)}-${randomHex(12)}`;
}

async function readApiBody(response: Response): Promise<ApiErrorBody | null> {
  return response.json().catch(() => null);
}

async function postHistoryAction(payload: {
  action: "reserve" | "complete" | "refund";
  operationId: string;
  toolSlug: string;
  toolName: string;
  status: "pending" | "completed" | "failed";
  fileName?: string;
}) {
  return fetch("/api/history", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function reserveUsageOperation(
  toolSlug: string,
  toolName: string,
  fileName?: string,
): Promise<UsageOperationResult> {
  const operationId = createOperationId();
  let response: Response;
  try {
    response = await postHistoryAction({
      action: "reserve",
      operationId,
      toolSlug,
      toolName,
      status: "pending",
      fileName,
    });
  } catch {
    throw new Error("Usage could not be verified because the server is unreachable. Processing was stopped.");
  }

  const body = await readApiBody(response);

  if (response.status === 401) {
    const errorCode = body?.error?.details?.code;
    if (errorCode === "SESSION_EXPIRED") {
      throw new Error(
        body?.error?.message
          ?? "Your session has expired. Please log in again to continue.",
      );
    }
    if (errorCode === "UNAUTHENTICATED") {
      return { operationId: "", reserved: false, guest: true };
    }
    throw new Error("Usage authorization could not be verified. Processing was stopped.");
  }
  if (response.status === 429) {
    throw new Error(body?.error?.message ?? "Monthly usage limit reached.");
  }
  if (!response.ok) {
    throw new Error(body?.error?.message ?? "Usage could not be reserved. Processing was stopped.");
  }

  if (
    body?.success !== true
    || body.data?.reserved !== true
    || body.data.operationId !== operationId
  ) {
    throw new Error("The usage reservation response was invalid. Processing was stopped.");
  }
  return {
    operationId,
    reserved: true,
    guest: false,
  };
}

export async function completeUsageOperation(
  operation: UsageOperationResult,
  toolSlug: string,
  toolName: string,
  fileName?: string,
) {
  if (!operation.reserved || operation.guest) return;
  let response: Response;
  try {
    response = await postHistoryAction({
      action: "complete",
      operationId: operation.operationId,
      toolSlug,
      toolName,
      status: "completed",
      fileName,
    });
  } catch {
    throw new Error("Processing finished, but usage completion could not be verified. Your result is preserved; please try again later.");
  }
  const body = await readApiBody(response);
  if (response.status === 401) {
    throw new Error("Processing finished, but your session expired before usage completion could be verified. Please log in again.");
  }
  if (!response.ok) {
    throw new Error(body?.error?.message ?? "Processing finished, but usage completion could not be verified.");
  }
  if (body?.success !== true || body.data?.completed !== true) {
    throw new Error("Processing finished, but the usage completion response was invalid. Your result is preserved.");
  }
}

export async function refundUsageOperation(
  operation: UsageOperationResult,
  toolSlug: string,
  toolName: string,
  fileName?: string,
): Promise<boolean> {
  if (!operation.reserved || operation.guest) return true;
  try {
    const response = await postHistoryAction({
      action: "refund",
      operationId: operation.operationId,
      toolSlug,
      toolName,
      status: "failed",
      fileName,
    });
    const body = await readApiBody(response);
    return response.ok && body?.success === true && body.data?.refunded === true;
  } catch {
    return false;
  }
}
