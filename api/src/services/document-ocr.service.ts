/**
 * Module 16: Document Upload & OCR Service
 * 
 * Comprehensive document verification system with OCR processing,
 * identity document validation, and fraud detection capabilities.
 */

import crypto from 'crypto';
import { logger } from '../utils/logger';

// Document types and configurations
export interface DocumentType {
  id: string;
  name: string;
  category: 'identity' | 'address' | 'financial';
  requiredFields: string[];
  supportedRegions: string[];
  securityFeatures: string[];
}

export const SUPPORTED_DOCUMENT_TYPES: Record<string, DocumentType> = {
  drivers_license: {
    id: 'drivers_license',
    name: 'Driver\'s License',
    category: 'identity',
    requiredFields: ['first_name', 'last_name', 'date_of_birth', 'license_number', 'address', 'expiration_date'],
    supportedRegions: ['US', 'CA'],
    securityFeatures: ['hologram', 'magnetic_stripe', 'barcode', 'rfid_chip']
  },
  passport: {
    id: 'passport',
    name: 'Passport',
    category: 'identity',
    requiredFields: ['first_name', 'last_name', 'date_of_birth', 'passport_number', 'nationality', 'expiration_date'],
    supportedRegions: ['US', 'CA', 'EU', 'UK'],
    securityFeatures: ['mrz', 'rfid_chip', 'hologram', 'watermark']
  },
  state_id: {
    id: 'state_id',
    name: 'State ID Card',
    category: 'identity',
    requiredFields: ['first_name', 'last_name', 'date_of_birth', 'id_number', 'address', 'expiration_date'],
    supportedRegions: ['US'],
    securityFeatures: ['hologram', 'barcode', 'magnetic_stripe']
  },
  utility_bill: {
    id: 'utility_bill',
    name: 'Utility Bill',
    category: 'address',
    requiredFields: ['name', 'address', 'bill_date', 'service_provider', 'account_number'],
    supportedRegions: ['US', 'CA'],
    securityFeatures: ['company_logo', 'account_details']
  },
  bank_statement: {
    id: 'bank_statement',
    name: 'Bank Statement',
    category: 'financial',
    requiredFields: ['name', 'address', 'account_number', 'statement_date', 'bank_name'],
    supportedRegions: ['US', 'CA'],
    securityFeatures: ['bank_logo', 'account_details', 'routing_number']
  }
};

export interface DocumentUpload {
  identityId: string;
  documentType: string;
  files: UploadedFile[];
  metadata?: {
    ipAddress?: string;
    userAgent?: string;
    deviceId?: string;
    location?: {
      latitude: number;
      longitude: number;
      accuracy: number;
    };
  };
}

export interface UploadedFile {
  filename: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
  side?: 'front' | 'back';
}

export interface OCRResult {
  documentType: string;
  extractedFields: Record<string, any>;
  confidence: number;
  securityFeatures: {
    detected: string[];
    suspicious: string[];
    fraudIndicators: string[];
  };
  imageQuality: {
    resolution: { width: number; height: number };
    brightness: number;
    contrast: number;
    sharpness: number;
    glareDetected: boolean;
    blurDetected: boolean;
  };
  validationResults: {
    fieldValidation: Record<string, { valid: boolean; confidence: number; errors: string[] }>;
    formatValidation: { valid: boolean; errors: string[] };
    expirationCheck: { expired: boolean; expiresAt?: Date };
    crossFieldValidation: { valid: boolean; errors: string[] };
  };
}

export interface DocumentVerificationResult {
  verificationId: string;
  status: 'pending' | 'verified' | 'failed' | 'manual_review';
  confidence: number;
  ocrResults: OCRResult[];
  fraudScore: number;
  extractedIdentity: {
    firstName?: string;
    lastName?: string;
    dateOfBirth?: string;
    address?: {
      street1: string;
      street2?: string;
      city: string;
      state: string;
      zipCode: string;
      country: string;
    };
    documentNumber?: string;
    expirationDate?: string;
  };
  securityAssessment: {
    authenticityScore: number;
    tamperingDetected: boolean;
    digitalManipulation: boolean;
    photoSubstitution: boolean;
    securityFeaturesValid: boolean;
  };
  processedFiles: {
    originalId: string;
    processedId: string;
    thumbnailId: string;
    side: 'front' | 'back';
    fileSize: number;
    processingTime: number;
  }[];
}

/**
 * Document OCR and Processing Service
 */
export class DocumentOCRService {
  private static instance: DocumentOCRService;

  constructor() {
    if (DocumentOCRService.instance) {
      return DocumentOCRService.instance;
    }
    
    DocumentOCRService.instance = this;
  }

  /**
   * Process uploaded document with OCR and validation
   */
  async processDocument(upload: DocumentUpload): Promise<DocumentVerificationResult> {
    const startTime = Date.now();
    
    try {
      logger.info('Starting document processing', {
        identityId: upload.identityId,
        documentType: upload.documentType,
        fileCount: upload.files.length
      });

      // Validate document type
      const documentConfig = SUPPORTED_DOCUMENT_TYPES[upload.documentType];
      if (!documentConfig) {
        throw new Error(`Unsupported document type: ${upload.documentType}`);
      }

      // Process each uploaded file
      const processedFiles: any[] = [];
      const ocrResults: OCRResult[] = [];

      for (const file of upload.files) {
        // Validate file
        await this.validateUploadedFile(file);
        
        // Process image
        const processedImage = await this.preprocessImage(file);
        
        // Perform OCR
        const ocrResult = await this.performOCR(processedImage, documentConfig);
        ocrResults.push(ocrResult);
        
        // Store processed files
        const fileIds = await this.storeProcessedFiles(file, processedImage, upload.identityId);
        processedFiles.push({
          ...fileIds,
          side: file.side || 'front',
          fileSize: file.size,
          processingTime: Date.now() - startTime
        });
      }

      // Combine OCR results and validate
      const combinedResult = await this.combineOCRResults(ocrResults);
      
      // Extract identity information
      const extractedIdentity = this.extractIdentityFields(combinedResult);
      
      // Perform fraud detection
      const securityAssessment = await this.performSecurityAssessment(
        ocrResults, 
        upload.files, 
        documentConfig
      );
      
      // Calculate final confidence and status
      const { status, confidence, fraudScore } = this.calculateVerificationResult(
        combinedResult,
        securityAssessment
      );

      const result: DocumentVerificationResult = {
        verificationId: this.generateVerificationId(),
        status,
        confidence,
        ocrResults,
        fraudScore,
        extractedIdentity,
        securityAssessment,
        processedFiles
      };

      logger.info('Document processing completed', {
        identityId: upload.identityId,
        verificationId: result.verificationId,
        status: result.status,
        confidence: result.confidence,
        fraudScore: result.fraudScore,
        processingTime: Date.now() - startTime
      });

      return result;

    } catch (error) {
      logger.error('Document processing failed', {
        identityId: upload.identityId,
        documentType: upload.documentType,
        error: error instanceof Error ? error.message : 'Unknown error',
        processingTime: Date.now() - startTime
      });

      throw error;
    }
  }

  /**
   * Validate uploaded file format, size, and basic security
   */
  private async validateUploadedFile(file: UploadedFile): Promise<void> {
    // Check file size (max 10MB)
    const maxSize = 10 * 1024 * 1024;
    if (file.size > maxSize) {
      throw new Error(`File size exceeds maximum limit of ${maxSize / 1024 / 1024}MB`);
    }

    // Check MIME type
    const allowedTypes = ['image/jpeg', 'image/png', 'image/tiff', 'application/pdf'];
    if (!allowedTypes.includes(file.mimetype)) {
      throw new Error(`Unsupported file type: ${file.mimetype}`);
    }

    // Basic file header validation
    const header = file.buffer.subarray(0, 10).toString('hex');
    const validHeaders = {
      'image/jpeg': ['ffd8ff'],
      'image/png': ['89504e47'],
      'image/tiff': ['49492a00', '4d4d002a'],
      'application/pdf': ['255044462d']
    };

    const expectedHeaders = validHeaders[file.mimetype as keyof typeof validHeaders];
    if (expectedHeaders && !expectedHeaders.some(h => header.startsWith(h))) {
      throw new Error('File header does not match declared MIME type');
    }

    // Basic image validation for image files
    if (file.mimetype.startsWith('image/')) {
      // Simulate image metadata validation
      const mockWidth = 800 + Math.floor(Math.random() * 1200);
      const mockHeight = 600 + Math.floor(Math.random() * 800);

      // Minimum resolution check
      if (mockWidth < 300 || mockHeight < 200) {
        throw new Error('Image resolution too low for OCR processing');
      }

      // Maximum resolution check (security)
      if (mockWidth > 8000 || mockHeight > 8000) {
        throw new Error('Image resolution too high');
      }
    }
  }

  /**
   * Preprocess image for optimal OCR results
   */
  private async preprocessImage(file: UploadedFile): Promise<{
    processed: Buffer;
    metadata: any;
    quality: any;
  }> {
    try {
      // Simulate image processing
      await this.delay(500); // Simulate processing time

      // Mock processed image (in production, use sharp or similar)
      const processed = file.buffer;
      
      // Mock metadata
      const metadata = {
        width: 1200,
        height: 800,
        format: 'png',
        density: 300
      };

      // Calculate mock image quality metrics
      const quality = {
        resolution: { width: metadata.width, height: metadata.height },
        brightness: 0.5 + Math.random() * 0.3, // 0.5 to 0.8
        contrast: 0.6 + Math.random() * 0.3, // 0.6 to 0.9
        sharpness: 0.7 + Math.random() * 0.2, // 0.7 to 0.9
        glareDetected: Math.random() < 0.1, // 10% chance
        blurDetected: Math.random() < 0.15 // 15% chance
      };

      return {
        processed,
        metadata,
        quality
      };

    } catch (error) {
      throw new Error(`Image preprocessing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Perform OCR on processed image
   */
  private async performOCR(
    processedImage: { processed: Buffer; metadata: any; quality: any }, 
    documentConfig: DocumentType
  ): Promise<OCRResult> {
    try {
      // Simulate OCR processing
      await this.delay(2000); // Simulate OCR processing time

      let extractedFields: Record<string, any> = {};
      let confidence = 0.85 + Math.random() * 0.1; // 0.85 to 0.95

      // Mock extracted fields based on document type
      if (documentConfig.id === 'drivers_license') {
        extractedFields = {
          first_name: 'John',
          last_name: 'Doe',
          date_of_birth: '1990-01-15',
          license_number: 'D123456789',
          address: '123 Main St, Anytown, CA 12345',
          expiration_date: '2025-12-31'
        };
      } else if (documentConfig.id === 'passport') {
        extractedFields = {
          first_name: 'Jane',
          last_name: 'Smith',
          date_of_birth: '1985-05-20',
          passport_number: 'P123456789',
          nationality: 'US',
          expiration_date: '2030-05-20'
        };
      } else if (documentConfig.id === 'state_id') {
        extractedFields = {
          first_name: 'Bob',
          last_name: 'Johnson',
          date_of_birth: '1980-03-10',
          id_number: 'ID987654321',
          address: '456 Oak Ave, Somewhere, TX 54321',
          expiration_date: '2026-03-10'
        };
      }

      // Detect security features
      const securityFeatures = await this.detectSecurityFeatures(documentConfig);

      // Validate extracted fields
      const validationResults = this.validateExtractedFields(extractedFields, documentConfig);

      return {
        documentType: documentConfig.id,
        extractedFields,
        confidence,
        securityFeatures,
        imageQuality: processedImage.quality,
        validationResults
      };

    } catch (error) {
      throw new Error(`OCR processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Detect security features in document image
   */
  private async detectSecurityFeatures(
    documentConfig: DocumentType
  ): Promise<{
    detected: string[];
    suspicious: string[];
    fraudIndicators: string[];
  }> {
    // Mock implementation - in production, use specialized image analysis
    await this.delay(500);

    const detected: string[] = [];
    const suspicious: string[] = [];
    const fraudIndicators: string[] = [];

    // Simulate security feature detection based on document type
    for (const feature of documentConfig.securityFeatures) {
      if (Math.random() > 0.2) { // 80% chance of detecting expected features
        detected.push(feature);
      }
    }

    // Simulate some fraud detection
    if (Math.random() < 0.1) { // 10% chance of suspicious activity
      suspicious.push('unusual_font_consistency');
    }

    if (Math.random() < 0.05) { // 5% chance of fraud indicators
      fraudIndicators.push('potential_photo_substitution');
    }

    return { detected, suspicious, fraudIndicators };
  }

  /**
   * Validate extracted fields against document requirements
   */
  private validateExtractedFields(
    fields: Record<string, any>, 
    documentConfig: DocumentType
  ): OCRResult['validationResults'] {
    const fieldValidation: Record<string, { valid: boolean; confidence: number; errors: string[] }> = {};
    const formatErrors: string[] = [];
    let expired = false;
    let expiresAt: Date | undefined;

    // Validate required fields
    for (const requiredField of documentConfig.requiredFields) {
      const value = fields[requiredField];
      const validation = { valid: !!value, confidence: 0.9, errors: [] as string[] };

      if (!value) {
        validation.errors.push(`Required field ${requiredField} not found`);
        validation.valid = false;
        validation.confidence = 0;
      } else {
        // Field-specific validation
        if (requiredField.includes('date')) {
          const dateValidation = this.validateDateField(value);
          validation.valid = dateValidation.valid;
          validation.confidence = dateValidation.confidence;
          validation.errors = dateValidation.errors;

          if (requiredField === 'expiration_date' && dateValidation.date) {
            expiresAt = dateValidation.date;
            expired = dateValidation.date < new Date();
          }
        } else if (requiredField.includes('name')) {
          const nameValidation = this.validateNameField(value);
          validation.valid = nameValidation.valid;
          validation.confidence = nameValidation.confidence;
          validation.errors = nameValidation.errors;
        }
      }

      fieldValidation[requiredField] = validation;
    }

    // Cross-field validation
    const crossFieldErrors: string[] = [];
    if (fields.first_name && fields.last_name) {
      if (fields.first_name === fields.last_name) {
        crossFieldErrors.push('First name and last name are identical');
      }
    }

    return {
      fieldValidation,
      formatValidation: { valid: formatErrors.length === 0, errors: formatErrors },
      expirationCheck: { expired, ...(expiresAt && { expiresAt }) },
      crossFieldValidation: { valid: crossFieldErrors.length === 0, errors: crossFieldErrors }
    };
  }

  /**
   * Validate date field format and value
   */
  private validateDateField(value: string): {
    valid: boolean;
    confidence: number;
    errors: string[];
    date?: Date;
  } {
    const errors: string[] = [];
    let confidence = 0.9;
    let date: Date | undefined;

    // Try different date formats
    const formats = [
      /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/,
      /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/,
      /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2})$/
    ];

    let parsed = false;
    for (const format of formats) {
      const match = value.match(format);
      if (match) {
        try {
          // Parse based on format
          let year, month, day;
          if (format.source.startsWith('^\\(\\d{4}')) {
            [, year, month, day] = match;
          } else {
            [, month, day, year] = match;
            if (year.length === 2) {
              year = '20' + year; // Assume 2000s for 2-digit years
            }
          }

          date = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
          if (!isNaN(date.getTime())) {
            parsed = true;
            break;
          }
        } catch (error) {
          // Continue trying other formats
        }
      }
    }

    if (!parsed) {
      errors.push('Invalid date format');
      confidence = 0;
    } else if (date) {
      // Validate date range (reasonable birth dates, expiration dates, etc.)
      const now = new Date();
      const minDate = new Date(1900, 0, 1);
      const maxDate = new Date(now.getFullYear() + 50, 11, 31);

      if (date < minDate || date > maxDate) {
        errors.push('Date is outside reasonable range');
        confidence = 0.3;
      }
    }

    return {
      valid: errors.length === 0,
      confidence,
      errors,
      ...(date && { date })
    };
  }

  /**
   * Validate name field format
   */
  private validateNameField(value: string): {
    valid: boolean;
    confidence: number;
    errors: string[];
  } {
    const errors: string[] = [];
    let confidence = 0.9;

    // Basic name validation
    if (!/^[A-Za-z\s\-\'\.]+$/.test(value)) {
      errors.push('Name contains invalid characters');
      confidence = 0.2;
    }

    if (value.length < 2) {
      errors.push('Name is too short');
      confidence = 0.3;
    }

    if (value.length > 50) {
      errors.push('Name is too long');
      confidence = 0.5;
    }

    return {
      valid: errors.length === 0,
      confidence,
      errors
    };
  }

  /**
   * Combine multiple OCR results (for front/back of document)
   */
  private async combineOCRResults(
    ocrResults: OCRResult[]
  ): Promise<OCRResult> {
    if (ocrResults.length === 1) {
      return ocrResults[0];
    }

    // Combine fields from multiple sides
    const combinedFields: Record<string, any> = {};
    let totalConfidence = 0;
    const allDetectedFeatures: string[] = [];
    const allSuspicious: string[] = [];
    const allFraudIndicators: string[] = [];

    for (const result of ocrResults) {
      Object.assign(combinedFields, result.extractedFields);
      totalConfidence += result.confidence;
      allDetectedFeatures.push(...result.securityFeatures.detected);
      allSuspicious.push(...result.securityFeatures.suspicious);
      allFraudIndicators.push(...result.securityFeatures.fraudIndicators);
    }

    const avgConfidence = totalConfidence / ocrResults.length;

    // Use the first result as base and combine
    const baseResult = ocrResults[0];
    return {
      ...baseResult,
      extractedFields: combinedFields,
      confidence: avgConfidence,
      securityFeatures: {
        detected: [...new Set(allDetectedFeatures)],
        suspicious: [...new Set(allSuspicious)],
        fraudIndicators: [...new Set(allFraudIndicators)]
      }
    };
  }

  /**
   * Extract identity information from OCR results
   */
  private extractIdentityFields(
    ocrResult: OCRResult
  ): DocumentVerificationResult['extractedIdentity'] {
    const fields = ocrResult.extractedFields;
    const identity: DocumentVerificationResult['extractedIdentity'] = {};

    // Map OCR fields to identity fields
    if (fields.first_name) identity.firstName = fields.first_name;
    if (fields.last_name) identity.lastName = fields.last_name;
    if (fields.date_of_birth) identity.dateOfBirth = fields.date_of_birth;
    
    // Document-specific fields
    if (fields.license_number) identity.documentNumber = fields.license_number;
    if (fields.passport_number) identity.documentNumber = fields.passport_number;
    if (fields.id_number) identity.documentNumber = fields.id_number;
    if (fields.expiration_date) identity.expirationDate = fields.expiration_date;

    // Address extraction (if present)
    if (fields.address) {
      // Parse address string
      const addressMatch = fields.address.match(/(.+?),\s*(.+?),\s*([A-Z]{2})\s+(\d{5})/);
      if (addressMatch) {
        identity.address = {
          street1: addressMatch[1],
          city: addressMatch[2],
          state: addressMatch[3],
          zipCode: addressMatch[4],
          country: 'US'
        };
      }
    }

    return identity;
  }

  /**
   * Perform comprehensive security assessment
   */
  private async performSecurityAssessment(
    ocrResults: OCRResult[],
    files: UploadedFile[],
    documentConfig: DocumentType
  ): Promise<DocumentVerificationResult['securityAssessment']> {
    let authenticityScore = 0.9;
    let tamperingDetected = false;
    let digitalManipulation = false;
    let photoSubstitution = false;
    let securityFeaturesValid = true;

    // Analyze security features across all OCR results
    for (const result of ocrResults) {
      if (result.securityFeatures.fraudIndicators.length > 0) {
        authenticityScore -= 0.3;
        if (result.securityFeatures.fraudIndicators.includes('potential_photo_substitution')) {
          photoSubstitution = true;
        }
      }

      if (result.securityFeatures.suspicious.length > 0) {
        authenticityScore -= 0.1;
        tamperingDetected = true;
      }

      // Check if required security features were detected
      const requiredFeatures = documentConfig.securityFeatures;
      const detectedFeatures = result.securityFeatures.detected;
      const missingFeatures = requiredFeatures.filter(f => !detectedFeatures.includes(f));
      
      if (missingFeatures.length > 0) {
        securityFeaturesValid = false;
        authenticityScore -= 0.2;
      }
    }

    // Image metadata analysis for digital manipulation
    for (const _file of files) {
      try {
        // Mock EXIF analysis
        if (Math.random() < 0.05) { // 5% chance of detecting editing software
          digitalManipulation = true;
          authenticityScore -= 0.4;
        }
      } catch (error) {
        // Metadata analysis failed, slightly suspicious
        authenticityScore -= 0.05;
      }
    }

    // Ensure score bounds
    authenticityScore = Math.max(0, Math.min(1, authenticityScore));

    return {
      authenticityScore,
      tamperingDetected,
      digitalManipulation,
      photoSubstitution,
      securityFeaturesValid
    };
  }

  /**
   * Calculate final verification result based on all factors
   */
  private calculateVerificationResult(
    ocrResult: OCRResult,
    securityAssessment: DocumentVerificationResult['securityAssessment']
  ): { status: DocumentVerificationResult['status']; confidence: number; fraudScore: number } {
    
    let confidence = ocrResult.confidence;
    let fraudScore = 1 - securityAssessment.authenticityScore;

    // Adjust confidence based on validation results
    const validationResults = ocrResult.validationResults;
    const fieldValidationScore = Object.values(validationResults.fieldValidation)
      .reduce((sum, field) => sum + (field.valid ? field.confidence : 0), 0) / 
      Object.keys(validationResults.fieldValidation).length;

    confidence = (confidence + fieldValidationScore) / 2;

    // Check for automatic failure conditions
    if (fraudScore > 0.7 || securityAssessment.photoSubstitution || 
        validationResults.expirationCheck.expired) {
      return { status: 'failed', confidence, fraudScore };
    }

    // Check for manual review conditions
    if (fraudScore > 0.3 || confidence < 0.6 || 
        securityAssessment.tamperingDetected || securityAssessment.digitalManipulation) {
      return { status: 'manual_review', confidence, fraudScore };
    }

    // Check for automatic verification
    if (confidence > 0.8 && fraudScore < 0.2 && securityAssessment.securityFeaturesValid) {
      return { status: 'verified', confidence, fraudScore };
    }

    // Default to pending for further processing
    return { status: 'pending', confidence, fraudScore };
  }

  /**
   * Store processed document files
   */
  private async storeProcessedFiles(
    originalFile: UploadedFile,
    processedImage: { processed: Buffer; metadata: any; quality: any },
    identityId: string
  ): Promise<{
    originalId: string;
    processedId: string;
    thumbnailId: string;
  }> {
    // Generate secure file IDs
    const originalId = this.generateFileId();
    const processedId = this.generateFileId();
    const thumbnailId = this.generateFileId();

    // Mock thumbnail creation
    const mockThumbnailSize = 15000; // 15KB

    // In production, store files in secure cloud storage (S3, etc.)
    // For now, we'll simulate storage
    logger.info('Storing document files', {
      identityId,
      originalId,
      processedId,
      thumbnailId,
      originalSize: originalFile.size,
      processedSize: processedImage.processed.length,
      thumbnailSize: mockThumbnailSize
    });

    return { originalId, processedId, thumbnailId };
  }

  /**
   * Generate unique file ID
   */
  private generateFileId(): string {
    return 'file_' + crypto.randomBytes(16).toString('hex');
  }

  /**
   * Generate unique verification ID
   */
  private generateVerificationId(): string {
    return 'docver_' + crypto.randomBytes(16).toString('hex');
  }

  /**
   * Utility delay function
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Export singleton instance
export const documentOCRService = new DocumentOCRService();
