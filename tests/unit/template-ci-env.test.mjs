import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * The template's CI `docker` job runs `docker compose -f compose.prod.yaml …`, and compose
 * interpolates the whole file before it does anything. Every `${VAR:?…}` in that file is a
 * variable compose refuses to start without, so the job has to set each one, or every step
 * fails before a single image is built. It did not, for five of them, and nothing noticed:
 * the job only runs on a generated project's own CI.
 *
 * Read with regular expressions, not a YAML parser (ADR-0002): only the `docker` job's
 * `env:` block is read, as indented `KEY: value` lines.
 */

const templateFile = (relative) =>
  readFile(fileURLToPath(new URL(`../../template/${relative}`, import.meta.url)), 'utf8');

function requiredByCompose(compose) {
  return new Set([...compose.matchAll(/\$\{([A-Z0-9_]+):\?/g)].map((match) => match[1]));
}

function dockerJobEnv(workflow) {
  const job = /^ {2}docker:\n([\s\S]*?)(?=^ {2}\S|(?![\s\S]))/m.exec(workflow);
  assert.ok(job, 'the template CI has a `docker` job');
  const env = /^ {4}env:\n((?: {6}.*\n|\s*\n)*)/m.exec(job[1]);
  assert.ok(env, 'the `docker` job has an `env:` block');
  return new Set([...env[1].matchAll(/^ {6}([A-Z0-9_]+):/gm)].map((match) => match[1]));
}

test('the template CI docker job sets every variable compose.prod.yaml requires', async () => {
  const required = requiredByCompose(await templateFile('compose.prod.yaml'));
  const provided = dockerJobEnv(await templateFile('.github/workflows/ci.yml'));

  assert.ok(required.size > 0, 'compose.prod.yaml requires at least one variable');
  const missing = [...required].filter((name) => !provided.has(name)).sort();
  assert.deepEqual(missing, []);
});
