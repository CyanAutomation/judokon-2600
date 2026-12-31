// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { artifactReport, classifyAudit, summarize } from './fallow-ci-report.mjs';

const base = 'a'.repeat(40);
const head = 'b'.repeat(40);
const capturedV3 = JSON.parse(readFileSync(new URL('./fixtures/fallow-v3-captured.json', import.meta.url), 'utf8'));
const capturedV4 = JSON.parse(readFileSync(new URL('./fixtures/fallow-v4-captured.json', import.meta.url), 'utf8'));
const capturedHead = report => report.head_sha.padEnd(40, '0');
const clone = value => JSON.parse(JSON.stringify(value));
const sample = verdict => {
  const report = clone(capturedV3);
  report.verdict = verdict;
  report.changed_files_count = 2;
  report.base_ref = base;
  report.head_sha = head.slice(0, 7);
  report.attribution = {
    gate: 'new-only',
    dead_code_introduced: 0, dead_code_inherited: 12,
    complexity_introduced: 0, complexity_inherited: 3,
    duplication_introduced: 0, duplication_inherited: 5,
    complexity_worsened: 1, diff_risk_introduced: 0,
  };
  report.gate_outcomes = { 'audit-verdict': { status: verdict, enforced: true } };
  report.dead_code.total_issues = 0;
  report.dead_code.summary.total_issues = 0;
  report.dead_code.unused_files = [];
  report.summary.dead_code_issues = 0;
  report.summary.dead_code_has_errors = false;
  report.complexity.findings = [];
  report.duplication.clone_groups = [];
  return report;
};

test('accepts captured real Fallow v3 and v4 audit reports', () => {
  const v3 = classifyAudit(capturedV3, 1, capturedV3.base_ref, capturedHead(capturedV3));
  assert.equal(v3.exit, 0);
  assert.equal(v3.report.version, '3.59.1');
  assert.equal(v3.report.verdict, 'fail');

  const v4 = classifyAudit(capturedV4, 1, capturedV4.base_ref, capturedHead(capturedV4));
  assert.equal(v4.exit, 1);
  assert.equal(v4.report.version, '4.0.1');
  assert.equal(v4.report.verdict, 'fail');
});

test('reports measured zero counts and marks v3-only unmeasured categories', () => {
  const v3 = classifyAudit(capturedV3, 1, capturedV3.base_ref, capturedHead(capturedV3));
  const v4 = classifyAudit(capturedV4, 1, capturedV4.base_ref, capturedHead(capturedV4));
  const v3Summary = summarize(v3);
  const v4Summary = summarize(v4);
  assert.match(v3Summary, /Invalid suppression markers \| Not reported \| Not reported/);
  assert.match(v3Summary, /Invalid threshold overrides \| Not reported \| Not reported/);
  assert.match(v4Summary, /Invalid suppression markers \| 0 \| 0/);
  assert.match(v4Summary, /Invalid threshold overrides \| 0 \| 0/);
});

test('requires explicit v4 counts for invalid suppression and threshold categories', () => {
  const report = clone(capturedV4);
  delete report.attribution.invalid_suppression_marker_introduced;
  assert.equal(classifyAudit(report, 1, report.base_ref, capturedHead(report)).exit, 2);
});

test('projects genuine v4 findings into the bounded artifact', () => {
  const result = classifyAudit(capturedV4, 1, capturedV4.base_ref, capturedHead(capturedV4));
  const artifact = artifactReport(result, capturedV4.base_ref, capturedHead(capturedV4));
  assert.equal(artifact.fallow_version, '4.0.1');
  assert.ok(artifact.findings.some(finding => finding.kind === 'dead_code' && finding.path === 'src/orphan.js'));
  assert.doesNotMatch(JSON.stringify(artifact), /Delete this file|Fallow fixture/);
});

test('projects introduced and worsened v4 health and duplication finding identities', () => {
  const report = clone(capturedV4);
  report.health.findings = [
    { introduced: true, name: 'newFunction', location: { path: 'src/new.js', line: 8 } },
    { attribution: 'worsened', details: { name: 'changedFunction', path: 'src/changed.js', line: 12 } },
    { introduced: false, attribution: 'inherited', name: 'oldFunction', path: 'src/old.js', line: 2 },
  ];
  report.health.summary.total_findings = 3;
  report.health.summary.by_rule = { 'high-cyclomatic-complexity': 3 };
  report.duplication.findings = [
    { introduced: true, instances: [null, { location: { path: 'src/nested.js', line: 9 } }, { file: 'src/a.js', start_line: 2 }] },
    { attribution: 'introduced', details: { locations: [{ path: 'src/b.js', line: 5 }] } },
    { introduced: false, instances: [{ file: 'src/inherited.js', start_line: 3 }] },
  ];
  report.duplication.summary.total_findings = 3;
  report.duplication.summary.by_rule = { 'duplicate-block': 3 };
  const result = classifyAudit(report, 1, report.base_ref, capturedHead(report));
  const artifact = artifactReport(result, report.base_ref, capturedHead(report));
  assert.deepEqual(artifact.findings.filter(finding => finding.kind === 'complexity').map(finding => [finding.name, finding.attribution]), [
    ['newFunction', 'introduced'], ['changedFunction', 'worsened'],
  ]);
  assert.deepEqual(artifact.findings.filter(finding => finding.kind === 'duplication').map(finding => finding.locations), [
    [{ path: 'src/nested.js', line: 9 }, { path: 'src/a.js', line: 2 }],
    [{ path: 'src/b.js', line: 5 }],
  ]);
});

test('rejects unsupported versions, malformed v4 sections, diagnostics, and exit mismatch', () => {
  assert.equal(classifyAudit(capturedV4, 1, capturedV4.base_ref, capturedHead(capturedV4), '3.59.1').exit, 2);
  const malformed = [
    report => ({ ...report, version: '4.0.2' }),
    report => ({ ...report, protocol_version: 2 }),
    report => ({ ...report, schema_version: 2 }),
    report => ({ ...report, exit_code: 0 }),
    report => { const copy = clone(report); delete copy.workspace_diagnostics; return copy; },
    report => { const copy = clone(report); delete copy.health; return copy; },
  ];
  for (const mutate of malformed) {
    const report = mutate(capturedV4);
    assert.equal(classifyAudit(report, 1, capturedV4.base_ref, capturedHead(capturedV4)).exit, 2);
  }

  const malformedV3 = clone(capturedV3);
  delete malformedV3.dead_code.workspace_diagnostics;
  assert.equal(classifyAudit(malformedV3, 1, capturedV3.base_ref, capturedHead(capturedV3)).exit, 2);
});

test('legacy v3 clean, warnings and introduced findings remain advisory outcomes', () => {
  for (const [verdict, status, label] of [['pass', 0, 'Clean'], ['warn', 0, 'Warnings'], ['fail', 1, 'Introduced findings']]) {
    const result = classifyAudit(sample(verdict), status, base, head);
    assert.equal(result.label, label);
    assert.equal(result.exit, 0);
    assert.match(summarize(result), /Dead code \| 0 \| 12/);
  }
});

test('runner errors, malformed/missing reports and mismatched verdicts fail visibly', () => {
  for (const [report, status, actualBase, actualHead] of [
    [sample('pass'), 2, base, head],
    [sample('pass'), 127, base, head],
    [undefined, 0, base, head],
    [{ verdict: 'pass' }, 0, base, head],
    [{ ...sample('pass'), schema_version: 16 }, 0, base, head],
    [sample('pass'), 1, base, head],
    [sample('fail'), 0, base, head],
    [sample('pass'), 0, 'c'.repeat(40), head],
    [sample('pass'), 0, base, 'c'.repeat(40)],
    [{ ...sample('pass'), attribution: { gate: 'all' } }, 0, base, head],
    [{ ...sample('pass'), attribution: { gate: 'new-only' } }, 0, base, head],
    [{ ...sample('pass'), attribution: undefined }, 0, base, head],
    [{ ...sample('pass'), attribution: null }, 0, base, head],
    [{ ...sample('pass'), attribution: [] }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: [] }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: null }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: { 'audit-verdict': { status: 'pass', enforced: true }, extra: null } }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: { 'audit-verdict': { status: 'pass', enforced: true }, extra: {} } }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: { 'audit-verdict': { status: 'pass', enforced: true }, extra: { status: 'mystery', enforced: true } } }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: { 'audit-verdict': { status: 'pass', enforced: true }, extra: { status: 'pass', enforced: 'false' } } }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: { 'audit-verdict': { status: 'pass', enforced: true }, parse: { status: 'fail', enforced: true } } }, 0, base, head],
    [{ ...sample('pass'), gate_outcomes: { 'audit-verdict': { status: 'pass', enforced: true }, parse: { status: 'skipped', enforced: true } } }, 0, base, head],
  ]) {
    const result = classifyAudit(report, status, actualBase, actualHead);
    assert.equal(result.exit, 2);
    assert.equal(result.label, 'Audit execution error');
  }
});

test('optional styling is shown as not reported, independently of a measured zero', () => {
  const report = sample('pass');
  assert.match(summarize(classifyAudit(report, 0, base, head)), /Styling \| Not reported \| Not reported/);
  report.attribution.styling_introduced = 0;
  assert.match(summarize(classifyAudit(report, 0, base, head)), /Styling \| 0 \| Not reported/);
});

test('known optional gate statuses permit explicitly unenforced or skipped outcomes', () => {
  const report = sample('pass');
  report.gate_outcomes.extra = { status: 'fail', enforced: false };
  report.gate_outcomes.skipped = { status: 'skipped', enforced: false };
  assert.equal(classifyAudit(report, 0, base, head).label, 'Clean');
});

test('degrading analysis diagnostics fail closed without blocking informational diagnostics', () => {
  const report = sample('pass');
  report.dead_code.workspace_diagnostics = [{ kind: 'boundaries-not-configured' }];
  assert.equal(classifyAudit(report, 0, base, head).exit, 0);
  report.dead_code.workspace_diagnostics.push({ kind: 'source-parse-degraded', degrades_analysis: true });
  assert.equal(classifyAudit(report, 0, base, head).exit, 2);

  const missing = clone(capturedV3);
  delete missing.dead_code.workspace_diagnostics;
  assert.doesNotThrow(() => assert.equal(classifyAudit(missing, 1, missing.base_ref, capturedHead(missing)).exit, 2));

  const degradedV4 = clone(capturedV4);
  degradedV4.workspace_diagnostics.push({ kind: 'source-parse-degraded', degrades_analysis: true });
  assert.equal(classifyAudit(degradedV4, 1, degradedV4.base_ref, capturedHead(degradedV4)).exit, 2);
});

test('CLI keeps verdict on summary write failure and isolates raw JSON from workflow commands', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fallow-ci-report-'));
  const script = fileURLToPath(new URL('./fallow-ci-report.mjs', import.meta.url));
  try {
    // Real checkout, so the abbreviated SHA must uniquely resolve.
    const currentHead = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const path = join(dir, 'audit.json');
    const report = { ...sample('pass'), base_ref: currentHead, head_sha: currentHead.slice(0, 7),
      details: '##[error]untrusted diagnostic\n::error::untrusted diagnostic' };
    writeFileSync(path, JSON.stringify(report));
    // A directory cannot be appended to as a file, reliably including as root.
    const run = spawnSync(process.execPath, [script, path, '0', currentHead, currentHead], {
      encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: dir },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /## Fallow: Clean/);
    assert.match(run.stdout, /::warning::Could not write Fallow job summary/);
    const stop = run.stdout.match(/::stop-commands::([0-9a-f-]+)\n/);
    assert.ok(stop);
    const jsonStart = stop.index + stop[0].length;
    const resume = run.stdout.indexOf('\n::' + stop[1] + '::', jsonStart);
    assert.ok(resume > jsonStart);
    assert.match(run.stdout.slice(jsonStart, resume), /untrusted diagnostic/);

    const error = spawnSync(process.execPath, [script, path, '2', currentHead, currentHead], {
      encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: dir },
    });
    assert.equal(error.status, 2, error.stderr);
    assert.match(error.stdout, /## Fallow: Audit execution error/);
    assert.match(error.stdout, /::error::Fallow exited with status 2/);

    // A matching prefix for a fictitious commit must not be considered valid.
    report.base_ref = base;
    report.head_sha = head.slice(0, 7);
    writeFileSync(path, JSON.stringify(report));
    const unresolved = spawnSync(process.execPath, [script, path, '0', base, head], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: dir } });
    assert.equal(unresolved.status, 2);
    assert.match(unresolved.stdout, /does not uniquely resolve/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('CLI logs captured tool diagnostics with workflow commands disabled', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fallow-ci-diag-'));
  const script = fileURLToPath(new URL('./fallow-ci-report.mjs', import.meta.url));
  const currentHead = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const input = join(dir, 'audit.json');
  const output = join(dir, 'artifact.json');
  const diagnostics = join(dir, 'stderr.txt');
  const env = { ...process.env, GITHUB_STEP_SUMMARY: join(dir, 'test-summary.md') };
  try {
    writeFileSync(input, JSON.stringify({ ...sample('pass'), base_ref: currentHead, head_sha: currentHead.slice(0, 7) }));
    writeFileSync(diagnostics, 'some message\n::error::untrusted diagnostic\n');
    const run = spawnSync(process.execPath, [script, input, '0', currentHead, currentHead, output, diagnostics], { encoding: 'utf8', env });
    assert.equal(run.status, 0);
    const stop = run.stdout.match(/::stop-commands::([0-9a-f-]+)\n/);
    assert.ok(stop);
    const diagStart = stop.index + stop[0].length;
    const resume = run.stdout.indexOf('\n::' + stop[1] + '::', diagStart);
    assert.ok(resume > diagStart);
    assert.match(run.stdout.slice(diagStart, resume), /::error::untrusted diagnostic/);
    assert.doesNotMatch(run.stdout.slice(0, stop.index), /::error::untrusted diagnostic/);
    assert.doesNotMatch(run.stdout.slice(resume), /::error::untrusted diagnostic/);
    const missing = spawnSync(process.execPath, [script, input, '0', currentHead, currentHead, join(dir, 'missing-output.json'), join(dir, 'missing-stderr')], { encoding: 'utf8', env });
    assert.equal(missing.status, 2);
    assert.equal(existsSync(join(dir, 'missing-output.json')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Fallow workflow uploads after failure and fails when the validated artifact is missing', () => {
  const workflow = readFileSync(new URL('../.github/workflows/fallow-advisory.yml', import.meta.url), 'utf8');
  const stepStart = workflow.indexOf('      - name: Retain validated Fallow report');
  assert.notEqual(stepStart, -1);
  const uploadStep = workflow.slice(stepStart).split('\n      - name: ')[0];
  assert.match(uploadStep, /if: always\(\) && !cancelled\(\)/);
  assert.match(uploadStep, /path: \$\{\{ runner\.temp \}\}\/fallow-validated-report\.json/);
  assert.match(uploadStep, /if-no-files-found: error/);
});

test('structured artifact and examples are bounded, attributed, and command-safe', () => {
  const report = sample('warn');
  report.version = '3.59.1';
  report.complexity.findings = [
    { introduced: false, attribution: 'inherited', path: 'src/inherited.js', name: 'inherited' },
    { introduced: false, attribution: 'worsened', path: 'src/a.js', line: 4, name: 'f\n::error::bad`', raw: 'SECRET_FRAGMENT' },
    ...Array.from({ length: 210 }, (_, i) => ({ introduced: true, path: 'src/b.js', line: i + 1, name: 'newFn' + i })),
  ];
  report.duplication.clone_groups = [{ introduced: true, instances: [{ file: 'src/c.js', start_line: 3, fragment: 'SECRET_FRAGMENT' }] }];
  report.dead_code.unused_files = [{ introduced: true, path: 'src/unused.js', actions: ['SECRET_FRAGMENT'] }];
  const result = classifyAudit(report, 0, base, head);
  const artifact = artifactReport(result, base, head);
  assert.equal(artifact.head_sha, head);
  assert.equal(artifact.fallow_version, '3.59.1');
  assert.equal(artifact.verdict, 'warn');
  assert.equal(artifact.findings.length, 200);
  assert.equal(artifact.findings_truncated, true);
  assert.equal(artifact.findings[0].attribution, 'worsened');
  assert.equal(artifact.findings[0].path, 'src/a.js');
  assert.doesNotMatch(JSON.stringify(artifact), /SECRET_FRAGMENT|::error::|src\/inherited/);
  const summary = summarize(result);
  assert.equal(summary.match(/^- (?:Worsened|Introduced) complexity:/gm).length, 10);
  assert.doesNotMatch(summary, /SECRET_FRAGMENT|::error::|src\/inherited/);
});

test('real locked Fallow enforces introduced findings and preserves advisory inherited and test-file findings', { timeout: 30000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'fallow-ci-real-'));
  const outputDir = mkdtempSync(join(tmpdir(), 'fallow-ci-output-'));
  const script = fileURLToPath(new URL('./fallow-ci-report.mjs', import.meta.url));
  const fallow = fileURLToPath(new URL('../node_modules/fallow/bin/fallow', import.meta.url));
  const expectedVersion = JSON.parse(readFileSync(new URL('../node_modules/fallow/package.json', import.meta.url), 'utf8')).version;
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const path = name => join(dir, name);
  const env = { ...process.env, GITHUB_STEP_SUMMARY: path('summary.md') };
  const existing = [
    'function choose(x) {',
    ...Array.from({ length: 4 }, (_, i) => '  if (x === ' + i + ') return ' + i + ';'),
    '  return -1;',
    '}',
    'console.log(choose(Number(process.argv[2])));',
    '',
  ].join('\n');
  const commit = (name, source) => {
    writeFileSync(path('src/index.js'), source);
    git('add', 'src');
    git('commit', '-m', name);
    return git('rev-parse', 'HEAD');
  };
  const audit = ref => spawnSync(process.execPath,
    [fallow, 'audit', '--base', ref, '--gate', 'new-only', '--format', 'json'], { cwd: dir, encoding: 'utf8', env });
  const runReporter = (input, status, baseRef, headRef, artifact, diagnostics = '') =>
    spawnSync(process.execPath, [script, input, String(status), baseRef, headRef, artifact, diagnostics, expectedVersion, 'enabled'], { cwd: dir, encoding: 'utf8', env });
  try {
    git('init', '-q');
    git('config', 'user.email', 'test@example.test');
    git('config', 'user.name', 'Fallow fixture');
    mkdirSync(path('src'));
    mkdirSync(path('node_modules')); // no fixture dependencies
    writeFileSync(path('package.json'), JSON.stringify({ name: 'audit-fixture', private: true, type: 'module', main: 'src/index.js' }));
    writeFileSync(path('.fallowrc.json'), JSON.stringify({ entry: ['src/index.js'], health: { maxCognitive: 3, maxCyclomatic: 3 } }));
    git('add', 'package.json', '.fallowrc.json');
    const baseRef = commit('base', existing);

    const cases = [
      { label: 'clean', expected: 'pass', status: 0, reporterStatus: 0, source: existing.replace('console.log', 'console.info') },
      { label: 'warn', expected: 'warn', status: 0, reporterStatus: 0, source: existing.replace('  return -1;', '  if (x === 4) return 4;\n  return -1;') },
      { label: 'fail', expected: 'fail', status: 1, reporterStatus: 1, source: existing, orphan: true },
    ];
    for (const fixture of cases) {
      git('checkout', '--detach', baseRef);
      if (fixture.orphan) writeFileSync(path('src/unused.js'), 'export const unused = 1;\n');
      const headRef = commit(fixture.label, fixture.source);
      const run = audit(baseRef);
      assert.equal(run.status, fixture.status, run.stderr);
      const auditReport = JSON.parse(run.stdout);
      assert.equal(auditReport.verdict, fixture.expected);
      assert.equal(auditReport.version, expectedVersion);
      const input = join(outputDir, fixture.label + '.json');
      const output = join(outputDir, fixture.label + '-artifact.json');
      const diagnostics = join(outputDir, fixture.label + '.stderr');
      writeFileSync(input, run.stdout);
      writeFileSync(diagnostics, run.stderr);
      const classified = runReporter(input, run.status, baseRef, headRef, output, diagnostics);
      assert.equal(classified.status, fixture.reporterStatus, classified.stderr);
      assert.match(classified.stdout, fixture.expected === 'fail'
        ? /::error::Introduced findings fail the Fallow v4 pilot gate\./
        : /## Fallow: (?:Clean|Warnings)/);
      const retained = JSON.parse(readFileSync(output, 'utf8'));
      assert.equal(retained.verdict, fixture.expected);
      assert.equal(retained.base_ref, baseRef);
      assert.equal(retained.head_sha, headRef);
      assert.equal(retained.fallow_version, expectedVersion);
      assert.equal(retained.changed_files_count, auditReport.changed_files_count);
      if (fixture.expected === 'warn') assert.ok(retained.findings.some(finding => finding.attribution === 'worsened' && finding.name === 'choose'));
      if (fixture.expected === 'fail') {
        assert.ok(retained.findings.some(finding => finding.kind === 'dead_code' && finding.path === 'src/unused.js'));
        assert.equal(retained.findings_truncated, false);
        assert.doesNotMatch(readFileSync(output, 'utf8'), /Delete this file|suppress-file/);
      }
      // Retention errors fail even when the underlying audit is valid.
      assert.equal(runReporter(input, run.status, baseRef, headRef, output, diagnostics).status, 2);
    }

    git('checkout', '--detach', baseRef);
    writeFileSync(path('src/legacy.js'), 'export const inheritedLegacy = 1;\n');
    writeFileSync(path('src/example.test.js'), 'export const testOnlyHelper = 1;\n');
    const inheritedBase = commit('inherited and test-only baseline', existing);
    git('checkout', '--detach', inheritedBase);
    writeFileSync(path('src/legacy.js'), 'export const inheritedLegacy = 1; // still unused\n');
    writeFileSync(path('src/example.test.js'), 'export const testOnlyHelper = 2;\n');
    const inheritedHead = commit('keep inherited and test-only findings advisory', existing.replace('console.log', 'console.info'));
    const inheritedAudit = audit(inheritedBase);
    assert.equal(inheritedAudit.status, 0, inheritedAudit.stderr);
    const inheritedReport = JSON.parse(inheritedAudit.stdout);
    assert.ok(['pass', 'warn'].includes(inheritedReport.verdict));
    assert.equal(inheritedReport.attribution.dead_code_introduced, 0);
    assert.ok(inheritedReport.attribution.dead_code_inherited > 0);
    assert.ok(inheritedReport.dead_code.findings.some(finding =>
      finding.location?.path === 'src/example.test.js' && finding.details?.introduced === false));

    const inheritedInput = join(outputDir, 'inherited.json');
    const inheritedOutput = join(outputDir, 'inherited-artifact.json');
    const inheritedDiagnostics = join(outputDir, 'inherited.stderr');
    writeFileSync(inheritedInput, inheritedAudit.stdout);
    writeFileSync(inheritedDiagnostics, inheritedAudit.stderr);
    const inheritedCli = runReporter(inheritedInput, inheritedAudit.status, inheritedBase, inheritedHead, inheritedOutput, inheritedDiagnostics);
    assert.equal(inheritedCli.status, 0, inheritedCli.stderr);
    const inheritedArtifact = JSON.parse(readFileSync(inheritedOutput, 'utf8'));
    assert.equal(inheritedArtifact.base_ref, inheritedBase);
    assert.equal(inheritedArtifact.head_sha, inheritedHead);
    assert.ok(inheritedArtifact.attribution.dead_code_inherited > 0);
    assert.doesNotMatch(JSON.stringify(inheritedArtifact.findings), /legacy\.js|example\.test\.js/);

    const invalid = audit('not-a-valid-ref');
    assert.equal(invalid.status, 2);
    const malformed = path('malformed.json');
    const invalidArtifact = path('invalid-artifact.json');
    writeFileSync(malformed, '{broken');
    assert.equal(runReporter(malformed, 0, baseRef, git('rev-parse', 'HEAD'), invalidArtifact).status, 2);
    assert.equal(runReporter(malformed, invalid.status, baseRef, git('rev-parse', 'HEAD'), invalidArtifact).status, 2);
    assert.equal(existsSync(invalidArtifact), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outputDir, { recursive: true, force: true });
  }
});
