"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import CountdownRing from "../countdown-ring";
import { DEFAULT_LOGO_URL, DEFAULT_MATCH, buildPhases, getTimerRemaining, normalizeMatch, type MatchState, type Result, type Song } from "../veto-data";

const KEY = "maimai-veto-state-v2";

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished?: Promise<unknown> };
};

function sharedCardStyle(id: string): CSSProperties {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return { viewTransitionName: `veto-card-${(hash >>> 0).toString(36)}` } as CSSProperties;
}

function balancedColumns(songCount: number) {
  if (songCount <= 5) return Math.max(1, songCount);
  if (songCount === 6) return 3;
  if (songCount <= 8) return 4;
  if (songCount === 9) return 3;
  if (songCount <= 10) return 5;
  if (songCount <= 12) return 6;
  if (songCount <= 15) return 5;
  return 6;
}

function ChartTypeBadge({ type }: { type: string }) {
  if (type.toUpperCase() !== "DX") return <i>{type}</i>;
  return <i className="dx-badge" aria-label="DX"><span>D</span><span>X</span></i>;
}

function difficultyClass(difficulty: string) {
  return `difficulty-${difficulty.toLowerCase().replace(":", "")}`;
}

function ScrollingText({ text, kind }: { text: string; kind: "title" | "artist" }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const frame = frameRef.current;
    const text = textRef.current;
    if (!frame || !text) return;
    const measure = () => setOverflowing(text.scrollWidth > frame.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(text);
    return () => observer.disconnect();
  }, [text]);
  return <div className={`overlay-marquee overlay-${kind}${overflowing ? " is-overflowing" : ""}`} ref={frameRef} title={text}><span className="overlay-scroll-track"><span className="overlay-scroll-copy" ref={textRef}>{text}</span>{overflowing && <span className="overlay-scroll-copy" aria-hidden="true">{text}</span>}</span></div>;
}

export default function Overlay() {
  const [match, setMatch] = useState<MatchState>(DEFAULT_MATCH);
  const [actionReveal, setActionReveal] = useState<{ result: Result; song: Song } | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [rouletteFinishedRun, setRouletteFinishedRun] = useState("");
  const lastSignature = useRef("");
  const lastResultCount = useRef(0);
  const lastAppliedAt = useRef(0);
  const overlayMode = useRef<MatchState["overlayMode"]>(DEFAULT_MATCH.overlayMode);
  const seenActions = useRef(new Set<string>());
  const serverReady = useRef(false);
  useEffect(() => {
    const transitionDocument = document as ViewTransitionDocument;
    const supportsSharedTransitions = typeof transitionDocument.startViewTransition === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (supportsSharedTransitions) document.documentElement.classList.add("veto-view-transitions");
    const applyState = (next: MatchState, animate: boolean) => {
      if (next.updatedAt < lastAppliedAt.current) return;
      const latest = next.results.at(-1);
      const signature = latest ? (latest.eventId ?? `${next.results.length}:${latest.songId}:${latest.player}:${latest.action}`) : "";
      const alreadySeen = signature ? seenActions.current.has(signature) : false;
      if (animate && latest && signature && !alreadySeen && signature !== lastSignature.current && next.results.length > lastResultCount.current) {
        const song = next.songs.find((item) => item.id === latest.songId);
        if (song) setActionReveal({ result: latest, song });
      }
      if (signature) seenActions.current.add(signature);
      lastSignature.current = signature;
      lastResultCount.current = next.results.length;
      lastAppliedAt.current = next.updatedAt;
      const modeChanged = next.overlayMode !== overlayMode.current;
      const rouletteToResults = overlayMode.current === "roulette" && next.overlayMode === "results";
      const commit = () => {
        flushSync(() => setMatch(next));
        overlayMode.current = next.overlayMode;
      };
      if (animate && modeChanged && supportsSharedTransitions) {
        if (rouletteToResults) document.documentElement.classList.add("roulette-to-results-transition");
        const transition = transitionDocument.startViewTransition?.(commit);
        if (rouletteToResults) {
          const cleanup = () => document.documentElement.classList.remove("roulette-to-results-transition");
          if (transition?.finished) void transition.finished.finally(cleanup);
          else window.setTimeout(cleanup, 500);
        }
      }
      else {
        setMatch(next);
        overlayMode.current = next.overlayMode;
      }
    };
    const readLocal = () => { try { applyState(normalizeMatch(JSON.parse(localStorage.getItem(KEY) || "{}")), serverReady.current); } catch {} };
    const read = () => fetch("/api/state", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((state) => { if (state) { applyState(normalizeMatch(state), serverReady.current); serverReady.current = true; } }).catch(readLocal);
    readLocal(); read(); window.addEventListener("storage", readLocal); window.addEventListener("veto-state", readLocal);
    const timer = window.setInterval(read, 750);
    return () => { document.documentElement.classList.remove("veto-view-transitions", "roulette-to-results-transition"); window.removeEventListener("storage", readLocal); window.removeEventListener("veto-state", readLocal); clearInterval(timer); };
  }, []);
  const phases = useMemo(() => buildPhases(match), [match]);
  const phase = phases[match.phase];
  const phaseActivity = phase?.action === "ban" ? "BANNING" : "PICKING";
  useEffect(() => {
    if (!match.timerEnabled || !match.roundStarted || !phase) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [match.timerEnabled, match.roundStarted, match.phaseStartedAt, phase]);
  useEffect(() => {
    if (match.overlayMode !== "roulette" || !match.rouletteStartedAt || !match.rouletteRunId) return;
    const frame = window.requestAnimationFrame(() => setClockNow(Date.now()));
    const remaining = Math.max(0, 12000 - (Date.now() - match.rouletteStartedAt));
    const timer = window.setTimeout(() => setRouletteFinishedRun(match.rouletteRunId), remaining);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [match.overlayMode, match.rouletteStartedAt, match.rouletteRunId]);
  const timerRemaining = getTimerRemaining(match, phase, clockNow);
  const timerDuration = phase?.action === "ban" ? match.banTimerSeconds : match.pickTimerSeconds;
  const resultBySong = useMemo(() => new Map(match.results.filter((result) => !result.skipped).map((result) => [result.songId, result])), [match.results]);
  const resolvedResults = match.results.flatMap((result) => {
    if (result.skipped) return [];
    const song = match.songs.find((item) => item.id === result.songId);
    return song ? [{ result, song }] : [];
  });
  const pickedResults = resolvedResults.filter(({ result }) => result.action === "pick");
  const bannedResults = resolvedResults.filter(({ result }) => result.action === "ban");
  const randomResultSong = match.rouletteWinnerId ? match.songs.find((song) => song.id === match.rouletteWinnerId) : undefined;
  const featuredResultCount = pickedResults.length + (randomResultSong ? 1 : 0);
  const unpickedSongs = match.songs.filter((song) => !resultBySong.has(song.id) && song.id !== randomResultSong?.id);
  const showResults = match.overlayMode === "results" && match.phase >= phases.length;
  const rouletteWinner = match.songs.find((song) => song.id === match.rouletteWinnerId);
  const rouletteSongs = match.rouletteSequence.flatMap((id) => {
    const song = match.songs.find((item) => item.id === id);
    return song ? [song] : [];
  });
  const rouletteWinnerIndex = Math.max(0, rouletteSongs.length - 8);
  const rouletteElapsed = Math.max(0, clockNow - match.rouletteStartedAt);
  const rouletteAnimationDelay = 2000 - Math.min(11900, rouletteElapsed);
  const rouletteComplete = rouletteElapsed >= 12000 || rouletteFinishedRun === match.rouletteRunId;
  const columns = balancedColumns(match.songs.length);
  const rows = Math.max(1, Math.ceil(match.songs.length / columns));
  if (match.overlayMode === "roulette" && match.phase >= phases.length && rouletteWinner) return <main className={`overlay-shell roulette-overlay overlay-theme-${match.overlayTheme}`}>
    <header className="roulette-overlay-header"><div className="pool-event-mark has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt={`${match.event} logo`} /></div><div><strong>{match.event}</strong><small>{match.round}</small></div><span><small>RANDOM DECIDER</small><b>{rouletteComplete ? "SONG SELECTED" : "ROULETTE SPIN"}</b></span></header>
    <section className={`roulette-stage${rouletteComplete ? " complete" : " spinning"}`} aria-live="polite" aria-label="Random song roulette">
      {!rouletteComplete && <><div className="roulette-pointer top" /><div className="roulette-window"><div className="roulette-track" key={match.rouletteRunId} style={{ "--roulette-start": `${-105 - Math.min(4, Math.max(0, rouletteSongs.length - 1)) * 228}px`, "--roulette-end": `${-105 - rouletteWinnerIndex * 228}px`, animationDelay: `${rouletteAnimationDelay}ms` } as CSSProperties}>{rouletteSongs.map((song, index) => <article className={`roulette-card${index === rouletteWinnerIndex ? " winner" : ""}`} key={`${match.rouletteRunId}-${index}-${song.id}`}>
        <div>{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span className="overlay-cover-fallback">♫</span>}</div><ScrollingText text={song.title} kind="title" /><small>{song.artist}</small><footer><b>{song.level}</b><em className={difficultyClass(song.difficulty ?? "MASTER")}>{song.difficulty ?? "MASTER"}</em><ChartTypeBadge type={song.type ?? "DX"} /></footer>
      </article>)}</div></div><div className="roulette-pointer bottom" /><div className="roulette-spin-copy"><strong>RANDOM SONG</strong><small>Drawing from {new Set(match.rouletteSequence).size} eligible charts</small></div></>}
      {rouletteComplete && <article className="roulette-winner-card">
        <p>RANDOM SONG SELECTED</p><div className="roulette-winner-cover">{rouletteWinner.imageUrl ? <img src={rouletteWinner.imageUrl} alt="" /> : <span className="overlay-cover-fallback">♫</span>}<span>◆</span></div><ScrollingText text={rouletteWinner.title} kind="title" /><ScrollingText text={rouletteWinner.artist} kind="artist" /><footer><b>{rouletteWinner.level}</b><em className={difficultyClass(rouletteWinner.difficulty ?? "MASTER")}>{rouletteWinner.difficulty ?? "MASTER"}</em><ChartTypeBadge type={rouletteWinner.type ?? "DX"} /></footer>
      </article>}
    </section>
  </main>;
  if (showResults) return <main className={`overlay-shell results-overlay overlay-theme-${match.overlayTheme}`}>
    <header className="results-overlay-header"><div className="pool-event-mark has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt={`${match.event} logo`} /></div><div><strong>{match.event}</strong><small>{match.round}</small></div><span><small>VETO COMPLETE</small><b>SELECTED SONGS</b></span><div className="results-header-timeline" aria-label="Completed veto timeline">{phases.map((item, index) => {
      const result = match.results[index];
      const song = result && !result.skipped ? match.songs.find((candidate) => candidate.id === result.songId) : undefined;
      return <div className={`results-header-step ${item.action}`} key={`${item.player}-${item.action}-${index}`}><i>{index + 1}</i><span><b>P{item.player} {item.action.toUpperCase()}</b><small>{result?.skipped ? "NO BAN" : song?.title ?? "—"}</small></span></div>;
    })}</div></header>
    <section className="results-stage" aria-label="Veto results">
      <div className={`results-picks count-${Math.min(featuredResultCount, 4)}`}>
        {featuredResultCount ? <>{pickedResults.map(({ result, song }) => <article className="result-pick-card" key={song.id} style={sharedCardStyle(song.id)}>
          <div className="result-pick-cover">{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span className="overlay-cover-fallback">♫</span>}<div className="result-pick-stamp"><strong>PICKED</strong><small>{result.player === 1 ? match.player1 : match.player2}</small></div></div>
          <div className="result-pick-info"><ScrollingText text={song.title} kind="title" /><ScrollingText text={song.artist} kind="artist" /><div><b>{song.level}</b><em className={difficultyClass(song.difficulty ?? "MASTER")}>{song.difficulty ?? "MASTER"}</em><ChartTypeBadge type={song.type ?? "DX"} /></div></div>
        </article>)}{randomResultSong && <article className="result-pick-card result-random-card" key={`random-${randomResultSong.id}`} style={sharedCardStyle(randomResultSong.id)}>
          <div className="result-pick-cover">{randomResultSong.imageUrl ? <img src={randomResultSong.imageUrl} alt="" /> : <span className="overlay-cover-fallback">♫</span>}<div className="result-pick-stamp"><strong>RANDOM</strong><small>ROULETTE</small></div></div>
          <div className="result-pick-info"><ScrollingText text={randomResultSong.title} kind="title" /><ScrollingText text={randomResultSong.artist} kind="artist" /><div><b>{randomResultSong.level}</b><em className={difficultyClass(randomResultSong.difficulty ?? "MASTER")}>{randomResultSong.difficulty ?? "MASTER"}</em><ChartTypeBadge type={randomResultSong.type ?? "DX"} /></div></div>
        </article>}</> : <div className="no-picks-result"><strong>NO SONGS PICKED</strong><small>The veto completed without a selected song.</small></div>}
      </div>
      <div className="results-secondary-trays">
        {unpickedSongs.length > 0 && <aside className="results-unpicked" aria-label="Unpicked songs"><h2>UNPICKED</h2><div>{unpickedSongs.map((song) => <article className="result-unpicked-card" key={song.id} style={sharedCardStyle(song.id)}>{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span>♫</span>}<div><ScrollingText text={song.title} kind="title" /><small>{song.artist}</small></div></article>)}</div></aside>}
        {bannedResults.length > 0 && <aside className="results-bans" aria-label="Banned songs"><h2>BANNED</h2><div>{bannedResults.map(({ result, song }) => <article className="result-ban-card" key={song.id} style={sharedCardStyle(song.id)}>{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span>♫</span>}<div><ScrollingText text={song.title} kind="title" /><small>{result.player === 1 ? match.player1 : match.player2}</small></div></article>)}</div></aside>}
      </div>
    </section>
  </main>;
  return <main className={`overlay-shell fullscreen-pool overlay-theme-${match.overlayTheme}`}>
    <header className="fullscreen-pool-header">
      <div className={`overlay-player-name player-one${match.roundStarted && phase?.player === 1 ? " active" : ""}`}><small>PLAYER 1</small><strong>{match.player1}</strong><span>{match.roundStarted && phase?.player === 1 ? `${phase.action.toUpperCase()} NOW` : "WAITING"}</span></div>
      <div className="overlay-header-center">
        <div className="overlay-event-identity"><div className="pool-event-mark has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt={`${match.event} logo`} /></div><div className="pool-event-copy"><strong>{match.event}</strong><small>{match.round}</small></div></div>
        <div className="overlay-centered-turn">{phase ? <b className={`overlay-phase-activity ${match.roundStarted ? phase.action : "waiting"}`}>{match.roundStarted ? `P${phase.player} ${phaseActivity}` : "ROUND READY"}</b> : <b className="overlay-veto-complete">VETO COMPLETE</b>}{timerRemaining !== null && <CountdownRing remaining={timerRemaining} duration={timerDuration} label={`${phase?.action.toUpperCase()} TIMER`} compact />}</div>
      </div>
      <div className={`overlay-player-name player-two${match.roundStarted && phase?.player === 2 ? " active" : ""}`}><small>PLAYER 2</small><strong>{match.player2}</strong><span>{match.roundStarted && phase?.player === 2 ? `${phase.action.toUpperCase()} NOW` : "WAITING"}</span></div>
    </header>
    <section className={`overlay-card-grid columns-${columns} rows-${rows}`} aria-label="Tournament song pool">{match.songs.map((song) => {
      const result = resultBySong.get(song.id);
      const state = result?.action ?? "available";
      const isAnimating = actionReveal?.song.id === song.id && actionReveal.result.eventId === result?.eventId;
      return <article className={`overlay-song-card ${state}${isAnimating ? " action-animating" : ""}`} key={song.id} style={sharedCardStyle(song.id)}>
        <div className="overlay-card-cover" onAnimationEnd={isAnimating ? () => setActionReveal(null) : undefined}>{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span className="overlay-cover-fallback">♫</span>}<div className="cover-state-wash" />{result && <div className="cover-action-stamp" aria-live="polite"><strong>{result.action === "ban" ? "BANNED" : "PICKED"}</strong><small>{result.player === 1 ? match.player1 : match.player2}</small></div>}</div>
        <div className="overlay-card-info"><ScrollingText text={song.title} kind="title" /><ScrollingText text={song.artist} kind="artist" /><div><b>{song.level}</b><em className={difficultyClass(song.difficulty ?? "MASTER")}>{song.difficulty ?? "MASTER"}</em><ChartTypeBadge type={song.type ?? "DX"} /></div></div>
      </article>;
    })}</section>
  </main>;
}
