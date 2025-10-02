/**
 * Verifyd Next.js API Routes Example
 * 
 * This example shows how to integrate Verifyd into Next.js API routes
 */

// pages/api/verifyd/initiate-consent.js
import { VerifydSDK } from '@verifyd/sdk';

const verifyd = new VerifydSDK({
  apiKey: process.env.VERIFYD_API_KEY,
  apiUrl: process.env.VERIFYD_API_URL,
  webhookSecret: process.env.VERIFYD_WEBHOOK_SECRET,
});

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { identityId, scopes, redirectUri, state } = req.body;

    if (!identityId || !scopes) {
      return res.status(400).json({ 
        error: 'identityId and scopes are required' 
      });
    }

    const consent = await verifyd.initiateConsent(identityId, scopes, {
      redirectUri,
      state,
    });

    res.json(consent);
  } catch (error) {
    console.error('Consent initiation failed:', error);
    res.status(500).json({ 
      error: 'Failed to initiate consent',
      message: error.message 
    });
  }
}

// pages/api/webhooks/verifyd.js
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const payload = JSON.stringify(req.body);
    const headers = req.headers;

    // Verify webhook signature
    const verification = verifyd.verifyWebhook(payload, {
      'x-vfy-signature': headers['x-vfy-signature'],
      'x-vfy-timestamp': headers['x-vfy-timestamp'],
      'x-vfy-event-id': headers['x-vfy-event-id'],
      'x-vfy-event-type': headers['x-vfy-event-type'],
    });

    if (!verification.valid) {
      console.warn('Invalid webhook signature received');
      return res.status(401).json({ error: 'Invalid signature' });
    }

    const { payload: webhookData } = verification;
    
    // Process the webhook
    console.log(`Received ${headers['x-vfy-event-type']} for identity ${webhookData.identityId}`);
    
    // TODO: Handle the webhook event
    // await processWebhookEvent(headers['x-vfy-event-type'], webhookData);

    res.status(200).json({ received: true });
  } catch (error) {
    console.error('Webhook processing failed:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}

// Configure body parser for webhook endpoint
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '1mb',
    },
  },
}

// pages/api/users/[userId]/verifyd-identity.js
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { userId } = req.query;
    
    // TODO: Get Verifyd identity ID from your database
    const identityId = await getVerifydIdentityId(userId);
    
    if (!identityId) {
      return res.status(404).json({ 
        error: 'No Verifyd identity found for this user' 
      });
    }

    const identity = await verifyd.getIdentity(identityId);
    
    res.json(identity);
  } catch (error) {
    console.error('Failed to get identity:', error);
    
    if (error.message.includes('Access denied')) {
      return res.status(403).json({ 
        error: 'No consent for this identity' 
      });
    }
    
    res.status(500).json({ 
      error: 'Failed to get identity data',
      message: error.message 
    });
  }
}

async function getVerifydIdentityId(userId) {
  // TODO: Implement your mapping logic
  return null;
}
