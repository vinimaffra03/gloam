import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import test from 'node:test';
import { findFreePort, parseDotEnvText, redactSecrets } from './mvp-localnet-e2e.mjs';

test('redacts holder fragments and authorization headers from command output', () => {
  const token = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcDE';
  const output = redactSecrets(
    `holderUrl=http://127.0.0.1/prove/id#token=${token}\nAuthorization: Holder ${token}\n${token}`,
  );

  assert.equal(output.includes(token), false);
  assert.match(output, /#token=\[REDACTED\]/);
  assert.match(output, /Holder \[REDACTED\]/);
});

test('parses quoted local env values without evaluating them', () => {
  assert.deepEqual(parseDotEnvText('A=one\nB="two words"\n# C=ignored\nD=three=four\n'), {
    A: 'one',
    B: 'two words',
    D: 'three=four',
  });
});

test('allocates a port that can immediately be rebound by the harness', async () => {
  const port = await findFreePort();
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});
