/**
 * Structured Logging Utility
 * 
 * Provides centralized logging with:
 * - Request correlation IDs
 * - Structured JSON output
 * - Different log levels
 * - Context preservation
 * - Performance monitoring
 */

interface LogContext {
  requestId?: string;
  userId?: string;
  partnerId?: string;
  identityId?: string;
  operation?: string;
  duration?: number;
  [key: string]: any;
}

interface LogEntry {
  timestamp: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  context: LogContext;
  environment: string;
  service: string;
  version: string;
}

class Logger {
  private service: string;
  private version: string;
  private environment: string;

  constructor() {
    this.service = 'verifyd-api';
    this.version = process.env.npm_package_version || '1.0.0';
    this.environment = process.env.NODE_ENV || 'development';
  }

  /**
   * Log debug information
   */
  debug(message: string, context: LogContext = {}): void {
    this.log('debug', message, context);
  }

  /**
   * Log general information
   */
  info(message: string, context: LogContext = {}): void {
    this.log('info', message, context);
  }

  /**
   * Log warnings
   */
  warn(message: string, context: LogContext = {}): void {
    this.log('warn', message, context);
  }

  /**
   * Log errors with stack traces
   */
  error(message: string, context: LogContext = {}): void {
    // Extract error details if context contains error object
    let errorContext = { ...context };
    if (context.error && typeof context.error === 'object' && 'stack' in context.error) {
      errorContext = {
        ...context,
        error: context.error.message || String(context.error),
        stack: context.error.stack
      };
    }
    
    this.log('error', message, errorContext);
  }

  /**
   * Log API requests
   */
  request(method: string, path: string, context: LogContext = {}): void {
    this.info(`${method} ${path}`, {
      ...context,
      operation: 'http_request',
      httpMethod: method,
      httpPath: path
    });
  }

  /**
   * Log API responses
   */
  response(method: string, path: string, statusCode: number, duration: number, context: LogContext = {}): void {
    const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';
    
    this[level](`${method} ${path} ${statusCode}`, {
      ...context,
      operation: 'http_response',
      httpMethod: method,
      httpPath: path,
      httpStatusCode: statusCode,
      duration
    });
  }

  /**
   * Log database operations
   */
  database(operation: string, table: string, duration: number, context: LogContext = {}): void {
    const level = duration > 1000 ? 'warn' : 'debug';
    
    this[level](`Database ${operation} on ${table}`, {
      ...context,
      operation: 'database',
      dbOperation: operation,
      dbTable: table,
      duration
    });
  }

  /**
   * Log webhook operations
   */
  webhook(event: string, partnerId: string, status: 'sent' | 'retry' | 'failed' | 'dlq', context: LogContext = {}): void {
    const level = status === 'failed' || status === 'dlq' ? 'error' : 'info';
    
    this[level](`Webhook ${event} ${status}`, {
      ...context,
      operation: 'webhook',
      webhookEvent: event,
      webhookStatus: status,
      partnerId
    });
  }

  /**
   * Log worker operations
   */
  worker(jobType: string, status: 'started' | 'completed' | 'failed', duration?: number, context: LogContext = {}): void {
    const level = status === 'failed' ? 'error' : 'info';
    
    const workerContext = {
      ...context,
      operation: 'worker',
      workerJobType: jobType,
      workerStatus: status,
      ...(duration !== undefined && { duration })
    };
    
    this[level](`Worker ${jobType} ${status}`, workerContext);
  }

  /**
   * Log audit events
   */
  audit(action: string, resource: string, actor: string, context: LogContext = {}): void {
    this.info(`Audit: ${actor} ${action} ${resource}`, {
      ...context,
      operation: 'audit',
      auditAction: action,
      auditResource: resource,
      auditActor: actor
    });
  }

  /**
   * Core logging method
   */
  private log(level: 'debug' | 'info' | 'warn' | 'error', message: string, context: LogContext): void {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      context,
      environment: this.environment,
      service: this.service,
      version: this.version
    };

    // In development, pretty print. In production, JSON
    if (this.environment === 'development') {
      this.prettyPrint(entry);
    } else {
      console.log(JSON.stringify(entry));
    }
  }

  /**
   * Pretty print logs for development
   */
  private prettyPrint(entry: LogEntry): void {
    const colors = {
      debug: '\x1b[36m', // cyan
      info: '\x1b[32m',  // green
      warn: '\x1b[33m',  // yellow
      error: '\x1b[31m'  // red
    };
    
    const reset = '\x1b[0m';
    const color = colors[entry.level];
    
    const timestamp = entry.timestamp.split('T')[1].split('.')[0];
    const contextStr = Object.keys(entry.context).length > 0 
      ? ` ${JSON.stringify(entry.context, null, 2)}` 
      : '';
    
    console.log(`${color}[${timestamp}] ${entry.level.toUpperCase()}${reset} ${entry.message}${contextStr}`);
  }
}

// Create singleton logger instance
export const logger = new Logger();

/**
 * Generate correlation ID for request tracking
 */
export function generateCorrelationId(): string {
  return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Express middleware to add request correlation ID and logging
 */
export function requestLoggingMiddleware() {
  return (req: any, res: any, next: any) => {
    const startTime = Date.now();
    const correlationId = req.headers['x-correlation-id'] || generateCorrelationId();
    
    // Add correlation ID to request
    req.correlationId = correlationId;
    
    // Add correlation ID to response headers
    res.set('X-Correlation-ID', correlationId);
    
    // Log request
    logger.request(req.method, req.path, {
      requestId: correlationId,
      userAgent: req.headers['user-agent'],
      ip: req.ip,
      query: req.query
    });
    
    // Override res.end to log response
    const originalEnd = res.end;
    res.end = function(chunk?: any, encoding?: any) {
      const duration = Date.now() - startTime;
      
      logger.response(req.method, req.path, res.statusCode, duration, {
        requestId: correlationId,
        responseSize: res.get('content-length') || 0
      });
      
      originalEnd.call(this, chunk, encoding);
    };
    
    next();
  };
}

/**
 * Performance monitoring wrapper
 */
export function withPerformanceLogging<T extends (...args: any[]) => any>(
  operation: string,
  fn: T,
  context: LogContext = {}
): T {
  return ((...args: any[]) => {
    const startTime = Date.now();
    const correlationId = context.requestId || generateCorrelationId();
    
    logger.debug(`Starting ${operation}`, { 
      ...context, 
      requestId: correlationId,
      operation: 'performance_start'
    });
    
    try {
      const result = fn(...args);
      
      // Handle promises
      if (result && typeof result.then === 'function') {
        return result
          .then((value: any) => {
            const duration = Date.now() - startTime;
            logger.debug(`Completed ${operation}`, { 
              ...context, 
              requestId: correlationId,
              operation: 'performance_end',
              duration,
              status: 'success'
            });
            return value;
          })
          .catch((error: any) => {
            const duration = Date.now() - startTime;
            logger.error(`Failed ${operation}`, { 
              ...context, 
              requestId: correlationId,
              operation: 'performance_end',
              duration,
              status: 'error',
              error: error.message
            });
            throw error;
          });
      } else {
        const duration = Date.now() - startTime;
        logger.debug(`Completed ${operation}`, { 
          ...context, 
          requestId: correlationId,
          operation: 'performance_end',
          duration,
          status: 'success'
        });
        return result;
      }
    } catch (error: any) {
      const duration = Date.now() - startTime;
      logger.error(`Failed ${operation}`, { 
        ...context, 
        requestId: correlationId,
        operation: 'performance_end',
        duration,
        status: 'error',
        error: error.message
      });
      throw error;
    }
  }) as T;
}

export default logger;
