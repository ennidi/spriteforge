type RetryOptions = {
  attempts?: number;
  onRetry?: (attempt: number) => void;
};

function retryDelay(attempt: number) {
  return 900 * attempt;
}

export function isTransientSupabaseError(caught: unknown) {
  const message = caught instanceof Error ? caught.message : String(caught);
  return /too many connections|connection.*database|database.*connection|timeout|temporarily unavailable|fetch failed/i.test(message);
}

export async function withSupabaseRetry<T>(operation: () => PromiseLike<T> | T, options: RetryOptions = {}) {
  const attempts = options.attempts ?? 5;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (caught) {
      lastError = caught;
      if (attempt >= attempts || !isTransientSupabaseError(caught)) {
        throw caught;
      }
      options.onRetry?.(attempt);
      await new Promise((resolve) => window.setTimeout(resolve, retryDelay(attempt)));
    }
  }

  throw lastError;
}
