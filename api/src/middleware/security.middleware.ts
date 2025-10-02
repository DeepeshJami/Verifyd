/**
 * Enhanced Security Middleware
 * Comprehensive security middleware combining headers, rate limiting, and monitoring
 */

import { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { SECURITY_CONFIG } from '../config/security.config';
import { logger } from '../utils/logger';
import { rateLimiters } from './enhanced-rate-limit';

/**
 * Enhanced Helmet configuration with strict security headers
 */
export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      directives: SECURITY_CONFIG.SECURITY_HEADERS.CONTENT_SECURITY_POLICY.directives
    },
    hsts: {
      maxAge: SECURITY_CONFIG.SECURITY_HEADERS.HSTS_MAX_AGE,
      includeSubDomains: true,
      preload: true
    },
    referrerPolicy: {
      policy: SECURITY_CONFIG.SECURITY_HEADERS.REFERRER_POLICY
    },
    crossOriginEmbedderPolicy: true,
    crossOriginOpenerPolicy: true,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    dnsPrefetchControl: true,
    frameguard: { action: 'deny' },
    hidePoweredBy: true,
    ieNoOpen: true,
    noSniff: true,
    originAgentCluster: true,
    permittedCrossDomainPolicies: false,
    xssFilter: true
  });
}

/**
 * Request context middleware - adds correlation ID and security context
 */
export function requestContext() {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Generate correlation ID if not present
    const correlationId = req.headers['x-correlation-id'] || generateCorrelationId();
    req.headers['x-correlation-id'] = correlationId;
    res.set('X-Correlation-ID', Array.isArray(correlationId) ? correlationId[0] : correlationId);

    // Add request start time for performance monitoring
    (req as any).startTime = Date.now();

    // Add security context
    (req as any).securityContext = {
      ip: getClientIP(req),
      userAgent: req.headers['user-agent'] || 'unknown',
      correlationId: Array.isArray(correlationId) ? correlationId[0] : correlationId,
      timestamp: new Date().toISOString()
    };

    next();
  };
}

/**
 * Security monitoring middleware - logs security-relevant events
 */
export function securityMonitoring() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const securityContext = (req as any).securityContext;

    // Monitor for suspicious patterns
    const suspiciousPatterns = [
      // Common attack patterns in URLs
      /\.\./,
      /\/etc\/passwd/,
      /\/proc\//,
      /script.*>/,
      /javascript:/,
      /vbscript:/,
      /<iframe/,
      /eval\(/,
      /exec\(/,
      /system\(/
    ];

    const fullUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
    const isSuspicious = suspiciousPatterns.some(pattern => pattern.test(fullUrl));

    if (isSuspicious) {
      logger.warn('Suspicious request pattern detected', {
        ...securityContext,
        url: fullUrl,
        method: req.method,
        operation: 'security_alert'
      });
    }

    // Monitor for potential brute force attempts
    const authHeaders = ['authorization', 'x-api-key'];
    const hasAuthHeader = authHeaders.some(header => req.headers[header]);
    
    if (hasAuthHeader) {
      logger.info('Authentication attempt', {
        ...securityContext,
        path: req.path,
        method: req.method,
        operation: 'auth_attempt'
      });
    }

    // Add response monitoring
    const originalSend = res.send;
    res.send = function(data) {
      const duration = Date.now() - (req as any).startTime;
      
      // Log security-relevant responses
      if (res.statusCode === 401 || res.statusCode === 403) {
        logger.warn('Authentication/Authorization failure', {
          ...securityContext,
          statusCode: res.statusCode,
          duration,
          path: req.path,
          method: req.method,
          operation: 'auth_failure'
        });
      } else if (res.statusCode >= 500) {
        logger.error('Server error occurred', {
          ...securityContext,
          statusCode: res.statusCode,
          duration,
          path: req.path,
          method: req.method,
          operation: 'server_error'
        });
      }

      return originalSend.call(this, data);
    };

    next();
  };
}

/**
 * API abuse prevention middleware with enhanced rate limiting
 */
export function abusePreventionMiddleware() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Apply stricter rate limiting for auth endpoints
      if (req.path.includes('/auth') || req.headers['x-api-key']) {
        await rateLimiters.authentication(req, res, next);
        return;
      }
      
      // Apply admin rate limiting for admin endpoints
      if (req.path.includes('/admin')) {
        await rateLimiters.admin(req, res, next);
        return;
      }
      
      // Apply webhook rate limiting for webhook endpoints
      if (req.path.includes('/webhook')) {
        await rateLimiters.webhook(req, res, next);
        return;
      }
      
      // Apply partner rate limiting for partner API
      if (req.path.includes('/api/v1/partner') || req.headers['x-api-key']) {
        await rateLimiters.partner(req, res, next);
        return;
      }

      // Apply general rate limiting
      await rateLimiters.general(req, res, next);
    } catch (error) {
      logger.error('Rate limiting error', {
        error: error instanceof Error ? error.message : String(error),
        path: req.path,
        method: req.method
      });
      next(); // Continue on error
    }
  };
}

/**
 * Request size limiting middleware
 */
export function requestSizeLimiting() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const contentLength = req.headers['content-length'];
    
    if (contentLength) {
      const size = parseInt(contentLength, 10);
      const maxSize = parseInt(SECURITY_CONFIG.INPUT_VALIDATION.MAX_JSON_SIZE.replace('mb', '')) * 1024 * 1024;
      
      if (size > maxSize) {
        logger.warn('Request size too large', {
          size,
          maxSize,
          ip: getClientIP(req),
          path: req.path,
          operation: 'size_limit_exceeded'
        });
        
        res.status(413).json({
          error: 'Payload Too Large',
          message: `Request size ${size} bytes exceeds limit of ${maxSize} bytes`
        });
        return;
      }
    }

    next();
  };
}

/**
 * Security audit middleware - comprehensive logging for compliance
 */
export function securityAudit() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const securityContext = (req as any).securityContext;
    
    // Log all requests to sensitive endpoints
    const sensitiveEndpoints = [
      '/api/v1/partner',
      '/api/v1/identity',
      '/api/v1/consent',
      '/api/v1/webhook',
      '/admin',
      '/status',
      '/metrics'
    ];

    const isSensitive = sensitiveEndpoints.some(endpoint => req.path.startsWith(endpoint));
    
    if (isSensitive) {
      logger.audit('sensitive_endpoint_access', req.path, 
        (req as any).partner?.id || 'anonymous', {
          ...securityContext,
          method: req.method,
          query: sanitizeForLogging(req.query),
          headers: sanitizeHeaders(req.headers)
        }
      );
    }

    // Log all data modification requests
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      logger.audit('data_modification_attempt', req.path,
        (req as any).partner?.id || 'anonymous', {
          ...securityContext,
          method: req.method,
          bodySize: req.headers['content-length'] || 0
        }
      );
    }

    next();
  };
}

/**
 * Generate a correlation ID for request tracking
 */
function generateCorrelationId(): string {
  return `sec_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Get the real client IP address (considering proxies)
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
  
  return req.connection.remoteAddress || req.socket.remoteAddress || 'unknown';
}

/**
 * Sanitize data for logging (remove sensitive information)
 */
function sanitizeForLogging(data: any): any {
  if (!data || typeof data !== 'object') {
    return data;
  }

  const sanitized = Array.isArray(data) ? [] : {};
  
  for (const [key, value] of Object.entries(data)) {
    const keyLower = key.toLowerCase();
    
    // Check if field should be redacted
    if (SECURITY_CONFIG.PII_PROTECTION.SENSITIVE_FIELDS.some(field => keyLower.includes(field))) {
      (sanitized as any)[key] = '[REDACTED]';
    } else if (typeof value === 'string' && value.length > SECURITY_CONFIG.PII_PROTECTION.TRUNCATE_LENGTH) {
      (sanitized as any)[key] = value.substring(0, SECURITY_CONFIG.PII_PROTECTION.TRUNCATE_LENGTH) + '...';
    } else if (typeof value === 'object') {
      (sanitized as any)[key] = sanitizeForLogging(value);
    } else {
      (sanitized as any)[key] = value;
    }
  }
  
  return sanitized;
}

/**
 * Sanitize HTTP headers for logging
 */
function sanitizeHeaders(headers: any): any {
  const sanitized: any = {};
  
  for (const [key, value] of Object.entries(headers)) {
    const keyLower = key.toLowerCase();
    
    // Always redact sensitive headers
    if (['authorization', 'x-api-key', 'cookie', 'set-cookie'].includes(keyLower)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = value;
    }
  }
  
  return sanitized;
}

/**
 * Combined security middleware stack
 */
export function securityMiddlewareStack() {
  return [
    securityHeaders(),
    requestContext(),
    requestSizeLimiting(),
    securityMonitoring(),
    abusePreventionMiddleware(),
    securityAudit()
  ];
}

export default {
  securityHeaders,
  requestContext,
  securityMonitoring,
  abusePreventionMiddleware,
  requestSizeLimiting,
  securityAudit,
  securityMiddlewareStack
};
