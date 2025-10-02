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
export declare class VerifydSDK {
    private config;
    constructor(config: VerifydConfig);
    /**
     * Initiate consent flow for an identity
     */
    initiateConsent(identityId: string, scopes: ConsentScopes, options?: ConsentOptions): Promise<ConsentResponse>;
    /**
     * Get identity data (requires consent)
     */
    getIdentity(identityId: string): Promise<IdentityData>;
    /**
     * Get partner information
     */
    getPartnerInfo(): Promise<any>;
    /**
     * Verify webhook signature
     */
    verifyWebhook(payload: string, headers: WebhookHeaders, secret?: string): {
        valid: boolean;
        payload?: WebhookPayload;
    };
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
    }): string;
    private request;
    private computeSignature;
    private timingSafeEqual;
}
export default VerifydSDK;
