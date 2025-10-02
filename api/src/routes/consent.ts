import { Router, Request, Response } from 'express';
import { ConsentService } from '../services/consent.service';
import { authenticatePartner } from '../middleware/auth';

const router: Router = Router();

// Partner-initiated consent flow
router.post('/initiate', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { partner } = req;
    const { identityId, scopes, redirectUri, state } = req.body || {};

    if (!identityId) {
      res.status(400).json({
        error: 'Validation Error',
        message: 'identityId is required'
      });
      return;
    }

    if (!scopes || typeof scopes !== 'object') {
      res.status(400).json({
        error: 'Validation Error',
        message: 'scopes object is required (address, phone, email)'
      });
      return;
    }

    const result = await ConsentService.initiate(
      partner!.id,
      identityId,
      {
        address: !!scopes.address,
        phone: !!scopes.phone,
        email: !!scopes.email
      },
      { redirectUri, state }
    );

    res.status(201).json(result);
  } catch (error) {
    console.error('Consent initiation error:', error);
    res.status(400).json({
      error: 'Consent Error',
      message: error instanceof Error ? error.message : 'Failed to initiate consent'
    });
  }
});

// User consent approval
router.post('/approve', async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionToken } = req.body;

    if (!sessionToken) {
      res.status(400).json({
        error: 'Validation Error',
        message: 'sessionToken is required'
      });
      return;
    }

    const result = await ConsentService.approve(sessionToken);
    res.json(result);
  } catch (error) {
    console.error('Consent approval error:', error);
    res.status(400).json({
      error: 'Consent Error',
      message: error instanceof Error ? error.message : 'Failed to approve consent'
    });
  }
});

// User consent denial
router.post('/deny', async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionToken } = req.body;

    if (!sessionToken) {
      res.status(400).json({
        error: 'Validation Error',
        message: 'sessionToken is required'
      });
      return;
    }

    const result = await ConsentService.deny(sessionToken);
    res.json(result);
  } catch (error) {
    console.error('Consent denial error:', error);
    res.status(400).json({
      error: 'Consent Error',
      message: error instanceof Error ? error.message : 'Failed to deny consent'
    });
  }
});

// Get consent session details (for UI)
router.get('/:sessionToken', async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionToken } = req.params;

    const session = await ConsentService.getSession(sessionToken);
    if (!session) {
      res.status(404).json({
        error: 'Not Found',
        message: 'Consent session not found or expired'
      });
      return;
    }

    // Don't expose sensitive session details, just what's needed for UI
    res.json({
      partnerId: session.partnerId,
      identityId: session.identityId,
      scopes: session.scopes,
      createdAt: session.createdAt
    });
  } catch (error) {
    console.error('Get consent session error:', error);
    res.status(500).json({
      error: 'Server Error',
      message: 'Failed to retrieve consent session'
    });
  }
});

// Revoke partner access (should be authenticated - either by partner or user)
router.post('/revoke', async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId, partnerId } = req.body;

    if (!identityId || !partnerId) {
      res.status(400).json({
        error: 'Validation Error',
        message: 'identityId and partnerId are required'
      });
      return;
    }

    // TODO: Add proper authentication - either partner auth or user session auth
    // For now, this is a placeholder that requires proper auth implementation
    // In a real system, you'd verify:
    // 1. Partner can only revoke their own access
    // 2. User (identity owner) can revoke any partner's access to their data
    
    const result = await ConsentService.revoke(identityId, partnerId);
    res.json(result);
  } catch (error) {
    console.error('Consent revoke error:', error);
    res.status(400).json({
      error: 'Consent Error',
      message: error instanceof Error ? error.message : 'Failed to revoke consent'
    });
  }
});

export default router;
