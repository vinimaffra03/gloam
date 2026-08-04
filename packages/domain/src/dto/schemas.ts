import { z } from 'zod';
import { CredentialType } from '../value-objects/CredentialType.js';

/**
 * Shared wire contracts. Bigints and Compact fields travel as decimal strings
 * because they can exceed Number.MAX_SAFE_INTEGER.
 */
const decimalBigintString = z
  .string()
  .regex(/^\d+$/, 'must be a non-negative decimal integer string');

const UINT64_MAX = (1n << 64n) - 1n;
const uint64DecimalString = decimalBigintString
  .max(20, 'must fit in Uint<64>')
  .refine((value) => BigInt(value) <= UINT64_MAX, 'must fit in Uint<64>');

const positiveUint64DecimalString = uint64DecimalString.refine(
  (value) => BigInt(value) > 0n,
  'must be greater than zero',
);

const hex32String = z
  .string()
  .regex(/^(?:0x)?[0-9a-fA-F]{64}$/, 'must be exactly 32 bytes encoded as hex')
  .transform((value) => value.toLowerCase().replace(/^0x/, ''));

export const credentialTypeSchema = z.literal(CredentialType.MONTHLY_INCOME_BRL);

export const jubjubPointSchema = z
  .object({
    x: decimalBigintString,
    y: decimalBigintString,
  })
  .strict();
export type JubjubPointDTO = z.infer<typeof jubjubPointSchema>;

// POST /attest - issuer signs income + request-scoped metadata.
export const issueAttestationRequestSchema = z
  .object({
    incomeMinor: uint64DecimalString,
    claimKey: hex32String,
    credentialType: credentialTypeSchema,
    validUntil: uint64DecimalString,
    providerId: z.number().int().min(0).max(65535).optional(),
  })
  .strict();
export type IssueAttestationRequest = z.infer<typeof issueAttestationRequestSchema>;

export const attestationResponseSchema = z
  .object({
    providerId: z.number().int().min(0).max(65535),
    incomeMinor: uint64DecimalString,
    claimKey: hex32String,
    credentialType: credentialTypeSchema,
    validUntil: uint64DecimalString,
    signature: z
      .object({
        announcement: jubjubPointSchema,
        response: decimalBigintString,
      })
      .strict(),
  })
  .strict();
export type AttestationResponse = z.infer<typeof attestationResponseSchema>;

// GET /issuer/public-key
export const issuerPublicKeySchema = z
  .object({
    providerId: z.number().int().min(0).max(65535),
    pk: jubjubPointSchema,
  })
  .strict();
export type IssuerPublicKeyDTO = z.infer<typeof issuerPublicKeySchema>;

// Verifier-facing claim. Strictness makes accidental private fields fail closed.
export const publicIncomeClaimSchema = z
  .object({
    claimKey: hex32String,
    thresholdMinor: uint64DecimalString,
    credentialType: credentialTypeSchema,
    validUntil: uint64DecimalString,
    providerId: z.number().int().min(0).max(65535),
  })
  .strict();
export type PublicIncomeClaim = z.infer<typeof publicIncomeClaimSchema>;

export const provenClaimViewSchema = publicIncomeClaimSchema;
export type ProvenClaimView = PublicIncomeClaim;

export const verificationStatusSchema = z.enum(['pending', 'verified', 'expired', 'revoked']);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;

const verificationRequestFields = {
  id: z.string().uuid(),
  status: verificationStatusSchema,
  credentialType: credentialTypeSchema,
  thresholdMinor: positiveUint64DecimalString,
  requestScope: hex32String,
  providerId: z.number().int().min(0).max(65535),
  validUntil: positiveUint64DecimalString,
  claimKey: hex32String.nullable(),
};

export const verificationRequestSchema = z
  .object({
    ...verificationRequestFields,
    verifiedAt: z.string().datetime({ offset: true }).nullable(),
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();
export type VerificationRequestDTO = z.infer<typeof verificationRequestSchema>;

export const createVerificationRequestRequestSchema = z
  .object({ thresholdMinor: positiveUint64DecimalString })
  .strict();
export type CreateVerificationRequestRequest = z.infer<
  typeof createVerificationRequestRequestSchema
>;

export const createVerificationRequestResponseSchema = z
  .object({
    request: verificationRequestSchema,
    holderUrl: z.string().url(),
  })
  .strict();
export type CreateVerificationRequestResponse = z.infer<
  typeof createVerificationRequestResponseSchema
>;

export const publicVerificationRequestSchema = z.object(verificationRequestFields).strict();
export type PublicVerificationRequestDTO = z.infer<typeof publicVerificationRequestSchema>;

export const sandboxAttestationRequestSchema = z.object({ claimKey: hex32String }).strict();
export type SandboxAttestationRequest = z.infer<typeof sandboxAttestationRequestSchema>;

export const completeVerificationResponseSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('pending'), retryAfterMs: z.literal(2000) }).strict(),
  z
    .object({
      outcome: z.literal('verified'),
      verifiedAt: z.string().datetime({ offset: true }),
    })
    .strict(),
]);
export type CompleteVerificationResponse = z.infer<typeof completeVerificationResponseSchema>;

export const completeVerificationRequestSchema = z.preprocess(
  (input) => input === undefined ? {} : input,
  z.object({}).strict(),
);
export type CompleteVerificationRequest = z.infer<typeof completeVerificationRequestSchema>;

export const meResponseSchema = z
  .object({
    user: z
      .object({
        id: z.string().uuid(),
        email: z.string().email().nullable(),
      })
      .strict(),
    organization: z
      .object({
        id: z.string().uuid(),
        name: z.string().trim().min(1),
        role: z.literal('operator'),
      })
      .strict(),
  })
  .strict();
export type MeResponse = z.infer<typeof meResponseSchema>;

export const apiErrorSchema = z
  .object({
    code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    message: z.string().min(1),
  })
  .strict();
export type ApiError = z.infer<typeof apiErrorSchema>;
