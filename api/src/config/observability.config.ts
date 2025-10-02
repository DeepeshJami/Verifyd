/**
 * Configuration constants for observability thresholds
 */

export const OBSERVABILITY_CONFIG = {
  // Health check thresholds
  HEALTH_CACHE_TTL_MS: 5000, // 5 seconds
  DATABASE_SLOW_THRESHOLD_MS: 1000, // Database queries slower than 1s are degraded
  REDIS_SLOW_THRESHOLD_MS: 500, // Redis operations slower than 500ms are degraded
  
  // System resource thresholds
  CPU_DEGRADED_THRESHOLD: 80, // CPU usage % for degraded status
  CPU_UNHEALTHY_THRESHOLD: 90, // CPU usage % for unhealthy status
  MEMORY_DEGRADED_THRESHOLD: 80, // Memory usage % for degraded status
  MEMORY_UNHEALTHY_THRESHOLD: 90, // Memory usage % for unhealthy status
  
  // Worker queue thresholds
  QUEUE_BACKLOG_DEGRADED_THRESHOLD: 100, // Queue size for degraded status
  DLQ_DEGRADED_THRESHOLD: 10, // DLQ size for degraded status
  
  // DLQ scanning limits
  DLQ_SAMPLE_SIZE: 500, // Max items to sample from DLQ for analysis
  
  // Webhook monitoring
  WEBHOOK_TIMEOUT_MS: 30000, // 30 seconds timeout for webhook operations
  
  // Rate limiting
  METRICS_RATE_LIMIT_PER_MINUTE: 60, // Max requests per minute to /metrics
  STATUS_RATE_LIMIT_PER_MINUTE: 120, // Max requests per minute to /status
  
  // Log redaction
  SENSITIVE_FIELDS: [
    'password',
    'secret',
    'token',
    'authorization',
    'x-api-key',
    'webhook-secret'
  ] as readonly string[]
} as const;

export type ObservabilityConfig = typeof OBSERVABILITY_CONFIG;
