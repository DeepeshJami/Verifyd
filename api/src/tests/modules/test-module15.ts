/**
 * Module 15 Test: USPS Address Validation
 * 
 * Comprehensive tests for USPS address validation, standardization,
 * and deliverability checking functionality.
 */

// Test configuration
const TEST_API_KEY = 'vfy_test_abcd1234567890';
const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3001';

interface TestAddress {
  street1: string;
  street2?: string;
  city: string;
  state: string;
  zipCode: string;
  country?: string;
}

interface TestResult {
  testName: string;
  passed: boolean;
  error?: string;
  duration?: number;
}

// Test addresses with known validation results
const TEST_ADDRESSES: Record<string, TestAddress> = {
  validComplete: {
    street1: '1600 Amphitheatre Pkwy',
    city: 'Mountain View',
    state: 'CA',
    zipCode: '94043'
  },
  validIncomplete: {
    street1: '1600 amphitheatre parkway', // Non-standard format
    city: 'mountain view',
    state: 'california', // Full state name
    zipCode: '94043'
  },
  invalidStreet: {
    street1: '9999 Nonexistent St',
    city: 'Mountain View',
    state: 'CA',
    zipCode: '94043'
  },
  invalidZip: {
    street1: '1600 Amphitheatre Pkwy',
    city: 'Mountain View',
    state: 'CA',
    zipCode: '00000'
  },
  missingSecondary: {
    street1: '123 Main St',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94102'
  }
};

/**
 * Make HTTP request helper
 */
async function makeRequest(endpoint: string, options: any = {}): Promise<{
  status: number;
  data: any;
  headers: any;
}> {
  const url = `${BASE_URL}${endpoint}`;
  const defaultHeaders = {
    'Content-Type': 'application/json',
    'x-api-key': TEST_API_KEY,
  };

  try {
    const response = await fetch(url, {
      method: 'GET',
      ...options,
      headers: {
        ...defaultHeaders,
        ...options.headers,
      },
      ...(options.body && { body: options.body }),
    });

    const data = await response.json().catch(() => ({}));
    
    return {
      status: response.status,
      data,
      headers: Object.fromEntries(response.headers.entries()),
    };
  } catch (error) {
    throw new Error(`Request failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Test 1: Single Address Validation - Valid Address
 */
async function testValidAddressValidation(): Promise<TestResult> {
  console.log('🏠 Test 1: Valid Address Validation');
  const startTime = Date.now();
  
  try {
    const { status, data } = await makeRequest('/api/v1/address/validate', {
      method: 'POST',
      body: JSON.stringify(TEST_ADDRESSES.validComplete)
    });

    if (status !== 200) {
      return {
        testName: 'Valid Address Validation',
        passed: false,
        error: `Expected status 200, got ${status}`,
        duration: Date.now() - startTime
      };
    }

    if (!data.success || !data.validation.isValid) {
      return {
        testName: 'Valid Address Validation',
        passed: false,
        error: `Address validation failed: ${JSON.stringify(data)}`,
        duration: Date.now() - startTime
      };
    }

    if (!data.validation.standardizedAddress) {
      return {
        testName: 'Valid Address Validation',
        passed: false,
        error: 'No standardized address returned',
        duration: Date.now() - startTime
      };
    }

    console.log('✅ Valid address validated successfully');
    console.log(`   Confidence: ${data.validation.confidence}`);
    console.log(`   Standardized: ${data.validation.standardizedAddress.street1}`);

    return {
      testName: 'Valid Address Validation',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'Valid Address Validation',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Test 2: Address Standardization
 */
async function testAddressStandardization(): Promise<TestResult> {
  console.log('📝 Test 2: Address Standardization');
  const startTime = Date.now();
  
  try {
    const { status, data } = await makeRequest('/api/v1/address/validate', {
      method: 'POST',
      body: JSON.stringify(TEST_ADDRESSES.validIncomplete)
    });

    if (status !== 200) {
      return {
        testName: 'Address Standardization',
        passed: false,
        error: `Expected status 200, got ${status}`,
        duration: Date.now() - startTime
      };
    }

    const original = TEST_ADDRESSES.validIncomplete;
    const standardized = data.validation.standardizedAddress;

    // Check that standardization occurred
    if (standardized.street1 === original.street1 && 
        standardized.city === original.city && 
        standardized.state === original.state) {
      return {
        testName: 'Address Standardization',
        passed: false,
        error: 'Address was not standardized',
        duration: Date.now() - startTime
      };
    }

    console.log('✅ Address standardized successfully');
    console.log(`   Original: ${original.street1}, ${original.city}, ${original.state}`);
    console.log(`   Standardized: ${standardized.street1}, ${standardized.city}, ${standardized.state}`);

    return {
      testName: 'Address Standardization',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'Address Standardization',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Test 3: Invalid Address Detection
 */
async function testInvalidAddressDetection(): Promise<TestResult> {
  console.log('❌ Test 3: Invalid Address Detection');
  const startTime = Date.now();
  
  try {
    const { status, data } = await makeRequest('/api/v1/address/validate', {
      method: 'POST',
      body: JSON.stringify(TEST_ADDRESSES.invalidStreet)
    });

    if (status !== 200) {
      return {
        testName: 'Invalid Address Detection',
        passed: false,
        error: `Expected status 200, got ${status}`,
        duration: Date.now() - startTime
      };
    }

    if (data.validation.isValid) {
      return {
        testName: 'Invalid Address Detection',
        passed: false,
        error: 'Invalid address was marked as valid',
        duration: Date.now() - startTime
      };
    }

    if (data.validation.confidence !== 'low') {
      return {
        testName: 'Invalid Address Detection',
        passed: false,
        error: `Expected low confidence, got ${data.validation.confidence}`,
        duration: Date.now() - startTime
      };
    }

    console.log('✅ Invalid address detected successfully');
    console.log(`   Confidence: ${data.validation.confidence}`);

    return {
      testName: 'Invalid Address Detection',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'Invalid Address Detection',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Test 4: Batch Address Validation
 */
async function testBatchValidation(): Promise<TestResult> {
  console.log('📦 Test 4: Batch Address Validation');
  const startTime = Date.now();
  
  try {
    const addresses = [
      TEST_ADDRESSES.validComplete,
      TEST_ADDRESSES.validIncomplete,
      TEST_ADDRESSES.invalidStreet
    ];

    const { status, data } = await makeRequest('/api/v1/address/validate/batch', {
      method: 'POST',
      body: JSON.stringify({ addresses })
    });

    if (status !== 200) {
      return {
        testName: 'Batch Address Validation',
        passed: false,
        error: `Expected status 200, got ${status}`,
        duration: Date.now() - startTime
      };
    }

    if (!data.success || !data.batchValidation) {
      return {
        testName: 'Batch Address Validation',
        passed: false,
        error: 'Batch validation failed',
        duration: Date.now() - startTime
      };
    }

    const results = data.batchValidation.results;
    if (results.length !== 3) {
      return {
        testName: 'Batch Address Validation',
        passed: false,
        error: `Expected 3 results, got ${results.length}`,
        duration: Date.now() - startTime
      };
    }

    // Check that first two are valid, third is invalid
    if (!results[0].isValid || !results[1].isValid || results[2].isValid) {
      return {
        testName: 'Batch Address Validation',
        passed: false,
        error: `Unexpected validation results: ${results.map((r: any) => r.isValid)}`,
        duration: Date.now() - startTime
      };
    }

    console.log('✅ Batch validation completed successfully');
    console.log(`   Total: ${data.batchValidation.summary.total}`);
    console.log(`   Valid: ${data.batchValidation.summary.valid}`);
    console.log(`   Invalid: ${data.batchValidation.summary.invalid}`);

    return {
      testName: 'Batch Address Validation',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'Batch Address Validation',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Test 5: ZIP+4 Lookup
 */
async function testZipPlusFourLookup(): Promise<TestResult> {
  console.log('🔢 Test 5: ZIP+4 Lookup');
  const startTime = Date.now();
  
  try {
    const address = { ...TEST_ADDRESSES.validComplete };
    // Create new object without zipCode to test lookup
    const { zipCode, ...addressWithoutZip } = address;

    const { status, data } = await makeRequest('/api/v1/address/zip-lookup', {
      method: 'POST',
      body: JSON.stringify(addressWithoutZip)
    });

    if (status !== 200) {
      return {
        testName: 'ZIP+4 Lookup',
        passed: false,
        error: `Expected status 200, got ${status}`,
        duration: Date.now() - startTime
      };
    }

    if (!data.success || !data.zipCode) {
      return {
        testName: 'ZIP+4 Lookup',
        passed: false,
        error: 'ZIP lookup failed',
        duration: Date.now() - startTime
      };
    }

    if (data.zipCode !== '94043') {
      return {
        testName: 'ZIP+4 Lookup',
        passed: false,
        error: `Expected ZIP 94043, got ${data.zipCode}`,
        duration: Date.now() - startTime
      };
    }

    console.log('✅ ZIP+4 lookup completed successfully');
    console.log(`   ZIP Code: ${data.zipCode}`);
    console.log(`   ZIP+4: ${data.zip4 || 'Not available'}`);
    console.log(`   Full: ${data.fullZipCode}`);

    return {
      testName: 'ZIP+4 Lookup',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'ZIP+4 Lookup',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Test 6: Address Standardization Only
 */
async function testStandardizationOnly(): Promise<TestResult> {
  console.log('✨ Test 6: Address Standardization Only');
  const startTime = Date.now();
  
  try {
    const { status, data } = await makeRequest('/api/v1/address/standardize', {
      method: 'POST',
      body: JSON.stringify(TEST_ADDRESSES.validIncomplete)
    });

    if (status !== 200) {
      return {
        testName: 'Address Standardization Only',
        passed: false,
        error: `Expected status 200, got ${status}`,
        duration: Date.now() - startTime
      };
    }

    if (!data.success || !data.standardizedAddress) {
      return {
        testName: 'Address Standardization Only',
        passed: false,
        error: 'Standardization failed',
        duration: Date.now() - startTime
      };
    }

    const standardized = data.standardizedAddress;
    
    // Check that standardization occurred
    if (standardized.street1.toLowerCase() === TEST_ADDRESSES.validIncomplete.street1) {
      return {
        testName: 'Address Standardization Only',
        passed: false,
        error: 'Street address was not standardized',
        duration: Date.now() - startTime
      };
    }

    console.log('✅ Address standardization completed successfully');
    console.log(`   Original: ${TEST_ADDRESSES.validIncomplete.street1}`);
    console.log(`   Standardized: ${standardized.street1}`);

    return {
      testName: 'Address Standardization Only',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'Address Standardization Only',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Test 7: USPS Service Health Check
 */
async function testUSPSHealthCheck(): Promise<TestResult> {
  console.log('🏥 Test 7: USPS Service Health Check');
  const startTime = Date.now();
  
  try {
    const { status, data } = await makeRequest('/api/v1/address/validation/health');

    if (status !== 200) {
      return {
        testName: 'USPS Service Health Check',
        passed: false,
        error: `Expected status 200, got ${status}`,
        duration: Date.now() - startTime
      };
    }

    if (!data.uspsService) {
      return {
        testName: 'USPS Service Health Check',
        passed: false,
        error: 'No USPS service status returned',
        duration: Date.now() - startTime
      };
    }

    console.log('✅ USPS health check completed');
    console.log(`   Healthy: ${data.healthy}`);
    console.log(`   Available: ${data.uspsService.available}`);
    console.log(`   Response Time: ${data.uspsService.responseTime || 'N/A'}ms`);

    return {
      testName: 'USPS Service Health Check',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'USPS Service Health Check',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Test 8: Identity Address Creation with USPS Validation
 */
async function testIdentityAddressWithUSPS(): Promise<TestResult> {
  console.log('👤 Test 8: Identity Address with USPS Validation');
  const startTime = Date.now();
  
  try {
    // First create an identity
    const testEmail = `usps-test-${Date.now()}@example.com`;
    const identityData = {
      email: testEmail,
      phone: '+1234567890',
      currentData: {
        firstName: 'USPS',
        lastName: 'TestUser',
        dateOfBirth: '1990-01-15'
      }
    };

    const { status: createStatus, data: identity } = await makeRequest('/api/v1/identity', {
      method: 'POST',
      body: JSON.stringify(identityData)
    });

    if (createStatus !== 201) {
      return {
        testName: 'Identity Address with USPS Validation',
        passed: false,
        error: `Identity creation failed: ${createStatus}`,
        duration: Date.now() - startTime
      };
    }

    // Now create address with USPS validation
    const addressData = {
      ...TEST_ADDRESSES.validIncomplete,
      validateUSPS: true,
      useStandardizedAddress: true
    };

    const { status, data } = await makeRequest(`/api/v1/identity/${identity.id}/address`, {
      method: 'POST',
      body: JSON.stringify(addressData)
    });

    if (status !== 201) {
      return {
        testName: 'Identity Address with USPS Validation',
        passed: false,
        error: `Address creation failed: ${status}`,
        duration: Date.now() - startTime
      };
    }

    if (!data.uspsValidation) {
      return {
        testName: 'Identity Address with USPS Validation',
        passed: false,
        error: 'No USPS validation data returned',
        duration: Date.now() - startTime
      };
    }

    console.log('✅ Identity address with USPS validation created successfully');
    console.log(`   Identity ID: ${identity.id}`);
    console.log(`   Address ID: ${data.id}`);
    console.log(`   USPS Valid: ${data.uspsValidation.isValid}`);

    return {
      testName: 'Identity Address with USPS Validation',
      passed: true,
      duration: Date.now() - startTime
    };

  } catch (error) {
    return {
      testName: 'Identity Address with USPS Validation',
      passed: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      duration: Date.now() - startTime
    };
  }
}

/**
 * Main test runner
 */
async function runModule15Tests(): Promise<void> {
  console.log('🧪 Running Module 15: USPS Address Validation Tests');
  console.log('='.repeat(60));

  const tests = [
    testValidAddressValidation,
    testAddressStandardization,
    testInvalidAddressDetection,
    testBatchValidation,
    testZipPlusFourLookup,
    testStandardizationOnly,
    testUSPSHealthCheck,
    testIdentityAddressWithUSPS
  ];

  const results: TestResult[] = [];
  let totalDuration = 0;

  for (const test of tests) {
    try {
      console.log(''); // Add spacing
      const result = await test();
      results.push(result);
      totalDuration += result.duration || 0;
      
      if (result.passed) {
        console.log(`✅ ${result.testName} (${result.duration}ms)`);
      } else {
        console.log(`❌ ${result.testName}: ${result.error} (${result.duration}ms)`);
      }
    } catch (error) {
      const result: TestResult = {
        testName: test.name,
        passed: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
      results.push(result);
      console.log(`❌ ${result.testName}: ${result.error}`);
    }
  }

  // Summary
  console.log('');
  console.log('='.repeat(60));
  console.log('📋 MODULE 15 TEST SUMMARY');
  console.log('='.repeat(60));

  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => r.passed === false).length;

  console.log(`Total Tests: ${results.length}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(`Total Duration: ${totalDuration}ms`);
  console.log(`Success Rate: ${((passed / results.length) * 100).toFixed(1)}%`);

  if (failed > 0) {
    console.log('');
    console.log('❌ Failed Tests:');
    results.filter(r => !r.passed).forEach(r => {
      console.log(`   - ${r.testName}: ${r.error}`);
    });
  }

  console.log('');
  console.log(`🎯 Module 15 (USPS Address Validation): ${passed === results.length ? 'ALL TESTS PASSED' : 'SOME TESTS FAILED'}`);
}

// Run tests if this file is executed directly
if (require.main === module) {
  runModule15Tests().catch(console.error);
}

export default runModule15Tests;
