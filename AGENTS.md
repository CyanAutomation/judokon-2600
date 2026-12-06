# Instructions for coding agents

## Player-facing changes

- Use Node 26 and run `npm run check` and `npm run test:e2e`. Install both test engines with `npx playwright install --with-deps chromium webkit`.
- Keep the compact and modern iPhone WebKit projects passing. Start in the named touch profile before navigation and drive the player flow by touch. Desktop resizing alone does not count. Add a regression for the affected screen or interaction, not just a screenshot.
- For layout or controls, play a short match on the Vercel Preview in real iPhone Safari. Check that setup and battle controls are reachable with the address bar visible, that the home indicator and notifications do not cover actions, and that scrolling does not hide the next action. If installed-PWA behaviour changes, check Home Screen mode as well.
- In the PR, list the device or emulation profiles and flows actually run, and link the CI report or attach screenshots of affected states. If a physical iPhone was not used, say **iPhone Safari not verified**. Do not describe Playwright WebKit or the iOS Simulator as a physical-device check.
