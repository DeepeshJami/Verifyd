import { prisma } from '../utils/prisma';
import { ConsentMissingError, ConsentRevokedError, IdentityNotFoundError } from '../utils/errors';

export interface IdentityDataResponse {
  identity: {
    id: string;
    email?: string;
    phone?: string;
    version: number;
    createdAt: Date;
    updatedAt: Date;
  };
  address?: {
    id: string;
    street1: string;
    street2?: string | null;
    city: string;
    state: string;
    zipCode: string;
    country: string;
    effectiveAt: Date;
  };
  access: {
    partnerId: string;
    scopes: {
      address: boolean;
      phone: boolean;
      email: boolean;
    };
    consentedAt: Date;
  };
}

export class PartnerAccessService {
  /**
   * Get identity data for a partner, enforcing consent and scopes
   */
  static async getIdentityData(
    partnerId: string, 
    identityId: string,
    opts?: { 
      requestId?: string; 
      ipAddress?: string; 
      userAgent?: string; 
    }
  ): Promise<IdentityDataResponse> {
    // Check if partner has access to this identity
    const access = await prisma.partnerAccess.findUnique({
      where: { 
        identityId_partnerId: { identityId, partnerId } 
      },
      include: {
        partner: true
      }
    });

    if (!access || access.revokedAt) {
      if (!access) {
        throw new ConsentMissingError();
      } else {
        throw new ConsentRevokedError();
      }
    }

    // Get the identity with related data
    const identity = await prisma.identity.findUnique({
      where: { id: identityId },
      include: {
        addresses: {
          where: { isCurrent: true },
          orderBy: { version: 'desc' },
          take: 1
        }
      }
    });

    if (!identity) {
      throw new IdentityNotFoundError();
    }

    // Build response based on granted scopes
    const responseData: IdentityDataResponse = {
      identity: {
        id: identity.id,
        version: identity.version,
        createdAt: identity.createdAt,
        updatedAt: identity.updatedAt
      },
      access: {
        partnerId: access.partnerId,
        scopes: {
          address: access.scopeAddress,
          phone: access.scopePhone,
          email: access.scopeEmail
        },
        consentedAt: access.consentedAt
      }
    };

    // Add email if scope is granted
    if (access.scopeEmail && identity.email) {
      responseData.identity.email = identity.email;
    }

    // Add phone if scope is granted
    if (access.scopePhone && identity.phone) {
      responseData.identity.phone = identity.phone;
    }

    // Add address if scope is granted
    if (access.scopeAddress && identity.addresses.length > 0) {
      const currentAddress = identity.addresses[0];
      responseData.address = {
        id: currentAddress.id,
        street1: currentAddress.street1,
        street2: currentAddress.street2,
        city: currentAddress.city,
        state: currentAddress.state,
        zipCode: currentAddress.zipCode,
        country: currentAddress.country,
        effectiveAt: currentAddress.effectiveAt
      };
    }

    // Log the data access for audit purposes
    await prisma.auditLog.create({
      data: {
        identityId,
        action: 'data.accessed',
        actor: 'partner',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        userAgent: opts?.userAgent || null,
        metadata: {
          partnerId,
          accessedScopes: {
            email: access.scopeEmail && !!identity.email,
            phone: access.scopePhone && !!identity.phone,
            address: access.scopeAddress && identity.addresses.length > 0
          },
          requestedAt: new Date()
        }
      }
    });

    return responseData;
  }

  /**
   * Get all identities a partner has access to
   * @param partnerId - The partner ID
   * @param pagination - Optional pagination parameters
   */
  static async getPartnerIdentities(
    partnerId: string, 
    pagination?: { page: number; limit: number }
  ) {
    const { page = 1, limit = 50 } = pagination || {};
    const skip = (page - 1) * limit;

    // Get total count of active consents for this partner
    const total = await prisma.partnerAccess.count({
      where: { 
        partnerId,
        revokedAt: null
      }
    });

    const accesses = await prisma.partnerAccess.findMany({
      where: { 
        partnerId,
        revokedAt: null // Only active consents
      },
      include: {
        identity: {
          select: {
            id: true,
            version: true,
            createdAt: true,
            updatedAt: true
          }
        }
      },
      orderBy: { consentedAt: 'desc' },
      skip,
      take: limit
    });

    const identities = accesses.map(access => ({
      identityId: access.identityId,
      identity: access.identity,
      scopes: {
        address: access.scopeAddress,
        phone: access.scopePhone,
        email: access.scopeEmail
      },
      consentedAt: access.consentedAt
    }));

    return {
      identities,
      total
    };
  }

  /**
   * Check if partner has access to specific identity
   */
  static async hasAccess(partnerId: string, identityId: string): Promise<boolean> {
    const access = await prisma.partnerAccess.findUnique({
      where: { 
        identityId_partnerId: { identityId, partnerId } 
      }
    });

    return !!(access && !access.revokedAt);
  }

  /**
   * Get consent status for a specific identity-partner pair
   */
  static async getConsentStatus(partnerId: string, identityId: string) {
    const access = await prisma.partnerAccess.findUnique({
      where: { 
        identityId_partnerId: { identityId, partnerId } 
      }
    });

    if (!access) {
      return { status: 'no_consent', scopes: null, consentedAt: null };
    }

    if (access.revokedAt) {
      return { 
        status: 'revoked', 
        scopes: {
          address: access.scopeAddress,
          phone: access.scopePhone,
          email: access.scopeEmail
        },
        consentedAt: access.consentedAt,
        revokedAt: access.revokedAt
      };
    }

    return { 
      status: 'active', 
      scopes: {
        address: access.scopeAddress,
        phone: access.scopePhone,
        email: access.scopeEmail
      },
      consentedAt: access.consentedAt 
    };
  }
}
