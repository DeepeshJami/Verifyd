# Verifyd Integration Quick Start

Get up and running with Verifyd in under 30 minutes.

## Prerequisites

- Node.js 18+ or Python 3.8+
- A Verifyd partner account (sign up at [verifyd.com](https://verifyd.com))
- Your API key and webhook secret

## Step 1: Install the SDK

### Node.js
```bash
npm install @verifyd/sdk
```

### Python
```bash
pip install verifyd-sdk  # Coming soon - use the example for now
```

## Step 2: Set Up Environment Variables

Create a `.env` file in your project:

```bash
VERIFYD_API_KEY=vfy_your_api_key_here
VERIFYD_WEBHOOK_SECRET=your_webhook_secret_here
VERIFYD_API_URL=https://api.verifyd.com
```

## Step 3: Basic Integration

### Frontend (HTML + JavaScript)

```html
<!DOCTYPE html>
<html>
<head>
    <title>Verifyd Integration Test</title>
</head>
<body>
    <h1>Test Verifyd Integration</h1>
    
    <!-- Verifyd Connect Button -->
    <button id="verifyd-connect" class="verifyd-connect-btn">
        Connect with Verifyd
    </button>
    
    <div id="status"></div>

    <script>
    document.getElementById('verifyd-connect').addEventListener('click', async function() {
        const statusDiv = document.getElementById('status');
        
        try {
            statusDiv.innerHTML = 'Initiating consent...';
            
            // Call your backend to initiate consent
            const response = await fetch('/api/verifyd/initiate-consent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    identityId: 'test-identity-123',
                    scopes: {
                        address: true,
                        phone: true,
                        email: true
                    },
                    redirectUri: window.location.href,
                    state: 'test-integration'
                })
            });
            
            const data = await response.json();
            
            if (data.consentUrl) {
                statusDiv.innerHTML = 'Redirecting to consent page...';
                window.location.href = data.consentUrl;
            } else {
                throw new Error('No consent URL received');
            }
        } catch (error) {
            statusDiv.innerHTML = `Error: ${error.message}`;
            console.error('Consent failed:', error);
        }
    });
    </script>

    <style>
    .verifyd-connect-btn {
        background: #007bff;
        color: white;
        border: none;
        padding: 12px 24px;
        border-radius: 6px;
        font-size: 16px;
        cursor: pointer;
        transition: background-color 0.2s;
    }
    
    .verifyd-connect-btn:hover {
        background: #0056b3;
    }
    
    #status {
        margin-top: 20px;
        padding: 10px;
        background: #f8f9fa;
        border-radius: 4px;
    }
    </style>
</body>
</html>
```

### Backend (Express.js)

```javascript
const express = require('express');
const { VerifydSDK } = require('@verifyd/sdk');
require('dotenv').config();

const app = express();

// Initialize Verifyd SDK
const verifyd = new VerifydSDK({
    apiKey: process.env.VERIFYD_API_KEY,
    apiUrl: process.env.VERIFYD_API_URL,
    webhookSecret: process.env.VERIFYD_WEBHOOK_SECRET,
});

// Middleware
app.use('/webhooks/verifyd', express.raw({ type: 'application/json' }));
app.use(express.json());
app.use(express.static('public')); // Serve the HTML file

// 1. Initiate consent
app.post('/api/verifyd/initiate-consent', async (req, res) => {
    try {
        const { identityId, scopes, redirectUri, state } = req.body;
        
        const consent = await verifyd.initiateConsent(identityId, scopes, {
            redirectUri,
            state,
        });
        
        console.log('Consent initiated:', consent);
        res.json(consent);
    } catch (error) {
        console.error('Consent initiation failed:', error);
        res.status(500).json({ error: error.message });
    }
});

// 2. Handle webhooks
app.post('/webhooks/verifyd', (req, res) => {
    try {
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
            console.warn('Invalid webhook signature');
            return res.status(401).json({ error: 'Invalid signature' });
        }
        
        const { payload: webhookData } = verification;
        const eventType = headers['x-vfy-event-type'];
        
        console.log(`Webhook received: ${eventType}`, webhookData);
        
        // Process webhook based on event type
        switch (eventType) {
            case 'identity.updated':
                console.log('Identity updated:', webhookData.data);
                break;
            case 'address.changed':
                console.log('Address changed:', webhookData.data);
                break;
            case 'verification.completed':
                console.log('Verification completed:', webhookData.data);
                break;
            default:
                console.log('Unknown event type:', eventType);
        }
        
        res.status(200).json({ received: true });
    } catch (error) {
        console.error('Webhook processing failed:', error);
        res.status(500).json({ error: 'Webhook processing failed' });
    }
});

// 3. Get identity data
app.get('/api/identity/:identityId', async (req, res) => {
    try {
        const { identityId } = req.params;
        const identity = await verifyd.getIdentity(identityId);
        
        console.log('Identity retrieved:', identity);
        res.json(identity);
    } catch (error) {
        console.error('Failed to get identity:', error);
        
        if (error.message.includes('Access denied')) {
            return res.status(403).json({ error: 'No consent' });
        }
        
        res.status(500).json({ error: error.message });
    }
});

// Test endpoint to get partner info
app.get('/api/partner-info', async (req, res) => {
    try {
        const partnerInfo = await verifyd.getPartnerInfo();
        res.json(partnerInfo);
    } catch (error) {
        console.error('Failed to get partner info:', error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Open http://localhost:${PORT} to test integration`);
    console.log(`Webhook endpoint: http://localhost:${PORT}/webhooks/verifyd`);
});
```

## Step 4: Test Your Integration

1. **Start your server**:
   ```bash
   node server.js
   ```

2. **Open your browser** to `http://localhost:3000`

3. **Click "Connect with Verifyd"** to test the consent flow

4. **Use a tool like ngrok** to expose your webhook endpoint for testing:
   ```bash
   # Install ngrok if you haven't already
   npm install -g ngrok
   
   # Expose your local server
   ngrok http 3000
   ```

5. **Update your partner settings** in the Verifyd dashboard with your ngrok webhook URL

## Step 5: Verify Webhook Delivery

Test that webhooks are being delivered correctly:

```bash
# Test webhook endpoint (replace with your ngrok URL)
curl -X POST https://your-ngrok-url.ngrok.io/webhooks/verifyd \
  -H "Content-Type: application/json" \
  -H "x-vfy-signature: test_signature" \
  -H "x-vfy-timestamp: $(date +%s)" \
  -H "x-vfy-event-id: test-event-123" \
  -H "x-vfy-event-type: identity.updated" \
  -d '{
    "identityId": "test-identity-123",
    "partnerId": "your-partner-id",
    "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",
    "data": {
      "previousVersion": 1,
      "newVersion": 2,
      "changes": {
        "firstName": "John"
      }
    }
  }'
```

## Common Issues and Solutions

### 1. "Invalid API key" Error
- Check that your API key starts with `vfy_`
- Verify the key is correctly set in your environment variables
- Ensure there are no extra spaces or newlines

### 2. Webhook Signature Verification Fails
- Make sure you're using the raw request body (not parsed JSON)
- Verify your webhook secret is correct
- Check that the timestamp isn't too old (5-minute window)

### 3. "No consent" Error
- Complete the consent flow first before trying to pull identity data
- Check that you requested the correct scopes
- Verify the identity ID matches what was used in consent

### 4. CORS Issues
- Add proper CORS headers for your frontend domain
- Use the same origin for testing, or configure CORS properly

## Next Steps

1. **Read the full documentation** at `/sdk/README.md`
2. **Check out more examples** in `/sdk/examples/`
3. **Review the OpenAPI spec** at `/docs/openapi.yaml`
4. **Implement proper error handling** for production
5. **Set up monitoring** for webhook delivery
6. **Configure rate limiting** for your endpoints

## Production Checklist

Before going live:

- [ ] Verify webhook signature validation
- [ ] Implement proper error handling
- [ ] Set up monitoring and logging
- [ ] Configure rate limiting
- [ ] Use HTTPS for all endpoints
- [ ] Store sensitive data securely
- [ ] Test consent flow end-to-end
- [ ] Verify webhook delivery reliability
- [ ] Document your integration for your team

## Support

If you run into issues:

1. Check the [troubleshooting guide](../README.md#troubleshooting)
2. Review the [OpenAPI documentation](../docs/openapi.yaml)
3. Contact support at support@verifyd.com
4. Join our developer Slack community

Happy integrating! 🚀
