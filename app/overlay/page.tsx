"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import CountdownRing from "../countdown-ring";
import { DEFAULT_LOGO_URL, DEFAULT_MATCH, buildPhases, getTimerRemaining, normalizeMatch, type MatchState, type Result, type Song } from "../veto-data";

const KEY = "maimai-veto-state-v2";

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => unknown;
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
      if (animate && signature && !alreadySeen && signature !== lastSignature.current && next.results.length > lastResultCount.current) {
        const song = next.songs.find((item) => item.id === latest.songId);
        if (song) setActionReveal({ result: latest, song });
      }
      if (signature) seenActions.current.add(signature);
      lastSignature.current = signature;
      lastResultCount.current = next.results.length;
      lastAppliedAt.current = next.updatedAt;
      const modeChanged = next.overlayMode !== overlayMode.current;
      const commit = () => {
        flushSync(() => setMatch(next));
        overlayMode.current = next.overlayMode;
      };
      if (animate && modeChanged && supportsSharedTransitions) transitionDocument.startViewTransition?.(commit);
      else {
        setMatch(next);
        overlayMode.current = next.overlayMode;
      }
    };
    const readLocal = () => { try { applyState(normalizeMatch(JSON.parse(localStorage.getItem(KEY) || "{}")), serverReady.current); } catch {} };
    const read = () => fetch("/api/state", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((state) => { if (state) { applyState(normalizeMatch(state), serverReady.current); serverReady.current = true; } }).catch(readLocal);
    readLocal(); read(); window.addEventListener("storage", readLocal); window.addEventListener("veto-state", readLocal);
    const timer = window.setInterval(read, 750);
    return () => { document.documentElement.classList.remove("veto-view-transitions"); window.removeEventListener("storage", readLocal); window.removeEventListener("veto-state", readLocal); clearInterval(timer); };
  }, []);
  const phases = useMemo(() => buildPhases(match), [match]);
  const phase = phases[match.phase];
  useEffect(() => {
    if (!match.timerEnabled || !match.roundStarted || !phase) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [match.timerEnabled, match.roundStarted, match.phaseStartedAt, phase]);
  const current = phase ? match.roundStarted ? (phase.player === 1 ? match.player1 : match.player2) : "ROUND READY" : "POOL LOCKED";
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
  const showResults = match.overlayMode === "results" && match.phase >= phases.length;
  const columns = balancedColumns(match.songs.length);
  const rows = Math.max(1, Math.ceil(match.songs.length / columns));
  if (showResults) return <main className={`overlay-shell results-overlay overlay-theme-${match.overlayTheme}`}>
    <header className="results-overlay-header"><div className="pool-event-mark has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt={`${match.event} logo`} /></div><div><strong>{match.event}</strong><small>{match.round}</small></div><span><small>VETO COMPLETE</small><b>SELECTED SONGS</b></span></header>
    <section className="results-stage" aria-label="Veto results">
      <div className={`results-picks count-${Math.min(pickedResults.length, 4)}`}>
        {pickedResults.length ? pickedResults.map(({ result, song }) => <article className="result-pick-card" key={song.id} style={sharedCardStyle(song.id)}>
          <div className="result-pick-cover">{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span className="overlay-cover-fallback">♫</span>}<div className="result-pick-stamp"><strong>PICKED</strong><small>{result.player === 1 ? match.player1 : match.player2}</small></div></div>
          <div className="result-pick-info"><ScrollingText text={song.title} kind="title" /><ScrollingText text={song.artist} kind="artist" /><div><b>{song.level}</b><em className={difficultyClass(song.difficulty ?? "MASTER")}>{song.difficulty ?? "MASTER"}</em><ChartTypeBadge type={song.type ?? "DX"} /></div></div>
        </article>) : <div className="no-picks-result"><strong>NO SONGS PICKED</strong><small>The veto completed without a selected song.</small></div>}
      </div>
      {bannedResults.length > 0 && <aside className="results-bans" aria-label="Banned songs"><h2>BANNED</h2><div>{bannedResults.map(({ result, song }) => <article className="result-ban-card" key={song.id} style={sharedCardStyle(song.id)}>{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span>♫</span>}<div><ScrollingText text={song.title} kind="title" /><small>{result.player === 1 ? match.player1 : match.player2}</small></div></article>)}</div></aside>}
    </section>
  </main>;
  return <main className={`overlay-shell fullscreen-pool overlay-theme-${match.overlayTheme}`}>
    <header className="fullscreen-pool-header">
      <div className="pool-event-mark has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt={`${match.event} logo`} /></div>
      <div className="pool-event-copy"><strong>{match.event}</strong><small>{match.round}</small></div>
      <div className="pool-turn-copy"><small>{phase ? match.roundStarted ? `PLAYER ${phase.player} · ${phase.action.toUpperCase()}` : "WAITING TO START" : "VETO COMPLETE"}</small><strong>{current}</strong>{timerRemaining !== null && <CountdownRing remaining={timerRemaining} duration={timerDuration} label={`${phase?.action.toUpperCase()} TIMER`} compact />}</div>
      <div className="overlay-progress" aria-label="Veto progress">
        {phases.map((step, index) => {
          const state = index < match.phase ? "done" : index === match.phase ? "current" : "upcoming";
          const result = match.results[index];
          return <div className={`overlay-progress-step ${state}`} key={`${step.action}-${step.player}-${index}`}>
            <b>{index + 1}</b><span><strong>P{step.player} {step.action.toUpperCase()}</strong><small>{result?.skipped ? "NO BAN" : state === "current" ? "CURRENT" : state === "done" ? "DONE" : "—"}</small></span>
          </div>;
        })}
        <div className={`overlay-progress-step ${match.phase >= phases.length ? "current" : "upcoming"}`}>
          <b>{phases.length + 1}</b><span><strong>READY</strong><small>{match.phase >= phases.length ? "LOCKED" : "—"}</small></span>
        </div>
      </div>
    </header>
    <section className={`overlay-card-grid columns-${columns} rows-${rows}`} aria-label="Tournament song pool">{match.songs.map((song) => {
      const result = resultBySong.get(song.id);
      const state = result?.action ?? "available";
      const isAnimating = actionReveal?.song.id === song.id && actionReveal.result.eventId === result?.eventId;
      return <article className={`overlay-song-card ${state}${isAnimating ? " action-animating" : ""}`} key={song.id} style={result ? sharedCardStyle(song.id) : undefined}>
        <div className="overlay-card-cover" onAnimationEnd={isAnimating ? () => setActionReveal(null) : undefined}>{song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span className="overlay-cover-fallback">♫</span>}<div className="cover-state-wash" />{result && <div className="cover-action-stamp" aria-live="polite"><strong>{result.action === "ban" ? "BANNED" : "PICKED"}</strong><small>{result.player === 1 ? match.player1 : match.player2}</small></div>}</div>
        <div className="overlay-card-info"><ScrollingText text={song.title} kind="title" /><ScrollingText text={song.artist} kind="artist" /><div><b>{song.level}</b><em className={difficultyClass(song.difficulty ?? "MASTER")}>{song.difficulty ?? "MASTER"}</em><ChartTypeBadge type={song.type ?? "DX"} /></div></div>
      </article>;
    })}</section>
  </main>;
}
