/**
 * Wave 3 Advanced Threat Detection System
 * 
 * Implements machine learning-based anomaly detection with:
 * - Real-time behavioral analysis
 * - Pattern recognition for threat identification
 * - Adaptive security responses
 * - Zero-trust verification principles
 * - Advanced cryptographic protection
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { logger } from '../utils/logger';

/**
 * Threat Detection Configuration
 */
export interface ThreatDetectionConfig {
  enableBehavioralAnalysis: boolean;
  enableAnomalyDetection: boolean;
  enableGeolocationTracking: boolean;
  enableDeviceFingerprinting: boolean;
  suspiciousThreshold: number;
  criticalThreshold: number;
  learningMode: boolean;
  adaptiveResponse: boolean;
}

/**
 * User Behavior Profile
 */
export interface UserBehaviorProfile {
  userId: string;
  sessionPatterns: {
    avgSessionDuration: number;
    typicalLoginTimes: number[];
    commonUserAgents: string[];
    frequentEndpoints: string[];
    typicalRequestFrequency: number;
  };
  locationPatterns: {
    commonCountries: string[];
    commonCities: string[];
    commonIPRanges: string[];
  };
  devicePatterns: {
    commonFingerprints: string[];
    typicalScreenResolutions: string[];
    commonTimezones: string[];
  };
  riskScore: number;
  lastUpdated: Date;
  anomalyCount: number;
}

/**
 * Threat Detection Result
 */
export interface ThreatDetectionResult {
  threatLevel: 'none' | 'low' | 'medium' | 'high' | 'critical';
  riskScore: number;
  anomalies: ThreatAnomaly[];
  recommendedActions: string[];
  confidenceLevel: number;
  detectionTimestamp: Date;
}

/**
 * Threat Anomaly
 */
export interface ThreatAnomaly {
  type: 'behavioral' | 'temporal' | 'geographical' | 'device' | 'pattern';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  evidence: Record<string, any>;
  detectionMethod: string;
  confidence: number;
}

/**
 * Request Context for Analysis
 */
export interface RequestContext {
  ip: string;
  userAgent: string;
  timestamp: Date;
  endpoint: string;
  method: string;
  sessionId?: string;
  userId?: string;
  geolocation?: {
    country: string;
    city: string;
    latitude?: number;
    longitude?: number;
  };
  deviceFingerprint?: string;
  requestHeaders: Record<string, string>;
  requestSize: number;
  responseTime?: number;
}

// In-memory storage for user profiles (in production, use Redis/database)
const userProfiles = new Map<string, UserBehaviorProfile>();
const requestHistory = new Map<string, RequestContext[]>();
const threatEvents = new Map<string, ThreatDetectionResult[]>();

/**
 * Default Wave 3 Configuration
 */
export const DEFAULT_WAVE3_CONFIG: ThreatDetectionConfig = {
  enableBehavioralAnalysis: true,
  enableAnomalyDetection: true,
  enableGeolocationTracking: true,
  enableDeviceFingerprinting: true,
  suspiciousThreshold: 0.6,
  criticalThreshold: 0.8,
  learningMode: true,
  adaptiveResponse: true
};

/**
 * Advanced Threat Detection Engine
 */
export class ThreatDetectionEngine {
  private config: ThreatDetectionConfig;
  private mlModels: Map<string, any> = new Map();
  
  constructor(config: Partial<ThreatDetectionConfig> = {}) {
    this.config = { ...DEFAULT_WAVE3_CONFIG, ...config };
    this.initializeMLModels();
  }

  /**
   * Initialize machine learning models for threat detection
   */
  private initializeMLModels(): void {
    // Simple statistical models for proof of concept
    // In production, these would be trained ML models
    this.mlModels.set('behavioral', {
      analyze: this.analyzeBehavioralPatterns.bind(this),
      weights: { sessionDuration: 0.3, requestFrequency: 0.4, endpoint: 0.3 }
    });
    
    this.mlModels.set('temporal', {
      analyze: this.analyzeTemporalPatterns.bind(this),
      weights: { timeOfDay: 0.5, dayOfWeek: 0.3, frequency: 0.2 }
    });
    
    this.mlModels.set('geographical', {
      analyze: this.analyzeGeographicalPatterns.bind(this),
      weights: { country: 0.4, city: 0.3, ipRange: 0.3 }
    });
    
    this.mlModels.set('device', {
      analyze: this.analyzeDevicePatterns.bind(this),
      weights: { fingerprint: 0.5, userAgent: 0.3, resolution: 0.2 }
    });

    logger.info('Threat detection ML models initialized', {
      models: Array.from(this.mlModels.keys()),
      config: this.config
    });
  }

  /**
   * Main threat analysis function
   */
  public async analyzeThreat(context: RequestContext): Promise<ThreatDetectionResult> {
    const startTime = Date.now();
    const anomalies: ThreatAnomaly[] = [];
    let totalRiskScore = 0;
    let totalConfidence = 0;

    try {
      // Get or create user profile
      const profile = this.getUserProfile(context.userId || context.ip);
      
      // Run all detection algorithms
      if (this.config.enableBehavioralAnalysis) {
        const behavioralAnomalies = await this.analyzeBehavioralPatterns(context, profile);
        anomalies.push(...behavioralAnomalies);
      }

      if (this.config.enableAnomalyDetection) {
        const temporalAnomalies = await this.analyzeTemporalPatterns(context, profile);
        anomalies.push(...temporalAnomalies);
      }

      if (this.config.enableGeolocationTracking && context.geolocation) {
        const geoAnomalies = await this.analyzeGeographicalPatterns(context, profile);
        anomalies.push(...geoAnomalies);
      }

      if (this.config.enableDeviceFingerprinting && context.deviceFingerprint) {
        const deviceAnomalies = await this.analyzeDevicePatterns(context, profile);
        anomalies.push(...deviceAnomalies);
      }

      // Calculate overall risk score
      for (const anomaly of anomalies) {
        const weight = this.getSeverityWeight(anomaly.severity);
        totalRiskScore += weight * anomaly.confidence;
        totalConfidence += anomaly.confidence;
      }

      const avgConfidence = totalConfidence > 0 ? totalConfidence / anomalies.length : 0;
      const normalizedRiskScore = Math.min(totalRiskScore / 100, 1);

      // Determine threat level
      const threatLevel = this.calculateThreatLevel(normalizedRiskScore);
      
      // Generate recommended actions
      const recommendedActions = this.generateRecommendedActions(threatLevel, anomalies);

      // Update user profile if in learning mode
      if (this.config.learningMode) {
        this.updateUserProfile(context, profile, normalizedRiskScore);
      }

      const result: ThreatDetectionResult = {
        threatLevel,
        riskScore: normalizedRiskScore,
        anomalies,
        recommendedActions,
        confidenceLevel: avgConfidence,
        detectionTimestamp: new Date()
      };

      // Store threat event
      this.storeThreatEvent(context.userId || context.ip, result);

      // Log threat detection
      logger.info('Threat analysis completed', {
        threatLevel,
        riskScore: normalizedRiskScore,
        anomalyCount: anomalies.length,
        processingTime: Date.now() - startTime,
        userId: context.userId || 'unknown',
        ip: context.ip
      });

      return result;

    } catch (error) {
      logger.error('Threat analysis failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        context: { ip: context.ip, endpoint: context.endpoint }
      });

      return {
        threatLevel: 'medium',
        riskScore: 0.5,
        anomalies: [{
          type: 'pattern',
          severity: 'medium',
          description: 'Threat analysis system error',
          evidence: { error: error instanceof Error ? error.message : 'Unknown' },
          detectionMethod: 'system_error',
          confidence: 0.8
        }],
        recommendedActions: ['Monitor request', 'Review system logs'],
        confidenceLevel: 0.8,
        detectionTimestamp: new Date()
      };
    }
  }

  /**
   * Analyze behavioral patterns
   */
  private async analyzeBehavioralPatterns(
    context: RequestContext,
    profile: UserBehaviorProfile
  ): Promise<ThreatAnomaly[]> {
    const anomalies: ThreatAnomaly[] = [];
    
    // Analyze request frequency
    const recentRequests = this.getRecentRequests(context.userId || context.ip, 300); // 5 minutes
    const currentFrequency = recentRequests.length;
    const expectedFrequency = profile.sessionPatterns.typicalRequestFrequency;
    
    if (expectedFrequency > 0 && currentFrequency > expectedFrequency * 3) {
      anomalies.push({
        type: 'behavioral',
        severity: currentFrequency > expectedFrequency * 5 ? 'high' : 'medium',
        description: `Unusual request frequency: ${currentFrequency} requests in 5 minutes (expected: ${expectedFrequency})`,
        evidence: { currentFrequency, expectedFrequency, timeWindow: 300 },
        detectionMethod: 'frequency_analysis',
        confidence: 0.85
      });
    }

    // Analyze endpoint patterns
    if (!profile.sessionPatterns.frequentEndpoints.includes(context.endpoint)) {
      const isCommonEndpoint = this.isCommonEndpoint(context.endpoint);
      if (!isCommonEndpoint) {
        anomalies.push({
          type: 'behavioral',
          severity: 'medium',
          description: `Access to unusual endpoint: ${context.endpoint}`,
          evidence: { endpoint: context.endpoint, userEndpoints: profile.sessionPatterns.frequentEndpoints },
          detectionMethod: 'endpoint_analysis',
          confidence: 0.7
        });
      }
    }

    // Analyze user agent consistency
    if (!profile.sessionPatterns.commonUserAgents.includes(context.userAgent)) {
      anomalies.push({
        type: 'behavioral',
        severity: 'low',
        description: 'New or unusual user agent detected',
        evidence: { userAgent: context.userAgent, commonAgents: profile.sessionPatterns.commonUserAgents },
        detectionMethod: 'user_agent_analysis',
        confidence: 0.6
      });
    }

    return anomalies;
  }

  /**
   * Analyze temporal patterns
   */
  private async analyzeTemporalPatterns(
    context: RequestContext,
    profile: UserBehaviorProfile
  ): Promise<ThreatAnomaly[]> {
    const anomalies: ThreatAnomaly[] = [];
    const hour = context.timestamp.getHours();
    const dayOfWeek = context.timestamp.getDay();
    
    // Check if request time is unusual for this user
    const typicalHours = profile.sessionPatterns.typicalLoginTimes;
    const isUnusualTime = typicalHours.length > 0 && !this.isWithinTypicalTimeRange(hour, typicalHours);
    
    if (isUnusualTime) {
      anomalies.push({
        type: 'temporal',
        severity: this.isVeryUnusualTime(hour, typicalHours) ? 'high' : 'medium',
        description: `Login at unusual time: ${hour}:00 (typical: ${typicalHours.join(', ')})`,
        evidence: { currentHour: hour, typicalHours, dayOfWeek },
        detectionMethod: 'temporal_analysis',
        confidence: 0.75
      });
    }

    // Check for rapid successive requests (potential automation)
    const lastRequest = this.getLastRequest(context.userId || context.ip);
    if (lastRequest) {
      const timeDiff = context.timestamp.getTime() - lastRequest.timestamp.getTime();
      if (timeDiff < 100) { // Less than 100ms between requests
        anomalies.push({
          type: 'temporal',
          severity: 'high',
          description: `Rapid successive requests detected: ${timeDiff}ms between requests`,
          evidence: { timeDifference: timeDiff, threshold: 100 },
          detectionMethod: 'rapid_request_detection',
          confidence: 0.9
        });
      }
    }

    return anomalies;
  }

  /**
   * Analyze geographical patterns
   */
  private async analyzeGeographicalPatterns(
    context: RequestContext,
    profile: UserBehaviorProfile
  ): Promise<ThreatAnomaly[]> {
    const anomalies: ThreatAnomaly[] = [];
    
    if (!context.geolocation) return anomalies;

    const { country, city } = context.geolocation;
    
    // Check for unusual country
    if (!profile.locationPatterns.commonCountries.includes(country)) {
      anomalies.push({
        type: 'geographical',
        severity: 'high',
        description: `Login from new country: ${country}`,
        evidence: { 
          currentCountry: country, 
          commonCountries: profile.locationPatterns.commonCountries,
          city 
        },
        detectionMethod: 'geolocation_analysis',
        confidence: 0.8
      });
    }

    // Check for impossible travel (two locations too far apart in short time)
    const lastLocation = this.getLastKnownLocation(context.userId || context.ip);
    if (lastLocation && context.geolocation.latitude && context.geolocation.longitude) {
      const distance = this.calculateDistance(
        lastLocation.latitude!, lastLocation.longitude!,
        context.geolocation.latitude, context.geolocation.longitude
      );
      
      const timeDiff = context.timestamp.getTime() - lastLocation.timestamp.getTime();
      const maxPossibleSpeed = 1000; // km/h (commercial aircraft)
      const maxDistance = (timeDiff / (1000 * 60 * 60)) * maxPossibleSpeed;
      
      if (distance > maxDistance) {
        anomalies.push({
          type: 'geographical',
          severity: 'critical',
          description: `Impossible travel detected: ${distance.toFixed(0)}km in ${(timeDiff / 60000).toFixed(0)} minutes`,
          evidence: { 
            distance, 
            timeDiff, 
            maxPossibleDistance: maxDistance,
            currentLocation: context.geolocation,
            lastLocation 
          },
          detectionMethod: 'impossible_travel_detection',
          confidence: 0.95
        });
      }
    }

    return anomalies;
  }

  /**
   * Analyze device patterns
   */
  private async analyzeDevicePatterns(
    context: RequestContext,
    profile: UserBehaviorProfile
  ): Promise<ThreatAnomaly[]> {
    const anomalies: ThreatAnomaly[] = [];
    
    if (!context.deviceFingerprint) return anomalies;

    // Check for new device fingerprint
    if (!profile.devicePatterns.commonFingerprints.includes(context.deviceFingerprint)) {
      anomalies.push({
        type: 'device',
        severity: 'medium',
        description: 'Login from new device detected',
        evidence: { 
          deviceFingerprint: context.deviceFingerprint,
          knownFingerprints: profile.devicePatterns.commonFingerprints 
        },
        detectionMethod: 'device_fingerprint_analysis',
        confidence: 0.7
      });
    }

    // Analyze request headers for suspicious patterns
    const suspiciousHeaders = this.detectSuspiciousHeaders(context.requestHeaders);
    if (suspiciousHeaders.length > 0) {
      anomalies.push({
        type: 'device',
        severity: 'high',
        description: 'Suspicious request headers detected',
        evidence: { suspiciousHeaders, allHeaders: context.requestHeaders },
        detectionMethod: 'header_analysis',
        confidence: 0.8
      });
    }

    return anomalies;
  }

  /**
   * Helper methods
   */
  private getUserProfile(identifier: string): UserBehaviorProfile {
    let profile = userProfiles.get(identifier);
    
    if (!profile) {
      profile = {
        userId: identifier,
        sessionPatterns: {
          avgSessionDuration: 1800, // 30 minutes default
          typicalLoginTimes: [],
          commonUserAgents: [],
          frequentEndpoints: [],
          typicalRequestFrequency: 10 // requests per 5 minutes
        },
        locationPatterns: {
          commonCountries: [],
          commonCities: [],
          commonIPRanges: []
        },
        devicePatterns: {
          commonFingerprints: [],
          typicalScreenResolutions: [],
          commonTimezones: []
        },
        riskScore: 0,
        lastUpdated: new Date(),
        anomalyCount: 0
      };
      
      userProfiles.set(identifier, profile);
    }
    
    return profile;
  }

  private getSeverityWeight(severity: string): number {
    switch (severity) {
      case 'low': return 10;
      case 'medium': return 25;
      case 'high': return 50;
      case 'critical': return 100;
      default: return 10;
    }
  }

  private calculateThreatLevel(riskScore: number): 'none' | 'low' | 'medium' | 'high' | 'critical' {
    if (riskScore >= this.config.criticalThreshold) return 'critical';
    if (riskScore >= this.config.suspiciousThreshold) return 'high';
    if (riskScore >= 0.4) return 'medium';
    if (riskScore >= 0.2) return 'low';
    return 'none';
  }

  private generateRecommendedActions(threatLevel: string, anomalies: ThreatAnomaly[]): string[] {
    const actions: string[] = [];
    
    switch (threatLevel) {
      case 'critical':
        actions.push('IMMEDIATE: Block user session', 'Require additional authentication', 'Alert security team');
        break;
      case 'high':
        actions.push('Require step-up authentication', 'Monitor closely', 'Log detailed audit trail');
        break;
      case 'medium':
        actions.push('Monitor user activity', 'Consider additional verification');
        break;
      case 'low':
        actions.push('Log event for analysis');
        break;
    }

    // Add specific actions based on anomaly types
    const hasGeoAnomaly = anomalies.some(a => a.type === 'geographical');
    const hasBehavioralAnomaly = anomalies.some(a => a.type === 'behavioral');
    const hasDeviceAnomaly = anomalies.some(a => a.type === 'device');

    if (hasGeoAnomaly) actions.push('Verify user location', 'Send location alert to user');
    if (hasBehavioralAnomaly) actions.push('Analyze user behavior patterns');
    if (hasDeviceAnomaly) actions.push('Verify device ownership', 'Consider device registration');

    return actions;
  }

  private updateUserProfile(context: RequestContext, profile: UserBehaviorProfile, riskScore: number): void {
    // Update session patterns
    if (!profile.sessionPatterns.commonUserAgents.includes(context.userAgent)) {
      profile.sessionPatterns.commonUserAgents.push(context.userAgent);
      if (profile.sessionPatterns.commonUserAgents.length > 5) {
        profile.sessionPatterns.commonUserAgents.shift(); // Keep only recent 5
      }
    }

    if (!profile.sessionPatterns.frequentEndpoints.includes(context.endpoint)) {
      profile.sessionPatterns.frequentEndpoints.push(context.endpoint);
      if (profile.sessionPatterns.frequentEndpoints.length > 10) {
        profile.sessionPatterns.frequentEndpoints.shift(); // Keep only recent 10
      }
    }

    const hour = context.timestamp.getHours();
    if (!profile.sessionPatterns.typicalLoginTimes.includes(hour)) {
      profile.sessionPatterns.typicalLoginTimes.push(hour);
    }

    // Update location patterns
    if (context.geolocation) {
      if (!profile.locationPatterns.commonCountries.includes(context.geolocation.country)) {
        profile.locationPatterns.commonCountries.push(context.geolocation.country);
      }
      if (!profile.locationPatterns.commonCities.includes(context.geolocation.city)) {
        profile.locationPatterns.commonCities.push(context.geolocation.city);
      }
    }

    // Update device patterns
    if (context.deviceFingerprint && !profile.devicePatterns.commonFingerprints.includes(context.deviceFingerprint)) {
      profile.devicePatterns.commonFingerprints.push(context.deviceFingerprint);
      if (profile.devicePatterns.commonFingerprints.length > 3) {
        profile.devicePatterns.commonFingerprints.shift(); // Keep only recent 3 devices
      }
    }

    // Update risk score with exponential moving average
    profile.riskScore = profile.riskScore * 0.9 + riskScore * 0.1;
    profile.lastUpdated = new Date();

    // Store request context
    this.storeRequestContext(context);
  }

  private storeRequestContext(context: RequestContext): void {
    const identifier = context.userId || context.ip;
    let history = requestHistory.get(identifier) || [];
    
    history.push(context);
    
    // Keep only last 100 requests
    if (history.length > 100) {
      history = history.slice(-100);
    }
    
    requestHistory.set(identifier, history);
  }

  private storeThreatEvent(identifier: string, result: ThreatDetectionResult): void {
    let events = threatEvents.get(identifier) || [];
    events.push(result);
    
    // Keep only last 50 threat events
    if (events.length > 50) {
      events = events.slice(-50);
    }
    
    threatEvents.set(identifier, events);
  }

  private getRecentRequests(identifier: string, seconds: number): RequestContext[] {
    const history = requestHistory.get(identifier) || [];
    const cutoff = new Date(Date.now() - seconds * 1000);
    return history.filter(req => req.timestamp >= cutoff);
  }

  private getLastRequest(identifier: string): RequestContext | undefined {
    const history = requestHistory.get(identifier) || [];
    return history[history.length - 1];
  }

  private getLastKnownLocation(identifier: string): (RequestContext['geolocation'] & { timestamp: Date }) | undefined {
    const history = requestHistory.get(identifier) || [];
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].geolocation) {
        return { ...history[i].geolocation!, timestamp: history[i].timestamp };
      }
    }
    return undefined;
  }

  private isCommonEndpoint(endpoint: string): boolean {
    const commonEndpoints = ['/api/auth/login', '/api/auth/refresh', '/api/user/profile', '/api/health'];
    return commonEndpoints.some(common => endpoint.startsWith(common));
  }

  private isWithinTypicalTimeRange(hour: number, typicalHours: number[]): boolean {
    if (typicalHours.length === 0) return true;
    
    // Check if within 2 hours of any typical time
    return typicalHours.some(typical => Math.abs(hour - typical) <= 2);
  }

  private isVeryUnusualTime(hour: number, typicalHours: number[]): boolean {
    if (typicalHours.length === 0) return false;
    
    // Check if more than 6 hours from any typical time
    return typicalHours.every(typical => Math.abs(hour - typical) > 6);
  }

  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Earth's radius in kilometers
    const dLat = this.deg2rad(lat2 - lat1);
    const dLon = this.deg2rad(lon2 - lon1);
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(this.deg2rad(lat1)) * Math.cos(this.deg2rad(lat2)) * 
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  }

  private deg2rad(deg: number): number {
    return deg * (Math.PI/180);
  }

  private detectSuspiciousHeaders(headers: Record<string, string>): string[] {
    const suspicious: string[] = [];
    
    // Check for automation tools
    const userAgent = headers['user-agent']?.toLowerCase() || '';
    const automationIndicators = ['curl', 'wget', 'python', 'bot', 'crawler', 'script'];
    if (automationIndicators.some(indicator => userAgent.includes(indicator))) {
      suspicious.push('automation_user_agent');
    }

    // Check for missing common headers
    if (!headers['accept-language']) suspicious.push('missing_accept_language');
    if (!headers['accept-encoding']) suspicious.push('missing_accept_encoding');

    // Check for suspicious X-headers
    Object.keys(headers).forEach(header => {
      if (header.toLowerCase().startsWith('x-') && 
          !['x-forwarded-for', 'x-real-ip', 'x-requested-with'].includes(header.toLowerCase())) {
        suspicious.push(`suspicious_x_header_${header}`);
      }
    });

    return suspicious;
  }
}

/**
 * Generate device fingerprint from request
 */
export function generateDeviceFingerprint(req: Request): string {
  const components = [
    req.get('User-Agent') || '',
    req.get('Accept-Language') || '',
    req.get('Accept-Encoding') || '',
    req.get('Accept') || '',
    req.connection?.remoteAddress || req.ip || ''
  ];

  return crypto
    .createHash('sha256')
    .update(components.join('|'))
    .digest('hex')
    .substring(0, 16);
}

/**
 * Create threat detection middleware
 */
export function createThreatDetectionMiddleware(
  config: Partial<ThreatDetectionConfig> = {}
) {
  const engine = new ThreatDetectionEngine(config);
  
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const startTime = Date.now();
      
      // Build request context
      const context: RequestContext = {
        ip: req.ip || req.connection?.remoteAddress || 'unknown',
        userAgent: req.get('User-Agent') || 'unknown',
        timestamp: new Date(),
        endpoint: req.path,
        method: req.method,
        sessionId: (req as any).sessionID,
        userId: (req as any).user?.id,
        deviceFingerprint: generateDeviceFingerprint(req),
        requestHeaders: req.headers as Record<string, string>,
        requestSize: parseInt(req.get('Content-Length') || '0', 10)
      };

      // Add geolocation if available (would typically come from IP geolocation service)
      // For demo purposes, we'll add mock geolocation
      const mockGeo = await getMockGeolocation(context.ip);
      if (mockGeo) {
        context.geolocation = mockGeo;
      }

      // Analyze threat
      const threatResult = await engine.analyzeThreat(context);
      
      // Add threat info to request
      (req as any).threatAnalysis = threatResult;
      
      // Record response time after request completes
      const originalSend = res.send;
      res.send = function(data) {
        context.responseTime = Date.now() - startTime;
        return originalSend.call(this, data);
      };

      // Handle threat response
      if (threatResult.threatLevel === 'critical') {
        logger.error('Critical threat detected', {
          ip: context.ip,
          userId: context.userId || 'unknown',
          threatLevel: threatResult.threatLevel,
          riskScore: threatResult.riskScore,
          anomalies: threatResult.anomalies
        });

        if (config.adaptiveResponse !== false) {
          res.status(403).json({
            error: 'Access Denied',
            message: 'Suspicious activity detected. Please contact support.',
            threatId: crypto.randomUUID()
          });
          return;
        }
      } else if (threatResult.threatLevel === 'high') {
        // Add additional security headers for high-risk requests
        res.setHeader('X-Threat-Level', 'high');
        res.setHeader('X-Additional-Verification-Required', 'true');
      }

      next();
    } catch (error) {
      logger.error('Threat detection middleware error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        path: req.path
      });
      next(); // Continue on error
    }
  };
}

/**
 * Mock geolocation service (replace with real service in production)
 */
async function getMockGeolocation(ip: string): Promise<RequestContext['geolocation'] | undefined> {
  // In production, use a service like MaxMind GeoIP or similar
  const mockLocations = [
    { country: 'US', city: 'New York', latitude: 40.7128, longitude: -74.0060 },
    { country: 'UK', city: 'London', latitude: 51.5074, longitude: -0.1278 },
    { country: 'DE', city: 'Berlin', latitude: 52.5200, longitude: 13.4050 }
  ];
  
  const hash = crypto.createHash('md5').update(ip).digest('hex');
  const index = parseInt(hash.substring(0, 2), 16) % mockLocations.length;
  
  return mockLocations[index];
}

/**
 * Get threat statistics
 */
export function getThreatStatistics(): {
  totalUsers: number;
  totalThreats: number;
  threatsByLevel: Record<string, number>;
  recentAnomalies: ThreatAnomaly[];
} {
  let totalThreats = 0;
  const threatsByLevel: Record<string, number> = {
    none: 0, low: 0, medium: 0, high: 0, critical: 0
  };
  const recentAnomalies: ThreatAnomaly[] = [];

  threatEvents.forEach(events => {
    events.forEach(event => {
      totalThreats++;
      threatsByLevel[event.threatLevel]++;
      
      // Collect recent anomalies (last 24 hours)
      if (Date.now() - event.detectionTimestamp.getTime() < 24 * 60 * 60 * 1000) {
        recentAnomalies.push(...event.anomalies);
      }
    });
  });

  return {
    totalUsers: userProfiles.size,
    totalThreats,
    threatsByLevel,
    recentAnomalies: recentAnomalies.slice(-20) // Last 20 anomalies
  };
}

/**
 * Reset threat detection data (for testing)
 */
export function resetThreatDetection(): void {
  userProfiles.clear();
  requestHistory.clear();
  threatEvents.clear();
  logger.info('Threat detection data cleared');
}
