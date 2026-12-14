type Bucket = {
  timestamps: number[];
};

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

function pruneBucket(bucket: Bucket, now: number, windowMs: number) {
  bucket.timestamps = bucket.timestamps.filter((timestamp) => now - timestamp < windowMs);
}

/**
 * Sliding-window limiter shared by the Next.js process.
 *
 * This protects the public API from obvious bursts. For multi-region or
 * horizontally scaled deployments, replace this module with a shared store
 * (Redis/Upstash) or enforce limits in PostgreSQL. The interface is intentionally
 * small so that swap is easy.
 */
export function checkRateLimit(options: {
  namespace: string;
  identifier: string;
  limit: number;
  windowSeconds: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number; limit: number } {
  const { namespace, identifier, limit, windowSeconds } = options;
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const key = `${namespace}:${identifier}`.slice(0, 256);
  const bucket = buckets.get(key) ?? { timestamps: [] };
  pruneBucket(bucket, now, windowMs);
  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0, retryAfterSeconds, limit };
  }
  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  if (buckets.size > MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey) buckets.delete(oldestKey);
  }
  return {
    allowed: true,
    remaining: Math.max(0, limit - bucket.timestamps.length),
    retryAfterSeconds: 0,
    limit,
  };
}

export function clientIpRateLimit(requestIdentifier: string, limit = 30, windowSeconds = 60) {
  return checkRateLimit({
    namespace: "ip",
    identifier: requestIdentifier,
    limit,
    windowSeconds,
  });
}
