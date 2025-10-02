/**
 * Module 15: USPS Address Validation Service
 * 
 * Provides comprehensive USPS address validation and standardization
 * using the USPS Web Tools API for real-time address verification.
 */

import { logger } from '../utils/logger';

// USPS API Configuration
const USPS_CONFIG = {
  BASE_URL: 'https://secure.shippingapis.com/ShippingAPI.dll',
  // In production, this should be stored in environment variables
  USER_ID: process.env.USPS_USER_ID || 'YOUR_USPS_USER_ID',
  TIMEOUT: 10000, // 10 seconds
  RETRY_ATTEMPTS: 3,
  RETRY_DELAY: 1000, // 1 second
};

// Address validation interfaces
export interface USPSAddress {
  street1: string;
  street2?: string;
  city: string;
  state: string;
  zipCode: string;
  zip4?: string;
}

export interface USPSValidationRequest {
  address: USPSAddress;
  revision?: number;
}

export interface USPSValidationResponse {
  isValid: boolean;
  isStandardized: boolean;
  standardizedAddress?: USPSAddress;
  dpvConfirmation?: 'Y' | 'N' | 'S' | 'D';
  dpvCmra?: 'Y' | 'N';
  dpvVacant?: 'Y' | 'N';
  carrierRoute?: string;
  footnotes?: string[];
  errors?: string[];
  confidence: 'high' | 'medium' | 'low';
  suggestions?: USPSAddress[];
}

export interface USPSBatchValidationRequest {
  addresses: USPSValidationRequest[];
  includeOptionalData?: boolean;
}

export interface USPSBatchValidationResponse {
  results: USPSValidationResponse[];
  totalProcessed: number;
  totalValid: number;
  totalInvalid: number;
  processingTime: number;
}

// Address standardization and validation class
export class USPSAddressValidator {
  private static instance: USPSAddressValidator;
  private requestCount: number = 0;
  private lastRequestTime: number = 0;
  private rateLimitDelay: number = 100; // Minimum delay between requests

  constructor() {
    if (USPSAddressValidator.instance) {
      return USPSAddressValidator.instance;
    }
    USPSAddressValidator.instance = this;
  }

  /**
   * Validate and standardize a single address using USPS API
   */
  async validateAddress(address: USPSAddress): Promise<USPSValidationResponse> {
    try {
      await this.enforceRateLimit();
      
      logger.info('Validating address with USPS', {
        street1: address.street1,
        city: address.city,
        state: address.state,
        zipCode: address.zipCode
      });

      // Build USPS XML request
      const xmlRequest = this.buildAddressValidationXML(address);
      
      // Make API request with retry logic
      const xmlResponse = await this.makeUSPSRequest('Verify', xmlRequest);
      
      // Parse and validate response
      const validationResult = this.parseAddressValidationResponse(xmlResponse);
      
      logger.info('USPS validation completed', {
        isValid: validationResult.isValid,
        confidence: validationResult.confidence,
        standardized: validationResult.isStandardized
      });

      return validationResult;

    } catch (error) {
      logger.error('USPS address validation failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        address: address
      });

      return {
        isValid: false,
        isStandardized: false,
        confidence: 'low',
        errors: [error instanceof Error ? error.message : 'Validation service unavailable']
      };
    }
  }

  /**
   * Validate multiple addresses in batch
   */
  async validateAddressBatch(request: USPSBatchValidationRequest): Promise<USPSBatchValidationResponse> {
    const startTime = Date.now();
    const results: USPSValidationResponse[] = [];
    let validCount = 0;

    logger.info('Starting batch address validation', {
      batchSize: request.addresses.length,
      includeOptionalData: request.includeOptionalData
    });

    // Process addresses in batches of 5 (USPS limit)
    const batchSize = 5;
    for (let i = 0; i < request.addresses.length; i += batchSize) {
      const batch = request.addresses.slice(i, i + batchSize);
      
      try {
        // Build batch XML request
        const xmlRequest = this.buildBatchValidationXML(batch, request.includeOptionalData);
        
        // Make API request
        const xmlResponse = await this.makeUSPSRequest('Verify', xmlRequest);
        
        // Parse batch response
        const batchResults = this.parseBatchValidationResponse(xmlResponse);
        results.push(...batchResults);
        
        validCount += batchResults.filter(r => r.isValid).length;
        
      } catch (error) {
        logger.error('Batch validation failed for batch', {
          batchIndex: Math.floor(i / batchSize),
          error: error instanceof Error ? error.message : 'Unknown error'
        });
        
        // Add error results for failed batch
        for (const _ of batch) {
          results.push({
            isValid: false,
            isStandardized: false,
            confidence: 'low',
            errors: ['Batch validation service error']
          });
        }
      }
      
      // Rate limiting between batches
      if (i + batchSize < request.addresses.length) {
        await this.delay(this.rateLimitDelay * 2);
      }
    }

    const processingTime = Date.now() - startTime;
    
    logger.info('Batch validation completed', {
      totalProcessed: results.length,
      totalValid: validCount,
      totalInvalid: results.length - validCount,
      processingTime
    });

    return {
      results,
      totalProcessed: results.length,
      totalValid: validCount,
      totalInvalid: results.length - validCount,
      processingTime
    };
  }

  /**
   * Get ZIP+4 code for an address
   */
  async getZipPlus4(address: USPSAddress): Promise<{ zipCode: string; zip4?: string; isValid: boolean }> {
    try {
      const validation = await this.validateAddress(address);
      
      if (validation.isValid && validation.standardizedAddress) {
        const result: { zipCode: string; zip4?: string; isValid: boolean } = {
          zipCode: validation.standardizedAddress.zipCode,
          isValid: true
        };
        
        if (validation.standardizedAddress.zip4) {
          result.zip4 = validation.standardizedAddress.zip4;
        }
        
        return result;
      }
      
      return {
        zipCode: address.zipCode,
        isValid: false
      };
      
    } catch (error) {
      logger.error('ZIP+4 lookup failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        address
      });
      
      return {
        zipCode: address.zipCode,
        isValid: false
      };
    }
  }

  /**
   * Check if address is deliverable (DPV - Delivery Point Validation)
   */
  async isAddressDeliverable(address: USPSAddress): Promise<{
    isDeliverable: boolean;
    isVacant: boolean;
    isCMRA: boolean; // Commercial Mail Receiving Agency
    carrierRoute?: string;
    confidence: 'high' | 'medium' | 'low';
  }> {
    try {
      const validation = await this.validateAddress(address);
      
      return {
        isDeliverable: validation.dpvConfirmation === 'Y',
        isVacant: validation.dpvVacant === 'Y',
        isCMRA: validation.dpvCmra === 'Y',
        ...(validation.carrierRoute && { carrierRoute: validation.carrierRoute }),
        confidence: validation.confidence
      };
      
    } catch (error) {
      logger.error('Address deliverability check failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        address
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
   * Standardize address format without full validation
   */
  standardizeAddressFormat(address: USPSAddress): USPSAddress {
    const result: USPSAddress = {
      street1: this.standardizeStreetAddress(address.street1),
      city: this.standardizeCityName(address.city),
      state: this.standardizeStateName(address.state),
      zipCode: this.standardizeZipCode(address.zipCode)
    };
    
    if (address.street2) {
      result.street2 = this.standardizeStreetAddress(address.street2);
    }
    
    if (address.zip4) {
      result.zip4 = address.zip4;
    }
    
    return result;
  }

  /**
   * Build XML request for single address validation
   */
  private buildAddressValidationXML(address: USPSAddress): string {
    return `
      <AddressValidateRequest USERID="${USPS_CONFIG.USER_ID}">
        <Revision>1</Revision>
        <Address ID="0">
          <Address1>${this.escapeXML(address.street2 || '')}</Address1>
          <Address2>${this.escapeXML(address.street1)}</Address2>
          <City>${this.escapeXML(address.city)}</City>
          <State>${this.escapeXML(address.state)}</State>
          <Zip5>${this.escapeXML(address.zipCode.substring(0, 5))}</Zip5>
          <Zip4>${this.escapeXML(address.zip4 || '')}</Zip4>
        </Address>
      </AddressValidateRequest>
    `.trim();
  }

  /**
   * Build XML request for batch validation
   */
  private buildBatchValidationXML(addresses: USPSValidationRequest[], includeOptional: boolean = false): string {
    const addressElements = addresses.map((req, index) => `
      <Address ID="${index}">
        <Address1>${this.escapeXML(req.address.street2 || '')}</Address1>
        <Address2>${this.escapeXML(req.address.street1)}</Address2>
        <City>${this.escapeXML(req.address.city)}</City>
        <State>${this.escapeXML(req.address.state)}</State>
        <Zip5>${this.escapeXML(req.address.zipCode.substring(0, 5))}</Zip5>
        <Zip4>${this.escapeXML(req.address.zip4 || '')}</Zip4>
      </Address>
    `).join('');

    return `
      <AddressValidateRequest USERID="${USPS_CONFIG.USER_ID}">
        <Revision>${includeOptional ? '1' : '1'}</Revision>
        ${addressElements}
      </AddressValidateRequest>
    `.trim();
  }

  /**
   * Make HTTP request to USPS API with retry logic
   */
  private async makeUSPSRequest(api: string, xmlRequest: string): Promise<string> {
    const url = `${USPS_CONFIG.BASE_URL}?API=${api}&XML=${encodeURIComponent(xmlRequest)}`;
    
    for (let attempt = 1; attempt <= USPS_CONFIG.RETRY_ATTEMPTS; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), USPS_CONFIG.TIMEOUT);
        
        const response = await fetch(url, {
          method: 'GET',
          signal: controller.signal,
          headers: {
            'User-Agent': 'Verifyd/1.0',
          }
        });
        
        clearTimeout(timeoutId);
        
        if (!response.ok) {
          throw new Error(`USPS API error: ${response.status} ${response.statusText}`);
        }
        
        const xmlResponse = await response.text();
        
        // Check for USPS API errors in response
        if (xmlResponse.includes('<Error>')) {
          const errorMatch = xmlResponse.match(/<Description>(.*?)<\/Description>/);
          const errorMessage = errorMatch ? errorMatch[1] : 'Unknown USPS API error';
          throw new Error(`USPS API error: ${errorMessage}`);
        }
        
        return xmlResponse;
        
      } catch (error) {
        logger.warn(`USPS API attempt ${attempt} failed`, {
          error: error instanceof Error ? error.message : 'Unknown error',
          attempt,
          maxAttempts: USPS_CONFIG.RETRY_ATTEMPTS
        });
        
        if (attempt === USPS_CONFIG.RETRY_ATTEMPTS) {
          throw error;
        }
        
        // Exponential backoff
        await this.delay(USPS_CONFIG.RETRY_DELAY * Math.pow(2, attempt - 1));
      }
    }
    
    throw new Error('Max retry attempts exceeded');
  }

  /**
   * Parse single address validation response
   */
  private parseAddressValidationResponse(xmlResponse: string): USPSValidationResponse {
    try {
      // Extract address data from XML
      const address2Match = xmlResponse.match(/<Address2>(.*?)<\/Address2>/);
      const address1Match = xmlResponse.match(/<Address1>(.*?)<\/Address1>/);
      const cityMatch = xmlResponse.match(/<City>(.*?)<\/City>/);
      const stateMatch = xmlResponse.match(/<State>(.*?)<\/State>/);
      const zip5Match = xmlResponse.match(/<Zip5>(.*?)<\/Zip5>/);
      const zip4Match = xmlResponse.match(/<Zip4>(.*?)<\/Zip4>/);
      
      // Extract DPV and optional data
      const dpvConfirmationMatch = xmlResponse.match(/<DPVConfirmation>(.*?)<\/DPVConfirmation>/);
      const dpvCmraMatch = xmlResponse.match(/<DPVCMRA>(.*?)<\/DPVCMRA>/);
      const dpvVacantMatch = xmlResponse.match(/<DPVVacant>(.*?)<\/DPVVacant>/);
      const carrierRouteMatch = xmlResponse.match(/<CarrierRoute>(.*?)<\/CarrierRoute>/);
      const footnotesMatch = xmlResponse.match(/<Footnotes>(.*?)<\/Footnotes>/);
      
      if (!address2Match || !cityMatch || !stateMatch || !zip5Match) {
        return {
          isValid: false,
          isStandardized: false,
          confidence: 'low',
          errors: ['Invalid response from USPS API']
        };
      }
      
      const standardizedAddress: USPSAddress = {
        street1: address2Match[1],
        city: cityMatch[1],
        state: stateMatch[1],
        zipCode: zip5Match[1]
      };
      
      if (address1Match && address1Match[1]) {
        standardizedAddress.street2 = address1Match[1];
      }
      
      if (zip4Match && zip4Match[1]) {
        standardizedAddress.zip4 = zip4Match[1];
      }
      
      const dpvConfirmation = dpvConfirmationMatch ? dpvConfirmationMatch[1] as 'Y' | 'N' | 'S' | 'D' : undefined;
      const isValid = dpvConfirmation === 'Y' || dpvConfirmation === 'S';
      const confidence = this.calculateConfidence(dpvConfirmation, footnotesMatch?.[1]);
      
      const result: USPSValidationResponse = {
        isValid,
        isStandardized: true,
        standardizedAddress,
        confidence
      };
      
      if (dpvConfirmation) {
        result.dpvConfirmation = dpvConfirmation;
      }
      
      if (dpvCmraMatch) {
        result.dpvCmra = dpvCmraMatch[1] as 'Y' | 'N';
      }
      
      if (dpvVacantMatch) {
        result.dpvVacant = dpvVacantMatch[1] as 'Y' | 'N';
      }
      
      if (carrierRouteMatch) {
        result.carrierRoute = carrierRouteMatch[1];
      }
      
      if (footnotesMatch) {
        result.footnotes = [footnotesMatch[1]];
      }
      
      return result;
      
    } catch (error) {
      logger.error('Failed to parse USPS validation response', {
        error: error instanceof Error ? error.message : 'Unknown error',
        response: xmlResponse.substring(0, 500)
      });
      
      return {
        isValid: false,
        isStandardized: false,
        confidence: 'low',
        errors: ['Failed to parse validation response']
      };
    }
  }

  /**
   * Parse batch validation response
   */
  private parseBatchValidationResponse(xmlResponse: string): USPSValidationResponse[] {
    const results: USPSValidationResponse[] = [];
    
    // Split response into individual address results
    const addressMatches = xmlResponse.match(/<Address ID="\d+">(.*?)<\/Address>/gs);
    
    if (!addressMatches) {
      return [{
        isValid: false,
        isStandardized: false,
        confidence: 'low',
        errors: ['No address results found in batch response']
      }];
    }
    
    for (const addressXML of addressMatches) {
      const result = this.parseAddressValidationResponse(addressXML);
      results.push(result);
    }
    
    return results;
  }

  /**
   * Calculate confidence level based on USPS response data
   */
  private calculateConfidence(dpvConfirmation?: string, footnotes?: string): 'high' | 'medium' | 'low' {
    if (dpvConfirmation === 'Y') {
      return 'high'; // Confirmed deliverable
    }
    
    if (dpvConfirmation === 'S') {
      return 'medium'; // Secondary number missing but deliverable
    }
    
    if (dpvConfirmation === 'D') {
      return 'medium'; // Missing secondary number
    }
    
    if (footnotes && footnotes.includes('M')) {
      return 'medium'; // Missing secondary number
    }
    
    return 'low'; // Not confirmed or other issues
  }

  /**
   * Standardize street address format
   */
  private standardizeStreetAddress(street: string): string {
    return street
      .trim()
      .replace(/\b(Street|St\.?)\b/gi, 'ST')
      .replace(/\b(Avenue|Ave\.?)\b/gi, 'AVE')
      .replace(/\b(Boulevard|Blvd\.?)\b/gi, 'BLVD')
      .replace(/\b(Drive|Dr\.?)\b/gi, 'DR')
      .replace(/\b(Road|Rd\.?)\b/gi, 'RD')
      .replace(/\b(Lane|Ln\.?)\b/gi, 'LN')
      .replace(/\b(Court|Ct\.?)\b/gi, 'CT')
      .replace(/\b(Place|Pl\.?)\b/gi, 'PL')
      .replace(/\b(Circle|Cir\.?)\b/gi, 'CIR')
      .replace(/\b(Way|Wy\.?)\b/gi, 'WAY')
      .replace(/\b(North|N\.?)\b/gi, 'N')
      .replace(/\b(South|S\.?)\b/gi, 'S')
      .replace(/\b(East|E\.?)\b/gi, 'E')
      .replace(/\b(West|W\.?)\b/gi, 'W')
      .replace(/\b(Northeast|NE\.?)\b/gi, 'NE')
      .replace(/\b(Northwest|NW\.?)\b/gi, 'NW')
      .replace(/\b(Southeast|SE\.?)\b/gi, 'SE')
      .replace(/\b(Southwest|SW\.?)\b/gi, 'SW')
      .toUpperCase();
  }

  /**
   * Standardize city name format
   */
  private standardizeCityName(city: string): string {
    return city
      .trim()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Standardize state name to abbreviation
   */
  private standardizeStateName(state: string): string {
    const stateMap: { [key: string]: string } = {
      'ALABAMA': 'AL', 'ALASKA': 'AK', 'ARIZONA': 'AZ', 'ARKANSAS': 'AR',
      'CALIFORNIA': 'CA', 'COLORADO': 'CO', 'CONNECTICUT': 'CT', 'DELAWARE': 'DE',
      'FLORIDA': 'FL', 'GEORGIA': 'GA', 'HAWAII': 'HI', 'IDAHO': 'ID',
      'ILLINOIS': 'IL', 'INDIANA': 'IN', 'IOWA': 'IA', 'KANSAS': 'KS',
      'KENTUCKY': 'KY', 'LOUISIANA': 'LA', 'MAINE': 'ME', 'MARYLAND': 'MD',
      'MASSACHUSETTS': 'MA', 'MICHIGAN': 'MI', 'MINNESOTA': 'MN', 'MISSISSIPPI': 'MS',
      'MISSOURI': 'MO', 'MONTANA': 'MT', 'NEBRASKA': 'NE', 'NEVADA': 'NV',
      'NEW HAMPSHIRE': 'NH', 'NEW JERSEY': 'NJ', 'NEW MEXICO': 'NM', 'NEW YORK': 'NY',
      'NORTH CAROLINA': 'NC', 'NORTH DAKOTA': 'ND', 'OHIO': 'OH', 'OKLAHOMA': 'OK',
      'OREGON': 'OR', 'PENNSYLVANIA': 'PA', 'RHODE ISLAND': 'RI', 'SOUTH CAROLINA': 'SC',
      'SOUTH DAKOTA': 'SD', 'TENNESSEE': 'TN', 'TEXAS': 'TX', 'UTAH': 'UT',
      'VERMONT': 'VT', 'VIRGINIA': 'VA', 'WASHINGTON': 'WA', 'WEST VIRGINIA': 'WV',
      'WISCONSIN': 'WI', 'WYOMING': 'WY'
    };
    
    const upperState = state.trim().toUpperCase();
    return stateMap[upperState] || upperState;
  }

  /**
   * Standardize ZIP code format
   */
  private standardizeZipCode(zipCode: string): string {
    const cleaned = zipCode.replace(/\D/g, '');
    if (cleaned.length >= 5) {
      return cleaned.substring(0, 5);
    }
    return cleaned;
  }

  /**
   * Escape XML special characters
   */
  private escapeXML(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /**
   * Rate limiting helper
   */
  private async enforceRateLimit(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;
    
    if (timeSinceLastRequest < this.rateLimitDelay) {
      await this.delay(this.rateLimitDelay - timeSinceLastRequest);
    }
    
    this.lastRequestTime = Date.now();
    this.requestCount++;
  }

  /**
   * Delay helper
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Export singleton instance
export const uspsValidator = new USPSAddressValidator();

// Helper functions for common use cases
export const validateUSPSAddress = (address: USPSAddress) => uspsValidator.validateAddress(address);
export const validateUSPSAddressBatch = (request: USPSBatchValidationRequest) => uspsValidator.validateAddressBatch(request);
export const getZipPlus4 = (address: USPSAddress) => uspsValidator.getZipPlus4(address);
export const isAddressDeliverable = (address: USPSAddress) => uspsValidator.isAddressDeliverable(address);
export const standardizeAddress = (address: USPSAddress) => uspsValidator.standardizeAddressFormat(address);
