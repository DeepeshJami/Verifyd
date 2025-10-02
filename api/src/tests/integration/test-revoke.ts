#!/usr/bin/env tsx
/**
 * Test for the newly added revoke functionality
 */
import { app } from './index';
import { PartnerService } from './services/partner.service';
import { IdentityService } from './services/identity.service';

let server: any;
let testPartner: any;
let testApiKey: string;
let testIdentity: any;

async function startTestServer() {
  return new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const port = (server.address() as any).port;
      console.log(`🧪 Test server running on http://127.0.0.1:${port}`);
      resolve();
    });
  });
}

async function stopTestServer() {
  if (server) {
    server.close();
  }
}

async function makeRequest(path: string, options: any = {}) {
  const port = (server.address() as any).port;
  const url = `http://127.0.0.1:${port}${path}`;
  
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  
  let data;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  
  return { response, data };
}

async function setupTestData() {
  console.log('📝 Setting up test data...');
  
  // Create test partner with unique slug
  const timestamp = Date.now();
  const partnerResult = await PartnerService.create({
    name: 'Revoke Test Partner',
    slug: `revoke-test-partner-${timestamp}`,
    webhookUrl: 'https://revoke-test.example.com/webhook'
  });
  
  testPartner = partnerResult.partner;
  testApiKey = partnerResult.apiKey;
  
  console.log(`✅ Test partner created with hashed API key (prefix: ${testPartner.apiKeyPrefix})`);
  
  // Create test identity with unique email
  testIdentity = await IdentityService.create({
    email: `revoke-test-${timestamp}@example.com`,
    phone: '+1-555-999-0000',
    currentData: {
      firstName: 'Revoke',
      lastName: 'Testuser',
      dateOfBirth: '1990-01-01'
    },
    address: {
      street1: '123 Revoke Test St',
      city: 'Test City',
      state: 'CA',
      zipCode: '90210',
      country: 'US'
    }
  });
  
  console.log(`✅ Test identity created: ${testIdentity.identity.id}`);
}

async function testRevokeFlow() {
  console.log('🔄 Testing revoke functionality...');
  
  const identityId = testIdentity.identity.id;
  const partnerId = testPartner.id;
  
  // Step 1: Create a consent session and approve it
  console.log('1️⃣ Creating and approving consent...');
  
  const { response: initiateResponse, data: initiateData } = await makeRequest('/api/v1/consent/initiate', {
    method: 'POST',
    headers: {
      'x-api-key': testApiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: identityId,
      scopes: {
        address: true,
        phone: true,
        email: true
      }
    })
  });
  
  if (initiateResponse.status !== 201) {
    throw new Error(`Failed to initiate consent: ${JSON.stringify(initiateData)}`);
  }
  
  const sessionToken = initiateData.sessionToken;
  
  const { response: approveResponse, data: approveData } = await makeRequest('/api/v1/consent/approve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      sessionToken: sessionToken
    })
  });
  
  if (approveResponse.status !== 200) {
    throw new Error(`Failed to approve consent: ${JSON.stringify(approveData)}`);
  }
  
  console.log('✅ Consent approved successfully');
  
  // Step 2: Test revoke functionality
  console.log('2️⃣ Testing revoke...');
  
  const { response: revokeResponse, data: revokeData } = await makeRequest('/api/v1/consent/revoke', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: identityId,
      partnerId: partnerId
    })
  });
  
  if (revokeResponse.status !== 200) {
    throw new Error(`Failed to revoke consent: ${JSON.stringify(revokeData)}`);
  }
  
  if (revokeData.status !== 'revoked') {
    throw new Error(`Expected status 'revoked', got: ${revokeData.status}`);
  }
  
  console.log('✅ Consent revoked successfully');
  
  // Step 3: Test revoking already revoked consent
  console.log('3️⃣ Testing double revoke (should fail)...');
  
  const { response: doubleRevokeResponse, data: doubleRevokeData } = await makeRequest('/api/v1/consent/revoke', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: identityId,
      partnerId: partnerId
    })
  });
  
  if (doubleRevokeResponse.status !== 400) {
    throw new Error(`Expected 400 for double revoke, got: ${doubleRevokeResponse.status}`);
  }
  
  if (!doubleRevokeData.message.includes('already revoked')) {
    throw new Error(`Expected 'already revoked' message, got: ${doubleRevokeData.message}`);
  }
  
  console.log('✅ Double revoke properly rejected');
  
  // Step 4: Test revoke with invalid identity
  console.log('4️⃣ Testing revoke with invalid identity...');
  
  const { response: invalidIdResponse, data: invalidIdData } = await makeRequest('/api/v1/consent/revoke', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: '00000000-0000-0000-0000-000000000000',
      partnerId: partnerId
    })
  });
  
  if (invalidIdResponse.status !== 400) {
    throw new Error(`Expected 400 for invalid identity, got: ${invalidIdResponse.status}`);
  }
  
  if (!invalidIdData.message.includes('Identity not found')) {
    throw new Error(`Expected 'Identity not found' message, got: ${invalidIdData.message}`);
  }
  
  console.log('✅ Invalid identity properly rejected');
  
  // Step 5: Test revoke with invalid partner
  console.log('5️⃣ Testing revoke with invalid partner...');
  
  const { response: invalidPartnerResponse, data: invalidPartnerData } = await makeRequest('/api/v1/consent/revoke', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      identityId: identityId,
      partnerId: '00000000-0000-0000-0000-000000000000'
    })
  });
  
  if (invalidPartnerResponse.status !== 400) {
    throw new Error(`Expected 400 for invalid partner, got: ${invalidPartnerResponse.status}`);
  }
  
  if (!invalidPartnerData.message.includes('Partner not found')) {
    throw new Error(`Expected 'Partner not found' message, got: ${invalidPartnerData.message}`);
  }
  
  console.log('✅ Invalid partner properly rejected');
  
  console.log('🎉 All revoke tests passed!');
}

async function runTests() {
  try {
    await startTestServer();
    await setupTestData();
    await testRevokeFlow();
    console.log('\n✅ All revoke functionality tests passed!');
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  } finally {
    await stopTestServer();
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  runTests();
}
