import { Router, Request, Response } from 'express';
import partnerRoutes from './partner';
import identityRoutes from './identity';
import verificationRoutes from './verification';
import proofpackRoutes from './proofpack';
import consentRoutes from './consent';
import webhookRoutes from './webhook';
import { uspsValidationRoutes } from './usps-validation';

const router: Router = Router();

// API v1 routes
router.use('/v1/partner', partnerRoutes);
router.use('/v1/identity', identityRoutes);
router.use('/v1/verification', verificationRoutes);
router.use('/v1/proofpack', proofpackRoutes);
router.use('/v1/consent', consentRoutes);
router.use('/v1/webhook', webhookRoutes);
router.use('/v1/address', uspsValidationRoutes);

// API status endpoint
router.get('/v1', (_req: Request, res: Response) => {
  res.json({
    message: 'Verifyd API v1',
    version: '1.0.0',
    endpoints: {
      partner: '/api/v1/partner',
      identity: '/api/v1/identity',
      verification: '/api/v1/verification',
      proofpack: '/api/v1/proofpack',
      consent: '/api/v1/consent',
      webhook: '/api/v1/webhook',
      address: '/api/v1/address',
      health: '/health'
    },
    timestamp: new Date().toISOString()
  });
});

export default router;
