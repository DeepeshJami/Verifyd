# 🔐 Verifyd - Identity Verification Platform

**Production-ready identity verification platform with multi-tier verification system, document OCR, and comprehensive fraud detection.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue.svg)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-supported-blue.svg)](https://www.docker.com/)

## 🌟 **Key Features**

### **🎯 4-Tier Verification System**
- **Tier 1**: Basic account registration
- **Tier 2**: Email + Phone verification  
- **Tier 3**: Address verification with document upload
- **Tier 4**: Government ID verification with OCR

### **📄 Advanced Document Processing**
- **5 Document Types**: Driver's License, Passport, State ID, Utility Bills, Bank Statements
- **OCR Engine**: 85-95% accuracy with confidence scoring
- **Fraud Detection**: Real-time security assessment
- **Field Validation**: Identity matching and data verification

### **🌐 Complete API Ecosystem**
- **RESTful API**: OpenAPI 3.0 specification
- **Interactive Documentation**: Self-hosted at `/api/docs`
- **API Explorer**: Live testing interface
- **Multi-language SDKs**: JavaScript, Python, PHP, Ruby
- **Webhook System**: Real-time event notifications

### **🛡️ Enterprise Security**
- **Military-grade Encryption**: AES-256 for sensitive data
- **Rate Limiting**: Configurable per-partner limits
- **Audit Logging**: Complete activity tracking
- **GDPR Compliance**: Data protection and privacy controls
- **Security Monitoring**: Real-time threat detection

## 🚀 **Quick Start**

### **Prerequisites**
- Node.js 18+ and pnpm
- PostgreSQL 14+
- Redis 6+
- Docker (optional)

### **Installation**

```bash
# Clone the repository
git clone https://github.com/your-org/verifyd.git
cd verifyd

# Install dependencies
pnpm install

# Set up environment variables
cp api/.env.example api/.env
# Edit api/.env with your configuration

# Set up database
cd api
pnpm run db:migrate
pnpm run db:seed

# Start the development server
cd ..
pnpm run dev
```

### **Docker Setup**

```bash
# Start with Docker Compose
docker-compose up -d

# The API will be available at http://localhost:3001
# Documentation at http://localhost:3001/api/docs
```

## 📚 **API Documentation**

### **Interactive Documentation**
- **API Docs**: `http://localhost:3001/api/docs`
- **API Explorer**: `http://localhost:3001/api/explorer`
- **OpenAPI Spec**: `http://localhost:3001/api/docs.json`

### **Quick API Example**

```javascript
// Create an identity
const response = await fetch('http://localhost:3001/api/v1/identities', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    partnerId: 'your-partner-id',
    metadata: { userId: 'user123' }
  })
});

const identity = await response.json();
console.log('Identity created:', identity.data.id);
```

## 🛠️ **Development**

### **Project Structure**

```
verifyd/
├── api/                    # Backend API server
│   ├── src/
│   │   ├── routes/        # API routes
│   │   ├── services/      # Business logic
│   │   ├── middleware/    # Express middleware
│   │   ├── utils/         # Utility functions
│   │   └── docs/          # API documentation
│   ├── prisma/            # Database schema and migrations
│   └── tests/             # Test files
├── web/                   # Frontend application
├── sdk/                   # SDK packages
├── docs/                  # Documentation
├── infrastructure/        # Deployment configs
└── scripts/              # Build and deployment scripts
```

### **Available Commands**

```bash
# Development
pnpm run dev              # Start development servers
pnpm run build            # Build for production
pnpm run test             # Run tests
pnpm run lint             # Lint code

# Database
pnpm run db:migrate       # Run database migrations
pnpm run db:seed          # Seed database with sample data
pnpm run db:studio        # Open Prisma Studio

# API specific
cd api
pnpm run dev              # Start API server only
pnpm run worker           # Start background worker
```

## 🏗️ **Production Deployment**

### **Environment Variables**

```bash
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/verifyd
REDIS_URL=redis://localhost:6379

# Security
JWT_SECRET=your-256-bit-secret
API_KEY_SECRET=your-api-key-secret

# External Services
AWS_S3_BUCKET=your-s3-bucket
SENDGRID_API_KEY=your-sendgrid-key
TWILIO_AUTH_TOKEN=your-twilio-token
```

### **Docker Production**

```bash
# Build production image
docker build -f Dockerfile.production -t verifyd/api:latest .

# Deploy with production compose
docker-compose -f docker-compose.production.yml up -d
```

### **Kubernetes**

```bash
# Deploy to Kubernetes
kubectl apply -f infrastructure/k8s/
```

## 🔧 **Configuration**

### **Verification Tiers**

The platform uses a progressive 4-tier verification system:

| Tier | Requirements | Use Cases |
|------|-------------|-----------|
| 1 | Basic registration | App access, content viewing |
| 2 | Email + Phone | E-commerce, basic transactions |
| 3 | Address verification | Financial services, lending |
| 4 | Government ID | Banking, crypto, high-value |

### **Document Types Supported**

- **Government IDs**: Driver's License, Passport, State ID
- **Address Proof**: Utility Bills, Bank Statements
- **Custom**: Additional document types via configuration

## 📊 **Monitoring & Analytics**

### **Health Endpoints**
- **Basic Health**: `GET /health`
- **Detailed Health**: `GET /api/v1/health/detailed`
- **Metrics**: `GET /metrics` (Prometheus format)

### **Analytics Dashboard**
- Verification success rates
- Fraud detection statistics
- Partner usage metrics
- Performance monitoring

## 🔐 **Security**

### **Authentication**
- JWT-based API authentication
- API key management for partners
- Role-based access control

### **Data Protection**
- AES-256 encryption for sensitive data
- PII data anonymization
- GDPR-compliant data handling
- Automatic data retention policies

### **Fraud Prevention**
- Real-time document fraud detection
- Behavioral analysis
- Risk scoring algorithms
- Manual review workflows

## 🌍 **SDKs & Integration**

### **Official SDKs**

```bash
# JavaScript/TypeScript
npm install @verifyd/sdk

# Python
pip install verifyd-python

# PHP
composer require verifyd/sdk

# Ruby
gem install verifyd-ruby
```

### **Integration Examples**

- [React Integration](docs/INTEGRATION_GUIDE.md#react-component-example)
- [Node.js Backend](docs/INTEGRATION_GUIDE.md#nodejs-express-middleware)
- [Python Django](docs/INTEGRATION_GUIDE.md#python-django-integration)
- [Mobile Apps](docs/SDK_DOCUMENTATION.md#mobile-sdk)

## 🤝 **Contributing**

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📖 **Documentation**

- **[Integration Guide](docs/INTEGRATION_GUIDE.md)** - Complete integration examples
- **[SDK Documentation](docs/SDK_DOCUMENTATION.md)** - SDK reference for all languages
- **[Production Deployment](docs/PRODUCTION_DEPLOYMENT.md)** - Infrastructure and deployment
- **[Development Docs](docs/development/)** - Development history and module reports

## 📞 **Support**

- **Documentation**: [Interactive API Docs](http://localhost:3001/api/docs)
- **Issues**: [GitHub Issues](https://github.com/your-org/verifyd/issues)
- **Email**: support@verifyd.com
- **Discord**: [Join our community](https://discord.gg/verifyd)

## 📄 **License**

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🎉 **Acknowledgments**

- Built with [Node.js](https://nodejs.org/) and [TypeScript](https://www.typescriptlang.org/)
- Database powered by [PostgreSQL](https://www.postgresql.org/) and [Prisma](https://www.prisma.io/)
- Document processing with [Tesseract OCR](https://github.com/tesseract-ocr/tesseract)
- Infrastructure ready for [Docker](https://www.docker.com/) and [Kubernetes](https://kubernetes.io/)

---

**Ready to verify identities at scale? Get started with Verifyd today!** 🚀
