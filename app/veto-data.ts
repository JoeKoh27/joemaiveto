export type Difficulty = "BASIC" | "ADVANCED" | "EXPERT" | "MASTER" | "Re:MASTER" | "UNKNOWN";
export type OverlayTheme = "purple" | "blue" | "cyan" | "red" | "orange" | "dark";
export type OverlayMode = "pool" | "results" | "roulette";
export type Song = { id: string; title: string; artist: string; level: string; difficulty?: Difficulty; type?: string; version?: string; bpm?: number; imageUrl?: string; rouletteWeight?: number; intentionalBlankTitle?: boolean };
export type Result = { songId: string; player: 1 | 2; action: "ban" | "pick"; eventId?: string; skipped?: boolean };
export type Phase = { player: 1 | 2; action: "ban" | "pick" };
export type MatchState = { event: string; round: string; logoUrl?: string; player1: string; player2: string; noBan: boolean; player1Bans: number; player2Bans: number; player1Picks: number; player2Picks: number; firstBanPlayer: 1 | 2; firstPickPlayer: 1 | 2; timerEnabled: boolean; banTimerSeconds: number; pickTimerSeconds: number; overlayTheme: OverlayTheme; overlayMode: OverlayMode; roundStarted: boolean; phaseStartedAt: number; rouletteStartedAt: number; rouletteRunId: string; rouletteWinnerId: string; rouletteSequence: string[]; updatedAt: number; phase: number; results: Result[]; undoneResults: Result[]; songs: Song[] };
export const DEFAULT_LOGO_URL = "/default-tournament-logo.png";

export const SONGS: Song[] = [
  { id: "nightfall", title: "Nightfall", artist: "NOMA", level: "14+", type: "DX" },
  { id: "quantum-drive", title: "Quantum Drive", artist: "Kobaryo", level: "14", type: "STD" },
  { id: "heavens-gate", title: "Heaven's Gate", artist: "M2U", level: "13+", type: "DX" },
  { id: "last-samurai", title: "Last Samurai", artist: "Laur", level: "14+", type: "DX" },
  { id: "sunrise-echo", title: "Sunrise Echo", artist: "xi", level: "14", type: "STD" },
  { id: "prism-spiral", title: "Prism Spiral", artist: "t+pazolite", level: "13+", type: "DX" },
  { id: "azure-vortex", title: "Azure Vortex", artist: "USAO", level: "14+", type: "DX" },
  { id: "fireworks", title: "Fireworks", artist: "REDALiCE", level: "14", type: "STD" },
];

export function buildPhases(match: Pick<MatchState, "noBan" | "player1Bans" | "player2Bans" | "player1Picks" | "player2Picks" | "firstBanPlayer" | "firstPickPlayer">): Phase[] {
  const phases: Phase[] = [];
  const appendRounds = (action: Phase["action"], player1Count: number, player2Count: number, firstPlayer: 1 | 2) => {
    const order: Array<1 | 2> = firstPlayer === 1 ? [1, 2] : [2, 1];
    for (let round = 0; round < Math.max(player1Count, player2Count); round += 1) {
      for (const player of order) {
        if (round < (player === 1 ? player1Count : player2Count)) phases.push({ player, action });
      }
    }
  };
  if (!match.noBan) appendRounds("ban", match.player1Bans, match.player2Bans, match.firstBanPlayer);
  appendRounds("pick", match.player1Picks, match.player2Picks, match.firstPickPlayer);
  return phases;
}

export const DEFAULT_MATCH: MatchState = { event: "MAIMAI SHOWDOWN 2026", round: "UPPER BRACKET · QUARTERFINAL", logoUrl: "", player1: "RIN", player2: "KAI", noBan: false, player1Bans: 2, player2Bans: 1, player1Picks: 1, player2Picks: 1, firstBanPlayer: 1, firstPickPlayer: 1, timerEnabled: false, banTimerSeconds: 60, pickTimerSeconds: 60, overlayTheme: "purple", overlayMode: "pool", roundStarted: false, phaseStartedAt: 0, rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], updatedAt: 0, phase: 0, results: [], undoneResults: [], songs: SONGS };

export function normalizeMatch(value: Partial<MatchState>): MatchState {
  const songs = Array.isArray(value.songs) && value.songs.length ? value.songs.map((song) => ({ ...song, id: String(song.id), rouletteWeight: Math.max(0, Math.min(100, Number(song.rouletteWeight ?? 1))) })) : SONGS.map((song) => ({ ...song, rouletteWeight: 1 }));
  const ids = new Set(songs.map((song) => song.id));
  const normalizeResults = (results: Result[] | undefined) => Array.isArray(results) ? results.map((r) => ({ ...r, songId: r.skipped ? "" : String(r.songId) })).filter((r) => r.skipped ? r.action === "ban" : ids.has(r.songId)) : [];
  const clampTimer = (seconds: unknown, fallback: number) => Math.max(5, Math.min(600, Number(seconds) || fallback));
  const themes: OverlayTheme[] = ["purple", "blue", "cyan", "red", "orange", "dark"];
  const overlayModes: OverlayMode[] = ["pool", "results", "roulette"];
  const rouletteWinnerId = ids.has(String(value.rouletteWinnerId ?? "")) ? String(value.rouletteWinnerId) : "";
  const rouletteSequence = Array.isArray(value.rouletteSequence) ? value.rouletteSequence.map(String).filter((id) => ids.has(id)).slice(-48) : [];
  const normalized = { ...DEFAULT_MATCH, ...value, noBan: value.noBan === true, firstBanPlayer: value.firstBanPlayer === 2 ? 2 as const : 1 as const, firstPickPlayer: value.firstPickPlayer === 2 ? 2 as const : 1 as const, timerEnabled: value.timerEnabled === true, banTimerSeconds: clampTimer(value.banTimerSeconds, DEFAULT_MATCH.banTimerSeconds), pickTimerSeconds: clampTimer(value.pickTimerSeconds, DEFAULT_MATCH.pickTimerSeconds), overlayTheme: themes.includes(value.overlayTheme as OverlayTheme) ? value.overlayTheme as OverlayTheme : DEFAULT_MATCH.overlayTheme, overlayMode: overlayModes.includes(value.overlayMode as OverlayMode) ? value.overlayMode as OverlayMode : DEFAULT_MATCH.overlayMode, roundStarted: value.roundStarted === true, phaseStartedAt: Number(value.phaseStartedAt) || 0, rouletteStartedAt: Number(value.rouletteStartedAt) || 0, rouletteRunId: String(value.rouletteRunId ?? ""), rouletteWinnerId, rouletteSequence, updatedAt: Number(value.updatedAt) || 0, songs, results: normalizeResults(value.results), undoneResults: normalizeResults(value.undoneResults) };
  const phaseCount = buildPhases(normalized).length;
  return { ...normalized, phase: Math.min(normalized.phase, phaseCount), results: normalized.results.slice(0, phaseCount), undoneResults: normalized.undoneResults.slice(0, phaseCount) };
}

export function getTimerRemaining(match: MatchState, phase: Phase | null | undefined, now: number) {
  if (!match.timerEnabled || !match.roundStarted || !phase || !match.phaseStartedAt) return null;
  const duration = phase.action === "ban" ? match.banTimerSeconds : match.pickTimerSeconds;
  return Math.max(0, Math.min(duration, duration - (now - match.phaseStartedAt) / 1000));
}

export function formatTimer(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
