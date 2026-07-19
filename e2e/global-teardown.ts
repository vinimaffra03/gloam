import { cleanupSensitiveArtifacts } from './helpers/privacy.js';

export default async function globalTeardown(): Promise<void> {
  await cleanupSensitiveArtifacts();
}
