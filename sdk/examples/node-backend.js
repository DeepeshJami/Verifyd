/**
 * Verifyd Node.js Backend Integration Example
 * 
 * This example shows how to integrate Verifyd into your Node.js backend:
 * 1. Initiate consent flow
 * 2. Handle webhook notifications
 * 3. Pull identity data when needed
 */

const express = require('express');
const crypto = require('crypto');
const { VerifydSDK } = require('@verifyd/sdk');

const app = express();

// Initialize Verifyd SDK
const verifyd = new VerifydSDK({
  apiKey: process.env.VERIFYD_API_KEY, // Your API key (starts with vfy_)
  apiUrl: process.env.VERIFYD_API_URL || 'https://api.verifyd.com',
  webhookSecret: process.env.VERIFYD_WEBHOOK_SECRET,
});

// Middleware for raw body (required for webhook signature verification)
app.use('/webhooks/verifyd', express.raw({ type: 'application/json' }));
app.use(express.json());

/**
 * Step 1: Initiate consent flow
 * Your frontend calls this endpoint when user clicks "Connect with Verifyd"
 */
app.post('/api/verifyd/initiate-consent', async (req, res) => {
  try {
    const { identityId, scopes, redirectUri, state } = req.body;

    // Validate required fields
    if (!identityId || !scopes) {
      return res.status(400).json({ 
        error: 'identityId and scopes are required' 
      });
    }

    // Initiate consent with Verifyd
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
});

/**
 * Step 2: Handle webhook notifications
 * Verifyd sends updates about identity changes here
 */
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
      console.warn('Invalid webhook signature received');
      return res.status(401).json({ error: 'Invalid signature' });
    }

    const { payload: webhookData } = verification;
    
    // Process the webhook based on event type
    console.log(`Received ${headers['x-vfy-event-type']} for identity ${webhookData.identityId}`);
    
    switch (headers['x-vfy-event-type']) {
      case 'identity.updated':
        handleIdentityUpdate(webhookData);
        break;
      case 'address.changed':
        handleAddressChange(webhookData);
        break;
      case 'verification.completed':
        handleVerificationCompleted(webhookData);
        break;
      default:
        console.log('Unknown event type:', headers['x-vfy-event-type']);
    }

    // Always return 200 to acknowledge receipt
    res.status(200).json({ received: true });
  } catch (error) {
    console.error('Webhook processing failed:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

/**
 * Step 3: Pull identity data when needed
 * Use this to get the latest identity information
 */
app.get('/api/users/:userId/verifyd-identity', async (req, res) => {
  try {
    const { userId } = req.params;
    
    // Map your internal user ID to Verifyd identity ID
    // This mapping should be stored in your database
    const identityId = await getVerifydIdentityId(userId);
    
    if (!identityId) {
      return res.status(404).json({ 
        error: 'No Verifyd identity found for this user' 
      });
    }

    // Get latest identity data from Verifyd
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
});

/**
 * Get partner information
 */
app.get('/api/verifyd/partner-info', async (req, res) => {
  try {
    const partnerInfo = await verifyd.getPartnerInfo();
    res.json(partnerInfo);
  } catch (error) {
    console.error('Failed to get partner info:', error);
    res.status(500).json({ 
      error: 'Failed to get partner information',
      message: error.message 
    });
  }
});

// Webhook event handlers
function handleIdentityUpdate(data) {
  console.log('Identity updated:', {
    identityId: data.identityId,
    newVersion: data.data.newVersion,
    changes: data.data.changes,
  });
  
  // TODO: Update your local database with the new information
  // Example: updateUserProfile(data.identityId, data.data.changes);
}

function handleAddressChange(data) {
  console.log('Address changed:', {
    identityId: data.identityId,
    newAddress: data.data.newAddress,
  });
  
  // TODO: Update shipping addresses, billing info, etc.
  // Example: updateUserAddress(data.identityId, data.data.newAddress);
}

function handleVerificationCompleted(data) {
  console.log('Verification completed:', {
    identityId: data.identityId,
    verificationType: data.data.type,
    status: data.data.status,
  });
  
  // TODO: Update user verification status in your system
  // Example: updateVerificationStatus(data.identityId, data.data);
}

// Helper function to map your user ID to Verifyd identity ID
async function getVerifydIdentityId(userId) {
  // TODO: Implement your mapping logic
  // This should query your database to find the Verifyd identity ID
  // associated with your internal user ID
  
  // Example:
  // const user = await db.users.findById(userId);
  // return user.verifydIdentityId;
  
  return null; // Placeholder
}

// Error handling
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? error.message : undefined
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log('Verifyd webhook endpoint: http://localhost:${PORT}/webhooks/verifyd');
});

module.exports = app;
