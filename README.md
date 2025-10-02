# Verifyd

**Identity verification & management platform** - A trusted intermediary for secure, consent-based identity data sharing between users and partners.

## 🚀 Quick Start

```bash
# Install dependencies
pnpm install

# Start local infrastructure
docker compose -f infrastructure/docker-compose.yml up -d

# Setup database
cd api && pnpm prisma migrate dev && pnpm prisma generate

# Start development servers
pnpm -w run dev
```

## 📁 Project Structure

```
├── api/           # Express.js API server
├── web/           # Next.js user interface
├── sdk/           # Partner integration SDK
├── docs/          # Documentation
└── infrastructure/ # Docker, deployment configs
```

## 🔧 Development

- **Node.js**: 18.19+ (see `.nvmrc`)
- **Package Manager**: pnpm workspaces
- **Database**: PostgreSQL 16 + Redis 7
- **Type Safety**: TypeScript throughout

## 📋 Implementation Progress

See `VERIFYD_CHECKLIST_OWNERS.md` for detailed module-by-module progress.

## 🛡️ Security

- API keys hashed at rest with bcrypt
- HMAC-signed webhooks with replay protection
- Consent-based data access with audit trails
- Redis-backed sessions with TTL

## 🤝 Contributing

1. Follow the implementation checklist
2. Ensure lint/format passes: `pnpm -w run lint`
3. All tests pass: `pnpm -w run test`
4. Build succeeds: `pnpm -w run build`

## 📄 License

MIT - See LICENSE file for details.
