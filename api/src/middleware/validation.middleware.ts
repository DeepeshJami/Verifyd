/**
 * Input Validation and Sanitization Middleware
 * Provides comprehensive input validation, sanitization, and security checks
 */

import { Request, Response, NextFunction } from 'express';
import { SECURITY_CONFIG } from '../config/security.config';
import { logger } from '../utils/logger';
import { validateUrlForSSRF } from '../utils/ssrf-protection';

interface ValidationOptions {
  maxFieldLength?: number;
  maxArrayLength?: number;
  allowedContentTypes?: string[];
  sanitizeHtml?: boolean;
  requireContentType?: boolean;
}

/**
 * Basic input validation middleware
 */
export function validateInput(options: ValidationOptions = {}) {
  const {
    maxFieldLength = SECURITY_CONFIG.INPUT_VALIDATION.MAX_FIELD_LENGTH,
    maxArrayLength = SECURITY_CONFIG.INPUT_VALIDATION.MAX_ARRAY_LENGTH,
    allowedContentTypes = SECURITY_CONFIG.INPUT_VALIDATION.ALLOWED_CONTENT_TYPES,
    sanitizeHtml = true,
    requireContentType = true
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const correlationId = Array.isArray(req.headers['x-correlation-id']) 
        ? req.headers['x-correlation-id'][0] 
        : req.headers['x-correlation-id'] || 'unknown';

      // Validate Content-Type header
      if (requireContentType && req.method !== 'GET' && req.method !== 'DELETE') {
        const contentType = req.headers['content-type'];
        if (!contentType) {
          logger.warn('Missing Content-Type header', { 
            method: req.method, 
            path: req.path,
            requestId: correlationId 
          });
          res.status(400).json({
            error: 'Bad Request',
            message: 'Content-Type header is required'
          });
          return;
        }

        const baseContentType = contentType.split(';')[0].trim();
        if (!allowedContentTypes.includes(baseContentType as any)) {
          logger.warn('Invalid Content-Type', { 
            contentType: baseContentType,
            allowed: allowedContentTypes,
            requestId: correlationId 
          });
          res.status(415).json({
            error: 'Unsupported Media Type',
            message: `Content-Type ${baseContentType} is not supported`,
            supportedTypes: allowedContentTypes
          });
          return;
        }
      }

      // Validate and sanitize request body
      if (req.body && typeof req.body === 'object') {
        const validationResult = validateObject(req.body, {
          maxFieldLength,
          maxArrayLength,
          sanitizeHtml,
          path: 'body'
        });

        if (!validationResult.valid) {
          logger.warn('Input validation failed', {
            errors: validationResult.errors,
            path: req.path,
            requestId: correlationId
          });
          res.status(400).json({
            error: 'Validation Error',
            message: 'Invalid input data',
            details: validationResult.errors
          });
          return;
        }

        // Replace body with sanitized version
        req.body = validationResult.sanitized;
      }

      // Validate query parameters
      if (req.query && Object.keys(req.query).length > 0) {
        const queryValidation = validateObject(req.query, {
          maxFieldLength: maxFieldLength / 2, // Shorter limits for query params
          maxArrayLength: Math.min(maxArrayLength, 20),
          sanitizeHtml: true,
          path: 'query'
        });

        if (!queryValidation.valid) {
          logger.warn('Query parameter validation failed', {
            errors: queryValidation.errors,
            path: req.path,
            requestId: correlationId
          });
          res.status(400).json({
            error: 'Validation Error',
            message: 'Invalid query parameters',
            details: queryValidation.errors
          });
          return;
        }

        req.query = queryValidation.sanitized;
      }

      next();
    } catch (error) {
      const correlationId = Array.isArray(req.headers['x-correlation-id']) 
        ? req.headers['x-correlation-id'][0] 
        : req.headers['x-correlation-id'] || 'unknown';
        
      logger.error('Input validation middleware error', {
        error: error instanceof Error ? error.message : String(error),
        path: req.path,
        requestId: correlationId
      });
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Validation processing failed'
      });
    }
  };
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
  sanitized: any;
}

interface ValidateObjectOptions {
  maxFieldLength: number;
  maxArrayLength: number;
  sanitizeHtml: boolean;
  path: string;
  depth?: number;
}

/**
 * Recursively validate and sanitize an object
 */
/**
 * Recursively validate and sanitize an object
 */
function validateObject(obj: any, options: ValidateObjectOptions): ValidationResult {
  const { maxFieldLength: _maxFieldLength, maxArrayLength, sanitizeHtml: _sanitizeHtml, path, depth = 0 } = options;
  const errors: string[] = [];
  const sanitized: any = Array.isArray(obj) ? [] : {};

  // Prevent deep nesting attacks
  if (depth > 10) {
    errors.push(`${path}: Object nesting too deep (max 10 levels)`);
    return { valid: false, errors, sanitized: null };
  }

  // Handle arrays
  if (Array.isArray(obj)) {
    if (obj.length > maxArrayLength) {
      errors.push(`${path}: Array too long (max ${maxArrayLength} items)`);
      return { valid: false, errors, sanitized: null };
    }

    for (let i = 0; i < obj.length; i++) {
      const itemPath = `${path}[${i}]`;
      const itemResult = validateValue(obj[i], {
        ...options,
        path: itemPath,
        depth: depth + 1
      });

      if (!itemResult.valid) {
        errors.push(...itemResult.errors);
      } else {
        sanitized[i] = itemResult.sanitized;
      }
    }
  } else if (obj && typeof obj === 'object') {
    // Handle objects
    const keys = Object.keys(obj);
    
    // Limit number of keys to prevent DoS
    if (keys.length > 100) {
      errors.push(`${path}: Too many object keys (max 100)`);
      return { valid: false, errors, sanitized: null };
    }

    for (const key of keys) {
      // Validate key name
      if (key.length > 100) {
        errors.push(`${path}.${key}: Key name too long (max 100 characters)`);
        continue;
      }

      if (!isValidKeyName(key)) {
        errors.push(`${path}.${key}: Invalid key name format`);
        continue;
      }

      const fieldPath = `${path}.${key}`;
      const fieldResult = validateValue(obj[key], {
        ...options,
        path: fieldPath,
        depth: depth + 1
      });

      if (!fieldResult.valid) {
        errors.push(...fieldResult.errors);
      } else {
        sanitized[key] = fieldResult.sanitized;
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    sanitized: errors.length === 0 ? sanitized : null
  };
}

/**
 * Validate and sanitize a single value
 */
function validateValue(value: any, options: ValidateObjectOptions): ValidationResult {
  const { maxFieldLength, sanitizeHtml, path } = options;

  if (value === null || value === undefined) {
    return { valid: true, errors: [], sanitized: value };
  }

  // Handle strings
  if (typeof value === 'string') {
    if (value.length > maxFieldLength) {
      return {
        valid: false,
        errors: [`${path}: String too long (max ${maxFieldLength} characters)`],
        sanitized: null
      };
    }

    // Basic HTML sanitization (remove script tags and on* attributes)
    let sanitized = sanitizeHtml ? sanitizeHtmlBasic(value) : value;
    
    // Additional sanitization
    sanitized = sanitized.trim();
    
    // Check for potential injection attempts
    if (containsSqlInjection(sanitized)) {
      return {
        valid: false,
        errors: [`${path}: Potential SQL injection detected`],
        sanitized: null
      };
    }

    if (containsScriptInjection(sanitized)) {
      return {
        valid: false,
        errors: [`${path}: Potential script injection detected`],
        sanitized: null
      };
    }

    return { valid: true, errors: [], sanitized };
  }

  // Handle numbers
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return {
        valid: false,
        errors: [`${path}: Invalid number (must be finite)`],
        sanitized: null
      };
    }

    // Check for reasonable number ranges
    if (Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      return {
        valid: false,
        errors: [`${path}: Number out of safe range`],
        sanitized: null
      };
    }

    return { valid: true, errors: [], sanitized: value };
  }

  // Handle booleans
  if (typeof value === 'boolean') {
    return { valid: true, errors: [], sanitized: value };
  }

  // Handle objects and arrays recursively
  if (typeof value === 'object') {
    return validateObject(value, options);
  }

  // Reject other types
  return {
    valid: false,
    errors: [`${path}: Unsupported data type (${typeof value})`],
    sanitized: null
  };
}

/**
 * Basic HTML sanitization without external dependencies
 */
function sanitizeHtmlBasic(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/vbscript:/gi, '')
    .replace(/data:/gi, '');
}

/**
 * Validate key names (allow alphanumeric, underscore, dash)
 */
function isValidKeyName(key: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(key);
}

/**
 * Check for potential SQL injection patterns
 */
function containsSqlInjection(value: string): boolean {
  const sqlPatterns = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE)\b)/i,
    /(UNION\s+SELECT)/i,
    /(\bOR\b.*=.*\bOR\b)/i,
    /(\bAND\b.*=.*\bAND\b)/i,
    /(;|\-\-)/,
    /(\'\s*(OR|AND)\s*\'\s*=\s*\')/i
  ];

  return sqlPatterns.some(pattern => pattern.test(value));
}

/**
 * Check for potential script injection patterns
 */
function containsScriptInjection(value: string): boolean {
  const scriptPatterns = [
    /<script[\s\S]*?>[\s\S]*?<\/script>/i,
    /javascript:/i,
    /on\w+\s*=/i,
    /<iframe/i,
    /<object/i,
    /<embed/i,
    /eval\s*\(/i,
    /document\.cookie/i,
    /window\.location/i
  ];

  return scriptPatterns.some(pattern => pattern.test(value));
}

/**
 * Validate specific data types with custom rules
 */
export const validators = {
  email: (email: string): boolean => {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email) && email.length <= 254;
  },

  phone: (phone: string): boolean => {
    // Allow international phone number formats
    const cleaned = phone.replace(/[\s\-\(\)\.]/g, '');
    return /^\+?[1-9]\d{7,14}$/.test(cleaned);
  },

  url: async (url: string): Promise<boolean> => {
    try {
      const result = await validateUrlForSSRF(url);
      return result.valid;
    } catch {
      return false;
    }
  },

  uuid: (uuid: string): boolean => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  },

  slug: (slug: string): boolean => {
    return /^[a-z0-9-]+$/.test(slug) && slug.length >= 3 && slug.length <= 50;
  },

  apiKey: (key: string): boolean => {
    return key.startsWith('vfy_') && key.length >= 36;
  }
};

/**
 * Middleware for validating specific field types
 */
export function validateFields(fieldValidations: Record<string, keyof typeof validators>) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const errors: string[] = [];

    for (const [fieldPath, validatorType] of Object.entries(fieldValidations)) {
      const value = getNestedValue(req.body, fieldPath);
      
      if (value !== undefined && value !== null) {
        const validator = validators[validatorType];
        let isValid: boolean;
        
        // Handle async validators
        if (validator.constructor.name === 'AsyncFunction') {
          isValid = await (validator as any)(String(value));
        } else {
          isValid = (validator as any)(String(value));
        }
        
        if (!isValid) {
          errors.push(`${fieldPath}: Invalid ${validatorType} format`);
        }
      }
    }

    if (errors.length > 0) {
      res.status(400).json({
        error: 'Validation Error',
        message: 'Field validation failed',
        details: errors
      });
      return;
    }

    next();
  };
}

/**
 * Get nested value from object using dot notation
 */
function getNestedValue(obj: any, path: string): any {
  return path.split('.').reduce((current, key) => {
    return current && current[key];
  }, obj);
}

export default { validateInput, validateFields, validators };
