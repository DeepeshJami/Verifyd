# Verifyd SDK Documentation

Official SDK for integrating with Verifyd's identity verification platform.

## Quick Start

### Installation

```bash
npm install @verifyd/sdk
```

### Basic Setup

```javascript
import { VerifydSDK } from '@verifyd/sdk';

const verifyd = new VerifydSDK({
  apiKey: 'vfy_your_api_key_here',
  apiUrl: 'https://api.verifyd.com', // Optional, defaults to production
  webhookSecret: 'your_webhook_secret', // Required for webhook verification
});
```

## Integration Overview

Verifyd integration involves three main steps:

1. **Initiate Consent**: Get user permission to access their identity data
2. **Handle Webhooks**: Receive real-time updates about identity changes
3. **Pull Data**: Fetch identity data when needed

## 1. Consent Flow

### Frontend Integration

Use the Connect snippet generator to create a button for your frontend:

```javascript
const snippet = verifyd.generateConnectSnippet({
  identityId: 'user-identity-id',
  scopes: {
    address: true,
    phone: true,
    email: true
  },
  redirectUri: 'https://yourapp.com/auth/callback',
  state: 'optional-state-value',
  buttonText: 'Connect with Verifyd'
});

// Insert the snippet into your HTML
document.getElementById('verifyd-container').innerHTML = snippet;
```

### Backend: Initiate Consent

When your frontend button is clicked, call your backend to initiate consent:

```javascript
// In your backend
app.post('/api/verifyd/initiate-consent', async (req, res) => {
  try {
    const { identityId, scopes, redirectUri, state } = req.body;
    
    const consent = await verifyd.initiateConsent(identityId, scopes, {
      redirectUri,
      state,
    });
    
    res.json(consent);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
```

## 2. Webhook Handling

Set up a webhook endpoint to receive identity updates:

```javascript
app.post('/webhooks/verifyd', express.raw({ type: 'application/json' }), (req, res) => {
  const payload = req.body.toString();
  const headers = req.headers;
  
  // Verify webhook signature
  const verification = verifyd.verifyWebhook(payload, {
    'x-vfy-signature': headers['x-vfy-signature'],
    'x-vfy-timestamp': headers['x-vfy-timestamp'],
    'x-vfy-event-id': headers['x-vfy-event-id'],
    'x-vfy-event-type': headers['x-vfy-event-type'],
  });
  
  if (!verification.valid) {
    return res.status(401).json({ error: 'Invalid signature' });
  }
  
  const { payload: webhookData } = verification;
  
  // Process the webhook
  switch (headers['x-vfy-event-type']) {
    case 'identity.updated':
      // Handle identity updates
      break;
    case 'address.changed':
      // Handle address changes
      break;
    case 'verification.completed':
      // Handle verification completion
      break;
  }
  
  res.status(200).json({ received: true });
});
```

## 3. Pull API

Fetch identity data when you need the latest information:

```javascript
app.get('/api/users/:userId/identity', async (req, res) => {
  try {
    const identityId = await getVerifydIdentityId(req.params.userId);
    const identity = await verifyd.getIdentity(identityId);
    
    res.json(identity);
  } catch (error) {
    if (error.message.includes('Access denied')) {
      return res.status(403).json({ error: 'No consent' });
    }
    res.status(500).json({ error: error.message });
  }
});
```

## API Reference

### VerifydSDK Constructor

```typescript
new VerifydSDK(config: VerifydConfig)
```

#### Config Options

- `apiKey` (string, required): Your Verifyd API key (starts with `vfy_`)
- `apiUrl` (string, optional): API base URL (defaults to `https://api.verifyd.com`)
- `webhookSecret` (string, optional): Secret for webhook verification

### Methods

#### `initiateConsent(identityId, scopes, options?)`

Initiate a consent flow for an identity.

**Parameters:**
- `identityId` (string): The identity to request consent for
- `scopes` (ConsentScopes): Permissions to request
- `options` (ConsentOptions, optional): Additional options

**Returns:** Promise<ConsentResponse>

**Example:**
```javascript
const consent = await verifyd.initiateConsent('identity-123', {
  address: true,
  phone: false,
  email: true
}, {
  redirectUri: 'https://yourapp.com/callback',
  state: 'user-session-id'
});
```

#### `getIdentity(identityId)`

Get identity data for a consented identity.

**Parameters:**
- `identityId` (string): The identity ID to fetch

**Returns:** Promise<IdentityData>

**Example:**
```javascript
const identity = await verifyd.getIdentity('identity-123');
console.log(identity.currentData.firstName);
```

#### `getPartnerInfo()`

Get your partner account information.

**Returns:** Promise<PartnerInfo>

#### `verifyWebhook(payload, headers, secret?)`

Verify a webhook signature.

**Parameters:**
- `payload` (string): Raw webhook payload
- `headers` (WebhookHeaders): Webhook headers
- `secret` (string, optional): Override webhook secret

**Returns:** { valid: boolean, payload?: WebhookPayload }

#### `generateConnectSnippet(options)`

Generate HTML/JS snippet for frontend integration.

**Parameters:**
- `options` (object): Snippet configuration

**Returns:** string (HTML snippet)

## Type Definitions

### ConsentScopes
```typescript
interface ConsentScopes {
  address: boolean;
  phone: boolean;
  email: boolean;
}
```

### IdentityData
```typescript
interface IdentityData {
  id: string;
  email: string;
  phone?: string;
  version: number;
  currentData: {
    firstName: string;
    lastName: string;
    dateOfBirth?: string;
    ssn?: string;
  };
  currentAddress?: {
    id: string;
    street1: string;
    street2?: string;
    city: string;
    state: string;
    zipCode: string;
    country: string;
    version: number;
    effectiveAt: string;
  };
  verifications: Array<{
    id: string;
    type: string;
    status: string;
    verifiedAt?: string;
    data: any;
  }>;
  lastUpdatedAt: string;
}
```

### WebhookPayload
```typescript
interface WebhookPayload {
  identityId: string;
  partnerId: string;
  timestamp: string;
  data: any;
}
```

## Webhook Events

### identity.updated
Sent when core identity data changes.

**Payload:**
```json
{
  "identityId": "identity-123",
  "partnerId": "partner-456",
  "timestamp": "2023-12-01T12:00:00Z",
  "data": {
    "previousVersion": 1,
    "newVersion": 2,
    "changes": {
      "firstName": "John",
      "lastName": "Smith"
    },
    "actor": "user"
  }
}
```

### address.changed
Sent when address information changes.

**Payload:**
```json
{
  "identityId": "identity-123",
  "partnerId": "partner-456",
  "timestamp": "2023-12-01T12:00:00Z",
  "data": {
    "newAddress": {
      "street1": "123 Main St",
      "city": "San Francisco",
      "state": "CA",
      "zipCode": "94105"
    },
    "previousAddress": {
      "street1": "456 Oak Ave",
      "city": "New York",
      "state": "NY",
      "zipCode": "10001"
    }
  }
}
```

### verification.completed
Sent when a verification process completes.

**Payload:**
```json
{
  "identityId": "identity-123",
  "partnerId": "partner-456",
  "timestamp": "2023-12-01T12:00:00Z",
  "data": {
    "type": "usps_address",
    "status": "verified",
    "verificationId": "verification-789"
  }
}
```

## Error Handling

### Common Errors

- **401 Unauthorized**: Invalid API key
- **403 Forbidden**: No consent or insufficient scopes
- **404 Not Found**: Identity not found
- **429 Too Many Requests**: Rate limit exceeded
- **500 Internal Server Error**: Server error

### Best Practices

1. **Always verify webhook signatures** to ensure authenticity
2. **Handle rate limits** with exponential backoff
3. **Store consent state** in your database
4. **Implement idempotent webhook handling** using event IDs
5. **Use HTTPS** for all webhook endpoints

## Security Considerations

1. **Keep your API key secure** - never expose it in frontend code
2. **Validate webhook signatures** - always verify before processing
3. **Use HTTPS** for webhook endpoints
4. **Implement proper error handling** - don't leak sensitive information
5. **Follow principle of least privilege** - only request necessary scopes

## Rate Limits

- **API requests**: 100 requests per minute per partner
- **Webhook delivery**: Best effort with exponential backoff
- **Consent initiation**: 10 requests per minute per identity

## Support

- **Documentation**: https://docs.verifyd.com
- **API Reference**: https://api.verifyd.com/docs
- **Support**: support@verifyd.com
- **Status Page**: https://status.verifyd.com

## Examples

See the `/examples` directory for complete integration examples:
- Node.js/Express backend
- Next.js API routes
- Python/Flask backend
