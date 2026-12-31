# Instructions for coding agents

## Player-facing changes

- Use Node 26 and run `npm run check` and `npm run test:e2e`. Install both test engines with `npx playwright install --with-deps chromium webkit`.
- Keep the compact and modern iPhone WebKit projects passing. Start in the named touch profile before navigation and drive the player flow by touch. Desktop resizing alone does not count. Add a regression for the affected screen or interaction, not just a screenshot.
- For layout or controls, play a short match on the Vercel Preview in real iPhone Safari. Check that setup and battle controls are reachable with the address bar visible, that the home indicator and notifications do not cover actions, and that scrolling does not hide the next action. If installed-PWA behaviour changes, check Home Screen mode as well.
- In the PR, list the device or emulation profiles and flows actually run, and link the CI report or attach screenshots of affected states. If a physical iPhone was not used, say **iPhone Safari not verified**. Do not describe Playwright WebKit or the iOS Simulator as a physical-device check.

## Fallow changed-code audit pilot

- Use the repository's supported Node version and install locked dependencies with `npm ci`.
- After staging JavaScript or TypeScript changes, run `npm run fallow:staged` before committing. Fix or explain introduced findings and report the result in the PR. Treat tooling errors as unverified, not a pass.
- Before declaring a PR ready, set `TARGET_BRANCH` from the actual PR target, not an assumed default. Run `git fetch --no-tags origin "refs/heads/$TARGET_BRANCH"`; only if the fetch succeeds, resolve `target="$(git rev-parse --verify 'FETCH_HEAD^{commit}')"` and `base="$(bash scripts/resolve-fallow-merge-base.sh "$target")"`, then run `npm run fallow:audit -- --base "$base" --gate new-only --format json --quiet` with stderr and the process exit status preserved. The CI reporter must validate the report against full `base` and `HEAD` SHAs and expected version `4.0.1`. If the target is missing, fetch fails, the merge base is ambiguous or unresolved, or the audit is invalid/degraded, report it as unverified. The full-branch audit includes committed changes that a staged-only audit misses. Review and report the actual verdict (clean, warnings, introduced findings, or execution error); never infer a clean audit from a green CI result.
- Fallow is pinned exactly to 4.0.1 in the npm lockfile. Its v4 config was migrated with `--preserve-v3-defaults`; CI validates genuine 3.59.1 and 4.0.1 report fixtures while requiring the installed CLI, package, and lockfile to agree on 4.0.1. The `Fallow changed-code audit` workflow requires one full merge base and an exact full PR head, then retains a bounded validated report for 7 days. A validated v4.0.1 `new-only` fail returns exit 1; pass and warn return 0. Inherited debt and existing/test-file findings remain advisory. Tool, installation, comparison, malformed/degraded analysis, version/exit mismatch, and artifact failures return a CI error. Open the report and address or explain introduced findings without weakening coverage.
- Before the check is required, roll back the pilot by reverting its narrow PR; do not bypass the check. After adding `Fallow changed-code audit` to a required-check ruleset, prefer an advisory-only rollback PR that restores fail reports to exit 0 while retaining the exact `Fallow changed-code audit` job/check name. Do not revert this PR alone after activation because that restores the old check name. If ruleset removal is necessary, coordinate it to remove only `Fallow changed-code audit` while preserving every pre-existing required check; never use a bypass.
- Do not auto-fix, broaden exclusions or suppress findings to clear this audit. Preserve existing tests and checks.

## Programmatic capability parity

- Every meaningful user-visible data read or domain action should have a documented, typed, tested programmatic equivalent where appropriate. Keep UI, CLI, and API callers on shared domain logic and existing validation and authorization.
- Do not weaken authorization or expose privileged operations outside the existing trust boundary.
- Preserve the existing Budokon catalogue client and same-origin optional `/api/tactical-assessment` path. Respect the documented service-worker network exclusions and insight payload minimization; do not send judoka IDs, stat values, replay seeds, browser storage, or hidden opponent values to the optional endpoint.
- New features should demonstrate parity or document a concise rationale; do not add endpoints for presentation-only behavior.
