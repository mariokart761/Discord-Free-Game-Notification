import { sleep } from "./time";

export type RetryOptions = {
  attempts: number;
  baseDelayMs: number;
  timeoutMs: number;
  retryStatuses?: number[];
};

export async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: RetryOptions = {
    attempts: 3,
    baseDelayMs: 500,
    timeoutMs: 10_000,
    retryStatuses: [429, 500, 502, 503, 504]
  }
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const response = await fetch(input, {
        ...init,
        signal: controller.signal
      });

      if (!options.retryStatuses?.includes(response.status) || attempt === options.attempts) {
        return response;
      }

      if (response.status === 429) {
        const retryAfterMs = await readRetryAfterMs(response);
        await sleep(retryAfterMs ?? options.baseDelayMs * attempt);
      } else {
        await sleep(options.baseDelayMs * 2 ** (attempt - 1));
      }
    } catch (error) {
      lastError = error;
      if (attempt === options.attempts) break;
      await sleep(options.baseDelayMs * 2 ** (attempt - 1));
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Fetch failed after retries");
}

async function readRetryAfterMs(response: Response): Promise<number | undefined> {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number.parseFloat(retryAfter);
    if (Number.isFinite(seconds)) return seconds * 1000;
  }

  try {
    const body = (await response.clone().json()) as { retry_after?: number };
    return typeof body.retry_after === "number" ? body.retry_after * 1000 : undefined;
  } catch {
    return undefined;
  }
}
