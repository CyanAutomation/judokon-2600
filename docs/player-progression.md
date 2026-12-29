# Player progression API and storage

## Player XP rules

The progression domain is separate from the match score and from Champion mode's round-win streak. `src/game/progression.ts` exports a deterministic, side-effect-free `calculateMatchReward()` function and the typed `PlayerProfile` and `ProgressionStore` contracts.

For a completed match:

```text
total XP = 5 completion XP + (10 × player round wins) + (5 × target if the player won)
```

The stored result is the authoritative completed match score. Losses and draws receive completion XP plus XP for actual player round wins. A quit or abandoned match is never submitted to the store. A replay uses the same seed when requested but receives a distinct match ID.

The profile reports completed matches, wins, losses, draws, win rate, current match-win streak, and best match-win streak. Win rate is `wins / completedMatches`; losses and draws are in the denominator. It is `null` when there are no completed matches. A loss or draw resets the current match-win streak. The best streak is retained until progression reset.

## Typed API

- `CompletedMatchInput` carries a unique `matchId`, the profile `profileEpoch` captured at match start, target, final scores, and winner.
- `calculateMatchReward()` returns the itemized completion, round-win, victory-bonus, and total XP without storage access.
- `ProgressionStore.read()` returns a safe profile snapshot and availability status.
- `ProgressionStore.recordCompletedMatch()` records an outcome once per match ID and returns `recorded`, `already-recorded`, `stale-profile`, `invalid-input`, `unavailable`, or `limit-reached`.
- `ProgressionStore.reset()` starts a new profile generation and clears its match records.
- `recordFinishedMatch()` is the shared adapter from a terminal `Match` to the store input. Rendering never calculates or awards XP.

The interface is deliberately small so another store can replace the browser implementation while reusing the reward model and profile shape. The current implementation is synchronous because it reads only browser storage; an account-backed adapter would need asynchronous bootstrap and write handling.

## Browser storage and consistency

The profile is anonymous and stored on the current site origin. The epoch is stored at `judokon.playerProgression.epoch.v1`; each completed match is a compact, uniquely keyed record under `judokon.playerProgression.match.v1:`. The aggregate is derived from those records. No judoka data, stat values, replay seed, or round history is copied into the profile.

Unique record keys let distinct completed matches in separate tabs be retained without rewriting one shared aggregate. Repeated completion with the same match ID finds the existing record and does not add XP twice. A reset changes the profile epoch; sessions started before that reset are rejected as stale. Browser storage provides no compare-and-swap, so if cloned tabs complete the *same* match ID with conflicting outcomes at precisely the same time, one record remains and its summary may reflect the last write. This cannot create two credits. Different match IDs do not share that write path.

The current profile is limited to 5,000 completed match records. When full, the store does not evict IDs needed for idempotency; it declines new progression awards and tells the player to reset the profile. If storage is blocked or quota is exhausted, the match still completes and the result explains that XP could not be saved. Clearing site data removes the profile. Reset removes progression records and does not modify game preferences.

Invalid completion inputs return `invalid-input` with no reward and never write a record. The pure `calculateMatchReward()` function continues to throw on invalid scoring data so callers that use the domain calculation directly cannot mistake malformed input for a valid zero-value reward.

Saved active matches use a version 2 session payload and keep the match ID and profile epoch separate from the replay seed and per-round `matchNumber`. Version 1 in-progress sessions receive a fresh identity when resumed. Version 1 sessions already at `matchOver` have no progression identity and are not awarded XP retroactively. A terminal version 2 session can safely retry its idempotent record after reload.

## API boundary

No HTTP API was added. Player progression is browser-local by design, so adding a server route would introduce network and persistence behavior that this version does not need. Existing Budokon catalogue requests and the tactical-assessment endpoint keep their current contracts. The optional tactical-assessment request does not receive the profile, match ID, replay seed, local storage, hidden stats, or match history.

Future extension points include a separately designed asynchronous store, opt-in account synchronization, and achievements. They are not implemented here. XP is not currency and cannot unlock buffs or alter match rules.

## UI snapshots

- [Desktop match result and XP reward](assets/review/player-xp-match-end-desktop.png)
- [Mobile match result and XP reward](assets/review/player-xp-match-end-mobile.png)
- [Desktop replay state](assets/review/player-xp-replay-desktop.png)
- [Desktop player profile](assets/review/player-xp-profile-desktop.png)
- [Mobile player profile](assets/review/player-xp-profile-mobile.png)
- [Mobile reset confirmation](assets/review/player-xp-reset-confirmation-mobile.png)
