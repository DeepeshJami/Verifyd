/**
 * PII Hashing and Protection Utilities
 * Implements SHA-256 hashing for sensitive data in audit logs
 */

import * as crypto from 'crypto';
import { SECURITY_CONFIG } from '../config/security.config';
import { logger } from './logger';

/**
 * Salt management for PII hashing
 */
class SaltManager {
  private static salt: string | null = null;

  static getSalt(): string {
    if (!this.salt) {
      // Try to get salt from environment
      const envSalt = process.env.PII_HASH_SALT;
      
      if (envSalt) {
        this.salt = envSalt;
      } else {
        // Generate a new salt (should be persisted in production)
        this.salt = crypto.randomBytes(32).toString('hex');
        logger.warn('Generated new PII hash salt - ensure this is persisted securely', {
          operation: 'pii_salt_generation'
        });
      }
    }
    
    return this.salt;
  }

  static setSalt(salt: string): void {
    this.salt = salt;
  }
}

/**
 * Hash a value using SHA-256 with salt
 */
export function hashPII(value: string): string {
  if (!value || typeof value !== 'string') {
    return '[EMPTY]';
  }

  try {
    const salt = SaltManager.getSalt();
    const hash = crypto.createHash('sha256');
    hash.update(salt + value);
    
    // Return first 48 characters for readability while maintaining uniqueness
    const fullHash = hash.digest('hex');
    return `sha256:${fullHash.substring(0, 48)}`;
  } catch (error) {
    logger.error('PII hashing error', {
      error: error instanceof Error ? error.message : String(error),
      operation: 'pii_hash_error'
    });
    
    return '[HASH_ERROR]';
  }
}

/**
 * Hash multiple PII fields in an object
 */
export function hashPIIFields(
  data: Record<string, any>,
  fieldsToHash: readonly string[] = SECURITY_CONFIG.PII_PROTECTION.HASH_FIELDS
): Record<string, any> {
  if (!data || typeof data !== 'object') {
    return data;
  }

  const result = { ...data };

  for (const fieldPath of fieldsToHash) {
    const value = getNestedValue(result, fieldPath);
    
    if (value && typeof value === 'string') {
      setNestedValue(result, fieldPath, hashPII(value));
    }
  }

  return result;
}

/**
 * Redact sensitive fields from data
 */
export function redactSensitiveFields(
  data: Record<string, any>,
  fieldsToRedact: readonly string[] = SECURITY_CONFIG.PII_PROTECTION.SENSITIVE_FIELDS
): Record<string, any> {
  if (!data || typeof data !== 'object') {
    return data;
  }

  const result = Array.isArray(data) ? [...data] : { ...data };

  for (const [key, value] of Object.entries(result)) {
    const keyLower = key.toLowerCase();
    
    // Check if field should be redacted
    const shouldRedact = fieldsToRedact.some(field => 
      keyLower.includes(field.toLowerCase())
    );

    if (shouldRedact) {
      (result as any)[key] = '[REDACTED]';
    } else if (typeof value === 'string' && value.length > SECURITY_CONFIG.PII_PROTECTION.TRUNCATE_LENGTH) {
      // Truncate long strings
      (result as any)[key] = value.substring(0, SECURITY_CONFIG.PII_PROTECTION.TRUNCATE_LENGTH) + '...';
    } else if (typeof value === 'object' && value !== null) {
      // Recursively process nested objects
      (result as any)[key] = redactSensitiveFields(value, fieldsToRedact);
    }
  }

  return result;
}

/**
 * Comprehensive PII protection: redact sensitive fields and hash specified fields
 */
export function protectPII(
  data: Record<string, any>,
  options: {
    redactFields?: readonly string[];
    hashFields?: readonly string[];
    truncateLength?: number;
    logOperation?: boolean;
  } = {}
): {
  protected: Record<string, any>;
  redactedFields: string[];
  hashedFields: string[];
} {
  const {
    redactFields = SECURITY_CONFIG.PII_PROTECTION.SENSITIVE_FIELDS,
    hashFields = SECURITY_CONFIG.PII_PROTECTION.HASH_FIELDS,
    truncateLength = SECURITY_CONFIG.PII_PROTECTION.TRUNCATE_LENGTH,
    logOperation = false
  } = options;

  if (!data || typeof data !== 'object') {
    return { protected: data, redactedFields: [], hashedFields: [] };
  }

  let result = { ...data };
  const redactedFields: string[] = [];
  const hashedFields: string[] = [];

  // First pass: redact sensitive fields
  for (const [key, value] of Object.entries(result)) {
    const keyLower = key.toLowerCase();
    
    const shouldRedact = redactFields.some(field => 
      keyLower.includes(field.toLowerCase())
    );

    const shouldHash = hashFields.some(field => 
      keyLower.includes(field.toLowerCase())
    );

    if (shouldRedact && !shouldHash) {
      // Redact but don't hash
      (result as any)[key] = '[REDACTED]';
      redactedFields.push(key);
    } else if (shouldHash && typeof value === 'string') {
      // Hash the value
      (result as any)[key] = hashPII(value);
      hashedFields.push(key);
    } else if (typeof value === 'string' && value.length > truncateLength) {
      // Truncate long strings
      (result as any)[key] = value.substring(0, truncateLength) + '...';
    } else if (typeof value === 'object' && value !== null) {
      // Recursively process nested objects
      const nestedResult = protectPII(value, {
        redactFields,
        hashFields,
        truncateLength,
        logOperation: false // Avoid nested logging
      });
      
      (result as any)[key] = nestedResult.protected;
      
      // Track nested operations
      nestedResult.redactedFields.forEach(field => 
        redactedFields.push(`${key}.${field}`)
      );
      nestedResult.hashedFields.forEach(field => 
        hashedFields.push(`${key}.${field}`)
      );
    }
  }

  // Log PII protection operation
  if (logOperation && (redactedFields.length > 0 || hashedFields.length > 0)) {
    logger.debug('PII protection applied', {
      redactedFields,
      hashedFields,
      totalFields: Object.keys(data).length,
      operation: 'pii_protection_applied'
    });
  }

  return {
    protected: result,
    redactedFields,
    hashedFields
  };
}

/**
 * Email-specific PII protection
 */
export function protectEmailPII(email: string): string {
  if (!email || typeof email !== 'string') {
    return '[INVALID_EMAIL]';
  }

  try {
    const [localPart, domain] = email.split('@');
    
    if (!localPart || !domain) {
      return '[MALFORMED_EMAIL]';
    }

    // Hash the local part, keep domain for analysis
    const hashedLocal = hashPII(localPart);
    return `${hashedLocal}@${domain}`;
  } catch (error) {
    logger.error('Email PII protection error', {
      error: error instanceof Error ? error.message : String(error),
      operation: 'email_pii_protection_error'
    });
    
    return '[EMAIL_PROTECTION_ERROR]';
  }
}

/**
 * Phone number PII protection
 */
export function protectPhonePII(phone: string): string {
  if (!phone || typeof phone !== 'string') {
    return '[INVALID_PHONE]';
  }

  try {
    // Remove all non-digit characters
    const digits = phone.replace(/\D/g, '');
    
    if (digits.length < 7) {
      return '[INVALID_PHONE]';
    }

    // Keep country code and last 4 digits, hash the middle
    if (digits.length >= 10) {
      const countryCode = digits.substring(0, digits.length - 10);
      const areaAndExchange = digits.substring(countryCode.length, digits.length - 4);
      const lastFour = digits.substring(digits.length - 4);
      
      const hashedMiddle = hashPII(areaAndExchange);
      return `${countryCode}${hashedMiddle}xxxx${lastFour}`;
    } else {
      // For shorter numbers, hash most of it
      const lastTwo = digits.substring(digits.length - 2);
      const toHash = digits.substring(0, digits.length - 2);
      const hashedPart = hashPII(toHash);
      
      return `${hashedPart}xx${lastTwo}`;
    }
  } catch (error) {
    logger.error('Phone PII protection error', {
      error: error instanceof Error ? error.message : String(error),
      operation: 'phone_pii_protection_error'
    });
    
    return '[PHONE_PROTECTION_ERROR]';
  }
}

/**
 * IP address PII protection
 */
export function protectIPPII(ip: string): string {
  if (!ip || typeof ip !== 'string') {
    return '[INVALID_IP]';
  }

  try {
    // IPv4 handling
    if (ip.includes('.') && !ip.includes(':')) {
      const parts = ip.split('.');
      if (parts.length === 4) {
        // Keep first two octets, hash last two
        const publicPart = `${parts[0]}.${parts[1]}`;
        const privatePart = `${parts[2]}.${parts[3]}`;
        const hashedPrivate = hashPII(privatePart);
        
        return `${publicPart}.${hashedPrivate.substring(0, 8)}`;
      }
    }
    
    // IPv6 handling
    if (ip.includes(':')) {
      const groups = ip.split(':');
      if (groups.length >= 4) {
        // Keep first 4 groups, hash the rest
        const publicPart = groups.slice(0, 4).join(':');
        const privatePart = groups.slice(4).join(':');
        const hashedPrivate = hashPII(privatePart);
        
        return `${publicPart}:${hashedPrivate.substring(0, 12)}`;
      }
    }

    // Fallback: hash the entire IP
    return hashPII(ip);
  } catch (error) {
    logger.error('IP PII protection error', {
      error: error instanceof Error ? error.message : String(error),
      operation: 'ip_pii_protection_error'
    });
    
    return '[IP_PROTECTION_ERROR]';
  }
}

/**
 * Utility functions for nested object access
 */
function getNestedValue(obj: any, path: string): any {
  return path.split('.').reduce((current, key) => {
    return current && current[key];
  }, obj);
}

function setNestedValue(obj: any, path: string, value: any): void {
  const keys = path.split('.');
  const lastKey = keys.pop();
  
  if (!lastKey) return;

  const target = keys.reduce((current, key) => {
    if (!current[key] || typeof current[key] !== 'object') {
      current[key] = {};
    }
    return current[key];
  }, obj);

  target[lastKey] = value;
}

/**
 * Validate PII protection configuration
 */
export function validatePIIConfig(): {
  valid: boolean;
  warnings: string[];
  errors: string[];
} {
  const warnings: string[] = [];
  const errors: string[] = [];

  // Check if salt is configured
  const salt = process.env.PII_HASH_SALT;
  if (!salt) {
    warnings.push('PII_HASH_SALT environment variable not set - using generated salt');
  } else if (salt.length < 32) {
    warnings.push('PII_HASH_SALT should be at least 32 characters long');
  }

  // Check field configurations
  const sensitiveFields = SECURITY_CONFIG.PII_PROTECTION.SENSITIVE_FIELDS;
  const hashFields = SECURITY_CONFIG.PII_PROTECTION.HASH_FIELDS;

  if (sensitiveFields.length === 0) {
    warnings.push('No sensitive fields configured for redaction');
  }

  if (hashFields.length === 0) {
    warnings.push('No fields configured for hashing');
  }

  // Check for overlap
  const overlap = hashFields.filter(field => 
    sensitiveFields.some(sensitive => 
      field.toLowerCase().includes(sensitive.toLowerCase())
    )
  );

  if (overlap.length > 0) {
    warnings.push(`Fields configured for both hashing and redaction: ${overlap.join(', ')}`);
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors
  };
}

/**
 * PII protection middleware
 */
export function piiProtectionMiddleware() {
  return (req: any, _res: any, next: any) => {
    // Store original logger functions
    const originalAudit = req.audit?.logEvent;
    
    if (originalAudit) {
      // Wrap audit logging to apply PII protection
      req.audit.logEvent = function(eventType: any, resource: any, action: any, outcome: any, context: any, details: any = {}) {
        const protectedDetails = protectPII(details, { logOperation: false });
        const protectedContext = protectPII(context, { logOperation: false });
        
        return originalAudit.call(this, eventType, resource, action, outcome, protectedContext.protected, protectedDetails.protected);
      };
    }
    
    next();
  };
}

export default {
  hashPII,
  hashPIIFields,
  redactSensitiveFields,
  protectPII,
  protectEmailPII,
  protectPhonePII,
  protectIPPII,
  validatePIIConfig,
  piiProtectionMiddleware,
  SaltManager
};
