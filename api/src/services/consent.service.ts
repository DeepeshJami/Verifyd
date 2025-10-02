import { prisma } from '../utils/prisma';
import crypto from 'crypto';
import { ensureRedis, redis } from '../utils/redis';

type ConsentScopes = { 
  address: boolean; 
  phone: boolean; 
  email: boolean; 
};

interface ConsentSession {
  partnerId: string;
  identityId: string;
  scopes: ConsentScopes;
  redirectUri?: string;
  state?: string;
  createdAt: number;
}

export class ConsentService {
  private static key(sessionToken: string): string { 
    return `vfy:consent:${sessionToken}`; 
  }
  
  private static ttlSeconds(): number { 
    return 10 * 60; // 10 minutes
  }

  static async initiate(
    partnerId: string, 
    identityId: string, 
    scopes: ConsentScopes, 
    opts?: { redirectUri?: string; state?: string }
  ) {
    const partner = await prisma.partner.findUnique({ where: { id: partnerId } });
    if (!partner || !partner.isActive) {
      throw new Error('Invalid partner');
    }

    // Verify that the identity exists
    const identity = await prisma.identity.findUnique({ where: { id: identityId } });
    if (!identity) {
      throw new Error('Invalid identity');
    }

    const sessionToken = crypto.randomBytes(32).toString('hex');
    const payload: ConsentSession = {
      partnerId, 
      identityId, 
      scopes,
      ...(opts?.redirectUri && { redirectUri: opts.redirectUri }),
      ...(opts?.state && { state: opts.state }),
      createdAt: Date.now()
    };

    await ensureRedis();
    await redis.setEx(this.key(sessionToken), this.ttlSeconds(), JSON.stringify(payload));

    return {
      sessionToken,
      consentUrl: `${process.env.WEB_DOMAIN}/consent/${sessionToken}`,
      partner: { id: partner.id, name: partner.name, slug: partner.slug }
    };
  }

  static async approve(sessionToken: string) {
    await ensureRedis();
    const raw = await redis.get(this.key(sessionToken));
    if (!raw) {
      throw new Error('Invalid or expired session');
    }
    const session = JSON.parse(raw) as ConsentSession;

    const access = await prisma.partnerAccess.upsert({
      where: { 
        identityId_partnerId: { 
          identityId: session.identityId, 
          partnerId: session.partnerId 
        } 
      },
      update: {
        scopeAddress: !!session.scopes.address,
        scopePhone: !!session.scopes.phone,
        scopeEmail: !!session.scopes.email,
        consentedAt: new Date(),
        revokedAt: null
      },
      create: {
        identityId: session.identityId,
        partnerId: session.partnerId,
        scopeAddress: !!session.scopes.address,
        scopePhone: !!session.scopes.phone,
        scopeEmail: !!session.scopes.email
      }
    });

    await prisma.auditLog.create({
      data: { 
        identityId: session.identityId, 
        action: 'partner.connected', 
        actor: 'user', 
        metadata: { 
          partnerId: session.partnerId, 
          scopes: session.scopes 
        } 
      }
    });

    if (session.redirectUri) {
      const qs = new URLSearchParams({
        status: 'approved',
        identity_id: session.identityId,
        partner_id: session.partnerId,
        state: session.state || ''
      }).toString();
      await redis.del(this.key(sessionToken));
      return { access, redirect: `${session.redirectUri}?${qs}` };
    }

    await redis.del(this.key(sessionToken));
    return { access };
  }

  static async deny(sessionToken: string) {
    await ensureRedis();
    const raw = await redis.get(this.key(sessionToken));
    if (!raw) {
      throw new Error('Invalid or expired session');
    }
    const session = JSON.parse(raw) as ConsentSession;

    await prisma.auditLog.create({
      data: { 
        identityId: session.identityId, 
        action: 'partner.connect_denied', 
        actor: 'user', 
        metadata: { 
          partnerId: session.partnerId 
        } 
      }
    });

    await redis.del(this.key(sessionToken));

    if (session.redirectUri) {
      const qs = new URLSearchParams({ 
        status: 'denied', 
        state: session.state || '' 
      }).toString();
      return { redirect: `${session.redirectUri}?${qs}` };
    }

    return { status: 'denied' };
  }

  static async getSession(sessionToken: string): Promise<ConsentSession | null> {
    await ensureRedis();
    const raw = await redis.get(this.key(sessionToken));
    if (!raw) return null;
    
    return JSON.parse(raw) as ConsentSession;
  }

  static async revoke(identityId: string, partnerId: string) {
    // Verify that the identity and partner exist
    const identity = await prisma.identity.findUnique({ where: { id: identityId } });
    if (!identity) {
      throw new Error('Identity not found');
    }

    const partner = await prisma.partner.findUnique({ where: { id: partnerId } });
    if (!partner) {
      throw new Error('Partner not found');
    }

    // Check if there's an existing access record to revoke
    const existingAccess = await prisma.partnerAccess.findUnique({
      where: { identityId_partnerId: { identityId, partnerId } }
    });

    if (!existingAccess) {
      throw new Error('No consent found to revoke');
    }

    if (existingAccess.revokedAt) {
      throw new Error('Consent already revoked');
    }

    await prisma.partnerAccess.update({
      where: { identityId_partnerId: { identityId, partnerId } },
      data: { revokedAt: new Date() }
    });
    
    await prisma.auditLog.create({
      data: { 
        identityId, 
        action: 'partner.revoked', 
        actor: 'user', 
        metadata: { partnerId } 
      }
    });
    
    return { status: 'revoked' };
  }
}
