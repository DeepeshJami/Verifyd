import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '../utils/prisma';

const ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);

export class PartnerService {
  static prefixOf(apiKey: string): string {
    const idx = apiKey.indexOf('_');
    if (idx < 0) throw new Error('Invalid API key format');
    return apiKey.slice(idx + 1, idx + 1 + 8);
  }

  static generateApiKeyMaterial(): string {
    const randomPart = crypto.randomBytes(24).toString('hex');
    return `vfy_${randomPart}`;
  }

  static async create(data: { name: string; slug: string; webhookUrl?: string }) {
    const apiKeyPlain = this.generateApiKeyMaterial();
    const apiKeyHash = await bcrypt.hash(apiKeyPlain, ROUNDS);
    const apiKeyPrefix = this.prefixOf(apiKeyPlain);
    
    const partner = await prisma.partner.create({
      data: {
        ...data,
        apiKeyPrefix,
        apiKeyHash,
      },
    });
    
    return { partner, apiKey: apiKeyPlain };
  }

  static async rotateKey(partnerId: string) {
    const apiKeyPlain = this.generateApiKeyMaterial();
    const apiKeyHash = await bcrypt.hash(apiKeyPlain, ROUNDS);
    const apiKeyPrefix = this.prefixOf(apiKeyPlain);
    
    const updated = await prisma.partner.update({
      where: { id: partnerId },
      data: { apiKeyPrefix, apiKeyHash },
    });
    
    return { partner: updated, apiKey: apiKeyPlain };
  }

  static async getByPrefix(prefix: string) {
    return prisma.partner.findUnique({ 
      where: { apiKeyPrefix: prefix } 
    });
  }

  static async getById(id: string) {
    return prisma.partner.findUnique({ 
      where: { id } 
    });
  }

  static async getBySlug(slug: string) {
    return prisma.partner.findUnique({ 
      where: { slug } 
    });
  }

  static async list() {
    return prisma.partner.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  static async update(id: string, data: Partial<{ 
    name: string; 
    slug: string; 
    webhookUrl: string; 
    autoApprove: boolean; 
    isActive: boolean; 
    isTesting: boolean; 
  }>) {
    return prisma.partner.update({
      where: { id },
      data,
    });
  }

  /**
   * Get dashboard statistics for a partner
   */
  static async getStats(partnerId: string) {
    const [
      totalIdentities,
      activeConsents,
      revokedConsents,
      recentActivity
    ] = await Promise.all([
      // Total unique identities this partner has had consent for
      prisma.partnerAccess.count({
        where: { partnerId }
      }),
      
      // Currently active consents
      prisma.partnerAccess.count({
        where: { 
          partnerId,
          revokedAt: null 
        }
      }),
      
      // Revoked consents
      prisma.partnerAccess.count({
        where: { 
          partnerId,
          revokedAt: { not: null }
        }
      }),
      
      // Recent audit activity (last 30 days)
      // Note: This query may be slow with large audit logs. Consider indexing metadata->partnerId
      prisma.auditLog.count({
        where: {
          action: 'data.accessed',
          metadata: {
            path: ['partnerId'],
            equals: partnerId
          },
          createdAt: {
            gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) // 30 days ago
          }
        }
      })
    ]);

    // Get consent breakdown by scope
    const scopeStats = await prisma.partnerAccess.groupBy({
      by: ['scopeAddress', 'scopePhone', 'scopeEmail'],
      where: { 
        partnerId,
        revokedAt: null 
      },
      _count: true
    });

    const scopeBreakdown = {
      address: scopeStats.filter(s => s.scopeAddress).reduce((sum, s) => sum + s._count, 0),
      phone: scopeStats.filter(s => s.scopePhone).reduce((sum, s) => sum + s._count, 0),
      email: scopeStats.filter(s => s.scopeEmail).reduce((sum, s) => sum + s._count, 0)
    };

    return {
      totalIdentities,
      activeConsents,
      revokedConsents,
      recentDataAccess: recentActivity,
      scopeBreakdown,
      summary: {
        conversionRate: totalIdentities > 0 ? (activeConsents / totalIdentities * 100).toFixed(1) : '0.0',
        revocationRate: totalIdentities > 0 ? (revokedConsents / totalIdentities * 100).toFixed(1) : '0.0'
      }
    };
  }
}
