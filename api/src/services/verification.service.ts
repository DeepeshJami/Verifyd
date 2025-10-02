import { prisma } from '../index';

export type VerificationType = 'self' | 'usps' | 'phone' | 'email' | 'document';
export type VerificationStatus = 'pending' | 'verified' | 'failed' | 'expired';

export interface CreateVerificationData {
  identityId: string;
  type: VerificationType;
  data?: any;
  expiresAt?: Date;
}

export interface VerificationResult {
  id: string;
  status: VerificationStatus;
  verifiedAt?: Date;
  data?: any;
}

export class VerificationService {
  /**
   * Create a new verification record
   */
  static async create(
    data: CreateVerificationData,
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    // Validate identity exists
    const identity = await prisma.identity.findUnique({
      where: { id: data.identityId },
    });

    if (!identity) {
      throw new Error('Identity not found');
    }

    // For self-verification, automatically mark as verified
    const isSelfVerification = data.type === 'self';
    const verification = await prisma.verification.create({
      data: {
        identityId: data.identityId,
        type: data.type,
        status: isSelfVerification ? 'verified' : 'pending',
        data: data.data || {},
        verifiedAt: isSelfVerification ? new Date() : null,
        ...(data.expiresAt && { expiresAt: data.expiresAt }),
      },
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        identityId: data.identityId,
        action: `verification.${data.type}.created`,
        actor: opts?.actor || 'user',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        metadata: {
          verificationType: data.type,
          verificationId: verification.id,
          status: verification.status,
          autoVerified: isSelfVerification,
        },
      },
    });

    return verification;
  }

  /**
   * Verify a pending verification
   */
  static async verify(
    verificationId: string,
    verificationData?: any,
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    const verification = await prisma.verification.findUnique({
      where: { id: verificationId },
      include: { identity: true },
    });

    if (!verification) {
      throw new Error('Verification not found');
    }

    if (verification.status !== 'pending') {
      throw new Error(`Verification is already ${verification.status}`);
    }

    // Check if expired
    if (verification.expiresAt && verification.expiresAt < new Date()) {
      await prisma.verification.update({
        where: { id: verificationId },
        data: { status: 'expired' },
      });
      throw new Error('Verification has expired');
    }

    const updated = await prisma.verification.update({
      where: { id: verificationId },
      data: {
        status: 'verified',
        verifiedAt: new Date(),
        data: verificationData ? { ...(verification.data as any), ...verificationData } : verification.data,
      },
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        identityId: verification.identityId,
        action: `verification.${verification.type}.verified`,
        actor: opts?.actor || 'system',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        metadata: {
          verificationType: verification.type,
          verificationId: verification.id,
          verifiedAt: updated.verifiedAt,
        },
      },
    });

    return updated;
  }

  /**
   * Fail a pending verification
   */
  static async fail(
    verificationId: string,
    reason?: string,
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    const verification = await prisma.verification.findUnique({
      where: { id: verificationId },
    });

    if (!verification) {
      throw new Error('Verification not found');
    }

    if (verification.status !== 'pending') {
      throw new Error(`Verification is already ${verification.status}`);
    }

    const updated = await prisma.verification.update({
      where: { id: verificationId },
      data: {
        status: 'failed',
        data: { ...(verification.data as any), failureReason: reason },
      },
    });

    // Create audit log
    await prisma.auditLog.create({
      data: {
        identityId: verification.identityId,
        action: `verification.${verification.type}.failed`,
        actor: opts?.actor || 'system',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        metadata: {
          verificationType: verification.type,
          verificationId: verification.id,
          reason,
        },
      },
    });

    return updated;
  }

  /**
   * Get all verifications for an identity
   */
  static async getByIdentity(identityId: string) {
    return prisma.verification.findMany({
      where: { identityId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get verifications by type and status
   */
  static async getByTypeAndStatus(type: VerificationType, status: VerificationStatus) {
    return prisma.verification.findMany({
      where: { type, status },
      include: { identity: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Check if identity has verified records of a specific type
   */
  static async hasVerifiedType(identityId: string, type: VerificationType): Promise<boolean> {
    const count = await prisma.verification.count({
      where: {
        identityId,
        type,
        status: 'verified',
        // Check not expired if expiresAt is set
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ],
      },
    });
    return count > 0;
  }

  /**
   * Get verification tier level for an identity
   * Returns a numeric score based on verification types completed
   */
  static async getVerificationTier(identityId: string): Promise<{
    tier: number;
    score: number;
    verifications: string[];
  }> {
    const verifications = await prisma.verification.findMany({
      where: {
        identityId,
        status: 'verified',
        // Check not expired
        OR: [
          { expiresAt: null },
          { expiresAt: { gt: new Date() } },
        ],
      },
      select: { type: true },
    });

    const verifiedTypes = verifications.map(v => v.type);
    
    // Scoring system (can be adjusted)
    const typeScores: Record<string, number> = {
      self: 1,
      email: 2,
      phone: 3,
      usps: 5,
      document: 8,
    };

    const score = verifiedTypes.reduce((total, type) => total + (typeScores[type] || 0), 0);
    
    // Tier mapping
    let tier = 1; // Basic
    if (score >= 10) tier = 4; // Premium
    else if (score >= 6) tier = 3; // Enhanced  
    else if (score >= 3) tier = 2; // Standard

    return {
      tier,
      score,
      verifications: verifiedTypes,
    };
  }

  /**
   * Process expired verifications (for cron job)
   */
  static async processExpired() {
    const expired = await prisma.verification.updateMany({
      where: {
        status: { in: ['pending', 'verified'] },
        expiresAt: { lt: new Date() },
      },
      data: { status: 'expired' },
    });

    return { expiredCount: expired.count };
  }
}
