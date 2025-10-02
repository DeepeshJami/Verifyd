import { IdentityService } from '../services/identity.service';
import { AddressService } from '../services/address.service';
import { VerificationService } from '../services/verification.service';
import { WebhookService } from '../services/webhook.service';

/**
 * Retry failed webhook deliveries
 * This should be called periodically (e.g., every 15 minutes)
 */
export async function retryFailedWebhooks() {
  console.log('Starting webhook retry processing...');
  
  try {
    await WebhookService.retryFailed();
    console.log('Webhook retry processing completed');
  } catch (error) {
    console.error('Error processing webhook retries:', error);
    throw error;
  }
}

/**
 * Process pending changes that are now effective
 * This should be called periodically (e.g., every 5 minutes)
 */
export async function processPendingChanges() {
  console.log('Starting pending changes processing...');
  
  try {
    // Process pending identity changes
    const identityResults = await IdentityService.processPendingChanges();
    console.log(`Processed ${identityResults.length} pending identity changes`);

    // Process pending address changes
    const addressResults = await AddressService.processPendingChanges();
    console.log(`Processed ${addressResults.length} pending address changes`);

    // Process expired verifications
    const expiredResults = await VerificationService.processExpired();
    console.log(`Processed ${expiredResults.expiredCount} expired verifications`);

    const totalProcessed = identityResults.length + addressResults.length;
    
    if (totalProcessed > 0) {
      console.log(`Successfully processed ${totalProcessed} pending changes`);
    }

    return {
      identity: identityResults,
      address: addressResults,
      expired: expiredResults,
      total: totalProcessed,
    };
  } catch (error) {
    console.error('Error processing pending changes:', error);
    throw error;
  }
}

/**
 * Initialize cron jobs for background processing
 */
export function initCronJobs() {
  console.log('Initializing cron jobs...');
  
  // Allow interval override via env var (milliseconds). Default 5 minutes.
  const DEFAULT_INTERVAL = 5 * 60 * 1000;
  const configured = process.env.PENDING_CHANGES_INTERVAL_MS;
  let intervalMs = DEFAULT_INTERVAL;
  if (configured) {
    const parsed = parseInt(configured, 10);
    if (!Number.isNaN(parsed) && parsed > 0 && parsed < 24 * 60 * 60 * 1000) {
      intervalMs = parsed;
    } else {
      console.warn('Invalid PENDING_CHANGES_INTERVAL_MS value; using default');
    }
  }

  // Pending changes processor
  setInterval(async () => {
    try {
      await processPendingChanges();
    } catch (error) {
      console.error('Cron job error (pending changes):', error);
    }
  }, intervalMs);

  // Webhook retry processor (every 15 minutes)
  const WEBHOOK_RETRY_INTERVAL = 15 * 60 * 1000; // 15 minutes
  setInterval(async () => {
    try {
      await retryFailedWebhooks();
    } catch (error) {
      console.error('Cron job error (webhook retries):', error);
    }
  }, WEBHOOK_RETRY_INTERVAL);

  console.log(`Cron jobs initialized:`);
  console.log(`  - Pending changes processor: every ${intervalMs}ms`);
  console.log(`  - Webhook retry processor: every ${WEBHOOK_RETRY_INTERVAL}ms`);
}

/**
 * Manual trigger for processing pending changes (useful for testing)
 */
export async function triggerPendingChangesProcessing() {
  return processPendingChanges();
}
