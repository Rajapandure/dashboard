import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

type LimitResult = { success: boolean; remaining: number };

const memoryStore = new Map<string, { count: number; resetAt: number }>();

function getUpstashLimiter(maxRequests: number, windowSeconds: number) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const redis = new Redis({ url, token });
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(maxRequests, `${windowSeconds} s`),
    prefix: "ppc_crm_rl",
  });
}

export async function checkRateLimit(
  identifier: string,
  maxRequests = 10,
  windowSeconds = 60
): Promise<LimitResult> {
  const upstash = getUpstashLimiter(maxRequests, windowSeconds);
  if (upstash) {
    const res = await upstash.limit(identifier);
    return { success: res.success, remaining: res.remaining };
  }

  // Fallback in-memory limiter (per serverless instance)
  const now = Date.now();
  const entry = memoryStore.get(identifier);
  if (!entry || now > entry.resetAt) {
    memoryStore.set(identifier, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { success: true, remaining: maxRequests - 1 };
  }

  if (entry.count >= maxRequests) {
    return { success: false, remaining: 0 };
  }

  entry.count += 1;
  return { success: true, remaining: maxRequests - entry.count };
}
