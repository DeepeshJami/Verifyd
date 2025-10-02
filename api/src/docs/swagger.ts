/**
 * Module 17: OpenAPI Documentation Configuration
 * 
 * Complete API documentation with interactive Swagger UI
 */

import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { Express } from 'express';

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Verifyd Identity Verification API',
      version: '1.0.0',
      description: `
        **Verifyd** is a comprehensive identity verification platform that provides multi-tier verification services.
        
        ## Features
        - **4-Tier Verification System**: Progressive verification from basic email to government ID
        - **Document OCR**: Advanced document processing with fraud detection
        - **Biometric Verification**: Face matching and liveness detection
        - **Partner SDK**: Easy integration with one-day setup
        - **Real-time Webhooks**: Instant verification status updates
        - **Enterprise Security**: Military-grade encryption and compliance
        
        ## Authentication
        All API requests require an API key in the Authorization header:
        \`Authorization: Bearer YOUR_API_KEY\`
        
        ## Rate Limiting
        - **Free Tier**: 100 requests/hour
        - **Starter**: 1,000 requests/hour  
        - **Professional**: 10,000 requests/hour
        - **Enterprise**: Unlimited
        
        ## Webhook Events
        Verifyd sends real-time webhook notifications for verification status changes:
        - \`verification.completed\`
        - \`verification.failed\`
        - \`verification.requires_review\`
        - \`identity.tier_upgraded\`
      `,
      contact: {
        name: 'Verifyd Support',
        email: 'support@verifyd.com',
        url: 'https://verifyd.com/support'
      },
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT'
      }
    },
    servers: [
      {
        url: 'https://api.verifyd.com/v1',
        description: 'Production server'
      },
      {
        url: 'https://sandbox.verifyd.com/v1', 
        description: 'Sandbox server'
      },
      {
        url: 'http://localhost:3000/api/v1',
        description: 'Development server'
      }
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter your API key'
        }
      },
      schemas: {
        Identity: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'Unique identity identifier',
              example: 'identity_abc123'
            },
            partnerId: {
              type: 'string',
              description: 'Partner who owns this identity',
              example: 'partner_xyz789'
            },
            tier: {
              type: 'integer',
              minimum: 1,
              maximum: 4,
              description: 'Verification tier (1=Basic, 4=Government ID)',
              example: 3
            },
            status: {
              type: 'string',
              enum: ['active', 'suspended', 'pending'],
              description: 'Current identity status',
              example: 'active'
            },
            metadata: {
              type: 'object',
              description: 'Custom partner metadata',
              example: { userId: '12345', planType: 'premium' }
            },
            createdAt: {
              type: 'string',
              format: 'date-time',
              description: 'Identity creation timestamp'
            },
            updatedAt: {
              type: 'string', 
              format: 'date-time',
              description: 'Last update timestamp'
            }
          },
          required: ['id', 'partnerId', 'tier', 'status']
        },
        Verification: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'Unique verification identifier',
              example: 'ver_def456'
            },
            identityId: {
              type: 'string',
              description: 'Associated identity ID',
              example: 'identity_abc123'
            },
            type: {
              type: 'string',
              enum: ['email', 'phone', 'document', 'address', 'biometric'],
              description: 'Type of verification',
              example: 'document'
            },
            status: {
              type: 'string',
              enum: ['pending', 'verified', 'failed', 'expired'],
              description: 'Verification status',
              example: 'verified'
            },
            confidence: {
              type: 'number',
              minimum: 0,
              maximum: 1,
              description: 'Confidence score (0-1)',
              example: 0.92
            },
            data: {
              type: 'object',
              description: 'Verification-specific data',
              example: { documentType: 'drivers_license', extractedName: 'John Doe' }
            },
            expiresAt: {
              type: 'string',
              format: 'date-time',
              description: 'Verification expiration time'
            },
            createdAt: {
              type: 'string',
              format: 'date-time',
              description: 'Verification creation timestamp'
            }
          },
          required: ['id', 'identityId', 'type', 'status']
        },
        Partner: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'Unique partner identifier',
              example: 'partner_xyz789'
            },
            name: {
              type: 'string',
              description: 'Partner company name',
              example: 'Acme Corp'
            },
            email: {
              type: 'string',
              format: 'email',
              description: 'Partner contact email',
              example: 'admin@acme.com'
            },
            webhookUrl: {
              type: 'string',
              format: 'uri',
              description: 'Webhook endpoint URL',
              example: 'https://acme.com/webhooks/verifyd'
            },
            settings: {
              type: 'object',
              description: 'Partner configuration settings',
              properties: {
                requiredTier: {
                  type: 'integer',
                  minimum: 1,
                  maximum: 4,
                  description: 'Minimum verification tier required'
                },
                allowedVerificationTypes: {
                  type: 'array',
                  items: {
                    type: 'string',
                    enum: ['email', 'phone', 'document', 'address', 'biometric']
                  }
                }
              }
            },
            apiKeys: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  lastUsed: { type: 'string', format: 'date-time' },
                  permissions: { type: 'array', items: { type: 'string' } }
                }
              }
            }
          },
          required: ['id', 'name', 'email']
        },
        DocumentUpload: {
          type: 'object',
          properties: {
            identityId: {
              type: 'string',
              description: 'Identity to verify',
              example: 'identity_abc123'
            },
            documentType: {
              type: 'string',
              enum: ['drivers_license', 'passport', 'state_id', 'utility_bill', 'bank_statement'],
              description: 'Type of document being uploaded',
              example: 'drivers_license'
            },
            files: {
              type: 'array',
              items: {
                type: 'string',
                format: 'binary'
              },
              description: 'Document image files (max 5 files, 10MB each)'
            },
            metadata: {
              type: 'object',
              properties: {
                ipAddress: { type: 'string', description: 'User IP address' },
                userAgent: { type: 'string', description: 'User browser info' },
                deviceId: { type: 'string', description: 'Device identifier' }
              }
            }
          },
          required: ['identityId', 'documentType', 'files']
        },
        ApiResponse: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              description: 'Request success status'
            },
            data: {
              type: 'object',
              description: 'Response data'
            },
            error: {
              type: 'string',
              description: 'Error message (if success=false)'
            },
            meta: {
              type: 'object',
              description: 'Additional metadata',
              properties: {
                requestId: { type: 'string' },
                timestamp: { type: 'string', format: 'date-time' },
                version: { type: 'string' }
              }
            }
          },
          required: ['success']
        },
        Error: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              example: false
            },
            error: {
              type: 'string',
              description: 'Human-readable error message',
              example: 'Invalid API key'
            },
            code: {
              type: 'string',
              description: 'Machine-readable error code',
              example: 'INVALID_API_KEY'
            },
            details: {
              type: 'object',
              description: 'Additional error details'
            }
          },
          required: ['success', 'error']
        }
      },
      responses: {
        BadRequest: {
          description: 'Bad request - invalid parameters',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Error' },
              example: {
                success: false,
                error: 'Missing required parameter: identityId',
                code: 'MISSING_PARAMETER'
              }
            }
          }
        },
        Unauthorized: {
          description: 'Unauthorized - invalid API key',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Error' },
              example: {
                success: false,
                error: 'Invalid or expired API key',
                code: 'INVALID_API_KEY'
              }
            }
          }
        },
        NotFound: {
          description: 'Resource not found',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Error' },
              example: {
                success: false,
                error: 'Identity not found',
                code: 'IDENTITY_NOT_FOUND'
              }
            }
          }
        },
        RateLimit: {
          description: 'Rate limit exceeded',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Error' },
              example: {
                success: false,
                error: 'Rate limit exceeded. Try again in 60 seconds.',
                code: 'RATE_LIMIT_EXCEEDED'
              }
            }
          }
        },
        InternalError: {
          description: 'Internal server error',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Error' },
              example: {
                success: false,
                error: 'An unexpected error occurred',
                code: 'INTERNAL_ERROR'
              }
            }
          }
        }
      }
    },
    security: [
      {
        BearerAuth: []
      }
    ]
  },
  apis: ['./src/routes/*.ts', './src/controllers/*.ts'] // Path to the API docs
};

const specs = swaggerJsdoc(options);

export function setupSwagger(app: Express): void {
  // Swagger UI setup
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(specs, {
    explorer: true,
    customCss: `
      .swagger-ui .topbar { display: none }
      .swagger-ui .info { margin-bottom: 20px }
      .swagger-ui .scheme-container { background: #f8f9fa; padding: 15px; border-radius: 5px; margin-bottom: 20px }
    `,
    customSiteTitle: 'Verifyd API Documentation',
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
      showExtensions: true,
      showCommonExtensions: true
    }
  }));

  // JSON endpoint for API specification
  app.get('/api/docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(specs);
  });

  console.log('📚 API Documentation available at: /api/docs');
}

export { specs as apiSpecs };
