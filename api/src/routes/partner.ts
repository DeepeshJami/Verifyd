import { Router, Request, Response } from 'express';
import { authenticatePartner } from '../middleware/auth';
import { rateLimits } from '../middleware/rateLimit';
import { PartnerService } from '../services/partner.service';
import { PartnerAccessService } from '../services/partnerAccess.service';
import { ConsentMissingError, ConsentRevokedError, IdentityNotFoundError } from '../utils/errors';

const router: Router = Router();

// Partner API routes (protected)
router.use(authenticatePartner);

// Get partner information
router.get('/me', (req: Request, res: Response): void => {
  const { partner } = req;
  
  if (!partner) {
    res.status(401).json({
      error: 'Authentication required',
      message: 'Partner information not available'
    });
    return;
  }

  res.json({
    id: partner.id,
    name: partner.name,
    slug: partner.slug,
    webhookUrl: partner.webhookUrl,
    settings: {
      autoApprove: partner.autoApprove,
      isActive: partner.isActive,
      isTesting: partner.isTesting
    },
    createdAt: partner.createdAt
  });
});

/**
 * GET /api/v1/partner/info
 * Get partner dashboard statistics and information
 */
router.get('/info', rateLimits.partnerInfo, async (req: Request, res: Response): Promise<void> => {
  try {
    const { partner } = req;
    
    if (!partner) {
      res.status(401).json({
        error: 'Authentication required',
        message: 'Partner information not available'
      });
      return;
    }

    const stats = await PartnerService.getStats(partner.id);
    
    res.json({
      partner: {
        id: partner.id,
        name: partner.name,
        slug: partner.slug,
        isActive: partner.isActive,
        isTesting: partner.isTesting,
        createdAt: partner.createdAt
      },
      stats
    });
  } catch (error) {
    console.error('Error getting partner info:', error);
    res.status(500).json({
      error: 'Failed to get partner information',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/partner/identities
 * Get all identities this partner has access to
 * Supports pagination via ?page=1&limit=50 query parameters
 */
router.get('/identities', rateLimits.identityListing, async (req: Request, res: Response): Promise<void> => {
  try {
    const { partner } = req;
    
    if (!partner) {
      res.status(401).json({
        error: 'Authentication required',
        message: 'Partner information not available'
      });
      return;
    }

    // Parse pagination parameters
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));

    const result = await PartnerAccessService.getPartnerIdentities(partner.id, { page, limit });
    
    res.json({
      identities: result.identities,
      total: result.total,
      pagination: {
        page,
        limit,
        hasMore: result.identities.length === limit
      }
    });
  } catch (error) {
    console.error('Error getting partner identities:', error);
    res.status(500).json({
      error: 'Failed to get partner identities',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/partner/identities/:identityId
 * Get specific identity data (if consented)
 */
router.get('/identities/:identityId', rateLimits.identityAccess, async (req: Request, res: Response): Promise<void> => {
  try {
    const { partner } = req;
    const { identityId } = req.params;
    
    if (!partner) {
      res.status(401).json({
        error: 'Authentication required',
        message: 'Partner information not available'
      });
      return;
    }

    // Get request metadata for audit logging
    const requestId = req.headers['x-request-id'] as string | undefined;
    const ipAddress = req.ip || req.connection.remoteAddress || undefined;
    const userAgent = req.headers['user-agent'] || undefined;

    const identityData = await PartnerAccessService.getIdentityData(
      partner.id, 
      identityId,
      { 
        ...(requestId && { requestId }),
        ...(ipAddress && { ipAddress }),
        ...(userAgent && { userAgent })
      }
    );
    
    res.json(identityData);
  } catch (error) {
    console.error('Error getting identity data:', error);
    
    if (error instanceof ConsentMissingError || error instanceof ConsentRevokedError) {
      res.status(403).json({
        error: 'Access Denied',
        message: error.message
      });
      return;
    }
    
    if (error instanceof IdentityNotFoundError) {
      res.status(404).json({
        error: 'Not Found',
        message: error.message
      });
      return;
    }
    
    res.status(500).json({
      error: 'Failed to get identity data',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/partner/identities/:identityId/consent
 * Get consent status for specific identity
 */
router.get('/identities/:identityId/consent', async (req: Request, res: Response): Promise<void> => {
  try {
    const { partner } = req;
    const { identityId } = req.params;
    
    if (!partner) {
      res.status(401).json({
        error: 'Authentication required',
        message: 'Partner information not available'
      });
      return;
    }

    const consentStatus = await PartnerAccessService.getConsentStatus(partner.id, identityId);
    
    res.json(consentStatus);
  } catch (error) {
    console.error('Error getting consent status:', error);
    res.status(500).json({
      error: 'Failed to get consent status',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * POST /api/v1/partner/webhook
 * Webhook endpoint for receiving notifications (placeholder)
 */
router.post('/webhook', rateLimits.webhook, async (req: Request, res: Response): Promise<void> => {
  try {
    const { partner } = req;
    const payload = req.body;
    
    if (!partner) {
      res.status(401).json({
        error: 'Authentication required',
        message: 'Partner information not available'
      });
      return;
    }

    // TODO: Implement webhook processing logic
    // This would handle notifications about identity changes, verifications, etc.
    
    console.log(`Webhook received for partner ${partner.id}:`, payload);
    
    res.json({
      status: 'received',
      message: 'Webhook processed successfully',
      partnerId: partner.id,
      timestamp: new Date()
    });
  } catch (error) {
    console.error('Error processing webhook:', error);
    res.status(500).json({
      error: 'Failed to process webhook',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Placeholder for identity verification endpoints
router.post('/verify', (_req: Request, res: Response) => {
  res.status(501).json({
    error: 'Not Implemented',
    message: 'Identity verification will be implemented in future modules'
  });
});

export default router;
