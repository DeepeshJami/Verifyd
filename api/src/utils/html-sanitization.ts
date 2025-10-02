/**
 * Robust HTML Sanitization Utility
 * Uses DOMPurify for secure HTML cleaning with context-aware policies
 */

import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';
import { logger } from './logger';

// Create DOM environment for server-side DOMPurify
const window = new JSDOM('').window;
const DOMPurify = createDOMPurify(window as any);

/**
 * Sanitization contexts with different security policies
 */
export enum SanitizationContext {
  // Strictest - removes all HTML, keeps text only
  TEXT_ONLY = 'text_only',
  
  // Basic formatting - allows safe formatting tags only
  BASIC_FORMAT = 'basic_format',
  
  // Rich content - allows more HTML but still safe
  RICH_CONTENT = 'rich_content',
  
  // User input - for form inputs and user-generated content
  USER_INPUT = 'user_input',
  
  // URLs - for URL fields with additional validation
  URL_FIELD = 'url_field',
  
  // Email content - for email templates with restricted HTML
  EMAIL_CONTENT = 'email_content'
}

/**
 * Configuration for different sanitization contexts
 */
const SANITIZATION_CONFIGS = {
  [SanitizationContext.TEXT_ONLY]: {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true
  },
  
  [SanitizationContext.BASIC_FORMAT]: {
    ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'u', 'br', 'p'],
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true
  },
  
  [SanitizationContext.RICH_CONTENT]: {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'b', 'i', 'u', 'ul', 'ol', 'li',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre'
    ],
    ALLOWED_ATTR: ['class'],
    KEEP_CONTENT: true
  },
  
  [SanitizationContext.USER_INPUT]: {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true,
    FORBID_CONTENTS: ['script', 'style', 'iframe', 'object', 'embed']
  },
  
  [SanitizationContext.URL_FIELD]: {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true
  },
  
  [SanitizationContext.EMAIL_CONTENT]: {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'b', 'i', 'ul', 'ol', 'li',
      'h1', 'h2', 'h3', 'table', 'tr', 'td', 'th', 'div', 'span'
    ],
    ALLOWED_ATTR: ['style', 'class', 'align', 'color'],
    KEEP_CONTENT: true
  }
};

/**
 * Sanitize HTML content based on context
 */
export function sanitizeHtml(
  input: string, 
  context: SanitizationContext = SanitizationContext.USER_INPUT,
  options: {
    maxLength?: number;
    logViolations?: boolean;
    throwOnViolation?: boolean;
  } = {}
): {
  sanitized: string;
  wasModified: boolean;
  violations: string[];
} {
  const {
    maxLength = 10000,
    logViolations = true,
    throwOnViolation = false
  } = options;

  if (!input || typeof input !== 'string') {
    return { sanitized: '', wasModified: false, violations: [] };
  }

  // Pre-sanitization checks
  const violations: string[] = [];
  const originalLength = input.length;

  // Length check
  if (input.length > maxLength) {
    violations.push(`Content too long: ${input.length} chars (max ${maxLength})`);
    input = input.substring(0, maxLength);
  }

  // Get sanitization config for context
  const config = SANITIZATION_CONFIGS[context];
  
  // Configure DOMPurify
  const sanitizeConfig: any = {
    ...config,
    // Always forbid dangerous elements
    FORBID_TAGS: [
      'script', 'style', 'iframe', 'object', 'embed', 'form', 'input',
      'textarea', 'select', 'button', 'link', 'meta', 'base'
    ],
    FORBID_ATTR: [
      'onclick', 'onmouseover', 'onload', 'onerror', 'onkeyup', 'onkeydown',
      'onchange', 'onsubmit', 'onreset', 'onfocus', 'onblur', 'href'
    ],
    // Additional security measures
    SAFE_FOR_TEMPLATES: true,
    WHOLE_DOCUMENT: false,
    RETURN_DOM: false,
    RETURN_DOM_FRAGMENT: false,
    RETURN_DOM_IMPORT: false,
    FORCE_BODY: false,
    SANITIZE_DOM: true
  };

  try {
    // Sanitize the content
    const sanitized = DOMPurify.sanitize(input, sanitizeConfig);
    const sanitizedString = String(sanitized);
    const wasModified = sanitizedString !== input || originalLength !== input.length;

    // Detect what was removed/modified
    if (wasModified) {
      // Compare original vs sanitized to identify violations
      if (input.includes('<script')) violations.push('Script tags detected');
      if (input.includes('javascript:')) violations.push('JavaScript URLs detected');
      if (input.includes('on\w+\s*=')) violations.push('Event handlers detected');
      if (input.includes('data:')) violations.push('Data URLs detected');
      if (input.includes('vbscript:')) violations.push('VBScript detected');
      
      // Check for suspicious patterns
      if (/<\s*iframe/i.test(input)) violations.push('Iframe tags detected');
      if (/<\s*object/i.test(input)) violations.push('Object tags detected');
      if (/<\s*embed/i.test(input)) violations.push('Embed tags detected');
      if (/<\s*form/i.test(input)) violations.push('Form tags detected');
    }

    // Log violations if requested
    if (logViolations && violations.length > 0) {
      logger.warn('HTML sanitization violations detected', {
        context,
        violations,
        originalLength,
        sanitizedLength: sanitizedString.length,
        operation: 'html_sanitization_violation'
      });
    }

    // Throw on violation if requested
    if (throwOnViolation && violations.length > 0) {
      throw new Error(`HTML sanitization violations: ${violations.join(', ')}`);
    }

    return {
      sanitized: sanitizedString,
      wasModified,
      violations
    };

  } catch (error) {
    logger.error('HTML sanitization error', {
      context,
      error: error instanceof Error ? error.message : String(error),
      inputLength: input.length
    });

    // Fall back to strict text-only sanitization
    const fallbackSanitized = DOMPurify.sanitize(input, {
      ALLOWED_TAGS: [],
      ALLOWED_ATTR: [],
      KEEP_CONTENT: true
    });

    return {
      sanitized: String(fallbackSanitized),
      wasModified: true,
      violations: [...violations, 'Sanitization error - fallback applied']
    };
  }
}

/**
 * Sanitize multiple fields with different contexts
 */
export function sanitizeFields(
  data: Record<string, any>,
  fieldConfigs: Record<string, SanitizationContext>
): {
  sanitized: Record<string, any>;
  violations: Record<string, string[]>;
  wasModified: boolean;
} {
  const sanitized: Record<string, any> = { ...data };
  const violations: Record<string, string[]> = {};
  let wasModified = false;

  for (const [fieldName, context] of Object.entries(fieldConfigs)) {
    const value = data[fieldName];
    
    if (typeof value === 'string') {
      const result = sanitizeHtml(value, context, { logViolations: false });
      
      sanitized[fieldName] = result.sanitized;
      
      if (result.violations.length > 0) {
        violations[fieldName] = result.violations;
      }
      
      if (result.wasModified) {
        wasModified = true;
      }
    }
  }

  return { sanitized, violations, wasModified };
}

/**
 * Validate and sanitize URLs with additional security checks
 */
export function sanitizeUrl(url: string): {
  sanitized: string;
  isValid: boolean;
  violations: string[];
} {
  const violations: string[] = [];
  
  if (!url || typeof url !== 'string') {
    return { sanitized: '', isValid: false, violations: ['Empty or invalid URL'] };
  }

  // Basic sanitization
  let sanitized = url.trim();
  
  // Remove dangerous protocols
  const dangerousProtocols = [
    'javascript:', 'vbscript:', 'data:', 'file:', 'ftp:'
  ];
  
  for (const protocol of dangerousProtocols) {
    if (sanitized.toLowerCase().startsWith(protocol)) {
      violations.push(`Dangerous protocol detected: ${protocol}`);
      sanitized = '';
      break;
    }
  }

  // URL encode suspicious characters
  const suspiciousChars = ['<', '>', '"', "'", '`'];
  for (const char of suspiciousChars) {
    if (sanitized.includes(char)) {
      violations.push(`Suspicious character detected: ${char}`);
      sanitized = sanitized.replace(new RegExp(char, 'g'), encodeURIComponent(char));
    }
  }

  // Validate URL format
  let isValid = true;
  try {
    const parsed = new URL(sanitized);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      violations.push('Only HTTP/HTTPS protocols allowed');
      isValid = false;
    }
  } catch {
    violations.push('Invalid URL format');
    isValid = false;
  }

  return { sanitized, isValid, violations };
}

/**
 * Create middleware for automatic HTML sanitization
 */
export function createSanitizationMiddleware(
  fieldConfigs: Record<string, SanitizationContext>
) {
  return (req: any, _res: any, next: any) => {
    if (req.body && typeof req.body === 'object') {
      const result = sanitizeFields(req.body, fieldConfigs);
      
      // Replace body with sanitized version
      req.body = result.sanitized;
      
      // Add violation information to request for logging
      if (Object.keys(result.violations).length > 0) {
        req.sanitizationViolations = result.violations;
        
        logger.warn('Request body sanitization violations', {
          path: req.path,
          method: req.method,
          violations: result.violations,
          operation: 'request_sanitization_violations'
        });
      }
    }
    
    next();
  };
}

/**
 * Sanitization middleware for common field types
 */
export const commonSanitizationRules = {
  // User profile fields
  name: SanitizationContext.TEXT_ONLY,
  email: SanitizationContext.TEXT_ONLY,
  description: SanitizationContext.BASIC_FORMAT,
  bio: SanitizationContext.BASIC_FORMAT,
  
  // Partner fields
  partnerName: SanitizationContext.TEXT_ONLY,
  webhookUrl: SanitizationContext.URL_FIELD,
  contactEmail: SanitizationContext.TEXT_ONLY,
  
  // Content fields
  title: SanitizationContext.TEXT_ONLY,
  content: SanitizationContext.RICH_CONTENT,
  message: SanitizationContext.BASIC_FORMAT,
  
  // System fields (never allow HTML)
  id: SanitizationContext.TEXT_ONLY,
  slug: SanitizationContext.TEXT_ONLY,
  apiKey: SanitizationContext.TEXT_ONLY
};

export default {
  sanitizeHtml,
  sanitizeFields,
  sanitizeUrl,
  createSanitizationMiddleware,
  commonSanitizationRules,
  SanitizationContext
};
