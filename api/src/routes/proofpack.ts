import { Router, Request, Response } from 'express';
import { ProofPackService } from '../services/proofpack.service';
import { authenticatePartner } from '../middleware/auth';

const router: Router = Router();

/**
 * GET /api/v1/proofpack/identity/:identityId
 * Get all proof packs for an identity
 */
router.get('/identity/:identityId', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId } = req.params;
    const proofPacks = await ProofPackService.getByIdentity(identityId);
    
    res.json(proofPacks);
  } catch (error) {
    console.error('Error getting proof packs:', error);
    res.status(500).json({ 
      error: 'Failed to get proof packs',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/proofpack/identity/:identityId/latest
 * Get latest proof pack for an identity
 */
router.get('/identity/:identityId/latest', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId } = req.params;
    const proofPack = await ProofPackService.getLatest(identityId);
    
    if (!proofPack) {
      res.status(404).json({ error: 'No proof packs found for identity' });
      return;
    }
    
    res.json(proofPack);
  } catch (error) {
    console.error('Error getting latest proof pack:', error);
    res.status(500).json({ 
      error: 'Failed to get latest proof pack',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/proofpack/identity/:identityId/version/:version
 * Get proof pack by identity and version
 */
router.get('/identity/:identityId/version/:version', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId, version } = req.params;
    const versionNum = parseInt(version, 10);
    
    if (isNaN(versionNum)) {
      res.status(400).json({ error: 'Invalid version number' });
      return;
    }
    
    const proofPack = await ProofPackService.getByVersion(identityId, versionNum);
    
    if (!proofPack) {
      res.status(404).json({ error: 'Proof pack not found for version' });
      return;
    }
    
    res.json(proofPack);
  } catch (error) {
    console.error('Error getting proof pack by version:', error);
    res.status(500).json({ 
      error: 'Failed to get proof pack',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/proofpack/:id/verify
 * Verify the integrity of a proof pack
 */
router.get('/:id/verify', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const verification = await ProofPackService.verifyIntegrity(id);
    
    res.json(verification);
  } catch (error) {
    console.error('Error verifying proof pack:', error);
    res.status(500).json({ 
      error: 'Failed to verify proof pack',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/proofpack/identity/:identityId/chain
 * Get complete verification chain for an identity
 */
router.get('/identity/:identityId/chain', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { identityId } = req.params;
    const chain = await ProofPackService.getVerificationChain(identityId);
    
    res.json(chain);
  } catch (error) {
    console.error('Error getting verification chain:', error);
    res.status(500).json({ 
      error: 'Failed to get verification chain',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * POST /api/v1/proofpack/verify-manifest
 * Verify a manifest signature (utility endpoint)
 */
router.post('/verify-manifest', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { manifest, signature } = req.body;
    
    if (!manifest || !signature) {
      res.status(400).json({
        error: 'Missing required fields',
        required: ['manifest', 'signature'],
      });
      return;
    }
    
    const isValid = ProofPackService.verifySignature(manifest, signature);
    
    res.json({ 
      valid: isValid,
      manifest,
      signature 
    });
  } catch (error) {
    console.error('Error verifying manifest:', error);
    res.status(500).json({ 
      error: 'Failed to verify manifest',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
