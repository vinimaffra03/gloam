import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestError,
  TestResult,
} from '@playwright/test/reporter';
import { redactSensitiveText } from './helpers/privacy.js';

interface SafeTestResult {
  title: string;
  project: string;
  status: TestResult['status'];
  durationMs: number;
  errors: string[];
}

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const reportDirectory = join(root, 'e2e', '.artifacts', 'report');

function safeError(error: TestError): string {
  return redactSensitiveText(
    [error.message, error.value, error.stack, error.snippet].filter(Boolean).join('\n'),
  );
}

function projectName(test: TestCase): string {
  let suite = test.parent;
  while (suite) {
    const project = suite.project();
    if (project) return redactSensitiveText(project.name);
    suite = suite.parent;
  }
  return 'unknown';
}

export default class PrivacyReporter implements Reporter {
  private readonly tests: SafeTestResult[] = [];
  private readonly runErrors: string[] = [];
  private startedAt = new Date().toISOString();
  private total = 0;

  printsToStdio(): boolean {
    return true;
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.startedAt = new Date().toISOString();
    this.total = suite.allTests().length;
    rmSync(reportDirectory, { recursive: true, force: true });
    mkdirSync(reportDirectory, { recursive: true });
    process.stdout.write(`Running ${this.total} Playwright tests with ${config.workers} worker(s).\n`);
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const safe: SafeTestResult = {
      title: redactSensitiveText(test.titlePath().slice(1).join(' > ')),
      project: projectName(test),
      status: result.status,
      durationMs: result.duration,
      errors: result.errors.map(safeError),
    };
    this.tests.push(safe);

    const marker = result.status === test.expectedStatus ? 'PASS' : 'FAIL';
    process.stdout.write(`${marker} [${safe.project}] ${safe.title} (${safe.durationMs}ms)\n`);
    for (const error of safe.errors) process.stderr.write(`${error}\n`);
  }

  onError(error: TestError): void {
    const safe = safeError(error);
    this.runErrors.push(safe);
    process.stderr.write(`${safe}\n`);
  }

  onEnd(result: FullResult): void {
    const report = {
      schemaVersion: 1,
      privacy: 'sanitized; stdout, stderr, steps, attachments, headers, and storage omitted',
      startedAt: this.startedAt,
      durationMs: result.duration,
      status: result.status,
      total: this.total,
      tests: this.tests,
      errors: this.runErrors,
    };
    writeFileSync(join(reportDirectory, 'results.json'), `${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`Playwright finished ${result.status}; sanitized report written.\n`);
  }
}
