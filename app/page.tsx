"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_LOGO_URL, DEFAULT_MATCH, buildPhases, normalizeMatch, type MatchState, type Result, type Song } from "./veto-data";

const STORAGE_KEY = "maimai-veto-state-v2";
const makeEventId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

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
  const [copied, setCopied] = useState(false);
  const [configMenuOpen, setConfigMenuOpen] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState("");

  useEffect(() => {
    const local = loadState();
    queueMicrotask(() => setMatch(local));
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
    if (!poolEditing || catalogQuery.trim().length < 2) return;
    const timer = window.setTimeout(() => {
      setCatalogSongs([]); setCatalogLoading(true); setCatalogError("");
      fetch(`/api/catalog?q=${encodeURIComponent(catalogQuery.trim())}`).then(async (r) => {
        const data = await r.json(); if (!r.ok) throw new Error(data.error || "Catalog search failed"); return data;
      }).then((data) => setCatalogSongs(data.songs || [])).catch((error) => setCatalogError(error.message)).finally(() => setCatalogLoading(false));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [catalogQuery, poolEditing]);

  const selected = match.songs.find((song) => song.id === selectedId) ?? null;
  const resultBySong = useMemo(() => new Map(match.results.map((r) => [r.songId, r])), [match.results]);
  const selectable = (id: string) => Boolean(phase) && !resultBySong.has(id);

  function confirmAction() {
    if (!phase || !selected) return;
    const next: Result = { songId: selected.id, player: phase.player, action: phase.action, eventId: makeEventId() };
    setMatch((m) => ({ ...m, phase: m.phase + 1, results: [...m.results, next], undoneResults: [] }));
    setSelectedId(null);
  }

  function undo() {
    setMatch((m) => {
      const result = m.results.at(-1);
      if (!result) return m;
      return { ...m, phase: Math.max(0, m.phase - 1), results: m.results.slice(0, -1), undoneResults: [...m.undoneResults, result] };
    });
    setSelectedId(null);
  }

  function redo() {
    setMatch((m) => {
      const result = m.undoneResults.at(-1);
      if (!result || m.phase >= buildPhases(m).length) return m;
      return { ...m, phase: m.phase + 1, results: [...m.results, { ...result, eventId: makeEventId() }], undoneResults: m.undoneResults.slice(0, -1) };
    });
    setSelectedId(null);
  }

  function reset() {
    setMatch((m) => ({ ...m, phase: 0, results: [], undoneResults: [] }));
    setSelectedId(null);
  }

  function updateSong(id: string, field: keyof Song, value: string) {
    setMatch((m) => ({ ...m, songs: m.songs.map((song) => song.id === id ? { ...song, [field]: value } : song) }));
  }

  function removeSong(id: string) {
    setMatch((m) => ({ ...m, songs: m.songs.filter((song) => song.id !== id), results: m.results.filter((r) => r.songId !== id), undoneResults: m.undoneResults.filter((r) => r.songId !== id) }));
    if (selectedId === id) setSelectedId(null);
  }

  function addSong(song: Song) {
    setMatch((m) => m.songs.some((item) => item.id === song.id) ? m : { ...m, songs: [...m.songs, song] });
  }

  function addBlankSong() {
    const id = `custom:${Date.now()}`;
    addSong({ id, title: "New song", artist: "Artist", level: "14", difficulty: "MASTER", type: "DX" });
  }

  async function importYaml(file: File) {
    setYamlImporting(true); setYamlMessage("");
    try {
      const text = await file.text();
      const entries = text.split(/\r?\n/).flatMap((line) => {
        const match = line.trim().match(/^-\s*(.+)$/);
        if (!match) return [];
        const value = match[1].trim().replace(/^(["'])(.*)\1$/, "$2");
        const [title, type, difficulty] = value.split("|").map((part) => part.trim());
        return title && type && difficulty ? [{ title, type, difficulty }] : [];
      });
      if (!entries.length) throw new Error("No arcade-songs playlist entries were found in this YAML file.");
      const response = await fetch("/api/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
      const data = await response.json();
      if (!response.ok || !data.songs?.length) throw new Error(data.error || "None of the playlist songs could be matched.");
      setMatch((m) => ({ ...m, songs: data.songs, phase: 0, results: [], undoneResults: [] }));
      setSelectedId(null);
      setYamlMessage(`Imported ${data.songs.length} song${data.songs.length === 1 ? "" : "s"}${data.missing?.length ? ` · ${data.missing.length} not found` : ""}.`);
    } catch (error) {
      setYamlMessage(error instanceof Error ? error.message : "The YAML playlist could not be imported.");
    } finally {
      setYamlImporting(false);
      if (yamlInput.current) yamlInput.current.value = "";
    }
  }

  function updateFormat(field: "player1Bans" | "player2Bans" | "player1Picks" | "player2Picks", value: number) {
    setMatch((m) => ({ ...m, [field]: Math.max(0, Math.min(6, value)), phase: 0, results: [], undoneResults: [] }));
    setSelectedId(null);
  }

  function updateFirstPlayer(field: "firstBanPlayer" | "firstPickPlayer", value: 1 | 2) {
    setMatch((m) => ({ ...m, [field]: value, phase: 0, results: [], undoneResults: [] }));
    setSelectedId(null);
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

  const playerName = phase?.player === 1 ? match.player1 : match.player2;

  return (
    <main className="operator-shell">
      <header className="topbar">
        <div className="brand-lockup"><span className="brand-disc has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt={`${match.event} logo`} /></span><div><h1>{match.event}</h1><p>{match.round}</p></div></div>
        <nav aria-label="Tournament tools"><button className="active">◉ <span>Veto desk</span></button><button onClick={() => setPoolEditing(true)}>♫ <span>Edit pool</span></button><button onClick={() => setEditing(true)}>⚙ <span>Match setup</span></button></nav>
        <div className="obs-card"><span><small>OBS OVERLAY</small><b><i /> LIVE</b></span><div><button onClick={copyOverlay}>{copied ? "COPIED!" : "COPY URL"}</button><a href="/overlay" target="_blank" rel="noreferrer">OPEN OUTPUT ↗</a></div></div>
        <div className={`config-menu${configMenuOpen ? " open" : ""}`}>
          <button className="config-menu-toggle" type="button" aria-expanded={configMenuOpen} aria-controls="mobile-config-menu" aria-label={`${configMenuOpen ? "Close" : "Open"} configuration menu`} onClick={() => setConfigMenuOpen((open) => !open)}><span aria-hidden="true">{configMenuOpen ? "×" : "☰"}</span><small>CONFIG</small></button>
          <div className="config-menu-popover" id="mobile-config-menu" role="menu">
            <button className="active" role="menuitem" onClick={() => setConfigMenuOpen(false)}><span>◉</span><b>Veto desk</b></button>
            <button role="menuitem" onClick={() => { setPoolEditing(true); setConfigMenuOpen(false); }}><span>♫</span><b>Edit pool</b></button>
            <button role="menuitem" onClick={() => { setEditing(true); setConfigMenuOpen(false); }}><span>⚙</span><b>Match setup</b></button>
          </div>
        </div>
      </header>

      <section className="versus" aria-label={`${match.player1} versus ${match.player2}`}>
        <div className="player p1"><span className="player-orbit">★</span><p>PLAYER 1</p><strong>{match.player1}</strong></div>
        <div className="vs-medallion">VS</div>
        <div className="player p2"><p>PLAYER 2</p><strong>{match.player2}</strong><span className="player-orbit">★</span></div>
      </section>

      <section className="phase-row">
        <div><span className="phase-icon">◎</span><div><h2>{phase ? `${playerName} — ${phase.action.toUpperCase()} 1 SONG` : "VETO COMPLETE"}</h2><p>{phase ? `Select one song to ${phase.action} from the pool.` : "The tournament song pool is locked and ready for play."}</p></div></div>
        {phase ? <button className="confirm-main" disabled={!selected} onClick={confirmAction}>{selected ? `CONFIRM ${phase.action.toUpperCase()}` : `SELECT A SONG TO ${phase.action.toUpperCase()}`} <span>→</span></button> : <button className="confirm-main complete" onClick={reset}>START NEW VETO ↻</button>}
      </section>

      <section className="song-grid" aria-label="Tournament song pool">
        {match.songs.map((song, index) => {
          const result = resultBySong.get(song.id);
          const selectedNow = selectedId === song.id;
          return <button key={song.id} disabled={!selectable(song.id)} onClick={() => setSelectedId(selectedNow ? null : song.id)} className={`song-card ${selectedNow ? "selected" : ""} ${result?.action ?? "available"}`} aria-pressed={selectedNow}>
            <Cover index={index} song={song} />
            <span className="song-copy"><strong>{song.title}</strong><small>{song.artist}</small><em>{song.difficulty ?? "MASTER"} {song.level} · {song.type ?? "DX"}</em></span>
            <span className="song-status">{selectedNow ? "✓ Selected" : result ? `${result.action === "ban" ? "⊘" : "★"} ${result.action === "ban" ? "Banned" : "Picked"}` : "● Available"}</span>
          </button>;
        })}
      </section>

      <section className="timeline" aria-label="Veto timeline">
        {phases.map((item, index) => {
          const result = match.results[index];
          const song = result && match.songs.find((s) => s.id === result.songId);
          return <div className={`${index === match.phase ? "current" : ""} ${index < match.phase ? "done" : ""}`} key={index}>
            <span className="step">{index + 1}</span><div><b>P{item.player} {item.action.toUpperCase()}</b><small>{song ? song.title : index === match.phase ? "CURRENT" : "—"}</small></div>
          </div>;
        })}
        <div className={match.phase === phases.length ? "current" : ""}><span className="step">{phases.length + 1}</span><div><b>READY</b><small>{match.phase === phases.length ? "LOCKED" : "—"}</small></div></div>
        <div className="timeline-actions"><button disabled={!match.results.length} onClick={undo}>↶ Undo</button><button disabled={!match.undoneResults.length} onClick={redo}>↷ Redo</button><button onClick={reset}>Reset</button></div>
      </section>

      {editing && <div className="modal-backdrop" onMouseDown={() => setEditing(false)}><form className="setup-modal" onSubmit={(e) => { e.preventDefault(); setEditing(false); }} onMouseDown={(e) => e.stopPropagation()}><p>MATCH SETUP</p><h3>Broadcast details</h3><div className="logo-upload"><div className="logo-upload-preview has-image"><img src={match.logoUrl || DEFAULT_LOGO_URL} alt="Tournament logo preview" /></div><div><b>TOURNAMENT LOGO</b><small>Square images work best. The uploaded image is cropped and resized automatically.</small><label className="logo-upload-button">{logoUploading ? "PROCESSING…" : match.logoUrl ? "REPLACE IMAGE" : "UPLOAD IMAGE"}<input type="file" accept="image/*" disabled={logoUploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) uploadLogo(file); event.target.value = ""; }} /></label>{match.logoUrl && <button type="button" onClick={() => { setMatch((current) => ({ ...current, logoUrl: "" })); setLogoError(""); }}>USE DEFAULT</button>}</div>{logoError && <em role="alert">{logoError}</em>}</div><label>Event<input value={match.event} onChange={(e) => setMatch({ ...match, event: e.target.value })} /></label><label>Round<input value={match.round} onChange={(e) => setMatch({ ...match, round: e.target.value })} /></label><div className="form-pair"><label>Player 1<input value={match.player1} onChange={(e) => setMatch({ ...match, player1: e.target.value })} /></label><label>Player 2<input value={match.player2} onChange={(e) => setMatch({ ...match, player2: e.target.value })} /></label></div><div className="format-title"><b>VETO FORMAT</b><small>Changing the format resets the current veto.</small></div><div className="format-grid"><label>P1 bans<input type="number" min="0" max="6" value={match.player1Bans} onChange={(e) => updateFormat("player1Bans", Number(e.target.value))} /></label><label>P2 bans<input type="number" min="0" max="6" value={match.player2Bans} onChange={(e) => updateFormat("player2Bans", Number(e.target.value))} /></label><label>P1 picks<input type="number" min="0" max="6" value={match.player1Picks} onChange={(e) => updateFormat("player1Picks", Number(e.target.value))} /></label><label>P2 picks<input type="number" min="0" max="6" value={match.player2Picks} onChange={(e) => updateFormat("player2Picks", Number(e.target.value))} /></label></div><div className="turn-order-grid"><label>First ban<select value={match.firstBanPlayer} onChange={(e) => updateFirstPlayer("firstBanPlayer", Number(e.target.value) as 1 | 2)}><option value="1">Player 1 · {match.player1}</option><option value="2">Player 2 · {match.player2}</option></select></label><label>First pick<select value={match.firstPickPlayer} onChange={(e) => updateFirstPlayer("firstPickPlayer", Number(e.target.value) as 1 | 2)}><option value="1">Player 1 · {match.player1}</option><option value="2">Player 2 · {match.player2}</option></select></label></div><button className="commit" type="submit">SAVE MATCH</button></form></div>}

      {poolEditing && <div className="modal-backdrop pool-backdrop" onMouseDown={() => setPoolEditing(false)}><section className="pool-editor" role="dialog" aria-modal="true" aria-labelledby="pool-title" onMouseDown={(e) => e.stopPropagation()}>
        <header><div><p>SONG POOL</p><h3 id="pool-title">Build the tournament pool</h3><small>{match.songs.length} songs · changes save automatically</small></div><button aria-label="Close song pool editor" onClick={() => setPoolEditing(false)}>×</button></header>
        <div className="pool-editor-body">
          <div className="current-pool"><div className="editor-section-title"><b>CURRENT POOL</b><div><input ref={yamlInput} className="yaml-file-input" type="file" accept=".yaml,.yml,text/yaml,application/yaml" aria-label="Import arcade-songs YAML playlist" onChange={(event) => { const file = event.target.files?.[0]; if (file) importYaml(file); }} /><button className="yaml-import-button" onClick={() => yamlInput.current?.click()} disabled={yamlImporting}>{yamlImporting ? "IMPORTING…" : "⇧ IMPORT YAML"}</button><button onClick={addBlankSong}>＋ ADD CUSTOM</button></div></div>{yamlMessage && <p className="yaml-import-message" role="status">{yamlMessage}</p>}<div className="pool-rows">{match.songs.map((song) => <div className="pool-row" key={song.id}>
            {song.imageUrl ? <img src={song.imageUrl} alt="" /> : <span className="mini-cover">♫</span>}
            <input aria-label={`Title for ${song.title}`} value={song.title} onChange={(e) => updateSong(song.id, "title", e.target.value)} />
            <input aria-label={`Artist for ${song.title}`} value={song.artist} onChange={(e) => updateSong(song.id, "artist", e.target.value)} />
            <input className="level-input" aria-label={`Level for ${song.title}`} value={song.level} onChange={(e) => updateSong(song.id, "level", e.target.value)} />
            <select className="difficulty-input" aria-label={`Difficulty for ${song.title}`} value={song.difficulty ?? "MASTER"} onChange={(e) => updateSong(song.id, "difficulty", e.target.value)}><option>BASIC</option><option>ADVANCED</option><option>EXPERT</option><option>MASTER</option><option>Re:MASTER</option></select>
            <select aria-label={`Chart type for ${song.title}`} value={song.type ?? "DX"} onChange={(e) => updateSong(song.id, "type", e.target.value)}><option>DX</option><option>STD</option></select>
            <button className="remove-song" aria-label={`Remove ${song.title}`} onClick={() => removeSong(song.id)}>×</button>
          </div>)}</div></div>
          <aside className="catalog-panel"><div className="catalog-brand"><span>↗</span><div><b>IMPORT FROM ARCADE-SONGS</b><small>maimai song & chart database</small></div></div><label className="catalog-search"><span>⌕</span><input value={catalogQuery} onChange={(e) => setCatalogQuery(e.target.value)} placeholder="Search title or artist…" autoFocus /></label>
            <div className="catalog-results">{catalogLoading && <p className="catalog-message">Searching the maimai catalog…</p>}{catalogError && <p className="catalog-message error">{catalogError}</p>}{!catalogLoading && !catalogError && catalogQuery.length < 2 && <p className="catalog-message">Enter at least 2 characters to search.</p>}{catalogQuery.length >= 2 && catalogSongs.map((song) => { const added = match.songs.some((item) => item.id === song.id); return <div className="catalog-result" key={song.id}><img src={song.imageUrl} alt="" /><div><b>{song.title}</b><small>{song.artist}</small><em>{song.difficulty ?? "MASTER"} {song.level} · {song.type} {song.bpm ? `· ${song.bpm} BPM` : ""}</em></div><button disabled={added} onClick={() => addSong(song)}>{added ? "ADDED" : "+ ADD"}</button></div>; })}</div>
            <a href="https://arcade-songs.zetaraku.dev/maimai/" target="_blank" rel="noreferrer">Browse full source catalog ↗</a>
          </aside>
        </div><footer><button className="commit" onClick={() => setPoolEditing(false)}>DONE</button></footer>
      </section></div>}
    </main>
  );
}
