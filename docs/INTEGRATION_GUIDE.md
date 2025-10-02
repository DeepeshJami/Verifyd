# Verifyd Integration Guide

## 🚀 Quick Start Integration

### Step 1: Get Your API Key
1. Register at [dashboard.verifyd.com](https://dashboard.verifyd.com)
2. Create a new partner account
3. Generate API keys (use sandbox for testing)

### Step 2: Basic Identity Verification Flow

```javascript
// 1. Create an identity
const identity = await fetch('https://api.verifyd.com/v1/identities', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    partnerId: 'your-partner-id',
    metadata: { userId: 'user123', email: 'user@example.com' }
  })
});

// 2. Start email verification
const emailVerification = await fetch('https://api.verifyd.com/v1/verification/email', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    identityId: identity.data.id,
    email: 'user@example.com'
  })
});

// 3. Start phone verification
const phoneVerification = await fetch('https://api.verifyd.com/v1/verification/phone', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    identityId: identity.data.id,
    phoneNumber: '+15551234567'
  })
});

// 4. Upload document for verification
const formData = new FormData();
formData.append('identityId', identity.data.id);
formData.append('documentType', 'drivers_license');
formData.append('files', documentFile);

const documentVerification = await fetch('https://api.verifyd.com/v1/documents/upload', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY'
  },
  body: formData
});
```

## 📱 Frontend Integration Examples

### React Component Example

```jsx
import React, { useState } from 'react';
import { VerifydClient } from '@verifyd/sdk';

const VerificationFlow = () => {
  const [identity, setIdentity] = useState(null);
  const [tier, setTier] = useState(0);
  
  const verifyd = new VerifydClient({
    apiKey: process.env.REACT_APP_VERIFYD_API_KEY,
    environment: 'sandbox' // or 'production'
  });

  const startVerification = async () => {
    // Create identity
    const newIdentity = await verifyd.createIdentity({
      partnerId: 'your-partner-id',
      metadata: { userId: currentUser.id }
    });
    setIdentity(newIdentity);
    setTier(newIdentity.tier);
  };

  const verifyEmail = async (email) => {
    await verifyd.verifyEmail(identity.id, email);
    // Listen for webhook or poll status
  };

  const verifyPhone = async (phoneNumber) => {
    const verification = await verifyd.verifyPhone(identity.id, phoneNumber);
    // Show SMS code input
    return verification;
  };

  const uploadDocument = async (file, documentType) => {
    const result = await verifyd.uploadDocument(identity.id, file, documentType);
    setTier(result.newTier);
    return result;
  };

  return (
    <div className="verification-flow">
      <h2>Account Verification - Tier {tier}</h2>
      
      {tier >= 1 && (
        <div className="tier-1">
          ✅ Basic account created
        </div>
      )}
      
      {tier < 2 && (
        <EmailVerification onVerify={verifyEmail} />
      )}
      
      {tier >= 2 && tier < 3 && (
        <PhoneVerification onVerify={verifyPhone} />
      )}
      
      {tier >= 3 && tier < 4 && (
        <DocumentUpload onUpload={uploadDocument} />
      )}
      
      {tier >= 4 && (
        <div className="verification-complete">
          🎉 Verification Complete - Full Access Granted
        </div>
      )}
    </div>
  );
};
```

### Vue.js Integration

```vue
<template>
  <div class="verification-panel">
    <div class="tier-progress">
      <div v-for="(tierLevel, index) in 4" :key="index" 
           :class="['tier-step', { active: tier >= tierLevel }]">
        Tier {{ tierLevel }}
      </div>
    </div>
    
    <component :is="currentStep" 
               @next="handleNext" 
               @complete="handleComplete" />
  </div>
</template>

<script>
import { VerifydClient } from '@verifyd/sdk';

export default {
  name: 'VerificationPanel',
  data() {
    return {
      tier: 1,
      identity: null,
      verifyd: new VerifydClient({
        apiKey: process.env.VUE_APP_VERIFYD_API_KEY,
        environment: 'sandbox'
      })
    };
  },
  computed: {
    currentStep() {
      switch (this.tier) {
        case 1: return 'EmailVerification';
        case 2: return 'PhoneVerification';
        case 3: return 'DocumentUpload';
        default: return 'VerificationComplete';
      }
    }
  },
  methods: {
    async handleNext(data) {
      switch (this.tier) {
        case 1:
          await this.verifyd.verifyEmail(this.identity.id, data.email);
          break;
        case 2:
          await this.verifyd.verifyPhone(this.identity.id, data.phone);
          break;
        case 3:
          await this.verifyd.uploadDocument(this.identity.id, data.file, data.type);
          break;
      }
    },
    handleComplete() {
      this.tier++;
      this.$emit('tier-updated', this.tier);
    }
  }
};
</script>
```

## 🔧 Backend Integration Examples

### Node.js/Express Middleware

```javascript
const { VerifydClient } = require('@verifyd/sdk');

class VerificationMiddleware {
  constructor(apiKey) {
    this.verifyd = new VerifydClient({ apiKey });
  }

  requireTier(minTier) {
    return async (req, res, next) => {
      try {
        const identityId = req.headers['x-identity-id'];
        if (!identityId) {
          return res.status(401).json({ error: 'Identity ID required' });
        }

        const identity = await this.verifyd.getIdentity(identityId);
        
        if (identity.tier < minTier) {
          return res.status(403).json({
            error: 'Insufficient verification level',
            required: minTier,
            current: identity.tier,
            upgradeUrl: '/verify'
          });
        }

        req.identity = identity;
        next();
      } catch (error) {
        res.status(500).json({ error: 'Verification check failed' });
      }
    };
  }
}

// Usage
const verification = new VerificationMiddleware(process.env.VERIFYD_API_KEY);

app.get('/api/basic-profile', verification.requireTier(1), (req, res) => {
  // Tier 1+ required - basic account
  res.json({ profile: req.user.basicProfile });
});

app.get('/api/financial-data', verification.requireTier(4), (req, res) => {
  // Tier 4 required - full verification
  res.json({ financialData: req.user.financialData });
});
```

### Python/Django Integration

```python
from verifyd_sdk import VerifydClient
from django.http import JsonResponse
from django.middleware import MiddlewareMixin

class VerificationMiddleware(MiddlewareMixin):
    def __init__(self, get_response):
        self.get_response = get_response
        self.verifyd = VerifydClient(api_key=settings.VERIFYD_API_KEY)

    def process_request(self, request):
        if hasattr(request, 'requires_tier'):
            identity_id = request.headers.get('X-Identity-ID')
            if not identity_id:
                return JsonResponse({'error': 'Identity ID required'}, status=401)
            
            try:
                identity = self.verifyd.get_identity(identity_id)
                if identity.tier < request.requires_tier:
                    return JsonResponse({
                        'error': 'Insufficient verification level',
                        'required': request.requires_tier,
                        'current': identity.tier
                    }, status=403)
                
                request.identity = identity
            except Exception as e:
                return JsonResponse({'error': 'Verification failed'}, status=500)

# Decorator for views
def require_tier(min_tier):
    def decorator(view_func):
        def wrapper(request, *args, **kwargs):
            request.requires_tier = min_tier
            return view_func(request, *args, **kwargs)
        return wrapper
    return decorator

# Usage
@require_tier(2)
def sensitive_data_view(request):
    return JsonResponse({'data': 'tier 2+ required'})
```

## 🔔 Webhook Integration

### Webhook Handler Setup

```javascript
const crypto = require('crypto');
const express = require('express');

app.post('/webhooks/verifyd', express.raw({type: 'application/json'}), (req, res) => {
  const signature = req.headers['x-verifyd-signature'];
  const payload = req.body;
  
  // Verify webhook signature
  const expectedSignature = crypto
    .createHmac('sha256', process.env.VERIFYD_WEBHOOK_SECRET)
    .update(payload)
    .digest('hex');
  
  if (signature !== `sha256=${expectedSignature}`) {
    return res.status(401).send('Invalid signature');
  }

  const event = JSON.parse(payload);
  
  switch (event.event) {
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
});

function handleVerificationCompleted(data) {
  // Update user permissions
  console.log(`Identity ${data.identityId} verified - new tier: ${data.tier}`);
  
  // Update user in database
  User.findByIdentityId(data.identityId).then(user => {
    user.verificationTier = data.tier;
    user.save();
    
    // Send notification
    notificationService.send(user.id, {
      title: 'Verification Complete',
      message: `You've reached verification tier ${data.tier}!`
    });
  });
}
```

## 📊 Analytics & Monitoring

### Tracking Verification Funnel

```javascript
class VerificationAnalytics {
  constructor(apiKey) {
    this.verifyd = new VerifydClient({ apiKey });
  }

  async trackConversionFunnel(timeRange = '30d') {
    const stats = await this.verifyd.getAnalytics({
      timeRange,
      metrics: ['conversions', 'drop_offs', 'completion_rates']
    });

    return {
      tier1: stats.identities_created,
      tier2: stats.email_verified,
      tier3: stats.phone_verified,
      tier4: stats.document_verified,
      conversionRates: {
        emailToPhone: (stats.phone_verified / stats.email_verified) * 100,
        phoneToDocument: (stats.document_verified / stats.phone_verified) * 100,
        overallCompletion: (stats.document_verified / stats.identities_created) * 100
      }
    };
  }

  async getDropOffReasons() {
    return await this.verifyd.getAnalytics({
      metrics: ['drop_off_reasons'],
      breakdown: 'by_tier'
    });
  }
}
```

## 🔒 Security Best Practices

### API Key Management
```bash
# Use environment variables
export VERIFYD_API_KEY="your-api-key"
export VERIFYD_WEBHOOK_SECRET="your-webhook-secret"

# Never commit keys to version control
echo "VERIFYD_API_KEY=your-key" >> .env
echo ".env" >> .gitignore
```

### Rate Limiting
```javascript
const rateLimit = require('express-rate-limit');

const verificationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 verification attempts per window
  message: 'Too many verification attempts, please try again later',
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api/verification', verificationLimiter);
```

## 🚀 Production Deployment

### Environment Configuration

```bash
# Production environment variables
NODE_ENV=production
VERIFYD_API_KEY=prod_key_xxxxx
VERIFYD_WEBHOOK_SECRET=whsec_xxxxx
VERIFYD_API_URL=https://api.verifyd.com/v1

# Optional: Custom OCR providers
VERIFYD_OCR_PROVIDER=tesseract
VERIFYD_DOCUMENT_STORAGE=s3

# Monitoring
VERIFYD_ENABLE_ANALYTICS=true
VERIFYD_LOG_LEVEL=info
```

### Health Checks

```javascript
app.get('/health/verification', async (req, res) => {
  try {
    const health = await verifyd.healthCheck();
    res.json({
      status: 'healthy',
      services: {
        verifyd: health.status,
        ocr: health.services.ocr,
        storage: health.services.storage
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      error: error.message
    });
  }
});
```

## 📝 Testing Guide

### Unit Tests

```javascript
const { VerifydClient } = require('@verifyd/sdk');

describe('Verification Flow', () => {
  let verifyd;
  
  beforeEach(() => {
    verifyd = new VerifydClient({
      apiKey: 'test_key',
      environment: 'sandbox'
    });
  });

  test('should create identity', async () => {
    const identity = await verifyd.createIdentity({
      partnerId: 'test-partner'
    });
    
    expect(identity.tier).toBe(1);
    expect(identity.status).toBe('active');
  });

  test('should verify email', async () => {
    const identity = await verifyd.createIdentity({ partnerId: 'test' });
    const verification = await verifyd.verifyEmail(identity.id, 'test@example.com');
    
    expect(verification.status).toBe('pending');
  });
});
```

### Integration Tests

```javascript
const request = require('supertest');
const app = require('../app');

describe('Verification API', () => {
  test('POST /api/v1/identities', async () => {
    const response = await request(app)
      .post('/api/v1/identities')
      .set('Authorization', 'Bearer test_key')
      .send({
        partnerId: 'test-partner',
        metadata: { userId: '123' }
      });

    expect(response.status).toBe(201);
    expect(response.body.data.tier).toBe(1);
  });
});
```

## 📞 Support & Resources

- **Documentation**: [docs.verifyd.com](https://docs.verifyd.com)
- **API Explorer**: [api.verifyd.com/explorer](https://api.verifyd.com/explorer)
- **Support**: [support@verifyd.com](mailto:support@verifyd.com)
- **Discord Community**: [discord.gg/verifyd](https://discord.gg/verifyd)
- **Status Page**: [status.verifyd.com](https://status.verifyd.com)

## 🔄 Migration Guides

### From v0.9 to v1.0
- API endpoints moved from `/v0` to `/v1`
- Webhook payload format updated
- New tier system (4 tiers instead of 3)
- Enhanced document verification

See full migration guide at [docs.verifyd.com/migration](https://docs.verifyd.com/migration)
