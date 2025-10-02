/**
 * Security Configuration Module
 * Centralized security settings and policies
 */

export const SECURITY_CONFIG = {
  // Rate limiting configuration
  RATE_LIMITS: {
    // API endpoints
    GENERAL_API: { windowMs: 15 * 60 * 1000, maxRequests: 1000 }, // 15 minutes
    PARTNER_AUTH: { windowMs: 15 * 60 * 1000, maxRequests: 100 }, // 15 minutes
    CONSENT_INITIATION: { windowMs: 60 * 1000, maxRequests: 10 }, // 1 minute per identity
    WEBHOOK_DELIVERY: { windowMs: 60 * 60 * 1000, maxRequests: 5000 }, // 1 hour
    IDENTITY_ACCESS: { windowMs: 60 * 60 * 1000, maxRequests: 500 }, // 1 hour
    
    // Admin/internal endpoints
    ADMIN_ENDPOINTS: { windowMs: 15 * 60 * 1000, maxRequests: 50 }, // 15 minutes
    METRICS_ENDPOINT: { windowMs: 1 * 60 * 1000, maxRequests: 60 }, // 1 minute
    HEALTH_ENDPOINT: { windowMs: 1 * 60 * 1000, maxRequests: 120 }, // 1 minute
  },

  // Input validation
  INPUT_VALIDATION: {
    MAX_JSON_SIZE: '10mb',
    MAX_URL_ENCODED_SIZE: '10mb',
    MAX_FIELD_LENGTH: 1000,
    MAX_ARRAY_LENGTH: 100,
    ALLOWED_CONTENT_TYPES: [
      'application/json',
      'application/x-www-form-urlencoded',
      'text/plain'
    ]
  },

  // Data retention policies (in days)
  DATA_RETENTION: {
    AUDIT_LOGS: 365, // 1 year
    WEBHOOK_LOGS: 90, // 3 months
    CONSENT_SESSIONS: 7, // 7 days (Redis TTL handles this)
    ERROR_LOGS: 30, // 30 days
    ACCESS_LOGS: 180, // 6 months
  },

  // PII handling
  PII_PROTECTION: {
    // Fields that should be redacted in logs
    SENSITIVE_FIELDS: [
      'password',
      'secret',
      'token',
      'key',
      'authorization',
      'x-api-key',
      'webhook-secret',
      'ssn',
      'social_security_number',
      'credit_card',
      'phone',
      'email'
    ] as readonly string[],
    
    // Fields that should be hashed in audit logs
    HASH_FIELDS: [
      'email',
      'phone',
      'ip_address'
    ] as readonly string[],
    
    // Truncate long text fields in logs
    TRUNCATE_LENGTH: 100
  },

  // Security headers
  SECURITY_HEADERS: {
    CONTENT_SECURITY_POLICY: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      }
    },
    HSTS_MAX_AGE: 31536000, // 1 year
    REFERRER_POLICY: 'strict-origin-when-cross-origin'
  },

  // API key management
  API_KEY_POLICY: {
    MIN_LENGTH: 32,
    ROTATION_WARNING_DAYS: 30, // Warn before expiration
    MAX_AGE_DAYS: 365, // Force rotation after 1 year
    BCRYPT_ROUNDS: 12,
    PREFIX: 'vfy_',
    ENTROPY_BITS: 256
  },

  // Session management
  SESSION_POLICY: {
    COOKIE_MAX_AGE: 24 * 60 * 60 * 1000, // 24 hours
    COOKIE_SECURE: true, // HTTPS only in production
    COOKIE_HTTP_ONLY: true,
    COOKIE_SAME_SITE: 'strict' as const,
    SESSION_REGENERATE_INTERVAL: 15 * 60 * 1000, // 15 minutes
  },

  // Audit requirements
  AUDIT_REQUIREMENTS: {
    // Events that must be audited
    REQUIRED_EVENTS: [
      'api_key_created',
      'api_key_rotated',
      'api_key_revoked',
      'consent_granted',
      'consent_revoked',
      'identity_accessed',
      'identity_created',
      'identity_updated',
      'partner_created',
      'partner_updated',
      'webhook_delivered',
      'webhook_failed',
      'authentication_failed',
      'authorization_denied'
    ] as readonly string[],
    
    // Required fields in audit logs
    REQUIRED_FIELDS: [
      'timestamp',
      'actor',
      'action',
      'resource',
      'outcome',
      'request_id',
      'ip_address'
    ] as readonly string[]
  },

  // Encryption settings
  ENCRYPTION: {
    ALGORITHM: 'aes-256-gcm',
    KEY_LENGTH: 32, // 256 bits
    IV_LENGTH: 16, // 128 bits
    TAG_LENGTH: 16, // 128 bits
  }
} as const;

export type SecurityConfig = typeof SECURITY_CONFIG;
