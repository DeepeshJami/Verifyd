#!/usr/bin/env tsx
/**
 * Module 3 API Skeleton Test (External Server Version)
 * 
 * This script tests the Express API server by making requests to a running server.
 * If you want an embedded test that starts its own server, use test-api-embedded.ts instead.
 */

import { prisma } from './utils/prisma';
import { ensureRedis } from './utils/redis';

const API_BASE = 'http://localhost:3001';
const TEST_API_KEY = 'vfy_test12345678901234567890abcdef';

// Set a reasonable timeout for requests
const REQUEST_TIMEOUT = 5000; // 5 seconds

async function makeRequest(
  endpoint: string, 
  options: { method?: string; headers?: Record<string, string>; body?: any } = {}
) {
  const { method = 'GET', headers = {}, body } = options;
  
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    
    const response = await fetch(`${API_BASE}${endpoint}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    
    let data;
    try {
      data = await response.json();
    } catch {
      data = null; // Handle non-JSON responses
    }
    
    return { status: response.status, data };
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        throw new Error(`Request timeout after ${REQUEST_TIMEOUT}ms for ${endpoint}`);
      }
      if (error.message.includes('ECONNREFUSED')) {
        throw new Error(`Cannot connect to server at ${API_BASE}. Make sure the server is running with 'pnpm run dev' or 'pnpm start'.`);
      }
    }
    throw error;
  }
}

async function checkServerHealth() {
  console.log(`🔍 Checking if server is running at ${API_BASE}...`);
  try {
    const health = await makeRequest('/health');
    if (health.status === 200) {
      console.log('✅ Server is responding');
      return true;
    } else {
      console.log('❌ Server responded but health check failed');
      return false;
    }
  } catch (error) {
    console.log('❌ Server is not responding:', error instanceof Error ? error.message : error);
    return false;
  }
}

async function testAPI() {
  console.log('🧪 Testing Module 3: API Skeleton\n');

  try {
    // First check if server is running
    const serverRunning = await checkServerHealth();
    if (!serverRunning) {
      console.log('\n💡 To run this test, start the server first:');
      console.log('   pnpm run dev    (for development)');
      console.log('   pnpm run build && pnpm start    (for production)');
      console.log('\n💡 Or use the embedded test instead:');
      console.log('   pnpm run test:api:embedded');
      process.exit(1);
    }

    // Test health endpoint
    console.log('\n1. Testing health endpoint...');
    const health = await makeRequest('/health');
    if (health.status === 200 && (health.data as any).status === 'healthy') {
      console.log('✅ Health check passed');
    } else {
      throw new Error(`Health check failed: ${JSON.stringify(health)}`);
    }

    // Test API info endpoint
    console.log('2. Testing API info endpoint...');
    const info = await makeRequest('/api/v1');
    if (info.status === 200 && (info.data as any).message === 'Verifyd API v1') {
      console.log('✅ API info endpoint passed');
    } else {
      throw new Error(`API info failed: ${JSON.stringify(info)}`);
    }

    // Test authentication - no API key
    console.log('3. Testing authentication (no API key)...');
    const noAuth = await makeRequest('/api/v1/partner/me');
    if (noAuth.status === 401 && (noAuth.data as any).error === 'Invalid API key') {
      console.log('✅ No API key rejection passed');
    } else {
      throw new Error(`No auth test failed: ${JSON.stringify(noAuth)}`);
    }

    // Test authentication - invalid API key
    console.log('4. Testing authentication (invalid API key)...');
    const badAuth = await makeRequest('/api/v1/partner/me', {
      headers: { 'x-api-key': 'invalid-key' }
    });
    if (badAuth.status === 401) {
      console.log('✅ Invalid API key rejection passed');
    } else {
      throw new Error(`Bad auth test failed: ${JSON.stringify(badAuth)}`);
    }

    // Test authentication - valid API key
    console.log('5. Testing authentication (valid API key)...');
    const goodAuth = await makeRequest('/api/v1/partner/me', {
      headers: { 'x-api-key': TEST_API_KEY }
    });
    if (goodAuth.status === 200 && (goodAuth.data as any).name === 'Test Partner Inc') {
      console.log('✅ Valid API key authentication passed');
    } else {
      throw new Error(`Good auth test failed: ${JSON.stringify(goodAuth)}`);
    }

    // Test placeholder endpoints
    console.log('6. Testing placeholder endpoints...');
    const verify = await makeRequest('/api/v1/partner/verify', {
      method: 'POST',
      headers: { 'x-api-key': TEST_API_KEY }
    });
    if (verify.status === 501 && (verify.data as any).error === 'Not Implemented') {
      console.log('✅ Placeholder endpoint works correctly');
    } else {
      throw new Error(`Placeholder test failed: ${JSON.stringify(verify)}`);
    }

    // Test 404 handling
    console.log('7. Testing 404 handling...');
    const notFound = await makeRequest('/nonexistent');
    if (notFound.status === 404 && (notFound.data as any).error === 'Not Found') {
      console.log('✅ 404 handling passed');
    } else {
      throw new Error(`404 test failed: ${JSON.stringify(notFound)}`);
    }

    console.log('\n🎉 All Module 3 API tests passed!');

    // Test infrastructure connections
    console.log('\n🔧 Testing infrastructure connections...');
    await ensureRedis();
    console.log('✅ Redis connection successful');
    
    await prisma.$queryRaw`SELECT 1`;
    console.log('✅ Database connection successful');

    console.log('\n🚀 Module 3: API Skeleton implementation is complete and working!');

  } catch (error) {
    console.error('\n❌ API test failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Run tests if this script is executed directly
if (require.main === module) {
  testAPI();
}

export { testAPI };
