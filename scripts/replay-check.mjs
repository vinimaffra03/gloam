import { isDeepStrictEqual } from 'node:util';
import { exactReplayAssertion, safeWitnessFailureOutput } from './witness-redaction.mjs';

export async function submitWithReplayCheck(submit, args, witnessEnv, options = {}) {
  if (typeof options.readState !== 'function') {
    throw new Error('Replay validation requires a typed ledger state reader.');
  }
  const output = submit(args, witnessEnv);
  const beforeState = await options.readState();
  let replayError;
  try {
    submit(args, witnessEnv);
  } catch (error) {
    const rawError = error instanceof Error ? error.message : String(error);
    replayError = exactReplayAssertion(rawError);
    if (!replayError) {
      throw new Error(
        `Replay submission failed for an unexpected reason: ${safeWitnessFailureOutput(rawError, '', witnessEnv)}`,
      );
    }
  }
  if (!replayError) {
    throw new Error('Replay submission unexpectedly succeeded for the exact same proof claim.');
  }

  const afterState = await options.readState();
  if (!isDeepStrictEqual(beforeState, afterState)) {
    throw new Error('Typed ledger state changed after the replay rejection.');
  }
  return { output, replayError, beforeState, afterState };
}
