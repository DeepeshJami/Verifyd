/**
 * Module 17: API Documentation System
 * 
 * Comprehensive API documentation without external dependencies
 */

import { Express, Request, Response } from 'express';

interface APIEndpoint {
  method: string;
  path: string;
  description: string;
  parameters?: any[];
  requestBody?: any;
  responses: any;
  examples?: any;
}

const apiDocumentation: APIEndpoint[] = [
  // Identity Management
  {
    method: 'POST',
    path: '/api/v1/identities',
    description: 'Create a new identity for verification',
    requestBody: {
      type: 'object',
      properties: {
        partnerId: { type: 'string', description: 'Partner ID', required: true },
        metadata: { type: 'object', description: 'Custom metadata' }
      }
    },
    responses: {
      201: { description: 'Identity created successfully' },
      400: { description: 'Invalid request parameters' },
      401: { description: 'Unauthorized - invalid API key' }
    },
    examples: {
      request: {
        partnerId: 'partner_xyz789',
        metadata: { userId: '12345', email: 'user@example.com' }
      },
      response: {
        success: true,
        data: {
          id: 'identity_abc123',
          partnerId: 'partner_xyz789',
          tier: 1,
          status: 'active',
          createdAt: '2024-01-15T10:30:00Z'
        }
      }
    }
  },
  {
    method: 'GET',
    path: '/api/v1/identities/{identityId}',
    description: 'Get identity details and verification status',
    parameters: [
      { name: 'identityId', in: 'path', required: true, type: 'string', description: 'Identity ID' }
    ],
    responses: {
      200: { description: 'Identity found' },
      404: { description: 'Identity not found' },
      401: { description: 'Unauthorized' }
    },
    examples: {
      response: {
        success: true,
        data: {
          id: 'identity_abc123',
          tier: 3,
          status: 'active',
          verifications: [
            { type: 'email', status: 'verified', confidence: 1.0 },
            { type: 'phone', status: 'verified', confidence: 0.95 },
            { type: 'document', status: 'verified', confidence: 0.92 }
          ]
        }
      }
    }
  },

  // Email Verification
  {
    method: 'POST',
    path: '/api/v1/verification/email',
    description: 'Start email verification process',
    requestBody: {
      type: 'object',
      properties: {
        identityId: { type: 'string', required: true },
        email: { type: 'string', format: 'email', required: true }
      }
    },
    responses: {
      201: { description: 'Verification email sent' },
      400: { description: 'Invalid email format' }
    },
    examples: {
      request: {
        identityId: 'identity_abc123',
        email: 'user@example.com'
      },
      response: {
        success: true,
        data: {
          verificationId: 'ver_email_123',
          status: 'pending',
          expiresIn: 3600
        }
      }
    }
  },

  // Phone Verification
  {
    method: 'POST',
    path: '/api/v1/verification/phone',
    description: 'Start phone verification with SMS code',
    requestBody: {
      type: 'object',
      properties: {
        identityId: { type: 'string', required: true },
        phoneNumber: { type: 'string', required: true, description: 'E.164 format: +1234567890' }
      }
    },
    responses: {
      201: { description: 'SMS code sent' },
      400: { description: 'Invalid phone number' }
    },
    examples: {
      request: {
        identityId: 'identity_abc123',
        phoneNumber: '+15551234567'
      },
      response: {
        success: true,
        data: {
          verificationId: 'ver_phone_456',
          status: 'pending',
          codeLength: 6,
          expiresIn: 300
        }
      }
    }
  },

  // Document Verification
  {
    method: 'POST',
    path: '/api/v1/documents/upload',
    description: 'Upload document for OCR verification',
    requestBody: {
      type: 'multipart/form-data',
      properties: {
        identityId: { type: 'string', required: true },
        documentType: { 
          type: 'string', 
          enum: ['drivers_license', 'passport', 'state_id', 'utility_bill', 'bank_statement'],
          required: true 
        },
        files: { type: 'file[]', description: 'Document images (max 5 files, 10MB each)' }
      }
    },
    responses: {
      201: { description: 'Document processed successfully' },
      400: { description: 'Invalid file or document type' },
      413: { description: 'File too large' }
    },
    examples: {
      request: {
        identityId: 'identity_abc123',
        documentType: 'drivers_license',
        files: ['drivers_license_front.jpg', 'drivers_license_back.jpg']
      },
      response: {
        success: true,
        data: {
          verificationId: 'ver_doc_789',
          status: 'verified',
          confidence: 0.92,
          fraudScore: 0.08,
          extractedIdentity: {
            firstName: 'John',
            lastName: 'Doe',
            dateOfBirth: '1990-01-15',
            documentNumber: 'D123456789'
          }
        }
      }
    }
  },

  // Webhook Management
  {
    method: 'POST',
    path: '/api/v1/webhooks',
    description: 'Register webhook endpoint for real-time notifications',
    requestBody: {
      type: 'object',
      properties: {
        url: { type: 'string', format: 'uri', required: true },
        events: { 
          type: 'array', 
          items: { 
            type: 'string',
            enum: ['verification.completed', 'verification.failed', 'identity.tier_upgraded']
          },
          required: true 
        },
        secret: { type: 'string', description: 'Webhook signing secret' }
      }
    },
    responses: {
      201: { description: 'Webhook registered' },
      400: { description: 'Invalid webhook URL' }
    },
    examples: {
      request: {
        url: 'https://your-app.com/webhooks/verifyd',
        events: ['verification.completed', 'verification.failed'],
        secret: 'your-webhook-secret'
      },
      response: {
        success: true,
        data: {
          webhookId: 'webhook_123',
          url: 'https://your-app.com/webhooks/verifyd',
          status: 'active'
        }
      }
    }
  }
];

const webhookEvents = [
  {
    event: 'verification.completed',
    description: 'Sent when a verification is successfully completed',
    payload: {
      event: 'verification.completed',
      data: {
        identityId: 'identity_abc123',
        verificationType: 'document',
        verificationId: 'ver_doc_789',
        status: 'verified',
        confidence: 0.92,
        tier: 4,
        timestamp: '2024-01-15T10:30:00Z'
      }
    }
  },
  {
    event: 'verification.failed',
    description: 'Sent when a verification fails',
    payload: {
      event: 'verification.failed',
      data: {
        identityId: 'identity_abc123',
        verificationType: 'document',
        verificationId: 'ver_doc_789',
        status: 'failed',
        reason: 'Document quality too low',
        timestamp: '2024-01-15T10:30:00Z'
      }
    }
  },
  {
    event: 'identity.tier_upgraded',
    description: 'Sent when an identity reaches a new verification tier',
    payload: {
      event: 'identity.tier_upgraded',
      data: {
        identityId: 'identity_abc123',
        previousTier: 3,
        newTier: 4,
        triggerVerification: 'ver_doc_789',
        timestamp: '2024-01-15T10:30:00Z'
      }
    }
  }
];

export function setupDocumentation(app: Express): void {
  // Main documentation page
  app.get('/api/docs', (_req: Request, res: Response) => {
    const html = generateDocumentationHTML();
    res.send(html);
  });

  // API specification as JSON
  app.get('/api/docs.json', (_req: Request, res: Response) => {
    res.json({
      openapi: '3.0.0',
      info: {
        title: 'Verifyd Identity Verification API',
        version: '1.0.0',
        description: 'Complete identity verification platform with multi-tier verification system'
      },
      servers: [
        { url: 'https://api.verifyd.com/v1', description: 'Production' },
        { url: 'https://sandbox.verifyd.com/v1', description: 'Sandbox' },
        { url: 'http://localhost:3000/api/v1', description: 'Development' }
      ],
      endpoints: apiDocumentation,
      webhooks: webhookEvents
    });
  });

  // Interactive API explorer
  app.get('/api/explorer', (_req: Request, res: Response) => {
    const html = generateApiExplorerHTML();
    res.send(html);
  });

  console.log('📚 API Documentation available at:');
  console.log('   📖 Documentation: /api/docs');
  console.log('   🔍 API Explorer: /api/explorer');
  console.log('   📄 JSON Spec: /api/docs.json');
}

function generateDocumentationHTML(): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Verifyd API Documentation</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
            line-height: 1.6; color: #333; background: #f8f9fa;
        }
        .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
        .header { 
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white; padding: 40px 0; margin-bottom: 30px; border-radius: 8px;
        }
        .header h1 { font-size: 2.5em; margin-bottom: 10px; }
        .header p { font-size: 1.2em; opacity: 0.9; }
        .nav { 
            background: white; padding: 20px; border-radius: 8px; margin-bottom: 30px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        .nav ul { list-style: none; display: flex; gap: 30px; }
        .nav a { 
            text-decoration: none; color: #667eea; font-weight: 500;
            padding: 8px 16px; border-radius: 6px; transition: all 0.2s;
        }
        .nav a:hover { background: #667eea; color: white; }
        .section { 
            background: white; padding: 30px; margin-bottom: 30px; border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        .endpoint { 
            border: 1px solid #e9ecef; padding: 20px; margin: 20px 0; border-radius: 6px;
            background: #fafbfc;
        }
        .method { 
            display: inline-block; padding: 4px 12px; border-radius: 4px; font-weight: bold;
            color: white; font-size: 0.9em; margin-right: 10px;
        }
        .method.post { background: #28a745; }
        .method.get { background: #007bff; }
        .method.put { background: #ffc107; color: #333; }
        .method.delete { background: #dc3545; }
        .path { font-family: monospace; font-size: 1.1em; font-weight: bold; }
        .code { 
            background: #f8f9fa; border: 1px solid #e9ecef; padding: 15px;
            border-radius: 4px; font-family: monospace; font-size: 0.9em;
            overflow-x: auto; margin: 10px 0;
        }
        .tier-badge { 
            display: inline-block; padding: 2px 8px; border-radius: 12px;
            font-size: 0.8em; font-weight: bold; margin: 2px;
        }
        .tier-1 { background: #e3f2fd; color: #1976d2; }
        .tier-2 { background: #f3e5f5; color: #7b1fa2; }
        .tier-3 { background: #fff3e0; color: #f57c00; }
        .tier-4 { background: #e8f5e8; color: #388e3c; }
        .auth-info { 
            background: #fff3cd; border: 1px solid #ffeaa7; padding: 15px;
            border-radius: 6px; margin: 20px 0;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔐 Verifyd API</h1>
            <p>Complete Identity Verification Platform - Production Ready v1.0</p>
        </div>

        <div class="nav">
            <ul>
                <li><a href="#overview">Overview</a></li>
                <li><a href="#authentication">Authentication</a></li>
                <li><a href="#verification-tiers">Verification Tiers</a></li>
                <li><a href="#endpoints">API Endpoints</a></li>
                <li><a href="#webhooks">Webhooks</a></li>
                <li><a href="/api/explorer">🔍 API Explorer</a></li>
            </ul>
        </div>

        <div id="overview" class="section">
            <h2>🎯 Platform Overview</h2>
            <p><strong>Verifyd</strong> is a comprehensive identity verification platform that provides progressive verification services from basic email confirmation to government-issued document verification.</p>
            
            <h3>🚀 Key Features</h3>
            <ul style="margin: 15px 0; padding-left: 20px;">
                <li><strong>4-Tier Verification System</strong> - Progressive verification levels</li>
                <li><strong>Document OCR</strong> - Advanced document processing with fraud detection</li>
                <li><strong>Real-time Webhooks</strong> - Instant verification status updates</li>
                <li><strong>Partner SDK</strong> - One-day integration setup</li>
                <li><strong>Enterprise Security</strong> - Military-grade encryption and compliance</li>
                <li><strong>Global Support</strong> - Multiple document types and regions</li>
            </ul>

            <h3>🎨 Verification Types</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin: 20px 0;">
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px; border-left: 4px solid #007bff;">
                    <strong>📧 Email Verification</strong><br>
                    Email confirmation with secure links
                </div>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px; border-left: 4px solid #28a745;">
                    <strong>📱 Phone Verification</strong><br>
                    SMS-based verification codes
                </div>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px; border-left: 4px solid #ffc107;">
                    <strong>🏠 Address Verification</strong><br>
                    Utility bill and bank statement verification
                </div>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px; border-left: 4px solid #dc3545;">
                    <strong>🆔 Document Verification</strong><br>
                    Government ID with OCR and fraud detection
                </div>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px; border-left: 4px solid #6610f2;">
                    <strong>👤 Biometric Verification</strong><br>
                    Face matching and liveness detection
                </div>
            </div>
        </div>

        <div id="authentication" class="section">
            <h2>🔑 Authentication</h2>
            <div class="auth-info">
                <strong>⚠️ API Key Required:</strong> All requests must include your API key in the Authorization header.
            </div>
            
            <div class="code">Authorization: Bearer YOUR_API_KEY</div>
            
            <p><strong>Getting Your API Key:</strong></p>
            <ol style="margin: 15px 0; padding-left: 20px;">
                <li>Register at <a href="https://dashboard.verifyd.com">dashboard.verifyd.com</a></li>
                <li>Create a new partner account</li>
                <li>Generate API keys in the dashboard</li>
                <li>Use sandbox keys for testing, production keys for live traffic</li>
            </ol>

            <h3>📊 Rate Limits</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin: 20px 0;">
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px;">
                    <strong>Free Tier</strong><br>
                    100 requests/hour
                </div>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px;">
                    <strong>Starter ($29/mo)</strong><br>
                    1,000 requests/hour
                </div>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px;">
                    <strong>Professional ($99/mo)</strong><br>
                    10,000 requests/hour
                </div>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 6px;">
                    <strong>Enterprise</strong><br>
                    Unlimited requests
                </div>
            </div>
        </div>

        <div id="verification-tiers" class="section">
            <h2>🏆 Verification Tier System</h2>
            <p>Verifyd uses a progressive 4-tier verification system that increases trust levels:</p>
            
            <div style="margin: 20px 0;">
                <div style="padding: 20px; margin: 15px 0; border-radius: 8px; background: linear-gradient(135deg, #e3f2fd, #bbdefb);">
                    <span class="tier-badge tier-1">Tier 1</span>
                    <strong>Basic Identity</strong><br>
                    <em>Requirements:</em> Account registration only<br>
                    <em>Trust Level:</em> Low - Suitable for basic app access
                </div>
                
                <div style="padding: 20px; margin: 15px 0; border-radius: 8px; background: linear-gradient(135deg, #f3e5f5, #d1c4e9);">
                    <span class="tier-badge tier-2">Tier 2</span>
                    <strong>Email + Phone Verified</strong><br>
                    <em>Requirements:</em> Email and phone verification<br>
                    <em>Trust Level:</em> Medium-Low - E-commerce, basic transactions
                </div>
                
                <div style="padding: 20px; margin: 15px 0; border-radius: 8px; background: linear-gradient(135deg, #fff3e0, #ffe0b2);">
                    <span class="tier-badge tier-3">Tier 3</span>
                    <strong>Address Verified</strong><br>
                    <em>Requirements:</em> Tier 2 + Address verification (utility bill/bank statement)<br>
                    <em>Trust Level:</em> Medium-High - Financial services, lending
                </div>
                
                <div style="padding: 20px; margin: 15px 0; border-radius: 8px; background: linear-gradient(135deg, #e8f5e8, #c8e6c8);">
                    <span class="tier-badge tier-4">Tier 4</span>
                    <strong>Government ID Verified</strong><br>
                    <em>Requirements:</em> Tier 3 + Government-issued photo ID<br>
                    <em>Trust Level:</em> Highest - Banking, crypto, high-value transactions
                </div>
            </div>
        </div>

        <div id="endpoints" class="section">
            <h2>🌐 API Endpoints</h2>
            ${apiDocumentation.map(endpoint => `
                <div class="endpoint">
                    <div>
                        <span class="method ${endpoint.method.toLowerCase()}">${endpoint.method}</span>
                        <span class="path">${endpoint.path}</span>
                    </div>
                    <p style="margin: 10px 0;"><strong>${endpoint.description}</strong></p>
                    
                    ${endpoint.requestBody ? `
                        <h4>Request Body:</h4>
                        <div class="code">${JSON.stringify(endpoint.examples?.request || endpoint.requestBody, null, 2)}</div>
                    ` : ''}
                    
                    ${endpoint.examples?.response ? `
                        <h4>Response Example:</h4>
                        <div class="code">${JSON.stringify(endpoint.examples.response, null, 2)}</div>
                    ` : ''}
                </div>
            `).join('')}
        </div>

        <div id="webhooks" class="section">
            <h2>🔔 Webhook Events</h2>
            <p>Verifyd sends real-time webhook notifications for verification status changes:</p>
            
            ${webhookEvents.map(webhook => `
                <div class="endpoint">
                    <h4>${webhook.event}</h4>
                    <p>${webhook.description}</p>
                    <div class="code">${JSON.stringify(webhook.payload, null, 2)}</div>
                </div>
            `).join('')}
        </div>

        <div class="section">
            <h2>🚀 Quick Start Guide</h2>
            <ol style="padding-left: 20px;">
                <li><strong>Get API Key:</strong> Register at dashboard.verifyd.com</li>
                <li><strong>Create Identity:</strong> POST /api/v1/identities</li>
                <li><strong>Start Verification:</strong> Choose verification type (email, phone, document)</li>
                <li><strong>Handle Webhooks:</strong> Receive real-time status updates</li>
                <li><strong>Check Tier:</strong> Use identity tier for access control</li>
            </ol>
            
            <h3>📞 Support</h3>
            <p>Need help? Contact us:</p>
            <ul style="padding-left: 20px;">
                <li>📧 Email: <a href="mailto:support@verifyd.com">support@verifyd.com</a></li>
                <li>📚 Documentation: <a href="https://docs.verifyd.com">docs.verifyd.com</a></li>
                <li>💬 Discord: <a href="https://discord.gg/verifyd">discord.gg/verifyd</a></li>
            </ul>
        </div>
    </div>
</body>
</html>
  `;
}

function generateApiExplorerHTML(): string {
  return `
<!DOCTYPE html>
<html>
<head>
    <title>Verifyd API Explorer</title>
    <style>
        body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; }
        .header { background: #667eea; color: white; padding: 20px; border-radius: 8px; margin-bottom: 20px; }
        .explorer { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        .endpoint-card { border: 1px solid #ddd; margin: 10px 0; border-radius: 6px; overflow: hidden; }
        .endpoint-header { padding: 15px; background: #f8f9fa; cursor: pointer; }
        .endpoint-body { padding: 15px; display: none; }
        .method { padding: 4px 8px; border-radius: 4px; color: white; font-weight: bold; }
        .method.get { background: #007bff; }
        .method.post { background: #28a745; }
        textarea, input { width: 100%; padding: 8px; border: 1px solid #ddd; border-radius: 4px; }
        button { background: #667eea; color: white; padding: 10px 20px; border: none; border-radius: 4px; cursor: pointer; }
        .response { background: #f8f9fa; padding: 15px; border-radius: 4px; margin-top: 10px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔍 Verifyd API Explorer</h1>
            <p>Interactive API testing interface</p>
        </div>
        
        <div class="explorer">
            <div style="margin-bottom: 20px;">
                <label>API Key:</label>
                <input type="password" id="apiKey" placeholder="Enter your API key" style="margin-top: 5px;">
            </div>
            
            ${apiDocumentation.map((endpoint, index) => `
                <div class="endpoint-card">
                    <div class="endpoint-header" onclick="toggleEndpoint(${index})">
                        <span class="method ${endpoint.method.toLowerCase()}">${endpoint.method}</span>
                        <strong>${endpoint.path}</strong>
                        <span style="margin-left: 10px; color: #666;">${endpoint.description}</span>
                    </div>
                    <div class="endpoint-body" id="endpoint-${index}">
                        ${endpoint.requestBody ? `
                            <label>Request Body:</label>
                            <textarea id="body-${index}" rows="6">${JSON.stringify(endpoint.examples?.request || {}, null, 2)}</textarea>
                        ` : ''}
                        <button onclick="testEndpoint('${endpoint.method}', '${endpoint.path}', ${index})">
                            Test API Call
                        </button>
                        <div id="response-${index}" class="response" style="display: none;"></div>
                    </div>
                </div>
            `).join('')}
        </div>
    </div>

    <script>
        function toggleEndpoint(index) {
            const body = document.getElementById('endpoint-' + index);
            body.style.display = body.style.display === 'none' ? 'block' : 'none';
        }

        async function testEndpoint(method, path, index) {
            const apiKey = document.getElementById('apiKey').value;
            const bodyElement = document.getElementById('body-' + index);
            const responseElement = document.getElementById('response-' + index);
            
            if (!apiKey) {
                alert('Please enter your API key');
                return;
            }

            let body = null;
            if (bodyElement) {
                try {
                    body = JSON.parse(bodyElement.value);
                } catch (e) {
                    alert('Invalid JSON in request body');
                    return;
                }
            }

            try {
                const response = await fetch(path, {
                    method: method,
                    headers: {
                        'Authorization': 'Bearer ' + apiKey,
                        'Content-Type': 'application/json'
                    },
                    body: body ? JSON.stringify(body) : null
                });

                const result = await response.json();
                responseElement.innerHTML = '<strong>Status:</strong> ' + response.status + 
                    '<br><strong>Response:</strong><pre>' + JSON.stringify(result, null, 2) + '</pre>';
                responseElement.style.display = 'block';
            } catch (error) {
                responseElement.innerHTML = '<strong>Error:</strong> ' + error.message;
                responseElement.style.display = 'block';
            }
        }
    </script>
</body>
</html>
  `;
}
