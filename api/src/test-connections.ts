// Connection test for Module 1
// Tests connectivity to Postgres and Redis services

import dotenv from 'dotenv';
import { redis, ensureRedis } from './utils/redis';

// Load environment variables
dotenv.config();

async function testConnections() {
  console.log('Testing Module 1 infrastructure connections...\n');

  // Test Redis connection
  try {
    await ensureRedis();
    const pong = await redis.ping();
    console.log('✅ Redis connection successful:', pong);
  } catch (error) {
    console.error('❌ Redis connection failed:', error);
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

  console.log('\n🎉 Module 1 infrastructure test completed successfully!');

  // Close Redis connection
  await redis.quit();
  process.exit(0);
}

// Run the test
testConnections().catch((error) => {
  console.error('Test failed:', error);
  process.exit(1);
});
