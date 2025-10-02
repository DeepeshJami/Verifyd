/**
 * Wave 3 Zero-Trust Architecture Implementation
 * 
 * Implements comprehensive zero-trust security principles:
 * - Continuous verification and validation
 * - Micro-segmentation and least privilege access
 * - Identity-based security controls
 * - Dynamic policy enforcement
 * - Real-time risk assessment
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { logger } from '../utils/logger';

/**
 * Zero-Trust Configuration
 */
export interface ZeroTrustConfig {
  enableContinuousVerification: boolean;
  enableMicroSegmentation: boolean;
  enableDynamicPolicies: boolean;
  enableContextualAccess: boolean;
  enableRiskBasedAuth: boolean;
  verificationInterval: number; // seconds
  maxRiskScore: number;
  requireDeviceCompliance: boolean;
  enableSessionMonitoring: boolean;
}

/**
 * Identity Context
 */
export interface IdentityContext {
  userId: string;
  email: string;
  roles: string[];
  permissions: string[];
  groups: string[];
  securityClearance: 'low' | 'medium' | 'high' | 'critical';
  lastVerification: Date;
  verificationMethods: string[];
  riskScore: number;
  deviceCompliance: boolean;
  locationVerified: boolean;
}

/**
 * Access Request Context
 */
export interface AccessContext {
  resource: string;
  action: string;
  timestamp: Date;
  sourceIP: string;
  userAgent: string;
  deviceFingerprint: string;
  location?: {
    country: string;
    city: string;
    verified: boolean;
  };
  sessionData: {
    id: string;
    startTime: Date;
    lastActivity: Date;
    verified: boolean;
  };
  riskFactors: string[];
}

/**
 * Access Decision
 */
export interface AccessDecision {
  granted: boolean;
  reason: string;
  conditions: string[];
  requiresAdditionalAuth: boolean;
  validityPeriod: number; // seconds
  monitoring: {
    level: 'none' | 'basic' | 'enhanced' | 'continuous';
    duration: number;
  };
  restrictions: string[];
}

/**
 * Security Policy
 */
export interface SecurityPolicy {
  id: string;
  name: string;
  description: string;
  conditions: PolicyCondition[];
  actions: PolicyAction[];
  priority: number;
  enabled: boolean;
  validFrom: Date;
  validTo?: Date;
}

/**
 * Policy Condition
 */
export interface PolicyCondition {
  type: 'user' | 'role' | 'resource' | 'time' | 'location' | 'risk' | 'device';
  operator: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'greater_than' | 'less_than' | 'in' | 'not_in';
  value: any;
  field?: string;
}

/**
 * Policy Action
 */
export interface PolicyAction {
  type: 'allow' | 'deny' | 'require_auth' | 'require_approval' | 'monitor' | 'restrict';
  parameters?: Record<string, any>;
}

/**
 * Device Compliance Status
 */
export interface DeviceCompliance {
  deviceId: string;
  compliant: boolean;
  lastCheck: Date;
  issues: string[];
  osVersion: string;
  securityPatches: boolean;
  encryptionEnabled: boolean;
  antivirusStatus: boolean;
  firewallEnabled: boolean;
  remoteWipeCapable: boolean;
}

// In-memory storage (use Redis/database in production)
const identityContexts = new Map<string, IdentityContext>();
const securityPolicies = new Map<string, SecurityPolicy>();
const deviceCompliance = new Map<string, DeviceCompliance>();
const accessLogs = new Map<string, AccessContext[]>();

/**
 * Default Zero-Trust Configuration
 */
export const DEFAULT_ZEROTRUST_CONFIG: ZeroTrustConfig = {
  enableContinuousVerification: true,
  enableMicroSegmentation: true,
  enableDynamicPolicies: true,
  enableContextualAccess: true,
  enableRiskBasedAuth: true,
  verificationInterval: 3600, // 1 hour
  maxRiskScore: 0.7,
  requireDeviceCompliance: true,
  enableSessionMonitoring: true
};

/**
 * Zero-Trust Access Controller
 */
export class ZeroTrustController {
  private config: ZeroTrustConfig;
  private policyEngine: PolicyEngine;

  constructor(config: Partial<ZeroTrustConfig> = {}) {
    this.config = { ...DEFAULT_ZEROTRUST_CONFIG, ...config };
    this.policyEngine = new PolicyEngine();
    this.initializeDefaultPolicies();
  }

  /**
   * Initialize default security policies
   */
  private initializeDefaultPolicies(): void {
    // Administrative access policy
    this.policyEngine.addPolicy({
      id: 'admin-access',
      name: 'Administrative Access Control',
      description: 'Strict controls for administrative operations',
      conditions: [
        { type: 'resource', operator: 'contains', value: '/admin' },
        { type: 'role', operator: 'not_in', value: ['admin', 'super_admin'] }
      ],
      actions: [{ type: 'deny' }],
      priority: 100,
      enabled: true,
      validFrom: new Date()
    });

    // High-risk user policy
    this.policyEngine.addPolicy({
      id: 'high-risk-user',
      name: 'High Risk User Policy',
      description: 'Additional verification for high-risk users',
      conditions: [
        { type: 'risk', operator: 'greater_than', value: 0.6 }
      ],
      actions: [
        { type: 'require_auth', parameters: { method: 'mfa' } },
        { type: 'monitor', parameters: { level: 'enhanced', duration: 3600 } }
      ],
      priority: 90,
      enabled: true,
      validFrom: new Date()
    });

    // Time-based access policy
    this.policyEngine.addPolicy({
      id: 'business-hours',
      name: 'Business Hours Access',
      description: 'Restrict sensitive operations outside business hours',
      conditions: [
        { type: 'time', operator: 'not_in', value: [9, 10, 11, 12, 13, 14, 15, 16, 17] },
        { type: 'resource', operator: 'contains', value: '/api/sensitive' }
      ],
      actions: [
        { type: 'require_approval', parameters: { approvers: ['security_team'] } }
      ],
      priority: 80,
      enabled: true,
      validFrom: new Date()
    });

    // Non-compliant device policy
    this.policyEngine.addPolicy({
      id: 'device-compliance',
      name: 'Device Compliance Policy',
      description: 'Restrict access from non-compliant devices',
      conditions: [
        { type: 'device', operator: 'equals', value: false, field: 'compliant' }
      ],
      actions: [{ type: 'deny' }],
      priority: 95,
      enabled: this.config.requireDeviceCompliance,
      validFrom: new Date()
    });

    logger.info('Zero-trust default policies initialized', {
      policyCount: this.policyEngine.getPolicyCount(),
      config: this.config
    });
  }

  /**
   * Evaluate access request
   */
  public async evaluateAccess(
    identity: IdentityContext,
    accessRequest: AccessContext
  ): Promise<AccessDecision> {
    try {
      const startTime = Date.now();

      // Step 1: Continuous verification check
      if (this.config.enableContinuousVerification) {
        const verificationResult = await this.performContinuousVerification(identity, accessRequest);
        if (!verificationResult.valid) {
          return {
            granted: false,
            reason: verificationResult.reason,
            conditions: ['requires_reverification'],
            requiresAdditionalAuth: true,
            validityPeriod: 0,
            monitoring: { level: 'enhanced', duration: 3600 },
            restrictions: ['access_denied']
          };
        }
      }

      // Step 2: Risk assessment
      const currentRisk = await this.calculateRiskScore(identity, accessRequest);
      if (currentRisk > this.config.maxRiskScore) {
        return {
          granted: false,
          reason: `Risk score too high: ${currentRisk.toFixed(2)} > ${this.config.maxRiskScore}`,
          conditions: ['requires_risk_mitigation'],
          requiresAdditionalAuth: true,
          validityPeriod: 0,
          monitoring: { level: 'continuous', duration: 7200 },
          restrictions: ['high_risk_access_denied']
        };
      }

      // Step 3: Device compliance check
      if (this.config.requireDeviceCompliance) {
        const complianceResult = await this.checkDeviceCompliance(accessRequest.deviceFingerprint);
        if (!complianceResult.compliant) {
          return {
            granted: false,
            reason: `Non-compliant device: ${complianceResult.issues.join(', ')}`,
            conditions: ['requires_compliant_device'],
            requiresAdditionalAuth: false,
            validityPeriod: 0,
            monitoring: { level: 'basic', duration: 1800 },
            restrictions: ['device_compliance_required']
          };
        }
      }

      // Step 4: Policy evaluation
      const policyDecision = await this.policyEngine.evaluateRequest(identity, accessRequest);
      if (!policyDecision.allowed) {
        return {
          granted: false,
          reason: policyDecision.reason,
          conditions: policyDecision.conditions,
          requiresAdditionalAuth: policyDecision.requiresAuth,
          validityPeriod: 0,
          monitoring: { level: 'enhanced', duration: 1800 },
          restrictions: policyDecision.restrictions
        };
      }

      // Step 5: Micro-segmentation check
      if (this.config.enableMicroSegmentation) {
        const segmentationResult = await this.checkMicroSegmentation(identity, accessRequest);
        if (!segmentationResult.allowed) {
          return {
            granted: false,
            reason: segmentationResult.reason,
            conditions: ['micro_segmentation_violation'],
            requiresAdditionalAuth: false,
            validityPeriod: 0,
            monitoring: { level: 'enhanced', duration: 3600 },
            restrictions: ['segment_access_denied']
          };
        }
      }

      // Access granted - determine conditions and monitoring
      const validityPeriod = this.calculateValidityPeriod(currentRisk, identity);
      const monitoringLevel = this.determineMonitoringLevel(currentRisk, identity);
      const conditions = this.generateAccessConditions(currentRisk, identity, accessRequest);

      // Log access decision
      this.logAccessDecision(identity, accessRequest, true, currentRisk);

      const decision: AccessDecision = {
        granted: true,
        reason: 'Access granted after zero-trust verification',
        conditions,
        requiresAdditionalAuth: currentRisk > 0.5,
        validityPeriod,
        monitoring: {
          level: monitoringLevel,
          duration: validityPeriod * 2
        },
        restrictions: []
      };

      logger.info('Zero-trust access evaluation completed', {
        granted: true,
        userId: identity.userId,
        resource: accessRequest.resource,
        riskScore: currentRisk,
        processingTime: Date.now() - startTime
      });

      return decision;

    } catch (error) {
      logger.error('Zero-trust access evaluation failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        userId: identity.userId,
        resource: accessRequest.resource
      });

      return {
        granted: false,
        reason: 'Access evaluation failed',
        conditions: ['system_error'],
        requiresAdditionalAuth: true,
        validityPeriod: 0,
        monitoring: { level: 'enhanced', duration: 3600 },
        restrictions: ['evaluation_error']
      };
    }
  }

  /**
   * Perform continuous verification
   */
  private async performContinuousVerification(
    identity: IdentityContext,
    accessRequest: AccessContext
  ): Promise<{ valid: boolean; reason: string }> {
    const timeSinceLastVerification = Date.now() - identity.lastVerification.getTime();
    const verificationRequired = timeSinceLastVerification > (this.config.verificationInterval * 1000);

    if (verificationRequired) {
      return {
        valid: false,
        reason: `Verification expired: ${Math.floor(timeSinceLastVerification / 1000)}s > ${this.config.verificationInterval}s`
      };
    }

    // Check session validity
    const sessionAge = Date.now() - accessRequest.sessionData.startTime.getTime();
    const maxSessionAge = 8 * 60 * 60 * 1000; // 8 hours
    
    if (sessionAge > maxSessionAge) {
      return {
        valid: false,
        reason: `Session expired: ${Math.floor(sessionAge / (60 * 1000))} minutes`
      };
    }

    // Check for session hijacking indicators
    const lastActivity = Date.now() - accessRequest.sessionData.lastActivity.getTime();
    if (lastActivity > 30 * 60 * 1000) { // 30 minutes of inactivity
      return {
        valid: false,
        reason: 'Session inactive for too long'
      };
    }

    return { valid: true, reason: 'Verification valid' };
  }

  /**
   * Calculate risk score
   */
  private async calculateRiskScore(
    identity: IdentityContext,
    accessRequest: AccessContext
  ): Promise<number> {
    let riskScore = identity.riskScore;

    // Location risk
    if (accessRequest.location && !accessRequest.location.verified) {
      riskScore += 0.2;
    }

    // Time-based risk
    const hour = accessRequest.timestamp.getHours();
    if (hour < 6 || hour > 22) { // Outside normal hours
      riskScore += 0.1;
    }

    // Resource sensitivity risk
    if (accessRequest.resource.includes('/admin') || accessRequest.resource.includes('/sensitive')) {
      riskScore += 0.15;
    }

    // Risk factors from request
    riskScore += accessRequest.riskFactors.length * 0.05;

    // Device compliance risk
    const deviceComp = deviceCompliance.get(accessRequest.deviceFingerprint);
    if (!deviceComp || !deviceComp.compliant) {
      riskScore += 0.25;
    }

    return Math.min(riskScore, 1.0);
  }

  /**
   * Check device compliance
   */
  private async checkDeviceCompliance(deviceFingerprint: string): Promise<DeviceCompliance> {
    let compliance = deviceCompliance.get(deviceFingerprint);
    
    if (!compliance) {
      // Create default compliance record for new devices
      compliance = {
        deviceId: deviceFingerprint,
        compliant: false, // Default to non-compliant for new devices
        lastCheck: new Date(),
        issues: ['device_not_registered', 'compliance_status_unknown'],
        osVersion: 'unknown',
        securityPatches: false,
        encryptionEnabled: false,
        antivirusStatus: false,
        firewallEnabled: false,
        remoteWipeCapable: false
      };
      
      deviceCompliance.set(deviceFingerprint, compliance);
    }

    // Check if compliance data is stale (older than 24 hours)
    const staleThreshold = 24 * 60 * 60 * 1000;
    if (Date.now() - compliance.lastCheck.getTime() > staleThreshold) {
      compliance.issues.push('compliance_data_stale');
      compliance.compliant = false;
    }

    return compliance;
  }

  /**
   * Check micro-segmentation rules
   */
  private async checkMicroSegmentation(
    identity: IdentityContext,
    accessRequest: AccessContext
  ): Promise<{ allowed: boolean; reason: string }> {
    // Define micro-segments
    const segments = {
      'admin': ['/admin/**', '/api/admin/**'],
      'user': ['/api/user/**', '/user/**'],
      'public': ['/api/public/**', '/public/**'],
      'sensitive': ['/api/sensitive/**', '/sensitive/**']
    };

    // Check user's segment permissions
    const userSegments = this.getUserSegments(identity);
    
    for (const [segment, patterns] of Object.entries(segments)) {
      for (const pattern of patterns) {
        if (this.matchesPattern(accessRequest.resource, pattern)) {
          if (!userSegments.includes(segment)) {
            return {
              allowed: false,
              reason: `Access denied: User not authorized for segment '${segment}'`
            };
          }
        }
      }
    }

    return { allowed: true, reason: 'Micro-segmentation check passed' };
  }

  /**
   * Helper methods
   */
  private getUserSegments(identity: IdentityContext): string[] {
    const segments = ['public']; // Everyone gets public access
    
    if (identity.roles.includes('user')) segments.push('user');
    if (identity.roles.includes('admin')) segments.push('admin');
    if (identity.securityClearance === 'high' || identity.securityClearance === 'critical') {
      segments.push('sensitive');
    }
    
    return segments;
  }

  private matchesPattern(resource: string, pattern: string): boolean {
    // Simple pattern matching (use more sophisticated library in production)
    const regexPattern = pattern.replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*');
    return new RegExp(`^${regexPattern}$`).test(resource);
  }

  private calculateValidityPeriod(riskScore: number, identity: IdentityContext): number {
    // Higher risk = shorter validity period
    const baseValidity = 3600; // 1 hour
    const riskFactor = 1 - riskScore;
    const clearanceFactor = this.getClearanceFactor(identity.securityClearance);
    
    return Math.floor(baseValidity * riskFactor * clearanceFactor);
  }

  private getClearanceFactor(clearance: string): number {
    switch (clearance) {
      case 'critical': return 2.0;
      case 'high': return 1.5;
      case 'medium': return 1.0;
      case 'low': return 0.5;
      default: return 0.5;
    }
  }

  private determineMonitoringLevel(riskScore: number, identity: IdentityContext): 'none' | 'basic' | 'enhanced' | 'continuous' {
    if (riskScore > 0.7 || identity.securityClearance === 'critical') return 'continuous';
    if (riskScore > 0.5 || identity.securityClearance === 'high') return 'enhanced';
    if (riskScore > 0.3 || identity.roles.includes('admin')) return 'basic';
    return 'none';
  }

  private generateAccessConditions(
    riskScore: number,
    identity: IdentityContext,
    accessRequest: AccessContext
  ): string[] {
    const conditions: string[] = [];
    
    if (riskScore > 0.5) conditions.push('enhanced_monitoring');
    if (accessRequest.resource.includes('/admin')) conditions.push('administrative_access_logged');
    if (!accessRequest.location?.verified) conditions.push('location_unverified');
    if (identity.securityClearance === 'critical') conditions.push('critical_clearance_access');
    
    return conditions;
  }

  private logAccessDecision(
    identity: IdentityContext,
    accessRequest: AccessContext,
    granted: boolean,
    riskScore: number
  ): void {
    // Store access log
    let userLogs = accessLogs.get(identity.userId) || [];
    userLogs.push(accessRequest);
    
    if (userLogs.length > 1000) {
      userLogs = userLogs.slice(-1000); // Keep last 1000 entries
    }
    
    accessLogs.set(identity.userId, userLogs);

    // Log to system
    logger.info('Zero-trust access decision', {
      userId: identity.userId,
      resource: accessRequest.resource,
      action: accessRequest.action,
      granted,
      riskScore,
      ip: accessRequest.sourceIP
    });
  }
}

/**
 * Policy Engine
 */
export class PolicyEngine {
  private policies: Map<string, SecurityPolicy> = new Map();

  public addPolicy(policy: SecurityPolicy): void {
    this.policies.set(policy.id, policy);
  }

  public removePolicy(policyId: string): void {
    this.policies.delete(policyId);
  }

  public getPolicyCount(): number {
    return this.policies.size;
  }

  public async evaluateRequest(
    identity: IdentityContext,
    accessRequest: AccessContext
  ): Promise<{
    allowed: boolean;
    reason: string;
    conditions: string[];
    requiresAuth: boolean;
    restrictions: string[];
  }> {
    const applicablePolicies = Array.from(this.policies.values())
      .filter(policy => policy.enabled)
      .filter(policy => this.isPolicyApplicable(policy, identity, accessRequest))
      .sort((a, b) => b.priority - a.priority); // Higher priority first

    for (const policy of applicablePolicies) {
      for (const action of policy.actions) {
        if (action.type === 'deny') {
          return {
            allowed: false,
            reason: `Denied by policy: ${policy.name}`,
            conditions: [`policy_${policy.id}_deny`],
            requiresAuth: false,
            restrictions: ['policy_denial']
          };
        }
      }
    }

    // Check for require_auth actions
    const authRequiredPolicies = applicablePolicies.filter(p => 
      p.actions.some(a => a.type === 'require_auth')
    );

    const requiresAuth = authRequiredPolicies.length > 0;
    const conditions = applicablePolicies.map(p => `policy_${p.id}_applied`);
    
    return {
      allowed: true,
      reason: 'No blocking policies found',
      conditions,
      requiresAuth,
      restrictions: []
    };
  }

  private isPolicyApplicable(
    policy: SecurityPolicy,
    identity: IdentityContext,
    accessRequest: AccessContext
  ): boolean {
    return policy.conditions.every(condition => 
      this.evaluateCondition(condition, identity, accessRequest)
    );
  }

  private evaluateCondition(
    condition: PolicyCondition,
    identity: IdentityContext,
    accessRequest: AccessContext
  ): boolean {
    let actualValue: any;

    switch (condition.type) {
      case 'user':
        actualValue = identity.userId;
        break;
      case 'role':
        actualValue = identity.roles;
        break;
      case 'resource':
        actualValue = accessRequest.resource;
        break;
      case 'time':
        actualValue = accessRequest.timestamp.getHours();
        break;
      case 'location':
        actualValue = accessRequest.location?.country;
        break;
      case 'risk':
        actualValue = identity.riskScore;
        break;
      case 'device':
        const deviceComp = deviceCompliance.get(accessRequest.deviceFingerprint);
        actualValue = condition.field ? (deviceComp as any)?.[condition.field] : deviceComp?.compliant;
        break;
      default:
        return false;
    }

    return this.compareValues(actualValue, condition.operator, condition.value);
  }

  private compareValues(actual: any, operator: string, expected: any): boolean {
    switch (operator) {
      case 'equals':
        return actual === expected;
      case 'not_equals':
        return actual !== expected;
      case 'contains':
        return typeof actual === 'string' && actual.includes(expected);
      case 'not_contains':
        return typeof actual === 'string' && !actual.includes(expected);
      case 'greater_than':
        return actual > expected;
      case 'less_than':
        return actual < expected;
      case 'in':
        return Array.isArray(expected) ? expected.includes(actual) : 
               Array.isArray(actual) ? actual.some(item => expected.includes(item)) : false;
      case 'not_in':
        return Array.isArray(expected) ? !expected.includes(actual) :
               Array.isArray(actual) ? !actual.some(item => expected.includes(item)) : true;
      default:
        return false;
    }
  }
}

/**
 * Create Zero-Trust middleware
 */
export function createZeroTrustMiddleware(
  config: Partial<ZeroTrustConfig> = {}
) {
  const controller = new ZeroTrustController(config);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Extract or create identity context
      const identity = await extractIdentityContext(req);
      if (!identity) {
        res.status(401).json({
          error: 'Authentication Required',
          message: 'Valid identity context required for zero-trust access'
        });
        return;
      }

      // Build access context
      const accessContext: AccessContext = {
        resource: req.path,
        action: req.method,
        timestamp: new Date(),
        sourceIP: req.ip || 'unknown',
        userAgent: req.get('User-Agent') || 'unknown',
        deviceFingerprint: generateDeviceFingerprint(req),
        sessionData: {
          id: (req as any).sessionID || crypto.randomUUID(),
          startTime: new Date(Date.now() - (Math.random() * 3600000)), // Mock session start
          lastActivity: new Date(),
          verified: true
        },
        riskFactors: extractRiskFactors(req)
      };

      // Evaluate access
      const decision = await controller.evaluateAccess(identity, accessContext);

      // Add decision to request
      (req as any).zeroTrustDecision = decision;

      if (!decision.granted) {
        res.status(403).json({
          error: 'Access Denied',
          message: decision.reason,
          conditions: decision.conditions,
          requiresAdditionalAuth: decision.requiresAdditionalAuth
        });
        return;
      }

      // Add monitoring headers
      res.setHeader('X-ZT-Monitoring', decision.monitoring.level);
      res.setHeader('X-ZT-Validity', decision.validityPeriod.toString());
      
      if (decision.conditions.length > 0) {
        res.setHeader('X-ZT-Conditions', decision.conditions.join(','));
      }

      next();
    } catch (error) {
      logger.error('Zero-trust middleware error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        path: req.path
      });
      
      res.status(500).json({
        error: 'Zero-Trust Evaluation Failed',
        message: 'Unable to evaluate access request'
      });
    }
  };
}

/**
 * Helper functions
 */
async function extractIdentityContext(req: Request): Promise<IdentityContext | null> {
  // In production, extract from JWT or session
  const user = (req as any).user;
  if (!user) return null;

  return {
    userId: user.id || 'unknown',
    email: user.email || 'unknown',
    roles: user.roles || ['user'],
    permissions: user.permissions || [],
    groups: user.groups || [],
    securityClearance: user.clearance || 'low',
    lastVerification: new Date(user.lastVerification || Date.now()),
    verificationMethods: user.verificationMethods || ['password'],
    riskScore: user.riskScore || 0.1,
    deviceCompliance: true, // Would be checked against device registry
    locationVerified: false // Would be verified against known locations
  };
}

function generateDeviceFingerprint(req: Request): string {
  const components = [
    req.get('User-Agent') || '',
    req.get('Accept-Language') || '',
    req.get('Accept-Encoding') || '',
    req.connection?.remoteAddress || req.ip || ''
  ];

  return crypto
    .createHash('sha256')
    .update(components.join('|'))
    .digest('hex')
    .substring(0, 16);
}

function extractRiskFactors(req: Request): string[] {
  const factors: string[] = [];
  
  // Check for automation indicators
  const userAgent = req.get('User-Agent')?.toLowerCase() || '';
  if (['curl', 'wget', 'python', 'bot'].some(indicator => userAgent.includes(indicator))) {
    factors.push('automation_detected');
  }

  // Check for unusual headers
  if (!req.get('Accept-Language')) factors.push('missing_accept_language');
  if (req.get('X-Forwarded-For')) factors.push('proxy_detected');

  // Check for rapid requests (would need request history)
  if ((req as any).requestFrequency > 10) factors.push('high_request_frequency');

  return factors;
}

/**
 * Device compliance management
 */
export function updateDeviceCompliance(deviceId: string, compliance: Partial<DeviceCompliance>): void {
  const existing = deviceCompliance.get(deviceId);
  const updated: DeviceCompliance = {
    deviceId,
    compliant: compliance.compliant ?? false,
    lastCheck: new Date(),
    issues: compliance.issues ?? [],
    osVersion: compliance.osVersion ?? 'unknown',
    securityPatches: compliance.securityPatches ?? false,
    encryptionEnabled: compliance.encryptionEnabled ?? false,
    antivirusStatus: compliance.antivirusStatus ?? false,
    firewallEnabled: compliance.firewallEnabled ?? false,
    remoteWipeCapable: compliance.remoteWipeCapable ?? false,
    ...existing,
    ...compliance
  };

  deviceCompliance.set(deviceId, updated);
  
  logger.info('Device compliance updated', {
    deviceId,
    compliant: updated.compliant,
    issues: updated.issues
  });
}

/**
 * Get zero-trust statistics
 */
export function getZeroTrustStats(): {
  totalIdentities: number;
  totalPolicies: number;
  totalDevices: number;
  complianceRate: number;
  accessDecisions: {
    granted: number;
    denied: number;
  };
} {
  const totalDevices = deviceCompliance.size;
  const compliantDevices = Array.from(deviceCompliance.values()).filter(d => d.compliant).length;
  
  return {
    totalIdentities: identityContexts.size,
    totalPolicies: securityPolicies.size,
    totalDevices,
    complianceRate: totalDevices > 0 ? compliantDevices / totalDevices : 0,
    accessDecisions: {
      granted: 0, // Would be tracked from access logs
      denied: 0   // Would be tracked from access logs
    }
  };
}
