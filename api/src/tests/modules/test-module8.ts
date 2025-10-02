/**
 * Module 8 Test Suite: Partner Management & Pull API
 * 
 * This test suite validates:
 * 1. PartnerService.getStats() for dashboard basics
 * 2. PartnerAccessService.getIdentityData() enforces consent & scopes with audit
 * 3. Partner routes: /partner/info, /partner/identities/:identityId, /partner/webhook
 * 4. No consent → 403, With consent → scoped fields OK, Audit written on pulls
 */

import { app } from './index';
import { PartnerService } from './services/partner.service';
import { IdentityService } from './services/identity.service';
import { AddressService } from './services/address.service';
import { ConsentService } from './services/consent.service';

let server: any;
let testServerPort: number;
let testPartner: any;
let testApiKey: string;
let testIdentity: any;
let noConsentIdentity: any;
let revokedIdentity: any;

async function startTestServer() {
  console.log('🚀 Starting Module 8 test server...');
  testServerPort = parseInt(process.env.PORT || '3001') + 10; // Use different port for tests
  
  return new Promise((resolve) => {
    server = app.listen(testServerPort, '127.0.0.1', () => {
      console.log(`🧪 Module 8 test server running on http://127.0.0.1:${testServerPort}`);
      resolve(server);
    });
  });
}

async function stopTestServer() {
  if (server) {
    await new Promise((resolve) => {
      server.close(resolve);
    });
    console.log('🛑 Test server stopped');
  }
}

async function makeRequest(path: string, options: any = {}) {
  const url = `http://127.0.0.1:${testServerPort}${path}`;
  const defaultHeaders = {
    'Content-Type': 'application/json',
    ...(testApiKey && { 'x-api-key': testApiKey }),
    'x-request-id': `test-${Date.now()}`
  };

  try {
    const response = await fetch(url, {
      headers: { ...defaultHeaders, ...options.headers },
      ...options
    });

    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    return { response, data };
  } catch (error) {
    console.error(`Request failed for ${url}:`, error);
    throw error;
  }
}

async function setupTestData() {
  console.log('📝 Setting up Module 8 test data...');
  
  // Create test partner
  const { partner, apiKey } = await PartnerService.create({
    name: 'Module 8 Test Partner',
    slug: `module8-test-partner-${Date.now()}`,
    webhookUrl: 'https://partner.example.com/webhook'
  });
  
  testPartner = partner;
  testApiKey = apiKey;
  console.log(`✅ Test partner created with hashed API key (prefix: ${partner.apiKeyPrefix})`);
  
  // Create test identities
  const timestamp = Date.now();
  const testIdentityResult = await IdentityService.create({
    email: `test.module8.${timestamp}@example.com`,
    phone: '+1555000008',
    currentData: {
      firstName: 'Module',
      lastName: 'Eight',
      dateOfBirth: '1990-08-08'
    }
  });
  testIdentity = testIdentityResult.identity;

  // Add address to test identity
  await AddressService.create({
    identityId: testIdentity.id,
    street1: '800 Test Street',
    city: 'Test City',
    state: 'TS',
    zipCode: '80008',
    country: 'US'
  });

  const noConsentIdentityResult = await IdentityService.create({
    email: `noconsent.module8.${timestamp}@example.com`,
    phone: '+1555000088',
    currentData: {
      firstName: 'No',
      lastName: 'Consent',
      dateOfBirth: '1988-08-08'
    }
  });
  noConsentIdentity = noConsentIdentityResult.identity;

  const revokedIdentityResult = await IdentityService.create({
    email: `revoked.module8.${timestamp}@example.com`,
    phone: '+1555000888',
    currentData: {
      firstName: 'Revoked',
      lastName: 'Consent',
      dateOfBirth: '1985-08-08'
    }
  });
  revokedIdentity = revokedIdentityResult.identity;
  
  console.log(`✅ Test identities created: ${testIdentity.id}, ${noConsentIdentity.id}, ${revokedIdentity.id}`);

  // Create consent for test identity (all scopes)
  const session1 = await ConsentService.initiate(
    testPartner.id,
    testIdentity.id,
    { address: true, phone: true, email: true }
  );
  await ConsentService.approve(session1.sessionToken);

  // Create and then revoke consent for revoked identity
  const session2 = await ConsentService.initiate(
    testPartner.id,
    revokedIdentity.id,
    { address: false, phone: true, email: true }
  );
  await ConsentService.approve(session2.sessionToken);
  await ConsentService.revoke(revokedIdentity.id, testPartner.id);
  
  console.log('✅ Test consent relationships created');
}

async function testPartnerInfo() {
  console.log('📊 Test 1: Partner Dashboard Info');
  
  const { response, data } = await makeRequest('/api/v1/partner/info');
  
  if (response.status !== 200) {
    throw new Error(`Expected 200, got ${response.status}: ${JSON.stringify(data)}`);
  }

  // Verify partner info structure
  if (!data.partner || !data.stats) {
    throw new Error('Response missing partner or stats');
  }

  console.log('✅ Partner info retrieved successfully');
  console.log(`📈 Stats: ${data.stats.activeConsents} active, ${data.stats.revokedConsents} revoked`);
  console.log(`📊 Scopes: ${JSON.stringify(data.stats.scopeBreakdown)}`);
  
  return data;
}

async function testPartnerIdentitiesList() {
  console.log('👥 Test 2: Partner Identities List');
  
  const { response, data } = await makeRequest('/api/v1/partner/identities');
  
  if (response.status !== 200) {
    throw new Error(`Expected 200, got ${response.status}: ${JSON.stringify(data)}`);
  }

  if (!data.identities || !Array.isArray(data.identities)) {
    throw new Error('Response missing identities array');
  }

  console.log('✅ Partner identities list retrieved successfully');
  console.log(`📋 Found ${data.total} identities with active consent`);
  
  return data;
}

async function testIdentityDataWithConsent() {
  console.log('🔓 Test 3: Identity Data Access (With Consent)');
  
  const { response, data } = await makeRequest(`/api/v1/partner/identities/${testIdentity.id}`);
  
  if (response.status !== 200) {
    throw new Error(`Expected 200, got ${response.status}: ${JSON.stringify(data)}`);
  }

  // Verify scoped data access
  if (!data.identity || !data.access || !data.address) {
    throw new Error('Response missing expected data sections');
  }

  if (!data.identity.email || !data.identity.phone) {
    throw new Error('Expected email and phone to be included with consent');
  }

  if (!data.address.street1 || !data.address.city) {
    throw new Error('Expected address data to be included with consent');
  }

  console.log('✅ Identity data accessed successfully with full consent');
  console.log(`📧 Email: ${data.identity.email}`);
  console.log(`📱 Phone: ${data.identity.phone}`);
  console.log(`🏠 Address: ${data.address.street1}, ${data.address.city}`);
  
  return data;
}

async function testIdentityDataNoConsent() {
  console.log('🔒 Test 4: Identity Data Access (No Consent)');
  
  const { response, data } = await makeRequest(`/api/v1/partner/identities/${noConsentIdentity.id}`);
  
  if (response.status !== 403) {
    throw new Error(`Expected 403 for no consent, got: ${response.status}`);
  }

  if (!data.error || (!data.message.includes('consent') && !data.message.includes('Consent'))) {
    throw new Error(`Expected consent-related error message, got: ${data.message}`);
  }

  console.log('✅ No consent properly rejected with 403');
  
  return data;
}

async function testIdentityDataRevokedConsent() {
  console.log('❌ Test 5: Identity Data Access (Revoked Consent)');
  
  const { response, data } = await makeRequest(`/api/v1/partner/identities/${revokedIdentity.id}`);
  
  if (response.status !== 403) {
    throw new Error(`Expected 403 for revoked consent, got: ${response.status}`);
  }

  if (!data.error || (!data.message.includes('consent') && !data.message.includes('Consent'))) {
    throw new Error(`Expected consent-related error message, got: ${data.message}`);
  }

  console.log('✅ Revoked consent properly rejected with 403');
  
  return data;
}

async function testConsentStatusCheck() {
  console.log('📋 Test 6: Consent Status Check');
  
  // Check active consent
  const { response: activeResponse, data: activeData } = await makeRequest(
    `/api/v1/partner/identities/${testIdentity.id}/consent`
  );
  
  if (activeResponse.status !== 200) {
    throw new Error(`Expected 200 for consent status, got: ${activeResponse.status}`);
  }

  if (activeData.status !== 'active' || !activeData.scopes) {
    throw new Error(`Expected active consent with scopes, got: ${JSON.stringify(activeData)}`);
  }

  // Check no consent
  const { response: noConsentResponse, data: noConsentData } = await makeRequest(
    `/api/v1/partner/identities/${noConsentIdentity.id}/consent`
  );
  
  if (noConsentResponse.status !== 200) {
    throw new Error(`Expected 200 for no consent status, got: ${noConsentResponse.status}`);
  }

  if (noConsentData.status !== 'no_consent') {
    throw new Error(`Expected no_consent status, got: ${noConsentData.status}`);
  }

  // Check revoked consent
  const { response: revokedResponse, data: revokedData } = await makeRequest(
    `/api/v1/partner/identities/${revokedIdentity.id}/consent`
  );
  
  if (revokedResponse.status !== 200) {
    throw new Error(`Expected 200 for revoked consent status, got: ${revokedResponse.status}`);
  }

  if (revokedData.status !== 'revoked') {
    throw new Error(`Expected revoked status, got: ${revokedData.status}`);
  }

  console.log('✅ Consent status checks working correctly');
  console.log(`📊 Active: ${activeData.status}, No consent: ${noConsentData.status}, Revoked: ${revokedData.status}`);
  
  return { activeData, noConsentData, revokedData };
}

async function testWebhookEndpoint() {
  console.log('🔗 Test 7: Webhook Endpoint');
  
  const webhookPayload = {
    event: 'identity.verified',
    identityId: testIdentity.id,
    timestamp: new Date().toISOString()
  };

  const { response, data } = await makeRequest('/api/v1/partner/webhook', {
    method: 'POST',
    body: JSON.stringify(webhookPayload)
  });
  
  if (response.status !== 200) {
    throw new Error(`Expected 200 for webhook, got: ${response.status}: ${JSON.stringify(data)}`);
  }

  if (data.status !== 'received' || data.partnerId !== testPartner.id) {
    throw new Error(`Expected webhook confirmation, got: ${JSON.stringify(data)}`);
  }

  console.log('✅ Webhook endpoint working correctly');
  console.log(`📨 Webhook processed for partner: ${data.partnerId}`);
  
  return data;
}

async function testUnauthorizedAccess() {
  console.log('🚫 Test 8: Unauthorized Access');
  
  // Test without API key
  const { response, data } = await makeRequest('/api/v1/partner/info', {
    headers: { 'x-api-key': undefined }
  });
  
  if (response.status !== 401) {
    throw new Error(`Expected 401 for unauthorized access, got: ${response.status}`);
  }

  console.log('✅ Unauthorized access properly rejected with 401');
  
  return data;
}

async function testAuditLogging() {
  console.log('📝 Test 9: Audit Logging Verification');
  
  // Access identity data to generate audit log
  await makeRequest(`/api/v1/partner/identities/${testIdentity.id}`);
  
  // Import prisma to check audit logs directly
  const { prisma } = await import('./utils/prisma');
  
  const auditLogs = await prisma.auditLog.findMany({
    where: {
      action: 'data.accessed',
      identityId: testIdentity.id
    },
    orderBy: { createdAt: 'desc' },
    take: 1
  });

  if (auditLogs.length === 0) {
    throw new Error('No audit log found for data access');
  }

  const auditLog = auditLogs[0];
  if (auditLog.actor !== 'partner') {
    throw new Error(`Expected actor 'partner', got: ${auditLog.actor}`);
  }

  if (!auditLog.metadata || typeof auditLog.metadata !== 'object') {
    throw new Error('Expected audit log metadata');
  }

  const metadata = auditLog.metadata as any;
  if (metadata.partnerId !== testPartner.id) {
    throw new Error(`Expected partnerId ${testPartner.id} in metadata, got: ${metadata.partnerId}`);
  }

  // Validate audit log includes accessed scopes information
  if (!metadata.accessedScopes) {
    throw new Error('Expected accessedScopes in audit metadata');
  }

  const accessedScopes = metadata.accessedScopes;
  if (typeof accessedScopes.email !== 'boolean' || 
      typeof accessedScopes.phone !== 'boolean' || 
      typeof accessedScopes.address !== 'boolean') {
    throw new Error('Expected boolean scope flags in accessedScopes');
  }

  // For this test, we expect all scopes to be true since test identity has full consent
  if (!accessedScopes.email || !accessedScopes.phone || !accessedScopes.address) {
    throw new Error(`Expected all scopes to be accessed, got: ${JSON.stringify(accessedScopes)}`);
  }

  console.log('✅ Audit logging working correctly');
  console.log(`📋 Log: ${auditLog.action} by ${auditLog.actor} for identity ${auditLog.identityId}`);
  console.log(`🔍 Scopes accessed: ${JSON.stringify(metadata.accessedScopes)}`);
  
  return auditLog;
}

async function runTests() {
  try {
    console.log('🚀 Starting Module 8: Partner Management & Pull API Tests...');
    console.log(`🧪 Running Module 8 tests against http://127.0.0.1:${testServerPort || 3011}`);
    
    await startTestServer();
    await setupTestData();
    
    // Run all tests
    await testPartnerInfo();
    await testPartnerIdentitiesList();
    await testIdentityDataWithConsent();
    await testIdentityDataNoConsent();
    await testIdentityDataRevokedConsent();
    await testConsentStatusCheck();
    await testWebhookEndpoint();
    await testUnauthorizedAccess();
    await testAuditLogging();
    
    console.log('\n🎉 All Module 8 tests passed!');
    console.log('\n✅ Module 8: Partner Management & Pull API implementation is working correctly!');
    
  } catch (error) {
    console.error('\n❌ Module 8 tests failed:', error);
    process.exit(1);
  } finally {
    await stopTestServer();
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  runTests();
}

export { runTests };
