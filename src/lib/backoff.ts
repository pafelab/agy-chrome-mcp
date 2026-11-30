export interface BackoffOptions {
  baseDelayMs: number;
  maxDelayMs: number;
  factor: number;
  jitterRatio: number;
}

export const DEFAULT_BACKOFF_OPTIONS: BackoffOptions = {
  baseDelayMs: 1000,
  maxDelayMs: 30000,
  factor: 2,
  jitterRatio: 0.2,
};

/**
 * Computes exponential backoff delay with symmetric bounded jitter.
 * Pass a deterministic randomFn in tests for reproducible assertions.
 */
export function computeBackoffDelay(
  attempt: number,
  options: BackoffOptions = DEFAULT_BACKOFF_OPTIONS,
  randomFn: () => number = Math.random
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const exponential = Math.min(
    options.maxDelayMs,
    options.baseDelayMs * Math.pow(options.factor, safeAttempt)
  );
  const clampedRand = Math.min(1, Math.max(0, randomFn()));
  const jitter = exponential * options.jitterRatio * (clampedRand * 2 - 1);
  return Math.max(250, Math.round(exponential + jitter));
}
