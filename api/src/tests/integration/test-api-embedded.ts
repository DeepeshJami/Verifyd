#!/usr/bin/env tsx
/**
 * Module 3 API Skeleton Embedded Test
 * Starts the Express app programmatically on an ephemeral port
 * and exercises key endpoints + auth flow.
 */
import { app, prisma } from './index';
import { ensureRedis } from './utils/redis';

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

async function runTests(base: string) {
  console.log('🧪 Running embedded API tests against', base);

  // Health
  const health = await makeRequest(base, '/health');
  if (!(health.status === 200 && health.data?.status === 'healthy')) throw new Error('Health check failed');
  console.log('✅ Health');

  // API info
  const info = await makeRequest(base, '/api/v1');
  if (!(info.status === 200 && info.data?.message === 'Verifyd API v1')) throw new Error('API info failed');
  console.log('✅ API info');

  // No auth
  const noAuth = await makeRequest(base, '/api/v1/partner/me');
  if (noAuth.status !== 401) throw new Error('No-auth test failed');
  console.log('✅ No-auth rejection');

  // Bad auth
  const badAuth = await makeRequest(base, '/api/v1/partner/me', { headers: { 'x-api-key': 'bad_key' } });
  if (badAuth.status !== 401) throw new Error('Bad-auth test failed');
  console.log('✅ Bad-auth rejection');

  // Good auth
  const goodAuth = await makeRequest(base, '/api/v1/partner/me', { headers: { 'x-api-key': TEST_API_KEY } });
  if (!(goodAuth.status === 200 && goodAuth.data?.name === 'Test Partner Inc')) throw new Error('Good auth failed');
  console.log('✅ Good auth');

  // Placeholder verify
  const verify = await makeRequest(base, '/api/v1/partner/verify', { method: 'POST', headers: { 'x-api-key': TEST_API_KEY } });
  if (verify.status !== 501) throw new Error('Verify placeholder failed');
  console.log('✅ Placeholder verify');

  // 404
  const nf = await makeRequest(base, '/does-not-exist');
  if (nf.status !== 404) throw new Error('404 handler failed');
  console.log('✅ 404 handler');

  // Infra direct
  await ensureRedis();
  await prisma.$queryRaw`SELECT 1`;
  console.log('✅ Direct infra connections');

  console.log('\n🎉 All embedded tests passed');
}

async function main() {
  const server = app.listen(0, async () => {
    const address = server.address();
    if (address && typeof address === 'object') {
      const base = `http://127.0.0.1:${address.port}`;
      try {
        await runTests(base);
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
