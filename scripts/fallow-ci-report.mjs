import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const count = value => Number.isSafeInteger(value) && value >= 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const objectList = value => Array.isArray(value) && value.every(record);
const sha = /^[0-9a-f]{40}$/;
const supportedVersions = new Set(['3.59.1', '4.0.1']);
const v3AttributionCounts = [
  'dead_code_introduced', 'dead_code_inherited',
  'complexity_introduced', 'complexity_inherited', 'complexity_worsened',
  'duplication_introduced', 'duplication_inherited', 'duplication_demoted',
  'styling_introduced', 'styling_inherited', 'diff_risk_introduced',
];
const v4AttributionCounts = [
  ...v3AttributionCounts,
  'invalid_suppression_marker_introduced', 'invalid_suppression_marker_inherited',
  'invalid_threshold_override_introduced', 'invalid_threshold_override_inherited',
];
const v3DeadCodeArrays = [
  'unused_files', 'unused_exports', 'unused_types', 'private_type_leaks',
  'deprecated_exports_in_use', 'unused_dependencies', 'unused_dev_dependencies',
  'unused_optional_dependencies', 'unused_enum_members', 'unused_class_members',
  'unresolved_imports', 'unlisted_dependencies', 'unlisted_binaries', 'duplicate_exports',
  'type_only_dependencies', 'test_only_dependencies', 'dev_dependencies_in_production',
  'circular_dependencies', 're_export_cycles', 'package_cycles', 'boundary_violations',
  'boundary_coverage_violations', 'boundary_call_violations', 'policy_violations',
  'stale_suppressions', 'unused_catalog_entries', 'empty_catalog_groups',
  'unresolved_catalog_references', 'unused_dependency_overrides',
  'misconfigured_dependency_overrides', 'invalid_client_exports',
  'mixed_client_server_barrels', 'misplaced_directives', 'route_collisions',
  'dynamic_segment_name_conflicts',
];

function matchesHead(value, head) {
  return typeof value === 'string' && /^[0-9a-f]{7,40}$/.test(value) && head.startsWith(value);
}

function hasV3DeadCode(section) {
  return record(section)
    && section.schema_version === 13
    && count(section.total_issues)
    && record(section.summary)
    && section.summary.total_issues === section.total_issues
    && v3DeadCodeArrays.every(key => Array.isArray(section[key]))
    && Array.isArray(section.workspace_diagnostics);
}

function hasV3Complexity(section, stylingMode) {
  return record(section)
    && section.schema_version === 14
    && objectList(section.findings)
    && record(section.summary)
    && record(section.vital_signs)
    && hasSections(section, stylingMode);
}

function hasSections(section, stylingMode) {
  const required = stylingMode === 'disabled' ? ['complexity', 'vital-signs'] : ['complexity', 'vital-signs', 'css'];
  return Array.isArray(section.sections) && required.every(name => section.sections.includes(name));
}

function hasV3Duplication(section) {
  return record(section)
    && section.schema_version === 10
    && Array.isArray(section.clone_groups)
    && Array.isArray(section.clone_families)
    && record(section.stats);
}

function hasV3Summary(summary) {
  return record(summary)
    && count(summary.dead_code_issues)
    && typeof summary.dead_code_has_errors === 'boolean'
    && count(summary.complexity_findings)
    && (summary.max_cyclomatic === null || count(summary.max_cyclomatic))
    && count(summary.duplication_clone_groups);
}

function hasV4CountSection(section) {
  return record(section)
    && section.schema_version === 1
    && objectList(section.findings)
    && record(section.summary)
    && count(section.summary.total_findings)
    && section.summary.total_findings === section.findings.length
    && (section.total_findings === undefined || section.total_findings === section.summary.total_findings);
}

function hasV4DeadCode(section) {
  return hasV4CountSection(section)
    && record(section.entry_points)
    && record(section.summary.by_rule);
}

function hasV4Duplication(section) {
  return hasV4CountSection(section)
    && Array.isArray(section.near_clone_groups)
    && Array.isArray(section.clone_families)
    && record(section.stats);
}

function hasV4Health(section, stylingMode) {
  return hasV4CountSection(section)
    && hasSections(section, stylingMode)
    && record(section.vital_signs);
}

function hasV4Architecture(section) {
  return record(section)
    && section.schema_version === 1
    && count(section.total_findings)
    && record(section.summary)
    && record(section.summary.by_rule)
    && count(section.summary.total_findings)
    && section.summary.total_findings === section.total_findings
    && objectList(section.findings)
    && section.findings.length === section.total_findings;
}

function hasV4Summary(summary) {
  return record(summary)
    && count(summary.total_findings)
    && record(summary.by_rule)
    && ['dead_code_findings', 'complexity_findings', 'duplication_clone_groups',
      'invalid_suppression_marker_findings', 'invalid_threshold_override_findings'].every(key => count(summary[key]));
}

function hasV3ReportSchema(report, stylingMode) {
  return report.protocol_version === undefined
    && report.schema_version === 15
    && hasV3Summary(report.summary)
    && hasV3DeadCode(report.dead_code)
    && hasV3Complexity(report.complexity, stylingMode)
    && hasV3Duplication(report.duplication);
}

function hasV4Envelope(report) {
  return report.protocol_version === 1
    && report.schema_version === 1
    && count(report.exit_code);
}

function hasV4AuditSections(report, stylingMode) {
  return [
    hasV4Summary(report.summary),
    hasV4DeadCode(report.dead_code),
    hasV4Duplication(report.duplication),
    hasV4Health(report.health, stylingMode),
    hasV4Architecture(report.architecture),
  ].every(Boolean);
}

function hasV4TypeAware(section) {
  return record(section)
    && typeof section.enabled === 'boolean'
    && (section.version === null || typeof section.version === 'string');
}

function hasV4ReportSchema(report, stylingMode) {
  return hasV4Envelope(report)
    && hasV4AuditSections(report, stylingMode)
    && Array.isArray(report.workspace_diagnostics)
    && hasV4TypeAware(report.type_aware);
}

function hasReportSchema(report, stylingMode) {
  if (report.version === '3.59.1') return hasV3ReportSchema(report, stylingMode);
  if (report.version === '4.0.1') return hasV4ReportSchema(report, stylingMode);
  return false;
}

function isAudit(report, base, head, stylingMode) {
  if (!record(report)) return false;
  return [
    report.kind === 'audit',
    report.command === 'audit',
    supportedVersions.has(report.version),
    hasReportSchema(report, stylingMode),
    ['pass', 'warn', 'fail'].includes(report.verdict),
    count(report.changed_files_count),
    report.base_ref === base,
    matchesHead(report.head_sha, head),
    record(report.attribution) && report.attribution.gate === 'new-only',
  ].every(Boolean);
}

function hasValidAttribution(attribution, version) {
  if (!record(attribution)) return false;
  const requiredCounts = [
    'dead_code_introduced', 'dead_code_inherited',
    'complexity_introduced', 'complexity_inherited',
    'duplication_introduced', 'duplication_inherited',
  ];
  const knownCounts = version === '4.0.1' ? v4AttributionCounts : v3AttributionCounts;
  const optionalCounts = knownCounts.filter(key => !requiredCounts.includes(key));
  return requiredCounts.every(key => count(attribution[key]))
    && optionalCounts.every(key => version === '4.0.1'
      ? count(attribution[key])
      : attribution[key] === undefined || count(attribution[key]));
}

function isGateOutcome(outcome) {
  return record(outcome) && ['pass', 'warn', 'fail', 'skipped'].includes(outcome.status)
    && typeof outcome.enforced === 'boolean';
}

function hasConsistentGates(report, status) {
  const gates = report.gate_outcomes;
  if (!record(gates) || !Object.values(gates).every(isGateOutcome)) return false;
  const verdictGate = gates['audit-verdict'];
  const additionalFailure = Object.entries(gates).some(([key, outcome]) =>
    key !== 'audit-verdict' && ['fail', 'skipped'].includes(outcome.status) && outcome.enforced);
  return [
    status === (report.verdict === 'fail' ? 1 : 0),
    report.exit_code === undefined || report.exit_code === status,
    verdictGate?.status === report.verdict,
    verdictGate?.enforced === true,
    !additionalFailure,
  ].every(Boolean);
}

function validatedAuditResult(report) {
  const enforcedFailure = report.version === '4.0.1' && report.verdict === 'fail';
  return {
    label: { pass: 'Clean', warn: 'Warnings', fail: 'Introduced findings' }[report.verdict],
    reason: report.verdict === 'fail'
      ? (enforcedFailure ? 'Introduced findings fail the Fallow v4 pilot gate.' : 'Introduced findings require review (advisory, not a merge gate).')
      : { pass: 'No counted findings in the audited scope.', warn: 'Advisory warnings require review.' }[report.verdict],
    exit: enforcedFailure ? 1 : 0,
    report,
  };
}

export function classifyAudit(report, status, base, head, expectedVersion, stylingMode = 'enabled') {
  const error = reason => ({ label: 'Audit execution error', reason, exit: 2 });
  if (status !== 0 && status !== 1) return error('Fallow exited with status ' + (Number.isSafeInteger(status) ? status : 'unknown') + '.');
  if (!sha.test(base) || !sha.test(head)) return error('Invalid comparison SHA.');
  if (expectedVersion && report?.version !== expectedVersion) return error('Fallow report version does not match the locked CLI.');
  if (!isAudit(report, base, head, stylingMode)) return error('Invalid or incomplete changed-code audit JSON.');
  if (!hasValidAttribution(report.attribution, report.version)) return error('Missing or invalid finding attribution.');
  if (hasDegradedAnalysis(report, report.version)) return error('Fallow reported degraded analysis; the audit is unverified.');
  if (!hasConsistentGates(report, status)) return error('Fallow exit status or analysis gates disagree with the audit verdict.');
  return validatedAuditResult(report);
}

const list = value => Array.isArray(value) ? value : [];

function hasDegradedAnalysis(report, version) {
  const diagnostics = version === '4.0.1'
    ? report?.workspace_diagnostics
    : report?.dead_code?.workspace_diagnostics;
  return !Array.isArray(diagnostics) || diagnostics.some(diagnostic => diagnostic?.degrades_analysis === true);
}
const maxExamples = 10;
const maxArtifactFindings = 200;
const attributionCounts = v4AttributionCounts;

// Encode punctuation/control characters rather than letting PR-controlled
// identifiers inject Markdown or workflow commands.
function displayIdentifier(value) {
  if (typeof value !== 'string' || !value) return 'unknown';
  return value.slice(0, 160).replace(/[^A-Za-z0-9_./ -]/gu,
    character => '\\u{' + character.codePointAt(0).toString(16) + '}');
}

function location(file, line) {
  return { path: displayIdentifier(file), line: count(line) ? line : null };
}

function firstPresent(...values) {
  return values.find(value => value !== undefined && value !== null);
}

function formatLocation({ path, line }) {
  return '`' + path + (line === null ? '' : ':' + line) + '`';
}

function complexityName(finding, details) {
  return displayIdentifier(firstPresent(finding.name, finding.function_name, details.name, details.function_name));
}

function complexityLocation(finding, details) {
  const file = firstPresent(finding.location?.path, finding.path, details.path);
  const line = firstPresent(finding.location?.line, finding.line, details.line);
  return location(file, line);
}

function isIntroducedComplexity(finding, details, attribution) {
  return finding.introduced === true || details.introduced === true
    || attribution === 'introduced' || attribution === 'worsened';
}

function complexityIdentity(finding) {
  const details = record(finding?.details) ? finding.details : {};
  const attribution = finding?.attribution ?? details.attribution;
  if (!isIntroducedComplexity(finding, details, attribution)) return null;
  return { kind: 'complexity', attribution: attribution === 'worsened' ? 'worsened' : 'introduced',
    name: complexityName(finding, details), ...complexityLocation(finding, details) };
}

function* complexityIdentities(report) {
  const findings = report.version === '4.0.1' ? report.health?.findings : report.complexity?.findings;
  for (const finding of list(findings)) {
    const identity = complexityIdentity(finding);
    if (identity) yield identity;
  }
}

function duplicationInstanceParts(instance) {
  const item = record(instance) ? instance : {};
  const nested = record(item.location) ? item.location : {};
  return {
    file: firstPresent(item.file, item.path, nested.path),
    line: firstPresent(item.start_line, item.line, nested.line),
  };
}

function duplicationLocation(instance) {
  const parts = duplicationInstanceParts(instance);
  return typeof parts.file === 'string' ? parts : null;
}

function isIntroducedDuplication(group, details) {
  return group?.introduced === true || details.introduced === true
    || group?.attribution === 'introduced' || details.attribution === 'introduced';
}

function* duplicationIdentities(report) {
  const groups = report.version === '4.0.1' ? report.duplication?.findings : report.duplication?.clone_groups;
  for (const group of list(groups)) {
    const details = record(group?.details) ? group.details : {};
    if (!isIntroducedDuplication(group, details)) continue;
    const instances = firstPresent(group.instances, group.locations, details.instances, details.locations);
    const locations = list(instances).map(duplicationLocation).filter(Boolean).slice(0, 2);
    if (locations.length) {
      yield { kind: 'duplication', attribution: 'introduced', locations: locations.map(instance =>
        location(instance.file, instance.line)) };
    }
  }
}

function isIntroducedV4DeadCode(finding, details) {
  return finding?.introduced === true || details.introduced === true || finding?.attribution === 'introduced';
}

function v4DeadCodePath(finding, details) {
  const itemLocation = record(finding?.location) ? finding.location : {};
  return firstPresent(itemLocation.path, details.path, finding?.path);
}

function v4DeadCodeLine(finding, details) {
  const itemLocation = record(finding?.location) ? finding.location : {};
  return firstPresent(itemLocation.line, details.line, finding?.line);
}

function v4DeadCodeIdentity(finding) {
  const details = record(finding?.details) ? finding.details : {};
  const file = v4DeadCodePath(finding, details);
  if (!isIntroducedV4DeadCode(finding, details) || typeof file !== 'string') return null;
  return { kind: 'dead_code', attribution: 'introduced', rule: displayIdentifier(finding.rule),
    ...location(file, v4DeadCodeLine(finding, details)) };
}

function* v3DeadCodeIdentities(deadCode) {
  for (const [rule, issues] of Object.entries(record(deadCode) ? deadCode : {})) {
    for (const issue of list(issues)) {
      const file = firstPresent(issue?.path, issue?.file);
      if (issue?.introduced !== true || typeof file !== 'string') continue;
      yield { kind: 'dead_code', attribution: 'introduced', rule: displayIdentifier(rule),
        ...location(file, issue.line) };
    }
  }
}

function* deadCodeIdentities(report) {
  if (report.version === '4.0.1') {
    for (const finding of list(report.dead_code?.findings)) {
      const identity = v4DeadCodeIdentity(finding);
      if (identity) yield identity;
    }
    return;
  }
  yield* v3DeadCodeIdentities(report.dead_code);
}

function* findingIdentities(report) {
  yield* complexityIdentities(report);
  yield* duplicationIdentities(report);
  yield* deadCodeIdentities(report);
}

function formatFinding(finding) {
  switch (finding.kind) {
    case 'complexity':
      return (finding.attribution === 'worsened' ? 'Worsened' : 'Introduced')
        + ' complexity: ' + formatLocation(finding) + ' — `' + finding.name + '`';
    case 'duplication':
      return 'Introduced duplication: ' + finding.locations.map(formatLocation).join(' and ');
    case 'dead_code':
      return 'Introduced dead code (`' + finding.rule + '`): ' + formatLocation(finding);
  }
}

// Retain a bounded structured projection rather than copying source fragments,
// arbitrary diagnostics or suggested commands into a downloadable artifact.
export function artifactReport(result, base, head) {
  const { report } = result;
  if (!report) throw new Error('Cannot retain an invalid audit.');
  const findings = [];
  let truncated = false;
  for (const finding of findingIdentities(report)) {
    if (findings.length === maxArtifactFindings) {
      truncated = true;
      break;
    }
    findings.push(finding);
  }
  return {
    kind: 'fallow-ci-audit-summary', schema_version: 1,
    source_schema_version: report.schema_version,
    fallow_version: typeof report.version === 'string' && /^\d+\.\d+\.\d+$/.test(report.version) ? report.version : null,
    verdict: report.verdict, base_ref: base, head_sha: head,
    changed_files_count: report.changed_files_count,
    attribution: Object.fromEntries(attributionCounts.filter(key => count(report.attribution[key]))
      .map(key => [key, report.attribution[key]])),
    findings, findings_truncated: truncated,
  };
}

export function summarize(result) {
  const lines = ['## Fallow: ' + result.label, '', result.reason];
  if (result.report) {
    const { attribution, changed_files_count } = result.report;
    lines.push('', 'Changed files: ' + changed_files_count, '',
      '| Analysis | Introduced | Inherited |', '| --- | ---: | ---: |');
    for (const [key, label] of [
      ['dead_code', 'Dead code'], ['complexity', 'Complexity'], ['duplication', 'Duplication'],
      ['styling', 'Styling'], ['invalid_suppression_marker', 'Invalid suppression markers'],
      ['invalid_threshold_override', 'Invalid threshold overrides'], ['diff_risk', 'Diff risk'],
    ]) {
      const measured = suffix => count(attribution[key + '_' + suffix]) ? attribution[key + '_' + suffix] : 'Not reported';
      lines.push('| ' + label + ' | ' + measured('introduced') + ' | ' + measured('inherited') + ' |');
    }
    if (count(attribution.complexity_worsened)) lines.push('', 'Worsened complexity: ' + attribution.complexity_worsened);
    if (count(attribution.diff_risk_introduced)) lines.push('', 'Introduced diff risks: ' + attribution.diff_risk_introduced);
    const examples = [];
    for (const finding of findingIdentities(result.report)) {
      if (examples.length === maxExamples) break;
      examples.push('- ' + formatFinding(finding));
    }
    if (examples.length) lines.push('', 'Examples of introduced or worsened findings (up to 10):', '', ...examples);
    lines.push('', 'See the audit log for all findings and the CI artifact for bounded structured finding identities; inherited debt is not a merge gate.');
  }
  return lines.join('\n') + '\n';
}

function hasUniqueHead(prefix, expected) {
  try {
    // Fallow 3.57–4.0 emits an abbreviated SHA. Require it to identify exactly
    // the checked-out commit, not merely share a textual prefix with the head.
    const matches = execFileSync('git', ['rev-parse', '--disambiguate=' + prefix],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return matches === expected;
  } catch {
    return false;
  }
}

function logSummary(summary) {
  console.log(summary);
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  try {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  } catch {
    console.log('::warning::Could not write Fallow job summary; verdict preserved in the audit log.');
  }
}

function logProtected(value) {
  // Disable workflow commands for PR-controlled paths/messages in raw output.
  const token = randomUUID();
  console.log('::stop-commands::' + token);
  try {
    console.log(value);
  } finally {
    console.log('::' + token + '::');
  }
}

function validatedResult(file, status, base, head, expectedVersion, stylingMode) {
  let report;
  try { report = JSON.parse(readFileSync(file, 'utf8')); } catch { /* classify incomplete output */ }
  const result = classifyAudit(report, /^\d+$/.test(status ?? '') ? Number(status) : 2,
    base, head, expectedVersion, stylingMode);
  if (result.report && !hasUniqueHead(result.report.head_sha, head)) {
    return { label: 'Audit execution error', reason: 'Reported head SHA does not uniquely resolve to the expected commit.', exit: 2 };
  }
  return result;
}

function retainArtifact(result, artifact, base, head) {
  if (!result.report || !artifact) return result;
  try {
    // Only validated, exact-head reports are retained. An existing path is
    // not overwritten, since it might contain stale or untrusted content.
    writeFileSync(artifact, JSON.stringify(artifactReport(result, base, head), null, 2) + '\n', {
      mode: 0o600, flag: 'wx',
    });
    return result;
  } catch {
    return { label: 'Audit execution error', reason: 'Cannot retain validated audit report.', exit: 2 };
  }
}

function logDiagnostics(file) {
  if (!file) return true;
  try {
    const diagnostics = readFileSync(file, 'utf8');
    if (diagnostics) logProtected(diagnostics);
    return true;
  } catch {
    return false;
  }
}

function main() {
  const [file, status, base, head, artifact, diagnostics, expectedVersion, stylingMode] = process.argv.slice(2);
  const result = logDiagnostics(diagnostics)
    ? retainArtifact(validatedResult(file, status, base, head, expectedVersion, stylingMode), artifact, base, head)
    : { label: 'Audit execution error', reason: 'Cannot read audit diagnostics.', exit: 2 };
  logSummary(summarize(result));
  if (result.report) logProtected(JSON.stringify(result.report, null, 2));
  if (result.exit) console.log('::error::' + result.reason);
  else if (result.label !== 'Clean') console.log('::warning::Fallow ' + result.label + '. Review the audit report.');
  process.exitCode = result.exit;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
