/**
 * Enhanced Audit Trail Implementation
 * Comprehensive audit logging for compliance and security monitoring
 */

import { logger } from '../utils/logger';
import { SECURITY_CONFIG } from '../config/security.config';

/**
 * Audit event types for classification
 */
export enum AuditEventType {
  // Authentication events
  LOGIN_SUCCESS = 'login_success',
  LOGIN_FAILURE = 'login_failure',
  LOGOUT = 'logout',
  SESSION_EXPIRED = 'session_expired',
  
  // Authorization events
  ACCESS_GRANTED = 'access_granted',
  ACCESS_DENIED = 'access_denied',
  PERMISSION_ESCALATION = 'permission_escalation',
  
  // Data access events
  DATA_READ = 'data_read',
  DATA_CREATE = 'data_create',
  DATA_UPDATE = 'data_update',
  DATA_DELETE = 'data_delete',
  DATA_EXPORT = 'data_export',
  
  // PII events
  PII_ACCESS = 'pii_access',
  PII_MODIFICATION = 'pii_modification',
  PII_DELETION = 'pii_deletion',
  
  // System events
  SYSTEM_START = 'system_start',
  SYSTEM_SHUTDOWN = 'system_shutdown',
  CONFIG_CHANGE = 'config_change',
  
  // Security events
  SECURITY_ALERT = 'security_alert',
  SUSPICIOUS_ACTIVITY = 'suspicious_activity',
  RATE_LIMIT_EXCEEDED = 'rate_limit_exceeded',
  
  // Webhook events
  WEBHOOK_SENT = 'webhook_sent',
  WEBHOOK_FAILED = 'webhook_failed',
  WEBHOOK_RECEIVED = 'webhook_received',
  
  // API events
  API_REQUEST = 'api_request',
  API_ERROR = 'api_error',
  
  // Partner events
  PARTNER_CREATED = 'partner_created',
  PARTNER_UPDATED = 'partner_updated',
  PARTNER_DEACTIVATED = 'partner_deactivated',
  
  // Identity verification events
  IDENTITY_VERIFIED = 'identity_verified',
  IDENTITY_REJECTED = 'identity_rejected',
  IDENTITY_PENDING = 'identity_pending'
}

/**
 * Audit severity levels
 */
export enum AuditSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

/**
 * Audit event interface
 */
export interface AuditEvent {
  eventId: string;
  timestamp: Date;
  eventType: AuditEventType;
  severity: AuditSeverity;
  userId?: string;
  partnerId?: string;
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
  resource: string;
  action: string;
  outcome: 'success' | 'failure' | 'error';
  details: Record<string, any>;
  metadata: {
    correlationId?: string;
    requestId?: string;
    environment: string;
    version: string;
    component: string;
  };
}

/**
 * Audit context for tracking request-specific information
 */
export interface AuditContext {
  userId?: string;
  partnerId?: string;
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
  correlationId?: string;
  requestId?: string;
}

/**
 * Audit logger implementation
 */
class AuditLogger {
  private readonly component: string;
  private readonly version: string;
  private readonly environment: string;

  constructor() {
    this.component = 'verifyd-api';
    this.version = process.env.APP_VERSION || '1.0.0';
    this.environment = process.env.NODE_ENV || 'development';
  }

  /**
   * Log an audit event
   */
  logEvent(
    eventType: AuditEventType,
    resource: string,
    action: string,
    outcome: 'success' | 'failure' | 'error',
    context: AuditContext,
    details: Record<string, any> = {},
    severity?: AuditSeverity
  ): void {
    const auditEvent: AuditEvent = {
      eventId: this.generateEventId(),
      timestamp: new Date(),
      eventType,
      severity: severity || this.determineSeverity(eventType, outcome),
      ...(context.userId && { userId: context.userId }),
      ...(context.partnerId && { partnerId: context.partnerId }),
      ...(context.sessionId && { sessionId: context.sessionId }),
      ...(context.ipAddress && { ipAddress: context.ipAddress }),
      ...(context.userAgent && { userAgent: context.userAgent }),
      resource,
      action,
      outcome,
      details: this.sanitizeDetails(details),
      metadata: {
        ...(context.correlationId && { correlationId: context.correlationId }),
        ...(context.requestId && { requestId: context.requestId }),
        environment: this.environment,
        version: this.version,
        component: this.component
      }
    };

    // Log using structured logging
    logger.audit(eventType, resource, context.userId || 'anonymous', auditEvent);

    // Additional processing for high/critical events
    if (auditEvent.severity === AuditSeverity.HIGH || auditEvent.severity === AuditSeverity.CRITICAL) {
      this.handleHighSeverityEvent(auditEvent);
    }
  }

  /**
   * Log authentication events
   */
  logAuthentication(
    action: 'login' | 'logout' | 'session_expired',
    outcome: 'success' | 'failure',
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    const eventType = action === 'login' 
      ? (outcome === 'success' ? AuditEventType.LOGIN_SUCCESS : AuditEventType.LOGIN_FAILURE)
      : action === 'logout' 
      ? AuditEventType.LOGOUT 
      : AuditEventType.SESSION_EXPIRED;

    this.logEvent(
      eventType,
      'authentication',
      action,
      outcome,
      context,
      details
    );
  }

  /**
   * Log authorization events
   */
  logAuthorization(
    resource: string,
    action: string,
    outcome: 'granted' | 'denied',
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    this.logEvent(
      outcome === 'granted' ? AuditEventType.ACCESS_GRANTED : AuditEventType.ACCESS_DENIED,
      resource,
      action,
      outcome === 'granted' ? 'success' : 'failure',
      context,
      details
    );
  }

  /**
   * Log data access events
   */
  logDataAccess(
    operation: 'read' | 'create' | 'update' | 'delete' | 'export',
    resource: string,
    outcome: 'success' | 'failure' | 'error',
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    const eventTypeMap = {
      read: AuditEventType.DATA_READ,
      create: AuditEventType.DATA_CREATE,
      update: AuditEventType.DATA_UPDATE,
      delete: AuditEventType.DATA_DELETE,
      export: AuditEventType.DATA_EXPORT
    };

    this.logEvent(
      eventTypeMap[operation],
      resource,
      operation,
      outcome,
      context,
      details
    );
  }

  /**
   * Log PII-related events
   */
  logPIIEvent(
    operation: 'access' | 'modification' | 'deletion',
    resource: string,
    outcome: 'success' | 'failure' | 'error',
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    const eventTypeMap = {
      access: AuditEventType.PII_ACCESS,
      modification: AuditEventType.PII_MODIFICATION,
      deletion: AuditEventType.PII_DELETION
    };

    this.logEvent(
      eventTypeMap[operation],
      resource,
      operation,
      outcome,
      context,
      { ...details, piiHandling: true },
      AuditSeverity.HIGH
    );
  }

  /**
   * Log security events
   */
  logSecurityEvent(
    eventType: AuditEventType.SECURITY_ALERT | AuditEventType.SUSPICIOUS_ACTIVITY | AuditEventType.RATE_LIMIT_EXCEEDED,
    resource: string,
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    this.logEvent(
      eventType,
      resource,
      'security_monitoring',
      'failure',
      context,
      details,
      AuditSeverity.HIGH
    );
  }

  /**
   * Log webhook events
   */
  logWebhookEvent(
    operation: 'sent' | 'failed' | 'received',
    webhookUrl: string,
    outcome: 'success' | 'failure' | 'error',
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    const eventTypeMap = {
      sent: AuditEventType.WEBHOOK_SENT,
      failed: AuditEventType.WEBHOOK_FAILED,
      received: AuditEventType.WEBHOOK_RECEIVED
    };

    this.logEvent(
      eventTypeMap[operation],
      `webhook:${webhookUrl}`,
      operation,
      outcome,
      context,
      details
    );
  }

  /**
   * Log partner lifecycle events
   */
  logPartnerEvent(
    operation: 'created' | 'updated' | 'deactivated',
    partnerId: string,
    outcome: 'success' | 'failure' | 'error',
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    const eventTypeMap = {
      created: AuditEventType.PARTNER_CREATED,
      updated: AuditEventType.PARTNER_UPDATED,
      deactivated: AuditEventType.PARTNER_DEACTIVATED
    };

    this.logEvent(
      eventTypeMap[operation],
      `partner:${partnerId}`,
      operation,
      outcome,
      { ...context, partnerId },
      details
    );
  }

  /**
   * Log identity verification events
   */
  logIdentityEvent(
    operation: 'verified' | 'rejected' | 'pending',
    identityId: string,
    outcome: 'success' | 'failure' | 'error',
    context: AuditContext,
    details: Record<string, any> = {}
  ): void {
    const eventTypeMap = {
      verified: AuditEventType.IDENTITY_VERIFIED,
      rejected: AuditEventType.IDENTITY_REJECTED,
      pending: AuditEventType.IDENTITY_PENDING
    };

    this.logEvent(
      eventTypeMap[operation],
      `identity:${identityId}`,
      operation,
      outcome,
      context,
      details
    );
  }

  /**
   * Generate a unique event ID
   */
  private generateEventId(): string {
    return `audit_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Determine severity based on event type and outcome
   */
  private determineSeverity(eventType: AuditEventType, outcome: string): AuditSeverity {
    // Critical events
    if ([
      AuditEventType.SECURITY_ALERT,
      AuditEventType.PII_DELETION,
      AuditEventType.PERMISSION_ESCALATION
    ].includes(eventType)) {
      return AuditSeverity.CRITICAL;
    }

    // High severity events
    if ([
      AuditEventType.LOGIN_FAILURE,
      AuditEventType.ACCESS_DENIED,
      AuditEventType.SUSPICIOUS_ACTIVITY,
      AuditEventType.PII_ACCESS,
      AuditEventType.PII_MODIFICATION,
      AuditEventType.DATA_DELETE,
      AuditEventType.PARTNER_DEACTIVATED
    ].includes(eventType) || outcome === 'failure' || outcome === 'error') {
      return AuditSeverity.HIGH;
    }

    // Medium severity events
    if ([
      AuditEventType.DATA_CREATE,
      AuditEventType.DATA_UPDATE,
      AuditEventType.PARTNER_CREATED,
      AuditEventType.PARTNER_UPDATED,
      AuditEventType.CONFIG_CHANGE
    ].includes(eventType)) {
      return AuditSeverity.MEDIUM;
    }

    // Default to low severity
    return AuditSeverity.LOW;
  }

  /**
   * Sanitize details for audit logging
   */
  private sanitizeDetails(details: Record<string, any>): Record<string, any> {
    const sanitized: Record<string, any> = {};

    for (const [key, value] of Object.entries(details)) {
      const keyLower = key.toLowerCase();

      // Check if field contains sensitive data
      if (SECURITY_CONFIG.PII_PROTECTION.SENSITIVE_FIELDS.some(field => keyLower.includes(field))) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof value === 'string' && value.length > SECURITY_CONFIG.PII_PROTECTION.TRUNCATE_LENGTH) {
        sanitized[key] = value.substring(0, SECURITY_CONFIG.PII_PROTECTION.TRUNCATE_LENGTH) + '...';
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.sanitizeDetails(value);
      } else {
        sanitized[key] = value;
      }
    }

    return sanitized;
  }

  /**
   * Handle high severity events with additional processing
   */
  private handleHighSeverityEvent(auditEvent: AuditEvent): void {
    // Log to console for immediate visibility
    console.error('HIGH SEVERITY AUDIT EVENT:', {
      eventId: auditEvent.eventId,
      eventType: auditEvent.eventType,
      severity: auditEvent.severity,
      resource: auditEvent.resource,
      outcome: auditEvent.outcome,
      timestamp: auditEvent.timestamp
    });

    // In production, this could trigger alerts, notifications, etc.
    if (this.environment === 'production') {
      // TODO: Implement alert mechanisms (email, Slack, PagerDuty, etc.)
      logger.error('High severity audit event requires immediate attention', auditEvent);
    }
  }
}

// Global audit logger instance
const auditLogger = new AuditLogger();

/**
 * Express middleware for automatic audit logging
 */
export function auditMiddleware() {
  return (req: any, res: any, next: any): void => {
    // Extract context from request
    const context: AuditContext = {
      userId: req.user?.id,
      partnerId: req.partner?.id,
      sessionId: req.sessionID,
      ipAddress: req.ip || req.connection.remoteAddress,
      userAgent: req.headers['user-agent'],
      correlationId: req.headers['x-correlation-id'],
      requestId: req.id
    };

    // Add audit logger to request for use in controllers
    req.audit = auditLogger;
    req.auditContext = context;

    // Log API request
    auditLogger.logEvent(
      AuditEventType.API_REQUEST,
      req.path,
      req.method,
      'success',
      context,
      {
        query: req.query,
        bodySize: req.headers['content-length'] || 0
      }
    );

    // Capture response for audit logging
    const originalSend = res.send;
    res.send = function(data: any) {
      const outcome = res.statusCode >= 400 ? 'error' : 'success';
      
      if (res.statusCode >= 400) {
        auditLogger.logEvent(
          AuditEventType.API_ERROR,
          req.path,
          req.method,
          outcome,
          context,
          {
            statusCode: res.statusCode,
            responseSize: data ? data.length : 0
          }
        );
      }

      return originalSend.call(this, data);
    };

    next();
  };
}

/**
 * Audit query interface for compliance reporting
 */
export interface AuditQuery {
  startDate?: Date;
  endDate?: Date;
  eventTypes?: AuditEventType[];
  severity?: AuditSeverity[];
  userId?: string;
  partnerId?: string;
  resource?: string;
  outcome?: 'success' | 'failure' | 'error';
  limit?: number;
  offset?: number;
}

/**
 * Generate compliance reports
 */
export function generateComplianceReport(query: AuditQuery): {
  summary: any;
  events: any[];
  metadata: any;
} {
  // In a real implementation, this would query a persistent audit log storage
  // For now, return a mock structure
  return {
    summary: {
      totalEvents: 0,
      timeRange: {
        start: query.startDate,
        end: query.endDate
      },
      eventTypeBreakdown: {},
      severityBreakdown: {},
      outcomeBreakdown: {}
    },
    events: [],
    metadata: {
      generatedAt: new Date(),
      reportId: `report_${Date.now()}`,
      query
    }
  };
}
