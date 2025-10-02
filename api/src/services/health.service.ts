/**
 * Health Check and Status Service
 * 
 * Provides comprehensive health monitoring for all system components:
 * - Database connectivity and performance
 * - Redis connectivity and performance  
 * - Worker process health
 * - System resource usage
 * - Build information and uptime
 */

import { PrismaClient } from '@prisma/client';
import os from 'os';
import { performance } from 'perf_hooks';
import { OBSERVABILITY_CONFIG } from '../config/observability.config';

interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  version: string;
  buildSha: string | undefined;
  environment: string;
  components: {
    database: ComponentHealth;
    redis: ComponentHealth;
    workers: ComponentHealth;
    system: SystemHealth;
  };
}

interface ComponentHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  responseTime: number;
  lastChecked: string;
  details?: any;
  error?: string;
}

interface SystemHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  cpu: {
    usage: number;
    loadAverage: number[];
  };
  memory: {
    used: number;
    total: number;
    percentage: number;
  };
  disk?: {
    used: number;
    total: number;
    percentage: number;
  };
}

export class HealthService {
  private prisma: PrismaClient;
  private redis: any; // Redis client - using any to avoid import issues
  private startTime: number;
  private cachedHealthStatus: HealthStatus | null = null;
  private lastHealthCheck: number = 0;
  private readonly CACHE_TTL_MS = OBSERVABILITY_CONFIG.HEALTH_CACHE_TTL_MS;

  constructor(prisma: PrismaClient, redis: any) {
    this.prisma = prisma;
    this.redis = redis;
    this.startTime = Date.now();
  }

  /**
   * Get basic health status (fast, suitable for load balancer checks)
   */
  async getBasicHealth(): Promise<{ status: string; timestamp: string }> {
    try {
      // Quick checks for core services
      const [dbCheck, redisCheck] = await Promise.allSettled([
        this.checkDatabaseBasic(),
        this.checkRedisBasic()
      ]);

      const isHealthy = dbCheck.status === 'fulfilled' && redisCheck.status === 'fulfilled';

      return {
        status: isHealthy ? 'healthy' : 'unhealthy',
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Get comprehensive system health status with caching
   */
  async getDetailedHealth(): Promise<HealthStatus> {
    const now = Date.now();
    
    // Return cached result if still valid
    if (this.cachedHealthStatus && (now - this.lastHealthCheck) < this.CACHE_TTL_MS) {
      return this.cachedHealthStatus;
    }
    
    const timestamp = new Date().toISOString();
    
    const [
      databaseHealth,
      redisHealth,
      workersHealth,
      systemHealth
    ] = await Promise.allSettled([
      this.checkDatabaseHealth(),
      this.checkRedisHealth(), 
      this.checkWorkersHealth(),
      this.checkSystemHealth()
    ]);

    const components = {
      database: this.getComponentResult(databaseHealth),
      redis: this.getComponentResult(redisHealth),
      workers: this.getComponentResult(workersHealth),
      system: this.getComponentResult(systemHealth) as unknown as SystemHealth
    };

    // Determine overall status
    const componentStatuses = Object.values(components).map(c => c.status);
    const overallStatus = this.determineOverallStatus(componentStatuses);

    const healthStatus: HealthStatus = {
      status: overallStatus,
      timestamp,
      uptime: Date.now() - this.startTime,
      version: process.env.npm_package_version || '1.0.0',
      buildSha: process.env.BUILD_SHA || process.env.COMMIT_SHA,
      environment: process.env.NODE_ENV || 'development',
      components
    };
    
    // Cache the result
    this.cachedHealthStatus = healthStatus;
    this.lastHealthCheck = now;
    
    return healthStatus;
  }

  /**
   * Check database connectivity and performance
   */
  private async checkDatabaseHealth(): Promise<ComponentHealth> {
    const startTime = performance.now();
    
    try {
      // Test basic connectivity
      await this.prisma.$queryRaw`SELECT 1`;
      
      // Test more complex query with timing
      const [identityCount, partnerCount] = await Promise.all([
        this.prisma.identity.count(),
        this.prisma.partner.count()
      ]);

      const responseTime = performance.now() - startTime;

      // Check for slow response times using config threshold
      const status = responseTime > OBSERVABILITY_CONFIG.DATABASE_SLOW_THRESHOLD_MS ? 'degraded' : 'healthy';

      return {
        status,
        responseTime: Math.round(responseTime),
        lastChecked: new Date().toISOString(),
        details: {
          identityCount,
          partnerCount,
          connectionStatus: 'connected'
        }
      };
    } catch (error: any) {
      return {
        status: 'unhealthy',
        responseTime: performance.now() - startTime,
        lastChecked: new Date().toISOString(),
        error: error.message,
        details: {
          connectionStatus: 'disconnected'
        }
      };
    }
  }

  /**
   * Basic database check (fast)
   */
  private async checkDatabaseBasic(): Promise<void> {
    await this.prisma.$queryRaw`SELECT 1`;
  }

  /**
   * Check Redis connectivity and performance
   */
  private async checkRedisHealth(): Promise<ComponentHealth> {
    const startTime = performance.now();
    
    try {
      // Test basic connectivity
      const pingResult = await this.redis.ping();
      if (pingResult !== 'PONG') {
        throw new Error('Redis ping failed');
      }

      // Test read/write operations
      const testKey = `health-check:${Date.now()}`;
      await this.redis.set(testKey, 'test', 'EX', 10);
      const testValue = await this.redis.get(testKey);
      await this.redis.del(testKey);

      if (testValue !== 'test') {
        throw new Error('Redis read/write test failed');
      }

      const responseTime = performance.now() - startTime;
      
      // Get Redis info
      const info = await this.redis.info();
      const memoryInfo = this.parseRedisMemoryInfo(info);

      const status = responseTime > OBSERVABILITY_CONFIG.REDIS_SLOW_THRESHOLD_MS ? 'degraded' : 'healthy';

      return {
        status,
        responseTime: Math.round(responseTime),
        lastChecked: new Date().toISOString(),
        details: {
          connectionStatus: 'connected',
          memory: memoryInfo,
          operations: {
            ping: 'success',
            readWrite: 'success'
          }
        }
      };
    } catch (error: any) {
      return {
        status: 'unhealthy',
        responseTime: performance.now() - startTime,
        lastChecked: new Date().toISOString(),
        error: error.message,
        details: {
          connectionStatus: 'disconnected'
        }
      };
    }
  }

  /**
   * Basic Redis check (fast)
   */
  private async checkRedisBasic(): Promise<void> {
    const result = await this.redis.ping();
    if (result !== 'PONG') {
      throw new Error('Redis ping failed');
    }
  }

  /**
   * Check worker process health
   */
  private async checkWorkersHealth(): Promise<ComponentHealth> {
    const startTime = performance.now();
    
    try {
      // Check if worker queues are accessible
      const queueChecks = await Promise.allSettled([
        this.redis.llen('queue:webhook-delivery'),
        this.redis.llen('queue:webhook-retry'),
        this.redis.llen('queue:webhook-dlq')
      ]);

      const [webhookQueue, retryQueue, dlqQueue] = queueChecks.map(result => 
        result.status === 'fulfilled' ? result.value : -1
      );

      // Check for backed up queues (potential worker issues) using config thresholds
      const totalBacklog = webhookQueue + retryQueue;
      const isDegraded = totalBacklog > OBSERVABILITY_CONFIG.QUEUE_BACKLOG_DEGRADED_THRESHOLD || 
                        dlqQueue > OBSERVABILITY_CONFIG.DLQ_DEGRADED_THRESHOLD;

      const responseTime = performance.now() - startTime;

      return {
        status: isDegraded ? 'degraded' : 'healthy',
        responseTime: Math.round(responseTime),
        lastChecked: new Date().toISOString(),
        details: {
          queues: {
            webhookDelivery: webhookQueue,
            webhookRetry: retryQueue,
            deadLetterQueue: dlqQueue,
            totalBacklog
          },
          workers: {
            // Note: In production, you might check actual worker processes
            // For now, we infer health from queue state
            status: 'running' // Would check actual worker pids/health in production
          }
        }
      };
    } catch (error: any) {
      return {
        status: 'unhealthy',
        responseTime: performance.now() - startTime,
        lastChecked: new Date().toISOString(),
        error: error.message
      };
    }
  }

  /**
   * Check system resource health
   */
  private async checkSystemHealth(): Promise<SystemHealth> {
    try {
      const cpus = os.cpus();
      const totalMemory = os.totalmem();
      const freeMemory = os.freemem();
      const usedMemory = totalMemory - freeMemory;
      const memoryPercentage = (usedMemory / totalMemory) * 100;
      
      const loadAverage = os.loadavg();
      const cpuUsage = loadAverage[0] / cpus.length * 100; // Rough CPU usage estimate

      // Determine system health based on resource usage using config thresholds
      let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
      
      if (memoryPercentage > OBSERVABILITY_CONFIG.MEMORY_UNHEALTHY_THRESHOLD || 
          cpuUsage > OBSERVABILITY_CONFIG.CPU_UNHEALTHY_THRESHOLD) {
        status = 'unhealthy';
      } else if (memoryPercentage > OBSERVABILITY_CONFIG.MEMORY_DEGRADED_THRESHOLD || 
                 cpuUsage > OBSERVABILITY_CONFIG.CPU_DEGRADED_THRESHOLD) {
        status = 'degraded';
      }

      return {
        status,
        cpu: {
          usage: Math.round(cpuUsage * 100) / 100,
          loadAverage: loadAverage.map(avg => Math.round(avg * 100) / 100)
        },
        memory: {
          used: usedMemory,
          total: totalMemory,
          percentage: Math.round(memoryPercentage * 100) / 100
        }
      };
    } catch (error: any) {
      return {
        status: 'unhealthy',
        cpu: { usage: 0, loadAverage: [0, 0, 0] },
        memory: { used: 0, total: 0, percentage: 0 }
      };
    }
  }

  /**
   * Parse Redis memory information from INFO command
   */
  private parseRedisMemoryInfo(info: string): any {
    const lines = info.split('\r\n');
    const memory: any = {};
    
    for (const line of lines) {
      if (line.startsWith('used_memory:')) {
        memory.used = parseInt(line.split(':')[1]);
      } else if (line.startsWith('used_memory_human:')) {
        memory.usedHuman = line.split(':')[1];
      } else if (line.startsWith('maxmemory:')) {
        memory.max = parseInt(line.split(':')[1]);
      }
    }
    
    return memory;
  }

  /**
   * Extract component result from Promise.allSettled result
   */
  private getComponentResult(result: PromiseSettledResult<any>): ComponentHealth {
    if (result.status === 'fulfilled') {
      return result.value;
    } else {
      return {
        status: 'unhealthy',
        responseTime: 0,
        lastChecked: new Date().toISOString(),
        error: result.reason?.message || 'Unknown error'
      };
    }
  }

  /**
   * Determine overall system status from component statuses
   */
  private determineOverallStatus(statuses: string[]): 'healthy' | 'degraded' | 'unhealthy' {
    if (statuses.includes('unhealthy')) {
      return 'unhealthy';
    } else if (statuses.includes('degraded')) {
      return 'degraded';
    } else {
      return 'healthy';
    }
  }
}

export default HealthService;
