#!/usr/bin/env node

/**
 * Simple Module 11 Test
 * Quick test to verify worker process basics
 */

import { spawn } from 'child_process';
import { prisma } from './utils/prisma';
import crypto from 'crypto';

async function simpleWorkerTest() {
  console.log('🧪 Simple Module 11: Worker Test');
  
  try {
    // Create test identity with pending changes
    const testIdentity = await prisma.identity.create({
      data: {
        id: crypto.randomUUID(),
        email: `simple-worker-test-${Date.now()}@example.com`,
        phone: null,
        version: 1,
        currentData: { firstName: 'Test', lastName: 'Worker' },
        pendingChanges: {
          firstName: 'Updated Test',
          lastName: 'Updated Worker',
          effectiveAt: new Date(Date.now() - 60000) // 1 minute ago
        }
      }
    });

    console.log(`✅ Created test identity: ${testIdentity.id}`);

    // Start worker process
    console.log('🔄 Starting worker process...');
    const worker = spawn('npx', ['tsx', 'src/worker.ts'], {
      cwd: process.cwd(),
      stdio: 'pipe',
      env: {
        ...process.env,
        PENDING_CHANGES_INTERVAL_MS: '5000', // 5 seconds
      }
    });

    let workerStarted = false;
    let pendingProcessed = false;

    worker.stdout?.on('data', (data) => {
      const output = data.toString();
      console.log(`[WORKER] ${output.trim()}`);
      
      if (output.includes('Background jobs are now running')) {
        workerStarted = true;
        console.log('✅ Worker started successfully');
      }
      
      if (output.includes('pending identity changes')) {
        const match = output.match(/Processed (\d+) pending identity changes/);
        if (match && parseInt(match[1]) > 0) {
          pendingProcessed = true;
          console.log(`✅ Worker processed ${match[1]} pending changes`);
        }
      }
    });

    worker.stderr?.on('data', (data) => {
      console.error(`[WORKER ERROR] ${data.toString().trim()}`);
    });

    // Wait for worker to start and process
    await new Promise((resolve) => {
      const checkInterval = setInterval(() => {
        if (workerStarted && pendingProcessed) {
          clearInterval(checkInterval);
          resolve(void 0);
        }
      }, 1000);

      // Timeout after 30 seconds
      setTimeout(() => {
        clearInterval(checkInterval);
        resolve(void 0);
      }, 30000);
    });

    // Clean up
    worker.kill('SIGTERM');
    
    // Clean up test data
    await prisma.identity.delete({ where: { id: testIdentity.id } });

    if (workerStarted && pendingProcessed) {
      console.log('\n🎉 Module 11 Simple Test PASSED!');
      console.log('✅ Worker process isolation working');
      console.log('✅ Background processing working');
    } else {
      console.log('\n❌ Module 11 Simple Test FAILED');
      console.log(`Worker started: ${workerStarted}`);
      console.log(`Pending processed: ${pendingProcessed}`);
    }

  } catch (error) {
    console.error('❌ Test error:', error);
  } finally {
    await prisma.$disconnect();
  }
}

simpleWorkerTest().catch(console.error);
