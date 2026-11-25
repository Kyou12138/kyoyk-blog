type Bucket = {
  failures: number[];
  lockedUntil: number;
};

export type GuardOptions = {
  windowMs?: number;
  lockMs?: number;
  maxFailures?: number;
  maxConcurrent?: number;
  maxBuckets?: number;
};

export type AcquireResult =
  | { ok: true; release: (succeeded: boolean, finishedAt?: number) => void }
  | { ok: false; reason: "rate" | "busy"; retryAfterMs?: number };

export const resolveClientIp = (
  headers: { get(name: string): string | null },
  isProd = process.env.NODE_ENV === "production",
): string => {
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  if (!isProd) {
    const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded.slice(0, 64);
    return "local";
  }

  return "unknown";
};

export const createLoginGuard = (options?: GuardOptions) => {
  const windowMs = options?.windowMs ?? 15 * 60_000;
  const lockMs = options?.lockMs ?? 15 * 60_000;
  const maxFailures = options?.maxFailures ?? 5;
  const maxConcurrent = options?.maxConcurrent ?? 2;
  const maxBuckets = options?.maxBuckets ?? 2048;

  const buckets = new Map<string, Bucket>();
  let inFlight = 0;

  const prune = (now: number) => {
    for (const [ip, bucket] of buckets) {
      if (bucket.lockedUntil > now) continue;
      const recent = bucket.failures.filter((ts) => now - ts < windowMs);
      if (recent.length === 0) {
        buckets.delete(ip);
      } else {
        bucket.failures = recent;
        bucket.lockedUntil = 0;
      }
    }
  };

  const enforceCap = (now: number) => {
    if (buckets.size <= maxBuckets) return;
    prune(now);
    while (buckets.size > maxBuckets) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  };

  const acquire = (ip: string, now = Date.now()): AcquireResult => {
    const key = ip || "unknown";
    const existing = buckets.get(key);

    if (existing) {
      if (existing.lockedUntil > now) {
        return { ok: false, reason: "rate", retryAfterMs: existing.lockedUntil - now };
      }
      const recent = existing.failures.filter((ts) => now - ts < windowMs);
      if (recent.length === 0) {
        buckets.delete(key);
      } else {
        existing.failures = recent;
        existing.lockedUntil = 0;
      }
    }

    if (inFlight >= maxConcurrent) {
      return { ok: false, reason: "busy" };
    }

    inFlight += 1;
    let released = false;

    return {
      ok: true,
      release(succeeded: boolean, finishedAt = Date.now()) {
        if (released) return;
        released = true;
        inFlight = Math.max(0, inFlight - 1);

        if (succeeded) {
          buckets.delete(key);
          return;
        }

        const current = buckets.get(key) ?? { failures: [], lockedUntil: 0 };
        const recent = current.failures.filter((ts) => finishedAt - ts < windowMs);
        recent.push(finishedAt);

        if (recent.length >= maxFailures) {
          buckets.set(key, { failures: [], lockedUntil: finishedAt + lockMs });
        } else {
          buckets.set(key, { failures: recent, lockedUntil: 0 });
        }

        enforceCap(finishedAt);
      },
    };
  };

  return { acquire, size: () => buckets.size, activeCount: () => inFlight };
};

export type LoginGuard = ReturnType<typeof createLoginGuard>;

const globalForGuard = globalThis as typeof globalThis & { blogLoginGuard?: LoginGuard };

export const loginGuard: LoginGuard = (globalForGuard.blogLoginGuard ??= createLoginGuard());
