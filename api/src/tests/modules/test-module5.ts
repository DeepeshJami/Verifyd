#!/usr/bin/env tsx
/**
 * Module 5 Verification & Proof Pack Test
 * Tests verification tiers, proof pack generation, and API endpoints
 */
import { app, prisma } from './index';

const TEST_API_KEY = 'vfy_test12345678901234567890abcdef';

async function makeRequest(base: string, endpoint: string, options: { method?: string; headers?: Record<string, string>; body?: any } = {}) {
  const { method = 'GET', headers = {}, body } = options;
  
  const fetchOptions: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  };
  
  if (body && method !== 'GET') {
    fetchOptions.body = JSON.stringify(body);
  }
  
  const response = await fetch(`${base}${endpoint}`, fetchOptions);
  let data;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  
  return { status: response.status, data };
}

async function runModule5Tests(base: string) {
  console.log('🧪 Running Module 5 Verification & Proof Pack tests against', base);

  // Generate unique email for this test run
  const testId = Date.now();
  const testEmail = `verification-${testId}@example.com`;

  // First create an identity to work with
  console.log('\n📝 Setup: Create Identity');
  const createIdentityData = {
    email: testEmail,
    phone: '+1234567890',
    currentData: {
      firstName: 'Alice',
      lastName: 'Validator',
      dateOfBirth: '1985-05-15'
    },
    address: {
      street1: '456 Verify St',
      city: 'Trusttown',
      state: 'TX',
      zipCode: '78901'
    }
  };

  const createResp = await makeRequest(base, '/api/v1/identity', {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: createIdentityData
  });

  if (createResp.status !== 201) {
    throw new Error(`Create identity failed: ${createResp.status} ${JSON.stringify(createResp.data)}`);
  }

  const identityId = createResp.data.identity.id;
  console.log('✅ Test identity created:', identityId);

  // Test 1: Get Initial Verification Tier
  console.log('\n🏆 Test 1: Get Initial Verification Tier');
  const tierResp = await makeRequest(base, `/api/v1/verification/identity/${identityId}/tier`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (tierResp.status !== 200) {
    throw new Error(`Get tier failed: ${tierResp.status} ${JSON.stringify(tierResp.data)}`);
  }

  if (tierResp.data.tier !== 1 || tierResp.data.score !== 1) {
    throw new Error(`Expected tier 1 with score 1, got tier ${tierResp.data.tier} with score ${tierResp.data.score}`);
  }
  console.log('✅ Initial verification tier: 1 (Basic) with self-verification');

  // Test 2: Get Initial Verifications
  console.log('\n📋 Test 2: Get Initial Verifications');
  const verificationsResp = await makeRequest(base, `/api/v1/verification/identity/${identityId}`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (verificationsResp.status !== 200) {
    throw new Error(`Get verifications failed: ${verificationsResp.status} ${JSON.stringify(verificationsResp.data)}`);
  }

  const selfVerification = verificationsResp.data.find((v: any) => v.type === 'self');
  if (!selfVerification || selfVerification.status !== 'verified') {
    throw new Error('Expected verified self-verification');
  }
  console.log('✅ Self-verification automatically created and verified');

  // Test 3: Create Email Verification
  console.log('\n📧 Test 3: Create Email Verification');
  const emailVerificationData = {
    identityId: identityId,
    type: 'email',
    data: {
      email: testEmail,
      verificationCode: 'ABC123'
    }
  };

  const emailVerifyResp = await makeRequest(base, '/api/v1/verification', {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: emailVerificationData
  });

  if (emailVerifyResp.status !== 201) {
    throw new Error(`Create email verification failed: ${emailVerifyResp.status} ${JSON.stringify(emailVerifyResp.data)}`);
  }

  const emailVerificationId = emailVerifyResp.data.id;
  if (emailVerifyResp.data.status !== 'pending') {
    throw new Error(`Expected pending status, got ${emailVerifyResp.data.status}`);
  }
  console.log('✅ Email verification created (pending)');

  // Test 4: Verify Email
  console.log('\n✅ Test 4: Verify Email');
  const verifyEmailResp = await makeRequest(base, `/api/v1/verification/${emailVerificationId}/verify`, {
    method: 'PUT',
    headers: { 'x-api-key': TEST_API_KEY },
    body: { data: { verifiedAt: new Date(), method: 'code' } }
  });

  if (verifyEmailResp.status !== 200) {
    throw new Error(`Verify email failed: ${verifyEmailResp.status} ${JSON.stringify(verifyEmailResp.data)}`);
  }

  if (verifyEmailResp.data.status !== 'verified') {
    throw new Error(`Expected verified status, got ${verifyEmailResp.data.status}`);
  }
  console.log('✅ Email verification completed');

  // Test 5: Create Phone Verification
  console.log('\n📱 Test 5: Create Phone Verification');
  const phoneVerificationData = {
    identityId: identityId,
    type: 'phone',
    data: {
      phone: '+1234567890',
      method: 'sms'
    }
  };

  const phoneVerifyResp = await makeRequest(base, '/api/v1/verification', {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: phoneVerificationData
  });

  if (phoneVerifyResp.status !== 201) {
    throw new Error(`Create phone verification failed: ${phoneVerifyResp.status} ${JSON.stringify(phoneVerifyResp.data)}`);
  }

  const phoneVerificationId = phoneVerifyResp.data.id;
  console.log('✅ Phone verification created (pending)');

  // Test 6: Verify Phone
  console.log('\n✅ Test 6: Verify Phone');
  const verifyPhoneResp = await makeRequest(base, `/api/v1/verification/${phoneVerificationId}/verify`, {
    method: 'PUT',
    headers: { 'x-api-key': TEST_API_KEY },
    body: { data: { verifiedAt: new Date(), code: '123456' } }
  });

  if (verifyPhoneResp.status !== 200) {
    throw new Error(`Verify phone failed: ${verifyPhoneResp.status} ${JSON.stringify(verifyPhoneResp.data)}`);
  }
  console.log('✅ Phone verification completed');

  // Test 7: Check Updated Verification Tier
  console.log('\n🏆 Test 7: Check Updated Verification Tier');
  const updatedTierResp = await makeRequest(base, `/api/v1/verification/identity/${identityId}/tier`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (updatedTierResp.status !== 200) {
    throw new Error(`Get updated tier failed: ${updatedTierResp.status} ${JSON.stringify(updatedTierResp.data)}`);
  }

  // Should now be tier 2 (self: 1 + email: 2 + phone: 3 = 6 total)
  if (updatedTierResp.data.tier !== 3 || updatedTierResp.data.score !== 6) {
    throw new Error(`Expected tier 3 with score 6, got tier ${updatedTierResp.data.tier} with score ${updatedTierResp.data.score}`);
  }
  console.log('✅ Verification tier upgraded to 3 (Enhanced) with email + phone');

  // Test 8: Get Initial Proof Pack
  console.log('\n📦 Test 8: Get Initial Proof Pack');
  const proofPacksResp = await makeRequest(base, `/api/v1/proofpack/identity/${identityId}`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (proofPacksResp.status !== 200) {
    throw new Error(`Get proof packs failed: ${proofPacksResp.status} ${JSON.stringify(proofPacksResp.data)}`);
  }

  if (proofPacksResp.data.length === 0) {
    throw new Error('Expected at least one proof pack');
  }

  const initialProofPack = proofPacksResp.data.find((p: any) => p.version === 1);
  if (!initialProofPack) {
    throw new Error('Expected proof pack for version 1');
  }
  console.log('✅ Initial proof pack exists for identity creation');

  // Test 9: Verify Proof Pack Integrity
  console.log('\n🔍 Test 9: Verify Proof Pack Integrity');
  const verifyResp = await makeRequest(base, `/api/v1/proofpack/${initialProofPack.id}/verify`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (verifyResp.status !== 200) {
    throw new Error(`Verify proof pack failed: ${verifyResp.status} ${JSON.stringify(verifyResp.data)}`);
  }

  if (!verifyResp.data.valid) {
    throw new Error(`Proof pack integrity check failed: ${JSON.stringify(verifyResp.data.errors)}`);
  }
  console.log('✅ Proof pack integrity verified');

  // Test 10: Get Verification Chain
  console.log('\n🔗 Test 10: Get Verification Chain');
  const chainResp = await makeRequest(base, `/api/v1/proofpack/identity/${identityId}/chain`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (chainResp.status !== 200) {
    throw new Error(`Get verification chain failed: ${chainResp.status} ${JSON.stringify(chainResp.data)}`);
  }

  if (!chainResp.data.validation.valid) {
    throw new Error(`Verification chain is invalid: ${JSON.stringify(chainResp.data.validation.errors)}`);
  }
  console.log('✅ Verification chain is valid');

  // Test 11: Update Identity and Check New Proof Pack
  console.log('\n📝 Test 11: Update Identity and Check New Proof Pack');
  const updateData = {
    currentData: {
      firstName: 'Alice',
      lastName: 'Verified',
      middleName: 'Marie'
    }
  };

  const updateResp = await makeRequest(base, `/api/v1/identity/${identityId}`, {
    method: 'PUT',
    headers: { 'x-api-key': TEST_API_KEY },
    body: updateData
  });

  if (updateResp.status !== 200) {
    throw new Error(`Update identity failed: ${updateResp.status} ${JSON.stringify(updateResp.data)}`);
  }

  // Check for new proof pack
  const newProofPacksResp = await makeRequest(base, `/api/v1/proofpack/identity/${identityId}`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (newProofPacksResp.status !== 200) {
    throw new Error(`Get new proof packs failed: ${newProofPacksResp.status}`);
  }

  const version2ProofPack = newProofPacksResp.data.find((p: any) => p.version === 2);
  if (!version2ProofPack) {
    throw new Error('Expected proof pack for version 2 after update');
  }
  console.log('✅ New proof pack created for identity update');

  // Test 12: Test Verification Failure
  console.log('\n❌ Test 12: Test Verification Failure');
  const documentVerificationData = {
    identityId: identityId,
    type: 'document',
    data: {
      documentType: 'passport',
      documentNumber: 'TEST123456'
    }
  };

  const docVerifyResp = await makeRequest(base, '/api/v1/verification', {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: documentVerificationData
  });

  if (docVerifyResp.status !== 201) {
    throw new Error(`Create document verification failed: ${docVerifyResp.status}`);
  }

  const failResp = await makeRequest(base, `/api/v1/verification/${docVerifyResp.data.id}/fail`, {
    method: 'PUT',
    headers: { 'x-api-key': TEST_API_KEY },
    body: { reason: 'Document could not be verified' }
  });

  if (failResp.status !== 200) {
    throw new Error(`Fail verification failed: ${failResp.status}`);
  }

  if (failResp.data.status !== 'failed') {
    throw new Error(`Expected failed status, got ${failResp.data.status}`);
  }
  console.log('✅ Verification failure handled correctly');

  // Test 13: Validation Testing
  console.log('\n❌ Test 13: Validation Testing');
  const invalidVerificationResp = await makeRequest(base, '/api/v1/verification', {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: { identityId: identityId, type: 'invalid_type' }
  });

  if (invalidVerificationResp.status !== 400) {
    throw new Error(`Expected 400 for invalid type, got ${invalidVerificationResp.status}`);
  }
  console.log('✅ Validation working correctly');

  console.log('\n🎉 All Module 5 Verification & Proof Pack tests passed!');
}

async function main() {
  const port = 3001 + Math.floor(Math.random() * 1000);
  const server = app.listen(port, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;

  try {
    await runModule5Tests(base);
    console.log('\n✅ Module 5 implementation is working correctly!');
  } catch (error) {
    console.error('\n❌ Test failed:', error);
    process.exit(1);
  } finally {
    server.close();
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main();
}
