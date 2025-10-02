/**
 * Enhanced Rate Limiting with Credential Stuffing Protection
 * Provides multi-dimensional rate limiting to prevent abuse
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  keyGenerator: (req: Request) => string;
  message?: string;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
  enableExponentialBackoff?: boolean;
}

interface RateLimitEntry {
  count: number;
  resetTime: number;
  consecutiveFailures?: number;
  backoffMultiplier?: number;
}

class EnhancedRateLimiter {
  private store: Map<string, RateLimitEntry> = new Map();
  private config: RateLimitConfig;

  constructor(config: RateLimitConfig) {
    this.config = config;
    
    // Cleanup expired entries every minute
    setInterval(() => this.cleanup(), 60000);
  }

  async isAllowed(key: string): Promise<{
    allowed: boolean;
    totalHits: number;
    timeUntilReset: number;
    resetTime: Date;
  }> {
    const now = Date.now();
    const entry = this.store.get(key);

    if (!entry || now >= entry.resetTime) {
      // Create new window
      const newEntry: RateLimitEntry = {
        count: 1,
        resetTime: now + this.config.windowMs,
        consecutiveFailures: 0,
        backoffMultiplier: 1
      };
      
      this.store.set(key, newEntry);
      
      return {
        allowed: true,
        totalHits: 1,
        timeUntilReset: this.config.windowMs,
        resetTime: new Date(newEntry.resetTime)
      };
    }

    // Apply exponential backoff if enabled
    let effectiveMaxRequests = this.config.maxRequests;
    if (this.config.enableExponentialBackoff && entry.consecutiveFailures && entry.consecutiveFailures > 0) {
      const backoffMultiplier = Math.min(entry.backoffMultiplier || 1, 8); // Cap at 8x
      effectiveMaxRequests = Math.max(1, Math.floor(this.config.maxRequests / backoffMultiplier));
    }

    if (entry.count >= effectiveMaxRequests) {
      return {
        allowed: false,
        totalHits: entry.count,
        timeUntilReset: entry.resetTime - now,
        resetTime: new Date(entry.resetTime)
      };
    }

    // Increment counter
    entry.count += 1;
    this.store.set(key, entry);

    return {
      allowed: true,
      totalHits: entry.count,
      timeUntilReset: entry.resetTime - now,
      resetTime: new Date(entry.resetTime)
    };
  }

  recordFailure(key: string): void {
    const entry = this.store.get(key);
    if (entry) {
      entry.consecutiveFailures = (entry.consecutiveFailures || 0) + 1;
      entry.backoffMultiplier = Math.min((entry.backoffMultiplier || 1) * 2, 8);
      this.store.set(key, entry);
    }
  }

  recordSuccess(key: string): void {
    const entry = this.store.get(key);
    if (entry) {
      entry.consecutiveFailures = 0;
      entry.backoffMultiplier = 1;
      this.store.set(key, entry);
    }
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.store) {
      if (now >= entry.resetTime) {
        this.store.delete(key);
      }
    }
  }

  getStats(): {
    totalKeys: number;
    totalRequests: number;
    activeLimits: number;
  } {
    const now = Date.now();
    let totalRequests = 0;
    let activeLimits = 0;

    for (const entry of this.store.values()) {
      if (now < entry.resetTime) {
        totalRequests += entry.count;
        if (entry.count >= this.config.maxRequests) {
          activeLimits++;
        }
      }
    }

    return {
      totalKeys: this.store.size,
      totalRequests,
      activeLimits
    };
  }
}

/**
 * Create enhanced rate limiter middleware
 */
export function createEnhancedRateLimit(config: RateLimitConfig) {
  const limiter = new EnhancedRateLimiter(config);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const key = config.keyGenerator(req);
      const result = await limiter.isAllowed(key);

      // Set rate limit headers
      res.set({
        'X-RateLimit-Limit': config.maxRequests.toString(),
        'X-RateLimit-Remaining': Math.max(0, config.maxRequests - result.totalHits).toString(),
        'X-RateLimit-Reset': result.resetTime.toISOString()
      });

      if (!result.allowed) {
        // Log rate limit exceeded
        logger.warn('Rate limit exceeded', {
          key,
          totalHits: result.totalHits,
          limit: config.maxRequests,
          timeUntilReset: result.timeUntilReset,
          ip: getClientIP(req),
          path: req.path,
          method: req.method,
          userAgent: req.headers['user-agent'],
          operation: 'rate_limit_exceeded'
        });

        res.status(429).json({
          error: 'Too Many Requests',
          message: config.message || 'Rate limit exceeded. Please try again later.',
          retryAfter: Math.ceil(result.timeUntilReset / 1000)
        });
        return;
      }

      // Track success/failure for exponential backoff
      if (config.enableExponentialBackoff) {
        const originalSend = res.send;
        res.send = function(data) {
          if (res.statusCode === 401 || res.statusCode === 403) {
            limiter.recordFailure(key);
          } else if (res.statusCode < 400) {
            limiter.recordSuccess(key);
          }
          return originalSend.call(this, data);
        };
      }

      next();
    } catch (error) {
      logger.error('Rate limiter error', {
        error: error instanceof Error ? error.message : String(error),
        path: req.path,
        method: req.method
      });
      
      // On rate limiter error, allow request but log
      next();
    }
  };
}

/**
 * Create composite key for credential stuffing protection
 */
export function createCredentialStuffingProtection(config: {
  windowMs: number;
  maxRequests: number;
  message?: string;
}) {
  return createEnhancedRateLimit({
    ...config,
    enableExponentialBackoff: true,
    keyGenerator: (req: Request) => {
      const ip = getClientIP(req);
      const apiKeyPrefix = extractApiKeyPrefix(req);
      const endpoint = req.path;
      
      // Create composite key for auth endpoints
      if (endpoint.includes('/auth') || apiKeyPrefix) {
        return `auth:${ip}:${apiKeyPrefix || 'anonymous'}`;
      }
      
      return `general:${ip}`;
    }
  });
}

/**
 * Create IP-based rate limiter
 */
export function createIPRateLimit(config: {
  windowMs: number;
  maxRequests: number;
  message?: string;
}) {
  return createEnhancedRateLimit({
    ...config,
    keyGenerator: (req: Request) => `ip:${getClientIP(req)}`
  });
}

/**
 * Create API key based rate limiter
 */
export function createAPIKeyRateLimit(config: {
  windowMs: number;
  maxRequests: number;
  message?: string;
}) {
  return createEnhancedRateLimit({
    ...config,
    keyGenerator: (req: Request) => {
      const apiKeyPrefix = extractApiKeyPrefix(req);
      return apiKeyPrefix ? `apikey:${apiKeyPrefix}` : `ip:${getClientIP(req)}`;
    }
  });
}

/**
 * Extract API key prefix from request
 */
function extractApiKeyPrefix(req: Request): string | null {
  const apiKey = req.headers['x-api-key'] as string;
  if (apiKey && apiKey.startsWith('vfy_')) {
    return apiKey.substring(0, 8); // First 8 characters for grouping
  }
  
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer vfy_')) {
    return authHeader.substring(7, 15); // First 8 characters after "Bearer "
  }
  
  return null;
}

/**
 * Get client IP with proxy support
 */
function getClientIP(req: Request): string {
  const xForwardedFor = req.headers['x-forwarded-for'];
  const xRealIP = req.headers['x-real-ip'];
  
  if (Array.isArray(xForwardedFor)) {
    return xForwardedFor[0];
  } else if (typeof xForwardedFor === 'string') {
    return xForwardedFor.split(',')[0].trim();
  } else if (typeof xRealIP === 'string') {
    return xRealIP;
  }
  
  return req.connection?.remoteAddress || req.socket?.remoteAddress || 'unknown';
}

/**
 * Rate limiter for different endpoint types
 */
export const rateLimiters = {
  // General API endpoints
  general: createIPRateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 1000,
    message: 'Too many requests from this IP'
  }),

  // Authentication endpoints with credential stuffing protection
  authentication: createCredentialStuffingProtection({
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 20, // Lower limit for auth
    message: 'Too many authentication attempts'
  }),

  // Partner API endpoints
  partner: createAPIKeyRateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    maxRequests: 10000,
    message: 'Partner API rate limit exceeded'
  }),

  // Webhook endpoints
  webhook: createIPRateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    maxRequests: 5000,
    message: 'Webhook rate limit exceeded'
  }),

  // Admin endpoints
  admin: createCredentialStuffingProtection({
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 50,
    message: 'Admin endpoint rate limit exceeded'
  })
};

export default {
  createEnhancedRateLimit,
  createCredentialStuffingProtection,
  createIPRateLimit,
  createAPIKeyRateLimit,
  rateLimiters
};
