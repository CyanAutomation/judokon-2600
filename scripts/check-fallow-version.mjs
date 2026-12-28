import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const expectedVersion = '4.0.1';
const platforms = [
  'darwin-arm64', 'darwin-x64', 'linux-arm64-gnu', 'linux-arm64-musl',
  'linux-x64-gnu', 'linux-x64-musl', 'win32-arm64-msvc', 'win32-x64-msvc',
].map(platform => '@fallow-cli/' + platform);

function reportedCliVersion(output) {
  return output.match(/^fallow (\d+\.\d+\.\d+)$/m)?.[1];
}

function signedCliVersion(output) {
  return output.match(/^verified: yes .*fallow (\d+\.\d+\.\d+) signed$/m)?.[1];
}

function hasExpectedVersionAttestation(output) {
  return reportedCliVersion(output) === expectedVersion
    && signedCliVersion(output) === expectedVersion;
}

function verifyCli() {
  const cliOutput = execFileSync('./node_modules/.bin/fallow', ['--version'], { encoding: 'utf8' });
  if (!hasExpectedVersionAttestation(cliOutput)) {
    throw new Error('The local Fallow CLI is not verified at the expected version.');
  }
}

function loadJson(url) {
  return JSON.parse(readFileSync(url, 'utf8'));
}

function requireInstalledVersion(installedPackage) {
  if (installedPackage.version === expectedVersion) return;
  throw new Error('The installed Fallow package and root lock entry do not match the expected version.');
}

function requireLockedVersion(lock) {
  if (lock.packages?.['node_modules/fallow']?.version === expectedVersion) return;
  throw new Error('The installed Fallow package and root lock entry do not match the expected version.');
}

function readLock() {
  const installedPackage = loadJson(new URL('../node_modules/fallow/package.json', import.meta.url));
  const lock = loadJson(fileURLToPath(new URL('../package-lock.json', import.meta.url)));
  requireInstalledVersion(installedPackage);
  requireLockedVersion(lock);
  return lock;
}

function hasExpectedTarball(resolved, name) {
  const filename = name.slice('@fallow-cli/'.length);
  return typeof resolved === 'string'
    && resolved.endsWith('/' + name + '/-/' + filename + '-' + expectedVersion + '.tgz');
}

function hasIntegrity(integrity) {
  return typeof integrity === 'string' && integrity.startsWith('sha512-');
}

function hasLockedPlatform(lock, name) {
  const entry = lock.packages['node_modules/' + name] ?? {};
  return entry.version === expectedVersion
    && hasExpectedTarball(entry.resolved, name)
    && hasIntegrity(entry.integrity);
}

function verifyPlatforms(lock) {
  const lockedPlatforms = Object.keys(lock.packages ?? {}).filter(name => name.startsWith('node_modules/@fallow-cli/'));
  const completeSet = lockedPlatforms.length === platforms.length
    && platforms.every(name => hasLockedPlatform(lock, name));
  if (!completeSet) {
    throw new Error('The optional Fallow platform packages are not all locked at the expected version.');
  }
}

function verify() {
  verifyCli();
  verifyPlatforms(readLock());
}

try {
  verify();
  console.log('Verified signed Fallow 4.0.1 and all eight locked platform packages.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Fallow version verification failed.');
  process.exitCode = 2;
}
