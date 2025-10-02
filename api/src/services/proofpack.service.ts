import { prisma } from '../index';
import crypto from 'crypto';

export interface ProofPackManifest {
  identityId: string;
  version: number;
  timestamp: string;
  triggeredBy: string;
  changes: {
    identity?: any;
    address?: any;
    verifications?: any[];
  };
  metadata: {
    previousVersion?: number;
    effectiveAt?: string;
    actor?: string;
  };
}

export class ProofPackService {
  private static getSigningSecret(): string {
    const secret = process.env.WEBHOOK_SECRET || 'dev-secret-key';
    return secret;
  }

  /**
   * Generate HMAC signature for a manifest
   */
  private static signManifest(manifest: ProofPackManifest): string {
    const secret = this.getSigningSecret();
    const payload = JSON.stringify(manifest, Object.keys(manifest).sort());
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  /**
   * Verify a proof pack signature
   */
  static verifySignature(manifest: ProofPackManifest, signature: string): boolean {
    const expectedSignature = this.signManifest(manifest);
    return crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(expectedSignature, 'hex')
    );
  }

  /**
   * Create a proof pack for an identity version
   */
  static async create(
    identityId: string,
    version: number,
    triggeredBy: string,
    changes: ProofPackManifest['changes'],
    metadata: ProofPackManifest['metadata'] = {}
  ) {
    // Verify identity exists
    const identity = await prisma.identity.findUnique({
      where: { id: identityId },
    });

    if (!identity) {
      throw new Error('Identity not found');
    }

    // Create manifest
    const manifest: ProofPackManifest = {
      identityId,
      version,
      timestamp: new Date().toISOString(),
      triggeredBy,
      changes,
      metadata,
    };

    // Generate signature
    const signature = this.signManifest(manifest);

    // Store proof pack
    const proofPack = await prisma.proofPack.create({
      data: {
        identityId,
        version,
        manifest: manifest as any,
        signature,
        triggeredBy,
      },
    });

    return proofPack;
  }

  /**
   * Get all proof packs for an identity
   */
  static async getByIdentity(identityId: string) {
    return prisma.proofPack.findMany({
      where: { identityId },
      orderBy: { version: 'desc' },
    });
  }

  /**
   * Get proof pack by identity and version
   */
  static async getByVersion(identityId: string, version: number) {
    return prisma.proofPack.findFirst({
      where: { identityId, version },
    });
  }

  /**
   * Get latest proof pack for an identity
   */
  static async getLatest(identityId: string) {
    return prisma.proofPack.findFirst({
      where: { identityId },
      orderBy: { version: 'desc' },
    });
  }

  /**
   * Verify the integrity of a stored proof pack
   */
  static async verifyIntegrity(proofPackId: string): Promise<{
    valid: boolean;
    errors: string[];
  }> {
    const proofPack = await prisma.proofPack.findUnique({
      where: { id: proofPackId },
    });

    if (!proofPack) {
      return { valid: false, errors: ['Proof pack not found'] };
    }

    const errors: string[] = [];

    try {
      const manifest = proofPack.manifest as unknown as ProofPackManifest;
      
      // Verify signature
      if (!this.verifySignature(manifest, proofPack.signature)) {
        errors.push('Invalid signature');
      }

      // Verify basic structure
      if (!manifest.identityId || !manifest.version || !manifest.timestamp) {
        errors.push('Invalid manifest structure');
      }

      // Verify identity ID matches
      if (manifest.identityId !== proofPack.identityId) {
        errors.push('Identity ID mismatch');
      }

      // Verify version matches
      if (manifest.version !== proofPack.version) {
        errors.push('Version mismatch');
      }

      // Verify triggeredBy matches
      if (manifest.triggeredBy !== proofPack.triggeredBy) {
        errors.push('Triggered by mismatch');
      }

    } catch (error) {
      errors.push('Invalid manifest JSON');
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }

  /**
   * Create proof pack for identity update
   */
  static async createForIdentityUpdate(
    identityId: string,
    newVersion: number,
    changes: any,
    metadata: any = {}
  ) {
    return this.create(
      identityId,
      newVersion,
      'identity.updated',
      { identity: changes },
      metadata
    );
  }

  /**
   * Create proof pack for address change
   */
  static async createForAddressChange(
    identityId: string,
    identityVersion: number,
    addressData: any,
    metadata: any = {}
  ) {
    return this.create(
      identityId,
      identityVersion,
      'address.changed',
      { address: addressData },
      metadata
    );
  }

  /**
   * Create proof pack for verification
   */
  static async createForVerification(
    identityId: string,
    identityVersion: number,
    verificationType: string,
    verificationData: any,
    metadata: any = {}
  ) {
    return this.create(
      identityId,
      identityVersion,
      `verification.${verificationType}.verified`,
      { verifications: [{ type: verificationType, ...verificationData }] },
      metadata
    );
  }

  /**
   * Get verification chain for an identity (all proof packs in order)
   */
  static async getVerificationChain(identityId: string) {
    const proofPacks = await prisma.proofPack.findMany({
      where: { identityId },
      orderBy: { version: 'asc' },
    });

    // Verify the integrity of the entire chain
    const chainValidation = {
      valid: true,
      errors: [] as string[],
      packResults: [] as any[],
    };

    for (const pack of proofPacks) {
      const validation = await this.verifyIntegrity(pack.id);
      chainValidation.packResults.push({
        version: pack.version,
        ...validation,
      });
      
      if (!validation.valid) {
        chainValidation.valid = false;
        chainValidation.errors.push(...validation.errors.map(e => `Version ${pack.version}: ${e}`));
      }
    }

    return {
      proofPacks,
      validation: chainValidation,
    };
  }
}
