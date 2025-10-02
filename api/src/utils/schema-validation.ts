/**
 * Industry-Grade JSON Schema Validation Utility
 * 
 * Provides comprehensive input validation with:
 * - Per-endpoint schema validation
 * - SQL injection prevention
 * - XSS prevention through input sanitization
 * - Business logic validation
 * - Detailed error reporting
 * - Performance optimization
 */

import Ajv, { ValidateFunction, ErrorObject } from 'ajv';
import addFormats from 'ajv-formats';
import addKeywords from 'ajv-keywords';
import { Request, Response, NextFunction } from 'express';
import { logger } from './logger';

// Initialize AJV with security-focused configuration
const ajv = new Ajv({
  allErrors: true,
  verbose: true,
  strict: true,
  removeAdditional: 'all', // Remove additional properties for security
  useDefaults: true,
  coerceTypes: false, // Strict type checking
  addUsedSchema: false, // Prevent schema pollution
  validateSchema: true
});

// Add format validation and keywords
addFormats(ajv);
addKeywords(ajv);

// Custom security-focused keywords and formats
ajv.addKeyword({
  keyword: 'sanitized',
  type: 'string',
  schemaType: 'boolean',
  compile: (schemaVal: boolean) => {
    return (data: string) => {
      if (!schemaVal) return true;
      
      // Check for potential XSS patterns
      const xssPatterns = [
        /<script[\s\S]*?>[\s\S]*?<\/script>/gi,
        /javascript:/gi,
        /vbscript:/gi,
        /onload\s*=/gi,
        /onerror\s*=/gi,
        /onclick\s*=/gi
      ];
      
      return !xssPatterns.some(pattern => pattern.test(data));
    };
  },
  errors: false,
  metaSchema: {
    type: 'boolean'
  }
});

ajv.addKeyword({
  keyword: 'noSqlInjection',
  type: 'string',
  schemaType: 'boolean',
  compile: (schemaVal: boolean) => {
    return (data: string) => {
      if (!schemaVal) return true;
      
      // Check for SQL injection patterns
      const sqlPatterns = [
        /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|UNION)\b)/gi,
        /(\b(OR|AND)\s+\d+\s*=\s*\d+)/gi,
        /(--|#|\/\*|\*\/)/g,
        /(\b(SCRIPT|IFRAME|OBJECT|EMBED|FORM)\b)/gi
      ];
      
      return !sqlPatterns.some(pattern => pattern.test(data));
    };
  },
  errors: false,
  metaSchema: {
    type: 'boolean'
  }
});

// Add custom formats
ajv.addFormat('strong-password', {
  type: 'string',
  validate: (password: string) => {
    const minLength = 12;
    const hasUpperCase = /[A-Z]/.test(password);
    const hasLowerCase = /[a-z]/.test(password);
    const hasNumbers = /\d/.test(password);
    const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);
    
    return password.length >= minLength && 
           hasUpperCase && 
           hasLowerCase && 
           hasNumbers && 
           hasSpecialChar;
  }
});

ajv.addFormat('business-email', {
  type: 'string',
  validate: (email: string) => {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    const businessDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com'];
    
    if (!emailRegex.test(email)) return false;
    
    const domain = email.split('@')[1]?.toLowerCase();
    return !businessDomains.includes(domain);
  }
});

ajv.addFormat('alphanumeric-underscore', {
  type: 'string',
  validate: /^[a-zA-Z0-9_]+$/
});

ajv.addFormat('safe-filename', {
  type: 'string',
  validate: (filename: string) => {
    const unsafeChars = /[<>:"/\\|?*\x00-\x1f]/;
    const reservedNames = ['CON', 'PRN', 'AUX', 'NUL', 'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9', 'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9'];
    
    if (unsafeChars.test(filename)) return false;
    if (reservedNames.includes(filename.toUpperCase())) return false;
    if (filename.startsWith('.') || filename.endsWith('.')) return false;
    
    return filename.length > 0 && filename.length <= 255;
  }
});

// Schema definitions for common endpoints (using any to avoid complex type issues)
export const commonSchemas: Record<string, any> = {
  // User registration schema
  userRegistration: {
    type: 'object',
    properties: {
      email: {
        type: 'string',
        format: 'email',
        maxLength: 254,
        sanitized: true,
        noSqlInjection: true
      },
      password: {
        type: 'string',
        format: 'strong-password',
        minLength: 12,
        maxLength: 128
      },
      firstName: {
        type: 'string',
        minLength: 1,
        maxLength: 50,
        pattern: '^[a-zA-Z\\s\\-\']+$',
        sanitized: true
      },
      lastName: {
        type: 'string',
        minLength: 1,
        maxLength: 50,
        pattern: '^[a-zA-Z\\s\\-\']+$',
        sanitized: true
      },
      company: {
        type: 'string',
        minLength: 1,
        maxLength: 100,
        sanitized: true,
        noSqlInjection: true
      },
      role: {
        type: 'string',
        enum: ['admin', 'user', 'viewer', 'auditor'],
        sanitized: true
      }
    },
    required: ['email', 'password', 'firstName', 'lastName'],
    additionalProperties: false
  },

  // Login schema
  userLogin: {
    type: 'object',
    properties: {
      email: {
        type: 'string',
        format: 'email',
        maxLength: 254,
        sanitized: true
      },
      password: {
        type: 'string',
        minLength: 1,
        maxLength: 128
      },
      rememberMe: {
        type: 'boolean'
      }
    },
    required: ['email', 'password'],
    additionalProperties: false
  },

  // File upload schema
  fileUpload: {
    type: 'object',
    properties: {
      filename: {
        type: 'string',
        format: 'safe-filename',
        maxLength: 255,
        sanitized: true
      },
      contentType: {
        type: 'string',
        enum: ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'text/plain', 'text/csv'],
        sanitized: true
      },
      size: {
        type: 'number',
        minimum: 1,
        maximum: 10485760 // 10MB
      },
      description: {
        type: 'string',
        maxLength: 500,
        sanitized: true,
        noSqlInjection: true
      }
    },
    required: ['filename', 'contentType', 'size'],
    additionalProperties: false
  },

  // Search query schema
  searchQuery: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        minLength: 1,
        maxLength: 200,
        sanitized: true,
        noSqlInjection: true
      },
      filters: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['user', 'document', 'audit', 'system']
          },
          dateFrom: {
            type: 'string',
            format: 'date'
          },
          dateTo: {
            type: 'string',
            format: 'date'
          },
          status: {
            type: 'string',
            enum: ['active', 'inactive', 'pending', 'archived']
          }
        },
        additionalProperties: false
      },
      pagination: {
        type: 'object',
        properties: {
          page: {
            type: 'number',
            minimum: 1,
            maximum: 1000
          },
          limit: {
            type: 'number',
            minimum: 1,
            maximum: 100
          }
        },
        required: ['page', 'limit'],
        additionalProperties: false
      }
    },
    required: ['query'],
    additionalProperties: false
  }
};

// Compiled validators cache
const validatorCache = new Map<string, ValidateFunction>();

/**
 * Get or create a compiled validator for a schema
 */
export function getValidator(schemaKey: string, schema?: any): ValidateFunction {
  let validator = validatorCache.get(schemaKey);
  
  if (!validator) {
    const schemaToCompile = schema || commonSchemas[schemaKey];
    if (!schemaToCompile) {
      throw new Error(`Schema not found: ${schemaKey}`);
    }
    
    validator = ajv.compile(schemaToCompile);
    validatorCache.set(schemaKey, validator);
  }
  
  return validator;
}

/**
 * Validate data against a schema
 */
export function validateData<T>(
  data: unknown,
  schemaKey: string,
  schema?: any
): {
  valid: boolean;
  data?: T;
  errors?: ValidationError[];
} {
  try {
    const validator = getValidator(schemaKey, schema);
    const valid = validator(data);
    
    if (valid) {
      return {
        valid: true,
        data: data as T
      };
    } else {
      const errors = formatValidationErrors(validator.errors || []);
      
      logger.warn('Schema validation failed', {
        schemaKey,
        errors: errors.map(e => ({ field: e.field, message: e.message })),
        dataKeys: typeof data === 'object' && data ? Object.keys(data) : []
      });
      
      return {
        valid: false,
        errors
      };
    }
  } catch (error) {
    logger.error('Schema validation error', {
      schemaKey,
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    
    return {
      valid: false,
      errors: [{
        field: 'schema',
        message: 'Schema validation failed',
        code: 'SCHEMA_ERROR'
      }]
    };
  }
}

/**
 * Format AJV validation errors into a more user-friendly format
 */
function formatValidationErrors(ajvErrors: ErrorObject[]): ValidationError[] {
  return ajvErrors.map(error => {
    const field = error.instancePath?.replace(/^\//, '') || error.schemaPath?.split('/').pop() || 'unknown';
    
    let message = error.message || 'Invalid value';
    let code = 'VALIDATION_ERROR';
    
    // Customize error messages based on keyword
    switch (error.keyword) {
      case 'required':
        message = `${error.params?.missingProperty || field} is required`;
        code = 'REQUIRED_FIELD';
        break;
      case 'format':
        if (error.params?.format === 'email') {
          message = 'Invalid email format';
          code = 'INVALID_EMAIL';
        } else if (error.params?.format === 'strong-password') {
          message = 'Password must be at least 12 characters with uppercase, lowercase, numbers, and special characters';
          code = 'WEAK_PASSWORD';
        } else {
          message = `Invalid ${error.params?.format} format`;
          code = 'INVALID_FORMAT';
        }
        break;
      case 'minLength':
        message = `${field} must be at least ${error.params?.limit} characters long`;
        code = 'TOO_SHORT';
        break;
      case 'maxLength':
        message = `${field} must be no more than ${error.params?.limit} characters long`;
        code = 'TOO_LONG';
        break;
      case 'pattern':
        message = `${field} contains invalid characters`;
        code = 'INVALID_PATTERN';
        break;
      case 'enum':
        message = `${field} must be one of: ${error.params?.allowedValues?.join(', ')}`;
        code = 'INVALID_ENUM';
        break;
      case 'sanitized':
        message = `${field} contains potentially unsafe content`;
        code = 'UNSAFE_CONTENT';
        break;
      case 'noSqlInjection':
        message = `${field} contains potentially malicious content`;
        code = 'SECURITY_VIOLATION';
        break;
    }
    
    return {
      field,
      message,
      code,
      value: error.data
    };
  });
}

/**
 * Express middleware for schema validation
 */
export function createValidationMiddleware(
  schemaKey: string,
  schema?: any,
  validateBody = true,
  validateQuery = false,
  validateParams = false
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    
    // Validate request body
    if (validateBody && req.body) {
      const bodyResult = validateData(req.body, schemaKey, schema);
      
      if (!bodyResult.valid) {
        res.status(400).json({
          error: 'Validation Error',
          message: 'Request body validation failed',
          details: bodyResult.errors
        });
        return;
      }
      
      // Replace req.body with validated and sanitized data
      req.body = bodyResult.data;
    }
    
    // Validate query parameters
    if (validateQuery && req.query) {
      const queryResult = validateData(req.query, `${schemaKey}_query`, schema);
      
      if (!queryResult.valid) {
        res.status(400).json({
          error: 'Validation Error',
          message: 'Query parameters validation failed',
          details: queryResult.errors
        });
        return;
      }
      
      // Type assertion for Express compatibility
      req.query = queryResult.data as any;
    }
    
    // Validate route parameters
    if (validateParams && req.params) {
      const paramsResult = validateData(req.params, `${schemaKey}_params`, schema);
      
      if (!paramsResult.valid) {
        res.status(400).json({
          error: 'Validation Error',
          message: 'Route parameters validation failed',
          details: paramsResult.errors
        });
        return;
      }
      
      // Type assertion for Express compatibility
      req.params = paramsResult.data as any;
    }
    
    // Log successful validation
    logger.debug('Request validation successful', {
      schemaKey,
      endpoint: req.path,
      method: req.method,
      validatedBody: !!validateBody,
      validatedQuery: !!validateQuery,
      validatedParams: !!validateParams
    });
    
    next();
  };
}

/**
 * Validate file upload specifically
 */
export function validateFileUpload(file: any): {
  valid: boolean;
  errors?: ValidationError[];
} {
  const fileData = {
    filename: file.originalname,
    contentType: file.mimetype,
    size: file.size
  };
  
  return validateData(fileData, 'fileUpload');
}

/**
 * Create dynamic schema for specific endpoints
 */
export function createEndpointSchema(
  properties: Record<string, any>,
  required: string[] = [],
  additionalOptions: {
    additionalProperties?: boolean;
    title?: string;
    description?: string;
  } = {}
): any {
  return {
    type: 'object',
    properties,
    required,
    additionalProperties: additionalOptions.additionalProperties ?? false,
    title: additionalOptions.title,
    description: additionalOptions.description
  };
}

/**
 * Validation error interface
 */
export interface ValidationError {
  field: string;
  message: string;
  code: string;
  value?: any;
}

/**
 * Clear validator cache (useful for testing)
 */
export function clearValidatorCache(): void {
  validatorCache.clear();
}

/**
 * Get validation statistics
 */
export function getValidationStats(): {
  cachedValidators: number;
  totalSchemas: number;
} {
  return {
    cachedValidators: validatorCache.size,
    totalSchemas: Object.keys(commonSchemas).length
  };
}

// Export commonly used validators for direct use
export const validators = {
  userRegistration: getValidator('userRegistration'),
  userLogin: getValidator('userLogin'),
  fileUpload: getValidator('fileUpload'),
  searchQuery: getValidator('searchQuery')
};

// Export middleware factories for common endpoints
export const validationMiddleware = {
  userRegistration: () => createValidationMiddleware('userRegistration'),
  userLogin: () => createValidationMiddleware('userLogin'),
  fileUpload: () => createValidationMiddleware('fileUpload'),
  searchQuery: () => createValidationMiddleware('searchQuery')
};
