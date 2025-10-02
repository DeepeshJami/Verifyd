// Connection test for Module 1 & 2
// Tests connectivity to Postgres, Redis, and Prisma client

import dotenv from 'dotenv';
import { redis, ensureRedis } from './utils/redis';
import { PrismaClient } from '@prisma/client';

// Load environment variables
dotenv.config();

const prisma = new PrismaClient();

async function testConnections() {
  console.log('Testing Module 1 & 2 infrastructure connections...\n');

  // Test Redis connection
  try {
    await ensureRedis();
    const pong = await redis.ping();
    console.log('✅ Redis connection successful:', pong);
  } catch (error) {
    console.error('❌ Redis connection failed:', error);
    process.exit(1);
  }

  // Test Prisma/Postgres connection
  try {
    await prisma.$connect();
    const result = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count FROM identities
    `;
    console.log(
      '✅ Prisma/Postgres connection successful. Identities count:',
      Number(result[0].count)
    );
  } catch (error) {
    console.error('❌ Prisma/Postgres connection failed:', error);
    process.exit(1);
  }

  // Test basic environment variables
  console.log('\n📋 Environment variables:');
  console.log(
    'DATABASE_URL:',
    process.env.DATABASE_URL ? '✅ Set' : '❌ Missing'
  );
  console.log('REDIS_URL:', process.env.REDIS_URL ? '✅ Set' : '❌ Missing');
  console.log('JWT_SECRET:', process.env.JWT_SECRET ? '✅ Set' : '❌ Missing');
  console.log(
    'WEBHOOK_SECRET:',
    process.env.WEBHOOK_SECRET ? '✅ Set' : '❌ Missing'
  );

  console.log('\n🎉 Module 1 & 2 infrastructure test completed successfully!');

  // Close connections
  await redis.quit();
  await prisma.$disconnect();
  process.exit(0);
}

// Run the test
testConnections().catch((error) => {
  console.error('Test failed:', error);
  process.exit(1);
});
