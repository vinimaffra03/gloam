import {
  bigint,
  customType,
  numeric,
  pgSchema,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer }>({
  dataType: () => 'bytea',
});

export const privateSchema = pgSchema('gloam_private');

export const organizations = privateSchema.table('organizations', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const organizationMembers = privateSchema.table('organization_members', {
  organizationId: uuid('organization_id').notNull(),
  userId: uuid('user_id').notNull(),
  role: text('role').notNull().default('operator'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const verificationRequests = privateSchema.table('verification_requests', {
  id: uuid('id').primaryKey(),
  organizationId: uuid('organization_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  credentialType: smallint('credential_type').notNull(),
  thresholdMinor: numeric('threshold_minor', { precision: 20, scale: 0 }).notNull(),
  requestScope: bytea('request_scope').notNull(),
  tokenHash: bytea('token_hash').notNull(),
  claimKey: bytea('claim_key'),
  providerId: numeric('provider_id', { precision: 5, scale: 0 }).notNull(),
  validUntil: numeric('valid_until', { precision: 20, scale: 0 }).notNull(),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
});

export const verificationResults = privateSchema.table('verification_results', {
  requestId: uuid('request_id').primaryKey(),
  organizationId: uuid('organization_id').notNull(),
  claimKey: bytea('claim_key').notNull(),
  thresholdMinor: numeric('threshold_minor', { precision: 20, scale: 0 }).notNull(),
  credentialType: smallint('credential_type').notNull(),
  providerId: numeric('provider_id', { precision: 5, scale: 0 }).notNull(),
  validUntil: numeric('valid_until', { precision: 20, scale: 0 }).notNull(),
  observedNetwork: text('observed_network').notNull(),
  observedContractAddress: text('observed_contract_address').notNull(),
  observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }).notNull().defaultNow(),
});

export const verificationEvents = privateSchema.table('verification_events', {
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  organizationId: uuid('organization_id').notNull(),
  requestId: uuid('request_id').notNull(),
  actorUserId: uuid('actor_user_id'),
  eventType: text('event_type').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const databaseSchema = {
  organizations,
  organizationMembers,
  verificationRequests,
  verificationResults,
  verificationEvents,
};
