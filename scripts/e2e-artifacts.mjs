import { rmSync } from 'node:fs';
import { join } from 'node:path';

export function cleanSensitiveE2eArtifacts(root) {
  rmSync(join(root, 'e2e', '.auth'), { recursive: true, force: true });
  rmSync(join(root, 'e2e', '.artifacts', 'test-results'), { recursive: true, force: true });
}
