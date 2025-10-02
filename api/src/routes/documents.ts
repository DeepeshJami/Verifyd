/**
 * Module 16: Document Upload API Routes
 * 
 * API endpoints for document upload, OCR processing, and verification
 */

import express, { Request, Response, NextFunction } from 'express';
import { documentOCRService, SUPPORTED_DOCUMENT_TYPES } from '../services/document-ocr.service';
import { logger } from '../utils/logger';

const router = express.Router();

// Simple async handler
const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Mock file upload middleware (in production, use multer)
const mockUpload = (req: Request, res: Response, next: NextFunction) => {
  // Mock uploaded files for testing
  (req as any).files = [
    {
      originalname: 'drivers_license.jpg',
      mimetype: 'image/jpeg',
      size: 1024000,
      buffer: Buffer.from('mock_image_data')
    }
  ];
  next();
};

/**
 * GET /api/v1/documents/types
 * Get supported document types
 */
router.get('/types', asyncHandler(async (req: Request, res: Response) => {
  const documentTypes = Object.values(SUPPORTED_DOCUMENT_TYPES).map(type => ({
    id: type.id,
    name: type.name,
    category: type.category,
    requiredFields: type.requiredFields,
    supportedRegions: type.supportedRegions
  }));

  res.json({
    success: true,
    data: {
      documentTypes,
      totalTypes: documentTypes.length
    }
  });
}));

/**
 * POST /api/v1/documents/upload
 * Upload documents for OCR processing and verification
 */
router.post('/upload', 
  mockUpload,
  asyncHandler(async (req: Request, res: Response) => {
    const { identityId, documentType, metadata } = req.body;
    const files = (req as any).files;

    // Basic validation
    if (!identityId) {
      return res.status(400).json({
        success: false,
        error: 'Identity ID is required'
      });
    }

    if (!documentType) {
      return res.status(400).json({
        success: false,
        error: 'Document type is required'
      });
    }

    if (!files || files.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'No files uploaded'
      });
    }

    // Check if document type is supported
    if (!SUPPORTED_DOCUMENT_TYPES[documentType]) {
      return res.status(400).json({
        success: false,
        error: `Unsupported document type: ${documentType}`
      });
    }

    logger.info('Processing document upload', {
      identityId,
      documentType,
      fileCount: files.length,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });

    try {
      // Convert files to our format
      const uploadedFiles = files.map((file: any, index: number) => ({
        filename: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        buffer: file.buffer,
        side: files.length === 2 ? (index === 0 ? 'front' : 'back') : 'front'
      }));

      // Process document with OCR
      const result = await documentOCRService.processDocument({
        identityId,
        documentType,
        files: uploadedFiles,
        metadata: {
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          ...metadata
        }
      });

      res.status(201).json({
        success: true,
        data: {
          verificationId: result.verificationId,
          status: result.status,
          confidence: result.confidence,
          fraudScore: result.fraudScore,
          extractedIdentity: result.extractedIdentity,
          processedFiles: result.processedFiles.length,
          nextSteps: getNextSteps(result.status)
        }
      });

    } catch (error) {
      logger.error('Document processing failed', {
        identityId,
        documentType,
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      res.status(500).json({
        success: false,
        error: 'Document processing failed. Please try again with a clearer image.'
      });
    }
  })
);

/**
 * GET /api/v1/documents/verification/:verificationId
 * Get document verification result
 */
router.get('/verification/:verificationId',
  asyncHandler(async (req: Request, res: Response) => {
    const { verificationId } = req.params;

    if (!verificationId) {
      return res.status(400).json({
        success: false,
        error: 'Verification ID is required'
      });
    }

    // Mock verification result (in production, fetch from database)
    const mockVerification = {
      id: verificationId,
      identityId: 'identity_123',
      status: 'verified',
      documentType: 'drivers_license',
      verificationResult: {
        verificationId,
        status: 'verified',
        confidence: 0.92,
        fraudScore: 0.08,
        extractedIdentity: {
          firstName: 'John',
          lastName: 'Doe',
          dateOfBirth: '1990-01-15',
          address: {
            street1: '123 Main St',
            city: 'Anytown',
            state: 'CA',
            zipCode: '12345',
            country: 'US'
          },
          documentNumber: 'D123456789',
          expirationDate: '2025-12-31'
        }
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    res.json({
      success: true,
      data: mockVerification
    });
  })
);

/**
 * POST /api/v1/documents/verification/:verificationId/retry
 * Retry document verification with manual review
 */
router.post('/verification/:verificationId/retry',
  asyncHandler(async (req: Request, res: Response) => {
    const { verificationId } = req.params;

    if (!verificationId) {
      return res.status(400).json({
        success: false,
        error: 'Verification ID is required'
      });
    }

    logger.info('Retrying document verification', {
      verificationId
    });

    // Mock successful retry
    res.json({
      success: true,
      data: {
        verificationId,
        status: 'verified',
        message: 'Document verification retry successful'
      }
    });
  })
);

/**
 * GET /api/v1/documents/identity/:identityId
 * Get all document verifications for an identity
 */
router.get('/identity/:identityId',
  asyncHandler(async (req: Request, res: Response) => {
    const { identityId } = req.params;

    if (!identityId) {
      return res.status(400).json({
        success: false,
        error: 'Identity ID is required'
      });
    }

    // Mock document verifications
    const mockVerifications = [
      {
        verificationId: 'ver_123',
        documentType: 'drivers_license',
        status: 'verified',
        confidence: 0.92,
        fraudScore: 0.08,
        extractedIdentity: {
          firstName: 'John',
          lastName: 'Doe',
          dateOfBirth: '1990-01-15'
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ];

    res.json({
      success: true,
      data: {
        identityId,
        documentVerifications: mockVerifications,
        totalVerifications: mockVerifications.length,
        verifiedDocuments: mockVerifications.filter(r => r.status === 'verified').length,
        pendingDocuments: mockVerifications.filter(r => r.status === 'pending').length,
        failedDocuments: mockVerifications.filter(r => r.status === 'failed').length
      }
    });
  })
);

/**
 * Helper function to determine next steps based on verification status
 */
function getNextSteps(status: string): string[] {
  switch (status) {
    case 'verified':
      return [
        'Document successfully verified',
        'Identity verification complete for this document type',
        'You may proceed to the next verification step'
      ];
    case 'pending':
      return [
        'Document is under review',
        'Additional processing may be required',
        'You will be notified when verification is complete'
      ];
    case 'manual_review':
      return [
        'Document requires manual review',
        'Our team will review your document within 24-48 hours',
        'You may be contacted for additional information'
      ];
    case 'failed':
      return [
        'Document verification failed',
        'Please ensure the document is clear and readable',
        'Try uploading a higher quality image',
        'Contact support if you continue to experience issues'
      ];
    default:
      return ['Unknown status'];
  }
}

export default router;
