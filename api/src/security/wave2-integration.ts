/**
 * Wave 2 Security Integration
 * 
 * Comprehensive security middleware stack that integrates:
 * - Robust HTML sanitization with DOMPurify
 * - Content Security Policy with dynamic nonces
 * - PII protection and hashing
 * - JSON schema validation
 * 
 * This module provides a complete security layer for the application
 */

import { Request, Response, NextFunction, Application } from 'express';
import { logger } from '../utils/logger';

// Import Wave 2 security utilities
import { 
  sanitizeHtml, 
  createSanitizationMiddleware,
  SanitizationContext 
} from '../utils/html-sanitization';

import { 
  cspMiddleware, 
  generateNonce
} from '../utils/csp-nonce';

import { 
  protectPII, 
  piiProtectionMiddleware
} from '../utils/pii-protection';

import { 
  createValidationMiddleware,
  validateData,
  ValidationError 
} from '../utils/schema-validation';

/**
 * Wave 2 Security Configuration
 */
export interface Wave2SecurityConfig {
  enableHtmlSanitization: boolean;
  enableCsp: boolean;
  enablePiiProtection: boolean;
  enableSchemaValidation: boolean;
  sanitizationContext: SanitizationContext;
  logSecurityEvents: boolean;
  strictMode: boolean;
}

/**
 * Default Wave 2 Security Configuration
 */
export const DEFAULT_WAVE2_CONFIG: Wave2SecurityConfig = {
  enableHtmlSanitization: true,
  enableCsp: true,
  enablePiiProtection: true,
  enableSchemaValidation: true,
  sanitizationContext: SanitizationContext.RICH_CONTENT,
  logSecurityEvents: true,
  strictMode: true
};

/**
 * Wave 2 Security Stats
 */
export interface SecurityStats {
  totalRequests: number;
  sanitizationViolations: number;
  cspViolations: number;
  piiProtectionEvents: number;
  validationErrors: number;
  lastUpdated: Date;
}

let securityStats: SecurityStats = {
  totalRequests: 0,
  sanitizationViolations: 0,
  cspViolations: 0,
  piiProtectionEvents: 0,
  validationErrors: 0,
  lastUpdated: new Date()
};

/**
 * Main Wave 2 Security Middleware Factory
 * 
 * Creates a comprehensive security middleware stack with all Wave 2 features
 */
export function createWave2SecurityMiddleware(
  config: Partial<Wave2SecurityConfig> = {}
) {
  const finalConfig = { ...DEFAULT_WAVE2_CONFIG, ...config };
  
  return (req: Request, _res: Response, next: NextFunction): void => {
    securityStats.totalRequests++;
    
    // Add security context to request
    (req as any).security = {
      nonce: generateNonce(),
      sanitizationViolations: [],
      piiEvents: [],
      validationErrors: [],
      startTime: Date.now()
    };
    
    if (finalConfig.logSecurityEvents) {
      logger.debug('Wave 2 security middleware initialized', {
        endpoint: req.path,
        method: req.method,
        userAgent: req.get('User-Agent'),
        ip: req.ip,
        config: finalConfig
      });
    }
    
    next();
  };
}

/**
 * Endpoint-Specific Security Middleware
 * 
 * Creates tailored security middleware for specific endpoints
 */
export function createEndpointSecurity(options: {
  schemaKey?: string;
  sanitizationContext?: SanitizationContext;
  requireValidation?: boolean;
  piiFields?: string[];
  customValidation?: (data: any) => ValidationError[];
  config?: Partial<Wave2SecurityConfig>;
}) {
  const config = { ...DEFAULT_WAVE2_CONFIG, ...options.config };
  const middlewares: Array<(req: Request, res: Response, next: NextFunction) => void> = [];
  
  // 1. CSP Middleware (if enabled)
  if (config.enableCsp) {
    middlewares.push(cspMiddleware());
  }
  
  // 2. HTML Sanitization Middleware (if enabled)
  if (config.enableHtmlSanitization) {
    const sanitizationConfig: Record<string, SanitizationContext> = {
      '*': options.sanitizationContext || config.sanitizationContext // Apply to all fields
    };
    middlewares.push(createSanitizationMiddleware(sanitizationConfig));
  }
  
  // 3. Schema Validation Middleware (if enabled and schema provided)
  if (config.enableSchemaValidation && options.schemaKey) {
    middlewares.push(createValidationMiddleware(options.schemaKey));
  }
  
  // 4. PII Protection Middleware (if enabled)
  if (config.enablePiiProtection) {
    middlewares.push(piiProtectionMiddleware());
  }
  
  // 5. Custom validation (if provided)
  if (options.customValidation) {
    middlewares.push((req: Request, res: Response, next: NextFunction): void => {
      try {
        const errors = options.customValidation!(req.body);
        if (errors && errors.length > 0) {
          securityStats.validationErrors += errors.length;
          
          res.status(400).json({
            error: 'Custom Validation Failed',
            details: errors
          });
          return;
        }
        next();
      } catch (error) {
        logger.error('Custom validation error', { error });
        res.status(500).json({
          error: 'Validation Error',
          message: 'Custom validation failed'
        });
      }
    });
  }
  
  // Combine all middlewares into a single function
  return (req: Request, res: Response, next: NextFunction): void => {
    let currentIndex = 0;
    
    const runNext = (): void => {
      if (currentIndex >= middlewares.length) {
        return next();
      }
      
      const middleware = middlewares[currentIndex++];
      middleware(req, res, runNext);
    };
    
    runNext();
  };
}

/**
 * Secure Data Processing Utility
 * 
 * Processes data with full Wave 2 security pipeline
 */
export function secureProcessData(
  data: any,
  options: {
    sanitize?: boolean;
    sanitizationContext?: SanitizationContext;
    protectPii?: boolean;
    validate?: boolean;
    schemaKey?: string;
  } = {}
): {
  processedData: any;
  security: {
    sanitized: boolean;
    piiProtected: boolean;
    validated: boolean;
    violations: string[];
    warnings: string[];
  };
} {
  const result = {
    processedData: { ...data },
    security: {
      sanitized: false,
      piiProtected: false,
      validated: false,
      violations: [] as string[],
      warnings: [] as string[]
    }
  };
  
  try {
    // 1. HTML Sanitization
    if (options.sanitize !== false) {
      const sanitizationResult = sanitizeHtml(
        JSON.stringify(result.processedData),
        options.sanitizationContext || SanitizationContext.RICH_CONTENT
      );
      
      if (sanitizationResult.sanitized !== JSON.stringify(data)) {
        result.security.sanitized = true;
        result.security.warnings.push('Content was sanitized');
      }
      
      if (sanitizationResult.violations.length > 0) {
        result.security.violations.push(...sanitizationResult.violations);
        securityStats.sanitizationViolations += sanitizationResult.violations.length;
      }
      
      try {
        result.processedData = JSON.parse(sanitizationResult.sanitized);
      } catch {
        result.security.warnings.push('Sanitization resulted in invalid JSON');
      }
    }
    
    // 2. PII Protection
    if (options.protectPii) {
      const piiResult = protectPII(result.processedData);
      result.processedData = piiResult.protected;
      result.security.piiProtected = true;
      
      if (piiResult.redactedFields.length > 0 || piiResult.hashedFields.length > 0) {
        result.security.warnings.push(
          `PII protected: ${piiResult.redactedFields.length} redacted, ${piiResult.hashedFields.length} hashed`
        );
        securityStats.piiProtectionEvents++;
      }
    }
    
    // 3. Schema Validation
    if (options.validate && options.schemaKey) {
      const validationResult = validateData(result.processedData, options.schemaKey);
      
      if (validationResult.valid) {
        result.processedData = validationResult.data;
        result.security.validated = true;
      } else {
        result.security.violations.push(
          ...(validationResult.errors || []).map((e: ValidationError) => `Validation: ${e.message}`)
        );
        securityStats.validationErrors += (validationResult.errors || []).length;
      }
    }
    
  } catch (error) {
    result.security.violations.push(`Processing error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    logger.error('Secure data processing error', { error, data });
  }
  
  return result;
}

/**
 * Security Health Check
 * 
 * Provides detailed security status and statistics
 */
export function getSecurityHealth(): {
  status: 'healthy' | 'warning' | 'critical';
  stats: SecurityStats;
  details: {
    cspViolations: Array<{ timestamp: Date; violation: any }>;
    recentViolations: number;
    systemLoad: {
      sanitizationPerformance: number;
      validationPerformance: number;
      avgResponseTime: number;
    };
  };
} {
  const recentViolations = securityStats.sanitizationViolations + 
                          securityStats.cspViolations + 
                          securityStats.validationErrors;
  
  let status: 'healthy' | 'warning' | 'critical' = 'healthy';
  
  if (recentViolations > 100) {
    status = 'critical';
  } else if (recentViolations > 10) {
    status = 'warning';
  }
  
  return {
    status,
    stats: {
      ...securityStats,
      lastUpdated: new Date()
    },
    details: {
      cspViolations: [], // Would be populated from actual CSP violation store
      recentViolations,
      systemLoad: {
        sanitizationPerformance: 0, // Would be calculated from actual metrics
        validationPerformance: 0,   // Would be calculated from actual metrics
        avgResponseTime: 0          // Would be calculated from actual metrics
      }
    }
  };
}

/**
 * Emergency Security Lockdown
 * 
 * Activates maximum security mode in case of detected threats
 */
export function activateSecurityLockdown(): (req: Request, res: Response, next: NextFunction) => void {
  logger.warn('Security lockdown activated');
  
  return (req: Request, res: Response, next: NextFunction): void => {
    // Enable all security features in strict mode
    const lockdownConfig: Wave2SecurityConfig = {
      enableHtmlSanitization: true,
      enableCsp: true,
      enablePiiProtection: true,
      enableSchemaValidation: true,
      sanitizationContext: SanitizationContext.TEXT_ONLY, // Most restrictive
      logSecurityEvents: true,
      strictMode: true
    };
    
    // Apply maximum security processing
    const middleware = createEndpointSecurity({
      sanitizationContext: SanitizationContext.TEXT_ONLY,
      requireValidation: true,
      config: lockdownConfig
    });
    
    middleware(req, res, next);
  };
}

/**
 * Initialize Wave 2 Security
 * 
 * Sets up the complete Wave 2 security system for an Express app
 */
export function initializeWave2Security(
  app: Application,
  config: Partial<Wave2SecurityConfig> = {}
): void {
  const finalConfig = { ...DEFAULT_WAVE2_CONFIG, ...config };
  
  logger.info('Initializing Wave 2 Security System', { config: finalConfig });
  
  // Apply global security middleware
  app.use(createWave2SecurityMiddleware(finalConfig));
  
  // Security headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    const nonce = (req as any).security?.nonce || generateNonce();
    
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Security-Wave', '2');
    res.setHeader('X-Nonce', nonce);
    
    next();
  });
  
  // Health check endpoint
  app.get('/api/security/health', (_req: Request, res: Response) => {
    const health = getSecurityHealth();
    res.json(health);
  });
  
  // Security stats endpoint
  app.get('/api/security/stats', (_req: Request, res: Response) => {
    res.json({
      stats: securityStats,
      config: finalConfig,
      uptime: process.uptime()
    });
  });
  
  logger.info('Wave 2 Security System initialized successfully');
}

/**
 * Reset Security Stats (for testing)
 */
export function resetSecurityStats(): void {
  securityStats = {
    totalRequests: 0,
    sanitizationViolations: 0,
    cspViolations: 0,
    piiProtectionEvents: 0,
    validationErrors: 0,
    lastUpdated: new Date()
  };
}

// Export individual utilities for direct use
export {
  sanitizeHtml,
  createSanitizationMiddleware,
  SanitizationContext
} from '../utils/html-sanitization';

export {
  cspMiddleware,
  generateNonce
} from '../utils/csp-nonce';

export {
  protectPII,
  piiProtectionMiddleware
} from '../utils/pii-protection';

export {
  createValidationMiddleware,
  validateData,
  ValidationError
} from '../utils/schema-validation';

// Export security stats for monitoring
export { securityStats };
