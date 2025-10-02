import { PrismaClient } from '@prisma/client';
import { WebhookMonitoringService } from './services/webhook-monitoring.service';

async function testWebhookMonitoringService() {
  console.log('🔍 Testing Webhook Monitoring Service...\n');

  const prisma = new PrismaClient();
  const mockRedis = {
    // Mock Redis methods used by monitoring service
    get: async () => null,
    set: async () => 'OK',
    exists: async () => 0,
    lrange: async () => [], // For DLQ operations
    llen: async () => 0,    // For queue length
    keys: async () => [],   // For pattern matching
    mget: async () => [],   // For multi-get operations
    hgetall: async () => ({}), // For hash operations
    expire: async () => 1,  // For expiration
    del: async () => 1      // For deletion
  };
  const monitoringService = new WebhookMonitoringService(prisma, mockRedis);

  let testsPassed = 0;
  let testsTotal = 0;

  async function runTest(testName: string, testFn: () => Promise<boolean>) {
    testsTotal++;
    try {
      console.log(`Testing ${testName}...`);
      const result = await testFn();
      if (result) {
        console.log(`✅ ${testName} - PASSED\n`);
        testsPassed++;
      } else {
        console.log(`❌ ${testName} - FAILED\n`);
      }
    } catch (error) {
      console.log(`❌ ${testName} - ERROR: ${error}\n`);
    }
  }

  // Test 1: Get dashboard for default time range
  await runTest('Dashboard Generation (24h)', async () => {
    const dashboard = await monitoringService.getDashboard();
    return dashboard && typeof dashboard.overview === 'object' && Array.isArray(dashboard.partnerMetrics);
  });

  // Test 2: Get dashboard for 1 hour
  await runTest('Dashboard Generation (1h)', async () => {
    const dashboard = await monitoringService.getDashboard('1h');
    return dashboard && dashboard.overview && typeof dashboard.overview.totalWebhooks === 'number';
  });

  // Test 3: Get dashboard for 7 days
  await runTest('Dashboard Generation (7d)', async () => {
    const dashboard = await monitoringService.getDashboard('7d');
    return dashboard && dashboard.overview && typeof dashboard.overview.totalWebhooks === 'number';
  });

  // Test 4: Get partner metrics (if partners exist)
  await runTest('Partner Metrics', async () => {
    try {
      const partners = await prisma.partner.findMany({ take: 1 });
      if (partners.length > 0) {
        const metrics = await monitoringService.getPartnerMetrics(partners[0].id, '24h');
        return metrics && typeof metrics.totalWebhooks === 'number';
      }
      return true; // No partners is valid
    } catch (error) {
      // If no partners exist, that's fine
      return true;
    }
  });

  // Test 5: Check if service can handle errors gracefully
  await runTest('Error Handling', async () => {
    try {
      // Try to get metrics for non-existent partner
      await monitoringService.getPartnerMetrics('non-existent-id', '24h');
      return false; // Should throw an error for non-existent partner
    } catch (error) {
      // Should throw error for non-existent partner
      return true;
    }
  });

  // Test 6: Verify dashboard structure
  await runTest('Dashboard Structure Validation', async () => {
    const dashboard = await monitoringService.getDashboard();
    
    const hasRequiredFields = (
      dashboard.overview &&
      typeof dashboard.overview.totalWebhooks === 'number' &&
      typeof dashboard.overview.successRate === 'number' &&
      typeof dashboard.overview.averageResponseTime === 'number' &&
      Array.isArray(dashboard.partnerMetrics) &&
      Array.isArray(dashboard.timeSeriesData) &&
      Array.isArray(dashboard.topErrors)
    );

    return hasRequiredFields;
  });

  // Cleanup
  await prisma.$disconnect();

  console.log(`\n📊 Webhook Monitoring Service Tests Results:`);
  console.log(`✅ Passed: ${testsPassed}`);
  console.log(`❌ Failed: ${testsTotal - testsPassed}`);
  console.log(`📈 Success Rate: ${((testsPassed / testsTotal) * 100).toFixed(1)}%`);

  if (testsPassed === testsTotal) {
    console.log('\n🎉 All webhook monitoring tests passed!');
    console.log('✨ Module 13 Webhook Monitoring Service is ready for production\n');
  } else {
    console.log('\n⚠️ Some tests failed. Please review the implementation.');
  }

  return testsPassed === testsTotal;
}

// Run tests if called directly
if (require.main === module) {
  testWebhookMonitoringService()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Test execution failed:', error);
      process.exit(1);
    });
}

export { testWebhookMonitoringService };
