import { Request, Response, NextFunction } from 'express';
import { redis } from '../utils/redis';

interface RateLimitOptions {
  windowMs: number; // Time window in milliseconds
  maxRequests: number; // Maximum requests per window
  keyGenerator?: (req: Request) => string; // Custom key generator
  skipSuccessfulRequests?: boolean; // Don't count successful requests
}

/**
 * Create a rate limiting middleware
 */
export function createRateLimit(options: RateLimitOptions) {
  const {
    windowMs,
    maxRequests,
    keyGenerator = (req) => `rate_limit:${req.ip}`,
    skipSuccessfulRequests = false
  } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = keyGenerator(req);
      const now = Date.now();
      const windowStart = Math.floor(now / windowMs) * windowMs;
      const windowKey = `${key}:${windowStart}`;

      // Get current count for this window
      const current = await redis.get(windowKey);
      const count = current ? parseInt(current, 10) : 0;

      if (count >= maxRequests) {
        res.status(429).json({
          error: 'Rate Limit Exceeded',
          message: `Too many requests. Limit: ${maxRequests} per ${windowMs / 1000} seconds`,
          retryAfter: Math.ceil((windowStart + windowMs - now) / 1000)
        });
        return;
      }

      // Increment counter (only if we're not skipping successful requests)
      if (!skipSuccessfulRequests) {
        await redis.multi()
          .incr(windowKey)
          .expire(windowKey, Math.ceil(windowMs / 1000))
          .exec();
      }

      // Add rate limit info to headers
      res.set({
        'X-RateLimit-Limit': maxRequests.toString(),
        'X-RateLimit-Remaining': Math.max(0, maxRequests - count - 1).toString(),
        'X-RateLimit-Reset': new Date(windowStart + windowMs).toISOString()
      });

      // If skipping successful requests, increment after response
      if (skipSuccessfulRequests) {
        const originalSend = res.send;
        res.send = function(data) {
          // Only count failed requests (4xx, 5xx)
          if (res.statusCode >= 400) {
            redis.multi()
              .incr(windowKey)
              .expire(windowKey, Math.ceil(windowMs / 1000))
              .exec()
              .catch(console.error);
          }
          return originalSend.call(this, data);
        };
      }

      next();
    } catch (error) {
      console.error('Rate limiting error:', error);
      // Don't block request if rate limiting fails
      next();
    }
  };
}

/**
 * Partner-specific rate limiting
 * Uses partner ID from authenticated request
 */
export function partnerRateLimit(options: Omit<RateLimitOptions, 'keyGenerator'>) {
  return createRateLimit({
    ...options,
    keyGenerator: (req) => {
      const partner = (req as any).partner;
      return partner ? `partner_rate_limit:${partner.id}` : `partner_rate_limit:${req.ip}`;
    }
  });
}

/**
 * Default rate limits for different endpoints
 */
export const rateLimits = {
  // General API rate limit - 1000 requests per hour
  general: createRateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    maxRequests: 1000
  }),

  // Partner dashboard info - 100 requests per hour
  partnerInfo: partnerRateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    maxRequests: 100
  }),

  // Identity data access - 500 requests per hour (main data endpoint)
  identityAccess: partnerRateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    maxRequests: 500,
    skipSuccessfulRequests: false // Count all requests
  }),

  // Identity listing - 200 requests per hour
  identityListing: partnerRateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    maxRequests: 200
  }),

  // Webhook endpoint - 1000 requests per hour
  webhook: partnerRateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    maxRequests: 1000
  })
};
