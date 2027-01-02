# Pocket Arena prototype · Phase 1

This is a standalone, interactive design prototype for the portrait-first handheld battle experience. It does not replace the live layout or start production matches.

## Prototype boundaries

- Open `pocket-preview.html` from the Vite development server. It is not an input to the production build, and its module refuses to run outside development mode.
- The prototype uses fixed synthetic judoka and keeps all preview state in memory. It does not access browser storage, the Budokon API, PWA registration, progression storage, or user XP.
- Stat resolution and round advancement call the existing `selectStat`, `createMatch`, and `nextMatch` domain functions. The sample XP card is display-only.
- Screen markup reuses the existing `surface`, radio and stat choice, action button, and fighter detail primitives. The preview adds a separate composition and responsive stylesheet without changing live gameplay templates.
- The developer toolbar provides Auto, Phone, Tablet, and Desktop dimensions, portrait/landscape, density and text size options, plus synthetic sample states. Presets change actual CSS container dimensions; they do not scale a screenshot or spoof a user agent. Auto fills its available width and height, then selects compact spacing for short containers.

## Screenshots

These PNGs were captured from real Chromium pages at the named CSS viewport sizes. The Playwright report also attaches them under the browser-smoke artifact.

### Quick Start

![Quick Start at 375 by 570](assets/review/pocket-arena/quick-start-375x570.png)

![Quick Start at 390 by 844](assets/review/pocket-arena/quick-start-390x844.png)

![Quick Start at compact 320 by 568](assets/review/pocket-arena/quick-start-320x568.png)

![Quick Start at tablet size 768 by 1024](assets/review/pocket-arena/quick-start-768x1024.png)

![Quick Start on desktop at 1365 by 900](assets/review/pocket-arena/quick-start-1365x900.png)

### Battle and resolved round

![Battle at 320 by 568](assets/review/pocket-arena/battle-320x568.png)

![Battle at 375 by 570](assets/review/pocket-arena/battle-375x570.png)

![Battle at 390 by 844](assets/review/pocket-arena/battle-390x844.png)

![Battle in landscape at 844 by 390](assets/review/pocket-arena/battle-844x390.png)

![Battle at tablet size 768 by 1024](assets/review/pocket-arena/battle-768x1024.png)

![Battle at desktop size 1365 by 900](assets/review/pocket-arena/battle-1365x900.png)

#### Top-stat emphasis comparison

The recommended cue is a 16px filled star in the upper-right tile corner, paired with a solid green border and inset highlight. It keeps tied highest stats equal, makes them easy to pick out at a glance, and leaves the other cards quieter. The star marks the player's highest stat rating; it does not predict the round result. The earlier lower-left position is retained as a real screenshot for comparison. Tile geometry and hit areas are identical between the two star positions and the border-only variant.

| Viewport | Earlier lower-left star | Recommended upper-right star + border | Border only |
| --- | --- | --- | --- |
| 320×568 | [Open screenshot](assets/review/pocket-arena/battle-320x568-star-lower-left.png) | [Open screenshot](assets/review/pocket-arena/battle-320x568-star-cue.png) | [Open screenshot](assets/review/pocket-arena/battle-320x568-border-only-cue.png) |
| 390×844 | [Open screenshot](assets/review/pocket-arena/battle-390x844-star-lower-left.png) | [Open screenshot](assets/review/pocket-arena/battle-390x844-star-cue.png) | [Open screenshot](assets/review/pocket-arena/battle-390x844-border-only-cue.png) |
| 844×390 landscape | — | [Open screenshot](assets/review/pocket-arena/battle-844x390-star-cue.png) | [Open screenshot](assets/review/pocket-arena/battle-844x390-border-only-cue.png) |

![Resolved win at 390 by 844](assets/review/pocket-arena/result-win-390x844.png)

![Resolved loss at 390 by 844](assets/review/pocket-arena/result-loss-390x844.png)

![Resolved draw at 390 by 844](assets/review/pocket-arena/result-draw-390x844.png)

![Completed match and sample XP at 390 by 844](assets/review/pocket-arena/match-complete-390x844.png)

### Adaptation samples

[Loading · 390×844](assets/review/pocket-arena/loading-390x844.png) · [Opponent pending · 375×570](assets/review/pocket-arena/pending-375x570.png) · [Load error · 390×844](assets/review/pocket-arena/error-390x844.png) · [Notification · 320×568](assets/review/pocket-arena/notification-320x568.png) · [Long fighter names · 390×844](assets/review/pocket-arena/battle-long-names-390x844.png)

## Phase 2 integration recommendation

Keep the live orchestration and match rules as the authority. Promote the shared screen pieces into `src/ui/` and have both the prototype harness and production `renderApp` compose those same typed components from `Match`, `MatchResult`, and the existing `GameState`. Map Quick Start into the current setup state and keep the staged setup available through the Edit disclosure. Connect stat taps to the existing resolver and `resolve` orchestration so opponent values remain hidden until commitment, pending work stays out of persisted state, and the current busy-operation guards remain in force.

Use the existing match lifecycle for next round, match completion, replay, and progression. Keep `recordFinishedMatch` as the one-time XP authority, retain a new match identity on replay, preserve the active replay seed and its dataset-version caveat, and award no XP for quitting. Keep the existing service worker and install/update flow unchanged. The standalone preview must stay absent from `dist` and the PWA precache.

## Phase 2 acceptance criteria

- Marc approves the visual direction before the prototype is integrated into the live layout or merged.
- Quick Start shows both modes, current settings with an Edit affordance, the compact XP summary, and one dominant Play now action. Existing staged setup remains reachable.
- Battle keeps the scoreboard, both names and rarity labels, one-line top-two intel, and five clear stat targets visible. Opponent values remain absent from visible and accessible content until the player's commitment resolves.
- The result screen preserves the same fighters and score, presents both compared values with an explicit win, loss, or draw, and puts a full-width Next Round action within reach.
- Completed-match XP is awarded once for the real match identity. Replay follows the existing seed/replay behavior and uses a fresh identity. Quit follows the existing undo behavior and earns no XP.
- The 320×568, 375×570, 390×844, 844×390, tablet, and desktop browser cases pass with real hit testing, no horizontal overflow, safe-area padding, keyboard access, and usable 200% text size.
- Existing Chromium and WebKit gameplay smoke coverage, PWA/offline behavior, lint, type checks, unit tests, and the Fallow changed-code gate pass. Test evidence distinguishes emulated WebKit from a physical-device check.

## Verification notes

The preview browser tests exercise all five stat choices with real hit-point checks, assert the final stat target is in the lower thumb zone at 390×844, and verify Quick Start and Next Round at compact portrait and short landscape sizes without scrolling. The top-stat cue regression checks tied stats, non-best stats, accessible context, keyboard focus and activation, pressed and disabled states, and compares the star and border-only treatments at 320×568, 390×844, and 844×390. A 200% text test confirms the result action remains reachable by natural scrolling. The suite also covers replay, loading, pending, error, notification, long-name, and developer control states, and asserts empty local/session storage and no API requests.

The fresh glyph revision's local preview suite used system Chromium at `/usr/bin/chromium` and passed 25/25 tests; it wrote the screenshots linked above. Playwright WebKit is not installed in this workspace. The named `pocket-preview-webkit` project runs the same preview matrix in the repository's hosted Chromium and WebKit browser-smoke job, which uploads the report and screenshots. **iPhone Safari not verified.**

The full PR Fallow v4.0.1 audit against `main` returns `warn` (75 findings across 40 changed files). Its 39 `css-dead-surface` findings split into 10 introduced preview classes and 29 existing classes in `src/style.css`. The 10 preview findings are static-scanner false positives: `templates.ts` and the shared `ui/buttons.ts` primitive emit these classes in generated markup, including the parameterized `outcome-${result.outcome}` and `rarity-${rarity}` forms; the real browser screenshots and preview tests exercise the rendered screens. The other 29 surface warnings, all 32 selector-complexity advisories, one duplicate-block warning, and one token-drift warning are in the production stylesheet and attributed to `main`. Fallow reports no introduced selector-complexity warning. Its two test complexity advisories are also attributed to `main`.

The separate `weakened-test` diff-risk warning for `.fallowrc.json`'s `supportEntry` remains visible: it keeps the standalone preview entry in Fallow's analysis even though that entry is intentionally absent from production imports and output. No finding is suppressed and no Fallow threshold is weakened. The staged audit for this follow-up exited successfully with no introduced findings; against the previous draft head, it classifies the 10 existing preview surface warnings as inherited.
