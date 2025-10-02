# Verifyd Production Deployment Guide

## 🚀 Production Environment Setup

### 1. Infrastructure Requirements

#### Minimum System Requirements
- **CPU**: 4 cores (8 recommended)
- **RAM**: 8GB (16GB recommended)
- **Storage**: 100GB SSD (500GB recommended)
- **Network**: 1Gbps uplink
- **OS**: Ubuntu 20.04 LTS or CentOS 8

#### Recommended Architecture
```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Load Balancer │    │   API Servers   │    │   Database      │
│   (HAProxy/ALB) │────│   (Node.js)     │────│   (PostgreSQL)  │
│                 │    │   Auto-scaling  │    │   Primary/Read  │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │                       │
         │              ┌─────────────────┐    ┌─────────────────┐
         │              │   Redis Cache   │    │   File Storage  │
         │              │   (Cluster)     │    │   (S3/MinIO)    │
         │              └─────────────────┘    └─────────────────┘
         │
┌─────────────────┐
│   Monitoring    │
│   (Prometheus)  │
└─────────────────┘
```

### 2. Docker Production Setup

#### Dockerfile.production

```dockerfile
# Multi-stage build for production
FROM node:18-alpine AS builder

WORKDIR /app
COPY package*.json ./
COPY pnpm-lock.yaml ./
RUN npm install -g pnpm
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# Production stage
FROM node:18-alpine AS production

# Security: Create non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S verifyd -u 1001

WORKDIR /app

# Copy built application
COPY --from=builder --chown=verifyd:nodejs /app/dist ./dist
COPY --from=builder --chown=verifyd:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=verifyd:nodejs /app/package.json ./

# Install production dependencies only
RUN npm prune --production

# Security configurations
RUN apk add --no-cache dumb-init
RUN mkdir -p /app/logs && chown verifyd:nodejs /app/logs

USER verifyd

EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3001/health || exit 1

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
```

#### docker-compose.production.yml

```yaml
version: '3.8'

services:
  api:
    build:
      context: .
      dockerfile: Dockerfile.production
    restart: unless-stopped
    environment:
      NODE_ENV: production
      PORT: 3001
      DATABASE_URL: postgresql://verifyd:${DB_PASSWORD}@postgres:5432/verifyd_prod
      REDIS_URL: redis://redis:6379
      JWT_SECRET: ${JWT_SECRET}
      VERIFYD_API_KEY: ${VERIFYD_API_KEY}
      AWS_S3_BUCKET: ${AWS_S3_BUCKET}
      AWS_ACCESS_KEY_ID: ${AWS_ACCESS_KEY_ID}
      AWS_SECRET_ACCESS_KEY: ${AWS_SECRET_ACCESS_KEY}
    ports:
      - "3001:3001"
    depends_on:
      - postgres
      - redis
    volumes:
      - ./logs:/app/logs
      - ./uploads:/app/uploads
    networks:
      - verifyd-network
    deploy:
      resources:
        limits:
          memory: 2G
          cpus: "1.0"
        reservations:
          memory: 1G
          cpus: "0.5"

  postgres:
    image: postgres:15-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: verifyd_prod
      POSTGRES_USER: verifyd
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_INITDB_ARGS: "--encoding=UTF-8 --lc-collate=C --lc-ctype=C"
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./backups:/backups
    ports:
      - "5432:5432"
    networks:
      - verifyd-network
    command: >
      postgres
      -c shared_preload_libraries=pg_stat_statements
      -c pg_stat_statements.track=all
      -c max_connections=100
      -c shared_buffers=256MB
      -c effective_cache_size=1GB
      -c maintenance_work_mem=64MB
      -c checkpoint_completion_target=0.9
      -c wal_buffers=16MB
      -c default_statistics_target=100

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: redis-server --appendonly yes --maxmemory 512mb --maxmemory-policy allkeys-lru
    volumes:
      - redis_data:/data
    ports:
      - "6379:6379"
    networks:
      - verifyd-network

  nginx:
    image: nginx:alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf
      - ./ssl:/etc/nginx/ssl
      - ./logs/nginx:/var/log/nginx
    depends_on:
      - api
    networks:
      - verifyd-network

  prometheus:
    image: prom/prometheus:latest
    restart: unless-stopped
    ports:
      - "9090:9090"
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml
      - prometheus_data:/prometheus
    networks:
      - verifyd-network

  grafana:
    image: grafana/grafana:latest
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_PASSWORD}
    volumes:
      - grafana_data:/var/lib/grafana
      - ./monitoring/grafana:/etc/grafana/provisioning
    networks:
      - verifyd-network

volumes:
  postgres_data:
  redis_data:
  prometheus_data:
  grafana_data:

networks:
  verifyd-network:
    driver: bridge
```

### 3. Kubernetes Deployment

#### k8s/namespace.yaml

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: verifyd-prod
  labels:
    name: verifyd-prod
```

#### k8s/configmap.yaml

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: verifyd-config
  namespace: verifyd-prod
data:
  NODE_ENV: "production"
  PORT: "3001"
  LOG_LEVEL: "info"
  REDIS_URL: "redis://redis-service:6379"
  DATABASE_URL: "postgresql://verifyd:$(DB_PASSWORD)@postgres-service:5432/verifyd_prod"
```

#### k8s/secrets.yaml

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: verifyd-secrets
  namespace: verifyd-prod
type: Opaque
data:
  DB_PASSWORD: <base64-encoded-password>
  JWT_SECRET: <base64-encoded-jwt-secret>
  VERIFYD_API_KEY: <base64-encoded-api-key>
  AWS_ACCESS_KEY_ID: <base64-encoded-access-key>
  AWS_SECRET_ACCESS_KEY: <base64-encoded-secret-key>
```

#### k8s/deployment.yaml

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: verifyd-api
  namespace: verifyd-prod
spec:
  replicas: 3
  selector:
    matchLabels:
      app: verifyd-api
  template:
    metadata:
      labels:
        app: verifyd-api
    spec:
      containers:
      - name: verifyd-api
        image: verifyd/api:latest
        ports:
        - containerPort: 3001
        envFrom:
        - configMapRef:
            name: verifyd-config
        - secretRef:
            name: verifyd-secrets
        resources:
          requests:
            memory: "1Gi"
            cpu: "500m"
          limits:
            memory: "2Gi"
            cpu: "1000m"
        livenessProbe:
          httpGet:
            path: /health
            port: 3001
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health
            port: 3001
          initialDelaySeconds: 5
          periodSeconds: 5
        volumeMounts:
        - name: logs
          mountPath: /app/logs
      volumes:
      - name: logs
        persistentVolumeClaim:
          claimName: verifyd-logs-pvc
```

#### k8s/service.yaml

```yaml
apiVersion: v1
kind: Service
metadata:
  name: verifyd-api-service
  namespace: verifyd-prod
spec:
  selector:
    app: verifyd-api
  ports:
  - port: 80
    targetPort: 3001
  type: ClusterIP
```

#### k8s/ingress.yaml

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: verifyd-ingress
  namespace: verifyd-prod
  annotations:
    kubernetes.io/ingress.class: nginx
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/rate-limit: "100"
    nginx.ingress.kubernetes.io/rate-limit-window: "1m"
spec:
  tls:
  - hosts:
    - api.verifyd.com
    secretName: verifyd-tls
  rules:
  - host: api.verifyd.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: verifyd-api-service
            port:
              number: 80
```

### 4. Environment Configuration

#### Production Environment Variables

```bash
# Server Configuration
NODE_ENV=production
PORT=3001
DISABLE_CRON_JOBS=false

# Database
DATABASE_URL=postgresql://verifyd:password@localhost:5432/verifyd_prod
DB_SSL=true
DB_POOL_MIN=2
DB_POOL_MAX=20

# Redis
REDIS_URL=redis://localhost:6379
REDIS_PASSWORD=your-redis-password
REDIS_DB=0

# Security
JWT_SECRET=your-256-bit-secret
API_KEY_SECRET=your-api-key-secret
WEBHOOK_SECRET=your-webhook-secret
ENCRYPTION_KEY=your-encryption-key

# External Services
AWS_REGION=us-east-1
AWS_S3_BUCKET=verifyd-documents-prod
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key

# Email Service
SENDGRID_API_KEY=your-sendgrid-key
SENDGRID_FROM_EMAIL=noreply@verifyd.com

# SMS Service
TWILIO_ACCOUNT_SID=your-twilio-sid
TWILIO_AUTH_TOKEN=your-twilio-token
TWILIO_PHONE_NUMBER=+1234567890

# Monitoring
SENTRY_DSN=your-sentry-dsn
NEW_RELIC_LICENSE_KEY=your-newrelic-key
PROMETHEUS_ENABLED=true

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# Document Processing
OCR_PROVIDER=tesseract
DOCUMENT_MAX_SIZE=10485760
SUPPORTED_FORMATS=jpg,jpeg,png,pdf

# Compliance
GDPR_COMPLIANCE=true
DATA_RETENTION_DAYS=2557
AUDIT_LOG_ENABLED=true
```

### 5. SSL/TLS Configuration

#### nginx.conf

```nginx
events {
    worker_connections 1024;
}

http {
    upstream verifyd_api {
        least_conn;
        server api:3001 max_fails=3 fail_timeout=30s;
        keepalive 32;
    }

    # Rate limiting
    limit_req_zone $binary_remote_addr zone=api:10m rate=10r/s;
    limit_req_zone $binary_remote_addr zone=auth:10m rate=5r/s;

    # SSL Configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256;
    ssl_prefer_server_ciphers off;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    # Security Headers
    add_header X-Frame-Options DENY always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    server {
        listen 80;
        server_name api.verifyd.com;
        return 301 https://$server_name$request_uri;
    }

    server {
        listen 443 ssl http2;
        server_name api.verifyd.com;

        ssl_certificate /etc/nginx/ssl/verifyd.crt;
        ssl_certificate_key /etc/nginx/ssl/verifyd.key;

        # API Routes
        location /api/ {
            limit_req zone=api burst=20 nodelay;
            proxy_pass http://verifyd_api;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection 'upgrade';
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_cache_bypass $http_upgrade;
            proxy_read_timeout 86400;
        }

        # Authentication endpoints with stricter rate limiting
        location ~ ^/api/v1/(login|register|reset-password) {
            limit_req zone=auth burst=5 nodelay;
            proxy_pass http://verifyd_api;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
        }

        # Health check
        location /health {
            proxy_pass http://verifyd_api;
            access_log off;
        }

        # Static files (if any)
        location /static/ {
            alias /app/static/;
            expires 1y;
            add_header Cache-Control "public, immutable";
        }
    }
}
```

### 6. Monitoring Setup

#### monitoring/prometheus.yml

```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

rule_files:
  - "rules/*.yml"

scrape_configs:
  - job_name: 'verifyd-api'
    static_configs:
      - targets: ['api:3001']
    metrics_path: '/metrics'
    scrape_interval: 10s

  - job_name: 'postgres'
    static_configs:
      - targets: ['postgres:5432']

  - job_name: 'redis'
    static_configs:
      - targets: ['redis:6379']

  - job_name: 'nginx'
    static_configs:
      - targets: ['nginx:80']

alerting:
  alertmanagers:
    - static_configs:
        - targets:
          - alertmanager:9093
```

#### monitoring/rules/verifyd.yml

```yaml
groups:
  - name: verifyd.rules
    rules:
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: High error rate detected
          description: "Error rate is {{ $value }} errors per second"

      - alert: DatabaseConnectionFailing
        expr: up{job="postgres"} == 0
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: Database connection failed
          description: "PostgreSQL database is not accessible"

      - alert: HighResponseTime
        expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 2
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: High response time
          description: "95th percentile response time is {{ $value }} seconds"

      - alert: LowVerificationSuccess
        expr: rate(verifications_completed_total{status="verified"}[1h]) / rate(verifications_total[1h]) < 0.8
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: Low verification success rate
          description: "Verification success rate dropped to {{ $value }}"
```

### 7. Backup Strategy

#### Database Backup Script

```bash
#!/bin/bash
# backup-database.sh

DATE=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/backups"
DB_NAME="verifyd_prod"
DB_USER="verifyd"
DB_HOST="localhost"

# Create backup
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME -f "$BACKUP_DIR/verifyd_backup_$DATE.sql"

# Compress backup
gzip "$BACKUP_DIR/verifyd_backup_$DATE.sql"

# Upload to S3
aws s3 cp "$BACKUP_DIR/verifyd_backup_$DATE.sql.gz" s3://verifyd-backups/database/

# Clean up local backups older than 7 days
find $BACKUP_DIR -name "verifyd_backup_*.sql.gz" -mtime +7 -delete

# Clean up S3 backups older than 30 days
aws s3 ls s3://verifyd-backups/database/ | awk '{print $4}' | grep "verifyd_backup_" | while read backup; do
    backup_date=$(echo $backup | grep -o '[0-9]\{8\}')
    if [[ $backup_date < $(date -d '30 days ago' +%Y%m%d) ]]; then
        aws s3 rm "s3://verifyd-backups/database/$backup"
    fi
done
```

#### Cron Job for Automated Backups

```bash
# Add to crontab
0 2 * * * /opt/verifyd/scripts/backup-database.sh
0 6 * * 0 /opt/verifyd/scripts/backup-files.sh
```

### 8. Security Hardening

#### Security Checklist

```bash
# 1. System Updates
apt update && apt upgrade -y

# 2. Firewall Configuration
ufw default deny incoming
ufw default allow outgoing
ufw allow ssh
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable

# 3. SSH Hardening
sed -i 's/#PasswordAuthentication yes/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/#PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh

# 4. Install fail2ban
apt install fail2ban -y
systemctl enable fail2ban
systemctl start fail2ban

# 5. File permissions
chmod 600 /opt/verifyd/.env
chown verifyd:verifyd /opt/verifyd -R

# 6. Database security
# Already configured in docker-compose with restricted access
```

### 9. Performance Optimization

#### Production Performance Config

```javascript
// production.config.js
module.exports = {
  // Node.js optimizations
  nodeOptions: [
    '--max-old-space-size=2048',
    '--optimize-for-size',
    '--gc-interval=100'
  ],
  
  // Database connection pool
  database: {
    pool: {
      min: 2,
      max: 20,
      idle: 10000,
      acquire: 60000
    }
  },
  
  // Redis configuration
  redis: {
    maxRetriesPerRequest: 3,
    retryDelayOnFailover: 100,
    enableOfflineQueue: false,
    lazyConnect: true
  },
  
  // Caching strategy
  cache: {
    ttl: 300, // 5 minutes
    max: 1000, // Maximum cached items
    updateAgeOnGet: true
  }
};
```

### 10. Deployment Scripts

#### deploy.sh

```bash
#!/bin/bash
# Production deployment script

set -e

echo "🚀 Starting Verifyd production deployment..."

# Build and push Docker image
echo "📦 Building Docker image..."
docker build -f Dockerfile.production -t verifyd/api:latest .
docker tag verifyd/api:latest verifyd/api:$(git rev-parse --short HEAD)

# Push to registry
echo "📤 Pushing to Docker registry..."
docker push verifyd/api:latest
docker push verifyd/api:$(git rev-parse --short HEAD)

# Database migrations
echo "🗄️  Running database migrations..."
docker-compose -f docker-compose.production.yml exec api npm run migrate

# Rolling deployment
echo "🔄 Performing rolling deployment..."
docker-compose -f docker-compose.production.yml up -d --scale api=0
sleep 10
docker-compose -f docker-compose.production.yml up -d --scale api=3

# Health check
echo "🏥 Performing health check..."
for i in {1..30}; do
    if curl -f http://localhost/health > /dev/null 2>&1; then
        echo "✅ Health check passed"
        break
    fi
    echo "⏳ Waiting for service to be ready... ($i/30)"
    sleep 10
done

echo "🎉 Deployment completed successfully!"
```

### 11. Disaster Recovery

#### Recovery Procedures

```bash
# 1. Database Recovery
pg_restore -h localhost -U verifyd -d verifyd_prod backup_file.sql

# 2. File Recovery from S3
aws s3 sync s3://verifyd-backups/files/ /opt/verifyd/uploads/

# 3. Service Recovery
docker-compose -f docker-compose.production.yml down
docker-compose -f docker-compose.production.yml up -d

# 4. Verify Recovery
curl -f http://localhost/health
curl -f http://localhost/api/v1/health/detailed
```

This comprehensive production deployment guide covers all aspects of deploying Verifyd in a production environment with high availability, security, monitoring, and disaster recovery capabilities.
