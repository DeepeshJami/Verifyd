import { Router, Request, Response } from 'express';
import { VerificationService, VerificationType } from '../services/verification.service';
import { authenticatePartner } from '../middleware/auth';

const router: Router = Router();

// Helper to extract request metadata
const getRequestMeta = (req: Request): { requestId?: string; ipAddress?: string } => {
  const requestId = req.headers['x-request-id'] as string;
  const ipAddress = req.ip || req.connection.remoteAddress;
  
  return {
    ...(requestId && { requestId }),
    ...(ipAddress && { ipAddress }),
  };
};

/**
 * POST /api/v1/verification
 * Create a new verification
 */
router.post('/', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId, type, data, expiresAt } = req.body;

    if (!identityId || !type) {
      res.status(400).json({
        error: 'Missing required fields',
        required: ['identityId', 'type'],
      });
      return;
    }

    // Validate verification type
    const validTypes: VerificationType[] = ['self', 'usps', 'phone', 'email', 'document'];
    if (!validTypes.includes(type)) {
      res.status(400).json({
        error: 'Invalid verification type',
        validTypes,
      });
      return;
    }

    const meta = { ...getRequestMeta(req), actor: 'partner' };
    const createData: any = {
      identityId,
      type,
      data,
    };
    if (expiresAt) {
      createData.expiresAt = new Date(expiresAt);
    }

    const verification = await VerificationService.create(createData, meta);

    res.status(201).json(verification);
  } catch (error) {
    console.error('Error creating verification:', error);
    if (error instanceof Error && error.message === 'Identity not found') {
      res.status(404).json({ error: 'Identity not found' });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to create verification',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/verification/identity/:identityId
 * Get all verifications for an identity
 */
router.get('/identity/:identityId', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId } = req.params;
    const verifications = await VerificationService.getByIdentity(identityId);
    
    res.json(verifications);
  } catch (error) {
    console.error('Error getting verifications:', error);
    res.status(500).json({ 
      error: 'Failed to get verifications',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/verification/identity/:identityId/tier
 * Get verification tier for an identity
 */
router.get('/identity/:identityId/tier', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId } = req.params;
    const tierInfo = await VerificationService.getVerificationTier(identityId);
    
    res.json(tierInfo);
  } catch (error) {
    console.error('Error getting verification tier:', error);
    res.status(500).json({ 
      error: 'Failed to get verification tier',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * PUT /api/v1/verification/:id/verify
 * Mark a verification as verified
 */
router.put('/:id/verify', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { data } = req.body;

    const meta = { ...getRequestMeta(req), actor: 'partner' };
    const verification = await VerificationService.verify(id, data, meta);

    res.json(verification);
  } catch (error) {
    console.error('Error verifying verification:', error);
    if (error instanceof Error && error.message === 'Verification not found') {
      res.status(404).json({ error: 'Verification not found' });
      return;
    }
    if (error instanceof Error && (error.message.includes('already') || error.message.includes('expired'))) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to verify verification',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * PUT /api/v1/verification/:id/fail
 * Mark a verification as failed
 */
router.put('/:id/fail', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const meta = { ...getRequestMeta(req), actor: 'partner' };
    const verification = await VerificationService.fail(id, reason, meta);

    res.json(verification);
  } catch (error) {
    console.error('Error failing verification:', error);
    if (error instanceof Error && error.message === 'Verification not found') {
      res.status(404).json({ error: 'Verification not found' });
      return;
    }
    if (error instanceof Error && error.message.includes('already')) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to fail verification',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/verification/type/:type/status/:status
 * Get verifications by type and status (for admin/system use)
 */
router.get('/type/:type/status/:status', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { type, status } = req.params;
    
    const validTypes: VerificationType[] = ['self', 'usps', 'phone', 'email', 'document'];
    const validStatuses = ['pending', 'verified', 'failed', 'expired'];
    
    if (!validTypes.includes(type as VerificationType)) {
      res.status(400).json({ error: 'Invalid verification type' });
      return;
    }
    
    if (!validStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid verification status' });
      return;
    }

    const verifications = await VerificationService.getByTypeAndStatus(
      type as VerificationType, 
      status as any
    );
    
    res.json(verifications);
  } catch (error) {
    console.error('Error getting verifications by type/status:', error);
    res.status(500).json({ 
      error: 'Failed to get verifications',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
