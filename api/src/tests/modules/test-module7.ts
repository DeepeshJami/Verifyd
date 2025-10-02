#!/usr/bin/env tsx
/**
 * Module 7 Test Suite: Proof Pack v0 & Verification Tiers v0
 * 
 * This test suite validates Module 7 requirements:
 * 1. Proof packs are created for address changes
 * 2. HMAC signatures recompute deterministically
 * 3. Self-verification is seeded and working
 * 4. Partners can store/inspect proof manifests
 * 5. Verification tiers work correctly
 */

import { app } from './index';
import { PartnerService } from './services/partner.service';
import { IdentityService } from './services/identity.service';

const API_BASE = process.env.API_DOMAIN || 'http://127.0.0.1:3001';

let server: any;
let testPartner: any;
let testApiKey: string;
let testIdentity: any;

async function startTestServer() {
  return new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const port = (server.address() as any).port;
      console.log(`🧪 Module 7 test server running on http://127.0.0.1:${port}`);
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
  console.log('📝 Setting up Module 7 test data...');
  
  // Create test partner
  const timestamp = Date.now();
  const partnerResult = await PartnerService.create({
    name: 'Module 7 Test Partner',
    slug: `module7-test-partner-${timestamp}`,
    webhookUrl: 'https://module7-test.example.com/webhook'
  });
  
  testPartner = partnerResult.partner;
  testApiKey = partnerResult.apiKey;
  
  console.log(`✅ Test partner created with hashed API key (prefix: ${testPartner.apiKeyPrefix})`);
  
  // Create test identity with address
  testIdentity = await IdentityService.create({
    email: `module7-test-${timestamp}@example.com`,
    phone: '+1-555-777-0000',
    currentData: {
      firstName: 'Module7',
      lastName: 'Testuser',
      dateOfBirth: '1990-01-01'
    },
    address: {
      street1: '123 Module 7 St',
      city: 'Test City',
      state: 'CA',
      zipCode: '90210',
      country: 'US'
    }
  });
  
  console.log(`✅ Test identity created: ${testIdentity.identity.id}`);
}

async function testSelfVerificationSeeded() {
  console.log('🔍 Test 1: Self-Verification Seeded');
  
  const { response, data } = await makeRequest(`/api/v1/verification/identity/${testIdentity.identity.id}`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (response.status !== 200) {
    throw new Error(`Failed to get verifications: ${response.status} ${JSON.stringify(data)}`);
  }
  
  const selfVerification = data.find((v: any) => v.type === 'self');
  if (!selfVerification) {
    throw new Error('Self-verification not found');
  }
  
  if (selfVerification.status !== 'verified') {
    throw new Error(`Self-verification should be verified, got: ${selfVerification.status}`);
  }
  
  console.log('✅ Self-verification automatically created and verified');
}

async function testInitialVerificationTier() {
  console.log('🏆 Test 2: Initial Verification Tier');
  
  const { response, data } = await makeRequest(`/api/v1/verification/identity/${testIdentity.identity.id}/tier`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (response.status !== 200) {
    throw new Error(`Failed to get verification tier: ${response.status} ${JSON.stringify(data)}`);
  }
  
  if (data.tier !== 1 || data.score !== 1) {
    throw new Error(`Expected tier 1 with score 1, got tier ${data.tier} with score ${data.score}`);
  }
  
  if (!data.verifications.includes('self')) {
    throw new Error('Expected self-verification in verifications list');
  }
  
  console.log('✅ Initial verification tier: 1 (Basic) with self-verification');
}

async function testInitialProofPackCreated() {
  console.log('📦 Test 3: Initial Proof Pack Created');
  
  const { response, data } = await makeRequest(`/api/v1/proofpack/identity/${testIdentity.identity.id}`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (response.status !== 200) {
    throw new Error(`Failed to get proof packs: ${response.status} ${JSON.stringify(data)}`);
  }
  
  if (data.length === 0) {
    throw new Error('Expected at least one proof pack');
  }
  
  const initialProofPack = data.find((p: any) => p.version === 1);
  if (!initialProofPack) {
    throw new Error('Expected proof pack for version 1');
  }
  
  console.log('✅ Initial proof pack exists for identity creation');
  return initialProofPack;
}

async function testProofPackSignatureIntegrity(proofPackId: string) {
  console.log('🔍 Test 4: Proof Pack Signature Integrity');
  
  const { response, data } = await makeRequest(`/api/v1/proofpack/${proofPackId}/verify`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (response.status !== 200) {
    throw new Error(`Failed to verify proof pack: ${response.status} ${JSON.stringify(data)}`);
  }
  
  if (!data.valid) {
    throw new Error(`Proof pack integrity check failed: ${JSON.stringify(data.errors)}`);
  }
  
  console.log('✅ Proof pack signature verified successfully');
}

async function testDeterministicSignature() {
  console.log('🔐 Test 5: Deterministic Signature Recomputation');
  
  // Get a proof pack manifest
  const { response: packResponse, data: packData } = await makeRequest(`/api/v1/proofpack/identity/${testIdentity.identity.id}`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (packResponse.status !== 200 || packData.length === 0) {
    throw new Error('Failed to get proof pack for signature test');
  }
  
  const proofPack = packData[0];
  
  // Verify the manifest signature using the utility endpoint
  const { response, data } = await makeRequest('/api/v1/proofpack/verify-manifest', {
    method: 'POST',
    headers: { 'x-api-key': testApiKey },
    body: JSON.stringify({
      manifest: proofPack.manifest,
      signature: proofPack.signature
    })
  });
  
  if (response.status !== 200) {
    throw new Error(`Failed to verify manifest signature: ${response.status} ${JSON.stringify(data)}`);
  }
  
  if (!data.valid) {
    throw new Error('Manifest signature verification failed');
  }
  
  console.log('✅ Signature recomputes deterministically');
}

async function testAddressChangeCreatesProofPack() {
  console.log('🏠 Test 6: Address Change Creates Proof Pack');
  
  // Get initial proof pack count
  const { response: initialResponse, data: initialPacks } = await makeRequest(`/api/v1/proofpack/identity/${testIdentity.identity.id}`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (initialResponse.status !== 200) {
    throw new Error('Failed to get initial proof packs');
  }
  
  const initialCount = initialPacks.length;
  
  // Create a new address
  const { response: addressResponse, data: addressData } = await makeRequest(`/api/v1/identity/${testIdentity.identity.id}/address`, {
    method: 'POST',
    headers: { 'x-api-key': testApiKey },
    body: JSON.stringify({
      street1: '456 New Address St',
      city: 'New City',
      state: 'NY',
      zipCode: '10001',
      country: 'US'
    })
  });
  
  if (addressResponse.status !== 201) {
    throw new Error(`Failed to create new address: ${addressResponse.status} ${JSON.stringify(addressData)}`);
  }
  
  console.log('✅ New address created successfully');
  
  // Check that a new proof pack was created
  const { response: newResponse, data: newPacks } = await makeRequest(`/api/v1/proofpack/identity/${testIdentity.identity.id}`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (newResponse.status !== 200) {
    throw new Error('Failed to get updated proof packs');
  }
  
  if (newPacks.length !== initialCount + 1) {
    throw new Error(`Expected ${initialCount + 1} proof packs, got ${newPacks.length}`);
  }
  
  // Check that the new proof pack is for address change
  const addressProofPack = newPacks.find((p: any) => p.triggeredBy === 'address.changed');
  if (!addressProofPack) {
    throw new Error('Expected proof pack with triggeredBy: address.changed');
  }
  
  console.log('✅ Address change created new proof pack');
  return addressProofPack;
}

async function testVerificationTierProgression() {
  console.log('🏆 Test 7: Verification Tier Progression');
  
  // Add email verification
  const { response: emailResponse, data: emailData } = await makeRequest('/api/v1/verification', {
    method: 'POST',
    headers: { 'x-api-key': testApiKey },
    body: JSON.stringify({
      identityId: testIdentity.identity.id,
      type: 'email',
      data: {
        email: testIdentity.identity.email,
        verificationCode: 'TEST123'
      }
    })
  });
  
  if (emailResponse.status !== 201) {
    throw new Error(`Failed to create email verification: ${emailResponse.status} ${JSON.stringify(emailData)}`);
  }
  
  // Verify email
  const { response: verifyResponse, data: verifyData } = await makeRequest(`/api/v1/verification/${emailData.id}/verify`, {
    method: 'PUT',
    headers: { 'x-api-key': testApiKey },
    body: JSON.stringify({
      data: { verified: true }
    })
  });
  
  if (verifyResponse.status !== 200) {
    throw new Error(`Failed to verify email: ${verifyResponse.status} ${JSON.stringify(verifyData)}`);
  }
  
  console.log('✅ Email verification completed');
  
  // Check updated tier
  const { response: tierResponse, data: tierData } = await makeRequest(`/api/v1/verification/identity/${testIdentity.identity.id}/tier`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (tierResponse.status !== 200) {
    throw new Error(`Failed to get updated tier: ${tierResponse.status} ${JSON.stringify(tierData)}`);
  }
  
  // Should now be tier 2 (self: 1 + email: 2 = 3 total, which maps to tier 2)
  if (tierData.tier !== 2 || tierData.score !== 3) {
    throw new Error(`Expected tier 2 with score 3, got tier ${tierData.tier} with score ${tierData.score}`);
  }
  
  console.log('✅ Verification tier upgraded to 2 (Standard) with email verification');
}

async function testVerificationChain() {
  console.log('🔗 Test 8: Verification Chain Integrity');
  
  const { response, data } = await makeRequest(`/api/v1/proofpack/identity/${testIdentity.identity.id}/chain`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (response.status !== 200) {
    throw new Error(`Failed to get verification chain: ${response.status} ${JSON.stringify(data)}`);
  }
  
  if (!data.validation.valid) {
    throw new Error(`Verification chain is invalid: ${JSON.stringify(data.validation.errors)}`);
  }
  
  console.log(`✅ Verification chain is valid with ${data.proofPacks.length} proof packs`);
}

async function testPartnerCanInspectManifests() {
  console.log('👀 Test 9: Partners Can Inspect Proof Manifests');
  
  const { response, data } = await makeRequest(`/api/v1/proofpack/identity/${testIdentity.identity.id}`, {
    headers: { 'x-api-key': testApiKey }
  });
  
  if (response.status !== 200) {
    throw new Error(`Failed to get proof packs: ${response.status} ${JSON.stringify(data)}`);
  }
  
  for (const proofPack of data) {
    // Check that manifest is present and has required fields
    if (!proofPack.manifest) {
      throw new Error('Proof pack missing manifest');
    }
    
    const manifest = proofPack.manifest;
    if (!manifest.identityId || !manifest.version || !manifest.timestamp || !manifest.triggeredBy) {
      throw new Error('Manifest missing required fields');
    }
    
    // Check that signature is present
    if (!proofPack.signature) {
      throw new Error('Proof pack missing signature');
    }
    
    // Check that triggeredBy matches expected patterns
    const validTriggers = ['identity.updated', 'address.changed', 'verification.email.verified'];
    if (!validTriggers.some(trigger => proofPack.triggeredBy.includes(trigger.split('.')[0]))) {
      console.log(`Note: Proof pack has triggeredBy: ${proofPack.triggeredBy}`);
    }
  }
  
  console.log('✅ Partners can access and inspect proof manifests');
}

async function runModule7Tests() {
  try {
    console.log('🚀 Starting Module 7: Proof Pack v0 & Verification Tiers v0 Tests...');
    console.log(`🧪 Running Module 7 tests against ${API_BASE}`);
    
    await startTestServer();
    await setupTestData();
    
    // Test 1: Self-verification seeded
    await testSelfVerificationSeeded();
    
    // Test 2: Initial verification tier
    await testInitialVerificationTier();
    
    // Test 3: Initial proof pack created
    const initialProofPack = await testInitialProofPackCreated();
    
    // Test 4: Proof pack signature integrity
    await testProofPackSignatureIntegrity(initialProofPack.id);
    
    // Test 5: Deterministic signature recomputation
    await testDeterministicSignature();
    
    // Test 6: Address change creates proof pack
    await testAddressChangeCreatesProofPack();
    
    // Test 7: Verification tier progression
    await testVerificationTierProgression();
    
    // Test 8: Verification chain integrity
    await testVerificationChain();
    
    // Test 9: Partners can inspect manifests
    await testPartnerCanInspectManifests();
    
    console.log('\n🎉 All Module 7 tests passed!');
    console.log('\n✅ Module 7: Proof Pack v0 & Verification Tiers v0 implementation is working correctly!');
    
  } catch (error) {
    console.error('\n❌ Module 7 test failed:', error);
    process.exit(1);
  } finally {
    await stopTestServer();
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  runModule7Tests();
}

export { runModule7Tests };
