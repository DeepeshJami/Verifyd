import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { PartnerService } from '../services/partner.service';

// Extend Express Request type to include partner
declare global {
  namespace Express {
    interface Request {
      partner?: {
        id: string;
        name: string;
        slug: string;
        apiKeyPrefix: string;
        apiKeyHash: string;
        webhookUrl?: string | null;
        autoApprove: boolean;
        isActive: boolean;
        isTesting: boolean;
        createdAt: Date;
        updatedAt: Date;
      };
    }
  }
}

export const authenticatePartner = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const presented = (req.headers['x-api-key'] as string) || '';
    if (!presented) {
      res.status(401).json({ 
        error: 'Invalid API key',
        message: 'API key is required' 
      });
      return;
    }

    // Validate API key format (should start with "vfy_")
    if (!presented.startsWith('vfy_')) {
      res.status(401).json({ 
        error: 'Invalid API key',
        message: 'API key must start with vfy_' 
      });
      return;
    }

    // Extract prefix using same logic as PartnerService
    let prefix: string;
    try {
      prefix = PartnerService.prefixOf(presented);
    } catch (error) {
      res.status(401).json({ 
        error: 'Invalid API key',
        message: 'Malformed API key format' 
      });
      return;
    }

    const partner = await PartnerService.getByPrefix(prefix);
    if (!partner) {
      res.status(401).json({ 
        error: 'Invalid API key',
        message: 'API key not found' 
      });
      return;
    }

    if (!partner.isActive) {
      res.status(401).json({ 
        error: 'Invalid API key',
        message: 'Partner account is inactive' 
      });
      return;
    }

    const isValidKey = await bcrypt.compare(presented, partner.apiKeyHash);
    if (!isValidKey) {
      res.status(401).json({ 
        error: 'Invalid API key',
        message: 'API key authentication failed' 
      });
      return;
    }

    req.partner = partner;
    next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    res.status(500).json({ 
      error: 'Authentication error',
      message: 'Internal server error during authentication'
    });
  }
};

// Optional: Basic rate limiting middleware placeholder
export const rateLimitMiddleware = (_req: Request, _res: Response, next: NextFunction) => {
  // TODO: Implement rate limiting using Redis
  // For now, just pass through
  next();
};
