import { prisma } from '../utils/prisma';
import { Prisma } from '@prisma/client';
import { ProofPackService } from './proofpack.service';
import { VerificationService } from './verification.service';
import { WebhookService } from './webhook.service';

export interface CreateIdentityData {
  email: string;
  phone?: string;
  currentData: {
    firstName: string;
    lastName: string;
    dateOfBirth?: string;
    ssn?: string;
  };
  address?: {
    street1: string;
    street2?: string;
    city: string;
    state: string;
    zipCode: string;
    country?: string;
  };
}

export interface UpdateIdentityData {
  email?: string;
  phone?: string;
  currentData?: {
    firstName?: string;
    lastName?: string;
    dateOfBirth?: string;
    ssn?: string;
  };
  pendingChanges?: any;
  effectiveAt?: Date;
}

export class IdentityService {
  /**
   * Create a new identity with initial data (version 1)
   */
  static async create(data: CreateIdentityData, opts?: { requestId?: string; ipAddress?: string }) {
    const identity = await prisma.identity.create({
      data: {
        email: data.email,
        phone: data.phone || null,
        version: 1,
        currentData: data.currentData,
      },
    });

    // Create initial address if provided
    let address = null;
    if (data.address) {
      address = await prisma.address.create({
        data: {
          identityId: identity.id,
          version: 1,
          ...data.address,
          country: data.address.country || 'US',
          isCurrent: true,
        },
      });
    }

    // Create audit log
    await prisma.auditLog.create({
      data: {
        identityId: identity.id,
        action: 'identity.created',
        actor: 'user',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        metadata: {
          version: 1,
          hasAddress: !!address,
        },
      },
    });

    // Create initial self-verification
    await VerificationService.create({
      identityId: identity.id,
      type: 'self',
      data: {
        firstName: data.currentData.firstName,
        lastName: data.currentData.lastName,
        email: data.email,
        hasAddress: !!address,
      },
    }, opts);

    // Create initial proof pack
    await ProofPackService.createForIdentityUpdate(
      identity.id,
      1,
      data.currentData,
      {
        isInitial: true,
        hasAddress: !!address,
        actor: 'user',
      }
    );

    return { identity, address };
  }

  /**
   * Get current snapshot of identity with latest address and verifications
   */
  static async getCurrent(identityId: string) {
    const identity = await prisma.identity.findUnique({
      where: { id: identityId },
      include: {
        addresses: {
          where: { isCurrent: true },
          orderBy: { effectiveAt: 'desc' },
          take: 1,
        },
        verifications: {
          where: { status: 'verified' },
          orderBy: { verifiedAt: 'desc' },
          take: 10,
        },
        access: {
          where: { revokedAt: null },
          include: {
            partner: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
      },
    });

    if (!identity) {
      throw new Error('Identity not found');
    }

    return {
      ...identity,
      currentAddress: identity.addresses[0] || null,
      addresses: undefined, // Remove to avoid confusion
    };
  }

  /**
   * Get version history of identity changes
   */
  static async getHistory(identityId: string) {
    const [identity, addresses, auditLogs] = await Promise.all([
      prisma.identity.findUnique({
        where: { id: identityId },
        select: { id: true, email: true, version: true, createdAt: true },
      }),
      prisma.address.findMany({
        where: { identityId },
        orderBy: { effectiveAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        where: { identityId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    if (!identity) {
      throw new Error('Identity not found');
    }

    return {
      identity,
      addresses,
      auditLogs,
    };
  }

  /**
   * Update identity data with version increment
   */
  static async update(
    identityId: string, 
    data: UpdateIdentityData, 
    opts?: { requestId?: string; ipAddress?: string; actor?: string }
  ) {
    const currentIdentity = await prisma.identity.findUnique({
      where: { id: identityId },
    });

    if (!currentIdentity) {
      throw new Error('Identity not found');
    }

    const isScheduled = data.effectiveAt && data.effectiveAt > new Date();
    const newVersion = currentIdentity.version + 1;

    // Merge current data with updates
    const mergedCurrentData = {
      ...(currentIdentity.currentData as any),
      ...(data.currentData || {}),
    };

    // Guard: if scheduling and an existing pendingChanges exists, reject to avoid silent overwrite
    if (isScheduled && currentIdentity.pendingChanges) {
      throw new Error('A pending scheduled update already exists');
    }

    // Optimistic concurrency: ensure version hasn't changed between read & write for immediate updates
    let updatedIdentity;
    if (isScheduled) {
      // Store as pending changes for future application
      updatedIdentity = await prisma.identity.update({
        where: { id: identityId },
        data: {
          pendingChanges: {
            currentData: mergedCurrentData,
            email: data.email || currentIdentity.email,
            phone: data.phone ?? currentIdentity.phone,
            effectiveAt: data.effectiveAt,
            ...data.pendingChanges,
          },
        },
      });

      await prisma.auditLog.create({
        data: {
          identityId,
          action: 'identity.update_scheduled',
          actor: opts?.actor || 'user',
          requestId: opts?.requestId || null,
          ipAddress: opts?.ipAddress || null,
          metadata: {
            scheduledVersion: newVersion,
            effectiveAt: data.effectiveAt,
            changes: data.currentData,
          },
        },
      });
    } else {
      // Apply immediately with version check (optimistic concurrency)
      updatedIdentity = await prisma.identity.update({
        where: { id: identityId, version: currentIdentity.version },
        data: {
          email: data.email || currentIdentity.email,
          phone: data.phone ?? currentIdentity.phone,
          version: newVersion,
          currentData: mergedCurrentData,
          // Clear any prior pending changes explicitly
          pendingChanges: Prisma.JsonNull,
        },
      }).catch(() => {
        throw new Error('Identity version changed; retry update');
      });

      await prisma.auditLog.create({
        data: {
          identityId,
          action: 'identity.updated',
          actor: opts?.actor || 'user',
          requestId: opts?.requestId || null,
          ipAddress: opts?.ipAddress || null,
          metadata: {
            previousVersion: currentIdentity.version,
            newVersion,
            changes: data.currentData,
          },
        },
      });

      // Create proof pack for the update
      await ProofPackService.createForIdentityUpdate(
        identityId,
        newVersion,
        data.currentData,
        {
          previousVersion: currentIdentity.version,
          actor: opts?.actor || 'user',
          immediate: true,
        }
      );

      // Emit webhook event for identity update
      await WebhookService.emitIdentityUpdate(
        identityId,
        'identity.updated',
        {
          previousVersion: currentIdentity.version,
          newVersion,
          changes: data.currentData,
          actor: opts?.actor || 'user'
        }
      ).catch(error => {
        // Log webhook errors but don't fail the update
        console.error('Failed to emit identity.updated webhook:', error);
      });
    }

    return updatedIdentity;
  }

  /**
   * Process pending changes that are now effective
   */
  static async processPendingChanges() {
    // Fetch only identities whose pendingChanges.effectiveAt <= now using raw filter
    const now = new Date();
    const candidates = await prisma.identity.findMany({
      where: {
        // pendingChanges not null
        NOT: { pendingChanges: { equals: Prisma.JsonNull } },
      },
    });

    const results: Array<{ identityId: string; applied: boolean }> = [];
    for (const identity of candidates) {
      const pending = identity.pendingChanges as any;
      if (!pending?.effectiveAt) continue;
      const effectiveAt = new Date(pending.effectiveAt);
      if (effectiveAt > now) continue;

  // Always advance version relative to current to maintain monotonic sequence
  const nextVersion = identity.version + 1;
  const updated = await prisma.identity.update({
        where: { id: identity.id },
        data: {
          email: pending.email || identity.email,
            phone: pending.phone ?? identity.phone,
            version: nextVersion,
            currentData: pending.currentData || identity.currentData,
    pendingChanges: Prisma.JsonNull,
        },
      });

      await prisma.auditLog.create({
        data: {
          identityId: identity.id,
          action: 'identity.pending_applied',
          actor: 'system',
          metadata: {
            appliedAt: new Date(),
            scheduledFor: effectiveAt,
            newVersion: updated.version,
          },
        },
      });

      // Create proof pack for the scheduled update
      await ProofPackService.createForIdentityUpdate(
        identity.id,
        nextVersion,
        pending.currentData || identity.currentData,
        {
          previousVersion: identity.version,
          scheduledFor: effectiveAt,
          appliedAt: new Date(),
          actor: 'system',
        }
      );

      results.push({ identityId: identity.id, applied: true });
    }

    return results;
  }

  /**
   * Get identity by email (for lookups)
   */
  static async getByEmail(email: string) {
    return prisma.identity.findUnique({
      where: { email },
      include: {
        addresses: {
          where: { isCurrent: true },
          take: 1,
        },
      },
    });
  }

  /**
   * Delete identity (soft delete with audit trail)
   */
  static async delete(identityId: string, opts?: { requestId?: string; ipAddress?: string; actor?: string }) {
    const identity = await prisma.identity.findUnique({
      where: { id: identityId },
    });

    if (!identity) {
      throw new Error('Identity not found');
    }

    // For now, we'll do a hard delete, but in production you might want soft delete
    await prisma.auditLog.create({
      data: {
        identityId,
        action: 'identity.deleted',
        actor: opts?.actor || 'user',
        requestId: opts?.requestId || null,
        ipAddress: opts?.ipAddress || null,
        metadata: {
          deletedVersion: identity.version,
          deletedAt: new Date(),
        },
      },
    });

    // Delete related data (Prisma cascade should handle this)
    await prisma.identity.delete({
      where: { id: identityId },
    });

    return { deleted: true };
  }
}
