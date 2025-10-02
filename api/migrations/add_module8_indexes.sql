-- Module 8 Performance Optimization Indexes
-- Add indexes to improve query performance for partner access and audit logs

-- Index for partner access queries (partnerId, revokedAt, consentedAt DESC)
-- This covers the most common queries: active consents, consent counts, and ordering
CREATE INDEX IF NOT EXISTS idx_partner_access_partner_revoked_consented 
ON partner_access ("partnerId", "revokedAt", "consentedAt" DESC);

-- Index for audit log metadata partnerId queries
-- Uses GIN index for efficient JSON path queries on metadata->partnerId
CREATE INDEX IF NOT EXISTS idx_audit_logs_metadata_partner_id 
ON audit_logs USING GIN ((metadata->'partnerId'));

-- Additional index for audit log action + time range queries
-- Useful for recent activity stats and audit trail queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created_at 
ON audit_logs (action, "createdAt" DESC);

-- Index for partner access by identity (for consent status checks)
CREATE INDEX IF NOT EXISTS idx_partner_access_identity_partner 
ON partner_access ("identityId", "partnerId");

-- Comment explaining the indexes
COMMENT ON INDEX idx_partner_access_partner_revoked_consented IS 
'Optimizes partner identity listing, active consent counts, and consent ordering queries';

COMMENT ON INDEX idx_audit_logs_metadata_partner_id IS 
'Optimizes JSON metadata queries for partner-specific audit log lookups';

COMMENT ON INDEX idx_audit_logs_action_created_at IS 
'Optimizes recent activity queries and audit trail filtering by action type';

COMMENT ON INDEX idx_partner_access_identity_partner IS 
'Optimizes consent status checks and identity-specific access validation';
