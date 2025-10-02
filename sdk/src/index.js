"use strict";
/**
 * Verifyd Partner SDK
 *
 * Official SDK for integrating with Verifyd's identity verification platform.
 * Provides easy-to-use methods for consent flow, webhook verification, and Pull API.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.VerifydSDK = void 0;
class VerifydSDK {
    constructor(config) {
        this.config = {
            apiUrl: 'https://api.verifyd.com',
            webhookSecret: '',
            ...config,
        };
        if (!this.config.apiKey) {
            throw new Error('API key is required');
        }
        if (!this.config.apiKey.startsWith('vfy_')) {
            throw new Error('Invalid API key format. API key should start with "vfy_"');
        }
    }
    /**
     * Initiate consent flow for an identity
     */
    async initiateConsent(identityId, scopes, options = {}) {
        const response = await this.request('/api/v1/consent/initiate', {
            method: 'POST',
            body: JSON.stringify({
                identityId,
                scopes,
                ...options,
            }),
        });
        if (!response.ok) {
            const error = await response.json().catch(() => ({ error: 'Unknown error' }));
            throw new Error(`Consent initiation failed: ${error.error || response.statusText}`);
        }
        return response.json();
    }
    /**
     * Get identity data (requires consent)
     */
    async getIdentity(identityId) {
        const response = await this.request(`/api/v1/partner/identities/${identityId}`, {
            method: 'GET',
        });
        if (!response.ok) {
            if (response.status === 403) {
                throw new Error('Access denied: No consent or insufficient scopes');
            }
            const error = await response.json().catch(() => ({ error: 'Unknown error' }));
            throw new Error(`Failed to get identity: ${error.error || response.statusText}`);
        }
        return response.json();
    }
    /**
     * Get partner information
     */
    async getPartnerInfo() {
        const response = await this.request('/api/v1/partner/info', {
            method: 'GET',
        });
        if (!response.ok) {
            const error = await response.json().catch(() => ({ error: 'Unknown error' }));
            throw new Error(`Failed to get partner info: ${error.error || response.statusText}`);
        }
        return response.json();
    }
    /**
     * Verify webhook signature
     */
    verifyWebhook(payload, headers, secret) {
        const webhookSecret = secret || this.config.webhookSecret;
        if (!webhookSecret) {
            throw new Error('Webhook secret is required for verification');
        }
        try {
            const { 'x-vfy-signature': signature, 'x-vfy-timestamp': timestamp } = headers;
            if (!signature || !timestamp) {
                return { valid: false };
            }
            // Extract API key prefix for per-partner secret derivation
            const apiKeyPrefix = this.config.apiKey.split('_')[1]?.substring(0, 8);
            if (!apiKeyPrefix) {
                throw new Error('Invalid API key format');
            }
            const perPartnerSecret = webhookSecret + apiKeyPrefix;
            const expectedSignature = this.computeSignature(payload, timestamp, perPartnerSecret);
            const isValid = this.timingSafeEqual(signature, expectedSignature);
            if (isValid) {
                return {
                    valid: true,
                    payload: JSON.parse(payload),
                };
            }
            return { valid: false };
        }
        catch (error) {
            return { valid: false };
        }
    }
    /**
     * Generate a Connect snippet for frontend integration
     */
    generateConnectSnippet(options) {
        const { identityId, scopes, redirectUri, state, buttonText = 'Connect with Verifyd', onSuccess = 'console.log("Consent approved:", data)', // Used in generated template
        onError = 'console.error("Consent failed:", error)', } = options;
        return `
<!-- Verifyd Connect Button -->
<button id="verifyd-connect" class="verifyd-connect-btn">
  ${buttonText}
</button>

<script>
(function() {
  document.getElementById('verifyd-connect').addEventListener('click', async function() {
    try {
      // Your backend should call the Verifyd API to initiate consent
      const response = await fetch('/api/verifyd/initiate-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identityId: '${identityId}',
          scopes: ${JSON.stringify(scopes)},
          redirectUri: '${redirectUri || ''}',
          state: '${state || ''}'
        })
      });
      
      const data = await response.json();
      
      if (data.consentUrl) {
        // Redirect to consent page
        window.location.href = data.consentUrl;
      } else {
        throw new Error('No consent URL received');
      }
    } catch (error) {
      ${onError};
    }
  });
})();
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
</style>
`.trim();
    }
    async request(endpoint, options) {
        const url = `${this.config.apiUrl}${endpoint}`;
        const headers = {
            'Content-Type': 'application/json',
            'X-API-Key': this.config.apiKey,
            ...options.headers,
        };
        return fetch(url, {
            ...options,
            headers,
        });
    }
    computeSignature(payload, timestamp, secret) {
        const crypto = require('crypto');
        const message = `${timestamp}.${payload}`;
        return crypto
            .createHmac('sha256', secret)
            .update(message, 'utf8')
            .digest('hex');
    }
    timingSafeEqual(a, b) {
        if (a.length !== b.length) {
            return false;
        }
        const crypto = require('crypto');
        return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
    }
}
exports.VerifydSDK = VerifydSDK;
// Convenience export for CommonJS
exports.default = VerifydSDK;
