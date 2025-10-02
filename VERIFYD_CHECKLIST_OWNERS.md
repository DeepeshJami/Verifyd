`# Verifyd — Module-by-Module Implementation Checklist (Owners + Cross-Refs)

This is the same gold-standard checklist, now with **Owner** fields and **cross-references** into your roadmap file `verifyd_roadmap_v2.txt`. Feel free to replace `@you` with teammates.

> Tip: Add this file to your repo root as `VERIFYD_CHECKLIST.md` and keep it as your working plan.

---

## 0) Repo & Hygiene (Day 0)

**Owner:** @you  
**Goal:** Clean, repeatable project skeleton.  
**Roadmap cross-ref:** (General foundations)

**Prereqs:** Node 18+, Docker, Git.

**Do this**

- Create monorepo folders: `api/`, `web/`, `sdk/`, `docs/`, `infrastructure/`.
- Add `.editorconfig`, `.nvmrc`, `.gitignore`, `README.md`.
- Configure lint/format: `eslint`, `prettier`. Add pre-commit hooks (`husky`, `lint-staged`).
- Add `pnpm` (or npm/yarn) workspaces with shared TS config.
- Create `CODEOWNERS`, PR template, and basic CI (lint+build).

**Tests**

- Lint and type-check pass in CI.

**Done when**

- Fresh clone → `pnpm i && pnpm -w run build` succeeds.

---

## 1) Infrastructure: Local Dev (Postgres + Redis)

**Owner:** @you  
**Goal:** Local services for DB + sessions.  
**Roadmap cross-ref:** See **INFRA: docker-compose (Postgres + Redis)**

**Prereqs:** Docker running.

**Do this**

- Add `infrastructure/docker-compose.yml` with Postgres 16 + Redis 7.
- Create `api/.env` (use `.env.example` below) with:  
  `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `WEBHOOK_SECRET`, `BCRYPT_ROUNDS`, `WEB_DOMAIN`, `API_DOMAIN`.
- Add `api/src/utils/redis.ts` client.
- **Create `.env.example`** with all required keys and safe defaults (included in this repo).

**Tests**

- `docker compose up -d` brings both services up.
- `redis-cli PING` → `PONG`, `psql` connects to DB.

**Done when**

- `api` can connect to both Postgres and Redis locally.

---

## 2) Database & Prisma

**Owner:** @you  
**Goal:** Define schema and generate client.  
**Roadmap cross-ref:** See **PRISMA SCHEMA (Partner keys hashed; new columns)**

**Prereqs:** Module 1 env vars.

**Do this**

- Implement `api/prisma/schema.prisma` (`Identity`, `Address`, `Partner` with `apiKeyPrefix`/`apiKeyHash`, `PartnerAccess`, `Verification`, `WebhookLog`, `AuditLog`, `ProofPack`).
- Run `pnpm -w prisma migrate dev && pnpm -w prisma generate`.

**Tests**

- Seed script can create/destroy records.
- Unique constraints (e.g., `apiKeyPrefix`) work.

**Done when**

- Migrations and client generation succeed cleanly.

---

## 3) API Skeleton (Express)

**Owner:** @you  
**Goal:** Secure, typed API service online.  
**Roadmap cross-ref:** See **ENV VARS**, **REDIS CLIENT**

**Prereqs:** 0–2 done.

**Do this**

- `api/src/index.ts`: `helmet`, CORS (`origin: WEB_DOMAIN`), JSON body, routes for `/identity`, `/partner`, `/consent`, `/health`, `/status`.
- Export `app` for tests; boot server with `initCronJobs()`.

**Tests**

- `GET /health` → `{status: "ok"}`.
- Supertest can call routes in CI.

**Done when**

- Service boots locally; health endpoint is green.

---

## 4) Auth & Security Baselines

**Owner:** @you  
**Goal:** AuthN/AuthZ helpers; partner key flow.  
**Roadmap cross-ref:** See **PARTNER SERVICE — Key Generation**, **AUTH MIDDLEWARE — Partner Auth**

**Prereqs:** 2–3 done.

**Do this**

- `api/src/utils/auth.ts`: JWT helpers.
- `api/src/middleware/auth.ts`:
  - `authenticateUser`: validates Bearer token and loads Identity.
  - `authenticatePartner`: **prefix lookup + bcrypt.compare** on presented API key.
- `PartnerService.create()` returns plaintext key **once**, stores prefix/hash; implement `rotateKey()`, `getByPrefix()`.

**Tests**

- Valid key passes; mutated key fails.
- Rotation: old key rejected, new key accepted.

**Done when**

- No raw API keys stored; partner auth is hash-based.

---

## 5) Identity Management (CRUD + Current Snapshot)

**Owner:** @you  
**Goal:** Create/read/update identity data with version bump.  
**Roadmap cross-ref:** See **CONSENT SERVICE**, **IDENTITY DATA MODEL — V2 NOTE**

**Prereqs:** 3–4 done.

**Do this**

- `IdentityService.create()` saves v1 data.
- `IdentityService.getCurrent()` returns Identity + latest `Address` + recent `Verification`s.
- `IdentityService.getHistory()` returns address versions and update logs.

**Tests**

- Create identity; get current; history shows creation.
- Update phone/address; version increments to v2.

**Done when**

- Updates persist with versioning.

---

## 6) Versioning, Effective Dates, Scheduled Apply

**Owner:** @you  
**Goal:** Support future-dated changes and apply later.  
**Roadmap cross-ref:** See **CRON/RETRY DOC NOTE**

**Prereqs:** 5 done.

**Do this**

- `IdentityService.update()` supports `pendingChanges` vs immediate apply.
- `VersionService.processPendingChanges()` applies matured changes.
- Cron every 5m in `initCronJobs()`.

**Tests**

- Future `effectiveAt` → `scheduled`.
- Cron applies; version increases.

**Done when**

- Pending → applied at correct time.

---

## 7) Proof Pack v0 & Verification Tiers v0

**Owner:** @you  
**Goal:** Portable evidence for partners to trust updates.  
**Roadmap cross-ref:** See **CONSENT SERVICE**, **IDENTITY DATA MODEL — V2 NOTE**

**Prereqs:** 6 done.

**Do this**

- `createProofPack()` produces signed manifest (HMAC) per version.
- Seed `Verification` with `type: 'self'`; integrate USPS later.

**Tests**

- ProofPack exists for each `address.changed`.
- Signature recomputes deterministically.

**Done when**

- Partners can store/inspect proof manifests.

---

## 8) Partner Management & Pull API

**Owner:** @you  
**Goal:** Partners can get identity data (if consented).  
**Roadmap cross-ref:** See **PARTNER SERVICE**, **AUTH MIDDLEWARE**

**Prereqs:** 4–5 done.

**Do this**

- `PartnerService.getStats()` for dashboard basics.
- `PartnerAccessService.getIdentityData()` enforces consent & scopes; logs audit.
- Routes: `/partner/info`, `/partner/identities/:identityId`, `/partner/webhook`.

**Tests**

- No consent → 403.
- With consent → scoped fields OK.
- Audit written on pulls.

**Done when**

- Partners can pull latest on demand.

---

## 9) Consent Flow (OAuth-like, Passkey UX later)

**Owner:** @you  
**Goal:** SDK-initiated consent, user approves/denies, revocation.  
**Roadmap cross-ref:** See **CONSENT SERVICE — Redis-backed Sessions (TTL)**

**Prereqs:** 8 done.

**Do this**

- `ConsentService.initiate/approve/deny/revoke` using Redis TTL sessions.
- Routes: `/consent/initiate` (partner), `/consent/approve|deny|revoke` (user).

**Tests**

- Initiate → session in Redis with TTL.
- Approve creates/updates access; deny doesn’t.
- Revoke blocks pulls.

**Done when**

- Consent lifecycle is resilient across restarts.

---

## 10) Webhook Delivery (Signed + Reliable)

**Owner:** @you  
**Goal:** Push updates: signed, replay-safe, with retries & DLQ.  
**Roadmap cross-ref:** See **WEBHOOK SIGNATURE**, **CRON/RETRY DOC NOTE**

**Prereqs:** 6–9 done.

**Do this**

- `WebhookService.sign()` (HMAC of `ts + "." + rawBody`) with per-partner secret derivation.
- `dispatch()` sets headers `x-vfy-signature`, `x-vfy-timestamp`, `x-vfy-event-id` and logs attempts.
- `retryFailed()` with exponential backoff; DLQ after N attempts.
- `replay(eventId, partnerId)` endpoint for dashboard tooling.
- Emit events from `IdentityService.update()`.

**Tests**

- 2xx → success logged.
- 5xx → retries then DLQ.
- Replay works.

**Done when**

- Partners verify HMAC; retries/DLQ are observable.

---

## 11) Worker/Cron Services

**Owner:** @you  
**Goal:** Isolate scheduled work from API process.  
**Roadmap cross-ref:** See **CRON/RETRY DOC NOTE**

**Prereqs:** 6 & 10 done.

**Do this**

- Separate `worker.ts` (or `cron.ts`):
  - 5m: `processPendingChanges()`
  - 15m: `retryFailed()`
- Deploy as separate process/service.

**Tests**

- Kill API → worker continues.
- Logs show periodic work.

**Done when**

- Background tasks are independent.

---

## 12) SDK & Partner DX

**Owner:** @you  
**Goal:** Make integration truly “one day.”  
**Roadmap cross-ref:** See **TESTS — Minimal updates** (DX posture)

**Prereqs:** 8–10 done.

**Do this**

- JS “Connect” snippet + backend call to `/consent/initiate`.
- Server examples for webhook verify + Pull API.
- Postman/OpenAPI 3.1 with examples.
- Docs: Quickstart, Webhook Verify, Pull API, Consent lifecycle, Error codes, Rate limits.

**Tests**

- Blank repo can integrate < 1 day.
- Demo harness validates signatures + diffs.

**Done when**

- External engineer integrates unaided.

---

## 13) Observability & Ops

**Owner:** @you  
**Goal:** Visibility, alerts, and recovery.  
**Roadmap cross-ref:** See **ENV VARS**, **CRON/RETRY DOC NOTE**

**Prereqs:** 3, 10, 11 done.

**Do this**

- `/status`: DB ping, Redis ping, build SHA, uptime.
- Structured logs (request IDs), uptime probes, alerts.
- WebhookLog dashboards: success/failure/DLQ by partner.

**Tests**

- Partner outage → alerts; DLQ measurable.
- `/status` degrades if dependencies fail.

**Done when**

- You can detect, diagnose, and replay quickly.

---

## 14) Security Hardening

**Owner:** @you  
**Goal:** Prepare for partner reviews.  
**Roadmap cross-ref:** See **AUTH MIDDLEWARE**, **PARTNER SERVICE**

**Prereqs:** 3–13 done.

**Do this**

- Secret management and rotation.
- Rate limits per partner; optional IP allowlist.
- Data retention policy; PII minimization in logs.
- Complete audit trail: actor + request ID per write/read.
- `helmet` CSP, HSTS; strict cookies in web.
- Internal security review checklist.

**Tests**

- Old rotated key fails.
- Post-revoke pulls return 403 and audit.

**Done when**

- Review checklist mostly green.

---

## 15) Deployment (Vercel + Railway OR AWS)

**Owner:** @you  
**Goal:** Public, stable, monitored.  
**Roadmap cross-ref:** See **INFRA**, **CRON/RETRY DOC NOTE**

**Prereqs:** 1–14 done or staged.

**Do this**

- Web on Vercel (`NEXT_PUBLIC_API_URL`).
- API on Railway/AWS with **raw-body** webhook route.
- Managed Redis/Postgres with backups.
- Worker as separate service.
- DNS: `app.verifyd.com` → Vercel, `api.verifyd.com` → API.
- Add uptime monitors.

**Tests**

- Consent → approve → webhook → pull → audit (end-to-end).
- Partner 5xx → retries → replay OK.

**Done when**

- Live demo works and metrics are captured.

---

## 16) Partner Test Harness (Sales/DevRel tool)

**Owner:** @you  
**Goal:** Show integration without a real partner.  
**Roadmap cross-ref:** See **WEBHOOK SIGNATURE**, **TESTS**

**Prereqs:** 8–12 done.

**Do this**

- Next.js + tiny Node server:
  - “Connect with Verifyd” → consent flow.
  - Webhook endpoint (raw-body + HMAC verify).
  - Diff viewer; apply/ignore.
  - Chaos toggles: duplicate, delayed 5xx, skew.
- Open source it.

**Tests**

- Chaos scenarios behave as documented.
- Idempotent application of updates.

**Done when**

- Harness doubles as integration lab + sales demo.

---

## 17) Go/No-Go Acceptance (Binary)

**Owner:** @you  
**Goal:** Objective launch bar.  
**Roadmap cross-ref:** See **TESTS — Minimal updates**

**Do this**

- ✅ Webhooks signed, replay-safe, idempotent; ≥99.9% P95 < 5 minutes.
- ✅ Pull API supports `ETag`/`If-None-Match`.
- ✅ Consent revoke stops events ≤60s; pulls return 403.
- ✅ Proof Pack per `address.changed`; hashes recompute.
- ✅ “One-day integration” validated by fresh repo.

**Done when**

- All the above are green in staging and documented.

---

### Bonus: Common Pitfalls & Fixes

- **Webhooks failing on Vercel functions** → move to containerized API with raw-body.
- **Lost consent sessions** → ensure Redis session TTL (not in-memory).
- **Leaky logs with PII** → whitelist fields; hash values where possible.
- **Clock skew → signature fails** → allow ±5 minutes and document it.
