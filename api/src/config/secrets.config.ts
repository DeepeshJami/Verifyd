/**
 * Secrets Management Configuration
 * Secure handling of sensitive configuration data with encryption
 */

import * as crypto from 'crypto';
import { logger } from '../utils/logger';

/**
 * Secret types for classification
 */
export enum SecretType {
  API_KEY = 'api_key',
  DATABASE_PASSWORD = 'database_password',
  JWT_SECRET = 'jwt_secret',
  ENCRYPTION_KEY = 'encryption_key',
  WEBHOOK_SECRET = 'webhook_secret',
  EXTERNAL_API_KEY = 'external_api_key'
}

/**
 * Secret metadata for tracking and rotation
 */
interface SecretMetadata {
  id: string;
  type: SecretType;
  name: string;
  created: Date;
  lastRotated: Date;
  rotationInterval: number; // days
  isActive: boolean;
  environment: string;
}

/**
 * Encrypted secret storage format
 */
interface EncryptedSecret {
  metadata: SecretMetadata;
  encryptedValue: string;
  iv: string;
  tag: string; // Required for AES-GCM authentication
}

/**
 * Secrets Manager class for secure secret handling
 */
class SecretsManager {
  private readonly encryptionKey: Buffer;
  private readonly algorithm = 'aes-256-gcm';
  private secrets: Map<string, EncryptedSecret> = new Map();

  constructor() {
    // Initialize encryption key from environment or generate
    const envKey = process.env.SECRETS_ENCRYPTION_KEY;
    if (envKey) {
      const keyBuffer = Buffer.from(envKey, 'hex');
      if (keyBuffer.length !== 32) {
        throw new Error(`Invalid encryption key length: expected 32 bytes, got ${keyBuffer.length}`);
      }
      this.encryptionKey = keyBuffer;
    } else {
      // Generate a new key (should be persisted securely in production)
      this.encryptionKey = crypto.randomBytes(32);
      logger.warn('Generated new encryption key - ensure this is persisted securely');
    }
  }

  /**
   * Store a secret securely
   */
  setSecret(
    name: string,
    value: string,
    type: SecretType,
    rotationInterval: number = 90
  ): void {
    try {
      const metadata: SecretMetadata = {
        id: this.generateSecretId(),
        type,
        name,
        created: new Date(),
        lastRotated: new Date(),
        rotationInterval,
        isActive: true,
        environment: process.env.NODE_ENV || 'development'
      };

      const encrypted = this.encrypt(value);
      const encryptedSecret: EncryptedSecret = {
        metadata,
        encryptedValue: encrypted.encryptedData,
        iv: encrypted.iv,
        tag: encrypted.tag
      };

      this.secrets.set(name, encryptedSecret);
      
      logger.info('Secret stored successfully', {
        secretId: metadata.id,
        type: metadata.type,
        name: metadata.name,
        operation: 'secret_stored'
      });
    } catch (error) {
      logger.error('Failed to store secret', {
        name,
        type,
        error: error instanceof Error ? error.message : 'Unknown error',
        operation: 'secret_store_failed'
      });
      throw new Error('Failed to store secret securely');
    }
  }

  /**
   * Retrieve a secret
   */
  getSecret(name: string): string | null {
    try {
      const encryptedSecret = this.secrets.get(name);
      if (!encryptedSecret) {
        return null;
      }

      if (!encryptedSecret.metadata.isActive) {
        logger.warn('Attempted to access inactive secret', {
          secretId: encryptedSecret.metadata.id,
          name,
          operation: 'inactive_secret_access'
        });
        return null;
      }

      // Check if secret needs rotation
      if (this.needsRotation(encryptedSecret.metadata)) {
        logger.warn('Secret needs rotation', {
          secretId: encryptedSecret.metadata.id,
          name,
          lastRotated: encryptedSecret.metadata.lastRotated,
          operation: 'secret_rotation_needed'
        });
      }

      const decrypted = this.decrypt({
        encryptedData: encryptedSecret.encryptedValue,
        iv: encryptedSecret.iv,
        tag: encryptedSecret.tag
      });

      logger.debug('Secret accessed', {
        secretId: encryptedSecret.metadata.id,
        name,
        type: encryptedSecret.metadata.type,
        operation: 'secret_accessed'
      });

      return decrypted;
    } catch (error) {
      logger.error('Failed to retrieve secret', {
        name,
        error: error instanceof Error ? error.message : 'Unknown error',
        operation: 'secret_retrieval_failed'
      });
      return null;
    }
  }

  /**
   * Rotate a secret
   */
  rotateSecret(name: string, newValue: string): boolean {
    try {
      const existingSecret = this.secrets.get(name);
      if (!existingSecret) {
        logger.error('Cannot rotate non-existent secret', {
          name,
          operation: 'secret_rotation_failed'
        });
        return false;
      }

      const metadata = { ...existingSecret.metadata };
      metadata.lastRotated = new Date();

      const encrypted = this.encrypt(newValue);
      const encryptedSecret: EncryptedSecret = {
        metadata,
        encryptedValue: encrypted.encryptedData,
        iv: encrypted.iv,
        tag: encrypted.tag
      };

      this.secrets.set(name, encryptedSecret);

      logger.info('Secret rotated successfully', {
        secretId: metadata.id,
        name,
        type: metadata.type,
        operation: 'secret_rotated'
      });

      return true;
    } catch (error) {
      logger.error('Failed to rotate secret', {
        name,
        error: error instanceof Error ? error.message : 'Unknown error',
        operation: 'secret_rotation_failed'
      });
      return false;
    }
  }

  /**
   * Deactivate a secret
   */
  deactivateSecret(name: string): boolean {
    try {
      const secret = this.secrets.get(name);
      if (!secret) {
        return false;
      }

      secret.metadata.isActive = false;
      this.secrets.set(name, secret);

      logger.info('Secret deactivated', {
        secretId: secret.metadata.id,
        name,
        type: secret.metadata.type,
        operation: 'secret_deactivated'
      });

      return true;
    } catch (error) {
      logger.error('Failed to deactivate secret', {
        name,
        error: error instanceof Error ? error.message : 'Unknown error',
        operation: 'secret_deactivation_failed'
      });
      return false;
    }
  }

  /**
   * List all secrets metadata (without values)
   */
  listSecrets(): SecretMetadata[] {
    return Array.from(this.secrets.values()).map(secret => secret.metadata);
  }

  /**
   * Get secrets that need rotation
   */
  getSecretsNeedingRotation(): SecretMetadata[] {
    return this.listSecrets().filter(metadata => 
      metadata.isActive && this.needsRotation(metadata)
    );
  }

  /**
   * Encrypt a value using AES-256-GCM
   */
  private encrypt(text: string): { encryptedData: string; iv: string; tag: string } {
    const iv = crypto.randomBytes(12); // 96-bit IV for GCM
    const cipher = crypto.createCipheriv(this.algorithm, this.encryptionKey, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const tag = cipher.getAuthTag();

    return {
      encryptedData: encrypted,
      iv: iv.toString('hex'),
      tag: tag.toString('hex')
    };
  }

  /**
   * Decrypt a value using AES-256-GCM with authentication verification
   */
  private decrypt(encryptedData: { encryptedData: string; iv: string; tag: string }): string {
    if (!encryptedData.tag) {
      throw new Error('Authentication tag is required for decryption');
    }

    const iv = Buffer.from(encryptedData.iv, 'hex');
    const tag = Buffer.from(encryptedData.tag, 'hex');
    const decipher = crypto.createDecipheriv(this.algorithm, this.encryptionKey, iv);
    
    decipher.setAuthTag(tag);

    let decrypted = decipher.update(encryptedData.encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  /**
   * Check if a secret needs rotation
   */
  private needsRotation(metadata: SecretMetadata): boolean {
    const daysSinceRotation = Math.floor(
      (Date.now() - metadata.lastRotated.getTime()) / (1000 * 60 * 60 * 24)
    );
    return daysSinceRotation >= metadata.rotationInterval;
  }

  /**
   * Generate a unique secret ID
   */
  private generateSecretId(): string {
    return `secret_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
  }
}

// Global secrets manager instance
const secretsManager = new SecretsManager();

/**
 * Predefined secret configurations
 */
export const SECRET_DEFINITIONS = {
  // Database credentials
  DATABASE_PASSWORD: {
    name: 'DATABASE_PASSWORD',
    type: SecretType.DATABASE_PASSWORD,
    rotationInterval: 30,
    required: true
  },
  
  // JWT signing secrets
  JWT_ACCESS_SECRET: {
    name: 'JWT_ACCESS_SECRET',
    type: SecretType.JWT_SECRET,
    rotationInterval: 90,
    required: true
  },
  
  JWT_REFRESH_SECRET: {
    name: 'JWT_REFRESH_SECRET',
    type: SecretType.JWT_SECRET,
    rotationInterval: 180,
    required: true
  },

  // API keys
  INTERNAL_API_KEY: {
    name: 'INTERNAL_API_KEY',
    type: SecretType.API_KEY,
    rotationInterval: 60,
    required: true
  },

  // Webhook secrets
  WEBHOOK_SIGNATURE_SECRET: {
    name: 'WEBHOOK_SIGNATURE_SECRET',
    type: SecretType.WEBHOOK_SECRET,
    rotationInterval: 90,
    required: true
  },

  // External service keys
  REDIS_PASSWORD: {
    name: 'REDIS_PASSWORD',
    type: SecretType.DATABASE_PASSWORD,
    rotationInterval: 45,
    required: false
  },

  // Encryption keys
  PII_ENCRYPTION_KEY: {
    name: 'PII_ENCRYPTION_KEY',
    type: SecretType.ENCRYPTION_KEY,
    rotationInterval: 365,
    required: true
  }
};

/**
 * Initialize secrets from environment variables
 */
function initializeSecrets(): void {
  for (const config of Object.values(SECRET_DEFINITIONS)) {
    const envValue = process.env[config.name];
    
    if (envValue) {
      secretsManager.setSecret(
        config.name,
        envValue,
        config.type,
        config.rotationInterval
      );
    } else if (config.required) {
      logger.warn(`Required secret ${config.name} not found in environment`);
    }
  }
}

/**
 * Get a secret value safely
 */
export function getSecret(name: string): string | null {
  return secretsManager.getSecret(name);
}

/**
 * Store a new secret
 */
export function setSecret(
  name: string,
  value: string,
  type: SecretType,
  rotationInterval?: number
): void {
  return secretsManager.setSecret(name, value, type, rotationInterval);
}

/**
 * Rotate an existing secret
 */
export function rotateSecret(name: string, newValue: string): boolean {
  return secretsManager.rotateSecret(name, newValue);
}

/**
 * Get secrets that need rotation
 */
export function getSecretsNeedingRotation(): SecretMetadata[] {
  return secretsManager.getSecretsNeedingRotation();
}

/**
 * Health check for secrets management
 */
export function secretsHealthCheck(): {
  status: 'healthy' | 'warning' | 'critical';
  details: any;
} {
  try {
    const allSecrets = secretsManager.listSecrets();
    const activeSecrets = allSecrets.filter(s => s.isActive);
    const needingRotation = secretsManager.getSecretsNeedingRotation();
    
    let status: 'healthy' | 'warning' | 'critical' = 'healthy';
    
    // Check for missing required secrets
    const missingRequired = Object.values(SECRET_DEFINITIONS)
      .filter(def => def.required)
      .filter(def => !activeSecrets.some(secret => secret.name === def.name));
    
    if (missingRequired.length > 0) {
      status = 'critical';
    } else if (needingRotation.length > 0) {
      status = 'warning';
    }

    return {
      status,
      details: {
        totalSecrets: allSecrets.length,
        activeSecrets: activeSecrets.length,
        needingRotation: needingRotation.length,
        missingRequired: missingRequired.map(s => s.name),
        rotationSchedule: needingRotation.map(s => ({
          name: s.name,
          daysSinceRotation: Math.floor(
            (Date.now() - s.lastRotated.getTime()) / (1000 * 60 * 60 * 24)
          ),
          rotationInterval: s.rotationInterval
        }))
      }
    };
  } catch (error) {
    return {
      status: 'critical',
      details: {
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    };
  }
}

// Initialize secrets on module load
initializeSecrets();

export default {
  getSecret,
  setSecret,
  rotateSecret,
  getSecretsNeedingRotation,
  secretsHealthCheck,
  SecretType,
  SECRET_DEFINITIONS
};
