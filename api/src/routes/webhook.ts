import { Router, Request, Response } from 'express';
import { WebhookService } from '../services/webhook.service';
import { authenticatePartner } from '../middleware/auth';
import { rateLimits } from '../middleware/rateLimit';

const router: Router = Router();

/**
 * POST /api/v1/webhook/replay
 * Replay a specific webhook event
 */
router.post('/replay', authenticatePartner, rateLimits.identityAccess, async (req: Request, res: Response): Promise<void> => {
  try {
    const partner = (req as any).partner;
    const { eventId } = req.body;

    if (!eventId) {
      res.status(400).json({
        error: 'Missing required field: eventId'
      });
      return;
    }

    const result = await WebhookService.replay(eventId, partner.id);

    res.json({
      success: result.success,
      status: result.status,
      message: result.success ? 'Webhook replayed successfully' : 'Webhook replay failed',
      error: result.error
    });

  } catch (error: any) {
    console.error('Error replaying webhook:', error);
    res.status(500).json({
      error: 'Failed to replay webhook',
      details: error.message
    });
  }
});

/**
 * GET /api/v1/webhook/stats
 * Get webhook delivery statistics
 */
router.get('/stats', authenticatePartner, rateLimits.partnerInfo, async (req: Request, res: Response): Promise<void> => {
  try {
    const partner = (req as any).partner;
    const stats = await WebhookService.getStats(partner.id);

    res.json({
      success: true,
      stats
    });

  } catch (error: any) {
    console.error('Error getting webhook stats:', error);
    res.status(500).json({
      error: 'Failed to get webhook statistics',
      details: error.message
    });
  }
});

/**
 * GET /api/v1/webhook/logs
 * Get webhook delivery logs for partner
 */
router.get('/logs', authenticatePartner, rateLimits.partnerInfo, async (req: Request, res: Response): Promise<void> => {
  try {
    const partner = (req as any).partner;
    const { status, limit = '50', offset = '0' } = req.query;

    // Import Prisma here to avoid circular dependency
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();

    const where: any = { partnerId: partner.id };
    if (status && typeof status === 'string') {
      where.status = status;
    }

    const logs = await prisma.webhookLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: parseInt(limit as string),
      skip: parseInt(offset as string),
      select: {
        id: true,
        eventId: true,
        eventType: true,
        status: true,
        attempts: true,
        lastTryAt: true,
        responseStatus: true,
        createdAt: true,
        url: true
      }
    });

    const total = await prisma.webhookLog.count({ where });

    res.json({
      success: true,
      logs,
      pagination: {
        total,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
        hasMore: parseInt(offset as string) + logs.length < total
      }
    });

  } catch (error: any) {
    console.error('Error getting webhook logs:', error);
    res.status(500).json({
      error: 'Failed to get webhook logs',
      details: error.message
    });
  }
});

/**
 * POST /api/v1/webhook/test
 * Send a test webhook to verify configuration
 */
router.post('/test', authenticatePartner, rateLimits.webhook, async (req: Request, res: Response): Promise<void> => {
  try {
    const partner = (req as any).partner;

    if (!partner.webhookUrl) {
      res.status(400).json({
        error: 'No webhook URL configured for this partner'
      });
      return;
    }

    const testEvent = {
      eventId: `test-${Date.now()}`,
      eventType: 'webhook.test',
      payload: {
        message: 'This is a test webhook from Verifyd',
        partnerId: partner.id,
        timestamp: new Date().toISOString()
      },
      partnerId: partner.id,
      url: partner.webhookUrl
    };

    const result = await WebhookService.dispatch(testEvent);

    res.json({
      success: result.success,
      status: result.status,
      message: result.success ? 'Test webhook sent successfully' : 'Test webhook failed',
      error: result.error
    });

  } catch (error: any) {
    console.error('Error sending test webhook:', error);
    res.status(500).json({
      error: 'Failed to send test webhook',
      details: error.message
    });
  }
});

export default router;
