import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import assert from 'node:assert/strict';

const script = join(dirname(fileURLToPath(import.meta.url)), 'resolve-fallow-merge-base.sh');

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'fallow-merge-base-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Fallow fixture');
  git('config', 'user.email', 'fixture@example.test');
  writeFileSync(join(dir, 'source.js'), 'export const value = 1;\n');
  git('add', 'source.js');
  git('commit', '-qm', 'base');
  return { dir, git, base: git('rev-parse', 'HEAD') };
}

test('resolves exactly one full merge-base SHA', () => {
  const repo = fixture();
  try {
    writeFileSync(join(repo.dir, 'source.js'), 'export const value = 2;\n');
    repo.git('add', 'source.js');
    repo.git('commit', '-qm', 'head');
    const run = spawnSync('bash', [script, repo.base], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stdout.trim(), repo.base);
    assert.match(run.stdout.trim(), /^[0-9a-f]{40}$/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('rejects abbreviated, invalid, and unresolved base SHAs', () => {
  const repo = fixture();
  try {
    for (const candidate of [repo.base.slice(0, 7), 'z'.repeat(40), 'f'.repeat(40)]) {
      const run = spawnSync('bash', [script, candidate], { cwd: repo.dir, encoding: 'utf8' });
      assert.equal(run.status, 2);
      assert.match(run.stderr, /full 40-character PR base SHA|full PR base SHA to a commit/);
    }
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('rejects criss-cross histories with more than one merge base', () => {
  const repo = fixture();
  try {
    const base = repo.base;
    repo.git('checkout', '-qb', 'left', base);
    writeFileSync(join(repo.dir, 'left.js'), 'export const left = true;\n');
    repo.git('add', 'left.js');
    repo.git('commit', '-qm', 'left side');
    const left = repo.git('rev-parse', 'HEAD');

    repo.git('checkout', '-qb', 'right', base);
    writeFileSync(join(repo.dir, 'right.js'), 'export const right = true;\n');
    repo.git('add', 'right.js');
    repo.git('commit', '-qm', 'right side');
    const right = repo.git('rev-parse', 'HEAD');
    const tree = repo.git('rev-parse', left + '^{tree}');
    const first = repo.git('commit-tree', tree, '-p', left, '-p', right, '-m', 'first merge');
    const second = repo.git('commit-tree', tree, '-p', right, '-p', left, '-m', 'second merge');
    repo.git('checkout', '--detach', first);

    const run = spawnSync('bash', [script, second], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /exactly one unique PR merge base/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});
