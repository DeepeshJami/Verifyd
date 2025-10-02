/**
 * Module 15: USPS Address Validation API Routes
 * 
 * RESTful endpoints for USPS address validation, standardization,
 * and deliverability checking.
 */

import { Router, Request, Response } from 'express';
import { authenticatePartner } from '../middleware/auth';
import { AddressService } from '../services/address.service';
import { uspsValidator, USPSAddress } from '../services/usps-validation.service';
import { logger } from '../utils/logger';

const router: Router = Router();

const getRequestMeta = (req: Request): { requestId?: string; ipAddress?: string } => {
  const result: { requestId?: string; ipAddress?: string } = {};
  
  const requestId = req.headers['x-request-id'] as string;
  if (requestId) {
    result.requestId = requestId;
  }
  
  const ipAddress = req.ip || req.connection.remoteAddress;
  if (ipAddress) {
    result.ipAddress = ipAddress;
  }
  
  return result;
};

/**
 * POST /api/v1/address/validate
 * Validate a single address with USPS
 */
router.post('/validate', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { street1, street2, city, state, zipCode, country = 'US' } = req.body;

    // Validate required fields
    if (!street1 || !city || !state || !zipCode) {
      res.status(400).json({
        error: 'Missing required address fields',
        required: ['street1', 'city', 'state', 'zipCode']
      });
      return;
    }

    // Only validate US addresses with USPS
    if (country !== 'US') {
      res.status(400).json({
        error: 'USPS validation only supports US addresses',
        providedCountry: country
      });
      return;
    }

    const addressData = { street1, street2, city, state, zipCode, country };
    const meta = getRequestMeta(req);

    logger.info('USPS address validation requested', {
      ...meta,
      address: addressData
    });

    // Perform USPS validation
    const validationResult = await AddressService.validateAddressOnly(addressData);

    res.json({
      success: true,
      validation: {
        isValid: validationResult.isValid,
        confidence: validationResult.validation.confidence,
        standardizedAddress: validationResult.standardizedAddress,
        deliverability: {
          isDeliverable: validationResult.validation.dpvConfirmation === 'Y',
          isVacant: validationResult.validation.dpvVacant === 'Y',
          isCMRA: validationResult.validation.dpvCmra === 'Y',
          carrierRoute: validationResult.validation.carrierRoute
        },
        footnotes: validationResult.validation.footnotes,
        suggestions: validationResult.suggestions
      },
      originalAddress: addressData,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('Address validation failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      body: req.body
    });

    res.status(500).json({
      error: 'Address validation failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * POST /api/v1/address/validate/batch
 * Validate multiple addresses in batch
 */
router.post('/validate/batch', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { addresses, maxBatchSize = 25 } = req.body;

    if (!Array.isArray(addresses)) {
      res.status(400).json({
        error: 'Addresses must be an array'
      });
      return;
    }

    if (addresses.length === 0) {
      res.status(400).json({
        error: 'No addresses provided'
      });
      return;
    }

    if (addresses.length > maxBatchSize) {
      res.status(400).json({
        error: `Batch size exceeds maximum`,
        maxBatchSize,
        provided: addresses.length
      });
      return;
    }

    // Validate each address structure
    for (let i = 0; i < addresses.length; i++) {
      const addr = addresses[i];
      if (!addr.street1 || !addr.city || !addr.state || !addr.zipCode) {
        res.status(400).json({
          error: `Invalid address at index ${i}`,
          required: ['street1', 'city', 'state', 'zipCode'],
          provided: addr
        });
        return;
      }
    }

    const meta = getRequestMeta(req);
    
    logger.info('Batch address validation requested', {
      ...meta,
      batchSize: addresses.length
    });

    // Perform batch validation
    const batchResult = await AddressService.validateBatch(addresses);

    res.json({
      success: true,
      batchValidation: {
        summary: batchResult.summary,
        results: batchResult.results.map(result => ({
          originalAddress: result.originalAddress,
          isValid: result.isValid,
          confidence: result.validation.confidence,
          standardizedAddress: result.validation.standardizedAddress,
          deliverability: {
            isDeliverable: result.validation.dpvConfirmation === 'Y',
            isVacant: result.validation.dpvVacant === 'Y',
            isCMRA: result.validation.dpvCmra === 'Y',
            carrierRoute: result.validation.carrierRoute
          },
          errors: result.validation.errors
        }))
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('Batch address validation failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      batchSize: req.body.addresses?.length
    });

    res.status(500).json({
      error: 'Batch address validation failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * POST /api/v1/address/standardize
 * Standardize address format without full validation
 */
router.post('/standardize', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { street1, street2, city, state, zipCode } = req.body;

    if (!street1 || !city || !state || !zipCode) {
      res.status(400).json({
        error: 'Missing required address fields',
        required: ['street1', 'city', 'state', 'zipCode']
      });
      return;
    }

    const uspsAddress: USPSAddress = {
      street1,
      city,
      state,
      zipCode
    };

    if (street2) {
      uspsAddress.street2 = street2;
    }

    const standardized = uspsValidator.standardizeAddressFormat(uspsAddress);

    res.json({
      success: true,
      standardizedAddress: standardized,
      originalAddress: uspsAddress,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('Address standardization failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      body: req.body
    });

    res.status(500).json({
      error: 'Address standardization failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/address/:addressId/deliverability
 * Check deliverability status for an existing address
 */
router.get('/:addressId/deliverability', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { addressId } = req.params;

    if (!addressId) {
      res.status(400).json({
        error: 'Address ID is required'
      });
      return;
    }

    const deliverability = await AddressService.checkDeliverability(addressId);

    res.json({
      success: true,
      addressId,
      deliverability,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('Deliverability check failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      addressId: req.params.addressId
    });

    if (error instanceof Error && error.message === 'Address not found') {
      res.status(404).json({
        error: 'Address not found'
      });
      return;
    }

    res.status(500).json({
      error: 'Deliverability check failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * POST /api/v1/address/zip-lookup
 * Get ZIP+4 code for an address
 */
router.post('/zip-lookup', authenticatePartner, async (req: Request, res: Response): Promise<void> => {
  try {
    const { street1, street2, city, state, zipCode } = req.body;

    if (!street1 || !city || !state) {
      res.status(400).json({
        error: 'Missing required address fields for ZIP lookup',
        required: ['street1', 'city', 'state']
      });
      return;
    }

    const uspsAddress: USPSAddress = {
      street1,
      city,
      state,
      zipCode: zipCode || '00000' // Use placeholder if not provided
    };

    if (street2) {
      uspsAddress.street2 = street2;
    }

    const zipResult = await uspsValidator.getZipPlus4(uspsAddress);

    res.json({
      success: true,
      zipCode: zipResult.zipCode,
      zip4: zipResult.zip4,
      isValid: zipResult.isValid,
      fullZipCode: zipResult.zip4 ? `${zipResult.zipCode}-${zipResult.zip4}` : zipResult.zipCode,
      originalAddress: uspsAddress,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('ZIP+4 lookup failed', {
      error: error instanceof Error ? error.message : 'Unknown error',
      body: req.body
    });

    res.status(500).json({
      error: 'ZIP+4 lookup failed',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

/**
 * GET /api/v1/address/validation/health
 * Check USPS validation service health
 */
router.get('/validation/health', authenticatePartner, async (_req: Request, res: Response): Promise<void> => {
  try {
    // Test with a known valid address
    const testAddress: USPSAddress = {
      street1: '1600 Amphitheatre Pkwy',
      city: 'Mountain View',
      state: 'CA',
      zipCode: '94043'
    };

    const startTime = Date.now();
    const testResult = await uspsValidator.validateAddress(testAddress);
    const responseTime = Date.now() - startTime;

    const isHealthy = testResult.isValid && responseTime < 10000; // 10 second threshold

    res.json({
      healthy: isHealthy,
      uspsService: {
        available: true,
        responseTime,
        testValidation: {
          isValid: testResult.isValid,
          confidence: testResult.confidence
        }
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    logger.error('USPS service health check failed', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });

    res.json({
      healthy: false,
      uspsService: {
        available: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      timestamp: new Date().toISOString()
    });
  }
});

export { router as uspsValidationRoutes };
