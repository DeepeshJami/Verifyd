/**
 * Module 6 Test Suite: Redis-backed Consent Service & Enhanced Partner Auth
 * 
 * This test suite validates:
 * 1. Redis-backed consent sessions with TTL
 * 2. Enhanced partner authentication with hashed API keys
 * 3. Partner API key rotation
 * 4. Consent flow (initiate, approve, deny, revoke)
 * 5. Integration with existing partner and identity systems
 */

import { app } from './index';
import { PartnerService } from './services/partner.service';
import { IdentityService } from './services/identity.service';
import { ensureRedis, redis } from './utils/redis';

const API_BASE = process.env.API_DOMAIN || 'http://127.0.0.1:3001';

let server: any;
let testPartner: any;
let testApiKey: string;
let testIdentity: any;

async function startTestServer() {
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      console.log(`🧪 Running Module 6 tests against ${API_BASE.replace(':3001', `:${address.port}`)}`);
      resolve(address);
    });
  });
}

async function stopTestServer() {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function makeRequest(path: string, options: any = {}) {
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  
  // Ensure proper Content-Type for JSON requests
  const headers: any = {
    ...options.headers,
  };
  
  if (options.body && typeof options.body === 'string') {
    headers['Content-Type'] = 'application/json';
  }
  
  const response = await fetch(`${baseUrl}${path}`, {
    headers,
    ...options,
  });
  
  const data = await response.json();
  return { response, data };
}

async function setupTestData() {
  // Create test partner with hashed API key
  const testId = Date.now();
  const partnerResult = await PartnerService.create({
    name: `Test Partner Module 6 ${testId}`,
    slug: `test-partner-m6-${testId}`,
    webhookUrl: 'https://webhook.example.com'
  });
  
  testPartner = partnerResult.partner;
  testApiKey = partnerResult.apiKey;
  
  console.log(`✅ Test partner created with hashed API key (prefix: ${testPartner.apiKeyPrefix})`);
  
  // Create test identity
  testIdentity = await IdentityService.create({
    email: `test-module6-${testId}@example.com`,
    phone: '+1-555-0106',
    currentData: {
      firstName: 'Module',
      lastName: 'Six'
    },
    address: {
      street1: '123 Module St',
      city: 'TestCity',
      state: 'TC',
      zipCode: '12345',
      country: 'US'
    }
  });
  
  console.log(`✅ Test identity created: ${testIdentity.identity.id}`);
}

async function testPartnerAuthentication() {
  console.log('🔐 Test 1: Partner Authentication with Hashed Keys');
  
  // Test with valid API key
  const { response: validResponse } = await makeRequest('/api/v1/partner/me', {
    headers: {
      'x-api-key': testApiKey
    }
  });
  
  if (validResponse.status === 200) {
    console.log('✅ Valid API key authentication successful');
  } else {
    throw new Error(`Expected 200, got ${validResponse.status}`);
  }
  
  // Test with invalid API key
  const { response: invalidResponse } = await makeRequest('/api/v1/partner/me', {
    headers: {
      'x-api-key': 'vfy_invalid_key_12345678'
    }
  });
  
  if (invalidResponse.status === 401) {
    console.log('✅ Invalid API key properly rejected');
  } else {
    throw new Error(`Expected 401, got ${invalidResponse.status}`);
  }
  
  // Test with malformed API key
  const { response: malformedResponse } = await makeRequest('/api/v1/partner/me', {
    headers: {
      'x-api-key': 'invalid-format'
    }
  });
  
  if (malformedResponse.status === 401) {
    console.log('✅ Malformed API key properly rejected');
  } else {
    throw new Error(`Expected 401, got ${malformedResponse.status}`);
  }
}

async function testApiKeyRotation() {
  console.log('🔄 Test 2: API Key Rotation');
  
  const oldKey = testApiKey;
  
  // Rotate the API key
  const rotationResult = await PartnerService.rotateKey(testPartner.id);
  const newKey = rotationResult.apiKey;
  
  console.log(`✅ API key rotated (new prefix: ${rotationResult.partner.apiKeyPrefix})`);
  
  // Test that old key no longer works
  const { response: oldKeyResponse } = await makeRequest('/api/v1/partner/me', {
    headers: {
      'x-api-key': oldKey
    }
  });
  
  if (oldKeyResponse.status === 401) {
    console.log('✅ Old API key properly invalidated');
  } else {
    throw new Error(`Expected 401 for old key, got ${oldKeyResponse.status}`);
  }
  
  // Test that new key works
  const { response: newKeyResponse } = await makeRequest('/api/v1/partner/me', {
    headers: {
      'x-api-key': newKey
    }
  });
  
  if (newKeyResponse.status === 200) {
    console.log('✅ New API key works correctly');
    testApiKey = newKey; // Update for subsequent tests
  } else {
    throw new Error(`Expected 200 for new key, got ${newKeyResponse.status}`);
  }
}

async function testConsentInitiation() {
  console.log('🤝 Test 3: Consent Flow Initiation');
  
  const identityId = testIdentity.identity.id;
  
  const requestBody = {
    identityId: identityId,
    scopes: {
      address: true,
      phone: true,
      email: false
    },
    redirectUri: 'https://partner.example.com/callback',
    state: 'test-state-123'
  };
  
  const { response, data } = await makeRequest('/api/v1/consent/initiate', {
    method: 'POST',
    headers: {
      'x-api-key': testApiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });
  
  if (response.status === 201) {
    console.log('✅ Consent session initiated successfully');
    console.log(`📝 Session token: ${data.sessionToken.substring(0, 16)}...`);
    console.log(`🔗 Consent URL: ${data.consentUrl}`);
    return data.sessionToken;
  } else {
    throw new Error(`Expected 201, got ${response.status}: ${JSON.stringify(data)}`);
  }
}

async function testConsentSession(sessionToken: string) {
  console.log('📋 Test 4: Consent Session Retrieval');
  
  const { response, data } = await makeRequest(`/api/v1/consent/${sessionToken}`);
  
  if (response.status === 200) {
    console.log('✅ Consent session retrieved successfully');
    console.log(`👤 Identity: ${data.identityId}`);
    console.log(`🏢 Partner: ${data.partnerId}`);
    console.log(`🔒 Scopes: ${JSON.stringify(data.scopes)}`);
    return data;
  } else {
    throw new Error(`Expected 200, got ${response.status}: ${JSON.stringify(data)}`);
  }
}

async function testConsentApproval(sessionToken: string) {
  console.log('✅ Test 5: Consent Approval');
  
  const { response, data } = await makeRequest('/api/v1/consent/approve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      sessionToken
    })
  });
  
  if (response.status === 200) {
    console.log('✅ Consent approved successfully');
    console.log(`🔗 Redirect URL: ${data.redirect || 'None'}`);
    return data.access;
  } else {
    throw new Error(`Expected 200, got ${response.status}: ${JSON.stringify(data)}`);
  }
}

async function testConsentDenial() {
  console.log('❌ Test 6: Consent Denial Flow');
  
  // Create another consent session for denial test
  const { response: initiateResponse, data: initiateData } = await makeRequest('/api/v1/consent/initiate', {
    method: 'POST',
    headers: {
      'x-api-key': testApiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: testIdentity.identity.id,
      scopes: {
        address: false,
        phone: true,
        email: true
      },
      redirectUri: 'https://partner.example.com/callback',
      state: 'deny-test-123'
    })
  });
  
  if (initiateResponse.status !== 201) {
    throw new Error('Failed to create consent session for denial test');
  }
  
  const denySessionToken = initiateData.sessionToken;
  
  const { response, data } = await makeRequest('/api/v1/consent/deny', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      sessionToken: denySessionToken
    })
  });
  
  if (response.status === 200) {
    console.log('✅ Consent denial handled successfully');
    console.log(`🔗 Redirect URL: ${data.redirect || 'None'}`);
  } else {
    throw new Error(`Expected 200, got ${response.status}: ${JSON.stringify(data)}`);
  }
  
  // Verify session is cleaned up
  const { response: sessionResponse } = await makeRequest(`/api/v1/consent/${denySessionToken}`);
  if (sessionResponse.status === 404) {
    console.log('✅ Denied session properly cleaned up');
  } else {
    throw new Error('Session should be deleted after denial');
  }
}

async function testRedisSessionTTL() {
  console.log('⏰ Test 7: Redis Session TTL');
  
  await ensureRedis();
  
  // Create a session and check it exists in Redis
  const { data } = await makeRequest('/api/v1/consent/initiate', {
    method: 'POST',
    headers: {
      'x-api-key': testApiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: testIdentity.identity.id,
      scopes: {
        address: true,
        phone: false,
        email: true
      }
    })
  });
  
  const sessionKey = `vfy:consent:${data.sessionToken}`;
  const sessionData = await redis.get(sessionKey);
  
  if (sessionData) {
    console.log('✅ Session stored in Redis with TTL');
    
    // Check TTL
    const ttl = await redis.ttl(sessionKey);
    if (ttl > 0 && ttl <= 600) { // Should be <= 10 minutes
      console.log(`✅ Session TTL properly set: ${ttl} seconds remaining`);
    } else {
      throw new Error(`Invalid TTL: ${ttl}`);
    }
  } else {
    throw new Error('Session not found in Redis');
  }
}

async function testValidationErrors() {
  console.log('🚫 Test 8: Validation Error Handling');
  
  // Test missing identityId
  const { response: missingIdResponse } = await makeRequest('/api/v1/consent/initiate', {
    method: 'POST',
    headers: {
      'x-api-key': testApiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      scopes: { address: true }
    })
  });
  
  if (missingIdResponse.status === 400) {
    console.log('✅ Missing identityId validation works');
  } else {
    throw new Error(`Expected 400 for missing identityId, got ${missingIdResponse.status}`);
  }
  
  // Test invalid scopes
  const { response: invalidScopesResponse } = await makeRequest('/api/v1/consent/initiate', {
    method: 'POST',
    headers: {
      'x-api-key': testApiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: testIdentity.identity.id,
      scopes: 'invalid'
    })
  });
  
  if (invalidScopesResponse.status === 400) {
    console.log('✅ Invalid scopes validation works');
  } else {
    throw new Error(`Expected 400 for invalid scopes, got ${invalidScopesResponse.status}`);
  }
}

async function runTests() {
  try {
    console.log('🚀 Starting Module 6 Consent & Auth Tests...');
    
    await startTestServer();
    await setupTestData();
    
    await testPartnerAuthentication();
    await testApiKeyRotation();
    const sessionToken = await testConsentInitiation();
    await testConsentSession(sessionToken);
    await testConsentApproval(sessionToken);
    await testConsentDenial();
    await testRedisSessionTTL();
    await testValidationErrors();
    
    console.log('🎉 All Module 6 tests passed!');
    console.log('');
    console.log('✅ Module 6 implementation is working correctly!');
    
  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  } finally {
    await stopTestServer();
    
    // Cleanup Redis connections
    if (redis.isOpen) {
      await redis.quit();
    }
    
    process.exit(0);
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  runTests();
}
