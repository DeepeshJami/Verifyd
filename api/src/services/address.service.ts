import { prisma } from '../utils/prisma';
import { ProofPackService } from './proofpack.service';
import { uspsValidator, USPSAddress, USPSValidationResponse } from './usps-validation.service';
import { logger } from '../utils/logger';

export interface CreateAddressData {
  identityId: string;
  street1: string;
  street2?: string;
  city: string;
  state: string;
  zipCode: string;
  country?: string;
  effectiveAt?: Date;
}

export interface UpdateAddressData {
  street1?: string;
  street2?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  country?: string;
  effectiveAt?: Date;
}

export class AddressService {
  /**
   * Create a new address version
   */
  static async create(
    data: CreateAddressData, 
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    const identity = await prisma.identity.findUnique({
      where: { id: data.identityId },
      include: {
        addresses: {
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
    });

    if (!identity) {
      throw new Error('Identity not found');
    }

    const nextVersion = identity.addresses.length > 0 ? identity.addresses[0].version + 1 : 1;
    const isImmediate = !data.effectiveAt || data.effectiveAt <= new Date();

    if (isImmediate) {
      // Mark previous addresses as not current
      await prisma.address.updateMany({
        where: { 
          identityId: data.identityId,
          isCurrent: true,
        },
        data: { isCurrent: false },
      });
    }

    const address = await prisma.address.create({
      data: {
        identityId: data.identityId,
        version: nextVersion,
        street1: data.street1,
        street2: data.street2 || null,
        city: data.city,
        state: data.state,
        zipCode: data.zipCode,
        country: data.country || 'US',
        isCurrent: isImmediate,
        effectiveAt: data.effectiveAt || new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        identityId: data.identityId,
        action: isImmediate ? 'address.created' : 'address.scheduled',
        actor: opts?.actor || 'user',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        metadata: {
          addressId: address.id,
          version: nextVersion,
          effectiveAt: address.effectiveAt,
          immediate: isImmediate,
        },
      },
    });

    // Create proof pack if immediate (scheduled ones get proof pack when processed)
    if (isImmediate) {
      await ProofPackService.createForAddressChange(
        data.identityId,
        identity.version, // Use current identity version
        {
          addressId: address.id,
          version: nextVersion,
          street1: address.street1,
          street2: address.street2,
          city: address.city,
          state: address.state,
          zipCode: address.zipCode,
          country: address.country,
        },
        {
          previousAddressVersion: nextVersion - 1,
          actor: opts?.actor || 'user',
          immediate: true,
        }
      );
    }

    return address;
  }

  /**
   * Get current address for an identity
   */
  static async getCurrent(identityId: string) {
    return prisma.address.findFirst({
      where: { 
        identityId,
        isCurrent: true,
      },
      orderBy: { effectiveAt: 'desc' },
    });
  }

  /**
   * Get address history for an identity
   */
  static async getHistory(identityId: string) {
    return prisma.address.findMany({
      where: { identityId },
      orderBy: { effectiveAt: 'desc' },
    });
  }

  /**
   * Update an existing address (creates new version)
   */
  static async update(
    identityId: string,
    data: UpdateAddressData,
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    const currentAddress = await this.getCurrent(identityId);
    if (!currentAddress) {
      throw new Error('No current address found');
    }

    const baseData = {
      identityId,
      street1: data.street1 || currentAddress.street1,
      city: data.city || currentAddress.city,
      state: data.state || currentAddress.state,
      zipCode: data.zipCode || currentAddress.zipCode,
      country: data.country || currentAddress.country,
    };

    const newAddressData: CreateAddressData = {
      ...baseData,
      ...(data.effectiveAt && { effectiveAt: data.effectiveAt }),
    };

    // Only include street2 if it's provided or exists in current address
    if (data.street2 !== undefined) {
      newAddressData.street2 = data.street2;
    } else if (currentAddress.street2) {
      newAddressData.street2 = currentAddress.street2;
    }

    return this.create(newAddressData, opts);
  }

  /**
   * Process pending address changes that are now effective
   */
  static async processPendingChanges() {
    const now = new Date();
    
    // Find addresses that should become current
    const pendingAddresses = await prisma.address.findMany({
      where: {
        isCurrent: false,
        effectiveAt: { lte: now },
      },
      include: {
        identity: {
          select: { id: true },
        },
      },
    });

    const results = [];
    for (const address of pendingAddresses) {
      // Mark previous addresses as not current
      await prisma.address.updateMany({
        where: { 
          identityId: address.identityId,
          isCurrent: true,
        },
        data: { isCurrent: false },
      });

      // Mark this address as current
      await prisma.address.update({
        where: { id: address.id },
        data: { isCurrent: true },
      });

      await prisma.auditLog.create({
        data: {
          identityId: address.identityId,
          action: 'address.applied',
          actor: 'system',
          metadata: {
            addressId: address.id,
            version: address.version,
            appliedAt: now,
            scheduledFor: address.effectiveAt,
          },
        },
      });

      // Get current identity for proof pack
      const identity = await prisma.identity.findUnique({
        where: { id: address.identityId },
      });

      if (identity) {
        // Create proof pack for the scheduled address change
        await ProofPackService.createForAddressChange(
          address.identityId,
          identity.version,
          {
            addressId: address.id,
            version: address.version,
            street1: address.street1,
            street2: address.street2,
            city: address.city,
            state: address.state,
            zipCode: address.zipCode,
            country: address.country,
          },
          {
            scheduledFor: address.effectiveAt,
            appliedAt: now,
            actor: 'system',
          }
        );
      }

      results.push({ 
        identityId: address.identityId, 
        addressId: address.id, 
        applied: true 
      });
    }

    return results;
  }

  /**
   * Delete an address (soft delete)
   */
  static async delete(
    addressId: string, 
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    const address = await prisma.address.findUnique({
      where: { id: addressId },
    });

    if (!address) {
      throw new Error('Address not found');
    }

    // For now, we'll do a hard delete, but you might want soft delete in production
    await prisma.auditLog.create({
      data: {
        identityId: address.identityId,
        action: 'address.deleted',
        actor: opts?.actor || 'user',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        metadata: {
          addressId: address.id,
          version: address.version,
          deletedAt: new Date(),
        },
      },
    });

    await prisma.address.delete({
      where: { id: addressId },
    });

    return { deleted: true };
  }

  /**
   * Validate address data (basic validation)
   */
  static validateAddress(data: Partial<CreateAddressData>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!data.street1?.trim()) {
      errors.push('Street address is required');
    }

    if (!data.city?.trim()) {
      errors.push('City is required');
    }

    if (!data.state?.trim()) {
      errors.push('State is required');
    }

    if (!data.zipCode?.trim()) {
      errors.push('ZIP code is required');
    }

    // Basic ZIP code validation for US
    if (data.country === 'US' || !data.country) {
      const zipPattern = /^\d{5}(-\d{4})?$/;
      if (data.zipCode && !zipPattern.test(data.zipCode)) {
        errors.push('Invalid ZIP code format');
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Validate address using USPS API (for standalone validation without creating address record)
   */
  static async validateAddressOnly(addressData: {
    street1: string;
    street2?: string;
    city: string;
    state: string;
    zipCode: string;
    country?: string;
  }): Promise<{
    isValid: boolean;
    standardizedAddress?: USPSAddress;
    validation: USPSValidationResponse;
    suggestions?: USPSAddress[];
  }> {
    try {
      logger.info('Validating address with USPS (standalone)', {
        street1: addressData.street1,
        city: addressData.city,
        state: addressData.state,
        zipCode: addressData.zipCode
      });

      const uspsAddress: USPSAddress = {
        street1: addressData.street1,
        city: addressData.city,
        state: addressData.state,
        zipCode: addressData.zipCode
      };
      
      if (addressData.street2) {
        uspsAddress.street2 = addressData.street2;
      }

      const validation = await uspsValidator.validateAddress(uspsAddress);

      const result: {
        isValid: boolean;
        standardizedAddress?: USPSAddress;
        validation: USPSValidationResponse;
        suggestions?: USPSAddress[];
      } = {
        isValid: validation.isValid,
        validation
      };

      if (validation.standardizedAddress) {
        result.standardizedAddress = validation.standardizedAddress;
      }

      if (validation.suggestions) {
        result.suggestions = validation.suggestions;
      }

      return result;

    } catch (error) {
      logger.error('USPS validation failed (standalone)', {
        error: error instanceof Error ? error.message : 'Unknown error',
        address: addressData
      });

      return {
        isValid: false,
        validation: {
          isValid: false,
          isStandardized: false,
          confidence: 'low',
          errors: ['USPS validation service unavailable']
        }
      };
    }
  }
  static async validateWithUSPS(data: CreateAddressData): Promise<{
    isValid: boolean;
    standardizedAddress?: USPSAddress;
    validation: USPSValidationResponse;
    suggestions?: USPSAddress[];
  }> {
    try {
      logger.info('Validating address with USPS', {
        street1: data.street1,
        city: data.city,
        state: data.state,
        zipCode: data.zipCode
      });

      const uspsAddress: USPSAddress = {
        street1: data.street1,
        city: data.city,
        state: data.state,
        zipCode: data.zipCode
      };
      
      if (data.street2) {
        uspsAddress.street2 = data.street2;
      }

      const validation = await uspsValidator.validateAddress(uspsAddress);

      const result: {
        isValid: boolean;
        standardizedAddress?: USPSAddress;
        validation: USPSValidationResponse;
        suggestions?: USPSAddress[];
      } = {
        isValid: validation.isValid,
        validation
      };

      if (validation.standardizedAddress) {
        result.standardizedAddress = validation.standardizedAddress;
      }

      if (validation.suggestions) {
        result.suggestions = validation.suggestions;
      }

      return result;

    } catch (error) {
      logger.error('USPS validation failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        address: data
      });

      return {
        isValid: false,
        validation: {
          isValid: false,
          isStandardized: false,
          confidence: 'low',
          errors: ['USPS validation service unavailable']
        }
      };
    }
  }

  /**
   * Create address with USPS validation
   */
  static async createWithValidation(
    data: CreateAddressData,
    opts?: { 
      requestId?: string; 
      ipAddress?: string; 
      actor?: string;
      skipUSPSValidation?: boolean;
      useStandardizedAddress?: boolean;
    }
  ) {
    // Basic validation first
    const basicValidation = this.validateAddress(data);
    if (!basicValidation.valid) {
      throw new Error(`Address validation failed: ${basicValidation.errors.join(', ')}`);
    }

    let finalAddressData = data;
    let uspsValidation: USPSValidationResponse | null = null;

    // USPS validation for US addresses
    if (!opts?.skipUSPSValidation && (data.country === 'US' || !data.country)) {
      try {
        const uspsResult = await this.validateWithUSPS(data);
        uspsValidation = uspsResult.validation;

        // Use standardized address if requested and available
        if (opts?.useStandardizedAddress && uspsResult.standardizedAddress) {
          const standardized = uspsResult.standardizedAddress;
          finalAddressData = {
            ...data,
            street1: standardized.street1,
            city: standardized.city,
            state: standardized.state,
            zipCode: standardized.zipCode + (standardized.zip4 ? `-${standardized.zip4}` : '')
          };
          
          if (standardized.street2) {
            finalAddressData.street2 = standardized.street2;
          }

          logger.info('Using USPS standardized address', {
            original: data,
            standardized: finalAddressData
          });
        }

        // Log validation results
        logger.info('USPS validation completed', {
          isValid: uspsValidation.isValid,
          confidence: uspsValidation.confidence,
          dpvConfirmation: uspsValidation.dpvConfirmation
        });

      } catch (error) {
        logger.warn('USPS validation failed, proceeding with basic validation', {
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    // Create the address
    const address = await this.create(finalAddressData, opts);

    // Store USPS validation results if available
    if (uspsValidation) {
      await this.storeValidationResults(address.id, uspsValidation, opts);
    }

    return {
      ...address,
      uspsValidation
    };
  }

  /**
   * Store USPS validation results for audit and future reference
   */
  private static async storeValidationResults(
    addressId: string,
    validation: USPSValidationResponse,
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    try {
      // Store validation results in audit log
      await prisma.auditLog.create({
        data: {
          identityId: null, // Will be filled by the calling context
          action: 'address.usps_validated',
          actor: opts?.actor || 'system',
          requestId: opts?.requestId || null,
          ipAddress: opts?.ipAddress || null,
          metadata: {
            addressId,
            uspsValidation: {
              isValid: validation.isValid,
              isStandardized: validation.isStandardized,
              confidence: validation.confidence,
              dpvConfirmation: validation.dpvConfirmation,
              dpvVacant: validation.dpvVacant,
              dpvCmra: validation.dpvCmra,
              carrierRoute: validation.carrierRoute,
              footnotes: validation.footnotes,
              errors: validation.errors
            }
          }
        }
      });

      logger.debug('USPS validation results stored', {
        addressId,
        isValid: validation.isValid,
        confidence: validation.confidence
      });

    } catch (error) {
      logger.error('Failed to store USPS validation results', {
        error: error instanceof Error ? error.message : 'Unknown error',
        addressId
      });
    }
  }

  /**
   * Get address deliverability status
   */
  static async checkDeliverability(addressId: string): Promise<{
    isDeliverable: boolean;
    isVacant: boolean;
    isCMRA: boolean;
    confidence: 'high' | 'medium' | 'low';
    lastChecked?: Date;
  }> {
    try {
      const address = await prisma.address.findUnique({
        where: { id: addressId }
      });

      if (!address) {
        throw new Error('Address not found');
      }

      const uspsAddress: USPSAddress = {
        street1: address.street1,
        city: address.city,
        state: address.state,
        zipCode: address.zipCode
      };
      
      if (address.street2) {
        uspsAddress.street2 = address.street2;
      }

      const deliverability = await uspsValidator.isAddressDeliverable(uspsAddress);

      return {
        ...deliverability,
        lastChecked: new Date()
      };

    } catch (error) {
      logger.error('Deliverability check failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        addressId
      });

      return {
        isDeliverable: false,
        isVacant: false,
        isCMRA: false,
        confidence: 'low'
      };
    }
  }

  /**
   * Batch validate multiple addresses
   */
  static async validateBatch(addresses: CreateAddressData[]): Promise<{
    results: Array<{
      originalAddress: CreateAddressData;
      validation: USPSValidationResponse;
      isValid: boolean;
    }>;
    summary: {
      total: number;
      valid: number;
      invalid: number;
      processingTime: number;
    };
  }> {
    const startTime = Date.now();
    
    try {
      const uspsAddresses = addresses.map(addr => ({
        address: {
          street1: addr.street1,
          street2: addr.street2,
          city: addr.city,
          state: addr.state,
          zipCode: addr.zipCode
        } as USPSAddress
      }));

      const batchResult = await uspsValidator.validateAddressBatch({
        addresses: uspsAddresses,
        includeOptionalData: true
      });

      const results = addresses.map((addr, index) => ({
        originalAddress: addr,
        validation: batchResult.results[index],
        isValid: batchResult.results[index].isValid
      }));

      const processingTime = Date.now() - startTime;

      logger.info('Batch address validation completed', {
        total: addresses.length,
        valid: batchResult.totalValid,
        invalid: batchResult.totalInvalid,
        processingTime
      });

      return {
        results,
        summary: {
          total: addresses.length,
          valid: batchResult.totalValid,
          invalid: batchResult.totalInvalid,
          processingTime
        }
      };

    } catch (error) {
      logger.error('Batch address validation failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        batchSize: addresses.length
      });

      const processingTime = Date.now() - startTime;
      
      return {
        results: addresses.map(addr => ({
          originalAddress: addr,
          validation: {
            isValid: false,
            isStandardized: false,
            confidence: 'low',
            errors: ['Batch validation service unavailable']
          },
          isValid: false
        })),
        summary: {
          total: addresses.length,
          valid: 0,
          invalid: addresses.length,
          processingTime
        }
      };
    }
  }
}
