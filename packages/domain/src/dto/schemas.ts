import { z } from 'zod';

/**
 * Wire contracts shared by apps/api (Nest) and apps/web (Next). bigints /
 * Field elements travel as decimal strings (they exceed Number.MAX_SAFE_INTEGER).
 * These schemas are the single source of truth for request/response validation.
 */

const decimalBigintString = z
  .string()
  .regex(/^\d+$/, 'must be a non-negative decimal integer string');

export const jubjubPointSchema = z.object({
  x: decimalBigintString,
  y: decimalBigintString,
});
export type JubjubPointDTO = z.infer<typeof jubjubPointSchema>;

// POST /attest — issuer signs [income, holderKeyHash].
export const issueAttestationRequestSchema = z.object({
  income: decimalBigintString,
  holderKeyHash: decimalBigintString,
  providerId: z.number().int().min(0).max(65535).optional(),
});
export type IssueAttestationRequest = z.infer<typeof issueAttestationRequestSchema>;

export const attestationResponseSchema = z.object({
  providerId: z.number().int(),
  signature: z.object({
    announcement: jubjubPointSchema,
    response: decimalBigintString,
  }),
});
export type AttestationResponse = z.infer<typeof attestationResponseSchema>;

// GET /issuer/public-key
export const issuerPublicKeySchema = z.object({
  providerId: z.number().int(),
  pk: jubjubPointSchema,
});
export type IssuerPublicKeyDTO = z.infer<typeof issuerPublicKeySchema>;

// Verifier-facing view of a proven claim (threshold only; never the value).
export const provenClaimViewSchema = z.object({
  holderRef: z.string(),
  credentialType: z.number().int(),
  threshold: decimalBigintString.nullable(),
});
export type ProvenClaimView = z.infer<typeof provenClaimViewSchema>;
