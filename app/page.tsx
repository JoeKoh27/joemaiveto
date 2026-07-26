"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import CountdownRing from "./countdown-ring";
import { DEFAULT_LOGO_URL, DEFAULT_MATCH, buildPhases, getTimerRemaining, normalizeMatch, type MatchState, type OverlayTheme, type Result, type Song } from "./veto-data";

const STORAGE_KEY = "maimai-veto-state-v2";
const OPERATOR_THEME_KEY = "maimai-veto-operator-theme";
const CATALOG_SNAPSHOT_KEY = "maimai-arcade-songs-snapshot-v1";
const CATALOG_SNAPSHOT_FORMAT = "maimai-arcade-songs-snapshot";
const INTENTIONAL_BLANK_TITLE_COVER = "577544f0f2dc0f385f067b83abd178eb48e497e958bb9ba88d9a5fb14726e02e.png";
const makeEventId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const difficultyClass = (difficulty: string) => `difficulty-${difficulty.toLowerCase().replace(":", "")}`;

type CatalogSnapshot = { format: typeof CATALOG_SNAPSHOT_FORMAT; version: 1; createdAt: string; source?: string; songs: Song[] };
type PlaylistEntry = { title: string; type: string; difficulty: string };

const normalizeCatalogValue = (value: string | undefined) => (value ?? "").normalize("NFKC").trim().toLocaleLowerCase();

function parseCatalogSnapshot(value: unknown): CatalogSnapshot {
  if (!value || typeof value !== "object") throw new Error("This file is not a valid arcade-songs snapshot.");
  const candidate = value as Partial<CatalogSnapshot>;
  if (candidate.format !== CATALOG_SNAPSHOT_FORMAT || candidate.version !== 1 || !Array.isArray(candidate.songs)) throw new Error("This snapshot format is not supported.");
  if (!candidate.songs.length || candidate.songs.length > 20000) throw new Error("The snapshot does not contain a valid chart catalog.");
  const difficulties = new Set(["BASIC", "ADVANCED", "EXPERT", "MASTER", "Re:MASTER", "UNKNOWN"]);
  const textOrUnknown = (field: unknown) => typeof field === "string" && field.trim() ? field : "Unknown";
  const songs = candidate.songs.map((item, index) => {
    if (!item || typeof item !== "object") throw new Error(`Snapshot chart ${index + 1} is invalid.`);
    const song = item as Song;
    const difficulty = difficulties.has(song.difficulty ?? "UNKNOWN") ? song.difficulty ?? "UNKNOWN" : "UNKNOWN";
    const intentionalBlankTitle = song.intentionalBlankTitle === true || (song.artist === "x0o0x_" && typeof song.imageUrl === "string" && song.imageUrl.endsWith(INTENTIONAL_BLANK_TITLE_COVER));
    return { id: typeof song.id === "string" && song.id.trim() ? song.id : `snapshot:unknown:${index + 1}`, title: intentionalBlankTitle ? "" : textOrUnknown(song.title), artist: textOrUnknown(song.artist), level: textOrUnknown(song.level), difficulty, type: textOrUnknown(song.type), version: textOrUnknown(song.version), bpm: typeof song.bpm === "number" && Number.isFinite(song.bpm) ? song.bpm : undefined, imageUrl: typeof song.imageUrl === "string" && song.imageUrl.trim() ? song.imageUrl : undefined, rouletteWeight: 1, intentionalBlankTitle: intentionalBlankTitle || undefined } satisfies Song;
  });
  const createdAt = typeof candidate.createdAt === "string" && !Number.isNaN(Date.parse(candidate.createdAt)) ? candidate.createdAt : new Date().toISOString();
  return { format: CATALOG_SNAPSHOT_FORMAT, version: 1, createdAt, source: typeof candidate.source === "string" ? candidate.source : undefined, songs };
}

function matchPlaylistEntries(entries: PlaylistEntry[], index: Song[]) {
  const songs: Song[] = [];
  const missing: PlaylistEntry[] = [];
  for (const entry of entries) {
    const requestedDifficulty = normalizeCatalogValue(entry.difficulty);
    const difficulty = requestedDifficulty === "remaster" || requestedDifficulty === "re:master" ? "re:master" : requestedDifficulty;
    const song = index.find((item) => normalizeCatalogValue(item.title) === normalizeCatalogValue(entry.title) && normalizeCatalogValue(item.type) === normalizeCatalogValue(entry.type) && normalizeCatalogValue(item.difficulty) === difficulty);
    if (song && !songs.some((item) => item.id === song.id)) songs.push(song);
    else if (!song) missing.push(entry);
  }
  return { songs, missing };
}

function Cover({ index, song }: { index: number; song: Song }) {
  return <span className={`cover cover-${(index % 8) + 1}`} aria-hidden="true">{song.imageUrl && <img src={song.imageUrl} alt="" />}<i /><b /></span>;
}

function loadState(): MatchState {
  if (typeof window === "undefined") return DEFAULT_MATCH;
  try { return normalizeMatch(JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")); }
  catch { return DEFAULT_MATCH; }
}

export default function Home() {
  const [match, setMatch] = useState<MatchState>(DEFAULT_MATCH);
  const [ready, setReady] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [poolEditing, setPoolEditing] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogSongs, setCatalogSongs] = useState<Song[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [yamlImporting, setYamlImporting] = useState(false);
  const [yamlMessage, setYamlMessage] = useState("");
  const yamlInput = useRef<HTMLInputElement>(null);
  const snapshotInput = useRef<HTMLInputElement>(null);
  const [catalogSnapshot, setCatalogSnapshot] = useState<CatalogSnapshot | null>(null);
  const [snapshotBusy, setSnapshotBusy] = useState<"download" | "upload" | null>(null);
  const [snapshotMessage, setSnapshotMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [configMenuOpen, setConfigMenuOpen] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState("");
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [operatorDark, setOperatorDark] = useState(false);

  useEffect(() => {
    const local = loadState();
    const savedOperatorTheme = localStorage.getItem(OPERATOR_THEME_KEY);
    let savedSnapshot: CatalogSnapshot | null = null;
    try {
      const value = localStorage.getItem(CATALOG_SNAPSHOT_KEY);
      if (value) savedSnapshot = parseCatalogSnapshot(JSON.parse(value));
    } catch {
      localStorage.removeItem(CATALOG_SNAPSHOT_KEY);
    }
    queueMicrotask(() => { setMatch(local); setOperatorDark(savedOperatorTheme === "dark"); setCatalogSnapshot(savedSnapshot); });
    fetch("/api/state", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((state) => {
      if (state) setMatch((current) => { const incoming = normalizeMatch(state); return incoming.updatedAt >= current.updatedAt ? incoming : current; });
    }).catch(() => {}).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (!ready) return;
    const stampedMatch = { ...match, updatedAt: Date.now() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stampedMatch));
    window.dispatchEvent(new Event("veto-state"));
    const timer = window.setTimeout(() => fetch("/api/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(stampedMatch) }).catch(() => {}), 120);
    return () => window.clearTimeout(timer);
  }, [match, ready]);

  const phases = useMemo(() => buildPhases(match), [match]);
  const phase = phases[match.phase] ?? null;
  useEffect(() => {
    if (!match.timerEnabled || !match.roundStarted || !phase) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [match.timerEnabled, match.roundStarted, match.phaseStartedAt, phase]);
  useEffect(() => {
    if (!poolEditing || catalogQuery.trim().length < 2) return;
    const timer = window.setTimeout(() => {
      setCatalogSongs([]); setCatalogLoading(true); setCatalogError("");
      if (catalogSnapshot) {
        const query = normalizeCatalogValue(catalogQuery);
        const songs = catalogSnapshot.songs.filter((song) => normalizeCatalogValue(`${song.title} ${song.artist}`).includes(query)).sort((a, b) => Number.parseFloat(b.level) - Number.parseFloat(a.level)).slice(0, 24);
        setCatalogSongs(songs); setCatalogLoading(false);
        return;
      }
      fetch(`/api/catalog?q=${encodeURIComponent(catalogQuery.trim())}`).then(async (r) => {
        const data = await r.json(); if (!r.ok) throw new Error(data.error || "Catalog search failed"); return data;
      }).then((data) => setCatalogSongs(data.songs || [])).catch((error) => setCatalogError(error.message)).finally(() => setCatalogLoading(false));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [catalogQuery, poolEditing, catalogSnapshot]);

  const selected = match.songs.find((song) => song.id === selectedId) ?? null;
  const resultBySong = useMemo(() => new Map(match.results.filter((r) => !r.skipped).map((r) => [r.songId, r])), [match.results]);
  const rouletteEligible = useMemo(() => match.songs.filter((song) => !resultBySong.has(song.id)), [match.songs, resultBySong]);
  const rouletteWeightTotal = useMemo(() => rouletteEligible.reduce((total, song) => total + Math.max(0, song.rouletteWeight ?? 1), 0), [rouletteEligible]);
  const selectable = (id: string) => match.roundStarted && Boolean(phase) && !resultBySong.has(id);

  function startRound() {
    if (!phase || match.roundStarted) return;
    const now = Date.now();
    setClockNow(now);
    setMatch((m) => ({ ...m, roundStarted: true, overlayMode: "pool", phaseStartedAt: now }));
    setSelectedId(null);
    setConfigMenuOpen(false);
  }

  function confirmAction() {
    if (!match.roundStarted || !phase || !selected) return;
    const now = Date.now();
    const next: Result = { songId: selected.id, player: phase.player, action: phase.action, eventId: makeEventId() };
    setClockNow(now);
    setMatch((m) => ({ ...m, phase: m.phase + 1, phaseStartedAt: now, results: [...m.results, next], undoneResults: [] }));
    setSelectedId(null);
  }

  function skipCurrentBan() {
    if (!match.roundStarted || !phase || phase.action !== "ban") return;
    const now = Date.now();
    const next: Result = { songId: "", player: phase.player, action: "ban", skipped: true, eventId: makeEventId() };
    setClockNow(now);
    setMatch((m) => ({ ...m, phase: m.phase + 1, phaseStartedAt: now, results: [...m.results, next], undoneResults: [] }));
    setSelectedId(null);
  }

  function undo() {
    setMatch((m) => {
      const result = m.results.at(-1);
      if (!result) return m;
      return { ...m, phase: Math.max(0, m.phase - 1), roundStarted: true, overlayMode: "pool", phaseStartedAt: Date.now(), rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], results: m.results.slice(0, -1), undoneResults: [...m.undoneResults, result] };
    });
    setSelectedId(null);
  }

  function redo() {
    setMatch((m) => {
      const result = m.undoneResults.at(-1);
      if (!result || m.phase >= buildPhases(m).length) return m;
      return { ...m, phase: m.phase + 1, roundStarted: true, overlayMode: "pool", phaseStartedAt: Date.now(), rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], results: [...m.results, { ...result, eventId: makeEventId() }], undoneResults: m.undoneResults.slice(0, -1) };
    });
    setSelectedId(null);
  }

  function reset() {
    setMatch((m) => ({ ...m, phase: 0, roundStarted: false, overlayMode: "pool", phaseStartedAt: 0, rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], results: [], undoneResults: [] }));
    setSelectedId(null);
  }

  function toggleResultsOverlay() {
    if (match.phase < phases.length) return;
    setMatch((m) => ({ ...m, overlayMode: m.overlayMode === "results" ? "pool" : "results" }));
  }

  function runRoulette() {
    if (phase || match.phase < phases.length) return;
    setMatch((current) => {
      const used = new Set(current.results.filter((result) => !result.skipped).map((result) => result.songId));
      const eligible = current.songs.filter((song) => !used.has(song.id));
      if (!eligible.length) return current;
      const weights = eligible.map((song) => Math.max(0, song.rouletteWeight ?? 1));
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const choose = () => {
        if (total <= 0) return eligible[Math.floor(Math.random() * eligible.length)];
        let roll = Math.random() * total;
        for (let index = 0; index < eligible.length; index += 1) {
          roll -= weights[index];
          if (roll <= 0) return eligible[index];
        }
        return eligible.at(-1)!;
      };
      const winner = choose();
      const sequence = Array.from({ length: 48 }, () => choose().id);
      sequence[sequence.length - 8] = winner.id;
      const now = Date.now();
      return { ...current, overlayMode: "roulette", rouletteStartedAt: now, rouletteRunId: makeEventId(), rouletteWinnerId: winner.id, rouletteSequence: sequence };
    });
  }

  function saveMatchSetup() {
    setMatch((m) => ({ ...m, roundStarted: false, overlayMode: "pool", phaseStartedAt: 0 }));
    setSelectedId(null);
    setEditing(false);
  }

  function updateSong(id: string, field: keyof Song, value: string | number) {
    setMatch((m) => ({ ...m, songs: m.songs.map((song) => song.id === id ? { ...song, [field]: value } : song) }));
  }

  function removeSong(id: string) {
    setMatch((m) => ({ ...m, overlayMode: "pool", rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], songs: m.songs.filter((song) => song.id !== id), results: m.results.filter((r) => r.songId !== id), undoneResults: m.undoneResults.filter((r) => r.songId !== id) }));
    if (selectedId === id) setSelectedId(null);
  }

  function addSong(song: Song) {
    setMatch((m) => m.songs.some((item) => item.id === song.id) ? m : { ...m, songs: [...m.songs, { ...song, rouletteWeight: song.rouletteWeight ?? 1 }] });
  }

  function addBlankSong() {
    const id = `custom:${Date.now()}`;
    addSong({ id, title: "New song", artist: "Artist", level: "14", difficulty: "MASTER", type: "DX", rouletteWeight: 1 });
  }

  async function importYaml(file: File) {
    setYamlImporting(true); setYamlMessage("");
    try {
      const text = await file.text();
      const entries: PlaylistEntry[] = text.split(/\r?\n/).flatMap((line) => {
        const match = line.trim().match(/^-\s*(.+)$/);
        if (!match) return [];
        const value = match[1].trim().replace(/^(["'])(.*)\1$/, "$2");
        const [title, type, difficulty] = value.split("|").map((part) => part.trim());
        return title && type && difficulty ? [{ title, type, difficulty }] : [];
      });
      if (!entries.length) throw new Error("No arcade-songs playlist entries were found in this YAML file.");
      let data: { songs: Song[]; missing: PlaylistEntry[] };
      if (catalogSnapshot) data = matchPlaylistEntries(entries, catalogSnapshot.songs);
      else {
        const response = await fetch("/api/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
        data = await response.json();
        if (!response.ok) throw new Error((data as { error?: string }).error || "The playlist could not be matched.");
      }
      if (!data.songs?.length) throw new Error("None of the playlist songs could be matched.");
      setMatch((m) => ({ ...m, songs: data.songs.map((song: Song) => ({ ...song, rouletteWeight: song.rouletteWeight ?? 1 })), phase: 0, roundStarted: false, overlayMode: "pool", phaseStartedAt: 0, rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], results: [], undoneResults: [] }));
      setSelectedId(null);
      setYamlMessage(`Imported ${data.songs.length} song${data.songs.length === 1 ? "" : "s"}${data.missing?.length ? ` · ${data.missing.length} not found` : ""}${catalogSnapshot ? " · offline snapshot" : ""}.`);
    } catch (error) {
      setYamlMessage(error instanceof Error ? error.message : "The YAML playlist could not be imported.");
    } finally {
      setYamlImporting(false);
      if (yamlInput.current) yamlInput.current.value = "";
    }
  }

  async function downloadCatalogSnapshot() {
    setSnapshotBusy("download"); setSnapshotMessage(null);
    try {
      const response = await fetch("/api/catalog?snapshot=download", { cache: "no-store" });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "A fresh database snapshot could not be created.");
      const snapshot = parseCatalogSnapshot(value);
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `maimai-arcade-songs-${snapshot.createdAt.slice(0, 10)}.json`;
      document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
      setSnapshotMessage({ text: `Downloaded ${snapshot.songs.length.toLocaleString()} charts from the live database.`, error: false });
    } catch (error) {
      setSnapshotMessage({ text: error instanceof Error ? error.message : "The database snapshot could not be downloaded.", error: true });
    } finally {
      setSnapshotBusy(null);
    }
  }

  async function uploadCatalogSnapshot(file: File) {
    setSnapshotBusy("upload"); setSnapshotMessage(null);
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error("Snapshot files must be smaller than 15 MB.");
      const snapshot = parseCatalogSnapshot(JSON.parse(await file.text()));
      localStorage.setItem(CATALOG_SNAPSHOT_KEY, JSON.stringify(snapshot));
      setCatalogSnapshot(snapshot); setCatalogSongs([]); setCatalogError("");
      setSnapshotMessage({ text: `Offline snapshot active · ${snapshot.songs.length.toLocaleString()} charts · ${new Date(snapshot.createdAt).toLocaleDateString()}.`, error: false });
    } catch (error) {
      setSnapshotMessage({ text: error instanceof Error ? error.message : "The snapshot could not be loaded.", error: true });
    } finally {
      setSnapshotBusy(null);
      if (snapshotInput.current) snapshotInput.current.value = "";
    }
  }

  function useLiveCatalog() {
    localStorage.removeItem(CATALOG_SNAPSHOT_KEY);
    setCatalogSnapshot(null); setCatalogSongs([]); setCatalogError("");
    setSnapshotMessage({ text: "Live arcade-songs database restored as the active catalog source.", error: false });
  }

  function updateFormat(field: "player1Bans" | "player2Bans" | "player1Picks" | "player2Picks", value: number) {
    setMatch((m) => ({ ...m, [field]: Math.max(0, Math.min(6, value)), phase: 0, roundStarted: false, overlayMode: "pool", phaseStartedAt: 0, rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], results: [], undoneResults: [] }));
    setSelectedId(null);
  }

  function updateFirstPlayer(field: "firstBanPlayer" | "firstPickPlayer", value: 1 | 2) {
    setMatch((m) => ({ ...m, [field]: value, phase: 0, roundStarted: false, overlayMode: "pool", phaseStartedAt: 0, rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], results: [], undoneResults: [] }));
    setSelectedId(null);
  }

  function updateNoBan(noBan: boolean) {
    setMatch((current) => ({ ...current, noBan, phase: 0, roundStarted: false, overlayMode: "pool", phaseStartedAt: 0, rouletteStartedAt: 0, rouletteRunId: "", rouletteWinnerId: "", rouletteSequence: [], results: [], undoneResults: [] }));
    setSelectedId(null);
  }

  function updateOverlayTheme(overlayTheme: OverlayTheme) {
    setMatch((current) => ({ ...current, overlayTheme }));
  }

  function updateTimer(field: "timerEnabled" | "banTimerSeconds" | "pickTimerSeconds", value: boolean | number) {
    setMatch((current) => ({ ...current, [field]: typeof value === "number" ? Math.max(5, Math.min(600, value || 5)) : value, phaseStartedAt: Date.now() }));
  }

  async function uploadLogo(file: File) {
    setLogoError("");
    if (!file.type.startsWith("image/")) { setLogoError("Choose a valid image file."); return; }
    if (file.size > 8 * 1024 * 1024) { setLogoError("Logo images must be smaller than 8 MB."); return; }
    setLogoUploading(true);
    const source = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("The image could not be read.")); image.src = source; });
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 256;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image processing is not supported in this browser.");
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const sourceX = (image.naturalWidth - side) / 2;
      const sourceY = (image.naturalHeight - side) / 2;
      context.clearRect(0, 0, 256, 256);
      context.drawImage(image, sourceX, sourceY, side, side, 0, 0, 256, 256);
      setMatch((current) => ({ ...current, logoUrl: canvas.toDataURL("image/webp", .9) }));
    } catch (error) {
      setLogoError(error instanceof Error ? error.message : "The logo could not be uploaded.");
    } finally {
      URL.revokeObjectURL(source);
      setLogoUploading(false);
    }
  }

  async function copyOverlay() {
    const url = `${location.origin}/overlay`;
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  function toggleOperatorTheme() {
    const next = !operatorDark;
    setOperatorDark(next);
    localStorage.setItem(OPERATOR_THEME_KEY, next ? "dark" : "light");
    setConfigMenuOpen(false);
  }

  const playerName = phase?.player === 1 ? match.player1 : match.player2;
  const timerRemaining = getTimerRemaining(match, phase, clockNow);
  const timerDuration = phase?.action === "ban" ? match.banTimerSeconds : match.pickTimerSeconds;

  return (
    <main className={`operator-shell${operatorDark ? " operator-dark" : ""}`}>
      <header className="topbar">
        <div className="brand-lockup"><span className="brand-disc has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt={`${match.event} logo`} /></span><div><h1>{match.event}</h1><p>{match.round}</p></div></div>
        <nav aria-label="Tournament tools"><button className="active">◉ <span>Veto desk</span></button><button onClick={() => setPoolEditing(true)}>♫ <span>Edit pool</span></button><button onClick={() => setEditing(true)}>⚙ <span>Match setup</span></button><button className="round-start-nav" disabled={match.roundStarted || !phase} onClick={startRound}>{match.roundStarted ? "●" : "▶"} <span>{match.roundStarted ? "Round live" : "Start round"}</span></button><button className="operator-theme-toggle" aria-pressed={operatorDark} onClick={toggleOperatorTheme}>{operatorDark ? "☀" : "◐"}<span>{operatorDark ? "Light mode" : "Dark mode"}</span></button></nav>
        <div className="obs-card"><span><small>OBS OVERLAY</small><b><i /> LIVE</b></span><div><button onClick={copyOverlay}>{copied ? "COPIED!" : "COPY URL"}</button><a href="/overlay" target="_blank" rel="noreferrer">OPEN OUTPUT ↗</a></div></div>
        <div className={`config-menu${configMenuOpen ? " open" : ""}`}>
          <button className="config-menu-toggle" type="button" aria-expanded={configMenuOpen} aria-controls="mobile-config-menu" aria-label={`${configMenuOpen ? "Close" : "Open"} configuration menu`} onClick={() => setConfigMenuOpen((open) => !open)}><span aria-hidden="true">{configMenuOpen ? "×" : "☰"}</span><small>CONFIG</small></button>
          <div className="config-menu-popover" id="mobile-config-menu" role="menu">
            <button className="active" role="menuitem" onClick={() => setConfigMenuOpen(false)}><span>◉</span><b>Veto desk</b></button>
            <button role="menuitem" onClick={() => { setPoolEditing(true); setConfigMenuOpen(false); }}><span>♫</span><b>Edit pool</b></button>
            <button role="menuitem" onClick={() => { setEditing(true); setConfigMenuOpen(false); }}><span>⚙</span><b>Match setup</b></button>
            <button className="round-start-menu" role="menuitem" disabled={match.roundStarted || !phase} onClick={startRound}><span>{match.roundStarted ? "●" : "▶"}</span><b>{match.roundStarted ? "Round live" : "Start round"}</b></button>
            <button className="operator-theme-toggle-menu" role="menuitemcheckbox" aria-checked={operatorDark} onClick={toggleOperatorTheme}><span>{operatorDark ? "☀" : "◐"}</span><b>{operatorDark ? "Light mode" : "Dark mode"}</b></button>
          </div>
        </div>
      </header>

      <section className="versus" aria-label={`${match.player1} versus ${match.player2}`}>
        <div className="player p1"><span className="player-orbit">★</span><p>PLAYER 1</p><strong>{match.player1}</strong></div>
        <div className="vs-medallion">VS</div>
        <div className="player p2"><p>PLAYER 2</p><strong>{match.player2}</strong><span className="player-orbit">★</span></div>
      </section>

      <section className="phase-row">
        <div><span className="phase-icon">◎</span><div><h2>{phase ? match.roundStarted ? `${playerName} — ${phase.action.toUpperCase()} 1 SONG` : "ROUND READY" : "VETO COMPLETE"}</h2><p>{phase ? match.roundStarted ? `Select one song to ${phase.action} from the pool.` : "Use Start Round in the operator menu when both players are ready." : "The veto is complete. Send the selected results to OBS when ready."}</p></div></div>
        <div className="phase-controls">{phase && !match.roundStarted && <span className="round-waiting-status">◷ WAITING FOR START</span>}{timerRemaining !== null && <CountdownRing remaining={timerRemaining} duration={timerDuration} label={`${phase?.action.toUpperCase()} TIMER`} />}{match.roundStarted && phase?.action === "ban" && <button className="skip-ban-button" onClick={skipCurrentBan}>NO BAN</button>}{phase ? <button className="confirm-main" disabled={!match.roundStarted || !selected} onClick={confirmAction}>{!match.roundStarted ? "ROUND NOT STARTED" : selected ? `CONFIRM ${phase.action.toUpperCase()}` : `SELECT A SONG TO ${phase.action.toUpperCase()}`} <span>→</span></button> : <><button className="roulette-button" disabled={!rouletteEligible.length} onClick={runRoulette}>{match.rouletteWinnerId ? "SPIN ROULETTE AGAIN" : "RANDOM SONG ROULETTE"} <span>◆</span></button><button className="confirm-main results-toggle" onClick={toggleResultsOverlay}>{match.overlayMode === "results" ? "SHOW FULL POOL ON OBS" : "SHOW RESULTS ON OBS"} <span>→</span></button><button className="new-veto-button" onClick={reset}>NEW VETO ↻</button></>}</div>
      </section>

      <section className="song-grid" aria-label="Tournament song pool">
        {match.songs.map((song, index) => {
          const result = resultBySong.get(song.id);
          const selectedNow = selectedId === song.id;
          return <button key={song.id} disabled={!selectable(song.id)} onClick={() => setSelectedId(selectedNow ? null : song.id)} className={`song-card ${selectedNow ? "selected" : ""} ${result?.action ?? "available"}`} aria-pressed={selectedNow}>
            <Cover index={index} song={song} />
            <span className="song-copy"><strong>{song.title}</strong><small>{song.artist}</small><em className={difficultyClass(song.difficulty ?? "MASTER")}>{song.difficulty ?? "MASTER"} {song.level} · {song.type ?? "DX"}</em></span>
            <span className="song-status">{selectedNow ? "✓ Selected" : result ? `${result.action === "ban" ? "⊘" : "★"} ${result.action === "ban" ? "Banned" : "Picked"}` : "● Available"}</span>
          </button>;
        })}
      </section>

      <section className="timeline" aria-label="Veto timeline">
        {phases.map((item, index) => {
          const result = match.results[index];
          const song = result && match.songs.find((s) => s.id === result.songId);
          return <div className={`${index === match.phase ? "current" : ""} ${index < match.phase ? "done" : ""}`} key={index}>
            <span className="step">{index + 1}</span><div><b>P{item.player} {item.action.toUpperCase()}</b><small>{result?.skipped ? "NO BAN" : song ? song.title : index === match.phase ? "CURRENT" : "—"}</small></div>
          </div>;
        })}
        <div className={match.phase === phases.length ? "current" : ""}><span className="step">{phases.length + 1}</span><div><b>READY</b><small>{match.phase === phases.length ? "LOCKED" : "—"}</small></div></div>
        <div className="timeline-actions"><button disabled={!match.results.length} onClick={undo}>↶ Undo</button><button disabled={!match.undoneResults.length} onClick={redo}>↷ Redo</button><button onClick={reset}>Reset</button></div>
      </section>

      {editing && <div className="modal-backdrop" onMouseDown={() => setEditing(false)}>
        <form className="setup-modal" onSubmit={(e) => { e.preventDefault(); saveMatchSetup(); }} onMouseDown={(e) => e.stopPropagation()}>
          <p>MATCH SETUP</p><h3>Broadcast details</h3>
          <div className="logo-upload"><div className="logo-upload-preview has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt="Tournament logo preview" /></div><div><b>TOURNAMENT LOGO</b><small>Square images work best. The uploaded image is cropped and resized automatically.</small><label className="logo-upload-button">{logoUploading ? "PROCESSING…" : match.logoUrl ? "REPLACE IMAGE" : "UPLOAD IMAGE"}<input type="file" accept="image/*" disabled={logoUploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) uploadLogo(file); event.target.value = ""; }} /></label>{match.logoUrl && <button type="button" onClick={() => { setMatch((current) => ({ ...current, logoUrl: "" })); setLogoError(""); }}>USE DEFAULT</button>}</div>{logoError && <em role="alert">{logoError}</em>}</div>
          <label className="overlay-theme-setting">OBS overlay color theme<select value={match.overlayTheme} onChange={(e) => updateOverlayTheme(e.target.value as OverlayTheme)}><option value="purple">Purple</option><option value="blue">Blue</option><option value="cyan">Cyan</option><option value="red">Red</option><option value="orange">Orange</option><option value="dark">Dark</option></select><span className={`theme-preview theme-${match.overlayTheme}`} aria-hidden="true" /></label>
          <label>Event<input value={match.event} onChange={(e) => setMatch({ ...match, event: e.target.value })} /></label>
          <label>Round<input value={match.round} onChange={(e) => setMatch({ ...match, round: e.target.value })} /></label>
          <div className="form-pair"><label>Player 1<input value={match.player1} onChange={(e) => setMatch({ ...match, player1: e.target.value })} /></label><label>Player 2<input value={match.player2} onChange={(e) => setMatch({ ...match, player2: e.target.value })} /></label></div>
          <div className="timer-settings"><div className="timer-settings-title"><div><b>ACTION TIMER</b><small>Countdowns stop at zero and never choose a song automatically.</small></div><label className="timer-switch"><input type="checkbox" checked={match.timerEnabled} onChange={(e) => updateTimer("timerEnabled", e.target.checked)} /><span>{match.timerEnabled ? "ENABLED" : "DISABLED"}</span></label></div><div className="timer-duration-grid"><label>Ban timer (seconds)<input type="number" min="5" max="600" disabled={!match.timerEnabled} value={match.banTimerSeconds} onChange={(e) => updateTimer("banTimerSeconds", Number(e.target.value))} /></label><label>Pick timer (seconds)<input type="number" min="5" max="600" disabled={!match.timerEnabled} value={match.pickTimerSeconds} onChange={(e) => updateTimer("pickTimerSeconds", Number(e.target.value))} /></label></div></div>
          <div className="format-title format-title-with-toggle"><div><b>VETO FORMAT</b><small>Changing the format resets the current veto.</small></div><label className="no-ban-switch"><input type="checkbox" checked={match.noBan} onChange={(e) => updateNoBan(e.target.checked)} /><span>NO BAN</span></label></div>
          <div className="format-grid"><label>P1 bans<input type="number" min="0" max="6" disabled={match.noBan} value={match.player1Bans} onChange={(e) => updateFormat("player1Bans", Number(e.target.value))} /></label><label>P2 bans<input type="number" min="0" max="6" disabled={match.noBan} value={match.player2Bans} onChange={(e) => updateFormat("player2Bans", Number(e.target.value))} /></label><label>P1 picks<input type="number" min="0" max="6" value={match.player1Picks} onChange={(e) => updateFormat("player1Picks", Number(e.target.value))} /></label><label>P2 picks<input type="number" min="0" max="6" value={match.player2Picks} onChange={(e) => updateFormat("player2Picks", Number(e.target.value))} /></label></div>
          <div className="turn-order-grid"><label>First ban<select disabled={match.noBan} value={match.firstBanPlayer} onChange={(e) => updateFirstPlayer("firstBanPlayer", Number(e.target.value) as 1 | 2)}><option value="1">Player 1 · {match.player1}</option><option value="2">Player 2 · {match.player2}</option></select></label><label>First pick<select value={match.firstPickPlayer} onChange={(e) => updateFirstPlayer("firstPickPlayer", Number(e.target.value) as 1 | 2)}><option value="1">Player 1 · {match.player1}</option><option value="2">Player 2 · {match.player2}</option></select></label></div>
          <button className="commit" type="submit">SAVE MATCH</button>
        </form>
      </div>}

      {poolEditing && <div className="modal-backdrop pool-backdrop" onMouseDown={() => setPoolEditing(false)}><section className="pool-editor" role="dialog" aria-modal="true" aria-labelledby="pool-title" onMouseDown={(e) => e.stopPropagation()}>
        <header><div><p>SONG POOL</p><h3 id="pool-title">Build the tournament pool</h3><small>{match.songs.length} songs · changes save automatically</small></div><button aria-label="Close song pool editor" onClick={() => setPoolEditing(false)}>×</button></header>
        <div className="pool-editor-body">
          <div className="current-pool"><div className="editor-section-title"><div><b>CURRENT POOL</b><small>Roulette percentages are normalized across songs still available after veto.</small></div><div><input ref={yamlInput} className="yaml-file-input" type="file" accept=".yaml,.yml,text/yaml,application/yaml" aria-label="Import arcade-songs YAML playlist" onChange={(event) => { const file = event.target.files?.[0]; if (file) importYaml(file); }} /><button className="yaml-import-button" onClick={() => yamlInput.current?.click()} disabled={yamlImporting}>{yamlImporting ? "IMPORTING…" : "⇧ IMPORT YAML"}</button><button onClick={addBlankSong}>＋ ADD CUSTOM</button></div></div>{yamlMessage && <p className="yaml-import-message" role="status">{yamlMessage}</p>}<div className="pool-rows">{match.songs.map((song) => <div className="pool-row" key={song.id}>
            {song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span className="mini-cover">♫</span>}
            <input aria-label={`Title for ${song.title}`} value={song.title} onChange={(e) => updateSong(song.id, "title", e.target.value)} />
            <input aria-label={`Artist for ${song.title}`} value={song.artist} onChange={(e) => updateSong(song.id, "artist", e.target.value)} />
            <input className="level-input" aria-label={`Level for ${song.title}`} value={song.level} onChange={(e) => updateSong(song.id, "level", e.target.value)} />
            <select className="difficulty-input" aria-label={`Difficulty for ${song.title}`} value={song.difficulty ?? "MASTER"} onChange={(e) => updateSong(song.id, "difficulty", e.target.value)}><option>BASIC</option><option>ADVANCED</option><option>EXPERT</option><option>MASTER</option><option>Re:MASTER</option><option>UNKNOWN</option></select>
            <select aria-label={`Chart type for ${song.title}`} value={song.type ?? "DX"} onChange={(e) => updateSong(song.id, "type", e.target.value)}><option>DX</option><option>STD</option></select>
            <label className="roulette-weight"><span>ROULETTE %</span><input type="number" min="0" max="100" step="0.1" aria-label={`Roulette percentage weight for ${song.title}`} value={song.rouletteWeight ?? 1} onChange={(e) => updateSong(song.id, "rouletteWeight", Math.max(0, Math.min(100, Number(e.target.value))))} /><small>{rouletteEligible.some((eligible) => eligible.id === song.id) ? `${rouletteWeightTotal > 0 ? (((song.rouletteWeight ?? 1) / rouletteWeightTotal) * 100).toFixed(1) : (100 / Math.max(1, rouletteEligible.length)).toFixed(1)}% actual` : "Not eligible"}</small></label>
            <button className="remove-song" aria-label={`Remove ${song.title}`} onClick={() => removeSong(song.id)}>×</button>
          </div>)}</div></div>
          <aside className="catalog-panel"><div className="catalog-brand"><span>{catalogSnapshot ? "◫" : "↗"}</span><div><b>IMPORT FROM ARCADE-SONGS</b><small>{catalogSnapshot ? "offline snapshot database" : "live maimai song & chart database"}</small></div></div>
            <div className={`catalog-snapshot-tools${catalogSnapshot ? " active" : ""}`}><div className="catalog-source-status"><b>{catalogSnapshot ? "OFFLINE SNAPSHOT ACTIVE" : "DATABASE BACKUP"}</b><small>{catalogSnapshot ? `${catalogSnapshot.songs.length.toLocaleString()} charts · saved ${new Date(catalogSnapshot.createdAt).toLocaleDateString()}` : "Download a portable copy now, then upload it whenever the live catalog is unavailable."}</small></div><div className="catalog-snapshot-actions"><button type="button" disabled={snapshotBusy !== null} onClick={downloadCatalogSnapshot}>{snapshotBusy === "download" ? "DOWNLOADING…" : "↓ DOWNLOAD SNAPSHOT"}</button><input ref={snapshotInput} className="yaml-file-input" type="file" accept=".json,application/json" aria-label="Upload arcade-songs database snapshot" onChange={(event) => { const file = event.target.files?.[0]; if (file) uploadCatalogSnapshot(file); }} /><button type="button" disabled={snapshotBusy !== null} onClick={() => snapshotInput.current?.click()}>{snapshotBusy === "upload" ? "LOADING…" : "↑ USE SNAPSHOT"}</button>{catalogSnapshot && <button className="catalog-use-live" type="button" onClick={useLiveCatalog}>↻ USE LIVE</button>}</div>{snapshotMessage && <p className={`catalog-snapshot-message${snapshotMessage.error ? " error" : ""}`} role="status">{snapshotMessage.text}</p>}</div>
            <label className="catalog-search"><span>⌕</span><input value={catalogQuery} onChange={(e) => setCatalogQuery(e.target.value)} placeholder="Search title or artist…" autoFocus /></label>
            <div className="catalog-results">{catalogLoading && <p className="catalog-message">Searching the maimai catalog…</p>}{catalogError && <p className="catalog-message error">{catalogError}</p>}{!catalogLoading && !catalogError && catalogQuery.length < 2 && <p className="catalog-message">Enter at least 2 characters to search.</p>}{catalogQuery.length >= 2 && catalogSongs.map((song) => { const added = match.songs.some((item) => item.id === song.id); return <div className="catalog-result" key={song.id}><img src={song.imageUrl} alt="" /><div><b>{song.title}</b><small>{song.artist}</small><em>{song.difficulty ?? "MASTER"} {song.level} · {song.type} {song.bpm ? `· ${song.bpm} BPM` : ""}</em></div><button disabled={added} onClick={() => addSong(song)}>{added ? "ADDED" : "+ ADD"}</button></div>; })}</div>
            <a href="https://arcade-songs.zetaraku.dev/maimai/" target="_blank" rel="noreferrer">Browse full source catalog ↗</a>
          </aside>
        </div><footer><button className="commit" onClick={() => setPoolEditing(false)}>DONE</button></footer>
      </section></div>}
    </main>
  );
}
