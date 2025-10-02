import { Router, Request, Response } from 'express';
import { IdentityService } from '../services/identity.service';
import { AddressService } from '../services/address.service';
import { authenticatePartner } from '../middleware/auth';

const router: Router = Router();

// Helper to extract request metadata with proper typing
const getRequestMeta = (req: Request): { requestId?: string; ipAddress?: string } => {
  const requestId = req.headers['x-request-id'] as string;
  const ipAddress = req.ip || req.connection.remoteAddress;
  
  return {
    ...(requestId && { requestId }),
    ...(ipAddress && { ipAddress }),
  };
};

/**
 * POST /api/v1/identity
 * Create a new identity
 */
router.post('/', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, phone, currentData, address } = req.body;

    if (!email || !currentData?.firstName || !currentData?.lastName) {
      res.status(400).json({
        error: 'Missing required fields',
        required: ['email', 'currentData.firstName', 'currentData.lastName'],
      });
      return;
    }

    const meta = getRequestMeta(req);
    const result = await IdentityService.create(
      { email, phone, currentData, address },
      meta
    );

    res.status(201).json({
      identity: result.identity,
      address: result.address,
    });
  } catch (error) {
    console.error('Error creating identity:', error);
    res.status(500).json({ 
      error: 'Failed to create identity',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/identity/:id
 * Get current snapshot of an identity
 */
router.get('/:id', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const identity = await IdentityService.getCurrent(id);
    
    res.json(identity);
  } catch (error) {
    console.error('Error getting identity:', error);
    if (error instanceof Error && error.message === 'Identity not found') {
      res.status(404).json({ error: 'Identity not found' });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to get identity',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * PUT /api/v1/identity/:id
 * Update identity data
 */
router.put('/:id', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { email, phone, currentData, effectiveAt } = req.body;

    const meta: { requestId?: string; ipAddress?: string; actor?: string } = { 
      ...getRequestMeta(req), 
      actor: 'partner',
    };

    const identity = await IdentityService.update(
      id,
      { 
        email, 
        phone, 
        currentData, 
        ...(effectiveAt && { effectiveAt: new Date(effectiveAt) })
      },
      meta
    );

    res.json(identity);
  } catch (error) {
    console.error('Error updating identity:', error);
    if (error instanceof Error && error.message === 'Identity not found') {
      res.status(404).json({ error: 'Identity not found' });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to update identity',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/identity/:id/history
 * Get version history of an identity
 */
router.get('/:id/history', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const history = await IdentityService.getHistory(id);
    
    res.json(history);
  } catch (error) {
    console.error('Error getting identity history:', error);
    if (error instanceof Error && error.message === 'Identity not found') {
      res.status(404).json({ error: 'Identity not found' });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to get identity history',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * POST /api/v1/identity/:id/address
 * Create or update address for an identity
 */
router.post('/:id/address', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { 
      street1, 
      street2, 
      city, 
      state, 
      zipCode, 
      country, 
      effectiveAt,
      validateUSPS = false,
      useStandardizedAddress = false
    } = req.body;

    // Validate address data
    const validation = AddressService.validateAddress({
      street1, street2, city, state, zipCode, country
    });

    if (!validation.valid) {
      res.status(400).json({
        error: 'Invalid address data',
        errors: validation.errors,
      });
      return;
    }

    const meta: { requestId?: string; ipAddress?: string; actor?: string } = { 
      ...getRequestMeta(req), 
      actor: 'partner',
    };

    const addressData = {
      identityId: id,
      street1,
      street2,
      city,
      state,
      zipCode,
      country,
      ...(effectiveAt && { effectiveAt: new Date(effectiveAt) })
    };

    let address;
    
    // Use USPS validation if requested
    if (validateUSPS && (country === 'US' || !country)) {
      address = await AddressService.createWithValidation(
        addressData,
        {
          ...meta,
          skipUSPSValidation: false,
          useStandardizedAddress
        }
      );
    } else {
      address = await AddressService.create(addressData, meta);
    }

    res.status(201).json(address);
  } catch (error) {
    console.error('Error creating address:', error);
    if (error instanceof Error && error.message === 'Identity not found') {
      res.status(404).json({ error: 'Identity not found' });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to create address',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/identity/:id/address
 * Get current address for an identity
 */
router.get('/:id/address', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const address = await AddressService.getCurrent(id);
    
    if (!address) {
      res.status(404).json({ error: 'No address found' });
      return;
    }

    res.json(address);
  } catch (error) {
    console.error('Error getting address:', error);
    res.status(500).json({ 
      error: 'Failed to get address',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/identity/:id/address/history
 * Get address history for an identity
 */
router.get('/:id/address/history', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const history = await AddressService.getHistory(id);
    
    res.json(history);
  } catch (error) {
    console.error('Error getting address history:', error);
    res.status(500).json({ 
      error: 'Failed to get address history',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/identity/lookup/email/:email
 * Lookup identity by email
 */
router.get('/lookup/email/:email', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.params;
    const identity = await IdentityService.getByEmail(decodeURIComponent(email));
    
    if (!identity) {
      res.status(404).json({ error: 'Identity not found' });
      return;
    }

    res.json(identity);
  } catch (error) {
    console.error('Error looking up identity:', error);
    res.status(500).json({ 
      error: 'Failed to lookup identity',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * DELETE /api/v1/identity/:id
 * Delete an identity
 */
router.delete('/:id', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const meta: { requestId?: string; ipAddress?: string; actor?: string } = { 
      ...getRequestMeta(req), 
      actor: 'partner',
    };

    const result = await IdentityService.delete(id, meta);
    res.json(result);
  } catch (error) {
    console.error('Error deleting identity:', error);
    if (error instanceof Error && error.message === 'Identity not found') {
      res.status(404).json({ error: 'Identity not found' });
      return;
    }
    res.status(500).json({ 
      error: 'Failed to delete identity',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
