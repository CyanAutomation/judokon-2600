import { describe, expect, it } from "vitest";
import { createMatch, selectStat } from "./game";
import { parseSavedMatch, stringifySavedMatch, type SavedMatch } from "./session";
import type { Judoka } from "../api/types";

const player: Judoka = { id: "player", slug: "player", firstname: "Player", surname: "One", country: "Testland", countryCode: "TT", weightClass: "-73", stats: { power: 9, speed: 4, technique: 5, kumikata: 6, newaza: 7 } };
const opponent: Judoka = { ...player, id: "opponent", slug: "opponent", firstname: "Opponent", surname: "Two" };
const result = selectStat(createMatch(player, opponent, 3), "power");
const validSavedMatch: SavedMatch = {
  version: 2,
  matchId: "match-1",
  profileEpoch: "initial",
  match: result.match,
  result,
  history: [{ outcome: "player", stat: "power", roundNumber: 1 }],
  activeSeed: "replay-seed",
  activeWeight: "-73",
  drawBuffer: [opponent]
};

function invalidSavedMatch(mutator: (saved: Record<string, unknown>) => void): string {
  const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
  mutator(saved);
  return JSON.stringify(saved);
}

describe("saved matches", () => {
  it("migrates legacy completed sessions without an awardable match identity", () => {
    const legacy = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
    legacy.version = 1;
    delete legacy.matchId;
    delete legacy.profileEpoch;

    expect(parseSavedMatch(JSON.stringify(legacy))).toMatchObject({ version: 2, matchId: null, profileEpoch: null });
  });

  it("rejects a version 2 session with only half of a progression identity", () => {
    const invalid = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
    invalid.matchId = null;
    expect(parseSavedMatch(JSON.stringify(invalid))).toBeNull();
  });

  it("preserves a match ID when storage was unavailable at match start", () => {
    const unavailableProfile = { ...validSavedMatch, profileEpoch: null };
    expect(parseSavedMatch(stringifySavedMatch(unavailableProfile))).toMatchObject({ matchId: "match-1", profileEpoch: null });
  });

  it("round-trips an active match, result history, and prefetched judoka", () => {
    expect(parseSavedMatch(stringifySavedMatch(validSavedMatch))).toEqual(validSavedMatch);
  });

  it.each([
    { scenario: "malformed JSON", value: stringifySavedMatch(validSavedMatch).slice(0, -1) },
    { scenario: "unsupported version", value: invalidSavedMatch(saved => { saved.version = 3; }) },
    { scenario: "invalid match", value: invalidSavedMatch(saved => { (saved.match as Record<string, unknown>).phase = "finished"; }) },
    { scenario: "invalid saved result stat", value: invalidSavedMatch(saved => { (saved.result as Record<string, unknown>).stat = "stamina"; }) },
    { scenario: "invalid saved result outcome", value: invalidSavedMatch(saved => { (saved.result as Record<string, unknown>).outcome = "winner"; }) },
    { scenario: "invalid saved result value", value: invalidSavedMatch(saved => { (saved.result as Record<string, unknown>).playerValue = "nine"; }) },
    { scenario: "invalid saved result match", value: invalidSavedMatch(saved => { ((saved.result as Record<string, unknown>).match as Record<string, unknown>).phase = "finished"; }) },
    { scenario: "invalid history item", value: invalidSavedMatch(saved => { (saved.history as Array<Record<string, unknown>>)[0].stat = "stamina"; }) },
    { scenario: "invalid seed", value: invalidSavedMatch(saved => { saved.activeSeed = 42; }) },
    { scenario: "invalid weight", value: invalidSavedMatch(saved => { saved.activeWeight = 73; }) },
    { scenario: "invalid draw-buffer judoka", value: invalidSavedMatch(saved => {
      const judoka = (saved.drawBuffer as Array<Record<string, unknown>>)[0];
      (judoka.stats as Record<string, unknown>).power = "nine";
    }) },
    { scenario: "null storage input", value: null },
    { scenario: "empty storage input", value: "" }
  ])("rejects $scenario", ({ value }) => {
    expect(parseSavedMatch(value)).toBeNull();
  });

  describe("validation schema edge cases", () => {
    it("accepts valid match with null result", () => {
      const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
      saved.result = null;
      expect(parseSavedMatch(JSON.stringify(saved))).not.toBeNull();
    });

    it("rejects match with invalid scores (non-numeric)", () => {
      const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
      (saved.match as Record<string, unknown>).scores = { player: "zero", opponent: 0 };
      expect(parseSavedMatch(JSON.stringify(saved))).toBeNull();
    });

    it("rejects match with missing score field", () => {
      const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
      const match = saved.match as Record<string, unknown>;
      delete (match.scores as Record<string, unknown>).player;
      expect(parseSavedMatch(JSON.stringify(saved))).toBeNull();
    });

    it("rejects history with invalid outcome", () => {
      const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
      (saved.history as Array<Record<string, unknown>>)[0].outcome = "tie";
      expect(parseSavedMatch(JSON.stringify(saved))).toBeNull();
    });

    it("rejects history with non-integer roundNumber", () => {
      const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
      (saved.history as Array<Record<string, unknown>>)[0].roundNumber = 1.5;
      expect(parseSavedMatch(JSON.stringify(saved))).toBeNull();
    });

    it("accepts empty history", () => {
      const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
      saved.history = [];
      expect(parseSavedMatch(JSON.stringify(saved))).not.toBeNull();
    });

    it("rejects draw buffer with invalid judoka", () => {
      const saved = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
      (saved.drawBuffer as Array<Record<string, unknown>>)[0].id = 123;
      expect(parseSavedMatch(JSON.stringify(saved))).toBeNull();
    });
  });
});


describe("match timing session compatibility", () => {
  it("migrates version 1 matches without inventing timestamps", () => {
    const legacy = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
    delete (legacy.match as Record<string, unknown>).timing;
    delete ((legacy.result as Record<string, unknown>).match as Record<string, unknown>).timing;

    const parsed = parseSavedMatch(JSON.stringify(legacy));
    expect(parsed?.match?.timing).toBeNull();
    expect(parsed?.result?.match.timing).toBeNull();
  });

  it("rejects invalid match timing metadata", () => {
    const invalid = JSON.parse(stringifySavedMatch(validSavedMatch)) as Record<string, unknown>;
    (invalid.match as Record<string, unknown>).timing = {
      startedAt: "2026-12-13T12:00:00.000Z",
      endedAt: null,
      timeLimitMs: -1,
      playTimeMs: null
    };

    expect(parseSavedMatch(JSON.stringify(invalid))).toBeNull();
  });
});
