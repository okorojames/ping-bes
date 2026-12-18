import { validatePublicUrl } from "@/lib/url-validation";

const REQUEST_TIMEOUT_MS = 8_000;

export interface PingResult {
  success: boolean;
  statusCode: number | null;
  responseTimeMs: number | null;
  errorMessage: string | null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message.slice(0, 500);
  }

  return "An unknown request error occurred";
}

export async function pingUrl(targetUrl: string): Promise<PingResult> {
  let safeUrl: string;

  try {
    safeUrl = await validatePublicUrl(targetUrl);
  } catch (error) {
    return {
      success: false,
      statusCode: null,
      responseTimeMs: null,
      errorMessage: errorMessage(error),
    };
  }

  const startedAt = Date.now();

  try {
    const response = await fetch(safeUrl, {
      method: "GET",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        "User-Agent": "KeepAliveMonitor/1.0",
        Accept: "*/*",
      },
    });

    const responseTimeMs = Date.now() - startedAt;
    await response.body?.cancel().catch(() => undefined);

    // 2xx and 3xx mean the HTTP server responded.
    const success = response.status >= 200 && response.status < 400;

    return {
      success,
      statusCode: response.status,
      responseTimeMs,
      errorMessage: success ? null : `HTTP ${response.status}`,
    };
  } catch (error) {
    return {
      success: false,
      statusCode: null,
      responseTimeMs: Date.now() - startedAt,
      errorMessage: errorMessage(error),
    };
  }
}
