# Instructions for coding agents

## Player-facing changes

- Use Node 26 and run `npm run check` and `npm run test:e2e`. Install both test engines with `npx playwright install --with-deps chromium webkit`.
- Keep the compact and modern iPhone WebKit projects passing. Start in the named touch profile before navigation and drive the player flow by touch. Desktop resizing alone does not count. Add a regression for the affected screen or interaction, not just a screenshot.
- For layout or controls, play a short match on the Vercel Preview in real iPhone Safari. Check that setup and battle controls are reachable with the address bar visible, that the home indicator and notifications do not cover actions, and that scrolling does not hide the next action. If installed-PWA behaviour changes, check Home Screen mode as well.
- In the PR, list the device or emulation profiles and flows actually run, and link the CI report or attach screenshots of affected states. If a physical iPhone was not used, say **iPhone Safari not verified**. Do not describe Playwright WebKit or the iOS Simulator as a physical-device check.

## Fallow changed-code audit (advisory)

- Use the repository's supported Node version and install locked dependencies with `npm ci`.
- After staging JavaScript or TypeScript changes, run `npm run fallow:staged` before committing. Fix or explain introduced findings and report the result in the PR. Treat tooling errors as unverified, not a pass.
- Before declaring a PR ready, set `TARGET_BRANCH` from the actual PR target, not an assumed default. Run `git fetch --no-tags origin "refs/heads/$TARGET_BRANCH"`; only if the fetch succeeds, resolve the full branch comparison with `base="$(git merge-base HEAD FETCH_HEAD)"`, then run `npm run fallow:audit -- --base "$base" --gate new-only --format json`. If the target is missing, fetch fails, or the base is empty or cannot be resolved, stop and report the audit as unverified. The full-branch audit includes committed changes that a staged-only audit misses. Review and report the actual verdict (clean, warnings, introduced findings, or execution error); never infer a clean audit from a green advisory job.
- Fallow is pinned exactly to 3.59.1 in the npm lockfile. CI retains a 7-day validated, bounded report with exact comparison revisions. Valid findings remain advisory; tool, installation, comparison, malformed/degraded analysis, and artifact failures are CI errors. Open the report and address or explain new/worsened findings without weakening coverage.
- Do not auto-fix, broaden exclusions or suppress findings to clear this audit. Preserve existing tests and checks. The PR audit is advisory.
