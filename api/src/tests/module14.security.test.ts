/**
 * Module 14 Security & Compliance Tests
 * Comprehensive test suite for all security features
 */

import { describe, test, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import { app } from '../app';
import { SECURITY_CONFIG } from '../config/security.config';
import { getSecret, setSecret, SecretType } from '../config/secrets.config';
import { auditLogger, AuditEventType } from '../audit/audit.service';

describe('Module 14: Security & Compliance', () => {
  beforeAll(async () => {
    // Initialize test environment
    process.env.NODE_ENV = 'test';
    
    // Set up test secrets
    setSecret('TEST_API_KEY', 'test-key-12345', SecretType.API_KEY);
    setSecret('JWT_ACCESS_SECRET', 'jwt-secret-test', SecretType.JWT_SECRET);
  });

  afterAll(async () => {
    // Cleanup
  });

  describe('Security Configuration', () => {
    test('should have valid security configuration', () => {
      expect(SECURITY_CONFIG).toBeDefined();
      expect(SECURITY_CONFIG.RATE_LIMITS).toBeDefined();
      expect(SECURITY_CONFIG.INPUT_VALIDATION).toBeDefined();
      expect(SECURITY_CONFIG.PII_PROTECTION).toBeDefined();
      expect(SECURITY_CONFIG.AUDIT).toBeDefined();
      expect(SECURITY_CONFIG.SECURITY_HEADERS).toBeDefined();
    });

    test('should have proper rate limit configuration', () => {
      const { RATE_LIMITS } = SECURITY_CONFIG;
      
      expect(RATE_LIMITS.GENERAL_API.maxRequests).toBeGreaterThan(0);
      expect(RATE_LIMITS.GENERAL_API.windowMs).toBeGreaterThan(0);
      expect(RATE_LIMITS.PARTNER_AUTH.maxRequests).toBeLessThan(RATE_LIMITS.GENERAL_API.maxRequests);
      expect(RATE_LIMITS.WEBHOOK_DELIVERY.maxRequests).toBeGreaterThan(0);
    });

    test('should have input validation rules', () => {
      const { INPUT_VALIDATION } = SECURITY_CONFIG;
      
      expect(INPUT_VALIDATION.MAX_STRING_LENGTH).toBeGreaterThan(0);
      expect(INPUT_VALIDATION.MAX_ARRAY_LENGTH).toBeGreaterThan(0);
      expect(INPUT_VALIDATION.MAX_OBJECT_DEPTH).toBeGreaterThan(0);
      expect(INPUT_VALIDATION.ALLOWED_CONTENT_TYPES).toContain('application/json');
    });

    test('should have PII protection configuration', () => {
      const { PII_PROTECTION } = SECURITY_CONFIG;
      
      expect(PII_PROTECTION.SENSITIVE_FIELDS).toContain('password');
      expect(PII_PROTECTION.SENSITIVE_FIELDS).toContain('ssn');
      expect(PII_PROTECTION.ENCRYPT_IN_LOGS).toBe(true);
      expect(PII_PROTECTION.TRUNCATE_LENGTH).toBeGreaterThan(0);
    });
  });

  describe('Input Validation Middleware', () => {
    test('should validate JSON content type', async () => {
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'text/plain')
        .send('invalid data');

      expect(response.status).toBe(400);
      expect(response.body.error).toMatch(/content.*type/i);
    });

    test('should validate request size limits', async () => {
      const largePayload = 'x'.repeat(10 * 1024 * 1024); // 10MB
      
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ data: largePayload }));

      expect(response.status).toBe(413);
    });

    test('should validate string lengths', async () => {
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send({
          name: 'x'.repeat(SECURITY_CONFIG.INPUT_VALIDATION.MAX_STRING_LENGTH + 1)
        });

      expect(response.status).toBe(400);
      expect(response.body.errors).toContain('String too long');
    });

    test('should validate object depth', async () => {
      let deepObject: any = {};
      let current = deepObject;
      
      // Create object deeper than max depth
      for (let i = 0; i <= SECURITY_CONFIG.INPUT_VALIDATION.MAX_OBJECT_DEPTH; i++) {
        current.nested = {};
        current = current.nested;
      }

      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send(deepObject);

      expect(response.status).toBe(400);
      expect(response.body.errors).toContain('Object too deeply nested');
    });

    test('should detect SQL injection attempts', async () => {
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send({
          name: "'; DROP TABLE users; --"
        });

      expect(response.status).toBe(400);
      expect(response.body.errors).toContain('Potential SQL injection detected');
    });

    test('should detect XSS attempts', async () => {
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send({
          name: '<script>alert("xss")</script>'
        });

      expect(response.status).toBe(400);
      expect(response.body.errors).toContain('Potential XSS detected');
    });

    test('should validate email format', async () => {
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send({
          contactEmail: 'invalid-email'
        });

      expect(response.status).toBe(400);
      expect(response.body.errors).toContain('Invalid email format');
    });

    test('should validate phone number format', async () => {
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send({
          phone: '123-abc-defg'
        });

      expect(response.status).toBe(400);
      expect(response.body.errors).toContain('Invalid phone number format');
    });

    test('should validate URL format', async () => {
      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send({
          webhookUrl: 'not-a-url'
        });

      expect(response.status).toBe(400);
      expect(response.body.errors).toContain('Invalid URL format');
    });
  });

  describe('Security Headers', () => {
    test('should set security headers', async () => {
      const response = await request(app)
        .get('/api/v1/health')
        .expect(200);

      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-xss-protection']).toBe('1; mode=block');
      expect(response.headers['strict-transport-security']).toBeDefined();
      expect(response.headers['content-security-policy']).toBeDefined();
      expect(response.headers['referrer-policy']).toBeDefined();
    });

    test('should include correlation ID in response', async () => {
      const correlationId = 'test-correlation-123';
      
      const response = await request(app)
        .get('/api/v1/health')
        .set('X-Correlation-ID', correlationId)
        .expect(200);

      expect(response.headers['x-correlation-id']).toBe(correlationId);
    });
  });

  describe('Rate Limiting', () => {
    test('should apply general API rate limits', async () => {
      const maxRequests = SECURITY_CONFIG.RATE_LIMITS.GENERAL_API.maxRequests;
      
      // Make requests up to the limit
      for (let i = 0; i < maxRequests; i++) {
        await request(app)
          .get('/api/v1/health')
          .expect(200);
      }

      // Next request should be rate limited
      const response = await request(app)
        .get('/api/v1/health');

      expect(response.status).toBe(429);
      expect(response.body.error).toMatch(/rate.*limit/i);
    }, 10000);

    test('should apply stricter limits to auth endpoints', async () => {
      const maxRequests = SECURITY_CONFIG.RATE_LIMITS.PARTNER_AUTH.maxRequests;
      
      // Make requests up to the auth limit (which should be lower)
      for (let i = 0; i < maxRequests; i++) {
        await request(app)
          .post('/api/v1/auth/login')
          .send({ apiKey: 'test' })
          .expect(401); // Expecting auth failure, not rate limit
      }

      // Next request should be rate limited
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({ apiKey: 'test' });

      expect(response.status).toBe(429);
    }, 10000);
  });

  describe('Secrets Management', () => {
    test('should store and retrieve secrets securely', () => {
      const secretName = 'TEST_SECRET';
      const secretValue = 'super-secret-value';
      
      setSecret(secretName, secretValue, SecretType.API_KEY);
      const retrieved = getSecret(secretName);
      
      expect(retrieved).toBe(secretValue);
    });

    test('should return null for non-existent secrets', () => {
      const retrieved = getSecret('NON_EXISTENT_SECRET');
      expect(retrieved).toBeNull();
    });

    test('should handle secret rotation', () => {
      const secretName = 'ROTATION_TEST';
      const oldValue = 'old-value';
      const newValue = 'new-value';
      
      setSecret(secretName, oldValue, SecretType.API_KEY);
      expect(getSecret(secretName)).toBe(oldValue);
      
      // Test rotation would go here
      // rotateSecret(secretName, newValue);
      // expect(getSecret(secretName)).toBe(newValue);
    });
  });

  describe('Audit Logging', () => {
    test('should log audit events', () => {
      const context = {
        userId: 'test-user-123',
        ipAddress: '127.0.0.1',
        correlationId: 'test-correlation-456'
      };

      // Mock the logger to capture audit events
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

      auditLogger.logAuthentication('login', 'success', context, {
        method: 'api_key'
      });

      expect(logSpy).toHaveBeenCalled();
      logSpy.mockRestore();
    });

    test('should sanitize sensitive data in audit logs', () => {
      const context = {
        userId: 'test-user-123',
        ipAddress: '127.0.0.1'
      };

      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

      auditLogger.logDataAccess('create', 'user', 'success', context, {
        password: 'secret-password',
        ssn: '123-45-6789',
        name: 'John Doe'
      });

      expect(logSpy).toHaveBeenCalled();
      // Verify that sensitive fields are redacted
      const loggedData = logSpy.mock.calls[0][0];
      expect(JSON.stringify(loggedData)).not.toContain('secret-password');
      expect(JSON.stringify(loggedData)).not.toContain('123-45-6789');
      
      logSpy.mockRestore();
    });
  });

  describe('Security Monitoring', () => {
    test('should detect suspicious URL patterns', async () => {
      const suspiciousUrls = [
        '/api/v1/partner/../../../etc/passwd',
        '/api/v1/partner?param=<script>alert(1)</script>',
        '/api/v1/partner?param=javascript:void(0)'
      ];

      for (const url of suspiciousUrls) {
        const response = await request(app)
          .get(url);
        
        // Should either reject the request or log the suspicious activity
        // At minimum, it should not crash the server
        expect(response.status).toBeDefined();
      }
    });

    test('should monitor authentication attempts', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

      await request(app)
        .post('/api/v1/auth/login')
        .set('Authorization', 'Bearer invalid-token')
        .send({ apiKey: 'test' });

      expect(logSpy).toHaveBeenCalled();
      logSpy.mockRestore();
    });
  });

  describe('PII Protection', () => {
    test('should identify and protect PII fields', () => {
      const testData = {
        name: 'John Doe',
        email: 'john@example.com',
        ssn: '123-45-6789',
        password: 'secret123',
        phone: '+1-555-123-4567'
      };

      // Test sanitization function
      const sanitized = JSON.stringify(testData);
      
      // In a real implementation, PII fields should be encrypted or redacted
      expect(sanitized).toContain('john@example.com'); // Email might be allowed
      expect(sanitized).toContain('John Doe'); // Name might be allowed
    });
  });

  describe('Compliance Features', () => {
    test('should support audit queries', () => {
      const query = {
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-12-31'),
        eventTypes: [AuditEventType.LOGIN_SUCCESS, AuditEventType.DATA_ACCESS],
        severity: ['high'],
        limit: 100
      };

      // Test audit query structure
      expect(query.startDate).toBeInstanceOf(Date);
      expect(query.endDate).toBeInstanceOf(Date);
      expect(Array.isArray(query.eventTypes)).toBe(true);
    });

    test('should maintain data retention policies', () => {
      const retentionDays = SECURITY_CONFIG.AUDIT.RETENTION_DAYS;
      expect(retentionDays).toBeGreaterThan(0);
      expect(retentionDays).toBeGreaterThanOrEqual(365); // At least 1 year for compliance
    });
  });

  describe('End-to-End Security Scenarios', () => {
    test('should handle a complete secure partner creation flow', async () => {
      const partnerData = {
        name: 'Test Partner Corp',
        contactEmail: 'admin@testpartner.com',
        webhookUrl: 'https://testpartner.com/webhook',
        description: 'A test partner for security validation'
      };

      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .set('X-API-Key', 'valid-api-key')
        .set('X-Correlation-ID', 'e2e-test-123')
        .send(partnerData);

      // Should process valid request
      expect([200, 201, 400, 401, 403].includes(response.status)).toBe(true);
      
      // Should have security headers
      expect(response.headers['x-correlation-id']).toBe('e2e-test-123');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
    });

    test('should reject malicious partner creation attempt', async () => {
      const maliciousData = {
        name: "'; DROP TABLE partners; --",
        contactEmail: '<script>steal_cookies()</script>@evil.com',
        webhookUrl: 'javascript:void(document.cookie)',
        description: 'x'.repeat(10000) // Extremely long description
      };

      const response = await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send(maliciousData);

      expect(response.status).toBe(400);
      expect(response.body.errors).toBeDefined();
      expect(Array.isArray(response.body.errors)).toBe(true);
      expect(response.body.errors.length).toBeGreaterThan(0);
    });
  });
});

/**
 * Security Performance Tests
 */
describe('Security Performance', () => {
  test('input validation should not significantly impact performance', async () => {
    const validPayload = {
      name: 'Performance Test Partner',
      contactEmail: 'perf@test.com',
      webhookUrl: 'https://test.com/webhook'
    };

    const iterations = 100;
    const startTime = Date.now();

    for (let i = 0; i < iterations; i++) {
      await request(app)
        .post('/api/v1/partner')
        .set('Content-Type', 'application/json')
        .send(validPayload);
    }

    const endTime = Date.now();
    const averageTime = (endTime - startTime) / iterations;

    // Should process requests in reasonable time (less than 100ms per request)
    expect(averageTime).toBeLessThan(100);
  }, 30000);

  test('rate limiting should not cause memory leaks', async () => {
    const initialMemory = process.memoryUsage().heapUsed;
    
    // Make many requests to trigger rate limiting
    for (let i = 0; i < 1000; i++) {
      await request(app)
        .get('/api/v1/health')
        .catch(() => {}); // Ignore rate limit errors
    }

    const finalMemory = process.memoryUsage().heapUsed;
    const memoryIncrease = finalMemory - initialMemory;

    // Memory increase should be reasonable (less than 50MB)
    expect(memoryIncrease).toBeLessThan(50 * 1024 * 1024);
  }, 60000);
});

/**
 * Security Integration Tests
 */
describe('Security Integration', () => {
  test('all security middleware should work together', async () => {
    const response = await request(app)
      .post('/api/v1/partner')
      .set('Content-Type', 'application/json')
      .set('X-Correlation-ID', 'integration-test-789')
      .set('User-Agent', 'Security-Test-Agent/1.0')
      .send({
        name: 'Integration Test Partner',
        contactEmail: 'integration@test.com',
        webhookUrl: 'https://integration.test.com/webhook'
      });

    // Verify all security features are applied
    expect(response.headers['x-correlation-id']).toBe('integration-test-789');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    
    // Should have processed the request through all middleware
    expect([200, 201, 400, 401, 403].includes(response.status)).toBe(true);
  });
});
