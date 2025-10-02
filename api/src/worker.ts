#!/usr/bin/env node

/**
 * Verifyd Background Worker
 * 
 * Separate process for handling background tasks:
 * - Process pending identity/address changes (every 5 minutes)
 * - Retry failed webhook deliveries (every 15 minutes)
 * - Process expired verifications
 * 
 * This worker runs independently of the main API server.
 */

import dotenv from 'dotenv';
import { prisma } from './utils/prisma';
import { ensureRedis, redis } from './utils/redis';
import { processPendingChanges, retryFailedWebhooks } from './utils/cron';

// Load environment variables
dotenv.config();

class VerifydWorker {
  private isShuttingDown = false;
  private pendingChangesInterval?: NodeJS.Timeout;
  private webhookRetryInterval?: NodeJS.Timeout;

  async start() {
    console.log('🔄 Starting Verifyd Background Worker...');
    console.log(`📅 Timestamp: ${new Date().toISOString()}`);
    console.log(`🏷️  Process ID: ${process.pid}`);
    console.log(`🗄️  Database: ${process.env.DATABASE_URL ? 'Connected' : 'Not configured'}`);
    console.log(`🔴 Redis: ${process.env.REDIS_URL ? 'Connected' : 'Not configured'}`);

    try {
      // Initialize database and Redis connections
      await this.initializeConnections();

      // Start background job intervals
      this.startPendingChangesProcessor();
      this.startWebhookRetryProcessor();

      // Setup graceful shutdown handlers
      this.setupShutdownHandlers();

      console.log('✅ Verifyd Background Worker started successfully');
      console.log('🔄 Background jobs are now running...');

    } catch (error) {
      console.error('❌ Failed to start background worker:', error);
      process.exit(1);
    }
  }

  private async initializeConnections() {
    console.log('🔗 Initializing connections...');
    
    try {
      // Test database connection
      await prisma.$connect();
      console.log('✅ Database connection established');

      // Test Redis connection
      await ensureRedis();
      console.log('✅ Redis connection established');

    } catch (error) {
      console.error('❌ Connection initialization failed:', error);
      throw error;
    }
  }

  private startPendingChangesProcessor() {
    // Allow interval override via env var (milliseconds). Default 5 minutes.
    const DEFAULT_INTERVAL = 5 * 60 * 1000;
    const configured = process.env.PENDING_CHANGES_INTERVAL_MS;
    let intervalMs = DEFAULT_INTERVAL;
    
    if (configured) {
      const parsed = parseInt(configured, 10);
      if (!Number.isNaN(parsed) && parsed > 0 && parsed < 24 * 60 * 60 * 1000) {
        intervalMs = parsed;
      } else {
        console.warn('⚠️  Invalid PENDING_CHANGES_INTERVAL_MS value; using default');
      }
    }

    console.log(`⏰ Starting pending changes processor (every ${intervalMs / 60000} minutes)`);

    // Run immediately on startup
    this.processPendingChangesWithErrorHandling();

    // Then run on interval
    this.pendingChangesInterval = setInterval(async () => {
      if (!this.isShuttingDown) {
        await this.processPendingChangesWithErrorHandling();
      }
    }, intervalMs);
  }

  private startWebhookRetryProcessor() {
    // Allow interval override via env var (milliseconds). Default 15 minutes.
    const DEFAULT_WEBHOOK_RETRY_INTERVAL = 15 * 60 * 1000;
    const configured = process.env.WEBHOOK_RETRY_INTERVAL_MS;
    let retryIntervalMs = DEFAULT_WEBHOOK_RETRY_INTERVAL;
    if (configured) {
      const parsed = parseInt(configured, 10);
      if (!Number.isNaN(parsed) && parsed > 0 && parsed < 24 * 60 * 60 * 1000) {
        retryIntervalMs = parsed;
      } else {
        console.warn('⚠️  Invalid WEBHOOK_RETRY_INTERVAL_MS value; using default');
      }
    }

    if (retryIntervalMs >= 60000) {
      console.log(`📡 Starting webhook retry processor (every ${retryIntervalMs / 60000} minutes)`);
    } else {
      console.log(`📡 Starting webhook retry processor (every ${retryIntervalMs / 1000}s)`);
    }

    // Run immediately on startup
    this.retryFailedWebhooksWithErrorHandling();

    // Then run on interval
  this.webhookRetryInterval = setInterval(async () => {
      if (!this.isShuttingDown) {
        await this.retryFailedWebhooksWithErrorHandling();
      }
  }, retryIntervalMs);
  }

  private async processPendingChangesWithErrorHandling() {
    try {
      console.log(`🔄 [${new Date().toISOString()}] Processing pending changes...`);
      const results = await processPendingChanges();
      
      if (results.total > 0) {
        console.log(`✅ Processed ${results.total} total changes:`);
        console.log(`   - Identity changes: ${results.identity.length}`);
        console.log(`   - Address changes: ${results.address.length}`);
        console.log(`   - Expired verifications: ${results.expired.expiredCount}`);
      } else {
        console.log(`💤 No pending changes to process`);
      }
    } catch (error) {
      console.error('❌ Error in pending changes processor:', error);
      // Continue running despite errors
    }
  }

  private async retryFailedWebhooksWithErrorHandling() {
    try {
      console.log(`📡 [${new Date().toISOString()}] Retrying failed webhooks...`);
      await retryFailedWebhooks();
      console.log(`✅ Webhook retry processing completed`);
    } catch (error) {
      console.error('❌ Error in webhook retry processor:', error);
      // Continue running despite errors
    }
  }

  private setupShutdownHandlers() {
    const shutdown = async (signal: string) => {
      console.log(`\n🛑 Received ${signal}. Gracefully shutting down worker...`);
      this.isShuttingDown = true;

      // Clear intervals
      if (this.pendingChangesInterval) {
        clearInterval(this.pendingChangesInterval);
        console.log('⏹️  Stopped pending changes processor');
      }

      if (this.webhookRetryInterval) {
        clearInterval(this.webhookRetryInterval);
        console.log('⏹️  Stopped webhook retry processor');
      }

      // Close database & Redis connections
      try {
        await prisma.$disconnect();
        console.log('✅ Database connection closed');
      } catch (error) {
        console.error('❌ Error closing database:', error);
      }

      try {
        if (redis.isOpen) {
          await redis.quit();
          console.log('✅ Redis connection closed');
        }
      } catch (error) {
        console.error('❌ Error closing Redis:', error);
      }

      console.log('👋 Verifyd Background Worker stopped');
      process.exit(0);
    };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGUSR2', () => shutdown('SIGUSR2')); // nodemon restart
  }
}

// Start the worker if this file is run directly
if (require.main === module) {
  const worker = new VerifydWorker();
  worker.start().catch((error) => {
    console.error('❌ Worker startup failed:', error);
    process.exit(1);
  });
}

export default VerifydWorker;
