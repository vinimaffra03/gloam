import { sandboxAttestationRequestSchema } from '@gloam/domain';
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ZodValidationPipe } from '../shared/pipes/zod-validation.pipe.js';
import { InvalidHolderTokenError } from '../modules/verification/application/errors.js';
import { parseHolderAuthorization } from '../modules/verification/presentation/http/holder-authorization.js';

const TOKEN = Buffer.from(new Uint8Array(32).fill(0x55)).toString('base64url');
const CLAIM_KEY = '66'.repeat(32);

describe('HTTP boundary contracts', () => {
  it('accepts only the exact Holder authorization scheme', () => {
    expect(parseHolderAuthorization(`Holder ${TOKEN}`)).toBe(TOKEN);
    for (const value of [undefined, `Bearer ${TOKEN}`, `holder ${TOKEN}`, `Holder  ${TOKEN}`]) {
      expect(() => parseHolderAuthorization(value)).toThrow(InvalidHolderTokenError);
    }
  });

  it('returns a controlled validation envelope for private input attempts', () => {
    const pipe = new ZodValidationPipe(sandboxAttestationRequestSchema);
    try {
      pipe.transform({ claimKey: CLAIM_KEY, incomeMinor: '850000' });
      throw new Error('Expected validation to fail.');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        code: 'VALIDATION_ERROR',
      });
    }
  });
});
