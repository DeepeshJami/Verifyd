/**
 * Content Security Policy (CSP) with Nonce Implementation
 * Provides dynamic nonce generation for secure inline script execution
 */

import { Request, Response, NextFunction } from 'express';
import * as crypto from 'crypto';
import { logger } from './logger';

/**
 * CSP directives configuration
 */
interface CSPConfig {
  defaultSrc: string[];
  scriptSrc: string[];
  styleSrc: string[];
  imgSrc: string[];
  connectSrc: string[];
  fontSrc: string[];
  objectSrc: string[];
  mediaSrc: string[];
  frameSrc: string[];
  childSrc: string[];
  formAction: string[];
  frameAncestors: string[];
  baseUri: string[];
  manifestSrc: string[];
  workerSrc: string[];
  upgradeInsecureRequests: boolean;
  blockAllMixedContent: boolean;
  reportUri?: string;
  reportTo?: string;
}

/**
 * Default CSP configuration with security-first approach
 */
const DEFAULT_CSP_CONFIG: CSPConfig = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"], // Nonce will be added dynamically
  styleSrc: ["'self'", "'unsafe-inline'"], // Allow inline styles for flexibility
  imgSrc: ["'self'", "data:", "https:"],
  connectSrc: ["'self'"],
  fontSrc: ["'self'", "https:", "data:"],
  objectSrc: ["'none'"],
  mediaSrc: ["'self'"],
  frameSrc: ["'none'"],
  childSrc: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  baseUri: ["'self'"],
  manifestSrc: ["'self'"],
  workerSrc: ["'self'"],
  upgradeInsecureRequests: true,
  blockAllMixedContent: true
};

/**
 * Environment-specific CSP configurations
 */
const ENVIRONMENT_CSP_CONFIGS: Record<string, Partial<CSPConfig>> = {
  development: {
    scriptSrc: ["'self'", "'unsafe-eval'"], // Allow eval for dev tools
    connectSrc: ["'self'", "ws:", "wss:", "localhost:*"] // Allow WebSocket connections
  },
  
  test: {
    scriptSrc: ["'self'", "'unsafe-eval'", "'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'"]
  },
  
  staging: {
    reportUri: '/api/v1/csp-report',
    connectSrc: ["'self'", "https://*.staging.verifyd.com"]
  },
  
  production: {
    reportUri: '/api/v1/csp-report',
    reportTo: 'csp-violation-reports',
    connectSrc: ["'self'", "https://*.verifyd.com"],
    upgradeInsecureRequests: true,
    blockAllMixedContent: true
  }
};

/**
 * Generate cryptographically secure nonce
 */
export function generateNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

/**
 * Build CSP header value from configuration
 */
function buildCSPHeader(config: CSPConfig, nonce?: string): string {
  const directives: string[] = [];

  // Add nonce to script-src if provided
  const scriptSrc = [...config.scriptSrc];
  if (nonce) {
    scriptSrc.push(`'nonce-${nonce}'`);
  }

  // Build directive strings
  if (config.defaultSrc.length > 0) {
    directives.push(`default-src ${config.defaultSrc.join(' ')}`);
  }
  
  if (scriptSrc.length > 0) {
    directives.push(`script-src ${scriptSrc.join(' ')}`);
  }
  
  if (config.styleSrc.length > 0) {
    directives.push(`style-src ${config.styleSrc.join(' ')}`);
  }
  
  if (config.imgSrc.length > 0) {
    directives.push(`img-src ${config.imgSrc.join(' ')}`);
  }
  
  if (config.connectSrc.length > 0) {
    directives.push(`connect-src ${config.connectSrc.join(' ')}`);
  }
  
  if (config.fontSrc.length > 0) {
    directives.push(`font-src ${config.fontSrc.join(' ')}`);
  }
  
  if (config.objectSrc.length > 0) {
    directives.push(`object-src ${config.objectSrc.join(' ')}`);
  }
  
  if (config.mediaSrc.length > 0) {
    directives.push(`media-src ${config.mediaSrc.join(' ')}`);
  }
  
  if (config.frameSrc.length > 0) {
    directives.push(`frame-src ${config.frameSrc.join(' ')}`);
  }
  
  if (config.childSrc.length > 0) {
    directives.push(`child-src ${config.childSrc.join(' ')}`);
  }
  
  if (config.formAction.length > 0) {
    directives.push(`form-action ${config.formAction.join(' ')}`);
  }
  
  if (config.frameAncestors.length > 0) {
    directives.push(`frame-ancestors ${config.frameAncestors.join(' ')}`);
  }
  
  if (config.baseUri.length > 0) {
    directives.push(`base-uri ${config.baseUri.join(' ')}`);
  }
  
  if (config.manifestSrc.length > 0) {
    directives.push(`manifest-src ${config.manifestSrc.join(' ')}`);
  }
  
  if (config.workerSrc.length > 0) {
    directives.push(`worker-src ${config.workerSrc.join(' ')}`);
  }

  // Add boolean directives
  if (config.upgradeInsecureRequests) {
    directives.push('upgrade-insecure-requests');
  }
  
  if (config.blockAllMixedContent) {
    directives.push('block-all-mixed-content');
  }

  // Add reporting directives
  if (config.reportUri) {
    directives.push(`report-uri ${config.reportUri}`);
  }
  
  if (config.reportTo) {
    directives.push(`report-to ${config.reportTo}`);
  }

  return directives.join('; ');
}

/**
 * Merge CSP configurations
 */
function mergeCSPConfigs(base: CSPConfig, override: Partial<CSPConfig>): CSPConfig {
  return {
    ...base,
    ...override,
    // Merge arrays instead of overriding
    defaultSrc: override.defaultSrc || base.defaultSrc,
    scriptSrc: override.scriptSrc || base.scriptSrc,
    styleSrc: override.styleSrc || base.styleSrc,
    imgSrc: override.imgSrc || base.imgSrc,
    connectSrc: override.connectSrc || base.connectSrc,
    fontSrc: override.fontSrc || base.fontSrc,
    objectSrc: override.objectSrc || base.objectSrc,
    mediaSrc: override.mediaSrc || base.mediaSrc,
    frameSrc: override.frameSrc || base.frameSrc,
    childSrc: override.childSrc || base.childSrc,
    formAction: override.formAction || base.formAction,
    frameAncestors: override.frameAncestors || base.frameAncestors,
    baseUri: override.baseUri || base.baseUri,
    manifestSrc: override.manifestSrc || base.manifestSrc,
    workerSrc: override.workerSrc || base.workerSrc
  };
}

/**
 * Get CSP configuration for current environment
 */
function getCSPConfig(): CSPConfig {
  const environment = process.env.NODE_ENV || 'development';
  const envConfig = ENVIRONMENT_CSP_CONFIGS[environment] || {};
  
  return mergeCSPConfigs(DEFAULT_CSP_CONFIG, envConfig);
}

/**
 * CSP middleware with nonce generation
 */
export function cspMiddleware(options: {
  generateNonce?: boolean;
  reportOnly?: boolean;
  customConfig?: Partial<CSPConfig>;
} = {}) {
  const {
    generateNonce: shouldGenerateNonce = true,
    reportOnly = false,
    customConfig = {}
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // Generate nonce for this request
      const nonce = shouldGenerateNonce ? generateNonce() : undefined;
      
      // Store nonce in response locals for template use
      if (nonce) {
        res.locals.cspNonce = nonce;
        res.locals.nonce = nonce; // Alternative access
      }

      // Get CSP configuration
      const baseConfig = getCSPConfig();
      const finalConfig = mergeCSPConfigs(baseConfig, customConfig);

      // Build CSP header
      const cspHeader = buildCSPHeader(finalConfig, nonce);
      
      // Set CSP header (report-only or enforcing)
      const headerName = reportOnly 
        ? 'Content-Security-Policy-Report-Only'
        : 'Content-Security-Policy';
      
      res.setHeader(headerName, cspHeader);

      // Log CSP policy setting
      logger.debug('CSP policy set', {
        headerName,
        policy: cspHeader,
        nonce: nonce ? 'generated' : 'none',
        reportOnly,
        path: req.path,
        operation: 'csp_policy_set'
      });

      next();
    } catch (error) {
      logger.error('CSP middleware error', {
        error: error instanceof Error ? error.message : String(error),
        path: req.path,
        operation: 'csp_middleware_error'
      });
      
      // Continue without CSP on error (fail open)
      next();
    }
  };
}

/**
 * CSP violation reporting endpoint handler
 */
export function cspViolationHandler() {
  return (req: Request, res: Response): void => {
    try {
      const violation = req.body;
      
      // Log CSP violation
      logger.warn('CSP violation reported', {
        violation,
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        timestamp: new Date().toISOString(),
        operation: 'csp_violation'
      });

      // In production, you might want to:
      // 1. Store violations in database
      // 2. Send alerts for critical violations
      // 3. Aggregate violations for analysis
      
      res.status(204).end(); // No content response
    } catch (error) {
      logger.error('CSP violation handler error', {
        error: error instanceof Error ? error.message : String(error),
        operation: 'csp_violation_handler_error'
      });
      
      res.status(400).json({ error: 'Invalid violation report' });
    }
  };
}

/**
 * Helper to generate script tag with nonce
 */
export function scriptWithNonce(script: string, res: Response): string {
  const nonce = res.locals.cspNonce;
  
  if (nonce) {
    return `<script nonce="${nonce}">${script}</script>`;
  }
  
  // Fallback without nonce (not recommended for production)
  logger.warn('Script generated without nonce - CSP may block', {
    operation: 'script_without_nonce'
  });
  
  return `<script>${script}</script>`;
}

/**
 * Helper to check if current environment allows unsafe inline
 */
export function isUnsafeInlineAllowed(): boolean {
  const environment = process.env.NODE_ENV || 'development';
  return ['development', 'test'].includes(environment);
}

/**
 * Validate CSP configuration
 */
export function validateCSPConfig(config: CSPConfig): {
  valid: boolean;
  warnings: string[];
  errors: string[];
} {
  const warnings: string[] = [];
  const errors: string[] = [];

  // Check for dangerous directives
  if (config.scriptSrc.includes("'unsafe-eval'")) {
    warnings.push("'unsafe-eval' in script-src reduces security");
  }
  
  if (config.scriptSrc.includes("'unsafe-inline'")) {
    warnings.push("'unsafe-inline' in script-src is dangerous - use nonces instead");
  }

  if (config.objectSrc.length > 0 && !config.objectSrc.includes("'none'")) {
    warnings.push("object-src should be 'none' to prevent Flash/plugin attacks");
  }

  // Check for missing important directives
  if (!config.frameAncestors.includes("'none'") && !config.frameAncestors.includes("'self'")) {
    warnings.push("frame-ancestors should be set to prevent clickjacking");
  }

  // Check environment-specific issues
  const environment = process.env.NODE_ENV || 'development';
  if (environment === 'production') {
    if (!config.upgradeInsecureRequests) {
      warnings.push('upgrade-insecure-requests should be enabled in production');
    }
    
    if (!config.reportUri && !config.reportTo) {
      warnings.push('CSP reporting should be enabled in production');
    }
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors
  };
}

export default {
  cspMiddleware,
  cspViolationHandler,
  generateNonce,
  scriptWithNonce,
  isUnsafeInlineAllowed,
  validateCSPConfig
};
