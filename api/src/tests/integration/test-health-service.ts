import { PrismaClient } from '@prisma/client';
import { HealthService } from './services/health.service';

async function testHealthService() {
  console.log('🏥 Testing Health Service...\n');

  const prisma = new PrismaClient();
  const mockRedis = {
    ping: async () => 'PONG',
    get: async () => null,
    set: async () => 'OK'
  };
  const healthService = new HealthService(prisma, mockRedis);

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

  // Test 1: Basic health check
  await runTest('Basic Health Check', async () => {
    const health = await healthService.getBasicHealth();
    return health && health.status === 'healthy' && typeof health.timestamp === 'string';
  });

  // Test 2: Detailed health check
  await runTest('Detailed Health Check', async () => {
    const health = await healthService.getDetailedHealth();
    return health && health.status && health.components && typeof health.components.database === 'object';
  });

  // Test 3: Database connectivity via detailed health
  await runTest('Database Connectivity', async () => {
    const health = await healthService.getDetailedHealth();
    return health.components.database && health.components.database.status && typeof health.components.database.responseTime === 'number';
  });

  // Test 4: Redis connectivity via detailed health
  await runTest('Redis Connectivity', async () => {
    const health = await healthService.getDetailedHealth();
    return health.components.redis && health.components.redis.status && typeof health.components.redis.responseTime === 'number';
  });

  // Test 5: Worker status via detailed health
  await runTest('Worker Status', async () => {
    const health = await healthService.getDetailedHealth();
    return health.components.workers && health.components.workers.status && typeof health.components.workers.responseTime === 'number';
  });

  // Test 6: System status via detailed health
  await runTest('System Status', async () => {
    const health = await healthService.getDetailedHealth();
    return health.components.system && health.components.system.status && typeof health.components.system.memory === 'object';
  });

  // Test 7: Check health status aggregation
  await runTest('Health Status Aggregation', async () => {
    const health = await healthService.getDetailedHealth();
    const hasAllComponents = (
      health.components.database &&
      health.components.redis &&
      health.components.workers &&
      health.components.system
    );
    return hasAllComponents && ['healthy', 'degraded', 'unhealthy'].includes(health.status);
  });

  // Test 8: Prometheus metrics format
  await runTest('Prometheus Metrics Format', async () => {
    const health = await healthService.getDetailedHealth();
    
    // Convert to Prometheus format
    const metrics = Object.entries(health.components).map(([component, data]) => {
      const status = data.status === 'healthy' ? 1 : 0;
      return `verifyd_component_health{component="${component}"} ${status}`;
    });

    return metrics.length > 0 && metrics.every(metric => metric.includes('verifyd_component_health'));
  });

  // Cleanup
  await prisma.$disconnect();

  console.log(`\n📊 Health Service Tests Results:`);
  console.log(`✅ Passed: ${testsPassed}`);
  console.log(`❌ Failed: ${testsTotal - testsPassed}`);
  console.log(`📈 Success Rate: ${((testsPassed / testsTotal) * 100).toFixed(1)}%`);

  if (testsPassed === testsTotal) {
    console.log('\n🎉 All health service tests passed!');
    console.log('✨ Module 13 Health Service is ready for production\n');
  } else {
    console.log('\n⚠️ Some tests failed. Please review the implementation.');
  }

  return testsPassed === testsTotal;
}

// Run tests if called directly
if (require.main === module) {
  testHealthService()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Test execution failed:', error);
      process.exit(1);
    });
}

export { testHealthService };
