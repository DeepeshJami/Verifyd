#!/usr/bin/env tsx
/**
 * Module 4 Identity Management Test
 * Tests Identity and Address CRUD operations, versioning, and scheduled changes
 */
import { app, prisma } from './index';
import { triggerPendingChangesProcessing } from './utils/cron';

const TEST_API_KEY = 'vfy_test12345678901234567890abcdef';

async function makeRequest(base: string, endpoint: string, options: { method?: string; headers?: Record<string, string>; body?: any } = {}) {
  const { method = 'GET', headers = {}, body } = options;
  const resp = await fetch(`${base}${endpoint}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  let data: any = null;
  try { data = await resp.json(); } catch { /* ignore */ }
  return { status: resp.status, data };
}

async function runIdentityTests(base: string) {
  console.log('🧪 Running Module 4 Identity Management tests against', base);

  // Test 1: Create Identity
  console.log('\n📝 Test 1: Create Identity');
  const createIdentityData = {
    email: 'test@example.com',
    phone: '+1234567890',
    currentData: {
      firstName: 'John',
      lastName: 'Doe',
      dateOfBirth: '1990-01-01'
    },
    address: {
      street1: '123 Main St',
      city: 'Anytown',
      state: 'CA',
      zipCode: '12345'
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
  console.log('✅ Identity created:', identityId);

  // Test 2: Get Identity
  console.log('\n📖 Test 2: Get Identity');
  const getResp = await makeRequest(base, `/api/v1/identity/${identityId}`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (getResp.status !== 200 || getResp.data.email !== 'test@example.com') {
    throw new Error(`Get identity failed: ${getResp.status} ${JSON.stringify(getResp.data)}`);
  }
  console.log('✅ Identity retrieved successfully');

  // Test 3: Update Identity (immediate)
  console.log('\n📝 Test 3: Update Identity (immediate)');
  const updateData = {
    currentData: {
      firstName: 'Jane',
      lastName: 'Smith'
    }
  };

  const updateResp = await makeRequest(base, `/api/v1/identity/${identityId}`, {
    method: 'PUT',
    headers: { 'x-api-key': TEST_API_KEY },
    body: updateData
  });

  if (updateResp.status !== 200 || updateResp.data.version !== 2) {
    throw new Error(`Update identity failed: ${updateResp.status} ${JSON.stringify(updateResp.data)}`);
  }
  console.log('✅ Identity updated, version incremented to 2');

  // Test 4: Get Identity History
  console.log('\n📚 Test 4: Get Identity History');
  const historyResp = await makeRequest(base, `/api/v1/identity/${identityId}/history`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (historyResp.status !== 200 || !historyResp.data.auditLogs || historyResp.data.auditLogs.length < 2) {
    throw new Error(`Get history failed: ${historyResp.status} ${JSON.stringify(historyResp.data)}`);
  }
  console.log('✅ Identity history retrieved with audit logs');

  // Test 5: Schedule Future Update
  console.log('\n⏰ Test 5: Schedule Future Update');
  const futureDate = new Date(Date.now() + 5000); // 5 seconds from now
  const scheduleData = {
    currentData: {
      firstName: 'Future',
      lastName: 'Update'
    },
    effectiveAt: futureDate.toISOString()
  };

  const scheduleResp = await makeRequest(base, `/api/v1/identity/${identityId}`, {
    method: 'PUT',
    headers: { 'x-api-key': TEST_API_KEY },
    body: scheduleData
  });

  if (scheduleResp.status !== 200 || !scheduleResp.data.pendingChanges) {
    throw new Error(`Schedule update failed: ${scheduleResp.status} ${JSON.stringify(scheduleResp.data)}`);
  }
  console.log('✅ Future update scheduled');

  // Test 6: Address Management
  console.log('\n🏠 Test 6: Address Management');
  const newAddressData = {
    street1: '456 Oak Ave',
    city: 'New City',
    state: 'NY',
    zipCode: '54321'
  };

  const addAddressResp = await makeRequest(base, `/api/v1/identity/${identityId}/address`, {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: newAddressData
  });

  if (addAddressResp.status !== 201) {
    throw new Error(`Add address failed: ${addAddressResp.status} ${JSON.stringify(addAddressResp.data)}`);
  }
  console.log('✅ New address added');

  // Test 7: Get Address History
  console.log('\n📚 Test 7: Get Address History');
  const addressHistoryResp = await makeRequest(base, `/api/v1/identity/${identityId}/address/history`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (addressHistoryResp.status !== 200 || !addressHistoryResp.data || addressHistoryResp.data.length < 2) {
    throw new Error(`Get address history failed: ${addressHistoryResp.status} ${JSON.stringify(addressHistoryResp.data)}`);
  }
  console.log('✅ Address history retrieved');

  // Test 8: Email Lookup
  console.log('\n🔍 Test 8: Email Lookup');
  const lookupResp = await makeRequest(base, `/api/v1/identity/lookup/email/${encodeURIComponent('test@example.com')}`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (lookupResp.status !== 200 || lookupResp.data.id !== identityId) {
    throw new Error(`Email lookup failed: ${lookupResp.status} ${JSON.stringify(lookupResp.data)}`);
  }
  console.log('✅ Email lookup successful');

  // Test 9: Wait and Process Pending Changes
  console.log('\n⏳ Test 9: Processing Pending Changes');
  console.log('Waiting 6 seconds for scheduled update...');
  await new Promise(resolve => setTimeout(resolve, 6000));
  
  // Trigger pending changes processing manually
  await triggerPendingChangesProcessing();
  
  // Check if the update was applied
  const updatedResp = await makeRequest(base, `/api/v1/identity/${identityId}`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (updatedResp.status !== 200 || updatedResp.data.version !== 3) {
    throw new Error(`Pending changes not applied: ${updatedResp.status} ${JSON.stringify(updatedResp.data)}`);
  }
  console.log('✅ Pending changes processed, version incremented to 3');

  // Test 10: Scheduled Address Update
  console.log('\n⏰ Test 10: Scheduled Address Update');
  const futureAddressEffective = new Date(Date.now() + 4000); // 4 seconds ahead
  const scheduledAddressData = {
    street1: '789 Future Rd',
    city: 'Tomorrowville',
    state: 'TX',
    zipCode: '75001',
    effectiveAt: futureAddressEffective.toISOString()
  };

  const scheduleAddressResp = await makeRequest(base, `/api/v1/identity/${identityId}/address`, {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: scheduledAddressData
  });

  if (scheduleAddressResp.status !== 201) {
    throw new Error(`Schedule address failed: ${scheduleAddressResp.status} ${JSON.stringify(scheduleAddressResp.data)}`);
  }
  console.log('✅ Address scheduled');

  console.log('Waiting 5 seconds for scheduled address to be effective...');
  await new Promise(r => setTimeout(r, 5000));
  await triggerPendingChangesProcessing(); // In case address processing relies on manual trigger (AddressService.processPendingChanges)

  // Fetch address history and assert latest isCurrent and matches scheduled street1
  const postScheduleHistory = await makeRequest(base, `/api/v1/identity/${identityId}/address/history`, {
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (postScheduleHistory.status !== 200) {
    throw new Error(`Post-schedule address history failed: ${postScheduleHistory.status}`);
  }
  const latestAddress = postScheduleHistory.data?.find((a: any) => a.isCurrent);
  if (!latestAddress || latestAddress.street1 !== '789 Future Rd') {
    throw new Error(`Scheduled address not applied: ${JSON.stringify(latestAddress)}`);
  }
  console.log('✅ Scheduled address applied and is current');

  // Test 11: Validation
  console.log('\n❌ Test 11: Validation');
  const invalidAddressResp = await makeRequest(base, `/api/v1/identity/${identityId}/address`, {
    method: 'POST',
    headers: { 'x-api-key': TEST_API_KEY },
    body: { street1: '', city: '', state: '', zipCode: 'invalid' }
  });

  if (invalidAddressResp.status !== 400) {
    throw new Error(`Validation should have failed: ${invalidAddressResp.status} ${JSON.stringify(invalidAddressResp.data)}`);
  }
  console.log('✅ Validation working correctly');

  // Test 12: Delete Identity
  console.log('\n🗑️ Test 12: Delete Identity');
  const deleteResp = await makeRequest(base, `/api/v1/identity/${identityId}`, {
    method: 'DELETE',
    headers: { 'x-api-key': TEST_API_KEY }
  });

  if (deleteResp.status !== 200 || !deleteResp.data.deleted) {
    throw new Error(`Delete identity failed: ${deleteResp.status} ${JSON.stringify(deleteResp.data)}`);
  }
  console.log('✅ Identity deleted successfully');

  console.log('\n🎉 All Module 4 Identity Management tests passed!');
}

async function main() {
  const server = app.listen(0, async () => {
    const address = server.address();
    if (address && typeof address === 'object') {
      const base = `http://127.0.0.1:${address.port}`;
      try {
        await runIdentityTests(base);
        server.close();
        await prisma.$disconnect();
        process.exit(0);
      } catch (e) {
        console.error('❌ Tests failed:', e);
        server.close();
        await prisma.$disconnect();
        process.exit(1);
      }
    }
  });
}

if (require.main === module) {
  main();
}
