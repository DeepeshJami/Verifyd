/**
 * Status and Health Check Routes
 * 
 * Provides health monitoring endpoints for:
 * - Load balancer health checks (/health)
 * - Detailed system status (/status)
 * - Metrics endpoint for monitoring systems (/metrics)
 */

import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import HealthService from '../services/health.service';
import { logger } from '../utils/logger';

/**
 * Simple auth middleware for internal endpoints
 */
function requireInternalAuth(req: Request, res: Response, next: any) {
  const authHeader = req.headers.authorization;
  const internalToken = process.env.INTERNAL_API_TOKEN;
  
  // Allow access if no token is configured (development)
  if (!internalToken) {
    return next();
  }
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization required' });
  }
  
  const token = authHeader.substring(7);
  if (token !== internalToken) {
    return res.status(403).json({ error: 'Invalid token' });
  }
  
  next();
}

export function createStatusRoutes(prisma: PrismaClient, redis: any): Router {
  const router = Router();
  const healthService = new HealthService(prisma, redis);

  /**
   * Basic health check endpoint
   * Fast response for load balancers and uptime monitoring
   */
  router.get('/health', async (_req: Request, res: Response) => {
    try {
      const health = await healthService.getBasicHealth();
      
      const statusCode = health.status === 'healthy' ? 200 : 503;
      res.status(statusCode).json(health);
    } catch (error) {
      logger.error('Health check failed', { error: (error as Error).message });
      res.status(503).json({
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: 'Health check failed'
      });
    }
  });

  /**
   * Detailed status endpoint (protected)
   * Comprehensive system health information
   */
  router.get('/status', requireInternalAuth, async (_req: Request, res: Response) => {
    try {
      const status = await healthService.getDetailedHealth();
      
      const statusCode = status.status === 'healthy' ? 200 : 
                        status.status === 'degraded' ? 200 : 503;
      
      res.status(statusCode).json(status);
    } catch (error) {
      logger.error('Status check failed', { error: (error as Error).message });
      res.status(503).json({
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: 'Status check failed'
      });
    }
  });

  /**
   * Metrics endpoint for monitoring systems (protected, Prometheus format)
   */
  router.get('/metrics', requireInternalAuth, async (_req: Request, res: Response) => {
    try {
      const status = await healthService.getDetailedHealth();
      
      // Convert to Prometheus format
      const metrics = convertToPrometheusFormat(status);
      
      res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(metrics);
    } catch (error) {
      logger.error('Metrics collection failed', { error: (error as Error).message });
      res.status(500).send('# Metrics collection failed\n');
    }
  });

  /**
   * Readiness probe (for Kubernetes)
   */
  router.get('/ready', async (_req: Request, res: Response) => {
    try {
      const health = await healthService.getBasicHealth();
      
      if (health.status === 'healthy') {
        res.status(200).json({ ready: true });
      } else {
        res.status(503).json({ ready: false, reason: 'System not healthy' });
      }
    } catch (error) {
      res.status(503).json({ ready: false, reason: 'Health check failed' });
    }
  });

  /**
   * Liveness probe (for Kubernetes)
   */
  router.get('/live', (_req: Request, res: Response) => {
    // Simple liveness check - if the process is running, it's alive
    res.status(200).json({ alive: true, timestamp: new Date().toISOString() });
  });

  return router;
}

/**
 * Convert health status to Prometheus metrics format
 */
function convertToPrometheusFormat(status: any): string {
  const metrics: string[] = [];
  
  // Add help and type headers
  metrics.push('# HELP verifyd_up Whether the service is up');
  metrics.push('# TYPE verifyd_up gauge');
  metrics.push(`verifyd_up{status="${status.status}"} ${status.status === 'healthy' ? 1 : 0}`);
  
  // Uptime
  metrics.push('# HELP verifyd_uptime_seconds Service uptime in seconds');
  metrics.push('# TYPE verifyd_uptime_seconds counter');
  metrics.push(`verifyd_uptime_seconds ${Math.floor(status.uptime / 1000)}`);
  
  // Component health
  Object.entries(status.components).forEach(([component, health]: [string, any]) => {
    metrics.push(`# HELP verifyd_component_health Component health status (1=healthy, 0.5=degraded, 0=unhealthy)`);
    metrics.push(`# TYPE verifyd_component_health gauge`);
    
    const healthValue = health.status === 'healthy' ? 1 : 
                       health.status === 'degraded' ? 0.5 : 0;
    metrics.push(`verifyd_component_health{component="${component}"} ${healthValue}`);
    
    if (health.responseTime !== undefined) {
      metrics.push(`# HELP verifyd_component_response_time_ms Component response time in milliseconds`);
      metrics.push(`# TYPE verifyd_component_response_time_ms gauge`);
      metrics.push(`verifyd_component_response_time_ms{component="${component}"} ${health.responseTime}`);
    }
  });
  
  // System metrics
  if (status.components.system) {
    const system = status.components.system;
    
    if (system.cpu) {
      metrics.push('# HELP verifyd_cpu_usage_percent CPU usage percentage');
      metrics.push('# TYPE verifyd_cpu_usage_percent gauge');
      metrics.push(`verifyd_cpu_usage_percent ${system.cpu.usage}`);
    }
    
    if (system.memory) {
      metrics.push('# HELP verifyd_memory_usage_bytes Memory usage in bytes');
      metrics.push('# TYPE verifyd_memory_usage_bytes gauge');
      metrics.push(`verifyd_memory_usage_bytes ${system.memory.used}`);
      
      metrics.push('# HELP verifyd_memory_total_bytes Total memory in bytes');
      metrics.push('# TYPE verifyd_memory_total_bytes gauge');
      metrics.push(`verifyd_memory_total_bytes ${system.memory.total}`);
      
      metrics.push('# HELP verifyd_memory_usage_percent Memory usage percentage');
      metrics.push('# TYPE verifyd_memory_usage_percent gauge');
      metrics.push(`verifyd_memory_usage_percent ${system.memory.percentage}`);
    }
  }
  
  // Worker queue metrics
  if (status.components.workers?.details?.queues) {
    const queues = status.components.workers.details.queues;
    
    Object.entries(queues).forEach(([queueName, size]: [string, any]) => {
      if (typeof size === 'number') {
        metrics.push(`# HELP verifyd_queue_size Number of items in queue`);
        metrics.push(`# TYPE verifyd_queue_size gauge`);
        metrics.push(`verifyd_queue_size{queue="${queueName}"} ${size}`);
      }
    });
  }
  
  return metrics.join('\n') + '\n';
}

export default createStatusRoutes;
