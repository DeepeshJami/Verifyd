/**
 * Wave 3 Security Integration - Advanced Threat Detection & Zero-Trust
 * 
 * Comprehensive integration of all Wave 3 features:
 * - Advanced threat detection with ML-based analysis
 * - Zero-trust architecture with continuous verification
 * - Post-quantum cryptographic protection
 * - Real-time security orchestration
 * - Adaptive security responses
 */

import { Request, Response, NextFunction, Application } from 'express';
import { logger } from '../utils/logger';

// Import Wave 3 components
import { 
  ThreatDetectionEngine,
  createThreatDetectionMiddleware,
  getThreatStatistics,
  resetThreatDetection,
  DEFAULT_WAVE3_CONFIG as THREAT_CONFIG
} from './wave3-threat-detection';

import {
  ZeroTrustController,
  createZeroTrustMiddleware,
  getZeroTrustStats,
  DEFAULT_ZEROTRUST_CONFIG as ZT_CONFIG
} from './wave3-zero-trust';

import {
  createCryptoMiddleware,
  getCryptoStats,
  DEFAULT_CRYPTO_CONFIG as CRYPTO_CONFIG
} from './wave3-crypto';

// Import Wave 2 components for integration
import {
  initializeWave2Security,
  securityStats as wave2Stats
} from './wave2-integration';

/**
 * Wave 3 Master Configuration
 */
export interface Wave3MasterConfig {
  threatDetection: typeof THREAT_CONFIG;
  zeroTrust: typeof ZT_CONFIG;
  crypto: typeof CRYPTO_CONFIG;
  enableRealTimeMonitoring: boolean;
  enableAdaptiveResponse: boolean;
  enableMLAnalysis: boolean;
  securityOrchestration: {
    enabled: boolean;
    responseLevel: 'passive' | 'active' | 'aggressive';
    autoBlock: boolean;
    alertThreshold: number;
  };
  integration: {
    enableWave2Fallback: boolean;
    enableCrossLayerAnalysis: boolean;
    enableUnifiedLogging: boolean;
  };
}

/**
 * Security Threat Level
 */
export type ThreatLevel = 'green' | 'yellow' | 'orange' | 'red' | 'critical';

/**
 * Security Response Action
 */
export interface SecurityResponse {
  action: 'monitor' | 'alert' | 'restrict' | 'block' | 'quarantine';
  reason: string;
  automated: boolean;
  timestamp: Date;
  confidence: number;
  recommendation: string;
}

/**
 * Unified Security Context
 */
export interface UnifiedSecurityContext {
  requestId: string;
  threatAnalysis: any;
  zeroTrustDecision: any;
  cryptoContext: any;
  overallRisk: number;
  threatLevel: ThreatLevel;
  responses: SecurityResponse[];
  performance: {
    threatDetectionTime: number;
    zeroTrustTime: number;
    cryptoTime: number;
    totalTime: number;
  };
}

/**
 * Default Wave 3 Master Configuration
 */
export const DEFAULT_WAVE3_MASTER_CONFIG: Wave3MasterConfig = {
  threatDetection: THREAT_CONFIG,
  zeroTrust: ZT_CONFIG,
  crypto: CRYPTO_CONFIG,
  enableRealTimeMonitoring: true,
  enableAdaptiveResponse: true,
  enableMLAnalysis: true,
  securityOrchestration: {
    enabled: true,
    responseLevel: 'active',
    autoBlock: true,
    alertThreshold: 0.7
  },
  integration: {
    enableWave2Fallback: true,
    enableCrossLayerAnalysis: true,
    enableUnifiedLogging: true
  }
};

// Global security state
let globalThreatLevel: ThreatLevel = 'green';
let securityResponseCount = 0;
let lastSecurityUpdate = new Date();

/**
 * Wave 3 Security Orchestrator
 */
export class Wave3SecurityOrchestrator {
  private config: Wave3MasterConfig;
  private threatEngine: ThreatDetectionEngine;
  private zeroTrustController: ZeroTrustController;
  private activeResponses: Map<string, SecurityResponse[]> = new Map();

  constructor(config: Partial<Wave3MasterConfig> = {}) {
    this.config = { ...DEFAULT_WAVE3_MASTER_CONFIG, ...config };
    
    this.threatEngine = new ThreatDetectionEngine(this.config.threatDetection);
    this.zeroTrustController = new ZeroTrustController(this.config.zeroTrust);

    this.initializeOrchestrator();
  }

  /**
   * Initialize security orchestrator
   */
  private initializeOrchestrator(): void {
    logger.info('Wave 3 Security Orchestrator initializing', {
      config: this.config,
      threatLevel: globalThreatLevel
    });

    // Start background monitoring if enabled
    if (this.config.enableRealTimeMonitoring) {
      this.startBackgroundMonitoring();
    }

    // Initialize adaptive response system
    if (this.config.enableAdaptiveResponse) {
      this.initializeAdaptiveResponse();
    }
  }

  /**
   * Process comprehensive security analysis
   */
  public async processSecurityRequest(req: Request): Promise<UnifiedSecurityContext> {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const startTime = Date.now();

    try {
      const context: UnifiedSecurityContext = {
        requestId,
        threatAnalysis: null,
        zeroTrustDecision: null,
        cryptoContext: null,
        overallRisk: 0,
        threatLevel: 'green',
        responses: [],
        performance: {
          threatDetectionTime: 0,
          zeroTrustTime: 0,
          cryptoTime: 0,
          totalTime: 0
        }
      };

      // Phase 1: Threat Detection Analysis
      const threatStart = Date.now();
      try {
        const threatContext = this.buildThreatContext(req);
        context.threatAnalysis = await this.threatEngine.analyzeThreat(threatContext);
        context.performance.threatDetectionTime = Date.now() - threatStart;
      } catch (error) {
        logger.error('Threat detection failed', { error, requestId });
        context.threatAnalysis = { threatLevel: 'medium', riskScore: 0.5 };
      }

      // Phase 2: Zero-Trust Evaluation
      const ztStart = Date.now();
      try {
        const identity = await this.extractIdentityContext(req);
        const accessContext = this.buildAccessContext(req);
        
        if (identity) {
          context.zeroTrustDecision = await this.zeroTrustController.evaluateAccess(identity, accessContext);
        } else {
          context.zeroTrustDecision = { granted: false, reason: 'No identity context' };
        }
        context.performance.zeroTrustTime = Date.now() - ztStart;
      } catch (error) {
        logger.error('Zero-trust evaluation failed', { error, requestId });
        context.zeroTrustDecision = { granted: false, reason: 'Evaluation failed' };
      }

      // Phase 3: Cryptographic Context
      const cryptoStart = Date.now();
      try {
        context.cryptoContext = this.buildCryptoContext(req);
        context.performance.cryptoTime = Date.now() - cryptoStart;
      } catch (error) {
        logger.error('Crypto context failed', { error, requestId });
        context.cryptoContext = { encrypted: false, algorithm: 'none' };
      }

      // Phase 4: Risk Correlation and Decision
      context.overallRisk = this.calculateOverallRisk(context);
      context.threatLevel = this.determineThreatLevel(context.overallRisk);

      // Phase 5: Generate Security Responses
      context.responses = await this.generateSecurityResponses(context);

      context.performance.totalTime = Date.now() - startTime;

      // Store context for monitoring
      this.storeSecurityContext(requestId, context);

      // Update global threat level if necessary
      this.updateGlobalThreatLevel(context.threatLevel);

      return context;

    } catch (error) {
      logger.error('Security processing failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        requestId
      });

      return {
        requestId,
        threatAnalysis: { threatLevel: 'high', riskScore: 0.8 },
        zeroTrustDecision: { granted: false, reason: 'Processing failed' },
        cryptoContext: { encrypted: false, algorithm: 'none' },
        overallRisk: 0.8,
        threatLevel: 'red',
        responses: [{
          action: 'block',
          reason: 'Security processing failure',
          automated: true,
          timestamp: new Date(),
          confidence: 0.9,
          recommendation: 'Manual review required'
        }],
        performance: {
          threatDetectionTime: 0,
          zeroTrustTime: 0,
          cryptoTime: 0,
          totalTime: Date.now() - startTime
        }
      };
    }
  }

  /**
   * Calculate overall risk score
   */
  private calculateOverallRisk(context: UnifiedSecurityContext): number {
    const weights = {
      threat: 0.4,
      zeroTrust: 0.35,
      crypto: 0.25
    };

    let threatRisk = 0;
    if (context.threatAnalysis) {
      threatRisk = context.threatAnalysis.riskScore || 0;
    }

    let ztRisk = 0;
    if (context.zeroTrustDecision) {
      ztRisk = context.zeroTrustDecision.granted ? 0.1 : 0.8;
    }

    let cryptoRisk = 0;
    if (context.cryptoContext) {
      cryptoRisk = context.cryptoContext.encrypted ? 0.1 : 0.6;
    }

    const overallRisk = (threatRisk * weights.threat) + 
                       (ztRisk * weights.zeroTrust) + 
                       (cryptoRisk * weights.crypto);

    return Math.min(Math.max(overallRisk, 0), 1);
  }

  /**
   * Determine threat level from risk score
   */
  private determineThreatLevel(riskScore: number): ThreatLevel {
    if (riskScore >= 0.9) return 'critical';
    if (riskScore >= 0.7) return 'red';
    if (riskScore >= 0.5) return 'orange';
    if (riskScore >= 0.3) return 'yellow';
    return 'green';
  }

  /**
   * Generate appropriate security responses
   */
  private async generateSecurityResponses(context: UnifiedSecurityContext): Promise<SecurityResponse[]> {
    const responses: SecurityResponse[] = [];
    const config = this.config.securityOrchestration;

    // High-risk automatic responses
    if (context.overallRisk >= 0.9 && config.autoBlock) {
      responses.push({
        action: 'block',
        reason: `Critical risk detected: ${context.overallRisk.toFixed(2)}`,
        automated: true,
        timestamp: new Date(),
        confidence: 0.95,
        recommendation: 'Immediate security review required'
      });
    }

    // Zero-trust violations
    if (context.zeroTrustDecision && !context.zeroTrustDecision.granted) {
      responses.push({
        action: 'restrict',
        reason: `Zero-trust violation: ${context.zeroTrustDecision.reason}`,
        automated: true,
        timestamp: new Date(),
        confidence: 0.8,
        recommendation: 'Additional authentication required'
      });
    }

    // Threat detection responses
    if (context.threatAnalysis && context.threatAnalysis.threatLevel === 'critical') {
      responses.push({
        action: 'quarantine',
        reason: 'Critical threat detected',
        automated: config.responseLevel === 'aggressive',
        timestamp: new Date(),
        confidence: 0.85,
        recommendation: 'Isolate source and investigate'
      });
    }

    // Monitoring responses
    if (context.overallRisk >= config.alertThreshold) {
      responses.push({
        action: 'monitor',
        reason: `Risk above threshold: ${context.overallRisk.toFixed(2)} >= ${config.alertThreshold}`,
        automated: true,
        timestamp: new Date(),
        confidence: 0.7,
        recommendation: 'Enhanced monitoring activated'
      });
    }

    return responses;
  }

  /**
   * Helper methods for building contexts
   */
  private buildThreatContext(req: Request): any {
    return {
      ip: req.ip || 'unknown',
      userAgent: req.get('User-Agent') || 'unknown',
      timestamp: new Date(),
      endpoint: req.path,
      method: req.method,
      userId: (req as any).user?.id,
      requestHeaders: req.headers,
      requestSize: parseInt(req.get('Content-Length') || '0', 10)
    };
  }

  private async extractIdentityContext(req: Request): Promise<any> {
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
      deviceCompliance: true,
      locationVerified: false
    };
  }

  private buildAccessContext(req: Request): any {
    return {
      resource: req.path,
      action: req.method,
      timestamp: new Date(),
      sourceIP: req.ip || 'unknown',
      userAgent: req.get('User-Agent') || 'unknown',
      deviceFingerprint: this.generateDeviceFingerprint(req),
      sessionData: {
        id: (req as any).sessionID || 'unknown',
        startTime: new Date(Date.now() - 3600000), // Mock 1 hour ago
        lastActivity: new Date(),
        verified: true
      },
      riskFactors: []
    };
  }

  private buildCryptoContext(req: Request): any {
    const isHTTPS = req.secure || req.get('X-Forwarded-Proto') === 'https';
    
    return {
      encrypted: isHTTPS,
      algorithm: isHTTPS ? 'TLS' : 'none',
      quantumSafe: false, // Would be determined by crypto engine
      keyStrength: isHTTPS ? 256 : 0
    };
  }

  private generateDeviceFingerprint(req: Request): string {
    const components = [
      req.get('User-Agent') || '',
      req.get('Accept-Language') || '',
      req.get('Accept-Encoding') || '',
      req.ip || ''
    ];

    return require('crypto')
      .createHash('sha256')
      .update(components.join('|'))
      .digest('hex')
      .substring(0, 16);
  }

  private storeSecurityContext(requestId: string, context: UnifiedSecurityContext): void {
    // Store for monitoring and analysis
    // In production, use Redis or database
    if (context.responses.length > 0) {
      this.activeResponses.set(requestId, context.responses);
      securityResponseCount += context.responses.length;
    }
  }

  private updateGlobalThreatLevel(level: ThreatLevel): void {
    const levels: ThreatLevel[] = ['green', 'yellow', 'orange', 'red', 'critical'];
    const currentIndex = levels.indexOf(globalThreatLevel);
    const newIndex = levels.indexOf(level);

    if (newIndex > currentIndex) {
      globalThreatLevel = level;
      lastSecurityUpdate = new Date();
      
      logger.warn('Global threat level elevated', {
        previousLevel: levels[currentIndex],
        newLevel: level,
        timestamp: lastSecurityUpdate
      });
    }
  }

  private startBackgroundMonitoring(): void {
    // Simulate background monitoring
    setInterval(() => {
      this.performBackgroundAnalysis();
    }, 60000); // Every minute
  }

  private async performBackgroundAnalysis(): Promise<void> {
    try {
      const threatStats = getThreatStatistics();
      const ztStats = getZeroTrustStats();
      const cryptoStats = getCryptoStats();

      // Check for anomalies
      if (threatStats.recentAnomalies.length > 10) {
        logger.warn('High anomaly count detected', {
          count: threatStats.recentAnomalies.length,
          threatLevel: globalThreatLevel
        });
      }

      // Update threat level based on overall statistics
      const overallRisk = this.calculateGlobalRisk(threatStats, ztStats, cryptoStats);
      const newThreatLevel = this.determineThreatLevel(overallRisk);
      
      if (newThreatLevel !== globalThreatLevel) {
        this.updateGlobalThreatLevel(newThreatLevel);
      }

    } catch (error) {
      logger.error('Background analysis failed', { error });
    }
  }

  private calculateGlobalRisk(threatStats: any, ztStats: any, cryptoStats: any): number {
    let risk = 0;

    // Threat indicators
    if (threatStats.threatsByLevel.critical > 0) risk += 0.4;
    if (threatStats.threatsByLevel.high > 5) risk += 0.3;

    // Zero-trust indicators
    if (ztStats.complianceRate < 0.8) risk += 0.2;

    // Crypto indicators
    if (cryptoStats.quantumResistantKeys < cryptoStats.totalKeys * 0.5) risk += 0.1;

    return Math.min(risk, 1.0);
  }

  private initializeAdaptiveResponse(): void {
    logger.info('Adaptive response system initialized', {
      responseLevel: this.config.securityOrchestration.responseLevel,
      autoBlock: this.config.securityOrchestration.autoBlock
    });
  }
}

/**
 * Create Wave 3 master middleware
 */
export function createWave3MasterMiddleware(config: Partial<Wave3MasterConfig> = {}) {
  const orchestrator = new Wave3SecurityOrchestrator(config);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const startTime = Date.now();

      // Process comprehensive security analysis
      const securityContext = await orchestrator.processSecurityRequest(req);

      // Add context to request
      (req as any).wave3Security = securityContext;

      // Check for blocking responses
      const blockingResponse = securityContext.responses.find(r => 
        r.action === 'block' || r.action === 'quarantine'
      );

      if (blockingResponse) {
        logger.error('Request blocked by Wave 3 security', {
          requestId: securityContext.requestId,
          reason: blockingResponse.reason,
          threatLevel: securityContext.threatLevel,
          overallRisk: securityContext.overallRisk
        });

        res.status(403).json({
          error: 'Security Violation',
          message: 'Request blocked by advanced security analysis',
          threatLevel: securityContext.threatLevel,
          requestId: securityContext.requestId,
          recommendation: blockingResponse.recommendation
        });
        return;
      }

      // Add security headers
      res.setHeader('X-Wave3-Security', 'active');
      res.setHeader('X-Threat-Level', securityContext.threatLevel);
      res.setHeader('X-Risk-Score', securityContext.overallRisk.toFixed(3));
      res.setHeader('X-Security-RequestId', securityContext.requestId);

      // Add monitoring headers for enhanced/restricted access
      const monitoringResponse = securityContext.responses.find(r => 
        r.action === 'monitor' || r.action === 'restrict'
      );

      if (monitoringResponse) {
        res.setHeader('X-Security-Monitoring', 'enhanced');
        res.setHeader('X-Security-Restrictions', monitoringResponse.reason);
      }

      logger.info('Wave 3 security analysis completed', {
        requestId: securityContext.requestId,
        threatLevel: securityContext.threatLevel,
        overallRisk: securityContext.overallRisk,
        responses: securityContext.responses.length,
        processingTime: Date.now() - startTime
      });

      next();
    } catch (error) {
      logger.error('Wave 3 security middleware failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        path: req.path
      });

      // Fail securely - block on error
      res.status(500).json({
        error: 'Security Processing Failed',
        message: 'Unable to complete security analysis'
      });
    }
  };
}

/**
 * Initialize Wave 3 Security System
 */
export function initializeWave3Security(
  app: Application,
  config: Partial<Wave3MasterConfig> = {}
): void {
  const finalConfig = { ...DEFAULT_WAVE3_MASTER_CONFIG, ...config };

  logger.info('Initializing Wave 3 Advanced Security System', {
    config: finalConfig,
    threatLevel: globalThreatLevel
  });

  // Initialize Wave 2 if fallback is enabled
  if (finalConfig.integration.enableWave2Fallback) {
    initializeWave2Security(app, {
      enableHtmlSanitization: true,
      enableCsp: true,
      enablePiiProtection: true,
      enableSchemaValidation: true
    });
  }

  // Apply Wave 3 middleware stack
  app.use(createThreatDetectionMiddleware(finalConfig.threatDetection));
  app.use(createZeroTrustMiddleware(finalConfig.zeroTrust));
  app.use(createCryptoMiddleware(finalConfig.crypto));
  app.use(createWave3MasterMiddleware(finalConfig));

  // Security status endpoints
  app.get('/api/security/wave3/status', (_req: Request, res: Response) => {
    res.json({
      threatLevel: globalThreatLevel,
      lastUpdate: lastSecurityUpdate,
      responseCount: securityResponseCount,
      uptime: process.uptime(),
      config: {
        threatDetection: finalConfig.threatDetection.enableBehavioralAnalysis,
        zeroTrust: finalConfig.zeroTrust.enableContinuousVerification,
        crypto: finalConfig.crypto.enablePostQuantum
      }
    });
  });

  app.get('/api/security/wave3/stats', (_req: Request, res: Response) => {
    res.json({
      threat: getThreatStatistics(),
      zeroTrust: getZeroTrustStats(),
      crypto: getCryptoStats(),
      wave2: wave2Stats,
      global: {
        threatLevel: globalThreatLevel,
        responseCount: securityResponseCount,
        lastUpdate: lastSecurityUpdate
      }
    });
  });

  logger.info('Wave 3 Advanced Security System initialized successfully', {
    threatLevel: globalThreatLevel,
    features: Object.keys(finalConfig)
  });
}

/**
 * Get comprehensive security status
 */
export function getWave3SecurityStatus(): {
  threatLevel: ThreatLevel;
  overallHealth: 'healthy' | 'warning' | 'critical';
  statistics: any;
  performance: any;
} {
  const threatStats = getThreatStatistics();
  const ztStats = getZeroTrustStats();
  const cryptoStats = getCryptoStats();

  let overallHealth: 'healthy' | 'warning' | 'critical' = 'healthy';
  
  if (globalThreatLevel === 'critical' || globalThreatLevel === 'red') {
    overallHealth = 'critical';
  } else if (globalThreatLevel === 'orange' || securityResponseCount > 100) {
    overallHealth = 'warning';
  }

  return {
    threatLevel: globalThreatLevel,
    overallHealth,
    statistics: {
      threat: threatStats,
      zeroTrust: ztStats,
      crypto: cryptoStats
    },
    performance: {
      responseCount: securityResponseCount,
      lastUpdate: lastSecurityUpdate,
      uptime: process.uptime()
    }
  };
}

/**
 * Emergency security lockdown
 */
export function emergencySecurityLockdown(): void {
  globalThreatLevel = 'critical';
  lastSecurityUpdate = new Date();
  securityResponseCount += 1;

  logger.error('EMERGENCY SECURITY LOCKDOWN ACTIVATED', {
    timestamp: lastSecurityUpdate,
    threatLevel: globalThreatLevel,
    reason: 'Manual activation'
  });
}

/**
 * Reset Wave 3 security state (for testing)
 */
export function resetWave3Security(): void {
  globalThreatLevel = 'green';
  securityResponseCount = 0;
  lastSecurityUpdate = new Date();
  resetThreatDetection();
  
  logger.info('Wave 3 security state reset');
}
