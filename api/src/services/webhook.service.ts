import crypto from 'crypto';
import { prisma } from '../utils/prisma';

export interface WebhookEvent {
  eventId: string;
  eventType: string;
  payload: any;
  partnerId: string;
  url: string;
}

export interface WebhookResult {
  success: boolean;
  status?: number;
  responseBody?: string;
  error?: string;
}

export class WebhookService {
  
  /**
   * Create HMAC signature for webhook
   * Uses per-partner secret derivation: WEBHOOK_SECRET + apiKeyPrefix
   */
  static sign(payload: string, timestamp: string, apiKeyPrefix: string): string {
    const baseSecret = process.env.WEBHOOK_SECRET || 'dev-webhook-secret';
    const perPartnerSecret = baseSecret + apiKeyPrefix;
    
    const message = `${timestamp}.${payload}`;
    return crypto
      .createHmac('sha256', perPartnerSecret)
      .update(message, 'utf8')
      .digest('hex');
  }

  /**
   * Verify webhook signature (for partner verification)
   */
  static verify(payload: string, timestamp: string, signature: string, apiKeyPrefix: string): boolean {
    const expectedSignature = this.sign(payload, timestamp, apiKeyPrefix);
    
    // Ensure both signatures are the same length for timing-safe comparison
    if (signature.length !== expectedSignature.length) {
      return false;
    }
    
    return crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(expectedSignature, 'hex')
    );
  }

  /**
   * Dispatch webhook event to partner
   */
  static async dispatch(event: WebhookEvent): Promise<WebhookResult> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payloadString = JSON.stringify(event.payload);
    
    // Get partner to access apiKeyPrefix for signature
    const partner = await prisma.partner.findUnique({
      where: { id: event.partnerId }
    });

    if (!partner) {
      throw new Error(`Partner not found: ${event.partnerId}`);
    }

    const signature = this.sign(payloadString, timestamp, partner.apiKeyPrefix);

    const headers = {
      'Content-Type': 'application/json',
      'x-vfy-signature': signature,
      'x-vfy-timestamp': timestamp,
      'x-vfy-event-id': event.eventId,
      'x-vfy-event-type': event.eventType
    };

    // Create webhook log entry
    const webhookLog = await prisma.webhookLog.create({
      data: {
        partnerId: event.partnerId,
        eventId: event.eventId,
        eventType: event.eventType,
        url: event.url,
        payload: event.payload,
        headers: headers,
        status: 'pending',
        attempts: 1,
        lastTryAt: new Date()
      }
    });

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

      const response = await fetch(event.url, {
        method: 'POST',
        headers,
        body: payloadString,
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      const responseBody = await response.text();
      const success = response.ok;

      // Update webhook log with response
      await prisma.webhookLog.update({
        where: { id: webhookLog.id },
        data: {
          status: success ? 'sent' : 'failed',
          responseStatus: response.status,
          responseBody: responseBody.substring(0, 1000), // Limit response body size
        }
      });

      return {
        success,
        status: response.status,
        responseBody
      };

    } catch (error: any) {
      // Update webhook log with error
      await prisma.webhookLog.update({
        where: { id: webhookLog.id },
        data: {
          status: 'failed',
          responseBody: error.message
        }
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Retry failed webhook deliveries with exponential backoff
   */
  static async retryFailed(): Promise<void> {
    const maxAttempts = 7; // After 7 attempts, move to DLQ
    const now = new Date();

    // Find webhooks that need retry
    const failedWebhooks = await prisma.webhookLog.findMany({
      where: {
        status: 'failed',
        attempts: { lt: maxAttempts }
      },
      include: {
        partner: true
      }
    });

    for (const webhook of failedWebhooks) {
      // Calculate next retry time with exponential backoff
      // 1m, 4m, 16m, 64m, 256m, etc. up to 24h cap
      const baseDelayMinutes = Math.pow(4, webhook.attempts - 1);
      const delayMinutes = Math.min(baseDelayMinutes, 24 * 60); // Cap at 24 hours
      const nextRetryTime = new Date(webhook.lastTryAt!.getTime() + (delayMinutes * 60 * 1000));

      // Skip if not time for retry yet
      if (now < nextRetryTime) {
        continue;
      }

      console.log(`Retrying webhook ${webhook.eventId} (attempt ${webhook.attempts + 1})`);

      try {
        const event: WebhookEvent = {
          eventId: webhook.eventId,
          eventType: webhook.eventType,
          payload: webhook.payload,
          partnerId: webhook.partnerId,
          url: webhook.url
        };

        // Increment attempt count
        await prisma.webhookLog.update({
          where: { id: webhook.id },
          data: {
            attempts: webhook.attempts + 1,
            lastTryAt: now
          }
        });

        const result = await this.dispatchRetry(event, webhook.partner);

        if (result.success) {
          console.log(`✅ Webhook ${webhook.eventId} delivered successfully on retry`);
        } else {
          console.log(`❌ Webhook ${webhook.eventId} failed on retry: ${result.error}`);
          
          // Check if we've exhausted attempts
          if (webhook.attempts + 1 >= maxAttempts) {
            await prisma.webhookLog.update({
              where: { id: webhook.id },
              data: { status: 'dlq' }
            });
            console.log(`🔄 Webhook ${webhook.eventId} moved to DLQ after ${maxAttempts} attempts`);
          }
        }

      } catch (error: any) {
        console.error(`Error retrying webhook ${webhook.eventId}:`, error);
        
        // Move to DLQ if we've exhausted attempts
        if (webhook.attempts + 1 >= maxAttempts) {
          await prisma.webhookLog.update({
            where: { id: webhook.id },
            data: { status: 'dlq' }
          });
        }
      }
    }
  }

  /**
   * Dispatch retry (internal method to avoid double logging)
   */
  private static async dispatchRetry(event: WebhookEvent, partner: any): Promise<WebhookResult> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payloadString = JSON.stringify(event.payload);
    const signature = this.sign(payloadString, timestamp, partner.apiKeyPrefix);

    const headers = {
      'Content-Type': 'application/json',
      'x-vfy-signature': signature,
      'x-vfy-timestamp': timestamp,
      'x-vfy-event-id': event.eventId,
      'x-vfy-event-type': event.eventType
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

      const response = await fetch(event.url, {
        method: 'POST',
        headers,
        body: payloadString,
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      const responseBody = await response.text();
      const success = response.ok;

      // Update webhook log
      await prisma.webhookLog.updateMany({
        where: { eventId: event.eventId },
        data: {
          status: success ? 'sent' : 'failed',
          responseStatus: response.status,
          responseBody: responseBody.substring(0, 1000)
        }
      });

      return {
        success,
        status: response.status,
        responseBody
      };

    } catch (error: any) {
      // Update webhook log with error
      await prisma.webhookLog.updateMany({
        where: { eventId: event.eventId },
        data: {
          status: 'failed',
          responseBody: error.message
        }
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Replay a specific webhook event (for dashboard tooling)
   */
  static async replay(eventId: string, partnerId: string): Promise<WebhookResult> {
    const webhookLog = await prisma.webhookLog.findFirst({
      where: {
        eventId,
        partnerId
      },
      include: {
        partner: true
      }
    });

    if (!webhookLog) {
      throw new Error(`Webhook event not found: ${eventId}`);
    }

    const event: WebhookEvent = {
      eventId: webhookLog.eventId,
      eventType: webhookLog.eventType,
      payload: webhookLog.payload,
      partnerId: webhookLog.partnerId,
      url: webhookLog.url
    };

    // Reset webhook status for replay
    await prisma.webhookLog.update({
      where: { id: webhookLog.id },
      data: {
        status: 'pending',
        attempts: webhookLog.attempts + 1,
        lastTryAt: new Date()
      }
    });

    return this.dispatchRetry(event, webhookLog.partner);
  }

  /**
   * Emit webhook event for identity updates
   */
  static async emitIdentityUpdate(identityId: string, eventType: string, data: any): Promise<void> {
    // Find all partners with access to this identity
    const partnerAccess = await prisma.partnerAccess.findMany({
      where: {
        identityId,
        revokedAt: null
      },
      include: {
        partner: true
      }
    });

    for (const access of partnerAccess) {
      if (!access.partner.webhookUrl) {
        continue; // Skip partners without webhook URLs
      }

      const eventId = crypto.randomUUID();
      const event: WebhookEvent = {
        eventId,
        eventType,
        payload: {
          identityId,
          partnerId: access.partnerId,
          timestamp: new Date().toISOString(),
          data
        },
        partnerId: access.partnerId,
        url: access.partner.webhookUrl
      };

      // Dispatch webhook (async, don't block)
      this.dispatch(event).catch(error => {
        console.error(`Failed to dispatch webhook for partner ${access.partnerId}:`, error);
      });
    }
  }

  /**
   * Get webhook statistics for monitoring
   */
  static async getStats(partnerId?: string): Promise<any> {
    const where = partnerId ? { partnerId } : {};

    const [total, pending, sent, failed, dlq] = await Promise.all([
      prisma.webhookLog.count({ where }),
      prisma.webhookLog.count({ where: { ...where, status: 'pending' } }),
      prisma.webhookLog.count({ where: { ...where, status: 'sent' } }),
      prisma.webhookLog.count({ where: { ...where, status: 'failed' } }),
      prisma.webhookLog.count({ where: { ...where, status: 'dlq' } })
    ]);

    return {
      total,
      pending,
      sent,
      failed,
      dlq,
      successRate: total > 0 ? (sent / total * 100).toFixed(2) + '%' : '0%'
    };
  }
}
