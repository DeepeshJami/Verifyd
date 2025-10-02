import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function testUniqueConstraints() {
  console.log('🧪 Testing unique constraints...\n');

  try {
    // Test 1: Duplicate partner slug should fail
    console.log('Testing duplicate partner slug...');
    await prisma.partner.create({
      data: {
        name: 'Another Test Partner',
        slug: 'test-partner', // This should fail - duplicate slug
        apiKeyPrefix: 'test9999',
        apiKeyHash: await bcrypt.hash('vfy_test9999', 12),
      },
    });
    console.log('❌ ERROR: Duplicate slug was allowed!');
  } catch (error: any) {
    console.log('✅ Duplicate slug correctly rejected:', error.code);
  }

  try {
    // Test 2: Duplicate API key prefix should fail
    console.log('\nTesting duplicate API key prefix...');
    await prisma.partner.create({
      data: {
        name: 'Yet Another Partner',
        slug: 'another-partner',
        apiKeyPrefix: 'test1234', // This should fail - duplicate prefix
        apiKeyHash: await bcrypt.hash('vfy_different', 12),
      },
    });
    console.log('❌ ERROR: Duplicate API key prefix was allowed!');
  } catch (error: any) {
    console.log('✅ Duplicate API key prefix correctly rejected:', error.code);
  }

  try {
    // Test 3: Duplicate identity email should fail
    console.log('\nTesting duplicate identity email...');
    await prisma.identity.create({
      data: {
        email: 'john.doe@example.com', // This should fail - duplicate email
        currentData: { firstName: 'Jane', lastName: 'Smith' },
      },
    });
    console.log('❌ ERROR: Duplicate email was allowed!');
  } catch (error: any) {
    console.log('✅ Duplicate email correctly rejected:', error.code);
  }

  try {
    // Test 4: Duplicate partner access should fail
    console.log('\nTesting duplicate partner access...');
    const existingIdentity = await prisma.identity.findFirst();
    const existingPartner = await prisma.partner.findFirst();

    if (existingIdentity && existingPartner) {
      await prisma.partnerAccess.create({
        data: {
          identityId: existingIdentity.id,
          partnerId: existingPartner.id, // This should fail - duplicate access
          scopeAddress: false,
        },
      });
      console.log('❌ ERROR: Duplicate partner access was allowed!');
    }
  } catch (error: any) {
    console.log('✅ Duplicate partner access correctly rejected:', error.code);
  }

  console.log('\n🎉 Unique constraint tests completed!');
}

testUniqueConstraints()
  .catch((e) => {
    console.error('❌ Test failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
