/**
 * Verifyd Partner SDK
 * 
 * Official SDK for integrating with Verifyd's identity verification platform.
 * Provides easy-to-use methods for consent flow, webhook verification, and Pull API.
 */

export interface VerifydConfig {
  apiKey: string;
  apiUrl?: string;
  webhookSecret?: string;
}

export interface ConsentScopes {
  address: boolean;
  phone: boolean;
  email: boolean;
}

export interface ConsentOptions {
  redirectUri?: string;
  state?: string;
}

export interface ConsentResponse {
  sessionToken: string;
  consentUrl: string;
  partner: {
    id: string;
    name: string;
    slug: string;
  };
}

export interface IdentityData {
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

export interface WebhookPayload {
  identityId: string;
  partnerId: string;
  timestamp: string;
  data: any;
}

export interface WebhookHeaders {
  'x-vfy-signature': string;
  'x-vfy-timestamp': string;
  'x-vfy-event-id': string;
  'x-vfy-event-type': string;
}

export class VerifydSDK {
  private config: Required<VerifydConfig>;

  constructor(config: VerifydConfig) {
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
  async initiateConsent(
    identityId: string,
    scopes: ConsentScopes,
    options: ConsentOptions = {}
  ): Promise<ConsentResponse> {
    const response = await this.request('/api/v1/consent/initiate', {
      method: 'POST',
      body: JSON.stringify({
        identityId,
        scopes,
        ...options,
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unknown error' })) as any;
      throw new Error(`Consent initiation failed: ${error.error || response.statusText}`);
    }

    return response.json() as Promise<ConsentResponse>;
  }

  /**
   * Get identity data (requires consent)
   */
  async getIdentity(identityId: string): Promise<IdentityData> {
    const response = await this.request(`/api/v1/partner/identities/${identityId}`, {
      method: 'GET',
    });

    if (!response.ok) {
      if (response.status === 403) {
        throw new Error('Access denied: No consent or insufficient scopes');
      }
      const error = await response.json().catch(() => ({ error: 'Unknown error' })) as any;
      throw new Error(`Failed to get identity: ${error.error || response.statusText}`);
    }

    return response.json() as Promise<IdentityData>;
  }

  /**
   * Get partner information
   */
  async getPartnerInfo(): Promise<any> {
    const response = await this.request('/api/v1/partner/info', {
      method: 'GET',
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unknown error' })) as any;
      throw new Error(`Failed to get partner info: ${error.error || response.statusText}`);
    }

    return response.json();
  }

  /**
   * Verify webhook signature
   */
  verifyWebhook(
    payload: string,
    headers: WebhookHeaders,
    secret?: string
  ): { valid: boolean; payload?: WebhookPayload } {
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
      // Take 8 characters after 'vfy_' prefix
      const apiKeyPrefix = this.config.apiKey.substring(4, 12);
      if (apiKeyPrefix.length < 8) {
        throw new Error('Invalid API key format: insufficient length');
      }

      const perPartnerSecret = webhookSecret + apiKeyPrefix;
      const expectedSignature = this.computeSignature(payload, timestamp, perPartnerSecret);

      const isValid = this.timingSafeEqual(signature, expectedSignature);
      
      if (isValid) {
        return {
          valid: true,
          payload: JSON.parse(payload) as WebhookPayload,
        };
      }

      return { valid: false };
    } catch (error) {
      return { valid: false };
    }
  }

  /**
   * Generate a Connect snippet for frontend integration
   */
  generateConnectSnippet(options: {
    identityId: string;
    scopes: ConsentScopes;
    redirectUri?: string;
    state?: string;
    buttonText?: string;
    onSuccess?: string;
    onError?: string;
  }): string {
    const {
      identityId,
      scopes,
      redirectUri,
      state,
      buttonText = 'Connect with Verifyd',
      onSuccess = 'console.log("Consent approved:", data)', // Used in generated template
      onError = 'console.error("Consent failed:", error)',
    } = options;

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

  private async request(endpoint: string, options: RequestInit): Promise<Response> {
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

  private computeSignature(payload: string, timestamp: string, secret: string): string {
    const crypto = require('crypto');
    const message = `${timestamp}.${payload}`;
    return crypto
      .createHmac('sha256', secret)
      .update(message, 'utf8')
      .digest('hex');
  }

  private timingSafeEqual(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    const crypto = require('crypto');
    return crypto.timingSafeEqual(
      Buffer.from(a, 'hex'),
      Buffer.from(b, 'hex')
    );
  }
}

// Convenience export for CommonJS
export default VerifydSDK;
