import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seed...\n');

  // Create a test partner
  const partnerApiKey = 'vfy_test12345678901234567890abcdef';
  const apiKeyPrefix = partnerApiKey.slice(4, 12); // Extract prefix after "vfy_"
  const apiKeyHash = await bcrypt.hash(partnerApiKey, 12);

  const partner = await prisma.partner.create({
    data: {
      name: 'Test Partner Inc',
      slug: 'test-partner',
      apiKeyPrefix,
      apiKeyHash,
      webhookUrl: 'https://example.com/webhook',
      isTesting: true,
    },
  });
  console.log('✅ Created partner:', partner.name);

  // Create a test identity
  const identity = await prisma.identity.create({
    data: {
      email: 'john.doe@example.com',
      phone: '+1-555-123-4567',
      currentData: {
        firstName: 'John',
        lastName: 'Doe',
        dateOfBirth: '1990-01-15',
      },
    },
  });
  console.log('✅ Created identity:', identity.email);

  // Create an address for the identity
  const address = await prisma.address.create({
    data: {
      identityId: identity.id,
      street1: '123 Main St',
      street2: 'Apt 4B',
      city: 'San Francisco',
      state: 'CA',
      zipCode: '94102',
      country: 'US',
    },
  });
  console.log('✅ Created address:', `${address.street1}, ${address.city}`);

  // Create a self-verification
  const verification = await prisma.verification.create({
    data: {
      identityId: identity.id,
      type: 'self',
      status: 'verified',
      data: {
        method: 'user_attestation',
        timestamp: new Date().toISOString(),
      },
      verifiedAt: new Date(),
    },
  });
  console.log('✅ Created verification:', verification.type);

  // Create partner access (consent)
  const access = await prisma.partnerAccess.create({
    data: {
      identityId: identity.id,
      partnerId: partner.id,
      scopeAddress: true,
      scopePhone: true,
      scopeEmail: false,
    },
  });
  console.log('✅ Created partner access with scopes:', {
    address: access.scopeAddress,
    phone: access.scopePhone,
    email: access.scopeEmail,
  });

  // Create an audit log entry
  const auditLog = await prisma.auditLog.create({
    data: {
      identityId: identity.id,
      action: 'identity.created',
      actor: 'system',
      metadata: {
        source: 'seed_script',
        timestamp: new Date().toISOString(),
      },
    },
  });
  console.log('✅ Created audit log:', auditLog.action);

  // Create a proof pack
  const proofPack = await prisma.proofPack.create({
    data: {
      identityId: identity.id,
      version: identity.version,
      manifest: {
        version: identity.version,
        changes: ['address.created'],
        timestamp: new Date().toISOString(),
        identity: {
          id: identity.id,
          email: identity.email,
        },
        address: {
          street1: address.street1,
          city: address.city,
          state: address.state,
          zipCode: address.zipCode,
        },
      },
      signature: 'hmac-sha256-placeholder-signature',
      triggeredBy: 'address.created',
    },
  });
  console.log('✅ Created proof pack for version:', proofPack.version);

  console.log('\n🎉 Database seed completed successfully!');

  // Show summary
  const counts = await Promise.all([
    prisma.identity.count(),
    prisma.partner.count(),
    prisma.address.count(),
    prisma.verification.count(),
    prisma.partnerAccess.count(),
    prisma.auditLog.count(),
    prisma.proofPack.count(),
  ]);

  console.log('\n📊 Database summary:');
  console.log(`- Identities: ${counts[0]}`);
  console.log(`- Partners: ${counts[1]}`);
  console.log(`- Addresses: ${counts[2]}`);
  console.log(`- Verifications: ${counts[3]}`);
  console.log(`- Partner Access: ${counts[4]}`);
  console.log(`- Audit Logs: ${counts[5]}`);
  console.log(`- Proof Packs: ${counts[6]}`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
