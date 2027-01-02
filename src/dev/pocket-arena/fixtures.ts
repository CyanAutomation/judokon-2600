import type { Judoka, StatKey } from "../../api/types";
import { createMatch, selectStat, type GameMode, type Match, type MatchResult, type Outcome } from "../../game/game";

export type PreviewScenario = "quick-start" | "battle" | "win" | "loss" | "draw" | "complete" | "loading" | "pending" | "error" | "notice" | "long-names";
export type PreviewScreen = "quick-start" | "battle" | "result" | "complete";

export interface PreviewHistoryItem {
  roundNumber: number;
  stat: StatKey;
  outcome: Outcome;
  playerValue: number;
  opponentValue: number;
  opponentName: string;
}

export interface PocketPreviewState {
  scenario: PreviewScenario;
  screen: PreviewScreen;
  mode: GameMode;
  target: 3 | 5 | 10;
  division: "absolute" | "weight";
  weightClass: string;
  match: Match;
  result: MatchResult | null;
  pending: boolean;
  pendingStat: StatKey | null;
  loading: boolean;
  errorMessage: string;
  notice: string;
  soundEnabled: boolean;
  history: PreviewHistoryItem[];
}

export const pocketPlayer: Judoka = {
  id: "pocket-player",
  slug: "ryoko-tani",
  firstname: "Ryoko",
  surname: "Tani",
  country: "Japan",
  countryCode: "JP",
  weightClass: "48",
  rarity: "Legendary",
  stats: { power: 9, speed: 7, technique: 8, kumikata: 9, newaza: 5 }
};

export const pocketOpponent: Judoka = {
  id: "pocket-opponent",
  slug: "denis-vieru",
  firstname: "Denis",
  surname: "Vieru",
  country: "Moldova",
  countryCode: "MD",
  weightClass: "66",
  rarity: "Rare",
  stats: { power: 6, speed: 9, technique: 8, kumikata: 8, newaza: 4 }
};

const longNamePlayer: Judoka = {
  ...pocketPlayer,
  id: "pocket-long-player",
  firstname: "Alexandria Catherine",
  surname: "Williams-Suzuki"
};

const longNameOpponent: Judoka = {
  ...pocketOpponent,
  id: "pocket-long-opponent",
  firstname: "Giulia Cristina dos Santos",
  surname: "Pereira"
};

const initialHistory: PreviewHistoryItem[] = [
  { roundNumber: 1, stat: "power", outcome: "player", playerValue: 9, opponentValue: 6, opponentName: "Mikaela Shiffrin" },
  { roundNumber: 2, stat: "speed", outcome: "opponent", playerValue: 7, opponentValue: 9, opponentName: "Mikaela Shiffrin" }
];

const completeHistory: PreviewHistoryItem[] = [
  { roundNumber: 1, stat: "power", outcome: "player", playerValue: 9, opponentValue: 6, opponentName: "Denis Vieru" },
  { roundNumber: 2, stat: "speed", outcome: "opponent", playerValue: 7, opponentValue: 9, opponentName: "Denis Vieru" },
  { roundNumber: 3, stat: "technique", outcome: "draw", playerValue: 8, opponentValue: 8, opponentName: "Denis Vieru" },
  { roundNumber: 4, stat: "kumikata", outcome: "player", playerValue: 9, opponentValue: 8, opponentName: "Denis Vieru" },
  { roundNumber: 5, stat: "newaza", outcome: "player", playerValue: 5, opponentValue: 4, opponentName: "Denis Vieru" }
];

function matchFor(
  mode: GameMode = "classic",
  target: 3 | 5 | 10 = 3,
  scores = { player: 0, opponent: 0 },
  matchNumber = 1,
  player: Judoka = pocketPlayer,
  opponent: Judoka = pocketOpponent
): Match {
  return createMatch(player, opponent, target, matchNumber, scores, mode, null);
}

function resolved(state: PocketPreviewState, stat: StatKey, screen: PreviewScreen): PocketPreviewState {
  const result = selectStat(state.match, stat);
  const history = [
    ...state.history,
    {
      roundNumber: state.match.matchNumber,
      stat,
      outcome: result.outcome,
      playerValue: result.playerValue,
      opponentValue: result.opponentValue,
      opponentName: `${state.match.opponent.firstname} ${state.match.opponent.surname}`
    }
  ];
  return { ...state, screen, result, match: result.match, history };
}

function base(scenario: PreviewScenario): PocketPreviewState {
  return {
    scenario,
    screen: "quick-start",
    mode: "classic",
    target: 3,
    division: "absolute",
    weightClass: "-66",
    match: matchFor(),
    result: null,
    pending: false,
    pendingStat: null,
    loading: false,
    errorMessage: "",
    notice: "",
    soundEnabled: false,
    history: []
  };
}

export function isPreviewScenario(value: string | null): value is PreviewScenario {
  return value !== null && ["quick-start", "battle", "win", "loss", "draw", "complete", "loading", "pending", "error", "notice", "long-names"].includes(value);
}

function battleSample(): PocketPreviewState {
  const state = base("battle");
  state.screen = "battle";
  state.match = matchFor("classic", 3, { player: 1, opponent: 1 });
  state.history = [...initialHistory];
  return state;
}

function loadingSample(): PocketPreviewState {
  const state = base("loading");
  state.loading = true;
  return state;
}

function errorSample(): PocketPreviewState {
  const state = base("error");
  state.errorMessage = "Sample matchup unavailable. Retry the synthetic draw.";
  return state;
}

function pendingSample(): PocketPreviewState {
  const state = battleSample();
  state.pending = true;
  state.pendingStat = "power";
  return state;
}

function noticeSample(): PocketPreviewState {
  const state = battleSample();
  state.notice = "Sample notification · opponent intel refreshed.";
  return state;
}

function longNamesSample(): PocketPreviewState {
  const state = battleSample();
  state.match = matchFor("classic", 3, { player: 1, opponent: 1 }, 3, longNamePlayer, longNameOpponent);
  state.history = [];
  return state;
}

function completeSample(): PocketPreviewState {
  const state = base("complete");
  state.screen = "complete";
  state.mode = "classic";
  state.match = matchFor("classic", 3, { player: 2, opponent: 1 }, 5);
  state.history = [...completeHistory.slice(0, 4)];
  return resolved(state, "newaza", "complete");
}

const scenarioBuilders: Record<PreviewScenario, () => PocketPreviewState> = {
  "quick-start": () => base("quick-start"),
  battle: battleSample,
  win: () => resolved(battleSample(), "power", "result"),
  loss: () => resolved(battleSample(), "speed", "result"),
  draw: () => resolved(battleSample(), "technique", "result"),
  complete: completeSample,
  loading: loadingSample,
  pending: pendingSample,
  error: errorSample,
  notice: noticeSample,
  "long-names": longNamesSample
};

/** Build deterministic sample data without reading or writing player or session state. */
export function createPocketPreviewState(scenario: PreviewScenario = "quick-start"): PocketPreviewState {
  return scenarioBuilders[scenario]();
}

export function outcomeLabel(outcome: Outcome): string {
  if (outcome === "player") return "Round won";
  if (outcome === "opponent") return "Round lost";
  return "Round draw";
}

export function matchResultLabel(outcome: Outcome): string {
  if (outcome === "player") return "Match won";
  if (outcome === "opponent") return "Match lost";
  return "Match draw";
}
