# Verifyd SDK Documentation

## 📦 Installation

### JavaScript/TypeScript SDK

```bash
npm install @verifyd/sdk
# or
yarn add @verifyd/sdk
# or
pnpm add @verifyd/sdk
```

### Python SDK

```bash
pip install verifyd-python
```

### PHP SDK

```bash
composer require verifyd/sdk
```

### Ruby SDK

```bash
gem install verifyd-ruby
```

## 🚀 Quick Start

### JavaScript/TypeScript

```typescript
import { VerifydClient } from '@verifyd/sdk';

const verifyd = new VerifydClient({
  apiKey: 'your-api-key',
  environment: 'sandbox' // or 'production'
});

// Create an identity
const identity = await verifyd.createIdentity({
  partnerId: 'your-partner-id',
  metadata: { userId: 'user123' }
});

// Start email verification
const emailVerification = await verifyd.verifyEmail(identity.id, 'user@example.com');

// Start phone verification
const phoneVerification = await verifyd.verifyPhone(identity.id, '+15551234567');

// Upload document
const documentVerification = await verifyd.uploadDocument(
  identity.id, 
  documentFile, 
  'drivers_license'
);
```

### Python

```python
from verifyd import VerifydClient

verifyd = VerifydClient(
    api_key='your-api-key',
    environment='sandbox'
)

# Create identity
identity = verifyd.create_identity(
    partner_id='your-partner-id',
    metadata={'user_id': 'user123'}
)

# Verify email
email_verification = verifyd.verify_email(identity.id, 'user@example.com')

# Verify phone
phone_verification = verifyd.verify_phone(identity.id, '+15551234567')

# Upload document
with open('document.jpg', 'rb') as f:
    document_verification = verifyd.upload_document(
        identity.id, 
        f, 
        'drivers_license'
    )
```

## 📚 API Reference

### VerifydClient

#### Constructor Options

```typescript
interface VerifydClientOptions {
  apiKey: string;
  environment?: 'sandbox' | 'production';
  baseUrl?: string;
  timeout?: number;
  retries?: number;
}
```

#### Methods

##### createIdentity(options)

Creates a new identity for verification.

```typescript
interface CreateIdentityOptions {
  partnerId: string;
  metadata?: Record<string, any>;
}

interface Identity {
  id: string;
  partnerId: string;
  tier: number;
  status: 'active' | 'suspended' | 'deleted';
  createdAt: string;
  updatedAt: string;
  metadata?: Record<string, any>;
}

const identity: Identity = await verifyd.createIdentity({
  partnerId: 'partner_123',
  metadata: { userId: 'user_456', source: 'mobile_app' }
});
```

##### getIdentity(identityId)

Retrieves an identity by ID.

```typescript
const identity: Identity = await verifyd.getIdentity('identity_123');
```

##### verifyEmail(identityId, email)

Starts email verification process.

```typescript
interface EmailVerificationResult {
  verificationId: string;
  status: 'pending' | 'verified' | 'failed';
  expiresIn: number;
}

const result: EmailVerificationResult = await verifyd.verifyEmail(
  'identity_123',
  'user@example.com'
);
```

##### confirmEmail(verificationId, token)

Confirms email verification with token from email.

```typescript
const result = await verifyd.confirmEmail('verification_123', 'token_from_email');
```

##### verifyPhone(identityId, phoneNumber)

Starts phone verification with SMS code.

```typescript
interface PhoneVerificationResult {
  verificationId: string;
  status: 'pending' | 'verified' | 'failed';
  codeLength: number;
  expiresIn: number;
}

const result: PhoneVerificationResult = await verifyd.verifyPhone(
  'identity_123',
  '+15551234567'
);
```

##### confirmPhone(verificationId, code)

Confirms phone verification with SMS code.

```typescript
const result = await verifyd.confirmPhone('verification_123', '123456');
```

##### uploadDocument(identityId, file, documentType, options?)

Uploads and verifies a document.

```typescript
type DocumentType = 
  | 'drivers_license'
  | 'passport' 
  | 'state_id'
  | 'utility_bill'
  | 'bank_statement';

interface DocumentUploadOptions {
  skipOCR?: boolean;
  customFields?: string[];
}

interface DocumentVerificationResult {
  verificationId: string;
  status: 'verified' | 'manual_review' | 'failed';
  confidence: number;
  fraudScore: number;
  extractedData?: {
    firstName?: string;
    lastName?: string;
    dateOfBirth?: string;
    documentNumber?: string;
    address?: string;
  };
  errors?: string[];
}

// Using File object (browser)
const result = await verifyd.uploadDocument(
  'identity_123',
  fileInput.files[0],
  'drivers_license'
);

// Using file path (Node.js)
const fs = require('fs');
const result = await verifyd.uploadDocument(
  'identity_123',
  fs.createReadStream('document.jpg'),
  'drivers_license'
);
```

##### getVerificationStatus(verificationId)

Gets the current status of a verification.

```typescript
interface VerificationStatus {
  id: string;
  type: 'email' | 'phone' | 'document' | 'address';
  status: 'pending' | 'verified' | 'failed' | 'manual_review';
  confidence?: number;
  createdAt: string;
  completedAt?: string;
  errors?: string[];
}

const status = await verifyd.getVerificationStatus('verification_123');
```

##### retryVerification(verificationId)

Retries a failed verification.

```typescript
const result = await verifyd.retryVerification('verification_123');
```

## 🔧 Configuration

### Environment Variables

```bash
# API Configuration
VERIFYD_API_KEY=your_api_key_here
VERIFYD_ENVIRONMENT=sandbox # or production
VERIFYD_TIMEOUT=30000 # milliseconds
VERIFYD_RETRIES=3

# Webhook Configuration
VERIFYD_WEBHOOK_SECRET=your_webhook_secret
VERIFYD_WEBHOOK_URL=https://your-app.com/webhooks/verifyd

# Optional: Custom OCR Configuration
VERIFYD_OCR_PROVIDER=tesseract # or custom
VERIFYD_DOCUMENT_STORAGE=local # or s3, gcs
```

### Custom Configuration

```typescript
const verifyd = new VerifydClient({
  apiKey: process.env.VERIFYD_API_KEY!,
  environment: 'production',
  timeout: 30000,
  retries: 3,
  baseUrl: 'https://api.verifyd.com/v1',
  middleware: [
    // Custom request middleware
    (config) => {
      config.headers['X-Custom-Header'] = 'value';
      return config;
    }
  ]
});
```

## 🔄 Error Handling

### Error Types

```typescript
class VerifydError extends Error {
  code: string;
  statusCode: number;
  details?: any;
}

class ValidationError extends VerifydError {
  code: 'VALIDATION_ERROR';
  statusCode: 400;
}

class AuthenticationError extends VerifydError {
  code: 'AUTHENTICATION_ERROR';
  statusCode: 401;
}

class NotFoundError extends VerifydError {
  code: 'NOT_FOUND';
  statusCode: 404;
}

class RateLimitError extends VerifydError {
  code: 'RATE_LIMIT_EXCEEDED';
  statusCode: 429;
}
```

### Error Handling Examples

```typescript
try {
  const identity = await verifyd.createIdentity({
    partnerId: 'invalid-partner'
  });
} catch (error) {
  if (error instanceof ValidationError) {
    console.error('Validation failed:', error.details);
  } else if (error instanceof AuthenticationError) {
    console.error('Invalid API key');
  } else if (error instanceof RateLimitError) {
    console.error('Rate limit exceeded, retry after:', error.details.retryAfter);
  } else {
    console.error('Unexpected error:', error.message);
  }
}
```

### Retry Logic

```typescript
const verifyd = new VerifydClient({
  apiKey: 'your-key',
  retries: 3,
  retryDelay: (attempt) => Math.pow(2, attempt) * 1000, // Exponential backoff
  retryCondition: (error) => {
    // Retry on network errors and 5xx responses
    return !error.response || error.response.status >= 500;
  }
});
```

## 🔔 Webhooks

### Webhook Setup

```typescript
import { VerifydWebhook } from '@verifyd/sdk';

const webhook = new VerifydWebhook({
  secret: process.env.VERIFYD_WEBHOOK_SECRET!
});

app.post('/webhooks/verifyd', express.raw({type: 'application/json'}), (req, res) => {
  try {
    const event = webhook.verify(req.body, req.headers['x-verifyd-signature']);
    
    switch (event.type) {
      case 'verification.completed':
        handleVerificationCompleted(event.data);
        break;
      case 'verification.failed':
        handleVerificationFailed(event.data);
        break;
      case 'identity.tier_upgraded':
        handleTierUpgrade(event.data);
        break;
    }
    
    res.status(200).send('OK');
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(400).send('Invalid webhook');
  }
});
```

### Webhook Events

```typescript
interface WebhookEvent {
  id: string;
  type: string;
  data: any;
  timestamp: string;
}

// verification.completed
interface VerificationCompletedEvent extends WebhookEvent {
  type: 'verification.completed';
  data: {
    identityId: string;
    verificationId: string;
    verificationType: 'email' | 'phone' | 'document' | 'address';
    status: 'verified';
    confidence: number;
    newTier: number;
  };
}

// verification.failed
interface VerificationFailedEvent extends WebhookEvent {
  type: 'verification.failed';
  data: {
    identityId: string;
    verificationId: string;
    verificationType: string;
    status: 'failed';
    reason: string;
    errors: string[];
  };
}

// identity.tier_upgraded
interface TierUpgradedEvent extends WebhookEvent {
  type: 'identity.tier_upgraded';
  data: {
    identityId: string;
    previousTier: number;
    newTier: number;
    triggerVerification: string;
  };
}
```

## 📊 Analytics

### Basic Analytics

```typescript
const analytics = await verifyd.getAnalytics({
  timeRange: '30d',
  metrics: ['conversions', 'completion_rates', 'fraud_rates']
});

console.log('Verification Stats:', {
  totalVerifications: analytics.total_verifications,
  successRate: analytics.success_rate,
  averageCompletionTime: analytics.avg_completion_time,
  fraudDetected: analytics.fraud_detected
});
```

### Custom Analytics

```typescript
const customAnalytics = await verifyd.getAnalytics({
  timeRange: '7d',
  breakdown: 'by_document_type',
  filters: {
    partnerId: 'your-partner-id',
    tier: [3, 4]
  }
});
```

## 🧪 Testing

### Mock Client for Testing

```typescript
import { MockVerifydClient } from '@verifyd/sdk/testing';

// In your tests
const mockVerifyd = new MockVerifydClient({
  responses: {
    createIdentity: { id: 'test_identity', tier: 1 },
    verifyEmail: { verificationId: 'test_verification', status: 'pending' }
  }
});

// Test your code with mock client
const result = await mockVerifyd.createIdentity({ partnerId: 'test' });
expect(result.id).toBe('test_identity');
```

### Integration Testing

```typescript
// Test against sandbox environment
const testVerifyd = new VerifydClient({
  apiKey: process.env.VERIFYD_TEST_API_KEY!,
  environment: 'sandbox'
});

describe('Verifyd Integration', () => {
  test('should create and verify identity', async () => {
    const identity = await testVerifyd.createIdentity({
      partnerId: 'test-partner'
    });
    
    expect(identity.tier).toBe(1);
    
    // Test email verification
    const emailResult = await testVerifyd.verifyEmail(
      identity.id,
      'test@example.com'
    );
    
    expect(emailResult.status).toBe('pending');
  });
});
```

## 🔒 Security Best Practices

### API Key Security

```typescript
// ✅ Good: Use environment variables
const verifyd = new VerifydClient({
  apiKey: process.env.VERIFYD_API_KEY!
});

// ❌ Bad: Hard-coded API key
const verifyd = new VerifydClient({
  apiKey: 'sk_live_...' // Don't do this!
});
```

### Request Signing

```typescript
const verifyd = new VerifydClient({
  apiKey: 'your-key',
  signRequests: true, // Enable request signing
  timestamp: true     // Include timestamp in requests
});
```

### Data Encryption

```typescript
// Encrypt sensitive data before sending
const crypto = require('crypto');

const encryptedMetadata = crypto
  .createCipher('aes-256-cbc', process.env.ENCRYPTION_KEY)
  .update(JSON.stringify(sensitiveData), 'utf8', 'hex');

const identity = await verifyd.createIdentity({
  partnerId: 'partner_123',
  metadata: { encrypted: encryptedMetadata }
});
```

## 📱 Mobile SDK

### React Native

```jsx
import { VerifydClient } from '@verifyd/react-native';

const verifyd = new VerifydClient({
  apiKey: 'your-key',
  environment: 'sandbox'
});

// Camera integration for document capture
import { DocumentCamera } from '@verifyd/react-native';

const DocumentUploadScreen = () => {
  const handleDocumentCapture = async (imageUri) => {
    const result = await verifyd.uploadDocument(
      identityId,
      { uri: imageUri },
      'drivers_license'
    );
    
    console.log('Document verification:', result);
  };

  return (
    <DocumentCamera
      onCapture={handleDocumentCapture}
      documentType="drivers_license"
      quality={0.8}
    />
  );
};
```

### Flutter

```dart
import 'package:verifyd_flutter/verifyd_flutter.dart';

final verifyd = VerifydClient(
  apiKey: 'your-key',
  environment: Environment.sandbox,
);

// Create identity
final identity = await verifyd.createIdentity(
  partnerId: 'partner_123',
  metadata: {'user_id': 'user_456'},
);

// Upload document with camera
final result = await verifyd.uploadDocumentFromCamera(
  identity.id,
  DocumentType.driversLicense,
);
```

## 🌐 Multi-language Support

### Localization

```typescript
const verifyd = new VerifydClient({
  apiKey: 'your-key',
  locale: 'es-ES', // Spanish (Spain)
  translations: {
    'verification.email.subject': 'Verificar tu correo electrónico',
    'verification.sms.message': 'Tu código de verificación es: {code}'
  }
});
```

### Supported Languages

- English (en-US) - Default
- Spanish (es-ES, es-MX)
- French (fr-FR, fr-CA)
- German (de-DE)
- Portuguese (pt-BR)
- Italian (it-IT)
- Dutch (nl-NL)
- Japanese (ja-JP)
- Korean (ko-KR)
- Chinese (zh-CN, zh-TW)

## 📖 Examples Repository

Complete examples available at: [github.com/verifyd/examples](https://github.com/verifyd/examples)

- Next.js integration
- Express.js backend
- React Native mobile app
- Flutter mobile app
- Python Django integration
- PHP Laravel integration
- Ruby on Rails integration
